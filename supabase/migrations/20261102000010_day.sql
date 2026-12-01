-- LIFE starter: головна і «День».
-- dashboard(p_from): сон, кроки, пульс, чек-іни, нотатки за період (головна і графіки).
-- day_view(p_day): усе про один день (висновок, вправи, щоденник, нотатки).
-- security_info(): останні входи (Налаштування).
-- Ключі розділів, яких у стартері немає (екран, гроші, машина, лікарі), віддаються порожніми,
-- щоб фронт живого дашборда працював без змін.

create or replace function public.dashboard(p_from date default null)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_tz text := public.life_tz();
  v_today date := public.life_today();
  v_p date := greatest(coalesce(p_from, public.life_start()), v_today - 400);
  v_from timestamptz := (v_p::timestamp - interval '1 day') at time zone public.life_tz();
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return (
  with sleep_raw as (
    select public.hae_ts(m.data ->> 'sleepStart') as s_start, public.hae_ts(m.data ->> 'sleepEnd') as s_end,
           public.hae_ts(m.data ->> 'inBedStart') as bed_start, m.qty as total,
           public.hae_num(m.data -> 'deep') as deep, public.hae_num(m.data -> 'rem') as rem,
           public.hae_num(m.data -> 'core') as core, public.hae_num(m.data -> 'awake') as awake
    from public.health_metrics m
    where m.metric = 'sleep_analysis' and m.ts >= v_from
  ),
  sleep as (
    select distinct on (night) *
    from (select (coalesce(s_end, s_start) at time zone v_tz)::date as night, * from sleep_raw) x
    where night >= v_p
    order by night, total desc nulls last
  ),
  per_source as (
    select (m.ts at time zone v_tz)::date as day, m.metric, m.source, sum(m.qty) as total
    from public.health_metrics m
    where m.ts >= v_from and m.metric in ('step_count', 'active_energy', 'apple_exercise_time', 'apple_stand_hour')
    group by 1, 2, 3
  ),
  sums as (  -- iPhone і годинник разом: більше джерело, а не сума двох
    select day, metric, max(total) as total from per_source group by 1, 2
  ),
  avgs as (
    select (m.ts at time zone v_tz)::date as day, m.metric, avg(m.qty) as avg_qty,
           min(coalesce(public.hae_num(m.data -> 'Min'), m.qty)) as min_qty,
           max(coalesce(public.hae_num(m.data -> 'Max'), m.qty)) as max_qty
    from public.health_metrics m
    where m.ts >= v_from and m.metric in ('heart_rate', 'resting_heart_rate', 'heart_rate_variability', 'respiratory_rate')
    group by 1, 2
  ),
  day_list as (select day from sums union select day from avgs),
  days as (
    select d.day,
      (select round(s.total) from sums s where s.day = d.day and s.metric = 'step_count') as steps,
      (select round(s.total / 4.184) from sums s where s.day = d.day and s.metric = 'active_energy') as active_kcal,
      (select round(s.total) from sums s where s.day = d.day and s.metric = 'apple_exercise_time') as exercise_min,
      (select round(s.total) from sums s where s.day = d.day and s.metric = 'apple_stand_hour') as stand_h,
      (select round(a.avg_qty::numeric, 1) from avgs a where a.day = d.day and a.metric = 'resting_heart_rate') as rhr,
      (select round(a.avg_qty::numeric, 1) from avgs a where a.day = d.day and a.metric = 'heart_rate_variability') as hrv,
      (select round(a.avg_qty::numeric) from avgs a where a.day = d.day and a.metric = 'heart_rate') as hr_avg,
      (select round(a.min_qty::numeric) from avgs a where a.day = d.day and a.metric = 'heart_rate') as hr_min,
      (select round(a.max_qty::numeric) from avgs a where a.day = d.day and a.metric = 'heart_rate') as hr_max
    from day_list d where d.day >= v_p
  )
  select jsonb_build_object(
    'generated_at', now(),
    'from', v_p,
    'tz', v_tz,
    'sleep', coalesce((select jsonb_agg(jsonb_build_object(
        'night', night, 'start', s_start, 'end', s_end, 'bed_start', bed_start,
        'total', round(total::numeric, 2), 'deep', round(deep::numeric, 2), 'rem', round(rem::numeric, 2),
        'core', round(core::numeric, 2), 'awake', round(awake::numeric, 2)) order by night) from sleep), '[]'::jsonb),
    'days', coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from days d), '[]'::jsonb),
    'checkins', coalesce((select jsonb_agg(jsonb_build_object(
        'day', c.day, 'kind', c.kind, 'mood', c.mood, 'energy', c.energy, 'sleep_quality', c.sleep_quality,
        'bedtime', c.bedtime, 'wake_time', c.wake_time, 'food', c.food, 'movement', c.movement,
        'note', c.note, 'habits', c.habits) order by c.day, c.kind)
      from public.checkins c where c.day >= v_p), '[]'::jsonb),
    'stats', '[]'::jsonb,
    'workouts', '[]'::jsonb,
    'notes', jsonb_build_object(
      'total', (select count(*) from public.notes),
      'new', (select count(*) from public.notes where status = 'new'),
      'week', (select count(*) from public.notes where saved_at >= now() - interval '7 days'),
      'by_kind', coalesce((select jsonb_object_agg(kind, n) from (
          select kind, count(*) as n from public.notes group by 1) k), '{}'::jsonb),
      'recent', coalesce((select jsonb_agg(r order by r.saved_at desc) from (
          select id, title, kind, source, url, status, saved_at, left(summary, 220) as summary
          from public.notes order by saved_at desc limit 15) r), '[]'::jsonb)),
    'last', jsonb_build_object(
      'ingest_at', (select max(l.at) from public.ingest_log l where l.ok),
      'metrics', coalesce((select jsonb_object_agg(metric, last_ts) from (
          select metric, max(ts) as last_ts from public.health_metrics group by 1) l), '{}'::jsonb)),
    -- стартер: норма їжі й сну на сьогодні і чи є в базі демо-дані.
    -- Години для текстів «Дня» ('HH:MI'): відбій з поточної цілі сну, чек-іни з app_config.
    -- Кінцевої цілі відбою (bedtime_final) у схемі немає: фронт тоді бере bedtime. Порожнє не віддаємо.
    'targets', coalesce(public.target_of(v_today), '{}'::jsonb) || jsonb_strip_nulls(jsonb_build_object(
      'bedtime', (select to_char(g.bedtime, 'HH24:MI') from public.sleep_goals g
                  where g.since <= v_today order by g.since desc limit 1),
      'morning_checkin', case when public.cfg('morning_checkin') ~ '^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$'
                              then to_char(public.cfg('morning_checkin')::time, 'HH24:MI') end,
      'evening_checkin', case when public.cfg('evening_checkin') ~ '^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$'
                              then to_char(public.cfg('evening_checkin')::time, 'HH24:MI') end,
      -- Ціль кроків зі звички steps (rule.min); немає звички чи числа = фронт бере 8 000.
      'steps', (select (h.rule ->> 'min')::int from public.habit_defs h
                where h.key = 'steps' and h.active and h.rule ->> 'min' ~ '^\d{1,6}$'))),
    'demo', exists (select 1 from public.app_config where key = 'demo_loaded_at'))
  );
end;
$fn$;

create or replace function public.day_view(p_day date)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_from timestamptz := (p_day::timestamp at time zone public.life_tz());
  v_to timestamptz := ((p_day + 1)::timestamp at time zone public.life_tz());
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'day', p_day,
    'summary', (select jsonb_build_object('text', s.summary, 'highlights', s.highlights, 'tone', s.tone,
                                          'source', s.source, 'at', s.updated_at)
                from public.day_summaries s where s.day = p_day),
    'summary_days', coalesce((select jsonb_agg(s.day order by s.day) from public.day_summaries s
                              where s.day between p_day - 60 and p_day + 60), '[]'::jsonb),
    'workouts', '[]'::jsonb,
    'exercise_min', (select round(max(x.s)) from (
                       select sum(m.qty) s from public.health_metrics m
                       where m.metric = 'apple_exercise_time' and m.ts >= v_from and m.ts < v_to
                       group by m.source) x),
    'screen', '[]'::jsonb,
    'screen_sync', '{}'::jsonb,
    'projects', '[]'::jsonb,
    'web', '[]'::jsonb,
    'spend', '[]'::jsonb,
    'spend_skip', '[]'::jsonb,
    -- дні заготовки їжі за 3 тижні (фронт показує, чи був мілпреп цього тижня)
    'mealprep', coalesce((select jsonb_agg(x.d order by x.d) from (
        select c.day as d from public.checkins c
        where c.day between p_day - 20 and p_day and (c.habits ->> 'mealprep') = 'true'
        union
        select m.day from public.habit_marks m
        where m.key = 'mealprep' and m.value and m.day between p_day - 20 and p_day) x), '[]'::jsonb),
    'diary', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'excerpt', left(d.body, 280)) order by d.id)
      from public.diary d where d.entry_date = p_day), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'kind', n.kind, 'source', n.source) order by n.saved_at)
      from public.notes n where n.saved_at >= v_from and n.saved_at < v_to), '[]'::jsonb),
    'car', '[]'::jsonb,
    'appointments', '[]'::jsonb
  );
end;
$fn$;

-- Останні входи (Налаштування → Безпека)
create or replace function public.security_info()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
          'created_at', s.created_at, 'refreshed_at', s.refreshed_at, 'aal', s.aal,
          'user_agent', left(s.user_agent, 200), 'ip', host(s.ip),
          'current', s.id::text = auth.jwt() ->> 'session_id') order by s.created_at desc)
      from (select * from auth.sessions where user_id = auth.uid() order by created_at desc limit 10) s), '[]'::jsonb));
end;
$fn$;

revoke all on function public.dashboard(date), public.day_view(date), public.security_info() from public, anon, authenticated;
grant execute on function public.dashboard(date), public.day_view(date), public.security_info() to authenticated;
