# Підписки

Ключ розділу: `subs`. Складність: просто (вручну через бота) або середньо (автопошук у банківських списаннях).
Добрий перший крок: дані вводяться через бота, сторонніх сервісів не треба.

## Що показує
Усі регулярні платежі: скільки це на місяць і на рік у гривнях, хто платить (я, бізнес, компанія), коли наступне списання, що можна скасувати. Підсвічує підозріле: списання після скасування, прострочене списання, дві схожі підписки в одній групі (наприклад два музичні сервіси), списання, яке «злилося» з іншим.

## Звідки дані в оригіналі
- Таблиця `subscriptions`. Спершу заповнена вручну з виписок, далі бот правитиме на слова («скасував X», «Y тепер 12 $»).
- Автопошук: нічна функція шукає в банківських списаннях повторювані платежі за регулярним виразом мерчанта (`merchant_re`) і підтягує історію списань підписки та `next_due`. Потребує леджера з розділу «Гроші».
- Курс валют для перерахунку в гривні: `fx_rates` (курс НБУ).

## Що чекає дашборд
`subscriptions_overview()`: `jsonb`, перша перевірка `is_owner()`. Ключі верхнього рівня:
- `subs[]`: {id, name, amount num, currency, period (month|year|week), category_id, category, paid_by (me|business|company), status (active|paused|cancelled|trial), started_on, cancelled_on, next_due, url, note, source (auto|manual), manual (не використовується фронтом), charges[], monthly_uah, yearly_uah, last_charge_on, charged_after_cancel (дата чи null), days_overdue (число днів чи null), updated_at}.
- `subs[].charges[]` (до 400 днів): {d дата, a сума, c валюта, u сума в грн, f потік, acc рахунок}. Без леджера віддавай `[]`.
- `fx` {USD, EUR}, `today`, `generated_at`, `demo` (лише в демо).
Порядок: спершу активні, далі за `monthly_uah` за спаданням. `monthly_uah` = `amount` × курс × (рік: 1/12, тиждень: 52/12). `days_overdue` = сьогодні мінус `next_due`, якщо статус active чи trial і дата в минулому. Підписки зі статусом `ignored` не віддавай.
Фронт лише читає, RPC змін немає.

## Таблиці
`subscriptions`: `id`, `name`, `merchant_re` (перевір, що вираз валідний), `amount numeric`, `currency default 'UAH'`, `period` (month|year|week), `category_id`, `paid_by` (me|business|company), `status` (active|paused|cancelled|trial|ignored), `started_on`, `cancelled_on`, `next_due`, `url`, `note`, `source` (auto|manual), `data jsonb`, `updated_at`. RLS і `revoke all ... from anon, authenticated`.
Для ручного режиму історію списань можна не вести: `charges` порожні, розділ покаже суму й дати.

## Що знадобиться
Нічого, окрім стартера. Безкоштовно. Для автопошуку потрібні розділ «Гроші» і курси в `fx_rates`.

## Залежить від того, чого може не бути
- Автовиявлення й `charges` залежать від леджера з розділу «Гроші». Без нього працює ручний режим: бот записує підписки, дашборд рахує суми.
- Групи «Компанія» і «Бізнес» актуальні лише якщо роботодавець платить за твої сервіси чи є ФОП/ІП. Решту можна не вживати.
- Замість логотипів сервісів показується перша літера назви: логотипи брендів не під MIT, стартер їх не везе. Свій додаєш сам: PNG 64×64 у `dashboard/subs/logos/<перше слово назви латиницею>.png`.
- У оригіналі підписи груп `paid_by` зашиті в константі `WHO` у `subs/subs.js`, а список «схожих сервісів» зашитий в `OVERLAP`. Перевір обидва й підлаштуй під себе.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Прочитай `README.md` у цій теці.
2. Міграція: таблиця `subscriptions` з RLS, `revoke all ... from anon, authenticated`; бот пише лише через свою функцію `agent_*` (README, крок 3), прав на таблиці йому не давай.
3. RPC `subscriptions_overview()`: `security definer`, `set search_path = ''`, `is_owner()` першим рядком, `revoke all ... from public, anon`, `grant execute ... to authenticated`. Гривні: `amount * fx_rate(currency, current_date)`.
4. Для бота: `agent_sub_save(p jsonb)` (upsert за `name`: сума, період, статус, `next_due`): SQL-функція в міграції, інструмент у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
5. Демо: `tools/demo_subs.py` пише `dashboard/demo/subs.json`.
6. Додай `subs` у `connected: [...]` у `dashboard/config.js`.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
