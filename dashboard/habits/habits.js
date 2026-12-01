// Розділ «Звички»: хороші й погані звички, які рахуються самі з даних LIFE (сон, кроки, екран, їжа, витрати, чек-іни).
// Дані: RPC habits_overview(), у демо: /demo/habits.json (tools/demo_habits.py).
// Клітинка: v true = звичка була (для поганої = спрацювала), false = не було, null = немає даних; p = ще рахується сьогодні;
// t = що саме (наприклад «заснув о 00:47»); s = звідки (auto / checkin / mark).

const CACHE = 'life.habits.v1';
const PREFS = 'life.habits.prefs';

let root, sb, MOCK, fake;
let D = null;
let err = null;
let loading = false;
let tipEl = null;
let ro = null;
let lastW = 0;
const S = { range: 30, day: null, sel: null, tips: [] };
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if ([14, 30, 0].includes(p.range)) S.range = p.range; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ range: S.range })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (s) => new Date(`${s}T12:00:00`);
const fmtDay = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' });
const fmtDow = new Intl.DateTimeFormat('uk-UA', { weekday: 'short' });
const fmtLong = new Intl.DateTimeFormat('uk-UA', { weekday: 'long', day: 'numeric', month: 'long' });
const dd = (s) => `${String(day(s).getDate()).padStart(2, '0')}.${String(day(s).getMonth() + 1).padStart(2, '0')}`;
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const days = (n) => `${n} ${plural(n, 'день', 'дні', 'днів')}`;

const SRC = { auto: 'з даних', checkin: 'з чек-іну', mark: 'відмітка вручну' };
const ICON = {
  yes: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  no: '<path d="M7 7l10 10M17 7L7 17"/>',
  wait: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>',
  none: '<path d="M7 12h10"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  fire: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.2 1-3.6 2.2-4.8.3 1.6 1.1 2.6 2.3 2.9C11 8.6 11.2 5.8 12 3z"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
};
const ico = (k, cls = '') => `<svg class="hab-i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

// ---------- дані ----------

async function load() {
  if (loading) return;
  loading = true;
  try {
    if (MOCK) {
      D = prep(await fake());
    } else {
      const { data, error } = await sb.rpc('habits_overview');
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
  d.days ||= [];
  d.habits ||= [];
  d.score ||= [];
  const n = d.days.length;
  d.today = d.today && d.days.includes(d.today) ? d.today : d.days[n - 1];
  d.ti = d.days.indexOf(d.today);
  for (const h of d.habits) {
    h.cells ||= [];
    while (h.cells.length < n) h.cells.push({});
    h.good = h.kind === 'good';
  }
  const byDay = new Map(d.score.map((s) => [s.d, s]));
  d.sc = d.days.map((x) => byDay.get(x) || { d: x, good: 0, bad: 0, score: 0, known: 0, pending: 0 });
  if (!S.day || !d.days.includes(S.day)) S.day = d.today;
  return d;
}

// стан клітинки: ok = хороша була, bad = хороша не була чи погана спрацювала, clean = погана не спрацювала (нейтрально, не зелене),
// wait = ще рахується, none = немає даних
function state(h, c) {
  if (c?.v == null) return c?.p ? 'wait' : 'none';
  if (!h.good) return c.v ? 'bad' : 'clean';
  return c.v ? 'ok' : 'bad';
}
function word(h, c) {
  if (c?.v == null) return c?.p ? 'Ще рахується' : 'Немає даних';
  if (h.good) return c.v ? 'Було' : 'Не було';
  return c.v ? 'Спрацювала' : 'Уникнув';
}
const dayName = (s) => (s === D.today ? 'Сьогодні' : s === D.days[D.ti - 1] ? 'Вчора' : `${fmtDow.format(day(s))}, ${fmtDay.format(day(s))}`);

// ---------- вигляд ----------

function render() {
  if (!root) return;
  S.tips = [];
  const box = root.querySelector('.hab');
  if (!D) {
    box.innerHTML = err
      ? `<section class="card"><p class="empty">Не вдалось завантажити звички: ${esc(err)}</p></section>`
      : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  if (!D.habits.length) {
    box.innerHTML = '<section class="card"><p class="empty">Звичок ще немає.</p></section>';
    return;
  }
  lastW = root.clientWidth;
  box.innerHTML = `
    ${err ? `<p class="hab-warn">Не вдалось оновити: ${esc(err)}. Показую збережене.</p>` : ''}
    <div class="hab-grid">
      ${heroCard()}
      ${scoreCard()}
      ${heatCard('good')}
      ${heatCard('bad')}
      ${rulesCard()}
    </div>
    <p class="hab-foot">Рахується саме з годинника, екрана Mac та iPhone, їжі, витрат і чек-інів з ${fmtDay.format(day(D.start || D.days[0]))}. Що не видно з даних, відмічай боту: «зробив зарядку», «вчора фастфуд не рахуй».</p>`;
  const hero = box.querySelector('.hab-hero'), sc = box.querySelector('.hab-scorecard');
  if (hero && sc && hero.offsetTop === sc.offsetTop) {
    sc.style.alignSelf = 'start';
    const gap = hero.offsetHeight - sc.offsetHeight;
    sc.style.alignSelf = '';
    if (gap > 16) sc.outerHTML = scoreCard(Math.min(gap, 320));
  }
}

function heroCard() {
  const i = D.days.indexOf(S.day);
  const goods = D.habits.filter((h) => h.good);
  const bads = D.habits.filter((h) => !h.good);
  const done = goods.filter((h) => h.cells[i]?.v === true).length;
  const hit = bads.filter((h) => h.cells[i]?.v === true).length;
  const wait = D.habits.filter((h) => state(h, h.cells[i]) === 'wait').length;
  const score = done - hit;
  const R = 34, C = 2 * Math.PI * R;
  const frac = goods.length ? done / goods.length : 0;
  const item = (h) => {
    const c = h.cells[i] || {};
    const st = state(h, c);
    const k = st === 'ok' || st === 'clean' ? 'yes' : st === 'bad' ? (h.good ? 'no' : 'warn') : st === 'wait' ? 'wait' : 'none';
    return `<button type="button" class="hab-it st-${st}" data-nohold data-k="${esc(h.key)}" data-i="${i}">
      <span class="hab-mk">${ico(k)}</span>
      <span class="hab-tx"><b>${esc(h.title)}</b><small>${esc(c.t || word(h, c))}</small></span>
    </button>`;
  };
  // що показати першим: спрацювали погані, потім зроблені хороші
  const sortedGood = [...goods].sort((a, b) => rank(a, i) - rank(b, i));
  const sortedBad = [...bads].sort((a, b) => rank(a, i) - rank(b, i));
  const best = [...D.habits].filter((h) => h.streak >= 2).sort((a, b) => (b.good - a.good) * 1000 + b.streak - a.streak)[0];
  const worst = [...bads].filter((h) => h.n7 >= 3 && h.pct7 >= 40).sort((a, b) => b.pct7 - a.pct7)[0];
  const isToday = S.day === D.today;
  return `<section class="card hab-hero hab-wide">
    <div class="row between hab-head">
      <h2>${isToday ? 'Сьогодні' : 'День'}</h2>
      <div class="hab-nav">
        <button type="button" class="hab-back${isToday ? ' is-off' : ''}" data-nav="today"${isToday ? ' disabled aria-hidden="true" tabindex="-1"' : ''}>До сьогодні</button>
        <span>${esc(dayName(S.day))}</span>
        <span class="navpair sm"><button type="button" data-nav="-1" aria-label="Попередній день" ${i <= 0 ? 'disabled' : ''}>${ico('prev')}</button><button type="button" data-nav="1" aria-label="Наступний день" ${i >= D.days.length - 1 ? 'disabled' : ''}>${ico('next')}</button></span>
      </div>
    </div>
    <div class="hab-sum">
      <div class="hab-ring">
        <svg viewBox="0 0 84 84" aria-hidden="true"><circle class="bg" cx="42" cy="42" r="${R}"/>
          <circle class="fg" cx="42" cy="42" r="${R}" stroke-dasharray="${(C * frac).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 42 42)"/></svg>
        <span>${done}<small>/${goods.length}</small></span>
      </div>
      <div class="hab-score">
        <span class="hab-big ${score > 0 ? 'pos' : score < 0 ? 'neg' : ''}">${signed(score)}</span>
        <span class="hab-lbl">бал дня</span>
        <span class="hab-line">${done} ${plural(done, 'хороша', 'хороші', 'хороших')} з ${goods.length}, ${hit} ${plural(hit, 'погана спрацювала', 'погані спрацювали', 'поганих спрацювало')}${wait ? `, ще ${wait} ${plural(wait, 'рахується', 'рахуються', 'рахуються')}` : ''}</span>
      </div>
    </div>
    ${isToday && (best || worst) ? `<div class="hab-insights">
      ${best ? `<span class="hab-ins ${best.good ? 'ok' : 'n'}">${ico('fire')}${best.good ? `${esc(best.title)}: ${days(best.streak)} поспіль` : `${days(best.streak)} без «${esc(best.title)}»`}</span>` : ''}
      ${worst ? `<span class="hab-ins bad">${ico('warn')}${esc(worst.title)}: ${Math.round(worst.pct7 * worst.n7 / 100)} з ${worst.n7} останніх днів</span>` : ''}
    </div>` : ''}
    <div class="hab-cols">
      <div><h3>Хороші</h3><div class="hab-list">${sortedGood.map(item).join('')}</div></div>
      <div><h3>Погані</h3><div class="hab-list">${sortedBad.map(item).join('')}</div></div>
    </div>
  </section>`;
}
function rank(h, i) {
  const st = state(h, h.cells[i]);
  if (h.good) return { ok: 0, wait: 1, bad: 2, none: 3 }[st];
  return { bad: 0, wait: 1, clean: 2, none: 3 }[st];
}

function visibleIdx() {
  const n = D.days.length;
  const k = S.range ? Math.min(S.range, n) : Math.min(n, 90);
  return Array.from({ length: k }, (_, j) => n - k + j);
}
function rangeSeg() {
  if (D.days.length <= 14) return '';
  return `<div class="seg hab-seg">${[14, 30, 0].filter((r) => !r || r < D.days.length || r === 14).map((r) => `<button type="button" data-range="${r}" class="${S.range === r ? 'on' : ''}">${r ? `${r} дн.` : 'Усе'}</button>`).join('')}</div>`;
}

function scoreCard(fill) {
  const idx = visibleIdx();
  const W = Math.max(280, Math.min(lastW - 34, lastW >= 760 ? Math.floor((lastW - 12) * 0.42) - 34 : lastW - 34));
  // на широкому екрані графік добирає висоту сусідньої картки «Сьогодні», щоб під ним не лишалось порожнечі (fill з render)
  const H = 190 + (fill || 0), L = 28, Rr = 6, T = 12, B = 24;
  const pts = idx.map((i) => D.sc[i]);
  const vals = pts.map((p) => p.score);
  let hi = Math.max(2, ...vals), lo = Math.min(-1, ...vals);
  const step = hi - lo > 8 ? 2 : 1;
  hi = Math.ceil(hi / step) * step; lo = Math.floor(lo / step) * step;
  const y = (v) => T + (hi - v) / (hi - lo) * (H - T - B);
  const bw = (W - L - Rr) / idx.length;
  const x = (j) => L + bw * j + bw / 2;
  let g = '';
  for (let v = lo; v <= hi; v += step) {
    g += `<line class="${v === 0 ? 'zero' : 'gl'}" x1="${L}" x2="${W - Rr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>
      <text class="ax" x="${L - 6}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${signed(v)}</text>`;
  }
  const lab = Math.max(1, Math.ceil(idx.length / Math.max(3, Math.floor((W - L) / 64))));
  let bars = '';
  pts.forEach((p, j) => {
    const v = p.score;
    const y0 = y(0), y1 = y(v);
    const top = Math.min(y0, y1), h = Math.max(Math.abs(y1 - y0), v === 0 ? 2 : 0);
    const cls = v > 0 ? 'pos' : v < 0 ? 'neg' : 'nil';
    const today = D.days[idx[j]] === D.today;
    const sel = D.days[idx[j]] === S.day;
    const ti = tip(`<b>${esc(dayName(p.d))}</b><br>бал ${signed(v)}: ${p.good} ${plural(p.good, 'хороша', 'хороші', 'хороших')}, ${p.bad} ${plural(p.bad, 'погана', 'погані', 'поганих')}${p.pending ? `<br><span class="m">ще рахується: ${p.pending}</span>` : ''}${p.known ? '' : '<br><span class="m">даних немає</span>'}`);
    bars += `<rect class="b ${cls}${today && p.pending ? ' part' : ''}${sel ? ' sel' : ''}" x="${(x(j) - bw * 0.34).toFixed(1)}" width="${Math.max(2, bw * 0.68).toFixed(1)}" y="${(v === 0 ? y0 - 1 : top).toFixed(1)}" height="${h.toFixed(1)}" rx="2"/>
      <rect class="hit" data-ti="${ti}" data-day="${esc(p.d)}" x="${(x(j) - bw / 2).toFixed(1)}" width="${bw.toFixed(1)}" y="${T}" height="${H - T - B}"/>`;
    if ((idx.length - 1 - j) % lab === 0) bars += `<text class="ax" x="${x(j).toFixed(1)}" y="${H - 6}" text-anchor="${j === pts.length - 1 ? 'end' : 'middle'}">${today ? 'сьогодні' : dd(p.d)}</text>`;
  });
  // середнє за 7 днів
  const avg = pts.map((_, j) => {
    const from = Math.max(0, idx[j] - 6);
    const w = D.sc.slice(from, idx[j] + 1).filter((s) => s.known);
    return w.length >= 3 ? w.reduce((a, s) => a + s.score, 0) / w.length : null;
  });
  let path = '';
  avg.forEach((v, j) => { if (v == null) return; path += `${path && avg[j - 1] != null ? 'L' : 'M'}${x(j).toFixed(1)},${y(v).toFixed(1)}`; });
  const known = pts.filter((p) => p.known);
  const mean = known.length ? known.reduce((a, p) => a + p.score, 0) / known.length : 0;
  const half = Math.floor(known.length / 2);
  const a1 = half ? known.slice(0, half).reduce((a, p) => a + p.score, 0) / half : 0;
  const a2 = known.length - half ? known.slice(half).reduce((a, p) => a + p.score, 0) / (known.length - half) : 0;
  const best = known.reduce((m, p) => (p.score > m.score ? p : m), known[0] || {});
  const worst = known.reduce((m, p) => (p.score < m.score ? p : m), known[0] || {});
  // сьогоднішній день, що ще рахується, серію не обриває
  let plusRun = 0;
  for (let j = D.sc.length - 1; j >= 0; j--) {
    const p = D.sc[j];
    if (D.days[j] === D.today && p.pending && p.score <= 0) continue;
    if (!p.known || p.score <= 0) break;
    plusRun++;
  }
  const trend = known.length >= 6 ? (a2 - a1 >= 0.5 ? 'up' : a2 - a1 <= -0.5 ? 'down' : 'flat') : null;
  return `<section class="card hab-scorecard">
    <div class="row between hab-head"><h2>Бал дня</h2>${rangeSeg()}</div>
    <p class="hab-sub">Хороші мінус погані. У середньому <b>${signed(Math.round(mean * 10) / 10).replace('.', ',')}</b> на день${trend ? `, <span class="${trend}">${trend === 'up' ? 'друга половина краща' : trend === 'down' ? 'друга половина гірша' : 'рівно'}</span>` : ''}.</p>
    <div class="hab-chart"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Бал дня по днях">${g}${bars}${path ? `<path class="avg" d="${path}"/>` : ''}</svg></div>
    <div class="hab-legend"><span><i class="pos"></i>краще</span><span><i class="neg"></i>гірше</span><span><i class="avg"></i>середнє за 7 днів</span></div>
    ${known.length >= 3 ? `<div class="hab-stats">
      <div><small>Днів у плюсі</small><b>${known.filter((p) => p.score > 0).length}<i> з ${known.length}</i></b></div>
      <div><small>Плюс поспіль зараз</small><b>${plusRun}<i> ${plural(plusRun, 'день', 'дні', 'днів')}</i></b></div>
      <div><small>Найкращий</small><b>${signed(best.score)}<i> ${esc(dd(best.d))}</i></b></div>
      <div><small>Найгірший</small><b>${signed(worst.score)}<i> ${esc(dd(worst.d))}</i></b></div>
    </div>` : ''}
  </section>`;
}

function heatCard(kind) {
  const idx = visibleIdx();
  const list = D.habits.filter((h) => (kind === 'good') === h.good);
  if (!list.length) return '';
  const n = D.days.length;
  const head = idx.map((i) => {
    const s = D.days[i];
    const mon = day(s).getDay() === 1 && n - 1 - i >= 3;
    const t = s === D.today;
    return `<span class="${mon ? 'mon' : ''}${t ? ' now' : ''}">${t ? 'сьог.' : (idx.length <= 14 ? (n - 1 - i) % 4 === 0 : mon) ? dd(s) : ''}</span>`;
  }).join('');
  const rows = list.map((h) => {
    const cells = idx.map((i) => {
      const c = h.cells[i] || {};
      const st = state(h, c);
      const sel = S.sel && S.sel.k === h.key && S.sel.i === i;
      const ti = tip(`<b>${esc(h.title)}</b>, ${esc(dayName(D.days[i]).toLowerCase())}<br>${esc(word(h, c))}${c.t ? `: ${esc(c.t)}` : ''}${c.s ? `<br><span class="m">${esc(SRC[c.s] || c.s)}</span>` : ''}`);
      return `<button type="button" class="hab-c st-${st}${D.days[i] === D.today ? ' now' : ''}${sel ? ' sel' : ''}" data-k="${esc(h.key)}" data-i="${i}" data-ti="${ti}" aria-label="${esc(`${h.title}, ${dayName(D.days[i])}: ${word(h, c)}`)}"></button>`;
    }).join('');
    const c7 = h.n7 ? Math.round((h.pct7 || 0) * h.n7 / 100) : 0;
    const okPct = h.pct30 == null ? null : h.good ? h.pct30 : 100 - h.pct30;
    const detail = S.sel && S.sel.k === h.key ? detailBox(h, S.sel.i) : '';
    return `<div class="hab-row">
      <div class="hab-name">
        <b>${esc(h.title)}${h.source === 'manual' ? '<em>вручну</em>' : ''}</b>
        <span class="hab-meta">${h.streak ? `<span class="hab-streak">${ico('fire')}${h.streak}</span>` : ''}${h.best ? `найкраща серія ${h.best}` : 'серії ще не було'}</span>
      </div>
      <div class="hab-cells" style="--n:${idx.length}">${cells}</div>
      <div class="hab-pct" title="${h.good ? 'скільки днів звичка була' : 'скільки днів спрацювала'} з тих, де є дані">
        ${h.n7 ? `<b class="${h.good ? (c7 / h.n7 >= 0.5 ? 'ok' : 'bad') : (c7 / h.n7 <= 0.3 ? 'n' : 'bad')}">${c7}/${h.n7}</b><small>за 7 дн.</small>` : '<b class="m">–</b><small>немає даних</small>'}
        ${okPct != null ? `<span class="hab-bar" aria-hidden="true"><i style="width:${okPct}%"></i></span>` : ''}
      </div>
      ${detail}
    </div>`;
  }).join('');
  return `<section class="card hab-heat hab-full hab-${kind}">
    <div class="row between hab-head"><h2>${kind === 'good' ? 'Хороші звички' : 'Погані звички'}</h2>${rangeSeg()}</div>
    <p class="hab-sub">${kind === 'good'
      ? 'Зелене: звичка була. Червоне: не було. Сіре: даних немає. Число біля назви: серія днів поспіль.'
      : 'Червоне: погана звичка спрацювала. Темно-сіре: уникнув. Світле: даних немає. Серія: днів поспіль без неї.'}</p>
    <div class="hab-tbl">
      <div class="hab-row hab-hdr"><div class="hab-name"></div><div class="hab-cells hab-days" style="--n:${idx.length}">${head}</div><div class="hab-pct"></div></div>
      ${rows}
    </div>
  </section>`;
}

function detailBox(h, i) {
  const c = h.cells[i] || {};
  const st = state(h, c);
  return `<div class="hab-detail st-${st}">
    <span class="hab-mk">${ico(st === 'ok' || st === 'clean' ? 'yes' : st === 'bad' ? (h.good ? 'no' : 'warn') : st === 'wait' ? 'wait' : 'none')}</span>
    <div><b>${esc(fmtLong.format(day(D.days[i])))}: ${esc(word(h, c).toLowerCase())}</b>
      <span>${esc(c.t || (c.v == null ? 'за цей день немає потрібних даних' : ''))}${c.s ? ` · ${esc(SRC[c.s] || c.s)}` : ''}</span>
      ${h.note ? `<span class="m">${esc(h.note)}</span>` : ''}</div>
    <button type="button" class="hab-open" data-nohold data-open="${i}">Весь день</button>
    <button type="button" class="hab-x" data-close aria-label="Закрити">${ico('no')}</button>
  </div>`;
}

function rulesCard() {
  const row = (h) => `<li><b>${esc(h.title)}</b><span>${esc(h.note || ruleText(h))}</span></li>`;
  return `<section class="card hab-rules hab-full">
    <details>
      <summary><h2>Як рахується</h2><span class="hab-sub">${D.habits.length} ${plural(D.habits.length, 'звичка', 'звички', 'звичок')}, пороги можна змінити в базі без коду</span></summary>
      <div class="hab-rcols">
        <ul>${D.habits.filter((h) => h.good).map(row).join('')}</ul>
        <ul>${D.habits.filter((h) => !h.good).map(row).join('')}</ul>
      </div>
    </details>
  </section>`;
}
function ruleText(h) {
  const r = h.rule || {};
  switch (r.type) {
    case 'wake_before': return `Прокинувся до ${r.at}.`;
    case 'wake_after': return `Прокинувся після ${r.at}.`;
    case 'bed_before': return `Заснув до ${r.at}.`;
    case 'bed_after': return `Заснув після ${r.at}.`;
    case 'steps': return `Від ${r.min} кроків за день.`;
    case 'exercise': return `Від ${r.min} хвилин вправ з годинника.`;
    default: return '';
  }
}

// ---------- підказки й події ----------

function tip(html) { S.tips.push(html); return S.tips.length - 1; }
function showTip(html, x, y) {
  if (!tipEl) return;
  tipEl.innerHTML = html;
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  // на великому моніторі сторінка в zoom: координати миші екранні, style.left ні
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  tipEl.style.left = `${Math.max(8, left) / z}px`;
  tipEl.style.top = `${Math.max(8, top) / z}px`;
}
const hideTip = () => { if (tipEl) tipEl.hidden = true; };

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target;
    const nav = t.closest('[data-nav]');
    if (nav) {
      const i = D.days.indexOf(S.day);
      S.day = nav.dataset.nav === 'today' ? D.today : D.days[Math.max(0, Math.min(D.days.length - 1, i + Number(nav.dataset.nav)))];
      render();
      return;
    }
    const rg = t.closest('[data-range]');
    if (rg) { S.range = Number(rg.dataset.range); savePrefs(); render(); return; }
    if (t.closest('[data-close]')) { S.sel = null; render(); return; }
    const op = t.closest('[data-open]');
    if (op) {
      S.day = D.days[Number(op.dataset.open)];
      S.sel = null;
      render();
      root.querySelector('.hab-hero')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const bar = t.closest('rect.hit[data-day]');
    if (bar) { S.day = bar.dataset.day; render(); return; }
    const cell = t.closest('[data-k][data-i]');
    if (cell) {
      const k = cell.dataset.k, i = Number(cell.dataset.i);
      if (cell.classList.contains('hab-it')) {
        // тап по звичці в «Сьогодні» відкриває її рядок у теплокарті
        S.sel = { k, i };
        if (!visibleIdx().includes(i)) S.range = 0;
        render();
        root.querySelector('.hab-detail')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      S.sel = S.sel && S.sel.k === k && S.sel.i === i ? null : { k, i };
      hideTip();
      render();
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
    root.innerHTML = '<div class="hab"></div>';
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'hab-tip';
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
