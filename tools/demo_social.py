#!/usr/bin/env python3
"""Вигадані дані для розділу «Соцмережі» у демо: dashboard/demo/social.json у форматі social_overview().

  python3 -I tools/demo_social.py

TikTok і YouTube вигаданого дизайн-блогу, 400 днів (контент-план у tools/demo_content.py). Детерміновано (random.Random(41)).
Картинок немає (у картці заглушка). ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
"""
import json
import math
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 400
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'social.json'
R = random.Random(41)

TT_TOPICS = [
    'Як я збираю портфоліо за вечір', '3 помилки в першому макеті', 'Figma: автолейаут за 60 секунд', 'Що питають на співбесіді дизайнера',
    'Скільки заробляє джун у 2026', 'Розбір сайту кавʼярні', 'Шрифти, які не підводять', 'Чому твій кейс ніхто не читає',
    'Колір: правило 60-30-10', 'Мій робочий стіл дизайнера', 'Як я вчу нові інструменти', 'Сітка за 5 хвилин',
    'Дизайн-система простими словами', 'Як не вигоріти на фрилансі', 'Редизайн застосунку банку', 'Іконки: де брати й як не зіпсувати',
]
YT_TOPICS = [
    'Повний розбір: портфоліо UX-дизайнера', 'Figma з нуля: перший екран', 'Як я веду клієнта від брифу до макета', 'Дизайн-система за вечір',
    'Співбесіда дизайнера: 20 питань', 'Розбір робіт підписників', 'Як я планую тиждень дизайнера', 'Прототип у Figma: усе, що треба знати',
]
# назва, статус, рубрика, формат, мітки, про що (вигадане)


def iso(d, h=12, m=0):
    return datetime(d.year, d.month, d.day, h, m, tzinfo=timezone.utc).isoformat()


def main():
    first = ANCHOR - timedelta(days=DAYS - 1)
    posts = []
    # TikTok: 2-3 відео на тиждень, останнє 3 дні тому; кілька «вистрілили»
    d = ANCHOR - timedelta(days=3)
    n = 0
    while d >= first:
        hit = R.random() < 0.07
        views = int(R.lognormvariate(8.3, 0.7) * (18 if hit else 1))
        likes = int(views * R.uniform(0.04, 0.09))
        posts.append({'platform': 'tiktok', 'kind': 'video', 'external_id': f'tt{n}', 'url': '#', 'thumb': None,
                      'title': TT_TOPICS[n % len(TT_TOPICS)], 'posted_at': iso(d, R.choice([9, 12, 16, 18]), R.randint(0, 59)),
                      'views': views, 'likes': likes, 'comments': int(likes * R.uniform(0.02, 0.08)), 'shares': int(likes * R.uniform(0.03, 0.12)),
                      'saves': None, 'reach': None, 'follows': None, 'privacy': None, 'watch_s': None,
                      'duration_s': R.choice([22, 34, 45, 58, 75, 95, 130]), 'avg_watch_s': None})
        n += 1
        d -= timedelta(days=R.choice([2, 3, 3, 4]))
    # YouTube: довгі відео раз на 2-3 тижні і шортси
    d = ANCHOR - timedelta(days=9)
    n = 0
    while d >= first:
        short = R.random() < 0.45
        dur = R.randint(25, 58) if short else R.randint(480, 1900)
        views = int(R.lognormvariate(6.4 if short else 6.0, 0.6))
        posts.append({'platform': 'youtube', 'kind': 'short' if short else 'video', 'external_id': f'yt{n}', 'url': '#', 'thumb': None,
                      'title': (TT_TOPICS if short else YT_TOPICS)[n % (len(TT_TOPICS) if short else len(YT_TOPICS))],
                      'posted_at': iso(d, 15), 'views': views, 'likes': int(views * R.uniform(0.03, 0.06)), 'comments': int(views * R.uniform(0.002, 0.01)),
                      'shares': None, 'saves': None, 'reach': None, 'follows': int(views * R.uniform(0.004, 0.012)), 'privacy': 'public',
                      'watch_s': None, 'duration_s': dur, 'avg_watch_s': int(dur * R.uniform(0.25 if not short else 0.55, 0.45 if not short else 0.9))})
        n += 1
        d -= timedelta(days=R.choice([10, 14, 17, 21]))

    daily = []
    tt_f, yt_f = 7400, 520
    for i in range(DAYS):
        day = first + timedelta(days=i)
        season = 1 + 0.25 * math.sin(i / 58)
        fresh = [p for p in posts if 0 <= (day - date.fromisoformat(p['posted_at'][:10])).days < 6]
        tt_v = int(sum(p['views'] * (0.55 if (day - date.fromisoformat(p['posted_at'][:10])).days == 0 else 0.1) for p in fresh if p['platform'] == 'tiktok') + R.randint(150, 420) * season)
        yt_v = int(sum(p['views'] * 0.08 for p in fresh if p['platform'] == 'youtube') + R.randint(60, 160) * season)
        tt_d = max(-12, int(tt_v / 380 + R.randint(-6, 6)))
        yt_d = max(-2, int(yt_v / 260 + R.randint(-1, 2)))
        tt_f += tt_d
        yt_f += yt_d
        daily.append({'platform': 'tiktok', 'day': day.isoformat(), 'views': tt_v, 'followers': tt_f, 'followers_delta': tt_d, 'likes': int(tt_v * 0.06),
                      'comments': int(tt_v * 0.002), 'shares': int(tt_v * 0.004), 'watch_min': None, 'reach': None, 'saves': None, 'posts': None, 'profile_views': int(tt_v * 0.03)})
        daily.append({'platform': 'youtube', 'day': day.isoformat(), 'views': yt_v, 'followers': yt_f, 'followers_delta': yt_d, 'likes': int(yt_v * 0.04),
                      'comments': int(yt_v * 0.004), 'shares': 0, 'watch_min': int(yt_v * R.uniform(1.2, 2.4)), 'reach': None, 'saves': None, 'posts': None, 'profile_views': None})

    upd = iso(ANCHOR, 9, 20)
    accounts = [
        {'platform': 'tiktok', 'handle': 'demo_design', 'url': '#', 'followers': tt_f, 'posts': sum(p['platform'] == 'tiktok' for p in posts), 'updated_at': upd,
         'data': {'likes': sum(p['likes'] for p in posts if p['platform'] == 'tiktok'), 'total_views': sum(p['views'] for p in posts if p['platform'] == 'tiktok'), 'source': 'demo'}},
        {'platform': 'youtube', 'handle': '@demo_design', 'url': '#', 'followers': yt_f, 'posts': sum(p['platform'] == 'youtube' for p in posts), 'updated_at': upd,
         'data': {'title': 'Демо-дизайнер', 'views': sum(p['views'] for p in posts if p['platform'] == 'youtube') + 41000, 'source': 'demo'}},
    ]
    posts.sort(key=lambda p: p['posted_at'], reverse=True)
    OUT.write_text(json.dumps({'accounts': accounts, 'daily': daily, 'posts': posts, 'plan': [], 'now': iso(ANCHOR, 10)}, ensure_ascii=False, separators=(',', ':')))
    print(OUT, f'{OUT.stat().st_size // 1024} КБ, постів {len(posts)}, TikTok {tt_f}, YouTube {yt_f}')


if __name__ == '__main__':
    main()
