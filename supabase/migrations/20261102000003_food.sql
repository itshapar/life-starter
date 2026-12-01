-- LIFE starter: розділ «Їжа» (страви, норма, вода).
-- Страви й воду пише бот (agent_log_meal, agent_log_water) і кнопки дашборда (water_add).
-- Вода = рядок meals з meal 'drink' і fluid_ml. Норма = nutrition_targets (нова норма = новий рядок з датою).

-- Підсумок дня проти норми. security_invoker: читає з правами того, хто читає (anon і authenticated прав не мають).
create or replace view public.nutrition_day with (security_invoker = true) as
select m.day,
       count(*) filter (where m.meal <> 'drink' or coalesce(m.kcal, 0) > 0) as meals,
       round(coalesce(sum(m.kcal), 0)) as kcal,
       round(coalesce(sum(m.protein), 0)) as protein,
       round(coalesce(sum(m.fat), 0)) as fat,
       round(coalesce(sum(m.carbs), 0)) as carbs,
       round(sum(m.fiber)) as fiber,
       round(coalesce(sum(m.fluid_ml), 0)) as fluid_ml,
       t.kcal as target_kcal,
       t.protein as target_protein,
       t.fiber as target_fiber,
       t.fluid_ml as target_fluid_ml,
       t.kcal - round(coalesce(sum(m.kcal), 0)) as kcal_left,
       t.protein - round(coalesce(sum(m.protein), 0)) as protein_left
from public.meals m
left join lateral (
  select nt.kcal, nt.protein, nt.fiber, nt.fluid_ml
  from public.nutrition_targets nt
  where nt.since <= m.day
  order by nt.since desc
  limit 1) t on true
group by m.day, t.kcal, t.protein, t.fiber, t.fluid_ml;
revoke all on public.nutrition_day from anon, authenticated;

-- Список страв для розділу «Їжа» (за 60 днів, якщо не сказано інакше)
create or replace function public.meals_list(p_from date default null)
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
        'id', m.id, 'day', m.day, 'at', m.eaten_at, 'meal', m.meal, 'title', m.title, 'items', m.items,
        'place', m.place, 'homemade', m.homemade, 'kcal', m.kcal, 'protein', m.protein, 'fat', m.fat,
        'carbs', m.carbs, 'fiber', m.fiber, 'caffeine', m.caffeine_mg, 'fluid', m.fluid_ml,
        'estimate', m.estimate, 'note', m.note, 'source', m.source, 'demo', m.is_demo)
      order by m.day desc, m.eaten_at nulls last, m.id)
    from public.meals m
    where m.day >= coalesce(p_from, public.life_today() - 60)), '[]'::jsonb);
end;
$fn$;

-- Склянка води з дашборда: окремий рядок drink
create or replace function public.water_add(p_ml int, p_day date default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_day date := coalesce(p_day, v_today);
  v_id bigint;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_ml is null or p_ml < 50 or p_ml > 1500 then
    raise exception 'water: ml must be 50..1500' using errcode = '22023';
  end if;
  if v_day > v_today or v_day < v_today - 2 then
    raise exception 'water: day must be today or 2 days back' using errcode = '22023';
  end if;
  insert into public.meals (day, eaten_at, meal, title, homemade, kcal, protein, fat, carbs, fiber, fluid_ml, estimate, source)
  values (v_day, case when v_day = v_today then now() end, 'drink', format('Вода %s мл', p_ml), true, 0, 0, 0, 0, 0, p_ml, false, 'dashboard')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'day', v_day,
    'fluid_ml', (select coalesce(sum(fluid_ml), 0) from public.meals where day = v_day));
end;
$fn$;

-- Скасувати помилкову склянку: лише вода з дашборда за останні 3 дні
create or replace function public.water_undo(p_id bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $fn$
declare
  v_day date;
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.meals
   where id = p_id and source = 'dashboard' and meal = 'drink'
     and day >= public.life_today() - 2
  returning day into v_day;
  if v_day is null then
    return jsonb_build_object('deleted', false);
  end if;
  return jsonb_build_object('deleted', true, 'day', v_day,
    'fluid_ml', (select coalesce(sum(fluid_ml), 0) from public.meals where day = v_day));
end;
$fn$;

-- Бот: вода чи інший напій без калорій
create or replace function public.agent_log_water(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_day date;
  v_ml int;
  v_title text := left(coalesce(nullif(trim(p ->> 'title'), ''), 'Вода'), 80);
begin
  begin
    v_day := coalesce((p ->> 'day')::date, v_today);
    v_ml := round((p ->> 'ml')::numeric);
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'bad day or ml');
  end;
  if v_ml is null or v_ml not between 50 and 3000 then
    return jsonb_build_object('ok', false, 'error', 'ml: 50-3000');
  end if;
  if v_day > v_today or v_day < v_today - 2 then
    return jsonb_build_object('ok', false, 'error', 'day: today or 2 days back');
  end if;
  insert into public.meals (day, eaten_at, meal, title, kcal, protein, fat, carbs, fiber, fluid_ml, estimate, source)
  values (v_day, case when v_day = v_today then now() end, 'drink', v_title || ' ' || v_ml || ' мл', 0, 0, 0, 0, 0, v_ml, false, 'telegram');
  return jsonb_build_object('ok', true, 'day', v_day,
    'fluid_ml', (select coalesce(sum(fluid_ml), 0) from public.meals where day = v_day),
    'target_ml', public.target_of(v_day) -> 'fluid_ml');
end;
$fn$;

revoke all on function public.meals_list(date), public.water_add(int, date), public.water_undo(bigint),
  public.agent_log_water(jsonb) from public, anon, authenticated;
grant execute on function public.meals_list(date), public.water_add(int, date), public.water_undo(bigint) to authenticated;
