import React, { useRef, useState } from 'react';
import { Download, Upload, RotateCcw, Check, Cloud, GitBranch } from 'lucide-react';
import { Expense, Product, Sale, ShopSettings } from '../types/pos';

interface SettingsViewProps {
  settings: ShopSettings;
  products: Product[];
  sales: Sale[];
  expenses: Expense[];
  onSaveSettings: (next: ShopSettings) => Promise<void> | void;
  onImportBackup: (data: {
    settings?: ShopSettings;
    products?: Product[];
    sales?: Sale[];
    expenses?: Expense[];
  }) => Promise<void> | void;
  onResetDemoData: () => Promise<void> | void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  products,
  sales,
  expenses,
  onSaveSettings,
  onImportBackup,
  onResetDemoData,
}) => {
  const [form, setForm] = useState<ShopSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings(form);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      settings,
      products,
      sales,
      expenses,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `grocery_pos_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed.products) || !Array.isArray(parsed.sales)) {
          setImportStatus('ဖိုင်ပုံစံ မမှန်ကန်ပါ။');
          return;
        }
        await onImportBackup(parsed);
        if (parsed.settings) setForm(parsed.settings);
        setImportStatus('အချက်အလက်များကို Server သို့ အောင်မြင်စွာ ပြန်လည်ထည့်သွင်းပြီးပါပြီ။');
      } catch {
        setImportStatus('JSON ဖိုင်ဖတ်ရာတွင် အမှားရှိနေပါသည်။');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">ဆိုင်ဆက်တင်နှင့် GitHub / Cloudflare ချိတ်ဆက်မှု</h1>
        <p className="text-xs text-slate-500">
          ပြေစာတွင်ဖော်ပြမည့် ဆိုင်အမည်၊ အခွန်နှုန်းထား၊ Server Backup နှင့် Cloudflare Pages Deployment လမ်းညွှန်။
        </p>
      </div>

      {/* Shop Settings Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
      >
        <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
          ဆိုင်အချက်အလက်နှင့် ဘောက်ချာပြင်ဆင်မှု
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ဆိုင်အမည် *</label>
            <input
              type="text"
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ဖုန်းနံပါတ်</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">ဆိုင်လိပ်စာ</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              မူလကုန်သွယ်ခွန် (%)
            </label>
            <input
              type="number"
              min="0"
              max="30"
              step="0.5"
              value={form.defaultTaxRate}
              onChange={(e) =>
                setForm({ ...form, defaultTaxRate: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
          <div className="flex items-end pb-2">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.showProfitInPos}
                onChange={(e) => setForm({ ...form, showProfitInPos: e.target.checked })}
                className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              />
              အရောင်းကောင်တာတွင် အမြတ်ခန့်မှန်းချက် ပြသမည်
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ပြေစာအောက်ခြေ ကျေးဇူးတင်စကား
            </label>
            <input
              type="text"
              value={form.receiptFooter}
              onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedNotice ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              ဆက်တင်များကို Server တွင် သိမ်းဆည်းပြီးပါပြီ။
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
          >
            ဆက်တင်သိမ်းမည်
          </button>
        </div>
      </form>

      {/* GitHub & Cloudflare Pages Deployment Guide */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
          <Cloud className="w-4 h-4 text-teal-700" />
          <h2 className="text-sm font-bold text-slate-900">
            GitHub နှင့် Cloudflare Pages ချိတ်ဆက်အသုံးပြုရန် ပြင်ဆင်ထားသော ဖိုင်များ
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600">
          <div className="space-y-2">
            <p className="font-semibold text-slate-900 flex items-center gap-1.5">
              <GitBranch className="w-3.5 h-3.5 text-slate-500" />
              ၁။ GitHub Actions Auto-Deploy
            </p>
            <p className="leading-relaxed">
              Repository ထဲသို့ push လုပ်လိုက်သည်နှင့် Cloudflare Pages သို့ အလိုအလျောက် build &amp; deploy
              လုပ်ပေးမည့် <span className="font-mono text-slate-800">.github/workflows/deploy-cloudflare.yml</span> ကို
              ထည့်သွင်းထားပါသည်။ GitHub Repo Settings &rarr; Secrets တွင်{' '}
              <span className="font-mono text-slate-800">CLOUDFLARE_API_TOKEN</span> နှင့်{' '}
              <span className="font-mono text-slate-800">CLOUDFLARE_ACCOUNT_ID</span> တို့ကို ထည့်ပေးပါ။
            </p>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-slate-900 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-slate-500" />
              ၂။ Cloudflare KV &amp; Edge API (User ၁၀ ဦး Sync)
            </p>
            <p className="leading-relaxed">
              <span className="font-mono text-slate-800">functions/api/[[route]].ts</span> နှင့်{' '}
              <span className="font-mono text-slate-800">wrangler.toml</span> တို့ ပါဝင်ပြီးဖြစ်ပါသည်။ Cloudflare
              Pages Dashboard &rarr; Settings &rarr; Bindings တွင်{' '}
              <span className="font-mono text-slate-800">POS_KV</span> (KV Namespace) နှင့် Environment
              Variables တွင် <span className="font-mono text-slate-800">SESSION_SECRET</span> (random string) ကို
              သတ်မှတ်ပေးပါက User ၁၀ ဦးလုံး စက်အမျိုးမျိုးမှ Live Data တူတူ အသုံးပြုနိုင်ပါမည်။
            </p>
          </div>
        </div>
      </div>

      {/* Data Backup & Reset */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2.5">
          ဒေတာ Backup သိမ်းဆည်းခြင်းနှင့် ပြန်လည်ထည့်သွင်းခြင်း
        </h2>
        <p className="text-xs text-slate-600">
          ကုန်ပစ္စည်း ({products.length} မျိုး)၊ အရောင်းပြေစာ ({sales.length} စောင်) နှင့်
          ကုန်ကျစရိတ် ({expenses.length} ခု) အားလုံးကို Server Store တွင် သိမ်းဆည်းထားပါသည်။
        </p>

        {importStatus && (
          <p className="text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
            {importStatus}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Backup (JSON) သိမ်းမည်
          </button>

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
          >
            <Upload className="w-3.5 h-3.5" />
            Backup ဖိုင်ပြန်တင်မည်
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 text-rose-700 text-xs font-medium hover:bg-rose-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              နမူနာစာရင်းအစသို့ ပြန်ထားမည်
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded-lg">
              <span className="text-xs text-rose-800">သေချာပါသလား?</span>
              <button
                type="button"
                onClick={async () => {
                  await onResetDemoData();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1 rounded bg-rose-700 text-white text-xs font-semibold hover:bg-rose-800"
              >
                ပြန်ထားမည်
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
              >
                မလုပ်တော့ပါ
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
