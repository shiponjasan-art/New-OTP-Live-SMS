import React, { createContext, useContext, useState } from 'react';

export type Lang = 'bn' | 'en';

const dict = {
  bn: {
    brand: 'OTP Bridge',
    navOverview: 'ওভারভিউ',
    navNumbers: 'নাম্বার ও রেঞ্জ',
    navTraffic: 'লাইভ ট্রাফিক',
    navUsers: 'বট ইউজার ও উইড্র',
    navSettings: 'API ও বট সেটিংস',
    installApp: 'পিসিতে ইনস্টল করুন',
    installModalTitle: 'পিসিতে OTP Bridge ইনস্টল করুন',
    installModalSubtitle: 'ডেস্কটপ অ্যাপ হিসেবে সরাসরি ব্যবহার করুন',
    installStep1: 'Chrome বা Edge ব্রাউজারের অ্যাড্রেস বারের ডান দিকে থাকা Install (কম্পিউটার আইকন) বাটনে ক্লিক করুন।',
    installStep2: 'অথবা ব্রাউজার মেনু (⋮) থেকে "Save and share" → "Install OTP Bridge" নির্বাচন করুন।',
    installStep3: 'একবার ইনস্টল হলে ডেস্কটপ ও স্টার্ট মেনু থেকে সরাসরি আলাদা উইন্ডোতে খুলবে।',
    close: 'বন্ধ করুন',
    offlineBanner: 'অফলাইন মোড — সংরক্ষিত ডেটা দেখানো হচ্ছে',
    rewardNote: 'শুধু OTP কোড এলে প্রতি নাম্বারে নির্ধারিত টাকা যুক্ত হবে; কোড না এলে কোনো ব্যালেন্স যুক্ত হবে না।',
    overviewTitle: 'ড্যাশবোর্ড ওভারভিউ',
    numbersTitle: 'নাম্বার ও রেঞ্জ ম্যানেজার',
    trafficTitle: 'লাইভ ট্রাফিক ও OTP ফরওয়ার্ড',
    usersTitle: 'বট ইউজার ও উইড্র রিকোয়েস্ট',
    settingsTitle: 'API ও টেলিগ্রাম বট সেটিংস',
    totalNumbers: 'মোট নাম্বার',
    availableNumbers: 'ফ্রি নাম্বার',
    assignedNumbers: 'নেয়া হয়েছে',
    otpsForwarded: 'OTP এসেছে',
    botBalanceTotal: 'বট ইউজার ব্যালেন্স',
    pendingWithdrawals: 'পেন্ডিং উইড্র',
    addNumbersCta: 'নাম্বার যোগ করুন',
    configureBotCta: 'API সেটিংস খুলুন',
    botMenuTitle: 'টেলিগ্রাম বটের ৪টি অপশন',
    botRunning: 'চালু আছে',
    botStopped: 'বন্ধ আছে',
    startBot: 'বট চালু করুন',
    stopBot: 'বট বন্ধ করুন',
    saveSettings: 'সেটিংস সেভ করুন',
    saving: 'সেভ হচ্ছে...',
    testConnection: 'কানেকশন টেস্ট',
    syncNow: 'এখনই সিঙ্ক করুন',
    sendTestMsg: 'টেস্ট মেসেজ পাঠান',
    exportTxt: '.TXT ডাউনলোড',
    releaseAssigned: 'অ্যাসাইনড রিলিজ',
    deleteSelected: 'সিলেক্টেড মুছুন',
    searchPlaceholder: 'নাম্বার, OTP বা ইউজার খুঁজুন...',
    noRangesTitle: 'কোনো রেঞ্জ যোগ করা হয়নি',
    noRangesBody: 'প্রথমে একটি রেঞ্জ তৈরি করুন এবং টেক্সট ফাইল আপলোড বা নাম্বার পেস্ট করে যোগ করুন। টেলিগ্রামে Get Number ক্লিক করলেই ওই নাম্বারগুলো দেখাবে।',
    noOtpTitle: 'এখনো কোনো OTP আসেনি',
    noOtpBody: 'SMS প্রোভাইডার API কি সংযুক্ত করলে, ওয়েবহুক পাঠালে বা ম্যানুয়ালি OTP ফরওয়ার্ড করলে এখানে রিয়েল-টাইমে দেখা যাবে।',
  },
  en: {
    brand: 'OTP Bridge',
    navOverview: 'Overview',
    navNumbers: 'Numbers & Ranges',
    navTraffic: 'Live Traffic',
    navUsers: 'Users & Withdrawals',
    navSettings: 'API & Bot Settings',
    installApp: 'Install on PC',
    installModalTitle: 'Install OTP Bridge on PC',
    installModalSubtitle: 'Run as a standalone desktop app',
    installStep1: 'Click the Install icon on the right side of the Chrome or Edge address bar.',
    installStep2: 'Or open the browser menu (⋮) and choose "Save and share" → "Install OTP Bridge".',
    installStep3: 'Once installed, OTP Bridge launches directly from your Desktop or Start menu.',
    close: 'Close',
    offlineBanner: 'Offline mode — showing cached shell',
    rewardNote: 'Balance is credited ONLY when a valid OTP code arrives; no code means 0.00 reward.',
    overviewTitle: 'Dashboard Overview',
    numbersTitle: 'Numbers & Range Manager',
    trafficTitle: 'Live Traffic & OTP Forwarder',
    usersTitle: 'Bot Users & Withdrawals',
    settingsTitle: 'API & Telegram Bot Settings',
    totalNumbers: 'Total Numbers',
    availableNumbers: 'Available',
    assignedNumbers: 'Assigned',
    otpsForwarded: 'OTPs Received',
    botBalanceTotal: 'User Balance Liability',
    pendingWithdrawals: 'Pending Withdrawals',
    addNumbersCta: 'Add Numbers',
    configureBotCta: 'Open API Settings',
    botMenuTitle: 'Telegram Bot 4-Button Menu',
    botRunning: 'Running',
    botStopped: 'Stopped',
    startBot: 'Start Bot',
    stopBot: 'Stop Bot',
    saveSettings: 'Save Settings',
    saving: 'Saving...',
    testConnection: 'Test Connection',
    syncNow: 'Sync Now',
    sendTestMsg: 'Send Test Message',
    exportTxt: 'Export .TXT',
    releaseAssigned: 'Release Assigned',
    deleteSelected: 'Delete Selected',
    searchPlaceholder: 'Search number, OTP, or user...',
    noRangesTitle: 'No ranges added yet',
    noRangesBody: 'Create your first range, upload a .txt file or paste phone numbers. They appear immediately under Get Number in Telegram.',
    noOtpTitle: 'No OTP traffic yet',
    noOtpBody: 'Connect your SMS provider API keys, push via webhook, or manually forward an OTP to see live traffic here.',
  },
} as const;

type DictKey = keyof typeof dict.bn;

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: DictKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'bn',
  setLang: () => {},
  t: (k) => dict.bn[k],
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('otpbridge_lang') : null;
    return saved === 'en' ? 'en' : 'bn';
  });

  const setLang = (next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem('otpbridge_lang', next);
    } catch {
      // ignore storage errors
    }
  };

  const t = (key: DictKey) => dict[lang][key];

  return <I18nContext.Provider value={{ lang, setLang, t }}>{children}</I18nContext.Provider>;
};

export const useI18n = () => useContext(I18nContext);
