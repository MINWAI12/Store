import { useEffect, useMemo, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { POSView } from './components/POSView';
import { InventoryView } from './components/InventoryView';
import { SalesLedgerView } from './components/SalesLedgerView';
import { AccountingView } from './components/AccountingView';
import { UsersView } from './components/UsersView';
import { LicensesView } from './components/LicensesView';
import { SettingsView } from './components/SettingsView';
import { ReceiptModal } from './components/ReceiptModal';
import { LoginView } from './components/LoginView';
import {
  INITIAL_EXPENSES,
  INITIAL_PRODUCTS,
  INITIAL_SALES,
  INITIAL_SETTINGS,
} from './data/seedData';
import {
  AuthStatus,
  CreditPaymentRecord,
  Expense,
  NavTab,
  Product,
  Sale,
  ShopLicenseState,
  ShopSettings,
  UserAccount,
} from './types/pos';
import { apiRequest } from './utils/api';
import { formatKs, getStockStatus } from './utils/format';

const TAB_TITLES: Record<NavTab, string> = {
  pos: 'အရောင်းကောင်တာ (POS)',
  inventory: 'ကုန်ပစ္စည်းနှင့် ဈေးနှုန်းစီမံခန့်ခွဲမှု',
  sales: 'အရောင်းမှတ်တမ်းနှင့် အကြွေးစာရင်း',
  accounting: 'စာရင်းအင်းနှင့် အရှုံးအမြတ်',
  users: 'အသုံးပြုသူများနှင့် လုံခြုံရေး',
  licenses: 'Admin Key Generator Dashboard (TRIAL15DAY & Licenses)',
  settings: 'ဆက်တင်နှင့် GitHub / Cloudflare',
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('pos');
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [sales, setSales] = useState<Sale[]>(INITIAL_SALES);
  const [expenses, setExpenses] = useState<Expense[]>(INITIAL_EXPENSES);
  const [settings, setSettings] = useState<ShopSettings>(INITIAL_SETTINGS);
  const [shopLicense, setShopLicense] = useState<ShopLicenseState | null>(null);
  const [loadingState, setLoadingState] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<Sale | null>(null);

  const fetchAuthStatus = async () => {
    try {
      const status = await apiRequest<AuthStatus>('/api/auth/status');
      setAuthStatus(status);
    } catch {
      setAuthStatus({ needsSetup: false, hasEnvAdmin: false, maxUsers: 10 });
    }
  };

  useEffect(() => {
    fetchAuthStatus();
  }, []);

  const loadPosState = async (token: string) => {
    setLoadingState(true);
    try {
      const state = await apiRequest<{
        products: Product[];
        sales: Sale[];
        expenses: Expense[];
        settings: ShopSettings;
        license: ShopLicenseState;
      }>('/api/pos/state', { token });
      setProducts(state.products);
      setSales(state.sales);
      setExpenses(state.expenses);
      setSettings(state.settings);
      setShopLicense(state.license);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Server မှ ဒေတာဖတ်၍မရပါ။');
    } finally {
      setLoadingState(false);
    }
  };

  const handleAuthenticated = async (token: string, user: UserAccount) => {
    setAuthToken(token);
    setCurrentUser(user);
    setActiveTab('pos');
    setAuthError(null);
    await loadPosState(token);
  };

  const handleLogout = async () => {
    setAuthToken(null);
    setCurrentUser(null);
    setShopLicense(null);
    setActiveReceipt(null);
    await fetchAuthStatus();
  };

  const lowStockCount = useMemo(
    () => products.filter((p) => getStockStatus(p) !== 'ok').length,
    [products]
  );

  const creditCount = useMemo(
    () => sales.filter((s) => s.status === 'credit' && s.balanceDue > 0).length,
    [sales]
  );

  const todayStats = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayCutoff = startOfToday.getTime();

    let revenue = 0;
    let count = 0;
    for (const s of sales) {
      if (s.status !== 'void' && new Date(s.createdAt).getTime() >= todayCutoff) {
        revenue += s.totalAmount;
        count++;
      }
    }
    return { revenue, count };
  }, [sales]);

  const handleCompleteSale = async (newSale: Sale) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ sale: Sale; products: Product[] }>('/api/pos/sales', {
        method: 'POST',
        token: authToken,
        body: newSale,
      });
      setSales((prev) => [res.sale, ...prev]);
      setProducts(res.products);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'အရောင်းစာရင်း သိမ်း၍မရပါ။');
    }
  };

  const handleVoidSale = async (saleId: string) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ sale: Sale; products: Product[] }>(
        `/api/pos/sales/${saleId}/void`,
        { method: 'POST', token: authToken }
      );
      setSales((prev) => prev.map((s) => (s.id === saleId ? res.sale : s)));
      setProducts(res.products);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ပြေစာ ပယ်ဖျက်၍မရပါ။');
    }
  };

  const handleCollectCreditPayment = async (saleId: string, record: CreditPaymentRecord) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ sale: Sale }>(`/api/pos/sales/${saleId}/collect-credit`, {
        method: 'POST',
        token: authToken,
        body: record,
      });
      setSales((prev) => prev.map((s) => (s.id === saleId ? res.sale : s)));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'အကြွေးဆပ်ငွေ မှတ်တမ်းတင်၍မရပါ။');
    }
  };

  const handleAddProduct = async (product: Product) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ product: Product }>('/api/pos/products', {
        method: 'POST',
        token: authToken,
        body: product,
      });
      setProducts((prev) => [res.product, ...prev]);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ပစ္စည်းအသစ် ထည့်၍မရပါ။');
    }
  };

  const handleUpdateProduct = async (updated: Product) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ product: Product }>(`/api/pos/products/${updated.id}`, {
        method: 'PUT',
        token: authToken,
        body: updated,
      });
      setProducts((prev) => prev.map((p) => (p.id === updated.id ? res.product : p)));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ပစ္စည်းပြင်ဆင်၍မရပါ။');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!authToken) return;
    try {
      await apiRequest(`/api/pos/products/${id}`, { method: 'DELETE', token: authToken });
      setProducts((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ပစ္စည်းဖျက်၍မရပါ။');
    }
  };

  const handleRestockProduct = async (
    productId: string,
    addedQty: number,
    newCostPrice?: number,
    logExpense?: Expense
  ) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ product: Product; expenses: Expense[] }>(
        `/api/pos/products/${productId}/restock`,
        {
          method: 'POST',
          token: authToken,
          body: { addedQty, newCostPrice, logExpense },
        }
      );
      setProducts((prev) => prev.map((p) => (p.id === productId ? res.product : p)));
      setExpenses(res.expenses);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ကုန်ဖြည့်၍မရပါ။');
    }
  };

  const handleAddExpense = async (expense: Expense) => {
    if (!authToken) return;
    try {
      const res = await apiRequest<{ expense: Expense }>('/api/pos/expenses', {
        method: 'POST',
        token: authToken,
        body: expense,
      });
      setExpenses((prev) => [res.expense, ...prev]);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ကုန်ကျစရိတ် ထည့်၍မရပါ။');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!authToken) return;
    try {
      await apiRequest(`/api/pos/expenses/${id}`, { method: 'DELETE', token: authToken });
      setExpenses((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'ကုန်ကျစရိတ် ဖျက်၍မရပါ။');
    }
  };

  const handleSaveSettings = async (next: ShopSettings) => {
    if (!authToken) return;
    const res = await apiRequest<{ settings: ShopSettings }>('/api/pos/settings', {
      method: 'PUT',
      token: authToken,
      body: next,
    });
    setSettings(res.settings);
  };

  const handleImportBackup = async (data: {
    settings?: ShopSettings;
    products?: Product[];
    sales?: Sale[];
    expenses?: Expense[];
  }) => {
    if (!authToken) return;
    const res = await apiRequest<{
      products: Product[];
      sales: Sale[];
      expenses: Expense[];
      settings: ShopSettings;
    }>('/api/pos/import', {
      method: 'POST',
      token: authToken,
      body: data,
    });
    setProducts(res.products);
    setSales(res.sales);
    setExpenses(res.expenses);
    setSettings(res.settings);
  };

  const handleResetDemoData = async () => {
    if (!authToken) return;
    const res = await apiRequest<{
      products: Product[];
      sales: Sale[];
      expenses: Expense[];
      settings: ShopSettings;
    }>('/api/pos/reset', {
      method: 'POST',
      token: authToken,
    });
    setProducts(res.products);
    setSales(res.sales);
    setExpenses(res.expenses);
    setSettings(res.settings);
  };

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        စနစ်ကို ပြင်ဆင်နေပါသည်...
      </div>
    );
  }

  if (!authToken || !currentUser) {
    return <LoginView authStatus={authStatus} onAuthenticated={handleAuthenticated} />;
  }

  const isLicenseInactive =
    shopLicense?.status === 'expired' || shopLicense?.status === 'revoked';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        shopName={settings.shopName}
        lowStockCount={lowStockCount}
        creditCount={creditCount}
        currentUser={currentUser}
        shopLicense={shopLicense}
        onLogout={handleLogout}
      />

      <div className="flex-1 min-w-0 flex flex-col pb-16 lg:pb-0">
        {/* Top Workspace Header */}
        <header className="no-print h-16 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-bold text-sm text-teal-800 whitespace-nowrap shrink-0">
              {settings.shopName}
            </span>
            <span className="lg:hidden text-slate-300" aria-hidden="true">
              /
            </span>
            <span className="text-sm font-semibold text-slate-800 truncate">
              {TAB_TITLES[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
            <div className="hidden sm:flex items-center gap-2">
              <span>ယနေ့ရောင်းအား</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {formatKs(todayStats.revenue)}
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono tabular-nums text-slate-500">
                {todayStats.count} စောင်
              </span>
            </div>

            {currentUser.role === 'admin' && shopLicense && activeTab !== 'licenses' && (
              <button
                type="button"
                onClick={() => setActiveTab('licenses')}
                className={`hidden md:inline-flex items-center text-xs font-medium whitespace-nowrap ${
                  isLicenseInactive
                    ? 'text-rose-700 hover:text-rose-800'
                    : shopLicense.daysRemaining <= 5
                    ? 'text-amber-700 hover:text-amber-800'
                    : 'text-teal-700 hover:text-teal-800'
                }`}
              >
                {isLicenseInactive
                  ? 'လိုင်စင်သက်တမ်းတိုးရန်'
                  : `${shopLicense.planLabel} (${shopLicense.daysRemaining} ရက်)`}
              </button>
            )}

            {activeTab !== 'pos' && !isLicenseInactive && (
              <button
                type="button"
                onClick={() => setActiveTab('pos')}
                className="px-3.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
              >
                အရောင်းကောင်တာသို့
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700"
            >
              ထွက်မည်
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto space-y-4">
          {authError && (
            <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="font-semibold text-rose-700"
              >
                ပိတ်မည်
              </button>
            </div>
          )}

          {loadingState ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Server မှ စာရင်းများ ရယူနေပါသည်...
            </div>
          ) : isLicenseInactive && activeTab !== 'licenses' && activeTab !== 'settings' ? (
            <div className="bg-white border border-rose-200 rounded-xl p-8 max-w-xl mx-auto mt-8 text-center space-y-4">
              <h2 className="text-lg font-bold text-slate-900">
                {shopLicense?.status === 'revoked'
                  ? 'လိုင်စင်ကို ပိတ်သိမ်းထားပါသည်'
                  : 'လစဉ်လိုင်စင် သက်တမ်းကုန်ဆုံးသွားပါပြီ'}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                အရောင်းကောင်တာနှင့် စာရင်းအင်းလုပ်ငန်းများကို ဆက်လက်အသုံးပြုရန် လစဉ်လိုင်စင် Key
                အသစ်ဖြင့် သက်တမ်းတိုးပေးပါ။
              </p>
              {currentUser.role === 'admin' ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('licenses')}
                  className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
                >
                  လိုင်စင် Key ထည့်သွင်းရန် သွားမည်
                </button>
              ) : (
                <p className="text-xs font-medium text-rose-700">
                  Admin အကောင့်ဖြင့် ဝင်ရောက်၍ လိုင်စင် Key အသစ် ထည့်သွင်းပေးရန် အကြောင်းကြားပါ။
                </p>
              )}
            </div>
          ) : (
            <>
              {activeTab === 'pos' && (
                <POSView
                  products={products}
                  salesCount={sales.length}
                  settings={settings}
                  onCompleteSale={handleCompleteSale}
                  onOpenReceipt={(sale) => setActiveReceipt(sale)}
                />
              )}

              {activeTab === 'inventory' && currentUser.role !== 'cashier' && (
                <InventoryView
                  products={products}
                  onAddProduct={handleAddProduct}
                  onUpdateProduct={handleUpdateProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onRestockProduct={handleRestockProduct}
                />
              )}

              {activeTab === 'sales' && (
                <SalesLedgerView
                  sales={sales}
                  onOpenReceipt={(sale) => setActiveReceipt(sale)}
                  onCollectCreditPayment={handleCollectCreditPayment}
                  onVoidSale={handleVoidSale}
                />
              )}

              {activeTab === 'accounting' && currentUser.role !== 'cashier' && (
                <AccountingView
                  sales={sales}
                  expenses={expenses}
                  onAddExpense={handleAddExpense}
                  onDeleteExpense={handleDeleteExpense}
                />
              )}

              {activeTab === 'users' && (
                <UsersView token={authToken} currentUser={currentUser} />
              )}

              {activeTab === 'licenses' && currentUser.role === 'admin' && shopLicense && (
                <LicensesView
                  token={authToken}
                  shopLicense={shopLicense}
                  onLicenseUpdated={setShopLicense}
                />
              )}

              {activeTab === 'settings' && currentUser.role === 'admin' && (
                <SettingsView
                  settings={settings}
                  products={products}
                  sales={sales}
                  expenses={expenses}
                  onSaveSettings={handleSaveSettings}
                  onImportBackup={handleImportBackup}
                  onResetDemoData={handleResetDemoData}
                />
              )}
            </>
          )}
        </main>
      </div>

      <ReceiptModal
        sale={activeReceipt}
        settings={settings}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
}
