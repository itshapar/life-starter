# Розмови

Ключ розділу: `talks`. Складність: складно.

## Що показує
- Список усіх розшифрованих розмов: записи дзвінків з Mac і голосові записи з телефона, з датою, тривалістю і статусом розшифровки.
- Для кожної: підсумок (головне, рішення, задачі), повний текст із репліками «Я» і «Співрозмовник» та таймкодами, відтворення запису.
- Проєкт і тип розмови (зустріч, фідбек, співбесіда чи клієнт, думки вголос): ставляться автоматично, змінюються вручну, після чого автомат їх не чіпає.
- Пошук по змісту всіх розмов від 3 літер.

## Звідки дані в оригіналі
- Дзвінки з Mac: застосунок запису розмов кладе файл у папку, збирач розшифровує локальною Whisper-моделлю з розділенням голосів, відео й субтитри йдуть у сервіс відео (див. `video`), текст індексується в `video_chunks`.
- Телефон: голосовий запис (Диктофон iPhone) через Shortcut «Поділитися» шле файл у edge function, яка розшифровує (Gemini, запасно будь-який сервіс на базі Whisper), робить підсумок Claude і кладе в `voice_memos`.
- Тип, проєкт і підсумок дзвінків ставить Claude за транскриптом, коли текст змінився.

## Що чекає дашборд
- `talks_list()`: масив `{src ('mac'|'phone'), id, title, at, duration, project, kind, manual bool, summary, status ('done'|'queued'|'error'|...), media bool, speakers bool}` (для телефона ще `mid`).
  - `project`: `job`, `client`, `personal` або `null`. `kind`: `meeting`, `feedback`, `client`, `thoughts` або `null`.
  - `summary`: obj `{title, summary: [рядки], decisions: [рядки], tasks: [рядки]}` або `null`.
- `talk_text(p_src text, p_id text)`: для `phone` obj `{text}` (рядки виду `[0:00] Я: ...`), для `mac` obj `{chunks: [{t секунда, body}]}`.
- `talks_search(q text, lim int)`: obj `{hits}`, `hits`: масив `{src, id, title, date "ДД.ММ.РРРР", snippet, t, at, url}` (`t` і `at` лише для mac).
- `talk_set(p_src, p_id, p_project, p_kind)`: змінює проєкт і тип, ставить `meta_by = 'manual'`, повертає `{ok}`.
- Плеєр: `<viewerUrl>/share/<id>` у iframe з ключем з `GET <viewerUrl>/api/life` (як у `video`).

## Таблиці
- `voice_memos`: `id uuid`, `created_at`, `recorded_at`, `file_name`, `title`, `duration_s`, `transcript`, `summary jsonb`, `status`, `project`, `talk_kind`, `meta_by`, `media_id`.
- `video_items` і `video_chunks` з розділу `video` (для дзвінків з Mac), у `video_items` додатково `project`, `talk_kind`, `meta_by`, `summary`, `summary_etag`.
- У оригіналі проєкти в `check` прив'язані до конкретних назв; у стартері постав `job`, `client`, `personal`, як чекає фронт.
- RLS і `revoke all ... from anon, authenticated`.

## Що знадобиться
- Для телефона: iPhone, Shortcut, ключ Gemini API (безкоштовний рівень є) і ключ Claude API для підсумків (платний за використання).
- Для дзвінків з Mac: Mac, програма запису розмов з окремими доріжками, локальний Whisper, сервіс відео для плеєра.

## Залежить від того, чого може не бути
- Дзвінки з Mac тримаються на macOS і на сервісі відео з розділу `video`. Без них лишається лише телефонна гілка: вона цілком у хмарі й добрий старт.
- Запис дзвінків залежить від законів вашої країни й згоди співрозмовника.
- API розшифровки мають ліміт розміру файлу: довгі записи треба різати на шматки без перекодування, у оригіналі це робить сама функція.
- Без `viewerUrl` текст і підсумок є, а плеєр не відкривається.
- Telegram-бот у оригіналі лише пише «записав (N хв)», вмісту не шле.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Міграція за зразком `README.md` у цій теці: `voice_memos`, колонки типу й проєкту, RLS, `revoke`.
2. RPC `talks_list`, `talk_text`, `talks_search`, `talk_set`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`. Для бота `agent_*` пошук по розмовах.
3. Edge function приймання запису: окремий ключ Shortcut лише заголовком `x-life-key`, у базі sha256; ключі Gemini і Claude лише в Vault (кладеш сам).
4. Для дзвінків з Mac підключи `video` і збирач на Mac; LIFE без Mac працює, лише без цієї гілки.
5. Демо: `python3 tools/demo_talks.py` пише `dashboard/demo/talks.json` (`talks`, `texts`, `hits`).
6. Додай `"talks"` у `connected: [...]` у `dashboard/config.js`.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
