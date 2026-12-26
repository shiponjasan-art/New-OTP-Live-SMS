import React, { useState } from 'react';
import { Send, Search, RefreshCw } from 'lucide-react';
import type { DashboardSummary, OtpLogRecord, PublicSettings } from '../types';
import { api } from '../lib/api';
import { useI18n } from '../i18n';

interface TrafficViewProps {
  logs: OtpLogRecord[];
  summary: DashboardSummary | null;
  settings: PublicSettings | null;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export const TrafficView: React.FC<TrafficViewProps> = ({
  logs,
  summary,
  settings,
  onRefresh,
  onToast,
}) => {
  const { t, lang } = useI18n();
  const sym = settings?.currencySymbol || '৳';

  const [search, setSearch] = useState('');
  const [rangeFilter, setRangeFilter] = useState('all');
  const [providerFilter, setProviderFilter] = useState('all');

  // Manual forward form
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [service, setService] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const filtered = logs.filter((l) => {
    if (rangeFilter !== 'all' && l.rangeId !== rangeFilter) return false;
    if (providerFilter !== 'all' && l.provider !== providerFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        l.number.toLowerCase().includes(q) ||
        l.otpCode.toLowerCase().includes(q) ||
        l.service.toLowerCase().includes(q) ||
        l.message.toLowerCase().includes(q) ||
        l.rangeName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleManualForward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!phoneNumber.trim() || (!otpCode.trim() && !message.trim())) {
      onToast(
        lang === 'bn' ? 'নাম্বার এবং OTP কোড বা মেসেজ দিন' : 'Enter phone number and OTP code or message',
        'error'
      );
      return;
    }
    setSending(true);
    try {
      const res = await api.forwardOtpManual({
        phoneNumber: phoneNumber.trim(),
        otpCode: otpCode.trim() || undefined,
        message: message.trim() || undefined,
        service: service.trim() || 'SMS OTP',
      });
      setPhoneNumber('');
      setOtpCode('');
      setMessage('');
      await onRefresh();
      if (res.isDuplicate) {
        onToast(
          lang === 'bn' ? 'এই OTP আগেই ফরওয়ার্ড করা হয়েছে (ডুপ্লিকেট)' : 'Duplicate OTP ignored (already forwarded)',
          'error'
        );
      } else {
        onToast(
          lang === 'bn'
            ? `OTP ফরওয়ার্ড হয়েছে (রিওয়ার্ড: +${sym}${res.log.rewardCredited.toFixed(2)})`
            : `OTP forwarded (reward: +${sym}${res.log.rewardCredited.toFixed(2)})`,
          'success'
        );
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Forward failed', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('trafficTitle')}</h1>
          <p className="mt-1 text-sm text-slate-600">{t('rewardNote')}</p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>{lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
        </button>
      </div>

      {/* Manual OTP Forward Panel */}
      <form
        onSubmit={handleManualForward}
        className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'bn' ? 'ম্যানুয়াল OTP ফরওয়ার্ড (বট, গ্রুপ ও চ্যানেলে)' : 'Manual OTP Forward (Bot, Group & Channel)'}
          </h2>
          <span className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'ইউজারকে ম্যাচ করে অটো ব্যালেন্স ক্রেডিট হবে'
              : 'Matches assigned user and credits balance automatically'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'ফোন নাম্বার' : 'Phone Number'}
            </label>
            <input
              type="text"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+8801711000001"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'OTP কোড' : 'OTP Code'}
            </label>
            <input
              type="text"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
              placeholder="123456"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'সার্ভিস / সেন্ডার' : 'Service / Sender'}
            </label>
            <input
              type="text"
              value={service}
              onChange={(e) => setService(e.target.value)}
              placeholder="WhatsApp / Facebook"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={sending}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{sending ? (lang === 'bn' ? 'পাঠানো হচ্ছে...' : 'Sending...') : (lang === 'bn' ? 'OTP ফরওয়ার্ড করুন' : 'Forward OTP')}</span>
            </button>
          </div>
        </div>

        <div>
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'ঐচ্ছিক: পূর্ণ SMS মেসেজ (যেমন: Your verification code is 482910)'
                : 'Optional: Full SMS text (e.g. Your verification code is 482910)'
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400"
          />
        </div>
      </form>

      {/* Live Stream Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row gap-3 border-b border-slate-200 px-4 py-3.5 bg-slate-50/40">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900"
            />
          </div>
          <select
            value={rangeFilter}
            onChange={(e) => setRangeFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="all">{lang === 'bn' ? 'সব রেঞ্জ' : 'All Ranges'}</option>
            {(summary?.rangeStats || []).map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="all">{lang === 'bn' ? 'সব সার্ভার' : 'All Providers'}</option>
            <option value="nexor">Nexor-IPRN</option>
            <option value="ivasms">iVASMS</option>
            <option value="webhook">Webhook</option>
            <option value="manual">Manual</option>
          </select>
        </div>

        <div className="overflow-x-auto">
          {filtered.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-900">{t('noOtpTitle')}</p>
              <p className="mt-1 text-xs text-slate-500">{t('noOtpBody')}</p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="px-4 py-3 font-medium">{lang === 'bn' ? 'সময়' : 'Time'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'নাম্বার' : 'Number'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'রেঞ্জ · সোর্স' : 'Range · Source'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'OTP কোড' : 'Code'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'মেসেজ' : 'Message'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'ডেলিভারি' : 'Forwarded'}</th>
                  <th className="px-4 py-3 text-right font-medium">{lang === 'bn' ? 'রিওয়ার্ড' : 'Reward'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {item.number}
                    </td>
                    <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                      <span>{item.rangeName}</span>
                      <span className="mx-1.5 text-slate-300">·</span>
                      <span className="capitalize text-slate-500">{item.provider}</span>
                    </td>
                    <td className="px-3 py-3 font-mono font-semibold tabular-nums text-teal-800 whitespace-nowrap">
                      {item.otpCode || '—'}
                    </td>
                    <td className="px-3 py-3 max-w-xs truncate text-slate-600" title={item.message}>
                      {item.message}
                    </td>
                    <td className="px-3 py-3 text-slate-500 whitespace-nowrap">
                      {[
                        item.forwardedToUser ? 'DM' : null,
                        item.forwardedToGroup ? 'Group' : null,
                        item.forwardedToChannel ? 'Channel' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {item.rewardCredited > 0 ? `+${sym}${item.rewardCredited.toFixed(2)}` : `${sym}0.00`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
