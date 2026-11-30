"""End-to-end FastAPI endpoint tests for VoiceLedger AI."""

from pathlib import Path
import tempfile

from fastapi.testclient import TestClient
import pytest

import app.main as main_module
from app.seed import seed_demo_data


@pytest.fixture()
def api_client(monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, Path]:
    tmp_dir = Path(tempfile.mkdtemp())
    db_path = tmp_dir / "api_test.db"
    seed_demo_data(db_path=db_path)
    monkeypatch.setattr(main_module, "DB_PATH", db_path)
    monkeypatch.setattr(main_module, "AUTO_SEED_DEMO", False)
    with TestClient(main_module.app) as client:
        yield client, db_path


def test_health_and_root(api_client: tuple[TestClient, Path]) -> None:
    client, _ = api_client
    r_root = client.get("/")
    assert r_root.status_code == 200
    assert r_root.json()["status"] == "ok"

    r_health = client.get("/health")
    assert r_health.status_code == 200
    data = r_health.json()
    assert data["status"] == "ok"
    assert data["counts"]["products"] == 12
    assert data["counts"]["customers"] == 5


def test_products_crud_and_stock_addition(api_client: tuple[TestClient, Path]) -> None:
    client, _ = api_client

    r_list = client.get("/products")
    assert r_list.status_code == 200
    products = r_list.json()
    assert len(products) == 12

    # Create product
    r_create = client.post(
        "/products",
        json={
            "name": "Basmati Rice",
            "aliases": "basmati,chawal",
            "category": "Grains",
            "unit": "kg",
            "cost_price": 95,
            "selling_price": 120,
            "stock_qty": 15,
            "low_stock_threshold": 5,
        },
    )
    assert r_create.status_code == 201
    created = r_create.json()
    assert created["name"] == "Basmati Rice"
    assert created["margin_per_unit"] == 25.0
    assert created["is_low_stock"] is False

    # Duplicate product -> 409
    r_dup = client.post(
        "/products",
        json={
            "name": "basmati rice",
            "cost_price": 95,
            "selling_price": 120,
        },
    )
    assert r_dup.status_code == 409

    # Update product pricing & threshold
    r_patch = client.patch(
        f"/products/{created['id']}",
        json={"selling_price": 130, "low_stock_threshold": 20},
    )
    assert r_patch.status_code == 200
    patched = r_patch.json()
    assert patched["selling_price"] == 130.0
    assert patched["margin_per_unit"] == 35.0
    assert patched["is_low_stock"] is True

    # Add stock via POST /products/{id}/stock
    r_stock = client.post(
        f"/products/{created['id']}/stock",
        json={"quantity": 10, "cost_price": 98, "note": "Fresh arrival"},
    )
    assert r_stock.status_code == 200
    stocked = r_stock.json()
    assert stocked["stock_qty"] == 25.0
    assert stocked["cost_price"] == 98.0
    assert stocked["is_low_stock"] is False

    # Missing product -> 404
    assert client.patch("/products/99999", json={"selling_price": 10}).status_code == 404
    assert client.post("/products/99999/stock", json={"quantity": 5}).status_code == 404


def test_customers_and_history_endpoints(api_client: tuple[TestClient, Path]) -> None:
    client, _ = api_client

    r_list = client.get("/customers")
    assert r_list.status_code == 200
    customers = r_list.json()
    assert len(customers) == 5

    r_create = client.post(
        "/customers",
        json={"name": "Kavitha", "phone": "9988776655"},
    )
    assert r_create.status_code == 201
    created = r_create.json()
    assert created["name"] == "Kavitha"
    assert created["total_udhaar"] == 0.0

    # Duplicate customer -> 409
    assert (
        client.post("/customers", json={"name": "kavitha", "phone": ""}).status_code == 409
    )

    # Customer history for existing customer with transactions
    ramesh = next(c for c in customers if c["name"] == "Ramesh")
    r_hist = client.get(f"/customers/{ramesh['id']}/history")
    assert r_hist.status_code == 200
    hist = r_hist.json()
    assert hist["customer"]["name"] == "Ramesh"
    assert len(hist["ledger_entries"]) >= 2
    assert hist["ledger_entries"][0]["customer_name"] == "Ramesh"
    assert len(hist["transactions"]) >= 2

    # Missing customer -> 404
    assert client.get("/customers/99999/history").status_code == 404


def test_udhaar_ledger_and_transactions_endpoints(api_client: tuple[TestClient, Path]) -> None:
    client, _ = api_client

    r_ledger = client.get("/udhaar/ledger?limit=5&offset=0")
    assert r_ledger.status_code == 200
    entries = r_ledger.json()
    assert len(entries) >= 1
    assert all(e.get("customer_name") for e in entries)

    r_txs = client.get("/transactions?limit=5&offset=0")
    assert r_txs.status_code == 200
    txs = r_txs.json()
    assert len(txs) == 5

    # Filtered by type
    r_restock = client.get("/transactions?type=RESTOCK")
    assert r_restock.status_code == 200
    assert all(tx["type"] == "RESTOCK" for tx in r_restock.json())

    # Invalid type -> 400
    assert client.get("/transactions?type=INVALID").status_code == 400

    # Single transaction
    tx_id = txs[0]["id"]
    r_one = client.get(f"/transactions/{tx_id}")
    assert r_one.status_code == 200
    assert r_one.json()["id"] == tx_id

    # Missing transaction -> 404
    assert client.get("/transactions/999999").status_code == 404


def test_dashboard_summary_and_insights_reflect_real_db_mutations(
    api_client: tuple[TestClient, Path],
) -> None:
    client, _ = api_client

    summary_before = client.get("/dashboard/summary?days=7").json()
    products = client.get("/products").json()
    rice = next(p for p in products if p["name"] == "Rice (Sona Masoori)")

    # Commit a new UPI sale
    r_sale = client.post(
        "/sales/commit",
        json={
            "client_request_id": "api-sale-upi-1",
            "payment_mode": "UPI",
            "items": [{"product_id": rice["id"], "quantity": 5}],
            "notes": "API integration test sale",
        },
    )
    assert r_sale.status_code == 200
    sale = r_sale.json()
    assert sale["total_amount"] == 300.0
    assert sale["estimated_profit"] == 60.0

    # Record a new expense
    r_exp = client.post(
        "/expenses",
        json={
            "client_request_id": "api-exp-1",
            "title": "Packaging Bags",
            "category": "Shop Operations",
            "amount": 40,
            "payment_mode": "CASH",
        },
    )
    assert r_exp.status_code == 200

    summary_after = client.get("/dashboard/summary?days=7").json()
    assert summary_after["today_sales"] == pytest.approx(summary_before["today_sales"] + 300.0)
    assert summary_after["today_gross_profit"] == pytest.approx(
        summary_before["today_gross_profit"] + 60.0
    )
    assert summary_after["today_expenses"] == pytest.approx(summary_before["today_expenses"] + 40.0)
    assert summary_after["today_net_profit"] == pytest.approx(
        summary_before["today_net_profit"] + 20.0
    )
    assert summary_after["upi_total"] == pytest.approx(summary_before["upi_total"] + 300.0)

    r_ins = client.get("/growth/insights")
    assert r_ins.status_code == 200
    ins = r_ins.json()
    assert len(ins["best_sellers"]) >= 1
    assert len(ins["low_stock_items"]) >= 1
    assert len(ins["pending_dues"]) >= 1
    assert ins["spoken_summary"]


def test_voice_parse_multilingual_query_and_non_mutation(
    api_client: tuple[TestClient, Path],
) -> None:
    client, _ = api_client

    before_txs = client.get("/transactions?limit=500").json()
    before_products = client.get("/products").json()
    before_customers = client.get("/customers").json()

    # Sale parse returns editable draft without writing to DB
    r_sale_draft = client.post(
        "/voice/parse",
        json={
            "text": "Ramesh ko 2 kilo chawal aur 1 litre tel diya, 150 UPI diya baaki udhaar",
            "language": "en-IN",
            "input_mode": "VOICE",
        },
    )
    assert r_sale_draft.status_code == 200
    draft = r_sale_draft.json()
    assert draft["intent"] == "SALE"
    assert draft["needs_confirmation"] is True
    assert draft["answer_text"] == ""
    assert draft["total_amount"] == 265.0

    # Query parse returns live SQLite answer_text without mutating DB
    r_query = client.post(
        "/voice/parse",
        json={
            "text": "Ivattina laabha eshtu?",
            "language": "kn-IN",
            "input_mode": "VOICE",
        },
    )
    assert r_query.status_code == 200
    q_data = r_query.json()
    assert q_data["intent"] == "QUERY"
    assert q_data["needs_confirmation"] is False
    assert isinstance(q_data["answer_text"], str)
    assert "Today's sales:" in q_data["answer_text"]

    # Confirm DB unchanged after parsing
    assert len(client.get("/transactions?limit=500").json()) == len(before_txs)
    assert client.get("/products").json() == before_products
    assert client.get("/customers").json() == before_customers

    # Whitespace-only text rejected
    assert (
        client.post(
            "/voice/parse",
            json={"text": "   ", "language": "en-IN", "input_mode": "MANUAL_TEXT"},
        ).status_code
        == 422
    )


def test_demo_reset_endpoint_requires_explicit_confirmation(
    api_client: tuple[TestClient, Path],
) -> None:
    client, _ = api_client

    # force=false rejected with 400
    r_no_force = client.post(
        "/demo/reset",
        json={"confirm_phrase": "RESET DEMO DATA", "force": False},
    )
    assert r_no_force.status_code == 400

    # Invalid phrase rejected with 422
    r_bad_phrase = client.post(
        "/demo/reset",
        json={"confirm_phrase": "WRONG", "force": True},
    )
    assert r_bad_phrase.status_code == 422

    # Valid reset restores seeded demo counts
    client.post(
        "/customers",
        json={"name": "TemporaryCustomer", "phone": "9000000000"},
    )
    r_reset = client.post(
        "/demo/reset",
        json={"confirm_phrase": "RESET DEMO DATA", "force": True},
    )
    assert r_reset.status_code == 200
    body = r_reset.json()
    assert body["reset"] is True
    assert body["products_seeded"] == 12
    assert body["customers_seeded"] == 5
    assert len(client.get("/customers").json()) == 5


def test_all_public_business_endpoints_accessible_without_auth_header(
    api_client: tuple[TestClient, Path],
) -> None:
    """Verify no accidental 401 auth gate blocks local kirana dashboard/API endpoints."""
    client, _ = api_client

    for endpoint in [
        "/",
        "/health",
        "/dashboard/summary?days=7",
        "/growth/insights",
        "/products",
        "/customers",
        "/customers/1/history",
        "/udhaar/ledger?limit=100",
        "/transactions?limit=100",
        "/transactions/1",
        "/expenses?limit=100",
    ]:
        res = client.get(endpoint)
        assert res.status_code == 200, f"{endpoint} returned {res.status_code}: {res.text}"

    r_voice = client.post(
        "/voice/parse",
        json={"text": "today total sales", "language": "en-IN", "input_mode": "MANUAL_TEXT"},
    )
    assert r_voice.status_code == 200

