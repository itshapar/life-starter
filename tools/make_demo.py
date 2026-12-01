#!/usr/bin/env python3
"""Вигадані дані для демо-режиму LIFE (dashboard/demo/*.json).

Жодного справжнього числа: усе генерується тут із фіксованого зерна. Дати прив'язані до ANCHOR,
а дашборд у демо зсуває їх так, щоб ANCHOR став сьогоднішнім днем (app.js, demoShift).
Схеми повторюють відповіді RPC: dashboard, day_view, meals_list, finance_overview, car_overview,
notes_all, medicines_list, medical_overview, diary_list, money_app.

Запуск: python3 -I tools/make_demo.py  (перезаписує dashboard/demo/)
"""
import json
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 180  # стільки днів назад від ANCHOR є тренди, «День» і їжа (app.js: EXPERIMENT_START у демо = сьогодні - 179)
DAY_VIEWS = DAYS
LOCAL_TZ = ZoneInfo('Europe/Kyiv')
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo'
R = random.Random(20261026)


def d(off):
    return ANCHOR - timedelta(days=off)


def ds(x):
    return x.isoformat()


def at(day, hh, mm=0):
    """Місцевий час дня → ISO UTC."""
    local = datetime(day.year, day.month, day.day, tzinfo=LOCAL_TZ) + timedelta(hours=hh, minutes=mm)
    return local.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')


def rnd(a, b, nd=0):
    v = R.uniform(a, b)
    return round(v, nd) if nd else int(round(v))


# ---------- тренди, сон, чек-іни (public.dashboard) ----------
def make_dashboard():
    days, sleep, stats, checkins = [], [], [], []
    for off in range(DAYS, -1, -1):
        day = d(off)
        trend = (DAYS - off) / DAYS  # повільний прогрес: сон і кроки краще ближче до сьогодні
        weekend = day.weekday() >= 5
        steps = rnd(4500, 9000) + int(trend * 2500) + (2500 if weekend else 0)
        ex = rnd(8, 45) if R.random() > 0.25 else rnd(0, 6)
        today = off == 0
        days.append({
            'day': ds(day),
            'hrv': round(rnd(36, 54, 1) + trend * 10, 1), 'rhr': rnd(58, 65) - int(trend * 4), 'steps': int(steps * (0.55 if today else 1)),
            'hr_avg': rnd(72, 80), 'hr_max': rnd(118, 156), 'hr_min': rnd(50, 56),
            'stand_h': rnd(8, 13), 'active_kcal': int(rnd(330, 620) * (0.6 if today else 1)),
            'exercise_min': int(ex * (0.6 if today else 1)),
        })
        # ніч, що закінчилась уранці цього дня
        bed_min = 23 * 60 + 50 - int(trend * 30) + rnd(-25, 35)
        prev = day - timedelta(days=1)
        start_local = datetime(prev.year, prev.month, prev.day, tzinfo=LOCAL_TZ) + timedelta(minutes=bed_min)
        total = round(R.uniform(6.4, 7.6) + trend * 0.3, 2)
        deep, rem = round(total * R.uniform(0.13, 0.18), 2), round(total * R.uniform(0.2, 0.25), 2)
        awake = round(R.uniform(0.1, 0.35), 2)
        end_local = start_local + timedelta(hours=total + awake)
        sleep.append({
            'night': ds(day), 'start': start_local.astimezone(timezone.utc).isoformat(),
            'end': end_local.astimezone(timezone.utc).isoformat(), 'total': total,
            'deep': deep, 'rem': rem, 'core': round(total - deep - rem, 2), 'awake': awake,
        })
        if not today:
            stats.append({'day': ds(day), 'tasks_done': rnd(3, 11), 'spend': rnd(300, 2400), 'spend_currency': '₴'})
        checkins.append({'day': ds(day), 'kind': 'morning', 'mood': rnd(6, 8), 'energy': rnd(5, 8),
                         'sleep_quality': rnd(6, 9), 'note': R.choice(['', '', 'виспався', 'трохи важко вставати', 'бадьоро'])})
        if not today:
            checkins.append({
                'day': ds(day), 'kind': 'evening', 'mood': rnd(6, 9), 'energy': rnd(5, 8),
                'food': R.choice(['мілпреп, курка з булгуром', 'домашнє, суп і салат', 'обід у кафе, вечеря вдома']),
                'movement': R.choice(['прогулянка 40 хв', 'зал, спина і плечі', 'йога зранку', 'плавання 30 хв']),
                'note': '', 'habits': {'exercise': R.random() > 0.35, 'meditation': R.random() > 0.5, 'mealprep': weekend and R.random() > 0.3},
            })
    now = datetime.combine(ANCHOR, datetime.min.time(), tzinfo=LOCAL_TZ) + timedelta(hours=20, minutes=40)
    return {
        'tz': 'Europe/Kyiv', 'from': ds(d(DAYS)), 'generated_at': now.astimezone(timezone.utc).isoformat(),
        'days': days, 'sleep': sleep, 'stats': stats, 'checkins': checkins, 'workouts': [],
        'last': {'metrics': {'heart_rate': now.astimezone(timezone.utc).isoformat()}, 'ingest_at': now.astimezone(timezone.utc).isoformat()},
        'notes': {'total': 24, 'new': 4, 'week': 6, 'by_kind': {'recipe': 7, 'place': 4, 'software': 4, 'book': 3, 'link': 6}, 'recent': []},
    }


# ---------- їжа (public.meals_list) ----------
MEALS = {
    'breakfast': [('Омлет зі шпинатом і сиром', 410, 30, 26, 12, 2), ('Вівсянка з бананом і горіхами', 460, 16, 14, 68, 7),
                  ('Сирники з грецьким йогуртом', 480, 34, 16, 48, 2), ('Тост з яйцем і авокадо', 430, 19, 24, 34, 6)],
    'lunch': [('Курка з булгуром і овочами (мілпреп)', 620, 46, 16, 70, 9), ('Борщ і хліб', 520, 22, 16, 66, 8),
              ('Боул з лососем і рисом', 690, 40, 24, 72, 5), ('Індичка з гречкою', 580, 48, 14, 62, 6)],
    'dinner': [('Салат з тунцем і яйцем', 420, 36, 22, 16, 5), ('Запечена риба з овочами', 460, 38, 20, 28, 7),
               ('Паста з куркою і томатами', 640, 40, 18, 74, 5), ('Курячі кульки з рисом', 450, 34, 14, 44, 3)],
    'snack': [('Грецький йогурт з ягодами', 190, 17, 5, 20, 3), ('Яблуко і жменя горіхів', 230, 5, 14, 22, 5),
              ('Протеїновий батончик', 210, 20, 8, 18, 4)],
    'drink': [('Капучино', 130, 7, 6, 11, 0), ('Флет вайт', 120, 7, 6, 9, 0)],
}
MEAL_TIME = {'breakfast': (8, 20), 'drink': (10, 30), 'lunch': (13, 30), 'snack': (16, 40), 'dinner': (19, 30)}


def make_meals():
    out, i = [], 1
    for off in range(DAY_VIEWS):
        day = d(off)
        for meal in ['breakfast', 'drink', 'lunch', 'snack', 'dinner']:
            if meal in ('snack', 'drink') and R.random() < 0.3:
                continue
            title, kcal, p, f, c, fib = R.choice(MEALS[meal])
            hh, mm = MEAL_TIME[meal]
            home = meal != 'drink' and R.random() > 0.15
            out.append({'id': i, 'day': ds(day), 'at': at(day, hh, mm + rnd(-15, 15)), 'meal': meal, 'title': title,
                        'items': None, 'place': None if home else 'Кафе', 'homemade': home, 'kcal': kcal, 'protein': p,
                        'fat': f, 'carbs': c, 'fiber': fib, 'caffeine': 120 if meal == 'drink' else None,
                        'fluid': 250 if meal == 'drink' else None, 'estimate': True, 'note': None})
            i += 1
        # вода окремими склянками (своє зерно, щоб не зсувати решту демо)
        w = random.Random(7000 + off)
        for _ in range(w.randint(2, 6)):
            ml = w.choice([250, 250, 300, 500])
            out.append({'id': i, 'day': ds(day), 'at': at(day, w.randint(9, 21), w.randint(0, 59)), 'meal': 'drink',
                        'title': f'Вода {ml} мл', 'items': None, 'place': None, 'homemade': True, 'kcal': 0, 'protein': 0,
                        'fat': 0, 'carbs': 0, 'fiber': 0, 'caffeine': None, 'fluid': ml, 'estimate': False, 'note': None,
                        'source': 'demo'})
            i += 1
    return out


# ---------- день (public.day_view) ----------
IPHONE_APPS = [('ph.telegra.Telegraph', 'Telegram', 'social-networking'), ('com.burbn.instagram', 'Instagram', 'social-networking'),
               ('com.spotify.client', 'Spotify', 'music'), ('com.apple.mobilesafari', 'Safari', 'utilities'),
               ('com.duolingo.DuolingoMobile', 'Duolingo', 'education'), ('com.google.Maps', 'Google Maps', 'navigation')]
MAC_APPS = [('com.figma.Desktop', 'Figma', 'graphics-design'), ('com.anthropic.claudefordesktop', 'Claude', 'developer-tools'),
            ('com.google.Chrome', 'Google Chrome', 'productivity'), ('company.thebrowser.Browser', 'Arc', 'productivity'),
            ('notion.id', 'Notion', 'productivity'), ('ru.keepcoder.Telegram', 'Telegram', 'social-networking')]
SPENDS = [('Сільпо', 'Продукти', 'Їжа', 'Groceries', 380, 1400), ('АТБ', 'Продукти', 'Їжа', 'Groceries', 180, 700),
          ('Кав\'ярня «Зерно»', 'Кафе', 'Кафе і ресторани', 'Cafe', 90, 260), ('Uklon', 'Таксі', 'Транспорт', 'Taxi', 120, 340),
          ('WOG', 'Пальне', 'Машина', 'Fuel', 900, 1800), ('Аптека АНЦ', 'Аптека', "Здоров'я", 'Pharmacy', 150, 600),
          ('Нова пошта', 'Доставка', 'Інше', 'Delivery', 70, 160), ('Rozetka', 'Речі для дому', 'Дім', 'Goods', 400, 1900)]
SUMMARIES = [
    ('good', 'Спокійний робочий день: зранку прогулянка, увечері зал. Ноутбук закрив вчасно і ліг без телефона.', ['прогулянка зранку', 'зал увечері']),
    ('mixed', 'Багато зустрічей, обід перенісся на пізніше, але мілпреп урятував. Увечері засидівся з проєктом.', ['мілпреп урятував обід', 'засидівся ввечері']),
    ('good', 'Вихідний з друзями за містом, багато ходьби і жодного ноутбука. Повернувся втомлений, але задоволений.', ['день без ноутбука', 'багато ходьби']),
    ('mixed', 'Добре почав: йога і книжка. Після обіду просів, бо мало спав, але до вечора розходився.', ['йога і книжка', 'просів після обіду']),
    ('good', 'Довго працював над дизайном і нарешті дотиснув. Плавання ввечері зняло напругу.', ['дотиснув дизайн', 'плавання']),
    ('bad', 'Ліг після першої, тож день пройшов у тумані. Двічі замовляв доставку і майже не ходив.', ['пізно ліг', 'доставка двічі']),
    ('good', 'Зустрівся з другом на каву, потім годину гуляли набережною. Увечері читав замість серіалу.', ['кава з другом', 'книжка ввечері']),
    ('mixed', 'Зранку відключили світло, працював з кав\'ярні. Повернувся пізно, але мілпреп чекав удома.', ['відключення світла', 'мілпреп']),
    ('good', 'Готував мілпреп на тиждень, дві години на кухні під подкаст. Ліг о 23:20.', ['мілпреп на тиждень', 'ліг вчасно']),
    ('mixed', 'Голова боліла з обіду, напевно, від кави на голодний шлунок. Вечір без екрана допоміг.', ['голова з обіду', 'вечір без екрана']),
    ('bad', 'Дедлайн зʼїв увесь день: обід о п\'ятій, ноутбук до півночі. Завтра відсипатись.', ['дедлайн', 'ноутбук до півночі']),
    ('good', 'Сім тисяч кроків до обіду, бо ходив на зустріч пішки. Силова ввечері пішла легко.', ['пішки на зустріч', 'силова']),
    ('mixed', 'Багато дрібних задач, жодна не закрита до кінця. Зате приготував нормальну вечерю.', ['розпорошився', 'домашня вечеря']),
]


def hours_profile(kind, total):
    base = [0] * 24  # 05:00..04:00
    if kind == 'mac':
        for h in range(4, 15):
            base[h] = R.uniform(0.6, 1)
    else:
        for h in range(2, 18):
            base[h] = R.uniform(0.1, 0.6)
    s = sum(base)
    return [int(total * x / s) for x in base]


def screen_for(day, kind, today):
    apps = MAC_APPS if kind == 'mac' else IPHONE_APPS
    total = rnd(20000, 30000) if kind == 'mac' else rnd(6000, 11000)
    if day.weekday() >= 5 and kind == 'mac':
        total = rnd(3000, 8000)
    if today:
        total = int(total * 0.85)
    weights = sorted([R.uniform(0.3, 1) for _ in apps], reverse=True)
    sw = sum(weights)
    top = [{'app_id': a, 'name': n, 'seconds': int(total * w / sw)} for (a, n, _), w in zip(apps, weights)]
    cats = {}
    for (a, n, c), t in zip(apps, top):
        cats[c] = cats.get(c, 0) + t['seconds']
    first_h, last_h = (9, 19) if kind == 'mac' else (7, 21)
    return {
        'device': kind, 'screen': total, 'active': int(total * (0.9 if kind == 'mac' else 1)),
        'first': at(day, first_h, rnd(0, 40)), 'last': at(day, last_h, rnd(0, 50)), 'late': 0,
        'top': top, 'hours': hours_profile(kind, total),
        'cats': [{'name': k, 'seconds': v} for k, v in sorted(cats.items(), key=lambda x: -x[1])][:4],
        'avg7': int(total * R.uniform(0.85, 1.1)), 'days7': 7, 'until': at(day, 20, 30),
    }


def make_day_views():
    views = {}
    summary_days = [ds(d(o)) for o in range(1, DAY_VIEWS)]
    for off in range(DAY_VIEWS):
        day = d(off)
        today = off == 0
        tone, text, hl = R.choice(SUMMARIES)
        workouts = []
        if R.random() > 0.4:
            name, kcal, dur = R.choice([('Ходьба на вулиці', 160, 35), ('Силове тренування', 240, 45), ('Плавання', 280, 35), ('Йога', 90, 25)])
            sh = 7 if name in ('Ходьба на вулиці', 'Йога') else 19
            workouts.append({'id': f'w{off}', 'name': name, 'start': at(day, sh, 10), 'end': at(day, sh, 10 + dur),
                             'data': {'duration': dur * 60, 'activeEnergyBurned': {'qty': kcal, 'units': 'kcal'},
                                      'heartRate': {'avg': {'qty': rnd(98, 128)}}}})
        spend = []
        for m, cat, parent, fcat, lo, hi in R.sample(SPENDS, rnd(1, 4)):
            spend.append({'amount': rnd(lo, hi), 'category': fcat, 'merchant': m, 'cat': cat, 'parent': parent, 'note': None, 'flow': 'spend'})
        views[str(off)] = {
            'summary': None if today else {'text': text, 'highlights': hl, 'tone': tone, 'source': 'evening-checkin', 'at': at(day, 22, 30)},
            'summary_days': summary_days,
            'workouts': workouts,
            'exercise_min': sum(w['data']['duration'] for w in workouts) // 60,
            'screen': [screen_for(day, 'iphone', today), screen_for(day, 'mac', today)],
            'web': sorted([{'domain': dm, 'name': nm, 'seconds': rnd(lo, hi), 'active': None, 'call': call} for dm, nm, lo, hi, call in [
                ('figma.com', 'Figma', 1500, 4000, False), ('github.com', 'GitHub', 600, 2000, False), ('youtube.com', 'YouTube', 400, 1800, False),
                ('meet.google.com', 'Google Meet', 900, 3600, True), ('google.com', 'Пошук Google', 300, 1500, False), ('chatgpt.com', 'ChatGPT', 200, 1200, False),
                ('drive.google.com', 'Google Диск', 300, 2400, False), ('calendar.google.com', 'Google Календар', 200, 900, False)] if R.random() > 0.15],
                key=lambda w: -w['seconds']),
            'projects': [{'app_id': f'claude:{k}', 'name': n, 'seconds': rnd(lo, hi)} for k, n, lo, hi in
                         [('life', 'Claude: LIFE', 600, 4200), ('work', 'Claude: робота', 900, 5400), ('chat', 'Claude: чат', 200, 1500)]],
            'spend': spend,
            'diary': [], 'notes': [], 'car': [], 'appointments': [],
            'screen_sync': {'mac': at(day, 20, 45), 'iphone': at(day, 20, 30)},
            'spend_skip': [],
            'mealprep': [ds(x) for x in (d(o) for o in range(off, off + 21)) if x.weekday() == 5][:3],
        }
    return views


# ---------- гроші: плитки (finance_overview) і розділ «Гроші» (money_app) ----------
CATS = [
    ('e:groceries', None, 'Продукти'), ('e:groceries/food', 'e:groceries', 'Супермаркети'), ('e:groceries/market', 'e:groceries', 'Ринок'),
    ('e:cafe', None, 'Кафе і ресторани'), ('e:cafe/coffee', 'e:cafe', 'Кава'), ('e:cafe/restaurant', 'e:cafe', 'Ресторани'),
    ('e:transport', None, 'Транспорт'), ('e:transport/taxi', 'e:transport', 'Таксі'), ('e:transport/fuel', 'e:transport', 'Пальне'),
    ('e:home', None, 'Дім'), ('e:home/rent', 'e:home', 'Оренда'), ('e:home/utilities', 'e:home', 'Комуналка'), ('e:home/goods', 'e:home', 'Речі для дому'),
    ('e:health', None, "Здоров'я"), ('e:health/pharmacy', 'e:health', 'Аптека'), ('e:health/doctors', 'e:health', 'Лікарі'),
    ('e:sport', None, 'Спорт'), ('e:sport/gym', 'e:sport', 'Зал'), ('e:sport/pool', 'e:sport', 'Басейн'),
    ('e:subs', None, 'Підписки'), ('e:fun', None, 'Розваги'), ('e:clothes', None, 'Одяг'), ('e:gifts', None, 'Подарунки'),
    ('e:charity', None, 'Благодійність'), ('e:edu', None, 'Навчання'), ('e:tech', None, 'Техніка'),
    ('e:work', None, 'Робочі сервіси'), ('e:ads', None, 'Реклама'),
    ('i:salary', None, 'Зарплата'), ('i:freelance', None, 'Фриланс'), ('i:students', None, 'Оплати учнів'), ('i:cashback', None, 'Кешбек'),
]
KINDS = [
    {'k': 'spend', 'ledger': 'personal', 'real': 'spend', 't': 'Особисті витрати'},
    {'k': 'family', 'ledger': 'personal', 'real': 'spend', 't': "Сім'я"},
    {'k': 'tax', 'ledger': 'personal', 'real': 'spend', 't': 'Податки'},
    {'k': 'income', 'ledger': 'personal', 'real': 'income', 't': 'Дохід'},
    {'k': 'business', 'ledger': 'business', 'real': 'spend', 't': 'Бізнес-витрати'},
    {'k': 'business_income', 'ledger': 'business', 'real': 'income', 't': 'Бізнес-дохід'},
    {'k': 'internal', 'ledger': 'personal', 'real': None, 't': 'Між своїми рахунками'},
    {'k': 'invest', 'ledger': 'personal', 'real': None, 't': 'Інвестиції, гроші лишаються моїми'},
    {'k': 'transit', 'ledger': 'personal', 'real': None, 't': 'Транзит, чужі гроші'},
]
ACCOUNTS = [
    {'id': 'demo:card', 'k': 'card', 't': 'Картка', 'c': 'UAH', 'alive': True, 'bal': 48250, 'until': None},
    {'id': 'demo:fop', 'k': 'fop', 't': 'ФОП', 'c': 'UAH', 'alive': True, 'bal': 96400, 'until': None},
    {'id': 'demo:usd', 'k': 'card', 't': 'Картка $', 'c': 'USD', 'alive': True, 'bal': 3200, 'until': None},
    {'id': 'demo:jar', 'k': 'jar', 't': 'Банка «Відпустка»', 'c': 'UAH', 'alive': True, 'bal': 38000, 'until': None},
    {'id': 'demo:cash', 'k': 'cash', 't': 'Готівка', 'c': 'UAH', 'alive': True, 'bal': 4200, 'until': None},
]
DAILY = [  # мерчант, категорія, мін, макс, ймовірність на день
    ('Сільпо', 'e:groceries/food', 350, 1500, 0.45), ('АТБ', 'e:groceries/food', 150, 700, 0.3), ('Ринок', 'e:groceries/market', 200, 600, 0.08),
    ('Кав\'ярня «Зерно»', 'e:cafe/coffee', 85, 220, 0.5), ('Пузата хата', 'e:cafe/restaurant', 250, 600, 0.12), ('Ресторан «Кухня»', 'e:cafe/restaurant', 700, 2200, 0.06),
    ('Uklon', 'e:transport/taxi', 110, 380, 0.25), ('WOG', 'e:transport/fuel', 900, 1900, 0.09), ('Аптека АНЦ', 'e:health/pharmacy', 120, 650, 0.08),
    ('Rozetka', 'e:home/goods', 300, 2500, 0.06), ('Нова пошта', 'e:home/goods', 60, 180, 0.12), ('Кінотеатр', 'e:fun', 260, 520, 0.04),
    ('Zara', 'e:clothes', 900, 3200, 0.03), ('Повернись живим', 'e:charity', 100, 500, 0.08),
]
MONTHLY = [  # день місяця, мерчант, категорія, сума, потік
    (1, 'Оренда квартири', 'e:home/rent', 16000, 'spend'), (10, 'Енергозбут', 'e:home/utilities', 1450, 'spend'),
    (3, 'Спортклуб', 'e:sport/gym', 1300, 'spend'), (6, 'Spotify', 'e:subs', 230, 'spend'), (12, 'Netflix', 'e:subs', 300, 'spend'),
    (15, 'iCloud', 'e:subs', 150, 'spend'), (8, 'Курс англійської', 'e:edu', 2400, 'spend'),
    (5, 'Figma', 'e:work', 820, 'business'), (18, 'Реклама Instagram', 'e:ads', 3500, 'business'),
]


def usd_rate(day):
    return round(41.2 + (day - date(2025, 1, 1)).days * 0.002 + R.uniform(-0.2, 0.2), 4)


def make_money_app():
    rows, n = [], 0
    start = date(2025, 1, 1)
    day = ANCHOR
    while day >= start:
        def add(ty, uah, cat, flow, m, acc=0, note=None, hh=None):
            nonlocal n
            n += 1
            h = hh if hh is not None else rnd(8, 21)
            rows.append([f'demo:{n}', None, ds(day), ty, uah, None, None, cat, flow, 'default', m, note, acc, 'demo',
                         1 if R.random() < 0.2 else 0, at(day, h, rnd(0, 59))])
        for m, cat, lo, hi, p in DAILY:
            if R.random() < p:
                add('E', rnd(lo, hi), cat, 'spend', m)
        for dom, m, cat, amt, flow in MONTHLY:
            if day.day == dom:
                add('E', int(amt * R.uniform(0.95, 1.05)), cat, flow, m, acc=1 if flow in ('tax', 'business') else 0)
        if day.day == 9:
            add('I', rnd(95000, 115000), 'i:salary', 'income', 'ТОВ «Студія»', acc=1, hh=11)
        if day.day in (14, 27) and R.random() > 0.3:
            add('I', rnd(9000, 24000), 'i:freelance', 'income', 'Фриланс-проєкт', acc=1, hh=15)
        if R.random() < 0.12:
            add('I', rnd(3000, 9000), 'i:students', 'business_income', 'Оплата курсу', acc=1, hh=12)
        if day.day == 2:
            add('T', 10000, 'e:other', 'internal', 'Поповнення банки «Відпустка»', acc=0, hh=10)
        if day.day == 25:
            add('E', 8000, 'e:other', 'family', "Сімейний бюджет", acc=0, hh=19)
        if day.day == 28 and R.random() > 0.5:
            add('E', 5000, 'e:other', 'invest', 'Брокерський рахунок', acc=0, hh=12)
        if R.random() < 0.02:
            add('E', rnd(6000, 22000), 'e:tech', 'spend', R.choice(['Apple', 'Comfy', 'Foxtrot']))
        if R.random() < 0.015:
            add('E', rnd(600, 2800), 'e:gifts', 'spend', 'Подарунок')
        if R.random() < 0.01:
            add('E', rnd(900, 3500), 'e:health/doctors', 'spend', 'Клініка «Здоров\'я»')
        day -= timedelta(days=1)
    # Податки ФОП платяться раз на квартал за попередній: ЄСВ до 20-го першого місяця, єдиний податок 6%
    # до 19-го другого місяця. Назви з кодами бюджету, щоб фронт відніс сплату до правильного кварталу.
    esv = {2025: 1760, 2026: 1902.34}
    qinc = {}
    for r in rows:
        if r[3] == 'I' and r[12] == 1 and r[8] in ('income', 'business_income'):
            d = date.fromisoformat(r[2])
            q = (d.year, (d.month - 1) // 3)
            qinc[q] = qinc.get(q, 0) + r[4]
    for (y, qi), inc in sorted(qinc.items()):
        ny, nm = (y, qi * 3 + 4) if qi < 3 else (y + 1, 1)
        for dd, mm, m, uah in ((15, nm, 'ЄСВ 71040000', round(3 * esv.get(y, esv[2026]), 2)),
                               (12, nm + 1, 'Сплата єдиного податку 18050400', round(inc * 0.06))):
            pay = date(ny, mm, dd)
            if pay > ANCHOR:
                continue
            n += 1
            rows.append([f'demo:{n}', None, ds(pay), 'E', uah, None, None, 'e:other', 'tax', 'default', m, None, 1, 'demo', 0, at(pay, 10, 30)])
    rows.sort(key=lambda r: (r[2], r[15]), reverse=True)
    usd = {}
    m = date(2025, 1, 1)
    while m <= ANCHOR:
        usd[m.strftime('%Y-%m')] = usd_rate(m)
        m = (m.replace(day=28) + timedelta(days=4)).replace(day=1)
    cats = [{'id': i, 'k': 'income' if i.startswith('i:') else 'expense', 'p': p, 't': t} for i, p, t in CATS]
    cats.append({'id': 'e:other', 'k': 'expense', 'p': None, 't': 'Інше'})
    return {'v': 1, 'at': at(ANCHOR, 20, 30), 'accounts': ACCOUNTS, 'cats': cats, 'kinds': KINDS, 'tx': rows, 'usd': usd}


def make_capital(app):
    """Склад капіталу і кінець кожного місяця з 2025-01: як public.capital_overview(), лише вигадане."""
    usd = usd_rate(ANCHOR)
    eur = round(usd * 1.08, 4)
    raw = [  # ключ, назва, група, бік, валюта, сума, джерело, станом на
        ('demo:card', 'Картка', 'cards', 'asset', 'UAH', 48250.37, 'mono', None),
        ('demo:usd', 'Картка $', 'cards', 'asset', 'USD', 3200.15, 'mono', None),
        ('demo:fop', 'ФОП', 'fop', 'asset', 'UAH', 96400.00, 'mono', None),
        ('demo:fop-eur', 'ФОП EUR', 'fop', 'asset', 'EUR', 1450.00, 'mono', None),
        ('demo:jar', 'Банка «Відпустка»', 'jars', 'asset', 'UAH', 38000.00, 'mono', None),
        ('demo:jar-tax', 'Банка «Податки»', 'jars', 'asset', 'UAH', 12000.00, 'mono', None),
        ('manual:Готівка $', 'Готівка $', 'cash', 'asset', 'USD', 2500.00, 'manual', ds(d(9))),
        ('manual:Брокер', 'Брокерський рахунок', 'broker', 'asset', 'USD', 4100.00, 'manual', ds(d(2))),
        ('manual:Розстрочка', 'Розстрочка «Ноутбук»', 'installments', 'liability', 'UAH', 18600.00, 'manual', ds(d(5))),
    ]
    rate = {'UAH': 1, 'USD': usd, 'EUR': eur}
    parts = [{'k': k, 't': t, 'g': g, 'side': side, 'ccy': c, 'amt': a, 'uah': round(a * rate[c] * (-1 if side == 'liability' else 1), 2),
              'src': src, 'as_of': as_of} for k, t, g, side, c, a, src, as_of in raw]
    parts.sort(key=lambda p: -abs(p['uah']))
    total = sum(p['uah'] for p in parts)
    real = {k['k']: k['real'] for k in KINDS}
    saved = {}
    for r in app['tx']:
        kind = real.get(r[8])
        if not kind or r[3] != ('E' if kind == 'spend' else 'I'):
            continue
        m = r[2][:7]
        saved[m] = saved.get(m, 0) + (r[4] if kind == 'income' else -r[4])
    months = []
    m = date(2025, 1, 1)
    while m <= ANCHOR:
        months.append(m.strftime('%Y-%m'))
        m = (m.replace(day=28) + timedelta(days=4)).replace(day=1)
    hist, v = [], total
    for i, mk in enumerate(reversed(months)):
        if i:
            hist.append({'m': f'{mk}-15', 'uah': round(v, 2), 'src': 'archive'})
        else:
            hist.append({'m': f'{mk}-15', 'uah': round(v, 2), 'src': 'live'})
        # місяць тому капітал був меншим на частину відкладеного (решта пішла на подорожі й великі покупки), плюс курс
        v -= saved.get(mk, 0) * R.uniform(0.25, 0.4) + R.uniform(-9000, 6000)
    hist.reverse()
    return {'at': at(ANCHOR, 20, 30), 'parts': parts, 'history': hist}


def make_portfolio():
    """Брокерський рахунок: як public.portfolio_overview(), лише вигадане (свій генератор, щоб не зсувати інші файли)."""
    g = random.Random(20261027)
    secs = [('VTI', 'Total Stock Market (Vanguard)', 'etf', 280.0), ('VXUS', 'Total International Stock (Vanguard)', 'etf', 62.0),
            ('AAPL', 'Apple', 'stock', 210.0), ('KO', 'Coca-Cola', 'stock', 64.0), ('JNJ', 'Johnson & Johnson', 'stock', 155.0)]
    start = date(2025, 6, 2)
    prices, px = {}, {}
    for t, _, kind, p0 in secs:
        drift = {'VTI': 0.0006, 'VXUS': 0.0004, 'AAPL': 0.0007, 'KO': 0.0002, 'JNJ': -0.0003}[t]
        vol = 0.009 if kind == 'etf' else 0.018
        day, v, pts = start - timedelta(days=3), p0, []
        while day <= ANCHOR:
            if day.weekday() < 5:
                v *= 1 + drift + g.gauss(0, vol)
                pts.append([ds(day), round(v, 2)])
                px[(t, ds(day))] = round(v, 2)
            day += timedelta(days=1)
        prices[t] = pts

    def close(t, day):
        while (t, ds(day)) not in px:
            day -= timedelta(days=1)
        return px[(t, ds(day))]

    trades, funding, n = [], [], 0
    plan = [  # день від старту, євро, покупки (тікер, кількість)
        (0, 900, [('VTI', 1), ('VXUS', 2)]), (35, 700, [('VTI', 1), ('AAPL', 1)]), (70, 600, [('VXUS', 2), ('KO', 1)]),
        (98, 800, [('VTI', 1), ('JNJ', 1)]), (133, 650, [('KO', 3), ('VXUS', 1)]), (190, 500, [('VTI', 1)]),
        (260, 700, [('AAPL', 1), ('VXUS', 1)]), (330, 550, [('VTI', 1)]),
    ]
    for off, eur, buys in plan:
        day = start + timedelta(days=off)
        while day.weekday() >= 5:
            day += timedelta(days=1)
        rate = round(1.13 + off * 0.0001 + g.uniform(-0.01, 0.01), 4)
        usd = round(eur * rate, 2)
        n += 1
        trades.append({'id': f'demo:{n}', 'd': ds(day), 'k': 'deposit', 't': None, 'q': 0, 'p': None, 'a': usd, 'f': 0, 'pr': 0, 'eur': eur, 'fx': rate})
        nbu_usd = round(41.4 + g.uniform(-0.3, 0.3), 4)
        uah = round(usd * nbu_usd * (1 + g.uniform(0.04, 0.08)))
        funding.append({'id': f'demo:{n}', 'd': ds(day), 'eur': eur, 'usd': usd, 'uah': uah, 'note': 'переказ на картку', 'ok': True,
                        'nbu_usd': nbu_usd, 'nbu_eur': round(nbu_usd * rate, 4)})
        for t, q in buys:
            p = close(t, day)
            n += 1
            trades.append({'id': f'demo:{n}', 'd': ds(day), 'k': 'buy', 't': t, 'q': q, 'p': p, 'a': round(p * q, 2),
                           'f': round(1.2 + p * q * 0.0015, 2), 'pr': 0, 'eur': None, 'fx': None})
    cash = sum(x['a'] if x['k'] == 'deposit' else -x['a'] - x['f'] for x in trades)
    qty = {}
    for x in trades:
        if x['t']:
            qty[x['t']] = qty.get(x['t'], 0) + x['q']
    stocks = sum(q * close(t, ANCHOR) for t, q in qty.items())
    return {
        'at': at(ANCHOR, 20, 30), 'usd_now': usd_rate(ANCHOR), 'prices_at': at(ANCHOR, 20, 25),
        'statement': {'id': 'demo', 'date_end': ds(ANCHOR - timedelta(days=1)), 'cash': round(cash + 12.4, 2), 'qty': qty, 'prices': {}, 'net_assets': None},
        'value': round(stocks + cash + 12.4, 2),
        'securities': [{'t': t, 'name': nm, 'kind': k} for t, nm, k, _ in secs],
        'trades': trades, 'funding': funding, 'prices': prices,
    }


def make_finance(app):
    names = {c['id']: c['t'] for c in app['cats']}
    parent = {c['id']: c['p'] for c in app['cats']}
    days, mcat = {}, {}
    for r in app['tx']:
        if r[3] != 'E' or r[8] != 'spend' or r[2] < ds(d(120)):
            continue
        days[r[2]] = days.get(r[2], 0) + r[4]
        root = parent.get(r[7]) or r[7]
        key = (r[2][:7], names.get(root, 'Інше'))
        mcat[key] = mcat.get(key, 0) + r[4]
    return {'currency': 'UAH', 'days': [{'day': k, 'total': v} for k, v in sorted(days.items())],
            'month_categories': [{'month': m, 'category': c, 'total': v} for (m, c), v in sorted(mcat.items())]}


# ---------- машина, нотатки, аптечка, лікарі, щоденник ----------
def make_car():
    log, i = [], 1
    odo = 96400

    def add(day, kind, title, cost=None, liters=None, place=None, note=None):
        nonlocal i
        log.append({'id': i, 'vehicle_id': 1, 'date': ds(day), 'odometer': odo, 'kind': kind, 'title': title,
                    'cost': cost, 'currency': 'UAH', 'liters': liters, 'place': place, 'note': note})
        i += 1

    for off in range(900, -1, -1):
        day = d(off)
        odo += rnd(12, 42)
        if off % 11 == 0:
            add(day, 'fuel', 'Заправка', rnd(1400, 2100), rnd(28, 40), R.choice(['WOG', 'OKKO', 'SOCAR', 'UPG']))
        if off in (840, 660, 480, 300, 120):
            add(day, 'service', 'ТО, масло і фільтри', rnd(3800, 5600), place='СТО «Демо-Авто»', note='Масло 5W-30, фільтри масляний і повітряний')
        if off in (760, 580, 400, 220, 40):
            add(day, 'tires', 'Сезонна заміна шин', rnd(800, 1100), place='Шиномонтаж')
        if off in (730, 365, 0) and off:
            add(day, 'insurance', 'Автоцивілка', rnd(2400, 2900), note='Поліс на рік')
        if off == 610:
            add(day, 'repair', 'Заміна передніх гальмівних колодок і дисків', 6400, place='СТО «Демо-Авто»')
        if off == 515:
            add(day, 'parts', 'Акумулятор 60 А·год', 3900, place='Інтернет-магазин', note='Старий не завівся в мороз')
        if off == 350:
            add(day, 'repair', 'Ремонт підвіски: стійки стабілізатора', 2800, place='СТО «Демо-Авто»', note='Стукало на ямах')
        if off == 270:
            add(day, 'fine', 'Штраф за перевищення швидкості', 340, note='Сплачено в Дії')
        if off == 190:
            add(day, 'parts', 'Щітки склоочисника', 650)
        if off == 75:
            add(day, 'repair', 'Заправка кондиціонера', 1200, place='Автокліматсервіс')
        if off % 45 == 7:
            add(day, 'wash', 'Мийка', rnd(250, 400))
        if off % 60 == 13:
            add(day, 'parking', 'Паркування в центрі', rnd(40, 160))
        if off in (500, 250, 5):
            add(day, 'mileage', 'Пробіг', note='Показ з приладової панелі')
    log.sort(key=lambda x: (x['date'], x['id']), reverse=True)
    return {'vehicles': [{'id': 1, 'name': 'Skoda Octavia', 'make': 'Skoda', 'model': 'Octavia A7', 'year': 2017, 'engine': '1.4 TSI',
                          'plate': None, 'bought_on': ds(d(900)), 'odometer_at_purchase': 96400, 'fuel': 'бензин'}], 'log': log}


def note(i, kind, title, source, off, summary=None, body=None, extract=None, url=None, author=None, collections=None, labels=None,
         status='done', detail=None, tags=None):
    return {'id': i, 'kind': kind, 'title': title, 'url': url, 'source': source, 'author': author, 'summary': summary, 'body': body,
            'tags': tags or [], 'collections': collections or [], 'labels': labels, 'status': status,
            'saved_at': at(d(off), 9 + i % 12, (i * 7) % 60), 'has_transcript': bool(detail), 'extract': extract, 'detail': detail}


def recipe_extract(lead, kcal, p, f, c, items, steps, store, portions='4', time='40 хв'):
    return {'v': 1, 'lead': lead, 'facts': [{'k': 'Порції', 'v': portions}, {'k': 'Час', 'v': time}],
            'nutrition': {'kcal': kcal, 'protein': p, 'fat': f, 'carbs': c, 'per': 'порцію'},
            'sections': [{'title': 'Інгредієнти', 'items': [{'t': t, 'q': q} for t, q in items]},
                         {'title': 'Кроки', 'ordered': True, 'items': steps}, {'title': 'Зберігання', 'text': store}]}


def sec_extract(lead, facts, sections):
    """Вижимка для місць, книг, софту, туторіалів, фільмів і товарів: розділи списками чи кроками."""
    out = []
    for s in sections:
        title, items = s[0], s[1]
        if isinstance(items, str):
            out.append({'title': title, 'text': items})
        else:
            out.append({'title': title, 'items': items, **({'ordered': True} if len(s) > 2 and s[2] else {})})
    return {'v': 1, 'lead': lead, 'facts': [{'k': k, 'v': v} for k, v in facts], 'sections': out}


def video_detail(desc, visual, lines, dur):
    return {'description': desc, 'visual': visual, 'duration': dur,
            'transcript': '\n'.join(f'[{i // 2}:{(i % 2) * 30:02d}] {t}' for i, t in enumerate(lines))}


RECIPES = [  # назва, джерело, лід, ккал, Б, Ж, В, інгредієнти, кроки, зберігання
    ('Курка з булгуром і запеченими овочами', 'tiktok', 'Мілпреп на 4 дні: тримається в холодильнику і смачний холодним.', 560, 44, 14, 62,
     [('Куряче філе', '700 г'), ('Булгур', '250 г'), ('Перець і цукіні', '600 г'), ('Спеції', 'за смаком')],
     ['Замаринувати курку.', 'Запекти з овочами 25 хв при 200°C.', 'Зварити булгур і розкласти по контейнерах.'], '4 дні в холодильнику, можна їсти холодним.'),
    ('Сирники в духовці без борошна', 'instagram', 'Білкові сирники на сніданок на кілька днів.', 320, 28, 9, 30,
     [('Кисломолочний сир 5%', '500 г'), ('Яйця', '2 шт'), ('Манка', '3 ст. л.')],
     ['Змішати все.', 'Сформувати і викласти у форму.', 'Запікати 25 хв при 180°C.'], '3 дні в холодильнику.'),
    ('Сочевичний суп з томатами', 'youtube', 'Густий суп, який добре переживає відключення світла.', 380, 22, 8, 54,
     [('Червона сочевиця', '250 г'), ('Томати у власному соку', '400 г'), ('Морква і цибуля', '2 шт')],
     ['Обсмажити овочі.', 'Додати сочевицю, томати і воду.', 'Варити 20 хв і збити блендером.'], '5 днів у холодильнику.'),
    ('Індичка з гречкою і грибами', 'instagram', 'Ситна вечеря, яку не шкода розігріти втретє.', 540, 46, 12, 58,
     [('Філе індички', '600 г'), ('Гречка', '250 г'), ('Печериці', '400 г'), ('Цибуля', '1 шт')],
     ['Обсмажити цибулю й гриби.', 'Додати індичку шматочками, тушкувати 15 хв.', 'Змішати з вареною гречкою.'], '4 дні в холодильнику.'),
    ('Боул з лососем, рисом і едамаме', 'tiktok', 'Холодний боул, у якому все готується за 20 хвилин.', 620, 38, 22, 64,
     [('Лосось', '400 г'), ('Рис для суші', '200 г'), ('Едамаме', '200 г'), ('Огірок і авокадо', 'по 1 шт'), ('Соєвий соус', '3 ст. л.')],
     ['Зварити рис і заправити оцтом.', 'Запекти лосось 12 хв.', 'Розкласти все по мисках і полити соусом.'], 'Лосось і рис 2 дні окремо.', '3', '30 хв'),
    ('Омлет-маффіни з овочами', 'instagram', 'Дванадцять маффінів на тиждень сніданків.', 240, 19, 15, 6,
     [('Яйця', '10 шт'), ('Шпинат', '100 г'), ('Перець', '1 шт'), ('Твердий сир', '80 г')],
     ['Нарізати овочі й розкласти у форми.', 'Залити збитими яйцями.', 'Запікати 20 хв при 180°C.'], '5 днів у холодильнику.', '6', '30 хв'),
    ('Чилі кон карне', 'youtube', 'Великий казан на тиждень, смачніший на другий день.', 590, 42, 20, 56,
     [('Яловичий фарш', '700 г'), ('Червона квасоля', '2 банки'), ('Томати', '800 г'), ('Кукурудза', '1 банка'), ('Спеції чилі', '2 ч. л.')],
     ['Обсмажити фарш із цибулею.', 'Додати томати, квасолю, кукурудзу і спеції.', 'Тушкувати 40 хв.'], '5 днів у холодильнику, можна заморозити.', '6', '1 год'),
    ('Грецький салат з куркою', 'web', 'Обід, який не треба розігрівати.', 430, 36, 24, 14,
     [('Куряче філе', '400 г'), ('Огірки й томати', '600 г'), ('Фета', '150 г'), ('Оливки', '80 г')],
     ['Запекти курку.', 'Нарізати овочі й сир.', 'Заправку тримати окремо до обіду.'], '3 дні без заправки.', '3', '25 хв'),
    ('Протеїнові панкейки з бананом', 'tiktok', 'Три інгредієнти, десять хвилин.', 310, 26, 7, 34,
     [('Банан', '1 шт'), ('Яйця', '2 шт'), ('Протеїн', '30 г')],
     ['Розім\'яти банан.', 'Змішати з яйцями і протеїном.', 'Смажити на сухій сковороді по 2 хв з кожного боку.'], 'Краще одразу.', '1', '10 хв'),
    ('Тушкована капуста з ковбасками', 'youtube', 'Бабусин рецепт, який добре стоїть у холодильнику.', 480, 24, 28, 30,
     [('Капуста', '1 кг'), ('Ковбаски', '400 г'), ('Морква', '2 шт'), ('Томатна паста', '2 ст. л.')],
     ['Обсмажити ковбаски.', 'Додати капусту і моркву.', 'Тушкувати 40 хв із пастою.'], '5 днів у холодильнику.', '5', '1 год'),
    ('Шакшука', 'instagram', 'Сніданок на вихідні з однієї сковороди.', 360, 20, 22, 18,
     [('Яйця', '4 шт'), ('Томати', '500 г'), ('Перець', '2 шт'), ('Кумин і паприка', 'по 1 ч. л.')],
     ['Обсмажити перець і цибулю.', 'Додати томати і спеції, тушкувати 10 хв.', 'Зробити ямки і розбити яйця, накрити на 6 хв.'], 'Краще одразу.', '2', '25 хв'),
    ('Курячий суп з локшиною', 'web', 'Коли застуда чи просто холодно.', 340, 28, 9, 34,
     [('Курячі стегна', '600 г'), ('Локшина', '150 г'), ('Морква, селера, цибуля', 'по 1 шт')],
     ['Зварити бульйон 40 хв.', 'Додати овочі.', 'За 7 хв до кінця локшину.'], '4 дні в холодильнику.', '6', '1 год'),
]

PLACES = [
    ('Говерла взимку', 'instagram', 'Маршрут від Заросляка, найкраще в ясну погоду в лютому.', 'Гори', '4.8',
     [('Де', ['Чорногора, старт від бази Заросляк']), ('Коли їхати', 'Лютий-березень у ясну погоду, вихід о 7:00.'),
      ('Що робити', ['Підйом 4-5 год', 'Захід сонця на вершині не чекати, темніє рано']), ('Поради', ['Кішки обов\'язково', 'Термос з чаєм'])]),
    ('Кам\'янець-Подільський', 'web', 'Фортеця, старе місто і каньйон Смотрича. Два дні вистачає.', 'Місто', '4.7',
     [('Де', ['Хмельниччина, кілька годин автомобілем']), ('Що робити', ['Фортеця зранку, поки немає людей', 'Каньйон пішки', 'Повітряна куля на світанку']),
      ('Поради', ['Жити в старому місті', 'Взяти зручне взуття'])]),
    ('Озеро Синевир', 'tiktok', 'Найбільше гірське озеро Карпат. Поруч центр реабілітації бурого ведмедя.', 'Природа', '4.6',
     [('Де', ['Закарпаття, Міжгірський район']), ('Коли їхати', 'Вересень-жовтень, коли жовтіє ліс.'), ('Що робити', ['Обійти озеро', 'Ведмежий центр'])]),
    ('Кав\'ярня з книжками в старому місті', 'instagram', 'Тиха кав\'ярня, де можна почитати годину без ноутбука.', 'Кава', None, None),
    ('Міський пляж на острові', 'web', 'Тихі ранкові пробіжки й купання у вересні.', 'Місто', None, None),
    ('Свидовецький хребет', 'web', 'Три дні по хребту з ночівлею біля озер.', 'Гори', '4.9',
     [('Де', ['Закарпаття, від Ясіні до Усть-Чорної']), ('Коли їхати', 'Липень-вересень.'), ('Що робити', ['Озеро Апшинець', 'Близниця на світанку']),
      ('Поради', ['Воду брати з запасом', 'Намет з хорошими розтяжками, вітер'])]),
    ('Ботанічний сад', 'manual', 'Бузок у травні, магнолії у квітні.', 'Місто', None, None),
    ('Олеський замок', 'tiktok', 'Один день із Золотою підковою Львівщини.', 'Замки', '4.5', None),
    ('Шацькі озера', 'instagram', 'Тиха відпустка біля води замість моря.', 'Озера', '4.4',
     [('Де', ['Волинь, озеро Світязь']), ('Коли їхати', 'Кінець серпня, менше людей.'), ('Що робити', ['Велосипедом навколо озер', 'Чорниці в лісі'])]),
    ('Тунель кохання', 'tiktok', 'Красиво, але краще рано-вранці, поки немає натовпу.', 'Природа', '4.0', None),
]

BOOKS = [
    ('Atomic Habits', 'James Clear', 'Маленькі звички, системи замість цілей, ідентичність як основа змін.', 'Звички, 4.4',
     ['Ціль задає напрям, система дає прогрес', 'Звичка = сигнал, бажання, відповідь, винагорода', 'Зробити очевидним, привабливим, легким, приємним'],
     ['Одна звичка за раз: спершу сон', 'Телефон заряджати на кухні']),
    ('Why We Sleep', 'Matthew Walker', 'Сон як фундамент памʼяті, настрою і здоровʼя. Режим важливіший за тривалість.', 'Сон, 4.5',
     ['Недосип накопичується і не відсипається у вихідні', 'Кофеїн після обіду ріже глибокий сон', 'Прохолодна спальня допомагає заснути'],
     ['Каву до 13:00', 'Однаковий час підйому навіть у суботу']),
    ('Deep Work', 'Cal Newport', 'Глибока робота як навичка, яку треба тренувати.', 'Робота, 4.2',
     ['Розсіяна увага коштує дорожче, ніж здається', 'Нудьга теж тренування'], ['Два блоки по 90 хв без месенджерів']),
    ('Four Thousand Weeks', 'Oliver Burkeman', 'Час скінченний, тож вибір важливіший за продуктивність.', 'Час, 4.6',
     ['Усього не встигнеш, і це нормально', 'Обирати, що свідомо не робити'], ['Список «не роблю цього місяця»']),
    ('The Body Keeps the Score', 'Bessel van der Kolk', 'Як стрес живе в тілі і чому рух допомагає.', 'Психологія, 4.3', None, None),
    ('Outlive', 'Peter Attia', 'Довге здорове життя: сила, витривалість, сон, харчування.', 'Здоровʼя, 4.4',
     ['Сила і VO2max як головні маркери', 'Білок важливіший з віком'], ['Силові 2-3 рази на тиждень']),
    ('Показуй свою роботу', 'Остін Клеон', 'Ділитися процесом, а не лише результатом.', 'Творчість, 4.1', None, None),
    ('Психологія грошей', 'Морган Гаузел', 'Гроші більше про поведінку, ніж про знання.', 'Гроші, 4.5',
     ['Багатство це те, чого не видно', 'Запас міцності важливіший за дохідність'], ['Подушка на 6 місяців']),
]

SOFTWARE = [
    ('Raycast', 'https://www.raycast.com', 'Лаунчер для Mac із розширеннями, буфером обміну і сніпетами.', 'Безкоштовно, Pro $8', 'Spotlight, Alfred',
     ['Буфер обміну з історією', 'Сніпети', 'Керування вікнами']),
    ('Supabase', 'https://supabase.com', 'Postgres у хмарі з функціями, cron і авторизацією.', 'Безкоштовний рівень', 'Firebase',
     ['База Postgres', 'Edge functions', 'pg_cron', 'Авторизація з passkey']),
    ('Health Auto Export', None, 'Вивантажує дані «Здоровʼя» з iPhone за розкладом через REST API.', 'Підписка на рік', None,
     ['Автоматизації за розкладом', 'Метрики й тренування', 'JSON на свій сервер']),
    ('Obsidian', 'https://obsidian.md', 'Нотатки в markdown-файлах з графом звʼязків.', 'Безкоштовно', 'Notion', ['Локальні файли', 'Плагіни', 'Граф']),
    ('Things 3', None, 'Задачі для Mac і iPhone з дуже спокійним інтерфейсом.', 'Разова покупка', 'Todoist', ['Сьогодні й Колись', 'Проєкти із заголовками']),
    ('ActivityWatch', 'https://activitywatch.net', 'Відкритий трекер часу за компʼютером, дані лишаються локально.', 'Безкоштовно', 'RescueTime',
     ['Застосунки й сайти', 'AFK', 'API на localhost']),
    ('Cursor', None, 'Редактор коду з ШІ всередині.', 'Безкоштовно і Pro', 'VS Code', None),
    ('Arc', None, 'Браузер з просторами й вертикальними вкладками.', 'Безкоштовно', 'Chrome', None),
    ('Vercel', 'https://vercel.com', 'Хостинг статичних сайтів і фронтенду за хвилину.', 'Безкоштовний рівень', 'Netlify', None),
    ('Rectangle', None, 'Розкладка вікон гарячими клавішами.', 'Безкоштовно', 'Magnet', None),
]

TUTORIALS = [
    ('Як налаштувати pg_cron', 'youtube', 'Планувальник задач прямо в базі: розклад, журнал запусків, типові помилки.',
     ['Задача за розкладом без окремого сервера'], ['Supabase', 'SQL'], ['Увімкнути розширення', 'cron.schedule з виразом', 'Дивитись cron.job_run_details'],
     ['Час у cron завжди UTC']),
    ('Мілпреп на тиждень за 2 години', 'youtube', 'Як готувати чотири страви паралельно і нічого не пересмажити.',
     ['5 обідів і 5 вечер'], ['Дві деки', 'Рисоварка', '10 контейнерів'], ['Спершу крупи', 'Поки вариться, запекти мʼясо', 'Овочі на другу деку', 'Розкласти і підписати дати'],
     ['Соуси окремо', 'Рибу їсти першою']),
    ('Ранкова мобільність 10 хвилин', 'tiktok', 'Комплекс для спини й шиї після дня за компʼютером.',
     ['Менше болить шия'], ['Килимок'], ['Кішка-корова 10 разів', 'Відкриття грудного відділу', 'Нахили з ременем'], ['Не через біль']),
    ('Як зробити iOS Shortcut з REST-запитом', 'youtube', 'Кнопка в меню «Поділитись», яка надсилає посилання на свій сервер.',
     ['Збереження посилань з будь-якого застосунку'], ['Команди iOS'], ['Отримати вміст з поділення', 'Скласти JSON', 'POST із заголовком'], None),
    ('Основи фотографії на телефон', 'youtube', 'Світло, композиція і як не різати горизонт.', None, None, None, None),
    ('Як скласти бюджет конвертами', 'web', 'Межа витрат на місяць і конверти замість заборон.',
     ['Видно, скільки можна сьогодні'], ['Таблиця чи застосунок'], ['Відняти податки', 'Обовʼязкові платежі', 'Решту розкласти по конвертах'], ['Резерв на нерегулярне']),
]

FILMS = [
    ('film', 'Документальний фільм про Карпати', 'tiktok', 'Природа Карпат упродовж року, без жодного слова.'),
    ('film', 'Free Solo', 'web', 'Сходження без страховки на Ель-Капітан. Про страх і підготовку.'),
    ('tv', 'Серіал про шеф-кухаря', 'instagram', 'Кухня, хаос і як люди тримаються разом.'),
    ('film', 'Фільм про марафон у пустелі', 'youtube', 'Шість днів бігу і що в голові на п\'ятий день.'),
    ('tv', 'Документальний серіал про сон', 'web', 'Шість серій про те, що відбувається з мозком уночі.'),
    ('film', 'Перфектні дні', 'web', 'Тиха історія про ритуали і прості радощі.'),
]

ARTICLES = [
    ('Чому білок важливий при схудненні', 'Достатньо білка допомагає зберегти мʼязи і менше відчувати голод.'),
    ('Як працює циркадний ритм', 'Світло зранку зсуває годинник раніше, світло ввечері пізніше.'),
    ('Скільки кроків насправді треба', 'Користь росте до ~8 000 кроків, далі повільніше.'),
    ('Кофеїн і сон: таблиця напіврозпаду', 'Кава о 16:00 ще наполовину в крові о 22:00.'),
    ('Чому відпочинок теж навичка', 'Відновлення без телефона працює краще, ніж скрол.'),
    ('Як не кинути звичку на другий тиждень', 'Не пропускати двічі поспіль, а не «ніколи не пропускати».'),
    ('Зона 2: тренування для серця', 'Довгі легкі кардіо при пульсі, на якому можна говорити.'),
    ('Скільки коштує доставка насправді', 'Сервісний збір, пакування і чайові додають 20-35% до чека.'),
]

PRODUCTS = [
    ('Ваги з аналізом складу тіла', 'Вага, жир, мʼязи. Синхронізуються зі «Здоровʼям».', '~1 500 ₴'),
    ('Лампа-будильник зі світанком', 'Світло поступово розгоряється за 30 хв до підйому.', '~2 800 ₴'),
    ('Контейнери скляні 10 шт', 'Для мілпрепу, можна в мікрохвильовку.', '~900 ₴'),
    ('Рисоварка з таймером', 'Крупи готуються самі, поки запікаєш мʼясо.', '~2 200 ₴'),
    ('Павербанк 20 000 мА·год', 'Для відключень світла і походів.', '~1 300 ₴'),
    ('Беруші і маска для сну', 'Для ночей з генераторами за вікном.', '~400 ₴'),
]


def make_notes():
    N, i = [], 0

    def add(*a, **k):
        nonlocal i
        i += 1
        N.append(note(i, *a, **k))

    for n, (title, src, lead, kcal, p, f, c, items, steps, store, *rest) in enumerate(RECIPES):
        portions, time = (rest + ['4', '40 хв'])[:2] if rest else ('4', '40 хв')
        url = {'tiktok': 'https://www.tiktok.com/@demo.kitchen/video/', 'instagram': 'https://www.instagram.com/p/demo',
               'youtube': 'https://youtube.com/watch?v=demo', 'web': 'https://example.com/recipe/'}[src] + str(n + 1)
        det = video_detail('Мілпреп на тиждень. Рецепт у описі, питайте в коментарях.', 'Кухня зверху: інгредієнти по черзі, вага на екрані, готові контейнери.',
                           ['Привіт, сьогодні готуємо на чотири дні.', f'Беремо {items[0][0].lower()}, {items[0][1]}.', 'Нарізаємо невеликими шматочками, так швидше пропечеться.',
                            steps[0], steps[1], 'Поки все готується, розкладаю контейнери.', steps[-1], 'Тримається в холодильнику, а холодним навіть смачніше.'],
                           f'{R.randint(1, 9)}:{R.randint(10, 59)}') if src in ('tiktok', 'youtube', 'instagram') else None
        add('recipe', title, src, rnd(1, 330), url=url, author='demo.kitchen' if src != 'web' else None,
            extract=recipe_extract(lead, kcal, p, f, c, items, steps, store, portions, time), detail=det, collections=['Мілпреп'] if n % 3 == 0 else None)
    for title, src, summ, lab, rating, secs in PLACES:
        add('place', title, src, rnd(5, 600), summary=summ, collections=['Подорожі'], labels=f'{lab}, {rating}' if rating else lab,
            extract=sec_extract(summ, [('Тип', lab)], secs) if secs else None)
    for title, author, summ, lab, ideas, todo in BOOKS:
        secs = [('Головні думки', ideas)] + ([('Що з цього зробити', todo)] if todo else []) if ideas else None
        add('book', title, 'manual', rnd(30, 900), author=author, summary=summ, labels=lab, collections=['Книги'],
            extract=sec_extract(summ, [('Автор', author)], secs) if secs else None)
    for title, url, summ, price, repl, feats in SOFTWARE:
        secs = [('Для чого', [summ]), ('Ціна', price)] + ([('Замінює', [repl])] if repl else []) + ([('Можливості', feats)] if feats else [])
        add('software', title, 'web', rnd(2, 500), url=url, summary=summ, collections=['Софт'], extract=sec_extract(summ, [('Ціна', price)], secs) if feats else None)
    for title, src, summ, get, tools, steps, tips in TUTORIALS:
        secs = ([('Що отримаєш', get)] if get else []) + ([('Інструменти', tools)] if tools else []) + ([('Кроки', steps, True)] if steps else []) + ([('Поради', tips)] if tips else [])
        det = video_detail('Повний розбір у відео, таймкоди в коментарях.', 'Екран з кроками, крупним планом руки і результат наприкінці.',
                           [summ, 'Почнемо з того, що знадобиться.'] + (steps or ['Покажу на прикладі.']) + ['Ось і все, пишіть, якщо щось не вийшло.'],
                           f'{R.randint(4, 18)}:{R.randint(10, 59)}') if src in ('youtube', 'tiktok') else None
        add('tutorial', title, src, rnd(3, 400), url=f'https://youtube.com/watch?v=demo-t{i}' if src == 'youtube' else None, summary=summ,
            extract=sec_extract(summ, [], secs) if secs else None, detail=det)
    for kind, title, src, summ in FILMS:
        add(kind, title, src, rnd(10, 500), summary=summ, collections=['Подивитись'],
            extract=sec_extract(summ, [], [('Про що', [summ]), ('Чому дивитись', ['Спокійний вечір без телефона']), ('Де дивитись', 'Стрімінг')]))
    for title, summ in ARTICLES:
        add('article', title, 'web', rnd(1, 300), url=f'https://example.com/article/{i + 1}', summary=summ)
    for title, summ, price in PRODUCTS:
        add('product', title, 'web', rnd(4, 300), summary=summ, labels='Покупки',
            extract=sec_extract(summ, [('Ціна', price)], [('Що це', [summ]), ('Ціна', price), ('Чому', ['Допомагає трекати чи відновлюватись'])]))
    for title, body in [('Список на суботу', 'Пральна машина, полити квіти, купити лампочку в коридор.'),
                        ('Ідея для вихідних', 'Велопрогулянка набережною і пікнік, якщо не буде дощу.'),
                        ('Що спрацювало', 'Будильник в іншій кімнаті: вставати стало легше.'),
                        ('Перед поїздкою', 'Квитки в телефоні, зарядка, ліки, документи в одній теці.'),
                        ('Книжка від колеги', 'Порадили почитати щось про звички, назву скинуть у чат.')]:
        add('note', title, 'manual', rnd(1, 120), body=body)
    for title, url, src in [('Як працює глибокий сон', 'https://example.com/deep-sleep', 'web'), ('YouTube Shorts (без назви)', 'https://youtube.com/shorts/demo', 'youtube'),
                            ('github.com/demo/habit-tracker', 'https://github.com/demo/habit-tracker', 'github'), ('Тред про мілпреп', 'https://x.com/demo/status/1', 'x'),
                            ('Відео в Telegram', 'https://t.me/demo/123', 'telegram'), ('TikTok про розтяжку', 'https://www.tiktok.com/@demo/video/9', 'tiktok')]:
        add('link', title, src, rnd(0, 4), url=url, status='new')
    return N


def make_meds():
    M = [('Ібупрофен 200 мг', 'Біль, температура', '1 таблетка кожні 6–8 годин за потреби, не більше 6 на добу.', '20 табл.', 400, 'аптечка в шафі', True, None),
         ('Парацетамол 500 мг', 'Температура, біль', '1–2 таблетки до 4 разів на добу з перервою 4–6 годин.', '10 табл.', 240, 'аптечка в шафі', True, None),
         ('Дротаверин 40 мг', 'Спазм, біль у животі', '1–2 таблетки до 3 разів на добу.', '20 табл.', 35, 'аптечка в шафі', True, None),
         ('Спрей для горла', 'Біль у горлі, застуда', '2–3 впорскування до 4 разів на день.', None, 180, 'дзеркальна шафка', True, None),
         ('Сироп від кашлю', 'Кашель, застуда', '10 мл 3 рази на день.', '100 мл', -20, 'дзеркальна шафка', True, 'Після відкриття придатний 6 місяців'),
         ('Краплі для носа', 'Нежить, застуда', '1 впорскування в кожну ніздрю до 3 разів на день, не довше 5 днів.', None, 300, 'дзеркальна шафка', True, None),
         ('Порошок від застуди', 'Застуда, температура', '1 пакетик до 3 разів на день.', '4 пакетики', 120, None, False, 'Закінчився, докупити'),
         ('Лоратадин 10 мг', 'Алергія', '1 таблетка раз на добу.', '5 табл.', 520, None, True, None),
         ('Цетиризин 10 мг', 'Алергія, свербіж', '1 таблетка ввечері.', '7 табл.', 50, None, True, None),
         ('Смекта', 'Діарея, розлад шлунка', '1 пакетик 3 рази на добу.', '6 пакетиків', 30, None, True, None),
         ('Активоване вугілля', 'Отруєння, інтоксикація', '1 таблетка на 10 кг ваги.', '30 табл.', 600, None, True, None),
         ('Регідрон', 'Отруєння, діарея', '1 пакетик на літр води, пити дрібно.', '3 пакетики', 700, None, True, None),
         ('Ферменти', 'Важкість після їжі, травлення', '1–2 капсули під час їжі.', '20 капс.', 260, None, True, None),
         ('Антацид', 'Печія', '1–2 таблетки розсмоктати.', None, 410, None, True, None),
         ('Пробіотик', 'Мікрофлора після антибіотиків', '1 капсула на день.', '10 капс.', 140, None, True, None),
         ('Гепатопротектор', 'Печінка', '1 капсула 3 рази на день курсом.', None, 330, None, True, 'Курсом, як радив лікар'),
         ('Гель від синців', 'Синці, набряк', 'Тонким шаром 2–3 рази на день.', None, 480, 'дзеркальна шафка', True, None),
         ('Мазь для вен', 'Вени, набряк ніг', 'Втирати ввечері.', None, -60, 'дзеркальна шафка', True, None),
         ('Заспокійливе на травах', 'Нерви, важко заснути', '1–2 таблетки ввечері.', None, 220, None, True, None),
         ('Від заколисування', 'Укачує в дорозі', '1 таблетка за годину до дороги.', '6 табл.', 900, 'дорожня сумка', True, None),
         ('Пантенол спрей', 'Опіки, подразнення шкіри', 'Нанести на шкіру кілька разів на день.', None, 700, 'дзеркальна шафка', True, None),
         ('Хлоргексидин', 'Обробка ран', 'Промити рану.', None, 800, 'аптечка в машині', True, None),
         ('Пластирі', 'Порізи, мозолі', None, '20 шт', None, 'дорожня сумка', True, None),
         ('Вітамін D3 2000 МО', 'Вітаміни', '1 капсула на день з їжею.', '60 капс.', 300, None, True, None),
         ('Омега-3', 'Вітаміни, серце', '2 капсули на день.', None, 200, None, True, None),
         ('Магній B6', 'Втома, судоми', '2 таблетки на день.', None, 200, None, False, None),
         ('Антибіотик (за призначенням)', 'Лише за призначенням лікаря', 'Дозування визначає лікар.', None, None, None, True, None),
         ('Мазь з кортикостероїдом', 'Лише за призначенням лікаря, дерматит', 'Як призначив дерматолог.', None, 380, None, True, None)]
    out = []
    for i, (name, purpose, dosage, qty, exp, loc, stock, nt) in enumerate(M, 1):
        out.append({'id': i, 'name': name, 'purpose': purpose, 'dosage': dosage, 'rx_only': 'призначенням' in purpose,
                    'quantity': qty, 'expires_on': ds(ANCHOR + timedelta(days=exp)) if exp is not None else None, 'location': loc,
                    'note': nt, 'in_stock': stock})
    return out


def lab(test, value, units, ref):
    lo, hi = (float(x) for x in ref.split('-'))
    v = float(value)
    return {'test': test, 'value': value, 'units': units, 'ref': ref, 'flag': 'low' if v < lo else 'high' if v > hi else 'normal'}


def make_health():
    recs, i = [], 0

    def rec(off, kind, specialty, title, **kw):
        nonlocal i
        i += 1
        base = {'id': i, 'pet_id': None, 'date': ds(d(off)), 'kind': kind, 'specialty': specialty, 'title': title, 'labs': [], 'prescriptions': []}
        base.update(kw)
        recs.append(base)

    # щорічні аналізи: вітамін D низький → після курсу в нормі; АЛТ/АСТ один раз підскочили; холестерин повільно росте
    yearly = [  # днів тому, Hb, лейк, тромб, глюкоза, холест, АЛТ, АСТ, вітD, феритин, ТТГ
        (2470, 151, 5.8, 240, 4.9, 4.3, 22, 24, None, None, 1.9), (2110, 149, 6.4, 255, 5.0, 4.5, 25, 23, 18, 62, 2.1),
        (1740, 153, 7.1, 231, 5.1, 4.8, 31, 27, 21, 70, None), (1380, 147, 5.5, 262, 5.0, 5.0, 96, 71, 26, 85, 2.4),
        (1365, None, None, None, None, None, 58, 39, None, None, None), (1010, 150, 6.0, 248, 5.2, 5.1, 28, 25, 34, 78, 2.0),
        (640, 152, 6.6, 239, 5.3, 5.4, 26, 24, 41, 74, 1.8), (290, 148, 6.2, 251, 5.4, 5.6, 30, 26, 24, 66, 2.2),
        (60, 149, 5.9, 244, 5.1, 5.3, 24, 22, 38, 71, 2.0),
    ]
    for off, hb, wbc, plt, glu, chol, alt, ast, vitd, fer, tsh in yearly:
        labs = []
        if hb:
            labs += [lab('Гемоглобін', str(hb), 'г/л', '130-170'), lab('Лейкоцити', str(wbc), '10⁹/л', '4-9'), lab('Тромбоцити', str(plt), '10⁹/л', '150-400'),
                     lab('Глюкоза', str(glu), 'ммоль/л', '3.9-5.6'), lab('Холестерин загальний', str(chol), 'ммоль/л', '3.0-5.2')]
        labs += [lab('АЛТ', str(alt), 'Од/л', '0-41'), lab('АСТ', str(ast), 'Од/л', '0-40')]
        if vitd:
            labs.append(lab('Вітамін D', str(vitd), 'нг/мл', '30-100'))
        if fer:
            labs.append(lab('Феритин', str(fer), 'мкг/л', '30-400'))
        if tsh:
            labs.append(lab('ТТГ', str(tsh), 'мМО/л', '0.4-4.0'))
        bad = [l['test'] for l in labs if l['flag'] != 'normal']
        title = 'Контроль печінкових проб' if not hb else 'Загальний і біохімічний аналіз крові'
        rec(off, 'lab', 'Аналізи', title, clinic='Лабораторія «Демо»', labs=labs,
            summary=('Поза нормою: ' + ', '.join(bad) + '.') if bad else 'Усі показники в нормі.',
            follow_up='Повторити через рік' if not bad else 'Обговорити з терапевтом')
    rec(1378, 'visit', 'Терапевт', 'Підвищені печінкові проби', complaints='Скарг немає, знайшли в аналізах', findings='Живіт мʼякий, неболючий',
        diagnosis='Транзиторне підвищення трансаміназ', recommendations='Без алкоголю і жирного 2 тижні, УЗД, контроль аналізів',
        prescriptions=[{'name': 'Гепатопротектор', 'dosage': '1 капсула 3 рази на день', 'duration': '1 місяць'}],
        follow_up='Контроль АЛТ/АСТ через 2 тижні', clinic='Клініка «Демо»', doctor='Лікар Демо', summary='Після застуди і жарознижувальних, нічого серйозного.')
    rec(1372, 'imaging', 'УЗД', 'УЗД черевної порожнини', findings='Печінка не збільшена, структура однорідна', summary='Без патології.', clinic='Діагностичний центр')
    rec(2105, 'visit', 'Терапевт', 'Низький вітамін D', summary='Порада приймати D3 восени й узимку.', diagnosis='Дефіцит вітаміну D',
        prescriptions=[{'name': 'Вітамін D3', 'dosage': '4000 МО', 'duration': '2 місяці, далі 2000 МО'}], clinic='Клініка «Демо»', doctor='Лікар Демо')
    rec(288, 'visit', 'Терапевт', 'Щорічний огляд', complaints='Втома під вечір, пізно лягаю', findings='Без особливостей',
        summary='Вітамін D знову впав: восени без добавки не тримається.', diagnosis='Здоровий', recommendations='D3 2000 МО з жовтня по квітень, сон до 23:30',
        follow_up='Через рік', clinic='Клініка «Демо»', doctor='Лікар Демо')
    for off, kind, spec, title, summ in [
        (2600, 'certificate', 'Терапевт', 'Довідка для спортзалу', 'Протипоказань немає.'),
        (2300, 'vaccination', 'Терапевт', 'Щеплення від правця', 'Наступне через 10 років.'),
        (1900, 'diagnostic', 'Кардіолог', 'ЕКГ', 'Синусовий ритм, без змін.'),
        (1600, 'procedure', 'Стоматолог', 'Пломба 36 зуба', 'Карієс, поставили світлову пломбу.'),
        (1200, 'imaging', 'Рентген', 'Рентген грудної клітки', 'Без патології, для медогляду.'),
        (880, 'visit', 'Дерматолог', 'Огляд родимок', 'Підозрілих немає, повторити через 2 роки.'),
        (700, 'visit', 'Офтальмолог', 'Перевірка зору', 'Зір 1,0 на обидва ока, сухість від екрана.'),
        (520, 'vaccination', 'Терапевт', 'Щеплення від грипу', 'Перенесло добре.'),
        (430, 'procedure', 'Стоматолог', 'Профгігієна', 'Чистка і огляд, карієсу немає.'),
        (240, 'visit', 'Стоматолог', 'Профгігієна', 'Чистка і огляд, карієсу немає.'),
        (150, 'visit', 'Ортопед', 'Біль у коліні після бігу', 'Перевантаження, тиждень без бігу і вправи ЛФК.'),
        (140, 'imaging', 'УЗД', 'УЗД колінного суглоба', 'Невеликий випіт, звʼязки цілі.'),
        (95, 'diagnostic', 'Кардіолог', 'ЕКГ і тиск', 'Норма, тиск 122/78.'),
        (20, 'visit', 'Невролог', 'Головний біль під вечір', 'Напруга шиї від компʼютера: перерви, мобільність, сон.'),
    ]:
        rec(off, kind, spec, title, summary=summ, clinic='Клініка «Демо»' if kind not in ('imaging',) else 'Діагностичний центр')
    # Мурка
    pet = []
    for off, kind, title, summ, extra in [
        (2150, 'vaccination', 'Перше щеплення', 'Комплексна вакцина.', {}),
        (2120, 'procedure', 'Стерилізація', 'Пройшло без ускладнень, шви зняли через 10 днів.', {}),
        (1500, 'visit', 'Не їла два дні', 'Стрес після переїзду, аналізи в нормі.', {'diagnosis': 'Стрес'}),
        (1100, 'lab', 'Біохімія крові', 'Нирки в нормі.', {'labs': [lab('Креатинін', '128', 'мкмоль/л', '70-160'), lab('Сечовина', '8.1', 'ммоль/л', '5-11')]}),
        (520, 'visit', 'Чистка зубів', 'Зубний камінь, чистили під седацією.', {}),
        (380, 'lab', 'Біохімія крові', 'Креатинін на верхній межі: стежити за водою.', {'labs': [lab('Креатинін', '158', 'мкмоль/л', '70-160'), lab('Сечовина', '10.4', 'ммоль/л', '5-11')]}),
        (150, 'vaccination', 'Щеплення', 'Комплексна вакцина зі сказом, переносить добре.', {}),
        (148, 'visit', 'Щорічний огляд', 'Вага трохи більша, менше сухого корму.', {}),
    ]:
        i += 1
        pet.append({'id': i, 'pet_id': 1, 'date': ds(d(off)), 'kind': kind, 'specialty': 'Ветеринар', 'title': title, 'summary': summ,
                    'labs': extra.get('labs', []), 'prescriptions': [], 'clinic': 'Ветклініка «Лапа»', **({'diagnosis': extra['diagnosis']} if 'diagnosis' in extra else {})})
    weights = [(2150, 2.6), (1800, 3.6), (1500, 3.7), (1100, 3.9), (800, 4.0), (520, 4.1), (380, 4.2), (148, 4.4)]
    return {
        'pets': [{'id': 1, 'name': 'Мурка', 'species': 'кішка', 'breed': 'метис', 'sex': 'самка', 'birth_date': ds(d(2230)),
                  'note': 'Спокійна, любить спати на ноутбуці. Боїться пилососа.',
                  'data': {'chronic': 'Креатинін на верхній межі: більше вологого корму і води.\nВага: не більше 4,5 кг.\nЗубний камінь: чистка раз на 1-2 роки.',
                           'clinics': ['Ветклініка «Лапа»', 'Цілодобова ветклініка «Демо»'],
                           'weights': [{'kg': kg, 'date': ds(d(o))} for o, kg in weights],
                           'vaccinations': [{'date': ds(d(o)), 'vaccine': v, 'next_due': ds(d(o) + timedelta(days=365))}
                                            for o, v in [(2150, 'комплексна'), (1780, 'комплексна зі сказом'), (1050, 'комплексна зі сказом'), (150, 'комплексна зі сказом')]],
                           'care': [{'k': 'Блохи й кліщі', 'v': 'щомісяця: краплі на холку'}, {'k': 'Глисти', 'v': 'раз на 3 місяці'},
                                    {'k': 'Щеплення', 'v': 'щороку'}, {'k': 'Кігті', 'v': 'раз на 2 тижні'},
                                    {'k': 'Корм', 'v': 'вологий двічі на день: сухий лише жменька'}, {'k': 'Лоток', 'v': 'щодня, повна заміна щотижня'}]}}],
        'appointments': [
            {'id': 1, 'pet_id': None, 'starts_at': at(ANCHOR + timedelta(days=4), 9, 0), 'specialty': 'Аналізи', 'doctor': None,
             'clinic': 'Лабораторія «Демо»', 'reason': 'вітамін D після курсу', 'status': 'planned'},
            {'id': 2, 'pet_id': None, 'starts_at': at(ANCHOR + timedelta(days=9), 10, 30), 'specialty': 'Стоматолог', 'doctor': 'Лікар Демо',
             'clinic': 'Клініка «Усмішка»', 'reason': 'профгігієна', 'status': 'planned'},
            {'id': 3, 'pet_id': None, 'starts_at': at(ANCHOR + timedelta(days=16), 18, 0), 'specialty': 'Фізіотерапевт', 'doctor': None,
             'clinic': 'Реабілітаційний центр', 'reason': 'коліно, програма вправ', 'status': 'planned'},
            {'id': 4, 'pet_id': 1, 'starts_at': at(ANCHOR + timedelta(days=21), 17, 0), 'specialty': 'Ветеринар', 'doctor': None,
             'clinic': 'Ветклініка «Лапа»', 'reason': 'контроль біохімії', 'status': 'planned'}],
        'records': sorted(recs + pet, key=lambda r: r['date'], reverse=True),
    }


DIARY = [  # днів тому, назва, текст, що далі
    (1, 'Тиждень без телефона в спальні', 'Сьомий вечір поспіль кладу телефон на кухні. Засинаю швидше, і зранку голова ясніша. Найважче перші 10 хвилин у ліжку: рука сама шукає телефон.', 'Тримати ще тиждень і подивитись на цифри сну.'),
    (4, 'Розмова з дружиною про відпустку', 'Вирішили цього разу без ноутбука. Я спершу напружився, а потім відчув полегшення.', 'Закрити задачі до пʼятниці, щоб нічого не висіло.'),
    (9, 'Другий мілпреп', 'Пішло швидше, ніж минулого разу: годину сорок. Чилі на другий день реально смачніший.', 'Купити ще контейнерів.'),
    (15, 'Важкий робочий день', 'Три дзвінки поспіль і дедлайн. Помітив, що ввечері рука тягнеться до доставки, коли я втомлений, а не голодний.', 'Тримати мілпреп саме для таких днів.'),
    (22, 'Чому я будую LIFE', 'Хочу бачити свій прогрес, а не відчувати його навмання. Сон, їжа і рух в одному місці.', 'Не будувати після 23:00.'),
    (30, 'Перша силова за місяць', 'Важко, але приємно. Наступного дня болить усе, і це добре.', 'Два рази на тиждень, понеділок і четвер.'),
    (41, 'Похід у гори', 'Три доби без ноутбука. Повернувся з відчуттям, що вихідні справді були вихідними.', 'Наступного разу легший рюкзак.'),
    (55, 'Про гроші', 'Подивився витрати за пів року і злякався доставки. Не забороняю, але ставлю межу.', 'Конверт «кафе й доставка» 5 000 на місяць.'),
    (70, 'День народження друга', 'Довго говорили про роботу і про те, як змінились за п\'ять років. Хочу частіше бачитись.', None),
    (88, 'Підсумки літа', 'Більше ходив пішки, менше сидів допізна. Не ідеально, але краще, ніж торік.', 'Осінь: сон до 23:30.'),
    (104, 'Відключення світла', 'Сім годин без світла, і несподівано вечір вийшов найспокійнішим за місяць: свічка, книжка, розмова.', None),
    (130, 'Що мене виснажує', 'Не робота, а відсутність кінця робочого дня. Коли ноутбук відкритий до півночі, я ніби весь час на зміні.', 'Ритуал закриття о 22:00.'),
    (160, 'Перший заплив за рік', 'Пʼятсот метрів і задихався. Через місяць уже тисяча.', None),
    (190, 'Весна', 'Вперше за довгий час гуляв просто так, без цілі і подкасту.', None),
    (230, 'Нова звичка: зарядка', 'Десять хвилин зранку. Найважче не почати, а не пропустити другий день.', 'Не пропускати двічі поспіль.'),
    (270, 'Підсумки року', 'Більше роботи, менше себе. Хочу наступний рік навпаки: менше обіцянок, більше сну.', 'Одна звичка за раз.'),
    (300, 'Поїздка до батьків', 'Тато показав старі фото. Згадав, як любив велосипед у дитинстві.', 'Знайти велосипед навесні.'),
    (340, 'Про порівняння', 'Знову залип у соцмережах на чужих успіхах. Після години скролу настрій гірший, ніж до.', 'Видалити застосунок з головного екрана.'),
    (380, 'Втома', 'Третій тиждень лягаю після першої. Тіло каже стоп, а я не слухаю.', None),
    (420, 'Новий проєкт', 'Взявся за проєкт, який давно хотів. Страшно і цікаво водночас.', None),
    (470, 'Море', 'Тиждень біля моря. Прокидався без будильника о 7:30. Значить, можу.', None),
    (520, 'Про друзів', 'Зрозумів, що бачуся з друзями лише на святах. Хочу раз на тиждень.', 'Четвер: вечеря з кимось.'),
    (600, 'Перша зарплата на новій роботі', 'Приємно, але більше тішить команда.', None),
    (680, 'Звільнився', 'Довго збирався. Тепер легше дихати, хоч і страшно.', None),
    (760, 'Карпати восени', 'Перший справжній похід з наметом. Холодно вночі, неймовірно зранку.', 'Купити нормальний спальник.'),
    (850, 'Переїзд', 'Нова квартира, нові звуки за вікном. Мурка два дні ховалась під ліжком.', None),
    (940, 'Про сон', 'Помітив: якщо лягаю до 23:30, день наступного дня просто інший.', None),
    (1050, 'Підсумки року', 'Рік виживання. Але я навчився готувати і почав бігати.', None),
    (1150, 'Біг', 'Перші 5 км без зупинки. Не швидко, але без зупинки.', None),
    (1300, 'Кіт', 'Взяли кошеня. Назвали Рудою за руду мордочку.', None),
    (1450, 'Нова мова', 'Почав вчити англійську по 15 хвилин. Duolingo і подкасти.', None),
    (1600, 'Про батьків', 'Зателефонував мамі просто так, без приводу. Вона була дуже рада.', 'Дзвонити щонеділі.'),
    (1800, 'Перша робота в дизайні', 'Нарешті роблю те, що подобається.', None),
    (2000, 'Підсумки року', 'Багато змін. Головне, що я почав записувати думки.', None),
    (2200, 'Чому щоденник', 'Пишу, бо в голові забагато всього. На папері воно стає меншим.', None),
    (2550, 'Новий рік', 'Перший запис. Хочу більше спати, більше рухатись і менше сидіти в телефоні. Подивимось, що з цього вийде.', None),
]


def make_diary():
    out = []
    for i, (off, title, text, nxt) in enumerate(DIARY, 1):
        body = text + (f'\n\n### Що далі\n\n- {nxt}' if nxt else '')
        out.append({'id': i, 'date': ds(d(off)), 'title': title, 'excerpt': text[:280], 'words': len(body.split()), 'tags': [], 'mood': None,
                    'url': None, 'origin': 'import' if i % 4 else 'life', 'sync': 'synced', 'body': body})
    return out


def make_budget():
    """Бюджет місяця: як public.budget_status(), лише вигадане (свій генератор, щоб не зсувати інші файли).
    Місяць і дні дашборд у демо ставить поточні, тут лише суми."""
    g = random.Random(20261028)
    plan, rate, esv, share = 180000, 0.06, 1902, 0.5
    m0 = ANCHOR.replace(day=1)
    day = ANCHOR.day
    dim = ((m0 + timedelta(days=32)).replace(day=1) - m0).days  # днів у місяці
    frac = day / dim
    envs = [  # ключ, назва, тип, ліміт, медіана, нотатка
        ('rent', 'Оренда', 'fixed', 15000, 15000, None),
        ('utility', 'Комуналка й інтернет', 'fixed', 3200, 3050, None),
        ('subs', 'Підписки', 'fixed', 1200, 1350, None),
        ('groceries', 'Продукти', 'variable', 12000, 12800, 'Мілпреп на тиждень'),
        ('eating', 'Кафе й доставка', 'variable', 5000, 7400, 'Головне урізання'),
        ('home', 'Речі для дому', 'variable', 4000, 4600, None),
        ('health', 'Здоров\'я і спорт', 'variable', 4500, 4200, 'Не ріжемо'),
        ('car', 'Транспорт', 'variable', 3000, 3300, None),
        ('hobby', 'Хобі й розваги', 'variable', 3000, 3600, None),
        ('gifts', 'Подарунки', 'variable', 1500, 1500, None),
        ('clothes', 'Одяг', 'variable', 2000, 1900, None),
        ('other', 'Інше', 'variable', 3500, 5200, 'Усе, що не потрапило в інші конверти'),
        ('reserve', 'Резерв на нерегулярне', 'reserve', 8000, None, 'Техніка, ремонт, ветеринар'),
    ]
    out_env = []
    for k, t, kind, lim, med, note in envs:
        if kind == 'fixed':
            sp = lim if k == 'rent' else round(lim * g.uniform(0.85, 1.05))
        elif kind == 'reserve':
            sp = round(g.uniform(2000, 6000))
        else:
            sp = round(lim * frac * g.uniform(0.55, 1.15))
        out_env.append({'key': k, 'title': t, 'kind': kind, 'limit': lim, 'median': med, 'spent': sp,
                        'today': round(g.uniform(150, 600)) if kind == 'variable' and g.random() < 0.25 else 0,
                        'left': lim - sp, 'note': note})
    spent = sum(e['spent'] for e in out_env)
    limit = sum(e['limit'] for e in out_env)
    income = 182500
    tax_reserve = round(income * rate + esv)
    var = [e for e in out_env if e['kind'] == 'variable']
    var_left = max(sum(e['limit'] - e['spent'] for e in var), 0)
    net_plan = plan * (1 - rate) - esv
    big = [
        {'id': 'demo:big1', 'tx_date': ds(d(2)), 'amount_uah': 4200, 'merchant': 'Магазин техніки', 'category': 'Техніка', 'env': 'reserve', 'confirmed': True},
        {'id': 'demo:big2', 'tx_date': ds(d(6)), 'amount_uah': 15000, 'merchant': 'Оренда квартири', 'category': 'Оренда', 'env': 'rent', 'confirmed': True},
        {'id': 'demo:big3', 'tx_date': ds(d(9)), 'amount_uah': 3600, 'merchant': 'Переказ на картку', 'category': 'Перекази', 'env': 'other', 'confirmed': False},
    ]
    hist = []
    for i in range(12, -1, -1):
        mm = (m0.replace(day=15) - timedelta(days=30 * i)).replace(day=1)
        sp = round(g.uniform(70000, 105000)) if i else spent
        hist.append({'month': ds(mm), 'spent': sp, 'income': round(g.uniform(150000, 200000)) if i else income})
    usd = usd_rate(ANCHOR)
    return {
        'month': ds(m0), 'budget_month': ds(m0), 'own': True, 'today': ds(ANCHOR), 'days': dim, 'days_left': dim - day + 1,
        'income_plan': plan, 'income': income, 'tax_rate': rate, 'esv': esv, 'save_share': share,
        'tax_reserve': tax_reserve, 'tax_reserve_plan': round(plan * rate + esv), 'tax_paid': 0,
        'limit': limit, 'spent': spent, 'red_line': round(net_plan * (1 - share)), 'save_target': round(net_plan * share),
        'saved': income - tax_reserve - spent, 'var_left': var_left, 'per_day': round(var_left / (dim - day + 1)),
        'envelopes': out_env,
        'trust': {'share': 88, 'open': 1, 'open_uah': 3600},
        'big': big, 'jars': [],
        'jar_events': [{'id': 'demo:jar1', 'at': at(d(8), 14, 20), 'title': 'Відпустка', 'amount': -3000, 'answer': 'r', 'note': 'на ремонт машини'}],
        'months': [ds(m0)],
        'goal': {'goal': {'title': 'Електромобіль', 'usd': 6000, 'by': ds(ANCHOR.replace(year=ANCHOR.year + 1, month=4, day=1)),
                          'from': ds(m0), 'note': 'Вигадана ціль для демо'},
                 'usd_rate': usd, 'saved_usd': 1450, 'tax_jar': 11000,
                 'jars': [{'title': 'Машина', 'currency': 'UAH', 'balance': round(1450 * usd), 'uah': round(1450 * usd), 'usd': 1450},
                          {'title': 'Відпустка', 'currency': 'UAH', 'balance': 38000, 'uah': 38000, 'usd': round(38000 / usd, 2)},
                          {'title': 'Подушка', 'currency': 'USD', 'balance': 2100, 'uah': round(2100 * usd), 'usd': 2100}]},
        'history': hist,
    }


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    app = make_money_app()
    files = {
        'data': make_dashboard(), 'day': make_day_views(), 'meals': make_meals(), 'money-app': app, 'money': make_finance(app),
        'car': make_car(), 'notes': make_notes(), 'meds': make_meds(), 'health': make_health(), 'diary': make_diary(),
        'meta': {'anchor': ds(ANCHOR), 'note': 'Вигадані дані для демо-режиму LIFE. Генерує tools/make_demo.py.'},
    }
    notes = files['notes']
    kinds = {}
    for n in notes:
        kinds[n['kind']] = kinds.get(n['kind'], 0) + 1
    files['data']['notes'] = {'total': len(notes), 'new': sum(n['status'] == 'new' for n in notes),
                              'week': sum(n['saved_at'][:10] >= ds(d(7)) for n in notes), 'by_kind': kinds, 'recent': []}
    # «Інші записи» дня: щоденник, нотатки, машина, лікарі того самого дня
    for off, v in files['day'].items():
        key = ds(d(int(off)))
        v['diary'] = [{'id': e['id'], 'title': e['title'], 'excerpt': e['excerpt']} for e in files['diary'] if e['date'] == key]
        v['notes'] = [{'id': n['id'], 'title': n['title'], 'kind': n['kind'], 'source': n['source']} for n in notes if n['saved_at'][:10] == key][:4]
        v['car'] = [{'title': c['title'], 'odometer': c['odometer'], 'cost': c['cost'], 'kind': c['kind']} for c in files['car']['log']
                    if c['date'] == key and c['kind'] != 'mileage']
        v['appointments'] = [{'at': r['date'] + 'T09:00:00Z', 'specialty': r['specialty'], 'doctor': r.get('doctor'), 'clinic': r.get('clinic'),
                              'pet': bool(r['pet_id'])} for r in files['health']['records'] if r['date'] == key and r['kind'] == 'visit']
    files['capital'] = make_capital(app)  # останнім, щоб не зсувати випадкові числа інших файлів
    files['portfolio'] = make_portfolio()
    files['budget'] = make_budget()
    for name, data in files.items():
        p = OUT / f'{name}.json'
        p.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
        print(f'{p.name}: {p.stat().st_size // 1024} КБ')


if __name__ == '__main__':
    main()
