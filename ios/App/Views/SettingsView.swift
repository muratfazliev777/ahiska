import UIKit
import SwiftUI
import UniformTypeIdentifiers

struct SettingsView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var confirmReset = false
    @State private var confirmDemo = false

    var body: some View {
        let s = store.data.settings
        Form {
            Section("Профиль") {
                TextField("Ваше имя", text: setting(\.name, ""))
                Picker("Основная валюта", selection: setting(\.baseCurrency, "RUB")) {
                    ForEach(Money.currencies, id: \.self) { c in Text("\(c) \(Money.symbols[c] ?? "")").tag(c) }
                }
                HStack {
                    Text("Бюджет на месяц")
                    TextField("не задан", text: numberSetting(\.monthlyBudget)).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                }
                Stepper("Цель сбережений: \(Int(s.savingsGoalPct ?? 20))%", value: doubleSetting(\.savingsGoalPct, 20), in: 0...80, step: 5)
                Picker("Тема", selection: setting(\.theme, "dark")) {
                    Text("Тёмная").tag("dark")
                    Text("Светлая").tag("light")
                    Text("Как в системе").tag("system")
                }
            }

            Section("Автоматизация") {
                NavigationLink { AutomationGuide() } label: { Label("Автоимпорт из уведомлений", systemImage: "bolt.fill") }
                NavigationLink { RulesView() } label: { Label("Правила категорий (\(store.data.rules.filter(\.isAlive).count))", systemImage: "wand.and.stars") }
                Toggle(isOn: boolSetting(\.notifyAuto, true)) { Label("Уведомлять о записанных", systemImage: "bell.badge") }
                Toggle(isOn: boolSetting(\.notifyDebts, true)) { Label("Напоминать о долгах", systemImage: "calendar.badge.clock") }
            }

            Section("Настройка") {
                NavigationLink { CategoriesView() } label: { Label("Категории и лимиты", systemImage: "square.grid.2x2") }
                NavigationLink { RatesView() } label: { Label("Курсы валют", systemImage: "dollarsign.arrow.circlepath") }
                Toggle(isOn: boolSetting(\.faceID, false)) { Label("Face ID при входе", systemImage: "faceid") }
            }

            Section {
                NavigationLink { SyncSettingsView() } label: { Label("Синхронизация и анализ в Claude", systemImage: "arrow.triangle.2.circlepath.icloud") }
                NavigationLink { DataView() } label: { Label("Импорт и экспорт", systemImage: "square.and.arrow.up.on.square") }
                Button { app.sheet = .report } label: { Label("Отчёт для Claude", systemImage: "doc.text.magnifyingglass") }
            } header: {
                Text("Данные")
            } footer: {
                Text(Storage.hasSharedContainer ? "Данные хранятся только на этом iPhone (общая папка приложения и виджета)." : "Данные хранятся только на этом iPhone. Общая папка для виджета недоступна при этой подписи — виджет может не обновляться.")
            }

            Section {
                Button("Загрузить демо-данные") { confirmDemo = true }
                Button("Удалить все данные", role: .destructive) { confirmReset = true }
            } footer: {
                Text("Финансы · версия \(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0")")
            }
        }
        .formChrome("Настройки")
        .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Готово") { app.sheet = nil }.fontWeight(.semibold) } }
        .confirmationDialog("Заменить текущие данные демонстрационными?", isPresented: $confirmDemo, titleVisibility: .visible) {
            Button("Загрузить демо", role: .destructive) { store.replaceAll(Defaults.demo(currency: store.base)) }
        }
        .confirmationDialog("Удалить все операции, счета и долги? Это необратимо.", isPresented: $confirmReset, titleVisibility: .visible) {
            Button("Удалить всё", role: .destructive) {
                var d = Defaults.data(currency: store.base)
                d.settings.onboarded = true
                store.replaceAll(d)
            }
        }
    }

    // MARK: привязки к настройкам
    private func setting(_ kp: WritableKeyPath<AppSettings, String?>, _ def: String) -> Binding<String> {
        Binding(get: { store.data.settings[keyPath: kp] ?? def }, set: { v in store.mutate { $0.settings[keyPath: kp] = v; $0.settings.updatedAt = ISO.now } })
    }
    private func setting(_ kp: WritableKeyPath<AppSettings, String>, _ def: String) -> Binding<String> {
        Binding(get: { store.data.settings[keyPath: kp] }, set: { v in store.mutate { $0.settings[keyPath: kp] = v; $0.settings.updatedAt = ISO.now } })
    }
    private func boolSetting(_ kp: WritableKeyPath<AppSettings, Bool?>, _ def: Bool) -> Binding<Bool> {
        Binding(get: { store.data.settings[keyPath: kp] ?? def }, set: { v in
            store.mutate { $0.settings[keyPath: kp] = v; $0.settings.updatedAt = ISO.now }
            if v && kp != \AppSettings.faceID { Task { _ = await Notifier.requestAuth() } }
        })
    }
    private func doubleSetting(_ kp: WritableKeyPath<AppSettings, Double?>, _ def: Double) -> Binding<Double> {
        Binding(get: { store.data.settings[keyPath: kp] ?? def }, set: { v in store.mutate { $0.settings[keyPath: kp] = v; $0.settings.updatedAt = ISO.now } })
    }
    private func numberSetting(_ kp: WritableKeyPath<AppSettings, Double?>) -> Binding<String> {
        Binding(get: { numText(store.data.settings[keyPath: kp]) }, set: { v in store.mutate { $0.settings[keyPath: kp] = Money.parse(v); $0.settings.updatedAt = ISO.now } })
    }
}

// MARK: - Категории

struct CategoriesView: View {
    @Environment(Store.self) private var store
    @State private var kind = "expense"

    var body: some View {
        let L = store.ledger
        let month = L.monthStats(Month.current)
        List {
            Picker("", selection: $kind) {
                Text("Расходы").tag("expense")
                Text("Доходы").tag("income")
            }
            .pickerStyle(.segmented)
            .listRowBackground(Color.clear)
            ForEach(store.categories.filter { $0.kind == kind }) { c in
                NavigationLink { CategoryForm(category: c) } label: {
                    HStack {
                        Text(c.icon).frame(width: 30)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(c.name)
                            if let b = c.budget, b > 0 {
                                Text("лимит \(store.fmt(b)) · потрачено \(store.fmt(month.byCat[c.id] ?? 0))").font(.caption).foregroundStyle((month.byCat[c.id] ?? 0) > b ? Color.lfRed : .secondary)
                            }
                        }
                    }
                }
            }
        }
        .formChrome("Категории")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                NavigationLink { CategoryForm(category: nil, kind: kind) } label: { Image(systemName: "plus") }
            }
        }
    }
}

struct CategoryForm: View {
    let original: Category?
    @Environment(Store.self) private var store
    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var icon: String
    @State private var color: String
    @State private var kind: String
    @State private var group: String
    @State private var budget: String

    init(category: Category?, kind: String = "expense") {
        original = category
        _name = State(initialValue: category?.name ?? "")
        _icon = State(initialValue: category?.icon ?? "🏷️")
        _color = State(initialValue: category?.color ?? AccountForm.colors.randomElement()!)
        _kind = State(initialValue: category?.kind ?? kind)
        _group = State(initialValue: category?.group ?? "want")
        _budget = State(initialValue: numText(category?.budget))
    }

    var body: some View {
        Form {
            Section {
                HStack {
                    TextField("🏷️", text: $icon).font(.title).frame(width: 52).multilineTextAlignment(.center)
                        .onChange(of: icon) { _, v in if v.count > 1 { icon = String(v.suffix(1)) } }
                    TextField("Название", text: $name)
                }
                Picker("Тип", selection: $kind) {
                    Text("Расход").tag("expense")
                    Text("Доход").tag("income")
                }
                if kind == "expense" {
                    Picker("Группа 50/30/20", selection: $group) {
                        Text("Необходимое").tag("need")
                        Text("Желания").tag("want")
                        Text("Сбережения и долги").tag("save")
                    }
                    HStack {
                        Text("Лимит в месяц")
                        TextField("нет", text: $budget).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    }
                }
            } footer: {
                if kind == "expense" { Text("При 80% и 100% лимита придёт уведомление.") }
            }
            Section("Цвет") {
                HStack {
                    ForEach(AccountForm.colors, id: \.self) { c in
                        Circle().fill(Color(hex: c)).frame(width: 26, height: 26)
                            .overlay(Circle().strokeBorder(.white, lineWidth: color == c ? 2.5 : 0))
                            .onTapGesture { color = c }
                    }
                }
            }
            if let o = original, !Defaults.categories.contains(where: { $0.id == o.id }) {
                Button("Удалить категорию", role: .destructive) { store.delete(\.categories, o.id); dismiss() }
            }
        }
        .formChrome(original == nil ? "Новая категория" : "Категория")
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button("Сохранить") {
                    var c = original ?? Category(id: "c_" + newID(), name: name, icon: icon, color: color, kind: kind)
                    c.name = name
                    c.icon = icon.isEmpty ? "🏷️" : icon
                    c.color = color
                    c.kind = kind
                    c.group = kind == "expense" ? group : nil
                    c.budget = kind == "expense" ? Money.parse(budget) : nil
                    store.upsert(\.categories, c)
                    dismiss()
                }
                .disabled(name.isEmpty)
            }
        }
    }
}

struct RulesView: View {
    @Environment(Store.self) private var store
    var body: some View {
        let rules = store.data.rules.filter(\.isAlive)
        List {
            Section {
                if rules.isEmpty { Text("Пока нет. Когда вы меняете категорию у операции, приложение запоминает продавца.").foregroundStyle(.secondary) }
                ForEach(rules) { r in
                    let c = store.ledger.category(r.categoryId)
                    HStack {
                        Text(r.pattern).font(.subheadline.monospaced())
                        Spacer()
                        Text("\(c.icon) \(c.name)").font(.subheadline).foregroundStyle(.secondary)
                    }
                    .swipeActions { Button("Удалить", role: .destructive) { store.delete(\.rules, r.id) } }
                }
            } footer: {
                Text("Правила срабатывают раньше встроенного словаря продавцов.")
            }
        }
        .formChrome("Правила")
    }
}

struct RatesView: View {
    @Environment(Store.self) private var store
    var body: some View {
        let base = store.base
        List {
            Section {
                ForEach(Money.currencies.filter { $0 != base }, id: \.self) { c in
                    HStack {
                        Text("1 \(c) \(Money.symbols[c] ?? "")")
                        Spacer()
                        TextField("", text: Binding(
                            get: { String(format: "%.4g", store.ledger.rate(c)) },
                            set: { v in
                                guard let x = Money.parse(v), x > 0 else { return }
                                store.mutate { d in
                                    // курсы хранятся как «RUB за 1 единицу»
                                    let baseRub = d.settings.rates[base] ?? 1
                                    d.settings.rates[c] = x * baseRub
                                    d.settings.updatedAt = ISO.now
                                }
                            }))
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 110)
                        Text(Money.symbols[base] ?? base).foregroundStyle(.secondary)
                    }
                }
            } footer: {
                Text("Используются для пересчёта операций и активов в \(base). Обновляйте вручную при сильных колебаниях.")
            }
        }
        .formChrome("Курсы валют")
    }
}

// MARK: - Синхронизация

struct SyncSettingsView: View {
    @Environment(Store.self) private var store
    @State private var cfg = SyncConfig.current
    @State private var token = Keychain.get("gh_token") ?? ""
    @State private var status: String?
    @State private var busy = false

    var body: some View {
        Form {
            Section {
                Text("Приватный репозиторий GitHub служит резервной копией и местом, откуда Claude может прочитать ваши операции и сделать разбор. Бесплатно.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            Section("Репозиторий") {
                TextField("Логин GitHub", text: $cfg.owner).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Репозиторий", text: $cfg.repo).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Файл", text: $cfg.path).textInputAutocapitalization(.never).autocorrectionDisabled()
                SecureField("Токен (fine-grained, Contents + Issues)", text: $token)
            }
            Section {
                Button {
                    Task { await test() }
                } label: { HStack { Text("Проверить и включить"); if busy { Spacer(); ProgressView() } } }
                .disabled(cfg.owner.isEmpty || token.isEmpty || busy)
                if cfg.enabled {
                    Button("Синхронизировать сейчас") { Task { await Sync.run(manual: true); status = describe(store.syncState) } }
                    Button("Отключить", role: .destructive) { cfg.enabled = false; SyncConfig.current = cfg; status = "Отключено" }
                }
            } footer: {
                if let status { Text(status) }
                else if let l = cfg.lastSync { Text("Последняя синхронизация: \(l.formatted(date: .abbreviated, time: .shortened))") }
            }
            Section("Как настроить") {
                Text("""
                1. На github.com создайте ПРИВАТНЫЙ репозиторий, например finance-data.
                2. Settings → Developer settings → Fine-grained tokens → Generate: доступ только к этому репозиторию, права Contents: Read and write, Issues: Read and write.
                3. Вставьте логин, имя репозитория и токен выше. Токен хранится в Связке ключей iPhone и никуда больше не попадает.
                4. Чтобы Claude проанализировал финансы, дайте ему доступ к этому репозиторию или загрузите «Отчёт для Claude».
                """).font(.footnote)
            }
        }
        .formChrome("Синхронизация")
    }

    private func describe(_ s: Store.SyncState) -> String {
        switch s {
        case .ok(let d): return "Готово · \(d.formatted(date: .omitted, time: .shortened))"
        case .error(let e): return "Ошибка: \(e)"
        case .busy: return "Синхронизация…"
        case .idle: return ""
        }
    }

    private func test() async {
        busy = true
        defer { busy = false }
        cfg.owner = cfg.owner.trimmingCharacters(in: .whitespaces)
        cfg.repo = cfg.repo.trimmingCharacters(in: .whitespaces)
        Keychain.set("gh_token", token.trimmingCharacters(in: .whitespacesAndNewlines))
        do {
            status = try await Sync.test(cfg)
            cfg.enabled = true
            SyncConfig.current = cfg
            await Sync.run(manual: true)
            status = describe(store.syncState)
        } catch {
            status = error.localizedDescription
        }
    }
}

// MARK: - Импорт / экспорт

struct JSONExport: Transferable {
    let data: Data
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .json) { $0.data }
            .suggestedFileName("finance-\(ISO.day()).json")
    }
}

struct CSVExport: Transferable {
    let text: String
    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .commaSeparatedText) { Data($0.text.utf8) }
            .suggestedFileName("finance-\(ISO.day()).csv")
    }
}

struct DataView: View {
    @Environment(Store.self) private var store
    @State private var importing: UTType?
    @State private var csvRows: [[String]]?
    @State private var csvAccount = ""
    @State private var message: String?

    var body: some View {
        Form {
            Section {
                ShareLink(item: JSONExport(data: (try? Storage.encoded(store.data, pretty: true)) ?? Data()), preview: SharePreview("Резервная копия", image: Image(systemName: "doc"))) {
                    Label("Резервная копия (JSON)", systemImage: "externaldrive")
                }
                ShareLink(item: CSVExport(text: CSVImport.export(store)), preview: SharePreview("Операции CSV", image: Image(systemName: "tablecells"))) {
                    Label("Операции в Excel (CSV)", systemImage: "tablecells")
                }
            } header: {
                Text("Экспорт")
            } footer: {
                Text("Копию JSON можно сохранить в «Файлы» и открыть в веб-версии или загрузить Claude для анализа.")
            }
            Section {
                Button { importing = .json } label: { Label("Восстановить из копии (JSON)", systemImage: "arrow.down.doc") }
                Button { importing = .commaSeparatedText } label: { Label("Выписка банка (CSV)", systemImage: "tablecells.badge.ellipsis") }
            } header: {
                Text("Импорт")
            } footer: {
                Text("Копия объединяется с текущими данными без дублей. CSV: выписка из приложения банка (Т-Банк, Сбер, Альфа и др.) — колонки дата, сумма, описание.")
            }
            if let rows = csvRows {
                Section("Найдено строк: \(max(0, rows.count - 1))") {
                    AccountPicker(title: "На счёт", id: $csvAccount)
                    Button("Импортировать") { importCSV(rows) }.fontWeight(.semibold)
                    Button("Отмена", role: .cancel) { csvRows = nil }
                }
            }
            if let message { Section { Text(message).font(.footnote) } }
        }
        .formChrome("Импорт и экспорт")
        .fileImporter(isPresented: Binding(get: { importing != nil }, set: { if !$0 { importing = nil } }),
                      allowedContentTypes: importing == .json ? [.json] : [.commaSeparatedText, .plainText, .text]) { result in
            let kind = importing
            importing = nil
            guard case let .success(url) = result else { return }
            let ok = url.startAccessingSecurityScopedResource()
            defer { if ok { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url) else { message = "Не удалось прочитать файл"; return }
            if kind == .json {
                do {
                    let d = try JSONDecoder().decode(FinanceData.self, from: data)
                    var merged = Sync.merge(local: store.data, remote: d)
                    merged.settings.onboarded = true
                    store.replaceAll(merged)
                    message = "Готово: операций \(d.transactions.count), счетов \(d.accounts.count), долгов \(d.debts.count)"
                } catch { message = "Это не резервная копия Финансов: \(error.localizedDescription)" }
            } else {
                do {
                    csvRows = try CSVImport.parse(CSVImport.decode(data))
                    csvAccount = store.data.settings.defaultAccountId ?? store.accounts.first?.id ?? ""
                } catch { message = error.localizedDescription }
            }
        }
    }

    private func importCSV(_ rows: [[String]]) {
        do {
            let list = try CSVImport.transactions(rows, accountId: csvAccount, store: store)
            store.mutate { d in d.transactions += list }
            message = "Импортировано операций: \(list.count) (дубли пропущены)"
        } catch { message = error.localizedDescription }
        csvRows = nil
    }
}

// MARK: - Инструкция по автоматизации

struct AutomationGuide: View {
    var body: some View {
        List {
            Section {
                Text("iOS не даёт приложениям читать чужие уведомления, поэтому используем приложение «Команды» — оно передаёт текст SMS и оплаты Apple Pay прямо в «Финансы». Настраивается один раз, дальше всё записывается само.")
                    .font(.footnote)
            }
            step("1", "Оплаты Apple Pay — полностью автоматически", [
                "Откройте «Команды» → вкладка «Автоматизация» → «+» → «Транзакция».",
                "Выберите свои карты, «Когда я нажимаю» — все категории, «Запускать сразу».",
                "Создайте новую команду → добавьте действие «Записать оплату Apple Pay» (из приложения Финансы).",
                "В поле «Сумма» выберите переменную «Сумма», в «Продавец» — «Продавец», в «Карта» — «Карта или пропуск».",
                "Готово: каждая оплата iPhone или Apple Watch появится в приложении с категорией.",
            ])
            step("2", "SMS от банка", [
                "«Автоматизация» → «+» → «Сообщение».",
                "«Отправитель» — номер или имя банка (например 900, Tinkoff, Alfa-Bank). «Запускать сразу».",
                "Добавьте действие «Записать из SMS», в поле «Текст» выберите переменную «Сообщение» → «Содержимое».",
                "Повторите для каждого банка.",
            ])
            step("3", "Push банковского приложения", [
                "iOS не передаёт push-уведомления в «Команды». Включите в приложении банка SMS-уведомления или пользуйтесь оплатой Apple Pay — она ловится автоматически.",
                "Любое уведомление можно скопировать и вставить: «+» → «Из SMS».",
            ])
            step("4", "Кнопка действия и Siri", [
                "Настройки → Кнопка действия → Команда → «Добавить операцию». Нажали — ввели сумму — готово.",
                "Siri: «Добавь расход в Финансы», «Сколько я потратил в Финансы».",
            ])
            Section {
                Text("Нераспознанные тексты не теряются — они попадают в раздел «Нераспознанные» на главном экране.").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .formChrome("Автоимпорт")
    }

    private func step(_ n: String, _ title: String, _ items: [String]) -> some View {
        Section {
            ForEach(items.indices, id: \.self) { i in
                HStack(alignment: .top, spacing: 10) {
                    Text("\(i + 1)").font(.caption.weight(.bold)).frame(width: 20, height: 20).background(Circle().fill(Color.lfAccent.opacity(0.3)))
                    Text(items[i]).font(.subheadline)
                }
            }
        } header: {
            Text("\(n). \(title)")
        }
    }
}

// MARK: - Отчёт

struct ReportView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var copied = false

    var body: some View {
        let text = Analytics.report(store.ledger)
        ScrollView {
            Text(text).font(.system(.footnote, design: .monospaced)).textSelection(.enabled).padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .glassCard(22)
                .padding(16)
        }
        .background { LiquidBackground() }
        .navigationTitle("Отчёт для Claude")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 12) {
                Button {
                    UIPasteboard.general.string = text
                    copied = true
                } label: { Label(copied ? "Скопировано" : "Копировать", systemImage: copied ? "checkmark" : "doc.on.doc").frame(maxWidth: .infinity) }
                .glassButtonStyle(prominent: true)
                ShareLink(item: text) { Label("Поделиться", systemImage: "square.and.arrow.up").frame(maxWidth: .infinity) }
                    .glassButtonStyle()
            }
            .controlSize(.large)
            .padding(.horizontal, 16).padding(.bottom, 8)
        }
        .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Закрыть") { app.sheet = nil } } }
    }
}
