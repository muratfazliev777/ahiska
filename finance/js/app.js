import { store, uid, nowISO, alive, upsert, softDelete, accountBalance, totals, debtLeft, toBase, rate, ASSET_TYPES, defaultData, kvSet } from './store.js';
import { parseNotification, guessCategory, merchantKey, CURRENCY_SYMBOL } from './parser.js';
import { donut, bars, line, ring } from './charts.js';
import { ym, addMonths, monthName, monthShort, monthStats, monthStatsUpTo, rangeStats, lastMonths, dailyCumulative, forecast, detectSubscriptions, buildInsights, buildReport, projectCapital, flowTx } from './insights.js';
import { getSyncConfig, setSyncConfig, syncNow, testConnection } from './sync.js';
import { parseCSV, csvToTransactions } from './csv.js';
import { demoData } from './demo.js';

let D = null;
const ui = { tab: 'home', month: ym(new Date()), txFilter: 'all', search: '', anPeriod: 'month', debtTab: 'owed_to_me', calc: null, catFilter: null };
const segPos = {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const base = () => D.settings.baseCurrency;
const CURRENCIES = ['RUB', 'USD', 'EUR', 'KZT', 'UZS', 'TRY', 'KGS', 'AZN', 'GEL', 'AMD', 'BYN', 'UAH', 'GBP', 'CNY'];

// ---------- формат ----------------------------------------------------------
export function fmt(v, cur = base(), { sign = false, dec } = {}) {
  const n = Number(v) || 0;
  const d = dec ?? (Math.abs(n) < 1000 && Math.round(Math.abs(n) * 100) % 100 !== 0 ? 2 : 0);
  const s = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Math.abs(n));
  const sym = CURRENCY_SYMBOL[cur] || cur;
  return `${n < 0 ? '−' : sign && n > 0 ? '+' : ''}${s} ${sym}`;
}
function fmtShort(v) {
  const n = Math.abs(v);
  if (n >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '') + 'м';
  if (n >= 1e3) return Math.round(v / 1e3) + 'к';
  return Math.round(v) + '';
}
const fmtB = (v) => fmt(v, base());
const pct = (v) => (v == null || !isFinite(v) ? '—' : `${Math.round(v * 100)}%`);
const dateRu = (iso, opts = { day: 'numeric', month: 'long' }) => new Date(iso).toLocaleDateString('ru-RU', opts);
const timeRu = (iso) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const toLocalInput = (iso) => {
  const d = new Date(iso || Date.now());
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
};
const todayStr = () => toLocalInput().slice(0, 10);
const byDateDesc = (a, b) => new Date(b.date) - new Date(a.date);
const cat = (id) => D.categories.find((c) => c.id === id) || { id, name: 'Без категории', icon: '•', color: '#a1a1aa', kind: 'expense' };
const acc = (id) => D.accounts.find((a) => a.id === id);
const hexA = (hex, a) => {
  const h = (hex || '#888888').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const ACC_TYPES = { card: ['💳', 'Карта'], cash: ['💵', 'Наличные'], savings: ['🏦', 'Накопительный'], credit: ['🔴', 'Кредитка'] };

// ---------- иконки ----------------------------------------------------------
const I = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1.2" fill="currentColor"/><circle cx="3.5" cy="12" r="1.2" fill="currentColor"/><circle cx="3.5" cy="18" r="1.2" fill="currentColor"/></svg>',
  chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-5 3 3 5-7"/></svg>',
  hand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 17l2 2a1.5 1.5 0 0 0 2.1-2.1"/><path d="m14 14 2.5 2.5a1.5 1.5 0 0 0 2.1-2.1L15 10.8l-1.6 1.6a2 2 0 0 1-2.8-2.8L13.5 6.7a3 3 0 0 1 4.2 0L21 10"/><path d="m3 13 5.5 5.5a1.5 1.5 0 0 0 2.1-2.1"/><path d="M3 6.5 7 3l3 3"/></svg>',
  gem: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6-4 12"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  search: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" style="opacity:.55"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
};
const TABS = [
  ['home', 'Главная', I.home],
  ['tx', 'Операции', I.list],
  ['analytics', 'Аналитика', I.chart],
  ['debts', 'Долги', I.hand],
  ['capital', 'Капитал', I.gem],
];

// ---------- автоимпорт уведомлений -----------------------------------------
function findAccount(data, p) {
  const accs = alive(data.accounts).filter((a) => !a.archived);
  if (p.card) {
    const a = accs.find((x) => x.last4 && x.last4 === p.card);
    if (a) return a;
  }
  if (p.cardName) {
    const n = p.cardName.toLowerCase();
    const a = accs.find((x) => n.includes(x.name.toLowerCase()) || (x.last4 && n.includes(x.last4)));
    if (a) return a;
  }
  return accs.find((a) => a.id === data.settings.defaultAccountId) || accs.find((a) => a.type === 'card') || accs[0];
}
export function txFromText(data, text, hint, date) {
  const p = parseNotification(text, { baseCurrency: data.settings.baseCurrency, hint });
  if (!p) return null;
  const a = findAccount(data, p);
  return {
    id: uid(),
    type: p.type,
    amount: p.amount,
    currency: p.currency || a?.currency || data.settings.baseCurrency,
    accountId: a?.id,
    categoryId: guessCategory(p, data.rules, data.categories),
    date: date || nowISO(),
    merchant: p.merchant,
    note: '',
    source: p.source,
    raw: p.raw.slice(0, 500),
    balanceAfter: p.balance,
    auto: true,
    updatedAt: nowISO(),
  };
}
function isDuplicate(data, tx) {
  const t0 = new Date(tx.date).getTime();
  return data.transactions.some((t) => !t.deleted && t.type === tx.type && Math.abs(t.amount - tx.amount) < 0.01 && Math.abs(new Date(t.date).getTime() - t0) < 20 * 6e4 && (t.auto || t.source !== 'manual'));
}
async function processInbox(data, items) {
  let added = 0;
  const closeList = [];
  data.inbox.failed ||= [];
  for (const it of items) {
    closeList.push(it.number);
    if (data.inbox.processed.includes(it.number)) continue;
    data.inbox.processed.push(it.number);
    const text = (it.body || '').trim() || it.title;
    const tx = txFromText(data, text, it.title, it.created_at);
    if (!tx) {
      data.inbox.failed.push({ id: uid(), text: text.slice(0, 500), date: it.created_at });
      continue;
    }
    if (isDuplicate(data, tx)) continue;
    data.transactions.push(tx);
    added++;
  }
  return { added, closeList };
}

// ---------- синхронизация ---------------------------------------------------
let syncTimer = null;
let syncing = false;
function setSyncState(s, title = '') {
  const dot = $('#syncdot');
  if (dot) {
    dot.className = 'sync-dot ' + s;
    dot.title = title;
  }
  ui.syncState = s;
}
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(doSync, 3500);
}
async function doSync(manual = false) {
  const cfg = await getSyncConfig();
  if (!cfg.enabled) {
    setSyncState('');
    if (manual) toast('Синхронизация выключена — включите в настройках');
    return;
  }
  if (syncing) return;
  syncing = true;
  setSyncState('busy');
  try {
    const before = JSON.stringify(D);
    const r = await syncNow(JSON.parse(before), processInbox);
    if (!r.skipped) {
      // учитываем изменения, сделанные пока шла синхронизация
      const { mergeData } = await import('./store.js');
      const merged = mergeData(store.data, r.merged);
      store.data = merged;
      await store.persist();
      D = store.data;
      render(true);
      if (r.added) toast(`⚡️ Добавлено из уведомлений: ${r.added}`);
      else if (manual) toast('✓ Синхронизировано');
    }
    setSyncState('ok', 'Синхронизировано ' + new Date().toLocaleTimeString('ru-RU'));
  } catch (e) {
    console.error(e);
    setSyncState('err', e.message);
    if (manual) toast('Ошибка: ' + e.message, 4000);
  } finally {
    syncing = false;
  }
}

// ---------- снимки капитала --------------------------------------------------
function snapshot() {
  const k = ym(new Date());
  const v = Math.round(totals(D).netWorth);
  if (D.snapshots[k] !== v) {
    D.snapshots[k] = v;
    store.persist();
  }
}

// ---------- рендер -------------------------------------------------------------
function render(keepScroll = true) {
  const main = $('main');
  const y = window.scrollY;
  const views = { home: vHome, tx: vTx, analytics: vAnalytics, debts: vDebts, capital: vCapital };
  main.innerHTML = `<div class="view stack" data-v="${ui.tab}">${views[ui.tab]()}</div>`;
  if (!keepScroll) window.scrollTo(0, 0);
  else window.scrollTo(0, y);
  $$('.view').forEach((v) => {
    if (keepScroll === true) v.style.animation = 'none';
  });
  layoutSegs();
  setSyncState(ui.syncState || '');
}

function layoutSegs(root = document) {
  $$('.seg', root).forEach((seg) => {
    const on = $('button.on', seg);
    const th = $('.thumb', seg);
    if (!on || !th) return;
    const id = seg.dataset.seg;
    const target = { x: on.offsetLeft - 4, w: on.offsetWidth };
    const prev = segPos[id];
    if (prev && (prev.x !== target.x || prev.w !== target.w)) {
      th.style.transition = 'none';
      th.style.width = prev.w + 'px';
      th.style.transform = `translateX(${prev.x}px)`;
      th.getBoundingClientRect();
      th.style.transition = '';
    }
    th.style.width = target.w + 'px';
    th.style.transform = `translateX(${target.x}px)`;
    segPos[id] = target;
  });
}
const seg = (id, items, cur, act) =>
  `<div class="seg" data-seg="${id}"><i class="thumb"></i>${items.map(([v, l]) => `<button type="button" class="${v === cur ? 'on' : ''}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}</div>`;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
}

// ===== Главная =================================================================
function vHome() {
  const T = totals(D);
  const now = ym(new Date());
  const s = monthStats(D, now);
  const fc = forecast(D, now);
  const prevSnap = D.snapshots[addMonths(now, -1)];
  const delta = prevSnap != null ? T.netWorth - prevSnap : null;
  const ins = buildInsights(D, fmtB).slice(0, 3);
  const recent = alive(D.transactions).sort(byDateDesc).slice(0, 6);
  const cum = dailyCumulative(D, now).slice(0, new Date().getDate());
  const cumPrev = dailyCumulative(D, addMonths(now, -1));
  const budget = D.settings.monthlyBudget;
  const ringPct = budget ? s.expense / budget : s.income ? Math.max(0, s.net / s.income) : 0;
  const ringColor = budget ? (ringPct > 1 ? 'var(--red)' : ringPct > 0.85 ? 'var(--amber)' : 'var(--accent2)') : 'var(--green)';
  const topCats = Object.entries(s.byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxCat = topCats[0]?.[1] || 1;
  const accs = alive(D.accounts).filter((a) => !a.archived);
  const failed = (D.inbox.failed || []).length;

  return `
  <div class="topbar">
    <div><div class="sub">${greeting()}${D.settings.name ? ', ' + esc(D.settings.name) : ''}</div><h1>${dateRu(new Date(), { day: 'numeric', month: 'long' })}</h1></div>
    <button class="icon-btn glass press" data-act="settings" aria-label="Настройки"><i id="syncdot" class="sync-dot"></i>${I.gear}</button>
  </div>

  <section class="glass hero press" data-act="tab" data-v="capital">
    <div class="hero-shine"></div>
    <div class="label">Чистый капитал</div>
    <div class="big num">${fmtB(T.netWorth)}</div>
    ${delta != null ? `<span class="delta ${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '▲' : '▼'} ${fmt(Math.abs(delta))} за месяц</span>` : '<span class="delta">счета + активы + долги</span>'}
    <div class="chips4">
      <div class="mini"><div class="t">На счетах</div><div class="v num">${fmtB(T.accounts)}</div></div>
      <div class="mini"><div class="t">Активы</div><div class="v num">${fmtB(T.assets - T.liabilities)}</div></div>
      <div class="mini"><div class="t">Мне должны</div><div class="v num green">${fmtB(T.owedToMe)}</div></div>
      <div class="mini"><div class="t">Я должен</div><div class="v num red">${fmtB(T.iOwe)}</div></div>
    </div>
  </section>

  ${failed ? `<section class="glass card tint-red press" data-act="failed"><div class="row-flex"><div style="font-size:22px">📨</div><div class="grow"><b>Не распознано уведомлений: ${failed}</b><div class="small muted">Нажмите, чтобы разобрать вручную</div></div><span class="faint">›</span></div></section>` : ''}

  <section class="glass card">
    <div class="card-title"><span>${monthName(now)}</span><button class="link" data-act="tab" data-v="analytics">Аналитика ›</button></div>
    <div class="row-flex" style="gap:16px">
      <div style="position:relative;width:74px;height:74px">${ring(ringPct, { size: 74, thickness: 9, color: ringColor })}<div style="position:absolute;inset:0;display:grid;place-items:center;font-weight:700;font-size:15px">${budget ? Math.round(ringPct * 100) + '%' : pct(s.savingsRate)}</div></div>
      <div class="kpis grow">
        <div class="kpi"><div class="t">Доходы</div><div class="v num green">${fmtShort(s.income)}</div></div>
        <div class="kpi"><div class="t">Расходы</div><div class="v num">${fmtShort(s.expense)}</div></div>
        <div class="kpi"><div class="t">Остаток</div><div class="v num ${s.net < 0 ? 'red' : ''}">${fmtShort(s.net)}</div></div>
      </div>
    </div>
    <div class="small muted" style="margin-top:10px">${budget ? `Бюджет ${fmtB(budget)} · ` : 'Норма сбережений · '}прогноз расходов: <b style="color:var(--text)">${fmtB(fc.projected)}</b> · ${fmtB(fc.perDay)}/день</div>
    ${cum.some((v) => v > 0) || cumPrev.some((v) => v > 0) ? `<div style="margin-top:12px">${line([{ points: cumPrev, color: 'var(--faint)', dashed: true }, { points: cum, color: '#8b9dff', area: true }], { height: 90 })}<div class="xs faint row-flex" style="gap:14px"><span>━ этот месяц</span><span>┅ прошлый</span></div></div>` : ''}
  </section>

  <div>
    <div class="card-title" style="margin:0 4px 8px"><span>Счета</span><button class="link" data-act="new-account">+ Счёт</button></div>
    <div class="hscroll">
      ${accs
        .map((a) => {
          const b = accountBalance(D, a.id);
          return `<button class="glass acc press" data-act="edit-account" data-id="${a.id}" style="--r:24px">
          <div class="row-flex between"><span class="ic" style="background:${hexA(a.color, 0.25)}">${ACC_TYPES[a.type]?.[0] || '💳'}</span>${a.last4 ? `<span class="xs faint">•${esc(a.last4)}</span>` : ''}</div>
          <div><div class="n ellipsis">${esc(a.name)}</div><div class="b num ${b < 0 ? 'red' : ''}">${fmt(b, a.currency)}</div></div></button>`;
        })
        .join('')}
      <button class="glass acc add press" data-act="new-account"><span style="font-size:22px">＋</span>Добавить</button>
    </div>
  </div>

  ${topCats.length ? `<section class="glass card"><div class="card-title"><span>Куда уходят деньги</span><button class="link" data-act="tab" data-v="analytics">Все ›</button></div>
    ${topCats
      .map(([id, v]) => {
        const c = cat(id);
        const lim = c.budget || 0;
        const w = lim ? Math.min(1, v / lim) : v / maxCat;
        return `<div class="catbar"><div class="top"><span>${c.icon} ${esc(c.name)}</span><span class="num"><b>${fmtB(v)}</b>${lim ? ` <span class="faint">/ ${fmtShort(lim)}</span>` : ''}</span></div><div class="progress thin"><i style="width:${w * 100}%;background:${lim && v > lim ? 'var(--red)' : c.color};box-shadow:0 0 10px ${hexA(c.color, 0.6)}"></i></div></div>`;
      })
      .join('')}</section>` : ''}

  <section class="glass card">
    <div class="card-title"><span>Советы</span><button class="link" data-act="tab" data-v="analytics">Ещё ›</button></div>
    ${ins.map(insHTML).join('')}
  </section>

  <section class="glass card">
    <div class="card-title"><span>Последние операции</span><button class="link" data-act="tab" data-v="tx">Все ›</button></div>
    <div class="list">${recent.length ? recent.map(txRow).join('') : emptyHTML('🧾', 'Пока нет операций', 'Нажмите «＋» или настройте автоимпорт из SMS')}</div>
  </section>`;
}

const insHTML = (x) => `<div class="ins ${x.level}"><div class="i">${x.icon}</div><div class="grow"><div class="h">${esc(x.title)}</div><div class="p">${esc(x.text)}</div></div></div>`;
const emptyHTML = (e, t, s = '') => `<div class="empty"><div class="e">${e}</div><div><b>${t}</b></div><div class="small">${s}</div></div>`;

function txRow(t) {
  let icon, color, title, sub, cls = '', sign = '−';
  const a = acc(t.accountId);
  if (t.type === 'transfer') {
    icon = '⇄';
    color = '#94a3b8';
    title = 'Перевод между счетами';
    sub = `${esc(a?.name || '?')} → ${esc(acc(t.toAccountId)?.name || '?')}`;
    cls = 'tr';
    sign = '';
  } else if (t.type === 'debt') {
    icon = '🤝';
    color = '#fbbf24';
    title = esc(t.merchant || 'Долг');
    sub = (t.direction === 'in' ? 'Долг · получено' : 'Долг · выдано') + (a ? ' · ' + esc(a.name) : '');
    cls = t.direction === 'in' ? 'inc' : '';
    sign = t.direction === 'in' ? '+' : '−';
  } else {
    const c = cat(t.categoryId);
    icon = c.icon;
    color = c.color;
    title = esc(t.merchant || c.name);
    sub = esc(c.name) + (a ? ' · ' + esc(a.name) : '') + ' · ' + timeRu(t.date);
    if (t.type === 'income') {
      cls = 'inc';
      sign = '+';
    }
  }
  const src = { sms: '✉️', wallet: '', quick: '⚡️', import: '⬇︎' }[t.source];
  return `<div class="tx press" data-act="edit-tx" data-id="${t.id}">
    <div class="bubble" style="background:${hexA(color, 0.22)}">${icon}${src ? `<span class="src">${src}</span>` : ''}</div>
    <div class="grow"><div class="ttl ellipsis">${title}</div><div class="sub ellipsis">${sub}${t.excluded ? ' · не в аналитике' : ''}</div></div>
    <div class="amt num ${cls}">${sign}${fmt(t.amount, t.currency)}</div></div>`;
}

// ===== Операции ===============================================================
function filteredTx() {
  const q = ui.search.trim().toLowerCase();
  return alive(D.transactions)
    .filter((t) => ym(t.date) === ui.month)
    .filter((t) => (ui.txFilter === 'all' ? true : ui.txFilter === 'auto' ? t.auto : t.type === ui.txFilter))
    .filter((t) => (ui.catFilter ? t.categoryId === ui.catFilter : true))
    .filter((t) => !q || `${t.merchant} ${t.note} ${cat(t.categoryId).name} ${t.amount}`.toLowerCase().includes(q))
    .sort(byDateDesc);
}
function txListHTML() {
  const list = filteredTx();
  if (!list.length) return emptyHTML('🔍', 'Ничего не найдено', 'Попробуйте другой месяц или фильтр');
  const groups = {};
  for (const t of list) (groups[t.date.slice(0, 10)] ||= []).push(t);
  return Object.entries(groups)
    .map(([day, arr]) => {
      const exp = arr.filter((t) => t.type === 'expense' && !t.excluded).reduce((s, t) => s + toBase(D, t.amount, t.currency), 0);
      const d = new Date(arr[0].date);
      const isToday = d.toDateString() === new Date().toDateString();
      const isYest = d.toDateString() === new Date(Date.now() - 864e5).toDateString();
      return `<div class="day-h"><span>${isToday ? 'Сегодня' : isYest ? 'Вчера' : dateRu(d, { weekday: 'short', day: 'numeric', month: 'long' })}</span><span class="num">${exp ? '−' + fmtB(exp) : ''}</span></div>
      <section class="glass card" style="padding:8px 12px"><div class="list">${arr.map(txRow).join('')}</div></section>`;
    })
    .join('');
}
function vTx() {
  const s = monthStats(D, ui.month);
  const cf = ui.catFilter ? cat(ui.catFilter) : null;
  return `
  <div class="topbar"><div><h1>Операции</h1><div class="sub">${s.count} операций</div></div>
  <button class="icon-btn glass press" data-act="paste" aria-label="Из уведомления">📨</button></div>
  <div class="glass search"><span>${I.search}</span><input id="search" placeholder="Поиск по магазину, заметке, сумме" value="${esc(ui.search)}" autocomplete="off"></div>
  <div class="chips">${[
    ['all', 'Все'],
    ['expense', 'Расходы'],
    ['income', 'Доходы'],
    ['transfer', 'Переводы'],
    ['debt', 'Долги'],
    ['auto', '⚡️ Авто'],
  ]
    .map(([v, l]) => `<button class="chip ${ui.txFilter === v ? 'on' : ''}" data-act="txfilter" data-v="${v}">${l}</button>`)
    .join('')}</div>
  ${cf ? `<button class="chip on" data-act="clear-cat">${cf.icon} ${esc(cf.name)} ✕</button>` : ''}
  ${monthNav()}
  <div class="grid2">
    <div class="glass kpi-tile"><div class="t">Доходы</div><div class="v num green">${fmtB(s.income)}</div></div>
    <div class="glass kpi-tile"><div class="t">Расходы</div><div class="v num">${fmtB(s.expense)}</div></div>
  </div>
  <div id="txlist">${txListHTML()}</div>`;
}
const monthNav = () => `<div class="glass monthnav"><button class="press" data-act="month" data-v="-1">‹</button><span class="m">${monthName(ui.month)}</span><button class="press" data-act="month" data-v="1" ${ui.month >= ym(new Date()) ? 'style="opacity:.3" disabled' : ''}>›</button></div>`;

// ===== Аналитика =============================================================
function vAnalytics() {
  const keys = ui.anPeriod === 'month' ? [ui.month] : ui.anPeriod === '3m' ? lastMonths(3, ui.month) : lastMonths(12, ui.month);
  const st = rangeStats(D, keys);
  const prevKeys = keys.map((k) => addMonths(k, -keys.length));
  const isCurMonth = ui.anPeriod === 'month' && ui.month === ym(new Date());
  // текущий месяц не закончен — сравниваем с теми же днями прошлого месяца
  const prev = isCurMonth ? monthStatsUpTo(D, prevKeys[0], new Date().getDate()) : rangeStats(D, prevKeys);
  const days = ui.anPeriod === 'month' ? forecast(D, ui.month).passed : keys.length * 30.4;
  const catEntries = Object.entries(st.byCat).sort((a, b) => b[1] - a[1]);
  const segs = catEntries.map(([id, v]) => ({ value: v, color: cat(id).color, label: cat(id).name }));
  const barKeys = lastMonths(ui.anPeriod === 'year' ? 12 : 6, ui.month);
  const barData = barKeys.map((k) => {
    const m = monthStats(D, k);
    return { label: monthShort(k), values: [{ v: m.income, color: '#4ade80', title: `${monthShort(k)} доход ${fmtB(m.income)}` }, { v: m.expense, color: '#8b9dff', title: `${monthShort(k)} расход ${fmtB(m.expense)}` }] };
  });
  const merchants = Object.entries(st.byMerchant).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const subs = detectSubscriptions(D);
  const ins = buildInsights(D, fmtB);
  const chg = (a, b, invert) => {
    if (!b) return '';
    const d = (a - b) / b;
    const good = invert ? d < 0 : d > 0;
    return `<div class="s ${good ? 'green' : 'red'}">${d > 0 ? '▲' : '▼'} ${Math.abs(Math.round(d * 100))}% ${isCurMonth ? 'к той же дате' : 'к пред.'}</div>`;
  };
  const T = totals(D);
  const avgSave = Math.max(0, st.net / keys.length);
  ui.calc ||= { monthly: Math.round(avgSave / 100) * 100 || 10000, pct: D.settings.investReturn || 10, years: 10 };
  const pc = projectCapital({ start: Math.max(0, T.liquid), monthly: ui.calc.monthly, annualPct: ui.calc.pct, years: ui.calc.years });
  const projPts = Array.from({ length: ui.calc.years + 1 }, (_, y) => projectCapital({ start: Math.max(0, T.liquid), monthly: ui.calc.monthly, annualPct: ui.calc.pct, years: y }).total);
  const invPts = Array.from({ length: ui.calc.years + 1 }, (_, y) => Math.max(0, T.liquid) + ui.calc.monthly * 12 * y);
  // 50/30/20
  const g = { need: 0, want: 0, save: 0 };
  for (const [id, v] of catEntries) g[cat(id).group || 'want'] += v;
  const saveAll = Math.max(0, st.income - st.expense) + g.save;

  return `
  <div class="topbar"><div><h1>Аналитика</h1><div class="sub">${ui.anPeriod === 'month' ? monthName(ui.month) : `${monthName(keys[0])} — ${monthName(keys[keys.length - 1])}`}</div></div>
  <button class="icon-btn glass press" data-act="report" aria-label="Отчёт для Claude">✨</button></div>
  ${seg('an', [['month', 'Месяц'], ['3m', '3 месяца'], ['year', 'Год']], ui.anPeriod, 'anperiod')}
  ${monthNav()}
  <div class="grid2">
    <div class="glass kpi-tile"><div class="t">Доходы</div><div class="v num green">${fmtB(st.income)}</div>${chg(st.income, prev.income)}</div>
    <div class="glass kpi-tile"><div class="t">Расходы</div><div class="v num">${fmtB(st.expense)}</div>${chg(st.expense, prev.expense, true)}</div>
    <div class="glass kpi-tile"><div class="t">Сбережения</div><div class="v num ${st.net < 0 ? 'red' : ''}">${pct(st.savingsRate)}</div><div class="s muted">${fmtB(st.net)}</div></div>
    <div class="glass kpi-tile"><div class="t">Средний расход в день</div><div class="v num">${fmtB(days ? st.expense / days : 0)}</div><div class="s muted">${st.count} операций</div></div>
  </div>

  <section class="glass card">
    <div class="card-title"><span>Расходы по категориям</span></div>
    ${segs.length ? donut(segs, { size: 210, thickness: 24, center: `<div><div class="xs muted">Всего</div><div style="font-size:22px;font-weight:750" class="num">${fmtB(st.expense)}</div></div>` }) : emptyHTML('🍩', 'Нет расходов за период')}
    <div class="legend" style="margin-top:14px">${catEntries
      .map(([id, v]) => {
        const c = cat(id);
        const p = prev.byCat[id];
        return `<div class="li press" data-act="cat-tx" data-id="${id}"><span class="sw" style="background:${c.color};box-shadow:0 0 8px ${c.color}"></span><span class="grow ellipsis">${c.icon} ${esc(c.name)}</span>${p ? `<span class="xs ${v > p ? 'red' : 'green'}">${v > p ? '▲' : '▼'}${Math.abs(Math.round(((v - p) / p) * 100))}%</span>` : ''}<span class="small muted" style="width:38px;text-align:right">${Math.round((v / st.expense) * 100)}%</span><b class="num" style="min-width:86px;text-align:right">${fmtB(v)}</b></div>`;
      })
      .join('')}</div>
  </section>

  <section class="glass card"><div class="card-title"><span>Доходы и расходы</span><span class="xs muted"><span class="green">●</span> доход <span style="color:#8b9dff">●</span> расход</span></div>${bars(barData, { height: 170, fmt: fmtB })}</section>

  ${ui.anPeriod === 'month' ? `<section class="glass card"><div class="card-title"><span>Темп трат</span><span class="xs muted">накопительно по дням</span></div>${line([{ points: dailyCumulative(D, addMonths(ui.month, -1)), color: 'var(--faint)', dashed: true }, { points: ui.month === ym(new Date()) ? dailyCumulative(D, ui.month).slice(0, new Date().getDate()) : dailyCumulative(D, ui.month), color: '#5eead4', area: true }], { height: 140, labels: Array.from({ length: 31 }, (_, i) => i + 1) })}</section>` : ''}

  <section class="glass card"><div class="card-title"><span>Правило 50 / 30 / 20</span></div>
    ${st.income > 0 ? [['Необходимое', g.need, 0.5, '#60a5fa'], ['Желания', g.want, 0.3, '#f472b6'], ['Сбережения и долги', saveAll, 0.2, '#4ade80']]
      .map(([n, v, target, color]) => `<div class="catbar"><div class="top"><span>${n}</span><span class="num"><b>${pct(v / st.income)}</b> <span class="faint">цель ${target * 100}%</span></span></div><div class="progress thin"><i style="width:${Math.min(100, (v / st.income) * 100)}%;background:${color}"></i></div></div>`)
      .join('') : '<div class="small muted">Добавьте доходы за период, чтобы увидеть распределение.</div>'}
    <div class="xs faint" style="margin-top:10px">Группы категорий меняются в Настройки → Категории</div>
  </section>

  ${merchants.length ? `<section class="glass card"><div class="card-title"><span>Где тратите больше всего</span></div><div class="legend">${merchants.map(([m, v], i) => `<div class="li"><span class="faint num" style="width:18px">${i + 1}</span><span class="grow ellipsis">${esc(m)}</span><b class="num">${fmtB(v)}</b></div>`).join('')}</div></section>` : ''}

  ${subs.length ? `<section class="glass card"><div class="card-title"><span>Регулярные платежи</span><span class="small muted num">${fmtB(subs.reduce((s, x) => s + x.yearly, 0))}/год</span></div><div class="legend">${subs.map((s) => `<div class="li"><span>🔁</span><span class="grow ellipsis">${esc(s.merchant)}<div class="xs faint">последний: ${dateRu(s.last)}</div></span><b class="num">${fmtB(s.monthly)}</b></div>`).join('')}</div></section>` : ''}

  <section class="glass card"><div class="card-title"><span>Рекомендации</span><span class="xs muted">${ins.length}</span></div>${ins.map(insHTML).join('')}</section>

  <section class="glass card tint-accent">
    <div class="card-title"><span>🏔️ Калькулятор капитала</span></div>
    <div class="small muted">Старт — ваши ликвидные деньги (${fmtB(Math.max(0, T.liquid))}). Сколько будет, если регулярно инвестировать:</div>
    <div class="grid2" style="grid-template-columns:1.3fr 1fr 1fr;gap:8px">
      <label class="field"><span>В месяц</span><input class="input num" data-calc="monthly" inputmode="numeric" value="${ui.calc.monthly}"></label>
      <label class="field"><span>% годовых</span><input class="input num" data-calc="pct" inputmode="decimal" value="${ui.calc.pct}"></label>
      <label class="field"><span>Лет</span><input class="input num" data-calc="years" inputmode="numeric" value="${ui.calc.years}"></label>
    </div>
    <div style="margin-top:14px" class="row-flex between"><div><div class="xs muted">Итог</div><div style="font-size:28px;font-weight:760" class="num">${fmtB(pc.total)}</div></div><div style="text-align:right"><div class="xs muted">Доход от %</div><div class="green num" style="font-weight:700">+${fmtB(pc.total - pc.invested)}</div></div></div>
    <div style="margin-top:8px">${line([{ points: invPts, color: 'var(--faint)', dashed: true }, { points: projPts, color: '#4ade80', area: true }], { height: 110, labels: projPts.map((_, i) => (i ? i + 'г' : 'сейчас')) })}</div>
  </section>

  <button class="btn primary block press" data-act="report">✨ Отчёт для анализа в Claude</button>`;
}

// ===== Долги ====================================================================
const AV_COLORS = ['#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6', '#ef4444', '#10b981', '#3b82f6'];
const avColor = (name) => AV_COLORS[[...(name || '?')].reduce((s, c) => s + c.charCodeAt(0), 0) % AV_COLORS.length];
function vDebts() {
  const T = totals(D);
  const all = alive(D.debts).filter((d) => d.direction === ui.debtTab);
  const open = all.filter((d) => !d.closed).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1);
  const closed = all.filter((d) => d.closed);
  const today = todayStr();
  const card = (d) => {
    const left = debtLeft(d);
    const paid = (Number(d.amount) || 0) - left;
    const overdue = !d.closed && d.due && d.due < today;
    const soon = !d.closed && d.due && !overdue && (new Date(d.due) - new Date()) / 864e5 < 7;
    return `<section class="glass debt press" data-act="edit-debt" data-id="${d.id}">
      <div class="row-flex"><div class="avatar" style="background:linear-gradient(150deg,${avColor(d.person)},${hexA(avColor(d.person), 0.6)})">${esc((d.person || '?').trim()[0]?.toUpperCase())}</div>
      <div class="grow"><div style="font-weight:650" class="ellipsis">${esc(d.person)}</div><div class="small muted ellipsis">${esc(d.note || (d.direction === 'owed_to_me' ? 'Должен мне' : 'Я должен'))}</div></div>
      <div style="text-align:right"><div class="num" style="font-weight:750;font-size:18px">${fmt(left, d.currency)}</div>${paid > 0 ? `<div class="xs muted">из ${fmt(d.amount, d.currency)}</div>` : ''}</div></div>
      ${paid > 0 ? `<div class="progress thin" style="margin-top:12px"><i style="width:${(paid / d.amount) * 100}%"></i></div>` : ''}
      <div class="row-flex between" style="margin-top:12px">
        <div class="row-flex" style="gap:6px">${d.closed ? '<span class="tag green">✓ Закрыт</span>' : ''}${overdue ? `<span class="tag red">Просрочен с ${dateRu(d.due)}</span>` : d.due && !d.closed ? `<span class="tag ${soon ? 'red' : ''}">до ${dateRu(d.due)}</span>` : ''}<span class="tag">с ${dateRu(d.date)}</span></div>
        ${d.closed ? '' : `<button class="btn sm press" data-act="debt-pay" data-id="${d.id}">${d.direction === 'owed_to_me' ? '+ Вернули' : '− Отдал'}</button>`}
      </div></section>`;
  };
  return `
  <div class="topbar"><div><h1>Долги</h1><div class="sub">Баланс: <b class="${T.owedToMe - T.iOwe >= 0 ? 'green' : 'red'}">${fmtB(T.owedToMe - T.iOwe)}</b></div></div>
  <button class="icon-btn glass press" data-act="new-debt" aria-label="Новый долг">${I.plus}</button></div>
  ${seg('debt', [['owed_to_me', `Мне должны · ${fmtShort(T.owedToMe)}`], ['i_owe', `Я должен · ${fmtShort(T.iOwe)}`]], ui.debtTab, 'debttab')}
  <section class="glass card ${ui.debtTab === 'owed_to_me' ? 'tint-green' : 'tint-red'}">
    <div class="label small muted">${ui.debtTab === 'owed_to_me' ? 'Вам должны вернуть' : 'Вы должны отдать'}</div>
    <div style="font-size:34px;font-weight:760;letter-spacing:-.04em" class="num">${fmtB(ui.debtTab === 'owed_to_me' ? T.owedToMe : T.iOwe)}</div>
    <div class="small muted">${open.length} открытых · ${open.filter((d) => d.due && d.due < today).length} просрочено</div>
  </section>
  ${open.length ? open.map(card).join('') : emptyHTML(ui.debtTab === 'owed_to_me' ? '🤝' : '🕊️', ui.debtTab === 'owed_to_me' ? 'Никто не должен' : 'Вы никому не должны', 'Нажмите ＋, чтобы записать долг')}
  <button class="btn block press" data-act="new-debt">＋ Записать долг</button>
  ${closed.length ? `<div class="section-h">Закрытые (${closed.length})</div>${closed.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 20).map(card).join('')}` : ''}`;
}

// ===== Капитал ===================================================================
function vCapital() {
  const T = totals(D);
  const assets = alive(D.assets);
  const pos = assets.filter((a) => !ASSET_TYPES[a.type]?.liability);
  const neg = assets.filter((a) => ASSET_TYPES[a.type]?.liability);
  const comp = {};
  comp['Счета'] = { v: T.accounts, c: '#8b9dff' };
  const palette = ['#5eead4', '#f472b6', '#fbbf24', '#fb923c', '#a78bfa', '#34d399', '#e879f9', '#38bdf8', '#f87171'];
  let pi = 0;
  for (const a of pos) {
    const n = ASSET_TYPES[a.type]?.name || 'Другое';
    comp[n] ||= { v: 0, c: palette[pi++ % palette.length] };
    comp[n].v += toBase(D, a.value, a.currency);
  }
  if (T.owedToMe) comp['Мне должны'] = { v: T.owedToMe, c: '#4ade80' };
  const segs = Object.entries(comp).filter(([, x]) => x.v > 0).map(([k, x]) => ({ label: k, value: x.v, color: x.c }));
  const gross = segs.reduce((s, x) => s + x.value, 0);
  const snaps = Object.entries(D.snapshots).sort(([a], [b]) => a.localeCompare(b)).slice(-12);
  const goals = alive(D.goals);
  const accs = alive(D.accounts);

  const assetRow = (a) => {
    const t = ASSET_TYPES[a.type] || ASSET_TYPES.other;
    const h = a.history || [];
    const prev = h.length > 1 ? h[h.length - 2].value : null;
    const ch = prev ? (a.value - prev) / prev : null;
    return `<div class="tx press" data-act="edit-asset" data-id="${a.id}"><div class="bubble" style="background:${t.liability ? 'rgba(251,113,133,.2)' : 'rgba(139,157,255,.2)'}">${t.icon}</div>
      <div class="grow"><div class="ttl ellipsis">${esc(a.name)}</div><div class="sub ellipsis">${t.name}${a.rate ? ` · ${a.rate}%` : ''}${a.payment ? ` · платёж ${fmt(a.payment, a.currency)}` : ''}</div></div>
      <div style="text-align:right"><div class="amt num ${t.liability ? 'red' : ''}">${t.liability ? '−' : ''}${fmt(a.value, a.currency)}</div>${ch != null ? `<div class="xs ${ch >= 0 ? 'green' : 'red'}">${ch >= 0 ? '▲' : '▼'}${Math.abs(Math.round(ch * 1000) / 10)}%</div>` : ''}</div></div>`;
  };

  return `
  <div class="topbar"><div><h1>Капитал</h1><div class="sub">Всё, чем вы владеете</div></div>
  <button class="icon-btn glass press" data-act="new-asset" aria-label="Новый актив">${I.plus}</button></div>
  <section class="glass hero">
    <div class="hero-shine"></div>
    <div class="label">Чистый капитал</div>
    <div class="big num">${fmtB(T.netWorth)}</div>
    <div class="small muted">Активы ${fmtB(gross)} − обязательства ${fmtB(T.liabilities + T.iOwe)}</div>
    ${snaps.length > 1 ? `<div style="margin-top:12px">${line([{ points: snaps.map(([, v]) => v), color: '#8b9dff', area: true }], { height: 90, labels: snaps.map(([k]) => monthShort(k)), min: Math.min(...snaps.map(([, v]) => v)) * 0.98 })}</div>` : ''}
  </section>

  ${segs.length ? `<section class="glass card"><div class="card-title"><span>Структура</span><span class="small muted">ликвидно ${pct(T.liquid / (gross || 1))}</span></div>
    <div class="row-flex" style="gap:16px">${donut(segs, { size: 130, thickness: 16, center: `<div class="xs muted">${segs.length}<br>классов</div>` })}
    <div class="legend grow">${segs.map((s) => `<div class="li"><span class="sw" style="background:${s.color}"></span><span class="grow small ellipsis">${s.label}</span><span class="small num"><b>${pct(s.value / gross)}</b></span></div>`).join('')}</div></div></section>` : ''}

  <section class="glass card"><div class="card-title"><span>Счета и карты</span><button class="link" data-act="new-account">+ Добавить</button></div>
    <div class="list">${accs.map((a) => `<div class="tx press" data-act="edit-account" data-id="${a.id}"><div class="bubble" style="background:${hexA(a.color, 0.25)}">${ACC_TYPES[a.type]?.[0] || '💳'}</div><div class="grow"><div class="ttl">${esc(a.name)}${a.archived ? ' <span class="tag">архив</span>' : ''}</div><div class="sub">${ACC_TYPES[a.type]?.[1] || ''}${a.last4 ? ' · •' + esc(a.last4) : ''}${D.settings.defaultAccountId === a.id ? ' · для автоимпорта' : ''}</div></div><div class="amt num">${fmt(accountBalance(D, a.id), a.currency)}</div></div>`).join('')}</div>
    <button class="btn sm block" style="margin-top:8px" data-act="new-transfer">⇄ Перевод между счетами</button>
  </section>

  <section class="glass card"><div class="card-title"><span>Активы</span><button class="link" data-act="new-asset">+ Добавить</button></div>
    <div class="list">${pos.length ? pos.map(assetRow).join('') : emptyHTML('💎', 'Нет активов', 'Вклады, акции, крипта, недвижимость, авто…')}</div></section>

  <section class="glass card"><div class="card-title"><span>Кредиты и обязательства</span><button class="link" data-act="new-asset" data-v="loan">+ Добавить</button></div>
    <div class="list">${neg.length ? neg.map(assetRow).join('') : emptyHTML('🕊️', 'Нет кредитов', 'Отлично!')}</div></section>

  <section class="glass card"><div class="card-title"><span>Цели</span><button class="link" data-act="new-goal">+ Цель</button></div>
    ${goals.length ? goals.map((g) => {
      const p = g.target ? g.saved / g.target : 0;
      const monthsLeft = g.due ? Math.max(1, Math.round((new Date(g.due) - new Date()) / (30.4 * 864e5))) : null;
      return `<div class="press" data-act="edit-goal" data-id="${g.id}" style="padding:8px 0"><div class="row-flex"><div class="bubble" style="background:rgba(94,234,212,.18)">${esc(g.icon || '🎯')}</div><div class="grow"><div class="ttl">${esc(g.name)}</div><div class="sub">${fmtB(g.saved)} из ${fmtB(g.target)}${monthsLeft && g.target > g.saved ? ` · по ${fmtB((g.target - g.saved) / monthsLeft)}/мес` : ''}</div></div><b>${pct(p)}</b></div><div class="progress thin" style="margin-top:8px"><i style="width:${Math.min(100, p * 100)}%"></i></div></div>`;
    }).join('') : emptyHTML('🎯', 'Поставьте финансовую цель', 'Подушка, отпуск, машина, квартира…')}
  </section>`;
}

// ===== Шторки ======================================================================
function openSheet(html, { full = false, onMount } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet-dim"></div><div class="sheet ${full ? 'full' : ''}"><div class="grab"></div>${html}</div>`;
  document.body.appendChild(wrap);
  document.body.style.overflow = 'hidden';
  const sheet = $('.sheet', wrap);
  const close = () => {
    if (wrap.classList.contains('closing')) return;
    wrap.classList.add('closing');
    sheet.classList.add('closing');
    setTimeout(() => {
      wrap.remove();
      if (!$('.sheet-wrap')) document.body.style.overflow = '';
    }, 300);
  };
  $('.sheet-dim', wrap).onclick = close;
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
  });
  // свайп вниз для закрытия
  let y0 = null, dy = 0;
  sheet.addEventListener('touchstart', (e) => {
    if (sheet.scrollTop > 0 || e.target.closest('input,textarea,select,.hscroll,.chips')) return;
    y0 = e.touches[0].clientY;
    dy = 0;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
    sheet.style.transition = 'none';
  }, { passive: true });
  sheet.addEventListener('touchend', () => {
    if (y0 == null) return;
    sheet.style.transition = 'transform .35s var(--spring)';
    if (dy > 110) close();
    else sheet.style.transform = '';
    y0 = null;
  });
  onMount?.(sheet, close);
  layoutSegs(sheet);
  return { el: sheet, close };
}
const sheetHead = (title) => `<div class="sheet-h"><h2>${title}</h2><button class="x" data-close type="button">✕</button></div>`;
const curOptions = (sel) => CURRENCIES.map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${CURRENCY_SYMBOL[c] || ''} ${c}</option>`).join('');
const accOptions = (sel, { all = false } = {}) => alive(D.accounts).filter((a) => all || !a.archived || a.id === sel).map((a) => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${esc(a.name)}</option>`).join('');
const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return isFinite(n) ? n : 0;
};

function toast(msg, ms = 2400) {
  const t = document.createElement('div');
  t.className = 'toast glass';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 400);
  }, ms);
}

// ----- операция ------------------------------------------------------------------
function txForm(t = null, preset = {}) {
  const isNew = !t;
  const st = { ...(t || { type: 'expense', amount: '', currency: base(), accountId: D.settings.defaultAccountId || alive(D.accounts)[0]?.id, toAccountId: alive(D.accounts)[1]?.id, categoryId: null, date: nowISO(), merchant: '', note: '', source: 'manual' }), ...preset };
  let catTouched = !isNew;
  const catsHTML = () => {
    const list = alive(D.categories).filter((c) => c.kind === st.type);
    return list.map((c) => `<button type="button" class="cat ${st.categoryId === c.id ? 'on' : ''}" data-cat="${c.id}" style="--c:${c.color}"><span class="e" style="background:${hexA(c.color, 0.2)}">${c.icon}</span>${esc(c.name)}</button>`).join('');
  };
  const html = `${sheetHead(isNew ? 'Новая операция' : 'Операция')}
  <form id="txf">
    ${seg('txtype', [['expense', 'Расход'], ['income', 'Доход'], ['transfer', 'Перевод']], st.type, 'x')}
    <div class="amount-in"><input name="amount" inputmode="decimal" placeholder="0" value="${st.amount || ''}" autocomplete="off" required><select class="input" name="currency">${curOptions(st.currency)}</select></div>
    <div class="catgrid" id="cg">${catsHTML()}</div>
    <div class="grid2" style="gap:10px">
      <label class="field"><span id="accl">${st.type === 'income' ? 'На счёт' : 'Со счёта'}</span><select class="input" name="accountId">${accOptions(st.accountId)}</select></label>
      <label class="field" id="toacc" ${st.type === 'transfer' ? '' : 'style="display:none"'}><span>На счёт</span><select class="input" name="toAccountId">${accOptions(st.toAccountId)}</select></label>
      <label class="field" id="dtf" ${st.type === 'transfer' ? 'style="display:none"' : ''}><span>Дата</span><input class="input" type="datetime-local" name="date" value="${toLocalInput(st.date)}"></label>
    </div>
    <label class="field" id="merf" ${st.type === 'transfer' ? 'style="display:none"' : ''}><span>${st.type === 'income' ? 'От кого / источник' : 'Где / магазин'}</span><input class="input" name="merchant" value="${esc(st.merchant)}" placeholder="Например: Пятёрочка" autocomplete="off"></label>
    <label class="field"><span>Заметка</span><input class="input" name="note" value="${esc(st.note)}" placeholder="необязательно" autocomplete="off"></label>
    <label class="switch"><span>Не учитывать в аналитике</span><input type="checkbox" name="excluded" ${st.excluded ? 'checked' : ''}></label>
    ${st.raw ? `<div class="xs faint" style="margin:4px 4px 10px">Источник: ${esc(st.raw)}</div>` : ''}
    <button class="btn primary block" style="margin-top:6px">${isNew ? 'Добавить' : 'Сохранить'}</button>
    ${isNew ? '<button type="button" class="btn block" style="margin-top:10px" data-act="paste">📨 Распознать из текста SMS</button>' : '<button type="button" class="btn danger block" style="margin-top:10px" id="del">Удалить</button>'}
  </form>`;
  openSheet(html, {
    onMount(el, close) {
      const f = $('#txf', el);
      if (isNew) setTimeout(() => f.amount.focus(), 350);
      const setType = (type) => {
        st.type = type;
        if (!catTouched || cat(st.categoryId).kind !== type) st.categoryId = null;
        $$('.seg button', el).forEach((b) => b.classList.toggle('on', b.dataset.v === type));
        layoutSegs(el);
        $('#cg', el).innerHTML = type === 'transfer' ? '' : catsHTML();
        $('#toacc', el).style.display = type === 'transfer' ? '' : 'none';
        $('#dtf', el).style.display = type === 'transfer' ? 'none' : '';
        $('#merf', el).style.display = type === 'transfer' ? 'none' : '';
        $('#accl', el).textContent = type === 'income' ? 'На счёт' : 'Со счёта';
        $('#merf span', el).textContent = type === 'income' ? 'От кого / источник' : 'Где / магазин';
      };
      $$('.seg button', el).forEach((b) => (b.onclick = () => setType(b.dataset.v)));
      $('#cg', el).onclick = (e) => {
        const b = e.target.closest('[data-cat]');
        if (!b) return;
        st.categoryId = b.dataset.cat;
        catTouched = true;
        $$('.cat', el).forEach((x) => x.classList.toggle('on', x === b));
      };
      f.merchant.oninput = () => {
        if (catTouched) return;
        const g = guessCategory({ type: st.type, merchant: f.merchant.value }, D.rules, D.categories);
        if (g && g !== 'other' && g !== 'income_other') {
          st.categoryId = g;
          $$('.cat', el).forEach((x) => x.classList.toggle('on', x.dataset.cat === g));
        }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const amount = num(f.amount.value);
        if (!(amount > 0)) return toast('Введите сумму');
        const out = {
          ...st,
          id: st.id || uid(),
          amount,
          currency: f.currency.value,
          accountId: f.accountId.value,
          toAccountId: st.type === 'transfer' ? f.toAccountId.value : undefined,
          date: st.type === 'transfer' ? (st.date || nowISO()) : new Date(f.date.value || Date.now()).toISOString(),
          merchant: f.merchant.value.trim(),
          note: f.note.value.trim(),
          excluded: f.excluded.checked,
          categoryId: st.type === 'transfer' ? null : st.categoryId || (st.type === 'income' ? 'income_other' : guessCategory({ type: st.type, merchant: f.merchant.value }, D.rules, D.categories) || 'other'),
          source: st.source || 'manual',
        };
        if (out.type === 'transfer' && out.accountId === out.toAccountId) return toast('Выберите разные счета');
        await store.mutate((d) => {
          upsert(d.transactions, out);
          learnRule(d, out);
        });
        close();
        toast(isNew ? '✓ Добавлено' : '✓ Сохранено');
      };
      $('#del', el)?.addEventListener('click', async () => {
        if (!confirm('Удалить операцию?')) return;
        await store.mutate((d) => softDelete(d.transactions, st.id));
        close();
      });
    },
  });
}
function learnRule(d, t) {
  if (!t.merchant || !t.categoryId || t.type === 'transfer') return;
  const k = merchantKey(t.merchant);
  if (!k || k.length < 3) return;
  const guess = guessCategory({ type: t.type, merchant: t.merchant }, [], d.categories);
  const existing = d.rules.find((r) => r.pattern === k && !r.deleted);
  if (existing) {
    if (existing.categoryId !== t.categoryId) upsert(d.rules, { ...existing, categoryId: t.categoryId });
  } else if (guess !== t.categoryId) upsert(d.rules, { id: uid(), pattern: k, categoryId: t.categoryId });
}

// ----- распознать текст ------------------------------------------------------------
function pasteSheet(prefill = '') {
  openSheet(`${sheetHead('Из уведомления')}
    <div class="small muted">Вставьте текст SMS или push-уведомления банка — приложение само найдёт сумму, магазин, карту и категорию.</div>
    <label class="field"><textarea class="input" id="ptext" placeholder="Покупка 450р PYATEROCHKA Баланс: 12 340р">${esc(prefill)}</textarea></label>
    <div class="btns" style="margin-top:10px"><button class="btn" id="pclip">📋 Из буфера</button><button class="btn primary" id="pgo">Распознать</button></div>
    <div id="pres" style="margin-top:14px"></div>`, {
    onMount(el, close) {
      const go = () => {
        const text = $('#ptext', el).value.trim();
        const tx = txFromText(D, text, 'sms');
        if (!tx) {
          $('#pres', el).innerHTML = '<div class="ins bad"><div class="i">🤔</div><div><div class="h">Не нашёл сумму</div><div class="p">Проверьте текст или добавьте операцию вручную.</div></div></div>';
          return;
        }
        tx.source = 'sms';
        $('#pres', el).innerHTML = `<section class="glass card" style="padding:8px 12px"><div class="list">${txRow(tx)}</div></section><div class="btns" style="margin-top:10px"><button class="btn" id="pedit">Изменить</button><button class="btn primary" id="padd">Добавить</button></div>`;
        $('#padd', el).onclick = async () => {
          await store.mutate((d) => d.transactions.push(tx));
          close();
          toast('✓ Добавлено');
        };
        $('#pedit', el).onclick = () => {
          close();
          txForm(null, { ...tx, id: undefined });
        };
      };
      $('#pgo', el).onclick = go;
      $('#pclip', el).onclick = async () => {
        try {
          $('#ptext', el).value = await navigator.clipboard.readText();
          go();
        } catch {
          toast('Нет доступа к буферу — вставьте вручную');
        }
      };
      if (prefill) go();
    },
  });
}

function failedSheet() {
  const list = D.inbox.failed || [];
  openSheet(`${sheetHead('Не распознано')}
    <div class="small muted" style="margin-bottom:10px">Эти уведомления пришли, но сумму найти не удалось. Нажмите, чтобы добавить вручную.</div>
    ${list.map((f) => `<div class="ins press" data-fid="${f.id}" style="margin-top:8px"><div class="i">📨</div><div class="grow"><div class="p" style="color:var(--text)">${esc(f.text)}</div><div class="xs faint">${dateRu(f.date)} ${timeRu(f.date)}</div></div></div>`).join('')}
    <button class="btn danger block" style="margin-top:14px" id="fclear">Очистить список</button>`, {
    onMount(el, close) {
      el.addEventListener('click', async (e) => {
        const it = e.target.closest('[data-fid]');
        if (!it) return;
        const f = list.find((x) => x.id === it.dataset.fid);
        await store.mutate((d) => (d.inbox.failed = d.inbox.failed.filter((x) => x.id !== f.id)));
        close();
        txForm(null, { date: f.date, raw: f.text, source: 'sms' });
      });
      $('#fclear', el).onclick = async () => {
        await store.mutate((d) => (d.inbox.failed = []));
        close();
      };
    },
  });
}

// ----- счёт ------------------------------------------------------------------------
function accountForm(a = null) {
  const isNew = !a;
  const cur = a ? accountBalance(D, a.id) : 0;
  const colors = ['#6366f1', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#06b6d4', '#8b5cf6', '#84cc16', '#64748b'];
  openSheet(`${sheetHead(isNew ? 'Новый счёт' : 'Счёт')}
  <form id="af">
    <label class="field"><span>Название</span><input class="input" name="name" value="${esc(a?.name || '')}" placeholder="Т-Банк Black" required></label>
    <div class="grid2" style="gap:10px">
      <label class="field"><span>Тип</span><select class="input" name="type">${Object.entries(ACC_TYPES).map(([k, [ic, n]]) => `<option value="${k}" ${a?.type === k ? 'selected' : ''}>${ic} ${n}</option>`).join('')}</select></label>
      <label class="field"><span>Валюта</span><select class="input" name="currency">${curOptions(a?.currency || base())}</select></label>
    </div>
    <label class="field"><span>Баланс сейчас</span><input class="input num" name="balance" inputmode="decimal" value="${a ? Math.round(cur * 100) / 100 : ''}" placeholder="0"></label>
    <label class="field"><span>Последние 4 цифры карты (для автоимпорта SMS)</span><input class="input num" name="last4" inputmode="numeric" maxlength="4" value="${esc(a?.last4 || '')}" placeholder="1234"></label>
    <div class="field"><span>Цвет</span><div class="row-flex" style="flex-wrap:wrap;gap:10px">${colors.map((c) => `<label style="width:34px;height:34px;border-radius:50%;background:${c};display:grid;place-items:center;box-shadow:inset 0 1px 0 rgba(255,255,255,.4)"><input type="radio" name="color" value="${c}" ${(a?.color || colors[0]) === c ? 'checked' : ''} style="appearance:none;width:12px;height:12px;border-radius:50%;margin:0" onchange=""></label>`).join('')}</div></div>
    <label class="switch"><span>Счёт по умолчанию для автоимпорта</span><input type="checkbox" name="def" ${D.settings.defaultAccountId === a?.id ? 'checked' : ''}></label>
    ${isNew ? '' : `<label class="switch"><span>В архиве (скрыть)</span><input type="checkbox" name="archived" ${a.archived ? 'checked' : ''}></label>`}
    <button class="btn primary block" style="margin-top:8px">Сохранить</button>
    ${isNew ? '' : '<button type="button" class="btn danger block" style="margin-top:10px" id="del">Удалить счёт</button>'}
  </form><style>#af input[name=color]:checked{background:#fff;box-shadow:0 0 0 3px rgba(0,0,0,.25)}</style>`, {
    onMount(el, close) {
      const f = $('#af', el);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const id = a?.id || uid();
        const bal = num(f.balance.value);
        await store.mutate((d) => {
          const delta = a ? accountBalance(d, id) - (Number(a.initial) || 0) : 0;
          upsert(d.accounts, { ...(a || {}), id, name: f.name.value.trim(), type: f.type.value, currency: f.currency.value, initial: bal - delta, last4: f.last4.value.trim(), color: f.color.value, archived: f.archived?.checked || false });
          if (f.def.checked) {
            d.settings.defaultAccountId = id;
            d.settings.updatedAt = nowISO();
          }
        });
        close();
      };
      $('#del', el)?.addEventListener('click', async () => {
        const used = D.transactions.some((t) => !t.deleted && (t.accountId === a.id || t.toAccountId === a.id));
        if (!confirm(used ? 'У счёта есть операции. Удалить счёт? Операции останутся, но без счёта. Лучше отправить в архив.' : 'Удалить счёт?')) return;
        await store.mutate((d) => softDelete(d.accounts, a.id));
        close();
      });
    },
  });
}

// ----- актив ------------------------------------------------------------------------
function assetForm(a = null, presetType) {
  const isNew = !a;
  const type = a?.type || presetType || 'deposit';
  const h = a?.history || [];
  openSheet(`${sheetHead(isNew ? (ASSET_TYPES[type]?.liability ? 'Новый кредит' : 'Новый актив') : esc(a.name))}
  <form id="asf">
    <label class="field"><span>Тип</span><select class="input" name="type">
      <optgroup label="Активы">${Object.entries(ASSET_TYPES).filter(([, t]) => !t.liability).map(([k, t]) => `<option value="${k}" ${type === k ? 'selected' : ''}>${t.icon} ${t.name}</option>`).join('')}</optgroup>
      <optgroup label="Обязательства">${Object.entries(ASSET_TYPES).filter(([, t]) => t.liability).map(([k, t]) => `<option value="${k}" ${type === k ? 'selected' : ''}>${t.icon} ${t.name}</option>`).join('')}</optgroup>
    </select></label>
    <label class="field"><span>Название</span><input class="input" name="name" value="${esc(a?.name || '')}" placeholder="Вклад в Сбере / BTC / Квартира" required></label>
    <div class="grid2" style="gap:10px">
      <label class="field"><span id="vl">${ASSET_TYPES[type]?.liability ? 'Остаток долга' : 'Текущая стоимость'}</span><input class="input num" name="value" inputmode="decimal" value="${a?.value ?? ''}" required></label>
      <label class="field"><span>Валюта</span><select class="input" name="currency">${curOptions(a?.currency || base())}</select></label>
      <label class="field"><span>Ставка, % годовых</span><input class="input num" name="rate" inputmode="decimal" value="${a?.rate ?? ''}" placeholder="—"></label>
      <label class="field"><span>Ежемес. платёж</span><input class="input num" name="payment" inputmode="decimal" value="${a?.payment ?? ''}" placeholder="—"></label>
    </div>
    <label class="field"><span>Заметка</span><input class="input" name="note" value="${esc(a?.note || '')}"></label>
    ${h.length > 1 ? `<div class="section-h">История стоимости</div><div class="group">${h.slice(-8).reverse().map((x) => `<div class="gi"><span class="grow small">${dateRu(x.date, { day: 'numeric', month: 'short', year: 'numeric' })}</span><b class="num small">${fmt(x.value, a.currency)}</b></div>`).join('')}</div>` : ''}
    <button class="btn primary block" style="margin-top:14px">Сохранить</button>
    ${isNew ? '' : '<button type="button" class="btn danger block" style="margin-top:10px" id="del">Удалить</button>'}
  </form>`, {
    onMount(el, close) {
      const f = $('#asf', el);
      f.type.onchange = () => ($('#vl', el).textContent = ASSET_TYPES[f.type.value]?.liability ? 'Остаток долга' : 'Текущая стоимость');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const value = num(f.value.value);
        const history = [...(a?.history || [])];
        if (!history.length || history[history.length - 1].value !== value) history.push({ date: nowISO(), value });
        await store.mutate((d) => upsert(d.assets, { ...(a || {}), id: a?.id || uid(), type: f.type.value, name: f.name.value.trim(), value, currency: f.currency.value, rate: f.rate.value ? num(f.rate.value) : null, payment: f.payment.value ? num(f.payment.value) : null, note: f.note.value.trim(), history }));
        close();
      };
      $('#del', el)?.addEventListener('click', async () => {
        if (!confirm('Удалить?')) return;
        await store.mutate((d) => softDelete(d.assets, a.id));
        close();
      });
    },
  });
}

// ----- долг -------------------------------------------------------------------------
function debtForm(debt = null) {
  const isNew = !debt;
  const st = debt ? { ...debt } : { direction: ui.debtTab, currency: base(), date: todayStr() };
  openSheet(`${sheetHead(isNew ? 'Новый долг' : 'Долг')}
  <form id="df">
    ${seg('ddir', [['owed_to_me', 'Мне должны'], ['i_owe', 'Я должен']], st.direction, 'x')}
    <label class="field"><span>Кто</span><input class="input" name="person" value="${esc(st.person || '')}" placeholder="Имя" required autocomplete="off"></label>
    <div class="amount-in"><input name="amount" inputmode="decimal" placeholder="0" value="${st.amount || ''}" required><select class="input" name="currency">${curOptions(st.currency)}</select></div>
    <div class="grid2" style="gap:10px">
      <label class="field"><span>Дата</span><input class="input" type="date" name="date" value="${(st.date || todayStr()).slice(0, 10)}"></label>
      <label class="field"><span>Вернуть до</span><input class="input" type="date" name="due" value="${st.due || ''}"></label>
    </div>
    <label class="field"><span>За что / заметка</span><input class="input" name="note" value="${esc(st.note || '')}" autocomplete="off"></label>
    ${isNew ? `<label class="switch"><span id="movl">Деньги ушли с моего счёта</span><input type="checkbox" name="move"></label>
    <label class="field" id="movacc" style="display:none"><span>Счёт</span><select class="input" name="accountId">${accOptions(D.settings.defaultAccountId)}</select></label>` : ''}
    ${!isNew && (debt.payments || []).length ? `<div class="section-h">Возвраты</div><div class="group">${debt.payments.map((p) => `<div class="gi"><span class="grow small">${dateRu(p.date)}</span><b class="num small">${fmt(p.amount, debt.currency)}</b><button type="button" class="small red" data-pdel="${p.id}" style="padding-left:12px">✕</button></div>`).join('')}</div>` : ''}
    ${!isNew ? `<label class="switch"><span>Долг закрыт</span><input type="checkbox" name="closed" ${st.closed ? 'checked' : ''}></label>` : ''}
    <button class="btn primary block" style="margin-top:10px">Сохранить</button>
    ${!isNew && !debt.closed ? `<button type="button" class="btn block" style="margin-top:10px" id="pay">${debt.direction === 'owed_to_me' ? '＋ Мне вернули часть' : '− Я отдал часть'}</button>` : ''}
    ${!isNew ? '<button type="button" class="btn danger block" style="margin-top:10px" id="del">Удалить</button>' : ''}
  </form>`, {
    onMount(el, close) {
      const f = $('#df', el);
      const upd = () => {
        if ($('#movl', el)) $('#movl', el).textContent = st.direction === 'owed_to_me' ? 'Деньги ушли с моего счёта' : 'Деньги пришли на мой счёт';
      };
      $$('.seg button', el).forEach((b) => (b.onclick = () => {
        st.direction = b.dataset.v;
        $$('.seg button', el).forEach((x) => x.classList.toggle('on', x === b));
        layoutSegs(el);
        upd();
      }));
      if (f.move) f.move.onchange = () => ($('#movacc', el).style.display = f.move.checked ? '' : 'none');
      el.addEventListener('click', async (e) => {
        const p = e.target.closest('[data-pdel]');
        if (!p) return;
        await store.mutate((d) => {
          const x = d.debts.find((z) => z.id === debt.id);
          x.payments = x.payments.filter((y) => y.id !== p.dataset.pdel);
          x.closed = debtLeft(x) <= 0;
          x.updatedAt = nowISO();
        });
        close();
        debtForm(D.debts.find((z) => z.id === debt.id));
      });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const amount = num(f.amount.value);
        if (!(amount > 0)) return toast('Введите сумму');
        const id = debt?.id || uid();
        await store.mutate((d) => {
          upsert(d.debts, { ...(debt || { payments: [] }), id, direction: st.direction, person: f.person.value.trim(), amount, currency: f.currency.value, date: f.date.value, due: f.due.value || null, note: f.note.value.trim(), closed: f.closed ? f.closed.checked : false });
          if (isNew && f.move.checked) d.transactions.push({ id: uid(), type: 'debt', direction: st.direction === 'owed_to_me' ? 'out' : 'in', amount, currency: f.currency.value, accountId: f.accountId.value, date: new Date(f.date.value + 'T12:00').toISOString(), merchant: f.person.value.trim(), note: f.note.value.trim(), debtId: id, source: 'manual', updatedAt: nowISO() });
        });
        close();
      };
      $('#pay', el)?.addEventListener('click', () => {
        close();
        debtPayForm(debt);
      });
      $('#del', el)?.addEventListener('click', async () => {
        if (!confirm('Удалить долг?')) return;
        await store.mutate((d) => softDelete(d.debts, debt.id));
        close();
      });
    },
  });
}
function debtPayForm(debt) {
  const left = debtLeft(debt);
  openSheet(`${sheetHead(debt.direction === 'owed_to_me' ? `${esc(debt.person)} вернул(а)` : `Отдаю ${esc(debt.person)}`)}
  <form id="dpf">
    <div class="small muted center">Осталось: ${fmt(left, debt.currency)}</div>
    <div class="amount-in"><input name="amount" inputmode="decimal" value="${left}" required></div>
    <div class="chips" style="justify-content:center"><button type="button" class="chip" data-p="1">Всё</button><button type="button" class="chip" data-p=".5">Половина</button><button type="button" class="chip" data-p=".25">Четверть</button></div>
    <label class="field"><span>Дата</span><input class="input" type="date" name="date" value="${todayStr()}"></label>
    <label class="switch"><span>${debt.direction === 'owed_to_me' ? 'Деньги пришли на счёт' : 'Списать со счёта'}</span><input type="checkbox" name="move" checked></label>
    <label class="field" id="ma"><span>Счёт</span><select class="input" name="accountId">${accOptions(D.settings.defaultAccountId)}</select></label>
    <button class="btn primary block" style="margin-top:12px">Записать</button>
  </form>`, {
    onMount(el, close) {
      const f = $('#dpf', el);
      $$('[data-p]', el).forEach((b) => (b.onclick = () => (f.amount.value = Math.round(left * Number(b.dataset.p) * 100) / 100)));
      f.move.onchange = () => ($('#ma', el).style.display = f.move.checked ? '' : 'none');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const amount = Math.min(left, num(f.amount.value));
        if (!(amount > 0)) return;
        await store.mutate((d) => {
          const x = d.debts.find((z) => z.id === debt.id);
          (x.payments ||= []).push({ id: uid(), amount, date: f.date.value });
          if (debtLeft(x) <= 0.009) x.closed = true;
          x.updatedAt = nowISO();
          if (f.move.checked) d.transactions.push({ id: uid(), type: 'debt', direction: debt.direction === 'owed_to_me' ? 'in' : 'out', amount, currency: debt.currency, accountId: f.accountId.value, date: new Date(f.date.value + 'T12:00').toISOString(), merchant: debt.person, note: 'Возврат долга', debtId: debt.id, source: 'manual', updatedAt: nowISO() });
        });
        close();
        toast(debtLeft(D.debts.find((z) => z.id === debt.id)) <= 0.009 ? '🎉 Долг закрыт' : '✓ Записано');
      };
    },
  });
}

// ----- цель ---------------------------------------------------------------------
function goalForm(g = null) {
  openSheet(`${sheetHead(g ? 'Цель' : 'Новая цель')}
  <form id="gf">
    <div class="grid2" style="grid-template-columns:70px 1fr;gap:10px"><label class="field"><span>Иконка</span><input class="input center" name="icon" value="${esc(g?.icon || '🎯')}" maxlength="4"></label><label class="field"><span>Название</span><input class="input" name="name" value="${esc(g?.name || '')}" placeholder="Подушка безопасности" required></label></div>
    <div class="grid2" style="gap:10px"><label class="field"><span>Нужно</span><input class="input num" name="target" inputmode="decimal" value="${g?.target || ''}" required></label><label class="field"><span>Уже накоплено</span><input class="input num" name="saved" inputmode="decimal" value="${g?.saved || 0}"></label></div>
    <label class="field"><span>Срок</span><input class="input" type="date" name="due" value="${g?.due || ''}"></label>
    ${g ? `<label class="field"><span>Пополнить на</span><input class="input num" name="add" inputmode="decimal" placeholder="0"></label>` : ''}
    <button class="btn primary block" style="margin-top:12px">Сохранить</button>
    ${g ? '<button type="button" class="btn danger block" style="margin-top:10px" id="del">Удалить</button>' : ''}
  </form>`, {
    onMount(el, close) {
      const f = $('#gf', el);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const saved = num(f.saved.value) + (f.add ? num(f.add.value) : 0);
        await store.mutate((d) => upsert(d.goals, { ...(g || {}), id: g?.id || uid(), icon: f.icon.value, name: f.name.value.trim(), target: num(f.target.value), saved, due: f.due.value || null }));
        close();
        if (g && saved >= num(f.target.value) && g.saved < g.target) toast('🎉 Цель достигнута!');
      };
      $('#del', el)?.addEventListener('click', async () => {
        if (!confirm('Удалить цель?')) return;
        await store.mutate((d) => softDelete(d.goals, g.id));
        close();
      });
    },
  });
}

// ===== Настройки ===================================================================
async function settingsSheet() {
  const cfg = await getSyncConfig();
  const s = D.settings;
  openSheet(`${sheetHead('Настройки')}
    <div class="section-h">Основное</div>
    <div class="group" style="padding:2px 14px 12px">
      <label class="field"><span>Ваше имя</span><input class="input" data-set="name" value="${esc(s.name || '')}"></label>
      <div class="grid2" style="gap:10px">
        <label class="field"><span>Основная валюта</span><select class="input" data-set="baseCurrency">${curOptions(s.baseCurrency)}</select></label>
        <label class="field"><span>Тема</span><select class="input" data-set="theme"><option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Тёмная</option><option value="light" ${s.theme === 'light' ? 'selected' : ''}>Светлая</option><option value="auto" ${s.theme === 'auto' ? 'selected' : ''}>Как в системе</option></select></label>
        <label class="field"><span>Бюджет на месяц</span><input class="input num" data-set="monthlyBudget" data-num inputmode="decimal" value="${s.monthlyBudget || ''}" placeholder="нет"></label>
        <label class="field"><span>Цель сбережений, %</span><input class="input num" data-set="savingsGoalPct" data-num inputmode="decimal" value="${s.savingsGoalPct}"></label>
        <label class="field"><span>Ставка вкладов, %</span><input class="input num" data-set="depositRate" data-num inputmode="decimal" value="${s.depositRate || 14}"></label>
        <label class="field"><span>Доходность инвестиций, %</span><input class="input num" data-set="investReturn" data-num inputmode="decimal" value="${s.investReturn || 10}"></label>
      </div>
    </div>

    <div class="section-h">Автоматизация</div>
    <div class="group">
      <button class="gi" data-act="automation"><span>⚡️</span><span class="grow">Автоимпорт из SMS и Apple Pay<div class="xs muted">Команды iPhone</div></span><span class="chev">›</span></button>
      <button class="gi" data-act="sync-settings"><span>☁️</span><span class="grow">Синхронизация с GitHub<div class="xs ${cfg.enabled ? 'green' : 'muted'}">${cfg.enabled ? `Включена · ${esc(cfg.owner)}/${esc(cfg.repo)}${cfg.lastSync ? ' · ' + timeRu(cfg.lastSync) : ''}` : 'Выключена'}</div></span><span class="chev">›</span></button>
      ${cfg.enabled ? '<button class="gi" data-act="sync-now"><span>🔄</span><span class="grow">Синхронизировать сейчас</span></button>' : ''}
    </div>

    <div class="section-h">Учёт</div>
    <div class="group">
      <button class="gi" data-act="categories"><span>🏷️</span><span class="grow">Категории и лимиты</span><span class="chev">›</span></button>
      <button class="gi" data-act="rules"><span>🧠</span><span class="grow">Правила автокатегорий<div class="xs muted">${alive(D.rules).length} выучено</div></span><span class="chev">›</span></button>
      <button class="gi" data-act="rates"><span>💱</span><span class="grow">Курсы валют</span><span class="chev">›</span></button>
    </div>

    <div class="section-h">Данные</div>
    <div class="group">
      <button class="gi" data-act="report"><span>✨</span><span class="grow">Отчёт для Claude</span></button>
      <button class="gi" data-act="import-csv"><span>⬇︎</span><span class="grow">Импорт выписки банка (CSV)</span><span class="chev">›</span></button>
      <button class="gi" data-act="export-json"><span>💾</span><span class="grow">Резервная копия (JSON)</span></button>
      <button class="gi" data-act="export-csv"><span>📄</span><span class="grow">Экспорт операций (CSV для Excel)</span></button>
      <label class="gi"><span>📂</span><span class="grow">Восстановить из копии</span><input type="file" accept=".json,application/json" id="imp" hidden></label>
      <button class="gi" data-act="demo"><span>🧪</span><span class="grow">Загрузить демо-данные</span></button>
      <button class="gi red" data-act="reset"><span>🗑️</span><span class="grow">Удалить все данные</span></button>
    </div>
    <div class="xs faint center" style="margin:18px 0 4px">Liquid Finance · данные хранятся на вашем iPhone${cfg.enabled ? ' и в вашем приватном репозитории' : ''}</div>`, {
    full: true,
    onMount(el) {
      $$('[data-set]', el).forEach((inp) => {
        inp.onchange = async () => {
          const k = inp.dataset.set;
          let v = inp.value;
          if (inp.dataset.num !== undefined) v = num(v);
          await store.mutate((d) => {
            d.settings[k] = v;
            d.settings.updatedAt = nowISO();
          });
          if (k === 'theme') applyTheme();
        };
      });
      $('#imp', el).onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const j = JSON.parse(await file.text());
          if (!j.transactions) throw new Error('Неверный файл');
          if (!confirm(`Восстановить? Операций в копии: ${j.transactions.length}. Текущие данные будут объединены с копией.`)) return;
          const { mergeData } = await import('./store.js');
          store.replace(mergeData(D, j));
          D = store.data;
          toast('✓ Восстановлено');
        } catch (err) {
          toast('Ошибка: ' + err.message);
        }
      };
    },
  });
}

function automationSheet() {
  getSyncConfig().then((cfg) => {
    const url = `https://api.github.com/repos/${cfg.owner || 'ВАШ_ЛОГИН'}/${cfg.repo || 'finance-data'}/issues`;
    const copy = (v) => `<div class="row-flex" style="margin:6px 0"><div class="code grow">${esc(v)}</div><button class="btn sm" data-copy="${esc(v)}">⧉</button></div>`;
    openSheet(`${sheetHead('Автоимпорт')}
    <div class="ins info"><div class="i">💡</div><div class="grow"><div class="h">Как это работает</div><div class="p">iOS не даёт приложениям читать чужие push-уведомления — это закрыто системой для всех. Но приложение «Команды» умеет срабатывать на <b>входящие SMS</b> и на <b>оплату Apple Pay</b> в Wallet. Команда отправляет текст в ваш приватный репозиторий, а это приложение забирает его, распознаёт сумму, магазин, категорию — и закрывает запись.</div></div></div>
    ${cfg.enabled ? '' : '<div class="ins warn" style="margin-top:10px"><div class="i">☁️</div><div class="grow"><div class="h">Сначала включите синхронизацию</div><div class="p">Настройки → Синхронизация с GitHub. Там же будет токен для команд.</div></div></div>'}

    <div class="section-h">1 · SMS от банка</div>
    <ol class="steps">
      <li>Откройте <b>Команды → Автоматизация → ＋</b> → <b>Сообщение</b>.</li>
      <li><b>Отправитель</b>: выберите банк (например 900, Tinkoff, Kaspi) или <b>Сообщение содержит</b>: «₽». Отметьте <b>Запускать сразу</b>.</li>
      <li>Действие <b>«Получить содержимое URL»</b>. URL:</li>
    </ol>
    ${copy(url)}
    <ol class="steps" start="4">
      <li>Метод: <b>POST</b>. Заголовки: <b>Authorization</b> =</li>
    </ol>
    ${copy('Bearer ' + (cfg.token ? cfg.token.slice(0, 6) + '…(ваш токен)' : 'ВАШ_ТОКЕН'))}
    <ol class="steps" start="5">
      <li>Тело запроса: <b>JSON</b>. Поле <b>title</b> (текст) = <span class="code">sms</span>, поле <b>body</b> (текст) = переменная <b>«Ввод команды» → Содержимое</b>.</li>
    </ol>

    <div class="section-h">2 · Оплата Apple Pay (Wallet)</div>
    <ol class="steps">
      <li><b>Автоматизация → ＋ → Транзакция</b>, выберите карты, <b>Запускать сразу</b>.</li>
      <li>То же действие «Получить содержимое URL» с тем же URL и заголовком.</li>
      <li><b>title</b> = <span class="code">wallet</span>, <b>body</b> = текст из переменных:</li>
    </ol>
    ${copy('wallet|Сумма|Продавец|Карта')}
    <div class="xs muted" style="margin:0 4px">Вместо слов «Сумма», «Продавец», «Карта» вставьте одноимённые переменные из «Ввод команды».</div>

    <div class="section-h">3 · Кнопка действия — быстрый расход</div>
    <ol class="steps">
      <li>Новая команда: <b>«Запросить ввод»</b> (число) «Сумма?», затем <b>«Запросить ввод»</b> (текст) «На что?».</li>
      <li>«Получить содержимое URL» как выше, <b>title</b> = <span class="code">quick</span>, <b>body</b> =</li>
    </ol>
    ${copy('quick|Сумма|На что')}
    <ol class="steps" start="3"><li>Настройки iPhone → <b>Кнопка действия → Команда</b> → выберите её. Одно нажатие — и расход записан.</li></ol>

    <div class="section-h">Проверка</div>
    <div class="small muted" style="margin:0 4px">Отправьте себе SMS «Покупка 100р TEST» и откройте приложение — операция появится с иконкой ✉️.</div>
    <button class="btn block" style="margin-top:12px" data-act="paste">📨 Проверить распознавание текста</button>`, {
      full: true,
      onMount(el) {
        el.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-copy]');
          if (!b) return;
          let v = b.dataset.copy;
          if (v.startsWith('Bearer ') && cfg.token) v = 'Bearer ' + cfg.token;
          try {
            await navigator.clipboard.writeText(v);
            toast('Скопировано');
          } catch {
            toast('Не удалось скопировать');
          }
        });
      },
    });
  });
}

async function syncSheet() {
  const cfg = await getSyncConfig();
  openSheet(`${sheetHead('Синхронизация')}
    <div class="small muted">Данные будут храниться в <b>вашем приватном</b> репозитории GitHub: это и бэкап, и «почтовый ящик» для команд iPhone, и место, откуда Claude сможет читать операции для анализа.</div>
    <ol class="steps">
      <li>На github.com создайте <b>приватный</b> репозиторий, например <b>finance-data</b> (галочка «Add README»).</li>
      <li>Settings → Developer settings → <b>Fine-grained tokens</b> → Generate. Repository access: <b>только finance-data</b>. Permissions: <b>Contents — Read and write</b>, <b>Issues — Read and write</b>. Срок — 1 год.</li>
      <li>Вставьте данные ниже.</li>
    </ol>
    <form id="sf">
      <div class="grid2" style="gap:10px"><label class="field"><span>Логин GitHub</span><input class="input" name="owner" value="${esc(cfg.owner)}" autocapitalize="off" autocorrect="off" required></label><label class="field"><span>Репозиторий</span><input class="input" name="repo" value="${esc(cfg.repo)}" autocapitalize="off" required></label></div>
      <label class="field"><span>Токен</span><input class="input" name="token" type="password" value="${esc(cfg.token)}" autocapitalize="off" autocomplete="off" placeholder="github_pat_…" required></label>
      <label class="switch"><span>Синхронизация включена</span><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''}></label>
      <div class="btns"><button type="button" class="btn" id="test">Проверить</button><button class="btn primary">Сохранить</button></div>
      <div class="xs faint" style="margin-top:12px">Токен хранится только на этом устройстве и не попадает в файл данных.</div>
    </form>`, {
    onMount(el, close) {
      const f = $('#sf', el);
      const read = () => ({ ...cfg, owner: f.owner.value.trim(), repo: f.repo.value.trim(), token: f.token.value.trim(), enabled: f.enabled.checked, path: cfg.path || 'finance.json' });
      $('#test', el).onclick = async () => {
        try {
          const r = await testConnection(read());
          toast(`✓ Доступ есть: ${r.full_name} (приватный)`, 3000);
        } catch (e) {
          toast('✕ ' + e.message, 4500);
        }
      };
      f.onsubmit = async (e) => {
        e.preventDefault();
        const c = read();
        if (c.enabled) {
          try {
            await testConnection(c);
          } catch (err) {
            return toast('✕ ' + err.message, 4500);
          }
        }
        await setSyncConfig(c);
        close();
        doSync(true);
      };
    },
  });
}

function categoriesSheet() {
  const row = (c) => `<button class="gi" data-cid="${c.id}"><span class="bubble" style="width:34px;height:34px;flex-basis:34px;border-radius:11px;background:${hexA(c.color, 0.22)};font-size:16px">${c.icon}</span><span class="grow">${esc(c.name)}<div class="xs muted">${c.kind === 'expense' ? { need: 'Необходимое', want: 'Желания', save: 'Сбережения/долги' }[c.group || 'want'] : 'Доход'}${c.budget ? ' · лимит ' + fmtB(c.budget) : ''}</div></span><span class="chev">›</span></button>`;
  openSheet(`${sheetHead('Категории')}
    <div class="section-h">Расходы</div><div class="group">${alive(D.categories).filter((c) => c.kind === 'expense').map(row).join('')}</div>
    <div class="section-h">Доходы</div><div class="group">${alive(D.categories).filter((c) => c.kind === 'income').map(row).join('')}</div>
    <button class="btn primary block" style="margin-top:16px" data-cid="">＋ Новая категория</button>`, {
    full: true,
    onMount(el, close) {
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-cid]');
        if (!b) return;
        close();
        categoryForm(D.categories.find((c) => c.id === b.dataset.cid));
      });
    },
  });
}
function categoryForm(c = null) {
  openSheet(`${sheetHead(c ? 'Категория' : 'Новая категория')}
  <form id="cf">
    <div class="grid2" style="grid-template-columns:70px 1fr;gap:10px"><label class="field"><span>Иконка</span><input class="input center" name="icon" value="${esc(c?.icon || '📦')}" maxlength="4"></label><label class="field"><span>Название</span><input class="input" name="name" value="${esc(c?.name || '')}" required></label></div>
    <div class="grid2" style="gap:10px">
      <label class="field"><span>Тип</span><select class="input" name="kind" ${c ? 'disabled' : ''}><option value="expense" ${c?.kind !== 'income' ? 'selected' : ''}>Расход</option><option value="income" ${c?.kind === 'income' ? 'selected' : ''}>Доход</option></select></label>
      <label class="field"><span>Цвет</span><input class="input" type="color" name="color" value="${c?.color || '#8b9dff'}" style="padding:6px"></label>
      <label class="field"><span>Группа 50/30/20</span><select class="input" name="group"><option value="need" ${c?.group === 'need' ? 'selected' : ''}>Необходимое</option><option value="want" ${!c || c.group === 'want' ? 'selected' : ''}>Желания</option><option value="save" ${c?.group === 'save' ? 'selected' : ''}>Сбережения/долги</option></select></label>
      <label class="field"><span>Лимит в месяц</span><input class="input num" name="budget" inputmode="decimal" value="${c?.budget || ''}" placeholder="нет"></label>
    </div>
    <button class="btn primary block" style="margin-top:14px">Сохранить</button>
    ${c ? '<button type="button" class="btn danger block" style="margin-top:10px" id="del">Удалить категорию</button>' : ''}
  </form>`, {
    onMount(el, close) {
      const f = $('#cf', el);
      f.onsubmit = async (e) => {
        e.preventDefault();
        await store.mutate((d) => upsert(d.categories, { ...(c || {}), id: c?.id || 'c_' + uid(), icon: f.icon.value || '•', name: f.name.value.trim(), kind: c?.kind || f.kind.value, color: f.color.value, group: f.group.value, budget: num(f.budget.value) }));
        close();
        categoriesSheet();
      };
      $('#del', el)?.addEventListener('click', async () => {
        if (!confirm('Удалить категорию? Операции останутся, но станут «Без категории».')) return;
        await store.mutate((d) => softDelete(d.categories, c.id));
        close();
        categoriesSheet();
      });
    },
  });
}
function rulesSheet() {
  const rules = alive(D.rules);
  openSheet(`${sheetHead('Правила')}
    <div class="small muted">Когда вы меняете категорию операции, приложение запоминает продавца и в следующий раз ставит категорию само.</div>
    <div class="group" style="margin-top:12px">${rules.length ? rules.map((r) => `<div class="gi"><span class="grow"><b>${esc(r.pattern)}</b><div class="xs muted">→ ${cat(r.categoryId).icon} ${esc(cat(r.categoryId).name)}</div></span><button class="red small" data-rid="${r.id}">Удалить</button></div>`).join('') : '<div class="gi muted small">Правил пока нет</div>'}</div>`, {
    onMount(el, close) {
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-rid]');
        if (!b) return;
        await store.mutate((d) => softDelete(d.rules, b.dataset.rid));
        close();
        rulesSheet();
      });
    },
  });
}
function ratesSheet() {
  const b = base();
  openSheet(`${sheetHead('Курсы валют')}
    <div class="small muted">Сколько ${CURRENCY_SYMBOL[b] || b} стоит 1 единица валюты. Используется для пересчёта в общую сумму.</div>
    <form id="rf"><div class="grid2" style="gap:10px">${CURRENCIES.filter((c) => c !== b).map((c) => `<label class="field"><span>1 ${c} =</span><input class="input num" inputmode="decimal" name="${c}" value="${Math.round(rate(D, c) * 10000) / 10000}"></label>`).join('')}</div>
    <button class="btn primary block" style="margin-top:14px">Сохранить</button></form>`, {
    onMount(el, close) {
      $('#rf', el).onsubmit = async (e) => {
        e.preventDefault();
        await store.mutate((d) => {
          const baseToRub = d.settings.rates[b] ?? 1;
          for (const c of CURRENCIES) if (c !== b) d.settings.rates[c] = num(e.target[c].value) * baseToRub;
          d.settings.updatedAt = nowISO();
        });
        close();
        toast('✓ Курсы обновлены');
      };
    },
  });
}

function csvSheet() {
  openSheet(`${sheetHead('Импорт выписки')}
    <div class="small muted">В приложении банка выгрузите выписку в CSV (Сбер, Т-Банк, Альфа и др.), сохраните в «Файлы» и выберите её здесь. Колонки определятся автоматически, дубли пропустятся.</div>
    <label class="field"><span>Зачислить на счёт</span><select class="input" id="csvacc">${accOptions(D.settings.defaultAccountId)}</select></label>
    <label class="btn block" style="margin-top:12px">📂 Выбрать файл<input type="file" id="csvf" accept=".csv,.txt,text/csv" hidden></label>
    <div id="csvres" style="margin-top:12px"></div>`, {
    onMount(el, close) {
      $('#csvf', el).onchange = async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        const buf = await f.arrayBuffer();
        let text = new TextDecoder('utf-8').decode(buf);
        if (text.includes('�')) text = new TextDecoder('windows-1251').decode(buf);
        try {
          const rows = parseCSV(text);
          const txs = csvToTransactions(rows, { accountId: $('#csvacc', el).value, data: D, guess: (t) => guessCategory(t, D.rules, D.categories) });
          const fresh = txs.filter((t) => !isDuplicate(D, t) && !D.transactions.some((x) => !x.deleted && x.date.slice(0, 10) === t.date.slice(0, 10) && Math.abs(x.amount - t.amount) < 0.01 && x.type === t.type));
          $('#csvres', el).innerHTML = `<div class="ins good"><div class="i">📄</div><div class="grow"><div class="h">Найдено операций: ${txs.length}</div><div class="p">Новых: ${fresh.length}, дублей: ${txs.length - fresh.length}</div></div></div><button class="btn primary block" style="margin-top:10px" id="csvgo">Импортировать ${fresh.length}</button>`;
          $('#csvgo', el).onclick = async () => {
            await store.mutate((d) => d.transactions.push(...fresh));
            close();
            toast(`✓ Импортировано: ${fresh.length}`);
          };
        } catch (err) {
          $('#csvres', el).innerHTML = `<div class="ins bad"><div class="i">✕</div><div class="p">${esc(err.message)}</div></div>`;
        }
      };
    },
  });
}

async function shareOrDownload(name, text, type) {
  const file = new File([text], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportCSV() {
  const rows = [['Дата', 'Тип', 'Сумма', 'Валюта', 'Категория', 'Счёт', 'Продавец', 'Заметка', 'Источник']];
  for (const t of alive(D.transactions).sort(byDateDesc)) rows.push([t.date.slice(0, 16).replace('T', ' '), { expense: 'Расход', income: 'Доход', transfer: 'Перевод', debt: 'Долг' }[t.type], String(t.type === 'expense' || (t.type === 'debt' && t.direction === 'out') ? -t.amount : t.amount).replace('.', ','), t.currency, t.categoryId ? cat(t.categoryId).name : '', acc(t.accountId)?.name || '', t.merchant || '', t.note || '', t.source || '']);
  const csv = '﻿' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  shareOrDownload(`finance-${todayStr()}.csv`, csv, 'text/csv');
}
async function reportSheet() {
  const text = buildReport(D, fmtB);
  openSheet(`${sheetHead('Отчёт для Claude')}
    <div class="small muted">Скопируйте и вставьте в чат с Claude — получите разбор и план. Если включена синхронизация, Claude Code может читать файл <b>finance.json</b> из вашего приватного репозитория напрямую.</div>
    <textarea class="input" style="min-height:260px;margin-top:12px;font-size:12px;font-family:ui-monospace,Menlo,monospace" readonly>${esc(text)}</textarea>
    <div class="btns" style="margin-top:12px"><button class="btn" id="rshare">Поделиться</button><button class="btn primary" id="rcopy">Скопировать</button></div>`, {
    full: true,
    onMount(el) {
      $('#rcopy', el).onclick = async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast('✓ Скопировано — вставьте в Claude');
        } catch {
          toast('Выделите текст и скопируйте вручную');
        }
      };
      $('#rshare', el).onclick = () => (navigator.share ? navigator.share({ text }).catch(() => {}) : shareOrDownload('report.md', text, 'text/markdown'));
    },
  });
}

function onboarding() {
  openSheet(`<div class="center" style="padding:10px 0 4px">
      <div style="font-size:60px;filter:drop-shadow(0 8px 24px rgba(139,157,255,.6))">💧</div>
      <h2 style="margin:8px 0 6px;font-size:26px;letter-spacing:-.03em">Liquid Finance</h2>
      <div class="muted small">Доходы, расходы, долги, активы и умная аналитика.<br>Автоимпорт из SMS и Apple Pay.</div>
    </div>
    <label class="field"><span>Как вас зовут?</span><input class="input" id="obn" placeholder="Имя" autocomplete="given-name"></label>
    <label class="field"><span>Основная валюта</span><select class="input" id="obc">${curOptions('RUB')}</select></label>
    <button class="btn primary block" style="margin-top:16px" id="obstart">Начать</button>
    <button class="btn block" style="margin-top:10px" id="obdemo">Посмотреть на демо-данных</button>`, {
    onMount(el, close) {
      const finish = async (demo) => {
        const name = $('#obn', el).value.trim();
        const cur = $('#obc', el).value;
        if (demo) {
          const dd = demoData(cur);
          dd.settings.name = name;
          dd.settings.onboarded = true;
          store.replace(dd);
        } else {
          const dd = defaultData(cur);
          dd.settings.name = name;
          dd.settings.onboarded = true;
          dd.settings.defaultAccountId = 'acc_card';
          store.replace(dd);
        }
        D = store.data;
        close();
        render(false);
      };
      $('#obstart', el).onclick = () => finish(false);
      $('#obdemo', el).onclick = () => finish(true);
    },
  });
}

// ===== Действия =====================================================================
const actions = {
  tab: (el) => switchTab(el.dataset.v),
  settings: () => settingsSheet(),
  'new-tx': () => txForm(),
  'edit-tx': (el) => {
    const t = D.transactions.find((x) => x.id === el.dataset.id);
    if (!t) return;
    if (t.type === 'debt') {
      const d = D.debts.find((x) => x.id === t.debtId);
      if (d) return debtForm(d);
    }
    txForm(t);
  },
  'new-transfer': () => txForm(null, { type: 'transfer' }),
  paste: () => pasteSheet(),
  failed: () => failedSheet(),
  'new-account': () => accountForm(),
  'edit-account': (el) => accountForm(D.accounts.find((a) => a.id === el.dataset.id)),
  'new-asset': (el) => assetForm(null, el.dataset.v),
  'edit-asset': (el) => assetForm(D.assets.find((a) => a.id === el.dataset.id)),
  'new-debt': () => debtForm(),
  'edit-debt': (el) => debtForm(D.debts.find((a) => a.id === el.dataset.id)),
  'debt-pay': (el, e) => {
    e.stopPropagation();
    debtPayForm(D.debts.find((a) => a.id === el.dataset.id));
  },
  'new-goal': () => goalForm(),
  'edit-goal': (el) => goalForm(D.goals.find((g) => g.id === el.dataset.id)),
  txfilter: (el) => {
    ui.txFilter = el.dataset.v;
    render();
  },
  'clear-cat': () => {
    ui.catFilter = null;
    render();
  },
  'cat-tx': (el) => {
    ui.catFilter = el.dataset.id;
    ui.txFilter = 'all';
    switchTab('tx');
  },
  month: (el) => {
    const n = addMonths(ui.month, Number(el.dataset.v));
    if (n > ym(new Date())) return;
    ui.month = n;
    render();
  },
  anperiod: (el) => {
    ui.anPeriod = el.dataset.v;
    render();
  },
  debttab: (el) => {
    ui.debtTab = el.dataset.v;
    render();
  },
  automation: () => automationSheet(),
  'sync-settings': () => syncSheet(),
  'sync-now': () => doSync(true),
  categories: () => categoriesSheet(),
  rules: () => rulesSheet(),
  rates: () => ratesSheet(),
  report: () => reportSheet(),
  'import-csv': () => csvSheet(),
  'export-json': () => shareOrDownload(`finance-backup-${todayStr()}.json`, JSON.stringify(D, null, 1), 'application/json'),
  'export-csv': () => exportCSV(),
  demo: () => {
    if (!confirm('Заменить текущие данные демонстрационными?')) return;
    const dd = demoData(base());
    dd.settings.name = D.settings.name;
    dd.settings.onboarded = true;
    store.replace(dd);
    D = store.data;
    $$('.sheet-wrap').forEach((w) => w.remove());
    document.body.style.overflow = '';
    render(false);
  },
  reset: async () => {
    if (!confirm('Удалить ВСЕ данные на этом устройстве? Это нельзя отменить.')) return;
    if (!confirm('Точно? Сделайте резервную копию, если сомневаетесь.')) return;
    await kvSet('data', null);
    await kvSet('sync', null);
    location.reload();
  },
};

function switchTab(tab) {
  if (ui.tab === tab) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  ui.tab = tab;
  $$('.sheet-wrap').forEach((w) => w.remove());
  document.body.style.overflow = '';
  render(false);
  moveDrop(true);
}

function moveDrop(animate) {
  const bar = $('.tabbar');
  const btn = $(`.tabbar button[data-v="${ui.tab}"]`);
  const drop = $('.drop');
  if (!bar || !btn || !drop) return;
  $$('.tabbar button').forEach((b) => b.classList.toggle('on', b === btn));
  drop.style.width = btn.offsetWidth + 'px';
  drop.style.transform = `translateX(${btn.offsetLeft - 6}px)`;
  if (animate) {
    drop.classList.remove('morph');
    void drop.offsetWidth;
    drop.classList.add('morph');
  }
}

function buildDock() {
  const dock = document.createElement('nav');
  dock.className = 'dock';
  dock.innerHTML = `<div class="tabbar glass"><i class="drop"></i>${TABS.map(([v, l, ic]) => `<button data-act="tab" data-v="${v}" aria-label="${l}">${ic}<span>${l}</span></button>`).join('')}</div>
  <button class="fab glass press" data-act="new-tx" aria-label="Добавить">${I.plus}</button>`;
  document.body.appendChild(dock);
  requestAnimationFrame(() => moveDrop(false));
  window.addEventListener('resize', () => moveDrop(false));
}

function applyTheme() {
  const t = D.settings.theme;
  const dark = t === 'auto' ? matchMedia('(prefers-color-scheme: dark)').matches : t !== 'light';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]')?.setAttribute('content', dark ? '#05060c' : '#eef1f8');
}

// ---------- глобальные события ------------------------------------------------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) fn(el, e);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'search') {
    ui.search = e.target.value;
    const l = $('#txlist');
    if (l) l.innerHTML = txListHTML();
  }
  if (e.target.dataset?.calc) {
    ui.calc[e.target.dataset.calc] = Math.min(e.target.dataset.calc === 'years' ? 50 : 1e12, num(e.target.value));
    clearTimeout(ui.calcT);
    ui.calcT = setTimeout(() => {
      const active = e.target.dataset.calc;
      render(true);
      const inp = $(`[data-calc="${active}"]`);
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    }, 600);
  }
});
// блик жидкого стекла следует за пальцем
document.addEventListener('pointermove', (e) => {
  const g = e.target.closest?.('.glass');
  if (!g) return;
  const r = g.getBoundingClientRect();
  g.style.setProperty('--mx', `${e.clientX - r.left}px`);
  g.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });
document.addEventListener('pointerdown', (e) => {
  const g = e.target.closest?.('.glass');
  if (!g) return;
  const r = g.getBoundingClientRect();
  g.style.setProperty('--mx', `${e.clientX - r.left}px`);
  g.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

// ---------- старт ------------------------------------------------------------------
async function init() {
  D = await store.load();
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  store.subscribe(() => {
    D = store.data;
    snapshot();
    render(true);
    scheduleSync();
  });
  buildDock();
  snapshot();
  render(false);
  if (!D.settings.onboarded) onboarding();
  const params = new URLSearchParams(location.search);
  if (params.get('add')) {
    pasteSheet(params.get('add'));
    history.replaceState(null, '', location.pathname);
  } else if (params.get('new')) {
    txForm(null, { type: params.get('new') === 'income' ? 'income' : 'expense' });
    history.replaceState(null, '', location.pathname);
  }
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  doSync();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') doSync();
  });
}
init();
