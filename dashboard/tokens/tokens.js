// LIFE «Токени»: витрата токенів Claude Code по проєктах і задачах + бот LIFE.
// Дані: RPC tokens_overview(p_days), джерело: журнали Claude Code на Mac.
// Вартість це ціна за тарифами API: скільки ліміту з'їдає робота, на підписці стільки не платить.

const CACHE_KEY = 'life.tokens.v1';
const PREFS_KEY = 'life.tokens.prefs.v1';
const GROUPS = [ // порядок і кольори проєктів; усе інше йде в «Інше»
  ['job', 'Основна робота'], ['client', 'Клієнт'], ['life', 'LIFE'], ['blog', 'Блог'], ['study', 'Навчання'],
  ['bot', 'Бот LIFE'], ['other', 'Інше'],
];
const GNAME = Object.fromEntries(GROUPS);
const gOf = (p) => (GNAME[p] && p !== 'other' ? p : 'other');
const col = (g) => `var(--tk-${g})`;

let root, sb, MOCK, fake, tipEl, ro;
const S = { data: null, err: null, loading: false, period: 30, proj: null, metric: 'cost', more: false };
try { Object.assign(S, JSON.parse(localStorage.getItem(PREFS_KEY) || '{}')); } catch { /* */ }
S.more = false;
// Періоди: день, тиждень, місяць, квартал, півроку, рік (ковзні вікна до сьогодні включно)
const PERIODS = [[1, 'День'], [7, 'Тиждень'], [30, 'Місяць'], [90, 'Квартал'], [182, 'Півроку'], [365, 'Рік']];
const PER_TXT = { 1: ['Сьогодні', 'сьогодні', 'вчора'], 7: ['За тиждень', 'за тиждень', 'минулого тижня'], 30: ['За місяць', 'за місяць', 'попереднього місяця'],
  90: ['За квартал', 'за квартал', 'попереднього кварталу'], 182: ['За півроку', 'за півроку', 'попередніх півроку'], 365: ['За рік', 'за рік', 'попереднього року'] };
if (!PER_TXT[S.period]) S.period = S.period === 0 ? 365 : 30; // старі збережені 90/0 = «Усе»
const savePrefs = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify({ period: S.period, metric: S.metric, proj: S.proj })); } catch { /* */ } };

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nbsp = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
function usd(n, exact = false) {
  if (n == null || !Number.isFinite(n)) return '—';
  if (!exact && Math.abs(n) >= 100) return '$' + nbsp(String(Math.round(n)));
  if (Math.abs(n) >= 10) return '$' + nbsp(String(Math.round(n)));
  return '$' + n.toFixed(Math.abs(n) < 1 ? 2 : 1).replace('.', ',');
}
function tok(n) {
  if (!n) return '0';
  for (const [lim, name] of [[1e9, 'млрд'], [1e6, 'млн'], [1e3, 'тис.']]) {
    if (Math.abs(n) >= lim) return (n / lim).toFixed(n / lim >= 100 ? 0 : 1).replace(/\.0$/, '').replace('.', ',') + ' ' + name;
  }
  return String(Math.round(n));
}
const int = (n) => nbsp(String(Math.round(n || 0)));
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const dmy = (iso) => { const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : '')); return `${d.getDate()} ${MON[d.getMonth()]}`; };
const kyivDay = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const val = (r) => (S.metric === 'cost' ? r.c || 0 : (r.i || 0) + (r.o || 0) + (r.cr || 0) + (r.cw || 0));
const fmtV = (n) => (S.metric === 'cost' ? usd(n) : tok(n));

function change(cur, prev) {
  if (!prev) return '';
  const d = Math.round(((cur - prev) / prev) * 100);
  const cls = Math.abs(d) < 10 ? 'flat' : d > 0 ? 'up' : 'down';
  const arr = d > 0 ? '↑' : d < 0 ? '↓' : '';
  return `<span class="tk-chg ${cls}">${arr}${Math.abs(d)}%</span>`;
}

// ---------- дані ----------
async function load() {
  S.loading = true;
  try {
    if (MOCK) S.data = await fake();
    else {
      const { data, error } = await sb.rpc('tokens_overview', { p_days: 400 });
      if (error) throw error;
      S.data = data;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* */ }
    }
    S.err = null;
  } catch (e) {
    S.err = e.message || String(e);
  }
  S.loading = false;
  render();
}

function slice() {
  const D = S.data;
  const today = D.today;
  const all = D.days || [];
  const span = spanDays(all, today);
  const from = addDays(today, -(span - 1));
  const prevFrom = addDays(today, -(2 * span - 1));
  const inP = all.filter((r) => r.d >= from);
  const inPrev = all.filter((r) => r.d >= prevFrom && r.d < from);
  const pick = (rs) => (S.proj ? rs.filter((r) => gOf(r.p) === S.proj) : rs);
  return { today, from, prevFrom, all, inP, inPrev, rows: pick(inP), prev: pick(inPrev) };
}
// «Усе» (period 0) = від першого дня з даними
function spanDays() { return S.period; }
// перший день з даними: разовий пробний запит (Cowork 01.05, $0,17) не рахується
const firstDay = (all, today) => all.reduce((m, r) => (r.c >= 1 && r.d < m ? r.d : m), today);
const perText = () => PER_TXT[S.period][1];
const sum = (rs, k) => rs.reduce((a, r) => a + (typeof k === 'function' ? k(r) : r[k] || 0), 0);
const toks = (r) => (r.i || 0) + (r.o || 0) + (r.cr || 0) + (r.cw || 0);

// ---------- розмітка ----------
function shell() {
  root.innerHTML = '<div class="tkn"></div>';
  tipEl = document.createElement('div');
  tipEl.className = 'tk-tip';
  tipEl.hidden = true;
  document.body.append(tipEl);
  root.addEventListener('click', onClick);
  root.addEventListener('mousemove', onMove);
  root.addEventListener('mouseleave', hideTip);
  let w = 0;
  ro = new ResizeObserver(() => { const nw = root.clientWidth; if (Math.abs(nw - w) > 8 && S.data) { w = nw; render(); } });
  ro.observe(root);
}

function render() {
  const el = root.querySelector('.tkn');
  if (!el) return;
  if (!S.data) {
    el.innerHTML = S.err ? `<p class="empty">Не вдалось завантажити: ${esc(S.err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const v = slice();
  el.innerHTML = bar() + hero(v) + `<div class="tk-grid">${projects(v)}${sessions(v)}${daysChart(v)}${months(v)}${models(v)}${spend(v)}</div>` + foot();
}

function bar() {
  const per = PERIODS.map(([n, t]) =>
    `<button type="button" data-period="${n}" class="${S.period === n ? 'on' : ''}">${t}</button>`).join('');
  const met = [['cost', 'Вартість'], ['tokens', 'Токени']].map(([k, t]) =>
    `<button type="button" data-metric="${k}" class="${S.metric === k ? 'on' : ''}">${t}</button>`).join('');
  const f = S.proj ? `<button type="button" class="tk-filter" data-proj="">${dot(S.proj)}${esc(GNAME[S.proj])}<span aria-hidden="true">×</span></button>` : '';
  return `<div class="tk-bar"><div class="tk-seg">${per}</div><div class="tk-seg">${met}</div>${f}</div>`;
}
const dot = (g) => `<i class="tk-dot" style="background:${col(g)}"></i>`;

function hero(v) {
  const [title, , prevName] = PER_TXT[S.period];
  const agg = (rs) => ({ cost: sum(rs, 'c'), tokens: sum(rs, toks), requests: sum(rs, 'r'), input: sum(rs, 'i'), cache_read: sum(rs, 'cr'), cache_write: sum(rs, 'cw') });
  const w = agg(v.rows), pw = agg(v.prev);
  const cache = (t) => pct(t.cache_read || 0, (t.input || 0) + (t.cache_read || 0) + (t.cache_write || 0));
  const first = firstDay(v.all, v.today);
  const day = S.period === 1;
  const prevFull = first <= v.prevFrom; // попередній період повністю є в журналах
  // день: сьогодні ще не закінчився, тож без відсотка, просто вчорашня сума
  // попереднього періоду в журналах немає: пишемо раз, під вартістю
  const vs = (a, b, f, main) => (day ? `вчора ${f(b)}` : prevFull ? `${change(a, b)} проти ${f(b)} ${prevName}` : main ? 'порівняти ще нема з чим' : '');
  const started = first > v.from; // журнали почались усередині періоду
  const days = started ? Math.round((Date.parse(v.today) - Date.parse(first)) / 864e5) + 1 : S.period;
  const range = day ? dmy(v.today) : `${dmy(started ? first : v.from)} – ${dmy(v.today)}`;
  const reqSub = S.period === 7 && !S.proj ? `${int(S.data.sessions_week)} сесій, минулого тижня ${int(S.data.sessions_prev_week)}` : vs(w.requests, pw.requests, int);
  return `<section class="card tk-hero">
    <h2>${S.proj ? esc(GNAME[S.proj]) + ': ' + title.toLowerCase() : title}<span class="tk-range">${range}${started ? `, журнали з ${dmy(first)}` : ''}</span></h2>
    <div class="tk-kpis">
      <div class="tk-kpi big"><span class="tk-l">Вартість за цінами API</span><b>${usd(w.cost)}</b><span class="tk-s">${[vs(w.cost, pw.cost, usd, 1), day ? '' : `${usd(w.cost / days)} на день`].filter(Boolean).join(' · ')}</span></div>
      <div class="tk-kpi"><span class="tk-l">Токенів</span><b>${tok(w.tokens)}</b><span class="tk-s">${vs(w.tokens, pw.tokens, tok)}</span></div>
      <div class="tk-kpi"><span class="tk-l">Запитів до моделі</span><b>${int(w.requests)}</b><span class="tk-s">${reqSub}</span></div>
      <div class="tk-kpi"><span class="tk-l">З кешу</span><b>${cache(w)}%</b><span class="tk-s">входу читається з кешу, у 10-20 разів дешевше</span></div>
    </div>
    <p class="tk-note muted">Вартість рахується за цінами API: це скільки ліміту з'їдає робота. На підписці Max ти стільки не платиш, число лише для порівняння періодів і проєктів.</p>
  </section>`;
}

function groupsOf(rows) {
  const m = new Map(GROUPS.map(([g]) => [g, { g, v: 0, c: 0, t: 0, r: 0 }]));
  rows.forEach((r) => { const x = m.get(gOf(r.p)); x.v += val(r); x.c += r.c || 0; x.t += toks(r); x.r += r.r || 0; });
  return [...m.values()].filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
}

function projects(v) {
  const gs = groupsOf(v.inP);
  const tot = sum(gs, 'v');
  if (!tot) return `<section class="card tk-proj"><h2>Проєкти</h2><p class="empty">За цей період даних немає.</p></section>`;
  const prev = new Map(groupsOf(v.inPrev).map((x) => [x.g, x.v]));
  // кільце
  const R = 62, C = 2 * Math.PI * R;
  let off = 0;
  const segs = gs.map((x) => {
    const len = (x.v / tot) * C;
    const s = `<circle r="${R}" cx="80" cy="80" fill="none" stroke="${col(x.g)}" stroke-width="${S.proj === x.g ? 26 : 20}"
      stroke-dasharray="${Math.max(len - 1.5, 0.5)} ${C}" stroke-dashoffset="${-off}" class="tk-seg-ring ${S.proj && S.proj !== x.g ? 'dim' : ''}"
      data-proj="${esc(x.g)}" data-tip="${esc(tipProj(x, tot))}"></circle>`;
    off += len;
    return s;
  }).join('');
  const top = S.proj ? gs.find((x) => x.g === S.proj) : gs[0];
  const center = top ? `<text x="80" y="76" text-anchor="middle" class="tk-ring-v">${pct(top.v, tot)}%</text><text x="80" y="96" text-anchor="middle" class="tk-ring-l">${esc(GNAME[top.g])}</text>` : '';
  const list = gs.map((x) => `<button type="button" class="tk-prow ${S.proj === x.g ? 'on' : ''} ${S.proj && S.proj !== x.g ? 'dim' : ''}" data-proj="${S.proj === x.g ? '' : esc(x.g)}">
      ${dot(x.g)}<span class="tk-pn">${esc(GNAME[x.g])}</span>
      <span class="tk-pv">${fmtV(x.v)}</span><span class="tk-pp">${pct(x.v, tot)}%</span>
      <span class="tk-ps">${S.metric === 'cost' ? tok(x.t) + ' токенів' : usd(x.c)} · ${int(x.r)} запитів ${change(x.v, prev.get(x.g))}</span>
      <i class="tk-pbar" style="--w:${(100 * x.v) / gs[0].v}%;background:${col(x.g)}"></i>
    </button>`).join('');
  return `<section class="card tk-proj"><h2>Проєкти ${perText()}</h2>
    <p class="sub">${S.metric === 'cost' ? 'Вартість' : 'Токени'} по проєктах. Тап по проєкту фільтрує весь розділ.</p>
    <div class="tk-proj-in"><svg viewBox="0 0 160 160" class="tk-ring" role="img" aria-label="Частки проєктів">
      <g transform="rotate(-90 80 80)">${segs}</g>${center}</svg>
      <div class="tk-plist">${list}</div></div></section>`;
}
const tipProj = (x, tot) => `<b>${esc(GNAME[x.g])}</b><div class="r"><span>Вартість</span><span>${usd(x.c)}</span></div><div class="r"><span>Токенів</span><span>${tok(x.t)}</span></div><div class="r"><span>Частка</span><span>${pct(x.v, tot)}%</span></div>`;

const monday = (iso) => { const d = new Date(iso + 'T12:00:00Z'); return addDays(iso, -((d.getUTCDay() + 6) % 7)); };
function daysChart(v) {
  let days = [];
  const f0 = firstDay(v.all, v.today);
  const cFrom = S.period < 14 ? addDays(v.today, -13) : v.from < f0 ? f0 : v.from; // день і тиждень: 14 днів для контексту; довгі періоди від початку журналів
  const cRows = cFrom === v.from ? v.rows : v.all.filter((r) => r.d >= cFrom && (!S.proj || gOf(r.p) === S.proj));
  for (let d = cFrom; d <= v.today; d = addDays(d, 1)) days.push(d);
  const weekly = days.length > 120; // довгий період тижнями, інакше стовпчики зливаються
  const bucket = weekly ? monday : (d) => d;
  if (weekly) days = [...new Set(days.map(monday))];
  const by = new Map(days.map((d) => [d, new Map()]));
  cRows.forEach((r) => { const m = by.get(bucket(r.d)); if (!m) return; const g = gOf(r.p); m.set(g, (m.get(g) || 0) + val(r)); });
  const totals = days.map((d) => [...by.get(d).values()].reduce((a, b) => a + b, 0));
  const max = Math.max(...totals, 0);
  const W = Math.max(280, Math.round((root.clientWidth || 360) - 34)); // картка на всю ширину розділу, мінус поля
  const H = 190, L = S.metric === 'cost' ? 44 : 62, B = 22, T = 8, iw = W - L - 6, ih = H - B - T;
  const step = niceStep(max / 4);
  const ymax = Math.max(step * Math.ceil(max / step || 1), step);
  const y = (n) => T + ih - (n / ymax) * ih;
  const bw = iw / days.length;
  let grid = '';
  for (let t = 0; t <= ymax + 1e-9; t += step) grid += `<line x1="${L}" x2="${W - 6}" y1="${y(t)}" y2="${y(t)}" class="tk-gl"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="tk-ax">${fmtV(t)}</text>`;
  const order = GROUPS.map(([g]) => g);
  const bars = days.map((d, i) => {
    const m = by.get(d);
    let acc = 0;
    const x = L + i * bw + bw * 0.14, w = Math.max(bw * 0.72, 1);
    const rects = order.filter((g) => m.get(g)).map((g) => {
      const h = (m.get(g) / ymax) * ih; acc += m.get(g);
      return `<rect x="${x.toFixed(1)}" y="${y(acc).toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(h, 0).toFixed(1)}" fill="${col(g)}"/>`;
    }).join('');
    const tip = `<b>${weekly ? `Тиждень з ${dmy(d)}` : dmy(d)}${!weekly && new Date(d + 'T12:00:00').getDay() % 6 === 0 ? ', вихідний' : ''}</b>` + (totals[i]
      ? order.filter((g) => m.get(g)).map((g) => `<div class="r"><span>${dot(g)}${esc(GNAME[g])}</span><span>${fmtV(m.get(g))}</span></div>`).join('') + `<div class="r tot"><span>Разом</span><span>${fmtV(totals[i])}</span></div>`
      : '<div class="r"><span>Нічого</span><span></span></div>');
    return `<g class="tk-day" data-tip="${esc(tip)}">${rects}<rect x="${(L + i * bw).toFixed(1)}" y="${T}" width="${bw.toFixed(1)}" height="${ih}" class="tk-hit"/></g>`;
  }).join('');
  const lblEvery = Math.ceil(days.length / Math.max(3, Math.floor(iw / 64)));
  const xl = days.map((d, i) => {
    if ((days.length - 1 - i) % lblEvery) return '';
    const cx = L + i * bw + bw / 2;
    const end = cx > W - 26; // останній підпис не вилазить за край
    return `<text x="${(end ? W - 2 : cx).toFixed(1)}" y="${H - 6}" text-anchor="${end ? 'end' : 'middle'}" class="tk-ax">${dmy(d)}</text>`;
  }).join('');
  const avg = totals.reduce((a, b) => a + b, 0) / days.length;
  const peak = totals.indexOf(max);
  return `<section class="card tk-days"><h2>${weekly ? 'По тижнях' : 'По днях'}</h2>
    <p class="sub">У середньому ${fmtV(avg)} на ${weekly ? 'тиждень' : 'день'}${max ? `, найбільше ${weekly ? 'тиждень з ' : ''}${dmy(days[peak])}: ${fmtV(max)}` : ''}.</p>
    <svg viewBox="0 0 ${W} ${H}" width="100%" class="tk-chart" role="img" aria-label="${S.metric === 'cost' ? 'Вартість' : 'Токени'} по днях">${grid}${bars}${xl}</svg>
    <div class="tk-legend">${groupsOf(cRows).map((x) => `<span>${dot(x.g)}${esc(GNAME[x.g])}</span>`).join('')}</div></section>`;
}
// Місяці за весь час: скільки, зміна до попереднього, частки проєктів
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
function months(v) {
  const rs = S.proj ? v.all.filter((r) => gOf(r.p) === S.proj) : v.all;
  const by = new Map();
  rs.forEach((r) => { if (!(val(r) > 0)) return; const k = r.d.slice(0, 7); const m = by.get(k) || new Map(); m.set(gOf(r.p), (m.get(gOf(r.p)) || 0) + val(r)); by.set(k, m); });
  const tot = (k) => [...by.get(k).values()].reduce((a, b) => a + b, 0);
  const ks = [...by.keys()].sort().filter((k) => S.metric !== 'cost' || tot(k) >= 1);
  if (ks.length < 2) return '';
  const max = Math.max(...ks.map(tot));
  const cur = v.today.slice(0, 7);
  const order = GROUPS.map(([g]) => g);
  const rows = [...ks].reverse().map((k, i, arr) => {
    const m = by.get(k), t = tot(k), prev = arr[i + 1] ? tot(arr[i + 1]) : 0;
    const segs = order.filter((g) => m.get(g)).map((g) => `<i style="flex:${m.get(g)};background:${col(g)}"></i>`).join('');
    const tip = `<b>${MONTHS[+k.slice(5) - 1]} ${k.slice(0, 4)}</b>` + order.filter((g) => m.get(g)).map((g) => `<div class="r"><span>${dot(g)}${esc(GNAME[g])}</span><span>${fmtV(m.get(g))}</span></div>`).join('') + `<div class="r tot"><span>Разом</span><span>${fmtV(t)}</span></div>`;
    return `<div class="tk-mon" data-tip="${esc(tip)}"><span class="tk-mon-n">${MONTHS[+k.slice(5) - 1]}${k.slice(0, 4) !== v.today.slice(0, 4) ? ' ' + k.slice(0, 4) : ''}${k === cur ? ' <small>поки</small>' : ''}</span>
      <span class="tk-mon-b"><span style="width:${(100 * t) / max}%">${segs}</span></span>
      <b>${fmtV(t)}</b><span class="tk-mon-c">${k === cur ? '' : change(t, prev)}</span></div>`;
  }).join('');
  return `<section class="card tk-months"><h2>По місяцях</h2>
    <p class="sub">Увесь час з журналів${S.proj ? ' у ' + esc(GNAME[S.proj]) : ''}. Журнали Claude Code на Mac є з серпня 2026, раніших немає.</p>${rows}</section>`;
}
function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

function models(v) {
  const m = new Map();
  v.rows.forEach((r) => {
    const k = r.mn || r.m;
    const x = m.get(k) || { k, v: 0, c: 0, t: 0, r: 0, o: 0 };
    x.v += val(r); x.c += r.c || 0; x.t += toks(r); x.r += r.r || 0; x.o += r.o || 0;
    m.set(k, x);
  });
  const xs = [...m.values()].sort((a, b) => b.v - a.v);
  const tot = sum(xs, 'v');
  if (!tot) return '';
  return `<section class="card tk-models"><h2>Моделі</h2>
    <p class="sub">Яка модель скільки з'їдає${S.proj ? ' у ' + esc(GNAME[S.proj]) : ''}.</p>
    ${xs.map((x) => `<div class="tk-mrow" data-tip="${esc(`<b>${esc(x.k)}</b><div class="r"><span>Вартість</span><span>${usd(x.c)}</span></div><div class="r"><span>Токенів</span><span>${tok(x.t)}</span></div><div class="r"><span>Запитів</span><span>${int(x.r)}</span></div><div class="r"><span>Вихід на запит</span><span>${tok(x.r ? x.o / x.r : 0)}</span></div>`)}">
      <span class="tk-mn">${esc(x.k)}</span><span class="tk-mv">${fmtV(x.v)} <small>${pct(x.v, tot)}%</small></span>
      <i class="tk-mbar"><i style="width:${(100 * x.v) / xs[0].v}%"></i></i></div>`).join('')}
  </section>`;
}

function spend(v) {
  const rs = v.rows.filter((r) => r.ci != null);
  const parts = [
    ['ccr', 'Читання історії з кешу', 'cr', 'tk-c1'], ['ccw', 'Запис нового в кеш', 'cw', 'tk-c2'],
    ['co', 'Відповіді й міркування', 'o', 'tk-c3'], ['ci', 'Новий вхід', 'i', 'tk-c4'],
  ].map(([k, t, tk, c]) => ({ t, c, v: sum(rs, k), n: sum(rs, tk) }));
  const tot = sum(parts, 'v');
  if (!tot) return '';
  const inTok = sum(rs, (r) => (r.i || 0) + (r.cr || 0) + (r.cw || 0));
  return `<section class="card tk-spend"><h2>За що нараховується</h2>
    <p class="sub">На кожному кроці модель заново читає всю розмову, тому довгі чати дорожчають з кожним повідомленням. З кешу йде ${pct(sum(rs, 'cr'), inTok)}% входу.</p>
    <div class="tk-stack">${parts.filter((p) => p.v > 0).map((p) => `<i class="${p.c}" style="flex:${p.v}" data-tip="${esc(`<b>${p.t}</b><div class="r"><span>Вартість</span><span>${usd(p.v)}</span></div><div class="r"><span>Токенів</span><span>${tok(p.n)}</span></div>`)}"></i>`).join('')}</div>
    <div class="tk-parts">${parts.map((p) => `<div><i class="tk-sw ${p.c}"></i><span>${p.t}</span><b>${usd(p.v)}</b><small>${pct(p.v, tot)}% · ${tok(p.n)}</small></div>`).join('')}</div>
    ${v.rows.some((r) => r.p === 'bot') ? '<p class="tk-note muted">Бот LIFE тут не врахований: для нього є лише загальна сума.</p>' : ''}
  </section>`;
}

// згорнуто 6 сесій: тоді картка по висоті як сусідні «Проєкти за весь час»
const FEW = 6;
function sessions(v) {
  const from = v.from;
  let xs = (S.data.sessions || []).filter((s) => kyivDay(s.b) >= from && (!S.proj || gOf(s.p) === S.proj));
  if (!xs.length) return `<section class="card tk-sess"><h2>Найдорожчі сесії</h2><p class="empty">${S.proj === 'bot' ? 'Бот LIFE не має сесій: кожна відповідь окремо.' : 'Сесій за цей період немає.'}</p></section>`;
  const max = xs[0].c || 1;
  const all = xs.length;
  xs = xs.slice(0, S.more ? 40 : FEW);
  const rows = xs.map((s) => {
    const a = kyivDay(s.a), b = kyivDay(s.b);
    const when = a === b ? dmy(a) : `${dmy(a)} – ${dmy(b)}`;
    const meta = [when, s.m, `${int(s.r)} запитів`, tok(s.tok) + ' токенів', s.sub > 0.05 ? `субагенти ${Math.round(s.sub * 100)}%` : ''].filter(Boolean).join(' · ');
    return `<div class="tk-srow"><div class="tk-st">${dot(gOf(s.p))}<span>${esc(s.t || 'Без назви')}</span></div>
      <b class="tk-sc">${usd(s.c)}</b>
      <div class="tk-sm">${esc(GNAME[gOf(s.p)])} · ${esc(meta)}</div>
      <i class="tk-sbar"><i style="width:${(100 * s.c) / max}%;background:${col(gOf(s.p))}"></i></i></div>`;
  }).join('');
  const share = sum(xs.slice(0, 5), 'c') / (sum(v.rows, 'c') || 1);
  return `<section class="card tk-sess"><h2>Найдорожчі сесії</h2>
    <p class="sub">Чати ${perText()} за вартістю${S.proj ? ' у ' + esc(GNAME[S.proj]) : ''}. П'ять найдорожчих це ${Math.round(share * 100)}% усієї вартості.</p>
    ${rows}${all > FEW ? `<button type="button" class="tk-more" data-more="1">${S.more ? 'Згорнути' : `Показати ще ${Math.min(all, 40) - FEW}`}</button>` : ''}</section>`;
}

function foot() {
  const D = S.data;
  const until = D.data_until ? new Date(D.data_until).toLocaleString('uk-UA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Kyiv' }) : '—';
  return `<p class="tk-foot muted">Claude Code з журналів на Mac (щогодини), останній запит ${esc(until)}. Бот LIFE з Telegram. Тексти розмов нікуди не йдуть, лише числа й назви чатів.</p>`;
}

// ---------- події ----------
function onClick(e) {
  const b = e.target.closest('[data-period],[data-metric],[data-proj],[data-more]');
  if (!b || !root.contains(b)) return;
  if (b.dataset.period != null) S.period = +b.dataset.period;
  else if (b.dataset.metric) S.metric = b.dataset.metric;
  else if (b.dataset.proj != null) { S.proj = b.dataset.proj || null; S.more = false; }
  else if (b.dataset.more) S.more = !S.more;
  hideTip();
  savePrefs();
  render();
}
function onMove(e) {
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
function hideTip() { if (tipEl) tipEl.hidden = true; }

// ---------- вхід ----------
export async function show(opts) {
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    shell();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c?.days) S.data = c; } catch { /* */ }
    }
    if (S.proj && !GNAME[S.proj]) S.proj = null;
    render();
    await load();
    return;
  }
  render();
  if (!S.loading && !MOCK) load();
}
