import Foundation
import Security

/// Необязательная синхронизация с приватным репозиторием GitHub (тот же формат, что у веб-версии):
/// резервная копия вне телефона + Claude может читать finance.json для анализа.
struct SyncConfig: Codable, Equatable {
    var owner = ""
    var repo = "finance-data"
    var path = "finance.json"
    var enabled = false
    var lastSync: Date?

    static var current: SyncConfig {
        get { (UserDefaults.standard.data(forKey: "sync").flatMap { try? JSONDecoder().decode(SyncConfig.self, from: $0) }) ?? SyncConfig() }
        set { UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: "sync") }
    }
}

enum Keychain {
    static let service = "LiquidFinance"
    static func get(_ key: String) -> String? {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key, kSecReturnData as String: true]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func set(_ key: String, _ value: String?) {
        let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: key]
        SecItemDelete(q as CFDictionary)
        guard let value, !value.isEmpty else { return }
        var a = q
        a[kSecValueData as String] = Data(value.utf8)
        a[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(a as CFDictionary, nil)
    }
}

enum SyncError: LocalizedError {
    case http(Int, String)
    case notPrivate
    case notFound
    var errorDescription: String? {
        switch self {
        case let .http(c, m): return "GitHub \(c): \(m)"
        case .notPrivate: return "Репозиторий публичный! Сделайте его приватным — иначе ваши финансы увидят все."
        case .notFound: return "Репозиторий не найден или у токена нет к нему доступа"
        }
    }
}

enum Sync {
    private static var timer: Task<Void, Never>?
    /// изменения, пришедшие из самой синхронизации, не должны запускать её снова
    private static var suppress = false

    @MainActor static func schedule() {
        if suppress { suppress = false; return }
        guard SyncConfig.current.enabled else { return }
        timer?.cancel()
        timer = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            if !Task.isCancelled { await run() }
        }
    }

    static func request(_ cfg: SyncConfig, _ path: String, method: String = "GET", body: Data? = nil, accept: String = "application/vnd.github+json") async throws -> (Data, Int) {
        var r = URLRequest(url: URL(string: "https://api.github.com" + path)!)
        r.httpMethod = method
        r.setValue("Bearer \(Keychain.get("gh_token") ?? "")", forHTTPHeaderField: "Authorization")
        r.setValue(accept, forHTTPHeaderField: "Accept")
        r.setValue("2022-11-28", forHTTPHeaderField: "X-GitHub-Api-Version")
        r.cachePolicy = .reloadIgnoringLocalCacheData
        if let body {
            r.httpBody = body
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (d, resp) = try await URLSession.shared.data(for: r)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if code >= 400 && code != 404 {
            let msg = ((try? JSONSerialization.jsonObject(with: d)) as? [String: Any])?["message"] as? String ?? ""
            throw SyncError.http(code, msg)
        }
        return (d, code)
    }

    static func test(_ cfg: SyncConfig) async throws -> String {
        let (d, code) = try await request(cfg, "/repos/\(cfg.owner)/\(cfg.repo)")
        if code == 404 { throw SyncError.notFound }
        let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:]
        if j["private"] as? Bool != true { throw SyncError.notPrivate }
        return j["full_name"] as? String ?? cfg.repo
    }

    private static func contentsPath(_ cfg: SyncConfig) -> String {
        "/repos/\(cfg.owner)/\(cfg.repo)/contents/\(cfg.path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? cfg.path)"
    }

    static func pull(_ cfg: SyncConfig) async throws -> (sha: String?, data: FinanceData?) {
        let (d, code) = try await request(cfg, contentsPath(cfg))
        if code == 404 { return (nil, nil) }
        let j = (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:]
        let sha = j["sha"] as? String
        var bytes: Data?
        if let c = j["content"] as? String, !c.isEmpty {
            bytes = Data(base64Encoded: c.replacingOccurrences(of: "\n", with: ""))
        } else {
            bytes = try await request(cfg, contentsPath(cfg), accept: "application/vnd.github.raw+json").0
        }
        let fd = bytes.flatMap { try? JSONDecoder().decode(FinanceData.self, from: $0) }
        return (sha, fd)
    }

    static func push(_ cfg: SyncConfig, _ data: FinanceData, sha: String?) async throws {
        let content = try Storage.encoded(data, pretty: true).base64EncodedString()
        var body: [String: Any] = ["message": "sync iOS \(ISO.now)", "content": content]
        if let sha { body["sha"] = sha }
        _ = try await request(cfg, contentsPath(cfg), method: "PUT", body: try JSONSerialization.data(withJSONObject: body))
    }

    struct Issue { let number: Int; let title: String; let body: String; let created: Date }

    static func inbox(_ cfg: SyncConfig) async throws -> [Issue] {
        let (d, code) = try await request(cfg, "/repos/\(cfg.owner)/\(cfg.repo)/issues?state=open&per_page=100&sort=created&direction=asc")
        if code == 404 { return [] }
        let arr = (try? JSONSerialization.jsonObject(with: d)) as? [[String: Any]] ?? []
        return arr.compactMap { i in
            guard i["pull_request"] == nil, let n = i["number"] as? Int else { return nil }
            return Issue(number: n, title: i["title"] as? String ?? "", body: i["body"] as? String ?? "", created: ISO.date(i["created_at"] as? String))
        }
    }

    static func close(_ cfg: SyncConfig, _ n: Int) async {
        _ = try? await request(cfg, "/repos/\(cfg.owner)/\(cfg.repo)/issues/\(n)", method: "PATCH", body: try? JSONSerialization.data(withJSONObject: ["state": "closed"]))
    }

    @MainActor static func run(manual: Bool = false) async {
        let cfg = SyncConfig.current
        let store = Store.shared
        guard cfg.enabled, !cfg.owner.isEmpty, Keychain.get("gh_token") != nil else { return }
        if store.syncState == .busy { return }
        store.syncState = .busy
        do {
            var (sha, remote) = try await pull(cfg)
            var merged = merge(local: store.data, remote: remote)
            // «входящие» из старых команд веб-версии
            var toClose: [Int] = []
            if let issues = try? await inbox(cfg) {
                var processed = Set(merged.inbox?.processed ?? [])
                for it in issues {
                    toClose.append(it.number)
                    if processed.contains(it.number) { continue }
                    processed.insert(it.number)
                    let text = it.body.isEmpty ? it.title : it.body
                    if let t = store.txFromText(text, hint: it.title, date: it.created, in: merged), !store.isDuplicate(t, in: merged) { merged.transactions.append(t) }
                }
                var ib = merged.inbox ?? Inbox(processed: [], failed: [])
                ib.processed = Array(Array(processed).sorted().suffix(3000))
                merged.inbox = ib
            }
            do { try await push(cfg, merged, sha: sha) } catch SyncError.http(let c, _) where c == 409 || c == 422 {
                (sha, remote) = try await pull(cfg)
                merged = merge(local: merged, remote: remote)
                try await push(cfg, merged, sha: sha)
            }
            for n in toClose { await close(cfg, n) }
            suppress = true
            store.replaceAll(merge(local: store.data, remote: merged))
            var c = SyncConfig.current
            c.lastSync = Date()
            SyncConfig.current = c
            store.syncState = .ok(Date())
        } catch {
            store.syncState = .error(error.localizedDescription)
        }
    }

    // MARK: слияние по id: побеждает запись с более свежим updatedAt
    static func merge(local: FinanceData, remote: FinanceData?) -> FinanceData {
        guard let remote else { return local }
        var out = local
        out.accounts = mergeArr(local.accounts, remote.accounts)
        out.categories = mergeArr(local.categories, remote.categories)
        out.transactions = mergeArr(local.transactions, remote.transactions)
        out.debts = mergeArr(local.debts, remote.debts)
        out.assets = mergeArr(local.assets, remote.assets)
        out.goals = mergeArr(local.goals, remote.goals)
        out.rules = mergeArr(local.rules, remote.rules)
        if (remote.settings.updatedAt ?? "") > (local.settings.updatedAt ?? "") { out.settings = remote.settings }
        out.snapshots = remote.snapshots.merging(local.snapshots) { _, l in l }
        var processed = Set(remote.inbox?.processed ?? [])
        processed.formUnion(local.inbox?.processed ?? [])
        var failed: [String: FailedItem] = [:]
        for f in (remote.inbox?.failed ?? []) + (local.inbox?.failed ?? []) { failed[f.id] = f }
        out.inbox = Inbox(processed: Array(Array(processed).sorted().suffix(3000)), failed: Array(Array(failed.values).sorted { $0.date < $1.date }.suffix(100)))
        return out
    }

    static func mergeArr<T: Record>(_ local: [T], _ remote: [T]) -> [T] {
        var map: [String: T] = [:]
        var order: [String] = []
        for r in remote { if map[r.id] == nil { order.append(r.id) }; map[r.id] = r }
        for l in local {
            if let r = map[l.id] {
                if (l.updatedAt ?? "") >= (r.updatedAt ?? "") { map[l.id] = l }
            } else {
                order.append(l.id)
                map[l.id] = l
            }
        }
        return order.compactMap { map[$0] }
    }
}
