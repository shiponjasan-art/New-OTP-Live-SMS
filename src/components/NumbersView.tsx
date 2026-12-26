import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DashboardSummary, PhoneNumberRecord, ProviderId, PublicSettings } from '../types';
import { api } from '../lib/api';
import { useI18n } from '../i18n';

interface NumbersViewProps {
  summary: DashboardSummary | null;
  settings: PublicSettings | null;
  onRefresh: () => Promise<void>;
  onToast: (message: string, type?: 'success' | 'error') => void;
}

export const NumbersView: React.FC<NumbersViewProps> = ({
  summary,
  settings,
  onRefresh,
  onToast,
}) => {
  const { t, lang } = useI18n();
  const sym = settings?.currencySymbol || '৳';
  const defaultRate = settings?.defaultRewardPerOtp ?? 0.02;

  // Create range state
  const [rangeName, setRangeName] = useState('');
  const [countryPrefix, setCountryPrefix] = useState('');
  const [rangeProvider, setRangeProvider] = useState<ProviderId>('nexor');
  const [rewardRate, setRewardRate] = useState(String(defaultRate));
  const [creatingRange, setCreatingRange] = useState(false);

  // Bulk import state
  const [selectedImportRangeId, setSelectedImportRangeId] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Inventory table state
  const [filterRangeId, setFilterRangeId] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [numbers, setNumbers] = useState<PhoneNumberRecord[]>([]);
  const [totalFiltered, setTotalFiltered] = useState(0);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const ranges = summary?.rangeStats || [];

  React.useEffect(() => {
    if (!selectedImportRangeId && ranges.length > 0) {
      setSelectedImportRangeId(ranges[0].id);
    }
  }, [ranges, selectedImportRangeId]);

  const loadNumbers = React.useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await api.getNumbers({
        rangeId: filterRangeId,
        status: filterStatus,
        search,
        limit: 200,
      });
      setNumbers(res.items);
      setTotalFiltered(res.total);
      setSelectedIds([]);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load numbers', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [filterRangeId, filterStatus, search, onToast]);

  React.useEffect(() => {
    loadNumbers();
  }, [loadNumbers]);

  // Live deduplication preview for textarea/file content
  const pastePreview = useMemo(() => {
    if (!pasteText.trim()) return { valid: 0, duplicates: 0, invalid: 0 };
    const tokens = pasteText.split(/[\r\n,;|\t]+/).map((s) => s.trim()).filter(Boolean);
    const seen = new Set<string>();
    let valid = 0;
    let duplicates = 0;
    let invalid = 0;
    for (const tok of tokens) {
      const digits = tok.replace(/[^\d]/g, '');
      if (digits.length < 7 || digits.length > 16) {
        invalid++;
      } else if (seen.has(digits)) {
        duplicates++;
      } else {
        seen.add(digits);
        valid++;
      }
    }
    return { valid, duplicates, invalid };
  }, [pasteText]);

  const handleCreateRange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rangeName.trim()) {
      onToast(lang === 'bn' ? 'রেঞ্জ নাম লিখুন' : 'Please enter a range name', 'error');
      return;
    }
    setCreatingRange(true);
    try {
      const created = await api.createRange({
        name: rangeName.trim(),
        countryPrefix: countryPrefix.trim(),
        provider: rangeProvider,
        rewardPerOtp: Number(rewardRate) || defaultRate,
      });
      setRangeName('');
      setCountryPrefix('');
      setSelectedImportRangeId(created.id);
      await onRefresh();
      onToast(lang === 'bn' ? 'রেঞ্জ তৈরি হয়েছে' : 'Range created', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create range', 'error');
    } finally {
      setCreatingRange(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onToast(lang === 'bn' ? 'ফাইল সাইজ ৫ MB এর কম হতে হবে' : 'File must be under 5 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setPasteText((prev) => (prev.trim() ? `${prev.trim()}\n${content}` : content));
      setUploadedFileName(file.name);
      onToast(
        lang === 'bn' ? `${file.name} লোড হয়েছে` : `Loaded ${file.name}`,
        'success'
      );
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedImportRangeId) {
      onToast(lang === 'bn' ? 'প্রথমে একটি রেঞ্জ তৈরি/সিলেক্ট করুন' : 'Create or select a range first', 'error');
      return;
    }
    if (!pasteText.trim()) {
      onToast(lang === 'bn' ? 'নাম্বার পেস্ট করুন বা .txt ফাইল আপলোড করুন' : 'Paste numbers or upload a .txt file', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await api.addNumbersBulk(selectedImportRangeId, pasteText);
      setPasteText('');
      setUploadedFileName('');
      await Promise.all([onRefresh(), loadNumbers()]);
      onToast(
        lang === 'bn'
          ? `${res.added} টি নাম্বার যোগ হয়েছে (ডুপ্লিকেট: ${res.duplicates}, ভুল: ${res.invalid})`
          : `Added ${res.added} numbers (duplicates: ${res.duplicates}, invalid: ${res.invalid})`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteRange = async (id: string, name: string) => {
    if (!window.confirm(lang === 'bn' ? `"${name}" রেঞ্জ ও এর সব নাম্বার মুছে ফেলবেন?` : `Delete range "${name}" and all its numbers?`)) {
      return;
    }
    try {
      await api.deleteRange(id);
      if (filterRangeId === id) setFilterRangeId('all');
      if (selectedImportRangeId === id) setSelectedImportRangeId('');
      await Promise.all([onRefresh(), loadNumbers()]);
      onToast(lang === 'bn' ? 'রেঞ্জ মুছে ফেলা হয়েছে' : 'Range deleted', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.length === 0) return;
    try {
      const res = await api.deleteNumbers(selectedIds);
      await Promise.all([onRefresh(), loadNumbers()]);
      onToast(
        lang === 'bn' ? `${res.removed} টি নাম্বার মুছে ফেলা হয়েছে` : `Removed ${res.removed} numbers`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const handleReleaseSingle = async (id: string) => {
    try {
      await api.releaseNumber(id);
      await Promise.all([onRefresh(), loadNumbers()]);
      onToast(lang === 'bn' ? 'নাম্বারটি আবার ফ্রি করা হয়েছে' : 'Number released back to pool', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Release failed', 'error');
    }
  };

  const handleReleaseAssigned = async () => {
    try {
      const res = await api.releaseAssignedByRange(filterRangeId);
      await Promise.all([onRefresh(), loadNumbers()]);
      onToast(
        lang === 'bn' ? `${res.released} টি নাম্বার ফ্রি করা হয়েছে` : `Released ${res.released} assigned numbers`,
        'success'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Release failed', 'error');
    }
  };

  const rangeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of ranges) map.set(r.id, r.name);
    return map;
  }, [ranges]);

  const statusLabel = (s: PhoneNumberRecord['status']) => {
    if (s === 'available') return { text: lang === 'bn' ? 'ফ্রি' : 'Available', cls: 'text-teal-700' };
    if (s === 'assigned') return { text: lang === 'bn' ? 'অ্যাসাইনড' : 'Assigned', cls: 'text-amber-700' };
    if (s === 'otp_received') return { text: lang === 'bn' ? 'OTP এসেছে' : 'OTP Received', cls: 'text-emerald-700' };
    return { text: lang === 'bn' ? 'মেয়াদোত্তীর্ণ' : 'Expired', cls: 'text-slate-500' };
  };

  const allChecked = numbers.length > 0 && selectedIds.length === numbers.length;

  const exportUrl = `/api/numbers/export?rangeId=${encodeURIComponent(filterRangeId)}&status=${encodeURIComponent(filterStatus)}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('numbersTitle')}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {lang === 'bn'
            ? 'রেঞ্জ তৈরি করুন এবং .txt ফাইল আপলোড বা নাম্বার পেস্ট করুন। যোগ করলেই টেলিগ্রাম বটের Get Number এ শো করবে।'
            : 'Create ranges and paste numbers or upload .txt files. Added numbers appear immediately under Get Number in Telegram.'}
        </p>
      </div>

      {/* Add Range + Import Numbers Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create Range Form */}
        <form
          onSubmit={handleCreateRange}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            {lang === 'bn' ? 'নতুন রেঞ্জ তৈরি করুন' : 'Create New Range'}
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {lang === 'bn' ? 'রেঞ্জ নেম (Range Name)' : 'Range Name'}
            </label>
            <input
              type="text"
              value={rangeName}
              onChange={(e) => setRangeName(e.target.value)}
              placeholder={lang === 'bn' ? 'যেমন: Bangladesh Robi, USA WhatsApp' : 'e.g. Bangladesh Robi, USA WhatsApp'}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {lang === 'bn' ? 'কান্ট্রি প্রিফিক্স' : 'Country Prefix'}
              </label>
              <input
                type="text"
                value={countryPrefix}
                onChange={(e) => setCountryPrefix(e.target.value)}
                placeholder="+880 / +1"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {lang === 'bn' ? `প্রতি OTP রেট (${sym})` : `Reward / OTP (${sym})`}
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={rewardRate}
                onChange={(e) => setRewardRate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {lang === 'bn' ? 'OTP প্রোভাইডার সার্ভার' : 'OTP Provider Server'}
            </label>
            <select
              value={rangeProvider}
              onChange={(e) => setRangeProvider(e.target.value as ProviderId)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="nexor">Nexor-IPRN (nexor-iprn.com)</option>
              <option value="ivasms">iVASMS (ivasms.com)</option>
              <option value="webhook">Webhook / Custom API</option>
              <option value="manual">Manual Forward</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={creatingRange}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creatingRange ? (lang === 'bn' ? 'তৈরি হচ্ছে...' : 'Creating...') : (lang === 'bn' ? 'রেঞ্জ যোগ করুন' : 'Add Range')}</span>
          </button>

          {ranges.length > 0 && (
            <div className="pt-3 border-t border-slate-100 space-y-2 max-h-48 overflow-y-auto">
              <div className="text-xs font-medium text-slate-500">
                {lang === 'bn' ? `মোট রেঞ্জ: ${ranges.length}` : `Saved Ranges: ${ranges.length}`}
              </div>
              {ranges.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between py-1.5 text-xs border-b border-slate-50 last:border-b-0"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-slate-800">{r.name}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="font-mono tabular-nums text-teal-700">{r.available}/{r.total}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteRange(r.id, r.name)}
                    className="text-slate-400 hover:text-rose-600 p-1 cursor-pointer"
                    aria-label={`Delete ${r.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </form>

        {/* Bulk Number Paste / .TXT File Upload */}
        <form
          onSubmit={handleImportSubmit}
          className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {lang === 'bn' ? 'নাম্বার পেস্ট বা টেক্সট ফাইল (.txt) আপলোড' : 'Paste Numbers or Upload .txt File'}
            </h2>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,text/plain"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{lang === 'bn' ? '.txt ফাইল নিন' : 'Upload .txt'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {lang === 'bn' ? 'কোন রেঞ্জে যোগ হবে' : 'Target Range'}
              </label>
              <select
                value={selectedImportRangeId}
                onChange={(e) => setSelectedImportRangeId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
              >
                {ranges.length === 0 ? (
                  <option value="">{lang === 'bn' ? 'প্রথমে রেঞ্জ তৈরি করুন' : 'Create a range first'}</option>
                ) : (
                  ranges.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.total})
                    </option>
                  ))
                )}
              </select>
            </div>
            {uploadedFileName && (
              <div className="flex items-end">
                <div className="text-xs text-teal-700 truncate pb-2.5">
                  {lang === 'bn' ? 'ফাইল লোড হয়েছে:' : 'Loaded file:'} {uploadedFileName}
                </div>
              </div>
            )}
          </div>

          <div>
            <textarea
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={8}
              placeholder={
                lang === 'bn'
                  ? 'প্রতি লাইনে একটি করে নাম্বার বসান:\n+8801711000001\n+8801711000002\n8801812000003'
                  : 'One phone number per line:\n+8801711000001\n+8801711000002\n8801812000003'
              }
              className="w-full rounded-lg border border-slate-300 bg-slate-50/50 px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
              <div>
                <span>{lang === 'bn' ? 'সঠিক' : 'Valid'}: <strong className="text-teal-700">{pastePreview.valid}</strong></span>
                <span className="mx-2 text-slate-300">·</span>
                <span>{lang === 'bn' ? 'ডুপ্লিকেট' : 'Duplicates'}: <strong>{pastePreview.duplicates}</strong></span>
                <span className="mx-2 text-slate-300">·</span>
                <span>{lang === 'bn' ? 'অবৈধ' : 'Invalid'}: <strong>{pastePreview.invalid}</strong></span>
              </div>
              {pasteText && (
                <button
                  type="button"
                  onClick={() => {
                    setPasteText('');
                    setUploadedFileName('');
                  }}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  {lang === 'bn' ? 'ক্লিয়ার' : 'Clear'}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="submit"
              disabled={importing || !selectedImportRangeId || pastePreview.valid === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-xs font-medium text-white hover:bg-teal-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                {importing
                  ? lang === 'bn' ? 'যোগ হচ্ছে...' : 'Importing...'
                  : lang === 'bn' ? `টেলিগ্রাম পুলে যোগ করুন (${pastePreview.valid})` : `Add to Telegram Pool (${pastePreview.valid})`}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Total Number List & Inventory Table */}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold text-slate-900 mr-1">
              {lang === 'bn' ? 'মোট নাম্বার লিস্ট' : 'Total Number List'}
            </h2>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {totalFiltered.toLocaleString()} / {(summary?.totalNumbers ?? 0).toLocaleString()}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{t('deleteSelected')} ({selectedIds.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleReleaseAssigned}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('releaseAssigned')}</span>
            </button>
            <a
              href={exportUrl}
              download="otp-numbers.txt"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('exportTxt')}</span>
            </a>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 border-b border-slate-100 px-4 py-3 bg-slate-50/40">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400"
            />
          </div>
          <select
            value={filterRangeId}
            onChange={(e) => setFilterRangeId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="all">{lang === 'bn' ? 'সব রেঞ্জ' : 'All Ranges'}</option>
            {ranges.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="all">{lang === 'bn' ? 'সব স্ট্যাটাস' : 'All Status'}</option>
            <option value="available">{lang === 'bn' ? 'ফ্রি' : 'Available'}</option>
            <option value="assigned">{lang === 'bn' ? 'অ্যাসাইনড' : 'Assigned'}</option>
            <option value="otp_received">{lang === 'bn' ? 'OTP এসেছে' : 'OTP Received'}</option>
          </select>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {loadingList ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading numbers...'}
            </div>
          ) : numbers.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-800">
                {lang === 'bn' ? 'কোনো নাম্বার পাওয়া যায়নি' : 'No numbers found'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {lang === 'bn'
                  ? 'উপরের ফর্ম থেকে একটি রেঞ্জ সিলেক্ট করে নাম্বার যোগ করুন।'
                  : 'Select a range above and paste numbers or upload a .txt file.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? numbers.map((n) => n.id) : [])
                      }
                      aria-label="Select all"
                    />
                  </th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'নাম্বার' : 'Number'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'রেঞ্জ' : 'Range'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'টেলিগ্রাম ইউজার' : 'Assigned User'}</th>
                  <th className="px-3 py-3 font-medium">{lang === 'bn' ? 'OTP কোড' : 'OTP Code'}</th>
                  <th className="px-3 py-3 text-right font-medium">{lang === 'bn' ? 'রিওয়ার্ড' : 'Reward'}</th>
                  <th className="px-4 py-3 text-right font-medium">{lang === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {numbers.map((n) => {
                  const st = statusLabel(n.status);
                  const checked = selectedIds.includes(n.id);
                  return (
                    <tr key={n.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, n.id] : prev.filter((id) => id !== n.id)
                            )
                          }
                          aria-label={`Select ${n.number}`}
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {n.number}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {rangeNameById.get(n.rangeId) || '—'}
                      </td>
                      <td className={`px-3 py-2.5 font-medium whitespace-nowrap ${st.cls}`}>
                        {st.text}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">
                        {n.assignedToUsername
                          ? `@${n.assignedToUsername}`
                          : n.assignedToTelegramId
                          ? String(n.assignedToTelegramId)
                          : '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-semibold tabular-nums text-teal-800">
                        {n.otpCode || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {n.rewardCredited > 0 ? `+${sym}${n.rewardCredited.toFixed(2)}` : `${sym}0.00`}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {n.status === 'assigned' && (
                          <button
                            type="button"
                            onClick={() => handleReleaseSingle(n.id)}
                            className="text-xs font-medium text-teal-700 hover:text-teal-800 cursor-pointer"
                          >
                            {lang === 'bn' ? 'ফ্রি করুন' : 'Release'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};
