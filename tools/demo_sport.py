#!/usr/bin/env python3
"""Вигадані дані для розділу «Спорт» у демо: dashboard/demo/sport.json у форматі sport_overview().

  python3 -I tools/demo_sport.py

Усе вигадане, детерміновано (random.Random(42)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
Ключ details = вигаданий sport_details() (маршрути навколо Львова й у Карпатах, вправи силових) плюс acts:
повні картки тренувань як з sport_activity(), щоб у демо відкривалась мапа, профіль і вправи.
"""
import json
import math
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 120
HRMAX = 193
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'sport.json'
R = random.Random(42)


def iso(d: date, h: int, m: int = 0) -> str:
    # місцевий час (UTC+2 узимку, +3 улітку; для демо досить +3 до 25.10 і +2 після)
    off = 3 if 4 <= d.month <= 10 else 2  # літній час приблизно квітень-жовтень
    return (datetime(d.year, d.month, d.day, h, m, tzinfo=timezone.utc) - timedelta(hours=off)).isoformat().replace('+00:00', 'Z')


def acts():
    out = []
    start = ANCHOR - timedelta(days=DAYS - 1)
    # останні 60 днів: плавання по вівторках, силові 1-3 на тиждень увечері, прогулянки й велосипед на вихідних
    d = start
    while d <= ANCHOR:
        wd = d.weekday()
        progress = (d - start).days / DAYS  # друга половина регулярніша
        if wd == 1 and R.random() < 0.8:
            dur = R.choice([35, 40, 45, 50]) * 60
            out.append({'source': 'strava', 'type': 'swim', 'name': 'Басейн', 'h': 19, 'dur': dur,
                        'dist': R.choice([1000, 1200, 1400, 1500]), 'avg': R.randint(118, 132), 'max': R.randint(140, 152),
                        'kcal': round(dur / 60 * 8.5)})
        if wd in (0, 3) and R.random() < 0.35 + progress * 0.55:
            dur = R.choice([45, 50, 55, 60]) * 60
            out.append({'source': 'manual', 'type': 'strength', 'name': R.choice(['Силове: верх', 'Силове: спина і плечі', 'Силове: все тіло без ніг']),
                        'h': 20, 'dur': dur, 'avg': R.randint(102, 115), 'max': R.randint(130, 145), 'kcal': round(dur / 60 * 5.5)})
        if wd == 5 and R.random() < 0.7:
            dur = R.randint(50, 95) * 60
            out.append({'source': 'strava', 'type': 'walk', 'name': R.choice(['Прогулянка парком', 'Ранкова прогулянка', 'Набережна']),
                        'h': 9, 'dur': dur, 'dist': round(dur / 60 * 85), 'avg': R.randint(92, 104), 'max': R.randint(112, 122),
                        'kcal': round(dur / 60 * 4)})
        if wd == 6 and R.random() < 0.45:
            dur = R.randint(70, 140) * 60
            out.append({'source': 'strava', 'type': 'ride', 'name': R.choice(['Велосипед за містом', 'Недільна покатушка', 'До озера і назад']),
                        'h': 11, 'dur': dur, 'dist': round(dur / 60 * R.randint(250, 360)), 'elev': R.randint(60, 260),
                        'avg': R.randint(120, 136), 'max': R.randint(150, 166), 'kcal': round(dur / 60 * 7.5)})
        for a in out:
            a.setdefault('d', d)
        d += timedelta(days=1)
    # старіша історія зі Strava (як після імпорту архіву)
    # три роки до цього: сезонно (літо велосипед і гори, зима басейн і зал), 2-3 тренування на тиждень
    old = date(2023, 5, 28)
    for i in range(150):
        od = old + timedelta(days=i * 6 + R.randint(0, 4))
        if od >= start:
            break
        summer = od.month in (5, 6, 7, 8, 9)
        t = R.choice(['ride', 'ride', 'walk', 'hike', 'swim'] if summer else ['swim', 'swim', 'walk', 'strength', 'strength'])
        dur = R.randint(40, 150) * 60
        out.append({'source': 'manual' if t == 'strength' else 'strava', 'type': t,
                    'name': {'ride': 'Велосипед', 'walk': 'Прогулянка', 'swim': 'Басейн', 'hike': 'Похід у Карпатах', 'strength': 'Силове'}[t],
                    'h': R.randint(8, 18), 'dur': dur, 'd': od,
                    'dist': None if t == 'strength' else round(dur / 60 * {'ride': R.randint(250, 370), 'walk': R.randint(75, 95), 'swim': 25, 'hike': R.randint(45, 70)}[t]),
                    'elev': R.randint(20, 900) if t in ('ride', 'hike') else None,
                    'avg': R.randint(100, 140), 'max': R.randint(130, 170), 'kcal': round(dur / 60 * 6)})
    res = []
    for n, a in enumerate(out):
        res.append({
            'source': a['source'], 'id': f"{a['source']}:demo-{n + 1}", 'type': a['type'], 'name': a['name'],
            'start_at': iso(a['d'], a['h'], R.choice([0, 10, 20, 30, 40])), 'duration_s': a['dur'],
            'distance_m': a.get('dist'), 'elevation_m': a.get('elev'), 'avg_hr': a.get('avg'), 'max_hr': a.get('max'),
            'kcal': a.get('kcal'), 'note': None,
        })
    res.sort(key=lambda x: x['start_at'], reverse=True)
    return res


def days(activities):
    by_day = {}
    for a in activities:
        by_day.setdefault(a['start_at'][:10], []).append(a)
    out = []
    start = ANCHOR - timedelta(days=DAYS - 1)
    rhr0, hrv0 = 70.0, 44.0
    for i in range(DAYS):
        d = start + timedelta(days=i)
        k = i / DAYS
        wd = d.weekday()
        if R.random() < 0.04 and d != ANCHOR:  # годинник лежав на зарядці весь день
            out.append({'d': d.isoformat(), 'steps': R.randint(800, 2500), 'kcal': None, 'ex': None, 'daylight': None, 'rhr': None,
                        'hrv': None, 'hr_avg': None, 'hr_max': None, 'hr_min': None, 'resp': None, 'points': R.randint(5, 12)})
            continue
        base = 5200 + 3200 * k + (2600 if wd >= 5 else 0)
        steps = max(1500, round(R.gauss(base, 2100)))
        day_acts = [a for a in activities if a['start_at'][:10] == d.isoformat()]
        ex = max(0, round(R.gauss(14 + 10 * k, 8))) + sum(round(a['duration_s'] / 60 * 0.8) for a in day_acts)
        kcal = round(steps * 0.042 + ex * 4.2 + R.gauss(60, 25))
        rhr = round(rhr0 - 4 * k + R.gauss(0, 2.2))
        hrv = round(hrv0 + 9 * k + R.gauss(0, 6))
        hmax = max([R.randint(108, 128)] + [a['max_hr'] for a in day_acts if a['max_hr']])
        partial = d == ANCHOR
        if partial:  # сьогодні ще не закінчилось
            steps, ex, kcal = round(steps * 0.55), round(ex * 0.4), round(kcal * 0.5)
        out.append({'d': d.isoformat(), 'steps': steps, 'kcal': kcal, 'ex': ex,
                    'daylight': max(0, round(R.gauss(28 if wd >= 5 else 14, 10))), 'rhr': rhr, 'hrv': hrv,
                    'hr_avg': round(rhr + 12 + R.gauss(0, 3)), 'hr_max': hmax, 'hr_min': rhr - R.randint(4, 9),
                    'resp': round(R.gauss(14.6, 0.5), 1), 'points': R.randint(220, 1400) if partial else R.randint(120, 190)})
    return out


def weeks(day_rows, activities):
    out = {}
    for r in day_rows:
        d = date.fromisoformat(r['d'])
        w = (d - timedelta(days=d.weekday())).isoformat()
        x = out.setdefault(w, {'w': w, 'days_data': 0, 'steps': 0, 'kcal': 0, 'ex': 0, 'days_8k': 0, 'acts': 0, 'strength': 0, '_s': []})
        x['days_data'] += 1
        x['steps'] += r['steps'] or 0
        x['kcal'] += r['kcal'] or 0
        x['ex'] += r['ex'] or 0
        x['days_8k'] += 1 if (r['steps'] or 0) >= 8000 else 0
        x['_s'].append(r['steps'] or 0)
    for a in activities:
        d = date.fromisoformat(a['start_at'][:10])
        w = (d - timedelta(days=d.weekday())).isoformat()
        if w in out:
            out[w]['acts'] += 1
            out[w]['strength'] += 1 if a['type'] == 'strength' else 0
    res = []
    for w in sorted(out):
        x = out[w]
        x['steps_avg'] = round(sum(x['_s']) / len(x['_s']))
        del x['_s']
        res.append(x)
    return res


def peaks(day_rows):
    zones = [0, 0, 0, 0, 0]
    below = 0
    hours = 0
    for r in day_rows[-30:]:
        if r['hr_avg'] is None:
            continue
        for h in range(R.randint(14, 17)):
            hours += 1
            mx = R.gauss(96, 14)
            if h == 0:
                mx = r['hr_max']
            z = math.floor(mx / HRMAX * 10) - 5
            if z < 0:
                below += 1
            else:
                zones[min(z, 4)] += 1
    return {'days': 30, 'hours': hours, 'below': below,
            'zones': [{'z': i + 1, 'from': round(HRMAX * (0.5 + i / 10)), 'hours': zones[i]} for i in range(5)]}


# ---------- вигадані треки й вправи для details ----------
HOME = {'ride': (49.842, 24.031), 'walk': (49.835, 24.045), 'hike': (48.160, 24.500), 'run': (49.842, 24.031)}
EXERCISES = [('Жим штанги лежачи', 'Груди', 60, 8), ('Жим гантелей на похилій лаві', 'Груди', 22, 10), ('Тяга верхнього блока', 'Спина', 55, 10),
             ('Тяга горизонтального блока', 'Спина', 50, 12), ('Підтягування', 'Спина', None, 8), ('Жим гантелей над головою', 'Плечі', 14, 12),
             ('Розведення на задню дельту', 'Плечі', 20, 15), ('Згинання рук з гантелями', 'Руки', 12, 12), ('Розгинання на блоці', 'Руки', 25, 12)]


def track(kind, dist_m, seed):
    rr = random.Random(seed)
    lat0, lon0 = HOME.get(kind, HOME['ride'])
    lat0 += rr.uniform(-0.04, 0.04)
    lon0 += rr.uniform(-0.06, 0.06)
    r = dist_m / (2 * math.pi)
    n = max(40, int(dist_m / 40))
    ph = [rr.uniform(0, 6.28) for _ in range(3)]
    amp = [rr.uniform(0.15, 0.35), rr.uniform(0.05, 0.15), rr.uniform(0.02, 0.08)]
    sx = rr.uniform(0.6, 1.4)
    pts = []
    for i in range(n + 1):
        t = 2 * math.pi * i / n
        k = 1 + sum(a * math.sin((j + 2) * t + p) for j, (a, p) in enumerate(zip(amp, ph)))
        dx, dy = r * k * math.cos(t) * sx, r * k * math.sin(t) / sx
        pts.append((lat0 + dy / 110540, lon0 + (dx - r * sx) / (111320 * math.cos(math.radians(lat0)))))
    return pts


def hav(a, b):
    rad = math.radians
    h = math.sin(rad(b[0] - a[0]) / 2) ** 2 + math.cos(rad(a[0])) * math.cos(rad(b[0])) * math.sin(rad(b[1] - a[1]) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def series_for(a, pts, seed):
    rr = random.Random(seed)
    dur, avg = a['duration_s'], a['avg_hr'] or 120
    base = 280 if a['type'] == 'hike' else 300
    if pts:
        cum = [0.0]
        for p, q in zip(pts, pts[1:]):
            cum.append(cum[-1] + hav(p, q))
        total = cum[-1] or 1
    out = []
    steps = 120
    for i in range(1, steps + 1):
        f = i / steps
        sec = round(dur * f)
        km = round((a['distance_m'] or 0) * f / 1000, 3) if a['distance_m'] else None
        alt = round(base + (a['elevation_m'] or 30) * 0.5 * (1 - math.cos(2 * math.pi * f * (1.5 if a['type'] == 'hike' else 2)))) if pts else None
        hr = round(avg - 12 * math.exp(-f * 12) + 6 * math.sin(f * 17) + rr.uniform(-3, 3))
        spd = round(a['distance_m'] / dur * 3.6 * (1 + 0.12 * math.sin(f * 23) + rr.uniform(-0.05, 0.05)), 1) if a['distance_m'] else None
        out.append([sec, km, alt, hr, spd])
    return out


def details(activities):
    routes, exercises, series, full = [], [], [], {}
    for n, a in enumerate(activities):
        seed = 1000 + n
        pts = track(a['type'], a['distance_m'], seed) if a['type'] in HOME and a['distance_m'] else []
        ser = series_for(a, pts, seed) if a['avg_hr'] else []
        data = {}
        if a['type'] == 'strength':
            rr = random.Random(seed)
            ex = []
            for name, g, kg, reps in rr.sample(EXERCISES, 5):
                k = None if kg is None else kg + rr.choice([-5, 0, 0, 5]) * (1 if kg > 20 else 0.4)
                ex.append({'n': name, 'g': g, 'raw': name, 'sets': [[k, reps + rr.randint(-2, 2)] for _ in range(rr.choice([3, 3, 4]))]})
            data['exercises'] = ex
            exercises.append({'id': a['id'], 'start_at': a['start_at'], 'ex': ex})
        if pts:
            prev = [[round(p[0], 5), round(p[1], 5)] for p in pts[::4]] + [[round(pts[-1][0], 5), round(pts[-1][1], 5)]]
            routes.append({'id': a['id'], 'type': a['type'], 'start_at': a['start_at'], 'distance_m': a['distance_m'],
                           'duration_s': a['duration_s'], 'elevation_m': a['elevation_m'], 'p': [prev]})
        if a['start_at'][:10] < (ANCHOR - timedelta(days=DAYS)).isoformat():
            continue  # стара історія: лише маршрут на мапі «усі покатушки», без повної картки (щоб файл не важив мегабайти)
        if len(ser) > 2:
            series.append(a['id'])
        full[a['id']] = {**a, 'data': data, 'points': [[round(p[0], 5), round(p[1], 5), None] for p in pts[::3] + pts[-1:]],
                         'series': ser}
    return {'routes': routes, 'exercises': exercises, 'series': series, 'acts': full, 'generated_at': iso(ANCHOR, 18, 45)}


def main():
    a = acts()
    d = days(a)
    data = {
        'today': ANCHOR.isoformat(),
        'since': d[0]['d'],
        'data_until': iso(ANCHOR, 18, 40),
        'goals': {'steps': 8000, 'strength_per_week': [2, 3], 'hr_max': HRMAX, 'note': 'Після травми ноги не бігати, ходити можна'},
        'days': d,
        'peaks': peaks(d),
        'weeks': weeks(d, a),
        'activities': a,
        'sources': {'strava': sum(1 for x in a if x['source'] == 'strava'),
                    'strava_last': max((x['start_at'] for x in a if x['source'] == 'strava'), default=None),
                    'manual': sum(1 for x in a if x['source'] == 'manual'), 'watch_workouts': 0},
        'generated_at': iso(ANCHOR, 18, 45),
        'details': details(a),
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{OUT}: {len(d)} днів, {len(a)} тренувань')


if __name__ == '__main__':
    main()
