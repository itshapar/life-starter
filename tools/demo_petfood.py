#!/usr/bin/env python3
"""Демо для «Улюбленця»: покупки корму (як public.pet_food_overview()) → dashboard/demo/petfood.json.

Усе вигадане, фіксоване зерно. Запуск: python3 -I tools/demo_petfood.py
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'petfood.json'
ANCHOR = DEMO_TODAY
R = random.Random(2410)

WET = ('Вологий корм, паучі 85 г', 'wet', 85, 36)       # назва, вид, грамів в одиниці, ціна за одиницю
DRY = ('Сухий корм для стерилізованих, 2 кг', 'dry', 2000, 740)
EXTRA = [('Ласощі для зубів, 60 г', 'treat', 60, 85), ('Наповнювач силікагелевий, 10 л', 'other', None, 520)]


def main():
    buys, spend = [], []
    day = ANCHOR - timedelta(days=380)
    i = 0
    while day < ANCHOR - timedelta(days=20):
        items = []
        n = R.choice([30, 30, 36, 40])
        items.append({'name': WET[0], 'kind': WET[1], 'qty': n, 'unit_g': WET[2], 'price': n * WET[3]})
        if R.random() < 0.4:
            items.append({'name': DRY[0], 'kind': DRY[1], 'qty': 1, 'unit_g': DRY[2], 'price': DRY[3]})
        if R.random() < 0.5:
            name, kind, g, p = R.choice(EXTRA)
            q = 2 if kind == 'treat' else 1
            items.append({'name': name, 'kind': kind, 'qty': q, 'unit_g': g, 'price': q * p})
        total = sum(x['price'] for x in items)
        buys.append({'id': i + 1, 'pet_id': 1, 'day': day.isoformat(), 'store': 'Зоомагазин', 'tx_id': f'demo:pf{i}',
                     'external_id': f'demo:{i}', 'items': items, 'total_uah': total, 'source': 'demo', 'note': None, 'data': {}})
        spend.append({'id': f'demo:pf{i}', 'day': day.isoformat(), 'merchant': 'Зоомагазин', 'uah': total, 'category': 'e:pets/pet-food'})
        i += 1
        day += timedelta(days=R.randint(30, 44))
    out = {'buys': buys, 'spend': spend, 'generated_at': f'{ANCHOR.isoformat()}T20:00:00Z'}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(OUT.name, len(buys), 'покупок')


if __name__ == '__main__':
    main()
