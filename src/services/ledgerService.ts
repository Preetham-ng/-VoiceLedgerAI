import crypto from "node:crypto";
import {
  type BestSellerOut,
  type CommitItemInput,
  type CustomerCreate,
  type CustomerHistoryOut,
  type CustomerOut,
  type DailyMetricOut,
  type DashboardSummaryOut,
  type ExpenseCreateRequest,
  type ExpenseOut,
  type GrowthActionOut,
  type GrowthInsightsOut,
  type LowStockAlertOut,
  type PendingDueCustomerOut,
  type ProductCreate,
  type ProductOut,
  type ProductStockAdd,
  type ProductUpdate,
  type RestockCommitRequest,
  type SaleCommitRequest,
  type TransactionItemOut,
  type TransactionOut,
  type UdhaarPaymentCommitRequest,
  toMoney,
  toQty,
} from "../models.js";
import {
  type ExpenseRow,
  type ProductRow,
  type StoreState,
  currentTimestamp,
  db,
  runInTransaction,
} from "../store.js";

export class LedgerError extends Error {
  statusCode = 400;
}

export class LedgerValidationError extends LedgerError {
  statusCode = 400;
}

export class LedgerNotFoundError extends LedgerError {
  statusCode = 404;
}

export class LedgerConflictError extends LedgerError {
  statusCode = 409;
}

function toProductOut(p: ProductRow): ProductOut {
  return {
    id: p.id,
    name: p.name,
    aliases: p.aliases,
    category: p.category,
    unit: p.unit,
    cost_price: toMoney(p.cost_price),
    selling_price: toMoney(p.selling_price),
    stock_qty: toQty(p.stock_qty),
    low_stock_threshold: toQty(p.low_stock_threshold),
    is_low_stock: toQty(p.stock_qty) <= toQty(p.low_stock_threshold),
    margin_per_unit: toMoney(p.selling_price - p.cost_price),
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

function fetchTransactionOut(
  state: StoreState,
  transactionId: number,
  idempotentReplay = false
): TransactionOut | null {
  const txRow = state.transactions.find((t) => t.id === transactionId);
  if (!txRow) return null;

  const cust =
    txRow.customer_id !== null
      ? state.customers.find((c) => c.id === txRow.customer_id) ?? null
      : null;

  const items: TransactionItemOut[] = state.transaction_items
    .filter((it) => it.transaction_id === transactionId)
    .sort((a, b) => a.id - b.id)
    .map((r) => ({
      id: r.id,
      product_id: r.product_id,
      product_name: r.product_name,
      unit: r.unit,
      quantity: toQty(r.quantity),
      unit_price: toMoney(r.unit_price),
      cost_price: toMoney(r.cost_price),
      line_total: toMoney(r.line_total),
    }));

  return {
    id: txRow.id,
    client_request_id: txRow.client_request_id,
    type: txRow.type,
    customer_id: txRow.customer_id,
    customer_name: cust ? cust.name : null,
    total_amount: toMoney(txRow.total_amount),
    paid_amount: toMoney(txRow.paid_amount),
    udhaar_amount: toMoney(txRow.udhaar_amount),
    payment_mode: txRow.payment_mode,
    estimated_profit: toMoney(txRow.estimated_profit),
    raw_voice_text: txRow.raw_voice_text || "",
    notes: txRow.notes || "",
    created_at: txRow.created_at,
    items,
    idempotent_replay: idempotentReplay,
  };
}

export function getTransactionById(transactionId: number): TransactionOut | null {
  return fetchTransactionOut(db, transactionId, false);
}

export function listTransactions(limit = 50): TransactionOut[] {
  const sorted = [...db.transactions].sort((a, b) => {
    if (a.created_at !== b.created_at) return b.created_at.localeCompare(a.created_at);
    return b.id - a.id;
  });
  return sorted
    .slice(0, Math.max(1, limit))
    .map((tx) => fetchTransactionOut(db, tx.id, false))
    .filter((tx): tx is TransactionOut => tx !== null);
}

function loadAndValidateSaleItems(
  state: StoreState,
  items: CommitItemInput[]
): {
  resolvedLines: Array<{
    product_id: number;
    product_name: string;
    unit: string;
    quantity: number;
    unit_price: number;
    cost_price: number;
    line_total: number;
    line_profit: number;
  }>;
  aggregatedQty: Map<number, number>;
  productCache: Map<number, ProductRow>;
} {
  if (!items.length) {
    throw new LedgerValidationError("Sale must contain at least one item.");
  }

  const productCache = new Map<number, ProductRow>();
  const aggregatedQty = new Map<number, number>();
  const resolvedLines: Array<{
    product_id: number;
    product_name: string;
    unit: string;
    quantity: number;
    unit_price: number;
    cost_price: number;
    line_total: number;
    line_profit: number;
  }> = [];

  for (const item of items) {
    const pid = item.product_id;
    let prod = productCache.get(pid);
    if (!prod) {
      prod = state.products.find((p) => p.id === pid);
      if (!prod) {
        throw new LedgerNotFoundError(`Product ID ${pid} does not exist.`);
      }
      productCache.set(pid, prod);
    }

    const dbSellingPrice = toMoney(prod.selling_price);
    const dbCostPrice = toMoney(prod.cost_price);

    if (dbSellingPrice <= 0) {
      throw new LedgerValidationError(
        `Product '${prod.name}' is missing a valid authoritative selling price.`
      );
    }

    if (item.unit_price !== null && item.unit_price !== undefined) {
      const reqPrice = toMoney(item.unit_price);
      if (reqPrice <= 0 || reqPrice !== dbSellingPrice) {
        throw new LedgerValidationError(
          `Unit price for '${prod.name}' must match authoritative selling price (₹${dbSellingPrice}).`
        );
      }
    }

    const qty = toQty(item.quantity);
    if (qty <= 0) {
      throw new LedgerValidationError(`Quantity for '${prod.name}' must be greater than 0.`);
    }

    aggregatedQty.set(pid, toQty((aggregatedQty.get(pid) ?? 0) + qty));

    const lineTotal = toMoney(qty * dbSellingPrice);
    const lineProfit = toMoney((dbSellingPrice - dbCostPrice) * qty);

    resolvedLines.push({
      product_id: pid,
      product_name: prod.name,
      unit: prod.unit,
      quantity: qty,
      unit_price: dbSellingPrice,
      cost_price: dbCostPrice,
      line_total: lineTotal,
      line_profit: lineProfit,
    });
  }

  return { resolvedLines, aggregatedQty, productCache };
}

function computePaymentSplit(
  paymentMode: string,
  totalAmount: number,
  requestedPaidAmount: number | null | undefined
): [number, number] {
  if (paymentMode === "CASH" || paymentMode === "UPI") {
    if (
      requestedPaidAmount !== null &&
      requestedPaidAmount !== undefined &&
      toMoney(requestedPaidAmount) !== totalAmount
    ) {
      throw new LedgerValidationError(
        `${paymentMode} payment amount (₹${toMoney(requestedPaidAmount)}) must equal sale total (₹${totalAmount}).`
      );
    }
    return [totalAmount, 0];
  }

  if (paymentMode === "UDHAAR") {
    if (
      requestedPaidAmount !== null &&
      requestedPaidAmount !== undefined &&
      toMoney(requestedPaidAmount) !== 0
    ) {
      throw new LedgerValidationError("Full UDHAAR sale cannot have a positive paid amount.");
    }
    return [0, totalAmount];
  }

  if (paymentMode === "PARTIAL") {
    if (requestedPaidAmount === null || requestedPaidAmount === undefined) {
      throw new LedgerValidationError("PARTIAL payment requires a positive paid_amount.");
    }
    const paid = toMoney(requestedPaidAmount);
    if (paid <= 0 || paid >= totalAmount) {
      throw new LedgerValidationError(
        `PARTIAL paid_amount (₹${paid}) must be greater than 0 and less than sale total (₹${totalAmount}).`
      );
    }
    const udhaar = toMoney(totalAmount - paid);
    return [paid, udhaar];
  }

  throw new LedgerValidationError(`Unsupported payment mode: ${paymentMode}`);
}

function checkSaleIdempotency(state: StoreState, request: SaleCommitRequest): TransactionOut | null {
  const expRow = state.expenses.find((e) => e.client_request_id === request.client_request_id);
  if (expRow) {
    throw new LedgerConflictError(
      `client_request_id '${request.client_request_id}' is already used by an expense.`
    );
  }

  const txRow = state.transactions.find((t) => t.client_request_id === request.client_request_id);
  if (!txRow) return null;

  if (txRow.type !== "SALE") {
    throw new LedgerConflictError(
      `client_request_id '${request.client_request_id}' is already used by a ${txRow.type} transaction.`
    );
  }

  const existing = fetchTransactionOut(state, txRow.id, true);
  if (!existing) {
    throw new LedgerError(`Committed transaction ${txRow.id} could not be loaded.`);
  }

  const existingCust = (existing.customer_name || "").trim().toLowerCase();
  const incomingCust = (request.customer_name || "").trim().toLowerCase();
  const paidMatches =
    request.paid_amount === null || request.paid_amount === undefined
      ? true
      : existing.paid_amount === toMoney(request.paid_amount);

  const payloadMatches =
    existing.payment_mode === request.payment_mode &&
    existingCust === incomingCust &&
    paidMatches &&
    existing.raw_voice_text === request.raw_voice_text &&
    existing.notes === request.notes &&
    existing.items.length === request.items.length &&
    existing.items.every((exItem, idx) => {
      const reqItem = request.items[idx];
      return (
        exItem.product_id === reqItem.product_id &&
        exItem.quantity === toQty(reqItem.quantity) &&
        (reqItem.unit_price === null ||
          reqItem.unit_price === undefined ||
          exItem.unit_price === toMoney(reqItem.unit_price))
      );
    });

  if (!payloadMatches) {
    throw new LedgerConflictError(
      `client_request_id '${request.client_request_id}' was already committed with a different payload.`
    );
  }

  return existing;
}

function resolveOrCreateCustomer(
  state: StoreState,
  customerName: string | null | undefined,
  now: string
): [number | null, number] {
  if (!customerName) return [null, 0];
  const cleaned = customerName.trim();
  if (!cleaned) return [null, 0];

  const existing = state.customers.find(
    (c) => c.name.toLowerCase() === cleaned.toLowerCase()
  );
  if (existing) {
    return [existing.id, toMoney(existing.total_udhaar)];
  }

  const id = ++state.seq.customers;
  state.customers.push({
    id,
    name: cleaned,
    phone: "",
    total_udhaar: 0,
    created_at: now,
    updated_at: now,
  });
  return [id, 0];
}

export function commitSale(request: SaleCommitRequest): TransactionOut {
  if (
    (request.payment_mode === "UDHAAR" || request.payment_mode === "PARTIAL") &&
    !(request.customer_name && request.customer_name.trim())
  ) {
    throw new LedgerValidationError(
      `Customer name is required for ${request.payment_mode} payments.`
    );
  }

  return runInTransaction((state) => {
    const now = currentTimestamp();

    const replay = checkSaleIdempotency(state, request);
    if (replay) return replay;

    const { resolvedLines, aggregatedQty, productCache } = loadAndValidateSaleItems(
      state,
      request.items
    );

    const totalAmount = toMoney(resolvedLines.reduce((s, l) => s + l.line_total, 0));
    const estimatedProfit = toMoney(resolvedLines.reduce((s, l) => s + l.line_profit, 0));

    const [paidAmount, udhaarAmount] = computePaymentSplit(
      request.payment_mode,
      totalAmount,
      request.paid_amount
    );

    for (const [pid, totalQty] of aggregatedQty.entries()) {
      const prod = productCache.get(pid)!;
      const available = toQty(prod.stock_qty);
      const remaining = toQty(available - totalQty);
      if (remaining < 0) {
        throw new LedgerValidationError(
          `Insufficient stock for '${prod.name}': requested ${totalQty} ${prod.unit}, available ${available} ${prod.unit}.`
        );
      }
    }

    const [customerId, currentUdhaar] = resolveOrCreateCustomer(
      state,
      request.customer_name,
      now
    );
    if (udhaarAmount > 0 && customerId === null) {
      throw new LedgerValidationError("A valid customer is required for Udhaar balance updates.");
    }

    for (const [pid, deductQty] of aggregatedQty.entries()) {
      const prod = productCache.get(pid)!;
      if (toQty(prod.stock_qty) < deductQty) {
        throw new LedgerValidationError(
          `Insufficient stock for '${prod.name}' during atomic deduction.`
        );
      }
      prod.stock_qty = toQty(prod.stock_qty - deductQty);
      prod.updated_at = now;
    }

    const txId = ++state.seq.transactions;
    state.transactions.push({
      id: txId,
      client_request_id: request.client_request_id,
      type: "SALE",
      customer_id: customerId,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      udhaar_amount: udhaarAmount,
      payment_mode: request.payment_mode,
      estimated_profit: estimatedProfit,
      raw_voice_text: request.raw_voice_text,
      notes: request.notes,
      created_at: now,
    });

    for (const line of resolvedLines) {
      state.transaction_items.push({
        id: ++state.seq.transaction_items,
        transaction_id: txId,
        product_id: line.product_id,
        product_name: line.product_name,
        unit: line.unit,
        quantity: line.quantity,
        unit_price: line.unit_price,
        cost_price: line.cost_price,
        line_total: line.line_total,
      });
    }

    if (udhaarAmount > 0 && customerId !== null) {
      const newBalance = toMoney(currentUdhaar + udhaarAmount);
      const cust = state.customers.find((c) => c.id === customerId)!;
      cust.total_udhaar = newBalance;
      cust.updated_at = now;
      state.udhaar_ledger.push({
        id: ++state.seq.udhaar_ledger,
        customer_id: customerId,
        transaction_id: txId,
        entry_type: "UDHAAR_ADDED",
        amount: udhaarAmount,
        balance_after: newBalance,
        payment_mode: request.payment_mode,
        note: request.notes || "Sale on credit",
        created_at: now,
      });
    }

    const committed = fetchTransactionOut(state, txId, false);
    if (!committed) throw new LedgerError(`Committed transaction ${txId} could not be loaded.`);
    return committed;
  });
}

export function commitUdhaarPayment(request: UdhaarPaymentCommitRequest): TransactionOut {
  const repayAmount = toMoney(request.amount);
  if (repayAmount <= 0) {
    throw new LedgerValidationError("Repayment amount must be greater than 0.");
  }

  return runInTransaction((state) => {
    const now = currentTimestamp();

    const expRow = state.expenses.find((e) => e.client_request_id === request.client_request_id);
    if (expRow) {
      throw new LedgerConflictError(
        `client_request_id '${request.client_request_id}' is already used by an expense.`
      );
    }

    const txRow = state.transactions.find((t) => t.client_request_id === request.client_request_id);
    if (txRow) {
      if (txRow.type !== "UDHAAR_PAYMENT") {
        throw new LedgerConflictError(
          `client_request_id '${request.client_request_id}' is already used by a ${txRow.type} transaction.`
        );
      }
      const existing = fetchTransactionOut(state, txRow.id, true)!;
      const payloadMatches =
        existing.payment_mode === request.payment_mode &&
        (existing.customer_name || "").trim().toLowerCase() === request.customer_name.trim().toLowerCase() &&
        existing.total_amount === repayAmount &&
        existing.paid_amount === repayAmount &&
        existing.udhaar_amount === 0 &&
        existing.raw_voice_text === request.raw_voice_text &&
        existing.notes === request.note;
      if (!payloadMatches) {
        throw new LedgerConflictError(
          `client_request_id '${request.client_request_id}' was already committed with a different payload.`
        );
      }
      return existing;
    }

    const cust = state.customers.find(
      (c) => c.name.toLowerCase() === request.customer_name.trim().toLowerCase()
    );
    if (!cust) {
      throw new LedgerNotFoundError(`Customer '${request.customer_name}' does not exist.`);
    }

    const currentBalance = toMoney(cust.total_udhaar);
    if (currentBalance <= 0) {
      throw new LedgerValidationError(`Customer '${cust.name}' has no pending Udhaar balance.`);
    }
    if (repayAmount > currentBalance) {
      throw new LedgerValidationError(
        `Repayment amount (₹${repayAmount}) exceeds pending Udhaar balance (₹${currentBalance}) for '${cust.name}'.`
      );
    }

    const newBalance = toMoney(currentBalance - repayAmount);
    cust.total_udhaar = newBalance;
    cust.updated_at = now;

    const txId = ++state.seq.transactions;
    state.transactions.push({
      id: txId,
      client_request_id: request.client_request_id,
      type: "UDHAAR_PAYMENT",
      customer_id: cust.id,
      total_amount: repayAmount,
      paid_amount: repayAmount,
      udhaar_amount: 0,
      payment_mode: request.payment_mode,
      estimated_profit: 0,
      raw_voice_text: request.raw_voice_text,
      notes: request.note,
      created_at: now,
    });

    state.udhaar_ledger.push({
      id: ++state.seq.udhaar_ledger,
      customer_id: cust.id,
      transaction_id: txId,
      entry_type: "REPAYMENT",
      amount: repayAmount,
      balance_after: newBalance,
      payment_mode: request.payment_mode,
      note: request.note || "Udhaar repayment",
      created_at: now,
    });

    return fetchTransactionOut(state, txId, false)!;
  });
}

export function commitRestock(request: RestockCommitRequest): TransactionOut {
  if (!request.items.length) {
    throw new LedgerValidationError("Restock must contain at least one item.");
  }

  return runInTransaction((state) => {
    const now = currentTimestamp();

    const expRow = state.expenses.find((e) => e.client_request_id === request.client_request_id);
    if (expRow) {
      throw new LedgerConflictError(
        `client_request_id '${request.client_request_id}' is already used by an expense.`
      );
    }

    const txRow = state.transactions.find((t) => t.client_request_id === request.client_request_id);
    if (txRow) {
      if (txRow.type !== "RESTOCK") {
        throw new LedgerConflictError(
          `client_request_id '${request.client_request_id}' is already used by a ${txRow.type} transaction.`
        );
      }
      const existing = fetchTransactionOut(state, txRow.id, true)!;
      const payloadMatches =
        existing.payment_mode === request.payment_mode &&
        existing.raw_voice_text === request.raw_voice_text &&
        existing.notes === request.note &&
        existing.items.length === request.items.length &&
        existing.items.every((exItem, idx) => {
          const reqItem = request.items[idx];
          return (
            exItem.product_id === reqItem.product_id &&
            exItem.quantity === toQty(reqItem.quantity) &&
            (reqItem.cost_price === null ||
              reqItem.cost_price === undefined ||
              exItem.cost_price === toMoney(reqItem.cost_price))
          );
        });
      if (!payloadMatches) {
        throw new LedgerConflictError(
          `client_request_id '${request.client_request_id}' was already committed with a different payload.`
        );
      }
      return existing;
    }

    const productCache = new Map<number, ProductRow>();
    const aggregatedQty = new Map<number, number>();
    const updatedCostPrices = new Map<number, number>();
    const resolvedLines: Array<{
      product_id: number;
      product_name: string;
      unit: string;
      quantity: number;
      effective_cost: number;
      line_total: number;
    }> = [];

    for (const item of request.items) {
      const pid = item.product_id;
      let prod = productCache.get(pid);
      if (!prod) {
        prod = state.products.find((p) => p.id === pid);
        if (!prod) {
          throw new LedgerNotFoundError(`Product ID ${pid} does not exist.`);
        }
        productCache.set(pid, prod);
      }

      const qty = toQty(item.quantity);
      if (qty <= 0) {
        throw new LedgerValidationError(`Quantity for '${prod.name}' must be greater than 0.`);
      }

      let effectiveCost: number;
      if (item.cost_price !== null && item.cost_price !== undefined) {
        effectiveCost = toMoney(item.cost_price);
        updatedCostPrices.set(pid, effectiveCost);
      } else {
        effectiveCost = updatedCostPrices.get(pid) ?? toMoney(prod.cost_price);
      }

      const lineTotal = toMoney(qty * effectiveCost);
      aggregatedQty.set(pid, toQty((aggregatedQty.get(pid) ?? 0) + qty));

      resolvedLines.push({
        product_id: pid,
        product_name: prod.name,
        unit: prod.unit,
        quantity: qty,
        effective_cost: effectiveCost,
        line_total: lineTotal,
      });
    }

    const totalAmount = toMoney(resolvedLines.reduce((s, l) => s + l.line_total, 0));

    for (const [pid, addQty] of aggregatedQty.entries()) {
      const prod = productCache.get(pid)!;
      prod.stock_qty = toQty(prod.stock_qty + addQty);
      if (updatedCostPrices.has(pid)) {
        prod.cost_price = updatedCostPrices.get(pid)!;
      }
      prod.updated_at = now;
    }

    const txId = ++state.seq.transactions;
    state.transactions.push({
      id: txId,
      client_request_id: request.client_request_id,
      type: "RESTOCK",
      customer_id: null,
      total_amount: totalAmount,
      paid_amount: totalAmount,
      udhaar_amount: 0,
      payment_mode: request.payment_mode,
      estimated_profit: 0,
      raw_voice_text: request.raw_voice_text,
      notes: request.note,
      created_at: now,
    });

    for (const line of resolvedLines) {
      state.transaction_items.push({
        id: ++state.seq.transaction_items,
        transaction_id: txId,
        product_id: line.product_id,
        product_name: line.product_name,
        unit: line.unit,
        quantity: line.quantity,
        unit_price: line.effective_cost,
        cost_price: line.effective_cost,
        line_total: line.line_total,
      });
    }

    return fetchTransactionOut(state, txId, false)!;
  });
}

function rowToExpenseOut(row: ExpenseRow, idempotentReplay = false): ExpenseOut {
  return {
    id: row.id,
    client_request_id: row.client_request_id,
    title: row.title,
    category: row.category,
    amount: toMoney(row.amount),
    payment_mode: row.payment_mode,
    raw_voice_text: row.raw_voice_text || "",
    created_at: row.created_at,
    idempotent_replay: idempotentReplay,
  };
}

export function recordExpense(request: ExpenseCreateRequest): ExpenseOut {
  const title = request.title.trim();
  if (!title) throw new LedgerValidationError("Expense title cannot be empty.");
  const category = request.category.trim() || "Shop Operations";
  const amount = toMoney(request.amount);
  if (amount <= 0) throw new LedgerValidationError("Expense amount must be greater than 0.");

  return runInTransaction((state) => {
    const now = currentTimestamp();

    const txRow = state.transactions.find((t) => t.client_request_id === request.client_request_id);
    if (txRow) {
      throw new LedgerConflictError(
        `client_request_id '${request.client_request_id}' is already used by a ${txRow.type} transaction.`
      );
    }

    const expRow = state.expenses.find((e) => e.client_request_id === request.client_request_id);
    if (expRow) {
      const existing = rowToExpenseOut(expRow, true);
      const matches =
        existing.title === title &&
        existing.category === category &&
        existing.amount === amount &&
        existing.payment_mode === request.payment_mode &&
        existing.raw_voice_text === request.raw_voice_text;
      if (!matches) {
        throw new LedgerConflictError(
          `client_request_id '${request.client_request_id}' was already committed with a different payload.`
        );
      }
      return existing;
    }

    const row: ExpenseRow = {
      id: ++state.seq.expenses,
      client_request_id: request.client_request_id,
      title,
      category,
      amount,
      payment_mode: request.payment_mode,
      raw_voice_text: request.raw_voice_text,
      created_at: now,
    };
    state.expenses.push(row);
    return rowToExpenseOut(row, false);
  });
}

export function listExpenses(limit = 50): ExpenseOut[] {
  return [...db.expenses]
    .sort((a, b) => {
      if (a.created_at !== b.created_at) return b.created_at.localeCompare(a.created_at);
      return b.id - a.id;
    })
    .slice(0, Math.max(1, limit))
    .map((r) => rowToExpenseOut(r, false));
}

export function listProducts(): ProductOut[] {
  return [...db.products]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(toProductOut);
}

export function createProduct(input: ProductCreate): ProductOut {
  return runInTransaction((state) => {
    const dup = state.products.find(
      (p) => p.name.toLowerCase() === input.name.toLowerCase()
    );
    if (dup) {
      throw new LedgerConflictError(`Product '${input.name}' already exists.`);
    }
    const now = currentTimestamp();
    const row: ProductRow = {
      id: ++state.seq.products,
      name: input.name,
      aliases: input.aliases,
      category: input.category,
      unit: input.unit,
      cost_price: input.cost_price,
      selling_price: input.selling_price,
      stock_qty: input.stock_qty,
      low_stock_threshold: input.low_stock_threshold,
      created_at: now,
      updated_at: now,
    };
    state.products.push(row);
    return toProductOut(row);
  });
}

export function updateProduct(productId: number, patch: ProductUpdate): ProductOut {
  return runInTransaction((state) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) {
      throw new LedgerNotFoundError(`Product ID ${productId} does not exist.`);
    }
    if (patch.name !== undefined) {
      const dup = state.products.find(
        (p) => p.id !== productId && p.name.toLowerCase() === patch.name!.toLowerCase()
      );
      if (dup) {
        throw new LedgerConflictError(`Product '${patch.name}' already exists.`);
      }
      prod.name = patch.name;
    }
    if (patch.aliases !== undefined) prod.aliases = patch.aliases;
    if (patch.category !== undefined) prod.category = patch.category;
    if (patch.unit !== undefined) prod.unit = patch.unit;
    if (patch.cost_price !== undefined) prod.cost_price = patch.cost_price;
    if (patch.selling_price !== undefined) prod.selling_price = patch.selling_price;
    if (patch.low_stock_threshold !== undefined) prod.low_stock_threshold = patch.low_stock_threshold;
    prod.updated_at = currentTimestamp();
    return toProductOut(prod);
  });
}

export function addProductStock(productId: number, input: ProductStockAdd): ProductOut {
  commitRestock({
    client_request_id:
      input.client_request_id || `stock-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    items: [
      {
        product_id: productId,
        quantity: input.quantity,
        cost_price: input.cost_price ?? null,
      },
    ],
    payment_mode: "CASH",
    raw_voice_text: "",
    note: input.note || "Manual stock addition",
  });
  const updated = db.products.find((p) => p.id === productId)!;
  return toProductOut(updated);
}

export function listCustomers(): CustomerOut[] {
  return [...db.customers]
    .sort((a, b) => b.total_udhaar - a.total_udhaar || a.name.localeCompare(b.name))
    .map((c) => ({ ...c, total_udhaar: toMoney(c.total_udhaar) }));
}

export function createCustomer(input: CustomerCreate): CustomerOut {
  return runInTransaction((state) => {
    const dup = state.customers.find(
      (c) => c.name.toLowerCase() === input.name.toLowerCase()
    );
    if (dup) {
      throw new LedgerConflictError(`Customer '${input.name}' already exists.`);
    }
    const now = currentTimestamp();
    const row = {
      id: ++state.seq.customers,
      name: input.name,
      phone: input.phone,
      total_udhaar: 0,
      created_at: now,
      updated_at: now,
    };
    state.customers.push(row);
    return { ...row };
  });
}

export function getCustomerHistory(customerId: number): CustomerHistoryOut {
  const cust = db.customers.find((c) => c.id === customerId);
  if (!cust) {
    throw new LedgerNotFoundError(`Customer ID ${customerId} does not exist.`);
  }
  const ledgerEntries = db.udhaar_ledger
    .filter((e) => e.customer_id === customerId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);

  const transactions = db.transactions
    .filter((t) => t.customer_id === customerId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .map((t) => fetchTransactionOut(db, t.id, false)!)
    .filter(Boolean);

  return {
    customer: { ...cust, total_udhaar: toMoney(cust.total_udhaar) },
    ledger_entries: ledgerEntries,
    transactions,
  };
}

export function listUdhaarLedger(limit = 100) {
  const custMap = new Map(db.customers.map((c) => [c.id, c.name]));
  return [...db.udhaar_ledger]
    .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id)
    .slice(0, Math.max(1, limit))
    .map((e) => ({
      ...e,
      customer_name: custMap.get(e.customer_id) ?? "Unknown",
      amount: toMoney(e.amount),
      balance_after: toMoney(e.balance_after),
    }));
}

function datePart(ts: string): string {
  return ts.slice(0, 10);
}

export function getDashboardSummary(days = 7): DashboardSummaryOut {
  const todayStr = datePart(currentTimestamp());
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - Math.max(1, days) + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  const cutoffStr = `${cutoffDate.getFullYear()}-${pad(cutoffDate.getMonth() + 1)}-${pad(
    cutoffDate.getDate()
  )}`;

  let todaySales = 0;
  let todayGrossProfit = 0;
  let todayExpenses = 0;
  let periodSales = 0;
  let periodGrossProfit = 0;
  let periodExpenses = 0;
  let cashTotal = 0;
  let upiTotal = 0;
  let udhaarAddedTotal = 0;
  let udhaarCollectedTotal = 0;

  const dailyMap = new Map<
    string,
    { sales: number; profit: number; expenses: number }
  >();

  for (const tx of db.transactions) {
    const d = datePart(tx.created_at);
    if (tx.type === "SALE") {
      if (d === todayStr) {
        todaySales += tx.total_amount;
        todayGrossProfit += tx.estimated_profit;
      }
      if (d >= cutoffStr) {
        periodSales += tx.total_amount;
        periodGrossProfit += tx.estimated_profit;
        const entry = dailyMap.get(d) ?? { sales: 0, profit: 0, expenses: 0 };
        entry.sales += tx.total_amount;
        entry.profit += tx.estimated_profit;
        dailyMap.set(d, entry);

        if (tx.payment_mode === "CASH") cashTotal += tx.paid_amount;
        else if (tx.payment_mode === "UPI") upiTotal += tx.paid_amount;
        else if (tx.payment_mode === "PARTIAL") {
          cashTotal += tx.paid_amount;
        }
        udhaarAddedTotal += tx.udhaar_amount;
      }
    } else if (tx.type === "UDHAAR_PAYMENT") {
      if (d >= cutoffStr) {
        udhaarCollectedTotal += tx.paid_amount;
        if (tx.payment_mode === "CASH") cashTotal += tx.paid_amount;
        else if (tx.payment_mode === "UPI") upiTotal += tx.paid_amount;
      }
    }
  }

  for (const exp of db.expenses) {
    const d = datePart(exp.created_at);
    if (d === todayStr) todayExpenses += exp.amount;
    if (d >= cutoffStr) {
      periodExpenses += exp.amount;
      const entry = dailyMap.get(d) ?? { sales: 0, profit: 0, expenses: 0 };
      entry.expenses += exp.amount;
      dailyMap.set(d, entry);
    }
  }

  const pendingUdhaarTotal = toMoney(
    db.customers.reduce((s, c) => s + c.total_udhaar, 0)
  );
  const lowStockCount = db.products.filter(
    (p) => p.stock_qty <= p.low_stock_threshold
  ).length;

  const dailyTrend: DailyMetricOut[] = [...dailyMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, m]) => ({
      date,
      sales_revenue: toMoney(m.sales),
      gross_profit: toMoney(m.profit),
      expenses: toMoney(m.expenses),
      net_profit: toMoney(m.profit - m.expenses),
    }));

  return {
    today_sales: toMoney(todaySales),
    today_gross_profit: toMoney(todayGrossProfit),
    today_expenses: toMoney(todayExpenses),
    today_net_profit: toMoney(todayGrossProfit - todayExpenses),
    period_sales: toMoney(periodSales),
    period_gross_profit: toMoney(periodGrossProfit),
    period_expenses: toMoney(periodExpenses),
    period_net_profit: toMoney(periodGrossProfit - periodExpenses),
    cash_total: toMoney(cashTotal),
    upi_total: toMoney(upiTotal),
    udhaar_added_total: toMoney(udhaarAddedTotal),
    udhaar_collected_total: toMoney(udhaarCollectedTotal),
    pending_udhaar_total: pendingUdhaarTotal,
    low_stock_count: lowStockCount,
    daily_trend: dailyTrend,
  };
}

export function getGrowthInsights(): GrowthInsightsOut {
  const salesTxIds = new Set(
    db.transactions.filter((t) => t.type === "SALE").map((t) => t.id)
  );

  const productStats = new Map<
    number,
    { product_id: number; product_name: string; unit: string; units_sold: number; revenue: number; gross_profit: number }
  >();

  for (const item of db.transaction_items) {
    if (!salesTxIds.has(item.transaction_id)) continue;
    const existing = productStats.get(item.product_id) ?? {
      product_id: item.product_id,
      product_name: item.product_name,
      unit: item.unit,
      units_sold: 0,
      revenue: 0,
      gross_profit: 0,
    };
    existing.units_sold = toQty(existing.units_sold + item.quantity);
    existing.revenue = toMoney(existing.revenue + item.line_total);
    existing.gross_profit = toMoney(
      existing.gross_profit + (item.unit_price - item.cost_price) * item.quantity
    );
    productStats.set(item.product_id, existing);
  }

  const bestSellers: BestSellerOut[] = [...productStats.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const lowStockItems: LowStockAlertOut[] = db.products
    .filter((p) => p.stock_qty <= p.low_stock_threshold)
    .sort((a, b) => a.stock_qty - b.stock_qty)
    .map((p) => ({
      product_id: p.id,
      product_name: p.name,
      unit: p.unit,
      stock_qty: toQty(p.stock_qty),
      low_stock_threshold: toQty(p.low_stock_threshold),
      suggested_reorder_qty: toQty(Math.max(p.low_stock_threshold * 2 - p.stock_qty, 5)),
    }));

  const pendingDues: PendingDueCustomerOut[] = db.customers
    .filter((c) => c.total_udhaar > 0)
    .sort((a, b) => b.total_udhaar - a.total_udhaar)
    .map((c) => ({
      customer_id: c.id,
      customer_name: c.name,
      phone: c.phone,
      total_udhaar: toMoney(c.total_udhaar),
      last_activity: c.updated_at,
    }));

  const actions: GrowthActionOut[] = [];
  if (lowStockItems.length > 0) {
    actions.push({
      priority: "HIGH",
      category: "Inventory",
      title: `Restock ${lowStockItems.length} low-stock item(s)`,
      description: `${lowStockItems.map((i) => i.product_name).join(", ")} are at or below threshold.`,
    });
  }
  if (pendingDues.length > 0) {
    const topDue = pendingDues[0];
    actions.push({
      priority: "MEDIUM",
      category: "Udhaar Recovery",
      title: `Follow up on ₹${topDue.total_udhaar} due from ${topDue.customer_name}`,
      description: `Total pending Udhaar across ${pendingDues.length} customers is ₹${toMoney(
        pendingDues.reduce((s, d) => s + d.total_udhaar, 0)
      )}.`,
    });
  }
  if (bestSellers.length > 0) {
    actions.push({
      priority: "INFO",
      category: "Top Seller",
      title: `${bestSellers[0].product_name} leads revenue at ₹${bestSellers[0].revenue}`,
      description: `Keep high-margin fast movers stocked ahead of peak counter hours.`,
    });
  }

  const spokenSummary =
    `Today's net profit is ₹${getDashboardSummary(7).today_net_profit}. ` +
    `You have ${lowStockItems.length} low-stock items and ₹${toMoney(
      pendingDues.reduce((s, d) => s + d.total_udhaar, 0)
    )} pending in Udhaar.`;

  return {
    best_sellers: bestSellers,
    low_stock_items: lowStockItems,
    pending_dues: pendingDues,
    actions,
    spoken_summary: spokenSummary,
  };
}

export function answerQuery(rawText: string): string {
  const lower = rawText.toLowerCase();
  const summary = getDashboardSummary(7);
  const insights = getGrowthInsights();

  if (/stock|khatam|khali|low/.test(lower)) {
    if (insights.low_stock_items.length === 0) {
      return "All products currently have healthy stock levels.";
    }
    return `Low stock items (${insights.low_stock_items.length}): ${insights.low_stock_items
      .map((i) => `${i.product_name} (${i.stock_qty} ${i.unit} left)`)
      .join(", ")}.`;
  }

  if (/udhaar|udhar|saala|owes|pending|baaki|baki|kis/.test(lower)) {
    if (insights.pending_dues.length === 0) {
      return "Great news! No customers have pending Udhaar right now.";
    }
    return `Total pending Udhaar is ₹${summary.pending_udhaar_total}. Top dues: ${insights.pending_dues
      .map((d) => `${d.customer_name} ₹${d.total_udhaar}`)
      .join(", ")}.`;
  }

  if (/best|top/.test(lower)) {
    if (insights.best_sellers.length === 0) return "No sales recorded yet.";
    return `Top selling products: ${insights.best_sellers
      .slice(0, 3)
      .map((b) => `${b.product_name} (₹${b.revenue})`)
      .join(", ")}.`;
  }

  return (
    `Today's sales: ₹${summary.today_sales}, gross profit: ₹${summary.today_gross_profit}, ` +
    `expenses: ₹${summary.today_expenses}, net profit: ₹${summary.today_net_profit}. ` +
    `Pending Udhaar: ₹${summary.pending_udhaar_total}.`
  );
}
