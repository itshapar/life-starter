"""Демо для вкладки «Майбутні витрати» в «Бюджеті»: dashboard/demo/planned.json (вигадане).
Запуск: python3 -I tools/demo_planned.py. Дати від «сьогодні» демо (DEMO_TODAY)."""
import json, pathlib
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())
ANCHOR = DEMO_TODAY.isoformat()
from datetime import timedelta as _td


def mon(k):  # перше число місяця через k місяців від «сьогодні»
    t = DEMO_TODAY.year * 12 + DEMO_TODAY.month - 1 + k
    return f'{t // 12}-{t % 12 + 1:02d}-01'


def day(k):
    return (DEMO_TODAY + _td(days=k)).isoformat()


out = {
    'today': ANCHOR,
    'cushion': {'usd': 6420, 'usd_rate': 41.6, 'eur_rate': 48.2, 'parts': [
        {'t': 'Готівка $', 'g': 'cash', 'amt': 6000, 'ccy': 'USD', 'uah': 249600, 'as_of': day(-16)},
        {'t': 'Подушка', 'g': 'jars', 'amt': 17500, 'ccy': 'UAH', 'uah': 17500, 'as_of': None}]},
    'loan': {'title': 'Позика на машину', 'by': day(120), 'repay_until': day(300)},
    'items': [
        {'id': 1, 'title': 'Поїздка в гори', 'amount': 1200, 'currency': 'USD', 'kind': 'out', 'due_month': mon(1), 'approx': True,
         'pool': 'cushion', 'status': 'planned', 'category_id': 'e:travel', 'note': 'Житло й підйомники на чотирьох. Квитки окремо.', 'candidates': []},
        {'id': 2, 'title': 'Операція коту', 'amount': 28000, 'currency': 'UAH', 'kind': 'out', 'due_month': mon(1), 'approx': True,
         'pool': 'cushion', 'status': 'planned', 'category_id': 'e:pets/veterinary', 'note': 'Після контрольного огляду.', 'candidates': []},
        {'id': 3, 'title': 'Повернення боргу від друга', 'amount': 200, 'currency': 'USD', 'kind': 'in', 'due_month': mon(0), 'approx': True,
         'pool': 'cushion', 'status': 'planned', 'category_id': None, 'note': 'Обіцяв готівкою.', 'candidates': []},
        {'id': 4, 'title': 'Комісії за зняття й обмін', 'amount': 15, 'currency': 'USD', 'kind': 'fee', 'due_month': mon(1), 'approx': True,
         'pool': 'cushion', 'status': 'planned', 'category_id': None, 'note': 'Зняття 1% і курс обмінника.', 'candidates': []},
        {'id': 5, 'title': 'Нова гума', 'amount': 14000, 'currency': 'UAH', 'kind': 'out', 'due_month': mon(0), 'approx': False,
         'pool': 'month', 'status': 'planned', 'category_id': 'e:transport', 'note': 'Комплект з монтажем.', 'candidates': []},
        {'id': 6, 'title': 'Страховка машини', 'amount': 9500, 'currency': 'UAH', 'kind': 'out', 'due_month': mon(3), 'approx': False,
         'pool': 'undecided', 'status': 'planned', 'category_id': 'e:transport', 'note': 'Поліс закінчується за три місяці.', 'candidates': []},
        {'id': 7, 'title': 'Новий монітор', 'amount': 450, 'currency': 'USD', 'kind': 'out', 'due_month': mon(-1), 'approx': False,
         'pool': 'cushion', 'status': 'done', 'actual': 420, 'done_on': day(-12), 'category_id': 'e:tech', 'note': 'Знайшов дешевше.', 'candidates': []},
    ],
}
p = pathlib.Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'planned.json'
p.write_text(json.dumps(out, ensure_ascii=False, indent=1))
print(p)
