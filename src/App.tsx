/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Hash,
  KeyRound,
  LayoutDashboard,
  Menu,
  Users,
  X,
} from 'lucide-react';
import type {
  BotUser,
  DashboardSummary,
  OtpLogRecord,
  PublicSettings,
  ServerEventPayload,
  WithdrawalRequest,
} from './types';
import { api } from './lib/api';
import { I18nProvider, useI18n } from './i18n';
import { OverviewView, type NavTab } from './components/OverviewView';
import { NumbersView } from './components/NumbersView';
import { TrafficView } from './components/TrafficView';
import { UsersWithdrawalsView } from './components/UsersWithdrawalsView';
import { SettingsView } from './components/SettingsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error';
}

function DashboardShell() {
  const { t, lang, setLang } = useI18n();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [otpLogs, setOtpLogs] = useState<OtpLogRecord[]>([]);
  const [users, setUsers] = useState<BotUser[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastItem | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3800);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [s, cfg, logs, u, wd] = await Promise.all([
        api.getSummary(),
        api.getSettings(),
        api.getOtpLogs({ limit: 150 }),
        api.getUsers(),
        api.getWithdrawals(),
      ]);
      setSummary(s);
      setSettings(cfg);
      setOtpLogs(logs);
      setUsers(u);
      setWithdrawals(wd);
    } catch {
      // Keep previous state during transient offline/network blips
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Real-time Server-Sent Events subscription
  useEffect(() => {
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/events');
      es.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as ServerEventPayload;
          if (payload.type === 'otp' && payload.otp) {
            setOtpLogs((prev) => [payload.otp!, ...prev.filter((x) => x.id !== payload.otp!.id)].slice(0, 150));
            api.getSummary().then(setSummary).catch(() => {});
          } else if (
            payload.type === 'state_changed' ||
            payload.type === 'bot_status' ||
            payload.type === 'withdrawal'
          ) {
            refreshAll();
          }
        } catch {
          // ignore malformed event
        }
      };
    } catch {
      // fallback gracefully if SSE unavailable
    }
    return () => {
      es?.close();
    };
  }, [refreshAll]);

  const handleToggleBot = async () => {
    setBusyAction('bot');
    try {
      if (settings?.telegram.pollingActive) {
        const res = await api.stopTelegramBot();
        setSettings(res.settings);
        showToast(lang === 'bn' ? 'টেলিগ্রাম বট বন্ধ করা হয়েছে' : 'Telegram bot stopped', 'success');
      } else {
        const res = await api.startTelegramBot();
        setSettings(res.settings);
        if (res.ok) {
          showToast(lang === 'bn' ? 'টেলিগ্রাম বট চালু হয়েছে' : 'Telegram bot started', 'success');
        } else {
          showToast(res.error || 'Could not start bot', 'error');
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bot toggle failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncProvider = async (id: 'nexor' | 'ivasms') => {
    setBusyAction(`sync-${id}`);
    try {
      const res = await api.syncProvider(id);
      setSettings(res.settings);
      if (res.ok) {
        await refreshAll();
        showToast(
          `${id === 'nexor' ? 'Nexor-IPRN' : 'iVASMS'}: ${res.forwarded} forwarded`,
          'success'
        );
      } else {
        showToast(res.error || 'Sync failed', 'error');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: t('navOverview'), icon: LayoutDashboard },
    { id: 'numbers', label: t('navNumbers'), icon: Hash },
    { id: 'traffic', label: t('navTraffic'), icon: Activity },
    { id: 'users', label: t('navUsers'), icon: Users },
    { id: 'settings', label: t('navSettings'), icon: KeyRound },
  ];

  const activeTitle = navItems.find((i) => i.id === activeTab)?.label || t('brand');

  const navigate = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F6F9] text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:shrink-0 flex-col bg-slate-900 text-slate-200 border-r border-slate-800">
        <div className="flex h-14 items-center px-5 border-b border-slate-800">
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              navigate('overview');
            }}
            className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            {t('brand')}
          </a>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-teal-600/20 text-teal-300'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>{lang === 'bn' ? 'টেলিগ্রাম বট' : 'Telegram Bot'}</span>
            <span className={settings?.telegram.pollingActive ? 'text-teal-400 font-medium' : 'text-slate-500'}>
              {settings?.telegram.pollingActive ? t('botRunning') : t('botStopped')}
            </span>
          </div>
          <div className="flex items-center justify-between font-mono tabular-nums">
            <span>{lang === 'bn' ? 'রেট' : 'Rate'}</span>
            <span className="text-slate-200">
              {settings?.currencySymbol || '৳'}
              {(settings?.defaultRewardPerOtp ?? 0.02).toFixed(2)}/OTP
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden bg-slate-900/50"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="h-full w-64 bg-slate-900 text-slate-200 flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-14 items-center justify-between px-5 border-b border-slate-800">
              <span className="text-base font-bold text-white">{t('brand')}</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                      active ? 'bg-teal-600/20 text-teal-300' : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean 56px Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="text-sm font-medium text-slate-500 truncate">
              <span>{t('brand')}</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="text-slate-900 font-semibold">{activeTitle}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>
            <PWAInstallButton compact />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewView
              summary={summary}
              settings={settings}
              recentOtps={otpLogs}
              onNavigate={navigate}
              onToggleBot={handleToggleBot}
              onSyncProvider={handleSyncProvider}
              busyAction={busyAction}
            />
          )}
          {activeTab === 'numbers' && (
            <NumbersView
              summary={summary}
              settings={settings}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}
          {activeTab === 'traffic' && (
            <TrafficView
              logs={otpLogs}
              summary={summary}
              settings={settings}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}
          {activeTab === 'users' && (
            <UsersWithdrawalsView
              users={users}
              withdrawals={withdrawals}
              settings={settings}
              onRefresh={refreshAll}
              onToast={showToast}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              onSettingsUpdated={(next) => {
                setSettings(next);
                refreshAll();
              }}
              onToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Toast Feedback */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-md ${
            toast.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-900'
              : 'border-teal-200 bg-white text-slate-900'
          }`}
        >
          {toast.message}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <DashboardShell />
    </I18nProvider>
  );
}
