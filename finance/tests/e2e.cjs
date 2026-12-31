// Проверка в браузере: настоящий SDK Telegram + эмулятор клиента (облако, Face ID, «Назад», Bot API).
// Запуск: node finance/tests/e2e.cjs [папка для скриншотов]
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), assert = require('assert/strict');
const ROOT = path.join(__dirname, '..');
const SHOTS = process.argv[2];
const TOKEN = '123456789:' + 'A'.repeat(35), ME = 777;
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (f.endsWith('/')) f += 'index.html';
  if (!fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'text/plain' }).end(fs.readFileSync(f));
});
const initData = (start) => {
  const p = { auth_date: '1790000000', query_id: 'AAE', user: JSON.stringify({ id: ME, first_name: 'Мурад', language_code: 'ru' }), ...(start ? { start_param: start } : {}) };
  const key = crypto.createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  p.hash = crypto.createHmac('sha256', key).update(Object.keys(p).sort().map((k) => `${k}=${p[k]}`).join('\n')).digest('hex');
  return new URLSearchParams(p).toString();
};
const cloud = new Map();
const tgs = { id: 100, up: 1, msgs: new Map(), updates: [] };
const botMsg = (text) => { const m = { message_id: ++tgs.id, from: { id: 1 }, chat: { id: ME }, date: Math.floor(Date.now() / 1000), text }; tgs.msgs.set(m.message_id, m); return m; };
const userMsg = (text) => { const m = { message_id: ++tgs.id, from: { id: ME }, chat: { id: ME }, date: Math.floor(Date.now() / 1000), text }; tgs.msgs.set(m.message_id, m); tgs.updates.push({ update_id: tgs.up++, message: m }); };

(async () => {
  await new Promise((r) => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}/`;
  const browser = await chromium.launch();
  const errors = [];
  const posted = [];
  let online = true;
  async function device({ start, w = 440, h = 956, ctx, faceOk = true, platform = 'ios', light } = {}) {
    ctx ||= await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, isMobile: true, locale: 'ru-RU', serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push('pageerror ' + e.message));
    page.on('console', (m) => m.type() === 'error' && !/status of 400/.test(m.text()) && errors.push(m.text()));
    await page.exposeFunction('__cloud', (method, p) => {
      if (!online) return { error: 'NETWORK' };
      if (method === 'saveStorageValue') { assert.ok(p.value.length <= 4096); cloud.set(p.key, p.value); return { result: true }; }
      if (method === 'getStorageValues') return { result: Object.fromEntries(p.keys.map((k) => [k, cloud.get(k) || ''])) };
      if (method === 'deleteStorageValues') { p.keys.forEach((k) => cloud.delete(k)); return { result: true }; }
      return { result: [...cloud.keys()] };
    });
    await page.exposeFunction('__posted', (t, d) => posted.push([t, d]));
    // без видеокарты размытие стекла считается медленно — для проверки логики оно не нужно
    if (!SHOTS) await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*,*::before,*::after{backdrop-filter:none!important;filter:none!important}'; document.head.append(s); }));
    await page.addInitScript(({ faceOk, light }) => {
      const send = (t, d) => setTimeout(() => window.Telegram?.WebView?.receiveEvent(t, d), 5);
      const bio = () => ({ available: true, type: 'face', access_requested: !!sessionStorage.acc, access_granted: !!sessionStorage.acc, token_saved: false, device_id: 'x' });
      window.TelegramWebviewProxy = {
        async postEvent(t, raw) {
          const d = JSON.parse(raw || 'null');
          window.__posted(t, d);
          if (t === 'web_app_invoke_custom_method') send('custom_method_invoked', { req_id: d.req_id, ...(await window.__cloud(d.method, d.params)) });
          if (t === 'web_app_request_safe_area') send('safe_area_changed', { top: 62, bottom: 34, left: 0, right: 0 });
          if (t === 'web_app_request_content_safe_area') send('content_safe_area_changed', { top: 46, bottom: 0, left: 0, right: 0 });
          if (t === 'web_app_request_theme') send('theme_changed', { theme_params: { bg_color: light ? '#ffffff' : '#000000' } });
          if (t === 'web_app_biometry_get_info') send('biometry_info_received', bio());
          if (t === 'web_app_biometry_request_access') { sessionStorage.acc = 1; send('biometry_info_received', bio()); }
          if (t === 'web_app_biometry_request_auth') send('biometry_auth_requested', { status: window.__face ?? faceOk ? 'authorized' : 'failed' });
        },
      };
    }, { faceOk, light });
    await page.route('https://api.telegram.org/**', async (route) => {
      const rq = route.request();
      assert.equal(rq.method(), 'POST', 'предварительный запрос CORS');
      const m = rq.url().split('/').pop();
      const ok = (result) => route.fulfill({ json: { ok: true, result }, headers: { 'access-control-allow-origin': '*' } });
      const no = (d) => route.fulfill({ status: 400, json: { ok: false, error_code: 400, description: d }, headers: { 'access-control-allow-origin': '*' } });
      const p = m === 'sendDocument' ? {} : Object.fromEntries(new URLSearchParams(rq.postData() || ''));
      const msg = tgs.msgs.get(Number(p.message_id));
      if (m === 'getMe') return ok({ username: 'aura_test_bot' });
      if (m === 'getUpdates') { tgs.updates = tgs.updates.filter((u) => u.update_id >= Number(p.offset || 0)); return ok(tgs.updates); }
      if (m === 'sendMessage' || m === 'sendDocument') return ok(botMsg(p.text));
      if (m === 'deleteMessage') { tgs.msgs.delete(Number(p.message_id)); return ok(true); }
      if (m.startsWith('editMessage')) {
        if (!msg) return no('Bad Request: message to edit not found');
        if (msg.from.id === ME) return no("Bad Request: message can't be edited");
        if (p.text) msg.text = p.text;
        return ok(msg);
      }
      if (m === 'setMessageReaction') msg.reaction = JSON.parse(p.reaction)[0].emoji;
      return ok(true);
    });
    await page.goto(`${base}#tgWebAppData=${encodeURIComponent(initData(start))}&tgWebAppVersion=9.0&tgWebAppPlatform=${platform}&tgWebAppThemeParams=${encodeURIComponent('{"bg_color":"#000000"}')}`);
    return { page, ctx };
  }
  const shot = async (page, name) => SHOTS && (await page.waitForTimeout(650), await page.screenshot({ path: path.join(SHOTS, name + '.png') }));
  const data = (page) => page.evaluate(async (k) => (await import('./js/store.js')).kvGet('data'), 0);
  const step = (s) => console.log('ok  ', s);
  const main = (page, t) => page.waitForFunction((t) => document.querySelector('main').innerText.includes(t), t);

  // 1. первый запуск → онбординг → запись
  let { page, ctx } = await device();
  await page.waitForSelector('#obstart');
  assert.equal(await page.inputValue('#obn'), 'Мурад');
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('main')).paddingTop), '122px', 'отступ под кнопки Telegram');
  for (const e of ['web_app_ready', 'web_app_expand', 'web_app_request_fullscreen', 'web_app_setup_swipe_behavior']) assert.ok(posted.some(([t]) => t === e), e);
  await shot(page, '01-start');
  await page.click('.sheet-dim', { position: { x: 5, y: 5 }, force: true });
  assert.ok(await page.isVisible('#obstart'), 'первый экран нельзя смахнуть');
  await page.click('#obstart');
  await main(page, 'Чистый капитал');
  step('первый запуск');

  await page.click('.fab');
  for (const k of ['3', '5', '0']) await page.click(`[data-k="${k}"]`);
  await page.fill('#qnote', 'кофе');
  assert.match(await page.innerText('#qsave'), /Кафе/);
  await shot(page, '02-quick');
  await page.click('#qsave');
  await main(page, '350');
  let d = await data(page);
  assert.equal(d.transactions.length, 1);
  assert.deepEqual([d.transactions[0].amount, d.transactions[0].categoryId, d.transactions[0].merchant], [350, 'cafe', 'кофе']);
  await page.waitForFunction(() => !document.querySelector('.sheet-wrap'));
  await page.click('.fab');
  await page.click('[data-k="9"]'); await page.click('[data-k=","]'); await page.click('[data-k="5"]');
  await page.click('[data-qc="groceries"]');
  await page.waitForSelector('.toast button');
  await page.click('.toast button');
  d = await data(page);
  assert.equal(d.transactions.filter((t) => !t.deleted).length, 1);
  step('быстрая запись, угадывание категории, отмена');

  // 2. «Назад»
  await page.waitForFunction(() => !document.querySelector('.sheet-wrap'));
  await page.click('.tabbar [data-v="debts"]');
  await page.click('[data-act="new-debt"]');
  await page.waitForSelector('.sheet');
  const back = () => page.evaluate(() => Telegram.WebView.receiveEvent('back_button_pressed'));
  await back();
  await page.waitForFunction(() => !document.querySelector('.sheet-wrap'));
  await back();
  await main(page, 'Чистый капитал');
  assert.equal(posted.filter(([t]) => t === 'web_app_setup_back_button').pop()[1].is_visible, false);
  step('кнопка «Назад» закрывает шторку, затем возвращает на главную');

  // 3. облако → второе устройство
  await page.waitForFunction(() => document.querySelector('#syncdot').classList.contains('ok'));
  await page.waitForTimeout(1200);
  assert.ok(cloud.get('m').startsWith('1|'));
  const B = await device({ platform: 'tdesktop', w: 500, h: 800 });
  await main(B.page, '350');
  assert.equal((await data(B.page)).settings.name, 'Мурад');
  step('второе устройство восстановилось из облака');

  // 4. запуск с виджета
  posted.length = 0;
  const W = await device({ ctx, start: 'e120_50' });
  await W.page.waitForSelector('.quick');
  assert.match(await W.page.innerText('#qa'), /120,50/);
  await W.page.click('[data-qc="cafe"]');
  await W.page.waitForSelector('.saved-screen');
  await shot(W.page, '03-saved');
  await W.page.waitForTimeout(2500);
  assert.ok(posted.some(([t]) => t === 'web_app_close'), 'закрылось само');
  await W.page.close();
  await B.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await B.page.waitForFunction(() => document.querySelector('main').innerText.includes('470,50'));
  step('виджет: запись в 1 касание, приложение закрылось, второе устройство увидело');

  // 5. бот
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await main(page, '470,50');
  await page.click('[data-act="settings"]');
  await page.waitForSelector('[data-act="bot"]');
  await shot(page, '04-settings');
  await page.click('[data-act="bot"]');
  await page.waitForSelector('#btf');
  await shot(page, '05-bot');
  await page.fill('#btf input', '987654321:' + 'B'.repeat(35));
  await page.click('#btf .primary');
  await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('другого бота'));
  await page.fill('#btf input', TOKEN);
  await page.click('#btf .primary');
  await page.waitForSelector('#chk');
  assert.ok(!(await page.innerText('.sheet-wrap:last-of-type')).includes(TOKEN), 'токен не виден на экране');
  await shot(page, '06-bot-on');
  userMsg('800 такси\n+5000 зарплата'); botMsg('wallet|₽ 1 290,00|Пятёрочка|Tinkoff Black'); botMsg('абракадабра'); userMsg('/start');
  await page.click('#chk');
  await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('Записано из Telegram: 3'));
  d = await data(page);
  const live = d.transactions.filter((t) => !t.deleted && t.id.startsWith('tg'));
  assert.deepEqual(live.map((t) => [t.type, t.amount, t.categoryId]).sort(), [['expense', 1290, 'groceries'], ['expense', 800, 'transport'], ['income', 5000, 'salary']].sort());
  assert.equal(d.inbox.failed.length, 1);
  await page.waitForTimeout(300);
  for (let i = 0; i < 20 && ![...tgs.msgs.values()].some((m) => /^✅/.test(m.text)); i++) await page.waitForTimeout(100);
  const marked = [...tgs.msgs.values()].map((m) => m.text).filter((t) => /^[✅❓]/u.test(t));
  assert.match(marked[0] || '', /^✅ −1\s?290\s₽ · 🛒 Продукты · Пятёрочка$/u);
  assert.ok([...tgs.msgs.values()].some((m) => m.reaction === '👌'));
  await page.click('#chk');
  await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('новых сообщений нет'));
  step('бот: сообщения, Apple Pay, нераспознанное, без повторов');

  // 6. виджет-гид, экспорт файлом
  await page.evaluate(() => { document.querySelectorAll('[data-close]').forEach((b) => b.click()); });
  await page.waitForFunction(() => !document.querySelector('.sheet-wrap'));
  await page.click('[data-act="settings"]');
  await page.click('.sheet [data-act="widget-guide"]');
  await page.waitForSelector('#wl');
  assert.match(await page.innerText('#wl'), /tg:\/\/resolve\?domain=aura_test_bot&startapp=new/);
  await page.selectOption('#wk', 'e-cafe');
  assert.match(await page.innerText('#wl'), /startapp=e-cafe/);
  await shot(page, '07-widget');
  await page.evaluate(() => [...document.querySelectorAll('[data-close]')].pop().click());
  await page.click('[data-act="export-json"]');
  await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('Файл в чате'));
  step('гид по виджету, резервная копия файлом в чат');

  // 7. Face ID
  await page.click('.switch:has(#lock)');
  await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('Face ID включён'));
  const L = await device({ ctx, faceOk: false });
  await L.page.waitForSelector('#splash .btn');
  assert.equal(await L.page.innerText('main'), '', 'данные не видны до проверки');
  await L.page.evaluate(() => { window.__face = true; });
  await L.page.click('#splash .btn');
  await main(L.page, 'Чистый капитал');
  await L.page.close();
  step('вход по Face ID');

  // 8. нет сети
  online = false;
  const N = await device();
  await N.page.waitForSelector('#splash .btn');
  assert.match(await N.page.innerText('#splash'), /копия в облаке цела/);
  online = true;
  await N.page.click('#splash .btn');
  await main(N.page, 'Чистый капитал');
  step('без сети новое устройство не предлагает начать с нуля');

  // 9. демо → чистый лист → удаление всего, второе устройство не возвращает данные
  await page.evaluate(() => { document.querySelectorAll('[data-close]').forEach((b) => b.click()); });
  await page.waitForFunction(() => !document.querySelector('.sheet-wrap'));
  await page.click('[data-act="settings"]');
  await page.click('[data-act="demo"]');
  await page.click('.dialog [data-r="1"]');
  await main(page, 'Это демо-данные');
  for (const [v, n] of [['home', '10-home'], ['tx', '11-tx'], ['analytics', '12-analytics'], ['debts', '13-debts'], ['capital', '14-capital']]) {
    await page.click(`.tabbar [data-v="${v}"]`);
    await shot(page, n);
  }
  await page.waitForTimeout(1500);
  await page.click('.tabbar [data-v="home"]');
  await page.click('[data-act="settings"]');
  await shot(page, '16-scrolled');
  await page.click('[data-act="reset"]');
  if (SHOTS) await shot(page, '15-dialog');
  await page.click('.dialog [data-r="1"]');
  await page.waitForTimeout(400);
  await page.click('.dialog [data-r="1"]');
  await page.waitForSelector('#obstart');
  assert.deepEqual([...cloud.keys()].sort(), ['bot', 'm']);
  await N.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await N.page.waitForSelector('#obstart');
  assert.equal([...cloud.keys()].filter((k) => k.startsWith('t')).length, 0);
  step('демо, полный сброс на всех устройствах');

  // 10. обычный браузер, маленький экран, светлая тема
  const web = await (await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'ru-RU' })).newPage();
  web.on('pageerror', (e) => errors.push('web ' + e.message));
  web.on('console', (m) => m.type() === 'error' && errors.push('web ' + m.text()));
  await web.goto(base);
  await web.click('#obdemo');
  await main(web, 'Это демо-данные');
  await web.click('.fab');
  await web.waitForTimeout(900);
  const over = await web.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollHeight - s.clientHeight; });
  assert.ok(over <= 2, 'на маленьком экране быстрая запись помещается целиком: ' + over);
  await shot(web, '20-small');
  assert.equal(await web.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  step('обычный браузер и маленький экран');

  assert.deepEqual(errors, []);
  step('ошибок в консоли нет');
  await browser.close();
  srv.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
