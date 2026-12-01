#!/usr/bin/env python3
"""Вигадані дані для розділу «Екран» у демо: dashboard/demo/screen.json у форматі screen_overview().

  python3 -I tools/demo_screen.py

90 днів Mac і iPhone, детерміновано (random.Random(41)). Застосунки й сайти загальні, без особистого.
ANCHOR = 2026-10-26 стає «сьогодні» (app.js зсуває дати).
"""
import json
import random
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import os as _os
from datetime import date as _date
# «сьогодні» демо: python3 -I tools/build_demo.py --today РРРР-ММ-ДД (за замовчуванням дата збірки)
DEMO_TODAY = _date.fromisoformat(_os.environ.get('LIFE_DEMO_TODAY') or _date.today().isoformat())

ANCHOR = DEMO_TODAY
DAYS = 90
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'screen.json'
R = random.Random(41)
LOCAL_TZ = timezone(timedelta(hours=3))

NAMES = {
    'com.anthropic.claudefordesktop': ['Claude', 'productivity'],
    'company.thebrowser.Browser': ['Arc', 'productivity'],
    'com.figma.Desktop': ['Figma', 'graphics-design'],
    'ru.keepcoder.Telegram': ['Telegram', 'social-networking'],
    'com.tinyspeck.slackmacgap': ['Slack', 'business'],
    'com.google.Chrome': ['Google Chrome', 'productivity'],
    'com.apple.Terminal': ['Terminal', 'developer-tools'],
    'com.spotify.client': ['Spotify', 'music'],
    'notion.id': ['Notion', 'productivity'],
    'ph.telegra.Telegraph': ['Telegram', 'social-networking'],
    'com.zhiliaoapp.musically': ['TikTok', 'entertainment'],
    'com.burbn.instagram': ['Instagram', 'photo-video'],
    'com.google.ios.youtube': ['YouTube', 'photo-video'],
    'net.whatsapp.WhatsApp': ['WhatsApp', 'social-networking'],
    'com.apple.mobilesafari': ['Safari', 'productivity'],
    'com.apple.camera': ['Камера', 'photo-video'],
    'com.todoist.ios': ['Todoist', 'productivity'],
    'youtube.com': ['YouTube', None],
    'docs.google.com': ['Google Docs', None],
    'github.com': ['GitHub', None],
    'meet.google.com': ['Google Meet', 'call'],
    'translate.google.com': ['Перекладач', None],
    'claude:work': ['Claude: Робота', None],
    'claude:life': ['Claude: LIFE', None],
    'claude:chat': ['Claude: чат', None],
}
MAC_APPS = [('com.anthropic.claudefordesktop', 2.6), ('company.thebrowser.Browser', 1.6), ('com.figma.Desktop', 1.0),
            ('ru.keepcoder.Telegram', 0.9), ('com.tinyspeck.slackmacgap', 0.5), ('com.google.Chrome', 0.4),
            ('com.apple.Terminal', 0.2), ('com.spotify.client', 0.15), ('notion.id', 0.3)]
PH_APPS = [('com.zhiliaoapp.musically', 1.3), ('ph.telegra.Telegraph', 1.0), ('com.burbn.instagram', 0.5),
           ('com.google.ios.youtube', 0.4), ('net.whatsapp.WhatsApp', 0.25), ('com.apple.mobilesafari', 0.3),
           ('com.apple.camera', 0.05), ('com.todoist.ios', 0.1)]
WEB = [('youtube.com', 0.3), ('docs.google.com', 0.35), ('github.com', 0.25), ('translate.google.com', 0.2)]
PROJ = [('claude:work', 0.6), ('claude:life', 0.3), ('claude:chat', 0.1)]


def iso(d, minutes):
    """Хвилини від 05:00 логічного дня → ISO."""
    t = datetime(d.year, d.month, d.day, 5, tzinfo=LOCAL_TZ) + timedelta(minutes=minutes)
    return t.astimezone(timezone.utc).isoformat()


def spread(total, start_h, end_h, peaks):
    """Розкласти секунди по 24 годинах логічного дня (0 = 05:00)."""
    w = [0.0] * 24
    for i in range(start_h, min(24, end_h + 1)):
        w[i] = 1.0 + sum(2.0 for p in peaks if abs(i - p) <= 1) + R.random() * 0.6
    s = sum(w) or 1
    out = [min(3600, int(total * x / s)) for x in w]
    return out


def main():
    days, hours, items = [], [], []
    for n in range(DAYS):
        d = ANCHOR - timedelta(days=DAYS - 1 - n)
        weekend = d.weekday() >= 5
        key = d.isoformat()
        # Mac
        mac_h = R.uniform(1.5, 3.5) if weekend else R.uniform(5.5, 9.0)
        mac_last = R.choice([17, 18, 18.5, 19]) * 60 if not weekend and R.random() < 0.4 else R.uniform(16.5, 20.5) * 60
        mac_first = R.uniform(3.5, 5) * 60
        mac = int(mac_h * 3600)
        late_mac = max(0, int((mac_last - 18 * 60) * 60 * 0.6))
        days.append([key, 'mac', int(mac * 1.08), mac, iso(d, mac_first), iso(d, mac_last), late_mac, int(mac * 0.04), int(mac * 0.05)])
        hours.append([key, 'mac', spread(mac, int(mac_first // 60), int(mac_last // 60), [6, 11])])
        tw = sum(w for _, w in MAC_APPS)
        browser = 0
        for app, w in MAC_APPS:
            s = int(mac * w / tw * R.uniform(0.7, 1.3))
            if app == 'company.thebrowser.Browser':
                browser = s
            items.append([key, 'mac', 'app', app, s, s])
            if app == 'com.anthropic.claudefordesktop':
                for p, pw in PROJ:
                    items.append([key, 'mac', 'project', p, int(s * pw), int(s * pw)])
        for site, sw in WEB:
            items.append([key, 'mac', 'web', site, int(browser * sw), int(browser * sw)])
        if not weekend and R.random() < 0.5:
            items.append([key, 'mac', 'web', 'meet.google.com', R.randint(1200, 3600), 600])
        # iPhone
        ph_h = R.uniform(3.5, 6.5) if weekend else R.uniform(2.5, 5.0)
        ph = int(ph_h * 3600)
        ph_last = R.uniform(18, 21.5) * 60
        ph_first = R.uniform(1.5, 3) * 60
        late_ph = max(0, int((ph_last - 18 * 60) * 60 * 0.5))
        days.append([key, 'iphone', ph, ph, iso(d, ph_first), iso(d, ph_last), late_ph, 0, 0])
        hours.append([key, 'iphone', spread(ph, int(ph_first // 60), int(ph_last // 60), [3, 16, 18])])
        tw = sum(w for _, w in PH_APPS)
        for app, w in PH_APPS:
            s = int(ph * w / tw * R.uniform(0.7, 1.3))
            items.append([key, 'iphone', 'app', app, s, s])
    sync_t = datetime(ANCHOR.year, ANCHOR.month, ANCHOR.day, 18, 30, tzinfo=LOCAL_TZ).astimezone(timezone.utc).isoformat()
    out = {'from': (ANCHOR - timedelta(days=DAYS - 1)).isoformat(), 'sync': {'mac': sync_t, 'iphone': sync_t},
           'days': days, 'hours': hours, 'items': items, 'names': NAMES}
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    print(OUT, len(days), len(items), OUT.stat().st_size)


if __name__ == '__main__':
    main()
