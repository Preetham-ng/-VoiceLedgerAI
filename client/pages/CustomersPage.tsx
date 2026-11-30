import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { api, formatINR } from "../api";
import type { Translations } from "../i18n";
import type { CustomerHistoryOut, CustomerOut } from "../types";

interface CustomersPageProps {
  t: Translations;
  customers: CustomerOut[];
  onRefresh: () => Promise<void>;
  onCollectUdhaar: (customerName: string) => void;
}

export function CustomersPage({
  t,
  customers,
  onRefresh,
  onCollectUdhaar,
}: CustomersPageProps) {
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(() => customers[0]?.id ?? null);
  const [history, setHistory] = useState<CustomerHistoryOut | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (selectedId === null && customers.length > 0) {
      setSelectedId(customers[0].id);
    }
  }, [customers, selectedId]);

  const filtered = useMemo(() => {
    if (!search.trim()) return customers;
    const q = search.toLowerCase();
    return customers.filter(
      (c) => c.name.toLowerCase().includes(q) || c.phone.toLowerCase().includes(q)
    );
  }, [customers, search]);

  useEffect(() => {
    if (!selectedId) {
      setHistory(null);
      return;
    }
    let active = true;
    setLoadingHistory(true);
    api
      .getCustomerHistory(selectedId)
      .then((res) => {
        if (active) setHistory(res);
      })
      .catch(() => {
        if (active) setHistory(null);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId, customers]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const created = await api.createCustomer({ name, phone });
      setFeedback({ type: "ok", text: `Added customer '${created.name}'.` });
      setName("");
      setPhone("");
      setShowAdd(false);
      await onRefresh();
      setSelectedId(created.id);
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to add customer" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t.customers.searchPlaceholder}
          className="w-72 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm"
        />
        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {t.customers.addCustomer}
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-3.5 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showAdd && (
        <form onSubmit={handleAddCustomer} className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-semibold text-slate-900">{t.customers.registerTitle}</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700">
              {t.customers.nameLabel}
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Kavitha"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.customers.phoneLabel}
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                {t.customers.saveCustomer}
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
              >
                {t.customers.cancel}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto lg:col-span-5">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-5 py-3">{t.customers.customerCol}</th>
                <th className="px-4 py-3 text-right">{t.customers.pendingUdhaarCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-5 py-8 text-center text-sm text-slate-500">
                    No customers found.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedId(c.id)}
                    className={`cursor-pointer ${
                      selectedId === c.id ? "bg-teal-50/60" : "hover:bg-slate-50"
                    }`}
                  >
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{c.name}</div>
                      <div className="num text-xs text-slate-500">{c.phone || "No phone"}</div>
                    </td>
                    <td
                      className={`num px-4 py-3 text-right font-semibold ${
                        c.total_udhaar > 0 ? "text-amber-700" : "text-slate-500"
                      }`}
                    >
                      {formatINR(c.total_udhaar)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7">
          {!selectedId ? (
            <p className="text-sm text-slate-500">{t.customers.selectPrompt}</p>
          ) : loadingHistory ? (
            <div className="h-48 animate-pulse rounded bg-slate-100" />
          ) : history ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">{history.customer.name}</h3>
                  <p className="text-xs text-slate-500">
                    <span className="num">{history.customer.phone || "No phone"}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{history.customer.updated_at}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">{t.customers.pendingBalance}</p>
                  <p className="num text-xl font-semibold text-amber-700">
                    {formatINR(history.customer.total_udhaar)}
                  </p>
                  {history.customer.total_udhaar > 0 && (
                    <button
                      type="button"
                      onClick={() => onCollectUdhaar(history.customer.name)}
                      className="mt-1 text-xs font-medium text-teal-700 hover:underline"
                    >
                      {t.customers.collectRepayment}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-slate-700">{t.customers.khataHistory}</h4>
                {history.ledger_entries.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">{t.customers.noEntries}</p>
                ) : (
                  <table className="mt-2 w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2">{t.customers.entryCol}</th>
                        <th className="py-2">{t.customers.noteCol}</th>
                        <th className="py-2 text-right">{t.customers.amountCol}</th>
                        <th className="py-2 text-right">{t.customers.balanceAfterCol}</th>
                        <th className="py-2 text-right">{t.customers.timeCol}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {history.ledger_entries.map((entry) => (
                        <tr key={entry.id}>
                          <td
                            className={`py-2 font-medium ${
                              entry.entry_type === "REPAYMENT" ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {entry.entry_type === "REPAYMENT"
                              ? t.customers.repayment
                              : t.customers.udhaarAdded}
                          </td>
                          <td className="py-2 text-slate-600">{entry.note || entry.payment_mode}</td>
                          <td className="num py-2 text-right font-medium text-slate-900">
                            {entry.entry_type === "REPAYMENT" ? "-" : "+"}
                            {formatINR(entry.amount)}
                          </td>
                          <td className="num py-2 text-right text-slate-700">
                            {formatINR(entry.balance_after)}
                          </td>
                          <td className="num py-2 text-right text-slate-500">{entry.created_at}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Customer history could not be loaded.</p>
          )}
        </div>
      </div>
    </div>
  );
}
