import XCTest
@testable import LiquidFinance

final class ParserTests: XCTestCase {
    struct Exp {
        var type: String
        var amount: Double
        var currency: String? = nil
        var merchant: String? = nil
        var card: String? = nil
        var balance: Double? = nil
        var source: String? = nil
        var cat: String? = nil
    }

    let cats: [LiquidFinance.Category] =
        ["groceries", "cafe", "transport", "car", "subscriptions", "communication", "health", "shopping", "clothes", "home", "entertainment", "beauty", "education", "sport", "transfers", "other"]
        .map { LiquidFinance.Category(id: $0, name: $0, icon: "", color: "#fff", kind: "expense") }
        + ["salary", "cashback", "income_other", "transfers_in"].map { LiquidFinance.Category(id: $0, name: $0, icon: "", color: "#fff", kind: "income") }

    let cases: [(String, Exp)] = [
        ("MIR-1234 15:32 Покупка 450р PYATEROCHKA 1234 Баланс: 12 340.50р", Exp(type: "expense", amount: 450, currency: "RUB", merchant: "PYATEROCHKA", card: "1234", balance: 12340.5, cat: "groceries")),
        ("Покупка, карта *5678. 1 250 RUB. YANDEX*GO. Доступно 10 000 RUB", Exp(type: "expense", amount: 1250, merchant: "YANDEX*GO", card: "5678", balance: 10000, cat: "transport")),
        ("СЧЁТ4321 10:12 зачисление зарплаты 85 000р Баланс: 97 340р", Exp(type: "income", amount: 85000, balance: 97340, cat: "salary")),
        ("You spent $12.50 at Starbucks on card ending 1234", Exp(type: "expense", amount: 12.5, currency: "USD", merchant: "Starbucks", cat: "cafe")),
        ("Покупка 2 500,00 ₸ Magnum Cash&Carry. Доступно: 100 000 ₸", Exp(type: "expense", amount: 2500, currency: "KZT", merchant: "Magnum Cash&Carry", cat: "groceries")),
        ("Перевод от Иван И. +5 000 ₽. Баланс 15 000 ₽", Exp(type: "income", amount: 5000)),
        ("Перевод 3000р Иван И. Баланс: 9000р", Exp(type: "expense", amount: 3000)),
        ("Иван И. перевел(а) вам 1 500р", Exp(type: "income", amount: 1500)),
        ("Оплата 799 ₽ NETFLIX.COM карта *1111", Exp(type: "expense", amount: 799, merchant: "NETFLIX.COM", cat: "subscriptions")),
        ("Возврат покупки 1 200 ₽ OZON", Exp(type: "income", amount: 1200)),
        ("Kartınızdan 150,00 TL harcama yapılmıştır. MIGROS", Exp(type: "expense", amount: 150, currency: "TRY")),
        ("wallet|₽1 234,00|Pyaterochka|Tinkoff Black *4455", Exp(type: "expense", amount: 1234, currency: "RUB", merchant: "Pyaterochka", card: "4455", source: "wallet", cat: "groceries")),
        ("wallet|$5.99|Apple.com/bill|Visa", Exp(type: "expense", amount: 5.99, currency: "USD", cat: "subscriptions")),
        ("quick|350|кофе", Exp(type: "expense", amount: 350, merchant: "кофе", source: "quick", cat: "cafe")),
        ("quick|50000|зарплата|доход", Exp(type: "income", amount: 50000, cat: "salary")),
        ("Покупка 450.00 PYATEROCHKA", Exp(type: "expense", amount: 450, merchant: "PYATEROCHKA")),
        ("Списание 1 990,90 RUB WILDBERRIES 14.12.26", Exp(type: "expense", amount: 1990.9, merchant: "WILDBERRIES", cat: "shopping")),
        ("Кэшбэк 312,40 ₽ за ноябрь зачислен", Exp(type: "income", amount: 312.4, cat: "cashback")),
    ]

    func testNotifications() {
        var failures: [String] = []
        for (text, e) in cases {
            guard let r = Parser.parse(text, base: "RUB") else { failures.append("nil: \(text)"); continue }
            var bad: [String] = []
            if r.type != e.type { bad.append("type \(r.type)") }
            if abs(r.amount - e.amount) > 0.001 { bad.append("amount \(r.amount)") }
            if let c = e.currency, r.currency != c { bad.append("currency \(r.currency)") }
            if let m = e.merchant, r.merchant != m { bad.append("merchant '\(r.merchant)'") }
            if let c = e.card, r.card != c { bad.append("card \(r.card ?? "nil")") }
            if let b = e.balance, abs((r.balance ?? -1) - b) > 0.001 { bad.append("balance \(r.balance.map { "\($0)" } ?? "nil")") }
            if let s = e.source, r.source != s { bad.append("source \(r.source)") }
            if let c = e.cat {
                let g = Parser.guessCategory(type: r.type, merchant: r.merchant, raw: r.raw, rules: [], categories: cats)
                if g != c { bad.append("cat \(g ?? "nil")") }
            }
            if !bad.isEmpty { failures.append("\(text) → \(bad.joined(separator: ", "))") }
        }
        XCTAssertTrue(failures.isEmpty, failures.joined(separator: " | "))
    }

    func testNumbers() {
        XCTAssertEqual(Parser.parseNumber("1,234.56"), 1234.56)
        XCTAssertEqual(Parser.parseNumber("1.500"), 1500)
        XCTAssertEqual(Parser.parseNumber("12,5"), 12.5)
        XCTAssertNil(Parser.parse("Код подтверждения 1234"))
    }

    func testLedger() {
        var d = Defaults.data()
        d.transactions = [
            Tx(id: "1", type: "income", amount: 1000, accountId: "acc_card", categoryId: "salary", date: ISO.now),
            Tx(id: "2", type: "expense", amount: 300, accountId: "acc_card", categoryId: "groceries", date: ISO.now),
            Tx(id: "3", type: "transfer", amount: 200, accountId: "acc_card", toAccountId: "acc_cash", date: ISO.now),
        ]
        let L = Ledger(d)
        XCTAssertEqual(L.balance("acc_card"), 500)
        XCTAssertEqual(L.balance("acc_cash"), 200)
        XCTAssertEqual(L.totals.netWorth, 700)
        XCTAssertEqual(L.monthStats(Month.current).expense, 300)
    }

    func testMerge() throws {
        var a = Defaults.data()
        var b = a
        a.transactions = [Tx(id: "x", type: "expense", amount: 1, date: ISO.now, updatedAt: "2026-01-01T00:00:00.000Z")]
        b.transactions = [Tx(id: "x", type: "expense", amount: 2, date: ISO.now, updatedAt: "2026-02-01T00:00:00.000Z"),
                          Tx(id: "y", type: "income", amount: 5, date: ISO.now, updatedAt: "2026-02-01T00:00:00.000Z")]
        let m = Sync.merge(local: a, remote: b)
        XCTAssertEqual(m.transactions.count, 2)
        XCTAssertEqual(m.transactions.first { $0.id == "x" }?.amount, 2)
        // формат совместим с веб-версией
        let json = try Storage.encoded(m)
        let back = try JSONDecoder().decode(FinanceData.self, from: json)
        XCTAssertEqual(back.transactions.count, 2)
    }
}
