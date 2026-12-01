#!/usr/bin/env python3
"""Вигадані дані розділу «Токени» для демо: dashboard/demo/tokens.json у форматі RPC tokens_overview().

Усе вигадане (назви сесій, числа), детерміновано від ANCHOR (2026-10-26 стає «сьогодні» в демо).
Запуск: python3 -I tools/demo_tokens.py
"""
import datetime as dt
import json
import os
import random
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 90
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dashboard", "demo", "tokens.json")
R = random.Random(42)

PRICES = {  # $ за 1 млн: вхід, вихід, читання кешу; запис кешу = 1,25 входу
    "claude-opus-5-5": ("Opus 5.5", 4, 20, 0.2),
    "claude-sonnet-5-5": ("Sonnet 5.5", 2, 10, 0.2),
    "claude-haiku-5-5": ("Haiku 5.5", 0.1, 0.5, 0.01),
}
PROJECTS = {"job": "Основна робота", "client": "Клієнт", "life": "LIFE", "blog": "Блог", "study": "Навчання",
            "scratch": "Claude: без теки", "bot": "Бот LIFE"}
# середні запити на робочий день і частка Sonnet
LOAD = {"job": (520, .12), "life": (160, .2), "client": (90, .1), "blog": (40, .3), "study": (12, .5), "scratch": (25, .4)}
TITLES = {
    "job": ["Конструктор замовлення / 3", "Інструкція для клієнтів", "Магазин: нова тема", "Аналітика продажів за тиждень",
            "Банер на головну", "Бот підтримки: нові правила", "Макет коробки", "Сторінка порівняння тарифів",
            "Опитувальник: нова гілка", "Презентація для партнера"],
    "life": ["Розділ «Токени»", "Бюджет на листопад", "Сон і відбій: тренд", "Меню на тиждень", "Демо-режим",
             "Екранний час по проєктах", "Чеки з пошти"],
    "client": ["Сайт: сторінка партнерів", "Вітальний набір", "Міграція CMS", "Логотипи партнерів"],
    "blog": ["Портфоліо: редизайн", "Політика приватності", "Лендинг розсилки"],
    "study": ["Конспект курсу: фільтри"],
    "scratch": ["Швидке питання", "Переклад листа", "Розбір таблиці"],
}


def cost(model, i, o, cr, cw):
    _, pi, po, prd = PRICES[model]
    return (i * pi + o * po + cr * prd + cw * pi * 1.25) / 1e6, i * pi / 1e6, o * po / 1e6, cr * prd / 1e6, cw * pi * 1.25 / 1e6


def main():
    days = []
    for k in range(DAYS - 1, -1, -1):
        d = ANCHOR - dt.timedelta(days=k)
        weekend = d.weekday() >= 5
        growth = 0.55 + 0.45 * (DAYS - k) / DAYS  # робота з Claude росте
        for p, (base, sonnet) in LOAD.items():
            if p == "study" and R.random() < .75:
                continue
            n = base * growth * (0.25 if weekend else 1) * R.uniform(.45, 1.5)
            if n < 3:
                continue
            for model, share in (("claude-opus-5-5", 1 - sonnet), ("claude-sonnet-5-5", sonnet)):
                r = int(n * share)
                if r < 1:
                    continue
                ctx = R.uniform(120e3, 260e3)
                cr = int(r * ctx * .93)
                cw = int(r * ctx * .025)
                i = int(r * R.uniform(8, 40))
                o = int(r * R.uniform(500, 1100))
                c, ci, co, ccr, ccw = cost(model, i, o, cr, cw)
                days.append({"d": d.isoformat(), "p": p, "m": model, "mn": PRICES[model][0], "r": r,
                             "s": max(1, r // R.randint(40, 120)), "i": i, "o": o, "cr": cr, "cw": cw,
                             "c": round(c, 3), "ci": round(ci, 3), "co": round(co, 3), "ccr": round(ccr, 3), "ccw": round(ccw, 3)})
        if k < 40:  # бот LIFE з'явився недавно
            r = R.randint(4, 30)
            i, o, cr, cw = r * 9000, r * 600, r * 8000, r * 2500
            c, *_ = cost("claude-haiku-5-5", i, o, cr, cw)
            days.append({"d": d.isoformat(), "p": "bot", "m": "claude-haiku-5-5", "mn": "Haiku 5.5", "r": r, "s": 0,
                         "i": i, "o": o, "cr": cr, "cw": cw, "c": round(c, 3), "ci": None, "co": None, "ccr": None, "ccw": None})

    totals = {}
    for key, lo, hi in (("week", 0, 7), ("prev_week", 7, 14), ("month", 0, 30), ("prev_month", 30, 60)):
        a, b = (ANCHOR - dt.timedelta(days=hi - 1)).isoformat(), (ANCHOR - dt.timedelta(days=lo)).isoformat()
        rs = [x for x in days if a <= x["d"] <= b]
        totals[key] = {"cost": round(sum(x["c"] for x in rs), 2),
                       "tokens": sum(x["i"] + x["o"] + x["cr"] + x["cw"] for x in rs),
                       "requests": sum(x["r"] for x in rs), "input": sum(x["i"] for x in rs),
                       "output": sum(x["o"] for x in rs), "cache_read": sum(x["cr"] for x in rs),
                       "cache_write": sum(x["cw"] for x in rs)}

    sessions = []
    for n in range(80):
        p = R.choices(list(TITLES), weights=[55, 18, 10, 6, 2, 4])[0]
        start = dt.datetime.combine(ANCHOR - dt.timedelta(days=R.randint(0, 58)), dt.time(R.randint(9, 22), R.randint(0, 59)),
                                    dt.timezone(dt.timedelta(hours=2)))
        dn = R.choices([1, 1, 1, 2, 3, 5], k=1)[0]
        end = start + dt.timedelta(hours=R.uniform(.3, 4)) + dt.timedelta(days=dn - 1)
        r = int(R.uniform(30, 700))
        ctx = R.uniform(90e3, 420e3)
        model = "claude-opus-5-5" if R.random() < .85 else "claude-sonnet-5-5"
        cr, cw, i, o = int(r * ctx * .93), int(r * ctx * .03), r * 20, r * 800
        c, *_ = cost(model, i, o, cr, cw)
        sessions.append({"id": "%08x" % R.getrandbits(32), "p": p, "t": R.choice(TITLES[p]) if R.random() > .08 else None,
                         "a": start.astimezone(dt.timezone.utc).isoformat(), "b": end.astimezone(dt.timezone.utc).isoformat(),
                         "r": r, "tok": cr + cw + i + o, "cr": cr, "c": round(c, 2), "m": PRICES[model][0],
                         "sub": round(R.choice([0, 0, 0, R.uniform(.05, .4)]), 3), "dn": dn})
    sessions.sort(key=lambda s: -s["c"])
    week0 = dt.datetime.combine(ANCHOR - dt.timedelta(days=6), dt.time(), dt.timezone.utc).isoformat()

    out = {"today": ANCHOR.isoformat(), "from": (ANCHOR - dt.timedelta(days=DAYS - 1)).isoformat(), "days": days,
           "projects": PROJECTS, "totals": totals,
           "sessions_week": sum(1 for s in sessions if s["b"] >= week0) + 60, "sessions_prev_week": 71,
           "sessions": sessions[:60], "synced_at": ANCHOR.isoformat() + "T18:10:00+00:00",
           "data_until": ANCHOR.isoformat() + "T18:05:00+00:00"}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print("demo/tokens.json:", len(days), "рядків днів,", len(sessions[:60]), "сесій, тиждень $%.0f" % totals["week"]["cost"])


if __name__ == "__main__":
    main()
