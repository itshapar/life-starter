# Публічне демо

Демо це той самий дашборд з вигаданими даними: усі розділи, без бази, без входу і без жодного запиту в мережу. Його можна відкрити будь-кому за посиланням.

## Локально, за хвилину

```bash
python3 -m http.server 8000 --bind 127.0.0.1 -d dashboard
```

і відкрий `http://127.0.0.1:8000/`. Поки `dashboard/config.local.js` порожній, дашборд сам показує демо.

## На GitHub Pages

У репозиторії є workflow `.github/workflows/demo.yml`. На кожен push у `main`, що змінює `dashboard/`, він:

1. збирає демо `python3 tools/build_pages_demo.py _site --check`: копія `dashboard/` з порожнім `config.local.js`, відносними шляхами (Pages віддає сайт з підтеки) і CSP, що дозволяє запити лише до самого сайту;
2. перевіряє, що в збірці немає адреси бази Supabase і ключів, інакше зупиняється;
3. викладає на `https://<логін>.github.io/<репозиторій>/`.

Увімкнути: Settings → Pages → Build and deployment → Source: **GitHub Actions**. Потім Actions → demo → Run workflow або будь-який push.

Перевірити збірку локально:

```bash
python3 -I tools/build_pages_demo.py /tmp/life-demo --check
```

## Важливо

- Демо на Pages це лише вигадані дані з `dashboard/demo/*.json`. Справжній дашборд з базою на GitHub Pages не клади: там немає захисту від вбудовування в чужу сторінку (див. [hosting.md](hosting.md)).
- У своїй копії з підключеною базою Pages не вмикай: workflow однаково бере порожній `config.local.js`, але свої демо-дані ти міг змінити.
- Демо перезбирається з тими самими датами, що в `dashboard/demo/meta.json`; дашборд сам зсуває дати, тож демо не старіє. Свіжі дані: `python3 -I tools/build_demo.py`.
