import React, { useState } from 'react';
import { Check, X, PlusCircle } from 'lucide-react';
import type { BotUser, PublicSettings, WithdrawalRequest } from '../types';
import { api } from '../lib/api';
import { useI18n } from '../i18n';

interface UsersWithdrawalsViewProps {
  users: BotUser[];
  withdrawals: WithdrawalRequest[];
  settings: PublicSettings | null;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export const UsersWithdrawalsView: React.FC<UsersWithdrawalsViewProps> = ({
  users,
  withdrawals,
  settings,
  onRefresh,
  onToast,
}) => {
  const { t, lang } = useI18n();
  const sym = settings?.currencySymbol || '৳';
  const [subTab, setSubTab] = useState<'withdrawals' | 'users'>('withdrawals');
  const [wdFilter, setWdFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adjustingUser, setAdjustingUser] = useState<BotUser | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('');

  const filteredWithdrawals = withdrawals.filter((w) =>
    wdFilter === 'all' ? true : w.status === wdFilter
  );

  const handleProcessWithdrawal = async (id: string, action: 'approved' | 'rejected') => {
    setBusyId(id);
    try {
      await api.processWithdrawal(id, action);
      await onRefresh();
      onToast(
        action === 'approved'
          ? lang === 'bn' ? 'উইড্র অ্যাপ্রুভ করা হয়েছে এবং ইউজারকে মেসেজ পাঠানো হয়েছে' : 'Withdrawal approved & user notified'
          : lang === 'bn' ? 'উইড্র রিজেক্ট করা হয়েছে এবং ব্যালেন্স ফেরত দেয়া হয়েছে' : 'Withdrawal rejected & refunded',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingUser) return;
    const val = Number.parseFloat(adjustDelta);
    if (!Number.isFinite(val) || val === 0) {
      onToast(lang === 'bn' ? 'সঠিক সংখ্যা লিখুন (যেমন 0.50 বা -0.20)' : 'Enter a valid non-zero amount', 'error');
      return;
    }
    try {
      await api.adjustUserBalance(adjustingUser.telegramId, val);
      setAdjustingUser(null);
      setAdjustDelta('');
      await onRefresh();
      onToast(lang === 'bn' ? 'ব্যালেন্স আপডেট হয়েছে' : 'Balance updated', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Adjust failed', 'error');
    }
  };

  const pendingCount = withdrawals.filter((w) => w.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('usersTitle')}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'টেলিগ্রাম বট ইউজারদের ব্যালেন্স দেখুন এবং উইড্র রিকোয়েস্ট অ্যাপ্রুভ বা রিজেক্ট করুন।'
              : 'Monitor Telegram bot user balances and approve or reject withdrawal requests.'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setSubTab('withdrawals')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'withdrawals' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'bn' ? `উইড্র রিকোয়েস্ট (${pendingCount})` : `Withdrawals (${pendingCount})`}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('users')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'users' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lang === 'bn' ? `বট ইউজার (${users.length})` : `Bot Users (${users.length})`}
          </button>
        </div>
      </div>

      {subTab === 'withdrawals' ? (
        <section className="rounded-xl border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 bg-slate-50/40">
            <span className="text-xs font-medium text-slate-600">
              {lang === 'bn' ? `মোট রিকোয়েস্ট: ${filteredWithdrawals.length}` : `Showing ${filteredWithdrawals.length} requests`}
            </span>
            <select
              value={wdFilter}
              onChange={(e) => setWdFilter(e.target.value as typeof wdFilter)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="all">{lang === 'bn' ? 'সবগুলো' : 'All Status'}</option>
              <option value="pending">{lang === 'bn' ? 'পেন্ডিং' : 'Pending'}</option>
              <option value="approved">{lang === 'bn' ? 'অ্যাপ্রুভড' : 'Approved'}</option>
              <option value="rejected">{lang === 'bn' ? 'রিজেক্টেড' : 'Rejected'}</option>
            </select>
          </div>

          {filteredWithdrawals.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">
                {lang === 'bn' ? 'কোনো উইড্র রিকোয়েস্ট নেই' : 'No withdrawal requests yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'bn'
                  ? 'টেলিগ্রাম বটে Withdraw বাটনে ক্লিক করে ইউজার রিকোয়েস্ট করলে এখানে দেখাবে।'
                  : 'Requests submitted via the Withdraw menu in Telegram will appear here.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-4 py-3 font-medium">{lang === 'bn' ? 'ইউজার' : 'User'}</th>
                    <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'মেথড' : 'Method'}</th>
                    <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'একাউন্ট' : 'Account'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'অ্যামাউন্ট' : 'Amount'}</th>
                    <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                    <th className="px-4 py-3 text-right font-medium">{lang === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredWithdrawals.map((w) => (
                    <tr key={w.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{w.firstName}</div>
                        <div className="font-mono text-slate-500">
                          {w.username ? `@${w.username} · ` : ''}{w.telegramId}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-medium text-slate-800">{w.method}</td>
                      <td className="px-3 py-3 font-mono tabular-nums text-slate-800">{w.accountNumber}</td>
                      <td className="px-3 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {sym}{w.amount.toFixed(2)}
                      </td>
                      <td
                        className={`px-3 py-3 font-medium capitalize ${
                          w.status === 'approved'
                            ? 'text-emerald-700'
                            : w.status === 'rejected'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {w.status}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {w.status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busyId === w.id}
                              onClick={() => handleProcessWithdrawal(w.id, 'approved')}
                              className="inline-flex items-center gap-1 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer disabled:opacity-50"
                            >
                              <Check className="h-3 w-3" />
                              <span>{lang === 'bn' ? 'অ্যাপ্রুভ' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyId === w.id}
                              onClick={() => handleProcessWithdrawal(w.id, 'rejected')}
                              className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                            >
                              <X className="h-3 w-3" />
                              <span>{lang === 'bn' ? 'রিজেক্ট' : 'Reject'}</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">
                            {w.processedAt ? new Date(w.processedAt).toLocaleDateString() : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white">
          {users.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">
                {lang === 'bn' ? 'এখনো কোনো বট ইউজার নেই' : 'No Telegram bot users yet'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'bn'
                  ? 'বট চালু থাকলে কেউ /start দিলেই এখানে তালিকাভুক্ত হবে।'
                  : 'Users who start your Telegram bot will appear here automatically.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-4 py-3 font-medium">{lang === 'bn' ? 'ইউজার' : 'User'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'নাম্বার নিয়েছে' : 'Numbers'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'সফল OTP' : 'OTPs'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'বর্তমান ব্যালেন্স' : 'Balance'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'মোট আয়' : 'Total Earned'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'মোট উইড্র' : 'Withdrawn'}</th>
                    <th className="px-4 py-3 text-right font-medium">{lang === 'bn' ? 'অ্যাকশন' : 'Adjust'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.telegramId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{u.firstName}</div>
                        <div className="font-mono text-slate-500">
                          {u.username ? `@${u.username} · ` : ''}{u.telegramId}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">{u.numbersTaken}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-teal-700 font-medium">{u.otpsReceived}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {sym}{u.balance.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                        {sym}{u.totalEarned.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700">
                        {sym}{u.totalWithdrawn.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setAdjustingUser(u);
                            setAdjustDelta('');
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                        >
                          <PlusCircle className="h-3.5 w-3.5" />
                          <span>{lang === 'bn' ? 'ব্যালেন্স এডিট' : 'Adjust'}</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Adjust Balance Modal */}
      {adjustingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setAdjustingUser(null)}
        >
          <form
            onSubmit={handleAdjustSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-5 shadow-lg space-y-4"
          >
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                {lang === 'bn' ? 'ব্যালেন্স সমন্বয়' : 'Adjust User Balance'}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {adjustingUser.firstName} ({sym}{adjustingUser.balance.toFixed(2)})
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'যোগ বা বিয়োগ করুন (যেমন: 0.50 বা -0.20)' : 'Delta amount (e.g. 0.50 or -0.20)'}
              </label>
              <input
                type="number"
                step="0.01"
                value={adjustDelta}
                onChange={(e) => setAdjustDelta(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustingUser(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                {lang === 'bn' ? 'আপডেট করুন' : 'Update'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
