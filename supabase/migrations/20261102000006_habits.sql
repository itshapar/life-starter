-- LIFE starter: розділ «Звички».
-- Звички рахуються самі з даних, які вже є (сон і кроки з годинника, їжа, чек-іни), а вручну лише те,
-- чого інакше не дізнатись (відмітка в боті).
--
-- habit_defs: набір звичок, хороші й погані. rule.type каже, як рахувати, решта rule це пороги (міняються без коду):
--   wake_before / wake_after  {at}              прокинувся до / після (сон з годинника, запасне checkins.wake_time)
--   bed_before / bed_after    {at}              заснув до / після; день = вечір логічного дня 05:00..05:00
--   steps / exercise          {min, min_hours}  кроки, хвилини вправ; min_hours = скільки годин дня мають бути з даними,
--                                               щоб «не дійшов» було правдою, а не дірою в даних
--   protein                   {pct, min_meals}             білок не менше pct від норми (nutrition_targets)
--   kcal_ok                   {min_pct, max_pct, min_meals} калорії в межах норми
--   overeat                   {over_pct, min_meals}         калорій понад норму на over_pct
--   checkin                   {field, metric?, metric_min?} checkins.habits.<field> (кнопки вечірнього чек-іну)
--   mealprep                  {deadline_days}               заготовка їжі на тиждень (сб-пт): checkins.habits.mealprep
--   manual                    {}                            лише ручна відмітка в боті
-- habit_marks: ручні відмітки й виправлення на день, сильніші за авто (пише бот).
--
-- habits_compute(від, до): клітинки день × звичка (v true/false/null, p = ще рахується сьогодні, t = що саме, src).
-- habits_overview(p_from): для дашборда (лише власник): дні, клітинки, серії, відсотки за 7/30 днів, бал дня.
-- habits_day(день): для бота: хороші й погані на день, бал.

create table public.habit_defs (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  title text not null,
  kind text not null check (kind in ('good', 'bad')),
  source text not null default 'auto' check (source in ('auto', 'manual')),
  rule jsonb not null default '{}'::jsonb,
  sort int not null default 100,
  active boolean not null default true,
  note text,
  updated_at timestamptz not null default now()
);
comment on table public.habit_defs is 'Звички: хороші й погані. rule.type = як рахувати з даних, решта rule = пороги. source manual = з чек-іну чи відмітки.';

create table public.habit_marks (
  day date not null,
  key text not null references public.habit_defs(key) on update cascade on delete cascade,
  value boolean not null,
  note text,
  source text not null default 'telegram',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (day, key)
);
comment on table public.habit_marks is 'Ручна відмітка звички на день (value: звичка була / не була). Сильніша за авто.';

alter table public.habit_defs enable row level security;
alter table public.habit_marks enable row level security;

insert into public.habit_defs (key, title, kind, source, rule, sort, active, note) values
  -- Без "at" час береться з цілі сну (sleep_goals) того дня плюс after_goal хвилин:
  -- змінив ціль сну, і звичка рахується за новою. Своє фіксоване "at" сильніше за ціль.
  ('wake_early', 'Встав рано', 'good', 'auto', '{"type":"wake_before","after_goal":30}', 10, true,
   'Прокинувся не пізніше ніж за 30 хв після підйому з цілі сну: кінець сну з годинника, без годинника час з ранкового чек-іну.'),
  ('bed_ontime', 'Ліг вчасно', 'good', 'auto', '{"type":"bed_before","after_goal":30}', 20, true,
   'Заснув не пізніше ніж за 30 хв після відбою з цілі сну. Рахується вечір цього дня, тобто ніч на наступний.'),
  ('steps', '8 000 кроків', 'good', 'auto', '{"type":"steps","min":8000,"min_hours":10}', 30, true, null),
  ('exercise', 'Вправи 30 хв', 'good', 'auto', '{"type":"exercise","min":30,"min_hours":10}', 40, true,
   'Хвилини вправ з годинника.'),
  ('protein', 'Білок у нормі', 'good', 'auto', '{"type":"protein","pct":0.9,"min_meals":3}', 50, true,
   'Не менше 90% денної норми білка; день без 3 записів їжі не рахується.'),
  ('kcal_ok', 'Калорії в нормі', 'good', 'auto', '{"type":"kcal_ok","min_pct":0.75,"max_pct":1.05,"min_meals":3}', 60, true,
   'Від 75% до 105% норми ккал; день без щонайменше 3 записів їжі не рахується.'),
  ('zaryadka', 'Зарядка', 'good', 'manual', '{"type":"checkin","field":"exercise"}', 70, true,
   'З кнопок вечірнього чек-іну чи з відмітки в боті.'),
  ('meditation', 'Медитація', 'good', 'manual', '{"type":"checkin","field":"meditation","metric":"mindful_minutes","metric_min":5}', 80, true,
   'З кнопок чек-іну, з відмітки в боті чи з хвилин усвідомленості годинника.'),
  ('mealprep', 'Заготовка їжі на тиждень', 'good', 'auto', '{"type":"mealprep","deadline_days":1}', 90, true,
   'Тиждень із суботи по п''ятницю: відмітка в чек-іні чи в боті. До неділі включно ще можна.'),
  ('reading', 'Читання 20 хв', 'good', 'manual', '{"type":"manual"}', 100, true,
   'Лише ручна відмітка: скажи боту «читав 20 хв».'),
  ('wake_late', 'Встав пізно', 'bad', 'auto', '{"type":"wake_after","at":"09:30"}', 110, true, 'Прокинувся після 09:30.'),
  ('bed_late', 'Ліг після 00:30', 'bad', 'auto', '{"type":"bed_after","at":"00:30"}', 120, true, null),
  ('overeat', 'Переїв', 'bad', 'auto', '{"type":"overeat","over_pct":0.15,"min_meals":1}', 130, true,
   'Калорій понад норму на 15%.')
on conflict (key) do nothing;

-- ---------- помічники ----------
create or replace function public.habit_hm(p text) returns int
language sql immutable set search_path = '' as $$
  select case when p ~ '^\d{1,2}:\d{2}' then split_part(p, ':', 1)::int * 60 + split_part(p, ':', 2)::int end
$$;
-- хвилини від початку логічного дня 05:00 (00:30 = 1170, 23:30 = 1110)
create or replace function public.habit_lm(p text) returns int
language sql immutable set search_path = '' as $$
  select (public.habit_hm(p) - 300 + 1440) % 1440
$$;
-- Поріг звички сну на день: власне "at" з правила, інакше ціль сну (sleep_goals) + after_goal хвилин
create or replace function public.habit_at(p_rule jsonb, p_day date) returns text
language sql stable set search_path = '' as $$
  select coalesce(p_rule ->> 'at',
    (select to_char(case when p_rule ->> 'type' like 'wake%' then g.wake_time else g.bedtime end
                    + make_interval(mins => coalesce((p_rule ->> 'after_goal')::int, 0)), 'HH24:MI')
     from public.sleep_goals g where g.since <= p_day order by g.since desc limit 1))
$$;
create or replace function public.habit_dur(p_sec numeric) returns text
language sql immutable set search_path = '' as $$
  select case when p_sec is null then null
              when round(p_sec / 60) >= 60 then (floor(round(p_sec / 60) / 60))::int || ' год'
                   || case when round(p_sec / 60)::int % 60 > 0 then ' ' || (round(p_sec / 60)::int % 60) || ' хв' else '' end
              else round(p_sec / 60)::int || ' хв' end
$$;
create or replace function public.habit_num(p numeric) returns text
language sql immutable set search_path = '' as $$
  select replace(to_char(round(p), 'FM999,999,999'), ',', ' ')
$$;

-- ---------- клітинки ----------
create or replace function public.habits_compute(p_from date, p_to date)
returns table (h_day date, h_key text, h_v boolean, h_p boolean, h_t text, h_src text)
language plpgsql stable security definer set search_path = '' as $$
declare
  h record;
  r jsonb;
  v_type text;
  v_tz text := public.life_tz();
  v_today date := public.life_today();
  v_from_ts timestamptz := (p_from - 1)::timestamp at time zone public.life_tz();
  v_to_ts timestamptz := (p_to + 2)::timestamp at time zone public.life_tz();
begin
  if p_to - p_from > 400 then
    raise exception 'range too long';
  end if;
  for h in select d.* from public.habit_defs d where d.active order by d.sort, d.key loop
    r := h.rule;
    v_type := r ->> 'type';

    if v_type in ('wake_before', 'wake_after') then
      return query
      with sl as (
        select distinct on (x.wd) x.*
        from (select (public.hae_ts(m.data ->> 'sleepEnd') at time zone v_tz)::date wd,
                     to_char(public.hae_ts(m.data ->> 'sleepEnd') at time zone v_tz, 'HH24:MI') hm, m.qty
              from public.health_metrics m
              where m.metric = 'sleep_analysis' and m.qty >= 3 and m.ts >= v_from_ts and m.ts < v_to_ts
                and m.data ? 'sleepEnd') x
        where x.wd is not null
        order by x.wd, x.qty desc),
      w as (
        select g::date d, coalesce(s.hm, to_char(c.wake_time, 'HH24:MI')) hm,
               case when s.hm is not null then 'auto' when c.wake_time is not null then 'checkin' end src
        from generate_series(p_from, p_to, interval '1 day') g
        left join sl s on s.wd = g::date
        left join public.checkins c on c.day = g::date and c.kind = 'morning')
      select w.d, h.key,
             case when w.hm is null then null
                  when v_type = 'wake_before' then public.habit_hm(w.hm) < public.habit_hm(public.habit_at(r, w.d))
                  else public.habit_hm(w.hm) > public.habit_hm(public.habit_at(r, w.d)) end,
             w.hm is null and w.d >= v_today,
             case when w.hm is not null then 'прокинувся о ' || w.hm end,
             w.src
      from w;

    elsif v_type in ('bed_before', 'bed_after') then
      return query
      with sl as (
        select distinct on (x.bd) x.*
        from (select ((public.hae_ts(m.data ->> 'sleepStart') at time zone v_tz) - interval '5 hours')::date bd,
                     to_char(public.hae_ts(m.data ->> 'sleepStart') at time zone v_tz, 'HH24:MI') hm, m.qty
              from public.health_metrics m
              where m.metric = 'sleep_analysis' and m.qty >= 3 and m.ts >= v_from_ts and m.ts < v_to_ts
                and m.data ? 'sleepStart') x
        where x.bd is not null
        order by x.bd, x.qty desc),
      b as (
        select g::date d, coalesce(s.hm, to_char(c.bedtime, 'HH24:MI')) hm,
               case when s.hm is not null then 'auto' when c.bedtime is not null then 'checkin' end src
        from generate_series(p_from, p_to, interval '1 day') g
        left join sl s on s.bd = g::date
        left join public.checkins c on c.day = g::date + 1 and c.kind = 'morning')
      select b.d, h.key,
             case when b.hm is null then null
                  when v_type = 'bed_before' then public.habit_lm(b.hm) < public.habit_lm(public.habit_at(r, b.d))
                  else public.habit_lm(b.hm) > public.habit_lm(public.habit_at(r, b.d)) end,
             b.hm is null and b.d >= v_today - 1,
             case when b.hm is not null then 'заснув о ' || b.hm end,
             b.src
      from b;

    elsif v_type in ('steps', 'exercise') then
      return query
      with ps as (   -- кілька пристроїв: береться той, що дав більше (як у metric_day_sum)
        select (x.ts at time zone v_tz)::date d, x.source, sum(x.qty) val
        from public.health_metrics x
        where x.ts >= p_from::timestamp at time zone v_tz and x.ts < (p_to + 1)::timestamp at time zone v_tz
          and x.metric = case when v_type = 'steps' then 'step_count' else 'apple_exercise_time' end
        group by 1, 2),
      hr as (
        select (x.ts at time zone v_tz)::date d, count(distinct date_trunc('hour', x.ts)) hrs
        from public.health_metrics x
        where x.ts >= p_from::timestamp at time zone v_tz and x.ts < (p_to + 1)::timestamp at time zone v_tz
          and x.metric in ('step_count', 'apple_exercise_time', 'heart_rate', 'active_energy')
        group by 1),
      m as (
        select hr.d, (select max(ps.val) from ps where ps.d = hr.d) val, hr.hrs from hr)
      select g::date, h.key,
             case when coalesce(m.val, 0) >= (r ->> 'min')::numeric then true
                  when g::date < v_today and coalesce(m.hrs, 0) >= coalesce((r ->> 'min_hours')::int, 10) then false end,
             g::date >= v_today and coalesce(m.val, 0) < (r ->> 'min')::numeric,
             case when m.d is null then null
                  when g::date < v_today and coalesce(m.hrs, 0) < coalesce((r ->> 'min_hours')::int, 10)
                       and coalesce(m.val, 0) < (r ->> 'min')::numeric
                    then 'мало даних з годинника: ' || m.hrs || ' год, '
                         || case when v_type = 'steps' then public.habit_num(coalesce(m.val, 0)::numeric) || ' кроків'
                                 else round(coalesce(m.val, 0)) || ' хв вправ' end
                  when v_type = 'steps' then public.habit_num(coalesce(m.val, 0)::numeric) || ' кроків'
                  else round(coalesce(m.val, 0)) || ' хв вправ' end,
             'auto'
      from generate_series(p_from, p_to, interval '1 day') g
      left join m on m.d = g::date;

    elsif v_type in ('protein', 'kcal_ok', 'overeat') then
      return query
      with n as (
        select x.day d, x.meals, x.kcal, x.protein,
               coalesce(x.target_kcal, 2000) tk, coalesce(x.target_protein, 120) tp
        from public.nutrition_day x where x.day between p_from and p_to),
      c as (
        select g::date d, n.meals, n.kcal, n.protein, n.tk, n.tp,
               g::date < v_today and coalesce(n.meals, 0) >= coalesce((r ->> 'min_meals')::int, 1) done_day
        from generate_series(p_from, p_to, interval '1 day') g left join n on n.d = g::date)
      select c.d, h.key,
             case v_type
               when 'protein' then case when c.protein >= c.tp * coalesce((r ->> 'pct')::numeric, 0.9) then true
                                        when c.done_day then false end
               when 'kcal_ok' then case when c.kcal > c.tk * coalesce((r ->> 'max_pct')::numeric, 1.05) and coalesce(c.meals, 0) >= 1 then false
                                        when c.done_day then c.kcal >= c.tk * coalesce((r ->> 'min_pct')::numeric, 0.75) end
               else case when c.kcal > c.tk * (1 + coalesce((r ->> 'over_pct')::numeric, 0.15)) then true
                         when c.done_day then false end
             end,
             c.d >= v_today and not (
               case v_type
                 when 'protein' then coalesce(c.protein >= c.tp * coalesce((r ->> 'pct')::numeric, 0.9), false)
                 when 'kcal_ok' then coalesce(c.kcal > c.tk * coalesce((r ->> 'max_pct')::numeric, 1.05), false)
                 else coalesce(c.kcal > c.tk * (1 + coalesce((r ->> 'over_pct')::numeric, 0.15)), false) end),
             case when c.meals is null then null
                  when v_type = 'protein' then 'білок ' || round(c.protein) || ' з ' || round(c.tp) || ' г'
                  else public.habit_num(c.kcal) || ' з ' || public.habit_num(c.tk) || ' ккал' end
             || case when c.meals is not null and c.d < v_today and c.meals < coalesce((r ->> 'min_meals')::int, 1)
                     then ', записано лише ' || c.meals || ' прийом(и)' else '' end,
             'auto'
      from c;

    elsif v_type = 'checkin' then
      return query
      with c as (
        select x.day d, bool_or((x.habits ->> (r ->> 'field'))::boolean) val
        from public.checkins x
        where x.day between p_from and p_to and x.habits ? (r ->> 'field')
          and jsonb_typeof(x.habits -> (r ->> 'field')) = 'boolean'
        group by x.day),
      mm as (
        select d, max(val) val from (
          select (x.ts at time zone v_tz)::date d, x.source, sum(x.qty) val
          from public.health_metrics x
          where r ? 'metric' and x.metric = r ->> 'metric'
            and x.ts >= p_from::timestamp at time zone v_tz and x.ts < (p_to + 1)::timestamp at time zone v_tz
          group by 1, 2) y
        group by 1)
      select g::date, h.key,
             case when coalesce(mm.val, 0) >= coalesce((r ->> 'metric_min')::numeric, 1e9) then true else c.val end,
             c.val is null and coalesce(mm.val, 0) < coalesce((r ->> 'metric_min')::numeric, 1e9) and g::date >= v_today,
             case when coalesce(mm.val, 0) >= coalesce((r ->> 'metric_min')::numeric, 1e9) then round(mm.val) || ' хв з годинника'
                  when c.val is not null then 'з чек-іну' end,
             case when coalesce(mm.val, 0) >= coalesce((r ->> 'metric_min')::numeric, 1e9) then 'auto'
                  when c.val is not null then 'checkin' end
      from generate_series(p_from, p_to, interval '1 day') g
      left join c on c.d = g::date
      left join mm on mm.d = g::date;

    elsif v_type = 'mealprep' then
      return query
      with preps as (
        select x.day d from public.checkins x where (x.habits ->> 'mealprep') = 'true'
        union
        select hm.day from public.habit_marks hm where hm.key = h.key and hm.value),
      g as (
        select g::date d, g::date - ((extract(dow from g)::int + 1) % 7) ws
        from generate_series(p_from, p_to, interval '1 day') g)
      select g.d, h.key,
             case when pr.d is not null then true
                  when g.ws + coalesce((r ->> 'deadline_days')::int, 1) < v_today then false end,
             pr.d is null and g.ws + coalesce((r ->> 'deadline_days')::int, 1) >= v_today,
             case when pr.d is not null then 'заготовка ' || to_char(pr.d, 'DD.MM')
                  when g.ws + coalesce((r ->> 'deadline_days')::int, 1) < v_today then 'цього тижня не було'
                  else 'ще є час до неділі' end,
             'auto'
      from g
      left join lateral (select min(p.d) d from preps p where p.d between g.ws and g.d) pr on true;

    else  -- manual: лише ручні відмітки (habits_cells), авто нічого не знає
      return query
      select g::date, h.key, null::boolean, g::date >= v_today, null::text, null::text
      from generate_series(p_from, p_to, interval '1 day') g;
    end if;
  end loop;
end;
$$;

-- ---------- з ручними відмітками ----------
create or replace function public.habits_cells(p_from date, p_to date)
returns table (h_day date, h_key text, h_v boolean, h_p boolean, h_t text, h_src text)
language sql stable security definer set search_path = '' as $$
  select c.h_day, c.h_key,
         case when m.key is not null then m.value else c.h_v end,
         case when m.key is not null then false else c.h_p end,
         case when m.key is not null then coalesce(nullif(m.note, ''), 'відмічено вручну') else c.h_t end,
         case when m.key is not null then 'mark' else c.h_src end
  from public.habits_compute(p_from, p_to) c
  left join public.habit_marks m on m.day = c.h_day and m.key = c.h_key
$$;

-- ---------- для дашборда ----------
create or replace function public.habits_overview(p_from date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := public.life_today();
  v_start date := public.life_start();
  v_from date;
  v_all jsonb;
  v_days jsonb;
  v_habits jsonb := '[]'::jsonb;
  v_score jsonb;
  h record;
  c record;
  v_cells jsonb;
  v_ok boolean;
  v_run int; v_best int; v_cur int; v_cur_open boolean;
  v_k7 int; v_y7 int; v_k30 int; v_y30 int;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_start := greatest(v_start, v_today - 400);
  v_from := greatest(coalesce(p_from, v_start), v_today - 180);

  -- усі клітинки один раз (з дня старту, щоб серії й найкраща серія були повні)
  select coalesce(jsonb_agg(jsonb_build_object('d', x.h_day, 'k', x.h_key, 'v', x.h_v, 'p', x.h_p, 't', x.h_t, 's', x.h_src)
                            order by x.h_key, x.h_day), '[]'::jsonb)
    into v_all
  from public.habits_cells(least(v_from, v_start), v_today) x;

  select jsonb_agg(to_char(g, 'YYYY-MM-DD') order by g) into v_days
  from generate_series(v_from, v_today, interval '1 day') g;

  for h in select d.* from public.habit_defs d where d.active order by d.sort, d.key loop
    v_run := 0; v_best := 0; v_cur := 0; v_cur_open := true;
    v_k7 := 0; v_y7 := 0; v_k30 := 0; v_y30 := 0;
    -- серія від сьогодні назад: успіх = хороша була / погана не спрацювала;
    -- «немає даних» і «ще рахується» серію не рвуть і не подовжують
    for c in select (e ->> 'd')::date d, (e ->> 'v')::boolean v
             from jsonb_array_elements(v_all) e where e ->> 'k' = h.key order by 1 desc loop
      if c.v is not null then
        v_ok := case when h.kind = 'good' then c.v else not c.v end;
        if v_ok then
          if v_cur_open then v_cur := v_cur + 1; end if;
        else
          v_cur_open := false;
        end if;
        if c.d > v_today - 7 then v_k7 := v_k7 + 1; if c.v then v_y7 := v_y7 + 1; end if; end if;
        if c.d > v_today - 30 then v_k30 := v_k30 + 1; if c.v then v_y30 := v_y30 + 1; end if; end if;
      end if;
    end loop;
    for c in select (e ->> 'v')::boolean v
             from jsonb_array_elements(v_all) e where e ->> 'k' = h.key and e ->> 'v' is not null order by (e ->> 'd')::date loop
      v_ok := case when h.kind = 'good' then c.v else not c.v end;
      v_run := case when v_ok then v_run + 1 else 0 end;
      v_best := greatest(v_best, v_run);
    end loop;

    select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
               'v', e -> 'v', 'p', case when (e ->> 'p')::boolean then true end, 't', e -> 't', 's', e -> 's'))
             order by (e ->> 'd')::date), '[]'::jsonb)
      into v_cells
    from jsonb_array_elements(v_all) e where e ->> 'k' = h.key and (e ->> 'd')::date >= v_from;

    v_habits := v_habits || jsonb_build_array(jsonb_build_object(
      'key', h.key, 'title', h.title, 'kind', h.kind, 'source', h.source, 'rule', h.rule, 'note', h.note,
      'cells', v_cells, 'streak', v_cur, 'best', v_best,
      'pct7', case when v_k7 > 0 then round(100.0 * v_y7 / v_k7) end, 'n7', v_k7,
      'pct30', case when v_k30 > 0 then round(100.0 * v_y30 / v_k30) end, 'n30', v_k30));
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object('d', s.d, 'good', s.good, 'bad', s.bad, 'score', s.good - s.bad,
                                               'known', s.known, 'pending', s.pending) order by s.d), '[]'::jsonb)
    into v_score
  from (select (e ->> 'd')::date d,
               count(*) filter (where hd.kind = 'good' and (e ->> 'v')::boolean) good,
               count(*) filter (where hd.kind = 'bad' and (e ->> 'v')::boolean) bad,
               count(*) filter (where e ->> 'v' is not null) known,
               count(*) filter (where (e ->> 'p')::boolean) pending
        from jsonb_array_elements(v_all) e
        join public.habit_defs hd on hd.key = e ->> 'k' and hd.active
        where (e ->> 'd')::date >= v_from group by 1) s;

  return jsonb_build_object('v', 1, 'today', v_today, 'from', v_from, 'start', v_start, 'generated_at', now(),
                            'days', v_days, 'habits', v_habits, 'score', v_score);
end;
$$;

-- ---------- для бота ----------
create or replace function public.habits_day(p_day date default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
  with dd as (select coalesce(p_day, public.life_today()) day0),
  c as (select x.*, h.title, h.kind, h.sort
        from dd cross join lateral public.habits_cells(dd.day0, dd.day0) x
        join public.habit_defs h on h.key = x.h_key and h.active)
  select jsonb_build_object(
    'day', (select day0 from dd),
    'score', (select count(*) filter (where kind = 'good' and h_v) - count(*) filter (where kind = 'bad' and h_v) from c),
    'good', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', h_key, 'title', title, 'v', h_v,
               'pending', nullif(h_p, false), 'detail', h_t, 'src', h_src)) order by sort) from c where kind = 'good'), '[]'::jsonb),
    'bad', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', h_key, 'title', title, 'v', h_v,
               'pending', nullif(h_p, false), 'detail', h_t, 'src', h_src)) order by sort) from c where kind = 'bad'), '[]'::jsonb),
    'legend', 'v: true = звичка була (для поганих = спрацювала), false = не було, відсутнє = немає даних; pending = ще рахується сьогодні')
$$;

-- Бот: «зробив зарядку», «вчора не переїдав, то був святковий обід». Відмітка сильніша за авто.
create or replace function public.agent_mark_habit(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := public.life_today();
  v_day date;
  v_key text := p ->> 'key';
  v_val boolean;
  v_clear boolean;
  v_note text := nullif(trim(p ->> 'note'), '');
begin
  begin
    v_day := coalesce((p ->> 'day')::date, v_today);
    v_val := (p ->> 'value')::boolean;
    v_clear := coalesce((p ->> 'clear')::boolean, false);
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day or value');
  end;
  if not exists (select 1 from public.habit_defs where key = v_key and active) then
    return jsonb_build_object('ok', false, 'error', 'unknown habit key',
      'habits', (select jsonb_agg(jsonb_build_object('key', key, 'title', title, 'kind', kind) order by sort)
                 from public.habit_defs where active));
  end if;
  if v_day > v_today or v_day < v_today - 7 then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  if length(v_note) > 200 then
    return jsonb_build_object('ok', false, 'error', 'note: up to 200 chars');
  end if;
  if v_clear then
    delete from public.habit_marks where day = v_day and key = v_key;
    return jsonb_build_object('ok', true, 'cleared', true, 'day', v_day, 'key', v_key);
  end if;
  if v_val is null then
    return jsonb_build_object('ok', false, 'error', 'value (true/false) or clear=true is required');
  end if;
  delete from public.habit_marks where day = v_day and key = v_key and is_demo;
  insert into public.habit_marks (day, key, value, note, source) values (v_day, v_key, v_val, v_note, 'telegram')
  on conflict (day, key) do update set value = excluded.value, note = excluded.note, source = excluded.source, updated_at = now();
  return jsonb_build_object('ok', true, 'day', v_day, 'key', v_key, 'value', v_val);
end;
$$;

-- Бот: нова ручна звичка чи перейменувати / вимкнути наявну. Правила авто-звичок (rule) бот не міняє.
create or replace function public.agent_save_habit(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_key text := lower(trim(p ->> 'key'));
  v_title text := nullif(trim(p ->> 'title'), '');
  v_kind text := p ->> 'kind';
  v_active boolean;
  v_old public.habit_defs;
begin
  begin
    v_active := (p ->> 'active')::boolean;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'active must be true or false');
  end;
  if v_key is null or v_key !~ '^[a-z0-9_]{2,40}$' then
    return jsonb_build_object('ok', false, 'error', 'key: a-z0-9_ 2-40 chars');
  end if;
  if v_title is not null and length(v_title) not between 2 and 60 then
    return jsonb_build_object('ok', false, 'error', 'title: 2-60 chars');
  end if;
  if v_kind is not null and v_kind not in ('good', 'bad') then
    return jsonb_build_object('ok', false, 'error', 'kind: good or bad');
  end if;
  select * into v_old from public.habit_defs where key = v_key;
  if v_old.key is null then
    if v_title is null or v_kind is null then
      return jsonb_build_object('ok', false, 'error', 'new habit needs title and kind');
    end if;
    if (select count(*) from public.habit_defs) >= 40 then
      return jsonb_build_object('ok', false, 'error', 'too many habits (40): switch off an old one');
    end if;
    insert into public.habit_defs (key, title, kind, source, rule, sort, active, note)
    values (v_key, v_title, v_kind, 'manual', '{"type":"manual"}',
            coalesce((select max(sort) from public.habit_defs), 0) + 10, coalesce(v_active, true), 'Додано ботом');
    return jsonb_build_object('ok', true, 'created', v_key);
  end if;
  if v_kind is not null and v_kind <> v_old.kind and v_old.rule ->> 'type' <> 'manual' then
    return jsonb_build_object('ok', false, 'error', 'kind can change only for manual habits');
  end if;
  update public.habit_defs set
    title = coalesce(v_title, title),
    kind = coalesce(v_kind, kind),
    active = coalesce(v_active, active),
    updated_at = now()
  where key = v_key;
  return jsonb_build_object('ok', true, 'updated', v_key);
end;
$$;

revoke all on function public.habit_hm(text), public.habit_lm(text), public.habit_at(jsonb, date), public.habit_dur(numeric), public.habit_num(numeric),
  public.habits_compute(date, date), public.habits_cells(date, date), public.habits_overview(date), public.habits_day(date),
  public.agent_mark_habit(jsonb), public.agent_save_habit(jsonb)
  from public, anon, authenticated;
grant execute on function public.habits_overview(date) to authenticated;
