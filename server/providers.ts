import dns from 'dns/promises';
import net from 'net';
import {
  emitEvent,
  extractOtpCode,
  getPreferences,
  getProviderRuntimeConfig,
  recordOtpArrival,
  setProviderStatus,
} from './store.ts';
import { forwardOtpToTelegram } from './telegram.ts';
import type { AuthHeaderMode, OtpLogRecord, ProviderId } from '../src/types.ts';

interface NormalizedSmsItem {
  phoneNumber: string;
  message: string;
  otpCode?: string;
  service?: string;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd')
    ) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return isPrivateOrBlockedIp(mapped);
    }
    return false;
  }
  return true;
}

export async function validateSafeProviderUrl(rawUrl: string): Promise<{ ok: true; url: URL } | { ok: false; error: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: 'Invalid provider URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Only HTTPS/HTTP provider URLs are allowed.' };
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === '0.0.0.0'
  ) {
    return { ok: false, error: 'Local/internal hostnames are blocked for security.' };
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      return { ok: false, error: 'Private/loopback IP addresses are blocked.' };
    }
    return { ok: true, url: parsed };
  }
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (records.length === 0) {
      return { ok: false, error: 'Hostname could not be resolved.' };
    }
    for (const rec of records) {
      if (isPrivateOrBlockedIp(rec.address)) {
        return { ok: false, error: 'Resolved IP belongs to a private/blocked network.' };
      }
    }
  } catch {
    return { ok: false, error: `Could not resolve hostname: ${hostname}` };
  }
  return { ok: true, url: parsed };
}

function buildProviderRequest(
  baseUrl: string,
  endpointPath: string,
  authMode: AuthHeaderMode,
  apiKey: string
): { url: string; headers: Record<string, string> } {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const url = new URL(`${cleanBase}${cleanPath}`);
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'OTP-Bridge/1.0',
  };

  if (apiKey) {
    if (authMode === 'bearer') {
      headers['Authorization'] = `Bearer ${apiKey}`;
    } else if (authMode === 'x-api-key') {
      headers['X-API-Key'] = apiKey;
    } else if (authMode === 'query-key') {
      url.searchParams.set('api_key', apiKey);
    } else if (authMode === 'query-token') {
      url.searchParams.set('token', apiKey);
    }
  }

  return { url: url.toString(), headers };
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
}

function extractSmsArray(payload: unknown): NormalizedSmsItem[] {
  let rows: unknown[] = [];
  if (Array.isArray(payload)) {
    rows = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidateKeys = ['otp_messages', 'messages', 'sms', 'data', 'results', 'items', 'records', 'list'];
    for (const k of candidateKeys) {
      if (Array.isArray(obj[k])) {
        rows = obj[k] as unknown[];
        break;
      }
      if (obj[k] && typeof obj[k] === 'object') {
        const nested = obj[k] as Record<string, unknown>;
        for (const nk of candidateKeys) {
          if (Array.isArray(nested[nk])) {
            rows = nested[nk] as unknown[];
            break;
          }
        }
        if (rows.length > 0) break;
      }
    }
  }

  const normalized: NormalizedSmsItem[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const item = row as Record<string, unknown>;
    const phoneNumber = pickString(item, [
      'phone_number',
      'number',
      'phone',
      'to',
      'msisdn',
      'recipient',
      'destination',
    ]);
    const message = pickString(item, [
      'otp_message',
      'message',
      'sms',
      'text',
      'body',
      'content',
      'msg',
    ]);
    const otpCode = pickString(item, ['otp_code', 'otp', 'code', 'pin']);
    const service = pickString(item, ['service', 'sender', 'from', 'cli', 'sid', 'app', 'range']);

    if (phoneNumber && (message || otpCode)) {
      normalized.push({
        phoneNumber,
        message: message || `OTP Code: ${otpCode}`,
        otpCode: otpCode || extractOtpCode(message) || undefined,
        service: service || 'SMS OTP',
      });
    }
  }
  return normalized;
}

export async function processOtpPipeline(input: {
  phoneNumber: string;
  message: string;
  otpCode?: string;
  service?: string;
  provider: ProviderId;
}): Promise<{ isDuplicate: boolean; log: OtpLogRecord }> {
  const { isDuplicate, log } = recordOtpArrival(input);
  if (isDuplicate) {
    return { isDuplicate: true, log };
  }
  await forwardOtpToTelegram(log);
  emitEvent({ type: 'otp', otp: log, timestamp: new Date().toISOString() });
  return { isDuplicate: false, log };
}

export async function syncProvider(id: 'nexor' | 'ivasms'): Promise<{
  ok: boolean;
  httpStatus?: number;
  fetched: number;
  forwarded: number;
  duplicates: number;
  error?: string;
}> {
  const cfg = getProviderRuntimeConfig(id);
  const now = new Date().toISOString();
  if (!cfg.apiKey) {
    const err = `${id === 'nexor' ? 'Nexor-IPRN' : 'iVASMS'} API key is not configured.`;
    setProviderStatus(id, { lastPollAt: now, lastStatus: 'missing_key', lastError: err });
    return { ok: false, fetched: 0, forwarded: 0, duplicates: 0, error: err };
  }

  const reqInfo = buildProviderRequest(cfg.baseUrl, cfg.endpointPath, cfg.authMode, cfg.apiKey);
  const urlCheck = await validateSafeProviderUrl(reqInfo.url);
  if (!urlCheck.ok) {
    setProviderStatus(id, { lastPollAt: now, lastStatus: 'blocked', lastError: urlCheck.error });
    return { ok: false, fetched: 0, forwarded: 0, duplicates: 0, error: urlCheck.error };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(urlCheck.url.toString(), {
      method: 'GET',
      headers: reqInfo.headers,
      redirect: 'manual',
      signal: controller.signal,
    });
    clearTimeout(timer);

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      const err = `HTTP ${res.status} (${res.statusText || 'request rejected'}). Verify API endpoint path & auth mode.`;
      setProviderStatus(id, { lastPollAt: now, lastStatus: `http_${res.status}`, lastError: err });
      return { ok: false, httpStatus: res.status, fetched: 0, forwarded: 0, duplicates: 0, error: err };
    }

    if (!contentType.includes('application/json')) {
      const err = `Endpoint returned ${contentType || 'non-JSON'} instead of JSON. Check the provider API endpoint path in Settings.`;
      setProviderStatus(id, { lastPollAt: now, lastStatus: 'non_json', lastError: err });
      return { ok: false, httpStatus: res.status, fetched: 0, forwarded: 0, duplicates: 0, error: err };
    }

    const json = await res.json();
    const items = extractSmsArray(json);
    let forwarded = 0;
    let duplicates = 0;

    for (const item of items) {
      const out = await processOtpPipeline({
        phoneNumber: item.phoneNumber,
        message: item.message,
        otpCode: item.otpCode,
        service: item.service,
        provider: id,
      });
      if (out.isDuplicate) duplicates++;
      else forwarded++;
    }

    setProviderStatus(id, {
      lastPollAt: now,
      lastStatus: 'ok',
      lastError: null,
      lastFetchedCount: items.length,
    });
    emitEvent({ type: 'state_changed', timestamp: now });
    return { ok: true, httpStatus: res.status, fetched: items.length, forwarded, duplicates };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Connection failed';
    setProviderStatus(id, { lastPollAt: now, lastStatus: 'error', lastError: msg });
    return { ok: false, fetched: 0, forwarded: 0, duplicates: 0, error: msg };
  }
}

// Background auto-poller
let pollTimer: ReturnType<typeof setInterval> | null = null;
let isPollingNow = false;

export function restartAutoPoller(): void {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  const prefs = getPreferences();
  if (!prefs.autoPollEnabled) return;

  const intervalMs = Math.max(10, Math.min(300, prefs.pollIntervalSeconds || 20)) * 1000;
  pollTimer = setInterval(async () => {
    if (isPollingNow) return;
    const latestPrefs = getPreferences();
    if (!latestPrefs.autoPollEnabled) return;
    isPollingNow = true;
    try {
      if (latestPrefs.nexor.enabled && getProviderRuntimeConfig('nexor').apiKey) {
        await syncProvider('nexor');
      }
      if (latestPrefs.ivasms.enabled && getProviderRuntimeConfig('ivasms').apiKey) {
        await syncProvider('ivasms');
      }
    } finally {
      isPollingNow = false;
    }
  }, intervalMs);
}
