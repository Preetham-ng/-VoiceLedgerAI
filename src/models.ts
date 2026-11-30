import { z } from "zod";

export type PaymentMode = "CASH" | "UPI" | "UDHAAR" | "PARTIAL";
export type ExpensePaymentMode = "CASH" | "UPI";
export type TransactionType = "SALE" | "UDHAAR_PAYMENT" | "RESTOCK";
export type InputMode = "VOICE" | "MANUAL_TEXT";
export type VoiceIntent =
  | "SALE"
  | "UDHAAR_PAYMENT"
  | "RESTOCK"
  | "EXPENSE"
  | "PRICE_UPDATE"
  | "QUERY"
  | "UNKNOWN";

export function toMoney(value: number | string): number {
  const num = typeof value === "string" ? Number(value.trim()) : value;
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric value: ${value}`);
  }
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function toQty(value: number | string): number {
  const num = typeof value === "string" ? Number(value.trim()) : value;
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric quantity: ${value}`);
  }
  return Math.round((num + Number.EPSILON) * 1000) / 1000;
}

export function toPaise(value: number | string): number {
  return Math.round(toMoney(value) * 100);
}

export function fromPaise(paise: number): number {
  return toMoney(paise / 100);
}

const finiteNumber = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    const num = typeof v === "string" ? Number(v.trim()) : v;
    if (typeof v === "string" && !v.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Empty string is not a valid numeric value." });
      return z.NEVER;
    }
    if (!Number.isFinite(num)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Non-finite numeric value is not allowed." });
      return z.NEVER;
    }
    return num;
  });

const moneySchema = finiteNumber.transform((v) => toMoney(v));
const qtySchema = finiteNumber.transform((v) => toQty(v));

const requiredTrimmed = (min = 1, max = 100) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= min, { message: "Field cannot be empty or whitespace only." })
    .refine((s) => s.length <= max, { message: `Field cannot exceed ${max} characters.` });

export const ProductCreateSchema = z.object({
  name: requiredTrimmed(1, 100),
  aliases: z.string().max(300).default(""),
  category: z.string().max(60).default("Groceries"),
  unit: z.string().max(20).default("pcs"),
  cost_price: moneySchema.refine((v) => v >= 0, "cost_price must be >= 0"),
  selling_price: moneySchema.refine((v) => v >= 0, "selling_price must be >= 0"),
  stock_qty: qtySchema.refine((v) => v >= 0, "stock_qty must be >= 0").default(0),
  low_stock_threshold: qtySchema.refine((v) => v >= 0, "low_stock_threshold must be >= 0").default(5),
});
export type ProductCreate = z.infer<typeof ProductCreateSchema>;

export const ProductUpdateSchema = z.object({
  name: requiredTrimmed(1, 100).optional(),
  aliases: z.string().max(300).optional(),
  category: z.string().max(60).optional(),
  unit: z.string().max(20).optional(),
  cost_price: moneySchema.refine((v) => v >= 0, "cost_price must be >= 0").optional(),
  selling_price: moneySchema.refine((v) => v >= 0, "selling_price must be >= 0").optional(),
  low_stock_threshold: qtySchema.refine((v) => v >= 0, "low_stock_threshold must be >= 0").optional(),
});
export type ProductUpdate = z.infer<typeof ProductUpdateSchema>;

export const ProductStockAddSchema = z.object({
  quantity: qtySchema.refine((v) => v > 0, "quantity must be > 0"),
  cost_price: moneySchema.refine((v) => v >= 0, "cost_price must be >= 0").nullable().optional(),
  client_request_id: z.string().min(4).max(100).nullable().optional(),
  note: z.string().max(200).default(""),
});
export type ProductStockAdd = z.infer<typeof ProductStockAddSchema>;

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

export const CustomerCreateSchema = z.object({
  name: requiredTrimmed(1, 100),
  phone: z.string().max(20).default(""),
});
export type CustomerCreate = z.infer<typeof CustomerCreateSchema>;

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

export const CommitItemInputSchema = z.object({
  product_id: z.number().int().gt(0),
  quantity: qtySchema.refine((v) => v > 0, "quantity must be > 0"),
  unit_price: moneySchema.refine((v) => v >= 0, "unit_price must be >= 0").nullable().optional(),
  cost_price: moneySchema.refine((v) => v >= 0, "cost_price must be >= 0").nullable().optional(),
});
export type CommitItemInput = z.infer<typeof CommitItemInputSchema>;

export const SaleCommitRequestSchema = z
  .object({
    client_request_id: requiredTrimmed(4, 100),
    customer_name: z
      .string()
      .max(100)
      .nullable()
      .optional()
      .transform((v) => {
        if (v === undefined || v === null) return null;
        const cleaned = v.trim();
        return cleaned || null;
      }),
    payment_mode: z.enum(["CASH", "UPI", "UDHAAR", "PARTIAL"]).default("CASH"),
    paid_amount: moneySchema.refine((v) => v >= 0, "paid_amount must be >= 0").nullable().optional(),
    items: z.array(CommitItemInputSchema).min(1),
    raw_voice_text: z.string().max(500).default(""),
    notes: z.string().max(300).default(""),
  })
  .superRefine((val, ctx) => {
    if ((val.payment_mode === "UDHAAR" || val.payment_mode === "PARTIAL") && !val.customer_name) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Customer name is required for Udhaar or Partial payment.",
      });
    }
    if (val.payment_mode === "PARTIAL") {
      if (val.paid_amount === null || val.paid_amount === undefined || val.paid_amount <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Partial payment requires a positive paid_amount (> 0).",
        });
      }
    } else if (val.payment_mode === "UDHAAR") {
      if (val.paid_amount !== null && val.paid_amount !== undefined && val.paid_amount > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Full Udhaar sale cannot include a positive paid_amount; use PARTIAL instead.",
        });
      }
    } else if (val.payment_mode === "CASH" || val.payment_mode === "UPI") {
      if (val.paid_amount !== null && val.paid_amount !== undefined && val.paid_amount <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${val.payment_mode} payment requires paid_amount > 0.`,
        });
      }
    }
  });
export type SaleCommitRequest = z.infer<typeof SaleCommitRequestSchema>;

export const UdhaarPaymentCommitRequestSchema = z.object({
  client_request_id: requiredTrimmed(4, 100),
  customer_name: requiredTrimmed(1, 100),
  amount: moneySchema.refine((v) => v > 0, "amount must be > 0"),
  payment_mode: z.enum(["CASH", "UPI"]).default("CASH"),
  raw_voice_text: z.string().max(500).default(""),
  note: z.string().max(200).default(""),
});
export type UdhaarPaymentCommitRequest = z.infer<typeof UdhaarPaymentCommitRequestSchema>;

export const RestockCommitRequestSchema = z.object({
  client_request_id: requiredTrimmed(4, 100),
  items: z.array(CommitItemInputSchema).min(1),
  payment_mode: z.enum(["CASH", "UPI"]).default("CASH"),
  raw_voice_text: z.string().max(500).default(""),
  note: z.string().max(200).default(""),
});
export type RestockCommitRequest = z.infer<typeof RestockCommitRequestSchema>;

export const ExpenseCreateRequestSchema = z.object({
  client_request_id: requiredTrimmed(4, 100),
  title: requiredTrimmed(1, 120),
  category: z.string().max(60).default("Shop Operations"),
  amount: moneySchema.refine((v) => v > 0, "amount must be > 0"),
  payment_mode: z.enum(["CASH", "UPI"]).default("CASH"),
  raw_voice_text: z.string().max(500).default(""),
});
export type ExpenseCreateRequest = z.infer<typeof ExpenseCreateRequestSchema>;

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

export const DemoResetRequestSchema = z.object({
  confirm_phrase: z.literal("RESET DEMO DATA"),
  force: z.boolean().default(false),
});

export interface DemoResetOut {
  reset: boolean;
  message: string;
  products_seeded: number;
  customers_seeded: number;
}

export const VoiceParseRequestSchema = z.object({
  text: z.string().min(1).max(500),
  language: z.string().max(20).default("en-IN"),
  input_mode: z.enum(["VOICE", "MANUAL_TEXT"]).default("VOICE"),
});
export type VoiceParseRequest = z.infer<typeof VoiceParseRequestSchema>;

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
  input_mode: InputMode;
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
  answer_text: string;
  warnings: string[];
  raw_text: string;
}
