-- LIFE starter: розділ «Сон».
-- Ніч приходить з годинника через Health Auto Export (health_metrics, metric sleep_analysis).
-- sleep_goals: ціль сну з датою (нова ціль = новий рядок): годин сну, час у ліжку, підйом.
-- sleep_nights (view): одна ніч = один рядок; night = день пробудження за часовим поясом timezone.
--   kind: night чи nap (денний сон: почався між 09:00 і 20:59 і коротший за 4 год).
--   Пульс, HRV і дихання беруться у вікні сну. Ковзні вікна 7 і 30 днів, борг сну проти цілі.
-- sleep_overview(): усе для розділу одним пакетом, лише власнику.
-- health_night_status(): чи доїхала ніч (поки iPhone заблокований, Health Auto Export не читає «Здоров'я»).

create table public.sleep_goals (
  since date primary key,
  hours numeric not null check (hours between 4 and 12),
  bedtime time not null,
  wake_time time not null,
  note text,
  created_at timestamptz not null default now()
);
comment on table public.sleep_goals is 'Ціль сну з датою: hours годин сну, bedtime час у ліжку, wake_time підйом. Нова ціль = новий рядок.';
alter table public.sleep_goals enable row level security;
insert into public.sleep_goals (since, hours, bedtime, wake_time, note)
values ('2000-01-01', 8, '23:00', '07:00', 'Ціль за замовчуванням: змінити = новий рядок з датою')
on conflict (since) do nothing;

-- Сни: що людина розповіла боту чи записала сама
create table public.dreams (
  id bigint generated always as identity primary key,
  day date not null,
  title text,
  summary text,
  body text,
  tone text,
  lucid boolean,
  recall text,
  themes text[],
  people text[],
  source text not null default 'telegram',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.dreams enable row level security;

-- Ціль сну тепер з sleep_goals
create or replace function public.target_of(p_day date)
returns jsonb
language sql stable
set search_path = ''
as $fn$
  select to_jsonb(t) - 'since'
         || jsonb_build_object('sleep_h', coalesce((select g.hours from public.sleep_goals g where g.since <= p_day
                                                    order by g.since desc limit 1), 8))
  from public.nutrition_targets t
  where t.since <= p_day
  order by t.since desc
  limit 1;
$fn$;

create or replace view public.sleep_nights with (security_invoker = true) as
with raw as (
  select h.id, h.qty::numeric as total, h.data, h.received_at,
         public.hae_ts(h.data ->> 'sleepStart') as st,
         public.hae_ts(h.data ->> 'sleepEnd') as en,
         public.hae_ts(h.data ->> 'inBedStart') as ibs,
         public.hae_ts(h.data ->> 'inBedEnd') as ibe
  from public.health_metrics h
  where h.metric = 'sleep_analysis' and h.qty > 0
    and h.data ? 'sleepStart' and h.data ? 'sleepEnd'
),
k as (
  select r.*,
         (r.en at time zone public.life_tz())::date as night,
         case when r.en - r.st < interval '4 hours'
               and extract(hour from r.st at time zone public.life_tz()) between 9 and 20 then 'nap' else 'night' end as kind
  from raw r
  where r.st is not null and r.en is not null
),
one as (
  select distinct on (night, kind) * from k order by night, kind, total desc
),
b as (
  select o.*,
         extract(epoch from o.en - o.st) / 3600 as span_h,
         (o.ibs is not null and o.ibe is not null
          and (o.ibs < o.st - interval '2 minutes' or o.ibe > o.en + interval '2 minutes')) as in_bed_tracked,
         -- хвилини від 18:00, щоб ніч не рвалась опівночі (00:28 = 388, 23:44 = 344)
         ((extract(hour from o.st at time zone public.life_tz()) * 60 + extract(minute from o.st at time zone public.life_tz()) - 1080 + 1440)::int % 1440) as start_min,
         ((extract(hour from o.en at time zone public.life_tz()) * 60 + extract(minute from o.en at time zone public.life_tz()) - 1080 + 1440)::int % 1440) as end_min,
         g.hours as goal_h,
         ((extract(hour from g.bedtime) * 60 + extract(minute from g.bedtime) - 1080 + 1440)::int % 1440) as goal_bed_min,
         hr.avg_hr, hr.min_hr, hr.min_hr_at, hr.hr_n, hrv.hrv, hrv.hrv_n, rr.resp, rr.resp_n
  from one o
  left join lateral (
    select sg.hours, sg.bedtime from public.sleep_goals sg where sg.since <= o.night order by sg.since desc limit 1
  ) g on true
  left join lateral (
    select avg(m.qty::numeric) as avg_hr,
           min(coalesce(public.hae_num(m.data -> 'Min')::numeric, m.qty::numeric)) as min_hr,
           (array_agg(m.ts order by coalesce(public.hae_num(m.data -> 'Min')::numeric, m.qty::numeric), m.ts))[1] as min_hr_at,
           count(*) as hr_n
    from public.health_metrics m
    where m.metric = 'heart_rate' and m.ts >= o.st and m.ts < o.en
  ) hr on true
  left join lateral (
    select avg(m.qty::numeric) as hrv, count(*) as hrv_n
    from public.health_metrics m
    where m.metric = 'heart_rate_variability' and m.ts >= o.st and m.ts < o.en
  ) hrv on true
  left join lateral (
    select avg(m.qty::numeric) as resp, count(*) as resp_n
    from public.health_metrics m
    where m.metric = 'respiratory_rate' and m.ts >= o.st and m.ts < o.en
  ) rr on true
),
c as (
  select b.*,
         case when in_bed_tracked then extract(epoch from ibe - ibs) / 3600 end as in_bed_h,
         case when in_bed_tracked and ibs < st then round(extract(epoch from st - ibs) / 60) end as latency_min,
         (start_min + (end_min - start_min + 1440) % 1440 / 2.0) as mid_min
  from b
)
select
  c.night, c.kind, c.id as metric_id,
  c.st as sleep_start, c.en as sleep_end,
  to_char(c.st at time zone public.life_tz(), 'HH24:MI') as start_local,
  to_char(c.en at time zone public.life_tz(), 'HH24:MI') as end_local,
  c.start_min, c.end_min, round(c.mid_min) as mid_min,
  round(c.total, 2) as total_h,
  round(c.span_h, 2) as span_h,
  c.in_bed_tracked, round(c.in_bed_h, 2) as in_bed_h, c.latency_min,
  round(100 * c.total / nullif(coalesce(c.in_bed_h, c.span_h), 0), 1) as efficiency,
  round(coalesce(public.hae_num(c.data -> 'deep')::numeric, 0), 2) as deep_h,
  round(coalesce(public.hae_num(c.data -> 'rem')::numeric, 0), 2) as rem_h,
  round(coalesce(public.hae_num(c.data -> 'core')::numeric, 0), 2) as core_h,
  round(coalesce(public.hae_num(c.data -> 'awake')::numeric, 0), 2) as awake_h,
  round(100 * coalesce(public.hae_num(c.data -> 'deep')::numeric, 0) / nullif(c.total, 0), 1) as deep_pct,
  round(100 * coalesce(public.hae_num(c.data -> 'rem')::numeric, 0) / nullif(c.total, 0), 1) as rem_pct,
  round(100 * coalesce(public.hae_num(c.data -> 'core')::numeric, 0) / nullif(c.total, 0), 1) as core_pct,
  round(c.avg_hr, 1) as avg_hr, round(c.min_hr) as min_hr,
  to_char(c.min_hr_at at time zone public.life_tz(), 'HH24:MI') as min_hr_at, c.hr_n,
  round(c.hrv, 1) as hrv, c.hrv_n, round(c.resp, 1) as resp, c.resp_n,
  c.goal_h,
  round(c.goal_h - c.total, 2) as debt_h,
  (c.start_min - c.goal_bed_min) as late_min,
  round(avg(c.total) over w7, 2) as avg7_h,
  count(*) over w7 as n7,
  round(avg(c.total) over w30, 2) as avg30_h,
  count(*) over w30 as n30,
  round(sum(c.goal_h - c.total) over w7, 2) as debt7_h,
  round(stddev_samp(c.start_min) over w7) as bed_sd7_min,
  round(c.mid_min - avg(c.mid_min) over w30) as jetlag_min,
  c.received_at
from c
window w7 as (partition by c.kind order by c.night range between interval '6 days' preceding and current row),
       w30 as (partition by c.kind order by c.night range between interval '29 days' preceding and current row);
revoke all on public.sleep_nights from anon, authenticated;

-- Чи доїхала ніч: arrived, pending (після 05:00 телефон ще нічого не надіслав) чи missing
create or replace function public.health_night_status(p_day date default null)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_day date := coalesce(p_day, public.life_today());
  v_from timestamptz := (v_day::timestamp + time '05:00') at time zone public.life_tz();
  v_last_packet timestamptz;
  v_sleep record;
  v_night_hr int;
  v_status text;
  v_hint text;
begin
  select max(l.at) into v_last_packet from public.ingest_log l
  where l.ok and l.metrics is not null and l.at > now() - interval '7 days';

  select h.qty, h.received_at, h.data,
         public.hae_ts(h.data ->> 'sleepStart') as st, public.hae_ts(h.data ->> 'sleepEnd') as en
    into v_sleep
  from public.health_metrics h
  where h.metric = 'sleep_analysis'
    and (coalesce(public.hae_ts(h.data ->> 'sleepEnd'), h.ts) at time zone public.life_tz())::date = v_day
  order by h.qty desc nulls last
  limit 1;

  select count(*) into v_night_hr from public.health_metrics
  where metric = 'heart_rate'
    and ts >= (v_day::timestamp at time zone public.life_tz()) and ts < v_from;

  if v_sleep.qty is not null then
    v_status := 'arrived';
    v_hint := 'Сон за ніч є.';
  elsif v_last_packet is null or v_last_packet < v_from then
    v_status := 'pending';
    v_hint := 'Ніч ще не доїхала: після 05:00 телефон не надіслав жодного пакета (поки iPhone заблокований, Health Auto Export не читає «Здоров''я»). Не кажи, що сну немає, попроси розблокувати iPhone.';
  elsif v_night_hr > 0 then
    v_status := 'missing';
    v_hint := 'Пакети після 05:00 є, пульс уночі є, а запису сну немає: перевір у «Здоров''я» режим сну і відстеження сну.';
  else
    v_status := 'missing';
    v_hint := 'Пакети після 05:00 є, але за ніч немає ні сну, ні пульсу: годинника не було на руці або він не синхронізувався.';
  end if;

  return jsonb_build_object(
    'day', v_day,
    'status', v_status,
    'hint', v_hint,
    'last_packet_at', to_char(v_last_packet at time zone public.life_tz(), 'YYYY-MM-DD HH24:MI'),
    'night_hr_points', v_night_hr,
    'sleep', case when v_sleep.qty is null then null else jsonb_build_object(
      'hours', round(v_sleep.qty::numeric, 2),
      'start', to_char(v_sleep.st at time zone public.life_tz(), 'HH24:MI'),
      'end', to_char(v_sleep.en at time zone public.life_tz(), 'HH24:MI'),
      'deep_min', round(coalesce(public.hae_num(v_sleep.data -> 'deep')::numeric, 0) * 60),
      'rem_min', round(coalesce(public.hae_num(v_sleep.data -> 'rem')::numeric, 0) * 60),
      'awake_min', round(coalesce(public.hae_num(v_sleep.data -> 'awake')::numeric, 0) * 60),
      'arrived_at', to_char(v_sleep.received_at at time zone public.life_tz(), 'YYYY-MM-DD HH24:MI'),
      'start_ts', v_sleep.st,
      'received_at', v_sleep.received_at) end);
end;
$fn$;

create or replace function public.sleep_overview()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_start date := public.life_start();
  v_today date := public.life_today();
  v_tz text := public.life_tz();
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'today', v_today,
    'from', v_start,
    'goal', (select to_jsonb(g) - 'created_at' from public.sleep_goals g where g.since <= v_today order by g.since desc limit 1),
    'status', public.health_night_status(v_today) - 'hint',
    'nights', coalesce((select jsonb_agg(to_jsonb(n) - 'metric_id' - 'received_at' order by n.night, n.kind)
                        from public.sleep_nights n where n.night >= v_start), '[]'::jsonb),
    'dreams', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', d.id, 'day', d.day, 'title', d.title, 'summary', d.summary, 'body', d.body,
                          'tone', d.tone, 'lucid', d.lucid, 'recall', d.recall,
                          'themes', coalesce(d.themes, '{}'), 'people', coalesce(d.people, '{}'), 'source', d.source)
                          order by d.day desc, d.id desc)
                        from public.dreams d), '[]'::jsonb),
    'checkins', coalesce((select jsonb_agg(jsonb_build_object(
                            'day', ci.day, 'kind', ci.kind, 'mood', ci.mood, 'energy', ci.energy,
                            'sleep_quality', ci.sleep_quality) order by ci.day, ci.kind)
                          from public.checkins ci
                          where ci.day >= v_start and (ci.mood is not null or ci.energy is not null or ci.sleep_quality is not null)), '[]'::jsonb),
    -- контекст дня D для ночі D → D+1: кава, вечірня їжа, рух, світло
    'context', (
      with days as (
        select g::date as d from generate_series(v_start - 1, v_today, interval '1 day') g
      ),
      hm as (
        select d, metric, max(s) as s from (
          select (ts at time zone v_tz)::date as d, metric, source, sum(qty)::numeric as s
          from public.health_metrics
          where ts >= ((v_start - 1)::timestamp at time zone v_tz)
            and metric in ('step_count', 'apple_exercise_time', 'time_in_daylight')
          group by 1, 2, 3) x
        group by 1, 2
      ),
      ml as (
        select m.day as d,
               sum(m.caffeine_mg) as caffeine_mg,
               max(extract(hour from m.eaten_at at time zone v_tz) * 60 + extract(minute from m.eaten_at at time zone v_tz))
                 filter (where m.caffeine_mg > 0) as last_caffeine_min,
               max(extract(hour from m.eaten_at at time zone v_tz) * 60 + extract(minute from m.eaten_at at time zone v_tz))
                 filter (where coalesce(m.kcal, 0) > 50) as last_meal_min,
               sum(m.kcal) filter (where extract(hour from m.eaten_at at time zone v_tz) >= 19) as evening_kcal,
               count(*) filter (where m.meal <> 'drink') as meals
        from public.meals m
        where m.day >= v_start - 1
        group by m.day
      )
      select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'day', days.d,
               'steps', round((select s from hm where hm.d = days.d and metric = 'step_count')),
               'exercise_min', round((select s from hm where hm.d = days.d and metric = 'apple_exercise_time')),
               'daylight_min', round((select s from hm where hm.d = days.d and metric = 'time_in_daylight')),
               -- фронт рахує фактор «тренування» з workouts: 1, коли вправ 30+ хв
               'workouts', case when (select s from hm where hm.d = days.d and metric = 'apple_exercise_time') >= 30 then 1 end,
               'caffeine_mg', ml.caffeine_mg,
               'last_caffeine_min', ml.last_caffeine_min,
               'last_meal_min', ml.last_meal_min,
               'evening_kcal', ml.evening_kcal,
               'meals', ml.meals
             )) order by days.d), '[]'::jsonb)
      from days
      left join ml on ml.d = days.d
    )
  );
end;
$fn$;

revoke all on function public.health_night_status(date), public.sleep_overview() from public, anon, authenticated;
grant execute on function public.sleep_overview() to authenticated;
