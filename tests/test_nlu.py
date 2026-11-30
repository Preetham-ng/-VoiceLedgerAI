"""Comprehensive tests for the offline multilingual Kirana NLU engine."""

from pathlib import Path
import sqlite3
import tempfile

import pytest

from app.database import get_connection
from app.seed import seed_demo_data
from app.services.nlu_engine import parse_to_dict


@pytest.fixture()
def demo_db() -> Path:
    tmp_dir = Path(tempfile.mkdtemp())
    db_path = tmp_dir / "nlu_test.db"
    seed_demo_data(db_path=db_path)
    return db_path


def test_hinglish_multi_item_partial_upi_sale(demo_db: Path) -> None:
    draft = parse_to_dict(
        "Ramesh ko 2 kilo chawal aur 1 litre tel diya, 150 UPI diya baaki udhaar",
        language="en-IN",
        db_path=demo_db,
    )
    assert draft["intent"] == "SALE"
    assert draft["customer_name"] == "Ramesh"
    assert draft["payment_mode"] == "PARTIAL"
    assert len(draft["items"]) == 2
    assert draft["items"][0]["product_name"] == "Rice (Sona Masoori)"
    assert draft["items"][0]["quantity"] == 2.0
    assert draft["items"][1]["product_name"] == "Sunflower Oil"
    assert draft["items"][1]["quantity"] == 1.0
    assert draft["total_amount"] == 265.0
    assert draft["paid_amount"] == 150.0
    assert draft["udhaar_amount"] == 115.0
    assert draft["needs_confirmation"] is True


def test_hinglish_multi_item_cash_sale(demo_db: Path) -> None:
    draft = parse_to_dict(
        "3 Parle-G aur 2 Maggi cash sale",
        language="en-IN",
        db_path=demo_db,
    )
    assert draft["intent"] == "SALE"
    assert draft["payment_mode"] == "CASH"
    assert len(draft["items"]) == 2
    assert draft["total_amount"] == 58.0
    assert draft["paid_amount"] == 58.0
    assert draft["udhaar_amount"] == 0.0


def test_hindi_devanagari_multi_item_udhaar_and_numbers(demo_db: Path) -> None:
    draft = parse_to_dict(
        "रमेश को दो किलो चावल और एक लीटर तेल उधार लिख दो",
        language="hi-IN",
        db_path=demo_db,
    )
    assert draft["intent"] == "SALE"
    assert draft["customer_name"] == "Ramesh"
    assert draft["payment_mode"] == "UDHAAR"
    assert len(draft["items"]) == 2
    assert draft["items"][0]["product_name"] == "Rice (Sona Masoori)"
    assert draft["items"][0]["quantity"] == 2.0
    assert draft["items"][1]["product_name"] == "Sunflower Oil"
    assert draft["items"][1]["quantity"] == 1.0
    assert draft["total_amount"] == 265.0
    assert draft["paid_amount"] == 0.0
    assert draft["udhaar_amount"] == 265.0


def test_kannada_script_and_kanglish_multi_item_sales(demo_db: Path) -> None:
    draft_kn = parse_to_dict(
        "ರಮೇಶ್ ಗೆ ಎರಡು ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ಒಂದು ಲೀಟರ್ ಎಣ್ಣೆ ಸಾಲ ಬರೆಯಿರಿ",
        language="kn-IN",
        db_path=demo_db,
    )
    assert draft_kn["intent"] == "SALE"
    assert draft_kn["customer_name"] == "Ramesh"
    assert draft_kn["payment_mode"] == "UDHAAR"
    assert len(draft_kn["items"]) == 2
    assert draft_kn["items"][0]["product_name"] == "Rice (Sona Masoori)"
    assert draft_kn["items"][0]["quantity"] == 2.0
    assert draft_kn["items"][1]["product_name"] == "Sunflower Oil"
    assert draft_kn["total_amount"] == 265.0

    draft_kanglish = parse_to_dict(
        "Lakshmi ge eradu kg akki mattu ardha kg sakkare 100 nagadu baaki saala",
        language="kn-IN",
        db_path=demo_db,
    )
    assert draft_kanglish["intent"] == "SALE"
    assert draft_kanglish["customer_name"] == "Lakshmi"
    assert draft_kanglish["payment_mode"] == "PARTIAL"
    assert len(draft_kanglish["items"]) == 2
    assert draft_kanglish["items"][0]["quantity"] == 2.0
    assert draft_kanglish["items"][1]["quantity"] == 0.5
    assert draft_kanglish["total_amount"] == 143.0
    assert draft_kanglish["paid_amount"] == 100.0
    assert draft_kanglish["udhaar_amount"] == 43.0


def test_unit_conversion_and_fuzzy_matching(demo_db: Path) -> None:
    draft = parse_to_dict(
        "500 gram Ashirvad Aata aur 500 ml oil UPI",
        language="en-IN",
        db_path=demo_db,
    )
    assert draft["intent"] == "SALE"
    assert draft["payment_mode"] == "UPI"
    assert len(draft["items"]) == 2
    assert draft["items"][0]["product_name"] == "Aashirvaad Atta"
    assert draft["items"][0]["quantity"] == 0.5
    assert draft["items"][1]["product_name"] == "Sunflower Oil"
    assert draft["items"][1]["quantity"] == 0.5
    assert draft["total_amount"] == 98.5


def test_udhaar_repayment_intents(demo_db: Path) -> None:
    d1 = parse_to_dict(
        "Suresh ne 300 rupaye UPI se udhaar wapas kiye",
        language="hi-IN",
        db_path=demo_db,
    )
    assert d1["intent"] == "UDHAAR_PAYMENT"
    assert d1["customer_name"] == "Suresh"
    assert d1["repayment_amount"] == 300.0
    assert d1["payment_mode"] == "UPI"
    assert d1["needs_confirmation"] is True

    d2 = parse_to_dict(
        "Ramesh ನೂರು ರೂಪಾಯಿ ಸಾಲ ವಾಪಸ್ ಕೊಟ್ಟರು",
        language="kn-IN",
        db_path=demo_db,
    )
    assert d2["intent"] == "UDHAAR_PAYMENT"
    assert d2["customer_name"] == "Ramesh"
    assert d2["repayment_amount"] == 100.0
    assert d2["payment_mode"] == "CASH"


def test_restock_expense_price_update_and_query(demo_db: Path) -> None:
    restock = parse_to_dict(
        "10 kilo cheeni aur 5 kilo chawal stock mein add karo",
        language="hi-IN",
        db_path=demo_db,
    )
    assert restock["intent"] == "RESTOCK"
    assert len(restock["items"]) == 2
    assert restock["total_amount"] == 620.0  # 10*38 + 5*48

    expense = parse_to_dict(
        "Bijli bill 450 rupaye UPI se kharch hua",
        language="hi-IN",
        db_path=demo_db,
    )
    assert expense["intent"] == "EXPENSE"
    assert expense["expense_amount"] == 450.0
    assert expense["expense_category"] == "Utilities"
    assert expense["payment_mode"] == "UPI"

    price_upd = parse_to_dict(
        "Akki bele 65 rupaayi maadi",
        language="kn-IN",
        db_path=demo_db,
    )
    assert price_upd["intent"] == "PRICE_UPDATE"
    assert price_upd["items"][0]["product_name"] == "Rice (Sona Masoori)"
    assert price_upd["new_price"] == 65.0

    query = parse_to_dict(
        "Ivattina laabha eshtu?",
        language="kn-IN",
        db_path=demo_db,
    )
    assert query["intent"] == "QUERY"
    assert query["needs_confirmation"] is False


def test_unknown_product_and_incomplete_commands_do_not_invent_data(demo_db: Path) -> None:
    # Unknown product: must NOT invent price
    unknown_prod = parse_to_dict(
        "2 kilo xyzmasala cash sale",
        language="en-IN",
        db_path=demo_db,
    )
    assert unknown_prod["intent"] == "SALE"
    assert len(unknown_prod["items"]) == 1
    assert unknown_prod["items"][0]["product_id"] is None
    assert unknown_prod["items"][0]["unit_price"] == 0.0
    assert len(unknown_prod["warnings"]) >= 1

    # Missing customer for udhaar: must NOT invent customer name
    missing_cust = parse_to_dict(
        "2 kilo chawal udhaar",
        language="hi-IN",
        db_path=demo_db,
    )
    assert missing_cust["intent"] == "SALE"
    assert missing_cust["payment_mode"] == "UDHAAR"
    assert missing_cust["customer_name"] is None
    assert any("Customer name is missing" in w for w in missing_cust["warnings"])

    # Missing price for price update: must NOT invent price
    missing_price = parse_to_dict(
        "Chawal ka rate badha do",
        language="hi-IN",
        db_path=demo_db,
    )
    assert missing_price["intent"] == "PRICE_UPDATE"
    assert missing_price["new_price"] is None
    assert any("New price was not detected" in w for w in missing_price["warnings"])

    # Insufficient stock flagged clearly (Toor Dal has 4 kg seeded stock)
    low_stock = parse_to_dict(
        "10 kilo toor dal cash",
        language="en-IN",
        db_path=demo_db,
    )
    assert low_stock["items"][0]["stock_sufficient"] is False
    assert any("Insufficient stock" in w for w in low_stock["warnings"])

    # Gibberish command
    gibberish = parse_to_dict("hello namaste good morning", language="en-IN", db_path=demo_db)
    assert gibberish["intent"] == "UNKNOWN"
    assert gibberish["needs_confirmation"] is False


def test_parsing_never_writes_to_database(demo_db: Path) -> None:
    conn = get_connection(demo_db)
    before = {
        tbl: conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
        for tbl in ("products", "customers", "transactions", "transaction_items", "udhaar_ledger", "expenses")
    }
    before_stock = conn.execute("SELECT SUM(stock_qty) FROM products").fetchone()[0]
    before_udhaar = conn.execute("SELECT SUM(total_udhaar) FROM customers").fetchone()[0]
    conn.close()

    parse_to_dict("Ramesh ko 2 kilo chawal udhaar", db_path=demo_db)
    parse_to_dict("Suresh ne 200 wapas kiye", db_path=demo_db)
    parse_to_dict("Bijli bill 500 kharch", db_path=demo_db)
    parse_to_dict("10 kilo sugar stock mein add karo", db_path=demo_db)

    conn = get_connection(demo_db)
    after = {
        tbl: conn.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
        for tbl in ("products", "customers", "transactions", "transaction_items", "udhaar_ledger", "expenses")
    }
    after_stock = conn.execute("SELECT SUM(stock_qty) FROM products").fetchone()[0]
    after_udhaar = conn.execute("SELECT SUM(total_udhaar) FROM customers").fetchone()[0]
    conn.close()

    assert before == after
    assert before_stock == after_stock
    assert before_udhaar == after_udhaar


def test_english_and_multilingual_commands_and_safe_answer_text(demo_db: Path) -> None:
    from app.models import TransactionDraft

    sale_en = parse_to_dict(
        "Sold 2 kg rice and 1 litre oil to Ramesh on credit",
        language="en-IN",
        db_path=demo_db,
    )
    assert sale_en["intent"] == "SALE"
    assert sale_en["customer_name"] == "Ramesh"
    assert sale_en["payment_mode"] == "UDHAAR"
    assert len(sale_en["items"]) == 2
    assert sale_en["total_amount"] == 265.0

    restock_en = parse_to_dict(
        "Restock 10 kg sugar and 5 kg rice",
        language="en-IN",
        db_path=demo_db,
    )
    assert restock_en["intent"] == "RESTOCK"
    assert len(restock_en["items"]) == 2
    assert restock_en["total_amount"] == 620.0

    price_en = parse_to_dict(
        "Update price of Rice to 65",
        language="en-IN",
        db_path=demo_db,
    )
    assert price_en["intent"] == "PRICE_UPDATE"
    assert price_en["items"][0]["product_name"] == "Rice (Sona Masoori)"
    assert price_en["new_price"] == 65.0

    exp_en = parse_to_dict(
        "Paid 500 for shop rent via UPI",
        language="en-IN",
        db_path=demo_db,
    )
    assert exp_en["intent"] == "EXPENSE"
    assert exp_en["expense_amount"] == 500.0
    assert exp_en["expense_category"] == "Rent"
    assert exp_en["payment_mode"] == "UPI"

    repay_en = parse_to_dict(
        "Ramesh paid back 200 by UPI",
        language="en-IN",
        db_path=demo_db,
    )
    assert repay_en["intent"] == "UDHAAR_PAYMENT"
    assert repay_en["customer_name"] == "Ramesh"
    assert repay_en["repayment_amount"] == 200.0
    assert repay_en["payment_mode"] == "UPI"

    for q_text, q_lang in (
        ("Show today's sales", "en-IN"),
        ("What is today's profit?", "en-IN"),
        ("कौन सा सामान खत्म है?", "hi-IN"),
        ("ಯಾರ ಸಾಲ ಬಾಕಿ ಇದೆ?", "kn-IN"),
    ):
        q = parse_to_dict(q_text, language=q_lang, db_path=demo_db)
        assert q["intent"] == "QUERY"
        assert q["needs_confirmation"] is False

    # Null answer_text must be coerced safely to empty string
    draft_model = TransactionDraft(**{**sale_en, "answer_text": None})
    assert draft_model.answer_text == ""

