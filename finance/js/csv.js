// Импорт банковских выписок CSV с автоопределением колонок.
import { uid, nowISO } from './store.js';
import { parseNumber, currencyCode } from './parser.js';

export function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const firstLine = text.split(/\r?\n/).find((l) => l.trim()) || '';
  const delim = [';', ',', '\t'].map((d) => [d, firstLine.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  if (rows.length < 2) throw new Error('В файле нет строк с данными');
  return rows;
}

function parseDate(s) {
  if (!s) return null;
  s = s.trim();
  let m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(y, m[2] - 1, m[1], m[4] || 12, m[5] || 0, m[6] || 0);
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (m) return new Date(m[1], m[2] - 1, m[3], m[4] || 12, m[5] || 0, m[6] || 0);
  const d = new Date(s);
  return isNaN(d) ? null : d;
}

const find = (headers, re) => headers.findIndex((h) => re.test(h));

export function csvToTransactions(rows, { accountId, data, guess }) {
  // ищем строку заголовков среди первых 15
  let hi = rows.findIndex((r, i) => i < 15 && r.some((c) => /дата|date/i.test(c)) && r.some((c) => /сумм|amount|расход|приход|списан|зачисл/i.test(c)));
  if (hi < 0) hi = 0;
  const H = rows[hi].map((h) => h.trim().toLowerCase());
  const iDate = find(H, /дата операции|^дата$|date|дата/);
  let iAmt = find(H, /сумма операции$|^сумма$|amount|сумма в валюте счета|сумма платежа|сумма/);
  const iOut = find(H, /расход|списани|debit|withdraw/);
  const iIn = find(H, /приход|зачислени|поступлени|credit|deposit/);
  const iDesc = find(H, /описание|назначение|description|merchant|получатель|контрагент|место|details|комментарий/);
  const iCat = find(H, /категори|category|mcc/);
  const iCur = find(H, /валюта|currency/);
  const iStatus = find(H, /статус|status/);
  if (iDate < 0 || (iAmt < 0 && iOut < 0 && iIn < 0)) throw new Error('Не нашёл колонки «Дата» и «Сумма». Проверьте формат выписки.');
  const out = [];
  for (const r of rows.slice(hi + 1)) {
    if (iStatus >= 0 && /fail|отказ|отклон/i.test(r[iStatus] || '')) continue;
    const date = parseDate(r[iDate]);
    if (!date) continue;
    let amount, type;
    if (iAmt >= 0 && (r[iAmt] || '').trim()) {
      const raw = r[iAmt].trim();
      amount = parseNumber(raw.replace(/[^\d.,\s\-−+]/g, ''));
      type = /^[-−]/.test(raw) ? 'expense' : /^\+/.test(raw) ? 'income' : null;
    }
    if ((amount == null || !isFinite(amount) || !amount) && (iOut >= 0 || iIn >= 0)) {
      const o = parseNumber((r[iOut] || '').replace(/[^\d.,\s]/g, ''));
      const n = parseNumber((r[iIn] || '').replace(/[^\d.,\s]/g, ''));
      if (o > 0) { amount = o; type = 'expense'; }
      else if (n > 0) { amount = n; type = 'income'; }
    }
    if (!(amount > 0)) continue;
    const desc = iDesc >= 0 ? (r[iDesc] || '').trim() : '';
    const catText = iCat >= 0 ? (r[iCat] || '').trim() : '';
    if (!type) type = /пополн|зачисл|поступ|зарплат|возврат|кэшб|cashback/i.test(`${desc} ${catText}`) ? 'income' : 'expense';
    const t = {
      id: uid(),
      type,
      amount: Math.round(amount * 100) / 100,
      currency: currencyCode(iCur >= 0 ? r[iCur] : '', data.settings.baseCurrency),
      accountId,
      date: date.toISOString(),
      merchant: desc.slice(0, 60),
      note: catText && !/^\d+$/.test(catText) ? catText : '',
      source: 'import',
      updatedAt: nowISO(),
    };
    t.categoryId = guess({ ...t, raw: catText });
    out.push(t);
  }
  return out;
}
