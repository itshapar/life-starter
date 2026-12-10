// Демо-дані віджета: вмикаються кнопкою «Демо» у самому віджеті.
// Усе вигадане й рахується від поточного часу, щоб демо виглядало живим о будь-якій порі; справжні дані не читаються.
import Foundation

extension DeskSnap {
    static func demo(_ now: Date) -> DeskSnap {
        let m = dayMin(now), t = now.timeIntervalSince1970
        func hm(_ x: Int) -> String { hhmm(((x % 1440) + 1440) % 1440) }
        // світло: є вже 2 год 15 хв, наступне вимкнення через 2,5 год на 4 години
        let offA = m + 150, offB = m + 390
        let sched: [[String]] = [[hm(m - 600), hm(m - 360)], [hm(offA), offB >= 1440 ? "24:00" : hm(offB)]]
        // війна: день від 24.02.2022
        var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "Europe/Kyiv") ?? .current
        let start = c.date(from: DateComponents(year: 2022, month: 2, day: 24)) ?? now
        let day = (c.dateComponents([.day], from: c.startOfDay(for: start), to: c.startOfDay(for: now)).day ?? 0) + 1
        let hours: [[Int]] = (0..<8).map { i in [((m / 60) + i) % 24, 6 - abs(i - 3), i < 3 ? 2 : 3, i > 4 ? 30 : 5] }
        let d: [String: Any] = [
            "at": hm(m - 2),
            "bed": "23:30",
            "weather": ["t": 6, "feels": 3, "code": 2, "wind": 3, "hum": 62, "day": (m > 420 && m < 1020) ? 1 : 0,
                        "max": 8, "min": 1, "pop": 10, "tmax": 9, "tmin": 2, "tcode": 1, "rise": "06:58", "set": "16:24", "hours": hours],
            "power": ["light": true, "since": hm(m - 135), "min": 135, "sched": sched, "next_from": hm(offA),
                      "next_to": offB >= 1440 ? "00:00" : hm(offB), "next_tom": offA >= 1440, "off_today": 240,
                      "soc": 82, "soc_at": hm(m - 1), "out_w": 45, "grid_w": 120, "full_min": 35, "left_min": 900],
            "fx": ["usd": [41.2, 41.65], "eur": [47.8, 48.35]],
            "sleep": ["start": "23:24", "end": "07:12", "hours": 7.8, "deep": 74, "rem": 102, "awake": 11, "late": -6, "status": "arrived"],
            "food": ["kcal": 1240, "kcal_t": 1900, "p": 96, "p_t": 150, "f": 41, "f_t": 70, "c": 128, "c_t": 180,
                     "fib": 19, "fib_t": 30, "water": 1250, "water_t": 2000, "meals": 3],
            "war": ["day": day, "date": "", "p": [1_250_480, 1_130], "tanks": [11_420, 6], "avf": [23_610, 14], "art": [34_870, 41],
                    "mlrs": [1_560, 2], "aa": [1_240, 1], "uav": [48_300, 212], "cars": [62_150, 88], "planes": [430, 0],
                    "heli": [345, 0], "missiles": [3_920, 0]],
            "meet": ["ok": true, "list": [["t": hm(m + 40), "e": hm(m + 70), "n": "Дизайн-рев'ю", "cal": "Робота"],
                                          ["t": hm(m + 180), "e": hm(m + 210), "n": "Дзвінок з командою", "cal": "Робота"]]],
            "claude": ["tok": 1_840_000, "usd": 12.4, "wtok": 9_600_000, "wusd": 61.0, "top": [["Демо", 12.4]],
                       "lim": ["h5": 18, "wk": 41, "wk_reset": "чт 18:00", "at": hm(m - 3)]],
            "scr": ["mac_s": 11_400, "iphone_s": 4_200, "late_s": 0, "total_s": 15_600, "iphone_until": hm(m - 20),
                    "top": [["Figma", 5400, "mac"], ["Safari", 2700, "mac"], ["Telegram", 1900, "iphone"]]],
        ]
        return DeskSnap(json: ["d": d, "at": t - 60])
    }
}
