// LIFE «Екран»: скільки часу йде на Mac і iPhone по днях, тижнях і місяцях.
// Дані: RPC screen_overview(): підсумки днів, погодинна смуга
// і застосунки / сайти / проєкти Claude по днях. Збирач на Mac щогодини, iPhone через iCloud
// з запізненням до доби. День логічний: 05:00..05:00 за місцевим часом. Список застосунків з іконками малює спільна
// scrAppsHtml з app.js (opts.lib), як і картка «Екран» на «Дні». Групи SCR_RULES лишились лише для показника
// «Відео й соцмережі».

const CACHE = 'life.screen.v1';
const PREFS = 'life.screen.prefs.v1';
const DAY = 864e5;
const DEVS = { all: 'Разом', mac: 'Mac', iphone: 'iPhone' };

let root, sb, MOCK, fake, LIB;
let D = null;
let err = null;
const S = { p: 'week', a: null, dev: 'all', open: new Set() };
try {
  const s = JSON.parse(localStorage.getItem(PREFS) || '{}');
  if (['day', 'week', 'month'].includes(s.p)) S.p = s.p;
  if (DEVS[s.dev]) S.dev = s.dev;
} catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ p: S.p, dev: S.dev })); } catch { /* */ } };

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MON_FULL = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MON_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dec = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',').replace(/,0+$/, '');
// секунди → «3 год 25 хв» / «40 хв»
function dur(sec) {
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} хв`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} год ${m} хв` : `${h} год`;
}
// коротко для осей і стовпчиків: «40 хв», «6,2 год»
const hh = (sec) => (sec < 3600 ? `${Math.round(sec / 60)} хв` : `${dec(sec / 3600)} год`);
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const pct = (a, b) => { const p = b ? (a / b) * 100 : 0; return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`; };

// місцевий час: хвилини від початку доби
const offFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Kyiv', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
function L(t) {
  const p = Object.fromEntries(offFmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
}
const dayKey = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / DAY;
const dt = (d) => new Date(d * DAY);
const dm = (d) => { const x = dt(d); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; };
// час події як хвилини від 05:00 логічного дня (тож 01:30 = пізніше за 23:00)
function clockMin(iso) {
  const l = L(Date.parse(iso));
  let m = Math.floor((l % DAY) / 60000);
  if (m < 300) m += 1440;
  return m;
}
const clock = (m) => { m = Math.round(m) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const goalMin = () => { const [h, m] = String(LIB?.SCREEN_GOAL || '23:00').split(':').map(Number); return h * 60 + m; };

// ---------- дані ----------
function prep(raw) {
  const days = new Map(), hours = new Map(), items = new Map();
  const slot = (map, d, init) => { if (!map.has(d)) map.set(d, {}); return map.get(d); };
  for (const [k, dev, screen, active, first, last, late, watch, calls] of raw.days || []) {
    slot(days, dayKey(k))[dev] = { screen: +screen || 0, active: +active || +screen || 0, first, last, late: +late || 0, watch: +watch || 0, calls: +calls || 0 };
  }
  for (const [k, dev, hrs] of raw.hours || []) slot(hours, dayKey(k))[dev] = (hrs || []).map((x) => +x || 0);
  for (const [k, dev, kind, id, s, a] of raw.items || []) {
    const o = slot(items, dayKey(k));
    (o[dev] ||= []).push({ kind, id, s: +s || 0, a: a == null ? +s || 0 : +a || 0 });
  }
  const keys = [...days.keys()].sort((a, b) => a - b);
  const nowL = L(Date.now()) - 5 * 3600e3;
  let today = Math.floor(nowL / DAY);
  if (MOCK && keys.length) today = Math.max(today, keys[keys.length - 1]);
  return { days, hours, items, names: raw.names || {}, sync: raw.sync || {}, first: keys[0] ?? today, last: keys[keys.length - 1] ?? today, today };
}

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('screen_overview');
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

// ---------- період ----------
const mondayOf = (d) => d - ((dt(d).getUTCDay() + 6) % 7);
function period(p, a) {
  if (p === 'day') return { from: a, to: a };
  if (p === 'week') { const f = mondayOf(a); return { from: f, to: f + 6 }; }
  const x = dt(a), y = x.getUTCFullYear(), m = x.getUTCMonth();
  return { from: Date.UTC(y, m, 1) / DAY, to: Date.UTC(y, m + 1, 1) / DAY - 1 };
}
// за замовчуванням останній день з даними (сьогодні iPhone і Mac можуть ще не прислати нічого)
// з 1 по 3 число місяць ще порожній: відкриваємо минулий (як у «Грошах»)
const defAnchor = () => (S.p === 'day' ? Math.min(D.today, D.last) : S.p === 'month' && dt(D.today).getUTCDate() <= 3 ? D.today - dt(D.today).getUTCDate() : D.today);
const anchor = () => Math.min(D.today, Math.max(D.first, S.a ?? defAnchor()));
function periodLabel(p, from, to) {
  const x = dt(from);
  if (p === 'day') return `${from === D.today ? 'Сьогодні, ' : from === D.today - 1 ? 'Вчора, ' : ''}${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON_GEN[x.getUTCMonth()]}`;
  if (p === 'week') {
    const y = dt(to);
    return x.getUTCMonth() === y.getUTCMonth() ? `${x.getUTCDate()}–${y.getUTCDate()} ${MON_GEN[x.getUTCMonth()]}` : `${dm(from)} – ${dm(to)}`;
  }
  return `${MON_FULL[x.getUTCMonth()]} ${x.getUTCFullYear()}`;
}

const devList = (dev) => (dev === 'all' ? ['mac', 'iphone'] : [dev]);
const dayVal = (d, dev) => devList(dev).reduce((s, k) => s + (D.days.get(d)?.[k]?.active || 0), 0);
const hasDay = (d, dev) => devList(dev).some((k) => D.days.get(d)?.[k]);

// Розклад дня на застосунки й сайти без подвійного рахунку: браузер ділиться на сайти, Claude показує проєкти
// підрядками (subs). g = група лише для показника «Відео й соцмережі»; у списку груп немає.
function splitDay(d, dev) {
  const out = []; // {id, g, name, sec, kind, subs?}
  const its = D.items.get(d)?.[dev] || [];
  const name = (id) => D.names[id]?.[0] || id;
  const cat = (id) => D.names[id]?.[1] || null;
  const { SCR_BROWSER, scrGroupOf } = LIB;
  if (dev === 'iphone') {
    for (const x of its) if (x.kind === 'app') out.push({ id: x.id, g: scrGroupOf(x.id, cat(x.id)), name: name(x.id), sec: x.a, kind: 'app' });
    return out;
  }
  const projs = its.filter((x) => x.kind === 'project');
  const web = its.filter((x) => x.kind === 'web');
  let browser = 0, bId = null, bSec = 0;
  for (const x of its) {
    if (x.kind !== 'app') continue;
    if (SCR_BROWSER.test(x.id)) { browser += x.a; if (x.a > bSec) { bSec = x.a; bId = x.id; } continue; }
    const it = { id: x.id, g: scrGroupOf(x.id, cat(x.id)), name: name(x.id), sec: x.a, kind: 'app' };
    if (/^com\.anthropic\.claude/.test(x.id) && projs.length) {
      const pSum = projs.reduce((s, p) => s + p.a, 0);
      const k = pSum > x.a ? x.a / pSum : 1;
      it.subs = projs.map((p) => ({ name: /:chat$/.test(p.id) ? 'Чат без проєкту' : /:scratch$/.test(p.id) ? 'Без теки' : name(p.id).replace(/^Claude:\s*/, ''), sec: p.a * k }));
    }
    out.push(it);
  }
  const calls = web.filter((w) => cat(w.id) === 'call');
  const sites = web.filter((w) => cat(w.id) !== 'call');
  const sSum = sites.reduce((s, w) => s + w.a, 0);
  const k = browser && sSum > browser ? browser / sSum : 1;
  let used = 0;
  for (const w of sites) { const s = w.a * k; used += s; out.push({ id: w.id, g: scrGroupOf(w.id, null, true), name: name(w.id), sec: s, kind: 'site' }); }
  for (const w of calls) out.push({ id: w.id, g: 'comm', name: name(w.id), sec: w.s, kind: 'call' });
  if (browser - used >= 60) out.push({ id: bId, g: 'web', name: sites.length ? `${name(bId)}: решта вкладок` : `${name(bId)} (сайти невідомі)`, sec: browser - used, kind: 'site' });
  return out;
}

function stat(from, to, dev) {
  const lo = Math.max(from, D.first), hi = Math.min(to, D.today);
  const r = { total: 0, days: 0, perDay: 0, late: 0, lastMac: [], lastPh: [], firstPh: [], byDev: { mac: 0, iphone: 0 }, devDays: { mac: 0, iphone: 0 }, groups: [], gTotal: 0, list: [] };
  const by = {};
  for (let d = lo; d <= hi; d++) {
    const x = D.days.get(d);
    if (!x || !hasDay(d, dev)) continue;
    r.days++;
    for (const k of devList(dev)) {
      const v = x[k];
      if (!v) continue;
      r.total += v.active;
      r.byDev[k] += v.active;
      r.devDays[k]++;
      r.late += v.late;
      // сьогоднішній вечір ще не скінчився: «закрив о» рахуємо лише за минулі дні
      const fin = d < D.today;
      if (fin && k === 'mac' && v.last) r.lastMac.push({ d, m: clockMin(v.last) });
      if (fin && k === 'iphone' && v.last) r.lastPh.push({ d, m: clockMin(v.last) });
      if (k === 'iphone' && v.first) r.firstPh.push({ d, m: clockMin(v.first) });
      for (const it of splitDay(d, k)) {
        const key = `${it.id}|${it.name}|${k}`;
        const o = (by[key] ||= { id: it.id, g: it.g, name: it.name, dev: k, kind: it.kind, sec: 0, days: new Set(), subs: {} });
        o.sec += it.sec;
        o.days.add(d);
        for (const x of it.subs || []) o.subs[x.name] = (o.subs[x.name] || 0) + x.sec;
      }
    }
    r.list.push(d);
  }
  r.perDay = r.days ? r.total / r.days : 0;
  r.latePer = r.days ? r.late / r.days : 0;
  const gs = {};
  for (const it of Object.values(by)) {
    if (it.sec < 60) continue;
    (gs[it.g] ||= { k: it.g, sec: 0, items: [] }).items.push(it);
    gs[it.g].sec += it.sec;
  }
  r.groups = Object.values(gs).sort((a, b) => (a.k === 'other') - (b.k === 'other') || b.sec - a.sec);
  for (const g of r.groups) g.items.sort((a, b) => b.sec - a.sec);
  r.gTotal = r.groups.reduce((s, g) => s + g.sec, 0);
  // плаский список для «На що пішов час»
  r.items = Object.values(by).filter((it) => it.sec >= 60).sort((a, b) => b.sec - a.sec)
    .map((it) => ({ ...it, subs: Object.entries(it.subs).map(([name, sec]) => ({ name, sec })).sort((a, b) => b.sec - a.sec) }));
  return r;
}
function prevStat(from, dev) {
  if (S.p === 'day') return stat(from - 7, from - 1, dev);
  if (S.p === 'week') return stat(from - 7, from - 1, dev);
  const p = period('month', from - 1);
  return stat(p.from, p.to, dev);
}
const avgMin = (arr) => (arr.length ? arr.reduce((s, x) => s + x.m, 0) / arr.length : null);

// ---------- шапка ----------
const chev = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CHEV_L = chev('M14.5 6l-6 6 6 6'), CHEV_R = chev('M9.5 6l6 6-6 6');
function bar(from, to, r) {
  const seg = [['day', 'День'], ['week', 'Тиждень'], ['month', 'Місяць']]
    .map(([k, t]) => `<button type="button" data-p="${k}" class="${S.p === k ? 'on' : ''}" aria-pressed="${S.p === k}">${t}</button>`).join('');
  const per = S.p === 'day' ? '' : ' на добу';
  const devs = Object.entries(DEVS).map(([k, t]) => {
    const v = k === 'all' ? r.all : r.dev[k];
    return `<button type="button" data-dev="${k}" class="${S.dev === k ? 'on' : ''} ${k}" aria-pressed="${S.dev === k}"><i></i>${t}<small>${v ? `${hh(v)}${per}` : '–'}</small></button>`;
  }).join('');
  const isNow = to >= D.today;
  return `<div class="scn-bar scn-full">
    <div class="scn-dev" role="group" aria-label="Пристрій">${devs}</div>
    <div class="scn-row">
      <div class="scn-seg" role="group" aria-label="Період">${seg}</div>
      <div class="scn-nav">
        <span class="navpair"><button type="button" data-nav="-1" aria-label="Попередній" ${from <= D.first ? 'disabled' : ''}>${CHEV_L}</button><button type="button" data-nav="1" aria-label="Наступний" ${isNow ? 'disabled' : ''}>${CHEV_R}</button></span>
        <span class="scn-plabel">${periodLabel(S.p, from, to)}</span>
        ${isNow ? '<button type="button" class="scn-today is-off" data-nav="0" disabled aria-hidden="true" tabindex="-1">До сьогодні</button>' : '<button type="button" class="scn-today" data-nav="0">До сьогодні</button>'}
      </div>
    </div>
  </div>`;
}

// ---------- висновок і числа ----------
function summary(r, pr) {
  if (!r.days) return '';
  const lead = S.p === 'day' ? `${dur(r.total)} на екрані` : `${dur(r.perDay)} на добу на екрані`;
  const parts = [];
  if (S.dev === 'all' && r.byDev.mac && r.byDev.iphone) {
    const m = r.devDays.mac ? r.byDev.mac / (S.p === 'day' ? 1 : r.devDays.mac) : 0;
    const p = r.devDays.iphone ? r.byDev.iphone / (S.p === 'day' ? 1 : r.devDays.iphone) : 0;
    parts.push(`Mac ${dur(m)}, iPhone ${dur(p)}`);
  }
  let cmp = '';
  if (pr.days >= (S.p === 'day' ? 3 : 2) && r.perDay) {
    const diff = r.perDay - pr.perDay;
    const P = { day: 'ніж у середньому за тиждень до того', week: 'ніж минулого тижня', month: 'ніж минулого місяця' }[S.p];
    const now = S.p !== 'month' && r.list.includes(D.today) ? 'Поки що н' : 'Н';
    cmp = Math.abs(diff) < 15 * 60 ? `Стільки ж, скільки ${P.replace('ніж ', '')}.` : `${now}а ${dur(Math.abs(diff))} ${diff > 0 ? 'більше' : 'менше'}, ${P}.`;
  }
  const top = r.items[0];
  const topTxt = top ? `Найбільше часу забирає ${esc(top.name)}: ${pct(top.sec, r.gTotal)}.` : '';
  return `<p class="scn-lead scn-full"><b>${lead}</b>${parts.length ? ` (${parts.join(', ')})` : ''}. ${cmp} ${topTxt}</p>`;
}

function kpis(r, pr) {
  const per = S.p === 'day' ? '' : ' на добу';
  const tile = (cls, k, v, sub) => `<div class="scn-kpi ${cls}"><span class="scn-k">${k}</span><b>${v}</b>${sub}</div>`;
  let delta = '';
  if (pr.days && r.days) {
    const diff = r.perDay - pr.perDay;
    const P = { day: 'до середнього за 7 днів', week: 'до минулого тижня', month: 'до минулого місяця' }[S.p];
    delta = Math.abs(diff) >= 15 * 60 ? `<span class="scn-delta ${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '↑' : '↓'} ${hh(Math.abs(diff))}</span><span class="scn-sub">${P}</span>` : `<span class="scn-sub">як ${P.replace('до ', '')}</span>`;
  }
  // коли закрив ноутбук / відклав телефон
  const goal = goalMin();
  const lastArr = S.dev === 'iphone' ? r.lastPh : r.lastMac;
  const lm = avgMin(lastArr);
  const ok = lastArr.filter((x) => x.m <= goal).length;
  const what = S.dev === 'iphone' ? 'Телефон до' : 'Ноутбук до';
  const lastTile = lm == null
    ? tile('', what, '·', `<span class="scn-sub">${S.p === 'day' && r.list[0] === D.today ? 'день ще триває' : 'немає даних'}</span>`)
    : tile(lm <= goal ? 'good' : lm <= goal + 30 ? 'warn' : 'bad', what, clock(lm), `<span class="scn-sub">${S.p === 'day' ? (lm <= goal ? `вчасно, мета ${LIB.SCREEN_GOAL}` : `на ${dur((lm - goal) * 60)} пізніше ${LIB.SCREEN_GOAL}`) : `у середньому · вчасно ${ok} з ${lastArr.length} ${plural(lastArr.length, 'дня', 'днів', 'днів')}`}${S.dev === 'all' && r.lastPh.length ? ` · телефон до ${clock(avgMin(r.lastPh))}` : ''}</span>`);
  const fun = r.groups.find((g) => g.k === 'fun');
  const funSec = fun ? fun.sec / Math.max(1, S.p === 'day' ? 1 : r.days) : 0;
  const funTop = fun?.items[0];
  const funTile = tile('', 'Відео й соцмережі', funSec ? hh(funSec) : '0', `<span class="scn-sub">${funSec ? `${per ? 'на добу · ' : ''}${pct(fun.sec, r.gTotal)} часу${funTop ? ` · найбільше ${esc(funTop.name)}` : ''}` : 'нічого'}</span>`);
  const ongoing = S.p === 'day' && r.list[0] === D.today;
  const lateTile = ongoing && !r.late ? tile('', `Після ${LIB.SCREEN_GOAL}`, '·', '<span class="scn-sub">вечір ще попереду</span>') : tile(r.latePer > 1800 ? 'bad' : '', `Після ${LIB.SCREEN_GOAL}`, r.latePer ? hh(r.latePer) : '0', `<span class="scn-sub">${r.latePer ? `${per ? 'на добу · ' : ''}${S.p === 'day' ? 'активно після мети' : `${r.list.filter((d) => devList(S.dev).some((k) => (D.days.get(d)?.[k]?.late || 0) > 600)).length} ${plural(r.days, 'вечір', 'вечори', 'вечорів')} з ${r.days} понад 10 хв`}` : 'вечори без екрана'}</span>`);
  return `<div class="scn-kpis scn-full">
    ${tile('main', 'На екрані', hh(S.p === 'day' ? r.total : r.perDay), `<span class="scn-sub">${per ? `на добу · за ${r.days} ${plural(r.days, 'день', 'дні', 'днів')} ${dur(r.total)}` : ongoing ? 'за день, поки що' : 'за день'}</span>${delta}`)}
    ${lastTile}
    ${funTile}
    ${lateTile}
  </div>`;
}

// ---------- графіки ----------
const DEV_CLR = { mac: 'var(--scn-mac)', iphone: 'var(--scn-ph)' };
function legend() {
  if (S.dev !== 'all') return '';
  return `<div class="scn-legend"><span><i class="scn-sw mac"></i>Mac</span><span><i class="scn-sw iphone"></i>iPhone</span></div>`;
}
// стовпчики: [{label, sub, parts:{mac,iphone}, key, late}]
function bars(cols, { tap, avg, unitSec, cls = '' }) {
  const max = Math.max(...cols.map((c) => devList(S.dev).reduce((s, k) => s + (c.parts[k] || 0), 0)), avg || 0, 1);
  const body = cols.map((c) => {
    const tot = devList(S.dev).reduce((s, k) => s + (c.parts[k] || 0), 0);
    const segs = devList(S.dev).map((k) => (c.parts[k] ? `<i style="height:${((c.parts[k] / max) * 100).toFixed(2)}%;background:${DEV_CLR[k]}"></i>` : '')).join('');
    const t = `${c.title || c.label} · ${tot ? dur(tot) : 'немає даних'}${S.dev === 'all' && tot ? ` (Mac ${dur(c.parts.mac || 0)}, iPhone ${dur(c.parts.iphone || 0)})` : ''}`;
    const attr = tap && c.key != null && tot ? `data-day="${c.key}"` : '';
    return `<button type="button" class="scn-col${c.cur ? ' cur' : ''}${c.late && tot ? ' late' : ''}${!tot && c.key != null && c.key <= D.today && c.key >= D.first ? ' none' : ''}" ${attr} ${attr ? '' : 'tabindex="-1"'} title="${esc(t)}" aria-label="${esc(t)}">
      <span class="scn-stack">${segs}</span><em>${esc(c.label)}</em>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</button>`;
  }).join('');
  const line = avg ? `<span class="scn-ov"><span class="scn-avg" style="bottom:${((avg / max) * 100).toFixed(2)}%"><em>${unitSec ? hh(avg) : ''}</em></span></span>` : '';
  return `<div class="scn-chart" style="--n:${cols.length}"><div class="scn-plot ${cls}">${line}${body}</div></div>`;
}

function hoursOf(d) {
  const out = { mac: new Array(24).fill(0), iphone: new Array(24).fill(0) };
  for (const k of ['mac', 'iphone']) (D.hours.get(d)?.[k] || []).forEach((v, i) => { out[k][i] += v; });
  return out;
}
function hourCols(h, n) {
  return h.mac.map((_, i) => {
    const hr = (i + 5) % 24;
    return { label: i % 3 === 0 ? String(hr).padStart(2, '0') : '', title: `${String(hr).padStart(2, '0')}:00`, parts: { mac: h.mac[i] / n, iphone: h.iphone[i] / n }, late: i >= 18 };
  });
}

function mainChart(from, to, r) {
  if (S.p === 'day') {
    const h = hoursOf(from);
    const has = devList(S.dev).some((k) => h[k].some(Boolean));
    return `<section class="card scn-full scn-main"><h2>По годинах</h2>${legend()}
      ${has ? bars(hourCols(h, 1), { cls: 'h' }) : '<p class="empty">Погодинних даних за цей день немає.</p>'}
      <p class="scn-note">Червоним година після ${LIB.SCREEN_GOAL}. День іде з 05:00 до 05:00.</p></section>`;
  }
  const cols = [];
  for (let d = from; d <= to; d++) {
    const x = dt(d);
    const parts = {};
    for (const k of ['mac', 'iphone']) parts[k] = D.days.get(d)?.[k]?.active || 0;
    cols.push({ key: d, label: S.p === 'week' ? WD[x.getUTCDay()] : x.getUTCDate() === 1 || x.getUTCDate() % 5 === 0 ? String(x.getUTCDate()) : '', sub: S.p === 'week' ? String(x.getUTCDate()) : '', title: `${WD[x.getUTCDay()]} ${dm(d)}`, parts, cur: d === D.today });
  }
  return `<section class="card scn-full scn-main"><h2>${S.p === 'week' ? 'По днях тижня' : 'По днях місяця'}</h2>${legend()}
    ${bars(cols, { tap: true, avg: r.perDay, unitSec: true })}
    <p class="scn-note">Лінія: середнє за період. Тап по дню відкриває його.</p></section>`;
}

// типовий день: середнє по годинах за період
function rhythm(from, to, r) {
  if (S.p === 'day' || r.days < 2) return '';
  const sum = { mac: new Array(24).fill(0), iphone: new Array(24).fill(0) };
  for (const d of r.list) { const h = hoursOf(d); for (const k of ['mac', 'iphone']) h[k].forEach((v, i) => { sum[k][i] += v; }); }
  const tot = sum.mac.map((v, i) => devList(S.dev).reduce((s, k) => s + sum[k][i], 0));
  const peak = tot.indexOf(Math.max(...tot));
  return `<section class="card scn-rhythm"><h2>Типовий день</h2>${legend()}
    ${bars(hourCols(sum, r.days), { cls: 'h' })}
    <p class="scn-note">Середнє по годинах за ${r.days} ${plural(r.days, 'день', 'дні', 'днів')}. Найщільніша година ${String((peak + 5) % 24).padStart(2, '0')}:00.</p></section>`;
}

// коли закрив ноутбук і відклав телефон, кожен день відносно мети
function evenings(from, to, r) {
  if (S.p === 'day') return '';
  const goal = goalMin();
  const lo = 19 * 60, hi = 27 * 60; // 19:00 .. 03:00
  const y = (m) => (100 - ((Math.min(hi, Math.max(lo, m)) - lo) / (hi - lo)) * 100).toFixed(2);
  const cols = [];
  for (let d = from; d <= to; d++) {
    const x = dt(d);
    const dots = devList(S.dev).map((k) => {
      const v = D.days.get(d)?.[k];
      if (!v?.last || d >= D.today) return '';
      const m = clockMin(v.last);
      return `<i class="${k}${m > goal ? ' over' : ''}" style="top:${y(m)}%" title="${esc(`${WD[x.getUTCDay()]} ${dm(d)} · ${k === 'mac' ? 'ноутбук' : 'телефон'} до ${clock(m)}`)}"></i>`;
    }).join('');
    cols.push(`<span class="scn-ev-col${d === D.today ? ' cur' : ''}">${dots}<em>${S.p === 'week' ? WD[x.getUTCDay()] : (x.getUTCDate() % 5 === 1 ? x.getUTCDate() : '')}</em></span>`);
  }
  const ticks = [20, 22, 24, 26].map((h) => `<em style="top:${y(h * 60)}%">${String(h % 24).padStart(2, '0')}:00</em>`).join('');
  const mac = r.lastMac, ok = mac.filter((x) => x.m <= goal).length;
  return `<section class="card scn-ev"><h2>Коли закривав екран</h2>${legend()}
    <div class="scn-ev-wrap"><div class="scn-ev-ax">${ticks}</div><div class="scn-ev-plot" style="--n:${to - from + 1}"><span class="scn-goal" style="top:${y(goal)}%"><em>${LIB.SCREEN_GOAL}</em></span>${cols.join('')}</div></div>
    <p class="scn-note">${mac.length ? `Ноутбук закрито до ${LIB.SCREEN_GOAL} ${ok} з ${mac.length} ${plural(mac.length, 'вечора', 'вечорів', 'вечорів')}. ` : ''}Точка: остання активність дня, обведена = пізніше мети.</p></section>`;
}

const KIND_T = { site: 'сайт', call: 'дзвінок' };
function groups(r) {
  if (!r.items.length) return `<section class="card scn-full"><h2>На що пішов час</h2><p class="empty">Немає даних про застосунки.</p></section>`;
  const per = S.p === 'day' ? 1 : r.days;
  const items = r.items.map((it) => ({
    id: it.id, name: it.name, sec: it.sec / per, dev: S.dev === 'all' ? it.dev : null,
    tag: [KIND_T[it.kind] || '', S.p !== 'day' ? `${it.days.size} ${plural(it.days.size, 'день', 'дні', 'днів')}` : ''].filter(Boolean).join(' · '),
    subs: it.subs.map((x) => ({ name: x.name, sec: x.sec / per })),
  }));
  const devDot = (k) => `<i class="scn-dot ${k}"></i>${DEVS[k]}`;
  return `<section class="card scn-full scn-groups"><h2>На що пішов час${S.p === 'day' ? '' : ' <small class="scn-h2s">у середньому на добу</small>'}</h2>
    <div class="scn-apps">${LIB.scrAppsHtml(items, { total: r.gTotal / per, cap: 15, fmt: hh, devDot, open: S.open.has('more') })}</div>
    <p class="scn-note">${S.p === 'day' ? 'Час за день' : 'Час у середньому на добу'}. Браузер розкладено на сайти, у Claude підрядками проєкти. Mac рахується без часу, коли ти не за компом.</p></section>`;
}

function syncNote() {
  const f = (iso) => { if (!iso) return '·'; const l = L(Date.parse(iso)); const d = Math.floor((l - 5 * 3600e3) / DAY); return `${dm(d)} ${new Date(l).toISOString().slice(11, 16)}`; };
  return `<p class="scn-foot">Дані з Mac щогодини (Екранний час macOS і ActivityWatch), з iPhone через iCloud із запізненням до доби. Останні дані: Mac ${f(D.sync.mac)}, iPhone ${f(D.sync.iphone)}. Історія з ${dm(D.first)} ${dt(D.first).getUTCFullYear()}.</p>`;
}

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const a = anchor();
  const { from, to } = period(S.p, a);
  const r = stat(from, to, S.dev), pr = prevStat(from, S.dev);
  const rm = stat(from, to, 'mac'), ri = stat(from, to, 'iphone'), ra = stat(from, to, 'all');
  const pv = (x) => (S.p === 'day' ? x.total : x.perDay);
  const head = bar(from, to, { all: pv(ra), dev: { mac: pv(rm), iphone: pv(ri) } });
  const partial = (S.dev !== 'mac' && to >= D.today - 1 && !D.days.get(D.today)?.iphone)
    ? '<p class="scn-warn scn-full">iPhone за сьогодні ще не доїхав: телефон передає Екранний час на Mac через iCloud із запізненням до доби.</p>' : '';
  root.innerHTML = `<div class="sc">
    ${err ? `<p class="scn-warn">Показую збережене: ${esc(err)}</p>` : ''}
    <div class="scn-layout">
      ${head}
      ${r.days ? `${summary(r, pr)}${kpis(r, pr)}${partial}${mainChart(from, to, r)}${groups(r)}${evenings(from, to, r)}${rhythm(from, to, r)}`
        : `<section class="card scn-full"><p class="empty">За цей час даних ${S.dev === 'all' ? '' : `з ${DEVS[S.dev]} `}немає.</p></section>`}
    </div>
    ${syncNote()}
  </div>`;
}

function go(dir) {
  const { from, to } = period(S.p, anchor());
  if (dir === 0) S.a = null;
  else if (dir < 0 && from > D.first) S.a = from - 1;
  else if (dir > 0 && to < D.today) S.a = Math.min(D.today, to + 1);
  else return;
  render();
}

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-p], [data-nav], [data-day], [data-dev]');
    if (!t || !D || t.disabled) return;
    if (t.dataset.p) { S.p = t.dataset.p; savePrefs(); render(); }
    else if (t.dataset.dev) { S.dev = t.dataset.dev; savePrefs(); render(); }
    else if (t.dataset.nav) go(+t.dataset.nav);
    else if (t.dataset.day) { S.p = 'day'; S.a = +t.dataset.day; savePrefs(); render(); }
  });
  root.addEventListener('toggle', (e) => {
    const g = e.target.closest?.('.sap-more');
    if (!g) return;
    if (g.open) S.open.add('more'); else S.open.delete('more');
  }, true);
  let sx = 0, sy = 0;
  root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (!D || !e.target.closest('.scn-main, .scn-kpis, .scn-lead')) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) go(dx < 0 ? 1 : -1);
  }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (!D || !root.offsetParent || e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  });
}

export async function show(opts) {
  LIB = opts.lib;
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    bind();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.data) D = prep(c.data); } catch { /* */ }
    }
    render();
    await load();
    return;
  }
  render();
  if (!MOCK) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); } catch { /* */ }
  D = null;
}
