// Личный бот как «почтовый ящик» — без своего сервера.
//
//  • Вы пишете боту «350 кофе» → при открытии приложение забирает сообщения через getUpdates
//    (Telegram хранит их 24 часа).
//  • Команда iPhone (Apple Pay, SMS, быстрая запись) вызывает sendMessage → текст сразу виден в чате,
//    а приложение при открытии читает эти сообщения и отмечает их «✅». Срока хранения нет.
//
// Токен принадлежит вашему личному боту и лежит только в вашем облаке Telegram и на этом устройстве.
// Запросы — «простые» (обычная форма), чтобы браузер не делал предварительную проверку CORS.

const API = 'https://api.telegram.org';

export class BotError extends Error {
  constructor(message, code = 0, retryAfter = 0) {
    super(message);
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export async function call(token, method, params = {}) {
  let body;
  if (params instanceof FormData) body = params;
  else {
    body = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined) body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  let j;
  try {
    const r = await fetch(`${API}/bot${token}/${method}`, { method: 'POST', body, cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit' });
    j = await r.json();
  } catch {
    throw new BotError('Нет связи с api.telegram.org');
  }
  if (!j.ok) throw new BotError(j.description || 'Ошибка Telegram', j.error_code, j.parameters?.retry_after);
  return j.result;
}

export const validToken = (t) => /^\d{5,}:[A-Za-z0-9_-]{30,}$/.test(t);

/** Подпись initData сделана этим же токеном? Значит, токен — от бота, в котором открыто приложение. */
export async function tokenMatches(token, initData) {
  const p = new URLSearchParams(initData);
  const want = p.get('hash');
  p.delete('hash');
  const text = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const enc = new TextEncoder();
  const hmac = async (key, msg) => {
    const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
  };
  const got = await hmac(await hmac(enc.encode('WebAppData'), token), text);
  return [...got].map((b) => b.toString(16).padStart(2, '0')).join('') === want;
}

/** Подключить бота: проверить токен, поставить кнопку приложения в чат, отправить приветствие. */
export async function connect(token, chat, appUrl) {
  const me = await call(token, 'getMe');
  await call(token, 'deleteWebhook'); // иначе getUpdates не работает
  let hello;
  try {
    hello = await call(token, 'sendMessage', {
      chat_id: chat,
      text: '✨ AuraFinance подключена.\n\nПишите сюда траты обычным текстом:\n350 кофе\nтакси 420\n+5000 зарплата\nвчера 900 аптека\n\nОни появятся в приложении, когда вы его откроете (не реже раза в сутки).',
      disable_notification: true,
    });
  } catch (e) {
    if (e.code === 403 || /chat not found/i.test(e.message)) throw new BotError('Откройте чат с ботом, нажмите «Старт» и попробуйте ещё раз', e.code);
    throw e;
  }
  const extras = [
    ['setChatMenuButton', { menu_button: { type: 'web_app', text: 'AuraFinance', web_app: { url: appUrl } } }],
    ['setMyShortDescription', { short_description: 'Личные финансы: расходы, доходы, долги и капитал' }],
    ['setMyDescription', { description: 'Нажмите «Старт», затем откройте приложение кнопкой внизу. Траты можно писать прямо сюда: «350 кофе».' }],
  ];
  for (const [m, p] of extras) await call(token, m, p).catch((e) => console.warn(m, e.message));
  return { token, username: me.username, chat, last: hello.message_id, offset: 0, probed: Date.now(), own: [] };
}

const MISS = 5; // столько подряд несуществующих номеров — значит, новых сообщений нет

/**
 * Забрать новое. Возвращает { items: [{id, text, date, from:'me'|'bot'}], cfg } — cfg сохраняйте ПОСЛЕ записи операций.
 */
export async function collect(cfg, appUrl, { probe = false } = {}) {
  const next = { ...cfg, own: [...(cfg.own || [])] };
  const items = [];
  const mine = new Set();

  // 1. Что написал пользователь (чужие сообщения боту игнорируем)
  for (let page = 0; page < 5; page++) {
    const ups = await call(cfg.token, 'getUpdates', { offset: next.offset || undefined, limit: 100, timeout: 0, allowed_updates: ['message'] });
    for (const u of ups) {
      next.offset = u.update_id + 1;
      const m = u.message;
      if (!m || m.chat?.id !== cfg.chat || m.from?.id !== cfg.chat) continue;
      mine.add(m.message_id);
      const text = (m.text || m.caption || '').trim();
      if (text && !text.startsWith('/')) items.push({ id: m.message_id, text, date: new Date(m.date * 1000).toISOString(), from: 'me' });
    }
    if (ups.length < 100) break;
  }

  // 2. Что прислали команды iPhone (сообщения от имени бота). Прочитать своё сообщение по номеру можно,
  //    изменив у него кнопку: в ответ Telegram возвращает само сообщение.
  let limit = Infinity;
  if (probe || Date.now() - (cfg.probed || 0) > 864e5) {
    // раз в сутки узнаём точный последний номер — на случай больших пропусков
    const p = await call(cfg.token, 'sendMessage', { chat_id: cfg.chat, text: '🔄', disable_notification: true });
    await call(cfg.token, 'deleteMessage', { chat_id: cfg.chat, message_id: p.message_id }).catch(() => next.own.push(p.message_id));
    limit = p.message_id;
    next.probed = Date.now();
  }
  const top = Math.max(0, ...mine);
  let id = cfg.last + 1;
  let miss = 0;
  let last = cfg.last;
  let throttled = false;
  scan: while (id < limit && (miss < MISS || limit !== Infinity || id <= top)) {
    const batch = Array.from({ length: Math.min(MISS, limit - id) }, (_, i) => id + i);
    const res = await Promise.all(
      batch.map((n) => {
        if (mine.has(n) || next.own.includes(n)) return { seen: true };
        return call(cfg.token, 'editMessageReplyMarkup', {
          chat_id: cfg.chat,
          message_id: n,
          reply_markup: { inline_keyboard: [[{ text: 'Открыть AuraFinance', web_app: { url: `${appUrl}?m=${n}.${Date.now().toString(36)}` } }]] },
        }).then((msg) => ({ msg, seen: true }), (e) => {
          if (e.code === 400) return { seen: !/not found/i.test(e.message) };
          return { stop: true };
        });
      }),
    );
    for (let i = 0; i < batch.length; i++) {
      const r = res[i];
      if (r.stop) {
        throttled = true;
        break scan; // дочитаем в следующий раз с этого же места
      }
      if (r.seen) {
        miss = 0;
        last = batch[i];
      } else miss++;
      const text = r.msg?.text?.trim();
      if (text) items.push({ id: batch[i], text, date: new Date(r.msg.date * 1000).toISOString(), from: 'bot' });
    }
    id += batch.length;
  }
  next.last = throttled ? last : limit !== Infinity ? Math.max(last, limit) : Math.max(last, top);
  if (throttled) next.probed = cfg.probed;
  next.own = next.own.filter((n) => n > next.last);
  items.sort((a, b) => a.id - b.id);
  return { items, cfg: next };
}

/** Отметить обработанное: реакция на ваше сообщение, «✅ …» вместо текста команды. */
export async function acknowledge(cfg, results) {
  for (const r of results.slice(0, 40)) {
    try {
      if (r.from === 'me') await call(cfg.token, 'setMessageReaction', { chat_id: cfg.chat, message_id: r.id, reaction: [{ type: 'emoji', emoji: r.ok ? '👌' : '🤔' }] });
      else await call(cfg.token, 'editMessageText', { chat_id: cfg.chat, message_id: r.id, text: r.ok ? `✅ ${r.summary}` : `❓ Не понял сумму — откройте приложение:\n${r.text}`.slice(0, 1000) });
    } catch (e) {
      if (e.code === 429) return;
    }
  }
}

/** Прислать файл (резервную копию, отчёт) в чат с ботом. */
export async function sendFile(cfg, name, text, type, caption = '') {
  const f = new FormData();
  f.set('chat_id', String(cfg.chat));
  f.set('caption', caption);
  f.set('document', new File([text], name, { type }));
  const m = await call(cfg.token, 'sendDocument', f);
  return { ...cfg, own: [...(cfg.own || []), m.message_id] };
}

/** Адрес, на который команда iPhone отправляет текст (поле формы «text»). */
export const ingestUrl = (cfg) => `${API}/bot${cfg.token}/sendMessage?chat_id=${cfg.chat}`;
