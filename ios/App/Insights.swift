import Foundation

struct Insight: Identifiable {
    enum Level { case good, info, warn, bad }
    let id = UUID()
    let level: Level
    let icon: String
    let title: String
    let text: String
    let score: Double
}

struct Subscription: Identifiable {
    var id: String { key }
    let key: String
    let merchant: String
    let monthly: Double
    let last: Date
    let count: Int
}

enum Analytics {
    static func money(_ L: Ledger) -> (Double) -> String { { Money.format($0, L.base) } }

    static func subscriptions(_ L: Ledger) -> [Subscription] {
        let since = Date().addingTimeInterval(-200 * 86400)
        var groups: [String: [Entry]] = [:]
        for e in L.flow where e.tx.type == "expense" && e.date >= since {
            let k = Parser.merchantKey(e.tx.merchant)
            if !k.isEmpty { groups[k, default: []].append(e) }
        }
        var out: [Subscription] = []
        for (k, list0) in groups where list0.count >= 2 {
            let list = list0.sorted { $0.date < $1.date }
            if Set(list.map(\.month)).count < 2 { continue }
            let amts = list.map(\.base)
            let avg = amts.reduce(0, +) / Double(amts.count)
            let similar = amts.allSatisfy { abs($0 - avg) <= avg * 0.2 }
            let gaps = zip(list.dropFirst(), list).map { $0.date.timeIntervalSince($1.date) / 86400 }
            let monthly = gaps.allSatisfy { $0 >= 20 && $0 <= 40 }
            let cat = list[0].tx.categoryId ?? ""
            if similar && (monthly || cat == "subscriptions" || cat == "communication") {
                out.append(Subscription(key: k, merchant: list.last?.tx.merchant ?? k, monthly: avg, last: list.last?.date ?? Date(), count: list.count))
            }
        }
        return out.sorted { $0.monthly > $1.monthly }
    }

    static func project(start: Double, monthly: Double, annualPct: Double, years: Int) -> (total: Double, invested: Double) {
        let i = annualPct / 100 / 12
        let n = Double(years * 12)
        let fvStart = start * pow(1 + i, n)
        let fvMonthly = i > 0 ? monthly * ((pow(1 + i, n) - 1) / i) : monthly * n
        return (fvStart + fvMonthly, start + monthly * n)
    }

    static func insights(_ L: Ledger) -> [Insight] {
        let fmt = money(L)
        let s = L.data.settings
        var out: [Insight] = []
        let now = Month.current
        let cur = L.monthStats(now)
        let prev3 = Month.last(3, from: Month.add(now, -1)).map { L.monthStats($0) }
        let withData = prev3.filter { $0.count > 0 }
        let avgExp = withData.isEmpty ? 0 : withData.map(\.expense).reduce(0, +) / Double(withData.count)
        let avgInc = withData.isEmpty ? 0 : withData.map(\.income).reduce(0, +) / Double(withData.count)
        let fc = L.forecast(now)
        let T = L.totals
        let goal = (s.savingsGoalPct ?? 20) / 100

        // 1. Норма сбережений
        let ref: MonthStats? = cur.income > 0 ? cur : withData.last
        if let ref, ref.income > 0 {
            let exp = ref.key == cur.key ? max(cur.expense, fc.projected) : ref.expense
            let r = (ref.income - exp) / ref.income
            let p = Int((r * 100).rounded())
            if r < 0 {
                out.append(.init(level: .bad, icon: "🚨", title: "Расходы больше доходов", text: "При текущем темпе вы потратите на \(fmt(-r * ref.income)) больше, чем заработали. Начните с категорий-лидеров и отключите лишние подписки.", score: 100))
            } else if r < goal {
                out.append(.init(level: .warn, icon: "🪫", title: "Сбережения \(p)% — цель \(Int(goal * 100))%", text: "Чтобы откладывать \(Int(goal * 100))% дохода, сократите расходы примерно на \(fmt((goal - r) * ref.income)) в месяц. Совет: переводите эту сумму на накопительный счёт сразу в день зарплаты.", score: 80))
            } else {
                out.append(.init(level: .good, icon: "🌱", title: "Отлично: сберегаете \(p)% дохода", text: "Это выше цели \(Int(goal * 100))%. Свободные \(fmt(r * ref.income)) в месяц направляйте в подушку безопасности, затем — в инвестиции.", score: 30))
            }
        }

        // 2. Прогноз месяца
        if cur.expense > 0 && avgExp > 0 {
            let diff = fc.projected - avgExp
            if diff > avgExp * 0.1 {
                let left = Double(max(1, fc.days - fc.passed))
                out.append(.init(level: .warn, icon: "📈", title: "Прогноз расходов: \(fmt(fc.projected))", text: "Это на \(fmt(diff)) (\(Int((diff / avgExp * 100).rounded()))%) больше среднего за 3 месяца. Чтобы уложиться в среднее, тратьте не больше \(fmt(max(0, (avgExp - cur.expense) / left))) в день до конца месяца.", score: 70))
            } else if diff < -avgExp * 0.1 {
                out.append(.init(level: .good, icon: "🎯", title: "Тратите меньше обычного", text: "Прогноз \(fmt(fc.projected)) — на \(fmt(-diff)) ниже среднего. Переведите разницу в накопления, пока она не «растворилась».", score: 25))
            }
        }

        // 3. Рост категорий — сравнение с теми же днями прошлых месяцев
        if !withData.isEmpty {
            let upTo = withData.map { L.monthStats($0.key, upToDay: fc.passed) }
            let threshold = max(avgInc * 0.02, avgExp * 0.03)
            for (cat, v) in cur.byCat {
                let same = upTo.map { $0.byCat[cat] ?? 0 }.reduce(0, +) / Double(upTo.count)
                let full = withData.map { $0.byCat[cat] ?? 0 }.reduce(0, +) / Double(withData.count)
                if same > 0 && v > same * 1.3 && v - same > threshold {
                    let c = L.category(cat)
                    out.append(.init(level: .warn, icon: c.icon, title: "\(c.name): +\(Int(((v / same - 1) * 100).rounded()))%", text: "На эту дату потрачено \(fmt(v)), а обычно к \(fc.passed)-му числу — \(fmt(same)) (за весь месяц обычно \(fmt(full))). Поставьте лимит на категорию в настройках.", score: 60 + min(20, (v - same) / max(threshold, 1))))
                }
            }
        }

        // 4. Лимиты
        for c in L.data.categories where c.isAlive && c.kind == "expense" {
            guard let b = c.budget, b > 0 else { continue }
            let v = cur.byCat[c.id] ?? 0
            if v > b { out.append(.init(level: .bad, icon: c.icon, title: "Лимит «\(c.name)» превышен", text: "Потрачено \(fmt(v)) из \(fmt(b)) (+\(fmt(v - b))).", score: 85)) }
            else if v > b * 0.8 { out.append(.init(level: .warn, icon: c.icon, title: "«\(c.name)»: \(Int((v / b * 100).rounded()))% лимита", text: "Осталось \(fmt(b - v)) до конца месяца.", score: 65)) }
        }

        // 5. Подписки
        let subs = subscriptions(L)
        if !subs.isEmpty {
            let m = subs.map(\.monthly).reduce(0, +)
            out.append(.init(level: .info, icon: "🔁", title: "Регулярные платежи: \(fmt(m))/мес", text: "\(subs.count) шт. — \(fmt(m * 12)) в год. Проверьте, всеми ли вы пользуетесь: \(subs.prefix(4).map(\.merchant).joined(separator: ", ")).", score: 50))
        }

        // 6. Мелкие траты
        if cur.entries.count >= 8 {
            let thr = max(100 * L.rate("RUB"), ((avgInc > 0 ? avgInc : (cur.income > 0 ? cur.income : avgExp * 1.2)) * 0.01))
            let small = cur.entries.filter { $0.tx.type == "expense" && $0.base <= thr }
            let sum = small.map(\.base).reduce(0, +)
            if small.count >= 10 && sum > cur.expense * 0.08 {
                out.append(.init(level: .info, icon: "☕️", title: "\(small.count) мелких покупок на \(fmt(sum))", text: "Покупки до \(fmt(thr)) — это \(Int((sum / cur.expense * 100).rounded()))% расходов месяца. Сократив их вдвое, за год сохраните около \(fmt(sum / Double(max(1, fc.passed)) * 365 * 0.5)).", score: 45))
            }
        }

        // 7. Подушка безопасности
        let need = avgExp > 0 ? avgExp : fc.projected
        if need > 0 {
            let months = T.liquid / need
            if months < 3 {
                out.append(.init(level: months < 1 ? .bad : .warn, icon: "🛟", title: String(format: "Подушка: %.1f мес. расходов", months), text: "Рекомендуется 3–6 месяцев (\(fmt(need * 3))–\(fmt(need * 6))). Пока подушки нет, не стоит брать новые кредиты и рисковать в инвестициях.", score: 75))
            } else if months >= 6 {
                let excess = T.liquid - need * 6
                let dep = (s.depositRate ?? 14) / 100
                out.append(.init(level: .good, icon: "🛟", title: String(format: "Подушка: %.1f мес. — надёжно", months), text: excess > need ? "Сверх 6 месяцев у вас \(fmt(excess)). Под \(Int(dep * 100))% годовых это дало бы ~\(fmt(excess * dep)) в год — пусть деньги работают." : "Подушка сформирована. Следующий шаг — регулярные инвестиции.", score: 35))
            }
        }

        // 8. Долги
        let today = ISO.day()
        let open = L.data.debts.filter { $0.isAlive && $0.closed != true }
        let overdueMine = open.filter { $0.direction == "i_owe" && ($0.due ?? "9") < today }
        let overdueTheirs = open.filter { $0.direction == "owed_to_me" && ($0.due ?? "9") < today }
        if !overdueMine.isEmpty {
            out.append(.init(level: .bad, icon: "⏰", title: "Просрочено долгов: \(overdueMine.count)", text: "Вы должны: \(overdueMine.map { "\($0.person) (\(fmt(L.toBase($0.left, $0.currency))))" }.joined(separator: ", ")). Закройте их в первую очередь.", score: 90))
        }
        if T.owedToMe > 0 {
            out.append(.init(level: overdueTheirs.isEmpty ? .info : .warn, icon: "🤝", title: "Вам должны \(fmt(T.owedToMe))", text: overdueTheirs.isEmpty ? "Это ваши деньги, которые сейчас не работают. Договоритесь о датах возврата и внесите их в карточку долга." : "Срок вышел: \(overdueTheirs.map(\.person).joined(separator: ", ")). Напомните сегодня — вежливо и с конкретной датой.", score: overdueTheirs.isEmpty ? 40 : 68))
        }

        // 9. Дорогие кредиты
        let dep = s.depositRate ?? 14
        for a in L.data.assets where a.isAlive && a.kind.liability && (a.rate ?? 0) > dep {
            let rt = a.rate ?? 0
            out.append(.init(level: .warn, icon: "💳", title: "\(a.name): \(rt.formatted())% годовых", text: "Ставка выше доходности вклада (\(dep.formatted())%). Каждый рубль досрочного погашения «приносит» \(rt.formatted())% без риска — выгоднее любых накоплений после подушки.", score: 72))
        }

        // 10. 50/30/20
        if let b = ref, b.income > 0, b.expense > 0 {
            var want = 0.0
            for (cat, v) in b.byCat where (L.category(cat).group ?? "want") == "want" { want += v }
            let wp = want / b.income
            if wp > 0.35 {
                out.append(.init(level: .info, icon: "⚖️", title: "Желания — \(Int((wp * 100).rounded()))% дохода", text: "По правилу 50/30/20 на «хотелки» стоит тратить до 30%. Разница — \(fmt((wp - 0.3) * b.income)) в месяц, которые могли бы идти в капитал.", score: 55))
            }
        }

        // 11. Источники дохода
        let inc3 = Month.last(3).map { L.monthStats($0) }
        var incByCat: [String: Double] = [:]
        for m in inc3 { for e in m.entries where e.tx.type == "income" { incByCat[e.tx.categoryId ?? "income_other", default: 0] += e.base } }
        let incTotal = incByCat.values.reduce(0, +)
        if incTotal > 0, let top = incByCat.values.max(), top / incTotal > 0.85 {
            out.append(.init(level: .info, icon: "🧩", title: "Один источник дохода", text: "\(Int((top / incTotal * 100).rounded()))% денег приходит из одного места. Второй источник (подработка по вашей профессии, проценты по вкладу, дивиденды) снижает риск и ускоряет рост капитала.", score: 42))
        }
        if inc3.count == 3, inc3[0].income > 0 {
            let last = inc3[2].income > 0 ? inc3[2].income : inc3[1].income
            if last > inc3[0].income * 1.1 {
                out.append(.init(level: .good, icon: "🚀", title: "Доход растёт: +\(Int(((last / inc3[0].income - 1) * 100).rounded()))%", text: "Главное правило — не повышать расходы вместе с доходом. Половину прироста сразу направляйте в накопления.", score: 28))
            }
        }

        // 12. Топ-продавец
        if let top = cur.byMerchant.max(by: { $0.value < $1.value }), cur.expense > 0, top.value / cur.expense > 0.15 {
            out.append(.init(level: .info, icon: "🏷️", title: "Больше всего — в «\(top.key)»", text: "\(fmt(top.value)) за месяц (\(Int((top.value / cur.expense * 100).rounded()))% расходов). Проверьте кэшбэк-категории банка для этого магазина.", score: 38))
        }

        // 13. Будни и выходные
        var we = 0.0, wd = 0.0
        var weD = Set<String>(), wdD = Set<String>()
        let cal = Calendar.current
        for e in Month.last(2).flatMap({ L.monthStats($0).entries }) where e.tx.type == "expense" {
            let w = cal.component(.weekday, from: e.date)
            if w == 1 || w == 7 { we += e.base; weD.insert(ISO.day(e.date)) } else { wd += e.base; wdD.insert(ISO.day(e.date)) }
        }
        if weD.count >= 3 && wdD.count >= 6 {
            let a = we / Double(weD.count), b = wd / Double(wdD.count)
            if b > 0 && a > b * 1.6 {
                out.append(.init(level: .info, icon: "🗓️", title: String(format: "В выходные тратите в %.1f× больше", a / b), text: "\(fmt(a)) в выходной день против \(fmt(b)) в будний. Планируйте выходные заранее с фиксированной суммой.", score: 36))
            }
        }

        // 14. Перспектива капитала
        let save = max(0, (avgInc > 0 ? avgInc : cur.income) - (avgExp > 0 ? avgExp : fc.projected))
        if save > 0 {
            let p = project(start: max(0, T.netWorth), monthly: save, annualPct: s.investReturn ?? 10, years: 10)
            out.append(.init(level: .good, icon: "🏔️", title: "Через 10 лет: \(fmt(p.total))", text: "Если инвестировать текущие сбережения (\(fmt(save))/мес) под \((s.investReturn ?? 10).formatted())% годовых. Из них \(fmt(p.total - p.invested)) — доход от сложного процента.", score: 20))
        }

        if L.flow.isEmpty {
            out.append(.init(level: .info, icon: "👋", title: "Добавьте первые операции", text: "Настройте автоматизацию в «Командах» (Настройки → Автоимпорт) или внесите операции вручную — рекомендации появятся сами.", score: 99))
        }
        return out.sorted { $0.score > $1.score }
    }

    /// Текстовый отчёт для анализа в Claude
    static func report(_ L: Ledger) -> String {
        let fmt = money(L)
        let T = L.totals
        var lines: [String] = []
        lines.append("# Финансовый отчёт (\(ISO.day())), валюта: \(L.base)")
        lines.append("\n## Капитал\n- Чистый капитал: \(fmt(T.netWorth))\n- Счета: \(fmt(T.accounts))\n- Активы: \(fmt(T.assets))\n- Кредиты: \(fmt(T.liabilities))\n- Мне должны: \(fmt(T.owedToMe))\n- Я должен: \(fmt(T.iOwe))")
        lines.append("\n## По месяцам\n| Месяц | Доходы | Расходы | Сбережения |\n|---|---|---|---|")
        for k in Month.last(6) {
            let s = L.monthStats(k)
            lines.append("| \(k) | \(Int(s.income)) | \(Int(s.expense)) | \(pct(s.savingsRate)) |")
        }
        let r = L.range(Month.last(3))
        lines.append("\n## Расходы по категориям (3 мес)")
        for (c, v) in r.byCat.sorted(by: { $0.value > $1.value }) { lines.append("- \(L.category(c).name): \(Int(v))") }
        lines.append("\n## Топ продавцов (3 мес)")
        for (m, v) in r.byMerchant.sorted(by: { $0.value > $1.value }).prefix(15) { lines.append("- \(m): \(Int(v))") }
        lines.append("\n## Долги")
        for d in L.data.debts where d.isAlive && d.closed != true { lines.append("- \(d.direction == "owed_to_me" ? "Мне должен" : "Я должен") \(d.person): \(d.left) \(d.currency)\(d.due.map { ", срок \($0)" } ?? "")") }
        lines.append("\n## Активы и обязательства")
        for a in L.data.assets where a.isAlive { lines.append("- \(a.kind.name) «\(a.name)»: \(a.value) \(a.currency)\(a.rate.map { ", ставка \($0)%" } ?? "")") }
        lines.append("\n## Подписки")
        for s in subscriptions(L) { lines.append("- \(s.merchant): ~\(Int(s.monthly))/мес") }
        lines.append("\n## Операции за 90 дней (дата;тип;сумма;валюта;категория;продавец;заметка)")
        let since = Date().addingTimeInterval(-90 * 86400)
        for e in L.entries.reversed() where e.date >= since {
            let t = e.tx
            lines.append([ISO.day(e.date), t.type, String(t.amount), t.currency ?? L.base, t.categoryId.map { L.category($0).name } ?? "", (t.merchant ?? "").replacingOccurrences(of: ";", with: ","), (t.note ?? "").replacingOccurrences(of: ";", with: ",")].joined(separator: ";"))
        }
        lines.append("\nПроанализируй мои финансы: на что уходит больше всего, где можно сэкономить, как увеличить доход и капитал. Дай конкретный план на 3 месяца.")
        return lines.joined(separator: "\n")
    }
}
