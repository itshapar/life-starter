// Розділ «Сон» (четверта вкладка «Здоров'я»): ночі з Apple Watch, сни, відновлення і зв'язки з днем.
// Дані: RPC sleep_overview(), у демо: /demo/sleep.json (tools/demo_sleep.py).
// Ніч = день пробудження за місцевим часом. Хвилини часу рахуються від 18:00 (00:28 = 388), щоб ніч не рвалась опівночі.
// Усі висновки прості й прозорі: норма = медіана своїх ночей за 30 днів, зв'язки лише від 20 спостережень.

const CACHE = 'life.sleep.v1';
const PREFS = 'life.sleep.prefs';
const MIN_N = 20;     // менше спостережень: зв'язок не показуємо
const NORM_N = 5;     // стільки ночей треба для особистої норми

let root, sb, MOCK, fake;
// година на min хвилин раніше за 'HH:MI' (ноутбук закрити за півтори години до цілі відбою)
const before = (at, min) => { const [h, m] = String(at).split(':').map(Number); const t = (((h * 60 + m - min) % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
let D = null;
let err = null;
let loading = false;
let tipEl = null;
let ro = null;
let lastW = 0;
const S = { range: 30, night: null, tone: '', tag: '', tips: [] };
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if ([7, 30, 0].includes(p.range)) S.range = p.range; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ range: S.range })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (s) => new Date(`${s}T12:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
const fmtDay = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' });
const fmtDow = new Intl.DateTimeFormat('uk-UA', { weekday: 'short' });
const dd = (s) => `${String(day(s).getDate()).padStart(2, '0')}.${String(day(s).getMonth() + 1).padStart(2, '0')}`;
const num = (x, k = 1) => (x == null ? '–' : Number(x).toFixed(k).replace('.', ','));
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const nights = (n) => `${n} ${plural(n, 'ніч', 'ночі', 'ночей')}`;
const hm = (h) => { if (h == null) return '–'; const m = Math.round(h * 60); return `${Math.floor(m / 60)} год ${String(m % 60).padStart(2, '0')} хв`; };
const hmS = (h) => { if (h == null) return '–'; const m = Math.round(Math.abs(h) * 60); return m < 60 ? `${m} хв` : `${Math.floor(m / 60)} год${m % 60 ? ` ${m % 60} хв` : ''}`; };
// хвилини від 18:00 → «HH:MM»
const clock = (m) => { if (m == null) return '–'; const t = ((Math.round(m) + 1080) % 1440 + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const toMin18 = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return ((h * 60 + m - 1080) % 1440 + 1440) % 1440; };
const median = (a) => { const v = a.filter((x) => x != null && !Number.isNaN(+x)).map(Number).sort((x, y) => x - y); if (!v.length) return null; const i = v.length >> 1; return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2; };
const mean = (a) => { const v = a.filter((x) => x != null).map(Number); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);

const PH = [
  { key: 'deep', label: 'Глибокий', color: 'var(--deep)' },
  { key: 'core', label: 'Основний', color: 'var(--core)' },
  { key: 'rem', label: 'REM', color: 'var(--rem)' },
  { key: 'awake', label: 'Прокидання', color: 'var(--awake)' },
];
const TONES = [
  { key: 'good', label: 'Приємний', color: 'var(--sl-good)' },
  { key: 'neutral', label: 'Нейтральний', color: 'var(--sl-neutral)' },
  { key: 'strange', label: 'Дивний', color: 'var(--sl-strange)' },
  { key: 'anxious', label: 'Тривожний', color: 'var(--sl-anxious)' },
  { key: 'nightmare', label: 'Кошмар', color: 'var(--sl-nightmare)' },
];
const TONE = Object.fromEntries(TONES.map((t) => [t.key, t]));
const RECALL = { full: 'пам\'ятаю цілком', fragments: 'уривками', none: 'не пам\'ятаю' };

const ICON = {
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
};
const ico = (k, cls = '') => `<svg class="sl-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const tip = (html) => { S.tips.push(html); return `data-ti="${S.tips.length - 1}"`; };

// ---------- дані ----------

async function load() {
  if (loading) return;
  loading = true;
  try {
    if (MOCK) {
      D = prep(await fake());
    } else {
      const { data, error } = await sb.rpc('sleep_overview');
      if (error) throw error;
      D = prep(data);
      try { localStorage.setItem(CACHE, JSON.stringify({ data, at: new Date().toISOString() })); } catch { /* */ }
    }
    err = null;
  } catch (e) {
    err = e?.code === '42501' ? 'Немає доступу: увійди знову' : (e?.message || String(e));
  }
  loading = false;
  render();
}

function prep(raw) {
  const d = structuredClone(raw || {});
  d.nights ||= [];
  d.dreams ||= [];
  d.checkins ||= [];
  d.context ||= [];
  d.goal ||= { hours: 7.5, bedtime: '23:30', wake_time: '07:00' };
  d.goal.hours = Number(d.goal.hours);
  d.goal.bedtime = String(d.goal.bedtime || '23:30').slice(0, 5);
  d.goal.wake_time = String(d.goal.wake_time || '07:00').slice(0, 5);
  d.goal.bedMin = toMin18(d.goal.bedtime);
  d.goal.wakeMin = toMin18(d.goal.wake_time);
  for (const n of d.nights) for (const k of Object.keys(n)) if (typeof n[k] === 'string' && /^-?\d+(\.\d+)?$/.test(n[k])) n[k] = Number(n[k]);
  d.N = d.nights.filter((n) => n.kind === 'night').sort((a, b) => (a.night < b.night ? -1 : 1));
  d.naps = d.nights.filter((n) => n.kind === 'nap');
  d.by = new Map(d.N.map((n) => [n.night, n]));
  d.napBy = new Map(d.naps.map((n) => [n.night, n]));
  d.ctx = new Map(d.context.map((c) => [c.day, c]));
  d.morning = new Map(d.checkins.filter((c) => c.kind === 'morning').map((c) => [c.day, c]));
  d.today ||= iso(new Date());
  d.from ||= d.N[0]?.night || d.today;
  if (!S.night || !d.by.has(S.night)) S.night = d.N.at(-1)?.night || null;
  return d;
}

// особиста норма до цієї ночі: медіана попередніх ночей за 30 днів (сама ніч не входить)
function normBefore(night, key) {
  const from = addDays(night, -30);
  const v = D.N.filter((n) => n.night < night && n.night >= from).map((n) => n[key]).filter((x) => x != null);
  return v.length >= NORM_N ? { v: median(v), n: v.length } : { v: null, n: v.length };
}
function daysOf(range) {
  const start = range ? (addDays(D.today, -range + 1) > D.from ? addDays(D.today, -range + 1) : D.from) : D.from;
  const out = [];
  for (let s = start; s <= D.today; s = addDays(s, 1)) out.push(s);
  return out;
}
const dayName = (s) => (s === D.today ? 'Сьогодні' : s === addDays(D.today, -1) ? 'Вчора' : `${fmtDow.format(day(s))}, ${fmtDay.format(day(s))}`);

// готовність: прозора формула з трьох частин, без чорних скриньок
function readiness(n) {
  if (!n) return null;
  const goal = n.goal_h ?? D.goal.hours;
  const short = Math.max(0, goal - n.total_h);
  const sleep = Math.max(0, 40 - 10 * Math.ceil(short * 2 - 1e-9));
  const hN = normBefore(n.night, 'hrv'), pN = normBefore(n.night, 'avg_hr');
  const parts = [{ k: 'Сон проти цілі', got: sleep, max: 40, why: short > 0 ? `${hmS(short)} менше за ${hmS(goal)}: −10 за кожні 30 хв` : `не менше ${hmS(goal)}` }];
  if (hN.v != null && n.hrv != null) {
    const below = Math.max(0, (1 - n.hrv / hN.v) * 100);
    const got = Math.max(0, 30 - 10 * Math.floor(below / 10));
    parts.push({ k: 'HRV уночі', got, max: 30, why: below > 0 ? `${Math.round(n.hrv)} мс, на ${Math.round(below)}% нижче норми ${Math.round(hN.v)}: −10 за кожні повні 10%` : `${Math.round(n.hrv)} мс, не нижче норми ${Math.round(hN.v)}` });
  }
  if (pN.v != null && n.avg_hr != null) {
    const over = n.avg_hr - pN.v;
    const got = Math.max(0, 30 - 10 * Math.floor(Math.max(0, over) / 3));
    parts.push({ k: 'Пульс уві сні', got, max: 30, why: over > 0 ? `${num(n.avg_hr)}, вище норми ${num(pN.v)} на ${num(over)}: −10 за кожні повні 3 уд/хв` : `${Math.round(n.avg_hr)}, не вище норми ${Math.round(pN.v)}` });
  }
  const got = sum(parts.map((p) => p.got)), max = sum(parts.map((p) => p.max));
  const pct = Math.round((100 * got) / max);
  return { parts, got, max, pct, full: parts.length === 3, word: pct >= 80 ? 'Відновився' : pct >= 60 ? 'Середньо' : 'Береги себе сьогодні' };
}

// ранговий зв'язок (Спірмен): стійкий до викидів і нелінійності
function spearman(xs, ys) {
  const rank = (a) => { const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]); const r = Array(a.length); for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const rx = rank(xs), ry = rank(ys), mx = mean(rx), my = mean(ry);
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < rx.length; i++) { a += (rx[i] - mx) * (ry[i] - my); b += (rx[i] - mx) ** 2; c += (ry[i] - my) ** 2; }
  return b && c ? a / Math.sqrt(b * c) : null;
}

// ---------- вигляд ----------

function render() {
  if (!root) return;
  S.tips = [];
  const box = root.querySelector('.sl');
  if (!D) {
    box.innerHTML = err
      ? `<section class="card"><p class="empty">Не вдалось завантажити сон: ${esc(err)}</p></section>`
      : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  lastW = root.clientWidth;
  if (!D.N.length) {
    box.innerHTML = '<section class="card"><p class="empty">Ночей з годинника ще немає.</p></section>';
    return;
  }
  box.innerHTML = `
    ${err ? `<p class="sl-warn">Не вдалось оновити: ${esc(err)}. Показую збережене.</p>` : ''}
    <div class="sl-grid">
      ${nightCard()}
      ${weekCard()}
      ${trendCard()}
      ${rhythmCard()}
      ${mixCard()}
      ${recoveryCard()}
      ${dreamsCard()}
      ${corrCard()}
    </div>
    <p class="sl-foot">Сон з Apple Watch через Health Auto Export. Фази годинник оцінює за рухом і пульсом, це не лабораторія сну: дивись на тренд, а не на одну ніч. Ночі без даних не домальовуються. Це не медичний висновок.</p>`;
}

const W = (full) => {
  const w = root.clientWidth || 360;
  const two = w >= 760;
  return Math.max(260, Math.round((full || !two ? w : (w - 12) / 2) - 34));
};

function nightCard() {
  const n = D.by.get(S.night);
  const i = D.N.indexOf(n);
  const pend = D.status?.status === 'pending' && !D.by.has(D.today);
  const goal = n.goal_h ?? D.goal.hours;
  const diff = n.total_h - goal;
  const nap = D.napBy.get(n.night);
  const tile = (lbl, val, unit, key, better, extra = '') => {
    const nm = normBefore(n.night, key);
    let cmp = '<small class="m">норма ще формується</small>';
    if (nm.v != null && n[key] != null) {
      const dlt = n[key] - nm.v;
      const good = better === 'up' ? dlt >= 0 : dlt <= 0;
      const big = Math.abs(dlt) >= (key === 'efficiency' ? 2 : key === 'avg_hr' ? 2 : key === 'resp' ? 0.5 : nm.v * 0.08);
      cmp = `<small class="${big ? (good ? 'up' : 'down') : 'm'}">${big ? ico(dlt > 0 ? 'up' : 'down') : ''}норма ${num(nm.v, key === 'resp' ? 1 : 0)}</small>`;
    }
    return `<div class="sl-tile"><span class="lbl">${lbl}</span><b>${n[key] == null ? '–' : num(n[key], key === 'resp' ? 1 : 0)}<small>${unit}</small></b>${extra}${cmp}</div>`;
  };
  const late = n.late_min;
  return `<section class="card sl-night sl-half">
    <div class="sl-head"><h2>Ніч</h2>
      <div class="sl-nav">
        <button type="button" class="sl-back${i < D.N.length - 1 ? '' : ' is-off'}" data-nav="last"${i < D.N.length - 1 ? '' : ' disabled aria-hidden="true" tabindex="-1"'}>Остання</button>
        <span>${esc(dayName(n.night))}</span>
        <span class="navpair sm"><button type="button" data-nav="-1" ${i <= 0 ? 'disabled' : ''} aria-label="Попередня ніч">${ico('prev')}</button><button type="button" data-nav="1" ${i >= D.N.length - 1 ? 'disabled' : ''} aria-label="Наступна ніч">${ico('next')}</button></span>
      </div>
    </div>
    ${pend && i === D.N.length - 1 ? '<p class="sl-note">Сьогоднішня ніч ще не доїхала: поки iPhone заблокований, Health Auto Export не може її прочитати. Показую попередню.</p>' : ''}
    <div class="sl-big">
      <b>${hm(n.total_h)}</b>
      <span class="${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? `ціль ${hmS(goal)} виконано${diff >= 0.1 ? `, +${hmS(diff)}` : ''}` : `на ${hmS(-diff)} менше за ціль ${hmS(goal)}`}</span>
    </div>
    <p class="sl-times">Заснув <b>${esc(n.start_local)}</b>${late != null ? ` <span class="${late <= 0 ? 'up' : 'down'}">(${late <= 0 ? `вчасно, до ${esc(D.goal.bedtime)}` : `на ${hmS(late / 60)} пізніше ${esc(D.goal.bedtime)}`})</span>` : ''} · прокинувся <b>${esc(n.end_local)}</b></p>
    ${stageBar(n)}
    <div class="sl-tiles">
      ${tile('Пульс уві сні', '', ' уд/хв', 'avg_hr', 'down', n.min_hr != null ? `<small class="m">мін. ${Math.round(n.min_hr)}${n.min_hr_at ? ` о ${esc(n.min_hr_at)}` : ''}</small>` : '')}
      ${tile('HRV уночі', '', ' мс', 'hrv', 'up')}
      ${tile('Дихання', '', ' /хв', 'resp', 'down')}
      ${tile('Ефективність', '', '%', 'efficiency', 'up', `<small class="m">${hmS(n.awake_h)} прокидань</small>`)}
    </div>
    ${nap ? `<p class="sl-note">Того ж дня ще денний сон ${esc(nap.start_local)}–${esc(nap.end_local)}, ${hmS(nap.total_h)}.</p>` : ''}
    <p class="sl-m">${ico('info')} Гіпнограми (коли яка фаза) поки немає: експорт шле лише суми фаз за ніч. Окремого «в ліжку» годинник не пише, тому затримку засинання не видно; ефективність = сон у вікні від засинання до пробудження.</p>
  </section>`;
}

function stageBar(n) {
  const tot = PH.reduce((s, p) => s + (n[`${p.key}_h`] || 0), 0) || 1;
  return `<div class="sl-stage" role="img" aria-label="Фази сну">${PH.map((p) => {
    const h = n[`${p.key}_h`] || 0;
    return h > 0 ? `<i style="flex:${h};background:${p.color}" ${tip(`<b>${p.label}</b> ${hmS(h)} · ${Math.round((100 * h) / tot)}%`)}></i>` : '';
  }).join('')}</div>
  <div class="sl-legend">${PH.map((p) => `<span><i style="background:${p.color}"></i>${p.label} <b>${hmS(n[`${p.key}_h`] || 0)}</b>${p.key !== 'awake' ? ` <em>${Math.round(n[`${p.key}_pct`] || 0)}%</em>` : ''}</span>`).join('')}</div>`;
}

function weekCard() {
  const last7 = daysOf(7);
  const ns = last7.map((s) => D.by.get(s)).filter(Boolean);
  const goal = D.goal.hours;
  const obs = [];
  let advice;
  if (!ns.length) {
    obs.push('За останні 7 днів годинник не записав жодної ночі.');
    advice = 'Спершу дані: годинник на руці вночі і режим «Сон» увімкнений.';
  } else {
    const avg = mean(ns.map((n) => n.total_h));
    const debt = sum(ns.map((n) => goal - n.total_h));
    const onTime = ns.filter((n) => n.late_min != null && n.late_min <= 0).length;
    const best = ns.reduce((a, b) => (b.total_h > a.total_h ? b : a));
    const worst = ns.reduce((a, b) => (b.total_h < a.total_h ? b : a));
    const sd = ns.length >= 3 ? Math.sqrt(mean(ns.map((n) => (n.start_min - mean(ns.map((x) => x.start_min))) ** 2))) : null;
    const lateAvg = mean(ns.map((n) => n.start_min));
    obs.push(`${nights(ns.length)} з 7 записано, у середньому <b>${hm(avg)}</b> при цілі ${hmS(goal)}.`);
    obs.push(debt > 0.25 ? `Борг сну за тиждень <b>${hmS(debt)}</b>.` : 'Боргу сну за тиждень немає.');
    obs.push(`У ліжку вчасно, до ${esc(D.goal.bedtime)}: <b>${onTime} з ${ns.length}</b>; засинав у середньому о ${clock(lateAvg)}.`);
    if (ns.length >= 2) obs.push(`Найдовша ніч ${dd(best.night)} (${hmS(best.total_h)}), найкоротша ${dd(worst.night)} (${hmS(worst.total_h)}).`);
    if (sd != null) obs.push(`Відбій гуляв на ±${Math.round(sd)} хв${sd > 45 ? ': ритм рваний' : ''}.`);
    if (ns.length < 7) obs.push(`Без даних ${nights(7 - ns.length)}: годинник не записав.`);
    if (onTime < Math.ceil(ns.length / 2)) advice = `Одна дія на тиждень: у ліжку до ${esc(D.goal.bedtime)} хоча б 4 ночі з 7. Ноутбук закрити о ${esc(before(D.goal.bedtime, 90))}, телефон не в ліжко.`;
    else if (debt > 3) advice = 'Борг росте: двічі цього тижня лягай на 30 хв раніше, ніж зазвичай.';
    else if (sd != null && sd > 45) advice = 'Тримай відбій у межах ±30 хв, навіть на вихідних: регулярність важить не менше за тривалість.';
    else advice = 'Ритм тримається. Наступний крок за планом: зсунути відбій на 15 хв раніше.';
  }
  return `<section class="card sl-week sl-half"><h2>Огляд тижня</h2>
    <ul class="sl-obs">${obs.slice(0, 5).map((o) => `<li>${o}</li>`).join('')}</ul>
    <p class="sl-advice"><b>Порада:</b> ${advice}</p>
  </section>`;
}

function trendCard() {
  const ds = daysOf(S.range);
  const w = W(true), h = 190, l = 30, r = 10, t = 12, b = 22;
  const goal = D.goal.hours;
  const top = Math.max(9, ...ds.map((s) => { const n = D.by.get(s); return n ? n.total_h + n.awake_h : 0; }));
  const y = (v) => t + (h - t - b) * (1 - v / top);
  const step = (w - l - r) / ds.length;
  const bw = Math.max(2, Math.min(26, step - (step > 8 ? 3 : 1)));
  const grid = [0, 2, 4, 6, 8].filter((v) => v <= top).map((v) => `<line class="g" x1="${l}" x2="${w - r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const every = Math.ceil(ds.length / Math.max(2, Math.floor((w - l) / 46)));
  const bars = ds.map((s, i) => {
    const n = D.by.get(s);
    const x = l + i * step + (step - bw) / 2;
    const lab = (i % every === 0 && ds.length - 1 - i >= Math.ceil(every / 2)) || i === ds.length - 1 ? `<text class="ax" x="${x + bw / 2}" y="${h - 6}" text-anchor="middle">${dd(s)}</text>` : '';
    if (!n) return `${lab}<text class="nd" x="${x + bw / 2}" y="${y(0) - 3}" text-anchor="middle">·</text><rect class="hit" x="${l + i * step}" y="${t}" width="${step}" height="${h - t - b}" ${tip(`<b>${dd(s)}</b><br><span class="m">немає даних</span>`)}/>`;
    let acc = 0;
    const segs = PH.map((p) => {
      const v = n[`${p.key}_h`] || 0;
      if (!v) return '';
      const y1 = y(acc + v), y0 = y(acc);
      acc += v;
      return `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(0, y0 - y1 - 1)}" rx="${Math.min(3, bw / 3)}" fill="${p.color}"/>`;
    }).join('');
    return `${segs}${lab}<rect class="hit" x="${l + i * step}" y="${t}" width="${step}" height="${h - t - b}" ${tip(`<b>${dd(s)}</b> · ${hm(n.total_h)}<br>${esc(n.start_local)}–${esc(n.end_local)}<br>${PH.map((p) => `${p.label} ${hmS(n[`${p.key}_h`] || 0)}`).join('<br>')}${n.avg7_h != null ? `<br><span class="m">середнє 7 днів ${hmS(n.avg7_h)}</span>` : ''}`)}/>`;
  }).join('');
  const pts = ds.map((s, i) => { const n = D.by.get(s); return n?.avg7_h != null ? `${l + i * step + step / 2},${y(n.avg7_h)}` : null; }).filter(Boolean);
  const ns = ds.map((s) => D.by.get(s)).filter(Boolean);
  const last = D.N.at(-1);
  const debt7 = sum(daysOf(7).map((s) => D.by.get(s)).filter(Boolean).map((n) => goal - n.total_h));
  const onTime = ns.filter((n) => n.late_min <= 0).length;
  return `<section class="card sl-full">
    <div class="sl-head"><h2>Сон по ночах</h2>${seg()}</div>
    <div class="sl-kpis">
      <div><span class="lbl">Середнє</span><b>${hmS(mean(ns.map((n) => n.total_h)))}</b><small class="m">${nights(ns.length)} з ${ds.length}</small></div>
      <div><span class="lbl">Борг за 7 днів</span><b>${debt7 > 0 ? hmS(debt7) : '0'}</b><small class="m">проти ${hmS(goal)} щоночі</small></div>
      <div><span class="lbl">Регулярність</span><b>${last?.bed_sd7_min != null ? `±${Math.round(last.bed_sd7_min)} хв` : '–'}</b><small class="m">розкид відбою, 7 днів</small></div>
      <div><span class="lbl">Вчасно в ліжку</span><b>${onTime}/${ns.length}</b><small class="m">до ${esc(D.goal.bedtime)}</small></div>
    </div>
    <svg class="sl-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Сон по ночах з фазами">
      ${grid}${bars}
      <line class="goal" x1="${l}" x2="${w - r}" y1="${y(goal)}" y2="${y(goal)}"/>
      ${pts.length > 1 ? `<polyline class="avg" points="${pts.join(' ')}"/>` : ''}
    </svg>
    <div class="sl-legend">${PH.map((p) => `<span><i style="background:${p.color}"></i>${p.label}</span>`).join('')}<span><i class="ln"></i>середнє за 7 днів</span><span><i class="ln dash"></i>ціль</span></div>
  </section>`;
}

const seg = () => `<div class="seg sl-seg">${[7, 30, 0].map((r) => `<button type="button" data-range="${r}" class="${S.range === r ? 'on' : ''}">${r ? `${r} дн.` : 'Усе'}</button>`).join('')}</div>`;

function rhythmCard() {
  const ds = daysOf(S.range);
  const w = W(false), h = 220, l = 40, r = 8, t = 8, b = 22;
  const lo = 150, hi = 960; // 20:30 .. 10:00
  const y = (m) => t + (h - t - b) * ((Math.min(hi, Math.max(lo, m)) - lo) / (hi - lo));
  const step = (w - l - r) / ds.length;
  const bw = Math.max(2, Math.min(14, step - 2));
  const ticks = [240, 360, 480, 600, 720, 840].map((m) => `<line class="g" x1="${l}" x2="${w - r}" y1="${y(m)}" y2="${y(m)}"/><text class="ax" x="${l - 6}" y="${y(m) + 4}" text-anchor="end">${clock(m)}</text>`).join('');
  const band = `<rect class="band" x="${l}" y="${y(D.goal.bedMin)}" width="${w - l - r}" height="${y(D.goal.wakeMin) - y(D.goal.bedMin)}"/>`;
  const bars = ds.map((s, i) => {
    const n = D.by.get(s);
    const x = l + i * step + (step - bw) / 2;
    if (!n) return `<rect class="hit" x="${l + i * step}" y="${t}" width="${step}" height="${h - t - b}" ${tip(`<b>${dd(s)}</b><br><span class="m">немає даних</span>`)}/>`;
    const y0 = y(n.start_min), y1 = y(n.end_min);
    return `<rect class="sl-bar${n.late_min > 0 ? ' late' : ''}" x="${x}" y="${y0}" width="${bw}" height="${Math.max(2, y1 - y0)}" rx="${Math.min(4, bw / 2)}"/>
      <rect class="hit" x="${l + i * step}" y="${t}" width="${step}" height="${h - t - b}" ${tip(`<b>${dd(s)}</b><br>заснув ${esc(n.start_local)}, прокинувся ${esc(n.end_local)}${n.late_min > 0 ? `<br>на ${hmS(n.late_min / 60)} пізніше ${esc(D.goal.bedtime)}` : '<br>вчасно'}`)}/>`;
  }).join('');
  const every = Math.ceil(ds.length / Math.max(2, Math.floor((w - l) / 46)));
  const labs = ds.map((s, i) => (i % every === 0 || i === ds.length - 1 ? `<text class="ax" x="${l + i * step + step / 2}" y="${h - 6}" text-anchor="middle">${dd(s)}</text>` : '')).join('');
  const ns = ds.map((s) => D.by.get(s)).filter(Boolean);
  return `<section class="card sl-half">
    <h2>Ритм: коли засинав і вставав</h2>
    <p class="sl-sub">Смуга = ціль: у ліжку ${esc(D.goal.bedtime)}, підйом ${esc(D.goal.wake_time)}. Засинав у середньому о <b>${clock(mean(ns.map((n) => n.start_min)))}</b>, вставав о <b>${clock(mean(ns.map((n) => n.end_min)))}</b>.</p>
    <svg class="sl-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Час засинання і пробудження">${band}${ticks}${bars}${labs}</svg>
    <div class="sl-legend"><span><i style="background:var(--c-sleep)"></i>вчасно</span><span><i style="background:var(--awake)"></i>пізніше цілі</span><span><i class="bandi"></i>ціль</span></div>
  </section>`;
}

function donut(parts, label) {
  const tot = sum(parts.map((p) => p.v));
  const R = 38, C = 2 * Math.PI * R;
  let off = 0;
  const arcs = tot ? parts.filter((p) => p.v > 0).map((p) => {
    const len = (p.v / tot) * C;
    const gap = parts.filter((q) => q.v > 0).length > 1 ? Math.min(3, len / 3) : 0;
    const s = `<circle r="${R}" cx="50" cy="50" stroke="${p.color}" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" ${tip(`<b>${esc(p.label)}</b> ${p.txt ?? p.v} · ${Math.round((100 * p.v) / tot)}%`)}/>`;
    off += len;
    return s;
  }).join('') : '';
  return `<div class="sl-donut"><svg viewBox="0 0 100 100" role="img" aria-label="${esc(label)}"><circle class="bg" r="${R}" cx="50" cy="50"/>${arcs}</svg>
    <ul>${parts.map((p) => `<li><i style="background:${p.color}"></i>${esc(p.label)}<b>${tot ? `${Math.round((100 * p.v) / tot)}%` : '–'}</b></li>`).join('')}</ul></div>`;
}

function mixCard() {
  const ds = new Set(daysOf(S.range));
  const ns = D.N.filter((n) => ds.has(n.night));
  const stages = donut(PH.map((p) => ({ label: p.label, color: p.color, v: sum(ns.map((n) => n[`${p.key}_h`] || 0)), txt: hmS(sum(ns.map((n) => n[`${p.key}_h`] || 0))) })), 'Фази за період');
  const qs = D.checkins.filter((c) => c.sleep_quality != null && ds.has(c.day));
  const QB = [
    { label: '9-10 чудово', test: (q) => q >= 9, color: 'var(--sl-good)' },
    { label: '7-8 добре', test: (q) => q >= 7 && q < 9, color: 'var(--core)' },
    { label: '5-6 так собі', test: (q) => q >= 5 && q < 7, color: 'var(--sl-anxious)' },
    { label: '1-4 погано', test: (q) => q < 5, color: 'var(--sl-nightmare)' },
  ];
  const quality = qs.length
    ? donut(QB.map((b) => ({ label: b.label, color: b.color, v: qs.filter((c) => b.test(c.sleep_quality)).length, txt: nights(qs.filter((c) => b.test(c.sleep_quality)).length) })), 'Оцінки ночей')
    : '<p class="sl-empty">Своїх оцінок сну (1-10) ще немає. Ранковий чек-ін їх питає: «7 6 8», третя цифра і є сон.</p>';
  const dr = D.dreams.filter((x) => x.recall !== 'none');
  const tones = dr.length
    ? donut(TONES.map((t) => ({ label: t.label, color: t.color, v: dr.filter((x) => x.tone === t.key).length, txt: dr.filter((x) => x.tone === t.key).length })), 'Сни за тоном')
    : '<p class="sl-empty">Снів ще немає.</p>';
  return `<section class="card sl-half">
    <h2>Розподіл</h2>
    <div class="sl-mix">
      <div><h3>Фази, ${S.range ? `${S.range} дн.` : 'усе'}</h3>${stages}<p class="sl-m">Орієнтир для дорослих: глибокий 13-23%, REM 20-25%.</p></div>
      <div><h3>Як спалось (чек-іни)</h3>${quality}</div>
      <div><h3>Сни за тоном, усі</h3>${tones}</div>
    </div>
  </section>`;
}

function spark(key, label, unit, better) {
  const ds = daysOf(S.range);
  const w = Math.min(W(false), 520), h = 96, l = 28, r = 8, t = 8, b = 16;
  const vals = ds.map((s) => D.by.get(s)?.[key] ?? null);
  const real = vals.filter((v) => v != null);
  if (real.length < 2) return `<div class="sl-spark"><h3>${label}</h3><p class="sl-empty">Мало ночей.</p></div>`;
  const nm = median(D.N.slice(-30).map((n) => n[key]));
  const mn = Math.min(...real, nm) * 0.95, mx = Math.max(...real, nm) * 1.05;
  const y = (v) => t + (h - t - b) * (1 - (v - mn) / (mx - mn || 1));
  const step = (w - l - r) / Math.max(1, ds.length - 1);
  let path = '', pen = false;
  const dots = [];
  vals.forEach((v, i) => {
    if (v == null) { pen = false; return; }
    const x = l + i * step;
    path += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y(v).toFixed(1)} `;
    pen = true;
    dots.push(`<circle class="pt" cx="${x}" cy="${y(v)}" r="2.75"/><circle class="hit" cx="${x}" cy="${y(v)}" r="10" ${tip(`<b>${dd(ds[i])}</b> ${num(v, 0)} ${unit}<br><span class="m">норма ${num(nm, 0)}</span>`)}/>`);
  });
  const last = real.at(-1);
  const good = better === 'up' ? last >= nm : last <= nm;
  return `<div class="sl-spark"><h3>${label} <b class="${good ? 'up' : 'down'}">${num(last, 0)}</b><small>${unit}, норма ${num(nm, 0)}</small></h3>
    <svg class="sl-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">
      <line class="goal" x1="${l}" x2="${w - r}" y1="${y(nm)}" y2="${y(nm)}"/>
      <text class="ax" x="${l - 5}" y="${y(nm) + 4}" text-anchor="end">${num(nm, 0)}</text>
      <path class="ln" d="${path}"/>${dots.join('')}
    </svg></div>`;
}

function recoveryCard() {
  const n = D.by.get(S.night);
  const rd = readiness(n);
  // нейтральний прапорець: пульс уві сні тримається помітно вище своєї норми
  const recent = D.N.slice(-7);
  const base = median(D.N.slice(0, -7).slice(-30).map((x) => x.avg_hr));
  const highHr = base != null && D.N.length >= 14 ? recent.filter((x) => x.avg_hr != null && x.avg_hr - base >= 5).length : 0;
  return `<section class="card sl-half">
    <h2>Відновлення</h2>
    ${rd ? `<div class="sl-ready">
      <div class="sl-ring" style="--p:${rd.pct}"><svg viewBox="0 0 100 100"><circle class="bg" r="42" cx="50" cy="50"/><circle class="fg" r="42" cx="50" cy="50" stroke-dasharray="${(rd.pct / 100) * 263.9} 264"/></svg><span>${rd.pct}</span></div>
      <div><b>${esc(rd.word)}</b><p class="sl-sub">Готовність за ніч ${dd(n.night)}: ${rd.got} з ${rd.max} балів.${rd.full ? '' : ' HRV і пульс додадуться, коли буде 5 ночей для норми.'}</p></div>
    </div>
    <table class="sl-formula"><tbody>${rd.parts.map((p) => `<tr><td>${esc(p.k)}</td><td class="n">${p.got}/${p.max}</td><td class="m">${esc(p.why)}</td></tr>`).join('')}</tbody></table>` : ''}
    <div class="sl-sparks">${spark('hrv', 'HRV уночі', 'мс', 'up')}${spark('avg_hr', 'Пульс уві сні', 'уд/хв', 'down')}${spark('resp', 'Дихання', '/хв', 'down')}</div>
    ${highHr >= 5 ? `<p class="sl-flag">${ico('info')} ${highHr} з останніх 7 ночей пульс уві сні на 5+ уд/хв вище твоєї звичної норми. Буває від хвороби, алкоголю, пізньої їжі чи стресу; якщо тримається, варто обговорити з лікарем.</p>` : ''}
    <p class="sl-m">Температуру зап'ястя, кисень у крові й порушення дихання міряють не всі годинники (Apple Watch Series 8 і новіші, Ultra); без них цих рядків немає.</p>
  </section>`;
}

function dreamsCard() {
  const all = D.dreams;
  const tags = new Map();
  for (const x of all) for (const tg of [...(x.themes || []), ...(x.people || []).map((p) => `@${p}`)]) tags.set(tg, (tags.get(tg) || 0) + 1);
  const topTags = [...tags.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'uk')).slice(0, 10);
  const list = all.filter((x) => (!S.tone || x.tone === S.tone)
    && (!S.tag || (S.tag.startsWith('@') ? (x.people || []).includes(S.tag.slice(1)) : (x.themes || []).includes(S.tag))));
  // частота за 12 тижнів
  const weeks = [];
  const mon = (s) => { const d = day(s); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return iso(d); };
  for (let i = 11; i >= 0; i--) weeks.push(mon(addDays(D.today, -7 * i)));
  const wc = weeks.map((wk) => all.filter((x) => x.recall !== 'none' && mon(x.day) === wk).length);
  const wmax = Math.max(1, ...wc);
  const recent = all.filter((x) => x.day >= D.from);
  const withNight = all.filter((x) => D.by.has(x.day));
  return `<section class="card sl-half sl-dreams">
    <div class="sl-head"><h2>Сни</h2><span class="sl-count">${all.length} ${plural(all.length, 'запис', 'записи', 'записів')}</span></div>
    <p class="sl-sub">${withNight.length < MIN_N
      ? `Снів поруч із даними ночі: <b>${withNight.length}</b>. Щоб говорити про зв'язок снів із ночами, потрібно хоча б ${MIN_N}; поки це просто щоденник.`
      : `Снів поруч із даними ночі: ${withNight.length}.`}${recent.length ? ` З ${dd(D.from)} записано ${recent.length}.` : ''}</p>
    <div class="sl-weeks" role="img" aria-label="Сни по тижнях">${wc.map((c, i) => `<i style="height:${c ? 6 + (34 * c) / wmax : 2}px" class="${c ? '' : 'z'}" ${tip(`тиждень з ${dd(weeks[i])}: ${c} ${plural(c, 'сон', 'сни', 'снів')}`)}></i>`).join('')}</div>
    <div class="sl-chips">
      <button type="button" data-tone="" class="${!S.tone ? 'on' : ''}">Усі тони</button>
      ${TONES.filter((t) => all.some((x) => x.tone === t.key)).map((t) => `<button type="button" data-tone="${t.key}" class="${S.tone === t.key ? 'on' : ''}"><i style="background:${t.color}"></i>${t.label}</button>`).join('')}
    </div>
    ${topTags.length ? `<div class="sl-chips sl-tags">${topTags.map(([k, c]) => `<button type="button" data-tag="${esc(k)}" class="${S.tag === k ? 'on' : ''}">${esc(k.startsWith('@') ? k.slice(1) : k)}${c > 1 ? ` <em>${c}</em>` : ''}</button>`).join('')}</div>` : ''}
    <div class="sl-dlist">${list.length ? list.slice(0, 12).map(dreamItem).join('') : '<p class="sl-empty">За цим фільтром снів немає.</p>'}</div>
    <p class="sl-m">Сни записуються твоїми словами, без тлумачення символів. Записати: боту в Telegram чи в будь-якому чаті Claude «наснилось …», голосовим теж.</p>
  </section>`;
}

function dreamItem(x) {
  const t = TONE[x.tone];
  const n = D.by.get(x.day);
  return `<details class="sl-dream">
    <summary><span class="dt">${dd(x.day)}${day(x.day).getFullYear() !== day(D.today).getFullYear() ? `.${String(day(x.day).getFullYear()).slice(2)}` : ''}</span>
      <b>${esc(x.title || 'Сон')}</b>
      ${t ? `<span class="tone"><i style="background:${t.color}"></i>${t.label}</span>` : ''}${x.lucid ? '<span class="tone">усвідомлений</span>' : ''}</summary>
    ${x.summary ? `<p>${esc(x.summary)}</p>` : ''}
    ${x.body && x.body !== x.summary ? `<p class="body">${esc(x.body)}</p>` : ''}
    <p class="meta">${[...(x.themes || []).map((s) => `#${esc(s)}`), ...(x.people || []).map((p) => esc(p))].join(' · ')}${x.recall ? `${(x.themes || []).length || (x.people || []).length ? ' · ' : ''}${esc(RECALL[x.recall] || x.recall)}` : ''}</p>
    ${n ? `<p class="meta night">Ніч: ${hm(n.total_h)}, ${esc(n.start_local)}–${esc(n.end_local)}, REM ${Math.round(n.rem_pct)}%, глибокий ${Math.round(n.deep_pct)}%, прокидань ${hmS(n.awake_h)}${n.hrv != null ? `, HRV ${Math.round(n.hrv)}` : ''}</p>` : ''}
  </details>`;
}

// фактор дня D → ніч D+1 (night = D+1)
const FACTORS = [
  { k: 'caffeine', label: 'Кава за день', unit: 'мг', get: (c) => (c?.meals ? c.caffeine_mg ?? 0 : null) },
  { k: 'last_caf', label: 'Остання кава', unit: 'год', get: (c) => (c?.last_caffeine_min != null ? c.last_caffeine_min / 60 : null) },
  { k: 'last_meal', label: 'Остання їжа', unit: 'год', get: (c) => (c?.last_meal_min != null ? c.last_meal_min / 60 : null) },
  { k: 'eve_kcal', label: 'Ккал після 19:00', unit: 'ккал', get: (c) => (c?.meals ? c.evening_kcal ?? 0 : null) },
  { k: 'steps', label: 'Кроки', unit: '', get: (c) => c?.steps ?? null },
  { k: 'daylight', label: 'Денне світло', unit: 'хв', get: (c) => c?.daylight_min ?? null },
  { k: 'exercise', label: 'Хвилини вправ', unit: 'хв', get: (c) => c?.exercise_min ?? null },
  { k: 'workout', label: 'Тренування', unit: '', get: (c) => (c ? (c.workouts ? 1 : 0) : null) },
  { k: 'mac', label: 'Останній екран Mac', unit: '', get: (c) => c?.mac_last_min ?? null },
  { k: 'late', label: 'Пізній екран', unit: 'хв', get: (c) => c?.late_screen_min ?? null },
];
const TARGETS = [
  { k: 'total_h', label: 'тривалість' },
  { k: 'start_min', label: 'час засинання' },
  { k: 'deep_pct', label: 'частка глибокого' },
];

function corrCard() {
  const rows = FACTORS.map((f) => {
    const pairs = D.N.map((n) => ({ x: f.get(D.ctx.get(addDays(n.night, -1))), n })).filter((p) => p.x != null);
    const cells = TARGETS.map((t) => {
      const pp = pairs.filter((p) => p.n[t.k] != null);
      if (pp.length < MIN_N) return { n: pp.length };
      return { n: pp.length, r: spearman(pp.map((p) => p.x), pp.map((p) => p.n[t.k])) };
    });
    return { f, n: pairs.length, cells };
  });
  // сон → настрій і енергія того ранку
  const moodPairs = D.N.map((n) => ({ n, m: D.morning.get(n.night) })).filter((p) => p.m?.mood != null);
  const enPairs = D.N.map((n) => ({ n, m: D.morning.get(n.night) })).filter((p) => p.m?.energy != null);
  const word = (r) => { const a = Math.abs(r); const s = a < 0.2 ? 'майже немає' : a < 0.4 ? 'слабкий' : a < 0.6 ? 'помірний' : 'сильний'; return `${s}${a >= 0.2 ? (r > 0 ? ', ↑' : ', ↓') : ''}`; };
  const cell = (c) => (c.r == null
    ? `<td class="wait"><span class="bar"><i style="width:${Math.min(100, (100 * c.n) / MIN_N)}%"></i></span><small>${c.n}/${MIN_N}</small></td>`
    : `<td class="${Math.abs(c.r) >= 0.4 ? 'strong' : ''}" ${tip(`r = ${num(c.r, 2)}, n = ${c.n}`)}><b>${num(c.r, 2)}</b><small>${word(c.r)}</small></td>`);
  const moodCell = (pp, key) => (pp.length < MIN_N
    ? cell({ n: pp.length })
    : cell({ n: pp.length, r: spearman(pp.map((p) => p.n.total_h), pp.map((p) => p.m[key])) }));
  const maxN = Math.max(0, ...rows.map((r) => r.n));
  return `<section class="card sl-full sl-corr">
    <h2>Що впливає на сон</h2>
    <p class="sl-sub">${maxN < MIN_N
      ? `Зв'язки рахуються, коли є хоча б ${MIN_N} пар «день → ніч». Зараз максимум ${maxN}: до висновків ще ${MIN_N - maxN}+ ночей, якщо записувати їжу з часом і носити годинник уночі.`
      : 'Ранговий зв\'язок (Спірмен) дня з наступною ніччю: від −1 до 1. Це спостереження, не причина.'}</p>
    <div class="sl-tbl"><table>
      <thead><tr><th>День перед ніччю</th>${TARGETS.map((t) => `<th>${t.label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr><td>${r.f.label}</td>${r.cells.map(cell).join('')}</tr>`).join('')}
        <tr class="sep"><td>Сон → настрій зранку</td>${moodCell(moodPairs, 'mood')}<td colspan="2" class="m">чим довше спав, тим кращий настрій?</td></tr>
        <tr><td>Сон → енергія зранку</td>${moodCell(enPairs, 'energy')}<td colspan="2" class="m"></td></tr>
      </tbody></table></div>
    <p class="sl-m">Кава, їжа й екран рахуються лише за дні, коли вони записані; дні без записів не вважаються нулем. Алкоголю й стресу в даних поки немає.</p>
  </section>`;
}

// ---------- підказки й події ----------

function showTip(html, x, y) {
  if (!tipEl) return;
  tipEl.innerHTML = html;
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  tipEl.style.left = `${Math.max(8, left) / z}px`;
  tipEl.style.top = `${Math.max(8, top) / z}px`;
}
function hideTip() { if (tipEl) tipEl.hidden = true; }

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target;
    const nav = t.closest('[data-nav]');
    if (nav) {
      const i = D.N.findIndex((n) => n.night === S.night);
      const v = nav.dataset.nav;
      S.night = v === 'last' ? D.N.at(-1).night : D.N[Math.max(0, Math.min(D.N.length - 1, i + Number(v)))].night;
      render();
      return;
    }
    const rg = t.closest('[data-range]');
    if (rg) { S.range = Number(rg.dataset.range); savePrefs(); render(); return; }
    const tn = t.closest('[data-tone]');
    if (tn) { S.tone = tn.dataset.tone; render(); return; }
    const tg = t.closest('[data-tag]');
    if (tg) { S.tag = S.tag === tg.dataset.tag ? '' : tg.dataset.tag; render(); return; }
    // тап по стовпчику ночі відкриває цю ніч угорі (на телефоні замість наведення)
    const hit = t.closest('[data-ti]');
    if (hit && e.pointerType !== 'mouse') {
      showTip(S.tips[+hit.dataset.ti] || '', e.clientX, e.clientY);
      setTimeout(hideTip, 2500);
    }
  });
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest('[data-ti]');
    if (el && root.contains(el)) showTip(S.tips[+el.dataset.ti] || '', e.clientX, e.clientY);
    else hideTip();
  });
  root.addEventListener('pointerleave', hideTip);
  addEventListener('scroll', hideTip, { passive: true, capture: true });
  addEventListener('keydown', (e) => {
    if (root.hidden || root.closest('[hidden]') || !D || e.target.closest?.('input, textarea, select')) return;
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = D.N.findIndex((n) => n.night === S.night);
    const j = Math.max(0, Math.min(D.N.length - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)));
    if (j !== i) { S.night = D.N[j].night; render(); }
  });
  ro = new ResizeObserver(() => {
    const w = root.clientWidth;
    if (D && w && Math.abs(w - lastW) > 24) render();
  });
  ro.observe(root);
}

export async function show(opts) {
  sb = opts.sb;
  MOCK = opts.mock;
  fake = opts.fake;
  if (root !== opts.root) {
    root = opts.root;
    root.innerHTML = '<div class="sl"></div>';
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'sl-tip';
      tipEl.hidden = true;
      document.body.appendChild(tipEl);
    }
    bind();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.data) D = prep(c.data); } catch { /* */ }
    }
  }
  render();
  await load();
}

export function forget() {
  D = null;
  try { localStorage.removeItem(CACHE); } catch { /* */ }
}
