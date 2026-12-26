import React from 'react';
import {
  ArrowRight,
  Play,
  Square,
  Plus,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import type { DashboardSummary, OtpLogRecord, PublicSettings } from '../types';
import { useI18n } from '../i18n';

export type NavTab = 'overview' | 'numbers' | 'traffic' | 'users' | 'settings';

interface OverviewViewProps {
  summary: DashboardSummary | null;
  settings: PublicSettings | null;
  recentOtps: OtpLogRecord[];
  onNavigate: (tab: NavTab) => void;
  onToggleBot: () => Promise<void>;
  onSyncProvider: (id: 'nexor' | 'ivasms') => Promise<void>;
  busyAction: string | null;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  summary,
  settings,
  recentOtps,
  onNavigate,
  onToggleBot,
  onSyncProvider,
  busyAction,
}) => {
  const { t, lang } = useI18n();
  const sym = settings?.currencySymbol || '৳';
  const rate = settings?.defaultRewardPerOtp ?? 0.02;

  const kpis = [
    {
      label: t('totalNumbers'),
      value: summary ? summary.totalNumbers.toLocaleString() : '0',
      sub: `${summary?.totalRanges ?? 0} ${lang === 'bn' ? 'টি রেঞ্জ' : 'ranges'}`,
    },
    {
      label: t('availableNumbers'),
      value: summary ? summary.availableNumbers.toLocaleString() : '0',
      sub: `${summary?.assignedNumbers ?? 0} ${lang === 'bn' ? 'টি অ্যাসাইনড' : 'assigned'}`,
    },
    {
      label: t('otpsForwarded'),
      value: summary ? summary.totalOtpsForwarded.toLocaleString() : '0',
      sub: `${summary?.otpsToday ?? 0} ${lang === 'bn' ? 'আজকের' : 'today'}`,
    },
    {
      label: t('botBalanceTotal'),
      value: `${sym}${(summary?.totalBalanceLiability ?? 0).toFixed(2)}`,
      sub: `${summary?.totalUsers ?? 0} ${lang === 'bn' ? 'জন ইউজার' : 'users'}`,
    },
    {
      label: t('pendingWithdrawals'),
      value: `${sym}${(summary?.pendingWithdrawalsAmount ?? 0).toFixed(2)}`,
      sub: `${summary?.pendingWithdrawalsCount ?? 0} ${lang === 'bn' ? 'টি রিকোয়েস্ট' : 'pending'}`,
    },
  ];

  const botActive = Boolean(settings?.telegram.pollingActive);

  return (
    <div className="space-y-6">
      {/* Header row with focused primary actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {t('overviewTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('rewardNote')}</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="h-3.5 w-3.5" />
            <span>{t('configureBotCta')}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('numbers')}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('addNumbersCta')}</span>
          </button>
        </div>
      </div>

      {/* Flat KPI Strip separated by hairlines */}
      <div className="grid grid-cols-2 md:grid-cols-5 divide-y md:divide-y-0 md:divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {kpis.map((item) => (
          <div key={item.label} className="p-4 sm:p-5">
            <div className="text-xs font-medium text-slate-500">{item.label}</div>
            <div className="mt-1.5 font-mono text-2xl font-semibold tracking-tight text-slate-900 tabular-nums">
              {item.value}
            </div>
            <div className="mt-1 text-xs text-slate-500 tabular-nums">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* 2-Column Operational Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
        {/* Active Ranges Table (2 cols) */}
        <section className="lg:col-span-2 flex flex-col rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'সক্রিয় নাম্বার রেঞ্জ' : 'Active Number Ranges'}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('numbers')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{lang === 'bn' ? 'সব দেখুন' : 'Manage'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {!summary || summary.rangeStats.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
              <p className="text-sm font-medium text-slate-900">{t('noRangesTitle')}</p>
              <p className="mt-1.5 max-w-md text-xs text-slate-500 leading-relaxed">
                {t('noRangesBody')}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('numbers')}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('addNumbersCta')}</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="px-5 py-3 font-medium">{lang === 'bn' ? 'রেঞ্জ নাম' : 'Range Name'}</th>
                    <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'সার্ভার' : 'Provider'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'মোট' : 'Total'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'ফ্রি' : 'Free'}</th>
                    <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'OTP' : 'OTP'}</th>
                    <th className="px-5 py-3 text-right font-medium">{lang === 'bn' ? 'রেট' : 'Rate'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.rangeStats.slice(0, 8).map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-5 py-3 font-medium text-slate-900">
                        <span>{r.name}</span>
                        {r.countryPrefix && (
                          <span className="ml-2 font-mono text-slate-400">{r.countryPrefix}</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-600 capitalize">{r.provider}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">{r.total}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-teal-700 font-medium">{r.available}</td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-800">{r.otpReceived}</td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600">
                        {sym}{r.rewardPerOtp.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Telegram Bot & Provider Control Card */}
        <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {lang === 'bn' ? 'টেলিগ্রাম বট কন্ট্রোল' : 'Telegram Bot Control'}
              </h2>
              <span
                className={`text-xs font-medium ${
                  botActive ? 'text-teal-700' : 'text-slate-500'
                }`}
              >
                {botActive ? t('botRunning') : t('botStopped')}
              </span>
            </div>

            <div className="mt-2 text-xs text-slate-600 space-y-1">
              <div>
                {lang === 'bn' ? 'বট টোকেন:' : 'Bot Token:'}{' '}
                <span className="font-mono text-slate-900">
                  {settings?.telegram.botTokenConfigured
                    ? settings.telegram.botUsername
                      ? `@${settings.telegram.botUsername}`
                      : settings.telegram.botTokenHint
                    : lang === 'bn'
                    ? 'সেট করা হয়নি'
                    : 'Not configured'}
                </span>
              </div>
              <div>
                {lang === 'bn' ? 'প্রতি OTP রিওয়ার্ড:' : 'Reward per OTP:'}{' '}
                <span className="font-mono font-medium text-slate-900 tabular-nums">
                  {sym}{rate.toFixed(2)}
                </span>
                <span className="text-slate-400"> · </span>
                <span>{lang === 'bn' ? 'মিনিমাম উইড্র' : 'Min WD'}: {sym}{(settings?.minWithdrawal ?? 10).toFixed(2)}</span>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onToggleBot}
                disabled={busyAction === 'bot' || !settings?.telegram.botTokenConfigured}
                className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  botActive
                    ? 'border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                    : 'bg-teal-700 text-white hover:bg-teal-800'
                }`}
              >
                {botActive ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{botActive ? t('stopBot') : t('startBot')}</span>
              </button>
              {!settings?.telegram.botTokenConfigured && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <span>{lang === 'bn' ? 'API কি বসান' : 'Add Token'}</span>
                </button>
              )}
            </div>

            {settings?.telegram.lastError && (
              <p className="mt-3 text-xs text-rose-700 leading-relaxed">
                {settings.telegram.lastError}
              </p>
            )}

            <hr className="my-5 border-slate-100" />

            <h3 className="text-xs font-semibold text-slate-800">{t('botMenuTitle')}</h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs text-slate-700">
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-medium">Get Number</div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-medium">Balance</div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-medium">Withdraw</div>
              <div className="rounded-lg bg-slate-50 px-3 py-2 font-medium">Live Traffic</div>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <div>
                <span className="font-medium text-slate-800">Nexor-IPRN</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span className="text-slate-500">
                  {settings?.providers.nexor.apiKeyConfigured
                    ? lang === 'bn' ? 'কী যুক্ত' : 'Key set'
                    : lang === 'bn' ? 'কী নেই' : 'No key'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSyncProvider('nexor')}
                disabled={busyAction === 'sync-nexor' || !settings?.providers.nexor.apiKeyConfigured}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <RefreshCw className={`h-3 w-3 ${busyAction === 'sync-nexor' ? 'animate-spin' : ''}`} />
                <span>{lang === 'bn' ? 'সিঙ্ক' : 'Sync'}</span>
              </button>
            </div>
            <div className="flex items-center justify-between text-xs">
              <div>
                <span className="font-medium text-slate-800">iVASMS</span>
                <span className="mx-1.5 text-slate-300">·</span>
                <span className="text-slate-500">
                  {settings?.providers.ivasms.apiKeyConfigured
                    ? lang === 'bn' ? 'কী যুক্ত' : 'Key set'
                    : lang === 'bn' ? 'কী নেই' : 'No key'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSyncProvider('ivasms')}
                disabled={busyAction === 'sync-ivasms' || !settings?.providers.ivasms.apiKeyConfigured}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              >
                <RefreshCw className={`h-3 w-3 ${busyAction === 'sync-ivasms' ? 'animate-spin' : ''}`} />
                <span>{lang === 'bn' ? 'সিঙ্ক' : 'Sync'}</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Live OTP Feed */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'bn' ? 'সাম্প্রতিক OTP ট্রাফিক' : 'Recent OTP Traffic'}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('traffic')}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>{lang === 'bn' ? 'লাইভ ট্রাফিক' : 'View Stream'}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {recentOtps.length === 0 ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-medium text-slate-900">{t('noOtpTitle')}</p>
            <p className="mt-1 text-xs text-slate-500">{t('noOtpBody')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="px-5 py-3 font-medium">{lang === 'bn' ? 'সময়' : 'Time'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'নাম্বার' : 'Number'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'রেঞ্জ' : 'Range'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'OTP কোড' : 'OTP Code'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'সার্ভিস' : 'Service'}</th>
                  <th className="px-5 py-3 text-right font-medium">{lang === 'bn' ? 'রিওয়ার্ড' : 'Reward'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentOtps.slice(0, 6).map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="px-3 py-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {item.number}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{item.rangeName}</td>
                    <td className="px-3 py-3 font-mono font-semibold tabular-nums text-teal-800">
                      {item.otpCode || '—'}
                    </td>
                    <td className="px-3 py-3 text-slate-600">{item.service}</td>
                    <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-900">
                      {item.rewardCredited > 0 ? `+${sym}${item.rewardCredited.toFixed(2)}` : `${sym}0.00`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
