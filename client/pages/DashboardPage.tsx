import type { DashboardSummaryOut, GrowthInsightsOut, NavSection, TransactionOut } from "../types";
import type { Translations } from "../i18n";
import { formatINR } from "../api";

interface DashboardPageProps {
  t: Translations;
  summary: DashboardSummaryOut | null;
  insights: GrowthInsightsOut | null;
  transactions: TransactionOut[];
  onNavigate: (section: NavSection) => void;
}

export function DashboardPage({
  t,
  summary,
  insights,
  transactions,
  onNavigate,
}: DashboardPageProps) {
  if (!summary) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  const trend = summary.daily_trend;
  const maxRevenue = Math.max(100, ...trend.map((d) => Math.max(d.sales_revenue, Math.abs(d.net_profit))));
  const recentTxs = transactions.slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.todaySales}</p>
          <p className="num mt-2 text-2xl font-semibold text-slate-900">
            {formatINR(summary.today_sales)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t.dashboard.sevenDayTotal}{" "}
            <span className="num text-slate-700">{formatINR(summary.period_sales)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.todayNetProfit}</p>
          <p
            className={`num mt-2 text-2xl font-semibold ${
              summary.today_net_profit >= 0 ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {formatINR(summary.today_net_profit)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t.dashboard.gross}{" "}
            <span className="num text-slate-700">{formatINR(summary.today_gross_profit)}</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            {t.dashboard.exp}{" "}
            <span className="num text-slate-700">{formatINR(summary.today_expenses)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.pendingUdhaar}</p>
          <p className="num mt-2 text-2xl font-semibold text-amber-700">
            {formatINR(summary.pending_udhaar_total)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t.dashboard.collected7d}{" "}
            <span className="num text-slate-700">{formatINR(summary.udhaar_collected_total)}</span>
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">{t.dashboard.lowStockAlerts}</p>
          <p
            className={`num mt-2 text-2xl font-semibold ${
              summary.low_stock_count > 0 ? "text-amber-700" : "text-emerald-700"
            }`}
          >
            {summary.low_stock_count} {t.dashboard.itemsSuffix}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => onNavigate("restocking")}
              className="font-medium text-teal-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              {t.dashboard.reviewRestock}
            </button>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">{t.dashboard.chartTitle}</h2>
              <p className="text-xs text-slate-500">{t.dashboard.chartSubtitle}</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span>{t.dashboard.legendSales}</span>
              <span aria-hidden="true">·</span>
              <span>{t.dashboard.legendProfit}</span>
            </div>
          </div>

          {trend.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              {t.dashboard.noDailySales}
            </div>
          ) : (
            <div className="mt-6 space-y-4">
              {trend.map((day) => {
                const salesWidth = Math.max(4, Math.round((day.sales_revenue / maxRevenue) * 100));
                const profitWidth = Math.max(
                  4,
                  Math.round((Math.abs(day.net_profit) / maxRevenue) * 100)
                );
                return (
                  <div key={day.date} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <div className="num col-span-3 font-medium text-slate-700 sm:col-span-2">
                      {day.date.slice(5)}
                    </div>
                    <div className="col-span-6 space-y-1.5 sm:col-span-7">
                      <div className="h-2.5 w-full rounded bg-slate-100">
                        <div
                          className="h-2.5 rounded bg-teal-700"
                          style={{ width: `${salesWidth}%` }}
                        />
                      </div>
                      <div className="h-2 w-full rounded bg-slate-100">
                        <div
                          className={`h-2 rounded ${
                            day.net_profit >= 0 ? "bg-emerald-600" : "bg-red-600"
                          }`}
                          style={{ width: `${profitWidth}%` }}
                        />
                      </div>
                    </div>
                    <div className="num col-span-3 text-right">
                      <div className="font-medium text-slate-900">{formatINR(day.sales_revenue)}</div>
                      <div className={day.net_profit >= 0 ? "text-emerald-700" : "text-red-700"}>
                        {day.net_profit >= 0 ? "+" : ""}
                        {formatINR(day.net_profit)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-base font-semibold text-slate-900">{t.dashboard.paymentMixTitle}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t.dashboard.paymentMixSubtitle}</p>

          <dl className="mt-5 divide-y divide-slate-100 text-sm">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">{t.dashboard.cashCollected}</dt>
              <dd className="num font-medium text-slate-900">{formatINR(summary.cash_total)}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">{t.dashboard.upiCollected}</dt>
              <dd className="num font-medium text-slate-900">{formatINR(summary.upi_total)}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">{t.dashboard.udhaarAdded}</dt>
              <dd className="num font-medium text-amber-700">
                {formatINR(summary.udhaar_added_total)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-slate-600">{t.dashboard.udhaarRecovered}</dt>
              <dd className="num font-medium text-emerald-700">
                {formatINR(summary.udhaar_collected_total)}
              </dd>
            </div>
          </dl>

          {insights && insights.actions.length > 0 && (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-semibold text-slate-700">
                {t.dashboard.recommendedActions}
              </h3>
              <ul className="mt-3 space-y-3">
                {insights.actions.map((act, idx) => (
                  <li key={idx} className="text-xs">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold ${
                          act.priority === "HIGH"
                            ? "text-red-700"
                            : act.priority === "MEDIUM"
                            ? "text-amber-700"
                            : "text-teal-700"
                        }`}
                      >
                        {act.priority}
                      </span>
                      <span aria-hidden="true" className="text-slate-300">
                        ·
                      </span>
                      <span className="font-medium text-slate-900">{act.title}</span>
                    </div>
                    <p className="mt-0.5 text-slate-500">{act.description}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{t.dashboard.recentLedger}</h2>
            <p className="text-xs text-slate-500">{t.dashboard.recentLedgerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("sales")}
            className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap shrink-0"
          >
            {t.dashboard.viewAllSales}
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
              <tr>
                <th className="px-6 py-3">{t.dashboard.type}</th>
                <th className="px-4 py-3">{t.dashboard.customerNote}</th>
                <th className="px-4 py-3">{t.dashboard.mode}</th>
                <th className="px-4 py-3 text-right">{t.dashboard.total}</th>
                <th className="px-4 py-3 text-right">{t.dashboard.paid}</th>
                <th className="px-4 py-3 text-right">{t.dashboard.udhaar}</th>
                <th className="px-6 py-3 text-right">{t.dashboard.time}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentTxs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-sm text-slate-500">
                    {t.dashboard.noTransactions}
                  </td>
                </tr>
              ) : (
                recentTxs.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3 font-medium text-slate-900">{tx.type}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {tx.customer_name || tx.notes || "Walk-in customer"}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {tx.payment_mode}
                    </td>
                    <td className="num px-4 py-3 text-right font-medium text-slate-900">
                      {formatINR(tx.total_amount)}
                    </td>
                    <td className="num px-4 py-3 text-right text-emerald-700">
                      {formatINR(tx.paid_amount)}
                    </td>
                    <td className="num px-4 py-3 text-right text-amber-700">
                      {tx.udhaar_amount > 0 ? formatINR(tx.udhaar_amount) : "—"}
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
