import { useEffect, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { api, formatINR } from "../api";
import type { Translations } from "../i18n";
import type {
  CustomerOut,
  DashboardSummaryOut,
  GrowthInsightsOut,
  ProductOut,
  TransactionOut,
  UdhaarLedgerEntryOut,
} from "../types";

interface ReportsPageProps {
  t: Translations;
  insights: GrowthInsightsOut | null;
  products: ProductOut[];
  customers: CustomerOut[];
  transactions: TransactionOut[];
  udhaarLedger: UdhaarLedgerEntryOut[];
  onRefresh: () => Promise<void>;
}

function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escape = (val: string | number) => {
    const s = String(val ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage({
  t,
  insights,
  products,
  customers,
  transactions,
  udhaarLedger,
  onRefresh,
}: ReportsPageProps) {
  const [days, setDays] = useState<1 | 7 | 30>(7);
  const [summary, setSummary] = useState<DashboardSummaryOut | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getSummary(days)
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch(() => {
        if (active) setSummary(null);
      });
    return () => {
      active = false;
    };
  }, [days, transactions]);

  const handleResetDemo = async () => {
    const res = await api.resetDemo();
    setConfirmReset(false);
    setResetMsg(res.message);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(
            [
              [1, t.reports.today],
              [7, t.reports.last7Days],
              [30, t.reports.last30Days],
            ] as const
          ).map(([d, label]) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                days === d ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              downloadCsv(
                "voiceledger_transactions.csv",
                ["ID", "Type", "Customer", "Mode", "Total", "Paid", "Udhaar", "Profit", "Date"],
                transactions.map((tx) => [
                  tx.id,
                  tx.type,
                  tx.customer_name || "",
                  tx.payment_mode,
                  tx.total_amount,
                  tx.paid_amount,
                  tx.udhaar_amount,
                  tx.estimated_profit,
                  tx.created_at,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {t.reports.exportTxCsv}
          </button>

          <button
            type="button"
            onClick={() =>
              downloadCsv(
                "voiceledger_inventory.csv",
                ["ID", "Product", "Category", "Unit", "Cost Price", "Selling Price", "Stock Qty", "Low Threshold"],
                products.map((p) => [
                  p.id,
                  p.name,
                  p.category,
                  p.unit,
                  p.cost_price,
                  p.selling_price,
                  p.stock_qty,
                  p.low_stock_threshold,
                ])
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {t.reports.exportInvCsv}
          </button>

          <button
            type="button"
            onClick={() => {
              const customerMap = new Map(customers.map((c) => [c.id, c.name]));
              downloadCsv(
                "voiceledger_udhaar_ledger.csv",
                ["ID", "Customer", "Entry Type", "Mode", "Amount", "Balance After", "Note", "Date"],
                udhaarLedger.map((u) => [
                  u.id,
                  u.customer_name || customerMap.get(u.customer_id) || `#${u.customer_id}`,
                  u.entry_type,
                  u.payment_mode,
                  u.amount,
                  u.balance_after,
                  u.note,
                  u.created_at,
                ])
              );
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {t.reports.exportUdhaarCsv}
          </button>
        </div>
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">{t.reports.periodSales}</p>
            <p className="num mt-2 text-2xl font-semibold text-slate-900">
              {formatINR(summary.period_sales)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">{t.reports.grossProfit}</p>
            <p className="num mt-2 text-2xl font-semibold text-emerald-700">
              {formatINR(summary.period_gross_profit)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">{t.reports.operatingExpenses}</p>
            <p className="num mt-2 text-2xl font-semibold text-slate-900">
              {formatINR(summary.period_expenses)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <p className="text-xs font-medium text-slate-500">{t.reports.netProfit}</p>
            <p
              className={`num mt-2 text-2xl font-semibold ${
                summary.period_net_profit >= 0 ? "text-emerald-700" : "text-red-700"
              }`}
            >
              {formatINR(summary.period_net_profit)}
            </p>
          </div>
        </div>
      )}

      {summary && (
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-6 py-4">
            <h2 className="text-base font-semibold text-slate-900">{t.reports.dailyPnlTitle}</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
                <tr>
                  <th className="px-6 py-3">{t.reports.dateCol}</th>
                  <th className="px-4 py-3 text-right">{t.reports.salesRevCol}</th>
                  <th className="px-4 py-3 text-right">{t.reports.grossProfit}</th>
                  <th className="px-4 py-3 text-right">{t.reports.operatingExpenses}</th>
                  <th className="px-6 py-3 text-right">{t.reports.netProfit}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {summary.daily_trend.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-sm text-slate-500">
                      {t.dashboard.noDailySales}
                    </td>
                  </tr>
                ) : (
                  summary.daily_trend.map((d) => (
                    <tr key={d.date}>
                      <td className="num px-6 py-3 font-medium text-slate-900">{d.date}</td>
                      <td className="num px-4 py-3 text-right">{formatINR(d.sales_revenue)}</td>
                      <td className="num px-4 py-3 text-right text-emerald-700">
                        {formatINR(d.gross_profit)}
                      </td>
                      <td className="num px-4 py-3 text-right text-slate-600">
                        {formatINR(d.expenses)}
                      </td>
                      <td
                        className={`num px-6 py-3 text-right font-semibold ${
                          d.net_profit >= 0 ? "text-emerald-700" : "text-red-700"
                        }`}
                      >
                        {formatINR(d.net_profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {insights && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">{t.reports.bestSellersTitle}</h2>
            <table className="mt-4 w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2">{t.reports.productCol}</th>
                  <th className="py-2 text-right">{t.reports.qtySoldCol}</th>
                  <th className="py-2 text-right">{t.reports.revenueCol}</th>
                  <th className="py-2 text-right">{t.reports.profitCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {insights.best_sellers.map((b) => (
                  <tr key={b.product_id}>
                    <td className="py-2.5 font-medium text-slate-900">{b.product_name}</td>
                    <td className="num py-2.5 text-right text-slate-600">
                      {b.units_sold} {b.unit}
                    </td>
                    <td className="num py-2.5 text-right">{formatINR(b.revenue)}</td>
                    <td className="num py-2.5 text-right text-emerald-700">
                      {formatINR(b.gross_profit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-semibold text-slate-900">{t.reports.reorderReportTitle}</h2>
            <table className="mt-4 w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2">{t.reports.productCol}</th>
                  <th className="py-2 text-right">{t.reports.remainingCol}</th>
                  <th className="py-2 text-right">{t.reports.thresholdCol}</th>
                  <th className="py-2 text-right">{t.reports.suggestedOrderCol}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {insights.low_stock_items.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-xs text-slate-500">
                      {t.reports.allHealthy}
                    </td>
                  </tr>
                ) : (
                  insights.low_stock_items.map((item) => (
                    <tr key={item.product_id}>
                      <td className="py-2.5 font-medium text-slate-900">{item.product_name}</td>
                      <td className="num py-2.5 text-right text-amber-700">
                        {item.stock_qty} {item.unit}
                      </td>
                      <td className="num py-2.5 text-right text-slate-500">
                        {item.low_stock_threshold}
                      </td>
                      <td className="num py-2.5 text-right font-semibold text-teal-700">
                        +{item.suggested_reorder_qty} {item.unit}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-base font-semibold text-slate-900">{t.reports.backendNoteTitle}</h2>
            <p className="mt-1 text-xs text-slate-600">{t.reports.backendNoteBody}</p>
            {resetMsg && <p className="mt-2 text-xs font-medium text-emerald-700">{resetMsg}</p>}
          </div>
          <div>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.reports.resetDemoBtn}
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleResetDemo()}
                  className="rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap shrink-0"
                >
                  {t.reports.confirmReset}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  {t.reports.cancel}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
