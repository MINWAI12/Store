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
  Download,
  X,
  MessageSquareText,
  Sparkles,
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
  const [copiedTrial, setCopiedTrial] = useState(false);

  // Admin / Vendor Auth state
  const [vendorStatus, setVendorStatus] = useState<VendorStatus | null>(null);
  const [vendorToken, setVendorToken] = useState<string | null>(null);
  const [vendorPasscode, setVendorPasscode] = useState('');
  const [vendorAuthError, setVendorAuthError] = useState<string | null>(null);
  const [vendorAuthLoading, setVendorAuthLoading] = useState(false);

  // Generated Keys Dashboard state
  const [licenses, setLicenses] = useState<LicenseRecord[]>([]);
  const [loadingLicenses, setLoadingLicenses] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | LicenseRecord['status']>('all');

  // Inline Quick Key Generator state
  const [custName, setCustName] = useState('');
  const [custShop, setCustShop] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [planMonths, setPlanMonths] = useState<number>(1);
  const [monthlyPrice, setMonthlyPrice] = useState<string>('15000');
  const [maxUsers, setMaxUsers] = useState<string>('10');
  const [notes, setNotes] = useState('');
  const [generating, setGenerating] = useState(false);
  const [latestGenerated, setLatestGenerated] = useState<LicenseRecord | null>(null);

  // Renew License Modal
  const [renewTarget, setRenewTarget] = useState<LicenseRecord | null>(null);
  const [renewMonths, setRenewMonths] = useState<number>(1);
  const [renewFee, setRenewFee] = useState<string>('');

  const canAccessGenerator =
    vendorStatus !== null && (!vendorStatus.hasEnvVendorKey || Boolean(vendorToken));

  const getVendorHeaders = (vToken?: string | null): Record<string, string> =>
    vToken ? { 'X-Vendor-Token': vToken } : {};

  const loadVendorLicenses = async (vToken?: string | null) => {
    setLoadingLicenses(true);
    try {
      const res = await apiRequest<{ licenses: LicenseRecord[] }>('/api/vendor/licenses', {
        token,
        headers: getVendorHeaders(vToken),
      });
      setLicenses(res.licenses);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'လိုင်စင်စာရင်း ဖတ်၍မရပါ။');
      if (vToken) setVendorToken(null);
    } finally {
      setLoadingLicenses(false);
    }
  };

  useEffect(() => {
    let active = true;
    apiRequest<VendorStatus>('/api/vendor/status', { token })
      .then((status) => {
        if (!active) return;
        setVendorStatus(status);
        if (!status.hasEnvVendorKey) {
          loadVendorLicenses(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setVendorStatus({ needsVendorSetup: false, hasEnvVendorKey: false });
      });
    return () => {
      active = false;
    };
  }, [token]);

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
        `လိုင်စင် Key (${res.license.licenseKey}) အောင်မြင်စွာ ထည့်သွင်းပြီးပါပြီ။ သက်တမ်းကုန်ဆုံးမည့်ရက် - ${formatDateShort(
          res.license.expiresAt
        )}`
      );
      if (canAccessGenerator) {
        await loadVendorLicenses(vendorToken);
      }
    } catch (err) {
      setActivateError(err instanceof Error ? err.message : 'လိုင်စင် Key အတည်ပြု၍မရပါ။');
    } finally {
      setActivating(false);
    }
  };

  const handleVendorUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setVendorAuthError(null);
    setVendorAuthLoading(true);
    try {
      const res = await apiRequest<{ vendorToken: string }>('/api/vendor/login', {
        method: 'POST',
        token,
        body: { passcode: vendorPasscode },
      });
      setVendorToken(res.vendorToken);
      setVendorPasscode('');
      await loadVendorLicenses(res.vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'ဝင်ရောက်၍မရပါ။');
    } finally {
      setVendorAuthLoading(false);
    }
  };

  const handleCreateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessGenerator) return;
    setVendorAuthError(null);
    setGenerating(true);
    try {
      const res = await apiRequest<{ license: LicenseRecord }>('/api/vendor/licenses', {
        method: 'POST',
        token,
        headers: getVendorHeaders(vendorToken),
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
      setLatestGenerated(res.license);
      setCustName('');
      setCustShop('');
      setCustPhone('');
      setPlanMonths(1);
      setNotes('');
      await loadVendorLicenses(vendorToken);
    } catch (err) {
      setVendorAuthError(err instanceof Error ? err.message : 'လိုင်စင် Key ထုတ်၍မရပါ။');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmRenew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessGenerator || !renewTarget) return;
    try {
      const res = await apiRequest<{ license: LicenseRecord; shopLicense: ShopLicenseState }>(
        `/api/vendor/licenses/${renewTarget.id}/renew`,
        {
          method: 'POST',
          token,
          headers: getVendorHeaders(vendorToken),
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
    if (!canAccessGenerator) return;
    const action = lic.status === 'revoked' ? 'restore' : 'revoke';
    try {
      const res = await apiRequest<{ license: LicenseRecord; shopLicense: ShopLicenseState }>(
        `/api/vendor/licenses/${lic.id}`,
        {
          method: 'PATCH',
          token,
          headers: getVendorHeaders(vendorToken),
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
    if (!canAccessGenerator) return;
    try {
      await apiRequest(`/api/vendor/licenses/${lic.id}`, {
        method: 'DELETE',
        token,
        headers: getVendorHeaders(vendorToken),
      });
      if (latestGenerated?.id === lic.id) setLatestGenerated(null);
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

  const handleCopyCustomerMessage = (lic: LicenseRecord) => {
    const msg = [
      `သဇင် POS — လိုင်စင် Key ပေးပို့ခြင်း`,
      `ဆိုင်အမည်: ${lic.shopName}`,
      `Customer: ${lic.customerName}`,
      `သက်တမ်း: ${lic.planMonths} လ (User ${lic.maxUsers} ဦးအထိ)`,
      `License Key: ${lic.licenseKey}`,
      `၁၅ ရက် အစမ်းသုံး Key: TRIAL15DAY`,
      `POS ထဲရှိ "Admin Key Dashboard" တွင် License Key ကို ထည့်သွင်း၍ စတင်အသုံးပြုနိုင်ပါသည်။`,
    ].join('\n');
    navigator.clipboard?.writeText(msg);
    setCopiedMsgId(lic.id);
    setTimeout(() => setCopiedMsgId(null), 2500);
  };

  const vendorStats = useMemo(() => {
    let activeCount = 0;
    let unusedCount = 0;
    let expiredOrRevoked = 0;
    let totalRevenue = 0;
    for (const l of licenses) {
      if (l.status === 'active') activeCount++;
      else if (l.status === 'unused') unusedCount++;
      else expiredOrRevoked++;
      totalRevenue += l.totalPaidKs;
    }
    return { total: licenses.length, activeCount, unusedCount, expiredOrRevoked, totalRevenue };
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
          Admin Key Generator Dashboard နှင့် Trial စနစ်
        </h1>
        <p className="text-xs text-slate-500">
          App အသုံးပြုသူများအတွက် ၁၅ ရက် အစမ်းသုံး Key (TRIAL15DAY) နှင့် လစဉ်လိုင်စင် Key များ ထုတ်ပေးစီမံရန် Admin Dashboard ဖြစ်ပါသည်။
        </p>
      </div>

      {/* Top Grid: 15-Day Trial Key Info + Current Shop Activation */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Official Trial Key Card */}
        <div className="bg-slate-900 text-white rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs text-teal-400 font-medium">
              အစမ်းသုံး (15-Day Free Trial Key)
            </p>
            <div className="flex items-center justify-between gap-2 bg-slate-800 border border-slate-700 rounded-lg px-3.5 py-2.5">
              <span className="font-mono text-base font-bold tracking-wider text-white">
                TRIAL15DAY
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText('TRIAL15DAY');
                  setCopiedTrial(true);
                  setTimeout(() => setCopiedTrial(false), 2000);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-xs text-slate-100"
              >
                {copiedTrial ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-teal-400" />
                    ကူးပြီး
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Customer အသစ်များအတွက် ၁၅ ရက် အခမဲ့ အသုံးပြုခွင့် Trial Key ဖြစ်ပါသည်။ ဆိုင်တစ်ဆိုင်လျှင် ၁ ကြိမ် အသုံးပြုနိုင်ပါသည်။
            </p>
          </div>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-400">ဤဆိုင်၏ Trial အခြေအနေ</span>
            <span className="font-mono text-teal-400">
              {shopLicense.trial15Claimed ? 'TRIAL15DAY သုံးစွဲပြီး' : 'အသုံးပြုနိုင်သည်'}
            </span>
          </div>
        </div>

        {/* Shop License Status & Activation Form */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1 border-b border-slate-100 pb-3.5">
            <p className="text-xs text-slate-500">လက်ရှိဆိုင်၏ လိုင်စင်အခြေအနေ</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-base font-bold text-slate-900">{shopLicense.planLabel}</span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span className="font-mono text-xs font-semibold text-slate-700">
                {shopLicense.licenseKey}
              </span>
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

          <form onSubmit={handleActivateShopLicense} className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Trial Key (TRIAL15DAY) သို့မဟုတ် လစဉ်လိုင်စင် Key ထည့်သွင်း/သက်တမ်းတိုးရန်
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  value={activationKey}
                  onChange={(e) => setActivationKey(e.target.value.toUpperCase())}
                  placeholder="TRIAL15DAY သို့မဟုတ် TZPOS-XXXX-XXXX-XXXX"
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono uppercase border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              {!shopLicense.trial15Claimed && (
                <button
                  type="button"
                  onClick={() => setActivationKey('TRIAL15DAY')}
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  TRIAL15DAY ထည့်
                </button>
              )}
              <button
                type="submit"
                disabled={activating}
                className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:bg-slate-300 whitespace-nowrap"
              >
                {activating ? 'စစ်ဆေးနေသည်...' : 'Key အတည်ပြုမည်'}
              </button>
            </div>

            {activateError && <p className="text-xs text-rose-700">{activateError}</p>}
            {activateSuccess && (
              <p className="text-xs text-emerald-700 font-medium">{activateSuccess}</p>
            )}
          </form>
        </div>
      </div>

      {/* Main Section: Admin Key Generator Dashboard */}
      {!canAccessGenerator ? (
        <form
          onSubmit={handleVendorUnlock}
          className="bg-white border border-slate-200 rounded-xl p-6 max-w-md space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-bold text-slate-900">
              Admin Key Generator Dashboard ဖွင့်လှစ်ရန်
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Secrets တွင် VENDOR_MASTER_KEY သတ်မှတ်ထားသဖြင့် Key ထုတ်ပေးရန် Master Passcode ထည့်သွင်းပါ။
          </p>
          {vendorAuthError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg">
              {vendorAuthError}
            </p>
          )}
          <div className="flex gap-2">
            <input
              type="password"
              required
              value={vendorPasscode}
              onChange={(e) => setVendorPasscode(e.target.value)}
              placeholder="VENDOR_MASTER_KEY"
              className="flex-1 px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
            <button
              type="submit"
              disabled={vendorAuthLoading}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              ဖွင့်မည်
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-5">
          {vendorAuthError && (
            <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {vendorAuthError}
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">ထုတ်ပေးထားသော Key စုစုပေါင်း</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {vendorStats.total}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">အသုံးပြုနေဆဲ Customer (Active)</p>
              <p className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                {vendorStats.activeCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">မသုံးရသေး / သက်တမ်းကုန်</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                <span className="text-teal-700">{vendorStats.unusedCount}</span>
                <span className="text-slate-300 mx-1.5">/</span>
                <span className="text-amber-700">{vendorStats.expiredOrRevoked}</span>
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <p className="text-xs text-slate-500">လိုင်စင်ရောင်းရငွေ စုစုပေါင်း</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {formatKs(vendorStats.totalRevenue)}
              </p>
            </div>
          </div>

          {/* Inline Admin Key Generator Form */}
          <form
            onSubmit={handleCreateLicense}
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  App အသုံးပြုသူများအတွက် လိုင်စင် Key အသစ် ထုတ်ပေးရန် (Key Generator)
                </h2>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                ကျသင့်ငွေ: {formatKs(planMonths * (Number(monthlyPrice) || 0))}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Customer အမည် *
                </label>
                <input
                  type="text"
                  required
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="ဒေါ်ခင်မေ"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  ဆိုင်အမည် *
                </label>
                <input
                  type="text"
                  required
                  value={custShop}
                  onChange={(e) => setCustShop(e.target.value)}
                  placeholder="ရွှေစင် ကုန်စုံ"
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  ဖုန်းနံပါတ်
                </label>
                <input
                  type="text"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="09-..."
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  ကာလ (လ)
                </label>
                <div className="flex gap-1">
                  {[1, 3, 6, 12].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPlanMonths(m)}
                      className={`flex-1 py-2 rounded-lg border text-xs font-mono ${
                        planMonths === m
                          ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  ၁ လနှုန်းထား (Ks)
                </label>
                <input
                  type="number"
                  min="0"
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  အများဆုံး User
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={maxUsers}
                  onChange={(e) => setMaxUsers(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="မှတ်ချက် (ဥပမာ - KBZPay ဖြင့် ငွေလွှဲပြီး)"
                className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:bg-slate-300 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                {generating ? 'ထုတ်ပေးနေသည်...' : 'လိုင်စင် Key ထုတ်ပေးမည်'}
              </button>
            </div>

            {latestGenerated && (
              <div className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5 text-xs">
                  <p className="font-semibold text-teal-900">
                    Key အသစ် ထုတ်ပေးပြီးပါပြီ — {latestGenerated.shopName} ({latestGenerated.planMonths} လ)
                  </p>
                  <p className="font-mono text-sm font-bold text-teal-800">
                    {latestGenerated.licenseKey}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopyKey(latestGenerated.id, latestGenerated.licenseKey)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-teal-300 text-xs font-medium text-teal-800 hover:bg-teal-100"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Key ကူးမည်
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyCustomerMessage(latestGenerated)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800"
                  >
                    <MessageSquareText className="w-3.5 h-3.5" />
                    {copiedMsgId === latestGenerated.id
                      ? 'ပို့ရန်စာသား ကူးပြီး'
                      : 'Customer ထံပို့ရန် စာသားကူးမည်'}
                  </button>
                </div>
              </div>
            )}
          </form>

          {/* Issued Keys Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex flex-col md:flex-row gap-3 justify-between">
              <div className="flex items-center gap-3 flex-1">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Key, Customer အမည် သို့မဟုတ် ဆိုင်အမည်ဖြင့် ရှာပါ..."
                  className="flex-1 max-w-md px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:bg-white"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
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

                <button
                  type="button"
                  onClick={handleExportLicensesCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">License Key</th>
                    <th className="py-2.5 px-3">Customer / ဆိုင်အမည်</th>
                    <th className="py-2.5 px-3">ကာလ / နှုန်းထား</th>
                    <th className="py-2.5 px-3 text-right">ပေးသွင်းငွေ</th>
                    <th className="py-2.5 px-3">အခြေအနေ / ကုန်ဆုံးရက်</th>
                    <th className="py-2.5 px-4 text-right">စီမံရန်</th>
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
                        ထုတ်ပေးထားသော လိုင်စင် Key မရှိသေးပါ။ အထက်ပါ Key Generator မှ စတင်ထုတ်ပေးနိုင်ပါသည်။
                      </td>
                    </tr>
                  ) : (
                    filteredLicenses.map((lic) => (
                      <tr key={lic.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 whitespace-nowrap">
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
                            <button
                              type="button"
                              onClick={() => handleCopyCustomerMessage(lic)}
                              title="Customer ထံပို့ရန် စာသားကူးမည်"
                              className="p-1 rounded text-slate-400 hover:text-teal-700 hover:bg-teal-50"
                            >
                              {copiedMsgId === lic.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <MessageSquareText className="w-3.5 h-3.5" />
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
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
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
