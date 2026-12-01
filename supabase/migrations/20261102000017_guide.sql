-- LIFE starter: путівник установки в дашборді (розділ «Путівник», #guide).
-- setup_status() каже, які кроки установки вже зроблено, з того, що видно в базі; кроки, яких база не бачить
-- (GitHub, хуки від витоку, ментор, реєстрація в панелі Supabase), людина відмічає сама: setup_mark(key, done).
-- Обидві функції лише для власника. Секретів не віддають: лише «є / немає» і лічильники.

create or replace function public.setup_status()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_marks jsonb;
  v_self jsonb;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  begin
    v_marks := coalesce(public.cfg('guide_marks')::jsonb, '{}'::jsonb);
  exception when others then
    v_marks := '{}'::jsonb;
  end;
  if jsonb_typeof(v_marks) <> 'object' then
    v_marks := '{}'::jsonb;
  end if;
  v_self := public.security_selfcheck();
  return jsonb_build_object(
    'schema', true,
    'settings', jsonb_build_object(
      'name', coalesce(public.cfg('owner_name'), '') not in ('', 'друже'),
      'timezone', public.cfg('timezone'),
      'email', public.cfg('owner_email') is not null,
      'checkins', public.cfg('morning_checkin') is not null and public.cfg('evening_checkin') is not null),
    'targets', jsonb_build_object(
      'food', exists (select 1 from public.nutrition_targets),
      'sleep', exists (select 1 from public.sleep_goals),
      'body', exists (select 1 from public.body_goals)),
    'bot', jsonb_build_object(
      'functions_url', public.cfg('functions_url') is not null,
      'messages_in', (select count(*) from public.tg_messages where dir = 'in'),
      'last_in', (select max(created_at) from public.tg_messages where dir = 'in')),
    'watch', jsonb_build_object(
      'key', public.cfg('ingest_secret_sha256') is not null or public.cfg('ingest_secret') is not null,
      'ok_7d', (select count(*) from public.ingest_log where ok and at > now() - interval '7 days'),
      'last_ok', (select max(at) from public.ingest_log where ok)),
    'login', jsonb_build_object(
      'owner_uid', public.cfg('owner_uid') is not null,
      'owner_factor', public.cfg('owner_factor') is not null,
      'mfa_required', coalesce(public.cfg('require_mfa'), 'true') <> 'false',
      'locked', public.cfg('auth_lock') is not null),
    'selfcheck', coalesce((v_self ->> 'ok')::boolean, false),
    'demo', exists (select 1 from public.app_config where key = 'demo_loaded_at'),
    'own', jsonb_build_object(
      'meals', (select count(*) from public.meals where not is_demo),
      'checkins', (select count(*) from public.checkins where not is_demo),
      'notes', (select count(*) from public.notes where not is_demo),
      'diary', (select count(*) from public.diary where not is_demo),
      'weight', (select count(*) from public.health_metrics where not is_demo and metric = 'weight_body_mass')),
    'marks', v_marks);
end;
$fn$;
revoke all on function public.setup_status() from public, anon, authenticated;
grant execute on function public.setup_status() to authenticated;

-- Ручна позначка кроку, якого база не бачить. Лише ключі зі списку, лише true/false.
create or replace function public.setup_mark(p_key text, p_done boolean)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_marks jsonb;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_key is null or p_key not in ('privacy', 'github', 'hosting', 'signup_off', 'mentor', 'import', 'modules') then
    raise exception 'unknown step' using errcode = '22023';
  end if;
  begin
    v_marks := coalesce(public.cfg('guide_marks')::jsonb, '{}'::jsonb);
  exception when others then
    v_marks := '{}'::jsonb;
  end;
  if jsonb_typeof(v_marks) <> 'object' then
    v_marks := '{}'::jsonb;
  end if;
  if coalesce(p_done, false) then
    v_marks := v_marks || jsonb_build_object(p_key, to_char(now() at time zone public.life_tz(), 'YYYY-MM-DD'));
  else
    v_marks := v_marks - p_key;
  end if;
  insert into public.app_config (key, value) values ('guide_marks', v_marks::text)
  on conflict (key) do update set value = excluded.value;
  return v_marks;
end;
$fn$;
revoke all on function public.setup_mark(text, boolean) from public, anon, authenticated;
grant execute on function public.setup_mark(text, boolean) to authenticated;
