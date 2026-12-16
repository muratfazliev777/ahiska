import Foundation
import Observation
import SwiftUI
import UserNotifications
import WidgetKit

@MainActor
@Observable
final class Store {
    static let shared = Store()

    private(set) var data: FinanceData
    private(set) var ledger: Ledger
    var syncState: SyncState = .idle

    enum SyncState: Equatable { case idle, busy, ok(Date), error(String) }

    private init() {
        var d: FinanceData
        if ProcessInfo.processInfo.arguments.contains("-demoData") {
            d = Defaults.demo()
        } else {
            d = Storage.load() ?? Defaults.data()
        }
        Defaults.migrate(&d)
        data = d
        ledger = Ledger(d)
        snapshot()
    }

    var L: Ledger { ledger }
    var base: String { data.settings.baseCurrency }
    func fmt(_ v: Double, sign: Bool = false) -> String { Money.format(v, base, sign: sign) }

    // MARK: изменение данных
    func mutate(_ f: (inout FinanceData) -> Void) {
        f(&data)
        commit()
    }

    func replaceAll(_ d: FinanceData) {
        var d = d
        Defaults.migrate(&d)
        data = d
        commit()
    }

    private func commit() {
        ledger = Ledger(data)
        snapshot()
        if !ProcessInfo.processInfo.arguments.contains("-demoData") { Storage.save(data) }
        WidgetCenter.shared.reloadAllTimelines()
        Notifier.rescheduleDebts(data)
        Sync.schedule()
    }

    /// Перечитать файл, если его изменил другой процесс (например, команда iPhone)
    func reloadIfChanged() {
        guard !ProcessInfo.processInfo.arguments.contains("-demoData"), let d = Storage.load() else { return }
        if (d.transactions.count, d.settings.updatedAt) != (data.transactions.count, data.settings.updatedAt) || d.transactions.last?.id != data.transactions.last?.id {
            var m = Sync.merge(local: data, remote: d)
            Defaults.migrate(&m)
            data = m
            ledger = Ledger(m)
        }
    }

    private func snapshot() {
        let k = Month.current
        let v = ledger.totals.netWorth.rounded()
        if data.snapshots[k] != v { data.snapshots[k] = v }
    }

    // MARK: операции
    func upsert<T: Record>(_ kp: WritableKeyPath<FinanceData, [T]>, _ item: T) {
        var it = item
        it.updatedAt = ISO.now
        mutate { d in
            if let i = d[keyPath: kp].firstIndex(where: { $0.id == it.id }) { d[keyPath: kp][i] = it } else { d[keyPath: kp].append(it) }
        }
    }

    func delete<T: Record>(_ kp: WritableKeyPath<FinanceData, [T]>, _ id: String) {
        mutate { d in
            if let i = d[keyPath: kp].firstIndex(where: { $0.id == id }) {
                d[keyPath: kp][i].deleted = true
                d[keyPath: kp][i].updatedAt = ISO.now
            }
        }
    }

    func saveTx(_ t: Tx) {
        var t = t
        t.updatedAt = ISO.now
        let before = ledger.monthStats(Month.current).byCat[t.categoryId ?? ""] ?? 0
        mutate { d in
            if let i = d.transactions.firstIndex(where: { $0.id == t.id }) { d.transactions[i] = t } else { d.transactions.append(t) }
            Store.learnRule(&d, t)
        }
        budgetAlert(t, before: before)
    }

    func alive<T: Record>(_ arr: [T]) -> [T] { arr.filter(\.isAlive) }
    var accounts: [Account] { data.accounts.filter { $0.isAlive && $0.archived != true } }
    var categories: [Category] { data.categories.filter(\.isAlive) }

    static func learnRule(_ d: inout FinanceData, _ t: Tx) {
        guard let m = t.merchant, !m.isEmpty, let cat = t.categoryId, t.type != "transfer", t.type != "debt" else { return }
        let k = Parser.merchantKey(m)
        guard k.count >= 3 else { return }
        let guess = Parser.guessCategory(type: t.type, merchant: m, rules: [], categories: d.categories)
        if let i = d.rules.firstIndex(where: { $0.pattern == k && $0.isAlive }) {
            if d.rules[i].categoryId != cat { d.rules[i].categoryId = cat; d.rules[i].updatedAt = ISO.now }
        } else if guess != cat {
            d.rules.append(Rule(id: newID(), pattern: k, categoryId: cat, updatedAt: ISO.now))
        }
    }

    // MARK: автоимпорт
    func findAccount(_ p: ParsedTx, in d: FinanceData) -> Account? {
        let accs = d.accounts.filter { $0.isAlive && $0.archived != true }
        if let c = p.card, let a = accs.first(where: { ($0.last4 ?? "") == c }) { return a }
        if !p.cardName.isEmpty {
            let n = p.cardName.lowercased()
            if let a = accs.first(where: { n.contains($0.name.lowercased()) || (!($0.last4 ?? "").isEmpty && n.contains($0.last4!)) }) { return a }
        }
        return accs.first { $0.id == d.settings.defaultAccountId } ?? accs.first { $0.type == "card" } ?? accs.first
    }

    func txFromText(_ text: String, hint: String = "sms", date: Date = Date(), in d: FinanceData? = nil) -> Tx? {
        let d = d ?? data
        guard let p = Parser.parse(text, base: d.settings.baseCurrency, hint: hint) else { return nil }
        let a = findAccount(p, in: d)
        return Tx(id: newID(), type: p.type, amount: p.amount, currency: p.currency, accountId: a?.id,
                  categoryId: Parser.guessCategory(type: p.type, merchant: p.merchant, raw: p.raw, rules: d.rules, categories: d.categories),
                  date: ISO.string(date), merchant: p.merchant, note: "", source: p.source, raw: String(p.raw.prefix(500)),
                  balanceAfter: p.balance, auto: true, updatedAt: ISO.now)
    }

    func isDuplicate(_ t: Tx, in d: FinanceData? = nil) -> Bool {
        let d = d ?? data
        let t0 = ISO.date(t.date)
        return d.transactions.contains { x in
            x.isAlive && x.type == t.type && abs(x.amount - t.amount) < 0.01 && abs(ISO.date(x.date).timeIntervalSince(t0)) < 20 * 60 && (x.auto == true || x.source != "manual")
        }
    }

    enum AutoResult { case added(Tx), duplicate(Tx), failed }

    /// Используется командами iPhone и вставкой текста
    @discardableResult
    func addFromText(_ text: String, hint: String) -> AutoResult {
        guard let t = txFromText(text, hint: hint) else {
            mutate { d in
                var inbox = d.inbox ?? Inbox(processed: [], failed: [])
                inbox.failed = (inbox.failed ?? []) + [FailedItem(id: newID(), text: String(text.prefix(500)), date: ISO.now)]
                d.inbox = inbox
            }
            return .failed
        }
        if isDuplicate(t) { return .duplicate(t) }
        saveTx(t)
        if data.settings.notifyAuto != false { Notifier.posted(t, L: ledger) }
        return .added(t)
    }

    func describe(_ t: Tx) -> String {
        let sign = t.type == "income" ? "+" : "−"
        let c = ledger.category(t.categoryId)
        return "\(sign)\(Money.format(t.amount, t.currency ?? base)) · \(t.merchant?.isEmpty == false ? t.merchant! : c.name) · \(c.icon) \(c.name)"
    }

    private func budgetAlert(_ t: Tx, before: Double) {
        guard t.type == "expense", let cid = t.categoryId else { return }
        let c = ledger.category(cid)
        guard let b = c.budget, b > 0 else { return }
        let after = ledger.monthStats(Month.current).byCat[cid] ?? 0
        if before <= b && after > b { Notifier.post(title: "Лимит превышен: \(c.icon) \(c.name)", body: "\(fmt(after)) из \(fmt(b)) в этом месяце") }
        else if before <= b * 0.8 && after > b * 0.8 { Notifier.post(title: "\(c.icon) \(c.name): \(Int(after / b * 100))% лимита", body: "Осталось \(fmt(b - after)) до конца месяца") }
    }
}

// MARK: - Локальные уведомления

enum Notifier {
    static func requestAuth() async -> Bool {
        (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false
    }

    static func post(title: String, body: String) {
        let c = UNMutableNotificationContent()
        c.title = title
        c.body = body
        c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: newID(), content: c, trigger: nil))
    }

    static func posted(_ t: Tx, L: Ledger) {
        let c = L.category(t.categoryId)
        let sign = t.type == "income" ? "+" : "−"
        let month = L.monthStats(Month.current)
        post(title: "\(c.icon) \(sign)\(Money.format(t.amount, t.currency ?? L.base)) · \(t.merchant?.isEmpty == false ? t.merchant! : c.name)",
             body: "\(c.name). Расходы за месяц: \(Money.format(month.expense, L.base))")
    }

    /// Напоминания о сроках долгов: в день срока в 10:00
    static func rescheduleDebts(_ d: FinanceData) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { reqs in
            center.removePendingNotificationRequests(withIdentifiers: reqs.map(\.identifier).filter { $0.hasPrefix("debt-") })
            guard d.settings.notifyDebts != false else { return }
            for debt in d.debts where debt.isAlive && debt.closed != true {
                guard let due = debt.due, !due.isEmpty else { continue }
                let date = ISO.date(due)
                var comps = Calendar.current.dateComponents([.year, .month, .day], from: date)
                comps.hour = 10
                guard let fire = Calendar.current.date(from: comps), fire > Date() else { continue }
                let c = UNMutableNotificationContent()
                c.title = debt.direction == "owed_to_me" ? "🤝 \(debt.person) должен вернуть сегодня" : "⏰ Сегодня срок: долг \(debt.person)"
                c.body = "\(Money.format(debt.left, debt.currency))\(debt.note?.isEmpty == false ? " — \(debt.note!)" : "")"
                c.sound = .default
                center.add(UNNotificationRequest(identifier: "debt-\(debt.id)", content: c, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: false)))
            }
        }
    }
}
