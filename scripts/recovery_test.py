from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest

from recovery import check, MIGRATIONS


class Recovery(unittest.TestCase):
    def test_backup(self):
        for legacy in (False, True):
            with self.subTest(legacy=legacy), tempfile.TemporaryDirectory() as directory:
                source, copy = (Path(directory) / name for name in ("source", "copy"))
                with closing(sqlite3.connect(source)) as db:
                    db.execute("PRAGMA journal_mode=WAL")
                    for path in sorted(MIGRATIONS.glob("*.sql")):
                        sql = path.read_text().split("-- +goose Down")[0]
                        if legacy:
                            # SQLite can put adjacent constraints on one line after ALTER TABLE.
                            sql = sql.replace(",\n    ", ", ")
                            sql = sql.replace(" CHECK (pac_amount_minor >= 0)", "")
                            sql = sql.replace(" CHECK (pac_bps BETWEEN 0 AND 10000)", ", pac_amount_minor INTEGER NOT NULL DEFAULT 0")
                        db.executescript(sql)
                    db.executescript("""
                        CREATE TABLE goose_db_version(id INTEGER PRIMARY KEY, version_id INTEGER, is_applied INTEGER);
                        INSERT INTO goose_db_version VALUES (1,15,1);
                        INSERT INTO accounts(name,currency,balance_minor,created_at,updated_at)
                        VALUES ('Demo','EUR',100,'','');
                    """)
                    layout = "legacy" if legacy else "current"
                    self.assertEqual(check(source, copy), layout)
                    self.assertEqual(check(copy), layout)
                    self.assertEqual(copy.stat().st_mode & 0o777, 0o600)
                    with self.assertRaises(FileExistsError):
                        check(source, copy)
                    db.execute("ALTER TABLE accounts ADD COLUMN unexpected TEXT")
                    with self.assertRaisesRegex(ValueError, "schema"):
                        check(source)
                    self.assertEqual(check(copy), layout)


if __name__ == "__main__":
    unittest.main()
