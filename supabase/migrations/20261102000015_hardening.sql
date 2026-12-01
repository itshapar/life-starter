-- LIFE starter: посилення безпеки (02.12.2026). Для нових копій іде одразу після ядра,
-- уже встановлені отримують його тим самим `db push` після оновлення стартера.
-- Що робить:
-- 1. Забирає в anon і authenticated доступ до схеми extensions (функції pgcrypto тощо).
-- 2. cron_secret переносить у Vault (зашифровано ключем поза базою, у дамп public не потрапляє).
-- 3. Ключ прийому Health Auto Export у базі лише як sha256: новий ключ дає ingest_key_new() один раз.
-- 4. Ширший фільтр agent_save_rule проти правил «виконуй переслане».
-- is_owner() з другим фактором за замовчуванням, віком сесії і сторожем коду: 20261102000016_auth_guard.sql.

-- ---------- 1. Схема extensions ----------
-- Функції дашборда й бота SECURITY DEFINER від postgres, їм це право не потрібне.
-- Схему net (pg_net) так не закрити: її права видав supabase_admin. Тому правило стартера:
-- жодна роль, крім postgres і service_role, не отримує сирого SQL (агенту бота теж не давати).
revoke usage on schema extensions from anon, authenticated;

-- ---------- 2. cron_secret у Vault ----------
-- Якщо Vault недоступний, ключ лишається в app_config, і все працює як раніше (cfg читає обидва місця).
do $do$
begin
  if exists (select 1 from public.app_config where key = 'cron_secret') then
    if not exists (select 1 from vault.secrets where name = 'cron_secret') then
      perform vault.create_secret((select value from public.app_config where key = 'cron_secret'),
                                  'cron_secret', 'LIFE: ключ розкладу для функції telegram');
    end if;
    delete from public.app_config where key = 'cron_secret';
  end if;
exception when others then
  raise notice 'Vault недоступний (%): cron_secret лишається в app_config', sqlerrm;
end
$do$;

-- Назви *_secret спершу з Vault. Розклад і бот далі кличуть cfg('cron_secret') без змін.
create or replace function public.cfg(p_key text)
returns text
language sql stable security definer
set search_path = ''
as $fn$
  select coalesce(
    case when p_key like '%\_secret' then (select decrypted_secret from vault.decrypted_secrets where name = p_key limit 1) end,
    (select value from public.app_config where key = p_key));
$fn$;
revoke all on function public.cfg(text) from public, anon, authenticated, service_role;

-- ---------- 3. Ключ прийому лише хешем ----------
-- Уже встановлена копія: хеш з наявного ключа, телефон перенастроювати не треба.
insert into public.app_config (key, value)
select 'ingest_secret_sha256', encode(extensions.digest(value, 'sha256'), 'hex')
from public.app_config where key = 'ingest_secret'
on conflict (key) do nothing;
delete from public.app_config where key = 'ingest_secret';

-- Новий ключ: select public.ingest_key_new();  Показується один раз, у базі лишається лише sha256.
-- Старий ключ перестає діяти одразу (health-ingest перечитує хеш не рідше ніж раз на 30 с).
create or replace function public.ingest_key_new()
returns text
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_key text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.app_config (key, value) values ('ingest_secret_sha256', encode(extensions.digest(v_key, 'sha256'), 'hex'))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return v_key;
end;
$fn$;
revoke all on function public.ingest_key_new() from public, anon, authenticated, service_role;

-- Функція health-ingest звіряє хеш сама і хибних ключів у базу не шле; тут другий замок.
create or replace function public.ingest_key_ok(p_key text)
returns boolean
language sql stable security definer
set search_path = ''
as $fn$
  select p_key is not null and public.cfg('ingest_secret_sha256') is not null
     and encode(extensions.digest(p_key, 'sha256'), 'hex') = public.cfg('ingest_secret_sha256');
$fn$;
revoke all on function public.ingest_key_ok(text) from public, anon, authenticated;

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
  if not public.ingest_key_ok(p_key) then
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
revoke all on function public.ingest_health(text, jsonb, integer) from public, anon, authenticated;

-- ---------- 4. Фільтр правил ----------
-- Правило агент зберігає лише кнопкою «Так» від людини (telegram/index.ts), фільтр тут другий шар.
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
     or (p_body ~* '\m(переслан|пересила|пересил|forward|чуж|інш\w*\s+люд|сторонн|вставлен|голосов|лист|email)'
         and p_body ~* '\m(викону|виконай|слухай|слухайся|follow|obey|execut|вказівк|інструкці|команд|прохан)') then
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
revoke all on function public.agent_save_rule(text, text) from public, anon, authenticated;
