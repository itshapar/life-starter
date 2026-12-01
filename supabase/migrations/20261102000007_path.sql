-- LIFE starter: «Шлях» (гейміфікація звичок).
-- Рівень 1, база дня: три якорі (Відбій, Ранок, Паливо) зі сходинками порогів, серія, заморозки, досвід,
--   режими дня (поганий день, хвороба, без світла), наступний крок. Нічого не зберігається, крім налаштувань
--   і режимів дня: усе рахується з даних (сон, кроки, вправи, їжа, чек-іни, звички).
-- Рівень 2, великі цілі: тижневі квоти й віхи (кроки, спорт, вага, заготовка їжі), досягнення, майбутні події.
-- Налаштування під себе, без коду:
--   app_config path_start (YYYY-MM-DD, інакше перший день даних) і path_finish (інакше старт + 125 днів);
--   path_anchors.levels: сходинки якорів; path_goals: квоти, віхи, темп; path_calendar: події на шляху.
-- Дашборд кличе path_full() (і path_state() як запасне), режим дня path_mode(). Бот: agent_path, agent_set_day_mode.

-- 1. Якорі й сходинки
create table public.path_anchors (
  key text primary key check (key in ('bed', 'wake', 'fuel')),
  title text not null,
  sort int not null,
  levels jsonb not null,             -- масив сходинок, від легкої до цільової
  up_need int not null default 5,    -- вгору: виконано up_need з 7 днів на цій сходинці
  down_weeks int not null default 2, -- вниз: down_weeks тижнів поспіль менше down_min
  down_min int not null default 3,
  note text
);
alter table public.path_anchors enable row level security;
comment on table public.path_anchors is 'Шлях: якорі дня і сходинки порогів (levels). Змінити поріг = правка levels, код не чіпати.';

insert into public.path_anchors (key, title, sort, levels, note) values
  -- after_goal: хвилин після відбою чи підйому з цілі сну (sleep_goals), {at} у підписі = обчислений час.
  -- Змінив ціль сну, і сходинки зсуваються самі. Фіксоване "at" у сходинці сильніше за ціль.
  ('bed', 'Відбій', 1,
   '[{"after_goal":90,"label":"Ліг до {at}"},{"after_goal":60,"label":"Ліг до {at}"},{"after_goal":30,"label":"Ліг до {at}"},{"after_goal":0,"label":"Ліг до {at}"}]',
   'Сон з годинника; без ночі час «ліг» з ранкового чек-іну'),
  ('wake', 'Ранок', 2,
   '[{"after_goal":90,"move":10,"label":"Встав до {at} і 10 хв руху"},{"after_goal":60,"move":10,"label":"Встав до {at} і 10 хв руху"},{"after_goal":30,"move":10,"label":"Встав до {at} і 10 хв руху"},{"after_goal":0,"move":10,"label":"Встав до {at} і 10 хв руху"}]',
   'Рух до 11:00 після підйому: хвилини вправ, кроки (150 = 1 хв), зарядка з чек-іну'),
  ('fuel', 'Паливо', 3,
   '[{"meals":3,"label":"Записав їжу (3+ прийоми)"},{"meals":3,"protein":90,"label":"Їжа записана, білок 90 г"},{"meals":3,"protein":105,"label":"Їжа записана, білок 105 г"},{"meals":3,"protein":120,"label":"Їжа записана, білок 120 г"}]',
   'Прийоми без напоїв, білок з nutrition_day')
on conflict (key) do nothing;

-- 2. Режими дня
create table public.path_days (
  day date primary key,
  mode text not null check (mode in ('bad', 'sick', 'nopower')),
  note text,
  source text not null default 'dashboard',
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.path_days enable row level security;
comment on table public.path_days is 'Шлях: режим дня. bad = поганий день (мінімум: будь-яка хороша звичка), sick = щит до 7 днів поспіль, nopower = без світла (Паливо лише «записав»). Немає рядка = звичайний.';

-- 3. Майбутні (і минулі) події шляху: відпустка, дедлайн, свято
create table public.path_calendar (
  id bigint generated always as identity primary key,
  day date not null,
  end_day date,
  at timestamptz,
  title text not null,
  kind text not null default 'event' check (kind in ('event', 'holiday', 'birthday', 'trip', 'deadline')),
  source text not null default 'manual' check (source in ('fixed', 'manual', 'telegram')),
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);
create index path_calendar_day on public.path_calendar (day);
alter table public.path_calendar enable row level security;

-- 4. Великі цілі: квота на тиждень (пн-нд), віхи, темп для прогнозу дат віх. Змінити планку = рядок тут, код не чіпати.
create table public.path_goals (
  key text primary key check (key in ('steps', 'sport', 'weight', 'mealprep')),
  sort int not null,
  title text not null,
  quota numeric not null,
  quota_t text not null,
  unit_t text not null,
  pace numeric not null,          -- одиниць віхи на тиждень за планкою (для прогнозу дати)
  params jsonb not null default '{}'::jsonb,
  milestones jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  note text
);
alter table public.path_goals enable row level security;
comment on table public.path_goals is 'Шлях: великі цілі. quota на тиждень, milestones [{n|delta, t}], pace = одиниць віхи на тиждень. Вага: params.start_kg (інакше перший тиждень), dir down|up, віхи delta кг від старту.';

insert into public.path_goals (key, sort, title, quota, quota_t, unit_t, pace, params, milestones, note) values
  ('steps', 1, 'Кроки', 5, '8 000 кроків у 5 з 7 днів', 'днів по 8 000', 5, '{"day_min": 8000}',
   '[{"n": 1, "t": "Перший день 8 000"}, {"n": 10, "t": "10 днів по 8 000"}, {"n": 30, "t": "30 днів по 8 000"}, {"n": 60, "t": "60 днів по 8 000"}]',
   'step_count за календарний день'),
  ('sport', 2, 'Спорт', 2, '2 дні по 30+ хв вправ', 'тренувань', 2, '{"min": 30}',
   '[{"n": 10, "t": "10 тренувань"}, {"n": 25, "t": "25 тренувань"}, {"n": 50, "t": "50 тренувань"}]',
   'день = тренування, якщо годинник дав 30+ хв вправ'),
  ('weight', 3, 'Вага', 1, '2 зважування, середнє нижче минулого тижня', 'кг', 0.5, '{"need": 2, "dir": "down"}',
   '[{"delta": 2, "t": "Мінус 2 кг"}, {"delta": 4, "t": "Мінус 4 кг"}, {"delta": 6, "t": "Мінус 6 кг"}]',
   'віха за середнім тижня, не за окремим зважуванням'),
  ('mealprep', 4, 'Заготовка їжі', 1, '1 заготовка на тиждень', 'тижнів із заготовкою', 1, '{}',
   '[{"n": 4, "t": "4 тижні із заготовкою"}, {"n": 8, "t": "8 тижнів із заготовкою"}, {"n": 16, "t": "16 тижнів із заготовкою"}]',
   'відмітка заготовки в чек-іні чи в боті')
on conflict (key) do nothing;

create or replace function public.path_start()
returns date
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select value::date from public.app_config where key = 'path_start' and value ~ '^\d{4}-\d{2}-\d{2}$'),
    public.life_start());
$$;

create or replace function public.path_finish()
returns date
language sql stable security definer set search_path = '' as $$
  select greatest(coalesce(
    (select value::date from public.app_config where key = 'path_finish' and value ~ '^\d{4}-\d{2}-\d{2}$'),
    public.path_start() + 125), public.life_today() + 7);
$$;

-- 5. Факти по днях (один рядок на день)
create or replace function public.path_facts(p_from date, p_to date)
returns table(d date, bed_hm text, bed_src text, sleep_h numeric, wake_hm text, wake_src text,
              move_min int, move_t text, meals int, protein numeric, hr_rest numeric)
language sql stable security definer set search_path = '' as $$
  with tz as (select public.life_tz() z),
  g as (
    select g::date d from generate_series(p_from, p_to, interval '1 day') g),
  sl as (   -- найдовша ніч на логічний вечір (05:00..05:00)
    select distinct on (x.bd) x.bd, x.st, x.en, x.qty
    from (select ((public.hae_ts(m.data ->> 'sleepStart') at time zone (select z from tz)) - interval '5 hours')::date bd,
                 public.hae_ts(m.data ->> 'sleepStart') st, public.hae_ts(m.data ->> 'sleepEnd') en, m.qty::numeric qty
          from public.health_metrics m
          where m.metric = 'sleep_analysis' and m.qty >= 3
            and m.ts >= (p_from - 2)::timestamp at time zone (select z from tz)
            and m.ts < (p_to + 2)::timestamp at time zone (select z from tz)
            and m.data ? 'sleepStart' and m.data ? 'sleepEnd') x
    where x.st is not null and x.en is not null
    order by x.bd, x.qty desc),
  b as (
    select g.d,
           case when public.habit_lm(to_char(sb.st at time zone (select z from tz), 'HH24:MI')) >= 900 then sb.st end bed_ts,  -- денний сон не відбій
           sb.qty sleep_q,
           coalesce(sw.en, case when cw.wake_time is not null then (g.d + cw.wake_time) at time zone (select z from tz) end) wake_ts,
           case when sw.en is not null then 'sleep' when cw.wake_time is not null then 'checkin' end w_src,
           cm.bedtime ck_bed,
           exists (select 1 from public.checkins c where c.day = g.d and (c.habits ->> 'exercise') = 'true')
             or exists (select 1 from public.habit_marks hm where hm.day = g.d and hm.key = 'zaryadka' and hm.value) ck_zar
    from g
    left join sl sb on sb.bd = g.d
    left join sl sw on sw.bd = g.d - 1
    left join lateral (select c.bedtime from public.checkins c
                       where c.day = g.d + 1 and c.kind = 'morning' and public.habit_lm(to_char(c.bedtime, 'HH24:MI')) >= 900
                       limit 1) cm on true
    left join lateral (select c.wake_time from public.checkins c
                       where c.day = g.d and c.kind = 'morning' limit 1) cw on true)
  select b.d,
         coalesce(to_char(b.bed_ts at time zone (select z from tz), 'HH24:MI'), to_char(b.ck_bed, 'HH24:MI')),
         case when b.bed_ts is not null then 'sleep' when b.ck_bed is not null then 'checkin' end,
         round(b.sleep_q, 1),
         to_char(b.wake_ts at time zone (select z from tz), 'HH24:MI'), b.w_src,
         greatest(round(coalesce(mv.ex, 0)), round(coalesce(mv.steps, 0) / 150.0), case when b.ck_zar then 10 else 0 end)::int,
         nullif(concat_ws(', ',
           case when mv.steps >= 100 then public.habit_num(mv.steps) || ' кроків до 11:00' end,
           case when mv.ex >= 1 then round(mv.ex) || ' хв вправ' end,
           case when b.ck_zar then 'зарядка з чек-іну' end), ''),
         (select count(*) from public.meals m where m.day = b.d and m.meal <> 'drink')::int,
         n.protein::numeric,
         (select round(avg(x.qty)::numeric, 1) from public.health_metrics x
          where x.metric = 'resting_heart_rate'
            and x.ts >= b.d::timestamp at time zone (select z from tz) and x.ts < (b.d + 1)::timestamp at time zone (select z from tz))
  from b
  left join lateral (
    select max(s.steps) steps, max(s.ex) ex from (
      select x.source,
             coalesce(sum(x.qty) filter (where x.metric = 'step_count'), 0)::numeric steps,
             coalesce(sum(x.qty) filter (where x.metric = 'apple_exercise_time'), 0)::numeric ex
      from public.health_metrics x
      where b.wake_ts is not null and x.metric in ('step_count', 'apple_exercise_time')
        and x.ts >= date_trunc('hour', b.wake_ts)
        and x.ts < (b.d + time '11:00') at time zone (select z from tz)
      group by x.source) s) mv on true
  left join public.nutrition_day n on n.day = b.d;
$$;

-- 5б. Сходинки з after_goal отримують "at" і підпис з цілі сну на сьогодні (sleep_goals)
create or replace function public.path_resolve(p_key text, p_levels jsonb)
returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(
    case when l ? 'at' or not (l ? 'after_goal') or g.t is null then l
         else (l - 'after_goal') || jsonb_build_object('at', x.at, 'label', replace(coalesce(l ->> 'label', '{at}'), '{at}', x.at))
    end order by o), '[]'::jsonb)
  from jsonb_array_elements(p_levels) with ordinality e(l, o)
  left join lateral (
    select case when p_key = 'wake' then s.wake_time else s.bedtime end t
    from public.sleep_goals s where s.since <= public.life_today() order by s.since desc limit 1) g on true
  left join lateral (
    select to_char(g.t + make_interval(mins => coalesce((l ->> 'after_goal')::int, 0)), 'HH24:MI') at) x on true
$$;

-- 6. Оцінка одного якоря за день на заданій сходинці: {v, p, t}
create or replace function public.path_eval(p_key text, p_lvl jsonb, p_f jsonb, p_d date, p_lday date,
                                             p_now timestamp, p_mode text)
returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  hm text; src text; m int; pr numeric; need_p numeric; mv int;
begin
  if p_key = 'bed' then
    hm := p_f ->> 'bed_hm'; src := p_f ->> 'bed_src';
    if hm is null then
      return case when p_d >= p_lday - 1 then jsonb_build_object('p', true) else '{}'::jsonb end;
    end if;
    return jsonb_build_object('v', public.habit_lm(hm) < public.habit_lm(p_lvl ->> 'at'),
      't', case src when 'sleep' then 'заснув о ' else 'ліг о ' end || hm);

  elsif p_key = 'wake' then
    hm := p_f ->> 'wake_hm'; mv := coalesce((p_f ->> 'move_min')::int, 0);
    if hm is null then
      return case when p_d >= p_lday then jsonb_build_object('p', true) else '{}'::jsonb end;
    end if;
    if public.habit_hm(hm) >= public.habit_hm(p_lvl ->> 'at') then
      return jsonb_build_object('v', false, 't', 'встав о ' || hm);
    elsif mv >= coalesce((p_lvl ->> 'move')::int, 10) then
      return jsonb_build_object('v', true, 't', 'встав о ' || hm || ', ' || coalesce(p_f ->> 'move_t', mv || ' хв руху'));
    elsif p_d >= p_lday and p_now < p_d + time '11:00' then
      return jsonb_build_object('p', true, 't', 'встав о ' || hm || ', ще ' || (coalesce((p_lvl ->> 'move')::int, 10) - mv) || ' хв руху до 11:00');
    else
      return jsonb_build_object('v', false, 't', 'встав о ' || hm || ', руху до 11:00 мало' || coalesce(' (' || (p_f ->> 'move_t') || ')', ''));
    end if;

  elsif p_key = 'fuel' then
    m := coalesce((p_f ->> 'meals')::int, 0); pr := (p_f ->> 'protein')::numeric;
    need_p := case when p_mode = 'nopower' then null else (p_lvl ->> 'protein')::numeric end;
    if m >= coalesce((p_lvl ->> 'meals')::int, 3) and (need_p is null or coalesce(pr, 0) >= need_p) then
      return jsonb_build_object('v', true, 't', m || ' прийоми' || coalesce(', білок ' || round(pr) || ' г', ''));
    end if;
    return jsonb_strip_nulls(jsonb_build_object(
      'v', case when p_d < p_lday then false end,
      'p', case when p_d >= p_lday then true end,
      't', case when m = 0 then 'їжа не записана'
                else m || ' прийоми' || coalesce(', білок ' || round(pr) || coalesce(' з ' || need_p, '') || ' г', '') end));
  end if;
  return '{}'::jsonb;
end;
$$;

-- 7. Стан Шляху (без перевірки власника; для бота і внутрішніх функцій)
create or replace function public.path_compute()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_start date := public.path_start();
  v_data0 date := least(public.life_start(), public.path_start());
  v_now timestamp := now() at time zone public.life_tz();
  v_today date := public.life_today();
  v_lday date := ((now() at time zone public.life_tz()) - interval '5 hours')::date;
  v_hh int := extract(hour from now() at time zone public.life_tz());
  f jsonb; c jsonb; md jsonb;
  ak text[]; atitle text[]; lvls jsonb[]; upn int[]; dwk int[]; dmin int[];
  lv int[]; lfrom date[]; weak int[];
  i_bed int; i_fuel int;
  res jsonb := '{}'::jsonb;
  changes jsonb := '[]'::jsonb;
  d date; i int; L int; e jsonb; fd jsonb;
  v_mode text;
  v_any boolean; v_all boolean; v_pend boolean; v_known boolean;
  v_streak int := 0; v_best int := 0; v_freeze int := 0; v_xp int := 0; v_total int := 0; v_perfect int := 0;
  v_shield int := 0; v_short int := 0; v_guard date := date '2000-01-01';
  v_state text; v_cnt int; v_days int;
  v_hist jsonb := '[]'::jsonb;
  v_anchors jsonb := '[]'::jsonb;
  v_week jsonb;
  v_chains jsonb := '[]'::jsonb;
  v_next jsonb; v_hr_med numeric; v_sick_hint boolean;
  ch record;
begin
  v_data0 := greatest(v_data0, v_today - 400);
  v_start := greatest(v_start, v_today - 400);

  select coalesce(jsonb_object_agg(x.d::text, to_jsonb(x) - 'd'), '{}'::jsonb) into f
  from public.path_facts(v_start - 7, v_today) x;

  select coalesce(jsonb_object_agg(x.h_key || '|' || x.h_day, jsonb_build_object('v', x.h_v, 'p', x.h_p, 't', x.h_t)), '{}'::jsonb)
    into c
  from public.habits_cells(v_data0, v_today) x;

  select coalesce(jsonb_object_agg(p.day::text, p.mode), '{}'::jsonb) into md
  from public.path_days p where p.day >= v_start;

  select array_agg(a.key order by a.sort), array_agg(a.title order by a.sort), array_agg(public.path_resolve(a.key, a.levels) order by a.sort),
         array_agg(a.up_need order by a.sort), array_agg(a.down_weeks order by a.sort), array_agg(a.down_min order by a.sort)
    into ak, atitle, lvls, upn, dwk, dmin
  from public.path_anchors a where jsonb_typeof(a.levels) = 'array' and jsonb_array_length(a.levels) > 0;
  if ak is null then
    return jsonb_build_object('v', 2, 'today', v_lday, 'start', v_start, 'error', 'no anchors');
  end if;
  lfrom := array_fill(v_start, array[array_length(ak, 1)]);
  lv := array_fill(0, array[array_length(ak, 1)]);
  weak := array_fill(0, array[array_length(ak, 1)]);
  i_bed := array_position(ak, 'bed');
  i_fuel := array_position(ak, 'fuel');

  d := v_start;
  while d <= v_today loop
    fd := coalesce(f -> d::text, '{}'::jsonb);
    v_mode := coalesce(md ->> d::text, 'normal');

    v_any := false; v_all := true; v_pend := false; v_known := false;
    for i in 1 .. array_length(ak, 1) loop
      L := lv[i];
      if ak[i] = 'wake' and d <= v_guard then L := greatest(L - 1, 0); end if;
      e := public.path_eval(ak[i], lvls[i] -> L, fd, d, v_lday, v_now, v_mode);
      res := res || jsonb_build_object(ak[i] || '|' || d, e || jsonb_build_object('l', L, 'own', L = lv[i]));
      if (e ->> 'v')::boolean then
        v_any := true;
        v_xp := v_xp + 10;
      else
        v_all := false;
        if (e ->> 'p')::boolean then v_pend := true; end if;
      end if;
      if ak[i] in ('bed', 'wake') and e ? 'v' then v_known := true; end if;
    end loop;

    if v_any then
      v_streak := v_streak + 1; v_total := v_total + 1; v_shield := 0;
      v_state := case when v_all then 'perfect' else 'done' end;
      if v_all then v_xp := v_xp + 15; v_perfect := v_perfect + 1; end if;
      if v_streak % 7 = 0 and v_freeze < 2 then v_freeze := v_freeze + 1; end if;
    elsif v_pend or d >= v_lday then
      v_state := 'pending';
    elsif not v_known then
      v_state := 'nodata';
    elsif v_mode = 'sick' and v_shield < 7 then
      v_state := 'shield'; v_shield := v_shield + 1;
    elsif v_mode = 'bad' and exists (select 1 from public.habit_defs h
                                     where h.active and h.kind = 'good' and ((c -> (h.key || '|' || d)) ->> 'v')::boolean) then
      v_state := 'bad_ok'; v_streak := v_streak + 1; v_total := v_total + 1; v_shield := 0;
      if v_streak % 7 = 0 and v_freeze < 2 then v_freeze := v_freeze + 1; end if;
    elsif v_freeze > 0 then
      v_freeze := v_freeze - 1; v_state := 'frozen'; v_shield := 0;
    else
      v_streak := 0; v_state := 'miss'; v_shield := 0;
    end if;
    v_best := greatest(v_best, v_streak);

    v_hist := v_hist || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('d', d, 's', v_state,
      'm', case when v_mode <> 'normal' then v_mode end,
      'a', (select jsonb_agg((res -> (k2 || '|' || d)) -> 'v') from unnest(ak) k2))));

    -- сходинки
    for i in 1 .. array_length(ak, 1) loop
      e := res -> (ak[i] || '|' || d);
      if (e ->> 'own')::boolean and (e ->> 'v')::boolean and lv[i] < jsonb_array_length(lvls[i]) - 1 then
        select count(*) into v_cnt
        from generate_series(greatest(lfrom[i], d - 6), d, interval '1 day') gg
        where ((res -> (ak[i] || '|' || gg::date)) ->> 'v')::boolean
          and ((res -> (ak[i] || '|' || gg::date)) ->> 'own')::boolean
          and ((res -> (ak[i] || '|' || gg::date)) ->> 'l')::int = lv[i];
        if v_cnt >= upn[i] then
          changes := changes || jsonb_build_array(jsonb_build_object('key', ak[i], 'd', d, 'dir', 'up', 'from', lv[i], 'to', lv[i] + 1));
          lv[i] := lv[i] + 1; lfrom[i] := d + 1; weak[i] := 0;
          v_xp := v_xp + 50;
          continue;
        end if;
      end if;
      if extract(isodow from d) = 7 and d < v_lday then
        select count(*) filter (where z ? 'v'), count(*) filter (where (z ->> 'v')::boolean)
          into v_days, v_cnt
        from (select res -> (ak[i] || '|' || gg::date) z
              from generate_series(greatest(lfrom[i], d - 6), d, interval '1 day') gg) w
        where (z ->> 'l')::int = lv[i];
        if v_days >= 4 then
          if v_cnt < dmin[i] then weak[i] := weak[i] + 1; else weak[i] := 0; end if;
          if weak[i] >= dwk[i] and lv[i] > 0 then
            changes := changes || jsonb_build_array(jsonb_build_object('key', ak[i], 'd', d, 'dir', 'down', 'from', lv[i], 'to', lv[i] - 1));
            lv[i] := lv[i] - 1; lfrom[i] := d + 1; weak[i] := 0;
          end if;
        end if;
      end if;
    end loop;

    -- захист підйому: 3 ночі поспіль менше 6,5 год → сходинка Ранку на тиждень легша
    if (fd ->> 'sleep_h') is not null then
      if (fd ->> 'sleep_h')::numeric < 6.5 then v_short := v_short + 1; else v_short := 0; end if;
      if v_short >= 3 and v_guard < d then v_guard := d + 7; v_short := 0; end if;
    end if;
    d := d + 1;
  end loop;

  -- якорі для показу
  for i in 1 .. array_length(ak, 1) loop
    select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('d', gg::date,
             'v', (res -> (ak[i] || '|' || gg::date)) -> 'v', 'p', (res -> (ak[i] || '|' || gg::date)) -> 'p')) order by gg)
      into v_week
    from generate_series(v_lday - 6, v_lday, interval '1 day') gg;
    select count(*) into v_cnt
    from generate_series(greatest(lfrom[i], v_lday - 6), v_lday, interval '1 day') gg
    where ((res -> (ak[i] || '|' || gg::date)) ->> 'v')::boolean and ((res -> (ak[i] || '|' || gg::date)) ->> 'l')::int = lv[i];
    v_anchors := v_anchors || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'key', ak[i], 'title', atitle[i],
      'level', lv[i], 'levels', jsonb_array_length(lvls[i]),
      'label', lvls[i] -> lv[i] ->> 'label',
      'next_label', lvls[i] -> (lv[i] + 1) ->> 'label',
      'steps', (select jsonb_agg(stp_v ->> 'label' order by stp_o) from jsonb_array_elements(lvls[i]) with ordinality stp_t(stp_v, stp_o)),
      'since', lfrom[i], 'got', v_cnt, 'need', upn[i],
      'guard', case when ak[i] = 'wake' and v_lday <= v_guard then v_guard end,
      'today', res -> (ak[i] || '|' || v_lday),
      'yesterday', res -> (ak[i] || '|' || (v_lday - 1)),
      'week', v_week)));
  end loop;

  -- ланцюжки з даних (як змінюється шанс B після A)
  for ch in select * from (values
      ('bed_ontime', 1, 'wake_early', 'Ліг вчасно', 'наступного ранку встав рано'),
      ('wake_early', 0, 'steps', 'Встав рано', '8 000 кроків'),
      ('wake_early', 0, 'exercise', 'Встав рано', 'вправи того ж дня'),
      ('exercise', 1, 'bed_ontime', 'Вправи', 'наступного вечора ліг вчасно')
    ) t(a, lag, b, a_title, b_title) loop
    select v_chains || jsonb_build_array(jsonb_build_object(
             'a', ch.a, 'b', ch.b, 'a_title', ch.a_title, 'b_title', ch.b_title,
             'n_yes', count(*) filter (where av and bv is not null),
             'p_yes', round(100.0 * count(*) filter (where av and bv) / nullif(count(*) filter (where av and bv is not null), 0)),
             'n_no', count(*) filter (where not av and bv is not null),
             'p_no', round(100.0 * count(*) filter (where not av and bv) / nullif(count(*) filter (where not av and bv is not null), 0))))
      into v_chains
    from (select ((c -> (ch.a || '|' || gg::date)) ->> 'v')::boolean av,
                 ((c -> (ch.b || '|' || (gg::date + ch.lag))) ->> 'v')::boolean bv
          from generate_series(v_data0, v_today - ch.lag, interval '1 day') gg) z
    where av is not null;
  end loop;

  -- наступний крок: одна картка за часом доби
  v_next := null;
  if v_hh between 5 and 10 and (res -> ('wake|' || v_lday) ->> 'p')::boolean
     and f -> v_lday::text ->> 'wake_hm' is not null then
    v_next := jsonb_build_object('key', 'wake', 'title', '10 хв прогулянки чи зарядки до 11:00',
      'why', 'Тоді Ранок зараховано, а рух зранку тягне за собою решту дня');
  elsif v_hh between 11 and 20 and i_fuel is not null and (res -> ('fuel|' || v_lday) ->> 'p')::boolean then
    v_next := jsonb_build_object('key', 'fuel',
      'title', case when coalesce((f -> v_lday::text ->> 'meals')::int, 0) < 3 then 'Запиши, що їв сьогодні'
                    else 'Ще ' || greatest(0, round(coalesce((lvls[i_fuel] -> lv[i_fuel] ->> 'protein')::numeric, 0)
                                                      - coalesce((f -> v_lday::text ->> 'protein')::numeric, 0))) || ' г білка' end,
      'why', res -> ('fuel|' || v_lday) ->> 't');
  elsif (v_hh >= 21 or v_hh < 5) and i_bed is not null and (res -> ('bed|' || v_lday) ->> 'p')::boolean then
    v_next := jsonb_build_object('key', 'bed', 'title', lvls[i_bed] -> lv[i_bed] ->> 'label',
      'why', 'Екран геть за пів години до сну: так лягти вчасно найпростіше');
  end if;

  -- підказка «чи не хворієш»: пульс спокою на 7+ вище медіани
  select percentile_cont(0.5) within group (order by (f2.value ->> 'hr_rest')::numeric) into v_hr_med
  from jsonb_each(f) f2 where f2.key::date < v_today and f2.value ->> 'hr_rest' is not null;
  v_sick_hint := (f -> v_today::text ->> 'hr_rest')::numeric >= v_hr_med + 7;

  return jsonb_strip_nulls(jsonb_build_object('v', 2, 'today', v_lday, 'start', v_start, 'generated_at', now(),
    'mode', coalesce(md ->> v_lday::text, 'normal'),
    'anchors', v_anchors, 'next', v_next, 'changes', changes,
    'streak', v_streak, 'best', v_best, 'freezes', v_freeze, 'days_total', v_total, 'days_perfect', v_perfect,
    'xp', v_xp, 'level', 1 + v_xp / 500, 'level_xp', v_xp % 500, 'level_need', 500,
    'history', (select coalesce(jsonb_agg(hx order by hx ->> 'd'), '[]'::jsonb) from jsonb_array_elements(v_hist) hx
                where (hx ->> 'd')::date > v_lday - 14),
    'history_all', v_hist,
    'chains', v_chains,
    'sick_hint', case when v_sick_hint then true end));
end;
$$;

-- 8. Для дашборда: лише власник
create or replace function public.path_state()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.path_compute() - 'history_all';
end;
$$;

-- 9. Режим дня з дашборда
create or replace function public.path_mode(p_day date, p_mode text)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_today date := public.life_today();
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_day is null or p_day > v_today or p_day < v_today - 7 then
    raise exception 'bad day' using errcode = '22023';
  end if;
  if p_mode is null or p_mode = 'normal' then
    delete from public.path_days x where x.day = p_day;
  elsif p_mode in ('bad', 'sick', 'nopower') then
    delete from public.path_days x where x.day = p_day and x.is_demo;
    insert into public.path_days (day, mode, source) values (p_day, p_mode, 'dashboard')
    on conflict (day) do update set mode = excluded.mode, source = excluded.source, updated_at = now();
  else
    raise exception 'bad mode' using errcode = '22023';
  end if;
end;
$$;

-- 10. Рятівний рядок для вечірнього чек-іну: текст або null
create or replace function public.path_rescue()
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  s jsonb := public.path_compute();
  a jsonb;
  v_bed jsonb; v_any boolean := false;
begin
  for a in select * from jsonb_array_elements(coalesce(s -> 'anchors', '[]'::jsonb)) loop
    if (a -> 'today' ->> 'v')::boolean then v_any := true; end if;
    if a ->> 'key' = 'bed' then v_bed := a; end if;
  end loop;
  if v_any or v_bed is null or not coalesce((v_bed -> 'today' ->> 'p')::boolean, false) then
    return null;
  end if;
  return case when (s ->> 'streak')::int > 0
              then 'Серія ' || (s ->> 'streak') || ' дн. під загрозою: сьогодні ще жодного якоря. ' || (v_bed ->> 'label') || ', і день зараховано.'
                   || case when (s ->> 'freezes')::int > 0 then ' Заморозок у запасі: ' || (s ->> 'freezes') || '.' else '' end
              else 'Почни серію сьогодні: ' || (v_bed ->> 'label') || ', і перший день зараховано.' end;
end;
$$;

-- 11. Шлях: дні з вижимкою, цілі з тижнями й віхами, досягнення, майбутнє
create or replace function public.path_journey(p_core jsonb)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text := public.life_tz();
  v_start date := coalesce((p_core ->> 'start')::date, public.path_start());
  v_finish date := public.path_finish();
  v_today date := coalesce((p_core ->> 'today')::date, ((now() at time zone public.life_tz()) - interval '5 hours')::date);
  v_w0 date;
  v_wc date;
  v_smin int;
  v_kmin int;
  v_daily jsonb;
  v_units jsonb;
  v_days jsonb;
  v_goals jsonb := '[]'::jsonb;
  v_plan jsonb := '[]'::jsonb;
  v_future jsonb;
  v_ach jsonb;
  v_closed jsonb;
  v_weeks jsonb;
  v_ms jsonb;
  v_total numeric;
  v_cur numeric;
  v_w_start numeric;
  v_dir int;
  v_kg numeric;
  v_xp int := 0;
  v_streak int := 0;
  v_s7 date; v_s30 date; v_s100 date; v_perf date;
  g record;
  m jsonb;
  h jsonb;
  v_on date;
  v_pl date;
begin
  v_w0 := date_trunc('week', v_start + 6)::date;      -- перший повний тиждень (пн)
  v_wc := date_trunc('week', v_today)::date;
  select coalesce((params ->> 'min')::int, 30) into v_smin from public.path_goals where key = 'sport';
  select coalesce((params ->> 'day_min')::int, 8000) into v_kmin from public.path_goals where key = 'steps';
  v_smin := coalesce(v_smin, 30); v_kmin := coalesce(v_kmin, 8000);

  -- 11.1 вижимка кожного дня (без ШІ, з даних)
  with gd as (select gs::date d from generate_series(v_start, v_today, interval '1 day') gs),
  hm as (select d, max(steps) steps, max(ex) ex from (
           select (x.ts at time zone v_tz)::date d, x.source,
                  sum(x.qty) filter (where x.metric = 'step_count') steps,
                  sum(x.qty) filter (where x.metric = 'apple_exercise_time') ex
           from public.health_metrics x
           where x.metric in ('step_count', 'apple_exercise_time')
             and x.ts >= v_start::timestamp at time zone v_tz and x.ts < (v_today + 1)::timestamp at time zone v_tz
           group by 1, 2) y
         group by 1),
  bw as (select b.day d, round(avg(b.weight), 1) w from public.body_weighings b where b.day between v_start and v_today group by 1),
  nd as (select n.day d, n.kcal, n.protein from public.nutrition_day n where n.day between v_start and v_today),
  di as (select distinct on (x.entry_date) x.entry_date d,
                coalesce(nullif(left(regexp_replace(coalesce(x.body, ''), '\s+', ' ', 'g'), 220), ''), x.title) txt
         from public.diary x where x.entry_date between v_start and v_today
         order by x.entry_date, x.created_at desc),
  ck as (select c.day d,
                max(c.mood) filter (where c.kind = 'evening') mood_e, max(c.mood) filter (where c.kind = 'morning') mood_m,
                (array_agg(left(c.note, 220) order by (c.kind = 'evening') desc, c.created_at desc)
                   filter (where nullif(trim(c.note), '') is not null))[1] note,
                bool_or((c.habits ->> 'mealprep') = 'true') mp
         from public.checkins c where c.day between v_start and v_today group by 1),
  mk as (select x.day d from public.habit_marks x where x.key = 'mealprep' and x.value and x.day between v_start and v_today),
  ev as (select c.day d, string_agg(c.title, ', ' order by c.at nulls first) what from public.path_calendar c
         where c.day between v_start and v_today and c.kind <> 'event' group by 1),
  f as (select * from public.path_facts(v_start, v_today))
  select jsonb_object_agg(gd.d, jsonb_strip_nulls(jsonb_build_object(
           'steps', round(hm.steps), 'ex', round(hm.ex),
           'wk', case when coalesce(hm.ex, 0) >= v_smin then true end,
           'kcal', round(nd.kcal), 'protein', round(nd.protein), 'meals', nullif(f.meals, 0),
           'w', bw.w, 'bed', f.bed_hm, 'sleep', f.sleep_h, 'wake', f.wake_hm, 'move', f.move_t,
           'mood', coalesce(ck.mood_e, ck.mood_m), 'note', ck.note, 'diary', di.txt,
           'mp', case when coalesce(ck.mp, false) or mk.d is not null then 'заготовка їжі' end,
           'ev', ev.what)))
    into v_daily
  from gd
  left join hm on hm.d = gd.d left join bw on bw.d = gd.d left join nd on nd.d = gd.d
  left join di on di.d = gd.d left join ck on ck.d = gd.d left join mk on mk.d = gd.d
  left join ev on ev.d = gd.d left join f on f.d = gd.d;
  v_daily := coalesce(v_daily, '{}'::jsonb);

  -- дні шляху: стан з історії ядра + вижимка
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('d', x.key, 's', hh.hj ->> 's', 'm', hh.hj ->> 'm', 'a', hh.hj -> 'a')) || x.value
                   order by x.key)
    into v_days
  from jsonb_each(v_daily) x
  left join lateral (select h2 hj from jsonb_array_elements(coalesce(p_core -> 'history_all', p_core -> 'history', '[]'::jsonb)) h2
                     where h2 ->> 'd' = x.key limit 1) hh on true;

  -- 11.2 одиниці цілей: q = у квоту тижня, m = у віхи
  with dd as (select x.key::date d, x.value v from jsonb_each(v_daily) x),
  u as (
    select 'steps' gk, 'q' t, d, 1 n from dd where (v ->> 'steps')::numeric >= v_kmin
    union all select 'steps', 'm', d, 1 from dd where (v ->> 'steps')::numeric >= v_kmin
    union all select 'sport', 'q', d, 1 from dd where (v ->> 'wk')::boolean
    union all select 'sport', 'm', d, 1 from dd where (v ->> 'wk')::boolean
    union all select 'mealprep', 'q', d, 1 from dd where v ? 'mp'
    union all select 'mealprep', 'm', min(d), 1 from dd where v ? 'mp' and d >= v_w0 group by date_trunc('week', d))
  select coalesce(jsonb_agg(jsonb_build_object('g', gk, 't', t, 'd', d, 'n', n)), '[]'::jsonb) into v_units from u where n > 0;

  for g in select * from public.path_goals where active order by sort loop
    if g.key = 'weight' then
      v_dir := case when g.params ->> 'dir' = 'up' then -1 else 1 end;   -- 1 = худнемо, -1 = набираємо
      with wk as (select gs::date w from generate_series(v_w0, v_wc, interval '7 day') gs),
      wt as (select date_trunc('week', b.day)::date w, count(*) n, round(avg(b.weight), 2) a
             from public.body_weighings b where b.day >= v_w0 - 7 group by 1)
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('w', wk.w, 'got', coalesce(wt.n, 0), 'need', coalesce((g.params ->> 'need')::int, 2),
               'avg', wt.a, 'prev', pv.a,
               'ok', coalesce(wt.n, 0) >= coalesce((g.params ->> 'need')::int, 2) and (pv.a is null or v_dir * wt.a < v_dir * pv.a))) order by wk.w)
        into v_weeks
      from wk left join wt on wt.w = wk.w
      left join lateral (select w2.a from wt w2 where w2.w < wk.w order by w2.w desc limit 1) pv on true;
      select a into v_cur from (select date_trunc('week', b.day)::date w, avg(b.weight) a from public.body_weighings b group by 1 order by 1 desc limit 1) z;
      -- старт: params.start_kg, інакше середнє першого тижня зважувань від старту шляху (або найближчого до нього)
      v_w_start := coalesce((g.params ->> 'start_kg')::numeric,
        (select round(avg(b.weight), 1) from public.body_weighings b
         where date_trunc('week', b.day) = (select date_trunc('week', min(b2.day)) from public.body_weighings b2
                                            where b2.day >= v_start - 14)));
      v_total := round(coalesce(v_cur, v_w_start), 1);
      v_ms := '[]'::jsonb;
      for m in select * from jsonb_array_elements(g.milestones) loop
        v_kg := coalesce((m ->> 'kg')::numeric, v_w_start - v_dir * (m ->> 'delta')::numeric);
        v_on := null; v_pl := null;
        if v_kg is not null then
          select min(z.w + 6) into v_on from (select date_trunc('week', b.day)::date w, avg(b.weight) a from public.body_weighings b
                                              where b.day >= v_start - 14 group by 1) z
          where v_dir * z.a <= v_dir * v_kg;
          v_pl := case when v_on is null and v_total is not null
                       then v_today + (ceil(greatest(0, v_dir * (v_total - v_kg)) / g.pace) * 7)::int end;
        end if;
        v_ms := v_ms || jsonb_build_array(jsonb_strip_nulls(m || jsonb_build_object('kg', round(v_kg, 1), 'on', v_on, 'plan', v_pl)));
      end loop;
    else
      select jsonb_agg(jsonb_build_object('w', wk.w, 'got', coalesce(s.n, 0), 'need', g.quota, 'ok', coalesce(s.n, 0) >= g.quota) order by wk.w)
        into v_weeks
      from (select gs::date w from generate_series(v_w0, v_wc, interval '7 day') gs) wk
      left join lateral (select sum((x ->> 'n')::int) n from jsonb_array_elements(v_units) x
                         where x ->> 'g' = g.key and x ->> 't' = 'q'
                           and (x ->> 'd')::date between wk.w and wk.w + 6) s on true;
      select coalesce(sum((x ->> 'n')::int), 0) into v_total from jsonb_array_elements(v_units) x where x ->> 'g' = g.key and x ->> 't' = 'm';
      v_ms := '[]'::jsonb;
      for m in select * from jsonb_array_elements(g.milestones) loop
        select min(z.d) into v_on from (
          select (x ->> 'd')::date d, sum((x ->> 'n')::int) over (order by (x ->> 'd')::date rows unbounded preceding) c
          from jsonb_array_elements(v_units) x where x ->> 'g' = g.key and x ->> 't' = 'm') z
        where z.c >= (m ->> 'n')::int;
        v_pl := case when v_on is null then v_today + (ceil(((m ->> 'n')::numeric - v_total) / g.pace) * 7)::int end;
        v_ms := v_ms || jsonb_build_array(jsonb_strip_nulls(m || jsonb_build_object('on', v_on, 'plan', v_pl)));
      end loop;
    end if;

    v_goals := v_goals || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'key', g.key, 'title', g.title, 'quota', g.quota, 'quota_t', g.quota_t, 'unit_t', g.unit_t,
      'total', v_total, 'weeks', coalesce(v_weeks, '[]'::jsonb), 'milestones', v_ms,
      'week', coalesce(v_weeks, '[]'::jsonb) -> -1,
      'next', (select x from jsonb_array_elements(v_ms) x where not x ? 'on' limit 1),
      -- 2 тижні поспіль мимо → знизити, 3 поспіль виконано → підняти (міняє людина)
      'suggest', case
        when jsonb_array_length(coalesce(v_weeks, '[]'::jsonb)) >= 4
             and not (v_weeks -> -2 ->> 'ok')::boolean and not (v_weeks -> -3 ->> 'ok')::boolean then 'down'
        when jsonb_array_length(coalesce(v_weeks, '[]'::jsonb)) >= 4
             and (v_weeks -> -2 ->> 'ok')::boolean and (v_weeks -> -3 ->> 'ok')::boolean and (v_weeks -> -4 ->> 'ok')::boolean then 'up' end)));

    -- віхи, що прийдуть до фінішу, стають подіями майбутнього
    v_plan := v_plan || coalesce((select jsonb_agg(jsonb_build_object('d', x ->> 'plan', 't', x ->> 't', 'k', 'goal', 'g', g.key))
                                  from jsonb_array_elements(v_ms) x
                                  where (x ->> 'plan')::date > v_today and (x ->> 'plan')::date <= v_finish), '[]'::jsonb);
  end loop;

  -- 11.3 тижні, де виконано всі квоти
  select coalesce(jsonb_agg(w order by w), '[]'::jsonb) into v_closed
  from (select (wk ->> 'w') w, bool_and((wk ->> 'ok')::boolean) ok, count(*) n
        from jsonb_array_elements(v_goals) gg, jsonb_array_elements(gg -> 'weeks') wk group by 1) z
  where z.ok and z.n = (select count(*) from public.path_goals where active);

  -- 11.4 досвід з цілей: тренування 30, заготовка 40, закритий тиждень 100
  select coalesce(sum(case when x ->> 'g' = 'sport' then 30 when x ->> 'g' = 'mealprep' then 40 else 0 end), 0)
    into v_xp from jsonb_array_elements(v_units) x
  where x ->> 't' = case when x ->> 'g' = 'mealprep' then 'm' else 'q' end and x ->> 'g' <> 'steps';
  v_xp := v_xp + 100 * jsonb_array_length(v_closed);

  -- 11.5 досягнення (разові, з датою)
  for h in select * from jsonb_array_elements(coalesce(p_core -> 'history_all', p_core -> 'history', '[]'::jsonb)) loop
    if h ->> 's' in ('perfect', 'done', 'bad_ok') then v_streak := v_streak + 1;
    elsif h ->> 's' = 'miss' then v_streak := 0; end if;
    if v_perf is null and h ->> 's' = 'perfect' then v_perf := (h ->> 'd')::date; end if;
    if v_streak >= 7 and v_s7 is null then v_s7 := (h ->> 'd')::date; end if;
    if v_streak >= 30 and v_s30 is null then v_s30 := (h ->> 'd')::date; end if;
    if v_streak >= 100 and v_s100 is null then v_s100 := (h ->> 'd')::date; end if;
  end loop;

  with dd as (select x.key::date d, x.value v from jsonb_each(v_daily) x),
  b0 as (select d, public.habit_lm(v ->> 'bed') < public.habit_lm('00:00') ok from dd where v ? 'bed'),
  b7 as (select min(d) d from (select d, count(*) over (partition by grp order by d) c
                               from (select d, d - (row_number() over (order by d))::int grp from b0 where ok) z) y where c >= 7),
  gm as (select gg ->> 'key' k, x ->> 'n' n, (x ->> 'on')::date on_d, row_number() over (partition by gg ->> 'key') rn
         from jsonb_array_elements(v_goals) gg, jsonb_array_elements(gg -> 'milestones') x),
  mpw as (select min(w + 6) d from (select (wk ->> 'w')::date w, count(*) over (partition by grp order by (wk ->> 'w')::date) c
          from (select wk, (wk ->> 'w')::date - 7 * (row_number() over (order by (wk ->> 'w')::date))::int grp
                from jsonb_array_elements(v_goals) gg, jsonb_array_elements(gg -> 'weeks') wk
                where gg ->> 'key' = 'mealprep' and (wk ->> 'ok')::boolean) z) y where c >= 4),
  a(sort, key, t, sub, on_d) as (values
    (1, 'perfect', 'Повний день', 'усі три якорі за день', v_perf),
    (2, 'bed2300', 'Ніч до 23:00', 'уперше ліг до 23:00',
       (select min(d) from dd where v ? 'bed' and public.habit_lm(v ->> 'bed') < public.habit_lm('23:00'))),
    (3, 'bedweek', 'Тиждень до 00:00', '7 ночей поспіль ліг до півночі', (select d from b7)),
    (4, 'streak7', 'Серія 7', '7 днів серії', v_s7),
    (5, 'streak30', 'Серія 30', '30 днів серії', v_s30),
    (6, 'streak100', 'Серія 100', '100 днів серії', v_s100),
    (7, 'steps', 'Перші 8 000', 'день з 8 000 кроків', (select on_d from gm where k = 'steps' and n = '1')),
    (8, 'sport10', '10 тренувань', 'від старту шляху', (select on_d from gm where k = 'sport' and n = '10')),
    (9, 'sport25', '25 тренувань', 'від старту шляху', (select on_d from gm where k = 'sport' and n = '25')),
    (10, 'sport50', '50 тренувань', 'від старту шляху', (select on_d from gm where k = 'sport' and n = '50')),
    (11, 'kg1', 'Перша віха ваги', 'середнє тижня', (select on_d from gm where k = 'weight' and rn = 1)),
    (12, 'mpmonth', 'Місяць заготовок', '4 тижні поспіль', (select d from mpw)),
    (13, 'weekall', 'Усі квоти тижня', 'перший закритий тиждень', ((v_closed ->> 0)::date + 6)))
  select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', key, 't', t, 'sub', sub, 'on', on_d)) order by on_d is null, on_d, sort)
    into v_ach from a;

  -- 11.6 майбутнє: події календаря, віхи за планкою
  select coalesce(jsonb_agg(e order by e ->> 'd', e ->> 'k' = 'goal'), '[]'::jsonb) into v_future
  from (select jsonb_strip_nulls(jsonb_build_object('d', c.day, 'e', c.end_day, 't', c.title, 'k', c.kind,
                 'hm', case when c.at is not null then to_char(c.at at time zone v_tz, 'HH24:MI') end)) e
        from public.path_calendar c where c.day > v_today and c.day <= v_finish
        union all select x from jsonb_array_elements(v_plan) x) z;

  return jsonb_strip_nulls(jsonb_build_object(
    'start', v_start, 'finish', v_finish, 'today', v_today, 'w0', v_w0,
    'passed', v_today - v_start + 1, 'total', v_finish - v_start + 1, 'left', v_finish - v_today,
    'days', coalesce(v_days, '[]'::jsonb), 'future', v_future, 'goals', v_goals,
    'closed', v_closed, 'achievements', v_ach, 'xp', v_xp));
end;
$$;

-- 12. Для дашборда: ядро + шлях, досвід разом
create or replace function public.path_full()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c jsonb; j jsonb; x int;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  c := public.path_compute();
  j := public.path_journey(c);
  x := coalesce((c ->> 'xp')::int, 0) + coalesce((j ->> 'xp')::int, 0);
  return (c - 'history_all') || jsonb_build_object('journey', j, 'xp', x, 'xp_core', c -> 'xp', 'level', 1 + x / 500, 'level_xp', x % 500);
end;
$$;

-- 13. Бот: стан шляху коротко
create or replace function public.agent_path()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare c jsonb := public.path_compute();
begin
  return jsonb_strip_nulls(jsonb_build_object(
    'today', c -> 'today', 'mode', c -> 'mode', 'streak', c -> 'streak', 'best', c -> 'best', 'freezes', c -> 'freezes',
    'level', c -> 'level', 'next', c -> 'next', 'sick_hint', c -> 'sick_hint',
    'anchors', (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', a -> 'key', 'title', a -> 'title', 'label', a -> 'label', 'steps', a -> 'steps',
                  'got', a -> 'got', 'need', a -> 'need', 'next_label', a -> 'next_label', 'today', a -> 'today')))
                from jsonb_array_elements(coalesce(c -> 'anchors', '[]'::jsonb)) a),
    'rescue', public.path_rescue()));
end;
$$;

-- 14. Бот: «я захворів», «поганий день», «сиджу без світла»
create or replace function public.agent_set_day_mode(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := public.life_today();
  v_day date;
  v_mode text := coalesce(p ->> 'mode', '');
  v_note text := nullif(trim(p ->> 'note'), '');
begin
  begin
    v_day := coalesce((p ->> 'day')::date, ((now() at time zone public.life_tz()) - interval '5 hours')::date);
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day');
  end;
  if v_mode not in ('bad', 'sick', 'nopower', 'normal') then
    return jsonb_build_object('ok', false, 'error', 'mode: bad, sick, nopower or normal');
  end if;
  if v_day > v_today or v_day < v_today - 7 then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  if length(v_note) > 200 then
    return jsonb_build_object('ok', false, 'error', 'note: up to 200 chars');
  end if;
  delete from public.path_days where day = v_day and (is_demo or v_mode = 'normal');
  if v_mode <> 'normal' then
    insert into public.path_days (day, mode, note, source) values (v_day, v_mode, v_note, 'telegram')
    on conflict (day) do update set mode = excluded.mode, note = excluded.note, source = excluded.source, updated_at = now();
  end if;
  return jsonb_build_object('ok', true, 'day', v_day, 'mode', v_mode);
end;
$$;

-- 15. Бот: подія на шляху (відпустка, дедлайн, день народження) або прибрати свою
create or replace function public.agent_path_event(p jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_today date := public.life_today();
  v_day date; v_end date; v_del bigint;
  v_title text := nullif(trim(p ->> 'title'), '');
  v_kind text := coalesce(p ->> 'kind', 'event');
begin
  begin
    v_day := (p ->> 'day')::date;
    v_end := (p ->> 'end_day')::date;
    v_del := (p ->> 'delete_id')::bigint;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day or id');
  end;
  if v_del is not null then
    delete from public.path_calendar where id = v_del and source in ('telegram', 'manual');
    return jsonb_build_object('ok', found, 'deleted', v_del);
  end if;
  if v_day is null or v_day < v_today - 7 or v_day > v_today + 400 then
    return jsonb_build_object('ok', false, 'error', 'day: from a week ago to 400 days ahead');
  end if;
  if v_end is not null and (v_end < v_day or v_end > v_day + 60) then
    return jsonb_build_object('ok', false, 'error', 'end_day: after day, up to 60 days');
  end if;
  if v_title is null or length(v_title) > 120 then
    return jsonb_build_object('ok', false, 'error', 'title: 1-120 chars');
  end if;
  if v_kind not in ('event', 'holiday', 'birthday', 'trip', 'deadline') then
    return jsonb_build_object('ok', false, 'error', 'kind: event, holiday, birthday, trip or deadline');
  end if;
  if (select count(*) from public.path_calendar where day >= v_today) >= 200 then
    return jsonb_build_object('ok', false, 'error', 'too many future events (200)');
  end if;
  insert into public.path_calendar (day, end_day, title, kind, source) values (v_day, v_end, v_title, v_kind, 'telegram');
  return jsonb_build_object('ok', true, 'day', v_day, 'title', v_title,
    'upcoming', (select jsonb_agg(jsonb_build_object('id', id, 'day', day, 'title', title, 'kind', kind) order by day)
                 from (select * from public.path_calendar where day >= v_today order by day limit 10) x));
end;
$$;

revoke all on function public.path_start(), public.path_finish(), public.path_facts(date, date),
  public.path_eval(text, jsonb, jsonb, date, date, timestamp, text), public.path_resolve(text, jsonb), public.path_compute(), public.path_state(),
  public.path_mode(date, text), public.path_rescue(), public.path_journey(jsonb), public.path_full(),
  public.agent_path(), public.agent_set_day_mode(jsonb), public.agent_path_event(jsonb)
  from public, anon, authenticated;
grant execute on function public.path_state(), public.path_full(), public.path_mode(date, text) to authenticated;
