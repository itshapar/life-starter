# Відео

Ключ розділу: `video`. Складність: складно.

## Що показує
- Каталог ваших відео за теками (відео з пояснення, уроки, записи екрана) з тривалістю, датою, позначкою про субтитри і постером.
- Пошук по змісту розмов: пишеш фразу, отримуєш момент у відео з таймкодом і фрагментом тексту.
- Відтворення в плеєрі свого сервісу відео. Записи дзвінків винесено в розділ `talks`, тека дзвінків тут прихована.

## Звідки дані в оригіналі
- Список відео віддає окремий власний сервіс відео з плеєром (на кшталт Loom) за адресою `viewerUrl` з `config.js`: фронт кличе `GET <viewerUrl>/api/life` із заголовком `Authorization: Bearer <JWT входу в дашборд>`. Цього сервісу в стартері немає.
- Пошук: cron раз на 30 хвилин будить edge function, яка бере список і субтитри (WebVTT) із сервісу, ріже на шматки по ~45 секунд і рахує ембедінги (Gemini, 768 вимірів). Пошук поєднує повнотекстовий і семантичний через RRF.

## Що чекає дашборд
- `GET <viewerUrl>/api/life`: obj `{videos, folderOrder, own, ownExp}`.
  - `videos`: масив `{id (32 hex), title, folder, createdAt, order, duration, subs bool, poster}`.
  - `folderOrder`: масив назв тек. `own`, `ownExp`: тимчасовий ключ власника для плеєра (рядок і epoch секунд).
- `video_search(q text, lim int)`: obj `{hits, semantic bool, indexed}`. `hits`: масив `{video_id, title, folder, date "ДД.ММ.РРРР", t секунди, at "хв:сек", snippet, how, url}`.
- Для демо потрібен лише `dashboard/demo/video.json` з ключами `videos`, `folderOrder`, `moments` (поля моменту ті самі, що в `hits`).

## Таблиці
- `video_items`: `id text` (32 hex), `title`, `folder`, `created_at`, `duration`, `subs_etag`, `chunks`, `speakers`, `indexed_at`, `error`.
- `video_chunks`: `video_id`, `n`, `t0`, `t1`, `body`, `tsv` (generated), `emb halfvec(768)`; індекси GIN по `tsv` і HNSW по `emb`; потрібне розширення `vector`.
- RLS і `revoke all ... from anon, authenticated`; допоміжні функції нормалізації тексту теж без грантів. Оцінка місця: близько 45 МБ на 100 годин розмов.

## Що знадобиться
- Свій сервіс відео з API `/api/life` і субтитрами. Це найважча залежність; без нього розділ показує підказку «сервіс відео не підключено».
- Ключ Gemini API (безкоштовний рівень є) для ембедінгів; без нього працює лише текстовий пошук.
- Розширення `vector` у Supabase і місце в базі (Free: 500 МБ).

## Залежить від того, чого може не бути
- У оригіналі сервіс відео приватний і не входить у стартер. Заміна: будь-який хостинг відео (YouTube unlisted, Vimeo, Bunny), але `/api/life` тоді треба написати самому, або тримати список у таблиці `video_items` і віддавати його RPC.
- Субтитрів немає без розшифровки: потрібна Whisper чи Gemini (див. `talks`).
- Ключ плеєра `own` це особливість того сервісу; з іншим плеєром розділ треба допрацювати.
- `viewerUrl` треба додати в CSP (`connect-src`, `frame-src`) у `vercel.json` і `_headers`.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Вирішіть, звідки список відео: свій `/api/life` чи таблиця `video_items` з RPC. Впишіть `viewerUrl` у `dashboard/config.js` і CSP.
2. Міграція за зразком `README.md` у цій теці: `video_items`, `video_chunks`, індекси, RLS, `revoke`.
3. RPC `video_search(text, int)`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`; для бота окремий `agent_*` виклик.
4. Edge function індексації і cron: ключ Gemini лише в Vault (кладеш сам), ключ індексатора окремий, лише заголовком, не в адресі.
5. Демо: `python3 tools/demo_video.py` пише `dashboard/demo/video.json`.
6. Додай `"video"` у `connected: [...]` у `dashboard/config.js`.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
