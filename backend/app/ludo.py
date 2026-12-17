"""„Nu te supăra, frate” în live — regulile tradiționale, jucate pe server (zarul și mutările nu pot fi trucate).

Reguli:
- 2–4 jucători, câte 4 pioni care pornesc din „casă”.
- Ieși din casă doar cu 6. Cu 6 ești obligat să scoți un pion dacă poți (și locul de start e liber de pionii tăi);
  cât timp mai ai pioni în casă, locul de start trebuie eliberat cât mai repede.
- Pionii merg în sensul acelor de ceasornic 40 de pași, apoi intră pe cele 4 căsuțe de final, doar cu număr exact;
  pe căsuțele de final nu poți sări peste pionii tăi.
- Dacă ajungi pe un pion advers, îl trimiți înapoi în casă. Nu poți ajunge pe propriul pion.
- Steluțele (câte una pe fiecare latură, la 8 pași după fiecare start) sunt locuri sigure: acolo nu poți fi trimis acasă,
  iar pionii unor jucători diferiți pot sta împreună pe aceeași steluță.
- La 6 mai dai o dată. Dacă nu ai niciun pion care să se poată mișca (toți în casă sau gata ajunși), ai 3 încercări să dai 6.
- Câștigă primul care își aduce toți cei 4 pioni pe căsuțele de final.
"""
import asyncio
import secrets
import time

TRACK = 40
FINISH = 4
LAST = TRACK + FINISH - 1  # 43: ultima căsuță de final
HOUSE = -1
COLORS = ["rosu", "albastru", "verde", "galben"]
TURN_SECONDS = 25
SAFE = {8, 18, 28, 38}  # steluțele de pe traseul comun
THEMES = {"tropical", "padure", "primavara", "vara", "toamna", "iarna", "craciun", "paste", "revelion", "ocean", "folclor", "noapte", "dulciuri"}

def absolute(seat: int, step: int) -> int:
    """Poziția pe traseul comun (0–39) a unui pion aflat la pasul `step` (0–39) al jucătorului de pe locul `seat`."""
    return (seat * 10 + step) % TRACK

def roll_die() -> int:
    return secrets.randbelow(6) + 1

class Ludo:
    def __init__(self, theme: str = "tropical"):
        self.theme = theme if theme in THEMES else "tropical"
        self.status = "lobby"           # lobby | playing | finished
        self.seats: list[dict | None] = [None, None, None, None]  # {"id", "name", "away"}
        self.pawns = [[HOUSE] * 4 for _ in range(4)]
        self.turn = 0
        self.phase = "roll"             # roll | move
        self.dice: int | None = None
        self.tries = 0                  # încercări folosite pentru a scoate 6
        self.legal: list[int] = []
        self.winner: int | None = None
        self.last: dict | None = None
        self.log: list[str] = []
        self.move_id = 0
        self.deadline = 0.0
        self.roll = roll_die            # în teste se poate înlocui cu un zar fix

    # ---------- reguli ----------

    def occupants(self, absolute_index: int) -> list[tuple[int, int]]:
        """Toți pionii de pe o căsuță a traseului (pe o steluță pot fi mai mulți, de la jucători diferiți)."""
        found = []
        for seat, pawns in enumerate(self.pawns):
            if self.seats[seat] is None:
                continue
            for pawn, step in enumerate(pawns):
                if 0 <= step < TRACK and absolute(seat, step) == absolute_index:
                    found.append((seat, pawn))
        return found

    def victim(self, seat: int, destination: int) -> tuple[int, int] | None:
        """Pionul advers trimis acasă dacă pionul jucătorului ajunge la `destination` (niciunul pe steluțe)."""
        if destination >= TRACK or absolute(seat, destination) in SAFE:
            return None
        return next((hit for hit in self.occupants(absolute(seat, destination)) if hit[0] != seat), None)

    def target(self, seat: int, pawn: int, dice: int) -> int | None:
        """Unde ar ajunge pionul cu zarul dat sau None dacă mutarea nu e permisă."""
        step = self.pawns[seat][pawn]
        own = self.pawns[seat]
        if step == HOUSE:
            if dice != 6 or 0 in own:
                return None
            return 0
        destination = step + dice
        if destination > LAST:
            return None
        if destination >= TRACK:
            # Pe căsuțele de final: fără sărituri peste pionii proprii.
            for between in range(max(step + 1, TRACK), destination + 1):
                if between in own:
                    return None
            return destination
        if any(hit[0] == seat for hit in self.occupants(absolute(seat, destination))):
            return None
        return destination

    def legal_moves(self, seat: int, dice: int) -> list[int]:
        moves = [pawn for pawn in range(4) if self.target(seat, pawn, dice) is not None]
        own = self.pawns[seat]
        in_house = [pawn for pawn in range(4) if own[pawn] == HOUSE]
        exits = [pawn for pawn in moves if own[pawn] == HOUSE]
        if dice == 6 and exits:
            return exits[:1]  # obligat să scoți un pion (oricare din casă e la fel)
        on_start = [pawn for pawn in moves if own[pawn] == 0]
        if in_house and on_start:
            return on_start   # locul de start trebuie eliberat
        return sorted(set(moves), key=lambda pawn: (own[pawn] == HOUSE, pawn))

    def stuck(self, seat: int) -> bool:
        """Niciun pion nu se poate mișca indiferent de zar (toți în casă sau așezați la capătul finalului)."""
        own = self.pawns[seat]
        packed = LAST
        for step in sorted((step for step in own if step >= TRACK), reverse=True):
            if step != packed:
                return False
            packed -= 1
        return all(step == HOUSE or step >= TRACK for step in own)

    def finished(self, seat: int) -> bool:
        return all(step >= TRACK for step in self.pawns[seat])

    # ---------- desfășurare ----------

    def players(self) -> list[int]:
        return [seat for seat, player in enumerate(self.seats) if player]

    def seat_of(self, user_id: int) -> int | None:
        return next((seat for seat, player in enumerate(self.seats) if player and player["id"] == user_id), None)

    def join(self, user_id: int, name: str) -> int:
        if self.status != "lobby":
            raise ValueError("Jocul a început deja. Urmărește-l și intră la următorul.")
        if self.seat_of(user_id) is not None:
            raise ValueError("Ești deja la masă.")
        free = next((seat for seat, player in enumerate(self.seats) if player is None), None)
        if free is None:
            raise ValueError("Masa e plină (4 jucători).")
        self.seats[free] = {"id": user_id, "name": name, "away": False}
        self.note(f"{name} s-a așezat la masă ({COLORS[free]}).")
        return free

    def leave(self, user_id: int):
        seat = self.seat_of(user_id)
        if seat is None:
            return
        name = self.seats[seat]["name"]
        if self.status == "lobby":
            self.seats[seat] = None
            self.note(f"{name} s-a ridicat de la masă.")
        elif self.status == "playing":
            self.seats[seat]["away"] = True  # joacă automat în locul lui, ca jocul să nu se blocheze
            self.note(f"{name} a ieșit; mută automat.")

    def start(self):
        if self.status != "lobby":
            raise ValueError("Jocul a început deja.")
        if len(self.players()) < 2:
            raise ValueError("E nevoie de cel puțin 2 jucători.")
        self.status = "playing"
        self.turn = self.players()[0]
        self.phase, self.dice, self.tries = "roll", None, 0
        self.note("Jocul a început! Fiecare dă o dată pe tură; cu 6 ieși din casă și mai dai o dată.")
        self.touch()

    def next_turn(self):
        order = self.players()
        index = order.index(self.turn)
        self.turn = order[(index + 1) % len(order)]
        self.phase, self.dice, self.legal, self.tries = "roll", None, [], 0
        self.touch()

    def do_roll(self, seat: int):
        if self.status != "playing" or seat != self.turn or self.phase != "roll":
            raise ValueError("Nu e rândul tău să dai cu zarul.")
        self.dice = self.roll()
        name = self.seats[seat]["name"]
        legal = self.legal_moves(seat, self.dice)
        self.last = {"seat": seat, "roll": self.dice}
        if legal:
            self.phase, self.legal = "move", legal
            self.touch()
            return
        # Nicio mutare posibilă: o singură aruncare pe tură, doar 6 mai dă dreptul la încă una.
        if self.dice == 6:
            self.note(f"{name} a dat 6, dar nu poate muta. Mai dă o dată.")
            self.phase, self.legal = "roll", []
            self.touch()
            return
        self.note(f"{name} a dat {self.dice} și nu poate muta.")
        self.next_turn()

    def do_move(self, seat: int, pawn: int):
        if self.status != "playing" or seat != self.turn or self.phase != "move":
            raise ValueError("Nu e rândul tău să muți.")
        if pawn not in self.legal:
            raise ValueError("Pionul ăsta nu poate fi mutat acum.")
        start = self.pawns[seat][pawn]
        destination = self.target(seat, pawn, self.dice)
        name = self.seats[seat]["name"]
        captured = None
        hit = self.victim(seat, destination)
        if hit:
            self.pawns[hit[0]][hit[1]] = HOUSE
            captured = {"seat": hit[0], "pawn": hit[1]}
            self.note(f"{name} l-a trimis acasă pe {self.seats[hit[0]]['name']}. Nu te supăra, frate! 😄")
        elif destination < TRACK and absolute(seat, destination) in SAFE and len(self.occupants(absolute(seat, destination))) > 0:
            self.note(f"{name} a ajuns pe o steluță: aici e în siguranță. ⭐")
        self.pawns[seat][pawn] = destination
        self.move_id += 1
        self.last = {"seat": seat, "pawn": pawn, "from": start, "to": destination, "roll": self.dice, "captured": captured}
        if self.finished(seat):
            self.status, self.winner = "finished", seat
            self.note(f"🏆 {name} a câștigat!")
            self.legal, self.phase = [], "roll"
            return
        if self.dice == 6:
            self.phase, self.dice, self.legal, self.tries = "roll", None, [], 0
            self.touch()
        else:
            self.next_turn()

    def auto(self):
        """Mutare automată (timp expirat sau jucător plecat): dă cu zarul / alege mutarea care scoate un pion advers, altfel cea mai avansată."""
        if self.status != "playing":
            return
        if self.phase == "roll":
            self.do_roll(self.turn)
        else:
            seat = self.turn
            def value(pawn):
                destination = self.target(seat, pawn, self.dice)
                return (self.victim(seat, destination) is not None, self.pawns[seat][pawn])
            self.do_move(seat, max(self.legal, key=value))

    def touch(self):
        self.deadline = time.time() + TURN_SECONDS
        self.move_id += 1

    def note(self, text: str):
        self.log = (self.log + [text])[-6:]

    def state(self) -> dict:
        return {"status": self.status, "theme": self.theme, "seats": self.seats, "pawns": self.pawns, "turn": self.turn, "phase": self.phase,
                "dice": self.dice, "legal": self.legal, "tries": self.tries, "winner": self.winner, "last": self.last, "log": self.log,
                "move_id": self.move_id, "deadline": int(self.deadline * 1000), "colors": COLORS, "safe": sorted(SAFE)}

# ---------- legătura cu live-ul ----------

async def broadcast(app, room):
    from .live import broadcast as send_all
    await send_all(app, room, {"type": "live-ludo", "live_id": room.id, "game": room.ludo.state() if room.ludo else None})
    schedule(app, room)

def schedule(app, room):
    """Ceasul turei: dacă jucătorul nu acționează la timp (sau a plecat), se joacă automat ca să nu se blocheze masa."""
    game = room.ludo
    if not game or game.status != "playing":
        return
    move_id = game.move_id
    player = game.seats[game.turn]
    delay = 1.2 if player and player.get("away") else max(0.5, game.deadline - time.time())

    async def later():
        await asyncio.sleep(delay)
        if room.ludo is game and game.status == "playing" and game.move_id == move_id:
            game.auto()
            await broadcast(app, room)

    asyncio.get_running_loop().create_task(later())

async def host_action(app, room, action: str, data: dict):
    if action == "ludo-open":
        room.ludo = Ludo(str(data.get("theme", "tropical")))
        room.ludo.note("Masa e deschisă. Apasă „Joacă” ca să te așezi.")
    elif action == "ludo-theme" and room.ludo:
        theme = str(data.get("theme", ""))
        if theme in THEMES:
            room.ludo.theme = theme
    elif action == "ludo-start" and room.ludo:
        room.ludo.start()
    elif action == "ludo-close":
        room.ludo = None
    elif action == "ludo-again" and room.ludo:
        old = room.ludo
        room.ludo = Ludo(old.theme)
        room.ludo.seats = [dict(seat, away=False) if seat else None for seat in old.seats]
        room.ludo.note("Partidă nouă! Gazda o pornește când sunteți gata.")
    else:
        raise ValueError("Acțiune necunoscută pentru joc.")
    await broadcast(app, room)

async def player_action(app, room, user, data: dict):
    game = room.ludo
    if not game:
        raise ValueError("Nu e niciun joc deschis.")
    action = data.get("action")
    if action == "join":
        game.join(user.id, user.display_name)
    elif action == "leave":
        game.leave(user.id)
    elif action in ("roll", "move"):
        seat = game.seat_of(user.id)
        if seat is None:
            raise ValueError("Nu joci la această masă.")
        game.seats[seat]["away"] = False
        if action == "roll":
            game.do_roll(seat)
        else:
            pawn = data.get("pawn")
            if not isinstance(pawn, int):
                raise ValueError("Alege un pion.")
            game.do_move(seat, pawn)
    else:
        raise ValueError("Acțiune necunoscută.")
    await broadcast(app, room)
