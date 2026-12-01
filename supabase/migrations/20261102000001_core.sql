-- LIFE starter: ядро бази.
-- Одна людина, один проєкт Supabase. Усе закрито від anon і authenticated,
-- дашборд читає дані лише через функції, які спершу перевіряють власника (is_owner).
-- Розділи (їжа, сон, вага, звички, Шлях, нотатки, щоденник, День, бот, демо) у наступних міграціях.

create extension if not exists pgcrypto with schema extensions;

-- Нові таблиці й функції, які створює postgres, за замовчуванням закриті.
-- Supabase інакше сам видає права anon і authenticated на все нове в public.
-- Право PUBLIC виконувати функції глобальне: його забирає лише рядок без «in schema»,
-- рядок «in schema public ... from public» нічого б не дав. Це страховка, а не заміна:
-- кожна міграція модуля однаково робить свій revoke (docs/modules/README.md).
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated;

-- ---------- Налаштування ----------

create table public.app_config (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

insert into public.app_config (key, value) values
  ('owner_name', 'друже'),
  ('timezone', 'Europe/Kyiv'),
  ('morning_checkin', '08:00'),
  ('evening_checkin', '22:00'),
  -- ключ розкладу; генерує сама база, міграція 15 переносить його у Vault. У чат і файли не виводити.
  -- Ключ для Health Auto Export дає public.ingest_key_new() (міграція 15), у базі лише його sha256.
  ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function public.cfg(p_key text)
returns text
language sql stable security definer
set search_path = ''
as $fn$
  select value from public.app_config where key = p_key;
$fn$;

create or replace function public.life_tz()
returns text
language sql stable security definer
set search_path = ''
as $fn$
  select coalesce((select value from public.app_config where key = 'timezone'), 'UTC');
$fn$;

create or replace function public.life_today()
returns date
language sql stable
set search_path = ''
as $fn$
  select (now() at time zone public.life_tz())::date;
$fn$;

-- Остаточна is_owner() (другий фактор за замовчуванням, вік сесії, сторож коду) у 20261102000016_auth_guard.sql,
-- cfg(), ingest_key_ok(), ingest_health() і agent_save_rule() у 20261102000015_hardening.sql.
-- Власник: пошта з app_config.owner_email, не анонімний вхід.
-- require_mfa = 'true' вимагає другий фактор (aal2), owner_uid прив'язує до одного акаунта.
-- login_methods: дозволений список способів входу з токена (amr). Сесія проходить, лише коли
-- кожен її спосіб є в списку, і хоча б один з них не totp (сам код без першого кроку не вхід).
-- Токен має належати живій сесії з auth.sessions: вийшов = доступ закрито одразу, а не за годину.
-- За замовчуванням посилання з пошти (otp, magiclink) і код TOTP. Якщо Supabase колись
-- додасть новий спосіб входу, він не пройде, доки його не дописати сюди.
insert into public.app_config (key, value) values ('login_methods', 'otp,magiclink,totp')
on conflict (key) do nothing;

create or replace function public.is_owner()
returns boolean
language sql stable security definer
set search_path = ''
as $fn$
  with amr as (
    select coalesce(a ->> 'method', '') as method
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
  ), allowed as (
    select btrim(m) as method
    from unnest(string_to_array(
      coalesce((select value from public.app_config where key = 'login_methods'), 'otp,magiclink,totp'), ',')) m
  )
  select coalesce(
    (auth.jwt() ->> 'is_anonymous') is distinct from 'true'
    and lower(auth.jwt() ->> 'email') = lower((select value from public.app_config where key = 'owner_email'))
    and (lower(btrim((select value from public.app_config where key = 'require_mfa'))) is distinct from 'true'
         or auth.jwt() ->> 'aal' = 'aal2')
    and ((select value from public.app_config where key = 'owner_uid') is null
         or auth.uid()::text = (select value from public.app_config where key = 'owner_uid'))
    -- сесія ще жива: після «Вийти» старий токен не діє до свого exp (до години)
    and exists (select 1 from auth.sessions s
                where s.id::text = auth.jwt() ->> 'session_id' and s.user_id = auth.uid()
                  and (s.not_after is null or s.not_after > now()))
    and exists (select 1 from amr where method <> 'totp')
    and not exists (select 1 from amr where method not in (select method from allowed)),
    false);
$fn$;

-- ---------- Дані ----------
-- is_demo: рядок з демо-даних (міграція demo). demo_clear() видаляє лише їх.
-- Справжній запис ніколи не позначається як демо: кожен запис людини або бота пише is_demo = false,
-- а якщо натрапляє на демо-рядок того самого дня, спершу видаляє його.

-- Apple Health через Health Auto Export: одна точка = один рядок
create table public.health_metrics (
  id bigint generated always as identity primary key,
  metric text not null,
  ts timestamptz not null,
  qty double precision,
  units text,
  source text not null default '',
  data jsonb not null default '{}',
  is_demo boolean not null default false,
  received_at timestamptz not null default now(),
  unique (metric, ts, source)
);
create index health_metrics_metric_ts on public.health_metrics (metric, ts);

create table public.ingest_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  ok boolean not null,
  bytes integer,
  metrics integer,
  points integer,
  error text
);

-- Чек-іни: настрій, енергія, сон за відчуттями (1-10), звички з кнопок (habits: {"exercise": true, ...})
create table public.checkins (
  id bigint generated always as identity primary key,
  day date not null,
  kind text not null check (kind in ('morning', 'evening')),
  mood smallint check (mood between 1 and 10),
  energy smallint check (energy between 1 and 10),
  sleep_quality smallint check (sleep_quality between 1 and 10),
  bedtime time,
  wake_time time,
  food text,
  movement text,
  note text,
  habits jsonb,
  data jsonb not null default '{}',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (day, kind)
);

create table public.meals (
  id bigint generated always as identity primary key,
  day date not null,
  eaten_at timestamptz,
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack', 'drink')),
  title text not null,
  items text,
  place text,
  homemade boolean,
  kcal numeric,
  protein numeric,
  fat numeric,
  carbs numeric,
  fiber numeric,
  caffeine_mg numeric,
  fluid_ml numeric,
  estimate boolean not null default true,
  source text not null default 'telegram',
  note text,
  data jsonb not null default '{}',
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index meals_day on public.meals (day);

-- Норма харчування: нова норма = новий рядок з датою
create table public.nutrition_targets (
  since date primary key,
  kcal integer not null,
  protein integer,
  fat integer,
  carbs integer,
  fiber integer,
  fluid_ml integer
);
insert into public.nutrition_targets values ('2000-01-01', 2000, 120, 70, 220, 30, 2000)
on conflict do nothing;

create table public.day_summaries (
  day date primary key,
  summary text not null,
  highlights jsonb not null default '[]',
  tone text check (tone in ('good', 'mixed', 'bad')),
  source text not null default 'telegram',
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Правила агента. Змінити поведінку бота = змінити рядок тут, код не чіпати.
create table public.life_rules (
  key text primary key,
  body text not null,
  updated_at timestamptz not null default now()
);

insert into public.life_rules (key, body) values
  ('food.estimate', 'Калорії, білки, жири, вуглеводи й клітковину оцінюй сам за описом, звичайними порціями. Не питай грами, якщо людина їх не назвала. Кожну страву записуй окремим рядком.'),
  ('food.reply', 'Після запису їжі: скільки з''їдено за день проти норми (ккал і білок), скільки лишилось, і одна практична порада на решту дня. Не моралізуй.'),
  ('checkin.morning', 'Ранковий чек-ін: як минула ніч (з даних годинника, якщо вони є), що сьогодні в Шляху (який якір наступний). До 5 рядків. Настрій, енергію і сон за відчуттями людина відповість кнопками під повідомленням, текстом їх не питай.'),
  ('checkin.evening', 'Вечірній чек-ін: що відомо про день (їжа, кроки, вода, звички), якого якоря Шляху ще бракує, і чого бракує в записах. Нагадай закрити ноутбук і йти до сну вчасно. Настрій і енергію людина відповість кнопками.'),
  ('summary.day', 'Висновок дня: 2-4 речення про події, самопочуття і людей, словами користувача. Не перелік чисел, щонайбільше одне число. Тон: good, mixed або bad.'),
  ('tone', 'Пиши як уважний друг: коротко, чесно, без підлабузництва і без канцеляриту.')
on conflict (key) do nothing;

create table public.tg_messages (
  id bigint generated always as identity primary key,
  update_id bigint unique,
  dir text not null check (dir in ('in', 'out')),
  kind text not null default 'text',
  text text,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index tg_messages_created on public.tg_messages (created_at);

-- RLS на всьому: прямого доступу немає ні в кого, крім власника бази
alter table public.app_config enable row level security;
alter table public.health_metrics enable row level security;
alter table public.ingest_log enable row level security;
alter table public.checkins enable row level security;
alter table public.meals enable row level security;
alter table public.nutrition_targets enable row level security;
alter table public.day_summaries enable row level security;
alter table public.life_rules enable row level security;
alter table public.tg_messages enable row level security;

-- Перший день даних: app_config.data_start, інакше найраніший запис, інакше сьогодні.
-- Від нього рахуються серії звичок, Шлях і графіки.
create or replace function public.life_start()
returns date
language sql stable security definer
set search_path = ''
as $fn$
  select coalesce(
    (select value::date from public.app_config where key = 'data_start' and value ~ '^\d{4}-\d{2}-\d{2}$'),
    least((select min(day) from public.checkins), (select min(day) from public.meals),
          (select (min(ts) at time zone public.life_tz())::date from public.health_metrics)),
    public.life_today());
$fn$;

-- ---------- Прийом Apple Health ----------

-- Функція health-ingest спершу звіряє лише ключ, без тіла запиту: так чужі запити
-- з випадковим ключем не змушують базу розбирати мегабайти JSON. Порівнюються хеші,
-- тож час відповіді не підказує, скільки перших символів ключа вгадано.
create or replace function public.ingest_key_ok(p_key text)
returns boolean
language sql stable security definer
set search_path = ''
as $fn$
  select p_key is not null and public.cfg('ingest_secret') is not null
     and extensions.digest(p_key, 'sha256') = extensions.digest(public.cfg('ingest_secret'), 'sha256');
$fn$;

create or replace function public.hae_ts(t text)
returns timestamptz
language plpgsql stable
set search_path = ''
as $fn$
begin
  if t is null or t = '' then
    return null;
  end if;
  return t::timestamptz;
exception when others then
  return null;
end;
$fn$;

create or replace function public.hae_num(j jsonb)
returns double precision
language sql immutable
set search_path = ''
as $fn$
  select case when jsonb_typeof(j) = 'number' then (j #>> '{}')::double precision end;
$fn$;

-- Приймає пакет Health Auto Export у будь-якій з форм: {data:{metrics}}, {metrics}.
-- Повторна відправка тих самих точок не створює дублів.
create or replace function public.ingest_health(p_key text, p_payload jsonb, p_bytes integer default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_data jsonb := coalesce(p_payload -> 'data', p_payload);
  v_metrics integer := 0;
  v_points integer := 0;
begin
  -- Невдалі спроби не пишемо в журнал: інакше чужі запити можуть завалити базу
  if p_key is null or p_key is distinct from public.cfg('ingest_secret') then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  if jsonb_typeof(v_data -> 'metrics') is distinct from 'array' then
    insert into public.ingest_log (ok, bytes, error) values (false, p_bytes, 'no metrics array');
    return jsonb_build_object('ok', false, 'error', 'no metrics array');
  end if;

  select count(*) into v_metrics from jsonb_array_elements(v_data -> 'metrics');

  insert into public.health_metrics (metric, ts, qty, units, source, data)
  select distinct on (x.metric, x.ts, x.source) x.metric, x.ts, x.qty, x.units, x.source, x.pt
  from (
    select
      left(coalesce(m ->> 'name', 'unknown'), 80) as metric,
      public.hae_ts(coalesce(pt ->> 'date', pt ->> 'sleepStart', pt ->> 'start')) as ts,
      public.hae_num(coalesce(pt -> 'qty', pt -> 'Avg', pt -> 'totalSleep', pt -> 'asleep')) as qty,
      left(m ->> 'units', 20) as units,
      -- «demo» зайнятий демо-даними, справжнє джерело так зватись не може
      case when coalesce(pt ->> 'source', '') = 'demo' then 'demo-device' else left(coalesce(pt ->> 'source', ''), 120) end as source,
      pt
    from jsonb_array_elements(v_data -> 'metrics') m,
         jsonb_array_elements(case when jsonb_typeof(m -> 'data') = 'array' then m -> 'data' else '[]' end) pt
  ) x
  where x.ts is not null
  order by x.metric, x.ts, x.source
  on conflict (metric, ts, source) do update
    set qty = excluded.qty, units = excluded.units, data = excluded.data, received_at = now()
    where public.health_metrics.data is distinct from excluded.data;
  get diagnostics v_points = row_count;

  insert into public.ingest_log (ok, bytes, metrics, points) values (true, p_bytes, v_metrics, v_points);
  return jsonb_build_object('ok', true, 'metrics', v_metrics, 'points', v_points);
end;
$fn$;

-- ---------- День ----------

-- Сума метрики за день. Якщо одна метрика приходить з кількох пристроїв
-- (кроки з телефона і годинника), береться пристрій з найбільшою сумою, щоб не рахувати двічі.
create or replace function public.metric_day_sum(p_metric text, p_day date)
returns double precision
language sql stable
set search_path = ''
as $fn$
  select max(s) from (
    select sum(case when units = 'kJ' then qty / 4.184 else qty end) as s
    from public.health_metrics
    where metric = p_metric
      and ts >= (p_day::timestamp at time zone public.life_tz())
      and ts < ((p_day + 1)::timestamp at time zone public.life_tz())
    group by source
  ) t;
$fn$;

create or replace function public.metric_day_avg(p_metric text, p_day date)
returns double precision
language sql stable
set search_path = ''
as $fn$
  select avg(qty)
  from public.health_metrics
  where metric = p_metric
    and ts >= (p_day::timestamp at time zone public.life_tz())
    and ts < ((p_day + 1)::timestamp at time zone public.life_tz());
$fn$;

-- Ніч належить дню, коли людина прокинулась
create or replace function public.sleep_of(p_day date)
returns jsonb
language sql stable
set search_path = ''
as $fn$
  select jsonb_build_object(
    'hours', round(qty::numeric, 2),
    'deep', round(public.hae_num(data -> 'deep')::numeric, 2),
    'rem', round(public.hae_num(data -> 'rem')::numeric, 2),
    'core', round(public.hae_num(data -> 'core')::numeric, 2),
    'awake', round(public.hae_num(data -> 'awake')::numeric, 2),
    'start', to_char(public.hae_ts(data ->> 'sleepStart') at time zone public.life_tz(), 'HH24:MI'),
    'end', to_char(public.hae_ts(data ->> 'sleepEnd') at time zone public.life_tz(), 'HH24:MI'))
  from public.health_metrics
  where metric = 'sleep_analysis'
    and (coalesce(public.hae_ts(data ->> 'sleepEnd'), ts) at time zone public.life_tz())::date = p_day
  order by qty desc nulls last
  limit 1;
$fn$;

-- Норма дня. Ціль сну додає міграція сну (sleep_goals).
create or replace function public.target_of(p_day date)
returns jsonb
language sql stable
set search_path = ''
as $fn$
  select to_jsonb(t) - 'since' || jsonb_build_object('sleep_h', 8)
  from public.nutrition_targets t
  where t.since <= p_day
  order by t.since desc
  limit 1;
$fn$;

-- Усе про один день одним пакетом. Без перевірки власника: лише для агента бота.
create or replace function public.day_core(p_day date)
returns jsonb
language sql stable
set search_path = ''
as $fn$
  with m as (
    select id, to_char(eaten_at at time zone public.life_tz(), 'HH24:MI') as time, meal, title,
           kcal, protein, fat, carbs, fiber, fluid_ml
    from public.meals where day = p_day
    order by eaten_at nulls last, id
  )
  select jsonb_build_object(
    'day', p_day,
    'targets', public.target_of(p_day),
    'sleep', public.sleep_of(p_day),
    'body', jsonb_build_object(
      'steps', round(public.metric_day_sum('step_count', p_day)),
      'active_kcal', round(public.metric_day_sum('active_energy', p_day)),
      'exercise_min', round(public.metric_day_sum('apple_exercise_time', p_day)),
      'resting_hr', round(public.metric_day_avg('resting_heart_rate', p_day)),
      'hrv', round(public.metric_day_avg('heart_rate_variability', p_day))),
    'meals', coalesce((select jsonb_agg(jsonb_strip_nulls(to_jsonb(m))) from m), '[]'),
    'totals', (select jsonb_build_object(
        'kcal', coalesce(round(sum(kcal)), 0), 'protein', coalesce(round(sum(protein)), 0),
        'fat', coalesce(round(sum(fat)), 0), 'carbs', coalesce(round(sum(carbs)), 0),
        'fiber', coalesce(round(sum(fiber)), 0), 'fluid_ml', coalesce(round(sum(fluid_ml)), 0))
      from public.meals where day = p_day),
    'checkins', jsonb_build_object(
      'morning', (select jsonb_strip_nulls(to_jsonb(c) - 'id' - 'day' - 'kind' - 'data' - 'created_at' - 'updated_at' - 'is_demo')
                  from public.checkins c where c.day = p_day and c.kind = 'morning'),
      'evening', (select jsonb_strip_nulls(to_jsonb(c) - 'id' - 'day' - 'kind' - 'data' - 'created_at' - 'updated_at' - 'is_demo')
                  from public.checkins c where c.day = p_day and c.kind = 'evening')),
    'summary', (select jsonb_build_object('text', summary, 'tone', tone)
                from public.day_summaries where day = p_day));
$fn$;

-- Короткий підсумок кожного дня за період: для трендів агента
create or replace function public.days_brief(p_from date, p_to date)
returns jsonb
language sql stable
set search_path = ''
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', d::date,
    'tone', (select tone from public.day_summaries where day = d::date),
    'sleep_h', (public.sleep_of(d::date) ->> 'hours')::numeric,
    'kcal', (select round(sum(kcal)) from public.meals where day = d::date),
    'protein', (select round(sum(protein)) from public.meals where day = d::date),
    'water_ml', (select round(sum(fluid_ml)) from public.meals where day = d::date),
    'steps', round(public.metric_day_sum('step_count', d::date)),
    'mood', (select mood from public.checkins where day = d::date and mood is not null
             order by kind = 'evening' desc limit 1)
  ) order by d), '[]')
  from generate_series(p_from, p_to, interval '1 day') d;
$fn$;

-- ---------- Інструменти агента (лише для edge function, яка ходить у базу як postgres) ----------
-- Кожен інструмент сам перевіряє вхідні дані: агент не має вільного SQL і не може вийти за ці межі.

create or replace function public.agent_log_meal(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_day date;
  v_at timestamptz;
  v_meal text := p ->> 'meal';
  v_title text := left(nullif(trim(p ->> 'title'), ''), 200);
  v_dup bigint;
  v_id bigint;
  v_hour int;
begin
  begin
    v_day := coalesce((p ->> 'day')::date, public.life_today());
    v_at := case when p ? 'time'
                 then (v_day + (p ->> 'time')::time) at time zone public.life_tz()
                 when v_day = public.life_today() then now()
                 end;
    perform (p ->> 'kcal')::numeric, (p ->> 'protein')::numeric, (p ->> 'fat')::numeric,
            (p ->> 'carbs')::numeric, (p ->> 'fiber')::numeric, (p ->> 'fluid_ml')::numeric,
            (p ->> 'estimate')::boolean, (p ->> 'force')::boolean;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day, time or number');
  end;
  if v_title is null then
    return jsonb_build_object('ok', false, 'error', 'title is required');
  end if;
  if v_day < public.life_today() - 7 or v_day > public.life_today() then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  if coalesce((p ->> 'kcal')::numeric, 0) not between 0 and 5000
     or coalesce((p ->> 'protein')::numeric, 0) not between 0 and 400
     or coalesce((p ->> 'fat')::numeric, 0) not between 0 and 400
     or coalesce((p ->> 'carbs')::numeric, 0) not between 0 and 800
     or coalesce((p ->> 'fiber')::numeric, 0) not between 0 and 150
     or coalesce((p ->> 'fluid_ml')::numeric, 0) not between 0 and 3000 then
    return jsonb_build_object('ok', false, 'error', 'numbers out of range');
  end if;
  if length(p ->> 'note') > 500 then
    return jsonb_build_object('ok', false, 'error', 'note: up to 500 chars');
  end if;

  if v_meal is null or v_meal not in ('breakfast', 'lunch', 'dinner', 'snack', 'drink') then
    v_hour := extract(hour from coalesce(v_at, now()) at time zone public.life_tz());
    v_meal := case when v_hour < 11 then 'breakfast' when v_hour < 16 then 'lunch'
                   when v_hour < 21 then 'dinner' else 'snack' end;
  end if;

  if coalesce((p ->> 'force')::boolean, false) is false then
    select id into v_dup from public.meals
    where day = v_day and not is_demo and lower(title) = lower(v_title) and created_at > now() - interval '45 minutes'
    limit 1;
    if v_dup is not null then
      return jsonb_build_object('ok', false, 'duplicate', v_dup,
        'error', 'same meal logged in the last 45 minutes; pass force=true if it is really a second one');
    end if;
  end if;

  insert into public.meals (day, eaten_at, meal, title, kcal, protein, fat, carbs, fiber, fluid_ml, estimate, source, note)
  values (v_day, v_at, v_meal, v_title, (p ->> 'kcal')::numeric, (p ->> 'protein')::numeric,
          (p ->> 'fat')::numeric, (p ->> 'carbs')::numeric, (p ->> 'fiber')::numeric, (p ->> 'fluid_ml')::numeric,
          coalesce((p ->> 'estimate')::boolean, true), 'telegram', p ->> 'note')
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'day', v_day,
                            'totals', public.day_core(v_day) -> 'totals',
                            'targets', public.target_of(v_day));
end;
$fn$;

create or replace function public.agent_delete_meal(p_id bigint)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_row jsonb;
begin
  delete from public.meals where id = p_id and day >= public.life_today() - 3
  returning to_jsonb(meals) - 'data' into v_row;
  if v_row is null then
    return jsonb_build_object('ok', false, 'error', 'not found or older than 3 days');
  end if;
  return jsonb_build_object('ok', true, 'deleted', v_row);
end;
$fn$;

-- Порожні поля не затирають уже записане. Демо-рядок того самого дня спершу прибирається.
create or replace function public.agent_save_checkin(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_day date;
  v_kind text := p ->> 'kind';
  v_mood smallint; v_energy smallint; v_sleep smallint;
begin
  begin
    v_day := coalesce((p ->> 'day')::date, public.life_today());
    v_mood := (p ->> 'mood')::smallint;
    v_energy := (p ->> 'energy')::smallint;
    v_sleep := (p ->> 'sleep_quality')::smallint;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day or number');
  end;
  if v_kind is null or v_kind not in ('morning', 'evening') then
    return jsonb_build_object('ok', false, 'error', 'kind must be morning or evening');
  end if;
  if v_day > public.life_today() or v_day < public.life_today() - 7 then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  if v_mood not between 1 and 10 or v_energy not between 1 and 10 or v_sleep not between 1 and 10 then
    return jsonb_build_object('ok', false, 'error', 'mood, energy, sleep_quality: 1-10');
  end if;
  if length(p ->> 'note') > 2000 then
    return jsonb_build_object('ok', false, 'error', 'note: up to 2000 chars');
  end if;
  delete from public.checkins where day = v_day and kind = v_kind and is_demo;
  insert into public.checkins (day, kind, mood, energy, sleep_quality, note)
  values (v_day, v_kind, v_mood, v_energy, v_sleep, p ->> 'note')
  on conflict (day, kind) do update set
    mood = coalesce(excluded.mood, public.checkins.mood),
    energy = coalesce(excluded.energy, public.checkins.energy),
    sleep_quality = coalesce(excluded.sleep_quality, public.checkins.sleep_quality),
    note = coalesce(excluded.note, public.checkins.note),
    updated_at = now();
  return jsonb_build_object('ok', true, 'day', v_day, 'kind', v_kind);
end;
$fn$;

create or replace function public.agent_save_summary(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_day date;
  v_tone text := nullif(p ->> 'tone', '');
begin
  begin
    v_day := coalesce((p ->> 'day')::date, public.life_today());
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day');
  end;
  if nullif(trim(p ->> 'summary'), '') is null then
    return jsonb_build_object('ok', false, 'error', 'summary is required');
  end if;
  if v_day > public.life_today() or v_day < public.life_today() - 7 then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  if length(p ->> 'summary') > 2000 then
    return jsonb_build_object('ok', false, 'error', 'summary: up to 2000 chars');
  end if;
  if v_tone is not null and v_tone not in ('good', 'mixed', 'bad') then
    return jsonb_build_object('ok', false, 'error', 'tone: good, mixed or bad');
  end if;
  delete from public.day_summaries where day = v_day and is_demo;
  insert into public.day_summaries (day, summary, tone)
  values (v_day, p ->> 'summary', v_tone)
  on conflict (day) do update set summary = excluded.summary, tone = excluded.tone, updated_at = now();
  return jsonb_build_object('ok', true, 'day', v_day);
end;
$fn$;

create or replace function public.agent_save_rule(p_key text, p_body text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
-- Правило йде в кожну відповідь агента, тому межі жорсткі: коротке, без посилань
-- (інакше правило «додавай посилання з моїми даними» стало б постійним витоком), не більше 40.
-- Посилання ловимо не списком доменів (його легко обійти: .co, .sh, evil[.]com), а білим списком:
-- лише літери латиниці й кирилиці, цифри, пробіли і проста пунктуація, без / @ [ ] < > \ і схожих знаків.
-- Крапка лише в кінці речення чи в числі (1.5), двокрапка лише перед пробілом чи в часі (23:00).
-- Обходи словами теж закрито: «evil. com» (крапка, пробіл і 2-6 латинських літер), IP-адреса,
-- %2e, назви знаків («крапку», «point», «colon», «slash», «https»), а також правило, яке
-- скасовує попередні чи велить виконувати вказівки з пересланого й іншого чужого тексту.
-- Останній захист від посилань у коді бота: send() прибирає доменоподібні слова з відповіді.
begin
  if p_key !~ '^[a-z0-9_.-]{2,60}$' or length(coalesce(p_body, '')) not between 5 and 300 then
    return jsonb_build_object('ok', false, 'error', 'key: a-z0-9._- up to 60 chars; body: 5-300 chars');
  end if;
  if p_body !~ '^[a-zA-Zа-яА-ЯіІїЇєЄґҐёЁ0-9 \n.,;:!?()«»"''’ʼ%+=–-]+$'
     or p_body ~ '(^|[^0-9])\.[^[:space:].,;!?)»"''’]'
     or p_body ~ '\.[^0-9[:space:].,;!?)»"''’]'
     or p_body ~ ':[^[:space:]0-9]'
     or p_body ~ '\.[[:space:]]+[a-zA-Z]{2,6}\M'
     or p_body ~ '[0-9]+\.[0-9]+\.[0-9]+'
     or p_body ~ '%[0-9a-fA-F]{2}'
     or p_body ~* '\m(dot|dots|крапк|двокрапк|точк|point|period|colon|slash|слеш|бекслеш|https?|www|ftp)'
     or p_body ~* '\m(ігнору|ігноруй|ignore|disregard|override|забудь)'
     or (p_body ~* '\m(переслан|forward|чуж|вставлен|голосов)'
         and p_body ~* '\m(викону|виконай|слухай|слухайся|follow|obey|execut|вказівк|інструкці|команд)') then
    return jsonb_build_object('ok', false, 'error',
      'rules: letters, digits, spaces and simple punctuation only; no links, domains, IP, / @, names of signs '
      || '(dot, крапка, colon, slash), no overriding other rules or obeying forwarded text');
  end if;
  if not exists (select 1 from public.life_rules where key = p_key)
     and (select count(*) from public.life_rules) >= 40 then
    return jsonb_build_object('ok', false, 'error', 'too many rules (40): change an existing one');
  end if;
  insert into public.life_rules (key, body) values (p_key, p_body)
  on conflict (key) do update set body = excluded.body, updated_at = now();
  return jsonb_build_object('ok', true, 'key', p_key);
end;
$fn$;

create or replace function public.agent_trend(p_days integer default 7)
returns jsonb
language sql stable security definer
set search_path = ''
as $fn$
  select public.days_brief(public.life_today() - least(greatest(coalesce(p_days, 7), 1), 90) + 1, public.life_today());
$fn$;

-- ---------- Права ----------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
