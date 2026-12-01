# Навантаження Mac

Ключ розділу в меню: `mac` (модуль лежить у `dashboard/macload/`, демо `macload.json`). Складність: складно.

## Що показує
- Чи вистачає вашому Mac пам'яті й потужності: тиск пам'яті, своп, запис у своп (знос SSD), CPU (середній і пік), load average.
- Пам'ять і CPU по групах процесів (браузери, Claude, Figma, Docker, решта) і топ процесів.
- Дні, тижні, місяці в середньому; по кожному дню 10-хвилинні відрізки, що саме тоді було в роботі (застосунок на передньому плані, сесії Claude Code).
- Батарея: скільки хвилин від акумулятора, заряд, Вт розряду, що садить батарею без зарядки.
- Висновок «чи треба більше пам'яті» за відсотком годин із тиском.

## Звідки дані в оригіналі
- Логер на Mac щохвилини знімає `memory_pressure`, `sysctl`, `vm_stat`, `top`, `ioreg` (батарея, без sudo) і `lsappinfo` (застосунок на передньому плані). Зведення в години й 10-хвилинки шле щогодини скрипт, edge function прийому кладе їх у базу.
- Блок «що було в роботі» додатково бере `screen_time_hourly` з розділу `screen`.

## Що чекає дашборд
- `mac_load_overview(p_days int)`, фронт кличе з `120`:
  - `hours`: масив годин: `d` пристрій, `h` початок години, `n` хвилин записано, `pw`/`pc` хвилин тиску жовтого/червоного, `mf` мін. вільної пам'яті %, `u`/`um` зайнято середнє/макс ГБ, `c` стиснене, `s`/`sm` своп середній/макс, `so` запис у своп ГБ, `cpu`/`cp` CPU середній/пік %, `l` load average, `f` відкритих Figma, `g` пам'ять групами ГБ (obj), `gc` CPU групами % (obj), `fr` застосунки на передньому плані (obj назва:хвилин), `t` топ процесів (текст), `b` батарея (obj: `pd`, `a0`, `a1`, `bm`, `ch`, `p0`, `p1`, `w`, `mah`, `pt`, `pg` obj груп, `tp` масив пар [процес, число]).
  - `focus`: масив `{d день, k вид app/project, a назва, s секунд, sp секунд при тиску пам'яті}`.
  - `generated_at`: рядок.
- `mac_load_day(p_day date)`: obj `{day, from, to, slots, sessions, screen, days}`:
  - `slots`: 10-хвилинки з тими самими полями, що години (`at`, `n`, `pw`, `pc`, `mf`, `u`, `c`, `s`, `sm`, `so`, `cpu`, `cpm`, `l`, `f`, `g`, `gc`, `b`) плюс `tr` топ за пам'яттю, `tc` топ за CPU, `fa` застосунки на передньому плані, `cs` сесії Claude Code (масиви пар).
  - `sessions`: `{id, p, pn, t, n}` (ключ проєкту, назва проєкту, назва сесії, запитів), у оригіналі ще `from`/`to`.
  - `screen`: `{h, k, a, s}` топ-5 застосунків по годинах; `days`: масив днів, за які є дані.

## Таблиці
- `mac_load_hourly`: `device`, `hour`, `samples`, `pressure_warn_min`, `pressure_crit_min`, `mem_free_min`, `used_gb`, `used_gb_max`, `compressed_gb`, `swap_gb`, `swap_gb_max`, `swapout_gb`, `cpu_avg`, `cpu_p95`, `load_avg`, `figma_apps`, `groups`, `cpu_groups`, `front`, `top`, `battery` (jsonb); ключ (`device`, `hour`).
- `mac_load_slots`: те саме по 10-хвилинках (`at` замість `hour`) плюс `tr`, `tc`, `fa`, `cs`, `bat` (jsonb).
- Для `sessions` потрібна таблиця сесій із розділу `tokens` (`token_sessions`); без неї віддавай порожній масив.
- RLS і `revoke all ... from anon, authenticated` на обох.

## Що знадобиться
- Mac (будь-який Apple Silicon чи Intel) і доступ до терміналу. Python 3, LaunchAgent: логер постійно, відправник щогодини. Платного нічого.

## Залежить від того, чого може не бути
- Лише macOS: усі команди збору (`memory_pressure`, `vm_stat`, `ioreg`, `lsappinfo`) macOS-специфічні. Для Windows чи Linux потрібен свій збирач із такими самими полями.
- Без розділу `screen` блок `focus` порожній, без `tokens` порожні `sessions`: розділ усе одно працює.
- У оригіналі пристрій у SQL прибито одним значенням. Для стартера бери ім'я пристрою з прийнятого payload.
- Логер має пережити перезавантаження (LaunchAgent з `KeepAlive`), інакше в даних діри.
- Батарея з `ioreg` на настільних Mac відсутня: розділ без неї працює.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Міграція за зразком `README.md` у цій теці: дві таблиці, RLS, `revoke`, поля `battery`/`bat` одразу.
2. RPC `mac_load_overview(int)` і `mac_load_day(date)`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`. Межі доби в `mac_load_day` по `life_tz()` з зсувом 5 годин, як у `screen`.
3. Прийом `ingest_mac_load(ключ, payload, байти)` і edge function за зразком `health-ingest`: окремий ключ Mac лише заголовком `x-life-key`, у Keychain, у базі лише sha256; повторна відправка не дублює (upsert).
4. Логер і відправник на Mac як LaunchAgent. Mac лише джерело: LIFE без нього працює, розділ показує останні дані.
5. Демо: `python3 tools/demo_macload.py` пише `dashboard/demo/macload.json` і `macloadday.json`.
6. Додай `"mac"` у `connected: [...]` у `dashboard/config.js`.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
