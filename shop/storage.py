"""Подключение SQLite, начальные данные и транзакции."""

import json
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ShopError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


@contextmanager
def connect(path):
    with closing(sqlite3.connect(path, timeout=5, isolation_level=None)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        yield db


@contextmanager
def transaction(db):
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.commit()
    except Exception:
        db.rollback()
        raise


def migrate_payments(db):
    if db.execute("PRAGMA user_version").fetchone()[0] >= 1:
        return
    has_payments = db.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'payments'"
    ).fetchone()
    if has_payments:
        db.execute("ALTER TABLE payments RENAME TO payments_v0")
    db.execute(Path(__file__).with_name("payments.sql").read_text(encoding="utf-8"))
    if has_payments:
        db.execute(
            """
            INSERT INTO payments (order_id, method, status, amount, created_at)
            SELECT order_id, method, status, amount, created_at FROM payments_v0
            """
        )
        db.execute("DROP TABLE payments_v0")
    db.execute("PRAGMA user_version = 1")


def initialize(path):
    path.parent.mkdir(parents=True, exist_ok=True)
    seed = json.loads((ROOT / "data" / "catalog.json").read_text(encoding="utf-8"))
    schema = Path(__file__).with_name("schema.sql").read_text(encoding="utf-8")
    with connect(path) as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript(schema)
        with transaction(db):
            migrate_payments(db)
            for position, (key, category) in enumerate(seed["categories"].items()):
                db.execute(
                    "INSERT OR IGNORE INTO categories VALUES (?, ?, ?, ?)",
                    (key, category["name"], category["glyph"], position),
                )
            for position, product in enumerate(seed["products"]):
                details = {
                    key: value for key, value in product.items()
                    if key not in {"id", "category", "name", "price"}
                }
                db.execute(
                    "INSERT OR IGNORE INTO products VALUES (?, ?, ?, ?, ?, ?)",
                    (product["id"], product["category"], product["name"], product["price"],
                     json.dumps(details, ensure_ascii=False), position),
                )
