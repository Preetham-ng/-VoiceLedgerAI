import { useMemo, useState } from "react";
import { api, formatINR, makeRequestId } from "../api";
import type { ExpenseOut, ExpensePaymentMode } from "../types";

interface ExpensesPageProps {
  expenses: ExpenseOut[];
  onRefresh: () => Promise<void>;
}

const CATEGORIES = ["Shop Operations", "Utilities", "Transport", "Rent"];

export function ExpensesPage({ expenses, onRefresh }: ExpensesPageProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Shop Operations");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>("CASH");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);
  const [catFilter, setCatFilter] = useState("ALL");

  const filtered = useMemo(() => {
    if (catFilter === "ALL") return expenses;
    return expenses.filter((e) => e.category === catFilter);
  }, [expenses, catFilter]);

  const totalShown = useMemo(
    () => Math.round(filtered.reduce((s, e) => s + e.amount, 0) * 100) / 100,
    [filtered]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.recordExpense({
        client_request_id: makeRequestId("exp"),
        title: title.trim(),
        category,
        amount: Number(amount),
        payment_mode: paymentMode,
      });
      setFeedback({ type: "ok", text: `Expense '${title}' recorded.` });
      setTitle("");
      setAmount("");
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to save expense" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">Log Shop Operating Expense</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Track electricity, rent, transport/hamali, and daily shop upkeep separately from inventory stock.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-5">
          <label className="block text-xs font-medium text-slate-700 sm:col-span-2">
            Expense Description
            <input
              required
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Shop Electricity Bill / Tempo Hamali"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Category
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Amount (₹)
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Mode
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as ExpensePaymentMode)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="CASH">CASH</option>
              <option value="UPI">UPI</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex items-center justify-between">
          <div>
            {feedback && (
              <span
                className={`text-sm font-medium ${
                  feedback.type === "ok" ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {feedback.text}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {submitting ? "Saving..." : "Record Expense"}
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Expenses Ledger</h2>
            <p className="text-xs text-slate-500">
              Showing {filtered.length} entries · Total{" "}
              <span className="num font-semibold text-slate-900">{formatINR(totalShown)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1">
            {["ALL", ...CATEGORIES].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCatFilter(c)}
                className={`rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                  catFilter === c ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-6 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-sm text-slate-500">
                    No expenses recorded for this category.
                  </td>
                </tr>
              ) : (
                filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-medium text-slate-900">{e.title}</td>
                    <td className="px-4 py-3 text-slate-600">{e.category}</td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {e.payment_mode}
                    </td>
                    <td className="num px-4 py-3 text-right font-medium text-slate-900">
                      {formatINR(e.amount)}
                    </td>
                    <td className="num px-6 py-3 text-right text-xs text-slate-500">
                      {e.created_at}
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
