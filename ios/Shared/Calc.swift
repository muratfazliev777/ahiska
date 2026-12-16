import Foundation

// MARK: - Даты

enum ISO {
    static let full: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()
    static let plain = ISO8601DateFormatter()
    static let dayFmt: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    static func date(_ s: String?) -> Date {
        guard let s, !s.isEmpty else { return .distantPast }
        if let d = full.date(from: s) ?? plain.date(from: s) { return d }
        if let d = dayFmt.date(from: String(s.prefix(10))) { return d.addingTimeInterval(12 * 3600) }
        return .distantPast
    }
    static func string(_ d: Date = Date()) -> String { full.string(from: d) }
    static func day(_ d: Date = Date()) -> String { dayFmt.string(from: d) }
    static var now: String { string() }
}

enum Month {
    static func key(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month], from: d)
        return String(format: "%04d-%02d", c.year ?? 0, c.month ?? 0)
    }
    static var current: String { key(Date()) }
    static func add(_ key: String, _ n: Int) -> String {
        let p = key.split(separator: "-").compactMap { Int($0) }
        guard p.count == 2 else { return key }
        var c = DateComponents()
        c.year = p[0]
        c.month = p[1] + n
        c.day = 1
        return Month.key(Calendar.current.date(from: c) ?? Date())
    }
    static func days(_ key: String) -> Int {
        let p = key.split(separator: "-").compactMap { Int($0) }
        guard p.count == 2, let d = Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: 1)) else { return 30 }
        return Calendar.current.range(of: .day, in: .month, for: d)?.count ?? 30
    }
    static func last(_ n: Int, from: String = Month.current) -> [String] {
        (0..<n).reversed().map { add(from, -$0) }
    }
    static let short = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]
    static let full = ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"]
    static func idx(_ key: String) -> Int { max(0, min(11, (Int(key.split(separator: "-").last ?? "1") ?? 1) - 1)) }
    static func shortName(_ key: String) -> String { short[idx(key)] }
    static func name(_ key: String) -> String { "\(full[idx(key)]) \(key.prefix(4))" }
}

// MARK: - Деньги

enum Money {
    static let symbols: [String: String] = [
        "RUB": "₽", "USD": "$", "EUR": "€", "KZT": "₸", "UZS": "сум", "TRY": "₺", "KGS": "сом", "GBP": "£",
        "CNY": "¥", "UAH": "₴", "BYN": "Br", "AZN": "₼", "GEL": "₾", "AMD": "֏",
    ]
    static let currencies = ["RUB", "USD", "EUR", "KZT", "UZS", "TRY", "KGS", "AZN", "GEL", "AMD", "BYN", "UAH", "GBP", "CNY"]

    private static let fmt0: NumberFormatter = make(0)
    private static let fmt2: NumberFormatter = make(2)
    private static func make(_ d: Int) -> NumberFormatter {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "ru_RU")
        f.numberStyle = .decimal
        f.minimumFractionDigits = d
        f.maximumFractionDigits = d
        f.groupingSeparator = "\u{00a0}"
        return f
    }

    static func format(_ v: Double, _ cur: String, sign: Bool = false, decimals: Int? = nil) -> String {
        let a = abs(v)
        let d = decimals ?? ((a < 1000 && Int((a * 100).rounded()) % 100 != 0) ? 2 : 0)
        let s = (d == 2 ? fmt2 : fmt0).string(from: NSNumber(value: a)) ?? "\(a)"
        let pre = v < 0 ? "−" : (sign && v > 0 ? "+" : "")
        return "\(pre)\(s)\u{00a0}\(symbols[cur] ?? cur)"
    }

    static func short(_ v: Double) -> String {
        let a = abs(v)
        let pre = v < 0 ? "−" : ""
        if a >= 1_000_000 { return pre + String(format: "%.1f", a / 1_000_000).replacingOccurrences(of: ".0", with: "").replacingOccurrences(of: ".", with: ",") + "м" }
        if a >= 1000 { return pre + "\(Int((a / 1000).rounded()))к" }
        return pre + "\(Int(a.rounded()))"
    }

    static func parse(_ s: String) -> Double? {
        let t = s.replacingOccurrences(of: " ", with: "").replacingOccurrences(of: "\u{00a0}", with: "").replacingOccurrences(of: ",", with: ".")
        return Double(t)
    }
}

func pct(_ v: Double?) -> String {
    guard let v, v.isFinite else { return "—" }
    return "\(Int((v * 100).rounded()))%"
}

// MARK: - Леджер: всё посчитанное по данным

struct Entry {
    let tx: Tx
    let date: Date
    let month: String
    let day: Int
    let base: Double
}

struct MonthStats {
    var key: String = ""
    var income: Double = 0
    var expense: Double = 0
    var byCat: [String: Double] = [:]
    var byMerchant: [String: Double] = [:]
    var count: Int = 0
    var entries: [Entry] = []
    var net: Double { income - expense }
    var savingsRate: Double? { income > 0 ? net / income : nil }
}

struct Totals {
    var accounts: Double = 0
    var assets: Double = 0
    var liabilities: Double = 0
    var owedToMe: Double = 0
    var iOwe: Double = 0
    var liquid: Double = 0
    var netWorth: Double = 0
}

final class Ledger {
    let data: FinanceData
    let entries: [Entry]
    let flow: [Entry]
    private(set) var balances: [String: Double] = [:]
    private(set) var totals = Totals()
    private var monthCache: [String: MonthStats] = [:]
    private let catMap: [String: Category]

    var base: String { data.settings.baseCurrency }

    init(_ data: FinanceData) {
        self.data = data
        var cm: [String: Category] = [:]
        for c in data.categories { cm[c.id] = c }
        catMap = cm
        let cal = Calendar.current
        let rates = data.settings.rates
        let baseToRub = rates[data.settings.baseCurrency] ?? 1
        func conv(_ a: Double, _ cur: String?) -> Double {
            guard let cur, cur != data.settings.baseCurrency else { return a }
            return a * (rates[cur] ?? 1) / baseToRub
        }
        var es: [Entry] = []
        es.reserveCapacity(data.transactions.count)
        for t in data.transactions where t.isAlive {
            let d = ISO.date(t.date)
            es.append(Entry(tx: t, date: d, month: Month.key(d), day: cal.component(.day, from: d), base: conv(t.amount, t.currency)))
        }
        es.sort { $0.date > $1.date }
        entries = es
        flow = es.filter { ($0.tx.type == "income" || $0.tx.type == "expense") && $0.tx.excluded != true }

        // балансы счетов
        var b: [String: Double] = [:]
        for a in data.accounts { b[a.id] = a.initial ?? 0 }
        for e in es {
            let t = e.tx
            let a = t.amount
            switch t.type {
            case "income": if let id = t.accountId { b[id, default: 0] += a }
            case "expense": if let id = t.accountId { b[id, default: 0] -= a }
            case "transfer":
                if let id = t.accountId { b[id, default: 0] -= a }
                if let id = t.toAccountId { b[id, default: 0] += t.toAmount ?? a }
            case "debt": if let id = t.accountId { b[id, default: 0] += t.direction == "in" ? a : -a }
            default: break
            }
        }
        balances = b

        var T = Totals()
        for a in data.accounts where a.isAlive && a.archived != true { T.accounts += conv(b[a.id] ?? 0, a.currency) }
        var liquidAssets = 0.0
        for a in data.assets where a.isAlive {
            let v = conv(a.value, a.currency)
            if a.kind.liability { T.liabilities += v } else { T.assets += v }
            if a.kind.liquid { liquidAssets += v }
        }
        for d in data.debts where d.isAlive && d.closed != true {
            let v = conv(d.left, d.currency)
            if d.direction == "owed_to_me" { T.owedToMe += v } else { T.iOwe += v }
        }
        T.liquid = T.accounts + liquidAssets
        T.netWorth = T.accounts + T.assets + T.owedToMe - T.iOwe - T.liabilities
        totals = T
    }

    func rate(_ cur: String?) -> Double {
        guard let cur, cur != base else { return 1 }
        return (data.settings.rates[cur] ?? 1) / (data.settings.rates[base] ?? 1)
    }
    func toBase(_ a: Double, _ cur: String?) -> Double { a * rate(cur) }
    func balance(_ id: String) -> Double { balances[id] ?? 0 }

    func category(_ id: String?) -> Category {
        if let id, let c = catMap[id] { return c }
        return Category(id: id ?? "none", name: "Без категории", icon: "•", color: "#a1a1aa", kind: "expense")
    }
    func account(_ id: String?) -> Account? { data.accounts.first { $0.id == id } }

    func monthStats(_ key: String) -> MonthStats {
        if let s = monthCache[key] { return s }
        var s = MonthStats(key: key)
        for e in flow where e.month == key {
            s.count += 1
            s.entries.append(e)
            if e.tx.type == "income" { s.income += e.base }
            else {
                s.expense += e.base
                s.byCat[e.tx.categoryId ?? "other", default: 0] += e.base
                let m = (e.tx.merchant ?? "").trimmingCharacters(in: .whitespaces)
                if !m.isEmpty { s.byMerchant[m, default: 0] += e.base }
            }
        }
        monthCache[key] = s
        return s
    }

    /// Только операции до дня N включительно — для честного сравнения «на ту же дату»
    func monthStats(_ key: String, upToDay day: Int) -> MonthStats {
        var s = MonthStats(key: key)
        for e in monthStats(key).entries where e.day <= day {
            s.count += 1
            if e.tx.type == "income" { s.income += e.base }
            else {
                s.expense += e.base
                s.byCat[e.tx.categoryId ?? "other", default: 0] += e.base
            }
        }
        return s
    }

    func range(_ keys: [String]) -> MonthStats {
        var r = MonthStats(key: keys.last ?? "")
        for k in keys {
            let s = monthStats(k)
            r.income += s.income
            r.expense += s.expense
            r.count += s.count
            r.entries += s.entries
            for (c, v) in s.byCat { r.byCat[c, default: 0] += v }
            for (c, v) in s.byMerchant { r.byMerchant[c, default: 0] += v }
        }
        return r
    }

    func todayExpense() -> Double {
        let cal = Calendar.current
        return flow.filter { $0.tx.type == "expense" && cal.isDateInToday($0.date) }.reduce(0) { $0 + $1.base }
    }

    /// Прогноз расходов к концу месяца: потрачено + сколько обычно тратится после этой даты
    func forecast(_ key: String = Month.current) -> (spent: Double, projected: Double, passed: Int, days: Int, perDay: Double) {
        let s = monthStats(key)
        let days = Month.days(key)
        let isCurrent = key == Month.current
        let passed = isCurrent ? Calendar.current.component(.day, from: Date()) : days
        var projected = passed > 0 ? s.expense / Double(passed) * Double(days) : s.expense
        if isCurrent {
            let prev = (1...3).map { Month.add(key, -$0) }.map { (full: monthStats($0).expense, upTo: monthStats($0, upToDay: passed).expense) }.filter { $0.full > 0 }
            if !prev.isEmpty { projected = s.expense + prev.reduce(0) { $0 + ($1.full - $1.upTo) } / Double(prev.count) }
        }
        return (s.expense, projected, passed, days, passed > 0 ? s.expense / Double(passed) : 0)
    }

    func dailyCumulative(_ key: String) -> [Double] {
        var arr = Array(repeating: 0.0, count: Month.days(key))
        for e in monthStats(key).entries where e.tx.type == "expense" {
            if e.day >= 1 && e.day <= arr.count { arr[e.day - 1] += e.base }
        }
        var acc = 0.0
        return arr.map { acc += $0; return acc }
    }
}
