import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  AuthHeaderMode,
  BotUser,
  DashboardSummary,
  NumberRange,
  OtpLogRecord,
  PhoneNumberRecord,
  ProviderId,
  PublicSettings,
  ServerEventPayload,
  WithdrawalRequest,
} from '../src/types.ts';

interface ProviderSecretState {
  baseUrl: string;
  endpointPath: string;
  authMode: AuthHeaderMode;
  enabled: boolean;
  apiKey: string;
  lastPollAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastFetchedCount: number;
}

export interface RuntimeSecrets {
  telegramBotToken: string;
  webhookSecret: string;
  providers: {
    nexor: string;
    ivasms: string;
  };
}

interface PersistedData {
  ranges: NumberRange[];
  numbers: PhoneNumberRecord[];
  users: Record<string, BotUser>;
  withdrawals: WithdrawalRequest[];
  otpLogs: OtpLogRecord[];
  preferences: {
    currencySymbol: string;
    defaultRewardPerOtp: number;
    minWithdrawal: number;
    maskNumbersInPublic: boolean;
    pollIntervalSeconds: number;
    autoPollEnabled: boolean;
    adminChatId: string;
    groupChatId: string;
    channelChatId: string;
    groupUrl: string;
    channelUrl: string;
    nexor: {
      baseUrl: string;
      endpointPath: string;
      authMode: AuthHeaderMode;
      enabled: boolean;
    };
    ivasms: {
      baseUrl: string;
      endpointPath: string;
      authMode: AuthHeaderMode;
      enabled: boolean;
    };
  };
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');

// Private API credentials stay strictly in process.env or runtime memory (never written to store.json).
const runtimeSecrets: RuntimeSecrets = {
  telegramBotToken: (process.env.TELEGRAM_BOT_TOKEN || '').trim(),
  webhookSecret: (process.env.OTP_WEBHOOK_SECRET || '').trim(),
  providers: {
    nexor: (process.env.NEXOR_API_KEY || '').trim(),
    ivasms: (process.env.IVASMS_API_KEY || '').trim(),
  },
};

export const botRuntimeState = {
  botUsername: null as string | null,
  pollingActive: false,
  lastError: null as string | null,
};

const defaultData = (): PersistedData => ({
  ranges: [],
  numbers: [],
  users: {},
  withdrawals: [],
  otpLogs: [],
  preferences: {
    currencySymbol: '৳',
    defaultRewardPerOtp: 0.02,
    minWithdrawal: 10,
    maskNumbersInPublic: true,
    pollIntervalSeconds: 20,
    autoPollEnabled: false,
    adminChatId: (process.env.TELEGRAM_CHAT_ID || '').trim(),
    groupChatId: (process.env.TELEGRAM_GROUP_CHAT_ID || '').trim(),
    channelChatId: (process.env.TELEGRAM_CHANNEL_CHAT_ID || '').trim(),
    groupUrl: (process.env.TELEGRAM_GROUP_URL || '').trim(),
    channelUrl: (process.env.TELEGRAM_CHANNEL_URL || '').trim(),
    nexor: {
      baseUrl: 'https://nexor-iprn.com',
      endpointPath: '/api/sms',
      authMode: 'bearer',
      enabled: false,
    },
    ivasms: {
      baseUrl: 'https://www.ivasms.com',
      endpointPath: '/api/sms',
      authMode: 'bearer',
      enabled: false,
    },
  },
});

const providerStatus = {
  nexor: {
    lastPollAt: null as string | null,
    lastStatus: null as string | null,
    lastError: null as string | null,
    lastFetchedCount: 0,
  },
  ivasms: {
    lastPollAt: null as string | null,
    lastStatus: null as string | null,
    lastError: null as string | null,
    lastFetchedCount: 0,
  },
};

let storeData: PersistedData = loadStore();

function loadStore(): PersistedData {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedData>;
      const base = defaultData();
      return {
        ranges: Array.isArray(parsed.ranges) ? parsed.ranges : [],
        numbers: Array.isArray(parsed.numbers) ? parsed.numbers : [],
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        withdrawals: Array.isArray(parsed.withdrawals) ? parsed.withdrawals : [],
        otpLogs: Array.isArray(parsed.otpLogs) ? parsed.otpLogs : [],
        preferences: {
          ...base.preferences,
          ...(parsed.preferences || {}),
          nexor: {
            ...base.preferences.nexor,
            ...(parsed.preferences?.nexor || {}),
          },
          ivasms: {
            ...base.preferences.ivasms,
            ...(parsed.preferences?.ivasms || {}),
          },
        },
      };
    }
  } catch {
    // Fall back to fresh empty store if corrupted
  }
  return defaultData();
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export function saveStore(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(DATA_FILE, JSON.stringify(storeData, null, 2), 'utf-8');
    } catch {
      // Non-fatal persistence warning
    }
  }, 150);
}

// SSE listeners
type EventListener = (event: ServerEventPayload) => void;
const listeners = new Set<EventListener>();

export function subscribeEvents(listener: EventListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitEvent(event: ServerEventPayload): void {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Ignore closed client listener
    }
  }
}

export function normalizePhone(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

export function formatDisplayPhone(raw: string): string {
  const digits = normalizePhone(raw);
  return digits ? `+${digits}` : raw.trim();
}

export function maskPhoneNumber(raw: string): string {
  const digits = normalizePhone(raw);
  if (digits.length <= 6) return `+${digits}`;
  const head = digits.slice(0, Math.min(5, digits.length - 4));
  const tail = digits.slice(-3);
  return `+${head}${'*'.repeat(Math.max(3, digits.length - head.length - 3))}${tail}`;
}

export function extractOtpCode(message: string): string | null {
  if (!message) return null;
  // Common OTP patterns: 123-456, 123456, 1234, etc.
  const keywordMatch = message.match(
    /(?:code|otp|pin|passcode|verification|verify|কোড)[:\s#-]*([0-9]{3}[-\s]?[0-9]{3}|[0-9]{4,8})/i
  );
  if (keywordMatch && keywordMatch[1]) {
    return keywordMatch[1].replace(/\s+/g, '');
  }
  const hyphenMatch = message.match(/\b([0-9]{3}-[0-9]{3})\b/);
  if (hyphenMatch) return hyphenMatch[1];
  const digitsMatch = message.match(/\b([0-9]{4,8})\b/);
  return digitsMatch ? digitsMatch[1] : null;
}

export function roundMoney(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function maskSecretHint(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 6) return '••••••';
  return `••••${secret.slice(-4)}`;
}

export function getSecrets(): RuntimeSecrets {
  return runtimeSecrets;
}

export function updateSecrets(patch: {
  telegramBotToken?: string;
  clearTelegramBotToken?: boolean;
  webhookSecret?: string;
  clearWebhookSecret?: boolean;
  nexorApiKey?: string;
  clearNexorApiKey?: boolean;
  ivasmsApiKey?: string;
  clearIvasmsApiKey?: boolean;
}): void {
  if (patch.clearTelegramBotToken) {
    runtimeSecrets.telegramBotToken = '';
  } else if (typeof patch.telegramBotToken === 'string' && patch.telegramBotToken.trim()) {
    runtimeSecrets.telegramBotToken = patch.telegramBotToken.trim();
  }

  if (patch.clearWebhookSecret) {
    runtimeSecrets.webhookSecret = '';
  } else if (typeof patch.webhookSecret === 'string' && patch.webhookSecret.trim()) {
    runtimeSecrets.webhookSecret = patch.webhookSecret.trim();
  }

  if (patch.clearNexorApiKey) {
    runtimeSecrets.providers.nexor = '';
  } else if (typeof patch.nexorApiKey === 'string' && patch.nexorApiKey.trim()) {
    runtimeSecrets.providers.nexor = patch.nexorApiKey.trim();
  }

  if (patch.clearIvasmsApiKey) {
    runtimeSecrets.providers.ivasms = '';
  } else if (typeof patch.ivasmsApiKey === 'string' && patch.ivasmsApiKey.trim()) {
    runtimeSecrets.providers.ivasms = patch.ivasmsApiKey.trim();
  }
}

export function getProviderRuntimeConfig(id: 'nexor' | 'ivasms'): ProviderSecretState {
  const pref = storeData.preferences[id];
  const st = providerStatus[id];
  return {
    baseUrl: pref.baseUrl,
    endpointPath: pref.endpointPath,
    authMode: pref.authMode,
    enabled: pref.enabled,
    apiKey: runtimeSecrets.providers[id],
    lastPollAt: st.lastPollAt,
    lastStatus: st.lastStatus,
    lastError: st.lastError,
    lastFetchedCount: st.lastFetchedCount,
  };
}

export function setProviderStatus(
  id: 'nexor' | 'ivasms',
  update: Partial<{
    lastPollAt: string | null;
    lastStatus: string | null;
    lastError: string | null;
    lastFetchedCount: number;
  }>
): void {
  providerStatus[id] = { ...providerStatus[id], ...update };
}

export function getPreferences() {
  return storeData.preferences;
}

export function updatePreferences(patch: Partial<PersistedData['preferences']>): void {
  storeData.preferences = {
    ...storeData.preferences,
    ...patch,
    nexor: {
      ...storeData.preferences.nexor,
      ...(patch.nexor || {}),
    },
    ivasms: {
      ...storeData.preferences.ivasms,
      ...(patch.ivasms || {}),
    },
  };
  saveStore();
  emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
}

export function getPublicSettings(): PublicSettings {
  const p = storeData.preferences;
  return {
    currencySymbol: p.currencySymbol,
    defaultRewardPerOtp: p.defaultRewardPerOtp,
    minWithdrawal: p.minWithdrawal,
    maskNumbersInPublic: p.maskNumbersInPublic,
    pollIntervalSeconds: p.pollIntervalSeconds,
    autoPollEnabled: p.autoPollEnabled,
    telegram: {
      botTokenConfigured: Boolean(runtimeSecrets.telegramBotToken),
      botTokenHint: maskSecretHint(runtimeSecrets.telegramBotToken),
      botUsername: botRuntimeState.botUsername,
      adminChatId: p.adminChatId,
      groupChatId: p.groupChatId,
      channelChatId: p.channelChatId,
      groupUrl: p.groupUrl,
      channelUrl: p.channelUrl,
      pollingActive: botRuntimeState.pollingActive,
      lastError: botRuntimeState.lastError,
    },
    webhook: {
      secretConfigured: Boolean(runtimeSecrets.webhookSecret),
      secretHint: maskSecretHint(runtimeSecrets.webhookSecret),
    },
    providers: {
      nexor: {
        id: 'nexor',
        name: 'Nexor-IPRN',
        baseUrl: p.nexor.baseUrl,
        endpointPath: p.nexor.endpointPath,
        authMode: p.nexor.authMode,
        enabled: p.nexor.enabled,
        apiKeyConfigured: Boolean(runtimeSecrets.providers.nexor),
        apiKeyHint: maskSecretHint(runtimeSecrets.providers.nexor),
        ...providerStatus.nexor,
      },
      ivasms: {
        id: 'ivasms',
        name: 'iVASMS',
        baseUrl: p.ivasms.baseUrl,
        endpointPath: p.ivasms.endpointPath,
        authMode: p.ivasms.authMode,
        enabled: p.ivasms.enabled,
        apiKeyConfigured: Boolean(runtimeSecrets.providers.ivasms),
        apiKeyHint: maskSecretHint(runtimeSecrets.providers.ivasms),
        ...providerStatus.ivasms,
      },
    },
  };
}

// Ranges
export function listRanges(): NumberRange[] {
  return [...storeData.ranges];
}

export function getRangeById(id: string): NumberRange | undefined {
  return storeData.ranges.find((r) => r.id === id);
}

export function createRange(input: {
  name: string;
  countryPrefix?: string;
  provider?: ProviderId;
  rewardPerOtp?: number;
}): NumberRange {
  const range: NumberRange = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    countryPrefix: (input.countryPrefix || '').trim(),
    provider: input.provider || 'nexor',
    rewardPerOtp:
      typeof input.rewardPerOtp === 'number' && input.rewardPerOtp >= 0
        ? roundMoney(input.rewardPerOtp)
        : storeData.preferences.defaultRewardPerOtp,
    createdAt: new Date().toISOString(),
  };
  storeData.ranges.unshift(range);
  saveStore();
  emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
  return range;
}

export function updateRange(
  id: string,
  patch: Partial<Pick<NumberRange, 'name' | 'countryPrefix' | 'provider' | 'rewardPerOtp'>>
): NumberRange | null {
  const target = storeData.ranges.find((r) => r.id === id);
  if (!target) return null;
  if (typeof patch.name === 'string' && patch.name.trim()) target.name = patch.name.trim();
  if (typeof patch.countryPrefix === 'string') target.countryPrefix = patch.countryPrefix.trim();
  if (patch.provider) target.provider = patch.provider;
  if (typeof patch.rewardPerOtp === 'number' && patch.rewardPerOtp >= 0) {
    target.rewardPerOtp = roundMoney(patch.rewardPerOtp);
  }
  saveStore();
  emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
  return target;
}

export function deleteRange(id: string): boolean {
  const before = storeData.ranges.length;
  storeData.ranges = storeData.ranges.filter((r) => r.id !== id);
  storeData.numbers = storeData.numbers.filter((n) => n.rangeId !== id);
  if (storeData.ranges.length !== before) {
    saveStore();
    emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
    return true;
  }
  return false;
}

// Numbers
export function listNumbers(filters?: {
  rangeId?: string;
  status?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): { items: PhoneNumberRecord[]; total: number } {
  let list = storeData.numbers;
  if (filters?.rangeId && filters.rangeId !== 'all') {
    list = list.filter((n) => n.rangeId === filters.rangeId);
  }
  if (filters?.status && filters.status !== 'all') {
    list = list.filter((n) => n.status === filters.status);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    const qDigits = normalizePhone(q);
    list = list.filter(
      (n) =>
        n.number.toLowerCase().includes(q) ||
        (qDigits && n.normalizedNumber.includes(qDigits)) ||
        (n.otpCode && n.otpCode.toLowerCase().includes(q)) ||
        (n.assignedToUsername && n.assignedToUsername.toLowerCase().includes(q))
    );
  }
  const total = list.length;
  const offset = Math.max(0, filters?.offset ?? 0);
  const limit = Math.min(500, Math.max(1, filters?.limit ?? 100));
  return {
    items: list.slice(offset, offset + limit),
    total,
  };
}

export function addNumbersBulk(
  rangeId: string,
  rawLines: string[]
): { added: number; duplicates: number; invalid: number; totalInRange: number } {
  const existing = new Set(storeData.numbers.map((n) => n.normalizedNumber));
  let added = 0;
  let duplicates = 0;
  let invalid = 0;
  const now = new Date().toISOString();

  for (const token of rawLines) {
    const trimmed = token.trim();
    if (!trimmed) continue;
    const digits = normalizePhone(trimmed);
    if (digits.length < 7 || digits.length > 16) {
      invalid++;
      continue;
    }
    if (existing.has(digits)) {
      duplicates++;
      continue;
    }
    existing.add(digits);
    storeData.numbers.unshift({
      id: crypto.randomUUID(),
      number: `+${digits}`,
      normalizedNumber: digits,
      rangeId,
      status: 'available',
      assignedToTelegramId: null,
      assignedToUsername: null,
      assignedAt: null,
      otpCode: null,
      otpMessage: null,
      otpService: null,
      otpReceivedAt: null,
      rewardCredited: 0,
      createdAt: now,
    });
    added++;
  }

  saveStore();
  emitEvent({ type: 'state_changed', timestamp: now });
  const totalInRange = storeData.numbers.filter((n) => n.rangeId === rangeId).length;
  return { added, duplicates, invalid, totalInRange };
}

export function deleteNumbers(ids: string[]): number {
  const set = new Set(ids);
  const before = storeData.numbers.length;
  storeData.numbers = storeData.numbers.filter((n) => !set.has(n.id));
  const removed = before - storeData.numbers.length;
  if (removed > 0) {
    saveStore();
    emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
  }
  return removed;
}

export function releaseNumber(id: string): PhoneNumberRecord | null {
  const rec = storeData.numbers.find((n) => n.id === id);
  if (!rec) return null;
  if (rec.status === 'otp_received') return rec;
  rec.status = 'available';
  rec.assignedToTelegramId = null;
  rec.assignedToUsername = null;
  rec.assignedAt = null;
  saveStore();
  emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
  return rec;
}

export function releaseAssignedByRange(rangeId?: string): number {
  let count = 0;
  for (const rec of storeData.numbers) {
    if (rec.status === 'assigned' && (!rangeId || rangeId === 'all' || rec.rangeId === rangeId)) {
      rec.status = 'available';
      rec.assignedToTelegramId = null;
      rec.assignedToUsername = null;
      rec.assignedAt = null;
      count++;
    }
  }
  if (count > 0) {
    saveStore();
    emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
  }
  return count;
}

export function getNumbersForExport(rangeId?: string, status?: string): PhoneNumberRecord[] {
  return storeData.numbers.filter((n) => {
    if (rangeId && rangeId !== 'all' && n.rangeId !== rangeId) return false;
    if (status && status !== 'all' && n.status !== status) return false;
    return true;
  });
}

// Bot Users
export function upsertBotUser(info: {
  telegramId: number;
  username?: string;
  firstName?: string;
}): BotUser {
  const key = String(info.telegramId);
  const now = new Date().toISOString();
  let user = storeData.users[key];
  if (!user) {
    user = {
      telegramId: info.telegramId,
      username: info.username || '',
      firstName: info.firstName || 'User',
      balance: 0,
      totalEarned: 0,
      totalWithdrawn: 0,
      numbersTaken: 0,
      otpsReceived: 0,
      lastActiveAt: now,
      createdAt: now,
      pendingWithdrawStep: null,
    };
    storeData.users[key] = user;
  } else {
    if (info.username !== undefined) user.username = info.username;
    if (info.firstName !== undefined) user.firstName = info.firstName;
    user.lastActiveAt = now;
  }
  saveStore();
  return user;
}

export function getBotUser(telegramId: number): BotUser | undefined {
  return storeData.users[String(telegramId)];
}

export function listBotUsers(): BotUser[] {
  return Object.values(storeData.users).sort(
    (a, b) => new Date(b.lastActiveAt).getTime() - new Date(a.lastActiveAt).getTime()
  );
}

export function adjustUserBalance(telegramId: number, delta: number): BotUser | null {
  const user = storeData.users[String(telegramId)];
  if (!user) return null;
  user.balance = roundMoney(Math.max(0, user.balance + delta));
  if (delta > 0) {
    user.totalEarned = roundMoney(user.totalEarned + delta);
  }
  saveStore();
  emitEvent({ type: 'state_changed', timestamp: new Date().toISOString() });
  return user;
}

export function assignNextNumberFromRange(
  rangeId: string,
  userInfo: { telegramId: number; username?: string; firstName?: string }
): { number: PhoneNumberRecord; range: NumberRange; user: BotUser } | null {
  const res = assignNextNumbersFromRange(rangeId, userInfo, 1);
  if (!res || res.numbers.length === 0) return null;
  return { number: res.numbers[0], range: res.range, user: res.user };
}

export function assignNextNumbersFromRange(
  rangeId: string,
  userInfo: { telegramId: number; username?: string; firstName?: string },
  count = 3
): { numbers: PhoneNumberRecord[]; range: NumberRange; user: BotUser } | null {
  const range = getRangeById(rangeId);
  if (!range) return null;
  const maxCount = Math.max(1, Math.min(20, Math.floor(count)));
  const available = storeData.numbers
    .filter((n) => n.rangeId === rangeId && n.status === 'available')
    .slice(0, maxCount);
  if (available.length === 0) return null;

  const user = upsertBotUser(userInfo);
  const now = new Date().toISOString();
  for (const item of available) {
    item.status = 'assigned';
    item.assignedToTelegramId = user.telegramId;
    item.assignedToUsername = user.username || user.firstName;
    item.assignedAt = now;
  }
  user.numbersTaken += available.length;
  user.lastActiveAt = now;

  saveStore();
  emitEvent({ type: 'state_changed', timestamp: now });
  return { numbers: available, range, user };
}

// Record OTP arrival (strict reward ONLY when valid OTP code arrives!)
export function recordOtpArrival(input: {
  phoneNumber: string;
  message: string;
  otpCode?: string;
  service?: string;
  provider: ProviderId;
}): { isDuplicate: boolean; log: OtpLogRecord; matchedNumber: PhoneNumberRecord | null } {
  const normalized = normalizePhone(input.phoneNumber);
  const code = (input.otpCode || extractOtpCode(input.message) || '').trim();

  // Check duplicate (same number + same OTP code within last 24h)
  const existingDup = storeData.otpLogs.find(
    (entry) =>
      normalizePhone(entry.number) === normalized &&
      code !== '' &&
      entry.otpCode === code &&
      Date.now() - new Date(entry.createdAt).getTime() < 24 * 60 * 60 * 1000
  );
  if (existingDup) {
    return { isDuplicate: true, log: existingDup, matchedNumber: null };
  }

  // Match number record (exact digits match, or suffix match >= 9 digits)
  let matched = storeData.numbers.find((n) => n.normalizedNumber === normalized) || null;
  if (!matched && normalized.length >= 9) {
    const tail = normalized.slice(-9);
    matched = storeData.numbers.find((n) => n.normalizedNumber.endsWith(tail)) || null;
  }

  const range = matched ? getRangeById(matched.rangeId) : undefined;
  const rewardRate = range ? range.rewardPerOtp : storeData.preferences.defaultRewardPerOtp;
  const now = new Date().toISOString();

  // Strict rule: Reward credited ONLY if OTP code is present AND matched to a Telegram user AND not previously rewarded
  let credited = 0;
  let assignedId: number | null = null;
  let assignedName: string | null = null;

  if (matched) {
    assignedId = matched.assignedToTelegramId;
    assignedName = matched.assignedToUsername;
    if (code) {
      if (assignedId !== null && matched.rewardCredited === 0) {
        const user = storeData.users[String(assignedId)];
        if (user) {
          credited = roundMoney(rewardRate);
          user.balance = roundMoney(user.balance + credited);
          user.totalEarned = roundMoney(user.totalEarned + credited);
          user.otpsReceived += 1;
          user.lastActiveAt = now;
        }
      }
      matched.status = 'otp_received';
      matched.otpCode = code;
      matched.otpMessage = input.message;
      matched.otpService = input.service || 'OTP';
      matched.otpReceivedAt = now;
      matched.rewardCredited = roundMoney(matched.rewardCredited + credited);
    }
  }

  const log: OtpLogRecord = {
    id: crypto.randomUUID(),
    number: matched ? matched.number : formatDisplayPhone(input.phoneNumber),
    maskedNumber: maskPhoneNumber(matched ? matched.number : input.phoneNumber),
    rangeId: range?.id || null,
    rangeName: range?.name || 'Unassigned',
    provider: input.provider,
    service: (input.service || 'SMS OTP').trim(),
    otpCode: code,
    message: input.message.trim(),
    assignedToTelegramId: assignedId,
    assignedToUsername: assignedName,
    rewardCredited: credited,
    forwardedToUser: false,
    forwardedToGroup: false,
    forwardedToChannel: false,
    createdAt: now,
  };

  storeData.otpLogs.unshift(log);
  if (storeData.otpLogs.length > 1000) {
    storeData.otpLogs = storeData.otpLogs.slice(0, 1000);
  }

  saveStore();
  return { isDuplicate: false, log, matchedNumber: matched };
}

export function updateOtpForwardFlags(
  logId: string,
  flags: { user?: boolean; group?: boolean; channel?: boolean }
): void {
  const entry = storeData.otpLogs.find((l) => l.id === logId);
  if (!entry) return;
  if (flags.user !== undefined) entry.forwardedToUser = flags.user;
  if (flags.group !== undefined) entry.forwardedToGroup = flags.group;
  if (flags.channel !== undefined) entry.forwardedToChannel = flags.channel;
  saveStore();
}

export function listOtpLogs(filters?: {
  rangeId?: string;
  provider?: string;
  search?: string;
  limit?: number;
}): OtpLogRecord[] {
  let list = storeData.otpLogs;
  if (filters?.rangeId && filters.rangeId !== 'all') {
    list = list.filter((l) => l.rangeId === filters.rangeId);
  }
  if (filters?.provider && filters.provider !== 'all') {
    list = list.filter((l) => l.provider === filters.provider);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    list = list.filter(
      (l) =>
        l.number.toLowerCase().includes(q) ||
        l.otpCode.toLowerCase().includes(q) ||
        l.service.toLowerCase().includes(q) ||
        l.rangeName.toLowerCase().includes(q) ||
        l.message.toLowerCase().includes(q)
    );
  }
  const limit = Math.min(300, Math.max(1, filters?.limit ?? 100));
  return list.slice(0, limit);
}

// Withdrawals
export function listWithdrawals(status?: string): WithdrawalRequest[] {
  let list = storeData.withdrawals;
  if (status && status !== 'all') {
    list = list.filter((w) => w.status === status);
  }
  return list;
}

export function createWithdrawalRequest(input: {
  telegramId: number;
  method: string;
  accountNumber: string;
  amount: number;
}): { ok: true; request: WithdrawalRequest } | { ok: false; error: string } {
  const user = getBotUser(input.telegramId);
  if (!user) {
    return { ok: false, error: 'User account not found.' };
  }
  const amount = roundMoney(input.amount);
  const minW = storeData.preferences.minWithdrawal;
  if (!Number.isFinite(amount) || amount < minW) {
    return {
      ok: false,
      error: `Minimum withdrawal is ${storeData.preferences.currencySymbol}${minW.toFixed(2)}.`,
    };
  }
  if (amount > user.balance) {
    return {
      ok: false,
      error: `Insufficient balance (${storeData.preferences.currencySymbol}${user.balance.toFixed(2)}).`,
    };
  }

  user.balance = roundMoney(user.balance - amount);
  user.pendingWithdrawStep = null;

  const request: WithdrawalRequest = {
    id: crypto.randomUUID(),
    telegramId: user.telegramId,
    username: user.username,
    firstName: user.firstName,
    method: input.method.trim(),
    accountNumber: input.accountNumber.trim(),
    amount,
    status: 'pending',
    createdAt: new Date().toISOString(),
    processedAt: null,
  };
  storeData.withdrawals.unshift(request);
  saveStore();
  emitEvent({ type: 'withdrawal', withdrawal: request, timestamp: new Date().toISOString() });
  return { ok: true, request };
}

export function processWithdrawal(
  id: string,
  action: 'approved' | 'rejected',
  adminNote?: string
): WithdrawalRequest | null {
  const req = storeData.withdrawals.find((w) => w.id === id);
  if (!req || req.status !== 'pending') return null;
  const user = storeData.users[String(req.telegramId)];

  req.status = action;
  req.adminNote = (adminNote || '').trim() || undefined;
  req.processedAt = new Date().toISOString();

  if (user) {
    if (action === 'approved') {
      user.totalWithdrawn = roundMoney(user.totalWithdrawn + req.amount);
    } else if (action === 'rejected') {
      // Refund reserved amount back to balance
      user.balance = roundMoney(user.balance + req.amount);
    }
  }

  saveStore();
  emitEvent({ type: 'withdrawal', withdrawal: req, timestamp: new Date().toISOString() });
  return req;
}

export function getDashboardSummary(): DashboardSummary {
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayMs = todayStart.getTime();

  const rangeMap = new Map<
    string,
    { total: number; available: number; assigned: number; otpReceived: number }
  >();
  for (const r of storeData.ranges) {
    rangeMap.set(r.id, { total: 0, available: 0, assigned: 0, otpReceived: 0 });
  }

  let availableNumbers = 0;
  let assignedNumbers = 0;
  let otpReceivedNumbers = 0;

  for (const n of storeData.numbers) {
    const stat = rangeMap.get(n.rangeId);
    if (stat) stat.total++;
    if (n.status === 'available') {
      availableNumbers++;
      if (stat) stat.available++;
    } else if (n.status === 'assigned') {
      assignedNumbers++;
      if (stat) stat.assigned++;
    } else if (n.status === 'otp_received') {
      otpReceivedNumbers++;
      if (stat) stat.otpReceived++;
    }
  }

  const users = Object.values(storeData.users);
  const totalBalanceLiability = roundMoney(users.reduce((acc, u) => acc + u.balance, 0));
  const totalEarnedAllTime = roundMoney(users.reduce((acc, u) => acc + u.totalEarned, 0));
  const totalWithdrawn = roundMoney(users.reduce((acc, u) => acc + u.totalWithdrawn, 0));

  const pendingWithdrawals = storeData.withdrawals.filter((w) => w.status === 'pending');
  const pendingWithdrawalsAmount = roundMoney(
    pendingWithdrawals.reduce((acc, w) => acc + w.amount, 0)
  );

  const otpsToday = storeData.otpLogs.filter(
    (l) => l.otpCode && new Date(l.createdAt).getTime() >= todayMs
  ).length;

  return {
    totalRanges: storeData.ranges.length,
    totalNumbers: storeData.numbers.length,
    availableNumbers,
    assignedNumbers,
    otpReceivedNumbers,
    totalOtpsForwarded: storeData.otpLogs.length,
    otpsToday,
    totalUsers: users.length,
    totalBalanceLiability,
    totalEarnedAllTime,
    totalWithdrawn,
    pendingWithdrawalsCount: pendingWithdrawals.length,
    pendingWithdrawalsAmount,
    rangeStats: storeData.ranges.map((r) => ({
      ...r,
      ...(rangeMap.get(r.id) || { total: 0, available: 0, assigned: 0, otpReceived: 0 }),
    })),
  };
}
