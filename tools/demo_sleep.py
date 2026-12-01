#!/usr/bin/env python3
"""Вигадані дані для розділу «Сон» у демо: dashboard/demo/sleep.json у форматі sleep_overview().

  python3 -I tools/demo_sleep.py

Усе вигадане, детерміновано (random.Random(7)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
50 днів: відбій поступово зсувається раніше, кілька ночей без годинника, денний сон, 16 вигаданих снів.
"""
import json
import math
import random
import statistics
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 120
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'sleep.json'
R = random.Random(7)
LOCAL_TZ = timezone(timedelta(hours=2))
GOAL = {'since': '2026-09-01', 'hours': 7.5, 'bedtime': '23:30:00', 'wake_time': '07:00:00', 'note': 'Демо: 7,5 год, у ліжку о 23:30.'}
START = ANCHOR - timedelta(days=DAYS - 1)
SKIP = {5, 6, 19, 33}  # ночі без годинника


def m18(dt):
    return (dt.hour * 60 + dt.minute - 1080) % 1440


def main():
    ctx = {}
    for i in range(-1, DAYS):
        d = START + timedelta(days=i)
        prog = max(0, i) / DAYS
        logged = R.random() < 0.8
        c = {'day': d.isoformat(), 'steps': int(R.gauss(6500 + 2500 * prog, 2000)),
             'daylight_min': max(0, int(R.gauss(35 + 20 * prog, 18))),
             'exercise_min': max(0, int(R.gauss(18 + 12 * prog, 12)))}
        if logged:
            caf = R.choice([80, 160, 160, 240, 320])
            c.update(meals=R.randint(3, 6), caffeine_mg=caf,
                     last_caffeine_min=R.choice([10 * 60, 11 * 60 + 30, 13 * 60, 15 * 60 + 30, 17 * 60]),
                     last_meal_min=int(R.gauss(20 * 60 + 30 - 40 * prog, 50)),
                     evening_kcal=max(0, int(R.gauss(520 - 120 * prog, 180))))
        if R.random() < 0.3 + 0.2 * prog:
            c.update(workouts=1, workout_end_min=R.choice([19 * 60, 20 * 60, 21 * 60 + 15]))
        mac = int(R.gauss(330 - 70 * prog, 40))  # хвилини від 18:00
        c.update(mac_last_min=max(120, mac), late_screen_min=max(0, int(R.gauss(45 - 35 * prog, 20))))
        ctx[d] = c

    nights, hist = [], []
    for i in range(DAYS):
        night = START + timedelta(days=i)
        if i in SKIP:
            continue
        prev = ctx[night - timedelta(days=1)]
        prog = i / DAYS
        bed = 23 * 60 + 30 + 75 - 80 * prog + R.gauss(0, 30)
        bed += 0.15 * max(0, prev.get('late_screen_min', 0))
        bed += 25 if (prev.get('last_caffeine_min') or 0) >= 15 * 60 else 0
        st = datetime.combine(night - timedelta(days=1), datetime.min.time(), LOCAL_TZ) + timedelta(minutes=bed)
        wake = 7 * 60 + 40 - 25 * prog + R.gauss(0, 25)
        en = datetime.combine(night, datetime.min.time(), LOCAL_TZ) + timedelta(minutes=wake)
        span = (en - st).total_seconds() / 3600
        awake = max(0.08, R.gauss(0.35, 0.15))
        total = span - awake
        deep = total * max(0.06, R.gauss(0.13 + 0.03 * prog, 0.03))
        rem = total * max(0.12, R.gauss(0.21, 0.03))
        core = total - deep - rem
        hrv = R.gauss(62 + 12 * prog, 11)
        hr = R.gauss(61 - 3 * prog, 2.5)
        hist.append({'night': night, 'total': total, 'start_min': m18(st), 'mid': m18(st) + span * 30})
        win7 = [h for h in hist if (night - h['night']).days < 7]
        win30 = [h for h in hist if (night - h['night']).days < 30]
        goal_bed = 330
        nights.append({
            'night': night.isoformat(), 'kind': 'night',
            'sleep_start': st.isoformat(), 'sleep_end': en.isoformat(),
            'start_local': st.strftime('%H:%M'), 'end_local': en.strftime('%H:%M'),
            'start_min': m18(st), 'end_min': m18(en), 'mid_min': round(m18(st) + span * 30),
            'total_h': round(total, 2), 'span_h': round(span, 2), 'in_bed_tracked': False, 'in_bed_h': None, 'latency_min': None,
            'efficiency': round(100 * total / span, 1),
            'deep_h': round(deep, 2), 'rem_h': round(rem, 2), 'core_h': round(core, 2), 'awake_h': round(awake, 2),
            'deep_pct': round(100 * deep / total, 1), 'rem_pct': round(100 * rem / total, 1), 'core_pct': round(100 * core / total, 1),
            'avg_hr': round(hr, 1), 'min_hr': round(hr - R.uniform(5, 9)), 'min_hr_at': f'0{R.randint(2, 5)}:{R.choice(["00", "15", "30", "45"])}',
            'hr_n': 8, 'hrv': round(hrv, 1), 'hrv_n': 4, 'resp': round(R.gauss(13.8, 0.4), 1), 'resp_n': 7,
            'goal_h': 7.5, 'debt_h': round(7.5 - total, 2), 'late_min': m18(st) - goal_bed,
            'avg7_h': round(statistics.mean(h['total'] for h in win7), 2), 'n7': len(win7),
            'avg30_h': round(statistics.mean(h['total'] for h in win30), 2), 'n30': len(win30),
            'debt7_h': round(sum(7.5 - h['total'] for h in win7), 2),
            'bed_sd7_min': round(statistics.stdev(h['start_min'] for h in win7)) if len(win7) > 1 else None,
            'jetlag_min': round(hist[-1]['mid'] - statistics.mean(h['mid'] for h in win30)),
        })
    # денний сон один раз
    nd = START + timedelta(days=27)
    nights.append({'night': nd.isoformat(), 'kind': 'nap', 'start_local': '15:10', 'end_local': '16:05', 'total_h': 0.8,
                   'span_h': 0.92, 'deep_h': 0, 'rem_h': 0, 'core_h': 0.8, 'awake_h': 0.12, 'start_min': 1270, 'end_min': 1325})

    themes = [('Квартира з зайвими кімнатами', 'strange', ['квартира', 'двері'], []),
              ('Запізнююсь на потяг', 'anxious', ['потяг', 'запізнення'], []),
              ('Гори і туман', 'good', ['гори', 'похід'], ['друг']),
              ('Іспит без підготовки', 'anxious', ['іспит', 'школа'], []),
              ('Море вночі', 'good', ['море'], ['дружина']),
              ('Старий офіс', 'neutral', ['робота', 'офіс'], ['колега']),
              ('Падіння з висоти', 'nightmare', ['висота', 'падіння'], []),
              ('Політ над містом', 'good', ['політ', 'місто'], []),
              ('Загублений телефон', 'anxious', ['телефон', 'пошук'], []),
              ('Розмова з дідусем', 'good', ['дитинство', 'дім'], ['дідусь']),
              ('Будинок без світла', 'strange', ['дім', 'темрява'], []),
              ('Похід із друзями', 'good', ['гори', 'похід'], ['друг', 'подруга']),
              ('Машина без гальм', 'nightmare', ['машина', 'дорога'], []),
              ('Нова квартира', 'neutral', ['квартира'], ['дружина']),
              ('Спортзал дитинства', 'good', ['дитинство', 'спорт'], ['тренер']),
              ('Робочий дзвінок без кінця', 'anxious', ['робота', 'дзвінок'], ['колега'])]
    days = sorted(R.sample(range(DAYS), len(themes)))
    dreams = []
    for k, (title, tone, th, ppl) in enumerate(themes):
        dday = START + timedelta(days=days[k])
        dreams.append({'id': k + 1, 'day': dday.isoformat(), 'title': title,
                       'summary': f'Вигаданий сон для демо: {title.lower()}.', 'body': None,
                       'tone': tone, 'lucid': k == 7, 'recall': 'fragments' if k % 3 == 0 else 'full',
                       'themes': th, 'people': ppl, 'source': 'telegram'})
    dreams.sort(key=lambda x: (x['day'], x['id']), reverse=True)

    checkins = []
    for i in range(DAYS):
        d = START + timedelta(days=i)
        n = next((x for x in nights if x['night'] == d.isoformat() and x['kind'] == 'night'), None)
        if R.random() < 0.75:
            base = (n['total_h'] - 6.5) if n else 0
            checkins.append({'day': d.isoformat(), 'kind': 'morning',
                             'mood': max(1, min(10, round(6.5 + base + R.gauss(0, 1)))),
                             'energy': max(1, min(10, round(6 + base + R.gauss(0, 1.2)))),
                             'sleep_quality': max(1, min(10, round(6.5 + 1.2 * base + R.gauss(0, 1)))) if n else None})

    data = {
        'today': ANCHOR.isoformat(), 'from': START.isoformat(), 'goal': GOAL,
        'status': {'day': ANCHOR.isoformat(), 'status': 'arrived'},
        'nights': sorted(nights, key=lambda x: (x['night'], x['kind'])),
        'dreams': dreams, 'checkins': checkins,
        'context': [ctx[d] for d in sorted(ctx)],
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    print(f'{OUT}: {len(nights)} ночей, {len(dreams)} снів, {len(checkins)} чек-інів')


if __name__ == '__main__':
    main()
