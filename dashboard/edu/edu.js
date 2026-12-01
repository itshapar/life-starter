// LIFE «Навчання»: курси й уроки окремо від «Контенту».
// «є контент, є навчання, це дві окремі речі… можуть бути пов'язані, але це різні секшени, які живуть окремо».
// Сценарії уроків пишуться тут.
// Екрани: усі продукти групами (роблю, доступні учням, матеріали, у планах, архів) і пошук по всіх уроках;
// продукт = опис і план, модулі з уроками; урок = аркуш з властивостями і редактором сценарію (markdown, автозбереження).
// Дані: RPC edu_overview() (без тексту сценаріїв), edu_get(id), edu_lesson_set / edu_lesson_add /
// edu_course_set / edu_course_add ( лише is_owner()).
// Демо: /demo/edu.json (tools/demo_edu.py).
// Урок як на навчальній платформі (edu_lessons.blocks): відео з сервісу відео (обкладинка, тап грає відео прямо
// в уроці: /share/<id>?bare=1 з ключем власника), текст, домашка, конспект, матеріали. Структура, сценарій і статус у LIFE.
// Сторінка курсу: зміст модулів (стрибок) і модулі згорнутими групами, відкритий поточний; в уроці «‹ ›» між уроками.

const CACHE = 'life.edu.v1';
const DAY = 864e5;
// сервіс відео (свій хостинг відео з плеєром, як Loom): адреса з config.js (viewerUrl), порожньо = вимкнено
const PH = String(window.LIFE_CONFIG?.viewerUrl || '').trim().replace(/\/+$/, '');
const MOD_KEY = 'life.edu.mod.'; // поточний модуль курсу: модуль останнього відкритого уроку

let root, sb, MOCK, fake;
let D = null;
let err = null;
const S = { course: null, open: null, edit: false, planEdit: false, q: '', only: 'all', more: {}, tab: 'lessons', mods: {}, sOpen: false, play: null };

const L_ST = [
  { k: 'idea', t: 'Ідея' }, { k: 'todo', t: 'До роботи' }, { k: 'draft', t: 'Чернетка' }, { k: 'script', t: 'Сценарій готовий' },
  { k: 'record', t: 'Записати' }, { k: 'edit', t: 'Монтаж' }, { k: 'done', t: 'Готово' }, { k: 'skip', t: 'Не буде' },
];
const L_T = Object.fromEntries(L_ST.map((s) => [s.k, s.t]));
const OPEN_ST = new Set(['todo', 'draft', 'script', 'record', 'edit']);
const C_ST = [{ k: 'making', t: 'Роблю' }, { k: 'live', t: 'Доступний учням' }, { k: 'idea', t: 'У планах' }, { k: 'archive', t: 'Архів' }];
const C_T = Object.fromEntries(C_ST.map((s) => [s.k, s.t]));
const KINDS = [
  { k: 'course', t: 'Курс' }, { k: 'mini', t: 'Міні-курс' }, { k: 'intensive', t: 'Інтенсив' }, { k: 'lecture', t: 'Міні-лекція' },
  { k: 'notes', t: 'Матеріали' }, { k: 'service', t: 'Службове' }, { k: 'other', t: 'Інше' },
];
const K_T = Object.fromEntries(KINDS.map((s) => [s.k, s.t]));
// групи головного екрана: що робиш зараз першим, архів останнім
const GROUPS = [
  { k: 'making', t: 'Роблю зараз', f: (c) => c.status === 'making' },
  { k: 'live', t: 'Доступні учням', f: (c) => c.status === 'live' && !['notes', 'service'].includes(c.kind) },
  { k: 'notes', t: 'Матеріали й службове', f: (c) => c.status === 'live' && ['notes', 'service'].includes(c.kind) },
  { k: 'idea', t: 'У планах', f: (c) => c.status === 'idea' },
  { k: 'archive', t: 'Архів', f: (c) => c.status === 'archive' },
];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:|tel:|#)/i.test(s) ? s : '#'; };
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const dd = (iso) => { if (!iso) return ''; const x = new Date(iso); return `${x.getDate()} ${MON[x.getMonth()]}${x.getFullYear() !== new Date().getFullYear() ? ` ${x.getFullYear()}` : ''}`; };
const fmtW = (n) => (n >= 1e4 ? `${Math.round(n / 1e3)} тис.` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace('.', ',')} тис.` : String(n || 0));
const mins = (w) => Math.max(1, Math.round(w / 130)); // ~130 слів на хвилину розмовного темпу

const SVG = {
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  ext: '<path d="M14 5h5v5M19 5l-8 8M17 14v4a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  slides: '<rect x="3.5" y="5" width="17" height="11" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 16v3.5M8.5 19.5h7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  chev: '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M16 16l4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  prev: '<path d="M14.5 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  next: '<path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  hw: '<path d="M8 4.5h8M9 4.5v2h6v-2M6.5 6.5h11v13h-11z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M9.5 12.5l2 2 3.5-4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  file: '<path d="M7 3.5h7l4 4v13H7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 3.5v4h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  link: '<path d="M10 14a3.5 3.5 0 0 0 5 0l3-3a3.5 3.5 0 0 0-5-5l-1 1M14 10a3.5 3.5 0 0 0-5 0l-3 3a3.5 3.5 0 0 0 5 5l1-1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  notes: '<path d="M5.5 4.5h9l4 4v11h-13z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.5 11h7M8.5 14h7M8.5 17h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[k]}</svg>`;

// ---------- markdown (той самий діалект, що в «Контенті») ----------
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
    // картинка окремим рядком (тексти платформи): лише https
    if ((m = ln.match(/^!\[([^\]]*)\]\((https:\/\/[^)\s]+)\)\s*$/))) { out.push(`<figure class="eu-img"><img src="${esc(m[2])}" alt="${esc(m[1])}" loading="lazy" decoding="async" data-drop></figure>`); i++; continue; }
    if (ln.startsWith('>')) {
      const q = [];
      while (i < L.length && L[i].startsWith('>')) { q.push(L[i].replace(/^>\s?/, '')); i++; }
      const em = q[0].match(/^(\p{Extended_Pictographic}[\u{FE0F}\u{200D}\u{1F3FB}-\u{1F3FF}\p{Extended_Pictographic}]*)\s+(.*)$/u);
      const body = (em ? [em[2], ...q.slice(1)] : q).map((x) => mdInline(x)).join('<br>');
      out.push(em ? `<div class="eu-call"><span class="eu-call-i">${em[1]}</span><div>${body}</div></div>` : `<blockquote>${body}</blockquote>`);
      continue;
    }
    if (/^\|.*\|\s*$/.test(ln)) {
      const rows = [];
      while (i < L.length && /^\|.*\|\s*$/.test(L[i])) { rows.push(L[i]); i++; }
      const cells = (r) => r.trim().slice(1, -1).split('|').map((c) => c.trim());
      const body = rows.filter((r) => !/^\|\s*:?-{2,}/.test(r));
      out.push(`<div class="eu-tw"><table>${body.map((r, k) => `<tr>${cells(r).map((c) => (k === 0 ? `<th>${mdInline(c)}</th>` : `<td>${mdInline(c)}</td>`)).join('')}</tr>`).join('')}</table></div>`);
      continue;
    }
    if (/^\s*([-*]|\d+[.)])\s+/.test(ln)) {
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
        html += `<li${cb ? ' class="eu-cb"' : ''}>${cb ? `<span class="eu-box${cb[1].trim() ? ' on' : ''}"></span>${mdInline(cb[2])}` : mdInline(it.t)}`;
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
function prep(raw) {
  const courses = (raw.courses || []).map((c) => ({ ...c, lessons: [] }));
  const byC = new Map(courses.map((c) => [c.id, c]));
  const lessons = (raw.lessons || []).map((l) => ({ ...l, words: l.words || 0 }));
  for (const l of lessons) byC.get(l.course_id)?.lessons.push(l);
  for (const c of courses) stats(c);
  return { courses, byC, lessons, byL: new Map(lessons.map((l) => [l.id, l])), at: raw.at, cheat: raw.cheat || null };
}
function stats(c) {
  const ls = c.lessons.filter((l) => l.status !== 'skip');
  c.n = ls.length;
  c.done = ls.filter((l) => l.status === 'done').length;
  c.open = ls.filter((l) => OPEN_ST.has(l.status)).length;
  c.words = ls.reduce((s, l) => s + l.words, 0);
  c.last = c.lessons.reduce((m, l) => (l.updated_at > m ? l.updated_at : m), c.updated_at || '');
}
const sortL = (a, b) => a.module_sort - b.module_sort || a.sort - b.sort || a.id - b.id;

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('edu_overview');
      if (error) throw error;
      raw = data;
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data: raw })); } catch { /* */ }
    }
    D = prep(raw);
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  render();
}

// ---------- головний екран ----------
const stPill = (s) => `<span class="eu-st st-${kls(s)}">${esc(L_T[s] || s)}</span>`;
function bar(c) {
  if (!c.n) return '';
  const w = (k) => (100 * c.lessons.filter((l) => l.status === k).length) / c.n;
  return `<span class="eu-bar" title="${c.done} з ${c.n} готово">${['done', 'edit', 'record', 'script', 'draft', 'todo'].map((k) => (w(k) ? `<i class="st-${k}" style="width:${w(k).toFixed(2)}%"></i>` : '')).join('')}</span>`;
}
function courseCard(c) {
  const meta = [K_T[c.kind], c.n ? `${c.n} ${plural(c.n, 'урок', 'уроки', 'уроків')}` : 'уроків ще немає', c.words ? `${fmtW(c.words)} слів` : '', c.price ? `$${c.price}` : ''].filter(Boolean);
  const todo = c.status === 'making' ? `${c.done} з ${c.n} готово${c.open ? ` · ${c.open} в роботі` : ''}` : '';
  return `<button type="button" class="eu-cc s-${kls(c.status)}" data-course="${esc(c.id)}">
    <span class="eu-cc-t">${esc(c.title)}</span>
    ${c.about ? `<span class="eu-cc-a">${esc(c.about)}</span>` : ''}
    <span class="eu-cc-m">${meta.map((m) => `<span>${esc(m)}</span>`).join('')}</span>
    ${todo ? `<span class="eu-cc-p">${bar(c)}<em>${esc(todo)}</em></span>` : ''}
  </button>`;
}
function summary() {
  const live = D.courses.filter((c) => c.status === 'live' && !['notes', 'service'].includes(c.kind));
  const all = D.lessons.filter((l) => l.status !== 'skip');
  const open = all.filter((l) => OPEN_ST.has(l.status));
  const words = all.reduce((s, l) => s + l.words, 0);
  const kpi = (v, t) => `<div class="eu-kpi"><b>${v}</b><span>${esc(t)}</span></div>`;
  return `<div class="card eu-sum"><div class="eu-kpis">
    ${kpi(live.length, `${plural(live.length, 'продукт', 'продукти', 'продуктів')} доступно учням`)}
    ${kpi(all.length, plural(all.length, 'урок і сторінка', 'уроки й сторінки', 'уроків і сторінок'))}
    ${kpi(fmtW(words), 'слів у сценаріях')}
    ${kpi(open.length, `${plural(open.length, 'урок', 'уроки', 'уроків')} у роботі`)}
  </div></div>`;
}
function searchHits() {
  const q = S.q.trim().toLowerCase();
  if (q.length < 2) return '';
  const hits = D.lessons.filter((l) => `${l.title} ${l.module || ''} ${l.head || ''}`.toLowerCase().includes(q));
  const show = hits.slice(0, S.more.q ? 200 : 30);
  return `<section class="card eu-hits"><h2>Знайдено ${hits.length}</h2>
    ${hits.length ? `<div class="eu-list">${show.map((l) => row(l, true)).join('')}</div>` : '<p class="eu-empty">Нічого. Пошук іде по назвах уроків, модулях і початку сценарію.</p>'}
    ${hits.length > show.length ? `<button type="button" class="eu-more" data-more="q">Показати ще ${hits.length - show.length}</button>` : ''}
  </section>`;
}
// «Я вчуся» окремим розділом (study/study.js), тут лише курси, які робиш для інших.

function home() {
  const groups = GROUPS.map((g) => ({ ...g, list: D.courses.filter(g.f) })).filter((g) => g.list.length);
  return `${summary()}
    <div class="eu-bar-row">
      <label class="eu-q">${ic('search')}<input data-q type="search" value="${esc(S.q)}" placeholder="Знайти урок у всіх продуктах" autocomplete="off"></label>
      <button type="button" class="eu-new" data-new-course>${ic('plus')}Новий продукт</button>
    </div>
    <div class="eu-hits-w">${searchHits()}</div>
    ${groups.map((g) => `<section class="eu-g g-${g.k}">
      <h2 class="eu-gh">${esc(g.t)}<span>${g.list.length}</span></h2>
      ${g.k === 'archive' ? `<details class="eu-arch"><summary>Показати архів</summary><div class="eu-grid">${g.list.map(courseCard).join('')}</div></details>` : `<div class="eu-grid${g.k === 'making' ? ' wide' : ''}">${g.list.map(courseCard).join('')}</div>`}
    </section>`).join('')}`;
}

// ---------- продукт ----------
function row(l, withCourse) {
  const c = D.byC.get(l.course_id);
  const empty = !l.words && !l.plat;
  return `<div class="eu-row" role="button" tabindex="0" data-open="${l.id}">
    <span class="eu-row-t">${esc(l.title)}${withCourse ? `<em>${esc(c?.title || '')}${l.module ? ` · ${esc(l.module)}` : ''}</em>` : ''}</span>
    <span class="eu-row-m">${l.video ? `<span title="Є відео">${ic('play')}${l.pv > 1 ? `<i>${l.pv}</i>` : ''}</span>` : ''}${l.hw ? `<span title="Є домашнє завдання">${ic('hw')}</span>` : ''}${l.slides ? `<span title="Є презентація">${ic('slides')}</span>` : ''}${l.words ? `<span class="w">${fmtW(l.words)} сл.</span>` : empty ? '<span class="w muted">порожньо</span>' : ''}</span>
    ${stPill(l.status)}
  </div>`;
}
// модулі курсу в порядку уроків; поточний = модуль останнього відкритого уроку, інакше перший з незробленим
function modsOf(ls) {
  const mods = [];
  for (const l of ls) {
    const k = l.module || 'Без модуля';
    if (!mods.length || mods[mods.length - 1].k !== k) mods.push({ k, list: [] });
    mods[mods.length - 1].list.push(l);
  }
  return mods;
}
function curMod(c, mods) {
  let k = null;
  try { k = localStorage.getItem(MOD_KEY + c.slug); } catch { /* */ }
  if (k && mods.some((m) => m.k === k)) return k;
  return (mods.find((m) => m.list.some((l) => OPEN_ST.has(l.status))) || mods[0])?.k;
}
function openMods(c, mods) {
  if (!S.mods[c.id]) S.mods[c.id] = new Set([curMod(c, mods)]);
  return S.mods[c.id];
}
function modsHtml(c, mods) {
  if (!mods.length) return `<p class="eu-empty">${S.only === 'open' ? 'Усе готово.' : 'Уроків ще немає.'}</p>`;
  if (mods.length === 1) return `<div class="eu-list">${mods[0].list.map((l) => row(l)).join('')}</div>`;
  const op = openMods(c, mods);
  const cur = curMod(c, mods);
  const cnt = (m) => { const n = m.list.filter((l) => l.status !== 'skip').length; const d = m.list.filter((l) => l.status === 'done').length; return c.status === 'making' ? `${d}/${n}` : String(m.list.length); };
  const toc = `<nav class="eu-toc" aria-label="Модулі курсу">${mods.map((m, i) => `<button type="button" data-jump="${i}" class="${m.k === cur ? 'cur' : ''}"><b>${i + 1}</b><span>${esc(m.k)}</span><em>${cnt(m)}</em></button>`).join('')}</nav>`;
  const groups = mods.map((m, i) => `<details class="eu-mod${m.k === cur ? ' cur' : ''}" data-mod="${esc(m.k)}" id="eu-mod-${c.id}-${i}"${op.has(m.k) ? ' open' : ''}>
      <summary><b>${i + 1}</b><span class="eu-mod-t">${esc(m.k)}</span><em>${m.list.length} ${plural(m.list.length, 'урок', 'уроки', 'уроків')}</em>${ic('chev')}</summary>
      <div class="eu-list">${m.list.map((l) => row(l)).join('')}</div>
    </details>`).join('');
  return `<div class="eu-mw">${toc}<div class="eu-mgs">${groups}</div></div>`;
}
function coursePage() {
  const c = D.byC.get(S.course);
  if (!c) { S.course = null; return home(); }
  const opt = (v, t, cur) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`;
  let ls = [...c.lessons].sort(sortL);
  if (S.only === 'open') ls = ls.filter((l) => OPEN_ST.has(l.status) || l.status === 'idea');
  const mods = modsOf(ls);
  const plan = c.plan || '';
  const planOpen = S.planEdit || !c.n; // уроки головне, опис розгортається на вимогу
  return `<div class="eu-crumb"><button type="button" class="eu-back" data-home>${ic('back')}<span>Усі продукти</span></button><span class="eu-save" data-save-state>${esc(saveState)}</span></div>
    <section class="card eu-head">
      <textarea class="eu-ctitle" data-cf="title" rows="1" maxlength="200">${esc(c.title)}</textarea>
      <div class="eu-cprops">
        <select data-cf="kind" aria-label="Тип">${KINDS.map((k) => opt(k.k, k.t, c.kind)).join('')}</select>
        <select data-cf="status" class="cs-${kls(c.status)}" aria-label="Стан">${C_ST.map((k) => opt(k.k, k.t, c.status)).join('')}</select>
        <label class="eu-price">$<input data-cf="price" inputmode="decimal" value="${esc(c.price ?? '')}" placeholder="ціна"></label>
      </div>
      <input class="eu-about" data-cf="about" value="${esc(c.about || '')}" placeholder="Коротко: для кого і що дає" maxlength="600">
      ${c.n ? `<div class="eu-prog">${c.status === 'making' ? `${bar(c)}<span><b>${c.done}</b> з ${c.n} готово${c.open ? ` · ${c.open} в роботі` : ''}` : `<span>${c.n} ${plural(c.n, 'урок', 'уроки', 'уроків')}`}${c.words ? ` · ${fmtW(c.words)} слів, ~${fmtW(mins(c.words))} хв` : ''}</span></div>` : ''}
    </section>
    <section class="card eu-mods">
      <div class="eu-mods-h"><h2>Уроки</h2>
        <span class="eu-seg"><button type="button" class="${S.only === 'all' ? 'on' : ''}" data-only="all">Усі</button><button type="button" class="${S.only === 'open' ? 'on' : ''}" data-only="open">Не готові</button></span>
        <button type="button" class="eu-new" data-new-lesson>${ic('plus')}Новий урок</button>
      </div>
      ${modsHtml(c, mods)}
    </section>
    <details class="card eu-plan"${planOpen ? ' open' : ''}>
      <summary><h2>Опис і план</h2><span class="eu-seg"><button type="button" class="${!S.planEdit ? 'on' : ''}" data-pedit="0">Перегляд</button><button type="button" class="${S.planEdit ? 'on' : ''}" data-pedit="1">Редагувати</button></span></summary>
      ${S.planEdit ? `<textarea class="eu-ed" data-plan placeholder="Для кого, що дає, план уроків, чекліст запуску">${esc(plan)}</textarea><p class="eu-hint">Зберігається само за секунду після останньої правки.</p>`
        : plan.trim() ? `<div class="eu-md">${md(plan)}</div>` : '<button type="button" class="eu-empty-s" data-pedit="1">Опису ще немає. Написати</button>'}
    </details>`;
}

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  root.innerHTML = `<div class="eu-root">${err ? `<p class="eu-warn">${esc(err)}</p>` : ''}${S.course != null ? coursePage() : home()}</div>${S.open != null ? sheet() : ''}`;
  root.querySelectorAll('.eu-ctitle, .eu-ltitle').forEach(autosize);
  // зміст модулів закріплюється під шапкою дашборда
  const head = document.querySelector('#main > .top');
  root.style.setProperty('--eu-head', `${head && getComputedStyle(head).position === 'sticky' ? head.offsetHeight : 0}px`);
  document.documentElement.classList.toggle('eu-lock', S.open != null);
  const vf = root.querySelector('[data-vframe]');
  if (vf) mountFrame(vf);
}
// ---------- урок ----------
const full = new Map();
let saveState = '';
function sheet() {
  const l = D.byL.get(S.open);
  if (!l) return '';
  const c = D.byC.get(l.course_id);
  const f = full.get(l.id);
  const script = f ? f.script || '' : null;
  const mods = [...new Set(c.lessons.map((x) => x.module).filter(Boolean))];
  const opt = (v, t, cur) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(t)}</option>`;
  const link = (k, ph) => `<input type="url" data-f="${k}" value="${esc(f?.[k] || '')}" placeholder="${ph}">${f?.[k] ? `<a href="${esc(safeUrl(f[k]))}" target="_blank" rel="noopener noreferrer" title="Відкрити">${ic('ext')}</a>` : ''}`;
  const { list, i } = siblings(l);
  const inMod = list.filter((x) => (x.module || '') === (l.module || ''));
  const blocks = f?.blocks || [];
  const hasVid = blocks.some((b) => b.t === 'video');
  const scriptBody = script == null ? '<div class="skel" aria-busy="true"><i></i><i></i></div>'
    : S.edit ? `<div class="eu-tb">${[['h', 'Заголовок'], ['b', 'Жирний'], ['l', 'Список'], ['q', 'Екран'], ['c', 'Чекбокс']].map(([k, t]) => `<button type="button" data-ins="${k}">${t}</button>`).join('')}</div>
            <textarea class="eu-ed" data-script spellcheck="true" placeholder="## Хук, - список, > 🖥 що на екрані, **теза**">${esc(script)}</textarea>
            <p class="eu-hint">Зберігається само за секунду після останньої правки.</p>`
      : script.trim() ? `<div class="eu-md">${md(script)}</div>` : '<button type="button" class="eu-empty-s" data-edit="1">Сценарію ще немає. Написати</button>';
  const seg = `<span class="eu-seg"><button type="button" class="${!S.edit ? 'on' : ''}" data-edit="0">Перегляд</button><button type="button" class="${S.edit ? 'on' : ''}" data-edit="1">Редагувати</button></span>`;
  const sTitle = blocks.length ? 'Сценарій і нотатки' : 'Сценарій';
  const words = l.words ? ` <em>${fmtW(l.words)} слів · ~${mins(l.words)} хв</em>` : '';
  // урок з платформи: зверху те, що бачить учень; сценарій (сирі нотатки автора) згорнутий нижче
  const scriptSec = blocks.length
    ? `<details class="eu-script eu-sdet"${S.sOpen || S.edit ? ' open' : ''} data-sdet><summary><h3>${sTitle}${words}</h3>${seg}${ic('chev')}</summary>${scriptBody}</details>`
    : `<section class="eu-script"><div class="eu-script-h"><h3>${sTitle}${words}</h3>${seg}</div>${scriptBody}</section>`;
  return `<div class="eu-page" role="dialog" aria-modal="true" aria-label="${esc(l.title)}">
    <div class="eu-page-bg" data-close></div>
    <article class="eu-sheet" tabindex="-1">
      <div class="eu-page-top">
        <button type="button" class="eu-back" data-close>${ic('back')}<span>${esc(c.title)}</span></button>
        <span class="eu-save" data-save-state>${esc(saveState)}</span>
        <span class="navpair sm"><button type="button" data-go="-1" aria-label="Попередній урок" title="${esc(list[i - 1]?.title || '')}"${i > 0 ? '' : ' disabled'}>${ic('prev')}</button><button type="button" data-go="1" aria-label="Наступний урок" title="${esc(list[i + 1]?.title || '')}"${i < list.length - 1 ? '' : ' disabled'}>${ic('next')}</button></span>
      </div>
      <p class="eu-lmod">${l.module ? `<span>${esc(l.module)}</span>` : ''}<span>Урок ${inMod.indexOf(l) + 1} з ${inMod.length}</span></p>
      <textarea class="eu-ltitle" data-f="title" rows="1" maxlength="300">${esc(l.title)}</textarea>
      ${f == null && l.plat ? '<div class="skel" aria-busy="true"><i></i><i></i></div>' : blocks.length ? `<div class="eu-blocks">${blocks.map((b, k) => block(b, k, blocks, f)).join('')}</div>
        <p class="eu-src">З навчальної платформи${f.platform_at ? `, імпорт ${dd(f.platform_at)}` : ''}</p>` : ''}
      <dl class="eu-props">
        <dt>Статус</dt><dd><select data-f="status" class="st-${kls(l.status)}">${L_ST.map((s) => opt(s.k, s.t, l.status)).join('')}</select></dd>
        <dt>Модуль</dt><dd><input data-f="module" list="eu-mods" value="${esc(l.module || '')}" placeholder="Без модуля" maxlength="120"><datalist id="eu-mods">${mods.map((m) => `<option value="${esc(m)}">`).join('')}</datalist></dd>
        ${hasVid ? '' : `<dt>Відео</dt><dd class="eu-lnk">${link('video_url', 'Посилання на готове відео')}</dd>`}
        <dt>Презентація</dt><dd class="eu-lnk">${link('slides_url', 'Посилання на слайди')}</dd>
        <dt>Файли</dt><dd class="eu-lnk">${link('files_url', 'Сирі файли для монтажу')}</dd>
        ${f?.content ? `<dt>Контент</dt><dd><span class="eu-chip">Пов'язане відео: ${esc(f.content.title)}</span></dd>` : ''}
      </dl>
      ${scriptSec}
    </article>
  </div>`;
}
// сусіди уроку в курсі (той самий порядок, що на сторінці курсу, без фільтра «Не готові»)
function siblings(l) {
  const list = [...(D.byC.get(l.course_id)?.lessons || [])].sort(sortL);
  return { list, i: list.indexOf(l) };
}
const hms = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
function block(b, k, all, f) {
  if (b.t === 'video') {
    const vids = all.filter((x) => x.t === 'video');
    const n = vids.indexOf(b);
    const id = /^[0-9a-f]{32}$/.test(b.id) ? b.id : '';
    if (!id) return '';
    if (S.play === id) return `<div class="eu-vframe" data-vframe="${id}"><p>Відкриваю плеєр…</p></div>`;
    return `<button type="button" class="eu-vid" data-play="${id}" aria-label="Дивитись відео${vids.length > 1 ? ` ${n + 1} з ${vids.length}` : ''}">
      <img src="${PH}/poster/${id}.jpg" alt="" loading="lazy" decoding="async" data-drop>
      <span class="eu-vid-p">${ic('play')}</span>
      <span class="eu-vid-m">${vids.length > 1 ? `<span>Відео ${n + 1} з ${vids.length}</span>` : ''}${b.dur ? `<span>${hms(b.dur)}</span>` : ''}</span>
    </button>`;
  }
  if (b.t === 'text') return `<div class="eu-md eu-btext">${md(b.md)}</div>`;
  if (b.t === 'button' || b.t === 'link') return `<a class="eu-lbtn" href="${esc(safeUrl(b.url))}" target="_blank" rel="noopener noreferrer">${ic(b.t === 'link' ? 'play' : 'ext')}<span>${esc(b.text || b.title || 'Відкрити')}</span></a>`;
  if (b.t === 'homework') return `<section class="eu-hw"><h3>${ic('hw')}Домашнє завдання</h3><div class="eu-md">${md(b.md)}</div></section>`;
  if (b.t === 'notes') {
    const n = f?.notes?.[String(b.id)];
    return `<details class="eu-notes"><summary>${ic('notes')}<span>${esc(b.title || 'Конспект')}</span>${ic('chev')}</summary>
      ${n?.script ? `<div class="eu-md">${md(n.script)}</div>` : `<button type="button" class="eu-empty-s" data-open="${+b.id}">Відкрити конспект</button>`}
    </details>`;
  }
  if (b.t === 'files') {
    return `<section class="eu-files"><h3>Матеріали</h3><ul>${(b.items || []).map((x) => `<li><a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${ic(x.kind === 'file' ? 'file' : 'link')}<span>${esc(x.title)}</span><em>${esc(host(x.url))}</em></a></li>`).join('')}</ul></section>`;
  }
  return '';
}

// ---------- відео в уроці ----------
// Тап по обкладинці ставить на її місце рамку сервісу відео /share/<id>?bare=1 (лише плеєр на всю рамку, стартує сам,
// продовжує з місця, де зупинився) з ключем власника з /api/life, як у розділі «Відео».
let own = null; // { key, exp }: ключ власника сервісу відео на 6 год, не зберігається
async function ownKey() {
  if (own && own.exp - Date.now() / 1000 > 900) return own;
  if (!PH) return null;
  const { data } = await sb.auth.getSession();
  const tok = data?.session?.access_token;
  if (!tok) return null;
  const r = await fetch(`${PH}/api/life`, { headers: { authorization: `Bearer ${tok}` }, cache: 'no-store' });
  if (!r.ok) return null;
  const d = await r.json();
  if (d.own && d.ownExp) own = { key: String(d.own), exp: +d.ownExp };
  return own;
}
const themeNow = () => { const t = document.documentElement.dataset.theme; return t === 'dark' || t === 'light' ? t : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); };
async function mountFrame(el) {
  const id = el.dataset.vframe;
  if (MOCK) { el.innerHTML = '<p>У демо відео не грає. У дашборді тут плеєр сервісу відео.</p>'; return; }
  let k = null;
  try { k = await ownKey(); } catch { /* без ключа сервіс відео відео не віддасть і скаже про це сам */ }
  if (!el.isConnected) return;
  const hash = [k ? `own=${encodeURIComponent(k.key)}` : '', `theme=${themeNow()}`].filter(Boolean).join('&');
  const l = D.byL.get(S.open);
  el.innerHTML = `<iframe src="${PH}/share/${esc(id)}?bare=1#${esc(hash)}" title="${esc(l?.title || 'Відео')}" allow="fullscreen; autoplay; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
}

async function openLesson(id) {
  if (S.open != null && S.open !== id) flushSave();
  S.open = id;
  S.edit = false;
  S.sOpen = false;
  S.play = null;
  saveState = '';
  const ol = D.byL.get(id), oc = ol && D.byC.get(ol.course_id);
  if (oc && ol.module) {
    try { localStorage.setItem(MOD_KEY + oc.slug, ol.module); } catch { /* */ }
    S.mods[oc.id]?.add(ol.module);
  }
  render();
  root.querySelector('.eu-sheet')?.focus?.();
  if (!full.has(id)) {
    try {
      let g;
      if (MOCK) {
        const l = D.byL.get(id);
        const notes = {};
        for (const b of l.blocks || []) if (b.t === 'notes' && D.byL.has(+b.id)) { const n = D.byL.get(+b.id); notes[String(b.id)] = { title: n.title, script: n.script || '' }; }
        g = { script: l.script || '', video_url: l.video_url || null, slides_url: l.slides_url || null, files_url: l.files_url || null, blocks: l.blocks || [], platform_at: l.platform_at || null, notes };
      }
      else {
        const { data, error } = await sb.rpc('edu_get', { p_id: id });
        if (error) throw error;
        g = data || {};
      }
      full.set(id, g);
    } catch (e) {
      full.set(id, { script: '' });
      saveState = 'Сценарій не завантажився';
    }
    if (S.open === id) render();
  }
}
function closeLesson() { flushSave(); S.open = null; S.play = null; render(); }
function goLesson(step) {
  const l = D.byL.get(S.open);
  if (!l) return;
  const { list, i } = siblings(l);
  const n = list[i + step];
  if (n) openLesson(n.id);
}

function autosize(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}
function setSaveState(s) {
  saveState = s;
  root.querySelectorAll('[data-save-state]').forEach((el) => { el.textContent = s; });
}
const words = (t) => { const w = String(t || '').trim(); return w ? w.split(/\s+/).length : 0; };

async function call(fn, args) {
  setSaveState('Зберігаю…');
  if (MOCK) { setSaveState('Збережено (демо, лише на цій сторінці)'); return true; }
  try {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw error;
    if (data && data.ok === false) throw new Error('запис не знайдено');
    setSaveState('Збережено');
    try { localStorage.removeItem(CACHE); } catch { /* */ }
    return true;
  } catch (e) {
    setSaveState(`Не збереглось: ${e.message || e}`);
    return false;
  }
}
function saveLesson(id, patch) {
  const l = D.byL.get(id);
  if (!l) return;
  Object.assign(l, patch);
  const f = full.get(id);
  if ('script' in patch) { l.words = words(patch.script); if (f) f.script = patch.script; }
  for (const k of ['video_url', 'slides_url', 'files_url']) if (k in patch && f) f[k] = patch[k];
  if ('video_url' in patch) l.video = !!patch.video_url;
  if ('slides_url' in patch) l.slides = !!patch.slides_url;
  l.updated_at = new Date().toISOString();
  stats(D.byC.get(l.course_id));
  return call('edu_lesson_set', { p_id: id, p: patch });
}
function saveCourse(id, patch) {
  const c = D.byC.get(id);
  if (!c) return;
  Object.assign(c, patch);
  return call('edu_course_set', { p_id: id, p: patch });
}

// автозбереження тексту: сценарій уроку або план продукту
let pending = null;
let saveTimer = null;
function queue(kind, id, text) {
  pending = { kind, id, text };
  setSaveState('Пишу…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 1000);
}
function flushSave() {
  clearTimeout(saveTimer);
  if (!pending) return;
  const { kind, id, text } = pending;
  pending = null;
  if (kind === 'plan') saveCourse(id, { plan: text });
  else saveLesson(id, { script: text });
}

function insertMd(ta, k) {
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
  const sel = v.slice(s, e);
  const lineStart = v.lastIndexOf('\n', s - 1) + 1;
  let nv, cs, ce;
  if (k === 'b') { nv = `${v.slice(0, s)}**${sel || 'теза'}**${v.slice(e)}`; cs = s + 2; ce = cs + (sel || 'теза').length; }
  else {
    const pre = { h: '## ', l: '- ', q: '> 🖥 ', c: '- [ ] ' }[k];
    nv = v.slice(0, lineStart) + pre + v.slice(lineStart);
    cs = ce = e + pre.length;
  }
  ta.value = nv;
  ta.focus();
  ta.setSelectionRange(cs, ce);
  queue('script', S.open, nv);
}

async function addLesson() {
  const c = D.byC.get(S.course);
  const title = prompt(`Назва нового уроку в «${c.title}»`);
  if (!title || !title.trim()) return;
  const last = [...c.lessons].sort(sortL).pop();
  const module = last?.module || null;
  let id;
  if (MOCK) id = Math.max(0, ...D.lessons.map((x) => x.id)) + 1;
  else {
    const { data, error } = await sb.rpc('edu_lesson_add', { p: { course_id: c.id, title: title.trim(), module, status: 'draft' } });
    if (error || !data?.ok) { alert(`Не вдалось додати: ${error?.message || data?.error || ''}`); return; }
    id = data.id;
  }
  const now = new Date().toISOString();
  const l = { id, course_id: c.id, module, module_sort: last?.module_sort ?? 1, sort: (last?.sort ?? 0) + 1, title: title.trim(), status: 'draft', words: 0, head: '', updated_at: now };
  D.lessons.push(l); D.byL.set(id, l); c.lessons.push(l); stats(c);
  full.set(id, { script: '' });
  S.only = 'all';
  await openLesson(id);
  S.edit = true;
  render();
  root.querySelector('[data-script]')?.focus();
}
async function addCourse() {
  const title = prompt('Назва нового навчального продукту');
  if (!title || !title.trim()) return;
  let id;
  if (MOCK) id = Math.max(0, ...D.courses.map((x) => x.id)) + 1;
  else {
    const { data, error } = await sb.rpc('edu_course_add', { p: { title: title.trim(), kind: 'mini' } });
    if (error || !data?.ok) { alert(`Не вдалось додати: ${error?.message || data?.error || ''}`); return; }
    id = data.id;
  }
  const c = { id, slug: `new-${id}`, title: title.trim(), kind: 'mini', status: 'idea', lessons: [], updated_at: new Date().toISOString() };
  stats(c);
  D.courses.unshift(c); D.byC.set(id, c);
  S.course = id; S.planEdit = true;
  render();
  root.querySelector('[data-plan]')?.focus();
}
// Видаляти уроки з дашборда не можна: лише прямо в базі.

function jumpMod(i) {
  const c = D.byC.get(S.course);
  const el = root.querySelector(`#eu-mod-${c.id}-${i}`);
  if (!el) return;
  el.open = true;
  try { localStorage.setItem(MOD_KEY + c.slug, el.dataset.mod); } catch { /* */ }
  root.querySelectorAll('.eu-toc button').forEach((b) => b.classList.toggle('cur', +b.dataset.jump === i));
  root.querySelectorAll('details.eu-mod').forEach((d) => d.classList.toggle('cur', d === el));
  el.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// ---------- події ----------
function bind() {
  root.addEventListener('click', (e) => {
    if (!D) return;
    if (e.target.closest('a')) return;
    const t = e.target.closest('[data-course], [data-home], [data-open], [data-close], [data-edit], [data-pedit], [data-only], [data-new-lesson], [data-new-course], [data-ins], [data-more], [data-go], [data-play], [data-jump]');
    if (!t) return;
    const d = t.dataset;
    if (d.go) goLesson(+d.go);
    else if (d.play) { S.play = d.play; render(); }
    else if (d.jump != null) jumpMod(+d.jump);
    else if (d.course) { S.course = +d.course; S.planEdit = false; S.only = 'all'; render(); root.scrollIntoView?.({ block: 'start' }); window.scrollTo?.({ top: 0 }); }
    else if (d.home != null) { flushSave(); S.course = null; S.planEdit = false; render(); }
    else if (d.open) openLesson(+d.open);
    else if (d.close != null) closeLesson();
    else if (d.edit) { e.preventDefault(); flushSave(); S.edit = d.edit === '1'; if (S.edit) S.sOpen = true; const y = root.querySelector('.eu-sheet')?.scrollTop; render(); const sh = root.querySelector('.eu-sheet'); if (sh && y != null) sh.scrollTop = y; if (S.edit) { const ta = root.querySelector('[data-script]'); autosize(ta); ta?.focus(); } }
    else if (d.pedit) { e.preventDefault(); flushSave(); S.planEdit = d.pedit === '1'; render(); if (S.planEdit) { const ta = root.querySelector('[data-plan]'); autosize(ta); ta?.focus(); } }
    else if (d.only) { S.only = d.only; render(); }
    else if (d.newLesson != null) addLesson();
    else if (d.newCourse != null) addCourse();
    else if (d.more) { S.more[d.more] = true; render(); }
    else if (d.ins) { const ta = root.querySelector('[data-script]'); if (ta) insertMd(ta, d.ins); }
  });
  root.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.cf && S.course != null) {
      const k = el.dataset.cf;
      let v = el.value;
      if (k === 'title') { v = v.replace(/\s*\n\s*/g, ' ').trim(); if (!v) return; }
      if (k === 'price') { v = v.replace(',', '.').replace(/[^\d.]/g, ''); v = v ? +v : null; }
      if (k === 'status') el.className = `cs-${v}`;
      saveCourse(S.course, { [k]: v });
      return;
    }
    if (S.open == null || !el.dataset.f) return;
    const k = el.dataset.f;
    let v = el.value;
    if (k === 'title') { v = v.replace(/\s*\n\s*/g, ' ').trim(); if (!v) return; }
    if (k.endsWith('_url')) { v = v.trim(); if (v && !/^https?:\/\//.test(v)) { setSaveState('Посилання має починатись з https://'); return; } }
    if (k === 'module') v = v.trim() || null;
    if (k === 'status') el.className = `st-${v}`;
    saveLesson(S.open, { [k]: v });
  });
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (el.matches('[data-q]')) {
      S.q = el.value;
      S.more.q = false;
      const w = root.querySelector('.eu-hits-w');
      if (w) w.innerHTML = searchHits();
    } else if (el.matches('[data-script]')) { autosize(el); queue('script', S.open, el.value); }
    else if (el.matches('[data-plan]')) { autosize(el); queue('plan', S.course, el.value); }
    else if (el.matches('.eu-ctitle, .eu-ltitle')) autosize(el);
  });
  // згортання модулів і сценарію: запам'ятовуємо, що відкрито (toggle не спливає, тож ловимо на захопленні)
  root.addEventListener('toggle', (e) => {
    const el = e.target;
    if (el.matches?.('details[data-mod]') && S.course != null) {
      const set = S.mods[S.course] || (S.mods[S.course] = new Set());
      if (el.open) set.add(el.dataset.mod); else set.delete(el.dataset.mod);
    } else if (el.matches?.('details[data-sdet]')) S.sOpen = el.open;
  }, true);
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && S.open != null) { e.preventDefault(); closeLesson(); return; }
    if (e.target.matches('.eu-ctitle, .eu-ltitle') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.eu-row[data-open]')) { e.preventDefault(); openLesson(+e.target.dataset.open); }
  });
  document.addEventListener('keydown', (e) => {
    if (S.open == null || !root.isConnected || root.closest('[hidden]')) return;
    if (e.key === 'Escape' && !root.contains(e.target)) { closeLesson(); return; }
    // ← → між уроками, коли курсор не в полі
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.metaKey && !e.ctrlKey && !e.target.closest?.('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      goLesson(e.key === 'ArrowLeft' ? -1 : 1);
    }
  }, true);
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
  if (!MOCK && !pending && S.open == null) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); } catch { /* */ }
  D = null;
  own = null;
  full.clear();
}
