import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  Smartphone,
  UserCheck,
  Receipt,
  PackagePlus,
  Edit3,
  X,
} from 'lucide-react';
import {
  CartItem,
  Category,
  PaymentMethod,
  Product,
  Sale,
  ShopSettings,
} from '../types/pos';
import { PRODUCT_CATEGORIES } from '../data/seedData';
import {
  calculateLinePricing,
  formatKs,
  formatNumber,
  generateReceiptNo,
  getStockStatus,
} from '../utils/format';

interface POSViewProps {
  products: Product[];
  salesCount: number;
  settings: ShopSettings;
  onCompleteSale: (sale: Sale) => void;
  onOpenReceipt: (sale: Sale) => void;
}

export const POSView: React.FC<POSViewProps> = ({
  products,
  salesCount,
  settings,
  onCompleteSale,
  onOpenReceipt,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category | 'all'>('all');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountType, setDiscountType] = useState<'fixed' | 'percent'>('fixed');
  const [discountValue, setDiscountValue] = useState<string>('');
  const [taxRate, setTaxRate] = useState<string>(String(settings.defaultTaxRate));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [paidInput, setPaidInput] = useState<string>('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Custom item modal
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customCost, setCustomCost] = useState('');
  const [customQty, setCustomQty] = useState('1');
  const [customUnit, setCustomUnit] = useState('ခု');

  // Price override inline editing
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [editingPriceVal, setEditingPriceVal] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      const matchCategory = selectedCategory === 'all' || p.category === selectedCategory;
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q);
      return matchCategory && matchQuery;
    });
  }, [products, search, selectedCategory]);

  const addProductToCart = (product: Product) => {
    setErrorMessage(null);
    if (product.stock <= 0) {
      setErrorMessage(`"${product.name}" ပစ္စည်းပြတ်နေပါသည်။`);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        const nextQty = Number((existing.qty + 1).toFixed(2));
        if (nextQty > product.stock) {
          setErrorMessage(
            `"${product.name}" လက်ကျန် (${formatNumber(product.stock)} ${product.unit}) ထက်ပို၍ မရောင်းနိုင်ပါ။`
          );
          return prev;
        }
        return prev.map((item) =>
          item.productId === product.id ? { ...item, qty: nextQty } : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          barcode: product.barcode,
          name: product.name,
          unit: product.unit,
          allowFractional: product.allowFractional,
          qty: product.stock < 1 ? product.stock : 1,
          costPrice: product.costPrice,
          retailPrice: product.retailPrice,
          wholesalePrice: product.wholesalePrice,
          wholesaleMinQty: product.wholesaleMinQty,
        },
      ];
    });
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = search.trim().toLowerCase();
    if (!q) return;
    const exactMatch = products.find(
      (p) => p.barcode.toLowerCase() === q || p.name.toLowerCase() === q
    );
    if (exactMatch) {
      e.preventDefault();
      addProductToCart(exactMatch);
      setSearch('');
    } else if (filteredProducts.length === 1) {
      e.preventDefault();
      addProductToCart(filteredProducts[0]);
      setSearch('');
    }
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    setErrorMessage(null);
    if (Number.isNaN(nextQty) || nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    const cleanQty = Number(nextQty.toFixed(2));
    const catalogProduct = products.find((p) => p.id === productId);
    if (catalogProduct && cleanQty > catalogProduct.stock) {
      setErrorMessage(
        `"${catalogProduct.name}" လက်ကျန် (${formatNumber(catalogProduct.stock)} ${catalogProduct.unit}) ထက်ပိုမရပါ။`
      );
      return;
    }
    setCart((prev) =>
      prev.map((item) => (item.productId === productId ? { ...item, qty: cleanQty } : item))
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleSaveCustomPrice = (productId: string) => {
    const num = Number(editingPriceVal);
    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? {
              ...item,
              customUnitPrice:
                editingPriceVal.trim() === '' || Number.isNaN(num) || num < 0
                  ? undefined
                  : num,
            }
          : item
      )
    );
    setEditingPriceId(null);
    setEditingPriceVal('');
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(customPrice);
    const cost = Number(customCost) || 0;
    const qty = Number(customQty) || 1;
    if (!customName.trim() || Number.isNaN(price) || price <= 0 || qty <= 0) return;

    const id = `custom-${Date.now()}`;
    setCart((prev) => [
      ...prev,
      {
        productId: id,
        barcode: 'CUSTOM',
        name: customName.trim(),
        unit: customUnit.trim() || 'ခု',
        allowFractional: true,
        qty,
        costPrice: cost,
        retailPrice: price,
        wholesalePrice: price,
        wholesaleMinQty: 0,
        isCustomItem: true,
      },
    ]);
    setCustomName('');
    setCustomPrice('');
    setCustomCost('');
    setCustomQty('1');
    setCustomUnit('ခု');
    setShowCustomModal(false);
  };

  // Pricing totals calculation
  const totals = useMemo(() => {
    let subtotal = 0;
    let totalCost = 0;
    let totalWholesaleSavings = 0;

    const lineDetails = cart.map((item) => {
      const calc = calculateLinePricing(item);
      subtotal += calc.lineTotal;
      totalCost += calc.lineCost;
      totalWholesaleSavings += calc.wholesaleSavings;
      return { item, calc };
    });

    const rawDiscount = Math.max(0, Number(discountValue) || 0);
    const discountAmount =
      discountType === 'percent'
        ? Math.min(subtotal, Math.round((subtotal * Math.min(100, rawDiscount)) / 100))
        : Math.min(subtotal, Math.round(rawDiscount));

    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const numericTaxRate = Math.max(0, Number(taxRate) || 0);
    const taxAmount = Math.round((taxableAmount * numericTaxRate) / 100);
    const grandTotal = taxableAmount + taxAmount;
    const estimatedProfit = grandTotal - taxAmount - totalCost;

    return {
      lineDetails,
      subtotal,
      totalCost,
      totalWholesaleSavings,
      discountAmount,
      numericTaxRate,
      taxAmount,
      grandTotal,
      estimatedProfit,
    };
  }, [cart, discountType, discountValue, taxRate]);

  const parsedPaidAmount = useMemo(() => {
    if (paymentMethod === 'kbzpay' || paymentMethod === 'wavepay') {
      return paidInput.trim() === '' ? totals.grandTotal : Math.max(0, Number(paidInput) || 0);
    }
    if (paymentMethod === 'credit') {
      return paidInput.trim() === '' ? 0 : Math.max(0, Number(paidInput) || 0);
    }
    return paidInput.trim() === '' ? totals.grandTotal : Math.max(0, Number(paidInput) || 0);
  }, [paidInput, paymentMethod, totals.grandTotal]);

  const changeAmount =
    paymentMethod !== 'credit' ? Math.max(0, parsedPaidAmount - totals.grandTotal) : 0;
  const balanceDue =
    paymentMethod === 'credit'
      ? Math.max(0, totals.grandTotal - parsedPaidAmount)
      : Math.max(0, totals.grandTotal - parsedPaidAmount);

  const handleCheckout = () => {
    setErrorMessage(null);
    if (cart.length === 0) {
      setErrorMessage('ငွေရှင်းရန် ကုန်ပစ္စည်း အနည်းဆုံး ၁ မျိုး ထည့်ပါ။');
      return;
    }

    if (paymentMethod === 'credit' && !customerName.trim()) {
      setErrorMessage('အကြွေးစာရင်းသွင်းရန် ဝယ်သူအမည် ထည့်သွင်းပေးပါ။');
      return;
    }

    if (paymentMethod !== 'credit' && parsedPaidAmount < totals.grandTotal) {
      setErrorMessage('ပေးချေငွေသည် ကျသင့်ငွေထက် နည်းနေပါသည်။ အကြွေးစာရင်းဖြစ်ပါက "အကြွေး" ကိုရွေးပါ။');
      return;
    }

    const receiptNo = generateReceiptNo(salesCount);
    const nowIso = new Date().toISOString();

    const newSale: Sale = {
      id: `sale-${Date.now()}`,
      receiptNo,
      createdAt: nowIso,
      items: totals.lineDetails.map(({ item, calc }) => ({
        productId: item.productId,
        name: item.name,
        unit: item.unit,
        qty: item.qty,
        unitPrice: calc.unitPrice,
        costPrice: item.costPrice,
        isWholesaleApplied: calc.isWholesaleApplied,
        lineTotal: calc.lineTotal,
        lineCost: calc.lineCost,
      })),
      subtotal: totals.subtotal,
      discountType,
      discountValue: Math.max(0, Number(discountValue) || 0),
      discountAmount: totals.discountAmount,
      taxRate: totals.numericTaxRate,
      taxAmount: totals.taxAmount,
      totalAmount: totals.grandTotal,
      totalCost: totals.totalCost,
      paymentMethod,
      paidAmount:
        paymentMethod === 'credit'
          ? Math.min(totals.grandTotal, parsedPaidAmount)
          : parsedPaidAmount,
      changeAmount,
      balanceDue: paymentMethod === 'credit' ? balanceDue : 0,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      status: paymentMethod === 'credit' && balanceDue > 0 ? 'credit' : 'paid',
      creditPayments:
        paymentMethod === 'credit' && parsedPaidAmount > 0
          ? [
              {
                id: `cp-${Date.now()}`,
                amount: Math.min(totals.grandTotal, parsedPaidAmount),
                method: 'cash',
                paidAt: nowIso,
                note: 'ကနဦးပေးချေငွေ',
              },
            ]
          : undefined,
    };

    onCompleteSale(newSale);
    onOpenReceipt(newSale);

    // Reset cart
    setCart([]);
    setDiscountValue('');
    setPaidInput('');
    setCustomerName('');
    setCustomerPhone('');
    setPaymentMethod('cash');
    searchInputRef.current?.focus();
  };

  return (
    <div className="flex flex-col xl:flex-row gap-5 h-full">
      {/* Left: Catalog & Search */}
      <div className="flex-1 min-w-0 flex flex-col gap-4">
        {/* Top Toolbar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={handleBarcodeEnter}
                placeholder="ပစ္စည်းအမည် သို့မဟုတ် ဘားကုဒ်ရိုက်ရှာပါ (Enter နှိပ်၍ထည့်နိုင်)..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowCustomModal(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <PackagePlus className="w-4 h-4 text-teal-700" />
              အထွေထွေပစ္စည်းထည့်မည်
            </button>
          </div>

          {/* Category Segmented Filter */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                selectedCategory === 'all'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
              }`}
            >
              အားလုံး ({products.length})
            </button>
            {PRODUCT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  selectedCategory === cat
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700">
              ရှာဖွေထားသော ကုန်ပစ္စည်း မတွေ့ရှိပါ။
            </p>
            <p className="text-xs text-slate-500">
              စာလုံးပေါင်း ပြန်စစ်ပါ သို့မဟုတ် "အထွေထွေပစ္စည်းထည့်မည်" ကိုနှိပ်၍ တိုက်ရိုက်ရောင်းချနိုင်ပါသည်။
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 2xl:grid-cols-4 gap-3">
            {filteredProducts.map((product) => {
              const stockStatus = getStockStatus(product);
              const inCart = cart.find((c) => c.productId === product.id);
              const isOut = stockStatus === 'out';

              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={isOut}
                  onClick={() => addProductToCart(product)}
                  className={`text-left p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    isOut
                      ? 'bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed'
                      : inCart
                      ? 'bg-teal-50/40 border-teal-600 hover:bg-teal-50/70'
                      : 'bg-white border-slate-200 hover:border-teal-600 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
                        {product.name}
                      </h3>
                      {inCart && (
                        <span className="font-mono text-xs font-bold text-teal-700 tabular-nums shrink-0">
                          ×{formatNumber(inCart.qty)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                      {product.barcode} · {product.unit}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                        {formatKs(product.retailPrice)}
                      </p>
                      {product.wholesalePrice < product.retailPrice &&
                        product.wholesaleMinQty > 0 && (
                          <p className="text-[11px] text-teal-700 font-mono tabular-nums">
                            {product.wholesaleMinQty}+ {product.unit}: {formatKs(product.wholesalePrice)}
                          </p>
                        )}
                    </div>
                    <span
                      className={`text-[11px] font-medium tabular-nums shrink-0 ${
                        stockStatus === 'out'
                          ? 'text-rose-700'
                          : stockStatus === 'low'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {stockStatus === 'out'
                        ? 'ပစ္စည်းပြတ်'
                        : `ကျန် ${formatNumber(product.stock)}`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Billing & Pricing Calculator */}
      <div className="w-full xl:w-[410px] shrink-0 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">အရောင်းဘောက်ချာ တွက်ချက်မှု</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              ပစ္စည်း {cart.length} မျိုး · စုစုပေါင်းအရေအတွက်{' '}
              {formatNumber(cart.reduce((acc, i) => acc + i.qty, 0))}
            </p>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setCart([]);
                setErrorMessage(null);
              }}
              className="text-xs font-medium text-rose-700 hover:text-rose-800 whitespace-nowrap"
            >
              စာရင်းရှင်းမည်
            </button>
          )}
        </div>

        {errorMessage && (
          <div className="mx-4 mt-3 px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-rose-600 hover:text-rose-900 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4 max-h-[340px] xl:max-h-none">
          {cart.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-600">ခြင်းတောင်းထဲ ပစ္စည်းမရှိသေးပါ</p>
              <p className="text-xs text-slate-400">
                ဘယ်ဘက်မှ ကုန်ပစ္စည်းများကို နှိပ်၍ ဈေးနှုန်းတွက်ချက်ပါ။
              </p>
            </div>
          ) : (
            totals.lineDetails.map(({ item, calc }) => (
              <div key={item.productId} className="py-3 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 leading-snug">
                      {item.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                      <span>
                        {formatKs(calc.unitPrice)} / {item.unit}
                      </span>
                      {calc.isWholesaleApplied && (
                        <span className="text-teal-700 font-sans font-medium">
                          · လက်ကားဈေးတွက်ပြီး (-{formatKs(calc.wholesaleSavings)})
                        </span>
                      )}
                      {calc.isCustomPriceApplied && (
                        <span className="text-amber-700 font-sans font-medium">
                          · ဈေးနှုန်းပြင်ထားသည်
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                      {formatKs(calc.lineTotal)}
                    </p>
                    {settings.showProfitInPos && (
                      <p className="text-[11px] text-emerald-700 font-mono tabular-nums">
                        မြတ် {formatKs(calc.lineProfit)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Qty & Price Override Controls */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, item.qty - 1)}
                      aria-label="လျှော့မည်"
                      className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      step={item.allowFractional ? '0.25' : '1'}
                      min="0.05"
                      value={item.qty}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val)) updateCartQty(item.productId, val);
                      }}
                      className="w-16 h-7 text-center text-xs font-mono font-semibold tabular-nums border border-slate-200 rounded-md focus:outline-none focus:ring-1 focus:ring-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.productId, item.qty + 1)}
                      aria-label="တိုးမည်"
                      className="w-7 h-7 rounded-md border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-100"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    {item.allowFractional && (
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.productId, item.qty + 0.5)}
                        className="px-2 h-7 rounded-md bg-slate-100 text-[11px] font-mono text-slate-700 hover:bg-slate-200"
                      >
                        +0.5
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {editingPriceId === item.productId ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          value={editingPriceVal}
                          onChange={(e) => setEditingPriceVal(e.target.value)}
                          placeholder="ဈေးသစ်"
                          className="w-20 h-7 px-2 text-xs font-mono border border-teal-600 rounded-md focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCustomPrice(item.productId)}
                          className="px-2 h-7 rounded-md bg-teal-700 text-white text-[11px]"
                        >
                          သိမ်း
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPriceId(item.productId);
                          setEditingPriceVal(String(calc.unitPrice));
                        }}
                        title="တစ်ခုဈေးနှုန်း ပြင်မည်"
                        className="p-1.5 rounded-md text-slate-400 hover:text-teal-700 hover:bg-slate-100"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.productId)}
                      title="ဖယ်ရှားမည်"
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pricing Calculation & Checkout Footer */}
        <div className="border-t border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
          {/* Discount & Tax Controls */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                လျှော့ဈေး (Discount)
              </label>
              <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden">
                <input
                  type="number"
                  min="0"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  placeholder="0"
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    setDiscountType((prev) => (prev === 'fixed' ? 'percent' : 'fixed'))
                  }
                  className="px-2.5 bg-slate-100 border-l border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-200 shrink-0"
                >
                  {discountType === 'fixed' ? 'Ks' : '%'}
                </button>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                ကုန်သွယ်ခွန် (%)
              </label>
              <div className="flex rounded-lg border border-slate-200 bg-white overflow-hidden">
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.5"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums focus:outline-none"
                />
                <span className="px-2.5 py-1.5 bg-slate-100 border-l border-slate-200 text-xs text-slate-500">
                  %
                </span>
              </div>
            </div>
          </div>

          {/* Breakdown */}
          <div className="space-y-1 text-xs border-t border-slate-200 pt-2.5">
            <div className="flex justify-between text-slate-600">
              <span>ပစ္စည်းတန်ဖိုး</span>
              <span className="font-mono tabular-nums">{formatKs(totals.subtotal)}</span>
            </div>
            {totals.totalWholesaleSavings > 0 && (
              <div className="flex justify-between text-teal-700">
                <span>လက်ကားဈေး သက်သာငွေ</span>
                <span className="font-mono tabular-nums">
                  {formatKs(totals.totalWholesaleSavings)}
                </span>
              </div>
            )}
            {totals.discountAmount > 0 && (
              <div className="flex justify-between text-rose-700">
                <span>လျှော့ဈေး</span>
                <span className="font-mono tabular-nums">-{formatKs(totals.discountAmount)}</span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>အခွန် ({totals.numericTaxRate}%)</span>
                <span className="font-mono tabular-nums">{formatKs(totals.taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-1.5 border-t border-slate-200">
              <span className="text-sm font-bold text-slate-900">ကျသင့်ငွေစုစုပေါင်း</span>
              <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                {formatKs(totals.grandTotal)}
              </span>
            </div>
            {settings.showProfitInPos && cart.length > 0 && (
              <div className="flex justify-between text-[11px] text-emerald-700">
                <span>ခန့်မှန်းအသားတင်အမြတ်</span>
                <span className="font-mono tabular-nums font-medium">
                  {formatKs(totals.estimatedProfit)}
                </span>
              </div>
            )}
          </div>

          {/* Payment Method */}
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'cash', label: 'ငွေသား', icon: Banknote },
                  { id: 'kbzpay', label: 'KBZPay', icon: Smartphone },
                  { id: 'wavepay', label: 'WavePay', icon: CreditCard },
                  { id: 'credit', label: 'အကြွေး', icon: UserCheck },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(m.id);
                      if (m.id === 'credit') {
                        setPaidInput('0');
                      } else {
                        setPaidInput('');
                      }
                    }}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg border text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span className="whitespace-nowrap">{m.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Cash / Paid Input + Quick Denominations */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label className="font-medium text-slate-700">
                  {paymentMethod === 'credit' ? 'ကနဦးပေးငွေ (Ks)' : 'လက်ခံငွေ (Ks)'}
                </label>
                {paymentMethod === 'credit' ? (
                  <span className="font-mono tabular-nums font-semibold text-rose-700">
                    အကြွေးကျန်: {formatKs(balanceDue)}
                  </span>
                ) : (
                  <span className="font-mono tabular-nums font-semibold text-emerald-700">
                    ပြန်အမ်းငွေ: {formatKs(changeAmount)}
                  </span>
                )}
              </div>
              <input
                type="number"
                min="0"
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                placeholder={
                  paymentMethod === 'credit' ? '0' : String(totals.grandTotal || 0)
                }
                className="w-full px-3 py-2 text-sm font-mono font-semibold tabular-nums bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              {paymentMethod === 'cash' && totals.grandTotal > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaidInput(String(totals.grandTotal))}
                    className="px-2 py-1 rounded bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    အတိအကျ
                  </button>
                  {[5000, 10000, 20000, 50000].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setPaidInput(String(amt))}
                      className="px-2 py-1 rounded bg-white border border-slate-200 text-[11px] font-mono tabular-nums text-slate-700 hover:bg-slate-100"
                    >
                      {amt.toLocaleString('en-US')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Customer Info (Required for Credit, optional otherwise) */}
            {(paymentMethod === 'credit' || customerName || customerPhone) && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={
                    paymentMethod === 'credit' ? 'ဝယ်သူအမည် (မဖြစ်မနေ)*' : 'ဝယ်သူအမည်'
                  }
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="ဖုန်းနံပါတ်"
                  className="px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-teal-600"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCheckout}
            disabled={cart.length === 0}
            className="w-full py-2.5 px-4 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-2"
          >
            <Receipt className="w-4 h-4" />
            ငွေရှင်းပြီး ဘောက်ချာထုတ်မည်
          </button>
        </div>
      </div>

      {/* Custom Uncatalogued Item Modal */}
      {showCustomModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleAddCustomItem}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                စာရင်းမသွင်းရသေးသော ပစ္စည်းထည့်မည်
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ပစ္စည်းအမည် *
                </label>
                <input
                  type="text"
                  required
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="ဥပမာ - ငရုတ်သီးခြောက် (၂၅ ကျပ်သား)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ရောင်းဈေး (Ks) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    placeholder="2500"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    အရင်းဈေး (Ks)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={customCost}
                    onChange={(e) => setCustomCost(e.target.value)}
                    placeholder="2000"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    အရေအတွက်
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0.1"
                    value={customQty}
                    onChange={(e) => setCustomQty(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ယူနစ်
                  </label>
                  <input
                    type="text"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    placeholder="ခု / ထုပ် / ပိဿာ"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                ခြင်းတောင်းထဲထည့်မည်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
