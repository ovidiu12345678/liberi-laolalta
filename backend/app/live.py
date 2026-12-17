"""Live-uri video și apeluri: serverul doar pune oamenii în legătură (semnalizare WebRTC) și ține jocurile.

Imaginea și sunetul circulă direct între dispozitive (WebRTC). Cine e „pe scenă” (gazda și până la 3 invitați)
trimite câte o conexiune fiecărui om din cameră, deci un live merge bine pentru zeci de spectatori; pentru mii
e nevoie de un server media (SFU).
"""
import base64
import hashlib
import hmac
import os
import random
import secrets
import time
import unicodedata
from collections import deque
from dataclasses import dataclass, field
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy import select, update
from .models import LiveStream, User
from .permissions import blocked, friendship
from .schemas import PublicUser, StrictInput
from .security import current_user, db_session
from .services import notify, now_iso

router = APIRouter(prefix="/api/v1")

# Ghicitori: primul răspuns e cel afișat; toate se verifică fără diacritice, oriunde în comentariu.
RIDDLES = [
    ("Am dinți, dar nu mușc. Ce sunt?", ["pieptenele", "pieptene", "pieptan", "pieptanul"]),
    ("Am limbi, dar nu vorbesc, și arăt mereu cât e ceasul. Ce sunt?", ["ceasul", "ceas", "ceasornic", "ceasornicul"]),
    ("Am un singur ochi și o coadă lungă de ață. Ce sunt?", ["acul", "ac"]),
    ("Am gât, dar n-am cap. Ce sunt?", ["sticla", "sticluta", "butelia"]),
    ("Cu cât iei mai mult din mine, cu atât mă fac mai mare. Ce sunt?", ["groapa", "gaura"]),
    ("Zbor fără aripi și plâng fără ochi. Ce sunt?", ["norul", "nor", "norii"]),
    ("Am clape albe și negre, dar nu deschid nicio ușă. Ce sunt?", ["pianul", "pian"]),
    ("Vin noaptea nechemate și pleacă dimineața nefurate. Ce sunt?", ["stele", "stelele", "steaua"]),
    ("Cu cât sunt mai ud, cu atât usuc mai bine. Ce sunt?", ["prosopul", "prosop", "stergar", "stergarul"]),
    ("Urcă mereu și nu coboară niciodată. Ce este?", ["vârsta", "anii", "varsta noastra"]),
    ("Am orașe fără case, râuri fără apă și păduri fără copaci. Ce sunt?", ["harta", "harta lumii"]),
    ("Câmpul e alb, sămânța e neagră; cine o seamănă, tot el o citește. Ce e?", ["scrisul", "scris", "scrisoare", "scrisoarea", "carte", "cartea", "foaia"]),
    ("O poți prinde, dar nu o poți arunca. Ce e?", ["răceala", "gripa", "guturaiul"]),
    ("Am dinți de oțel și tai lemne toată ziua. Ce sunt?", ["fierăstrăul", "fierastrau", "ferastrau", "ferastraul"]),
    ("Cu cât e mai mult din mine, cu atât vezi mai puțin. Ce sunt?", ["întunericul", "intuneric", "bezna", "ceata"]),
    ("Se sparge dacă îi spui numele. Ce e?", ["tăcerea", "tacere", "linistea", "liniste"]),
    ("Are patru picioare dimineața, două la amiază și trei seara. Cine e?", ["omul", "om"]),
    ("Toată ziua umblă după tine și noaptea dispare. Ce e?", ["umbra", "umbra ta"]),
    ("Am coajă tare, miez bun, și cad din nuc toamna. Ce sunt?", ["nuca", "nucile", "nuci"]),
    ("Albă ca neaua, cade din cer fără să se lovească. Ce e?", ["zăpada", "zapada", "fulgii", "fulg", "neaua", "ninsoarea"]),
]
REACTIONS = {"❤️", "👏", "😂", "🔥", "🌸", "🎻", "🇷🇴", "😮"}
MAX_GUESTS = 3
CALL_KINDS = {"invite", "accept", "decline", "busy", "offer", "answer", "ice", "end"}

def plain(text: str) -> str:
    text = unicodedata.normalize("NFKD", text.casefold())
    return "".join(char if char.isalnum() else " " for char in text if not unicodedata.combining(char))

def riddle_solved(answer: str, accepted: list[str]) -> bool:
    words = f" {' '.join(plain(answer).split())} "
    return any(f" {plain(item).strip()} " in words for item in accepted)

@dataclass
class LiveRoom:
    id: int
    host_id: int
    title: str
    viewers: set = field(default_factory=set)
    names: dict = field(default_factory=dict)
    comments: deque = field(default_factory=lambda: deque(maxlen=40))
    scores: dict = field(default_factory=dict)
    game: dict | None = None
    answer: list | None = None
    votes: dict = field(default_factory=dict)
    used: set = field(default_factory=set)
    ludo: object | None = None  # masa de „Nu te supăra, frate”, dacă e deschisă
    boom: object | None = None  # „Pocnitori”, dacă e deschis
    guests: list = field(default_factory=list)    # invitații de pe scenă (id-uri), în ordinea intrării
    requests: list = field(default_factory=list)  # cei care au cerut să intre pe cameră

def rooms(app) -> dict[int, LiveRoom]:
    if not hasattr(app.state, "live_rooms"):
        app.state.live_rooms = {}
    return app.state.live_rooms

def public(user):
    return PublicUser.model_validate(user).model_dump()

def can_watch(db, viewer_id, live):
    if viewer_id == live.host_id:
        return True
    if blocked(db, viewer_id, live.host_id):
        return False
    if live.visibility == "public":
        return True
    relationship = friendship(db, viewer_id, live.host_id)
    return bool(relationship and relationship.status == "accepted")

def live_output(db, live, room):
    return {"id": live.id, "title": live.title, "visibility": live.visibility, "started_at": live.started_at,
            "host": public(db.get(User, live.host_id)), "viewers": len(room.viewers) if room else 0}

class LiveInput(StrictInput):
    title: str = Field(min_length=2, max_length=120)
    visibility: str = Field(default="friends", pattern="^(public|friends)$")

@router.get("/rtc/config")
def rtc_config(user=Depends(current_user)):
    """Serverele ICE pentru WebRTC. STUN ajunge în aceeași rețea și în multe rețele casnice;
    pentru rețele mobile stricte e nevoie de TURN (de ex. coturn), configurat prin TURN_URLS + TURN_SECRET."""
    servers = [{"urls": [url.strip() for url in os.getenv("STUN_URLS", "stun:stun.l.google.com:19302,stun:stun1.l.google.com:3478").split(",") if url.strip()]}]
    turn_urls = [url.strip() for url in os.getenv("TURN_URLS", "").split(",") if url.strip()]
    secret = os.getenv("TURN_SECRET", "")
    if turn_urls and secret:
        # Parole temporare (coturn „use-auth-secret”): expiră după 6 ore, nu se păstrează nicăieri.
        username = f"{int(time.time()) + 6 * 3600}:{user.id}"
        credential = base64.b64encode(hmac.new(secret.encode(), username.encode(), hashlib.sha1).digest()).decode()
        servers.append({"urls": turn_urls, "username": username, "credential": credential})
    return {"iceServers": servers}

def end_live(db, live):
    live.ended_at = now_iso()
    db.commit()

@router.get("/live")
def list_lives(request: Request, user=Depends(current_user), db=Depends(db_session)):
    result = []
    for live in db.scalars(select(LiveStream).where(LiveStream.ended_at.is_(None)).order_by(LiveStream.id.desc())).all():
        room = rooms(request.app).get(live.id)
        if room and can_watch(db, user.id, live):
            result.append(live_output(db, live, room))
    return result

@router.post("/live", status_code=201)
async def start_live(payload: LiveInput, request: Request, user=Depends(current_user), db=Depends(db_session)):
    app = request.app
    app.state.limiter.check("live:" + str(user.id), limit=6)
    for old in db.scalars(select(LiveStream).where(LiveStream.host_id == user.id, LiveStream.ended_at.is_(None))).all():
        await close_room(app, db, old)
    live = LiveStream(host_id=user.id, title=" ".join(payload.title.split()), visibility=payload.visibility, started_at=now_iso())
    db.add(live)
    db.commit()
    room = rooms(app)[live.id] = LiveRoom(id=live.id, host_id=user.id, title=live.title)
    # Prietenii află că ai intrat live (notificare + anunț instant dacă sunt conectați).
    from .chat import chat_peers
    friends = chat_peers(db, user.id)
    for friend_id in friends:
        notify(db, friend_id, f"{user.display_name} a intrat live: {live.title}", "live", user.id)
    db.commit()
    output = live_output(db, live, room)
    for friend_id in friends:
        await app.state.chat_hub.send(friend_id, {"type": "live-started", "live": output})
    return output

@router.post("/live/{live_id}/end", status_code=204)
async def stop_live(live_id: int, request: Request, user=Depends(current_user), db=Depends(db_session)):
    live = db.get(LiveStream, live_id)
    if not live or live.host_id != user.id:
        raise HTTPException(404, "Live-ul nu este disponibil.")
    await close_room(request.app, db, live)
    return Response(status_code=204)

async def close_room(app, db, live):
    room = rooms(app).pop(live.id, None)
    if live.ended_at is None:
        end_live(db, live)
    if room:
        for viewer in room.viewers:
            await app.state.chat_hub.send(viewer, {"type": "live-ended", "live_id": live.id})

async def broadcast(app, room, event):
    for user_id in {room.host_id, *room.viewers}:
        await app.state.chat_hub.send(user_id, event)

def stage_state(db, room):
    users = lambda ids: [public(user) for user in (db.get(User, user_id) for user_id in ids) if user]
    return {"guests": users(room.guests), "requests": users(room.requests)}

async def broadcast_stage(app, db, room):
    await broadcast(app, room, {"type": "live-stage", "live_id": room.id, **stage_state(db, room)})

def on_stage(room, user_id):
    return user_id == room.host_id or user_id in room.guests

def scoreboard(room):
    top = sorted(room.scores.items(), key=lambda item: -item[1])[:5]
    return [{"id": user_id, "name": room.names.get(user_id, "?"), "points": points} for user_id, points in top]

class LiveError(Exception):
    pass

async def handle_live(app, socket, db, user_id, data):
    """Mesajele de live care vin pe conexiunea în timp real (aceeași cu chatul)."""
    kind = data.get("type")
    room = rooms(app).get(int(data.get("live_id", 0)))
    live = db.get(LiveStream, room.id) if room else None
    if not room or not live or live.ended_at is not None:
        raise LiveError("Live-ul s-a încheiat.")
    user = db.get(User, user_id)
    is_host = user_id == room.host_id

    if kind == "live-join":
        if not can_watch(db, user_id, live):
            raise LiveError("Nu ai acces la acest live.")
        if not is_host:
            fresh = user_id not in room.viewers
            room.viewers.add(user_id)
            room.names[user_id] = user.display_name
            if fresh:
                await broadcast(app, room, {"type": "live-joined", "live_id": room.id, "viewer": public(user)})
        await socket.send_json({"type": "live-state", "live": live_output(db, live, room), "comments": list(room.comments),
                                "game": room.game, "scores": scoreboard(room), **stage_state(db, room),
                                "ludo": room.ludo.state() if room.ludo else None,
                                "boom": room.boom.state() if room.boom else None})
        await broadcast(app, room, {"type": "live-count", "live_id": room.id, "viewers": len(room.viewers)})
        return

    if kind == "live-leave":
        await leave_room(app, room, user_id)
        return

    if not is_host and user_id not in room.viewers:
        raise LiveError("Intră mai întâi în live.")

    if kind == "live-signal":
        # Fiecare conexiune are un „emițător” (pub): cine e pe scenă și își trimite imaginea celuilalt.
        target = int(data.get("to", 0))
        signal = data.get("signal")
        if not isinstance(signal, dict) or signal.get("kind") not in {"want", "offer", "answer", "ice"}:
            raise LiveError("Semnal invalid.")
        publisher = signal.get("pub")
        members = {room.host_id, *room.viewers}
        if target in members and target != user_id and publisher in (user_id, target) and on_stage(room, publisher):
            await app.state.chat_hub.send(target, {"type": "live-signal", "live_id": room.id, "from": user_id, "signal": signal})
        return

    if kind == "live-stage":
        action = data.get("action")
        target = int(data.get("user_id") or 0)
        if action == "request" and not is_host:
            if user_id in room.guests or user_id in room.requests:
                return
            if len(room.requests) >= 10:
                raise LiveError("Sunt deja multe cereri. Încearcă puțin mai târziu.")
            room.requests.append(user_id)
            await app.state.chat_hub.send(room.host_id, {"type": "live-request", "live_id": room.id, "viewer": public(user)})
        elif action == "cancel" or action == "leave":
            if user_id in room.requests:
                room.requests.remove(user_id)
            if user_id in room.guests:
                room.guests.remove(user_id)
        elif action == "accept" and is_host:
            if target not in room.requests or target not in room.viewers:
                raise LiveError("Cererea nu mai este valabilă.")
            if len(room.guests) >= MAX_GUESTS:
                raise LiveError(f"Pe scenă încap cel mult {MAX_GUESTS} invitați.")
            room.requests.remove(target)
            room.guests.append(target)
        elif action == "decline" and is_host:
            if target in room.requests:
                room.requests.remove(target)
                await app.state.chat_hub.send(target, {"type": "live-declined", "live_id": room.id})
        elif action == "remove" and is_host:
            if target in room.guests:
                room.guests.remove(target)
        else:
            raise LiveError("Acțiune necunoscută.")
        await broadcast_stage(app, db, room)
        return

    if kind == "live-comment":
        body = " ".join(str(data.get("body", "")).split())[:200]
        if not body:
            return
        app.state.limiter.check(f"live-comment:{user_id}", limit=20)
        comment = {"id": secrets.token_hex(6), "user": {"id": user_id, "name": user.display_name}, "body": body}
        room.comments.append(comment)
        await broadcast(app, room, {"type": "live-comment", "live_id": room.id, "comment": comment})
        game = room.game
        if game and game["kind"] == "riddle" and game["status"] == "open" and not is_host and riddle_solved(body, room.answer or []):
            room.scores[user_id] = room.scores.get(user_id, 0) + 1
            room.game = {**game, "status": "solved", "answer": room.answer[0], "winner": {"id": user_id, "name": user.display_name}}
            await broadcast(app, room, {"type": "live-game", "live_id": room.id, "game": room.game})
            await broadcast(app, room, {"type": "live-scores", "live_id": room.id, "scores": scoreboard(room)})
        return

    if kind == "live-react":
        emoji = data.get("emoji")
        if emoji not in REACTIONS:
            return
        app.state.limiter.check(f"live-react:{user_id}", limit=90)
        await broadcast(app, room, {"type": "live-react", "live_id": room.id, "emoji": emoji})
        return

    if kind == "live-vote":
        game = room.game
        option = data.get("option")
        if not game or game["kind"] != "poll" or game["status"] != "open" or not isinstance(option, int) or not 0 <= option < len(game["options"]):
            raise LiveError("Votul nu mai este deschis.")
        room.votes[user_id] = option
        counts = [0] * len(game["options"])
        for choice in room.votes.values():
            counts[choice] += 1
        room.game = {**game, "counts": counts}
        await broadcast(app, room, {"type": "live-game", "live_id": room.id, "game": room.game})
        return

    if kind == "live-ludo":
        from . import ludo
        try:
            await ludo.player_action(app, room, user, data)
        except ValueError as error:
            raise LiveError(str(error))
        return

    if kind == "live-boom":
        from . import boom
        try:
            await boom.player_action(app, room, user, data)
        except ValueError as error:
            raise LiveError(str(error))
        return

    if kind == "live-game":
        if not is_host:
            raise LiveError("Doar gazda pornește jocurile.")
        action = data.get("action")
        if str(action).startswith("boom-"):
            from . import boom
            try:
                await boom.host_action(app, room, action, data)
            except ValueError as error:
                raise LiveError(str(error))
            return
        if str(action).startswith("ludo-"):
            from . import ludo
            try:
                await ludo.host_action(app, room, action, data)
            except ValueError as error:
                raise LiveError(str(error))
            return
        if action == "riddle":
            choices = [index for index in range(len(RIDDLES)) if index not in room.used] or list(range(len(RIDDLES)))
            if len(choices) == len(RIDDLES):
                room.used.clear()
            index = random.choice(choices)
            room.used.add(index)
            question, room.answer = RIDDLES[index]
            room.game = {"kind": "riddle", "question": question, "status": "open"}
        elif action == "reveal" and room.game and room.game["kind"] == "riddle":
            room.game = {**room.game, "status": "revealed", "answer": (room.answer or ["?"])[0]}
        elif action == "poll":
            question = " ".join(str(data.get("question", "")).split())[:140]
            options = [" ".join(str(item).split())[:60] for item in data.get("options", []) if str(item).strip()][:4]
            if len(question) < 2 or len(options) < 2:
                raise LiveError("Sondajul are nevoie de o întrebare și cel puțin două variante.")
            room.votes = {}
            room.game = {"kind": "poll", "question": question, "options": options, "counts": [0] * len(options), "status": "open"}
        elif action == "poll-end" and room.game and room.game["kind"] == "poll":
            room.game = {**room.game, "status": "closed"}
        elif action == "wheel":
            if not room.viewers:
                raise LiveError("Roata are nevoie de cel puțin un spectator.")
            winner = random.choice(sorted(room.viewers))
            room.scores[winner] = room.scores.get(winner, 0) + 1
            names = [room.names[viewer] for viewer in sorted(room.viewers)][:12]
            room.game = {"kind": "wheel", "names": names, "winner": {"id": winner, "name": room.names[winner]}, "spin": secrets.token_hex(4)}
            await broadcast(app, room, {"type": "live-scores", "live_id": room.id, "scores": scoreboard(room)})
        elif action == "clear":
            room.game = None
        else:
            raise LiveError("Acțiune necunoscută.")
        await broadcast(app, room, {"type": "live-game", "live_id": room.id, "game": room.game})
        return

    raise LiveError("Mesaj necunoscut.")

async def leave_room(app, room, user_id):
    if room.boom and room.boom.seat_of(user_id) is not None:
        from . import boom
        room.boom.leave(user_id)
        if room.boom.status == "lobby":
            await boom.broadcast(app, room)
    if room.ludo and room.ludo.seat_of(user_id) is not None:
        from . import ludo
        room.ludo.leave(user_id)
        await ludo.broadcast(app, room)
    if user_id in room.viewers:
        room.viewers.discard(user_id)
        changed = user_id in room.guests or user_id in room.requests
        room.guests = [guest for guest in room.guests if guest != user_id]
        room.requests = [request for request in room.requests if request != user_id]
        await broadcast(app, room, {"type": "live-viewer-left", "live_id": room.id, "viewer_id": user_id})
        await broadcast(app, room, {"type": "live-count", "live_id": room.id, "viewers": len(room.viewers)})
        if changed:
            with app.state.session_factory() as db:
                await broadcast_stage(app, db, room)

async def disconnected(app, user_id):
    """Ultima conexiune a utilizatorului s-a închis: iese din live-uri; dacă era gazdă, live-ul se încheie."""
    for room in list(rooms(app).values()):
        if room.host_id == user_id:
            with app.state.session_factory() as db:
                live = db.get(LiveStream, room.id)
                if live:
                    await close_room(app, db, live)
        else:
            await leave_room(app, room, user_id)

def end_orphaned(engine_session_factory):
    """La pornire nu există camere în memorie: live-urile rămase deschise sunt de fapt încheiate."""
    with engine_session_factory() as db:
        db.execute(update(LiveStream).where(LiveStream.ended_at.is_(None)).values(ended_at=now_iso()))
        db.commit()

async def handle_call(app, socket, db, user_id, data, can_chat):
    """Apel audio/video între doi prieteni: transmitem semnalele WebRTC între cei doi."""
    signal = data.get("signal")
    target = int(data.get("to", 0))
    if not isinstance(signal, dict) or signal.get("kind") not in CALL_KINDS:
        raise LiveError("Semnal de apel invalid.")
    if not can_chat(db, user_id, target):
        raise LiveError("Poți apela doar prietenii.")
    hub = app.state.chat_hub
    caller = db.get(User, user_id)
    if signal["kind"] == "invite":
        app.state.limiter.check(f"call:{user_id}", limit=15)
        if not hub.clients.get(target):
            notify(db, target, f"{caller.display_name} a încercat să te sune.", "call", user_id)
            db.commit()
            await socket.send_json({"type": "call", "from": public(db.get(User, target)), "signal": {"kind": "unavailable", "call_id": signal.get("call_id")}})
            return
    await hub.send(target, {"type": "call", "from": public(caller), "signal": signal})
    if signal["kind"] == "end" and signal.get("missed"):
        notify(db, target, f"Apel ratat de la {caller.display_name}.", "call", user_id)
        db.commit()




