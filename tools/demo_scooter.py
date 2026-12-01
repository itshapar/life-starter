#!/usr/bin/env python3
"""Вигадані дані для розділу «Самокат» у демо: dashboard/demo/scooter.json у форматі scooter_overview().

  python3 -I tools/demo_scooter.py

Усе вигадане, детерміновано (random.Random(5)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
"""
import json
import random
from datetime import date, timedelta
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
BOUGHT = date(2026, 4, 18)
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'scooter.json'
R = random.Random(5)


def main():
    log, n, odo = [], 0, 340

    def add(day, kind, km=None, uah=None, note=None, source='telegram', data=None):
        nonlocal n
        n += 1
        log.append({'id': n, 'day': day.isoformat(), 'kind': kind, 'odometer_km': km, 'uah': uah, 'note': note, 'source': source, 'data': data or {}})

    add(BOUGHT, 'odometer', odo, note='У день покупки', source='manual', data={'approx': True})
    day = BOUGHT
    while day < ANCHOR - timedelta(days=3):
        gap = R.randint(8, 16)
        rain = day.month in (10, 11)
        odo += round(gap * R.uniform(6, 11 if not rain else 7))
        day += timedelta(days=gap)
        add(day, 'odometer', odo, note=R.choice(['Скрін із застосунку', 'Скрін із застосунку', 'З дисплея']))
    for off, kind, uah, note in [(16, 'parts', 650, 'Тримач для телефона'), (44, 'service', 800, 'Налаштування гальм'),
                                 (95, 'repair', 450, 'Камера заднього колеса'), (130, 'parts', 1200, 'Нові покришки, безкамерні'),
                                 (160, 'service', 600, 'Змащення й підтяжка'), (178, 'other', 350, 'Замок-трос')]:
        dd = BOUGHT + timedelta(days=off)
        if dd < ANCHOR:
            add(dd, kind, uah=uah, note=note)
    log.sort(key=lambda x: (x['day'], x['id']))
    spend = [{'id': 'demo:sc1', 'day': BOUGHT.isoformat(), 'merchant': 'Оголошення OLX', 'uah': 19500, 'note': 'вживаний, 340 км'}]
    spend += [{'id': f'demo:sc{i + 2}', 'day': x['day'], 'merchant': 'Сервіс самокатів' if x['kind'] in ('service', 'repair') else 'Rozetka',
               'uah': x['uah'], 'note': x['note']} for i, x in enumerate(l for l in log if l['uah'])]
    for x in log:
        if x['uah']:
            x['uah'] = None  # ці витрати вже з банку (spend), у журналі лише подія
    data = {
        'scooter': {'id': 1, 'name': 'Електросамокат', 'bought_on': BOUGHT.isoformat(), 'odo_at_purchase': 340, 'battery_wh': 477,
                    'wh_per_km': 15, 'home_share': 0.5, 'tariff_uah_kwh': 4.32, 'alt_uah_per_km': 18, 'note': None,
                    'data': {'odo_approx': True, 'alts': [
                        {'k': 'taxi', 't': 'Таксі', 'per_km': 18, 'how': 'таксі по місту, оцінка'},
                        {'k': 'bus', 't': 'Маршрутка', 'trip_uah': 30, 'trip_km': 5, 'how': '30 ₴ в один бік; поїздка ~5 км'},
                        {'k': 'car', 't': 'Своя машина', 'l_per_100': 8.5, 'fuel_uah': 86, 'fuel': 'А-95', 'how': 'лише пальне'}]}},
        'log': log, 'spend': spend, 'generated_at': f'{ANCHOR.isoformat()}T20:00:00Z',
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    print(f'{OUT}: {len(log)} записів, {odo - 340} км')


if __name__ == '__main__':
    main()
