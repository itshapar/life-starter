#!/usr/bin/env python3
"""Вигадані дані для розділу «Подарунки» у демо: dashboard/demo/gifts.json у форматі gifts_overview().

  python3 -I tools/demo_gifts.py

Люди з днями народження й подарунки вигадані, детерміновано (random.Random(59)). Картинок немає.
Формат: {ideas, people}.
ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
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
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'gifts.json'
R = random.Random(59)

UNI = 'універсальний'
# (назва, вид, джерело, ціна за штуку, чому, теги, скільки купував)
IDEAS = [
    ('Набір листівок з ілюстраціями', 'buy', 'prom', 85, 'Приємна дрібниця до будь-якого подарунка.', [UNI], 7),
    ('Свічка в баночці', 'buy', 'prom', 140, 'Затишно взимку, коли рано темніє.', [UNI], 9),
    ('Записник у крапку', 'buy', 'prom', 110, 'Для списків і планів на тиждень.', [UNI], 11),
    ('Набір чаю на пробу', 'buy', 'prom', 190, 'Кілька смаків замість однієї великої пачки.', [UNI], 6),
    ('Брелок-рулетка', 'buy', 'aliexpress', 55, 'Завжди під рукою, коли міряєш меблі.', [UNI], 8),
    ('Шкарпетки з візерунком', 'buy', 'prom', 90, 'Смішний подарунок, який справді носять.', [UNI], 12),
    ('Пляшка для води скляна', 'buy', 'prom', 360, 'Красива на робочому столі.', [], None),
    ('Органайзер для дрібниць', 'print', 'makerworld', None, 'Друкується за вечір, колір на вибір.', ['3д'], None),
    ('Тримач для навушників', 'print', 'makerworld', None, 'Кріпиться під стіл.', ['3д', 'геймер'], None),
    ('Годівниця для птахів', 'print', 'manual', None, 'Своя модель для друку.', ['3д'], None),
    ('Настільна гра для компанії', 'buy', 'prom', 650, 'На вечори без телефонів.', [], None),
    ('Майстер-клас з кераміки', 'experience', 'manual', 1200, 'Враження замість речі.', [], None),
]
# (ім'я, хто, місяць, день, рік, approx). Замість імен ролі: у демо не має бути людських імен (сторож шукає справжні)
PEOPLE = [
    ('Дружина', 'дружина', 2, 14, None, False),
    ('Тато', 'тато', 11, 12, 1968, False),
    ('Мама', 'мама', 3, 8, None, False),
    ('Брат', 'брат', 12, 3, 2001, False),
    ('Друг зі школи', 'друг', 11, 29, None, True),
    ('Бабуся', 'бабуся', None, None, None, False),
    ('Друг з роботи', 'друг', None, None, None, False),
]
GIVEN = [('Фітнес-браслет', 'buy', 1450, 'Бабуся', 70), ('Кабель USB-C на ключі', 'buy', 61, 'Брат', 330), ('Підставка для телефона', 'print', None, 'Друг зі школи', 25)]



def iso(d, h=12):
    return datetime(d.year, d.month, d.day, h, tzinfo=timezone.utc).isoformat()


def main():
    ideas = []
    for i, (t, kind, src, price, why, tags, qty) in enumerate(IDEAS):
        status = 'planned' if i in (1, 8) else 'bought' if i == 6 else 'skip' if i == 11 else 'idea'
        made = ANCHOR - timedelta(days=R.randint(5, 200))
        ideas.append({'id': i + 1, 'title': t, 'kind': kind, 'source': src, 'ref': None, 'url': None, 'img': None,
                      'price': price, 'price_uah': price, 'currency': 'UAH', 'print_g': round(R.uniform(12, 60)) if kind == 'print' else None,
                      'print_min': None, 'why': why, 'note': None, 'tags': tags, 'for_whom': ['будь-хто'] if UNI in tags else [], 'occasions': [],
                      'status': status, 'given_to': None, 'given_at': None, 'seed': None, 'qty_bought': qty,
                      'created_at': iso(made), 'updated_at': iso(made)})
    for n, (t, kind, price, who, ago) in enumerate(GIVEN):
        d = ANCHOR - timedelta(days=ago)
        ideas.append({'id': 100 + n, 'title': t, 'kind': kind, 'source': 'manual', 'ref': None, 'url': None, 'img': None,
                      'price': price, 'price_uah': price, 'currency': 'UAH', 'print_g': 17 if kind == 'print' else None, 'print_min': None,
                      'why': None, 'note': None, 'tags': [], 'for_whom': [], 'occasions': [], 'status': 'given', 'given_to': who,
                      'given_at': d.isoformat(), 'seed': None, 'qty_bought': None, 'created_at': iso(d), 'updated_at': iso(d)})
    people = [{'id': i + 1, 'name': n, 'relation': r, 'month': m, 'day': d, 'year': y, 'approx': a,
               'note': 'Дата з календаря, перевір.' if a else None, 'source': 'demo'} for i, (n, r, m, d, y, a) in enumerate(PEOPLE)]
    OUT.write_text(json.dumps({'ideas': ideas, 'people': people}, ensure_ascii=False, separators=(',', ':')))
    print(OUT, f'{OUT.stat().st_size // 1024} КБ, подарунків {len(ideas)}, людей {len(people)}')


if __name__ == '__main__':
    main()
