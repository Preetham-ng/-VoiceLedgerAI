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
import { api } from "./api";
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

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "voice", label: "Voice Assistant", icon: Mic },
  { id: "sales", label: "Sales", icon: ShoppingBag },
  { id: "inventory", label: "Inventory", icon: Package },
  { id: "customers", label: "Customers", icon: Users },
  { id: "udhaar", label: "Udhaar & Repayments", icon: BookOpen },
  { id: "restocking", label: "Restocking", icon: Truck },
  { id: "expenses", label: "Expenses", icon: Receipt },
  { id: "reports", label: "Reports", icon: BarChart3 },
];

export function App() {
  const [section, setSection] = useState<NavSection>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummaryOut | null>(null);
  const [insights, setInsights] = useState<GrowthInsightsOut | null>(null);
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [customers, setCustomers] = useState<CustomerOut[]>([]);
  const [transactions, setTransactions] = useState<TransactionOut[]>([]);
  const [expenses, setExpenses] = useState<ExpenseOut[]>([]);
  const [udhaarLedger, setUdhaarLedger] = useState<UdhaarLedgerEntryOut[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshAll = useCallback(async () => {
    try {
      setLoadError(null);
      const [sum, ins, prods, custs, txs, exps, ledger] = await Promise.all([
        api.getSummary(7),
        api.getInsights(),
        api.getProducts(),
        api.getCustomers(),
        api.getTransactions(100),
        api.getExpenses(100),
        api.getUdhaarLedger(100),
      ]);
      setSummary(sum);
      setInsights(ins);
      setProducts(prods);
      setCustomers(custs);
      setTransactions(txs);
      setExpenses(exps);
      setUdhaarLedger(ledger);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load shop data");
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const activeNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];

  const selectSection = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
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
            VoiceLedger AI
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
          {NAV_ITEMS.map((item) => {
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
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
          Demo Preview Mode · In-memory store
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between gap-8 border-b border-slate-200 bg-white px-6">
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
              {activeNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => selectSection(section === "voice" ? "sales" : "voice")}
              className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
            >
              {section === "voice" ? "New Sale" : "Open Voice Entry"}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-6">
          {loadError && (
            <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              {loadError}
            </div>
          )}

          {section === "dashboard" && (
            <DashboardPage
              summary={summary}
              insights={insights}
              transactions={transactions}
              onNavigate={selectSection}
            />
          )}
          {section === "voice" && (
            <VoiceAssistantPage products={products} onRefresh={refreshAll} />
          )}
          {section === "sales" && (
            <SalesPage
              products={products}
              customers={customers}
              transactions={transactions}
              onRefresh={refreshAll}
            />
          )}
          {section === "inventory" && (
            <InventoryPage products={products} onRefresh={refreshAll} />
          )}
          {section === "customers" && (
            <CustomersPage
              customers={customers}
              onRefresh={refreshAll}
              onNavigate={selectSection}
            />
          )}
          {section === "udhaar" && (
            <UdhaarPage
              customers={customers}
              udhaarLedger={udhaarLedger}
              onRefresh={refreshAll}
            />
          )}
          {section === "restocking" && (
            <RestockingPage
              products={products}
              transactions={transactions}
              insights={insights}
              onRefresh={refreshAll}
            />
          )}
          {section === "expenses" && (
            <ExpensesPage expenses={expenses} onRefresh={refreshAll} />
          )}
          {section === "reports" && (
            <ReportsPage
              insights={insights}
              products={products}
              transactions={transactions}
              onRefresh={refreshAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
