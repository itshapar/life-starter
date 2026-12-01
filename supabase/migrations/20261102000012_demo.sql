-- LIFE starter: демо-дані.
-- Після установки в базі вигадані дані за 30 минулих днів, щоб дашборд і бот було видно в роботі.
-- Прибрати одним рядком у SQL Editor Supabase:   select public.demo_clear();
-- Повернути (на дні до сьогодні):                select public.demo_load();
--
-- Як демо не змішується зі справжнім:
--   1. Кожен демо-рядок має is_demo = true (у health_metrics ще source = 'demo'), demo_clear() видаляє лише їх.
--   2. Демо лише за минулі дні (від -30 до -1), сьогодні завжди справжнє.
--   3. demo_load() не кладе демо в день, де вже є справжній запис того ж виду.
--   4. Коли справжній запис з'являється в день з демо (бот, дашборд, Health Auto Export), демо того дня
--      й того виду прибирається само (тригери нижче і перевірки в agent_*).
-- Самі демо-записи генерує tools/make_seed.py у міграцію demo_seed (функція public.demo_seed()).

-- ---------- Самоочищення: справжній запис витісняє демо того ж дня ----------

create or replace function public.demo_evict()
returns trigger
language plpgsql security definer
set search_path = ''
as $fn$
begin
  if not exists (select 1 from public.app_config where key = 'demo_loaded_at') then
    return null;
  end if;
  if tg_table_name = 'meals' then
    delete from public.meals m using (select distinct day from ins where not is_demo) x
    where m.is_demo and m.day = x.day;
  elsif tg_table_name = 'health_metrics' then
    delete from public.health_metrics m
    using (select distinct metric, (ts at time zone public.life_tz())::date as day from ins where not is_demo) x
    where m.is_demo and m.metric = x.metric
      and m.ts >= x.day::timestamp at time zone public.life_tz()
      and m.ts < (x.day + 1)::timestamp at time zone public.life_tz();
  elsif tg_table_name = 'diary' then
    delete from public.diary d using (select distinct entry_date from ins where not is_demo) x
    where d.is_demo and d.entry_date = x.entry_date;
  elsif tg_table_name = 'dreams' then
    delete from public.dreams d using (select distinct day from ins where not is_demo) x
    where d.is_demo and d.day = x.day;
  end if;
  return null;
end;
$fn$;

create trigger meals_demo_evict after insert on public.meals
  referencing new table as ins for each statement execute function public.demo_evict();
create trigger health_metrics_demo_evict after insert on public.health_metrics
  referencing new table as ins for each statement execute function public.demo_evict();
create trigger diary_demo_evict after insert on public.diary
  referencing new table as ins for each statement execute function public.demo_evict();
create trigger dreams_demo_evict after insert on public.dreams
  referencing new table as ins for each statement execute function public.demo_evict();

-- ---------- Хто може ----------
-- Власник з дашборда, або SQL Editor / CLI: роль postgres чи будь-яка, що в неї входить
-- (db push у хмарі йде тимчасовою роллю cli_login_postgres, member of postgres).
-- Ролі API (anon, authenticated, authenticator) у postgres не входять. Бот ці функції не кличе.
create or replace function public.demo_allowed()
returns boolean
language sql stable security definer
set search_path = ''
as $fn$
  select session_user = 'supabase_admin'
      or pg_catalog.pg_has_role(session_user, 'postgres', 'member')
      or public.is_owner();
$fn$;

-- ---------- Прибрати ----------

create or replace function public.demo_clear()
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  r jsonb := '{}'::jsonb;
  n int;
begin
  if not public.demo_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.health_metrics where is_demo; get diagnostics n = row_count; r := r || jsonb_build_object('health_metrics', n);
  delete from public.meals where is_demo;          get diagnostics n = row_count; r := r || jsonb_build_object('meals', n);
  delete from public.checkins where is_demo;       get diagnostics n = row_count; r := r || jsonb_build_object('checkins', n);
  delete from public.day_summaries where is_demo;  get diagnostics n = row_count; r := r || jsonb_build_object('day_summaries', n);
  delete from public.habit_marks where is_demo;    get diagnostics n = row_count; r := r || jsonb_build_object('habit_marks', n);
  delete from public.path_days where is_demo;      get diagnostics n = row_count; r := r || jsonb_build_object('path_days', n);
  delete from public.path_calendar where is_demo;  get diagnostics n = row_count; r := r || jsonb_build_object('path_calendar', n);
  delete from public.notes where is_demo;          get diagnostics n = row_count; r := r || jsonb_build_object('notes', n);
  delete from public.diary where is_demo;          get diagnostics n = row_count; r := r || jsonb_build_object('diary', n);
  delete from public.dreams where is_demo;         get diagnostics n = row_count; r := r || jsonb_build_object('dreams', n);
  delete from public.app_config where key = 'demo_loaded_at';
  return jsonb_build_object('ok', true, 'deleted', r);
end;
$fn$;

-- ---------- Завантажити ----------
-- Дні в demo_seed() відносні (d = -1 вчора). Повторний виклик спершу прибирає старе демо.

create or replace function public.demo_load()
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  s jsonb;
  v_base date := public.life_today();
  v_tz text := public.life_tz();
begin
  if not public.demo_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform public.demo_clear();
  s := public.demo_seed();
  insert into public.app_config (key, value) values ('demo_loaded_at', now()::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();

  -- їжа і вода: лише в дні без справжньої їжі
  insert into public.meals (day, eaten_at, meal, title, items, homemade, kcal, protein, fat, carbs, fiber, fluid_ml,
                            caffeine_mg, estimate, source, is_demo)
  select v_base + x.d, case when x.t is not null then (v_base + x.d + x.t::time) at time zone v_tz end,
         x.meal, x.title, x.items, x.homemade, x.kcal, x.protein, x.fat, x.carbs, x.fiber, x.fluid_ml, x.caffeine_mg,
         true, 'demo', true
  from jsonb_to_recordset(s -> 'meals') as x(d int, t text, meal text, title text, items text, homemade boolean,
       kcal numeric, protein numeric, fat numeric, carbs numeric, fiber numeric, fluid_ml numeric, caffeine_mg numeric)
  where x.d between -60 and -1
    and not exists (select 1 from public.meals m where m.day = v_base + x.d and not m.is_demo);

  -- чек-іни
  insert into public.checkins (day, kind, mood, energy, sleep_quality, bedtime, wake_time, note, habits, is_demo)
  select v_base + x.d, x.kind, x.mood, x.energy, x.sleep_quality, x.bedtime::time, x.wake_time::time, x.note, x.habits, true
  from jsonb_to_recordset(s -> 'checkins') as x(d int, kind text, mood smallint, energy smallint, sleep_quality smallint,
       bedtime text, wake_time text, note text, habits jsonb)
  where x.d between -60 and -1
  on conflict (day, kind) do nothing;

  insert into public.day_summaries (day, summary, highlights, tone, source, is_demo)
  select v_base + x.d, x.summary, coalesce(x.hl, '[]'::jsonb), x.tone, 'demo', true
  from jsonb_to_recordset(s -> 'summaries') as x(d int, summary text, hl jsonb, tone text)
  where x.d between -60 and -1
  on conflict (day) do nothing;

  -- погодинні метрики (кроки, енергія, вправи, пульс): лише там, де за день цієї метрики нічого справжнього
  insert into public.health_metrics (metric, ts, qty, units, source, data, is_demo)
  select x.m, (v_base + x.d + make_interval(hours => x.h, mins => coalesce(x.mi, 0))) at time zone v_tz, x.q, x.u, 'demo',
         coalesce(x.data, '{}'::jsonb), true
  from jsonb_to_recordset(s -> 'health') as x(m text, d int, h int, mi int, q double precision, u text, data jsonb)
  where x.d between -60 and -1
    and not exists (select 1 from public.health_metrics r
                    where r.metric = x.m and not r.is_demo
                      and r.ts >= (v_base + x.d)::timestamp at time zone v_tz
                      and r.ts < (v_base + x.d + 1)::timestamp at time zone v_tz)
  on conflict (metric, ts, source) do nothing;

  -- ночі: d = день пробудження, початок увечері попереднього дня (або після півночі)
  insert into public.health_metrics (metric, ts, qty, units, source, data, is_demo)
  select 'sleep_analysis', y.st, y.total, 'hr', 'demo',
         jsonb_build_object('sleepStart', to_char(y.st, 'YYYY-MM-DD"T"HH24:MI:SSOF'),
                            'sleepEnd', to_char(y.en, 'YYYY-MM-DD"T"HH24:MI:SSOF'),
                            'inBedStart', to_char(y.st - interval '15 minutes', 'YYYY-MM-DD"T"HH24:MI:SSOF'),
                            'inBedEnd', to_char(y.en + interval '5 minutes', 'YYYY-MM-DD"T"HH24:MI:SSOF'),
                            'totalSleep', y.total, 'deep', y.deep, 'rem', y.rem, 'core', y.core, 'awake', y.awake,
                            'source', 'demo'),
         true
  from (select x.*,
               ((v_base + x.d - case when x.start >= '12:00' then 1 else 0 end) + x.start::time) at time zone v_tz as st,
               ((v_base + x.d) + x.wake::time) at time zone v_tz as en
        from jsonb_to_recordset(s -> 'sleep') as x(d int, start text, wake text, total double precision,
             deep double precision, rem double precision, core double precision, awake double precision)
        where x.d between -60 and -1) y
  where not exists (select 1 from public.health_metrics r
                    where r.metric = 'sleep_analysis' and not r.is_demo
                      and r.ts between y.st - interval '12 hours' and y.en)
  on conflict (metric, ts, source) do nothing;

  -- відмітки звичок, режими Шляху, події
  insert into public.habit_marks (day, key, value, source, is_demo)
  select v_base + x.d, x.key, x.value, 'demo', true
  from jsonb_to_recordset(s -> 'habit_marks') as x(d int, key text, value boolean)
  where x.d between -60 and -1 and exists (select 1 from public.habit_defs h where h.key = x.key)
  on conflict (day, key) do nothing;

  insert into public.path_days (day, mode, note, source, is_demo)
  select v_base + x.d, x.mode, x.note, 'demo', true
  from jsonb_to_recordset(s -> 'path_days') as x(d int, mode text, note text)
  where x.d between -60 and -1
  on conflict (day) do nothing;

  insert into public.path_calendar (day, end_day, title, kind, source, is_demo)
  select v_base + x.d, v_base + x.e, x.title, x.kind, 'manual', true
  from jsonb_to_recordset(s -> 'calendar') as x(d int, e int, title text, kind text)
  where x.d between -60 and 200;

  -- нотатки, щоденник, сни
  insert into public.notes (kind, title, url, source, author, body, summary, tags, status, saved_at, is_demo)
  select x.kind, x.title, x.url, 'demo', x.author, x.body, x.summary,
         coalesce(array(select jsonb_array_elements_text(x.tags)), '{}'), x.status,
         (v_base + x.d + coalesce(x.t, '12:00')::time) at time zone v_tz, true
  from jsonb_to_recordset(s -> 'notes') as x(d int, t text, kind text, title text, url text, author text, body text,
       summary text, tags jsonb, status text)
  where x.d between -60 and -1;

  insert into public.diary (entry_date, title, body, mood, origin, is_demo)
  select v_base + x.d, x.title, x.body, x.mood, 'import', true
  from jsonb_to_recordset(s -> 'diary') as x(d int, title text, body text, mood text)
  where x.d between -60 and -1
    and not exists (select 1 from public.diary r where r.entry_date = v_base + x.d and not r.is_demo);

  insert into public.dreams (day, title, summary, tone, recall, themes, source, is_demo)
  select v_base + x.d, x.title, x.summary, x.tone, x.recall, array(select jsonb_array_elements_text(x.themes)), 'demo', true
  from jsonb_to_recordset(s -> 'dreams') as x(d int, title text, summary text, tone text, recall text, themes jsonb)
  where x.d between -60 and -1
    and not exists (select 1 from public.dreams r where r.day = v_base + x.d and not r.is_demo);

  return public.demo_status();
end;
$fn$;

-- ---------- Стан ----------

create or replace function public.demo_status()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  if not public.demo_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'loaded', exists (select 1 from public.app_config where key = 'demo_loaded_at'),
    'loaded_at', public.cfg('demo_loaded_at'),
    'clear', 'select public.demo_clear();',
    'rows', jsonb_build_object(
      'health_metrics', (select count(*) from public.health_metrics where is_demo),
      'meals', (select count(*) from public.meals where is_demo),
      'checkins', (select count(*) from public.checkins where is_demo),
      'day_summaries', (select count(*) from public.day_summaries where is_demo),
      'habit_marks', (select count(*) from public.habit_marks where is_demo),
      'path_days', (select count(*) from public.path_days where is_demo),
      'path_calendar', (select count(*) from public.path_calendar where is_demo),
      'notes', (select count(*) from public.notes where is_demo),
      'diary', (select count(*) from public.diary where is_demo),
      'dreams', (select count(*) from public.dreams where is_demo)));
end;
$fn$;

revoke all on function public.demo_evict(), public.demo_allowed(), public.demo_clear(), public.demo_load(), public.demo_status()
  from public, anon, authenticated;
grant execute on function public.demo_clear(), public.demo_load(), public.demo_status() to authenticated;
