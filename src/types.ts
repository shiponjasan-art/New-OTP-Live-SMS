export type NumberStatus = 'available' | 'assigned' | 'otp_received' | 'expired';

export type ProviderId = 'nexor' | 'ivasms' | 'custom' | 'webhook' | 'manual';

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export type AuthHeaderMode = 'bearer' | 'x-api-key' | 'query-key' | 'query-token';

export interface NumberRange {
  id: string;
  name: string;
  countryPrefix: string;
  provider: ProviderId;
  rewardPerOtp: number;
  createdAt: string;
}

export interface PhoneNumberRecord {
  id: string;
  number: string;
  normalizedNumber: string;
  rangeId: string;
  status: NumberStatus;
  assignedToTelegramId: number | null;
  assignedToUsername: string | null;
  assignedAt: string | null;
  otpCode: string | null;
  otpMessage: string | null;
  otpService: string | null;
  otpReceivedAt: string | null;
  rewardCredited: number;
  createdAt: string;
}

export interface BotUser {
  telegramId: number;
  username: string;
  firstName: string;
  balance: number;
  totalEarned: number;
  totalWithdrawn: number;
  numbersTaken: number;
  otpsReceived: number;
  lastActiveAt: string;
  createdAt: string;
  pendingWithdrawStep?: {
    stage: 'method' | 'account' | 'amount';
    method?: string;
    account?: string;
  } | null;
}

export interface WithdrawalRequest {
  id: string;
  telegramId: number;
  username: string;
  firstName: string;
  method: string;
  accountNumber: string;
  amount: number;
  status: WithdrawalStatus;
  adminNote?: string;
  createdAt: string;
  processedAt: string | null;
}

export interface OtpLogRecord {
  id: string;
  number: string;
  maskedNumber: string;
  rangeId: string | null;
  rangeName: string;
  provider: ProviderId;
  service: string;
  otpCode: string;
  message: string;
  assignedToTelegramId: number | null;
  assignedToUsername: string | null;
  rewardCredited: number;
  forwardedToUser: boolean;
  forwardedToGroup: boolean;
  forwardedToChannel: boolean;
  createdAt: string;
}

export interface ProviderConfigPublic {
  id: 'nexor' | 'ivasms';
  name: string;
  baseUrl: string;
  endpointPath: string;
  authMode: AuthHeaderMode;
  enabled: boolean;
  apiKeyConfigured: boolean;
  apiKeyHint: string;
  lastPollAt: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastFetchedCount: number;
}

export interface PublicSettings {
  currencySymbol: string;
  defaultRewardPerOtp: number;
  minWithdrawal: number;
  maskNumbersInPublic: boolean;
  pollIntervalSeconds: number;
  autoPollEnabled: boolean;
  telegram: {
    botTokenConfigured: boolean;
    botTokenHint: string;
    botUsername: string | null;
    adminChatId: string;
    groupChatId: string;
    channelChatId: string;
    groupUrl: string;
    channelUrl: string;
    pollingActive: boolean;
    lastError: string | null;
  };
  webhook: {
    secretConfigured: boolean;
    secretHint: string;
  };
  providers: {
    nexor: ProviderConfigPublic;
    ivasms: ProviderConfigPublic;
  };
}

export interface DashboardSummary {
  totalRanges: number;
  totalNumbers: number;
  availableNumbers: number;
  assignedNumbers: number;
  otpReceivedNumbers: number;
  totalOtpsForwarded: number;
  otpsToday: number;
  totalUsers: number;
  totalBalanceLiability: number;
  totalEarnedAllTime: number;
  totalWithdrawn: number;
  pendingWithdrawalsCount: number;
  pendingWithdrawalsAmount: number;
  rangeStats: Array<
    NumberRange & {
      total: number;
      available: number;
      assigned: number;
      otpReceived: number;
    }
  >;
}

export interface ServerEventPayload {
  type: 'otp' | 'state_changed' | 'bot_status' | 'withdrawal';
  otp?: OtpLogRecord;
  withdrawal?: WithdrawalRequest;
  timestamp: string;
}
