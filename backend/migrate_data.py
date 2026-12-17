"""Copiază toate datele dintr-o bază în alta (de ex. SQLite -> MySQL).

    python migrate_data.py --source sqlite:///liberi.db --target "mysql+pymysql://liberi:PAROLA@127.0.0.1:3306/liberi?charset=utf8mb4"

Creează tabelele în baza nouă și refuză să scrie peste o bază care are deja date.
"""
import argparse

from sqlalchemy import func, insert, select

from app.database import Base, make_engine
from app import models  # noqa: F401  (înregistrează tabelele în Base.metadata)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--source", required=True)
    parser.add_argument("--target", required=True)
    args = parser.parse_args()

    source, target = make_engine(args.source), make_engine(args.target)
    Base.metadata.create_all(target)
    tables = Base.metadata.sorted_tables  # părinții înaintea copiilor, pentru cheile străine

    with target.connect() as connection:
        busy = [table.name for table in tables if connection.execute(select(func.count()).select_from(table)).scalar()]
    if busy:
        raise SystemExit("Baza țintă are deja date în: " + ", ".join(busy) + ". Nu scriu peste ele.")

    with source.connect() as reader, target.begin() as writer:
        for table in tables:
            rows = [dict(row._mapping) for row in reader.execute(select(table))]
            if rows:
                writer.execute(insert(table), rows)
            print(f"{table.name}: {len(rows)}")

    with source.connect() as reader, target.connect() as writer:
        for table in tables:
            before = reader.execute(select(func.count()).select_from(table)).scalar()
            after = writer.execute(select(func.count()).select_from(table)).scalar()
            if before != after:
                raise SystemExit(f"Număr diferit de rânduri în {table.name}: {before} != {after}")
    print("Toate datele au fost copiate și verificate.")


if __name__ == "__main__":
    main()
