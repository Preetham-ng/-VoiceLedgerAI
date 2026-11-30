import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { api, formatINR } from "../api";
import type { Translations } from "../i18n";
import type { ProductOut } from "../types";

interface InventoryPageProps {
  t: Translations;
  products: ProductOut[];
  onRefresh: () => Promise<void>;
}

export function InventoryPage({ t, products, onRefresh }: InventoryPageProps) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("ALL");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [newProd, setNewProd] = useState({
    name: "",
    aliases: "",
    category: "Groceries",
    unit: "kg",
    cost_price: "",
    selling_price: "",
    stock_qty: "",
    low_stock_threshold: "5",
  });

  const [editingProd, setEditingProd] = useState<ProductOut | null>(null);
  const [editSelling, setEditSelling] = useState("");
  const [editThreshold, setEditThreshold] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const categories = useMemo(
    () => ["ALL", ...Array.from(new Set(products.map((p) => p.category))).sort()],
    [products]
  );

  const filtered = useMemo(() => {
    return products.filter((p) => {
      if (category !== "ALL" && p.category !== category) return false;
      if (lowStockOnly && !p.is_low_stock) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return p.name.toLowerCase().includes(q) || p.aliases.toLowerCase().includes(q);
    });
  }, [products, category, lowStockOnly, search]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      await api.createProduct({
        name: newProd.name,
        aliases: newProd.aliases,
        category: newProd.category,
        unit: newProd.unit,
        cost_price: Number(newProd.cost_price),
        selling_price: Number(newProd.selling_price),
        stock_qty: Number(newProd.stock_qty || 0),
        low_stock_threshold: Number(newProd.low_stock_threshold || 5),
      });
      setFeedback({ type: "ok", text: `Added '${newProd.name}' to catalog.` });
      setNewProd({
        name: "",
        aliases: "",
        category: "Groceries",
        unit: "kg",
        cost_price: "",
        selling_price: "",
        stock_qty: "",
        low_stock_threshold: "5",
      });
      setShowAdd(false);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Failed to add product" });
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProd) return;
    setFeedback(null);
    try {
      await api.updateProduct(editingProd.id, {
        selling_price: Number(editSelling),
        low_stock_threshold: Number(editThreshold),
      });
      setFeedback({ type: "ok", text: `Updated ${editingProd.name}.` });
      setEditingProd(null);
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Update failed" });
    }
  };

  const handleQuickAddStock = async (prod: ProductOut) => {
    setFeedback(null);
    try {
      await api.addProductStock(prod.id, { quantity: 5, note: "Quick counter restock (+5)" });
      setFeedback({ type: "ok", text: `Added 5 ${prod.unit} to ${prod.name}.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ type: "error", text: err instanceof Error ? err.message : "Restock failed" });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.inventory.searchPlaceholder}
            className="w-72 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => setLowStockOnly(!lowStockOnly)}
            className={`rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 ${
              lowStockOnly
                ? "border-amber-300 bg-amber-50 text-amber-800"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.inventory.lowStockOnly}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          {t.inventory.addProduct}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
              category === cat ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {cat === "ALL" ? t.sales.all : cat}
          </button>
        ))}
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
        <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-semibold text-slate-900">{t.inventory.addFormTitle}</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-4">
            <label className="block text-xs font-medium text-slate-700">
              Product Name
              <input
                required
                type="text"
                value={newProd.name}
                onChange={(e) => setNewProd({ ...newProd, name: e.target.value })}
                placeholder="e.g. Basmati Rice"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Voice Aliases (comma-separated)
              <input
                type="text"
                value={newProd.aliases}
                onChange={(e) => setNewProd({ ...newProd, aliases: e.target.value })}
                placeholder="basmati,chawal,akki"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.inventory.category}
              <input
                type="text"
                value={newProd.category}
                onChange={(e) => setNewProd({ ...newProd, category: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Unit
              <select
                value={newProd.unit}
                onChange={(e) => setNewProd({ ...newProd, unit: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="kg">kg</option>
                <option value="litre">litre</option>
                <option value="packet">packet</option>
                <option value="pcs">pcs</option>
              </select>
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.inventory.cost} (₹)
              <input
                required
                type="number"
                step="0.01"
                value={newProd.cost_price}
                onChange={(e) => setNewProd({ ...newProd, cost_price: e.target.value })}
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.inventory.selling} (₹)
              <input
                required
                type="number"
                step="0.01"
                value={newProd.selling_price}
                onChange={(e) => setNewProd({ ...newProd, selling_price: e.target.value })}
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              Opening Stock
              <input
                type="number"
                step="0.001"
                value={newProd.stock_qty}
                onChange={(e) => setNewProd({ ...newProd, stock_qty: e.target.value })}
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.reports.thresholdCol}
              <input
                type="number"
                step="0.001"
                value={newProd.low_stock_threshold}
                onChange={(e) => setNewProd({ ...newProd, low_stock_threshold: e.target.value })}
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              {t.inventory.cancel}
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              {t.inventory.saveProduct}
            </button>
          </div>
        </form>
      )}

      {editingProd && (
        <form onSubmit={handleSaveEdit} className="rounded-xl border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-semibold text-slate-900">Edit {editingProd.name}</h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700">
              {t.inventory.selling} (₹)
              <input
                required
                type="number"
                step="0.01"
                value={editSelling}
                onChange={(e) => setEditSelling(e.target.value)}
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              {t.reports.thresholdCol} ({editingProd.unit})
              <input
                required
                type="number"
                step="0.001"
                value={editThreshold}
                onChange={(e) => setEditThreshold(e.target.value)}
                className="num mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
            <div className="flex items-end gap-2">
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
              >
                {t.inventory.update}
              </button>
              <button
                type="button"
                onClick={() => setEditingProd(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
              >
                {t.inventory.cancel}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/60 text-xs font-medium text-slate-500">
            <tr>
              <th className="px-6 py-3">{t.inventory.productAliases}</th>
              <th className="px-4 py-3">{t.inventory.category}</th>
              <th className="px-4 py-3 text-right">{t.inventory.cost}</th>
              <th className="px-4 py-3 text-right">{t.inventory.selling}</th>
              <th className="px-4 py-3 text-right">{t.inventory.margin}</th>
              <th className="px-4 py-3 text-right">{t.inventory.stock}</th>
              <th className="px-4 py-3">{t.inventory.status}</th>
              <th className="px-6 py-3 text-right">{t.inventory.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-6 py-8 text-center text-sm text-slate-500">
                  {t.inventory.noMatches}
                </td>
              </tr>
            ) : (
              filtered.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3">
                    <div className="font-medium text-slate-900">{p.name}</div>
                    {p.aliases && <div className="text-xs text-slate-500">{p.aliases}</div>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{p.category}</td>
                  <td className="num px-4 py-3 text-right text-slate-600">
                    {formatINR(p.cost_price)}
                  </td>
                  <td className="num px-4 py-3 text-right font-medium text-slate-900">
                    {formatINR(p.selling_price)}
                  </td>
                  <td className="num px-4 py-3 text-right text-emerald-700">
                    {formatINR(p.margin_per_unit)}
                  </td>
                  <td className="num px-4 py-3 text-right font-medium text-slate-900">
                    {p.stock_qty} {p.unit}
                  </td>
                  <td className="px-4 py-3 text-xs font-medium">
                    {p.is_low_stock ? (
                      <span className="text-amber-700">{t.inventory.lowStock}</span>
                    ) : (
                      <span className="text-emerald-700">{t.inventory.inStock}</span>
                    )}
                  </td>
                  <td className="px-6 py-3 text-right">
                    <div className="inline-flex items-center gap-3 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProd(p);
                          setEditSelling(String(p.selling_price));
                          setEditThreshold(String(p.low_stock_threshold));
                        }}
                        className="text-slate-700 hover:text-teal-700 whitespace-nowrap"
                      >
                        {t.inventory.editPrice}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleQuickAddStock(p)}
                        className="text-teal-700 hover:underline whitespace-nowrap"
                      >
                        {t.inventory.addFiveStock}
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
