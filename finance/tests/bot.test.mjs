import { connect, collect, acknowledge, tokenMatches, sendFile, call } from '../js/bot.js';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const TOKEN = '123456789:' + 'A'.repeat(35), ME = 777;
// Мини-копия Bot API: общий счётчик номеров, как в настоящих личных чатах
function server() {
  const s = { id: 100, up: 1, msgs: new Map(), updates: [], log: [], fail429: 0 };
  s.user = (text, from = ME) => { const m = { message_id: ++s.id, from: { id: from }, chat: { id: from }, date: 1790000000 + s.id, text }; s.msgs.set(m.message_id, m); s.updates.push({ update_id: s.up++, message: m }); return m.message_id; };
  s.bot = (text, chat = ME) => { const m = { message_id: ++s.id, from: { id: 1, is_bot: true }, chat: { id: chat }, date: 1790000000 + s.id, text }; s.msgs.set(m.message_id, m); return m; };
  globalThis.fetch = async (url, { body }) => {
    const method = url.split('/').pop();
    const p = Object.fromEntries(body.entries());
    s.log.push(method);
    const ok = (result) => ({ json: async () => ({ ok: true, result }) });
    const err = (error_code, description) => ({ json: async () => ({ ok: false, error_code, description, parameters: { retry_after: 3 } }) });
    if (!url.includes(TOKEN)) return err(401, 'Unauthorized');
    const m = s.msgs.get(Number(p.message_id));
    switch (method) {
      case 'getMe': return ok({ username: 'aura_test_bot' });
      case 'getUpdates': { const o = Number(p.offset || 0); s.updates = s.updates.filter((u) => u.update_id >= o); return ok(s.updates.slice(0, 100)); }
      case 'sendMessage': case 'sendDocument': return ok(s.bot(p.text, Number(p.chat_id)));
      case 'deleteMessage': s.msgs.delete(Number(p.message_id)); return ok(true);
      case 'editMessageReplyMarkup': case 'editMessageText':
        if (s.fail429 > 0 && --s.fail429 === 0) return err(429, 'Too Many Requests');
        if (!m || m.chat.id !== Number(p.chat_id)) return err(400, 'Bad Request: message to edit not found');
        if (!m.from.is_bot) return err(400, "Bad Request: message can't be edited");
        if (p.text) m.text = p.text;
        return ok(m);
      case 'setMessageReaction': m.reaction = JSON.parse(p.reaction)[0].emoji; return ok(true);
      default: return ok(true);
    }
  };
  return s;
}
const T = {
  async 'сообщения пользователя и команды iPhone собираются один раз'() {
    const s = server();
    let cfg = await connect(TOKEN, ME, 'https://x/');
    assert.equal(cfg.username, 'aura_test_bot');
    s.user('350 кофе'); s.user('/start'); s.bot('wallet|₽99|KFC|Visa'); s.user('чужое 500', 888); s.bot('SMS Покупка 200р OZON');
    let r = await collect(cfg, 'https://x/');
    assert.deepEqual(r.items.map((i) => [i.text, i.from]), [['350 кофе', 'me'], ['wallet|₽99|KFC|Visa', 'bot'], ['SMS Покупка 200р OZON', 'bot']]);
    await acknowledge(r.cfg, r.items.map((i) => ({ ...i, ok: true, summary: 'ок' })));
    assert.equal([...s.msgs.values()].find((m) => m.text === '350 кофе').reaction, '👌');
    assert.equal([...s.msgs.values()].filter((m) => m.text === '✅ ок').length, 2);
    r = await collect(r.cfg, 'https://x/');
    assert.equal(r.items.length, 0);
    s.bot('quick|10|чай');
    assert.equal((await collect(r.cfg, 'https://x/')).items.length, 1);
  },
  async 'большой пропуск номеров находится ежедневной проверкой'() {
    const s = server();
    const cfg = await connect(TOKEN, ME, 'https://x/');
    s.id += 30;
    s.bot('quick|10|чай');
    assert.equal((await collect(cfg, 'https://x/')).items.length, 0);
    const r = await collect(cfg, 'https://x/', { probe: true });
    assert.equal(r.items.length, 1);
    assert.equal((await collect(r.cfg, 'https://x/')).items.length, 0);
  },
  async 'ограничение частоты: остальное дочитывается потом, ничего не теряется'() {
    const s = server();
    const cfg = await connect(TOKEN, ME, 'https://x/');
    for (let i = 1; i <= 12; i++) s.bot(`quick|${i}|чай`);
    s.fail429 = 8;
    const a = await collect(cfg, 'https://x/');
    const b = await collect(a.cfg, 'https://x/');
    const all = new Set([...a.items, ...b.items].map((i) => i.text));
    assert.equal(all.size, 12);
  },
  async 'файл не попадает во входящие'() {
    const s = server();
    let cfg = await connect(TOKEN, ME, 'https://x/');
    cfg = await sendFile(cfg, 'a.json', '{}', 'application/json');
    s.bot('quick|10|чай');
    assert.equal((await collect(cfg, 'https://x/')).items.length, 1);
  },
  async 'подпись initData'() {
    const p = { auth_date: '1790000000', query_id: 'AA', user: '{"id":777,"first_name":"Тест"}' };
    const key = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    const hash = crypto.createHmac('sha256', key).update(Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join('\n')).digest('hex');
    const init = new URLSearchParams({ ...p, hash }).toString();
    assert.equal(await tokenMatches(TOKEN, init), true);
    assert.equal(await tokenMatches('1' + TOKEN, init), false);
  },
  async 'неверный токен'() { server(); await assert.rejects(call('bad', 'getMe'), /Unauthorized/); },
};
let fail = 0;
for (const [n, f] of Object.entries(T)) { try { await f(); console.log('ok  ', n); } catch (e) { fail++; console.log('FAIL', n, '\n', e); } }
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
