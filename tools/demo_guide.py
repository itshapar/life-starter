#!/usr/bin/env python3
"""Вигаданий стан установки для розділу «Путівник» у демо: dashboard/demo/guide.json у форматі setup_status().

  python3 -I tools/demo_guide.py

Людина на середині установки: база, налаштування, бот і годинник є, дашборд в інтернеті, демо ще не прибрано,
вхід без owner_factor, ментор і GitHub не відмічені. Дати від «сьогодні» демо (LIFE_DEMO_TODAY), app.js їх зсуває.
"""
import json
import os
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

DEMO_TODAY = date.fromisoformat(os.environ.get('LIFE_DEMO_TODAY') or date.today().isoformat())
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'guide.json'


def at(days_ago, hh, mm):
    d = DEMO_TODAY - timedelta(days=days_ago)
    # 12:00 за Києвом взимку = 10:00 UTC; точність до години тут не важлива
    return datetime(d.year, d.month, d.day, hh - 2, mm, tzinfo=timezone.utc).isoformat().replace('+00:00', 'Z')


data = {
    'schema': True,
    'selfcheck': True,
    'settings': {'name': True, 'email': True, 'checkins': True, 'timezone': 'Europe/Kyiv'},
    'targets': {'food': True, 'sleep': True, 'body': False},
    'bot': {'functions_url': True, 'messages_in': 46, 'last_in': at(0, 9, 12)},
    'watch': {'key': True, 'ok_7d': 131, 'last_ok': at(0, 8, 40)},
    'login': {'owner_uid': True, 'owner_factor': False, 'mfa_required': True, 'locked': False},
    'demo': True,
    'hosting': 'адреса на Vercel',
    'own': {'meals': 23, 'checkins': 9, 'notes': 6, 'diary': 2, 'weight': 4},
    'marks': {'privacy': (DEMO_TODAY - timedelta(days=5)).isoformat()},
}
OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(f'{OUT.name}: стан установки')
