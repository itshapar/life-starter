#!/usr/bin/env python3
"""Вигадані дані для розділу «Комуналка» у демо: dashboard/demo/utils.json у форматі utilities_overview().

  python3 -I tools/demo_utils.py

Квартира з березня 2022, споживання світла з сезонністю, детерміновано (random.Random(157)).
Ціни для населення справжні (публічні), двозонний лічильник з лютого 2025. Перші 7 місяців без показань.
Нарахування будинку за статтями (утримання, вивіз, вода, опалення взимку), два місяці без квитанції,
один місяць лише сумою без статей, один перерахунок. Оплати вигадані, назви послуг загальні (labels). Місяці 'YYYY-MM' app.js не зсуває, дати оплат зсуває.
"""
import json
import random
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'utils.json'
R = random.Random(157)
TAR = [('2021-01', 1.68, None, None, None, 'Одна ціна для населення'),
       ('2021-10', 1.68, None, 1.44, 250, 'До 250 кВт·год за місяць увесь обсяг по 1,44'),
       ('2023-06', 2.64, 1.32, None, None, 'Підвищення з 1 червня 2023'),
       ('2024-06', 4.32, 2.16, None, None, 'Підвищення з 1 червня 2024; вночі вдвічі дешевше')]
SEASON = [1.35, 1.3, 1.1, 0.95, 0.85, 0.8, 0.85, 0.85, 0.85, 0.95, 1.1, 1.3]


def tariff(ym):
    return [t for t in TAR if t[0] <= ym][-1]


def ymadd(ym, k):
    t = int(ym[:4]) * 12 + int(ym[5:7]) - 1 + k
    return f'{t // 12}-{t % 12 + 1:02d}'


def main():
    months, pays = [], []
    cur = DEMO_TODAY.strftime('%Y-%m')
    ym, last = '2022-03', ymadd(cur, -1)
    rd, rn = 9120, None
    i = 0
    while ym <= last:
        k = round(255 * SEASON[int(ym[5:7]) - 1] * R.uniform(0.85, 1.15))
        t = tariff(ym)
        est = i < 7
        two = ym >= '2025-02'
        if two:
            n = round(k * R.uniform(0.25, 0.42))
            d = k - n
            if rn is None:
                rd_s, rn_s = 0, 0
                rd, rn = 0, 0
            else:
                rd_s, rn_s = rd, rn
            rd, rn = rd + d, rn + n
            c = round(d * t[1] + n * t[2], 2)
            row = dict(rsd=rd_s, rsn=rn_s, red=rd, ren=rn, kwh=k, day=d, night=n)
        else:
            price = t[3] if t[3] and k <= t[4] else t[1]
            c = round(k * price, 2)
            row = dict(rsd=None if est else rd, rsn=None, red=None if est else rd + k, ren=None, kwh=k, day=None, night=None)
            rd += k
        months.append(dict(service='power', ym=ym, charged=c, paid=None, balance=-c, est=est, note=None, **row))
        i += 1
        ym = ymadd(ym, 1)
    # платимо рахунок наступного місяця, іноді двома місяцями разом
    for j, m in enumerate(months):
        nxt = months[j + 1] if j + 1 < len(months) else None
        if nxt is None:
            months.append(dict(service='power', ym=ymadd(m['ym'], 1), rsd=m['red'], rsn=m['ren'], red=None, ren=None, kwh=None,
                               day=None, night=None, charged=None, paid=m['charged'], balance=0, est=False, note='Місяць триває'))
            pays.append(dict(d=f"{ymadd(m['ym'], 1)}-05", uah=m['charged'], svc='power', who='YASNO'))
            break
        nxt['paid'] = m['charged']
        if nxt['ym'] >= '2025-01':
            pays.append(dict(d=f"{nxt['ym']}-{R.randint(3, 20):02d}", uah=m['charged'], svc='power', who='YASNO'))
    for y in range(2025, DEMO_TODAY.year + 1):
        for mo in range(1, 13):
            ym = f'{y}-{mo:02d}'
            if ym > cur:
                break
            pays.append(dict(d=f'{ym}-{R.randint(5, 25):02d}', uah=round(R.uniform(640, 980), 2), svc='house', who='Управитель'))
            if mo in (1, 2, 3, 4, 11, 12) or R.random() < 0.3:
                pays.append(dict(d=f'{ym}-{R.randint(5, 25):02d}', uah=round(R.uniform(350, 1700), 2), svc='gerc', who='Вода й тепло'))
    pays.append(dict(d='2025-12-10', uah=1500, svc='other', who='Внесок на ремонт ліфта'))
    pays.append(dict(d='2024-12-30', uah=21480, svc='year', who=''))
    pays.append(dict(d='2023-12-30', uah=15360, svc='year', who=''))
    # нарахування управителя за статтями: утримання, вивіз, вода, опалення з жовтня по квітень; два місяці без квитанції
    charges, ym = [], '2022-03'
    while ym <= last:
        mo = int(ym[5:7])
        if ym not in ('2023-07', '2024-08'):
            up = 8.1 if ym < '2023-06' else 11.4 if ym < '2024-06' else 12.6
            charges.append(dict(p='demo', ym=ym, item='upkeep', uah=round(41.5 * up, 2), qty=41.5, tariff=up))
            charges.append(dict(p='demo', ym=ym, item='tpv', uah=round(R.uniform(38, 62), 2), qty=None, tariff=None))
            m3 = round(R.uniform(5, 11), 1)
            charges.append(dict(p='demo', ym=ym, item='water', uah=round(m3 * 30.384, 2), qty=m3, tariff=30.384))
            if mo in (11, 12, 1, 2, 3):
                g = round(R.uniform(0.5, 0.95) * SEASON[mo - 1], 3)
                charges.append(dict(p='demo', ym=ym, item='heat', uah=round(g * 1654.41, 2), qty=g, tariff=1654.41))
                charges.append(dict(p='demo', ym=ym, item='heat_mzk', uah=round(R.uniform(5, 120), 2), qty=None, tariff=None))
            if R.random() < 0.15:
                charges.append(dict(p='demo', ym=ym, item='lift', uah=round(R.uniform(20, 300), 2), qty=None, tariff=None))
            if ym >= '2025-05':
                charges.append(dict(p='demo', ym=ym, item='mzk', uah=round(R.uniform(15, 35), 2), qty=None, tariff=None))
            if ym == '2024-02':
                charges.append(dict(p='demo', ym=ym, item='recalc', uah=-812.4, qty=None, tariff=None))
            if ym == ymadd(last, -1):
                charges.append(dict(p='demo', ym=ym, item='water_fix', uah=36.5, qty=None, tariff=None))
        ym = ymadd(ym, 1)
    # місяці будинку: сума за місяць = статті без перерахунків; один місяць лише сумою, без статей (рахунок відновлено з оплати)
    for ym in sorted({c['ym'] for c in charges}):
        s = round(sum(c['uah'] for c in charges if c['ym'] == ym and c['item'] != 'recalc'), 2)
        months.append(dict(service='house', ym=ym, rsd=None, rsn=None, red=None, ren=None, kwh=None, day=None, night=None,
                           charged=s, paid=None, balance=None, est=False, note=None, src='demo'))
    charges = [c for c in charges if c['ym'] != '2022-09']
    pays.sort(key=lambda p: p['d'])
    tariffs = [dict(service='power', **{'from': t[0]}, price=t[1], night=t[2], low=t[3], limit=t[4], note=t[5]) for t in TAR]
    OUT.write_text(json.dumps({'months': months, 'charges': charges, 'tariffs': tariffs, 'pays': pays, 'prov': {'demo': 'Управитель'},
                               'labels': {'house': 'Управитель будинку', 'gerc': 'Вода й тепло'}},
                              ensure_ascii=False, separators=(',', ':')))
    print(OUT, len(months), len(pays))


if __name__ == '__main__':
    main()
