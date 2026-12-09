// Розширення WidgetKit у LIFE Desk.app (Contents/PlugIns/LifeDeskWidget.appex): віджет у бічній панелі macOS.
// Працює в пісочниці, у мережу й Keychain не ходить: лише читає desk.json у спільному контейнері App Group,
// який пише застосунок у рядку меню (Sources/Feed.swift). Перемикання екранів: кнопки з інтентом ShowDeskScreen (Shared/Intents.swift), метадані tools/intents_meta.py.
import SwiftUI
import WidgetKit

// Статична конфігурація, одна копія; вибір екрана пишуть кнопки-інтенти (DeskLink.select)
struct DeskProvider: TimelineProvider {
    private let slot = DeskLink.slot

    func placeholder(in context: Context) -> DeskEntry {
        DeskEntry(date: Date(), screen: .home, slot: slot, snap: DeskSnap.load())
    }

    func getSnapshot(in context: Context, completion: @escaping (DeskEntry) -> Void) {
        let now = Date()
        completion(DeskEntry(date: now, screen: context.isPreview ? .home : current(), slot: slot, snap: data(now), demo: isDemo))
    }

    // Хвилинні записи на 20 хв уперед, далі стрічка оновлюється сама (час, «до сну», межі світла рахуються з часу запису).
    // Застосунок перезавантажує стрічку, коли дані змінились, і щонайменше раз на 20 хв.
    func getTimeline(in context: Context, completion: @escaping (Timeline<DeskEntry>) -> Void) {
        let screen = current(), now = Date(), snap = data(now), demo = isDemo
        // справжній розмір віджета (для верстки й знімків): size.systemMedium = "W×H"
        Shared.defaults?.set("\(Int(context.displaySize.width))x\(Int(context.displaySize.height))", forKey: "size.\(context.family)")
        let start = Calendar.current.dateInterval(of: .minute, for: now)?.start ?? now
        // WidgetKit малює кожен запис наперед (~40 мс на запис) і показує новий екран лише після всіх.
        // Тому одразу після натискання 3 записи (~0,15 с), а через 3 хв звичайна стрічка на 20 хв (одне перезавантаження з бюджету)
        let tapped = now.timeIntervalSince1970 - (Shared.defaults?.double(forKey: "tap." + slot) ?? 0) < 15
        let entries = (0..<(tapped ? 3 : 20)).map { i in
            DeskEntry(date: i == 0 ? now : start.addingTimeInterval(Double(i) * 60), screen: screen, slot: slot, snap: snap, demo: demo)
        }
        completion(Timeline(entries: entries, policy: .atEnd))
    }

    // демо: кнопка «Демо» у віджеті (ToggleDeskDemo)
    private var isDemo: Bool { Shared.defaults?.bool(forKey: "demo." + slot) ?? false }
    private func data(_ now: Date) -> DeskSnap { isDemo ? DeskSnap.demo(now) : DeskSnap.load() }

    private func current() -> DeskScreenKind {
        Shared.defaults?.string(forKey: "sel." + slot).flatMap(DeskScreenKind.init(rawValue:)) ?? .home
    }
}

struct DeskWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    @Environment(\.colorScheme) private var cs
    let entry: DeskEntry
    var body: some View {
        // без анімації переходу: WidgetKit за замовчуванням плавно перетікає між екранами (~0,4 с), і перемикання здається повільним
        DeskWidgetView(e: entry, large: family == .systemLarge)
            .id(entry.screen)
            .transition(.identity)
            .contentTransition(.identity)
            .transaction { $0.animation = nil; $0.disablesAnimations = true }
            .containerBackground(for: .widget) { DeskBack(dark: cs == .dark) }
    }
}

struct LifeDeskWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: Shared.kind, provider: DeskProvider()) { entry in
            DeskWidgetEntryView(entry: entry)
        }
        .configurationDisplayName("LIFE Desk")
        .description("Зараз, сон, їжа, світло, втрати ворога, екранний час.")
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

@main
struct LifeDeskWidgets: WidgetBundle {
    init() { Fixel.register() }
    var body: some Widget { LifeDeskWidget() }
}
