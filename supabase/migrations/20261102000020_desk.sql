-- LIFE starter: окремий ключ для настільного екрана ESP32 (тека desk/, за бажанням).
-- Екран бере той самий знімок дня, що й віджет Mac (відбій, минула ніч, їжа проти норми, лише числа), але своїм ключем:
-- засвічений ключ плати не відкриває нічого, крім цього знімка, і не зачіпає віджет. У базі лише sha256.
--   select public.desk_key_new();   -- новий ключ показується один раз, старий перестає діяти (у функції за 30 с)
-- Вимкнути екран: delete from public.app_config where key = 'desk_key_sha256';
-- Функція та сама, widget-feed: вона звіряє ключ з обома хешами і кличе widget_feed або desk_feed.
-- Знімок винесено в day_feed() без ключа і закрито для всіх ролей: його кличуть лише дві функції нижче.

create or replace function public.day_feed()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_day date := public.life_today();
  v_t jsonb := public.target_of(v_day);
  v_bed time;
  v_sleep jsonb := public.sleep_of(v_day);
  v_night jsonb;
  v_food jsonb;
  v_late int;
begin
  select g.bedtime into v_bed from public.sleep_goals g where g.since <= v_day order by g.since desc limit 1;

  if v_sleep is not null then
    -- запізнення відбою в хвилинах відносно цілі; ніч після півночі рахується як «пізніше»
    if v_sleep ->> 'start' is not null and v_bed is not null then
      v_late := ((extract(epoch from ((v_sleep ->> 'start')::time - v_bed)) / 60)::int + 720 + 1440) % 1440 - 720;
    end if;
    v_night := jsonb_build_object(
      'status', 'arrived',
      'start', v_sleep ->> 'start', 'end', v_sleep ->> 'end',
      'hours', (v_sleep ->> 'hours')::numeric,
      'deep', round(coalesce((v_sleep ->> 'deep')::numeric, 0) * 60),
      'rem', round(coalesce((v_sleep ->> 'rem')::numeric, 0) * 60),
      'awake', round(coalesce((v_sleep ->> 'awake')::numeric, 0) * 60),
      'late', v_late);
  else
    v_night := jsonb_build_object('status', public.health_night_status(v_day) ->> 'status');
  end if;

  select jsonb_build_object(
           'kcal', coalesce(round(sum(m.kcal)), 0), 'p', coalesce(round(sum(m.protein)), 0),
           'f', coalesce(round(sum(m.fat)), 0), 'c', coalesce(round(sum(m.carbs)), 0),
           'fib', coalesce(round(sum(m.fiber)), 0), 'water', coalesce(round(sum(m.fluid_ml)), 0),
           'meals', count(*) filter (where m.meal is distinct from 'drink'))
    into v_food
  from public.meals m where m.day = v_day;

  v_food := v_food || jsonb_build_object(
    'kcal_t', (v_t ->> 'kcal')::int, 'p_t', (v_t ->> 'protein')::int, 'f_t', (v_t ->> 'fat')::int,
    'c_t', (v_t ->> 'carbs')::int, 'fib_t', (v_t ->> 'fiber')::int, 'water_t', (v_t ->> 'fluid_ml')::int);

  return jsonb_build_object(
    'ok', true,
    'at', to_char(now() at time zone public.life_tz(), 'HH24:MI'),
    'bed', to_char(coalesce(v_bed, time '23:00'), 'HH24:MI'),
    'sleep', v_night,
    'food', v_food);
end;
$fn$;
revoke all on function public.day_feed() from public, anon, authenticated, service_role;

create or replace function public.desk_key_new()
returns text
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_key text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.app_config (key, value) values ('desk_key_sha256', encode(extensions.digest(v_key, 'sha256'), 'hex'))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return v_key;
end;
$fn$;
revoke all on function public.desk_key_new() from public, anon, authenticated, service_role;

-- Віджет Mac: той самий результат, що й у 18_widget, знімок тепер з day_feed(). Ключ звіряє і функція widget-feed, і тут.
create or replace function public.widget_feed(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_h text := public.cfg('widget_key_sha256');
begin
  if p_key is null or v_h is null or encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_h then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  return public.day_feed();
end;
$fn$;
revoke all on function public.widget_feed(text) from public, anon, authenticated;

-- Настільний екран: той самий знімок, свій ключ.
create or replace function public.desk_feed(p_key text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_h text := public.cfg('desk_key_sha256');
begin
  if p_key is null or v_h is null or encode(extensions.digest(p_key, 'sha256'), 'hex') <> v_h then
    return jsonb_build_object('ok', false, 'error', 'unauthorized');
  end if;
  return public.day_feed();
end;
$fn$;
revoke all on function public.desk_feed(text) from public, anon, authenticated;
