"""Atomic sales and payment processing service for VoiceLedger AI."""

from __future__ import annotations

from decimal import Decimal
from pathlib import Path
import sqlite3
from typing import Any

from app.database import current_timestamp, db_transaction, get_connection
from app.models import (
    CommitItemInput,
    ExpenseCreateRequest,
    ExpenseOut,
    RestockCommitRequest,
    SaleCommitRequest,
    TransactionItemOut,
    TransactionOut,
    UdhaarPaymentCommitRequest,
    to_money,
    to_qty,
)


class LedgerError(Exception):
    """Base exception for ledger service errors."""


class LedgerValidationError(LedgerError):
    """Raised when business validation fails (stock, prices, payment amounts)."""


class LedgerNotFoundError(LedgerError):
    """Raised when a referenced product or transaction does not exist."""


class LedgerConflictError(LedgerError):
    """Raised when a client_request_id conflicts with an existing record."""


def _fetch_transaction_out(
    conn: sqlite3.Connection,
    transaction_id: int,
    idempotent_replay: bool = False,
) -> TransactionOut | None:
    """Load a transaction and its line items from an active SQLite connection."""
    tx_row = conn.execute(
        """
        SELECT
            t.id,
            t.client_request_id,
            t.type,
            t.customer_id,
            c.name AS customer_name,
            t.total_amount,
            t.paid_amount,
            t.udhaar_amount,
            t.payment_mode,
            t.estimated_profit,
            t.raw_voice_text,
            t.notes,
            t.created_at
        FROM transactions t
        LEFT JOIN customers c ON c.id = t.customer_id
        WHERE t.id = ?
        """,
        (transaction_id,),
    ).fetchone()
    if tx_row is None:
        return None

    item_rows = conn.execute(
        """
        SELECT
            id,
            product_id,
            product_name,
            unit,
            quantity,
            unit_price,
            cost_price,
            line_total
        FROM transaction_items
        WHERE transaction_id = ?
        ORDER BY id ASC
        """,
        (transaction_id,),
    ).fetchall()

    items = [
        TransactionItemOut(
            id=int(r["id"]),
            product_id=int(r["product_id"]),
            product_name=str(r["product_name"]),
            unit=str(r["unit"]),
            quantity=to_qty(r["quantity"]),
            unit_price=to_money(r["unit_price"]),
            cost_price=to_money(r["cost_price"]),
            line_total=to_money(r["line_total"]),
        )
        for r in item_rows
    ]

    return TransactionOut(
        id=int(tx_row["id"]),
        client_request_id=tx_row["client_request_id"],
        type=tx_row["type"],
        customer_id=tx_row["customer_id"],
        customer_name=tx_row["customer_name"],
        total_amount=to_money(tx_row["total_amount"]),
        paid_amount=to_money(tx_row["paid_amount"]),
        udhaar_amount=to_money(tx_row["udhaar_amount"]),
        payment_mode=tx_row["payment_mode"],
        estimated_profit=to_money(tx_row["estimated_profit"]),
        raw_voice_text=str(tx_row["raw_voice_text"] or ""),
        notes=str(tx_row["notes"] or ""),
        created_at=str(tx_row["created_at"]),
        items=items,
        idempotent_replay=idempotent_replay,
    )


def get_transaction_by_id(
    transaction_id: int,
    db_path: Path | None = None,
) -> TransactionOut | None:
    """Fetch a single committed transaction by ID, or None if not found."""
    conn = get_connection(db_path)
    try:
        return _fetch_transaction_out(conn, transaction_id, idempotent_replay=False)
    finally:
        conn.close()


def _load_and_validate_sale_items(
    conn: sqlite3.Connection,
    items: list[CommitItemInput],
) -> tuple[list[dict[str, Any]], dict[int, Decimal], dict[int, sqlite3.Row]]:
    """Resolve products from SQLite, enforce authoritative prices, and aggregate quantities."""
    if not items:
        raise LedgerValidationError("Sale must contain at least one item.")

    product_cache: dict[int, sqlite3.Row] = {}
    aggregated_qty: dict[int, Decimal] = {}
    resolved_lines: list[dict[str, Any]] = []

    for item in items:
        pid = int(item.product_id)
        if pid not in product_cache:
            row = conn.execute(
                """
                SELECT id, name, unit, cost_price, selling_price, stock_qty
                FROM products
                WHERE id = ?
                """,
                (pid,),
            ).fetchone()
            if row is None:
                raise LedgerNotFoundError(f"Product ID {pid} does not exist.")
            product_cache[pid] = row

        prod = product_cache[pid]
        db_selling_price = to_money(prod["selling_price"])
        db_cost_price = to_money(prod["cost_price"])

        if db_selling_price <= Decimal("0.00"):
            raise LedgerValidationError(
                f"Product '{prod['name']}' is missing a valid authoritative selling price."
            )

        if item.unit_price is not None:
            req_price = to_money(item.unit_price)
            if req_price <= Decimal("0.00") or req_price != db_selling_price:
                raise LedgerValidationError(
                    f"Unit price for '{prod['name']}' must match authoritative selling price "
                    f"(₹{db_selling_price})."
                )

        qty = to_qty(item.quantity)
        if qty <= Decimal("0.000"):
            raise LedgerValidationError(f"Quantity for '{prod['name']}' must be greater than 0.")

        aggregated_qty[pid] = to_qty(aggregated_qty.get(pid, Decimal("0.000")) + qty)

        line_total = to_money(qty * db_selling_price)
        line_profit = to_money((db_selling_price - db_cost_price) * qty)

        resolved_lines.append(
            {
                "product_id": pid,
                "product_name": str(prod["name"]),
                "unit": str(prod["unit"]),
                "quantity": qty,
                "unit_price": db_selling_price,
                "cost_price": db_cost_price,
                "line_total": line_total,
                "line_profit": line_profit,
            }
        )

    return resolved_lines, aggregated_qty, product_cache


def _compute_payment_split(
    payment_mode: str,
    total_amount: Decimal,
    requested_paid_amount: Decimal | None,
) -> tuple[Decimal, Decimal]:
    """Calculate and validate (paid_amount, udhaar_amount) in Decimal."""
    if payment_mode in ("CASH", "UPI"):
        if requested_paid_amount is not None and to_money(requested_paid_amount) != total_amount:
            raise LedgerValidationError(
                f"{payment_mode} payment amount (₹{to_money(requested_paid_amount)}) "
                f"must equal sale total (₹{total_amount})."
            )
        return total_amount, Decimal("0.00")

    if payment_mode == "UDHAAR":
        if requested_paid_amount is not None and to_money(requested_paid_amount) != Decimal("0.00"):
            raise LedgerValidationError("Full UDHAAR sale cannot have a positive paid amount.")
        return Decimal("0.00"), total_amount

    if payment_mode == "PARTIAL":
        if requested_paid_amount is None:
            raise LedgerValidationError("PARTIAL payment requires a positive paid_amount.")
        paid = to_money(requested_paid_amount)
        if paid <= Decimal("0.00") or paid >= total_amount:
            raise LedgerValidationError(
                f"PARTIAL paid_amount (₹{paid}) must be greater than 0 and less than sale total (₹{total_amount})."
            )
        udhaar = to_money(total_amount - paid)
        return paid, udhaar

    raise LedgerValidationError(f"Unsupported payment mode: {payment_mode}")


def _check_idempotency(
    conn: sqlite3.Connection,
    request: SaleCommitRequest,
) -> TransactionOut | None:
    """Verify client_request_id across expenses and transactions before price/stock checks."""
    exp_row = conn.execute(
        "SELECT id FROM expenses WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if exp_row is not None:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by an expense."
        )

    tx_row = conn.execute(
        "SELECT id, type FROM transactions WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if tx_row is None:
        return None

    if tx_row["type"] != "SALE":
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by a {tx_row['type']} transaction."
        )

    existing = _fetch_transaction_out(conn, int(tx_row["id"]), idempotent_replay=True)
    if existing is None:
        raise LedgerError(f"Committed transaction {tx_row['id']} could not be loaded.")

    existing_cust = (existing.customer_name or "").strip().lower()
    incoming_cust = (request.customer_name or "").strip().lower()
    paid_matches = (
        True
        if request.paid_amount is None
        else existing.paid_amount == to_money(request.paid_amount)
    )

    payload_matches = (
        existing.payment_mode == request.payment_mode
        and existing_cust == incoming_cust
        and paid_matches
        and existing.raw_voice_text == request.raw_voice_text
        and existing.notes == request.notes
        and len(existing.items) == len(request.items)
        and all(
            ex_item.product_id == int(req_item.product_id)
            and ex_item.quantity == to_qty(req_item.quantity)
            and (req_item.unit_price is None or ex_item.unit_price == to_money(req_item.unit_price))
            for ex_item, req_item in zip(existing.items, request.items)
        )
    )

    if not payload_matches:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' was already committed with a different payload."
        )

    return existing


def _validate_stock_availability(
    aggregated_qty: dict[int, Decimal],
    product_cache: dict[int, sqlite3.Row],
) -> None:
    """Ensure aggregated demand for each product does not exceed available stock."""
    for pid, total_qty in aggregated_qty.items():
        prod = product_cache[pid]
        available = to_qty(prod["stock_qty"])
        remaining = to_qty(available - total_qty)
        if remaining < Decimal("0.000"):
            raise LedgerValidationError(
                f"Insufficient stock for '{prod['name']}': requested {total_qty} {prod['unit']}, "
                f"available {available} {prod['unit']}."
            )


def _deduct_stock_atomically(
    conn: sqlite3.Connection,
    aggregated_qty: dict[int, Decimal],
    product_cache: dict[int, sqlite3.Row],
    now: str,
) -> None:
    """Conditionally deduct aggregated quantities per product inside the active transaction."""
    for pid, deduct_qty in aggregated_qty.items():
        deduct_val = float(deduct_qty)
        cur = conn.execute(
            """
            UPDATE products
            SET stock_qty = ROUND(stock_qty - ?, 3), updated_at = ?
            WHERE id = ? AND ROUND(stock_qty, 3) >= ?
            """,
            (deduct_val, now, pid, deduct_val),
        )
        if cur.rowcount != 1:
            prod = product_cache[pid]
            raise LedgerValidationError(
                f"Insufficient stock for '{prod['name']}' during atomic deduction."
            )


def _resolve_or_create_customer(
    conn: sqlite3.Connection,
    customer_name: str | None,
    now: str,
) -> tuple[int | None, Decimal]:
    """Find an existing customer (case-insensitive) or create a new one when named."""
    if not customer_name:
        return None, Decimal("0.00")

    cleaned = customer_name.strip()
    if not cleaned:
        return None, Decimal("0.00")

    row = conn.execute(
        "SELECT id, total_udhaar FROM customers WHERE name = ? COLLATE NOCASE",
        (cleaned,),
    ).fetchone()
    if row is not None:
        return int(row["id"]), to_money(row["total_udhaar"])

    cur = conn.execute(
        """
        INSERT INTO customers (name, phone, total_udhaar, created_at, updated_at)
        VALUES (?, '', 0, ?, ?)
        """,
        (cleaned, now, now),
    )
    return int(cur.lastrowid), Decimal("0.00")


def commit_sale(
    request: SaleCommitRequest,
    db_path: Path | None = None,
) -> TransactionOut:
    """Validate and atomically commit a multi-item sale with stock, profit, and udhaar updates."""
    if request.payment_mode in ("UDHAAR", "PARTIAL") and not (
        request.customer_name and request.customer_name.strip()
    ):
        raise LedgerValidationError(
            f"Customer name is required for {request.payment_mode} payments."
        )

    with db_transaction(db_path) as conn:
        now = current_timestamp()

        # Idempotency check across both expenses and transactions before price/stock validation
        replay = _check_idempotency(conn, request)
        if replay is not None:
            return replay

        resolved_lines, aggregated_qty, product_cache = _load_and_validate_sale_items(
            conn, request.items
        )

        total_amount = to_money(
            sum((line["line_total"] for line in resolved_lines), Decimal("0.00"))
        )
        estimated_profit = to_money(
            sum((line["line_profit"] for line in resolved_lines), Decimal("0.00"))
        )

        paid_amount, udhaar_amount = _compute_payment_split(
            request.payment_mode, total_amount, request.paid_amount
        )

        _validate_stock_availability(aggregated_qty, product_cache)

        customer_id, current_udhaar = _resolve_or_create_customer(
            conn, request.customer_name, now
        )
        if udhaar_amount > Decimal("0.00") and customer_id is None:
            raise LedgerValidationError("A valid customer is required for Udhaar balance updates.")

        # Deduct stock atomically
        _deduct_stock_atomically(conn, aggregated_qty, product_cache, now)

        # Insert parent SALE transaction
        tx_cur = conn.execute(
            """
            INSERT INTO transactions (
                client_request_id, type, customer_id, total_amount, paid_amount,
                udhaar_amount, payment_mode, estimated_profit, raw_voice_text, notes, created_at
            ) VALUES (?, 'SALE', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                request.client_request_id,
                customer_id,
                float(total_amount),
                float(paid_amount),
                float(udhaar_amount),
                request.payment_mode,
                float(estimated_profit),
                request.raw_voice_text,
                request.notes,
                now,
            ),
        )
        tx_id = int(tx_cur.lastrowid)

        # Preserve every submitted item as a separate transaction_items row
        for line in resolved_lines:
            conn.execute(
                """
                INSERT INTO transaction_items (
                    transaction_id, product_id, product_name, unit,
                    quantity, unit_price, cost_price, line_total
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tx_id,
                    line["product_id"],
                    line["product_name"],
                    line["unit"],
                    float(line["quantity"]),
                    float(line["unit_price"]),
                    float(line["cost_price"]),
                    float(line["line_total"]),
                ),
            )

        # Update customer balance and udhaar_ledger together when udhaar is added
        if udhaar_amount > Decimal("0.00") and customer_id is not None:
            new_balance = to_money(current_udhaar + udhaar_amount)
            conn.execute(
                "UPDATE customers SET total_udhaar = ?, updated_at = ? WHERE id = ?",
                (float(new_balance), now, customer_id),
            )
            conn.execute(
                """
                INSERT INTO udhaar_ledger (
                    customer_id, transaction_id, entry_type, amount,
                    balance_after, payment_mode, note, created_at
                ) VALUES (?, ?, 'UDHAAR_ADDED', ?, ?, ?, ?, ?)
                """,
                (
                    customer_id,
                    tx_id,
                    float(udhaar_amount),
                    float(new_balance),
                    request.payment_mode,
                    request.notes or "Sale on credit",
                    now,
                ),
            )

        committed = _fetch_transaction_out(conn, tx_id, idempotent_replay=False)
        if committed is None:
            raise LedgerError(f"Committed transaction {tx_id} could not be loaded.")
        return committed


def _check_udhaar_payment_idempotency(
    conn: sqlite3.Connection,
    request: UdhaarPaymentCommitRequest,
) -> TransactionOut | None:
    """Verify client_request_id across expenses and transactions for UDHAAR_PAYMENT."""
    exp_row = conn.execute(
        "SELECT id FROM expenses WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if exp_row is not None:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by an expense."
        )

    tx_row = conn.execute(
        "SELECT id, type FROM transactions WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if tx_row is None:
        return None

    if tx_row["type"] != "UDHAAR_PAYMENT":
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by a {tx_row['type']} transaction."
        )

    existing = _fetch_transaction_out(conn, int(tx_row["id"]), idempotent_replay=True)
    if existing is None:
        raise LedgerError(f"Committed transaction {tx_row['id']} could not be loaded.")

    repay_amount = to_money(request.amount)
    existing_cust = (existing.customer_name or "").strip().lower()
    incoming_cust = request.customer_name.strip().lower()

    payload_matches = (
        existing.payment_mode == request.payment_mode
        and existing_cust == incoming_cust
        and existing.total_amount == repay_amount
        and existing.paid_amount == repay_amount
        and existing.udhaar_amount == Decimal("0.00")
        and existing.raw_voice_text == request.raw_voice_text
        and existing.notes == request.note
    )

    if not payload_matches:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' was already committed with a different payload."
        )

    return existing


def commit_udhaar_payment(
    request: UdhaarPaymentCommitRequest,
    db_path: Path | None = None,
) -> TransactionOut:
    """Validate and atomically record a customer Udhaar repayment (CASH or UPI)."""
    if request.payment_mode not in ("CASH", "UPI"):
        raise LedgerValidationError(
            f"Unsupported repayment payment mode: {request.payment_mode}. Use CASH or UPI."
        )

    repay_amount = to_money(request.amount)
    if repay_amount <= Decimal("0.00"):
        raise LedgerValidationError("Repayment amount must be greater than 0.")

    with db_transaction(db_path) as conn:
        now = current_timestamp()

        replay = _check_udhaar_payment_idempotency(conn, request)
        if replay is not None:
            return replay

        cust_row = conn.execute(
            "SELECT id, name, total_udhaar FROM customers WHERE name = ? COLLATE NOCASE",
            (request.customer_name.strip(),),
        ).fetchone()
        if cust_row is None:
            raise LedgerNotFoundError(
                f"Customer '{request.customer_name}' does not exist."
            )

        customer_id = int(cust_row["id"])
        current_balance = to_money(cust_row["total_udhaar"])
        if current_balance <= Decimal("0.00"):
            raise LedgerValidationError(
                f"Customer '{cust_row['name']}' has no pending Udhaar balance."
            )

        if repay_amount > current_balance:
            raise LedgerValidationError(
                f"Repayment amount (₹{repay_amount}) exceeds pending Udhaar balance "
                f"(₹{current_balance}) for '{cust_row['name']}'."
            )

        new_balance = to_money(current_balance - repay_amount)

        cur = conn.execute(
            """
            UPDATE customers
            SET total_udhaar = ROUND(total_udhaar - ?, 2), updated_at = ?
            WHERE id = ? AND ROUND(total_udhaar, 2) >= ?
            """,
            (float(repay_amount), now, customer_id, float(repay_amount)),
        )
        if cur.rowcount != 1:
            raise LedgerValidationError(
                f"Unable to apply repayment against '{cust_row['name']}' current balance."
            )

        tx_cur = conn.execute(
            """
            INSERT INTO transactions (
                client_request_id, type, customer_id, total_amount, paid_amount,
                udhaar_amount, payment_mode, estimated_profit, raw_voice_text, notes, created_at
            ) VALUES (?, 'UDHAAR_PAYMENT', ?, ?, ?, 0, ?, 0, ?, ?, ?)
            """,
            (
                request.client_request_id,
                customer_id,
                float(repay_amount),
                float(repay_amount),
                request.payment_mode,
                request.raw_voice_text,
                request.note,
                now,
            ),
        )
        tx_id = int(tx_cur.lastrowid)

        conn.execute(
            """
            INSERT INTO udhaar_ledger (
                customer_id, transaction_id, entry_type, amount,
                balance_after, payment_mode, note, created_at
            ) VALUES (?, ?, 'REPAYMENT', ?, ?, ?, ?, ?)
            """,
            (
                customer_id,
                tx_id,
                float(repay_amount),
                float(new_balance),
                request.payment_mode,
                request.note or "Udhaar repayment",
                now,
            ),
        )

        committed = _fetch_transaction_out(conn, tx_id, idempotent_replay=False)
        if committed is None:
            raise LedgerError(f"Committed transaction {tx_id} could not be loaded.")
        return committed


def _check_restock_idempotency(
    conn: sqlite3.Connection,
    request: RestockCommitRequest,
) -> TransactionOut | None:
    """Verify client_request_id across expenses and transactions for RESTOCK."""
    exp_row = conn.execute(
        "SELECT id FROM expenses WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if exp_row is not None:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by an expense."
        )

    tx_row = conn.execute(
        "SELECT id, type FROM transactions WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if tx_row is None:
        return None

    if tx_row["type"] != "RESTOCK":
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by a {tx_row['type']} transaction."
        )

    existing = _fetch_transaction_out(conn, int(tx_row["id"]), idempotent_replay=True)
    if existing is None:
        raise LedgerError(f"Committed transaction {tx_row['id']} could not be loaded.")

    payload_matches = (
        existing.payment_mode == request.payment_mode
        and existing.raw_voice_text == request.raw_voice_text
        and existing.notes == request.note
        and len(existing.items) == len(request.items)
        and all(
            ex_item.product_id == int(req_item.product_id)
            and ex_item.quantity == to_qty(req_item.quantity)
            and (req_item.cost_price is None or ex_item.cost_price == to_money(req_item.cost_price))
            for ex_item, req_item in zip(existing.items, request.items)
        )
    )

    if not payload_matches:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' was already committed with a different payload."
        )

    return existing


def commit_restock(
    request: RestockCommitRequest,
    db_path: Path | None = None,
) -> TransactionOut:
    """Validate and atomically record inventory restocking (CASH or UPI)."""
    if request.payment_mode not in ("CASH", "UPI"):
        raise LedgerValidationError(
            f"Unsupported restock payment mode: {request.payment_mode}. Use CASH or UPI."
        )

    if not request.items:
        raise LedgerValidationError("Restock must contain at least one item.")

    with db_transaction(db_path) as conn:
        now = current_timestamp()

        replay = _check_restock_idempotency(conn, request)
        if replay is not None:
            return replay

        product_cache: dict[int, sqlite3.Row] = {}
        aggregated_qty: dict[int, Decimal] = {}
        updated_cost_prices: dict[int, Decimal] = {}
        resolved_lines: list[dict[str, Any]] = []

        for item in request.items:
            pid = int(item.product_id)
            if pid not in product_cache:
                row = conn.execute(
                    """
                    SELECT id, name, unit, cost_price, selling_price, stock_qty
                    FROM products
                    WHERE id = ?
                    """,
                    (pid,),
                ).fetchone()
                if row is None:
                    raise LedgerNotFoundError(f"Product ID {pid} does not exist.")
                product_cache[pid] = row

            prod = product_cache[pid]
            qty = to_qty(item.quantity)
            if qty <= Decimal("0.000"):
                raise LedgerValidationError(
                    f"Quantity for '{prod['name']}' must be greater than 0."
                )

            if item.cost_price is not None:
                effective_cost = to_money(item.cost_price)
                updated_cost_prices[pid] = effective_cost
            else:
                effective_cost = updated_cost_prices.get(pid, to_money(prod["cost_price"]))

            line_total = to_money(qty * effective_cost)
            aggregated_qty[pid] = to_qty(aggregated_qty.get(pid, Decimal("0.000")) + qty)

            resolved_lines.append(
                {
                    "product_id": pid,
                    "product_name": str(prod["name"]),
                    "unit": str(prod["unit"]),
                    "quantity": qty,
                    "effective_cost": effective_cost,
                    "line_total": line_total,
                }
            )

        total_amount = to_money(
            sum((line["line_total"] for line in resolved_lines), Decimal("0.00"))
        )

        # Atomically increase stock (rounded to 3 decimals) and update cost_price if supplied
        for pid, add_qty in aggregated_qty.items():
            if pid in updated_cost_prices:
                cur = conn.execute(
                    """
                    UPDATE products
                    SET stock_qty = ROUND(stock_qty + ?, 3), cost_price = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (float(add_qty), float(updated_cost_prices[pid]), now, pid),
                )
            else:
                cur = conn.execute(
                    """
                    UPDATE products
                    SET stock_qty = ROUND(stock_qty + ?, 3), updated_at = ?
                    WHERE id = ?
                    """,
                    (float(add_qty), now, pid),
                )
            if cur.rowcount != 1:
                raise LedgerError(f"Failed to update stock for product ID {pid}.")

        tx_cur = conn.execute(
            """
            INSERT INTO transactions (
                client_request_id, type, customer_id, total_amount, paid_amount,
                udhaar_amount, payment_mode, estimated_profit, raw_voice_text, notes, created_at
            ) VALUES (?, 'RESTOCK', NULL, ?, ?, 0, ?, 0, ?, ?, ?)
            """,
            (
                request.client_request_id,
                float(total_amount),
                float(total_amount),
                request.payment_mode,
                request.raw_voice_text,
                request.note,
                now,
            ),
        )
        tx_id = int(tx_cur.lastrowid)

        for line in resolved_lines:
            conn.execute(
                """
                INSERT INTO transaction_items (
                    transaction_id, product_id, product_name, unit,
                    quantity, unit_price, cost_price, line_total
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tx_id,
                    line["product_id"],
                    line["product_name"],
                    line["unit"],
                    float(line["quantity"]),
                    float(line["effective_cost"]),
                    float(line["effective_cost"]),
                    float(line["line_total"]),
                ),
            )

        committed = _fetch_transaction_out(conn, tx_id, idempotent_replay=False)
        if committed is None:
            raise LedgerError(f"Committed transaction {tx_id} could not be loaded.")
        return committed


def _row_to_expense_out(row: sqlite3.Row, idempotent_replay: bool = False) -> ExpenseOut:
    """Convert a SQLite expenses row into an ExpenseOut model."""
    return ExpenseOut(
        id=int(row["id"]),
        client_request_id=row["client_request_id"],
        title=str(row["title"]),
        category=str(row["category"]),
        amount=to_money(row["amount"]),
        payment_mode=row["payment_mode"],
        raw_voice_text=str(row["raw_voice_text"] or ""),
        created_at=str(row["created_at"]),
        idempotent_replay=idempotent_replay,
    )


def _check_expense_idempotency(
    conn: sqlite3.Connection,
    request: ExpenseCreateRequest,
    title: str,
    category: str,
    amount: Decimal,
) -> ExpenseOut | None:
    """Verify client_request_id across transactions and expenses for EXPENSE."""
    tx_row = conn.execute(
        "SELECT id, type FROM transactions WHERE client_request_id = ?",
        (request.client_request_id,),
    ).fetchone()
    if tx_row is not None:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' is already used by a {tx_row['type']} transaction."
        )

    exp_row = conn.execute(
        """
        SELECT id, client_request_id, title, category, amount, payment_mode, raw_voice_text, created_at
        FROM expenses
        WHERE client_request_id = ?
        """,
        (request.client_request_id,),
    ).fetchone()
    if exp_row is None:
        return None

    existing = _row_to_expense_out(exp_row, idempotent_replay=True)
    payload_matches = (
        existing.title == title
        and existing.category == category
        and existing.amount == amount
        and existing.payment_mode == request.payment_mode
        and existing.raw_voice_text == request.raw_voice_text
    )
    if not payload_matches:
        raise LedgerConflictError(
            f"client_request_id '{request.client_request_id}' was already committed with a different payload."
        )
    return existing


def record_expense(
    request: ExpenseCreateRequest,
    db_path: Path | None = None,
) -> ExpenseOut:
    """Validate and atomically record a daily shop operating expense (CASH or UPI)."""
    if request.payment_mode not in ("CASH", "UPI"):
        raise LedgerValidationError(
            f"Unsupported expense payment mode: {request.payment_mode}. Use CASH or UPI."
        )

    title = request.title.strip()
    if not title:
        raise LedgerValidationError("Expense title cannot be empty.")

    category = request.category.strip() or "Shop Operations"
    amount = to_money(request.amount)
    if amount <= Decimal("0.00"):
        raise LedgerValidationError("Expense amount must be greater than 0.")

    with db_transaction(db_path) as conn:
        now = current_timestamp()

        replay = _check_expense_idempotency(conn, request, title, category, amount)
        if replay is not None:
            return replay

        cur = conn.execute(
            """
            INSERT INTO expenses (
                client_request_id, title, category, amount, payment_mode, raw_voice_text, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                request.client_request_id,
                title,
                category,
                float(amount),
                request.payment_mode,
                request.raw_voice_text,
                now,
            ),
        )
        exp_id = int(cur.lastrowid)
        row = conn.execute(
            """
            SELECT id, client_request_id, title, category, amount, payment_mode, raw_voice_text, created_at
            FROM expenses
            WHERE id = ?
            """,
            (exp_id,),
        ).fetchone()
        if row is None:
            raise LedgerError(f"Committed expense {exp_id} could not be loaded.")
        return _row_to_expense_out(row, idempotent_replay=False)


def list_expenses(
    limit: int = 50,
    db_path: Path | None = None,
) -> list[ExpenseOut]:
    """List recent daily shop expenses ordered newest-first."""
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT id, client_request_id, title, category, amount, payment_mode, raw_voice_text, created_at
            FROM expenses
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (max(1, int(limit)),),
        ).fetchall()
        return [_row_to_expense_out(r, idempotent_replay=False) for r in rows]
    finally:
        conn.close()
