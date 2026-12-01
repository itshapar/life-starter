#!/usr/bin/env python3
"""Вигадані дані для вкладки «Гроші» → «Маркетплейси» у демо: dashboard/demo/marketplaces.json
у форматі marketplace_overview() (сирі чеки й списання банку).

  python3 -I tools/demo_marketplaces.py

Усе вигадане, детерміновано (random.Random(41)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
Rozetka лише чеками, AliExpress списаннями з чеками на окремі товари, Prom списаннями з чеками,
Temu і OLX лише списаннями: так само, як рахує дашборд.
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
START = date(2025, 1, 1)
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'marketplaces.json'
R = random.Random(41)
LOCAL_TZ = timezone(timedelta(hours=2))

ROZETKA = [
    ('Кава в зернах Demo Roast Espresso 1 кг', 899, 'Rozetka'), ('Кава в зернах Demo Roast Colombia 1 кг', 949, 'Rozetka'),
    ('Туалетний папір Demo Soft 3 шари 24 рулони', 799, 'Rozetka'), ('Гель для прання Demo Clean 4 л', 649, 'Rozetka'),
    ('Фільтри для кави №4 100 шт', 129, 'Rozetka'), ('Кабель USB-C to USB-C 100W 2 м', 299, 'Rozetka'),
    ('Мережевий зарядний пристрій 30W USB-C', 349, 'Rozetka'), ('Блендер занурювальний 800W', 1399, 'Rozetka'),
    ('Навушники бездротові Demo Buds', 2499, 'ТОВ «Гаджет Плюс»'), ('Електрична зубна щітка Demo Sonic', 1899, 'Rozetka'),
    ('Шампунь для волосся 1 л', 329, 'Rozetka'), ('Контейнер для сипких продуктів 1,8 л', 149, 'ФОП Посуд Дім'),
    ('Органайзер для кабелів 6 шт', 99, 'ФОП Посуд Дім'), ('Пароочисник Demo Steam', 4999, 'Rozetka'),
    ('Кігтеточка-лежанка для кішок', 599, 'Зоосвіт'), ('Футболка бавовняна чоловіча L', 449, 'Одяг UA'),
    ('Ваги кухонні електронні', 329, 'Rozetka'), ('Смарт-лампочка E27 RGB', 899, 'Rozetka'),
]
PROM = [
    ('Набір вішаків дерев\'яних 10 шт', 340, 'Дім і кухня'), ('Килимок для ванної 50×80', 260, 'Дім і кухня'),
    ('Горщик керамічний 18 см', 220, 'Сад і город'), ('Ґрунт універсальний 10 л', 150, 'Сад і город'),
    ('Банки для спецій 6 шт', 310, 'Дім і кухня'), ('Рушник вафельний 2 шт', 230, 'Текстиль Дім'),
    ('Гачки самоклейні 8 шт', 95, 'Дім і кухня'), ('Скакалка швидкісна', 270, 'Спорт Дім'),
    ('Подушка для шиї дорожня', 380, 'Подорожі UA'), ('Батарейки AA 4 шт', 160, 'Енергія'),
]
ALI = [
    ('Desk Cable Clips 10pcs', 70), ('Silicone Baking Mat', 140), ('Kitchen Timer Magnetic', 90),
    ('Reusable Produce Bags 6pcs', 160), ('Phone Stand Aluminum', 210), ('USB-C Hub 4 Ports', 480),
    ('Plant Watering Spikes 4pcs', 75), ('Keychain Bottle Opener', 45), ('Shoe Deodorizer Balls', 110),
    ('Laptop Sleeve 14 inch', 520), ('LED Strip 2 m USB', 190), ('Mini Screwdriver Set', 230), ('Travel Adapter EU-UK', 150),
]
PAYS = ['Apple Pay', 'Apple Pay', 'Apple Pay', 'Google Pay', 'Monobank. Оплата частинами 3 платежі', 'Оплата під час отримання товару']


def at(d, h=None):
    h = R.randint(9, 22) if h is None else h
    return datetime(d.year, d.month, d.day, h, R.randint(0, 59), tzinfo=LOCAL_TZ).astimezone(timezone.utc).isoformat()


def days():
    d = START
    while d <= ANCHOR:
        yield d
        d += timedelta(days=1)


receipts, charges = [], []
rid = 1000
for d in days():
    # Rozetka: приблизно раз на 8 днів, кава й папір частіше
    if R.random() < 0.12:
        n = R.choice([1, 1, 1, 2, 2, 3])
        picks = R.sample(ROZETKA[:2] * 3 + ROZETKA, n)
        seen = {}
        for name, price, store in picks:
            seen[name] = (price, store)
        items = [{'name': k, 'qty': 1, 'price': v[0]} for k, v in seen.items()]
        total = sum(i['price'] for i in items)
        rid += 1
        big = any(i['price'] > 1500 for i in items)
        receipts.append({'id': rid, 'mp': 'rozetka', 'at': at(d), 'total': total, 'store': list(seen.values())[0][1], 'items': items,
                         'delivery': None, 'pay': PAYS[4] if big and R.random() < 0.5 else R.choice(PAYS[:4] + PAYS[5:]),
                         'order': str(800000000 + rid), 'tx': None if big else f'demo:{rid}', 'flow': 'spend', 'src': 'rozetka-cabinet'})
    # Prom: раз на 14 днів, чек є у двох з трьох
    if R.random() < 0.07:
        name, price, store = R.choice(PROM)
        q = R.choice([1, 1, 2])
        tx = f'demo:p{d.isoformat()}'
        dl = R.choice([0, 0, 70, 80])
        charges.append({'id': tx, 'mp': 'prom', 'd': d.isoformat(), 'at': at(d), 'uah': price * q + dl, 'm': 'Prom.ua', 'note': None,
                        'acc': 'Картка', 'cat': 'e:home/goods', 'flow': 'spend', 'rid': None})
        if R.random() < 0.66:
            rid += 1
            receipts.append({'id': rid, 'mp': 'prom', 'at': at(d), 'total': price * q + dl, 'store': store,
                             'items': [{'name': name, 'qty': q, 'price': price * q}], 'delivery': dl or None, 'pay': None,
                             'order': None, 'tx': tx, 'flow': 'spend', 'src': 'bill'})
    # AliExpress: кошик раз на місяць, кожен товар окремим чеком
    if R.random() < 0.035:
        cart = R.sample(ALI, R.choice([1, 2, 3, 4]))
        total = sum(p for _, p in cart)
        charges.append({'id': f'demo:a{d.isoformat()}', 'mp': 'aliexpress', 'd': d.isoformat(), 'at': at(d), 'uah': total + R.randint(0, 9),
                        'm': 'AliExpress', 'note': None, 'acc': 'Картка', 'cat': 'e:aliexpress', 'flow': 'spend', 'rid': None})
        for name, p in cart:
            rid += 1
            receipts.append({'id': rid, 'mp': 'aliexpress', 'at': at(d - timedelta(days=R.choice([0, 1]))), 'total': p, 'store': None,
                             'items': [{'name': name, 'qty': 1, 'price': round(p / 41.5, 2)}], 'delivery': None, 'pay': None,
                             'order': None, 'tx': None, 'flow': 'spend', 'src': 'bill'})
    # Temu й OLX: лише банк
    if d >= date(2026, 2, 1) and d <= date(2026, 6, 30) and R.random() < 0.06:
        charges.append({'id': f'demo:t{d.isoformat()}', 'mp': 'temu', 'd': d.isoformat(), 'at': at(d), 'uah': R.randint(180, 900),
                        'm': 'Temu', 'note': None, 'acc': 'Картка', 'cat': 'e:home/goods', 'flow': 'spend', 'rid': None})
    if R.random() < 0.015:
        charges.append({'id': f'demo:o{d.isoformat()}', 'mp': 'olx', 'd': d.isoformat(), 'at': at(d), 'uah': R.choice([450, 800, 1200, 2500]),
                        'm': 'olx', 'note': R.choice([None, 'Вживаний рюкзак', 'Полиця для взуття']), 'acc': 'Картка', 'cat': 'e:home/goods',
                        'flow': 'spend', 'rid': None})

# два повернення
charges.append({'id': 'demo:ref1', 'mp': 'aliexpress', 'd': '2026-07-18', 'at': at(date(2026, 7, 18)), 'uah': -220, 'm': 'Скасування. AliExpress',
                'note': None, 'acc': 'Картка', 'cat': 'e:aliexpress', 'flow': 'spend', 'rid': None})
charges.append({'id': 'demo:ref2', 'mp': 'prom', 'd': '2026-03-04', 'at': at(date(2026, 3, 4)), 'uah': -390, 'm': 'Скасування. prom.ua',
                'note': None, 'acc': 'Картка', 'cat': 'e:home/goods', 'flow': 'spend', 'rid': None})

receipts.sort(key=lambda r: r['at'])
charges.sort(key=lambda c: c['d'])
OUT.write_text(json.dumps({'at': at(ANCHOR, 12), 'receipts': receipts, 'charges': charges}, ensure_ascii=False))
print(f'{OUT}: {len(receipts)} чеків, {len(charges)} списань')
