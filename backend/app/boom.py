"""„Pocnitori” în live: joc original de labirint cu bombe, în timp real, jucat pe server (nimeni nu poate trișa).

Reguli:
- 2–4 jucători pornesc din colțurile hărții. Te miști pe căsuțe (săgeți / WASD sau butoanele de pe ecran).
- Lași o pocnitoare (bombă) pe căsuța ta; după 2,5 secunde explodează în cruce, cât bate flacăra.
- Pereții nu se sparg. Lăzile se sparg și uneori ascund un bonus. Flacăra se oprește în primul perete sau ladă.
- O pocnitoare atinsă de flacără explodează imediat (reacție în lanț).
- Cine e atins de flacără iese din rundă. Ultimul rămas câștigă runda; dacă mor toți deodată, e egal.
- Nu poți trece prin pocnitori (doar de pe cea pe care tocmai ai lăsat-o poți ieși). Cu „șut” le împingi.
- Bonusuri: +1 pocnitoare, +1 flacără, viteză, șut, flacără maximă. Flacăra arde bonusurile de pe jos.
- După 2 minute începe „strânsoarea”: pereți noi cad în spirală dinspre margini; cine e prins iese.
- Câștigă meciul primul care adună 3 runde.
"""
import asyncio
import secrets
import time

W, H = 15, 13
FUSE = 2.5
FLAME = 0.6
KICK_STEP = 0.07
ROUND_SECONDS = 120
SHRINK_EVERY = 0.2
WINS = 3
BREAK = 3.5          # pauza dintre runde
SPAWNS = [(1, 1), (W - 2, H - 2), (W - 2, 1), (1, H - 2)]
COLORS = ["rosu", "albastru", "verde", "galben"]
DIRS = {"up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0)}
THEMES = {"gradina", "iarna", "desert", "ocean", "noapte", "folclor", "craciun", "toamna"}
ITEMS = [("bomb", 30), ("fire", 30), ("speed", 18), ("kick", 12), ("max", 4)]
ITEM_CHANCE = 0.33

# '#' perete, '.' poate primi ladă (după densitatea hărții), 'x' ladă sigură, '_' liber mereu (lângă start).
MAPS = {
    "clasic": ("Clasic", 0.72, [
        "###############",
        "#__.........__#",
        "#_#.#.#.#.#.#_#",
        "#.............#",
        "#.#.#.#.#.#.#.#",
        "#.............#",
        "#.#.#.#.#.#.#.#",
        "#.............#",
        "#.#.#.#.#.#.#.#",
        "#.............#",
        "#_#.#.#.#.#.#_#",
        "#__.........__#",
        "###############",
    ]),
    "labirint": ("Labirint", 0.6, [
        "###############",
        "#__..#...#..__#",
        "#_##.#.#.#.##_#",
        "#....#.#.#....#",
        "###.##.#.##.###",
        "#.............#",
        "#.###.###.###.#",
        "#.............#",
        "###.##.#.##.###",
        "#....#.#.#....#",
        "#_##.#.#.#.##_#",
        "#__..#...#..__#",
        "###############",
    ]),
    "arena": ("Arena deschisă", 0.45, [
        "###############",
        "#__.........__#",
        "#_...#...#..._#",
        "#...#.....#...#",
        "#.............#",
        "#..#...#...#..#",
        "#......#......#",
        "#..#...#...#..#",
        "#.............#",
        "#...#.....#...#",
        "#_...#...#..._#",
        "#__.........__#",
        "###############",
    ]),
    "insule": ("Insule", 0.65, [
        "###############",
        "#__....#....__#",
        "#_#.#..#..#.#_#",
        "#......#......#",
        "#.#.#.....#.#.#",
        "#.............#",
        "####.##.##.####",
        "#.............#",
        "#.#.#.....#.#.#",
        "#......#......#",
        "#_#.#..#..#.#_#",
        "#__....#....__#",
        "###############",
    ]),
    "cetate": ("Cetatea", 0.55, [
        "###############",
        "#__.........__#",
        "#_#.#.#.#.#.#_#",
        "#....xxxxx....#",
        "#.#.x#.#.#x.#.#",
        "#...x.....x...#",
        "#.#.x#.#.#x.#.#",
        "#...x.....x...#",
        "#.#.x#.#.#x.#.#",
        "#....xxxxx....#",
        "#_#.#.#.#.#.#_#",
        "#__.........__#",
        "###############",
    ]),
}

def spiral() -> list[tuple[int, int]]:
    """Căsuțele interioare, de la margine spre centru, în spirală (ordinea „strânsorii”)."""
    order, left, top, right, bottom = [], 1, 1, W - 2, H - 2
    while left <= right and top <= bottom:
        order += [(x, top) for x in range(left, right + 1)]
        order += [(right, y) for y in range(top + 1, bottom + 1)]
        if top < bottom:
            order += [(x, bottom) for x in range(right - 1, left - 1, -1)]
        if left < right:
            order += [(left, y) for y in range(bottom - 1, top, -1)]
        left, top, right, bottom = left + 1, top + 1, right - 1, bottom - 1
    return order

SPIRAL = spiral()

def pick_item(rng) -> str:
    roll = rng.randrange(sum(weight for _, weight in ITEMS))
    for kind, weight in ITEMS:
        if roll < weight:
            return kind
        roll -= weight
    return "bomb"

class Boom:
    def __init__(self, theme: str = "gradina", map_key: str = "clasic"):
        self.theme = theme if theme in THEMES else "gradina"
        self.map = map_key if map_key in MAPS else "clasic"
        self.status = "lobby"   # lobby | playing | round-over | finished
        self.seats: list[dict | None] = [None, None, None, None]
        self.wins = [0, 0, 0, 0]
        self.round = 0
        self.round_winner: int | None = None
        self.winner: int | None = None
        self.log: list[str] = []
        self.version = 0
        self.rng = secrets.SystemRandom()
        self.clock = time.monotonic
        self.reset_board()

    # ---------- pregătire ----------

    def reset_board(self):
        _, density, rows = MAPS[self.map]
        self.grid = [list(row) for row in rows]
        self.hidden: dict[tuple, str] = {}
        for y in range(H):
            for x in range(W):
                cell = self.grid[y][x]
                if cell == "x" or (cell == "." and self.rng.random() < density):
                    self.grid[y][x] = "+"
                    if self.rng.random() < ITEM_CHANCE:
                        self.hidden[(x, y)] = pick_item(self.rng)
                elif cell in "._x":
                    self.grid[y][x] = "."
        self.items: dict[tuple, str] = {}
        self.bombs: list[dict] = []
        self.flames: dict[tuple, float] = {}
        self.players: list[dict | None] = [None] * 4
        self.started_at = self.clock()
        self.shrink_index = 0
        self.next_shrink = 0.0
        self.round_over_at = 0.0
        self.dead_at: float | None = None

    def spawn_players(self):
        for seat, player in enumerate(self.seats):
            if player is None:
                self.players[seat] = None
                continue
            x, y = SPAWNS[seat]
            self.players[seat] = {"x": x, "y": y, "alive": True, "bombs": 1, "fire": 2, "speed": 0, "kick": False,
                                  "dir": None, "tap": None, "ready_at": 0.0, "moved_at": 0.0, "face": "down"}

    def step_time(self, player) -> float:
        return max(0.11, 0.23 - 0.028 * player["speed"])

    # ---------- masa ----------

    def seat_of(self, user_id: int) -> int | None:
        return next((seat for seat, player in enumerate(self.seats) if player and player["id"] == user_id), None)

    def playing(self) -> list[int]:
        return [seat for seat, player in enumerate(self.seats) if player]

    def join(self, user_id: int, name: str) -> int:
        if self.status != "lobby":
            raise ValueError("Meciul a început deja. Urmărește-l și intră la următorul.")
        if self.seat_of(user_id) is not None:
            raise ValueError("Ești deja în joc.")
        free = next((seat for seat, player in enumerate(self.seats) if player is None), None)
        if free is None:
            raise ValueError("Sunt deja 4 jucători.")
        self.seats[free] = {"id": user_id, "name": name}
        self.note(f"{name} intră în joc.")
        self.touch()
        return free

    def leave(self, user_id: int):
        seat = self.seat_of(user_id)
        if seat is None:
            return
        name = self.seats[seat]["name"]
        if self.status == "lobby":
            self.seats[seat] = None
            self.note(f"{name} a ieșit din joc.")
        else:
            player = self.players[seat]
            if player and player["alive"]:
                player["alive"] = False
                self.dead_at = self.clock()
            self.seats[seat]["away"] = True
            self.note(f"{name} a plecat.")
        self.touch()

    def start(self):
        if self.status != "lobby":
            raise ValueError("Meciul a început deja.")
        if len(self.playing()) < 2:
            raise ValueError("E nevoie de cel puțin 2 jucători.")
        self.wins = [0, 0, 0, 0]
        self.new_round()

    def new_round(self):
        self.round += 1
        self.round_winner = None
        self.reset_board()
        self.spawn_players()
        self.status = "playing"
        self.note(f"Runda {self.round}! Primul la {WINS} runde câștigă.")
        self.touch()

    # ---------- comenzile jucătorilor ----------

    def steer(self, seat: int, direction: str | None):
        player = self.players[seat]
        if self.status != "playing" or not player or not player["alive"]:
            return
        if direction is not None and direction not in DIRS:
            raise ValueError("Direcție necunoscută.")
        player["dir"] = direction
        if direction:
            player["tap"] = direction   # o apăsare scurtă tot mută o căsuță
            player["face"] = direction

    def drop(self, seat: int):
        player = self.players[seat]
        if self.status != "playing" or not player or not player["alive"]:
            return
        x, y = player["x"], player["y"]
        if self.bomb_at(x, y) or sum(1 for bomb in self.bombs if bomb["seat"] == seat) >= player["bombs"]:
            return
        self.bombs.append({"id": secrets.token_hex(4), "x": x, "y": y, "seat": seat, "fire": player["fire"],
                           "at": self.clock() + FUSE, "slide": None, "slide_at": 0.0})
        self.touch()

    # ---------- lumea ----------

    def bomb_at(self, x: int, y: int):
        return next((bomb for bomb in self.bombs if bomb["x"] == x and bomb["y"] == y), None)

    def player_at(self, x: int, y: int):
        return any(player and player["alive"] and player["x"] == x and player["y"] == y for player in self.players)

    def solid(self, x: int, y: int) -> bool:
        return not (0 <= x < W and 0 <= y < H) or self.grid[y][x] in "#+"

    def try_move(self, seat: int, player: dict, direction: str, now: float) -> bool:
        dx, dy = DIRS[direction]
        x, y = player["x"] + dx, player["y"] + dy
        if self.solid(x, y):
            return False
        bomb = self.bomb_at(x, y)
        if bomb:
            if player["kick"] and not bomb["slide"]:
                bomb["slide"], bomb["slide_at"] = direction, now
                self.touch()
            return False
        player["x"], player["y"] = x, y
        player["face"] = direction
        player["moved_at"] = now
        player["ready_at"] = now + self.step_time(player)
        item = self.items.pop((x, y), None)
        if item:
            self.take(seat, player, item)
        if (x, y) in self.flames:
            self.kill(seat)
        return True

    def take(self, seat: int, player: dict, item: str):
        if item == "bomb":
            player["bombs"] = min(8, player["bombs"] + 1)
        elif item == "fire":
            player["fire"] = min(10, player["fire"] + 1)
        elif item == "speed":
            player["speed"] = min(4, player["speed"] + 1)
        elif item == "kick":
            player["kick"] = True
        elif item == "max":
            player["fire"] = 10
        player["got"] = {"item": item, "at": int(time.time() * 1000)}

    def kill(self, seat: int):
        player = self.players[seat]
        if player and player["alive"]:
            player["alive"] = False
            player["dir"] = None
            self.dead_at = self.clock()
            self.note(f"💥 {self.seats[seat]['name']} a fost pocnit!")

    def explode(self, first: dict, now: float):
        queue, burned_crates = [first], []
        while queue:
            bomb = queue.pop()
            if bomb not in self.bombs:
                continue
            self.bombs.remove(bomb)
            cells = [(bomb["x"], bomb["y"])]
            for dx, dy in DIRS.values():
                for reach in range(1, bomb["fire"] + 1):
                    x, y = bomb["x"] + dx * reach, bomb["y"] + dy * reach
                    if not (0 <= x < W and 0 <= y < H) or self.grid[y][x] == "#":
                        break
                    cells.append((x, y))
                    if self.grid[y][x] == "+":
                        burned_crates.append((x, y))
                        break
                    other = self.bomb_at(x, y)
                    if other:
                        queue.append(other)
                        break
            for cell in cells:
                self.flames[cell] = now + FLAME
                self.items.pop(cell, None)
                other = self.bomb_at(*cell)
                if other:
                    queue.append(other)
        for x, y in burned_crates:
            self.grid[y][x] = "."
            item = self.hidden.pop((x, y), None)
            if item:
                self.items[(x, y)] = item   # bonusul apare după explozie și nu arde în aceeași flacără
        self.touch()

    def tick(self):
        """Un pas al lumii (de ~20 de ori pe secundă)."""
        now = self.clock()
        if self.status == "round-over":
            if now >= self.round_over_at:
                self.new_round()
            return
        if self.status != "playing":
            return
        # mișcarea
        for seat, player in enumerate(self.players):
            if not player or not player["alive"]:
                continue
            direction = player["dir"] or player["tap"]
            if direction and now >= player["ready_at"]:
                player["tap"] = None
                if self.try_move(seat, player, direction, now):
                    self.touch()
        # pocnitorile împinse alunecă
        for bomb in self.bombs:
            if bomb["slide"] and now - bomb["slide_at"] >= KICK_STEP:
                dx, dy = DIRS[bomb["slide"]]
                x, y = bomb["x"] + dx, bomb["y"] + dy
                if self.solid(x, y) or self.bomb_at(x, y) or self.player_at(x, y):
                    bomb["slide"] = None
                else:
                    bomb["x"], bomb["y"], bomb["slide_at"] = x, y, now
                    if (x, y) in self.flames:
                        bomb["at"] = now
                self.touch()
        # exploziile
        for bomb in sorted(self.bombs, key=lambda item: item["at"]):
            if bomb in self.bombs and (now >= bomb["at"] or (bomb["x"], bomb["y"]) in self.flames):
                self.explode(bomb, now)
        # flăcările
        expired = [cell for cell, until in self.flames.items() if until <= now]
        for cell in expired:
            del self.flames[cell]
        if expired:
            self.touch()
        for seat, player in enumerate(self.players):
            if player and player["alive"] and (player["x"], player["y"]) in self.flames:
                self.kill(seat)
        # strânsoarea
        if now - self.started_at >= ROUND_SECONDS and self.shrink_index < len(SPIRAL) and now >= self.next_shrink:
            self.next_shrink = now + SHRINK_EVERY
            x, y = SPIRAL[self.shrink_index]
            self.shrink_index += 1
            self.grid[y][x] = "#"
            self.items.pop((x, y), None)
            self.hidden.pop((x, y), None)
            self.bombs = [bomb for bomb in self.bombs if (bomb["x"], bomb["y"]) != (x, y)]
            for seat, player in enumerate(self.players):
                if player and player["alive"] and (player["x"], player["y"]) == (x, y):
                    self.kill(seat)
            self.touch()
        # sfârșitul rundei: o mică pauză ca morțile simultane să conteze ca egal
        alive = [seat for seat, player in enumerate(self.players) if player and player["alive"]]
        if len(alive) <= 1 and self.dead_at is not None and now - self.dead_at >= 0.7:
            self.finish_round(alive[0] if alive else None, now)

    def finish_round(self, survivor: int | None, now: float):
        self.round_winner = survivor
        if survivor is None:
            self.note("Egal! Nimeni n-a scăpat.")
        else:
            self.wins[survivor] += 1
            self.note(f"🏅 {self.seats[survivor]['name']} câștigă runda {self.round}.")
        champion = next((seat for seat, count in enumerate(self.wins) if count >= WINS), None)
        if champion is not None:
            self.status, self.winner = "finished", champion
            self.note(f"🏆 {self.seats[champion]['name']} câștigă meciul!")
        else:
            self.status, self.round_over_at = "round-over", now + BREAK
        self.touch()

    # ---------- stare ----------

    def touch(self):
        self.version += 1

    def note(self, text: str):
        self.log = (self.log + [text])[-5:]

    def state(self) -> dict:
        now = self.clock()
        wall = time.time() * 1000
        at = lambda moment: int(wall + (moment - now) * 1000)   # timpul serverului în ms, ca să-l poată număra și ecranul
        players = []
        for seat, player in enumerate(self.players):
            if not player:
                players.append(None)
                continue
            players.append({"x": player["x"], "y": player["y"], "alive": player["alive"], "bombs": player["bombs"], "fire": player["fire"],
                            "speed": player["speed"], "kick": player["kick"], "face": player["face"], "step": int(self.step_time(player) * 1000),
                            "got": player.get("got")})
        return {
            "status": self.status, "theme": self.theme, "map": self.map, "maps": {key: value[0] for key, value in MAPS.items()},
            "seats": self.seats, "wins": self.wins, "target": WINS, "round": self.round, "round_winner": self.round_winner, "winner": self.winner,
            "grid": ["".join(row) for row in self.grid], "items": [[x, y, kind] for (x, y), kind in self.items.items()],
            "bombs": [{"id": bomb["id"], "x": bomb["x"], "y": bomb["y"], "seat": bomb["seat"], "at": at(bomb["at"])} for bomb in self.bombs],
            "flames": [[x, y] for (x, y) in self.flames],
            "players": players, "hurry_at": at(self.started_at + ROUND_SECONDS), "next_round": at(self.round_over_at) if self.status == "round-over" else None,
            "now": int(wall), "log": self.log, "version": self.version, "colors": COLORS,
        }

# ---------- legătura cu live-ul ----------

async def broadcast(app, room):
    from .live import broadcast as send_all
    await send_all(app, room, {"type": "live-boom", "live_id": room.id, "game": room.boom.state() if room.boom else None})

def run(app, room):
    """Ceasul jocului: ~20 de pași pe secundă cât timp se joacă; trimite starea doar când s-a schimbat ceva."""
    game = room.boom
    if not game or getattr(game, "task", None):
        return

    async def loop():
        sent = -1
        try:
            while room.boom is game and game.status in ("playing", "round-over"):
                game.tick()
                if game.version != sent:
                    sent = game.version
                    await broadcast(app, room)
                await asyncio.sleep(0.05)
        finally:
            game.task = None
        if room.boom is game:
            await broadcast(app, room)

    game.task = asyncio.get_running_loop().create_task(loop())

async def host_action(app, room, action: str, data: dict):
    if action == "boom-open":
        room.boom = Boom(str(data.get("theme", "gradina")), str(data.get("map", "clasic")))
        room.boom.note("Jocul e deschis. Apasă „Joacă” ca să intri.")
    elif action == "boom-theme" and room.boom:
        theme = str(data.get("theme", ""))
        if theme in THEMES:
            room.boom.theme = theme
            room.boom.touch()
    elif action == "boom-map" and room.boom:
        key = str(data.get("map", ""))
        if room.boom.status != "lobby":
            raise ValueError("Harta se alege înainte de meci.")
        if key in MAPS:
            room.boom.map = key
            room.boom.reset_board()
            room.boom.touch()
    elif action == "boom-start" and room.boom:
        room.boom.start()
    elif action == "boom-close":
        room.boom = None
    elif action == "boom-again" and room.boom:
        old = room.boom
        room.boom = Boom(old.theme, old.map)
        room.boom.seats = [{"id": seat["id"], "name": seat["name"]} if seat and not seat.get("away") else None for seat in old.seats]
        room.boom.note("Meci nou! Gazda îl pornește când sunteți gata.")
    else:
        raise ValueError("Acțiune necunoscută pentru joc.")
    await broadcast(app, room)
    run(app, room)

async def player_action(app, room, user, data: dict):
    game = room.boom
    if not game:
        raise ValueError("Nu e niciun joc deschis.")
    action = data.get("action")
    if action == "join":
        game.join(user.id, user.display_name)
    elif action == "leave":
        game.leave(user.id)
    elif action in ("dir", "bomb"):
        seat = game.seat_of(user.id)
        if seat is None:
            return   # spectatorii doar privesc
        if action == "dir":
            direction = data.get("dir")
            game.steer(seat, direction if isinstance(direction, str) else None)
            return   # ceasul jocului face mutarea și trimite starea
        game.drop(seat)
        return
    else:
        raise ValueError("Acțiune necunoscută.")
    await broadcast(app, room)
