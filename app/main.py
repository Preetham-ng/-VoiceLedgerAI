"""FastAPI application entry point for VoiceLedger AI."""

from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Query, Request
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
    ExpenseCreateRequest,
    ExpenseOut,
    RestockCommitRequest,
    SaleCommitRequest,
    TransactionDraft,
    TransactionOut,
    UdhaarPaymentCommitRequest,
    VoiceParseRequest,
)
from app.seed import seed_demo_data
from app.services.ledger_service import (
    LedgerConflictError,
    LedgerError,
    LedgerNotFoundError,
    LedgerValidationError,
    commit_restock,
    commit_sale,
    commit_udhaar_payment,
    list_expenses,
    record_expense,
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
    """Parse a Hindi, Kannada, or Hinglish command into an editable transaction draft."""
    products, customers = load_catalog(DB_PATH)
    return parse_command(
        text=payload.text,
        language=payload.language,
        input_mode=payload.input_mode,
        db_path=DB_PATH,
        products=products,
        customers=customers,
    )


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
def get_expenses(limit: int = Query(default=50, ge=1, le=500)) -> list[ExpenseOut]:
    """List recent daily shop operating expenses."""
    return list_expenses(limit=limit, db_path=DB_PATH)


@app.post("/expenses", response_model=ExpenseOut)
def create_expense(payload: ExpenseCreateRequest) -> ExpenseOut:
    """Validate and atomically record a daily shop operating expense."""
    return record_expense(payload, db_path=DB_PATH)
