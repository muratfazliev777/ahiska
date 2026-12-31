// Синхронизация с облаком Telegram (CloudStorage: до 1024 ключей по 4096 символов на пользователя).
//
// Данные разбиты на части: «core» (счета, долги, активы, настройки…) и «tГГГГММ» (операции за месяц).
// Каждая часть сжимается и режется на куски. Сначала пишутся новые куски, и только потом «оглавление» m —
// поэтому обрыв связи посреди записи не портит сохранённую копию.
//
// Оглавление: "1|эпоха|core.k3x9.2,t202612.a1b2.1"  →  часть . версия . число кусков

import { mergeData } from './store.js';

const CHUNK = 4000;
const MANIFEST = 'm';
const LISTS = ['accounts', 'categories', 'debts', 'assets', 'goals', 'rules'];

// ---------- кодирование --------------------------------------------------------
const toB64 = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function encode(text) {
  const raw = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') return 'r' + toB64(raw);
  return 'z' + toB64(await pipe(raw, new CompressionStream('gzip')));
}
export async function decode(s) {
  const bytes = fromB64(s.slice(1));
  return new TextDecoder().decode(s[0] === 'z' ? await pipe(bytes, new DecompressionStream('gzip')) : bytes);
}

// JSON с постоянным порядком ключей — чтобы одинаковые данные давали одинаковый текст
export function stable(v) {
  if (Array.isArray(v)) return `[${v.map((x) => stable(x === undefined ? null : x)).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
function hash(s) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = (Math.imul(b, 33) + c) | 0;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// ---------- части ---------------------------------------------------------------
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
export function split(data) {
  const core = { schema: data.schema, epoch: data.epoch || '', settings: data.settings, snapshots: data.snapshots, inbox: data.inbox };
  for (const k of LISTS) core[k] = [...data[k]].sort(byId);
  const parts = { core: stable(core) };
  const months = {};
  for (const t of data.transactions) (months['t' + String(t.date || '').slice(0, 7).replace('-', '')] ||= []).push(t);
  for (const [k, list] of Object.entries(months)) parts[k] = stable(list.sort(byId));
  return parts;
}
function join(parts) {
  const data = { ...parts.core, transactions: [] };
  // операцию могли перенести в другой месяц — тогда она встречается дважды, берём свежую
  const seen = new Map();
  for (const [k, list] of Object.entries(parts)) {
    if (k === 'core') continue;
    for (const t of list) {
      const p = seen.get(t.id);
      if (!p || (t.updatedAt || '') > (p.updatedAt || '')) seen.set(t.id, t);
    }
  }
  data.transactions = [...seen.values()];
  return data;
}

const parseManifest = (s) => {
  const [v, epoch = '', list = ''] = String(s || '').split('|');
  if (v !== '1') return null;
  const parts = {};
  for (const x of list.split(',').filter(Boolean)) {
    const [name, gen, n] = x.split('.');
    parts[name] = { gen, n: Number(n) };
  }
  return { epoch, parts };
};
const printManifest = (m) => `1|${m.epoch}|${Object.entries(m.parts).map(([k, p]) => `${k}.${p.gen}.${p.n}`).join(',')}`;
const chunkKeys = (name, p) => Array.from({ length: p.n }, (_, i) => `${name}_${p.gen}_${i}`);

/**
 * @param kv     хранилище {get, getMany, set, remove, keys}
 * @param cache  {load():Promise<obj|undefined>, save(obj)} — что уже лежит в облаке (на этом устройстве)
 */
export function createCloud(kv, cache) {
  let known = null; // { manifest: string, hashes: {часть: хэш} }
  const loadKnown = async () => (known ||= (await cache.load()) || { manifest: '', hashes: {} });

  async function pullParts(m, names) {
    const keys = names.flatMap((n) => chunkKeys(n, m.parts[n]));
    const got = {};
    for (let i = 0; i < keys.length; i += 25) Object.assign(got, await kv.getMany(keys.slice(i, i + 25)));
    const out = {};
    const lost = [];
    for (const n of names) {
      const ks = chunkKeys(n, m.parts[n]);
      try {
        if (ks.some((k) => !got[k])) throw new Error('нет куска');
        out[n] = await decode(ks.map((k) => got[k]).join(''));
        JSON.parse(out[n]);
      } catch {
        delete out[n];
        lost.push(n);
      }
    }
    return { out, lost };
  }

  // Куски пропали: либо другое устройство только что записало новую версию (тогда начинаем заново),
  // либо копия повреждена (тогда эту часть перезапишем со своего устройства).
  class Retry extends Error {}
  async function pull(m, names, text) {
    const r = await pullParts(m, names);
    if (r.lost.length && (await kv.get(MANIFEST)) !== text) throw new Retry('Облако обновляется другим устройством');
    return r;
  }

  const api = {
    async sync(local, opts = {}) {
      for (let i = 0; ; i++) {
        try {
          return await this.once(local, opts);
        } catch (e) {
          if (!(e instanceof Retry) || i >= 3) throw e;
        }
      }
    },

    /**
     * Полный цикл: забрать чужие изменения, слить, записать свои.
     * @returns {{data, changed:boolean, wrote:number, empty:boolean}} changed — локальные данные нужно заменить на data
     */
    async once(local, { fresh = false } = {}) {
      const k = await loadKnown();
      const text = (await kv.get(MANIFEST)) || '';
      const remote = parseManifest(text);
      let data = local;
      let changed = false;
      const hashes = { ...k.hashes };

      if (remote && (text !== k.manifest || fresh)) {
        const names = Object.keys(remote.parts);
        const localEpoch = local?.epoch || '';
        if (fresh || remote.epoch > localEpoch) {
          // новое устройство либо данные были начаты заново на другом — берём облако целиком
          if (!names.length) {
            await cache.save((known = { manifest: text, hashes: {} }));
            return { data: null, changed: !fresh, wrote: 0, empty: true, epoch: remote.epoch };
          }
          const { out: parts, lost } = await pull(remote, names, text);
          if (lost.includes('core')) throw new Error('Копия в облаке повреждена');
          data = join(Object.fromEntries(Object.keys(parts).map((n) => [n, JSON.parse(parts[n])])));
          changed = true;
          for (const n of Object.keys(hashes)) delete hashes[n];
          for (const n of Object.keys(parts)) hashes[n] = hash(parts[n]);
        } else if (remote.epoch === localEpoch) {
          const old = parseManifest(k.manifest);
          const diff = names.filter((n) => old?.parts[n]?.gen !== remote.parts[n].gen || !hashes[n]);
          if (diff.length) {
            const { out: parts, lost } = await pull(remote, diff, text);
            for (const n of lost) delete hashes[n];
            for (const n of Object.keys(parts)) hashes[n] = hash(parts[n]);
            const before = split(local);
            const incoming = join({ core: JSON.parse(before.core), ...Object.fromEntries(Object.entries(parts).map(([n, v]) => [n, JSON.parse(v)])) });
            data = { ...mergeData(local, incoming), epoch: localEpoch };
            const after = split(data);
            changed = Object.keys({ ...before, ...after }).some((n) => before[n] !== after[n]);
          }
        }
        // remote.epoch < localEpoch: здесь начали заново — облако будет перезаписано
      } else if (!remote && fresh) {
        return { data: null, changed: false, wrote: 0, empty: true };
      }

      // запись отличающихся частей
      const parts = split(data);
      const base = remote || { epoch: '', parts: {} };
      const next = { epoch: data.epoch || '', parts: {} };
      const garbage = [];
      let wrote = 0;
      for (const [name, str] of Object.entries(parts)) {
        const h = hash(str);
        if (base.parts[name] && hashes[name] === h) {
          next.parts[name] = base.parts[name];
          continue;
        }
        const enc = await encode(str);
        const chunks = enc.match(new RegExp(`.{1,${CHUNK}}`, 'g'));
        const p = { gen: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), n: chunks.length };
        const keys = chunkKeys(name, p);
        for (let i = 0; i < chunks.length; i += 6) await Promise.all(chunks.slice(i, i + 6).map((c, j) => kv.set(keys[i + j], c)));
        if (base.parts[name]) garbage.push(...chunkKeys(name, base.parts[name]));
        next.parts[name] = p;
        hashes[name] = h;
        wrote++;
      }
      for (const name of Object.keys(base.parts)) if (!next.parts[name]) {
        garbage.push(...chunkKeys(name, base.parts[name]));
        delete hashes[name];
        wrote++;
      }
      let manifest = text;
      if (wrote) {
        manifest = printManifest(next);
        await kv.set(MANIFEST, manifest);
      }
      await cache.save((known = { manifest, hashes }));
      if (garbage.length) for (let i = 0; i < garbage.length; i += 100) await kv.remove(garbage.slice(i, i + 100)).catch(() => {});
      return { data, changed, wrote, empty: false };
    },

    /** Стереть всё; остаётся отметка, чтобы другие устройства не вернули старые данные. */
    async wipe(epoch) {
      const manifest = `1|${epoch}|`;
      await kv.set(MANIFEST, manifest);
      const keys = (await kv.keys()).filter((k) => /^(core|t\d*)_/.test(k));
      for (let i = 0; i < keys.length; i += 100) await kv.remove(keys.slice(i, i + 100));
      await cache.save((known = { manifest, hashes: {} }));
    },

    /** Убрать осиротевшие куски от прерванных записей (старше суток, чтобы не задеть чужую запись). */
    async gc() {
      const text = await kv.get(MANIFEST);
      const m = parseManifest(text);
      if (!m) return 0;
      const live = new Set(Object.entries(m.parts).flatMap(([n, p]) => chunkKeys(n, p)));
      const old = (await kv.keys()).filter((k) => {
        const g = k.match(/^(?:core|t\d*)_([0-9a-z]{8})[0-9a-z]*_\d+$/);
        return g && !live.has(k) && Date.now() - parseInt(g[1], 36) > 864e5;
      });
      for (let i = 0; i < old.length; i += 100) await kv.remove(old.slice(i, i + 100));
      return old.length;
    },
  };
  return api;
}
