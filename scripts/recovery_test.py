from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile
import unittest

from recovery import check, MIGRATIONS


class Recovery(unittest.TestCase):
    def test_backup_and_upgrade(self):
        upgrade, = MIGRATIONS.glob("00016_*.sql")
        for legacy in (False, True):
            with self.subTest(legacy=legacy), tempfile.TemporaryDirectory() as directory:
                source, before, after = (Path(directory) / name for name in ("source", "before", "after"))
                with closing(sqlite3.connect(source)) as db:
                    db.execute("PRAGMA journal_mode=WAL")
                    for path in sorted(MIGRATIONS.glob("*.sql")):
                        if path == upgrade:
                            break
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
                        INSERT INTO accounts(id,name,currency,balance_minor,pac_amount_minor,created_at,updated_at)
                        VALUES (7,'Demo','EUR',100,200,'','2026-01-01');
                        INSERT INTO instruments(id,isin,name,distribution,replication,fund_currency,ter_bps,refreshed_at,created_at,updated_at)
                        VALUES (9,'DE0000000000','ETF','accumulating','physical_full','EUR',10,'','','');
                        INSERT INTO holdings(id,account_id,instrument_id,invested_minor,value_minor,is_pac,pac_bps,updated_at)
                        VALUES (8,7,9,500,0,1,10000,'2026-01-01');
                    """)
                    layout = "legacy" if legacy else "current"
                    self.assertEqual(check(source, before), f"{layout} v15")
                    self.assertEqual(before.stat().st_mode & 0o777, 0o600)
                    with self.assertRaises(FileExistsError):
                        check(source, before)

                    db.executescript(upgrade.read_text().split("-- +goose Down")[0])
                    with self.assertRaisesRegex(ValueError, "schema"):
                        check(source)
                    db.executescript("INSERT INTO goose_db_version VALUES (2,16,1)")
                    self.assertEqual(db.execute("""
                        SELECT a.id, a.balance_minor, a.pac_amount_minor, h.id, h.instrument_id,
                               h.invested_minor, h.value_minor, h.pac_bps,
                               a.balance_confirmed_at, h.value_confirmed_at, h.invested_confirmed_at
                        FROM accounts a JOIN holdings h ON a.id=h.account_id
                    """).fetchall(), [(7, 100, 200, 8, 9, 500, 0, 10000, "", "", "")])
                    db.executescript("""
                        UPDATE accounts SET balance_confirmed_at='2026-01-05T00:00:00Z';
                        UPDATE holdings SET value_confirmed_at='2026-01-06T00:00:00Z';
                    """)
                    self.assertEqual(check(source, after), f"{layout} v16")
                    records, = MIGRATIONS.glob("00017_*.sql")
                    db.executescript(records.read_text().split("-- +goose Down")[0])
                    db.executescript("""
                        INSERT INTO goose_db_version VALUES (3,17,1);
                        INSERT INTO allocation_targets VALUES (8,10000);
                        INSERT INTO investment_activity VALUES (1,7,'DE0000000000','2026-01-03','valuation',0);
                    """)
                    self.assertEqual(check(source, Path(directory) / "current"), f"{layout} v17")
                    db.executescript("""
                        INSERT INTO btp_cache (isin,name,bond_type,expiry_date,scraped_at)
                        VALUES ('IT0000000001','Demo','Fixed','01/01/2030','2026-01-02');
                    """)
                    snapshot, = MIGRATIONS.glob("00018_*.sql")
                    db.executescript(snapshot.read_text().split("-- +goose Down")[0])
                    db.executescript("INSERT INTO goose_db_version VALUES (4,18,1)")
                    self.assertEqual(db.execute("SELECT scraped_at,snapshot_at,period_coupon FROM btp_cache").fetchall(),
                                     [("2026-01-02", "", None)])
                    self.assertEqual(check(source, Path(directory) / "snapshot"), f"{layout} v18")
                    journal, = MIGRATIONS.glob("00019_*.sql")
                    db.executescript(journal.read_text().split("-- +goose Down")[0])
                    db.executescript("INSERT INTO goose_db_version VALUES (5,19,1)")
                    self.assertEqual(check(source, Path(directory) / "history"), f"{layout} v19")
                    if legacy:
                        db.executescript("UPDATE holdings SET pac_amount_minor=1")
                        with self.assertRaisesRegex(ValueError, "legacy contributions"):
                            check(source)
                    db.execute("ALTER TABLE accounts ADD COLUMN unexpected TEXT")
                    with self.assertRaisesRegex(ValueError, "schema"):
                        check(source)
                    self.assertEqual(check(before), f"{layout} v15")
                    self.assertEqual(check(after), f"{layout} v16")


if __name__ == "__main__":
    unittest.main()
