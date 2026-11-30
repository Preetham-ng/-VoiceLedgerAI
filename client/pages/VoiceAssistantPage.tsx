import { useEffect, useState } from "react";
import { Mic, MicOff, Volume2 } from "lucide-react";
import { api, formatINR } from "../api";
import type { Translations, UiLang } from "../i18n";
import type {
  ExpensePaymentMode,
  PaymentMode,
  ProductOut,
  TransactionDraft,
} from "../types";

interface VoiceAssistantPageProps {
  t: Translations;
  uiLang: UiLang;
  products: ProductOut[];
  onRefresh: () => Promise<void>;
}

const SAMPLE_COMMANDS: Array<{ label: string; lang: "en-IN" | "hi-IN" | "kn-IN"; text: string }> = [
  {
    label: "Hinglish Partial Sale",
    lang: "en-IN",
    text: "Ramesh ko 2 kilo chawal aur 1 litre tel diya, 150 UPI diya baaki udhaar",
  },
  {
    label: "Hindi Devanagari Udhaar",
    lang: "hi-IN",
    text: "रमेश को दो किलो चावल और एक लीटर तेल उधार लिख दो",
  },
  {
    label: "Kannada Script Sale",
    lang: "kn-IN",
    text: "ರಮೇಶ್ ಗೆ ಎರಡು ಕೆಜಿ ಅಕ್ಕಿ ಮತ್ತು ಒಂದು ಲೀಟರ್ ಎಣ್ಣೆ ಸಾಲ ಬರೆಯಿರಿ",
  },
  {
    label: "Udhaar Repayment",
    lang: "hi-IN",
    text: "Suresh ne 200 rupaye UPI se udhaar wapas kiye",
  },
  {
    label: "Mandi Restock",
    lang: "hi-IN",
    text: "10 kilo cheeni aur 5 kilo chawal stock mein add karo",
  },
  {
    label: "Shop Expense",
    lang: "hi-IN",
    text: "Bijli bill 450 rupaye UPI se kharch hua",
  },
  {
    label: "Kannada Price Update",
    lang: "kn-IN",
    text: "Akki bele 65 rupaayi maadi",
  },
  {
    label: "Ask Profit (Kannada)",
    lang: "kn-IN",
    text: "Ivattina laabha eshtu?",
  },
];

function uiLangToVoiceLocale(uiLang: UiLang): "en-IN" | "hi-IN" | "kn-IN" {
  if (uiLang === "hi") return "hi-IN";
  if (uiLang === "kn") return "kn-IN";
  return "en-IN";
}

export function VoiceAssistantPage({
  t,
  uiLang,
  products,
  onRefresh,
}: VoiceAssistantPageProps) {
  const [language, setLanguage] = useState<"en-IN" | "hi-IN" | "kn-IN">(() =>
    uiLangToVoiceLocale(uiLang)
  );
  const [command, setCommand] = useState("");
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [draft, setDraft] = useState<TransactionDraft | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    setLanguage(uiLangToVoiceLocale(uiLang));
  }, [uiLang]);

  const speakText = (text: string, lang: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang;
    window.speechSynthesis.speak(utter);
  };

  const runParse = async (textToParse: string, mode: "VOICE" | "MANUAL_TEXT", langOverride?: string) => {
    const trimmed = textToParse.trim();
    if (!trimmed) return;
    const activeLang = langOverride || language;
    setParsing(true);
    setFeedback(null);
    try {
      const parsed = await api.parseVoice({
        text: trimmed,
        language: activeLang,
        input_mode: mode,
      });
      const normalizedDraft: TransactionDraft = {
        ...parsed,
        answer_text: parsed.answer_text ?? "",
        spoken_prompt: parsed.spoken_prompt ?? "",
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
      setDraft(normalizedDraft);
      const speechLine = normalizedDraft.answer_text || normalizedDraft.spoken_prompt || "";
      if (speechLine) {
        speakText(speechLine, activeLang);
      }
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to parse command" });
    } finally {
      setParsing(false);
    }
  };

  const startListening = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error: string }) => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error: string }) => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setFeedback({
        type: "error",
        text: "Browser microphone speech recognition is unavailable in this environment. Type a command or select a sample below.",
      });
      return;
    }

    const rec = new SpeechRec();
    rec.lang = language;
    rec.interimResults = false;
    setListening(true);
    setFeedback(null);
    rec.onresult = (ev) => {
      const transcript = ev.results[0][0].transcript;
      setCommand(transcript);
      void runParse(transcript, "VOICE");
    };
    rec.onerror = (ev) => {
      setFeedback({ type: "error", text: `Voice recognition error: ${ev.error}` });
      setListening(false);
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  const updateDraftItem = (idx: number, patch: { product_id?: number; quantity?: number }) => {
    if (!draft) return;
    const nextItems = draft.items.map((item, i) => {
      if (i !== idx) return item;
      const matched =
        patch.product_id !== undefined
          ? products.find((p) => p.id === patch.product_id) ?? null
          : products.find((p) => p.id === item.product_id) ?? null;
      const qty = patch.quantity !== undefined ? Math.max(0.001, patch.quantity) : item.quantity;
      const unitPrice = matched
        ? draft.intent === "RESTOCK"
          ? matched.cost_price
          : matched.selling_price
        : item.unit_price;
      const lineTotal = Math.round(qty * unitPrice * 100) / 100;
      const availableStock = matched ? matched.stock_qty : item.available_stock;
      return {
        ...item,
        product_id: matched ? matched.id : item.product_id,
        product_name: matched ? matched.name : item.product_name,
        unit: matched ? matched.unit : item.unit,
        quantity: qty,
        unit_price: unitPrice,
        line_total: lineTotal,
        available_stock: availableStock,
        stock_sufficient: draft.intent === "RESTOCK" ? true : qty <= availableStock,
      };
    });

    const nextTotal = Math.round(nextItems.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
    const nextPaid =
      draft.payment_mode === "UDHAAR"
        ? 0
        : draft.payment_mode === "PARTIAL"
        ? Math.min(draft.paid_amount, nextTotal)
        : nextTotal;
    setDraft({
      ...draft,
      items: nextItems,
      total_amount: nextTotal,
      paid_amount: nextPaid,
      udhaar_amount: Math.round(Math.max(0, nextTotal - nextPaid) * 100) / 100,
    });
  };

  const handleConfirmSave = async () => {
    if (!draft) return;
    setCommitting(true);
    setFeedback(null);
    try {
      if (draft.intent === "SALE") {
        const missingProd = draft.items.find((it) => !it.product_id);
        if (missingProd) {
          throw new Error(`Please select a catalog product for '${missingProd.product_name}' before saving.`);
        }
        await api.commitSale({
          client_request_id: draft.client_request_id,
          customer_name: draft.customer_name?.trim() || null,
          payment_mode: draft.payment_mode,
          paid_amount: draft.payment_mode === "UDHAAR" ? 0 : draft.paid_amount,
          items: draft.items.map((it) => ({
            product_id: it.product_id!,
            quantity: it.quantity,
          })),
          raw_voice_text: draft.raw_text,
          notes: "Logged via Voice Assistant",
        });
        setFeedback({ type: "ok", text: "Sale saved to ledger and inventory updated." });
      } else if (draft.intent === "UDHAAR_PAYMENT") {
        await api.commitUdhaarPayment({
          client_request_id: draft.client_request_id,
          customer_name: draft.customer_name?.trim() || "",
          amount: draft.repayment_amount,
          payment_mode: (draft.payment_mode === "UPI" ? "UPI" : "CASH") as ExpensePaymentMode,
          raw_voice_text: draft.raw_text,
          note: "Repayment via Voice Assistant",
        });
        setFeedback({ type: "ok", text: "Udhaar repayment recorded." });
      } else if (draft.intent === "RESTOCK") {
        const missingProd = draft.items.find((it) => !it.product_id);
        if (missingProd) {
          throw new Error(`Please select a catalog product for '${missingProd.product_name}'.`);
        }
        await api.commitRestock({
          client_request_id: draft.client_request_id,
          items: draft.items.map((it) => ({
            product_id: it.product_id!,
            quantity: it.quantity,
          })),
          payment_mode: (draft.payment_mode === "UPI" ? "UPI" : "CASH") as ExpensePaymentMode,
          raw_voice_text: draft.raw_text,
          note: "Restock via Voice Assistant",
        });
        setFeedback({ type: "ok", text: "Stock quantities updated." });
      } else if (draft.intent === "EXPENSE") {
        await api.recordExpense({
          client_request_id: draft.client_request_id,
          title: (draft.expense_title || "").trim(),
          category: draft.expense_category || "Shop Operations",
          amount: draft.expense_amount,
          payment_mode: (draft.payment_mode === "UPI" ? "UPI" : "CASH") as ExpensePaymentMode,
          raw_voice_text: draft.raw_text,
        });
        setFeedback({ type: "ok", text: "Shop expense recorded." });
      } else if (draft.intent === "PRICE_UPDATE") {
        const target = draft.items[0];
        if (!target?.product_id || !draft.new_price || draft.new_price <= 0) {
          throw new Error("Select a valid product and positive selling price.");
        }
        await api.updateProduct(target.product_id, { selling_price: draft.new_price });
        setFeedback({
          type: "ok",
          text: `Updated ${target.product_name} selling price to ${formatINR(draft.new_price)}.`,
        });
      }
      await onRefresh();
      setDraft(null);
      setCommand("");
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Commit failed" });
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.voice.title}</h2>
            <p className="text-xs text-slate-500">{t.voice.subtitle}</p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {(
              [
                ["en-IN", "Hinglish"],
                ["hi-IN", "Hindi"],
                ["kn-IN", "Kannada"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setLanguage(code)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  language === code
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runParse(command, "MANUAL_TEXT");
          }}
          className="mt-5 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder={t.voice.placeholder}
            className="flex-1 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={startListening}
              className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                listening
                  ? "border-red-300 bg-red-50 text-red-700"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {listening ? t.voice.listening : t.voice.speak}
            </button>
            <button
              type="submit"
              disabled={parsing || !command.trim()}
              className="rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {parsing ? t.voice.parsing : t.voice.parseCommand}
            </button>
          </div>
        </form>

        <div className="mt-4">
          <p className="text-xs font-medium text-slate-500">{t.voice.quickSamples}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {SAMPLE_COMMANDS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  setLanguage(sample.lang);
                  setCommand(sample.text);
                  void runParse(sample.text, "MANUAL_TEXT", sample.lang);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {draft && (
        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-teal-700">Intent: {draft.intent}</span>
                <span aria-hidden="true">·</span>
                <span className="num">Confidence {Math.round(draft.confidence * 100)}%</span>
                <span aria-hidden="true">·</span>
                <span>{draft.language}</span>
              </div>
              <p className="mt-1.5 text-sm font-medium text-slate-900">
                {(draft.answer_text ?? "") || draft.spoken_prompt || ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                speakText(
                  (draft.answer_text ?? "") || draft.spoken_prompt || "",
                  draft.language
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Volume2 className="h-3.5 w-3.5" />
              {t.voice.readAloud}
            </button>
          </div>

          {(draft.warnings ?? []).length > 0 && (
            <div className="mt-4 space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {(draft.warnings ?? []).map((w, i) => (
                <p key={i}>Warning: {w}</p>
              ))}
            </div>
          )}

          {(draft.intent === "SALE" || draft.intent === "RESTOCK") && (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {draft.intent === "SALE" && (
                  <label className="block text-xs font-medium text-slate-700">
                    {t.voice.customerName}
                    <input
                      type="text"
                      value={draft.customer_name || ""}
                      onChange={(e) => setDraft({ ...draft, customer_name: e.target.value })}
                      placeholder="Walk-in customer"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                )}
                <label className="block text-xs font-medium text-slate-700">
                  {t.voice.paymentMode}
                  <select
                    value={draft.payment_mode}
                    onChange={(e) => {
                      const mode = e.target.value as PaymentMode;
                      const paid =
                        mode === "UDHAAR"
                          ? 0
                          : mode === "PARTIAL"
                          ? draft.paid_amount
                          : draft.total_amount;
                      setDraft({
                        ...draft,
                        payment_mode: mode,
                        paid_amount: paid,
                        udhaar_amount: Math.round(Math.max(0, draft.total_amount - paid) * 100) / 100,
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                    {draft.intent === "SALE" && <option value="UDHAAR">UDHAAR</option>}
                    {draft.intent === "SALE" && <option value="PARTIAL">PARTIAL</option>}
                  </select>
                </label>
                {draft.intent === "SALE" && draft.payment_mode === "PARTIAL" && (
                  <label className="block text-xs font-medium text-slate-700">
                    {t.voice.paidAmount}
                    <input
                      type="number"
                      step="0.01"
                      value={draft.paid_amount}
                      onChange={(e) => {
                        const paid = Number(e.target.value) || 0;
                        setDraft({
                          ...draft,
                          paid_amount: paid,
                          udhaar_amount: Math.round(Math.max(0, draft.total_amount - paid) * 100) / 100,
                        });
                      }}
                      className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                    />
                  </label>
                )}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">{t.voice.catalogProduct}</th>
                      <th className="px-4 py-2.5">{t.voice.quantity}</th>
                      <th className="px-4 py-2.5 text-right">{t.voice.unitPrice}</th>
                      <th className="px-4 py-2.5 text-right">{t.voice.lineTotal}</th>
                      <th className="px-4 py-2.5 text-right">{t.voice.stock}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-4 py-2.5">
                          <select
                            value={item.product_id ?? ""}
                            onChange={(e) =>
                              updateDraftItem(idx, {
                                product_id: e.target.value ? Number(e.target.value) : undefined,
                              })
                            }
                            className="w-full max-w-xs rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
                          >
                            {item.product_id === null && (
                              <option value="">Unmatched: {item.product_name}</option>
                            )}
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.unit})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              step="0.001"
                              min="0.001"
                              value={item.quantity}
                              onChange={(e) =>
                                updateDraftItem(idx, { quantity: Number(e.target.value) || 0.001 })
                              }
                              className="num w-24 rounded border border-slate-300 px-2 py-1 text-sm"
                            />
                            <span className="text-xs text-slate-500">{item.unit}</span>
                          </div>
                        </td>
                        <td className="num px-4 py-2.5 text-right">{formatINR(item.unit_price)}</td>
                        <td className="num px-4 py-2.5 text-right font-medium">
                          {formatINR(item.line_total)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs">
                          {item.stock_sufficient ? (
                            <span className="font-medium text-emerald-700">
                              OK ({item.available_stock})
                            </span>
                          ) : (
                            <span className="font-medium text-red-700">
                              Low ({item.available_stock})
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                <div className="text-sm text-slate-600">
                  {t.dashboard.total}:{" "}
                  <span className="num font-semibold text-slate-900">{formatINR(draft.total_amount)}</span>
                  {draft.intent === "SALE" && draft.udhaar_amount > 0 && (
                    <span className="ml-4 text-amber-700">
                      {t.dashboard.udhaar}:{" "}
                      <span className="num font-semibold">{formatINR(draft.udhaar_amount)}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDraft(null)}
                    className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    {t.voice.discard}
                  </button>
                  <button
                    type="button"
                    disabled={committing || draft.items.length === 0}
                    onClick={() => void handleConfirmSave()}
                    className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {committing ? t.voice.saving : t.voice.confirmSave}
                  </button>
                </div>
              </div>
            </div>
          )}

          {draft.intent === "UDHAAR_PAYMENT" && (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <label className="block text-xs font-medium text-slate-700">
                  {t.voice.customerName}
                  <input
                    type="text"
                    value={draft.customer_name || ""}
                    onChange={(e) => setDraft({ ...draft, customer_name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {t.udhaar.amountLabel}
                  <input
                    type="number"
                    step="0.01"
                    value={draft.repayment_amount}
                    onChange={(e) =>
                      setDraft({ ...draft, repayment_amount: Number(e.target.value) || 0 })
                    }
                    className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {t.voice.paymentMode}
                  <select
                    value={draft.payment_mode}
                    onChange={(e) => setDraft({ ...draft, payment_mode: e.target.value as PaymentMode })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  {t.voice.discard}
                </button>
                <button
                  type="button"
                  disabled={committing}
                  onClick={() => void handleConfirmSave()}
                  className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  {committing ? t.voice.saving : t.voice.confirmRepayment}
                </button>
              </div>
            </div>
          )}

          {draft.intent === "EXPENSE" && (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
                  {t.expenses.descriptionLabel}
                  <input
                    type="text"
                    value={draft.expense_title || ""}
                    onChange={(e) => setDraft({ ...draft, expense_title: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {t.expenses.amountLabel}
                  <input
                    type="number"
                    step="0.01"
                    value={draft.expense_amount}
                    onChange={(e) =>
                      setDraft({ ...draft, expense_amount: Number(e.target.value) || 0 })
                    }
                    className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {t.voice.paymentMode}
                  <select
                    value={draft.payment_mode}
                    onChange={(e) => setDraft({ ...draft, payment_mode: e.target.value as PaymentMode })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  {t.voice.discard}
                </button>
                <button
                  type="button"
                  disabled={committing}
                  onClick={() => void handleConfirmSave()}
                  className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  {committing ? t.voice.saving : t.voice.confirmExpense}
                </button>
              </div>
            </div>
          )}

          {draft.intent === "PRICE_UPDATE" && (
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-xs font-medium text-slate-700">
                  {t.reports.productCol}
                  <select
                    value={draft.items[0]?.product_id ?? ""}
                    onChange={(e) => updateDraftItem(0, { product_id: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {!draft.items[0]?.product_id && <option value="">Select product...</option>}
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Current: ₹{p.selling_price})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-slate-700">
                  {t.inventory.selling} (₹)
                  <input
                    type="number"
                    step="0.01"
                    value={draft.new_price ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, new_price: e.target.value ? Number(e.target.value) : null })
                    }
                    className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
                >
                  {t.voice.discard}
                </button>
                <button
                  type="button"
                  disabled={committing}
                  onClick={() => void handleConfirmSave()}
                  className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800"
                >
                  {committing ? t.voice.saving : t.voice.confirmPriceUpdate}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
