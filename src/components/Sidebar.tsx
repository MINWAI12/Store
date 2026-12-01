import React from 'react';
import {
  ShoppingCart,
  Package,
  ReceiptText,
  BarChart3,
  Users,
  KeyRound,
  Settings,
  Store,
  LogOut,
} from 'lucide-react';
import { NavTab, ShopLicenseState, UserAccount, UserRole } from '../types/pos';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  shopName: string;
  lowStockCount: number;
  creditCount: number;
  currentUser: UserAccount;
  shopLicense: ShopLicenseState | null;
  onLogout: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}[] = [
  {
    id: 'pos',
    label: 'အရောင်းကောင်တာ',
    mobileLabel: 'အရောင်း',
    icon: ShoppingCart,
    roles: ['admin', 'manager', 'cashier'],
  },
  {
    id: 'inventory',
    label: 'ကုန်ပစ္စည်းစာရင်း',
    mobileLabel: 'ကုန်ပစ္စည်း',
    icon: Package,
    roles: ['admin', 'manager'],
  },
  {
    id: 'sales',
    label: 'အရောင်းနှင့် အကြွေး',
    mobileLabel: 'မှတ်တမ်း',
    icon: ReceiptText,
    roles: ['admin', 'manager', 'cashier'],
  },
  {
    id: 'accounting',
    label: 'စာရင်းအင်းနှင့် အမြတ်',
    mobileLabel: 'စာရင်းအင်း',
    icon: BarChart3,
    roles: ['admin', 'manager'],
  },
  {
    id: 'users',
    label: 'အသုံးပြုသူ (၁၀ ဦး)',
    mobileLabel: 'Users',
    icon: Users,
    roles: ['admin', 'manager', 'cashier'],
  },
  {
    id: 'licenses',
    label: 'Admin Key Dashboard',
    mobileLabel: 'Key Gen',
    icon: KeyRound,
    roles: ['admin'],
  },
  {
    id: 'settings',
    label: 'ဆက်တင်နှင့် Cloud',
    mobileLabel: 'ဆက်တင်',
    icon: Settings,
    roles: ['admin'],
  },
];

const ROLE_LABEL: Record<UserRole, string> = {
  admin: 'Admin',
  manager: 'Manager',
  cashier: 'Cashier',
};

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  shopName,
  lowStockCount,
  creditCount,
  currentUser,
  shopLicense,
  onLogout,
}) => {
  const allowedItems = NAV_ITEMS.filter((item) => item.roles.includes(currentUser.role));

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-60 lg:flex-col lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-slate-200">
          <div className="w-8 h-8 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" />
          </div>
          <span className="font-bold text-slate-900 text-sm truncate whitespace-nowrap">
            {shopName}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="ပင်မမီနူး">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const badgeValue =
              item.id === 'inventory' && lowStockCount > 0
                ? lowStockCount
                : item.id === 'sales' && creditCount > 0
                ? creditCount
                : null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate whitespace-nowrap">
                    {item.id === 'users' && currentUser.role !== 'admin'
                      ? 'ကိုယ်ပိုင်စကားဝှက်'
                      : item.label}
                  </span>
                </span>
                {badgeValue !== null && (
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      item.id === 'inventory' ? 'text-amber-700' : 'text-rose-700'
                    }`}
                  >
                    {badgeValue}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          {shopLicense && (
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              <span className="font-sans text-slate-600">လိုင်စင်: </span>
              <span
                className={
                  shopLicense.status === 'expired' || shopLicense.status === 'revoked'
                    ? 'text-rose-700 font-semibold'
                    : shopLicense.daysRemaining <= 5
                    ? 'text-amber-700 font-semibold'
                    : 'text-teal-700 font-semibold'
                }
              >
                {shopLicense.status === 'expired'
                  ? 'သက်တမ်းကုန်'
                  : shopLicense.status === 'revoked'
                  ? 'ပိတ်ထား'
                  : `${shopLicense.daysRemaining} ရက်ကျန်`}
              </span>
            </div>
          )}

          <div className="text-xs">
            <p className="font-semibold text-slate-900 truncate">{currentUser.displayName}</p>
            <p className="text-slate-500 font-mono">
              @{currentUser.username} · {ROLE_LABEL[currentUser.role]}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-rose-700 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            အကောင့်မှထွက်မည်
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation */}
      <div className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 flex items-center justify-around px-1 py-1.5 overflow-x-auto">
        {allowedItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1.5 rounded-md min-w-[52px] transition-colors ${
                isActive ? 'text-teal-700 bg-teal-50/70' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-[11px] font-medium whitespace-nowrap truncate max-w-[60px]">
                {item.mobileLabel}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
};
