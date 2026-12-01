import React, { useMemo, useState } from 'react';
import {
  Search,
  Receipt,
  CheckCircle2,
  RotateCcw,
  Download,
  X,
} from 'lucide-react';
import { CreditPaymentRecord, PaymentMethod, Sale } from '../types/pos';
import { downloadCsv, formatDateTime, formatKs } from '../utils/format';

interface SalesLedgerViewProps {
  sales: Sale[];
  onOpenReceipt: (sale: Sale) => void;
  onCollectCreditPayment: (saleId: string, record: CreditPaymentRecord) => void;
  onVoidSale: (saleId: string) => void;
}

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'ငွေသား',
  kbzpay: 'KBZPay',
  wavepay: 'WavePay',
  credit: 'အကြွေး',
};

export const SalesLedgerView: React.FC<SalesLedgerViewProps> = ({
  sales,
  onOpenReceipt,
  onCollectCreditPayment,
  onVoidSale,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'credit' | 'void'>('all');

  // Collect credit modal
  const [creditTarget, setCreditTarget] = useState<Sale | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<Exclude<PaymentMethod, 'credit'>>('cash');
  const [collectNote, setCollectNote] = useState('');

  const summary = useMemo(() => {
    const activeSales = sales.filter((s) => s.status !== 'void');
    const totalRevenue = activeSales.reduce((acc, s) => acc + s.totalAmount, 0);
    const totalCollected = activeSales.reduce((acc, s) => acc + (s.totalAmount - s.balanceDue), 0);
    const totalOutstanding = activeSales.reduce((acc, s) => acc + s.balanceDue, 0);
    const creditCount = activeSales.filter((s) => s.status === 'credit' && s.balanceDue > 0).length;
    return {
      count: activeSales.length,
      totalRevenue,
      totalCollected,
      totalOutstanding,
      creditCount,
    };
  }, [sales]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales
      .filter((s) => {
        const matchStatus = statusFilter === 'all' || s.status === statusFilter;
        const matchQ =
          !q ||
          s.receiptNo.toLowerCase().includes(q) ||
          (s.customerName && s.customerName.toLowerCase().includes(q)) ||
          (s.customerPhone && s.customerPhone.toLowerCase().includes(q)) ||
          s.items.some((i) => i.name.toLowerCase().includes(q));
        return matchStatus && matchQ;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [sales, search, statusFilter]);

  const openCreditModal = (sale: Sale) => {
    setCreditTarget(sale);
    setCollectAmount(String(sale.balanceDue));
    setCollectMethod('cash');
    setCollectNote('');
  };

  const handleSubmitCreditPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!creditTarget) return;
    const amt = Math.min(creditTarget.balanceDue, Math.max(0, Number(collectAmount) || 0));
    if (amt <= 0) return;

    onCollectCreditPayment(creditTarget.id, {
      id: `cp-${Date.now()}`,
      amount: amt,
      method: collectMethod,
      paidAt: new Date().toISOString(),
      note: collectNote.trim() || undefined,
    });
    setCreditTarget(null);
  };

  const handleExportCsv = () => {
    downloadCsv(
      'sales_and_credit_ledger.csv',
      [
        'Receipt No',
        'Date Time',
        'Customer',
        'Phone',
        'Payment Method',
        'Subtotal',
        'Discount',
        'Tax',
        'Total Amount',
        'Paid',
        'Balance Due',
        'Status',
      ],
      filtered.map((s) => [
        s.receiptNo,
        formatDateTime(s.createdAt),
        s.customerName || '-',
        s.customerPhone || '-',
        METHOD_LABELS[s.paymentMethod],
        s.subtotal,
        s.discountAmount,
        s.taxAmount,
        s.totalAmount,
        s.totalAmount - s.balanceDue,
        s.balanceDue,
        s.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">အရောင်းမှတ်တမ်းနှင့် အကြွေးစာရင်း</h1>
          <p className="text-xs text-slate-500">
            ပြေစာမှတ်တမ်းများကို ပြန်လည်စစ်ဆေးခြင်း၊ ပရင့်ထုတ်ခြင်းနှင့် ဝယ်သူအကြွေးများကို လက်ခံသိမ်းဆည်းပါ။
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          CSV ထုတ်မည်
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">စုစုပေါင်း ပြေစာအရေအတွက်</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {summary.count} <span className="text-xs font-sans font-normal text-slate-500">စောင်</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">စုစုပေါင်း ရောင်းရငွေ</p>
          <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
            {formatKs(summary.totalRevenue)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">လက်ခံရရှိပြီးငွေ</p>
          <p className="text-xl font-bold font-mono tabular-nums text-emerald-700">
            {formatKs(summary.totalCollected)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
          <p className="text-xs text-slate-500">ရရန်ရှိ အကြွေးစုစုပေါင်း ({summary.creditCount})</p>
          <p className="text-xl font-bold font-mono tabular-nums text-rose-700">
            {formatKs(summary.totalOutstanding)}
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row gap-3 justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ပြေစာအမှတ်၊ ဝယ်သူအမည် သို့မဟုတ် ပစ္စည်းအမည်ဖြင့် ရှာပါ..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
            />
          </div>

          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg self-start">
            {(
              [
                { id: 'all', label: 'အားလုံး' },
                { id: 'paid', label: 'ငွေချေပြီး' },
                { id: 'credit', label: `အကြွေး (${summary.creditCount})` },
                { id: 'void', label: 'ပယ်ဖျက်ပြီး' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-2.5 px-4">ပြေစာအမှတ် / ရက်စွဲ</th>
                <th className="py-2.5 px-3">ဝယ်သူ / ပစ္စည်းများ</th>
                <th className="py-2.5 px-3">ငွေချေစနစ်</th>
                <th className="py-2.5 px-3 text-right">စုစုပေါင်း</th>
                <th className="py-2.5 px-3 text-right">ကျန်ငွေ (အကြွေး)</th>
                <th className="py-2.5 px-3">အခြေအနေ</th>
                <th className="py-2.5 px-4 text-right">လုပ်ဆောင်ချက်</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    ပြေစာမှတ်တမ်း မတွေ့ရှိပါ။
                  </td>
                </tr>
              ) : (
                filtered.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono font-semibold text-slate-900 tabular-nums">
                        {sale.receiptNo}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                        {formatDateTime(sale.createdAt)}
                      </p>
                    </td>
                    <td className="py-3 px-3 min-w-[200px]">
                      <p className="font-medium text-slate-900">
                        {sale.customerName || 'လက်လီဝယ်သူ'}
                        {sale.customerPhone && (
                          <span className="text-slate-500 font-mono font-normal">
                            {' '}
                            · {sale.customerPhone}
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate max-w-[260px]">
                        {sale.items.map((i) => `${i.name} (×${i.qty})`).join(', ')}
                      </p>
                    </td>
                    <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                      {METHOD_LABELS[sale.paymentMethod]}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatKs(sale.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                      {sale.balanceDue > 0 && sale.status !== 'void' ? (
                        <span className="font-semibold text-rose-700">
                          {formatKs(sale.balanceDue)}
                        </span>
                      ) : (
                        <span className="text-slate-400">0 Ks</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          sale.status === 'paid'
                            ? 'text-emerald-700'
                            : sale.status === 'credit'
                            ? 'text-amber-700'
                            : 'text-slate-400 line-through'
                        }`}
                      >
                        {sale.status === 'paid'
                          ? 'ငွေချေပြီး'
                          : sale.status === 'credit'
                          ? 'အကြွေးကျန်'
                          : 'ပယ်ဖျက်ပြီး'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {sale.status === 'credit' && sale.balanceDue > 0 && (
                          <button
                            type="button"
                            onClick={() => openCreditModal(sale)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-teal-600 text-[11px] font-semibold text-teal-700 hover:bg-teal-50"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            အကြွေးဆပ်မည်
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(sale)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Receipt className="w-3 h-3" />
                          ပြေစာ
                        </button>
                        {sale.status !== 'void' && (
                          <button
                            type="button"
                            onClick={() => onVoidSale(sale.id)}
                            title="ပြေစာပယ်ဖျက်ပြီး ကုန်လက်ကျန်ပြန်ပေါင်းမည်"
                            className="p-1.5 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collect Credit Payment Modal */}
      {creditTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitCreditPayment}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">အကြွေးဆပ်ငွေ လက်ခံမည်</h2>
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">ဝယ်သူ</span>
                <span className="font-semibold text-slate-900">
                  {creditTarget.customerName || 'လက်လီဝယ်သူ'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">ပြေစာအမှတ်</span>
                <span className="font-mono">{creditTarget.receiptNo}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">လက်ရှိကျန်ငွေ</span>
                <span className="font-mono font-bold text-rose-700 tabular-nums">
                  {formatKs(creditTarget.balanceDue)}
                </span>
              </div>
            </div>

            {creditTarget.creditPayments && creditTarget.creditPayments.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-semibold text-slate-500">ယခင်ပေးချေမှုမှတ်တမ်း</p>
                <div className="max-h-24 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg px-2.5 text-[11px]">
                  {creditTarget.creditPayments.map((cp) => (
                    <div key={cp.id} className="py-1.5 flex justify-between">
                      <span className="text-slate-500 font-mono">{formatDateTime(cp.paidAt)}</span>
                      <span className="font-mono font-semibold text-emerald-700">
                        {formatKs(cp.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ယခုပေးချေငွေ (Ks) *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  max={creditTarget.balanceDue}
                  value={collectAmount}
                  onChange={(e) => setCollectAmount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လက်ခံသည့်စနစ်
                </label>
                <select
                  value={collectMethod}
                  onChange={(e) =>
                    setCollectMethod(e.target.value as Exclude<PaymentMethod, 'credit'>)
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="cash">ငွေသား</option>
                  <option value="kbzpay">KBZPay</option>
                  <option value="wavepay">WavePay</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">မှတ်ချက်</label>
              <input
                type="text"
                value={collectNote}
                onChange={(e) => setCollectNote(e.target.value)}
                placeholder="ဥပမာ - တစ်ဝက်ချေငွေ"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreditTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                ငွေလက်ခံသိမ်းမည်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
