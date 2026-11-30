import crypto from "node:crypto";
import { db } from "../store.js";
import type { DraftLineItem, InputMode, PaymentMode, TransactionDraft, VoiceIntent } from "../models.js";
import {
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
  normalizeText,
  replaceNumberWords,
  translateScriptSynonyms,
  transliterateToLatin,
} from "./languageMaps.js";

export interface ProductRecord {
  id: number;
  name: string;
  aliases: string[];
  unit: string;
  cost_price: number;
  selling_price: number;
  stock_qty: number;
}

export interface CustomerRecord {
  id: number;
  name: string;
  total_udhaar: number;
}

const NUM_RE = "\\d+(?:\\.\\d+)?";

export function loadCatalog(): { products: ProductRecord[]; customers: CustomerRecord[] } {
  const products: ProductRecord[] = [...db.products]
    .sort((a, b) => a.id - b.id)
    .map((r) => ({
      id: r.id,
      name: r.name,
      aliases: (r.aliases || "")
        .split(",")
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean),
      unit: r.unit,
      cost_price: r.cost_price,
      selling_price: r.selling_price,
      stock_qty: r.stock_qty,
    }));

  const customers: CustomerRecord[] = [...db.customers]
    .sort((a, b) => a.id - b.id)
    .map((r) => ({
      id: r.id,
      name: r.name,
      total_udhaar: r.total_udhaar,
    }));

  return { products, customers };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAscii(str: string): boolean {
  return /^[\x00-\x7F]*$/.test(str);
}

function toTitleCase(str: string): string {
  return str.replace(/\b\w/g, (c) => c.toUpperCase());
}

function containsAnyCue(textLower: string, cues: Iterable<string>): boolean {
  for (const cue of cues) {
    if (cue.includes(" ")) {
      if (textLower.includes(cue)) return true;
    } else if (isAscii(cue)) {
      const re = new RegExp(`(?<!\\w)${escapeRegex(cue)}(?!\\w)`);
      if (re.test(textLower)) return true;
    } else if (textLower.includes(cue)) {
      return true;
    }
  }
  return false;
}

function cleanPhrase(text: string): string {
  return text.replace(/^[ ,.\-:;]+|[ ,.\-:;]+$/g, "").replace(/\s+/g, " ");
}

function extractCustomerName(
  normalizedText: string,
  customers: CustomerRecord[]
): [string | null, string] {
  const textLower = normalizedText.toLowerCase();
  const latinText = transliterateToLatin(normalizedText);

  const sortedCustomers = [...customers].sort((a, b) => b.name.length - a.name.length);
  for (const cust of sortedCustomers) {
    const cnameLower = cust.name.toLowerCase();
    const re = new RegExp(`(?<!\\w)${escapeRegex(cnameLower)}(?!\\w)`);
    if (re.test(textLower) || re.test(latinText)) {
      let stripped = normalizedText.replace(
        new RegExp(`^\\s*${escapeRegex(cnameLower)}\\s+(?:ko|ke\\s+naam\\s+pe|ke|ne|ka|ge)\\b\\s*`, "i"),
        ""
      );
      if (stripped === normalizedText) {
        stripped = normalizedText.replace(
          /^\s*[^\s,\d]+\s+(?:ko|ke\s+naam\s+pe|ke|ne|ka|ge|को|ने|ಗೆ)\s*/i,
          ""
        );
      }
      return [cust.name, cleanPhrase(stripped)];
    }
  }

  const markerPatterns: RegExp[] = [
    /^\s*([^\s,\d]+(?:\s+[^\s,\d]+)?)\s+(?:ke\s+naam\s+pe|ko|ke|ne|ge|को|ने|ಗೆ)\b\s*/i,
    /\b(?:for|to|from|customer)\s+([^\s,\d]+)\b/i,
  ];
  for (let idx = 0; idx < markerPatterns.length; idx++) {
    const match = markerPatterns[idx].exec(normalizedText);
    if (!match) continue;
    const candidateRaw = match[1].replace(/^[ ,.]+|[ ,.]+$/g, "");
    const candidateLatin = transliterateToLatin(candidateRaw).trim();
    const wordsToCheck = [
      ...candidateRaw.split(/\s+/).map((w) => w.toLowerCase()),
      ...candidateLatin.split(/\s+/).map((w) => w.toLowerCase()),
    ].filter(Boolean);

    if (wordsToCheck.some((w) => NON_CUSTOMER_WORDS.has(w))) continue;
    if (wordsToCheck.some((w) => w in UNIT_ALIASES)) continue;

    const displayName = isAscii(candidateRaw)
      ? toTitleCase(candidateRaw)
      : toTitleCase(candidateLatin) || candidateRaw;

    if (idx === 0) {
      const remainder = normalizedText.slice(match.index + match[0].length).trim();
      return [displayName, cleanPhrase(remainder)];
    }
    const cleaned = (
      normalizedText.slice(0, match.index) +
      " " +
      normalizedText.slice(match.index + match[0].length)
    ).trim();
    return [displayName, cleanPhrase(cleaned)];
  }

  return [null, normalizedText];
}

function splitPaymentTail(text: string): [string, string] {
  const boundaryPatterns: RegExp[] = [
    /(?:,|\s)+(?:baaki|baki|rest|remaining|बाकी|ಬಾಕಿ)\b/i,
    new RegExp(
      `(?:,|\\s)+${NUM_RE}\\s*(?:rs|rupaye|rupees|rupaayi|रुपये|ರೂಪಾಯಿ)?\\s*(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu|paid|diya|diye|kottu|नकद|यूपीआई|ನಗದು)\\b`,
      "i"
    ),
    /(?:,|\s)+(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu|udhaar|udhar|saala|udri|credit|नकद|यूपीआई|उधार|ಸಾಲ|ಉದ್ರಿ|ನಗದು)\b/i,
  ];
  let earliest: number | null = null;
  for (const pat of boundaryPatterns) {
    const m = pat.exec(text);
    if (m && (earliest === null || m.index < earliest)) {
      earliest = m.index;
    }
  }
  if (earliest !== null && earliest > 0) {
    return [cleanPhrase(text.slice(0, earliest)), cleanPhrase(text.slice(earliest))];
  }
  return [text, ""];
}

function extractPaymentInfo(
  fullText: string,
  paymentTail: string,
  totalAmount: number
): [PaymentMode, number, number, string[]] {
  const warnings: string[] = [];
  const fullLower = fullText.toLowerCase();

  const hasCash = containsAnyCue(fullLower, CASH_KEYWORDS);
  const hasUpi = containsAnyCue(fullLower, UPI_KEYWORDS);
  const hasUdhaar = containsAnyCue(fullLower, UDHAAR_KEYWORDS);
  const hasRemainder = containsAnyCue(fullLower, REMAINDER_KEYWORDS);

  let explicitPaid: number | null = null;
  const paidPatterns: RegExp[] = [
    new RegExp(`(?:paid|diya|diye|kottu|bhara)\\s*(?:rs\\.?|₹)?\\s*(${NUM_RE})`, "i"),
    new RegExp(
      `(${NUM_RE})\\s*(?:rs\\.?|rupees|rupaye|rupaayi|रुपये|रुपए|ರೂಪಾಯಿ|₹)?\\s*(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu|paid|diya|diye|kottu|नकद|यूपीआई|ನಗದು)`,
      "i"
    ),
    new RegExp(`(?:cash|upi|phonepe|gpay|paytm|nagad|nagadu)\\s*(?:rs\\.?|₹)?\\s*(${NUM_RE})`, "i"),
  ];

  const searchZone = paymentTail || fullText;
  for (const pat of paidPatterns) {
    const m = pat.exec(searchZone);
    if (m) {
      explicitPaid = Number(m[1]);
      break;
    }
  }

  if (
    explicitPaid === null &&
    paymentTail &&
    (hasUdhaar || hasRemainder) &&
    (hasCash || hasUpi || containsAnyCue(paymentTail.toLowerCase(), CURRENCY_WORDS))
  ) {
    const mNum = new RegExp(`\\b(${NUM_RE})\\b`).exec(paymentTail);
    if (mNum) {
      explicitPaid = Number(mNum[1]);
    }
  }

  let paymentMode: PaymentMode;
  if (
    hasUdhaar &&
    ((explicitPaid !== null && explicitPaid > 0) || (hasRemainder && (hasCash || hasUpi)))
  ) {
    paymentMode = "PARTIAL";
  } else if (
    explicitPaid !== null &&
    totalAmount > 0 &&
    explicitPaid > 0 &&
    explicitPaid < totalAmount &&
    (hasRemainder || hasUdhaar)
  ) {
    paymentMode = "PARTIAL";
  } else if (hasUdhaar) {
    paymentMode = "UDHAAR";
  } else if (hasUpi) {
    paymentMode = "UPI";
  } else {
    paymentMode = "CASH";
  }

  let paidAmount = 0;
  let udhaarAmount = 0;

  if (paymentMode === "PARTIAL") {
    if (explicitPaid === null) {
      paidAmount = 0;
      udhaarAmount = Math.round(totalAmount * 100) / 100;
      warnings.push(
        "Partial payment detected, but paid amount was unclear. Please enter the paid amount manually."
      );
    } else {
      const capped = totalAmount > 0 ? Math.min(explicitPaid, totalAmount) : explicitPaid;
      paidAmount = Math.round(capped * 100) / 100;
      udhaarAmount = Math.round(Math.max(0, totalAmount - paidAmount) * 100) / 100;
    }
  } else if (paymentMode === "UDHAAR") {
    paidAmount = 0;
    udhaarAmount = Math.round(totalAmount * 100) / 100;
  } else {
    paidAmount = Math.round(totalAmount * 100) / 100;
    udhaarAmount = 0;
  }

  return [paymentMode, paidAmount, udhaarAmount, warnings];
}

function splitInlineMultiItems(chunk: string): string[] {
  const splitPoints: number[] = [];
  const numFinder = new RegExp(`\\b${NUM_RE}\\b`, "g");
  let m: RegExpExecArray | null;
  while ((m = numFinder.exec(chunk)) !== null) {
    const idx = m.index;
    if (idx === 0) continue;
    const before = chunk.slice(0, idx);
    if (/\d$/.test(before) || /\d\.$/.test(before)) continue;
    if (/(?:\bat\s+|\bfor\s+|@\s+)$/i.test(before)) continue;
    splitPoints.push(idx);
  }

  if (splitPoints.length === 0) return [chunk];

  const parts: string[] = [];
  let prev = 0;
  for (const sp of splitPoints) {
    const seg = chunk.slice(prev, sp).trim();
    if (seg) parts.push(seg);
    prev = sp;
  }
  const tail = chunk.slice(prev).trim();
  if (tail) parts.push(tail);

  if (parts.length <= 1) return [chunk];

  const merged: string[] = [];
  for (const part of parts) {
    if (merged.length > 0 && /^(?:at|for|@|rs|rupees|rupaye|rupaayi)\b/i.test(part)) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else if (merged.length > 0 && !/[a-zA-Z\u0900-\u097F\u0C80-\u0CFF]{2,}/.test(part)) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else {
      merged.push(part);
    }
  }
  return merged;
}

/**
 * Ratcliff/Obershelp similarity matching Python's difflib.SequenceMatcher.ratio().
 */
function sequenceMatcherRatio(a: string, b: string): number {
  if (!a.length && !b.length) return 1.0;
  if (!a.length || !b.length) return 0.0;

  function longestMatch(aStart: number, aEnd: number, bStart: number, bEnd: number) {
    let bestI = aStart;
    let bestJ = bStart;
    let bestSize = 0;
    const j2len = new Map<number, number>();
    for (let i = aStart; i < aEnd; i++) {
      const newj2len = new Map<number, number>();
      for (let j = bStart; j < bEnd; j++) {
        if (a[i] === b[j]) {
          const k = (j2len.get(j - 1) ?? 0) + 1;
          newj2len.set(j, k);
          if (k > bestSize) {
            bestI = i - k + 1;
            bestJ = j - k + 1;
            bestSize = k;
          }
        }
      }
      j2len.clear();
      for (const [k, v] of newj2len.entries()) j2len.set(k, v);
    }
    return { i: bestI, j: bestJ, size: bestSize };
  }

  let matches = 0;
  const queue: Array<[number, number, number, number]> = [[0, a.length, 0, b.length]];
  while (queue.length > 0) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const { i, j, size } = longestMatch(alo, ahi, blo, bhi);
    if (size > 0) {
      matches += size;
      if (alo < i && blo < j) queue.push([alo, i, blo, j]);
      if (i + size < ahi && j + size < bhi) queue.push([i + size, ahi, j + size, bhi]);
    }
  }
  return (2.0 * matches) / (a.length + b.length);
}

const MATCH_NOISE = new Set([
  "diya", "diye", "liya", "liye", "becha", "bechi", "sold", "sell",
  "stock", "mein", "me", "add", "karo", "kardo", "haaki", "haki",
  "hakri", "likh", "do", "bareyiri", "maadi", "kharida", "ge",
  "दिया", "लिया", "बेचा", "स्टॉक", "में", "जोड़ो",
  "ಕೊಟ್ಟೆ", "ಮಾರಿದೆ", "ಹಾಕಿ", "ಬರೆಯಿರಿ",
]);

function matchProduct(phrase: string, products: ProductRecord[]): ProductRecord | null {
  const cleaned = cleanPhrase(phrase.toLowerCase());
  if (!cleaned) return null;

  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => !MATCH_NOISE.has(t) && !CURRENCY_WORDS.has(t));
  const query = tokens.join(" ").trim();
  if (!query) return null;

  for (const prod of products) {
    if (query === prod.name.toLowerCase() || prod.aliases.includes(query)) {
      return prod;
    }
  }

  let bestProd: ProductRecord | null = null;
  let bestScore = 0;
  const queryTokens = new Set(query.split(/\s+/));

  for (const prod of products) {
    const candidates = [prod.name.toLowerCase(), ...prod.aliases];
    for (const cand of candidates) {
      if (!cand) continue;
      if (query.includes(cand) || cand.includes(query)) {
        const score = 0.85 + Math.min(0.14, cand.length / 100.0);
        if (score > bestScore) {
          bestScore = score;
          bestProd = prod;
        }
      }
      const candTokens = new Set(cand.split(/\s+/));
      let overlapCount = 0;
      for (const qt of queryTokens) {
        if (candTokens.has(qt)) overlapCount++;
      }
      if (overlapCount > 0) {
        const score = overlapCount / Math.max(queryTokens.size, candTokens.size);
        if (score > bestScore && score >= 0.5) {
          bestScore = score;
          bestProd = prod;
        }
      }
    }
  }

  if (bestProd !== null && bestScore >= 0.65) {
    return bestProd;
  }

  let fuzzyBest: ProductRecord | null = null;
  let fuzzyRatio = 0;
  for (const prod of products) {
    const candidates = [prod.name.toLowerCase(), ...prod.aliases];
    for (const cand of candidates) {
      const ratio = sequenceMatcherRatio(query, cand);
      if (ratio > fuzzyRatio) {
        fuzzyRatio = ratio;
        fuzzyBest = prod;
      }
    }
  }

  if (fuzzyBest !== null && fuzzyRatio >= 0.72) {
    return fuzzyBest;
  }

  return null;
}

const CHUNK_NOISE_TOKENS = new Set([
  "diya", "diye", "liya", "liye", "becha", "bechi", "sold", "sell", "sale",
  "stock", "mein", "me", "add", "karo", "kardo", "haaki", "haki", "hakri",
  "likh", "do", "bareyiri", "maadi", "kharida", "ge", "ka", "ki", "ke",
  "of", "for", "packets", "packet", "pieces", "piece",
  "दिया", "लिया", "बेचा", "स्टॉक", "में", "जोड़ो", "लिख", "दो",
  "ಕೊಟ್ಟೆ", "ಮಾರಿದೆ", "ಹಾಕಿ", "ಬರೆಯಿರಿ", "ಸಾಲ",
]);

function parseSingleItemChunk(
  chunk: string,
  products: ProductRecord[],
  useCostPrice = false
): [DraftLineItem | null, string[]] {
  const warnings: string[] = [];
  let working = cleanPhrase(chunk);
  if (!working) return [null, warnings];

  let explicitUnitPrice: number | null = null;
  const priceRe = new RegExp(
    `(?:\\bat\\b|@)\\s*(?:rs\\.?|₹)?\\s*(${NUM_RE})\\s*(?:rs\\.?|rupees|rupaye|rupaayi|₹)?`,
    "i"
  );
  const priceMatch = priceRe.exec(working);
  if (priceMatch) {
    explicitUnitPrice = Number(priceMatch[1]);
    working = cleanPhrase(
      working.slice(0, priceMatch.index) + " " + working.slice(priceMatch.index + priceMatch[0].length)
    );
  }

  let qty = 1.0;
  let rawUnitNorm: string | null = null;
  let unitFactor = 1.0;

  const qtyUnitRe = new RegExp(`(?<!\\w)(${NUM_RE})\\s*([^\\W\\d_]+)?`, "u");
  const qtyUnitMatch = qtyUnitRe.exec(working);
  let phrasePart: string;

  if (qtyUnitMatch) {
    const qtyVal = Number(qtyUnitMatch[1]);
    const maybeUnit = (qtyUnitMatch[2] || "").toLowerCase();
    if (maybeUnit in UNIT_ALIASES) {
      [rawUnitNorm, unitFactor] = UNIT_ALIASES[maybeUnit];
      phrasePart =
        working.slice(0, qtyUnitMatch.index) +
        " " +
        working.slice(qtyUnitMatch.index + qtyUnitMatch[0].length);
    } else {
      phrasePart =
        working.slice(0, qtyUnitMatch.index) +
        " " +
        (qtyUnitMatch[2] || "") +
        " " +
        working.slice(qtyUnitMatch.index + qtyUnitMatch[0].length);
    }
    qty = qtyVal * unitFactor;
  } else {
    phrasePart = working;
  }

  const phraseClean = cleanPhrase(phrasePart);
  const meaningfulTokens = phraseClean
    .split(/\s+/)
    .filter(
      (t) =>
        t &&
        !CHUNK_NOISE_TOKENS.has(t.toLowerCase()) &&
        !CURRENCY_WORDS.has(t.toLowerCase())
    );
  const productPhrase = meaningfulTokens.join(" ").trim();
  if (!productPhrase) return [null, warnings];

  const matched = matchProduct(productPhrase, products);
  if (!matched) {
    const unit = rawUnitNorm || "pcs";
    const roundedQty = Math.round(qty * 1000) / 1000;
    const unitPrice = explicitUnitPrice !== null ? explicitUnitPrice : 0.0;
    const lineTotal = Math.round(roundedQty * unitPrice * 100) / 100;
    warnings.push(
      `Unknown product '${productPhrase}'. Please choose an existing product or enter its price manually.`
    );
    return [
      {
        product_id: null,
        product_name: toTitleCase(productPhrase),
        unit,
        quantity: roundedQty,
        unit_price: unitPrice,
        cost_price: 0.0,
        line_total: lineTotal,
        available_stock: 0.0,
        stock_sufficient: true,
      },
      warnings,
    ];
  }

  let finalQty = qty;
  if (rawUnitNorm && rawUnitNorm !== matched.unit) {
    if (matched.unit !== "kg" && matched.unit !== "litre") {
      finalQty = qty / unitFactor;
    }
  }
  finalQty = Math.round(finalQty * 1000) / 1000;

  const unitPrice =
    explicitUnitPrice !== null
      ? explicitUnitPrice
      : useCostPrice
      ? matched.cost_price
      : matched.selling_price;

  const costPrice =
    useCostPrice && explicitUnitPrice !== null ? explicitUnitPrice : matched.cost_price;
  const lineTotal = Math.round(finalQty * unitPrice * 100) / 100;
  const stockOk = useCostPrice ? true : finalQty <= matched.stock_qty;

  if (!stockOk) {
    warnings.push(
      `Insufficient stock for ${matched.name}: requested ${finalQty} ${matched.unit}, only ${matched.stock_qty} ${matched.unit} available.`
    );
  }

  return [
    {
      product_id: matched.id,
      product_name: matched.name,
      unit: matched.unit,
      quantity: finalQty,
      unit_price: unitPrice,
      cost_price: costPrice,
      line_total: lineTotal,
      available_stock: matched.stock_qty,
      stock_sufficient: stockOk,
    },
    warnings,
  ];
}

function extractItems(
  itemsText: string,
  products: ProductRecord[],
  useCostPrice = false
): [DraftLineItem[], string[]] {
  const items: DraftLineItem[] = [];
  const warnings: string[] = [];

  const rawChunks = itemsText
    .split(ITEM_SEPARATORS_RE)
    .map((c) => c.trim())
    .filter(Boolean);

  const expandedChunks: string[] = [];
  for (const chunk of rawChunks) {
    expandedChunks.push(...splitInlineMultiItems(chunk));
  }

  for (const chunk of expandedChunks) {
    const [parsedItem, chunkWarnings] = parseSingleItemChunk(chunk, products, useCostPrice);
    warnings.push(...chunkWarnings);
    if (parsedItem !== null) items.push(parsedItem);
  }

  return [items, warnings];
}

function detectIntent(normalizedLower: string, paymentTailLower: string): VoiceIntent {
  if (
    containsAnyCue(normalizedLower, QUERY_CUES) ||
    /\b(?:kis\s+kis|kiska|kis\s+ka|who\s+owes|pending|baaki\s+hai|baki\s+hai)\b/.test(normalizedLower)
  ) {
    return "QUERY";
  }

  if (containsAnyCue(normalizedLower, EXPENSE_CUES)) return "EXPENSE";

  if (
    containsAnyCue(normalizedLower, PRICE_UPDATE_CUES) ||
    (/\bbele\b/.test(normalizedLower) &&
      /\b(?:maadi|madi|badalisi|set)\b/.test(normalizedLower) &&
      !/\b(?:kg|kilo|gram)\b/.test(normalizedLower))
  ) {
    return "PRICE_UPDATE";
  }

  if (containsAnyCue(normalizedLower, REPAYMENT_CUES)) return "UDHAAR_PAYMENT";
  if (containsAnyCue(normalizedLower, RESTOCK_CUES)) return "RESTOCK";

  if (
    containsAnyCue(normalizedLower, SALE_CUES) ||
    containsAnyCue(normalizedLower, CASH_KEYWORDS) ||
    containsAnyCue(normalizedLower, UPI_KEYWORDS) ||
    containsAnyCue(normalizedLower, UDHAAR_KEYWORDS) ||
    Boolean(paymentTailLower)
  ) {
    return "SALE";
  }

  return "UNKNOWN";
}

function parseExpense(normalizedText: string): [string, string, number, "CASH" | "UPI", string[]] {
  const warnings: string[] = [];
  const lower = normalizedText.toLowerCase();
  const paymentMode: "CASH" | "UPI" = containsAnyCue(lower, UPI_KEYWORDS) ? "UPI" : "CASH";

  let amount = 0;
  const mAmt = new RegExp(`(${NUM_RE})`).exec(normalizedText);
  if (mAmt) {
    amount = Number(mAmt[1]);
  } else {
    warnings.push("Expense amount was not detected. Please enter the amount manually.");
  }

  let category = "Shop Operations";
  if (["bijli", "electricity", "current", "बिजली", "ಕರೆಂಟ್"].some((k) => lower.includes(k))) {
    category = "Utilities";
  } else if (["rent", "kiraya", "badige", "किराया", "ಬಾಡಿಗೆ"].some((k) => lower.includes(k))) {
    category = "Rent";
  } else if (["hamali", "transport", "diesel", "petrol", "auto"].some((k) => lower.includes(k))) {
    category = "Transport";
  }

  let titleText = normalizedText.replace(new RegExp(`\\b${NUM_RE}\\b`, "g"), " ");
  titleText = titleText.replace(
    /\b(?:rs|rupees|rupaye|rupaayi|cash|upi|phonepe|gpay|paytm|paid|kharch|kharcha|kharchu|expense|hua|aayitu|se|bhara|diya|mein|me|रुपये|रुपए|खर्च|खर्चा|हुआ|भरा|ರೂಪಾಯಿ|ಖರ್ಚು|ಆಯಿತು)\b/gi,
    " "
  );
  titleText = cleanPhrase(titleText);
  if (!titleText) titleText = category;

  return [
    isAscii(titleText) ? toTitleCase(titleText) : titleText,
    category,
    Math.round(amount * 100) / 100,
    paymentMode,
    warnings,
  ];
}

function parseRepayment(
  normalizedText: string,
  customerName: string | null
): [number, "CASH" | "UPI", string[]] {
  const warnings: string[] = [];
  const lower = normalizedText.toLowerCase();
  const paymentMode: "CASH" | "UPI" = containsAnyCue(lower, UPI_KEYWORDS) ? "UPI" : "CASH";

  let amount = 0;
  const mAmt = new RegExp(`(${NUM_RE})`).exec(normalizedText);
  if (mAmt) {
    amount = Number(mAmt[1]);
  } else {
    warnings.push("Repayment amount was not detected. Please enter the amount manually.");
  }

  if (!customerName) {
    warnings.push("Customer name is missing for Udhaar repayment. Please select or type the customer.");
  }

  return [Math.round(amount * 100) / 100, paymentMode, warnings];
}

function parsePriceUpdate(
  itemsText: string,
  products: ProductRecord[]
): [DraftLineItem[], number | null, string[]] {
  const warnings: string[] = [];
  let newPrice: number | null = null;

  const allNums = itemsText.match(new RegExp(`${NUM_RE}`, "g"));
  if (allNums && allNums.length > 0) {
    newPrice = Number(allNums[allNums.length - 1]);
  }

  let stripped = itemsText.replace(new RegExp(`\\b${NUM_RE}\\b`, "g"), " ");
  stripped = stripped.replace(
    /\b(?:ka|ki|ke|rate|price|daam|dam|bhav|bele|keemat|kimat|kar|do|kardo|maadi|madi|set|update|change|badhao|ghatao|rs|rupees|rupaye|rupaayi|kilo|kg|litre|packet|to|per|का|की|के|रेट|दाम|भाव|कीमत|कर|दो|रुपये|ಬೆಲೆ|ರೇಟ್|ಮಾಡಿ|ರೂಪಾಯಿ)\b/gi,
    " "
  );
  stripped = cleanPhrase(stripped);
  const matched = stripped ? matchProduct(stripped, products) : null;

  const items: DraftLineItem[] = [];
  if (matched) {
    items.push({
      product_id: matched.id,
      product_name: matched.name,
      unit: matched.unit,
      quantity: 1.0,
      unit_price: newPrice !== null ? newPrice : matched.selling_price,
      cost_price: matched.cost_price,
      line_total: newPrice !== null ? newPrice : matched.selling_price,
      available_stock: matched.stock_qty,
      stock_sufficient: true,
    });
  } else {
    warnings.push("Product for price update was not recognized. Please select a product manually.");
  }

  if (newPrice === null || newPrice <= 0) {
    newPrice = null;
    warnings.push("New price was not detected. Please enter the updated price manually.");
  }

  return [items, newPrice, warnings];
}

function buildSpokenPrompt(draft: TransactionDraft): string {
  const intent = draft.intent;
  if (intent === "SALE") {
    const items = draft.items;
    if (items.length === 0) {
      return "I could not identify any products in this sale. Please edit or re-speak.";
    }
    const itemParts = items.map((it) => {
      const qtyStr = `${it.quantity} ${it.unit}`;
      if (it.product_id === null && it.unit_price === 0) {
        return `${qtyStr} ${it.product_name} (price needed)`;
      }
      return `${qtyStr} ${it.product_name} for ₹${it.line_total}`;
    });
    const custPart = draft.customer_name ? ` for ${draft.customer_name}` : "";
    const mode = draft.payment_mode;
    let payPart: string;
    if (mode === "PARTIAL") {
      payPart = `Paid ₹${draft.paid_amount}, remaining ₹${draft.udhaar_amount} udhaar.`;
    } else if (mode === "UDHAAR") {
      payPart = `Full ₹${draft.udhaar_amount} added to udhaar.`;
    } else {
      payPart = `Paid ₹${draft.paid_amount} by ${mode}.`;
    }
    return `Sale${custPart}: ${itemParts.join(", ")}. Total ₹${draft.total_amount}. ${payPart} Please confirm to save.`;
  }

  if (intent === "UDHAAR_PAYMENT") {
    const cust = draft.customer_name || "customer";
    if (draft.repayment_amount <= 0) {
      return `Udhaar repayment from ${cust}, amount needed. Please enter the amount.`;
    }
    return `Udhaar repayment of ₹${draft.repayment_amount} from ${cust} via ${draft.payment_mode}. Please confirm to save.`;
  }

  if (intent === "RESTOCK") {
    if (draft.items.length === 0) {
      return "Restock command detected, but no products matched. Please select items manually.";
    }
    const parts = draft.items.map((it) => `${it.quantity} ${it.unit} ${it.product_name}`);
    return `Add stock: ${parts.join(", ")}. Estimated cost ₹${draft.total_amount}. Please confirm to save.`;
  }

  if (intent === "EXPENSE") {
    if (draft.expense_amount <= 0) {
      return `Expense '${draft.expense_title}', amount needed. Please enter the amount.`;
    }
    return `Expense: ${draft.expense_title} for ₹${draft.expense_amount} via ${draft.payment_mode}. Please confirm to save.`;
  }

  if (intent === "PRICE_UPDATE") {
    if (draft.items.length === 0 || draft.new_price === null) {
      return "Price update incomplete. Please select the product and new price manually.";
    }
    return `Update selling price of ${draft.items[0].product_name} to ₹${draft.new_price}. Please confirm to save.`;
  }

  if (intent === "QUERY") {
    return "Fetching your shop summary now.";
  }

  return "Sorry, I could not understand that command. Please try again or enter it manually.";
}

export function parseCommand(
  text: string,
  language = "en-IN",
  inputMode: InputMode = "VOICE",
  catalogOverride?: { products?: ProductRecord[]; customers?: CustomerRecord[] }
): TransactionDraft {
  const loaded = loadCatalog();
  const products = catalogOverride?.products ?? loaded.products;
  const customers = catalogOverride?.customers ?? loaded.customers;

  const rawText = text.trim();
  let normalized = normalizeText(rawText);
  normalized = translateScriptSynonyms(normalized);
  normalized = replaceNumberWords(normalized);

  const [customerName, textWithoutCustomer] = extractCustomerName(normalized, customers);
  const [itemsClause, paymentTail] = splitPaymentTail(textWithoutCustomer);

  let intent = detectIntent(normalized.toLowerCase(), paymentTail.toLowerCase());

  const draft: TransactionDraft = {
    client_request_id: `draft-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
    intent,
    language,
    input_mode: inputMode,
    confidence: 0.85,
    customer_name: customerName,
    payment_mode: "CASH",
    items: [],
    total_amount: 0.0,
    paid_amount: 0.0,
    udhaar_amount: 0.0,
    repayment_amount: 0.0,
    expense_title: null,
    expense_category: "Shop Operations",
    expense_amount: 0.0,
    new_price: null,
    needs_confirmation: intent !== "QUERY" && intent !== "UNKNOWN",
    spoken_prompt: "",
    answer_text: "",
    warnings: [],
    raw_text: rawText,
  };

  if (intent === "QUERY") {
    draft.confidence = 0.9;
    draft.needs_confirmation = false;
    draft.spoken_prompt = buildSpokenPrompt(draft);
    return draft;
  }

  if (intent === "EXPENSE") {
    const [title, category, amount, mode, expWarnings] = parseExpense(normalized);
    draft.customer_name = null;
    draft.expense_title = title;
    draft.expense_category = category;
    draft.expense_amount = amount;
    draft.total_amount = amount;
    draft.paid_amount = amount;
    draft.payment_mode = mode;
    draft.warnings.push(...expWarnings);
    draft.confidence = amount > 0 ? 0.85 : 0.45;
    draft.spoken_prompt = buildSpokenPrompt(draft);
    return draft;
  }

  if (intent === "UDHAAR_PAYMENT") {
    const [amount, mode, repayWarnings] = parseRepayment(textWithoutCustomer, customerName);
    draft.repayment_amount = amount;
    draft.total_amount = amount;
    draft.paid_amount = amount;
    draft.payment_mode = mode;
    draft.warnings.push(...repayWarnings);
    draft.confidence = amount > 0 && customerName ? 0.9 : 0.5;
    draft.spoken_prompt = buildSpokenPrompt(draft);
    return draft;
  }

  if (intent === "PRICE_UPDATE") {
    const [items, newPrice, priceWarnings] = parsePriceUpdate(textWithoutCustomer, products);
    draft.customer_name = null;
    draft.items = items;
    draft.new_price = newPrice;
    draft.warnings.push(...priceWarnings);
    draft.confidence = items.length > 0 && newPrice !== null ? 0.85 : 0.45;
    draft.spoken_prompt = buildSpokenPrompt(draft);
    return draft;
  }

  if (intent === "RESTOCK") {
    const [items, itemWarnings] = extractItems(itemsClause, products, true);
    const totalCost = Math.round(items.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
    draft.customer_name = null;
    draft.items = items;
    draft.total_amount = totalCost;
    draft.paid_amount = totalCost;
    draft.payment_mode = containsAnyCue(normalized.toLowerCase(), UPI_KEYWORDS) ? "UPI" : "CASH";
    draft.warnings.push(...itemWarnings);
    if (items.length === 0) {
      draft.warnings.push("No products recognized for restock. Please select items manually.");
      draft.confidence = 0.4;
    }
    draft.spoken_prompt = buildSpokenPrompt(draft);
    return draft;
  }

  const [items, itemWarnings] = extractItems(itemsClause, products, false);
  const hasKnownProduct = items.some((it) => it.product_id !== null);
  const hasExplicitQty = new RegExp(`\\b${NUM_RE}\\b`).test(itemsClause);
  if (intent === "UNKNOWN" && items.length > 0 && (hasKnownProduct || hasExplicitQty)) {
    intent = "SALE";
    draft.intent = "SALE";
    draft.needs_confirmation = true;
  }

  if (intent === "SALE") {
    const totalAmount = Math.round(items.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
    const [paymentMode, paidAmount, udhaarAmount, payWarnings] = extractPaymentInfo(
      normalized,
      paymentTail,
      totalAmount
    );
    draft.items = items;
    draft.total_amount = totalAmount;
    draft.payment_mode = paymentMode;
    draft.paid_amount = paidAmount;
    draft.udhaar_amount = udhaarAmount;
    draft.warnings.push(...itemWarnings, ...payWarnings);

    if (items.length === 0) {
      draft.warnings.push("No products recognized in the command. Please add items manually.");
      draft.confidence = 0.35;
    }
    if ((paymentMode === "UDHAAR" || paymentMode === "PARTIAL") && !customerName) {
      draft.warnings.push(
        "Customer name is missing for Udhaar/Partial payment. Please enter customer name before saving."
      );
      draft.confidence = Math.min(draft.confidence, 0.55);
    }
    if (items.some((it) => it.product_id === null)) {
      draft.confidence = Math.min(draft.confidence, 0.6);
    }

    draft.spoken_prompt = buildSpokenPrompt(draft);
    return draft;
  }

  draft.confidence = 0.2;
  draft.needs_confirmation = false;
  draft.warnings.push(
    "Command was not understood. Please re-speak or use the manual entry buttons."
  );
  draft.spoken_prompt = buildSpokenPrompt(draft);
  return draft;
}
