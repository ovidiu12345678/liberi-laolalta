"""Subiectele platformei și recunoașterea lor automată din text.

Marile rețele deduc despre ce e o postare din text, hashtaguri, sunet și imagine. Aici facem partea de text:
un dicționar românesc de cuvinte (fără diacritice, comparate după început: „sarmal” prinde „sarmalele”)
plus hashtagurile. Rezultatul: 1–3 subiecte cu ponderi (subiectul principal are 1).
"""
import math
import unicodedata

# Categoriile anunțurilor din piață.
CATEGORIES = {
    "moda": "Modă și accesorii", "casa": "Casă și grădină", "electronice": "Electronice", "auto": "Auto și moto",
    "sport": "Sport și timp liber", "copii": "Mama și copilul", "carti": "Cărți, muzică, filme", "hobby": "Hobby și colecții",
    "artizanat": "Artizanat și tradiții", "imobiliare": "Imobiliare", "servicii": "Servicii", "animale": "Animale de companie",
    "altele": "Altele",
}
# Toate subiectele de interes: categoriile pieței + subiecte frecvente în postări.
# Intenționat lipsesc subiectele sensibile (sănătate, religie, politică, etnie, orientare): nu le urmărim deloc.
TOPICS = {key: label for key, label in CATEGORIES.items() if key != "altele"} | {
    "natura": "Natură și drumeții", "gatit": "Gătit și rețete", "calatorii": "Călătorii", "umor": "Umor", "evenimente": "Evenimente și petreceri",
}

KEYWORDS = {
    "moda": "haina haine rochi pantof geant bluz fust tricou moda outfit accesori bijuter cercei colier palton adidas sneakers blugi",
    "casa": "gradin mobil mobilier decor canapea renovar plant lampa covor perdea balcon amenajar interior",
    "electronice": "telefon laptop calculator tableta iphone samsung gaming consola playstation televizor casti tehnolog aplicati programar",
    "auto": "masin auto motor bmw dacia audi volkswagen anvelop permis motociclet scuter benzin diesel",
    "sport": "sport fotbal meci alerg maraton sala fitness antrenament bicicl tenis baschet inot schi",
    "copii": "copil copii bebe bebelus mamic tatic gradinit jucari carucior nepot familie",
    "carti": "carte carti citit roman poezi film serial cinema muzic concert album chitar",
    "hobby": "hobby colecti pescuit fotografi pictur desen lego puzzle croset tricot modelism timbre monede",
    "artizanat": "ie ii traditi popular mestesug artizan cusatur tesut tesatur olarit ceramic sezatoare obicei colind martisor folclor hora stergar",
    "imobiliare": "apartament garsonier chirie inchiri teren imobil",
    "servicii": "servici reparat reparati instalator electrician meditati curatenie transport croitor frizer manichiur",
    "animale": "caine catel catei pisic motan animal papagal acvariu adopt veterinar",
    "natura": "natura munte munti drumeti padure traseu lac cascad rasarit apus cort camping delta carpati valea peisaj",
    "gatit": "retet sarmal ciorb prajitur cozonac mancar gatit gatim cuptor papanas mici tort desert paine supa delicios pofta",
    "calatorii": "calatori vacant excursi zbor avion hotel plaja litoral concediu bagaj",
    "umor": "haha glum banc amuzant umor meme",
    "evenimente": "eveniment festival targ petrecere nunta botez aniversar sarbator intalnire",
}
_KEYWORDS = {topic: words.split() for topic, words in KEYWORDS.items()}

def plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", (text or "").casefold())
    return " ".join("".join(char for char in text if not unicodedata.combining(char)).split())

def _hits(word: str, keyword: str) -> bool:
    # Cuvintele scurte („ie”, „mici”) trebuie să fie exacte; restul se potrivesc după început.
    return word == keyword if len(keyword) < 4 else word.startswith(keyword)

def classify(text: str) -> dict[str, float]:
    raw = plain(text)
    words = ["".join(char for char in token if char.isalnum()) for token in raw.split()]
    hashtags = {"".join(char for char in token[1:] if char.isalnum()) for token in raw.split() if token.startswith("#")}
    counts: dict[str, float] = {}
    for topic, keywords in _KEYWORDS.items():
        score = sum(1 for word in words if word and any(_hits(word, keyword) for keyword in keywords))
        score += sum(2 for tag in hashtags if tag == topic or any(_hits(tag, keyword) for keyword in keywords))
        if topic == "umor":
            score += sum(1 for marker in ("😂", "🤣", ":))") if marker in (text or ""))
        if score:
            counts[topic] = score
    if not counts:
        return {}
    top = max(counts.values())
    best = sorted(((topic, round(value / top, 2)) for topic, value in counts.items() if value / top >= 0.34), key=lambda item: -item[1])[:3]
    return dict(best)

def encode(topics: dict[str, float]) -> str:
    return ",".join(f"{topic}:{weight}" for topic, weight in topics.items())

def decode(value: str | None) -> dict[str, float]:
    result = {}
    for part in (value or "").split(","):
        topic, _, weight = part.partition(":")
        if topic in TOPICS:
            try:
                result[topic] = float(weight)
            except ValueError:
                continue
    return result

def cosine(first: dict[str, float], second: dict[str, float]) -> float:
    """Cât de asemănătoare sunt două profiluri de gusturi (0 = deloc, 1 = identice)."""
    common = set(first) & set(second)
    if not common:
        return 0.0
    dot = sum(first[key] * second[key] for key in common)
    norm = math.sqrt(sum(value * value for value in first.values())) * math.sqrt(sum(value * value for value in second.values()))
    return dot / norm if norm else 0.0
