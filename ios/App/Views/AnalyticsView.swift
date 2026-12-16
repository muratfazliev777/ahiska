import Charts
import SwiftUI

struct AnalyticsView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app
    @State private var month = Month.current
    @State private var selectedAngle: Double?
    @State private var calcMonthly: Double = -1
    @State private var calcYears: Double = 10
    @State private var calcRate: Double = -1

    var body: some View {
        let L = store.ledger
        let s = L.monthStats(month)
        NavigationStack {
            Screen {
                MonthNav(month: $month)
                kpis(L, s)
                donut(L, s)
                trend(L)
                cumulative(L)
                rule503020(L, s)
                merchants(s)
                subscriptions(L)
                insights(L)
                calculator(L)
                Button { app.sheet = .report } label: {
                    Label("Отчёт для анализа в Claude", systemImage: "doc.text.magnifyingglass").frame(maxWidth: .infinity)
                }
                .glassButtonStyle(prominent: true).controlSize(.large)
            }
            .navigationTitle("Аналитика")
        }
    }

    // MARK: показатели

    private func kpis(_ L: Ledger, _ s: MonthStats) -> some View {
        let isCur = month == Month.current
        let day = isCur ? Calendar.current.component(.day, from: Date()) : Month.days(month)
        let prev = (1...3).map { Month.add(month, -$0) }.map { isCur ? L.monthStats($0, upToDay: day) : L.monthStats($0) }.filter { $0.expense > 0 }
        let avg = prev.isEmpty ? nil : prev.reduce(0) { $0 + $1.expense } / Double(prev.count)
        let change = avg.map { (s.expense - $0) / max($0, 1) }
        let goal = (store.data.settings.savingsGoalPct ?? 20) / 100
        return LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            KPI(title: "Доходы", value: store.fmt(s.income), color: .lfGreen)
            KPI(title: "Расходы", value: store.fmt(s.expense),
                sub: change.map { "\($0 >= 0 ? "+" : "")\(pct($0)) к среднему\(isCur ? " на эту дату" : "")" },
                subColor: (change ?? 0) > 0.1 ? .lfRed : .lfGreen)
            KPI(title: "Норма сбережений", value: pct(s.savingsRate),
                color: (s.savingsRate ?? 0) >= goal ? .lfGreen : (s.savingsRate ?? 0) > 0 ? .lfAmber : .lfRed,
                sub: "цель \(pct(goal))")
            KPI(title: "В среднем в день", value: store.fmt(s.expense / Double(max(day, 1))), sub: "\(s.count) операций")
        }
    }

    private func donut(_ L: Ledger, _ s: MonthStats) -> some View {
        let items = s.byCat.sorted { $0.value > $1.value }
        let total = max(s.expense, 1)
        var acc = 0.0
        let ranges: [(String, ClosedRange<Double>)] = items.map { item in
            let r = acc...(acc + item.value)
            acc += item.value
            return (item.key, r)
        }
        let picked = selectedAngle.flatMap { a in ranges.first { $0.1.contains(a) }?.0 }
        return VStack(alignment: .leading, spacing: 14) {
            CardTitle(title: "Расходы по категориям")
            if items.isEmpty {
                EmptyState(icon: "🍩", title: "Нет расходов за месяц")
            } else {
                Chart(items, id: \.key) { item in
                    let c = L.category(item.key)
                    SectorMark(angle: .value("Сумма", item.value), innerRadius: .ratio(0.62), angularInset: 2)
                        .cornerRadius(6)
                        .foregroundStyle(Color(hex: c.color).gradient)
                        .opacity(picked == nil || picked == item.key ? 1 : 0.35)
                }
                .chartAngleSelection(value: $selectedAngle)
                .chartBackground { _ in
                    VStack(spacing: 2) {
                        if let p = picked, let v = s.byCat[p] {
                            Text(L.category(p).icon).font(.title2)
                            Text(store.fmt(v)).font(.headline).monospacedDigit()
                            Text(pct(v / total)).font(.caption).foregroundStyle(.secondary)
                        } else {
                            Text("Всего").font(.caption).foregroundStyle(.secondary)
                            Text(store.fmt(s.expense)).font(.headline).monospacedDigit()
                        }
                    }
                }
                .frame(height: 230)

                VStack(spacing: 8) {
                    ForEach(items, id: \.key) { item in
                        let c = L.category(item.key)
                        Button { app.showCategory(item.key, month: month) } label: {
                            HStack(spacing: 10) {
                                Circle().fill(Color(hex: c.color)).frame(width: 10, height: 10)
                                Text("\(c.icon) \(c.name)").font(.subheadline)
                                Spacer()
                                if let b = c.budget, b > 0 {
                                    Text("\(pct(item.value / b)) лимита").font(.caption2.weight(.semibold))
                                        .foregroundStyle(item.value > b ? Color.lfRed : .secondary)
                                }
                                Text(store.fmt(item.value)).font(.subheadline.weight(.semibold)).monospacedDigit()
                                Text(pct(item.value / total)).font(.caption).foregroundStyle(.secondary).frame(width: 38, alignment: .trailing)
                            }
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .card()
    }

    private struct Bar: Identifiable {
        var id: String { month + kind }
        let month: String
        let kind: String
        let value: Double
    }

    private func trend(_ L: Ledger) -> some View {
        let months = Month.last(6, from: month)
        let bars: [Bar] = months.flatMap { m -> [Bar] in
            let s = L.monthStats(m)
            return [Bar(month: m, kind: "Доходы", value: s.income), Bar(month: m, kind: "Расходы", value: s.expense)]
        }
        let r = L.range(months)
        let avgSave = r.income > 0 ? (r.income - r.expense) / r.income : nil
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Доходы и расходы, 6 мес")
            Chart(bars) { b in
                BarMark(x: .value("Месяц", Month.shortName(b.month)), y: .value("Сумма", b.value))
                    .position(by: .value("Тип", b.kind))
                    .foregroundStyle(by: .value("Тип", b.kind))
                    .cornerRadius(5)
            }
            .chartForegroundStyleScale(["Доходы": Color.lfGreen.gradient, "Расходы": Color.lfRed.gradient])
            .chartYAxis { AxisMarks { v in AxisGridLine().foregroundStyle(.primary.opacity(0.08)); AxisValueLabel { if let d = v.as(Double.self) { Text(Money.short(d)) } } } }
            .chartLegend(position: .top, alignment: .leading)
            .frame(height: 200)
            HStack {
                Text("Средний доход \(store.fmt(r.income / 6))").font(.caption)
                Spacer()
                Text("Сбережения \(pct(avgSave))").font(.caption.weight(.semibold)).foregroundStyle((avgSave ?? 0) > 0 ? Color.lfGreen : Color.lfRed)
            }
            .foregroundStyle(.secondary)
        }
        .card()
    }

    private struct Point: Identifiable {
        var id: String { series + "\(day)" }
        let series: String
        let day: Int
        let value: Double
    }

    private func cumulative(_ L: Ledger) -> some View {
        let cur = L.dailyCumulative(month)
        let prev = L.dailyCumulative(Month.add(month, -1))
        let isCur = month == Month.current
        let today = isCur ? Calendar.current.component(.day, from: Date()) : cur.count
        var pts: [Point] = prev.enumerated().map { Point(series: "Прошлый месяц", day: $0.offset + 1, value: $0.element) }
        pts += cur.prefix(today).enumerated().map { Point(series: "Этот месяц", day: $0.offset + 1, value: $0.element) }
        let budget = store.data.settings.monthlyBudget ?? 0
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Темп трат")
            Chart {
                ForEach(pts) { p in
                    LineMark(x: .value("День", p.day), y: .value("Сумма", p.value), series: .value("Ряд", p.series))
                        .foregroundStyle(by: .value("Ряд", p.series))
                        .interpolationMethod(.monotone)
                        .lineStyle(StrokeStyle(lineWidth: p.series == "Этот месяц" ? 3 : 1.5, dash: p.series == "Этот месяц" ? [] : [4, 4]))
                }
                ForEach(pts.filter { $0.series == "Этот месяц" }) { p in
                    AreaMark(x: .value("День", p.day), y: .value("Сумма", p.value))
                        .foregroundStyle(LinearGradient(colors: [Color.lfAccent.opacity(0.35), .clear], startPoint: .top, endPoint: .bottom))
                        .interpolationMethod(.monotone)
                }
                if budget > 0 {
                    RuleMark(y: .value("Бюджет", budget)).foregroundStyle(Color.lfAmber).lineStyle(StrokeStyle(lineWidth: 1, dash: [3, 3]))
                        .annotation(position: .top, alignment: .leading) { Text("бюджет").font(.caption2).foregroundStyle(Color.lfAmber) }
                }
            }
            .chartForegroundStyleScale(["Этот месяц": Color.lfAccent, "Прошлый месяц": Color.secondary])
            .chartYAxis { AxisMarks { v in AxisGridLine().foregroundStyle(.primary.opacity(0.08)); AxisValueLabel { if let d = v.as(Double.self) { Text(Money.short(d)) } } } }
            .chartLegend(position: .top, alignment: .leading)
            .frame(height: 190)
        }
        .card()
    }

    private func rule503020(_ L: Ledger, _ s: MonthStats) -> some View {
        var need = 0.0, want = 0.0, save = 0.0
        for (c, v) in s.byCat {
            switch L.category(c).group {
            case "need": need += v
            case "save": save += v
            default: want += v
            }
        }
        let income = max(s.income, 1)
        let saved = max(0, s.income - s.expense) + save
        let rows: [(String, String, Double, Double, Color)] = [
            ("🏠", "Необходимое", need / income, 0.5, .lfAccent),
            ("🎉", "Желания", want / income, 0.3, .lfAmber),
            ("💰", "Сбережения и долги", saved / income, 0.2, .lfGreen),
        ]
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Правило 50 / 30 / 20")
            if s.income <= 0 {
                Text("Добавьте доходы за месяц, чтобы сравнить структуру расходов с ориентиром.").font(.footnote).foregroundStyle(.secondary)
            } else {
                ForEach(rows.indices, id: \.self) { i in
                    let r = rows[i]
                    let over = r.1 == "Сбережения и долги" ? r.2 < r.3 : r.2 > r.3
                    VStack(alignment: .leading, spacing: 5) {
                        HStack {
                            Text("\(r.0) \(r.1)").font(.subheadline)
                            Spacer()
                            Text("\(pct(r.2)) · ориентир \(pct(r.3))").font(.caption.weight(.semibold)).foregroundStyle(over ? Color.lfAmber : Color.lfGreen)
                        }
                        ProgressBar(value: r.2, color: r.4)
                    }
                }
            }
        }
        .card()
    }

    private func merchants(_ s: MonthStats) -> some View {
        let top = s.byMerchant.sorted { $0.value > $1.value }.prefix(7)
        return VStack(alignment: .leading, spacing: 10) {
            CardTitle(title: "Где тратите больше всего")
            if top.isEmpty { Text("Нет данных о продавцах").font(.footnote).foregroundStyle(.secondary) }
            let arr = Array(top)
            ForEach(arr.indices, id: \.self) { i in
                HStack {
                    Text("\(i + 1)").font(.caption.weight(.bold)).foregroundStyle(.secondary).frame(width: 18)
                    Text(arr[i].key).font(.subheadline).lineLimit(1)
                    Spacer()
                    Text(store.fmt(arr[i].value)).font(.subheadline.weight(.semibold)).monospacedDigit()
                }
            }
        }
        .card()
    }

    @ViewBuilder
    private func subscriptions(_ L: Ledger) -> some View {
        let subs = Analytics.subscriptions(L)
        if !subs.isEmpty {
            let total = subs.reduce(0) { $0 + $1.monthly }
            VStack(alignment: .leading, spacing: 10) {
                CardTitle(title: "Регулярные платежи")
                Text("≈ \(store.fmt(total)) в месяц · \(store.fmt(total * 12)) в год").font(.footnote).foregroundStyle(.secondary)
                ForEach(subs.prefix(8)) { sub in
                    HStack {
                        Text("🔁").font(.callout)
                        VStack(alignment: .leading, spacing: 1) {
                            Text(sub.merchant).font(.subheadline).lineLimit(1)
                            Text("последний \(sub.last.formatted(.dateTime.day().month()))").font(.caption2).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(store.fmt(sub.monthly)).font(.subheadline.weight(.semibold)).monospacedDigit()
                    }
                }
            }
            .card()
        }
    }

    private func insights(_ L: Ledger) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            CardTitle(title: "Рекомендации")
            ForEach(Analytics.insights(L)) { InsightRow(insight: $0) }
        }
        .card()
    }

    private func calculator(_ L: Ledger) -> some View {
        let r = L.range(Month.last(3))
        let suggested = max(0, (r.income - r.expense) / 3).rounded()
        let monthly = calcMonthly < 0 ? suggested : calcMonthly
        let rate = calcRate < 0 ? (store.data.settings.investReturn ?? 10) : calcRate
        let start = max(0, L.totals.liquid)
        let p = Analytics.project(start: start, monthly: monthly, annualPct: rate, years: Int(calcYears))
        return VStack(alignment: .leading, spacing: 12) {
            CardTitle(title: "Калькулятор капитала")
            Text("Сколько будет, если откладывать каждый месяц и инвестировать под сложный процент").font(.footnote).foregroundStyle(.secondary)
            Text(store.fmt(p.total)).font(.system(size: 34, weight: .bold, design: .rounded)).monospacedDigit().foregroundStyle(Color.lfGreen).contentTransition(.numericText())
            Text("вложено \(store.fmt(p.invested)) · доход от процентов \(store.fmt(p.total - p.invested))").font(.caption).foregroundStyle(.secondary)
            slider("В месяц", store.fmt(monthly), Binding(get: { monthly }, set: { calcMonthly = $0.rounded() }), 0...max(200_000 * L.rate("RUB"), suggested * 3, 100), step: max(1, (10 * L.rate("RUB")).rounded()))
            slider("Лет", "\(Int(calcYears))", $calcYears, 1...40, step: 1)
            slider("Доходность", String(format: "%.0f%% годовых", rate), Binding(get: { rate }, set: { calcRate = $0 }), 0...30, step: 1)
        }
        .card()
    }

    private func slider(_ t: String, _ v: String, _ b: Binding<Double>, _ r: ClosedRange<Double>, step: Double) -> some View {
        VStack(spacing: 2) {
            HStack {
                Text(t).font(.subheadline)
                Spacer()
                Text(v).font(.subheadline.weight(.semibold)).monospacedDigit()
            }
            Slider(value: b, in: r, step: step)
        }
    }
}
