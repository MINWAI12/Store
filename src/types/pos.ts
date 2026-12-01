export type NavTab =
  | 'pos'
  | 'inventory'
  | 'sales'
  | 'accounting'
  | 'users'
  | 'licenses'
  | 'settings';

export type UserRole = 'admin' | 'manager' | 'cashier';

export interface UserAccount {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuthStatus {
  needsSetup: boolean;
  hasEnvAdmin: boolean;
  maxUsers: number;
}

export type LicenseStatus = 'unused' | 'active' | 'expired' | 'revoked';

export interface LicenseRecord {
  id: string;
  licenseKey: string;
  customerName: string;
  shopName: string;
  phone: string;
  planMonths: number;
  monthlyPriceKs: number;
  totalPaidKs: number;
  maxUsers: number;
  status: LicenseStatus;
  createdAt: string;
  activatedAt?: string;
  expiresAt?: string;
  notes?: string;
}

export interface ShopLicenseState {
  licenseKey: string;
  planLabel: string;
  customerName: string;
  activatedAt: string;
  expiresAt: string;
  maxUsers: number;
  status: 'trial' | 'active' | 'expired' | 'revoked';
  daysRemaining: number;
  trial15Claimed?: boolean;
}

export interface VendorStatus {
  needsVendorSetup: boolean;
  hasEnvVendorKey: boolean;
}

export type Category =
  | 'ဆန်နှင့် စားသောက်ကုန်'
  | 'ဆီနှင့် ဟင်းခတ်'
  | 'အဖျော်ယမကာ'
  | 'မုန့်နှင့် စားစရာ'
  | 'အိမ်သုံးကုန်'
  | 'အထွေထွေ';

export type PaymentMethod = 'cash' | 'kbzpay' | 'wavepay' | 'credit';

export type ExpenseCategory =
  | 'ကုန်ပစ္စည်းဝယ်ယူမှု'
  | 'ဆိုင်ခန်းငှားခ'
  | 'မီးဖိုးနှင့် ရေဖိုး'
  | 'ဝန်ထမ်းလစာ'
  | 'သယ်ယူပို့ဆောင်ခ'
  | 'အထွေထွေ';

export interface Product {
  id: string;
  barcode: string;
  name: string;
  category: Category;
  unit: string;
  allowFractional: boolean;
  costPrice: number;
  retailPrice: number;
  wholesalePrice: number;
  wholesaleMinQty: number;
  stock: number;
  lowStockThreshold: number;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  barcode: string;
  name: string;
  unit: string;
  allowFractional: boolean;
  qty: number;
  costPrice: number;
  retailPrice: number;
  wholesalePrice: number;
  wholesaleMinQty: number;
  customUnitPrice?: number;
  isCustomItem?: boolean;
}

export interface SaleItem {
  productId: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  costPrice: number;
  isWholesaleApplied: boolean;
  lineTotal: number;
  lineCost: number;
}

export interface CreditPaymentRecord {
  id: string;
  amount: number;
  method: Exclude<PaymentMethod, 'credit'>;
  paidAt: string;
  note?: string;
}

export interface Sale {
  id: string;
  receiptNo: string;
  createdAt: string;
  items: SaleItem[];
  subtotal: number;
  discountType: 'fixed' | 'percent';
  discountValue: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  totalCost: number;
  paymentMethod: PaymentMethod;
  paidAmount: number;
  changeAmount: number;
  balanceDue: number;
  customerName?: string;
  customerPhone?: string;
  status: 'paid' | 'credit' | 'void';
  creditPayments?: CreditPaymentRecord[];
  note?: string;
}

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  date: string;
  note?: string;
}

export interface ShopSettings {
  shopName: string;
  phone: string;
  address: string;
  receiptFooter: string;
  defaultTaxRate: number;
  showProfitInPos: boolean;
}
