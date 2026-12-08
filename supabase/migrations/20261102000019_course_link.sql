-- LIFE starter: прогрес установки на платформі курсу (за бажанням).
-- Учень курсу бере код в уроці «Налаштування LIFE» і вставляє його в Путівник. Після цього база сама шле на платформу
-- лише стан кроків Путівника: ключ кроку і done / part / todo. Жодних даних LIFE: ні чисел, ні текстів, ні адрес.
-- Платформа нічого не читає з цієї бази і не має до неї ключа: обмін лише в один бік, звідси туди.
--
-- Коли шле: Путівник при відкритті передає стани, які порахував (course_push), і раз на добу розклад шле кроки,
-- які видно в базі без браузера (course_push_auto). Однаковий стан частіше ніж раз на 10 хвилин не шле.
-- Код лежить в app_config.course_token: він дає лише право записати прогрес цього учня, тож витік = фальшивий прогрес,
-- лікується новим кодом на платформі. app_config закритий RLS, читають лише функції нижче.
-- Вимкнути: «Відв'язати» в Путівнику (course_unlink): платформа стирає прогрес, код звідси видаляється.
-- Вручну те саме: select public.course_unlink();

create extension if not exists pg_net with schema extensions;

-- Ключі кроків, які взагалі можуть піти на платформу. Нічого поза цим списком функції не надсилають.
create or replace function public.course_step_keys()
returns text[]
language sql immutable
set search_path = ''
as $fn$
  select array['privacy', 'supabase', 'settings', 'bot', 'watch', 'hosting', 'login', 'demo', 'import', 'github', 'modules', 'mentor'];
$fn$;
revoke all on function public.course_step_keys() from public, anon, authenticated;

-- Адреса прийому. Для тесту власник може перевизначити app_config.course_url (лише https або локальна адреса).
create or replace function public.course_url()
returns text
language sql stable security definer
set search_path = ''
as $fn$
  select case
    when public.cfg('course_url') ~ '^https://[a-z0-9.-]+(:\d+)?/[A-Za-z0-9/_-]*$'
      or public.cfg('course_url') ~ '^http://(localhost|127\.0\.0\.1|host\.docker\.internal|host\.lima\.internal)(:\d+)?/[A-Za-z0-9/_-]*$'
    then public.cfg('course_url')
    else 'https://www.ux-ui-ua.com/learn/api/life-progress'
  end;
$fn$;
revoke all on function public.course_url() from public, anon, authenticated;

-- Відправка. Лише ключі зі списку і лише done / part / todo; решту відкидає мовчки.
create or replace function public.course_send(p_steps jsonb, p_force boolean default false)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_token text := public.cfg('course_token');
  v_steps jsonb := '{}'::jsonb;
  v_k text;
  v_v text;
  v_hash text;
  v_last timestamptz;
  v_req bigint;
begin
  if v_token is null or v_token !~ '^lp_[A-Za-z0-9_-]{43}$' then
    return jsonb_build_object('sent', false, 'reason', 'not_linked');
  end if;
  if jsonb_typeof(p_steps) = 'object' then
    foreach v_k in array public.course_step_keys() loop
      v_v := p_steps ->> v_k;
      if v_v in ('done', 'part', 'todo') then
        v_steps := v_steps || jsonb_build_object(v_k, v_v);
      end if;
    end loop;
  end if;
  if v_steps = '{}'::jsonb then
    return jsonb_build_object('sent', false, 'reason', 'empty');
  end if;

  v_hash := encode(extensions.digest(v_steps::text, 'sha256'), 'hex');
  begin
    v_last := public.cfg('course_last_at')::timestamptz;
  exception when others then
    v_last := null;
  end;
  -- платформа приймає не частіше ніж раз на 30 с; однаковий стан не шлемо частіше ніж раз на 10 хв
  if v_last is not null and not p_force
     and (v_last > now() - interval '30 seconds'
          or (public.cfg('course_last_hash') = v_hash and v_last > now() - interval '10 minutes')) then
    return jsonb_build_object('sent', false, 'reason', 'recent');
  end if;

  v_req := net.http_post(
    url := public.course_url(),
    body := jsonb_build_object('v', 1, 'steps', v_steps),
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token),
    timeout_milliseconds := 5000);

  insert into public.app_config (key, value) values
    ('course_last_at', now()::text), ('course_last_hash', v_hash), ('course_last_req', v_req::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return jsonb_build_object('sent', true);
end;
$fn$;
revoke all on function public.course_send(jsonb, boolean) from public, anon, authenticated;

-- Стан для Путівника: чи зв'язано, коли надіслано і що відповіла платформа (якщо pg_net ще пам'ятає відповідь).
create or replace function public.course_status()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_req bigint;
  v_code int;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if public.cfg('course_last_req') ~ '^\d{1,18}$' then
    v_req := public.cfg('course_last_req')::bigint;
    begin
      select r.status_code into v_code from net._http_response r where r.id = v_req;
    exception when others then
      v_code := null;
    end;
  end if;
  return jsonb_build_object(
    'linked', public.cfg('course_token') is not null,
    'last_at', public.cfg('course_last_at'),
    'last_code', v_code);
end;
$fn$;
revoke all on function public.course_status() from public, anon, authenticated;
grant execute on function public.course_status() to authenticated;

-- Зв'язати: код з уроку «Налаштування LIFE». Новий код замінює старий.
create or replace function public.course_link(p_token text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  p_token := btrim(coalesce(p_token, ''));
  if p_token !~ '^lp_[A-Za-z0-9_-]{43}$' then
    raise exception 'bad code' using errcode = '22023';
  end if;
  insert into public.app_config (key, value) values ('course_token', p_token)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  delete from public.app_config where key in ('course_last_at', 'course_last_hash', 'course_last_req');
  return public.course_status();
end;
$fn$;
revoke all on function public.course_link(text) from public, anon, authenticated;
grant execute on function public.course_link(text) to authenticated;

-- Відв'язати: просимо платформу стерти прогрес і забуваємо код.
create or replace function public.course_unlink()
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_token text := public.cfg('course_token');
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_token ~ '^lp_[A-Za-z0-9_-]{43}$' then
    perform net.http_post(
      url := public.course_url(),
      body := jsonb_build_object('v', 1, 'unlink', true),
      headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token),
      timeout_milliseconds := 5000);
  end if;
  delete from public.app_config where key in ('course_token', 'course_last_at', 'course_last_hash', 'course_last_req');
  return jsonb_build_object('linked', false);
end;
$fn$;
revoke all on function public.course_unlink() from public, anon, authenticated;
grant execute on function public.course_unlink() to authenticated;

-- Путівник передає стани, які порахував у браузері (там видно хостинг, реєстрацію і підключені розділи).
create or replace function public.course_push(p_steps jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return public.course_send(p_steps);
end;
$fn$;
revoke all on function public.course_push(jsonb) from public, anon, authenticated;
grant execute on function public.course_push(jsonb) to authenticated;

-- Раз на добу без браузера: лише кроки, які база бачить сама. Ті самі правила, що в Путівнику (guide.js).
-- Вхід, хостинг і розділи сюди не входять: їхній стан видно лише в браузері, платформа лишає останній надісланий.
create or replace function public.course_push_auto()
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_marks jsonb;
  v_own bigint;
  v_settings boolean;
begin
  if public.cfg('course_token') is null then
    return jsonb_build_object('sent', false, 'reason', 'not_linked');
  end if;
  begin
    v_marks := coalesce(public.cfg('guide_marks')::jsonb, '{}'::jsonb);
  exception when others then
    v_marks := '{}'::jsonb;
  end;
  if jsonb_typeof(v_marks) <> 'object' then
    v_marks := '{}'::jsonb;
  end if;
  v_settings := coalesce(public.cfg('owner_name'), '') not in ('', 'друже')
    and public.cfg('owner_email') is not null
    and public.cfg('morning_checkin') is not null and public.cfg('evening_checkin') is not null
    and exists (select 1 from public.nutrition_targets) and exists (select 1 from public.sleep_goals);
  v_own := (select count(*) from public.meals where not is_demo) + (select count(*) from public.checkins where not is_demo)
    + (select count(*) from public.notes where not is_demo) + (select count(*) from public.diary where not is_demo)
    + (select count(*) from public.health_metrics where not is_demo and metric = 'weight_body_mass');
  return public.course_send(jsonb_build_object(
    'supabase', case when coalesce((public.security_selfcheck() ->> 'ok')::boolean, false) then 'done' else 'part' end,
    'settings', case when v_settings then 'done' else 'part' end,
    'bot', case
      when public.cfg('functions_url') is not null and exists (select 1 from public.tg_messages where dir = 'in') then 'done'
      when public.cfg('functions_url') is not null then 'part' else 'todo' end,
    'watch', case
      when exists (select 1 from public.ingest_log where ok and at > now() - interval '7 days') then 'done'
      when public.cfg('ingest_secret_sha256') is not null or public.cfg('ingest_secret') is not null then 'part' else 'todo' end,
    'demo', case when exists (select 1 from public.app_config where key = 'demo_loaded_at') then 'todo' else 'done' end,
    'import', case when v_marks ? 'import' then 'done' when v_own > 0 then 'part' else 'todo' end,
    'privacy', case when v_marks ? 'privacy' then 'done' else 'todo' end,
    'github', case when v_marks ? 'github' then 'done' else 'todo' end,
    'mentor', case when v_marks ? 'mentor' then 'done' else 'todo' end));
end;
$fn$;
revoke all on function public.course_push_auto() from public, anon, authenticated;

-- Раз на добу о 05:23 UTC. Без зв'язаного коду функція одразу виходить.
select cron.schedule('life-course', '23 5 * * *', 'select public.course_push_auto()');
