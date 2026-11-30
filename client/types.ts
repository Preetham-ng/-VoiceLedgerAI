export type PaymentMode = "CASH" | "UPI" | "UDHAAR" | "PARTIAL";
export type ExpensePaymentMode = "CASH" | "UPI";
export type TransactionType = "SALE" | "UDHAAR_PAYMENT" | "RESTOCK";
export type VoiceIntent =
  | "SALE"
  | "UDHAAR_PAYMENT"
  | "RESTOCK"
  | "EXPENSE"
  | "PRICE_UPDATE"
  | "QUERY"
  | "UNKNOWN";

export interface ProductOut {
  id: number;
  name: string;
  aliases: string;
  category: string;
  unit: string;
  cost_price: number;
  selling_price: number;
  stock_qty: number;
  low_stock_threshold: number;
  is_low_stock: boolean;
  margin_per_unit: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerOut {
  id: number;
  name: string;
  phone: string;
  total_udhaar: number;
  created_at: string;
  updated_at: string;
}

export interface UdhaarLedgerEntryOut {
  id: number;
  customer_id: number;
  customer_name?: string;
  transaction_id: number | null;
  entry_type: "UDHAAR_ADDED" | "REPAYMENT";
  amount: number;
  balance_after: number;
  payment_mode: string;
  note: string;
  created_at: string;
}

export interface TransactionItemOut {
  id: number;
  product_id: number;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  line_total: number;
}

export interface TransactionOut {
  id: number;
  client_request_id: string | null;
  type: TransactionType;
  customer_id: number | null;
  customer_name: string | null;
  total_amount: number;
  paid_amount: number;
  udhaar_amount: number;
  payment_mode: PaymentMode;
  estimated_profit: number;
  raw_voice_text: string;
  notes: string;
  created_at: string;
  items: TransactionItemOut[];
  idempotent_replay: boolean;
}

export interface CustomerHistoryOut {
  customer: CustomerOut;
  ledger_entries: UdhaarLedgerEntryOut[];
  transactions: TransactionOut[];
}

export interface ExpenseOut {
  id: number;
  client_request_id: string | null;
  title: string;
  category: string;
  amount: number;
  payment_mode: ExpensePaymentMode;
  raw_voice_text: string;
  created_at: string;
  idempotent_replay: boolean;
}

export interface DailyMetricOut {
  date: string;
  sales_revenue: number;
  gross_profit: number;
  expenses: number;
  net_profit: number;
}

export interface DashboardSummaryOut {
  today_sales: number;
  today_gross_profit: number;
  today_expenses: number;
  today_net_profit: number;
  period_sales: number;
  period_gross_profit: number;
  period_expenses: number;
  period_net_profit: number;
  cash_total: number;
  upi_total: number;
  udhaar_added_total: number;
  udhaar_collected_total: number;
  pending_udhaar_total: number;
  low_stock_count: number;
  daily_trend: DailyMetricOut[];
}

export interface BestSellerOut {
  product_id: number;
  product_name: string;
  unit: string;
  units_sold: number;
  revenue: number;
  gross_profit: number;
}

export interface LowStockAlertOut {
  product_id: number;
  product_name: string;
  unit: string;
  stock_qty: number;
  low_stock_threshold: number;
  suggested_reorder_qty: number;
}

export interface PendingDueCustomerOut {
  customer_id: number;
  customer_name: string;
  phone: string;
  total_udhaar: number;
  last_activity: string;
}

export interface GrowthActionOut {
  priority: "HIGH" | "MEDIUM" | "INFO";
  category: string;
  title: string;
  description: string;
}

export interface GrowthInsightsOut {
  best_sellers: BestSellerOut[];
  low_stock_items: LowStockAlertOut[];
  pending_dues: PendingDueCustomerOut[];
  actions: GrowthActionOut[];
  spoken_summary: string;
}

export interface DraftLineItem {
  product_id: number | null;
  product_name: string;
  unit: string;
  quantity: number;
  unit_price: number;
  cost_price: number;
  line_total: number;
  available_stock: number;
  stock_sufficient: boolean;
}

export interface TransactionDraft {
  client_request_id: string;
  intent: VoiceIntent;
  language: string;
  input_mode: "VOICE" | "MANUAL_TEXT";
  confidence: number;
  customer_name: string | null;
  payment_mode: PaymentMode;
  items: DraftLineItem[];
  total_amount: number;
  paid_amount: number;
  udhaar_amount: number;
  repayment_amount: number;
  expense_title: string | null;
  expense_category: string;
  expense_amount: number;
  new_price: number | null;
  needs_confirmation: boolean;
  spoken_prompt: string;
  answer_text?: string | null;
  warnings: string[];
  raw_text: string;
}

export type NavSection =
  | "dashboard"
  | "voice"
  | "sales"
  | "inventory"
  | "customers"
  | "udhaar"
  | "restocking"
  | "expenses"
  | "reports";
