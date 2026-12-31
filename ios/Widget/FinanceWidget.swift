import SwiftUI
import WidgetKit

struct Snapshot: TimelineEntry {
    let date: Date
    let spent: Double
    let income: Double
    let limit: Double
    let today: Double
    let netWorth: Double
    let base: String
    let top: [(icon: String, name: String, value: Double, color: String)]
    let empty: Bool

    static let placeholder = Snapshot(date: Date(), spent: 48_200, income: 120_000, limit: 90_000, today: 1_250, netWorth: 1_250_000, base: "RUB",
                                      top: [("🛒", "Продукты", 18_400, "#34d399"), ("☕️", "Кафе", 9_800, "#f59e0b"), ("🚕", "Транспорт", 6_100, "#60a5fa")], empty: false)

    static func load() -> Snapshot {
        guard let d = Storage.load() else { return Snapshot(date: Date(), spent: 0, income: 0, limit: 0, today: 0, netWorth: 0, base: "RUB", top: [], empty: true) }
        let L = Ledger(d)
        let m = L.monthStats(Month.current)
        let f = L.forecast()
        let limit = (d.settings.monthlyBudget ?? 0) > 0 ? d.settings.monthlyBudget! : (m.income > 0 ? m.income : max(f.projected, 1))
        let top = m.byCat.sorted { $0.value > $1.value }.prefix(3).map { item -> (icon: String, name: String, value: Double, color: String) in
            let c = L.category(item.key)
            return (c.icon, c.name, item.value, c.color)
        }
        return Snapshot(date: Date(), spent: m.expense, income: m.income, limit: limit, today: L.todayExpense(), netWorth: L.totals.netWorth, base: L.base, top: Array(top), empty: d.transactions.isEmpty)
    }
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Snapshot { .placeholder }
    func getSnapshot(in context: Context, completion: @escaping (Snapshot) -> Void) {
        completion(context.isPreview ? .placeholder : Snapshot.load())
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Snapshot>) -> Void) {
        let next = Calendar.current.date(byAdding: .minute, value: 30, to: Date()) ?? Date()
        completion(Timeline(entries: [Snapshot.load()], policy: .after(next)))
    }
}

private func hex(_ s: String) -> Color {
    var h = s
    if h.hasPrefix("#") { h.removeFirst() }
    let v = UInt64(h, radix: 16) ?? 0x888888
    return Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
}

private let accent = Color(red: 0.545, green: 0.616, blue: 1.0)
private let green = Color(red: 0.29, green: 0.87, blue: 0.5)
private let red = Color(red: 0.98, green: 0.44, blue: 0.52)
private let amber = Color(red: 0.98, green: 0.75, blue: 0.14)

private func progressColor(_ p: Double) -> Color { p > 1 ? red : p > 0.85 ? amber : green }

struct WidgetBackground: View {
    var body: some View {
        LinearGradient(colors: [Color(red: 0.1, green: 0.09, blue: 0.3), Color(red: 0.03, green: 0.04, blue: 0.12), Color(red: 0.02, green: 0.22, blue: 0.26)],
                       startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}

struct FinanceWidgetView: View {
    let e: Snapshot
    @Environment(\.widgetFamily) private var family

    var body: some View {
        switch family {
        case .accessoryCircular: circular
        case .accessoryRectangular: rectangular
        case .accessoryInline: Text("−\(Money.short(e.spent)) за месяц")
        case .systemMedium: medium
        default: small
        }
    }

    private var p: Double { e.spent / max(e.limit, 1) }

    private var ring: some View {
        ZStack {
            Circle().stroke(.white.opacity(0.15), lineWidth: 8)
            Circle().trim(from: 0, to: max(0.001, min(1, p)))
                .stroke(progressColor(p).gradient, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text(pct(p)).font(.system(size: 14, weight: .bold, design: .rounded)).foregroundStyle(.white)
        }
    }

    private var small: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                ring.frame(width: 50, height: 50)
                Spacer()
                Image(systemName: "plus.circle.fill").font(.title2).foregroundStyle(accent)
            }
            Spacer(minLength: 0)
            Text("Расходы за месяц").font(.caption2).foregroundStyle(.white.opacity(0.6))
            Text(Money.format(e.spent, e.base)).font(.system(size: 20, weight: .bold, design: .rounded)).foregroundStyle(.white)
                .lineLimit(1).minimumScaleFactor(0.6)
            Text("сегодня \(Money.format(e.today, e.base))").font(.caption2).foregroundStyle(.white.opacity(0.6)).lineLimit(1)
        }
        .widgetURL(URL(string: "liquidfinance://add?type=expense"))
    }

    private var medium: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Капитал").font(.caption2).foregroundStyle(.white.opacity(0.6))
                Text(Money.format(e.netWorth, e.base)).font(.system(size: 18, weight: .bold, design: .rounded)).foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
                Spacer(minLength: 0)
                HStack(spacing: 10) {
                    ring.frame(width: 46, height: 46)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("−" + Money.short(e.spent)).font(.subheadline.weight(.bold)).foregroundStyle(.white)
                        Text("+" + Money.short(e.income)).font(.caption.weight(.semibold)).foregroundStyle(green)
                    }
                }
            }
            VStack(alignment: .leading, spacing: 7) {
                if e.top.isEmpty {
                    Text(e.empty ? "Добавьте первую операцию" : "Нет расходов в этом месяце").font(.caption).foregroundStyle(.white.opacity(0.7))
                }
                ForEach(e.top.indices, id: \.self) { i in
                    let t = e.top[i]
                    HStack(spacing: 6) {
                        Text(t.icon).font(.caption)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack {
                                Text(t.name).font(.caption2).foregroundStyle(.white.opacity(0.8)).lineLimit(1)
                                Spacer(minLength: 2)
                                Text(Money.short(t.value)).font(.caption2.weight(.bold)).foregroundStyle(.white)
                            }
                            GeometryReader { g in
                                Capsule().fill(hex(t.color)).frame(width: g.size.width * min(1, t.value / max(e.top[0].value, 1)), height: 4)
                            }
                            .frame(height: 4)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .widgetURL(URL(string: "liquidfinance://tab/analytics"))
    }

    private var circular: some View {
        Gauge(value: min(1, p)) {
            Text("₽")
        } currentValueLabel: {
            Text(Money.short(e.spent)).font(.system(size: 12, weight: .bold))
        }
        .gaugeStyle(.accessoryCircular)
        .widgetURL(URL(string: "liquidfinance://add?type=expense"))
    }

    private var rectangular: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("Финансы · \(Month.name(Month.current))").font(.caption2).widgetAccentable()
            Text("−\(Money.format(e.spent, e.base))").font(.headline)
            Gauge(value: min(1, p)) { EmptyView() }.gaugeStyle(.accessoryLinearCapacity)
        }
    }
}

struct FinanceWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FinanceWidget", provider: Provider()) { e in
            FinanceWidgetView(e: e)
                .containerBackground(for: .widget) { WidgetBackground() }
        }
        .configurationDisplayName("Финансы")
        .description("Расходы за месяц, бюджет и капитал")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct FinanceWidgets: WidgetBundle {
    var body: some Widget { FinanceWidget() }
}
