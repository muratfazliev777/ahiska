import AppIntents
import Foundation

// Действия приложения в «Командах» iPhone. Работают без открытия приложения,
// поэтому их можно ставить в автоматизации «Сообщение» и «Транзакция» (Wallet) с «Запускать сразу».

enum TxKindEnum: String, AppEnum {
    case expense, income
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Тип операции"
    static let caseDisplayRepresentations: [TxKindEnum: DisplayRepresentation] = [
        .expense: "Расход",
        .income: "Доход",
    ]
}

struct LogNotificationIntent: AppIntent {
    static let title: LocalizedStringResource = "Записать из SMS"
    static let description = IntentDescription("Распознаёт текст SMS или уведомления банка и записывает операцию: сумму, магазин, карту и категорию.")
    static let openAppWhenRun = false

    @Parameter(title: "Текст SMS")
    var text: String

    static var parameterSummary: some ParameterSummary {
        Summary("Записать операцию из \(\.$text)")
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = Store.shared
        store.reloadIfChanged()
        switch store.addFromText(text, hint: "sms") {
        case let .added(t): return .result(dialog: "Записано: \(store.describe(t))")
        case let .duplicate(t): return .result(dialog: "Уже есть: \(store.describe(t))")
        case .failed: return .result(dialog: "Сумма не найдена — сообщение сохранено в «Не распознано»")
        }
    }
}

struct LogApplePayIntent: AppIntent {
    static let title: LocalizedStringResource = "Записать оплату Apple Pay"
    static let description = IntentDescription("Для автоматизации «Транзакция»: передайте сумму, продавца и карту из Wallet.")
    static let openAppWhenRun = false

    @Parameter(title: "Сумма")
    var amount: String

    @Parameter(title: "Продавец")
    var merchant: String?

    @Parameter(title: "Карта")
    var card: String?

    static var parameterSummary: some ParameterSummary {
        Summary("Записать \(\.$amount) в \(\.$merchant) по \(\.$card)")
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = Store.shared
        store.reloadIfChanged()
        let line = "wallet|\(amount)|\(merchant ?? "")|\(card ?? "")"
        switch store.addFromText(line, hint: "wallet") {
        case let .added(t): return .result(dialog: "Записано: \(store.describe(t))")
        case let .duplicate(t): return .result(dialog: "Уже есть: \(store.describe(t))")
        case .failed: return .result(dialog: "Не удалось распознать сумму «\(amount)»")
        }
    }
}

struct AddTransactionIntent: AppIntent {
    static let title: LocalizedStringResource = "Добавить операцию"
    static let description = IntentDescription("Быстро записать расход или доход — например, по кнопке действия.")
    static let openAppWhenRun = false

    @Parameter(title: "Сумма")
    var amount: Double

    @Parameter(title: "Тип", default: .expense)
    var kind: TxKindEnum

    @Parameter(title: "На что / от кого")
    var merchant: String?

    static var parameterSummary: some ParameterSummary {
        Summary("\(\.$kind) \(\.$amount) — \(\.$merchant)")
    }

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = Store.shared
        store.reloadIfChanged()
        guard amount > 0 else { return .result(dialog: "Сумма должна быть больше нуля") }
        let type = kind == .income ? "income" : "expense"
        let d = store.data
        let cat = Parser.guessCategory(type: type, merchant: merchant, rules: d.rules, categories: d.categories)
        let acc = d.accounts.first { $0.id == d.settings.defaultAccountId && $0.isAlive } ?? store.accounts.first
        let t = Tx(id: newID(), type: type, amount: (amount * 100).rounded() / 100, currency: acc?.currency ?? store.base, accountId: acc?.id,
                   categoryId: cat, date: ISO.now, merchant: merchant ?? "", note: "", source: "quick", auto: true, updatedAt: ISO.now)
        store.saveTx(t)
        return .result(dialog: "Записано: \(store.describe(t))")
    }
}

struct MonthSummaryIntent: AppIntent {
    static let title: LocalizedStringResource = "Сводка за месяц"
    static let description = IntentDescription("Сколько потрачено и заработано в этом месяце.")
    static let openAppWhenRun = false

    @MainActor
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let store = Store.shared
        store.reloadIfChanged()
        let L = store.ledger
        let s = L.monthStats(Month.current)
        let fc = L.forecast()
        let text = "Сегодня: \(store.fmt(L.todayExpense())). За месяц: расходы \(store.fmt(s.expense)), доходы \(store.fmt(s.income)). Прогноз расходов — \(store.fmt(fc.projected))."
        return .result(dialog: "\(text)")
    }
}

struct FinanceShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddTransactionIntent(), phrases: ["Добавь расход в \(.applicationName)", "Записать трату в \(.applicationName)"], shortTitle: "Добавить операцию", systemImageName: "plus.circle.fill")
        AppShortcut(intent: LogNotificationIntent(), phrases: ["Записать SMS в \(.applicationName)"], shortTitle: "Записать из SMS", systemImageName: "message.fill")
        AppShortcut(intent: LogApplePayIntent(), phrases: ["Записать оплату в \(.applicationName)"], shortTitle: "Оплата Apple Pay", systemImageName: "creditcard.fill")
        AppShortcut(intent: MonthSummaryIntent(), phrases: ["Сколько я потратил в \(.applicationName)", "Сводка \(.applicationName)"], shortTitle: "Сводка за месяц", systemImageName: "chart.pie.fill")
    }
}
