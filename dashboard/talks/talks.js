// LIFE «Розмови»: усі розшифровані розмови окремо від «Відео».
// Джерела: дзвінки з Mac (запис дзвінка → сервіс відео, тека «Дзвінки/<проєкт>», src 'mac') і записи з Диктофона
// на телефоні (voice_memos, src 'phone'). Фільтри: проєкт (Робота / Клієнт / Особисті) і тип (зустріч, фідбек,
// співбесіда чи клієнт, думки вголос). Тип і проєкт ставить Claude (voice-memo {"talks":true}), ти міняєш тут
// (talk_set), після цього автомат їх не чіпає. Дзвінкам Claude робить і підсумок.
// Дані: rpc talks_list() (без текстів), talk_text(src, id) при відкритті, talks_search(q) від 3 літер.
// Плеєр дзвінка: iframe /share/<id> сервісу відео з ключем власника з /api/life (як у «Відео»), з потрібної секунди.
// Аудіо записів з телефона лишається в Диктофоні: у базі лише текст.
// Посилання бота й пошуку: /?play=<id>&t=<с>#talks відкриває розмову і плеєр з цієї секунди.
// Демо: /demo/talks.json (tools/demo_talks.py): {talks, texts, hits}.

// сервіс відео (свій хостинг відео з плеєром, як Loom): адреса з config.js (viewerUrl), порожньо = вимкнено
const PH = String(window.LIFE_CONFIG?.viewerUrl || '').trim().replace(/\/+$/, '');
const CACHE = 'life.talks.v1';
const PREFS = 'life.talks.prefs';
const PAGE = 40;
const VID_RE = /^[0-9a-f]{32}$/;
const MEMO_RE = /^[0-9a-f-]{36}$/;

const PROJ = { job: 'Робота', client: 'Клієнт', personal: 'Особисті' };
const KIND = { meeting: 'Зустріч', feedback: 'Фідбек', client: 'Співбесіда / клієнт', thoughts: 'Думки вголос' };
const KIND_MANY = { meeting: 'Зустрічі', feedback: 'Фідбеки', client: 'Співбесіди й клієнти', thoughts: 'Думки вголос' };

let root, sb, MOCK, fake;
let L = null;          // розмови
let err = null;
let own = null;        // ключ власника сервісу відео { key, exp }
const S = { proj: '', kind: '', q: '', shown: PAGE };
let F = { q: '', hits: null, busy: false, err: '' };   // пошук по текстах
let findTimer = 0, findSeq = 0;
let deep = null;
const texts = new Map();   // кеш текстів: key -> { text } | { chunks }
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if (PROJ[p.proj]) S.proj = p.proj; if (KIND[p.kind]) S.kind = p.kind; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ proj: S.proj, kind: S.kind })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const dur = (sec) => {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};
const mins = (sec) => { sec = +sec || 0; if (!sec) return ''; if (sec < 60) return `${Math.round(sec)} с`; const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} год ${m % 60 ? `${m % 60} хв` : ''}`.trim() : `${m} хв`; };
const hours = (sec) => { const h = sec / 3600; return h >= 10 ? `${Math.round(h)} год` : h >= 1 ? `${h.toFixed(1).replace('.', ',')} год` : `${Math.round(sec / 60)} хв`; };
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', day: 'numeric', month: 'short' }) : '');
const dayFull = (iso) => (iso ? new Date(iso).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : '');
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('uk-UA', { timeZone: 'Europe/Kyiv', hour: '2-digit', minute: '2-digit' }) : '');
const monthKey = (iso) => (iso ? new Date(iso).toLocaleDateString('uk-UA', { timeZone: 'Europe/Kyiv', month: 'long', year: 'numeric' }) : 'Без дати');
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const norm = (s) => String(s || '').toLowerCase().replace(/[’'`ʼ]/g, '').replace(/ё/g, 'е');
const keyOf = (t) => `${t.src}:${t.id}`;
// Програма запису називає дзвінок «14.11.26 - з ким і про що» чи «2026-11-13 14:09 · …»: дату показуємо окремо
const cleanTitle = (s) => String(s || '').replace(/^\d{1,2}\.\d{1,2}\.\d{2,4}\s*[-–·]\s*/, '').replace(/^\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}[:-]\d{2})?\s*[-–·]\s*/, '').trim() || String(s || 'Без назви');

const I = {
  search: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  mac: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 12a7 7 0 0 1 14 0v4.5a2 2 0 0 1-2 2h-1v-6h3M5 12v4.5a2 2 0 0 0 2 2h1v-6H5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  phone: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M8.5 6.2v11.6l9.3-5.8z" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
  up: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.5 8.5V6.7a2.2 2.2 0 0 0-2.2-2.2H6.7a2.2 2.2 0 0 0-2.2 2.2v6.6a2.2 2.2 0 0 0 2.2 2.2h1.8" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>',
  ext: '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

// ---------- дані ----------
function take(list) {
  L = (Array.isArray(list) ? list : []).filter((t) => t && ((t.src === 'mac' && VID_RE.test(t.id)) || (t.src === 'phone' && MEMO_RE.test(t.id)))).map((t) => {
    const sm = t.summary && typeof t.summary === 'object' ? t.summary : null;
    const s = { lead: typeof sm?.title === 'string' ? sm.title.trim() : '', summary: Array.isArray(sm?.summary) ? sm.summary.map(String) : [], decisions: Array.isArray(sm?.decisions) ? sm.decisions.map(String) : [], tasks: Array.isArray(sm?.tasks) ? sm.tasks.map(String) : [] };
    const title = cleanTitle(t.title);
    return {
      src: t.src, id: t.id, title, at: t.at || null, duration: +t.duration || 0,
      project: PROJ[t.project] ? t.project : '', kind: KIND[t.kind] ? t.kind : '', manual: !!t.manual,
      status: String(t.status || 'done'), media: !!t.media, speakers: !!t.speakers, s,
      mid: t.src === 'phone' && VID_RE.test(String(t.mid || '')) ? String(t.mid) : '',
      _q: norm(`${title} ${s.summary.join(' ')} ${s.decisions.join(' ')} ${s.tasks.join(' ')}`),
    };
  });
}

async function load() {
  try {
    if (MOCK) { const d = await fake(); take(d.talks); }
    else {
      const { data, error } = await sb.rpc('talks_list');
      if (error) throw new Error(error.message);
      take(data);
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), talks: data })); } catch { /* */ }
    }
    err = null;
  } catch (e) {
    err = 'Розмови зараз не завантажились';
    console.warn('talks_list', e);
  }
  render();
}

function pick() {
  const words = norm(S.q).split(/\s+/).filter(Boolean);
  let list = L;
  if (words.length) list = list.filter((t) => words.every((w) => t._q.includes(w)));
  if (S.proj) list = list.filter((t) => t.project === S.proj);
  if (S.kind) list = list.filter((t) => t.kind === S.kind);
  return list;
}

// ---------- вигляд ----------
function row(t) {
  const meta = [day(t.at), mins(t.duration), t.project ? PROJ[t.project] : '', t.kind ? KIND[t.kind] : ''].filter(Boolean);
  const wait = t.status === 'queued' || t.status === 'transcribing' || t.status === 'summarizing';
  const first = wait ? 'Розшифровую…' : t.status === 'error' ? 'Розшифровка не вийшла' : t.s.summary[0] || (t.src === 'mac' ? 'Підсумок ще готується' : '');
  return `<button type="button" class="tk-row" data-talk="${esc(keyOf(t))}" data-nohold>
    <span class="tk-ic tk-${kls(t.src)}" title="${t.src === 'mac' ? 'Дзвінок з Mac' : 'Запис з телефона'}">${I[t.src] || ''}</span>
    <span class="tk-b"><span class="tk-t">${esc(t.title)}</span>
      <span class="tk-m">${meta.map((m) => `<span>${esc(m)}</span>`).join('')}</span>
      ${first ? `<span class="tk-s${wait || t.status === 'error' ? ' tk-wait' : ''}">${esc(first)}</span>` : ''}</span>
  </button>`;
}

function chips() {
  const base = L.filter((t) => !S.kind || t.kind === S.kind);
  const pr = [`<button type="button" class="${!S.proj ? 'on' : ''}" data-proj="">Усі <small>${base.length}</small></button>`]
    .concat(Object.entries(PROJ).map(([k, v]) => {
      const n = base.filter((t) => t.project === k).length;
      return `<button type="button" class="${S.proj === k ? 'on' : ''}" data-proj="${k}">${v} <small>${n}</small></button>`;
    }));
  const bk = L.filter((t) => !S.proj || t.project === S.proj);
  const kd = [`<button type="button" class="${!S.kind ? 'on' : ''}" data-kind="">Усі типи</button>`]
    .concat(Object.entries(KIND_MANY).map(([k, v]) => {
      const n = bk.filter((t) => t.kind === k).length;
      return n || S.kind === k ? `<button type="button" class="${S.kind === k ? 'on' : ''}" data-kind="${k}">${v} <small>${n}</small></button>` : '';
    }));
  return { pr: pr.join(''), kd: kd.join('') };
}

function render() {
  if (!root) return;
  if (!L && !err) return;   // перший вхід: лишається скелет
  if (!L) {
    root.innerHTML = `<div class="card tk-msg"><h2>Розмови</h2><p class="empty">${esc(err)}</p><button type="button" class="btn" data-retry>Спробувати ще</button></div>`;
    return;
  }
  if (!root.querySelector('.tk')) {
    root.innerHTML = `<div class="tk">
      <label class="tk-search">${I.search}<input type="search" id="tk-q" placeholder="З ким, про що, що вирішили" autocomplete="off" enterkeyhint="search" aria-label="Пошук по розмовах"></label>
      <div class="tk-note" id="tk-note"></div>
      <div class="tk-chips" id="tk-proj" role="tablist" aria-label="Проєкт"></div>
      <div class="tk-chips tk-sub" id="tk-kind" role="tablist" aria-label="Тип"></div>
      <section class="tk-find" id="tk-find" aria-live="polite"></section>
      <p class="tk-sum" id="tk-sum"></p>
      <div id="tk-list"></div>
      <div class="tk-more" id="tk-more"></div>
    </div>`;
    const q = root.querySelector('#tk-q');
    q.value = S.q;
    q.addEventListener('input', () => { S.q = q.value; S.shown = PAGE; draw(); findSoon(); });
  }
  draw();
}

function draw() {
  const c = chips();
  root.querySelector('#tk-proj').innerHTML = c.pr;
  root.querySelector('#tk-kind').innerHTML = c.kd;
  root.querySelector('#tk-note').innerHTML = err ? `<p class="empty">Показую збережений список: ${esc(err)}</p>` : '';
  drawFind();
  const list = pick();
  const sec = list.reduce((s, t) => s + t.duration, 0);
  root.querySelector('#tk-sum').textContent = list.length ? `${list.length} ${plural(list.length, 'розмова', 'розмови', 'розмов')} · ${hours(sec)}` : '';
  const box = root.querySelector('#tk-list');
  if (!list.length) {
    box.innerHTML = `<p class="empty tk-empty">${S.q ? (S.q.trim().length >= 3 ? 'У назвах і підсумках нічого' : 'Нічого не знайшов') : !L.length ? 'Розмов поки немає. Дзвінки з Mac і записи з Диктофона з’являться тут після розшифровки.' : 'Тут поки порожньо'}</p>`;
  } else {
    let html = '', cur = null;
    for (const t of list.slice(0, S.shown)) {
      const m = monthKey(t.at);
      if (m !== cur) { if (cur !== null) html += '</div>'; html += `<h3 class="tk-mo">${esc(m)}</h3><div class="tk-rows">`; cur = m; }
      html += row(t);
    }
    box.innerHTML = html + '</div>';
  }
  const left = list.length - S.shown;
  root.querySelector('#tk-more').innerHTML = left > 0 ? `<button type="button" class="btn" data-more>Показати ще ${Math.min(left, PAGE)} з ${left}</button>` : '';
}

// ---------- пошук по текстах ----------
const findQ = () => S.q.trim();
function findSoon() {
  clearTimeout(findTimer);
  const q = findQ();
  if (q.length < 3) { F = { q: '', hits: null, busy: false, err: '' }; drawFind(); return; }
  if (q === F.q && F.hits) return;
  F.busy = true; drawFind();
  findTimer = setTimeout(() => find(q), 450);
}
async function find(q) {
  const seq = ++findSeq;
  let hits = [], e = '';
  try {
    if (MOCK) {
      const d = await fake();
      const ws = norm(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(4, w.length - 2)));
      hits = (d.hits || []).map((m) => ({ ...m, _n: ws.filter((w) => norm(m.snippet).includes(w)).length })).filter((m) => m._n).sort((a, b) => b._n - a._n).slice(0, 8);
    } else {
      const { data, error } = await sb.rpc('talks_search', { q, lim: 12 });
      if (error) throw new Error(error.message);
      hits = data?.hits || [];
    }
  } catch (x) { e = 'Пошук по текстах зараз недоступний'; console.warn('talks_search', x); }
  if (seq !== findSeq || findQ() !== q) return;
  F = { q, hits, busy: false, err: e };
  drawFind();
}
function mark(text, q) {
  const h = esc(text);
  const ws = norm(q).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (!ws.length) return h;
  const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[\\p{L}\\p{N}]*`, 'giu');
  return h.replace(re, (m) => `<mark>${m}</mark>`);
}
function drawFind() {
  const box = root?.querySelector('#tk-find');
  if (!box) return;
  if (findQ().length < 3) { box.innerHTML = ''; return; }
  const head = `<div class="tk-fh"><b>У тексті розмов</b>${F.busy ? '<span>Шукаю…</span>' : F.hits ? `<span>${F.hits.length ? `${F.hits.length} ${plural(F.hits.length, 'місце', 'місця', 'місць')}` : 'Нічого'}</span>` : ''}</div>`;
  if (F.err) { box.innerHTML = head + `<p class="empty">${esc(F.err)}</p>`; return; }
  if (!F.hits?.length) { box.innerHTML = F.busy || !F.hits ? head : head + '<p class="empty">Такого в розмовах не казали</p>'; return; }
  box.innerHTML = head + `<div class="tk-hits">${F.hits.map((h) => `<button type="button" class="tk-hit" data-talk="${esc(`${h.src}:${h.id}`)}"${h.src === 'mac' ? ` data-t="${+h.t || 0}"` : ''}>
      <span class="tk-hm">${h.at ? `<span class="tk-at">${esc(h.at)}</span>` : `<span class="tk-hi">${I.phone}</span>`}<span class="tk-ht">${esc(cleanTitle(h.title))}</span><span class="tk-hd">${esc(h.date || '')}</span></span>
      <span class="tk-hs">${mark(h.snippet || '', F.q)}</span>
    </button>`).join('')}</div>`;
}

// ---------- розмова ----------
let sheet = null, player = null, lastFocus = null, openKey = '';
const findTalk = (k) => L?.find((t) => keyOf(t) === k);

function list(title, items, cls = '') {
  if (!items.length) return '';
  return `<section class="tk-sec${cls}"><h3>${title}</h3><ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
}
function seg(name, map, cur) {
  return `<div class="tk-seg" role="radiogroup" aria-label="${name === 'p' ? 'Проєкт' : 'Тип'}">${Object.entries(map).map(([k, v]) =>
    `<button type="button" role="radio" aria-checked="${cur === k}" class="${cur === k ? 'on' : ''}" data-set-${name}="${k}">${esc(v)}</button>`).join('')}</div>`;
}
// аудіо є в дзвінків з Mac і в записів з телефона, залитих у сервіс відео (voice_memos.media_id)
const hasAudio = (t) => t.src === 'mac' || (t.media && !!t.mid);
const phId = (t) => (t.src === 'mac' ? t.id : t.mid);
const hasSum = (t) => !!(t.s.summary.length || t.s.decisions.length || t.s.tasks.length);
function sheetBody(t) {
  const wait = t.status === 'queued' || t.status === 'transcribing' || t.status === 'summarizing';
  const sum = hasSum(t)
    ? (t.s.lead && norm(t.s.lead) !== norm(t.title) ? `<p class="tk-lead">${esc(t.s.lead)}</p>` : '') + list('Головне', t.s.summary) + list('Рішення', t.s.decisions) + list('Задачі', t.s.tasks, ' tk-tasks')
    : `<p class="tk-hint">${wait ? 'Ще розшифровую, підсумок з’явиться за кілька хвилин.' : t.src === 'mac' ? 'Підсумок ще готується: Claude робить його за кілька хвилин після розшифровки.' : 'Підсумку немає.'}</p>`;
  const on = hasSum(t) ? 'sum' : 'text';
  return `<div class="tk-in">
    <div class="tk-tabs" role="tablist" aria-label="Розділи розмови">
      <button type="button" role="tab" data-tab="sum" aria-selected="${on === 'sum'}">Підсумок</button>
      <button type="button" role="tab" data-tab="text" aria-selected="${on === 'text'}">Розмова</button>
    </div>
    <div class="tk-cols" data-on="${on}">
      <aside class="tk-side">
        ${hasAudio(t) ? `<button type="button" class="btn tk-listen" data-listen="0">${I.play}<span>Слухати запис</span></button>` : ''}
        <div class="tk-card tk-sumcard">${sum}</div>
        <div class="tk-card tk-meta">
          <div class="tk-mrow"><span class="tk-ml">Проєкт</span>${seg('p', PROJ, t.project)}</div>
          <div class="tk-mrow"><span class="tk-ml">Тип</span>${seg('k', KIND, t.kind)}</div>
          <p class="tk-saved" id="tk-saved">${t.manual ? 'Вибрано вручну' : t.kind ? 'Визначив Claude, можна змінити' : ''}</p>
        </div>
        ${hasAudio(t) ? '' : `<p class="tk-hint tk-noaudio">${t.src === 'phone' ? 'Аудіо цього запису тут немає, лише текст.' : ''}</p>`}
      </aside>
      <section class="tk-main" aria-label="Текст розмови">
        <div class="tk-tools">
          <label class="tk-tq">${I.search}<input type="search" id="tk-tq" placeholder="Знайти в розмові" autocomplete="off" enterkeyhint="search" aria-label="Знайти в цій розмові"></label>
          <span class="tk-tn" id="tk-tn" aria-live="polite"></span>
          <button type="button" class="tk-tb" data-hit="-1" aria-label="Попередній збіг" disabled>${I.up}</button>
          <button type="button" class="tk-tb" data-hit="1" aria-label="Наступний збіг" disabled>${I.down}</button>
          <button type="button" class="tk-tb" data-copy aria-label="Скопіювати весь текст" title="Скопіювати весь текст">${I.copy}</button>
        </div>
        <p class="tk-stat" id="tk-stat"></p>
        <div id="tk-text" class="tk-conv"><p class="tk-hint">Завантажую…</p></div>
      </section>
    </div>
  </div>`;
}

// ---------- текст розмови: одна модель реплік для всіх джерел ----------
// дзвінок з Mac: шматки {t, body} з рядками «Я: …» / «Співрозмовник: …»;
// імпорт розшифровки з програми диктовки: рядки «[хв:сек] Я: …» або «[Speaker 1] 0:01 - 0:08» і текст нижче;
// старі записи з телефона: суцільний текст без спікерів (тоді абзаци без реплік).
const secOf = (s) => String(s).split(':').reduce((a, x) => a * 60 + (+x || 0), 0);
const WHO_RE = /^(Я|Співрозмовник(?:\s\d+)?)\s*:\s*(.*)$/;
const LINE_RE = /^\[(\d{1,2}(?::\d{2}){1,2})\]\s*(Я|Співрозмовник(?:\s\d+)?|Спікер\s\d+)\s*:\s*(.*)$/;
const SPK_RE = /^\[Speaker\s(\d+)\]\s+(\d{1,2}(?::\d{2}){1,2})\s*-\s*[\d:]+\s*$/;
function parseTurns(d) {
  const raw = [];
  if (Array.isArray(d?.chunks)) {
    for (const c of d.chunks) {
      let first = true;
      for (const l of String(c.body || '').split('\n')) {
        if (!l.trim()) continue;
        const m = l.match(WHO_RE);
        raw.push({ t: first ? +c.t || 0 : null, who: m ? m[1] : '', text: (m ? m[2] : l).trim() });
        first = false;
      }
    }
  } else {
    const lines = String(d?.text || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
    if (!lines.some((l) => LINE_RE.test(l) || SPK_RE.test(l))) return null;
    for (const l of lines) {
      let m = l.match(LINE_RE);
      if (m) { raw.push({ t: secOf(m[1]), who: m[2], text: m[3].trim() }); continue; }
      m = l.match(SPK_RE);
      if (m) { raw.push({ t: secOf(m[2]), who: `Спікер ${m[1]}`, text: '' }); continue; }
      if (raw.length) raw[raw.length - 1].text += (raw[raw.length - 1].text ? ' ' : '') + l;
      else raw.push({ t: null, who: '', text: l });
    }
  }
  // сусідні репліки однієї людини зливаємо: час лишається від першої
  const out = [];
  for (const r of raw) {
    if (!r.text) continue;
    const last = out[out.length - 1];
    if (last && last.who === r.who) last.text += ' ' + r.text;
    else out.push({ ...r });
  }
  const order = [];
  for (const r of out) if (r.who && r.who !== 'Я' && !order.includes(r.who)) order.push(r.who);
  for (const r of out) r.sp = r.who === 'Я' ? 'me' : r.who ? `o${Math.min(order.indexOf(r.who), 3)}` : 'x';
  return out;
}
// довгу репліку ділимо на абзаци по 3-4 речення, щоб не було стіни тексту
function paras(text) {
  const sent = String(text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?…])\s+/);
  if (sent.length <= 4) return [sent.join(' ')];
  const p = [];
  for (let i = 0; i < sent.length; i += 4) p.push(sent.slice(i, i + 4).join(' '));
  return p;
}
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function hl(text, re) {
  if (!re) return esc(text);
  let out = '', at = 0;
  for (const m of text.matchAll(re)) {
    out += esc(text.slice(at, m.index)) + `<mark class="tk-hit-m">${esc(m[0])}</mark>`;
    at = m.index + m[0].length;
  }
  return out + esc(text.slice(at));
}

const TX = { turns: null, plain: null, q: '', hits: 0, cur: -1, audio: false };
function drawConv() {
  const box = sheet?.querySelector('#tk-text');
  if (!box) return;
  const q = TX.q.trim();
  const re = q.length >= 2 ? new RegExp(reEsc(q), 'giu') : null;
  if (TX.turns) {
    box.innerHTML = TX.turns.map((r, i) => {
      const tm = r.t === null ? '' : TX.audio
        ? `<button type="button" class="tk-ts" data-listen="${esc(r.t)}" aria-label="Слухати з ${dur(r.t)}">${dur(r.t)}</button>`
        : `<span class="tk-ts">${dur(r.t)}</span>`;
      const prev = TX.turns[i - 1];
      const gap = prev && prev.t !== null && r.t !== null && r.t - prev.t >= 300 ? ' tk-gap' : '';
      return `<div class="tk-turn tk-sp-${kls(r.sp)}${gap}"><div class="tk-tm">${tm}</div><div class="tk-tx">${r.who ? `<b class="tk-who">${esc(r.who)}</b>` : ''}${paras(r.text).map((p) => `<p>${hl(p, re)}</p>`).join('')}</div></div>`;
    }).join('');
  } else if (TX.plain) {
    box.innerHTML = `<div class="tk-plain">${paras(TX.plain).map((p) => `<p>${hl(p, re)}</p>`).join('')}</div>`;
  }
  const marks = box.querySelectorAll('mark.tk-hit-m');
  TX.hits = marks.length;
  if (TX.cur >= TX.hits) TX.cur = TX.hits - 1;
  if (TX.hits && TX.cur < 0) TX.cur = 0;
  syncHits(true);
}
function syncHits(scroll) {
  const box = sheet?.querySelector('#tk-text');
  const n = sheet?.querySelector('#tk-tn');
  if (!box || !n) return;
  const marks = box.querySelectorAll('mark.tk-hit-m');
  marks.forEach((m, i) => m.classList.toggle('on', i === TX.cur));
  const q = TX.q.trim();
  n.textContent = q.length < 2 ? '' : TX.hits ? `${TX.cur + 1} з ${TX.hits}` : 'Немає';
  sheet.querySelectorAll('[data-hit]').forEach((b) => { b.disabled = TX.hits < 2; });
  if (scroll && TX.hits && marks[TX.cur]) marks[TX.cur].scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function stepHit(d) {
  if (!TX.hits) return;
  TX.cur = (TX.cur + d + TX.hits) % TX.hits;
  syncHits(true);
}
function convStat() {
  const el = sheet?.querySelector('#tk-stat');
  if (!el) return;
  if (!TX.turns?.length) { el.textContent = ''; return; }
  const by = {};
  let all = 0;
  for (const r of TX.turns) { const k = r.sp === 'me' ? 'Я' : r.sp === 'x' ? '' : 'Співрозмовники'; if (!k) continue; by[k] = (by[k] || 0) + r.text.length; all += r.text.length; }
  const share = Object.entries(by).sort((a, b) => (a[0] === 'Я' ? -1 : b[0] === 'Я' ? 1 : 0)).map(([k, v]) => `${k === 'Співрозмовники' && !TX.turns.some((r) => r.sp === 'o1') ? 'Співрозмовник' : k} ${Math.round((v / (all || 1)) * 100)}%`);
  el.textContent = [`${TX.turns.length} ${plural(TX.turns.length, 'репліка', 'репліки', 'реплік')}`, ...share].join(' · ');
}
function drawText(t, d) {
  const box = sheet?.querySelector('#tk-text');
  if (!box) return;
  if (!d) { box.innerHTML = '<p class="tk-hint">Текст зараз не завантажився.</p>'; return; }
  TX.turns = parseTurns(d);
  TX.plain = TX.turns ? null : String(d.text || '').trim() || null;
  TX.audio = hasAudio(t);
  if (TX.turns && !TX.turns.length) TX.turns = null;
  if (!TX.turns && !TX.plain) { box.innerHTML = '<p class="tk-hint">Тексту ще немає.</p>'; convStat(); return; }
  convStat();
  drawConv();
}
function plainText() {
  if (TX.turns) return TX.turns.map((r) => `${r.t !== null ? `[${dur(r.t)}] ` : ''}${r.who ? `${r.who}: ` : ''}${r.text}`).join('\n\n');
  return TX.plain || '';
}
async function copyText(btn) {
  const txt = plainText();
  if (!txt) return;
  let ok = true;
  try { await navigator.clipboard.writeText(txt); } catch { ok = false; }
  btn.classList.toggle('done', ok);
  btn.setAttribute('aria-label', ok ? 'Скопійовано' : 'Не вдалося скопіювати');
  setTimeout(() => { btn.classList.remove('done'); btn.setAttribute('aria-label', 'Скопіювати весь текст'); }, 1600);
}
function setTab(name) {
  const cols = sheet?.querySelector('.tk-cols');
  if (!cols) return;
  cols.dataset.on = name;
  sheet.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === name));
  sheet.querySelector('.tk-scroll')?.scrollTo({ top: 0 });
}
async function loadText(t) {
  const k = keyOf(t);
  if (texts.has(k)) { drawText(t, texts.get(k)); return; }
  let d = null;
  try {
    if (MOCK) { const x = await fake(); d = x.texts?.[t.id] || null; }
    else {
      const { data, error } = await sb.rpc('talk_text', { p_src: t.src, p_id: t.id });
      if (error) throw new Error(error.message);
      d = data;
    }
    if (d) texts.set(k, d);
  } catch (e) { console.warn('talk_text', e); }
  if (openKey === k) drawText(t, d);
}

function openTalk(k, t0 = null) {
  const t = findTalk(k);
  if (!t) return;
  closeAll();
  lastFocus = document.activeElement;
  openKey = k;
  Object.assign(TX, { turns: null, plain: null, q: '', hits: 0, cur: -1, audio: false });
  sheet = document.createElement('div');
  sheet.className = 'tk-sheet hue-talks';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', t.title);
  const meta = [dayFull(t.at), clock(t.at), mins(t.duration), t.project ? PROJ[t.project] : '', t.kind ? KIND[t.kind] : ''].filter(Boolean).join(' · ');
  sheet.innerHTML = `<div class="tk-bar">
      <button type="button" class="tk-x" data-close aria-label="Закрити">${I.close}</button>
      <div class="tk-bt"><b>${esc(t.title)}</b><span>${esc(meta)}</span></div>
    </div>
    <div class="tk-scroll">${sheetBody(t)}</div>`;
  document.body.appendChild(sheet);
  document.documentElement.classList.add('tk-lock');
  sheet.querySelector('[data-close]').focus();
  const tq = sheet.querySelector('#tk-tq');
  let tqTimer = 0;
  tq.addEventListener('input', () => { clearTimeout(tqTimer); tqTimer = setTimeout(() => { TX.q = tq.value; TX.cur = -1; drawConv(); }, 160); });
  tq.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); stepHit(e.shiftKey ? -1 : 1); } });
  // відкрили з пошуку по текстах: ця ж фраза одразу підсвічена в розмові
  const fq = findQ();
  if (fq.length >= 3 && F.hits?.some((h) => `${h.src}:${h.id}` === k)) { tq.value = fq; TX.q = fq; setTab('text'); }
  loadText(t);
  if (t0 !== null && hasAudio(t)) openPlayer(t, t0);
}

async function setMeta(t, field, val) {
  const prev = { project: t.project, kind: t.kind, manual: t.manual };
  t[field] = t[field] === val ? '' : val;   // повторний тап знімає вибір
  t.manual = true;
  const sk = sheet?.querySelector('.tk-in');
  const redraw = () => {
    sheet?.querySelectorAll('[data-set-p]').forEach((b) => { const on = b.dataset.setP === t.project; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    sheet?.querySelectorAll('[data-set-k]').forEach((b) => { const on = b.dataset.setK === t.kind; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  };
  redraw();
  const note = sk?.querySelector('#tk-saved');
  if (note) note.textContent = 'Зберігаю…';
  let ok = true;
  if (!MOCK) {
    try {
      const { data, error } = await sb.rpc('talk_set', { p_src: t.src, p_id: t.id, p_project: t.project || null, p_kind: t.kind || null });
      if (error || !data?.ok) throw new Error(error?.message || 'not saved');
    } catch (e) { ok = false; console.warn('talk_set', e); }
  }
  if (!ok) { Object.assign(t, prev); redraw(); }
  if (note) note.textContent = ok ? 'Збережено' : 'Не зберіглось, спробуй ще';
  if (root?.querySelector('.tk')) draw();
}

// ---------- плеєр дзвінка ----------
function theme() {
  const t = document.documentElement.dataset.theme;
  return t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
}
async function ownKey() {
  if (own && own.exp - Date.now() / 1000 > 900) return own.key;
  if (!PH) return null;
  const { data } = await sb.auth.getSession();
  const tok = data?.session?.access_token;
  if (!tok) return null;
  try {
    const r = await fetch(`${PH}/api/life`, { headers: { authorization: `Bearer ${tok}` }, cache: 'no-store' });
    if (!r.ok) return null;
    const d = await r.json();
    if (d.own && d.ownExp) own = { key: String(d.own), exp: +d.ownExp };
  } catch { /* без ключа плеєр не відкриється */ }
  return own?.key || null;
}
async function openPlayer(t, sec = 0) {
  closePlayer();
  sec = Math.max(0, Math.floor(+sec || 0));
  player = document.createElement('div');
  player.className = 'tk-player hue-talks';
  player.setAttribute('role', 'dialog');
  player.setAttribute('aria-modal', 'true');
  player.setAttribute('aria-label', `Запис: ${t.title}`);
  player.innerHTML = `<div class="tk-bar">
      <button type="button" class="tk-x" data-pclose aria-label="Закрити плеєр">${I.close}</button>
      <div class="tk-bt"><b>${esc(t.title)}</b><span>${sec ? `з ${dur(sec)}` : dur(t.duration)}</span></div>
      ${MOCK ? '' : `<a class="tk-open" href="${PH}/share/${esc(phId(t))}" target="_blank" rel="noopener noreferrer" data-open>${I.ext}<span>Окремо</span></a>`}
    </div>
    <div class="tk-frame">${MOCK ? '<div class="tk-demo"><p>У демо записи не відтворюються. У LIFE тут відкривається плеєр сервісу відео з цієї секунди.</p></div>' : '<div class="tk-pwait">Відкриваю плеєр…</div>'}</div>`;
  document.body.appendChild(player);
  player.querySelector('[data-pclose]').focus();
  if (MOCK) return;
  const key = await ownKey();
  if (!player) return;
  const frame = player.querySelector('.tk-frame');
  if (!key) { frame.innerHTML = '<div class="tk-pwait">сервіс відео не відповів. Спробуй ще раз за хвилину.</div>'; return; }
  const hash = [`own=${encodeURIComponent(key)}`, `theme=${theme()}`, sec ? `t=${sec}` : ''].filter(Boolean).join('&');
  const ext = player.querySelector('[data-open]');
  if (ext) ext.href = `${PH}/share/${phId(t)}#${hash}`;
  frame.innerHTML = `<iframe src="${PH}/share/${esc(phId(t))}#${esc(hash)}" title="${esc(t.title)}" allow="fullscreen; autoplay; clipboard-write; picture-in-picture" allowfullscreen referrerpolicy="no-referrer"></iframe>`;
}
function closePlayer() {
  if (!player) return;
  player.remove();
  player = null;
  sheet?.querySelector('[data-listen]')?.focus({ preventScroll: true });
}
function closeAll() {
  closePlayer();
  if (!sheet) return;
  sheet.remove();
  sheet = null;
  openKey = '';
  document.documentElement.classList.remove('tk-lock');
  try { lastFocus?.focus({ preventScroll: true }); } catch { /* */ }
}

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target;
    const r = t.closest('[data-talk]');
    if (r) { openTalk(r.dataset.talk, r.dataset.t !== undefined ? +r.dataset.t : null); return; }
    const p = t.closest('[data-proj]');
    if (p) { S.proj = p.dataset.proj; S.shown = PAGE; savePrefs(); draw(); return; }
    const k = t.closest('[data-kind]');
    if (k) { S.kind = k.dataset.kind; S.shown = PAGE; savePrefs(); draw(); return; }
    if (t.closest('[data-more]')) { S.shown += PAGE; draw(); return; }
    if (t.closest('[data-retry]')) { L = null; err = null; root.innerHTML = ''; load(); }
  });
  document.addEventListener('click', (e) => {
    if (!sheet && !player) return;
    const t = e.target;
    if (t.closest('.tk-player [data-pclose]')) { closePlayer(); return; }
    if (t.closest('.tk-sheet [data-close]')) { closeAll(); return; }
    const cur = findTalk(openKey);
    if (!cur || !t.closest('.tk-sheet')) return;
    const l = t.closest('[data-listen]');
    if (l && hasAudio(cur)) { openPlayer(cur, +l.dataset.listen || 0); return; }
    const tb = t.closest('[data-tab]');
    if (tb) { setTab(tb.dataset.tab); return; }
    const h = t.closest('[data-hit]');
    if (h) { stepHit(+h.dataset.hit); return; }
    const cp = t.closest('[data-copy]');
    if (cp) { copyText(cp); return; }
    const sp = t.closest('[data-set-p]');
    if (sp) { setMeta(cur, 'project', sp.dataset.setP); return; }
    const sk = t.closest('[data-set-k]');
    if (sk) setMeta(cur, 'kind', sk.dataset.setK);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || (!sheet && !player)) return;
    e.preventDefault();
    if (player) closePlayer(); else closeAll();
  });
  window.addEventListener('hashchange', closeAll);
}

// /?play=<id>&t=<с>#talks: відкрити дзвінок і плеєр з секунди, параметри прибрати з адреси
function readDeep() {
  const u = new URLSearchParams(location.search);
  const id = u.get('play');
  if (!id || !VID_RE.test(id)) return;
  deep = { id, t: Math.max(0, parseInt(u.get('t') || '0', 10) || 0) };
  const rest = location.search.replace(/[?&](?:play|t)=[^&]*/g, '').replace(/^&/, '?');
  history.replaceState(null, '', location.pathname + rest + location.hash);
}
function openDeep() {
  if (!deep || !findTalk(`mac:${deep.id}`)) return;
  const d = deep; deep = null;
  openTalk(`mac:${d.id}`, d.t);
}

export async function show(opts) {
  readDeep();
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    bind();
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.talks) take(c.talks); } catch { /* */ }
    }
    render();
    openDeep();
    await load();
    openDeep();
    return;
  }
  render();
  openDeep();
}
