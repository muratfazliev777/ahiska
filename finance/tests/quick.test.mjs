import { parseQuick, parseAny, guessCategory } from '../js/parser.js';
import { DEFAULT_CATEGORIES } from '../js/store.js';
import { parseStart, quickLink } from '../js/telegram.js';
import assert from 'node:assert/strict';
const cases = [
  ['350 кофе', { type: 'expense', amount: 350, merchant: 'Кофе', cat: 'cafe' }],
  ['такси 420', { amount: 420, merchant: 'Такси', cat: 'transport' }],
  ['+5000 зарплата', { type: 'income', amount: 5000, merchant: 'Зарплата', cat: 'salary' }],
  ['зарплата 85 000', { type: 'income', amount: 85000, cat: 'salary' }],
  ['1 200,50 продукты пятёрочка', { amount: 1200.5, merchant: 'Продукты пятёрочка', cat: 'groceries' }],
  ['350р кофе', { amount: 350, currency: 'RUB', merchant: 'Кофе' }],
  ['12к аренда', { amount: 12000, merchant: 'Аренда', cat: 'home' }],
  ['1.5 тыс подарок', { amount: 1500, merchant: 'Подарок' }],
  ['$20 netflix', { amount: 20, currency: 'USD', merchant: 'Netflix', cat: 'subscriptions' }],
  ['обед 700 тенге', { amount: 700, currency: 'KZT', merchant: 'Обед' }],
  ['кофе 2 шт 350', { amount: 350, merchant: 'Кофе 2 шт' }],
  ['вчера 900 аптека', { amount: 900, merchant: 'Аптека', daysAgo: 1, cat: 'health' }],
  ['потратил 500 на такси', { amount: 500, merchant: 'Такси' }],
  ['350', { type: 'expense', amount: 350, merchant: '' }],
  ['возврат 1200 озон', { type: 'income', amount: 1200 }],
  ['Покупка 450р PYATEROCHKA Баланс: 12 340р', { amount: 450, merchant: 'PYATEROCHKA', balance: 12340, source: 'sms' }],
  ['MIR-1234 15:32 Покупка 450р PYATEROCHKA 1234 Баланс: 12 340.50р', { amount: 450, card: '1234' }],
  ['wallet|₽1 234,00|KFC|Tinkoff *4455', { amount: 1234, merchant: 'KFC', source: 'wallet', cat: 'cafe' }],
  ['wallet|350,00 ₽|Пятёрочка|', { amount: 350, merchant: 'Пятёрочка', cat: 'groceries' }],
];
let fail = 0;
for (const [t, exp] of cases) {
  const r = parseAny(t, { baseCurrency: 'RUB' });
  try {
    assert.ok(r, 'null');
    for (const [k, v] of Object.entries(exp)) assert.equal(k === 'cat' ? guessCategory(r, [], DEFAULT_CATEGORIES) : r[k], v, k);
    console.log('ok  ', t);
  } catch (e) { fail++; console.log('FAIL', t, '\n     ', e.message.split('\n').slice(0, 4).join(' '), JSON.stringify(r)); }
}
for (const t of ['/start', 'привет', '', 'скидка 20%']) assert.equal(parseAny(t), null, t);
assert.deepEqual(parseStart('new'), { type: 'expense', amount: '', categoryId: null });
assert.deepEqual(parseStart('income'), { type: 'income', amount: '', categoryId: null });
assert.deepEqual(parseStart('350'), { type: 'expense', amount: '350', categoryId: null });
assert.deepEqual(parseStart('e350_50'), { type: 'expense', amount: '350.50', categoryId: null });
assert.deepEqual(parseStart('i5000'), { type: 'income', amount: '5000', categoryId: null });
assert.deepEqual(parseStart('e350-cafe'), { type: 'expense', amount: '350', categoryId: 'cafe' });
assert.deepEqual(parseStart('e-cafe'), { type: 'expense', amount: '', categoryId: 'cafe' });
assert.equal(parseStart('qwerty'), null);
assert.equal(parseStart(''), null);
assert.match(quickLink('my_bot'), /^tg:\/\/resolve\?domain=my_bot&startapp=new$/);
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
