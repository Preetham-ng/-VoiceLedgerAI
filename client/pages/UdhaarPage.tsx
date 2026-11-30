import { useEffect, useMemo, useState } from "react";
import { api, formatINR, makeRequestId } from "../api";
import type { Translations } from "../i18n";
import type { CustomerOut, ExpensePaymentMode, UdhaarLedgerEntryOut } from "../types";

interface UdhaarPageProps {
  t: Translations;
  customers: CustomerOut[];
  udhaarLedger: UdhaarLedgerEntryOut[];
  prefillCustomer: string | null;
  onClearPrefill: () => void;
  onRefresh: () => Promise<void>;
}

export function UdhaarPage({
  t,
  customers,
  udhaarLedger,
  prefillCustomer,
  onClearPrefill,
  onRefresh,
}: UdhaarPageProps) {
  const owingCustomers = useMemo(
    () => customers.filter((c) => c.total_udhaar > 0).sort((a, b) => b.total_udhaar - a.total_udhaar),
    [customers]
  );

  const totalPending = useMemo(
    () => Math.round(owingCustomers.reduce((s, c) => s + c.total_udhaar, 0) * 100) / 100,
    [owingCustomers]
  );

  const [customerName, setCustomerName] = useState(() => owingCustomers[0]?.name ?? "");
  const [amount, setAmount] = useState("");
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>("CASH");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (prefillCustomer) {
      const target = customers.find((c) => c.name.toLowerCase() === prefillCustomer.toLowerCase());
      setCustomerName(target ? target.name : prefillCustomer);
      if (target && target.total_udhaar > 0) {
        setAmount(String(target.total_udhaar));
      }
      onClearPrefill();
    } else if (!customerName && owingCustomers.length > 0) {
      setCustomerName(owingCustomers[0].name);
    }
  }, [prefillCustomer, customers, owingCustomers, customerName, onClearPrefill]);

  const selectedCust = customers.find(
    (c) => c.name.toLowerCase() === customerName.trim().toLowerCase()
  );

  const handleRepay = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.commitUdhaarPayment({
        client_request_id: makeRequestId("repay"),
        customer_name: customerName.trim(),
        amount: Number(amount),
        payment_mode: paymentMode,
        note: note.trim() || "Counter Udhaar repayment",
      });
      setFeedback({ type: "ok", text: `Recorded ${formatINR(Number(amount))} repayment from ${customerName}.` });
      setAmount("");
      setNote("");
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Repayment failed" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={handleRepay}
          className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5"
        >
          <h2 className="text-base font-semibold text-slate-900">{t.udhaar.recordTitle}</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {t.udhaar.totalReceivablePrefix} {owingCustomers.length} {t.udhaar.customersSuffix}:{" "}
            <span className="num font-semibold text-amber-700">{formatINR(totalPending)}</span>
          </p>

          <div className="mt-5 space-y-4">
            <label className="block text-xs font-medium text-slate-700">
              {t.udhaar.customerLabel}
              <select
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">{t.udhaar.selectCustomer}</option>
                {owingCustomers.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} (₹{c.total_udhaar})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-700">
                {t.udhaar.amountLabel}
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={selectedCust?.total_udhaar}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder={selectedCust ? `Max ${selectedCust.total_udhaar}` : "0.00"}
                  className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-medium text-slate-700">
                {t.udhaar.paymentMode}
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

            <label className="block text-xs font-medium text-slate-700">
              {t.udhaar.noteLabel}
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. PhonePe UPI repayment"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>

            {selectedCust && selectedCust.total_udhaar > 0 && (
              <button
                type="button"
                onClick={() => setAmount(String(selectedCust.total_udhaar))}
                className="text-xs font-medium text-teal-700 hover:underline"
              >
                {t.udhaar.fillFull} ({formatINR(selectedCust.total_udhaar)})
              </button>
            )}

            <button
              type="submit"
              disabled={submitting || !customerName}
              className="w-full rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {submitting ? t.udhaar.recording : t.udhaar.recordBtn}
            </button>

            {feedback && (
              <p
                className={`text-sm font-medium ${
                  feedback.type === "ok" ? "text-emerald-700" : "text-red-700"
                }`}
              >
                {feedback.text}
              </p>
            )}
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <h2 className="text-base font-semibold text-slate-900">{t.udhaar.queueTitle}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t.udhaar.queueSubtitle}</p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5">{t.udhaar.customerLabel}</th>
                  <th className="py-2.5">{t.udhaar.phoneCol}</th>
                  <th className="py-2.5 text-right">{t.udhaar.dueAmountCol}</th>
                  <th className="py-2.5 text-right">{t.udhaar.actionCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {owingCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-sm text-slate-500">
                      {t.udhaar.allSettled}
                    </td>
                  </tr>
                ) : (
                  owingCustomers.map((c) => (
                    <tr key={c.id}>
                      <td className="py-3 font-medium text-slate-900">{c.name}</td>
                      <td className="num py-3 text-xs text-slate-500">{c.phone || "—"}</td>
                      <td className="num py-3 text-right font-semibold text-amber-700">
                        {formatINR(c.total_udhaar)}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setCustomerName(c.name);
                            setAmount(String(c.total_udhaar));
                          }}
                          className="text-xs font-medium text-teal-700 hover:underline"
                        >
                          {t.udhaar.collect}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-base font-semibold text-slate-900">{t.udhaar.ledgerTitle}</h2>
          <p className="text-xs text-slate-500">{t.udhaar.ledgerSubtitle}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">{t.udhaar.customerLabel}</th>
                <th className="px-4 py-3">{t.dashboard.type}</th>
                <th className="px-4 py-3">{t.udhaar.modeNoteCol}</th>
                <th className="px-4 py-3 text-right">{t.customers.amountCol}</th>
                <th className="px-4 py-3 text-right">{t.customers.balanceAfterCol}</th>
                <th className="px-6 py-3 text-right">{t.customers.timeCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {udhaarLedger.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-sm text-slate-500">
                    {t.udhaar.noEntries}
                  </td>
                </tr>
              ) : (
                udhaarLedger.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-medium text-slate-900">
                      {entry.customer_name || `#${entry.customer_id}`}
                    </td>
                    <td
                      className={`px-4 py-3 text-xs font-medium ${
                        entry.entry_type === "REPAYMENT" ? "text-emerald-700" : "text-amber-700"
                      }`}
                    >
                      {entry.entry_type === "REPAYMENT"
                        ? t.customers.repayment
                        : t.customers.udhaarAdded}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {entry.payment_mode}
                      {entry.note ? ` · ${entry.note}` : ""}
                    </td>
                    <td className="num px-4 py-3 text-right font-medium text-slate-900">
                      {entry.entry_type === "REPAYMENT" ? "-" : "+"}
                      {formatINR(entry.amount)}
                    </td>
                    <td className="num px-4 py-3 text-right text-slate-700">
                      {formatINR(entry.balance_after)}
                    </td>
                    <td className="num px-6 py-3 text-right text-xs text-slate-500">
                      {entry.created_at}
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
