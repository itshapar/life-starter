-- LIFE starter: «Нотатки».
-- Що людина зберегла: посилання, думка, цитата, ідея. Пише бот (agent_save_note), дашборд читає notes_all().
-- Розбір (summary, tags, status done) робить бот чи Claude Code, коли людина просить.
-- Бот без мережі: сторінку за посиланням він не відкриває, зберігає лише те, що людина написала чи переслала.

create table public.notes (
  id bigint generated always as identity primary key,
  kind text not null default 'note' check (kind in ('note', 'link', 'idea', 'quote', 'video', 'book', 'article', 'recipe', 'place', 'film', 'tv', 'software', 'product', 'tutorial', 'game', 'other')),
  title text,
  url text check (url is null or url ~* '^https?://'),
  source text not null default 'telegram',
  author text,
  body text,
  summary text,
  tags text[] not null default '{}',
  collections text[] not null default '{}',
  status text not null default 'new' check (status in ('new', 'done', 'failed')),
  saved_at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);
create index notes_saved on public.notes (saved_at desc);
alter table public.notes enable row level security;
comment on table public.notes is 'Нотатки: посилання, думки, цитати. status new = ще не розібрано. data.labels, data.extract, data.transcript необов''язкові.';

-- Усі нотатки для розділу (тіло обрізане, повне в note_get)
create or replace function public.notes_all()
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
        'id', n.id, 'kind', n.kind, 'title', n.title, 'url', n.url, 'source', n.source, 'author', n.author,
        'summary', n.summary, 'body', left(n.body, 2000), 'tags', n.tags, 'collections', n.collections,
        'labels', n.data ->> 'labels', 'extract', n.data -> 'extract', 'status', n.status,
        'saved_at', n.saved_at, 'has_transcript', n.data ? 'transcript', 'demo', n.is_demo)
      order by n.saved_at desc, n.id desc)
    from public.notes n), '[]'::jsonb);
end;
$fn$;

create or replace function public.note_get(p_id bigint)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
      'id', n.id, 'body', n.body,
      'transcript', left(n.data ->> 'transcript', 20000),
      'visual', n.data ->> 'visual', 'description', n.data ->> 'description',
      'duration', n.data ->> 'duration', 'extract_method', n.data ->> 'extract_method')
    from public.notes n where n.id = p_id);
end;
$fn$;

-- Бот: зберегти нотатку або розібрати наявну (id + summary/tags/status)
create or replace function public.agent_save_note(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_id bigint;
  v_kind text := coalesce(nullif(p ->> 'kind', ''), case when p ? 'url' then 'link' else 'note' end);
  v_title text := nullif(trim(p ->> 'title'), '');
  v_url text := nullif(trim(p ->> 'url'), '');
  v_author text := nullif(trim(p ->> 'author'), '');
  v_body text := nullif(trim(p ->> 'body'), '');
  v_summary text := nullif(trim(p ->> 'summary'), '');
  v_status text := nullif(p ->> 'status', '');
  v_tags text[];
begin
  begin
    v_id := (p ->> 'id')::bigint;
    v_tags := case when jsonb_typeof(p -> 'tags') = 'array'
                   then array(select left(lower(trim(t)), 40) from jsonb_array_elements_text(p -> 'tags') t where trim(t) <> '' limit 10) end;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad id or tags');
  end;
  if v_kind not in ('note', 'link', 'idea', 'quote', 'video', 'book', 'article', 'recipe', 'place', 'film', 'tv', 'software', 'product', 'tutorial', 'game', 'other') then
    return jsonb_build_object('ok', false, 'error', 'kind: note, link, idea, quote, video, book, article or other');
  end if;
  if v_url is not null and (length(v_url) > 2000 or v_url !~* '^https?://[^\s]+$') then
    return jsonb_build_object('ok', false, 'error', 'url: http(s), no spaces, up to 2000 chars');
  end if;
  if length(v_title) > 300 or length(v_author) > 200 or length(v_body) > 5000 or length(v_summary) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'too long: title 300, author 200, body 5000, summary 2000');
  end if;
  if v_status is not null and v_status not in ('new', 'done', 'failed') then
    return jsonb_build_object('ok', false, 'error', 'status: new, done or failed');
  end if;

  if v_id is not null then   -- розбір наявної
    update public.notes n set
      title = coalesce(v_title, n.title), summary = coalesce(v_summary, n.summary),
      tags = coalesce(v_tags, n.tags), status = coalesce(v_status, n.status),
      kind = case when p ? 'kind' then v_kind else n.kind end, updated_at = now()
    where n.id = v_id and not n.is_demo;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'no such note');
    end if;
    return jsonb_build_object('ok', true, 'id', v_id, 'updated', true);
  end if;

  if v_body is null and v_url is null and v_title is null then
    return jsonb_build_object('ok', false, 'error', 'empty: need body, url or title');
  end if;
  if (select count(*) from public.notes where source = 'telegram' and saved_at > now() - interval '1 hour') >= 60 then
    return jsonb_build_object('ok', false, 'error', 'rate limit: 60 notes per hour');
  end if;
  if v_url is not null and exists (select 1 from public.notes where url = v_url and not is_demo and saved_at > now() - interval '30 days') then
    return jsonb_build_object('ok', false, 'error', 'already saved',
      'id', (select id from public.notes where url = v_url and not is_demo order by saved_at desc limit 1));
  end if;
  insert into public.notes (kind, title, url, source, author, body, summary, tags, status)
  values (v_kind, v_title, v_url, 'telegram', v_author, v_body, v_summary, coalesce(v_tags, '{}'),
          coalesce(v_status, case when v_summary is not null then 'done' else 'new' end))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id,
    'new_total', (select count(*) from public.notes where status = 'new' and not is_demo));
end;
$fn$;

-- Бот: нотатки, які ще не розібрано
create or replace function public.agent_notes_inbox()
returns jsonb
language sql stable security definer
set search_path = ''
as $fn$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'title', n.title, 'url', n.url,
           'body', left(n.body, 600), 'saved', (n.saved_at at time zone public.life_tz())::date) order by n.saved_at), '[]'::jsonb)
  from (select * from public.notes where status = 'new' order by saved_at limit 15) n;
$fn$;

revoke all on function public.notes_all(), public.note_get(bigint), public.agent_save_note(jsonb), public.agent_notes_inbox()
  from public, anon, authenticated;
grant execute on function public.notes_all(), public.note_get(bigint) to authenticated;
