// Разбор текстов банковских SMS / уведомлений / данных Apple Wallet.
// Чистый модуль без зависимостей от DOM — его можно тестировать в Node.

const CUR_MAP = [
  [/^(₽|руб\.?|рублей|рубля|рубль|р\.?|rub|rur)$/i, 'RUB'],
  [/^(\$|usd|долл\.?|dollars?)$/i, 'USD'],
  [/^(€|eur|евро)$/i, 'EUR'],
  [/^(₸|kzt|тг|тенге)$/i, 'KZT'],
  [/^(сум|uzs|so['‘’]?m)$/i, 'UZS'],
  [/^(₺|tl|try)$/i, 'TRY'],
  [/^(сом|kgs)$/i, 'KGS'],
  [/^(£|gbp)$/i, 'GBP'],
  [/^(¥|cny|юаней|юаня|юань)$/i, 'CNY'],
  [/^(₴|грн|uah)$/i, 'UAH'],
  [/^(byn|бел\.?\s?руб\.?)$/i, 'BYN'],
  [/^(₼|azn|ман\.?)$/i, 'AZN'],
  [/^(₾|gel|лари)$/i, 'GEL'],
  [/^(֏|amd|драм)$/i, 'AMD'],
];

const CUR_RE_SRC =
  "(?:₽|руб(?:лей|ля|ль|\\.)?|р\\.?(?![а-яёa-z])|RUB|RUR|\\$|USD|долл\\.?|€|EUR|евро|₸|KZT|тг|тенге|сум|UZS|so['‘’]?m|₺|TL|TRY|сом|KGS|£|GBP|¥|CNY|юан(?:ей|я|ь)|₴|грн|UAH|BYN|₼|AZN|₾|GEL|֏|AMD)(?![a-zа-яё])";
const NUM_RE_SRC =
  '(?<![\\d*,.])(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d{1,3}(?:[,.]\\d{3})+(?=[.,]\\d{1,2}(?!\\d)|[^\\d.,]|$)|\\d+)(?:[.,]\\d{1,2})?(?![\\d])';

export function currencyCode(token, fallback = null) {
  if (!token) return fallback;
  const t = token.trim();
  for (const [re, code] of CUR_MAP) if (re.test(t)) return code;
  return fallback;
}

export const CURRENCY_SYMBOL = {
  RUB: '₽', USD: '$', EUR: '€', KZT: '₸', UZS: 'сум', TRY: '₺', KGS: 'сом', GBP: '£',
  CNY: '¥', UAH: '₴', BYN: 'Br', AZN: '₼', GEL: '₾', AMD: '֏',
};

// "1 234,56" | "1,234.56" | "1.500" | "250.00" -> number
export function parseNumber(str) {
  if (str == null) return NaN;
  let s = String(str).replace(/[\s  ]/g, '').replace(/^[+\-−]/, '');
  if (!s) return NaN;
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  if (lastSep === -1) return Number(s);
  const tail = s.slice(lastSep + 1);
  if (tail.length === 3 && /^\d+$/.test(s.slice(0, lastSep).replace(/[.,]/g, ''))) {
    // разделитель тысяч: 1.500 / 1,234
    return Number(s.replace(/[.,]/g, ''));
  }
  const intPart = s.slice(0, lastSep).replace(/[.,]/g, '');
  return Number(intPart + '.' + tail);
}

// Все суммы с валютой в тексте: [{value, currency, index, end}]
export function findAmounts(text) {
  const re = new RegExp(
    `(?:(${CUR_RE_SRC})\\s?(${NUM_RE_SRC})|(${NUM_RE_SRC})\\s?(${CUR_RE_SRC}))`,
    'giu'
  );
  const out = [];
  let m;
  while ((m = re.exec(text))) {
    const num = m[2] || m[3];
    const cur = m[1] || m[4];
    const value = parseNumber(num);
    if (!isFinite(value)) continue;
    out.push({ value, currency: currencyCode(cur), index: m.index, end: m.index + m[0].length });
  }
  return out;
}

const BALANCE_BEFORE = /(баланс|остаток|ост\.?|доступно|дост\.?|бал\.?|balance|avail(?:able)?|лимит|limit|bakiye|kullanılabilir)\s*[:\-]?\s*$/i;

const INCOME_RE =
  /(зачисл|поступ|пополн|перевод от|от отправителя|получен|входящ|зарплат|заработн|аванс|возврат|отмена|кэшб|кешб|cashback|refund|received|incoming|deposit|credited|начисл|salary|zachislen|postuplen|popolnen|vozvrat|maaş|gelen|iade)/i;
const EXPENSE_RE =
  /(покупк|оплат|списан|снят|перевод|платеж|платёж|purchase|payment|paid|debit|spent|withdraw|pokupka|oplata|spisan|snyatie|perevod|harcama|ödeme|çekim)/i;

const MERCHANT_STOP =
  /(\.?\s*(?:баланс|остаток|ост\.|доступно|дост\.|бал\.|balance|avail|лимит|limit|bakiye)(?![a-zа-яё])|\s+on card|\s+card ending|\s+по карте|\s+карта\s|\s+karta\s|\s+\d{2}[.:]\d{2}(?:[.:]\d{2,4})?|\s+if this|\s+код(?![a-zа-яё]))/i;

export function findCard(text) {
  const m = text.match(/(?:\*|•+|карт[аыеой]*\s*\*?|счёт|счет|сч\.|card(?:\s*ending(?:\s*in)?)?\s*\*?|karta\s*\*?|mir-|visa|ecmc|mc)\s?(\d{4})(?!\d)/i);
  return m ? m[1] : null;
}

function cleanMerchant(s) {
  if (!s) return '';
  let t = s
    .replace(/^[\s.,;:\-–—|)]+/, '')
    .replace(/^(?:в|во|на|at|in|у|от|для|to|from|магазин|merchant)\s+/i, '');
  const stop = t.search(MERCHANT_STOP);
  if (stop >= 0) t = t.slice(0, stop);
  t = t.split(/[.;\n]\s/)[0];
  t = t
    .replace(/\s+\d+$/g, '') // хвостовые номера терминалов
    .replace(/[\s.,;:\-–—|(]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (t.length > 48) t = t.slice(0, 48).trim();
  if (!/[a-zа-яё]/i.test(t)) return '';
  return t;
}

/**
 * Разобрать текст уведомления.
 * @param {string} text
 * @param {{baseCurrency?:string, hint?:string}} opts hint — заголовок (sms|wallet|quick)
 * @returns {null|{type:'expense'|'income', amount:number, currency:string, merchant:string, card:string|null, balance:number|null, raw:string, source:string}}
 */
export function parseNotification(text, opts = {}) {
  const base = opts.baseCurrency || 'RUB';
  const hint = (opts.hint || '').toLowerCase().trim();
  if (!text) return null;
  const raw = String(text).trim();

  // Формат из команд iPhone: wallet|сумма|продавец|карта|название
  const pipe = raw.split('|').map((s) => s.trim());
  const head = pipe[0].toLowerCase();
  if (pipe.length >= 2 && (head === 'wallet' || head === 'quick' || head === 'income' || head === 'expense')) {
    const amt = findAmounts(pipe[1])[0];
    const value = amt ? amt.value : parseNumber(pipe[1].replace(/[^\d.,\s]/g, ''));
    if (!isFinite(value) || value <= 0) return null;
    let type = head === 'income' ? 'income' : 'expense';
    const extra = (pipe[3] || '').toLowerCase();
    if (head === 'quick' && /(доход|income|\+)/.test(extra)) type = 'income';
    if (head === 'wallet' && /^-/.test(pipe[1].trim())) type = 'income';
    return {
      type,
      amount: round2(value),
      currency: amt?.currency || currencyCode(pipe[1].replace(/[\d.,\s\-+]/g, ''), base),
      merchant: (pipe[2] || '').slice(0, 48),
      card: head === 'wallet' ? (findCard(pipe[3] || '') || null) : null,
      cardName: head === 'wallet' ? (pipe[3] || '') : '',
      balance: null,
      raw,
      source: head === 'wallet' ? 'wallet' : 'quick',
    };
  }

  const amounts = findAmounts(raw);
  let main = null;
  let balance = null;
  for (const a of amounts) {
    const before = raw.slice(Math.max(0, a.index - 24), a.index);
    if (BALANCE_BEFORE.test(before)) {
      if (balance == null) balance = a.value;
      continue;
    }
    if (!main) main = a;
  }
  // Сумма без указания валюты после ключевого слова: "Покупка 450.00 PYATEROCHKA"
  if (!main) {
    const m = raw.match(new RegExp(`(?:покупк\\w*|оплат\\w*|списан\\w*|зачисл\\w*|поступ\\w*|перевод\\w*|снят\\w*|purchase|payment|spent)[^\\d]{0,12}(${NUM_RE_SRC})`, 'iu'));
    if (m) {
      const value = parseNumber(m[1]);
      const idx = m.index + m[0].length - m[1].length;
      if (isFinite(value)) main = { value, currency: base, index: idx, end: idx + m[1].length };
    }
  }
  if (!main || !(main.value > 0)) return null;

  // Тип операции определяем по тексту до слова «баланс/доступно»
  const balIdx = raw.search(/(баланс|остаток|доступно|balance|avail|bakiye)/i);
  const pre = balIdx > 0 ? raw.slice(0, balIdx) : raw;
  let type = 'expense';
  const strongIncome = /(перевод\s+от|от\s+отправителя|перевел[аи]?\s*(?:\(а\)\s*)?вам|отправил[аи]?\s*(?:\(а\)\s*)?вам|зачисл|поступ|пополн|received|incoming|credited|зарплат|заработн|zachislen|postuplen|popolnen|gelen)/i;
  if (strongIncome.test(pre)) type = 'income';
  else if (INCOME_RE.test(pre) && !EXPENSE_RE.test(pre)) type = 'income';
  if (/(отмена|возврат|refund|iade|vozvrat)/i.test(pre)) type = 'income';
  if (/\+\s?$/.test(raw.slice(Math.max(0, main.index - 2), main.index))) type = 'income';

  // Продавец: сначала текст после суммы, затем — перед ней
  let merchant = cleanMerchant(raw.slice(main.end));
  if (!merchant) {
    const before = raw.slice(0, main.index);
    const m = before.match(/(?:в|at|от|from|to|получатель|отправитель)\s+([^,.;\d][^,;]{1,40})[\s,.;:]*$/i);
    if (m) merchant = cleanMerchant(m[1]);
  }
  if (merchant && (INCOME_RE.test(merchant) || EXPENSE_RE.test(merchant)) && merchant.split(' ').length <= 1) merchant = '';

  return {
    type,
    amount: round2(main.value),
    currency: main.currency || base,
    merchant,
    card: findCard(raw),
    cardName: '',
    balance,
    raw,
    source: hint === 'wallet' ? 'wallet' : hint === 'quick' ? 'quick' : 'sms',
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

// --- Автокатегории ---------------------------------------------------------
// Ключи — id категорий по умолчанию (см. store.js)
export const BUILTIN_RULES = {
  groceries: ['пятерочка', 'pyaterochka', 'пятёрочка', 'magnit', 'магнит', 'perekrestok', 'перекресток', 'перекрёсток', 'lenta', 'лента', 'auchan', 'ашан', 'vkusvill', 'вкусвилл', 'diksi', 'дикси', 'metro c&c', 'okey', 'окей', 'spar', 'globus', 'глобус', 'samokat', 'самокат', 'лавка', 'lavka', 'svetofor', 'светофор', 'fix price', 'fixprice', 'migros', 'a101', 'bim ', 'şok', 'carrefour', 'lidl', 'aldi', 'walmart', 'magnum', 'small', 'galmart', 'korzinka', 'makro', 'grocery', 'supermarket', 'продукт', 'market', 'маркет'],
  cafe: ['kfc', 'mcdonald', 'вкусно', 'vkusno', 'burger', 'бургер', 'starbucks', 'coffee', 'кофе', 'cofix', 'cafe', 'кафе', 'restaurant', 'ресторан', 'шоколадница', 'dodo', 'додо', 'pizza', 'пицц', 'sushi', 'суши', 'яндекс еда', 'yandex eda', 'eda.yandex', 'delivery club', 'teremok', 'теремок', 'шаурм', 'doner', 'döner', 'bar ', 'бар ', 'canteen', 'столов', 'surf coffee', 'drinkit'],
  transport: ['yandex go', 'yandex*go', 'yandex.taxi', 'яндекс go', 'uber', 'taxi', 'такси', 'citymobil', 'ситимобил', 'метро', 'metro moscow', 'mosmetro', 'транспорт', 'transport', 'тройка', 'troika', 'автобус', 'bolt', 'indriver', 'parking', 'парковк', 'whoosh', 'urent', 'кикшеринг', 'ржд', 'rzd', 'aeroflot', 'аэрофлот', 'pobeda', 'победа', 's7', 'airlines', 'tutu'],
  car: ['азс', 'azs', 'lukoil', 'лукойл', 'газпромнефть', 'gazprom', 'shell', 'роснефть', 'rosneft', 'tatneft', 'татнефть', 'bp ', 'opet', 'petrol', 'fuel', 'топлив', 'шиномонтаж', 'автомойка', 'car wash', 'автозапчаст', 'exist.ru', 'осаго', 'штраф гибдд'],
  subscriptions: ['netflix', 'spotify', 'apple.com/bill', 'apple.com', 'itunes', 'app store', 'youtube', 'яндекс плюс', 'yandex plus', 'plus.yandex', 'кинопоиск', 'kinopoisk', 'ivi', 'okko', 'start.ru', 'google', 'icloud', 'chatgpt', 'openai', 'anthropic', 'claude', 'telegram premium', 'vk музыка', 'boosty', 'patreon', 'adobe', 'microsoft', 'xbox', 'playstation plus', 'ps plus', 'подписк'],
  communication: ['mts', 'мтс', 'beeline', 'билайн', 'megafon', 'мегафон', 'tele2', 'теле2', 'yota', 'йота', 'ростелеком', 'rostelecom', 'дом.ру', 'интернет', 'internet', 'turkcell', 'vodafone', 'kcell', 'activ', 'altel', 'связь'],
  health: ['apteka', 'аптек', 'pharm', 'клиник', 'clinic', 'медси', 'medsi', 'инвитро', 'invitro', 'гемотест', 'стоматол', 'dental', 'doctor', 'врач', 'hospital', 'здоров', 'eczane'],
  shopping: ['wildberries', 'wb ', 'ozon', 'озон', 'aliexpress', 'amazon', 'trendyol', 'hepsiburada', 'lamoda', 'ламода', 'яндекс маркет', 'market.yandex', 'мегамаркет', 'avito', 'авито', 'dns', 'днс', 'мвидео', 'mvideo', 'эльдорадо', 'eldorado', 'ikea', 'leroy', 'леруа', 'kaspi магазин', 'store', 'shop'],
  clothes: ['zara', 'h&m', 'uniqlo', 'gloria jeans', 'глория', 'befree', 'love republic', 'ostin', 'остин', 'sportmaster', 'спортмастер', 'adidas', 'nike', 'puma', 'lc waikiki', 'koton', 'defacto', 'обув', 'одежд', 'befree', 'mango'],
  home: ['жкх', 'жилищ', 'квартплат', 'коммунал', 'мосэнерго', 'электроэнерг', 'газ ', 'водоканал', 'аренда', 'rent', 'управляющая', 'ук ', 'tsj', 'тсж', 'hoz', 'хозтовар', 'уборк'],
  entertainment: ['cinema', 'кино', 'синема', 'steam', 'playstation', 'nintendo', 'театр', 'theatre', 'концерт', 'concert', 'kassir', 'яндекс афиша', 'afisha', 'боулинг', 'bowling', 'квест', 'музей', 'museum', 'парк', 'park'],
  beauty: ['салон', 'salon', 'барбер', 'barber', 'парикмах', 'маникюр', 'nail', 'золотое яблоко', 'goldapple', 'летуаль', "l'etoile", 'рив гош', 'beauty', 'spa', 'косметик'],
  education: ['курс', 'course', 'skillbox', 'geekbrains', 'нетология', 'netology', 'udemy', 'coursera', 'школ', 'school', 'универ', 'university', 'книг', 'book', 'литрес', 'litres', 'обучени', 'stepik', 'яндекс практикум', 'practicum'],
  sport: ['фитнес', 'fitness', 'gym', 'спортзал', 'world class', 'x-fit', 'бассейн', 'pool', 'спорт'],
  transfers: ['перевод', 'transfer', 'сбп', 'sbp', 'card2card', 'p2p'],
  salary: ['зарплат', 'заработн', 'salary', 'аванс', 'maaş', 'payroll'],
  cashback: ['кэшбэк', 'кешбэк', 'cashback', 'бонус', 'проценты', 'interest', 'капитализац'],
};

/**
 * Подобрать категорию: сначала пользовательские правила, затем встроенные.
 * @param {{type:string, merchant?:string, raw?:string}} tx
 * @param {{pattern:string, categoryId:string}[]} userRules
 * @param {{id:string, kind:string}[]} categories
 */
export function guessCategory(tx, userRules = [], categories = []) {
  const hay = `${tx.merchant || ''} ${tx.raw || ''}`.toLowerCase();
  const merchant = (tx.merchant || '').toLowerCase();
  const kindOk = (id) => {
    const c = categories.find((x) => x.id === id);
    return c && c.kind === tx.type;
  };
  for (const r of userRules) {
    if (r.pattern && merchant && merchant.includes(r.pattern.toLowerCase()) && kindOk(r.categoryId)) return r.categoryId;
  }
  for (const [cat, words] of Object.entries(BUILTIN_RULES)) {
    if (!kindOk(cat)) continue;
    if (words.some((w) => hay.includes(w))) return cat;
  }
  if (tx.type === 'income') return kindOk('income_other') ? 'income_other' : null;
  return kindOk('other') ? 'other' : null;
}

// Ключ продавца для обучения правил: "YANDEX*GO 1234" -> "yandex*go"
export function merchantKey(merchant) {
  return (merchant || '')
    .toLowerCase()
    .replace(/\d{3,}/g, '')
    .replace(/[^a-zа-яё0-9*&' ]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 2)
    .join(' ');
}

// --- Свободная запись: «350 кофе», «такси 420», «+5000 зарплата», «12к аренда», «вчера 900 аптека» ------
const QUICK_INCOME = /(^|\s)\+\s?\d|(?<![а-яёa-z])(доход|зарплат|зп(?![а-яё])|аванс|преми[яюи]|кэшб|кешб|возврат|получил|пришл[ои]|подработк|дивиденд|salary|income|refund|cashback)/i;
const BANK_TEXT = /(баланс|остаток|доступно|покупка|списание|зачислен|перевод\s+от|перевел|balance|purchase|spent|\*\s?\d{4}|\|)/i;

export function parseQuick(text, opts = {}) {
  const base = opts.baseCurrency || 'RUB';
  const raw = String(text || '').trim();
  if (!raw || raw.startsWith('/')) return null;
  let s = raw;
  let daysAgo = 0;
  const day = s.match(/(?<![а-яё])(позавчера|вчера|сегодня)(?![а-яё])/i);
  if (day) {
    daysAgo = { позавчера: 2, вчера: 1 }[day[1].toLowerCase()] || 0;
    s = s.replace(day[0], ' ');
  }
  const NUM = `(?:\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+|\\d+)(?:[.,]\\d{1,2})?(?![\\d%])`;
  const re = new RegExp(`(?<![\\d.,a-zа-яё])(${CUR_RE_SRC})?\\s?(${NUM})\\s?((?:тыс(?:яч[аи]?)?\\.?|к|k|млн)(?![a-zа-яё]))?\\s?(${CUR_RE_SRC})?`, 'giu');
  const found = [...s.matchAll(re)]
    .map((m) => ({ m, value: parseNumber(m[2]) * (!m[3] ? 1 : /^млн/i.test(m[3]) ? 1e6 : 1e3), cur: m[1] || m[4], start: m.index, end: m.index + m[0].length }))
    .filter((x) => x.value > 0);
  if (!found.length) return null;
  const bare = s.trim();
  const off = s.length - s.trimStart().length;
  // сумма: с валютой → в начале → в конце → самая большая
  const a =
    found.find((x) => x.cur) ||
    found.find((x) => /^[+\-−\s]*$/.test(s.slice(off, x.start))) ||
    found.find((x) => x.end >= off + bare.length) ||
    found.sort((x, y) => y.value - x.value)[0];
  let what = (s.slice(0, a.start) + ' ' + s.slice(a.end))
    .replace(/(^|\s)[+\-−=]+(?=\s|$)/g, ' ')
    .replace(/(^|\s)(?:на|за|в|для)(?=\s)/i, ' ')
    .replace(/^\s*(?:доход|расход|потратил[аи]?|купил[аи]?|заплатил[аи]?)(?![а-яё])\s*(?:на|за)?/i, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s.,;:\-–—]+|[\s.,;:\-–—]+$/g, '')
    .slice(0, 48);
  if (what) what = what[0].toUpperCase() + what.slice(1);
  return {
    type: QUICK_INCOME.test(raw) ? 'income' : 'expense',
    amount: round2(a.value),
    currency: currencyCode(a.cur, base),
    merchant: what,
    card: null,
    cardName: '',
    balance: null,
    raw,
    source: 'quick',
    daysAgo,
  };
}

/** Любой текст: сначала похожее на банковское сообщение, затем свободная запись. */
export function parseAny(text, opts = {}) {
  const t = String(text || '').trim();
  if (BANK_TEXT.test(t)) return parseNotification(t, opts) || parseQuick(t, opts);
  return parseQuick(t, opts) || parseNotification(t, opts);
}
