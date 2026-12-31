import Foundation

// Модель данных совместима с веб-версией (finance/DATA_FORMAT.md):
// резервная копия JSON из веб-приложения открывается здесь как есть.

protocol Record: Codable, Identifiable {
    var id: String { get }
    var updatedAt: String? { get set }
    var deleted: Bool? { get set }
}

extension Record {
    var isAlive: Bool { deleted != true }
}

struct AppSettings: Codable {
    var baseCurrency: String = "RUB"
    var rates: [String: Double] = AppSettings.defaultRates
    var monthlyBudget: Double?
    var savingsGoalPct: Double?
    var depositRate: Double?
    var investReturn: Double?
    var theme: String?
    var name: String?
    var onboarded: Bool?
    var defaultAccountId: String?
    var updatedAt: String?
    var faceID: Bool?
    var notifyDebts: Bool?
    var notifyAuto: Bool?

    /// Курсы хранятся как «сколько RUB стоит 1 единица валюты»
    static let defaultRates: [String: Double] = [
        "RUB": 1, "USD": 92, "EUR": 100, "KZT": 0.18, "UZS": 0.0073, "TRY": 2.6, "GBP": 118,
        "CNY": 12.7, "KGS": 1.06, "AZN": 54, "GEL": 34, "AMD": 0.24, "BYN": 28, "UAH": 2.2,
    ]

    init() {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        baseCurrency = try c.decodeIfPresent(String.self, forKey: .baseCurrency) ?? "RUB"
        rates = AppSettings.defaultRates.merging(try c.decodeIfPresent([String: Double].self, forKey: .rates) ?? [:]) { _, new in new }
        monthlyBudget = try? c.decodeIfPresent(Double.self, forKey: .monthlyBudget)
        savingsGoalPct = try? c.decodeIfPresent(Double.self, forKey: .savingsGoalPct)
        depositRate = try? c.decodeIfPresent(Double.self, forKey: .depositRate)
        investReturn = try? c.decodeIfPresent(Double.self, forKey: .investReturn)
        theme = try? c.decodeIfPresent(String.self, forKey: .theme)
        name = try? c.decodeIfPresent(String.self, forKey: .name)
        onboarded = try? c.decodeIfPresent(Bool.self, forKey: .onboarded)
        defaultAccountId = try? c.decodeIfPresent(String.self, forKey: .defaultAccountId)
        updatedAt = try? c.decodeIfPresent(String.self, forKey: .updatedAt)
        faceID = try? c.decodeIfPresent(Bool.self, forKey: .faceID)
        notifyDebts = try? c.decodeIfPresent(Bool.self, forKey: .notifyDebts)
        notifyAuto = try? c.decodeIfPresent(Bool.self, forKey: .notifyAuto)
    }
}

struct Account: Record, Hashable {
    var id: String
    var name: String
    var type: String // card | cash | savings | credit
    var currency: String
    var initial: Double?
    var last4: String?
    var color: String?
    var archived: Bool?
    var updatedAt: String?
    var deleted: Bool?
}

struct Category: Record, Hashable {
    var id: String
    var name: String
    var icon: String
    var color: String
    var kind: String // expense | income
    var group: String? // need | want | save
    var budget: Double?
    var updatedAt: String?
    var deleted: Bool?
}

/// Операция. (Не `Transaction`, чтобы не конфликтовать со SwiftUI.Transaction)
struct Tx: Record, Hashable {
    var id: String
    var type: String // expense | income | transfer | debt
    var amount: Double
    var currency: String?
    var accountId: String?
    var toAccountId: String?
    var toAmount: Double?
    var categoryId: String?
    var date: String
    var merchant: String?
    var note: String?
    var source: String? // manual | sms | wallet | quick | import
    var raw: String?
    var balanceAfter: Double?
    var auto: Bool?
    var excluded: Bool?
    var direction: String? // для debt: in | out
    var debtId: String?
    var updatedAt: String?
    var deleted: Bool?
}

struct Payment: Codable, Hashable, Identifiable {
    var id: String
    var amount: Double
    var date: String
}

struct Debt: Record, Hashable {
    var id: String
    var direction: String // owed_to_me | i_owe
    var person: String
    var amount: Double
    var currency: String
    var date: String
    var due: String?
    var note: String?
    var payments: [Payment]?
    var closed: Bool?
    var updatedAt: String?
    var deleted: Bool?

    var paid: Double { (payments ?? []).reduce(0) { $0 + $1.amount } }
    var left: Double { max(0, amount - paid) }
}

struct HistoryPoint: Codable, Hashable {
    var date: String
    var value: Double
}

struct Asset: Record, Hashable {
    var id: String
    var type: String
    var name: String
    var value: Double
    var currency: String
    var rate: Double?
    var payment: Double?
    var note: String?
    var history: [HistoryPoint]?
    var updatedAt: String?
    var deleted: Bool?

    var kind: AssetKind { AssetKind.all[type] ?? AssetKind.all["other"]! }
}

struct Goal: Record, Hashable {
    var id: String
    var icon: String?
    var name: String
    var target: Double
    var saved: Double
    var due: String?
    var updatedAt: String?
    var deleted: Bool?
}

struct Rule: Record, Hashable {
    var id: String
    var pattern: String
    var categoryId: String
    var updatedAt: String?
    var deleted: Bool?
}

struct FailedItem: Codable, Hashable, Identifiable {
    var id: String
    var text: String
    var date: String
}

struct Inbox: Codable {
    var processed: [Int]?
    var failed: [FailedItem]?
}

struct FinanceData: Codable {
    var schema: Int? = 1
    var settings: AppSettings
    var accounts: [Account]
    var categories: [Category]
    var transactions: [Tx]
    var debts: [Debt]
    var assets: [Asset]
    var goals: [Goal]
    var rules: [Rule]
    var snapshots: [String: Double]
    var inbox: Inbox?

    enum CodingKeys: String, CodingKey {
        case schema, settings, accounts, categories, transactions, debts, assets, goals, rules, snapshots, inbox
    }

    init(settings: AppSettings, accounts: [Account], categories: [Category]) {
        self.settings = settings
        self.accounts = accounts
        self.categories = categories
        transactions = []
        debts = []
        assets = []
        goals = []
        rules = []
        snapshots = [:]
        inbox = Inbox(processed: [], failed: [])
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        schema = try? c.decodeIfPresent(Int.self, forKey: .schema)
        settings = (try? c.decodeIfPresent(AppSettings.self, forKey: .settings)) ?? AppSettings()
        accounts = FinanceData.lenient(c, .accounts)
        categories = FinanceData.lenient(c, .categories)
        transactions = FinanceData.lenient(c, .transactions)
        debts = FinanceData.lenient(c, .debts)
        assets = FinanceData.lenient(c, .assets)
        goals = FinanceData.lenient(c, .goals)
        rules = FinanceData.lenient(c, .rules)
        snapshots = (try? c.decodeIfPresent([String: Double].self, forKey: .snapshots)) ?? [:]
        inbox = (try? c.decodeIfPresent(Inbox.self, forKey: .inbox)) ?? Inbox(processed: [], failed: [])
    }

    /// Одна битая запись не должна ломать загрузку всего файла
    private static func lenient<T: Decodable>(_ c: KeyedDecodingContainer<CodingKeys>, _ key: CodingKeys) -> [T] {
        guard var arr = try? c.nestedUnkeyedContainer(forKey: key) else { return [] }
        var out: [T] = []
        while !arr.isAtEnd {
            if let v = try? arr.decode(T.self) { out.append(v) }
            else if (try? arr.decode(Skip.self)) == nil { break }
        }
        return out
    }
    private struct Skip: Decodable {}
}

struct AssetKind {
    let name: String
    let icon: String
    let liquid: Bool
    let liability: Bool

    static let order = ["cash", "deposit", "stocks", "bonds", "crypto", "gold", "realty", "car", "business", "other", "loan", "mortgage", "creditcard"]
    static let all: [String: AssetKind] = [
        "cash": .init(name: "Наличные", icon: "💵", liquid: true, liability: false),
        "deposit": .init(name: "Вклад / накопит. счёт", icon: "🏦", liquid: true, liability: false),
        "stocks": .init(name: "Акции и фонды", icon: "📈", liquid: true, liability: false),
        "bonds": .init(name: "Облигации", icon: "📜", liquid: true, liability: false),
        "crypto": .init(name: "Криптовалюта", icon: "🪙", liquid: true, liability: false),
        "gold": .init(name: "Золото", icon: "🥇", liquid: true, liability: false),
        "realty": .init(name: "Недвижимость", icon: "🏢", liquid: false, liability: false),
        "car": .init(name: "Автомобиль", icon: "🚗", liquid: false, liability: false),
        "business": .init(name: "Бизнес / доля", icon: "🏪", liquid: false, liability: false),
        "other": .init(name: "Другое", icon: "📦", liquid: false, liability: false),
        "loan": .init(name: "Кредит", icon: "💳", liquid: false, liability: true),
        "mortgage": .init(name: "Ипотека", icon: "🏠", liquid: false, liability: true),
        "creditcard": .init(name: "Кредитная карта", icon: "💳", liquid: false, liability: true),
    ]
}

enum AccountKind {
    static let order = ["card", "cash", "savings", "credit"]
    static let icon: [String: String] = ["card": "💳", "cash": "💵", "savings": "🏦", "credit": "🔴"]
    static let name: [String: String] = ["card": "Карта", "cash": "Наличные", "savings": "Накопительный", "credit": "Кредитка"]
}

func newID() -> String {
    String(Int(Date().timeIntervalSince1970 * 1000), radix: 36) + String(UUID().uuidString.prefix(6)).lowercased()
}
