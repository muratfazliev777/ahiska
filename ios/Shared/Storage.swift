import Foundation

/// Где лежит finance.json.
///
/// Приложение ставится без App Store: 3uTools / AltStore / Sideloadly переподписывают его
/// вашим Apple ID и при этом меняют идентификатор общей папки (App Group). Поэтому:
///  1) настоящий идентификатор группы читаем из встроенного профиля embedded.mobileprovision;
///  2) данные пишем и в общую папку (её видит виджет), и в «Документы» приложения —
///     если при следующей переподписке группа сменится или пропадёт, данные не потеряются.
enum Storage {
    static let fileName = "finance.json"

    static let groupID: String? = {
        if let g = provisionedGroup() { return g }
        return Bundle.main.object(forInfoDictionaryKey: "LFAppGroup") as? String
    }()

    static let groupDir: URL? = {
        guard let g = groupID, let url = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: g) else { return nil }
        let probe = url.appendingPathComponent(".probe")
        do {
            try Data("ok".utf8).write(to: probe, options: .atomic)
            try? FileManager.default.removeItem(at: probe)
            return url
        } catch {
            return nil
        }
    }()

    static var docsDir: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }

    static var hasSharedContainer: Bool { groupDir != nil }

    private static func candidates() -> [URL] {
        var out: [URL] = []
        if let g = groupDir { out.append(g.appendingPathComponent(fileName)) }
        out.append(docsDir.appendingPathComponent(fileName))
        return out
    }

    /// Загружаем самый свежий из доступных файлов
    static func load() -> FinanceData? {
        let fm = FileManager.default
        let files = candidates().filter { fm.fileExists(atPath: $0.path) }
        let sorted = files.sorted { a, b in
            let da = (try? fm.attributesOfItem(atPath: a.path)[.modificationDate] as? Date) ?? .distantPast
            let db = (try? fm.attributesOfItem(atPath: b.path)[.modificationDate] as? Date) ?? .distantPast
            return da > db
        }
        for url in sorted {
            if let d = try? Data(contentsOf: url), let v = try? JSONDecoder().decode(FinanceData.self, from: d) { return v }
        }
        return nil
    }

    static func save(_ data: FinanceData) {
        guard let bytes = try? encoded(data) else { return }
        for url in candidates() {
            try? bytes.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
    }

    static func encoded(_ data: FinanceData, pretty: Bool = false) throws -> Data {
        let e = JSONEncoder()
        e.outputFormatting = pretty ? [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes] : [.withoutEscapingSlashes]
        return try e.encode(data)
    }

    /// Достаём entitlements из embedded.mobileprovision (это CMS-контейнер с plist внутри)
    private static func provisionedGroup() -> String? {
        guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
              let raw = try? Data(contentsOf: url),
              let start = raw.range(of: Data("<?xml".utf8)),
              let end = raw.range(of: Data("</plist>".utf8), in: start.lowerBound..<raw.endIndex) else { return nil }
        let plistData = raw.subdata(in: start.lowerBound..<end.upperBound)
        guard let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil) as? [String: Any],
              let ent = plist["Entitlements"] as? [String: Any],
              let groups = ent["com.apple.security.application-groups"] as? [String] else { return nil }
        return groups.first
    }
}
