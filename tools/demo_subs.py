#!/usr/bin/env python3
"""Вигадані дані для розділу «Підписки» в демо: dashboard/demo/subs.json.

Формат як у RPC subscriptions_overview().
Сервіси й суми вигадані, зі справжніми даними нічого спільного. Дати від ANCHOR,
дашборд у демо зсуває їх так, щоб ANCHOR став сьогодні.

Запуск: python3 -I tools/demo_subs.py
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
FX = {'USD': 41.6, 'EUR': 48.3, 'UAH': 1.0}
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'subs.json'
rnd = random.Random(42)

# назва, сума, валюта, період, хто платить, статус, категорія, день місяця, скільки списань, нотатка, особливості
SUBS = [
    ('Spotify Premium', 99, 'UAH', 'month', 'me', 'active', 'Підписки', 3, 14, None, {}),
    ('YouTube Premium', 149, 'UAH', 'month', 'me', 'active', 'Підписки', 12, 14, None, {}),
    ('Apple Music', 169, 'UAH', 'month', 'me', 'active', 'Підписки', 19, 5, None, {}),
    ('iCloud+ 200 ГБ', 2.99, 'USD', 'month', 'me', 'active', 'Підписки', 8, 14, None, {}),
    ('ChatGPT Plus', 20, 'USD', 'month', 'me', 'active', 'Підписки', 21, 9, None, {}),
    ('Netflix', 279, 'UAH', 'month', 'me', 'active', 'Підписки', 29, 13, None, {'was': 249, 'raised_at': 1}),
    ('Headspace', 12.99, 'USD', 'month', 'me', 'active', 'Підписки', 5, 6, None, {'stale_days': 52}),
    ('Мобільний зв\'язок', 250, 'UAH', 'month', 'me', 'active', 'Мобільний зв\'язок', 1, 14, None, {}),
    ('Домашній інтернет', 300, 'UAH', 'month', 'me', 'active', 'Інтернет', 15, 14, None, {}),
    ('Домен сайту', 14, 'USD', 'year', 'me', 'active', 'Підписки', 9, 2, 'Продовжується раз на рік', {'yearly_due_in': 17}),
    ('Duolingo', 0, 'UAH', 'month', 'me', 'trial', 'Підписки', 2, 0, 'Пробний тиждень, далі 349 ₴ на місяць', {'trial_amount': 349, 'due_in': 4}),
    ('Notion Plus', 10, 'USD', 'month', 'business', 'active', 'Підписки', 11, 12, None, {}),
    ('Figma Professional', 15, 'USD', 'month', 'business', 'active', 'Підписки', 6, 14, None, {'was': 12, 'raised_at': 4}),
    ('Webflow', 18, 'USD', 'month', 'business', 'active', 'Підписки', 24, 8, None, {}),
    ('Claude Max', 100, 'USD', 'month', 'company', 'active', 'Підписки', 17, 4, 'Оплачує роботодавець', {}),
    ('Jira', 8.6, 'USD', 'month', 'company', 'active', 'Підписки', 27, 7, 'Компенсує компанія', {}),
    ('MEGOGO', 199, 'UAH', 'month', 'me', 'cancelled', 'Підписки', 10, 6, None, {'ended_ago': 140}),
    ('Adobe Creative Cloud', 22.99, 'USD', 'month', 'business', 'cancelled', 'Підписки', 14, 9, None, {'ended_ago': 75, 'after_cancel': True}),
    ('Канва Pro', 6.5, 'USD', 'month', 'business', 'cancelled', 'Підписки', 22, 4, None, {'ended_ago': 210}),
]

FLOW = {'me': 'spend', 'business': 'business', 'company': 'work'}
ACC = {'me': 'Чорна картка', 'business': 'Картка ФОП', 'company': 'Чорна картка'}


def month_back(d: date, n: int, day: int) -> date:
    y, m = d.year, d.month - n
    while m <= 0:
        m += 12
        y -= 1
    while m > 12:
        m -= 12
        y += 1
    return date(y, m, min(day, 28))


def main() -> None:
    subs = []
    for i, (name, amt, cur, period, who, status, cat, dom, n, note, x) in enumerate(SUBS, start=1):
        charges = []
        if status == 'cancelled':
            last = ANCHOR - timedelta(days=x['ended_ago'])
        elif x.get('stale_days'):
            last = ANCHOR - timedelta(days=x['stale_days'])
        else:
            last = month_back(ANCHOR, 0, dom)
            if last > ANCHOR:
                last = month_back(ANCHOR, 1, dom)
        for k in range(n):
            if period == 'year':
                d = date(last.year - k, last.month, last.day)
            else:
                d = month_back(last, k, last.day)
            a = amt
            if x.get('was') and k >= x['raised_at']:
                a = x['was']
            u = round(a * FX[cur] * (1 + rnd.uniform(-0.012, 0.012)), 2) if cur != 'UAH' else float(a)
            charges.append({'d': d.isoformat(), 'a': a, 'c': cur, 'u': u, 'f': FLOW[who], 'acc': ACC[who]})
        if x.get('after_cancel'):
            d = ANCHOR - timedelta(days=x['ended_ago'] - 30)
            charges.insert(0, {'d': d.isoformat(), 'a': amt, 'c': cur, 'u': round(amt * FX[cur], 2), 'f': FLOW[who], 'acc': ACC[who]})

        if period == 'year':
            next_due = ANCHOR + timedelta(days=x['yearly_due_in'])
            charges = [dict(c, d=date(next_due.year - 1 - j, next_due.month, next_due.day).isoformat()) for j, c in enumerate(charges)]
        elif status == 'trial':
            next_due = ANCHOR + timedelta(days=x['due_in'])
        elif status == 'cancelled':
            next_due = month_back(date.fromisoformat(charges[0]['d']), -1, dom)
        else:
            next_due = month_back(last, -1, last.day)

        price = x.get('trial_amount', amt)
        monthly = price * FX[cur] / (12 if period == 'year' else 1)
        last_on = charges[0]['d'] if charges else None
        cancelled_on = None
        if status == 'cancelled':
            cancelled_on = (ANCHOR - timedelta(days=x['ended_ago'] - 20)).isoformat()
        overdue = (ANCHOR - next_due).days if status in ('active', 'trial') and next_due < ANCHOR else None
        subs.append({
            'id': i,
            'name': name,
            'amount': price,
            'currency': cur,
            'period': period,
            'category_id': 'e:subscriptions',
            'category': cat,
            'paid_by': who,
            'status': status,
            'started_on': charges[-1]['d'] if charges else ANCHOR.isoformat(),
            'cancelled_on': cancelled_on,
            'next_due': next_due.isoformat(),
            'url': None,
            'note': note,
            'source': 'auto' if charges else 'manual',
            'manual': [],
            'charges': charges,
            'monthly_uah': round(monthly, 2),
            'yearly_uah': round(monthly * 12, 2),
            'last_charge_on': last_on,
            'charged_after_cancel': charges[0]['d'] if x.get('after_cancel') else None,
            'days_overdue': overdue,
            'updated_at': f'{ANCHOR.isoformat()}T03:20:00+00:00',
        })

    order = {'active': 0, 'trial': 0, 'paused': 1, 'cancelled': 2}
    subs.sort(key=lambda s: (order[s['status']], -s['monthly_uah']))
    data = {
        'subs': subs,
        'fx': {'USD': FX['USD'], 'EUR': FX['EUR']},
        'today': ANCHOR.isoformat(),
        'generated_at': f'{ANCHOR.isoformat()}T09:00:00+00:00',
        'demo': True,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{OUT}: {len(subs)} підписок')


if __name__ == '__main__':
    main()
