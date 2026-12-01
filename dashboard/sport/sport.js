// Розділ «Спорт» (вкладка «Здоров'я»): рух, пульс і тренування з годинника та Strava.
// Дані: RPC sport_overview(), у демо: /demo/sport.json (tools/demo_sport.py).

const CACHE = 'life.sport.v1';
const XCACHE = 'life.sportx.v1';
const PREFS = 'life.sport.prefs';
// ціль кроків: з dashboard().targets.steps через lib (app.js), запасна 8 000
let STEP_GOAL = 8000;
const n0g = () => new Intl.NumberFormat('uk-UA').format(STEP_GOAL);
const EX_GOAL = 30;

let root, sb, MOCK, fake;
let D = null;
let err = null;
let loading = false;
const S = { metric: 'steps', range: 30, rec: 30, shown: 12, type: '', year: '', base: 'bw' };
try { Object.assign(S, JSON.parse(localStorage.getItem(PREFS) || '{}')); } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ metric: S.metric, range: S.range, rec: S.rec, type: S.type, year: S.year, base: S.base })); } catch { /* */ } };

const nf = new Intl.NumberFormat('uk-UA');
const n0 = (v) => (v == null ? '–' : nf.format(Math.round(v)));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const day = (s) => new Date(`${s}T12:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, k) => { const d = day(s); d.setDate(d.getDate() + k); return iso(d); };
const fmtDay = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' });
const fmtDow = new Intl.DateTimeFormat('uk-UA', { weekday: 'short' });
const fmtMonth = new Intl.DateTimeFormat('uk-UA', { month: 'long', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
const fmtDT = new Intl.DateTimeFormat('uk-UA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
const kyivDay = (ts) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date(ts));
const avg = (a) => { const x = a.filter((v) => v != null); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : null; };
const sum = (a) => a.reduce((s, v) => s + (v || 0), 0);
const dur = (s) => { if (!s) return ''; const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} год ${m % 60 ? `${m % 60} хв` : ''}`.trim() : `${m} хв`; };
const km = (m) => (m == null ? '' : m >= 10000 ? `${n0(m / 1000)} км` : m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} км` : `${Math.round(m)} м`);

const RACKET = '<ellipse cx="9.5" cy="9.5" rx="5" ry="6.2" transform="rotate(-45 9.5 9.5)"/><path d="M13.2 13.2 20 20M7 7l5 5M6 10.5l4.5-4.5"/>';
const PADDLE = '<circle cx="10" cy="10" r="6"/><path d="M14.3 14.3 20 20"/><circle cx="19" cy="5" r="1.6"/>';
const BALL = '<circle cx="12" cy="12" r="8"/><path d="M12 4c3 3 3 13 0 16M4.5 9.5c5 1.5 10 1.5 15 0M4.5 14.5c5-1.5 10-1.5 15 0"/>';
const TYPES = {
  walk: { t: 'Ходьба', i: '<path d="M9 4.5a2 2 0 1 0 4 0 2 2 0 0 0-4 0M8 21l3-7 2.5 2.5V21M6.5 12.5 9 9l3-1 3 3.5 3 1"/>', dist: 1 },
  run: { t: 'Біг', i: '<path d="M13 4.5a2 2 0 1 0 4 0 2 2 0 0 0-4 0M5 20l4-3 2-4 3 2v5M8 11l3-3h4l2 4 3 1"/>', dist: 1 },
  ride: { t: 'Велосипед', i: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2 7h-6M13 6h3"/>', dist: 1 },
  swim: { t: 'Плавання', i: '<path d="M3 17c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0M3 13c2 1.5 4 1.5 6 0s4-1.5 6 0 4 1.5 6 0"/><circle cx="16" cy="6" r="2"/><path d="M6 10l4-3 3 3"/>', dist: 1 },
  hike: { t: 'Похід', i: '<path d="M3 20l6-10 4 6 3-4 5 8z"/>', dist: 1 },
  strength: { t: 'Силове', i: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>' },
  hiit: { t: 'Інтервальне', i: '<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>' },
  squash: { t: 'Сквош', i: RACKET },
  tennis: { t: 'Теніс', i: RACKET },
  padel: { t: 'Падел', i: PADDLE },
  table_tennis: { t: 'Настільний теніс', i: PADDLE },
  volleyball: { t: 'Волейбол', i: BALL },
  football: { t: 'Футбол', i: BALL },
  basketball: { t: 'Баскетбол', i: BALL },
  yoga: { t: 'Йога', i: '<circle cx="12" cy="5" r="2"/><path d="M12 8v6M5 12l7 2 7-2M7 20l5-6 5 6"/>' },
  stretch: { t: 'Розтяжка', i: '<circle cx="12" cy="5" r="2"/><path d="M4 9l8 2 8-2M12 11v4l-4 6M12 15l4 6"/>' },
  elliptical: { t: 'Орбітрек', i: '<circle cx="7" cy="17" r="3"/><path d="M10 17h7l2-9M7 14l5-8h4"/>' },
  stairs: { t: 'Сходи', i: '<path d="M4 20h4v-4h4v-4h4V8h4"/>' },
  rowing: { t: 'Веслування', i: '<path d="M3 18h18M6 15l12-8M15 5l4 3"/>', dist: 1 },
  dance: { t: 'Танці', i: '<circle cx="7" cy="17" r="2.5"/><path d="M9.5 17V5l9-2v12"/><circle cx="16" cy="15" r="2.5"/>' },
  climbing: { t: 'Скелелазіння', i: '<path d="M4 20 10 8l3 5 2-3 5 10z"/><path d="M10 8V3l4 2-4 1"/>' },
  ski: { t: 'Лижі', i: '<path d="M4 18l16-6M6 20l14-5"/><circle cx="16" cy="5" r="2"/><path d="M9 14l3-6 4 3"/>', dist: 1 },
  skate: { t: 'Ковзани', i: '<path d="M5 15h12a3 3 0 0 0 3-3V5M5 15V9h6l3 3M4 19h16"/>' },
  workout: { t: 'Тренування', i: '<path d="M3 12h4l2-5 4 10 2-5h6"/>' },
  other: { t: 'Інше', i: '<path d="M3 12h4l2-5 4 10 2-5h6"/>' },
};
const tName = (t) => TYPES[t]?.t || t;
// автоназви Strava («Morning Squash») по-нашому: «Сквош, ранок»
const PART = { morning: 'ранок', lunch: 'обід', afternoon: 'день', evening: 'вечір', night: 'ніч' };
const actName = (a) => {
  const m = /^(Morning|Lunch|Afternoon|Evening|Night) [A-Za-z ]+$/.exec(a.name || '');
  return m ? `${tName(a.type)}, ${PART[m[1].toLowerCase()]}` : a.name || tName(a.type);
};
const typeIcon = (t) => `<svg viewBox="0 0 24 24" aria-hidden="true">${(TYPES[t] || TYPES.other).i}</svg>`;
const SRC = { strava: 'Strava', watch: 'годинник', manual: 'вручну' };

const METRICS = {
  steps: { t: 'Кроки', goal: 8000, unit: 'кроків', goalLabel: '8 000', fmt: n0 },
  kcal: { t: 'Активні ккал', unit: 'ккал', fmt: n0 },
  ex: { t: 'Хвилини вправ', goal: EX_GOAL, unit: 'хв', goalLabel: '30 хв', fmt: n0 },
  daylight: { t: 'Денне світло', unit: 'хв надворі', fmt: n0 },
};

// ---------- дані ----------

async function load() {
  if (loading) return;
  loading = true;
  try {
    if (MOCK) {
      D = prep(await fake());
    } else {
      const { data, error } = await sb.rpc('sport_overview');
      if (error) throw error;
      D = prep(data);
      try { localStorage.setItem(CACHE, JSON.stringify({ data, at: new Date().toISOString() })); } catch { /* */ }
      loadX();
    }
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  loading = false;
  render();
}

function prep(raw) {
  const d = structuredClone(raw || {});
  d.days ||= [];
  d.weeks ||= [];
  // демо показує «сьогодні» лише до поточної хвилини: пізніших тренувань ще не було
  d.activities = (d.activities || []).filter((a) => !MOCK || Date.parse(a.start_at) <= Date.now());
  d.today ||= d.days.at(-1)?.d || iso(new Date());
  d.byDay = Object.fromEntries(d.days.map((x) => [x.d, x]));
  // демо несе маршрути, профілі й вправи в тому самому файлі
  if (d.details) { X = d.details; delete d.details; }
  return d;
}

// ---------- малювання ----------

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = `<div class="sp">${err ? `<section class="card"><h2>Спорт</h2><p class="empty">Не вдалось завантажити: ${esc(err)}</p></section>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>'}</div>`;
    return;
  }
  const today = D.byDay[D.today] || { d: D.today };
  const wk = weekInfo();
  for (const k of Object.keys(CH)) delete CH[k];
  const F = filtered();
  root.innerHTML = `<div class="sp">
    ${err ? `<p class="sp-warn">Показую збережене: ${esc(err)}</p>` : ''}
    <div class="sp-grid">
      ${cardToday(today)}
      ${cardWeek(wk)}
      ${cardRecovery()}
      ${cardDaily()}
      ${cardZones()}
      ${cardHr()}
      ${cardActivities(F)}
      ${sportCards(F.list)}
      ${cardList(F)}
      ${cardWeeks()}
    </div>
    <p class="sp-foot">${footer()}</p>
  </div>`;
  drawCharts();
  if (S.type && kindOf(S.type) === 'dist') drawSportMap(F.list);
}

function footer() {
  const p = [];
  if (D.data_until) p.push(`годинник до ${fmtDT.format(new Date(D.data_until))}`);
  if (D.since) p.push(`дані з ${fmtDay.format(day(D.since))}`);
  if (D.goals?.note) p.push(esc(D.goals.note));
  return p.join(' · ');
}

function ring(frac) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, frac));
  return `<svg class="sp-ring" viewBox="0 0 80 80" aria-hidden="true">
    <circle cx="40" cy="40" r="${r}" class="bg"/>
    <circle cx="40" cy="40" r="${r}" class="fg${frac >= 1 ? ' done' : ''}" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 40 40)"/>
  </svg>`;
}

function cardToday(t) {
  const steps = t.steps || 0;
  const left = STEP_GOAL - steps;
  const now = new Date();
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Kyiv' }).format(now));
  const note = left <= 0 ? `Ціль є, +${n0(-left)} понад ${n0g()}`
    : `Ще ${n0(left)} кроків ≈ ${Math.max(5, Math.round(left / 100 / 5) * 5)} хв ходьби${hour >= 18 ? ', вечірня прогулянка закриє' : ''}`;
  const last7 = lastDays(7, true).map((x) => x.steps);
  return `<section class="card sp-today">
    <h2>Сьогодні</h2>
    <div class="sp-hero">
      <div class="sp-ringwrap">${ring(steps / STEP_GOAL)}<span>${Math.round((steps / STEP_GOAL) * 100)}%</span></div>
      <div>
        <div class="sp-big">${n0(steps)}<small> / ${n0g()}</small></div>
        <p class="sp-note">${note}</p>
      </div>
    </div>
    <div class="sp-kv">
      ${kv('Активні ккал', n0(t.kcal), 'ккал')}
      ${kv('Вправи', n0(t.ex), `хв з ${EX_GOAL}`)}
      ${kv('Світло', n0(t.daylight), 'хв')}
      ${kv('Сер. за 7 дн.', n0(avg(last7)), 'кроків')}
    </div>
  </section>`;
}

const kv = (k, v, u) => `<div><span class="k">${k}</span><span class="v">${v}</span><span class="u">${u}</span></div>`;

function lastDays(n, excludeToday = false) {
  const end = excludeToday ? addDays(D.today, -1) : D.today;
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const d = addDays(end, -i); out.push(D.byDay[d] || { d }); }
  return out;
}

function weekInfo() {
  const t = day(D.today);
  const mon = addDays(D.today, -((t.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => { const d = addDays(mon, i); return D.byDay[d] || { d, future: d > D.today }; });
  const past = days.filter((x) => x.d <= D.today);
  const acts = D.activities.filter((a) => kyivDay(a.start_at) >= mon && kyivDay(a.start_at) <= D.today);
  // порівняння лише завершених днів (сьогодні ще не закінчилось) з тими самими днями минулого тижня
  const done = past.filter((x) => x.d < D.today);
  const prevDays = done.map((x) => D.byDay[addDays(x.d, -7)]).filter(Boolean);
  return { mon, days, past, done, prevDays, acts, strength: acts.filter((a) => a.type === 'strength').length };
}

function cardWeek(w) {
  const hit = w.past.filter((x) => (x.steps || 0) >= STEP_GOAL).length;
  const ok = w.strength >= 2;
  const kcal = sum(w.past.map((x) => x.kcal));
  const ex = sum(w.past.map((x) => x.ex));
  const elapsed = w.past.length;
  const cmp = (key) => {
    if (!w.done.length || w.prevDays.length < w.done.length) return 'без порівняння';
    const cur = sum(w.done.map((x) => x[key]));
    const prev = sum(w.prevDays.map((x) => x[key]));
    if (!prev) return '';
    const p = Math.round(((cur - prev) / prev) * 100);
    const span = w.done.length === 1 ? 'за 1 дн.' : `за ${w.done.length} дн.`;
    if (Math.abs(p) < 10) return `<span class="sp-d">як минулого ${span}</span>`;
    return `<span class="sp-d ${p > 0 ? 'up' : 'down'}">${p > 0 ? '+' : ''}${p}% до минулого ${span}</span>`;
  };
  return `<section class="card sp-week">
    <h2>Цей тиждень</h2>
    <div class="sp-dots">${w.days.map((x) => {
      const s = x.steps || 0;
      const cls = x.future ? 'fut' : s >= STEP_GOAL ? 'hit' : s >= STEP_GOAL / 2 ? 'half' : 'low';
      const st = w.acts.some((a) => a.type === 'strength' && kyivDay(a.start_at) === x.d);
      return `<div class="sp-dot ${cls}${x.d === D.today ? ' now' : ''}" title="${esc(fmtDay.format(day(x.d)))}: ${x.future ? 'ще не було' : `${n0(s)} кроків`}">
        <i style="--h:${x.future ? 0 : Math.min(1, s / STEP_GOAL)}"></i>${st ? '<b title="силове"></b>' : ''}<span>${fmtDow.format(day(x.d)).slice(0, 2)}</span></div>`;
    }).join('')}</div>
    <div class="sp-wrow">
      <div><span class="v">${hit}<small> з ${elapsed}</small></span><span class="k">днів з ${n0g()}+</span></div>
      <div><span class="v ${ok ? 'ok' : ''}">${w.strength}<small> з 2-3</small></span><span class="k">силових</span></div>
    </div>
    <div class="sp-kv">
      ${kv('Активні ккал', n0(kcal), cmp('kcal'))}
      ${kv('Хвилини вправ', n0(ex), cmp('ex'))}
    </div>
  </section>`;
}

function trend(key, lowerBetter) {
  const n = S.rec;
  const rows = lastDays(n);
  const vals = rows.map((x) => x[key]);
  const last7 = avg(vals.slice(-7));
  const prev7 = avg(vals.slice(-14, -7));
  const all = avg(vals);
  let delta = '';
  if (last7 != null && prev7 != null) {
    const d = last7 - prev7;
    const big = key === 'hrv' ? Math.abs(d) >= Math.max(4, prev7 * 0.1) : Math.abs(d) >= 3;
    const good = lowerBetter ? d < 0 : d > 0;
    delta = Math.abs(d) < 0.5 ? '<span class="sp-d">як тиждень раніше</span>'
      : `<span class="sp-d ${big ? (good ? 'up' : 'down') : ''}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(0)} проти тижня раніше</span>`;
  }
  return { rows, last7, all, delta };
}

function cardRecovery() {
  const r = trend('rhr', true);
  const h = trend('hrv', false);
  return `<section class="card sp-recov sp-wide">
    <div class="row between"><h2>Відновлення</h2>
      <div class="seg sp-seg" data-rec>${[14, 30].map((n) => `<button type="button" data-rec="${n}" class="${S.rec === n ? 'on' : ''}">${n} дн.</button>`).join('')}</div></div>
    <div class="sp-recrow">
      <div class="sp-recm">
        <span class="k">Пульс спокою</span>
        <span class="sp-big sm">${n0(r.last7)}<small> уд./хв</small></span>
        ${r.delta}
        <div class="sp-spark" data-spark="rhr"></div>
        <p class="sp-hint">Нижчий = серце відпочиває. Ріст на 5+ кілька днів поспіль часто від недосипу, стресу, алкоголю чи застуди.</p>
      </div>
      <div class="sp-recm">
        <span class="k">HRV</span>
        <span class="sp-big sm">${n0(h.last7)}<small> мс</small></span>
        ${h.delta}
        <div class="sp-spark" data-spark="hrv"></div>
        <p class="sp-hint">Вищий за твою звичну норму = відновився. Помітне падіння = організм під навантаженням. Порівнюй лише із собою.</p>
      </div>
    </div>
    <p class="sp-hint">Середнє за 7 днів; лінія показує ${S.rec} днів, пунктир = твоя середня за цей час. Не медичний висновок.</p>
  </section>`;
}

function cardDaily() {
  const m = METRICS[S.metric];
  const rows = rangeRows();
  const vals = rows.map((x) => x[S.metric]).filter((v) => v != null);
  const hit = m.goal ? rows.filter((x) => (x[S.metric] || 0) >= m.goal).length : null;
  return `<section class="card sp-daily sp-wide">
    <div class="row between sp-head"><h2>По днях</h2>
      <div class="seg sp-seg">${[14, 30, 0].map((n) => `<button type="button" data-range="${n}" class="${S.range === n ? 'on' : ''}">${n ? `${n} дн.` : 'Усе'}</button>`).join('')}</div></div>
    <div class="sp-chips">${Object.entries(METRICS).map(([k, x]) => `<button type="button" class="pill ${S.metric === k ? 'on' : ''}" data-metric="${k}">${x.t}</button>`).join('')}</div>
    <div class="sp-sum">
      <span>У середньому <b>${n0(avg(vals))}</b> ${m.unit} на день</span>
      ${hit != null ? `<span>Ціль ${m.goalLabel}: <b>${hit}</b> з ${rows.filter((x) => x.points).length} днів</span>` : ''}
    </div>
    <div class="sp-chart" data-chart="daily"></div>
  </section>`;
}

function rangeRows() {
  if (!S.range) return D.days;
  return lastDays(Math.min(S.range, D.days.length || S.range));
}

function cardZones() {
  const p = D.peaks;
  if (!p || !p.hours) return `<section class="card sp-zones"><h2>Як високо піднімався пульс</h2><p class="empty">Ще немає пульсу за 30 днів.</p></section>`;
  const names = ['легка', 'аеробна', 'темпова', 'поріг', 'максимум'];
  const zones = p.zones || [];
  const max = Math.max(1, ...zones.map((z) => z.hours), p.below || 0);
  const row = (label, range, h, cls) => `<div class="sp-zrow ${cls}"><span class="zl">${label}<small>${range}</small></span>
    <span class="zb"><i style="width:${(h / max) * 100}%"></i></span><span class="zv">${h} год</span></div>`;
  return `<section class="card sp-zones">
    <h2>Як високо піднімався пульс</h2>
    <p class="sp-hint lead">Скільки годин за ${p.days} днів пульс хоч раз доходив до зони. Це не час у зоні: годинник віддає лише мінімум, середнє й максимум за годину. Зони від ${D.goals?.hr_max || 193} (220 мінус вік).</p>
    <div class="sp-zlist">
      ${zones.slice().reverse().map((z, i) => row(`Зона ${z.z} · ${names[z.z - 1]}`, `від ${z.from}`, z.hours, `z${z.z}`)).join('')}
      ${row('Спокій', `до ${zones[0]?.from || 97}`, p.below || 0, 'z0')}
    </div>
  </section>`;
}

function cardHr() {
  return `<section class="card sp-hr sp-wide">
    <div class="row between sp-head"><h2>Пульс по днях</h2>
      <span class="sp-legend"><i class="lg-band"></i>мін-макс <i class="lg-avg"></i>середній <i class="lg-rhr"></i>спокою</span></div>
    <div class="sp-chart" data-chart="hr"></div>
    <p class="sp-hint">Порожній день = годинника не було на руці або дані ще не доїхали.</p>
  </section>`;
}

// ---------- історія тренувань ----------

const year = (a) => kyivDay(a.start_at).slice(0, 4);
const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const agoTxt = (d) => { const n = daysBetween(d, D.today); return n <= 0 ? 'сьогодні' : n === 1 ? 'вчора' : `${n} дн. тому`; };
const hrs = (s) => { const h = s / 3600; return h >= 10 ? `${n0(h)} год` : `${h.toFixed(1).replace('.', ',')} год`; };
const shortDate = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Kyiv' });
const monShort = new Intl.DateTimeFormat('uk-UA', { month: 'short' });

// темп: біг і ходьба хв/км, велосипед км/год, плавання за 100 м
function pace(a) {
  if (!a.distance_m || !a.duration_s || a.distance_m < 200) return '';
  const mm = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}`;
  if (['run', 'walk', 'hike'].includes(a.type)) return `${mm(a.duration_s / (a.distance_m / 1000))} /км`;
  if (a.type === 'swim') return `${mm(a.duration_s / (a.distance_m / 100))} /100 м`;
  if (['ride', 'ski', 'skate', 'rowing'].includes(a.type)) return `${(a.distance_m / 1000 / (a.duration_s / 3600)).toFixed(1).replace('.', ',')} км/год`;
  return '';
}

function stats(list) {
  const x = { n: list.length, s: 0, m: 0, kcal: 0, hr: [], longest: null, farthest: null, last: null, first: null };
  for (const a of list) {
    x.s += a.duration_s || 0;
    x.m += a.distance_m || 0;
    x.kcal += a.kcal || 0;
    if (a.avg_hr) x.hr.push(a.avg_hr);
    if (!x.longest || (a.duration_s || 0) > (x.longest.duration_s || 0)) x.longest = a;
    if (a.distance_m && (!x.farthest || a.distance_m > x.farthest.distance_m)) x.farthest = a;
    if (!x.last || a.start_at > x.last.start_at) x.last = a;
    if (!x.first || a.start_at < x.first.start_at) x.first = a;
  }
  x.hr = avg(x.hr);
  return x;
}

// стовпчики по місяцях: висота = години (для дистанційних видів кілометри), підпис = кількість
function monthBars(list, yr, byKm = false) {
  if (!list.length) return '';
  const by = {};
  for (const a of list) { const k = kyivDay(a.start_at).slice(0, 7); const x = (by[k] ||= { n: 0, s: 0 }); x.n++; x.s += (byKm ? (a.distance_m || 0) / 1000 * 3600 : a.duration_s) || 0; }
  const end = D.today.slice(0, 7);
  let cur = yr ? `${yr}-01` : Object.keys(by).sort()[0];
  const last = yr ? (yr === end.slice(0, 4) ? end : `${yr}-12`) : end;
  const months = [];
  while (cur <= last) {
    months.push(cur);
    const [y, m] = cur.split('-').map(Number);
    cur = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  }
  const max = Math.max(...months.map((k) => by[k]?.s || 0), 1);
  const many = months.length > 14;
  return `<div class="sp-mbars${many ? ' many' : ''}" role="img" aria-label="Тренування по місяцях">${months.map((k) => {
    const x = by[k] || { n: 0, s: 0 };
    const dt = new Date(`${k}-15T12:00:00`);
    const lab = !many ? monShort.format(dt).replace('.', '') : k.endsWith('-01') ? k.slice(0, 4) : '';
    return `<div class="mb" title="${esc(fmtMonth.format(dt))}: ${x.n ? `${x.n} трен., ${byKm ? km(x.s / 3.6) : hrs(x.s)}` : 'нічого'}">
      <span class="v">${x.n || ''}</span><i style="height:${x.s ? Math.max(4, (x.s / max) * 100) : 0}%"></i><span class="l">${lab}</span></div>`;
  }).join('')}</div>`;
}

// фільтр історії: вид і рік
function filtered() {
  const all = D.activities;
  if (S.type && !all.some((a) => a.type === S.type)) S.type = '';
  const ofType = all.filter((a) => !S.type || a.type === S.type);
  const years = [...new Set(ofType.map(year))].sort().reverse();
  if (S.year && !years.includes(S.year)) S.year = '';
  const list = ofType.filter((a) => !S.year || year(a) === S.year);
  const inYear = all.filter((a) => !S.year || year(a) === S.year);
  return { all, ofType, years, list, inYear };
}

function cardActivities({ all, ofType, years, list, inYear }) {
  const src = D.sources || {};
  if (!all.length) {
    return `<section class="card sp-acts sp-full">
      <h2>Тренування</h2>
      <p class="sp-empty-lead">Тренувань поки немає: годинник не надсилає їх у LIFE, а Strava ще не підключена.</p>
      <ol class="sp-howto">
        <li><b>Strava, уся історія.</b> strava.com → Settings → My Account → Download or Delete Your Account → Request your archive. Коли прийде лист, завантаж zip; імпорт архіву окремий модуль (див. <code>docs/modules/sport.md</code>).</li>
        <li><b>Годинник, нові тренування.</b> Health Auto Export → автоматизація «LIFE workouts»: увімкнена, тип Workouts, той самий URL і ключ, що в «LIFE metrics».</li>
        <li><b>Словами.</b> Напиши боту в Telegram «поплавав 40 хв» чи «силове 50 хв, верх», і він запише.</li>
      </ol>
    </section>`;
  }
  // чипи видів: кількість за вибраний рік (або за весь час)
  const tc = {};
  for (const a of inYear) tc[a.type] = (tc[a.type] || 0) + 1;
  if (S.type && !tc[S.type]) tc[S.type] = 0;
  const types = Object.entries(tc).sort((a, b) => b[1] - a[1]);
  const typeChips = `<div class="sp-chips sp-types">${[['', inYear.length], ...types].map(([t, n]) => `<button type="button" class="pill ${S.type === t ? 'on' : ''}${t ? ` t-${kls(t)}` : ''}" data-type="${esc(t)}">${t ? `<span class="ic sm">${typeIcon(t)}</span>` : ''}${t ? esc(tName(t)) : 'Усі'} <small>${n}</small></button>`).join('')}</div>`;
  const yc = {};
  for (const a of ofType) yc[year(a)] = (yc[year(a)] || 0) + 1;
  const yearChips = years.length > 1 ? `<div class="sp-chips sp-years">${[['', ofType.length], ...years.map((y) => [y, yc[y]])].map(([y, n]) => `<button type="button" class="pill ${S.year === y ? 'on' : ''}" data-year="${y}">${y || 'Весь час'} <small>${n}</small></button>`).join('')}</div>` : '';

  const st = stats(list);
  const span = st.first ? Math.max(1, daysBetween(kyivDay(st.first.start_at), D.today)) : 1;
  const perMonth = st.n / Math.max(1, span / 30.4);
  const isDist = S.type ? TYPES[S.type]?.dist : st.m > 0;
  const tiles = [
    ['Тренувань', n0(st.n), perMonth >= 0.95 ? `~${perMonth.toFixed(perMonth < 10 ? 1 : 0).replace('.', ',')} на місяць` : `раз на ${n0(span / Math.max(1, st.n))} дн.`],
    ['Час разом', hrs(st.s), st.n ? `в середньому ${dur(st.s / st.n)}` : ''],
    isDist && st.m ? ['Дистанція', km(st.m), st.n ? `в середньому ${km(st.m / st.n)}` : ''] : null,
    st.hr ? ['Середній пульс', n0(st.hr), 'уд./хв за тренування'] : null,
    st.kcal ? ['Ккал', n0(st.kcal), 'активних, за годинником'] : null,
    st.last ? ['Останнє', agoTxt(kyivDay(st.last.start_at)), shortDate.format(new Date(st.last.start_at))] : null,
  ].filter(Boolean);
  const recs = S.type && st.n > 1 ? [
    st.longest?.duration_s ? `Найдовше: <b>${dur(st.longest.duration_s)}</b> · ${esc(shortDate.format(new Date(st.longest.start_at)))}` : '',
    isDist && st.farthest ? `Найдальше: <b>${km(st.farthest.distance_m)}</b> · ${esc(shortDate.format(new Date(st.farthest.start_at)))}` : '',
  ].filter(Boolean) : [];

  // по видах: лише коли вид не вибрано
  let byType = '';
  if (!S.type) {
    const g = {};
    for (const a of inYear) (g[a.type] ||= []).push(a);
    const rows = Object.entries(g).map(([t, xs]) => [t, stats(xs)]).sort((a, b) => b[1].s - a[1].s);
    const maxS = Math.max(...rows.map((r) => r[1].s), 1);
    byType = `<h3 class="sp-sub">По видах${S.year ? ` за ${S.year}` : ''}</h3>
      <div class="sp-bytype">${rows.map(([t, x]) => `<button type="button" class="sp-trow t-${kls(t)}" data-type="${esc(t)}">
        <span class="ic">${typeIcon(t)}</span>
        <span class="nm"><b>${esc(tName(t))}</b><small>${x.n} · ${agoTxt(kyivDay(x.last.start_at))}</small></span>
        <span class="bar"><i style="width:${Math.max(3, (x.s / maxS) * 100)}%"></i></span>
        <span class="num">${hrs(x.s)}${x.m && TYPES[t]?.dist ? `<small>${km(x.m)}</small>` : ''}</span>
      </button>`).join('')}</div>`;
  }

  const hints = [];
  if (!src.watch_workouts) hints.push('З годинника тренування не приходять: у Health Auto Export увімкни автоматизацію «LIFE workouts» (тип Workouts), тоді нові тренування з\'являтимуться самі.');
  if (!src.strava) hints.push('Історії Strava ще немає: strava.com → Settings → My Account → Request your archive, далі імпорт за <code>docs/modules/sport.md</code>.');
  const firstAll = all.reduce((m, a) => (a.start_at < m ? a.start_at : m), all[0].start_at);
  const title = S.type ? tName(S.type) : 'Усі тренування';
  return `<section class="card sp-acts sp-full${S.type ? ` t-${kls(S.type)}` : ''}">
    <div class="row between sp-head"><h2>Історія тренувань</h2><span class="sp-count">${all.length} з ${esc(shortDate.format(new Date(firstAll)))}${src.strava_last ? ` · Strava до ${fmtDay.format(new Date(src.strava_last))}` : ''}</span></div>
    ${typeChips}
    ${yearChips}
    <div class="sp-hsum">
      <div class="sp-htitle">${S.type ? `<span class="ic">${typeIcon(S.type)}</span>` : ''}<b>${esc(title)}</b>${S.year ? `<small>${S.year}</small>` : ''}</div>
      ${st.n ? `<div class="sp-kpis">${tiles.map(([k, v, u]) => `<div><span class="k">${k}</span><span class="v">${v}</span>${u ? `<span class="u">${esc(u)}</span>` : ''}</div>`).join('')}</div>
      ${recs.length ? `<p class="sp-recs">${recs.join('<span class="dot">·</span>')}</p>` : ''}
      <h3 class="sp-sub">По місяцях <small>висота = ${isDist && st.m ? 'кілометри' : 'час'}, число = скільки разів</small></h3>
      ${monthBars(list, S.year, !!(S.type && isDist && st.m))}` : '<p class="sp-hint">Немає тренувань за цим фільтром.</p>'}
    </div>
    ${byType}
    ${hints.map((h) => `<p class="sp-hint">${h}</p>`).join('')}
  </section>`;
}

// компактний журнал: один рядок на тренування, головне тут статистика вище; тап відкриває картку тренування
const rowDate = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: 'Europe/Kyiv' });
const rowTime = new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' });
function cardList({ list }) {
  if (!list.length) return '';
  const isDist = S.type ? !!TYPES[S.type]?.dist : list.some((a) => a.distance_m);
  const shown = list.slice(0, S.shown);
  const has = (k) => shown.some((a) => a[k]);
  const cols = [
    ['dt', 'Коли'], ['nm', 'Тренування'], ['du', 'Час'],
    isDist ? ['km', 'Км'] : null, isDist ? ['sp', S.type === 'ride' || !S.type ? 'Швидкість' : 'Темп'] : null,
    isDist && has('elevation_m') ? ['el', 'Набір'] : null,
    has('avg_hr') ? ['hr', 'Пульс'] : null, has('kcal') ? ['kc', 'Ккал'] : null,
  ].filter(Boolean);
  const cell = (a, k) => {
    if (k === 'dt') { const d = new Date(a.start_at); return `${esc(rowDate.format(d))}${year(a) !== D.today.slice(0, 4) ? ` ${year(a).slice(2)}` : ''}<small>${esc(rowTime.format(d))}</small>`; }
    if (k === 'nm') {
      const tags = X ? [(X.routes || []).some((r) => r.id === a.id) ? 'маршрут' : '', (X.exercises || []).some((w) => w.id === a.id) ? 'вправи' : ''].filter(Boolean) : [];
      return `<span class="ic sm">${typeIcon(a.type)}</span><b>${esc(actName(a))}</b>${tags.map((t) => `<em>${t}</em>`).join('')}`;
    }
    if (k === 'du') return dur(a.duration_s);
    if (k === 'km') return a.distance_m ? `${n1(a.distance_m / 1000)}<i class="u"> км</i>` : '–';
    if (k === 'sp') return !a.distance_m ? '–' : plausible(a) ? esc(pace(a)).replace(' км/год', '<i class="u"> км/год</i>') : '<span class="gps" title="Швидкість нереальна: стрибок GPS (РЕБ) чи трекер у машині">GPS?</span>';
    if (k === 'el') return a.elevation_m ? `↑${n0(a.elevation_m)}` : '–';
    if (k === 'hr') return a.avg_hr ? `<i class="u">пульс </i>${n0(a.avg_hr)}${a.max_hr ? `<small>/${n0(a.max_hr)}</small>` : ''}` : '–';
    if (k === 'kc') return a.kcal ? n0(a.kcal) : '–';
    return '';
  };
  return `<section class="card sp-full sp-listcard${S.type ? ` t-${kls(S.type)}` : ''}">
    <div class="row between sp-head"><h2>Журнал${S.type ? `: ${esc(tName(S.type).toLowerCase())}` : ''}${S.year ? ` за ${S.year}` : ''}</h2><span class="sp-count">${list.length} · тап відкриває тренування</span></div>
    <div class="sp-log" style="--cols:${cols.length};--hide:${cols.filter(([k]) => k === 'el' || k === 'kc').length}">
      <div class="sp-lr hd">${cols.map(([k, t]) => `<span class="c-${k}">${t}</span>`).join('')}</div>
      ${shown.map((a) => `<div class="sp-lr t-${esc(a.type)}" data-act="${esc(a.id)}" tabindex="0" role="button" aria-label="Відкрити: ${esc(actName(a))}">${cols.map(([k]) => `<span class="c-${k}">${cell(a, k)}</span>`).join('')}</div>`).join('')}
    </div>
    ${list.length > S.shown ? `<button type="button" class="btn sp-more" data-more>Ще ${Math.min(30, list.length - S.shown)} з ${list.length - S.shown}</button>` : ''}
  </section>`;
}

// ---------- свій вид спорту: мапа, рекорди, ритм, вправи (RPC sport_details) ----------

const HUE = {
  ride: '--c-meds', ski: '--c-meds', skate: '--c-meds', walk: '--c-food', hike: '--c-food', run: '--c-diary',
  swim: '--c-health', rowing: '--c-health', squash: '--c-recipes', tennis: '--c-recipes', padel: '--c-recipes', table_tennis: '--c-recipes',
  hiit: '--c-money', elliptical: '--c-money', stairs: '--c-money', yoga: '--c-sleep', stretch: '--c-sleep', dance: '--c-sleep',
  volleyball: '--c-pet', football: '--c-pet', basketball: '--c-pet', climbing: '--c-pet',
};
const cssVar = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';
const hueOf = (t) => cssVar(HUE[t] || '--c-body');
const GAMES = ['squash', 'tennis', 'padel', 'table_tennis', 'volleyball', 'football', 'basketball'];
const kindOf = (t) => (t === 'swim' ? 'swim' : t === 'strength' ? 'strength' : GAMES.includes(t) ? 'game' : TYPES[t]?.dist ? 'dist' : 'other');
const kmh = (a) => (a.distance_m && a.duration_s ? (a.distance_m / 1000) / (a.duration_s / 3600) : null);
// швидше за це вид не буває: такі записи (поїздка машиною, забутий трекер) у рекорди й графіки не йдуть
const MAX_KMH = { ride: 45, run: 22, walk: 9, hike: 9, swim: 6, ski: 80, skate: 30, rowing: 20 };
const plausible = (a) => { const v = kmh(a); return v == null || v <= (MAX_KMH[a.type] || 60); };
const n1 = (v) => (v == null ? '–' : v.toFixed(1).replace('.', ','));
const median = (a) => { const x = a.filter((v) => v != null).sort((p, q) => p - q); return x.length ? (x.length % 2 ? x[(x.length - 1) / 2] : (x[x.length / 2 - 1] + x[x.length / 2]) / 2) : null; };
const VERB = { ride: 'катаюсь', run: 'бігаю', walk: 'гуляю', hike: 'ходжу в походи', ski: 'катаюсь', skate: 'катаюсь', rowing: 'веслую' };
// з чим порівняти сумарну дистанцію
const TRIPS = [['ширина Ла-Маншу', 34], ['марафон', 42], ['довжина Дністра', 1362], ['довжина Дніпра', 2201],
  ['довжина Дунаю', 2850], ['ширина Атлантики', 5000], ['довжина Нілу', 6650], ['навколо Землі', 40075]];
// кошики дистанцій, км
const BUCKETS = { ride: [10, 20, 30, 50, 80], run: [3, 5, 8, 12, 21.1], walk: [3, 6, 10, 15, 25], hike: [5, 10, 15, 20, 30], swim: [0.5, 1, 1.5, 2, 3] };

let X = null;        // sport_details(): routes, exercises, series (+ acts у демо)
let xLoading = false;
const ACT = new Map(); // id → повне тренування для картки
const CH = {};         // дані графіків, що малюються після розкладки
let spMap = null, spMapEl = null, spMapKey = '', spTiles = null;
let dMap = null;

async function loadX() {
  if (MOCK || xLoading) return;
  xLoading = true;
  try {
    const { data, error } = await sb.rpc('sport_details');
    if (error) throw error;
    X = data;
    try { localStorage.setItem(XCACHE, JSON.stringify(data)); } catch { /* великий кеш не обов'язковий */ }
  } catch { /* без деталей розділ працює як раніше */ }
  xLoading = false;
  if (S.type) render();
}

const routesOf = (list) => {
  const ids = new Set(list.map((a) => a.id));
  return (X?.routes || []).filter((r) => ids.has(r.id) && r.p?.length);
};
// прев'ю маршруту = відрізки (між ними GPS глушили); старий формат = один відрізок
const segsOf = (r) => (Array.isArray(r.p?.[0]?.[0]) ? r.p : [r.p]);
const hasSeries = (id) => (X?.series || []).includes(id) || !!X?.acts?.[id]?.series?.length;

function sportCards(list) {
  const t = S.type;
  if (!t || !list.length) return '';
  const k = kindOf(t);
  const out = [];
  if (k === 'dist' || k === 'swim') {
    if (k === 'dist') out.push(cardMap(list));
    out.push(cardRecords(list), cardDist(list), cardSpeed(list));
  }
  if (k === 'strength') out.push(cardExercises(list));
  if (k === 'game' || k === 'other') out.push(cardIntensity(list));
  out.push(cardRegular(list), cardRhythm(list));
  // остання картка дотягується до кінця ряду, щоб у сітці не лишалось порожніх клітинок
  let n = 0;
  for (const c of out) n = /\bsp-full\b/.test(c) ? 0 : n + 1;
  const f3 = 3 - ((n - 1) % 3), f2 = 2 - ((n - 1) % 2);
  if (n) out[out.length - 1] = out[out.length - 1].replace('class="card ', `class="card sp-f3-${f3} sp-f2-${f2} `);
  return out.join('');
}

function cardMap(list) {
  const rs = routesOf(list);
  const total = sum(list.map((a) => a.distance_m)) / 1000;
  const trip = [...TRIPS].reverse().find(([, d]) => total >= d);
  const fun = trip ? (total / trip[1] >= 2 ? `≈ ${n1(total / trip[1])} × ${trip[0]}` : `більше, ніж ${trip[0]}`) : '';
  if (!rs.length) {
    return `<section class="card sp-full sp-mapcard t-${kls(S.type)}"><h2>Де я ${VERB[S.type] || 'тренуюсь'}</h2>
      <p class="sp-hint">${X ? 'Маршрутів для цього виду поки немає: у Strava не було GPS або файл без треку.' : 'Завантажую маршрути…'}</p></section>`;
  }
  return `<section class="card sp-full sp-mapcard t-${kls(S.type)}">
    <div class="row between sp-head"><h2>Де я ${VERB[S.type] || 'тренуюсь'}</h2>
      <div class="seg sp-seg">${[['bw', 'Ч/б'], ['sat', 'Супутник']].map(([b, l]) => `<button type="button" data-base="${b}" class="${S.base === b ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <p class="sp-hint lead">${rs.length} ${rs.length === list.length ? '' : `з ${list.length} `}маршрутів${S.year ? ` за ${S.year}` : ''}, разом <b>${n0(total)} км</b>${fun ? ` · ${fun}` : ''}. Де ліній більше, там я буваю частіше. Тап по лінії відкриває тренування.</p>
    <div class="sp-mapbox"><div id="sp-map" class="sp-map base-${S.base}"></div></div>
  </section>`;
}

function recTile(k, a, v, u) {
  if (!a) return '';
  return `<button type="button" class="sp-rec t-${esc(a.type)}" data-act="${esc(a.id)}"><span class="k">${k}</span><span class="v">${v}</span>
    <span class="u">${esc(shortDate.format(new Date(a.start_at)))}${u ? ` · ${u}` : ''}</span></button>`;
}

function cardRecords(list) {
  const t = S.type;
  const withD = list.filter((a) => a.distance_m && a.duration_s && plausible(a));
  const by = (arr, f) => arr.reduce((m, a) => (f(a) != null && (m == null || f(a) > f(m)) ? a : m), null);
  const minD = t === 'ride' ? 5000 : t === 'swim' ? 300 : 1000;
  const far = by(withD, (a) => a.distance_m);
  const fast = by(withD.filter((a) => a.distance_m >= minD), kmh);
  const climb = by(list.filter((a) => a.elevation_m), (a) => a.elevation_m);
  const long = by(list, (a) => a.duration_s);
  const speedTxt = (a) => (t === 'ride' ? `${n1(kmh(a))} км/год` : pace(a));
  return `<section class="card sp-records t-${kls(t)}">
    <h2>Рекорди</h2>
    <div class="sp-recgrid">
      ${recTile('Найдальше', far, km(far?.distance_m), far ? dur(far.duration_s) : '')}
      ${recTile(t === 'ride' ? 'Найшвидше' : 'Найкращий темп', fast, fast ? speedTxt(fast) : '', fast ? km(fast.distance_m) : '')}
      ${t === 'swim' ? '' : recTile('Найбільший набір', climb, climb ? `↑${n0(climb.elevation_m)} м` : '', climb ? km(climb.distance_m) : '')}
      ${recTile('Найдовше', long, dur(long?.duration_s), long ? km(long.distance_m) : '')}
    </div>
  </section>`;
}

function cardDist(list) {
  const t = S.type;
  const edges = BUCKETS[t] || BUCKETS.walk;
  const xs = list.filter((a) => a.distance_m).map((a) => a.distance_m / 1000);
  if (xs.length < 2) return '';
  const cnt = Array(edges.length + 1).fill(0);
  for (const v of xs) cnt[edges.findIndex((e) => v < e) === -1 ? edges.length : edges.findIndex((e) => v < e)]++;
  const lab = (i) => {
    const f = (v) => (t === 'swim' ? `${n0(v * 1000)}` : String(v).replace('.', ','));
    return i === 0 ? `до ${f(edges[0])}` : i === edges.length ? `${f(edges.at(-1))}+` : `${f(edges[i - 1])}-${f(edges[i])}`;
  };
  const max = Math.max(...cnt, 1);
  const top = cnt.indexOf(Math.max(...cnt));
  return `<section class="card sp-distc t-${kls(t)}">
    <h2>Яку дистанцію зазвичай</h2>
    <p class="sp-hint lead">Найчастіше ${lab(top)} ${t === 'swim' ? 'м' : 'км'}, медіана <b>${t === 'swim' ? `${n0(median(xs) * 1000)} м` : `${n1(median(xs))} км`}</b>.</p>
    <div class="sp-mbars sp-hist">${cnt.map((c, i) => `<div class="mb${i === top ? ' pk' : ''}" title="${lab(i)} ${t === 'swim' ? 'м' : 'км'}: ${c}">
      <span class="v">${c || ''}</span><i style="height:${c ? Math.max(4, (c / max) * 100) : 0}%"></i><span class="l">${lab(i)}</span></div>`).join('')}</div>
  </section>`;
}

function cardSpeed(list) {
  const t = S.type;
  const isRide = !['run', 'walk', 'hike', 'swim'].includes(t);
  const minD = t === 'ride' ? 3000 : t === 'swim' ? 200 : 800;
  const pts = list.filter((a) => a.distance_m >= minD && a.duration_s && plausible(a)).map((a) => {
    const v = isRide ? kmh(a) : t === 'swim' ? a.duration_s / (a.distance_m / 100) : a.duration_s / (a.distance_m / 1000);
    return { t: Date.parse(a.start_at), y: v, id: a.id };
  }).filter((p) => p.y && Number.isFinite(p.y));
  if (pts.length < 3) return '';
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const fmt = isRide ? (v) => `${n1(v)} км/год` : (v) => `${mmss(v)} ${t === 'swim' ? '/100 м' : '/км'}`;
  const sorted = [...pts].sort((a, b) => a.t - b.t);
  const all = median(pts.map((p) => p.y));
  const recent = median(sorted.slice(-8).map((p) => p.y));
  const better = isRide ? recent > all : recent < all;
  const diff = Math.abs(recent - all) / all;
  CH.speed = { pts: sorted, fmt, lower: !isRide };
  return `<section class="card sp-speedc t-${kls(t)}${CH.speed ? '' : ''}">
    <h2>${isRide ? 'Швидкість' : 'Темп'} по тренуваннях</h2>
    <p class="sp-hint lead">Медіана <b>${fmt(all)}</b>, останні 8: <b>${fmt(recent)}</b>${diff < 0.03 ? ', як завжди' : better ? `, ${isRide ? 'швидше' : 'кращий темп'}` : `, ${isRide ? 'повільніше' : 'темп повільніший'}`}. Лінія = ковзна медіана.</p>
    <div class="sp-chart sp-scatter" data-scatter="speed"></div>
  </section>`;
}

function cardIntensity(list) {
  const pts = list.filter((a) => a.avg_hr).map((a) => ({ t: Date.parse(a.start_at), y: a.avg_hr, id: a.id })).sort((a, b) => a.t - b.t);
  const perH = list.filter((a) => a.kcal && a.duration_s >= 600).map((a) => a.kcal / (a.duration_s / 3600));
  const hot = list.filter((a) => a.avg_hr).reduce((m, a) => (!m || a.avg_hr > m.avg_hr ? a : m), null);
  const long = list.reduce((m, a) => (!m || (a.duration_s || 0) > (m.duration_s || 0) ? a : m), null);
  const hrMax = D.goals?.hr_max || 193;
  const peak = list.filter((a) => a.max_hr).map((a) => a.max_hr);
  if (pts.length >= 3) CH.hr = { pts, fmt: (v) => `${n0(v)} уд./хв`, lower: false };
  return `<section class="card sp-full sp-intens t-${kls(S.type)}">
    <h2>Наскільки інтенсивно</h2>
    <div class="sp-recgrid">
      ${pts.length ? `<div class="sp-rec flat"><span class="k">Пульс зазвичай</span><span class="v">${n0(median(pts.map((p) => p.y)))}</span><span class="u">${Math.round((median(pts.map((p) => p.y)) / hrMax) * 100)}% від макс. ${hrMax}</span></div>` : ''}
      ${peak.length ? `<div class="sp-rec flat"><span class="k">Пік пульсу</span><span class="v">${n0(median(peak))}</span><span class="u">медіана максимумів</span></div>` : ''}
      ${perH.length ? `<div class="sp-rec flat"><span class="k">Ккал за годину</span><span class="v">${n0(median(perH))}</span><span class="u">активних, медіана</span></div>` : ''}
      ${recTile('Найінтенсивніше', hot, hot ? `${n0(hot.avg_hr)} уд./хв` : '', hot ? dur(hot.duration_s) : '')}
      ${recTile('Найдовше', long, dur(long?.duration_s), long?.avg_hr ? `пульс ${n0(long.avg_hr)}` : '')}
    </div>
    ${pts.length >= 3 ? `<h3 class="sp-sub">Середній пульс по тренуваннях <small>лінія = ковзна медіана</small></h3><div class="sp-chart sp-scatter" data-scatter="hr"></div>` : ''}
  </section>`;
}

function cardRhythm(list) {
  const wd = Array(7).fill(0);
  const part = { 'Ранок': 0, 'День': 0, 'Вечір': 0, 'Ніч': 0 };
  const hourOf = (a) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Kyiv' }).format(new Date(a.start_at)));
  for (const a of list) {
    wd[(day(kyivDay(a.start_at)).getDay() + 6) % 7]++;
    const h = hourOf(a);
    part[h >= 5 && h < 11 ? 'Ранок' : h >= 11 && h < 17 ? 'День' : h >= 17 && h < 23 ? 'Вечір' : 'Ніч']++;
  }
  const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
  const max = Math.max(...wd, 1);
  const fav = names[wd.indexOf(Math.max(...wd))];
  const durs = list.map((a) => a.duration_s).filter(Boolean).sort((a, b) => a - b);
  const q = (p) => durs[Math.min(durs.length - 1, Math.floor(durs.length * p))];
  const n = list.length || 1;
  return `<section class="card sp-rhythm t-${kls(S.type)}">
    <h2>Коли і скільки</h2>
    <p class="sp-hint lead">Найчастіше в <b>${fav.toLowerCase()}</b>${durs.length ? `, зазвичай <b>${dur(median(durs))}</b>${durs.length >= 4 ? ` (половина від ${dur(q(0.25))} до ${dur(q(0.75))})` : ''}` : ''}.</p>
    <div class="sp-mbars sp-wd">${wd.map((c, i) => `<div class="mb${c === Math.max(...wd) ? ' pk' : ''}" title="${names[i]}: ${c}"><span class="v">${c || ''}</span><i style="height:${c ? Math.max(4, (c / max) * 100) : 0}%"></i><span class="l">${names[i]}</span></div>`).join('')}</div>
    <div class="sp-parts">${Object.entries(part).filter(([, c]) => c).map(([k, c]) => `<span style="flex:${c}" title="${k}: ${c}"><b>${k}</b> ${Math.round((c / n) * 100)}%</span>`).join('')}</div>
  </section>`;
}

// тижні з тренуванням цього виду за пів року: видно, чи це звичка
function cardRegular(list) {
  const goal = S.type === 'strength' ? (D.goals?.strength_per_week?.[0] || 2) : 1;
  const mon = (d) => addDays(d, -((day(d).getDay() + 6) % 7));
  const cur = mon(D.today);
  const weeks = Array.from({ length: 26 }, (_, i) => addDays(cur, -7 * (25 - i)));
  const c = Object.fromEntries(weeks.map((w) => [w, 0]));
  for (const a of list) { const w = mon(kyivDay(a.start_at)); if (w in c) c[w]++; }
  const hit = weeks.filter((w) => c[w] >= goal).length;
  let streak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) { if (c[weeks[i]] >= goal) streak++; else if (i !== weeks.length - 1) break; }
  const total = weeks.reduce((n, w) => n + c[w], 0);
  // перерви рахуємо по всіх тренуваннях цього виду, разом з поточною (від останнього до сьогодні)
  const days = [...new Set(list.map((a) => kyivDay(a.start_at)))].sort();
  const gap = { n: 0, to: null };
  days.forEach((d, i) => { const n = (i ? daysBetween(days[i - 1], d) : 0) - 1; if (n > gap.n) { gap.n = n; gap.to = d; } });
  if (days.length && daysBetween(days[days.length - 1], D.today) - 1 > gap.n) { gap.n = daysBetween(days[days.length - 1], D.today) - 1; gap.to = D.today; }
  return `<section class="card sp-regular t-${kls(S.type)}">
    <h2>Регулярність</h2>
    <p class="sp-hint lead">За 26 тижнів <b>${hit}</b> з ${goal > 1 ? `${goal}+ тренуваннями` : 'хоча б одним тренуванням'}${streak > 1 ? `, зараз ${streak} тижні поспіль` : ''}.</p>
    <div class="sp-weekgrid">${weeks.map((w) => `<i class="l${Math.min(3, c[w])}${w === cur ? ' now' : ''}" title="${esc(fmtDay.format(day(w)))}: ${c[w] || 'нічого'}"></i>`).join('')}</div>
    <div class="sp-wglab"><span>${esc(fmtDay.format(day(weeks[0])))}</span><span>цей тиждень</span></div>
    ${days.length ? `<div class="sp-recgrid sp-reggrid">
      <div class="sp-rec flat"><span class="k">На тиждень</span><span class="v">${(total / 26).toFixed(1).replace('.', ',')}</span><span class="u">у середньому за 26 тижнів</span></div>
      <div class="sp-rec flat"><span class="k">Найдовша перерва</span><span class="v">${gap.n} дн.</span><span class="u">${!gap.n ? 'без перерв' : gap.to === D.today ? 'триває зараз' : `до ${esc(fmtDay.format(day(gap.to)))}`}</span></div>
      <div class="sp-rec flat"><span class="k">Востаннє</span><span class="v">${esc(agoTxt(days[days.length - 1]))}</span><span class="u">${esc(fmtDay.format(day(days[days.length - 1])))}</span></div>
    </div>` : ''}
  </section>`;
}

function exModel(list) {
  const ids = new Set(list.map((a) => a.id));
  const ws = (X?.exercises || []).filter((w) => ids.has(w.id)).sort((a, b) => a.start_at.localeCompare(b.start_at));
  const ex = new Map();
  const groups = {};
  for (const w of ws) {
    for (const e of w.ex || []) {
      const x = ex.get(e.n) || { n: e.n, g: e.g, times: 0, sets: 0, best: null, first: null, last: null, vol: 0 };
      x.times++;
      x.sets += e.sets.length;
      groups[e.g] = (groups[e.g] || 0) + e.sets.length;
      const top = e.sets.reduce((m, s) => (!m || (s[0] || 0) > (m[0] || 0) || ((s[0] || 0) === (m[0] || 0) && s[1] > m[1]) ? s : m), null);
      if (!x.best || (top[0] || 0) > (x.best.s[0] || 0)) x.best = { s: top, at: w.start_at, id: w.id };
      x.first ||= { s: top, at: w.start_at };
      x.last = { s: top, at: w.start_at, sets: e.sets };
      x.vol += e.sets.reduce((v, s) => v + (s[0] || 0) * s[1], 0);
      ex.set(e.n, x);
    }
  }
  return { ws, ex: [...ex.values()].sort((a, b) => b.sets - a.sets), groups };
}

const setTxt = (s) => (s[0] == null ? `${esc(s[1])} повт.` : `${esc(String(s[0]).replace('.', ','))} кг × ${esc(s[1])}`);

function cardExercises(list) {
  const m = exModel(list);
  if (!m.ws.length) {
    return `<section class="card sp-full sp-exc t-strength"><h2>Вправи</h2>
      <p class="sp-hint">${X ? 'Вправ поки немає: вони з\'являються, коли силове записане в Hevy і пішло в Strava.' : 'Завантажую вправи…'}</p></section>`;
  }
  const gmax = Math.max(...Object.values(m.groups), 1);
  const vol = sum(m.ws.flatMap((w) => (w.ex || []).flatMap((e) => e.sets.map((s) => (s[0] || 0) * s[1]))));
  return `<section class="card sp-full sp-exc t-strength">
    <div class="row between sp-head"><h2>Вправи</h2><span class="sp-count">${m.ws.length} тренувань з Hevy з ${esc(shortDate.format(new Date(m.ws[0].start_at)))}</span></div>
    <div class="sp-exwrap">
      <div>
        <h3 class="sp-sub">Що качаю <small>підходів</small></h3>
        <div class="sp-groups">${Object.entries(m.groups).sort((a, b) => b[1] - a[1]).map(([g, c]) => `<div><span>${esc(g)}</span><span class="bar"><i style="width:${(c / gmax) * 100}%"></i></span><b>${c}</b></div>`).join('')}</div>
        <p class="sp-hint">Піднято разом <b>${n0(vol / 1000)} т</b> (вага × повтори).${Object.keys(m.groups).includes('Ноги') ? '' : ' Ніг у записах немає: після травми це нормально, але повертати обережно, з фізіотерапевтом.'}</p>
      </div>
      <div>
        <h3 class="sp-sub">Найкращий підхід <small>${m.ex.length} вправ</small></h3>
        <ul class="sp-exlist">${m.ex.map((x) => {
          const grow = x.first && x.last && x.first.s[0] && x.last.s[0] && x.last.at !== x.first.at ? x.last.s[0] - x.first.s[0] : null;
          return `<li><span class="nm"><b>${esc(x.n)}</b><small>${esc(x.g)} · ${x.times} р., ${x.sets} підх.</small></span>
          <span class="best"><b>${setTxt(x.best.s)}</b>${grow ? `<small class="${grow > 0 ? 'up' : 'down'}">${grow > 0 ? '+' : ''}${String(grow).replace('.', ',')} кг</small>` : ''}</span></li>`;
        }).join('')}</ul>
      </div>
    </div>
    <p class="sp-hint">Решта силових без Hevy має лише час і пульс з годинника. Тап по тренуванню в списку показує всі підходи.</p>
  </section>`;
}

// ---------- точкові графіки (швидкість, темп, пульс) ----------

function drawScatter(el) {
  const c = CH[el.dataset.scatter];
  if (!c) return;
  const W = el.clientWidth || 600, H = 170, padL = 54, padB = 22, padT = 10;
  const ys = c.pts.map((p) => p.y);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = (hi - lo) * 0.12 || 1;
  lo -= pad; hi += pad;
  const t0 = c.pts[0].t, t1 = c.pts.at(-1).t || t0 + 1;
  const x = (t) => padL + 6 + ((t - t0) / Math.max(1, t1 - t0)) * (W - padL - 12);
  const ch = H - padB - padT;
  // темп: менше = краще, тож вісь перевернута, щоб «вгору» завжди було краще
  const y = (v) => (c.lower ? padT + ((v - lo) / (hi - lo)) * ch : padT + ch - ((v - lo) / (hi - lo)) * ch);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  let svg = ticks.map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${padL - 6}" y="${y(t) + 4}" class="yl" text-anchor="end">${c.fmt(t).split(' ')[0]}</text>`).join('');
  // роки внизу
  const y0 = new Date(t0).getFullYear(), y1 = new Date(t1).getFullYear();
  for (let yr = y0; yr <= y1; yr++) {
    const t = Date.parse(`${yr}-01-01T00:00:00`);
    const tx = t < t0 ? t0 : t;
    if (tx > t1) continue;
    svg += `<text x="${x(tx)}" y="${H - 6}" class="xl" text-anchor="${tx === t0 ? 'start' : 'middle'}">${y0 === y1 ? fmtMonth.format(new Date(t0)) : yr}</text>`;
    if (y0 === y1) break;
  }
  const win = Math.max(3, Math.min(9, Math.round(c.pts.length / 6)));
  const med = c.pts.map((_, i) => median(c.pts.slice(Math.max(0, i - win + 1), i + 1).map((p) => p.y)));
  svg += `<path class="trend" d="${med.map((v, i) => `${i ? 'L' : 'M'}${x(c.pts[i].t).toFixed(1)},${y(v).toFixed(1)}`).join('')}"/>`;
  svg += c.pts.map((p, i) => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.y).toFixed(1)}" r="4" class="dot" data-i="${i}"/>`).join('');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${svg}<circle class="dot hot" r="6" visibility="hidden"/></svg><div class="sp-tip" hidden></div>`;
  const s = el.querySelector('svg'), tip = el.querySelector('.sp-tip'), hot = s.querySelector('.hot');
  let cur = -1;
  const near = (e) => {
    const r = s.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W, py = ((e.clientY - r.top) / r.height) * H;
    let bi = -1, bd = Infinity;
    c.pts.forEach((p, i) => { const d = (x(p.t) - px) ** 2 + ((y(p.y) - py) / 3) ** 2; if (d < bd) { bd = d; bi = i; } });
    return bi;
  };
  s.addEventListener('pointermove', (e) => {
    cur = near(e);
    const p = c.pts[cur];
    hot.setAttribute('cx', x(p.t)); hot.setAttribute('cy', y(p.y)); hot.setAttribute('visibility', 'visible');
    const a = D.activities.find((q) => q.id === p.id);
    tip.innerHTML = `<b>${esc(shortDate.format(new Date(p.t)))}</b>${c.fmt(p.y)}${a ? `<small>${esc(actName(a))} · ${km(a.distance_m) || dur(a.duration_s)}</small>` : ''}`;
    tip.hidden = false;
    const frac = x(p.t) / W;
    tip.style.left = `${frac * 100}%`;
    tip.classList.toggle('right', frac > 0.7);
    tip.classList.toggle('left', frac < 0.3);
  });
  s.addEventListener('pointerleave', () => { tip.hidden = true; hot.setAttribute('visibility', 'hidden'); });
  s.addEventListener('click', (e) => { const i = near(e); if (i >= 0) openAct(c.pts[i].id); });
}

// ---------- мапи ----------

const LEAFLET = {
  js: ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js', 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH'],
  css: ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css', 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H'],
};
const BASES = {
  bw: { url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', o: { maxZoom: 17, subdomains: 'abc', attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://opentopomap.org">OpenTopoMap</a>' } },
  sat: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', o: { maxZoom: 18, attribution: 'Tiles © Esri, Maxar, Earthstar Geographics' } },
};
let leafletP = null;
// Мапи (Leaflet з cdnjs і плитки OpenStreetMap) лише за прапорцем maps: true у config.js і з цими хостами в CSP.
// У демо мапа не вантажиться взагалі: демо не робить жодного запиту до чужих серверів.
const mapsOn = () => !MOCK && window.LIFE_CONFIG?.maps === true;
function leaflet() {
  if (!mapsOn()) return Promise.reject(new Error(MOCK ? 'У демо мапа вимкнена: жодних запитів до зовнішніх серверів.' : 'Мапу вимкнено: увімкни maps у config.js і додай cdnjs.cloudflare.com і сервер плиток у CSP.'));
  if (window.L) return Promise.resolve(window.L);
  leafletP ||= new Promise((ok, bad) => {
    if (!document.querySelector(`link[href="${LEAFLET.css[0]}"]`)) {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = LEAFLET.css[0]; css.integrity = LEAFLET.css[1]; css.crossOrigin = 'anonymous';
      document.head.append(css);
    }
    const js = document.createElement('script');
    js.src = LEAFLET.js[0]; js.integrity = LEAFLET.js[1]; js.crossOrigin = 'anonymous';
    js.onload = () => ok(window.L);
    js.onerror = () => { leafletP = null; bad(new Error('мапа не завантажилась')); };
    document.head.append(js);
  });
  return leafletP;
}
const tileLayer = (L, b) => L.tileLayer(BASES[b].url, { ...BASES[b].o, referrerPolicy: 'strict-origin-when-cross-origin' });

// Мапа всіх маршрутів виду. Вузол мапи переживає перемальовування розділу: після render() його повертаємо на місце.
async function drawSportMap(list) {
  const slot = root.querySelector('#sp-map');
  if (!slot) return;
  const key = `${S.type}|${S.year}|${(X?.routes || []).length}`;
  if (spMap && spMapKey === key && spMapEl) {
    slot.replaceWith(spMapEl);
    spMapEl.className = `sp-map base-${S.base}`;
    spMap.invalidateSize();
    return;
  }
  let L;
  try { L = await leaflet(); } catch (e) { slot.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (!slot.isConnected) return;
  if (spMap) { spMap.remove(); spMap = null; }
  spMapEl = slot;
  spMapKey = key;
  spMap = L.map(slot, { scrollWheelZoom: false, zoomSnap: 0.25 });
  spTiles = tileLayer(L, S.base).addTo(spMap);
  const color = hueOf(S.type);
  const rs = routesOf(list);
  // «дім» = медіана стартів; мапа спершу показує маршрути в радіусі 60 км від нього
  const mlat = median(rs.map((r) => segsOf(r)[0][0][0])), mlon = median(rs.map((r) => segsOf(r)[0][0][1]));
  const homeB = [];
  let away = 0;
  for (const r of rs) {
    const ll = segsOf(r);
    const line = L.polyline(ll, { color, weight: 2.5, opacity: 0.5 }).addTo(spMap);
    const a = D.activities.find((q) => q.id === r.id);
    line.bindTooltip(`${shortDate.format(new Date(r.start_at))} · ${km(r.distance_m)}${a?.duration_s ? ` · ${dur(a.duration_s)}` : ''}`, { sticky: true });
    line.on('mouseover', () => { line.setStyle({ weight: 5, opacity: 1 }); line.bringToFront(); });
    line.on('mouseout', () => line.setStyle({ weight: 2.5, opacity: 0.5 }));
    line.on('click', () => openAct(r.id));
    const dkm = Math.hypot((ll[0][0][0] - mlat) * 111, (ll[0][0][1] - mlon) * 72);
    if (dkm < 60) homeB.push(...ll.flat()); else away++;
  }
  const m = spMap;
  // межі за 3-97 перцентилем точок: одна довга поїздка не віддаляє мапу від місць, де я катаюсь щодня
  const pool = homeB.length ? homeB : rs.flatMap((r) => segsOf(r).flat());
  const qs = (arr, f) => { const v = arr.map(f).sort((p, q) => p - q); return [v[Math.floor(v.length * 0.03)], v[Math.min(v.length - 1, Math.floor(v.length * 0.97))]]; };
  const [la0, la1] = qs(pool, (p) => p[0]), [lo0, lo1] = qs(pool, (p) => p[1]);
  requestAnimationFrame(() => { if (spMap !== m) return; m.invalidateSize(); m.fitBounds([[la0, lo0], [la1, lo1]], { padding: [16, 16] }); });
  if (away) {
    const hint = slot.closest('.card')?.querySelector('.sp-hint.lead');
    if (hint) hint.insertAdjacentHTML('beforeend', ` Ще ${away} далеко від дому: віддали мапу.`);
  }
}

function setSportBase(b) {
  S.base = b;
  savePrefs();
  if (spMap && window.L) { spMap.removeLayer(spTiles); spTiles = tileLayer(window.L, b).addTo(spMap); spTiles.bringToBack(); }
  if (spMapEl) spMapEl.className = `sp-map base-${b}`;
  root.querySelectorAll('[data-base]').forEach((x) => x.classList.toggle('on', x.dataset.base === b));
  const dm = document.querySelector('#spd-map');
  if (dMap && dm && window.L) { dMap.eachLayer((l) => { if (l instanceof window.L.TileLayer) dMap.removeLayer(l); }); tileLayer(window.L, b).addTo(dMap).bringToBack(); dm.className = `spd-map base-${b}`; }
  document.querySelectorAll('.spd [data-base]').forEach((x) => x.classList.toggle('on', x.dataset.base === b));
}

// ---------- картка одного тренування ----------

async function openAct(id) {
  const base = D.activities.find((a) => a.id === id);
  if (!base) return;
  const dlg = document.getElementById('note-sheet');
  if (!dlg) return;
  dlg.dataset.act = id;
  let full = ACT.get(id);
  dlg.innerHTML = actSheet(full || base, !full);
  if (!dlg.open) dlg.showModal();
  dlg.querySelector('#sheet-close')?.addEventListener('click', () => dlg.close());
  if (!full) {
    try {
      if (MOCK) full = { ...base, ...(X?.acts?.[id] || {}) };
      else {
        const { data, error } = await sb.rpc('sport_activity', { p_id: id });
        if (error) throw error;
        full = { ...base, ...(data || {}) };
      }
      ACT.set(id, full);
    } catch (e) {
      full = { ...base, loadErr: e.message || String(e) };
    }
    if (!dlg.open || dlg.dataset.act !== id) return;
    dlg.innerHTML = actSheet(full, false);
    dlg.querySelector('#sheet-close')?.addEventListener('click', () => dlg.close());
  }
  drawDetail(dlg, full);
}

function zonesOf(series, hrMax) {
  const z = [0, 0, 0, 0, 0];
  for (let i = 1; i < series.length; i++) {
    const hr = series[i][3];
    if (!hr) continue;
    const dt = Math.min(120, series[i][0] - series[i - 1][0]);
    const f = hr / hrMax;
    z[f < 0.6 ? 0 : f < 0.7 ? 1 : f < 0.8 ? 2 : f < 0.9 ? 3 : 4] += dt;
  }
  return z;
}

function actSheet(a, loading) {
  const d = a.data || {};
  const moving = Number(d['Moving Time']) || a.duration_s;
  const elapsed = Number(d.elapsed_s) || null;
  const maxSp = Number(d['Max Speed']);
  const k = kindOf(a.type);
  const ser = a.series || [];
  const hrMax = D.goals?.hr_max || 193;
  const tiles = [
    ['Час', dur(moving), elapsed && elapsed - moving > 120 ? `з паузами ${dur(elapsed)}` : ''],
    a.distance_m ? ['Дистанція', km(a.distance_m), ''] : null,
    a.distance_m && a.duration_s && (k === 'dist' || k === 'swim') ? [a.type === 'ride' ? 'Швидкість' : 'Темп', a.type === 'ride' ? `${n1(kmh(a))} км/год` : pace(a), maxSp > 1 && a.type === 'ride' ? `макс. ${n1(maxSp * 3.6)} км/год` : ''] : null,
    a.elevation_m ? ['Набір висоти', `↑${n0(a.elevation_m)} м`, ''] : null,
    a.avg_hr ? ['Пульс', n0(a.avg_hr), a.max_hr ? `макс. ${n0(a.max_hr)}, ${Math.round((a.max_hr / hrMax) * 100)}% від ${hrMax}` : ''] : null,
    a.kcal ? ['Ккал', n0(a.kcal), moving ? `${n0(a.kcal / (moving / 3600))} за годину` : ''] : null,
    d['Relative Effort'] ? ['Навантаження', n0(Number(d['Relative Effort'])), 'Relative Effort, Strava'] : null,
  ].filter(Boolean);
  const z = ser.some((s) => s[3]) ? zonesOf(ser, hrMax) : null;
  const zt = z ? sum(z) : 0;
  const zn = ['легка', 'аеробна', 'темпова', 'поріг', 'максимум'];
  const ex = d.exercises || [];
  const sid = /^strava:(\d+)$/.exec(a.id || '')?.[1];
  const hasProf = ser.length > 2 && (ser.some((s) => s[2] != null) || ser.some((s) => s[3]) || ser.some((s) => s[4] != null));
  return `<div class="sheet-in spd" style="--hue:${hueOf(a.type)}">
    <div class="sheet-bar"><span class="nmeta">${esc(tName(a.type))} · ${esc(SRC[a.source] || a.source)}</span><button type="button" class="close-btn" id="sheet-close" aria-label="Закрити">×</button></div>
    <div class="spd-head"><span class="ic">${typeIcon(a.type)}</span><div><h2>${esc(actName(a))}</h2><p class="spd-when">${esc(fmtDT.format(new Date(a.start_at)))}</p></div></div>
    <div class="spd-kpis">${tiles.map(([kk, v, u]) => `<div><span class="k">${kk}</span><span class="v">${v}</span>${u ? `<span class="u">${esc(u)}</span>` : ''}</div>`).join('')}</div>
    ${a.points?.length > 1 ? `<div class="sec"><div class="spd-sec-h"><h4>Маршрут</h4><div class="seg sp-seg">${[['bw', 'Ч/б'], ['sat', 'Супутник']].map(([b, l]) => `<button type="button" data-base="${b}" class="${S.base === b ? 'on' : ''}">${l}</button>`).join('')}</div></div><div id="spd-map" class="spd-map base-${S.base}"></div></div>` : ''}
    ${hasProf ? `<div class="sec"><h4>${k === 'dist' && ser.some((s) => s[1] != null) ? 'По дистанції' : 'По часу'}</h4><div class="spd-prof" data-prof></div></div>` : ''}
    ${zt > 60 ? `<div class="sec"><h4>Час у зонах пульсу <small>від макс. ${hrMax}</small></h4><div class="spd-zones">${z.map((s, i) => (s ? `<span class="z${i + 1}" style="flex:${s}" title="Зона ${i + 1} · ${zn[i]}: ${dur(s)}"></span>` : '')).join('')}</div>
      <div class="spd-zleg">${z.map((s, i) => (s >= 60 ? `<span><i class="z${i + 1}"></i>${zn[i]} ${dur(s)}</span>` : '')).join('')}</div></div>` : ''}
    ${ex.length ? `<div class="sec"><h4>Вправи <small>${ex.length}, ${sum(ex.map((e) => e.sets.length))} підходів, ${n0(sum(ex.flatMap((e) => e.sets.map((s) => (s[0] || 0) * s[1]))))} кг разом</small></h4>
      <ul class="spd-ex">${ex.map((e) => `<li><span class="nm"><b>${esc(e.n)}</b><small>${esc(e.g)}</small></span><span class="sets">${e.sets.map((s) => `<span>${setTxt(s)}</span>`).join('')}</span></li>`).join('')}</ul></div>` : ''}
    ${a.note ? `<div class="sec"><h4>Нотатка</h4><p class="txt">${esc(a.note)}</p></div>` : ''}
    ${loading ? '<p class="spd-load">Завантажую маршрут і профіль…</p>' : ''}
    ${a.loadErr ? `<p class="spd-load">Деталі не завантажились: ${esc(a.loadErr)}</p>` : ''}
    ${!loading && !a.loadErr && !hasProf && !(a.points?.length > 1) && !ex.length ? '<p class="spd-load">Треку й профілю для цього тренування немає: лише підсумок.</p>' : ''}
    ${sid ? `<p class="spd-link"><a href="https://www.strava.com/activities/${sid}" target="_blank" rel="noopener">Відкрити в Strava ↗</a></p>` : ''}
  </div>`;
}

async function drawDetail(dlg, a) {
  const prof = dlg.querySelector('[data-prof]');
  if (prof) drawProfile(prof, a);
  const el = dlg.querySelector('#spd-map');
  if (dMap) { dMap.remove(); dMap = null; }
  if (!el) return;
  let L;
  try { L = await leaflet(); } catch (e) { el.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (!el.isConnected) return;
  dMap = L.map(el, { scrollWheelZoom: false, zoomSnap: 0.25 });
  tileLayer(L, S.base).addTo(dMap);
  const ll = a.points.map((p) => [p[0], p[1]]);
  L.polyline(ll, { color: '#1c1a16', weight: 7, opacity: 0.45, interactive: false }).addTo(dMap);
  L.polyline(ll, { color: hueOf(a.type), weight: 4, opacity: 1 }).addTo(dMap);
  L.circleMarker(ll[0], { radius: 6, weight: 2, color: '#fff', fillColor: cssVar('--good'), fillOpacity: 1 }).bindTooltip('Старт').addTo(dMap);
  L.circleMarker(ll.at(-1), { radius: 6, weight: 2, color: '#fff', fillColor: cssVar('--critical'), fillOpacity: 1 }).bindTooltip('Фініш').addTo(dMap);
  const m = dMap;
  requestAnimationFrame(() => { if (dMap !== m) return; m.invalidateSize(); m.fitBounds(ll, { padding: [18, 18] }); });
  const onClose = () => { if (dMap === m) { dMap.remove(); dMap = null; } dlg.removeEventListener('close', onClose); };
  dlg.addEventListener('close', onClose);
}

// Профіль: висота, швидкість і пульс однією віссю (км для дистанційних, хвилини для решти), спільний повзунок
function drawProfile(el, a) {
  const ser = a.series;
  const byDist = kindOf(a.type) === 'dist' && ser.filter((s) => s[1] != null).length > ser.length * 0.6;
  // дистанція в деяких точках порожня: беремо попередню відому
  let lastD = 0;
  const pts = ser.map((s) => { if (s[1] != null) lastD = s[1]; return { x: byDist ? lastD : s[0] / 60, alt: s[2], spd: s[4], hr: s[3], t: s[0], d: lastD }; });
  const rows = [
    ['alt', 'Висота', 'м', (v) => n0(v)],
    kindOf(a.type) === 'dist' || a.type === 'swim' ? ['spd', a.type === 'ride' ? 'Швидкість' : 'Темп', a.type === 'ride' ? 'км/год' : '/км', (v) => (a.type === 'ride' ? n1(v) : v > 0.5 ? `${Math.floor(60 / v)}:${String(Math.round((60 / v % 1) * 60)).padStart(2, '0')}` : '–')] : null,
    ['hr', 'Пульс', 'уд./хв', (v) => n0(v)],
  ].filter((r) => r && pts.filter((p) => p[r[0]] != null).length > 3);
  if (!rows.length) { el.innerHTML = ''; return; }
  const W = el.clientWidth || 600, rh = 74, gap = 14, padL = 8, padR = 8, top = 4;
  const H = rows.length * (rh + gap) + 18;
  const x0 = pts[0].x, x1 = pts.at(-1).x || x0 + 1;
  const x = (v) => padL + ((v - x0) / Math.max(1e-9, x1 - x0)) * (W - padL - padR);
  let svg = '';
  const scale = {};
  rows.forEach(([key, title, unit], ri) => {
    const vs = pts.map((p) => p[key]).filter((v) => v != null);
    // швидкість: відкидаємо поодинокі викиди GPS
    let lo = Math.min(...vs), hi = key === 'spd' ? [...vs].sort((p, q) => p - q)[Math.floor(vs.length * 0.98)] : Math.max(...vs);
    if (key === 'spd') lo = 0;
    if (hi - lo < 5) { hi += 2.5; lo -= 2.5; }
    const y0 = top + ri * (rh + gap);
    const y = (v) => y0 + rh - ((Math.min(v, hi) - lo) / (hi - lo)) * rh;
    scale[key] = y;
    let path = '';
    let pen = false;
    pts.forEach((p) => { if (p[key] == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p[key]).toFixed(1)}`; pen = true; });
    const area = key === 'alt' ? `<path class="area" d="${path}L${x(pts.filter((p) => p.alt != null).at(-1).x).toFixed(1)},${y0 + rh}L${x(pts.find((p) => p.alt != null).x).toFixed(1)},${y0 + rh}Z"/>` : '';
    svg += `<text x="${padL}" y="${y0 + 11}" class="pl">${title}</text><text x="${W - padR}" y="${y0 + 11}" class="pl r">${Math.round(lo)}-${Math.round(hi)} ${unit === '/км' ? 'км/год' : unit}</text>`;
    svg += `<line x1="${padL}" x2="${W - padR}" y1="${y0 + rh}" y2="${y0 + rh}" class="grid"/>${area}<path class="ln ${key}" d="${path}"/>`;
  });
  const xl = byDist ? (v) => `${n1(v)} км` : (v) => `${Math.round(v)} хв`;
  svg += `<text x="${padL}" y="${H - 3}" class="xl">${xl(x0)}</text><text x="${W - padR}" y="${H - 3}" class="xl" text-anchor="end">${xl(x1)}</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Профіль тренування">${svg}<line class="cursor" y1="0" y2="${H - 16}" visibility="hidden"/></svg><div class="sp-tip" hidden></div>`;
  const s = el.querySelector('svg'), tip = el.querySelector('.sp-tip'), cur = s.querySelector('.cursor');
  let mk = null;
  // накопичена відстань уздовж треку, щоб поставити точку на мапі
  const cum = [];
  (a.points || []).forEach((q, i, arr) => { cum.push(i ? cum[i - 1] + Math.hypot((q[0] - arr[i - 1][0]) * 111, (q[1] - arr[i - 1][1]) * 111 * Math.cos((q[0] * Math.PI) / 180)) : 0); });
  const move = (e) => {
    const r = s.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const v = x0 + ((px - padL) / (W - padL - padR)) * (x1 - x0);
    let bi = 0;
    pts.forEach((p, i) => { if (Math.abs(p.x - v) < Math.abs(pts[bi].x - v)) bi = i; });
    const p = pts[bi];
    cur.setAttribute('x1', x(p.x)); cur.setAttribute('x2', x(p.x)); cur.setAttribute('visibility', 'visible');
    tip.innerHTML = `<b>${byDist ? `${n1(p.d)} км · ` : ''}${Math.floor(p.t / 3600) ? `${Math.floor(p.t / 3600)}:${String(Math.floor((p.t % 3600) / 60)).padStart(2, '0')}` : `${Math.round(p.t / 60)} хв`}</b>${rows.map(([key, title, unit, f]) => (p[key] == null ? '' : `<small>${title}: ${f(p[key])} ${unit}</small>`)).join('')}`;
    tip.hidden = false;
    const frac = x(p.x) / W;
    tip.style.left = `${frac * 100}%`;
    tip.classList.toggle('right', frac > 0.7);
    tip.classList.toggle('left', frac < 0.3);
    // точка на мапі там, де я був у цей момент
    if (dMap && window.L && cum.length && byDist) {
      const want = (p.d / (pts.at(-1).d || 1)) * cum.at(-1);
      let j = cum.findIndex((c) => c >= want);
      if (j < 0) j = cum.length - 1;
      const ll = a.points[j];
      if (!mk) mk = window.L.circleMarker([ll[0], ll[1]], { radius: 7, weight: 3, color: '#fff', fillColor: hueOf(a.type), fillOpacity: 1 }).addTo(dMap);
      else mk.setLatLng([ll[0], ll[1]]);
    }
  };
  s.addEventListener('pointermove', move);
  s.addEventListener('pointerdown', move);
  s.addEventListener('pointerleave', () => { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); if (mk && dMap) { dMap.removeLayer(mk); } mk = null; });
}

// Тижні рахуємо тут з днів (понеділок-неділя за місцевим часом): так само й у демо, де дати зсунуті
function weekRows() {
  const out = new Map();
  for (const r of D.days) {
    const w = addDays(r.d, -((day(r.d).getDay() + 6) % 7));
    const x = out.get(w) || { w, days_data: 0, s: [], kcal: 0, ex: 0, days_8k: 0, acts: 0, strength: 0 };
    if (r.points) { x.days_data++; x.s.push(r.steps || 0); }
    x.kcal += r.kcal || 0;
    x.ex += r.ex || 0;
    if ((r.steps || 0) >= STEP_GOAL) x.days_8k++;
    out.set(w, x);
  }
  for (const a of D.activities) {
    const d = kyivDay(a.start_at);
    const x = out.get(addDays(d, -((day(d).getDay() + 6) % 7)));
    if (x) { x.acts++; if (a.type === 'strength') x.strength++; }
  }
  return [...out.values()].map((x) => ({ ...x, steps_avg: avg(x.s) }));
}

function cardWeeks() {
  const weeks = weekRows().slice(-8).reverse();
  if (!weeks.length) return '';
  const maxS = Math.max(1, ...weeks.map((w) => w.steps_avg || 0));
  return `<section class="card sp-weeks sp-full">
    <h2>Тижні</h2>
    <table class="sp-table">
      <thead><tr><th>Тиждень</th><th>Кроків за день</th><th>${n0g()}+</th><th>Ккал</th><th>Вправи</th><th>Тренування</th></tr></thead>
      <tbody>${weeks.map((w) => `<tr${w.w > addDays(D.today, -7) ? ' class="cur"' : ''}>
        <td>${fmtDay.format(day(w.w))}</td>
        <td><span class="sp-mini"><i style="width:${((w.steps_avg || 0) / maxS) * 100}%" class="${(w.steps_avg || 0) >= STEP_GOAL ? 'hit' : ''}"></i></span>${n0(w.steps_avg)}</td>
        <td>${w.days_8k} з ${w.days_data}</td>
        <td>${n0(w.kcal)}</td>
        <td>${n0(w.ex)} хв</td>
        <td>${w.acts || 0}${w.strength ? ` <small>· ${w.strength} сил.</small>` : ''}</td>
      </tr>`).join('')}</tbody>
    </table>
  </section>`;
}

// ---------- графіки ----------

function drawCharts() {
  const daily = root.querySelector('[data-chart="daily"]');
  if (daily) drawBars(daily);
  const hr = root.querySelector('[data-chart="hr"]');
  if (hr) drawHr(hr);
  root.querySelectorAll('[data-spark]').forEach((el) => drawSpark(el, el.dataset.spark));
  root.querySelectorAll('[data-scatter]').forEach((el) => drawScatter(el));
}

function niceMax(v) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((k) => k * p).find((x) => x >= v);
}

function xLabels(rows, W, padL, step, yy) {
  const every = Math.max(1, Math.ceil(rows.length / Math.max(2, Math.floor((W - padL) / 44))));
  return rows.map((r, i) => {
    if ((rows.length - 1 - i) % every) return '';
    const d = day(r.d);
    const lab = i < every || d.getDate() <= every ? fmtDay.format(d) : String(d.getDate());
    const x = padL + i * step + step / 2;
    const anchor = x > W - 18 ? 'end' : x < padL + 18 ? 'start' : 'middle';
    return `<text x="${anchor === 'end' ? W - 1 : anchor === 'start' ? padL : x}" y="${yy}" class="xl" text-anchor="${anchor}">${lab}</text>`;
  }).join('');
}

function drawBars(el) {
  const m = METRICS[S.metric];
  const rows = rangeRows();
  const W = el.clientWidth || 600;
  const H = 190;
  const padL = 40, padB = 22, padT = 10;
  const vals = rows.map((r) => r[S.metric]);
  const max = niceMax(Math.max(m.goal ? m.goal * 1.1 : 0, ...vals.map((v) => v || 0)));
  const ch = H - padB - padT;
  const step = (W - padL) / rows.length;
  const bw = Math.max(2, Math.min(26, step * 0.68));
  const y = (v) => padT + ch - (v / max) * ch;
  const ticks = [0, max / 2, max];
  let svg = ticks.map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${padL - 6}" y="${y(t) + 4}" class="yl" text-anchor="end">${t >= 1000 ? `${(t / 1000).toLocaleString('uk-UA')} тис.` : n0(t)}</text>`).join('');
  svg += rows.map((r, i) => {
    const v = r[S.metric];
    if (v == null) return `<rect x="${padL + i * step + (step - bw) / 2}" y="${padT + ch - 2}" width="${bw}" height="2" class="nodata"/>`;
    const hit = m.goal && v >= m.goal;
    const today = r.d === D.today;
    return `<rect x="${padL + i * step + (step - bw) / 2}" y="${y(v)}" width="${bw}" height="${Math.max(1, padT + ch - y(v))}" rx="${Math.min(3, bw / 3)}" class="bar${hit ? ' hit' : ''}${today ? ' today' : ''}"/>`;
  }).join('');
  if (m.goal) svg += `<line x1="${padL}" x2="${W}" y1="${y(m.goal)}" y2="${y(m.goal)}" class="goal"/><text x="${padL + 4}" y="${y(m.goal) - 5}" class="goal-l">ціль ${m.goalLabel}</text>`;
  svg += xLabels(rows, W, padL, step, H - 6);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(m.t)} по днях">${svg}<rect class="hl" x="0" y="${padT}" width="${step}" height="${ch}" visibility="hidden"/></svg><div class="sp-tip" hidden></div>`;
  hover(el, rows, padL, step, (r) => {
    const v = r[S.metric];
    return `<b>${fmtDow.format(day(r.d))}, ${fmtDay.format(day(r.d))}</b>${v == null ? 'немає даних' : `${m.fmt(v)} ${m.unit}`}${m.goal && v != null ? `<small>${v >= m.goal ? 'ціль є' : `до цілі ${n0(m.goal - v)}`}</small>` : ''}`;
  });
}

function drawHr(el) {
  const rows = rangeRows();
  const W = el.clientWidth || 600;
  const H = 180;
  const padL = 40, padB = 22, padT = 10;
  const vs = rows.flatMap((r) => [r.hr_min, r.hr_max, r.rhr]).filter((v) => v != null);
  if (!vs.length) { el.innerHTML = '<p class="empty">Пульсу ще немає.</p>'; return; }
  const lo = Math.max(30, Math.floor((Math.min(...vs) - 5) / 10) * 10);
  const hi = Math.ceil((Math.max(...vs) + 5) / 20) * 20;
  const ch = H - padB - padT;
  const step = (W - padL) / rows.length;
  const y = (v) => padT + ch - ((v - lo) / (hi - lo)) * ch;
  const ticks = [lo, Math.round((lo + hi) / 2 / 10) * 10, hi];
  let svg = ticks.map((t) => `<line x1="${padL}" x2="${W}" y1="${y(t)}" y2="${y(t)}" class="grid"/><text x="${padL - 6}" y="${y(t) + 4}" class="yl" text-anchor="end">${t}</text>`).join('');
  const bw = Math.max(2, Math.min(8, step * 0.35));
  svg += rows.map((r, i) => {
    const cx = padL + i * step + step / 2;
    let s = '';
    if (r.hr_min != null && r.hr_max != null) s += `<rect x="${cx - bw / 2}" y="${y(r.hr_max)}" width="${bw}" height="${Math.max(1, y(r.hr_min) - y(r.hr_max))}" rx="${bw / 2}" class="band"/>`;
    if (r.hr_avg != null) s += `<circle cx="${cx}" cy="${y(r.hr_avg)}" r="${Math.min(3.5, step / 3)}" class="avg"/>`;
    if (r.rhr != null) s += `<circle cx="${cx}" cy="${y(r.rhr)}" r="${Math.min(3, step / 3)}" class="rhr"/>`;
    return s;
  }).join('');
  svg += xLabels(rows, W, padL, step, H - 6);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Пульс по днях">${svg}<rect class="hl" x="0" y="${padT}" width="${step}" height="${ch}" visibility="hidden"/></svg><div class="sp-tip" hidden></div>`;
  hover(el, rows, padL, step, (r) => `<b>${fmtDow.format(day(r.d))}, ${fmtDay.format(day(r.d))}</b>${r.hr_avg == null ? 'немає пульсу' : `середній ${r.hr_avg}<small>від ${r.hr_min} до ${r.hr_max}${r.rhr ? ` · спокою ${r.rhr}` : ''}</small>`}`);
}

function drawSpark(el, key) {
  const rows = lastDays(S.rec);
  const W = el.clientWidth || 260;
  const H = 54;
  const vals = rows.map((r) => r[key]);
  const xs = vals.filter((v) => v != null);
  if (xs.length < 2) { el.innerHTML = '<p class="empty">Замало днів для лінії.</p>'; return; }
  const lo = Math.min(...xs) - 2, hi = Math.max(...xs) + 2;
  const step = W / rows.length;
  const y = (v) => 4 + (H - 8) * (1 - (v - lo) / (hi - lo));
  const pts = vals.map((v, i) => (v == null ? null : [i * step + step / 2, y(v)]));
  let d = '';
  pts.forEach((p, i) => { if (p) d += `${d && pts[i - 1] ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`; });
  const a = avg(xs);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">
    <line x1="0" x2="${W}" y1="${y(a)}" y2="${y(a)}" class="mean"/>
    <path d="${d}" class="line"/>
    ${pts.map((p) => (p ? `<circle cx="${p[0]}" cy="${p[1]}" r="2.2" class="pt"/>` : '')).join('')}
    <rect class="hl" x="0" y="0" width="${step}" height="${H}" visibility="hidden"/>
  </svg><div class="sp-tip" hidden></div>`;
  hover(el, rows, 0, step, (r) => `<b>${fmtDay.format(day(r.d))}</b>${r[key] == null ? 'немає даних' : `${r[key]} ${key === 'hrv' ? 'мс' : 'уд./хв'}`}`);
}

// Підказка: позиція з частки ширини, тож не залежить від zoom сторінки
function hover(el, rows, padL, step, html) {
  const svg = el.querySelector('svg');
  const tip = el.querySelector('.sp-tip');
  const hl = svg.querySelector('.hl');
  const W = Number(svg.getAttribute('width'));
  const move = (e) => {
    const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    const i = Math.floor((x - padL) / step);
    if (i < 0 || i >= rows.length) { leave(); return; }
    hl.setAttribute('x', padL + i * step);
    hl.setAttribute('visibility', 'visible');
    tip.innerHTML = html(rows[i]);
    tip.hidden = false;
    const frac = (padL + i * step + step / 2) / W;
    tip.style.left = `${frac * 100}%`;
    tip.classList.toggle('right', frac > 0.7);
    tip.classList.toggle('left', frac < 0.3);
  };
  const leave = () => { tip.hidden = true; hl.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', move);
  svg.addEventListener('pointerdown', move);
  svg.addEventListener('pointerleave', leave);
}

// ---------- події ----------

function bind() {
  root.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) { openAct(act.dataset.act); return; }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.base) { setSportBase(b.dataset.base); return; }
    if (b.dataset.metric) { S.metric = b.dataset.metric; savePrefs(); render(); }
    else if (b.dataset.range != null && b.closest('.sp-daily')) { S.range = Number(b.dataset.range); savePrefs(); render(); }
    else if (b.dataset.rec) { S.rec = Number(b.dataset.rec); savePrefs(); render(); }
    else if (b.dataset.type != null && b.closest('.sp-acts')) { S.type = S.type === b.dataset.type && b.classList.contains('sp-trow') ? '' : b.dataset.type; S.shown = 12; savePrefs(); render(); root.querySelector('.sp-grid')?.classList.add('pane-in'); }
    else if (b.dataset.year != null && b.closest('.sp-acts')) { S.year = b.dataset.year; S.shown = 12; savePrefs(); render(); }
    else if (b.hasAttribute('data-more')) { S.shown += 30; render(); }
  });
  root.addEventListener('keydown', (e) => {
    const act = e.target.closest?.('[data-act][role="button"]');
    if (act && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openAct(act.dataset.act); }
  });
  // шторка живе поза розділом: перемикач підкладки мапи в ній
  document.getElementById('note-sheet')?.addEventListener('click', (e) => {
    const b = e.target.closest('.spd [data-base]');
    if (b) setSportBase(b.dataset.base);
  });
  let w = 0;
  new ResizeObserver(() => {
    const nw = root.clientWidth;
    if (nw && Math.abs(nw - w) > 4) { w = nw; if (D) drawCharts(); spMap?.invalidateSize(); }
  }).observe(root);
}

export async function show(opts) {
  const g = Number(opts.lib?.STEPS_GOAL);
  if (Number.isFinite(g) && g > 0) STEP_GOAL = g;
  METRICS.steps.goal = STEP_GOAL;
  METRICS.steps.goalLabel = n0g();
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    bind();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.data) D = prep(c.data); } catch { /* */ }
      try { X = JSON.parse(localStorage.getItem(XCACHE) || 'null'); } catch { /* */ }
    }
    render();
    await load();
    return;
  }
  render();
  if (!MOCK) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); localStorage.removeItem(XCACHE); } catch { /* */ }
  D = null;
  X = null;
  ACT.clear();
}
