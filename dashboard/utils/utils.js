// LIFE «Комуналка»: період (місяць / рік) стрілками,
// скільки нараховано за період і на що: світло, опалення, вода, вивіз сміття, утримання будинку, інше.
// Рахуємо за НАРАХОВАНИМ за місяць послуги , а не за оплатами.
// Дані: RPC utilities_overview(): months (power = книжка YASNO, house = будинок,
// heat = окремий теплопостачальник), charges (статті квитанцій і актів), tariffs. Перерахунки (recalc) у суму не йдуть, лише приміткою.
// Місяці без квитанції не вигадуємо: позначаємо. Запис місяця світла: utility_month_set(p).
// Демо: /demo/utils.json (tools/demo_utils.py).

const CACHE = 'life.utils.v1';
const PREFS = 'life.utils.prefs';

let root, sb, MOCK, fake;
let D = null;
let err = null;
const S = { unit: 'month', ym: null, y: null, add: false, saving: false, msg: '' };
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if (p.unit === 'year' || p.unit === 'month') S.unit = p.unit; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ unit: S.unit })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 0) => (n == null || Number.isNaN(n) ? '–' : Number(n).toLocaleString('uk-UA', { minimumFractionDigits: d, maximumFractionDigits: d }));
const uah = (n) => `${fmt(n)} ₴`;
const pr = (n) => fmt(n, 2);
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MONN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MONG = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const ymY = (ym) => +ym.slice(0, 4);
const ymM = (ym) => +ym.slice(5, 7) - 1;
const ymName = (ym) => `${MONN[ymM(ym)]} ${ymY(ym)}`;
const ymShort = (ym) => `${MON[ymM(ym)]} ${String(ymY(ym)).slice(2)}`;
const ymAdd = (ym, k) => { const t = ymY(ym) * 12 + ymM(ym) + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
const ymList = (a, b) => { const r = []; for (let x = a; x <= b; x = ymAdd(x, 1)) r.push(x); return r; };
const SEASON = new Set([0, 1, 2, 3, 10, 11]); // опалювальні місяці: листопад-квітень

// категорії: ключ, назва, іконка (лінійна, 24×24, як ICONS у app.js)
const CATS = [
  ['power', 'Світло', '<path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2v1h5v-1c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z"/><path d="M9.8 19.3h4.4M10.8 21.6h2.4"/>'],
  ['heat', 'Опалення', '<rect x="3.5" y="6.5" width="17" height="11" rx="2"/><path d="M8 6.5v11M12 6.5v11M16 6.5v11M6.5 17.5v2.5M17.5 17.5v2.5"/>'],
  ['water', 'Вода', '<path d="M12 3.5c3.3 4.1 5.7 7.3 5.7 10.3a5.7 5.7 0 0 1-11.4 0c0-3 2.4-6.2 5.7-10.3Z"/><path d="M9.3 14.2a2.8 2.8 0 0 0 2.4 2.7"/>'],
  ['tpv', 'Вивіз сміття', '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10.2 11v5.5M13.8 11v5.5"/>'],
  ['upkeep', 'Утримання будинку', '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M8.8 7.5h1.7M13.5 7.5h1.7M8.8 11h1.7M13.5 11h1.7M8.8 14.5h1.7M13.5 14.5h1.7M10.5 20.5v-3h3v3"/>'],
  ['other', 'Інше', '<circle cx="6.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="17.5" cy="12" r="1.4"/>'],
  ['nosplit', 'Будинок без розбивки', '<path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3Z"/><path d="M9 8.5h6M9 12h6"/>'],
];
const CAT_NAME = Object.fromEntries(CATS.map(([k, n]) => [k, n]));
const ITEM = { heat: 'heat', heat_mzk: 'heat', hot_water: 'heat', subscr: 'heat', water: 'water', water_fix: 'water', tpv: 'tpv', upkeep: 'upkeep', recalc: 'recalc' };
const ico = (k) => `<span class="ut-ic ut-c-${k}" aria-hidden="true"><svg viewBox="0 0 24 24">${CATS.find((c) => c[0] === k)[2]}</svg></span>`;

// ---------- дані ----------
function prep(raw) {
  const rows = (raw.months || []).map((m) => ({ ...m, ym: String(m.ym).slice(0, 7) }));
  const months = rows.filter((m) => m.service === 'power').sort((a, b) => a.ym.localeCompare(b.ym));
  const tariffs = (raw.tariffs || []).filter((t) => t.service === 'power').map((t) => ({ ...t, from: String(t.from).slice(0, 7) }))
    .sort((a, b) => a.from.localeCompare(b.from));
  const charges = (raw.charges || []).map((c) => ({ ...c, ym: String(c.ym).slice(0, 7), uah: +c.uah, qty: c.qty == null ? null : +c.qty }));
  // місяць → суми за категоріями; статті теплопостачальника (kte) належать послузі heat, решта будинку
  const M = {};
  const get = (ym) => (M[ym] ||= { ym, cat: {}, kwh: null, gcal: 0, m3: 0, recalc: 0, house: false, heat: false, est: false });
  const svcOf = (c) => (c.p === 'kte' ? 'heat' : 'house');
  const has = new Set(charges.map((c) => `${svcOf(c)}|${c.ym}`));
  for (const c of charges) {
    const m = get(c.ym);
    const k = ITEM[c.item] || 'other';
    if (svcOf(c) === 'heat') m.heat = true; else m.house = true;
    if (k === 'heat' && svcOf(c) === 'house') m.houseHeat = true;
    if (k === 'recalc') { m.recalc += c.uah; continue; }
    m.cat[k] = (m.cat[k] || 0) + c.uah;
    if (c.item === 'heat' && c.qty) m.gcal += c.qty;
    if (c.item === 'water') {
      if (c.qty) m.m3 += c.qty; else m.m3miss = true;
      if (c.p === 'promin') m.m3norm = true; // Промінь-С рахувала воду за нормою, не за лічильником
    }
  }
  for (const r of rows) {
    if (r.charged == null) continue;
    const m = get(r.ym);
    if (r.service === 'power') { m.cat.power = (m.cat.power || 0) + +r.charged; m.kwh = r.kwh; m.est = !!r.est; continue; }
    const svc = r.service === 'heat' ? 'heat' : 'house';
    if (svc === 'heat') m.heat = true; else m.house = true;
    // сума є, а статей немає (рахунок відновлено з вимоги чи оплати): чесно «без розбивки»
    if (!has.has(`${svc}|${r.ym}`)) { m.cat.nosplit = (m.cat.nosplit || 0) + +r.charged; }
  }
  const yms = Object.keys(M).filter((ym) => Object.keys(M[ym].cat).length).sort();
  const lo = yms[0] || null, hi = yms[yms.length - 1] || null;
  const list = lo ? ymList(lo, hi).map((ym) => M[ym] || { ym, cat: {}, kwh: null, gcal: 0, m3: 0, recalc: 0 }) : [];
  // квитанцій будинку немає: місяці між першою і останньою квитанцією будинку без жодних даних будинку
  const hs = list.filter((m) => m.house).map((m) => m.ym);
  if (hs.length) for (const m of list) if (m.ym > hs[0] && m.ym < hs[hs.length - 1] && !m.house) m.noHouse = true;
  // опалення окремим постачальником: з початку того опалювального сезону, коли прийшов його перший рахунок,
  // опалювальні місяці без рахунку позначаємо (оплати через ГЕРЦ є, квитанцій немає)
  const h0 = list.find((m) => m.heat)?.ym;
  if (h0) {
    const from = ymM(h0) >= 10 ? `${ymY(h0)}-11` : `${ymY(h0) - 1}-11`;
    for (const m of list) if (m.ym >= from && SEASON.has(ymM(m.ym)) && !m.heat && !m.houseHeat && !m.noHouse) m.noHeat = true;
  }
  for (const m of list) {
    m.total = sum(Object.values(m.cat), (v) => v);
    m.full = !m.noHouse && !m.noHeat && m.cat.power != null;
  }
  return { months, tariffs, list, by: Object.fromEntries(list.map((m) => [m.ym, m])), lo, hi };
}
const tariffAt = (ym) => [...D.tariffs].reverse().find((t) => t.from <= ym) || D.tariffs[0];

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('utilities_overview');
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
function clampPeriod() {
  if (!D.hi) return;
  if (!S.ym || S.ym > D.hi || S.ym < D.lo) S.ym = D.hi;
  const yl = ymY(D.lo), yh = ymY(D.hi);
  if (!S.y || S.y > yh || S.y < yl) S.y = ymY(S.ym);
}
// місяці періоду
const periodMonths = () => (S.unit === 'month' ? [D.by[S.ym]] : D.list.filter((m) => ymY(m.ym) === S.y));
const prevMonths = () => {
  if (S.unit === 'month') { const p = D.by[ymAdd(S.ym, -1)]; return p ? [p] : []; }
  return D.list.filter((m) => ymY(m.ym) === S.y - 1);
};
const agg = (ms) => {
  const cat = {};
  for (const m of ms) for (const [k, v] of Object.entries(m.cat)) cat[k] = (cat[k] || 0) + v;
  return { cat, total: sum(ms, (m) => m.total), kwh: sum(ms, (m) => m.kwh), gcal: sum(ms, (m) => m.gcal), m3: sum(ms, (m) => m.m3), recalc: sum(ms, (m) => m.recalc) };
};
const pctTxt = (a, b) => {
  if (!b) return '';
  const p = Math.round(((a - b) / b) * 100);
  return p === 0 ? 'стільки ж' : p > 200 ? `×${fmt(a / b, a / b < 10 ? 1 : 0)}` : p > 0 ? `+${p}%` : `−${Math.abs(p)}%`;
};
const diffCls = (a, b) => (!b ? '' : a > b * 1.02 ? ' up' : a < b * 0.98 ? ' down' : '');

function top() {
  const isM = S.unit === 'month';
  const lo = isM ? D.lo : String(ymY(D.lo)), hi = isM ? D.hi : String(ymY(D.hi));
  const cur = isM ? S.ym : String(S.y);
  const title = isM ? ymName(S.ym) : `${S.y} рік`;
  const latest = isM ? S.ym === D.hi : S.y === ymY(D.hi);
  const arrow = (d, l, dis) => `<button type="button" data-nav="${d}" aria-label="${l}"${dis ? ' disabled' : ''}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  return `<div class="ut-top">
    <div class="ut-pnav">
      <span class="navpair">${arrow(-1, isM ? 'Попередній місяць' : 'Попередній рік', cur <= lo)}${arrow(1, isM ? 'Наступний місяць' : 'Наступний рік', cur >= hi)}</span>
      <h2${latest ? '' : ' data-latest title="До останнього місяця"'}>${esc(title)}</h2>
    </div>
    <div class="seg" role="group" aria-label="Період"><button type="button" data-unit="month" class="${isM ? 'on' : ''}">Місяць</button><button type="button" data-unit="year" class="${isM ? '' : 'on'}">Рік</button></div>
  </div>`;
}

// ---------- сума і категорії ----------
function summary() {
  const isM = S.unit === 'month';
  const ms = periodMonths();
  const A = agg(ms);
  const pm = prevMonths();
  const full = ms.filter((m) => m.full);
  let cmp = [];
  let base = null; // з чим порівнюємо категорії
  if (isM) {
    const m = ms[0];
    const p = pm[0];
    if (m.full && p?.full) { cmp.push(`<span class="ut-pill${diffCls(m.total, p.total)}">${pctTxt(m.total, p.total)} до ${MONG[ymM(p.ym)]}</span>`); base = agg([p]); }
    const prev12 = D.list.filter((x) => x.ym < m.ym && x.ym >= ymAdd(m.ym, -12) && x.full);
    if (prev12.length >= 3) cmp.push(`<span class="ut-pill">у середньому ${uah(sum(prev12, (x) => x.total) / prev12.length)} на місяць${prev12.length < 12 ? ` за ${prev12.length} міс` : ''}</span>`);
    const ly = D.by[ymAdd(m.ym, -12)];
    if (m.full && ly?.full) cmp.push(`<span class="ut-pill${diffCls(m.total, ly.total)}">торік ${uah(ly.total)}</span>`);
  } else {
    // рік порівнюємо з тими самими місяцями торік, де обидва роки повні
    const pair = full.map((m) => [m, D.by[ymAdd(m.ym, -12)]]).filter(([, p]) => p?.full);
    if (pair.length) {
      const a = sum(pair, ([m]) => m.total), b = sum(pair, ([, p]) => p.total);
      cmp.push(`<span class="ut-pill${diffCls(a, b)}">${pctTxt(a, b)} до ${S.y - 1}${pair.length < 12 ? ' за ті самі місяці' : ''}</span>`);
      base = { cat: agg(pair.map(([, p]) => p)).cat, onlyCat: agg(pair.map(([m]) => m)).cat };
    }
    if (full.length) cmp.push(`<span class="ut-pill">у середньому ${uah(sum(full, (m) => m.total) / full.length)} на місяць</span>`);
  }
  const shown = CATS.map(([k]) => k).filter((k) => (A.cat[k] || 0) > 0.004);
  const tot = A.total || 1;
  const bar = shown.length ? `<div class="ut-stack" role="img" aria-label="Частки категорій">${shown.map((k) => `<i class="ut-c-${k}" style="width:${((A.cat[k] / tot) * 100).toFixed(2)}%" title="${esc(CAT_NAME[k])}: ${uah(A.cat[k])}"></i>`).join('')}</div>` : '';
  const qty = { power: A.kwh ? `${fmt(A.kwh)} кВт·год` : '', heat: A.gcal ? `${fmt(A.gcal, A.gcal < 10 ? 2 : 1)} Гкал` : '', water: A.m3 ? `${fmt(A.m3, A.m3 < 100 ? 1 : 0)} м³` : '' };
  const rows = shown.map((k) => {
    const v = A.cat[k];
    const cmpV = base ? (base.onlyCat ? base.onlyCat[k] || 0 : v) : null;
    const b = base ? base.cat[k] || 0 : null;
    const d = base && b > 0 ? pctTxt(cmpV, b) : '';
    const sub = [qty[k], d ? `<span class="ut-d${diffCls(cmpV, b)}">${d}</span>` : ''].filter(Boolean).join(' · ');
    return `<div class="ut-row">${ico(k)}<div class="ut-rn"><b>${esc(CAT_NAME[k])}</b>${sub ? `<small>${sub}</small>` : ''}</div>
      <div class="ut-ra"><b>${uah(v)}</b><small>${Math.round((v / tot) * 100)}%</small></div>
      <div class="ut-rbar"><i class="ut-c-${k}" style="width:${((v / tot) * 100).toFixed(2)}%"></i></div></div>`;
  }).join('');
  // чесні примітки: чого немає в сумі
  const notes = [];
  const noH = ms.filter((m) => m.noHouse).map((m) => m.ym), noT = ms.filter((m) => m.noHeat).map((m) => m.ym);
  if (noH.length) notes.push(isM ? 'Квитанції будинку за цей місяць немає: утримання, вода, вивіз і опалення не пораховані.' : `Квитанції будинку немає за ${noH.map((x) => MON[ymM(x)]).join(', ')}: ${noH.length > 1 ? 'ці місяці' : 'цей місяць'} лише зі світлом.`);
  if (noT.length) notes.push(isM ? 'Рахунку за опалення за цей місяць немає (оплати через ГЕРЦ є, квитанції ні).' : `Рахунків за опалення немає за ${noT.map((x) => MON[ymM(x)]).join(', ')}.`);
  if (A.cat.nosplit) notes.push('«Без розбивки»: рахунку немає, сума відновлена з вимоги про борг чи з оплати.');
  if (Math.abs(A.recalc) >= 1) notes.push(`Перерахунок у квитанції ${A.recalc < 0 ? '−' : '+'}${uah(Math.abs(A.recalc))} у суму не входить.`);
  if (isM && ms[0].est) notes.push('Світло цього місяця без показань: YASNO нарахував сам.');
  const label = isM ? `Нараховано за ${MONN[ymM(S.ym)].toLowerCase()}` : ms.length < 12 ?`Нараховано за ${ms.length} міс ${S.y}` : `Нараховано за ${S.y}`;
  return `<section class="card ut-sum">
    <p class="ut-lbl">${esc(label)}</p>
    <p class="hero">${fmt(A.total)}<small> ₴</small></p>
    ${cmp.length ? `<div class="ut-cmp">${cmp.join('')}</div>` : ''}
    ${bar}
    <div class="ut-rows">${rows || '<p class="empty">За цей період нарахувань немає.</p>'}</div>
    ${notes.length ? `<ul class="ut-notes">${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
  </section>`;
}

// ---------- по місяцях року ----------
function months() {
  const y = S.unit === 'month' ? ymY(S.ym) : S.y;
  const ms = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const max = Math.max(1, ...D.list.filter((m) => ymY(m.ym) >= y - 1 && ymY(m.ym) <= y).map((m) => m.total));
  const cols = ms.map((ym) => {
    const m = D.by[ym];
    const sel = S.unit === 'month' && ym === S.ym;
    if (!m || !m.total) return `<div class="ut-col is-none"><div class="ut-cb"></div><span>${MON[ymM(ym)]}</span></div>`;
    const segs = CATS.map(([k]) => k).filter((k) => m.cat[k] > 0).reverse()
      .map((k) => `<i class="ut-c-${k}" style="height:${((m.cat[k] / max) * 100).toFixed(2)}%"></i>`).join('');
    const gap = m.noHouse || m.noHeat;
    return `<button type="button" class="ut-col${sel ? ' on' : ''}${gap ? ' is-gap' : ''}" data-ym="${esc(ym)}" aria-label="${esc(ymName(ym))}: ${uah(m.total)}${gap ? ', без частини квитанцій' : ''}" title="${esc(ymName(ym))}: ${uah(m.total)}${gap ? ' (без частини квитанцій)' : ''}">
      <div class="ut-cb">${segs}</div><span>${MON[ymM(ym)]}</span></button>`;
  }).join('');
  const legend = CATS.map(([k]) => k).filter((k) => D.list.some((m) => ymY(m.ym) === y && m.cat[k] > 0))
    .map((k) => `<span><i class="ut-c-${k}"></i>${esc(CAT_NAME[k])}</span>`).join('');
  return `<section class="card ut-mon">
    <div class="ut-h"><h2>По місяцях ${y}</h2><span class="ut-meta">тап відкриває місяць${ms.some((ym) => D.by[ym]?.noHouse || D.by[ym]?.noHeat) ? ' · * без частини квитанцій' : ''}</span></div>
    <div class="ut-cols">${cols}</div>
    <div class="ut-legend">${legend}</div>
  </section>`;
}

// ---------- споживання: світло кВт·год (день / ніч) і вода м³ по місяцях року ----------
// Порівнюємо лише справжні обсяги: світло без розрахункових місяців YASNO, вода лише за лічильником (не за нормою).
function usage() {
  const nf = (n, d) => Number(n).toLocaleString('uk-UA', { maximumFractionDigits: d });
  const y = S.unit === 'month' ? ymY(S.ym) : S.y;
  const ms = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const pw = Object.fromEntries(D.months.map((r) => [r.ym, r]));
  const POWER = {
    key: 'power', name: 'Світло', unit: 'кВт·год', d: 0,
    at: (ym) => {
      const r = pw[ym];
      if (!r || r.kwh == null) return null;
      const segs = r.day != null && r.night != null ? [['ut-u-night', +r.night], ['ut-u-day', +r.day]] : [['ut-u-day', +r.kwh]];
      return { v: +r.kwh, segs, soft: !!r.est, sub: r.day != null && r.night != null ? `день ${fmt(r.day)} · ніч ${fmt(r.night)}` : '' };
    },
  };
  const WATER = {
    key: 'water', name: 'Вода', unit: 'м³', d: 1,
    at: (ym) => {
      const m = D.by[ym];
      if (!m || (!m.m3 && !m.m3miss)) return null;
      if (!m.m3) return { v: null, miss: true };
      return { v: m.m3, segs: [['ut-u-water', m.m3]], soft: !!m.m3norm };
    },
  };
  const chart = (C) => {
    const cur = ms.map((ym) => [ym, C.at(ym)]);
    const prevY = ms.map((ym) => C.at(ymAdd(ym, -12)));
    const max = Math.max(1, ...cur.map(([, x]) => x?.v || 0), ...prevY.map((x) => x?.v || 0));
    const real = (x) => x && x.v != null && !x.soft;
    // підсумок у шапці: місяць або рік
    let val = '', sub = '', pills = [];
    if (S.unit === 'month') {
      const x = C.at(S.ym);
      const p = C.at(ymAdd(S.ym, -1)), ly = C.at(ymAdd(S.ym, -12));
      if (x?.v != null) {
        val = `${nf(x.v, x.v < 20 ? C.d : 0)} ${C.unit}`;
        sub = x.sub || (x.soft ? (C.key === 'water' ? 'за нормою, не лічильник' : 'розрахунок YASNO') : '');
        if (real(x) && real(p)) pills.push(`<span class="ut-pill${diffCls(x.v, p.v)}">${pctTxt(x.v, p.v)} до ${MONG[ymM(ymAdd(S.ym, -1))]}</span>`);
        if (real(x) && real(ly)) pills.push(`<span class="ut-pill${diffCls(x.v, ly.v)}">торік ${nf(ly.v, ly.v < 20 ? C.d : 0)}</span>`);
      } else val = x?.miss ? 'обсягу в акті немає' : 'немає даних';
    } else {
      const have = cur.filter(([, x]) => x?.v != null);
      if (have.length) {
        const t = sum(have, ([, x]) => x.v);
        val = `${nf(t, t < 100 ? C.d : 0)} ${C.unit}${have.length < 12 ? ` за ${have.length} міс` : ''}`;
        const rl = have.filter(([, x]) => !x.soft);
        if (rl.length) sub = `~${fmt(sum(rl, ([, x]) => x.v) / rl.length, C.d)} на місяць`;
        const pair = cur.map(([, x], i) => [x, prevY[i]]).filter(([a, b]) => real(a) && real(b));
        if (pair.length) {
          const a = sum(pair, ([x]) => x.v), b = sum(pair, ([, x]) => x.v);
          pills.push(`<span class="ut-pill${diffCls(a, b)}">${pctTxt(a, b)} до ${y - 1}${pair.length < have.length ? ' за ті самі місяці' : ''}</span>`);
        }
      } else val = 'немає даних';
    }
    const cols = cur.map(([ym, x]) => {
      const sel = S.unit === 'month' && ym === S.ym;
      const lbl = x?.v != null ? nf(x.v, x.v < 10 ? C.d : 0) : x?.miss ? '–' : '';
      if (!x) return `<div class="ut-ucol is-none"><em></em><div class="ut-ub"></div><span>${MON[ymM(ym)]}</span></div>`;
      const segs = x.v != null ? x.segs.map(([cls, v]) => `<i class="${cls}" style="height:${((v / max) * 100).toFixed(2)}%"></i>`).join('') : '';
      const t = `${ymName(ym)}: ${x.v != null ? `${nf(x.v, C.d)} ${C.unit}` : 'обсягу немає'}${x.sub ? ` (${x.sub})` : ''}${x.soft ? (C.key === 'water' ? ', за нормою' : ', розрахунок YASNO') : ''}`;
      return `<button type="button" class="ut-ucol${sel ? ' on' : ''}${x.soft ? ' is-soft' : ''}${x.v == null ? ' is-miss' : ''}" data-ym="${esc(ym)}" title="${esc(t)}" aria-label="${esc(t)}">
        <em>${lbl}</em><div class="ut-ub">${segs}</div><span>${MON[ymM(ym)]}</span></button>`;
    }).join('');
    return `<div class="ut-uch ut-c-${C.key}">
      <div class="ut-uhd">${ico(C.key)}<div class="ut-rn"><b>${esc(C.name)}, ${C.unit}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>
        <div class="ut-uval"><b>${esc(val)}</b>${pills.length ? `<div class="ut-cmp">${pills.join('')}</div>` : ''}</div></div>
      <div class="ut-ucols">${cols}</div>
    </div>`;
  };
  const hasPw = ms.some((ym) => POWER.at(ym)), hasW = ms.some((ym) => WATER.at(ym));
  const legend = [];
  if (ms.some((ym) => pw[ym]?.night != null)) legend.push('<span><i class="ut-u-day"></i>День</span><span><i class="ut-u-night"></i>Ніч</span>');
  if (ms.some((ym) => POWER.at(ym)?.soft)) legend.push('<span><i class="ut-u-day ut-soft"></i>Світло без показань: розрахунок YASNO</span>');
  if (ms.some((ym) => WATER.at(ym)?.soft)) legend.push('<span><i class="ut-u-water ut-soft"></i>Вода за нормою, не лічильник</span>');
  if (ms.some((ym) => WATER.at(ym)?.miss)) legend.push('<span class="ut-lmiss">– обсягу води в акті немає</span>');
  return `<section class="card ut-use">
    <div class="ut-h"><h2>Споживання ${y}</h2><span class="ut-meta">тап відкриває місяць</span></div>
    ${hasPw ? chart(POWER) : ''}
    ${hasW ? chart(WATER) : ''}
    ${!hasPw && !hasW ? '<p class="empty">За цей рік обсягів немає.</p>' : ''}
    ${legend.length ? `<div class="ut-legend">${legend.join('')}</div>` : ''}
  </section>`;
}

// ---------- додати місяць світла ----------
function form() {
  const last = D.months[D.months.length - 1];
  const ym = last?.kwh == null && last ? last.ym : ymAdd(last?.ym || '2026-11', 1);
  const prev = D.months.find((m) => m.ym === ymAdd(ym, -1));
  const t = D.tariffs.length ? tariffAt(ym) : { price: 0, night: null };
  return `<form class="ut-form" data-form>
    <label><span>Місяць</span><input type="month" name="ym" value="${ym}" required></label>
    <label><span>Показання день</span><input type="number" inputmode="numeric" name="red" min="0" step="1" placeholder="${prev?.red != null ? `було ${fmt(prev.red)}` : ''}"></label>
    <label><span>Показання ніч</span><input type="number" inputmode="numeric" name="ren" min="0" step="1" placeholder="${prev?.ren != null ? `було ${fmt(prev.ren)}` : ''}"></label>
    <label><span>Нараховано, ₴</span><input type="number" inputmode="decimal" name="charged" min="0" step="0.01" placeholder="сам за ${pr(t.price)} / ${pr(t.night ?? t.price)}"></label>
    <label><span>Сплачено, ₴</span><input type="number" inputmode="decimal" name="paid" min="0" step="0.01"></label>
    <div class="ut-fb"><button type="submit" class="btn-sm primary"${S.saving ? ' disabled' : ''}>${S.saving ? 'Зберігаю…' : 'Зберегти'}</button>
      <button type="button" class="btn-sm" data-add>Скасувати</button></div>
  </form>`;
}
async function save(fd) {
  const p = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v).trim()]));
  if (MOCK) { S.msg = 'У демо нічого не зберігається.'; S.add = false; render(); return; }
  S.saving = true; render();
  const { data, error } = await sb.rpc('utility_month_set', { p });
  S.saving = false;
  if (error || !data?.ok) {
    S.msg = data?.error === 'readings' ? 'Показання менші, ніж минулого місяця: перевір цифри.' : `Не зберіглось: ${error?.message || data?.error || 'помилка'}`;
    render();
    return;
  }
  S.add = false;
  S.msg = 'Місяць збережено.';
  await load();
}
function foot() {
  return `<div class="ut-foot">
    ${S.add ? form() : ''}
    ${S.msg ? `<p class="ut-msg">${esc(S.msg)}</p>` : ''}
    <p>${MOCK ? 'Вигадані дані. ' : ''}Нараховано за місяць послуги: світло з книжки YASNO, будинок і опалення з квитанцій та актів. Оплати й комісії не рахуються.
      ${S.add ? '' : '<button type="button" class="link-btn" data-add>Додати місяць світла</button>'}</p>
  </div>`;
}

function render() {
  if (!root) return;
  if (!D) { if (err) root.innerHTML = `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>`; return; }
  if (!D.hi) { root.innerHTML = '<div class="ut"><p class="empty">Нарахувань ще немає.</p></div>'; return; }
  clampPeriod();
  root.innerHTML = `<div class="ut">
    ${err ? `<p class="ut-warn">Показую збережене: ${esc(err)}</p>` : ''}
    ${top()}
    <div class="ut-grid">${summary()}<div class="ut-side">${months()}${usage()}</div></div>
    ${foot()}
  </div>`;
}

function nav(d) {
  if (S.unit === 'month') {
    const n = ymAdd(S.ym, d);
    if (n < D.lo || n > D.hi) return;
    S.ym = n; S.y = ymY(n);
  } else {
    const n = S.y + d;
    if (n < ymY(D.lo) || n > ymY(D.hi)) return;
    S.y = n;
    // місяць тримаємо в межах вибраного року, щоб «Місяць» відкривав той самий рік
    const m = ymM(S.ym);
    let ym = `${n}-${String(m + 1).padStart(2, '0')}`;
    if (ym > D.hi) ym = D.hi; if (ym < D.lo) ym = D.lo;
    S.ym = ym;
  }
  render();
}

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-latest]');
    if (!t || !D) return;
    // кнопка, по якій тапнули, після перемальовки лишається на тому самому місці екрана (на телефоні стрибало)
    // місяць є і в «По місяцях», і в «Споживанні»: шукаємо в тій самій картці
    const card = t.closest('.ut-mon, .ut-use')?.classList.contains('ut-use') ? '.ut-use ' : '.ut-mon ';
    const sel = t.dataset.ym ? `${card}[data-ym="${t.dataset.ym}"]` : t.dataset.nav ? `[data-nav="${t.dataset.nav}"]` : t.dataset.unit ? `[data-unit="${t.dataset.unit}"]` : 'latest' in t.dataset ? '[data-latest]' : 'add' in t.dataset ? '[data-add]' : null;
    const y0 = t.getBoundingClientRect().top;
    if (t.dataset.nav) nav(+t.dataset.nav);
    else if (t.dataset.unit) { S.unit = t.dataset.unit; if (S.unit === 'year') S.y = ymY(S.ym); savePrefs(); render(); }
    else if (t.dataset.ym) { S.unit = 'month'; S.ym = t.dataset.ym; S.y = ymY(S.ym); savePrefs(); render(); }
    else if ('latest' in t.dataset) { S.ym = D.hi; S.y = ymY(D.hi); render(); }
    else if ('add' in t.dataset) { S.add = !S.add; S.msg = ''; render(); }
    const n = sel && root.querySelector(sel), d = n ? n.getBoundingClientRect().top - y0 : 0;
    if (Math.abs(d) > 1) scrollBy(0, d);
  });
  root.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-form]');
    if (!f) return;
    e.preventDefault();
    save(new FormData(f));
  });
}

export async function show(opts) {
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
