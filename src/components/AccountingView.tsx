import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Download, X } from 'lucide-react';
import { Expense, ExpenseCategory, Sale } from '../types/pos';
import { downloadCsv, formatDateShort, formatDateTime, formatKs, formatNumber } from '../utils/format';

interface AccountingViewProps {
  sales: Sale[];
  expenses: Expense[];
  onAddExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'ကုန်ပစ္စည်းဝယ်ယူမှု',
  'ဆိုင်ခန်းငှားခ',
  'မီးဖိုးနှင့် ရေဖိုး',
  'ဝန်ထမ်းလစာ',
  'သယ်ယူပို့ဆောင်ခ',
  'အထွေထွေ',
];

export const AccountingView: React.FC<AccountingViewProps> = ({
  sales,
  expenses,
  onAddExpense,
  onDeleteExpense,
}) => {
  const [period, setPeriod] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('အထွေထွေ');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');
  const [hoveredDay, setHoveredDay] = useState<string | null>(null);

  const periodCutoff = useMemo(() => {
    const now = new Date();
    if (period === 'today') {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      return start.getTime();
    }
    if (period === '7d') return now.getTime() - 7 * 24 * 60 * 60 * 1000;
    if (period === '30d') return now.getTime() - 30 * 24 * 60 * 60 * 1000;
    return 0;
  }, [period]);

  const filteredSales = useMemo(
    () =>
      sales.filter(
        (s) => s.status !== 'void' && new Date(s.createdAt).getTime() >= periodCutoff
      ),
    [sales, periodCutoff]
  );

  const filteredExpenses = useMemo(
    () =>
      expenses
        .filter((e) => new Date(e.date).getTime() >= periodCutoff)
        .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [expenses, periodCutoff]
  );

  // Financial P&L Calculations
  const pnl = useMemo(() => {
    let grossRevenue = 0;
    let totalTax = 0;
    let totalDiscounts = 0;
    let cogs = 0;
    let cashIn = 0;
    let kbzIn = 0;
    let waveIn = 0;
    let creditReceivable = 0;

    for (const s of filteredSales) {
      grossRevenue += s.totalAmount;
      totalTax += s.taxAmount;
      totalDiscounts += s.discountAmount;
      cogs += s.totalCost;
      creditReceivable += s.balanceDue;

      if (s.paymentMethod === 'cash') cashIn += s.totalAmount;
      else if (s.paymentMethod === 'kbzpay') kbzIn += s.totalAmount;
      else if (s.paymentMethod === 'wavepay') waveIn += s.totalAmount;
      else if (s.paymentMethod === 'credit') {
        const collected = s.totalAmount - s.balanceDue;
        cashIn += collected;
      }
    }

    const netSalesExclTax = grossRevenue - totalTax;
    const grossProfit = netSalesExclTax - cogs;
    const grossMargin = netSalesExclTax > 0 ? (grossProfit / netSalesExclTax) * 100 : 0;

    // Separate operating expenses vs stock restock purchases for transparent P&L
    const operatingExpenses = filteredExpenses
      .filter((e) => e.category !== 'ကုန်ပစ္စည်းဝယ်ယူမှု')
      .reduce((acc, e) => acc + e.amount, 0);
    const stockPurchaseOutflow = filteredExpenses
      .filter((e) => e.category === 'ကုန်ပစ္စည်းဝယ်ယူမှု')
      .reduce((acc, e) => acc + e.amount, 0);
    const totalExpenses = operatingExpenses + stockPurchaseOutflow;
    const netProfit = grossProfit - operatingExpenses;

    return {
      grossRevenue,
      netSalesExclTax,
      totalTax,
      totalDiscounts,
      cogs,
      grossProfit,
      grossMargin,
      operatingExpenses,
      stockPurchaseOutflow,
      totalExpenses,
      netProfit,
      cashIn,
      kbzIn,
      waveIn,
      creditReceivable,
    };
  }, [filteredSales, filteredExpenses]);

  // 7-Day Trend Data
  const dailyTrend = useMemo(() => {
    const days: { key: string; label: string; revenue: number; profit: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({
        key,
        label: formatDateShort(d.toISOString()),
        revenue: 0,
        profit: 0,
      });
    }

    for (const s of sales) {
      if (s.status === 'void') continue;
      const key = new Date(s.createdAt).toISOString().slice(0, 10);
      const bucket = days.find((d) => d.key === key);
      if (bucket) {
        bucket.revenue += s.totalAmount;
        bucket.profit += s.totalAmount - s.taxAmount - s.totalCost;
      }
    }
    const maxVal = Math.max(10000, ...days.map((d) => d.revenue));
    return { days, maxVal };
  }, [sales]);

  // Top Selling Products
  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      { name: string; unit: string; qty: number; revenue: number; profit: number }
    >();
    for (const s of filteredSales) {
      for (const item of s.items) {
        const cur = map.get(item.productId) || {
          name: item.name,
          unit: item.unit,
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        cur.qty += item.qty;
        cur.revenue += item.lineTotal;
        cur.profit += item.lineTotal - item.lineCost;
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [filteredSales]);

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(expAmount) || 0);
    if (!expTitle.trim() || amt <= 0) return;

    onAddExpense({
      id: `exp-${Date.now()}`,
      title: expTitle.trim(),
      category: expCategory,
      amount: amt,
      date: new Date().toISOString(),
      note: expNote.trim() || undefined,
    });
    setExpTitle('');
    setExpAmount('');
    setExpNote('');
    setExpenseModalOpen(false);
  };

  const handleExportAccountingCsv = () => {
    downloadCsv(
      `accounting_pnl_${period}.csv`,
      ['Metric / Entry', 'Category', 'Amount (Ks)'],
      [
        ['Gross Sales Revenue', 'Revenue', pnl.grossRevenue],
        ['Discounts Given', 'Revenue Adjustment', -pnl.totalDiscounts],
        ['Cost of Goods Sold (COGS)', 'Cost', pnl.cogs],
        ['Gross Profit', 'Profit', pnl.grossProfit],
        ['Operating Expenses', 'Expense', pnl.operatingExpenses],
        ['Stock Purchase Outflow', 'Cashflow', pnl.stockPurchaseOutflow],
        ['Net Profit (Gross Profit - Operating Expenses)', 'Net Profit', pnl.netProfit],
        ['Cash Collected', 'Payment Channel', pnl.cashIn],
        ['KBZPay Collected', 'Payment Channel', pnl.kbzIn],
        ['WavePay Collected', 'Payment Channel', pnl.waveIn],
        ['Outstanding Credit Receivable', 'Receivable', pnl.creditReceivable],
      ]
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Period Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">စာရင်းအင်းနှင့် အရှုံးအမြတ် တွက်ချက်မှု (P&L)</h1>
          <p className="text-xs text-slate-500">
            ရောင်းရငွေ၊ ကုန်အရင်းတန်ဖိုး၊ ဆိုင်ကုန်ကျစရိတ်နှင့် အသားတင်အမြတ်ငွေ စာရင်းချုပ်။
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-0.5 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'today', label: 'ယနေ့' },
                { id: '7d', label: '၇ ရက်' },
                { id: '30d', label: '၃၀ ရက်' },
                { id: 'all', label: 'အားလုံး' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  period === p.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportAccountingCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            P&L CSV
          </button>

          <button
            type="button"
            onClick={() => setExpenseModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            ကုန်ကျစရိတ်ထည့်မည်
          </button>
        </div>
      </div>

      {/* Primary Financial KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs text-slate-500">စုစုပေါင်း ရောင်းရငွေ (Revenue)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {formatKs(pnl.grossRevenue)}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            ပြေစာ {filteredSales.length} စောင် · လျှော့ဈေး {formatKs(pnl.totalDiscounts)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs text-slate-500">ကုန်အရင်းနှင့် အကြမ်းဖျင်းအမြတ်</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-teal-700">
            {formatKs(pnl.grossProfit)}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            အရင်း {formatKs(pnl.cogs)} · Margin {pnl.grossMargin.toFixed(1)}%
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs text-slate-500">ဆိုင်လည်ပတ်မှု ကုန်ကျစရိတ်</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-rose-700">
            {formatKs(pnl.operatingExpenses)}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            ကုန်ထပ်ဖြည့်ဝယ်ငွေ {formatKs(pnl.stockPurchaseOutflow)}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs text-slate-500">အသားတင်အမြတ် (Net Profit)</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums ${
              pnl.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
            }`}
          >
            {formatKs(pnl.netProfit)}
          </p>
          <p className="text-[11px] text-slate-500">
            အကြမ်းဖျင်းအမြတ် − ဆိုင်ကုန်ကျစရိတ်
          </p>
        </div>
      </div>

      {/* Middle Grid: 7-Day SVG Chart + Payment Channel Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">၇ ရက်တာ အရောင်းနှင့် အမြတ်နှိုင်းယှဉ်ချက်</h2>
              <p className="text-xs text-slate-500">နေ့စဉ် ရောင်းရငွေနှင့် ကုန်အရင်းနုတ်ပြီး အမြတ်ငွေ</p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-slate-800" />
                ရောင်းရငွေ
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-600" />
                အကြမ်းဖျင်းအမြတ်
              </span>
            </div>
          </div>

          {/* Custom SVG Chart */}
          <div className="w-full overflow-x-auto">
            <div className="min-w-[460px] h-56 flex items-end justify-between gap-3 pt-6 pb-2 px-2 border-b border-slate-200 relative">
              {dailyTrend.days.map((day) => {
                const revPct = Math.round((day.revenue / dailyTrend.maxVal) * 100);
                const profPct = Math.round((Math.max(0, day.profit) / dailyTrend.maxVal) * 100);
                const isHovered = hoveredDay === day.key;

                return (
                  <div
                    key={day.key}
                    onMouseEnter={() => setHoveredDay(day.key)}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="flex-1 flex flex-col items-center gap-2 h-full justify-end relative group"
                  >
                    {isHovered && (
                      <div className="absolute -top-2 z-10 bg-slate-900 text-white text-[10px] font-mono tabular-nums px-2 py-1 rounded whitespace-nowrap shadow-md pointer-events-none">
                        ရောင်း: {formatKs(day.revenue)} · မြတ်: {formatKs(day.profit)}
                      </div>
                    )}
                    <div className="w-full flex items-end justify-center gap-1.5 h-40">
                      <div
                        style={{ height: `${Math.max(day.revenue > 0 ? 6 : 2, revPct)}%` }}
                        className="w-4 sm:w-5 bg-slate-800 rounded-t transition-all duration-150 group-hover:bg-slate-900"
                      />
                      <div
                        style={{ height: `${Math.max(day.profit > 0 ? 6 : 2, profPct)}%` }}
                        className="w-4 sm:w-5 bg-teal-600 rounded-t transition-all duration-150 group-hover:bg-teal-500"
                      />
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Payment Channels */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">ငွေဝင်လမ်းကြောင်း ခွဲခြားချက်</h2>
            <p className="text-xs text-slate-500">ငွေသား၊ မိုဘိုင်းပေးနှင့် ရရန်ရှိအကြွေး</p>
          </div>

          <div className="space-y-3 text-xs">
            {[
              { label: 'ငွေသား (Cash)', amount: pnl.cashIn, color: 'bg-teal-700' },
              { label: 'KBZPay', amount: pnl.kbzIn, color: 'bg-sky-600' },
              { label: 'WavePay', amount: pnl.waveIn, color: 'bg-amber-500' },
              { label: 'ရရန်ရှိ အကြွေး (Receivable)', amount: pnl.creditReceivable, color: 'bg-rose-600' },
            ].map((row) => {
              const pct =
                pnl.grossRevenue > 0
                  ? Math.min(100, Math.round((row.amount / pnl.grossRevenue) * 100))
                  : 0;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-700 font-medium">{row.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900">
                      {formatKs(row.amount)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${row.color} rounded-full`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Grid: Top Products + Expense Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Products */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">အရောင်းရဆုံး ကုန်ပစ္စည်းများ</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">ပစ္စည်းအမည်</th>
                  <th className="py-2.5 px-3 text-right">ရောင်းရအရေအတွက်</th>
                  <th className="py-2.5 px-3 text-right">ရောင်းရငွေ</th>
                  <th className="py-2.5 px-4 text-right">အမြတ်</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {topProducts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      ဤကာလအတွင်း အရောင်းမှတ်တမ်း မရှိသေးပါ။
                    </td>
                  </tr>
                ) : (
                  topProducts.map((tp, idx) => (
                    <tr key={`${tp.name}-${idx}`} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-medium text-slate-900">{tp.name}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatNumber(tp.qty)} {tp.unit}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatKs(tp.revenue)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                        {formatKs(tp.profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Expenses Ledger */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              ကုန်ကျစရိတ်မှတ်တမ်း ({filteredExpenses.length})
            </h2>
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800"
            >
              + စရိတ်အသစ်ထည့်
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">အကြောင်းအရာ</th>
                  <th className="py-2.5 px-3">အမျိုးအစား</th>
                  <th className="py-2.5 px-3 text-right">ပမာဏ</th>
                  <th className="py-2.5 px-4 text-right">ဖျက်</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500">
                      ကုန်ကျစရိတ်မှတ်တမ်း မရှိသေးပါ။
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900">{exp.title}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {formatDateTime(exp.date)}
                          {exp.note ? ` · ${exp.note}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {exp.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                        {formatKs(exp.amount)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteExpense(exp.id)}
                          aria-label="ဖျက်မည်"
                          className="p-1.5 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* Add Expense Modal */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveExpense}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">ကုန်ကျစရိတ်အသစ် မှတ်တမ်းတင်မည်</h2>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  အကြောင်းအရာ *
                </label>
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="ဥပမာ - ဆိုင်ခန်းငှားခ / မီတာခ"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    စရိတ်အမျိုးအစား
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ပမာဏ (Ks) *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="10000"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">မှတ်ချက်</label>
                <input
                  type="text"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder="လိုအပ်ပါက မှတ်ချက်ရေးပါ"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                သိမ်းဆည်းမည်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
