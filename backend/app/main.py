import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import sessionmaker
from .database import Base, add_missing_columns, default_database_url, make_engine
from .routes import router
from .security import RateLimiter
from .chat import ChatHub, router as chat_router
from .media import router as media_router
from .extras import router as extra_router
from .market import router as market_router
from .live import end_orphaned, router as live_router
from .promotions import router as promotions_router
from .ranking import router as ranking_router

load_dotenv(Path(__file__).resolve().parents[1] / ".env")

class BodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        chunks, size = [], 0
        while True:
            event = await receive()
            if event["type"] == "http.disconnect":
                return
            size += len(event.get("body", b""))
            # Videoclipurile au voie până la 50 MB; restul cererilor rămân mici.
            limit = 52 * 1024 * 1024 if scope["path"] == "/api/v1/media" else 12 * 1024 * 1024
            if size > limit:
                await send({"type": "http.response.start", "status": 413, "headers": [(b"content-type", b"application/json")]})
                await send({"type": "http.response.body", "body": b'{"detail":"Fisierul este prea mare."}'})
                return
            chunks.append(event)
            if not event.get("more_body", False):
                break
        async def replay():
            return chunks.pop(0) if chunks else await receive()
        await self.app(scope, replay, send)

def create_app(database_url: str | None = None, jwt_secret: str | None = None, data_dir: Path | None = None):
    secret = jwt_secret or os.getenv("JWT_SECRET") or secrets.token_urlsafe(48)
    if len(secret) < 32:
        raise RuntimeError("JWT_SECRET trebuie să aibă cel puțin 32 de caractere.")
    engine = make_engine(database_url or default_database_url())

    @asynccontextmanager
    async def lifespan(app):
        Base.metadata.create_all(engine)
        add_missing_columns(engine)
        end_orphaned(app.state.session_factory)
        app.state.backfill_topics(app.state.session_factory)
        yield
        engine.dispose()

    app = FastAPI(title="Liberi laolaltă API", version="0.2.0", lifespan=lifespan)
    app.state.session_factory = sessionmaker(engine, expire_on_commit=False)
    app.state.jwt_secret = secret
    app.state.limiter = RateLimiter()
    app.state.chat_hub = ChatHub()
    folder = data_dir or Path(__file__).resolve().parents[1] / ".local-data"
    app.state.media_dir = folder / "media"
    app.state.outbox_dir = folder / "outbox"
    app.state.delivery_failures = 0
    origins = os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173").split(",")
    app.state.allowed_origins = {x.strip() for x in origins if x.strip()}
    app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in origins if x.strip()], allow_credentials=False, allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type", "Range"])

    @app.middleware("http")
    async def no_private_cache(request, call_next):
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    app.include_router(router)
    app.include_router(chat_router)
    app.include_router(media_router)
    app.include_router(extra_router)
    app.include_router(market_router)
    app.include_router(live_router)
    app.include_router(promotions_router)
    app.include_router(ranking_router)
    from .ranking import backfill_topics
    app.state.backfill_topics = backfill_topics
    app.state.live_rooms = {}
    app.add_middleware(BodyLimit)
    return app

app = create_app()
