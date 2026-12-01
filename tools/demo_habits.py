#!/usr/bin/env python3
"""Вигадані дані для розділу «Звички» у демо: dashboard/demo/habits.json у форматі habits_overview().

  python3 -I tools/demo_habits.py

Усе вигадане, детерміновано (random.Random(42)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
45 днів: сон поступово зсувається раніше, ноутбук закривається частіше, відео й фастфуду менше.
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
DAYS = 120
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'habits.json'
R = random.Random(42)

HABITS = [
    ('wake_early', 'Встав рано', 'good', 'auto', {'type': 'wake_before', 'at': '08:00'},
     'Прокинувся до 08:00: кінець сну з годинника, а без годинника час з ранкового чек-іну.'),
    ('bed_ontime', 'Ліг вчасно', 'good', 'auto', {'type': 'bed_before', 'at': '23:30'},
     'Заснув до 23:30 (перший крок, далі зсув по 15 хв до 23:00). Рахується вечір цього дня, тобто ніч на наступний.'),
    ('laptop', 'Ноутбук закрито до 23:00', 'good', 'auto', {'type': 'laptop', 'grace_min': 5},
     'Mac після 23:00 не довше 5 хв.'),
    ('steps', '8 000 кроків', 'good', 'auto', {'type': 'steps', 'min': 8000, 'min_hours': 10}, None),
    ('exercise', 'Вправи 30 хв', 'good', 'auto', {'type': 'exercise', 'min': 30, 'min_hours': 10},
     'Хвилини вправ з годинника.'),
    ('protein', 'Білок у нормі', 'good', 'auto', {'type': 'protein', 'pct': 0.9, 'target': 150, 'min_meals': 3},
     'Не менше 90% денної норми білка; день без 3 записів їжі не рахується.'),
    ('kcal_ok', 'Калорії в нормі', 'good', 'auto',
     {'type': 'kcal_ok', 'min_pct': 0.75, 'max_pct': 1.05, 'target': 2000, 'min_meals': 3},
     'Від 75% до 105% норми ккал; день без щонайменше 3 записів їжі не рахується.'),
    ('zaryadka', 'Зарядка', 'good', 'manual', {'type': 'checkin', 'field': 'exercise'},
     'З чек-іну чи з відмітки в боті.'),
    ('meditation', 'Медитація', 'good', 'manual',
     {'type': 'checkin', 'field': 'meditation', 'metric': 'mindful_minutes', 'metric_min': 5},
     'З чек-іну, з відмітки в боті чи з хвилин усвідомленості годинника, якщо вони колись прийдуть.'),
    ('mealprep', 'Мілпреп цього тижня', 'good', 'auto', {'type': 'mealprep', 'min_servings': 3, 'deadline_days': 1},
     "Тиждень із суботи по п'ятницю: партія мілпрепу (від 3 порцій) чи відмітка в чек-іні. До неділі включно ще можна."),
    ('wake_late', 'Встав пізно', 'bad', 'auto', {'type': 'wake_after', 'at': '09:30'}, 'Прокинувся після 09:30.'),
    ('bed_late', 'Ліг після 00:30', 'bad', 'auto', {'type': 'bed_after', 'at': '00:30'}, None),
    ('phone_late', 'Телефон після 23:00 понад 30 хв', 'bad', 'auto', {'type': 'phone_late', 'min': 30},
     'iPhone після 23:00. Дані iPhone доїжджають через Mac із запізненням до доби.'),
    ('video', 'Відео й соцмережі понад 1,5 год', 'bad', 'auto', {'type': 'apps_over', 'min': 90},
     'TikTok, YouTube, Instagram, Facebook, Threads разом на iPhone і Mac (сайти браузера).'),
    ('fastfood', 'Фастфуд чи доставка', 'bad', 'auto', {'type': 'spend', 'min_uah': 100},
     'Витрата фастфуду чи доставки їжі від 100 грн (кав\'ярні не рахуються).'),
    ('overeat', 'Переїв', 'bad', 'auto', {'type': 'overeat', 'over_pct': 0.15, 'target': 2000, 'min_meals': 1},
     'Калорій понад норму на 15%.'),
]
KIND = {h[0]: h[2] for h in HABITS}


def hm(m: int) -> str:
    m %= 1440
    return f'{m // 60:02d}:{m % 60:02d}'


def dur(minutes: int) -> str:
    return f'{minutes // 60} год {minutes % 60} хв'.replace(' 0 хв', '') if minutes >= 60 else f'{minutes} хв'


def num(n: int) -> str:
    return f'{n:,}'.replace(',', ' ')


def chance(p: float) -> bool:
    return R.random() < p


def build():
    start = ANCHOR - timedelta(days=DAYS - 1)
    days = [start + timedelta(days=i) for i in range(DAYS)]
    cells = {k: [] for k, *_ in HABITS}
    # мілпреп: у які тижні був (тиждень сб-пт), і в який день
    preps = set()
    for i, d in enumerate(days):
        if d.weekday() == 5:  # субота
            p = i / (DAYS - 1)
            if chance(0.35 + 0.5 * p):
                preps.add(d if chance(0.6) else d + timedelta(days=1))

    for i, d in enumerate(days):
        p = i / (DAYS - 1)            # 0 на старті, 1 сьогодні
        today = d == ANCHOR
        weekend = d.weekday() >= 5
        watch = chance(0.92)           # годинник на руці вночі

        # сон: заснув (хвилини від 05:00), прокинувся
        bed_lm = int(19 * 60 + 40 - 75 * p + R.gauss(0, 38) + (35 if weekend else 0))  # 19:40 від 05:00 = 00:40
        wake = int(8 * 60 + 55 - 70 * p + R.gauss(0, 32) + (55 if weekend else 0))
        bed = hm(bed_lm + 300)
        if today:
            cells['bed_ontime'].append({'p': True})
            cells['bed_late'].append({'p': True})
        elif watch:
            cells['bed_ontime'].append({'v': bed_lm < 18 * 60 + 30, 't': f'заснув о {bed}', 's': 'auto'})
            cells['bed_late'].append({'v': bed_lm > 19 * 60 + 30, 't': f'заснув о {bed}', 's': 'auto'})
        else:
            cells['bed_ontime'].append({})
            cells['bed_late'].append({})
        wsrc = 'auto' if watch or today else ('checkin' if chance(0.5) else None)
        if wsrc:
            cells['wake_early'].append({'v': wake < 480, 't': f'прокинувся о {hm(wake)}', 's': wsrc})
            cells['wake_late'].append({'v': wake > 570, 't': f'прокинувся о {hm(wake)}', 's': wsrc})
        else:
            cells['wake_early'].append({})
            cells['wake_late'].append({})

        # ноутбук і телефон після 23:00
        late_mac = max(0, int(R.gauss(55 - 60 * p, 35)))
        if today:
            cells['laptop'].append({'p': True, 't': f'ноутбук до {hm(17 * 60 + 40 + R.randint(0, 50))}', 's': 'auto'})
        else:
            last = 23 * 60 + late_mac if late_mac else 21 * 60 + R.randint(0, 110)
            t = f'ноутбук до {hm(last)}' + (f', після 23:00 {dur(late_mac)}' if late_mac >= 1 else '')
            cells['laptop'].append({'v': late_mac <= 5, 't': t, 's': 'auto'})
        late_ph = max(0, int(R.gauss(50 - 30 * p, 25)))
        if i >= DAYS - 2:  # iPhone доїжджає із запізненням
            cells['phone_late'].append({'p': True} if not today else {'p': True, 't': 'телефон до 18:05', 's': 'auto'})
        else:
            cells['phone_late'].append({'v': late_ph > 30, 's': 'auto',
                                        't': f'телефон до {hm(23 * 60 + late_ph)}' + (f', після 23:00 {dur(late_ph)}' if late_ph else '')})

        # відео й соцмережі
        tiktok = max(5, int(R.gauss(95 - 45 * p, 30)))
        yt = max(0, int(R.gauss(25, 15)))
        ig = max(0, int(R.gauss(12, 8)))
        total = tiktok + yt + ig
        parts = sorted([('TikTok', tiktok), ('YouTube', yt), ('Instagram', ig)], key=lambda x: -x[1])
        det = f'{dur(total)}: ' + ', '.join(f'{n} {dur(m)}' for n, m in parts if m >= 1)
        if i >= DAYS - 2 and total <= 90:
            cells['video'].append({'p': True, 't': det, 's': 'auto'})
        else:
            cells['video'].append({'v': total > 90, 't': det, 's': 'auto'})

        # рух
        hours = 0 if not chance(0.95) else R.randint(11, 16)
        steps = int(max(1500, R.gauss(5600 + 2600 * p + (1500 if weekend else 0), 2300)))
        ex = int(max(0, R.gauss(18 + 16 * p + (12 if weekend else 0), 14)))
        if today:
            st_now = int(steps * 0.55)
            cells['steps'].append({'v': True, 't': f'{num(st_now)} кроків', 's': 'auto'} if st_now >= 8000
                                  else {'p': True, 't': f'{num(st_now)} кроків', 's': 'auto'})
            ex_now = int(ex * 0.5)
            cells['exercise'].append({'v': True, 't': f'{ex_now} хв вправ', 's': 'auto'} if ex_now >= 30
                                     else {'p': True, 't': f'{ex_now} хв вправ', 's': 'auto'})
        elif hours == 0:
            cells['steps'].append({})
            cells['exercise'].append({})
        else:
            cells['steps'].append({'v': steps >= 8000, 't': f'{num(steps)} кроків', 's': 'auto'})
            cells['exercise'].append({'v': ex >= 30, 't': f'{ex} хв вправ', 's': 'auto'})

        # їжа
        meals = R.choice([1, 2, 3, 3, 4, 4, 4, 5]) if not today else 2
        kcal = int(R.gauss(2150 - 280 * p, 330))
        prot = int(R.gauss(105 + 40 * p, 22))
        if today:
            kc, pr = int(kcal * 0.5), int(prot * 0.5)
            cells['protein'].append({'p': True, 't': f'білок {pr} з 150 г', 's': 'auto'})
            cells['kcal_ok'].append({'p': True, 't': f'{num(kc)} з 1 900 ккал', 's': 'auto'})
            cells['overeat'].append({'p': True, 't': f'{num(kc)} з 1 900 ккал', 's': 'auto'})
        elif meals < 3:
            short = f', записано лише {meals} прийом(и)'
            cells['protein'].append({'v': True, 't': f'білок {prot} з 150 г{short}', 's': 'auto'} if prot >= 135 else {'t': f'білок {prot} з 150 г{short}'})
            kc = int(kcal * meals / 4)
            cells['kcal_ok'].append({'v': False, 't': f'{num(kc)} з 1 900 ккал{short}', 's': 'auto'} if kc > 1995 else {'t': f'{num(kc)} з 1 900 ккал{short}'})
            cells['overeat'].append({'v': True, 't': f'{num(kc)} з 1 900 ккал{short}', 's': 'auto'} if kc > 2185 else {'t': f'{num(kc)} з 1 900 ккал{short}'})
        else:
            cells['protein'].append({'v': prot >= 135, 't': f'білок {prot} з 150 г', 's': 'auto'})
            cells['kcal_ok'].append({'v': 1425 <= kcal <= 1995, 't': f'{num(kcal)} з 1 900 ккал', 's': 'auto'})
            cells['overeat'].append({'v': kcal > 2185, 't': f'{num(kcal)} з 1 900 ккал', 's': 'auto'})

        # зарядка й медитація: лише з чек-іну, на старті чек-інів майже не було
        if chance(0.25 + 0.6 * p) or today:
            if today:
                cells['zaryadka'].append({'v': True, 't': 'з чек-іну: ранок', 's': 'checkin'})
            else:
                z = chance(0.35 + 0.4 * p)
                cells['zaryadka'].append({'v': z, 't': 'з чек-іну: ранок' if z else 'з чек-іну', 's': 'checkin'})
        else:
            cells['zaryadka'].append({})
        if today:
            cells['meditation'].append({'p': True})
        elif chance(0.2 + 0.5 * p):
            mv = chance(0.25 + 0.35 * p)
            if mv and chance(0.3):
                cells['meditation'].append({'v': True, 't': 'медитував 10 хв перед сном', 's': 'mark'})
            else:
                cells['meditation'].append({'v': mv, 't': 'з чек-іну', 's': 'checkin'})
        else:
            cells['meditation'].append({})

        # мілпреп за тиждень сб-пт
        ws = d - timedelta(days=(d.weekday() + 2) % 7)
        done = sorted(x for x in preps if ws <= x <= d)
        if done:
            cells['mealprep'].append({'v': True, 't': f'партія {done[0]:%d.%m}', 's': 'auto'})
        elif ws + timedelta(days=1) < ANCHOR:
            cells['mealprep'].append({'v': False, 't': 'цього тижня не було', 's': 'auto'})
        else:
            cells['mealprep'].append({'p': True, 't': 'ще є час до неділі', 's': 'auto'})

        # фастфуд і доставка
        if chance(0.32 - 0.2 * p):
            place, amt = R.choice([('Glovo', R.randint(420, 880)), ('McDonald\'s', R.randint(180, 420)),
                                   ('Bolt Food', R.randint(380, 760)), ('Домінос', R.randint(390, 640)),
                                   ('Шаурма біля дому', R.randint(160, 240))])
            cells['fastfood'].append({'v': True, 't': f'{place} {num(amt)} грн', 's': 'auto'})
        elif today:
            cells['fastfood'].append({'p': True, 's': 'auto'})
        else:
            cells['fastfood'].append({'v': False, 's': 'auto'})
        # один день власник виправив руками
        if i == DAYS - 9 and cells['fastfood'][-1].get('v'):
            cells['fastfood'][-1] = {'v': False, 't': 'обід з командою, рахувати не треба', 's': 'mark'}

    return days, cells


def stats(kind, cl, days):
    good = kind == 'good'
    cur, cur_open, best, run = 0, True, 0, 0
    k7 = y7 = k30 = y30 = 0
    for d, c in reversed(list(zip(days, cl))):
        v = c.get('v')
        if v is None:
            continue
        ok = v if good else not v
        if ok and cur_open:
            cur += 1
        elif not ok:
            cur_open = False
        if d > ANCHOR - timedelta(days=7):
            k7 += 1
            y7 += 1 if v else 0
        if d > ANCHOR - timedelta(days=30):
            k30 += 1
            y30 += 1 if v else 0
    for c in cl:
        v = c.get('v')
        if v is None:
            continue
        ok = v if good else not v
        run = run + 1 if ok else 0
        best = max(best, run)
    return {'streak': cur, 'best': best,
            'pct7': round(100 * y7 / k7) if k7 else None, 'n7': k7,
            'pct30': round(100 * y30 / k30) if k30 else None, 'n30': k30}


def main():
    days, cells = build()
    habits = []
    for key, title, kind, source, rule, note in HABITS:
        cl = cells[key]
        assert len(cl) == len(days), key
        habits.append({'key': key, 'title': title, 'kind': kind, 'source': source, 'rule': rule, 'note': note,
                       'cells': cl, **stats(kind, cl, days)})
    score = []
    for i, d in enumerate(days):
        g = sum(1 for h in habits if h['kind'] == 'good' and h['cells'][i].get('v') is True)
        b = sum(1 for h in habits if h['kind'] == 'bad' and h['cells'][i].get('v') is True)
        known = sum(1 for h in habits if h['cells'][i].get('v') is not None)
        pend = sum(1 for h in habits if h['cells'][i].get('p'))
        score.append({'d': d.isoformat(), 'good': g, 'bad': b, 'score': g - b, 'known': known, 'pending': pend})
    out = {
        'v': 1, 'today': ANCHOR.isoformat(), 'from': days[0].isoformat(), 'start': days[0].isoformat(),
        'generated_at': datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, 16, 30, tzinfo=timezone.utc).isoformat().replace('+00:00', 'Z'),
        'days': [d.isoformat() for d in days], 'habits': habits, 'score': score,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{OUT}: {len(days)} днів, {len(habits)} звичок, {OUT.stat().st_size // 1024} КБ')


if __name__ == '__main__':
    main()
