import React, { useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Copy,
  Check,
  Plus,
  RefreshCw,
  Ban,
  RotateCcw,
  Trash2,
  Lock,
  Unlock,
  Download,
  X,
} from 'lucide-react';
import { LicenseRecord, ShopLicenseState, VendorStatus } from '../types/pos';
import { apiRequest } from '../utils/api';
import { downloadCsv, formatDateShort, formatDateTime, formatKs } from '../utils/format';

interface LicensesViewProps {
  token: string;
  shopLicense: ShopLicenseState;
  onLicenseUpdated: (next: ShopLicenseState) => void;
}

const LICENSE_STATUS_LABEL: Record<LicenseRecord['status'], string> = {
  unused: 'အသုံးမပြုရသေး',
  active: 'အသုံးပြုနေဆဲ',
  expired: 'သက်တမ်းကုန်',
  revoked: 'ပိတ်သိမ်းထား',
};

export const LicensesView: React.FC<LicensesViewProps> = ({
  token,
  shopLicense,
  onLicenseUpdated,
}) => {
  // Activation form
  const [activationKey, setActivationKey] = useState('');
  const [activating, setActivating] = useState(false);
  const [activateError, setActivateError] = useState<string | null>(null);
  const [activateSuccess, setActivateSuccess] = useState<string | null>(null);

  // Vendor Portal state (token kept strictly in React memory)
  const [vendorStatus, setVendorStatus] = useState<VendorStatus | null>(null);
  const [vendorToken, setVendorToken] = useState<string | null>(null);
  const [vendorPasscode, setVendorPasscode] = useState('');
  const [vendorAuthError, setVendorAuthError] = useState<string | null>(null);
  const [vendorAuthLoading, setVendorAuthLoading] = useState(false);

  // Vendor Licenses state
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [loadingLicenses, setLoadingLicenses] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LicenseRecord['status']>('all');

  // Create License Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [custName, setCustName] = useState('');
  const [custShop, setCustShop] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [planMonths, setPlanMonths] = useState<number>(1);
  const [monthlyPrice, setMonthlyPrice] = useState<string>('15000');
  const [maxUsers, setMaxUsers] = useState<string>('10');
  const [notes, setNotes] = useState('');

  // Renew License Modal
  const [renewTarget, setRenewTarget] = useState<LicenseRecord | null>(null);
  const [renewMonths, setRenewMonths] = useState<number>(1);
  const [renewFee, setRenewFee] = useState<string>('');

  useEffect(() => {
    apiRequest<VendorStatus>('/api/vendor/status', { token })
      .then(setVendorStatus)
      .catch(() => setVendorStatus({ needsVendorSetup: false, hasEnvVendorKey: false }));
  }, [token]);

  const loadVendorLicenses = async (vToken: string) => {
    setLoadingLicenses(true);
    try {
      const res = await apiRequest<{ licenses: LicenseRecord[] }>('/api/vendor/licenses', {
        token,
        headers: { 'X-Vendor-Token': vToken },
      });
      setLicenses(res.licenses);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'လိုင်စင်စာရင်း ဖတ်၍မရပါ။');
      setVendorToken(null);
    } finally {
      setLoadingLicenses(false);
    }
  };

  const handleActivateShopLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivateError(null);
    setActivateSuccess(null);
    setActivating(true);
    try {
      const res = await apiRequest<{ license: ShopLicenseState }>('/api/license/activate', {
        method: 'POST',
        token,
        body: { licenseKey: activationKey },
      });
      onLicenseUpdated(res.license);
      setActivationKey('');
      setActivateSuccess(
        `လိုင်စင် Key အောင်မြင်စွာ ထည့်သွင်းပြီးပါပြီ။ သက်တမ်းကုန်ဆုံးမည့်ရက် - ${formatDateShort(
          res.license.expiresAt
        )}`
      );
      if (vendorToken) {
        await loadVendorLicenses(vendorToken);
      }
    } catch (err) {
      setActivateError(err instanceof Error ? err.message : 'လိုင်စင် Key အတည်ပြု၍မရပါ။');
    } finally {
      setActivating(false);
    }
  };

  const handleVendorAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setVendorAuthError(null);
    setVendorAuthLoading(true);
    try {
      const endpoint = vendorStatus?.needsVendorSetup ? '/api/vendor/setup' : '/api/vendor/login';
      const res = await apiRequest<{ vendorToken: string }>(endpoint, {
        method: 'POST',
        token,
        body: { passcode: vendorPasscode },
      });
      setVendorToken(res.vendorToken);
      setVendorPasscode('');
      setVendorStatus((prev) => (prev ? { ...prev, needsVendorSetup: false } : prev));
      await loadVendorLicenses(res.vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'ဝင်ရောက်၍မရပါ။');
    } finally {
      setVendorAuthLoading(false);
    }
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorToken) return;
    try {
      await apiRequest<{ license: LicenseRecord }>('/api/vendor/licenses', {
        method: 'POST',
        token,
        headers: { 'X-Vendor-Token': vendorToken },
        body: {
          customerName: custName,
          shopName: custShop,
          phone: custPhone,
          planMonths,
          monthlyPriceKs: Number(monthlyPrice) || 0,
          maxUsers: Number(maxUsers) || 10,
          notes,
        },
      });
      setCreateOpen(false);
      setCustName('');
      setCustShop('');
      setCustPhone('');
      setPlanMonths(1);
      setNotes('');
      await loadVendorLicenses(vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'လိုင်စင် Key ထုတ်၍မရပါ။');
    }
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorToken || !renewTarget) return;
    try {
      const res = await apiRequest<{ license: LicenseRecord; shopLicense: ShopLicenseState }>(
        `/api/vendor/licenses/${renewTarget.id}/renew`,
        {
          method: 'POST',
          token,
          headers: { 'X-Vendor-Token': vendorToken },
          body: {
            addMonths: renewMonths,
            feeKs: renewFee.trim() === '' ? undefined : Number(renewFee) || 0,
          },
        }
      );
      onLicenseUpdated(res.shopLicense);
      setRenewTarget(null);
      await loadVendorLicenses(vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'သက်တမ်းတိုး၍မရပါ။');
    }
  };

  const handleToggleRevoke = async (lic: LicenseRecord) => {
    if (!vendorToken) return;
    const action = lic.status === 'revoked' ? 'restore' : 'revoke';
    try {
      const res = await apiRequest<{ license: LicenseRecord; shopLicense: ShopLicenseState }>(
        `/api/vendor/licenses/${lic.id}`,
        {
          method: 'PATCH',
          token,
          headers: { 'X-Vendor-Token': vendorToken },
          body: { action },
        }
      );
      onLicenseUpdated(res.shopLicense);
      await loadVendorLicenses(vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'ပြင်ဆင်၍မရပါ။');
    }
  };

  const handleDeleteLicense = async (lic: LicenseRecord) => {
    if (!vendorToken) return;
    try {
      await apiRequest(`/api/vendor/licenses/${lic.id}`, {
        method: 'DELETE',
        token,
        headers: { 'X-Vendor-Token': vendorToken },
      });
      await loadVendorLicenses(vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'ဖျက်၍မရပါ။');
    }
  };

  const handleCopyKey = (id: string, key: string) => {
    navigator.clipboard?.writeText(key);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const vendorStats = useMemo(() => {
    let activeCount = 0;
    let unusedCount = 0;
    let totalRevenue = 0;
    for (const l of licenses) {
      if (l.status === 'active') activeCount++;
      if (l.status === 'unused') unusedCount++;
      totalRevenue += l.totalPaidKs;
    }
    return { total: licenses.length, activeCount, unusedCount, totalRevenue };
  }, [licenses]);

  const filteredLicenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((l) => {
      const matchSt = statusFilter === 'all' || l.status === statusFilter;
      const matchQ =
        !q ||
        l.licenseKey.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.shopName.toLowerCase().includes(q) ||
        l.phone.toLowerCase().includes(q);
      return matchSt && matchQ;
    });
  }, [licenses, search, statusFilter]);

  const handleExportLicensesCsv = () => {
    downloadCsv(
      'pos_licenses_ledger.csv',
      [
        'License Key',
        'Customer Name',
        'Shop Name',
        'Phone',
        'Plan Months',
        'Monthly Fee (Ks)',
        'Total Paid (Ks)',
        'Max Users',
        'Status',
        'Expires At',
      ],
      filteredLicenses.map((l) => [
        l.licenseKey,
        l.customerName,
        l.shopName,
        l.phone || '-',
        l.planMonths,
        l.monthlyPriceKs,
        l.totalPaidKs,
        l.maxUsers,
        l.status,
        l.expiresAt ? formatDateTime(l.expiresAt) : '-',
      ])
    );
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900">
          လစဉ်လိုင်စင် Key စနစ်နှင့် Customer အရောင်းစီမံခန့်ခွဲမှု
        </h1>
        <p className="text-xs text-slate-500">
          ဤစက်၏ လက်ရှိလိုင်စင်သက်တမ်းတိုးခြင်းနှင့် Customer များထံ လစဉ်လိုင်စင် Key များ ထုတ်ပေးရောင်းချခြင်းကို စီမံပါ။
        </p>
      </div>

      {/* Section 1: Current Shop License Status & Key Activation */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">လက်ရှိဆိုင် လိုင်စင်အခြေအနေ</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-base font-bold text-slate-900">{shopLicense.planLabel}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono text-xs text-slate-700">{shopLicense.licenseKey}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span
                className={`text-xs font-semibold ${
                  shopLicense.status === 'expired' || shopLicense.status === 'revoked'
                    ? 'text-rose-700'
                    : shopLicense.daysRemaining <= 5
                    ? 'text-amber-700'
                    : 'text-emerald-700'
                }`}
              >
                {shopLicense.status === 'revoked'
                  ? 'ပိတ်သိမ်းထားသည်'
                  : shopLicense.status === 'expired'
                  ? 'သက်တမ်းကုန်ဆုံးပြီ'
                  : `ကျန်ရှိရက် ${shopLicense.daysRemaining} ရက် (${formatDateShort(
                      shopLicense.expiresAt
                    )} ထိ)`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-mono tabular-nums">
              အများဆုံး User {shopLicense.maxUsers} ဦး · စတင်ရက် {formatDateShort(shopLicense.activatedAt)}
            </p>
          </div>
        </div>

        <form onSubmit={handleActivateShopLicense} className="space-y-2.5">
          <label className="block text-xs font-medium text-slate-700">
            လိုင်စင် Key အသစ် ထည့်သွင်း / လစဉ်သက်တမ်းတိုးရန် (လက်ကျန်ရက်ပေါ် ထပ်ပေါင်းတွက်ပေးပါမည်)
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 max-w-md">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                required
                value={activationKey}
                onChange={(e) => setActivationKey(e.target.value.toUpperCase())}
                placeholder="TZPOS-XXXX-XXXX-XXXX"
                className="w-full pl-9 pr-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <button
              type="submit"
              disabled={activating}
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:bg-slate-300 whitespace-nowrap"
            >
              {activating ? 'စစ်ဆေးနေပါသည်...' : 'လိုင်စင် Key အသုံးပြုမည်'}
            </button>
          </div>

          {activateError && <p className="text-xs text-rose-700">{activateError}</p>}
          {activateSuccess && <p className="text-xs text-emerald-700 font-medium">{activateSuccess}</p>}
        </form>
      </div>

      {/* Section 2: Vendor SaaS License Generator & Customer Subscriptions */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {vendorToken ? (
              <Unlock className="w-4 h-4 text-teal-700" />
            ) : (
              <Lock className="w-4 h-4 text-slate-500" />
            )}
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Vendor လိုင်စင်ရောင်းချမှု စီမံခန့်ခွဲရေး (Key Generator)
              </h2>
              <p className="text-xs text-slate-500">
                Customer များထံ ၁ လ / ၃ လ / ၆ လ / ၁၂ လ လိုင်စင် Key များ ထုတ်ပေးခြင်းနှင့် သက်တမ်းတိုးခြင်း
              </p>
            </div>
          </div>

          {vendorToken && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportLicensesCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                လိုင်စင် Key အသစ်ထုတ်မည်
              </button>
              <button
                type="button"
                onClick={() => setVendorToken(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs text-slate-600 hover:bg-slate-50 whitespace-nowrap"
              >
                Lock ပိတ်မည်
              </button>
            </div>
          )}
        </div>

        {!vendorToken ? (
          <form onSubmit={handleVendorAuth} className="p-6 max-w-md space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                {vendorStatus?.needsVendorSetup
                  ? 'Vendor Master စကားဝှက် စတင်သတ်မှတ်ပါ'
                  : 'Vendor Master စကားဝှက်ဖြင့် ဖွင့်လှစ်ပါ'}
              </h3>
              <p className="text-xs text-slate-500">
                {vendorStatus?.needsVendorSetup
                  ? 'Customer များ ကိုယ်တိုင် Key ထုတ်မရစေရန် ဆော့ဖ်ဝဲရောင်းချသူ (Vendor) သီးသန့် စကားဝှက်တစ်ခု သတ်မှတ်ပါ။'
                  : 'လိုင်စင် Key များ ထုတ်ပေးရန်နှင့် Customer စာရင်းကြည့်ရှုရန် Vendor Passcode ထည့်သွင်းပါ။'}
              </p>
            </div>

            {vendorAuthError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {vendorAuthError}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="password"
                required
                minLength={6}
                value={vendorPasscode}
                onChange={(e) => setVendorPasscode(e.target.value)}
                placeholder={
                  vendorStatus?.needsVendorSetup
                    ? 'Vendor စကားဝှက်အသစ် (၆ လုံးအထက်)'
                    : 'Vendor Passcode'
                }
                className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="submit"
                disabled={vendorAuthLoading}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
              >
                {vendorAuthLoading
                  ? 'စစ်နေသည်...'
                  : vendorStatus?.needsVendorSetup
                  ? 'သတ်မှတ်ပြီး ဖွင့်မည်'
                  : 'ဖွင့်မည်'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 p-5">
            {vendorAuthError && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {vendorAuthError}
              </div>
            )}

            {/* Vendor KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-[11px] text-slate-500">ထုတ်ပေးထားသော လိုင်စင်စုစုပေါင်း</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {vendorStats.total}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-[11px] text-slate-500">လက်ရှိအသုံးပြုနေဆဲ (Active)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                  {vendorStats.activeCount}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-[11px] text-slate-500">အသုံးမပြုရသေးသော Key (Unused)</p>
                <p className="text-lg font-bold font-mono tabular-nums text-teal-700">
                  {vendorStats.unusedCount}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                <p className="text-[11px] text-slate-500">လိုင်စင်ရောင်းရငွေ စုစုပေါင်း</p>
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                  {formatKs(vendorStats.totalRevenue)}
                </p>
              </div>
            </div>

            {/* Filter bar */}
            <div className="flex flex-col sm:flex-row gap-3 justify-between">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Key, Customer အမည် သို့မဟုတ် ဆိုင်အမည်ဖြင့် ရှာပါ..."
                className="flex-1 max-w-md px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
              />
              <div className="flex items-center p-0.5 bg-slate-100 rounded-lg self-start">
                {(
                  [
                    { id: 'all', label: 'အားလုံး' },
                    { id: 'unused', label: 'အသစ်' },
                    { id: 'active', label: 'Active' },
                    { id: 'expired', label: 'သက်တမ်းကုန်' },
                    { id: 'revoked', label: 'ပိတ်ထား' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      statusFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Licenses Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-3">License Key</th>
                    <th className="py-2.5 px-3">Customer / ဆိုင်အမည်</th>
                    <th className="py-2.5 px-3">ကာလ / နှုန်းထား</th>
                    <th className="py-2.5 px-3 text-right">ပေးသွင်းငွေ</th>
                    <th className="py-2.5 px-3">အခြေအနေ / ကုန်ဆုံးရက်</th>
                    <th className="py-2.5 px-3 text-right">စီမံရန်</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingLicenses ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        ဖတ်နေပါသည်...
                      </td>
                    </tr>
                  ) : filteredLicenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        ထုတ်ပေးထားသော လိုင်စင် Key မရှိသေးပါ။ "လိုင်စင် Key အသစ်ထုတ်မည်" ကိုနှိပ်ပါ။
                      </td>
                    </tr>
                  ) : (
                    filteredLicenses.map((lic) => (
                      <tr key={lic.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-slate-900">
                              {lic.licenseKey}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyKey(lic.id, lic.licenseKey)}
                              title="Key ကူးယူမည်"
                              className="p-1 rounded text-slate-400 hover:text-teal-700 hover:bg-teal-50"
                            >
                              {copiedId === lic.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <p className="font-semibold text-slate-900">{lic.shopName}</p>
                          <p className="text-[11px] text-slate-500">
                            {lic.customerName}
                            {lic.phone ? ` · ${lic.phone}` : ''}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono tabular-nums text-slate-700">
                          {lic.planMonths} လ · {formatKs(lic.monthlyPriceKs)}/လ
                          <span className="block text-[10px] font-sans text-slate-400">
                            အများဆုံး User {lic.maxUsers} ဦး
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          {formatKs(lic.totalPaidKs)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              lic.status === 'active'
                                ? 'text-emerald-700'
                                : lic.status === 'unused'
                                ? 'text-teal-700'
                                : lic.status === 'expired'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {LICENSE_STATUS_LABEL[lic.status]}
                          </span>
                          <span className="block text-[10px] font-mono text-slate-400">
                            {lic.expiresAt
                              ? `ကုန်ဆုံး: ${formatDateShort(lic.expiresAt)}`
                              : 'စတင်သုံးမှ ရက်စွဲစမည်'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setRenewTarget(lic);
                                setRenewMonths(1);
                                setRenewFee(String(lic.monthlyPriceKs));
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-teal-600 text-[11px] font-medium text-teal-700 hover:bg-teal-50"
                            >
                              <RefreshCw className="w-3 h-3" />
                              သက်တမ်းတိုး
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleRevoke(lic)}
                              title={lic.status === 'revoked' ? 'ပြန်ဖွင့်မည်' : 'ပိတ်သိမ်းမည်'}
                              className="p-1.5 rounded text-slate-500 hover:text-amber-700 hover:bg-amber-50"
                            >
                              {lic.status === 'revoked' ? (
                                <RotateCcw className="w-3.5 h-3.5" />
                              ) : (
                                <Ban className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteLicense(lic)}
                              title="ဖျက်မည်"
                              className="p-1.5 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
        )}
      </div>

      {/* Create New Monthly License Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreateLicense}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                Customer အတွက် လစဉ်လိုင်စင် Key အသစ်ထုတ်မည်
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Customer အမည် *
                  </label>
                  <input
                    type="text"
                    required
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    placeholder="ဒေါ်ခင်မေ"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ဆိုင်အမည် *
                  </label>
                  <input
                    type="text"
                    required
                    value={custShop}
                    onChange={(e) => setCustShop(e.target.value)}
                    placeholder="ရွှေစင် ကုန်စုံ"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ဖုန်းနံပါတ်
                </label>
                <input
                  type="text"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="09-..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လိုင်စင်သက်တမ်း (လအရေအတွက်)
                </label>
                <div className="grid grid-cols-4 gap-1.5 mb-2">
                  {[1, 3, 6, 12].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPlanMonths(m)}
                      className={`py-1.5 rounded-lg border text-xs font-medium ${
                        planMonths === m
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {m} လ
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="1"
                  max="36"
                  value={planMonths}
                  onChange={(e) => setPlanMonths(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full px-3 py-1.5 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ၁ လနှုန်းထား (Ks)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={monthlyPrice}
                    onChange={(e) => setMonthlyPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    အများဆုံး User ဦးရေ
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={maxUsers}
                    onChange={(e) => setMaxUsers(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex justify-between text-xs">
                <span className="text-slate-600">စုစုပေါင်း ကျသင့်ငွေ ({planMonths} လစာ)</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatKs(planMonths * (Number(monthlyPrice) || 0))}
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">မှတ်ချက်</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="KBZPay ဖြင့် ငွေလွှဲပြီး"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                လိုင်စင် Key ထုတ်မည်
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Renew License Modal */}
      {renewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmRenew}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">လိုင်စင်သက်တမ်း ထပ်တိုးမည်</h2>
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                {renewTarget.shopName} ({renewTarget.customerName})
              </p>
              <p className="font-mono text-slate-600">{renewTarget.licenseKey}</p>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {[1, 3, 6, 12].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setRenewMonths(m);
                    setRenewFee(String(m * renewTarget.monthlyPriceKs));
                  }}
                  className={`py-1.5 rounded-lg border text-xs font-medium ${
                    renewMonths === m
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  +{m} လ
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ထပ်တိုးမည့် လ
                </label>
                <input
                  type="number"
                  min="1"
                  max="36"
                  value={renewMonths}
                  onChange={(e) => {
                    const m = Math.max(1, Number(e.target.value) || 1);
                    setRenewMonths(m);
                    setRenewFee(String(m * renewTarget.monthlyPriceKs));
                  }}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ကောက်ခံရရှိငွေ (Ks)
                </label>
                <input
                  type="number"
                  min="0"
                  value={renewFee}
                  onChange={(e) => setRenewFee(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                သက်တမ်းတိုးမည်
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
