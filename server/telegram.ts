import {
  assignNextNumbersFromRange,
  botRuntimeState,
  createWithdrawalRequest,
  emitEvent,
  getBotUser,
  getPreferences,
  getSecrets,
  listOtpLogs,
  listRanges,
  listNumbers,
  updateOtpForwardFlags,
  upsertBotUser,
} from './store.ts';
import type { BotUser, OtpLogRecord, WithdrawalRequest } from '../src/types.ts';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getMainMenuKeyboard() {
  return {
    keyboard: [
      [{ text: '📲 Get Number' }, { text: '💰 Balance' }],
      [{ text: '🏦 Withdraw' }, { text: '📡 Live Traffic' }],
    ],
    resize_keyboard: true,
    is_persistent: true,
  };
}

function getSafeTelegramUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('https://t.me/') || trimmed.startsWith('http://t.me/')) {
    return trimmed;
  }
  return null;
}

export async function callTelegramApi<T = unknown>(
  method: string,
  payload: Record<string, unknown>,
  tokenOverride?: string,
  signal?: AbortSignal
): Promise<{ ok: boolean; result?: T; description?: string; error_code?: number }> {
  const token = (tokenOverride ?? getSecrets().telegramBotToken).trim();
  if (!token) {
    return { ok: false, description: 'Telegram bot token is not configured.' };
  }
  // Strict allowlist host: api.telegram.org only
  const url = `https://api.telegram.org/bot${encodeURIComponent(token)}/${method}`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const data = (await res.json()) as {
      ok: boolean;
      result?: T;
      description?: string;
      error_code?: number;
    };
    return data;
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Network request failed',
    };
  }
}

export async function sendTelegramMessage(
  chatId: string | number,
  htmlText: string,
  extra?: Record<string, unknown>
): Promise<boolean> {
  if (!chatId) return false;
  const res = await callTelegramApi('sendMessage', {
    chat_id: chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...extra,
  });
  return res.ok;
}

export async function testTelegramBotConnection(tokenOverride?: string): Promise<{
  ok: boolean;
  username?: string;
  firstName?: string;
  error?: string;
}> {
  const res = await callTelegramApi<{ id: number; username?: string; first_name?: string }>(
    'getMe',
    {},
    tokenOverride
  );
  if (res.ok && res.result) {
    if (!tokenOverride) {
      botRuntimeState.botUsername = res.result.username || null;
      botRuntimeState.lastError = null;
      emitEvent({ type: 'bot_status', timestamp: new Date().toISOString() });
    }
    return {
      ok: true,
      username: res.result.username,
      firstName: res.result.first_name,
    };
  }
  return { ok: false, error: res.description || 'Failed to verify bot token.' };
}

export async function sendTestMessageToConfiguredChats(): Promise<{
  admin: boolean;
  group: boolean;
  channel: boolean;
  errors: string[];
}> {
  const prefs = getPreferences();
  const text =
    `<b>OTP Bridge Test Message</b>\n` +
    `Bot connection is active.\n` +
    `Reward rate: <b>${escapeHtml(prefs.currencySymbol)}${prefs.defaultRewardPerOtp.toFixed(2)}</b> per verified OTP.`;

  const result = { admin: false, group: false, channel: false, errors: [] as string[] };
  if (prefs.adminChatId) {
    result.admin = await sendTelegramMessage(prefs.adminChatId, text);
    if (!result.admin) result.errors.push('Admin Chat ID failed');
  }
  if (prefs.groupChatId) {
    result.group = await sendTelegramMessage(prefs.groupChatId, text);
    if (!result.group) result.errors.push('Group Chat ID failed');
  }
  if (prefs.channelChatId) {
    result.channel = await sendTelegramMessage(prefs.channelChatId, text);
    if (!result.channel) result.errors.push('Channel Chat ID failed');
  }
  if (!prefs.adminChatId && !prefs.groupChatId && !prefs.channelChatId) {
    result.errors.push('No Chat ID configured yet.');
  }
  return result;
}

export async function forwardOtpToTelegram(log: OtpLogRecord): Promise<{
  user: boolean;
  group: boolean;
  channel: boolean;
}> {
  const prefs = getPreferences();
  const flags = { user: false, group: false, channel: false };
  if (!getSecrets().telegramBotToken) return flags;

  const groupUrl = getSafeTelegramUrl(prefs.groupUrl);
  const channelUrl = getSafeTelegramUrl(prefs.channelUrl);
  const displayNumPublic = prefs.maskNumbersInPublic ? log.maskedNumber : log.number;
  const codeText = log.otpCode ? `<code>${escapeHtml(log.otpCode)}</code>` : '<i>No code detected</i>';

  // 1. Direct message to the assigned Telegram user
  if (log.assignedToTelegramId) {
    const rewardLine =
      log.rewardCredited > 0
        ? `\nReward Credited: <b>+${escapeHtml(prefs.currencySymbol)}${log.rewardCredited.toFixed(2)}</b>`
        : `\nReward: <b>${escapeHtml(prefs.currencySymbol)}0.00</b> (code required)`;

    const userHtml =
      `<b>New OTP Received</b>\n` +
      `Range: ${escapeHtml(log.rangeName)}\n` +
      `Service: ${escapeHtml(log.service)}\n` +
      `Number: <code>${escapeHtml(log.number)}</code>\n` +
      `OTP Code: ${codeText}` +
      rewardLine +
      `\n\nMessage:\n<i>${escapeHtml(log.message.slice(0, 300))}</i>`;

    flags.user = await sendTelegramMessage(log.assignedToTelegramId, userHtml, {
      reply_markup: getMainMenuKeyboard(),
    });
  }

  // 2. Public Group / Channel broadcast message
  const publicButtons: Array<Array<{ text: string; url: string }>> = [];
  const btnRow: Array<{ text: string; url: string }> = [];
  if (botRuntimeState.botUsername) {
    btnRow.push({
      text: '📲 Get Number',
      url: `https://t.me/${botRuntimeState.botUsername}`,
    });
  }
  if (groupUrl) {
    btnRow.push({ text: 'Group', url: groupUrl });
  }
  if (channelUrl) {
    btnRow.push({ text: 'Channel', url: channelUrl });
  }
  if (btnRow.length > 0) publicButtons.push(btnRow.slice(0, 3));

  const publicHtml =
    `<b>Live OTP Traffic</b>\n` +
    `Range: ${escapeHtml(log.rangeName)}\n` +
    `Service: ${escapeHtml(log.service)}\n` +
    `Number: <code>${escapeHtml(displayNumPublic)}</code>\n` +
    `Code: ${codeText}\n` +
    `Message: <i>${escapeHtml(log.message.slice(0, 180))}</i>`;

  const extraPublic =
    publicButtons.length > 0 ? { reply_markup: { inline_keyboard: publicButtons } } : undefined;

  if (prefs.groupChatId) {
    flags.group = await sendTelegramMessage(prefs.groupChatId, publicHtml, extraPublic);
  }
  if (prefs.channelChatId) {
    flags.channel = await sendTelegramMessage(prefs.channelChatId, publicHtml, extraPublic);
  }

  updateOtpForwardFlags(log.id, flags);
  return flags;
}

export async function notifyWithdrawalDecision(req: WithdrawalRequest): Promise<void> {
  const prefs = getPreferences();
  if (!getSecrets().telegramBotToken) return;
  const statusTitle = req.status === 'approved' ? 'Withdrawal Approved' : 'Withdrawal Rejected (Refunded)';
  const noteLine = req.adminNote ? `\nNote: ${escapeHtml(req.adminNote)}` : '';
  const text =
    `<b>${statusTitle}</b>\n` +
    `Method: ${escapeHtml(req.method)}\n` +
    `Account: <code>${escapeHtml(req.accountNumber)}</code>\n` +
    `Amount: <b>${escapeHtml(prefs.currencySymbol)}${req.amount.toFixed(2)}</b>` +
    noteLine;

  await sendTelegramMessage(req.telegramId, text, { reply_markup: getMainMenuKeyboard() });
}

// Bot UI Handlers
async function sendRangesMenu(chatId: number): Promise<void> {
  const ranges = listRanges();
  if (ranges.length === 0) {
    await sendTelegramMessage(
      chatId,
      `<b>No Ranges Available</b>\nএখন কোনো নাম্বার রেঞ্জ যোগ করা হয়নি। অ্যাডমিন নাম্বার যোগ করলে এখানে দেখাবে।`,
      { reply_markup: getMainMenuKeyboard() }
    );
    return;
  }

  const keyboardRows: Array<Array<{ text: string; callback_data: string }>> = [];
  for (const r of ranges.slice(0, 20)) {
    const avail = listNumbers({ rangeId: r.id, status: 'available', limit: 1 }).total;
    keyboardRows.push([
      {
        text: `${r.name} (${avail} free)`,
        callback_data: `range:${r.id}`,
      },
    ]);
  }

  await sendTelegramMessage(
    chatId,
    `<b>📲 Select a Range</b>\nএকটি রেঞ্জ বেছে নিন। নাম্বার নিয়ে OTP কোড এলে প্রতি নাম্বারে <b>${escapeHtml(getPreferences().currencySymbol)}${getPreferences().defaultRewardPerOtp.toFixed(2)}</b> ব্যালেন্সে যোগ হবে (কোড না এলে যোগ হবে না)।`,
    { reply_markup: { inline_keyboard: keyboardRows } }
  );
}

async function sendBalanceCard(chatId: number, user: BotUser): Promise<void> {
  const prefs = getPreferences();
  const sym = escapeHtml(prefs.currencySymbol);
  const html =
    `<b>💰 Your Balance</b>\n` +
    `Name: ${escapeHtml(user.firstName)}${user.username ? ` (@${escapeHtml(user.username)})` : ''}\n` +
    `Available Balance: <b>${sym}${user.balance.toFixed(2)}</b>\n` +
    `Total Earned: <b>${sym}${user.totalEarned.toFixed(2)}</b>\n` +
    `Total Withdrawn: <b>${sym}${user.totalWithdrawn.toFixed(2)}</b>\n` +
    `Numbers Taken: <b>${user.numbersTaken}</b>\n` +
    `OTPs Received: <b>${user.otpsReceived}</b>\n\n` +
    `<i>Rate: ${sym}${prefs.defaultRewardPerOtp.toFixed(2)} / OTP (only when code arrives)</i>`;

  await sendTelegramMessage(chatId, html, {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '📲 Get Number', callback_data: 'list_ranges' },
          { text: '🏦 Withdraw', callback_data: 'start_withdraw' },
        ],
      ],
    },
  });
}

async function sendWithdrawMethods(chatId: number, user: BotUser): Promise<void> {
  const prefs = getPreferences();
  const sym = escapeHtml(prefs.currencySymbol);
  if (user.balance < prefs.minWithdrawal) {
    await sendTelegramMessage(
      chatId,
      `<b>🏦 Withdraw</b>\nMinimum withdrawal: <b>${sym}${prefs.minWithdrawal.toFixed(2)}</b>\nYour balance: <b>${sym}${user.balance.toFixed(2)}</b>\n\nআরো OTP পেলে আপনি উইড্র করতে পারবেন।`,
      { reply_markup: getMainMenuKeyboard() }
    );
    return;
  }

  user.pendingWithdrawStep = { stage: 'method' };
  await sendTelegramMessage(
    chatId,
    `<b>🏦 Withdraw Request</b>\nAvailable Balance: <b>${sym}${user.balance.toFixed(2)}</b>\nপেমেন্ট মেথড নির্বাচন করুন:`,
    {
      reply_markup: {
        inline_keyboard: [
          [
            { text: 'bKash', callback_data: 'wd_method:bKash' },
            { text: 'Nagad', callback_data: 'wd_method:Nagad' },
          ],
          [
            { text: 'Rocket', callback_data: 'wd_method:Rocket' },
            { text: 'USDT (TRC20)', callback_data: 'wd_method:USDT' },
          ],
          [{ text: 'Cancel', callback_data: 'wd_cancel' }],
        ],
      },
    }
  );
}

async function sendLiveTrafficCard(chatId: number): Promise<void> {
  const prefs = getPreferences();
  const recent = listOtpLogs({ limit: 5 });
  const ranges = listRanges();

  let body = `<b>📡 Live Traffic</b>\nActive Ranges: <b>${ranges.length}</b>\n\n`;
  if (recent.length === 0) {
    body += `<i>No OTP traffic recorded yet.</i>`;
  } else {
    body += recent
      .map((l) => {
        const display = prefs.maskNumbersInPublic ? l.maskedNumber : l.number;
        return `• <b>${escapeHtml(l.rangeName)}</b> · ${escapeHtml(l.service)}\n  <code>${escapeHtml(display)}</code> — Code: <code>${escapeHtml(l.otpCode || 'N/A')}</code>`;
      })
      .join('\n\n');
  }

  const buttons: Array<Array<{ text: string; url: string }>> = [];
  const row: Array<{ text: string; url: string }> = [];
  const gUrl = getSafeTelegramUrl(prefs.groupUrl);
  const cUrl = getSafeTelegramUrl(prefs.channelUrl);
  if (gUrl) row.push({ text: 'Open Group', url: gUrl });
  if (cUrl) row.push({ text: 'Open Channel', url: cUrl });
  if (row.length > 0) buttons.push(row);

  await sendTelegramMessage(chatId, body, {
    reply_markup: buttons.length > 0 ? { inline_keyboard: buttons } : getMainMenuKeyboard(),
  });
}

async function handleIncomingUpdate(update: Record<string, unknown>): Promise<void> {
  // Handle inline button callback
  const callback = update.callback_query as
    | {
        id: string;
        data?: string;
        from: { id: number; username?: string; first_name?: string };
        message?: { chat: { id: number } };
      }
    | undefined;

  if (callback && callback.message?.chat?.id) {
    const chatId = callback.message.chat.id;
    const data = callback.data || '';
    const user = upsertBotUser({
      telegramId: callback.from.id,
      username: callback.from.username,
      firstName: callback.from.first_name,
    });

    await callTelegramApi('answerCallbackQuery', { callback_query_id: callback.id });

    if (data === 'list_ranges') {
      await sendRangesMenu(chatId);
      return;
    }

    if (data === 'check_balance') {
      await sendBalanceCard(chatId, user);
      return;
    }

    if (data === 'start_withdraw') {
      await sendWithdrawMethods(chatId, user);
      return;
    }

    if (data === 'wd_cancel') {
      user.pendingWithdrawStep = null;
      await sendTelegramMessage(chatId, 'Withdrawal request cancelled.', {
        reply_markup: getMainMenuKeyboard(),
      });
      return;
    }

    if (data.startsWith('wd_method:')) {
      const method = data.slice('wd_method:'.length);
      user.pendingWithdrawStep = { stage: 'account', method };
      await sendTelegramMessage(
        chatId,
        `Method selected: <b>${escapeHtml(method)}</b>\nএখন আপনার <b>${escapeHtml(method)}</b> একাউন্ট নাম্বার বা ওয়ালেট অ্যাড্রেস পাঠান:`
      );
      return;
    }

    if (data.startsWith('range:')) {
      const rangeId = data.slice('range:'.length);
      const assigned = assignNextNumbersFromRange(
        rangeId,
        {
          telegramId: callback.from.id,
          username: callback.from.username,
          firstName: callback.from.first_name,
        },
        3
      );
      if (!assigned) {
        await sendTelegramMessage(
          chatId,
          `এই রেঞ্জে এখন কোনো ফ্রি নাম্বার নেই। অন্য রেঞ্জ নির্বাচন করুন।`,
          {
            reply_markup: {
              inline_keyboard: [[{ text: '📋 View Ranges', callback_data: 'list_ranges' }]],
            },
          }
        );
        return;
      }

      const prefs = getPreferences();
      const rate = assigned.range.rewardPerOtp;
      const numberLines = assigned.numbers
        .map((n, idx) => `${idx + 1}. <code>${escapeHtml(n.number)}</code>`)
        .join('\n');
      const partialNote =
        assigned.numbers.length < 3
          ? `\n<i>(এই রেঞ্জে এই মুহূর্তে ${assigned.numbers.length}টি ফ্রি নাম্বার ছিল)</i>\n`
          : '';

      await sendTelegramMessage(
        chatId,
        `<b>📲 ${assigned.numbers.length} Numbers Assigned</b>\n` +
          `Range: <b>${escapeHtml(assigned.range.name)}</b>\n` +
          `Reward: <b>${escapeHtml(prefs.currencySymbol)}${rate.toFixed(2)}</b> / OTP (only if OTP arrives)\n\n` +
          `${numberLines}\n` +
          partialNote +
          `\nOTP কোড এলে এই চ্যাটে অটো ফরওয়ার্ড হবে। কোড না এলে কোনো টাকা যোগ হবে না।`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '🔄 Next 3 Numbers', callback_data: `range:${rangeId}` },
                { text: '📋 All Ranges', callback_data: 'list_ranges' },
              ],
              [{ text: '💰 Check Balance', callback_data: 'check_balance' }],
            ],
          },
        }
      );
      return;
    }
    return;
  }

  // Handle text messages
  const message = update.message as
    | {
        chat: { id: number; type: string };
        from?: { id: number; username?: string; first_name?: string };
        text?: string;
      }
    | undefined;

  if (!message || !message.from || typeof message.text !== 'string') return;
  if (message.chat.type !== 'private') return;

  const chatId = message.chat.id;
  const text = message.text.trim();
  const lower = text.toLowerCase();
  const user = upsertBotUser({
    telegramId: message.from.id,
    username: message.from.username,
    firstName: message.from.first_name,
  });

  if (lower === '/cancel') {
    user.pendingWithdrawStep = null;
    await sendTelegramMessage(chatId, 'Cancelled.', { reply_markup: getMainMenuKeyboard() });
    return;
  }

  // Menu commands override pending withdrawal drafts
  if (
    lower === '/start' ||
    lower === '/menu' ||
    lower === '/help'
  ) {
    user.pendingWithdrawStep = null;
    const prefs = getPreferences();
    await sendTelegramMessage(
      chatId,
      `<b>Welcome to OTP Bridge Bot</b>\n\n` +
        `• <b>Get Number</b> — রেঞ্জ সিলেক্ট করে নাম্বার নিন\n` +
        `• <b>Balance</b> — প্রতি সফল OTP তে <b>${escapeHtml(prefs.currencySymbol)}${prefs.defaultRewardPerOtp.toFixed(2)}</b>\n` +
        `• <b>Withdraw</b> — মিনিমাম ${escapeHtml(prefs.currencySymbol)}${prefs.minWithdrawal.toFixed(2)}\n` +
        `• <b>Live Traffic</b> — লাইভ OTP ও গ্রুপ/চ্যানেল আপডেট`,
      { reply_markup: getMainMenuKeyboard() }
    );
    return;
  }

  if (lower.includes('get number') || lower === '/get' || lower === '/number') {
    user.pendingWithdrawStep = null;
    await sendRangesMenu(chatId);
    return;
  }
  if (lower.includes('balance') || lower === '/balance') {
    user.pendingWithdrawStep = null;
    await sendBalanceCard(chatId, user);
    return;
  }
  if (lower.includes('withdraw') || lower === '/withdraw') {
    user.pendingWithdrawStep = null;
    await sendWithdrawMethods(chatId, user);
    return;
  }
  if (lower.includes('live traffic') || lower === '/traffic' || lower === '/live') {
    user.pendingWithdrawStep = null;
    await sendLiveTrafficCard(chatId);
    return;
  }

  // Continue withdrawal conversation
  const step = user.pendingWithdrawStep;
  if (step?.stage === 'account' && step.method) {
    if (text.length < 6 || text.length > 80) {
      await sendTelegramMessage(chatId, 'সঠিক একাউন্ট নাম্বার বা ওয়ালেট অ্যাড্রেস দিন (৬-৮০ অক্ষর)।');
      return;
    }
    user.pendingWithdrawStep = { stage: 'amount', method: step.method, account: text };
    const prefs = getPreferences();
    await sendTelegramMessage(
      chatId,
      `Account: <code>${escapeHtml(text)}</code>\nউইড্র অ্যামাউন্ট লিখুন (মিনিমাম ${escapeHtml(prefs.currencySymbol)}${prefs.minWithdrawal.toFixed(2)}, ব্যালেন্স: ${escapeHtml(prefs.currencySymbol)}${user.balance.toFixed(2)}):`
    );
    return;
  }

  if (step?.stage === 'amount' && step.method && step.account) {
    const amount = Number.parseFloat(text.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) {
      await sendTelegramMessage(chatId, 'সঠিক অ্যামাউন্ট লিখুন (যেমন: 10.00)।');
      return;
    }
    const res = createWithdrawalRequest({
      telegramId: user.telegramId,
      method: step.method,
      accountNumber: step.account,
      amount,
    });
    if (!res.ok) {
      await sendTelegramMessage(chatId, `Error: ${escapeHtml(res.error)}`, {
        reply_markup: getMainMenuKeyboard(),
      });
      return;
    }

    const prefs = getPreferences();
    await sendTelegramMessage(
      chatId,
      `<b>Withdrawal Submitted</b>\n` +
        `Method: ${escapeHtml(res.request.method)}\n` +
        `Account: <code>${escapeHtml(res.request.accountNumber)}</code>\n` +
        `Amount: <b>${escapeHtml(prefs.currencySymbol)}${res.request.amount.toFixed(2)}</b>\n` +
        `Status: <b>Pending Admin Approval</b>`,
      { reply_markup: getMainMenuKeyboard() }
    );

    if (prefs.adminChatId) {
      await sendTelegramMessage(
        prefs.adminChatId,
        `<b>New Withdrawal Request</b>\n` +
          `User: ${escapeHtml(user.firstName)} (${user.telegramId})\n` +
          `Method: ${escapeHtml(res.request.method)}\n` +
          `Account: <code>${escapeHtml(res.request.accountNumber)}</code>\n` +
          `Amount: <b>${escapeHtml(prefs.currencySymbol)}${res.request.amount.toFixed(2)}</b>`
      );
    }
    return;
  }

  // Fallback menu prompt
  await sendTelegramMessage(chatId, 'নিচের মেনু থেকে একটি অপশন বেছে নিন:', {
    reply_markup: getMainMenuKeyboard(),
  });
}

// Polling Loop Management
let pollingAbort: AbortController | null = null;
let updateOffset = 0;

export async function startTelegramPolling(): Promise<{ ok: boolean; error?: string }> {
  const token = getSecrets().telegramBotToken;
  if (!token) {
    return { ok: false, error: 'Telegram bot token is not configured.' };
  }
  if (botRuntimeState.pollingActive) {
    return { ok: true };
  }

  const verify = await testTelegramBotConnection();
  if (!verify.ok) {
    botRuntimeState.lastError = verify.error || 'Invalid bot token';
    emitEvent({ type: 'bot_status', timestamp: new Date().toISOString() });
    return { ok: false, error: botRuntimeState.lastError };
  }

  pollingAbort = new AbortController();
  botRuntimeState.pollingActive = true;
  botRuntimeState.lastError = null;
  emitEvent({ type: 'bot_status', timestamp: new Date().toISOString() });

  const localAbort = pollingAbort;
  (async () => {
    while (!localAbort.signal.aborted) {
      try {
        const res = await callTelegramApi<Array<Record<string, unknown>>>(
          'getUpdates',
          {
            offset: updateOffset,
            timeout: 20,
            allowed_updates: ['message', 'callback_query'],
          },
          undefined,
          localAbort.signal
        );

        if (localAbort.signal.aborted) break;

        if (!res.ok) {
          botRuntimeState.lastError = res.description || 'Polling error';
          if (res.error_code === 401) {
            botRuntimeState.pollingActive = false;
            emitEvent({ type: 'bot_status', timestamp: new Date().toISOString() });
            break;
          }
          await new Promise((r) => setTimeout(r, 4000));
          continue;
        }

        if (Array.isArray(res.result)) {
          for (const upd of res.result) {
            const id = Number(upd.update_id);
            if (Number.isFinite(id) && id >= updateOffset) {
              updateOffset = id + 1;
            }
            try {
              await handleIncomingUpdate(upd);
            } catch {
              // Keep polling alive even if one update fails
            }
          }
        }
        botRuntimeState.lastError = null;
      } catch {
        if (localAbort.signal.aborted) break;
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
    if (pollingAbort === localAbort) {
      botRuntimeState.pollingActive = false;
      emitEvent({ type: 'bot_status', timestamp: new Date().toISOString() });
    }
  })();

  return { ok: true };
}

export function stopTelegramPolling(): void {
  if (pollingAbort) {
    pollingAbort.abort();
    pollingAbort = null;
  }
  botRuntimeState.pollingActive = false;
  emitEvent({ type: 'bot_status', timestamp: new Date().toISOString() });
}
