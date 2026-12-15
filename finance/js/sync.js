// Синхронизация с приватным репозиторием GitHub.
//  • finance.json — все данные (их потом читает Claude для анализа)
//  • Issues — «входящие»: команды iPhone создают issue с текстом SMS / Wallet,
//    приложение разбирает их в операции и закрывает.

import { kvGet, kvSet, mergeData, nowISO } from './store.js';

const API = 'https://api.github.com';

export async function getSyncConfig() {
  return (await kvGet('sync')) || { owner: '', repo: 'finance-data', path: 'finance.json', token: '', lastSync: null, enabled: false };
}
export async function setSyncConfig(cfg) {
  await kvSet('sync', cfg);
}

async function gh(cfg, path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: opts.accept || 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
    cache: 'no-store',
  });
  if (!res.ok && res.status !== 404) {
    let msg = `GitHub ${res.status}`;
    try {
      const j = await res.json();
      if (j.message) msg += `: ${j.message}`;
    } catch {}
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return res;
}

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\n/g, ''));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export async function testConnection(cfg) {
  const r = await gh(cfg, `/repos/${cfg.owner}/${cfg.repo}`);
  if (r.status === 404) throw new Error('Репозиторий не найден или у токена нет к нему доступа');
  const j = await r.json();
  if (!j.private) throw new Error('Репозиторий публичный! Сделайте его приватным — иначе ваши финансы увидят все.');
  return j;
}

async function pullFile(cfg) {
  const r = await gh(cfg, `/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURIComponent(cfg.path)}`);
  if (r.status === 404) return { sha: null, data: null };
  const j = await r.json();
  let text;
  if (j.content) text = b64decode(j.content);
  else {
    // файл > 1 МБ — берём сырое содержимое
    const raw = await gh(cfg, `/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURIComponent(cfg.path)}`, { accept: 'application/vnd.github.raw+json' });
    text = await raw.text();
  }
  return { sha: j.sha, data: JSON.parse(text) };
}

async function pushFile(cfg, data, sha) {
  const body = {
    message: `sync ${new Date().toLocaleString('ru-RU')}`,
    content: b64encode(JSON.stringify(data, null, 1)),
    ...(sha ? { sha } : {}),
  };
  const r = await gh(cfg, `/repos/${cfg.owner}/${cfg.repo}/contents/${encodeURIComponent(cfg.path)}`, { method: 'PUT', body: JSON.stringify(body) });
  const j = await r.json();
  return j.content?.sha;
}

/** Открытые issue = непрочитанные уведомления из команд iPhone */
export async function fetchInbox(cfg) {
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const r = await gh(cfg, `/repos/${cfg.owner}/${cfg.repo}/issues?state=open&per_page=100&page=${page}&sort=created&direction=asc`);
    if (r.status === 404) break;
    const arr = await r.json();
    for (const it of arr) if (!it.pull_request) out.push({ number: it.number, title: it.title || '', body: it.body || '', created_at: it.created_at });
    if (arr.length < 100) break;
  }
  return out;
}
export async function closeIssue(cfg, number) {
  await gh(cfg, `/repos/${cfg.owner}/${cfg.repo}/issues/${number}`, { method: 'PATCH', body: JSON.stringify({ state: 'closed', state_reason: 'completed' }) });
}

/**
 * Полный цикл: забрать удалённые данные → слить → разобрать входящие → отправить.
 * @param {object} local текущие данные
 * @param {(data:object, items:any[])=>Promise<{added:number, closeList:number[]}>} processInbox
 */
export async function syncNow(local, processInbox) {
  const cfg = await getSyncConfig();
  if (!cfg.enabled || !cfg.token || !cfg.owner || !cfg.repo) return { skipped: true };
  let { sha, data: remote } = await pullFile(cfg);
  let merged = mergeData(local, remote);

  let added = 0;
  let toClose = [];
  try {
    const items = await fetchInbox(cfg);
    if (items.length) {
      const r = await processInbox(merged, items);
      added = r.added;
      toClose = r.closeList;
    }
  } catch (e) {
    console.warn('inbox', e);
  }

  try {
    await pushFile(cfg, merged, sha);
  } catch (e) {
    if (e.status === 409 || e.status === 422) {
      // кто-то успел записать — повторяем со свежей версией
      const again = await pullFile(cfg);
      merged = mergeData(merged, again.data);
      await pushFile(cfg, merged, again.sha);
    } else throw e;
  }
  for (const n of toClose) {
    try {
      await closeIssue(cfg, n);
    } catch (e) {
      console.warn('close', n, e);
    }
  }
  cfg.lastSync = nowISO();
  await setSyncConfig(cfg);
  return { merged, added };
}
