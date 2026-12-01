// LIFE «Відео»: усі відео з сервісу відео (власна заміна Loom, адреса viewerUrl у config.js,
// HLS у Cloudflare R2). Тут лише список, теки й пошук; дивиться відео сам сервіс відео у вікні поверх дашборда
// (iframe його сторінки /share/<id>), тож плеєр, транскрипт і кнопки ті самі, що й на сайті.
// Дані: GET <сервіс відео>/api/life з JWT входу LIFE. Worker питає public.is_owner() у базі LIFE цим JWT,
// тож каталог бачить лише власник; у відповідь {videos, own, ownExp}: own це ключ власника на 6 год,
// він іде в iframe фрагментом #own=… і вмикає «Скачати» й «Скопіювати посилання» (cookie сервісу відео
// в iframe Safari не пускає). Ключ не зберігається, у кеші life.video.v1 лише каталог.
// Порядок: каталог має folderOrder (кореневі теки курсів першими) і order в уроках; у теці курсу за замовчуванням
// «За курсом» (підтеки за номером, далі order), «Нові» і «За назвою» лишаються.
// Демо: /demo/video.json (tools/demo_video.py), відео в демо не грають.
// Пошук по розмовах: від 3 літер у пошуку ще й public.video_search(q) (транскрипти шматками,
// текстовий і семантичний) → блок «У розмовах» з моментами; тап відкриває плеєр з цієї секунди
// (#t=… у фрагменті iframe). Посилання бота й Claude: /?play=<id>&t=<с>#video відкриває той самий плеєр.
// Шерингу немає: сервіс відео без ключа власника відео не віддає.
// тека «Дзвінки» тут не показується: дзвінки в розділі «Розмови» (talks/talks.js).

// сервіс відео (свій хостинг відео з плеєром, як Loom): адреса з config.js (viewerUrl), порожньо = вимкнено
const PH = String(window.LIFE_CONFIG?.viewerUrl || '').trim().replace(/\/+$/, '');
const CACHE = 'life.video.v1';
// Обкладинка приходить з /api/life з підписом (?p=), без нього сервіс відео віддає лише курсові.
const POSTER_RE = /^\/poster\/[0-9a-f]{32}\.jpg\?p=[A-Za-z0-9_-]{1,64}$/;
const PREFS = 'life.video.prefs';
const PAGE = 48;
const ID_RE = /^[0-9a-f]{32}$/;

let root, sb, MOCK, fake;
let V = null;          // список відео
let FO = [];           // кореневі теки курсів у їх порядку (folderOrder з каталогу сервісу відео)
let err = null;
let own = null;        // { key, exp }
const S = { root: '', sub: '', sort: 'course', q: '', shown: PAGE };
let T = { q: '', hits: null, busy: false, err: '' };   // пошук по розмовах
let talkTimer = 0, talkSeq = 0;
let deep = null;      // { id, t } з адреси ?play=…&t=…
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if (p.sort2 === 'abc' || p.sort2 === 'new') S.sort = p.sort2; if (typeof p.root === 'string') S.root = p.root; if (typeof p.sub === 'string') S.sub = p.sub; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ sort2: S.sort, root: S.root, sub: S.sub })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dur = (sec) => {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
const hours = (sec) => { const h = sec / 3600; return h >= 10 ? `${Math.round(h)} год` : h >= 1 ? `${h.toFixed(1).replace('.', ',')} год` : `${Math.round(sec / 60)} хв`; };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'short', year: 'numeric' }) : '');
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const norm = (s) => String(s || '').toLowerCase().replace(/[’'`ʼ]/g, '').replace(/ё/g, 'е');
const coll = new Intl.Collator('uk', { numeric: true, sensitivity: 'base' });

const I = {
  search: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 6.2v11.6l9.3-5.8z" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  ext: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// ---------- дані ----------
const isCall = (f) => f === 'Дзвінки' || String(f || '').startsWith('Дзвінки/');
function take(list, fo) {
  FO = Array.isArray(fo) ? fo.filter((x) => typeof x === 'string') : [];
  // дзвінки живуть у розділі «Розмови» (talks), тут лише відео
  V = (Array.isArray(list) ? list : []).filter((v) => v && ID_RE.test(v.id) && !isCall(v.folder)).map((v) => ({
    id: v.id, title: String(v.title || 'Без назви'), folder: String(v.folder || 'Інше'),
    createdAt: v.createdAt || null, order: Number.isFinite(+v.order) && v.order !== null ? +v.order : null, duration: +v.duration || 0, subs: !!v.subs,
    poster: POSTER_RE.test(v.poster || '') ? v.poster : '', _q: norm(`${v.title} ${v.folder}`),
  }));
}

async function fetchLife() {
  const { data } = await sb.auth.getSession();
  const tok = data?.session?.access_token;
  if (!tok) throw new Error('Немає входу в LIFE');
  let r;
  if (!PH) throw new Error('Сервіс відео не підключено: впиши його адресу (viewerUrl) у config.js');
  try { r = await fetch(`${PH}/api/life`, { headers: { authorization: `Bearer ${tok}` }, cache: 'no-store' }); }
  catch { throw new Error('сервіс відео не відповідає'); }
  if (r.status === 401) throw new Error('сервіс відео не підтвердив вхід LIFE. Онови сторінку й увійди знову');
  if (r.status === 404) throw new Error('сервіс відео ще не оновлено для дашборда');
  if (!r.ok) throw new Error(`сервіс відео відповів ${r.status}`);
  const d = await r.json();
  if (d.own && d.ownExp) own = { key: String(d.own), exp: +d.ownExp };
  return { videos: d.videos || [], folderOrder: d.folderOrder || [] };
}

async function load() {
  try {
    if (MOCK) { const d = await fake(); take(d.videos, d.folderOrder); }
    else {
      const d = await fetchLife();
      take(d.videos, d.folderOrder);
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), videos: d.videos, folderOrder: d.folderOrder })); } catch { /* */ }
    }
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  render();
}

// ---------- теки ----------
function tree() {
  const roots = new Map();   // root -> { n, sec, subs: Map(rel -> n) }
  for (const v of V) {
    const [r, ...rest] = v.folder.split('/');
    const x = roots.get(r) || { n: 0, sec: 0, subs: new Map() };
    x.n++; x.sec += v.duration;
    for (let i = 1; i <= rest.length; i++) { const rel = rest.slice(0, i).join('/'); x.subs.set(rel, (x.subs.get(rel) || 0) + 1); }
    roots.set(r, x);
  }
  // спершу курси в порядку каталогу (folderOrder), далі більші теки (Дзвінки, Фідбеки), далі за назвою
  const rank = (r) => { const i = FO.indexOf(r); return i < 0 ? 999 : i; };
  return [...roots.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || b[1].n - a[1].n || coll.compare(a[0], b[0]));
}

// тека курсу без пошуку: там за замовчуванням порядок курсу
const courseView = () => !S.q && !!S.root && FO.includes(S.root);

function pick() {
  const words = norm(S.q).split(/\s+/).filter(Boolean);
  let list = V;
  if (words.length) list = list.filter((v) => words.every((w) => v._q.includes(w)));
  else if (S.root) {
    const pre = S.sub ? `${S.root}/${S.sub}` : S.root;
    list = list.filter((v) => v.folder === pre || v.folder.startsWith(`${pre}/`));
  }
  const by = courseView() && S.sort === 'course'
    ? (a, b) => coll.compare(a.folder, b.folder) || (a.order ?? 1e9) - (b.order ?? 1e9) || coll.compare(a.title, b.title)
    : S.sort === 'abc'
    ? (a, b) => coll.compare(a.folder, b.folder) || coll.compare(a.title, b.title)
    : (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || coll.compare(a.title, b.title);
  return [...list].sort(by);
}

// ---------- вигляд ----------
function card(v) {
  const sub = S.q || !S.root ? v.folder : S.sub && v.folder === `${S.root}/${S.sub}` ? '' : v.folder.split('/').slice(1).join(' / ');
  const img = MOCK || !v.poster ? '' : `<img src="${PH}${esc(v.poster)}" alt="" loading="lazy" decoding="async" data-drop>`;
  return `<button type="button" class="vd-card" data-vid="${v.id}" data-nohold>
    <span class="vd-thumb">${img}<span class="vd-play">${I.play}</span><span class="vd-dur">${dur(v.duration)}</span></span>
    <span class="vd-body"><span class="vd-t">${esc(v.title)}</span>
      <span class="vd-m">${sub ? `<span class="vd-f">${esc(sub)}</span>` : ''}<span>${day(v.createdAt)}</span></span></span>
  </button>`;
}

function chips(T) {
  const total = V.length;
  const allSec = V.reduce((s, v) => s + v.duration, 0);
  const on = !S.q;
  const row = [`<button type="button" class="${on && !S.root ? 'on' : ''}" data-root="">Усі <small>${total}</small></button>`]
    .concat(T.map(([r, x]) => `<button type="button" class="${on && S.root === r ? 'on' : ''}" data-root="${esc(r)}">${esc(r)} <small>${x.n}</small></button>`));
  let subs = '';
  const cur = T.find(([r]) => r === S.root);
  if (on && cur && cur[1].subs.size) {
    const list = [...cur[1].subs.entries()].sort((a, b) => coll.compare(a[0], b[0]));
    subs = `<div class="vd-chips vd-sub" role="tablist" aria-label="Підтеки">
      <button type="button" class="${!S.sub ? 'on' : ''}" data-sub="">Уся тека <small>${cur[1].n}</small></button>
      ${list.map(([rel, n]) => `<button type="button" class="${S.sub === rel ? 'on' : ''}" data-sub="${esc(rel)}">${esc(rel.split('/').join(' / '))} <small>${n}</small></button>`).join('')}
    </div>`;
  }
  return { row: row.join(''), subs, total, allSec };
}

function render() {
  if (!root) return;
  if (!V && !err) return;   // перший вхід: лишається скелет
  if (!V) {
    root.innerHTML = `<div class="card vd-msg"><h2>Відео</h2><p class="empty">${esc(err)}</p><button type="button" class="btn" data-retry>Спробувати ще</button></div>`;
    return;
  }
  if (!root.querySelector('.vd')) {
    root.innerHTML = `<div class="vd">
      <div class="vd-top">
        <label class="vd-search">${I.search}<input type="search" id="vd-q" placeholder="Назва, тека чи що говорили" autocomplete="off" enterkeyhint="search" aria-label="Пошук відео і розмов"></label>
        <div class="vd-seg" role="tablist" aria-label="Порядок"><button type="button" data-sort="course">За курсом</button><button type="button" data-sort="new">Нові</button><button type="button" data-sort="abc">За назвою</button></div>
      </div>
      <div class="vd-note" id="vd-note"></div>
      <div class="vd-chips" id="vd-roots" role="tablist" aria-label="Теки"></div>
      <div id="vd-subs"></div>
      <section class="vd-talk" id="vd-talk" aria-live="polite"></section>
      <p class="vd-sum" id="vd-sum"></p>
      <div class="vd-grid" id="vd-grid"></div>
      <div class="vd-more" id="vd-more"></div>
    </div>`;
    const q = root.querySelector('#vd-q');
    q.value = S.q;
    q.addEventListener('input', () => { S.q = q.value; S.shown = PAGE; draw(); talkSoon(); });
  }
  draw();
}

function draw() {
  const T = tree();
  if (S.root && !T.some(([r]) => r === S.root)) { S.root = ''; S.sub = ''; }
  const c = chips(T);
  root.querySelector('#vd-roots').innerHTML = c.row;
  root.querySelector('#vd-subs').innerHTML = c.subs;
  // вибрана тека видна в рядку чіпів на телефоні (крутимо лише сам рядок, не сторінку)
  root.querySelectorAll('.vd-chips').forEach((row) => {
    const b = row.querySelector('button.on');
    if (!b || row.scrollWidth <= row.clientWidth) return;
    const l = b.offsetLeft - row.offsetLeft, r = l + b.offsetWidth;
    if (l < row.scrollLeft) row.scrollLeft = l - 16;
    else if (r > row.scrollLeft + row.clientWidth) row.scrollLeft = r - row.clientWidth + 16;
  });
  const cv = courseView();   // «За курсом» є лише в теках курсів; поза ними воно діє як «Нові»
  root.querySelectorAll('.vd-seg button').forEach((b) => {
    if (b.dataset.sort === 'course') b.hidden = !cv;
    b.classList.toggle('on', b.dataset.sort === (S.sort === 'course' && !cv ? 'new' : S.sort));
  });
  root.querySelector('#vd-note').innerHTML = err ? `<p class="empty">Показую збережений список: ${esc(err)}</p>` : '';
  drawTalk();
  const list = pick();
  const sec = list.reduce((s, v) => s + v.duration, 0);
  root.querySelector('#vd-sum').textContent = list.length
    ? `${list.length} ${plural(list.length, 'відео', 'відео', 'відео')} · ${hours(sec)}${S.q ? ' · пошук по всіх теках' : ''}`
    : '';
  const grid = root.querySelector('#vd-grid');
  grid.innerHTML = list.length ? list.slice(0, S.shown).map(card).join('') : `<p class="empty">${S.q ? (talkQ().length >= 3 ? 'За назвою й текою нічого' : 'Нічого не знайшов') : 'Тут поки порожньо'}</p>`;
  const left = list.length - S.shown;
  root.querySelector('#vd-more').innerHTML = left > 0 ? `<button type="button" class="btn" data-more>Показати ще ${Math.min(left, PAGE)} з ${left}</button>` : '';
}

// ---------- пошук по розмовах ----------
const talkQ = () => S.q.trim();
function talkSoon() {
  clearTimeout(talkTimer);
  const q = talkQ();
  if (q.length < 3) { T = { q: '', hits: null, busy: false, err: '' }; drawTalk(); return; }
  if (q === T.q && T.hits) return;
  T.busy = true; drawTalk();
  talkTimer = setTimeout(() => talk(q), 450);
}
async function talk(q) {
  const seq = ++talkSeq;
  let hits = [], semantic = false, e = '';
  try {
    if (MOCK) {
      const d = await fake();
      const ws = norm(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(4, w.length - 2)));
      hits = (d.moments || []).map((m) => ({ ...m, _n: ws.filter((w) => norm(m.snippet).includes(w)).length }))
        .filter((m) => m._n).sort((a, b) => b._n - a._n).slice(0, 8);
    } else {
      const { data, error } = await sb.rpc('video_search', { q, lim: 12 });
      if (error) throw new Error(error.message);
      hits = data?.hits || []; semantic = !!data?.semantic;
    }
  } catch (x) { e = 'Пошук по розмовах зараз недоступний'; console.warn('video_search', x); }
  if (seq !== talkSeq || talkQ() !== q) return;
  T = { q, hits, busy: false, err: e, semantic };
  drawTalk();
}
function mark(text, q) {
  let h = esc(text);
  const ws = norm(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (!ws.length) return h;
  const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[\\p{L}\\p{N}]*`, 'giu');
  return h.replace(re, (m) => `<mark>${m}</mark>`);
}
function drawTalk() {
  const box = root?.querySelector('#vd-talk');
  if (!box) return;
  if (talkQ().length < 3) { box.innerHTML = ''; return; }
  const head = `<div class="vd-th"><b>У розмовах</b>${T.busy ? '<span>Шукаю…</span>' : T.hits ? `<span>${T.hits.length ? `${T.hits.length} ${plural(T.hits.length, 'момент', 'моменти', 'моментів')}` : 'Нічого'}</span>` : ''}</div>`;
  if (T.err) { box.innerHTML = head + `<p class="empty">${esc(T.err)}</p>`; return; }
  if (!T.hits?.length) { box.innerHTML = T.busy || !T.hits ? head : head + '<p class="empty">У розшифрованих розмовах такого немає</p>'; return; }
  box.innerHTML = head + `<div class="vd-hits">${T.hits.map((h) => `<button type="button" class="vd-hit" data-hit="${esc(h.video_id)}" data-t="${+h.t || 0}" data-folder="${esc(h.folder || '')}"${isCall(h.folder) ? ' data-sec="talks"' : ''}>
      <span class="vd-hm"><span class="vd-at">${esc(h.at || '')}</span><span class="vd-ht">${esc(h.title)}</span><span class="vd-hd">${esc(h.date || '')}</span></span>
      <span class="vd-hs">${mark(h.snippet || '', T.q)}</span>
    </button>`).join('')}</div>`;
}

// ---------- перегляд ----------
let sheet = null;
let lastFocus = null;
function theme() {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
}
async function openVideo(id, t = 0) {
  const v = V?.find((x) => x.id === id);
  t = Math.max(0, Math.floor(+t || 0));
  if (!v) return;
  lastFocus = document.activeElement;
  sheet = document.createElement('div');
  sheet.className = 'vd-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', v.title);
  sheet.innerHTML = `<div class="vd-bar">
      <button type="button" class="vd-x" data-close aria-label="Закрити">${I.close}</button>
      <div class="vd-bt"><b>${esc(v.title)}</b><span>${esc(v.folder.split('/').join(' / '))} · ${dur(v.duration)}</span></div>
      ${MOCK ? '' : `<a class="vd-open" href="${PH}/share/${v.id}" target="_blank" rel="noopener noreferrer" data-open>${I.ext}<span>Окремо</span></a>`}
    </div>
    <div class="vd-frame">${MOCK ? `<div class="vd-demo"><span class="vd-play">${I.play}</span><p>У демо відео не відтворюються. У LIFE тут відкривається плеєр сервісу відео з транскриптом, «Скачати» й «Скопіювати посилання».</p></div>` : '<div class="vd-wait">Відкриваю плеєр…</div>'}</div>`;
  document.body.appendChild(sheet);
  document.documentElement.classList.add('vd-lock');
  sheet.querySelector('[data-close]').focus();
  if (MOCK) return;
  // ключ власника живе 6 год; майже прострочений беремо заново разом зі свіжим каталогом
  if (!own || own.exp - Date.now() / 1000 < 900) { try { const d = await fetchLife(); take(d.videos, d.folderOrder); } catch { /* без ключа плеєр однаково грає */ } }
  if (!sheet) return;
  const frame = sheet.querySelector('.vd-frame');
  const hash = [own ? `own=${encodeURIComponent(own.key)}` : '', `theme=${theme()}`, t ? `t=${t}` : ''].filter(Boolean).join('&');
  // «Окремо» теж з ключем власника: без нього сервіс відео відео не віддає (шерингу немає)
  const ext = sheet.querySelector('[data-open]');
  if (ext) ext.href = `${PH}/share/${v.id}#${hash}`;
  frame.innerHTML = `<iframe src="${PH}/share/${esc(v.id)}#${esc(hash)}" title="${esc(v.title)}" allow="fullscreen; autoplay; clipboard-write; picture-in-picture; web-share" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
}
function closeVideo() {
  if (!sheet) return;
  sheet.remove();
  sheet = null;
  document.documentElement.classList.remove('vd-lock');
  try { lastFocus?.focus({ preventScroll: true }); } catch { /* */ }
}

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target;
    const c = t.closest('[data-vid]');
    if (c) { openVideo(c.dataset.vid); return; }
    const h = t.closest('[data-hit]');
    if (h) {
      // момент дзвінка відкривається в «Розмовах»
      // (кнопка має data-sec="talks": розділ відкриває спільний обробник app.js, модуль «Розмов» читає ?play)
      if (isCall(h.dataset.folder)) { history.replaceState(null, '', `${location.pathname}?play=${h.dataset.hit}&t=${h.dataset.t}${location.hash}`); return; }
      openVideo(h.dataset.hit, h.dataset.t); return;
    }
    const r = t.closest('[data-root]');
    if (r) {
      const q = root.querySelector('#vd-q');
      if (S.q && q) { S.q = ''; q.value = ''; }
      S.root = r.dataset.root; S.sub = ''; S.shown = PAGE; savePrefs(); draw(); return;
    }
    const s = t.closest('[data-sub]');
    if (s) { S.sub = s.dataset.sub; S.shown = PAGE; savePrefs(); draw(); return; }
    const o = t.closest('[data-sort]');
    if (o) { S.sort = o.dataset.sort; savePrefs(); draw(); return; }
    if (t.closest('[data-more]')) { S.shown += PAGE; draw(); return; }
    if (t.closest('[data-retry]')) { V = null; err = null; root.innerHTML = ''; load(); }
  });
  document.addEventListener('click', (e) => { if (sheet && e.target.closest('.vd-sheet [data-close]')) closeVideo(); });
  document.addEventListener('keydown', (e) => { if (sheet && e.key === 'Escape') { e.preventDefault(); closeVideo(); } });
  // інший розділ чи «Назад» у браузері закривають плеєр
  window.addEventListener('hashchange', closeVideo);
}

// /?play=<id>&t=<с>#video (посилання з бота й Claude): відкрити плеєр з секунди, параметри прибрати з адреси
function readDeep() {
  const u = new URLSearchParams(location.search);
  const id = u.get('play');
  if (!id || !ID_RE.test(id)) return;
  deep = { id, t: Math.max(0, parseInt(u.get('t') || '0', 10) || 0) };
  const rest = location.search.replace(/[?&](?:play|t)=[^&]*/g, '').replace(/^&/, '?');
  history.replaceState(null, '', location.pathname + rest + location.hash);
}
function openDeep() {
  if (!deep || !V?.some((v) => v.id === deep.id)) return;
  const d = deep; deep = null;
  openVideo(d.id, d.t);
}

export async function show(opts) {
  readDeep();
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    bind();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.videos) take(c.videos, c.folderOrder); } catch { /* */ }
    }
    render();
    openDeep();
    await load();
    openDeep();
    return;
  }
  render();
  openDeep();
  if (!MOCK) load().then(openDeep);
}

export function forget() {
  try { localStorage.removeItem(CACHE); } catch { /* */ }
  V = null; own = null; T = { q: '', hits: null, busy: false, err: '' };
  closeVideo();
}
