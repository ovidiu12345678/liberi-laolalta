import os
from pathlib import Path
from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker

class Base(DeclarativeBase):
    pass

def make_engine(url: str):
    options = {"connect_args": {"check_same_thread": False}} if url.startswith("sqlite") else {}
    engine = create_engine(url, **options)
    if url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
    return engine

def default_database_url():
    path = Path(__file__).resolve().parents[1] / "liberi.db"
    return os.getenv("DATABASE_URL", "sqlite:///" + path.as_posix())

def get_db(request):
    with request.app.state.session_factory() as session:
        yield session
