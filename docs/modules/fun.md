# Розваги

Ключ розділу: `fun`. Складність: середньо (базово просто, досягнення ігор складно).
Добрий перший крок: дані вводяться через бота, сторонніх сервісів не треба.

## Що показує
Список «що хочу»: місця (`go`), фільми й серіали (`watch`), книжки (`read`), ігри (`play`), справи (`do`). Стан кожного: хочу, зараз, колись, зроблено, пропустив. Картка з описом, фактами, тегами, збірками. Для ігор статус (граю, пройшов, чекаю виходу) і досягнення. Для місць мапа.

## Звідки дані в оригіналі
- Усе лежить у `notes` з полями `fun`, `plan`, `plan_at`, `plan_note`. Нове посилання чи назва, надіслані боту, потрапляють сюди зі станом «хочу», вечірній чек-ін розбирає їх.
- Обкладинки, опис, оцінки і трейлери в оригіналі підтягує окрема функція з публічних джерел (яке саме джерело для фільмів, у оригіналі не знайдено; варіант TMDB); посилання «Дивитись» власник вставляє сам. Досягнення ігор з Steam і Xbox окремою синхронізацією. У стартері цих функцій немає.

## Що чекає дашборд
- `fun_overview()`: {`today` date, `items[]`}. Елемент: `id`, `fun` (go/watch/read/play/do), `kind` (place, film, tv, book, game, note), `title`, `url`, `source`, `author`, `summary`, `tags[]`, `collections[]`, `plan` (want/doing/later/done/skip), `plan_at`, `plan_note`, `saved_at`, `geo` {`lat`, `lng`, `city`}, `lead`, `facts[]` {`k`, `v`}, `about`, `about_why`, `game` {`platforms[]`, `status`, ...}. Необов'язкові поля картки: `cover`, `backdrop`, `shots[]`, `year`, `score`, `genres[]`, `episodes`, `trailer`, `info_url`, `title_en`, `title_ua`, `watch_url`.
- `fun_set(p_id, p_plan, p_note)`: змінює стан (`plan`) і нотатку; зміна стану ставить `plan_at`.
- `fun_add(p_fun, p_title, p_url, p_note)`: швидко додати назву чи посилання.
- `fun_watch(p_id, p_url)`: посилання «Дивитись» (лише https, до 500 символів, порожнє прибирає).
- `fun_game_status(p_id, p_status, p_fav)`: статус гри (now, done, played, dropped, unplayed, wait) і «улюблене».
- `fun_game(p_id)`: {`id`, `title`, `game`, `collections`, `ach[]` {`p`, `n`, `d`, `i`, `g`, `at`, `pct`}}. Потрібне лише для досягнень.

## Таблиці
- `notes` (є в стартері): додай колонки `fun text` з check (go, watch, read, play, do), `plan text` з check (want, doing, later, done, skip), `plan_at timestamptz`, `plan_note text`; розшир `kind` на place, film, tv, game. Індекс `(fun, plan) where fun is not null`.
- Тригер, що ставить `plan_at` при зміні `plan` і `fun = ...` для нових записів за видом.
- `game_achievements` (необов'язково): `note_id`, `platform` (steam/xbox), `name`, `descr`, `icon`, `unlocked_at`, `global_pct`.

## Що знадобиться
- Нічого платного для базового режиму.
- За бажанням: безкоштовний ключ TMDB для обкладинок, ключ Steam Web API і ключ Xbox-сервісу для досягнень, `maps: true` у `dashboard/config.js` для мапи (Leaflet, OpenStreetMap, додати хости в CSP).

## Залежить від того, чого може не бути
- Немає обкладинок і описів: картки текстові, поля `cover`, `about` порожні.
- Немає Steam/Xbox: `fun_game` повертає порожній `ach`, досягнень не буде.
- Деякі онлайн-кінотеатри не віддаються автоматично: посилання «Дивитись» вставляє людина.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Прочитай `README.md` у цій теці.
2. Міграція: колонки й check у `notes`, тригер, за потреби `game_achievements` (RLS, `revoke all ... from anon, authenticated`).
3. RPC `fun_overview`, `fun_set`, `fun_add`, `fun_watch`, `fun_game_status`, `fun_game`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`.
4. Бот: `agent_add_fun(p jsonb)` для «хочу подивитись X» і зміна стану словами; токени TMDB, Steam, Xbox лише в секретах функцій чи Vault. Інструмент бота: SQL-функція в міграції, опис у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
5. Демо: `python3 -I tools/demo_fun.py`. Додай `fun` у `connected: [...]` у `dashboard/config.js`.
6. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
