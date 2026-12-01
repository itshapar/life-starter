-- LIFE starter: «Щоденник» і пошук по нотатках і щоденнику.
-- Записи пише людина в дашборді (diary_add) або бот, коли людина розповідає про день (agent_add_diary).
-- Перед записом бот читає, що вже є за цей день, і доповнює (append), а не дублює.

create table public.diary (
  id bigint generated always as identity primary key,
  entry_date date not null,
  title text,
  body text not null,
  tags text[] not null default '{}',
  mood text,
  origin text not null default 'life' check (origin in ('life', 'telegram', 'import')),
  data jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index diary_date on public.diary (entry_date desc);
alter table public.diary enable row level security;

create or replace function public.diary_list()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', d.id, 'date', d.entry_date, 'title', d.title,
        'excerpt', left(regexp_replace(coalesce(d.body, ''), '\s+', ' ', 'g'), 280),
        'words', coalesce(array_length(regexp_split_to_array(trim(coalesce(d.body, '')), '\s+'), 1), 0),
        'tags', d.tags, 'mood', d.mood, 'url', null, 'origin', d.origin, 'sync', 'synced', 'demo', d.is_demo)
      order by d.entry_date desc, d.id desc)
    from public.diary d), '[]'::jsonb);
end;
$fn$;

create or replace function public.diary_get(p_id bigint)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return (select jsonb_build_object('id', d.id, 'date', d.entry_date, 'title', d.title, 'body', d.body,
      'tags', d.tags, 'mood', d.mood, 'url', null, 'origin', d.origin, 'sync', 'synced')
    from public.diary d where d.id = p_id);
end;
$fn$;

create or replace function public.diary_add(p_title text, p_body text, p_date date default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_day date := coalesce(p_date, v_today);
  v_id bigint;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if coalesce(trim(p_body), '') = '' then
    raise exception 'empty' using errcode = '22023';
  end if;
  if length(p_body) > 50000 or length(p_title) > 200 then
    raise exception 'too long: body 50000, title 200' using errcode = '22023';
  end if;
  if v_day > v_today or v_day < v_today - 366 then
    raise exception 'bad date' using errcode = '22023';
  end if;
  insert into public.diary (entry_date, title, body, origin)
  values (v_day, nullif(trim(p_title), ''), p_body, 'life')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'date', v_day);
end;
$fn$;

-- Бот: запис у щоденник. append = дописати до останнього запису цього дня.
create or replace function public.agent_add_diary(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_day date;
  v_body text := nullif(trim(p ->> 'body'), '');
  v_title text := nullif(trim(p ->> 'title'), '');
  v_mood text := nullif(trim(p ->> 'mood'), '');
  v_append boolean;
  v_id bigint;
begin
  begin
    v_day := coalesce((p ->> 'day')::date, ((now() at time zone public.life_tz()) - interval '5 hours')::date);
    v_append := coalesce((p ->> 'append')::boolean, false);
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day or append');
  end;
  if v_body is null or length(v_body) > 20000 then
    return jsonb_build_object('ok', false, 'error', 'body: 1-20000 chars');
  end if;
  if length(v_title) > 200 or length(v_mood) > 40 then
    return jsonb_build_object('ok', false, 'error', 'title up to 200, mood up to 40 chars');
  end if;
  if v_day > v_today or v_day < v_today - 7 then
    return jsonb_build_object('ok', false, 'error', 'day must be within the last 7 days');
  end if;
  delete from public.diary where entry_date = v_day and is_demo;
  if v_append then
    update public.diary d set body = d.body || E'\n\n' || v_body, mood = coalesce(v_mood, d.mood), updated_at = now()
    where d.id = (select x.id from public.diary x where x.entry_date = v_day order by x.created_at desc limit 1)
      and length(d.body) + length(v_body) <= 50000
    returning d.id into v_id;
  end if;
  if v_id is null then
    insert into public.diary (entry_date, title, body, mood, origin)
    values (v_day, v_title, v_body, v_mood, 'telegram')
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'day', v_day, 'appended', v_append and v_id is not null);
end;
$fn$;

-- Бот: що вже записано в щоденник за день
create or replace function public.agent_diary_day(p_day date)
returns jsonb
language sql stable security definer
set search_path = ''
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'title', d.title, 'body', left(d.body, 3000), 'mood', d.mood)
           order by d.created_at), '[]'::jsonb)
  from public.diary d
  where d.entry_date = p_day and p_day between public.life_today() - 400 and public.life_today();
$fn$;

-- Бот: пошук по нотатках і щоденнику («що я зберігав про X», «коли я писав про Y»)
create or replace function public.agent_search(p jsonb)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_q text := nullif(trim(p ->> 'query'), '');
  v_scope text := coalesce(nullif(p ->> 'scope', ''), 'all');
  v_like text;
begin
  if v_q is null or length(v_q) < 2 or length(v_q) > 100 then
    return jsonb_build_object('ok', false, 'error', 'query: 2-100 chars');
  end if;
  if v_scope not in ('notes', 'diary', 'all') then
    return jsonb_build_object('ok', false, 'error', 'scope: notes, diary or all');
  end if;
  v_like := '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return jsonb_build_object('ok', true,
    'notes', case when v_scope in ('notes', 'all') then coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'url', n.url,
               'saved', (n.saved_at at time zone public.life_tz())::date,
               'text', left(coalesce(n.summary, n.body, ''), 300)) order by n.saved_at desc)
      from (select * from public.notes x
            where x.title ilike v_like or x.body ilike v_like or x.summary ilike v_like or x.url ilike v_like
               or exists (select 1 from unnest(x.tags) t where t ilike v_like)
            order by x.saved_at desc limit 10) n), '[]'::jsonb) end,
    'diary', case when v_scope in ('diary', 'all') then coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'day', d.entry_date, 'title', d.title,
               'text', left(d.body, 400)) order by d.entry_date desc)
      from (select * from public.diary x where x.title ilike v_like or x.body ilike v_like
            order by x.entry_date desc limit 10) d), '[]'::jsonb) end);
end;
$fn$;

revoke all on function public.diary_list(), public.diary_get(bigint), public.diary_add(text, text, date),
  public.agent_add_diary(jsonb), public.agent_diary_day(date), public.agent_search(jsonb)
  from public, anon, authenticated;
grant execute on function public.diary_list(), public.diary_get(bigint), public.diary_add(text, text, date) to authenticated;
