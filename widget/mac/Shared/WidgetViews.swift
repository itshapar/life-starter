// Вигляд віджета LIFE Desk у бічній панелі й на робочому столі macOS: шість екранів, перемикач унизу.
// Fixel лише для великих цифр, решта SF, тон мідь. Світла й темна тема.
// medium: шапка зі стрілками ‹ ›, компактний екран; large: повний екран і ряд з 9 кнопок унизу.
import AppIntents
import SwiftUI
import WidgetKit

// Знімки через ImageRenderer не вміють живих ProgressView(timerInterval:): там малюємо смугу статично
nonisolated(unsafe) var deskShotMode = false

struct DeskEntry: TimelineEntry {
    let date: Date
    let screen: DeskScreenKind
    let slot: String
    let snap: DeskSnap
    var demo = false  // показуються вигадані дані (кнопка «Демо» на «Зараз»)
}

// Палітра, у світлій темі темніші відтінки тих самих кольорів
struct Pal {
    let dark: Bool
    private func c(_ d: UInt32, _ l: UInt32) -> Color { Color(rgb: dark ? d : l) }
    var ink: Color { dark ? .white : hsl(22, 0.35, 0.12) }
    var ink2: Color { ink.opacity(0.74) }
    var muted: Color { ink.opacity(dark ? 0.50 : 0.56) }
    var track: Color { dark ? .white.opacity(0.11) : hsl(22, 0.55, 0.30, 0.11) }
    var tile: Color { dark ? .white.opacity(0.07) : .white.opacity(0.62) }
    var hair: Color { dark ? .white.opacity(0.06) : hsl(22, 0.6, 0.35, 0.10) }
    var copper: Color { dark ? tone.accentHi : hsl(19, 0.78, 0.44) }
    var good: Color { c(0x2FC22F, 0x1E8A3A) }
    var crit: Color { c(0xEF6A5F, 0xC63A2E) }
    var yel: Color { c(0xE7AB5C, 0xA9650E) }
    var accent: Color { c(0x84B0D2, 0x2F6C9C) }
    var sleep: Color { c(0xA3A6EC, 0x5458C2) }
    var food: Color { c(0xC2CF6C, 0x6A8410) }
    var money: Color { c(0xC6A6EC, 0x8756C2) }
    var fun: Color { c(0x5EC4DC, 0x16839E) }
    var deep: Color { c(0x9085E9, 0x6A5CD4) }
    var core: Color { c(0x199E70, 0x13845D) }
    var rem: Color { c(0x3987E5, 0x2A6CC6) }
    var awake: Color { c(0xD95926, 0xC24A18) }
    var fat: Color { c(0xEDA100, 0xBD7C00) }
    var carb: Color { c(0x1BAF7A, 0x13875E) }
    var fib: Color { c(0xD55181, 0xBF3A6A) }
    var sun: Color { c(0xEDA100, 0xBD7C00) }
    var off: Color { c(0xB0453D, 0xE07A70) }
    var print: Color { c(0xEF8A3C, 0xD0681A) }
}

// Полотно віджета: темна мідь або світла мідь (вершки), озеро внизу ліворуч
struct DeskBack: View {
    let dark: Bool
    var body: some View {
        ZStack {
            if dark {
                LinearGradient(colors: [tone.shade, tone.base, tone.mid], startPoint: .topLeading, endPoint: .bottomTrailing)
                RadialGradient(colors: [tone.pool.opacity(0.75), tone.pool.opacity(0)], center: .bottomLeading, startRadius: 0, endRadius: 330)
            } else {
                LinearGradient(colors: [hsl(32, 0.75, 0.975), hsl(24, 0.62, 0.915)], startPoint: .topLeading, endPoint: .bottomTrailing)
                RadialGradient(colors: [hsl(20, 0.80, 0.80, 0.55), hsl(20, 0.80, 0.80, 0)], center: .bottomLeading, startRadius: 0, endRadius: 330)
            }
        }
    }
}

struct WBar: View {
    let fr: Double; let c: Color; let track: Color; var h: CGFloat = 5
    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .leading) {
                Capsule().fill(track)
                Capsule().fill(c).frame(width: max(fr > 0 ? h : 0, g.size.width * min(max(fr, 0), 1)))
            }
        }
        .frame(height: h)
    }
}

struct WRing: View {
    let fr: Double; let c: Color; let track: Color; let size: CGFloat; let w: CGFloat
    var body: some View {
        ZStack {
            Circle().inset(by: w / 2).stroke(track, lineWidth: w)
            Circle().inset(by: w / 2).trim(from: 0, to: min(max(fr, 0), 1)).stroke(c, style: StrokeStyle(lineWidth: w, lineCap: .round)).rotationEffect(.degrees(-90))
        }
        .frame(width: size, height: size)
    }
}

struct WTile: ViewModifier {
    let p: Pal; var pad: CGFloat = 10; var fill = false
    func body(content: Content) -> some View {
        let s = RoundedRectangle(cornerRadius: 10, style: .continuous)
        content.padding(pad)
            .frame(maxWidth: .infinity, maxHeight: fill ? .infinity : nil, alignment: .topLeading)
            .background(s.fill(p.tile))
            .overlay(s.strokeBorder(p.hair, lineWidth: 1))
    }
}
extension View {
    func wtile(_ p: Pal, pad: CGFloat = 8, fill: Bool = false) -> some View { modifier(WTile(p: p, pad: pad, fill: fill)) }
}

struct DeskWidgetView: View {
    let e: DeskEntry
    let large: Bool
    @Environment(\.colorScheme) private var cs
    private var p: Pal { Pal(dark: cs == .dark) }
    private var d: J { e.snap.d }
    private var b: J { e.snap.b }
    private var m: Int { dayMin(e.date) }
    // ціль відбою з даних (d.bed = "HH:MM"), без неї 23:30
    private var bedT: Int { toMin(d["bed"].str) ?? 1410 }
    private var bedS: String { hhmm(bedT) }
    private var pad: CGFloat { 8 }

    var body: some View {
        VStack(alignment: .leading, spacing: large ? 8 : 6) {
            header
            Group {
                if e.snap.at == nil && e.snap.bat == nil { empty("Немає даних", "відкрий LIFE Desk у рядку меню") } else { content }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            if large { footer }
        }
        .padding(.horizontal, 14).padding(.vertical, 10)
        .foregroundStyle(p.ink)
    }

    // ---- шапка, стрілки й кнопки ----
    private var stale: String? {
        // застосунок у рядку меню оновлює віджет щонайменше раз на 20 хв, тож 45 хв без оновлення = справді старі дані
        guard let t = e.snap.at else { return nil }
        return e.date.timeIntervalSince(t) > 2700 ? "дані о \(hhmm(dayMin(t)))" : nil
    }

    private var header: some View {
        HStack(spacing: 6) {
            // назва екрана: натиск повертає на «Зараз»
            go(.home) {
                HStack(spacing: 6) {
                    Image(systemName: e.screen.symbol).font(.system(size: 11, weight: .semibold)).foregroundStyle(p.copper).frame(width: 14)
                    Text(!large && e.screen == .war ? "Втрати" : e.screen.title).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                }
            }
            if e.demo && !large && e.screen != .home {
                Circle().fill(p.copper).frame(width: 6, height: 6).help("Демо-дані")
            } else if e.demo || e.screen == .home {
                Button(intent: ToggleDeskDemo()) {
                    Text("Демо").font(.system(size: 10.5, weight: .semibold))
                        .foregroundStyle(e.demo ? (p.dark ? Color(white: 0.06) : .white) : p.ink2)
                        .padding(.horizontal, 7).frame(height: 17)
                        .background(Capsule().fill(e.demo ? p.copper : p.tile))
                        .overlay(Capsule().strokeBorder(e.demo ? .clear : p.hair, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
            if !e.demo, let s = stale { Text("· " + s).font(.system(size: 11)).foregroundStyle(p.crit).lineLimit(1) }
            Spacer(minLength: 4)
            // у medium замість крапок і стрілок ряд іконок усіх екранів: будь-який одним натиском
            if !large {
                HStack(spacing: 2) {
                    ForEach(DeskScreenKind.allCases, id: \.self) { k in
                        let on = k == e.screen
                        go(k) {
                            Image(systemName: k.symbol).font(.system(size: 9.5, weight: on ? .semibold : .regular))
                                .foregroundStyle(on ? (p.dark ? Color(white: 0.06) : .white) : p.ink2)
                                .frame(width: 18, height: 18)
                                .background(RoundedRectangle(cornerRadius: 5, style: .continuous).fill(on ? p.copper : .clear))
                        }
                    }
                }
                .layoutPriority(1)
            }
        }
        .frame(height: 18)
    }

    // будь-що як кнопка переходу на екран k (без підсвітки, вигляд не міняється)
    private func go<V: View>(_ k: DeskScreenKind, @ViewBuilder _ v: () -> V) -> some View {
        Button(intent: ShowDeskScreen(k)) { v().contentShape(Rectangle()) }.buttonStyle(.plain)
    }

    private var footer: some View {
        HStack(spacing: 4) {
            ForEach(DeskScreenKind.allCases, id: \.self) { k in
                let on = k == e.screen
                Button(intent: ShowDeskScreen(k)) {
                    Image(systemName: k.symbol).font(.system(size: 12, weight: on ? .semibold : .regular))
                        .foregroundStyle(on ? (p.dark ? Color(white: 0.06) : .white) : p.ink2)
                        .frame(maxWidth: .infinity).frame(height: 26)
                        .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(on ? p.copper : p.tile))
                        .overlay(RoundedRectangle(cornerRadius: 8, style: .continuous).strokeBorder(on ? .clear : p.hair, lineWidth: 1))
                }
                .buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder private var content: some View {
        switch e.screen {
        case .home: home
        case .sleep: sleep
        case .food: food
        case .power: power
        case .war: war
        case .scrtime: scrtime
        }
    }

    // ---- дрібні складові ----
    private func lbl(_ t: String, _ c: Color) -> some View { Text(t).font(.system(size: 11, weight: .medium)).foregroundStyle(c).lineLimit(1) }
    private func sub(_ t: String, _ c: Color? = nil) -> some View { Text(t).font(.system(size: 11)).foregroundStyle(c ?? p.muted).lineLimit(1) }
    private func big(_ s: String, _ size: CGFloat, _ c: Color? = nil) -> some View {
        Text(s).font(.display(size, .medium)).foregroundStyle(c ?? p.ink).monospacedDigit().lineLimit(1).minimumScaleFactor(0.6)
    }
    private func bar(_ fr: Double, _ c: Color, _ h: CGFloat = 5) -> some View { WBar(fr: fr, c: c, track: p.track, h: h) }
    private func kv(_ k: String, _ v: String, _ c: Color? = nil) -> some View {
        HStack { Text(k).foregroundStyle(p.muted); Spacer(minLength: 6); Text(v).foregroundStyle(c ?? p.ink).monospacedDigit().lineLimit(1) }
            .font(.system(size: 12))
    }
    private func empty(_ a: String, _ b: String) -> some View {
        VStack(spacing: 5) {
            Text(a).font(.system(size: 14, weight: .semibold))
            Text(b).font(.system(size: 12)).foregroundStyle(p.muted).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
    // плитка «підпис, значення, підпис»: рівні по висоті в ряду, з однаковими відступами з усіх боків
    private func stat(_ label: String, _ lc: Color, _ v: String, _ vc: Color? = nil, _ s: String, right: String? = nil) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 2) { lbl(label, lc); Spacer(minLength: 2); if let right { Text(right).font(.system(size: 10.5)).foregroundStyle(p.ink2) } }
            Text(v).font(.system(size: 15, weight: .semibold)).foregroundStyle(vc ?? p.ink).monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.7)
            if !s.isEmpty { sub(s) }
        }
        .wtile(p, pad: pad, fill: true)
    }
    private func statRow<V: View>(@ViewBuilder _ v: () -> V) -> some View {
        HStack(spacing: 6) { v() }.fixedSize(horizontal: false, vertical: true)
    }

    // ---- Зараз: час і погода, до сну / світло / курс, у великому ще зустріч (чи помодоро) і Claude за тиждень ----
    private var home: some View {
        let w = d["weather"], pw = d["power"], f = d["fx"], bl = bedLeft(m, bedT)
        return VStack(alignment: .leading, spacing: large ? 8 : 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 0) {
                    big(hhmm(m), large ? 28 : 26)
                    sub(ukDate.string(from: e.date))
                }
                Spacer()
                if !w.isNil {
                    VStack(alignment: .trailing, spacing: 1) {
                        HStack(spacing: 5) {
                            Image(systemName: weatherSymbol(w["code"].int, night: w["day"].int == 0)).symbolRenderingMode(.multicolor).font(.system(size: large ? 17 : 15))
                            big(deg(w["t"].int), large ? 24 : 20)
                        }
                        .fixedSize()
                        sub(large ? "\(wmo(w["code"].int ?? 0)) · \(deg(w["max"].int)) / \(deg(w["min"].int))" : "\(deg(w["max"].int)) / \(deg(w["min"].int))", p.ink2)
                    }
                }
            }
            statRow {
                // плитки ведуть на свої екрани
                go(.sleep) { stat("До сну", p.sleep, bl > 0 ? hmm(bl) : "+" + hmm(-bl), bl > 0 ? p.ink : p.crit, bl > 0 ? "до \(bedS)" : "спати") }
                go(.power) {
                    stat("Світло", p.sun, pw["light"].bool ? "є" : "немає", pw["light"].bool ? p.good : p.crit, "з \(pw["since"].str ?? "--")",
                         right: pw["soc"].int.map { "\($0)%" })
                }
                stat("Курс", p.money, String(format: "$%.2f", f["usd"][1].dbl ?? 0), nil, String(format: "€%.2f", f["eur"][1].dbl ?? 0))
            }
            if large {
                HStack(spacing: 12) {
                    homeNext.frame(maxWidth: .infinity, alignment: .leading)
                    Rectangle().fill(p.track).frame(width: 1)
                    homeClaude.frame(maxWidth: .infinity, alignment: .leading)
                }
                .fixedSize(horizontal: false, vertical: true)
                .wtile(p, pad: pad)
                Spacer(minLength: 0)
                hoursStrip(w)
            }
        }
    }
    // погода на 8 годин уперед: година, значок, температура
    @ViewBuilder private func hoursStrip(_ w: J) -> some View {
        let hs = Array(w["hours"].arr.prefix(8))
        if !hs.isEmpty {
            HStack(spacing: 0) {
                ForEach(Array(hs.enumerated()), id: \.offset) { i, h in
                    let hr = h[0].int ?? 0
                    VStack(spacing: 2) {
                        Text(i == 0 ? "зараз" : String(format: "%02d", hr)).font(.system(size: 10)).foregroundStyle(p.muted)
                        Image(systemName: weatherSymbol(h[2].int, night: hr < 7 || hr >= 18)).symbolRenderingMode(.multicolor).font(.system(size: 12)).frame(height: 14)
                        Text(deg(h[1].int)).font(.system(size: 12, weight: .semibold)).monospacedDigit()
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .wtile(p)
        }
    }

    @ViewBuilder private var homeNext: some View {
        if let nx = d["meet"]["list"].arr.first(where: { x in (toMin(x["e"].str) ?? 9999) > m && x["t"].str != nil }) {
            let a = toMin(nx["t"].str) ?? m
            VStack(alignment: .leading, spacing: 3) {
                lbl(a <= m ? "Зараз · до \(nx["e"].str ?? "")" : "Далі · \(nx["t"].str ?? "")", p.fun)
                Text(nx["n"].str ?? "").font(.system(size: 13, weight: .semibold)).lineLimit(1)
                if a > m { sub(inShort(a - m), a - m <= 15 ? p.crit : nil) }
            }
        } else {
            VStack(alignment: .leading, spacing: 3) {
                lbl("Далі", p.fun)
                sub(d["meet"]["ok"].bool ? "зустрічей більше немає" : "календар не підключено")
            }
        }
    }

    private var homeClaude: some View {
        let lim = d["claude"]["lim"], wk = lim["wk"].dbl ?? 0
        return VStack(alignment: .leading, spacing: 4) {
            lbl("Claude, тиждень", p.money)
            HStack(alignment: .firstTextBaseline) {
                big("\(Int(wk.rounded()))%", 19)
                Spacer(minLength: 4)
                if let r = lim["wk_reset"].str { sub("до \(r)") }
            }
            bar(wk / 100, wk >= 85 ? p.crit : wk >= 60 ? p.yel : p.money, 4)
        }
    }

    // ---- Сон: скільки до відбою і минула ніч зі стадіями ----
    private var sleep: some View {
        let bl = bedLeft(m, bedT), s = d["sleep"]
        let hint = bl <= 0 ? "закрий ноутбук" : bl <= 60 ? "закривай ноутбук" : bl <= 120 ? "без нових задач" : ""
        let hrs = s["hours"].dbl
        let tot = Int(((hrs ?? 0) * 60).rounded()), deep = s["deep"].int ?? 0, rem = s["rem"].int ?? 0, awake = s["awake"].int ?? 0, late = s["late"].int ?? 0
        let core = max(tot - deep - rem, 0), all = max(core + deep + rem + awake, 1)
        let stages = [(deep, p.deep, "глибокий"), (core, p.core, "легкий"), (rem, p.rem, "REM"), (awake, p.awake, "прокидання")]
        let stageBar = GeometryReader { g in
            HStack(spacing: 2) {
                ForEach(Array(stages.enumerated()), id: \.offset) { _, x in
                    if x.0 > 0 { RoundedRectangle(cornerRadius: 3).fill(x.1).frame(width: max(2, (g.size.width - 6) * CGFloat(x.0) / CGFloat(all))) }
                }
            }
        }
        return VStack(alignment: .leading, spacing: large ? 8 : 6) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 0) {
                    sub(bl > 0 ? "до ліжка о \(bedS)" : "після \(bedS) минуло")
                    big(bl > 0 ? hmm(bl) : "+" + hmm(-bl), large ? 38 : 34, bl > 0 ? p.sleep : p.crit)
                    if !large && !hint.isEmpty { sub(hint, bl <= 60 ? p.crit : p.ink2) }
                }
                Spacer()
                if large {
                    Text(hint).font(.system(size: 12, weight: .medium)).foregroundStyle(bl <= 60 ? p.crit : p.ink2).padding(.top, 24)
                } else {
                    VStack(alignment: .trailing, spacing: 2) {
                        lbl("Минула ніч", p.sleep)
                        Text(hrs == nil ? "—" : durUa(tot)).font(.system(size: 15, weight: .semibold))
                        if hrs != nil {
                            HStack(spacing: 4) {
                                sub("\(s["start"].str ?? "--")–\(s["end"].str ?? "--") ·", p.ink2)
                                sub(late > 15 ? "+\(hmm(late))" : "вчасно", late > 15 ? p.crit : p.good)
                            }
                        } else { sub(s["status"].str == "pending" ? "ще не прийшла" : "немає даних") }
                    }
                }
            }
            .fixedSize(horizontal: false, vertical: true)  // не віддавати висоту великого часу порожньому проміжку
            if !large && hrs != nil {
                Spacer(minLength: 0)
                VStack(spacing: 6) {
                stageBar.frame(height: 6)
                HStack(spacing: 0) {
                    ForEach(Array([(deep, p.deep, "глиб."), (core, p.core, "легк."), (rem, p.rem, "REM"), (awake, p.awake, "прок.")].enumerated()), id: \.offset) { i, x in
                        HStack(spacing: 3) {
                            Circle().fill(x.1).frame(width: 5, height: 5)
                            Text(x.2).font(.system(size: 10)).foregroundStyle(p.ink2)
                            Text(x.0 < 60 ? "\(x.0) хв" : hmm(x.0)).font(.system(size: 10, weight: .semibold)).monospacedDigit()
                        }
                        .lineLimit(1).fixedSize()
                        if i < 3 { Spacer(minLength: 4) }
                    }
                }
                }
                .wtile(p)
            }
            if large {
                VStack(alignment: .leading, spacing: 7) {
                    HStack { lbl("Минула ніч", p.sleep); Spacer(); if hrs != nil { sub("\(s["start"].str ?? "--") – \(s["end"].str ?? "--")", p.ink2) } }
                    if hrs != nil {
                        HStack(alignment: .firstTextBaseline) {
                            Text(durUa(tot)).font(.system(size: 15, weight: .semibold))
                            Spacer()
                            Text(late > 15 ? "+\(hmm(late)) пізніше" : "вчасно").font(.system(size: 12, weight: .medium)).foregroundStyle(late > 15 ? p.crit : p.good)
                        }
                        stageBar.frame(height: 8)
                        Grid(alignment: .leading, horizontalSpacing: 14, verticalSpacing: 4) {
                            GridRow { legend(stages[0]); legend(stages[1]) }
                            GridRow { legend(stages[2]); legend(stages[3]) }
                        }
                    } else {
                        Text(s["status"].str == "pending" ? "ніч ще не прийшла" : "немає даних сну").font(.system(size: 14, weight: .semibold))
                        sub("розблокуй iPhone, ніч підтягнеться")
                    }
                }
                .wtile(p)
                if hrs != nil {
                    let st = toMin(s["start"].str), late30 = late > 15
                    statRow {
                        stat("Ліг о", p.sleep, s["start"].str ?? "--", late30 ? p.crit : nil, late30 ? "ціль \(bedS)" : "вчасно")
                        stat("Встав о", p.sleep, s["end"].str ?? "--", nil, st == nil ? "" : "підйом")
                        stat("Глиб. + REM", p.deep, durUa(deep + rem), nil, tot > 0 ? "\((deep + rem) * 100 / tot)% ночі" : "")
                    }
                }
            }
        }
    }
    private func legend(_ x: (Int, Color, String)) -> some View {
        HStack(spacing: 6) {
            Circle().fill(x.1).frame(width: 7, height: 7)
            Text(x.2).font(.system(size: 11)).foregroundStyle(p.ink2).lineLimit(1)
            Spacer(minLength: 4)
            // коротко (1:14 замість «1 год 14 хв»), щоб пара влазила в пів ширини віджета
            Text(x.0 < 60 ? "\(x.0) хв" : hmm(x.0)).font(.system(size: 11, weight: .medium)).monospacedDigit()
                .lineLimit(1).fixedSize().layoutPriority(1)
        }
        .frame(maxWidth: .infinity)
    }

    // ---- Їжа: калорії в кільці, білки / жири / вуглеводи, вода й клітковина ----
    private var food: some View {
        let f = d["food"], kcal = f["kcal"].int ?? 0, kt = f["kcal_t"].int ?? 1900, left = kt - kcal
        let nothing = (f["meals"].int ?? 0) == 0 && m >= 12 * 60
        let rs: CGFloat = large ? 100 : 80
        let ring = VStack(spacing: 5) {
            ZStack {
                WRing(fr: Double(kcal) / Double(max(kt, 1)), c: kcal > kt ? p.crit : p.food, track: p.track, size: rs, w: large ? 10 : 8)
                VStack(spacing: 0) {
                    big("\(kcal)", large ? 24 : 19)
                    Text("з \(kt)").font(.system(size: 10)).foregroundStyle(p.muted)
                }
            }
        }
        let macros = VStack(alignment: .leading, spacing: large ? 10 : 6) {
            macro("Білки", f["p"].int ?? 0, f["p_t"].int ?? 150, p.deep)
            macro("Жири", f["f"].int ?? 0, f["f_t"].int ?? 0, p.fat)
            macro("Вуглеводи", f["c"].int ?? 0, f["c_t"].int ?? 0, p.carb)
        }
        let sl = large ? " / " : "/"  // у medium колонка вузька: «19/30 г», інакше «Клітковина» обрізається
        let water = mini("Вода", "\(litres(f["water"].int ?? 0))\(sl)\(litres(f["water_t"].int ?? 2000)) л",
                         Double(f["water"].int ?? 0) / Double(max(f["water_t"].int ?? 2000, 1)), p.rem)
        let fib = mini("Клітковина", "\(f["fib"].int ?? 0)\(sl)\(f["fib_t"].int ?? 30) г",
                       Double(f["fib"].int ?? 0) / Double(max(f["fib_t"].int ?? 30, 1)), p.fib)
        return Group {
            if large {
                VStack(spacing: 8) {
                    HStack(spacing: 20) { ring; macros; Spacer(minLength: 0) }
                    Spacer(minLength: 0)
                    let pl = (f["p_t"].int ?? 150) - (f["p"].int ?? 0), wl = (f["water_t"].int ?? 2000) - (f["water"].int ?? 0)
                    statRow {
                        stat("Лишилось", p.food, left >= 0 ? "\(left) ккал" : "+\(-left)", left < 0 ? p.crit : nil, "до норми")
                        stat("Білка ще", p.deep, pl > 0 ? "\(pl) г" : "є", pl > 0 ? nil : p.good, pl > 0 ? "до 150 г" : "норма")
                        stat("Прийомів", p.copper, "\(f["meals"].int ?? 0)", nothing ? p.crit : nil, nothing ? "запиши в Telegram" : wl > 0 ? "води ще \(litres(wl)) л" : "вода є")
                    }
                    HStack(spacing: 16) { water; fib }.wtile(p)
                }
            } else {
                HStack(alignment: .center, spacing: 14) {
                    ring
                    macros
                    VStack(alignment: .leading, spacing: 10) { water; fib }.frame(maxWidth: .infinity)
                }
                .frame(maxHeight: .infinity)
            }
        }
    }
    private func macro(_ n: String, _ v: Int, _ t: Int, _ c: Color) -> some View {
        HStack(spacing: 8) {
            WRing(fr: t > 0 ? Double(v) / Double(t) : 0, c: v > t && t > 0 ? p.crit : c, track: p.track, size: large ? 26 : 20, w: large ? 4 : 3)
            VStack(alignment: .leading, spacing: 0) {
                Text(n).font(.system(size: 10)).foregroundStyle(p.muted)
                Text(t > 0 ? "\(v) / \(t) г" : "\(v) г").font(.system(size: large ? 13 : 12, weight: .semibold)).monospacedDigit().lineLimit(1)
            }
        }
    }
    private func mini(_ n: String, _ v: String, _ fr: Double, _ c: Color) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(spacing: 4) { Text(n).font(.system(size: 11)).foregroundStyle(p.muted).lineLimit(1); Spacer(minLength: 2); Text(v).font(.system(size: 11, weight: .medium)).monospacedDigit().lineLimit(1) }
            bar(fr, c)
        }
    }

    // ---- Світло: є чи немає, графік на добу, зарядна станція ----
    private var power: some View {
        let pw = d["power"], on = pw["light"].bool
        let nf = pw["next_from"].str ?? "", nt = pw["next_to"].str ?? ""
        return VStack(alignment: .leading, spacing: large ? 8 : 6) {
            if pw.isNil { empty("Немає даних світла", "функція ще не відповіла") } else {
                HStack(alignment: .firstTextBaseline) {
                    Text(on ? "Світло є" : "Світла немає").font(.display(large ? 24 : 20, .medium)).foregroundStyle(on ? p.good : p.crit)
                    Spacer()
                    Text("з \(pw["since"].str ?? "--") · \(durUa(pw["min"].int ?? 0))").font(.system(size: 12)).foregroundStyle(p.ink2)
                }
                VStack(spacing: 3) {
                    GeometryReader { g in
                        let W = g.size.width
                        ZStack(alignment: .leading) {
                            Capsule().fill(p.track)
                            ForEach(Array(pw["sched"].arr.enumerated()), id: \.offset) { _, seg in
                                let a = toMin(seg[0].str) ?? 0, b0 = toMin(seg[1].str) ?? 0, bb = b0 == 0 ? 1440 : b0
                                Capsule().fill(p.off).frame(width: max(4, W * CGFloat(bb - a) / 1440)).offset(x: W * CGFloat(a) / 1440)
                            }
                            Rectangle().fill(p.ink).frame(width: 2, height: 14).offset(x: W * CGFloat(m) / 1440 - 1)
                        }
                    }
                    .frame(height: 8)
                    HStack { ForEach([0, 6, 12, 18, 24], id: \.self) { h in Text("\(h)").font(.system(size: 9)).foregroundStyle(p.muted); if h < 24 { Spacer() } } }
                }
                if large {
                    statRow {
                        stat("Триває", on ? p.good : p.crit, durUa(pw["min"].int ?? 0), nil, "з \(pw["since"].str ?? "--")")
                        stat("Без світла", p.sun, durUa(pw["off_today"].int ?? 0), nil, "за сьогодні")
                        stat("Далі без", p.sun, nf.isEmpty ? "—" : nf + "–" + (nt == "00:00" ? "24:00" : nt), nil,
                             nf.isEmpty ? "за графіком немає" : pw["next_tom"].bool ? "завтра" : "сьогодні")
                    }
                    offChips(pw)
                    Spacer(minLength: 0)
                    station(pw)
                } else {
                    Spacer(minLength: 0)
                    let x = stationState(pw)
                    statRow {
                        stat("Без світла", p.sun, durUa(pw["off_today"].int ?? 0), nil, "")
                        stat("Далі без", p.sun, nf.isEmpty ? "—" : (pw["next_tom"].bool ? "завтра " : "") + nf, nil, "")
                        stat("Станція", p.sun, "\(x.soc)%", x.old ? p.muted : nil, "").frame(width: 68)
                    }
                }
            }
        }
    }
    // вікна відключень на сьогодні: минуло / зараз / далі
    @ViewBuilder private func offChips(_ pw: J) -> some View {
        let segs = pw["sched"].arr
        if !segs.isEmpty {
            HStack(spacing: 6) {
                if segs.count <= 2 { lbl("Сьогодні без світла", p.sun); Spacer(minLength: 4) }
                ForEach(Array(segs.prefix(3).enumerated()), id: \.offset) { _, seg in
                    let a = toMin(seg[0].str) ?? 0, b0 = toMin(seg[1].str) ?? 0, bb = b0 == 0 ? 1440 : b0
                    let now = m >= a && m < bb, past = m >= bb
                    Text("\(seg[0].str ?? "")–\(bb == 1440 ? "24:00" : seg[1].str ?? "")").font(.system(size: 11, weight: now ? .semibold : .medium)).monospacedDigit()
                        .foregroundStyle(now ? (p.dark ? Color(white: 0.06) : .white) : past ? p.muted : p.ink)
                        .padding(.horizontal, 6).frame(height: 20)
                        .background(Capsule().fill(now ? p.crit : p.track))
                        .lineLimit(1).fixedSize()
                }
                if segs.count > 3 { sub("+\(segs.count - 3)", p.ink2) }
                if segs.count > 2 { Spacer(minLength: 0) }
            }
            .wtile(p)
        }
    }
    private func stationState(_ pw: J) -> (soc: Int, at: String, old: Bool, st: String, grid: Int) {
        let soc = pw["soc"].int ?? 0, at = pw["soc_at"].str ?? "--"
        let age = toMin(at).map { (m - $0 + 1440) % 1440 } ?? 0
        let grid = pw["grid_w"].int ?? 0, lm = pw["left_min"].int ?? 0, fm = pw["full_min"].int ?? 0
        let st = grid > 0 && fm > 0 ? "повна за \(durUa(fm))" : lm > 0 ? "ще \(durUa(lm))" : grid > 0 ? "заряджається" : "без мережі"
        return (soc, at, age > 30, st, grid)
    }
    private func stationLine(_ pw: J) -> some View {
        let x = stationState(pw)
        return HStack(spacing: 5) {
            lbl("Станція", p.sun)
            Text("\(x.soc)%").font(.system(size: 12, weight: .semibold)).foregroundStyle(x.old ? p.muted : p.ink).monospacedDigit()
            sub(x.old ? "о \(x.at)" : x.st, x.old ? p.crit : p.ink2)
        }
    }
    private func station(_ pw: J) -> some View {
        let x = stationState(pw)
        let sc = x.old ? p.muted : x.soc >= 50 ? p.good : x.soc >= 20 ? p.yel : p.crit
        return HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 4) {
                lbl("Станція", p.sun)
                big("\(x.soc)%", 20, x.old ? p.muted : x.soc >= 50 ? p.ink : sc)
            }
            VStack(alignment: .leading, spacing: 3) {
                sub(x.old ? "о \(x.at), хмара мовчить" : "о \(x.at)", x.old ? p.crit : nil)
                Text(x.st).font(.system(size: 13, weight: .semibold)).lineLimit(1)
                sub("вихід \(pw["out_w"].int ?? 0) Вт" + (x.grid > 0 ? " · мережа \(x.grid) Вт" : ""), p.ink2)
            }
            Spacer(minLength: 0)
        }
        .wtile(p)
    }

    // ---- Втрати ворога: день, особовий склад, техніка ----
    private var war: some View {
        let w = d["war"]
        let all = [("tanks", "танки"), ("avf", "ББМ"), ("art", "артсистеми"), ("mlrs", "РСЗВ"), ("uav", "БпЛА"), ("missiles", "ракети"),
                   ("aa", "ППО"), ("cars", "автотехніка"), ("planes", "літаки"), ("heli", "гелікоптери")]
        let K = large ? all : [all[0], ("art", "арта"), all[4]]
        return VStack(alignment: .leading, spacing: large ? 8 : 6) {
            if w.isNil { empty("Немає зведення", "джерело ще не відповіло") } else {
                sub("\(w["day"].int ?? 0)-й день · \(warSpan(e.date))")
                HStack(alignment: .lastTextBaseline) {
                    VStack(alignment: .leading, spacing: 0) {
                        if large { sub("особовий склад") }
                        big(fmtInt(w["p"][0].int ?? 0), 30)
                    }
                    Spacer()
                    Text("+" + fmtInt(w["p"][1].int ?? 0)).font(.system(size: large ? 15 : 13, weight: .semibold)).foregroundStyle(p.accent).monospacedDigit()
                }
                if large {
                    Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 4) {
                        ForEach(0..<(K.count / 2), id: \.self) { r in
                            GridRow { warCell(w, K[r * 2]); warCell(w, K[r * 2 + 1]) }
                        }
                    }
                    .wtile(p)
                } else {
                    Spacer(minLength: 0)
                    HStack(spacing: 6) { ForEach(K, id: \.0) { k in warCell(w, k).wtile(p) } }
                }
            }
        }
    }
    private func warCell(_ w: J, _ k: (String, String)) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 2) {
                Text(k.1).font(.system(size: 11)).foregroundStyle(p.muted).lineLimit(1)
                Spacer(minLength: 2)
                if let dd = w[k.0][1].int, dd > 0 { Text("+" + fmtInt(dd)).font(.system(size: 11, weight: .medium)).foregroundStyle(p.accent).lineLimit(1) }
            }
            Text(fmtInt(w[k.0][0].int ?? 0)).font(.system(size: 15, weight: .semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private func warSpan(_ now: Date) -> String {
        var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "Europe/Kyiv") ?? .current
        let start = cal.date(from: DateComponents(year: 2022, month: 2, day: 24))!
        let c = cal.dateComponents([.year, .month, .day], from: start, to: now)
        return "\(c.year ?? 0) р \(c.month ?? 0) міс \(c.day ?? 0) дн"
    }

    // ---- Екранний час сьогодні (логічний день з 05:00): разом, Mac, iPhone, після 23:00, топ-3 ----
    private var scrtime: some View {
        let s = d["scr"]
        let mac = s["mac_s"].int ?? 0, ph = s["iphone_s"].int ?? 0, late = s["late_s"].int ?? 0
        let total = s["total_s"].int ?? (mac + ph)
        let top = Array(s["top"].arr.prefix(3))
        let split = GeometryReader { g in
            HStack(spacing: 2) {
                if mac > 0 { Capsule().fill(p.fun).frame(width: max(4, (g.size.width - 2) * CGFloat(mac) / CGFloat(max(mac + ph, 1)))) }
                if ph > 0 { Capsule().fill(p.money) }
            }
        }
        let untilNote = s["iphone_until"].str.map { "iPhone до \($0)" }
        return Group {
            if s.isNil { empty("Немає даних", "екранний час ще не прийшов") }
            else if large {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .lastTextBaseline) {
                        VStack(alignment: .leading, spacing: 0) {
                            sub("сьогодні з 05:00")
                            big(hmm(total / 60), 38)
                        }
                        Spacer()
                        if let untilNote { sub(untilNote) }
                    }
                    split.frame(height: 6)
                    statRow {
                        stat("Mac", p.fun, durUa(mac / 60), nil, total > 0 ? "\(mac * 100 / max(total, 1))%" : "—")
                        stat("iPhone", p.money, durUa(ph / 60), nil, total > 0 ? "\(ph * 100 / max(total, 1))%" : "—")
                        stat("Після 23:00", p.sleep, durUa(late / 60), late > 0 ? p.crit : p.good, late > 0 ? "закривай екрани" : "чисто")
                    }
                    VStack(alignment: .leading, spacing: 5) {
                        lbl("Найбільше", p.copper)
                        if top.isEmpty { sub("ще нічого") }
                        let mx = max(top.map { $0[1].int ?? 0 }.max() ?? 1, 1)
                        ForEach(Array(top.enumerated()), id: \.offset) { _, r in
                            let sec = r[1].int ?? 0, isMac = r[2].str == "mac"
                            HStack(spacing: 8) {
                                Image(systemName: isMac ? "laptopcomputer" : "iphone").font(.system(size: 11)).foregroundStyle(isMac ? p.fun : p.money).frame(width: 16)
                                Text(r[0].str ?? "").font(.system(size: 12)).foregroundStyle(p.ink2).lineLimit(1).truncationMode(.middle).frame(width: 100, alignment: .leading)
                                bar(Double(sec) / Double(mx), isMac ? p.fun : p.money, 4)
                                Text(durUa(sec / 60)).font(.system(size: 12, weight: .medium)).monospacedDigit().frame(width: 70, alignment: .trailing)
                            }
                        }
                    }
                    .wtile(p)
                }
            } else {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 0) {
                            sub("сьогодні з 05:00")
                            big(hmm(total / 60), 34)
                            sub(late > 0 ? "після 23:00 \(durUa(late / 60))" : "після 23:00 чисто", late > 0 ? p.crit : p.good)
                        }
                        Spacer(minLength: 10)
                        VStack(alignment: .leading, spacing: 4) {
                            devRow("laptopcomputer", "Mac", mac, p.fun)
                            devRow("iphone", "iPhone", ph, p.money)
                        }
                        .frame(width: 150)
                    }
                    Spacer(minLength: 0)
                    split.frame(height: 5)
                    if !top.isEmpty {
                        HStack(spacing: 5) {
                            ForEach(Array(top.enumerated()), id: \.offset) { _, r in
                                let isMac = r[2].str == "mac", sec = r[1].int ?? 0
                                VStack(alignment: .leading, spacing: 1) {
                                    HStack(spacing: 3) {
                                        Image(systemName: isMac ? "laptopcomputer" : "iphone").font(.system(size: 9)).foregroundStyle(isMac ? p.fun : p.money)
                                        Text(r[0].str ?? "").font(.system(size: 11)).foregroundStyle(p.muted).lineLimit(1).truncationMode(.middle)
                                    }
                                    Text(sec < 3600 ? "\(sec / 60) хв" : hmm(sec / 60)).font(.system(size: 15, weight: .semibold)).monospacedDigit().lineLimit(1)
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .wtile(p)
                            }
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }
    private func devRow(_ sym: String, _ n: String, _ sec: Int, _ c: Color) -> some View {
        HStack(spacing: 6) {
            Image(systemName: sym).font(.system(size: 11)).foregroundStyle(c).frame(width: 16)
            Text(n).font(.system(size: 12)).foregroundStyle(p.ink2)
            Spacer(minLength: 4)
            Text(durUa(sec / 60)).font(.system(size: 12, weight: .semibold)).monospacedDigit()
        }
    }
}

struct OptTile: ViewModifier {
    let on: Bool; let p: Pal
    func body(content: Content) -> some View {
        if on { content.wtile(p) } else { content }
    }
}
