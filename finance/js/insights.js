// Аналитика и рекомендации.
import { alive, toBase, totals, debtLeft, ASSET_TYPES } from './store.js';
import { merchantKey } from './parser.js';

export const ym = (d) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
};
const localDay = (d) => {
  const x = new Date(d);
  return `${ym(x)}-${String(x.getDate()).padStart(2, '0')}`;
};
export const addMonths = (key, n) => {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return ym(d);
};
export const daysInMonth = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const MONTHS_FULL = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
export const monthShort = (key) => MONTHS[Number(key.split('-')[1]) - 1];
export const monthName = (key) => `${MONTHS_FULL[Number(key.split('-')[1]) - 1]} ${key.split('-')[0]}`;

/** Операции, которые считаются доходом/расходом (без переводов и долгов) */
export function flowTx(data) {
  return data.transactions.filter((t) => !t.deleted && (t.type === 'income' || t.type === 'expense') && !t.excluded);
}

export function monthStats(data, key) {
  const tx = flowTx(data).filter((t) => ym(t.date) === key);
  const s = { key, income: 0, expense: 0, byCat: {}, byMerchant: {}, count: tx.length, tx };
  for (const t of tx) {
    const v = toBase(data, t.amount, t.currency);
    if (t.type === 'income') s.income += v;
    else {
      s.expense += v;
      s.byCat[t.categoryId || 'other'] = (s.byCat[t.categoryId || 'other'] || 0) + v;
      const mk = t.merchant ? t.merchant.trim() : '';
      if (mk) s.byMerchant[mk] = (s.byMerchant[mk] || 0) + v;
    }
  }
  s.net = s.income - s.expense;
  s.savingsRate = s.income > 0 ? s.net / s.income : null;
  return s;
}

/** Расходы месяца только до дня N включительно (для честного сравнения «на эту же дату») */
export function monthStatsUpTo(data, key, day) {
  const s = { income: 0, expense: 0, byCat: {} };
  for (const t of flowTx(data)) {
    if (ym(t.date) !== key || new Date(t.date).getDate() > day) continue;
    const v = toBase(data, t.amount, t.currency);
    if (t.type === 'income') {
      s.income += v;
      continue;
    }
    s.expense += v;
    s.byCat[t.categoryId || 'other'] = (s.byCat[t.categoryId || 'other'] || 0) + v;
  }
  return s;
}

export function rangeStats(data, keys) {
  const agg = { income: 0, expense: 0, byCat: {}, byMerchant: {}, count: 0, months: keys.length, tx: [] };
  for (const k of keys) {
    const s = monthStats(data, k);
    agg.income += s.income;
    agg.expense += s.expense;
    agg.count += s.count;
    agg.tx.push(...s.tx);
    for (const [c, v] of Object.entries(s.byCat)) agg.byCat[c] = (agg.byCat[c] || 0) + v;
    for (const [c, v] of Object.entries(s.byMerchant)) agg.byMerchant[c] = (agg.byMerchant[c] || 0) + v;
  }
  agg.net = agg.income - agg.expense;
  agg.savingsRate = agg.income > 0 ? agg.net / agg.income : null;
  return agg;
}

export function lastMonths(n, from = ym(new Date())) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addMonths(from, -i));
  return out;
}

/** Накопительные расходы по дням месяца */
export function dailyCumulative(data, key) {
  const n = daysInMonth(key);
  const arr = new Array(n).fill(0);
  for (const t of flowTx(data)) {
    if (t.type !== 'expense' || ym(t.date) !== key) continue;
    arr[new Date(t.date).getDate() - 1] += toBase(data, t.amount, t.currency);
  }
  let acc = 0;
  return arr.map((v) => (acc += v));
}

/** Оценка расходов к концу месяца */
export function forecast(data, key = ym(new Date())) {
  const s = monthStats(data, key);
  const today = new Date();
  const isCurrent = key === ym(today);
  const days = daysInMonth(key);
  const passed = isCurrent ? today.getDate() : days;
  let projected = passed ? (s.expense / passed) * days : s.expense;
  if (isCurrent) {
    // остаток месяца оцениваем по тому, сколько обычно тратится после этой даты
    const prev = [1, 2, 3].map((i) => addMonths(key, -i)).map((k) => ({ full: monthStats(data, k).expense, upTo: monthStatsUpTo(data, k, passed).expense })).filter((m) => m.full > 0);
    if (prev.length) projected = s.expense + prev.reduce((a, m) => a + (m.full - m.upTo), 0) / prev.length;
  }
  return { spent: s.expense, projected, passed, days, perDay: passed ? s.expense / passed : 0 };
}

/** Регулярные платежи (подписки): один и тот же продавец, похожая сумма, ~раз в месяц */
export function detectSubscriptions(data) {
  const since = Date.now() - 200 * 864e5;
  const groups = {};
  for (const t of flowTx(data)) {
    if (t.type !== 'expense' || new Date(t.date).getTime() < since || !t.merchant) continue;
    const k = merchantKey(t.merchant);
    if (!k) continue;
    (groups[k] ||= []).push(t);
  }
  const subs = [];
  for (const [k, list] of Object.entries(groups)) {
    if (list.length < 2) continue;
    list.sort((a, b) => new Date(a.date) - new Date(b.date));
    const months = new Set(list.map((t) => ym(t.date)));
    if (months.size < 2) continue;
    const amts = list.map((t) => toBase(data, t.amount, t.currency));
    const avg = amts.reduce((a, b) => a + b, 0) / amts.length;
    const similar = amts.every((a) => Math.abs(a - avg) <= avg * 0.2);
    const gaps = list.slice(1).map((t, i) => (new Date(t.date) - new Date(list[i].date)) / 864e5);
    const monthly = gaps.every((g) => g >= 20 && g <= 40);
    const isSubCat = list[0].categoryId === 'subscriptions' || list[0].categoryId === 'communication';
    if (similar && (monthly || isSubCat)) subs.push({ key: k, merchant: list[list.length - 1].merchant, monthly: avg, yearly: avg * 12, last: list[list.length - 1].date, count: list.length, categoryId: list[0].categoryId });
  }
  return subs.sort((a, b) => b.monthly - a.monthly);
}

/** Будущая стоимость регулярных взносов */
export function projectCapital({ start = 0, monthly = 0, annualPct = 10, years = 10 }) {
  const i = annualPct / 100 / 12;
  const n = years * 12;
  const fvStart = start * Math.pow(1 + i, n);
  const fvMonthly = i ? monthly * ((Math.pow(1 + i, n) - 1) / i) : monthly * n;
  return { total: fvStart + fvMonthly, invested: start + monthly * n };
}

/** Главная функция рекомендаций. fmt — форматтер денег. */
export function buildInsights(data, fmt) {
  const out = [];
  const now = ym(new Date());
  const cur = monthStats(data, now);
  const prev3 = lastMonths(3, addMonths(now, -1)).map((k) => monthStats(data, k));
  const withData = prev3.filter((m) => m.count > 0);
  const avgExp = withData.length ? withData.reduce((s, m) => s + m.expense, 0) / withData.length : 0;
  const avgInc = withData.length ? withData.reduce((s, m) => s + m.income, 0) / withData.length : 0;
  const fc = forecast(data, now);
  const T = totals(data);
  const goal = (data.settings.savingsGoalPct || 20) / 100;

  // 1. Норма сбережений
  const ref = cur.income > 0 ? cur : withData[withData.length - 1];
  if (ref && ref.income > 0) {
    const r = (ref.income - (ref === cur ? Math.max(cur.expense, fc.projected) : ref.expense)) / ref.income;
    const pct = Math.round(r * 100);
    if (r < 0)
      out.push({ level: 'bad', icon: '🚨', title: 'Расходы больше доходов', text: `При текущем темпе вы потратите на ${fmt(-r * ref.income)} больше, чем заработали. Начните с категорий-лидеров ниже и отключите лишние подписки.`, score: 100 });
    else if (r < goal)
      out.push({ level: 'warn', icon: '🪫', title: `Сбережения ${pct}% — цель ${Math.round(goal * 100)}%`, text: `Чтобы откладывать ${Math.round(goal * 100)}% дохода, нужно сократить расходы примерно на ${fmt((goal - r) * ref.income)} в месяц. Совет: переводите эту сумму на накопительный счёт сразу в день зарплаты.`, score: 80 });
    else out.push({ level: 'good', icon: '🌱', title: `Отлично: сберегаете ${pct}% дохода`, text: `Это выше цели ${Math.round(goal * 100)}%. Свободные ${fmt(r * ref.income)} в месяц стоит направлять в подушку безопасности, а затем — в инвестиции.`, score: 30 });
  }

  // 2. Прогноз месяца
  if (cur.expense > 0 && avgExp > 0) {
    const diff = fc.projected - avgExp;
    if (diff > avgExp * 0.1)
      out.push({ level: 'warn', icon: '📈', title: `Прогноз расходов: ${fmt(fc.projected)}`, text: `Это на ${fmt(diff)} (${Math.round((diff / avgExp) * 100)}%) больше среднего за 3 месяца. Чтобы уложиться в среднее, тратьте не больше ${fmt(Math.max(0, (avgExp - cur.expense) / Math.max(1, fc.days - fc.passed)))} в день до конца месяца.`, score: 70 });
    else if (diff < -avgExp * 0.1)
      out.push({ level: 'good', icon: '🎯', title: 'Тратите меньше обычного', text: `Прогноз ${fmt(fc.projected)} — на ${fmt(-diff)} ниже среднего. Переведите разницу в накопления, пока она не «растворилась».`, score: 25 });
  }

  // 3. Рост категорий — сравниваем с теми же днями прошлых месяцев
  if (withData.length) {
    const upTo = prev3.filter((m) => m.count > 0).map((m) => monthStatsUpTo(data, m.key, fc.passed));
    for (const [cat, v] of Object.entries(cur.byCat)) {
      const avgSame = upTo.reduce((s, m) => s + (m.byCat[cat] || 0), 0) / upTo.length;
      const avgFull = withData.reduce((s, m) => s + (m.byCat[cat] || 0), 0) / withData.length;
      const threshold = Math.max(avgInc * 0.02, avgExp * 0.03);
      if (avgSame > 0 && v > avgSame * 1.3 && v - avgSame > threshold) {
        const c = data.categories.find((x) => x.id === cat);
        out.push({ level: 'warn', icon: c?.icon || '📊', title: `${c?.name || cat}: +${Math.round((v / avgSame - 1) * 100)}%`, text: `На эту дату потрачено ${fmt(v)}, а обычно к ${fc.passed}-му числу — ${fmt(avgSame)} (за весь месяц обычно ${fmt(avgFull)}). Поставьте лимит на категорию в настройках.`, score: 60 + Math.min(20, (v - avgSame) / (threshold || 1)) });
      }
    }
  }

  // 4. Бюджеты
  for (const c of alive(data.categories)) {
    if (!c.budget || c.kind !== 'expense') continue;
    const v = cur.byCat[c.id] || 0;
    if (v > c.budget) out.push({ level: 'bad', icon: c.icon, title: `Лимит «${c.name}» превышен`, text: `Потрачено ${fmt(v)} из ${fmt(c.budget)} (+${fmt(v - c.budget)}).`, score: 85 });
    else if (v > c.budget * 0.8) out.push({ level: 'warn', icon: c.icon, title: `«${c.name}»: ${Math.round((v / c.budget) * 100)}% лимита`, text: `Осталось ${fmt(c.budget - v)} до конца месяца.`, score: 65 });
  }

  // 5. Подписки
  const subs = detectSubscriptions(data);
  if (subs.length) {
    const m = subs.reduce((s, x) => s + x.monthly, 0);
    out.push({ level: 'info', icon: '🔁', title: `Регулярные платежи: ${fmt(m)}/мес`, text: `${subs.length} шт. — ${fmt(m * 12)} в год. Проверьте, всеми ли вы пользуетесь: ${subs.slice(0, 4).map((s) => s.merchant).join(', ')}.`, score: 50 });
  }

  // 6. Мелкие траты (эффект латте)
  if (cur.tx.length >= 8) {
    const thr = Math.max(100, (avgInc || cur.income || avgExp * 1.2) * 0.01);
    const small = cur.tx.filter((t) => t.type === 'expense' && toBase(data, t.amount, t.currency) <= thr);
    const sum = small.reduce((s, t) => s + toBase(data, t.amount, t.currency), 0);
    if (small.length >= 10 && sum > cur.expense * 0.08)
      out.push({ level: 'info', icon: '☕️', title: `${small.length} мелких покупок на ${fmt(sum)}`, text: `Покупки до ${fmt(thr)} — это ${Math.round((sum / cur.expense) * 100)}% расходов месяца. Сократив их вдвое, за год сохраните около ${fmt((sum / Math.max(1, fc.passed)) * 365 * 0.5)}.`, score: 45 });
  }

  // 7. Подушка безопасности
  const monthlyNeed = avgExp || fc.projected;
  if (monthlyNeed > 0) {
    const months = T.liquid / monthlyNeed;
    if (months < 3)
      out.push({ level: months < 1 ? 'bad' : 'warn', icon: '🛟', title: `Подушка: ${months.toFixed(1)} мес. расходов`, text: `Рекомендуется 3–6 месяцев (${fmt(monthlyNeed * 3)}–${fmt(monthlyNeed * 6)}). Пока подушки нет, не стоит брать новые кредиты и рисковать в инвестициях.`, score: 75 });
    else if (months >= 6) {
      const excess = T.liquid - monthlyNeed * 6;
      const dep = (data.settings.depositRate || 14) / 100;
      out.push({ level: 'good', icon: '🛟', title: `Подушка: ${months.toFixed(1)} мес. — надёжно`, text: excess > monthlyNeed ? `Сверх 6 месяцев у вас ${fmt(excess)}. На вкладе под ${Math.round(dep * 100)}% это дало бы ~${fmt(excess * dep)} в год — пусть деньги работают.` : 'Подушка сформирована. Следующий шаг — регулярные инвестиции.', score: 35 });
    }
  }

  // 9. Долги
  const today = localDay(new Date());
  const debts = alive(data.debts).filter((d) => !d.closed);
  const overdueMine = debts.filter((d) => d.direction === 'i_owe' && d.due && d.due < today);
  const overdueTheirs = debts.filter((d) => d.direction === 'owed_to_me' && d.due && d.due < today);
  if (overdueMine.length)
    out.push({ level: 'bad', icon: '⏰', title: `Просрочено долгов: ${overdueMine.length}`, text: `Вы должны ${overdueMine.map((d) => `${d.person} (${fmt(toBase(data, debtLeft(d), d.currency))})`).join(', ')}. Закройте их в первую очередь — это сохраняет репутацию и нервы.`, score: 90 });
  if (T.owedToMe > 0)
    out.push({ level: overdueTheirs.length ? 'warn' : 'info', icon: '🤝', title: `Вам должны ${fmt(T.owedToMe)}`, text: overdueTheirs.length ? `Срок вышел: ${overdueTheirs.map((d) => d.person).join(', ')}. Напомните сегодня — вежливо и с конкретной датой.` : 'Это ваши деньги, которые сейчас не работают. Договоритесь о датах возврата и внесите их в карточку долга.', score: overdueTheirs.length ? 68 : 40 });

  // 10. Дорогие кредиты
  const dep = data.settings.depositRate || 14;
  for (const l of alive(data.assets).filter((a) => ASSET_TYPES[a.type]?.liability && Number(a.rate) > dep)) {
    out.push({ level: 'warn', icon: '💳', title: `${l.name}: ${l.rate}% годовых`, text: `Ставка выше доходности вклада (${dep}%). Каждый рубль досрочного погашения «приносит» ${l.rate}% без риска — выгоднее любых накоплений после подушки.`, score: 72 });
  }

  // 11. 50/30/20
  const base = cur.income > 0 ? cur : withData[withData.length - 1];
  if (base && base.income > 0 && base.expense > 0) {
    const g = { need: 0, want: 0, save: 0 };
    for (const [cat, v] of Object.entries(base.byCat)) {
      const c = data.categories.find((x) => x.id === cat);
      g[c?.group || 'want'] += v;
    }
    const wantPct = g.want / base.income;
    if (wantPct > 0.35)
      out.push({ level: 'info', icon: '⚖️', title: `Желания — ${Math.round(wantPct * 100)}% дохода`, text: `По правилу 50/30/20 на «хотелки» стоит тратить до 30%. Разница — ${fmt((wantPct - 0.3) * base.income)} в месяц, которые могли бы идти в капитал.`, score: 55 });
  }

  // 12. Источники дохода
  const inc3 = lastMonths(3).map((k) => monthStats(data, k));
  const incTx = inc3.flatMap((m) => m.tx.filter((t) => t.type === 'income'));
  if (incTx.length) {
    const byCat = {};
    for (const t of incTx) byCat[t.categoryId || 'income_other'] = (byCat[t.categoryId || 'income_other'] || 0) + toBase(data, t.amount, t.currency);
    const total = Object.values(byCat).reduce((a, b) => a + b, 0);
    const top = Math.max(...Object.values(byCat));
    if (total > 0 && top / total > 0.85)
      out.push({ level: 'info', icon: '🧩', title: 'Один источник дохода', text: `${Math.round((top / total) * 100)}% денег приходит из одного места. Второй источник (подработка по вашей профессии, проценты по вкладу, дивиденды) снижает риск и ускоряет рост капитала.`, score: 42 });
    const firstInc = inc3[0].income;
    const lastInc = inc3[2].income || inc3[1].income;
    if (firstInc > 0 && lastInc > firstInc * 1.1) out.push({ level: 'good', icon: '🚀', title: `Доход растёт: +${Math.round((lastInc / firstInc - 1) * 100)}%`, text: 'Главное правило — не повышать расходы вместе с доходом. Половину прироста сразу направляйте в накопления.', score: 28 });
  }

  // 13. Топ-продавец
  const topM = Object.entries(cur.byMerchant).sort((a, b) => b[1] - a[1])[0];
  if (topM && cur.expense > 0 && topM[1] / cur.expense > 0.15)
    out.push({ level: 'info', icon: '🏷️', title: `Больше всего — в «${topM[0]}»`, text: `${fmt(topM[1])} за месяц (${Math.round((topM[1] / cur.expense) * 100)}% расходов). Проверьте кэшбэк-категории банка для этого магазина.`, score: 38 });

  // 14. Будни vs выходные
  const wk = { we: 0, wd: 0, weD: new Set(), wdD: new Set() };
  for (const t of lastMonths(2).flatMap((k) => monthStats(data, k).tx)) {
    if (t.type !== 'expense') continue;
    const d = new Date(t.date);
    const day = d.getDay();
    const v = toBase(data, t.amount, t.currency);
    if (day === 0 || day === 6) {
      wk.we += v;
      wk.weD.add(d.toDateString());
    } else {
      wk.wd += v;
      wk.wdD.add(d.toDateString());
    }
  }
  if (wk.weD.size >= 3 && wk.wdD.size >= 6) {
    const a = wk.we / wk.weD.size;
    const b = wk.wd / wk.wdD.size;
    if (a > b * 1.6) out.push({ level: 'info', icon: '🗓️', title: `В выходные тратите в ${(a / b).toFixed(1)}× больше`, text: `${fmt(a)} в выходной день против ${fmt(b)} в будний. Планируйте выходные заранее с фиксированной суммой.`, score: 36 });
  }

  // 15. Капитал: перспектива
  const monthlySave = Math.max(0, (avgInc || cur.income) - (avgExp || fc.projected));
  if (monthlySave > 0) {
    const p = projectCapital({ start: Math.max(0, T.netWorth), monthly: monthlySave, annualPct: data.settings.investReturn || 10, years: 10 });
    out.push({ level: 'good', icon: '🏔️', title: `Через 10 лет: ${fmt(p.total)}`, text: `Если инвестировать текущие сбережения (${fmt(monthlySave)}/мес) под ${data.settings.investReturn || 10}% годовых. Из них ${fmt(p.total - p.invested)} — доход от сложного процента.`, score: 20 });
  }

  if (!flowTx(data).length)
    out.push({ level: 'info', icon: '👋', title: 'Добавьте первые операции', text: 'Настройте автоматику iPhone (Настройки → Автоматизация) или внесите операции вручную — рекомендации появятся сами.', score: 99 });

  return out.sort((a, b) => b.score - a.score);
}

/** Текстовый отчёт для анализа в Claude */
export function buildReport(data, fmt) {
  const T = totals(data);
  const months = lastMonths(6);
  const cats = Object.fromEntries(data.categories.map((c) => [c.id, c.name]));
  const lines = [];
  lines.push(`# Финансовый отчёт (${new Date().toLocaleDateString('ru-RU')}), валюта: ${data.settings.baseCurrency}`);
  lines.push(`\n## Капитал\n- Чистый капитал: ${fmt(T.netWorth)}\n- Счета: ${fmt(T.accounts)}\n- Активы: ${fmt(T.assets)}\n- Обязательства (кредиты): ${fmt(T.liabilities)}\n- Мне должны: ${fmt(T.owedToMe)}\n- Я должен: ${fmt(T.iOwe)}`);
  lines.push('\n## По месяцам\n| Месяц | Доходы | Расходы | Сбережения |\n|---|---|---|---|');
  for (const k of months) {
    const s = monthStats(data, k);
    lines.push(`| ${k} | ${Math.round(s.income)} | ${Math.round(s.expense)} | ${s.savingsRate == null ? '—' : Math.round(s.savingsRate * 100) + '%'} |`);
  }
  const r = rangeStats(data, months.slice(-3));
  lines.push('\n## Расходы по категориям (3 мес)');
  for (const [c, v] of Object.entries(r.byCat).sort((a, b) => b[1] - a[1])) lines.push(`- ${cats[c] || c}: ${Math.round(v)}`);
  lines.push('\n## Топ продавцов (3 мес)');
  for (const [m, v] of Object.entries(r.byMerchant).sort((a, b) => b[1] - a[1]).slice(0, 15)) lines.push(`- ${m}: ${Math.round(v)}`);
  lines.push('\n## Долги');
  for (const d of alive(data.debts).filter((x) => !x.closed)) lines.push(`- ${d.direction === 'owed_to_me' ? 'Мне должен' : 'Я должен'} ${d.person}: ${debtLeft(d)} ${d.currency}${d.due ? `, срок ${d.due}` : ''}`);
  lines.push('\n## Активы и обязательства');
  for (const a of alive(data.assets)) lines.push(`- ${ASSET_TYPES[a.type]?.name || a.type} «${a.name}»: ${a.value} ${a.currency}${a.rate ? `, ставка ${a.rate}%` : ''}`);
  lines.push('\n## Подписки');
  for (const s of detectSubscriptions(data)) lines.push(`- ${s.merchant}: ~${Math.round(s.monthly)}/мес`);
  lines.push('\n## Операции за 90 дней (дата;тип;сумма;валюта;категория;продавец;заметка)');
  const since = Date.now() - 90 * 864e5;
  for (const t of data.transactions.filter((t) => !t.deleted && new Date(t.date).getTime() >= since).sort((a, b) => new Date(a.date) - new Date(b.date)))
    lines.push([localDay(t.date), t.type, t.amount, t.currency, cats[t.categoryId] || '', (t.merchant || '').replace(/;/g, ','), (t.note || '').replace(/;/g, ',')].join(';'));
  lines.push('\nПроанализируй мои финансы: на что уходит больше всего, где можно сэкономить, как увеличить доход и капитал. Дай конкретный план на 3 месяца.');
  return lines.join('\n');
}
