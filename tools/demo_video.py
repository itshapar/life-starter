#!/usr/bin/env python3
"""Вигадані дані для розділу «Відео» у демо: dashboard/demo/video.json у форматі /api/life сервісу відео ({videos}).

  python3 -I tools/demo_video.py

Ще moments: вигадані моменти розмов для пошуку «У розмовах» (формат public.video_search hits).
Теки й назви загальні, без людей, компаній і справжніх записів; id випадкові (random.Random(170)).
Дати ISO від якоря демо (meta.json anchor) назад, app.js зсуває їх на сьогодні. Постерів у демо немає.
"""
import json
import random
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'dashboard' / 'demo' / 'video.json'
ANCHOR = datetime.combine(
    datetime.fromisoformat(json.loads((ROOT / 'dashboard' / 'demo' / 'meta.json').read_text())['anchor']).date(),
    time(18, 0), tzinfo=timezone.utc)
R = random.Random(170)

CALLS = ['Дзвінок з клієнтом', 'Синк команди', 'Розбір макетів', 'Планування спринту', 'Онбординг',
         'Демо фічі', 'Ретро', 'Співбесіда з дизайнером', 'Розбір аналітики', 'Дзвінок по запуску']
TOPICS = ['онбординг', 'лендинг', 'мобільний застосунок', 'дашборд', 'кошик', 'реєстрація', 'тарифи',
          'профіль', 'пошук', 'налаштування', 'сповіщення', 'каталог']
FEED = ['Фідбек на портфоліо', 'Фідбек на кейс', 'Фідбек на прототип', 'Фідбек на резюме', 'Фідбек на дипломну']
STREAMS = ['Стрім: дизайн наживо', 'Стрім: відповіді на питання', 'Стрім: розбір робіт глядачів', 'Стрім: збираю LIFE']
COURSE = {
    'Курс/01 Старт': ['Вступ', 'Як вчитись на курсі', 'Інструменти', 'Перше завдання'],
    'Курс/02 Основи': ['Сітки', 'Типографіка', 'Колір', 'Компоненти', 'Автолейаут', 'Стилі й токени'],
    'Курс/03 Практика': ['Бриф', 'Дослідження', 'Вайрфрейми', 'Прототип', 'Тестування', 'Презентація'],
    'Курс/04 Кар\'єра': ['Портфоліо', 'Резюме', 'Співбесіда', 'Перші клієнти'],
}
# Другий курс: назви не за алфавітом, порядок задає order (як у каталозі сервісу відео); 1.1 це варіант уроку
START = [('Знайомство з Figma', 1), ('Знайомство з Figma, інший дубль', 1.1), ('Перший макет', 2), ('Кольори без страху', 3),
         ('Шрифтові пари', 4), ('Домашнє завдання', 5)]
FOLDER_ORDER = ['Курс', 'Курс для початківців']   # перші в рядку тек, у цьому порядку
# Репліки для моментів розмов: загальні, без людей і справжніх розмов
LINES = ['Я: Давай спершу спростимо «{t}», зараз там забагато кроків.', 'Співрозмовник: У блоці «{t}» конверсія впала після оновлення.',
         'Я: Пропоную перенести «{t}» на наступний спринт, бо не встигаємо.', 'Співрозмовник: А що з бюджетом на «{t}»?',
         'Я: Тест «{t}» покажемо в пʼятницю на демо.', 'Співрозмовник: Користувачі плутаються в блоці «{t}», треба підказку.',
         'Я: Дедлайн по «{t}» лишаємо як є, але без нових фіч.', 'Співрозмовник: Можна зробити «{t}» з темною темою за замовчуванням?']
LESSONS = ['Як я планую тиждень', 'Звички, що працюють', 'Мілпреп за дві години', 'Як не засиджуватись допізна']


def vid(title, folder, when, sec, order=None):
    v = {
        'id': '%032x' % R.getrandbits(128), 'title': title, 'folder': folder,
        'createdAt': when.isoformat().replace('+00:00', 'Z'), 'duration': sec,
        'width': 1920, 'height': 1080, 'subs': R.random() < 0.7,
    }
    if order is not None:
        v['order'] = order
    return v


def main():
    out = []
    for i in range(46):
        d = ANCHOR - timedelta(days=R.randint(0, 200), hours=R.randint(0, 9), minutes=R.randint(0, 59))
        out.append(vid(f'{R.choice(CALLS)}: {R.choice(TOPICS)}', 'Дзвінки', d, R.randint(9, 75) * 60 + R.randint(0, 59)))
    for i in range(30):
        d = ANCHOR - timedelta(days=R.randint(0, 240), hours=R.randint(0, 9))
        out.append(vid(f'{R.choice(FEED)} #{i + 1}', 'Фідбеки', d, R.randint(6, 40) * 60 + R.randint(0, 59)))
    for i, t in enumerate(STREAMS * 2):
        d = ANCHOR - timedelta(days=12 + i * 21)
        out.append(vid(f'{t} ({i + 1})', 'Стріми', d, R.randint(70, 150) * 60))
    base = ANCHOR - timedelta(days=300)
    n = 0
    for folder, titles in COURSE.items():
        for j, t in enumerate(titles):
            n += 1
            out.append(vid(f'{j + 1:02d}. {t}', folder, base + timedelta(days=n * 2), R.randint(8, 35) * 60 + R.randint(0, 59), j + 1))
    for t, o in START:
        n += 1
        out.append(vid(t, 'Курс для початківців', base + timedelta(days=R.randint(0, 120)), R.randint(4, 25) * 60 + R.randint(0, 59), o))
    for i, t in enumerate(LESSONS):
        out.append(vid(t, 'Уроки', ANCHOR - timedelta(days=30 + i * 17), R.randint(5, 18) * 60))
    for i in range(6):
        out.append(vid(f'Запис екрана {i + 1}', 'Інше', ANCHOR - timedelta(days=R.randint(0, 120)), R.randint(1, 9) * 60))
    out.sort(key=lambda v: v['createdAt'], reverse=True)
    M = random.Random(171)   # окремий генератор: id відео вище не змінюються
    moments = []
    for v in out:
        if v['folder'] != 'Дзвінки' or not v['subs']:
            continue
        topic = next((t for t in TOPICS if t in v['title']), M.choice(TOPICS))
        for _ in range(M.randint(2, 4)):
            t = M.randint(30, max(60, v['duration'] - 30))
            a, b = M.sample(LINES, 2)
            moments.append({'video_id': v['id'], 'title': v['title'], 'folder': v['folder'],
                            'date': datetime.fromisoformat(v['createdAt'].replace('Z', '+00:00')).strftime('%d.%m.%Y'),
                            't': t, 'at': f'{t // 60}:{t % 60:02d}' if t < 3600 else f'{t // 3600}:{t % 3600 // 60:02d}:{t % 60:02d}',
                            'snippet': a.format(t=topic) + '\n' + b.format(t=M.choice(TOPICS)), 'how': 'text'})
    OUT.write_text(json.dumps({'videos': out, 'folderOrder': FOLDER_ORDER, 'moments': moments}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(OUT, len(out), 'відео')


if __name__ == '__main__':
    main()
