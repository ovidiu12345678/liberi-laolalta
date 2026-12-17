import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pwdlib import PasswordHash
from sqlalchemy import delete
from .models import AuthSession, User

hasher = PasswordHash.recommended()
dummy_hash = hasher.hash("unrelated-dummy-password-for-timing")
bearer = HTTPBearer(auto_error=False)

def db_session(request: Request):
    with request.app.state.session_factory() as session:
        yield session

class RateLimiter:
    """Single-process limiter for the local backend; no external service required."""
    def __init__(self):
        self.buckets = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, key: str, limit: int = 10, seconds: int = 60):
        now = time.monotonic()
        with self.lock:
            # Keep memory bounded by pruning inactive clients.
            stale = [k for k, v in self.buckets.items() if not v or v[-1] <= now - seconds]
            for old_key in stale:
                del self.buckets[old_key]
            bucket = self.buckets[key]
            while bucket and bucket[0] <= now - seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                raise HTTPException(429, "Prea multe încercări. Încearcă din nou peste un minut.", headers={"Retry-After": str(seconds)})
            bucket.append(now)

def limit_auth(request: Request):
    address = request.client.host if request.client else "local"
    request.app.state.limiter.check("auth:" + address)

def issue_token(request, db, user):
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=30)
    session_id = secrets.token_hex(24)
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= int(now.timestamp())))
    db.add(AuthSession(id=session_id, user_id=user.id, expires_at=int(expires.timestamp())))
    db.commit()
    token = jwt.encode({"sub": str(user.id), "jti": session_id, "iat": now, "exp": expires, "iss": "liberi-laolalta", "aud": "liberi-web"}, request.app.state.jwt_secret, algorithm="HS256")
    return {"access_token": token, "token_type": "bearer", "expires_in": 1800}

def optional_user(request: Request, credentials: HTTPAuthorizationCredentials | None = Depends(bearer), db=Depends(db_session)):
    if credentials is None:
        if request.headers.get("authorization"):
            raise HTTPException(401, "Autentificare invalidă.")
        return None
    try:
        data = jwt.decode(credentials.credentials, request.app.state.jwt_secret, algorithms=["HS256"], audience="liberi-web", issuer="liberi-laolalta", options={"require": ["sub", "jti", "exp", "iat"]})
        user_id = int(data["sub"])
        session = db.get(AuthSession, data["jti"])
        if session is None or session.user_id != user_id or session.expires_at <= int(time.time()):
            raise ValueError("Expired or revoked session")
        user = db.get(User, user_id)
        if user is None:
            raise ValueError("Missing user")
        request.state.session_id = session.id
        return user
    except (jwt.InvalidTokenError, ValueError, TypeError, KeyError):
        raise HTTPException(401, "Sesiunea a expirat. Autentifică-te din nou.", headers={"WWW-Authenticate": "Bearer"})

def signed_in_user(user=Depends(optional_user)):
    """Orice cont autentificat, chiar dacă adresa de e-mail nu e încă confirmată."""
    if user is None:
        raise HTTPException(401, "Autentifică-te pentru a continua.", headers={"WWW-Authenticate": "Bearer"})
    return user

def current_user(user=Depends(signed_in_user)):
    if not user.email_verified:
        raise HTTPException(403, "Confirmă mai întâi adresa de e-mail cu codul primit.")
    return user
