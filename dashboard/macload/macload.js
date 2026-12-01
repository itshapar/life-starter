// LIFE «Навантаження Mac»: кожен день окремо, тиждень і місяць у середньому, а на графіку дня видно,
// які задачі були в роботі.
// Дані: mac_load_overview(p_days) — години + що було на екрані; mac_load_day(p_day) — 10-хвилинки
// одного логічного дня 05:00..05:00 з процесами, застосунком на передньому плані й сесіями Claude Code.
// Джерело: збирач на Mac щохвилини → вивантаження щогодини → функція mac-ingest.

const CACHE_KEY = 'life.macload.v2';
const PREFS_KEY = 'life.macload.prefs.v1';
const GROUPS = [['figma', 'Figma'], ['claude', 'Claude'], ['browsers', 'Браузери'], ['docker', 'Docker'], ['blender', 'Blender'], ['other', 'Решта системи']];
const GNAME = Object.fromEntries(GROUPS);
const PROJ = { job: 'k1', client: 'k2', life: 'k3', blog: 'k7', study: 'k4' };
const DAY_START_H = 5;

let root, sb, MOCK, fake, tipEl, ro;
const S = { view: 'day', day: null, ov: null, ovErr: null, days: new Map(), dayErr: {}, sel: null, pin: null, loading: false };
try { const p = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); if (['day', 'week', 'month'].includes(p.view)) S.view = p.view; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ view: S.view })); } catch { /* */ } };

// ---------- формат і дати ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v) => (v == null || !Number.isFinite(+v) ? '–' : String(Math.round(v * 10) / 10).replace('.', ','));
const pc = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const kyiv = (iso) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Kyiv' }); // 'YYYY-MM-DD HH:MM:SS'
const lday = (iso) => new Date(Date.parse(iso) - DAY_START_H * 36e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
const hm = (iso) => kyiv(iso).slice(11, 16);
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const wday = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
const dm = (d) => `${+d.slice(8, 10)} ${MON[+d.slice(5, 7) - 1]}`;
const dmw = (d) => `${WD[wday(d)]}, ${dm(d)}`;
const today = () => lday(new Date().toISOString());
const mins = (m) => (m >= 600 ? `${Math.round(m / 60)} год` : m >= 60 ? `${Math.floor(m / 60)} год${m % 60 ? ` ${Math.round(m % 60)} хв` : ''}` : `${Math.round(m)} хв`);
const plural = (n, a, b, c) => { const m = Math.abs(n) % 100, k = m % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k >= 2 && k <= 4 ? b : c; };
const gcol = (g) => `var(--ml-${g})`;
const pcol = (p) => `var(--${PROJ[p] ? `ml-${PROJ[p]}` : 'ml-other'})`;
function appGroup(name) {
  const s = (name || '').toLowerCase();
  if (s.includes('figma')) return 'figma';
  if (s.includes('claude')) return 'claude';
  if (/arc|chrome|safari|firefox|webkit/.test(s)) return 'browsers';
  if (s.includes('blender')) return 'blender';
  if (s.includes('docker')) return 'docker';
  return null;
}
// батарея: назви процесів з top по-людськи, помічники застосунку зводяться в сам застосунок
const PROC_NAMES = {
  WindowServer: 'Екран і вікна (WindowServer)', kernel_task: 'Система (kernel_task)', bird: 'iCloud Drive (bird)',
  cloudd: 'iCloud (cloudd)', fileproviderd: 'Синхронізація файлів', mds: 'Spotlight', mds_stores: 'Spotlight',
  'com.macpaw.moonl': 'MacPaw Moonlock', FindMyWidgetItem: 'Віджет Локатора', photoanalysisd: 'Фото: аналіз',
  mediaanalysisd: 'Фото: аналіз', coreaudiod: 'Звук', backupd: 'Time Machine', softwareupdated: 'Оновлення macOS',
};
function procName(p) {
  const s = String(p || '').trim();
  const m = s.match(/^(Claude|Google Chrome|Arc|Figma|Telegram|Slack|Safari|Cursor|Spotify|Blender)/i);
  if (m) return /chrome/i.test(m[1]) ? 'Chrome' : m[1];
  if (/^mdworker/.test(s)) return 'Spotlight';
  return PROC_NAMES[s] || s;
}
// [{tp, pt, w}] з вагою (хвилин від батареї) → [{p, share, w}] за часткою енергії
function energyShare(items) {
  const agg = new Map();
  let tot = 0, ww = 0, wk = 0;
  for (const { b, k } of items) {
    if (!k || !b.pt) continue;
    tot += b.pt * k;
    if (b.w != null) { ww += b.w * k; wk += k; }
    for (const [p, v] of b.tp || []) agg.set(procName(p), (agg.get(procName(p)) || 0) + v * k);
  }
  const w = wk ? ww / wk : null;
  const rows = [...agg.entries()].map(([p, v]) => ({ p, share: tot ? v / tot : 0 })).sort((a, b) => b.share - a.share);
  return { rows: rows.map((r) => ({ ...r, w: w != null ? r.share * w : null })), w };
}
// падіння заряду, %: ланцюжок сусідніх записів (кінець попереднього → кінець цього), лише коли від батареї
function batDrop(list) {
  // pd = розряд усередині проміжку похвилинно; на стику додаємо різницю, якщо обидві хвилини від батареї
  let drop = 0, prev = null;
  for (const x of list) {
    const b = x?.b;
    if (b?.pd != null) {
      drop += b.pd;
      if (prev?.a1 && b.a0 && prev.p1 != null && b.p0 != null && prev.p1 > b.p0) drop += prev.p1 - b.p0;
    } else if (b?.bm && b.p1 != null) {
      const start = prev?.bm && prev.p1 != null ? prev.p1 : b.p0;
      if (start != null && start > b.p1) drop += start - b.p1;
    }
    prev = b || null;
  }
  return drop;
}
function range() {
  const d = S.day;
  if (S.view === 'week') { const from = addDays(d, -((wday(d) + 6) % 7)); return { from, to: addDays(from, 6) }; }
  if (S.view === 'month') { const from = d.slice(0, 8) + '01'; const nx = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1)).toISOString().slice(0, 10); return { from, to: addDays(nx, -1) }; }
  return { from: d, to: d };
}
function shift(dir) {
  if (S.view === 'day') S.day = addDays(S.day, dir);
  else if (S.view === 'week') S.day = addDays(S.day, 7 * dir);
  else { const y = +S.day.slice(0, 4), m = +S.day.slice(5, 7) - 1 + dir; S.day = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10); }
  if (S.day > today()) S.day = today();
}

// ---------- дані ----------
async function loadOverview() {
  try {
    if (MOCK) S.ov = await fake('macload');
    else {
      const { data, error } = await sb.rpc('mac_load_overview', { p_days: 120 });
      if (error) throw error;
      S.ov = data;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* */ }
    }
    S.ovErr = null;
  } catch (e) { S.ovErr = e.message || String(e); }
}
async function loadDay(d) {
  if (S.days.has(d) || S.dayErr[d] === 'loading') return;
  S.dayErr[d] = 'loading';
  try {
    let data;
    if (MOCK) {
      const all = await fake('macloadday');
      data = (all || []).find((x) => x.day === d) || { day: d, slots: [], sessions: [], screen: [], days: (all || []).map((x) => x.day) };
    } else {
      const r = await sb.rpc('mac_load_day', { p_day: d });
      if (r.error) throw r.error;
      data = r.data;
    }
    S.days.set(d, data);
    delete S.dayErr[d];
  } catch (e) { S.dayErr[d] = e.message || String(e); }
  if (S.view === 'day' && S.day === d) render();
}

// ---------- оболонка ----------
function shell() {
  root.innerHTML = '<div class="mld"></div>';
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'ml-tip';
    tipEl.hidden = true;
    document.body.append(tipEl);
  }
  root.addEventListener('click', onClick);
  root.addEventListener('mousemove', onMove);
  root.addEventListener('mouseleave', onLeave);
  root.addEventListener('keydown', onKey);
  let w = 0;
  ro?.disconnect();
  ro = new ResizeObserver(() => { const nw = root.clientWidth; if (Math.abs(nw - w) > 8) { w = nw; render(); } });
  ro.observe(root);
}

function render() {
  const el = root?.querySelector('.mld');
  if (!el) return;
  hideTip();
  if (!S.ov) {
    el.innerHTML = S.ovErr ? `<p class="empty">Не вдалось завантажити: ${esc(S.ovErr)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  el.innerHTML = bar() + (S.view === 'day' ? dayView() : periodView());
}

function bar() {
  const seg = [['day', 'День'], ['week', 'Тиждень'], ['month', 'Місяць']].map(([k, t]) =>
    `<button type="button" data-view="${k}" class="${S.view === k ? 'on' : ''}" aria-pressed="${S.view === k}">${t}</button>`).join('');
  const { from, to } = range();
  const t = today();
  const label = S.view === 'day' ? `${dmw(S.day)}${S.day === t ? ' · сьогодні' : S.day === addDays(t, -1) ? ' · вчора' : ''}`
    : S.view === 'week' ? `${dm(from)} – ${dm(to)}${from <= t && t <= to ? ' · цей тиждень' : ''}`
      : `${MONTHS[+from.slice(5, 7) - 1]} ${from.slice(0, 4)}`;
  const atEnd = to >= t;
  return `<div class="ml-bar"><div class="ml-seg" role="group" aria-label="Період">${seg}</div>
    <div class="ml-nav"><span class="navpair"><button type="button" data-nav="-1" aria-label="Назад">${CHEV_L}</button><button type="button" data-nav="1" aria-label="Вперед" ${atEnd ? 'disabled' : ''}>${CHEV_R}</button></span>
    <span class="ml-plabel">${esc(label)}</span>
    ${from <= t && t <= to ? '<button type="button" class="ml-today is-off" data-nav="0" disabled aria-hidden="true" tabindex="-1">До сьогодні</button>' : '<button type="button" class="ml-today" data-nav="0">До сьогодні</button>'}</div></div>`;
}

// стрілки однією парою перед назвою періоду: назва міняє довжину, а стрілки лишаються на місці
const chevSvg = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CHEV_L = chevSvg('M14.5 6l-6 6 6 6'), CHEV_R = chevSvg('M9.5 6l6 6-6 6');

// ---------- день ----------
function dayView() {
  const d = S.days.get(S.day);
  if (!d) {
    loadDay(S.day);
    const err = S.dayErr[S.day];
    return err && err !== 'loading' ? `<p class="empty">Не вдалось завантажити день: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i></div>';
  }
  const m = dayModel(d);
  if (!m.n) {
    const has = (d.days || []).filter((x) => x <= S.day).at(-1);
    // сьогодні Mac ще нічого не прислав: при першому відкритті одразу показати останній день з даними
    if (has && S.day === today() && !S.jumped) { S.jumped = true; S.day = has; queueMicrotask(render); return '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i></div>'; }
    return `<section class="card"><h2>Протягом дня</h2><p class="empty">За цей день записів немає: Mac був вимкнений або збирач ще не працював.${has ? ` Останній день з даними: <button type="button" class="link-btn" data-goto="${esc(has)}">${esc(dmw(has))}</button>.` : ''}</p></section>`;
  }
  if (S.pin == null || !m.slots[S.pin]) S.pin = m.worst;
  if (S.sel == null || !m.slots[S.sel]) S.sel = S.pin;
  return kpis(m) + `<section class="card ml-daycard"><h2>Протягом дня</h2>
      <p class="sub">Наведи чи торкнись графіка: нижче видно, що тоді було відкрито і над чим працював Claude.</p>
      <div class="ml-chartwrap">${dayChart(m)}</div>
      <div class="ml-legend">${m.legend}</div>
      <div class="ml-detail" aria-live="polite">${detail(m, S.sel)}</div>
    </section>
    <div class="ml-grid">${dayBattery(m)}${dayGroups(m)}${daySessions(m)}${dayFocus(m)}</div>`
    + `<p class="muted small know-hint">Mac щохвилини записує тиск пам'яті, своп, процесор, пам'ять і процесор програм, застосунок на передньому плані, заряд батареї й енергію процесів, раз на годину шле в LIFE. Сесії Claude Code з журналів на Mac (лише назва і кількість запитів).${S.day === today() ? ' Сьогоднішній день доїжджає щогодини.' : ''}</p>`;
}

function dayModel(d) {
  const from = Date.parse(d.from || `${d.day}T0${DAY_START_H}:00:00+02:00`);
  const to = Date.parse(d.to || new Date(from + 864e5).toISOString());
  const N = Math.round((to - from) / 6e5);
  const slots = new Array(N).fill(null);
  const now = Date.now(); // у демо дні вигадані наперед: майбутнє не показуємо
  const xs = (d.slots || []).filter((s) => Date.parse(s.at) <= now);
  for (const s of xs) { const i = Math.floor((Date.parse(s.at) - from) / 6e5); if (i >= 0 && i < N) slots[i] = s; }
  const n = xs.reduce((a, s) => a + s.n, 0) || 1;
  const w = (f) => xs.reduce((a, s) => a + (Number(s[f]) || 0) * s.n, 0) / n;
  let worst = null, wv = -1;
  slots.forEach((s, i) => { if (!s) return; const v = (s.pw / s.n) * 100 + (s.pc / s.n) * 100 + (Number(s.sm) || 0) + (Number(s.cpu) || 0) / 10; if (v > wv) { wv = v; worst = i; } });
  // сесії Claude: номер доріжки за кількістю запитів
  const sess = new Map((d.sessions || []).map((x) => [x.id, x]));
  const act = new Map();
  slots.forEach((s, i) => (s?.cs || []).forEach(([id, k]) => { const a = act.get(id) || { id, n: 0, first: i, last: i }; a.n += k; a.last = i; act.set(id, a); }));
  const lanes = [...act.values()].sort((a, b) => b.n - a.n).map((a) => ({ ...a, ...(sess.get(a.id) || {}), id: a.id, n: a.n }));
  // застосунки на передньому плані: колір за групою, решта за рангом
  const fa = new Map();
  slots.forEach((s) => (s?.fa || []).forEach(([a, k]) => fa.set(a, (fa.get(a) || 0) + k)));
  const ranked = [...fa.entries()].sort((a, b) => b[1] - a[1]);
  const spare = ['k3', 'k5', 'k8', 'k6', 'k4'];
  const acol = new Map();
  for (const [a] of ranked) {
    const g = appGroup(a);
    if (g && g !== 'other') acol.set(a, gcol(g));
    else if (spare.length && acol.size < 7) acol.set(a, `var(--ml-${spare.shift()})`);
  }
  const hasG = xs.some((s) => s.g && Object.keys(s.g).length);
  const hasGC = xs.some((s) => s.gc && Object.keys(s.gc).length);
  const legend = [
    ...(hasG ? GROUPS.filter(([g]) => xs.some((s) => Number(s.g?.[g]) > 0.2)).map(([g, t]) => `<span><i class="ml-dot" style="background:${gcol(g)}"></i>${esc(t)}</span>`) : []),
    '<span><i class="ml-line"></i>Своп</span>',
  ].join('');
  const groupsAvg = (key) => GROUPS.map(([g, t]) => {
    const ys = xs.filter((s) => s[key] && s[key][g] != null);
    const k = ys.reduce((a, s) => a + s.n, 0);
    return { g, t, v: k ? ys.reduce((a, s) => a + Number(s[key][g]) * s.n, 0) / k : null };
  }).filter((x) => x.v != null);
  const hasB = xs.some((s) => s.b && s.b.p1 != null);
  const batMin = xs.reduce((a, s) => a + (s.b?.bm || 0), 0);
  // відрізки від батареї: суміжні 10-хвилинки, де Mac більшість часу був без зарядки
  const runs = [];
  slots.forEach((s, i) => {
    if (!s?.b?.bm || s.b.bm < s.n / 2) return;
    const last = runs.at(-1);
    if (last && last.j === i - 1) { last.j = i; last.items.push(s); } else runs.push({ i, j: i, items: [s] });
  });
  return {
    d, from, N, slots, worst, lanes, sess, acol, fa: ranked, hasG, hasGC, legend, hasB, batMin, runs,
    batDrop: batDrop(slots), batE: energyShare(xs.filter((s) => s.b?.bm).map((s) => ({ b: s.b, k: s.b.bm }))),
    n: xs.reduce((a, s) => a + s.n, 0), pw: xs.reduce((a, s) => a + s.pw, 0), pcr: xs.reduce((a, s) => a + s.pc, 0),
    swap: w('s'), swapMax: Math.max(0, ...xs.map((s) => Number(s.sm) || 0)), so: xs.reduce((a, s) => a + (Number(s.so) || 0), 0),
    cpu: w('cpu'), cpuMax: Math.max(0, ...xs.map((s) => Number(s.cpm) || 0)), used: w('u'),
    first: xs[0]?.at, last: xs.at(-1)?.at, figma: Math.max(0, ...xs.map((s) => s.f || 0)),
    gMem: groupsAvg('g'), gCpu: groupsAvg('gc'),
  };
}

function kpis(m) {
  const warn = pc(m.pw, m.n);
  return `<div class="ml-kpis">
    <div class="${warn >= 50 ? 'warn' : ''}"><b>${warn}%</b><span>часу тиск пам'яті підвищений${m.pcr ? `, ${pc(m.pcr, m.n)}% червоний` : ''}</span></div>
    <div class="${m.swap > 8 ? 'warn' : ''}"><b>${n1(m.swap)} ГБ</b><span>своп у середньому, пік ${n1(m.swapMax)}</span></div>
    <div><b>${n1(m.so)} ГБ</b><span>записано у своп</span></div>
    <div><b>${Math.round(m.cpu)}%</b><span>процесор у середньому, пік ${Math.round(m.cpuMax)}%</span></div>
    <div><b>${mins(m.n)}</b><span>Mac працював, ${hm(m.first)}–${hm(new Date(Date.parse(m.last) + 6e5).toISOString())}</span></div>
  </div>`;
}

// графік дня: смуга тиску, пам'ять групами + своп, процесор групами, фокус, доріжки сесій Claude
function dayChart(m) {
  const W = Math.max(300, Math.round((root.clientWidth || 360) - 34));
  const L = 40, R = 6, iw = W - L - R, sw = iw / m.N;
  const lanes = m.lanes.slice(0, W < 520 ? 4 : 6);
  const yP = 4, hP = 10;
  const yM = yP + hP + 18, hM = W < 520 ? 100 : 130;
  const yC = yM + hM + 22, hC = W < 520 ? 60 : 80;
  const yB = yC + hC + 22, hB = m.hasB ? (W < 520 ? 34 : 44) : 0;
  const yF = (m.hasB ? yB + hB : yC + hC) + 20, hF = 12;
  const yS = yF + hF + 24, hS = 9, gS = 4;
  const H = yS + lanes.length * (hS + gS) + 20;
  const x = (i) => L + i * sw;
  let out = '';
  // сітка годин
  const step = W < 520 ? 6 : 3;
  for (let h = 0; h <= 24; h += step) {
    const xx = L + (h * 6) * sw;
    out += `<line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${yP}" y2="${H - 16}" class="ml-vg"/>`;
    if (h < 24) out += `<text x="${xx.toFixed(1)}" y="${H - 3}" text-anchor="${h ? 'middle' : 'start'}" class="ml-ax">${String((DAY_START_H + h) % 24).padStart(2, '0')}</text>`;
  }
  // тиск
  out += `<text x="${L - 6}" y="${yP + 9}" text-anchor="end" class="ml-ax">тиск</text>`;
  m.slots.forEach((s, i) => {
    if (!s) return;
    const r = s.pc / s.n > 0.3 ? 'crit' : s.pw / s.n > 0.3 ? 'warn' : 'ok';
    out += `<rect x="${x(i).toFixed(1)}" y="${yP}" width="${(sw + 0.4).toFixed(1)}" height="${hP}" class="ml-p ${r}"/>`;
  });
  // пам'ять
  const memTot = (s) => (m.hasG && s.g && Object.keys(s.g).length ? GROUPS.reduce((a, [g]) => a + (Number(s.g[g]) || 0), 0) : Number(s.u) || 0);
  const mx = Math.max(18, ...m.slots.filter(Boolean).map((s) => Math.max(memTot(s), Number(s.sm) || 0)));
  const ymax = Math.ceil(mx / 6) * 6;
  const yv = (v) => yM + hM - (v / ymax) * hM;
  for (let t = 0; t <= ymax; t += ymax > 30 ? 12 : 6) out += `<line x1="${L}" x2="${W - R}" y1="${yv(t).toFixed(1)}" y2="${yv(t).toFixed(1)}" class="ml-gl"/><text x="${L - 6}" y="${(yv(t) + 4).toFixed(1)}" text-anchor="end" class="ml-ax">${t}</text>`;
  out += `<text x="${L}" y="${yM - 6}" class="ml-cap">Пам'ять програм, ГБ</text>`;
  out += `<line x1="${L}" x2="${W - R}" y1="${yv(18).toFixed(1)}" y2="${yv(18).toFixed(1)}" class="ml-ram"/><text x="${W - R}" y="${(yv(18) - 3).toFixed(1)}" text-anchor="end" class="ml-ramt">18 ГБ фізичної</text>`;
  out += stackRects(m, 'g', yv, yM + hM, (s) => (m.hasG && s.g && Object.keys(s.g).length ? null : Number(s.u) || 0), x, sw);
  out += line(m, (s) => Number(s.s), yv, x, sw, 'ml-swap');
  // процесор
  const yc = (v) => yC + hC - (Math.min(100, v) / 100) * hC;
  out += `<text x="${L}" y="${yC - 6}" class="ml-cap">Процесор, %</text>`;
  for (const t of [0, 50, 100]) out += `<line x1="${L}" x2="${W - R}" y1="${yc(t).toFixed(1)}" y2="${yc(t).toFixed(1)}" class="ml-gl"/><text x="${L - 6}" y="${(yc(t) + 4).toFixed(1)}" text-anchor="end" class="ml-ax">${t}</text>`;
  out += stackRects(m, 'gc', yc, yC + hC, (s) => (s.gc && Object.keys(s.gc).length ? null : Number(s.cpu) || 0), x, sw);
  // батарея: смуга = від батареї, лінія = заряд
  if (m.hasB) {
    const yb = (v) => yB + hB - (Math.max(0, Math.min(100, v)) / 100) * hB;
    out += `<text x="${L}" y="${yB - 6}" class="ml-cap">Батарея, % <tspan class="ml-ax">· жовте = без зарядки</tspan></text>`;
    for (const t of [0, 100]) out += `<line x1="${L}" x2="${W - R}" y1="${yb(t).toFixed(1)}" y2="${yb(t).toFixed(1)}" class="ml-gl"/><text x="${L - 6}" y="${(yb(t) + 4).toFixed(1)}" text-anchor="end" class="ml-ax">${t}</text>`;
    m.slots.forEach((s, i) => {
      if (!s?.b?.bm) return;
      out += `<rect x="${x(i).toFixed(1)}" y="${yB}" width="${(sw + 0.4).toFixed(1)}" height="${hB}" class="ml-onbat" opacity="${(0.35 + 0.65 * s.b.bm / s.n).toFixed(2)}"/>`;
    });
    out += line(m, (s) => (s.b?.p1 != null ? Number(s.b.p1) : NaN), yb, x, sw, 'ml-batl');
  }
  // фокус
  out += `<text x="${L - 6}" y="${yF + 10}" text-anchor="end" class="ml-ax">фокус</text>`;
  m.slots.forEach((s, i) => {
    const a = s?.fa?.[0]?.[0];
    if (!a) return;
    out += `<rect x="${x(i).toFixed(1)}" y="${yF}" width="${(sw + 0.4).toFixed(1)}" height="${hF}" fill="${m.acol.get(a) || 'var(--ml-other)'}"/>`;
  });
  // сесії Claude
  lanes.forEach((ln, k) => {
    const y = yS + k * (hS + gS);
    out += `<text x="${L - 6}" y="${y + 8}" text-anchor="end" class="ml-ax">${k + 1}</text>`;
    m.slots.forEach((s, i) => {
      const c = (s?.cs || []).find(([id]) => id === ln.id);
      if (!c) return;
      out += `<rect x="${x(i).toFixed(1)}" y="${y}" width="${Math.max(sw - 0.6, 1).toFixed(1)}" height="${hS}" rx="1.5" fill="${pcol(ln.p)}" opacity="${Math.min(1, 0.35 + c[1] / 12).toFixed(2)}"/>`;
    });
  });
  if (lanes.length) out += `<text x="${L}" y="${yS - 4}" class="ml-cap">Сесії Claude Code (номери в списку нижче)</text>`;
  else out += `<text x="${L}" y="${yS + 6}" class="ml-ax">Claude Code цього дня не працював</text>`;
  // курсор
  const cx = (i) => (x(i) + sw / 2).toFixed(1);
  out += `<line class="ml-cur pin" x1="${cx(S.pin)}" x2="${cx(S.pin)}" y1="${yP}" y2="${H - 16}"/>`;
  out += `<line class="ml-cur" x1="${cx(S.sel)}" x2="${cx(S.sel)}" y1="${yP}" y2="${H - 16}"/>`;
  out += `<rect class="ml-hit" x="${L}" y="0" width="${iw}" height="${H - 14}" data-n="${m.N}" data-l="${L}" data-w="${W}"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" class="ml-chart" role="img" tabindex="0" aria-label="Навантаження Mac протягом дня; стрілки ← → переходять по 10 хвилин">${out}</svg>`;
}
function stackRects(m, key, yv, base, single, x, sw) {
  let out = '';
  m.slots.forEach((s, i) => {
    if (!s) return;
    const one = single(s);
    const xx = x(i).toFixed(1), ww = (sw + 0.4).toFixed(1);
    if (one != null) { out += `<rect x="${xx}" y="${yv(one).toFixed(1)}" width="${ww}" height="${(base - yv(one)).toFixed(1)}" fill="var(--ml-other)"/>`; return; }
    let acc = 0;
    for (const [g] of GROUPS) {
      const v = Number(s[key]?.[g]) || 0;
      if (v <= 0) continue;
      const y0 = yv(acc + v), y1 = yv(acc);
      acc += v;
      out += `<rect x="${xx}" y="${y0.toFixed(1)}" width="${ww}" height="${Math.max(0, y1 - y0).toFixed(1)}" fill="${gcol(g)}"/>`;
    }
  });
  return out;
}
function line(m, f, yv, x, sw, cls) {
  let d = '', pen = false;
  m.slots.forEach((s, i) => {
    const v = s ? f(s) : NaN;
    if (!Number.isFinite(v)) { pen = false; return; }
    d += `${pen ? 'L' : 'M'}${(x(i) + sw / 2).toFixed(1)} ${yv(v).toFixed(1)}`;
    pen = true;
  });
  return d ? `<path d="${d}" class="${cls}"/>` : '';
}

// що було в роботі в цю 10-хвилинку
function detail(m, i) {
  const s = m.slots[i];
  const at = new Date(m.from + i * 6e5).toISOString();
  const head = `${hm(at)}–${hm(new Date(m.from + (i + 1) * 6e5).toISOString())}`;
  const pinned = i === S.pin;
  const tag = pinned && i === m.worst ? '<span class="ml-tag">найважчий момент дня</span>' : pinned ? '<span class="ml-tag">вибрано</span>' : '';
  if (!s) return `<div class="ml-dh"><b>${head}</b>${tag}</div><p class="muted">Записів немає: Mac спав або був вимкнений.</p>`;
  const lvl = s.pc / s.n > 0.3 ? ['crit', 'червоний'] : s.pw / s.n > 0.3 ? ['warn', 'жовтий'] : ['ok', 'зелений'];
  const bars = (key, unit, digits) => {
    const rows = GROUPS.map(([g, t]) => [g, t, Number(s[key]?.[g]) || 0]).filter((r) => r[2] > (unit === '%' ? 0.5 : 0.1)).sort((a, b) => b[2] - a[2]);
    if (!rows.length) return '';
    const mx = Math.max(...rows.map((r) => r[2]));
    return rows.map(([g, t, v]) => `<div class="ml-br"><span><i class="ml-dot" style="background:${gcol(g)}"></i>${esc(t)}</span><span class="b"><i style="width:${((v / mx) * 100).toFixed(0)}%;background:${gcol(g)}"></i></span><b>${digits ? n1(v) : Math.round(v)}${unit}</b></div>`).join('');
  };
  const procs = (list, unit) => (list || []).length ? `<ul class="ml-procs">${list.map(([p, v]) => `<li><span>${esc(p)}</span><b>${unit === '%' ? `${n1(v)}%` : `${n1(v)} ГБ`}</b></li>`).join('')}</ul>` : '';
  const hourKey = kyiv(at).slice(0, 13);
  const scr = (m.d.screen || []).filter((r) => kyiv(r.h).slice(0, 13) === hourKey);
  const scrApps = scr.filter((r) => r.k === 'app').slice(0, 4);
  const scrProj = scr.filter((r) => r.k === 'project').slice(0, 4);
  const focus = (s.fa || []).length
    ? s.fa.map(([a, k]) => `<li><span><i class="ml-dot" style="background:${m.acol.get(a) || 'var(--ml-other)'}"></i>${esc(a)}</span><b>${k} хв</b></li>`).join('')
    : scrApps.map((r) => `<li><span>${esc(r.a)}</span><b>${mins(r.s / 60)} за год.</b></li>`).join('');
  const ses = (s.cs || []).map(([id, k]) => {
    const x = m.sess.get(id) || {};
    const lane = m.lanes.findIndex((l) => l.id === id);
    return `<li><span><i class="ml-dot" style="background:${pcol(x.p)}"></i>${lane >= 0 && lane < 6 ? `<em>${lane + 1}</em> ` : ''}${esc(x.t || 'Без назви')}<small>${esc(x.pn || x.p || '')}</small></span><b>${k} ${plural(k, 'запит', 'запити', 'запитів')}</b></li>`;
  }).join('');
  const b = s.b && s.b.p1 != null ? s.b : null;
  const batFact = !b ? '' : b.bm
    ? `<span class="ml-onb">Від батареї <b>${b.bm} хв</b>, ${Math.round(b.p0)}→${Math.round(b.p1)}%${b.w != null ? `, <b>≈${Math.round(b.w)} Вт</b>` : ''}</span>`
    : `<span>На зарядці${b.ch ? ', заряджається' : ''}, <b>${Math.round(b.p1)}%</b></span>`;
  const en = b ? energyShare([{ b, k: 1 }]) : null;
  const batCol = !b ? '' : `<div><h3>${b.bm ? 'Що брало батарею' : 'Що брало енергію'}</h3>${en.rows.length ? `<ul class="ml-procs">${en.rows.slice(0, 5).map((r) => `<li><span>${esc(r.p)}</span><b>${b.bm && r.w != null ? `≈${n1(r.w)} Вт` : `${Math.round(r.share * 100)}%`}</b></li>`).join('')}</ul>` : '<p class="muted small">Невідомо.</p>'}</div>`;
  return `<div class="ml-dh"><b>${head}</b><span class="ml-lvl ${lvl[0]}">тиск ${lvl[1]}${s.pw ? `, ${s.pw} з ${s.n} хв підвищений` : ''}</span>${tag}</div>
    <div class="ml-dfacts">${batFact}<span>Своп <b>${n1(s.s)} ГБ</b></span><span>У своп записано <b>${n1(s.so)} ГБ</b></span><span>Зайнято <b>${n1(s.u)} ГБ</b></span><span>Процесор <b>${Math.round(s.cpu || 0)}%</b>, пік ${Math.round(s.cpm || 0)}%</span>${s.f ? `<span>Figma відкрито: <b>${s.f}</b></span>` : ''}</div>
    <div class="ml-dcols${batCol ? ' five' : ''}">${b?.bm ? batCol : ''}
      <div><h3>Хто тримав пам'ять</h3>${bars('g', ' ГБ', true) || '<p class="muted small">Груп ще не записувалось.</p>'}${procs(s.tr)}</div>
      <div><h3>Хто вантажив процесор</h3>${bars('gc', '%', false) || '<p class="muted small">Процесор по програмах ще не записано.</p>'}${procs(s.tc, '%')}</div>
      <div><h3>У фокусі${(s.fa || []).length ? '' : scrApps.length ? ' цієї години' : ''}</h3>${focus ? `<ul class="ml-procs">${focus}</ul>` : '<p class="muted small">Невідомо.</p>'}
        ${scrProj.length ? `<h3>Claude цієї години</h3><ul class="ml-procs">${scrProj.map((r) => `<li><span>${esc(r.a)}</span><b>${mins(r.s / 60)}</b></li>`).join('')}</ul>` : ''}</div>
      <div><h3>Claude Code працював</h3>${ses ? `<ul class="ml-procs ml-ses">${ses}</ul>` : '<p class="muted small">Жодна сесія не робила запитів.</p>'}</div>
      ${b && !b.bm ? batCol : ''}
    </div>`;
}

// батарея: підсумок, хто брав енергію і відрізки без зарядки
function batFacts(min, drop, w) {
  const rate = min >= 20 && drop > 0 ? drop / (min / 60) : null;
  return `<div class="ml-bfacts">
    <div><b>${mins(min)}</b><span>без зарядки</span></div>
    <div><b>${drop ? `−${Math.round(drop)}%` : '–'}</b><span>заряду витрачено</span></div>
    <div class="${rate >= 20 ? 'warn' : ''}"><b>${rate ? `${Math.round(rate)}% / год` : '–'}</b><span>${rate ? `повного заряду вистачило б на ${n1(100 / rate)} год` : 'замало даних для темпу'}</span></div>
    <div><b>${w != null ? `≈${Math.round(w)} Вт` : '–'}</b><span>середня потужність</span></div>
  </div>`;
}
function energyBars(rows, w) {
  const top = rows.filter((r) => r.share >= 0.01).slice(0, 8);
  if (!top.length) return '<p class="muted small">Невідомо.</p>';
  const mx = top[0].share;
  return top.map((r) => `<div class="ml-br ml-eb"><span title="${esc(r.p)}">${esc(r.p)}</span><span class="b"><i style="width:${((r.share / mx) * 100).toFixed(0)}%"></i></span><b>${w != null ? `≈${n1(r.w)} Вт` : `${Math.round(r.share * 100)}%`}</b></div>`).join('');
}
function dayBattery(m) {
  if (!m.batMin) return '';
  const runs = m.runs.map((r) => {
    const e = energyShare(r.items.map((s) => ({ b: s.b, k: s.b.bm })));
    const t0 = new Date(m.from + r.i * 6e5).toISOString(), t1 = new Date(m.from + (r.j + 1) * 6e5).toISOString();
    const drop = batDrop(r.items);
    return `<li><span>${hm(t0)}–${hm(t1)}<small>${esc(e.rows.slice(0, 2).map((x) => x.p).join(', '))}</small></span><b>${drop ? `−${Math.round(drop)}%` : '–'}${e.w != null ? ` · ≈${Math.round(e.w)} Вт` : ''}</b></li>`;
  }).join('');
  return `<section class="card ml-wide"><h2>Що садило батарею</h2>${batFacts(m.batMin, m.batDrop, m.batE.w)}
    <div class="ml-bcols"><div><h3>Хто брав енергію без зарядки</h3>${energyBars(m.batE.rows, m.batE.w)}</div>
    ${runs ? `<div><h3>Коли був без зарядки</h3><ul class="ml-procs">${runs}</ul></div>` : ''}</div>
    <p class="muted small">Енергія процесів як у «Моніторі активності» (вкладка «Енергія»), Вт = частка від потужності, яку показує батарея, тобто оцінка. «Екран і вікна» росте з яскравістю й анімаціями.</p></section>`;
}
function barsCard(title, rows, unit, digits, note) {
  if (!rows.length) return '';
  const mx = Math.max(...rows.map((r) => r.v), 1e-9);
  return `<section class="card"><h2>${title}</h2>${rows.sort((a, b) => b.v - a.v).map((r) => `<div class="ml-br"><span><i class="ml-dot" style="background:${gcol(r.g)}"></i>${esc(r.t)}</span><span class="b"><i style="width:${((r.v / mx) * 100).toFixed(0)}%;background:${gcol(r.g)}"></i></span><b>${digits ? n1(r.v) : Math.round(r.v)}${unit}</b></div>`).join('')}${note ? `<p class="muted small">${note}</p>` : ''}</section>`;
}
function dayGroups(m) {
  return barsCard('Хто тримав пам\'ять', m.gMem, ' ГБ', true, 'Середнє за день, пам\'ять процесів разом зі стиснутою. Може бути більше за 18 ГБ: частина лежить у свопі.')
    + barsCard('Хто вантажив процесор', m.gCpu, '%', false, 'Середнє за день, % усього процесора Mac.');
}
function daySessions(m) {
  if (!m.lanes.length) return '';
  const rows = m.lanes.slice(0, 12).map((l, k) => {
    const slots = m.slots.filter((s) => (s?.cs || []).some(([id]) => id === l.id));
    const warn = slots.reduce((a, s) => a + s.pw, 0), n = slots.reduce((a, s) => a + s.n, 0);
    const t0 = new Date(m.from + l.first * 6e5).toISOString(), t1 = new Date(m.from + (l.last + 1) * 6e5).toISOString();
    return `<li><span class="ml-sn" style="background:${pcol(l.p)}">${k < 6 ? k + 1 : ''}</span><span class="t">${esc(l.t || 'Без назви')}<small>${esc(l.pn || l.p || '')} · ${hm(t0)}–${hm(t1)} · ${l.n} ${plural(l.n, 'запит', 'запити', 'запитів')}</small></span>
      <span class="${pc(warn, n) >= 50 ? 'ml-w' : 'muted'}">${n ? `тиск ${pc(warn, n)}%` : ''}</span></li>`;
  }).join('');
  return `<section class="card ml-wide"><h2>Задачі Claude Code за день</h2><p class="sub">Сесії, які робили запити цього дня, і скільки часу в їхні 10-хвилинки тиск пам'яті був підвищений.</p><ol class="ml-sess">${rows}</ol></section>`;
}
function dayFocus(m) {
  const scr = m.d.screen || [];
  if (!scr.length && !m.fa.length) return '';
  const pressHour = new Map();
  m.slots.forEach((s) => { if (!s) return; const k = kyiv(s.at).slice(0, 13); const p = pressHour.get(k) || [0, 0]; p[0] += s.pw; p[1] += s.n; pressHour.set(k, p); });
  const agg = new Map();
  for (const r of scr) {
    const key = `${r.k}:${r.a}`;
    const a = agg.get(key) || { k: r.k, a: r.a, s: 0, sp: 0 };
    a.s += r.s;
    const p = pressHour.get(kyiv(r.h).slice(0, 13));
    if (p && p[1] && p[0] / p[1] >= 0.5) a.sp += r.s;
    agg.set(key, a);
  }
  const rows = [...agg.values()].filter((r) => r.k === 'app' || r.k === 'project').sort((a, b) => b.s - a.s).slice(0, 10);
  if (!rows.length) return '';
  return `<section class="card"><h2>На екрані за день</h2>${focusTable(rows)}<p class="muted small">З екранного часу Mac. «З тиском» = години, коли тиск пам'яті був підвищений щонайменше половину часу.</p></section>`;
}
function focusTable(rows) {
  const mx = Math.max(...rows.map((r) => r.s), 1);
  return `<div class="ml-ft"><div class="h"><span></span><span>На екрані</span><span>З тиском</span></div>${rows.map((r) => `<div><span>${r.k === 'project' ? `<small>Claude:</small> ${esc(r.a.replace(/^Claude: /, ''))}` : esc(r.a)}</span><span class="b"><i style="width:${((r.s / mx) * 100).toFixed(0)}%"></i><i class="p" style="width:${((r.sp / mx) * 100).toFixed(0)}%"></i></span><b>${mins(r.s / 60)}</b><b class="${r.sp > r.s * 0.5 ? 'ml-w' : 'muted'}">${r.sp ? mins(r.sp / 60) : '–'}</b></div>`).join('')}</div>`;
}

// ---------- тиждень і місяць ----------
function periodView() {
  const { from, to } = range();
  const hs = (S.ov.hours || []).map((h) => ({ ...h, ld: lday(h.h), hh: +kyiv(h.h).slice(11, 13) })).filter((h) => h.ld >= from && h.ld <= to);
  if (!hs.length) return `<section class="card"><h2>${S.view === 'week' ? 'Тиждень' : 'Місяць'}</h2><p class="empty">За цей період записів немає.</p></section>`;
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const by = new Map(days.map((d) => [d, { d, n: 0, pw: 0, pc: 0, s: 0, sm: 0, so: 0, cpu: 0, f: 0 }]));
  for (const h of hs) {
    const x = by.get(h.ld);
    x.n += h.n; x.pw += h.pw; x.pc += h.pc; x.so += Number(h.so) || 0; x.s += (Number(h.s) || 0) * h.n; x.cpu += (Number(h.cpu) || 0) * h.n;
    x.sm = Math.max(x.sm, Number(h.sm) || 0); x.f = Math.max(x.f, h.f || 0);
  }
  for (const x of by.values()) { x.s /= x.n || 1; x.cpu /= x.n || 1; }
  const live = [...by.values()].filter((x) => x.n);
  const N = hs.reduce((a, h) => a + h.n, 0) || 1;
  const w = (f) => hs.reduce((a, h) => a + (Number(h[f]) || 0) * h.n, 0) / N;
  const k = live.length;
  const head = `<div class="ml-kpis">
    <div class="${pc(hs.reduce((a, h) => a + h.pw, 0), N) >= 50 ? 'warn' : ''}"><b>${pc(hs.reduce((a, h) => a + h.pw, 0), N)}%</b><span>часу тиск пам'яті підвищений</span></div>
    <div class="${w('s') > 8 ? 'warn' : ''}"><b>${n1(w('s'))} ГБ</b><span>своп у середньому, пік ${n1(Math.max(...live.map((x) => x.sm)))}</span></div>
    <div><b>${n1(live.reduce((a, x) => a + x.so, 0) / k)} ГБ</b><span>записано у своп за день</span></div>
    <div><b>${Math.round(w('cpu'))}%</b><span>процесор у середньому</span></div>
    <div><b>${mins(N / k)}</b><span>Mac працює на день, ${k} ${plural(k, 'день', 'дні', 'днів')} з даними</span></div>
  </div>`;
  return head + `<div class="ml-grid">${daysCard(days, by)}${periodBattery(hs)}${profileCard(hs)}${periodGroups(hs)}${periodFocus(from, to)}${figmaCard(hs)}</div>`
    + `<p class="muted small know-hint">Середнє лише за дні, коли Mac працював. Тап по дню відкриває його графік з тим, що тоді було в роботі.</p>`;
}
function daysCard(days, by) {
  const W = Math.max(300, Math.round((root.clientWidth || 360) - 34));
  const H = 170, L = 34, R = 6, T = 8, B = 22, iw = W - L - R, ih = H - T - B;
  const bw = iw / days.length;
  const y = (v) => T + ih - (v / 100) * ih;
  let out = '';
  for (const t of [0, 50, 100]) out += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="ml-gl"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="ml-ax">${t}%</text>`;
  const every = Math.ceil(days.length / Math.max(3, Math.floor(iw / 46)));
  days.forEach((d, i) => {
    const x = by.get(d);
    const ww = Math.max(Math.min(bw * 0.7, 44), 1), xx = L + i * bw + (bw - ww) / 2;
    if (x.n) {
      const wv = pc(x.pw, x.n), cv = pc(x.pc, x.n);
      out += `<rect x="${xx.toFixed(1)}" y="${y(wv).toFixed(1)}" width="${ww.toFixed(1)}" height="${(ih * wv / 100).toFixed(1)}" class="ml-p warn"/>`;
      if (cv) out += `<rect x="${xx.toFixed(1)}" y="${y(cv).toFixed(1)}" width="${ww.toFixed(1)}" height="${(ih * cv / 100).toFixed(1)}" class="ml-p crit"/>`;
      out += `<circle cx="${(xx + ww / 2).toFixed(1)}" cy="${y(x.cpu).toFixed(1)}" r="3" class="ml-cpu"/>`;
    }
    const tip = `<b>${esc(dmw(d))}</b>${x.n ? `<div class="r"><span>Тиск підвищений</span><span>${pc(x.pw, x.n)}%</span></div><div class="r"><span>Своп</span><span>${n1(x.s)} ГБ, пік ${n1(x.sm)}</span></div><div class="r"><span>У своп записано</span><span>${n1(x.so)} ГБ</span></div><div class="r"><span>Процесор</span><span>${Math.round(x.cpu)}%</span></div><div class="r"><span>Mac працював</span><span>${mins(x.n)}</span></div><div class="r tot"><span>Тап: відкрити день</span><span></span></div>` : '<div class="r"><span>Записів немає</span><span></span></div>'}`;
    out += `<rect x="${(L + i * bw).toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${ih}" class="ml-hitd" data-tip="${esc(tip)}" ${x.n ? `data-goto="${d}"` : ''}/>`;
    if (!((days.length - 1 - i) % every)) out += `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ml-ax">${days.length > 8 ? +d.slice(8, 10) : WD[wday(d)]}</text>`;
  });
  return `<section class="card ml-wide"><h2>По днях</h2><p class="sub">Стовпчик = частка часу з підвищеним тиском пам'яті (темніше червоний), крапка = процесор у середньому.</p>
    <svg viewBox="0 0 ${W} ${H}" width="100%" class="ml-chart" role="img" aria-label="Тиск пам'яті по днях">${out}</svg></section>`;
}
function profileCard(hs) {
  const hrs = Array.from({ length: 24 }, (_, i) => (DAY_START_H + i) % 24);
  const by = new Map(hrs.map((h) => [h, { n: 0, pw: 0, s: 0, cpu: 0, days: new Set() }]));
  for (const h of hs) { const x = by.get(h.hh); x.n += h.n; x.pw += h.pw; x.s += (Number(h.s) || 0) * h.n; x.cpu += (Number(h.cpu) || 0) * h.n; x.days.add(h.ld); }
  const W = Math.max(300, Math.round((root.clientWidth || 360) / (root.clientWidth > 900 ? 2 : 1) - 34));
  const H = 170, L = 34, R = 6, T = 8, B = 22, iw = W - L - R, ih = H - T - B;
  const bw = iw / 24;
  const y = (v) => T + ih - (v / 100) * ih;
  let out = '', path = '';
  for (const t of [0, 50, 100]) out += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="ml-gl"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="ml-ax">${t}%</text>`;
  hrs.forEach((hh, i) => {
    const x = by.get(hh);
    const xx = L + i * bw;
    if (x.n) {
      const wv = pc(x.pw, x.n);
      out += `<rect x="${(xx + bw * 0.15).toFixed(1)}" y="${y(wv).toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${(ih * wv / 100).toFixed(1)}" class="ml-p warn"/>`;
      path += `${path ? 'L' : 'M'}${(xx + bw / 2).toFixed(1)} ${y(x.cpu / x.n).toFixed(1)}`;
    }
    const tip = `<b>${String(hh).padStart(2, '0')}:00–${String((hh + 1) % 24).padStart(2, '0')}:00</b>${x.n ? `<div class="r"><span>Тиск підвищений</span><span>${pc(x.pw, x.n)}%</span></div><div class="r"><span>Своп</span><span>${n1(x.s / x.n)} ГБ</span></div><div class="r"><span>Процесор</span><span>${Math.round(x.cpu / x.n)}%</span></div><div class="r tot"><span>Днів з даними</span><span>${x.days.size}</span></div>` : '<div class="r"><span>Mac у цю годину не працював</span><span></span></div>'}`;
    out += `<rect x="${xx.toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${ih}" class="ml-hitd" data-tip="${esc(tip)}"/>`;
    if (!(i % (W < 420 ? 6 : 3))) out += `<text x="${(xx + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ml-ax">${String(hh).padStart(2, '0')}</text>`;
  });
  if (path) out += `<path d="${path}" class="ml-cpuline"/>`;
  return `<section class="card"><h2>Типовий день</h2><p class="sub">Середнє по годинах доби: стовпчик = тиск підвищений, лінія = процесор.</p>
    <svg viewBox="0 0 ${W} ${H}" width="100%" class="ml-chart" role="img" aria-label="Навантаження по годинах доби">${out}</svg></section>`;
}
function periodGroups(hs) {
  const avg = (key) => GROUPS.map(([g, t]) => {
    const xs = hs.filter((h) => h[key] && h[key][g] != null);
    const n = xs.reduce((a, h) => a + h.n, 0);
    return { g, t, v: n ? xs.reduce((a, h) => a + Number(h[key][g]) * h.n, 0) / n : null };
  }).filter((x) => x.v != null);
  return barsCard('Хто тримає пам\'ять', avg('g'), ' ГБ', true, 'Середнє за період, пам\'ять процесів разом зі стиснутою.')
    + barsCard('Хто вантажить процесор', avg('gc'), '%', false, 'Середнє за період.');
}
function periodFocus(from, to) {
  const agg = new Map();
  for (const r of S.ov.focus || []) {
    if (r.d < from || r.d > to) continue;
    const key = `${r.k}:${r.a}`;
    const a = agg.get(key) || { k: r.k, a: r.a, s: 0, sp: 0 };
    a.s += r.s; a.sp += r.sp || 0;
    agg.set(key, a);
  }
  const rows = [...agg.values()].sort((a, b) => b.sp - a.sp || b.s - a.s).slice(0, 10);
  if (!rows.length) return '';
  return `<section class="card"><h2>Що було на екрані, коли пам'яті бракувало</h2>${focusTable(rows)}<p class="muted small">З екранного часу Mac. «З тиском» = години, коли тиск пам'яті був підвищений щонайменше пів години. Claude поділено на проєкти.</p></section>`;
}
function periodBattery(hs) {
  // години по порядку, діра (Mac спав) = null, щоб розряд уві сні не потрапив у темп
  const seq = [];
  hs.forEach((h, i) => { if (i && Date.parse(h.h) - Date.parse(hs[i - 1].h) > 36e5) seq.push(null); seq.push(h); });
  const onb = hs.filter((h) => h.b?.bm);
  if (!onb.length) return '';
  const min = onb.reduce((a, h) => a + h.b.bm, 0);
  const e = energyShare(onb.map((h) => ({ b: h.b, k: h.b.bm })));
  const byDay = new Map();
  for (const h of onb) { const x = byDay.get(h.ld) || []; x.push(h); byDay.set(h.ld, x); }
  const dayRows = [...byDay.entries()].sort().map(([d, xs]) => {
    const m = xs.reduce((a, h) => a + h.b.bm, 0);
    const drop = batDrop(seq.filter((h) => !h || h.ld === d));
    const top = energyShare(xs.map((h) => ({ b: h.b, k: h.b.bm }))).rows[0];
    const rate = m >= 20 && drop ? drop / (m / 60) : null;
    return `<li><span><button type="button" class="link-btn" data-goto="${esc(d)}">${esc(dmw(d))}</button><small>${top ? esc(top.p) : ''}</small></span><b>${mins(m)} · ${drop ? `−${Math.round(drop)}%` : '–'}${rate ? ` · ${Math.round(rate)}%/год` : ''}</b></li>`;
  }).join('');
  return `<section class="card ml-wide"><h2>Що садить батарею</h2>${batFacts(min, batDrop(seq), e.w)}
    <div class="ml-bcols"><div><h3>Хто бере енергію без зарядки</h3>${energyBars(e.rows, e.w)}</div>
    <div><h3>Дні без зарядки</h3><ul class="ml-procs">${dayRows}</ul></div></div>
    <p class="muted small">Лише години, коли Mac працював від батареї. Енергія процесів як у «Моніторі активності», Вт = оцінка за часткою.</p></section>`;
}
function figmaCard(hs) {
  const fig = [0, 1, 2].map((c) => {
    const xs = hs.filter((h) => (c === 2 ? h.f >= 2 : (h.f || 0) === c));
    const n = xs.reduce((a, h) => a + h.n, 0);
    return { c, hours: xs.length, warn: n ? xs.reduce((a, h) => a + h.pw, 0) / n : null, swap: n ? xs.reduce((a, h) => a + (Number(h.s) || 0) * h.n, 0) / n : null, so: xs.length ? xs.reduce((a, h) => a + (Number(h.so) || 0), 0) / xs.length : null };
  }).filter((x) => x.hours);
  if (fig.length < 2) return '';
  return `<section class="card"><h2>Скільки коштує Figma</h2><div class="ml-fig"><div class="h"><span>Відкрито</span><span>Годин</span><span>Тиск</span><span>Своп</span><span>У своп/год</span></div>
    ${fig.map((f) => `<div><span>${f.c === 0 ? 'без Figma' : f.c === 1 ? 'одна Figma' : 'дві Figma'}</span><span>${f.hours}</span><span>${Math.round((f.warn || 0) * 100)}%</span><span>${n1(f.swap)} ГБ</span><span>${n1(f.so)} ГБ</span></div>`).join('')}</div>
    <p class="muted small">Ті години періоду, коли відкрито різну кількість Figma (Figma і Figma Beta).</p></section>`;
}

// ---------- події ----------
function onClick(e) {
  const b = e.target.closest('[data-view],[data-nav],[data-goto]');
  if (b && root.contains(b)) {
    if (b.dataset.view) { S.view = b.dataset.view; savePrefs(); }
    else if (b.dataset.goto) { S.day = b.dataset.goto; S.view = 'day'; S.pin = S.sel = null; savePrefs(); }
    else if (b.dataset.nav === '0') S.day = today();
    else if (b.dataset.nav) shift(+b.dataset.nav);
    if (!b.dataset.view) S.pin = S.sel = null;
    render();
    return;
  }
  const hit = e.target.closest('.ml-hit');
  if (hit) { const i = slotAt(e, hit); if (i != null) { S.pin = S.sel = i; updateDay(); } }
}
function slotAt(e, hit) {
  const svg = hit.ownerSVGElement;
  const r = svg.getBoundingClientRect();
  const W = +hit.dataset.w, L = +hit.dataset.l, N = +hit.dataset.n;
  const xv = ((e.clientX - r.left) / r.width) * W;
  const i = Math.floor(((xv - L) / (W - L - 6)) * N);
  return i >= 0 && i < N ? i : null;
}
function onMove(e) {
  const hit = e.target.closest('.ml-hit');
  if (hit) {
    hideTip();
    const i = slotAt(e, hit);
    if (i != null && i !== S.sel) { S.sel = i; updateDay(); }
    return;
  }
  const t = e.target.closest('[data-tip]');
  if (!t) { hideTip(); return; }
  tipEl.innerHTML = t.dataset.tip;
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  let left = e.clientX + 14, top = e.clientY + 14;
  if (left + r.width > innerWidth - 8) left = e.clientX - r.width - 14;
  if (top + r.height > innerHeight - 8) top = e.clientY - r.height - 14;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1; // великий монітор: styles.css --z
  tipEl.style.left = `${Math.max(8, left) / z}px`;
  tipEl.style.top = `${Math.max(8, top) / z}px`;
}
function onLeave() {
  hideTip();
  if (S.view === 'day' && S.sel !== S.pin) { S.sel = S.pin; updateDay(); }
}
function onKey(e) {
  if (!e.target.closest?.('.ml-chart') || S.view !== 'day') return;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  const d = S.days.get(S.day);
  if (!d) return;
  e.preventDefault();
  const N = root.querySelector('.ml-hit')?.dataset.n || 144;
  S.pin = S.sel = Math.max(0, Math.min(N - 1, (S.pin ?? 0) + (e.key === 'ArrowLeft' ? -1 : 1)));
  updateDay();
}
// лише курсор і панель, без перемальовування всього графіка
function updateDay() {
  const d = S.days.get(S.day);
  if (!d) return;
  const m = dayModel(d);
  const hit = root.querySelector('.ml-hit');
  if (!hit) return;
  const L = +hit.dataset.l, W = +hit.dataset.w, sw = (W - L - 6) / m.N;
  const cx = (i) => (L + i * sw + sw / 2).toFixed(1);
  const [pin, cur] = [root.querySelector('.ml-cur.pin'), root.querySelector('.ml-cur:not(.pin)')];
  pin?.setAttribute('x1', cx(S.pin)); pin?.setAttribute('x2', cx(S.pin));
  cur?.setAttribute('x1', cx(S.sel)); cur?.setAttribute('x2', cx(S.sel));
  const det = root.querySelector('.ml-detail');
  if (det) det.innerHTML = detail(m, S.sel);
}
function hideTip() { if (tipEl) tipEl.hidden = true; }

export async function show(opts) {
  ({ sb, mock: MOCK, fake } = opts);
  const fresh = root !== opts.root;
  root = opts.root;
  if (!S.day) S.day = today();
  if (fresh) shell();
  if (!S.ov && !MOCK) { try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c?.hours) S.ov = c; } catch { /* */ } }
  render();
  if (S.loading) return;
  S.loading = true;
  await loadOverview();
  S.loading = false;
  render();
}
export function forget() {
  S.ov = null; S.days.clear(); S.dayErr = {};
  try { localStorage.removeItem(CACHE_KEY); } catch { /* */ }
}
