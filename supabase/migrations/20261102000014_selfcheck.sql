-- LIFE starter: самоперевірка прав. Останній замок на випадок, коли функцію чи таблицю створила
-- не роль postgres (тоді права за замовчуванням з core.sql на неї не діють, і PUBLIC може її виконувати).
-- Запуск будь-коли: select public.security_selfcheck();  ok = true, коли anon у схемі public нічого не може.
-- Ця міграція сама падає, якщо щось уже відкрито: db push зупиниться з переліком.

create or replace function public.security_selfcheck()
returns jsonb
language sql stable
set search_path = ''
as $fn$
  with
  funcs as (
    select p.oid::regprocedure::text as name
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and pg_catalog.has_function_privilege('anon', p.oid, 'execute')
  ),
  rels as (
    select c.oid::regclass::text as name
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and (
        (c.relkind in ('r', 'v', 'm', 'f', 'p')
         and pg_catalog.has_table_privilege('anon', c.oid, 'select, insert, update, delete, truncate, references, trigger'))
        or (c.relkind = 'S' and pg_catalog.has_sequence_privilege('anon', c.oid, 'usage, select, update'))
      )
  ),
  no_rls as (
    select c.oid::regclass::text as name
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  )
  select jsonb_build_object(
    'ok', not exists (select 1 from funcs) and not exists (select 1 from rels),
    'anon_functions', coalesce((select jsonb_agg(name order by name) from funcs), '[]'::jsonb),
    'anon_tables', coalesce((select jsonb_agg(name order by name) from rels), '[]'::jsonb),
    -- довідково: таблиця без RLS сама не відкрита (прав у API-ролей немає), але це другий замок
    'tables_without_rls', coalesce((select jsonb_agg(name order by name) from no_rls), '[]'::jsonb),
    'fix', 'revoke all on function <назва>(<типи>) from public, anon; revoke all on <таблиця> from anon;'
  );
$fn$;

revoke all on function public.security_selfcheck() from public, anon, authenticated;

do $check$
declare
  r jsonb := public.security_selfcheck();
begin
  if not (r ->> 'ok')::boolean then
    raise exception 'LIFE: роль anon має доступ у схемі public: функції %, таблиці %. Закрий: %',
      r -> 'anon_functions', r -> 'anon_tables', r ->> 'fix';
  end if;
end;
$check$;
