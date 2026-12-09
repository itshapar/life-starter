// StyleKit: спільні компоненти стилю для своїх застосунків macOS (SwiftUI, macOS 14+, збірка swiftc без Xcode).
// Еталон: Стискач (~/Documents/Vibecoding/styskach). Міри: references/guide.md скіла mac-app-style.
//
// Застосунок сам оголошує свій тон одним рядком:
//     let tone = Tone(h: 34, drift: -8)
// Розмиття (.blur) свідомо не вживається: світло й тіні радіальними градієнтами, так знімок вікна (--snapshot) чесний.

import SwiftUI
import AppKit
import CoreText

func hsl(_ h: Double, _ s: Double, _ l: Double, _ a: Double = 1) -> Color {
    let hh = (h.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360) / 60
    let c = (1 - abs(2 * l - 1)) * s
    let x = c * (1 - abs(hh.truncatingRemainder(dividingBy: 2) - 1))
    var r = 0.0, g = 0.0, b = 0.0
    switch hh {
    case ..<1: (r, g, b) = (c, x, 0)
    case ..<2: (r, g, b) = (x, c, 0)
    case ..<3: (r, g, b) = (0, c, x)
    case ..<4: (r, g, b) = (0, x, c)
    case ..<5: (r, g, b) = (x, 0, c)
    default: (r, g, b) = (c, 0, x)
    }
    let m = l - c / 2
    return Color(.sRGB, red: r + m, green: g + m, blue: b + m, opacity: a)
}

// Один тон на застосунок. drift зсуває озеро й акцент до сусіднього тону (від −25 до +25).
// Для теплих тонів (20-60°) drift брати від'ємний: з +10 бурштин ставав оливковим.
struct Tone {
    let h: Double, drift: Double
    var vivid: Double = 1  // насиченість яскравих частин (акцент, герой); жовто-зеленим тонам 0,5-0,6, інакше кислотні
    var shade: Color { hsl(h - 6, 0.95, 0.10) }
    var base: Color { hsl(h, 0.90, 0.17) }
    var mid: Color { hsl(h + drift * 0.4, 0.85, 0.23) }
    var pool: Color { hsl(h + drift, 0.80, 0.32) }
    var accent: Color { hsl(h + drift * 0.5, 0.85 * vivid, 0.52) }
    var accentHi: Color { hsl(h + drift * 0.5, 0.90 * vivid, 0.66) }
    var warn: Color { hsl(8, 0.85, 0.68) }
}

final class Flag: ObservableObject { @Published var on = false }  // замість @State: макроси без Xcode не працюють

func plural(_ n: Int, _ one: String, _ few: String, _ many: String) -> String {
    let t = n % 100, o = n % 10
    if o == 1 && t != 11 { return one }
    return (2...4).contains(o) && !(12...14).contains(t) ? few : many
}

// Заголовки: Fixel Display (MacPaw, SIL Open Font License 1.1). Файли й OFL.txt лежать у Contents/Resources/Fonts
// застосунку, Fixel.register() викликати один раз при запуску. Немає файлів: тихо лишається системний шрифт.
enum Fixel {
    static func register() {
        guard let dir = Bundle.main.resourceURL?.appendingPathComponent("Fonts"),
              let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
        for f in files where ["otf", "ttf"].contains(f.pathExtension.lowercased()) {
            CTFontManagerRegisterFontsForURL(f as CFURL, .process, nil)
        }
    }
}

extension Font {
    // Лише заголовки від 22 pt. Дрібний текст, числа (моноширинні цифри) і контроли лишаються на SF.
    static func display(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        let name: String
        switch weight {
        case .ultraLight, .thin, .light: name = "FixelDisplay-Light"
        case .medium: name = "FixelDisplay-Medium"
        case .semibold, .bold, .heavy, .black: name = "FixelDisplay-SemiBold"
        default: name = "FixelDisplay-Regular"
        }
        return NSFont(name: name, size: size) != nil ? .custom(name, size: size) : .system(size: size, weight: weight)
    }
}

// Непрозоре полотно: тінь угорі ліворуч, озеро внизу ліворуч, однакове в світлій і темній темі
struct Canvas: View {
    var body: some View {
        Group {
            if #available(macOS 15, *) {
                MeshGradient(width: 3, height: 3, points: [
                    [0, 0], [0.5, 0], [1, 0],
                    [0, 0.5], [0.45, 0.55], [1, 0.5],
                    [0, 1], [0.5, 1], [1, 1]],
                    colors: [tone.shade, tone.shade, tone.base,
                             tone.base, tone.mid, tone.base,
                             tone.pool, tone.mid, tone.base])
            } else {
                ZStack {
                    LinearGradient(colors: [tone.shade, tone.base], startPoint: .topLeading, endPoint: .bottomTrailing)
                    RadialGradient(colors: [tone.pool, tone.pool.opacity(0)], center: .bottomLeading, startRadius: 0, endRadius: 760)
                }
            }
        }
        .ignoresSafeArea()
    }
}

// Біла вуаль замість картки з тінню: діагональний спад, волосина, без розмиття
struct Veil: ViewModifier {
    var radius: CGFloat = 20, top = 0.22, bottom = 0.06
    func body(content: Content) -> some View {
        let s = RoundedRectangle(cornerRadius: radius, style: .continuous)
        content
            .background(s.fill(LinearGradient(colors: [.white.opacity(top), .white.opacity(bottom)],
                                              startPoint: .topLeading, endPoint: .bottomTrailing)))
            .overlay(s.strokeBorder(LinearGradient(colors: [.white.opacity(0.10), .white.opacity(0.04)],
                                                   startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 1))
    }
}

extension View {
    func veil(_ radius: CGFloat = 20, top: Double = 0.22, bottom: Double = 0.06) -> some View {
        modifier(Veil(radius: radius, top: top, bottom: bottom))
    }
}

// Кругла головна кнопка, 80 pt, внизу по центру вікна. Одна на екран.
struct OrbButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 15, weight: .medium))
            .foregroundStyle(.white)
            .frame(width: 80, height: 80)
            .background(Circle().fill(LinearGradient(colors: [tone.accentHi, tone.accent], startPoint: .top, endPoint: .center)))
            .overlay(Circle().strokeBorder(.white.opacity(0.85), lineWidth: 1.5))
            .background(Circle().fill(RadialGradient(colors: [tone.accent.opacity(0.35), tone.accent.opacity(0)],
                                                     center: .center, startRadius: 38, endRadius: 52))
                .frame(width: 104, height: 104))
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .brightness(configuration.isPressed ? -0.06 : 0)
            .animation(.snappy(duration: 0.2), value: configuration.isPressed)
    }
}

// Пігулки: головна (білий 0,95, чорний текст, 34 pt) і другорядна (білий 0,16 з волосиною, 28 pt)
struct PillButton: ButtonStyle {
    var primary = false
    func makeBody(configuration: Configuration) -> some View { PillBody(configuration: configuration, primary: primary) }
}

private struct PillBody: View {
    let configuration: ButtonStyle.Configuration
    let primary: Bool
    @StateObject private var hover = Flag()
    var body: some View {
        let s = RoundedRectangle(cornerRadius: primary ? 9 : 8, style: .continuous)
        configuration.label
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(primary ? Color(white: 0.04) : .white)
            .padding(.horizontal, primary ? 16 : 12)
            .frame(height: primary ? 34 : 28)
            .background(s.fill(.white.opacity(primary ? 0.95 : 0.16)))
            .overlay(s.strokeBorder(.white.opacity(primary ? 0 : 0.12), lineWidth: 1))
            .contentShape(s)
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .brightness(configuration.isPressed ? -0.06 : (hover.on ? 0.05 : 0))
            .onHover { hover.on = $0 }
            .animation(.snappy(duration: 0.2), value: configuration.isPressed)
            .animation(.easeOut(duration: 0.15), value: hover.on)
    }
}

// Текстова дія без підкладки
struct TextAction: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(.white.opacity(configuration.isPressed ? 0.6 : 0.85))
    }
}

// Герой: скляна плита в тоні застосунку з білим гліфом. Світло зверху ліворуч, два обідки, тінь кольору тону.
// progress != nil: тонка дуга поступу навколо; done: гліф стає галочкою. Плаває ±3 pt, поважає Reduce Motion.
struct GlassHero: View {
    var size: CGFloat = 240
    var symbol = "square.stack.3d.up"
    var progress: Double? = nil
    var done = false
    @Environment(\.accessibilityReduceMotion) private var reduce
    @StateObject private var float = Flag()

    var body: some View {
        let r = size * 0.28
        let slab = RoundedRectangle(cornerRadius: r, style: .continuous)
        ZStack {
            Circle().fill(RadialGradient(colors: [tone.pool.opacity(0.55), tone.pool.opacity(0)],
                                         center: .center, startRadius: 0, endRadius: size * 0.95))
                .frame(width: size * 1.9, height: size * 1.9)
            Ellipse().fill(RadialGradient(colors: [hsl(tone.h, 0.7, 0.05, 0.55), hsl(tone.h, 0.7, 0.05, 0)],
                                          center: .center, startRadius: 0, endRadius: size * 0.42))
                .frame(width: size * 0.95, height: size * 0.16)
                .offset(y: size * 0.52)
            ZStack {
                slab.fill(LinearGradient(colors: [hsl(tone.h + 6, 0.92 * tone.vivid, 0.62), hsl(tone.h, 0.95 * tone.vivid, 0.44), hsl(tone.h - 4, 0.95 * tone.vivid, 0.28)],
                                         startPoint: .topLeading, endPoint: .bottomTrailing))
                slab.strokeBorder(LinearGradient(colors: [hsl(tone.h + 8, 0.9 * tone.vivid, 0.88, 0.95), hsl(tone.h, 0.9 * tone.vivid, 0.7, 0.0),
                                                          hsl(tone.h + 8, 0.9 * tone.vivid, 0.78, 0.65)],
                                                 startPoint: .top, endPoint: .bottom), lineWidth: max(1.5, size * 0.011))
                slab.inset(by: size * 0.035)
                    .strokeBorder(.white.opacity(0.10), lineWidth: 1)
                Ellipse().fill(RadialGradient(colors: [.white.opacity(0.30), .white.opacity(0)],
                                              center: .center, startRadius: 0, endRadius: size * 0.2))
                    .frame(width: size * 0.5, height: size * 0.24)
                    .offset(x: -size * 0.17, y: -size * 0.27)
                Image(systemName: done ? "checkmark" : symbol)
                    .font(.system(size: size * 0.32, weight: .semibold))
                    .foregroundStyle(.white.opacity(0.94))
                    .shadow(color: hsl(tone.h, 0.8, 0.12, 0.45), radius: size * 0.02, y: size * 0.02)
                    .scaleEffect(progress != nil && float.on ? 0.92 : 1)
                    .contentTransition(.symbolEffect(.replace))
            }
            .frame(width: size, height: size)
            .clipShape(slab)
            if let p = progress {
                Circle().stroke(.white.opacity(0.15), lineWidth: 3)
                    .frame(width: size * 1.32, height: size * 1.32)
                Circle().trim(from: 0, to: max(0.01, p))
                    .stroke(tone.accentHi, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .frame(width: size * 1.32, height: size * 1.32)
                    .animation(.smooth(duration: 0.4), value: p)
            }
        }
        .offset(y: progress == nil && float.on ? -3 : 3)
        .onAppear {
            guard !reduce else { return }
            withAnimation(.easeInOut(duration: 3.5).repeatForever(autoreverses: true)) { float.on = true }
        }
    }
}

// Рядок можливості на вступі: коло 26 pt з гліфом і підпис 15 semibold
struct FeatureRow: View {
    let symbol: String, text: String
    var body: some View {
        HStack(spacing: 12) {
            Image(systemName: symbol).font(.system(size: 12, weight: .semibold)).foregroundStyle(.white)
                .frame(width: 26, height: 26)
                .background(Circle().fill(tone.accent.opacity(0.35)))
            Text(text).font(.system(size: 15, weight: .semibold)).foregroundStyle(.white)
        }
    }
}

// Волосина між рядками списку на вуалі
struct Hairline: View {
    var inset: CGFloat = 44
    var body: some View { Rectangle().fill(.white.opacity(0.08)).frame(height: 1).padding(.leading, inset) }
}

// Зона перетягування поверх усього вікна
struct DropOverlay: View {
    var text = "Відпусти, щоб додати"
    var body: some View {
        RoundedRectangle(cornerRadius: 20, style: .continuous)
            .fill(.white.opacity(0.10))
            .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(.white.opacity(0.4), style: StrokeStyle(lineWidth: 1.5, dash: [8, 6])))
            .overlay(Text(text).font(.system(size: 22)).foregroundStyle(.white))
            .padding(16)
            .allowsHitTesting(false)
    }
}
