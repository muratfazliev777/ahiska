import Foundation

enum Defaults {
    static let categories: [Category] = [
        .init(id: "groceries", name: "Продукты", icon: "🛒", color: "#34d399", kind: "expense", group: "need"),
        .init(id: "cafe", name: "Кафе и доставка", icon: "☕️", color: "#f59e0b", kind: "expense", group: "want"),
        .init(id: "transport", name: "Транспорт", icon: "🚕", color: "#60a5fa", kind: "expense", group: "need"),
        .init(id: "car", name: "Авто и топливо", icon: "⛽️", color: "#38bdf8", kind: "expense", group: "need"),
        .init(id: "home", name: "Дом и ЖКХ", icon: "🏠", color: "#a78bfa", kind: "expense", group: "need"),
        .init(id: "communication", name: "Связь и интернет", icon: "📶", color: "#22d3ee", kind: "expense", group: "need"),
        .init(id: "subscriptions", name: "Подписки", icon: "🔁", color: "#f472b6", kind: "expense", group: "want"),
        .init(id: "shopping", name: "Покупки", icon: "🛍️", color: "#fb7185", kind: "expense", group: "want"),
        .init(id: "clothes", name: "Одежда", icon: "👕", color: "#e879f9", kind: "expense", group: "want"),
        .init(id: "health", name: "Здоровье", icon: "💊", color: "#4ade80", kind: "expense", group: "need"),
        .init(id: "beauty", name: "Красота", icon: "💅", color: "#f9a8d4", kind: "expense", group: "want"),
        .init(id: "sport", name: "Спорт", icon: "🏋️", color: "#2dd4bf", kind: "expense", group: "want"),
        .init(id: "education", name: "Образование", icon: "📚", color: "#818cf8", kind: "expense", group: "save"),
        .init(id: "entertainment", name: "Развлечения", icon: "🎬", color: "#fbbf24", kind: "expense", group: "want"),
        .init(id: "family", name: "Семья и дети", icon: "👨‍👩‍👧", color: "#fdba74", kind: "expense", group: "need"),
        .init(id: "gifts", name: "Подарки", icon: "🎁", color: "#fca5a5", kind: "expense", group: "want"),
        .init(id: "travel", name: "Путешествия", icon: "✈️", color: "#7dd3fc", kind: "expense", group: "want"),
        .init(id: "transfers", name: "Переводы людям", icon: "↗️", color: "#94a3b8", kind: "expense", group: "want"),
        .init(id: "loans", name: "Кредиты и %", icon: "🏦", color: "#f87171", kind: "expense", group: "save"),
        .init(id: "other", name: "Другое", icon: "•••", color: "#a1a1aa", kind: "expense", group: "want"),
        .init(id: "salary", name: "Зарплата", icon: "💼", color: "#34d399", kind: "income"),
        .init(id: "business", name: "Бизнес", icon: "📈", color: "#22c55e", kind: "income"),
        .init(id: "freelance", name: "Подработка", icon: "🧑‍💻", color: "#2dd4bf", kind: "income"),
        .init(id: "invest_income", name: "Инвестиции и %", icon: "💹", color: "#60a5fa", kind: "income"),
        .init(id: "cashback", name: "Кэшбэк и бонусы", icon: "🎯", color: "#fbbf24", kind: "income"),
        .init(id: "transfers_in", name: "Переводы от людей", icon: "↘️", color: "#94a3b8", kind: "income"),
        .init(id: "income_other", name: "Прочие доходы", icon: "✨", color: "#a78bfa", kind: "income"),
    ]

    static func data(currency: String = "RUB") -> FinanceData {
        var s = AppSettings()
        s.baseCurrency = currency
        s.savingsGoalPct = 20
        s.depositRate = 14
        s.investReturn = 10
        s.theme = "dark"
        s.defaultAccountId = "acc_card"
        s.updatedAt = ISO.now
        s.notifyAuto = true
        s.notifyDebts = true
        let t = ISO.now
        let accounts = [
            Account(id: "acc_card", name: "Основная карта", type: "card", currency: currency, initial: 0, last4: "", color: "#6366f1", updatedAt: t),
            Account(id: "acc_cash", name: "Наличные", type: "cash", currency: currency, initial: 0, last4: "", color: "#10b981", updatedAt: t),
        ]
        return FinanceData(settings: s, accounts: accounts, categories: categories.map { var c = $0; c.budget = 0; c.updatedAt = t; return c })
    }

    /// Новые категории по умолчанию, которых нет в загруженных данных
    static func migrate(_ d: inout FinanceData) {
        for c in categories where !d.categories.contains(where: { $0.id == c.id }) { d.categories.append(c) }
        if d.inbox == nil { d.inbox = Inbox(processed: [], failed: []) }
    }

    // MARK: Демо
    static func demo(currency: String = "RUB") -> FinanceData {
        var d = data(currency: currency)
        let k = 1 / (d.settings.rates[currency] ?? 1)
        func m(_ v: Double) -> Double { (v * k * 100).rounded() / 100 }
        var rng = SystemRandomNumberGenerator()
        func r(_ a: Double, _ b: Double) -> Double { Double.random(in: a...b, using: &rng) }
        func pick(_ a: [String]) -> String { a.randomElement(using: &rng) ?? a[0] }
        let t0 = ISO.now
        d.settings.onboarded = true
        d.accounts = [
            Account(id: "acc_card", name: "Т-Банк Black", type: "card", currency: currency, initial: m(64000), last4: "4455", color: "#f59e0b", updatedAt: t0),
            Account(id: "acc_sber", name: "Сбер", type: "card", currency: currency, initial: m(18000), last4: "1234", color: "#10b981", updatedAt: t0),
            Account(id: "acc_cash", name: "Наличные", type: "cash", currency: currency, initial: m(9000), last4: "", color: "#84cc16", updatedAt: t0),
            Account(id: "acc_save", name: "Накопительный", type: "savings", currency: currency, initial: m(150000), last4: "", color: "#6366f1", updatedAt: t0),
        ]
        var tx: [Tx] = []
        let cal = Calendar.current
        func add(_ daysAgo: Int, _ type: String, _ amount: Double, _ cat: String?, _ merchant: String, _ acc: String = "acc_card", _ src: String = "sms") {
            var dt = cal.date(byAdding: .day, value: -daysAgo, to: Date()) ?? Date()
            dt = cal.date(bySettingHour: Int(r(8, 21)), minute: Int(r(0, 59)), second: 0, of: dt) ?? dt
            if dt > Date() { dt = Date().addingTimeInterval(-Double(Int(r(60, 3000)))) }
            tx.append(Tx(id: newID(), type: type, amount: m(amount), currency: currency, accountId: acc, categoryId: cat, date: ISO.string(dt), merchant: merchant, note: "", source: src, auto: src != "manual", updatedAt: t0))
        }
        for i in stride(from: 110, through: 0, by: -1) {
            let dt = cal.date(byAdding: .day, value: -i, to: Date()) ?? Date()
            let day = cal.component(.day, from: dt)
            let wd = cal.component(.weekday, from: dt) // 1 = вс, 7 = сб
            let weekend = wd == 1 || wd == 7
            if day == 5 { add(i, "income", 95000, "salary", "ООО «Вектор» зарплата", "acc_card") }
            if day == 20 { add(i, "income", 55000, "salary", "ООО «Вектор» аванс", "acc_sber") }
            if day == 6 {
                tx.append(Tx(id: newID(), type: "transfer", amount: m(25000), currency: currency, accountId: "acc_card", toAccountId: "acc_save", date: ISO.string(dt), source: "manual", updatedAt: t0))
            }
            if day == 12 && i % 2 == 1 { add(i, "income", r(8000, 22000).rounded(), "freelance", "Заказ: дизайн сайта", "acc_card", "manual") }
            if day == 28 { add(i, "income", r(900, 1800).rounded(), "cashback", "Кэшбэк Т-Банк") }
            if r(0, 1) < 0.75 { add(i, "expense", r(250, 2400).rounded(), "groceries", pick(["PYATEROCHKA", "MAGNIT", "VKUSVILL", "PEREKRESTOK", "Самокат"])) }
            if r(0, 1) < (weekend ? 0.8 : 0.45) { add(i, "expense", r(180, weekend ? 3200 : 900).rounded(), "cafe", pick(["Surf Coffee", "Вкусно и точка", "Додо Пицца", "Яндекс Еда", "Cofix"])) }
            if r(0, 1) < 0.5 { add(i, "expense", r(160, 750).rounded(), "transport", pick(["YANDEX*GO", "Метро", "Whoosh"])) }
            if r(0, 1) < 0.12 { add(i, "expense", r(800, 6500).rounded(), "shopping", pick(["WILDBERRIES", "OZON", "Яндекс Маркет"]), "acc_card", "wallet") }
            if r(0, 1) < 0.05 { add(i, "expense", r(300, 2500).rounded(), "health", "Аптека Ригла") }
            if r(0, 1) < 0.06 { add(i, "expense", r(600, 3500).rounded(), "entertainment", pick(["Кинопоиск Афиша", "Steam", "Боулинг"])) }
            if day == 10 { add(i, "expense", 6200, "home", "ЖКХ квартплата", "acc_sber") }
            if day == 3 { add(i, "expense", 799, "subscriptions", "NETFLIX.COM") }
            if day == 8 { add(i, "expense", 399, "subscriptions", "Яндекс Плюс") }
            if day == 15 { add(i, "expense", 1990, "subscriptions", "OPENAI *CHATGPT") }
            if day == 17 { add(i, "expense", 650, "communication", "MTS") }
            if day == 22 { add(i, "expense", 2900, "sport", "X-Fit") }
            if day == 25 && i < 80 { add(i, "expense", r(2500, 4500).rounded(), "car", "ЛУКОЙЛ АЗС") }
            if day == 18 && i < 40 { add(i, "expense", 7800, "clothes", "ZARA") }
        }
        d.transactions = tx
        func ds(_ n: Int) -> String { ISO.day(cal.date(byAdding: .day, value: n, to: Date()) ?? Date()) }
        d.debts = [
            Debt(id: newID(), direction: "owed_to_me", person: "Артём", amount: m(15000), currency: currency, date: ds(-40), due: ds(-5), note: "На ремонт машины", payments: [Payment(id: newID(), amount: m(5000), date: ds(-12))], updatedAt: t0),
            Debt(id: newID(), direction: "owed_to_me", person: "Лейла", amount: m(3500), currency: currency, date: ds(-6), due: ds(20), note: "Билеты на концерт", payments: [], updatedAt: t0),
            Debt(id: newID(), direction: "i_owe", person: "Руслан", amount: m(20000), currency: currency, date: ds(-25), due: ds(10), note: "Занял до зарплаты", payments: [], updatedAt: t0),
        ]
        d.assets = [
            Asset(id: newID(), type: "stocks", name: "Брокерский счёт (фонды)", value: m(186000), currency: currency, history: [.init(date: ds(-60), value: m(171000)), .init(date: ds(-1), value: m(186000))], updatedAt: t0),
            Asset(id: newID(), type: "crypto", name: "USDT", value: 1200, currency: "USD", history: [.init(date: ds(-30), value: 1200)], updatedAt: t0),
            Asset(id: newID(), type: "gold", name: "Золото 10 г", value: m(84000), currency: currency, history: [.init(date: ds(-90), value: m(72000)), .init(date: ds(-2), value: m(84000))], updatedAt: t0),
            Asset(id: newID(), type: "car", name: "Kia Rio 2019", value: m(1250000), currency: currency, history: [.init(date: ds(-100), value: m(1250000))], updatedAt: t0),
            Asset(id: newID(), type: "loan", name: "Автокредит", value: m(310000), currency: currency, rate: 21.9, payment: m(14500), history: [.init(date: ds(-30), value: m(323000)), .init(date: ds(-1), value: m(310000))], updatedAt: t0),
        ]
        d.goals = [
            Goal(id: newID(), icon: "🛟", name: "Подушка безопасности", target: m(450000), saved: m(150000), due: ds(300), updatedAt: t0),
            Goal(id: newID(), icon: "✈️", name: "Отпуск в Турции", target: m(180000), saved: m(62000), due: ds(160), updatedAt: t0),
        ]
        if let i = d.categories.firstIndex(where: { $0.id == "cafe" }) { d.categories[i].budget = m(15000) }
        if let i = d.categories.firstIndex(where: { $0.id == "groceries" }) { d.categories[i].budget = m(30000) }
        for i in stride(from: 5, through: 1, by: -1) {
            let key = Month.add(Month.current, -i)
            d.snapshots[key] = m(1_550_000 + Double(5 - i) * 21000 + r(-8000, 8000)).rounded()
        }
        return d
    }
}
