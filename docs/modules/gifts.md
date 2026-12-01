# Подарунки

Ключ розділу: `gifts`. Складність: просто.
Добрий перший крок: дані вводяться через бота, сторонніх сервісів не треба.

## Що показує
- Найближчі дні народження й свята: кому, скільки днів лишилось, три ідеї.
- Ідеї подарунків картками: назва, вид (купити, надрукувати, зробити, враження), ціна в гривнях, для кого, привід, чому підійде.
- Стани: ідея, у плані, куплено, подаровано (кому й коли), пропущено. Статистика: запас ідей, у плані, подаровано за рік.
- Люди й дати: ім'я, стосунок, день і місяць народження (рік необов'язково).

## Звідки дані в оригіналі
Таблиці `gift_ideas` і `gift_people`. Ідеї додає бот чи форма в дашборді, частину раніше завозили з маркетплейсів і каталогу моделей для 3Д-друку (джерело `source`). Для стартера достатньо `manual`.

## Що чекає дашборд
- `gifts_overview()`: {`ideas[]`, `people[]`}. Ідея: `id`, `title`, `kind` (buy/print/make/experience), `source`, `ref`, `url`, `img`, `price`, `price_uah`, `currency`, `print_g`, `print_min`, `why`, `note`, `tags[]`, `for_whom[]`, `occasions[]`, `status`, `given_to`, `given_at`, `seed`, `qty_bought`, `created_at`, `updated_at`. Людина: `id`, `name`, `relation`, `month`, `day`, `year`, `approx`, `note`, `source` (приховані не віддаються).
- `gift_set(p_id bigint, p jsonb)`: змінює лише поля зі списку: `status`, `title`, `given_to`, `given_at` (при `given` ставиться сьогодні), `note`, `why`, `for_whom[]`, `occasions[]`. Повертає {`ok`}.
- `gift_add(p jsonb)`: `title` (обов'язково), `kind`, `url` (лише https), `price_uah`, `note`, `why`, `tags[]`, `for_whom[]`. Повертає {`ok`, `id`}.
- `gift_person_set(p jsonb)`: без `id` створює (потрібне `name`), з `id` править: `name`, `relation`, `month` і `day` разом, `year`, `hidden`. Повертає {`ok`, `id`} або {`ok: false`, `error`: date/year/name}.

## Таблиці
- `gift_ideas`: поля вище плюс `data jsonb`; `status` check (idea, planned, bought, given, skip); `kind` check; `ref` unique (для імпорту без дублів).
- `gift_people`: `id`, `name`, `relation`, `bday_month`, `bday_day`, `birth_year`, `approx`, `note`, `source`, `hidden`, `sort`, `data jsonb`.
- Обидві з RLS і `revoke all ... from anon, authenticated`; бот пише лише через свою функцію `agent_*` (README, крок 3), прав на таблиці йому не давай.
- Імена й дати близьких це особисті дані: у демо лише вигадані.

## Що знадобиться
Нічого, окрім того, що вже є в стартері. Безкоштовно. Ціни й картинки з магазинів автоматично не тягнуться: вводь вручну чи через бота.

## Залежить від того, чого може не бути
- Немає імпорту з магазинів чи 3Д-каталогу: ідеї тільки від тебе й бота, поля `img`, `print_g`, `print_min` порожні.
- Немає людей з датами: блок «найближчі дні народження» порожній.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Прочитай `README.md` у цій теці.
2. Міграція з двома таблицями та check-ами.
3. RPC `gifts_overview`, `gift_set`, `gift_add`, `gift_person_set`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`, решті `revoke ... from public, anon`.
4. Бот: `agent_add_gift(p jsonb)` і `agent_save_person(p jsonb)`: SQL-функція в міграції, інструмент у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4 («ідея подарунка мамі: ...», «день народження брата 14 лютого»).
5. Демо: `python3 -I tools/demo_gifts.py`. Додай `gifts` у `connected: [...]` у `dashboard/config.js`.
6. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
