"""SQLite database connection, transaction helper, and schema initialization."""

from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
import sqlite3
from typing import Iterator

from app import config


def current_timestamp() -> str:
    """Return local shop timestamp in SQLite-friendly ISO-like format."""
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def ensure_data_dir(db_path: Path | None = None) -> Path:
    """Ensure the parent directory for the SQLite file exists."""
    target = Path(db_path) if db_path is not None else config.DB_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    return target


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    """Open a configured SQLite connection with foreign keys enabled."""
    target = ensure_data_dir(db_path)
    conn = sqlite3.connect(str(target), check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def db_transaction(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    """Context manager that commits on success and rolls back on failure."""
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    aliases TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Groceries',
    unit TEXT NOT NULL DEFAULT 'pcs',
    cost_price REAL NOT NULL CHECK (cost_price >= 0),
    selling_price REAL NOT NULL CHECK (selling_price >= 0),
    stock_qty REAL NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
    low_stock_threshold REAL NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT NOT NULL DEFAULT '',
    total_udhaar REAL NOT NULL DEFAULT 0 CHECK (total_udhaar >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_request_id TEXT UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('SALE', 'UDHAAR_PAYMENT', 'RESTOCK')),
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
    udhaar_amount REAL NOT NULL DEFAULT 0 CHECK (udhaar_amount >= 0),
    payment_mode TEXT NOT NULL CHECK (payment_mode IN ('CASH', 'UPI', 'UDHAAR', 'PARTIAL')),
    estimated_profit REAL NOT NULL DEFAULT 0,
    raw_voice_text TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS transaction_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    product_name TEXT NOT NULL,
    unit TEXT NOT NULL,
    quantity REAL NOT NULL CHECK (quantity > 0),
    unit_price REAL NOT NULL CHECK (unit_price >= 0),
    cost_price REAL NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
    line_total REAL NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS udhaar_ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
    entry_type TEXT NOT NULL CHECK (entry_type IN ('UDHAAR_ADDED', 'REPAYMENT')),
    amount REAL NOT NULL CHECK (amount > 0),
    balance_after REAL NOT NULL CHECK (balance_after >= 0),
    payment_mode TEXT NOT NULL DEFAULT 'UDHAAR',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_request_id TEXT UNIQUE,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Shop Operations',
    amount REAL NOT NULL CHECK (amount > 0),
    payment_mode TEXT NOT NULL DEFAULT 'CASH' CHECK (payment_mode IN ('CASH', 'UPI')),
    raw_voice_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS voice_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    raw_text TEXT NOT NULL,
    input_mode TEXT NOT NULL DEFAULT 'VOICE' CHECK (input_mode IN ('VOICE', 'MANUAL_TEXT')),
    language TEXT NOT NULL DEFAULT 'en-IN',
    detected_intent TEXT NOT NULL DEFAULT 'UNKNOWN',
    status TEXT NOT NULL DEFAULT 'PARSED',
    response_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_transactions_customer_id ON transactions(customer_id);
CREATE INDEX IF NOT EXISTS idx_udhaar_ledger_customer_id ON udhaar_ledger(customer_id, created_at);
CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON expenses(created_at);
"""


def init_db(db_path: Path | None = None) -> None:
    """Create database tables and indexes if they do not exist."""
    with db_transaction(db_path) as conn:
        conn.executescript(SCHEMA_SQL)


def clear_all_data(db_path: Path | None = None) -> None:
    """Delete all rows from application tables while preserving the schema."""
    with db_transaction(db_path) as conn:
        conn.executescript(
            """
            DELETE FROM voice_logs;
            DELETE FROM udhaar_ledger;
            DELETE FROM transaction_items;
            DELETE FROM transactions;
            DELETE FROM expenses;
            DELETE FROM customers;
            DELETE FROM products;
            DELETE FROM sqlite_sequence;
            """
        )
