import Foundation

/// Разбор банковских SMS, push-текстов и данных Apple Pay. Порт finance/js/parser.js.
struct ParsedTx {
    var type: String
    var amount: Double
    var currency: String
    var merchant: String
    var card: String?
    var cardName: String
    var balance: Double?
    var raw: String
    var source: String
}

enum Parser {
    // MARK: regex helpers (работаем в UTF-16, как NSRegularExpression)
    private static func re(_ p: String) -> NSRegularExpression {
        try! NSRegularExpression(pattern: p, options: [.caseInsensitive])
    }
    private static func test(_ r: NSRegularExpression, _ s: String) -> Bool {
        r.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil
    }
    private static func ns(_ s: String) -> NSString { s as NSString }

    static let curSrc = #"(?:₽|руб(?:лей|ля|ль|\.)?|р\.?(?![а-яёa-z])|RUB|RUR|\$|USD|долл\.?|€|EUR|евро|₸|KZT|тг|тенге|сум|UZS|so['‘’]?m|₺|TL|TRY|сом|KGS|£|GBP|¥|CNY|юан(?:ей|я|ь)|₴|грн|UAH|BYN|₼|AZN|₾|GEL|֏|AMD)(?![a-zа-яё])"#
    static let numSrc = #"(?<![\d*,.])(?:\d{1,3}(?:[   ]\d{3})+|\d{1,3}(?:[,.]\d{3})+(?=[.,]\d{1,2}(?!\d)|[^\d.,]|$)|\d+)(?:[.,]\d{1,2})?(?!\d)"#
    static let amountRe = re("(?:(\(curSrc))\\s?(\(numSrc))|(\(numSrc))\\s?(\(curSrc)))")
    static let balanceBefore = re(#"(баланс|остаток|ост\.?|доступно|дост\.?|бал\.?|balance|avail(?:able)?|лимит|limit|bakiye|kullanılabilir)\s*[:\-]?\s*$"#)
    static let incomeRe = re("(зачисл|поступ|пополн|перевод от|от отправителя|получен|входящ|зарплат|заработн|аванс|возврат|отмена|кэшб|кешб|cashback|refund|received|incoming|deposit|credited|начисл|salary|zachislen|postuplen|popolnen|vozvrat|maaş|gelen|iade)")
    static let expenseRe = re("(покупк|оплат|списан|снят|перевод|платеж|платёж|purchase|payment|paid|debit|spent|withdraw|pokupka|oplata|spisan|snyatie|perevod|harcama|ödeme|çekim)")
    static let strongIncome = re(#"(перевод\s+от|от\s+отправителя|перевел[аи]?\s*(?:\(а\)\s*)?вам|отправил[аи]?\s*(?:\(а\)\s*)?вам|зачисл|поступ|пополн|received|incoming|credited|зарплат|заработн|zachislen|postuplen|popolnen|gelen)"#)
    static let refundRe = re("(отмена|возврат|refund|iade|vozvrat)")
    static let merchantStop = re(#"(\.?\s*(?:баланс|остаток|ост\.|доступно|дост\.|бал\.|balance|avail|лимит|limit|bakiye)(?![a-zа-яё])|\s+on card|\s+card ending|\s+по карте|\s+карта\s|\s+karta\s|\s+\d{2}[.:]\d{2}(?:[.:]\d{2,4})?|\s+if this|\s+код(?![a-zа-яё]))"#)
    static let cardRe = re(#"(?:\*|•+|карт[аыеой]*\s*\*?|счёт|счет|сч\.|card(?:\s*ending(?:\s*in)?)?\s*\*?|karta\s*\*?|mir-|visa|ecmc|mc)\s?(\d{4})(?!\d)"#)
    static let keywordAmount = re("(?:покупк\\w*|оплат\\w*|списан\\w*|зачисл\\w*|поступ\\w*|перевод\\w*|снят\\w*|purchase|payment|spent)[^\\d]{0,12}(\(numSrc))")
    static let balanceWord = re("(баланс|остаток|доступно|balance|avail|bakiye)")
    static let beforeMerchant = re(#"(?:в|at|от|from|to|получатель|отправитель)\s+([^,.;\d][^,;]{1,40})[\s,.;:]*$"#)

    static func currencyCode(_ token: String?, fallback: String? = nil) -> String? {
        guard var s = token?.lowercased().trimmingCharacters(in: .whitespaces), !s.isEmpty else { return fallback }
        s = s.replacingOccurrences(of: ".", with: "")
        switch s {
        case "₽", "руб", "рублей", "рубля", "рубль", "р", "rub", "rur": return "RUB"
        case "$", "usd", "долл", "dollar", "dollars": return "USD"
        case "€", "eur", "евро": return "EUR"
        case "₸", "kzt", "тг", "тенге": return "KZT"
        case "сум", "uzs", "som", "so'm", "so‘m", "so’m": return "UZS"
        case "₺", "tl", "try": return "TRY"
        case "сом", "kgs": return "KGS"
        case "£", "gbp": return "GBP"
        case "¥", "cny", "юаней", "юаня", "юань": return "CNY"
        case "₴", "грн", "uah": return "UAH"
        case "byn": return "BYN"
        case "₼", "azn": return "AZN"
        case "₾", "gel", "лари": return "GEL"
        case "֏", "amd", "драм": return "AMD"
        default: return fallback
        }
    }

    /// "1 234,56" | "1,234.56" | "1.500" | "250.00" -> число
    static func parseNumber(_ str: String) -> Double? {
        var s = str.components(separatedBy: CharacterSet(charactersIn: " \u{00a0}\u{202f}\t")).joined()
        while let f = s.first, "+-−".contains(f) { s.removeFirst() }
        guard !s.isEmpty else { return nil }
        let lastComma = s.lastIndex(of: ",")
        let lastDot = s.lastIndex(of: ".")
        let lastSep = [lastComma, lastDot].compactMap { $0 }.max()
        guard let sep = lastSep else { return Double(s) }
        let tail = String(s[s.index(after: sep)...])
        let head = String(s[..<sep]).replacingOccurrences(of: ",", with: "").replacingOccurrences(of: ".", with: "")
        if tail.count == 3, !head.isEmpty, head.allSatisfy(\.isNumber) {
            return Double(head + tail)
        }
        return Double(head + "." + tail)
    }

    struct Found { var value: Double; var currency: String?; var start: Int; var end: Int }

    static func findAmounts(_ text: String) -> [Found] {
        let n = ns(text)
        var out: [Found] = []
        for m in amountRe.matches(in: text, range: NSRange(location: 0, length: n.length)) {
            func g(_ i: Int) -> String? { m.range(at: i).location == NSNotFound ? nil : n.substring(with: m.range(at: i)) }
            let num = g(2) ?? g(3)
            let cur = g(1) ?? g(4)
            guard let num, let v = parseNumber(num), v.isFinite else { continue }
            out.append(Found(value: v, currency: currencyCode(cur), start: m.range.location, end: m.range.location + m.range.length))
        }
        return out
    }

    static func findCard(_ text: String) -> String? {
        let n = ns(text)
        guard let m = cardRe.firstMatch(in: text, range: NSRange(location: 0, length: n.length)) else { return nil }
        return n.substring(with: m.range(at: 1))
    }

    static func cleanMerchant(_ s: String) -> String {
        var t = s.replacingOccurrences(of: #"^[\s.,;:\-–—|)]+"#, with: "", options: .regularExpression)
        t = t.replacingOccurrences(of: #"^(?:в|во|на|at|in|у|от|для|to|from|магазин|merchant)\s+"#, with: "", options: [.regularExpression, .caseInsensitive])
        let n = ns(t)
        if let m = merchantStop.firstMatch(in: t, range: NSRange(location: 0, length: n.length)) {
            t = n.substring(to: m.range.location)
        }
        if let r = t.range(of: #"[.;\n]\s"#, options: .regularExpression) { t = String(t[..<r.lowerBound]) }
        t = t.replacingOccurrences(of: #"\s+\d+$"#, with: "", options: .regularExpression)
        t = t.replacingOccurrences(of: #"[\s.,;:\-–—|(]+$"#, with: "", options: .regularExpression)
        t = t.replacingOccurrences(of: #"\s{2,}"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        if t.count > 48 { t = String(t.prefix(48)).trimmingCharacters(in: .whitespaces) }
        if t.range(of: "[a-zа-яё]", options: [.regularExpression, .caseInsensitive]) == nil { return "" }
        return t
    }

    static func parse(_ text: String, base: String = "RUB", hint: String = "") -> ParsedTx? {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty else { return nil }
        let h = hint.lowercased().trimmingCharacters(in: .whitespaces)

        // Формат команд iPhone: wallet|сумма|продавец|карта  /  quick|сумма|описание|доход
        let pipe = raw.components(separatedBy: "|").map { $0.trimmingCharacters(in: .whitespaces) }
        let head = pipe[0].lowercased()
        if pipe.count >= 2, ["wallet", "quick", "income", "expense"].contains(head) {
            let amt = findAmounts(pipe[1]).first
            let digits = pipe[1].replacingOccurrences(of: #"[^\d.,\s]"#, with: "", options: .regularExpression)
            guard let value = amt?.value ?? parseNumber(digits), value > 0 else { return nil }
            var type = head == "income" ? "income" : "expense"
            let extra = pipe.count > 3 ? pipe[3].lowercased() : ""
            if head == "quick", extra.contains("доход") || extra.contains("income") || extra.contains("+") { type = "income" }
            if head == "wallet", pipe[1].hasPrefix("-") { type = "income" }
            let curToken = pipe[1].replacingOccurrences(of: #"[\d.,\s\-+]"#, with: "", options: .regularExpression)
            return ParsedTx(
                type: type,
                amount: (value * 100).rounded() / 100,
                currency: amt?.currency ?? currencyCode(curToken, fallback: base) ?? base,
                merchant: String((pipe.count > 2 ? pipe[2] : "").prefix(48)),
                card: head == "wallet" && pipe.count > 3 ? findCard(pipe[3]) : nil,
                cardName: head == "wallet" && pipe.count > 3 ? pipe[3] : "",
                balance: nil, raw: raw, source: head == "wallet" ? "wallet" : "quick")
        }

        let n = ns(raw)
        var main: Found?
        var balance: Double?
        for a in findAmounts(raw) {
            let from = max(0, a.start - 24)
            let before = n.substring(with: NSRange(location: from, length: a.start - from))
            if test(balanceBefore, before) {
                if balance == nil { balance = a.value }
                continue
            }
            if main == nil { main = a }
        }
        if main == nil, let m = keywordAmount.firstMatch(in: raw, range: NSRange(location: 0, length: n.length)) {
            let r = m.range(at: 1)
            if let v = parseNumber(n.substring(with: r)) { main = Found(value: v, currency: base, start: r.location, end: r.location + r.length) }
        }
        guard let main, main.value > 0 else { return nil }

        let balIdx = balanceWord.firstMatch(in: raw, range: NSRange(location: 0, length: n.length))?.range.location ?? NSNotFound
        let pre = balIdx != NSNotFound && balIdx > 0 ? n.substring(to: balIdx) : raw
        var type = "expense"
        if test(strongIncome, pre) { type = "income" }
        else if test(incomeRe, pre) && !test(expenseRe, pre) { type = "income" }
        if test(refundRe, pre) { type = "income" }
        let lookFrom = max(0, main.start - 2)
        if n.substring(with: NSRange(location: lookFrom, length: main.start - lookFrom)).range(of: #"\+\s?$"#, options: .regularExpression) != nil { type = "income" }

        var merchant = cleanMerchant(n.substring(from: main.end))
        if merchant.isEmpty {
            let before = n.substring(to: main.start)
            let bn = ns(before)
            if let m = beforeMerchant.firstMatch(in: before, range: NSRange(location: 0, length: bn.length)) {
                merchant = cleanMerchant(bn.substring(with: m.range(at: 1)))
            }
        }
        if !merchant.isEmpty, test(incomeRe, merchant) || test(expenseRe, merchant), !merchant.contains(" ") { merchant = "" }

        return ParsedTx(type: type, amount: (main.value * 100).rounded() / 100, currency: main.currency ?? base,
                        merchant: merchant, card: findCard(raw), cardName: "", balance: balance, raw: raw,
                        source: h == "wallet" ? "wallet" : h == "quick" ? "quick" : "sms")
    }

    // MARK: - Автокатегории
    static let builtinRules: [(String, [String])] = [
        ("groceries", ["пятерочка", "pyaterochka", "пятёрочка", "magnit", "магнит", "perekrestok", "перекресток", "перекрёсток", "lenta", "лента", "auchan", "ашан", "vkusvill", "вкусвилл", "diksi", "дикси", "metro c&c", "okey", "окей", "spar", "globus", "глобус", "samokat", "самокат", "лавка", "lavka", "svetofor", "светофор", "fix price", "fixprice", "migros", "a101", "bim ", "şok", "carrefour", "lidl", "aldi", "walmart", "magnum", "small", "galmart", "korzinka", "makro", "grocery", "supermarket", "продукт", "market", "маркет"]),
        ("cafe", ["kfc", "mcdonald", "вкусно", "vkusno", "burger", "бургер", "starbucks", "coffee", "кофе", "cofix", "cafe", "кафе", "restaurant", "ресторан", "шоколадница", "dodo", "додо", "pizza", "пицц", "sushi", "суши", "яндекс еда", "yandex eda", "eda.yandex", "delivery club", "teremok", "теремок", "шаурм", "doner", "döner", "bar ", "бар ", "canteen", "столов", "surf coffee", "drinkit"]),
        ("transport", ["yandex go", "yandex*go", "yandex.taxi", "яндекс go", "uber", "taxi", "такси", "citymobil", "ситимобил", "метро", "metro moscow", "mosmetro", "транспорт", "transport", "тройка", "troika", "автобус", "bolt", "indriver", "parking", "парковк", "whoosh", "urent", "кикшеринг", "ржд", "rzd", "aeroflot", "аэрофлот", "pobeda", "победа", "s7", "airlines", "tutu"]),
        ("car", ["азс", "azs", "lukoil", "лукойл", "газпромнефть", "gazprom", "shell", "роснефть", "rosneft", "tatneft", "татнефть", "bp ", "opet", "petrol", "fuel", "топлив", "шиномонтаж", "автомойка", "car wash", "автозапчаст", "exist.ru", "осаго", "штраф гибдд"]),
        ("subscriptions", ["netflix", "spotify", "apple.com/bill", "apple.com", "itunes", "app store", "youtube", "яндекс плюс", "yandex plus", "plus.yandex", "кинопоиск", "kinopoisk", "ivi", "okko", "start.ru", "google", "icloud", "chatgpt", "openai", "anthropic", "claude", "telegram premium", "vk музыка", "boosty", "patreon", "adobe", "microsoft", "xbox", "playstation plus", "ps plus", "подписк"]),
        ("communication", ["mts", "мтс", "beeline", "билайн", "megafon", "мегафон", "tele2", "теле2", "yota", "йота", "ростелеком", "rostelecom", "дом.ру", "интернет", "internet", "turkcell", "vodafone", "kcell", "activ", "altel", "связь"]),
        ("health", ["apteka", "аптек", "pharm", "клиник", "clinic", "медси", "medsi", "инвитро", "invitro", "гемотест", "стоматол", "dental", "doctor", "врач", "hospital", "здоров", "eczane"]),
        ("shopping", ["wildberries", "wb ", "ozon", "озон", "aliexpress", "amazon", "trendyol", "hepsiburada", "lamoda", "ламода", "яндекс маркет", "market.yandex", "мегамаркет", "avito", "авито", "dns", "днс", "мвидео", "mvideo", "эльдорадо", "eldorado", "ikea", "leroy", "леруа", "kaspi магазин", "store", "shop"]),
        ("clothes", ["zara", "h&m", "uniqlo", "gloria jeans", "глория", "befree", "love republic", "ostin", "остин", "sportmaster", "спортмастер", "adidas", "nike", "puma", "lc waikiki", "koton", "defacto", "обув", "одежд", "mango"]),
        ("home", ["жкх", "жилищ", "квартплат", "коммунал", "мосэнерго", "электроэнерг", "газ ", "водоканал", "аренда", "rent", "управляющая", "ук ", "tsj", "тсж", "hoz", "хозтовар", "уборк"]),
        ("entertainment", ["cinema", "кино", "синема", "steam", "playstation", "nintendo", "театр", "theatre", "концерт", "concert", "kassir", "яндекс афиша", "afisha", "боулинг", "bowling", "квест", "музей", "museum", "парк", "park"]),
        ("beauty", ["салон", "salon", "барбер", "barber", "парикмах", "маникюр", "nail", "золотое яблоко", "goldapple", "летуаль", "l'etoile", "рив гош", "beauty", "spa", "косметик"]),
        ("education", ["курс", "course", "skillbox", "geekbrains", "нетология", "netology", "udemy", "coursera", "школ", "school", "универ", "university", "книг", "book", "литрес", "litres", "обучени", "stepik", "яндекс практикум", "practicum"]),
        ("sport", ["фитнес", "fitness", "gym", "спортзал", "world class", "x-fit", "бассейн", "pool", "спорт"]),
        ("transfers", ["перевод", "transfer", "сбп", "sbp", "card2card", "p2p"]),
        ("salary", ["зарплат", "заработн", "salary", "аванс", "maaş", "payroll"]),
        ("cashback", ["кэшбэк", "кешбэк", "cashback", "бонус", "проценты", "interest", "капитализац"]),
    ]

    static func guessCategory(type: String, merchant: String?, raw: String? = nil, rules: [Rule], categories: [Category]) -> String? {
        let hay = "\(merchant ?? "") \(raw ?? "")".lowercased()
        let m = (merchant ?? "").lowercased()
        func ok(_ id: String) -> Bool { categories.contains { $0.id == id && $0.kind == type && $0.isAlive } }
        for r in rules where r.isAlive && !r.pattern.isEmpty && !m.isEmpty {
            if m.contains(r.pattern.lowercased()) && ok(r.categoryId) { return r.categoryId }
        }
        for (cat, words) in builtinRules where ok(cat) {
            if words.contains(where: { hay.contains($0) }) { return cat }
        }
        if type == "income" { return ok("income_other") ? "income_other" : nil }
        return ok("other") ? "other" : nil
    }

    /// "YANDEX*GO 1234" -> "yandex*go"
    static func merchantKey(_ merchant: String?) -> String {
        var s = (merchant ?? "").lowercased()
        s = s.replacingOccurrences(of: #"\d{3,}"#, with: "", options: .regularExpression)
        s = s.replacingOccurrences(of: #"[^a-zа-яё0-9*&' ]"#, with: " ", options: .regularExpression)
        let parts = s.split(separator: " ").prefix(2)
        return parts.joined(separator: " ")
    }
}
