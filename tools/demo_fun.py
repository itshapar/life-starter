#!/usr/bin/env python3
"""Вигадані дані для розділу «Розваги» у демо: dashboard/demo/fun.json у форматі fun_overview().

  python3 -I tools/demo_fun.py

Місця й нотатки вигадані (назви закладів не справжні), детерміновано (random.Random(9)).
ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
"""
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = datetime(DEMO_TODAY.year, DEMO_TODAY.month, DEMO_TODAY.day, 12, 0, tzinfo=timezone.utc)
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'fun.json'
R = random.Random(9)

# (fun, kind, назва, джерело, опис, стан, днів тому збережено, днів тому змінено стан, враження, geo)
ITEMS = [
    ('go', 'place', 'Рамен-бар «Північ»', 'tiktok', 'Маленький рамен-бар біля метро: заварюєш сам в апараті, багато гострих видів і азійські напої.', 'want', 3, None, None, (48.3901, 31.0985, 'Місто')),
    ('go', 'place', 'Кав\'ярня «Сірий кіт» з настолками', 'instagram', 'Кав\'ярня з поличкою настільних ігор, по суботах турніри з «Каркасону».', 'want', 41, None, None, (48.2487, 31.8498, 'Місто')),
    ('go', 'place', 'Ботанічний сад, оранжерея тропіків', 'web', 'Тропічна оранжерея відкрита взимку, квитки онлайн, найкраще зранку в будні.', 'want', 96, None, None, (48.4237, 31.4891, 'Місто')),
    ('go', 'place', 'Скеледром «Вертикаль»', 'tiktok', 'Боулдеринг для новачків: перше заняття з інструктором, прокат взуття.', 'doing', 20, 6, None, (48.1793, 31.5827, 'Місто')),
    ('go', 'place', 'Виставка цифрового мистецтва «Світло»', 'instagram', 'Імерсивна виставка в старому цеху, триває до кінця грудня.', 'done', 52, 12, 'Красиво, але на годину, не більше. Наступного разу йти з друзями.', (48.5581, 31.8940, 'Місто')),
    ('go', 'place', 'Пекарня «Житній ранок»', 'tiktok', 'Хліб на заквасці й круасани з фісташкою, черга по суботах.', 'done', 30, 4, 'Круасан топ, хліб купив на тиждень.', (48.2046, 31.8435, 'Місто')),
    ('go', 'place', 'Набережна каналу, велопрогулянка', 'manual', 'Коло навколо каналу ~6 км, можна на самокаті.', 'want', 15, None, None, (48.4854, 31.7550, 'Місто')),
    ('go', 'place', 'Озеро в горах, похід на 2 дні', 'instagram', 'Маршрут з ночівлею біля озера, весною або на початку осені.', 'later', 210, 210, None, (48.1600, 24.5100, 'Карпати')),
    ('go', 'place', 'Термальні басейни', 'web', 'Відкриті басейни з термальною водою, працюють цілий рік.', 'later', 180, 180, None, (48.2100, 23.0300, 'Закарпаття')),
    ('watch', 'film', 'Таємне життя Волтера Мітті', 'albo', 'Скромний фоторедактор вирушає в справжню пригоду замість мрій.', 'want', 120, None, None, None),
    ('watch', 'film', 'Інтерстеллар', 'manual', 'Космос, час і батько, який обіцяв повернутись.', 'done', 70, 9, 'Пересмотрів, на великому екрані інакше.', None),
    ('watch', 'tv', 'Серіал «Ведмідь», 3 сезон', 'tiktok', 'Кухня, хаос і люди, які намагаються стати кращими.', 'doing', 25, 5, None, None),
    ('watch', 'film', 'Документальний фільм про природу після війни', 'tiktok', 'Фільм без жодного слова, лише кадри і музика.', 'want', 64, None, None, None),
    ('watch', 'film', 'Як роблять превʼю на YouTube (відео)', 'youtube', 'Розбір обкладинок англомовного YouTube: аутлаєри, скетчі, A/B тести.', 'want', 8, None, None, None),
    ('watch', 'film', 'Аніме «Паровий хлопчик»', 'albo', 'Вікторіанська Британія, винахідник і паровий двигун.', 'skip', 300, 40, None, None),
    ('read', 'book', 'Суперпрогнозування', 'albo', 'Як звичайні люди вчаться передбачати краще за експертів.', 'later', 330, 330, None, None),
    ('read', 'book', 'Чорний лебідь', 'albo', 'Про вплив малоймовірних подій на наше життя.', 'later', 330, 330, None, None),
    ('read', 'book', 'За межами порядку', 'manual', 'Ще 12 правил життя.', 'doing', 12, 6, None, None),
    ('read', 'book', 'Атомні звички', 'manual', 'Маленькі зміни, які складаються у великі результати.', 'done', 200, 60, 'Головне: звичка = середовище. Перечитати розділ про сон.', None),
    ('do', 'note', 'Зібрати стартовий набір Arduino', 'tiktok', 'Закон Ома, світлодіоди, датчик температури для балкона.', 'later', 150, 150, None, None),
    ('do', 'note', 'Надрукувати органайзер на 3D-принтері', 'instagram', 'Органайзер-флешка для стікерів на стіл.', 'want', 48, None, None, None),
    ('do', 'note', 'Майстер-клас з кераміки', 'instagram', 'Гончарний круг, 2 години, чашку забираєш після випалу.', 'want', 75, None, None, None),
]

# опис, як його пише fun-cover (у демо вигаданий, своїми словами): назва → (about, about_why)
ABOUT = {
    'Таємне життя Волтера Мітті': ('Тихий працівник фотовідділу журналу звик втікати у фантазії. Коли губиться кадр для обкладинки останнього номера, він уперше їде шукати фотографа насправді: Гренландія, Ісландія, гори. Легке кіно про сміливість зробити перший крок.', 'Тепла історія, після якої хочеться кудись поїхати.'),
    'Серіал «Ведмідь», 3 сезон': ('Шеф із ресторану високої кухні повертається в сімейну сендвічну в Чикаго й намагається перетворити її на щось більше. Напружена кухня, сварки, втома і люди, які вчаться працювати разом.', 'Один з найкращих серіалів про роботу і вигорання.'),
    'Рамен-бар «Північ»': ('Невеликий бар біля метро, де рамен заварюють в автоматі самостійно. Є гострі й м\'які варіанти, азійські напої та снеки. Підходить на швидку вечерю після роботи.', 'Недорого й швидко, коли не хочеться готувати.'),
    'Hollow Knight: Silksong': ('Продовження відомої метроїдванії: героїня Хорнет досліджує нове королівство, повне павуків, механізмів і пісень. Складні боси, відкритий світ і багато таємниць.', 'Якщо сподобався перший Hollow Knight, це обов\'язково.'),
    'Каркасон (настілка)': ('Класична настільна гра на 2-5 гравців: по черзі викладаєте плитки й будуєте місто, дороги та монастирі. Партія 30-40 хвилин, правила за п\'ять хвилин.', 'Гарний вечір удвох без екранів.'),
}


# ігри: (назва, стан, мітки, годин, [відкрито, усього], днів тому грав, платформи, xbox gs/усього, опис)
GAMES = [
    ('Hollow Knight: Silksong', 'want', ['чекаю'], 0, None, None, ['steam'], None, 'Метроїдванія, яку давно чекав.'),
    ('Каркасон (настілка)', 'done', ['настолка', 'улюблене'], 0, None, None, ['board'], None, 'Грати вдвох вечорами без екранів.'),
    ('It Takes Two', 'done', ['пройдено', 'кооп', 'улюблене'], 14.5, [18, 20], 160, ['steam'], None, 'Кооператив на двох, кажуть, найкращий.'),
    ('Baldur\'s Gate 3', 'later', ['грав', 'не пройдено'], 84.7, [19, 54], 86, ['steam'], None, 'Велика рольова гра за правилами D&D.'),
    ('Resident Evil 4', 'done', ['пройдено'], 43.5, [20, 46], 183, ['steam'], None, 'Ремейк класичного хорору.'),
    ('Hades', 'later', ['грав'], 3.5, [5, 49], 298, ['steam'], None, 'Рогалик про втечу з підземного світу.'),
    ('Minecraft Dungeons', 'later', ['грав'], 34.8, [36, 104], 254, ['steam', 'xbox'], (1100, 3000), 'Діабло-подібна пригода у світі Minecraft.'),
    ('Mini Motorways', 'later', ['грав'], 11, [45, 170], 268, ['steam'], None, 'Малюєш дороги, поки місто росте.'),
    ('Dota 2', 'done', ['мультиплеєр'], 472, None, 134, ['steam'], None, 'Командна стратегія 5 на 5.'),
    ('Elden Ring', 'done', ['пройдено'], 0, None, 400, ['xbox'], (1000, 1000), 'Відкритий світ і складні боси.'),
    ('Subnautica', 'done', ['схоже пройдено'], 0, None, 700, ['xbox'], (850, 1000), 'Виживання на океанській планеті.'),
    ('Detroit: Become Human', 'later', ['не грав'], 0, [0, 48], None, ['steam'], None, 'Інтерактивна драма про андроїдів.'),
    ('Hogwarts Legacy', 'later', ['не грав'], 0, [0, 45], None, ['steam'], None, 'Пригода у світі чарівників.'),
    ('Metro 2039', 'want', ['чекаю'], 0, None, None, [], None, 'Нова частина серії Metro.'),
]
ACH_NAMES = ['Перший крок', 'Не здаватись', 'Дослідник', 'Колекціонер', 'Майстер', 'Без жодної подряпини', 'Нічна зміна', 'Швидкі руки',
             'Друг для всіх', 'Секретна кімната', 'Легенда', 'До останнього', 'Тихо як тінь', 'Скарбошукач', 'Перфекціоніст', 'Марафонець']


def demo_ach(opened, total, last_days):
    out = []
    for i in range(total):
        pct = round(max(0.8, 90 * (0.93 ** i) + R.uniform(-3, 3)), 1)
        got = i < opened
        out.append({'p': 'steam', 'n': f'{ACH_NAMES[i % len(ACH_NAMES)]}{"" if i < len(ACH_NAMES) else f" {i // len(ACH_NAMES) + 1}"}',
                    'd': 'Вигадане досягнення для демо.', 'i': None, 'g': None,
                    'at': (ANCHOR - timedelta(days=last_days + (opened - i) * 3)).isoformat() if got else None, 'pct': pct})
    return out


def iso(days_ago):
    return (ANCHOR - timedelta(days=days_ago, hours=R.randint(0, 9))).isoformat()


def main():
    items = []
    for i, (fun, kind, title, src, summ, plan, saved, changed, note, geo) in enumerate(ITEMS, start=1):
        items.append({
            'id': 9000 + i, 'fun': fun, 'kind': kind, 'title': title,
            'url': None if src in ('albo', 'manual') else f'https://example.com/demo/{i}',
            'source': src, 'author': None, 'summary': summ, 'tags': [], 'collections': [],
            'plan': plan, 'plan_at': iso(changed if changed is not None else saved), 'plan_note': note,
            'saved_at': iso(saved),
            'geo': {'lat': geo[0], 'lng': geo[1], 'city': geo[2]} if geo else None,
            'lead': None, 'facts': [{'k': 'Де', 'v': geo[2]}] if geo else None,
            'about': ABOUT.get(title, (None, None))[0], 'about_why': ABOUT.get(title, (None, None))[1],
        })
    for j, (title, plan, tags, hours, ach, last, plats, xb, summ) in enumerate(GAMES, start=1):
        game = {'platforms': plats, 'hours': hours or None,
                'last_played': (ANCHOR - timedelta(days=last)).date().isoformat() if last is not None else None}
        if ach:
            game['ach'] = ach
            if ach[0]:
                lst = demo_ach(ach[0], ach[1], last or 30)
                game['demo_ach'] = lst
                opened = [a for a in lst if a['at']]
                rare = min(opened, key=lambda a: a['pct'])
                game['achs'] = {'open': ach[0], 'total': ach[1], 'first': min(a['at'] for a in opened), 'last': max(a['at'] for a in opened),
                                'rare': {'n': rare['n'], 'pct': rare['pct'], 'i': None}}
        if xb:
            game['xbox'] = [{'name': title, 'gs': xb[0], 'gs_total': xb[1], 'pct': round(xb[0] * 100 / xb[1]), 'last': '6 міс'}]
        items.append({
            'id': 9500 + j, 'fun': 'play', 'kind': 'game', 'title': title, 'url': None, 'source': 'manual', 'author': None,
            'summary': summ, 'tags': tags, 'collections': ['Ігри'], 'plan': plan,
            'plan_at': iso(last if last is not None else 30), 'plan_note': None, 'saved_at': iso(400 + j),
            'geo': None, 'lead': None, 'facts': None,
            'about': ABOUT.get(title, (None, None))[0], 'about_why': ABOUT.get(title, (None, None))[1],
            'game': {k: v for k, v in game.items() if v is not None},
        })
    OUT.write_text(json.dumps({'today': ANCHOR.date().isoformat(), 'items': items}, ensure_ascii=False, indent=1))
    print(OUT, len(items))


if __name__ == '__main__':
    main()
