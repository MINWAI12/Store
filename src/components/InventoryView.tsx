import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  PackagePlus,
  Download,
  X,
} from 'lucide-react';
import { Category, Expense, Product } from '../types/pos';
import { PRODUCT_CATEGORIES } from '../data/seedData';
import {
  calculateMarginPercent,
  downloadCsv,
  formatKs,
  formatNumber,
  getStockStatus,
} from '../utils/format';

interface InventoryViewProps {
  products: Product[];
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  onRestockProduct: (productId: string, addedQty: number, newCostPrice?: number, logExpense?: Expense) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onRestockProduct,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<Category | 'all'>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');

  // Product Form Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formCategory, setFormCategory] = useState<Category>('ဆန်နှင့် စားသောက်ကုန်');
  const [formUnit, setFormUnit] = useState('ထုပ်');
  const [formAllowFractional, setFormAllowFractional] = useState(false);
  const [formCost, setFormCost] = useState('');
  const [formRetail, setFormRetail] = useState('');
  const [formWholesale, setFormWholesale] = useState('');
  const [formWholesaleMin, setFormWholesaleMin] = useState('5');
  const [formStock, setFormStock] = useState('0');
  const [formLowThreshold, setFormLowThreshold] = useState('5');

  // Restock Modal
  const [restockTarget, setRestockTarget] = useState<Product | null>(null);
  const [restockQty, setRestockQty] = useState('10');
  const [restockCost, setRestockCost] = useState('');
  const [recordPurchaseExpense, setRecordPurchaseExpense] = useState(true);

  const summary = useMemo(() => {
    let totalCostValue = 0;
    let totalRetailValue = 0;
    let lowCount = 0;
    let outCount = 0;

    for (const p of products) {
      totalCostValue += Math.max(0, p.stock) * p.costPrice;
      totalRetailValue += Math.max(0, p.stock) * p.retailPrice;
      const st = getStockStatus(p);
      if (st === 'low') lowCount++;
      if (st === 'out') outCount++;
    }

    return {
      totalProducts: products.length,
      totalCostValue,
      totalRetailValue,
      potentialProfit: totalRetailValue - totalCostValue,
      lowCount,
      outCount,
    };
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = categoryFilter === 'all' || p.category === categoryFilter;
      const st = getStockStatus(p);
      const matchStock =
        stockFilter === 'all' ||
        (stockFilter === 'low' && (st === 'low' || st === 'out')) ||
        (stockFilter === 'out' && st === 'out');
      const matchQ =
        !q || p.name.toLowerCase().includes(q) || p.barcode.toLowerCase().includes(q);
      return matchCat && matchStock && matchQ;
    });
  }, [products, search, categoryFilter, stockFilter]);

  const openAddModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormBarcode(`885${String(Math.floor(10000 + Math.random() * 89999))}`);
    setFormCategory('ဆန်နှင့် စားသောက်ကုန်');
    setFormUnit('ထုပ်');
    setFormAllowFractional(false);
    setFormCost('');
    setFormRetail('');
    setFormWholesale('');
    setFormWholesaleMin('5');
    setFormStock('0');
    setFormLowThreshold('5');
    setModalOpen(true);
  };

  const openEditModal = (product: Product) => {
    setEditingProduct(product);
    setFormName(product.name);
    setFormBarcode(product.barcode);
    setFormCategory(product.category);
    setFormUnit(product.unit);
    setFormAllowFractional(product.allowFractional);
    setFormCost(String(product.costPrice));
    setFormRetail(String(product.retailPrice));
    setFormWholesale(String(product.wholesalePrice));
    setFormWholesaleMin(String(product.wholesaleMinQty));
    setFormStock(String(product.stock));
    setFormLowThreshold(String(product.lowStockThreshold));
    setModalOpen(true);
  };

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const cost = Math.max(0, Number(formCost) || 0);
    const retail = Math.max(0, Number(formRetail) || 0);
    const wholesale = formWholesale.trim() === '' ? retail : Math.max(0, Number(formWholesale) || 0);
    const wholesaleMin = Math.max(0, Number(formWholesaleMin) || 0);
    const stock = Math.max(0, Number(formStock) || 0);
    const threshold = Math.max(0, Number(formLowThreshold) || 0);

    if (!formName.trim() || retail <= 0) return;

    const payload: Product = {
      id: editingProduct ? editingProduct.id : `p-${Date.now()}`,
      barcode: formBarcode.trim() || `SKU-${Date.now()}`,
      name: formName.trim(),
      category: formCategory,
      unit: formUnit.trim() || 'ခု',
      allowFractional: formAllowFractional,
      costPrice: cost,
      retailPrice: retail,
      wholesalePrice: wholesale,
      wholesaleMinQty: wholesaleMin,
      stock,
      lowStockThreshold: threshold,
      updatedAt: new Date().toISOString(),
    };

    if (editingProduct) {
      onUpdateProduct(payload);
    } else {
      onAddProduct(payload);
    }
    setModalOpen(false);
  };

  const handleOpenRestock = (product: Product) => {
    setRestockTarget(product);
    setRestockQty('10');
    setRestockCost(String(product.costPrice));
    setRecordPurchaseExpense(true);
  };

  const handleConfirmRestock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget) return;
    const added = Number(restockQty);
    const costPerUnit = Number(restockCost) || restockTarget.costPrice;
    if (Number.isNaN(added) || added <= 0) return;

    const expense: Expense | undefined = recordPurchaseExpense
      ? {
          id: `exp-${Date.now()}`,
          title: `ကုန်ဖြည့်ဝယ်ယူမှု — ${restockTarget.name} (${formatNumber(added)} ${restockTarget.unit})`,
          category: 'ကုန်ပစ္စည်းဝယ်ယူမှု',
          amount: Math.round(added * costPerUnit),
          date: new Date().toISOString(),
          note: `တစ်ခုအရင်း ${formatKs(costPerUnit)}`,
        }
      : undefined;

    onRestockProduct(restockTarget.id, added, costPerUnit, expense);
    setRestockTarget(null);
  };

  const handleExportCsv = () => {
    downloadCsv(
      'inventory_pricing_list.csv',
      [
        'Barcode',
        'Product Name',
        'Category',
        'Unit',
        'Cost Price (Ks)',
        'Retail Price (Ks)',
        'Wholesale Price (Ks)',
        'Wholesale Min Qty',
        'Stock',
        'Stock Cost Value (Ks)',
      ],
      filtered.map((p) => [
        p.barcode,
        p.name,
        p.category,
        p.unit,
        p.costPrice,
        p.retailPrice,
        p.wholesalePrice,
        p.wholesaleMinQty,
        p.stock,
        Math.round(p.stock * p.costPrice),
      ])
    );
  };

  const liveCost = Number(formCost) || 0;
  const liveRetail = Number(formRetail) || 0;
  const liveProfitUnit = liveRetail - liveCost;
  const liveMargin = calculateMarginPercent(liveCost, liveRetail);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ကုန်ပစ္စည်းစာရင်းနှင့် ဈေးနှုန်းသတ်မှတ်ချက်</h1>
          <p className="text-xs text-slate-500">
            အရင်းဈေး၊ လက်လီဈေး၊ လက်ကားဈေးနှင့် ကုန်ပစ္စည်းလက်ကျန်များကို တစ်နေရာတည်းတွင် စီမံပါ။
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            CSV ထုတ်မည်
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            ပစ္စည်းအသစ်ထည့်မည်
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">စုစုပေါင်း ကုန်ပစ္စည်းအမျိုးအစား</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {summary.totalProducts} <span className="text-xs font-sans font-normal text-slate-500">မျိုး</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">လက်ကျန်ပစ္စည်း အရင်းတန်ဖိုး</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatKs(summary.totalCostValue)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">လက်လီရောင်းရနိုင်မည့် တန်ဖိုး</p>
          <p className="text-xl font-bold font-mono tabular-nums text-teal-700">
            {formatKs(summary.totalRetailValue)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">လက်ကျန်နည်း / ပစ္စည်းပြတ်</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            <span className="text-amber-700">{summary.lowCount}</span>
            <span className="text-slate-300 mx-1.5">/</span>
            <span className="text-rose-700">{summary.outCount}</span>
          </p>
        </div>
      </div>

      {/* Filters + Table Container */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ပစ္စည်းအမည် သို့မဟုတ် ဘားကုဒ်ဖြင့် ရှာပါ..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as Category | 'all')}
              className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="all">အမျိုးအစားအားလုံး</option>
              {PRODUCT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'အားလုံး' },
                  { id: 'low', label: 'လက်ကျန်နည်း' },
                  { id: 'out', label: 'ပစ္စည်းပြတ်' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStockFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    stockFilter === f.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">ကုန်ပစ္စည်း / ဘားကုဒ်</th>
                <th className="py-2.5 px-3">အမျိုးအစား</th>
                <th className="py-2.5 px-3 text-right">အရင်းဈေး</th>
                <th className="py-2.5 px-3 text-right">လက်လီဈေး</th>
                <th className="py-2.5 px-3 text-right">လက်ကားဈေး</th>
                <th className="py-2.5 px-3 text-right">အမြတ် %</th>
                <th className="py-2.5 px-3 text-right">လက်ကျန်</th>
                <th className="py-2.5 px-4 text-right">စီမံရန်</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    ကိုက်ညီသော ကုန်ပစ္စည်း မရှိပါ။
                  </td>
                </tr>
              ) : (
                filtered.map((p) => {
                  const margin = calculateMarginPercent(p.costPrice, p.retailPrice);
                  const st = getStockStatus(p);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900">{p.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          {p.barcode} · {p.unit}
                          {p.allowFractional ? ' · အပိုင်းကိန်းရ' : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {p.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatKs(p.costPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatKs(p.retailPrice)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {p.wholesalePrice < p.retailPrice ? (
                          <span>
                            {formatKs(p.wholesalePrice)}{' '}
                            <span className="text-[10px] text-slate-400">
                              ({p.wholesaleMinQty}+)
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        {margin.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            st === 'out'
                              ? 'text-rose-700'
                              : st === 'low'
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatNumber(p.stock)} {p.unit}
                        </span>
                        {st === 'out' && (
                          <span className="block text-[10px] font-sans text-rose-600">
                            ပစ္စည်းပြတ်
                          </span>
                        )}
                        {st === 'low' && (
                          <span className="block text-[10px] font-sans text-amber-600">
                            လက်ကျန်နည်း
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleOpenRestock(p)}
                            title="ကုန်ဖြည့်မည်"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-teal-700 hover:bg-teal-50"
                          >
                            <PackagePlus className="w-3 h-3" />
                            ဖြည့်မည်
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            aria-label="ပြင်ဆင်မည်"
                            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProduct(p.id)}
                            aria-label="ဖျက်မည်"
                            className="p-1.5 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveProduct}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-lg max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingProduct ? 'ကုန်ပစ္စည်းနှင့် ဈေးနှုန်းပြင်ဆင်မည်' : 'ကုန်ပစ္စည်းအသစ် ထည့်သွင်းမည်'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ပစ္စည်းအမည် *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="ဥပမာ - ရွှေဘိုပေါ်ဆန်းမွှေး (ပြည်)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ဘားကုဒ် / SKU
                </label>
                <input
                  type="text"
                  value={formBarcode}
                  onChange={(e) => setFormBarcode(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  အမျိုးအစား
                </label>
                <select
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value as Category)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ရောင်းချသည့် ယူနစ် *
                </label>
                <input
                  type="text"
                  required
                  value={formUnit}
                  onChange={(e) => setFormUnit(e.target.value)}
                  placeholder="ထုပ် / ပိဿာ / ဗူး / ပြည်"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div className="flex items-end pb-2">
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formAllowFractional}
                    onChange={(e) => setFormAllowFractional(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  အပိုင်းကိန်း (၀.၂၅ / ၀.၅) ဖြင့် ရောင်းချနိုင်သည်
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  အရင်းဈေး (Ks) *
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  value={formCost}
                  onChange={(e) => setFormCost(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လက်လီရောင်းဈေး (Ks) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={formRetail}
                  onChange={(e) => setFormRetail(e.target.value)}
                  placeholder="0"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {/* Live Profit Preview */}
              {(liveCost > 0 || liveRetail > 0) && (
                <div className="sm:col-span-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-600">တစ်ခုချင်း အမြတ်တွက်ချက်မှု</span>
                  <span
                    className={`font-mono font-semibold tabular-nums ${
                      liveProfitUnit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatKs(liveProfitUnit)} ({liveMargin.toFixed(1)}%)
                  </span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လက်ကားဈေး (Ks)
                </label>
                <input
                  type="number"
                  min="0"
                  value={formWholesale}
                  onChange={(e) => setFormWholesale(e.target.value)}
                  placeholder="လက်လီဈေးနှင့်တူပါက ချန်ထားပါ"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လက်ကားဈေးရမည့် အနည်းဆုံးအရေအတွက်
                </label>
                <input
                  type="number"
                  min="0"
                  value={formWholesaleMin}
                  onChange={(e) => setFormWholesaleMin(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လက်ရှိပစ္စည်းလက်ကျန်
                </label>
                <input
                  type="number"
                  step="0.25"
                  min="0"
                  value={formStock}
                  onChange={(e) => setFormStock(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  သတိပေးမည့် လက်ကျန်အနည်းဆုံး
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={formLowThreshold}
                  onChange={(e) => setFormLowThreshold(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {editingProduct ? 'ပြင်ဆင်မှုသိမ်းမည်' : 'ပစ္စည်းသိမ်းမည်'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Restock Modal */}
      {restockTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmRestock}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">ကုန်ပစ္စည်း အသစ်ဖြည့်သွင်းမည်</h2>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              <span className="font-semibold text-slate-900">{restockTarget.name}</span> · လက်ရှိလက်ကျန်:{' '}
              <span className="font-mono tabular-nums font-semibold">
                {formatNumber(restockTarget.stock)} {restockTarget.unit}
              </span>
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ထပ်ဖြည့်မည့် အရေအတွက် *
                </label>
                <input
                  type="number"
                  required
                  step={restockTarget.allowFractional ? '0.25' : '1'}
                  min="0.1"
                  value={restockQty}
                  onChange={(e) => setRestockQty(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ယခုဝယ်သည့် အရင်းဈေး (Ks)
                </label>
                <input
                  type="number"
                  min="0"
                  value={restockCost}
                  onChange={(e) => setRestockCost(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={recordPurchaseExpense}
                onChange={(e) => setRecordPurchaseExpense(e.target.checked)}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              စာရင်းအင်း (ကုန်ကျစရိတ်မှတ်တမ်း) ထဲသို့ အလိုအလျောက် ထည့်သွင်းမည် (
              {formatKs((Number(restockQty) || 0) * (Number(restockCost) || 0))})
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                ကုန်ဖြည့်သွင်းမည်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
