import React, { useEffect, useState } from 'react';
import { UserPlus, Edit2, Trash2, KeyRound, X, Check } from 'lucide-react';
import { UserAccount, UserRole } from '../types/pos';
import { apiRequest } from '../utils/api';
import { formatDateTime } from '../utils/format';

interface UsersViewProps {
  token: string;
  currentUser: UserAccount;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin (အားလုံးစီမံနိုင်)',
  manager: 'Manager (စတော့နှင့် စာရင်းအင်း)',
  cashier: 'Cashier (အရောင်းကောင်တာ)',
};

export const UsersView: React.FC<UsersViewProps> = ({ token, currentUser }) => {
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [maxUsers, setMaxUsers] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [formUsername, setFormUsername] = useState('');
  const [formDisplayName, setFormDisplayName] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('cashier');
  const [formPassword, setFormPassword] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Own Password Change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<string | null>(null);

  const loadUsers = async () => {
    if (currentUser.role !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await apiRequest<{ users: UserAccount[]; maxUsers: number }>('/api/users', {
        token,
      });
      setUsers(data.users);
      setMaxUsers(data.maxUsers);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'အသုံးပြုသူစာရင်း ရယူ၍မရပါ။');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [token, currentUser.role]);

  const openAddModal = () => {
    setError(null);
    setEditingUser(null);
    setFormUsername('');
    setFormDisplayName('');
    setFormRole('cashier');
    setFormPassword('');
    setFormActive(true);
    setModalOpen(true);
  };

  const openEditModal = (u: UserAccount) => {
    setError(null);
    setEditingUser(u);
    setFormUsername(u.username);
    setFormDisplayName(u.displayName);
    setFormRole(u.role);
    setFormPassword('');
    setFormActive(u.active);
    setModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (editingUser) {
        await apiRequest<{ user: UserAccount }>(`/api/users/${editingUser.id}`, {
          method: 'PATCH',
          token,
          body: {
            displayName: formDisplayName,
            role: formRole,
            active: formActive,
            password: formPassword || undefined,
          },
        });
      } else {
        await apiRequest<{ user: UserAccount }>('/api/users', {
          method: 'POST',
          token,
          body: {
            username: formUsername,
            displayName: formDisplayName,
            role: formRole,
            password: formPassword,
          },
        });
      }
      setModalOpen(false);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'သိမ်းဆည်း၍မရပါ။');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async (u: UserAccount) => {
    setError(null);
    try {
      await apiRequest(`/api/users/${u.id}`, {
        method: 'DELETE',
        token,
      });
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ဖျက်၍မရပါ။');
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMessage(null);
    setError(null);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        token,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMessage('သင်၏ စကားဝှက်အသစ်ကို ပြောင်းလဲသိမ်းဆည်းပြီးပါပြီ။');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'စကားဝှက် ပြောင်းလဲ၍မရပါ။');
    }
  };

  const slotsFull = users.length >= maxUsers;

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            အသုံးပြုသူများ စီမံခန့်ခွဲမှု (User ၁၀ ဦး)
          </h1>
          <p className="text-xs text-slate-500">
            ဝန်ထမ်း ၁၀ ဦးအထိ ကိုယ်ပိုင် Username / Password နှင့် လုပ်ပိုင်ခွင့် (Role) များ သတ်မှတ်ပေးနိုင်ပါသည်။
          </p>
        </div>

        {currentUser.role === 'admin' && (
          <button
            type="button"
            disabled={slotsFull}
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:bg-slate-300 disabled:cursor-not-allowed whitespace-nowrap self-start sm:self-auto"
          >
            <UserPlus className="w-4 h-4" />
            {slotsFull ? `အများဆုံး ${maxUsers} ဦး ပြည့်ပါပြီ` : 'အသုံးပြုသူအသစ် ထည့်မည်'}
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {currentUser.role === 'admin' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <span className="text-sm font-bold text-slate-900">
              ခွင့်ပြုထားသော အသုံးပြုသူစာရင်း
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {users.length} / {maxUsers} ဦး
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">အမည် / Username</th>
                  <th className="py-2.5 px-3">လုပ်ပိုင်ခွင့် (Role)</th>
                  <th className="py-2.5 px-3">အခြေအနေ</th>
                  <th className="py-2.5 px-3">နောက်ဆုံးဝင်ရောက်ချိန်</th>
                  <th className="py-2.5 px-4 text-right">စီမံရန်</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      အချက်အလက်များ ဖတ်နေပါသည်...
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Environment Admin ဖြင့် ဝင်ရောက်ထားပါသည်။ ဝန်ထမ်းအကောင့်များ ထပ်မံထည့်သွင်းနိုင်ပါသည်။
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">
                          {u.displayName}
                          {u.id === currentUser.id && (
                            <span className="ml-1.5 text-[11px] font-normal text-teal-700">
                              (လက်ရှိအကောင့်)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">@{u.username}</p>
                      </td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">
                        {ROLE_LABELS[u.role]}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            u.active ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {u.active ? 'အသုံးပြုနိုင်သည်' : 'ပိတ်ထားသည်'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'မဝင်ရောက်သေးပါ'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            title="ပြင်ဆင်မည် / စကားဝှက်ပြောင်းမည်"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {u.id !== currentUser.id && (
                            <button
                              type="button"
                              onClick={() => handleDeleteUser(u)}
                              className="p-1.5 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50"
                              title="ဖျက်မည်"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
      )}

      {/* Change Own Password Card */}
      {currentUser.id !== 'env-admin' && (
        <form
          onSubmit={handleChangeOwnPassword}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 max-w-xl"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-2.5">
            <KeyRound className="w-4 h-4 text-teal-700" />
            <h2 className="text-sm font-bold text-slate-900">ကိုယ်ပိုင်စကားဝှက် ပြောင်းလဲမည်</h2>
          </div>

          {pwMessage && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Check className="w-4 h-4" />
              {pwMessage}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                လက်ရှိစကားဝှက် *
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                စကားဝှက်အသစ် (အနည်းဆုံး ၆ လုံး) *
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50"
            >
              စကားဝှက်ပြောင်းမည်
            </button>
          </div>
        </form>
      )}

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveUser}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-5 space-y-4 shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingUser ? 'အသုံးပြုသူအချက်အလက် ပြင်ဆင်မည်' : 'အသုံးပြုသူအသစ် ဖန်တီးမည်'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Username (အင်္ဂလိပ်စာလုံး/ဂဏန်း) *
                </label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingUser)}
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  placeholder="cashier1"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  အမည် (Display Name) *
                </label>
                <input
                  type="text"
                  required
                  value={formDisplayName}
                  onChange={(e) => setFormDisplayName(e.target.value)}
                  placeholder="မအေးအေး (အရောင်းစာရေး)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  လုပ်ပိုင်ခွင့် (Role) *
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="cashier">Cashier — အရောင်းကောင်တာနှင့် ပြေစာ</option>
                  <option value="manager">Manager — စတော့၊ အရောင်းနှင့် စာရင်းအင်း</option>
                  <option value="admin">Admin — အပြည့်အဝ စီမံခန့်ခွဲခွင့်</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {editingUser ? 'စကားဝှက်အသစ် (မပြောင်းလိုပါက ချန်ထားပါ)' : 'စကားဝှက် (အနည်းဆုံး ၆ လုံး) *'}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? undefined : 6}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              {editingUser && (
                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700 focus:ring-teal-600"
                  />
                  ဤအကောင့်ကို အသုံးပြုခွင့် ဖွင့်ထားမည်
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                ပယ်ဖျက်မည်
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
              >
                {submitting ? 'သိမ်းနေပါသည်...' : 'သိမ်းဆည်းမည်'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
