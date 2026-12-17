import os
from pathlib import Path
from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

class Base(DeclarativeBase):
    pass

def make_engine(url: str):
    if url.startswith("sqlite"):
        options = {"connect_args": {"check_same_thread": False}}
    else:
        # MySQL închide conexiunile inactive; le verificăm și le reînnoim înainte de folosire.
        options = {"pool_pre_ping": True, "pool_recycle": 1800}
    engine = create_engine(url, **options)
    if url.startswith("sqlite"):
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection, _):
            connection.execute("PRAGMA foreign_keys=ON")
    return engine

def add_missing_columns(engine):
    """create_all nu modifică tabelele existente; adaugă coloanele noi din modele (doar adăugare, nimic șters)."""
    inspector = inspect(engine)
    quote = engine.dialect.identifier_preparer.quote
    with engine.begin() as connection:
        for table in Base.metadata.sorted_tables:
            if not inspector.has_table(table.name):
                continue
            existing = {column["name"] for column in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in existing:
                    continue
                kind = column.type.compile(engine.dialect)
                if column.nullable:
                    rule = "NULL"
                else:
                    value = column.default.arg if column.default is not None else None
                    if not isinstance(value, (str, int, bool)):
                        raise RuntimeError(f"Coloana {table.name}.{column.name} are nevoie de o valoare implicită simplă.")
                    literal = "'" + value.replace("'", "''") + "'" if isinstance(value, str) else str(int(value))
                    rule = "NOT NULL DEFAULT " + literal
                connection.execute(text(f"ALTER TABLE {quote(table.name)} ADD COLUMN {quote(column.name)} {kind} {rule}"))

def default_database_url():
    path = Path(__file__).resolve().parents[1] / "liberi.db"
    return os.getenv("DATABASE_URL", "sqlite:///" + path.as_posix())

def get_db(request):
    with request.app.state.session_factory() as session:
        yield session
