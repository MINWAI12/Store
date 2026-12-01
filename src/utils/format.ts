import { CartItem, Product } from '../types/pos';

export function formatKs(amount: number): string {
  const rounded = Math.round(amount);
  return `${rounded.toLocaleString('en-US')} Ks`;
}

export function formatNumber(value: number): string {
  if (Number.isInteger(value)) {
    return value.toLocaleString('en-US');
  }
  return Number(value.toFixed(2)).toLocaleString('en-US');
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatDateShort(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
}

export function generateReceiptNo(existingCount: number): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const seq = String(existingCount + 1).padStart(4, '0');
  return `INV-${y}${m}${d}-${seq}`;
}

export interface CalculatedLinePricing {
  unitPrice: number;
  isWholesaleApplied: boolean;
  isCustomPriceApplied: boolean;
  lineTotal: number;
  lineCost: number;
  lineProfit: number;
  wholesaleSavings: number;
}

export function calculateLinePricing(item: CartItem): CalculatedLinePricing {
  const hasWholesaleTier =
    item.wholesalePrice > 0 &&
    item.wholesalePrice < item.retailPrice &&
    item.wholesaleMinQty > 0 &&
    item.qty >= item.wholesaleMinQty;

  let unitPrice = item.retailPrice;
  let isWholesaleApplied = false;
  let isCustomPriceApplied = false;

  if (item.customUnitPrice !== undefined && item.customUnitPrice >= 0) {
    unitPrice = item.customUnitPrice;
    isCustomPriceApplied = true;
  } else if (hasWholesaleTier) {
    unitPrice = item.wholesalePrice;
    isWholesaleApplied = true;
  }

  const lineTotal = Math.round(unitPrice * item.qty);
  const lineCost = Math.round(item.costPrice * item.qty);
  const lineProfit = lineTotal - lineCost;
  const wholesaleSavings = isWholesaleApplied
    ? Math.round((item.retailPrice - item.wholesalePrice) * item.qty)
    : 0;

  return {
    unitPrice,
    isWholesaleApplied,
    isCustomPriceApplied,
    lineTotal,
    lineCost,
    lineProfit,
    wholesaleSavings,
  };
}

export function calculateMarginPercent(cost: number, price: number): number {
  if (price <= 0) return 0;
  return ((price - cost) / price) * 100;
}

export function getStockStatus(product: Product): 'out' | 'low' | 'ok' {
  if (product.stock <= 0) return 'out';
  if (product.stock <= product.lowStockThreshold) return 'low';
  return 'ok';
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (cell: string | number) => {
    const str = String(cell ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
