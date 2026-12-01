#!/usr/bin/env python3
"""Вигадані дані для розділу «Рецепти» у демо: dashboard/demo/recipes.json у форматі mealprep_overview().

  python3 -I tools/demo_recipes.py

Рецепти беруться з демо-нотаток (dashboard/demo/notes.json, kind recipe), щоб тап по картці відкривав ту саму нотатку.
Мілпрепи (дві партії й два мікси) вигадані. Картинок немає. ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
"""
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
ROOT = Path(__file__).resolve().parent.parent / 'dashboard'
OUT = ROOT / 'demo' / 'recipes.json'

# id демо-нотатки → (назва, емодзі, слот, судочок, ккал, Б, Ж, В, клітковина, з разу, днів)
MP = {
    1: ('Курка з булгуром і запеченими овочами', '🍗', 'lunch', '1 контейнер', 560, 44, 14, 62, 7, 4, 4),
    2: ('Сирники в духовці без борошна', '🥞', 'breakfast', '3 сирники', 340, 32, 10, 28, 1, 4, 3),
    3: ('Сочевичний суп з томатами', '🍲', 'lunch', '400 мл', 330, 20, 6, 46, 12, 6, 4),
    4: ('Індичка з гречкою і грибами', '🍄', 'lunch', '1 контейнер', 520, 46, 12, 52, 6, 4, 4),
    5: ('Боул з лососем, рисом і едамаме', '🍣', 'lunch', '1 боул', 610, 38, 20, 64, 5, 3, 2),
    6: ('Омлет-маффіни з овочами', '🧁', 'breakfast', '3 маффіни', 270, 24, 16, 6, 2, 4, 4),
    7: ('Чилі кон карне', '🌶', 'lunch', '1 контейнер', 540, 40, 16, 54, 13, 5, 5),
    8: ('Грецький салат з куркою', '🥗', 'lunch', '1 миска', 410, 36, 22, 14, 4, 2, 2),
    9: ('Протеїнові панкейки з бананом', '🥞', 'breakfast', '4 панкейки', 380, 30, 8, 46, 4, 3, 3),
    10: ('Тушкована капуста з ковбасками', '🥬', 'lunch', '1 контейнер', 450, 22, 28, 24, 7, 4, 4),
    11: ('Шакшука', '🍳', 'breakfast', '½ сковорідки', 300, 20, 18, 14, 4, 2, 2),
    12: ('Курячий суп з локшиною', '🍜', 'lunch', '400 мл', 290, 24, 6, 32, 2, 6, 4),
}
SNACKS = [  # кілька вигаданих перекусів без нотатки, щоб ідеї міксів мали з чого збиратись
    (9001, 'Йогурт з горіхами й медом', '🍯', 'snack', '1 склянка', 250, 14, 10, 26, 2, 4, 4),
    (9002, 'Вівсяне печиво з яблуком', '🍪', 'snack', '3 печива', 220, 6, 7, 34, 4, 6, 5),
]


def iso(d, h=10):
    return datetime(d.year, d.month, d.day, h, 0, tzinfo=timezone.utc).isoformat()


def main():
    notes = json.loads((ROOT / 'demo' / 'notes.json').read_text())
    notes = notes if isinstance(notes, list) else notes.get('notes', [])
    recipes = []
    for n in notes:
        if n.get('kind') != 'recipe' or n['id'] not in MP:
            continue
        name, em, slot, label, kcal, p, f, c, fib, batch, keeps = MP[n['id']]
        x = n.get('extract') or {}
        ingr = []
        for s in x.get('sections', []):
            if str(s.get('title', '')).lower().startswith('інгр'):
                ingr += [i if isinstance(i, str) else ' '.join(filter(None, [i.get('t'), i.get('q')])) for i in s.get('items', [])]
        time = next((f_['v'] for f_ in x.get('facts', []) if f_['k'].lower().startswith('час')), None)
        recipes.append({
            'id': n['id'], 'title': n['title'], 'url': n.get('url'), 'source': n.get('source'), 'author': n.get('author'),
            'tags': n.get('tags') or [], 'status': n.get('status'), 'saved_at': n.get('saved_at'), 'cover': None,
            'mp': {'name': name, 'emoji': em, 'slot': slot, 'batch': batch, 'keeps': keeps, 'est': False,
                   'box': {'label': label, 'kcal': kcal, 'protein': p, 'fat': f, 'carbs': c, 'fiber': fib}},
            'nutrition': x.get('nutrition'), 'lead': x.get('lead'), 'time': time, 'ingredients': ingr or None,
        })
    for (rid, name, em, slot, label, kcal, p, f, c, fib, batch, keeps) in SNACKS:
        recipes.append({'id': rid, 'title': name, 'url': None, 'source': 'manual', 'author': None, 'tags': [], 'status': 'done',
                        'saved_at': iso(ANCHOR - timedelta(days=40)), 'cover': None,
                        'mp': {'name': name, 'emoji': em, 'slot': slot, 'batch': batch, 'keeps': keeps, 'est': True,
                               'box': {'label': label, 'kcal': kcal, 'protein': p, 'fat': f, 'carbs': c, 'fiber': fib}},
                        'nutrition': None, 'lead': None, 'time': None, 'ingredients': None})
    byid = {r['id']: r for r in recipes}

    def preset(pid, rid, meal, boxes, day, active, plan=None):
        r = byid[rid]
        b = r['mp']['box']
        return {'id': pid, 'name': r['mp']['name'], 'meal': meal, 'portion': b['label'], 'kcal': b['kcal'], 'protein': b['protein'],
                'fat': b['fat'], 'carbs': b['carbs'], 'fiber': b['fiber'], 'batch_date': day.isoformat(), 'servings': boxes,
                'active': active, 'note': None, 'plan_id': plan, 'recipe_id': str(rid), 'emoji': r['mp']['emoji']}

    last = ANCHOR - timedelta(days=2)  # субота
    prev = ANCHOR - timedelta(days=9)
    presets = [
        preset(1, 6, 'breakfast', 5, last, True, '2'), preset(2, 1, 'lunch', 5, last, True, '2'),
        preset(3, 7, 'dinner', 5, last, True, '2'), preset(4, 9001, 'snack', 4, last, True, '2'),
        preset(5, 2, 'breakfast', 4, prev, False), preset(6, 4, 'lunch', 4, prev, False),
        preset(7, 3, 'dinner', 6, prev, False),
    ]

    def item(rid, meal, boxes):
        r = byid[rid]
        b = r['mp']['box']
        return {'ref': f'recipe:{rid}', 'title': r['mp']['name'], 'emoji': r['mp']['emoji'], 'meal': meal, 'boxes': boxes,
                'label': b['label'], 'kcal': b['kcal'], 'protein': b['protein'], 'fat': b['fat'], 'carbs': b['carbs'], 'fiber': b['fiber']}

    plans = [
        {'id': 3, 'title': 'Наступний тиждень: супи', 'status': 'planned', 'cook_on': (ANCHOR + timedelta(days=5)).isoformat(),
         'items': [item(9, 'breakfast', 4), item(12, 'lunch', 5), item(10, 'dinner', 4), item(9002, 'snack', 6)],
         'note': None, 'data': {'source': 'dashboard'}, 'created_at': iso(ANCHOR - timedelta(days=1)), 'updated_at': iso(ANCHOR - timedelta(days=1))},
        {'id': 2, 'title': 'Класика: курка й чилі', 'status': 'cooked', 'cook_on': last.isoformat(),
         'items': [item(6, 'breakfast', 5), item(1, 'lunch', 5), item(7, 'dinner', 5), item(9001, 'snack', 4)],
         'note': None, 'data': {'source': 'dashboard'}, 'created_at': iso(last - timedelta(days=1)), 'updated_at': iso(last)},
        {'id': 1, 'title': 'Швидкий, якщо мало часу', 'status': 'idea', 'cook_on': None,
         'items': [item(11, 'breakfast', 2), item(8, 'lunch', 3), item(5, 'dinner', 3)],
         'note': None, 'data': {'source': 'dashboard'}, 'created_at': iso(ANCHOR - timedelta(days=20)), 'updated_at': iso(ANCHOR - timedelta(days=20))},
    ]
    out = {'target': {'since': '2026-10-01', 'kcal': 2000, 'protein': 120, 'fat_min': 60, 'fat_max': 70, 'carbs': 220, 'fiber': 30, 'fluid_ml': 2000},
           'recipes': recipes, 'presets': presets, 'plans': plans, 'at': iso(ANCHOR, 18)}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(OUT, len(recipes), 'рецептів')


if __name__ == '__main__':
    main()
