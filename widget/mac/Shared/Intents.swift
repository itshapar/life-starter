// Екрани віджета й перемикання. Кнопки віджета це App Intents (ShowDeskScreen, ToggleDeskDemo): виконуються
// в процесі віджета, панель віджетів не закривається. Metadata.appintents для них пише tools/intents_meta.py
// без Xcode, тому параметри лише прості (рядок). Посилання lifedesk:// лишились запасним шляхом:
// їх приймає застосунок у рядку меню, але вони відкривають його і закривають панель.
import AppIntents
import Foundation

enum DeskScreenKind: String, CaseIterable {
    case home, sleep, food, power, war, scrtime

    var title: String {
        switch self {
        case .home: return "Зараз"; case .sleep: return "Сон"; case .food: return "Їжа"; case .power: return "Світло"
        case .war: return "Втрати ворога"; case .scrtime: return "Екранний час"
        }
    }
    var symbol: String {
        switch self {
        case .home: return "house"; case .sleep: return "moon.zzz"; case .food: return "fork.knife"; case .power: return "bolt"
        case .war: return "shield"; case .scrtime: return "hourglass"
        }
    }
    func step(_ d: Int) -> DeskScreenKind {
        let a = Self.allCases, i = a.firstIndex(of: self) ?? 0
        return a[(i + d + a.count) % a.count]
    }
}

// Посилання кнопок віджета. Одна копія віджета: вибір екрана під ключем sel.home, демо під demo.home.
enum DeskLink {
    static let scheme = "lifedesk"
    static let slot = "home"
    static func screen(_ k: DeskScreenKind) -> URL { URL(string: "\(scheme)://screen/\(k.rawValue)")! }
    static let demo = URL(string: "\(scheme)://demo")!

    static func select(_ k: DeskScreenKind) {
        Shared.defaults?.set(k.rawValue, forKey: "sel." + slot)
        tapped()
    }
    static func toggleDemo() {
        guard let d = Shared.defaults else { return }
        d.set(!d.bool(forKey: "demo." + slot), forKey: "demo." + slot)
        tapped()
    }
    // мітка натискання: наступна стрічка коротка (3 записи), щоб новий екран з'явився одразу
    private static func tapped() { Shared.defaults?.set(Date().timeIntervalSince1970, forKey: "tap." + slot) }

    // true, якщо посилання наше і вибір записано
    static func handle(_ url: URL) -> Bool {
        guard url.scheme == scheme else { return false }
        switch url.host {
        case "screen":
            guard let k = DeskScreenKind(rawValue: url.lastPathComponent) else { return false }
            select(k)
        case "demo":
            toggleDemo()
        default:
            return false
        }
        return true
    }
}

// Кнопка екрана у віджеті. Параметр рядок, а не AppEnum: метадані пишемо самі (tools/intents_meta.py), і рядок там найпростіший.
// Назви типів і параметрів міняти лише разом з intents_meta.py.
struct ShowDeskScreen: AppIntent {
    static var title: LocalizedStringResource = "Показати екран LIFE Desk"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Екран", default: "home")
    var screen: String

    init() {}
    init(_ k: DeskScreenKind) { self.screen = k.rawValue }

    func perform() async throws -> some IntentResult {
        DeskLink.select(DeskScreenKind(rawValue: screen) ?? .home)
        return .result()
    }
}

// кнопка «Демо» у віджеті: вигадані дані замість справжніх (вмикається й вимикається тим самим натиском)
struct ToggleDeskDemo: AppIntent {
    static var title: LocalizedStringResource = "Демо LIFE Desk"
    static var isDiscoverable: Bool = false

    init() {}

    func perform() async throws -> some IntentResult {
        DeskLink.toggleDemo()
        return .result()
    }
}
