-- LIFE starter: сторож другого фактора і остаточна is_owner() (02.12.2026).
--
-- Навіщо. GoTrue на безкоштовному плані не блокує фактор після невдалих кодів: ліміт лише на адресу
-- (15 запитів на хвилину), один challenge живе 5 хвилин і витримує близько 100 спроб, невдала спроба
-- не лишає сліду. Хто має доступ до пошти власника (сесія aal1 з листа), може перебирати код TOTP:
-- шанс близько 0,03% на один challenge. Тому журнал challenge ведемо у своїй таблиці, рахуємо
-- непідтверджені за добу, попереджаємо в Telegram і блокуємо вхід, коли їх забагато.
--
-- Як працює:
-- - тригери на auth.mfa_challenges пишуть кожен challenge власника в public.auth_challenges
--   і позначають підтверджені (свій журнал, бо GoTrue стирає прострочені challenge сам);
-- - непідтверджених за добу (з моменту останнього розблокування) не менше auth_warn_at (3):
--   раз на добу попередження в Telegram; не менше auth_lock_at (10): ключ auth_lock в app_config,
--   auth_guard_ok() дає false, is_owner() не пускає нікого, бот пише про блокування;
-- - розблокувати лише з панелі Supabase (SQL Editor): select public.auth_unlock();
--   знімає блокування і закриває всі сесії власника (вхід заново листом і кодом);
-- - owner_factor в app_config (id фактора TOTP, кілька через кому): сесія має бути піднята саме
--   цим фактором. Чужий фактор, доданий до акаунта, не пускає.
-- Числа: auth_warn_at, auth_lock_at в app_config ('off' вимикає блокування, лишається журнал
-- і попередження). Одна одруківка в коді = один непідтверджений challenge.
--
-- Перенесення в іншу систему: розділи 1-3 самодостатні (потрібні лише public.app_config з key/value
-- і функція public.cfg). Розділ 4 (сповіщення) і 5 (is_owner) під цей стартер: деінде заміни
-- auth_guard_notify() на свій канал і допиши `and public.auth_guard_ok()` у свою перевірку власника.

-- ---------- 1. Журнал ----------

create table if not exists public.auth_challenges (
  id uuid primary key,              -- auth.mfa_challenges.id
  factor_id uuid,
  user_id uuid,
  ip text,
  created_at timestamptz not null default now(),
  verified_at timestamptz
);
create index if not exists auth_challenges_created on public.auth_challenges (created_at);
alter table public.auth_challenges enable row level security;
revoke all on public.auth_challenges from public, anon, authenticated;

insert into public.app_config (key, value) values ('auth_warn_at', '3'), ('auth_lock_at', '10')
on conflict (key) do nothing;

-- Власник: owner_uid, а до кроку 6 налаштування акаунт з поштою owner_email
create or replace function public.auth_owner_uid()
returns uuid
language sql stable security definer
set search_path = ''
as $fn$
  select coalesce(
    (select u.id from auth.users u where u.id::text = (select value from public.app_config where key = 'owner_uid')),
    (select u.id from auth.users u
     where lower(u.email) = lower((select value from public.app_config where key = 'owner_email')) limit 1));
$fn$;
revoke all on function public.auth_owner_uid() from public, anon, authenticated;

-- Скільки непідтверджених challenge власника за добу, не раніше останнього розблокування
create or replace function public.auth_unverified(p_except uuid default null)
returns integer
language sql stable security definer
set search_path = ''
as $fn$
  select count(*)::int from public.auth_challenges c
  where c.verified_at is null
    and (c.id is distinct from p_except)
    and c.user_id is not distinct from public.auth_owner_uid()
    and c.created_at >= greatest(now() - interval '24 hours',
          coalesce((select value::timestamptz from public.app_config
                    where key = 'auth_unlocked_at' and value ~ '^\d{4}-\d\d-\d\d'), '-infinity'::timestamptz));
$fn$;
revoke all on function public.auth_unverified(uuid) from public, anon, authenticated;

-- ---------- 2. Блокування ----------

create or replace function public.auth_guard_ok()
returns boolean
language sql stable security definer
set search_path = ''
as $fn$
  select not exists (select 1 from public.app_config where key = 'auth_lock');
$fn$;
revoke all on function public.auth_guard_ok() from public, anon, authenticated;

-- Лише з панелі Supabase (postgres) чи ключем service_role. Знімає блокування, обнуляє лічильник
-- і закриває всі сесії власника: якщо код таки підібрали, чужа сесія теж зникає.
create or replace function public.auth_unlock()
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_uid uuid := public.auth_owner_uid();
  v_closed int := 0;
begin
  delete from public.app_config where key in ('auth_lock', 'auth_warned_at');
  insert into public.app_config (key, value) values ('auth_unlocked_at', now()::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();
  if v_uid is not null then
    with d as (delete from auth.sessions where user_id = v_uid returning 1)
    select count(*) into v_closed from d;
  end if;
  return jsonb_build_object('ok', true, 'sessions_closed', v_closed);
end;
$fn$;
revoke all on function public.auth_unlock() from public, anon, authenticated;
grant execute on function public.auth_unlock() to service_role;

-- Стан для людини: select public.auth_status();
create or replace function public.auth_status()
returns jsonb
language sql stable security definer
set search_path = ''
as $fn$
  select jsonb_build_object(
    'locked', (select value from public.app_config where key = 'auth_lock'),
    'unverified_24h', public.auth_unverified(),
    'warn_at', public.cfg('auth_warn_at'),
    'lock_at', public.cfg('auth_lock_at'),
    'owner_factor', public.cfg('owner_factor') is not null,
    'last', (select coalesce(jsonb_agg(jsonb_build_object('at', c.created_at, 'ok', c.verified_at is not null, 'ip', c.ip)
                                       order by c.created_at desc), '[]')
             from (select * from public.auth_challenges order by created_at desc limit 10) c));
$fn$;
revoke all on function public.auth_status() from public, anon, authenticated;

-- ---------- 3. Тригери на auth.mfa_challenges ----------
-- Тригер ніколи не ламає вхід: будь-яка помилка лише попередження в журналі бази.

create or replace function public.auth_challenge_logged()
returns trigger
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_uid uuid;
  v_n int;
  v_warn int;
  v_lock int;
begin
  begin
    select f.user_id into v_uid from auth.mfa_factors f where f.id = new.factor_id;
    insert into public.auth_challenges (id, factor_id, user_id, ip, created_at)
    values (new.id, new.factor_id, v_uid, host(new.ip_address), coalesce(new.created_at, now()))
    on conflict (id) do nothing;
    delete from public.auth_challenges where created_at < now() - interval '90 days';

    if v_uid is distinct from public.auth_owner_uid() then
      return null;
    end if;
    -- Рахуємо попередні: щойно створений challenge ще ніхто не встиг підтвердити
    v_n := public.auth_unverified(new.id);
    v_warn := case when public.cfg('auth_warn_at') ~ '^\d{1,4}$' then public.cfg('auth_warn_at')::int else 3 end;
    v_lock := case when public.cfg('auth_lock_at') ~ '^\d{1,4}$' then public.cfg('auth_lock_at')::int
                   when public.cfg('auth_lock_at') = 'off' then null else 10 end;

    if v_lock is not null and v_n >= v_lock then
      if public.auth_guard_ok() then
        insert into public.app_config (key, value) values ('auth_lock', now()::text || ', unverified ' || v_n)
        on conflict (key) do nothing;
        perform public.auth_guard_notify('lock', v_n);
      end if;
    elsif v_n >= v_warn
          and coalesce((select updated_at from public.app_config where key = 'auth_warned_at'), '-infinity') < now() - interval '24 hours' then
      insert into public.app_config (key, value) values ('auth_warned_at', now()::text)
      on conflict (key) do update set value = excluded.value, updated_at = now();
      perform public.auth_guard_notify('warn', v_n);
    end if;
  exception when others then
    raise warning 'auth guard (insert): %', sqlerrm;
  end;
  return null;
end;
$fn$;
revoke all on function public.auth_challenge_logged() from public, anon, authenticated;

create or replace function public.auth_challenge_verified()
returns trigger
language plpgsql security definer
set search_path = ''
as $fn$
begin
  begin
    update public.auth_challenges set verified_at = new.verified_at where id = new.id and verified_at is null;
  exception when others then
    raise warning 'auth guard (verify): %', sqlerrm;
  end;
  return null;
end;
$fn$;
revoke all on function public.auth_challenge_verified() from public, anon, authenticated;

drop trigger if exists life_auth_challenge_logged on auth.mfa_challenges;
create trigger life_auth_challenge_logged
  after insert on auth.mfa_challenges
  for each row execute function public.auth_challenge_logged();

drop trigger if exists life_auth_challenge_verified on auth.mfa_challenges;
create trigger life_auth_challenge_verified
  after update of verified_at on auth.mfa_challenges
  for each row when (new.verified_at is not null) execute function public.auth_challenge_verified();

-- ---------- 4. Сповіщення в Telegram (під цей стартер) ----------
-- Текст пише функція telegram сама, сюди йдуть лише вид і число. Без functions_url мовчить.
create or replace function public.auth_guard_notify(p_kind text, p_n integer)
returns void
language plpgsql security definer
set search_path = ''
as $fn$
begin
  if public.cfg('functions_url') is null then
    return;
  end if;
  perform net.http_post(
    url := public.cfg('functions_url') || '/telegram',
    body := jsonb_build_object('event', 'auth', 'kind', p_kind, 'n', p_n),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-life-key', public.cfg('cron_secret')),
    timeout_milliseconds := 5000);
exception when others then
  raise warning 'auth guard (notify): %', sqlerrm;
end;
$fn$;
revoke all on function public.auth_guard_notify(text, integer) from public, anon, authenticated;

-- ---------- 5. is_owner() ----------
-- Власник: пошта з app_config.owner_email, не анонімний вхід.
-- Другий фактор (aal2) обов'язковий за замовчуванням: вимикає лише явне require_mfa = 'false'
-- (зниклий рядок більше не відкриває вхід листом без коду). Сесія має бути піднята до aal2
-- на сервері (auth.sessions.aal), а якщо задано owner_factor, то саме цим фактором.
-- owner_uid прив'язує до одного акаунта.
-- login_methods: дозволений список способів входу з токена (amr). Сесія проходить, лише коли
-- кожен її спосіб є в списку, і хоча б один з них не totp (сам код без першого кроку не вхід).
-- Сесія жива (вийшов = доступ закрито одразу), не старша за session_max_days (7) і без дій
-- не довше за session_idle_hours (72): вкрадений refresh-токен не живе вічно.
-- Сторож коду: поки стоїть auth_lock, не пускає нікого.
create or replace function public.is_owner()
returns boolean
language sql stable security definer
set search_path = ''
as $fn$
  with c as (
    select
      lower(btrim(coalesce((select value from public.app_config where key = 'require_mfa'), 'true'))) <> 'false' as mfa,
      nullif(replace((select value from public.app_config where key = 'owner_factor'), ' ', ''), '') as factors,
      coalesce((select value::int from public.app_config where key = 'session_max_days' and value ~ '^\d{1,3}$'), 7) as max_days,
      coalesce((select value::int from public.app_config where key = 'session_idle_hours' and value ~ '^\d{1,4}$'), 72) as idle_hours
  ), amr as (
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
    and (not c.mfa or auth.jwt() ->> 'aal' = 'aal2')
    and ((select value from public.app_config where key = 'owner_uid') is null
         or auth.uid()::text = (select value from public.app_config where key = 'owner_uid'))
    and exists (select 1 from auth.sessions s
                where s.id::text = auth.jwt() ->> 'session_id' and s.user_id = auth.uid()
                  and (s.not_after is null or s.not_after > now())
                  and s.created_at > now() - make_interval(days => c.max_days)
                  and greatest(s.refreshed_at at time zone 'UTC', s.updated_at, s.created_at)
                      > now() - make_interval(hours => c.idle_hours)
                  and (not c.mfa
                       or (s.aal::text = 'aal2'
                           and (c.factors is null or s.factor_id::text = any(string_to_array(c.factors, ','))))))
    and public.auth_guard_ok()
    and exists (select 1 from amr where method <> 'totp')
    and not exists (select 1 from amr where method not in (select method from allowed)),
    false)
  from c;
$fn$;
revoke all on function public.is_owner() from public, anon, authenticated;
