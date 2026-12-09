// Спільне для застосунку в рядку меню (LifeDesk) і віджета бічної панелі (LifeDeskWidget): тон, нестрогий JSON, формати,
// знімок даних у спільному контейнері App Group. Ключів і секретів тут немає: ключ тримає лише застосунок у Keychain.
import Foundation
import SwiftUI

let tone = Tone(h: 22, drift: -6)  // мідь, тепло настільної лампи

// Спільний контейнер App Group: «<Team ID>.<bundle id>», його пише build.sh у Config.swift (профіль не потрібен).
// Застосунок пише, віджет читає.
enum Shared {
    static let group = Build.group
    static let kind = "LifeDeskWidget"
    static var dir: URL? { FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group) }
    static var file: URL? { dir?.appendingPathComponent("desk.json") }
    static var defaults: UserDefaults? { UserDefaults(suiteName: group) }
}

// Нестрогий JSON: j["food"]["kcal"].int
struct J {
    let v: Any?
    init(_ v: Any?) { self.v = v is NSNull ? nil : v }
    subscript(_ k: String) -> J { J((v as? [String: Any])?[k]) }
    subscript(_ i: Int) -> J { guard let a = v as? [Any], i >= 0, i < a.count else { return J(nil) }; return J(a[i]) }
    var isNil: Bool { v == nil }
    var int: Int? { (v as? NSNumber).map { Int($0.doubleValue.rounded()) } }
    var dbl: Double? { (v as? NSNumber)?.doubleValue }
    var str: String? { v as? String }
    var bool: Bool { (v as? NSNumber)?.boolValue ?? false }
    var arr: [J] { (v as? [Any])?.map { J($0) } ?? [] }
}

// Що віджет знає: d = відповідь джерела даних (лише ключі з keys), b = запасне поле для своїх даних (зараз не використовується).
// at / bat: коли застосунок востаннє отримав одне й друге (секунди Unix).
struct DeskSnap {
    var d = J(nil), b = J(nil)
    var at: Date?, bat: Date?
    var loaded = Date()  // коли віджет прочитав файл (стрічка будується від цього моменту)
    static let keys = ["at", "bed", "weather", "power", "fx", "sleep", "food", "war", "meet", "claude", "scr"]

    static func load() -> DeskSnap {
        guard let f = Shared.file, let raw = try? Data(contentsOf: f),
              let o = try? JSONSerialization.jsonObject(with: raw) as? [String: Any] else { return DeskSnap() }
        return DeskSnap(json: o)
    }
    init() {}
    init(json o: [String: Any]) {
        d = J(o["d"]); b = J(o["b"])
        at = (o["at"] as? Double).map { Date(timeIntervalSince1970: $0) }
        bat = (o["bat"] as? Double).map { Date(timeIntervalSince1970: $0) }
    }
}

extension Color {
    init(rgb: UInt32) { self.init(red: Double((rgb >> 16) & 255) / 255, green: Double((rgb >> 8) & 255) / 255, blue: Double(rgb & 255) / 255) }
}

// SF Symbol за кодом WMO і порою доби
func weatherSymbol(_ c: Int?, night: Bool) -> String {
    guard let c else { return "cloud.sun" }
    switch c {
    case 0, 1: return night ? "moon.stars" : "sun.max"
    case 2: return night ? "cloud.moon" : "cloud.sun"
    case 3: return "cloud"
    case 45, 48: return "cloud.fog"
    case 51...57: return "cloud.drizzle"
    case 65, 67, 80...82: return "cloud.heavyrain"
    case 61...67: return "cloud.rain"
    case 71...77, 85, 86: return "cloud.snow"
    case 95...99: return "cloud.bolt.rain"
    default: return "cloud.sun"
    }
}

// ---- формати ----
func mmss(_ s: Int) -> String { String(format: "%02d:%02d", s / 60, s % 60) }
func hhmm(_ m: Int) -> String { String(format: "%02d:%02d", (m / 60) % 24, m % 60) }
func hmm(_ m: Int) -> String { String(format: "%d:%02d", m / 60, m % 60) }
func durUa(_ m: Int) -> String { m < 60 ? "\(m) хв" : m % 60 == 0 ? "\(m / 60) год" : String(format: "%d год %02d хв", m / 60, m % 60) }
func toMin(_ s: String?) -> Int? {
    guard let s, s.count >= 5, let h = Int(s.prefix(2)), let m = Int(s.dropFirst(3).prefix(2)) else { return nil }
    return h * 60 + m
}
func inShort(_ m: Int) -> String { m < 60 ? "через \(m) хв" : m % 60 != 0 && m < 180 ? "через \(m / 60) год \(m % 60) хв" : "через \((m + 30) / 60) год" }
func fmtInt(_ v: Int) -> String {
    let s = String(abs(v)); var o = ""
    for (i, ch) in s.enumerated() { o.append(ch); let r = s.count - 1 - i; if r > 0 && r % 3 == 0 { o.append("\u{202F}") } }
    return (v < 0 ? "−" : "") + o
}
func deg(_ v: Int?) -> String { v.map { "\($0)°" } ?? "—" }
func usdS(_ v: Int, sign: Bool) -> String { (v < 0 ? "−" : sign && v > 0 ? "+" : "") + "$" + fmtInt(abs(v)) }
func pctS(_ p: Double, _ dec: Int) -> String {
    (p < 0 ? "−" : p > 0 ? "+" : "") + String(format: "%.\(dec)f%%", abs(p)).replacingOccurrences(of: ".", with: ",")
}
func litres(_ ml: Int) -> String { String(format: "%.1f", Double(ml) / 1000).replacingOccurrences(of: ".", with: ",") }
func wmo(_ c: Int) -> String {
    switch c {
    case 0: return "ясно"; case 1: return "майже ясно"; case 2: return "часом хмарно"; case 3: return "хмарно"
    case 45, 48: return "туман"; case 51...57: return "мряка"; case 61: return "невеликий дощ"; case 63: return "дощ"
    case 65: return "сильний дощ"; case 66, 67: return "крижаний дощ"; case 71: return "невеликий сніг"; case 73: return "сніг"
    case 75: return "сильний сніг"; case 77: return "крупа"; case 80...82: return "зливи"; case 85, 86: return "снігопад"
    case 95: return "гроза"; case 96...: return "гроза з градом"; default: return ""
    }
}
// > 0 хвилин до відбою t (хвилини від півночі, 23:30 = 1410), < 0 запізнення (логічний день з 05:00).
// Відбій після півночі (t < 300) рахується як наступна доба.
func bedLeft(_ m: Int, _ t: Int = 1410) -> Int {
    let tt = t < 300 ? t + 1440 : t, mm = m < 300 ? m + 1440 : m
    return tt - mm
}
let ukDate: DateFormatter = { let f = DateFormatter(); f.locale = Locale(identifier: "uk_UA"); f.dateFormat = "EEEE, d MMMM"; return f }()
// хвилини від півночі за часовим поясом Mac (джерело даних віддає час у тому самому поясі, що й timezone у базі)
func dayMin(_ t: Date) -> Int {
    var c = Calendar(identifier: .gregorian); c.timeZone = .current
    let x = c.dateComponents([.hour, .minute], from: t); return (x.hour ?? 0) * 60 + (x.minute ?? 0)
}
