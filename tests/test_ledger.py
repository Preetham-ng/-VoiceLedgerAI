"""Comprehensive tests for atomic sales and payment processing in ledger_service."""

from decimal import Decimal
from pathlib import Path
import tempfile

from pydantic import ValidationError
import pytest

from app.database import db_transaction, get_connection
from app.models import (
    CommitItemInput,
    ExpenseCreateRequest,
    RestockCommitRequest,
    SaleCommitRequest,
    UdhaarPaymentCommitRequest,
)
from app.seed import seed_demo_data
from app.services.ledger_service import (
    LedgerConflictError,
    LedgerNotFoundError,
    LedgerValidationError,
    commit_restock,
    commit_sale,
    commit_udhaar_payment,
    get_transaction_by_id,
    list_expenses,
    record_expense,
)


@pytest.fixture()
def demo_db() -> Path:
    tmp_dir = Path(tempfile.mkdtemp())
    db_path = tmp_dir / "ledger_test.db"
    seed_demo_data(db_path=db_path)
    return db_path


def _product_id(db_path: Path, name: str) -> int:
    conn = get_connection(db_path)
    try:
        row = conn.execute("SELECT id FROM products WHERE name = ?", (name,)).fetchone()
        assert row is not None, f"Product {name!r} not found in demo DB"
        return int(row["id"])
    finally:
        conn.close()


def _snapshot_db(db_path: Path) -> dict[str, object]:
    conn = get_connection(db_path)
    try:
        counts = {
            tbl: conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
            for tbl in (
                "products",
                "customers",
                "transactions",
                "transaction_items",
                "udhaar_ledger",
                "expenses",
            )
        }
        stocks = {
            r["id"]: float(r["stock_qty"])
            for r in conn.execute("SELECT id, stock_qty FROM products ORDER BY id").fetchall()
        }
        udhaars = {
            r["name"]: float(r["total_udhaar"])
            for r in conn.execute("SELECT name, total_udhaar FROM customers ORDER BY id").fetchall()
        }
        return {"counts": counts, "stocks": stocks, "udhaars": udhaars}
    finally:
        conn.close()


def test_successful_multi_item_cash_sale_and_profit(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")  # cost 48, sell 60, stock 32
    oil_id = _product_id(demo_db, "Sunflower Oil")          # cost 122, sell 145, stock 14
    maggi_id = _product_id(demo_db, "Maggi Noodles")        # cost 11.5, sell 14, stock 28

    req = SaleCommitRequest(
        client_request_id="sale-cash-001",
        payment_mode="CASH",
        items=[
            CommitItemInput(product_id=rice_id, quantity=2.5),
            CommitItemInput(product_id=oil_id, quantity=1),
            CommitItemInput(product_id=maggi_id, quantity=3),
        ],
        raw_voice_text="2.5 kg rice, 1 oil, 3 maggi cash",
        notes="Walk-in cash sale",
    )

    tx = commit_sale(req, db_path=demo_db)

    # 2.5*60 (150) + 1*145 (145) + 3*14 (42) = 337.00
    # Profit: 2.5*(60-48)=30.00 + 1*(145-122)=23.00 + 3*(14-11.5)=7.50 => 60.50
    assert tx.type == "SALE"
    assert tx.payment_mode == "CASH"
    assert tx.total_amount == Decimal("337.00")
    assert tx.paid_amount == Decimal("337.00")
    assert tx.udhaar_amount == Decimal("0.00")
    assert tx.estimated_profit == Decimal("60.50")
    assert tx.idempotent_replay is False
    assert len(tx.items) == 3

    fetched = get_transaction_by_id(tx.id, db_path=demo_db)
    assert fetched is not None
    assert fetched.total_amount == Decimal("337.00")

    conn = get_connection(demo_db)
    try:
        rice_stock = conn.execute("SELECT stock_qty FROM products WHERE id = ?", (rice_id,)).fetchone()[0]
        oil_stock = conn.execute("SELECT stock_qty FROM products WHERE id = ?", (oil_id,)).fetchone()[0]
        maggi_stock = conn.execute("SELECT stock_qty FROM products WHERE id = ?", (maggi_id,)).fetchone()[0]
        assert Decimal(str(rice_stock)) == Decimal("29.5")
        assert Decimal(str(oil_stock)) == Decimal("13.0")
        assert Decimal(str(maggi_stock)) == Decimal("25.0")
    finally:
        conn.close()


def test_successful_upi_sale(demo_db: Path) -> None:
    sugar_id = _product_id(demo_db, "Sugar")  # cost 38, sell 46, stock 18
    req = SaleCommitRequest(
        client_request_id="sale-upi-001",
        payment_mode="UPI",
        items=[CommitItemInput(product_id=sugar_id, quantity=2)],
    )
    tx = commit_sale(req, db_path=demo_db)

    assert tx.payment_mode == "UPI"
    assert tx.customer_id is None
    assert tx.total_amount == Decimal("92.00")
    assert tx.paid_amount == Decimal("92.00")
    assert tx.udhaar_amount == Decimal("0.00")
    assert tx.estimated_profit == Decimal("16.00")


def test_full_udhaar_sale_existing_and_new_customer(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")

    # Existing customer Ramesh (seeded total_udhaar = 198.00)
    conn = get_connection(demo_db)
    ramesh_before = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Ramesh'").fetchone()[0])
    )
    conn.close()

    tx1 = commit_sale(
        SaleCommitRequest(
            client_request_id="sale-udhaar-existing",
            customer_name="ramesh",  # case-insensitive match
            payment_mode="UDHAAR",
            items=[CommitItemInput(product_id=rice_id, quantity=2)],
            notes="2 kg rice credit",
        ),
        db_path=demo_db,
    )
    assert tx1.payment_mode == "UDHAAR"
    assert tx1.paid_amount == Decimal("0.00")
    assert tx1.udhaar_amount == Decimal("120.00")

    conn = get_connection(demo_db)
    ramesh_after = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Ramesh'").fetchone()[0])
    )
    ledger_row = conn.execute(
        "SELECT entry_type, amount, balance_after FROM udhaar_ledger WHERE transaction_id = ?",
        (tx1.id,),
    ).fetchone()
    conn.close()

    assert ramesh_after == ramesh_before + Decimal("120.00")
    assert ledger_row["entry_type"] == "UDHAAR_ADDED"
    assert Decimal(str(ledger_row["amount"])) == Decimal("120.00")
    assert Decimal(str(ledger_row["balance_after"])) == ramesh_after

    # New customer Kavitha
    tx2 = commit_sale(
        SaleCommitRequest(
            client_request_id="sale-udhaar-new",
            customer_name="Kavitha",
            payment_mode="UDHAAR",
            items=[CommitItemInput(product_id=rice_id, quantity=1)],
        ),
        db_path=demo_db,
    )
    assert tx2.customer_name == "Kavitha"
    conn = get_connection(demo_db)
    kavitha = conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Kavitha'").fetchone()
    conn.close()
    assert kavitha is not None
    assert Decimal(str(kavitha["total_udhaar"])) == Decimal("60.00")


def test_partial_payment_sale_updates_balance_and_ledger(demo_db: Path) -> None:
    atta_id = _product_id(demo_db, "Aashirvaad Atta")  # sell 52
    oil_id = _product_id(demo_db, "Sunflower Oil")     # sell 145

    conn = get_connection(demo_db)
    suresh_before = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Suresh'").fetchone()[0])
    )
    conn.close()

    # 2*52 (104) + 1*145 (145) = 249.00; paid 100.00 => udhaar 149.00
    tx = commit_sale(
        SaleCommitRequest(
            client_request_id="sale-partial-001",
            customer_name="Suresh",
            payment_mode="PARTIAL",
            paid_amount=100,
            items=[
                CommitItemInput(product_id=atta_id, quantity=2),
                CommitItemInput(product_id=oil_id, quantity=1),
            ],
            notes="Partial payment at counter",
        ),
        db_path=demo_db,
    )
    assert tx.payment_mode == "PARTIAL"
    assert tx.total_amount == Decimal("249.00")
    assert tx.paid_amount == Decimal("100.00")
    assert tx.udhaar_amount == Decimal("149.00")

    conn = get_connection(demo_db)
    suresh_after = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Suresh'").fetchone()[0])
    )
    ledger_row = conn.execute(
        "SELECT entry_type, amount, balance_after FROM udhaar_ledger WHERE transaction_id = ?",
        (tx.id,),
    ).fetchone()
    conn.close()

    assert suresh_after == suresh_before + Decimal("149.00")
    assert ledger_row["entry_type"] == "UDHAAR_ADDED"
    assert Decimal(str(ledger_row["amount"])) == Decimal("149.00")
    assert Decimal(str(ledger_row["balance_after"])) == suresh_after


def test_duplicate_product_ids_aggregated_for_stock_and_preserved_in_items(demo_db: Path) -> None:
    dal_id = _product_id(demo_db, "Toor Dal")  # seeded stock = 4.0 kg, sell 145, cost 118

    # Two lines of 1.5 kg each => total 3.0 kg <= 4.0 kg: succeeds & preserves 2 rows
    tx = commit_sale(
        SaleCommitRequest(
            client_request_id="sale-dup-prod-ok",
            payment_mode="CASH",
            items=[
                CommitItemInput(product_id=dal_id, quantity=1.5),
                CommitItemInput(product_id=dal_id, quantity=1.5),
            ],
        ),
        db_path=demo_db,
    )
    assert len(tx.items) == 2
    assert tx.total_amount == Decimal("435.00")

    conn = get_connection(demo_db)
    remaining = Decimal(
        str(conn.execute("SELECT stock_qty FROM products WHERE id = ?", (dal_id,)).fetchone()[0])
    )
    conn.close()
    assert remaining == Decimal("1.0")

    # Remaining stock is 1.0 kg; 0.6 + 0.6 = 1.2 > 1.0 must fail even though each line <= 1.0
    before = _snapshot_db(demo_db)
    with pytest.raises(LedgerValidationError, match="Insufficient stock"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-dup-prod-fail",
                payment_mode="CASH",
                items=[
                    CommitItemInput(product_id=dal_id, quantity=0.6),
                    CommitItemInput(product_id=dal_id, quantity=0.6),
                ],
            ),
            db_path=demo_db,
        )
    assert _snapshot_db(demo_db) == before


def test_insufficient_stock_and_unknown_product_rejected(demo_db: Path) -> None:
    milk_id = _product_id(demo_db, "Amul Milk")  # seeded stock = 3.0
    before = _snapshot_db(demo_db)

    with pytest.raises(LedgerValidationError, match="Insufficient stock"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-low-stock",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=milk_id, quantity=5)],
            ),
            db_path=demo_db,
        )
    assert _snapshot_db(demo_db) == before

    with pytest.raises(LedgerNotFoundError, match="does not exist"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-unknown-prod",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=99999, quantity=1)],
            ),
            db_path=demo_db,
        )
    assert _snapshot_db(demo_db) == before


def test_invalid_payment_amounts_and_missing_customer_rejected(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")  # sell 60
    before = _snapshot_db(demo_db)

    # PARTIAL paid_amount >= total_amount (2*60 = 120)
    with pytest.raises(LedgerValidationError, match="less than sale total"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-bad-partial-1",
                customer_name="Ramesh",
                payment_mode="PARTIAL",
                paid_amount=120,
                items=[CommitItemInput(product_id=rice_id, quantity=2)],
            ),
            db_path=demo_db,
        )

    # CASH paid_amount != total_amount
    with pytest.raises(LedgerValidationError, match="must equal sale total"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-bad-cash-1",
                payment_mode="CASH",
                paid_amount=50,
                items=[CommitItemInput(product_id=rice_id, quantity=2)],
            ),
            db_path=demo_db,
        )

    # Tampered / non-authoritative unit_price
    with pytest.raises(LedgerValidationError, match="authoritative selling price"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-bad-price-1",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=rice_id, quantity=2, unit_price=10)],
            ),
            db_path=demo_db,
        )

    # Missing customer for UDHAAR / PARTIAL rejected by Pydantic model validator
    with pytest.raises(ValidationError):
        SaleCommitRequest(
            client_request_id="sale-no-cust",
            payment_mode="UDHAAR",
            items=[CommitItemInput(product_id=rice_id, quantity=1)],
        )

    assert _snapshot_db(demo_db) == before


def test_idempotent_replay_and_conflicts(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")
    req = SaleCommitRequest(
        client_request_id="sale-idem-100",
        customer_name="Ramesh",
        payment_mode="PARTIAL",
        paid_amount=50,
        items=[CommitItemInput(product_id=rice_id, quantity=2)],
        raw_voice_text="Ramesh ko 2 kg chawal, 50 cash baaki udhaar",
        notes="Counter partial",
    )

    first = commit_sale(req, db_path=demo_db)
    assert first.idempotent_replay is False
    snap_after_first = _snapshot_db(demo_db)

    # Exact replay -> returns original transaction with idempotent_replay=True and zero DB changes
    replay = commit_sale(req, db_path=demo_db)
    assert replay.id == first.id
    assert replay.idempotent_replay is True
    assert replay.total_amount == first.total_amount
    assert _snapshot_db(demo_db) == snap_after_first

    # Same client_request_id with different payload -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="different payload"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-idem-100",
                customer_name="Ramesh",
                payment_mode="PARTIAL",
                paid_amount=60,
                items=[CommitItemInput(product_id=rice_id, quantity=2)],
                raw_voice_text="Ramesh ko 2 kg chawal, 50 cash baaki udhaar",
                notes="Counter partial",
            ),
            db_path=demo_db,
        )
    assert _snapshot_db(demo_db) == snap_after_first

    # client_request_id already used by an expense (seeded 'seed-exp-1') -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="expense"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="seed-exp-1",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=rice_id, quantity=1)],
            ),
            db_path=demo_db,
        )

    # client_request_id already used by another transaction type (seeded 'seed-repay-1') -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="UDHAAR_PAYMENT"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="seed-repay-1",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=rice_id, quantity=1)],
            ),
            db_path=demo_db,
        )
    assert _snapshot_db(demo_db) == snap_after_first


def test_atomic_rollback_when_later_item_fails(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")  # stock 32
    milk_id = _product_id(demo_db, "Amul Milk")            # stock 3
    before = _snapshot_db(demo_db)

    # First item is valid (2 kg rice), second item fails (10 litre milk > 3 available)
    with pytest.raises(LedgerValidationError, match="Insufficient stock"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-rollback-001",
                customer_name="BrandNewCustomer",
                payment_mode="UDHAAR",
                items=[
                    CommitItemInput(product_id=rice_id, quantity=2),
                    CommitItemInput(product_id=milk_id, quantity=10),
                ],
            ),
            db_path=demo_db,
        )

    # Neither Rice stock nor BrandNewCustomer nor transactions/udhaar_ledger changed
    assert _snapshot_db(demo_db) == before

    # Also verify missing authoritative price in DB rolls back cleanly
    with db_transaction(demo_db) as conn:
        conn.execute("UPDATE products SET selling_price = 0 WHERE id = ?", (milk_id,))
    before_zero_price = _snapshot_db(demo_db)

    with pytest.raises(LedgerValidationError, match="authoritative selling price"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-rollback-002",
                payment_mode="CASH",
                items=[
                    CommitItemInput(product_id=rice_id, quantity=2),
                    CommitItemInput(product_id=milk_id, quantity=1),
                ],
            ),
            db_path=demo_db,
        )
    assert _snapshot_db(demo_db) == before_zero_price


def test_idempotent_replay_after_price_and_stock_change(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")  # sell 60, stock 32
    req = SaleCommitRequest(
        client_request_id="sale-price-drift-001",
        payment_mode="CASH",
        items=[CommitItemInput(product_id=rice_id, quantity=5)],
        raw_voice_text="5 kg chawal cash",
    )

    first = commit_sale(req, db_path=demo_db)
    assert first.total_amount == Decimal("300.00")
    assert first.idempotent_replay is False

    # Mutate selling_price and drop stock_qty below 5 after the original sale
    with db_transaction(demo_db) as conn:
        conn.execute(
            "UPDATE products SET selling_price = 75.0, stock_qty = 1.0 WHERE id = ?",
            (rice_id,),
        )
    snap_after_mutation = _snapshot_db(demo_db)

    replay = commit_sale(req, db_path=demo_db)
    assert replay.id == first.id
    assert replay.idempotent_replay is True
    assert replay.total_amount == Decimal("300.00")
    assert replay.paid_amount == Decimal("300.00")
    assert replay.items[0].unit_price == Decimal("60.00")
    assert _snapshot_db(demo_db) == snap_after_mutation


def test_expense_id_conflict_takes_precedence_over_item_validation(demo_db: Path) -> None:
    before = _snapshot_db(demo_db)

    # 'seed-exp-1' is already used by an expense; invalid product_id must not mask conflict
    with pytest.raises(LedgerConflictError, match="expense"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="seed-exp-1",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=99999, quantity=100)],
            ),
            db_path=demo_db,
        )

    assert _snapshot_db(demo_db) == before


def test_fractional_stock_deduction_01_and_02(demo_db: Path) -> None:
    dal_id = _product_id(demo_db, "Toor Dal")
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")

    with db_transaction(demo_db) as conn:
        conn.execute("UPDATE products SET stock_qty = 0.3 WHERE id IN (?, ?)", (dal_id, rice_id))

    # Case 1: 0.3 - 0.1 - 0.2 => 0.000
    commit_sale(
        SaleCommitRequest(
            client_request_id="sale-frac-dal-1",
            payment_mode="CASH",
            items=[CommitItemInput(product_id=dal_id, quantity=0.1)],
        ),
        db_path=demo_db,
    )
    commit_sale(
        SaleCommitRequest(
            client_request_id="sale-frac-dal-2",
            payment_mode="CASH",
            items=[CommitItemInput(product_id=dal_id, quantity=0.2)],
        ),
        db_path=demo_db,
    )

    # Case 2: 0.3 - 0.2 - 0.1 => 0.000 (avoids -2.77e-17 CHECK constraint failure)
    commit_sale(
        SaleCommitRequest(
            client_request_id="sale-frac-rice-1",
            payment_mode="CASH",
            items=[CommitItemInput(product_id=rice_id, quantity=0.2)],
        ),
        db_path=demo_db,
    )
    commit_sale(
        SaleCommitRequest(
            client_request_id="sale-frac-rice-2",
            payment_mode="CASH",
            items=[CommitItemInput(product_id=rice_id, quantity=0.1)],
        ),
        db_path=demo_db,
    )

    conn = get_connection(demo_db)
    try:
        dal_stock = Decimal(str(conn.execute("SELECT stock_qty FROM products WHERE id = ?", (dal_id,)).fetchone()[0]))
        rice_stock = Decimal(str(conn.execute("SELECT stock_qty FROM products WHERE id = ?", (rice_id,)).fetchone()[0]))
        assert dal_stock == Decimal("0.0")
        assert rice_stock == Decimal("0.0")
    finally:
        conn.close()


def test_repeated_fractional_deductions_and_over_deduction_rollback(demo_db: Path) -> None:
    sugar_id = _product_id(demo_db, "Sugar")
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")

    with db_transaction(demo_db) as conn:
        conn.execute("UPDATE products SET stock_qty = 0.3 WHERE id = ?", (sugar_id,))

    # Three repeated 0.1 deductions cleanly reach 0.000
    for idx in range(3):
        commit_sale(
            SaleCommitRequest(
                client_request_id=f"sale-frac-repeat-{idx}",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=sugar_id, quantity=0.1)],
            ),
            db_path=demo_db,
        )

    conn = get_connection(demo_db)
    sugar_stock = Decimal(str(conn.execute("SELECT stock_qty FROM products WHERE id = ?", (sugar_id,)).fetchone()[0]))
    conn.close()
    assert sugar_stock == Decimal("0.0")

    # Reset sugar to 0.3 and verify multi-item over-deduction (0.1 rice + 0.35 sugar) rolls back cleanly
    with db_transaction(demo_db) as conn:
        conn.execute("UPDATE products SET stock_qty = 0.3 WHERE id = ?", (sugar_id,))
    before = _snapshot_db(demo_db)

    with pytest.raises(LedgerValidationError, match="Insufficient stock"):
        commit_sale(
            SaleCommitRequest(
                client_request_id="sale-frac-over-1",
                payment_mode="CASH",
                items=[
                    CommitItemInput(product_id=rice_id, quantity=1.0),
                    CommitItemInput(product_id=sugar_id, quantity=0.35),
                ],
            ),
            db_path=demo_db,
        )

    assert _snapshot_db(demo_db) == before


def test_udhaar_partial_and_full_repayment_cash_and_upi(demo_db: Path) -> None:
    # Seeded Suresh has pending udhaar (5*60 + 2*145 + 2*145 - 300 = 580.00)
    conn = get_connection(demo_db)
    suresh_before = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Suresh'").fetchone()[0])
    )
    conn.close()
    assert suresh_before > Decimal("0.00")

    # Partial repayment via UPI (case-insensitive customer lookup)
    part_tx = commit_udhaar_payment(
        UdhaarPaymentCommitRequest(
            client_request_id="repay-partial-upi-1",
            customer_name="suresh",
            amount=200,
            payment_mode="UPI",
            raw_voice_text="Suresh ne 200 UPI wapas kiye",
            note="Part UPI repayment",
        ),
        db_path=demo_db,
    )
    assert part_tx.type == "UDHAAR_PAYMENT"
    assert part_tx.payment_mode == "UPI"
    assert part_tx.total_amount == Decimal("200.00")
    assert part_tx.paid_amount == Decimal("200.00")
    assert part_tx.udhaar_amount == Decimal("0.00")
    assert part_tx.estimated_profit == Decimal("0.00")
    assert part_tx.idempotent_replay is False

    expected_mid = suresh_before - Decimal("200.00")
    conn = get_connection(demo_db)
    suresh_mid = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Suresh'").fetchone()[0])
    )
    mid_ledger = conn.execute(
        "SELECT entry_type, amount, balance_after, payment_mode FROM udhaar_ledger WHERE transaction_id = ?",
        (part_tx.id,),
    ).fetchone()
    conn.close()
    assert suresh_mid == expected_mid
    assert mid_ledger["entry_type"] == "REPAYMENT"
    assert Decimal(str(mid_ledger["amount"])) == Decimal("200.00")
    assert Decimal(str(mid_ledger["balance_after"])) == expected_mid
    assert mid_ledger["payment_mode"] == "UPI"

    # Full remaining repayment via CASH
    full_tx = commit_udhaar_payment(
        UdhaarPaymentCommitRequest(
            client_request_id="repay-full-cash-2",
            customer_name="Suresh",
            amount=expected_mid,
            payment_mode="CASH",
            note="Settled remaining balance",
        ),
        db_path=demo_db,
    )
    assert full_tx.payment_mode == "CASH"
    assert full_tx.total_amount == expected_mid

    conn = get_connection(demo_db)
    suresh_after = Decimal(
        str(conn.execute("SELECT total_udhaar FROM customers WHERE name = 'Suresh'").fetchone()[0])
    )
    full_ledger = conn.execute(
        "SELECT entry_type, amount, balance_after FROM udhaar_ledger WHERE transaction_id = ?",
        (full_tx.id,),
    ).fetchone()
    conn.close()
    assert suresh_after == Decimal("0.00")
    assert full_ledger["entry_type"] == "REPAYMENT"
    assert Decimal(str(full_ledger["balance_after"])) == Decimal("0.00")


def test_udhaar_repayment_validation_errors_and_db_consistency(demo_db: Path) -> None:
    before = _snapshot_db(demo_db)

    # Unknown customer
    with pytest.raises(LedgerNotFoundError, match="does not exist"):
        commit_udhaar_payment(
            UdhaarPaymentCommitRequest(
                client_request_id="repay-unknown-cust",
                customer_name="UnknownPerson",
                amount=50,
                payment_mode="CASH",
            ),
            db_path=demo_db,
        )

    # Zero balance customer (Anitha has 0.00 udhaar in seed data)
    with pytest.raises(LedgerValidationError, match="no pending Udhaar balance"):
        commit_udhaar_payment(
            UdhaarPaymentCommitRequest(
                client_request_id="repay-zero-bal",
                customer_name="Anitha",
                amount=50,
                payment_mode="CASH",
            ),
            db_path=demo_db,
        )

    # Overpayment (Ramesh owes less than 5000)
    with pytest.raises(LedgerValidationError, match="exceeds pending Udhaar balance"):
        commit_udhaar_payment(
            UdhaarPaymentCommitRequest(
                client_request_id="repay-overpay",
                customer_name="Ramesh",
                amount=5000,
                payment_mode="UPI",
            ),
            db_path=demo_db,
        )

    assert _snapshot_db(demo_db) == before


def test_udhaar_repayment_idempotency_and_conflicts(demo_db: Path) -> None:
    req = UdhaarPaymentCommitRequest(
        client_request_id="repay-idem-001",
        customer_name="Ramesh",
        amount=50,
        payment_mode="CASH",
        raw_voice_text="Ramesh ne 50 cash diye",
        note="Counter repayment",
    )

    first = commit_udhaar_payment(req, db_path=demo_db)
    assert first.idempotent_replay is False
    snap_after_first = _snapshot_db(demo_db)

    # Exact replay returns original transaction with idempotent_replay=True
    replay = commit_udhaar_payment(req, db_path=demo_db)
    assert replay.id == first.id
    assert replay.idempotent_replay is True
    assert replay.total_amount == Decimal("50.00")
    assert _snapshot_db(demo_db) == snap_after_first

    # Same ID with different payload -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="different payload"):
        commit_udhaar_payment(
            UdhaarPaymentCommitRequest(
                client_request_id="repay-idem-001",
                customer_name="Ramesh",
                amount=60,
                payment_mode="CASH",
                raw_voice_text="Ramesh ne 50 cash diye",
                note="Counter repayment",
            ),
            db_path=demo_db,
        )

    # Same ID already used by a SALE transaction -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="SALE"):
        commit_udhaar_payment(
            UdhaarPaymentCommitRequest(
                client_request_id="seed-sale-1",
                customer_name="Ramesh",
                amount=50,
                payment_mode="CASH",
            ),
            db_path=demo_db,
        )

    # Same ID already used by an expense -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="expense"):
        commit_udhaar_payment(
            UdhaarPaymentCommitRequest(
                client_request_id="seed-exp-1",
                customer_name="Ramesh",
                amount=50,
                payment_mode="CASH",
            ),
            db_path=demo_db,
        )

    assert _snapshot_db(demo_db) == snap_after_first


def test_restock_single_multi_duplicate_fractional_and_cost_update(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")  # stock 32, cost 48, sell 60
    dal_id = _product_id(demo_db, "Toor Dal")              # stock 4, cost 118, sell 145

    conn = get_connection(demo_db)
    udhaar_before = {
        r["name"]: float(r["total_udhaar"])
        for r in conn.execute("SELECT name, total_udhaar FROM customers ORDER BY id").fetchall()
    }
    ledger_count_before = conn.execute("SELECT COUNT(*) FROM udhaar_ledger").fetchone()[0]
    conn.close()

    # Single product with fractional quantity and retained cost price
    tx1 = commit_restock(
        RestockCommitRequest(
            client_request_id="restock-single-1",
            payment_mode="CASH",
            items=[CommitItemInput(product_id=dal_id, quantity=2.5)],
            raw_voice_text="2.5 kg dal stock add",
            note="Local mandi",
        ),
        db_path=demo_db,
    )
    assert tx1.type == "RESTOCK"
    assert tx1.customer_id is None
    assert tx1.payment_mode == "CASH"
    assert tx1.total_amount == Decimal("295.00")  # 2.5 * 118.00
    assert tx1.paid_amount == Decimal("295.00")
    assert tx1.udhaar_amount == Decimal("0.00")
    assert tx1.estimated_profit == Decimal("0.00")
    assert tx1.items[0].unit_price == Decimal("118.00")
    assert tx1.items[0].cost_price == Decimal("118.00")

    # Multi-product + duplicate product_id + optional cost_price update (selling_price unchanged)
    tx2 = commit_restock(
        RestockCommitRequest(
            client_request_id="restock-multi-2",
            payment_mode="UPI",
            items=[
                CommitItemInput(product_id=rice_id, quantity=0.1, cost_price=50),
                CommitItemInput(product_id=rice_id, quantity=0.2),
                CommitItemInput(product_id=dal_id, quantity=1.0, cost_price=120),
            ],
            note="UPI wholesale restock",
        ),
        db_path=demo_db,
    )
    assert tx2.payment_mode == "UPI"
    assert len(tx2.items) == 3  # Preserves each submitted line separately
    # 0.1*50 (5.00) + 0.2*50 (10.00) + 1.0*120 (120.00) = 135.00
    assert tx2.total_amount == Decimal("135.00")

    conn = get_connection(demo_db)
    rice_row = conn.execute(
        "SELECT stock_qty, cost_price, selling_price FROM products WHERE id = ?",
        (rice_id,),
    ).fetchone()
    dal_row = conn.execute(
        "SELECT stock_qty, cost_price, selling_price FROM products WHERE id = ?",
        (dal_id,),
    ).fetchone()
    udhaar_after = {
        r["name"]: float(r["total_udhaar"])
        for r in conn.execute("SELECT name, total_udhaar FROM customers ORDER BY id").fetchall()
    }
    ledger_count_after = conn.execute("SELECT COUNT(*) FROM udhaar_ledger").fetchone()[0]
    conn.close()

    assert Decimal(str(rice_row["stock_qty"])) == Decimal("32.3")
    assert Decimal(str(rice_row["cost_price"])) == Decimal("50.00")
    assert Decimal(str(rice_row["selling_price"])) == Decimal("60.00")  # Unchanged
    assert Decimal(str(dal_row["stock_qty"])) == Decimal("7.5")
    assert Decimal(str(dal_row["cost_price"])) == Decimal("120.00")
    assert Decimal(str(dal_row["selling_price"])) == Decimal("145.00")  # Unchanged
    assert udhaar_after == udhaar_before
    assert ledger_count_after == ledger_count_before


def test_restock_validation_errors_and_rollback(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")
    before = _snapshot_db(demo_db)

    # Invalid payment mode rejected by Pydantic
    with pytest.raises(ValidationError):
        RestockCommitRequest(
            client_request_id="restock-bad-mode",
            payment_mode="UDHAAR",  # type: ignore[arg-type]
            items=[CommitItemInput(product_id=rice_id, quantity=5)],
        )

    # Unknown product in second item rolls back first item's stock & cost_price
    with pytest.raises(LedgerNotFoundError, match="does not exist"):
        commit_restock(
            RestockCommitRequest(
                client_request_id="restock-rollback-1",
                payment_mode="CASH",
                items=[
                    CommitItemInput(product_id=rice_id, quantity=5, cost_price=55),
                    CommitItemInput(product_id=99999, quantity=2),
                ],
            ),
            db_path=demo_db,
        )

    assert _snapshot_db(demo_db) == before


def test_restock_idempotency_and_conflicts(demo_db: Path) -> None:
    rice_id = _product_id(demo_db, "Rice (Sona Masoori)")
    req = RestockCommitRequest(
        client_request_id="restock-idem-001",
        payment_mode="CASH",
        items=[CommitItemInput(product_id=rice_id, quantity=4, cost_price=49)],
        raw_voice_text="4 kg rice restock at 49",
        note="Morning mandi",
    )

    first = commit_restock(req, db_path=demo_db)
    assert first.idempotent_replay is False
    snap_after_first = _snapshot_db(demo_db)

    # Exact replay returns original transaction with idempotent_replay=True
    replay = commit_restock(req, db_path=demo_db)
    assert replay.id == first.id
    assert replay.idempotent_replay is True
    assert replay.total_amount == Decimal("196.00")
    assert _snapshot_db(demo_db) == snap_after_first

    # Different payload with same client_request_id -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="different payload"):
        commit_restock(
            RestockCommitRequest(
                client_request_id="restock-idem-001",
                payment_mode="CASH",
                items=[CommitItemInput(product_id=rice_id, quantity=5, cost_price=49)],
                raw_voice_text="4 kg rice restock at 49",
                note="Morning mandi",
            ),
            db_path=demo_db,
        )

    # Reused ID from SALE, UDHAAR_PAYMENT, and EXPENSE -> LedgerConflictError
    for used_id, label in (
        ("seed-sale-1", "SALE"),
        ("seed-repay-1", "UDHAAR_PAYMENT"),
        ("seed-exp-1", "expense"),
    ):
        with pytest.raises(LedgerConflictError, match=label):
            commit_restock(
                RestockCommitRequest(
                    client_request_id=used_id,
                    payment_mode="CASH",
                    items=[CommitItemInput(product_id=rice_id, quantity=1)],
                ),
                db_path=demo_db,
            )

    assert _snapshot_db(demo_db) == snap_after_first


def test_record_and_list_expenses_cash_and_upi(demo_db: Path) -> None:
    before = _snapshot_db(demo_db)

    exp1 = record_expense(
        ExpenseCreateRequest(
            client_request_id="exp-cash-001",
            title="  Shop Broom & Bags  ",
            category="Shop Operations",
            amount=125.5,
            payment_mode="CASH",
            raw_voice_text="125.50 shop bags cash",
        ),
        db_path=demo_db,
    )
    exp2 = record_expense(
        ExpenseCreateRequest(
            client_request_id="exp-upi-002",
            title="Internet Recharge",
            category="Utilities",
            amount=399,
            payment_mode="UPI",
        ),
        db_path=demo_db,
    )

    assert exp1.title == "Shop Broom & Bags"
    assert exp1.amount == Decimal("125.50")
    assert exp1.payment_mode == "CASH"
    assert exp1.idempotent_replay is False

    assert exp2.category == "Utilities"
    assert exp2.amount == Decimal("399.00")
    assert exp2.payment_mode == "UPI"

    # Expenses do not alter product stock or customer udhaar
    after = _snapshot_db(demo_db)
    assert after["stocks"] == before["stocks"]
    assert after["udhaars"] == before["udhaars"]
    assert after["counts"]["expenses"] == before["counts"]["expenses"] + 2

    all_expenses = list_expenses(limit=10, db_path=demo_db)
    assert len(all_expenses) == before["counts"]["expenses"] + 2
    assert {e.id for e in all_expenses[:2]} >= {exp1.id, exp2.id}


def test_expense_idempotency_conflicts_and_validation(demo_db: Path) -> None:
    req = ExpenseCreateRequest(
        client_request_id="exp-idem-001",
        title="Electricity Bill",
        category="Utilities",
        amount=450,
        payment_mode="UPI",
        raw_voice_text="Bijli bill 450 UPI",
    )
    first = record_expense(req, db_path=demo_db)
    snap_after_first = _snapshot_db(demo_db)

    # Exact replay returns original ExpenseOut with idempotent_replay=True
    replay = record_expense(req, db_path=demo_db)
    assert replay.id == first.id
    assert replay.idempotent_replay is True
    assert replay.amount == Decimal("450.00")
    assert _snapshot_db(demo_db) == snap_after_first

    # Same ID with different payload -> LedgerConflictError
    with pytest.raises(LedgerConflictError, match="different payload"):
        record_expense(
            ExpenseCreateRequest(
                client_request_id="exp-idem-001",
                title="Electricity Bill",
                category="Utilities",
                amount=500,
                payment_mode="UPI",
                raw_voice_text="Bijli bill 450 UPI",
            ),
            db_path=demo_db,
        )

    # Reused ID from SALE, UDHAAR_PAYMENT, and RESTOCK -> LedgerConflictError
    for used_id, tx_type in (
        ("seed-sale-1", "SALE"),
        ("seed-repay-1", "UDHAAR_PAYMENT"),
        ("seed-restock-1", "RESTOCK"),
    ):
        with pytest.raises(LedgerConflictError, match=tx_type):
            record_expense(
                ExpenseCreateRequest(
                    client_request_id=used_id,
                    title="Duplicate Test",
                    amount=100,
                    payment_mode="CASH",
                ),
                db_path=demo_db,
            )

    # Invalid expense inputs rejected by Pydantic
    with pytest.raises(ValidationError):
        ExpenseCreateRequest(
            client_request_id="exp-bad-amt",
            title="Zero Expense",
            amount=0,
            payment_mode="CASH",
        )
    with pytest.raises(ValidationError):
        ExpenseCreateRequest(
            client_request_id="exp-bad-mode",
            title="Udhaar Expense",
            amount=100,
            payment_mode="UDHAAR",  # type: ignore[arg-type]
        )

    assert _snapshot_db(demo_db) == snap_after_first
