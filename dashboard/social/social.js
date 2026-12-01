// LIFE «Соцмережі»: TikTok, YouTube, Instagram і сайт в одному місці.
// Контент-план окремим розділом «Контент» (content/content.js), тут лише посилання на нього.
// «давай не чекати, перекинь у дашборд те, що зібрали» (TikTok і YouTube через офіційні API, контент-план з Todoist «Контент»).
// Дані: RPC social_overview():
// accounts (профіль платформи), daily (день: перегляди, підписники), posts (кожне відео з метриками).
// Синхронізує edge function social (cron life-social-sync 04:20 і 16:20 UTC).
// Демо: /demo/social.json (tools/demo_social.py).

const CACHE = 'life.social.v1';
const PREFS = 'life.social.prefs';
const DAY = 864e5;

let root, sb, MOCK, fake;
let D = null;
let err = null;
const S = { range: 30, metric: 'views', pf: '', sort: 'views', top: 12 };
try { Object.assign(S, JSON.parse(localStorage.getItem(PREFS) || '{}')); S.top = 12; if (![30, 90, 365].includes(S.range)) S.range = 30; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ range: S.range, metric: S.metric, pf: S.pf, sort: S.sort })); } catch { /* */ } };

const PF = {
  tiktok: { t: 'TikTok', c: 'var(--so-tt)', url: (h) => `https://www.tiktok.com/@${h}` },
  youtube: { t: 'YouTube', c: 'var(--so-yt)', url: (h) => `https://www.youtube.com/${h}` },
  instagram: { t: 'Instagram', c: 'var(--so-ig)', url: (h) => `https://www.instagram.com/${h}` },
  site: { t: 'Сайт', c: 'var(--so-site)', url: (h) => (/^https?:\/\//.test(h) ? h : `https://${h}`) },
};
const PF_ORDER = ['tiktok', 'youtube', 'instagram', 'site'];
const RANGES = [[30, '30 днів'], [90, '90 днів'], [365, 'Рік']];

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:|tel:|#)/i.test(s) ? s : '#'; };
const MON_FULL = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const num = (n) => (n == null ? '·' : Math.round(n).toLocaleString('uk-UA'));
function short(n) {
  if (n == null) return '·';
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',')} млн`;
  if (a >= 1e4) return `${Math.round(n / 1e3)} тис.`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1).replace('.', ',')} тис.`;
  return String(Math.round(n));
}
const signed = (n) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0');
const pct = (x) => `${(Math.round(x * 1000) / 10).toString().replace('.', ',')}%`;
const dk = (d) => Math.floor(Date.parse(`${d}T00:00:00Z`) / DAY);
const kyivDay = (iso) => Math.floor(Date.parse(new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' })) / DAY);
const dd = (d) => { const x = new Date(d * DAY); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]}`; };
const ddy = (d) => { const x = new Date(d * DAY); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const mm = (d) => { const x = new Date(d * DAY); return `${MON[x.getUTCMonth()]} ${String(x.getUTCFullYear()).slice(2)}`; };
const mmss = (s) => { s = Math.round(s); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s} с`; };
const ago = (n) => (n <= 0 ? 'сьогодні' : n === 1 ? 'вчора' : `${n} ${plural(n, 'день', 'дні', 'днів')} тому`);
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

const SVG = {
  tiktok: '<path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5M14 4c.4 2.4 2 4 4.5 4.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  youtube: '<rect x="3" y="6" width="18" height="12" rx="3.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.5 9.6v4.8l4-2.4z" fill="currentColor"/>',
  instagram: '<rect x="4" y="4" width="16" height="16" rx="4.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16.8" cy="7.2" r="1" fill="currentColor"/>',
  site: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.4 5.3 3.4 8.5s-1 6.1-3.4 8.5c-2.4-2.4-3.4-5.3-3.4-8.5s1-6.1 3.4-8.5z" fill="none" stroke="currentColor" stroke-width="1.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  heart: '<path d="M12 19.5s-7.5-4.4-7.5-9.6A4.1 4.1 0 0 1 12 7.5a4.1 4.1 0 0 1 7.5 2.4c0 5.2-7.5 9.6-7.5 9.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  chat: '<path d="M5 17.5V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  play: '<path d="M8.5 6.5v11l9-5.5z" fill="currentColor"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[k]}</svg>`;

// ---------- дані ----------
function prep(raw) {
  const today = MOCK && !raw.now ? kyivDay(new Date().toISOString()) : kyivDay(raw.now || new Date().toISOString());
  const acc = Object.fromEntries((raw.accounts || []).map((a) => [a.platform, a]));
  const daily = {};
  for (const r of raw.daily || []) (daily[r.platform] ||= []).push({ ...r, d: dk(r.day) });
  for (const k in daily) daily[k].sort((a, b) => a.d - b.d);
  const posts = (raw.posts || []).filter((p) => p.posted_at && (p.platform !== 'youtube' || !p.privacy || p.privacy === 'public')).map((p) => {
    const d = kyivDay(p.posted_at);
    const eng = p.views ? ((p.likes || 0) + (p.comments || 0) + (p.shares || 0)) / p.views : null;
    const isShort = p.platform === 'youtube' && (p.kind === 'short' || (p.duration_s || 0) <= 180);
    return { ...p, d, eng, isShort, ret: p.avg_watch_s && p.duration_s ? Math.min(1, p.avg_watch_s / p.duration_s) : null };
  }).filter((p) => p.d <= today);
  const first = Math.min(...Object.values(daily).flat().map((r) => r.d), ...posts.map((p) => p.d), today);
  return { today, first, acc, daily, posts, sync: raw.accounts?.map((a) => a.updated_at).sort().pop() };
}

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('social_overview');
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

// підписники платформи на день (останнє відоме значення не пізніше дня)
function followersAt(pf, d) {
  const rows = D.daily[pf] || [];
  let v = null;
  for (const r of rows) { if (r.d > d) break; if (r.followers != null) v = r.followers; }
  return v;
}
function sumRange(pf, from, to, key) {
  let s = 0, n = 0;
  for (const r of D.daily[pf] || []) if (r.d >= from && r.d <= to && r[key] != null) { s += +r[key]; n++; }
  return n ? s : null;
}
function rangeOf(len) {
  const to = D.today;
  const from = Math.max(D.first, to - len + 1);
  return { from, to, len: to - from + 1 };
}
const livePf = () => PF_ORDER.filter((k) => D.acc[k]?.followers != null || (D.daily[k] || []).some((r) => r.views != null));

// ---------- верх: платформи ----------
function hero() {
  const live = livePf();
  const { from, to, len } = rangeOf(S.range);
  const total = live.reduce((s, k) => s + (D.acc[k]?.followers || 0), 0);
  const delta = live.reduce((s, k) => { const a = followersAt(k, from - 1), b = followersAt(k, to); return a != null && b != null ? s + b - a : s; }, 0);
  const views = live.reduce((s, k) => s + (sumRange(k, from, to, 'views') || 0), 0);
  const prevViews = live.reduce((s, k) => s + (sumRange(k, from - len, from - 1, 'views') || 0), 0);
  const last = D.posts.reduce((m, p) => Math.max(m, p.d), -Infinity);
  const inRange = D.posts.filter((p) => p.d >= from && p.d <= to).length;
  const quiet = Number.isFinite(last) ? D.today - last : null;
  const vChg = prevViews ? views / prevViews - 1 : null;
  const tiles = [
    `<div class="so-kpi"><span class="so-k">Підписників разом</span><b>${num(total)}</b><span class="so-sub ${delta < 0 ? 'neg' : delta > 0 ? 'pos' : ''}">${signed(delta)} за ${len} дн.</span></div>`,
    `<div class="so-kpi"><span class="so-k">Переглядів за ${len} дн.</span><b>${short(views)}</b><span class="so-sub ${vChg == null ? '' : vChg < -0.1 ? 'neg' : vChg > 0.1 ? 'pos' : ''}">${vChg == null ? 'TikTok і YouTube' : `${vChg >= 0 ? '+' : '−'}${pct(Math.abs(vChg))} до попередніх ${len} дн.`}</span></div>`,
    `<div class="so-kpi"><span class="so-k">Відео за ${len} дн.</span><b>${inRange}</b><span class="so-sub">${quiet == null ? 'ще жодного' : `останнє ${ago(quiet)}`}</span></div>`,
  ];
  const cards = PF_ORDER.map((k) => pfCard(k, from, to, len)).join('');
  return `<section class="so-hero so-full">
    <div class="so-kpis">${tiles.join('')}</div>
    ${quiet != null && quiet > 21 ? `<p class="so-alarm">Нових відео немає ${quiet} ${plural(quiet, 'день', 'дні', 'днів')}: з ${ddy(last)}. Охоплення тримається на старих роликах.</p>` : ''}
    <div class="so-pfs">${cards}</div>
  </section>`;
}

function pfCard(k, from, to, len) {
  const a = D.acc[k], p = PF[k];
  const head = `<div class="so-pf-h"><span class="so-pf-ic" style="--pc:${p.c}">${ic(k)}</span><span class="so-pf-t">${p.t}</span>${a?.handle ? `<a class="so-pf-handle" href="${esc(safeUrl(p.url(a.handle)))}" target="_blank" rel="noopener noreferrer">${esc(a.handle)}</a>` : ''}</div>`;
  if (k === 'instagram' && a?.followers == null) return `<div class="so-pf is-off">${head}<p class="so-pf-none">Ще не підключено: чекає системного користувача Meta.</p></div>`;
  if (k === 'site') {
    const rows = (D.daily.site || []).filter((r) => r.views != null);
    if (!rows.length) return `<div class="so-pf is-off">${head}<p class="so-pf-none">Google Analytics ще не віддає даних, Clarity за минулу добу без сеансів.</p></div>`;
    const v = sumRange('site', from, to, 'views'), u = sumRange('site', from, to, 'reach');
    return `<div class="so-pf">${head}<div class="so-pf-big"><b>${short(v)}</b><span>переглядів сторінок</span></div><p class="so-pf-row">${short(u)} відвідувачів за ${len} дн.</p></div>`;
  }
  if (!a) return `<div class="so-pf is-off">${head}<p class="so-pf-none">Ще не підключено.</p></div>`;
  const f0 = followersAt(k, from - 1), f1 = followersAt(k, to);
  const dlt = f0 != null && f1 != null ? f1 - f0 : null;
  const views = sumRange(k, from, to, 'views');
  const watch = k === 'youtube' ? sumRange(k, from, to, 'watch_min') : null;
  const extra = k === 'tiktok'
    ? `${short(a.data?.likes)} вподобань і ${short(a.data?.total_views)} переглядів за весь час`
    : `${short(a.data?.views)} переглядів за весь час${watch ? `, ${num(watch / 60)} год перегляду за ${len} дн.` : ''}`;
  return `<div class="so-pf" style="--pc:${p.c}">${head}
    <div class="so-pf-big"><b>${num(a.followers)}</b><span>${plural(a.followers || 0, 'підписник', 'підписники', 'підписників')}</span><em class="${dlt < 0 ? 'neg' : dlt > 0 ? 'pos' : ''}">${dlt == null ? '' : signed(dlt)}</em></div>
    <p class="so-pf-row">${short(views)} переглядів за ${len} дн.</p>
    <p class="so-pf-row muted">${extra}</p>
  </div>`;
}

// ---------- динаміка ----------
function buckets(from, to) {
  const len = to - from + 1;
  const step = len <= 120 ? 'day' : len <= 500 ? 'week' : 'month';
  const out = [];
  if (step === 'day') for (let d = from; d <= to; d++) out.push({ a: d, b: d });
  else if (step === 'week') { let a = from; while (a <= to) { out.push({ a, b: Math.min(to, a + 6) }); a += 7; } }
  else {
    let x = new Date(from * DAY); x = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1) / DAY;
    while (x <= to) { const n = new Date(x * DAY); const nx = Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 1) / DAY; out.push({ a: Math.max(from, x), b: Math.min(to, nx - 1), m: x }); x = nx; }
  }
  return { step, out };
}
function chart() {
  const { from, to } = rangeOf(S.range);
  const live = livePf().filter((k) => k !== 'site');
  const { step, out } = buckets(from, to);
  const vals = out.map((b) => {
    const row = {};
    for (const k of live) {
      if (S.metric === 'views') row[k] = sumRange(k, b.a, b.b, 'views') || 0;
      else { const a = followersAt(k, b.a - 1), z = followersAt(k, b.b); row[k] = a != null && z != null ? z - a : 0; }
    }
    return row;
  });
  const pos = vals.map((r) => live.reduce((s, k) => s + Math.max(0, r[k]), 0));
  const neg = vals.map((r) => live.reduce((s, k) => s + Math.min(0, r[k]), 0));
  const hi = Math.max(1, ...pos), lo = Math.min(0, ...neg);
  const W = 720, H = 190, pad = 4, n = out.length, bw = (W - pad * 2) / n, gap = n > 60 ? 0.5 : 2;
  const y = (v) => pad + (hi - v) / (hi - lo) * (H - pad * 2);
  const bars = vals.map((r, i) => {
    let up = 0, dn = 0;
    const x = pad + i * bw + gap / 2, w = Math.max(1, bw - gap);
    return `<g data-i="${i}">${live.map((k) => {
      const v = r[k];
      if (!v) return '';
      if (v > 0) { const r0 = y(up + v), r1 = y(up); up += v; return `<rect x="${x.toFixed(1)}" y="${r0.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0.8, r1 - r0).toFixed(1)}" fill="${PF[k].c}"/>`; }
      const r0 = y(dn), r1 = y(dn + v); dn += v; return `<rect x="${x.toFixed(1)}" y="${r0.toFixed(1)}" width="${w.toFixed(1)}" height="${Math.max(0.8, r1 - r0).toFixed(1)}" fill="${PF[k].c}" opacity="0.55"/>`;
    }).join('')}<rect class="so-hit" x="${(pad + i * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}"/></g>`;
  }).join('');
  const zero = lo < 0 ? `<line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="so-zero"/>` : '';
  // підписи осі X: до 6 рівномірно
  const ticks = [];
  const every = Math.max(1, Math.ceil(n / 6));
  for (let i = 0; i < n; i += every) ticks.push(`<span style="left:${((i + 0.5) / n * 100).toFixed(2)}%">${step === 'month' ? mm(out[i].m ?? out[i].a) : dd(out[i].a)}</span>`);
  const total = live.reduce((s, k) => s + vals.reduce((t, r) => t + r[k], 0), 0);
  const label = S.metric === 'views' ? 'переглядів' : 'нових підписників';
  D._chart = { out, vals, live, step };
  return `<section class="card so-chart so-full">
    <div class="so-h"><h2>Динаміка</h2>
      <div class="so-seg">${[['views', 'Перегляди'], ['subs', 'Підписники']].map(([k, t]) => `<button type="button" data-metric="${k}" class="${S.metric === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="so-seg">${RANGES.map(([k, t]) => `<button type="button" data-range="${k}" class="${S.range === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    </div>
    <p class="so-read" aria-live="polite">${S.metric === 'views' ? short(total) : signed(total)} ${label} · ${step === 'day' ? 'по днях' : step === 'week' ? 'по тижнях' : 'по місяцях'}</p>
    <div class="so-plot"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label}">${zero}${bars}</svg><div class="so-ax">${ticks.join('')}</div></div>
    <div class="so-legend">${live.map((k) => `<span><i style="background:${PF[k].c}"></i>${PF[k].t}</span>`).join('')}${S.metric === 'subs' ? '<span class="muted">блідіше = відписки переважили</span>' : ''}</div>
  </section>`;
}
function readout(i) {
  const c = D._chart; if (!c) return;
  const b = c.out[i], r = c.vals[i];
  const when = c.step === 'day' ? dd(b.a) : c.step === 'week' ? `${dd(b.a)} – ${dd(b.b)}` : mm(b.m ?? b.a);
  const parts = c.live.map((k) => `${PF[k].t} ${S.metric === 'views' ? num(r[k]) : signed(r[k])}`);
  const el = root.querySelector('.so-read');
  if (el) el.innerHTML = `<b>${when}</b> · ${parts.join(' · ')}`;
}

// ---------- відео ----------
function topVideos() {
  let list = D.posts;
  if (S.pf === 'tiktok') list = list.filter((p) => p.platform === 'tiktok');
  if (S.pf === 'shorts') list = list.filter((p) => p.platform === 'youtube' && p.isShort);
  if (S.pf === 'long') list = list.filter((p) => p.platform === 'youtube' && !p.isShort);
  const key = { views: (p) => p.views || 0, likes: (p) => p.likes || 0, eng: (p) => (p.views >= 300 ? p.eng || 0 : -1), new: (p) => p.d, follows: (p) => p.follows ?? -1 }[S.sort] || ((p) => p.views || 0);
  list = [...list].sort((a, b) => key(b) - key(a));
  const shown = list.slice(0, S.top);
  const med = median(list.map((p) => p.views || 0));
  const chips = [['', 'Усі'], ['tiktok', 'TikTok'], ['shorts', 'YouTube Shorts'], ['long', 'YouTube відео']];
  const sorts = [['views', 'Перегляди'], ['likes', 'Вподобання'], ['eng', 'Залученість'], ['follows', 'Підписки з відео'], ['new', 'Нові']];
  return `<section class="card so-top so-full">
    <div class="so-h"><h2>Відео</h2>
      <div class="so-chips">${chips.map(([k, t]) => `<button type="button" data-pf="${k}" class="${S.pf === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <label class="so-sort">Сортувати <select data-sort>${sorts.map(([k, t]) => `<option value="${k}" ${S.sort === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    </div>
    <p class="so-note">${list.length} ${plural(list.length, 'відео', 'відео', 'відео')}, середнє (медіана) ${short(med)} переглядів.${S.sort === 'follows' ? ' Скільки підписок принесло відео, дає лише YouTube.' : ''}${S.sort === 'eng' ? ' Залученість = (вподобання + коментарі + поширення) / перегляди, лише відео від 300 переглядів.' : ''}</p>
    <div class="so-grid">${shown.map(vCard).join('')}</div>
    ${list.length > shown.length ? `<button type="button" class="so-more" data-more>Показати ще ${Math.min(12, list.length - shown.length)} з ${list.length - shown.length}</button>` : ''}
  </section>`;
}
function vCard(p) {
  const tall = p.platform === 'tiktok' || p.isShort;
  const title = p.title || `${PF[p.platform].t} від ${ddy(p.d)}`;
  const meta = [
    `<span title="вподобання">${ic('heart')}${short(p.likes)}</span>`,
    `<span title="коментарі">${ic('chat')}${short(p.comments)}</span>`,
    p.eng != null && p.views >= 300 ? `<span title="залученість">${pct(p.eng)}</span>` : '',
  ].join('');
  const yt = p.platform === 'youtube'
    ? `<p class="so-v-yt">${p.ret != null ? `дивляться ${pct(p.ret)} (${mmss(p.avg_watch_s)} з ${mmss(p.duration_s)})` : ''}${p.follows ? `${p.ret != null ? ' · ' : ''}+${num(p.follows)} підписників` : ''}</p>` : '';
  return `<a class="so-v ${tall ? 'tall' : 'wide'}" href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer">
    <span class="so-v-img">${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-drop>` : ''}<span class="so-v-pf" style="--pc:${PF[p.platform].c}">${ic(p.platform)}</span><span class="so-v-views">${ic('play')}${short(p.views)}</span>${p.duration_s ? `<span class="so-v-dur">${mmss(p.duration_s)}</span>` : ''}</span>
    <span class="so-v-body"><span class="so-v-t">${esc(title)}</span><span class="so-v-d">${p.title ? ddy(p.d) : ''}</span><span class="so-v-meta">${meta}</span>${yt}</span>
  </a>`;
}

// ---------- ритм і що працює ----------
function rhythm() {
  const months = [];
  const t = new Date(D.today * DAY);
  for (let i = 23; i >= 0; i--) {
    const a = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1) / DAY, b = Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i + 1, 1) / DAY - 1;
    const r = { a, tiktok: 0, youtube: 0, instagram: 0 };
    for (const p of D.posts) if (p.d >= a && p.d <= b && r[p.platform] != null) r[p.platform]++;
    months.push(r);
  }
  const keys = ['tiktok', 'youtube', 'instagram'].filter((k) => months.some((m) => m[k]));
  const hi = Math.max(1, ...months.map((m) => keys.reduce((s, k) => s + m[k], 0)));
  const bars = months.map((m) => {
    const tot = keys.reduce((s, k) => s + m[k], 0);
    return `<div class="so-mb" title="${mm(m.a)}: ${tot} ${plural(tot, 'відео', 'відео', 'відео')}"><span class="so-mb-n">${tot || ''}</span><div class="so-mb-col">${keys.map((k) => (m[k] ? `<i style="height:${(m[k] / hi * 100).toFixed(1)}%;background:${PF[k].c}"></i>` : '')).join('')}</div><span class="so-mb-l">${MON[new Date(m.a * DAY).getUTCMonth()]}</span><span class="so-mb-y">${new Date(m.a * DAY).getUTCMonth() === 0 ? new Date(m.a * DAY).getUTCFullYear() : ''}</span></div>`;
  }).join('');
  const y365 = D.posts.filter((p) => p.d > D.today - 365).length;
  const best = [...months].sort((a, b) => keys.reduce((s, k) => s + b[k], 0) - keys.reduce((s, k) => s + a[k], 0))[0];
  return `<section class="card so-rhythm">
    <h2>Як часто виходять відео</h2>
    <p class="so-note">${y365} за рік, у середньому ${String(Math.round(y365 / 12 * 10) / 10).replace('.', ',')} на місяць. Найактивніший місяць: ${MON_FULL[new Date(best.a * DAY).getUTCMonth()].toLowerCase()} ${new Date(best.a * DAY).getUTCFullYear()} (${keys.reduce((t, k) => t + best[k], 0)}).</p>
    <div class="so-months">${bars}</div>
    <div class="so-legend">${keys.map((k) => `<span><i style="background:${PF[k].c}"></i>${PF[k].t}</span>`).join('')}</div>
  </section>`;
}
function works() {
  const B = [[0, 30, 'до 30 с'], [30, 60, '30-60 с'], [60, 180, '1-3 хв'], [180, 600, '3-10 хв'], [600, 1e9, 'понад 10 хв']];
  const rows = [];
  for (const k of ['tiktok', 'youtube']) {
    const list = D.posts.filter((p) => p.platform === k && p.duration_s);
    if (!list.length) continue;
    for (const [a, b, t] of B) {
      const xs = list.filter((p) => p.duration_s >= a && p.duration_s < b);
      if (xs.length >= 2) rows.push({ k, t, n: xs.length, med: median(xs.map((p) => p.views || 0)) });
    }
  }
  const hi = {};
  for (const r of rows) hi[r.k] = Math.max(hi[r.k] || 1, r.med);
  const WD_ACC = ['неділю', 'понеділок', 'вівторок', 'середу', 'четвер', 'пʼятницю', 'суботу'];
  const wd = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  const byWd = wd.map((t, i) => { const xs = D.posts.filter((p) => p.platform === 'tiktok' && new Date(p.d * DAY).getUTCDay() === i); return { i, t, n: xs.length, med: median(xs.map((p) => p.views || 0)) }; });
  const bestWd = byWd.filter((x) => x.n >= 4).sort((a, b) => b.med - a.med)[0];
  return `<section class="card so-works">
    <h2>Що заходить краще</h2>
    <p class="so-note">Середні (медіана) перегляди за тривалістю, смуги порівнюють у межах платформи${bestWd ? `. У TikTok найкраще заходять відео, викладені в ${WD_ACC[bestWd.i]} (${short(bestWd.med)} переглядів, ${bestWd.n} відео)` : ''}.</p>
    <ul class="so-bars">${rows.map((r) => `<li><span class="so-bar-l"><i style="background:${PF[r.k].c}"></i>${PF[r.k].t}, ${r.t}</span><span class="so-bar-t"><i style="width:${(r.med / hi[r.k] * 100).toFixed(1)}%;background:${PF[r.k].c}"></i></span><b>${short(r.med)}</b><span class="so-bar-n">${r.n}</span></li>`).join('')}</ul>
  </section>`;
}

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const sync = D.sync ? new Date(D.sync).toLocaleString('uk-UA', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
  root.innerHTML = `<div class="so">
    ${err ? `<p class="so-warn">${esc(err)}</p>` : ''}
    <div class="so-layout">
      ${hero()}
      ${chart()}
      ${topVideos()}
      ${rhythm()}
      ${works()}
      <button type="button" class="card so-full so-cp" data-sec="content"><span><b>Контент-план</b> тепер окремим розділом «Контент»: дошка, таблиця і сценарії кожного відео</span><span aria-hidden="true">→</span></button>
    </div>
    <p class="so-foot">TikTok і YouTube через офіційні API, двічі на день${sync ? `, востаннє ${sync}` : ''}. TikTok не віддає назв відео й переглядів по днях для кожного ролика: назва показується датою. Перегляди за день YouTube доходять із затримкою 2-3 дні.</p>
  </div>`;
}

// перемальовує лише одну картку, щоб сторінка не стрибала
function swap(sel, html) {
  const el = root.querySelector(sel);
  if (!el) { render(); return; }
  el.outerHTML = html;
}
const top = () => swap('.so-top', topVideos());

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-range], [data-metric], [data-pf], [data-more]');
    if (!t || !D) return;
    if (t.dataset.range != null) { S.range = +t.dataset.range; savePrefs(); swap('.so-hero', hero()); swap('.so-chart', chart()); }
    else if (t.dataset.metric) { S.metric = t.dataset.metric; savePrefs(); swap('.so-chart', chart()); }
    else if (t.dataset.pf != null) { S.pf = t.dataset.pf; S.top = 12; savePrefs(); top(); }
    else if (t.dataset.more != null) { S.top += 12; top(); }
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-sort]')) { S.sort = e.target.value; S.top = 12; savePrefs(); top(); }
  });
  const hover = (e) => { const g = e.target.closest?.('.so-chart g[data-i]'); if (g && D) readout(+g.dataset.i); };
  root.addEventListener('mouseover', hover);
  root.addEventListener('touchstart', hover, { passive: true });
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
