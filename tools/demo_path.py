#!/usr/bin/env python3
"""Демо для вкладки «Я»: вигаданий стан path_full() (ядро v2 + journey) → dashboard/demo/path.json.
Справжніх даних тут немає: якорі, сходинки й цілі як у міграції Шляху стартера,
дні, вижимки, події й ланцюжки вигадані. Шлях на ~4 місяці навколо «сьогодні» демо (дата збірки)."""
import json
import random
from datetime import date, timedelta
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

random.seed(15)
today = DEMO_TODAY
START = today - timedelta(days=29)          # шлях почався місяць тому
FINISH = START + timedelta(days=124)        # і триває ~4 місяці
ANCHORS = [
    ('bed', 'Відбій', ['Ліг до 00:30', 'Ліг до 00:00', 'Ліг до 23:30', 'Ліг до 23:00'], 2, 3),
    ('wake', 'Ранок', ['Встав до 8:00 і 10 хв руху', 'Встав до 7:30 і 10 хв руху', 'Встав до 7:00 і 10 хв руху'], 1, 2),
    ('fuel', 'Паливо', ['Записав їжу (3+ прийоми)', 'Їжа записана, білок 110 г', 'Їжа записана, білок 130 г', 'Їжа записана, білок 150 г'], 1, 4),
]


def week(seed):
    out = []
    for i in range(6, -1, -1):
        d = today - timedelta(days=i)
        w = {'d': d.isoformat()}
        if i == 0:
            w['p'] = True
        else:
            w['v'] = (d.toordinal() + seed) % 3 != 0
        out.append(w)
    return out


def journey(today, start, finish, hist_all):
    """Вигаданий journey у формі path_journey(): дні з вижимкою, цілі, досягнення, майбутнє."""
    rnd = random.Random(31)
    by = {h['d']: h for h in hist_all}
    days = []
    d = start
    while d <= today:
        h = by.get(d.isoformat(), {'s': 'nodata'})
        x = {'d': d.isoformat(), 's': h.get('s')}
        for k in ('m', 'a'):
            if h.get(k) is not None:
                x[k] = h[k]
        if h.get('s') != 'nodata' or rnd.random() < 0.3:
            bed = rnd.choice(['23:20', '23:45', '00:10', '00:25', '00:50', '01:20'])
            x.update(bed=bed, sleep=round(rnd.uniform(5.6, 8.1), 1), wake=rnd.choice(['07:10', '07:35', '07:55', '08:20', '08:45']))
            x['steps'] = rnd.randint(2800, 12500)
            x['ex'] = rnd.randint(4, 55)
            if x['ex'] >= 30:
                x['wk'] = True
                x['sport'] = rnd.choice(['Силове 48 хв', 'Сквош 55 хв', 'Йога 35 хв'])
            if rnd.random() < 0.7:
                x.update(kcal=rnd.randint(1500, 2300), protein=rnd.randint(70, 160), meals=rnd.randint(2, 5))
            if rnd.random() < 0.35:
                x['mood'] = rnd.randint(4, 9)
            if rnd.random() < 0.2:
                x['note'] = rnd.choice(['Довгий робочий день, ввечері прогулянка з собакою', 'Виспався, легко встав',
                                        'Багато дзвінків, їв на ходу', 'Вечір без ноутбука, читав'])
        if d.weekday() == 5 and rnd.random() < 0.6:
            x['mp'] = 'Курка з рисом, суп'
        if d.weekday() in (0, 3) and rnd.random() < 0.7:
            x['w'] = round(83.6 - (d - start).days * 0.06 + rnd.uniform(-0.3, 0.3), 1)
        if rnd.random() < 0.12:
            x['ec'] = 1
            x['steps_t'] = rnd.choice(['Відео про сон: сценарій готовий', 'Розмовне відео: знято', 'Відео про Джарвіса: змонтовано'])
        if rnd.random() < 0.1:
            x['ee'] = 1
            x['steps_t'] = (x.get('steps_t', '') + '; ' if x.get('steps_t') else '') + 'Урок 3: урок записано'
        if d == start + timedelta(days=12):
            x['vid'] = True
        if d.isoformat().endswith('-11-07'):
            x['ev'] = 'День народження друга'
        days.append(x)
        d += timedelta(days=1)

    w0 = start + timedelta(days=(7 - start.weekday()) % 7)
    wc = today - timedelta(days=today.weekday())
    weeks_n = (wc - w0).days // 7 + 1

    def weeks(quota, got_fn):
        out = []
        for i in range(weeks_n):
            w = w0 + timedelta(days=7 * i)
            g = got_fn(w, i)
            out.append({'w': w.isoformat(), 'got': g, 'need': quota, 'ok': g >= quota})
        return out

    def cnt(w, key):
        return sum(1 for x in days if w.isoformat() <= x['d'] <= (w + timedelta(days=6)).isoformat() and x.get(key))

    def ms(items, total, pace):
        out = []
        for n, t in items:
            m = {'n': n, 't': t}
            if total >= n:
                m['on'] = (start + timedelta(days=min((today - start).days, n * 3))).isoformat()
            else:
                m['plan'] = (today + timedelta(days=7 * -(-(n - total) // pace))).isoformat()
            out.append(m)
        return out

    steps_total = sum(1 for x in days if x.get('steps', 0) >= 8000)
    sport_total = sum(1 for x in days if x.get('wk'))
    goals = [
        {'key': 'steps', 'title': 'Кроки', 'quota': 5, 'quota_t': '8 000 кроків у 5 з 7 днів', 'unit_t': 'днів по 8 000', 'total': steps_total,
         'weeks': weeks(5, lambda w, i: sum(1 for x in days if w.isoformat() <= x['d'] <= (w + timedelta(days=6)).isoformat() and x.get('steps', 0) >= 8000)),
         'milestones': ms([(1, 'Перший день 8 000'), (10, '10 днів по 8 000'), (30, '30 днів по 8 000'), (60, '60 днів по 8 000')], steps_total, 5)},
        {'key': 'sport', 'title': 'Спорт', 'quota': 2, 'quota_t': '2 тренування по 30+ хв', 'unit_t': 'тренувань', 'total': sport_total,
         'weeks': weeks(2, lambda w, i: cnt(w, 'wk')),
         'milestones': ms([(10, '10 тренувань'), (25, '25 тренувань'), (50, '50 тренувань')], sport_total, 2)},
        {'key': 'weight', 'title': 'Вага', 'quota': 1, 'quota_t': '2 зважування, середнє нижче минулого тижня', 'unit_t': 'кг', 'total': 82.6,
         'weeks': [{'w': (w0 + timedelta(days=7 * i)).isoformat(), 'got': 2, 'need': 2, 'avg': round(83.4 - 0.4 * i, 1),
                    'ok': i > 0, **({'prev': round(83.4 - 0.4 * (i - 1), 1)} if i else {})} for i in range(weeks_n)],
         'milestones': [{'kg': 81.5, 't': '81,5 кг', 'plan': (today + timedelta(days=21)).isoformat()},
                        {'kg': 79.5, 't': '79,5 кг', 'plan': (today + timedelta(days=49)).isoformat()},
                        {'kg': 77.5, 't': '77,5 кг', 'plan': (today + timedelta(days=91)).isoformat()},
                        {'kg': 75.5, 't': '75,5 кг', 'plan': (today + timedelta(days=133)).isoformat()}]},
        {'key': 'content', 'title': 'Контент', 'quota': 1, 'quota_t': '1 крок по відео: сценарій, зйомка, монтаж, вихід', 'unit_t': 'відео', 'total': 1,
         'weeks': weeks(1, lambda w, i: cnt(w, 'ec') + cnt(w, 'vid')),
         'milestones': ms([(1, 'Перше відео після паузи'), (4, '4 відео'), (10, '10 відео')], 1, 0.25)},
        {'key': 'course', 'title': 'Курс', 'quota': 1, 'quota_t': '1 урок рушив на етап', 'unit_t': 'уроків записано', 'total': 2,
         'weeks': weeks(1, lambda w, i: cnt(w, 'ee')),
         'milestones': ms([(5, '5 уроків записано'), (10, '10 уроків записано'), (20, '20 уроків записано')], 2, 0.5)},
        {'key': 'mealprep', 'title': 'Мілпреп', 'quota': 1, 'quota_t': '1 мілпреп на тиждень', 'unit_t': 'тижнів з мілпрепом', 'total': 2,
         'weeks': weeks(1, lambda w, i: cnt(w, 'mp')),
         'milestones': ms([(4, '4 тижні мілпрепу'), (8, '8 тижнів мілпрепу'), (16, '16 тижнів мілпрепу')], 2, 1)},
    ]
    for g in goals:
        g['week'] = g['weeks'][-1] if g['weeks'] else None
        g['next'] = next((m for m in g['milestones'] if 'on' not in m), None)
    goals[3]['suggest'] = 'down'

    fut = []
    for g in goals:
        for m in g['milestones']:
            if 'plan' in m and today.isoformat() < m['plan'] <= finish.isoformat():
                fut.append({'d': m['plan'], 't': m['t'], 'k': 'goal', 'g': g['key']})
    def nxt(m, d):  # найближча така календарна дата, не раніше за сьогодні
        x = date(today.year, m, d)
        return x if x >= today else date(today.year + 1, m, d)
    rel = lambda n: (today + timedelta(days=n)).isoformat()
    events = [(rel(5), 'Похід у гори', 'trip', rel(6)), (rel(12), 'Корпоратив', 'event', None),
              (rel(19), 'Дедлайн: перший модуль курсу', 'deadline', None),
              (nxt(12, 25).isoformat(), 'Різдво', 'holiday', None), (nxt(12, 31).isoformat(), 'Новорічна ніч', 'holiday', None),
              (nxt(1, 1).isoformat(), 'Новий рік', 'holiday', None), (nxt(3, 8).isoformat(), '8 березня', 'holiday', None),
              (rel(45), 'Відпустка в горах', 'trip', rel(51)), (rel(72), 'Концерт', 'event', None),
              (finish.isoformat(), 'День народження', 'birthday', None)]
    for dd, t, k, e in events:
        if today.isoformat() < dd <= finish.isoformat():
            ev = {'d': dd, 't': t, 'k': k}
            if k == 'holiday':
                ev['fixed'] = True  # календарна дата: дашборд її не зсуває
            if e:
                ev['e'] = e
            fut.append(ev)
    fut.sort(key=lambda x: (x['d'], x['k'] == 'goal'))

    ach = [('perfect', 'Повний день', 'усі три якорі за день', 3), ('bed2300', 'Ніч до 23:00', 'уперше ліг до 23:00', 8),
           ('steps', 'Перші 8 000', 'день з 8 000 кроків', 1), ('streak7', 'Серія 7', '7 днів серії', 11),
           ('video1', 'Відео після паузи', 'перше після паузи', 12), ('bedweek', 'Тиждень до 00:00', '7 ночей поспіль ліг до півночі', None),
           ('streak30', 'Серія 30', '30 днів серії', None), ('streak100', 'Серія 100', '100 днів серії', None),
           ('sport10', '10 тренувань', 'від старту шляху', None), ('sport25', '25 тренувань', 'від старту шляху', None),
           ('sport50', '50 тренувань', 'від старту шляху', None), ('lessons5', '5 уроків', 'записано для курсу', None),
           ('kg2', 'Мінус 2 кг', 'середнє тижня 81,5', None), ('mpmonth', 'Місяць мілпрепу', '4 тижні поспіль', None),
           ('weekall', 'Усі квоти тижня', 'перший закритий тиждень', None)]
    achievements = []
    for k, t, sub, off in ach:
        a = {'key': k, 't': t, 'sub': sub}
        if off is not None:
            a['on'] = (start + timedelta(days=off)).isoformat()
        achievements.append(a)

    return {'start': start.isoformat(), 'finish': finish.isoformat(), 'today': today.isoformat(), 'w0': w0.isoformat(),
            'passed': (today - start).days + 1, 'total': (finish - start).days + 1, 'left': (finish - today).days,
            'days': days, 'future': fut, 'goals': goals, 'closed': [], 'achievements': achievements, 'xp': 640}


anchors = []
for n, (key, title, steps, level, got) in enumerate(ANCHORS):
    today_cell = {'l': level, 'own': True}
    if key == 'bed':
        today_cell['p'] = True
    elif key == 'wake':
        today_cell.update(v=True, t='встав о 07:24, прогулянка 18 хв')
    else:
        today_cell.update(p=True, t='записано 2 прийоми, білок 64 г')
    anchors.append({
        'key': key, 'title': title, 'level': level, 'levels': len(steps), 'steps': steps,
        'label': steps[level], 'next_label': steps[level + 1] if level + 1 < len(steps) else None,
        'since': (today - timedelta(days=5)).isoformat(), 'got': got, 'need': 5,
        'today': today_cell, 'yesterday': {'l': level, 'own': True, 'v': True}, 'week': week(n),
    })

hist = []
for i in range(13, -1, -1):
    d = today - timedelta(days=i)
    if i == 0:
        hist.append({'d': d.isoformat(), 's': 'done', 'a': [None, True, None]})
        continue
    s = random.choice(['done', 'done', 'perfect', 'done'])
    h = {'d': d.isoformat(), 's': s, 'a': [True, s == 'perfect', s == 'perfect' or i % 2 == 0]}
    if i == 9:
        h.update(s='frozen', a=[False, False, False])
    if i == 5:
        h.update(s='done', m='nopower', auto=True)
    hist.append(h)

hist_all = []
for i in range((today - START).days, -1, -1):
    d = today - timedelta(days=i)
    if i < 14:
        hist_all.append(hist[13 - i])
        continue
    s = random.choice(['done', 'miss', 'done', 'perfect', 'miss', 'nodata', 'done', 'bad_ok'])
    h = {'d': d.isoformat(), 's': s, 'a': [s in ('done', 'perfect'), s == 'perfect', s == 'perfect']}
    if s == 'bad_ok':
        h['m'] = 'bad'
    if s == 'nodata':
        h['a'] = [None, None, None]
    hist_all.append(h)

out = {
    'v': 2, 'today': today.isoformat(), 'start': START.isoformat(), 'mode': 'normal',
    'anchors': anchors,
    'next': {'key': 'fuel', 'title': 'Додай вечерю з білком', 'why': 'до Палива бракує 1 прийому'},
    'changes': [{'key': 'bed', 'd': (today - timedelta(days=6)).isoformat(), 'dir': 'up', 'from': 1, 'to': 2}],
    'streak': 12, 'best': 12, 'freezes': 1, 'days_total': 31, 'days_perfect': 6,
    'xp': 1260, 'level': 3, 'level_xp': 260, 'level_need': 500,
    'history': hist,
    'chains': [
        {'a': 'laptop', 'b': 'path_bed_0000', 'a_title': 'Ноутбук до 23:00', 'b_title': 'ліг до 00:00', 'n_yes': 18, 'p_yes': 72, 'n_no': 12, 'p_no': 25},
        {'a': 'path_bed_0030', 'b': 'wake_early', 'a_title': 'Ліг до 00:30', 'b_title': 'наступного ранку встав до 8:00', 'n_yes': 21, 'p_yes': 67, 'n_no': 9, 'p_no': 22},
        {'a': 'wake_early', 'b': 'steps', 'a_title': 'Встав до 8:00', 'b_title': '8 000 кроків', 'n_yes': 17, 'p_yes': 59, 'n_no': 13, 'p_no': 15},
        {'a': 'wake_early', 'b': 'exercise', 'a_title': 'Встав до 8:00', 'b_title': 'тренування того ж дня', 'n_yes': 17, 'p_yes': 47, 'n_no': 13, 'p_no': 8},
    ],
}
out['journey'] = journey(today, START, FINISH, hist_all)
out['xp'] += out['journey']['xp']
out['level'], out['level_xp'] = 1 + out['xp'] // 500, out['xp'] % 500
dst = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'path.json'
dst.write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(dst)
