// Имитация GitHub API: проверяем полный цикл синхронизации и разбор «входящих».
import assert from 'node:assert/strict';
const mem = {};
globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => (mem[k] = v) };
globalThis.atob = (s) => Buffer.from(s, 'base64').toString('binary');
globalThis.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
let file = null, sha = 'sha0', closed = [];
const issues = [
  { number: 1, title: 'sms', body: 'Покупка 450р PYATEROCHKA Баланс: 12 340р', created_at: '2026-12-15T10:00:00Z' },
  { number: 2, title: 'wallet', body: 'wallet|₽1 234,00|Pyaterochka|Т-Банк *4455', created_at: '2026-12-15T11:00:00Z' },
  { number: 3, title: 'sms', body: 'Ваш код 1234', created_at: '2026-12-15T12:00:00Z' },
];
globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url); const m = opts.method || 'GET';
  const json = (o, s = 200) => ({ ok: s < 400, status: s, json: async () => o, text: async () => JSON.stringify(o) });
  if (u.pathname.endsWith('/contents/finance.json')) {
    if (m === 'GET') return file ? json({ sha, content: Buffer.from(file).toString('base64') }) : json({}, 404);
    const b = JSON.parse(opts.body);
    if (file && b.sha !== sha) return json({ message: 'conflict' }, 409);
    file = Buffer.from(b.content, 'base64').toString('utf8'); sha = 'sha' + Math.random();
    return json({ content: { sha } });
  }
  if (u.pathname.endsWith('/issues') && m === 'GET') return json(issues.filter((i) => !closed.includes(i.number)));
  if (/\/issues\/\d+$/.test(u.pathname) && m === 'PATCH') { closed.push(Number(u.pathname.split('/').pop())); return json({}); }
  return json({}, 404);
};
const { setSyncConfig, syncNow } = await import('../js/sync.js');
const { defaultData } = await import('../js/store.js');
const { parseNotification, guessCategory } = await import('../js/parser.js');
await setSyncConfig({ owner: 'me', repo: 'finance-data', path: 'finance.json', token: 't', enabled: true });
const local = defaultData('RUB');
const processInbox = async (data, items) => {
  let added = 0; const closeList = [];
  for (const it of items) {
    closeList.push(it.number); data.inbox.processed.push(it.number);
    const p = parseNotification(it.body, { hint: it.title });
    if (!p) { (data.inbox.failed ||= []).push({ id: String(it.number), text: it.body }); continue; }
    data.transactions.push({ id: 'i' + it.number, ...p, categoryId: guessCategory(p, [], data.categories), date: it.created_at, updatedAt: new Date().toISOString() });
    added++;
  }
  return { added, closeList };
};
const r = await syncNow(local, processInbox);
assert.equal(r.added, 2);
assert.deepEqual(closed.sort(), [1, 2, 3]);
const remote = JSON.parse(file);
assert.equal(remote.transactions.length, 2);
assert.equal(remote.inbox.failed.length, 1);
assert.ok(!file.includes('"token"'), 'токен не должен попадать в файл');
// второе устройство с другими данными — слияние без потерь
const other = defaultData('RUB');
other.transactions.push({ id: 'x', type: 'expense', amount: 100, date: '2026-12-15T13:00:00Z', updatedAt: new Date().toISOString() });
const r2 = await syncNow(other, async () => ({ added: 0, closeList: [] }));
assert.equal(JSON.parse(file).transactions.length, 3);
console.log('sync: all passed', r2.merged.transactions.map((t) => t.id));
