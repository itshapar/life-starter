# Рецепти й мілпреп

Ключ розділу: `recipes`. Складність: середньо.
Добрий перший крок: дані вводяться через бота, сторонніх сервісів не треба.

## Що показує
- Збережені рецепти карточками: назва, джерело, час, склад, КБЖВ на порцію, статус.
- Рецепти, позначені як мілпреп: скільки судочків виходить, скільки днів тримається, КБЖВ судочка.
- «Мікси мілпрепу»: збираєш план на тиждень з рецептів і своїх позицій, бачиш суму КБЖВ проти денної норми, кнопка «приготовано» перетворює мікс на активні порції.
- Активні порції (пресети) для швидкого запису їжі ботом: «з'їв курку з булгуром» бере готові КБЖВ.

## Звідки дані в оригіналі
- Рецепти це нотатки (`notes`, `kind = 'recipe'`): посилання скидається боту, окрема функція розбору дістає склад, час, КБЖВ у `data.extract`, а мілпреп-поля лежать у `data.mealprep`.
- Порції: таблиця `meal_presets`. Плани: `mealprep_plans`. Норма: `nutrition_targets`.

## Що чекає дашборд
- `mealprep_overview()`: об'єкт. `target` {`since`, `kcal`, `protein`, `fat_min`, `fat_max`, `carbs`, `fiber`, `fluid_ml`}; `at`; `recipes[]` {`id`, `title`, `url`, `source`, `author`, `tags[]`, `status`, `saved_at`, `cover`, `mp` {`name`, `emoji`, `slot`, `batch`, `keeps`, `est`, `box` {`label`, `kcal`, `protein`, `fat`, `carbs`, `fiber`}}, `nutrition` {`kcal`, `protein`, `fat`, `carbs`, `per`}, `lead`, `time`, `ingredients[]` (рядки)}; `presets[]` {`id`, `name`, `meal`, `portion`, `kcal`, `protein`, `fat`, `carbs`, `fiber`, `batch_date`, `servings`, `active`, `note`, `plan_id`, `recipe_id`, `emoji`}; `plans[]` {`id`, `title`, `status` (idea/planned/cooked), `cook_on`, `items[]`, `note`, `data`, `created_at`, `updated_at`}.
- Елемент плану `items[]`: `ref` (`recipe:<id>` чи `custom`), `title`, `emoji`, `meal` (breakfast/lunch/dinner/snack), `boxes` (1-30), `label`, `kcal`, `protein`, `fat`, `carbs`, `fiber`.
- `mealprep_save(p jsonb)`: p {`id` (null для нового), `title`, `status`, `cook_on`, `items`}; повертає рядок плану. Сервер чистить поля й обмежує числа.
- `mealprep_delete(p_id bigint)`; `mealprep_cook(p_id bigint, p_day date)`: створює активні порції з пунктів плану, старі партії деактивує, ставить `status = 'cooked'`. День у межах від -7 до +1 діб, повтор за той самий день нічого не дублює.

## Таблиці
- `notes` вже є в стартері, але `kind` не дозволяє `recipe`: у міграції розшир `check`.
- `meal_presets`: `id`, `name`, `aliases text[]`, `meal`, `portion`, `kcal`, `protein`, `fat`, `carbs`, `fiber`, `batch_date`, `servings`, `active`, `note`, `data jsonb`.
- `mealprep_plans`: `id`, `title`, `status`, `cook_on`, `items jsonb`, `note`, `data jsonb`, `created_at`, `updated_at`.
- `nutrition_targets`: у стартері поле `fat` одне, а дашборд чекає `fat_min` і `fat_max`; додай ці колонки або віддавай з RPC `fat` в обидва.

## Що знадобиться
- Ключ Claude API (вже потрібен боту): розбір рецепта з посилання чи фото.
- Платних сервісів більше немає. Соцмережі часто закриті від автоматичного читання: тоді склад введи боту текстом.

## Залежить від того, чого може не бути
- Немає розбору посилань: рецепти вносяться словами чи фото, поля `extract` заповнює агент. Окремої функції розбору в стартері немає.
- Немає обкладинок: `cover` порожнє, картка без картинки.
- КБЖВ рецепта це оцінка (`est: true`), справжні судочки можуть відрізнятись.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Прочитай `README.md` у цій теці.
2. Міграція: розширення `notes.kind`, таблиці `meal_presets`, `mealprep_plans` (RLS, `revoke all ... from anon, authenticated`; бот пише лише через свою функцію `agent_*` (README, крок 3), прав на таблиці йому не давай).
3. RPC `mealprep_overview`, `mealprep_save`, `mealprep_delete`, `mealprep_cook`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`.
4. Бот: `agent_save_recipe(p jsonb)` і `agent_save_preset(p jsonb)`; після цього «з'їв судочок» бере КБЖВ з активного пресета. Інструмент бота: SQL-функція в міграції, опис у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
5. Демо: `python3 -I tools/demo_recipes.py`. Додай `recipes` у `connected: [...]` у `dashboard/config.js`.
6. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
