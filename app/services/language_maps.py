"""Multilingual dictionaries and normalization helpers for Hindi, Kannada, and Hinglish."""

from __future__ import annotations

import re

# Unicode digit mapping (Devanagari + Kannada -> ASCII)
UNICODE_DIGIT_MAP = str.maketrans(
    "०१२३४५६७८९೦೧೨೩೪೫೬೭೮೯",
    "01234567890123456789",
)

# Number words across English, Hindi/Hinglish (Latin + Devanagari), and Kannada/Kanglish
NUMBER_WORDS: dict[str, float] = {
    # English
    "zero": 0,
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
    "twenty": 20,
    "twentyfive": 25,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
    "hundred": 100,
    "half": 0.5,
    "quarter": 0.25,
    # Hindi / Hinglish (Latin)
    "ek": 1,
    "do": 2,
    "teen": 3,
    "tin": 3,
    "char": 4,
    "chaar": 4,
    "paanch": 5,
    "panch": 5,
    "chhah": 6,
    "che": 6,
    "chhe": 6,
    "saat": 7,
    "sat": 7,
    "aath": 8,
    "ath": 8,
    "nau": 9,
    "das": 10,
    "gyarah": 11,
    "barah": 12,
    "pandrah": 15,
    "bees": 20,
    "bis": 20,
    "pachees": 25,
    "pachis": 25,
    "tees": 30,
    "chalis": 40,
    "pachaas": 50,
    "pachas": 50,
    "saath": 60,
    "sattar": 70,
    "assi": 80,
    "nabbe": 90,
    "sau": 100,
    "aadha": 0.5,
    "adha": 0.5,
    "paav": 0.25,
    "pav": 0.25,
    "dedh": 1.5,
    "dhai": 2.5,
    # Hindi (Devanagari)
    "एक": 1,
    "दो": 2,
    "तीन": 3,
    "चार": 4,
    "पांच": 5,
    "पाँच": 5,
    "छह": 6,
    "सात": 7,
    "आठ": 8,
    "नौ": 9,
    "दस": 10,
    "ग्यारह": 11,
    "बारह": 12,
    "पंद्रह": 15,
    "बीस": 20,
    "पच्चीस": 25,
    "तीस": 30,
    "चालीस": 40,
    "पचास": 50,
    "साठ": 60,
    "सत्तर": 70,
    "अस्सी": 80,
    "नब्बे": 90,
    "सौ": 100,
    "आधा": 0.5,
    "पाव": 0.25,
    "डेढ़": 1.5,
    "ढाई": 2.5,
    # Kannada / Kanglish (Latin)
    "ondu": 1,
    "eradu": 2,
    "yeradu": 2,
    "mooru": 3,
    "muru": 3,
    "naalku": 4,
    "nalku": 4,
    "aidu": 5,
    "aaru": 6,
    "elu": 7,
    "yelu": 7,
    "entu": 8,
    "ombattu": 9,
    "hattu": 10,
    "hannondu": 11,
    "hanneradu": 12,
    "hadinaidu": 15,
    "ippattu": 20,
    "ippattaidu": 25,
    "muvattu": 30,
    "nalavattu": 40,
    "aivattu": 50,
    "aruvattu": 60,
    "eppattu": 70,
    "embattu": 80,
    "tombattu": 90,
    "nooru": 100,
    "ardha": 0.5,
    "kaalu": 0.25,
    "onduvare": 1.5,
    "eraduvare": 2.5,
    # Kannada (Script)
    "ಒಂದು": 1,
    "ಎರಡು": 2,
    "ಮೂರು": 3,
    "ನಾಲ್ಕು": 4,
    "ಐದು": 5,
    "ಆರು": 6,
    "ಏಳು": 7,
    "ಎಂಟು": 8,
    "ಒಂಬತ್ತು": 9,
    "ಹತ್ತು": 10,
    "ಹನ್ನೊಂದು": 11,
    "ಹನ್ನೆರಡು": 12,
    "ಹದಿನೈದು": 15,
    "ಇಪ್ಪತ್ತು": 20,
    "ಇಪ್ಪತ್ತೈದು": 25,
    "ಮೂವತ್ತು": 30,
    "ನಲವತ್ತು": 40,
    "ಐವತ್ತು": 50,
    "ಅರುವತ್ತು": 60,
    "ಎಪ್ಪತ್ತು": 70,
    "ಎಂಬತ್ತು": 80,
    "ತೊಂಬತ್ತು": 90,
    "ನೂರು": 100,
    "ಅರ್ಧ": 0.5,
    "ಕಾಲು": 0.25,
    "ಒಂದೂವರೆ": 1.5,
    "ಎರಡೂವರೆ": 2.5,
}

HUNDRED_WORDS = {"hundred", "sau", "सौ", "nooru", "ನೂರು"}

# Unit normalization & conversion factors to standard kirana units
UNIT_ALIASES: dict[str, tuple[str, float]] = {
    # Weight -> kg
    "kg": ("kg", 1.0),
    "kgs": ("kg", 1.0),
    "kilo": ("kg", 1.0),
    "kilos": ("kg", 1.0),
    "kilogram": ("kg", 1.0),
    "kilograms": ("kg", 1.0),
    "किलो": ("kg", 1.0),
    "किलोग्राम": ("kg", 1.0),
    "ಕೆಜಿ": ("kg", 1.0),
    "ಕಿಲೋ": ("kg", 1.0),
    "g": ("kg", 0.001),
    "gm": ("kg", 0.001),
    "gms": ("kg", 0.001),
    "gram": ("kg", 0.001),
    "grams": ("kg", 0.001),
    "ग्राम": ("kg", 0.001),
    "ಗ್ರಾಂ": ("kg", 0.001),
    # Volume -> litre
    "l": ("litre", 1.0),
    "ltr": ("litre", 1.0),
    "ltrs": ("litre", 1.0),
    "liter": ("litre", 1.0),
    "liters": ("litre", 1.0),
    "litre": ("litre", 1.0),
    "litres": ("litre", 1.0),
    "लीटर": ("litre", 1.0),
    "ಲೀಟರ್": ("litre", 1.0),
    "ml": ("litre", 0.001),
    "एमएल": ("litre", 0.001),
    # Packets / Pieces
    "pkt": ("packet", 1.0),
    "pkts": ("packet", 1.0),
    "packet": ("packet", 1.0),
    "packets": ("packet", 1.0),
    "pack": ("packet", 1.0),
    "packs": ("packet", 1.0),
    "पैकेट": ("packet", 1.0),
    "ಪ್ಯಾಕೆಟ್": ("packet", 1.0),
    "pc": ("pcs", 1.0),
    "pcs": ("pcs", 1.0),
    "piece": ("pcs", 1.0),
    "pieces": ("pcs", 1.0),
    "nag": ("pcs", 1.0),
    "पीस": ("pcs", 1.0),
    "ಪೀಸ್": ("pcs", 1.0),
}

CURRENCY_WORDS = {
    "rs",
    "rupee",
    "rupees",
    "rupaye",
    "rupaya",
    "rupaayi",
    "rupai",
    "inr",
    "₹",
    "रुपये",
    "रुपए",
    "रुपया",
    "ರೂಪಾಯಿ",
}

# Script -> Romanized kirana synonym bridge so native Hindi/Kannada product words
# match inventory records even when DB aliases are stored in Latin script.
SCRIPT_PRODUCT_SYNONYMS: dict[str, str] = {
    # Hindi (Devanagari)
    "चावल": "chawal",
    "आटा": "atta",
    "गेहूं": "atta",
    "दाल": "dal",
    "तूर": "toor dal",
    "चीनी": "cheeni",
    "शक्कर": "cheeni",
    "तेल": "tel",
    "दूध": "doodh",
    "नमक": "namak",
    "चाय": "chai",
    "साबुन": "sabun",
    "बिस्कुट": "biscuit",
    "पारले": "parle",
    "मैगी": "maggi",
    "कोलगेट": "colgate",
    "पेस्ट": "paste",
    "अमूल": "amul",
    "टाटा": "tata",
    "आशीर्वाद": "aashirvaad",
    "लाइफबॉय": "lifebuoy",
    # Kannada
    "ಅಕ್ಕಿ": "akki",
    "ಗೋಧಿ": "godhi",
    "ಹಿಟ್ಟು": "atta",
    "ಬೇಳೆ": "bele",
    "ತೊಗರಿ": "toor dal",
    "ಸಕ್ಕರೆ": "sakkare",
    "ಎಣ್ಣೆ": "enne",
    "ಹಾಲು": "haalu",
    "ಉಪ್ಪು": "uppu",
    "ಚಹಾ": "chaha",
    "ಟೀ": "tea",
    "ಸಾಬೂನು": "saboon",
    "ಬಿಸ್ಕತ್ತು": "biscuit",
    "ಮ್ಯಾಗಿ": "maggi",
    "ಪೇಸ್ಟ್": "paste",
    "ಕೋಲ್ಗೇಟ್": "colgate",
    "ಪಾರ್ಲೆ": "parle",
    "ಟಾಟಾ": "tata",
    "ಅಮುಲ್": "amul",
    "ಆಶೀರ್ವಾದ್": "aashirvaad",
    "ಲೈಫ್ಬಾಯ್": "lifebuoy",
    "ಪುಡಿ": "powder",
}

# Payment cues
CASH_KEYWORDS = {"cash", "nagad", "nagadu", "नकद", "कैश", "ನಗದು", "ಕ್ಯಾಶ್"}
UPI_KEYWORDS = {
    "upi",
    "phonepe",
    "gpay",
    "google pay",
    "paytm",
    "bhim",
    "online",
    "qr",
    "यूपीआई",
    "फोनपे",
    "ಯುಪಿಐ",
    "ಫೋನ್ಪೇ",
}
UDHAAR_KEYWORDS = {
    "udhaar",
    "udhar",
    "saala",
    "sala",
    "udri",
    "credit",
    "khata",
    "उधार",
    "खाता",
    "ಸಾಲ",
    "ಉದ್ರಿ",
    "ಖಾತೆ",
}
REMAINDER_KEYWORDS = {
    "baaki",
    "baki",
    "rest",
    "remaining",
    "balance",
    "बाकी",
    "ಬಾಕಿ",
    "ಉಳಿದ",
}

# Intent cues
QUERY_CUES = (
    "kitna",
    "kitni",
    "kitne",
    "kamai",
    "munafa",
    "laabha",
    "labha",
    "profit",
    "summary",
    "report",
    "dikhao",
    "batao",
    "list",
    "eshtu",
    "yaaru",
    "yenu",
    "khatam",
    "khali",
    "low stock",
    "best seller",
    "best selling",
    "top selling",
    "how much",
    "what is",
    "what's",
    "show summary",
    "show report",
    "show sales",
    "show stock",
    "check stock",
    "today's sales",
    "todays sales",
    "today sales",
    "today's profit",
    "todays profit",
    "today profit",
    "total udhaar",
    "which items",
    "yaara",
    "baaki ide",
    "baki ide",
    "कितना",
    "कितनी",
    "कितने",
    "कमाई",
    "मुनाफा",
    "बताओ",
    "दिखाओ",
    "खत्म",
    "खाली",
    "किसका",
    "किस किस",
    "बाकी है",
    "ಎಷ್ಟು",
    "ಲಾಭ",
    "ಯಾರು",
    "ಯಾರ",
    "ತೋರಿಸಿ",
    "ಹೇಳಿ",
    "ಕಡಿಮೆ ಇದೆ",
    "ಖಾಲಿ",
    "ಬಾಕಿ ಇದೆ",
    "ಬಾಕಿ ಎಷ್ಟಿದೆ",
)

EXPENSE_CUES = (
    "kharch",
    "kharcha",
    "kharchu",
    "expense",
    "expenses",
    "bijli",
    "electricity",
    "current bill",
    "rent",
    "kiraya",
    "badige",
    "hamali",
    "transport",
    "diesel",
    "petrol",
    "repair",
    "maintenance",
    "bill paid",
    "खर्च",
    "खर्चा",
    "बिजली",
    "किराया",
    "बिल",
    "ಖರ್ಚು",
    "ಕರೆಂಟ್ ಬಿಲ್",
    "ಬಾಡಿಗೆ",
    "ಬಿಲ್",
)

PRICE_UPDATE_CUES = (
    "rate",
    "price",
    "daam",
    "dam",
    "bhav",
    "bele maadi",
    "bele madi",
    "bele set",
    "keemat",
    "kimat",
    "badhao",
    "ghatao",
    "set price",
    "update price",
    "change price",
    "रेट",
    "दाम",
    "भाव",
    "कीमत",
    "बढ़ाओ",
    "ಬೆಲೆ",
    "ರೇಟ್",
)

RESTOCK_CUES = (
    "restock",
    "stock mein",
    "stock me",
    "add stock",
    "stock add",
    "stock ge",
    "stock haaki",
    "stock haki",
    "maal aaya",
    "mal aaya",
    "aaya hai",
    "bandide",
    "purchase",
    "kharida",
    "kharidi",
    "स्टॉक",
    "माल आया",
    "खरीदा",
    "जोड़ो",
    "ಸ್ಟಾಕ್",
    "ಬಂದಿದೆ",
)

REPAYMENT_CUES = (
    "wapas",
    "vaapas",
    "vapas",
    "lauta",
    "lautaye",
    "lotaye",
    "chukaya",
    "jama",
    "jamaa",
    "settle",
    "settled",
    "paid back",
    "returned",
    "repayment",
    "udhaar paid",
    "udhar paid",
    "udhaar clear",
    "saala clear",
    "dues paid",
    "dues cleared",
    "kottaru",
    "kottidare",
    "terugisidaru",
    "वापस",
    "लौटाया",
    "लौटाए",
    "जमा",
    "चुकाया",
    "ವಾಪಸ್",
    "ಕೊಟ್ಟರು",
    "ಕೊಟ್ಟಿದ್ದಾರೆ",
)

SALE_CUES = (
    "diya",
    "diye",
    "becha",
    "bechi",
    "bech",
    "sold",
    "sell",
    "sale",
    "liya",
    "liye",
    "kottidde",
    "maari",
    "maaride",
    "hakri",
    "bareyiri",
    "likh do",
    "likho",
    "दिया",
    "बेचा",
    "लिया",
    "लिख दो",
    "ಮಾರಿದೆ",
    "ಕೊಟ್ಟೆ",
    "ಬರೆಯಿರಿ",
    "ಹಾಕಿ",
)

# Stopwords never treated as customer names or product names
NON_CUSTOMER_WORDS = {
    "aaj",
    "today",
    "kal",
    "ivattu",
    "shop",
    "dukaan",
    "stock",
    "maal",
    "cash",
    "upi",
    "phonepe",
    "gpay",
    "paytm",
    "udhaar",
    "udhar",
    "saala",
    "credit",
    "bill",
    "bijli",
    "current",
    "rent",
    "kiraya",
    "hamali",
    "price",
    "rate",
    "bele",
    "daam",
    "naam",
    "pe",
    "mein",
    "me",
    "se",
    "ko",
    "ke",
    "ka",
    "ki",
    "ne",
    "ge",
    "for",
    "to",
    "from",
    "aur",
    "and",
    "mattu",
    "बाकी",
    "आज",
    "ಇವತ್ತು",
    "ಸ್ಟಾಕ್",
    "स्टॉक",
}

ITEM_SEPARATORS_RE = re.compile(
    r"\s*(?:,|&|\+|\band\b|\baur\b|\btatha\b|\bmattu\b|\bಮತ್ತು\b|\bऔर\b|\bतथा\b)\s*",
    flags=re.IGNORECASE,
)


def normalize_text(text: str) -> str:
    """Normalize digits, whitespace, and punctuation while preserving Unicode scripts."""
    cleaned = text.translate(UNICODE_DIGIT_MAP).strip()
    cleaned = cleaned.replace("₹", " ₹ ")
    cleaned = re.sub(r"[?!।]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def translate_script_synonyms(text: str) -> str:
    """Replace known Devanagari/Kannada product words with Latin aliases for matching."""
    tokens = text.split()
    mapped: list[str] = []
    for tok in tokens:
        stripped = tok.strip(",. ")
        if stripped in SCRIPT_PRODUCT_SYNONYMS:
            mapped.append(SCRIPT_PRODUCT_SYNONYMS[stripped])
        else:
            mapped.append(tok)
    return " ".join(mapped)


_HINDI_VERB_BEFORE_DO = {
    "likh", "kar", "de", "bata", "dikha", "jod", "hata", "badha", "ghata", "rakh", "chhod",
    "लिख", "कर", "दे", "बता", "दिखा", "जोड़", "हटा", "बढ़ा", "घटा", "रख",
}


def replace_number_words(text: str) -> str:
    """Convert spoken Hindi, Kannada, and English number words into numeric tokens."""
    tokens = text.split()
    result: list[str] = []
    i = 0
    while i < len(tokens):
        tok_raw = tokens[i]
        tok = tok_raw.lower().strip(",.")
        prev_tok = tokens[i - 1].lower().strip(",.") if i > 0 else ""
        # Avoid turning Hindi imperative 'likh do' / 'kar do' / 'लिख दो' into '2'
        if tok in ("do", "दो") and prev_tok in _HINDI_VERB_BEFORE_DO:
            result.append(tok_raw)
            i += 1
            continue
        if tok in NUMBER_WORDS:
            val = NUMBER_WORDS[tok]
            # Handle compound numbers like "do sau" (200) or "ek sau pachaas" (150)
            if i + 1 < len(tokens) and tokens[i + 1].lower().strip(",.") in HUNDRED_WORDS and val < 10:
                total = val * 100
                i += 2
                if i < len(tokens) and tokens[i].lower().strip(",.") in NUMBER_WORDS:
                    next_val = NUMBER_WORDS[tokens[i].lower().strip(",.")]
                    if next_val < 100:
                        total += next_val
                        i += 1
                result.append(str(int(total) if total.is_integer() else total))
                continue
            result.append(str(int(val) if float(val).is_integer() else val))
            i += 1
            continue
        result.append(tok_raw)
        i += 1
    return " ".join(result)


# Lightweight Devanagari + Kannada script-to-Latin transliteration for matching
# spoken customer/product names (e.g., "रमेश" -> "ramesh", "ರಮೇಶ್" -> "ramesh").
_CONSONANTS: dict[str, str] = {
    # Devanagari
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
    "ष": "sh", "स": "s", "ह": "h", "ळ": "l",
    # Kannada
    "ಕ": "k", "ಖ": "kh", "ಗ": "g", "ಘ": "gh", "ಙ": "ng",
    "ಚ": "ch", "ಛ": "chh", "ಜ": "j", "ಝ": "jh", "ಞ": "ny",
    "ಟ": "t", "ಠ": "th", "ಡ": "d", "ಢ": "dh", "ಣ": "n",
    "ತ": "t", "ಥ": "th", "ದ": "d", "ಧ": "dh", "ನ": "n",
    "ಪ": "p", "ಫ": "ph", "ಬ": "b", "ಭ": "bh", "ಮ": "m",
    "ಯ": "y", "ರ": "r", "ಲ": "l", "ವ": "v", "ಶ": "sh",
    "ಷ": "sh", "ಸ": "s", "ಹ": "h", "ಳ": "l",
}

_INDEPENDENT_VOWELS: dict[str, str] = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
    "ಅ": "a", "ಆ": "aa", "ಇ": "i", "ಈ": "ee", "ಉ": "u", "ಊ": "oo",
    "ಎ": "e", "ಏ": "e", "ಐ": "ai", "ಒ": "o", "ಓ": "o", "ಔ": "au",
}

_MATRAS: dict[str, str] = {
    "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ं": "n", "ः": "h",
    "ಾ": "a", "ಿ": "i", "ೀ": "ee", "ು": "u", "ೂ": "oo",
    "ೆ": "e", "ೇ": "e", "ೈ": "ai", "ೊ": "o", "ೋ": "o", "ೌ": "au", "ಂ": "n", "ಃ": "h",
}

_VIRAMA = {"्", "್"}


def transliterate_to_latin(text: str) -> str:
    """Convert Devanagari/Kannada text into approximate lowercase Latin characters."""
    out: list[str] = []
    n = len(text)
    i = 0
    while i < n:
        ch = text[i]
        if ch in _INDEPENDENT_VOWELS:
            out.append(_INDEPENDENT_VOWELS[ch])
        elif ch in _CONSONANTS:
            out.append(_CONSONANTS[ch])
            nxt = text[i + 1] if i + 1 < n else ""
            if nxt in _VIRAMA:
                i += 1
            elif nxt in _MATRAS:
                out.append(_MATRAS[nxt])
                i += 1
            elif nxt not in ("", " ", "\t") and (nxt in _CONSONANTS or nxt.isalpha()):
                out.append("a")
        elif ch in _MATRAS:
            out.append(_MATRAS[ch])
        elif ch not in _VIRAMA:
            out.append(ch.lower())
        i += 1
    return "".join(out)

