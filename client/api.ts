import type {
  CustomerHistoryOut,
  CustomerOut,
  DashboardSummaryOut,
  ExpenseOut,
  ExpensePaymentMode,
  GrowthInsightsOut,
  PaymentMode,
  ProductOut,
  TransactionDraft,
  TransactionOut,
  UdhaarLedgerEntryOut,
} from "./types";

export class ApiError extends Error {
  readonly status: number;
  readonly path: string;

  constructor(status: number, path: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.path = path;
  }
}

function extractErrorMessage(data: unknown, text: string, status: number): string {
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of ["detail", "error", "message"] as const) {
      const val = obj[key];
      if (typeof val === "string" && val.trim()) {
        return val.trim();
      }
    }
  }
  if (text.trim() && !text.trim().startsWith("<")) {
    return text.trim().slice(0, 200);
  }
  return `Request failed (${status})`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, `/api${path}`, extractErrorMessage(data, text, res.status));
  }
  return data as T;
}

export function makeRequestId(prefix = "web"): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${rand}`;
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN", {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export const api = {
  getHealth: () =>
    request<{ status: string; app?: string; version?: string; storage?: string }>("/health"),
  getSummary: (days = 7) => request<DashboardSummaryOut>(`/dashboard/summary?days=${days}`),
  getInsights: () => request<GrowthInsightsOut>("/growth/insights"),
  getProducts: () => request<ProductOut[]>("/products"),
  createProduct: (payload: {
    name: string;
    aliases: string;
    category: string;
    unit: string;
    cost_price: number;
    selling_price: number;
    stock_qty: number;
    low_stock_threshold: number;
  }) =>
    request<ProductOut>("/products", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateProduct: (
    id: number,
    payload: {
      name?: string;
      aliases?: string;
      category?: string;
      unit?: string;
      cost_price?: number;
      selling_price?: number;
      low_stock_threshold?: number;
    }
  ) =>
    request<ProductOut>(`/products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  addProductStock: (id: number, payload: { quantity: number; cost_price?: number; note?: string }) =>
    request<ProductOut>(`/products/${id}/stock`, {
      method: "POST",
      body: JSON.stringify({ ...payload, client_request_id: makeRequestId("stk") }),
    }),
  getCustomers: () => request<CustomerOut[]>("/customers"),
  createCustomer: (payload: { name: string; phone: string }) =>
    request<CustomerOut>("/customers", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getCustomerHistory: (id: number) => request<CustomerHistoryOut>(`/customers/${id}/history`),
  getUdhaarLedger: (limit = 100) => request<UdhaarLedgerEntryOut[]>(`/udhaar/ledger?limit=${limit}`),
  getTransactions: (limit = 100) => request<TransactionOut[]>(`/transactions?limit=${limit}`),
  getExpenses: (limit = 100) => request<ExpenseOut[]>(`/expenses?limit=${limit}`),
  parseVoice: (payload: { text: string; language: string; input_mode: "VOICE" | "MANUAL_TEXT" }) =>
    request<TransactionDraft>("/voice/parse", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  commitSale: (payload: {
    client_request_id: string;
    customer_name: string | null;
    payment_mode: PaymentMode;
    paid_amount: number | null;
    items: Array<{ product_id: number; quantity: number }>;
    raw_voice_text?: string;
    notes?: string;
  }) =>
    request<TransactionOut>("/sales/commit", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  commitUdhaarPayment: (payload: {
    client_request_id: string;
    customer_name: string;
    amount: number;
    payment_mode: ExpensePaymentMode;
    raw_voice_text?: string;
    note?: string;
  }) =>
    request<TransactionOut>("/udhaar/payment", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  commitRestock: (payload: {
    client_request_id: string;
    items: Array<{ product_id: number; quantity: number; cost_price?: number }>;
    payment_mode: ExpensePaymentMode;
    raw_voice_text?: string;
    note?: string;
  }) =>
    request<TransactionOut>("/restock/commit", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  recordExpense: (payload: {
    client_request_id: string;
    title: string;
    category: string;
    amount: number;
    payment_mode: ExpensePaymentMode;
    raw_voice_text?: string;
  }) =>
    request<ExpenseOut>("/expenses", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resetDemo: () =>
    request<{ reset: boolean; message: string }>("/demo/reset", {
      method: "POST",
      body: JSON.stringify({ confirm_phrase: "RESET DEMO DATA", force: true }),
    }),
};
