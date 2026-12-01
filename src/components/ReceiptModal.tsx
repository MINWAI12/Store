import React from 'react';
import { Printer, X } from 'lucide-react';
import { Sale, ShopSettings } from '../types/pos';
import { formatDateTime, formatKs, formatNumber } from '../utils/format';

interface ReceiptModalProps {
  sale: Sale | null;
  settings: ShopSettings;
  onClose: () => void;
}

const PAYMENT_LABELS: Record<Sale['paymentMethod'], string> = {
  cash: 'ငွေသား (Cash)',
  kbzpay: 'KBZPay',
  wavepay: 'WavePay',
  credit: 'အကြွေး (Credit)',
};

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, settings, onClose }) => {
  if (!sale) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-modal-title"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-lg w-full max-w-md max-h-[92vh] flex flex-col overflow-hidden">
        <div className="no-print flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h2 id="receipt-modal-title" className="text-sm font-semibold text-slate-900">
            အရောင်းပြေစာ — {sale.receiptNo}
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              ပရင့်ထုတ်မည်
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="ပိတ်မည်"
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-5 bg-slate-50 flex justify-center">
          <div
            id="printable-receipt"
            className="w-full max-w-[340px] bg-white border border-slate-200 rounded-lg p-5 text-slate-900 text-xs space-y-4"
          >
            {/* Header */}
            <div className="text-center space-y-1 border-b border-dashed border-slate-300 pb-3">
              <h3 className="text-base font-bold text-slate-900">{settings.shopName}</h3>
              {settings.address && <p className="text-slate-600">{settings.address}</p>}
              {settings.phone && (
                <p className="text-slate-600 font-mono tabular-nums">ဖုန်း: {settings.phone}</p>
              )}
            </div>

            {/* Meta */}
            <div className="space-y-1 text-[11px] text-slate-600 border-b border-dashed border-slate-300 pb-3">
              <div className="flex justify-between">
                <span>ပြေစာအမှတ်</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  {sale.receiptNo}
                </span>
              </div>
              <div className="flex justify-between">
                <span>ရက်စွဲနှင့် အချိန်</span>
                <span className="font-mono tabular-nums">{formatDateTime(sale.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>ငွေချေစနစ်</span>
                <span className="font-medium text-slate-900">
                  {PAYMENT_LABELS[sale.paymentMethod]}
                </span>
              </div>
              {sale.customerName && (
                <div className="flex justify-between">
                  <span>ဝယ်သူ</span>
                  <span className="font-medium text-slate-900">
                    {sale.customerName}
                    {sale.customerPhone ? ` (${sale.customerPhone})` : ''}
                  </span>
                </div>
              )}
            </div>

            {/* Items */}
            <div className="space-y-2 border-b border-dashed border-slate-300 pb-3">
              <div className="flex justify-between text-[11px] font-semibold text-slate-500">
                <span>အမည် / နှုန်း</span>
                <span>သင့်ငွေ</span>
              </div>
              {sale.items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 leading-snug">{item.name}</p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {formatNumber(item.qty)} {item.unit} × {formatKs(item.unitPrice)}
                      {item.isWholesaleApplied ? ' · လက်ကားဈေး' : ''}
                    </p>
                  </div>
                  <span className="font-mono font-medium text-slate-900 tabular-nums shrink-0">
                    {formatKs(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>

            {/* Totals */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>စုစုပေါင်း</span>
                <span className="font-mono tabular-nums">{formatKs(sale.subtotal)}</span>
              </div>
              {sale.discountAmount > 0 && (
                <div className="flex justify-between text-rose-700">
                  <span>
                    လျှော့ဈေး
                    {sale.discountType === 'percent' ? ` (${sale.discountValue}%)` : ''}
                  </span>
                  <span className="font-mono tabular-nums">-{formatKs(sale.discountAmount)}</span>
                </div>
              )}
              {sale.taxAmount > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>အခွန် ({sale.taxRate}%)</span>
                  <span className="font-mono tabular-nums">{formatKs(sale.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1.5 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>ကျသင့်ငွေစုစုပေါင်း</span>
                <span className="font-mono tabular-nums">{formatKs(sale.totalAmount)}</span>
              </div>

              <div className="flex justify-between text-slate-600 pt-1">
                <span>ပေးချေငွေ</span>
                <span className="font-mono tabular-nums">{formatKs(sale.paidAmount)}</span>
              </div>

              {sale.changeAmount > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>ပြန်အမ်းငွေ</span>
                  <span className="font-mono tabular-nums">{formatKs(sale.changeAmount)}</span>
                </div>
              )}

              {sale.balanceDue > 0 && (
                <div className="flex justify-between text-rose-700 font-semibold">
                  <span>အကြွေးကျန်ငွေ</span>
                  <span className="font-mono tabular-nums">{formatKs(sale.balanceDue)}</span>
                </div>
              )}
            </div>

            {sale.status === 'void' && (
              <div className="text-center py-1.5 border border-rose-300 bg-rose-50 text-rose-700 font-bold rounded">
                ပယ်ဖျက်ပြီးပြေစာ (VOIDED)
              </div>
            )}

            <div className="text-center pt-3 border-t border-dashed border-slate-300 text-[11px] text-slate-500">
              {settings.receiptFooter}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
