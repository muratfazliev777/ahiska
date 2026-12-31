// Хранилище: IndexedDB (надёжнее localStorage на iOS), события изменений, модель данных.

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const nowISO = () => new Date().toISOString();

export const SCHEMA_VERSION = 1;

export const DEFAULT_CATEGORIES = [
  // расходы: group — need (необходимое) | want (желания) | save (сбережения/долги)
  { id: 'groceries', name: 'Продукты', icon: '🛒', color: '#34d399', kind: 'expense', group: 'need' },
  { id: 'cafe', name: 'Кафе и доставка', icon: '☕️', color: '#f59e0b', kind: 'expense', group: 'want' },
  { id: 'transport', name: 'Транспорт', icon: '🚕', color: '#60a5fa', kind: 'expense', group: 'need' },
  { id: 'car', name: 'Авто и топливо', icon: '⛽️', color: '#38bdf8', kind: 'expense', group: 'need' },
  { id: 'home', name: 'Дом и ЖКХ', icon: '🏠', color: '#a78bfa', kind: 'expense', group: 'need' },
  { id: 'communication', name: 'Связь и интернет', icon: '📶', color: '#22d3ee', kind: 'expense', group: 'need' },
  { id: 'subscriptions', name: 'Подписки', icon: '🔁', color: '#f472b6', kind: 'expense', group: 'want' },
  { id: 'shopping', name: 'Покупки', icon: '🛍️', color: '#fb7185', kind: 'expense', group: 'want' },
  { id: 'clothes', name: 'Одежда', icon: '👕', color: '#e879f9', kind: 'expense', group: 'want' },
  { id: 'health', name: 'Здоровье', icon: '💊', color: '#4ade80', kind: 'expense', group: 'need' },
  { id: 'beauty', name: 'Красота', icon: '💅', color: '#f9a8d4', kind: 'expense', group: 'want' },
  { id: 'sport', name: 'Спорт', icon: '🏋️', color: '#2dd4bf', kind: 'expense', group: 'want' },
  { id: 'education', name: 'Образование', icon: '📚', color: '#818cf8', kind: 'expense', group: 'save' },
  { id: 'entertainment', name: 'Развлечения', icon: '🎬', color: '#fbbf24', kind: 'expense', group: 'want' },
  { id: 'family', name: 'Семья и дети', icon: '👨‍👩‍👧', color: '#fdba74', kind: 'expense', group: 'need' },
  { id: 'gifts', name: 'Подарки', icon: '🎁', color: '#fca5a5', kind: 'expense', group: 'want' },
  { id: 'travel', name: 'Путешествия', icon: '✈️', color: '#7dd3fc', kind: 'expense', group: 'want' },
  { id: 'transfers', name: 'Переводы людям', icon: '↗️', color: '#94a3b8', kind: 'expense', group: 'want' },
  { id: 'loans', name: 'Кредиты и %', icon: '🏦', color: '#f87171', kind: 'expense', group: 'save' },
  { id: 'other', name: 'Другое', icon: '•••', color: '#a1a1aa', kind: 'expense', group: 'want' },
  // доходы
  { id: 'salary', name: 'Зарплата', icon: '💼', color: '#34d399', kind: 'income' },
  { id: 'business', name: 'Бизнес', icon: '📈', color: '#22c55e', kind: 'income' },
  { id: 'freelance', name: 'Подработка', icon: '🧑‍💻', color: '#2dd4bf', kind: 'income' },
  { id: 'invest_income', name: 'Инвестиции и %', icon: '💹', color: '#60a5fa', kind: 'income' },
  { id: 'cashback', name: 'Кэшбэк и бонусы', icon: '🎯', color: '#fbbf24', kind: 'income' },
  { id: 'transfers_in', name: 'Переводы от людей', icon: '↘️', color: '#94a3b8', kind: 'income' },
  { id: 'income_other', name: 'Прочие доходы', icon: '✨', color: '#a78bfa', kind: 'income' },
];

export const ASSET_TYPES = {
  cash: { name: 'Наличные', icon: '💵', liquid: true },
  deposit: { name: 'Вклад / накопит. счёт', icon: '🏦', liquid: true },
  stocks: { name: 'Акции и фонды', icon: '📈', liquid: true },
  bonds: { name: 'Облигации', icon: '📜', liquid: true },
  crypto: { name: 'Криптовалюта', icon: '🪙', liquid: true },
  gold: { name: 'Золото', icon: '🥇', liquid: true },
  realty: { name: 'Недвижимость', icon: '🏢', liquid: false },
  car: { name: 'Автомобиль', icon: '🚗', liquid: false },
  business: { name: 'Бизнес / доля', icon: '🏪', liquid: false },
  other: { name: 'Другое', icon: '📦', liquid: false },
  // обязательства
  loan: { name: 'Кредит', icon: '💳', liability: true },
  mortgage: { name: 'Ипотека', icon: '🏠', liability: true },
  creditcard: { name: 'Кредитная карта', icon: '💳', liability: true },
};

export function defaultData(baseCurrency = 'RUB') {
  const t = nowISO();
  return {
    schema: SCHEMA_VERSION,
    settings: {
      baseCurrency,
      rates: { RUB: 1, USD: 92, EUR: 100, KZT: 0.18, UZS: 0.0073, TRY: 2.6, GBP: 118, CNY: 12.7, KGS: 1.06, AZN: 54, GEL: 34, AMD: 0.24, BYN: 28, UAH: 2.2 },
      monthlyBudget: 0,
      savingsGoalPct: 20,
      theme: 'dark',
      updatedAt: t,
      onboarded: false,
    },
    accounts: [
      { id: 'acc_card', name: 'Основная карта', type: 'card', currency: baseCurrency, initial: 0, last4: '', color: '#6366f1', updatedAt: t },
      { id: 'acc_cash', name: 'Наличные', type: 'cash', currency: baseCurrency, initial: 0, last4: '', color: '#10b981', updatedAt: t },
    ],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, budget: 0, updatedAt: t })),
    transactions: [],
    debts: [],
    assets: [],
    goals: [],
    rules: [],
    snapshots: {}, // { 'YYYY-MM': netWorth }
    inbox: { processed: [] }, // номера обработанных issue
  };
}

// --- IndexedDB key-value ---------------------------------------------------
const DB_NAME = 'liquid-finance';
let ns = ''; // в Telegram у каждого аккаунта на устройстве свои данные
export const setNamespace = (v) => (ns = v);
let dbp;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}
export async function kvGet(key) {
  key = ns + key;
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const r = d.transaction('kv').objectStore('kv').get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  } catch {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : undefined;
  }
}
export async function kvSet(key, value) {
  key = ns + key;
  try {
    const d = await db();
    await new Promise((res, rej) => {
      const tx = d.transaction('kv', 'readwrite');
      tx.objectStore('kv').put(value, key);
      tx.oncomplete = res;
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    localStorage.setItem(key, JSON.stringify(value));
  }
}

// --- Store -----------------------------------------------------------------
const listeners = new Set();
export const store = {
  data: null,
  dirty: false,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  async load() {
    let d = await kvGet('data');
    if (!d) d = defaultData();
    this.data = migrate(d);
    return this.data;
  },
  async persist() {
    await kvSet('data', this.data);
  },
  /** Изменить данные: fn(data). Сохраняет и уведомляет подписчиков. */
  async mutate(fn, { silent = false } = {}) {
    fn(this.data);
    this.dirty = true;
    await this.persist();
    if (!silent) listeners.forEach((l) => l(this.data));
  },
  replace(d) {
    this.data = migrate(d);
    this.dirty = true;
    const saved = this.persist();
    listeners.forEach((l) => l(this.data));
    return saved;
  },
  notify() {
    listeners.forEach((l) => l(this.data));
  },
};

function migrate(d) {
  const def = defaultData(d?.settings?.baseCurrency || 'RUB');
  d.schema = SCHEMA_VERSION;
  d.settings = { ...def.settings, ...(d.settings || {}) };
  d.settings.rates = { ...def.settings.rates, ...(d.settings.rates || {}) };
  for (const k of ['accounts', 'categories', 'transactions', 'debts', 'assets', 'goals', 'rules']) if (!Array.isArray(d[k])) d[k] = def[k];
  if (!d.snapshots) d.snapshots = {};
  if (!d.inbox) d.inbox = { processed: [] };
  // новые категории по умолчанию, если их нет
  for (const c of DEFAULT_CATEGORIES) if (!d.categories.some((x) => x.id === c.id)) d.categories.push({ ...c, budget: 0, updatedAt: nowISO() });
  return d;
}

// --- Хелперы для записей с мягким удалением --------------------------------
export const alive = (arr) => arr.filter((x) => !x.deleted);

export function upsert(arr, item) {
  item.updatedAt = nowISO();
  const i = arr.findIndex((x) => x.id === item.id);
  if (i >= 0) arr[i] = { ...arr[i], ...item };
  else arr.push(item);
  return item;
}
export function softDelete(arr, id) {
  const it = arr.find((x) => x.id === id);
  if (it) {
    it.deleted = true;
    it.updatedAt = nowISO();
  }
}

// --- Слияние при синхронизации (по id, побеждает свежий updatedAt) ----------
export function mergeData(local, remote) {
  if (!remote) return local;
  if (!local) return remote;
  const out = { ...local };
  for (const k of ['accounts', 'categories', 'transactions', 'debts', 'assets', 'goals', 'rules']) {
    const map = new Map();
    for (const it of remote[k] || []) map.set(it.id, it);
    for (const it of local[k] || []) {
      const r = map.get(it.id);
      if (!r || (it.updatedAt || '') >= (r.updatedAt || '')) map.set(it.id, it);
    }
    out[k] = [...map.values()];
  }
  out.settings = (local.settings?.updatedAt || '') >= (remote.settings?.updatedAt || '') ? local.settings : { ...remote.settings };
  out.snapshots = { ...(remote.snapshots || {}), ...(local.snapshots || {}) };
  const failed = new Map();
  for (const f of [...(remote.inbox?.failed || []), ...(local.inbox?.failed || [])]) failed.set(f.id, f);
  out.inbox = { processed: [...new Set([...(remote.inbox?.processed || []), ...(local.inbox?.processed || [])])].slice(-3000), failed: [...failed.values()].slice(-100) };
  return out;
}

// --- Валюты и расчёты ------------------------------------------------------
export function rate(data, cur) {
  const base = data.settings.baseCurrency;
  if (!cur || cur === base) return 1;
  const r = data.settings.rates;
  // курсы хранятся относительно RUB; пересчитываем в базовую валюту
  const toRub = r[cur] ?? 1;
  const baseToRub = r[base] ?? 1;
  return toRub / baseToRub;
}
export const toBase = (data, amount, cur) => (Number(amount) || 0) * rate(data, cur);

export function accountBalance(data, accId) {
  const acc = data.accounts.find((a) => a.id === accId);
  if (!acc) return 0;
  let b = Number(acc.initial) || 0;
  for (const t of data.transactions) {
    if (t.deleted) continue;
    const a = Number(t.amount) || 0;
    if (t.type === 'income' && t.accountId === accId) b += a;
    else if (t.type === 'expense' && t.accountId === accId) b -= a;
    else if (t.type === 'transfer') {
      if (t.accountId === accId) b -= a;
      if (t.toAccountId === accId) b += Number(t.toAmount) || a;
    } else if (t.type === 'debt' && t.accountId === accId) b += t.direction === 'in' ? a : -a;
  }
  return b;
}

export function debtLeft(debt) {
  const paid = (debt.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
  return Math.max(0, (Number(debt.amount) || 0) - paid);
}

export function totals(data) {
  const accounts = alive(data.accounts).filter((a) => !a.archived);
  const accSum = accounts.reduce((s, a) => s + toBase(data, accountBalance(data, a.id), a.currency), 0);
  const assets = alive(data.assets);
  const assetSum = assets.filter((a) => !ASSET_TYPES[a.type]?.liability).reduce((s, a) => s + toBase(data, a.value, a.currency), 0);
  const liabSum = assets.filter((a) => ASSET_TYPES[a.type]?.liability).reduce((s, a) => s + toBase(data, a.value, a.currency), 0);
  const debts = alive(data.debts).filter((d) => !d.closed);
  const owedToMe = debts.filter((d) => d.direction === 'owed_to_me').reduce((s, d) => s + toBase(data, debtLeft(d), d.currency), 0);
  const iOwe = debts.filter((d) => d.direction === 'i_owe').reduce((s, d) => s + toBase(data, debtLeft(d), d.currency), 0);
  const liquidAssets = assets.filter((a) => ASSET_TYPES[a.type]?.liquid).reduce((s, a) => s + toBase(data, a.value, a.currency), 0);
  return {
    accounts: accSum,
    assets: assetSum,
    liabilities: liabSum,
    owedToMe,
    iOwe,
    liquid: accSum + liquidAssets,
    netWorth: accSum + assetSum + owedToMe - iOwe - liabSum,
  };
}
