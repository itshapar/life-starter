#!/usr/bin/env python3
"""Вигадані дані для демо: машина з банку (car_money). Запуск: python3 -I tools/demo_carmoney.py"""
import json
import os
import random
from datetime import date, timedelta
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

random.seed(11)
ANCHOR = DEMO_TODAY
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dashboard", "demo", "carmoney.json")
PRICES = {"2025": 57.8, "2026-01": 59.5, "2026-02": 61, "2026-03": 70, "2026-04": 72, "2026-05": 74, "2026-06": 75,
          "2026-07": 76.5, "2026-08": 81, "2026-09": 88, "2026-10": 87.9}
prices = []
d = date(2025, 1, 1)
while d <= ANCHOR:
    m = d.strftime("%Y-%m")
    prices.append({"m": m, "p": PRICES.get(m, PRICES.get(m[:4], 58))})
    d = (d.replace(day=28) + timedelta(days=5)).replace(day=1)
tx, n = [], 0
def add(day, uah, m, cat, k):
    global n
    n += 1
    tx.append({"id": f"demo:{n}", "d": day.isoformat(), "at": None, "uah": round(uah, 2), "m": m, "cat": cat, "mcc": 5541 if k == "fuel" else None, "k": k, "note": None})
for y, cats in ((2023, {"fuel": 26000, "car-service": 7000, "insurance": 2600, "parking": 2400, "fine": 680}),
                (2024, {"fuel": 30000, "car-service": 18000, "insurance": 3900, "parking": 1500, "fine": 340})):
    for k, v in cats.items():
        add(date(y, 12, 30), v, None, "e:car/" + ("fines" if k == "fine" else k), k)
d = date(2025, 1, 4)
nets = ["KLO", "KLO", "WOG", "OKKO", "UPG", "SOCAR"]
while d <= ANCHOR:
    p = PRICES.get(d.strftime("%Y-%m"), 58)
    add(d, round(random.uniform(28, 42)) * p, random.choice(nets), "e:car/fuel", "fuel")
    d += timedelta(days=random.randint(7, 15))
for i in range(14):
    day = date(2025, 1, 1) + timedelta(days=random.randint(0, (ANCHOR - date(2025, 1, 1)).days))
    m, v = random.choice([("Оплата штрафу", 170), ("Оплата штрафу", 340), ("Паркування", 255), ("Дія | Штрафи", 510)])
    add(day, v, m, "e:car/fines", "fine")
for i in range(10):
    day = date(2025, 1, 1) + timedelta(days=random.randint(0, (ANCHOR - date(2025, 1, 1)).days))
    k, m, v = random.choice([("car-wash", "Мийка", 300), ("parking", "Паркування", 60), ("car-service", "СТО", 2500), ("insurance", "Автоцивілка", 1900)])
    add(day, v, m, "e:car/" + k, k)
tx.sort(key=lambda t: t["d"])
json.dump({"tx": tx, "prices": prices, "generated_at": ANCHOR.isoformat()}, open(OUT, "w"), ensure_ascii=False, separators=(",", ":"))
print(len(tx), "операцій")
