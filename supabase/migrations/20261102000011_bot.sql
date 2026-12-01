-- LIFE starter: контекст агента бота, кнопки чек-іну, підсумок тижня.
-- Агент не має вільного SQL: лише функції agent_* і кілька читань (day_core, habits_day, agent_path),
-- кожна з перевіркою вхідних даних. Edge function telegram кличе їх як postgres.

insert into public.life_rules (key, body) values
  ('summary.week', 'Підсумок тижня в неділю: 5-8 рядків. Що вийшло (сон, рух, їжа, звички, Шлях), що ні, одна чесна думка і один крок на наступний тиждень. Числа лише ті, що міняють висновок.'),
  ('notes', 'Посилання, думку чи цитату, яку людина просить зберегти, записуй save_note. Сторінки за посиланням ти не відкриваєш: зберігай те, що є в повідомленні.'),
  ('diary', 'Коли людина розповідає про свій день і просить записати, спершу get_diary_day: якщо запис за день уже є, допиши (append), а не створюй другий. Пиши її словами.')
on conflict (key) do nothing;

-- Контекст для кожної відповіді агента
create or replace function public.agent_brief()
returns jsonb
language sql stable security definer
set search_path = ''
as $fn$
  select jsonb_strip_nulls(jsonb_build_object(
    'owner_name', public.cfg('owner_name'),
    'now_local', to_char(now() at time zone public.life_tz(), 'YYYY-MM-DD HH24:MI, Dy'),
    'timezone', public.life_tz(),
    'logical_day', ((now() at time zone public.life_tz()) - interval '5 hours')::date,
    'today', public.day_core(public.life_today()),
    'night', public.health_night_status(),
    'habits_today', public.habits_day(public.life_today()),
    'path', public.agent_path(),
    'notes_new', (select count(*) from public.notes where status = 'new' and not is_demo),
    'recent_summaries', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'text', summary, 'tone', tone)
                                                   order by day desc), '[]')
                         from (select * from public.day_summaries order by day desc limit 3) s),
    'demo', case when exists (select 1 from public.app_config where key = 'demo_loaded_at')
                 then 'У базі є демо-дані (вигадані, за минулі дні). Якщо людина питає про свою історію, нагадай: прибрати їх можна командою select public.demo_clear(); у SQL Editor Supabase.' end,
    'rules', (select coalesce(jsonb_object_agg(key, body), '{}') from public.life_rules)));
$fn$;

-- Бот: прогрес за день (звички, Шлях, ніч, вага, вода)
create or replace function public.agent_progress(p jsonb)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_day date;
begin
  begin
    v_day := coalesce((p ->> 'day')::date, v_today);
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day');
  end;
  if v_day > v_today or v_day < v_today - 60 then
    return jsonb_build_object('ok', false, 'error', 'day: last 60 days');
  end if;
  return jsonb_build_object('ok', true, 'day', v_day,
    'habits', public.habits_day(v_day),
    'path', public.agent_path(),
    'night', public.health_night_status(v_day),
    'water_ml', (select coalesce(sum(fluid_ml), 0) from public.meals where day = v_day),
    'water_target', public.target_of(v_day) -> 'fluid_ml',
    'weighings', (select coalesce(jsonb_agg(jsonb_build_object('day', w.day, 'kg', w.weight) order by w.ts desc), '[]'::jsonb)
                  from (select * from public.body_weighings where day <= v_day order by ts desc limit 6) w));
end;
$fn$;

-- Бот: дані для підсумку тижня (останні 7 днів проти попередніх 7)
create or replace function public.agent_week()
returns jsonb
language sql stable security definer
set search_path = ''
as $fn$
  with t as (select public.life_today() d),
  cur as (select x from t, jsonb_array_elements(public.days_brief(t.d - 6, t.d)) x),
  prev as (select x from t, jsonb_array_elements(public.days_brief(t.d - 13, t.d - 7)) x),
  hc as (select c.h_key, h.title, h.kind, count(*) filter (where c.h_v) yes, count(*) filter (where c.h_v is not null) known
         from t, public.habits_cells(t.d - 6, t.d) c join public.habit_defs h on h.key = c.h_key and h.active
         group by 1, 2, 3)
  select jsonb_build_object(
    'from', (select d - 6 from t), 'to', (select d from t),
    'days', (select jsonb_agg(x) from cur),
    'avg', jsonb_build_object(
      'sleep_h', (select round(avg((x ->> 'sleep_h')::numeric), 1) from cur),
      'steps', (select round(avg((x ->> 'steps')::numeric)) from cur),
      'kcal', (select round(avg((x ->> 'kcal')::numeric)) from cur),
      'protein', (select round(avg((x ->> 'protein')::numeric)) from cur),
      'mood', (select round(avg((x ->> 'mood')::numeric), 1) from cur)),
    'prev_avg', jsonb_build_object(
      'sleep_h', (select round(avg((x ->> 'sleep_h')::numeric), 1) from prev),
      'steps', (select round(avg((x ->> 'steps')::numeric)) from prev),
      'kcal', (select round(avg((x ->> 'kcal')::numeric)) from prev),
      'mood', (select round(avg((x ->> 'mood')::numeric), 1) from prev)),
    'habits', (select coalesce(jsonb_agg(jsonb_build_object('key', h_key, 'title', title, 'kind', kind, 'yes', yes, 'known', known)
                                         order by kind, yes desc), '[]'::jsonb) from hc),
    'weight', jsonb_build_object(
      'avg', (select round(avg(w.weight), 1) from t, public.body_weighings w where w.day between t.d - 6 and t.d),
      'prev_avg', (select round(avg(w.weight), 1) from t, public.body_weighings w where w.day between t.d - 13 and t.d - 7)),
    'path', public.agent_path(),
    'notes_saved', (select count(*) from t, public.notes n where n.saved_at >= (t.d - 6)::timestamp at time zone public.life_tz()),
    'diary_entries', (select count(*) from t, public.diary x where x.entry_date between t.d - 6 and t.d));
$fn$;

-- ---------- Кнопки чек-іну ----------
-- Ранок: настрій, енергія, сон за відчуттями (1-10). Вечір: настрій, енергія, зарядка, медитація,
-- у суботу й неділю ще заготовка їжі (якщо цього тижня її немає).
-- callback_data: ci:<m|e>:<YYYY-MM-DD>:<крок>:<1-10|y|n|skip>, до 64 байтів.

create or replace function public.checkin_steps(p_kind text, p_day date)
returns text[]
language sql stable
set search_path = ''
as $fn$
  select case p_kind
    when 'morning' then array['mood', 'energy', 'sleep']
    when 'evening' then array['mood', 'energy', 'ex', 'med']
      || case when extract(isodow from p_day) in (6, 7)
                and not exists (select 1 from public.checkins c
                                where c.day between p_day - (extract(isodow from p_day)::int - 6) and p_day
                                  and (c.habits ->> 'mealprep') = 'true' and not c.is_demo)
                and not exists (select 1 from public.habit_marks m
                                where m.key = 'mealprep' and m.value and not m.is_demo
                                  and m.day between p_day - (extract(isodow from p_day)::int - 6) and p_day)
              then array['mp'] else array[]::text[] end
  end;
$fn$;

-- Наступне питання і клавіатура; null, коли все відповіли
create or replace function public.checkin_buttons(p_kind text, p_day date default null)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
declare
  v_day date := coalesce(p_day, public.life_today());
  v_k text := case p_kind when 'morning' then 'm' when 'evening' then 'e' end;
  c public.checkins;
  s text;
  v_done text[] := '{}';
  v_q text;
  v_pre text;
begin
  if v_k is null then
    return null;
  end if;
  select * into c from public.checkins x where x.day = v_day and x.kind = p_kind and not x.is_demo;
  foreach s in array public.checkin_steps(p_kind, v_day) loop
    if coalesce(c.data -> 'skipped', '[]'::jsonb) ? s
       or (s = 'mood' and c.mood is not null) or (s = 'energy' and c.energy is not null)
       or (s = 'sleep' and c.sleep_quality is not null)
       or (s = 'ex' and c.habits ? 'exercise') or (s = 'med' and c.habits ? 'meditation')
       or (s = 'mp' and c.habits ? 'mealprep') then
      continue;
    end if;
    v_pre := 'ci:' || v_k || ':' || v_day || ':' || s || ':';
    v_q := case s when 'mood' then 'Настрій зараз, 1-10?' when 'energy' then 'Енергія, 1-10?'
                  when 'sleep' then 'Як спалось за відчуттями, 1-10?' when 'ex' then 'Була зарядка чи вправи?'
                  when 'med' then 'Була медитація?' when 'mp' then 'Заготовив їжу на тиждень?' end;
    if s in ('mood', 'energy', 'sleep') then
      return jsonb_build_object('step', s, 'question', v_q, 'reply_markup', jsonb_build_object('inline_keyboard', jsonb_build_array(
        (select jsonb_agg(jsonb_build_object('text', i::text, 'callback_data', v_pre || i) order by i) from generate_series(1, 5) i),
        (select jsonb_agg(jsonb_build_object('text', i::text, 'callback_data', v_pre || i) order by i) from generate_series(6, 10) i),
        jsonb_build_array(jsonb_build_object('text', 'Пропустити', 'callback_data', v_pre || 'skip')))));
    end if;
    return jsonb_build_object('step', s, 'question', v_q, 'reply_markup', jsonb_build_object('inline_keyboard', jsonb_build_array(
      jsonb_build_array(jsonb_build_object('text', 'Так', 'callback_data', v_pre || 'y'),
                        jsonb_build_object('text', 'Ні', 'callback_data', v_pre || 'n'),
                        jsonb_build_object('text', 'Пропустити', 'callback_data', v_pre || 'skip')))));
  end loop;
  return null;
end;
$fn$;

-- Натиск кнопки: перевірити, записати, віддати наступне питання
create or replace function public.checkin_tap(p_data text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  m text[];
  v_kind text; v_day date; v_step text; v_val text;
  v_today date := public.life_today();
  v_num smallint; v_bool boolean;
  v_note text;
  c public.checkins;
begin
  m := regexp_match(coalesce(p_data, ''), '^ci:(m|e):(\d{4}-\d{2}-\d{2}):(mood|energy|sleep|ex|med|mp):(10|[1-9]|y|n|skip)$');
  if m is null then
    return jsonb_build_object('ok', false, 'error', 'bad button');
  end if;
  v_kind := case m[1] when 'm' then 'morning' else 'evening' end;
  begin
    v_day := m[2]::date;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day');
  end;
  v_step := m[3]; v_val := m[4];
  if v_day > v_today or v_day < v_today - 2 then
    return jsonb_build_object('ok', false, 'error', 'stale', 'note', 'Цей чек-ін уже застарів');
  end if;
  if not (v_step = any (public.checkin_steps(v_kind, v_day)) or v_step = 'mp' and v_kind = 'evening') then
    return jsonb_build_object('ok', false, 'error', 'step not in this check-in');
  end if;
  if v_val <> 'skip' then
    if v_step in ('mood', 'energy', 'sleep') then
      if v_val in ('y', 'n') then return jsonb_build_object('ok', false, 'error', 'number expected'); end if;
      v_num := v_val::smallint;
    else
      if v_val not in ('y', 'n') then return jsonb_build_object('ok', false, 'error', 'yes or no expected'); end if;
      v_bool := v_val = 'y';
    end if;
  end if;

  delete from public.checkins x where x.day = v_day and x.kind = v_kind and x.is_demo;
  insert into public.checkins (day, kind, data) values (v_day, v_kind, '{}'::jsonb)
  on conflict (day, kind) do nothing;
  select * into c from public.checkins x where x.day = v_day and x.kind = v_kind for update;

  if v_val = 'skip' then
    update public.checkins x set data = jsonb_set(x.data, '{skipped}',
        coalesce(x.data -> 'skipped', '[]'::jsonb) || to_jsonb(v_step)), updated_at = now()
    where x.id = c.id;
    v_note := 'пропущено';
  elsif v_step = 'mood' then
    update public.checkins x set mood = v_num, updated_at = now() where x.id = c.id; v_note := 'настрій ' || v_num;
  elsif v_step = 'energy' then
    update public.checkins x set energy = v_num, updated_at = now() where x.id = c.id; v_note := 'енергія ' || v_num;
  elsif v_step = 'sleep' then
    update public.checkins x set sleep_quality = v_num, updated_at = now() where x.id = c.id; v_note := 'сон ' || v_num;
  else
    update public.checkins x set habits = coalesce(x.habits, '{}'::jsonb) || jsonb_build_object(
        case v_step when 'ex' then 'exercise' when 'med' then 'meditation' else 'mealprep' end, v_bool), updated_at = now()
    where x.id = c.id;
    v_note := case v_step when 'ex' then 'зарядка' when 'med' then 'медитація' else 'заготовка' end
              || case when v_bool then ': так' else ': ні' end;
  end if;
  return jsonb_build_object('ok', true, 'kind', v_kind, 'day', v_day, 'step', v_step, 'note', v_note,
                            'next', public.checkin_buttons(v_kind, v_day));
end;
$fn$;

revoke all on function public.agent_brief(), public.agent_progress(jsonb), public.agent_week(),
  public.checkin_steps(text, date), public.checkin_buttons(text, date), public.checkin_tap(text)
  from public, anon, authenticated;
