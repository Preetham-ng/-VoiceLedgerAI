"""Atomic sales and payment processing service for VoiceLedger AI."""

from __future__ import annotations

from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
import re
import sqlite3
from typing import Any
import uuid

from app.database import current_timestamp, db_transaction, get_connection
from app.models import (
    BestSellerOut,
    CommitItemInput,
    CustomerCreate,
    CustomerHistoryOut,
    CustomerOut,
    DailyMetricOut,
    DashboardSummaryOut,
    ExpenseCreateRequest,
    ExpenseOut,
    GrowthActionOut,
    GrowthInsightsOut,
    LowStockAlertOut,
    PendingDueCustomerOut,
    ProductCreate,
    ProductOut,
    ProductStockAdd,
    ProductUpdate,
    RestockCommitRequest,
    SaleCommitRequest,
    TransactionItemOut,
    TransactionOut,
    UdhaarLedgerEntryOut,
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
    offset: int = 0,
) -> list[ExpenseOut]:
    """List recent daily shop expenses ordered newest-first."""
    safe_limit = max(1, min(500, int(limit)))
    safe_offset = max(0, int(offset))
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT id, client_request_id, title, category, amount, payment_mode, raw_voice_text, created_at
            FROM expenses
            ORDER BY created_at DESC, id DESC
            LIMIT ? OFFSET ?
            """,
            (safe_limit, safe_offset),
        ).fetchall()
        return [_row_to_expense_out(r, idempotent_replay=False) for r in rows]
    finally:
        conn.close()


def _row_to_product_out(row: sqlite3.Row) -> ProductOut:
    """Convert a SQLite products row into a ProductOut model."""
    cost = to_money(row["cost_price"])
    sell = to_money(row["selling_price"])
    stock = to_qty(row["stock_qty"])
    threshold = to_qty(row["low_stock_threshold"])
    return ProductOut(
        id=int(row["id"]),
        name=str(row["name"]),
        aliases=str(row["aliases"] or ""),
        category=str(row["category"] or "Groceries"),
        unit=str(row["unit"] or "pcs"),
        cost_price=cost,
        selling_price=sell,
        stock_qty=stock,
        low_stock_threshold=threshold,
        is_low_stock=(stock <= threshold),
        margin_per_unit=to_money(sell - cost),
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]),
    )


def list_products(db_path: Path | None = None) -> list[ProductOut]:
    """List all catalog products from SQLite sorted alphabetically."""
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT id, name, aliases, category, unit, cost_price, selling_price,
                   stock_qty, low_stock_threshold, created_at, updated_at
            FROM products
            ORDER BY name COLLATE NOCASE ASC, id ASC
            """
        ).fetchall()
        return [_row_to_product_out(r) for r in rows]
    finally:
        conn.close()


def create_product(
    request: ProductCreate,
    db_path: Path | None = None,
) -> ProductOut:
    """Create a new catalog product in SQLite."""
    name = request.name.strip()
    if not name:
        raise LedgerValidationError("Product name cannot be empty.")

    aliases = request.aliases.strip()
    category = request.category.strip() or "Groceries"
    unit = request.unit.strip() or "pcs"
    cost_price = to_money(request.cost_price)
    selling_price = to_money(request.selling_price)
    stock_qty = to_qty(request.stock_qty)
    low_stock_threshold = to_qty(request.low_stock_threshold)

    with db_transaction(db_path) as conn:
        dup = conn.execute(
            "SELECT id FROM products WHERE name = ? COLLATE NOCASE",
            (name,),
        ).fetchone()
        if dup is not None:
            raise LedgerConflictError(f"Product '{name}' already exists.")

        now = current_timestamp()
        try:
            cur = conn.execute(
                """
                INSERT INTO products (
                    name, aliases, category, unit, cost_price, selling_price,
                    stock_qty, low_stock_threshold, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    name,
                    aliases,
                    category,
                    unit,
                    float(cost_price),
                    float(selling_price),
                    float(stock_qty),
                    float(low_stock_threshold),
                    now,
                    now,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise LedgerConflictError(f"Product '{name}' already exists.") from exc

        prod_id = int(cur.lastrowid)
        row = conn.execute(
            """
            SELECT id, name, aliases, category, unit, cost_price, selling_price,
                   stock_qty, low_stock_threshold, created_at, updated_at
            FROM products
            WHERE id = ?
            """,
            (prod_id,),
        ).fetchone()
        if row is None:
            raise LedgerError(f"Created product {prod_id} could not be loaded.")
        return _row_to_product_out(row)


def update_product(
    product_id: int,
    patch: ProductUpdate,
    db_path: Path | None = None,
) -> ProductOut:
    """Update catalog attributes, pricing, or low-stock threshold for a product."""
    if product_id <= 0:
        raise LedgerValidationError("Invalid product ID.")

    with db_transaction(db_path) as conn:
        existing = conn.execute(
            """
            SELECT id, name, aliases, category, unit, cost_price, selling_price,
                   stock_qty, low_stock_threshold, created_at, updated_at
            FROM products
            WHERE id = ?
            """,
            (product_id,),
        ).fetchone()
        if existing is None:
            raise LedgerNotFoundError(f"Product ID {product_id} does not exist.")

        assignments: list[str] = []
        params: list[Any] = []

        if patch.name is not None:
            new_name = patch.name.strip()
            if not new_name:
                raise LedgerValidationError("Product name cannot be empty.")
            dup = conn.execute(
                "SELECT id FROM products WHERE name = ? COLLATE NOCASE AND id != ?",
                (new_name, product_id),
            ).fetchone()
            if dup is not None:
                raise LedgerConflictError(f"Product '{new_name}' already exists.")
            assignments.append("name = ?")
            params.append(new_name)

        if patch.aliases is not None:
            assignments.append("aliases = ?")
            params.append(patch.aliases.strip())

        if patch.category is not None:
            cat = patch.category.strip()
            if not cat:
                raise LedgerValidationError("Product category cannot be empty.")
            assignments.append("category = ?")
            params.append(cat)

        if patch.unit is not None:
            unit_val = patch.unit.strip()
            if not unit_val:
                raise LedgerValidationError("Product unit cannot be empty.")
            assignments.append("unit = ?")
            params.append(unit_val)

        if patch.cost_price is not None:
            assignments.append("cost_price = ?")
            params.append(float(to_money(patch.cost_price)))

        if patch.selling_price is not None:
            assignments.append("selling_price = ?")
            params.append(float(to_money(patch.selling_price)))

        if patch.low_stock_threshold is not None:
            assignments.append("low_stock_threshold = ?")
            params.append(float(to_qty(patch.low_stock_threshold)))

        if not assignments:
            return _row_to_product_out(existing)

        now = current_timestamp()
        assignments.append("updated_at = ?")
        params.append(now)
        params.append(product_id)

        try:
            conn.execute(
                f"UPDATE products SET {', '.join(assignments)} WHERE id = ?",
                tuple(params),
            )
        except sqlite3.IntegrityError as exc:
            raise LedgerConflictError("Product update violates uniqueness constraint.") from exc

        updated = conn.execute(
            """
            SELECT id, name, aliases, category, unit, cost_price, selling_price,
                   stock_qty, low_stock_threshold, created_at, updated_at
            FROM products
            WHERE id = ?
            """,
            (product_id,),
        ).fetchone()
        if updated is None:
            raise LedgerNotFoundError(f"Product ID {product_id} does not exist.")
        return _row_to_product_out(updated)


def add_product_stock(
    product_id: int,
    input_data: ProductStockAdd,
    db_path: Path | None = None,
) -> ProductOut:
    """Atomically add stock for a single product via commit_restock and return updated product."""
    if product_id <= 0:
        raise LedgerValidationError("Invalid product ID.")

    request_id = (
        input_data.client_request_id.strip()
        if input_data.client_request_id
        else f"stock-{uuid.uuid4().hex[:12]}"
    )
    commit_restock(
        RestockCommitRequest(
            client_request_id=request_id,
            items=[
                CommitItemInput(
                    product_id=product_id,
                    quantity=input_data.quantity,
                    cost_price=input_data.cost_price,
                )
            ],
            payment_mode="CASH",
            raw_voice_text="",
            note=input_data.note.strip() or "Manual stock addition",
        ),
        db_path=db_path,
    )
    conn = get_connection(db_path)
    try:
        row = conn.execute(
            """
            SELECT id, name, aliases, category, unit, cost_price, selling_price,
                   stock_qty, low_stock_threshold, created_at, updated_at
            FROM products
            WHERE id = ?
            """,
            (product_id,),
        ).fetchone()
        if row is None:
            raise LedgerNotFoundError(f"Product ID {product_id} does not exist.")
        return _row_to_product_out(row)
    finally:
        conn.close()


def _row_to_customer_out(row: sqlite3.Row) -> CustomerOut:
    """Convert a SQLite customers row into a CustomerOut model."""
    return CustomerOut(
        id=int(row["id"]),
        name=str(row["name"]),
        phone=str(row["phone"] or ""),
        total_udhaar=to_money(row["total_udhaar"]),
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]),
    )


def list_customers(db_path: Path | None = None) -> list[CustomerOut]:
    """List all customers ordered by highest pending Udhaar, then name."""
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT id, name, phone, total_udhaar, created_at, updated_at
            FROM customers
            ORDER BY total_udhaar DESC, name COLLATE NOCASE ASC, id ASC
            """
        ).fetchall()
        return [_row_to_customer_out(r) for r in rows]
    finally:
        conn.close()


def create_customer(
    request: CustomerCreate,
    db_path: Path | None = None,
) -> CustomerOut:
    """Create a new customer record in SQLite."""
    name = request.name.strip()
    if not name:
        raise LedgerValidationError("Customer name cannot be empty.")
    phone = request.phone.strip()

    with db_transaction(db_path) as conn:
        dup = conn.execute(
            "SELECT id FROM customers WHERE name = ? COLLATE NOCASE",
            (name,),
        ).fetchone()
        if dup is not None:
            raise LedgerConflictError(f"Customer '{name}' already exists.")

        now = current_timestamp()
        try:
            cur = conn.execute(
                """
                INSERT INTO customers (name, phone, total_udhaar, created_at, updated_at)
                VALUES (?, ?, 0, ?, ?)
                """,
                (name, phone, now, now),
            )
        except sqlite3.IntegrityError as exc:
            raise LedgerConflictError(f"Customer '{name}' already exists.") from exc

        cust_id = int(cur.lastrowid)
        row = conn.execute(
            """
            SELECT id, name, phone, total_udhaar, created_at, updated_at
            FROM customers
            WHERE id = ?
            """,
            (cust_id,),
        ).fetchone()
        if row is None:
            raise LedgerError(f"Created customer {cust_id} could not be loaded.")
        return _row_to_customer_out(row)


def _row_to_udhaar_entry_out(row: sqlite3.Row) -> UdhaarLedgerEntryOut:
    """Convert a joined udhaar_ledger SQLite row into UdhaarLedgerEntryOut."""
    return UdhaarLedgerEntryOut(
        id=int(row["id"]),
        customer_id=int(row["customer_id"]),
        customer_name=str(row["customer_name"]) if "customer_name" in row.keys() else None,
        transaction_id=int(row["transaction_id"]) if row["transaction_id"] is not None else None,
        entry_type=row["entry_type"],
        amount=to_money(row["amount"]),
        balance_after=to_money(row["balance_after"]),
        payment_mode=str(row["payment_mode"]),
        note=str(row["note"] or ""),
        created_at=str(row["created_at"]),
    )


def get_customer_history(
    customer_id: int,
    db_path: Path | None = None,
) -> CustomerHistoryOut:
    """Fetch a customer's profile, Udhaar ledger entries, and transactions."""
    if customer_id <= 0:
        raise LedgerValidationError("Invalid customer ID.")

    conn = get_connection(db_path)
    try:
        cust_row = conn.execute(
            """
            SELECT id, name, phone, total_udhaar, created_at, updated_at
            FROM customers
            WHERE id = ?
            """,
            (customer_id,),
        ).fetchone()
        if cust_row is None:
            raise LedgerNotFoundError(f"Customer ID {customer_id} does not exist.")

        customer = _row_to_customer_out(cust_row)

        ledger_rows = conn.execute(
            """
            SELECT
                u.id,
                u.customer_id,
                c.name AS customer_name,
                u.transaction_id,
                u.entry_type,
                u.amount,
                u.balance_after,
                u.payment_mode,
                u.note,
                u.created_at
            FROM udhaar_ledger u
            JOIN customers c ON c.id = u.customer_id
            WHERE u.customer_id = ?
            ORDER BY u.created_at DESC, u.id DESC
            """,
            (customer_id,),
        ).fetchall()
        ledger_entries = [_row_to_udhaar_entry_out(r) for r in ledger_rows]

        tx_id_rows = conn.execute(
            """
            SELECT id
            FROM transactions
            WHERE customer_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (customer_id,),
        ).fetchall()
        transactions: list[TransactionOut] = []
        for r in tx_id_rows:
            tx_out = _fetch_transaction_out(conn, int(r["id"]), idempotent_replay=False)
            if tx_out is not None:
                transactions.append(tx_out)

        return CustomerHistoryOut(
            customer=customer,
            ledger_entries=ledger_entries,
            transactions=transactions,
        )
    finally:
        conn.close()


def list_udhaar_ledger(
    limit: int = 100,
    offset: int = 0,
    db_path: Path | None = None,
) -> list[UdhaarLedgerEntryOut]:
    """List recent Udhaar ledger entries across all customers ordered newest-first."""
    safe_limit = max(1, min(500, int(limit)))
    safe_offset = max(0, int(offset))
    conn = get_connection(db_path)
    try:
        rows = conn.execute(
            """
            SELECT
                u.id,
                u.customer_id,
                c.name AS customer_name,
                u.transaction_id,
                u.entry_type,
                u.amount,
                u.balance_after,
                u.payment_mode,
                u.note,
                u.created_at
            FROM udhaar_ledger u
            JOIN customers c ON c.id = u.customer_id
            ORDER BY u.created_at DESC, u.id DESC
            LIMIT ? OFFSET ?
            """,
            (safe_limit, safe_offset),
        ).fetchall()
        return [_row_to_udhaar_entry_out(r) for r in rows]
    finally:
        conn.close()


def list_transactions(
    limit: int = 50,
    offset: int = 0,
    tx_type: str | None = None,
    db_path: Path | None = None,
) -> list[TransactionOut]:
    """List committed transactions ordered newest-first with optional type filter and pagination."""
    safe_limit = max(1, min(500, int(limit)))
    safe_offset = max(0, int(offset))

    normalized_type: str | None = None
    if tx_type is not None and tx_type.strip():
        normalized_type = tx_type.strip().upper()
        if normalized_type not in ("SALE", "UDHAAR_PAYMENT", "RESTOCK"):
            raise LedgerValidationError(
                f"Invalid transaction type '{tx_type}'. Use SALE, UDHAAR_PAYMENT, or RESTOCK."
            )

    conn = get_connection(db_path)
    try:
        if normalized_type is not None:
            tx_rows = conn.execute(
                """
                SELECT
                    t.id, t.client_request_id, t.type, t.customer_id,
                    c.name AS customer_name, t.total_amount, t.paid_amount,
                    t.udhaar_amount, t.payment_mode, t.estimated_profit,
                    t.raw_voice_text, t.notes, t.created_at
                FROM transactions t
                LEFT JOIN customers c ON c.id = t.customer_id
                WHERE t.type = ?
                ORDER BY t.created_at DESC, t.id DESC
                LIMIT ? OFFSET ?
                """,
                (normalized_type, safe_limit, safe_offset),
            ).fetchall()
        else:
            tx_rows = conn.execute(
                """
                SELECT
                    t.id, t.client_request_id, t.type, t.customer_id,
                    c.name AS customer_name, t.total_amount, t.paid_amount,
                    t.udhaar_amount, t.payment_mode, t.estimated_profit,
                    t.raw_voice_text, t.notes, t.created_at
                FROM transactions t
                LEFT JOIN customers c ON c.id = t.customer_id
                ORDER BY t.created_at DESC, t.id DESC
                LIMIT ? OFFSET ?
                """,
                (safe_limit, safe_offset),
            ).fetchall()

        if not tx_rows:
            return []

        tx_ids = [int(r["id"]) for r in tx_rows]
        placeholders = ", ".join("?" for _ in tx_ids)
        item_rows = conn.execute(
            f"""
            SELECT
                id, transaction_id, product_id, product_name, unit,
                quantity, unit_price, cost_price, line_total
            FROM transaction_items
            WHERE transaction_id IN ({placeholders})
            ORDER BY id ASC
            """,
            tuple(tx_ids),
        ).fetchall()

        items_by_tx: dict[int, list[TransactionItemOut]] = {tid: [] for tid in tx_ids}
        for item_row in item_rows:
            tid = int(item_row["transaction_id"])
            items_by_tx[tid].append(
                TransactionItemOut(
                    id=int(item_row["id"]),
                    product_id=int(item_row["product_id"]),
                    product_name=str(item_row["product_name"]),
                    unit=str(item_row["unit"]),
                    quantity=to_qty(item_row["quantity"]),
                    unit_price=to_money(item_row["unit_price"]),
                    cost_price=to_money(item_row["cost_price"]),
                    line_total=to_money(item_row["line_total"]),
                )
            )

        return [
            TransactionOut(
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
                items=items_by_tx.get(int(tx_row["id"]), []),
                idempotent_replay=False,
            )
            for tx_row in tx_rows
        ]
    finally:
        conn.close()


def get_dashboard_summary(
    days: int = 7,
    db_path: Path | None = None,
) -> DashboardSummaryOut:
    """Compute live sales, profit, expense, payment mix, and stock summaries from SQLite."""
    safe_days = max(1, min(365, int(days)))
    now = datetime.now()
    today_str = now.strftime("%Y-%m-%d")
    cutoff_str = (now - timedelta(days=safe_days - 1)).strftime("%Y-%m-%d")

    today_sales = Decimal("0.00")
    today_gross_profit = Decimal("0.00")
    today_expenses = Decimal("0.00")
    period_sales = Decimal("0.00")
    period_gross_profit = Decimal("0.00")
    period_expenses = Decimal("0.00")
    cash_total = Decimal("0.00")
    upi_total = Decimal("0.00")
    udhaar_added_total = Decimal("0.00")
    udhaar_collected_total = Decimal("0.00")

    daily_map: dict[str, dict[str, Decimal]] = {}

    def _day_bucket(date_key: str) -> dict[str, Decimal]:
        if date_key not in daily_map:
            daily_map[date_key] = {
                "sales": Decimal("0.00"),
                "profit": Decimal("0.00"),
                "expenses": Decimal("0.00"),
            }
        return daily_map[date_key]

    conn = get_connection(db_path)
    try:
        tx_rows = conn.execute(
            """
            SELECT type, total_amount, paid_amount, udhaar_amount, payment_mode, estimated_profit, created_at
            FROM transactions
            """
        ).fetchall()

        for tx in tx_rows:
            tx_date = str(tx["created_at"])[:10]
            tx_type = str(tx["type"])
            total_amt = to_money(tx["total_amount"])
            paid_amt = to_money(tx["paid_amount"])
            udhaar_amt = to_money(tx["udhaar_amount"])
            est_profit = to_money(tx["estimated_profit"])
            mode = str(tx["payment_mode"])

            if tx_type == "SALE":
                if tx_date == today_str:
                    today_sales += total_amt
                    today_gross_profit += est_profit
                if tx_date >= cutoff_str:
                    period_sales += total_amt
                    period_gross_profit += est_profit
                    bucket = _day_bucket(tx_date)
                    bucket["sales"] += total_amt
                    bucket["profit"] += est_profit

                    if mode in ("CASH", "PARTIAL"):
                        cash_total += paid_amt
                    elif mode == "UPI":
                        upi_total += paid_amt
                    udhaar_added_total += udhaar_amt
            elif tx_type == "UDHAAR_PAYMENT":
                if tx_date >= cutoff_str:
                    udhaar_collected_total += paid_amt
                    if mode == "CASH":
                        cash_total += paid_amt
                    elif mode == "UPI":
                        upi_total += paid_amt

        exp_rows = conn.execute(
            "SELECT amount, created_at FROM expenses"
        ).fetchall()
        for exp in exp_rows:
            exp_date = str(exp["created_at"])[:10]
            amt = to_money(exp["amount"])
            if exp_date == today_str:
                today_expenses += amt
            if exp_date >= cutoff_str:
                period_expenses += amt
                bucket = _day_bucket(exp_date)
                bucket["expenses"] += amt

        pending_row = conn.execute(
            "SELECT COALESCE(SUM(total_udhaar), 0) AS total_pending FROM customers"
        ).fetchone()
        pending_udhaar_total = to_money(pending_row["total_pending"] if pending_row else 0)

        low_stock_row = conn.execute(
            """
            SELECT COUNT(*) AS low_count
            FROM products
            WHERE ROUND(stock_qty, 3) <= ROUND(low_stock_threshold, 3)
            """
        ).fetchone()
        low_stock_count = int(low_stock_row["low_count"] if low_stock_row else 0)
    finally:
        conn.close()

    daily_trend = [
        DailyMetricOut(
            date=date_key,
            sales_revenue=to_money(vals["sales"]),
            gross_profit=to_money(vals["profit"]),
            expenses=to_money(vals["expenses"]),
            net_profit=to_money(vals["profit"] - vals["expenses"]),
        )
        for date_key, vals in sorted(daily_map.items(), key=lambda kv: kv[0])
    ]

    return DashboardSummaryOut(
        today_sales=to_money(today_sales),
        today_gross_profit=to_money(today_gross_profit),
        today_expenses=to_money(today_expenses),
        today_net_profit=to_money(today_gross_profit - today_expenses),
        period_sales=to_money(period_sales),
        period_gross_profit=to_money(period_gross_profit),
        period_expenses=to_money(period_expenses),
        period_net_profit=to_money(period_gross_profit - period_expenses),
        cash_total=to_money(cash_total),
        upi_total=to_money(upi_total),
        udhaar_added_total=to_money(udhaar_added_total),
        udhaar_collected_total=to_money(udhaar_collected_total),
        pending_udhaar_total=pending_udhaar_total,
        low_stock_count=low_stock_count,
        daily_trend=daily_trend,
    )


def get_growth_insights(db_path: Path | None = None) -> GrowthInsightsOut:
    """Compute actionable kirana shop insights from live SQLite records."""
    summary = get_dashboard_summary(days=7, db_path=db_path)
    conn = get_connection(db_path)
    try:
        sale_item_rows = conn.execute(
            """
            SELECT
                ti.product_id,
                ti.product_name,
                ti.unit,
                ti.quantity,
                ti.unit_price,
                ti.cost_price,
                ti.line_total
            FROM transaction_items ti
            JOIN transactions t ON t.id = ti.transaction_id
            WHERE t.type = 'SALE'
            """
        ).fetchall()

        product_stats: dict[int, dict[str, Any]] = {}
        for row in sale_item_rows:
            pid = int(row["product_id"])
            qty = to_qty(row["quantity"])
            line_total = to_money(row["line_total"])
            unit_price = to_money(row["unit_price"])
            cost_price = to_money(row["cost_price"])
            line_profit = to_money((unit_price - cost_price) * qty)

            if pid not in product_stats:
                product_stats[pid] = {
                    "product_id": pid,
                    "product_name": str(row["product_name"]),
                    "unit": str(row["unit"]),
                    "units_sold": Decimal("0.000"),
                    "revenue": Decimal("0.00"),
                    "gross_profit": Decimal("0.00"),
                }
            product_stats[pid]["units_sold"] += qty
            product_stats[pid]["revenue"] += line_total
            product_stats[pid]["gross_profit"] += line_profit

        sorted_stats = sorted(
            product_stats.values(),
            key=lambda s: (s["revenue"], s["units_sold"]),
            reverse=True,
        )[:5]
        best_sellers = [
            BestSellerOut(
                product_id=s["product_id"],
                product_name=s["product_name"],
                unit=s["unit"],
                units_sold=to_qty(s["units_sold"]),
                revenue=to_money(s["revenue"]),
                gross_profit=to_money(s["gross_profit"]),
            )
            for s in sorted_stats
        ]

        low_rows = conn.execute(
            """
            SELECT id, name, unit, stock_qty, low_stock_threshold
            FROM products
            WHERE ROUND(stock_qty, 3) <= ROUND(low_stock_threshold, 3)
            ORDER BY stock_qty ASC, id ASC
            """
        ).fetchall()
        low_stock_items: list[LowStockAlertOut] = []
        for r in low_rows:
            stock_val = to_qty(r["stock_qty"])
            thresh_val = to_qty(r["low_stock_threshold"])
            suggested = to_qty(max(thresh_val * Decimal("2") - stock_val, Decimal("5.000")))
            low_stock_items.append(
                LowStockAlertOut(
                    product_id=int(r["id"]),
                    product_name=str(r["name"]),
                    unit=str(r["unit"]),
                    stock_qty=stock_val,
                    low_stock_threshold=thresh_val,
                    suggested_reorder_qty=suggested,
                )
            )

        due_rows = conn.execute(
            """
            SELECT id, name, phone, total_udhaar, updated_at
            FROM customers
            WHERE ROUND(total_udhaar, 2) > 0
            ORDER BY total_udhaar DESC, id ASC
            """
        ).fetchall()
        pending_dues = [
            PendingDueCustomerOut(
                customer_id=int(r["id"]),
                customer_name=str(r["name"]),
                phone=str(r["phone"] or ""),
                total_udhaar=to_money(r["total_udhaar"]),
                last_activity=str(r["updated_at"]),
            )
            for r in due_rows
        ]
    finally:
        conn.close()

    actions: list[GrowthActionOut] = []
    if low_stock_items:
        actions.append(
            GrowthActionOut(
                priority="HIGH",
                category="Inventory",
                title=f"Restock {len(low_stock_items)} low-stock item(s)",
                description=f"{', '.join(i.product_name for i in low_stock_items)} are at or below threshold.",
            )
        )

    total_dues = to_money(sum((d.total_udhaar for d in pending_dues), Decimal("0.00")))
    if pending_dues:
        top_due = pending_dues[0]
        actions.append(
            GrowthActionOut(
                priority="MEDIUM",
                category="Udhaar Recovery",
                title=f"Follow up on ₹{top_due.total_udhaar} due from {top_due.customer_name}",
                description=f"Total pending Udhaar across {len(pending_dues)} customers is ₹{total_dues}.",
            )
        )

    if best_sellers:
        top_seller = best_sellers[0]
        actions.append(
            GrowthActionOut(
                priority="INFO",
                category="Top Seller",
                title=f"{top_seller.product_name} leads revenue at ₹{top_seller.revenue}",
                description="Keep high-margin fast movers stocked ahead of peak counter hours.",
            )
        )

    spoken_summary = (
        f"Today's net profit is ₹{summary.today_net_profit}. "
        f"You have {len(low_stock_items)} low-stock items and ₹{total_dues} pending in Udhaar."
    )

    return GrowthInsightsOut(
        best_sellers=best_sellers,
        low_stock_items=low_stock_items,
        pending_dues=pending_dues,
        actions=actions,
        spoken_summary=spoken_summary,
    )


def answer_query(
    raw_text: str,
    db_path: Path | None = None,
) -> str:
    """Answer read-only shop queries in English/Hinglish/Hindi/Kannada using SQLite data."""
    lower = (raw_text or "").lower()
    summary = get_dashboard_summary(days=7, db_path=db_path)
    insights = get_growth_insights(db_path=db_path)

    if re.search(
        r"stock|khatam|khali|low|कम|खत्म|खाली|ಕಡಿಮೆ|ಖಾಲಿ|ದಾಸ್ತಾನು|ಸ್ಟಾಕ್",
        lower,
    ):
        if not insights.low_stock_items:
            return "All products currently have healthy stock levels."
        details = ", ".join(
            f"{i.product_name} ({i.stock_qty} {i.unit} left)"
            for i in insights.low_stock_items
        )
        return f"Low stock items ({len(insights.low_stock_items)}): {details}."

    if re.search(
        r"udhaar|udhar|saala|sala|owes|pending|baaki|baki|kis|उधार|बाकी|किस|ಸಾಲ|ಬಾಕಿ|ಯಾರ",
        lower,
    ):
        if not insights.pending_dues:
            return "Great news! No customers have pending Udhaar right now."
        top_dues = ", ".join(
            f"{d.customer_name} ₹{d.total_udhaar}" for d in insights.pending_dues
        )
        return f"Total pending Udhaar is ₹{summary.pending_udhaar_total}. Top dues: {top_dues}."

    if re.search(r"best|top|ज्यादा|ಹೆಚ್ಚು", lower):
        if not insights.best_sellers:
            return "No sales recorded yet."
        top_items = ", ".join(
            f"{b.product_name} (₹{b.revenue})" for b in insights.best_sellers[:3]
        )
        return f"Top selling products: {top_items}."

    return (
        f"Today's sales: ₹{summary.today_sales}, gross profit: ₹{summary.today_gross_profit}, "
        f"expenses: ₹{summary.today_expenses}, net profit: ₹{summary.today_net_profit}. "
        f"Pending Udhaar: ₹{summary.pending_udhaar_total}."
    )
