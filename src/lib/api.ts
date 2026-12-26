import type {
  BotUser,
  DashboardSummary,
  NumberRange,
  OtpLogRecord,
  PhoneNumberRecord,
  ProviderId,
  PublicSettings,
  WithdrawalRequest,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getSummary: () => requestJson<DashboardSummary>('/api/summary'),
  getRanges: () => requestJson<DashboardSummary['rangeStats']>('/api/ranges'),
  createRange: (body: {
    name: string;
    countryPrefix?: string;
    provider?: ProviderId;
    rewardPerOtp?: number;
  }) => requestJson<NumberRange>('/api/ranges', { method: 'POST', body: JSON.stringify(body) }),
  deleteRange: (id: string) =>
    requestJson<{ ok: boolean }>(`/api/ranges/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getNumbers: (params: {
    rangeId?: string;
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.rangeId) qs.set('rangeId', params.rangeId);
    if (params.status) qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.offset) qs.set('offset', String(params.offset));
    return requestJson<{ items: PhoneNumberRecord[]; total: number }>(`/api/numbers?${qs.toString()}`);
  },
  addNumbersBulk: (rangeId: string, text: string) =>
    requestJson<{ added: number; duplicates: number; invalid: number; totalInRange: number }>(
      '/api/numbers/bulk',
      { method: 'POST', body: JSON.stringify({ rangeId, text }) }
    ),
  releaseNumber: (id: string) =>
    requestJson<PhoneNumberRecord>(`/api/numbers/${encodeURIComponent(id)}/release`, {
      method: 'POST',
    }),
  releaseAssignedByRange: (rangeId?: string) =>
    requestJson<{ released: number }>('/api/numbers/release-assigned', {
      method: 'POST',
      body: JSON.stringify({ rangeId }),
    }),
  deleteNumbers: (ids: string[]) =>
    requestJson<{ removed: number }>('/api/numbers/delete', {
      method: 'POST',
      body: JSON.stringify({ ids }),
    }),

  getOtpLogs: (params?: { rangeId?: string; provider?: string; search?: string; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.rangeId) qs.set('rangeId', params.rangeId);
    if (params?.provider) qs.set('provider', params.provider);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    return requestJson<OtpLogRecord[]>(`/api/otp-logs?${qs.toString()}`);
  },
  forwardOtpManual: (body: {
    phoneNumber: string;
    otpCode?: string;
    message?: string;
    service?: string;
  }) =>
    requestJson<{ isDuplicate: boolean; log: OtpLogRecord }>('/api/otp/forward', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getUsers: () => requestJson<BotUser[]>('/api/users'),
  adjustUserBalance: (telegramId: number, delta: number) =>
    requestJson<BotUser>(`/api/users/${telegramId}/adjust`, {
      method: 'POST',
      body: JSON.stringify({ delta }),
    }),

  getWithdrawals: (status?: string) => {
    const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return requestJson<WithdrawalRequest[]>(`/api/withdrawals${qs}`);
  },
  processWithdrawal: (id: string, action: 'approved' | 'rejected', note?: string) =>
    requestJson<WithdrawalRequest>(`/api/withdrawals/${encodeURIComponent(id)}/process`, {
      method: 'POST',
      body: JSON.stringify({ action, note }),
    }),

  getSettings: () => requestJson<PublicSettings>('/api/settings'),
  saveSettings: (payload: Record<string, unknown>) =>
    requestJson<PublicSettings>('/api/settings', { method: 'POST', body: JSON.stringify(payload) }),
  testTelegram: () =>
    requestJson<{ ok: boolean; username?: string; firstName?: string; error?: string }>(
      '/api/telegram/test',
      { method: 'POST' }
    ),
  testSendTelegram: () =>
    requestJson<{ admin: boolean; group: boolean; channel: boolean; errors: string[] }>(
      '/api/telegram/test-send',
      { method: 'POST' }
    ),
  startTelegramBot: () =>
    requestJson<{ ok: boolean; error?: string; settings: PublicSettings }>('/api/telegram/start', {
      method: 'POST',
    }),
  stopTelegramBot: () =>
    requestJson<{ ok: boolean; settings: PublicSettings }>('/api/telegram/stop', {
      method: 'POST',
    }),
  syncProvider: (id: 'nexor' | 'ivasms') =>
    requestJson<{
      ok: boolean;
      httpStatus?: number;
      fetched: number;
      forwarded: number;
      duplicates: number;
      error?: string;
      settings: PublicSettings;
    }>(`/api/providers/${id}/sync`, { method: 'POST' }),
};
