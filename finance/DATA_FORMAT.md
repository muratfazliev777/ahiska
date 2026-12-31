# Формат `finance.json`

Файл лежит в приватном репозитории синхронизации (по умолчанию `<owner>/finance-data/finance.json`). Записи не удаляются физически: удалённые помечены `deleted: true`, поэтому при анализе их нужно отфильтровать. Все даты в ISO 8601 (UTC).

| Поле | Описание |
|---|---|
| `settings` | `baseCurrency`, `rates` (сколько RUB за 1 единицу валюты), `monthlyBudget`, `savingsGoalPct`, `depositRate`, `investReturn`, `defaultAccountId` |
| `epoch` | Когда данные начали заново. При синхронизации устройств побеждает более поздняя; при равных — записи сливаются по `updatedAt` |
| `accounts[]` | `id, name, type (card/cash/savings/credit), currency, initial, last4, archived` (баланс = `initial` + движения по операциям) |
| `categories[]` | `id, name, icon, color, kind (expense/income), group (need/want/save), budget` |
| `transactions[]` | `id, type (expense/income/transfer/debt), amount (всегда > 0), currency, accountId, toAccountId (для transfer), toAmount, categoryId, date, merchant, note, source (manual/sms/wallet/quick/import), auto, raw (исходный текст SMS), balanceAfter, excluded (не учитывать в аналитике), direction (для debt: in/out), debtId` |
| `debts[]` | `id, direction (owed_to_me/i_owe), person, amount, currency, date, due, note, payments[{id, amount, date}], closed` |
| `assets[]` | `id, type (cash/deposit/stocks/bonds/crypto/gold/realty/car/business/other` или обязательства `loan/mortgage/creditcard), name, value, currency, rate, payment, history[{date, value}]` |
| `goals[]` | `id, icon, name, target, saved, due` |
| `rules[]` | выученные правила категорий: `pattern` (ключ продавца) → `categoryId` |
| `snapshots` | `{ "YYYY-MM": чистый капитал в базовой валюте }` |
| `inbox` | `processed` — номера обработанных issue, `failed` — нераспознанные уведомления |

Доходы и расходы для аналитики: `type ∈ {income, expense}`, `!deleted`, `!excluded`. Переводы и движения по долгам меняют балансы счетов, но не считаются доходом или расходом.
