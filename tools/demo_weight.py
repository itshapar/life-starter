#!/usr/bin/env python3
"""Вигадані дані для вкладки «Вага» в демо: dashboard/demo/weight.json у форматі body_overview().

  python3 -I tools/demo_weight.py

Усе вигадане, детерміновано (random.Random(11)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
60 днів: старт 88,4 кг, худне ~0,5 кг на тиждень з шумом води, на початку тиждень плато, зважування щосуботи.
Жир повільно падає, суха маса майже стоїть. Їжа записана не щодня, кроки 4-11 тис.
"""
import json
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 60
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'weight.json'
R = random.Random(11)
LOCAL_TZ = timezone(timedelta(hours=2))
START = ANCHOR - timedelta(days=DAYS - 1)
HEIGHT = 1.82


def main():
    weighings, days = [], []
    lean0 = 63.4
    for i in range(DAYS + 8):
        d = START - timedelta(days=8) + timedelta(days=i)
        k = (d - START).days
        if k >= 0:
            # ~0,5 кг на тиждень, з 10-го по 16-й день плато
            base = 88.4 - 0.072 * (min(k, 10) + max(0, k - 16))
            water = R.gauss(0, 0.35) + (0.4 if d.weekday() == 0 else 0)  # після вихідних більше
            if d.weekday() == 5:  # раз на тиждень, субота зранку
                w = round(base + water, 1)
                lean = round(lean0 - 0.012 * k + R.gauss(0, 0.25), 1)
                fat = round((w - lean) / w * 100, 1)
                hh, mm = 7 + R.randrange(0, 2), R.randrange(0, 60)
                ts = datetime(d.year, d.month, d.day, hh, mm, tzinfo=LOCAL_TZ).astimezone(timezone.utc)
                weighings.append({'ts': ts.isoformat(), 'day': d.isoformat(), 'weight': w, 'fat_pct': fat,
                                  'lean': lean, 'bmi': round(w / HEIGHT ** 2, 1)})
        logged = R.random() < 0.75
        kcal = round(R.gauss(1950, 230)) if logged else None
        days.append({'day': d.isoformat(), 'kcal': kcal, 'protein': round(R.gauss(132, 22)) if logged else None,
                     'meals': R.randrange(3, 7) if logged else 0,
                     'steps': round(R.uniform(4000, 11000)) if d <= ANCHOR else None})
    # скрін Zepp Life щосуботи: вісцеральний жир 12 → 11, м'язи майже стоять
    extras = []
    for j, w in enumerate(x for x in weighings if date.fromisoformat(x['day']).weekday() == 5):
        k = (date.fromisoformat(w['day']) - START).days
        extras.append({'ts': w['ts'], 'day': w['day'], 'visceral': 12 if k < 30 else 11, 'muscle': round(w['lean'] - 3.3, 1),
                       'water': round(51.0 + 0.02 * k + R.gauss(0, 0.3), 1), 'bone': 3.2, 'protein': round(19.6 + 0.008 * k, 1),
                       'bmr': round(1700 - 0.9 * k), 'body_type': 'Цупке'})
    data = {
        'today': ANCHOR.isoformat(),
        'goal': {'since': START.isoformat(), 'rate_min': 0.4, 'rate_max': 0.7, 'target_weight': 82.0,
                 'note': 'Демо: 0,4-0,7 кг на тиждень.'},
        'target': {'since': START.isoformat(), 'kcal': 2000, 'protein': 120},
        'weighings': weighings,
        'days': days,
        'extras': extras,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(f'{OUT}: {len(weighings)} зважувань, {len(extras)} скрінів, {len(days)} днів')


if __name__ == '__main__':
    main()
