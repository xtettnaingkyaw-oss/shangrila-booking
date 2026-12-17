import crypto from 'node:crypto';

/**
 * 24/7 Instant Telegram Business & Bot Keyword Auto-Reply Serverless Webhook
 * Compatible with Vercel Serverless Functions (/api/telegram-webhook) and standard Node HTTP handlers.
 *
 * Schema-aligned 1:1 with src/telegramService.ts:
 * - settings/telegramConfig            : botToken, rules, safeguard timings, webhook secret
 * - settings/telegramAutoReplyState    : lastUpdateId, recentRepliedIds, recentActivity, lastWebhookAt
 * - telegramChatStates/{chatId}        : lastHumanAdminReplySec, lastBotReplySec, lastRuleReplies
 * - telegramAutoReplyDedup/{chat_msg}  : cross-device & webhook retry deduplication
 * - telegramSubscribers/{chatId}       : automatic customer broadcast subscriber capture
 */

interface WebhookRequest {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  body?: any;
}

interface WebhookResponse {
  status: (code: number) => WebhookResponse;
  json: (payload: unknown) => void;
  setHeader?: (name: string, value: string) => void;
}

interface BusinessAutoReplyRule {
  id: string;
  name: string;
  enabled: boolean;
  keywords: string[];
  replyMessage: string;
  matchType?: 'contains' | 'exact';
  buttonText?: string;
  buttonTab?: 'booking' | 'therapists' | 'available' | 'history' | 'vip' | 'none';
}

interface AutoReplyActivityEntry {
  id: string;
  timestamp: string;
  chatId: string;
  customerName: string;
  incomingPreview: string;
  ruleName?: string;
  status:
    | 'sent'
    | 'skipped_stale'
    | 'skipped_admin_active'
    | 'skipped_cooldown'
    | 'skipped_duplicate'
    | 'failed';
  ageSeconds?: number;
  via: 'webhook' | 'polling';
}

interface LoadedTelegramConfig {
  enabled: boolean;
  botToken: string;
  webAppUrl: string;
  businessAutoReplyEnabled: boolean;
  businessAutoReplyRules: BusinessAutoReplyRule[];
  autoReplyMaxAgeSeconds: number;
  autoReplyHumanPauseMinutes: number;
  autoReplyRuleCooldownSeconds: number;
  autoReplyWebhookSecret: string;
  excludedChatIds: string[];
  adminGroupChatId: string;
  staffGroupChatId: string;
  staffChatIds: string[];
}

interface ChatAutoReplyState {
  lastHumanAdminReplySec?: number;
  lastBotReplySec?: number;
  lastRuleReplies?: Record<string, number>;
}

const DEFAULT_RULES: BusinessAutoReplyRule[] = [
  {
    id: 'job_recruitment_auto_reply',
    name: 'ဝန်ထမ်းခေါ်ယူမှု / အလုပ်လျှောက်ထားမှု Auto-Reply',
    enabled: true,
    matchType: 'contains',
    buttonTab: 'none',
    keywords: ['လူလိုသေးလား', 'အလုပ်', 'ဝန်ထမ်းလိုသေးလား', 'အလုပ်လျှောက်', 'ဝန်ထမ်းခေါ်', 'လူခေါ်'],
    replyMessage: `မင်္ဂလာပါ😊🫱🏻‍🫲🏾\nအလုပ်လျှောက်ထားရန် အတွက်\n\n၁။ အမည်\n၂။ အသက်\n၃။ အရပ်အမြင့်\n၄။ ဇာတိ၊ လက်ရှိနေရပ်လိပ်စာ\n၅။ Ai Photo မဖြစ်ရ၊ Effect မသုံးပဲရိုက်ထားတဲ့ပုံ မျက်နှာသေချာမြင်ရတဲ့ ဓာတ်ပုံ ( ၃ ) ပုံတို့ကို ပို့ပေးပါ။\n\n✅ ပို့ပေးတဲ့ အချက်အလက်လေးတွေ ကိုကြည့်ပြီး အလုပ်ခန့်ရန်အတွက် အဆင်ပြေတယ်ဆိုရင် အလုပ်အကြောင်းလေးကိုဆက်လက် ရှင်းပြပေးပါ့မယ်။\n\n⚠️ အချက်အလက်လေးတွေ ပြည့်စုံမှသာ အလုပ်အတွက် အင်တာဗျူးဆက်ဖြေကြားပေးမှာဖြစ်ပါတယ်။`,
  },
  {
    id: 'menu_therapists_auto_reply',
    name: '👥 ဝန်ထမ်းပုံများ / Therapist Profiles ကြည့်ရန် (/staff)',
    enabled: true,
    matchType: 'contains',
    buttonTab: 'therapists',
    buttonText: '👥 ဝန်ထမ်းပုံများ ကြည့်ရန် (View Therapists)',
    keywords: [
      'ဝန်ထမ်းပုံ',
      'ဝန်ထမ်းစာရင်း',
      'ပုံတွေပြ',
      'ပုံလေးတွေပြ',
      'ပုံကြည့်',
      'ပုံပြ',
      'ဘယ်သူတွေရှိ',
      'ဝန်ထမ်းတွေ',
      'ကောင်လေးပုံ',
      'therapist',
      'staff',
      '/staff',
    ],
    replyMessage: `👥 <b>THE SHANGRI-LA MEN'S RETREAT — ဝန်ထမ်းပုံများကြည့်ရန်</b>\n\nတာဝန်ကျ Therapist များ၏ ပရိုဖိုင်ပုံများနှင့် ဝန်ဆောင်မှုများကို အောက်ပါခလုတ်ကိုနှိပ်၍ တိုက်ရိုက် ဝင်ရောက်ကြည့်ရှုနိုင်ပါသည်။ 👇`,
  },
  {
    id: 'menu_booking_auto_reply',
    name: '📅 ဘိုကင်တင်ရန် / ဝန်ဆောင်မှုနှင့် ဈေးနှုန်းကြည့်ရန် (/book)',
    enabled: true,
    matchType: 'contains',
    buttonTab: 'booking',
    buttonText: '📅 ဘိုကင်တင်ရန် နှင့် Menu ကြည့်ရန် (Book Now)',
    keywords: [
      'ဘိုကင်',
      'ရက်ချိန်း',
      'booking',
      'book',
      'အချိန်ယူချင်',
      'လာချင်လို့',
      'ချိန်းချင်လို့',
      'ဈေးနှုန်း',
      'မီနူး',
      'menu',
      'price',
      'ဘယ်လောက်လဲ',
      '/book',
    ],
    replyMessage: `📅 <b>THE SHANGRI-LA MEN'S RETREAT — ရက်ချိန်းနှင့် ဝန်ဆောင်မှုများ</b>\n\nဝန်ဆောင်မှု ဈေးနှုန်းများ ကြည့်ရှုရန်နှင့် မိမိနှစ်သက်ရာ အချိန်၊ Therapist တို့ကို ရွေးချယ်၍ ဘိုကင်တင်ရန် အောက်ပါခလုတ်ကို နှိပ်ပါ။ 👇`,
  },
  {
    id: 'menu_available_auto_reply',
    name: '🟢 လက်ရှိ အားနေသော ဝန်ထမ်းများကြည့်ရန် (/available)',
    enabled: true,
    matchType: 'contains',
    buttonTab: 'available',
    buttonText: '🟢 အားနေသော ဝန်ထမ်းများကြည့်ရန် (Available Now)',
    keywords: ['အားနေလား', 'အားတဲ့သူ', 'ဘယ်သူအားလဲ', 'အားလား', 'available', 'free', 'အခုရလား', '/available'],
    replyMessage: `🟢 <b>လက်ရှိ အားလပ်နေသော ဝန်ထမ်းများ (Available Now)</b>\n\nယခုအချိန်တွင် ဝန်ဆောင်မှုပေးရန် အသင့်အားလပ်နေသော Therapist များကို အောက်ပါခလုတ်ကိုနှိပ်၍ တိုက်ရိုက် စစ်ဆေးနိုင်ပါသည်။ 👇`,
  },
  {
    id: 'menu_history_auto_reply',
    name: '📋 မိမိဘိုကင် အခြေအနေ ပြန်စစ်ရန် (/history)',
    enabled: true,
    matchType: 'contains',
    buttonTab: 'history',
    buttonText: '📋 My Booking History & Status စစ်ရန်',
    keywords: ['ဘိုကင်အခြေအနေ', 'ဘိုကင်စစ်', 'history', 'status', 'တင်ထားတဲ့ဘိုကင်', '/history'],
    replyMessage: `📋 <b>My Booking History & Status</b>\n\nလူကြီးမင်း တင်ထားသော ဘိုကင်အခြေအနေနှင့် မှတ်တမ်းများကို အောက်ပါခလုတ်မှတစ်ဆင့် စစ်ဆေးကြည့်ရှုနိုင်ပါသည်။ 👇`,
  },
  {
    id: 'menu_vip_auto_reply',
    name: '👑 VIP Membership & Points စစ်ရန် (/vip)',
    enabled: true,
    matchType: 'contains',
    buttonTab: 'vip',
    buttonText: '👑 VIP Member & Points ကြည့်ရန်',
    keywords: ['vip', 'ပွိုင့်', 'points', 'member', 'membership', 'discount', 'မန်ဘာ', '/vip'],
    replyMessage: `👑 <b>VIP Membership & Privileges</b>\n\nလူကြီးမင်း၏ VIP Member အဆင့်၊ စုဆောင်းထားသော Points များနှင့် အထူး Discount ခံစားခွင့်များကို အောက်ပါခလုတ်ကိုနှိပ်၍ ကြည့်ရှုနိုင်ပါသည်။ 👇`,
  },
];

// ==========================================
// FIRESTORE REST HELPERS (ZERO EXTRA DEPS)
// ==========================================

const getFirebaseProjectId = () =>
  (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'shangrila-online-booking-app').trim();

const getFirebaseApiKey = () =>
  (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();

const buildFirestoreDocUrl = (docPath: string, queryParams?: string) => {
  const projectId = encodeURIComponent(getFirebaseProjectId());
  const cleanPath = docPath
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const apiKey = getFirebaseApiKey();
  const params: string[] = [];
  if (queryParams) params.push(queryParams);
  if (apiKey) params.push(`key=${encodeURIComponent(apiKey)}`);
  const qs = params.length > 0 ? `?${params.join('&')}` : '';
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${cleanPath}${qs}`;
};

const fromFirestoreValue = (val: any): any => {
  if (!val || typeof val !== 'object') return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return String(val.stringValue);
  if ('timestampValue' in val) return String(val.timestampValue);
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(fromFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue?.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
};

const toFirestoreValue = (val: any): any => {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
};

const fetchFirestoreDoc = async (docPath: string): Promise<Record<string, any> | null> => {
  try {
    const res = await fetch(buildFirestoreDocUrl(docPath));
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.fields) return null;
    const result: Record<string, any> = {};
    for (const [k, v] of Object.entries(json.fields)) {
      result[k] = fromFirestoreValue(v);
    }
    return result;
  } catch {
    return null;
  }
};

const patchFirestoreDoc = async (docPath: string, data: Record<string, any>): Promise<boolean> => {
  try {
    const keys = Object.keys(data).filter((k) => data[k] !== undefined);
    if (keys.length === 0) return true;
    const mask = keys.map((k) => `updateMask.fieldPaths=${encodeURIComponent(`\`${k}\``)}`).join('&');
    const fields: Record<string, any> = {};
    for (const k of keys) {
      fields[k] = toFirestoreValue(data[k]);
    }
    const res = await fetch(buildFirestoreDocUrl(docPath, mask), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    return res.ok;
  } catch {
    return false;
  }
};

// Atomic dedup claim: uses Firestore precondition currentDocument.exists=false so two concurrent calls can never both send
const claimDedupKeyAtomically = async (
  uniqueMsgKey: string,
  chatId: string,
  ruleId: string
): Promise<'claimed' | 'duplicate' | 'error'> => {
  try {
    const fields: Record<string, any> = {
      chatId: toFirestoreValue(chatId),
      ruleId: toFirestoreValue(ruleId),
      claimedAt: toFirestoreValue(Date.now()),
      via: toFirestoreValue('webhook'),
    };
    const res = await fetch(
      buildFirestoreDocUrl(`telegramAutoReplyDedup/${uniqueMsgKey}`, 'currentDocument.exists=false'),
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields }),
      }
    );
    if (res.ok) return 'claimed';
    if (res.status === 400 || res.status === 409 || res.status === 412) {
      return 'duplicate';
    }
    return 'error';
  } catch {
    return 'error';
  }
};

// Short in-memory config cache (15 seconds) so webhook replies in <300ms while staying fresh
let cachedConfig: { loadedAt: number; value: LoadedTelegramConfig } | null = null;

const loadTelegramConfig = async (): Promise<LoadedTelegramConfig | null> => {
  const now = Date.now();
  if (cachedConfig && now - cachedConfig.loadedAt < 15000) {
    return cachedConfig.value;
  }

  const raw = await fetchFirestoreDoc('settings/telegramConfig');
  const envToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const botToken = (typeof raw?.botToken === 'string' && raw.botToken.trim()) || envToken;
  if (!botToken) return null;

  const savedRules = Array.isArray(raw?.businessAutoReplyRules) ? raw.businessAutoReplyRules : [];
  const rules: BusinessAutoReplyRule[] = savedRules.length > 0 ? savedRules : DEFAULT_RULES;

  const staffMappings = Array.isArray(raw?.staffMappings) ? raw.staffMappings : [];
  const staffChatIds = staffMappings
    .map((m: any) => String(m?.telegramChatId || '').trim())
    .filter(Boolean);

  const loaded: LoadedTelegramConfig = {
    enabled: raw?.enabled !== false,
    botToken,
    webAppUrl: String(raw?.webAppUrl || 'https://www.shangrilamenretreat.online').replace(/\/$/, ''),
    businessAutoReplyEnabled: raw?.businessAutoReplyEnabled !== false,
    businessAutoReplyRules: rules,
    autoReplyMaxAgeSeconds: Math.max(30, Number(raw?.autoReplyMaxAgeSeconds ?? 120) || 120),
    autoReplyHumanPauseMinutes: Math.max(0, Number(raw?.autoReplyHumanPauseMinutes ?? 30)),
    autoReplyRuleCooldownSeconds: Math.max(0, Number(raw?.autoReplyRuleCooldownSeconds ?? 180)),
    autoReplyWebhookSecret: String(
      process.env.TELEGRAM_WEBHOOK_SECRET || raw?.autoReplyWebhookSecret || ''
    ).trim(),
    excludedChatIds: Array.isArray(raw?.excludedChatIds)
      ? raw.excludedChatIds.map((x: any) => String(x).trim())
      : [],
    adminGroupChatId: String(raw?.adminGroupChatId || '').trim(),
    staffGroupChatId: String(raw?.staffGroupChatId || '').trim(),
    staffChatIds,
  };

  cachedConfig = { loadedAt: now, value: loaded };
  return loaded;
};

// ==========================================
// UTILITY & MATCHING HELPERS
// ==========================================

const timingSafeMatch = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const isPrivateUserChatId = (chatId: string): boolean => {
  const clean = String(chatId || '').trim();
  return /^\d{5,}$/.test(clean) && !clean.startsWith('-');
};

const extractMyanmarPhone = (text: string): string => {
  const match = String(text || '').match(/(?:\+?959|09)[\s-]?\d{7,9}/);
  if (!match) return '';
  let digits = match[0].replace(/\D/g, '');
  if (digits.startsWith('959')) digits = '09' + digits.slice(3);
  return digits;
};

const matchKeywordRule = (
  incomingText: string,
  rules: BusinessAutoReplyRule[]
): BusinessAutoReplyRule | null => {
  const cleanText = String(incomingText || '').trim().toLowerCase();
  if (!cleanText) return null;

  for (const rule of rules) {
    if (!rule.enabled || !rule.replyMessage?.trim() || !Array.isArray(rule.keywords)) continue;
    const matched = rule.keywords.some((kw) => {
      const cleanKw = String(kw || '').trim().toLowerCase();
      if (!cleanKw) return false;
      return rule.matchType === 'exact' ? cleanText === cleanKw : cleanText.includes(cleanKw);
    });
    if (matched) return rule;
  }
  return null;
};

const buildRuleInlineKeyboard = (
  rule: BusinessAutoReplyRule,
  webAppUrl: string,
  isBusinessDm: boolean
): object | undefined => {
  const cleanUrl = webAppUrl.replace(/\/$/, '');
  let targetTab = rule.buttonTab;
  let btnText = rule.buttonText;

  if (!targetTab) {
    if (rule.id === 'menu_therapists_auto_reply' || rule.name.includes('ဝန်ထမ်းပုံ')) {
      targetTab = 'therapists';
      btnText = '👥 ဝန်ထမ်းပုံများ ကြည့်ရန် (View Therapists)';
    } else if (rule.id === 'menu_booking_auto_reply' || rule.name.includes('ဘိုကင်')) {
      targetTab = 'booking';
      btnText = '📅 ယခုပဲ ဘိုကင်တင်ရန် (Book Now)';
    } else if (rule.id === 'menu_available_auto_reply' || rule.name.includes('အားနေသော')) {
      targetTab = 'available';
      btnText = '🟢 အားနေသော ဝန်ထမ်းများကြည့်ရန်';
    } else if (rule.id === 'menu_history_auto_reply' || rule.name.includes('History')) {
      targetTab = 'history';
      btnText = '📋 My Booking History & Status စစ်ရန်';
    } else if (rule.id === 'menu_vip_auto_reply' || rule.name.includes('VIP')) {
      targetTab = 'vip';
      btnText = '👑 VIP Member & Points စစ်ရန်';
    }
  }

  if (!targetTab || targetTab === 'none') return undefined;

  const finalUrl = `${cleanUrl}/?tab=${targetTab}`;
  const finalLabel = btnText || '🌿 Open Mini App';

  const primaryButton = isBusinessDm
    ? { text: finalLabel, url: finalUrl }
    : { text: finalLabel, web_app: { url: finalUrl } };

  const secondaryRow = isBusinessDm
    ? [
        { text: '👥 ဝန်ထမ်းပုံများ', url: `${cleanUrl}/?tab=therapists` },
        { text: '📅 ဘိုကင်တင်ရန်', url: `${cleanUrl}/?tab=booking` },
      ]
    : [
        { text: '👥 ဝန်ထမ်းပုံများ', web_app: { url: `${cleanUrl}/?tab=therapists` } },
        { text: '📅 ဘိုကင်တင်ရန်', web_app: { url: `${cleanUrl}/?tab=booking` } },
      ];

  return {
    inline_keyboard: [
      [primaryButton],
      ...(targetTab !== 'therapists' && targetTab !== 'booking' ? [secondaryRow] : []),
    ],
  };
};

const sendTelegramMessage = async (
  botToken: string,
  chatId: string,
  text: string,
  replyMarkup?: object,
  businessConnectionId?: string,
  replyToMessageId?: number
): Promise<boolean> => {
  const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
  const payload: Record<string, any> = {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  if (businessConnectionId) payload.business_connection_id = businessConnectionId;
  if (replyToMessageId) payload.reply_to_message_id = replyToMessageId;

  const exec = async (body: Record<string, any>) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({ ok: false }));
    return Boolean(res.ok && json?.ok);
  };

  if (await exec(payload)) return true;

  // Fallback 1: convert web_app button -> url button
  if (payload.reply_markup) {
    payload.reply_markup = JSON.parse(
      JSON.stringify(payload.reply_markup).replace(/"web_app":\s*\{\s*"url":\s*("[^"]+")\s*\}/g, '"url":$1')
    );
    if (await exec(payload)) return true;
  }

  // Fallback 2: strip HTML tags
  delete payload.parse_mode;
  payload.text = text.replace(/<\/?[^>]+(>|$)/g, '');
  return exec(payload);
};

const recordAutoReplyActivity = async (
  updateId: number | undefined,
  entry?: AutoReplyActivityEntry,
  repliedMsgKey?: string
) => {
  try {
    const prev = (await fetchFirestoreDoc('settings/telegramAutoReplyState')) || {};
    const prevActivity = Array.isArray(prev.recentActivity) ? prev.recentActivity : [];
    const nextActivity = entry ? [entry, ...prevActivity].slice(0, 25) : prevActivity.slice(0, 25);

    const prevKeys = Array.isArray(prev.recentRepliedIds) ? prev.recentRepliedIds : [];
    const nextKeys = repliedMsgKey
      ? Array.from(new Set([...prevKeys, repliedMsgKey])).slice(-300)
      : prevKeys;

    const prevUpdateId = Number(prev.lastUpdateId || 0);
    const nextUpdateId = updateId && updateId > prevUpdateId ? updateId : prevUpdateId;

    await patchFirestoreDoc('settings/telegramAutoReplyState', {
      lastUpdateId: nextUpdateId,
      recentRepliedIds: nextKeys,
      recentActivity: nextActivity,
      lastWebhookAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  } catch {
    // Non-fatal
  }
};

const loadChatState = async (chatId: string): Promise<ChatAutoReplyState> => {
  const raw = await fetchFirestoreDoc(`telegramChatStates/${chatId}`);
  if (!raw) return {};
  return {
    lastHumanAdminReplySec: Number(raw.lastHumanAdminReplySec || 0),
    lastBotReplySec: Number(raw.lastBotReplySec || 0),
    lastRuleReplies:
      raw.lastRuleReplies && typeof raw.lastRuleReplies === 'object' ? raw.lastRuleReplies : {},
  };
};

const captureCustomerSubscriber = async (
  chatId: string,
  displayName: string,
  phone: string,
  username: string,
  firstName: string,
  lastName: string,
  source: 'business_dm' | 'bot_command',
  config: LoadedTelegramConfig
) => {
  if (!isPrivateUserChatId(chatId)) return;
  if (
    config.excludedChatIds.includes(chatId) ||
    config.staffChatIds.includes(chatId) ||
    chatId === config.adminGroupChatId ||
    chatId === config.staffGroupChatId
  ) {
    return;
  }

  try {
    const existing = await fetchFirestoreDoc(`telegramSubscribers/${chatId}`);
    const nowIso = new Date().toISOString();
    const resolvedName =
      (displayName && displayName !== 'Telegram Guest' ? displayName : '') ||
      String(existing?.customerName || '') ||
      'Shangri-La Guest';
    const resolvedPhone = phone || String(existing?.customerPhone || '');

    if (
      existing &&
      existing.customerName === resolvedName &&
      existing.customerPhone === resolvedPhone &&
      existing.username === (username || existing.username || '')
    ) {
      return;
    }

    await patchFirestoreDoc(`telegramSubscribers/${chatId}`, {
      chatId,
      customerName: resolvedName,
      customerPhone: resolvedPhone,
      username: username || String(existing?.username || ''),
      firstName: firstName || String(existing?.firstName || ''),
      lastName: lastName || String(existing?.lastName || ''),
      vipTier: String(existing?.vipTier || 'Member'),
      subscribed: existing?.subscribed !== undefined ? Boolean(existing.subscribed) : true,
      source: String(existing?.source || source),
      subscribedAt: String(existing?.subscribedAt || nowIso),
      updatedAt: nowIso,
    });
  } catch {
    // Non-fatal
  }
};

// ==========================================
// MAIN SERVERLESS HANDLER
// ==========================================

export default async function handler(req: WebhookRequest, res: WebhookResponse) {
  if (req.method === 'GET') {
    res.status(200).json({
      ok: true,
      service: 'shangrila-telegram-webhook',
      mode: '24/7-instant',
      timestamp: new Date().toISOString(),
    });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method Not Allowed' });
    return;
  }

  try {
    const config = await loadTelegramConfig();
    if (!config || !config.enabled) {
      res.status(200).json({ ok: true, skipped: 'bot_disabled' });
      return;
    }

    // Verify Telegram secret token header with timing-safe comparison when configured
    if (config.autoReplyWebhookSecret) {
      const headerVal =
        req.headers?.['x-telegram-bot-api-secret-token'] ||
        req.headers?.['X-Telegram-Bot-Api-Secret-Token'];
      const provided = Array.isArray(headerVal) ? headerVal[0] : String(headerVal || '');
      if (!provided || !timingSafeMatch(provided, config.autoReplyWebhookSecret)) {
        res.status(401).json({ ok: false, error: 'Unauthorized' });
        return;
      }
    }

    const update = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!update || typeof update !== 'object') {
      res.status(200).json({ ok: true, skipped: 'empty_update' });
      return;
    }

    const updateId = typeof update.update_id === 'number' ? update.update_id : undefined;
    const bMsg = update.business_message || update.message;
    if (!bMsg || !bMsg.chat?.id) {
      res.status(200).json({ ok: true, skipped: 'non_message_update' });
      return;
    }

    // Ignore bot's own echoed messages
    if (bMsg.from?.is_bot) {
      res.status(200).json({ ok: true, skipped: 'bot_message' });
      return;
    }

    const chatIdStr = String(bMsg.chat.id).trim();
    if (!/^-?\d+$/.test(chatIdStr)) {
      res.status(200).json({ ok: true, skipped: 'invalid_chat_id' });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    const msgDateSec = typeof bMsg.date === 'number' && bMsg.date > 0 ? bMsg.date : nowSec;
    const ageSeconds = Math.max(0, nowSec - msgDateSec);

    // GUARD 1: Human Admin Takeover Detection (Outgoing Business Message from Shop Owner/Admin)
    if (update.business_message && String(bMsg.from?.id) !== chatIdStr) {
      await patchFirestoreDoc(`telegramChatStates/${chatIdStr}`, {
        chatId: chatIdStr,
        lastHumanAdminReplySec: msgDateSec,
        lastHumanAdminReplyAt: new Date(msgDateSec * 1000).toISOString(),
        updatedAt: new Date().toISOString(),
      });
      await recordAutoReplyActivity(updateId);
      res.status(200).json({ ok: true, action: 'human_takeover_recorded' });
      return;
    }

    const incomingText = String(bMsg.text || bMsg.caption || '').trim();
    const senderFirstName = String(bMsg.from?.first_name || bMsg.chat?.first_name || '');
    const senderLastName = String(bMsg.from?.last_name || bMsg.chat?.last_name || '');
    const senderUsername = String(bMsg.from?.username || bMsg.chat?.username || '');
    const fullDisplayName =
      [senderFirstName, senderLastName].filter(Boolean).join(' ') || senderUsername || 'Telegram Guest';

    // 1. Capture customer Chat ID for broadcast / booking notifications
    if (isPrivateUserChatId(chatIdStr)) {
      await captureCustomerSubscriber(
        chatIdStr,
        fullDisplayName,
        extractMyanmarPhone(incomingText),
        senderUsername,
        senderFirstName,
        senderLastName,
        update.business_message ? 'business_dm' : 'bot_command',
        config
      );
    }

    // 2. Check Keyword Auto-Reply match
    if (!incomingText || !config.businessAutoReplyEnabled) {
      await recordAutoReplyActivity(updateId);
      res.status(200).json({ ok: true, skipped: 'autoreply_disabled_or_no_text' });
      return;
    }

    const matchedRule = matchKeywordRule(incomingText, config.businessAutoReplyRules);
    if (!matchedRule) {
      await recordAutoReplyActivity(updateId);
      res.status(200).json({ ok: true, skipped: 'no_keyword_match' });
      return;
    }

    const uniqueMsgKey = `${chatIdStr}_${bMsg.message_id || msgDateSec}`;

    // GUARD 2: Stale Message Guard (NEVER send late replies to old messages!)
    if (ageSeconds > config.autoReplyMaxAgeSeconds) {
      await recordAutoReplyActivity(
        updateId,
        {
          id: uniqueMsgKey,
          timestamp: new Date().toISOString(),
          chatId: chatIdStr,
          customerName: fullDisplayName,
          incomingPreview: incomingText.slice(0, 60),
          ruleName: matchedRule.name,
          status: 'skipped_stale',
          ageSeconds,
          via: 'webhook',
        },
        uniqueMsgKey
      );
      res.status(200).json({ ok: true, skipped: 'stale_message', ageSeconds });
      return;
    }

    // GUARD 3: Human Admin Takeover Pause
    const chatState = await loadChatState(chatIdStr);
    const lastHumanSec = Number(chatState.lastHumanAdminReplySec || 0);
    if (
      lastHumanSec > 0 &&
      (lastHumanSec >= msgDateSec ||
        (config.autoReplyHumanPauseMinutes > 0 &&
          nowSec - lastHumanSec < config.autoReplyHumanPauseMinutes * 60))
    ) {
      await recordAutoReplyActivity(
        updateId,
        {
          id: uniqueMsgKey,
          timestamp: new Date().toISOString(),
          chatId: chatIdStr,
          customerName: fullDisplayName,
          incomingPreview: incomingText.slice(0, 60),
          ruleName: matchedRule.name,
          status: 'skipped_admin_active',
          ageSeconds,
          via: 'webhook',
        },
        uniqueMsgKey
      );
      res.status(200).json({ ok: true, skipped: 'human_admin_active' });
      return;
    }

    // GUARD 4: Same-Rule Cooldown per chat
    const lastRuleReplies = chatState.lastRuleReplies || {};
    const prevRuleSec = Number(lastRuleReplies[matchedRule.id] || 0);
    if (
      config.autoReplyRuleCooldownSeconds > 0 &&
      prevRuleSec > 0 &&
      nowSec - prevRuleSec < config.autoReplyRuleCooldownSeconds
    ) {
      await recordAutoReplyActivity(
        updateId,
        {
          id: uniqueMsgKey,
          timestamp: new Date().toISOString(),
          chatId: chatIdStr,
          customerName: fullDisplayName,
          incomingPreview: incomingText.slice(0, 60),
          ruleName: matchedRule.name,
          status: 'skipped_cooldown',
          ageSeconds,
          via: 'webhook',
        },
        uniqueMsgKey
      );
      res.status(200).json({ ok: true, skipped: 'rule_cooldown' });
      return;
    }

    // GUARD 5: Atomic Cross-Device / Retry Deduplication
    const claimResult = await claimDedupKeyAtomically(uniqueMsgKey, chatIdStr, matchedRule.id);
    if (claimResult === 'duplicate') {
      res.status(200).json({ ok: true, skipped: 'duplicate_message' });
      return;
    }

    // SEND INSTANT AUTO-REPLY (< 1 SECOND)
    const isBusinessDm = Boolean(bMsg.business_connection_id);
    const replyMarkup = buildRuleInlineKeyboard(matchedRule, config.webAppUrl, isBusinessDm);

    const sentOk = await sendTelegramMessage(
      config.botToken,
      chatIdStr,
      matchedRule.replyMessage,
      replyMarkup,
      bMsg.business_connection_id,
      bMsg.message_id
    );

    if (sentOk) {
      await patchFirestoreDoc(`telegramChatStates/${chatIdStr}`, {
        chatId: chatIdStr,
        lastBotReplySec: nowSec,
        lastRuleReplies: { ...lastRuleReplies, [matchedRule.id]: nowSec },
        updatedAt: new Date().toISOString(),
      });
    }

    await recordAutoReplyActivity(
      updateId,
      {
        id: uniqueMsgKey,
        timestamp: new Date().toISOString(),
        chatId: chatIdStr,
        customerName: fullDisplayName,
        incomingPreview: incomingText.slice(0, 60),
        ruleName: matchedRule.name,
        status: sentOk ? 'sent' : 'failed',
        ageSeconds,
        via: 'webhook',
      },
      uniqueMsgKey
    );

    res.status(200).json({ ok: true, sent: sentOk, ruleId: matchedRule.id, ageSeconds });
  } catch (err) {
    console.error('Telegram webhook error:', err);
    // Always return 200 to Telegram on internal errors so Telegram never retries infinitely and floods users
    res.status(200).json({ ok: false, handled: true });
  }
}
