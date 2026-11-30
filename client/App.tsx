import { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  LayoutDashboard,
  Menu,
  Mic,
  Package,
  Receipt,
  ShoppingBag,
  Truck,
  Users,
  X,
} from "lucide-react";
import { ApiError, api } from "./api";
import { TRANSLATIONS, type UiLang } from "./i18n";
import { CustomersPage } from "./pages/CustomersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ExpensesPage } from "./pages/ExpensesPage";
import { InventoryPage } from "./pages/InventoryPage";
import { ReportsPage } from "./pages/ReportsPage";
import { RestockingPage } from "./pages/RestockingPage";
import { SalesPage } from "./pages/SalesPage";
import { UdhaarPage } from "./pages/UdhaarPage";
import { VoiceAssistantPage } from "./pages/VoiceAssistantPage";
import type {
  CustomerOut,
  DashboardSummaryOut,
  ExpenseOut,
  GrowthInsightsOut,
  NavSection,
  ProductOut,
  TransactionOut,
  UdhaarLedgerEntryOut,
} from "./types";

const NAV_CONFIG: Array<{
  id: NavSection;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "dashboard", icon: LayoutDashboard },
  { id: "voice", icon: Mic },
  { id: "sales", icon: ShoppingBag },
  { id: "inventory", icon: Package },
  { id: "customers", icon: Users },
  { id: "udhaar", icon: BookOpen },
  { id: "restocking", icon: Truck },
  { id: "expenses", icon: Receipt },
  { id: "reports", icon: BarChart3 },
];

export function App() {
  const [section, setSection] = useState<NavSection>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [uiLang, setUiLang] = useState<UiLang>(() => {
    if (typeof window === "undefined") return "en";
    const saved = window.localStorage.getItem("voiceledger_ui_lang");
    return saved === "hi" || saved === "kn" ? saved : "en";
  });
  const [udhaarPrefillCustomer, setUdhaarPrefillCustomer] = useState<string | null>(null);

  const [summary, setSummary] = useState<DashboardSummaryOut | null>(null);
  const [insights, setInsights] = useState<GrowthInsightsOut | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [customers, setCustomers] = useState<CustomerOut[]>([]);
  const [transactions, setTransactions] = useState<TransactionOut[]>([]);
  const [expenses, setExpenses] = useState<ExpenseOut[]>([]);
  const [udhaarLedger, setUdhaarLedger] = useState<UdhaarLedgerEntryOut[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [backendStorage, setBackendStorage] = useState<string | null>(null);

  const t = TRANSLATIONS[uiLang];

  const handleSetUiLang = (lang: UiLang) => {
    setUiLang(lang);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("voiceledger_ui_lang", lang);
    }
  };

  const refreshAll = useCallback(async () => {
    setLoadError(null);
    const results = await Promise.allSettled([
      api.getSummary(7),
      api.getInsights(),
      api.getProducts(),
      api.getCustomers(),
      api.getTransactions(100),
      api.getExpenses(100),
      api.getUdhaarLedger(100),
    ]);

    const [sumRes, insRes, prodsRes, custsRes, txsRes, expsRes, ledgerRes] = results;

    if (sumRes.status === "fulfilled") setSummary(sumRes.value);
    if (insRes.status === "fulfilled") setInsights(insRes.value);
    if (prodsRes.status === "fulfilled") setProducts(prodsRes.value);
    if (custsRes.status === "fulfilled") setCustomers(custsRes.value);
    if (txsRes.status === "fulfilled") setTransactions(txsRes.value);
    if (expsRes.status === "fulfilled") setExpenses(expsRes.value);
    if (ledgerRes.status === "fulfilled") setUdhaarLedger(ledgerRes.value);

    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    const health = await api.getHealth().catch(() => null);
    setBackendStorage(health?.storage ?? null);

    if (rejected.length > 0) {
      const firstReason = rejected[0]?.reason;
      const isApiErr = firstReason instanceof ApiError;
      const msg =
        firstReason instanceof Error ? firstReason.message : "Unable to reach backend";
      const pathHint = isApiErr ? `${firstReason.path} ` : "";

      if (isApiErr && firstReason.status === 401) {
        if (health && health.app !== "VoiceLedger AI") {
          setLoadError(
            `HTTP 401 on ${firstReason.path} (${msg}). The service on port 8000 returned /health without VoiceLedger AI identity (likely the hosted preview control-plane-api, not uvicorn app.main:app). Run uvicorn app.main:app --host 127.0.0.1 --port 8000 locally and open http://localhost:3000, or set VITE_API_TARGET to your FastAPI URL.`
          );
        } else {
          setLoadError(
            `Authorization failed (HTTP 401) on ${firstReason.path}: ${msg}. Check reverse-proxy headers or local FastAPI target.`
          );
        }
      } else if (rejected.length === results.length) {
        setLoadError(
          `FastAPI backend unreachable on ${pathHint}(${msg}). Ensure uvicorn app.main:app is running on port 8000 (or configured VITE_API_TARGET).`
        );
      } else {
        setLoadError(
          `Some backend requests failed (${rejected.length} of ${results.length} on ${pathHint}: ${msg}).`
        );
      }
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const selectSection = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  const handleCollectForCustomer = (customerName: string) => {
    setUdhaarPrefillCustomer(customerName);
    selectSection("udhaar");
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {t.appName}
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary">
          {NAV_CONFIG.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectSection(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-teal-50 text-teal-800"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? "text-teal-700" : "text-slate-400"}`} />
                <span className="truncate">{t.nav[item.id]}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          {t.demoFooter}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-base font-semibold text-slate-900 whitespace-nowrap">
              {t.nav[section]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div
              className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-1"
              role="group"
              aria-label="Interface language"
            >
              {(
                [
                  ["en", "EN"],
                  ["hi", "हिन्दी"],
                  ["kn", "ಕನ್ನಡ"],
                ] as const
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleSetUiLang(code)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    uiLang === code
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => selectSection(section === "voice" ? "sales" : "voice")}
              className="rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              {section === "voice" ? t.newSale : t.openVoiceEntry}
            </button>
          </div>
        </header>

        <div
          className={`border-b px-4 py-1.5 text-xs font-medium sm:px-6 ${
            loadError
              ? "border-red-200 bg-red-50/80 text-red-800"
              : "border-amber-200 bg-amber-50/70 text-amber-900"
          }`}
        >
          {loadError
            ? "Vite /api proxy error · FastAPI backend on port 8000 did not serve VoiceLedger AI data"
            : backendStorage === "in-memory-demo"
            ? "Hosted Preview Demo Mode (in-memory demo data, not SQLite) · Port 8000 in AI Studio belongs to control-plane-api. Run uvicorn app.main:app on port 8000 locally for Python FastAPI + SQLite."
            : t.demoBanner}
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {loadError && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {loadError}
            </div>
          )}

          {section === "dashboard" && (
            <DashboardPage
              t={t}
              summary={summary}
              insights={insights}
              transactions={transactions}
              onNavigate={selectSection}
            />
          )}
          {section === "voice" && (
            <VoiceAssistantPage t={t} uiLang={uiLang} products={products} onRefresh={refreshAll} />
          )}
          {section === "sales" && (
            <SalesPage
              t={t}
              products={products}
              customers={customers}
              transactions={transactions}
              onRefresh={refreshAll}
            />
          )}
          {section === "inventory" && (
            <InventoryPage t={t} products={products} onRefresh={refreshAll} />
          )}
          {section === "customers" && (
            <CustomersPage
              t={t}
              customers={customers}
              onRefresh={refreshAll}
              onCollectUdhaar={handleCollectForCustomer}
            />
          )}
          {section === "udhaar" && (
            <UdhaarPage
              t={t}
              customers={customers}
              udhaarLedger={udhaarLedger}
              prefillCustomer={udhaarPrefillCustomer}
              onClearPrefill={() => setUdhaarPrefillCustomer(null)}
              onRefresh={refreshAll}
            />
          )}
          {section === "restocking" && (
            <RestockingPage
              t={t}
              products={products}
              transactions={transactions}
              insights={insights}
              onRefresh={refreshAll}
            />
          )}
          {section === "expenses" && (
            <ExpensesPage t={t} expenses={expenses} onRefresh={refreshAll} />
          )}
          {section === "reports" && (
            <ReportsPage
              t={t}
              insights={insights}
              products={products}
              customers={customers}
              transactions={transactions}
              udhaarLedger={udhaarLedger}
              onRefresh={refreshAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
