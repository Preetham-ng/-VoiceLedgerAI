import { Fragment, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { api, formatINR, makeRequestId } from "../api";
import type { Translations } from "../i18n";
import type { CustomerOut, PaymentMode, ProductOut, TransactionOut } from "../types";

interface SalesPageProps {
  t: Translations;
  products: ProductOut[];
  customers: CustomerOut[];
  transactions: TransactionOut[];
  onRefresh: () => Promise<void>;
}

interface CartRow {
  productId: number;
  quantity: number;
}

export function SalesPage({ t, products, customers, transactions, onRefresh }: SalesPageProps) {
  const [cart, setCart] = useState<CartRow[]>(() =>
    products.length > 0 ? [{ productId: products[0].id, quantity: 1 }] : []
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("CASH");
  const [customerName, setCustomerName] = useState("");
  const [paidAmount, setPaidAmount] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const [modeFilter, setModeFilter] = useState<"ALL" | PaymentMode>("ALL");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    if (cart.length === 0 && products.length > 0) {
      setCart([{ productId: products[0].id, quantity: 1 }]);
    }
  }, [cart.length, products]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const saleTotal = useMemo(() => {
    return cart.reduce((sum, row) => {
      const p = productMap.get(row.productId);
      return sum + (p ? p.selling_price * row.quantity : 0);
    }, 0);
  }, [cart, productMap]);

  const salesOnly = useMemo(() => {
    return transactions
      .filter((tx) => tx.type === "SALE")
      .filter((tx) => (modeFilter === "ALL" ? true : tx.payment_mode === modeFilter))
      .filter((tx) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          (tx.customer_name || "").toLowerCase().includes(q) ||
          tx.notes.toLowerCase().includes(q) ||
          tx.items.some((it) => it.product_name.toLowerCase().includes(q))
        );
      });
  }, [transactions, modeFilter, search]);

  const handleSubmitSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    setSubmitting(true);
    setMessage(null);
    try {
      const roundedTotal = Math.round(saleTotal * 100) / 100;
      const paidVal =
        paymentMode === "UDHAAR"
          ? 0
          : paymentMode === "PARTIAL"
          ? Number(paidAmount)
          : roundedTotal;

      await api.commitSale({
        client_request_id: makeRequestId("sale"),
        customer_name: customerName.trim() || null,
        payment_mode: paymentMode,
        paid_amount: paidVal,
        items: cart.map((r) => ({ product_id: r.productId, quantity: r.quantity })),
        notes: notes.trim(),
      });
      setMessage({ type: "ok", text: "Sale committed and stock updated." });
      setNotes("");
      setPaidAmount("");
      if (products.length > 0) setCart([{ productId: products[0].id, quantity: 1 }]);
      await onRefresh();
    } catch (err) {
      setMessage({ type: "error", text: err instanceof Error ? err.message : "Sale commit failed" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmitSale} className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.sales.newSaleTitle}</h2>
            <p className="text-xs text-slate-500">{t.sales.newSaleSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() =>
              products.length > 0 && setCart([...cart, { productId: products[0].id, quantity: 1 }])
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.sales.addItem}
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {cart.map((row, idx) => {
            const prod = productMap.get(row.productId);
            const lineTotal = prod ? Math.round(prod.selling_price * row.quantity * 100) / 100 : 0;
            const stockOk = prod ? row.quantity <= prod.stock_qty : false;
            return (
              <div key={idx} className="grid grid-cols-12 items-center gap-3">
                <div className="col-span-12 sm:col-span-5">
                  <select
                    value={row.productId}
                    onChange={(e) =>
                      setCart(
                        cart.map((r, i) =>
                          i === idx ? { ...r, productId: Number(e.target.value) } : r
                        )
                      )
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ₹{p.selling_price}/{p.unit} (Stock: {p.stock_qty})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-5 sm:col-span-3 flex items-center gap-2">
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={row.quantity}
                    onChange={(e) =>
                      setCart(
                        cart.map((r, i) =>
                          i === idx ? { ...r, quantity: Number(e.target.value) || 0.001 } : r
                        )
                      )
                    }
                    className="num w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                  <span className="text-xs text-slate-500 shrink-0">{prod?.unit}</span>
                </div>
                <div className="col-span-5 sm:col-span-3 text-right">
                  <div className="num text-sm font-medium text-slate-900">{formatINR(lineTotal)}</div>
                  {!stockOk && prod && (
                    <div className="text-xs text-red-700">Only {prod.stock_qty} left</div>
                  )}
                </div>
                <div className="col-span-2 sm:col-span-1 text-right">
                  {cart.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                      aria-label="Remove line item"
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

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-4">
          <label className="block text-xs font-medium text-slate-700">
            {t.sales.paymentMode}
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="CASH">CASH</option>
              <option value="UPI">UPI</option>
              <option value="UDHAAR">UDHAAR</option>
              <option value="PARTIAL">PARTIAL</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            {t.sales.customer}{" "}
            {paymentMode === "UDHAAR" || paymentMode === "PARTIAL"
              ? t.sales.required
              : t.sales.optional}
            <input
              list="sales-customer-list"
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Walk-in or customer name"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <datalist id="sales-customer-list">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </label>

          {paymentMode === "PARTIAL" ? (
            <label className="block text-xs font-medium text-slate-700">
              {t.sales.paidNow}
              <input
                type="number"
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder="e.g. 150"
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          ) : (
            <label className="block text-xs font-medium text-slate-700">
              {t.sales.note}
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional counter note"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          )}

          <div className="flex flex-col justify-end">
            <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
              <span>{t.sales.saleTotal}</span>
              <span className="num text-base font-semibold text-slate-900">
                {formatINR(Math.round(saleTotal * 100) / 100)}
              </span>
            </div>
            <button
              type="submit"
              disabled={submitting || cart.length === 0}
              className="w-full rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? t.sales.recording : t.sales.completeSale}
            </button>
          </div>
        </div>

        {message && (
          <p
            className={`mt-4 text-sm font-medium ${
              message.type === "ok" ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {message.text}
          </p>
        )}
      </form>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">{t.sales.historyTitle}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.sales.searchPlaceholder}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(["ALL", "CASH", "UPI", "UDHAAR", "PARTIAL"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setModeFilter(m)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                    modeFilter === m
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {m === "ALL" ? t.sales.all : m}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">{t.sales.billNo}</th>
                <th className="px-4 py-3">{t.sales.customer}</th>
                <th className="px-4 py-3">{t.sales.items}</th>
                <th className="px-4 py-3">{t.dashboard.mode}</th>
                <th className="px-4 py-3 text-right">{t.dashboard.total}</th>
                <th className="px-4 py-3 text-right">{t.sales.estProfit}</th>
                <th className="px-6 py-3 text-right">{t.sales.date}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {salesOnly.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-slate-500">
                    {t.sales.noMatching}
                  </td>
                </tr>
              ) : (
                salesOnly.map((tx) => (
                  <Fragment key={tx.id}>
                    <tr
                      onClick={() => setExpandedId(expandedId === tx.id ? null : tx.id)}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td className="num px-6 py-3 font-medium text-slate-900">#{tx.id}</td>
                      <td className="px-4 py-3 text-slate-700">{tx.customer_name || "Walk-in"}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {tx.items.map((it) => `${it.quantity} ${it.unit} ${it.product_name}`).join(", ")}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {tx.payment_mode}
                      </td>
                      <td className="num px-4 py-3 text-right font-medium text-slate-900">
                        {formatINR(tx.total_amount)}
                      </td>
                      <td className="num px-4 py-3 text-right text-emerald-700">
                        {formatINR(tx.estimated_profit)}
                      </td>
                      <td className="num px-6 py-3 text-right text-xs text-slate-500">
                        {tx.created_at}
                      </td>
                    </tr>
                    {expandedId === tx.id && (
                      <tr className="bg-slate-50/70">
                        <td colSpan={7} className="px-6 py-3 text-xs text-slate-600">
                          <div className="flex flex-wrap gap-6">
                            <span>
                              {t.dashboard.paid}:{" "}
                              <strong className="num text-slate-900">{formatINR(tx.paid_amount)}</strong>
                            </span>
                            <span>
                              {t.dashboard.udhaar}:{" "}
                              <strong className="num text-amber-700">{formatINR(tx.udhaar_amount)}</strong>
                            </span>
                            {tx.raw_voice_text && <span>Voice text: &ldquo;{tx.raw_voice_text}&rdquo;</span>}
                            {tx.notes && <span>Note: {tx.notes}</span>}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
