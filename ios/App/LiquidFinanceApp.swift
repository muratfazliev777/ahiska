import LocalAuthentication
import SwiftUI

@main
struct LiquidFinanceApp: App {
    @State private var store = Store.shared
    @State private var app = AppState()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
                .environment(app)
                .preferredColorScheme(app.scheme(store.data.settings.theme))
                .tint(.lfAccent)
                .onOpenURL { app.open($0) }
                .onChange(of: phase) { _, p in
                    switch p {
                    case .active:
                        store.reloadIfChanged()
                        Task { await Sync.run() }
                    case .background:
                        if store.data.settings.faceID == true { app.locked = true }
                    default: break
                    }
                }
        }
    }
}

// MARK: - Состояние интерфейса

@MainActor
@Observable
final class AppState {
    enum TabID: String, Hashable { case home, tx, analytics, debts, capital }

    var tab: TabID = .home
    var sheet: Sheet?
    var txCategory: String?
    var txMonth = Month.current
    var locked: Bool

    init() {
        locked = Store.shared.data.settings.faceID == true
        let args = UserDefaults.standard
        if let t = args.string(forKey: "tab"), let id = TabID(rawValue: t) { tab = id }
        if let s = args.string(forKey: "sheet") {
            switch s {
            case "tx": sheet = .newTx("expense")
            case "settings": sheet = .settings
            case "paste": sheet = .paste("")
            case "report": sheet = .report
            default: break
            }
        }
    }

    func scheme(_ theme: String?) -> ColorScheme? {
        switch theme {
        case "light": return .light
        case "system": return nil
        default: return .dark
        }
    }

    /// liquidfinance://add?type=income · liquidfinance://paste · liquidfinance://tab/analytics
    func open(_ url: URL) {
        guard url.scheme == "liquidfinance" else { return }
        let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        switch url.host {
        case "add": sheet = .newTx(q.first { $0.name == "type" }?.value ?? "expense")
        case "paste": sheet = .paste(q.first { $0.name == "text" }?.value ?? "")
        case "tab": if let id = TabID(rawValue: url.lastPathComponent) { sheet = nil; tab = id }
        default: break
        }
    }

    func showCategory(_ id: String, month: String) {
        txCategory = id
        txMonth = month
        tab = .tx
    }
}

enum Sheet: Identifiable {
    case newTx(String)
    case editTx(Tx)
    case account(Account?)
    case asset(Asset?)
    case debt(Debt?, String)
    case pay(Debt)
    case goal(Goal?)
    case paste(String)
    case failed
    case settings
    case report

    var id: String {
        switch self {
        case let .newTx(t): return "newTx-\(t)"
        case let .editTx(t): return "tx-\(t.id)"
        case let .account(a): return "acc-\(a?.id ?? "new")"
        case let .asset(a): return "asset-\(a?.id ?? "new")"
        case let .debt(d, dir): return "debt-\(d?.id ?? "new")-\(dir)"
        case let .pay(d): return "pay-\(d.id)"
        case let .goal(g): return "goal-\(g?.id ?? "new")"
        case .paste: return "paste"
        case .failed: return "failed"
        case .settings: return "settings"
        case .report: return "report"
        }
    }

    @MainActor @ViewBuilder
    var view: some View {
        switch self {
        case let .newTx(type): TxForm(tx: nil, type: type)
        case let .editTx(t): TxForm(tx: t, type: t.type)
        case let .account(a): AccountForm(account: a)
        case let .asset(a): AssetForm(asset: a)
        case let .debt(d, dir): DebtForm(debt: d, direction: dir)
        case let .pay(d): DebtPayForm(debt: d)
        case let .goal(g): GoalForm(goal: g)
        case let .paste(text): PasteSheet(text: text)
        case .failed: FailedInboxView()
        case .settings: SettingsView()
        case .report: ReportView()
        }
    }
}

// MARK: - Корень

struct RootView: View {
    @Environment(Store.self) private var store
    @Environment(AppState.self) private var app

    var body: some View {
        @Bindable var app = app
        Group {
            if store.data.settings.onboarded != true {
                OnboardingView()
            } else {
                tabs
            }
        }
        .sheet(item: $app.sheet) { s in
            NavigationStack { s.view }
                .environment(store)
                .environment(app)
                .presentationDragIndicator(.visible)
        }
        .overlay {
            if app.locked { LockView().transition(.opacity) }
        }
        .animation(.smooth, value: app.locked)
    }

    private var tabs: some View {
        @Bindable var app = app
        return TabView(selection: $app.tab) {
            Tab("Главная", systemImage: "sparkles", value: AppState.TabID.home) { HomeView() }
            Tab("Операции", systemImage: "list.bullet.rectangle.portrait", value: AppState.TabID.tx) { TransactionsView() }
            Tab("Аналитика", systemImage: "chart.pie.fill", value: AppState.TabID.analytics) { AnalyticsView() }
            Tab("Долги", systemImage: "person.2.fill", value: AppState.TabID.debts) { DebtsView() }
            Tab("Капитал", systemImage: "building.columns.fill", value: AppState.TabID.capital) { CapitalView() }
        }
        .lfTabChrome { app.sheet = .newTx("expense") } paste: { app.sheet = .paste("") }
    }
}

extension View {
    /// iOS 26: стеклянная панель «+ операция» над таб-баром и сворачивание таб-бара при прокрутке.
    /// iOS 18: плавающая стеклянная кнопка.
    @ViewBuilder
    func lfTabChrome(add: @escaping () -> Void, paste: @escaping () -> Void) -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self
                .tabBarMinimizeBehavior(.onScrollDown)
                .tabViewBottomAccessory { QuickBar(add: add, paste: paste) }
        } else {
            self.overlay(alignment: .bottomTrailing) { FloatingAdd(add: add, paste: paste) }
        }
        #else
        self.overlay(alignment: .bottomTrailing) { FloatingAdd(add: add, paste: paste) }
        #endif
    }
}

struct QuickBar: View {
    let add: () -> Void
    let paste: () -> Void
    @Environment(Store.self) private var store
    var body: some View {
        HStack(spacing: 10) {
            Button(action: add) {
                Label("Операция", systemImage: "plus.circle.fill").font(.subheadline.weight(.semibold))
            }
            Spacer()
            Text("Сегодня \(Money.short(store.ledger.todayExpense()))").font(.caption.weight(.medium)).foregroundStyle(.secondary).monospacedDigit()
            Spacer()
            Button(action: paste) { Image(systemName: "doc.on.clipboard") }
        }
        .padding(.horizontal, 16)
    }
}

struct FloatingAdd: View {
    let add: () -> Void
    let paste: () -> Void
    var body: some View {
        Button(action: add) {
            Image(systemName: "plus").font(.title2.weight(.bold)).foregroundStyle(.white)
                .frame(width: 60, height: 60)
                .background(Circle().fill(LinearGradient(colors: [.lfAccent, Color(red: 0.6, green: 0.4, blue: 1)], startPoint: .topLeading, endPoint: .bottomTrailing)))
                .overlay(Circle().strokeBorder(.white.opacity(0.35), lineWidth: 1))
                .shadow(color: .lfAccent.opacity(0.55), radius: 16, y: 8)
        }
        .contextMenu {
            Button("Вставить SMS / текст", systemImage: "doc.on.clipboard", action: paste)
        }
        .padding(.trailing, 20)
        .padding(.bottom, 64)
    }
}

// MARK: - Face ID

struct LockView: View {
    @Environment(AppState.self) private var app
    @State private var error: String?

    var body: some View {
        ZStack {
            LiquidBackground()
            VStack(spacing: 18) {
                Image(systemName: "faceid").font(.system(size: 64, weight: .light)).foregroundStyle(.primary)
                Text("Финансы заблокированы").font(.title3.weight(.semibold))
                if let error { Text(error).font(.footnote).foregroundStyle(.secondary) }
                Button("Разблокировать", action: unlock).glassButtonStyle(prominent: true).controlSize(.large)
            }
            .padding(32)
            .glassCard(34)
        }
        .task { unlock() }
    }

    func unlock() {
        let ctx = LAContext()
        var err: NSError?
        guard ctx.canEvaluatePolicy(.deviceOwnerAuthentication, error: &err) else { app.locked = false; return }
        ctx.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Доступ к финансам") { ok, e in
            Task { @MainActor in
                if ok { app.locked = false } else { error = e?.localizedDescription }
            }
        }
    }
}
