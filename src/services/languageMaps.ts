const DEVANAGARI_DIGITS = "०१२३४५६७८९";
const KANNADA_DIGITS = "೦೧೨೩೪೫೬೭೮೯";

export const NUMBER_WORDS: Record<string, number> = {
  // English
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  twentyfive: 25,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
  half: 0.5,
  quarter: 0.25,
  // Hindi / Hinglish (Latin)
  ek: 1,
  do: 2,
  teen: 3,
  tin: 3,
  char: 4,
  chaar: 4,
  paanch: 5,
  panch: 5,
  chhah: 6,
  che: 6,
  chhe: 6,
  saat: 7,
  sat: 7,
  aath: 8,
  ath: 8,
  nau: 9,
  das: 10,
  gyarah: 11,
  barah: 12,
  pandrah: 15,
  bees: 20,
  bis: 20,
  pachees: 25,
  pachis: 25,
  tees: 30,
  chalis: 40,
  pachaas: 50,
  pachas: 50,
  saath: 60,
  sattar: 70,
  assi: 80,
  nabbe: 90,
  sau: 100,
  aadha: 0.5,
  adha: 0.5,
  paav: 0.25,
  pav: 0.25,
  dedh: 1.5,
  dhai: 2.5,
  // Hindi (Devanagari)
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
  // Kannada / Kanglish (Latin)
  ondu: 1,
  eradu: 2,
  yeradu: 2,
  mooru: 3,
  muru: 3,
  naalku: 4,
  nalku: 4,
  aidu: 5,
  aaru: 6,
  elu: 7,
  yelu: 7,
  entu: 8,
  ombattu: 9,
  hattu: 10,
  hannondu: 11,
  hanneradu: 12,
  hadinaidu: 15,
  ippattu: 20,
  ippattaidu: 25,
  muvattu: 30,
  nalavattu: 40,
  aivattu: 50,
  aruvattu: 60,
  eppattu: 70,
  embattu: 80,
  tombattu: 90,
  nooru: 100,
  ardha: 0.5,
  kaalu: 0.25,
  // Kannada (Script)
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
};

export const HUNDRED_WORDS = new Set(["hundred", "sau", "सौ", "nooru", "ನೂರು"]);

export const UNIT_ALIASES: Record<string, [string, number]> = {
  kg: ["kg", 1.0],
  kgs: ["kg", 1.0],
  kilo: ["kg", 1.0],
  kilos: ["kg", 1.0],
  kilogram: ["kg", 1.0],
  kilograms: ["kg", 1.0],
  "किलो": ["kg", 1.0],
  "किलोग्राम": ["kg", 1.0],
  "ಕೆಜಿ": ["kg", 1.0],
  "ಕಿಲೋ": ["kg", 1.0],
  g: ["kg", 0.001],
  gm: ["kg", 0.001],
  gms: ["kg", 0.001],
  gram: ["kg", 0.001],
  grams: ["kg", 0.001],
  "ग्राम": ["kg", 0.001],
  "ಗ್ರಾಂ": ["kg", 0.001],
  l: ["litre", 1.0],
  ltr: ["litre", 1.0],
  ltrs: ["litre", 1.0],
  liter: ["litre", 1.0],
  liters: ["litre", 1.0],
  litre: ["litre", 1.0],
  litres: ["litre", 1.0],
  "लीटर": ["litre", 1.0],
  "ಲೀಟರ್": ["litre", 1.0],
  ml: ["litre", 0.001],
  "एमएल": ["litre", 0.001],
  pkt: ["packet", 1.0],
  pkts: ["packet", 1.0],
  packet: ["packet", 1.0],
  packets: ["packet", 1.0],
  pack: ["packet", 1.0],
  packs: ["packet", 1.0],
  "पैकेट": ["packet", 1.0],
  "ಪ್ಯಾಕೆಟ್": ["packet", 1.0],
  pc: ["pcs", 1.0],
  pcs: ["pcs", 1.0],
  piece: ["pcs", 1.0],
  pieces: ["pcs", 1.0],
  nag: ["pcs", 1.0],
  "पीस": ["pcs", 1.0],
  "ಪೀಸ್": ["pcs", 1.0],
};

export const CURRENCY_WORDS = new Set([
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
]);

export const SCRIPT_PRODUCT_SYNONYMS: Record<string, string> = {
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
};

export const CASH_KEYWORDS = new Set(["cash", "nagad", "nagadu", "नकद", "कैश", "ನಗದು", "ಕ್ಯಾಶ್"]);
export const UPI_KEYWORDS = new Set([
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
]);
export const UDHAAR_KEYWORDS = new Set([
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
]);
export const REMAINDER_KEYWORDS = new Set([
  "baaki",
  "baki",
  "rest",
  "remaining",
  "balance",
  "बाकी",
  "ಬಾಕಿ",
  "ಉಳಿದ",
]);

export const QUERY_CUES = [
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
  "कितना",
  "कितनी",
  "कमाई",
  "मुनाफा",
  "बताओ",
  "दिखाओ",
  "ಎಷ್ಟು",
  "ಲಾಭ",
  "ಯಾರು",
  "ತೋರಿಸಿ",
];

export const EXPENSE_CUES = [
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
];

export const PRICE_UPDATE_CUES = [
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
];

export const RESTOCK_CUES = [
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
];

export const REPAYMENT_CUES = [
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
];

export const SALE_CUES = [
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
];

export const NON_CUSTOMER_WORDS = new Set([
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
]);

export const ITEM_SEPARATORS_RE =
  /\s*(?:,|&|\+|\band\b|\baur\b|\btatha\b|\bmattu\b|\bಮತ್ತು\b|\bऔर\b|\bतथा\b)\s*/i;

export function normalizeText(text: string): string {
  let out = "";
  for (const ch of text.trim()) {
    const devIdx = DEVANAGARI_DIGITS.indexOf(ch);
    if (devIdx !== -1) {
      out += String(devIdx);
      continue;
    }
    const kanIdx = KANNADA_DIGITS.indexOf(ch);
    if (kanIdx !== -1) {
      out += String(kanIdx);
      continue;
    }
    out += ch;
  }
  out = out.replace(/₹/g, " ₹ ");
  out = out.replace(/[?!।]+/g, " ");
  out = out.replace(/\s+/g, " ");
  return out.trim();
}

export function translateScriptSynonyms(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  const mapped: string[] = [];
  for (const tok of tokens) {
    const stripped = tok.replace(/^[,.\s]+|[,.\s]+$/g, "");
    if (stripped in SCRIPT_PRODUCT_SYNONYMS) {
      mapped.push(SCRIPT_PRODUCT_SYNONYMS[stripped]);
    } else {
      mapped.push(tok);
    }
  }
  return mapped.join(" ");
}

const HINDI_VERB_BEFORE_DO = new Set([
  "likh",
  "kar",
  "de",
  "bata",
  "dikha",
  "jod",
  "hata",
  "badha",
  "ghata",
  "rakh",
  "chhod",
  "लिख",
  "कर",
  "दे",
  "बता",
  "दिखा",
  "जोड़",
  "हटा",
  "बढ़ा",
  "घटा",
  "रख",
]);

function trimCommasDots(s: string): string {
  return s.replace(/^[,.\s]+|[,.\s]+$/g, "");
}

export function replaceNumberWords(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  const result: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tokRaw = tokens[i];
    const tok = trimCommasDots(tokRaw).toLowerCase();
    const prevTok = i > 0 ? trimCommasDots(tokens[i - 1]).toLowerCase() : "";
    if ((tok === "do" || tok === "दो") && HINDI_VERB_BEFORE_DO.has(prevTok)) {
      result.push(tokRaw);
      i += 1;
      continue;
    }
    if (tok in NUMBER_WORDS) {
      const val = NUMBER_WORDS[tok];
      const nextTok = i + 1 < tokens.length ? trimCommasDots(tokens[i + 1]).toLowerCase() : "";
      if (i + 1 < tokens.length && HUNDRED_WORDS.has(nextTok) && val < 10) {
        let total = val * 100;
        i += 2;
        if (i < tokens.length) {
          const afterTok = trimCommasDots(tokens[i]).toLowerCase();
          if (afterTok in NUMBER_WORDS && NUMBER_WORDS[afterTok] < 100) {
            total += NUMBER_WORDS[afterTok];
            i += 1;
          }
        }
        result.push(Number.isInteger(total) ? String(total) : String(total));
        continue;
      }
      result.push(Number.isInteger(val) ? String(val) : String(val));
      i += 1;
      continue;
    }
    result.push(tokRaw);
    i += 1;
  }
  return result.join(" ");
}

const CONSONANTS: Record<string, string> = {
  "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
  "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
  "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
  "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
  "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
  "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
  "ष": "sh", "स": "s", "ह": "h", "ळ": "l",
  "ಕ": "k", "ಖ": "kh", "ಗ": "g", "ಘ": "gh", "ಙ": "ng",
  "ಚ": "ch", "ಛ": "chh", "ಜ": "j", "ಝ": "jh", "ಞ": "ny",
  "ಟ": "t", "ಠ": "th", "ಡ": "d", "ಢ": "dh", "ಣ": "n",
  "ತ": "t", "ಥ": "th", "ದ": "d", "ಧ": "dh", "ನ": "n",
  "ಪ": "p", "ಫ": "ph", "ಬ": "b", "ಭ": "bh", "ಮ": "m",
  "ಯ": "y", "ರ": "r", "ಲ": "l", "ವ": "v", "ಶ": "sh",
  "ಷ": "sh", "ಸ": "s", "ಹ": "h", "ಳ": "l",
};

const INDEPENDENT_VOWELS: Record<string, string> = {
  "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
  "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
  "ಅ": "a", "ಆ": "aa", "ಇ": "i", "ಈ": "ee", "ಉ": "u", "ಊ": "oo",
  "ಎ": "e", "ಏ": "e", "ಐ": "ai", "ಒ": "o", "ಓ": "o", "ಔ": "au",
};

const MATRAS: Record<string, string> = {
  "ा": "a", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
  "े": "e", "ै": "ai", "ो": "o", "ौ": "au", "ं": "n", "ः": "h",
  "ಾ": "a", "ಿ": "i", "ೀ": "ee", "ು": "u", "ೂ": "oo",
  "ೆ": "e", "ೇ": "e", "ೈ": "ai", "ೊ": "o", "ೋ": "o", "ೌ": "au", "ಂ": "n", "ಃ": "h",
};

const VIRAMA = new Set(["्", "್"]);

function isAlphaChar(ch: string): boolean {
  return /^\p{L}$/u.test(ch);
}

export function transliterateToLatin(text: string): string {
  const out: string[] = [];
  const n = text.length;
  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (ch in INDEPENDENT_VOWELS) {
      out.push(INDEPENDENT_VOWELS[ch]);
    } else if (ch in CONSONANTS) {
      out.push(CONSONANTS[ch]);
      const nxt = i + 1 < n ? text[i + 1] : "";
      if (VIRAMA.has(nxt)) {
        i += 1;
      } else if (nxt in MATRAS) {
        out.push(MATRAS[nxt]);
        i += 1;
      } else if (nxt !== "" && nxt !== " " && nxt !== "\t" && (nxt in CONSONANTS || isAlphaChar(nxt))) {
        out.push("a");
      }
    } else if (ch in MATRAS) {
      out.push(MATRAS[ch]);
    } else if (!VIRAMA.has(ch)) {
      out.push(ch.toLowerCase());
    }
    i += 1;
  }
  return out.join("");
}
