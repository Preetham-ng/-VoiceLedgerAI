"""Offline multilingual NLU engine for Hindi, Kannada, and Hinglish kirana commands.

Important design guarantees:
- Read-only during parsing: never writes to SQLite.
- Never invents missing product prices, customer names, or amounts.
- Always produces a structured, editable draft for confirmation before saving.
"""

from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path
import re
from typing import TYPE_CHECKING, Any
import uuid

from app.database import get_connection
from app.services.language_maps import (
    CASH_KEYWORDS,
    CURRENCY_WORDS,
    EXPENSE_CUES,
    ITEM_SEPARATORS_RE,
    NON_CUSTOMER_WORDS,
    PRICE_UPDATE_CUES,
    QUERY_CUES,
    REMAINDER_KEYWORDS,
    REPAYMENT_CUES,
    RESTOCK_CUES,
    SALE_CUES,
    UDHAAR_KEYWORDS,
    UNIT_ALIASES,
    UPI_KEYWORDS,
    normalize_text,
    replace_number_words,
    translate_script_synonyms,
    transliterate_to_latin,
)

if TYPE_CHECKING:
    from app.models import TransactionDraft


@dataclass(frozen=True)
class ProductRecord:
    id: int
    name: str
    aliases: tuple[str, ...]
    unit: str
    cost_price: float
    selling_price: float
    stock_qty: float


@dataclass(frozen=True)
class CustomerRecord:
    id: int
    name: str
    total_udhaar: float


_NUM_RE = r"\d+(?:\.\d+)?"


def load_catalog(
    db_path: Path | None = None,
) -> tuple[list[ProductRecord], list[CustomerRecord]]:
    """Load products and customers read-only from SQLite for matching."""
    conn = get_connection(db_path)
    try:
        prod_rows = conn.execute(
            """
            SELECT id, name, aliases, unit, cost_price, selling_price, stock_qty
            FROM products
            ORDER BY id ASC
            """
        ).fetchall()
        cust_rows = conn.execute(
            """
            SELECT id, name, total_udhaar
            FROM customers
            ORDER BY id ASC
            """
        ).fetchall()
    finally:
        conn.close()

    products = [
        ProductRecord(
            id=int(r["id"]),
            name=str(r["name"]),
            aliases=tuple(
                a.strip().lower()
                for a in str(r["aliases"] or "").split(",")
                if a.strip()
            ),
            unit=str(r["unit"]),
            cost_price=float(r["cost_price"]),
            selling_price=float(r["selling_price"]),
            stock_qty=float(r["stock_qty"]),
        )
        for r in prod_rows
    ]
    customers = [
        CustomerRecord(
            id=int(r["id"]),
            name=str(r["name"]),
            total_udhaar=float(r["total_udhaar"]),
        )
        for r in cust_rows
    ]
    return products, customers


def _contains_any_cue(text_lower: str, cues: tuple[str, ...] | set[str]) -> bool:
    for cue in cues:
        if " " in cue:
            if cue in text_lower:
                return True
        else:
            # Word-boundary check for Latin words; substring check for non-ASCII scripts
            if cue.isascii():
                if re.search(rf"(?<!\w){re.escape(cue)}(?!\w)", text_lower):
                    return True
            elif cue in text_lower:
                return True
    return False


def _clean_phrase(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip(" ,.-:;"))


def _extract_customer_name(
    normalized_text: str,
    customers: list[CustomerRecord],
) -> tuple[str | None, str]:
    """Identify a known or spoken customer name and return (name, text_without_prefix)."""
    text_lower = normalized_text.lower()
    latin_text = transliterate_to_latin(normalized_text)

    # 1. Match existing customers (longest name first)
    for cust in sorted(customers, key=lambda c: len(c.name), reverse=True):
        cname_lower = cust.name.lower()
        if re.search(rf"(?<!\w){re.escape(cname_lower)}(?!\w)", text_lower) or re.search(
            rf"(?<!\w){re.escape(cname_lower)}(?!\w)", latin_text
        ):
            # Strip leading "<Name> ko/ke/ne/ge..." prefix (Latin or Devanagari/Kannada)
            stripped = re.sub(
                rf"^\s*{re.escape(cname_lower)}\s+(?:ko|ke\s+naam\s+pe|ke|ne|ka|ge)\b\s*",
                "",
                normalized_text,
                flags=re.IGNORECASE,
            )
            if stripped == normalized_text:
                stripped = re.sub(
                    rf"\b(?:for|to|from|customer)\s+{re.escape(cname_lower)}\b",
                    " ",
                    normalized_text,
                    flags=re.IGNORECASE,
                )
            if stripped == normalized_text:
                stripped = re.sub(
                    r"^\s*[^\s,\d]+\s+(?:ko|ke\s+naam\s+pe|ke|ne|ka|ge|को|ने|ಗೆ)\s*",
                    "",
                    normalized_text,
                    flags=re.IGNORECASE,
                )
            if stripped == normalized_text:
                stripped = re.sub(
                    rf"\b{re.escape(cname_lower)}\s+(?:ko|ke\s+naam\s+pe|ke|ne|ka|ge)\b",
                    " ",
                    normalized_text,
                    flags=re.IGNORECASE,
                )
            return cust.name, _clean_phrase(stripped)

    # 2. Pattern-based extraction for new customers (Hindi, Kannada, Hinglish, English)
    marker_patterns = [
        r"^\s*([^\s,\d]+(?:\s+[^\s,\d]+)?)\s+(?:ke\s+naam\s+pe|ko|ke|ne|ge|को|ने|ಗೆ)\b\s*",
        r"\b(?:for|to|from|customer)\s+([^\s,\d]+)\b",
    ]
    for idx, pattern in enumerate(marker_patterns):
        match = re.search(pattern, normalized_text, flags=re.IGNORECASE)
        if not match:
            continue
        candidate_raw = match.group(1).strip(" ,.")
        candidate_latin = transliterate_to_latin(candidate_raw).strip()
        words_to_check = [w.lower() for w in candidate_raw.split()] + [
            w.lower() for w in candidate_latin.split()
        ]
        if any(w in NON_CUSTOMER_WORDS for w in words_to_check):
            continue
        if any(w in UNIT_ALIASES for w in words_to_check):
            continue
        # Preserve readable Latin capitalization if transliterated from script, else title-case
        display_name = (
            candidate_raw.title()
            if candidate_raw.isascii()
            else candidate_latin.title() or candidate_raw
        )
        if idx == 0:
            remainder = normalized_text[match.end() :].strip()
            return display_name, _clean_phrase(remainder)
        cleaned = (
            normalized_text[: match.start()] + " " + normalized_text[match.end() :]
        ).strip()
        return display_name, _clean_phrase(cleaned)

    return None, normalized_text


def _split_payment_tail(text: str) -> tuple[str, str]:
    """Separate trailing payment clauses (e.g. '150 UPI diya baaki udhaar') from items."""
    # Look for explicit partial/payment boundary cues after items
    boundary_patterns = [
        r"(?:,|\s)+(?:baaki|baki|rest|remaining|बाकी|ಬಾಕಿ)\b",
        rf"(?:,|\s)+{_NUM_RE}\s*(?:rs|rupaye|rupees|rupaayi|रुपये|ರೂಪಾಯಿ)?\s*(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu|paid|diya|diye|kottu|नकद|यूपीआई|ನಗದು)\b",
        r"(?:,|\s)+(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu|udhaar|udhar|saala|udri|credit|नकद|यूपीआई|उधार|ಸಾಲ|ಉದ್ರಿ|ನಗದು)\b",
    ]
    earliest: int | None = None
    for pat in boundary_patterns:
        m = re.search(pat, text, flags=re.IGNORECASE)
        if m:
            if earliest is None or m.start() < earliest:
                earliest = m.start()

    if earliest is not None and earliest > 0:
        return _clean_phrase(text[:earliest]), _clean_phrase(text[earliest:])
    return text, ""


def _extract_payment_info(
    full_text: str,
    payment_tail: str,
    total_amount: float,
) -> tuple[str, float, float, list[str]]:
    """Determine payment_mode (CASH/UPI/UDHAAR/PARTIAL), paid_amount, udhaar_amount."""
    warnings: list[str] = []
    source = (payment_tail or full_text).lower()
    full_lower = full_text.lower()

    has_cash = _contains_any_cue(full_lower, CASH_KEYWORDS)
    has_upi = _contains_any_cue(full_lower, UPI_KEYWORDS)
    has_udhaar = _contains_any_cue(full_lower, UDHAAR_KEYWORDS)
    has_remainder = _contains_any_cue(full_lower, REMAINDER_KEYWORDS)

    # Extract explicit paid rupee amount from payment tail (or explicit paid phrase)
    explicit_paid: float | None = None
    paid_patterns = [
        rf"(?:paid|diya|diye|kottu|bhara)\s*(?:rs\.?|₹)?\s*({_NUM_RE})",
        rf"({_NUM_RE})\s*(?:rs\.?|rupees|rupaye|rupaayi|रुपये|रुपए|ರೂಪಾಯಿ|₹)?\s*(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu|paid|diya|diye|kottu|नकद|यूपीआई|ನಗದು)",
        rf"(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu)\s*(?:rs\.?|₹)?\s*({_NUM_RE})",
    ]
    search_zone = payment_tail if payment_tail else full_text
    for pat in paid_patterns:
        m = re.search(pat, search_zone, flags=re.IGNORECASE)
        if m:
            explicit_paid = float(m.group(1))
            break

    # If payment_tail has a standalone number alongside cash/upi/currency/paid cues + remainder/udhaar
    if (
        explicit_paid is None
        and payment_tail
        and (has_udhaar or has_remainder)
        and (has_cash or has_upi or _contains_any_cue(payment_tail.lower(), CURRENCY_WORDS))
    ):
        m_num = re.search(rf"\b({_NUM_RE})\b", payment_tail)
        if m_num:
            explicit_paid = float(m_num.group(1))

    if has_udhaar and (explicit_paid is not None and explicit_paid > 0 or (has_remainder and (has_cash or has_upi))):
        payment_mode = "PARTIAL"
    elif explicit_paid is not None and total_amount > 0 and 0 < explicit_paid < total_amount and (has_remainder or has_udhaar):
        payment_mode = "PARTIAL"
    elif has_udhaar:
        payment_mode = "UDHAAR"
    elif has_upi:
        payment_mode = "UPI"
    else:
        payment_mode = "CASH"

    if payment_mode == "PARTIAL":
        if explicit_paid is None:
            paid_amount = 0.0
            udhaar_amount = round(total_amount, 2)
            warnings.append(
                "Partial payment detected, but paid amount was unclear. Please enter the paid amount manually."
            )
        else:
            paid_amount = round(min(explicit_paid, total_amount) if total_amount > 0 else explicit_paid, 2)
            udhaar_amount = round(max(0.0, total_amount - paid_amount), 2)
    elif payment_mode == "UDHAAR":
        paid_amount = 0.0
        udhaar_amount = round(total_amount, 2)
    else:
        paid_amount = round(total_amount, 2)
        udhaar_amount = 0.0

    return payment_mode, paid_amount, udhaar_amount, warnings


def _split_inline_multi_items(chunk: str) -> list[str]:
    """Split chunks like '2 kg rice 1 litre oil' where no separator word was spoken."""
    # Avoid splitting inside decimals (0.5) or price phrases like 'at 50 rupees'
    pattern = re.compile(
        rf"(?<!\d)(?<!\d\.)(?<!\bat\s)(?<!\bfor\s)(?<!@\s)(?=\b{_NUM_RE}\b)",
        flags=re.IGNORECASE,
    )
    parts = [p.strip() for p in pattern.split(chunk) if p.strip()]
    if len(parts) <= 1:
        return [chunk]

    merged: list[str] = []
    for part in parts:
        # Don't split trailing price clause like 'at 60' away from its item
        if merged and re.match(r"^(?:at|for|@|rs|rupees|rupaye|rupaayi)\b", part, flags=re.IGNORECASE):
            merged[-1] = f"{merged[-1]} {part}"
        elif merged and not re.search(r"[a-zA-Z\u0900-\u097F\u0C80-\u0CFF]{2,}", part):
            merged[-1] = f"{merged[-1]} {part}"
        else:
            merged.append(part)
    return merged


def _match_product(
    phrase: str,
    products: list[ProductRecord],
) -> ProductRecord | None:
    """Match a spoken product phrase against inventory names and aliases."""
    cleaned = _clean_phrase(phrase.lower())
    if not cleaned:
        return None

    # Remove action noise words before matching
    noise = {
        "diya", "diye", "liya", "liye", "becha", "bechi", "sold", "sell", "sale",
        "stock", "mein", "me", "add", "karo", "kardo", "haaki", "haki",
        "hakri", "likh", "do", "bareyiri", "maadi", "kharida", "ge",
        "restock", "restocked", "purchase", "purchased", "received", "got",
        "on", "for", "to", "from", "with", "via", "by", "please", "give", "gave",
        "दिया", "लिया", "बेचा", "स्टॉक", "में", "जोड़ो",
        "ಕೊಟ್ಟೆ", "ಮಾರಿದೆ", "ಹಾಕಿ", "ಬರೆಯಿರಿ",
    }
    tokens = [t for t in cleaned.split() if t not in noise and t not in CURRENCY_WORDS]
    query = " ".join(tokens).strip()
    if not query:
        return None

    # 1. Exact name or exact alias match
    for prod in products:
        if query == prod.name.lower() or query in prod.aliases:
            return prod

    # 2. Substring / alias containment (prefer longest matching alias)
    best_prod: ProductRecord | None = None
    best_score = 0.0
    query_tokens = set(query.split())

    for prod in products:
        candidates = [prod.name.lower(), *prod.aliases]
        for cand in candidates:
            if not cand:
                continue
            if cand in query or query in cand:
                score = 0.85 + min(0.14, len(cand) / 100.0)
                if score > best_score:
                    best_score = score
                    best_prod = prod
            cand_tokens = set(cand.split())
            overlap = query_tokens & cand_tokens
            if overlap:
                score = len(overlap) / max(len(query_tokens), len(cand_tokens))
                if score > best_score and score >= 0.5:
                    best_score = score
                    best_prod = prod

    if best_prod is not None and best_score >= 0.65:
        return best_prod

    # 3. Fuzzy match (SequenceMatcher) for STT spelling variations
    fuzzy_best: ProductRecord | None = None
    fuzzy_ratio = 0.0
    for prod in products:
        candidates = [prod.name.lower(), *prod.aliases]
        for cand in candidates:
            ratio = SequenceMatcher(None, query, cand).ratio()
            if ratio > fuzzy_ratio:
                fuzzy_ratio = ratio
                fuzzy_best = prod

    if fuzzy_best is not None and fuzzy_ratio >= 0.72:
        return fuzzy_best

    return None


def _parse_single_item_chunk(
    chunk: str,
    products: list[ProductRecord],
    use_cost_price: bool = False,
) -> tuple[dict[str, Any] | None, list[str]]:
    """Parse one item chunk into a DraftLineItem dict and any warnings."""
    warnings: list[str] = []
    working = _clean_phrase(chunk)
    if not working:
        return None, warnings

    # Check for explicit per-unit price (e.g. 'at 40 rupees' or '@ 45')
    explicit_unit_price: float | None = None
    price_match = re.search(
        rf"(?:\bat\b|@)\s*(?:rs\.?|₹)?\s*({_NUM_RE})\s*(?:rs\.?|rupees|rupaye|rupaayi|₹)?",
        working,
        flags=re.IGNORECASE,
    )
    if price_match:
        explicit_unit_price = float(price_match.group(1))
        working = _clean_phrase(working[: price_match.start()] + " " + working[price_match.end() :])

    # Extract quantity + optional unit
    qty = 1.0
    raw_unit_norm: str | None = None
    unit_factor = 1.0

    qty_unit_match = re.search(
        rf"(?<!\w)({_NUM_RE})\s*([^\W\d_]+)?",
        working,
    )
    if qty_unit_match:
        qty_val = float(qty_unit_match.group(1))
        maybe_unit = (qty_unit_match.group(2) or "").lower()
        if maybe_unit in UNIT_ALIASES:
            raw_unit_norm, unit_factor = UNIT_ALIASES[maybe_unit]
            phrase_part = working[: qty_unit_match.start()] + " " + working[qty_unit_match.end() :]
        else:
            phrase_part = (
                working[: qty_unit_match.start()]
                + " "
                + (qty_unit_match.group(2) or "")
                + " "
                + working[qty_unit_match.end() :]
            )
        qty = qty_val * unit_factor
    else:
        phrase_part = working

    # Strip leftover stopwords and match product
    phrase_clean = _clean_phrase(phrase_part)
    # Remove leading/trailing connector noise
    noise_tokens = {
        "diya", "diye", "liya", "liye", "becha", "bechi", "sold", "sell", "sale",
        "stock", "mein", "me", "add", "karo", "kardo", "haaki", "haki", "hakri",
        "likh", "do", "bareyiri", "maadi", "kharida", "ge", "ka", "ki", "ke",
        "restock", "restocked", "purchase", "purchased", "received", "got",
        "on", "with", "via", "by", "from", "to", "the", "a", "an", "please",
        "give", "gave", "bought", "buy",
        "of", "for", "packets", "packet", "pieces", "piece",
        "दिया", "लिया", "बेचा", "स्टॉक", "में", "जोड़ो", "लिख", "दो",
        "ಕೊಟ್ಟೆ", "ಮಾರಿದೆ", "ಹಾಕಿ", "ಬರೆಯಿರಿ", "ಸಾಲ",
    }
    meaningful_tokens = [
        t for t in phrase_clean.split() if t.lower() not in noise_tokens and t.lower() not in CURRENCY_WORDS
    ]
    product_phrase = " ".join(meaningful_tokens).strip()
    if not product_phrase:
        return None, warnings

    matched = _match_product(product_phrase, products)
    if matched is None:
        # Unknown product: preserve gracefully with unit_price=0 (never invent a price!)
        unit = raw_unit_norm or "pcs"
        rounded_qty = round(qty, 3)
        unit_price = explicit_unit_price if explicit_unit_price is not None else 0.0
        line_total = round(rounded_qty * unit_price, 2)
        warnings.append(
            f"Unknown product '{product_phrase}'. Please choose an existing product or enter its price manually."
        )
        return {
            "product_id": None,
            "product_name": product_phrase.title(),
            "unit": unit,
            "quantity": rounded_qty,
            "unit_price": unit_price,
            "cost_price": 0.0,
            "line_total": line_total,
            "available_stock": 0.0,
            "stock_sufficient": True,
        }, warnings

    # Convert gram/ml only when matched product is in kg/litre; otherwise keep raw qty
    final_qty = qty
    if raw_unit_norm and raw_unit_norm != matched.unit:
        # e.g., if user said '500 gram' for a 'packet' item, keep raw count? Usually gram->kg matches kg items.
        if matched.unit not in ("kg", "litre"):
            final_qty = qty / unit_factor
    final_qty = round(final_qty, 3)

    if explicit_unit_price is not None:
        unit_price = explicit_unit_price
    else:
        unit_price = matched.cost_price if use_cost_price else matched.selling_price

    cost_price = explicit_unit_price if (use_cost_price and explicit_unit_price is not None) else matched.cost_price
    line_total = round(final_qty * unit_price, 2)
    stock_ok = True if use_cost_price else (final_qty <= matched.stock_qty)
    if not stock_ok:
        warnings.append(
            f"Insufficient stock for {matched.name}: requested {final_qty:g} {matched.unit}, "
            f"only {matched.stock_qty:g} {matched.unit} available."
        )

    return {
        "product_id": matched.id,
        "product_name": matched.name,
        "unit": matched.unit,
        "quantity": final_qty,
        "unit_price": unit_price,
        "cost_price": cost_price,
        "line_total": line_total,
        "available_stock": matched.stock_qty,
        "stock_sufficient": stock_ok,
    }, warnings


def _extract_items(
    items_text: str,
    products: list[ProductRecord],
    use_cost_price: bool = False,
) -> tuple[list[dict[str, Any]], list[str]]:
    """Extract one or more products with quantities from the items clause."""
    items: list[dict[str, Any]] = []
    warnings: list[str] = []

    raw_chunks = [c.strip() for c in ITEM_SEPARATORS_RE.split(items_text) if c.strip()]
    expanded_chunks: list[str] = []
    for chunk in raw_chunks:
        expanded_chunks.extend(_split_inline_multi_items(chunk))

    for chunk in expanded_chunks:
        parsed_item, chunk_warnings = _parse_single_item_chunk(
            chunk, products, use_cost_price=use_cost_price
        )
        warnings.extend(chunk_warnings)
        if parsed_item is not None:
            items.append(parsed_item)

    return items, warnings


def _detect_intent(
    normalized_lower: str,
    payment_tail_lower: str,
) -> str:
    """Classify the command into SALE, UDHAAR_PAYMENT, RESTOCK, EXPENSE, PRICE_UPDATE, QUERY, or UNKNOWN."""
    # 1. Read-only business queries (distinguish query 'baaki hai' from partial-payment 'baaki udhaar')
    if _contains_any_cue(normalized_lower, QUERY_CUES) or re.search(
        r"\b(?:kis\s+kis|kiska|kis\s+ka|who\s+owes|pending|baaki\s+hai|baki\s+hai)\b",
        normalized_lower,
    ):
        return "QUERY"

    # 2. Daily business expenses
    if _contains_any_cue(normalized_lower, EXPENSE_CUES):
        return "EXPENSE"

    # 3. Price update (also catch Romanized Kannada "bele ... maadi/madi" when no weight unit)
    if _contains_any_cue(normalized_lower, PRICE_UPDATE_CUES) or (
        re.search(r"\bbele\b", normalized_lower)
        and re.search(r"\b(?:maadi|madi|badalisi|set)\b", normalized_lower)
        and not re.search(r"\b(?:kg|kilo|gram)\b", normalized_lower)
    ):
        return "PRICE_UPDATE"

    # 4. Udhaar repayment
    if _contains_any_cue(normalized_lower, REPAYMENT_CUES):
        return "UDHAAR_PAYMENT"

    # 5. Restock / purchase
    if _contains_any_cue(normalized_lower, RESTOCK_CUES):
        return "RESTOCK"

    # 6. Sale indicators (cash, UPI, udhaar, sale cues)
    if (
        _contains_any_cue(normalized_lower, SALE_CUES)
        or _contains_any_cue(normalized_lower, CASH_KEYWORDS)
        or _contains_any_cue(normalized_lower, UPI_KEYWORDS)
        or _contains_any_cue(normalized_lower, UDHAAR_KEYWORDS)
        or bool(payment_tail_lower)
    ):
        return "SALE"

    return "UNKNOWN"


def _parse_expense(normalized_text: str) -> tuple[str, str, float, str, list[str]]:
    """Extract expense title, category, amount, and payment mode without inventing missing amounts."""
    warnings: list[str] = []
    lower = normalized_text.lower()
    payment_mode = "UPI" if _contains_any_cue(lower, UPI_KEYWORDS) else "CASH"

    amount = 0.0
    m_amt = re.search(rf"({_NUM_RE})", normalized_text)
    if m_amt:
        amount = float(m_amt.group(1))
    else:
        warnings.append("Expense amount was not detected. Please enter the amount manually.")

    # Infer category
    if any(k in lower for k in ("bijli", "electricity", "current", "बिजली", "ಕರೆಂಟ್")):
        category = "Utilities"
    elif any(k in lower for k in ("rent", "kiraya", "badige", "किराया", "ಬಾಡಿಗೆ")):
        category = "Rent"
    elif any(k in lower for k in ("hamali", "transport", "diesel", "petrol", "auto")):
        category = "Transport"
    else:
        category = "Shop Operations"

    # Clean expense title
    title_text = re.sub(rf"\b{_NUM_RE}\b", " ", normalized_text)
    strip_words = (
        r"\b(?:rs|rupees|rupaye|rupaayi|cash|upi|phonepe|gpay|paytm|paid|kharch|kharcha|kharchu|"
        r"expense|hua|aayitu|se|bhara|diya|mein|me|for|via|by|from|to|on|the|"
        r"रुपये|रुपए|खर्च|खर्चा|हुआ|भरा|के|लिए|ರೂಪಾಯಿ|ಖರ್ಚು|ಆಯಿತು|ಗೆ)\b"
    )
    title_text = re.sub(strip_words, " ", title_text, flags=re.IGNORECASE)
    title_text = _clean_phrase(title_text)
    if not title_text:
        title_text = category

    return title_text.title() if title_text.isascii() else title_text, category, round(amount, 2), payment_mode, warnings


def _parse_repayment(
    normalized_text: str,
    customer_name: str | None,
) -> tuple[float, str, list[str]]:
    """Extract repayment amount and payment mode (CASH/UPI)."""
    warnings: list[str] = []
    lower = normalized_text.lower()
    payment_mode = "UPI" if _contains_any_cue(lower, UPI_KEYWORDS) else "CASH"

    amount = 0.0
    m_amt = re.search(rf"({_NUM_RE})", normalized_text)
    if m_amt:
        amount = float(m_amt.group(1))
    else:
        warnings.append("Repayment amount was not detected. Please enter the amount manually.")

    if not customer_name:
        warnings.append("Customer name is missing for Udhaar repayment. Please select or type the customer.")

    return round(amount, 2), payment_mode, warnings


def _parse_price_update(
    items_text: str,
    products: list[ProductRecord],
) -> tuple[list[dict[str, Any]], float | None, list[str]]:
    """Extract target product and new selling price without inventing missing values."""
    warnings: list[str] = []
    lower = items_text.lower()

    new_price: float | None = None
    # Prefer number near price cues or currency words
    m_price = re.search(
        rf"(?:to|@|rate|price|daam|bhav|bele|keemat|कर\s*दो|ರೇಟ್|ಬೆಲೆ)?\s*(?:rs\.?|₹)?\s*({_NUM_RE})\s*(?:rs\.?|rupees|rupaye|rupaayi|रुपये|ರೂಪಾಯಿ|₹)?",
        items_text,
        flags=re.IGNORECASE,
    )
    # Scan all numbers and pick the price number (usually the last number if no qty, or after price cue)
    all_nums = re.findall(rf"({_NUM_RE})", items_text)
    if all_nums:
        new_price = float(all_nums[-1])
    elif m_price:
        new_price = float(m_price.group(1))

    # Strip price keywords and numbers to isolate product name
    stripped = re.sub(rf"\b{_NUM_RE}\b", " ", items_text)
    stripped = re.sub(
        r"\b(?:ka|ki|ke|rate|price|daam|dam|bhav|bele|keemat|kimat|kar|do|kardo|maadi|madi|set|update|change|"
        r"badhao|ghatao|rs|rupees|rupaye|rupaayi|kilo|kg|litre|packet|to|per|of|the|new|selling|make|please|for|"
        r"का|की|के|रेट|दाम|भाव|कीमत|कर|दो|रुपये|ಬೆಲೆ|ರೇಟ್|ಮಾಡಿ|ರೂಪಾಯಿ)\b",
        " ",
        stripped,
        flags=re.IGNORECASE,
    )
    stripped = _clean_phrase(stripped)
    matched = _match_product(stripped, products) if stripped else None

    items: list[dict[str, Any]] = []
    if matched is not None:
        items.append(
            {
                "product_id": matched.id,
                "product_name": matched.name,
                "unit": matched.unit,
                "quantity": 1.0,
                "unit_price": new_price if new_price is not None else matched.selling_price,
                "cost_price": matched.cost_price,
                "line_total": new_price if new_price is not None else matched.selling_price,
                "available_stock": matched.stock_qty,
                "stock_sufficient": True,
            }
        )
    else:
        warnings.append("Product for price update was not recognized. Please select a product manually.")

    if new_price is None or new_price <= 0:
        new_price = None
        warnings.append("New price was not detected. Please enter the updated price manually.")

    # Keep 'lower' referenced only for lint cleanliness
    _ = lower
    return items, new_price, warnings


def _build_spoken_prompt(draft: dict[str, Any]) -> str:
    """Generate a concise, clear summary suitable for Speech Synthesis read-aloud."""
    intent = draft["intent"]
    if intent == "SALE":
        items = draft["items"]
        if not items:
            return "I could not identify any products in this sale. Please edit or re-speak."
        item_parts = []
        for it in items:
            qty_str = f"{it['quantity']:g} {it['unit']}"
            if it["product_id"] is None and it["unit_price"] == 0:
                item_parts.append(f"{qty_str} {it['product_name']} (price needed)")
            else:
                item_parts.append(f"{qty_str} {it['product_name']} for ₹{it['line_total']:g}")
        cust_part = f" for {draft['customer_name']}" if draft["customer_name"] else ""
        mode = draft["payment_mode"]
        if mode == "PARTIAL":
            pay_part = f"Paid ₹{draft['paid_amount']:g}, remaining ₹{draft['udhaar_amount']:g} udhaar."
        elif mode == "UDHAAR":
            pay_part = f"Full ₹{draft['udhaar_amount']:g} added to udhaar."
        else:
            pay_part = f"Paid ₹{draft['paid_amount']:g} by {mode}."
        return f"Sale{cust_part}: {', '.join(item_parts)}. Total ₹{draft['total_amount']:g}. {pay_part} Please confirm to save."

    if intent == "UDHAAR_PAYMENT":
        cust = draft["customer_name"] or "customer"
        if draft["repayment_amount"] <= 0:
            return f"Udhaar repayment from {cust}, amount needed. Please enter the amount."
        return (
            f"Udhaar repayment of ₹{draft['repayment_amount']:g} from {cust} "
            f"via {draft['payment_mode']}. Please confirm to save."
        )

    if intent == "RESTOCK":
        if not draft["items"]:
            return "Restock command detected, but no products matched. Please select items manually."
        parts = [f"{it['quantity']:g} {it['unit']} {it['product_name']}" for it in draft["items"]]
        return f"Add stock: {', '.join(parts)}. Estimated cost ₹{draft['total_amount']:g}. Please confirm to save."

    if intent == "EXPENSE":
        if draft["expense_amount"] <= 0:
            return f"Expense '{draft['expense_title']}', amount needed. Please enter the amount."
        return (
            f"Expense: {draft['expense_title']} for ₹{draft['expense_amount']:g} "
            f"via {draft['payment_mode']}. Please confirm to save."
        )

    if intent == "PRICE_UPDATE":
        if not draft["items"] or draft["new_price"] is None:
            return "Price update incomplete. Please select the product and new price manually."
        prod_name = draft["items"][0]["product_name"]
        return f"Update selling price of {prod_name} to ₹{draft['new_price']:g}. Please confirm to save."

    if intent == "QUERY":
        return "Fetching your shop summary now."

    return "Sorry, I could not understand that command. Please try again or enter it manually."


def parse_to_dict(
    text: str,
    language: str = "en-IN",
    input_mode: str = "VOICE",
    db_path: Path | None = None,
    products: list[ProductRecord] | None = None,
    customers: list[CustomerRecord] | None = None,
) -> dict[str, Any]:
    """Parse a Hindi, Kannada, or Hinglish command into an editable transaction draft dict."""
    if products is None or customers is None:
        db_products, db_customers = load_catalog(db_path)
        products = db_products if products is None else products
        customers = db_customers if customers is None else customers

    raw_text = text.strip()
    normalized = normalize_text(raw_text)
    normalized = translate_script_synonyms(normalized)
    normalized = replace_number_words(normalized)

    customer_name, text_without_customer = _extract_customer_name(normalized, customers)
    items_clause, payment_tail = _split_payment_tail(text_without_customer)

    intent = _detect_intent(normalized.lower(), payment_tail.lower())

    draft: dict[str, Any] = {
        "client_request_id": f"draft-{uuid.uuid4().hex[:12]}",
        "intent": intent,
        "language": language,
        "input_mode": input_mode,
        "confidence": 0.85,
        "customer_name": customer_name,
        "payment_mode": "CASH",
        "items": [],
        "total_amount": 0.0,
        "paid_amount": 0.0,
        "udhaar_amount": 0.0,
        "repayment_amount": 0.0,
        "expense_title": None,
        "expense_category": "Shop Operations",
        "expense_amount": 0.0,
        "new_price": None,
        "needs_confirmation": intent not in ("QUERY", "UNKNOWN"),
        "spoken_prompt": "",
        "answer_text": "",
        "warnings": [],
        "raw_text": raw_text,
    }

    if intent == "QUERY":
        draft["confidence"] = 0.9
        draft["needs_confirmation"] = False
        draft["spoken_prompt"] = _build_spoken_prompt(draft)
        return draft

    if intent == "EXPENSE":
        title, category, amount, mode, exp_warnings = _parse_expense(normalized)
        draft["customer_name"] = None
        draft["expense_title"] = title
        draft["expense_category"] = category
        draft["expense_amount"] = amount
        draft["total_amount"] = amount
        draft["paid_amount"] = amount
        draft["payment_mode"] = mode
        draft["warnings"].extend(exp_warnings)
        draft["confidence"] = 0.85 if amount > 0 else 0.45
        draft["spoken_prompt"] = _build_spoken_prompt(draft)
        return draft

    if intent == "UDHAAR_PAYMENT":
        amount, mode, repay_warnings = _parse_repayment(text_without_customer, customer_name)
        draft["repayment_amount"] = amount
        draft["total_amount"] = amount
        draft["paid_amount"] = amount
        draft["payment_mode"] = mode
        draft["warnings"].extend(repay_warnings)
        draft["confidence"] = 0.9 if (amount > 0 and customer_name) else 0.5
        draft["spoken_prompt"] = _build_spoken_prompt(draft)
        return draft

    if intent == "PRICE_UPDATE":
        items, new_price, price_warnings = _parse_price_update(text_without_customer, products)
        draft["customer_name"] = None
        draft["items"] = items
        draft["new_price"] = new_price
        draft["warnings"].extend(price_warnings)
        draft["confidence"] = 0.85 if (items and new_price is not None) else 0.45
        draft["spoken_prompt"] = _build_spoken_prompt(draft)
        return draft

    if intent == "RESTOCK":
        items, item_warnings = _extract_items(items_clause, products, use_cost_price=True)
        total_cost = round(sum(it["line_total"] for it in items), 2)
        draft["customer_name"] = None
        draft["items"] = items
        draft["total_amount"] = total_cost
        draft["paid_amount"] = total_cost
        draft["payment_mode"] = "UPI" if _contains_any_cue(normalized.lower(), UPI_KEYWORDS) else "CASH"
        draft["warnings"].extend(item_warnings)
        if not items:
            draft["warnings"].append("No products recognized for restock. Please select items manually.")
            draft["confidence"] = 0.4
        draft["spoken_prompt"] = _build_spoken_prompt(draft)
        return draft

    # Default / SALE (promote UNKNOWN only if a known product or explicit quantity was spoken)
    items, item_warnings = _extract_items(items_clause, products, use_cost_price=False)
    has_known_product = any(it["product_id"] is not None for it in items)
    has_explicit_qty = bool(re.search(rf"\b{_NUM_RE}\b", items_clause))
    if intent == "UNKNOWN" and items and (has_known_product or has_explicit_qty):
        intent = "SALE"
        draft["intent"] = "SALE"
        draft["needs_confirmation"] = True

    if intent == "SALE":
        total_amount = round(sum(it["line_total"] for it in items), 2)
        payment_mode, paid_amount, udhaar_amount, pay_warnings = _extract_payment_info(
            normalized, payment_tail, total_amount
        )
        draft["items"] = items
        draft["total_amount"] = total_amount
        draft["payment_mode"] = payment_mode
        draft["paid_amount"] = paid_amount
        draft["udhaar_amount"] = udhaar_amount
        draft["warnings"].extend(item_warnings)
        draft["warnings"].extend(pay_warnings)

        if not items:
            draft["warnings"].append("No products recognized in the command. Please add items manually.")
            draft["confidence"] = 0.35

        if payment_mode in ("UDHAAR", "PARTIAL") and not customer_name:
            draft["warnings"].append(
                "Customer name is missing for Udhaar/Partial payment. Please enter customer name before saving."
            )
            draft["confidence"] = min(draft["confidence"], 0.55)

        if any(it["product_id"] is None for it in items):
            draft["confidence"] = min(draft["confidence"], 0.6)

        draft["spoken_prompt"] = _build_spoken_prompt(draft)
        return draft

    # Truly UNKNOWN
    draft["confidence"] = 0.2
    draft["needs_confirmation"] = False
    draft["warnings"].append(
        "Command was not understood. Please re-speak or use the manual entry buttons."
    )
    draft["spoken_prompt"] = _build_spoken_prompt(draft)
    return draft


def parse_command(
    text: str,
    language: str = "en-IN",
    input_mode: str = "VOICE",
    db_path: Path | None = None,
    products: list[ProductRecord] | None = None,
    customers: list[CustomerRecord] | None = None,
) -> TransactionDraft:
    """Parse a voice/text command and return a validated Pydantic TransactionDraft."""
    from app.models import TransactionDraft

    payload = parse_to_dict(
        text=text,
        language=language,
        input_mode=input_mode,
        db_path=db_path,
        products=products,
        customers=customers,
    )
    return TransactionDraft(**payload)
