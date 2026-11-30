import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, formatINR, makeRequestId } from "../api";
import type { Translations } from "../i18n";
import type { ExpensePaymentMode, GrowthInsightsOut, ProductOut, TransactionOut } from "../types";

interface RestockingPageProps {
  t: Translations;
  products: ProductOut[];
  transactions: TransactionOut[];
  insights: GrowthInsightsOut | null;
  onRefresh: () => Promise<void>;
}

interface RestockLine {
  productId: number;
  quantity: number;
  costPrice: string;
}

export function RestockingPage({
  t,
  products,
  transactions,
  insights,
  onRefresh,
}: RestockingPageProps) {
  const [lines, setLines] = useState<RestockLine[]>(() =>
    products.length > 0 ? [{ productId: products[0].id, quantity: 10, costPrice: "" }] : []
  );
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>("CASH");
  const [note, setNote] = useState("Wholesale mandi restock");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (lines.length === 0 && products.length > 0) {
      setLines([{ productId: products[0].id, quantity: 10, costPrice: "" }]);
    }
  }, [lines.length, products]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const restockHistory = useMemo(
    () => transactions.filter((tx) => tx.type === "RESTOCK"),
    [transactions]
  );

  const estimatedTotal = useMemo(() => {
    return lines.reduce((sum, l) => {
      const p = productMap.get(l.productId);
      const cost = l.costPrice.trim() ? Number(l.costPrice) : p?.cost_price ?? 0;
      return sum + cost * l.quantity;
    }, 0);
  }, [lines, productMap]);

  const fillLowStock = () => {
    if (!insights || insights.low_stock_items.length === 0) return;
    setLines(
      insights.low_stock_items.map((item) => ({
        productId: item.product_id,
        quantity: item.suggested_reorder_qty,
        costPrice: "",
      }))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lines.length === 0) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.commitRestock({
        client_request_id: makeRequestId("restock"),
        items: lines.map((l) => ({
          product_id: l.productId,
          quantity: l.quantity,
          ...(l.costPrice.trim() ? { cost_price: Number(l.costPrice) } : {}),
        })),
        payment_mode: paymentMode,
        note: note.trim(),
      });
      setFeedback({ type: "ok", text: "Inventory restocked successfully." });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Restock failed" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.restocking.title}</h2>
            <p className="text-xs text-slate-500">{t.restocking.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            {insights && insights.low_stock_items.length > 0 && (
              <button
                type="button"
                onClick={fillLowStock}
                className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0"
              >
                {t.restocking.autoFillPrefix} {insights.low_stock_items.length}{" "}
                {t.restocking.lowStockSuffix}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                products.length > 0 &&
                setLines([...lines, { productId: products[0].id, quantity: 5, costPrice: "" }])
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.restocking.addRow}
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {lines.map((line, idx) => {
            const p = productMap.get(line.productId);
            return (
              <div key={idx} className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-12 sm:col-span-5">
                  <select
                    value={line.productId}
                    onChange={(e) =>
                      setLines(
                        lines.map((r, i) =>
                          i === idx ? { ...r, productId: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {products.map((prod) => (
                      <option key={prod.id} value={prod.id}>
                        {prod.name} (Stock: {prod.stock_qty} {prod.unit}, Cost: ₹{prod.cost_price})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-5 sm:col-span-3 flex items-center gap-2">
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={line.quantity}
                    onChange={(e) =>
                      setLines(
                        lines.map((r, i) =>
                          i === idx ? { ...r, quantity: Number(e.target.value) || 1 } : r
                        )
                      )
                    }
                    className="num w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <span className="text-xs text-slate-500 shrink-0">{p?.unit}</span>
                </div>
                <div className="col-span-5 sm:col-span-3">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={line.costPrice}
                    onChange={(e) =>
                      setLines(
                        lines.map((r, i) => (i === idx ? { ...r, costPrice: e.target.value } : r))
                      )
                    }
                    placeholder={p ? `Cost ₹${p.cost_price}` : "Cost ₹"}
                    className="num w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1 text-right">
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines(lines.filter((_, i) => i !== idx))}
                      aria-label="Remove restock row"
                      className="rounded p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-3">
          <label className="block text-xs font-medium text-slate-700">
            {t.restocking.paymentMode}
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as ExpensePaymentMode)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="CASH">CASH</option>
              <option value="UPI">UPI</option>
            </select>
          </label>
          <label className="block text-xs font-medium text-slate-700">
            {t.restocking.supplierNote}
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <div className="flex flex-col justify-end">
            <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
              <span>{t.restocking.purchaseCost}</span>
              <span className="num text-base font-semibold text-slate-900">
                {formatINR(Math.round(estimatedTotal * 100) / 100)}
              </span>
            </div>
            <button
              type="submit"
              disabled={submitting || lines.length === 0}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? t.restocking.saving : t.restocking.commitRestock}
            </button>
          </div>
        </div>

        {feedback && (
          <p
            className={`mt-4 text-sm font-medium ${
              feedback.type === "ok" ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">{t.restocking.historyTitle}</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">ID</th>
                <th className="px-4 py-3">{t.restocking.itemsAddedCol}</th>
                <th className="px-4 py-3">{t.restocking.modeNoteCol}</th>
                <th className="px-4 py-3 text-right">{t.restocking.totalCostCol}</th>
                <th className="px-6 py-3 text-right">{t.restocking.dateCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {restockHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm text-slate-500">
                    {t.restocking.noHistory}
                  </td>
                </tr>
              ) : (
                restockHistory.map((tx) => (
                  <tr key={tx.id}>
                    <td className="num px-6 py-3 font-medium text-slate-900">#{tx.id}</td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {tx.items.map((it) => `${it.quantity} ${it.unit} ${it.product_name}`).join(", ")}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {tx.payment_mode}
                      {tx.notes ? ` · ${tx.notes}` : ""}
                    </td>
                    <td className="num px-4 py-3 text-right font-medium text-slate-900">
                      {formatINR(tx.total_amount)}
                    </td>
                    <td className="num px-6 py-3 text-right text-xs text-slate-500">
                      {tx.created_at}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
