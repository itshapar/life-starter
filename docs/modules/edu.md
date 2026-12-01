# Навчання

Ключ розділу: `edu`. Складність: середньо.
Добрий перший крок: дані вводяться вручну в самому розділі чи через бота, сторонніх сервісів не треба.

## Що показує
- Курси й продукти, які ви робите для інших: міні-курси, інтенсиви, лекції, конспекти, послуги. Групи за статусом: роблю, доступні, у планах, архів. Пошук по всіх уроках.
- Сторінка курсу: опис, план, модулі з уроками (згорнуті групи, відкритий поточний), стрибок за змістом.
- Урок: властивості (статус, посилання на відео, слайди й файли), редактор сценарію в markdown з автозбереженням, перехід між уроками.
- За бажанням урок як на навчальній платформі: блоки (відео, текст, домашка, конспект, матеріали) з імпорту.

## Звідки дані в оригіналі
- Сценарії пишуться в самому розділі; структура курсів перенесена з Notion один раз. Блоки уроків приходять імпортом з окремої навчальної платформи (у стартері її немає).
- Відео уроків відтворюються з сервісу відео (`viewerUrl`, див. `video`), слайди й файли це посилання.

## Що чекає дашборд
- `edu_overview()`: obj `{courses, lessons, at}` (демо має ще необов'язковий `cheat`, фронт його не використовує).
  - `courses`: `{id, slug, title, kind ('course'|'mini'|'intensive'|'lecture'|'notes'|'service'|'other'), status ('idea'|'making'|'live'|'archive'), about, plan, price, currency, sort, updated_at}`.
  - `lessons`: `{id, course_id, module, module_sort, sort, title, status ('idea'|'todo'|'draft'|'script'|'record'|'edit'|'done'|'skip'), words, head (до 200 знаків), slides bool, video bool, pv, hw bool, plat bool, content_id, updated_at}`. `pv` кількість відеоблоків, `hw` є домашка, `plat` є імпорт з платформи.
- `edu_get(p_id bigint)`: `{id, script, slides_url, video_url, files_url, updated_at, blocks, platform_at, notes, content}`. `blocks`: масив блоків `{t: video|text|homework|notes|..., ...}`; `notes`: obj `{id: {title, script}}` конспектів, на які посилаються блоки; `content`: `{id, title, status}` пов'язаного запису контенту.
- Зміни (усі `is_owner()`): `edu_course_add(p)` (`title`, `kind`), `edu_course_set(p_id, p)` (`title`, `status`, `kind`, `about`, `plan`, `price`, `currency`), `edu_lesson_add(p)` (`course_id`, `title`, `module`, `status`), `edu_lesson_set(p_id, p)` (`title`, `status`, `module`, `module_sort`, `sort`, `script`, `slides_url`, `video_url`, `files_url`, `content_id`). У оригіналі є ще `edu_lesson_delete` і `edu_lesson_restore`, фронт їх не кличе.

## Таблиці
- `edu_courses`: `id bigserial`, `slug unique`, `title`, `kind`, `status`, `about`, `plan`, `price`, `currency`, `sort`, `data jsonb`, `created_at`, `updated_at`.
- `edu_lessons`: `id`, `course_id` (FK, `on delete cascade`), `module`, `module_sort`, `sort`, `title`, `status`, `script`, `slides_url`, `video_url`, `files_url`, `content_id`, `blocks jsonb default '[]'`, `platform_id`, `platform_at`, `data`, `created_at`, `updated_at`.
- Посилання з полів `*_url` пускай лише `https://`. Скрипти до 300 тис. знаків.
- RLS і `revoke all ... from anon, authenticated`.

## Що знадобиться
- Нічого стороннього. Безкоштовно. Для відео уроків свій сервіс відео чи прямі посилання.

## Залежить від того, чого може не бути
- Зв'язок з `content` необов'язковий: без нього `content_id` лишається `null`, а в `edu_get` поле `content` теж `null`.
- Блоки з навчальної платформи й `platform_id` у стартері не заповнюються: без імпорту віддавай `blocks: []`, `plat: false`.
- Без `viewerUrl` відео в уроці не грає, лишається посилання.
- Не плутати з розділом `study`: тут ви навчаєте, там навчаєтесь.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Міграція за зразком `README.md` у цій теці: `edu_courses`, `edu_lessons`, RLS, `revoke`, індекс (`course_id`, `module_sort`, `sort`).
2. RPC `edu_overview`, `edu_get` і чотири змінні: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`; зміни повертають `{ok: true}`, а якщо запису не знайдено, `{ok: false}` (фронт так і читає).
3. Для бота: `agent_*` функції для нового уроку чи ідеї курсу, прямий SQL агенту не давай. Інструмент бота: SQL-функція в міграції, опис у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
4. Демо: `python3 tools/demo_edu.py` пише `dashboard/demo/edu.json`.
5. Додай `"edu"` у `connected: [...]` у `dashboard/config.js`.
6. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
