import Charts
import SwiftUI

struct CapitalView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app

    var body: some View {
        let L = store.ledger
        NavigationStack {
            Screen {
                header(L)
                history
                structure(L)
                accounts(L)
                assets(L)
                goals
            }
            .navigationTitle("Капитал")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Button("Счёт или карта", systemImage: "creditcard") { app.sheet = .account(nil) }
                        Button("Актив или кредит", systemImage: "chart.line.uptrend.xyaxis") { app.sheet = .asset(nil) }
                        Button("Цель накопления", systemImage: "target") { app.sheet = .goal(nil) }
                    } label: { Image(systemName: "plus.circle.fill") }
                }
            }
        }
    }

    private func header(_ L: Ledger) -> some View {
        let T = L.totals
        let expense3 = L.range(Month.last(3, from: Month.add(Month.current, -1))).expense / 3
        let cushion = expense3 > 0 ? T.liquid / expense3 : nil
        return VStack(alignment: .leading, spacing: 8) {
            Text("Чистый капитал").font(.subheadline).foregroundStyle(.secondary)
            Text(store.fmt(T.netWorth)).font(.system(size: 38, weight: .bold, design: .rounded)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.5)
            HStack(spacing: 16) {
                VStack(alignment: .leading) {
                    Text("Ликвидно").font(.caption2).foregroundStyle(.secondary)
                    Text(store.fmt(T.liquid)).font(.subheadline.weight(.semibold)).monospacedDigit()
                }
                if let cushion {
                    VStack(alignment: .leading) {
                        Text("Подушка").font(.caption2).foregroundStyle(.secondary)
                        Text(String(format: "%.1f мес", cushion)).font(.subheadline.weight(.semibold))
                            .foregroundStyle(cushion >= 6 ? Color.lfGreen : cushion >= 3 ? Color.lfAmber : Color.lfRed)
                    }
                }
                VStack(alignment: .leading) {
                    Text("Обязательства").font(.caption2).foregroundStyle(.secondary)
                    Text(store.fmt(T.liabilities + T.iOwe)).font(.subheadline.weight(.semibold)).foregroundStyle(Color.lfRed).monospacedDigit()
                }
            }
        }
        .card(30, tint: .lfTeal, padding: 20)
    }

    @ViewBuilder
    private var history: some View {
        let pts = store.data.snapshots.sorted { $0.key < $1.key }.suffix(12)
        if pts.count >= 2 {
            VStack(alignment: .leading, spacing: 10) {
                CardTitle(title: "Динамика капитала")
                Chart(Array(pts), id: \.key) { p in
                    AreaMark(x: .value("Месяц", Month.shortName(p.key) + "\n" + String(p.key.prefix(4).suffix(2))), y: .value("Капитал", p.value))
                        .foregroundStyle(LinearGradient(colors: [Color.lfTeal.opacity(0.4), .clear], startPoint: .top, endPoint: .bottom))
                        .interpolationMethod(.monotone)
                    LineMark(x: .value("Месяц", Month.shortName(p.key) + "\n" + String(p.key.prefix(4).suffix(2))), y: .value("Капитал", p.value))
                        .foregroundStyle(Color.lfTeal)
                        .lineStyle(StrokeStyle(lineWidth: 3))
                        .interpolationMethod(.monotone)
                        .symbol(.circle)
                }
                .chartYAxis { AxisMarks { v in AxisGridLine().foregroundStyle(.primary.opacity(0.08)); AxisValueLabel { if let d = v.as(Double.self) { Text(Money.short(d)) } } } }
                .frame(height: 170)
            }
            .card()
        }
    }

    private struct Slice: Identifiable {
        let id: String
        let name: String
        let value: Double
        let color: Color
    }

    private func structure(_ L: Ledger) -> some View {
        var byType: [String: Double] = [:]
        for a in store.data.assets where a.isAlive && !a.kind.liability { byType[a.type, default: 0] += L.toBase(a.value, a.currency) }
        let palette: [Color] = [.lfAccent, .lfTeal, .lfAmber, .lfGreen, .pink, .orange, .purple, .mint, .cyan, .indigo]
        var slices: [Slice] = []
        if L.totals.accounts > 0 { slices.append(Slice(id: "accounts", name: "💳 Счета", value: L.totals.accounts, color: Color(red: 0.4, green: 0.45, blue: 1))) }
        for (i, k) in AssetKind.order.enumerated() where (byType[k] ?? 0) > 0 {
            let kind = AssetKind.all[k]!
            slices.append(Slice(id: k, name: "\(kind.icon) \(kind.name)", value: byType[k]!, color: palette[i % palette.count]))
        }
        if L.totals.owedToMe > 0 { slices.append(Slice(id: "owed", name: "🤝 Мне должны", value: L.totals.owedToMe, color: Color(red: 0.6, green: 0.9, blue: 0.6))) }
        let total = max(slices.reduce(0) { $0 + $1.value }, 1)
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Структура активов")
            if slices.isEmpty {
                EmptyState(icon: "🏦", title: "Добавьте счета и активы", subtitle: "Вклады, инвестиции, недвижимость, авто — чтобы видеть полный капитал")
            } else {
                HStack(spacing: 16) {
                    Chart(slices) { s in
                        SectorMark(angle: .value("Сумма", s.value), innerRadius: .ratio(0.6), angularInset: 2).cornerRadius(5).foregroundStyle(s.color.gradient)
                    }
                    .frame(width: 130, height: 130)
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(slices) { s in
                            HStack(spacing: 6) {
                                Circle().fill(s.color).frame(width: 8, height: 8)
                                Text(s.name).font(.caption).lineLimit(1)
                                Spacer(minLength: 2)
                                Text(pct(s.value / total)).font(.caption.weight(.semibold)).monospacedDigit()
                            }
                        }
                    }
                }
            }
        }
        .card()
    }

    private func accounts(_ L: Ledger) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            CardTitle(title: "Счета и карты", action: "Добавить") { app.sheet = .account(nil) }
            ForEach(store.accounts) { a in
                Button { app.sheet = .account(a) } label: {
                    HStack(spacing: 12) {
                        Bubble(icon: AccountKind.icon[a.type] ?? "💳", color: Color(hex: a.color), size: 40)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(a.name).font(.subheadline.weight(.semibold))
                            Text([AccountKind.name[a.type] ?? "", (a.last4 ?? "").isEmpty ? nil : "•• \(a.last4!)", a.id == store.data.settings.defaultAccountId ? "по умолчанию" : nil].compactMap { $0 }.joined(separator: " · "))
                                .font(.caption).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(Money.format(L.balance(a.id), a.currency)).font(.subheadline.weight(.bold)).monospacedDigit()
                            .foregroundStyle(L.balance(a.id) < 0 ? Color.lfRed : .primary)
                    }
                    .padding(.vertical, 3)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .card()
    }

    private func assets(_ L: Ledger) -> some View {
        let list = store.data.assets.filter(\.isAlive)
        let pos = list.filter { !$0.kind.liability }.sorted { L.toBase($0.value, $0.currency) > L.toBase($1.value, $1.currency) }
        let neg = list.filter { $0.kind.liability }
        return VStack(alignment: .leading, spacing: 8) {
            CardTitle(title: "Активы и кредиты", action: "Добавить") { app.sheet = .asset(nil) }
            if list.isEmpty { Text("Вклады, акции, крипта, недвижимость, авто, кредиты и ипотека").font(.footnote).foregroundStyle(.secondary) }
            ForEach(pos + neg) { a in
                Button { app.sheet = .asset(a) } label: { assetRow(a) }.buttonStyle(.plain)
            }
        }
        .card()
    }

    private func assetRow(_ a: Asset) -> some View {
        let k = a.kind
        let h = (a.history ?? []).sorted { $0.date < $1.date }
        let change = h.count >= 2 ? a.value - h[h.count - 2].value : nil
        var sub = k.name
        if let r = a.rate, r > 0 { sub += " · \(String(format: "%g", r))%" }
        if let p = a.payment, p > 0 { sub += " · платёж \(Money.format(p, a.currency))" }
        return HStack(spacing: 12) {
            Bubble(icon: k.icon, color: k.liability ? .lfRed : .lfTeal, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(a.name).font(.subheadline.weight(.semibold))
                Text(sub).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            VStack(alignment: .trailing, spacing: 2) {
                Text((k.liability ? "−" : "") + Money.format(a.value, a.currency)).font(.subheadline.weight(.bold)).monospacedDigit()
                    .foregroundStyle(k.liability ? Color.lfRed : .primary)
                if let change, abs(change) > 0.5 {
                    Text(Money.format(change, a.currency, sign: true)).font(.caption2.weight(.semibold))
                        .foregroundStyle((change > 0) != k.liability ? Color.lfGreen : Color.lfRed)
                }
            }
        }
        .padding(.vertical, 3)
        .contentShape(Rectangle())
    }

    private var goals: some View {
        let list = store.data.goals.filter(\.isAlive)
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Цели", action: "Добавить") { app.sheet = .goal(nil) }
            if list.isEmpty { Text("Подушка безопасности, отпуск, машина — поставьте цель и следите за прогрессом").font(.footnote).foregroundStyle(.secondary) }
            ForEach(list) { g in
                Button { app.sheet = .goal(g) } label: { GoalRow(goal: g) }.buttonStyle(.plain)
            }
        }
        .card()
    }
}
