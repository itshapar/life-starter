// LIFE «Світло»: один день на екрані, стрілками назад до першого дня з даними.
// За день три блоки: графік ДТЕК (для сьогодні ще й завтра), як було насправді за Світлоботом, домашня станція (хмара Bluetti).
// Перемикач День / Тиждень / Місяць / Рік:
// за період головне число, по днях (місяцях) і станція за період; клік по дню відкриває день.
// Дані: RPC power_overview() (з підсумками станції по днях).
// Події бере edge function power з каналу Світлобота будинку кожні 5 хв, станцію з хмари Bluetti (показання за 7 днів).

const CACHE = 'life.power.v1';
const DAY = 864e5;

let root, sb, MOCK, fake;
let D = null;
let err = null;
// обраний день (номер доби від 1970 за місцевим часом); null = сьогодні
let SEL = null;
// вигляд: day | week | month | year (тримається, поки відкрита сторінка)
let MODE = 'day';
const MODES = [['day', 'День'], ['week', 'Тиждень'], ['month', 'Місяць'], ['year', 'Рік']];
try { localStorage.removeItem('life.power.prefs.v2'); } catch { /* старий вибір періоду більше не потрібен */ }

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MON_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MON_NOM = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dec = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',').replace(/,0+$/, '');
function dur(min) {
  min = Math.round(min);
  if (min < 60) return `${min} хв`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} год ${m} хв` : `${h} год`;
}
// для довгих періодів хвилини лише шум
const durH = (min) => (min >= 600 ? `${Math.round(min / 60)} год` : dur(min));
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

// Місцевий час у мілісекундах: дні рахуються простим діленням на добу
const offFmt = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Kyiv', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
function L(t) {
  const p = Object.fromEntries(offFmt.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) + (t % 60000);
}
const dayOf = (l) => Math.floor(l / DAY);
const dt = (d) => new Date(d * DAY);
const hm = (l) => new Date(l).toISOString().slice(11, 16);
const hmEnd = (l) => (l % DAY === 0 ? '24:00' : hm(l));
function dayLabel(d, today) {
  if (d === today) return 'сьогодні';
  if (d === today - 1) return 'вчора';
  const x = dt(d);
  return `${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}`;
}
const dmy = (d) => { const x = dt(d); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };

// ---------- дані ----------
function prep(raw) {
  const now = MOCK || !raw.now ? Date.now() : Math.max(Date.now(), Date.parse(raw.now));
  const nowL = L(now);
  const today = dayOf(nowL);
  // у демо дати зсунуто на цілі дні: подій пізніше за «зараз» ще не було
  const ev = (raw.events || []).map(([k, at, prev]) => ({ k, l: L(Date.parse(at)), prev })).filter((e) => e.l <= nowL);
  // відключення: «зникло» → наступне «з'явилось»; два «зникло» поспіль = у каналі бракує постів
  const outs = [];
  for (let i = 0; i < ev.length; i++) {
    if (ev[i].k !== 'off') continue;
    const nx = ev[i + 1];
    if (!nx) { outs.push({ s: ev[i].l, e: nowL, ongoing: true, gap: false }); continue; }
    if (nx.k === 'off') { outs.push({ s: ev[i].l, e: null, gap: true }); continue; }
    const m = (nx.l - ev[i].l) / 6e4;
    outs.push({ s: ev[i].l, e: nx.l, gap: nx.prev != null && Math.abs(m - nx.prev) > 30 });
  }
  for (const o of outs) o.min = o.e == null ? null : (o.e - o.s) / 6e4;
  const sched = new Map();
  for (const r of raw.schedule || []) {
    const d = dayOf(Date.parse(`${r.d}T00:00:00Z`));
    const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
    sched.set(d, { g: r.g, v: r.v, slots: (r.s || []).map((x) => ({ f: toMin(x.from), t: toMin(x.to), from: x.from, to: x.to })) });
  }
  const first = ev.length ? dayOf(ev[0].l) : today;
  // по днях: проміжки без світла (обрізані межами доби), планові проміжки й перетин
  const days = new Map();
  const day = (d) => {
    if (!days.has(d)) days.set(d, { d, off: [], offMin: 0, plan: sched.get(d)?.slots || [], planMin: 0, inPlan: 0, unknown: false });
    return days.get(d);
  };
  for (const o of outs) {
    if (o.e == null || o.gap) {
      for (let d = dayOf(o.s); d <= dayOf(o.e ?? o.s); d++) day(d).unknown = true;
      if (o.e == null) continue;
    }
    for (let d = dayOf(o.s); d <= dayOf(o.e); d++) {
      const a = Math.max(o.s, d * DAY), b = Math.min(o.e, (d + 1) * DAY);
      if (b <= a) continue;
      const x = day(d);
      x.off.push({ a, b, ongoing: o.ongoing && b === o.e, gap: o.gap });
      if (!o.gap) x.offMin += (b - a) / 6e4;
    }
  }
  for (let d = first; d <= today; d++) {
    const x = day(d);
    const end = d === today ? nowL : (d + 1) * DAY;
    for (const p of x.plan) {
      const pa = d * DAY + p.f * 6e4, pb = Math.min(d * DAY + p.t * 6e4, end);
      if (pb > pa) x.planMin += (pb - pa) / 6e4;
      for (const o of x.off) if (!o.gap) x.inPlan += Math.max(0, Math.min(o.b, pb) - Math.max(o.a, pa)) / 6e4;
    }
  }
  const bl = (raw.bluetti || []).filter((r) => r[1] != null && L(Date.parse(r[0])) <= nowL).map(([ts, soc, grid, out, left, online]) => ({ l: L(Date.parse(ts)), soc, grid, out, left, online }));
  // денні підсумки станції: кілька станцій складаються в один день
  const bd = new Map();
  for (const [day0, n, cov, out, grid, bmin, bwh, dis, chg, smin, smax, lavg, peak] of raw.bluetti_days || []) {
    const d = dayOf(Date.parse(`${day0}T00:00:00Z`));
    if (d > today) continue;
    const x = bd.get(d) || { d, n: 0, cov: 0, out: 0, grid: 0, bmin: 0, bwh: 0, dis: 0, chg: 0, smin: null, smax: null, peak: 0 };
    x.n += n; x.cov += +cov; x.out += +out; x.grid += +grid; x.bmin += +bmin; x.bwh += +bwh; x.dis += dis; x.chg += chg;
    if (smin != null) x.smin = x.smin == null ? smin : Math.min(x.smin, smin);
    if (smax != null) x.smax = x.smax == null ? smax : Math.max(x.smax, smax);
    x.peak = Math.max(x.peak, peak || 0);
    bd.set(d, x);
  }
  // скільки Вт·год дає 1% заряду: з даних, коли розряду набралось досить, інакше паспорт 1024 Вт·год
  let sw = 0, sp = 0;
  for (const x of bd.values()) { sw += x.bwh; sp += x.dis; }
  const whPct = sp >= 40 ? sw / sp : 10.24;
  const blSince = raw.bluetti_since ? L(Date.parse(raw.bluetti_since)) : null;
  return { raw, now, nowL, today, first, ev, outs, days, sched, bl, bd, whPct, whPctEst: sp >= 40, blSince, blStatus: raw.bluetti_status || null, channel: raw.channel, group: raw.group, sync: raw.sync };
}

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('power_overview');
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

function nextPlanned() {
  for (let d = D.today; d <= D.today + 1; d++) {
    for (const p of D.sched.get(d)?.slots || []) {
      const a = d * DAY + p.f * 6e4, b = d * DAY + p.t * 6e4;
      if (b > D.nowL) return { a, b, d, now: a <= D.nowL };
    }
  }
  return null;
}
const lastBl = () => D.bl[D.bl.length - 1] || null;
// хмара Bluetti мовчить: останнє показання старше 15 хв і синк бачить помилку (bluetti_status)
function blCloud() {
  const b = lastBl();
  const st = D.blStatus;
  const stale = !b || D.nowL - b.l > 15 * 6e4;
  if (!stale || !st?.error) return null;
  const login = /refresh|401|403|token|invalid_grant|msgCode\W+805/i.test(st.error) && !/timeout|504/.test(st.error);
  const since = b ? b.l : st.error_since ? L(Date.parse(st.error_since)) : null;
  const when = since == null ? '' : `${dayOf(since) !== D.today ? `${dayLabel(dayOf(since), D.today)} ` : ''}о ${hm(since)}`;
  return { login, since, when, b };
}

// ---------- Зараз ----------
const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></g></svg>';
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.6A8 8 0 0 1 9.4 4.5a8 8 0 1 0 10.1 10.1Z" fill="currentColor"/></svg>';

const sel = () => Math.min(D.today, Math.max(D.first, SEL ?? D.today));
function dayTitle(d) {
  const x = dt(d);
  return `${d === D.today ? 'Сьогодні, ' : d === D.today - 1 ? 'Вчора, ' : ''}${WD[x.getUTCDay()]} ${x.getUTCDate()} <span class="pw-lfull">${MON_GEN[x.getUTCMonth()]}</span><span class="pw-lshort">${MON[x.getUTCMonth()]}</span>${x.getUTCFullYear() !== dt(D.today).getUTCFullYear() ? ` ${x.getUTCFullYear()}` : ''}`;
}

// ---------- перемикач дня ----------
// стрілки однією парою перед назвою дня: назва міняє довжину, а стрілки лишаються на місці
const chev = (p) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${p}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const CHEV_L = chev('M14.5 6l-6 6 6 6'), CHEV_R = chev('M9.5 6l6 6-6 6');
const UNIT = { day: ['Попередній день', 'Наступний день'], week: ['Попередній тиждень', 'Наступний тиждень'], month: ['Попередній місяць', 'Наступний місяць'], year: ['Попередній рік', 'Наступний рік'] };
function nav(d) {
  const p = period(MODE, d);
  const isT = p.b >= D.today;
  return `<div class="pw-bar">
    <span class="navpair"><button type="button" data-nav="-1" aria-label="${UNIT[MODE][0]}" ${p.a <= D.first ? 'disabled' : ''}>${CHEV_L}</button><button type="button" data-nav="1" aria-label="${UNIT[MODE][1]}" ${isT ? 'disabled' : ''}>${CHEV_R}</button></span>
    <span class="pw-plabel">${MODE === 'day' ? dayTitle(d) : periodTitle(p)}</span>
    ${isT ? '<button type="button" class="pw-today is-off" data-nav="0" disabled aria-hidden="true" tabindex="-1">До сьогодні</button>' : '<button type="button" class="pw-today" data-nav="0">До сьогодні</button>'}
    <div class="seg pw-seg" role="group" aria-label="Вигляд">${MODES.map(([k, t]) => `<button type="button" data-mode="${k}" class="${MODE === k ? 'on' : ''}" aria-pressed="${MODE === k}">${t}</button>`).join('')}</div>
  </div>`;
}

// ---------- головне число дня ----------
function nowState() {
  const last = D.ev[D.ev.length - 1];
  if (!last) return '';
  const off = last.k === 'off';
  const since = (D.nowL - last.l) / 6e4;
  const np = nextPlanned();
  let plan;
  if (np && np.now) plan = off ? `за графіком світло буде о ${hmEnd(np.b)}` : `за графіком зараз відключення до ${hmEnd(np.b)}, а світло є`;
  else if (np) plan = `${off ? 'поза графіком. ' : ''}Наступне планове ${np.d > D.today ? 'завтра ' : ''}${hm(np.a)}–${hmEnd(np.b)}`;
  else if (off) plan = 'поза графіком';
  else plan = D.sched.has(D.today) ? 'сьогодні за графіком більше не вимикають' : 'графіка на сьогодні ще немає';
  return `<div class="pw-dnow ${off ? 'is-off' : 'is-on'}">
    <div class="pw-now-ic">${off ? MOON : SUN}</div>
    <div class="pw-now-main">
      <span class="pw-now-state">${off ? 'Світла немає' : 'Світло є'} <b>${dur(since)}</b></span>
      <span class="pw-sub">${off ? 'Зникло' : "З'явилось"} о ${hm(last.l)}${dayOf(last.l) !== D.today ? ` ${dayLabel(dayOf(last.l), D.today)}` : ''} · ${esc(plan)}</span>
    </div>
  </div>`;
}

function dayHead(d) {
  const x = D.days.get(d);
  const segs = (x?.off || []).filter((o) => !o.gap);
  const off = x?.offMin || 0;
  const n = segs.length;
  const longest = segs.reduce((m, o) => (!m || o.b - o.a > m.b - m.a ? o : m), null);
  const isT = d === D.today;
  const bits = [];
  if (n) bits.push(`${n} ${plural(n, 'відключення', 'відключення', 'відключень')}`);
  if (n > 1) bits.push(`найдовше ${dur((longest.b - longest.a) / 6e4)}`);
  if (D.sched.has(d)) bits.push(`за графіком ${dur(x?.planMin ?? 0)}${isT ? ' досі' : ''}`);
  const sub = n ? bits.join(' · ') : `${isT ? 'світло сьогодні не зникало' : 'світло не зникало'}${D.sched.has(d) ? ` · за графіком ${dur(x?.planMin ?? 0)}` : ''}`;
  return `<section class="card pw-day">
    <div class="pw-dnum">
      <span class="pw-k">${isT ? 'Сьогодні без світла' : 'Без світла за день'}</span>
      <b class="pw-big${off ? '' : ' zero'}">${x?.unknown && !off ? '?' : dur(off)}</b>
      <span class="pw-sub">${sub}</span>
      ${x?.unknown ? '<span class="pw-sub pw-q">У каналі бракує постів, тривалість неточна.</span>' : ''}
    </div>
    ${isT ? nowState() : ''}
  </section>`;
}

// ---------- графік ДТЕК ----------
// для сьогодні: головне речення (коли світло за графіком) і рядки сьогодні й завтра; для минулого дня лише його рядок
function planOffs() {
  const out = [];
  for (let d = D.today; d <= D.today + 1; d++) for (const p of D.sched.get(d)?.slots || []) out.push({ a: d * DAY + p.f * 6e4, b: d * DAY + p.t * 6e4 });
  out.sort((x, y) => x.a - y.a);
  const m = [];
  for (const o of out) { const l = m[m.length - 1]; if (l && o.a <= l.b) l.b = Math.max(l.b, o.b); else m.push({ ...o }); }
  return m;
}
const atLbl = (l) => `${dayOf(l) > D.today ? 'завтра ' : ''}о ${hmEnd(l)}`;
function schedLead() {
  const days = [D.today, D.today + 1].filter((d) => D.sched.has(d));
  if (!days.length) return '';
  const end = (Math.max(...days) + 1) * DAY;
  const offs = planOffs();
  const cur = offs.find((o) => o.a <= D.nowL && o.b > D.nowL);
  const nx = offs.find((o) => o.a > D.nowL);
  if (cur) {
    return `<p class="pw-slead off">${cur.b >= end && !D.sched.has(dayOf(cur.b))
      ? `Зараз за графіком відключення до ${hmEnd(cur.b)}${dayOf(cur.b - 1) > D.today ? ' завтра' : ''}`
      : `Світло за графіком ${atLbl(cur.b)} <span class="pw-in">через ${dur((cur.b - D.nowL) / 6e4)}</span>`}</p>`;
  }
  if (nx) return `<p class="pw-slead">Світло за графіком є, наступне відключення ${atLbl(nx.a)} <span class="pw-in">через ${dur((nx.a - D.nowL) / 6e4)}</span></p>`;
  return `<p class="pw-slead">За графіком більше не вимикають${D.sched.has(D.today + 1) ? ' до кінця завтра' : ' сьогодні'}</p>`;
}
function schedRow(d, named) {
  const sc = D.sched.get(d);
  const x = dt(d);
  const live = d >= D.today;
  const name = named ? `<div class="pw-sname">${d === D.today ? 'Сьогодні' : 'Завтра'} <span>${WD[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]}</span>${sc ? `<span class="pw-stot">без світла ${dur(sc.slots.reduce((n, p) => n + p.t - p.f, 0))}${sc.v > 1 ? ` · графік міняли ${sc.v - 1} р.` : ''}</span>` : ''}</div>` : '';
  if (!sc) return `<div class="pw-srow">${name}<p class="pw-sub">${d > D.today ? 'Графіка на завтра ще немає: зазвичай канал публікує його ввечері.' : d === D.today ? 'Графіка на сьогодні канал ще не опублікував.' : 'Графіка на цей день канал не публікував.'}</p></div>`;
  const s0 = d * DAY, s1 = s0 + DAY;
  const off = sc.slots.map((p) => ({ a: s0 + p.f * 6e4, b: s0 + p.t * 6e4 }));
  const on = [];
  let t = s0;
  for (const o of off) { if (o.a > t) on.push({ a: t, b: o.a }); t = Math.max(t, o.b); }
  if (t < s1) on.push({ a: t, b: s1 });
  // минуле приглушуємо лише для сьогодні: у минулому дні все минуле, і гасити весь рядок немає сенсу
  const state = (o) => (!live ? '' : o.b <= D.nowL ? 'past' : o.a <= D.nowL ? 'now' : '');
  const blk = (o, cls) => {
    const w = (o.b - o.a) / DAY;
    return `<i class="${cls} ${state(o)}" style="left:${pct(o.a, d)};width:${wpct(o.a, o.b)}" title="${cls === 'pw-pof' ? 'Без світла' : 'Світло'} ${hm(o.a)}–${hmEnd(o.b)}">${w >= 0.16 ? `<em>${hm(o.a)}–${hmEnd(o.b)}</em>` : ''}</i>`;
  };
  const nk = (D.nowL - s0) / DAY;
  const mark = d === D.today ? `<b class="pw-nowmark${nk > 0.95 ? ' r' : nk < 0.05 ? ' l' : ''}" style="left:${pct(D.nowL, d)}"><em>${hm(D.nowL)}</em></b>` : '';
  const chips = (arr, cls) => arr.map((o) => `<span class="pw-schip ${cls} ${state(o)}">${hm(o.a)}–${hmEnd(o.b)}${state(o) === 'now' ? ' · зараз' : ''}</span>`).join('');
  return `<div class="pw-srow${mark ? ' has-now' : ''}">
    ${name}
    <div class="pw-sbar"><span class="pw-sin">${on.map((o) => blk(o, 'pw-pon')).join('')}${off.map((o) => blk(o, 'pw-pof')).join('')}</span>${mark}</div>
    ${hoursScale('pw-shours')}
    <div class="pw-schips"><div><span class="pw-k">Світло</span>${chips(on, 'on') || '<span class="pw-sub">за графіком не було</span>'}</div><div><span class="pw-k">Без світла</span>${chips(off, 'off') || '<span class="pw-sub">не вимикали</span>'}</div></div>
  </div>`;
}
function schedCard(d) {
  const isT = d === D.today;
  const sc = D.sched.get(d);
  const tot = sc && !isT ? `<p class="pw-sub pw-stotp">За графіком без світла ${dur(sc.slots.reduce((n, p) => n + p.t - p.f, 0))}${sc.v > 1 ? ` · графік міняли ${sc.v - 1} р.` : ''}</p>` : '';
  const grp = (isT ? D.sched.get(D.today + 1)?.g : null) || sc?.g || D.group;
  return `<section class="card pw-sched">
    <h2>Графік ДТЕК ${grp ? `<span class="pw-h2sub">група ${esc(grp)}</span>` : ''}</h2>
    ${isT ? schedLead() : tot}
    ${isT ? schedRow(D.today, true) + schedRow(D.today + 1, true) : schedRow(d, false)}
    <p class="pw-note">Це план ДТЕК, а не факт: світло можуть дати раніше чи пізніше.</p>
  </section>`;
}

// ---------- як було насправді ----------
function factCard(d) {
  const x = D.days.get(d);
  const list = (x?.off || []).map((o) => {
    const plan = (x.plan || []).reduce((s, p) => s + Math.max(0, Math.min(o.b, d * DAY + p.t * 6e4) - Math.max(o.a, d * DAY + p.f * 6e4)), 0);
    const tag = !x.plan.length || o.gap ? '' : plan >= (o.b - o.a) * 0.6 ? 'за графіком' : plan > 0 ? 'частково за графіком' : 'поза графіком';
    return `<li class="${o.ongoing ? 'now' : ''}"><span>${hm(o.a)}–${o.ongoing ? 'зараз' : hmEnd(o.b)}${tag ? ` <em>${tag}</em>` : ''}</span><b>${o.gap ? '≈ ' : ''}${dur((o.b - o.a) / 6e4)}</b></li>`;
  }).join('');
  return `<section class="card pw-chart">
    <h2>Як було <span class="pw-h2sub">за Світлоботом будинку</span></h2>
    ${hoursScale()}
    ${band(d, 'tall')}
    ${legend}
    ${list ? `<ul class="pw-dlist">${list}</ul>` : `<p class="pw-sub pw-none">${d === D.today ? 'Сьогодні світло не зникало.' : 'Світло було весь день.'}</p>`}
    ${x?.off.some((o) => o.gap) ? '<p class="pw-note">≈ у каналі бракує проміжних постів, тривалість неточна.</p>' : ''}
  </section>`;
}

// ---------- смуга доби ----------
const pct = (l, d) => `${(((l - d * DAY) / DAY) * 100).toFixed(2)}%`;
const wpct = (a, b) => `${(((b - a) / DAY) * 100).toFixed(2)}%`;

// смуга доби: тло = світло є, синє = немає (з часом усередині, якщо влазить), тонка штрихована доріжка під нею = графік.
// mode: 'tall' (доба), 'row' (тиждень), 'mini' (місяць: підписи лише на довгих)
// частка доби → що влазить (вирішує CSS): широкий екран l40/l20/l10 повний час, l05 лише початок;
// вузький l40 повний, l20 лише початок, коротші без підпису
function offLabel(o, mode) {
  const w = (o.b - o.a) / DAY;
  if (mode === 'mini' && w < 0.1) return '';
  const cls = w >= 0.4 ? 'l40' : w >= 0.2 ? 'l20' : w >= 0.1 ? 'l10' : w >= 0.05 ? 'l05' : '';
  return cls ? `<em class="${cls}"><span>${hm(o.a)}</span><span class="pw-e2">–${o.ongoing ? 'зараз' : hmEnd(o.b)}</span></em>` : '';
}
function band(d, mode = 'row') {
  const x = D.days.get(d) || { off: [], plan: D.sched.get(d)?.slots || [] };
  const before = d < D.first;
  const off = x.off.map((o) => `<i class="pw-off${o.ongoing ? ' now' : ''}${o.gap ? ' gap' : ''}" style="left:${pct(o.a, d)};width:${wpct(o.a, o.b)}" title="Без світла ${hm(o.a)}–${o.ongoing ? 'зараз' : hmEnd(o.b)}${o.gap ? ' (у каналі бракує постів)' : ''}">${offLabel(o, mode)}</i>`).join('');
  const future = d === D.today ? `<i class="pw-future" style="left:${pct(D.nowL, d)};right:0"></i>` : d > D.today || before ? '<i class="pw-future" style="left:0;right:0"></i>' : '';
  const plan = x.plan.map((p) => `<i style="left:${(p.f / 14.4).toFixed(2)}%;width:${((p.t - p.f) / 14.4).toFixed(2)}%" title="За графіком ${esc(p.from)}–${esc(p.to)}"></i>`).join('');
  return `<span class="pw-band ${mode}"><span class="pw-track">${off}${future}</span><span class="pw-plan">${plan}</span></span>`;
}
const hoursScale = (cls = '') => `<div class="pw-hours ${cls}"><em style="left:0">0</em><em style="left:25%">6</em><em style="left:50%">12</em><em style="left:75%">18</em><em style="left:100%">24</em></div>`;
const legend = `<div class="pw-legend"><span><i class="pw-sw on"></i>світло є</span><span><i class="pw-sw off"></i>немає</span><span><i class="pw-sw plan"></i>за графіком</span></div>`;

// ---------- станція ----------
const kwh = (wh) => (wh < 1000 ? `${Math.round(wh)} Вт·год` : `${dec(wh / 1000)} кВт·год`);

// підсумок станції за дні from..to
function bstat(from, to) {
  const r = { days: 0, cov: 0, out: 0, grid: 0, bmin: 0, bwh: 0, dis: 0, chg: 0, smin: null, peak: 0, list: [] };
  for (let d = from; d <= to; d++) {
    const x = D.bd.get(d);
    if (!x) continue;
    r.days++; r.cov += x.cov; r.out += x.out; r.grid += x.grid; r.bmin += x.bmin; r.bwh += x.bwh; r.dis += x.dis; r.chg += x.chg;
    if (x.smin != null) r.smin = r.smin == null ? x.smin : Math.min(r.smin, x.smin);
    r.peak = Math.max(r.peak, x.peak);
    r.list.push(x);
  }
  r.avg = r.bmin ? (r.bwh / r.bmin) * 60 : 0;
  // скільки хвилин періоду станція могла передавати дані (з першого показання до зараз)
  let can = 0;
  if (D.blSince != null) {
    const a = Math.max(from * DAY, D.blSince), b = Math.min((to + 1) * DAY, D.nowL);
    can = Math.max(0, (b - a) / 6e4);
  }
  r.cover = can ? Math.min(1, r.cov / can) : 0;
  return r;
}

function socChart(from, to) {
  const W = 600, H = 110;
  const x = (l) => ((l - from) / (to - from)) * W;
  const y = (s) => H - (s / 100) * H;
  const rs = D.bl.filter((r) => r.l >= from && r.l <= to);
  if (rs.length < 2) return '';
  const pts = rs.map((r) => `${x(r.l).toFixed(1)},${y(r.soc).toFixed(1)}`).join(' ');
  const shade = D.outs.filter((o) => (o.e ?? D.nowL) > from && o.s < to && !o.gap)
    .map((o) => `<rect x="${x(Math.max(o.s, from)).toFixed(1)}" y="0" width="${(x(Math.min(o.e ?? D.nowL, to)) - x(Math.max(o.s, from))).toFixed(1)}" height="${H}" class="pw-shade"/>`).join('');
  const span = (to - from) / 3.6e6;
  SOC = { from, to, rs, span };
  return `<span class="pw-k pw-socttl">Заряд, % <span class="pw-hint">наведи чи торкнись, щоб побачити деталі</span></span>
    <div class="pw-socwrap"><i class="pw-socx" hidden></i><i class="pw-socdot" hidden></i><div class="pw-soctip" hidden></div>
    <svg class="pw-soc" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Заряд станції">
      ${shade}<line x1="0" x2="${W}" y1="${y(50)}" y2="${y(50)}" class="pw-grid50"/>
      <polyline points="${pts}" class="pw-socline"/>
    </svg></div>
    <div class="pw-axis"><span>${span > 24 ? dayLabel(dayOf(from), D.today) : hm(from)}</span><span>темне = без світла</span><span>${to >= D.nowL ? 'зараз' : '24:00'}</span></div>`;
}

let SOC = null;
function socTip(wrap, clientX) {
  if (!SOC) return;
  const r = wrap.getBoundingClientRect();
  const k = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  const t = SOC.from + k * (SOC.to - SOC.from);
  let best = SOC.rs[0];
  for (const x of SOC.rs) if (Math.abs(x.l - t) < Math.abs(best.l - t)) best = x;
  const xk = (best.l - SOC.from) / (SOC.to - SOC.from), yk = 1 - best.soc / 100;
  const out = D.outs.find((o) => !o.gap && o.s <= best.l && (o.e ?? D.nowL) >= best.l);
  const light = best.grid > 0 || (!out && best.out === 0);
  const rows = [
    ['Заряд', `${best.soc}%`],
    best.grid > 0 ? ['З мережі', `${best.grid} Вт`] : null,
    ['Віддає', `${best.out} Вт`],
    !best.grid && best.left && best.out > 0 ? ['Вистачило б', `~${dur(best.left)}`] : null,
  ].filter(Boolean).map(([a, b]) => `<span>${a}</span><b>${b}</b>`).join('');
  const tipEl = wrap.querySelector('.pw-soctip'), line = wrap.querySelector('.pw-socx'), dot = wrap.querySelector('.pw-socdot');
  tipEl.innerHTML = `<div class="pw-tt">${SOC.span > 24 || dayOf(best.l) !== D.today ? `${dayLabel(dayOf(best.l), D.today)}, ` : ''}${hm(best.l)}</div>
    <div class="pw-tl ${out ? 'off' : 'on'}">${out ? `без світла з ${hm(out.s)}` : light ? 'світло є' : 'світло є, станція не заряджається'}</div>
    <div class="pw-tg">${rows}</div>`;
  line.style.left = `${(xk * 100).toFixed(2)}%`;
  dot.style.left = `${(xk * 100).toFixed(2)}%`;
  dot.style.top = `${(yk * 100).toFixed(2)}%`;
  tipEl.style.left = `${(xk * 100).toFixed(2)}%`;
  tipEl.classList.toggle('flip', xk > 0.62);
  line.hidden = dot.hidden = tipEl.hidden = false;
}
const socHide = (wrap) => wrap.querySelectorAll('.pw-socx, .pw-socdot, .pw-soctip').forEach((e) => { e.hidden = true; });

// Назва станції: з даних (power_overview().station_name), інакше з config.js (powerStation), інакше просто «Станція»
const stationHead = () => {
  const name = String(D.raw?.station_name || window.LIFE_CONFIG?.powerStation || '').trim();
  return `<h2>Станція${name ? ` <span class="pw-h2sub">${esc(name)}</span>` : ''}</h2>`;
};
function station(d) {
  const bl = D.bl;
  const head = stationHead();
  if (!bl.length && !D.bd.size) return `<section class="card pw-station">${head}<p class="pw-sub">Станція ще не передала жодного показання.</p></section>`;
  const isT = d === D.today;
  const b = bl[bl.length - 1];
  const cl = isT ? blCloud() : null;
  const nowRow = isT && b && !cl ? `<div class="pw-brow">
      <div><span class="pw-k">Заряд зараз</span><b class="pw-mid">${b.soc}%</b></div>
      <div><span class="pw-k">${b.grid > 0 ? 'З мережі' : 'Віддає'}</span><b class="pw-mid">${b.grid > 0 ? b.grid : b.out} Вт</b></div>
      <div><span class="pw-k">${b.grid > 0 ? 'Світло у квартирі' : 'Вистачить'}</span><b class="pw-mid">${b.grid > 0 ? 'є' : b.left ? `~${dur(b.left)}` : '—'}</b></div>
    </div>` : '';
  const r = bstat(d, d);
  const cap = D.whPct * 100;
  let body;
  if (!r.days) {
    body = `<p class="pw-sub">За цей день даних станції немає${D.blSince != null && d < dayOf(D.blSince) ? `: вона передає їх з ${dmy(dayOf(D.blSince))}` : ''}.</p>`;
  } else {
    const tile = (k, v, sub) => `<div class="pw-bs"><span class="pw-k">${k}</span><b>${v}</b><span class="pw-sub">${sub}</span></div>`;
    const last = r.avg ? (cap / r.avg) * 60 : 0;
    body = `<div class="pw-bstats">
      ${tile(isT ? 'Віддала сьогодні' : 'Віддала', kwh(r.out), `з них від батареї ${kwh(r.bwh)}`)}
      ${tile('Тримала без світла', r.bmin ? dur(r.bmin) : '0 хв', r.bmin ? `в середньому ${Math.round(r.avg)} Вт, пік ${r.peak} Вт` : 'світло не зникало')}
      ${tile('Найнижчий заряд', r.smin == null ? '—' : `${r.smin}%`, last ? `повного заряду вистачає ~${dur(last)}` : `розрядилась разом на ${r.dis}%`)}
    </div>
    ${r.cover < 0.95 ? `<p class="pw-note">Станція на зв'язку ${Math.round(r.cover * 100)}% цього дня: суми можуть бути трохи меншими.</p>` : ''}`;
  }
  const chart = socChart(d * DAY, Math.min((d + 1) * DAY, D.nowL));
  const chartNote = !chart && r.days ? '<p class="pw-note">Графік заряду є лише за останні 7 днів.</p>' : '';
  // що віддала станція за кожне відключення цього дня: Вт × хвилини між показаннями
  const per = bl.length ? D.outs.filter((o) => !o.gap && (o.e ?? D.nowL) > bl[0].l && dayOf(o.s) === d).map((o) => {
    const r2 = bl.filter((x) => x.l >= o.s - 5 * 6e4 && x.l <= (o.e ?? D.nowL) + 5 * 6e4);
    let wh = 0;
    for (let i = 1; i < r2.length; i++) if (r2[i].l > o.s && r2[i - 1].l < (o.e ?? D.nowL)) wh += (r2[i - 1].out * Math.min(r2[i].l - r2[i - 1].l, 10 * 6e4)) / 3.6e6;
    return { o, wh, s0: r2[0]?.soc, s1: r2[r2.length - 1]?.soc, n: r2.length };
  }).filter((p) => p.n >= 2) : [];
  const list = per.length ? `<span class="pw-k pw-socttl">За кожне відключення</span><ul class="pw-elist">${per.map((p) => `<li><span>${hm(p.o.s)}${p.o.ongoing ? ' · триває' : `–${hm(p.o.e)}`}</span>
      <b>${Math.round(p.wh)} Вт·год</b><em>${p.s0}% → ${p.s1}%</em></li>`).join('')}</ul>` : '';
  const warn = !cl ? '' : cl.login
    ? `<p class="pw-cloud">Вхід у хмару Bluetti злетів${cl.when ? `, даних немає з ${cl.when.replace(/^о /, '')}` : ''}. Треба увійти заново: скажи Claude «перепідключи Bluetti».</p>`
    : `<p class="pw-cloud">Хмара Bluetti не відповідає${cl.when ? `, останні дані ${cl.when}` : ''}. Хмара станції часом пропадає на години, сама станція при цьому працює. Показання підуть самі, щойно хмара оживе; пропущене вже не повернеться.</p>`;
  return `<section class="card pw-station">
    ${head}
    ${warn}
    ${nowRow}
    ${body}
    ${chart}
    ${chartNote}
    ${list}
  </section>`;
}

// ---------- тиждень, місяць, рік ----------
// період, у який потрапляє день d: тиждень пн-нд, календарний місяць чи рік
function period(mode, d) {
  const x = dt(d), y = x.getUTCFullYear(), m = x.getUTCMonth();
  if (mode === 'week') { const a = d - ((x.getUTCDay() + 6) % 7); return { mode, a, b: a + 6 }; }
  if (mode === 'month') return { mode, a: Date.UTC(y, m, 1) / DAY, b: Date.UTC(y, m + 1, 1) / DAY - 1 };
  if (mode === 'year') return { mode, a: Date.UTC(y, 0, 1) / DAY, b: Date.UTC(y + 1, 0, 1) / DAY - 1 };
  return { mode, a: d, b: d };
}
function periodTitle(p) {
  const A = dt(p.a), B = dt(p.b), yNow = dt(D.today).getUTCFullYear();
  const cur = p.a <= D.today && p.b >= D.today;
  if (p.mode === 'year') return `${A.getUTCFullYear()}${cur ? ' <span class="pw-h2sub">цей рік</span>' : ''}`;
  if (p.mode === 'month') return `${MON_NOM[A.getUTCMonth()]}${A.getUTCFullYear() !== yNow ? ` ${A.getUTCFullYear()}` : ''}${cur ? ' <span class="pw-h2sub">цей місяць</span>' : ''}`;
  const yr = B.getUTCFullYear() !== yNow ? ` ${B.getUTCFullYear()}` : '';
  const span = A.getUTCMonth() === B.getUTCMonth()
    ? `${A.getUTCDate()}–${B.getUTCDate()} <span class="pw-lfull">${MON_GEN[B.getUTCMonth()]}</span><span class="pw-lshort">${MON[B.getUTCMonth()]}</span>`
    : `${A.getUTCDate()} ${MON[A.getUTCMonth()]} – ${B.getUTCDate()} ${MON[B.getUTCMonth()]}`;
  const name = cur ? 'Цей тиждень, ' : p.b === D.today - ((dt(D.today).getUTCDay() + 6) % 7) - 1 ? 'Минулий тиждень, ' : '';
  return `${name}${span}${yr}`;
}

// підсумок днів a..b (обрізаних до днів з даними й до сьогодні)
function pstat(a, b) {
  const lo = Math.max(a, D.first), hi = Math.min(b, D.today);
  const r = { lo, hi, days: 0, n: 0, off: 0, plan: 0, inPlan: 0, unknown: 0, cnt: 0, longest: null, clean: 0, worst: null };
  if (hi < lo) return r;
  r.days = hi - lo + 1;
  // сьогодні рахується часткою доби, інакше середнє на день занижене
  r.n = r.days - 1 + (hi === D.today ? Math.max(0.05, (D.nowL - D.today * DAY) / DAY) : 1);
  for (let d = lo; d <= hi; d++) {
    const x = D.days.get(d);
    if (!x) { r.clean++; continue; }
    r.off += x.offMin; r.inPlan += x.inPlan; r.plan += x.planMin;
    if (x.unknown) r.unknown++;
    if (!x.off.length) r.clean++;
    if (!r.worst || x.offMin > r.worst.offMin) r.worst = x;
  }
  const s = lo * DAY, e = (hi + 1) * DAY;
  for (const o of D.outs) {
    if (o.s >= e || (o.e ?? o.s) < s) continue; // і ті, що почались раніше, а тривали в періоді
    r.cnt++;
    if (!o.gap && o.min != null && (!r.longest || o.min > r.longest.min)) r.longest = o;
  }
  r.avg = r.off / r.n;
  return r;
}

const PREV = { week: 'минулого тижня', month: 'минулого місяця', year: 'минулого року' };
const OF = { week: 'за тиждень', month: 'за місяць', year: 'за рік' };
function periodHead(p) {
  const r = pstat(p.a, p.b);
  if (!r.days) return `<section class="card pw-day"><p class="pw-sub">За цей період даних немає: канал Світлобота читаємо з ${dmy(D.first)}.</p></section>`;
  const pp = period(p.mode, p.a - 1);
  const q = pstat(pp.a, pp.b);
  let cmp = '';
  if (q.days && Math.abs(r.avg - q.avg) >= 5) {
    const less = r.avg < q.avg;
    cmp = ` · <span class="pw-cmp ${less ? 'down' : 'up'}">на ${dur(Math.abs(r.avg - q.avg))} ${less ? 'менше' : 'більше'}, ніж ${PREV[p.mode]}</span>`;
  } else if (q.days) cmp = ` · <span class="pw-cmp">як ${PREV[p.mode]}</span>`;
  const part = r.lo > p.a ? ` (дані з ${dmy(r.lo)})` : r.hi < p.b ? ` (${r.days} ${plural(r.days, 'день', 'дні', 'днів')} з ${p.b - p.a + 1})` : '';
  const tile = (k, v, sub) => `<div class="pw-bs"><span class="pw-k">${k}</span><b>${v}</b><span class="pw-sub">${sub}</span></div>`;
  const lg = r.longest;
  const outPlan = Math.max(0, r.off - r.inPlan);
  return `<section class="card pw-day pw-phead">
    <div class="pw-dnum">
      <span class="pw-k">Без світла ${OF[p.mode]}${part}</span>
      <b class="pw-big${r.off ? '' : ' zero'}">${durH(r.off)}</b>
      <span class="pw-sub">у середньому ${dur(r.avg)} на день${cmp}</span>
      ${r.unknown ? `<span class="pw-sub pw-q">${r.unknown} ${plural(r.unknown, 'день', 'дні', 'днів')} з пропусками в каналі: насправді трохи більше.</span>` : ''}
    </div>
    <div class="pw-bstats pw-ptiles">
      ${tile('Відключень', r.cnt, lg ? `найдовше ${dur(lg.min)}, ${dayLabel(dayOf(lg.s), D.today)}` : 'жодного')}
      ${tile('Поза графіком', durH(outPlan), r.plan ? `за графіком мало бути ${durH(r.plan)}` : 'графіків за період немає')}
      ${tile('Днів без відключень', `${r.clean} з ${r.days}`, r.worst?.offMin ? `найгірший ${dayLabel(r.worst.d, D.today)}: ${dur(r.worst.offMin)}` : 'світло не зникало')}
    </div>
  </section>`;
}

// тиждень: сім смуг доби, клік відкриває день
function weekCard(p) {
  const rows = [];
  for (let d = p.a; d <= p.b; d++) {
    const x = D.days.get(d);
    const fut = d > D.today, before = d < D.first;
    const x0 = dt(d);
    rows.push(`<button type="button" class="pw-wrow${d === D.today ? ' is-t' : ''}" data-day="${d}" ${fut || before ? 'disabled' : ''} aria-label="Відкрити ${dayLabel(d, D.today)}">
      <span class="pw-wl">${WD[x0.getUTCDay()]} <b>${x0.getUTCDate()}</b></span>
      ${band(d, 'row')}
      <span class="pw-wv${x?.offMin ? '' : ' zero'}">${fut || before ? '' : x?.unknown && !x.offMin ? '?' : x?.offMin ? dur(x.offMin) : 'світло було'}</span>
    </button>`);
  }
  return `<section class="card pw-chart">
    <h2>По днях <span class="pw-hint">натисни день, щоб відкрити</span></h2>
    <div class="pw-wgrid"><span></span>${hoursScale()}<span></span></div>
    ${rows.join('')}
    ${legend}
  </section>`;
}

// місяць і рік: стовпчики годин без світла (день чи місяць), пунктир = середнє
function colsCard(p) {
  const cols = [];
  if (p.mode === 'month') {
    for (let d = p.a; d <= p.b; d++) {
      const x = D.days.get(d), n = dt(d).getUTCDate();
      const empty = d > D.today || d < D.first;
      cols.push({ v: empty ? null : x?.offMin || 0, lbl: n, key: n === 1 || n % 5 === 0, day: d, gap: x?.unknown, t: d === D.today,
        tip: `${dayLabel(d, D.today)}: ${empty ? 'даних немає' : x?.offMin ? `без світла ${dur(x.offMin)}` : 'світло було весь день'}` });
    }
  } else {
    const y = dt(p.a).getUTCFullYear();
    for (let m = 0; m < 12; m++) {
      const a = Date.UTC(y, m, 1) / DAY, b = Date.UTC(y, m + 1, 1) / DAY - 1;
      const r = pstat(a, b);
      cols.push({ v: r.days ? r.off : null, avgDay: r.days ? r.avg : 0, lbl: MON[m], key: true, day: Math.min(b, D.today), month: true, gap: r.unknown > 0, t: a <= D.today && b >= D.today,
        tip: `${MON_NOM[m]}: ${r.days ? `без світла ${durH(r.off)}, у середньому ${dur(r.avg)} на день` : 'даних немає'}` });
    }
  }
  const vals = cols.filter((c) => c.v != null);
  if (!vals.length) return '';
  const max = Math.max(...vals.map((c) => c.v), 60);
  // верх шкали: круглі години (місяць по 2 год, рік по 50 год)
  const stepH = p.mode === 'year' ? 50 : 2;
  const top = Math.ceil(max / 60 / stepH) * stepH * 60;
  const avg = vals.reduce((n, c) => n + c.v, 0) / vals.length;
  const h = (v) => `${((v / top) * 100).toFixed(1)}%`;
  return `<section class="card pw-chart">
    <h2>${p.mode === 'year' ? 'По місяцях' : 'По днях'} <span class="pw-h2sub">годин без світла</span><span class="pw-hint">натисни, щоб відкрити</span></h2>
    <div class="pw-cols ${p.mode}">
      <span class="pw-ctop">${top / 60} год</span>
      <i class="pw-cavg" style="bottom:calc(20px + (100% - 38px) * ${(avg / top).toFixed(3)})" title="У середньому ${durH(avg)}"><em>сер. ${durH(avg)}</em></i>
      ${cols.map((c) => `<button type="button" class="pw-col${c.t ? ' is-t' : ''}${c.key ? ' k' : ''}" ${c.v == null ? 'disabled' : ''} data-${c.month ? 'month' : 'day'}="${c.day}" title="${esc(c.tip)}" aria-label="${esc(c.tip)}">
        <span class="pw-cbar">${c.v ? `<i class="${c.gap ? 'gap' : ''}" style="height:${h(c.v)}"></i>` : ''}</span>
        <em>${c.lbl}</em>
      </button>`).join('')}
    </div>
  </section>`;
}

// станція за період: лише денні підсумки (bluetti_days), графіка заряду тут немає
function periodStation(p) {
  const head = stationHead();
  const r = bstat(Math.max(p.a, D.first), Math.min(p.b, D.today));
  if (!r.days) return `<section class="card pw-station">${head}<p class="pw-sub">За цей період даних станції немає${D.blSince != null ? `: вона передає їх з ${dmy(dayOf(D.blSince))}` : ''}.</p></section>`;
  const tile = (k, v, sub) => `<div class="pw-bs"><span class="pw-k">${k}</span><b>${v}</b><span class="pw-sub">${sub}</span></div>`;
  const cap = D.whPct * 100;
  const last = r.avg ? (cap / r.avg) * 60 : 0;
  return `<section class="card pw-station">
    ${head}
    <div class="pw-bstats">
      ${tile('Віддала', kwh(r.out), `з них від батареї ${kwh(r.bwh)}`)}
      ${tile('Тримала без світла', r.bmin ? durH(r.bmin) : '0 хв', r.bmin ? `в середньому ${Math.round(r.avg)} Вт, пік ${r.peak} Вт` : 'світло не зникало')}
      ${tile('Найнижчий заряд', r.smin == null ? '—' : `${r.smin}%`, last ? `повного заряду вистачає ~${dur(last)}` : `розрядилась разом на ${r.dis}%`)}
    </div>
    ${r.days < Math.min(p.b, D.today) - Math.max(p.a, D.first) + 1 || r.cover < 0.95 ? `<p class="pw-note">Дані станції за ${r.days} ${plural(r.days, 'день', 'дні', 'днів')}${r.cover < 0.95 ? `, на зв'язку ${Math.round(r.cover * 100)}% часу` : ''}: суми можуть бути меншими.</p>` : ''}
  </section>`;
}

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const d = sel();
  const sync = D.sync ? new Date(D.sync).toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' }) : null;
  root.innerHTML = `<div class="pw">
    ${err ? `<p class="pw-warn">Показую збережене: ${esc(err)}</p>` : ''}
    ${nav(d)}
    ${MODE === 'day' ? dayHead(d) + schedCard(d) + factCard(d) + station(d) : (() => { const p = period(MODE, d); return periodHead(p) + (MODE === 'week' ? weekCard(p) : colsCard(p)) + periodStation(p); })()}
    <p class="pw-foot">Світло: канал Світлобота будинку${D.channel ? ` <a href="https://t.me/${esc(D.channel)}" target="_blank" rel="noopener">t.me/${esc(D.channel)}</a>` : ''}, група ${esc(D.group || '—')}, дані з ${dmy(D.first)}. Час події той, коли зникли пінги, а не коли бот написав. Bluetti через хмару Bluetti: графік заряду за 7 днів, підсумки дня з першого показання. Оновлюється кожні 5 хв${sync ? `, востаннє о ${sync}` : ''}.</p>
  </div>`;
}

function go(dir) {
  const p = period(MODE, sel());
  if (dir === 0) SEL = null;
  else if (dir < 0 && p.a > D.first) SEL = p.a - 1;
  else if (dir > 0 && p.b < D.today) SEL = p.b + 1 >= D.today ? null : p.b + 1;
  else return;
  render();
}
function setMode(m, d) {
  MODE = m;
  if (d !== undefined) SEL = d >= D.today ? null : d;
  render();
  root.querySelector('.pw-bar')?.scrollIntoView?.({ block: 'nearest' });
}

function bind() {
  root.addEventListener('click', (e) => {
    if (!D) return;
    const m = e.target.closest('[data-mode]');
    if (m) { if (m.dataset.mode !== MODE) setMode(m.dataset.mode); return; }
    const c = e.target.closest('[data-day], [data-month]');
    if (c && !c.disabled) { setMode(c.dataset.month ? 'month' : 'day', +(c.dataset.day ?? c.dataset.month)); return; }
    const t = e.target.closest('[data-nav]');
    if (!t || t.disabled) return;
    go(+t.dataset.nav);
  });
  root.addEventListener('pointermove', (e) => { const w = e.target.closest('.pw-socwrap'); if (w) socTip(w, e.clientX); });
  root.addEventListener('pointerdown', (e) => { const w = e.target.closest('.pw-socwrap'); if (w) socTip(w, e.clientX); });
  root.addEventListener('pointerout', (e) => { const w = e.target.closest('.pw-socwrap'); if (w && !w.contains(e.relatedTarget) && e.pointerType === 'mouse') socHide(w); });
  // свайп убік гортає дні чи періоди (крім графіка заряду, там палець показує деталі)
  let sx = 0, sy = 0, skip = false;
  root.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; skip = !!e.target.closest('.pw-socwrap'); }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (!D || skip) return;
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
  SEL = null;
  render();
  if (!MOCK) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); } catch { /* */ }
  D = null;
  SEL = null;
}
