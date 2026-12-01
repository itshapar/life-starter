#!/usr/bin/env python3
"""Вигадані дані розділу «Навчання» для демо: dashboard/demo/edu.json (той самий вигляд, що edu_overview, плюс тексти).
Курс demo-ui має блоки уроків «як на платформі»: відео заглушкою (вигаданий id, у демо не грає),
текст, домашка, конспект (урок курсу demo-notes), матеріали.

  python3 -I tools/demo_edu.py
"""
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

random.seed(7)
NOW = datetime(DEMO_TODAY.year, DEMO_TODAY.month, DEMO_TODAY.day, 20, 0, tzinfo=timezone.utc)
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'edu.json'

COURSES = [
    ('demo-ai', 'Міні-курс «ШІ для дизайнера»', 'mini', 'making', 19, 'Як дизайнеру щодня працювати з ШІ: задачі, автоматизації, прототипи.',
     [('Уроки', ['Старт: який інструмент обрати', 'Бриф для асистента', 'Прототип за вечір', 'Автоматизації без коду', 'Презентація клієнту', 'Що далі'])]),
    ('demo-ui', 'Курс «Інтерфейси з нуля»', 'course', 'live', None, 'Основний курс: від першого макета до портфоліо.',
     [('Вступ', ['Вітання', 'Як навчатись', 'Інструменти']), ('Основи UI', ['Сітки', 'Типографіка', 'Колір', 'Компоненти', 'Стани елементів']),
      ('Мобільний застосунок', ['Дослідження', 'Вайрфрейми', 'Дизайн-система', 'Прототип', 'Передача в розробку']),
      ('Портфоліо', ['Кейс за структурою', 'Обкладинка кейсу', 'Де публікувати'])]),
    ('demo-lecture', 'Міні-лекція «Перша робота»', 'lecture', 'live', None, 'Безкоштовна лекція для тих, хто шукає першу роботу.',
     [('Лекція', ['Резюме дизайнера', 'Тестове завдання', 'Співбесіда'])]),
    ('demo-notes', 'Конспекти', 'notes', 'live', None, None, [('Конспекти', ['Конспект: сітки', 'Конспект: колір', 'Конспект: кейс'])]),
    ('demo-motion', 'Анімація інтерфейсів', 'course', 'idea', None, 'Ідея курсу на наступний рік.', [('План', ['Навіщо анімація', 'Мікровзаємодії'])]),
    ('demo-old', 'Старий курс по Figma', 'course', 'archive', None, None, [('Модулі', ['Інтерфейс Figma', 'Автолейаут', 'Компоненти', 'Прототипи'])]),
]

SCRIPT = '''## Хук
Ось що ніхто не каже про {t}: це простіше, ніж здається.

> 🖥 Екран: заголовок уроку і три пункти

## Основна частина
- **Перше:** почни з простого прикладу
- **Друге:** покажи, як це робиться в реальному проєкті
- **Третє:** типові помилки

> 🖥 Екран: приклад до і після

## Практика
- [ ] Повтори приклад у своєму файлі
- [ ] Скинь результат у чат курсу

## Висновок
Якщо запам'ятаєш одне: {t} це навичка, а не талант.'''


# Вигадана шпаргалка для вкладки «Шпаргалка» курсу demo-ai (справжня лежить приватно в Supabase, edu-private).
CHEAT_LESSONS = [
    ('base', 'А0', 'Знайомство', 4, 'Що вмієш наприкінці і як іде курс', 'слайди', [
        ('Привіт', ['Привіт! Це короткий курс про ШІ для дизайнера', 'За шість уроків зробимо робочий процес, а не теорію'], None, None, None),
        ('Що буде', ['Спершу ставимо задачу словами', 'Потім прототип, автоматизації і презентація', 'Наприкінці у тебе готовий кейс'], None, 'Список уроків на екрані', None),
        ('Як дивитись', ['Уроки короткі, по 5-10 хвилин', 'Після кожного маленьке завдання'], None, None, 'Тривалість уроків збігається з планом'),
    ]),
    ('base', 'А1', 'Бриф для асистента', 8, 'Контекст, мета, обмеження: формула доброї задачі', 'наживо: чат з асистентом', [
        ('Погана задача', ['Ось як зазвичай пишуть: «зроби гарний лендинг»', 'Результат усереднений, бо асистент не знає, для кого'], 'Зроби гарний лендинг для кав’ярні', 'Відповідь асистента без контексту', None),
        ('Три частини', ['Перше: хто ти і для кого робота', 'Друге: що має вийти', 'Третє: чого робити не треба'], None, None, None),
        ('Добра задача', ['Тепер та сама задача, але з контекстом', 'Дивись, як змінилась відповідь'], 'Я дизайнер, роблю лендинг кав’ярні біля університету, аудиторія студенти, без стокових фото', 'Друга відповідь поруч з першою', 'Обидві відповіді видно на одному екрані'),
        ('Завдання', ['Візьми свою задачу з роботи', 'Перепиши її за трьома частинами'], None, None, None),
    ]),
    ('base', 'А2', 'Прототип за вечір', 10, 'Від опису до клікабельного прототипу', 'наживо: редактор', [
        ('Мета', ['Сьогодні робимо прототип за один вечір', 'Без коду, лише словами і правками'], None, None, None),
        ('Перший екран', ['Описую головний екран', 'Асистент робить чернетку, я правлю'], 'Зроби головний екран застосунку для запису до барбера, три кнопки, темна тема', 'Чернетка першого екрана', None),
        ('Правки', ['Не переписую все, правлю по одному', 'Кожна правка одним реченням'], None, 'Дві-три правки підряд', 'Історія правок видна'),
    ]),
    ('base', 'А3', 'Автоматизації без коду', 9, 'Повторювані задачі віддаємо асистенту', 'слайди', []),
    ('pro', 'Б0', 'Дизайн-система з нуля', 12, 'Токени, компоненти, документація', 'наживо: редактор', [
        ('Навіщо', ['Дизайн-система економить години на кожному екрані', 'Почнемо з кольорів і шрифтів'], None, None, None),
        ('Токени', ['Кольори і відступи стають змінними', 'Міняєш у одному місці, змінюється всюди'], None, 'Таблиця токенів', None),
    ]),
    ('pro', 'Б1', 'Презентація клієнту', 7, 'Як показати результат і захистити рішення', 'слайди', []),
]


def cheat():
    out = {'courses': [{'key': 'base', 'name': 'Основи', 'lessons': []}, {'key': 'pro', 'name': 'Просунуті', 'lessons': []}]}
    by = {c['key']: c for c in out['courses']}
    for ck, lid, title, mins, about, show, slides in CHEAT_LESSONS:
        l = {'id': lid, 'title': title, 'min': mins, 'about': about, 'show': show}
        if slides:
            l['goal'] = f'Глядач розуміє, навіщо урок «{title}», і повторює приклад сам'
            l['before'] = ['Відкрити файл прикладу', 'Вимкнути сповіщення']
            l['slides'] = []
            for t, say, prompt, sh, chk in slides:
                s = {'title': t, 'cues': [say[0]] + [x.split(':')[0].split(',')[0] for x in say[1:]], 'say': say}
                if prompt:
                    s['prompt'] = prompt
                if sh:
                    s['show'] = sh
                if chk:
                    s['check'] = chk
                l['slides'].append(s)
        by[ck]['lessons'].append(l)
    return out


HW = """1. Повтори приклад з уроку у своєму файлі Figma.
2. Зроби **два варіанти** і порівняй їх:
  - на світлому фоні
  - на темному фоні
3. Скинь скрін результату під уроком."""


def platform_blocks(courses, lessons):
    ui = next(c['id'] for c in courses if c['slug'] == 'demo-ui')
    notes = [l['id'] for l in lessons if l['course_id'] == next(c['id'] for c in courses if c['slug'] == 'demo-notes')]
    for n, l in enumerate(x for x in lessons if x['course_id'] == ui):
        t = l['title']
        b = [{'t': 'video', 'id': f'{n + 1:04x}' + 'de' * 14, 'title': t, 'dur': random.randint(240, 2400)}]
        if n % 4 == 1:
            b.append({'t': 'video', 'id': f'{n + 1:04x}' + 'ad' * 14, 'title': f'{t}, частина 2', 'dur': random.randint(240, 1200)})
        b.append({'t': 'text', 'md': f'У цьому уроці розбираємо тему «{t}» на прикладі навчального проєкту.\n\n**Що знадобиться:** Figma і файл-шаблон з матеріалів нижче.'})
        if n % 3 != 2:
            b.append({'t': 'homework', 'md': HW})
        if notes and n % 2 == 0:
            b.append({'t': 'notes', 'id': notes[n % len(notes)], 'title': 'Конспект'})
        b.append({'t': 'files', 'items': [{'title': 'Шаблон уроку (Figma)', 'url': 'https://example.com/figma-template', 'kind': 'link'},
                                          {'title': 'Чекліст до уроку', 'url': 'https://example.com/checklist.pdf', 'kind': 'file'}]})
        l.update({'blocks': b, 'plat': True, 'video': True, 'pv': sum(1 for x in b if x['t'] == 'video'), 'hw': any(x['t'] == 'homework' for x in b),
                  'platform_at': NOW.isoformat(), 'video_url': None})


# Вигадані тези до уроків курсу demo-ai: головне, тези, рамки «> **Заголовок:**», рядок 🎬.
def _b(main, theses, *frames, cut=None):
    parts = [f'**Головне:** {main}', '\n'.join(t if t.startswith('  - ') else f'- {t}' for t in theses)]
    for h, body in frames:
        parts.append(f'> **{h}:**\n' + '\n'.join(f'> - {x}' for x in body) if isinstance(body, list) else f'> **{h}:** {body}')
    if cut:
        parts.append(f'> 🎬 {cut}')
    return '\n\n'.join(parts)


TEZY = [
    ('Урок 1. Мудборд за десять хвилин · 4 хв', _b('асистент збирає референси, ти лише відбираєш.',
        ['Опиши настрій бренду трьома словами.', 'Попроси двадцять напрямків і залиш п\'ять.'],
        ('Слова уроку', ['Мудборд (дошка з референсами настрою)', 'Референс (приклад, на який орієнтуєшся)']),
        ('Приклад', 'пекарня на районі → теплі кольори, крафт, рукописні шрифти.'),
        ('Спробуй', 'збери мудборд для вигаданої квіткової крамниці.'), cut='Дошка до і після відбору.')),
    ('Урок 2. Тексти для інтерфейсу · 6 хв', _b('кнопки й помилки пишуться за хвилину, якщо дати контекст екрана.',
        ['Покажи скрін і скажи, хто користувач.', 'Попроси три варіанти: коротко, дружньо, офіційно.'],
        ('Слова уроку', ['Мікрокопі (короткі тексти інтерфейсу)']),
        ('Спробуй', 'перепиши повідомлення про помилку оплати.'), cut='Три варіанти тексту поруч.')),
    ('Урок 3. Іконки й ілюстрації · 5 хв', _b('стиль задаєш один раз, далі просиш лише нові сюжети.',
        ['Опиши товщину лінії, кути і палітру.', 'Перевір, що іконки читаються в 16 пікселях.'],
        ('Спробуй', 'набір з шести іконок для застосунку погоди.'))),
    ('Урок 4. Аналіз конкурентів · 7 хв', _b('дай п\'ять сайтів і попроси таблицю, а не висновки.',
        ['Колонки: ціна, онбординг, головна кнопка, що бісить.', 'Висновки роби сам, асистент лише збирає.'],
        ('Приклади', 'сервіс доставки квітів (04); застосунок для бігу (11); онлайн-кінотеатр (17)'),
        ('Спробуй', 'таблиця по трьох сервісах з твоєї ніші.'), cut='Таблиця порівняння.')),
    ('Урок 5. Тест на скрінах · 6 хв', _b('швидкий тест до розробки: асистент грає користувача.',
        ['Дай сценарій і скріни по черзі.', 'Попроси описати, де він засумнівався.'],
        ('Приклади', 'реєстрація в три кроки (07); кошик з промокодом (12)'),
        ('Спробуй', 'проганяй свій прототип, поки не зникнуть сумніви.'))),
    ('Урок 6. Кейс у портфоліо · 5 хв', _b('структуру кейсу дає асистент, історію розповідаєш ти.',
        ['Задача, процес, рішення, результат.', 'Цифри лише ті, що були насправді.'],
        ('Спробуй', 'чернетка кейсу про мудборд з першого уроку.'), cut='Обкладинка кейсу.')),
    ('Підсумок курсу · 1 хв', '- Шість навичок, один процес: від референсів до кейсу.\n- Повтори курс на своєму проєкті за тиждень.'),
]
TEZY_PLAN = '''> Тези до уроків курсу «ШІ для дизайнера». Кожен урок до семи хвилин.

## Про що курс

- Шість коротких уроків, кожен закінчується маленьким завданням.
- Приклади вигадані: пекарня, квіткова крамниця, застосунок погоди.
- Разом ~35 хв.

## Перед записом

- Відкрити файл прикладу.
- Вимкнути сповіщення.'''
TEZY_TERMS = '''| Слово | Що це | Як пояснити |
| --- | --- | --- |
| Промпт | Текст задачі для асистента | Бриф підряднику |
| Референс | Приклад для натхнення | Фото на дошці |
| Мікрокопі | Короткий текст інтерфейсу | Підпис на кнопці ліфта |'''
TEZY_BANK = '''| Приклад | Урок |
| --- | --- |
| Мудборд пекарні | 1 |
| Тексти помилок оплати | 2 |'''


def tezy(courses, lessons, lid):
    c = next(x for x in courses if x['slug'] == 'demo-ai')
    c['plan'] = TEZY_PLAN
    for si, (title, text) in enumerate(TEZY, start=1):
        st = 'edit' if si <= 3 else 'script'
        lessons.append({'id': lid, 'course_id': c['id'], 'module': 'Тези уроків', 'module_sort': 0, 'sort': si, 'title': title, 'status': st,
                        'words': len(text.split()), 'head': ' '.join(text.split())[:200], 'slides': False, 'video': False,
                        'updated_at': NOW.isoformat(), 'script': text, 'video_url': None, 'slides_url': None, 'files_url': None})
        lid += 1
    for si, (title, text) in enumerate([('Словничок курсу', TEZY_TERMS), ('Приклади до уроків', TEZY_BANK)], start=1):
        lessons.append({'id': lid, 'course_id': c['id'], 'module': 'Додатки', 'module_sort': 0, 'sort': 100 + si, 'title': title, 'status': 'script',
                        'words': len(text.split()), 'head': ' '.join(text.split())[:200], 'slides': False, 'video': False,
                        'updated_at': NOW.isoformat(), 'script': text, 'video_url': None, 'slides_url': None, 'files_url': None})
        lid += 1
    return lid


def main():
    courses, lessons = [], []
    lid = 1
    for ci, (slug, title, kind, status, price, about, mods) in enumerate(COURSES, start=1):
        courses.append({'id': ci, 'slug': slug, 'title': title, 'kind': kind, 'status': status, 'about': about,
                        'plan': f'## Для кого\n{about or "Опис ще не написано."}\n\n## План\n' + '\n'.join(f'- {m}' for m, _ in mods),
                        'price': price, 'currency': 'USD' if price else None, 'sort': ci * 10,
                        'updated_at': (NOW - timedelta(days=random.randint(0, 40))).isoformat()})
        for mi, (mod, items) in enumerate(mods, start=1):
            for si, t in enumerate(items, start=1):
                if status == 'making':
                    st = random.choice(['done', 'done', 'script', 'draft', 'draft', 'todo'])
                elif status == 'idea':
                    st = 'idea'
                else:
                    st = random.choice(['done'] * 8 + ['edit', 'todo'])
                text = '' if st in ('idea', 'todo') else SCRIPT.format(t=t.lower())
                w = len(text.split())
                lessons.append({'id': lid, 'course_id': ci, 'module': mod, 'module_sort': mi, 'sort': si, 'title': t, 'status': st,
                                'words': w, 'head': ' '.join(text.replace('#', '').split())[:200], 'slides': st == 'done', 'video': st == 'done',
                                'updated_at': (NOW - timedelta(days=random.randint(0, 90), hours=random.randint(0, 23))).isoformat(),
                                'script': text, 'video_url': 'https://example.com/video' if st == 'done' else None,
                                'slides_url': 'https://example.com/slides' if st == 'done' else None, 'files_url': None})
                lid += 1
    lid = tezy(courses, lessons, lid)
    platform_blocks(courses, lessons)
    OUT.write_text(json.dumps({'courses': courses, 'lessons': lessons, 'cheat': cheat(), 'at': NOW.isoformat()}, ensure_ascii=False), encoding='utf-8')
    print(OUT, len(courses), len(lessons))


if __name__ == '__main__':
    main()
