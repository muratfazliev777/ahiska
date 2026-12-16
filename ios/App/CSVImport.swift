import Foundation

/// Импорт банковских выписок CSV с автоопределением колонок (порт finance/js/csv.js)
enum CSVImport {
    static func decode(_ data: Data) -> String {
        if let s = String(data: data, encoding: .utf8) { return s }
        return String(data: data, encoding: .windowsCP1251) ?? String(decoding: data, as: UTF8.self)
    }

    static func parse(_ input: String) throws -> [[String]] {
        let text = input.hasPrefix("\u{FEFF}") ? String(input.dropFirst()) : input
        let first = text.split(whereSeparator: \.isNewline).first.map(String.init) ?? ""
        let delim: Character = ([";", ",", "\t"] as [Character]).max { a, b in first.filter { $0 == a }.count < first.filter { $0 == b }.count } ?? ";"
        var rows: [[String]] = []
        var row: [String] = []
        var cell = ""
        var q = false
        var it = Array(text)
        it.append("\n")
        var i = 0
        while i < it.count {
            let ch = it[i]
            if q {
                if ch == "\"" && i + 1 < it.count && it[i + 1] == "\"" { cell.append("\""); i += 1 }
                else if ch == "\"" { q = false }
                else { cell.append(ch) }
            } else if ch == "\"" { q = true }
            else if ch == delim { row.append(cell); cell = "" }
            else if ch == "\n" || ch == "\r" || ch == "\r\n" {
                row.append(cell); cell = ""
                if row.contains(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }) { rows.append(row) }
                row = []
            } else { cell.append(ch) }
            i += 1
        }
        guard rows.count >= 2 else { throw err("В файле нет строк с данными") }
        return rows
    }

    static func err(_ m: String) -> NSError { NSError(domain: "csv", code: 1, userInfo: [NSLocalizedDescriptionKey: m]) }

    static func date(_ s: String) -> Date? {
        let t = s.trimmingCharacters(in: .whitespaces)
        let ns = t as NSString
        if let m = try? NSRegularExpression(pattern: #"^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?"#).firstMatch(in: t, range: NSRange(location: 0, length: ns.length)) {
            func g(_ i: Int) -> Int? { m.range(at: i).location == NSNotFound ? nil : Int(ns.substring(with: m.range(at: i))) }
            var y = g(3) ?? 2000
            if y < 100 { y += 2000 }
            return Calendar.current.date(from: DateComponents(year: y, month: g(2), day: g(1), hour: g(4) ?? 12, minute: g(5) ?? 0, second: g(6) ?? 0))
        }
        if let m = try? NSRegularExpression(pattern: #"^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?"#).firstMatch(in: t, range: NSRange(location: 0, length: ns.length)) {
            func g(_ i: Int) -> Int? { m.range(at: i).location == NSNotFound ? nil : Int(ns.substring(with: m.range(at: i))) }
            return Calendar.current.date(from: DateComponents(year: g(1), month: g(2), day: g(3), hour: g(4) ?? 12, minute: g(5) ?? 0, second: g(6) ?? 0))
        }
        return nil
    }

    @MainActor
    @MainActor
    static func transactions(_ rows: [[String]], accountId: String, store: Store) throws -> [Tx] {
        func find(_ h: [String], _ p: String) -> Int? { h.firstIndex { $0.range(of: p, options: [.regularExpression, .caseInsensitive]) != nil } }
        var hi = 0
        for (i, r) in rows.prefix(15).enumerated() {
            let joined = r.joined(separator: " ").lowercased()
            if joined.range(of: "дата|date", options: .regularExpression) != nil && joined.range(of: "сумм|amount|расход|приход|списан|зачисл", options: .regularExpression) != nil { hi = i; break }
        }
        let H = rows[hi].map { $0.trimmingCharacters(in: .whitespaces).lowercased() }
        let iDate = find(H, "дата операции|^дата$|date|дата")
        let iAmt = find(H, "сумма операции$|^сумма$|amount|сумма в валюте счета|сумма платежа|сумма")
        let iOut = find(H, "расход|списани|debit|withdraw")
        let iIn = find(H, "приход|зачислени|поступлени|credit|deposit")
        let iDesc = find(H, "описание|назначение|description|merchant|получатель|контрагент|место|details|комментарий")
        let iCat = find(H, "категори|category|mcc")
        let iCur = find(H, "валюта|currency")
        let iStatus = find(H, "статус|status")
        guard let iDate, iAmt != nil || iOut != nil || iIn != nil else { throw err("Не нашёл колонки «Дата» и «Сумма». Проверьте формат выписки.") }
        func cell(_ r: [String], _ i: Int?) -> String { guard let i, i < r.count else { return "" }; return r[i].trimmingCharacters(in: .whitespaces) }
        func num(_ s: String) -> Double? { Parser.parseNumber(s.replacingOccurrences(of: #"[^\d.,\s]"#, with: "", options: .regularExpression)) }
        var out: [Tx] = []
        let d = store.data
        for r in rows.dropFirst(hi + 1) {
            if cell(r, iStatus).range(of: "fail|отказ|отклон", options: [.regularExpression, .caseInsensitive]) != nil { continue }
            guard let dt = date(cell(r, iDate)) else { continue }
            var amount: Double?
            var type: String?
            let rawAmt = cell(r, iAmt)
            if !rawAmt.isEmpty {
                amount = num(rawAmt)
                if rawAmt.hasPrefix("-") || rawAmt.hasPrefix("−") { type = "expense" } else if rawAmt.hasPrefix("+") { type = "income" }
            }
            if (amount ?? 0) == 0 {
                if let o = num(cell(r, iOut)), o > 0 { amount = o; type = "expense" }
                else if let n = num(cell(r, iIn)), n > 0 { amount = n; type = "income" }
            }
            guard let a = amount, a > 0 else { continue }
            let desc = cell(r, iDesc)
            let catText = cell(r, iCat)
            let tp = type ?? ("\(desc) \(catText)".range(of: "пополн|зачисл|поступ|зарплат|возврат|кэшб|cashback", options: [.regularExpression, .caseInsensitive]) != nil ? "income" : "expense")
            out.append(Tx(id: newID(), type: tp, amount: (a * 100).rounded() / 100, currency: Parser.currencyCode(cell(r, iCur), fallback: d.settings.baseCurrency),
                          accountId: accountId, categoryId: Parser.guessCategory(type: tp, merchant: desc, raw: catText, rules: d.rules, categories: d.categories),
                          date: ISO.string(dt), merchant: String(desc.prefix(60)), note: catText.allSatisfy(\.isNumber) ? "" : catText, source: "import", updatedAt: ISO.now))
        }
        return out.filter { t in
            !d.transactions.contains { x in x.isAlive && x.type == t.type && abs(x.amount - t.amount) < 0.01 && x.date.prefix(10) == t.date.prefix(10) }
        }
    }

    @MainActor
    static func export(_ store: Store) -> String {
        let L = store.ledger
        var rows = [["Дата", "Тип", "Сумма", "Валюта", "Категория", "Счёт", "Продавец", "Заметка", "Источник"]]
        let names = ["expense": "Расход", "income": "Доход", "transfer": "Перевод", "debt": "Долг"]
        for e in L.entries {
            let t = e.tx
            let neg = t.type == "expense" || (t.type == "debt" && t.direction == "out")
            rows.append([ISO.string(e.date).prefix(16).replacingOccurrences(of: "T", with: " "), names[t.type] ?? t.type,
                         String(neg ? -t.amount : t.amount).replacingOccurrences(of: ".", with: ","), t.currency ?? store.base,
                         t.categoryId.map { L.category($0).name } ?? "", L.account(t.accountId)?.name ?? "", t.merchant ?? "", t.note ?? "", t.source ?? ""])
        }
        return "\u{FEFF}" + rows.map { $0.map { "\"\($0.replacingOccurrences(of: "\"", with: "\"\""))\"" }.joined(separator: ";") }.joined(separator: "\r\n")
    }
}
