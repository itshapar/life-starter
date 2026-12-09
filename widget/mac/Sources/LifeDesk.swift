// LIFE Desk: маленький застосунок у рядку меню, який годує віджет бічної панелі.
// Раз на 3 хв бере JSON з твого джерела (адреса й ключ у «Налаштуваннях», ключ лише в Keychain) і кладе його
// в desk.json спільного контейнера App Group; віджет у пісочниці читає лише цей файл. Без адреси віджет показує
// «Немає даних», а кнопка «Демо» в самому віджеті вмикає вигадані дані.
import AppKit
import Security
import SwiftUI
import WidgetKit

@main
struct LifeDeskApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var feed = Feed.shared

    var body: some Scene {
        MenuBarExtra("LIFE Desk", systemImage: "square.grid.2x2") {
            MenuContent(feed: feed)
        }
        Window("LIFE Desk", id: "settings") {
            SettingsView(feed: feed)
        }
        .windowResizability(.contentSize)
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    func applicationDidFinishLaunching(_ n: Notification) {
        Fixel.register()
        Feed.shared.start()
    }
    // посилання lifedesk://screen/<екран> і lifedesk://demo (запасний шлях кнопок віджета)
    func application(_ app: NSApplication, open urls: [URL]) {
        for u in urls where DeskLink.handle(u) { WidgetCenter.shared.reloadTimelines(ofKind: Shared.kind) }
    }
}

struct MenuContent: View {
    @ObservedObject var feed: Feed
    @Environment(\.openWindow) private var openWindow
    var body: some View {
        Text(feed.status)
        Divider()
        Button("Оновити зараз") { feed.fetch() }.keyboardShortcut("r")
        Button("Налаштування…") { NSApp.activate(ignoringOtherApps: true); openWindow(id: "settings") }.keyboardShortcut(",")
        Divider()
        Button("Вийти") { NSApp.terminate(nil) }.keyboardShortcut("q")
    }
}

struct SettingsView: View {
    @ObservedObject var feed: Feed
    @State private var url = Feed.shared.url
    @State private var key = ""
    @State private var saved = false
    var body: some View {
        Form {
            Section {
                TextField("Адреса джерела", text: $url, prompt: Text("https://<ref>.supabase.co/functions/v1/widget-feed"))
                SecureField("Ключ", text: $key, prompt: Text(Keychain.read() == nil ? "вставити ключ" : "збережено, вставити новий"))
            } footer: {
                Text("Ключ зберігається лише в Keychain цього Mac і йде заголовком x-widget-key. Адреса лише https.")
                    .font(.footnote).foregroundStyle(.secondary)
            }
            HStack {
                Button("Зберегти і перевірити") {
                    feed.url = url.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !key.isEmpty { Keychain.write(key.trimmingCharacters(in: .whitespacesAndNewlines)); key = "" }
                    saved = true
                    feed.fetch()
                }
                .keyboardShortcut(.defaultAction)
                Button("Забути ключ") { Keychain.delete(); feed.fetch() }
                Spacer()
            }
            Text(feed.status).font(.callout).foregroundStyle(feed.ok ? .green : .secondary)
        }
        .formStyle(.grouped)
        .frame(width: 460)
        .padding(.vertical, 8)
    }
}

final class Feed: ObservableObject {
    static let shared = Feed()
    @Published var status = "Джерело не задано: у віджеті кнопка «Демо»"
    @Published var ok = false
    var url: String {
        get { UserDefaults.standard.string(forKey: "feed.url") ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: "feed.url") }
    }
    private var timer: Timer?
    private var lastSig = "", reloadAt = Date.distantPast

    func start() {
        fetch()
        timer = Timer.scheduledTimer(withTimeInterval: 180, repeats: true) { [weak self] _ in self?.fetch() }
    }

    func fetch() {
        guard let u = URL(string: url), u.scheme == "https", u.host != nil else {
            set(false, url.isEmpty ? "Джерело не задано: у віджеті кнопка «Демо»" : "Адреса має починатись з https://"); return
        }
        guard let key = Keychain.read() else { set(false, "Немає ключа: «Налаштування…»"); return }
        var req = URLRequest(url: u)
        req.timeoutInterval = 25
        req.setValue(key, forHTTPHeaderField: "x-widget-key")
        URLSession.shared.dataTask(with: req) { [weak self] data, resp, err in
            guard let self else { return }
            let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
            guard err == nil, code == 200, let data,
                  let j = try? JSONSerialization.jsonObject(with: data) as? [String: Any], (j["ok"] as? Bool) == true else {
                let why = err != nil ? "немає мережі" : code == 401 ? "ключ не той" : code == 429 ? "забагато спроб, зачекай 10 хв" : "відповідь \(code)"
                self.set(false, "Не вдалось оновити: \(why)"); return
            }
            self.write(j.filter { DeskSnap.keys.contains($0.key) })
            let f = DateFormatter(); f.dateFormat = "HH:mm"
            self.set(true, "Оновлено о \(f.string(from: Date()))")
        }.resume()
    }

    private func set(_ ok: Bool, _ s: String) { DispatchQueue.main.async { self.ok = ok; self.status = s } }

    // desk.json без ключів і токенів; перемальовуємо віджет лише коли зміст змінився (і щонайменше раз на 20 хв),
    // щоб не з'їдати денний бюджет WidgetKit
    private func write(_ d: [String: Any]) {
        guard let f = Shared.file else { set(false, "Немає спільного контейнера: перевір підпис і App Group (README)"); return }
        let o: [String: Any] = ["d": d, "at": Date().timeIntervalSince1970.rounded()]
        guard let raw = try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys]) else { return }
        try? FileManager.default.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? raw.write(to: f, options: .atomic)
        var c = d; c["at"] = nil
        let sig = (try? JSONSerialization.data(withJSONObject: c, options: [.sortedKeys])).map { String(decoding: $0, as: UTF8.self) } ?? ""
        guard sig != lastSig || Date().timeIntervalSince(reloadAt) > 1200 else { return }
        lastSig = sig; reloadAt = Date()
        DispatchQueue.main.async { WidgetCenter.shared.reloadTimelines(ofKind: Shared.kind) }
    }
}

// Ключ джерела лише в Keychain (загальний пароль), ніколи у файлах і UserDefaults
enum Keychain {
    private static let q: [String: Any] = [kSecClass as String: kSecClassGenericPassword,
                                           kSecAttrService as String: "life-desk-widget", kSecAttrAccount as String: "feed"]
    static func read() -> String? {
        var r: CFTypeRef?
        var a = q; a[kSecReturnData as String] = true; a[kSecMatchLimit as String] = kSecMatchLimitOne
        guard SecItemCopyMatching(a as CFDictionary, &r) == errSecSuccess, let d = r as? Data else { return nil }
        let s = String(decoding: d, as: UTF8.self)
        return s.isEmpty ? nil : s
    }
    static func write(_ v: String) {
        delete()
        var a = q; a[kSecValueData as String] = Data(v.utf8)
        a[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        SecItemAdd(a as CFDictionary, nil)
    }
    static func delete() { SecItemDelete(q as CFDictionary) }
}
