import { createCloud, encode, decode, split } from '../js/cloud.js';
import { defaultData, upsert, softDelete } from '../js/store.js';
import assert from 'node:assert/strict';

function fakeKV() {
  const m = new Map();
  let sets = 0;
  return {
    m, get sets() { return sets; }, failAfter: Infinity,
    async get(k) { return m.get(k) || ''; },
    async getMany(ks) { return Object.fromEntries(ks.map((k) => [k, m.get(k) || ''])); },
    async set(k, v) {
      assert.ok(v.length <= 4096, 'значение длиннее лимита Telegram');
      assert.match(k, /^[A-Za-z0-9_-]{1,128}$/);
      if (++sets > this.failAfter) throw new Error('обрыв');
      m.set(k, v);
    },
    async remove(ks) { ks.forEach((k) => m.delete(k)); },
    async keys() { return [...m.keys()]; },
  };
}
const cache = () => { let v; return { load: async () => v, save: async (x) => { v = structuredClone(x); } }; };
const tx = (id, date, amount = 100) => ({ id, type: 'expense', amount, currency: 'RUB', accountId: 'acc_card', categoryId: 'cafe', date, merchant: 'Кофейня №' + id, note: '', source: 'manual', updatedAt: new Date().toISOString() });
const ids = (d) => d.transactions.filter((t) => !t.deleted).map((t) => t.id).sort().join();
const tick = () => new Promise((r) => setTimeout(r, 5));
const T = {
  async 'кодирование'() {
    const s = 'Привет 👋 '.repeat(5000);
    const e = await encode(s);
    assert.equal(await decode(e), s);
    assert.ok(e.length < s.length / 10);
  },
  async 'новое устройство получает всё, повторный вызов ничего не пишет'() {
    const kv = fakeKV(), A = createCloud(kv, cache()), B = createCloud(kv, cache());
    const a = { ...defaultData(), epoch: '1' };
    for (let i = 0; i < 1500; i++) a.transactions.push(tx('x' + i, `2026-${String((i % 12) + 1).padStart(2, '0')}-05T10:00:00.000Z`, i + 1));
    await A.sync(a);
    assert.ok(kv.m.size < 60, 'ключей: ' + kv.m.size);
    const n = kv.sets;
    assert.equal((await A.sync(a)).wrote, 0);
    assert.equal(kv.sets, n);
    const r = await B.sync(defaultData(), { fresh: true });
    assert.equal(r.data.transactions.length, 1500);
    assert.deepEqual(split(r.data), split(a));
    assert.equal(r.wrote, 0);
  },
  async 'пустое облако на новом устройстве'() {
    const r = await createCloud(fakeKV(), cache()).sync(defaultData(), { fresh: true });
    assert.equal(r.empty, true);
  },
  async 'два устройства: правки, удаление, перенос месяца'() {
    const kv = fakeKV(), A = createCloud(kv, cache()), B = createCloud(kv, cache());
    let a = { ...defaultData(), epoch: '1', transactions: [tx('1', '2026-11-05T10:00:00Z'), tx('2', '2026-12-05T10:00:00Z')] };
    await A.sync(a);
    let b = (await B.sync(defaultData(), { fresh: true })).data;
    await tick();
    b.transactions.push(tx('3', '2026-12-06T10:00:00Z'));
    softDelete(b.transactions, '1');
    upsert(a.transactions, { ...a.transactions[1], date: '2026-10-01T10:00:00Z', amount: 777 });
    a.transactions.push(tx('4', '2026-12-07T10:00:00Z'));
    b = (await B.sync(b)).data;
    let r = await A.sync(a);
    assert.equal(r.changed, true);
    a = r.data;
    b = (await B.sync(b)).data;
    assert.equal(ids(a), '2,3,4');
    assert.deepEqual(split(a), split(b));
    assert.equal(b.transactions.find((t) => t.id === '2').amount, 777);
    assert.equal((await A.sync(a)).wrote + (await B.sync(b)).wrote, 0);
  },
  async 'обрыв посреди записи не портит копию'() {
    const kv = fakeKV(), A = createCloud(kv, cache());
    const a = { ...defaultData(), epoch: '1', transactions: [tx('1', '2026-11-05T10:00:00Z')] };
    await A.sync(a);
    a.transactions.push(tx('2', '2026-11-06T10:00:00Z'), tx('3', '2026-12-06T10:00:00Z'));
    kv.failAfter = kv.sets + 1;
    await assert.rejects(A.sync(a), /обрыв/);
    kv.failAfter = Infinity;
    assert.equal(ids((await createCloud(kv, cache()).sync(defaultData(), { fresh: true })).data), '1');
    await A.sync(a);
    assert.equal(ids((await createCloud(kv, cache()).sync(defaultData(), { fresh: true })).data), '1,2,3');
  },
  async '«начать заново» на одном устройстве не возвращает старое со второго'() {
    const kv = fakeKV(), A = createCloud(kv, cache()), B = createCloud(kv, cache());
    let a = { ...defaultData(), epoch: '1', transactions: [tx('1', '2026-11-05T10:00:00Z')] };
    await A.sync(a);
    const b = (await B.sync(defaultData(), { fresh: true })).data;
    a = { ...defaultData(), epoch: '2', transactions: [tx('9', '2026-12-05T10:00:00Z')] };
    await A.sync(a);
    const r = await B.sync(b);
    assert.equal(r.changed, true);
    assert.equal(ids(r.data), '9');
    await A.wipe('3');
    assert.equal(kv.m.size, 1);
    const w = await B.sync(r.data);
    assert.equal(w.data, null);
    assert.equal(w.empty, true);
  },
  async 'повреждённая часть восстанавливается со своего устройства'() {
    const kv = fakeKV(), A = createCloud(kv, cache()), B = createCloud(kv, cache());
    const a = { ...defaultData(), epoch: '1', transactions: [tx('1', '2026-11-05T10:00:00Z')] };
    await A.sync(a);
    const b = structuredClone(a);
    for (const k of kv.m.keys()) if (k.startsWith('t2026')) kv.m.delete(k);
    await B.sync(b);
    assert.equal(ids((await createCloud(kv, cache()).sync(defaultData(), { fresh: true })).data), '1');
  },
  async 'сборка мусора'() {
    const kv = fakeKV(), A = createCloud(kv, cache());
    await A.sync({ ...defaultData(), epoch: '1' });
    const old = (Date.now() - 2 * 864e5).toString(36), now = Date.now().toString(36);
    kv.m.set(`t202601_${old}abc_0`, 'x');
    kv.m.set(`t202601_${now}abc_0`, 'x');
    kv.m.set('bot', 'x');
    assert.equal(await A.gc(), 1);
    assert.ok(kv.m.has('bot') && kv.m.has(`t202601_${now}abc_0`));
  },
};
let fail = 0;
for (const [n, f] of Object.entries(T)) {
  try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n', e); }
}
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
