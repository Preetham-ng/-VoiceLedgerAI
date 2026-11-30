"""FastAPI application entry point for VoiceLedger AI."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Path as FastAPIPath, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import (
    APP_DESCRIPTION,
    APP_NAME,
    APP_VERSION,
    AUTO_SEED_DEMO,
    DB_PATH,
    SUPPORTED_LANGUAGES,
)
from app.database import get_connection, init_db
from app.models import (
    CustomerCreate,
    CustomerHistoryOut,
    CustomerOut,
    DashboardSummaryOut,
    DemoResetOut,
    DemoResetRequest,
    ExpenseCreateRequest,
    ExpenseOut,
    GrowthInsightsOut,
    ProductCreate,
    ProductOut,
    ProductStockAdd,
    ProductUpdate,
    RestockCommitRequest,
    SaleCommitRequest,
    TransactionDraft,
    TransactionOut,
    UdhaarLedgerEntryOut,
    UdhaarPaymentCommitRequest,
    VoiceParseRequest,
)
from app.seed import seed_demo_data
from app.services.ledger_service import (
    LedgerConflictError,
    LedgerError,
    LedgerNotFoundError,
    LedgerValidationError,
    add_product_stock,
    answer_query,
    commit_restock,
    commit_sale,
    commit_udhaar_payment,
    create_customer,
    create_product,
    get_customer_history,
    get_dashboard_summary,
    get_growth_insights,
    get_transaction_by_id,
    list_customers,
    list_expenses,
    list_products,
    list_transactions,
    list_udhaar_ledger,
    record_expense,
    update_product,
)
from app.services.nlu_engine import load_catalog, parse_command


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite schema and optionally seed demo data if database is empty."""
    init_db(DB_PATH)
    if AUTO_SEED_DEMO:
        seed_demo_data(force_reset=False, db_path=DB_PATH)
    yield


app = FastAPI(
    title=APP_NAME,
    description=APP_DESCRIPTION,
    version=APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(LedgerValidationError)
async def handle_validation_error(
    _request: Request, exc: LedgerValidationError
) -> JSONResponse:
    return JSONResponse(status_code=400, content={"detail": str(exc)})


@app.exception_handler(LedgerNotFoundError)
async def handle_not_found_error(
    _request: Request, exc: LedgerNotFoundError
) -> JSONResponse:
    return JSONResponse(status_code=404, content={"detail": str(exc)})


@app.exception_handler(LedgerConflictError)
async def handle_conflict_error(
    _request: Request, exc: LedgerConflictError
) -> JSONResponse:
    return JSONResponse(status_code=409, content={"detail": str(exc)})


@app.exception_handler(LedgerError)
async def handle_ledger_error(_request: Request, exc: LedgerError) -> JSONResponse:
    return JSONResponse(status_code=500, content={"detail": str(exc)})


@app.exception_handler(Exception)
async def handle_unexpected_error(_request: Request, _exc: Exception) -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error."},
    )


@app.get("/")
def root() -> dict[str, object]:
    """Return service metadata."""
    return {
        "app": APP_NAME,
        "description": APP_DESCRIPTION,
        "version": APP_VERSION,
        "status": "ok",
    }


@app.get("/health")
def health() -> dict[str, object]:
    """Return backend health status, supported languages, and SQLite record counts."""
    conn = get_connection(DB_PATH)
    try:
        counts = {
            "products": int(conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]),
            "customers": int(conn.execute("SELECT COUNT(*) FROM customers").fetchone()[0]),
            "transactions": int(
                conn.execute("SELECT COUNT(*) FROM transactions").fetchone()[0]
            ),
            "expenses": int(conn.execute("SELECT COUNT(*) FROM expenses").fetchone()[0]),
        }
    finally:
        conn.close()

    return {
        "status": "ok",
        "app": APP_NAME,
        "version": APP_VERSION,
        "supported_languages": list(SUPPORTED_LANGUAGES),
        "counts": counts,
    }


@app.post("/voice/parse", response_model=TransactionDraft)
def voice_parse(payload: VoiceParseRequest) -> TransactionDraft:
    """Parse an English, Hinglish, Hindi, or Kannada command into a draft without saving."""
    products, customers = load_catalog(DB_PATH)
    draft = parse_command(
        text=payload.text,
        language=payload.language,
        input_mode=payload.input_mode,
        db_path=DB_PATH,
        products=products,
        customers=customers,
    )
    if draft.intent == "QUERY":
        answer = answer_query(draft.raw_text, db_path=DB_PATH) or ""
        draft.answer_text = answer
        if answer:
            draft.spoken_prompt = answer
    elif draft.answer_text is None:
        draft.answer_text = ""
    return draft


@app.get("/dashboard/summary", response_model=DashboardSummaryOut)
def dashboard_summary(
    days: int = Query(default=7, ge=1, le=365),
) -> DashboardSummaryOut:
    """Return live dashboard sales, profit, expense, Udhaar, and stock summary."""
    return get_dashboard_summary(days=days, db_path=DB_PATH)


@app.get("/growth/insights", response_model=GrowthInsightsOut)
def growth_insights() -> GrowthInsightsOut:
    """Return actionable best-seller, low-stock, and Udhaar recovery insights."""
    return get_growth_insights(db_path=DB_PATH)


@app.get("/products", response_model=list[ProductOut])
def get_products() -> list[ProductOut]:
    """List all catalog products with stock status and margin."""
    return list_products(db_path=DB_PATH)


@app.post("/products", response_model=ProductOut, status_code=201)
def post_product(payload: ProductCreate) -> ProductOut:
    """Create a new catalog product."""
    return create_product(payload, db_path=DB_PATH)


@app.patch("/products/{product_id}", response_model=ProductOut)
def patch_product(
    payload: ProductUpdate,
    product_id: int = FastAPIPath(..., gt=0),
) -> ProductOut:
    """Update product pricing, metadata, or low-stock threshold."""
    return update_product(product_id, payload, db_path=DB_PATH)


@app.post("/products/{product_id}/stock", response_model=ProductOut)
def post_product_stock(
    payload: ProductStockAdd,
    product_id: int = FastAPIPath(..., gt=0),
) -> ProductOut:
    """Atomically add stock to a product via a RESTOCK transaction."""
    return add_product_stock(product_id, payload, db_path=DB_PATH)


@app.get("/customers", response_model=list[CustomerOut])
def get_customers() -> list[CustomerOut]:
    """List all customers ordered by pending Udhaar balance."""
    return list_customers(db_path=DB_PATH)


@app.post("/customers", response_model=CustomerOut, status_code=201)
def post_customer(payload: CustomerCreate) -> CustomerOut:
    """Register a new customer."""
    return create_customer(payload, db_path=DB_PATH)


@app.get("/customers/{customer_id}/history", response_model=CustomerHistoryOut)
def customer_history(
    customer_id: int = FastAPIPath(..., gt=0),
) -> CustomerHistoryOut:
    """Fetch Udhaar ledger entries and transaction history for a customer."""
    return get_customer_history(customer_id, db_path=DB_PATH)


@app.get("/udhaar/ledger", response_model=list[UdhaarLedgerEntryOut])
def get_udhaar_ledger(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[UdhaarLedgerEntryOut]:
    """List recent Udhaar credit and repayment ledger entries."""
    return list_udhaar_ledger(limit=limit, offset=offset, db_path=DB_PATH)


@app.get("/transactions", response_model=list[TransactionOut])
def get_transactions(
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    type: str | None = Query(default=None),
) -> list[TransactionOut]:
    """List committed transactions with optional type filter and pagination."""
    return list_transactions(limit=limit, offset=offset, tx_type=type, db_path=DB_PATH)


@app.get("/transactions/{transaction_id}", response_model=TransactionOut)
def get_transaction(
    transaction_id: int = FastAPIPath(..., gt=0),
) -> TransactionOut:
    """Fetch a single committed transaction by ID."""
    tx = get_transaction_by_id(transaction_id, db_path=DB_PATH)
    if tx is None:
        raise LedgerNotFoundError(f"Transaction {transaction_id} not found.")
    return tx


@app.post("/sales/commit", response_model=TransactionOut)
def sales_commit(payload: SaleCommitRequest) -> TransactionOut:
    """Validate and atomically commit a multi-item counter sale."""
    return commit_sale(payload, db_path=DB_PATH)


@app.post("/udhaar/payment", response_model=TransactionOut)
def udhaar_payment(payload: UdhaarPaymentCommitRequest) -> TransactionOut:
    """Validate and atomically record a customer Udhaar repayment."""
    return commit_udhaar_payment(payload, db_path=DB_PATH)


@app.post("/restock/commit", response_model=TransactionOut)
def restock_commit(payload: RestockCommitRequest) -> TransactionOut:
    """Validate and atomically record inventory restocking."""
    return commit_restock(payload, db_path=DB_PATH)


@app.get("/expenses", response_model=list[ExpenseOut])
def get_expenses(
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[ExpenseOut]:
    """List recent daily shop operating expenses."""
    return list_expenses(limit=limit, db_path=DB_PATH, offset=offset)


@app.post("/expenses", response_model=ExpenseOut)
def create_expense(payload: ExpenseCreateRequest) -> ExpenseOut:
    """Validate and atomically record a daily shop operating expense."""
    return record_expense(payload, db_path=DB_PATH)


@app.post("/demo/reset", response_model=DemoResetOut)
def demo_reset(payload: DemoResetRequest) -> DemoResetOut:
    """Reset the SQLite database back to seeded Indian kirana demo data on explicit confirmation."""
    if not payload.force:
        raise LedgerValidationError("Demo reset requires force=true confirmation.")
    result = seed_demo_data(force_reset=True, db_path=DB_PATH)
    return DemoResetOut(
        reset=True,
        message="Demo kirana shop data has been reset.",
        products_seeded=int(result["products"]),
        customers_seeded=int(result.get("customers", 0)),
    )
