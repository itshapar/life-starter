# Лікарі

Ключ розділу: `health`. Складність: середньо.
Добрий перший крок: дані вводяться через бота, сторонніх сервісів не треба.

## Що показує
- Наступні записи до лікарів.
- Документи за датою: візити, аналізи, діагностика, процедури, довідки, щеплення. У картці: скарги, висновок, призначення, показники аналізів з нормою й прапорцем, коротке резюме простими словами.
- Профіль тварини, якщо вона є (вага, щеплення, догляд). Необов'язково.

## Звідки дані в оригіналі
- Таблиці `medical_records`, `lab_results`, `appointments`, `pets`. Документи (скани, PDF) розбирає окремий скрипт з локальної теки, а потім звичайні insert. Збереженої функції імпорту в базі немає, скрипту розбору в стартері теж.
- Нагадування про записи й відповіді бота беруть ті самі таблиці. Правила відповідей лежать у `life_rules`, тема `medical`.

## Що чекає дашборд
- `medical_overview()`: об'єкт з трьома масивами.
  - `appointments[]` (лише `planned`): `id`, `pet_id`, `starts_at`, `specialty`, `doctor`, `clinic`, `reason`, `status`, `note`.
  - `records[]` (нові першими): `id`, `pet_id` (null означає власника), `date`, `kind` (visit, lab, imaging, diagnostic, procedure, surgery, vaccination, certificate), `specialty`, `title`, `clinic`, `doctor`, `complaints`, `findings`, `diagnosis`, `recommendations`, `prescriptions[]` {`name`, `dosage`, `duration`}, `summary`, `follow_up`, `labs[]` {`test`, `value`, `units`, `ref`, `flag` (high/low/normal/abnormal)}.
  - `pets[]`: `id`, `name`, `species`, `breed`, `sex`, `birth_date`, `note`, `data` {`chronic`, `clinics[]`, `weights[]` {`kg`, `date`}, `vaccinations[]` {`date`, `vaccine`, `next_due`}, `care[]` {`k`, `v`}}.
- RPC змін у дашборді немає: записи додає бот чи скрипт.

## Таблиці
- `medical_records`: `id`, `pet_id`, `visit_date`, `kind` (check зі списку вище), `specialty`, `title`, `clinic`, `doctor`, `complaints`, `findings`, `diagnosis`, `recommendations`, `prescriptions jsonb`, `summary`, `follow_up`, `source`, `data jsonb`.
- `lab_results`: `record_id`, `pos`, `test`, `value`, `value_num`, `units`, `ref_range`, `flag`.
- `appointments`: `starts_at`, `specialty`, `doctor`, `clinic`, `reason`, `status` (planned/done/cancelled), `record_id`, `note`.
- `pets` (необов'язково): див. форму вище.
- Усі з RLS і `revoke all ... from anon, authenticated`.

## Що знадобиться
- Нічого платного. Telegram-бот і Supabase уже є в стартері. Для розбору сканів потрібен ключ Claude API (як для бота).
- Це найчутливіші дані системи: не клади їх у демо, скріни й публічні репозиторії.

## Залежить від того, чого може не бути
- Немає документів: розділ порожній, наповнюється за словами боту чи вручну.
- Немає тварин: масив `pets` порожній, блок не показується.
- Ліки й діагнози бот не вигадує: лише записує й нагадує з уже збереженого. Бот не ставить діагнозів і не призначає ліки, нагадує, що це не заміна лікаря, а рецептурні (`rx_only`) без лікаря не радить.

## Як підключити
Закладай 1-2 години: SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки.
1. Прочитай `README.md` у цій теці (порядок міграцій, ролі).
2. Міграція з таблицями вище: RLS, `revoke all ... from anon, authenticated`; бот пише лише через свою функцію `agent_*` (README, крок 3), прав на таблиці йому не давай.
3. RPC `medical_overview()`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`.
4. Бот: `agent_add_appointment(p jsonb)` і `agent_add_record(p jsonb)`: SQL-функція в міграції, інструмент у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4. Правило `medical` у `life_rules`: відповідати лише з таблиць, не лікувати, не радити `rx_only`.
5. Демо: функція `make_health()` у `tools/make_demo.py` (дані вигадані). Додай `health` у `connected: [...]` у `dashboard/config.js`.
6. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
