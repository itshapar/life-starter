#!/usr/bin/env python3
"""Вигадані дані для розділу «Світло» у демо: dashboard/demo/power.json у форматі power_overview().

  python3 -I tools/demo_power.py

Відключення, графіки й показання станції вигадані, детерміновано (random.Random(37)).
Взимку і з жовтня відключення за графіком (дві-три черги на день), навесні й улітку рідко.
ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати, події пізніше за «зараз» розділ ховає).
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
START = date(2026, 1, 23)
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'power.json'
R = random.Random(37)
LOCAL_TZ = timezone(timedelta(hours=2))  # демо не точне до літнього часу, цього досить


def heavy(d):
    return d < date(2026, 3, 1) or d >= date(2026, 10, 5)


def slots_for(d):
    """Графік групи на день: 2-3 проміжки по 3,5-4,5 год."""
    if not heavy(d):
        return []
    start = R.choice([0, 1, 2, 3])
    out = []
    h = start * 60
    while h < 24 * 60 and len(out) < 3:
        ln = R.choice([210, 240, 270])
        a, b = h, min(h + ln, 24 * 60)
        out.append((a, b))
        h = b + R.choice([300, 360, 420, 480])
    return out


def hm(m):
    return '24:00' if m >= 1440 else f'{m // 60:02d}:{m % 60:02d}'


def at(d, minute):
    return datetime(d.year, d.month, d.day, tzinfo=LOCAL_TZ) + timedelta(minutes=minute)


events, schedule = [], []
d = START
while d <= ANCHOR:
    sl = slots_for(d)
    if sl:
        schedule.append({'d': d.isoformat(), 'g': '4.1', 's': [{'from': hm(a), 'to': hm(b)} for a, b in sl], 'v': R.choice([1, 1, 1, 2])})
    outs = []
    for a, b in sl:
        if R.random() < 0.08:  # графік є, а світло не вимкнули
            continue
        outs.append((max(0, a + R.randint(-4, 12)), min(1439, b + R.randint(-25, 30))))
    if not heavy(d) and R.random() < 0.06:  # рідкісна аварія
        a = R.randint(8 * 60, 21 * 60)
        outs.append((a, min(1439, a + R.randint(25, 200))))
    for a, b in sorted(outs):
        events.append(['off', at(d, a), None])
        events.append(['on', at(d, b), None])
    d += timedelta(days=1)

# «було N хв» у Світлобота = скільки тривав попередній стан
for i, e in enumerate(events):
    if i:
        e[2] = round((e[1] - events[i - 1][1]).total_seconds() / 60)

# станція: показання кожні 5 хв, ємність 1024 Вт·год; симуляція за 90 днів дає денні підсумки (bluetti_days),
# а самих показань у файлі лише за останні 7 днів, як віддає power_overview()
bluetti, bdays = [], {}
offs = [(events[i][1], events[i + 1][1]) for i in range(0, len(events) - 1, 2)]
sim0 = datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, tzinfo=LOCAL_TZ) - timedelta(days=89)
keep = datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, tzinfo=LOCAL_TZ) - timedelta(days=6)
t = sim0
end = datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, 23, 55, tzinfo=LOCAL_TZ)
soc = 100.0
oi = 0
prev = None
while t <= end:
    while oi < len(offs) and offs[oi][1] <= t:
        oi += 1
    dark = oi < len(offs) and offs[oi][0] <= t < offs[oi][1]
    night = t.hour < 7 or t.hour >= 23
    base = R.randint(25, 45) if night else R.randint(40, 120)  # роутер і ноутбук, удень ще монітор
    if dark:
        out = base
        soc = max(3.0, soc - out * 5 / 60 / 1024 * 100)
        grid = 0
    else:
        out = base  # зі світлом пристрої живляться наскрізь
        grid = out + (R.randint(380, 520) if soc < 99.5 else 0)
        soc = min(100.0, soc + (grid - out) * 5 / 60 / 1024 * 100 * 0.9)
    left = round(soc / 100 * 1024 / out * 60) if out and not grid else None
    s_ = round(soc)
    if t >= keep:
        bluetti.append([t.isoformat(), s_, grid, out, left, True])
    d = t.date().isoformat()
    x = bdays.setdefault(d, dict(n=0, cov=0, out=0.0, grid=0.0, bmin=0, bwh=0.0, dis=0, chg=0, smin=s_, smax=s_, peak=0))
    x['n'] += 1; x['cov'] += 5; x['out'] += out * 5 / 60; x['grid'] += grid * 5 / 60
    if grid == 0 and out > 0:
        x['bmin'] += 5; x['bwh'] += out * 5 / 60
    if prev is not None and prev[0] == d:
        if s_ < prev[1]: x['dis'] += prev[1] - s_
        if s_ > prev[1]: x['chg'] += s_ - prev[1]
    x['smin'] = min(x['smin'], s_); x['smax'] = max(x['smax'], s_); x['peak'] = max(x['peak'], out)
    prev = (d, s_)
    t += timedelta(minutes=5)
bluetti_days = [[d, x['n'], x['cov'], round(x['out'], 1), round(x['grid'], 1), x['bmin'], round(x['bwh'], 1), x['dis'], x['chg'],
                 x['smin'], x['smax'], round(x['bwh'] / x['bmin'] * 60) if x['bmin'] else None, x['peak']] for d, x in sorted(bdays.items())]

# графік на завтра: його канал публікує звечора, тож у демо він теж уже є
_sl = slots_for(ANCHOR + timedelta(days=1))
if _sl:
    schedule.append({'d': (ANCHOR + timedelta(days=1)).isoformat(), 'g': '4.1', 's': [{'from': hm(a), 'to': hm(b)} for a, b in _sl], 'v': 1})

data = {
    'now': datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, 12, 0, tzinfo=LOCAL_TZ).isoformat(),
    'today': ANCHOR.isoformat(),
    'channel': None,
    'group': '4.1',
    'events': [[k, a.isoformat(), p] for k, a, p in events],
    'schedule': schedule,
    'bluetti': bluetti,
    'bluetti_days': bluetti_days,
    'bluetti_since': sim0.isoformat(),
    'sync': datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, 11, 55, tzinfo=LOCAL_TZ).isoformat(),
}
OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
print(f'{OUT.name}: {len(events)} подій, {len(schedule)} днів графіка, {len(bluetti)} показань, {len(bluetti_days)} днів станції, {OUT.stat().st_size // 1024} КБ')
