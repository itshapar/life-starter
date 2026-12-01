#!/usr/bin/env python3
"""Демо розділу «Я вчуся»: вигаданий прогрес шляху (той самий вигляд, що learn_overview()). → dashboard/demo/study.json"""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'study.json'
NOW = datetime(DEMO_TODAY.year, DEMO_TODAY.month, DEMO_TODAY.day, 20, 0, tzinfo=timezone.utc)

# шлях і курси вигадані, прогрес теж
COURSES = [
    ('html-css-basics', 'HTML і CSS: основи', 14, 210, 14),
    ('javascript-start', 'JavaScript з нуля', 15, 240, 15),
    ('git-for-everyone', 'Git для всіх', 13, 90, 6),
    ('design-systems', 'Дизайн-системи на практиці', 10, 60, 2),
    ('accessibility', 'Доступність інтерфейсів', 11, 60, 0),
    ('motion-ui', 'Анімація в інтерфейсах', 6, 60, 0),
    ('typescript-intro', 'Вступ до TypeScript', 4, 45, 0),
    ('testing-basics', 'Тестування фронтенду', 6, 45, 0),
    ('performance', 'Швидкість сайтів', 15, 150, 0),
    ('portfolio', 'Портфоліо й перший проєкт', 5, 60, 0),
]


def main():
    weeks = []
    for k, n in enumerate([0, 3, 5, 2, 6, 4, 7, 5]):
        d = (NOW - timedelta(weeks=7 - k)).date()
        d -= timedelta(days=d.weekday())
        if n:
            weeks.append({'week': d.isoformat(), 'done': n, 'minutes': n * 14})
    courses = []
    for slug, title, n, m, d in COURSES:
        url = None
        courses.append({'course': slug, 'title': title, 'lessons': n, 'done': d, 'minutes': m, 'url': url})
    lessons = sum(c['lessons'] for c in courses)
    done = sum(c['done'] for c in courses)
    path = {'path': 'web-dev', 'title': 'Веб-розробник', 'lessons': lessons, 'done': done,
            'minutes': sum(c['minutes'] for c in courses), 'minutes_done': done * 14, 'done14': 12, 'minutes14': 168,
            'first': (NOW - timedelta(weeks=6)).isoformat(), 'last': NOW.isoformat(), 'courses': courses, 'weeks': weeks}
    OUT.write_text(json.dumps({'paths': [path], 'at': NOW.isoformat()}, ensure_ascii=False), encoding='utf-8')
    print(OUT, done, 'з', lessons)


if __name__ == '__main__':
    main()
