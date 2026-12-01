-- LIFE starter: ранковий і вечірній чек-іни і підсумок тижня за розкладом.
-- pg_cron раз на 5 хвилин викликає life_tick(), а та, коли настає час чек-іну
-- (app_config morning_checkin / evening_checkin за часовим поясом timezone),
-- один раз на день будить функцію telegram, і агент сам пише повідомлення.
-- Підсумок тижня: app_config weekly_summary = '<день тижня 1-7> <ГГ:ХХ>' (7 = неділя), порожньо = вимкнено.
-- Раз на день прибирає переписку з ботом, старшу за app_config tg_keep_days (30 днів):
-- агенту потрібні лише останні 36 годин, а там розшифровки голосових і переслане.
-- Тоді ж прибирає журнал pg_cron (cron.job_run_details) старший за 7 днів.
-- Потрібен app_config.functions_url = https://<ref>.supabase.co/functions/v1 (ставить налаштування).

create extension if not exists pg_cron;
-- pg_net у схему extensions (його функції однаково в net): так не скаржаться Advisors.
create extension if not exists pg_net with schema extensions;

insert into public.app_config (key, value) values ('weekly_summary', '7 19:00'), ('tg_keep_days', '30')
on conflict (key) do nothing;

create or replace function public.life_tick()
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_now timestamp := now() at time zone public.life_tz();
  v_today text := v_now::date::text;
  v_url text := public.cfg('functions_url');
  v_kind text;
  v_at time;
  v_sent text[] := '{}';
  v_week text[];
  v_keep int := case when public.cfg('tg_keep_days') ~ '^\d{1,4}$' then greatest(public.cfg('tg_keep_days')::int, 2) else 30 end;
  v_cleaned int := 0;
begin
  if public.cfg('last_tg_cleanup') is distinct from v_today then
    insert into public.app_config (key, value) values ('last_tg_cleanup', v_today)
    on conflict (key) do update set value = excluded.value, updated_at = now();
    with d as (delete from public.tg_messages where created_at < now() - make_interval(days => v_keep) returning 1)
    select count(*) into v_cleaned from d;
    -- журнал pg_cron росте на 288 рядків на день; тижня досить, щоб розібрати збій
    begin
      delete from cron.job_run_details where end_time < now() - interval '7 days';
    exception when others then
      null; -- без права на журнал чек-іни однаково йдуть
    end;
  end if;

  if v_url is null then
    return jsonb_build_object('ok', false, 'error', 'functions_url is not set', 'cleaned', v_cleaned);
  end if;

  foreach v_kind in array array['morning', 'evening'] loop
    v_at := public.cfg(v_kind || '_checkin')::time;
    -- вікно 60 хвилин: якщо cron пропустив тік, чек-ін однаково піде
    if v_at is not null
       and v_now >= v_now::date + v_at and v_now < v_now::date + v_at + interval '60 minutes'
       and public.cfg('last_' || v_kind || '_checkin') is distinct from v_today then
      insert into public.app_config (key, value) values ('last_' || v_kind || '_checkin', v_today)
      on conflict (key) do update set value = excluded.value, updated_at = now();
      perform net.http_post(
        url := v_url || '/telegram',
        body := jsonb_build_object('event', 'checkin', 'kind', v_kind),
        headers := jsonb_build_object('Content-Type', 'application/json',
                                      'x-life-key', public.cfg('cron_secret')),
        timeout_milliseconds := 5000);
      v_sent := array_append(v_sent, v_kind);
    end if;
  end loop;

  v_week := regexp_match(coalesce(public.cfg('weekly_summary'), ''), '^([1-7]) ([0-2]\d:[0-5]\d)$');
  if v_week is not null
     and extract(isodow from v_now)::text = v_week[1]
     and v_now >= v_now::date + v_week[2]::time and v_now < v_now::date + v_week[2]::time + interval '60 minutes'
     and public.cfg('last_weekly_summary') is distinct from v_today then
    insert into public.app_config (key, value) values ('last_weekly_summary', v_today)
    on conflict (key) do update set value = excluded.value, updated_at = now();
    perform net.http_post(
      url := v_url || '/telegram',
      body := jsonb_build_object('event', 'weekly'),
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'x-life-key', public.cfg('cron_secret')),
      timeout_milliseconds := 5000);
    v_sent := array_append(v_sent, 'weekly');
  end if;

  return jsonb_build_object('ok', true, 'sent', v_sent, 'cleaned', v_cleaned);
end;
$fn$;

revoke all on function public.life_tick() from public, anon, authenticated;

select cron.schedule('life-tick', '*/5 * * * *', 'select public.life_tick()');
