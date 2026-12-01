// LIFE «Контент»: контент-план окремим розділом: дошка й таблиця, у записі сценарій.
// Сценарії пишуться тут. Вигляди як у Notion: В роботі, Ідеї, Вийшло, Відхилені, Усе; дошка етапами чи
// рубриками, таблиця з сортуванням, сторінка запису з властивостями і редактором сценарію (markdown, автозбереження).
// Дані: RPC content_overview() (список без тексту сценарію), content_get(id) (сценарій), content_set / content_add /
// content_delete / content_restore (лише is_owner()).
// Демо: /demo/content.json (tools/demo_content.py).
// У демо й моку правки лишаються в пам'яті сторінки.

const CACHE = 'life.content.v1';
const PREFS = 'life.content.prefs';
const DAY = 864e5;

let root, sb, MOCK, fake;
let D = null;
let err = null;
const S = { tab: 'work', layout: 'board', group: 'stage', fmt: '', topic: '', q: '', sort: 'stage', dir: 1, more: {}, open: null, edit: false };
try {
  const p = JSON.parse(localStorage.getItem(PREFS) || '{}');
  if (p.tab) S.tab = p.tab;
  if (p.layout === 'table') S.layout = 'table';
  if (p.group) S.group = p.group;
  if (p.sort) { S.sort = p.sort; S.dir = p.dir === -1 ? -1 : 1; }
} catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ tab: S.tab, layout: S.layout, group: S.group, sort: S.sort, dir: S.dir })); } catch { /* */ } };

// статуси як у Notion, етапи для дошки
const ST = [
  { k: 'idea', t: 'Ідея', g: 'idea' },
  { k: 'todo', t: 'До роботи', g: 'todo' },
  { k: 'draft', t: 'Чернетка сценарію', g: 'write' },
  { k: 'rewrite', t: 'Переписати', g: 'write' },
  { k: 'script', t: 'Сценарій готовий', g: 'shoot' },
  { k: 'refilm', t: 'Перезняти', g: 'shoot' },
  { k: 'shot', t: 'Знято', g: 'edit' },
  { k: 'edit', t: 'Монтаж', g: 'edit' },
  { k: 'ready', t: 'Готово до публікації', g: 'publish' },
  { k: 'scheduled', t: 'Заплановано', g: 'publish' },
  { k: 'posted', t: 'Опубліковано', g: 'posted' },
  { k: 'skip', t: 'Відхилено', g: 'skip' },
];
const ST_T = Object.fromEntries(ST.map((s) => [s.k, s.t]));
const ST_I = Object.fromEntries(ST.map((s, i) => [s.k, i]));
const ST_G = Object.fromEntries(ST.map((s) => [s.k, s.g]));
const STAGES = [
  { k: 'idea', t: 'Ідеї' },
  { k: 'todo', t: 'До роботи' },
  { k: 'write', t: 'Пишу сценарій' },
  { k: 'shoot', t: 'До зйомки' },
  { k: 'edit', t: 'Монтаж' },
  { k: 'publish', t: 'До публікації' },
  { k: 'posted', t: 'Вийшло' },
  { k: 'skip', t: 'Відхилено' },
];
const STAGE_T = Object.fromEntries(STAGES.map((s) => [s.k, s.t]));
const TABS = [
  { k: 'work', t: 'В роботі', stages: ['todo', 'write', 'shoot', 'edit', 'publish'] },
  { k: 'ideas', t: 'Ідеї', stages: ['idea'] },
  { k: 'posted', t: 'Вийшло', stages: ['posted'] },
  { k: 'hot', t: 'Залетіли', stages: ['posted', 'skip'], only: (x) => x.hot },
  { k: 'skip', t: 'Відхилені', stages: ['skip'] },
  { k: 'all', t: 'Усе', stages: STAGES.map((s) => s.k) },
];
const FORMATS = [
  { k: 'short', t: 'Коротке', l: 'Reels, TikTok, Shorts' },
  { k: 'long', t: 'YouTube', l: 'Велике відео' },
  { k: 'story', t: 'Сторіс', l: 'Сторіс' },
  { k: 'carousel', t: 'Карусель', l: 'Карусель' },
  { k: 'tg', t: 'Telegram', l: 'Пост у Telegram' },
];
const FMT_T = Object.fromEntries(FORMATS.map((f) => [f.k, f.t]));
// рубрики, які ставив Claude у Todoist-ідеях; рубрики з Notion лишаються своїми назвами
const TOPIC_T = { apps: 'Огляди застосунків', ux: 'Дизайн і UX навколо', career: 'Кар\'єра в дизайні', ai: 'ШІ в роботі', life: 'LIFE, будую Джарвіса', thoughts: 'Думки вголос', hobby: 'Хобі' };
const topicT = (k) => (k ? TOPIC_T[k] || k : 'Без рубрики');
const THUMB = [{ k: '', t: 'Не треба' }, { k: 'backlog', t: 'Колись' }, { k: 'todo', t: 'Зробити' }, { k: 'needs', t: 'Потрібна' }, { k: 'progress', t: 'Роблю' }, { k: 'ready', t: 'Готова' }];
const THUMB_T = Object.fromEntries(THUMB.map((x) => [x.k, x.t]));

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:|tel:|#)/i.test(s) ? s : '#'; };
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const dk = (d) => (d ? Math.floor(Date.parse(`${String(d).slice(0, 10)}T00:00:00Z`) / DAY) : null);
const todayK = () => Math.floor(Date.parse(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' })) / DAY);
const dd = (d, year) => { if (d == null) return ''; const x = new Date(d * DAY); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]}${year || x.getUTCFullYear() !== new Date().getUTCFullYear() ? ` ${x.getUTCFullYear()}` : ''}`; };
const rel = (d, t) => (d == null ? '' : d === t ? 'сьогодні' : d === t + 1 ? 'завтра' : d === t - 1 ? 'вчора' : dd(d));

const SVG = {
  board: '<rect x="3.5" y="4.5" width="5" height="15" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="10" y="4.5" width="5" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="16.5" y="4.5" width="4" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 9.5h17M3.5 14.5h17M9 9.5v10" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  ext: '<path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  cam: '<path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h8A1.5 1.5 0 0 1 15 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 15.5zM15 11l5-3v8l-5-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  send: '<path d="M4 12l16-7-6 16-3-6.5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  doc: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20zM14 3.5V8h4M9.5 12h6M9.5 15.5h6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  coin: '<circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M14.5 9.5c-.5-.8-1.4-1.2-2.5-1.2-1.4 0-2.4.7-2.4 1.8 0 2.5 5 1.3 5 3.9 0 1.1-1.1 1.9-2.6 1.9-1.2 0-2.2-.5-2.7-1.4M12 6.8v1.5M12 15.7v1.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[k]}</svg>`;

// ---------- markdown сценарію ----------
function mdInline(s) {
  let t = esc(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<i>$2</i>');
  t = t.replace(/~~([^~]+)~~/g, '<s>$1</s>');
  t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  t = t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
  return t;
}
function md(src) {
  const L = String(src || '').replace(/\r/g, '').split('\n');
  const out = [];
  let i = 0;
  while (i < L.length) {
    const ln = L[i];
    if (!ln.trim()) { i++; continue; }
    let m;
    if ((m = ln.match(/^(#{1,4})\s+(.*)$/))) { const n = Math.min(m[1].length + 1, 5); out.push(`<h${n}>${mdInline(m[2])}</h${n}>`); i++; continue; }
    if (/^(-{3,}|\*{3,})\s*$/.test(ln)) { out.push('<hr>'); i++; continue; }
    if (ln.startsWith('>')) {
      const q = [];
      while (i < L.length && L[i].startsWith('>')) { q.push(L[i].replace(/^>\s?/, '')); i++; }
      // репліка з іконкою-емодзі першим словом (callout з Notion): іконка окремо, текст поруч
      const em = q[0].match(/^(\p{Extended_Pictographic}[\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}\p{Extended_Pictographic}]*)\s+(.*)$/u);
      const body = (em ? [em[2], ...q.slice(1)] : q).map((x) => mdInline(x)).join('<br>');
      out.push(em ? `<div class="ct-call"><span class="ct-call-i">${em[1]}</span><div>${body}</div></div>` : `<blockquote>${body}</blockquote>`);
      continue;
    }
    if (/^\|.*\|\s*$/.test(ln)) {
      const rows = [];
      while (i < L.length && /^\|.*\|\s*$/.test(L[i])) { rows.push(L[i]); i++; }
      const cells = (r) => r.trim().slice(1, -1).split('|').map((c) => c.trim());
      const body = rows.filter((r) => !/^\|\s*:?-{2,}/.test(r));
      out.push(`<div class="ct-tw"><table>${body.map((r, k) => `<tr>${cells(r).map((c) => (k === 0 ? `<th>${mdInline(c)}</th>` : `<td>${mdInline(c)}</td>`)).join('')}</tr>`).join('')}</table></div>`);
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(ln)) {
      // список з вкладеністю за відступом
      const items = [];
      while (i < L.length && /^\s*([-*]|\d+[.)])\s+/.test(L[i])) {
        const mm = L[i].match(/^(\s*)([-*]|\d+[.)])\s+(.*)$/);
        items.push({ d: Math.floor(mm[1].replace(/\t/g, '   ').length / 2), ol: /\d/.test(mm[2]), t: mm[3] });
        i++;
        while (i < L.length && L[i].trim() && /^\s{2,}\S/.test(L[i]) && !/^\s*([-*]|\d+[.)])\s+/.test(L[i])) { items[items.length - 1].t += ' ' + L[i].trim(); i++; }
      }
      let html = '';
      const stack = [];
      for (const it of items) {
        while (stack.length && stack[stack.length - 1].d > it.d) html += `</li></${stack.pop().tag}>`;
        const top = stack[stack.length - 1];
        if (!top || top.d < it.d) { const tag = it.ol ? 'ol' : 'ul'; stack.push({ d: it.d, tag }); html += `<${tag}>`; } else html += '</li>';
        const cb = it.t.match(/^\[( |x)\]\s+(.*)$/i);
        html += `<li${cb ? ' class="ct-cb"' : ''}>${cb ? `<span class="ct-box${cb[1].trim() ? ' on' : ''}"></span>${mdInline(cb[2])}` : mdInline(it.t)}`;
      }
      while (stack.length) html += `</li></${stack.pop().tag}>`;
      out.push(html);
      continue;
    }
    const p = [];
    while (i < L.length && L[i].trim() && !/^(#{1,4}\s|>|\||\s*([-*]|\d+[.)])\s+|-{3,}\s*$)/.test(L[i])) { p.push(L[i]); i++; }
    if (!p.length) { out.push(`<p>${mdInline(ln)}</p>`); i++; continue; }
    out.push(`<p>${p.map(mdInline).join('<br>')}</p>`);
  }
  return out.join('');
}

// ---------- дані ----------
// «залетіло» = TikTok зібрав уп'ятеро більше за медіану всіх відео акаунта
let HOT = 65000;
function prep(raw) {
  if (raw.tt_median) HOT = Math.round(raw.tt_median * 5);
  const items = (raw.items || []).map((x) => ({
    ...x,
    formats: x.formats || [],
    stage: ST_G[x.status] || 'idea',
    sh: dk(x.shoot_on), pb: dk(x.publish_on), dl: dk(x.deadline), ps: dk(x.posted_at), up: dk(x.updated_at), cr: dk(x.created_at),
    tv: x.tt?.v ?? null, tsure: x.tt ? x.tt.how !== 'date' : true,
  }));
  for (const x of items) x.hot = x.tv != null && x.tv >= HOT;
  return { items, byId: new Map(items.map((x) => [x.id, x])), at: raw.at };
}
const fmtN = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace('.', ',')} млн` : n >= 1e4 ? `${Math.round(n / 1e3)} тис.` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace('.', ',')} тис.` : String(n ?? 0));
const viewsBadge = (x) => (x.tv == null ? '' : `<span class="ct-views${x.hot ? ' hot' : ''}" title="Перегляди в TikTok${x.tsure ? '' : ', відео зіставлено за датою'}">${ic('play')}${fmtN(x.tv)}${x.tsure ? '' : ' ≈'}</span>`);
const when = (x) => x.pb ?? x.sh ?? x.dl ?? null;

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('content_overview');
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

// ---------- вибірка ----------
function filtered() {
  const tab = TABS.find((t) => t.k === S.tab) || TABS[0];
  const q = S.q.trim().toLowerCase();
  return D.items.filter((x) => {
    if (!tab.stages.includes(x.stage)) return false;
    if (tab.only && !tab.only(x)) return false;
    if (S.fmt && !(S.fmt === '-' ? !x.formats.length : x.formats.includes(S.fmt))) return false;
    if (S.topic && (x.topic || '') !== (S.topic === '-' ? '' : S.topic)) return false;
    if (q && !`${x.title} ${topicT(x.topic)} ${x.head || ''} ${(x.tags || []).join(' ')} ${x.about || ''}`.toLowerCase().includes(q)) return false;
    return true;
  });
}
// у колонці: найближча дата, далі свіжі зміни
function byWhen(a, b) {
  if (S.tab === 'hot') return (b.tv ?? 0) - (a.tv ?? 0);
  const wa = when(a), wb = when(b);
  if (wa != null || wb != null) {
    if (wa == null) return 1;
    if (wb == null) return -1;
    if (S.tab === 'posted') return wb - wa;
    if (wa !== wb) return wa - wb;
  }
  return (b.up ?? 0) - (a.up ?? 0) || b.id - a.id;
}

// ---------- шматки ----------
const stPill = (s) => `<span class="ct-st st-${kls(s)}">${esc(ST_T[s] || s)}</span>`;
const fmtChips = (x) => x.formats.map((f) => `<span class="ct-chip f-${kls(f)}">${esc(FMT_T[f] || f)}</span>`).join('');

function dateBits(x, t) {
  const b = [];
  if (x.stage === 'posted') { if (x.ps != null || x.pb != null) b.push(`<span>${ic('send')}вийшло ${dd(x.ps ?? x.pb)}</span>`); return b; }
  if (x.sh != null && ['idea', 'todo', 'write', 'shoot'].includes(x.stage)) b.push(`<span class="${x.sh < t ? 'late' : x.sh <= t + 2 ? 'soon' : ''}">${ic('cam')}${rel(x.sh, t)}</span>`);
  if (x.pb != null) b.push(`<span class="${x.pb < t ? 'late' : x.pb <= t + 2 ? 'soon' : ''}">${ic('send')}${rel(x.pb, t)}</span>`);
  if (x.dl != null && x.pb == null) b.push(`<span class="${x.dl < t ? 'late' : ''}">до ${rel(x.dl, t)}</span>`);
  return b;
}

function card(x, t, showSt) {
  const bits = dateBits(x, t);
  if (x.tv != null) bits.unshift(viewsBadge(x));
  if (x.words) bits.push(`<span>${ic('doc')}${x.words} ${plural(x.words, 'слово', 'слова', 'слів')}</span>`);
  if (x.edit_cost) bits.push(`<span class="${x.editor_paid ? 'paid' : ''}">${ic('coin')}${esc(x.edit_cost)}${x.editor_paid ? ' ✓' : ''}</span>`);
  return `<button type="button" class="ct-card" data-open="${x.id}">
    <span class="ct-card-t">${x.icon ? `<span class="ct-ico">${esc(x.icon)}</span>` : ''}${esc(x.title)}</span>
    ${x.head && x.stage === 'idea' ? `<span class="ct-card-h">${esc(x.head.slice(0, 120))}</span>` : ''}
    <span class="ct-card-c">${showSt ? stPill(x.status) : ''}${fmtChips(x)}${x.topic && S.group !== 'topic' ? `<span class="ct-chip">${esc(topicT(x.topic))}</span>` : ''}</span>
    ${bits.length ? `<span class="ct-card-m">${bits.join('')}</span>` : ''}
  </button>`;
}

function columns(list) {
  const tab = TABS.find((t) => t.k === S.tab) || TABS[0];
  const g = S.group === 'stage' && (tab.stages.length === 1 || tab.only) ? 'topic' : S.group;
  let cols;
  if (g === 'stage') cols = tab.stages.map((k) => ({ k, t: STAGE_T[k], items: list.filter((x) => x.stage === k) }));
  else if (g === 'format') {
    cols = [...FORMATS.map((f) => ({ k: f.k, t: f.l, items: list.filter((x) => x.formats.includes(f.k)) })), { k: '-', t: 'Без формату', items: list.filter((x) => !x.formats.length) }];
  } else {
    const m = new Map();
    for (const x of list) { const k = x.topic || ''; (m.get(k) || m.set(k, []).get(k)).push(x); }
    cols = [...m].map(([k, items]) => ({ k: k || '-', t: topicT(k), items })).sort((a, b) => (a.k === '-') - (b.k === '-') || b.items.length - a.items.length);
  }
  if (g !== 'stage') cols = cols.filter((c) => c.items.length);
  return { cols, g };
}

function board(list, t) {
  const { cols, g } = columns(list);
  if (!cols.length) return '<p class="ct-empty">Тут поки порожньо.</p>';
  return `<div class="ct-cols" style="--n:${cols.length}">${cols.map((c) => {
    const items = c.items.slice().sort(g === 'stage' ? (a, b) => ST_I[a.status] - ST_I[b.status] || byWhen(a, b) : byWhen);
    const key = `${S.tab}:${g}:${c.k}`;
    const lim = S.more[key] ? items.length : 30;
    return `<section class="ct-col${g === 'stage' ? ` g-${c.k}` : ''}">
      <div class="ct-col-h"><span>${esc(c.t)}</span><b>${items.length}</b></div>
      <div class="ct-col-b">${items.slice(0, lim).map((x) => card(x, t, g !== 'stage' || ['write', 'shoot', 'edit', 'publish'].includes(c.k))).join('') || '<p class="ct-col-0">Нічого</p>'}
      ${items.length > lim ? `<button type="button" class="ct-more" data-more="${esc(key)}">Ще ${items.length - lim}</button>` : ''}</div>
    </section>`;
  }).join('')}</div>`;
}

const COLS = [
  { k: 'title', t: 'Назва' },
  { k: 'stage', t: 'Статус' },
  { k: 'topic', t: 'Рубрика' },
  { k: 'fmt', t: 'Формат' },
  { k: 'sh', t: 'Зйомка' },
  { k: 'pb', t: 'Публікація' },
  { k: 'words', t: 'Сценарій' },
  { k: 'views', t: 'TikTok' },
  { k: 'cost', t: 'Монтаж' },
];
function sortTable(list) {
  const k = S.sort, d = S.dir;
  const v = (x) => (k === 'title' ? x.title.toLowerCase() : k === 'stage' ? ST_I[x.status] : k === 'topic' ? topicT(x.topic).toLowerCase() : k === 'fmt' ? (x.formats[0] || 'я')
    : k === 'sh' ? x.sh : k === 'pb' ? (x.pb ?? x.ps) : k === 'words' ? x.words : k === 'views' ? x.tv : k === 'cost' ? parseInt(x.edit_cost, 10) || null : null);
  return list.slice().sort((a, b) => {
    const va = v(a), vb = v(b);
    if (va == null && vb == null) return byWhen(a, b);
    if (va == null) return 1;
    if (vb == null) return -1;
    return (va < vb ? -1 : va > vb ? 1 : byWhen(a, b)) * d;
  });
}
function table(list, t) {
  if (!list.length) return '<p class="ct-empty">Тут поки порожньо.</p>';
  const rows = sortTable(list);
  const key = `${S.tab}:table`;
  const lim = S.more[key] ? rows.length : 80;
  return `<div class="ct-tbl" role="table">
    <div class="ct-tr ct-th" role="row">${COLS.map((c) => `<button type="button" role="columnheader" class="c-${c.k}${S.sort === c.k ? ' on' : ''}" data-sort="${c.k}">${c.t}${S.sort === c.k ? (S.dir > 0 ? ' ↑' : ' ↓') : ''}</button>`).join('')}</div>
    ${rows.slice(0, lim).map((x) => `<div class="ct-tr" role="row" tabindex="0" data-open="${x.id}">
      <span class="c-title" role="cell">${x.icon ? `<span class="ct-ico">${esc(x.icon)}</span>` : ''}<span>${esc(x.title)}</span></span>
      <span class="c-stage" role="cell">${stPill(x.status)}</span>
      <span class="c-topic" role="cell">${x.topic ? esc(topicT(x.topic)) : '<span class="muted">·</span>'}</span>
      <span class="c-fmt" role="cell">${fmtChips(x) || '<span class="muted">·</span>'}</span>
      <span class="c-sh${x.sh != null && x.sh < t && ['todo', 'write', 'shoot'].includes(x.stage) ? ' late' : ''}" role="cell">${x.sh != null ? dd(x.sh) : ''}</span>
      <span class="c-pb${x.pb != null && x.pb < t && x.stage !== 'posted' && x.stage !== 'skip' ? ' late' : ''}" role="cell">${x.pb != null ? dd(x.pb) : x.ps != null ? dd(x.ps) : ''}</span>
      <span class="c-words" role="cell">${x.words ? `${x.words} ${plural(x.words, 'слово', 'слова', 'слів')}` : '<span class="muted">немає</span>'}</span>
      <span class="c-views" role="cell">${viewsBadge(x)}</span>
      <span class="c-cost" role="cell">${x.edit_cost ? `${esc(x.edit_cost)}${x.editor_paid ? ' <span class="paid">оплачено</span>' : ''}` : ''}</span>
    </div>`).join('')}
    ${rows.length > lim ? `<button type="button" class="ct-more" data-more="${esc(key)}">Показати ще ${rows.length - lim}</button>` : ''}
  </div>`;
}

function summary(t) {
  const it = D.items;
  const n = (f) => it.filter(f).length;
  const work = n((x) => ['todo', 'write', 'shoot', 'edit', 'publish'].includes(x.stage));
  const ready = n((x) => x.stage === 'publish');
  const post30 = n((x) => x.stage === 'posted' && (x.ps ?? x.pb ?? -1) >= t - 30);
  const soon = it.filter((x) => !['posted', 'skip'].includes(x.stage) && ((x.sh != null && x.sh >= t - 3 && x.sh <= t + 14 && ['idea', 'todo', 'write', 'shoot'].includes(x.stage)) || (x.pb != null && x.pb >= t - 7 && x.pb <= t + 14)))
    .map((x) => ({ x, d: x.pb != null && (x.stage === 'publish' || x.stage === 'edit' || x.sh == null) ? x.pb : x.sh, k: x.pb != null && (x.stage === 'publish' || x.stage === 'edit' || x.sh == null) ? 'pb' : 'sh' }))
    .sort((a, b) => a.d - b.d).slice(0, 6);
  const kpi = [
    [work, 'в роботі', plural(work, 'відео', 'відео', 'відео')],
    [ready, 'готові вийти', ''],
    [n((x) => x.stage === 'edit'), 'на монтажі', ''],
    [post30, 'вийшло за 30 днів', ''],
  ];
  return `<section class="card ct-sum">
    <div class="ct-kpis">${kpi.map(([v, l]) => `<div class="ct-kpi"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
    ${soon.length ? `<div class="ct-soon"><span class="ct-soon-h">Найближче</span>${soon.map(({ x, d, k }) => `<button type="button" class="ct-soon-i${d < t ? ' late' : ''}" data-open="${x.id}">${ic(k === 'pb' ? 'send' : 'cam')}<b>${rel(d, t)}</b><span>${esc(x.title)}</span></button>`).join('')}</div>` : ''}
  </section>`;
}

function toolbar() {
  const tabN = (tab) => D.items.filter((x) => tab.stages.includes(x.stage) && (!tab.only || tab.only(x))).length;
  const topics = [...new Set(D.items.map((x) => x.topic || ''))].sort((a, b) => topicT(a).localeCompare(topicT(b), 'uk'));
  const opt = (v, t, cur) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`;
  return `<div class="ct-bar">
    <div class="ct-tabs" role="tablist">${TABS.map((tab) => `<button type="button" role="tab" aria-selected="${S.tab === tab.k}" class="${S.tab === tab.k ? 'on' : ''}" data-tab="${tab.k}">${tab.t}<span>${tabN(tab)}</span></button>`).join('')}</div>
    <div class="ct-tools">
      <span class="ct-seg" role="group" aria-label="Вигляд"><button type="button" class="${S.layout === 'board' ? 'on' : ''}" data-layout="board">${ic('board')}Дошка</button><button type="button" class="${S.layout === 'table' ? 'on' : ''}" data-layout="table">${ic('table')}Таблиця</button></span>
      ${S.layout === 'board' ? `<label class="ct-sel"><span>Колонки</span><select data-group>${opt('stage', 'Етапи', S.group)}${opt('topic', 'Рубрики', S.group)}${opt('format', 'Формати', S.group)}</select></label>` : ''}
      <label class="ct-sel"><span>Формат</span><select data-fmt>${opt('', 'Усі', S.fmt)}${FORMATS.map((f) => opt(f.k, f.l, S.fmt)).join('')}${opt('-', 'Без формату', S.fmt)}</select></label>
      <label class="ct-sel"><span>Рубрика</span><select data-topic>${opt('', 'Усі', S.topic)}${topics.map((k) => opt(k || '-', topicT(k), S.topic)).join('')}</select></label>
      <input class="ct-q" type="search" data-q placeholder="Пошук у назвах і сценаріях" value="${esc(S.q)}">
      <button type="button" class="ct-new" data-new>${ic('plus')}Нове відео</button>
    </div>
  </div>`;
}

function mainView() {
  const list = filtered();
  const t = todayK();
  return `<div class="ct-main">${S.layout === 'table' ? table(list, t) : board(list, t)}</div>`;
}

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const prev = root.querySelector('.ct-cols')?.scrollLeft;
  const t = todayK();
  root.innerHTML = `<div class="ct-root">
    ${err ? `<p class="ct-warn">${esc(err)}</p>` : ''}
    ${summary(t)}
    ${toolbar()}
    ${mainView()}
    <p class="ct-foot">Сценарії пишуться тут. Ідеї з Todoist можуть приходити самі, якщо підключено синхронізацію.</p>
  </div>${S.open != null ? page() : ''}`;
  const cols = root.querySelector('.ct-cols');
  if (cols && prev != null) cols.scrollLeft = prev;
  document.documentElement.classList.toggle('ct-lock', S.open != null);
}

function refreshMain() {
  const m = root.querySelector('.ct-main');
  if (!m) return render();
  const prev = root.querySelector('.ct-cols')?.scrollLeft;
  m.outerHTML = mainView();
  const cols = root.querySelector('.ct-cols');
  if (cols && prev != null) cols.scrollLeft = prev;
}

// ---------- сторінка запису ----------
const full = new Map(); // id → { script, notion_url, files_url, kids }
let saveTimer = null;
let saveState = '';

function page() {
  const x = D.byId.get(S.open);
  if (!x) return '';
  const f = full.get(x.id);
  const t = todayK();
  const opt = (v, tt, cur) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(tt)}</option>`;
  const topics = [...new Set([...D.items.map((i) => i.topic).filter(Boolean)])].sort((a, b) => topicT(a).localeCompare(topicT(b), 'uk'));
  const script = f ? f.script || '' : null;
  const read = ['posted', 'skip'].includes(x.stage); // те, що вже вийшло чи відхилене, відкривається для читання
  return `<div class="ct-page" role="dialog" aria-modal="true" aria-label="${esc(x.title)}">
    <div class="ct-page-bg" data-close></div>
    <article class="ct-sheet">
      <div class="ct-page-top">
        <button type="button" class="ct-back" data-close>${ic('back')}<span>Контент-план</span></button>
        <span class="ct-save" data-save-state>${esc(saveState)}</span>
        ${f?.notion_url ? `<a class="ct-ext" href="${esc(safeUrl(f.notion_url))}" target="_blank" rel="noopener noreferrer">${ic('ext')}Notion</a>` : ''}
        <button type="button" class="ct-del" data-del title="Видалити">${ic('trash')}</button>
      </div>
      <div class="ct-page-h">
        ${x.icon ? `<span class="ct-page-ico">${esc(x.icon)}</span>` : ''}
        <textarea class="ct-title" data-f="title" rows="1" maxlength="300">${esc(x.title)}</textarea>
      </div>
      ${postsHtml(x, f)}
      ${read ? `<details class="ct-props-d"><summary>${stPill(x.status)}<span>${esc([x.topic ? topicT(x.topic) : '', x.formats.map((k) => FMT_T[k] || k).join(', '), x.ps != null || x.pb != null ? `вийшло ${dd(x.ps ?? x.pb, true)}` : ''].filter(Boolean).join(' · '))}</span><em>Властивості</em></summary>` : ''}
      <dl class="ct-props">
        <dt>Статус</dt><dd><select data-f="status" class="st-${kls(x.status)}">${STAGES.map((g) => `<optgroup label="${esc(g.t)}">${ST.filter((s) => s.g === g.k).map((s) => opt(s.k, s.t, x.status)).join('')}</optgroup>`).join('')}</select></dd>
        <dt>Рубрика</dt><dd><input data-f="topic" list="ct-topics" value="${esc(x.topic ? topicT(x.topic) : '')}" placeholder="Без рубрики" maxlength="40"><datalist id="ct-topics">${topics.map((k) => `<option value="${esc(topicT(k))}">`).join('')}</datalist></dd>
        <dt>Формат</dt><dd class="ct-fmts">${FORMATS.map((fm) => `<button type="button" class="${x.formats.includes(fm.k) ? 'on' : ''}" data-fmtt="${fm.k}" aria-pressed="${x.formats.includes(fm.k)}">${esc(fm.l)}</button>`).join('')}</dd>
        <dt>Зйомка</dt><dd><input type="date" data-f="shoot_on" value="${esc(x.shoot_on || '')}">${x.sh != null && x.sh < t && ['todo', 'write', 'shoot'].includes(x.stage) ? '<span class="late">минула</span>' : ''}</dd>
        <dt>Публікація</dt><dd><input type="date" data-f="publish_on" value="${esc(x.publish_on || '')}">${x.pb != null && x.pb < t && !['posted', 'skip'].includes(x.stage) ? '<span class="late">минула</span>' : ''}</dd>
        <dt>Дедлайн</dt><dd><input type="date" data-f="deadline" value="${esc(x.deadline || '')}"></dd>
        <dt>Монтаж</dt><dd class="ct-cost"><input data-f="edit_cost" value="${esc(x.edit_cost || '')}" placeholder="Вартість" maxlength="60"><label><input type="checkbox" data-f="editor_paid"${x.editor_paid ? ' checked' : ''}>оплачено</label><label><input type="checkbox" data-f="delegated"${x.delegated ? ' checked' : ''}>монтує не автор</label></dd>
        <dt>Файли</dt><dd class="ct-files"><input type="url" data-f="files_url" value="${esc(f?.files_url || '')}" placeholder="Посилання на файли для монтажу">${f?.files_url ? `<a href="${esc(safeUrl(f.files_url))}" target="_blank" rel="noopener noreferrer">${ic('ext')}</a>` : ''}</dd>
        <dt>Обкладинка</dt><dd><select data-f="thumb">${THUMB.map((th) => opt(th.k, th.t, x.thumb || '')).join('')}</select></dd>
      </dl>${read ? '</details>' : ''}
      ${relHtml(x, f)}
      <section class="ct-script">
        <div class="ct-script-h"><h3>Сценарій</h3>
          <span class="ct-seg"><button type="button" class="${!S.edit ? 'on' : ''}" data-edit="0">Перегляд</button><button type="button" class="${S.edit ? 'on' : ''}" data-edit="1">Редагувати</button></span>
        </div>
        ${script == null ? '<div class="skel" aria-busy="true"><i></i><i></i></div>'
          : S.edit ? `<div class="ct-tb">${[['h', 'Заголовок'], ['b', 'Жирний'], ['l', 'Список'], ['q', 'Репліка'], ['c', 'Чекбокс']].map(([k, tt]) => `<button type="button" data-ins="${k}">${tt}</button>`).join('')}</div>
            <textarea class="ct-ed" data-script spellcheck="true" placeholder="Пиши сценарій. ## розділ, - список, > 🎬 репліка або дія, **жирний**">${esc(script)}</textarea>
            <p class="ct-hint">Зберігається само за секунду після останньої правки.</p>`
          : script.trim() ? `<div class="ct-md">${md(script)}</div>` : `<button type="button" class="ct-empty-s" data-edit="1">Сценарію ще немає. Написати</button>`}
      </section>
    </article>
  </div>`;
}

// Відео з TikTok, зняте за цим сценарієм (content_posts). ≈ = зіставлено лише за датою: «Не те відео» знімає зв'язок,
// «Інші відео того тижня» дає вибрати правильне.
function postsHtml(x, f) {
  if (!['posted', 'skip'].includes(x.stage) && x.tv == null) return '';
  if (!f) return x.tv != null ? `<div class="ct-posts"><div class="ct-post-n">${viewsBadge(x)}</div></div>` : '';
  const posts = f.posts || [];
  const near = (f.near || []).filter((n) => !posts.some((p) => p.id === n.id));
  const day = (iso) => dd(dk(new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' })), true);
  const num = (v, l) => (v == null ? '' : `<span><b>${fmtN(v)}</b>${l}</span>`);
  let h = posts.map((p) => `<div class="ct-post${p.views >= HOT ? ' hot' : ''}">
      ${p.thumb ? `<img src="${esc(p.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <div class="ct-post-b">
        <div class="ct-post-h"><b>TikTok</b><span>${day(p.at)}</span>${p.views >= HOT ? '<span class="ct-hot">залетіло</span>' : ''}</div>
        <div class="ct-post-n">${num(p.views, 'переглядів')}${num(p.likes, 'вподобань')}${num(p.comments, 'коментарів')}${num(p.shares, 'поширень')}</div>
        ${p.title ? `<p class="ct-post-t">${esc(p.title)}</p>` : ''}
        <div class="ct-post-a">${p.url ? `<a href="${esc(safeUrl(p.url))}" target="_blank" rel="noopener noreferrer">${ic('ext')}Відкрити в TikTok</a>` : ''}
          ${p.how === 'date' ? '<span class="ct-post-q">≈ знайдено за датою, перевір</span>' : ''}
          <button type="button" data-unlink="${esc(p.id)}">Не те відео</button></div>
      </div></div>`).join('');
  if (!posts.length) h = '<p class="ct-post-0">Відео в TikTok не знайдено. Якщо воно є, обери нижче.</p>';
  if (near.length) {
    h += `<details class="ct-near"${posts.length ? '' : ' open'}><summary>Інші відео TikTok того тижня · ${near.length}</summary>${near.map((n) => `<div class="ct-near-i">
      ${n.thumb ? `<img src="${esc(n.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="ct-near-ph"></span>'}
      <div><b>${fmtN(n.views)}</b> · ${day(n.at)}${n.taken ? ` · <button type="button" class="ct-lnk" data-open="${esc(n.taken)}">вже в іншому записі</button>` : ''}<span>${esc(n.title || 'без підпису')}</span></div>
      ${n.url ? `<a href="${esc(safeUrl(n.url))}" target="_blank" rel="noopener noreferrer" title="Подивитись">${ic('ext')}</a>` : ''}
      <button type="button" data-link="${esc(n.id)}">Це воно</button></div>`).join('')}</details>`;
  }
  return `<section class="ct-posts">${h}</section>`;
}

async function linkPost(id, ext, on) {
  const f = full.get(id);
  const x = D.byId.get(id);
  if (!f || !x) return;
  if (!MOCK) {
    const { error } = await sb.rpc('content_post_link', { p_id: id, p_platform: 'tiktok', p_external: ext, p_on: on });
    if (error) { setSaveState(`Не вдалось: ${error.message}`); return; }
    try { localStorage.removeItem(CACHE); } catch { /* */ }
  }
  if (on) {
    const n = (f.near || []).find((v) => v.id === ext);
    if (n) {
      if (n.taken) { const o = D.byId.get(n.taken); full.delete(n.taken); if (o) { o.tt = null; o.tv = null; o.hot = false; } }
      f.posts = [...(f.posts || []), { ...n, platform: 'tiktok', how: 'manual' }].sort((a, b) => (b.views ?? 0) - (a.views ?? 0));
      n.taken = null;
    }
  } else f.posts = (f.posts || []).filter((p) => p.id !== ext);
  const best = (f.posts || [])[0];
  x.tv = best ? best.views : null;
  x.tsure = best ? best.how !== 'date' : true;
  x.hot = x.tv != null && x.tv >= HOT;
  const y = root.querySelector('.ct-sheet')?.scrollTop;
  render();
  const sh = root.querySelector('.ct-sheet');
  if (sh && y != null) sh.scrollTop = y;
}

// Курс і його уроки: батько посиланням угорі, частини кнопками (порядок за sort). Кроки з Todoist без власного запису лишаються текстом.
function relHtml(x, f) {
  const parent = x.parent_id != null ? D.byId.get(x.parent_id) : null;
  const kids = D.items.filter((i) => i.parent_id === x.id).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
  const extra = (f?.kids || []).filter((k) => !D.byId.has(k.id));
  let h = '';
  if (parent) h += `<div class="ct-kids"><span>Частина</span><button type="button" class="ct-kid" data-open="${parent.id}">${esc(parent.title)}</button></div>`;
  if (kids.length || extra.length) {
    h += `<div class="ct-kids ct-kids-list"><span>${kids.length ? `Частини · ${kids.length}` : 'Кроки з Todoist'}</span>${kids.map((k) => `<button type="button" class="ct-kid" data-open="${k.id}">${stPill(k.status)}<b>${esc(k.title)}</b></button>`).join('')}${extra.map((k) => `<span class="ct-kid">${esc(k.title)}</span>`).join('')}</div>`;
  }
  return h;
}

async function openItem(id) {
  if (S.open != null && S.open !== id) flushSave();
  S.open = id;
  S.edit = false;
  saveState = '';
  render();
  root.querySelector('.ct-sheet')?.focus?.();
  if (!full.has(id)) {
    try {
      let g;
      if (MOCK) { const x = D.byId.get(id); g = { script: x.script || '', notion_url: x.notion_url || null, files_url: x.files_url || null, kids: [], posts: x.posts || [], near: x.near || [] }; }
      else {
        const { data, error } = await sb.rpc('content_get', { p_id: id });
        if (error) throw error;
        g = data || {};
        if (!g.script && g.body) g.script = g.body;
      }
      full.set(id, g);
    } catch (e) {
      full.set(id, { script: '', error: e.message });
      saveState = 'Сценарій не завантажився';
    }
    if (S.open === id) render();
  }
  autosize(root.querySelector('.ct-title'));
}

function closeItem() {
  flushSave();
  S.open = null;
  render();
}

function autosize(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

function setSaveState(s) {
  saveState = s;
  const el = root.querySelector('[data-save-state]');
  if (el) el.textContent = s;
}

async function save(id, patch) {
  const x = D.byId.get(id);
  if (!x) return;
  Object.assign(x, patch);
  if ('formats' in patch) x.formats = patch.formats;
  if ('status' in patch) { x.stage = ST_G[x.status]; if (x.status === 'posted' && !x.posted_at) { x.posted_at = x.publish_on || new Date().toISOString(); x.ps = dk(x.posted_at); } }
  for (const [k, d] of [['shoot_on', 'sh'], ['publish_on', 'pb'], ['deadline', 'dl']]) if (k in patch) x[d] = dk(patch[k]);
  if ('script' in patch) {
    const w = String(patch.script || '').trim();
    x.words = w ? w.split(/\s+/).length : 0;
    x.head = w.replace(/[#>*_`[\]]|\(https?:\/\/[^)]*\)/g, '').replace(/\s+/g, ' ').slice(0, 220);
    const f = full.get(id); if (f) f.script = patch.script;
  }
  if ('files_url' in patch) { const f = full.get(id); if (f) f.files_url = patch.files_url; x.files = !!patch.files_url; }
  setSaveState('Зберігаю…');
  if (MOCK) { setSaveState('Збережено (демо, лише на цій сторінці)'); return; }
  try {
    const { data, error } = await sb.rpc('content_set', { p_id: id, p: patch });
    if (error) throw error;
    if (data && data.ok === false) throw new Error('запис не знайдено');
    setSaveState('Збережено');
    try { localStorage.removeItem(CACHE); } catch { /* */ }
  } catch (e) {
    setSaveState(`Не збереглось: ${e.message || e}`);
  }
}

let pendingScript = null;
function queueScript(id, text) {
  pendingScript = { id, text };
  setSaveState('Пишу…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 1000);
}
function flushSave() {
  clearTimeout(saveTimer);
  if (!pendingScript) return;
  const { id, text } = pendingScript;
  pendingScript = null;
  save(id, { script: text });
}

function insertMd(ta, k) {
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
  const sel = v.slice(s, e);
  const lineStart = v.lastIndexOf('\n', s - 1) + 1;
  let nv, cs, ce;
  if (k === 'b') { nv = `${v.slice(0, s)}**${sel || 'жирний'}**${v.slice(e)}`; cs = s + 2; ce = cs + (sel || 'жирний').length; }
  else {
    const pre = { h: '## ', l: '- ', q: '> 🎬 ', c: '- [ ] ' }[k];
    nv = v.slice(0, lineStart) + pre + v.slice(lineStart);
    cs = ce = e + pre.length;
  }
  ta.value = nv;
  ta.focus();
  ta.setSelectionRange(cs, ce);
  queueScript(S.open, nv);
}

async function addNew() {
  const title = prompt('Назва нового відео');
  if (!title || !title.trim()) return;
  const status = S.tab === 'ideas' ? 'idea' : 'todo';
  const fmt = S.fmt && S.fmt !== '-' ? [S.fmt] : [];
  let id;
  if (MOCK) {
    id = Math.max(0, ...D.items.map((x) => x.id)) + 1;
  } else {
    const { data, error } = await sb.rpc('content_add', { p: { title: title.trim(), status, formats: fmt } });
    if (error || !data?.ok) { alert(`Не вдалось додати: ${error?.message || data?.error || ''}`); return; }
    id = data.id;
  }
  const now = new Date().toISOString();
  const raw = { id, title: title.trim(), status, formats: fmt, topic: S.topic && S.topic !== '-' ? S.topic : null, created_at: now, updated_at: now, words: 0, head: '', src: 'life' };
  const [x] = prep({ items: [raw] }).items;
  D.items.unshift(x);
  D.byId.set(id, x);
  if (raw.topic && !MOCK) sb.rpc('content_set', { p_id: id, p: { topic: raw.topic } });
  full.set(id, { script: '', kids: [] });
  if (!TABS.find((tb) => tb.k === S.tab).stages.includes(x.stage)) S.tab = 'all';
  await openItem(id);
  S.edit = true;
  render();
  root.querySelector('[data-script]')?.focus();
}

async function delItem(id) {
  const x = D.byId.get(id);
  if (!x || !confirm(`Видалити «${x.title}»? Сценарій теж зникне.`)) return;
  let row = null;
  if (!MOCK) {
    const { data, error } = await sb.rpc('content_delete', { p_id: id });
    if (error) { alert(`Не вдалось видалити: ${error.message}`); return; }
    row = data?.row;
  }
  D.items = D.items.filter((i) => i.id !== id);
  D.byId.delete(id);
  S.open = null;
  render();
  toast(`Видалено «${x.title}»`, row ? async () => {
    const { error } = await sb.rpc('content_restore', { p: row });
    if (error) { alert(`Не вдалось повернути: ${error.message}`); return; }
    full.delete(id);
    await load();
  } : () => { D.items.unshift(x); D.byId.set(id, x); render(); });
}

function toast(text, undo) {
  root.querySelector('.ct-toast')?.remove();
  root.insertAdjacentHTML('beforeend', `<div class="ct-toast" role="status"><span>${esc(text)}</span><button type="button">Повернути</button></div>`);
  const el = root.querySelector('.ct-toast');
  el.querySelector('button').addEventListener('click', () => { el.remove(); undo(); });
  setTimeout(() => el.remove(), 8000);
}

// ---------- події ----------
function bind() {
  root.addEventListener('click', (e) => {
    if (!D) return;
    const a = e.target.closest('a');
    if (a) return;
    const t = e.target.closest('[data-tab], [data-layout], [data-more], [data-open], [data-sort], [data-new], [data-close], [data-edit], [data-fmtt], [data-del], [data-ins], [data-link], [data-unlink]');
    if (!t) return;
    if (t.dataset.tab) { S.tab = t.dataset.tab; S.more = {}; savePrefs(); render(); }
    else if (t.dataset.layout) { S.layout = t.dataset.layout; savePrefs(); render(); }
    else if (t.dataset.more) { S.more[t.dataset.more] = true; refreshMain(); }
    else if (t.dataset.sort) { if (S.sort === t.dataset.sort) S.dir = -S.dir; else { S.sort = t.dataset.sort; S.dir = 1; } savePrefs(); refreshMain(); }
    else if (t.dataset.open) openItem(+t.dataset.open);
    else if (t.dataset.new != null) addNew();
    else if (t.dataset.close != null) closeItem();
    else if (t.dataset.edit) { flushSave(); S.edit = t.dataset.edit === '1'; const y = root.querySelector('.ct-sheet')?.scrollTop; render(); const sh = root.querySelector('.ct-sheet'); if (sh && y != null) sh.scrollTop = y; autosize(root.querySelector('.ct-title')); if (S.edit) { const ta = root.querySelector('[data-script]'); autosize(ta); ta?.focus(); } }
    else if (t.dataset.fmtt) {
      const x = D.byId.get(S.open);
      const k = t.dataset.fmtt;
      const f = x.formats.includes(k) ? x.formats.filter((v) => v !== k) : [...x.formats, k];
      t.classList.toggle('on'); t.setAttribute('aria-pressed', String(f.includes(k)));
      save(S.open, { formats: f });
    } else if (t.dataset.del != null) delItem(S.open);
    else if (t.dataset.link) linkPost(S.open, t.dataset.link, true);
    else if (t.dataset.unlink) linkPost(S.open, t.dataset.unlink, false);
    else if (t.dataset.ins) { const ta = root.querySelector('[data-script]'); if (ta) insertMd(ta, t.dataset.ins); }
  });
  root.addEventListener('change', (e) => {
    const el = e.target;
    if (el.matches('[data-group]')) { S.group = el.value; savePrefs(); refreshMain(); return; }
    if (el.matches('[data-fmt]')) { S.fmt = el.value; refreshMain(); return; }
    if (el.matches('[data-topic]')) { S.topic = el.value; refreshMain(); return; }
    if (S.open == null || !el.dataset.f) return;
    const k = el.dataset.f;
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (k === 'topic') { const back = Object.entries(TOPIC_T).find(([, tt]) => tt === v.trim()); v = back ? back[0] : v.trim(); }
    if (k === 'title') { v = v.replace(/\s*\n\s*/g, ' ').trim(); if (!v) return; }
    if (k === 'files_url' && v && !/^https?:\/\//.test(v)) { setSaveState('Посилання має починатись з https://'); return; }
    if (k === 'status') el.className = `st-${v}`;
    save(S.open, { [k]: v });
  });
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('[data-q]')) {
      S.q = el.value;
      const pos = el.selectionStart;
      refreshMain();
      const q = root.querySelector('[data-q]');
      q.focus(); q.setSelectionRange(pos, pos);
    } else if (el.matches('[data-script]')) { autosize(el); queueScript(S.open, el.value); }
    else if (el.matches('.ct-title')) autosize(el);
  });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.open != null) { e.preventDefault(); closeItem(); return; }
    if (e.target.matches('.ct-title') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.ct-tr[data-open]')) { e.preventDefault(); openItem(+e.target.dataset.open); }
  });
  // Esc працює й тоді, коли фокус поза розділом
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.open != null && root.isConnected && !root.contains(e.target) && !root.closest('[hidden]')) closeItem();
  });
  window.addEventListener('pagehide', flushSave);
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
  if (!MOCK && !pendingScript && S.open == null) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); } catch { /* */ }
  D = null;
}
