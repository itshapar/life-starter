-- LIFE starter: розділ «Вага».
-- Ваги → застосунок ваг → «Здоров'я» → Health Auto Export (weight_body_mass, body_fat_percentage,
-- lean_body_mass, body_mass_index), або вагу пише бот (agent_log_weight, джерело telegram).
-- body_goals: темп з датою (нова ціль = новий рядок). body_weighings (view): одне зважування = один рядок.
-- body_overview(): усе для вкладки одним пакетом, лише власнику.

create table public.body_goals (
  since date primary key,
  rate_min numeric not null check (rate_min between 0 and 2),
  rate_max numeric not null check (rate_max between 0 and 2),
  target_weight numeric check (target_weight between 30 and 250),
  note text,
  created_at timestamptz not null default now()
);
comment on table public.body_goals is 'Темп зміни ваги з датою: rate_min..rate_max кг на тиждень, target_weight необов''язкова ціль. Нова ціль = новий рядок.';
alter table public.body_goals enable row level security;
insert into public.body_goals (since, rate_min, rate_max, target_weight, note)
values ('2000-01-01', 0.3, 0.6, null,
        'Без голоду і без втрати м''язів. Норму коригувати раз на 2-3 тижні за середньою вагою тижня, а не за окремим зважуванням.')
on conflict (since) do nothing;

create or replace view public.body_weighings with (security_invoker = true) as
with p as (
  select h.ts, h.metric, h.source,
         case when h.metric in ('weight_body_mass', 'lean_body_mass') and lower(coalesce(h.units, '')) in ('lb', 'lbs')
                then h.qty * 0.45359237
              when h.metric = 'body_fat_percentage' and h.qty <= 1 then h.qty * 100
              else h.qty end as v
  from public.health_metrics h
  where h.metric in ('weight_body_mass', 'body_fat_percentage', 'lean_body_mass', 'body_mass_index')
    and h.qty is not null
)
select p.ts,
       (p.ts at time zone public.life_tz())::date as day,
       round(max(p.v) filter (where p.metric = 'weight_body_mass')::numeric, 2) as weight,
       round(max(p.v) filter (where p.metric = 'body_fat_percentage')::numeric, 1) as fat_pct,
       round(max(p.v) filter (where p.metric = 'lean_body_mass')::numeric, 2) as lean,
       round(max(p.v) filter (where p.metric = 'body_mass_index')::numeric, 1) as bmi,
       min(p.source) as source
from p
group by p.ts
having max(p.v) filter (where p.metric = 'weight_body_mass') is not null;
revoke all on public.body_weighings from anon, authenticated;

create or replace function public.body_overview()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_tz text := public.life_tz();
  v_goal jsonb := (select to_jsonb(g) - 'created_at' from public.body_goals g where g.since <= v_today order by g.since desc limit 1);
  v_from date;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- від першого зважування чи дати цілі (не раніше першого дня даних), максимум 400 днів
  v_from := greatest(least(coalesce((select min(day) from public.body_weighings), v_today),
                           greatest(coalesce((v_goal ->> 'since')::date, v_today), public.life_start())),
                     v_today - 400) - 7;

  return jsonb_build_object(
    'today', v_today,
    'goal', v_goal,
    'target', (select jsonb_build_object('since', t.since, 'kcal', t.kcal, 'protein', t.protein)
               from public.nutrition_targets t where t.since <= v_today order by t.since desc limit 1),
    'weighings', coalesce((select jsonb_agg(jsonb_build_object('ts', w.ts, 'day', w.day, 'weight', w.weight, 'fat_pct', w.fat_pct,
                                                               'lean', w.lean, 'bmi', w.bmi) order by w.ts)
                           from public.body_weighings w where w.day >= v_from), '[]'::jsonb),
    -- показники, яких немає в «Здоров'ї» (вісцеральний жир, м'язи, вода...), якщо людина їх колись пише
    'extras', '[]'::jsonb,
    'days', coalesce((
      with days as (select d::date as d from generate_series(v_from, v_today, interval '1 day') d),
      m as (
        select m.day as d, sum(m.kcal) as kcal, sum(m.protein) as protein, count(*) filter (where coalesce(m.kcal, 0) > 0) as n
        from public.meals m where m.day between v_from and v_today group by m.day
      ),
      st as (
        select d, max(s) as steps from (
          select (h.ts at time zone v_tz)::date as d, h.source, sum(h.qty) as s
          from public.health_metrics h
          where h.metric = 'step_count' and h.ts >= (v_from::timestamp at time zone v_tz)
          group by 1, 2) x
        group by 1
      )
      select jsonb_agg(jsonb_build_object('day', days.d, 'kcal', round(m.kcal), 'protein', round(m.protein),
                                          'meals', coalesce(m.n, 0), 'steps', round(st.steps)) order by days.d)
      from days
      left join m on m.d = days.d
      left join st on st.d = days.d
    ), '[]'::jsonb)
  );
end;
$fn$;

-- Бот: зважування словами («82,4 кг, жир 21 %»)
create or replace function public.agent_log_weight(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_day date;
  v_kg numeric;
  v_fat numeric;
  v_ts timestamptz;
begin
  begin
    v_day := coalesce((p ->> 'day')::date, v_today);
    v_kg := round((p ->> 'kg')::numeric, 2);
    v_fat := round((p ->> 'fat_pct')::numeric, 1);
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day or number');
  end;
  if v_kg is null or v_kg not between 30 and 250 then
    return jsonb_build_object('ok', false, 'error', 'kg: 30-250');
  end if;
  if v_fat is not null and v_fat not between 3 and 60 then
    return jsonb_build_object('ok', false, 'error', 'fat_pct: 3-60');
  end if;
  if v_day > v_today or v_day < v_today - 7 then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  v_ts := case when v_day = v_today then date_trunc('minute', now())
               else (v_day + time '08:00') at time zone public.life_tz() end;
  insert into public.health_metrics (metric, ts, qty, units, source, data)
  values ('weight_body_mass', v_ts, v_kg, 'kg', 'telegram', jsonb_build_object('via', 'telegram'))
  on conflict (metric, ts, source) do update set qty = excluded.qty, received_at = now();
  if v_fat is not null then
    insert into public.health_metrics (metric, ts, qty, units, source, data)
    values ('body_fat_percentage', v_ts, v_fat, '%', 'telegram', jsonb_build_object('via', 'telegram'))
    on conflict (metric, ts, source) do update set qty = excluded.qty, received_at = now();
  end if;
  return jsonb_build_object('ok', true, 'day', v_day, 'kg', v_kg,
    'recent', (select coalesce(jsonb_agg(jsonb_build_object('day', w.day, 'kg', w.weight) order by w.ts desc), '[]'::jsonb)
               from (select * from public.body_weighings order by ts desc limit 6) w));
end;
$fn$;

revoke all on function public.body_overview(), public.agent_log_weight(jsonb) from public, anon, authenticated;
grant execute on function public.body_overview() to authenticated;
