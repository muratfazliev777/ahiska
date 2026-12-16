import SwiftUI

struct TransactionsView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var query = ""
    @State private var kind = "all"

    private let kinds: [(String, String)] = [("all", "Все"), ("expense", "Расходы"), ("income", "Доходы"), ("transfer", "Переводы"), ("debt", "Долги")]

    var body: some View {
        @Bindable var app = app
        let L = store.ledger
        let list = filtered(L)
        let groups = Dictionary(grouping: list) { ISO.day($0.date) }.sorted { $0.key > $1.key }
        let inc = list.filter { $0.tx.type == "income" && $0.tx.excluded != true }.reduce(0) { $0 + $1.base }
        let exp = list.filter { $0.tx.type == "expense" && $0.tx.excluded != true }.reduce(0) { $0 + $1.base }

        NavigationStack {
            Screen {
                MonthNav(month: $app.txMonth)
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        if let c = app.txCategory {
                            let cat = L.category(c)
                            Chip(title: "\(cat.icon) \(cat.name)  ✕", on: true) { withAnimation { app.txCategory = nil } }
                        }
                        ForEach(kinds.indices, id: \.self) { i in
                            let k = kinds[i]
                            Chip(title: k.1, on: kind == k.0) { withAnimation(.snappy) { kind = k.0 } }
                        }
                    }
                    .padding(.vertical, 2)
                }
                .scrollIndicators(.hidden)

                HStack(spacing: 10) {
                    KPI(title: "Доходы", value: store.fmt(inc), color: .lfGreen)
                    KPI(title: "Расходы", value: store.fmt(exp))
                    KPI(title: "Операций", value: "\(list.count)")
                }

                if list.isEmpty {
                    EmptyState(icon: "🔍", title: query.isEmpty ? "Нет операций" : "Ничего не найдено", subtitle: query.isEmpty ? "За этот месяц пока ничего нет" : "Попробуйте другой запрос")
                        .card()
                }

                LazyVStack(spacing: 14) {
                    ForEach(groups, id: \.key) { g in
                        daySection(g.key, g.value)
                    }
                }
            }
            .navigationTitle("Операции")
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Продавец, заметка, сумма")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Новая операция", systemImage: "plus") { app.sheet = .newTx("expense") }
                        Button("Вставить SMS / текст", systemImage: "doc.on.clipboard") { app.sheet = .paste("") }
                        if !(store.data.inbox?.failed ?? []).isEmpty {
                            Button("Нераспознанные", systemImage: "tray.full") { app.sheet = .failed }
                        }
                    } label: { Image(systemName: "plus.circle.fill") }
                }
            }
        }
    }

    private func filtered(_ L: Ledger) -> [Entry] {
        let q = query.trimmingCharacters(in: .whitespaces).lowercased()
        let qNum = Money.parse(q)
        return L.entries.filter { e in
            if q.isEmpty && e.month != app.txMonth { return false }
            if kind != "all" && e.tx.type != kind { return false }
            if let c = app.txCategory, e.tx.categoryId != c { return false }
            if !q.isEmpty {
                let t = e.tx
                let hay = [t.merchant, t.note, L.category(t.categoryId).name, L.account(t.accountId)?.name].compactMap { $0 }.joined(separator: " ").lowercased()
                if let n = qNum { return abs(t.amount - n) < 0.5 || hay.contains(q) }
                return hay.contains(q)
            }
            return true
        }
    }

    private func daySection(_ day: String, _ items: [Entry]) -> some View {
        let date = ISO.date(day)
        let spent = items.filter { $0.tx.type == "expense" && $0.tx.excluded != true }.reduce(0) { $0 + $1.base }
        let title: String = Calendar.current.isDateInToday(date) ? "Сегодня" : Calendar.current.isDateInYesterday(date) ? "Вчера" : date.formatted(.dateTime.day().month(.wide).weekday(.wide))
        return VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
                if spent > 0 { Text("−\(store.fmt(spent))").font(.subheadline.weight(.medium)).foregroundStyle(.secondary).monospacedDigit() }
            }
            .padding(.horizontal, 6)
            VStack(spacing: 0) {
                ForEach(items, id: \.tx.id) { e in
                    Button { app.sheet = .editTx(e.tx) } label: { TxRow(tx: e.tx) }
                        .buttonStyle(.plain)
                        .contextMenu { menu(e.tx) }
                    if e.tx.id != items.last?.tx.id { Divider().opacity(0.4).padding(.leading, 54) }
                }
            }
            .card(24, padding: 12)
        }
    }

    @ViewBuilder
    private func menu(_ t: Tx) -> some View {
        Button("Изменить", systemImage: "pencil") { app.sheet = .editTx(t) }
        Button("Повторить сегодня", systemImage: "plus.square.on.square") {
            var c = t
            c.id = newID()
            c.date = ISO.now
            c.source = "manual"
            c.auto = nil
            c.raw = nil
            store.saveTx(c)
        }
        if t.type == "expense" || t.type == "income" {
            Button(t.excluded == true ? "Учитывать в аналитике" : "Не учитывать в аналитике", systemImage: "eye.slash") {
                var c = t
                c.excluded = t.excluded == true ? nil : true
                store.saveTx(c)
            }
        }
        Button("Удалить", systemImage: "trash", role: .destructive) { withAnimation { store.delete(\.transactions, t.id) } }
    }
}
