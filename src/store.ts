import { toMoney, toQty } from "./models.js";

export interface ProductRow {
  id: number;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  cost_price: number;
  selling_price: number;
  stock_qty: number;
  low_stock_threshold: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerRow {
  id: number;
  name: string;
  phone: string;
  total_udhaar: number;
  created_at: string;
  updated_at: string;
}

export interface TransactionRow {
  id: number;
  client_request_id: string | null;
  type: "SALE" | "UDHAAR_PAYMENT" | "RESTOCK";
  customer_id: number | null;
  total_amount: number;
  paid_amount: number;
  udhaar_amount: number;
  payment_mode: "CASH" | "UPI" | "UDHAAR" | "PARTIAL";
  estimated_profit: number;
  raw_voice_text: string;
  notes: string;
  created_at: string;
}

export interface TransactionItemRow {
  id: number;
  transaction_id: number;
  product_id: number;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  line_total: number;
}

export interface UdhaarLedgerRow {
  id: number;
  customer_id: number;
  transaction_id: number | null;
  entry_type: "UDHAAR_ADDED" | "REPAYMENT";
  amount: number;
  balance_after: number;
  payment_mode: string;
  note: string;
  created_at: string;
}

export interface ExpenseRow {
  id: number;
  client_request_id: string | null;
  title: string;
  category: string;
  amount: number;
  payment_mode: "CASH" | "UPI";
  raw_voice_text: string;
  created_at: string;
}

export interface VoiceLogRow {
  id: number;
  raw_text: string;
  input_mode: "VOICE" | "MANUAL_TEXT";
  language: string;
  detected_intent: string;
  status: string;
  response_text: string;
  created_at: string;
}

export interface StoreState {
  products: ProductRow[];
  customers: CustomerRow[];
  transactions: TransactionRow[];
  transaction_items: TransactionItemRow[];
  udhaar_ledger: UdhaarLedgerRow[];
  expenses: ExpenseRow[];
  voice_logs: VoiceLogRow[];
  seq: {
    products: number;
    customers: number;
    transactions: number;
    transaction_items: number;
    udhaar_ledger: number;
    expenses: number;
    voice_logs: number;
  };
}

function createEmptyStore(): StoreState {
  return {
    products: [],
    customers: [],
    transactions: [],
    transaction_items: [],
    udhaar_ledger: [],
    expenses: [],
    voice_logs: [],
    seq: {
      products: 0,
      customers: 0,
      transactions: 0,
      transaction_items: 0,
      udhaar_ledger: 0,
      expenses: 0,
      voice_logs: 0,
    },
  };
}

// In-memory store replacing SQLite for AI Studio Node.js runtime
export let db: StoreState = createEmptyStore();

export function currentTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ` +
    `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  );
}

function daysAgoStr(days: number, hour: number, minute = 0): string {
  const dt = new Date();
  dt.setDate(dt.getDate() - days);
  dt.setHours(hour, minute, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ` +
    `${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`
  );
}

/**
 * Atomic transaction wrapper with rollback on thrown errors.
 */
export function runInTransaction<T>(fn: (state: StoreState) => T): T {
  const snapshot: StoreState = structuredClone(db);
  try {
    return fn(db);
  } catch (err) {
    db = snapshot;
    throw err;
  }
}

export function clearAllData(): void {
  db = createEmptyStore();
}

export const DEMO_PRODUCTS: Array<
  [string, string, string, string, number, number, number, number]
> = [
  ["Rice (Sona Masoori)", "rice,chawal,akki,sona masoori", "Grains", "kg", 48.0, 60.0, 32.0, 8.0],
  ["Aashirvaad Atta", "atta,aata,godhi,wheat flour,aashirvaad", "Grains", "kg", 42.0, 52.0, 24.0, 6.0],
  ["Toor Dal", "dal,toor dal,bele,togari bele", "Pulses", "kg", 118.0, 145.0, 4.0, 5.0],
  ["Sugar", "sugar,cheeni,sakkare,shakkar", "Essentials", "kg", 38.0, 46.0, 18.0, 5.0],
  ["Sunflower Oil", "oil,tel,enne,sunflower oil", "Cooking Oil", "litre", 122.0, 145.0, 14.0, 5.0],
  ["Amul Milk", "milk,doodh,haalu,amul", "Dairy", "litre", 52.0, 58.0, 3.0, 6.0],
  ["Parle-G Biscuit", "biscuit,parle,parle-g,biskut", "Snacks", "packet", 8.0, 10.0, 45.0, 10.0],
  ["Maggi Noodles", "maggi,noodles,maggie", "Snacks", "packet", 11.5, 14.0, 28.0, 8.0],
  ["Tata Salt", "salt,namak,uppu,tata salt", "Essentials", "packet", 21.0, 28.0, 20.0, 5.0],
  ["Red Label Tea", "tea,chai,chaha,tea powder,red label", "Beverages", "packet", 110.0, 135.0, 4.0, 5.0],
  ["Lifebuoy Soap", "soap,sabun,saboon,lifebuoy", "Personal Care", "pcs", 28.0, 35.0, 22.0, 6.0],
  ["Colgate Toothpaste", "toothpaste,paste,colgate", "Personal Care", "pcs", 50.0, 65.0, 12.0, 4.0],
];

export const DEMO_CUSTOMERS: Array<[string, string]> = [
  ["Ramesh", "9845011223"],
  ["Suresh", "9880122334"],
  ["Lakshmi", "9900233445"],
  ["Mohan", "9741344556"],
  ["Anitha", "9611455667"],
];

function insertSeedSale(
  state: StoreState,
  clientRequestId: string,
  customerId: number | null,
  paymentMode: "CASH" | "UPI" | "UDHAAR" | "PARTIAL",
  paidAmountInput: number,
  items: Array<[number, number]>,
  rawVoiceText: string,
  notes: string,
  createdAt: string,
  udhaarBalances: Map<number, number>
): void {
  const lineRows: Array<{
    product_id: number;
    product_name: string;
    unit: string;
    quantity: number;
    unit_price: number;
    cost_price: number;
    line_total: number;
  }> = [];

  let totalAmount = 0;
  let estimatedProfit = 0;

  for (const [productId, qty] of items) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) continue;
    const lineTotal = toMoney(qty * product.selling_price);
    const lineProfit = toMoney((product.selling_price - product.cost_price) * qty);
    totalAmount += lineTotal;
    estimatedProfit += lineProfit;
    lineRows.push({
      product_id: product.id,
      product_name: product.name,
      unit: product.unit,
      quantity: toQty(qty),
      unit_price: product.selling_price,
      cost_price: product.cost_price,
      line_total: lineTotal,
    });
  }

  totalAmount = toMoney(totalAmount);
  const paidAmount = toMoney(Math.min(paidAmountInput, totalAmount));
  const udhaarAmount = toMoney(Math.max(0, totalAmount - paidAmount));
  estimatedProfit = toMoney(estimatedProfit);

  const txId = ++state.seq.transactions;
  state.transactions.push({
    id: txId,
    client_request_id: clientRequestId,
    type: "SALE",
    customer_id: customerId,
    total_amount: totalAmount,
    paid_amount: paidAmount,
    udhaar_amount: udhaarAmount,
    payment_mode: paymentMode,
    estimated_profit: estimatedProfit,
    raw_voice_text: rawVoiceText,
    notes,
    created_at: createdAt,
  });

  for (const item of lineRows) {
    state.transaction_items.push({
      id: ++state.seq.transaction_items,
      transaction_id: txId,
      ...item,
    });
  }

  if (udhaarAmount > 0 && customerId !== null) {
    const newBalance = toMoney((udhaarBalances.get(customerId) ?? 0) + udhaarAmount);
    udhaarBalances.set(customerId, newBalance);
    const cust = state.customers.find((c) => c.id === customerId);
    if (cust) {
      cust.total_udhaar = newBalance;
      cust.updated_at = createdAt;
    }
    state.udhaar_ledger.push({
      id: ++state.seq.udhaar_ledger,
      customer_id: customerId,
      transaction_id: txId,
      entry_type: "UDHAAR_ADDED",
      amount: udhaarAmount,
      balance_after: newBalance,
      payment_mode: paymentMode,
      note: notes || "Sale on credit",
      created_at: createdAt,
    });
  }
}

function insertSeedRepayment(
  state: StoreState,
  clientRequestId: string,
  customerId: number,
  amount: number,
  paymentMode: "CASH" | "UPI",
  rawVoiceText: string,
  note: string,
  createdAt: string,
  udhaarBalances: Map<number, number>
): void {
  const currentBalance = udhaarBalances.get(customerId) ?? 0;
  const appliedAmount = toMoney(Math.min(amount, currentBalance));
  if (appliedAmount <= 0) return;

  const txId = ++state.seq.transactions;
  state.transactions.push({
    id: txId,
    client_request_id: clientRequestId,
    type: "UDHAAR_PAYMENT",
    customer_id: customerId,
    total_amount: appliedAmount,
    paid_amount: appliedAmount,
    udhaar_amount: 0,
    payment_mode: paymentMode,
    estimated_profit: 0,
    raw_voice_text: rawVoiceText,
    notes: note,
    created_at: createdAt,
  });

  const newBalance = toMoney(Math.max(0, currentBalance - appliedAmount));
  udhaarBalances.set(customerId, newBalance);
  const cust = state.customers.find((c) => c.id === customerId);
  if (cust) {
    cust.total_udhaar = newBalance;
    cust.updated_at = createdAt;
  }

  state.udhaar_ledger.push({
    id: ++state.seq.udhaar_ledger,
    customer_id: customerId,
    transaction_id: txId,
    entry_type: "REPAYMENT",
    amount: appliedAmount,
    balance_after: newBalance,
    payment_mode: paymentMode,
    note,
    created_at: createdAt,
  });
}

export function seedDemoData(forceReset = false): {
  seeded: boolean;
  products: number;
  customers?: number;
} {
  if (forceReset) {
    clearAllData();
  }

  if (db.products.length > 0) {
    return { seeded: false, products: db.products.length };
  }

  return runInTransaction((state) => {
    const createdBase = daysAgoStr(6, 9, 0);
    const productIds: Record<string, number> = {};

    for (const [name, aliases, category, unit, cost, sell, stock, threshold] of DEMO_PRODUCTS) {
      const id = ++state.seq.products;
      state.products.push({
        id,
        name,
        aliases,
        category,
        unit,
        cost_price: cost,
        selling_price: sell,
        stock_qty: stock,
        low_stock_threshold: threshold,
        created_at: createdBase,
        updated_at: createdBase,
      });
      productIds[name] = id;
    }

    const customerIds: Record<string, number> = {};
    for (const [name, phone] of DEMO_CUSTOMERS) {
      const id = ++state.seq.customers;
      state.customers.push({
        id,
        name,
        phone,
        total_udhaar: 0,
        created_at: createdBase,
        updated_at: createdBase,
      });
      customerIds[name] = id;
    }

    const udhaarBalances = new Map<number, number>();
    for (const cid of Object.values(customerIds)) {
      udhaarBalances.set(cid, 0);
    }

    insertSeedSale(
      state,
      "seed-sale-1",
      customerIds["Suresh"],
      "UDHAAR",
      0.0,
      [
        [productIds["Rice (Sona Masoori)"], 5.0],
        [productIds["Toor Dal"], 2.0],
        [productIds["Sunflower Oil"], 2.0],
      ],
      "Suresh ko 5 kilo chawal, 2 kilo dal aur 2 litre tel udhaar",
      "Monthly ration on udhaar",
      daysAgoStr(5, 11, 15),
      udhaarBalances
    );

    insertSeedSale(
      state,
      "seed-sale-2",
      customerIds["Ramesh"],
      "PARTIAL",
      150.0,
      [
        [productIds["Aashirvaad Atta"], 3.0],
        [productIds["Sugar"], 2.0],
        [productIds["Parle-G Biscuit"], 4.0],
      ],
      "Ramesh ko 3 kilo atta, 2 kilo cheeni, 4 Parle-G diya, 150 cash baaki udhaar",
      "Partial payment: ₹150 cash paid",
      daysAgoStr(4, 17, 20),
      udhaarBalances
    );

    insertSeedRepayment(
      state,
      "seed-repay-1",
      customerIds["Suresh"],
      300.0,
      "UPI",
      "Suresh ne 300 rupaye UPI se udhaar wapas kiye",
      "Part repayment via PhonePe UPI",
      daysAgoStr(3, 10, 45),
      udhaarBalances
    );

    insertSeedSale(
      state,
      "seed-sale-3",
      null,
      "CASH",
      282.0,
      [
        [productIds["Rice (Sona Masoori)"], 2.0],
        [productIds["Amul Milk"], 2.0],
        [productIds["Maggi Noodles"], 2.0],
        [productIds["Parle-G Biscuit"], 2.0],
      ],
      "2 kg akki, 2 litre haalu, 2 Maggi, 2 Parle-G cash sale",
      "Walk-in customer cash purchase",
      daysAgoStr(2, 18, 10),
      udhaarBalances
    );

    insertSeedSale(
      state,
      "seed-sale-4",
      customerIds["Lakshmi"],
      "UDHAAR",
      0.0,
      [
        [productIds["Red Label Tea"], 1.0],
        [productIds["Sugar"], 2.0],
        [productIds["Amul Milk"], 2.0],
      ],
      "Lakshmi ge 1 tea powder, 2 kg sakkare, 2 haalu saala",
      "Weekly tea & milk items on udhaar",
      daysAgoStr(1, 9, 30),
      udhaarBalances
    );

    insertSeedSale(
      state,
      "seed-sale-5",
      null,
      "UPI",
      365.0,
      [
        [productIds["Sunflower Oil"], 1.0],
        [productIds["Toor Dal"], 1.0],
        [productIds["Tata Salt"], 2.0],
        [productIds["Lifebuoy Soap"], 2.0],
      ],
      "1 litre oil, 1 kg dal, 2 Tata salt, 2 soap UPI payment",
      "Counter UPI payment",
      daysAgoStr(1, 19, 5),
      udhaarBalances
    );

    insertSeedSale(
      state,
      "seed-sale-6",
      null,
      "CASH",
      258.0,
      [
        [productIds["Rice (Sona Masoori)"], 2.0],
        [productIds["Amul Milk"], 1.0],
        [productIds["Parle-G Biscuit"], 3.0],
        [productIds["Maggi Noodles"], 2.0],
      ],
      "2 kg rice, 1 milk, 3 Parle-G, 2 Maggi cash sale",
      "Morning counter sale",
      daysAgoStr(0, 9, 25),
      udhaarBalances
    );

    insertSeedSale(
      state,
      "seed-sale-7",
      customerIds["Mohan"],
      "PARTIAL",
      200.0,
      [
        [productIds["Aashirvaad Atta"], 2.0],
        [productIds["Sunflower Oil"], 1.0],
        [productIds["Colgate Toothpaste"], 1.0],
      ],
      "Mohan ko 2 kg atta, 1 litre tel, 1 colgate diya, 200 UPI baaki udhaar",
      "₹200 paid via UPI, remaining udhaar",
      daysAgoStr(0, 11, 10),
      udhaarBalances
    );

    insertSeedRepayment(
      state,
      "seed-repay-2",
      customerIds["Ramesh"],
      50.0,
      "CASH",
      "Ramesh ne 50 rupaye udhaar wapas diye",
      "Cash repayment at counter",
      daysAgoStr(0, 12, 30),
      udhaarBalances
    );

    const restockCost = toMoney(10 * 48.0 + 10 * 38.0);
    const restockTxId = ++state.seq.transactions;
    state.transactions.push({
      id: restockTxId,
      client_request_id: "seed-restock-1",
      type: "RESTOCK",
      customer_id: null,
      total_amount: restockCost,
      paid_amount: restockCost,
      udhaar_amount: 0,
      payment_mode: "CASH",
      estimated_profit: 0,
      raw_voice_text: "10 kilo chawal aur 10 kilo cheeni stock mein add karo",
      notes: "Wholesale mandi restock",
      created_at: daysAgoStr(2, 8, 30),
    });

    state.transaction_items.push({
      id: ++state.seq.transaction_items,
      transaction_id: restockTxId,
      product_id: productIds["Rice (Sona Masoori)"],
      product_name: "Rice (Sona Masoori)",
      unit: "kg",
      quantity: 10.0,
      unit_price: 48.0,
      cost_price: 48.0,
      line_total: 480.0,
    });
    state.transaction_items.push({
      id: ++state.seq.transaction_items,
      transaction_id: restockTxId,
      product_id: productIds["Sugar"],
      product_name: "Sugar",
      unit: "kg",
      quantity: 10.0,
      unit_price: 38.0,
      cost_price: 38.0,
      line_total: 380.0,
    });

    const demoExpenses: Array<[string, string, string, number, "CASH" | "UPI", string, string]> = [
      ["seed-exp-1", "Tempo Delivery / Hamali", "Transport", 120.0, "CASH", "Hamali 120 rupaye kharch hua", daysAgoStr(2, 9, 0)],
      ["seed-exp-2", "Shop Electricity Bill", "Utilities", 450.0, "UPI", "Bijli bill 450 UPI se bhara", daysAgoStr(1, 14, 0)],
      ["seed-exp-3", "Cleaning & Tea for Helper", "Shop Operations", 60.0, "CASH", "Shop tea and cleaning 60 rupees", daysAgoStr(0, 10, 15)],
    ];

    for (const [reqId, title, category, amount, mode, voiceText, createdAt] of demoExpenses) {
      state.expenses.push({
        id: ++state.seq.expenses,
        client_request_id: reqId,
        title,
        category,
        amount,
        payment_mode: mode,
        raw_voice_text: voiceText,
        created_at: createdAt,
      });
    }

    return {
      seeded: true,
      products: DEMO_PRODUCTS.length,
      customers: DEMO_CUSTOMERS.length,
    };
  });
}
