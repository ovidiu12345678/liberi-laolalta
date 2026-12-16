import asyncio
import json
import time
from collections import defaultdict
from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from pydantic import Field, ValidationError, model_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from .media import bind_media, media_info
from .models import AuthSession, Message, User
from .permissions import blocked, friendship
from .schemas import StrictInput
from .security import current_user, db_session
from .services import notify, now_iso
import jwt

router = APIRouter(prefix="/api/v1/chat")

class ChatInput(StrictInput):
    recipient_id: int = Field(gt=0)
    body: str = Field(default="", max_length=3000)
    media_id: str | None = None
    client_id: str = Field(min_length=8, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")

    @model_validator(mode="after")
    def content_required(self):
        self.body = self.body.strip()
        if not self.body and not self.media_id:
            raise ValueError("Scrie un mesaj sau atașează un fișier.")
        return self

def can_chat(db, sender, recipient):
    relationship = friendship(db, sender, recipient)
    return sender != recipient and relationship is not None and relationship.status == "accepted" and not blocked(db, sender, recipient)

def message_output(db, message):
    return {"id": message.id, "sender_id": message.sender_id, "recipient_id": message.recipient_id, "body": message.body, "created_at": message.created_at, "client_id": message.client_id, "attachment": media_info(db, message.media_id)}

class ChatHub:
    def __init__(self):
        self.clients = defaultdict(set)

    async def send(self, user_id, event):
        for socket in list(self.clients.get(user_id, set())):
            try:
                with socket.app.state.session_factory() as db:
                    session = db.get(AuthSession, socket.state.session_id)
                    if not session or session.expires_at <= time.time():
                        await socket.close(code=1008)
                        self.clients[user_id].discard(socket)
                        continue
                await socket.send_json(event)
            except (RuntimeError, WebSocketDisconnect):
                self.clients[user_id].discard(socket)

@router.get("/{user_id}/messages")
def history(user_id: int, before_id: int | None = Query(default=None, gt=0), user=Depends(current_user), db=Depends(db_session)):
    if not can_chat(db, user.id, user_id):
        raise HTTPException(404, "Conversația nu este disponibilă. Chatul este disponibil între prieteni.")
    query = select(Message).where(or_(and_(Message.sender_id == user.id, Message.recipient_id == user_id), and_(Message.sender_id == user_id, Message.recipient_id == user.id)))
    if before_id:
        query = query.where(Message.id < before_id)
    messages = db.scalars(query.order_by(Message.id.desc()).limit(50)).all()
    return [message_output(db, message) for message in reversed(messages)]

@router.websocket("/ws")
async def socket_chat(socket: WebSocket):
    origin = socket.headers.get("origin")
    if origin and origin not in socket.app.state.allowed_origins:
        await socket.close(code=1008)
        return
    await socket.accept()
    hub = socket.app.state.chat_hub
    user_id = None
    try:
        initial = await asyncio.wait_for(socket.receive_text(), timeout=10)
        if len(initial) > 8192:
            await socket.close(code=1008)
            return
        payload = json.loads(initial)
        claims = jwt.decode(payload.get("token", ""), socket.app.state.jwt_secret, algorithms=["HS256"], audience="liberi-web", issuer="liberi-laolalta", options={"require": ["sub", "jti", "exp", "iat"]})
        user_id = int(claims["sub"])
        with socket.app.state.session_factory() as db:
            session = db.get(AuthSession, claims["jti"])
            if not session or session.user_id != user_id or session.expires_at <= time.time():
                await socket.close(code=1008)
                return
        hub.clients[user_id].add(socket)
        socket.state.session_id = claims["jti"]
        await socket.send_json({"type": "ready"})
        while True:
            # Recheck revocation/expiry at least every 15 seconds, even while idle.
            try:
                text = await asyncio.wait_for(socket.receive_text(), timeout=15)
            except asyncio.TimeoutError:
                text = '{"type":"ping"}'
            with socket.app.state.session_factory() as db:
                session = db.get(AuthSession, claims["jti"])
                if not session or session.user_id != user_id or session.expires_at <= time.time():
                    await socket.close(code=1008)
                    return
                if len(text) > 16384:
                    await socket.close(code=1009)
                    return
                try:
                    data = json.loads(text)
                    if data.get("type") == "ping":
                        await socket.send_json({"type": "pong"})
                        continue
                    message = ChatInput.model_validate(data)
                    if not can_chat(db, user_id, message.recipient_id):
                        raise HTTPException(403, "Mesajele sunt disponibile numai între prieteni care nu s-au blocat.")
                    existing = db.scalar(select(Message).where(Message.sender_id == user_id, Message.client_id == message.client_id))
                    if existing:
                        if existing.recipient_id != message.recipient_id:
                            raise HTTPException(409, "Identificator de mesaj deja folosit.")
                        await socket.send_json({"type": "message", "message": message_output(db, existing)})
                        continue
                    socket.app.state.limiter.check("chat:" + str(user_id), limit=60)
                    bind_media(db, message.media_id, user_id)
                    record = Message(sender_id=user_id, recipient_id=message.recipient_id, body=message.body, media_id=message.media_id, client_id=message.client_id, created_at=now_iso())
                    db.add(record)
                    notify(db, message.recipient_id, "Ai un mesaj nou.", "message", user_id)
                    db.commit()
                    result = message_output(db, record)
                except (ValidationError, ValueError, AttributeError):
                    await socket.send_json({"type": "error", "detail": "Mesaj invalid. Verifică textul și atașamentul."})
                    continue
                except HTTPException as error:
                    await socket.send_json({"type": "error", "detail": error.detail})
                    continue
                except IntegrityError:
                    db.rollback()
                    await socket.send_json({"type": "error", "detail": "Mesajul nu a fost salvat. Reîncarcă conversația."})
                    continue
                await hub.send(user_id, {"type": "message", "message": result})
                # The authorization check and write above happen without yielding.
                if can_chat(db, user_id, message.recipient_id):
                    await hub.send(message.recipient_id, {"type": "message", "message": result})
    except (WebSocketDisconnect, asyncio.TimeoutError, jwt.InvalidTokenError, ValueError, TypeError, KeyError, AttributeError):
        try:
            await socket.close(code=1008)
        except RuntimeError:
            pass
    finally:
        if user_id is not None:
            hub.clients[user_id].discard(socket)
            if not hub.clients[user_id]:
                del hub.clients[user_id]
