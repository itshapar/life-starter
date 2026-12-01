#!/usr/bin/env python3
"""Вигадані дані для розділу «Контент» у демо: dashboard/demo/content.json у форматі content_overview()
плюс поля script і notion_url (демо віддає сценарій з того самого файлу, без content_get).

  python3 -I tools/demo_content.py

Вигаданий дизайн-блог: рубрики, формати, етапи від ідеї до публікації, кілька сценаріїв з репліками, як у Notion.
Детерміновано (random.Random(23)). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
"""
import json
import random
import re
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'content.json'
R = random.Random(23)

TOPICS = ['Огляди застосунків', 'Figma на практиці', 'Розбори макетів', 'Кар\'єра в дизайні', 'ШІ в роботі', 'Думки вголос']

# (назва, статус, рубрика, формати, іконка)
ITEMS = [
    ('Розбір трьох портфоліо з коментарів', 'shot', 3, ['long'], '🗂'),
    ('Як я вибираю шрифт для бренду', 'script', 1, ['short'], '🔤'),
    ('День дизайнера: від ранку до вечора', 'idea', 5, ['story'], ''),
    ('Помилки в мобільних формах', 'edit', 2, ['short'], '📱'),
    ('Скільки коштує сайт у 2026', 'draft', 3, ['short'], '💸'),
    ('Figma: компоненти зі змінними', 'ready', 1, ['long', 'short'], '🧩'),
    ('Як говорити з клієнтом про ціну', 'todo', 3, ['short'], ''),
    ('Що я б сказав собі-джуну', 'idea', 5, ['short'], ''),
    ('Редизайн сайту ветклініки', 'script', 2, ['long'], '🐾'),
    ('5 плагінів, якими я користуюсь щодня', 'posted', 1, ['short'], '🔌'),
    ('Як оформити кейс, щоб дочитали', 'posted', 3, ['short', 'carousel'], '📚'),
    ('Колір у темній темі', 'idea', 2, ['short'], '🌙'),
    ('Серія: дизайн за 60 секунд', 'rewrite', 4, ['short'], '⏱'),
    ('Тренди інтерфейсів, які не переживуть рік', 'skip', 5, ['short'], ''),
    ('Застосунок банку: що змінилось за рік', 'scheduled', 0, ['short'], '🏦'),
    ('Застосунок пошти: трекінг посилки', 'posted', 0, ['short'], '📦'),
    ('Auto layout за 3 хвилини', 'posted', 1, ['short'], ''),
    ('Варіанти компонентів без болю', 'idea', 1, ['short'], ''),
    ('Скетч чи одразу Figma?', 'idea', 5, ['tg'], ''),
    ('ШІ пише тексти для інтерфейсу', 'todo', 4, ['short'], '🤖'),
    ('Як я веду контент-план', 'refilm', 5, ['short', 'story'], ''),
    ('Сітка на мобільному: 4 колонки', 'posted', 2, ['short'], ''),
    ('Розбір: застосунок доставки їжі', 'edit', 0, ['long'], '🍕'),
    ('Тестове завдання: що дивиться ліда', 'idea', 3, ['short'], ''),
    ('Дизайн-система за вихідні', 'idea', 2, ['long'], ''),
    ('Типографіка: міжрядковий інтервал', 'posted', 2, ['short'], ''),
    ('Promptи для мудбордів', 'draft', 4, ['short'], ''),
    ('Як я відпочиваю від екрана', 'idea', 5, ['story'], ''),
    ('Ціни на курси дизайну: чесно', 'skip', 3, ['short'], ''),
    ('Карусель: 7 правил кнопок', 'todo', 2, ['carousel'], ''),
    ('Зарубіжний застосунок тижня', 'idea', 0, ['short'], ''),
    ('Розбір сайту кав\'ярні', 'posted', 2, ['short'], '☕'),
]

SCRIPTS = {
    'Figma: компоненти зі змінними': """## Хук

> 🎬 Крупний план екрана: одна кнопка міняє колір у 40 макетах одночасно.

Якщо ти досі перефарбовуєш кнопки руками, це відео збереже тобі вечір.

## Основна частина

1. Створюю колекцію змінних: колір, відступ, радіус.
2. Прив'язую кнопку до змінних.
3. Додаю режим «темна тема» і перемикаю його на всій сторінці.

> 👨‍🏫 Показую, як одна правка в змінній міняє всі екрани.

## Заклик

Збережи, щоб не шукати, і напиши в коментарях, яку тему розібрати далі.

### Побажання по монтажу

- Ритм швидкий, без пауз між кроками
- Субтитри великі, по центру
- [x] Записати голос окремо
- [ ] Обкладинка з кнопкою до і після
""",
    'Помилки в мобільних формах': """## Хук

П'ять помилок у формах, через які люди кидають оформлення замовлення. Третя є майже в кожному магазині.

## Помилки

1. Поле телефону без маски
2. Помилка показується лише після натискання «Далі»
3. Клавіатура не та: для пошти звичайна, для коду літери
4. Кнопка під клавіатурою
5. Обов'язкові поля без позначки

| Помилка | Як виправити |
| --- | --- |
| Немає маски | Формат +380 і пробіли самі |
| Не та клавіатура | inputmode="numeric" для коду |

> 🎬 На кожну помилку екран до і після, 3 секунди.
""",
    'Розбір трьох портфоліо з коментарів': """## Структура

Беру три портфоліо з коментарів і чесно кажу, що б я змінив першим.

> 👀 Відкриваю перше портфоліо, мовчки гортаю 5 секунд.

> 🙂 «Ось тут я вже закрив би вкладку, і ось чому.»

### Що дивлюсь

- Перший екран: чи зрозуміло, хто ти
- Кейси: проблема, рішення, результат
- Контакти

## Фінал

Скидай своє портфоліо, наступний розбір буде з них.
""",
    'Скільки коштує сайт у 2026': """Від чого залежить ціна сайту і чому вилка така широка.

## Тези

- Шаблон проти власного дизайну
- Скільки сторінок і станів
- Хто пише тексти

> 💬 Чернетка: додати приклад з трьома цінами для одного й того ж сайту.
""",
    'Редизайн сайту ветклініки': """## Ідея

Беру сайт ветклініки і за годину роблю зручніший запис на прийом.

## План зйомки

1. Екран старого сайту, де губиться кнопка запису
2. Таймер на годину
3. Скетч на папері
4. Макет у Figma
5. Порівняння до і після

> 🐾 Кадр з котом у клініці на початку, якщо дозволять.
""",
    'Як я вибираю шрифт для бренду': """## Три питання

1. Де його читатимуть: телефон чи вивіска?
2. Чи є кирилиця з усіма літерами?
3. Скільки накреслень треба?

> 🔤 Показую бренд кав'ярні і три шрифти на одній вивісці.

Фінал: вибраний шрифт і чому саме він.
""",
    'Серія: дизайн за 60 секунд': """Даю ШІ одне завдання і за хвилину показую, що з цього вийшло.

> ⚠️ Переписати: зараз схоже на рекламу інструменту, треба більше свого погляду.
""",
}


def iso(d, h=12, m=0):
    return datetime(d.year, d.month, d.day, h, m, tzinfo=timezone.utc).isoformat().replace('+00:00', 'Z')


def head(s):
    return re.sub(r'\s+', ' ', re.sub(r'[#>*_`\[\]]|\(https?://[^)]*\)', '', s or '')).strip()[:220]


def main():
    items = []
    for i, (title, st, tp, fmts, icon) in enumerate(ITEMS):
        made = ANCHOR - timedelta(days=R.randint(5, 200))
        script = SCRIPTS.get(title) or ('' if st in ('idea', 'todo', 'skip') or R.random() < 0.3 else
                                        f'## Про що\n\n{title}: коротка думка і приклад з роботи.\n\n> 🎬 Перший кадр: показую результат.\n\n## Заклик\n\nЗбережи і напиши в коментарях своє.')
        shoot = publish = posted = None
        if st in ('todo', 'draft', 'rewrite', 'script', 'refilm'):
            shoot = ANCHOR + timedelta(days=R.randint(-2, 12)) if R.random() < 0.7 else None
        if st in ('shot', 'edit', 'ready', 'scheduled'):
            shoot = ANCHOR - timedelta(days=R.randint(2, 15))
            publish = ANCHOR + timedelta(days=R.randint(0, 10))
        if st == 'posted':
            publish = ANCHOR - timedelta(days=R.randint(2, 70))
            shoot = publish - timedelta(days=R.randint(3, 12))
            posted = publish
        cost = None
        if st in ('shot', 'edit', 'ready', 'scheduled', 'posted') and R.random() < 0.6:
            cost = f'{R.choice([500, 750, 1000])} грн'
        w = len(script.split()) if script.strip() else 0
        tt = posts = None
        if st == 'posted':  # вигадані перегляди TikTok (128_content_posts.sql): кожне третє «залетіло»
            v = R.choice([R.randint(3000, 15000), R.randint(3000, 15000), R.randint(45000, 400000)])
            tt = {'v': v, 'l': v // 12, 'sh': v // 90, 'how': 'brand', 'n': 1}
            posts = [{'platform': 'tiktok', 'id': f'demo{i}', 'at': iso(posted), 'title': f'{title} #дизайн', 'url': None, 'thumb': None,
                      'dur': R.randint(25, 70), 'views': v, 'likes': v // 12, 'comments': v // 600, 'shares': v // 90, 'how': 'brand'}]
        items.append({
            'id': i + 1, 'parent_id': None, 'title': title, 'status': st, 'topic': TOPICS[tp], 'formats': fmts, 'tags': [], 'about': None,
            'deadline': None, 'due': None,
            'shoot_on': shoot.isoformat() if shoot else None, 'publish_on': publish.isoformat() if publish else None,
            'posted_at': iso(posted) if posted else None,
            'files': bool(cost), 'editor_paid': bool(cost) and st == 'posted', 'edit_cost': cost, 'thumb': 'ready' if st in ('ready', 'scheduled', 'posted') else None,
            'icon': icon or None, 'sort': None, 'created_at': iso(made), 'updated_at': iso(ANCHOR - timedelta(days=R.randint(0, 20))),
            'src': 'notion', 'delegated': bool(cost) and R.random() < 0.5, 'guess': False, 'words': w, 'head': head(script),
            'script': script.strip(), 'notion_url': None, 'files_url': 'https://example.com/files' if cost else None,
            'tt': tt, 'posts': posts or [], 'near': [],
        })
    OUT.write_text(json.dumps({'items': items, 'tt_median': 9000, 'at': iso(ANCHOR, 10)}, ensure_ascii=False, separators=(',', ':')))
    print(OUT, f'{OUT.stat().st_size // 1024} КБ, записів {len(items)}')


if __name__ == '__main__':
    main()
