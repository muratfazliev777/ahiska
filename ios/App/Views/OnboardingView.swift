import SwiftUI

struct OnboardingView: View {
    @Environment(Store.self) private var store
    @State private var page = 0
    @State private var currency = "RUB"
    @State private var name = ""
    @State private var appear = false

    var body: some View {
        ZStack {
            LiquidBackground()
            VStack(spacing: 0) {
                TabView(selection: $page) {
                    welcome.tag(0)
                    features.tag(1)
                    setup.tag(2)
                }
                .tabViewStyle(.page(indexDisplayMode: .always))
                .animation(.smooth, value: page)
            }
        }
        .onAppear { withAnimation(.spring(duration: 1.2)) { appear = true } }
    }

    private var welcome: some View {
        VStack(spacing: 22) {
            Spacer()
            ZStack {
                Circle().fill(LinearGradient(colors: [.lfAccent, .lfTeal], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .frame(width: 150, height: 150).blur(radius: 40).opacity(0.8)
                Text("₽").font(.system(size: 76, weight: .bold, design: .rounded)).foregroundStyle(.white)
                    .frame(width: 130, height: 130)
                    .glassCard(40, tint: .lfAccent)
            }
            .scaleEffect(appear ? 1 : 0.6).opacity(appear ? 1 : 0)
            Text("Финансы").font(.system(size: 40, weight: .bold, design: .rounded))
            Text("Расходы, доходы, долги и капитал — в одном месте. Операции записываются сами из SMS и Apple Pay.")
                .font(.body).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.horizontal, 32)
            Spacer()
            Button { page = 1 } label: { Text("Начать").frame(maxWidth: .infinity) }
                .glassButtonStyle(prominent: true).controlSize(.extraLarge).padding(.horizontal, 32).padding(.bottom, 60)
        }
    }

    private var features: some View {
        VStack(spacing: 14) {
            Spacer()
            feature("⚡️", "Автоимпорт", "Оплаты Apple Pay и SMS банков распознаются и раскладываются по категориям")
            feature("📊", "Аналитика", "Куда уходят деньги, прогноз до конца месяца, подписки, правило 50/30/20")
            feature("🤝", "Долги", "Кто должен вам и кому должны вы — с напоминаниями о сроках")
            feature("🏦", "Капитал", "Счета, вклады, инвестиции, недвижимость и кредиты — рост чистого капитала")
            feature("🔒", "Приватно", "Данные только на вашем iPhone. Face ID, без рекламы и подписок")
            Spacer()
            Button { page = 2 } label: { Text("Дальше").frame(maxWidth: .infinity) }
                .glassButtonStyle(prominent: true).controlSize(.extraLarge).padding(.bottom, 60)
        }
        .padding(.horizontal, 24)
    }

    private func feature(_ icon: String, _ title: String, _ text: String) -> some View {
        HStack(spacing: 14) {
            Text(icon).font(.title2).frame(width: 48, height: 48).background(Circle().fill(.primary.opacity(0.08)))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline)
                Text(text).font(.footnote).foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
        }
        .card(24, padding: 14)
    }

    private var setup: some View {
        VStack(spacing: 18) {
            Spacer()
            Text("Пара вопросов").font(.title.weight(.bold))
            VStack(spacing: 0) {
                TextField("Как к вам обращаться?", text: $name).padding(16)
                Divider()
                Picker("Валюта", selection: $currency) {
                    ForEach(Money.currencies, id: \.self) { c in Text("\(c) \(Money.symbols[c] ?? "")").tag(c) }
                }
                .padding(.horizontal, 10).padding(.vertical, 6)
            }
            .glassCard(24)
            Spacer()
            Button { start(demo: false) } label: { Text("Начать с нуля").frame(maxWidth: .infinity) }
                .glassButtonStyle(prominent: true).controlSize(.extraLarge)
            Button { start(demo: true) } label: { Text("Посмотреть на демо-данных").frame(maxWidth: .infinity) }
                .glassButtonStyle().controlSize(.extraLarge).padding(.bottom, 60)
        }
        .padding(.horizontal, 24)
    }

    private func start(demo: Bool) {
        var d = demo ? Defaults.demo(currency: currency) : Defaults.data(currency: currency)
        d.settings.onboarded = true
        d.settings.name = name.trimmingCharacters(in: .whitespaces)
        d.settings.updatedAt = ISO.now
        store.replaceAll(d)
        Task { _ = await Notifier.requestAuth() }
    }
}
