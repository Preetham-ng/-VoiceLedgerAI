"""Seed realistic Indian kirana shop demo data into SQLite."""

from datetime import datetime, timedelta
from pathlib import Path
import sqlite3

from app.database import clear_all_data, db_transaction, init_db


def _days_ago_str(days: int, hour: int, minute: int = 0) -> str:
    dt = datetime.now() - timedelta(days=days)
    dt = dt.replace(hour=hour, minute=minute, second=0, microsecond=0)
    return dt.strftime("%Y-%m-%d %H:%M:%S")


DEMO_PRODUCTS = [
    ("Rice (Sona Masoori)", "rice,chawal,akki,sona masoori", "Grains", "kg", 48.0, 60.0, 32.0, 8.0),
    ("Aashirvaad Atta", "atta,aata,godhi,wheat flour,aashirvaad", "Grains", "kg", 42.0, 52.0, 24.0, 6.0),
    ("Toor Dal", "dal,toor dal,bele,togari bele", "Pulses", "kg", 118.0, 145.0, 4.0, 5.0),
    ("Sugar", "sugar,cheeni,sakkare,shakkar", "Essentials", "kg", 38.0, 46.0, 18.0, 5.0),
    ("Sunflower Oil", "oil,tel,enne,sunflower oil", "Cooking Oil", "litre", 122.0, 145.0, 14.0, 5.0),
    ("Amul Milk", "milk,doodh,haalu,amul", "Dairy", "litre", 52.0, 58.0, 3.0, 6.0),
    ("Parle-G Biscuit", "biscuit,parle,parle-g,biskut", "Snacks", "packet", 8.0, 10.0, 45.0, 10.0),
    ("Maggi Noodles", "maggi,noodles,maggie", "Snacks", "packet", 11.5, 14.0, 28.0, 8.0),
    ("Tata Salt", "salt,namak,uppu,tata salt", "Essentials", "packet", 21.0, 28.0, 20.0, 5.0),
    ("Red Label Tea", "tea,chai,chaha,tea powder,red label", "Beverages", "packet", 110.0, 135.0, 4.0, 5.0),
    ("Lifebuoy Soap", "soap,sabun,saboon,lifebuoy", "Personal Care", "pcs", 28.0, 35.0, 22.0, 6.0),
    ("Colgate Toothpaste", "toothpaste,paste,colgate", "Personal Care", "pcs", 50.0, 65.0, 12.0, 4.0),
]

DEMO_CUSTOMERS = [
    ("Ramesh", "9845011223"),
    ("Suresh", "9880122334"),
    ("Lakshmi", "9900233445"),
    ("Mohan", "9741344556"),
    ("Anitha", "9611455667"),
]


def _insert_sale(
    conn: sqlite3.Connection,
    client_request_id: str,
    customer_id: int | None,
    payment_mode: str,
    paid_amount: float,
    items: list[tuple[int, float]],
    raw_voice_text: str,
    notes: str,
    created_at: str,
    udhaar_balances: dict[int, float],
) -> None:
    """Insert a seeded multi-item sale and update udhaar ledger if applicable."""
    line_rows = []
    total_amount = 0.0
    estimated_profit = 0.0

    for product_id, qty in items:
        product = conn.execute(
            "SELECT id, name, unit, cost_price, selling_price FROM products WHERE id = ?",
            (product_id,),
        ).fetchone()
        line_total = round(qty * product["selling_price"], 2)
        line_profit = round((product["selling_price"] - product["cost_price"]) * qty, 2)
        total_amount += line_total
        estimated_profit += line_profit
        line_rows.append(
            (
                product["id"],
                product["name"],
                product["unit"],
                qty,
                product["selling_price"],
                product["cost_price"],
                line_total,
            )
        )

    total_amount = round(total_amount, 2)
    paid_amount = round(min(paid_amount, total_amount), 2)
    udhaar_amount = round(max(0.0, total_amount - paid_amount), 2)
    estimated_profit = round(estimated_profit, 2)

    cur = conn.execute(
        """
        INSERT INTO transactions (
            client_request_id, type, customer_id, total_amount, paid_amount,
            udhaar_amount, payment_mode, estimated_profit, raw_voice_text, notes, created_at
        ) VALUES (?, 'SALE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            client_request_id,
            customer_id,
            total_amount,
            paid_amount,
            udhaar_amount,
            payment_mode,
            estimated_profit,
            raw_voice_text,
            notes,
            created_at,
        ),
    )
    tx_id = cur.lastrowid

    for item in line_rows:
        conn.execute(
            """
            INSERT INTO transaction_items (
                transaction_id, product_id, product_name, unit, quantity,
                unit_price, cost_price, line_total
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (tx_id, *item),
        )

    if udhaar_amount > 0 and customer_id is not None:
        new_balance = round(udhaar_balances.get(customer_id, 0.0) + udhaar_amount, 2)
        udhaar_balances[customer_id] = new_balance
        conn.execute(
            "UPDATE customers SET total_udhaar = ?, updated_at = ? WHERE id = ?",
            (new_balance, created_at, customer_id),
        )
        conn.execute(
            """
            INSERT INTO udhaar_ledger (
                customer_id, transaction_id, entry_type, amount, balance_after,
                payment_mode, note, created_at
            ) VALUES (?, ?, 'UDHAAR_ADDED', ?, ?, ?, ?, ?)
            """,
            (
                customer_id,
                tx_id,
                udhaar_amount,
                new_balance,
                payment_mode,
                notes or "Sale on credit",
                created_at,
            ),
        )


def _insert_repayment(
    conn: sqlite3.Connection,
    client_request_id: str,
    customer_id: int,
    amount: float,
    payment_mode: str,
    raw_voice_text: str,
    note: str,
    created_at: str,
    udhaar_balances: dict[int, float],
) -> None:
    """Insert a seeded udhaar repayment and update running balance."""
    current_balance = udhaar_balances.get(customer_id, 0.0)
    applied_amount = round(min(amount, current_balance), 2)
    if applied_amount <= 0:
        return

    cur = conn.execute(
        """
        INSERT INTO transactions (
            client_request_id, type, customer_id, total_amount, paid_amount,
            udhaar_amount, payment_mode, estimated_profit, raw_voice_text, notes, created_at
        ) VALUES (?, 'UDHAAR_PAYMENT', ?, ?, ?, 0, ?, 0, ?, ?, ?)
        """,
        (
            client_request_id,
            customer_id,
            applied_amount,
            applied_amount,
            payment_mode,
            raw_voice_text,
            note,
            created_at,
        ),
    )
    tx_id = cur.lastrowid

    new_balance = round(max(0.0, current_balance - applied_amount), 2)
    udhaar_balances[customer_id] = new_balance
    conn.execute(
        "UPDATE customers SET total_udhaar = ?, updated_at = ? WHERE id = ?",
        (new_balance, created_at, customer_id),
    )
    conn.execute(
        """
        INSERT INTO udhaar_ledger (
            customer_id, transaction_id, entry_type, amount, balance_after,
            payment_mode, note, created_at
        ) VALUES (?, ?, 'REPAYMENT', ?, ?, ?, ?, ?)
        """,
        (
            customer_id,
            tx_id,
            applied_amount,
            new_balance,
            payment_mode,
            note,
            created_at,
        ),
    )


def seed_demo_data(force_reset: bool = False, db_path: Path | None = None) -> dict[str, int | bool]:
    """Populate realistic sample kirana shop data if empty (or when forced)."""
    init_db(db_path)

    if force_reset:
        clear_all_data(db_path)

    with db_transaction(db_path) as conn:
        existing_count = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
        if existing_count > 0:
            return {"seeded": False, "products": existing_count}

        created_base = _days_ago_str(6, 9, 0)

        product_ids: dict[str, int] = {}
        for name, aliases, category, unit, cost, sell, stock, threshold in DEMO_PRODUCTS:
            cur = conn.execute(
                """
                INSERT INTO products (
                    name, aliases, category, unit, cost_price, selling_price,
                    stock_qty, low_stock_threshold, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (name, aliases, category, unit, cost, sell, stock, threshold, created_base, created_base),
            )
            product_ids[name] = cur.lastrowid

        customer_ids: dict[str, int] = {}
        for name, phone in DEMO_CUSTOMERS:
            cur = conn.execute(
                """
                INSERT INTO customers (name, phone, total_udhaar, created_at, updated_at)
                VALUES (?, ?, 0, ?, ?)
                """,
                (name, phone, created_base, created_base),
            )
            customer_ids[name] = cur.lastrowid

        udhaar_balances: dict[int, float] = {cid: 0.0 for cid in customer_ids.values()}

        # Historical & today's multi-item transactions
        _insert_sale(
            conn,
            "seed-sale-1",
            customer_ids["Suresh"],
            "UDHAAR",
            0.0,
            [
                (product_ids["Rice (Sona Masoori)"], 5.0),
                (product_ids["Toor Dal"], 2.0),
                (product_ids["Sunflower Oil"], 2.0),
            ],
            "Suresh ko 5 kilo chawal, 2 kilo dal aur 2 litre tel udhaar",
            "Monthly ration on udhaar",
            _days_ago_str(5, 11, 15),
            udhaar_balances,
        )

        _insert_sale(
            conn,
            "seed-sale-2",
            customer_ids["Ramesh"],
            "PARTIAL",
            150.0,
            [
                (product_ids["Aashirvaad Atta"], 3.0),
                (product_ids["Sugar"], 2.0),
                (product_ids["Parle-G Biscuit"], 4.0),
            ],
            "Ramesh ko 3 kilo atta, 2 kilo cheeni, 4 Parle-G diya, 150 cash baaki udhaar",
            "Partial payment: ₹150 cash paid",
            _days_ago_str(4, 17, 20),
            udhaar_balances,
        )

        _insert_repayment(
            conn,
            "seed-repay-1",
            customer_ids["Suresh"],
            300.0,
            "UPI",
            "Suresh ne 300 rupaye UPI se udhaar wapas kiye",
            "Part repayment via PhonePe UPI",
            _days_ago_str(3, 10, 45),
            udhaar_balances,
        )

        _insert_sale(
            conn,
            "seed-sale-3",
            None,
            "CASH",
            282.0,
            [
                (product_ids["Rice (Sona Masoori)"], 2.0),
                (product_ids["Amul Milk"], 2.0),
                (product_ids["Maggi Noodles"], 2.0),
                (product_ids["Parle-G Biscuit"], 2.0),
            ],
            "2 kg akki, 2 litre haalu, 2 Maggi, 2 Parle-G cash sale",
            "Walk-in customer cash purchase",
            _days_ago_str(2, 18, 10),
            udhaar_balances,
        )

        _insert_sale(
            conn,
            "seed-sale-4",
            customer_ids["Lakshmi"],
            "UDHAAR",
            0.0,
            [
                (product_ids["Red Label Tea"], 1.0),
                (product_ids["Sugar"], 2.0),
                (product_ids["Amul Milk"], 2.0),
            ],
            "Lakshmi ge 1 tea powder, 2 kg sakkare, 2 haalu saala",
            "Weekly tea & milk items on udhaar",
            _days_ago_str(1, 9, 30),
            udhaar_balances,
        )

        _insert_sale(
            conn,
            "seed-sale-5",
            None,
            "UPI",
            365.0,
            [
                (product_ids["Sunflower Oil"], 1.0),
                (product_ids["Toor Dal"], 1.0),
                (product_ids["Tata Salt"], 2.0),
                (product_ids["Lifebuoy Soap"], 2.0),
            ],
            "1 litre oil, 1 kg dal, 2 Tata salt, 2 soap UPI payment",
            "Counter UPI payment",
            _days_ago_str(1, 19, 5),
            udhaar_balances,
        )

        # Today's transactions
        _insert_sale(
            conn,
            "seed-sale-6",
            None,
            "CASH",
            258.0,
            [
                (product_ids["Rice (Sona Masoori)"], 2.0),
                (product_ids["Amul Milk"], 1.0),
                (product_ids["Parle-G Biscuit"], 3.0),
                (product_ids["Maggi Noodles"], 2.0),
            ],
            "2 kg rice, 1 milk, 3 Parle-G, 2 Maggi cash sale",
            "Morning counter sale",
            _days_ago_str(0, 9, 25),
            udhaar_balances,
        )

        _insert_sale(
            conn,
            "seed-sale-7",
            customer_ids["Mohan"],
            "PARTIAL",
            200.0,
            [
                (product_ids["Aashirvaad Atta"], 2.0),
                (product_ids["Sunflower Oil"], 1.0),
                (product_ids["Colgate Toothpaste"], 1.0),
            ],
            "Mohan ko 2 kg atta, 1 litre tel, 1 colgate diya, 200 UPI baaki udhaar",
            "₹200 paid via UPI, remaining udhaar",
            _days_ago_str(0, 11, 10),
            udhaar_balances,
        )

        _insert_repayment(
            conn,
            "seed-repay-2",
            customer_ids["Ramesh"],
            50.0,
            "CASH",
            "Ramesh ne 50 rupaye udhaar wapas diye",
            "Cash repayment at counter",
            _days_ago_str(0, 12, 30),
            udhaar_balances,
        )

        # Sample restock record
        restock_cost = round(10 * 48.0 + 10 * 38.0, 2)
        restock_cur = conn.execute(
            """
            INSERT INTO transactions (
                client_request_id, type, customer_id, total_amount, paid_amount,
                udhaar_amount, payment_mode, estimated_profit, raw_voice_text, notes, created_at
            ) VALUES ('seed-restock-1', 'RESTOCK', NULL, ?, ?, 0, 'CASH', 0, ?, ?, ?)
            """,
            (
                restock_cost,
                restock_cost,
                "10 kilo chawal aur 10 kilo cheeni stock mein add karo",
                "Wholesale mandi restock",
                _days_ago_str(2, 8, 30),
            ),
        )
        restock_tx_id = restock_cur.lastrowid
        conn.execute(
            """
            INSERT INTO transaction_items (
                transaction_id, product_id, product_name, unit, quantity,
                unit_price, cost_price, line_total
            ) VALUES (?, ?, 'Rice (Sona Masoori)', 'kg', 10.0, 48.0, 48.0, 480.0)
            """,
            (restock_tx_id, product_ids["Rice (Sona Masoori)"]),
        )
        conn.execute(
            """
            INSERT INTO transaction_items (
                transaction_id, product_id, product_name, unit, quantity,
                unit_price, cost_price, line_total
            ) VALUES (?, ?, 'Sugar', 'kg', 10.0, 38.0, 38.0, 380.0)
            """,
            (restock_tx_id, product_ids["Sugar"]),
        )

        # Sample daily business expenses
        demo_expenses = [
            ("seed-exp-1", "Tempo Delivery / Hamali", "Transport", 120.0, "CASH", "Hamali 120 rupaye kharch hua", _days_ago_str(2, 9, 0)),
            ("seed-exp-2", "Shop Electricity Bill", "Utilities", 450.0, "UPI", "Bijli bill 450 UPI se bhara", _days_ago_str(1, 14, 0)),
            ("seed-exp-3", "Cleaning & Tea for Helper", "Shop Operations", 60.0, "CASH", "Shop tea and cleaning 60 rupees", _days_ago_str(0, 10, 15)),
        ]
        for req_id, title, category, amount, mode, voice_text, created_at in demo_expenses:
            conn.execute(
                """
                INSERT INTO expenses (
                    client_request_id, title, category, amount, payment_mode, raw_voice_text, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (req_id, title, category, amount, mode, voice_text, created_at),
            )

        return {
            "seeded": True,
            "products": len(DEMO_PRODUCTS),
            "customers": len(DEMO_CUSTOMERS),
        }
