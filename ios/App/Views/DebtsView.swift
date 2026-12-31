import SwiftUI

struct DebtsView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var filter = "owed_to_me"

    var body: some View {
        let L = store.ledger
        let all = store.data.debts.filter(\.isAlive)
        let list = all.filter { d in
            filter == "closed" ? d.closed == true : (d.closed != true && d.direction == filter)
        }.sorted { a, b in
            (a.due?.isEmpty == false ? a.due! : "9999") < (b.due?.isEmpty == false ? b.due! : "9999")
        }
        NavigationStack {
            Screen {
                HStack(spacing: 10) {
                    summary("Мне должны", L.totals.owedToMe, .lfGreen, "owed_to_me")
                    summary("Я должен", L.totals.iOwe, .lfRed, "i_owe")
                }
                Picker("", selection: $filter.animation(.snappy)) {
                    Text("Мне должны").tag("owed_to_me")
                    Text("Я должен").tag("i_owe")
                    Text("Закрытые").tag("closed")
                }
                .pickerStyle(.segmented)

                if list.isEmpty {
                    EmptyState(icon: filter == "i_owe" ? "🙌" : "🤝",
                               title: filter == "closed" ? "Нет закрытых долгов" : filter == "i_owe" ? "Вы никому не должны" : "Вам никто не должен",
                               subtitle: filter == "closed" ? "" : "Нажмите «+», чтобы записать долг — приложение напомнит о сроке")
                        .card()
                }
                ForEach(list) { d in DebtCard(debt: d) }
            }
            .navigationTitle("Долги")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Мне должны", systemImage: "arrow.down.left") { app.sheet = .debt(nil, "owed_to_me") }
                        Button("Я должен", systemImage: "arrow.up.right") { app.sheet = .debt(nil, "i_owe") }
                    } label: { Image(systemName: "plus.circle.fill") }
                }
            }
        }
    }

    private func summary(_ t: String, _ v: Double, _ c: Color, _ f: String) -> some View {
        Button { withAnimation(.snappy) { filter = f } } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(t).font(.caption).foregroundStyle(.secondary)
                Text(store.fmt(v)).font(.title3.weight(.bold)).foregroundStyle(c).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
                Text("\(store.data.debts.filter { $0.isAlive && $0.closed != true && $0.direction == f }.count) чел.").font(.caption2).foregroundStyle(.secondary)
            }
            .card(24, tint: filter == f ? c : nil, padding: 14)
        }
        .buttonStyle(.plain)
    }
}

struct DebtCard: View {
    let debt: Debt
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app

    var body: some View {
        let d = debt
        let mine = d.direction == "owed_to_me"
        let color: Color = mine ? .lfGreen : .lfRed
        let dueDate = d.due.flatMap { $0.isEmpty ? nil : ISO.date($0) }
        let overdue = d.closed != true && (dueDate.map { $0 < Calendar.current.startOfDay(for: Date()) } ?? false)
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 12) {
                Text(String(d.person.prefix(1)).uppercased())
                    .font(.headline).frame(width: 44, height: 44)
                    .background(Circle().fill(color.opacity(0.22)))
                VStack(alignment: .leading, spacing: 2) {
                    Text(d.person).font(.headline)
                    if let n = d.note, !n.isEmpty { Text(n).font(.caption).foregroundStyle(.secondary).lineLimit(2) }
                }
                Spacer()
                VStack(alignment: .trailing, spacing: 2) {
                    Text(Money.format(d.left, d.currency)).font(.headline).foregroundStyle(d.closed == true ? Color.secondary : color).monospacedDigit()
                    if d.paid > 0 { Text("из \(Money.format(d.amount, d.currency))").font(.caption2).foregroundStyle(.secondary) }
                }
            }
            if d.paid > 0 { ProgressBar(value: d.paid / max(d.amount, 1), color: color, height: 5) }
            HStack {
                Label(ISO.date(d.date).formatted(.dateTime.day().month().year()), systemImage: "calendar").font(.caption).foregroundStyle(.secondary)
                if let dueDate {
                    Label(overdue ? "просрочен \(dueDate.formatted(.dateTime.day().month()))" : "до \(dueDate.formatted(.dateTime.day().month()))", systemImage: overdue ? "exclamationmark.triangle.fill" : "bell")
                        .font(.caption.weight(.semibold)).foregroundStyle(overdue ? Color.lfRed : Color.lfAmber)
                }
                Spacer()
                if d.closed != true {
                    Button(mine ? "Вернули" : "Погасить") { app.sheet = .pay(d) }
                        .font(.subheadline.weight(.semibold)).glassButtonStyle().controlSize(.small)
                }
            }
        }
        .card(26, tint: overdue ? .lfRed : nil)
        .contentShape(RoundedRectangle(cornerRadius: 26))
        .onTapGesture { app.sheet = .debt(d, d.direction) }
        .contextMenu {
            Button("Изменить", systemImage: "pencil") { app.sheet = .debt(d, d.direction) }
            if d.closed == true {
                Button("Открыть снова", systemImage: "arrow.uturn.backward") { var x = d; x.closed = nil; store.upsert(\.debts, x) }
            } else {
                Button("Закрыть без оплаты", systemImage: "checkmark.circle") { var x = d; x.closed = true; store.upsert(\.debts, x) }
            }
            Button("Удалить", systemImage: "trash", role: .destructive) { withAnimation { store.delete(\.debts, d.id) } }
        }
    }
}
