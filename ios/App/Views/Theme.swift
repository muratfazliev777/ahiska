import SwiftUI

extension Color {
    init(hex: String?) {
        var h = (hex ?? "#888888").trimmingCharacters(in: .whitespaces)
        if h.hasPrefix("#") { h.removeFirst() }
        if h.count == 3 { h = h.map { "\($0)\($0)" }.joined() }
        let v = UInt64(h, radix: 16) ?? 0x888888
        self.init(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
    }
    static let lfGreen = Color(red: 0.29, green: 0.87, blue: 0.5)
    static let lfRed = Color(red: 0.98, green: 0.44, blue: 0.52)
    static let lfAmber = Color(red: 0.98, green: 0.75, blue: 0.14)
    static let lfAccent = Color(red: 0.545, green: 0.616, blue: 1.0)
    static let lfTeal = Color(red: 0.37, green: 0.92, blue: 0.83)
}

// MARK: - Живой фон (MeshGradient медленно «течёт»)

struct LiquidBackground: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.scenePhase) private var phase

    var body: some View {
        TimelineView(.animation(minimumInterval: 1 / 20, paused: phase != .active)) { ctx in
            MeshGradient(width: 3, height: 3, points: Self.points(ctx.date), colors: scheme == .dark ? Self.dark : Self.light)
        }
        .ignoresSafeArea()
    }

    static func points(_ date: Date) -> [SIMD2<Float>] {
        let t = Float(date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 10_000))
        let a: Float = 0.5 + 0.15 * sin(t * 0.21)
        let b: Float = 0.5 + 0.12 * cos(t * 0.17)
        let cx: Float = 0.5 + 0.18 * sin(t * 0.13)
        let cy: Float = 0.45 + 0.16 * cos(t * 0.19)
        let d: Float = 0.5 + 0.12 * sin(t * 0.23)
        let e: Float = 0.5 + 0.15 * cos(t * 0.16)
        return [
            SIMD2(0, 0), SIMD2(a, 0), SIMD2(1, 0),
            SIMD2(0, b), SIMD2(cx, cy), SIMD2(1, d),
            SIMD2(0, 1), SIMD2(e, 1), SIMD2(1, 1),
        ]
    }

    static let dark: [Color] = [
        Color(red: 0.03, green: 0.03, blue: 0.09), Color(red: 0.17, green: 0.15, blue: 0.55), Color(red: 0.03, green: 0.04, blue: 0.11),
        Color(red: 0.02, green: 0.30, blue: 0.34), Color(red: 0.08, green: 0.07, blue: 0.2), Color(red: 0.35, green: 0.08, blue: 0.36),
        Color(red: 0.03, green: 0.03, blue: 0.08), Color(red: 0.38, green: 0.18, blue: 0.06), Color(red: 0.04, green: 0.03, blue: 0.1),
    ]
    static let light: [Color] = [
        Color(red: 0.93, green: 0.94, blue: 0.99), Color(red: 0.78, green: 0.8, blue: 1.0), Color(red: 0.95, green: 0.95, blue: 0.99),
        Color(red: 0.75, green: 0.95, blue: 0.93), Color(red: 0.96, green: 0.96, blue: 1.0), Color(red: 0.98, green: 0.82, blue: 0.92),
        Color(red: 0.94, green: 0.95, blue: 0.99), Color(red: 1.0, green: 0.9, blue: 0.78), Color(red: 0.93, green: 0.94, blue: 1.0),
    ]
}

// MARK: - Жидкое стекло

extension View {
    /// Карточка из системного Liquid Glass (iOS 26). На iOS 18 — материал с бликовой кромкой.
    @ViewBuilder
    func glassCard(_ radius: CGFloat = 26, tint: Color? = nil, interactive: Bool = false) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self.glassEffect(LFGlass.make(tint: tint, interactive: interactive), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
        } else {
            self.fallbackGlass(radius, tint: tint)
        }
        #else
        self.fallbackGlass(radius, tint: tint)
        #endif
    }

    func fallbackGlass(_ radius: CGFloat, tint: Color?) -> some View {
        let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
        return self
            .background(shape.fill(.ultraThinMaterial))
            .background(shape.fill((tint ?? .clear).opacity(0.18)))
            .overlay(shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.5), .white.opacity(0.05), .white.opacity(0.25)], startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 0.8))
            .shadow(color: .black.opacity(0.25), radius: 18, y: 10)
    }

    @ViewBuilder
    func glassButtonStyle(prominent: Bool = false) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            if prominent { self.buttonStyle(.glassProminent) } else { self.buttonStyle(.glass) }
        } else {
            if prominent { self.buttonStyle(.borderedProminent) } else { self.buttonStyle(.bordered) }
        }
        #else
        if prominent { self.buttonStyle(.borderedProminent) } else { self.buttonStyle(.bordered) }
        #endif
    }

    func card(_ radius: CGFloat = 26, tint: Color? = nil, padding: CGFloat = 16) -> some View {
        self.padding(padding).frame(maxWidth: .infinity, alignment: .leading).glassCard(radius, tint: tint)
    }
}

#if compiler(>=6.2)
@available(iOS 26.0, *)
enum LFGlass {
    static func make(tint: Color?, interactive: Bool) -> Glass {
        var g = Glass.regular
        if let tint { g = g.tint(tint.opacity(0.28)) }
        if interactive { g = g.interactive() }
        return g
    }
}
#endif

// MARK: - Общие компоненты

struct Screen<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        ScrollView {
            VStack(spacing: 14) { content }
                .padding(.horizontal, 16)
                .padding(.top, 4)
                .padding(.bottom, 110)
        }
        .scrollIndicators(.hidden)
        .background { LiquidBackground() }
    }
}

struct CardTitle: View {
    let title: String
    var action: String? = nil
    var onTap: (() -> Void)? = nil
    var body: some View {
        HStack {
            Text(title).font(.headline)
            Spacer()
            if let action, let onTap {
                Button(action, action: onTap).font(.subheadline.weight(.semibold)).foregroundStyle(Color.lfAccent)
            }
        }
    }
}

struct Ring: View {
    let progress: Double
    var color: Color = .lfGreen
    var lineWidth: CGFloat = 9
    var body: some View {
        ZStack {
            Circle().stroke(.primary.opacity(0.1), lineWidth: lineWidth)
            Circle().trim(from: 0, to: max(0.001, min(1, progress)))
                .stroke(color.gradient, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .shadow(color: color.opacity(0.5), radius: 6)
        }
        .animation(.spring(duration: 0.9), value: progress)
    }
}

struct Bubble: View {
    let icon: String
    let color: Color
    var size: CGFloat = 42
    var badge: String? = nil
    var body: some View {
        Text(icon)
            .font(.system(size: size * 0.45))
            .frame(width: size, height: size)
            .background(RoundedRectangle(cornerRadius: size * 0.33, style: .continuous).fill(color.opacity(0.22)))
            .overlay(alignment: .bottomTrailing) {
                if let badge {
                    Text(badge).font(.system(size: 9)).frame(width: 17, height: 17).background(Circle().fill(.thinMaterial)).offset(x: 4, y: 4)
                }
            }
    }
}

struct Chip: View {
    let title: String
    let on: Bool
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Text(title).font(.subheadline.weight(.semibold)).padding(.horizontal, 14).padding(.vertical, 8)
                .foregroundStyle(on ? Color.primary : Color.secondary)
        }
        .buttonStyle(.plain)
        .glassCard(99, tint: on ? .lfAccent : nil, interactive: true)
        .animation(.spring(duration: 0.35), value: on)
    }
}

struct MonthNav: View {
    @Binding var month: String
    var body: some View {
        HStack {
            Button { withAnimation(.snappy) { month = Month.add(month, -1) } } label: { Image(systemName: "chevron.left").frame(width: 40, height: 40) }
            Spacer()
            Text(Month.name(month)).font(.headline).contentTransition(.numericText())
            Spacer()
            Button { withAnimation(.snappy) { month = Month.add(month, 1) } } label: { Image(systemName: "chevron.right").frame(width: 40, height: 40) }
                .disabled(month >= Month.current).opacity(month >= Month.current ? 0.3 : 1)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 6).padding(.vertical, 4)
        .glassCard(99)
    }
}

struct KPI: View {
    let title: String
    let value: String
    var color: Color = .primary
    var sub: String? = nil
    var subColor: Color = .secondary
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.title3.weight(.bold)).foregroundStyle(color).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText())
            if let sub { Text(sub).font(.caption2.weight(.medium)).foregroundStyle(subColor) }
        }
        .card(22, padding: 14)
    }
}

struct ProgressBar: View {
    let value: Double
    var color: Color = .lfAccent
    var height: CGFloat = 6
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(.primary.opacity(0.1))
                Capsule().fill(color.gradient).frame(width: max(height, g.size.width * min(1, max(0, value))))
                    .shadow(color: color.opacity(0.5), radius: 5)
            }
        }
        .frame(height: height)
        .animation(.spring(duration: 0.8), value: value)
    }
}

struct InsightRow: View {
    let insight: Insight
    var color: Color {
        switch insight.level {
        case .bad: return .lfRed
        case .warn: return .lfAmber
        case .good: return .lfGreen
        case .info: return .lfAccent
        }
    }
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Bubble(icon: insight.icon, color: color, size: 38)
            VStack(alignment: .leading, spacing: 3) {
                Text(insight.title).font(.subheadline.weight(.semibold))
                Text(insight.text).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(.primary.opacity(0.05)))
    }
}

struct EmptyState: View {
    let icon: String
    let title: String
    var subtitle: String = ""
    var body: some View {
        VStack(spacing: 6) {
            Text(icon).font(.system(size: 38))
            Text(title).font(.headline)
            if !subtitle.isEmpty { Text(subtitle).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center) }
        }
        .frame(maxWidth: .infinity).padding(.vertical, 20)
    }
}

struct TxRow: View {
    let tx: Tx
    @Environment(Store.self) private var store
    var body: some View {
        let L = store.ledger
        let info = Self.info(tx, L)
        HStack(spacing: 12) {
            Bubble(icon: info.icon, color: info.color, badge: Self.badge(tx.source))
            VStack(alignment: .leading, spacing: 2) {
                Text(info.title).font(.body.weight(.semibold)).lineLimit(1)
                Text(info.sub).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 6)
            Text(info.amount).font(.body.weight(.bold)).monospacedDigit().foregroundStyle(info.amountColor).lineLimit(1)
        }
        .padding(.vertical, 5)
        .contentShape(Rectangle())
    }

    static func badge(_ source: String?) -> String? {
        switch source {
        case "sms": return "✉️"
        case "quick": return "⚡️"
        case "import": return "⬇︎"
        default: return nil
        }
    }

    static func info(_ t: Tx, _ L: Ledger) -> (icon: String, color: Color, title: String, sub: String, amount: String, amountColor: Color) {
        let acc = L.account(t.accountId)?.name
        let time = t.date.count > 10 ? ISO.date(t.date).formatted(date: .omitted, time: .shortened) : ""
        let amt = Money.format(t.amount, t.currency ?? L.base)
        switch t.type {
        case "transfer":
            return ("⇄", .gray, "Перевод между счетами", "\(acc ?? "?") → \(L.account(t.toAccountId)?.name ?? "?")", amt, .secondary)
        case "debt":
            let inc = t.direction == "in"
            return ("🤝", .lfAmber, t.merchant?.isEmpty == false ? t.merchant! : "Долг", (inc ? "Долг · получено" : "Долг · выдано") + (acc.map { " · \($0)" } ?? ""), (inc ? "+" : "−") + amt, inc ? .lfGreen : .primary)
        default:
            let c = L.category(t.categoryId)
            let inc = t.type == "income"
            let title = t.merchant?.isEmpty == false ? t.merchant! : c.name
            var sub = c.name + (acc.map { " · \($0)" } ?? "") + (time.isEmpty ? "" : " · \(time)")
            if t.excluded == true { sub += " · не в аналитике" }
            return (c.icon, Color(hex: c.color), title, sub, (inc ? "+" : "−") + amt, inc ? .lfGreen : .primary)
        }
    }
}
