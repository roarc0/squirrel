"""Verify a Squirrel database and optionally rehearse recovery to a new file."""
import argparse
from itertools import zip_longest
from contextlib import closing
import os
from pathlib import Path
import re
import sqlite3

MIGRATIONS = Path(__file__).resolve().parents[1] / "backend/internal/store/migrations"


def fresh(db, version):
    for path in sorted(MIGRATIONS.glob("*.sql")):
        db.executescript(path.read_text().split("-- +goose Down")[0])
        if int(path.name.split("_", 1)[0]) == version:
            return
    raise ValueError(f"missing migration for version {version}")


def schema(db):
    result = {}
    for kind, name, sql in db.execute("""
        SELECT type, name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'
        AND name != 'goose_db_version' AND sql IS NOT NULL
    """):
        # Historical column order and SQLite's ALTER TABLE quoting can differ.
        if kind == "table":
            columns = sorted(row[1:] for row in db.execute("SELECT * FROM pragma_table_info(?)", (name,)))
            keys = sorted(row[1:] for row in db.execute("SELECT * FROM pragma_foreign_key_list(?)", (name,)))
            checks = sorted(re.findall(r"\bcheck\s*\(((?:[^()]|\([^()]*\))*)\)", sql.lower()))
            if len(checks) != len(re.findall(r"\bcheck\s*\(", sql.lower())):
                raise ValueError(f"unrecognized CHECK in {name}")
            unique = sorted(tuple(c[0] for c in db.execute("SELECT name FROM pragma_index_info(?)", (idx,)))
                            for idx, in db.execute("SELECT name FROM pragma_index_list(?) WHERE origin='u'", (name,)))
            result[name] = (columns, keys, checks, unique)
        else:
            result[name] = " ".join(sql.split())
    return result


def verify(db):
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)] or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("integrity or foreign key failure")
    latest = db.execute("SELECT version_id, is_applied FROM goose_db_version ORDER BY id DESC LIMIT 1").fetchone()
    if latest not in ((15, 1), (16, 1), (17, 1), (18, 1), (19, 1)):
        raise ValueError("expected Goose version 15, 16, 17, 18 or 19")
    version = latest[0]
    actual = schema(db)
    with closing(sqlite3.connect(":memory:")) as reference:
        fresh(reference, version)
        expected = schema(reference)
    legacy = actual != expected
    if legacy:
        expected["holdings"][0].append(("pac_amount_minor", "INTEGER", 1, "0", 0))
        expected["holdings"][0].sort()
        for table, field in [("accounts", "pac_amount_minor"), ("holdings", "pac_bps")]:
            checks = expected[table][2]
            checks[:] = [check for check in checks if not check.startswith(field + " ")]
        if actual != expected:
            raise ValueError("unrecognized schema")
        if db.execute("SELECT 1 FROM holdings WHERE pac_amount_minor != 0 LIMIT 1").fetchone():
            raise ValueError("legacy contributions require manual reconciliation")
    if db.execute("""
        SELECT 1 FROM accounts WHERE pac_amount_minor < 0
        UNION ALL SELECT 1 FROM holdings WHERE pac_bps NOT BETWEEN 0 AND 10000 OR is_pac != (pac_bps > 0)
        UNION ALL SELECT 1 FROM holdings GROUP BY account_id HAVING sum(pac_bps) > 10000 LIMIT 1
    """).fetchone():
        raise ValueError("invalid PAC data")
    return f"{'legacy' if legacy else 'current'} v{version}"


def check(source, destination=None):
    with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("BEGIN")
        layout = verify(db)
        if destination:
            if destination.exists():
                raise FileExistsError(destination)
            if any(Path(str(destination) + suffix).exists() for suffix in ("-wal", "-shm", "-journal")):
                raise ValueError("destination has SQLite sidecars")
            os.close(os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
            with closing(sqlite3.connect(destination)) as copy:
                db.backup(copy)
            with closing(sqlite3.connect(destination)) as copy:
                copy.execute("PRAGMA journal_mode=DELETE")
            with closing(sqlite3.connect(destination.resolve().as_uri() + "?mode=ro", uri=True)) as restored:
                if verify(restored) != layout:
                    raise ValueError("restored schema mismatch")
                for name, in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
                    query = f'SELECT * FROM "{name}" ORDER BY rowid'
                    if any(a != b for a, b in zip_longest(db.execute(query), restored.execute(query))):
                        raise ValueError("restored records differ")
        return layout


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--copy", type=Path)
    args = parser.parse_args()
    try:
        print("Verified", check(args.source, args.copy), "database" + (" and copy" if args.copy else ""))
    except (OSError, sqlite3.Error, ValueError) as error:
        parser.exit(1, f"Verification failed ({error}). Do not use any incomplete copy.\n")
