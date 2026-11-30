"""Pydantic request and response models for VoiceLedger AI."""

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import math
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    BeforeValidator,
    Field,
    PlainSerializer,
    field_validator,
    model_validator,
)

MONEY_QUANT = Decimal("0.01")
QTY_QUANT = Decimal("0.001")


def _parse_decimal(value: object) -> Decimal:
    """Parse numeric inputs safely without floating-point drift."""
    if isinstance(value, bool):
        raise ValueError("Boolean is not a valid numeric value.")
    if isinstance(value, Decimal):
        dec = value
    elif isinstance(value, int):
        dec = Decimal(value)
    elif isinstance(value, float):
        if not math.isfinite(value):
            raise ValueError("Non-finite numeric value is not allowed.")
        dec = Decimal(str(value))
    elif isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            raise ValueError("Empty string is not a valid numeric value.")
        try:
            dec = Decimal(stripped)
        except InvalidOperation as exc:
            raise ValueError(f"Invalid decimal value: {value!r}") from exc
    else:
        raise ValueError(f"Unsupported numeric type: {type(value).__name__}")

    if not dec.is_finite():
        raise ValueError("Non-finite numeric value is not allowed.")
    return dec


def to_money(value: object) -> Decimal:
    """Convert a value to a 2-decimal Decimal rounded with ROUND_HALF_UP."""
    return _parse_decimal(value).quantize(MONEY_QUANT, rounding=ROUND_HALF_UP)


def to_qty(value: object) -> Decimal:
    """Convert a value to a 3-decimal Decimal quantity rounded with ROUND_HALF_UP."""
    return _parse_decimal(value).quantize(QTY_QUANT, rounding=ROUND_HALF_UP)


def to_paise(value: object) -> int:
    """Convert a rupee amount into integer paise."""
    return int((to_money(value) * 100).to_integral_value(rounding=ROUND_HALF_UP))


def from_paise(paise: int) -> Decimal:
    """Convert integer paise back into a 2-decimal rupee Decimal."""
    return (Decimal(paise) / Decimal(100)).quantize(MONEY_QUANT, rounding=ROUND_HALF_UP)


def _strip_required(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Field cannot be empty or whitespace only.")
    return cleaned


MoneyDecimal = Annotated[
    Decimal,
    BeforeValidator(to_money),
    PlainSerializer(lambda v: float(v), return_type=float),
]
QtyDecimal = Annotated[
    Decimal,
    BeforeValidator(to_qty),
    PlainSerializer(lambda v: float(v), return_type=float),
]

PaymentMode = Literal["CASH", "UPI", "UDHAAR", "PARTIAL"]
ExpensePaymentMode = Literal["CASH", "UPI"]
TransactionType = Literal["SALE", "UDHAAR_PAYMENT", "RESTOCK"]
InputMode = Literal["VOICE", "MANUAL_TEXT"]
VoiceIntent = Literal[
    "SALE",
    "UDHAAR_PAYMENT",
    "RESTOCK",
    "EXPENSE",
    "PRICE_UPDATE",
    "QUERY",
    "UNKNOWN",
]


# --- Product & Inventory Models ---


class ProductCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    aliases: str = Field(default="", max_length=300)
    category: str = Field(default="Groceries", max_length=60)
    unit: str = Field(default="pcs", max_length=20)
    cost_price: MoneyDecimal = Field(..., ge=0)
    selling_price: MoneyDecimal = Field(..., ge=0)
    stock_qty: QtyDecimal = Field(default=Decimal("0.000"), ge=0)
    low_stock_threshold: QtyDecimal = Field(default=Decimal("5.000"), ge=0)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _strip_required(v)


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    aliases: str | None = Field(default=None, max_length=300)
    category: str | None = Field(default=None, max_length=60)
    unit: str | None = Field(default=None, max_length=20)
    cost_price: MoneyDecimal | None = Field(default=None, ge=0)
    selling_price: MoneyDecimal | None = Field(default=None, ge=0)
    low_stock_threshold: QtyDecimal | None = Field(default=None, ge=0)

    @field_validator("name")
    @classmethod
    def validate_optional_name(cls, v: str | None) -> str | None:
        return _strip_required(v) if v is not None else None


class ProductStockAdd(BaseModel):
    quantity: QtyDecimal = Field(..., gt=0)
    cost_price: MoneyDecimal | None = Field(default=None, ge=0)
    client_request_id: str | None = Field(default=None, min_length=4, max_length=100)
    note: str = Field(default="", max_length=200)

    @field_validator("client_request_id")
    @classmethod
    def validate_optional_request_id(cls, v: str | None) -> str | None:
        return _strip_required(v) if v is not None else None


class ProductOut(BaseModel):
    id: int
    name: str
    aliases: str
    category: str
    unit: str
    cost_price: MoneyDecimal
    selling_price: MoneyDecimal
    stock_qty: QtyDecimal
    low_stock_threshold: QtyDecimal
    is_low_stock: bool
    margin_per_unit: MoneyDecimal
    created_at: str
    updated_at: str


# --- Customer & Udhaar Ledger Models ---


class CustomerCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    phone: str = Field(default="", max_length=20)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _strip_required(v)


class CustomerOut(BaseModel):
    id: int
    name: str
    phone: str
    total_udhaar: MoneyDecimal
    created_at: str
    updated_at: str


class UdhaarLedgerEntryOut(BaseModel):
    id: int
    customer_id: int
    customer_name: str | None = None
    transaction_id: int | None
    entry_type: Literal["UDHAAR_ADDED", "REPAYMENT"]
    amount: MoneyDecimal
    balance_after: MoneyDecimal
    payment_mode: str
    note: str
    created_at: str


class CustomerHistoryOut(BaseModel):
    customer: CustomerOut
    ledger_entries: list[UdhaarLedgerEntryOut]
    transactions: list["TransactionOut"]


# --- Transaction & Commit Models ---


class CommitItemInput(BaseModel):
    product_id: int = Field(..., gt=0)
    quantity: QtyDecimal = Field(..., gt=0)
    unit_price: MoneyDecimal | None = Field(default=None, ge=0)
    cost_price: MoneyDecimal | None = Field(default=None, ge=0)


class SaleCommitRequest(BaseModel):
    client_request_id: str = Field(..., min_length=4, max_length=100)
    customer_name: str | None = Field(default=None, max_length=100)
    payment_mode: PaymentMode = "CASH"
    paid_amount: MoneyDecimal | None = Field(default=None, ge=0)
    items: list[CommitItemInput] = Field(..., min_length=1)
    raw_voice_text: str = Field(default="", max_length=500)
    notes: str = Field(default="", max_length=300)

    @field_validator("client_request_id")
    @classmethod
    def validate_request_id(cls, v: str) -> str:
        return _strip_required(v)

    @field_validator("customer_name")
    @classmethod
    def normalize_customer_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_payment_and_customer(self) -> "SaleCommitRequest":
        if self.payment_mode in ("UDHAAR", "PARTIAL") and not self.customer_name:
            raise ValueError("Customer name is required for Udhaar or Partial payment.")

        if self.payment_mode == "PARTIAL":
            if self.paid_amount is None or self.paid_amount <= Decimal("0.00"):
                raise ValueError("Partial payment requires a positive paid_amount (> 0).")
        elif self.payment_mode == "UDHAAR":
            if self.paid_amount is not None and self.paid_amount > Decimal("0.00"):
                raise ValueError(
                    "Full Udhaar sale cannot include a positive paid_amount; use PARTIAL instead."
                )
        elif self.payment_mode in ("CASH", "UPI"):
            if self.paid_amount is not None and self.paid_amount <= Decimal("0.00"):
                raise ValueError(f"{self.payment_mode} payment requires paid_amount > 0.")
        return self


class UdhaarPaymentCommitRequest(BaseModel):
    client_request_id: str = Field(..., min_length=4, max_length=100)
    customer_name: str = Field(..., min_length=1, max_length=100)
    amount: MoneyDecimal = Field(..., gt=0)
    payment_mode: ExpensePaymentMode = "CASH"
    raw_voice_text: str = Field(default="", max_length=500)
    note: str = Field(default="", max_length=200)

    @field_validator("client_request_id", "customer_name")
    @classmethod
    def validate_required_text(cls, v: str) -> str:
        return _strip_required(v)


class RestockCommitRequest(BaseModel):
    client_request_id: str = Field(..., min_length=4, max_length=100)
    items: list[CommitItemInput] = Field(..., min_length=1)
    payment_mode: ExpensePaymentMode = "CASH"
    raw_voice_text: str = Field(default="", max_length=500)
    note: str = Field(default="", max_length=200)

    @field_validator("client_request_id")
    @classmethod
    def validate_request_id(cls, v: str) -> str:
        return _strip_required(v)


class TransactionItemOut(BaseModel):
    id: int
    product_id: int
    product_name: str
    unit: str
    quantity: QtyDecimal
    unit_price: MoneyDecimal
    cost_price: MoneyDecimal
    line_total: MoneyDecimal


class TransactionOut(BaseModel):
    id: int
    client_request_id: str | None
    type: TransactionType
    customer_id: int | None
    customer_name: str | None
    total_amount: MoneyDecimal
    paid_amount: MoneyDecimal
    udhaar_amount: MoneyDecimal
    payment_mode: PaymentMode
    estimated_profit: MoneyDecimal
    raw_voice_text: str
    notes: str
    created_at: str
    items: list[TransactionItemOut] = Field(default_factory=list)
    idempotent_replay: bool = False


# --- Expense Models ---


class ExpenseCreateRequest(BaseModel):
    client_request_id: str = Field(..., min_length=4, max_length=100)
    title: str = Field(..., min_length=1, max_length=120)
    category: str = Field(default="Shop Operations", max_length=60)
    amount: MoneyDecimal = Field(..., gt=0)
    payment_mode: ExpensePaymentMode = "CASH"
    raw_voice_text: str = Field(default="", max_length=500)

    @field_validator("client_request_id", "title")
    @classmethod
    def validate_required_text(cls, v: str) -> str:
        return _strip_required(v)


class ExpenseOut(BaseModel):
    id: int
    client_request_id: str | None
    title: str
    category: str
    amount: MoneyDecimal
    payment_mode: ExpensePaymentMode
    raw_voice_text: str
    created_at: str
    idempotent_replay: bool = False


# --- Dashboard & Business Growth AI Models ---


class DailyMetricOut(BaseModel):
    date: str
    sales_revenue: MoneyDecimal
    gross_profit: MoneyDecimal
    expenses: MoneyDecimal
    net_profit: MoneyDecimal


class DashboardSummaryOut(BaseModel):
    today_sales: MoneyDecimal
    today_gross_profit: MoneyDecimal
    today_expenses: MoneyDecimal
    today_net_profit: MoneyDecimal
    period_sales: MoneyDecimal
    period_gross_profit: MoneyDecimal
    period_expenses: MoneyDecimal
    period_net_profit: MoneyDecimal
    cash_total: MoneyDecimal
    upi_total: MoneyDecimal
    udhaar_added_total: MoneyDecimal
    udhaar_collected_total: MoneyDecimal
    pending_udhaar_total: MoneyDecimal
    low_stock_count: int
    daily_trend: list[DailyMetricOut] = Field(default_factory=list)


class BestSellerOut(BaseModel):
    product_id: int
    product_name: str
    unit: str
    units_sold: QtyDecimal
    revenue: MoneyDecimal
    gross_profit: MoneyDecimal


class LowStockAlertOut(BaseModel):
    product_id: int
    product_name: str
    unit: str
    stock_qty: QtyDecimal
    low_stock_threshold: QtyDecimal
    suggested_reorder_qty: QtyDecimal


class PendingDueCustomerOut(BaseModel):
    customer_id: int
    customer_name: str
    phone: str
    total_udhaar: MoneyDecimal
    last_activity: str


class GrowthActionOut(BaseModel):
    priority: Literal["HIGH", "MEDIUM", "INFO"]
    category: str
    title: str
    description: str


class GrowthInsightsOut(BaseModel):
    best_sellers: list[BestSellerOut] = Field(default_factory=list)
    low_stock_items: list[LowStockAlertOut] = Field(default_factory=list)
    pending_dues: list[PendingDueCustomerOut] = Field(default_factory=list)
    actions: list[GrowthActionOut] = Field(default_factory=list)
    spoken_summary: str


class DemoResetRequest(BaseModel):
    confirm_phrase: Literal["RESET DEMO DATA"]
    force: bool = False


class DemoResetOut(BaseModel):
    reset: bool
    message: str
    products_seeded: int
    customers_seeded: int


# --- Voice NLU Draft & Query Models ---


class VoiceParseRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=500)
    language: str = Field(default="en-IN", max_length=20)
    input_mode: InputMode = "VOICE"

    @field_validator("text")
    @classmethod
    def validate_text(cls, v: str) -> str:
        return _strip_required(v)


class DraftLineItem(BaseModel):
    product_id: int | None = None
    product_name: str
    unit: str = "pcs"
    quantity: QtyDecimal = Field(..., gt=0)
    unit_price: MoneyDecimal = Field(default=Decimal("0.00"), ge=0)
    cost_price: MoneyDecimal = Field(default=Decimal("0.00"), ge=0)
    line_total: MoneyDecimal = Field(default=Decimal("0.00"), ge=0)
    available_stock: QtyDecimal = Field(default=Decimal("0.000"), ge=0)
    stock_sufficient: bool = True


class TransactionDraft(BaseModel):
    client_request_id: str
    intent: VoiceIntent
    language: str
    input_mode: InputMode
    confidence: float = Field(default=0.8, ge=0, le=1)
    customer_name: str | None = None
    payment_mode: PaymentMode = "CASH"
    items: list[DraftLineItem] = Field(default_factory=list)
    total_amount: MoneyDecimal = Decimal("0.00")
    paid_amount: MoneyDecimal = Decimal("0.00")
    udhaar_amount: MoneyDecimal = Decimal("0.00")
    repayment_amount: MoneyDecimal = Decimal("0.00")
    expense_title: str | None = None
    expense_category: str = "Shop Operations"
    expense_amount: MoneyDecimal = Decimal("0.00")
    new_price: MoneyDecimal | None = None
    needs_confirmation: bool = True
    spoken_prompt: str
    answer_text: str = ""
    warnings: list[str] = Field(default_factory=list)
    raw_text: str

    @field_validator("answer_text", mode="before")
    @classmethod
    def normalize_answer_text(cls, v: object) -> str:
        if v is None:
            return ""
        return str(v)
