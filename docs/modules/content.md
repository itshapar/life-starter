# Контент

Ключ розділу: `content`. Складність: середньо.
Добрий перший крок: дані вводяться вручну в самому розділі чи через бота, сторонніх сервісів не треба.

## Що показує
- Контент-план: ідеї, сценарії й відео в роботі. Вкладки: В роботі, Ідеї, Вийшло, Залетіли, Відхилені, Усе.
- Дошка за етапами (Ідеї, До роботи, Пишу сценарій, До зйомки, Монтаж, До публікації, Вийшло, Відхилено) чи за рубриками, або таблиця з сортуванням.
- Запис відкривається сторінкою: властивості (статус, рубрика, формати, теги, дати зйомки й публікації, дедлайн, посилання на файли, обкладинка, оплата монтажу) і редактор сценарію в markdown з автозбереженням.
- Для опублікованих: які відео вийшли з цього сценарію й скільки переглядів. Позначка «залетіло» ставиться, коли перегляди відео в 5 разів вищі за медіану ваших відео (`tt_median`).

## Звідки дані в оригіналі
- Записи вводяться в самому розділі. Колись один раз імпортовані з Notion і Todoist; повторного імпорту немає.
- Перегляди беруться з розділу `social` (фронт і `content_post_link` зараз рахують лише платформу `tiktok`): зв'язок «сценарій, відео» у таблиці `content_posts`, автозіставлення за датою чи брендом із підпису, ручна правка завжди сильніша.

## Що чекає дашборд
- `content_overview()`: obj `{items, tt_median, at}`.
  - `items`: масив `{id, parent_id, title, status, topic, formats: [...], tags: [...], about, deadline, due, shoot_on, publish_on, posted_at, files bool, editor_paid bool, edit_cost, thumb, icon, sort, created_at, updated_at, src ('life'|'notion'|'todoist'), delegated bool, guess bool, words, head (початок тексту до 220 знаків), tt}`. `tt`: `{v перегляди, l, sh, how, n}` найкращого відео або `null`.
  - `tt_median`: медіана переглядів ваших відео, число.
- `content_get(p_id bigint)`: `{id, script, body, files_url, notion_url, updated_at, kids: [{id, title, status}], posts: [{platform, id, at, title, url, thumb, dur, views, likes, comments, shares, how}], near: [...]}`. `near` це відео за ±6 днів від дати публікації для ручної прив'язки.
- Зміни (усі `is_owner()`): `content_add(p jsonb)` (`title`, `status`, `formats`), `content_set(p_id, p jsonb)` (частковий патч полів вище і `script`), `content_delete(p_id)`, `content_restore(p jsonb)` (повернути видалений рядок), `content_post_link(p_id, p_platform, p_external, p_on bool)`.
- Статуси: `idea`, `todo`, `draft`, `rewrite`, `script`, `refilm`, `shot`, `edit`, `ready`, `scheduled`, `posted`, `skip`. Формати: `short`, `long`, `story`, `carousel`, `tg`. Обкладинка `thumb`: `backlog`, `todo`, `needs`, `progress`, `ready`.
- Демо-файл додатково має в елементах `script`, `notion_url`, `files_url`, `posts`, `near`: для ?mock, реальна RPC віддає їх лише в `content_get`.

## Таблиці
- `content_plan`: `id bigserial`, `parent_id`, `title`, `body`, `script`, `status`, `topic`, `formats text[]`, `tags text[]`, `about`, `due`, `deadline`, `shoot_on`, `publish_on`, `posted_at`, `files_url`, `editor_paid`, `edit_cost`, `thumb`, `icon`, `sort`, `data jsonb`, `created_at`, `updated_at`. У `check` статусів і форматів виписати списки вище.
- `content_posts`: `platform`, `external_id`, `content_id` (FK з `on delete cascade`), `how` (`brand`, `date`, `manual`, `rejected`). Потрібна лише разом із `social`.
- RLS і `revoke all ... from anon, authenticated`.

## Що знадобиться
- Нічого стороннього. Безкоштовно.

## Залежить від того, чого може не бути
- Без розділу `social` блок «Вийшло», «Залетіли» і перегляди порожні: решта працює. Віддавай `tt: null`, `tt_median: null`.
- Посилання на файли й сценарії це звичайні `https://` адреси; зовнішніх сервісів для цього не треба.
- Розділ `edu` пов'язує уроки із записами контенту; без `content` постав у уроків `content_id` без зовнішнього ключа.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Міграція за зразком `README.md` у цій теці: `content_plan`, за потреби `content_posts`, RLS, `revoke`.
2. Сім RPC зі списку вище: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`, текстові поля обрізай на вході.
3. Для бота: `agent_*` функція, що додає ідею в `content_plan` зі статусом `idea` («запиши ідею відео»). Прямий SQL агенту не давай. Інструмент бота: SQL-функція в міграції, опис у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
4. Демо: `python3 tools/demo_content.py` пише `dashboard/demo/content.json`.
5. Додай `"content"` у `connected: [...]` у `dashboard/config.js`.
6. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
