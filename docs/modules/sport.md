# Спорт

Ключ розділу: `sport`. Складність: складно (годинник плюс ручні тренування; карти й вправи окремо за бажанням).

## Що показує
- Дні за останні ~4 місяці: кроки, активні ккал, хвилини вправ, світло, пульс спокою, HRV, пульс мін/сер/макс, дихання.
- Тижневі підсумки (пн-нд): кроки, дні з 8 000+, кількість тренувань, силові проти цілі.
- «Піки пульсу»: скільки годин за 30 днів пульс доходив до кожної зони (від 220 мінус вік). Це піки, а не справжній час у зонах: з погодинних даних точно не порахувати.
- Список тренувань, картка тренування (профіль пульсу й висоти), мапа всіх маршрутів, вправи силових з підходами.

## Звідки дані в оригіналі
- Дні: `health_metrics` (годинник через Health Auto Export): `step_count`, `active_energy`, `apple_exercise_time`, `time_in_daylight`, `resting_heart_rate`, `heart_rate_variability`, `heart_rate`, `respiratory_rate`.
- Тренування: таблиця `sport_activities` трьох джерел: `strava` (разовий імпорт архіву експорту Strava скриптом, не живий API), `manual` (бот: «поплавав 40 хв»), `watch` (на майбутнє). Окремої таблиці `workouts` у стартері немає.
- Вправи силових: `sport_activities.data.exercises` (у оригіналі з експорту застосунку силових, наприклад Hevy). Треки: таблиця `sport_routes` з файлів Strava. Скриптів імпорту Strava і треків у стартері немає: пиши свої (Claude Code напише за описом колонок).

## Що чекає дашборд
- `sport_overview()`: об'єкт. `today`, `since`, `data_until`, `generated_at` (рядки дат); `goals` {`steps` int, `strength_per_week` [int, int], `hr_max` int, `note` text}; `days[]` {`d`, `steps`, `kcal`, `ex`, `daylight`, `rhr`, `hrv`, `hr_avg`, `hr_max`, `hr_min`, `resp`, `points` (кількість замірів пульсу за день)}; `peaks` {`days`, `hours`, `below`, `zones[]` {`z`, `from`, `hours`}}; `weeks[]` {`w` (понеділок), `days_data`, `steps`, `kcal`, `ex`, `days_8k`, `acts`, `strength`, `steps_avg`}; `activities[]` {`source`, `id` (`strava:<id>` чи `manual:<id>`), `type`, `name`, `start_at`, `duration_s`, `distance_m`, `elevation_m`, `avg_hr`, `max_hr`, `kcal`, `note`}; `sources` {`strava` int, `strava_last`, `manual` int, `watch_workouts` int}.
- `sport_details()` (вантажиться окремо): `routes[]` {`id`, `type`, `start_at`, `distance_m`, `duration_s`, `elevation_m`, `p` (грубий трек: масив відрізків [[lat, lon], ...])}; `exercises[]` {`id`, `start_at`, `ex[]` {`n` назва, `g` група м'язів, `raw`, `sets` [[вага, повторення], ...]}}; `series[]` (id тренувань, для яких є профіль); `acts` (кеш карток, у демо); `generated_at`.
- `sport_activity(p_id text)`: одна картка: поля елемента `activities` плюс `data` (jsonb), `points` (трек [[lat, lon], ...]), `series` ([сек, км, висота, пульс, км/год], до 240 точок).
- RPC змін немає: тренування додає бот (`agent_*`) або імпорт.

## Таблиці
- `sport_activities`: `id`, `source` (strava/watch/manual), `external_id` unique, `type` (walk, run, ride, swim, strength, yoga, hike, other; в оригіналі згодом додали більше видів), `name`, `start_at`, `duration_s`, `distance_m`, `elevation_m`, `avg_hr`, `max_hr`, `kcal`, `note`, `data jsonb`, `updated_at`.
- `sport_routes` (необов'язково): `external_id`, `points`, `preview`, `series` jsonb.
- `health_metrics` уже є в стартері.

## Що знадобиться
- Дні без годинника порожні. Для них потрібні iPhone, годинник і платний Health Auto Export (як для екрана «День»).
- Strava: безкоштовний акаунт і ручний експорт архіву (Settings, My Account, Download). Без нього тренування лише від бота.
- Мапи: `maps: true` у `dashboard/config.js` (Leaflet з cdnjs, плитки OpenStreetMap) і ті хости в CSP. Безкоштовно.

## Залежить від того, чого може не бути
- Немає годинника: `days` порожній, лишаються тренування від бота. Кроки можна брати з iPhone через той самий застосунок.
- Немає Strava: працює `manual`; мапи й профілі не буде (потрібні файли треків). Замінити можна експортом з будь-якого застосунку у GPX, але скрипт імпорту пишеш сам.
- Окремих тренувань з годинника (`workouts`) у стартері немає: у хвилинах вправ і калоріях вони вже є, як окремі записи ні. Лічильник `watch_workouts` лишай 0.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Прочитай `README.md` у цій теці: загальні правила, порядок міграцій.
2. Міграція: таблиці `sport_activities` (і за бажанням `sport_routes`) з `enable row level security` та `revoke all ... from anon, authenticated`; бот пише лише через свою функцію `agent_*` (README, крок 3), прав на таблиці йому не давай.
3. RPC `sport_overview`, `sport_details`, `sport_activity`: `security definer`, `set search_path = ''`, перший рядок `is_owner()`, `grant execute ... to authenticated`, решті `revoke ... from public, anon`. Дні рахуй з `health_metrics` за логічною добою (05:00..05:00).
4. Для бота додай `agent_log_activity(p jsonb)` (вид, хвилини, `external_id` `manual:<uuid>`): SQL-функція в міграції, інструмент у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
5. Токени (наприклад Strava, якщо підеш на живий API) тримай у секретах функцій чи Vault, не у файлах.
6. Демо: `python3 -I tools/demo_sport.py`. Додай `sport` у `connected: [...]` у `dashboard/config.js`.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
