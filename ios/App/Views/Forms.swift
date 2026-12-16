import UIKit
import SwiftUI

extension View {
    func formChrome(_ title: String) -> some View {
        self
            .scrollContentBackground(.hidden)
            .background { LiquidBackground() }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
    }
}

/// Кнопки «Отмена / Сохранить» для форм в шторке
struct FormToolbar: ToolbarContent {
    let canSave: Bool
    let save: () -> Void
    @Environment(AppState.self) private var app
    var body: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button("Отмена") { app.sheet = nil }
        }
        ToolbarItem(placement: .confirmationAction) {
            Button("Готово", action: save).fontWeight(.semibold).disabled(!canSave)
        }
    }
}

func numText(_ v: Double?) -> String {
    guard let v, v != 0 else { return "" }
    return v == v.rounded() ? String(Int(v)) : String(format: "%.2f", v).replacingOccurrences(of: ".", with: ",")
}

struct AmountField: View {
    @Binding var text: String
    let currency: String
    var color: Color = .primary
    @FocusState private var focused: Bool
    var autofocus = false
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            TextField("0", text: $text)
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.center)
                .font(.system(size: 50, weight: .bold, design: .rounded))
                .foregroundStyle(color)
                .focused($focused)
                .fixedSize()
            Text(Money.symbols[currency] ?? currency).font(.system(size: 30, weight: .semibold, design: .rounded)).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .onAppear { if autofocus { DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) { focused = true } } }
    }
}

struct CurrencyPicker: View {
    @Binding var currency: String
    var body: some View {
        Picker("Валюта", selection: $currency) {
            ForEach(Money.currencies, id: \.self) { c in Text("\(c) \(Money.symbols[c] ?? "")").tag(c) }
        }
    }
}

struct AccountPicker: View {
    let title: String
    @Binding var id: String
    @Environment(Store.self) private var store
    var body: some View {
        Picker(title, selection: $id) {
            ForEach(store.accounts) { a in Text("\(AccountKind.icon[a.type] ?? "💳") \(a.name)").tag(a.id) }
        }
    }
}

// MARK: - Операция

struct TxForm: View {
    let original: Tx?
    let isNew: Bool
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app

    @State private var type: String
    @State private var amount: String
    @State private var currency: String
    @State private var accountId: String
    @State private var toAccountId: String
    @State private var toAmount: String
    @State private var categoryId: String?
    @State private var catTouched: Bool
    @State private var merchant: String
    @State private var note: String
    @State private var date: Date
    @State private var excluded: Bool
    @State private var confirmDelete = false

    init(tx: Tx?, type: String, isNew: Bool? = nil) {
        let s = Store.shared
        original = tx
        self.isNew = isNew ?? (tx == nil)
        let accs = s.accounts
        let def = accs.first { $0.id == s.data.settings.defaultAccountId }?.id ?? accs.first?.id ?? ""
        _type = State(initialValue: tx?.type ?? type)
        _amount = State(initialValue: numText(tx?.amount))
        _currency = State(initialValue: tx?.currency ?? accs.first { $0.id == (tx?.accountId ?? def) }?.currency ?? s.base)
        _accountId = State(initialValue: tx?.accountId ?? def)
        _toAccountId = State(initialValue: tx?.toAccountId ?? accs.first { $0.id != (tx?.accountId ?? def) }?.id ?? def)
        _toAmount = State(initialValue: numText(tx?.toAmount))
        _categoryId = State(initialValue: tx?.categoryId ?? (type == "income" ? "salary" : nil))
        _catTouched = State(initialValue: tx?.categoryId != nil)
        _merchant = State(initialValue: tx?.merchant ?? "")
        _note = State(initialValue: tx?.note ?? "")
        _date = State(initialValue: tx.map { ISO.date($0.date) } ?? Date())
        _excluded = State(initialValue: tx?.excluded == true)
    }

    private var value: Double? { Money.parse(amount).flatMap { $0 > 0 ? $0 : nil } }
    private var cats: [Category] { store.categories.filter { $0.kind == (type == "income" ? "income" : "expense") } }
    private var toCurrency: String { store.data.accounts.first { $0.id == toAccountId }?.currency ?? currency }

    var body: some View {
        Form {
            if type != "debt" {
                Section {
                    Picker("", selection: $type.animation(.snappy)) {
                        Text("Расход").tag("expense")
                        Text("Доход").tag("income")
                        Text("Перевод").tag("transfer")
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
            }
            Section {
                AmountField(text: $amount, currency: currency, color: type == "income" ? .lfGreen : .primary, autofocus: isNew)
                    .listRowBackground(Color.clear)
            }
            Section {
                AccountPicker(title: type == "transfer" ? "Откуда" : "Счёт", id: $accountId)
                if type == "transfer" {
                    AccountPicker(title: "Куда", id: $toAccountId)
                    if toCurrency != currency {
                        TextField("Зачислено, \(Money.symbols[toCurrency] ?? toCurrency)", text: $toAmount).keyboardType(.decimalPad)
                    }
                }
                CurrencyPicker(currency: $currency)
                DatePicker("Дата", selection: $date)
            }
            if type == "expense" || type == "income" {
                Section("Категория") {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 74), spacing: 8)], spacing: 8) {
                        ForEach(cats) { c in
                            Button {
                                withAnimation(.snappy) { categoryId = c.id; catTouched = true }
                            } label: {
                                VStack(spacing: 4) {
                                    Text(c.icon).font(.title3)
                                    Text(c.name).font(.caption2).lineLimit(2).multilineTextAlignment(.center).minimumScaleFactor(0.8)
                                }
                                .frame(maxWidth: .infinity, minHeight: 62)
                                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(categoryId == c.id ? Color(hex: c.color).opacity(0.35) : Color.primary.opacity(0.05)))
                                .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).strokeBorder(categoryId == c.id ? Color(hex: c.color) : .clear, lineWidth: 1.5))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
            Section {
                TextField(type == "income" ? "Источник (необязательно)" : type == "transfer" ? "Описание" : "Где / продавец", text: $merchant)
                    .onChange(of: merchant) { _, m in
                        guard !catTouched, type == "expense" || type == "income" else { return }
                        categoryId = Parser.guessCategory(type: type, merchant: m, rules: store.data.rules, categories: store.data.categories) ?? categoryId
                    }
                TextField("Заметка", text: $note, axis: .vertical)
                if type == "expense" || type == "income" {
                    Toggle("Не учитывать в аналитике", isOn: $excluded)
                }
            } footer: {
                if excluded { Text("Например, возврат долга другу или покупка за чужие деньги: баланс счёта изменится, а статистика — нет.") }
            }
            if let raw = original?.raw, !raw.isEmpty {
                Section("Исходный текст") { Text(raw).font(.footnote).foregroundStyle(.secondary).textSelection(.enabled) }
            }
            if !isNew, let o = original {
                Section {
                    Button("Удалить операцию", role: .destructive) { confirmDelete = true }
                        .confirmationDialog("Удалить операцию?", isPresented: $confirmDelete, titleVisibility: .visible) {
                            Button("Удалить", role: .destructive) { store.delete(\.transactions, o.id); app.sheet = nil }
                        }
                }
            }
        }
        .formChrome(isNew ? (type == "income" ? "Новый доход" : type == "transfer" ? "Перевод" : "Новый расход") : "Операция")
        .toolbar { FormToolbar(canSave: value != nil && !accountId.isEmpty, save: save) }
        .onChange(of: type) { _, t in
            if t == "income", cats.first(where: { $0.id == categoryId }) == nil { categoryId = "salary" }
            if t == "expense", cats.first(where: { $0.id == categoryId }) == nil { categoryId = nil }
        }
        .onChange(of: accountId) { _, id in
            if let a = store.data.accounts.first(where: { $0.id == id }) { currency = a.currency }
        }
    }

    private func save() {
        guard let v = value else { return }
        var t = original ?? Tx(id: newID(), type: type, amount: v, date: ISO.now, source: "manual")
        t.type = type
        t.amount = v
        t.currency = currency
        t.accountId = accountId
        t.date = ISO.string(date)
        t.merchant = merchant.trimmingCharacters(in: .whitespaces)
        t.note = note.trimmingCharacters(in: .whitespaces)
        if type == "transfer" {
            t.toAccountId = toAccountId
            t.toAmount = toCurrency != currency ? Money.parse(toAmount) : nil
            t.categoryId = nil
        } else if type != "debt" {
            t.toAccountId = nil
            t.toAmount = nil
            t.categoryId = categoryId ?? (type == "income" ? "income_other" : "other")
        }
        t.excluded = excluded ? true : nil
        store.saveTx(t)
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        app.sheet = nil
    }
}

// MARK: - Счёт

struct AccountForm: View {
    let original: Account?
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var name: String
    @State private var type: String
    @State private var currency: String
    @State private var balance: String
    @State private var last4: String
    @State private var color: String
    @State private var isDefault: Bool
    @State private var confirmDelete = false

    static let colors = ["#6366f1", "#8b5cf6", "#ec4899", "#ef4444", "#f59e0b", "#10b981", "#14b8a6", "#0ea5e9", "#64748b", "#facc15"]

    init(account: Account?) {
        let s = Store.shared
        original = account
        _name = State(initialValue: account?.name ?? "")
        _type = State(initialValue: account?.type ?? "card")
        _currency = State(initialValue: account?.currency ?? s.base)
        _balance = State(initialValue: account.map { numText(s.ledger.balance($0.id)) } ?? "")
        _last4 = State(initialValue: account?.last4 ?? "")
        _color = State(initialValue: account?.color ?? Self.colors.randomElement()!)
        _isDefault = State(initialValue: account != nil && account?.id == s.data.settings.defaultAccountId)
    }

    var body: some View {
        Form {
            Section {
                TextField("Название, например «Т-Банк Black»", text: $name)
                Picker("Тип", selection: $type) {
                    ForEach(AccountKind.order, id: \.self) { k in Text("\(AccountKind.icon[k] ?? "") \(AccountKind.name[k] ?? k)").tag(k) }
                }
                CurrencyPicker(currency: $currency)
                HStack {
                    Text("Текущий баланс")
                    TextField("0", text: $balance).keyboardType(.numbersAndPunctuation).multilineTextAlignment(.trailing)
                }
            }
            Section {
                TextField("Последние 4 цифры карты", text: $last4).keyboardType(.numberPad)
                    .onChange(of: last4) { _, v in if v.count > 4 { last4 = String(v.prefix(4)) } }
                Toggle("Счёт по умолчанию", isOn: $isDefault)
            } footer: {
                Text("По 4 цифрам приложение понимает, к какой карте относится SMS или оплата Apple Pay.")
            }
            Section("Цвет") {
                HStack {
                    ForEach(Self.colors, id: \.self) { c in
                        Circle().fill(Color(hex: c)).frame(width: 26, height: 26)
                            .overlay(Circle().strokeBorder(.white, lineWidth: color == c ? 2.5 : 0))
                            .onTapGesture { color = c }
                    }
                }
            }
            if let o = original {
                Section {
                    Button("Удалить счёт", role: .destructive) { confirmDelete = true }
                        .confirmationDialog("Удалить счёт? Операции останутся.", isPresented: $confirmDelete, titleVisibility: .visible) {
                            Button("Удалить", role: .destructive) { store.delete(\.accounts, o.id); app.sheet = nil }
                        }
                }
            }
        }
        .formChrome(original == nil ? "Новый счёт" : "Счёт")
        .toolbar { FormToolbar(canSave: !name.trimmingCharacters(in: .whitespaces).isEmpty) { save() } }
    }

    private func save() {
        let desired = Money.parse(balance.replacingOccurrences(of: "−", with: "-")) ?? 0
        var a = original ?? Account(id: newID(), name: name, type: type, currency: currency, initial: 0)
        let current = original.map { store.ledger.balance($0.id) } ?? 0
        a.initial = (a.initial ?? 0) + (desired - current)
        a.name = name.trimmingCharacters(in: .whitespaces)
        a.type = type
        a.currency = currency
        a.last4 = last4
        a.color = color
        store.upsert(\.accounts, a)
        if isDefault != (store.data.settings.defaultAccountId == a.id) {
            store.mutate { d in
                d.settings.defaultAccountId = isDefault ? a.id : nil
                d.settings.updatedAt = ISO.now
            }
        }
        app.sheet = nil
    }
}

// MARK: - Актив / кредит

struct AssetForm: View {
    let original: Asset?
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var type: String
    @State private var name: String
    @State private var value: String
    @State private var currency: String
    @State private var rate: String
    @State private var payment: String
    @State private var note: String
    @State private var confirmDelete = false

    init(asset: Asset?) {
        original = asset
        _type = State(initialValue: asset?.type ?? "deposit")
        _name = State(initialValue: asset?.name ?? "")
        _value = State(initialValue: numText(asset?.value))
        _currency = State(initialValue: asset?.currency ?? Store.shared.base)
        _rate = State(initialValue: numText(asset?.rate))
        _payment = State(initialValue: numText(asset?.payment))
        _note = State(initialValue: asset?.note ?? "")
    }

    private var kind: AssetKind { AssetKind.all[type] ?? AssetKind.all["other"]! }

    var body: some View {
        Form {
            Section {
                Picker("Тип", selection: $type) {
                    Section("Активы") {
                        ForEach(AssetKind.order.filter { !(AssetKind.all[$0]?.liability ?? false) }, id: \.self) { k in Text("\(AssetKind.all[k]!.icon) \(AssetKind.all[k]!.name)").tag(k) }
                    }
                    Section("Обязательства") {
                        ForEach(AssetKind.order.filter { AssetKind.all[$0]?.liability ?? false }, id: \.self) { k in Text("\(AssetKind.all[k]!.icon) \(AssetKind.all[k]!.name)").tag(k) }
                    }
                }
                TextField("Название", text: $name)
            }
            Section {
                AmountField(text: $value, currency: currency, color: kind.liability ? .lfRed : .primary, autofocus: original == nil)
                    .listRowBackground(Color.clear)
            } header: {
                Text(kind.liability ? "Остаток долга" : "Текущая стоимость")
            }
            Section {
                CurrencyPicker(currency: $currency)
                HStack {
                    Text(kind.liability ? "Ставка, % годовых" : "Доходность, % годовых")
                    TextField("0", text: $rate).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                }
                if kind.liability {
                    HStack {
                        Text("Ежемесячный платёж")
                        TextField("0", text: $payment).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    }
                }
                TextField("Заметка", text: $note, axis: .vertical)
            } footer: {
                Text("Обновляйте стоимость раз в месяц — приложение запомнит историю и покажет рост капитала.")
            }
            if let h = original?.history, h.count > 1 {
                Section("История") {
                    ForEach(h.sorted { $0.date > $1.date }.prefix(12), id: \.date) { p in
                        HStack {
                            Text(ISO.date(p.date).formatted(.dateTime.day().month().year()))
                            Spacer()
                            Text(Money.format(p.value, currency)).monospacedDigit()
                        }
                        .font(.subheadline)
                    }
                }
            }
            if let o = original {
                Section {
                    Button("Удалить", role: .destructive) { confirmDelete = true }
                        .confirmationDialog("Удалить «\(o.name)»?", isPresented: $confirmDelete, titleVisibility: .visible) {
                            Button("Удалить", role: .destructive) { store.delete(\.assets, o.id); app.sheet = nil }
                        }
                }
            }
        }
        .formChrome(original == nil ? "Новый актив" : kind.name)
        .toolbar { FormToolbar(canSave: Money.parse(value) != nil) { save() } }
        .onChange(of: type) { _, t in if name.isEmpty || AssetKind.all.values.contains(where: { $0.name == name }) { name = AssetKind.all[t]?.name ?? "" } }
        .onAppear { if name.isEmpty { name = kind.name } }
    }

    private func save() {
        let v = Money.parse(value) ?? 0
        var a = original ?? Asset(id: newID(), type: type, name: name, value: v, currency: currency)
        a.type = type
        a.name = name.trimmingCharacters(in: .whitespaces).isEmpty ? kind.name : name
        a.currency = currency
        a.rate = Money.parse(rate)
        a.payment = kind.liability ? Money.parse(payment) : nil
        a.note = note
        var h = a.history ?? []
        let today = ISO.day()
        if original == nil || abs((original?.value ?? 0) - v) > 0.001 || h.isEmpty {
            h.removeAll { $0.date == today }
            h.append(HistoryPoint(date: today, value: v))
        }
        a.history = Array(h.sorted { $0.date < $1.date }.suffix(120))
        a.value = v
        store.upsert(\.assets, a)
        app.sheet = nil
    }
}

// MARK: - Долг

struct DebtForm: View {
    let original: Debt?
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var direction: String
    @State private var person: String
    @State private var amount: String
    @State private var currency: String
    @State private var date: Date
    @State private var hasDue: Bool
    @State private var due: Date
    @State private var note: String
    @State private var record: Bool
    @State private var accountId: String
    @State private var confirmDelete = false

    init(debt: Debt?, direction: String) {
        let s = Store.shared
        original = debt
        _direction = State(initialValue: debt?.direction ?? direction)
        _person = State(initialValue: debt?.person ?? "")
        _amount = State(initialValue: numText(debt?.amount))
        _currency = State(initialValue: debt?.currency ?? s.base)
        _date = State(initialValue: debt.map { ISO.date($0.date) } ?? Date())
        _hasDue = State(initialValue: debt?.due?.isEmpty == false)
        _due = State(initialValue: debt?.due.flatMap { $0.isEmpty ? nil : ISO.date($0) } ?? Calendar.current.date(byAdding: .month, value: 1, to: Date())!)
        _note = State(initialValue: debt?.note ?? "")
        _record = State(initialValue: false)
        _accountId = State(initialValue: s.data.settings.defaultAccountId ?? s.accounts.first?.id ?? "")
    }

    var body: some View {
        Form {
            Section {
                Picker("", selection: $direction.animation()) {
                    Text("Мне должны").tag("owed_to_me")
                    Text("Я должен").tag("i_owe")
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets())
            }
            Section {
                AmountField(text: $amount, currency: currency, color: direction == "owed_to_me" ? .lfGreen : .lfRed, autofocus: original == nil)
                    .listRowBackground(Color.clear)
            }
            Section {
                TextField(direction == "owed_to_me" ? "Кто должен" : "Кому должен", text: $person)
                CurrencyPicker(currency: $currency)
                DatePicker("Когда", selection: $date, displayedComponents: .date)
                Toggle("Срок возврата", isOn: $hasDue.animation())
                if hasDue { DatePicker("Вернуть до", selection: $due, displayedComponents: .date) }
                TextField("За что / заметка", text: $note, axis: .vertical)
            } footer: {
                if hasDue { Text("В день срока придёт напоминание в 10:00.") }
            }
            if original == nil {
                Section {
                    Toggle(direction == "owed_to_me" ? "Деньги ушли с моего счёта" : "Деньги пришли на мой счёт", isOn: $record.animation())
                    if record { AccountPicker(title: "Счёт", id: $accountId) }
                } footer: {
                    Text("Изменит баланс счёта, но не попадёт в расходы и доходы.")
                }
            }
            if let o = original {
                if !(o.payments ?? []).isEmpty {
                    Section("Погашения") {
                        ForEach(o.payments ?? []) { p in
                            HStack {
                                Text(ISO.date(p.date).formatted(.dateTime.day().month().year()))
                                Spacer()
                                Text(Money.format(p.amount, o.currency)).monospacedDigit()
                            }
                            .font(.subheadline)
                        }
                    }
                }
                Section {
                    Button("Удалить долг", role: .destructive) { confirmDelete = true }
                        .confirmationDialog("Удалить долг?", isPresented: $confirmDelete, titleVisibility: .visible) {
                            Button("Удалить", role: .destructive) { store.delete(\.debts, o.id); app.sheet = nil }
                        }
                }
            }
        }
        .formChrome(original == nil ? "Новый долг" : "Долг")
        .toolbar { FormToolbar(canSave: Money.parse(amount) != nil && !person.trimmingCharacters(in: .whitespaces).isEmpty) { save() } }
    }

    private func save() {
        guard let v = Money.parse(amount) else { return }
        var d = original ?? Debt(id: newID(), direction: direction, person: person, amount: v, currency: currency, date: ISO.day(date), payments: [])
        d.direction = direction
        d.person = person.trimmingCharacters(in: .whitespaces)
        d.amount = v
        d.currency = currency
        d.date = ISO.day(date)
        d.due = hasDue ? ISO.day(due) : nil
        d.note = note
        if d.left <= 0.009 { d.closed = true } else if original != nil { d.closed = nil }
        store.upsert(\.debts, d)
        if original == nil && record && !accountId.isEmpty {
            store.saveTx(Tx(id: newID(), type: "debt", amount: v, currency: currency, accountId: accountId, date: ISO.string(date),
                            merchant: d.person, note: d.note, source: "manual", direction: direction == "owed_to_me" ? "out" : "in", debtId: d.id))
        }
        Task { _ = await Notifier.requestAuth() }
        app.sheet = nil
    }
}

struct DebtPayForm: View {
    let debt: Debt
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var amount: String
    @State private var date = Date()
    @State private var record = true
    @State private var accountId: String

    init(debt: Debt) {
        self.debt = debt
        let s = Store.shared
        _amount = State(initialValue: numText(debt.left))
        _accountId = State(initialValue: s.data.settings.defaultAccountId ?? s.accounts.first?.id ?? "")
    }

    var body: some View {
        let mine = debt.direction == "owed_to_me"
        Form {
            Section {
                AmountField(text: $amount, currency: debt.currency, color: mine ? .lfGreen : .lfRed, autofocus: true)
                    .listRowBackground(Color.clear)
            } header: {
                Text(mine ? "\(debt.person) возвращает" : "Я возвращаю \(debt.person)")
            } footer: {
                Text("Осталось \(Money.format(debt.left, debt.currency)) из \(Money.format(debt.amount, debt.currency))")
            }
            Section {
                DatePicker("Дата", selection: $date, displayedComponents: .date)
                Toggle(mine ? "Зачислить на счёт" : "Списать со счёта", isOn: $record.animation())
                if record { AccountPicker(title: "Счёт", id: $accountId) }
            }
            Section {
                Button("Весь остаток") { amount = numText(debt.left) }
            }
        }
        .formChrome(mine ? "Возврат долга" : "Погашение")
        .toolbar { FormToolbar(canSave: (Money.parse(amount) ?? 0) > 0) { save() } }
    }

    private func save() {
        guard let v = Money.parse(amount), v > 0 else { return }
        var d = debt
        d.payments = (d.payments ?? []) + [Payment(id: newID(), amount: v, date: ISO.day(date))]
        if d.left <= 0.009 { d.closed = true }
        store.upsert(\.debts, d)
        if record && !accountId.isEmpty {
            store.saveTx(Tx(id: newID(), type: "debt", amount: v, currency: d.currency, accountId: accountId, date: ISO.string(date),
                            merchant: d.person, note: "Возврат долга", source: "manual", direction: d.direction == "owed_to_me" ? "in" : "out", debtId: d.id))
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        app.sheet = nil
    }
}

// MARK: - Цель

struct GoalForm: View {
    let original: Goal?
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var icon: String
    @State private var name: String
    @State private var target: String
    @State private var saved: String
    @State private var add = ""
    @State private var hasDue: Bool
    @State private var due: Date
    @State private var confirmDelete = false

    static let icons = ["🎯", "🛟", "✈️", "🚗", "🏠", "💍", "🎓", "💻", "📱", "🏖️", "👶", "💰"]

    init(goal: Goal?) {
        original = goal
        _icon = State(initialValue: goal?.icon ?? "🎯")
        _name = State(initialValue: goal?.name ?? "")
        _target = State(initialValue: numText(goal?.target))
        _saved = State(initialValue: numText(goal?.saved))
        _hasDue = State(initialValue: goal?.due?.isEmpty == false)
        _due = State(initialValue: goal?.due.flatMap { $0.isEmpty ? nil : ISO.date($0) } ?? Calendar.current.date(byAdding: .year, value: 1, to: Date())!)
    }

    var body: some View {
        Form {
            Section {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(Self.icons, id: \.self) { i in
                            Text(i).font(.title2).frame(width: 44, height: 44)
                                .background(Circle().fill(icon == i ? Color.lfAccent.opacity(0.35) : .clear))
                                .onTapGesture { icon = i }
                        }
                    }
                }
                .scrollIndicators(.hidden)
                TextField("Название цели", text: $name)
                HStack {
                    Text("Нужно")
                    TextField("0", text: $target).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                }
                HStack {
                    Text("Уже накоплено")
                    TextField("0", text: $saved).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                }
                Toggle("Срок", isOn: $hasDue.animation())
                if hasDue { DatePicker("К дате", selection: $due, displayedComponents: .date) }
            }
            if original != nil {
                Section("Пополнить") {
                    HStack {
                        TextField("Сумма", text: $add).keyboardType(.decimalPad)
                        Button("Добавить") {
                            saved = numText((Money.parse(saved) ?? 0) + (Money.parse(add) ?? 0))
                            add = ""
                        }
                        .disabled(Money.parse(add) == nil)
                    }
                }
                Section {
                    Button("Удалить цель", role: .destructive) { confirmDelete = true }
                        .confirmationDialog("Удалить цель?", isPresented: $confirmDelete, titleVisibility: .visible) {
                            Button("Удалить", role: .destructive) { store.delete(\.goals, original!.id); app.sheet = nil }
                        }
                }
            }
        }
        .formChrome(original == nil ? "Новая цель" : "Цель")
        .toolbar { FormToolbar(canSave: !name.isEmpty && (Money.parse(target) ?? 0) > 0) { save() } }
    }

    private func save() {
        var g = original ?? Goal(id: newID(), name: name, target: 0, saved: 0)
        g.icon = icon
        g.name = name
        g.target = Money.parse(target) ?? 0
        g.saved = Money.parse(saved) ?? 0
        g.due = hasDue ? ISO.day(due) : nil
        store.upsert(\.goals, g)
        app.sheet = nil
    }
}

// MARK: - Вставка SMS / текста

struct PasteSheet: View {
    @State var text: String
    var failedId: String? = nil
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var duplicate = false

    var body: some View {
        let parsed = text.isEmpty ? nil : store.txFromText(text, hint: "")
        Form {
            Section {
                TextEditor(text: $text).frame(minHeight: 120).font(.callout)
                PasteButton(payloadType: String.self) { s in
                    if let first = s.first { Task { @MainActor in text = first } }
                }
                .labelStyle(.titleAndIcon)
            } header: {
                Text("Текст уведомления или SMS")
            } footer: {
                Text("Скопируйте уведомление банка (долгое нажатие → «Скопировать») и вставьте сюда. Можно несколько строк.")
            }
            if let t = parsed {
                Section("Распознано") {
                    TxRow(tx: t)
                    NavigationLink("Изменить перед сохранением") { TxForm(tx: t, type: t.type, isNew: true) }
                }
                if store.isDuplicate(t) {
                    Section { Label("Похожая операция уже есть (±20 минут)", systemImage: "exclamationmark.triangle").foregroundStyle(Color.lfAmber) }
                }
            } else if !text.isEmpty {
                Section { Label("Не удалось найти сумму. Попробуйте другой текст или добавьте вручную.", systemImage: "questionmark.circle").foregroundStyle(.secondary) }
            }
        }
        .formChrome("Из уведомления")
        .toolbar { FormToolbar(canSave: parsed != nil) { if let t = parsed { save(t) } } }
    }

    private func save(_ t: Tx) {
        store.saveTx(t)
        if let failedId {
            store.mutate { d in d.inbox?.failed?.removeAll { $0.id == failedId } }
        }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        app.sheet = nil
    }
}

struct FailedInboxView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app

    var body: some View {
        let items = (store.data.inbox?.failed ?? []).reversed()
        List {
            if items.isEmpty { Text("Всё разобрано 🎉").foregroundStyle(.secondary) }
            ForEach(Array(items)) { f in
                NavigationLink {
                    PasteSheet(text: f.text, failedId: f.id)
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(f.text).font(.subheadline).lineLimit(3)
                        Text(ISO.date(f.date).formatted(.dateTime.day().month().hour().minute())).font(.caption2).foregroundStyle(.secondary)
                    }
                }
                .swipeActions {
                    Button("Удалить", role: .destructive) { store.mutate { d in d.inbox?.failed?.removeAll { $0.id == f.id } } }
                }
            }
        }
        .formChrome("Нераспознанные")
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Закрыть") { app.sheet = nil } }
            if !items.isEmpty {
                ToolbarItem(placement: .destructiveAction) {
                    Button("Очистить") { store.mutate { d in d.inbox?.failed = [] } }
                }
            }
        }
    }
}
