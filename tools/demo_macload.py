#!/usr/bin/env python3
"""Вигадані дані для демо «Навантаження Mac»: mac_load_overview (години + focus) і mac_load_day (10-хвилинки
за останні 7 днів). Запуск: python3 -I tools/demo_macload.py → dashboard/demo/macload.json, macloadday.json"""
import json
import random
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

random.seed(7)
LOCAL_TZ = ZoneInfo("Europe/Kyiv")
ANCHOR = datetime(DEMO_TODAY.year, DEMO_TODAY.month, DEMO_TODAY.day, 23, 0, tzinfo=LOCAL_TZ)
DAYS = 30
DETAIL_DAYS = 7
from pathlib import Path
OUT_DIR = Path(__file__).resolve().parent.parent / "dashboard" / "demo"
GROUPS = ("figma", "claude", "browsers", "blender", "docker", "other")
SESSIONS = [  # вигадані задачі
    ("s-landing", "job", "Основна робота", "Макет лендингу для акції"),
    ("s-report", "job", "Основна робота", "Звіт по продажах за жовтень"),
    ("s-banners", "client", "Клієнт", "Банери для розсилки"),
    ("s-life", "life", "LIFE", "Дашборд: графік навантаження Mac"),
    ("s-print", "job", "Основна робота", "Інструкція для клієнтів"),
    ("s-site", "blog", "Блог", "Нова сторінка блогу"),
    ("s-mail", "life", "LIFE", "Розбір пошти"),
]


def iso(t):
    return t.astimezone(ZoneInfo("UTC")).isoformat().replace("+00:00", "Z")


def hour_bat(xs):
    bs = [x["b"] for x in xs]
    use = [b for b in bs if b["bm"]] or bs
    k = len(use)
    tp = Counter()
    for b in use:
        for name, v in b["tp"]:
            tp[name] += v / k
    ws = [b["w"] for b in use if b["w"]]
    return {"pd": round(sum(b["pd"] for b in bs) + sum(x["p1"] - y["p0"] for x, y in zip(bs, bs[1:]) if x["a1"] and y["a0"] and x["p1"] > y["p0"]), 1),
            "a0": bs[0]["a0"], "a1": bs[-1]["a1"], "bm": sum(b["bm"] for b in bs), "ch": sum(b["ch"] for b in bs), "p0": bs[0]["p0"], "p1": bs[-1]["p1"],
            "w": round(sum(ws) / len(ws), 2) if ws else None, "mah": sum(b["mah"] for b in bs),
            "pt": round(sum(b["pt"] for b in use) / k, 1),
            "pg": {g: round(sum(b["pg"][g] for b in use) / k, 1) for g in GROUPS},
            "tp": [[n, round(v, 1)] for n, v in tp.most_common(6)]}


slots_by_day = defaultdict(list)
for di in range(DAYS, -1, -1):
    day = (ANCHOR - timedelta(days=di)).date()
    start = datetime(day.year, day.month, day.day, 5, tzinfo=LOCAL_TZ)
    weekend = day.weekday() >= 5
    if weekend and random.random() < 0.4:
        continue
    on = start.replace(hour=random.choice([8, 9, 9, 10]), minute=random.choice([0, 10, 20, 40]))
    off = start.replace(hour=random.choice([21, 22, 23, 23])) + timedelta(minutes=random.choice([0, 20, 40, 50]))
    day_sessions = random.sample(SESSIONS, random.randint(2, 5))
    figma_from = on + timedelta(hours=random.uniform(1, 3))
    figma_to = figma_from + timedelta(hours=random.uniform(2, 6))
    swap = random.uniform(2, 5)
    # без зарядки: у ~60% днів 1,5-3,5 години по обіді чи ввечері
    unplug = None
    if random.random() < 0.6:
        u0 = start.replace(hour=random.choice([13, 14, 16, 18, 19]), minute=random.choice([0, 20, 40]))
        unplug = (u0, u0 + timedelta(minutes=random.choice([90, 120, 150, 210])))
    pct = 100.0
    t = on
    while t < off:
        if random.random() < 0.04:  # обід, Mac спить
            t += timedelta(minutes=random.choice([30, 40, 60]))
            continue
        h = t.hour
        work = 10 <= h <= 19 and not weekend
        figma = 1 if figma_from <= t <= figma_to else 0
        if figma and random.random() < 0.15:
            figma = 2
        mem = {"figma": figma * random.uniform(3.5, 5.5), "claude": random.uniform(5, 9) + (2 if work else 0),
               "browsers": random.uniform(5, 11), "blender": 1.6 if 18 <= h <= 20 and random.random() < 0.3 else 0.0,
               "docker": 0.6 if work and random.random() < 0.3 else 0.0, "other": random.uniform(8, 11)}
        tot = sum(mem.values())
        swap = max(0.8, min(30, swap + (tot - 24) * 0.12 + random.uniform(-0.6, 0.6)))
        warn = min(10, max(0, round((tot - 22) * 1.4 + random.uniform(-2, 2))))
        crit = min(warn, max(0, round((swap - 24) * 0.8))) if swap > 24 else 0
        cpu_g = {"figma": figma * random.uniform(4, 14), "claude": random.uniform(2, 9) + (6 if work else 0),
                 "browsers": random.uniform(2, 10), "blender": 12.0 if mem["blender"] else 0.0, "docker": random.uniform(0, 3) if mem["docker"] else 0.0,
                 "other": random.uniform(5, 14)}
        cpu = sum(cpu_g.values())
        front = random.choices(["Claude", "Arc", "Figma" if figma else "Telegram", "Telegram", "Slack", "Finder"],
                               weights=[5, 4, 4 if figma else 1, 2, 1 if work else 0.2, 1])[0]
        fa = [[front, random.randint(6, 10)]]
        second = random.choice(["Arc", "Telegram", "Claude"])
        if second != front and random.random() < 0.6:
            fa.append([second, 10 - fa[0][1]])
        cs = []
        for sid, *_ in day_sessions:
            if random.random() < (0.45 if work else 0.25):
                cs.append([sid, random.randint(1, 14)])
        cs.sort(key=lambda x: -x[1])
        onb = bool(unplug and unplug[0] <= t < unplug[1])
        ws = random.uniform(14, 40)
        procs = [["WindowServer", ws], ["Claude Helper", cpu_g["claude"] * 1.6], ["Arc Helper", cpu_g["browsers"] * 1.5],
                 ["Figma Helper (GPU", cpu_g["figma"] * 2.2], ["kernel_task", random.uniform(4, 10)],
                 ["Telegram", random.uniform(1, 6)]]
        if random.random() < 0.15:
            procs.append(["bird", random.uniform(20, 60)])
        procs = sorted(([n, round(v, 1)] for n, v in procs if v > 0.5), key=lambda x: -x[1])
        pt = round(sum(v for _, v in procs) * random.uniform(1.25, 1.45), 1)
        pg = {g: round(cpu_g[g] * 1.5, 1) for g in GROUPS}
        pg["other"] = round(max(0.0, pt - sum(v for k, v in pg.items() if k != "other")), 1)
        p0 = pct
        if onb:
            watts = 5 + cpu * 0.22 + figma * 5 + random.uniform(-1.5, 2.5)
            pct = max(5.0, pct - watts / 6 / 70 * 100)
        else:
            watts = None
            pct = min(100.0, pct + (9 if pct < 80 else 3))
        bat = {"pd": round(p0 - pct, 1) if onb else 0, "a0": int(onb), "a1": int(onb), "bm": 10 if onb else 0, "ch": 0 if onb or p0 >= 100 else 10, "p0": round(p0), "p1": round(pct),
               "w": round(watts, 2) if watts else None, "mah": round((p0 - pct) / 100 * 5149) if onb else 0,
               "pt": pt, "pg": pg, "tp": procs[:6]}
        tr = sorted([["Figma Helper (Rend", round(mem["figma"] * 0.6, 2)], ["Claude Helper (R", round(mem["claude"] * 0.3, 2)],
                     ["Arc Helper (Rend", round(mem["browsers"] * 0.25, 2)], ["WindowServer", round(random.uniform(0.6, 1.1), 2)]],
                    key=lambda x: -x[1])
        tc = sorted([["WindowServer", round(random.uniform(3, 8), 1)], ["Claude Helper", round(cpu_g["claude"] * 0.6, 1)],
                     ["Figma Helper (GPU", round(cpu_g["figma"] * 0.7, 1)], ["Arc Helper", round(cpu_g["browsers"] * 0.5, 1)]],
                    key=lambda x: -x[1])
        slots_by_day[day.isoformat()].append({
            "at": iso(t), "n": 10, "pw": warn, "pc": crit, "mf": round(random.uniform(12, 50), 1),
            "u": round(min(17.6, tot * 0.62), 2), "c": round(random.uniform(3, 7), 2), "s": round(swap, 2),
            "sm": round(swap + random.uniform(0, 0.8), 2), "so": round(max(0, (tot - 23) * 0.06 + random.uniform(-0.05, 0.1)), 3),
            "cpu": round(min(100, cpu), 1), "cpm": round(min(100, cpu * random.uniform(1.2, 1.8)), 1), "l": round(cpu / 9, 2),
            "f": figma, "g": {k: round(v, 2) for k, v in mem.items()}, "gc": {k: round(v, 1) for k, v in cpu_g.items()},
            "tr": [x for x in tr if x[1] > 0.1][:4], "tc": [x for x in tc if x[1] > 0.5][:4], "fa": fa, "cs": cs,
            "b": bat,
        })
        t += timedelta(minutes=10)

# години з 10-хвилинок, щоб тиждень і день збігались
hours, focus, days_out = [], [], []
meta = {sid: (p, pn, title) for sid, p, pn, title in SESSIONS}
for day, sl in sorted(slots_by_day.items()):
    by_h = defaultdict(list)
    for s in sl:
        by_h[datetime.fromisoformat(s["at"].replace("Z", "+00:00")).replace(minute=0)].append(s)
    app_s, app_p = Counter(), Counter()
    screen = []
    for h, xs in sorted(by_h.items()):
        n = sum(x["n"] for x in xs)
        w = lambda f: round(sum(x[f] * x["n"] for x in xs) / n, 3)
        pw = sum(x["pw"] for x in xs)
        fr = Counter()
        for x in xs:
            for a, k in x["fa"]:
                fr[a] += k
        hours.append({"d": "mbp14-m3pro", "h": iso(h), "n": n, "pw": pw, "pc": sum(x["pc"] for x in xs),
                      "mf": min(x["mf"] for x in xs), "u": w("u"), "um": max(x["u"] for x in xs), "c": w("c"), "s": w("s"),
                      "sm": max(x["sm"] for x in xs), "so": round(sum(x["so"] for x in xs), 3), "cpu": w("cpu"),
                      "cp": max(x["cpm"] for x in xs), "l": w("l"), "f": max(x["f"] for x in xs),
                      "g": {g: round(sum(x["g"][g] * x["n"] for x in xs) / n, 2) for g in GROUPS},
                      "gc": {g: round(sum(x["gc"][g] * x["n"] for x in xs) / n, 1) for g in GROUPS},
                      "fr": dict(fr.most_common(6)), "t": ", ".join(f"{p} {v:.1f}" for p, v in xs[0]["tr"][:3]),
                      "b": hour_bat(xs)})
        proj = Counter()
        for x in xs:
            for sid, k in x["cs"]:
                proj[meta[sid][1]] += k
        claude_sec = fr.get("Claude", 0) * 60
        tot_req = sum(proj.values()) or 1
        for a, k in fr.items():
            screen.append({"h": iso(h), "k": "app", "a": a, "s": k * 60})
            app_s[("app", a)] += k * 60
            if pw >= 30:
                app_p[("app", a)] += k * 60
        for pn, k in proj.items():
            sec = round(claude_sec * k / tot_req)
            if sec >= 30:
                screen.append({"h": iso(h), "k": "project", "a": pn, "s": sec})
                app_s[("project", pn)] += sec
                if pw >= 30:
                    app_p[("project", pn)] += sec
    for (k, a), s in app_s.items():
        if s >= 300:
            focus.append({"d": day, "k": k, "a": a, "s": s, "sp": app_p.get((k, a), 0)})
    days_out.append((day, sl, screen))

all_days = [d for d, *_ in days_out]
detail = []
for day, sl, screen in days_out[-DETAIL_DAYS:]:
    start = datetime.fromisoformat(day).replace(hour=5, tzinfo=LOCAL_TZ)
    req = Counter()
    for s in sl:
        for sid, k in s["cs"]:
            req[sid] += k
    sessions = [{"id": sid, "p": meta[sid][0], "pn": meta[sid][1], "t": meta[sid][2], "n": n} for sid, n in req.most_common()]
    detail.append({"day": day, "from": iso(start), "to": iso(start + timedelta(days=1)), "slots": sl, "sessions": sessions,
                   "screen": screen, "days": all_days})

gen = iso(ANCHOR)
open(OUT_DIR / "macload.json", "w").write(json.dumps({"hours": hours, "focus": focus, "generated_at": gen}, ensure_ascii=False, separators=(",", ":")))
open(OUT_DIR / "macloadday.json", "w").write(json.dumps(detail, ensure_ascii=False, separators=(",", ":")))
print(len(hours), "годин,", sum(len(d["slots"]) for d in detail), "10-хвилинок за", len(detail), "днів")
