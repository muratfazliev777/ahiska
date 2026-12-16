import SwiftUI

struct HomeView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app

    var body: some View {
        let L = store.ledger
        let month = L.monthStats(Month.current)
        let f = L.forecast()
        NavigationStack {
            Screen {
                netWorthCard(L)
                monthCard(L, month: month, f: f)
                quickActions
                if let failed = store.data.inbox?.failed, !failed.isEmpty { failedBanner(failed.count) }
                insightsCard(L)
                categoriesCard(L, month: month)
                recentCard(L)
                goalsCard
            }
            .navigationTitle(greeting)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { app.sheet = .settings } label: { Image(systemName: "gearshape.fill") }
                }
                ToolbarItem(placement: .topBarLeading) { SyncBadge() }
            }
            .refreshable { await Sync.run(manual: true) }
        }
    }

    private var greeting: String {
        let h = Calendar.current.component(.hour, from: Date())
        let g = h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер"
        if let n = store.data.settings.name, !n.isEmpty { return "\(g), \(n)" }
        return g
    }

    // MARK: карточки

    private func netWorthCard(_ L: Ledger) -> some View {
        let T = L.totals
        let prev = store.data.snapshots[Month.add(Month.current, -1)]
        let delta = prev.map { T.netWorth - $0 }
        return Button { app.tab = .capital } label: {
            VStack(alignment: .leading, spacing: 10) {
                Text("Чистый капитал").font(.subheadline).foregroundStyle(.secondary)
                Text(store.fmt(T.netWorth))
                    .font(.system(size: 40, weight: .bold, design: .rounded)).monospacedDigit()
                    .lineLimit(1).minimumScaleFactor(0.5)
                    .contentTransition(.numericText())
                if let delta, abs(delta) >= 1 {
                    Label("\(store.fmt(delta, sign: true)) за месяц", systemImage: delta >= 0 ? "arrow.up.right" : "arrow.down.right")
                        .font(.footnote.weight(.semibold)).foregroundStyle(delta >= 0 ? Color.lfGreen : Color.lfRed)
                }
                HStack(spacing: 0) {
                    mini("На счетах", T.accounts)
                    mini("Мне должны", T.owedToMe, .lfGreen)
                    mini("Я должен", T.iOwe + T.liabilities, .lfRed)
                }
                .padding(.top, 4)
            }
            .card(30, tint: .lfAccent, padding: 20)
        }
        .buttonStyle(.plain)
    }

    private func mini(_ t: String, _ v: Double, _ c: Color = .primary) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(t).font(.caption2).foregroundStyle(.secondary)
            Text(Money.short(v)).font(.subheadline.weight(.bold)).foregroundStyle(c).monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func monthCard(_ L: Ledger, month: MonthStats, f: (spent: Double, projected: Double, passed: Int, days: Int, perDay: Double)) -> some View {
        let s = store.data.settings
        let limit = (s.monthlyBudget ?? 0) > 0 ? s.monthlyBudget! : (month.income > 0 ? month.income : max(f.projected, 1))
        let p = month.expense / max(limit, 1)
        let color: Color = p > 1 ? .lfRed : p > 0.85 ? .lfAmber : .lfGreen
        let left = Double(max(1, f.days - f.passed + 1))
        let canPerDay = max(0, limit - month.expense) / left
        return HStack(spacing: 18) {
            ZStack {
                Ring(progress: p, color: color, lineWidth: 11)
                VStack(spacing: 0) {
                    Text(pct(p)).font(.title3.weight(.bold)).monospacedDigit()
                    Text((s.monthlyBudget ?? 0) > 0 ? "бюджета" : month.income > 0 ? "дохода" : "прогноза").font(.caption2).foregroundStyle(.secondary)
                }
            }
            .frame(width: 104, height: 104)
            VStack(alignment: .leading, spacing: 7) {
                Text(Month.name(Month.current)).font(.headline)
                row("Доходы", store.fmt(month.income), .lfGreen)
                row("Расходы", store.fmt(month.expense), .primary)
                row("Прогноз", store.fmt(f.projected), f.projected > limit ? .lfRed : .secondary)
                row("Можно в день", store.fmt(canPerDay), .lfTeal)
            }
        }
        .card(28)
    }

    private func row(_ t: String, _ v: String, _ c: Color) -> some View {
        HStack {
            Text(t).font(.footnote).foregroundStyle(.secondary)
            Spacer(minLength: 4)
            Text(v).font(.footnote.weight(.semibold)).foregroundStyle(c).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
        }
    }

    private var quickActions: some View {
        HStack(spacing: 10) {
            quick("Расход", "minus", .lfRed) { app.sheet = .newTx("expense") }
            quick("Доход", "plus", .lfGreen) { app.sheet = .newTx("income") }
            quick("Перевод", "arrow.left.arrow.right", .lfAccent) { app.sheet = .newTx("transfer") }
            quick("Из SMS", "text.viewfinder", .lfAmber) { app.sheet = .paste("") }
        }
    }

    private func quick(_ title: String, _ icon: String, _ color: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 7) {
                Image(systemName: icon).font(.headline).foregroundStyle(color)
                    .frame(width: 40, height: 40).background(Circle().fill(color.opacity(0.18)))
                Text(title).font(.caption.weight(.semibold)).foregroundStyle(.primary)
            }
            .frame(maxWidth: .infinity).padding(.vertical, 12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .glassCard(22, interactive: true)
    }

    private func failedBanner(_ n: Int) -> some View {
        Button { app.sheet = .failed } label: {
            HStack(spacing: 12) {
                Bubble(icon: "📥", color: .lfAmber, size: 38)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Не распознано: \(n)").font(.subheadline.weight(.semibold))
                    Text("Уведомления, которые нужно разобрать вручную").font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "chevron.right").foregroundStyle(.tertiary)
            }
            .card(22, tint: .lfAmber, padding: 12)
        }
        .buttonStyle(.plain)
    }

    private func insightsCard(_ L: Ledger) -> some View {
        let list = Array(Analytics.insights(L).prefix(3))
        return VStack(alignment: .leading, spacing: 10) {
            CardTitle(title: "Советы", action: "Все") { app.tab = .analytics }
            ForEach(list) { InsightRow(insight: $0) }
        }
        .card()
    }

    private func categoriesCard(_ L: Ledger, month: MonthStats) -> some View {
        let top = month.byCat.sorted { $0.value > $1.value }.prefix(5)
        let maxV = top.first?.value ?? 1
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "На что уходят деньги", action: "Анализ") { app.tab = .analytics }
            if top.isEmpty {
                EmptyState(icon: "🧾", title: "Пока нет расходов", subtitle: "Добавьте операцию или настройте автоимпорт из уведомлений банка")
            }
            ForEach(Array(top), id: \.key) { item in
                let id = item.key
                let v = item.value
                let c = L.category(id)
                Button { app.showCategory(id, month: Month.current) } label: {
                    HStack(spacing: 10) {
                        Bubble(icon: c.icon, color: Color(hex: c.color), size: 34)
                        VStack(alignment: .leading, spacing: 5) {
                            HStack {
                                Text(c.name).font(.subheadline.weight(.medium))
                                Spacer()
                                Text(store.fmt(v)).font(.subheadline.weight(.semibold)).monospacedDigit()
                            }
                            ProgressBar(value: v / maxV, color: Color(hex: c.color), height: 5)
                        }
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .card()
    }

    private func recentCard(_ L: Ledger) -> some View {
        let list = Array(L.entries.prefix(6))
        return VStack(alignment: .leading, spacing: 6) {
            CardTitle(title: "Последние операции", action: "Все") { app.txCategory = nil; app.txMonth = Month.current; app.tab = .tx }
            if list.isEmpty { EmptyState(icon: "✨", title: "Здесь появятся операции") }
            ForEach(list, id: \.tx.id) { e in
                Button { app.sheet = .editTx(e.tx) } label: { TxRow(tx: e.tx) }.buttonStyle(.plain)
            }
        }
        .card()
    }

    @ViewBuilder
    private var goalsCard: some View {
        let goals = store.data.goals.filter(\.isAlive)
        if !goals.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                CardTitle(title: "Цели", action: "Добавить") { app.sheet = .goal(nil) }
                ForEach(goals) { g in
                    Button { app.sheet = .goal(g) } label: { GoalRow(goal: g) }.buttonStyle(.plain)
                }
            }
            .card()
        }
    }
}

struct GoalRow: View {
    let goal: Goal
    @Environment(Store.self) private var store
    var body: some View {
        let p = goal.saved / max(goal.target, 1)
        HStack(spacing: 12) {
            ZStack {
                Ring(progress: p, color: .lfTeal, lineWidth: 5)
                Text(goal.icon ?? "🎯").font(.system(size: 18))
            }
            .frame(width: 46, height: 46)
            VStack(alignment: .leading, spacing: 3) {
                Text(goal.name).font(.subheadline.weight(.semibold))
                Text("\(store.fmt(goal.saved)) из \(store.fmt(goal.target))").font(.caption).foregroundStyle(.secondary).monospacedDigit()
                if let due = goal.due, !due.isEmpty, goal.saved < goal.target {
                    let months = max(1, Calendar.current.dateComponents([.month], from: Date(), to: ISO.date(due)).month ?? 1)
                    Text("≈ \(store.fmt((goal.target - goal.saved) / Double(months))) в месяц до \(ISO.date(due).formatted(.dateTime.month(.wide).year()))")
                        .font(.caption2).foregroundStyle(Color.lfTeal)
                }
            }
            Spacer()
            Text(pct(p)).font(.subheadline.weight(.bold)).monospacedDigit()
        }
        .contentShape(Rectangle())
    }
}

struct SyncBadge: View {
    @Environment(Store.self) private var store
    var body: some View {
        if SyncConfig.current.enabled {
            switch store.syncState {
            case .busy: ProgressView().controlSize(.small)
            case .error: Image(systemName: "exclamationmark.icloud.fill").foregroundStyle(Color.lfRed)
            case .ok: Image(systemName: "checkmark.icloud.fill").foregroundStyle(Color.lfGreen)
            case .idle: Image(systemName: "icloud").foregroundStyle(.secondary)
            }
        }
    }
}
