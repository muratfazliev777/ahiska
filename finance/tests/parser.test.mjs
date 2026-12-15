import { parseNotification, parseNumber, guessCategory } from '../js/parser.js';
import assert from 'node:assert/strict';

const cats = ['groceries','cafe','transport','car','subscriptions','communication','health','shopping','clothes','home','entertainment','beauty','education','sport','transfers','other'].map(id=>({id,kind:'expense'}))
  .concat(['salary','cashback','income_other','transfers_in'].map(id=>({id,kind:'income'})));

const cases = [
  ['MIR-1234 15:32 Покупка 450р PYATEROCHKA 1234 Баланс: 12 340.50р', {type:'expense', amount:450, currency:'RUB', merchant:'PYATEROCHKA', card:'1234', balance:12340.5, cat:'groceries'}],
  ['Покупка, карта *5678. 1 250 RUB. YANDEX*GO. Доступно 10 000 RUB', {type:'expense', amount:1250, merchant:'YANDEX*GO', card:'5678', balance:10000, cat:'transport'}],
  ['СЧЁТ4321 10:12 зачисление зарплаты 85 000р Баланс: 97 340р', {type:'income', amount:85000, balance:97340, cat:'salary'}],
  ['You spent $12.50 at Starbucks on card ending 1234', {type:'expense', amount:12.5, currency:'USD', merchant:'Starbucks', cat:'cafe'}],
  ['Покупка 2 500,00 ₸ Magnum Cash&Carry. Доступно: 100 000 ₸', {type:'expense', amount:2500, currency:'KZT', merchant:'Magnum Cash&Carry', cat:'groceries'}],
  ['Перевод от Иван И. +5 000 ₽. Баланс 15 000 ₽', {type:'income', amount:5000}],
  ['Перевод 3000р Иван И. Баланс: 9000р', {type:'expense', amount:3000}],
  ['Иван И. перевел(а) вам 1 500р', {type:'income', amount:1500}],
  ['Оплата 799 ₽ NETFLIX.COM карта *1111', {type:'expense', amount:799, merchant:'NETFLIX.COM', cat:'subscriptions'}],
  ['Возврат покупки 1 200 ₽ OZON', {type:'income', amount:1200}],
  ['Kartınızdan 150,00 TL harcama yapılmıştır. MIGROS', {type:'expense', amount:150, currency:'TRY'}],
  ['wallet|₽1 234,00|Pyaterochka|Tinkoff Black *4455', {type:'expense', amount:1234, currency:'RUB', merchant:'Pyaterochka', card:'4455', source:'wallet', cat:'groceries'}],
  ['wallet|$5.99|Apple.com/bill|Visa', {type:'expense', amount:5.99, currency:'USD', cat:'subscriptions'}],
  ['quick|350|кофе', {type:'expense', amount:350, merchant:'кофе', source:'quick', cat:'cafe'}],
  ['quick|50000|зарплата|доход', {type:'income', amount:50000, cat:'salary'}],
  ['Покупка 450.00 PYATEROCHKA', {type:'expense', amount:450, merchant:'PYATEROCHKA'}],
  ['Списание 1 990,90 RUB WILDBERRIES 14.12.26', {type:'expense', amount:1990.9, merchant:'WILDBERRIES', cat:'shopping'}],
  ['Кэшбэк 312,40 ₽ за ноябрь зачислен', {type:'income', amount:312.4, cat:'cashback'}],
];

let fail = 0;
for (const [text, exp] of cases) {
  const r = parseNotification(text, { baseCurrency: 'RUB' });
  try {
    assert.ok(r, 'null result');
    for (const [k, v] of Object.entries(exp)) {
      if (k === 'cat') assert.equal(guessCategory(r, [], cats), v, 'category');
      else assert.equal(r[k], v, k);
    }
    console.log('ok  ', text);
  } catch (e) { fail++; console.log('FAIL', text, '\n     ', e.message, JSON.stringify(r)); }
}
assert.equal(parseNumber('1,234.56'), 1234.56);
assert.equal(parseNumber('1.500'), 1500);
assert.equal(parseNumber('12,5'), 12.5);
assert.equal(parseNotification('Код подтверждения 1234'), null);
console.log(fail ? `${fail} failed` : 'all passed');
process.exit(fail ? 1 : 0);
