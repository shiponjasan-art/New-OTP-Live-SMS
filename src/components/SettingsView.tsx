import React, { useEffect, useState } from 'react';
import { Copy, Play, RefreshCw, Save, Send, Square } from 'lucide-react';
import type { AuthHeaderMode, PublicSettings } from '../types';
import { api } from '../lib/api';
import { useI18n } from '../i18n';

interface SettingsViewProps {
  settings: PublicSettings | null;
  onSettingsUpdated: (next: PublicSettings) => void;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onSettingsUpdated,
  onToast,
}) => {
  const { t, lang } = useI18n();

  // Secret input fields (write-only; never pre-filled with stored plaintext secrets)
  const [botToken, setBotToken] = useState('');
  const [nexorApiKey, setNexorApiKey] = useState('');
  const [ivasmsApiKey, setIvasmsApiKey] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');

  // Operational fields
  const [adminChatId, setAdminChatId] = useState('');
  const [groupChatId, setGroupChatId] = useState('');
  const [channelChatId, setChannelChatId] = useState('');
  const [groupUrl, setGroupUrl] = useState('');
  const [channelUrl, setChannelUrl] = useState('');
  const [maskNumbersInPublic, setMaskNumbersInPublic] = useState(true);

  const [currencySymbol, setCurrencySymbol] = useState('৳');
  const [defaultRewardPerOtp, setDefaultRewardPerOtp] = useState('0.02');
  const [minWithdrawal, setMinWithdrawal] = useState('10');
  const [autoPollEnabled, setAutoPollEnabled] = useState(false);
  const [pollIntervalSeconds, setPollIntervalSeconds] = useState('20');

  const [nexorBaseUrl, setNexorBaseUrl] = useState('https://nexor-iprn.com');
  const [nexorEndpoint, setNexorEndpoint] = useState('/api/sms');
  const [nexorAuthMode, setNexorAuthMode] = useState<AuthHeaderMode>('bearer');
  const [nexorEnabled, setNexorEnabled] = useState(false);

  const [ivasmsBaseUrl, setIvasmsBaseUrl] = useState('https://www.ivasms.com');
  const [ivasmsEndpoint, setIvasmsEndpoint] = useState('/api/sms');
  const [ivasmsAuthMode, setIvasmsAuthMode] = useState<AuthHeaderMode>('bearer');
  const [ivasmsEnabled, setIvasmsEnabled] = useState(false);

  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setAdminChatId(settings.telegram.adminChatId);
    setGroupChatId(settings.telegram.groupChatId);
    setChannelChatId(settings.telegram.channelChatId);
    setGroupUrl(settings.telegram.groupUrl);
    setChannelUrl(settings.telegram.channelUrl);
    setMaskNumbersInPublic(settings.maskNumbersInPublic);
    setCurrencySymbol(settings.currencySymbol);
    setDefaultRewardPerOtp(String(settings.defaultRewardPerOtp));
    setMinWithdrawal(String(settings.minWithdrawal));
    setAutoPollEnabled(settings.autoPollEnabled);
    setPollIntervalSeconds(String(settings.pollIntervalSeconds));

    setNexorBaseUrl(settings.providers.nexor.baseUrl);
    setNexorEndpoint(settings.providers.nexor.endpointPath);
    setNexorAuthMode(settings.providers.nexor.authMode);
    setNexorEnabled(settings.providers.nexor.enabled);

    setIvasmsBaseUrl(settings.providers.ivasms.baseUrl);
    setIvasmsEndpoint(settings.providers.ivasms.endpointPath);
    setIvasmsAuthMode(settings.providers.ivasms.authMode);
    setIvasmsEnabled(settings.providers.ivasms.enabled);
  }, [settings]);

  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/webhook/otp` : '/api/webhook/otp';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await api.saveSettings({
        telegramBotToken: botToken || undefined,
        nexorApiKey: nexorApiKey || undefined,
        ivasmsApiKey: ivasmsApiKey || undefined,
        webhookSecret: webhookSecret || undefined,
        adminChatId,
        groupChatId,
        channelChatId,
        groupUrl,
        channelUrl,
        maskNumbersInPublic,
        currencySymbol,
        defaultRewardPerOtp: Number(defaultRewardPerOtp),
        minWithdrawal: Number(minWithdrawal),
        autoPollEnabled,
        pollIntervalSeconds: Number(pollIntervalSeconds),
        nexor: {
          baseUrl: nexorBaseUrl,
          endpointPath: nexorEndpoint,
          authMode: nexorAuthMode,
          enabled: nexorEnabled,
        },
        ivasms: {
          baseUrl: ivasmsBaseUrl,
          endpointPath: ivasmsEndpoint,
          authMode: ivasmsAuthMode,
          enabled: ivasmsEnabled,
        },
      });
      setBotToken('');
      setNexorApiKey('');
      setIvasmsApiKey('');
      setWebhookSecret('');
      onSettingsUpdated(updated);
      onToast(
        lang === 'bn' ? 'সেটিংস ও API কি নিরাপদে সার্ভারে সেভ হয়েছে' : 'Settings & API keys saved on server',
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTestBot = async () => {
    setBusyAction('test-bot');
    try {
      const res = await api.testTelegram();
      if (res.ok) {
        onToast(`Connected to @${res.username || res.firstName}`, 'success');
      } else {
        onToast(res.error || 'Bot connection failed', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Test failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestSend = async () => {
    setBusyAction('test-send');
    try {
      const res = await api.testSendTelegram();
      if (res.admin || res.group || res.channel) {
        onToast(
          `Test sent (Admin: ${res.admin ? 'OK' : '-'}, Group: ${res.group ? 'OK' : '-'}, Channel: ${res.channel ? 'OK' : '-'})`,
          'success'
        );
      } else {
        onToast(res.errors.join(', ') || 'No test messages delivered', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Test send failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleBot = async () => {
    setBusyAction('toggle-bot');
    try {
      if (settings?.telegram.pollingActive) {
        const res = await api.stopTelegramBot();
        onSettingsUpdated(res.settings);
        onToast(lang === 'bn' ? 'টেলিগ্রাম বট বন্ধ করা হয়েছে' : 'Telegram bot stopped', 'success');
      } else {
        const res = await api.startTelegramBot();
        onSettingsUpdated(res.settings);
        if (res.ok) {
          onToast(lang === 'bn' ? 'টেলিগ্রাম বট চালু হয়েছে' : 'Telegram bot started', 'success');
        } else {
          onToast(res.error || 'Could not start bot', 'error');
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Action failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncProvider = async (id: 'nexor' | 'ivasms') => {
    setBusyAction(`sync-${id}`);
    try {
      const res = await api.syncProvider(id);
      onSettingsUpdated(res.settings);
      if (res.ok) {
        onToast(
          `${id === 'nexor' ? 'Nexor-IPRN' : 'iVASMS'}: fetched ${res.fetched}, forwarded ${res.forwarded}`,
          'success'
        );
      } else {
        onToast(res.error || 'Sync failed', 'error');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Sync failed', 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const copyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      onToast(lang === 'bn' ? 'Webhook URL কপি হয়েছে' : 'Webhook URL copied', 'success');
    } catch {
      onToast('Copy failed', 'error');
    }
  };

  const botActive = Boolean(settings?.telegram.pollingActive);

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('settingsTitle')}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {lang === 'bn'
              ? 'API কি ও বট টোকেন শুধুমাত্র সার্ভারে রাখা হয় এবং ব্রাউজারে পুনরায় দেখানো হয় না।'
              : 'API keys and tokens remain server-side only and are never returned in plaintext to the browser.'}
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto disabled:opacity-60"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? t('saving') : t('saveSettings')}</span>
        </button>
      </div>

      {/* 1. Telegram Bot Settings */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'টেলিগ্রাম বট, গ্রুপ ও চ্যানেল' : 'Telegram Bot, Group & Channel'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {settings?.telegram.botTokenConfigured
                ? `${lang === 'bn' ? 'টোকেন সেট আছে' : 'Token configured'} (${settings.telegram.botUsername ? `@${settings.telegram.botUsername}` : settings.telegram.botTokenHint})`
                : lang === 'bn' ? 'টোকেন এখনো সেট করা হয়নি' : 'Bot token not configured yet'}
              {' · '}
              <span className={botActive ? 'text-teal-700 font-medium' : 'text-slate-500'}>
                {botActive ? t('botRunning') : t('botStopped')}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestBot}
              disabled={busyAction === 'test-bot' || !settings?.telegram.botTokenConfigured}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
            >
              {t('testConnection')}
            </button>
            <button
              type="button"
              onClick={handleTestSend}
              disabled={busyAction === 'test-send' || !settings?.telegram.botTokenConfigured}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
              <span>{t('sendTestMsg')}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleBot}
              disabled={busyAction === 'toggle-bot' || !settings?.telegram.botTokenConfigured}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-40 ${
                botActive
                  ? 'border border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                  : 'bg-teal-700 text-white hover:bg-teal-800'
              }`}
            >
              {botActive ? <Square className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              <span>{botActive ? t('stopBot') : t('startBot')}</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Telegram Bot API Token
            </label>
            <input
              type="password"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder={
                settings?.telegram.botTokenConfigured
                  ? `Saved (${settings.telegram.botTokenHint}) — leave blank to keep`
                  : 'Enter token from @BotFather'
              }
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Admin Chat ID
            </label>
            <input
              type="text"
              value={adminChatId}
              onChange={(e) => setAdminChatId(e.target.value)}
              placeholder="e.g. 1403334411"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Group Chat ID (for OTP broadcast)
            </label>
            <input
              type="text"
              value={groupChatId}
              onChange={(e) => setGroupChatId(e.target.value)}
              placeholder="e.g. @otpsmsf or -100..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Group Invite URL
            </label>
            <input
              type="url"
              value={groupUrl}
              onChange={(e) => setGroupUrl(e.target.value)}
              placeholder="https://t.me/otpsmsf"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Channel Chat ID (for OTP broadcast)
            </label>
            <input
              type="text"
              value={channelChatId}
              onChange={(e) => setChannelChatId(e.target.value)}
              placeholder="e.g. @otpnumbersms or -100..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Channel Invite URL
            </label>
            <input
              type="url"
              value={channelUrl}
              onChange={(e) => setChannelUrl(e.target.value)}
              placeholder="https://t.me/otpnumbersms"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={maskNumbersInPublic}
            onChange={(e) => setMaskNumbersInPublic(e.target.checked)}
          />
          <span>
            {lang === 'bn'
              ? 'গ্রুপ ও চ্যানেলে নাম্বার আংশিক হাইড করে দেখান (যেমন +88017****001)'
              : 'Mask phone numbers in public Group and Channel broadcasts (+88017****001)'}
          </span>
        </label>
      </section>

      {/* 2. SMS Provider APIs (Nexor-IPRN & iVASMS) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Nexor-IPRN */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Nexor-IPRN API</h2>
              <p className="text-xs text-slate-500">
                {settings?.providers.nexor.apiKeyConfigured
                  ? `Key saved (${settings.providers.nexor.apiKeyHint})`
                  : 'No API key saved'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSyncProvider('nexor')}
              disabled={busyAction === 'sync-nexor' || !settings?.providers.nexor.apiKeyConfigured}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${busyAction === 'sync-nexor' ? 'animate-spin' : ''}`} />
              <span>{t('syncNow')}</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">API Key</label>
            <input
              type="password"
              value={nexorApiKey}
              onChange={(e) => setNexorApiKey(e.target.value)}
              placeholder={
                settings?.providers.nexor.apiKeyConfigured
                  ? `Saved (${settings.providers.nexor.apiKeyHint}) — leave blank to keep`
                  : 'Paste Nexor-IPRN API key'
              }
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Base URL</label>
              <input
                type="url"
                value={nexorBaseUrl}
                onChange={(e) => setNexorBaseUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Endpoint Path</label>
              <input
                type="text"
                value={nexorEndpoint}
                onChange={(e) => setNexorEndpoint(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={nexorAuthMode}
              onChange={(e) => setNexorAuthMode(e.target.value as AuthHeaderMode)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="bearer">Authorization: Bearer</option>
              <option value="x-api-key">Header: X-API-Key</option>
              <option value="query-key">Query: ?api_key=</option>
              <option value="query-token">Query: ?token=</option>
            </select>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={nexorEnabled}
                onChange={(e) => setNexorEnabled(e.target.checked)}
              />
              <span>{lang === 'bn' ? 'অটো পোল চালু' : 'Enable polling'}</span>
            </label>
          </div>

          {settings?.providers.nexor.lastError && (
            <p className="text-xs text-rose-700">{settings.providers.nexor.lastError}</p>
          )}
        </section>

        {/* iVASMS */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">iVASMS API</h2>
              <p className="text-xs text-slate-500">
                {settings?.providers.ivasms.apiKeyConfigured
                  ? `Key saved (${settings.providers.ivasms.apiKeyHint})`
                  : 'No API key saved'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSyncProvider('ivasms')}
              disabled={busyAction === 'sync-ivasms' || !settings?.providers.ivasms.apiKeyConfigured}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${busyAction === 'sync-ivasms' ? 'animate-spin' : ''}`} />
              <span>{t('syncNow')}</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">API Key</label>
            <input
              type="password"
              value={ivasmsApiKey}
              onChange={(e) => setIvasmsApiKey(e.target.value)}
              placeholder={
                settings?.providers.ivasms.apiKeyConfigured
                  ? `Saved (${settings.providers.ivasms.apiKeyHint}) — leave blank to keep`
                  : 'Paste iVASMS API key'
              }
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Base URL</label>
              <input
                type="url"
                value={ivasmsBaseUrl}
                onChange={(e) => setIvasmsBaseUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Endpoint Path</label>
              <input
                type="text"
                value={ivasmsEndpoint}
                onChange={(e) => setIvasmsEndpoint(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              value={ivasmsAuthMode}
              onChange={(e) => setIvasmsAuthMode(e.target.value as AuthHeaderMode)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
            >
              <option value="bearer">Authorization: Bearer</option>
              <option value="x-api-key">Header: X-API-Key</option>
              <option value="query-key">Query: ?api_key=</option>
              <option value="query-token">Query: ?token=</option>
            </select>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={ivasmsEnabled}
                onChange={(e) => setIvasmsEnabled(e.target.checked)}
              />
              <span>{lang === 'bn' ? 'অটো পোল চালু' : 'Enable polling'}</span>
            </label>
          </div>

          {settings?.providers.ivasms.lastError && (
            <p className="text-xs text-rose-700">{settings.providers.ivasms.lastError}</p>
          )}
        </section>
      </div>

      {/* 3. Reward Rules & Inbound Webhook */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'bn' ? 'রিওয়ার্ড ও উইড্র নিয়ম' : 'Reward & Polling Rules'}
          </h2>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'কারেন্সি' : 'Currency'}
              </label>
              <input
                type="text"
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'প্রতি OTP' : 'Per OTP'}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={defaultRewardPerOtp}
                onChange={(e) => setDefaultRewardPerOtp(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মিনিমাম উইড্র' : 'Min WD'}
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={minWithdrawal}
                onChange={(e) => setMinWithdrawal(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={autoPollEnabled}
                onChange={(e) => setAutoPollEnabled(e.target.checked)}
              />
              <span>{lang === 'bn' ? 'ব্যাকগ্রাউন্ড অটো OTP সিঙ্ক চালু রাখুন' : 'Auto-poll enabled providers'}</span>
            </label>
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <span>{lang === 'bn' ? 'বিরতি (সেকেন্ড):' : 'Interval (sec):'}</span>
              <input
                type="number"
                min="10"
                max="300"
                value={pollIntervalSeconds}
                onChange={(e) => setPollIntervalSeconds(e.target.value)}
                className="w-16 rounded-lg border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-900"
              />
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'bn' ? 'ইনবাউন্ড OTP Webhook URL' : 'Inbound OTP Webhook URL'}
          </h2>
          <p className="text-xs text-slate-500">
            {lang === 'bn'
              ? 'যে কোনো SMS প্যানেল বা ফরওয়ার্ডার থেকে এই লিংকে POST করলেই OTP অটো টেলিগ্রামে যাবে:'
              : 'Point any SMS gateway webhook or forwarder to POST JSON here for instant Telegram forwarding:'}
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={webhookUrl}
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800"
            />
            <button
              type="button"
              onClick={copyWebhook}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </button>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'Webhook Secret (ঐচ্ছিক)' : 'Webhook Secret (optional)'}
            </label>
            <input
              type="password"
              value={webhookSecret}
              onChange={(e) => setWebhookSecret(e.target.value)}
              placeholder={
                settings?.webhook.secretConfigured
                  ? `Saved (${settings.webhook.secretHint}) — leave blank to keep`
                  : 'Optional X-Webhook-Secret value'
              }
              autoComplete="off"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
            />
          </div>
        </section>
      </div>
    </form>
  );
};
