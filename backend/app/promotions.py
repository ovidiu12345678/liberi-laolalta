"""Categorii, interese și promovarea gratuită a anunțurilor (targetare ca la marile rețele, dar cu reguli UE).

Interesele vin din ce face omul pe platformă (deschide anunțuri, caută pe categorii, cumpără), nu din date private.
Fiecare semnal adaugă puncte unei categorii; punctele se înjumătățesc la 30 de zile, ca să conteze ce îl interesează acum.

Reguli (GDPR + Regulamentul serviciilor digitale):
- nu există targetare după date sensibile (sănătate, religie, politică, etnie, orientare);
- minorii și cei care au oprit personalizarea văd doar promovări fără public ales;
- fiecare promovare spune „De ce văd asta?”; vânzătorul vede doar cifre, nu persoane.
"""
import json
import random
import time
from datetime import date
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import AfterValidator, Field, model_validator
from sqlalchemy import delete, func, select
from .media import media_info
from .models import Interest, Listing, Order, Post, PostComment, PostReaction, Promotion, PromotionHide, PromotionView, User
from .permissions import blocked
from .schemas import PublicUser, StrictInput
from .security import current_user, db_session, signed_in_user
from .topics import CATEGORIES, TOPICS, cosine, plain

router = APIRouter(prefix="/api/v1")

HALF_LIFE = 30 * 86400
DAILY_CAP = 3          # de câte ori pe zi vede același om aceeași promovare
MAX_ACTIVE = 2         # promovări active simultan pe utilizator (e gratuit, deci limităm)
MIN_AUDIENCE = 5       # sub acest număr nu arătăm cifra exactă (ca să nu poată fi identificate persoane)

def _known_category(value: str) -> str:
    if value not in CATEGORIES:
        raise ValueError("Categoria nu există.")
    return value

Category = Annotated[str, AfterValidator(_known_category)]

def _known_topic(value: str) -> str:
    if value not in TOPICS:
        raise ValueError("Interesul nu există.")
    return value

Topic = Annotated[str, AfterValidator(_known_topic)]

def age_of(birth: date | None) -> int | None:
    if not birth:
        return None
    today = date.today()
    return today.year - birth.year - ((today.month, today.day) < (birth.month, birth.day))

# ---------- Interese ----------

def interest_scores(db, user_id: int) -> dict[str, float]:
    now = time.time()
    return {row.category: row.score * 0.5 ** ((now - row.updated_at) / HALF_LIFE) for row in db.scalars(select(Interest).where(Interest.user_id == user_id))}

def add_interest(db, user, category: str, weight: float, commit: bool = True):
    """Un semnal de interes (pozitiv: deschidere, apreciere, vizionare; negativ: „Nu mă interesează”).
    Nu se înregistrează nimic dacă omul a oprit personalizarea. Scorul nu coboară sub zero."""
    if not user.personalized_ads or category not in TOPICS:
        return
    now = int(time.time())
    row = db.get(Interest, (user.id, category))
    if row is None:
        if weight > 0:
            db.add(Interest(user_id=user.id, category=category, score=weight, updated_at=now))
    else:
        row.score = max(0.0, row.score * 0.5 ** ((now - row.updated_at) / HALF_LIFE) + weight)
        row.updated_at = now
    if commit:
        db.commit()

def add_topics(db, user, topics: dict[str, float], weight: float):
    for topic, share in topics.items():
        add_interest(db, user, topic, weight * share, commit=False)
    db.commit()

def all_interest_vectors(db, exclude: int | None = None) -> dict[int, dict[str, float]]:
    """Profilurile de gusturi ale tuturor (pentru „oameni ca tine”). La mii de utilizatori s-ar calcula periodic, nu la cerere."""
    now = time.time()
    vectors: dict[int, dict[str, float]] = {}
    for row in db.scalars(select(Interest).where(Interest.updated_at > now - 120 * 86400)):
        if row.user_id != exclude:
            vectors.setdefault(row.user_id, {})[row.category] = row.score * 0.5 ** ((now - row.updated_at) / HALF_LIFE)
    return vectors

@router.get("/me/interests")
def my_interests(user=Depends(signed_in_user), db=Depends(db_session)):
    """Transparență: ce crede platforma că te interesează."""
    scores = sorted(interest_scores(db, user.id).items(), key=lambda item: -item[1])
    top = scores[0][1] if scores else 1
    return [{"category": key, "label": TOPICS[key], "level": round(score / top * 100)} for key, score in scores if score >= 0.5]

@router.delete("/me/interests", status_code=204)
def reset_interests(user=Depends(signed_in_user), db=Depends(db_session)):
    db.execute(delete(Interest).where(Interest.user_id == user.id))
    db.commit()
    return Response(status_code=204)

# ---------- Targetare ----------

class Target(StrictInput):
    cities: list[Annotated[str, Field(min_length=2, max_length=80)]] = Field(default=[], max_length=10)
    country: str = Field(default="", max_length=80)
    age_min: int | None = Field(default=None, ge=18, le=99)
    age_max: int | None = Field(default=None, ge=18, le=99)
    gender: Literal["", "f", "m"] = ""
    occupations: list[Annotated[str, Field(min_length=2, max_length=60)]] = Field(default=[], max_length=10)
    interests: list[Topic] = Field(default=[], max_length=5)
    lookalike: bool = False  # „Oameni asemănători cu clienții și fanii mei”

    @model_validator(mode="after")
    def tidy(self):
        if self.age_min and self.age_max and self.age_min > self.age_max:
            raise ValueError("Vârsta minimă nu poate fi mai mare decât cea maximă.")
        self.cities = list(dict.fromkeys(" ".join(city.split()) for city in self.cities if city.strip()))
        self.occupations = list(dict.fromkeys(" ".join(item.split()) for item in self.occupations if item.strip()))
        self.interests = list(dict.fromkeys(self.interests))
        self.country = " ".join(self.country.split())
        return self

    def is_broad(self):
        return not (self.cities or self.country or self.age_min or self.age_max or self.gender or self.occupations or self.interests or self.lookalike)

class PromoteInput(StrictInput):
    days: Literal[1, 3, 7] = 3
    target: Target = Target()

def fans_profile(db, owner_id: int) -> dict[str, float]:
    """Gusturile medii ale „fanilor” unui vânzător: cine i-a cumpărat, i-a dat clic la promovări, i-a apreciat sau comentat postările."""
    fans = set(db.scalars(select(Order.buyer_id).where(Order.seller_id == owner_id, Order.status == "paid")))
    fans |= set(db.scalars(select(PromotionView.user_id).join(Promotion, Promotion.id == PromotionView.promotion_id).where(Promotion.owner_id == owner_id, PromotionView.clicked.is_(True))))
    fans |= set(db.scalars(select(PostReaction.user_id).join(Post, Post.id == PostReaction.post_id).where(Post.author_id == owner_id)))
    fans |= set(db.scalars(select(PostComment.author_id).join(Post, Post.id == PostComment.post_id).where(Post.author_id == owner_id)))
    fans.discard(owner_id)
    centroid: dict[str, float] = {}
    for fan in fans:
        scores = interest_scores(db, fan)
        top = max(scores.values(), default=0) or 1
        for key, value in scores.items():
            centroid[key] = centroid.get(key, 0) + value / top / len(fans)
    return centroid

def match(target: Target, viewer, scores: dict[str, float], lookalike: dict[str, float] | None = None) -> list[str] | None:
    """Motivele pentru care promovarea i se potrivește omului sau None dacă nu i se potrivește."""
    age = age_of(viewer.birth_date)
    personalized = viewer.personalized_ads and age is not None and age >= 18
    if target.is_broad():
        return ["Promovare pentru toată comunitatea"]
    if not personalized:
        return None
    reasons = []
    if target.cities:
        if plain(viewer.city) not in {plain(city) for city in target.cities}:
            return None
        reasons.append(f"Ești din {viewer.city}")
    if target.country:
        if plain(viewer.country) != plain(target.country):
            return None
        if not target.cities:
            reasons.append(f"Locuiești în {viewer.country}")
    if target.age_min or target.age_max:
        low, high = target.age_min or 18, target.age_max or 99
        if not low <= age <= high:
            return None
        reasons.append(f"Ai între {low} și {high} de ani" if target.age_max else f"Ai peste {low} ani")
    if target.gender:
        if viewer.gender != target.gender:
            return None
        reasons.append("Ai ales în profil: " + ("femeie" if target.gender == "f" else "bărbat"))
    if target.occupations:
        job = plain(viewer.occupation)
        found = next((item for item in target.occupations if plain(item) and plain(item) in job), None)
        if not found:
            return None
        reasons.append(f"Ocupația ta: {viewer.occupation}")
    if target.interests:
        liked = [key for key in target.interests if scores.get(key, 0) >= 1]
        if not liked:
            return None
        reasons.append("Te uiți des la " + ", ".join(TOPICS[key].lower() for key in liked))
    if target.lookalike:
        if not lookalike or cosine(scores, lookalike) < 0.5:
            return None
        reasons.append("Ai gusturi asemănătoare cu clienții și fanii vânzătorului")
    return reasons

def audience(db, target: Target, owner_id: int) -> int:
    count = 0
    centroid = fans_profile(db, owner_id) if target.lookalike else None
    for viewer in db.scalars(select(User).where(User.id != owner_id, User.email_verified.is_(True))):
        if blocked(db, viewer.id, owner_id):
            continue
        scores = interest_scores(db, viewer.id) if (target.interests or target.lookalike) else {}
        if match(target, viewer, scores, centroid) is not None:
            count += 1
    return count

def audience_label(count: int) -> str:
    if count < MIN_AUDIENCE:
        return f"sub {MIN_AUDIENCE} persoane"
    return f"aproximativ {count} {'persoană' if count == 1 else 'persoane'}"

@router.post("/promotions/estimate")
def estimate(payload: Target, user=Depends(current_user), db=Depends(db_session)):
    count = audience(db, payload, user.id)
    return {"label": audience_label(count), "low": count < MIN_AUDIENCE, "broad": payload.is_broad()}

# ---------- Promovări ----------

def active_now(promotion, now):
    return not promotion.stopped and promotion.starts_at <= now < promotion.ends_at

def promotion_output(db, promotion, now):
    listing = db.get(Listing, promotion.listing_id)
    return {"id": promotion.id, "listing_id": listing.id, "title": listing.title, "target": json.loads(promotion.target),
            "starts_at": promotion.starts_at, "ends_at": promotion.ends_at, "active": active_now(promotion, now) and listing.active,
            "impressions": promotion.impressions, "clicks": promotion.clicks}

@router.post("/market/{listing_id}/promote", status_code=201)
def promote(listing_id: int, payload: PromoteInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    listing = db.scalar(select(Listing).where(Listing.id == listing_id, Listing.seller_id == user.id, Listing.active.is_(True)))
    if not listing:
        raise HTTPException(404, "Anunțul nu este disponibil.")
    request.app.state.limiter.check("promote:" + str(user.id), limit=10)
    now = int(time.time())
    mine = [item for item in db.scalars(select(Promotion).where(Promotion.owner_id == user.id)) if active_now(item, now)]
    if any(item.listing_id == listing.id for item in mine):
        raise HTTPException(409, "Anunțul este deja promovat.")
    if len(mine) >= MAX_ACTIVE:
        raise HTTPException(409, f"Poți avea cel mult {MAX_ACTIVE} promovări active în același timp. Oprește una ca să pornești alta.")
    promotion = Promotion(listing_id=listing.id, owner_id=user.id, target=payload.target.model_dump_json(), starts_at=now, ends_at=now + payload.days * 86400)
    db.add(promotion)
    db.commit()
    return promotion_output(db, promotion, now)

@router.get("/promotions")
def my_promotions(user=Depends(current_user), db=Depends(db_session)):
    now = int(time.time())
    return [promotion_output(db, item, now) for item in db.scalars(select(Promotion).where(Promotion.owner_id == user.id).order_by(Promotion.id.desc()).limit(30))]

@router.post("/promotions/{promotion_id}/stop", status_code=204)
def stop_promotion(promotion_id: int, user=Depends(current_user), db=Depends(db_session)):
    promotion = db.scalar(select(Promotion).where(Promotion.id == promotion_id, Promotion.owner_id == user.id))
    if not promotion:
        raise HTTPException(404, "Promovarea nu există.")
    promotion.stopped = True
    db.commit()
    return Response(status_code=204)

def listing_output(db, listing, seller, viewer):
    from .market import payments_mode
    mode = payments_mode()
    return {"id": listing.id, "title": listing.title, "description": listing.description, "price_bani": listing.price_bani, "category": listing.category,
            "seller": PublicUser.model_validate(seller).model_dump(), "attachment": media_info(db, listing.media_id),
            "can_pay": mode == "simulare" or (mode == "stripe" and bool(seller.stripe_account_id))}

@router.get("/promoted")
def promoted(limit: int = 2, user=Depends(current_user), db=Depends(db_session)):
    """Promovările potrivite pentru omul care se uită, ordonate după interesele lui. Fiecare afișare se numără."""
    now = int(time.time())
    day = now // 86400
    scores = interest_scores(db, user.id)
    hidden = set(db.scalars(select(PromotionHide.promotion_id).where(PromotionHide.user_id == user.id)))
    candidates = []
    rows = db.execute(select(Promotion, Listing, User).join(Listing, Listing.id == Promotion.listing_id).join(User, User.id == Listing.seller_id)
                      .where(Promotion.stopped.is_(False), Promotion.starts_at <= now, Promotion.ends_at > now, Listing.active.is_(True), Promotion.owner_id != user.id)).all()
    for promotion, listing, seller in rows:
        if promotion.id in hidden or blocked(db, user.id, seller.id):
            continue
        view = db.get(PromotionView, (promotion.id, user.id, day))
        if view and view.count >= DAILY_CAP:
            continue
        target = Target.model_validate_json(promotion.target)
        reasons = match(target, user, scores, fans_profile(db, promotion.owner_id) if target.lookalike else None)
        if reasons is None:
            continue
        # „Licitația” fără bani: relevanța pentru om × probabilitatea de clic învățată din rezultate,
        # penalizată dacă oamenii o ascund des. Puțină întâmplare lasă promovările noi să-și arate potențialul.
        relevance = sum(scores.get(key, 0) for key in (target.interests or [listing.category]))
        click_rate = (promotion.clicks + 1) / (promotion.impressions + 20)
        hides = db.scalar(select(func.count()).select_from(PromotionHide).where(PromotionHide.promotion_id == promotion.id)) or 0
        quality = max(0.1, 1 - 5 * hides / (promotion.impressions + 20))
        value = (1 + relevance) * click_rate * quality * (0.85 + 0.3 * random.random())
        candidates.append((value, promotion, listing, seller, reasons))
    candidates.sort(key=lambda item: -item[0])
    result = []
    for _, promotion, listing, seller, reasons in candidates[:max(1, min(limit, 5))]:
        view = db.get(PromotionView, (promotion.id, user.id, day))
        if view is None:
            db.add(PromotionView(promotion_id=promotion.id, user_id=user.id, day=day, count=1))
        else:
            view.count += 1
        promotion.impressions += 1
        result.append({"promotion_id": promotion.id, "reasons": reasons, "listing": listing_output(db, listing, seller, user)})
    db.commit()
    return result

@router.post("/promotions/{promotion_id}/click", status_code=204)
def click(promotion_id: int, user=Depends(current_user), db=Depends(db_session)):
    promotion = db.get(Promotion, promotion_id)
    if not promotion:
        raise HTTPException(404, "Promovarea nu există.")
    day = int(time.time()) // 86400
    view = db.get(PromotionView, (promotion.id, user.id, day))
    if view and not view.clicked:  # un clic numărat pe zi și persoană
        view.clicked = True
        promotion.clicks += 1
        db.commit()
        listing = db.get(Listing, promotion.listing_id)
        add_interest(db, user, listing.category, 2)
    return Response(status_code=204)

@router.post("/promotions/{promotion_id}/hide", status_code=204)
def hide(promotion_id: int, user=Depends(current_user), db=Depends(db_session)):
    if db.get(Promotion, promotion_id) and not db.get(PromotionHide, (promotion_id, user.id)):
        db.add(PromotionHide(promotion_id=promotion_id, user_id=user.id))
        db.commit()
    return Response(status_code=204)
