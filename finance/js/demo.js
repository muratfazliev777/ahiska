// Реалистичные демо-данные за 4 месяца.
import { defaultData, uid, nowISO } from './store.js';

export function demoData(cur = 'RUB') {
  const d = defaultData(cur);
  const k = 1 / (d.settings.rates[cur] || 1); // суммы заданы в рублях
  const m = (v) => Math.round(v * k * (cur === 'RUB' ? 1 : 1) * 100) / 100;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const t0 = nowISO();
  d.settings.defaultAccountId = 'acc_card';
  d.accounts = [
    { id: 'acc_card', name: 'Т-Банк Black', type: 'card', currency: cur, initial: m(164000), last4: '4455', color: '#f59e0b', updatedAt: t0 },
    { id: 'acc_sber', name: 'Сбер', type: 'card', currency: cur, initial: m(18000), last4: '1234', color: '#10b981', updatedAt: t0 },
    { id: 'acc_cash', name: 'Наличные', type: 'cash', currency: cur, initial: m(9000), last4: '', color: '#84cc16', updatedAt: t0 },
    { id: 'acc_save', name: 'Накопительный', type: 'savings', currency: cur, initial: m(150000), last4: '', color: '#6366f1', updatedAt: t0 },
  ];
  const tx = [];
  const add = (daysAgo, type, amount, categoryId, merchant, accountId = 'acc_card', source = 'sms') => {
    const dt = new Date();
    dt.setDate(dt.getDate() - daysAgo);
    dt.setHours(Math.floor(rnd(8, 22)), Math.floor(rnd(0, 59)));
    tx.push({ id: uid(), type, amount: m(amount), currency: cur, accountId, categoryId, date: dt.toISOString(), merchant, note: '', source, auto: source !== 'manual', updatedAt: t0 });
  };
  const today = new Date();
  const span = 110;
  for (let i = span; i >= 0; i--) {
    const dt = new Date(today);
    dt.setDate(dt.getDate() - i);
    const day = dt.getDate();
    const wd = dt.getDay();
    if (day === 5) add(i, 'income', 95000, 'salary', 'ООО «Вектор» зарплата', 'acc_card');
    if (day === 20) add(i, 'income', 55000, 'salary', 'ООО «Вектор» аванс', 'acc_sber');
    if (day === 6) add(i, 'transfer', 0, null, '', 'acc_sber');
    if (day === 12 && i % 2) add(i, 'income', Math.round(rnd(8000, 22000)), 'freelance', 'Заказ: дизайн сайта', 'acc_card', 'manual');
    if (day === 28) add(i, 'income', Math.round(rnd(900, 1800)), 'cashback', 'Кэшбэк Т-Банк');
    if (Math.random() < 0.75) add(i, 'expense', Math.round(rnd(250, 2400)), 'groceries', ['PYATEROCHKA', 'MAGNIT', 'VKUSVILL', 'PEREKRESTOK', 'Самокат'][Math.floor(rnd(0, 5))]);
    if (Math.random() < (wd === 0 || wd === 6 ? 0.8 : 0.45)) add(i, 'expense', Math.round(rnd(180, wd === 0 || wd === 6 ? 3200 : 900)), 'cafe', ['Surf Coffee', 'Вкусно и точка', 'Додо Пицца', 'Яндекс Еда', 'Cofix'][Math.floor(rnd(0, 5))]);
    if (Math.random() < 0.5) add(i, 'expense', Math.round(rnd(160, 750)), 'transport', ['YANDEX*GO', 'Метро', 'Whoosh'][Math.floor(rnd(0, 3))]);
    if (Math.random() < 0.12) add(i, 'expense', Math.round(rnd(800, 6500)), 'shopping', ['WILDBERRIES', 'OZON', 'Яндекс Маркет'][Math.floor(rnd(0, 3))], 'acc_card', 'wallet');
    if (Math.random() < 0.05) add(i, 'expense', Math.round(rnd(300, 2500)), 'health', 'Аптека Ригла');
    if (Math.random() < 0.06) add(i, 'expense', Math.round(rnd(600, 3500)), 'entertainment', ['Кинопоиск Афиша', 'Steam', 'Боулинг'][Math.floor(rnd(0, 3))]);
    if (day === 10) add(i, 'expense', 6200, 'home', 'ЖКХ квартплата', 'acc_sber');
    if (day === 3) add(i, 'expense', 799, 'subscriptions', 'NETFLIX.COM');
    if (day === 8) add(i, 'expense', 399, 'subscriptions', 'Яндекс Плюс');
    if (day === 15) add(i, 'expense', 1990, 'subscriptions', 'OPENAI *CHATGPT');
    if (day === 17) add(i, 'expense', 650, 'communication', 'MTS');
    if (day === 22) add(i, 'expense', 2900, 'sport', 'X-Fit');
    if (day === 25 && i < 80) add(i, 'expense', Math.round(rnd(2500, 4500)), 'car', 'ЛУКОЙЛ АЗС');
    if (day === 18 && i < 40) add(i, 'expense', 7800, 'clothes', 'ZARA');
  }
  // переводы на накопительный
  for (const t of tx.filter((x) => x.type === 'transfer')) {
    t.accountId = 'acc_card';
    t.toAccountId = 'acc_save';
    t.amount = m(25000);
    t.source = 'manual';
    t.auto = false;
  }
  d.transactions = tx;
  const ds = (n) => {
    const x = new Date();
    x.setDate(x.getDate() + n);
    return x.toISOString().slice(0, 10);
  };
  d.debts = [
    { id: uid(), direction: 'owed_to_me', person: 'Артём', amount: m(15000), currency: cur, date: ds(-40), due: ds(-5), note: 'На ремонт машины', payments: [{ id: uid(), amount: m(5000), date: ds(-12) }], updatedAt: t0 },
    { id: uid(), direction: 'owed_to_me', person: 'Лейла', amount: m(3500), currency: cur, date: ds(-6), due: ds(20), note: 'Билеты на концерт', payments: [], updatedAt: t0 },
    { id: uid(), direction: 'i_owe', person: 'Руслан', amount: m(20000), currency: cur, date: ds(-25), due: ds(10), note: 'Занял до зарплаты', payments: [], updatedAt: t0 },
  ];
  d.assets = [
    { id: uid(), type: 'stocks', name: 'Брокерский счёт (фонды)', value: m(186000), currency: cur, history: [{ date: ds(-60), value: m(171000) }, { date: ds(-1), value: m(186000) }], updatedAt: t0 },
    { id: uid(), type: 'crypto', name: 'USDT', value: 1200, currency: 'USD', history: [{ date: ds(-30), value: 1200 }], updatedAt: t0 },
    { id: uid(), type: 'gold', name: 'Золото 10 г', value: m(84000), currency: cur, history: [{ date: ds(-90), value: m(72000) }, { date: ds(-2), value: m(84000) }], updatedAt: t0 },
    { id: uid(), type: 'car', name: 'Kia Rio 2019', value: m(1250000), currency: cur, history: [{ date: ds(-100), value: m(1250000) }], updatedAt: t0 },
    { id: uid(), type: 'loan', name: 'Автокредит', value: m(310000), currency: cur, rate: 21.9, payment: m(14500), history: [{ date: ds(-30), value: m(323000) }, { date: ds(-1), value: m(310000) }], updatedAt: t0 },
  ];
  d.goals = [
    { id: uid(), icon: '🛟', name: 'Подушка безопасности', target: m(450000), saved: m(150000), due: ds(300), updatedAt: t0 },
    { id: uid(), icon: '✈️', name: 'Отпуск в Турции', target: m(180000), saved: m(62000), due: ds(160), updatedAt: t0 },
  ];
  d.categories.find((c) => c.id === 'cafe').budget = m(15000);
  d.categories.find((c) => c.id === 'groceries').budget = m(30000);
  // история капитала
  const base = 1550000;
  for (let i = 5; i >= 1; i--) {
    const x = new Date();
    x.setMonth(x.getMonth() - i, 1);
    d.snapshots[`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`] = Math.round(m(base + (5 - i) * 21000 + rnd(-8000, 8000)));
  }
  return d;
}
