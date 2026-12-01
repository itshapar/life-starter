// LIFE «Рецепти»: бібліотека карток, з яких збираються мілпрепи.
// «рецепти рецептами, але хочеться ці мілпрепи бачити і розуміти, які в мене є», «різний мікс мілпрепів».
// Зверху «Мілпрепи»: мої мікси (mealprep_plans), що вже готував (партії meal_presets за batch_date), ідеї міксів, зібрані
// з рецептів під норму дня. Нижче галерея рецептів: картка = фото чи емодзі, один судочок з КБЖВ, «+» кладе в мікс.
// Мікс збирається в шторці: страви за прийомами, скільки судочків, один день з мілпрепу проти норми, на скільки днів
// вистачить, що купити. «Приготував» = mealprep_cook(): страви стають новою партією meal_presets, бот їх рахує.
// Дані: RPC mealprep_overview(), запис mealprep_save(p),
// mealprep_delete(id), mealprep_cook(id, день). Демо: /demo/recipes.json (tools/demo_recipes.py).

const CACHE = 'life.recipes.v1';
const PREFS = 'life.recipes.prefs';
const DRAFT = 'life.recipes.draft';
const BOXES = 5; // за замовчуванням судочків кожної страви: робочий тиждень

let root, sb, MOCK, fake, lib;
let D = null;
let err = null;
const S = { slot: '', q: '', sort: 'protein', prep: false, edit: null, pick: '', busy: false, msg: '' };
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if (p.slot != null) S.slot = p.slot; if (p.sort) S.sort = p.sort; S.prep = !!p.prep; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ slot: S.slot, sort: S.sort, prep: S.prep })); } catch { /* */ } };
let draft = null; // мікс, що збирається зараз (ще не збережений); у демо лише в пам'яті
const saveDraft = () => { if (MOCK) return; try { if (draft?.items?.length) localStorage.setItem(DRAFT, JSON.stringify(draft)); else localStorage.removeItem(DRAFT); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => (n == null || Number.isNaN(+n) ? '–' : Math.round(+n).toLocaleString('uk-UA'));
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const DOW = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dm = (iso) => { const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`); return `${d.getDate()} ${MON[d.getMonth()]}`; };
const kyivToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE'); };
const nextSat = () => { const t = kyivToday(); const d = new Date(`${t}T12:00:00`).getDay(); return addDays(t, (6 - d + 7) % 7); };
const daysAgo = (iso) => Math.round((Date.parse(`${kyivToday()}T12:00:00`) - Date.parse(`${String(iso).slice(0, 10)}T12:00:00`)) / 864e5);

// прийоми їжі в міксі і слоти рецептів
const MEALS = [['breakfast', 'Сніданок', '☀️'], ['lunch', 'Обід', '🍽'], ['dinner', 'Вечеря', '🌙'], ['snack', 'Перекус і солодке', '🍪']];
const MEAL_T = Object.fromEntries(MEALS.map(([k, t]) => [k, t]));
const SLOTS = [['', 'Усі'], ['breakfast', 'Сніданки'], ['lunch', 'Основні страви'], ['snack', 'Перекуси й десерти'], ['side', 'Гарніри й основи'], ['drink', 'Напої']];
const SLOT_T = { breakfast: 'Сніданок', lunch: 'Основна', snack: 'Перекус', side: 'Гарнір', drink: 'Напій' };
const SRC_T = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', albo: 'Albo', web: 'Сайт', manual: 'Свій' };

const SVG = {
  plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  minus: '<path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  x: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  box: '<path d="M4 9h16v9.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5zM3 6.5h18V9H3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  fridge: '<rect x="6" y="3" width="12" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 10h12M9 6.5v1.5M9 13v2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  search: '<circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[k]}</svg>`;

// ---------- дані ----------
function prep(raw) {
  const recipes = (raw.recipes || []).map((r) => {
    const mp = r.mp || {};
    const nu = r.nutrition || {};
    const box = mp.box || (nu.kcal ? { label: nu.per || 'порція', kcal: nu.kcal, protein: nu.protein, fat: nu.fat, carbs: nu.carbs } : null);
    return { ...r, name: mp.name || r.title, emoji: mp.emoji || '🍽', slot: mp.slot || 'lunch', box, batch: mp.batch || null, keeps: mp.keeps || null, est: !!mp.est };
  });
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const presets = (raw.presets || []).map((p) => ({ ...p, recipe: p.recipe_id ? byId.get(+p.recipe_id) : null }));
  const batches = new Map();
  for (const p of presets) {
    if (!batches.has(p.batch_date)) batches.set(p.batch_date, []);
    batches.get(p.batch_date).push(p);
  }
  const plans = (raw.plans || []).map((m) => ({ ...m, items: m.items || [] }));
  return { recipes, byId, presets, batches: [...batches.entries()].map(([date, items]) => ({ date, items })), plans, target: raw.target || { kcal: 2000, protein: 120, fiber: 30 } };
}
async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('mealprep_overview');
      if (error) throw error;
      raw = data;
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data })); } catch { /* */ }
    }
    D = prep(raw);
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  render();
}

// ---------- мікс ----------
const MACROS = ['kcal', 'protein', 'fat', 'carbs', 'fiber'];
function itemOfRecipe(r, meal) {
  const b = r.box || {};
  return { ref: `recipe:${r.id}`, title: r.name, emoji: r.emoji, meal, boxes: BOXES, label: b.label || '', ...Object.fromEntries(MACROS.map((k) => [k, b[k] ?? null])) };
}
function itemOfPreset(p) {
  return { ref: p.recipe_id ? `recipe:${p.recipe_id}` : `preset:${p.id}`, title: p.name, emoji: p.emoji || p.recipe?.emoji || mealEmoji(p.meal), meal: p.meal === 'dinner' ? 'dinner' : p.meal, boxes: p.servings || BOXES, label: p.portion || '', ...Object.fromEntries(MACROS.map((k) => [k, p[k] ?? null])) };
}
const mealEmoji = (m) => ({ breakfast: '🍳', lunch: '🍲', dinner: '🍲', snack: '🍮' }[m] || '🍽');
const recipeOf = (it) => (String(it.ref || '').startsWith('recipe:') ? D?.byId.get(+it.ref.slice(7)) : null);
function defaultMeal(r, items) {
  if (r.slot === 'breakfast') return 'breakfast';
  if (r.slot === 'snack' || r.slot === 'drink') return 'snack';
  return items.some((i) => i.meal === 'lunch') && !items.some((i) => i.meal === 'dinner') ? 'dinner' : 'lunch';
}
// один день з мілпрепу: по одному судочку з кожного прийому (кілька страв у прийомі = середнє, зважене судочками)
function mixStats(items) {
  const day = Object.fromEntries(MACROS.map((k) => [k, 0]));
  const slots = [];
  let unknown = 0;
  for (const [m] of MEALS) {
    const its = items.filter((i) => i.meal === m);
    if (!its.length) continue;
    const boxes = its.reduce((a, i) => a + (+i.boxes || 0), 0);
    slots.push({ meal: m, boxes });
    for (const k of MACROS) {
      const known = its.filter((i) => i[k] != null);
      if (!known.length) { if (k === 'kcal') unknown++; continue; }
      const w = known.reduce((a, i) => a + (+i.boxes || 1), 0);
      day[k] += known.reduce((a, i) => a + (+i[k]) * (+i.boxes || 1), 0) / w;
    }
  }
  const main = slots.filter((s) => s.meal !== 'snack');
  const days = (main.length ? main : slots).reduce((a, s) => Math.min(a, s.boxes), Infinity);
  const total = items.reduce((a, i) => a + (+i.boxes || 0), 0);
  return { day, slots, days: Number.isFinite(days) ? days : 0, total, unknown };
}
// ідеї міксів з рецептів: сніданок + обід + вечеря + перекус під норму білка, без перебору калорій
function ideas() {
  if (!D) return [];
  const T = D.target;
  const ok = (r) => r.box?.kcal && r.box?.protein && (r.keeps ?? 3) >= 2;
  const br = D.recipes.filter((r) => r.slot === 'breakfast' && ok(r));
  const mains = D.recipes.filter((r) => r.slot === 'lunch' && ok(r));
  const sn = D.recipes.filter((r) => r.slot === 'snack' && ok(r));
  const room = (T.kcal || 2000) - 175; // солодке до кави після сніданку закладено окремо
  const combos = [];
  for (const b of br) for (let i = 0; i < mains.length; i++) for (let j = i + 1; j < mains.length; j++) for (const s of sn) {
    const set = [b, mains[i], mains[j], s];
    const kcal = set.reduce((a, r) => a + +r.box.kcal, 0);
    const protein = set.reduce((a, r) => a + +r.box.protein, 0);
    if (kcal > room + 120) continue;
    const est = set.filter((r) => r.est).length;
    const keeps = Math.min(...set.map((r) => r.keeps || 3));
    combos.push({ set, kcal, protein, keeps, est, score: -Math.abs((T.protein || 150) - protein) * 2 - Math.max(0, kcal - room) / 10 - est * 6 + keeps * 2 });
  }
  combos.sort((a, b) => b.score - a.score);
  const out = [];
  const used = new Set();
  const pickBy = (fn, title, why) => {
    const c = combos.filter((x) => !used.has(x.set.map((r) => r.id).join())).sort(fn)[0];
    if (!c) return;
    used.add(c.set.map((r) => r.id).join());
    out.push({ ...c, title, why });
  };
  pickBy((a, b) => b.score - a.score, 'Найближче до норми', 'білок і калорії найближче до твоєї норми');
  pickBy((a, b) => b.protein - a.protein || a.kcal - b.kcal, 'Максимум білка', 'найбільше білка, що влазить у калорії');
  pickBy((a, b) => a.kcal - b.kcal || b.protein - a.protein, 'Найлегший', 'найменше калорій: лишається на солодке і перекус');
  pickBy((a, b) => b.keeps - a.keeps || b.score - a.score, 'Тримається найдовше', 'страви, що спокійно стоять у холодильнику 4+ дні');
  return out.map((c) => ({
    idea: true, title: c.title, why: c.why, status: 'idea',
    items: [itemOfRecipe(c.set[0], 'breakfast'), itemOfRecipe(c.set[1], 'lunch'), itemOfRecipe(c.set[2], 'dinner'), itemOfRecipe(c.set[3], 'snack')],
  }));
}

// ---------- шматки розмітки ----------
function thumb(it, cls = '') {
  const r = recipeOf(it);
  const cover = r?.cover;
  return cover
    ? `<span class="rc-th ${cls}"><img src="${esc(cover)}" alt="" loading="lazy" data-drop></span>`
    : `<span class="rc-th rc-em ${cls} s-${esc(r?.slot || it.meal || 'lunch')}">${esc(it.emoji || r?.emoji || '🍽')}</span>`;
}
function bar(v, max, cls) {
  const p = max ? Math.min(100, (v / max) * 100) : 0;
  const over = max && v > max * 1.05;
  return `<span class="rc-bar ${cls || ''}${over ? ' over' : ''}"><i style="width:${p.toFixed(1)}%"></i></span>`;
}
function dayBlock(st, big) {
  const T = D.target;
  const d = st.day;
  const left = Math.round((T.kcal || 2000) - d.kcal);
  return `<div class="rc-day${big ? ' big' : ''}">
    <div class="rc-dm"><span>Ккал</span><b>${num(d.kcal)}</b><small>з ${num(T.kcal)}</small>${bar(d.kcal, T.kcal, 'k')}</div>
    <div class="rc-dm"><span>Білок</span><b>${num(d.protein)} г</b><small>з ${num(T.protein)}</small>${bar(d.protein, T.protein, 'p')}</div>
    ${big ? `<div class="rc-dm"><span>Клітковина</span><b>${num(d.fiber)} г</b><small>з ${num(T.fiber || 30)}</small>${bar(d.fiber, T.fiber || 30, 'f')}</div>
    <div class="rc-dm"><span>Жири · вугл.</span><b>${num(d.fat)} · ${num(d.carbs)}</b><small>г</small></div>` : ''}
  </div>${big && st.slots.length ? `<p class="rc-note">${left >= 0 ? `Лишається ~${num(left)} ккал на солодке до кави${left > 300 && !st.slots.some((x) => x.meal === 'snack') ? ' і перекус' : ''}` : `На ${num(-left)} ккал більше за норму`}${st.unknown ? '. У частини страв ще немає КБЖВ' : ''}.</p>` : ''}`;
}
function mixMosaic(items) {
  const its = items.slice(0, 4);
  return `<span class="rc-mos n${its.length}">${its.map((i) => thumb(i)).join('')}</span>`;
}
function mixCard(m, key) {
  const st = mixStats(m.items);
  let chip = '';
  if (m.idea) chip = '<span class="rc-chip idea">Ідея</span>';
  else if (m.batch) chip = `<span class="rc-chip done">Готував ${esc(dm(m.date))}</span>`;
  else if (m.status === 'cooked') chip = `<span class="rc-chip done">Готував ${m.cook_on ? esc(dm(m.cook_on)) : ''}</span>`;
  else if (m.status === 'planned') chip = `<span class="rc-chip plan">${m.cook_on ? `Готую ${esc(DOW[new Date(`${m.cook_on}T12:00:00`).getDay()])} ${esc(dm(m.cook_on))}` : 'Приготую'}</span>`;
  else chip = '<span class="rc-chip">Мій мікс</span>';
  const meals = MEALS.filter(([k]) => m.items.some((i) => i.meal === k)).map(([, , e]) => e).join(' ');
  return `<button type="button" class="rc-mc${m.batch && daysAgo(m.date) <= 7 ? ' now' : ''}" data-mix="${esc(key)}">
    ${mixMosaic(m.items)}
    <span class="rc-mc-b">
      <span class="rc-mc-top">${chip}<span class="rc-meals" title="Прийоми">${meals}</span></span>
      <b class="rc-mc-t">${esc(m.title)}</b>
      <span class="rc-mc-d">${m.items.map((i) => esc(i.title)).join(' · ')}</span>
      <span class="rc-mc-n">${m.items.length} ${plural(m.items.length, 'страва', 'страви', 'страв')} · ${num(st.total)} ${plural(st.total, 'судочок', 'судочки', 'судочків')}${st.days ? ` · на ${st.days} ${plural(st.days, 'день', 'дні', 'днів')}` : ''}</span>
      <span class="rc-mc-k"><em>${num(st.day.kcal)}</em> ккал · <em>${num(st.day.protein)} г</em> білка на день</span>
      ${m.why ? `<small class="rc-mc-w">${esc(m.why)}</small>` : ''}
    </span></button>`;
}

function mixesHtml() {
  const plans = D.plans.filter((p) => p.status !== 'cooked');
  const cookedPlanIds = new Set(D.presets.map((p) => p.plan_id).filter(Boolean).map(String));
  // історія: партії meal_presets; приготований з дашборда мікс показуємо з його назвою
  const hist = D.batches.map((b) => {
    const planId = b.items.find((p) => p.plan_id)?.plan_id;
    const plan = planId ? D.plans.find((p) => String(p.id) === String(planId)) : null;
    return { batch: true, date: b.date, title: plan?.title || `Мілпреп ${dm(b.date)}`, items: b.items.map(itemOfPreset), plan };
  });
  const cookedNoPresets = D.plans.filter((p) => p.status === 'cooked' && !cookedPlanIds.has(String(p.id)));
  const ids = ideas();
  S.cards = new Map();
  const card = (m, k) => { S.cards.set(k, m); return mixCard(m, k); };
  const last = hist[0];
  const sat = nextSat();
  const planned = plans.find((p) => p.status === 'planned');
  let lead;
  if (last) {
    const ago = daysAgo(last.date);
    const st = mixStats(last.items);
    lead = `Останній мілпреп <b>${esc(dm(last.date))}</b>${ago === 0 ? ' (сьогодні)' : ago === 1 ? ' (учора)' : ` (${ago} ${plural(ago, 'день', 'дні', 'днів')} тому)`}: ${last.items.length} ${plural(last.items.length, 'страва', 'страви', 'страв')}, ${num(st.total)} ${plural(st.total, 'судочок', 'судочки', 'судочків')}. `;
    lead += planned ? `Далі за планом «${esc(planned.title)}»${planned.cook_on ? ` ${esc(dm(planned.cook_on))}` : ''}.` : `Наступний мілпреп у суботу ${esc(dm(sat))}: збери мікс з карток нижче або візьми ідею.`;
  } else lead = 'Мілпрепів ще не записано. Збери мікс з карток рецептів або візьми готову ідею.';
  return `<div class="rc-h"><h2>Мілпрепи</h2><button type="button" class="rc-btn pri" data-act="new">${ic('plus')}Зібрати мікс</button></div>
    <p class="rc-lead">${lead}</p>
    ${plans.length || hist.length || cookedNoPresets.length ? `<h3 class="rc-sh">Мої</h3><div class="rc-mixes">${plans.map((p) => card(p, `plan:${p.id}`)).join('')}${hist.map((h, i) => card(h, `batch:${i}`)).join('')}${cookedNoPresets.map((p) => card(p, `plan:${p.id}`)).join('')}</div>` : ''}
    ${ids.length ? `<h3 class="rc-sh">Ідеї з твоїх рецептів <span>сніданок, обід, вечеря і перекус під ${num(D.target.protein)} г білка</span></h3><div class="rc-mixes">${ids.map((m, i) => card(m, `idea:${i}`)).join('')}</div>` : ''}`;
}

function recipeCard(r) {
  const b = r.box;
  const inMix = draft?.items?.filter((i) => i.ref === `recipe:${r.id}`).length || 0;
  const share = b?.kcal && b?.protein ? Math.round((b.protein * 4 * 100) / b.kcal) : null;
  const meta = [SRC_T[r.source] || r.source, r.time].filter(Boolean).join(' · ');
  return `<article class="rc-card s-${esc(r.slot)}" data-rid="${r.id}" tabindex="0">
    <div class="rc-img">${r.cover ? `<img src="${esc(r.cover)}" alt="" loading="lazy" data-drop>` : ''}<span class="rc-big" aria-hidden="true">${esc(r.emoji)}</span>
      <span class="rc-slot">${esc(SLOT_T[r.slot] || '')}</span>
      ${r.slot === 'drink' || r.slot === 'side' ? '' : `<button type="button" class="rc-add${inMix ? ' on' : ''}" data-add="${r.id}" aria-label="${inMix ? 'Уже в міксі, додати ще' : 'Додати в мікс'}" title="${inMix ? 'Уже в міксі' : 'Додати в мікс'}">${ic(inMix ? 'check' : 'plus')}</button>`}
    </div>
    <div class="rc-cb">
      <h3>${esc(r.name)}</h3>
      ${r.name !== r.title ? `<p class="rc-orig">${esc(r.title)}</p>` : ''}
      ${b?.kcal ? `<div class="rc-mac"><span class="p"><b>${num(b.protein)}</b> г білка</span><span><b>${num(b.kcal)}</b> ккал</span>${share != null ? `<span class="sh" title="Частка калорій з білка">${share}%</span>` : ''}</div>
        <p class="rc-per">${r.est && !String(b.label || '').startsWith('≈') ? '≈ ' : ''}${esc(b.label || 'порція')}${b.fat != null ? ` · Ж ${num(b.fat)} · В ${num(b.carbs)}` : ''}</p>` : '<p class="rc-per">КБЖВ ще немає</p>'}
      <div class="rc-tags">${r.keeps >= 3 ? `<span>${ic('fridge')}${r.keeps} ${plural(r.keeps, 'день', 'дні', 'днів')}</span>` : r.keeps ? '<span class="dim">краще свіжим</span>' : ''}${r.batch > 1 ? `<span>${ic('box')}${r.batch} з разу</span>` : ''}${meta ? `<span class="dim">${esc(meta)}</span>` : ''}</div>
    </div>
  </article>`;
}
function libHtml() {
  const q = S.q.trim().toLowerCase();
  let list = D.recipes.filter((r) => (!S.slot || r.slot === S.slot) && (!S.prep || (r.keeps || 0) >= 3)
    && (!q || `${r.name} ${r.title} ${r.lead || ''} ${(r.ingredients || []).join(' ')} ${(r.tags || []).join(' ')}`.toLowerCase().includes(q)));
  const by = {
    protein: (a, b) => (+b.box?.protein || -1) - (+a.box?.protein || -1),
    light: (a, b) => (+a.box?.kcal || 1e4) - (+b.box?.kcal || 1e4),
    ratio: (a, b) => ((+b.box?.protein || 0) / (+b.box?.kcal || 1e4)) - ((+a.box?.protein || 0) / (+a.box?.kcal || 1e4)),
    name: (a, b) => a.name.localeCompare(b.name, 'uk'),
  };
  list = list.sort(by[S.sort] || by.protein);
  const cnt = (k) => D.recipes.filter((r) => !k || r.slot === k).length;
  return `<div class="rc-h"><h2>Рецепти <span>${D.recipes.length}</span></h2>
      <label class="rc-q">${ic('search')}<input type="search" data-q value="${esc(S.q)}" placeholder="Страва чи інгредієнт" aria-label="Пошук рецептів" enterkeyhint="search"></label></div>
    <div class="rc-ctl">
      <div class="rc-seg" role="group" aria-label="Тип страви">${SLOTS.filter(([k]) => !k || cnt(k)).map(([k, t]) => `<button type="button" data-slot="${k}" class="${S.slot === k ? 'on' : ''}">${t} <span>${cnt(k)}</span></button>`).join('')}</div>
      <button type="button" class="rc-tg${S.prep ? ' on' : ''}" data-prep aria-pressed="${S.prep}">${ic('fridge')}Тримається 3+ дні</button>
      <select data-sort aria-label="Сортування">${[['protein', 'Більше білка'], ['ratio', 'Білок на калорію'], ['light', 'Менше калорій'], ['name', 'За назвою']].map(([k, t]) => `<option value="${k}"${S.sort === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
    </div>
    ${list.length ? `<div class="rc-grid">${list.map(recipeCard).join('')}</div>` : '<p class="rc-empty">Нічого не знайдено. Спробуй інше слово чи інший тип.</p>'}
    <p class="rc-foot">Один судочок = порція, як її їдять. Де стоїть ≈, КБЖВ оцінено за інгредієнтами. Тап по картці відкриває рецепт, «+» кладе страву в мікс.</p>`;
}
function trayHtml() {
  if (!draft?.items?.length || S.edit) return '';
  const st = mixStats(draft.items);
  return `<div class="rc-tray" role="region" aria-label="Мікс, що збирається">
    ${mixMosaic(draft.items)}
    <span class="rc-tray-t"><b>${esc(draft.title || 'Новий мікс')}</b><small>${draft.items.length} ${plural(draft.items.length, 'страва', 'страви', 'страв')} · ${num(st.day.kcal)} ккал · ${num(st.day.protein)} г білка на день</small></span>
    <button type="button" class="rc-btn pri" data-act="open-draft">Відкрити</button>
  </div>`;
}

// ---------- шторка міксу ----------
function editorHtml() {
  const E = S.edit;
  const st = mixStats(E.items);
  const ro = E.readonly;
  const group = ([m, t, e]) => {
    const its = E.items.map((it, i) => ({ it, i })).filter((x) => x.it.meal === m);
    const pickOpen = S.pick === m;
    const cand = pickOpen ? D.recipes.filter((r) => r.box?.kcal && (m === 'breakfast' ? r.slot === 'breakfast' : m === 'snack' ? r.slot === 'snack' : r.slot === 'lunch')) : [];
    return `<section class="rc-eg">
      <h4><span>${e}</span>${t}${its.length ? ` <small>${num(its.reduce((a, x) => a + (+x.it.boxes || 0), 0))} суд.</small>` : ''}</h4>
      ${its.map(({ it, i }) => `<div class="rc-row">
        ${thumb(it)}
        <span class="rc-row-t"><b>${esc(it.title)}</b><small>${esc(it.label || 'судочок')} · ${num(it.kcal)} ккал · ${num(it.protein)} г білка</small></span>
        ${ro ? `<span class="rc-row-n">×${num(it.boxes)}</span>` : `<span class="rc-step"><button type="button" data-step="${i}" data-d="-1" aria-label="Менше судочків">${ic('minus')}</button><b>${num(it.boxes)}</b><button type="button" data-step="${i}" data-d="1" aria-label="Більше судочків">${ic('plus')}</button></span>
        <select data-meal="${i}" aria-label="Прийом">${MEALS.map(([k, tt]) => `<option value="${k}"${it.meal === k ? ' selected' : ''}>${tt}</option>`).join('')}</select>
        <button type="button" class="rc-x" data-del="${i}" aria-label="Прибрати">${ic('x')}</button>`}
      </div>`).join('')}
      ${ro ? '' : pickOpen ? `<div class="rc-pick">${cand.map((r) => `<button type="button" data-padd="${r.id}" data-pm="${m}">${esc(r.emoji)} ${esc(r.name)} <small>${num(r.box.protein)} г · ${num(r.box.kcal)} ккал</small></button>`).join('') || '<span class="rc-note">Немає рецептів з КБЖВ для цього прийому.</span>'}<button type="button" class="rc-link" data-pick="">Згорнути</button></div>`
        : `<button type="button" class="rc-link" data-pick="${m}">${ic('plus')}${its.length ? 'Ще страва' : 'Додати страву'}</button>`}
    </section>`;
  };
  // що купити: інгредієнти рецептів, скільки разів готувати рецепт під потрібні судочки
  const buy = E.items.map((it) => ({ it, r: recipeOf(it) })).filter((x) => x.r?.ingredients?.length);
  const statusSeg = ro ? '' : `<div class="rc-seg st" role="group" aria-label="Стан">${[['idea', 'Мікс'], ['planned', 'Приготую']].map(([k, t]) => `<button type="button" data-st="${k}" class="${E.status === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    ${E.status === 'planned' ? `<label class="rc-date">коли <input type="date" data-cook value="${esc(E.cook_on || nextSat())}"></label>` : ''}`;
  return `<div class="rc-ed-in">
    <div class="rc-ed-bar">${ro ? `<b class="rc-ed-tt">${esc(E.title)}</b>` : `<input class="rc-ed-tt" data-title value="${esc(E.title)}" placeholder="Назва міксу" aria-label="Назва міксу" maxlength="120">`}
      <button type="button" class="rc-x big" data-act="close" aria-label="Закрити">${ic('x')}</button></div>
    ${E.why ? `<p class="rc-note">Ідея: ${esc(E.why)}. Можна змінити страви й кількість, потім зберегти.</p>` : ''}
    ${E.batch ? `<p class="rc-note">Приготовано ${esc(dm(E.date))}. КБЖВ з того, що ти розповів про судочки.</p>` : ''}
    <div class="rc-ed-sum">
      <h4>Один день з мілпрепу</h4>
      ${dayBlock(st, true)}
      <p class="rc-ed-days">${st.total ? `<b>${num(st.total)}</b> ${plural(st.total, 'судочок', 'судочки', 'судочків')}${st.days ? `, вистачить на <b>${st.days} ${plural(st.days, 'день', 'дні', 'днів')}</b>` : ''}` : 'Додай страви до прийомів нижче.'}</p>
    </div>
    ${MEALS.map(group).join('')}
    ${buy.length ? `<details class="rc-buy"><summary>Що купити і скільки готувати</summary>${buy.map(({ it, r }) => {
      const times = r.batch ? Math.max(1, Math.ceil((+it.boxes || 1) / r.batch)) : null;
      return `<div class="rc-buy-r"><b>${esc(it.title)}</b><small>${times ? `рецепт ×${times} (з разу ${r.batch} ${plural(r.batch, 'судочок', 'судочки', 'судочків')})` : ''}</small><ul>${r.ingredients.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    }).join('')}</details>` : ''}
    ${S.msg ? `<p class="rc-msg">${esc(S.msg)}</p>` : ''}
    <div class="rc-ed-act">
      ${ro ? `<button type="button" class="rc-btn pri" data-act="repeat">Повторити як новий мікс</button>`
        : `${statusSeg}<span class="rc-sp"></span>
        ${E.id ? '<button type="button" class="rc-btn ghost" data-act="delete">Видалити</button>' : ''}
        <button type="button" class="rc-btn" data-act="cook" ${E.items.length ? '' : 'disabled'} title="Страви стануть мілпрепом: бот рахуватиме їх, коли напишеш «з'їв ...»">Приготував</button>
        <button type="button" class="rc-btn pri" data-act="save" ${E.items.length && !S.busy ? '' : 'disabled'}>${E.id ? 'Зберегти' : 'Зберегти мікс'}</button>`}
    </div>
  </div>`;
}

// ---------- рендер ----------
function render() {
  if (!root) return;
  if (!D) { root.innerHTML = err ? `<p class="empty">Не вдалось завантажити рецепти: ${esc(err)}</p>` : '<div class="skel"></div>'; return; }
  const y = window.scrollY;
  root.innerHTML = `<div class="rc">
    ${err ? `<p class="rc-warn">Показую збережене: ${esc(err)}</p>` : ''}
    <section class="card rc-top">${mixesHtml()}</section>
    <section class="card rc-lib">${libHtml()}</section>
    ${trayHtml()}
    <dialog class="rc-ed" aria-label="Мікс мілпрепу">${S.edit ? editorHtml() : ''}</dialog>
  </div>`;
  const dlg = root.querySelector('.rc-ed');
  if (S.edit && !dlg.open) dlg.showModal();
  if (S.edit && S.edScroll) dlg.scrollTop = S.edScroll;
  window.scrollTo(0, y);
}
function renderEditor() {
  const dlg = root.querySelector('.rc-ed');
  if (!dlg) return render();
  const top = dlg.scrollTop;
  dlg.innerHTML = S.edit ? editorHtml() : '';
  dlg.scrollTop = top;
}
function openEditor(m) {
  S.edit = JSON.parse(JSON.stringify(m));
  S.edit.items ||= [];
  S.pick = '';
  S.msg = '';
  S.edScroll = 0;
  render();
}
function closeEditor() {
  const E = S.edit;
  // незбережений новий мікс лишається чернеткою в смужці внизу
  if (E && !E.id && !E.readonly && E.items.length) { draft = { title: E.title, status: E.status, cook_on: E.cook_on, items: E.items }; saveDraft(); }
  S.edit = null;
  S.pick = '';
  root.querySelector('.rc-ed')?.close();
  render();
}

async function rpc(name, args) {
  if (MOCK) return { data: null, error: null, mock: true };
  return sb.rpc(name, args);
}
async function saveEdit(status) {
  const E = S.edit;
  const p = { id: E.id || null, title: E.title || 'Мілпреп', status: status || E.status || 'idea', cook_on: E.status === 'planned' ? (E.cook_on || nextSat()) : null, items: E.items };
  S.busy = true;
  renderEditor();
  try {
    const { data, error, mock } = await rpc('mealprep_save', { p });
    if (error) throw error;
    const row = mock ? { ...p, id: E.id || Date.now(), updated_at: new Date().toISOString() } : data;
    D.plans = [row, ...D.plans.filter((x) => x.id !== row.id)];
    if (!E.id) { draft = null; saveDraft(); }
    S.busy = false;
    return row;
  } catch (e) {
    S.busy = false;
    S.msg = `Не вдалось зберегти: ${e.message || e}`;
    renderEditor();
    return null;
  }
}

function bind() {
  root.addEventListener('click', async (e) => {
    const t = e.target;
    const add = t.closest('[data-add]');
    if (add) {
      e.stopPropagation();
      const r = D.byId.get(+add.dataset.add);
      draft ||= { title: '', status: 'idea', items: [] };
      draft.items.push(itemOfRecipe(r, defaultMeal(r, draft.items)));
      saveDraft();
      render();
      return;
    }
    const card = t.closest('[data-rid]');
    if (card && !S.edit) { lib?.openNote?.(+card.dataset.rid); return; }
    const mix = t.closest('[data-mix]');
    if (mix) {
      const m = S.cards.get(mix.dataset.mix);
      if (!m) return;
      if (m.batch) openEditor({ ...m, readonly: true });
      else if (m.idea) openEditor({ title: m.title, why: m.why, status: 'idea', items: m.items });
      else openEditor({ ...m, readonly: m.status === 'cooked' });
      return;
    }
    const a = t.closest('[data-act]')?.dataset.act;
    if (a === 'new') { openEditor(draft?.items?.length ? { ...draft } : { title: '', status: 'idea', items: [] }); return; }
    if (a === 'open-draft') { openEditor({ ...draft }); return; }
    if (!S.edit) return;
    const E = S.edit;
    if (a === 'close') { closeEditor(); return; }
    if (a === 'repeat') { openEditor({ title: E.plan?.title || '', status: 'idea', items: E.items }); return; }
    if (a === 'save') { if (await saveEdit()) { S.edit = null; render(); } return; }
    if (a === 'delete') {
      if (!confirm(`Видалити мікс «${E.title}»?`)) return;
      const { error } = await rpc('mealprep_delete', { p_id: E.id });
      if (error) { S.msg = `Не вдалось видалити: ${error.message}`; renderEditor(); return; }
      D.plans = D.plans.filter((x) => x.id !== E.id);
      S.edit = null;
      render();
      return;
    }
    if (a === 'cook') {
      const day = kyivToday();
      if (!confirm(`Записати «${E.title || 'мікс'}» як мілпреп, приготований сьогодні? Старі страви мілпрепу стануть неактивними, а ці бот рахуватиме, коли напишеш «з'їв ...».`)) return;
      const row = await saveEdit(E.status === 'cooked' ? 'cooked' : E.status);
      if (!row) return;
      const { error, mock } = await rpc('mealprep_cook', { p_id: row.id, p_day: day });
      if (error) { S.edit.id = row.id; S.msg = `Мікс збережено, але не вдалось записати мілпреп: ${error.message}`; renderEditor(); return; }
      if (mock) {
        D.presets.forEach((p) => { p.active = false; });
        const fresh = row.items.map((it, i) => ({ id: -i - 1, name: it.title, meal: it.meal, portion: it.label, kcal: it.kcal, protein: it.protein, fat: it.fat, carbs: it.carbs, fiber: it.fiber, batch_date: day, servings: it.boxes, active: true, plan_id: String(row.id), recipe_id: it.ref?.startsWith('recipe:') ? it.ref.slice(7) : null, emoji: it.emoji }));
        D = prep({ recipes: D.recipes.map(({ byId, ...r }) => r), presets: [...fresh, ...D.presets], plans: D.plans.map((p) => (p.id === row.id ? { ...p, status: 'cooked', cook_on: day } : p)), target: D.target });
        S.edit = null;
        render();
      } else { S.edit = null; await load(); }
      return;
    }
    const st = t.closest('[data-st]');
    if (st) { E.status = st.dataset.st; if (E.status === 'planned' && !E.cook_on) E.cook_on = nextSat(); renderEditor(); return; }
    const step = t.closest('[data-step]');
    if (step) { const it = E.items[+step.dataset.step]; it.boxes = Math.max(1, Math.min(30, (+it.boxes || 1) + +step.dataset.d)); renderEditor(); return; }
    const del = t.closest('[data-del]');
    if (del) { E.items.splice(+del.dataset.del, 1); renderEditor(); return; }
    const pick = t.closest('[data-pick]');
    if (pick) { S.pick = pick.dataset.pick; renderEditor(); return; }
    const padd = t.closest('[data-padd]');
    if (padd) { E.items.push(itemOfRecipe(D.byId.get(+padd.dataset.padd), padd.dataset.pm)); S.pick = ''; renderEditor(); }
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.matches?.('[data-rid]')) lib?.openNote?.(+e.target.dataset.rid);
  });
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches('[data-sort]')) { S.sort = t.value; savePrefs(); render(); return; }
    if (!S.edit) return;
    if (t.matches('[data-meal]')) { S.edit.items[+t.dataset.meal].meal = t.value; renderEditor(); return; }
    if (t.matches('[data-cook]')) S.edit.cook_on = t.value;
  });
  root.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('[data-title]') && S.edit) { S.edit.title = t.value; return; }
    if (t.matches('[data-q]')) {
      S.q = t.value;
      clearTimeout(S.qt);
      S.qt = setTimeout(() => {
        const pos = t.selectionStart;
        render();
        const q = root.querySelector('[data-q]');
        q?.focus();
        try { q?.setSelectionRange(pos, pos); } catch { /* */ }
      }, 160);
    }
  });
  root.addEventListener('click', (e) => {
    const s = e.target.closest('[data-slot]');
    if (s) { S.slot = s.dataset.slot; savePrefs(); render(); return; }
    if (e.target.closest('[data-prep]')) { S.prep = !S.prep; savePrefs(); render(); }
  });
  // Esc і тап по фону закривають шторку (чернетка лишається)
  root.addEventListener('cancel', (e) => { if (e.target.matches('.rc-ed')) { e.preventDefault(); closeEditor(); } }, true);
  root.addEventListener('mousedown', (e) => { if (e.target.matches?.('.rc-ed')) closeEditor(); });
}

export async function show(opts) {
  if (!root) {
    ({ sb, mock: MOCK, fake, lib } = opts);
    root = opts.root;
    bind();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.data) D = prep(c.data); } catch { /* */ }
      try { draft = JSON.parse(localStorage.getItem(DRAFT) || 'null'); } catch { /* */ }
    }
    render();
    await load();
    return;
  }
  render();
  if (!MOCK) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); localStorage.removeItem(DRAFT); } catch { /* */ }
  D = null;
  draft = null;
}
