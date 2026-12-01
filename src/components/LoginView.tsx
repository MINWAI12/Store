import React, { useState } from 'react';
import { Store, Lock, User, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { AuthStatus, UserAccount } from '../types/pos';
import { apiRequest } from '../utils/api';

interface LoginViewProps {
  authStatus: AuthStatus;
  onAuthenticated: (token: string, user: UserAccount) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ authStatus, onAuthenticated }) => {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSetupMode = authStatus.needsSetup;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetupMode) {
      if (password.length < 6) {
        setError('စကားဝှက်သည် အနည်းဆုံး စာလုံး ၆ လုံး ရှိရပါမည်။');
        return;
      }
      if (password !== confirmPassword) {
        setError('စကားဝှက် နှစ်ခု တူညီမှုမရှိပါ။');
        return;
      }
      setLoading(true);
      try {
        const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/setup', {
          method: 'POST',
          body: { username, displayName, password },
        });
        onAuthenticated(res.token, res.user);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Admin အကောင့် ဖွင့်၍မရပါ။');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/login', {
        method: 'POST',
        body: { username, password },
      });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'အကောင့်ဝင်ရောက်၍မရပါ။');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2">
        {/* Left Informational Panel */}
        <div className="bg-slate-900 text-slate-100 p-8 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <p className="text-base font-bold tracking-tight">သဇင် ကုန်စုံဆိုင် POS</p>
                <p className="text-xs text-slate-400">ဈေးနှုန်းတွက်ချက်မှုနှင့် စာရင်းအင်းစနစ်</p>
              </div>
            </div>

            <div className="pt-4 space-y-2">
              <h1 className="text-xl font-bold leading-snug text-white">
                {isSetupMode
                  ? 'ပထမဆုံး Admin အကောင့် သတ်မှတ်ပါ'
                  : 'အသုံးပြုသူ ၁၀ ဦးအထိ ကိုယ်ပိုင် Login စနစ်'}
              </h1>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isSetupMode
                  ? 'ဆိုင်ပိုင်ရှင် Admin အကောင့်ကို ဦးစွာဖွင့်လှစ်ပြီးနောက် စာရေးနှင့် အရောင်းဝန်ထမ်း စုစုပေါင်း ၁၀ ဦးအထိ ကိုယ်ပိုင် Username/Password များ ထပ်မံဖန်တီးပေးနိုင်ပါမည်။'
                  : 'သင်၏ ကိုယ်ပိုင် Username နှင့် Password ဖြင့် ဝင်ရောက်ပြီး အရောင်းကောင်တာ၊ ကုန်ပစ္စည်းလက်ကျန်နှင့် စာရင်းအင်းများကို လုံခြုံစွာ စီမံခန့်ခွဲပါ။'}
              </p>
            </div>
          </div>

          <div className="space-y-2.5 border-t border-slate-800 pt-5 text-xs text-slate-300">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">အသုံးပြုနိုင်သူ ပမာဏ</span>
              <span className="font-mono font-semibold text-white tabular-nums">
                {authStatus.maxUsers} ဦး (Admin / Manager / Cashier)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Cloud Deployment</span>
              <span className="font-mono text-teal-400">GitHub + Cloudflare Pages Ready</span>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <form onSubmit={handleSubmit} className="p-8 flex flex-col justify-center space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {isSetupMode ? 'Admin အကောင့် စတင်ဖွင့်လှစ်ရန်' : 'အကောင့်ဝင်ရောက်ရန် (Sign In)'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isSetupMode
                ? 'ဤစကားဝှက်ကို Server တွင် လုံခြုံစွာ Hash လုပ်၍ သိမ်းဆည်းပါမည်။'
                : 'Admin မှ ပေးအပ်ထားသော Username နှင့် Password ကို ထည့်သွင်းပါ။'}
            </p>
          </div>

          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          <div className="space-y-3.5">
            {isSetupMode && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  အမည် (Display Name) *
                </label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="ဥပမာ - ဦးအောင်မြတ် (ဆိုင်ရှင်)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Username (အင်္ဂလိပ်စာလုံး/ဂဏန်း) *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={isSetupMode ? 'admin' : 'username'}
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                စကားဝှက် (Password) *
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-10 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label="စကားဝှက်ပြ/ဖျောက်"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isSetupMode && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  စကားဝှက် ထပ်မံအတည်ပြုပါ *
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:bg-slate-300 transition-colors inline-flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            {loading
              ? 'စစ်ဆေးနေပါသည်...'
              : isSetupMode
              ? 'Admin အကောင့် ဖွင့်လှစ်ဝင်ရောက်မည်'
              : 'အကောင့်ဝင်ရောက်မည်'}
          </button>

          {authStatus.hasEnvAdmin && !isSetupMode && (
            <p className="text-[11px] text-slate-500 text-center">
              Secrets တွင် ADMIN_PASSCODE သတ်မှတ်ထားပါက Username: <span className="font-mono">admin</span> ဖြင့် ဝင်နိုင်ပါသည်။
            </p>
          )}
        </form>
      </div>
    </div>
  );
};
