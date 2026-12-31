// Обёртка над Telegram Mini App: запуск, полный экран, «Назад», вибрация, Face ID, стартовые ссылки.
// Вне Telegram все функции безопасно ничего не делают.

export const inTelegram =
  typeof window !== 'undefined' &&
  (/[#&]tgWebApp(Data|Version|Platform)=/.test(location.hash) || !!window.TelegramWebviewProxy || (() => {
    try {
      return !!JSON.parse(sessionStorage.getItem('__telegram__initParams') || '{}').tgWebAppVersion;
    } catch {
      return false;
    }
  })());

let app = null;
export const tg = () => app;
export const tgUser = () => app?.initDataUnsafe?.user || null;
const has = (v) => !!app?.isVersionAtLeast?.(v);
const isPhone = () => ['ios', 'android'].includes(app?.platform);
const quiet = (fn) => {
  try {
    return fn();
  } catch (e) {
    console.warn('telegram', e);
  }
};

/** Загрузить SDK и подготовить окно. Возвращает true, если приложение открыто в Telegram. */
export async function initTelegram() {
  if (!inTelegram) return false;
  await new Promise((res) => {
    const s = document.createElement('script');
    s.src = new URL('vendor/telegram-web-app.js', import.meta.url).href;
    s.onload = s.onerror = res;
    document.head.appendChild(s);
  });
  app = window.Telegram?.WebApp || null;
  if (!app?.initData) {
    app = null;
    return false;
  }
  document.documentElement.classList.add('tg', `tg-${app.platform}`);
  quiet(() => app.ready());
  quiet(() => app.expand());
  if (has('7.7')) quiet(() => app.disableVerticalSwipes());
  if (has('8.0') && isPhone()) {
    quiet(() => app.requestFullscreen());
    quiet(() => app.lockOrientation());
  }
  return true;
}

export function setTelegramColors(bg) {
  if (!app) return;
  if (has('6.9')) quiet(() => app.setHeaderColor(bg));
  if (has('6.1')) quiet(() => app.setBackgroundColor(bg));
  if (has('7.10')) quiet(() => app.setBottomBarColor(bg));
}

// ---------- вибрация -------------------------------------------------------
export function haptic(kind = 'light') {
  if (!has('6.1')) return;
  const h = app.HapticFeedback;
  quiet(() => (kind === 'select' ? h.selectionChanged() : ['success', 'warning', 'error'].includes(kind) ? h.notificationOccurred(kind) : h.impactOccurred(kind)));
}

// ---------- кнопка «Назад» --------------------------------------------------
let backFn = null;
export function onBack(fn) {
  backFn = fn;
  if (has('6.1')) quiet(() => app.BackButton.onClick(() => backFn?.()));
}
export function showBack(visible) {
  if (has('6.1')) quiet(() => (visible ? app.BackButton.show() : app.BackButton.hide()));
}

// ---------- ссылка быстрого запуска -------------------------------------------
export const startParam = () => app?.initDataUnsafe?.start_param || new URLSearchParams(location.search).get('q') || '';

/**
 * Параметр ссылки → что открыть. Telegram разрешает в нём только буквы, цифры, «_» и «-».
 *   new | e         — пустая быстрая запись расхода;   i | income — дохода
 *   350 | e350_50   — расход 350 / 350,50;             i5000      — доход 5000
 *   e350-cafe | e-cafe — сразу с категорией
 */
export function parseStart(p) {
  const s = String(p || '').trim();
  if (!s) return null;
  if (/^(new|expense)$/i.test(s)) return { type: 'expense', amount: '', categoryId: null };
  if (/^income$/i.test(s)) return { type: 'income', amount: '', categoryId: null };
  const m = s.match(/^([ei]?)(\d{1,10}(?:_\d{1,2})?)?(?:-([A-Za-z0-9_]+))?$/i);
  if (!m || (!m[1] && !m[2])) return null;
  return { type: m[1].toLowerCase() === 'i' ? 'income' : 'expense', amount: (m[2] || '').replace('_', '.'), categoryId: m[3] || null };
}
/** Ссылка, которую открывает команда/виджет iPhone. tg:// попадает сразу в Telegram, минуя Safari. */
export const quickLink = (bot, param = 'new') => `tg://resolve?domain=${bot}&startapp=${param}`;
export const webLink = (bot, param) => `https://t.me/${bot}${param ? `?startapp=${param}` : ''}`;

export const closeApp = () => quiet(() => app?.close());

// ---------- иконка на экран «Домой» -------------------------------------------
export const canAddToHome = () => has('8.0') && isPhone();
export const addToHome = () => quiet(() => app.addToHomeScreen());

// ---------- Face ID / Touch ID ---------------------------------------------------
let bioP = null;
const bioInit = () =>
  (bioP ||= new Promise((res) => {
    const b = has('7.2') ? app.BiometricManager : null;
    if (!b) return res(null);
    if (b.isInited) return res(b);
    const t = setTimeout(() => res(null), 3000);
    quiet(() => b.init(() => (clearTimeout(t), res(b))));
  }));
export async function biometricName() {
  const b = await bioInit();
  if (!b?.isBiometricAvailable) return null;
  return b.biometricType === 'face' ? 'Face ID' : 'отпечатку';
}
/** → 'ok' | 'fail' | 'unavailable' | 'denied' */
export async function biometricAuth(reason) {
  const b = await bioInit();
  if (!b?.isBiometricAvailable) return 'unavailable';
  if (!b.isAccessGranted) {
    const granted = await new Promise((r) => quiet(() => b.requestAccess({ reason }, r)));
    if (!granted) return 'denied';
  }
  return new Promise((r) => {
    try {
      b.authenticate({ reason }, (ok) => r(ok ? 'ok' : 'fail'));
    } catch {
      r('fail');
    }
  });
}
export const openBiometricSettings = () => quiet(() => app.BiometricManager.openSettings());

// ---------- CloudStorage (промисы) ----------------------------------------------
export function telegramKV() {
  if (!has('6.9')) return null;
  const c = app.CloudStorage;
  const call = (method, ...args) =>
    new Promise((res, rej) => {
      const t = setTimeout(() => rej(new Error('Telegram не отвечает')), 15000);
      c[method](...args, (err, v) => {
        clearTimeout(t);
        if (err) rej(new Error(String(err)));
        else res(v);
      });
    });
  return {
    get: (k) => call('getItem', k),
    getMany: (keys) => call('getItems', keys),
    set: (k, v) => call('setItem', k, v),
    remove: (keys) => call('removeItems', keys),
    keys: () => call('getKeys'),
  };
}
