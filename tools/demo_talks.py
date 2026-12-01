#!/usr/bin/env python3
"""Вигадані дані для розділу «Розмови» у демо: dashboard/demo/talks.json.

  python3 -I tools/demo_talks.py

Формат: {talks: як public.talks_list(), texts: {id: як public.talk_text()}, hits: як public.talks_search().hits}.
Назви, теми й репліки загальні, без людей, компаній і справжніх записів; id випадкові (random.Random(186)).
Дати ISO від якоря демо (meta.json anchor) назад, app.js зсуває їх на сьогодні.
"""
import hashlib
import json
import random
import uuid
from datetime import datetime, time, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'dashboard' / 'demo' / 'talks.json'
ANCHOR = datetime.combine(
    datetime.fromisoformat(json.loads((ROOT / 'dashboard' / 'demo' / 'meta.json').read_text())['anchor']).date(),
    time(17, 0), tzinfo=timezone.utc)
R = random.Random(186)

TOPICS = {
    'job': ['запуск нової сторінки', 'пакування й друк', 'план на тиждень', 'відгуки покупців', 'ціни на тарифи', 'бот підтримки'],
    'client': ['реліз застосунку', 'новий онбординг', 'дизайн-рев’ю екранів', 'пріоритети спринту', 'аналітика воронки'],
    'personal': ['план тренувань', 'ідеї для відео', 'курс по дизайну', 'бюджет на місяць', 'ремонт кухні', 'подорож навесні'],
}
KIND_TITLES = {
    'meeting': ['Синк: {t}', 'Планування: {t}', 'Зустріч про {t}'],
    'feedback': ['Фідбек на {t}', 'Розбір: {t}'],
    'client': ['Розмова з клієнтом про {t}', 'Співбесіда: дизайнер', 'Дзвінок з підрядником про {t}'],
    'thoughts': ['Думки про {t}', 'Нотатка вголос: {t}'],
}
POINTS = ['Домовились зробити першу версію до п’ятниці', 'Головний ризик у термінах, треба запас у два дні',
          'Варто спершу перевірити на п’яти людях', 'Текст на сторінці задовгий, скоротити вдвічі',
          'Бюджет вкладається в план, перевищення немає', 'Потрібен окремий екран для нових користувачів',
          'Старий процес займає забагато часу, автоматизувати', 'Почати з найпростішого варіанта і подивитись на цифри',
          'Залишити два варіанти й вибрати після тесту', 'Наступна зустріч через тиждень з результатами']
DECISIONS = ['Запускаємо в понеділок', 'Старий варіант прибираємо', 'Тест на тиждень, далі рішення', 'Ціну не міняємо до кінця місяця']
TASKS = ['Підготувати макет першого екрана', 'Зібрати відгуки за тиждень', 'Порахувати витрати', 'Написати короткий план', 'Домовитись про наступну зустріч']
LINES_ME = ['Давай почнемо з головного.', 'Я б зробив простіше, без зайвих кроків.', 'Добре, тоді фіксуємо так.',
            'А що з термінами, встигаємо?', 'Покажи, будь ласка, другий варіант.', 'Мені здається, тут забагато тексту.']
LINES_THEM = ['Так, згоден, перший варіант зрозуміліший.', 'Терміни впритул, але встигаємо.', 'Можна винести це на окремий екран.',
              'Я підготую цифри до наступної зустрічі.', 'Люди плутаються саме на цьому кроці.', 'Тоді беру це на себе.']


def talk(i: int) -> tuple[dict, dict]:
    proj = R.choice(['job', 'job', 'client', 'personal', 'personal'])
    kind = R.choice(['meeting', 'meeting', 'feedback', 'client', 'thoughts'])
    src = 'phone' if kind == 'thoughts' or R.random() < .3 else 'mac'
    topic = R.choice(TOPICS[proj])
    title = R.choice(KIND_TITLES[kind]).format(t=topic)
    at = ANCHOR - timedelta(days=i * 1.7 + R.random(), hours=R.randint(0, 8))
    dur = R.randint(3, 12) * 60 if kind == 'thoughts' else R.randint(15, 70) * 60
    tid = uuid.UUID(int=R.getrandbits(128)).hex if src == 'mac' else str(uuid.UUID(int=R.getrandbits(128), version=4))
    summary = {'summary': R.sample(POINTS, R.randint(3, 5)), 'decisions': R.sample(DECISIONS, R.randint(0, 2)),
               'tasks': R.sample(TASKS, R.randint(1, 3)) if kind != 'thoughts' else []}
    status = 'queued' if i == 0 else 'done'
    t = {'src': src, 'id': tid, 'title': (at.strftime('%d.%m.%y') + ' - ' + title) if src == 'mac' else title,
         'at': at.isoformat(), 'duration': dur, 'project': proj, 'kind': None if status != 'done' else kind,
         'manual': R.random() < .2, 'summary': None if status != 'done' else summary, 'status': status,
         'media': src == 'mac', 'speakers': src == 'mac'}
    # записи з телефона з аудіо в сервісі відео (mid) і розшифрованими репліками; кожен третій запис думок старий, лише текст
    mid = hashlib.md5(tid.encode()).hexdigest()
    phone_audio = src == 'phone' and (kind != 'thoughts' or int(mid, 16) % 3 != 0)
    if phone_audio:
        t.update({'media': True, 'mid': mid, 'speakers': True})
    if src == 'mac':
        chunks, sec = [], 0
        while sec < min(dur, 600):
            body = '\n'.join(f'Я: {R.choice(LINES_ME)}' if j % 2 == 0 else f'Співрозмовник: {R.choice(LINES_THEM)}' for j in range(R.randint(2, 4)))
            chunks.append({'t': sec, 'body': body})
            sec += R.randint(35, 55)
        text = {'chunks': chunks}
    elif kind != 'thoughts':
        # як імпорт з програми диктовки: «[хв:сек] Я: …» по рядку на репліку
        lines, sec, me = [], 0, True
        while sec < min(dur, 900):
            n = R.randint(1, 3)
            said = ' '.join(R.choice(LINES_ME if me else LINES_THEM) for _ in range(n))
            lines.append(f'[{sec // 60}:{sec % 60:02d}] {"Я" if me else "Співрозмовник"}: {said}')
            sec += R.randint(6, 40)
            me = not me if R.random() < .8 else me
        text = {'text': '\n\n'.join(lines)}
    elif phone_audio:
        # думки вголос після розшифровки: лише «Я», з часом
        said = [R.choice(POINTS) + '.' for _ in range(R.randint(6, 14))]
        step = max(8, min(dur, 900) // len(said))
        text = {'text': '\n'.join(f'[{(k * step) // 60}:{(k * step) % 60:02d}] Я: {x}' for k, x in enumerate(said))}
    else:
        text = {'text': ' '.join(R.choice(POINTS) + '.' for _ in range(R.randint(6, 14)))}
    if t['summary']:
        t['summary']['title'] = title
    return t, text


def main() -> None:
    talks, texts = [], {}
    for i in range(28):
        t, x = talk(i)
        talks.append(t)
        if t['status'] == 'done':
            texts[t['id']] = x
    hits = []
    for t in talks[1:9]:
        x = texts.get(t['id'])
        if not x:
            continue
        if t['src'] == 'mac':
            c = R.choice(x['chunks'])
            hits.append({'src': 'mac', 'id': t['id'], 'title': t['title'], 'date': t['at'][8:10] + '.' + t['at'][5:7] + '.' + t['at'][:4],
                         'snippet': c['body'], 't': c['t'], 'at': f"{c['t'] // 60}:{c['t'] % 60:02d}"})
        else:
            hits.append({'src': 'phone', 'id': t['id'], 'title': t['title'], 'date': t['at'][8:10] + '.' + t['at'][5:7] + '.' + t['at'][:4],
                         'snippet': x['text'][:280]})
    OUT.write_text(json.dumps({'talks': talks, 'texts': texts, 'hits': hits}, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'{OUT.relative_to(ROOT)}: {len(talks)} розмов, {len(hits)} місць для пошуку')


if __name__ == '__main__':
    main()
