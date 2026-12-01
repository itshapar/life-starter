// LIFE «Розваги»: картотека куди сходити, що подивитись, що почитати, у що пограти, що зробити.
// Великі обкладинки рядами,
// тап відкриває картку запису (кадри, факти, де дивитись, Google Maps), а в картці «✓ Подивився / Сходив» і «Як було?».
// Дані: notes з колонками fun / plan,
// RPC fun_overview(), fun_set(id, plan, note), fun_add(fun, title, url). Кадри збирає edge function fun-cover.
// Навігація: на широкому екрані зліва дерево
// розділів з підгрупами й лічильниками, угорі пошук по всьому і сортування; на телефоні вкладки й чипи підгруп.
// Ігри: години й досягнення Steam (game_achievements), групи за мітками (gstat), картка гри з досягненнями
// через RPC fun_game(id). Xbox поштучно не дає публічного джерела, тож там лише підсумок gamerscore.
// Демо: /demo/fun.json (tools/demo_fun.py).

const CACHE = 'life.fun.v3';
const PREFS = 'life.fun.prefs';
const LEAFLET = {
  js: ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js', 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH'],
  css: ['https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css', 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H'],
};
// OpenStreetMap: без ключа; Referer потрібен (vercel.json ставить no-referrer, тому referrerPolicy у шарі й у плитках карток)
const TILE = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTR = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

const CATS = [
  { k: '', t: 'Усе' },
  { k: 'go', t: 'Куди сходити', s: 'Сходити' },
  { k: 'watch', t: 'Що подивитись', s: 'Подивитись' },
  { k: 'read', t: 'Що почитати', s: 'Почитати' },
  { k: 'play', t: 'У що пограти', s: 'Пограти' },
  { k: 'do', t: 'Що зробити', s: 'Зробити' },
];
const CAT = Object.fromEntries(CATS.map((c) => [c.k, c]));
// назви станів («Хочу / Колись / Зроблено / Не цікаво» звучить тупо)
const PLANS = [
  { k: 'want', t: 'На черзі' },
  { k: 'doing', t: 'Зараз' },
  { k: 'done', t: 'Готово' },
  { k: 'later', t: 'Відкладено' },
  { k: 'skip', t: 'Не моє' },
];
const PLAN = Object.fromEntries(PLANS.map((p) => [p.k, p.t]));
// списки: «На черзі» показує й те, що зараз у процесі; «готове» називається за розділом
const LISTS = [
  { k: 'active', t: 'На черзі', plans: ['doing', 'want'] },
  { k: 'later', t: 'Відкладено', plans: ['later'] },
  { k: 'done', t: 'Вже було', plans: ['done'] },
  { k: 'skip', t: 'Не моє', plans: ['skip'] },
];
const DONE_VERB = { go: 'Сходив', watch: 'Подивився', read: 'Прочитав', play: 'Пройшов', do: 'Зробив' };
const DONE_LIST = { go: 'Вже був', watch: 'Подивився', read: 'Прочитав', do: 'Зробив' };
const listT = (li, cat = S.cat) => (li.k === 'done' && DONE_LIST[cat]) || li.t;
const planT = (plan, fun) => (plan === 'done' ? DONE_VERB[fun] || 'Готово' : PLAN[plan] || PLAN.want);
const SRC = { tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', web: 'Сайт', albo: 'Albo', manual: 'Вручну', telegram: 'Telegram', github: 'GitHub' };
const GENRE_UA = { Action: 'Бойовик', Adventure: 'Пригоди', Comedy: 'Комедія', Drama: 'Драма', Ecchi: 'Еччі', Fantasy: 'Фентезі', Horror: 'Жахи', 'Mahou Shoujo': 'Махо-сьоджьо', Mecha: 'Меха', Music: 'Музика', Mystery: 'Детектив', Psychological: 'Психологічне', Romance: 'Романтика', 'Sci-Fi': 'Фантастика', 'Slice of Life': 'Повсякдення', Sports: 'Спорт', Supernatural: 'Надприродне', Thriller: 'Трилер' };
const IC = {
  go: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  watch: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.2 9.3v5.4l4.6-2.7z" fill="currentColor"/>',
  read: '<path d="M12 6.8C10.3 5.5 7.9 5 4.5 5v13c3.4 0 5.8.5 7.5 1.8 1.7-1.3 4.1-1.8 7.5-1.8V5c-3.4 0-5.8.5-7.5 1.8zM12 6.8v13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  play: '<path d="M7.5 8h9a4 4 0 0 1 3.9 4.9l-.8 3.4a2.2 2.2 0 0 1-3.8.9L14 15.3h-4l-1.6 1.9a2.2 2.2 0 0 1-3.8-.9l-.8-3.4A4 4 0 0 1 7.5 8z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.5 10.5v3M7 12h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="15.8" cy="11.2" r=".9" fill="currentColor"/><circle cx="17.3" cy="13" r=".9" fill="currentColor"/>',
  do: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9zM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  map: '<path d="M9 4.5 3.5 6.5v13l5.5-2 6 2 5.5-2v-13l-5.5 2zM9 4.5v13M15 6.5v13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  playbtn: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  info: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5.5M12 7.6v.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  left: '<path d="M14.5 5.5 8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  right: '<path d="M9.5 5.5 16 12l-6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  plus: '<path d="M12 5.5v13M5.5 12h13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M16 16l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  home: '<path d="M4.5 11 12 4.5l7.5 6.5V19a1 1 0 0 1-1 1h-4v-5.5h-5V20h-4a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 0 1-8 0zM8 6.5H5v1.5a3 3 0 0 0 3 3M16 6.5h3v1.5a3 3 0 0 1-3 3M12 13.5V17M8.5 19.5h7M10 17h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  lock: '<rect x="5.5" y="10.5" width="13" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
};
const svg = (k, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;

// Що подивитись: підгрупи. Аніме окремо (жанри → тайтли), решта за видом
const WSUBS = [
  { k: 'all', t: 'Усе' },
  { k: 'anime', t: 'Аніме' },
  { k: 'movies', t: 'Фільми й серіали' },
  { k: 'videos', t: 'Відео й підбірки' },
];
const isAnime = (x) => (x.tags || []).includes('аніме');
const subOf = (x) => (isAnime(x) ? 'anime' : x.kind === 'film' || x.kind === 'tv' ? 'movies' : 'videos');
// обкладинка 2:3 для того, що дивляться, читають і грають; решта (місця, справи) 4:3
const shapeOf = (x) => ((x.fun === 'watch' || x.fun === 'read' || x.fun === 'play') ? 'p' : 'l');
// «Ван-Піс (One Piece)» → назва й оригінал окремо
function titleParts(x) {
  const m = String(x.title || '').match(/^(.+?)\s*\(([^()]{2,})\)\s*$/);
  if (m) return { main: m[1], orig: m[2] };
  // англійська назва в записі, а українську знайшов опис: українською, оригінал під нею; ігри завжди в оригіналі 
  if (x.fun !== 'play' && x.title_ua && x.title_ua !== x.title && shapeOf(x) === 'p' && !/[а-яіїєґ]/i.test(x.title)) return { main: x.title_ua, orig: x.title };
  return { main: x.title, orig: x.title_en && x.title_en !== x.title ? x.title_en : '' };
}
const epsText = (x) => {
  const e = x.anime?.episodes ?? x.episodes;
  if (!e) return '';
  return e === 'фільм' || x.kind === 'film' ? 'фільм' : `${e} ${plural(Number(e) || 0, 'серія', 'серії', 'серій')}`;
};
// де дивитись: лише справжні фільми, серіали й аніме (не відео з TikTok)
const canWatch = (x) => x.fun === 'watch' && (x.kind === 'film' || x.kind === 'tv' || isAnime(x));
// кнопка перегляду: пряма сторінка (data.watch_url), яку вставляєш сам; без неї кнопки немає
function watchAct(x, cls = 'fn-btn fn-big fn-light') {
  if (x.watch_url) return `<a class="${cls}" href="${esc(safeUrl(x.watch_url))}" target="_blank" rel="noopener noreferrer">${svg('playbtn')} Дивитись</a>`;
  return '';
}
const watchQuery = (x) => (x.title_ua || titleParts(x).main).replace(/\s*\([^)]*\)\s*$/, '').replace(/^(документальний\s+)?(фільм|серіал|аніме)\s+/i, '').replace(/[«»"]/g, '').trim();
// Google Maps: точне місце за назвою навколо координат, інакше пошук за назвою й містом
function gmaps(x) {
  const name = String(x.title || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (x.geo && x.geo.lat != null && !x.geo.approx) return `https://www.google.com/maps/search/${encodeURIComponent(name)}/@${x.geo.lat},${x.geo.lng},17z`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${name} ${x.city || ''}`.trim())}`;
}

// Ігри: групи за мітками з бібліотек Steam / Xbox і твоїх слів; «Улюблені» перетинаються з рештою
const GSUBS = [
  { k: 'all', t: 'Усе' },
  { k: 'now', t: 'Зараз' },
  { k: 'fav', t: 'Улюблені' },
  { k: 'done', t: 'Пройдені' },
  { k: 'played', t: 'Грав' },
  { k: 'dropped', t: 'Покинув' },
  { k: 'online', t: 'Онлайн і кооп' },
  { k: 'unplayed', t: 'Не грав' },
  { k: 'wait', t: 'Чекаю виходу' },
  { k: 'board', t: 'Настолки' },
];
const GSUB = Object.fromEntries(GSUBS.map((g) => [g.k, g.t]));
const hasTag = (x, t) => (x.tags || []).includes(t);
const NOT_DONE = ['грав', 'мультиплеєр', 'кооп', 'не пройдено', 'не грав'];
function gstat(x) {
  if (x.plan === 'doing') return 'now';
  if (hasTag(x, 'чекаю')) return 'wait';
  if (hasTag(x, 'настолка')) return 'board';
  if (hasTag(x, 'пройдено') || hasTag(x, 'схоже пройдено') || (x.plan === 'done' && !NOT_DONE.some((t) => hasTag(x, t)))) return 'done';
  if (hasTag(x, 'не грав')) return 'unplayed';
  if (hasTag(x, 'не пройдено')) return 'dropped';
  if (hasTag(x, 'мультиплеєр') || hasTag(x, 'кооп')) return 'online';
  return 'played';
}
// статус гри в картці; пише fun_game_status (мітки), «Улюблена» окремо
const GSTATUS = [
  { k: 'now', t: 'Граю зараз' }, { k: 'done', t: 'Пройшов' }, { k: 'played', t: 'Грав' },
  { k: 'dropped', t: 'Покинув' }, { k: 'unplayed', t: 'Не грав' }, { k: 'wait', t: 'Чекаю виходу' },
];
const GST_TAGS = { done: ['пройдено'], played: ['грав'], dropped: ['грав', 'не пройдено'], unplayed: ['не грав'], wait: ['чекаю'], now: [] };
const inGsub = (x, k) => k === 'all' || (k === 'fav' ? hasTag(x, 'улюблене') : gstat(x) === k);
const G = (x) => x.game || {};
const hoursOf = (x) => Number(G(x).hours) || 0;
function achOf(x) {
  const a = G(x).achs;
  if (a && a.total) return [a.open, a.total];
  const b = G(x).ach;
  return Array.isArray(b) && typeof b[0] === 'number' && typeof b[1] === 'number' && b[1] ? b : null;
}
const achPct = (x) => { const a = achOf(x); return a ? a[0] / a[1] : null; };
const gsOf = (x) => (G(x).xbox || []).reduce((n, e) => n + (Number(e.gs) || 0), 0);
function fmtH(h) {
  if (!h) return '';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} хв`;
  return `${h < 10 ? String(Math.round(h * 10) / 10).replace('.', ',') : Math.round(h).toLocaleString('uk-UA')} год`;
}
const PLATF = { steam: 'Steam', xbox: 'Xbox', ps: 'PlayStation', switch: 'Switch', board: 'Настілка' };

// сортування: окремо для ігор і для решти
const SORTS = {
  def: [{ k: 'new', t: 'Нові спершу' }, { k: 'wait', t: 'Довго чекають' }, { k: 'az', t: 'За назвою' }],
  play: [{ k: 'hours', t: 'Найбільше годин' }, { k: 'recent', t: 'Нещодавно грав' }, { k: 'ach', t: 'Досягнення' }, { k: 'az', t: 'За назвою' }],
};
const sortKind = (cat) => (cat === 'play' ? 'play' : 'def');

let root, sb, MOCK, fake;
let D = null;
let err = null;
let loading = false;
let map = null;
let busy = false;
const S = { cat: '', sub: 'all', gsub: 'all', gcity: '', list: 'active', city: '', q: '', sort: {}, open: null, ask: false, shot: null, shown: 48, addCat: 'go', flash: '', adding: false, wedit: false, achAll: false };
try { Object.assign(S, JSON.parse(localStorage.getItem(PREFS) || '{}')); } catch { /* */ }
S.open = null; S.ask = false; S.shot = null; S.shown = 48; S.flash = ''; S.adding = false; S.q = ''; S.achAll = false;
S.sort = { def: 'new', play: 'hours', ...(S.sort && typeof S.sort === 'object' ? S.sort : {}) };
if (!GSUB[S.gsub]) S.gsub = 'all';
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ cat: S.cat, sub: S.sub, gsub: S.gsub, gcity: S.gcity, list: S.list, city: S.city, addCat: S.addCat, sort: S.sort })); } catch { /* */ } };
const GAME = new Map(); // id → досягнення з fun_game (або 'loading' / помилка)

// Уже показані картинки не створюємо заново («зображення щоразу підтягуються наново»).
// render() перебудовує сторінку через innerHTML, і кожен новий <img loading=lazy> спершу малюється порожнім,
// доки браузер не знайде його в кеші й не розкодує. Тому після кожного перемальовування підставляємо ті самі
// елементи <img>, які вже завантажились (ключ = їхній HTML), і вони видні одразу, без блимання.
const IMG_POOL = new Map(); // outerHTML → [img]
const POOL_MAX = 900;
function keepImgs(host) {
  host.querySelectorAll('img').forEach((im) => {
    const k = im.outerHTML;
    const list = IMG_POOL.get(k);
    const old = list && list.find((o) => o !== im && !o.isConnected && o.complete && o.naturalWidth);
    if (old) { im.replaceWith(old); return; }
    if (!list) IMG_POOL.set(k, [im]);
    else if (!list.includes(im)) { list.push(im); if (list.length > 4) list.shift(); }
  });
  if (IMG_POOL.size > POOL_MAX) { const it = IMG_POOL.keys(); for (let n = IMG_POOL.size - POOL_MAX; n > 0; n--) IMG_POOL.delete(it.next().value); }
}

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:|tel:|#)/i.test(s) ? s : '#'; };
const cssUrl = (u) => `url("${String(u).replace(/["\\\n\r]/g, encodeURIComponent)}")`;
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const kyivDay = (iso) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' }) : null);
const dt = (d) => new Date(`${d}T12:00:00Z`);
const days = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const dm = (d, today) => { const x = dt(d); return `${x.getUTCDate()} ${MON[x.getUTCMonth()]}${d.slice(0, 4) === today.slice(0, 4) ? '' : ` ${d.slice(0, 4)}`}`; };
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const dWord = (n) => `${n} ${plural(n, 'день', 'дні', 'днів')}`;
function waitText(n) {
  if (n < 1) return 'сьогодні';
  if (n < 14) return dWord(n);
  if (n < 60) return `${Math.round(n / 7)} тиж.`;
  if (n < 365) return `${Math.round(n / 30)} міс.`;
  const y = Math.floor(n / 365);
  return `${y} ${plural(y, 'рік', 'роки', 'років')}${n % 365 >= 60 ? ` ${Math.round((n % 365) / 30)} міс.` : ''}`;
}
const cssVar = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || '#888';

// ---------- дані ----------
function prep(raw) {
  const today = raw.today || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
  const items = (raw.items || []).map((x) => {
    const saved = kyivDay(x.saved_at) || today;
    const planDay = kyivDay(x.plan_at) || saved;
    const geo = x.geo && x.geo.lat != null ? x.geo : null;
    return {
      ...x,
      title: x.title || 'Без назви',
      shots: Array.isArray(x.shots) ? x.shots.filter(Boolean) : [],
      saved, planDay,
      wait: Math.max(0, days(saved, today)),
      city: x.geo?.city || '',
      geo,
    };
  });
  return { today, items };
}

async function load() {
  if (loading) return;
  loading = true;
  err = null;
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('fun_overview');
      if (error) throw error;
      raw = data;
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data })); } catch { /* */ }
    }
    D = prep(raw);
  } catch (e) {
    err = e.message || String(e);
  }
  loading = false;
  render();
}

async function setPlan(id, plan, note) {
  const it = D.items.find((x) => x.id === id);
  if (!it || busy) return;
  busy = true;
  try {
    if (!MOCK) {
      const { data, error } = await sb.rpc('fun_set', { p_id: id, p_plan: plan || null, p_note: note ?? null });
      if (error) throw error;
      it.plan = data.plan;
      it.plan_note = data.plan_note;
      it.planDay = kyivDay(data.plan_at) || D.today;
      try { localStorage.removeItem(CACHE); } catch { /* */ }
    } else {
      if (plan) { it.plan = plan; it.planDay = D.today; }
      if (note != null) it.plan_note = note.trim() || null;
    }
    const word = plan ? planT(plan, it.fun).toLowerCase() : '';
    S.flash = plan ? `«${titleParts(it).main}»: ${word}${MOCK ? ' (демо, не збережено)' : ''}` : 'Враження збережено';
  } catch (e) {
    S.flash = `Не вдалось зберегти: ${e.message || e}`;
  }
  busy = false;
  render();
}

// пряме посилання «де дивитись»: вставляєш сам, кнопка далі веде одразу туди
async function setWatch(id, url) {
  const it = D.items.find((x) => x.id === id);
  if (!it || busy) return;
  const v = (url || '').trim();
  if (v && !/^https:\/\/\S+\.\S+/.test(v)) { S.flash = 'Потрібне посилання https://…'; renderDetail(); return; }
  busy = true;
  try {
    if (!MOCK) {
      const { data, error } = await sb.rpc('fun_watch', { p_id: id, p_url: v || null });
      if (error) throw error;
      it.watch_url = data.watch_url || null;
      try { localStorage.removeItem(CACHE); } catch { /* */ }
    } else it.watch_url = v || null;
    S.wedit = false;
    S.flash = v ? `Тепер «Дивитись» веде одразу на сторінку${MOCK ? ' (демо, не збережено)' : ''}` : 'Посилання прибрано';
  } catch (e) {
    S.flash = `Не вдалось зберегти: ${e.message || e}`;
  }
  busy = false;
  render();
}

async function setGame(id, status, fav) {
  const it = D.items.find((x) => x.id === id);
  if (!it || busy) return;
  busy = true;
  try {
    if (!MOCK) {
      const { data, error } = await sb.rpc('fun_game_status', { p_id: id, p_status: status || null, p_fav: fav ?? null });
      if (error) throw error;
      it.tags = data.tags;
      it.plan = data.plan;
      it.planDay = kyivDay(data.plan_at) || D.today;
      try { localStorage.removeItem(CACHE); } catch { /* */ }
    } else {
      let tags = it.tags || [];
      if (status) {
        tags = tags.filter((t) => !['пройдено', 'схоже пройдено', 'грав', 'не пройдено', 'не грав', 'чекаю'].includes(t)).concat(GST_TAGS[status]);
        const plan = status === 'now' ? 'doing' : status === 'done' ? 'done' : status === 'wait' ? 'want' : 'later';
        if (plan !== it.plan) { it.plan = plan; it.planDay = D.today; }
      }
      if (fav != null) tags = tags.filter((t) => t !== 'улюблене').concat(fav ? ['улюблене'] : []);
      it.tags = tags;
    }
    it._hay = null;
    const t = titleParts(it).main;
    S.flash = status ? `«${t}»: ${(GSTATUS.find((g) => g.k === status)?.t || '').toLowerCase()}${MOCK ? ' (демо, не збережено)' : ''}`
      : `«${t}»: ${fav ? 'в улюблених' : 'прибрано з улюблених'}${MOCK ? ' (демо, не збережено)' : ''}`;
  } catch (e) {
    S.flash = `Не вдалось зберегти: ${e.message || e}`;
  }
  busy = false;
  render();
}

async function addItem(fun, text) {
  const v = text.trim();
  if (!v || busy) return;
  const isUrl = /^https?:\/\//i.test(v);
  busy = true;
  try {
    if (MOCK) {
      const id = Math.max(0, ...D.items.map((x) => x.id)) + 1;
      D.items.unshift(prep({ today: D.today, items: [{ id, fun, title: isUrl ? 'Нове посилання' : v, url: isUrl ? v : null, source: 'manual', plan: 'want', saved_at: new Date().toISOString(), plan_at: new Date().toISOString() }] }).items[0]);
      S.flash = 'Додано (демо, не збережено)';
    } else {
      const { error } = await sb.rpc('fun_add', { p_fun: fun, p_title: isUrl ? null : v, p_url: isUrl ? v : null, p_note: null });
      if (error) throw error;
      S.flash = isUrl ? 'Додано. Назву, обкладинку й опис підтягне вечірній чек-ін' : 'Додано. Обкладинка з\'явиться за кілька хвилин';
      busy = false;
      await load();
      return;
    }
  } catch (e) {
    S.flash = `Не вдалось додати: ${e.message || e}`;
  }
  busy = false;
  render();
}

// ---------- вибірки ----------
const listOf = (k) => LISTS.find((l) => l.k === k) || LISTS[0];
const byTitle = (a, b) => titleParts(a).main.localeCompare(titleParts(b).main, 'uk');
const lastOf = (x) => G(x).last_played || '';
function sortList(xs, cat = S.cat, how = S.sort[sortKind(cat)]) {
  if (how === 'az') return xs.sort(byTitle);
  if (how === 'wait') return xs.sort((a, b) => b.wait - a.wait);
  if (how === 'hours') return xs.sort((a, b) => hoursOf(b) - hoursOf(a) || (lastOf(a) < lastOf(b) ? 1 : -1) || byTitle(a, b));
  if (how === 'recent') return xs.sort((a, b) => (lastOf(a) === lastOf(b) ? hoursOf(b) - hoursOf(a) : lastOf(a) < lastOf(b) ? 1 : -1));
  if (how === 'ach') return xs.sort((a, b) => (achPct(b) ?? -1) - (achPct(a) ?? -1) || hoursOf(b) - hoursOf(a));
  if (S.list === 'done' || S.list === 'skip') return xs.sort((a, b) => (a.planDay < b.planDay ? 1 : -1));
  if (S.list === 'active') return xs.sort((a, b) => (a.plan === b.plan ? a.wait - b.wait : a.plan === 'doing' ? -1 : 1));
  return xs.sort((a, b) => a.wait - b.wait);
}
// пошук по всьому: назви, оригінал, мітки, жанри, автор, місто, опис
const norm = (s) => String(s || '').toLowerCase().replace(/[’'`ʼ]/g, "'").replace(/ё/g, 'е');
const hay = (x) => (x._hay ||= norm([x.title, x.title_ua, x.title_en, x.author, x.city, (x.tags || []).join(' '), (x.genres || []).map((g) => `${g} ${GENRE_UA[g] || ''}`).join(' '), x.anime?.genre, x.about, x.summary, x.plan_note].join(' ')));
function searchHits() {
  const words = norm(S.q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const hits = D.items.filter((x) => words.every((w) => hay(x).includes(w)));
  const inTitle = (x) => words.every((w) => norm(`${x.title} ${x.title_ua || ''} ${x.title_en || ''}`).includes(w));
  return hits.sort((a, b) => (inTitle(b) - inTitle(a)) || byTitle(a, b));
}
const inList = () => { const l = listOf(S.list); return D.items.filter((x) => l.plans.includes(x.plan)); };
const animeSort = (a) => a.sort((p, q) => ((p.anime && p.anime.rank) || 99) - ((q.anime && q.anime.rank) || 99));

// розділи сторінки: ряди (rail) чи сітка (grid)
function sections() {
  const xs = inList();
  const out = [];
  const push = (key, title, items, opts = {}) => { if (items.length) out.push({ key, title, items, ...opts }); };
  if (S.q.trim()) {
    const hits = searchHits();
    CATS.slice(1).forEach((c) => push(`q:${c.k}`, c.t, hits.filter((x) => x.fun === c.k), { mode: 'grid' }));
    return out;
  }
  if (S.cat === 'play') {
    const games = D.items.filter((x) => x.fun === 'play');
    if (S.gsub === 'all') {
      push('g-now', 'Зараз', games.filter((x) => gstat(x) === 'now'), { wide: true });
      GSUBS.slice(2).forEach((g) => push(`g-${g.k}`, g.t, sortList(games.filter((x) => inGsub(x, g.k)), 'play'), { go: { gsub: g.k } }));
      return out.map((s) => ({ ...s, mode: 'rail' }));
    }
    return [{ key: `g-${S.gsub}`, title: '', items: sortList(games.filter((x) => inGsub(x, S.gsub)), 'play'), mode: 'grid' }].filter((s) => s.items.length);
  }
  if (S.cat === '') {
    if (S.list === 'active') push('doing', 'Зараз', xs.filter((x) => x.plan === 'doing'), { wide: true });
    const rest = S.list === 'active' ? xs.filter((x) => x.plan !== 'doing') : xs;
    push('anime', 'Аніме', animeSort(rest.filter(isAnime)), { go: { cat: 'watch', sub: 'anime' } });
    push('movies', 'Фільми й серіали', sortList(rest.filter((x) => x.fun === 'watch' && subOf(x) === 'movies')), { go: { cat: 'watch', sub: 'movies' } });
    push('videos', 'Відео й підбірки', sortList(rest.filter((x) => x.fun === 'watch' && subOf(x) === 'videos')), { go: { cat: 'watch', sub: 'videos' } });
    ['go', 'read', 'play', 'do'].forEach((k) => push(k, k === 'play' ? 'Ігри' : CAT[k].t, sortList(rest.filter((x) => x.fun === k), k, k === 'play' ? 'recent' : undefined), { go: { cat: k } }));
    return out.map((s) => ({ ...s, mode: 'rail' }));
  }
  const mine = xs.filter((x) => x.fun === S.cat);
  if (S.cat === 'watch' && S.sub === 'all') {
    push('anime', 'Аніме', animeSort(mine.filter(isAnime)), { go: { cat: 'watch', sub: 'anime' } });
    push('movies', 'Фільми й серіали', sortList(mine.filter((x) => subOf(x) === 'movies')), { go: { cat: 'watch', sub: 'movies' } });
    push('videos', 'Відео й підбірки', sortList(mine.filter((x) => subOf(x) === 'videos')), { go: { cat: 'watch', sub: 'videos' } });
    return out.map((s) => ({ ...s, mode: 'rail' }));
  }
  if (S.cat === 'watch' && S.sub === 'anime') {
    const gs = new Map();
    animeSort(mine.filter(isAnime)).forEach((x) => { const g = (x.anime && x.anime.genre) || 'Інше'; if (!gs.has(g)) gs.set(g, []); gs.get(g).push(x); });
    [...gs].sort((p, q) => Math.min(...p[1].map((x) => x.id)) - Math.min(...q[1].map((x) => x.id))).forEach(([g, a]) => push(`g:${g}`, g, a));
    return out.map((s) => ({ ...s, mode: 'rail' }));
  }
  if (S.cat === 'watch') return [{ key: S.sub, title: '', items: sortList(mine.filter((x) => subOf(x) === S.sub)), mode: 'grid' }].filter((s) => s.items.length);
  if (S.cat === 'go') {
    const by = new Map();
    sortList(mine.filter((x) => !S.gcity || (x.city || 'Інше') === S.gcity)).forEach((x) => { const c = x.city || 'Інше'; if (!by.has(c)) by.set(c, []); by.get(c).push(x); });
    return [...by].sort((p, q) => (p[0] === 'Інше' ? 1 : q[0] === 'Інше' ? -1 : q[1].length - p[1].length))
      .map(([c, a]) => ({ key: `c:${c}`, title: c, items: a, mode: 'grid' }));
  }
  return [{ key: S.cat, title: '', items: sortList(mine), mode: 'grid' }].filter((s) => s.items.length);
}

// ---------- картки ----------
// плитка мапи для місця без фото: три плитки стовпчиком, точка по центру картки
function tileArt(x) {
  if (!mapsOn()) return placeholder(x);
  const z = 15, n = 2 ** z, lat = (x.geo.lat * Math.PI) / 180;
  const fx = ((x.geo.lng + 180) / 360) * n;
  const fy = ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const tiles = [-1, 0, 1].map((d) => `<img src="${TILE.replace('{z}', z).replace('{x}', tx).replace('{y}', ty + d)}" alt="" loading="lazy" decoding="async" referrerpolicy="strict-origin-when-cross-origin">`).join('');
  return `<span class="fc-tile"><span class="fc-tiles" style="left:${(50 - (fx - tx) * 100).toFixed(2)}%;transform:translateY(-${(((1 + fy - ty) / 3) * 100).toFixed(2)}%)">${tiles}</span><span class="fc-pin">${svg('go')}</span></span>`;
}
const placeholder = (x) => `<span class="fc-ph" style="--hr:${((x.id * 47) % 70) - 35}deg">${svg(x.fun)}<em>${esc(titleParts(x).main)}</em></span>`;
function art(x) {
  if (x.cover) return `<img class="fn-img" src="${esc(x.cover)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-fid="${x.id}">`;
  if (x.geo && !x.geo.approx) return tileArt(x);
  return placeholder(x);
}
function cardMeta(x) {
  const m = [];
  if (isAnime(x) || x.fun === 'watch') { if (x.year) m.push(x.year); const e = epsText(x); if (e) m.push(e); }
  if (x.fun === 'go' && x.city) m.push(x.city);
  if (x.fun === 'read' && x.author) m.push(x.author);
  if (x.fun === 'play') {
    if (hoursOf(x)) m.push(fmtH(hoursOf(x)));
    const a = achOf(x);
    if (a && a[0]) m.push(`${a[0]}/${a[1]}`);
    else if (!m.length && gsOf(x)) m.push(`${gsOf(x).toLocaleString('uk-UA')} G`);
    else if (!m.length && G(x).platforms?.length) m.push(G(x).platforms.map((p) => PLATF[p] || p).join(', '));
  }
  if (!m.length && x.source && SRC[x.source] && !x.cover) m.push(SRC[x.source]);
  return m.slice(0, 2).map(esc).join(' · ');
}
function card(x, wide) {
  const t = titleParts(x);
  const shape = wide ? 'w' : shapeOf(x);
  const quick = x.fun !== 'play' && (x.plan === 'want' || x.plan === 'doing' || x.plan === 'later');
  const bg = wide && (x.backdrop || x.shots[0]);
  const gp = x.fun === 'play' ? achPct(x) : null;
  const badge = x.fun === 'play'
    ? (gstat(x) === 'now' && !wide ? '<span class="fc-badge">Зараз</span>' : gstat(x) === 'done' ? `<span class="fc-badge ok">${svg('check')}Пройдено</span>` : gstat(x) === 'wait' ? '<span class="fc-badge soon">Чекаю</span>' : '')
    : `${x.plan === 'doing' && !wide ? '<span class="fc-badge">Зараз</span>' : ''}${x.plan === 'done' ? `<span class="fc-badge ok">${svg('check')}${esc(DONE_VERB[x.fun] || 'Готово')}</span>` : ''}`;
  return `<article class="fc fc-${kls(shape)} p-${kls(x.plan)}">
    <button type="button" class="fc-hit" data-open="${x.id}" aria-label="${esc(t.main)}">
      <span class="fc-art">${bg ? `<img class="fn-img" src="${esc(bg)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : wide && x.cover ? `<img class="fc-blur" src="${esc(x.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer"><span class="fc-wp">${art(x)}</span>` : art(x)}</span>
      ${badge}
      ${typeof x.score === 'number' && x.score >= 80 && !wide ? `<span class="fc-score">${x.score}${x.fun === 'play' ? '' : '%'}</span>` : ''}
      <span class="fc-cap">${wide ? `<i>${esc(CAT[x.fun]?.s || '')} · ${x.fun === 'play' && hoursOf(x) ? `${esc(fmtH(hoursOf(x)))} у грі` : `з ${dm(x.planDay, D.today)}`}</i>` : ''}<b>${esc(t.main)}</b>${cardMeta(x) ? `<small>${cardMeta(x)}</small>` : ''}${gp != null && gp > 0 ? `<span class="fc-prog" title="Досягнення ${Math.round(gp * 100)}%"><i style="width:${(gp * 100).toFixed(1)}%"></i></span>` : ''}</span>
    </button>
    ${quick ? `<button type="button" class="fc-quick" data-ask="${x.id}" title="${esc(DONE_VERB[x.fun] || 'Зробив')}" aria-label="${esc(DONE_VERB[x.fun] || 'Зробив')}: ${esc(t.main)}">${svg('check')}</button>` : ''}
  </article>`;
}

const goAttr = (go) => (go.gsub ? `data-gsub="${esc(go.gsub)}"` : go.sub ? `data-sub="${esc(go.sub)}"` : `data-cat="${esc(go.cat)}"`);
const RAIL_MAX = 18;
function railMore(s) {
  const n = s.items.length;
  return `<button type="button" class="fc fc-more fc-${kls(shapeOf(s.items[0]))}" ${goAttr(s.go)}>
    <span class="fc-mosaic">${s.items.slice(RAIL_MAX, RAIL_MAX + 4).map((x) => (x.cover ? `<img class="fn-img" src="${esc(x.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span></span>')).join('')}</span>
    <b>Усі ${n}</b><small>${esc(s.title)} ›</small></button>`;
}
// малі ряди (до 3 карток) стоять поруч в одній смузі, щоб не лишати порожній рядок; великі після них не змішуються
const SMALL = 3;
function sectionsHtml(secs) {
  const isSmall = (s) => s.mode === 'rail' && !s.wide && s.items.length <= SMALL;
  let lead = secs.filter((s) => s.key === 'doing');
  let rest = secs.filter((s) => s.key !== 'doing');
  if (rest.filter(isSmall).length > 1) rest = [...rest.filter((s) => !isSmall(s)), ...rest.filter(isSmall)];
  const out = lead.map(section);
  let pack = [];
  const flush = () => { if (pack.length > 1) out.push(`<div class="fs-pack">${pack.map((s) => section(s, true)).join('')}</div>`); else out.push(...pack.map((s) => section(s))); pack = []; };
  rest.forEach((s) => { if (isSmall(s)) pack.push(s); else { flush(); out.push(section(s)); } });
  flush();
  return out.join('');
}
function section(s, small = false) {
  const head = s.title ? `<div class="fs-head"><h3>${esc(s.title)} <em>${s.items.length}</em></h3>${s.mode === 'rail' && s.go ? `<button type="button" class="fs-all" ${goAttr(s.go)}>Усі ›</button>` : ''}</div>` : '';
  if (s.mode === 'rail') {
    const items = s.go ? s.items.slice(0, RAIL_MAX) : s.items;
    if (small) return `<section class="fs fs-small" data-key="${esc(s.key)}">${head}<div class="fs-rail">${items.map((x) => card(x)).join('')}</div></section>`;
    return `<section class="fs" data-key="${esc(s.key)}">${head}
      <div class="fs-railw"><button type="button" class="fs-arr l" data-rail="-1" aria-label="Назад">${svg('left')}</button>
      <div class="fs-rail${s.wide ? ' wide' : ''}" data-rk="${esc(s.key)}">${items.map((x) => card(x, s.wide)).join('')}${s.go && s.items.length > RAIL_MAX ? railMore(s) : ''}</div>
      <button type="button" class="fs-arr r" data-rail="1" aria-label="Далі">${svg('right')}</button></div></section>`;
  }
  const shown = s.items.slice(0, S.shown);
  return `<section class="fs" data-key="${esc(s.key)}">${head}<div class="fs-grid g-${kls(shapeOf(s.items[0]))}">${shown.map((x) => card(x)).join('')}</div>
    ${s.items.length > S.shown ? `<button type="button" class="fn-btn fn-moreb" data-more>Показати ще ${Math.min(48, s.items.length - S.shown)} з ${s.items.length - S.shown}</button>` : ''}</section>`;
}

// ---------- верх сторінки ----------
function addRow() {
  return `<form class="fn-add" autocomplete="off">
    <select name="cat" aria-label="Розділ">${CATS.slice(1).map((c) => `<option value="${c.k}"${c.k === S.addCat ? ' selected' : ''}>${c.s}</option>`).join('')}</select>
    <input name="t" type="text" placeholder="Назва чи посилання: фільм, гра, місце…" enterkeyhint="done">
    <button type="submit" class="fn-btn fn-go">Додати</button>
  </form>`;
}
// ---------- навігація ----------
// підгрупи розділу: Подивитись (аніме, фільми, відео), Сходити (міста), Ігри (групи); лічильник за поточним списком
function subsOf(k) {
  if (k === 'watch') {
    const base = inList().filter((x) => x.fun === 'watch');
    return WSUBS.slice(1).map((w) => ({ attr: `data-sub="${w.k}"`, t: w.t, n: base.filter((x) => subOf(x) === w.k).length, on: S.cat === 'watch' && S.sub === w.k })).filter((w) => w.n);
  }
  if (k === 'go') {
    const by = {};
    inList().filter((x) => x.fun === 'go').forEach((x) => { const c = x.city || 'Інше'; by[c] = (by[c] || 0) + 1; });
    return Object.entries(by).sort((p, q) => (p[0] === 'Інше' ? 1 : q[0] === 'Інше' ? -1 : q[1] - p[1]))
      .map(([c, n]) => ({ attr: `data-gcity="${esc(c)}"`, t: c, n, on: S.cat === 'go' && S.gcity === c }));
  }
  if (k === 'play') {
    const games = D.items.filter((x) => x.fun === 'play');
    return GSUBS.slice(1).map((g) => ({ attr: `data-gsub="${g.k}"`, t: g.t, n: games.filter((x) => inGsub(x, g.k)).length, on: S.cat === 'play' && S.gsub === g.k })).filter((g) => g.n);
  }
  return [];
}
// у грі списки «На черзі / Відкладено» не мають сенсу: розділ «Ігри» показує всю бібліотеку
const catCount = (k) => (k === 'play' ? D.items.filter((x) => x.fun === 'play').length : inList().filter((x) => !k || x.fun === k).length);
const topOn = (k) => !S.q && S.cat === k && (k === 'watch' ? S.sub === 'all' : k === 'go' ? !S.gcity : k === 'play' ? S.gsub === 'all' : true);
function navTree() {
  const row = (attr, icon, t, n, on, sub = false) => `<button type="button" class="fv-i${sub ? ' sub' : ''}${on ? ' on' : ''}" ${attr}>${icon}<span>${esc(t)}</span><em>${n}</em></button>`;
  const groups = CATS.map((c) => {
    const head = row(`data-cat="${c.k}"`, svg(c.k || 'home'), c.k === 'play' ? 'Ігри' : c.k ? c.s : 'Огляд', catCount(c.k), topOn(c.k));
    const subs = c.k ? subsOf(c.k) : [];
    const shown = c.k === 'go' ? subs.slice(0, 6) : subs;
    return `<div class="fv-g">${head}${shown.map((x) => row(x.attr, '', x.t, x.n, x.on, true)).join('')}</div>`;
  }).join('');
  return `<nav class="fv" aria-label="Розваги">${groups}
    <p class="fv-note">${S.cat === 'play' ? 'Ігри показані всі, без списків' : `Лічильники: «${esc(listT(listOf(S.list)))}»`}</p></nav>`;
}
function curTitle() {
  if (S.q.trim()) return `Пошук «${S.q.trim()}»`;
  if (S.cat === 'play') return S.gsub === 'all' ? 'Ігри' : `Ігри · ${GSUB[S.gsub]}`;
  if (S.cat === 'watch' && S.sub !== 'all') return `Подивитись · ${WSUBS.find((w) => w.k === S.sub)?.t || ''}`;
  if (S.cat === 'go' && S.gcity) return `Сходити · ${S.gcity}`;
  return S.cat ? CAT[S.cat].t : 'Огляд';
}
function sortSel() {
  if (S.q.trim()) return '';
  const k = sortKind(S.cat);
  return `<label class="fn-sort"><span>Сортувати</span><select data-sort aria-label="Сортування">${SORTS[k].map((o) => `<option value="${o.k}"${S.sort[k] === o.k ? ' selected' : ''}>${o.t}</option>`).join('')}</select></label>`;
}
// верх: пошук по всьому, сортування, «Додати»; на телефоні ще вкладки розділів і чипи підгруп
function toolbar() {
  const l = listOf(S.list);
  const inCat = (li) => D.items.filter((x) => li.plans.includes(x.plan) && (!S.cat || x.fun === S.cat)).length;
  const done30 = D.items.filter((x) => x.plan === 'done' && (!S.cat || x.fun === S.cat) && days(x.planDay, D.today) <= 30).length;
  const subs = S.cat ? subsOf(S.cat) : [];
  const allLabel = S.cat === 'go' ? 'Усі міста' : 'Усе';
  return `<div class="fn-top">
    <div class="fn-tool">
      <label class="fn-search">${svg('search')}<input type="search" data-q value="${esc(S.q)}" placeholder="Пошук: назва, жанр, місто, автор…" aria-label="Пошук у розвагах" enterkeyhint="search" autocomplete="off"></label>
      ${sortSel()}
      <button type="button" class="fn-btn fn-addbtn${S.adding ? ' on' : ''}" data-add aria-expanded="${S.adding}">${svg(S.adding ? 'close' : 'plus')}<span>${S.adding ? 'Закрити' : 'Додати'}</span></button>
    </div>
    ${S.adding ? addRow() : ''}
    <div class="fn-tabs" role="tablist">${CATS.map((c) => `<button type="button" role="tab" class="${!S.q && S.cat === c.k ? 'on' : ''}" data-cat="${c.k}">${c.k ? svg(c.k) : ''}<span>${c.k === 'play' ? 'Ігри' : c.t}</span><em>${catCount(c.k)}</em></button>`).join('')}</div>
    <h2 class="fn-title">${esc(curTitle())}</h2>
    ${S.q.trim() ? '' : `<div class="fn-filt">
      ${S.cat === 'play' ? '' : `<div class="fn-seg">${LISTS.map((li) => `<button type="button" class="${S.list === li.k ? 'on' : ''}" data-list="${li.k}">${esc(listT(li))} <em>${inCat(li)}${li.k === 'done' && done30 ? `<span class="fn-d30"> · ${done30} за 30 дн.</span>` : ''}</em></button>`).join('')}</div>`}
      ${subs.length ? `<div class="fn-sub" role="tablist" aria-label="Підгрупи"><button type="button" role="tab" class="${topOn(S.cat) ? 'on' : ''}" data-cat="${S.cat}">${allLabel}</button>${subs.map((x) => `<button type="button" role="tab" class="${x.on ? 'on' : ''}" ${x.attr}>${esc(x.t)} <em>${x.n}</em></button>`).join('')}</div>` : ''}
    </div>`}
  </div>`;
}

// ---------- ігри: вітрина ----------
function gameStats(games) {
  const h = games.reduce((n, x) => n + hoursOf(x), 0);
  const played = games.filter((x) => hoursOf(x) > 0 || achOf(x)?.[0] || gsOf(x)).length;
  const done = games.filter((x) => gstat(x) === 'done').length;
  const ach = games.reduce((n, x) => { const a = achOf(x); return a ? [n[0] + a[0], n[1] + a[1]] : n; }, [0, 0]);
  const gs = games.reduce((n, x) => n + gsOf(x), 0);
  const tile = (icon, v, t, sub = '') => `<div class="gs-t">${svg(icon)}<b>${v}</b><span>${t}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  return `<section class="gs" aria-label="Підсумок ігор">
    ${tile('clock', esc(fmtH(h) || '0 год'), 'у грі', 'за даними Steam')}
    ${tile('play', games.length, plural(games.length, 'гра', 'гри', 'ігор'), `${played} з них запускав`)}
    ${tile('check', done, 'пройдено', `${games.filter((x) => hasTag(x, 'улюблене')).length} улюблених`)}
    ${ach[1] ? tile('trophy', `${ach[0]}<i> з ${ach[1].toLocaleString('uk-UA')}</i>`, 'досягнень Steam', `${Math.round((ach[0] / ach[1]) * 100)}%`) : ''}
    ${gs ? tile('trophy', gs.toLocaleString('uk-UA'), 'gamerscore Xbox', 'підсумок по іграх') : ''}
  </section>`;
}
function topTime(games) {
  const top = games.filter((x) => hoursOf(x) > 0).sort((a, b) => hoursOf(b) - hoursOf(a)).slice(0, 10);
  if (!top.length) return '';
  const max = hoursOf(top[0]);
  return `<section class="card gt"><h3 class="gt-h">${svg('clock')}Найбільше часу</h3><ol class="gt-l">${top.map((x) => {
    const a = achOf(x);
    return `<li><button type="button" data-open="${x.id}"><span class="gt-c">${x.cover ? `<img class="fn-img" src="${esc(x.cover)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : svg('play')}</span>
      <span class="gt-m"><b>${esc(titleParts(x).main)}</b><span class="gt-bar"><i style="width:${((hoursOf(x) / max) * 100).toFixed(1)}%"></i></span></span>
      <span class="gt-v"><b>${esc(fmtH(hoursOf(x)))}</b>${a && a[0] ? `<small>${a[0]}/${a[1]}</small>` : ''}</span></button></li>`;
  }).join('')}</ol></section>`;
}
function rareList(games) {
  const r = games.map((x) => ({ x, r: G(x).achs?.rare })).filter((o) => o.r && o.r.pct != null).sort((a, b) => a.r.pct - b.r.pct).slice(0, 6);
  if (!r.length) return '';
  return `<section class="card gt"><h3 class="gt-h">${svg('trophy')}Найрідкісніші досягнення</h3><ol class="gt-l">${r.map(({ x, r: a }) => `<li><button type="button" data-open="${x.id}">
      <span class="gt-c sq">${a.i ? `<img class="fn-img" src="${esc(a.i)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : svg('trophy')}</span>
      <span class="gt-m"><b>${esc(a.n)}</b><small>${esc(titleParts(x).main)}</small></span>
      <span class="gt-v"><b>${String(a.pct).replace('.', ',')}%</b><small>гравців</small></span></button></li>`).join('')}</ol>
    <p class="gt-note">Відсоток гравців Steam, які теж це відкрили. Xbox віддає лише підсумок, без досягнень поштучно.</p></section>`;
}
function gamesTop() {
  const games = D.items.filter((x) => x.fun === 'play');
  if (!games.length) return '';
  return `${gameStats(games)}<div class="gt-row">${topTime(games)}${rareList(games)}</div>`;
}

function mapCard(xs) {
  const pts = xs.filter((x) => x.geo);
  if (!pts.length) return '';
  const cities = [...new Set(pts.map((x) => x.city || 'Інше'))];
  const counts = Object.fromEntries(cities.map((c) => [c, pts.filter((x) => (x.city || 'Інше') === c).length]));
  if (S.gcity && cities.includes(S.gcity)) S.city = S.gcity;
  if (!cities.includes(S.city)) S.city = cities.sort((a, b) => counts[b] - counts[a])[0];
  return `<section class="card fn-mapcard">
    <div class="fn-maphead"><h2>На мапі</h2>${cities.length > 1 ? `<div class="fn-cities">${cities.map((c) => `<button type="button" class="${S.city === c ? 'on' : ''}" data-city="${esc(c)}">${esc(c)} <em>${counts[c]}</em></button>`).join('')}</div>` : ''}</div>
    <div class="fn-map" id="fn-map"></div>
  </section>`;
}
function emptyText() {
  if (S.list === 'done') return 'Тут з\'явиться те, куди сходив, що подивився чи прочитав, з твоїм враженням.';
  if (S.list === 'skip') return 'Нічого не відкладено назавжди.';
  if (S.list === 'later') return 'Беклогу немає.';
  if (S.cat === 'play') return 'Ігор ще немає. Кинь назву гри боту чи додай угорі.';
  return 'Порожньо. Додай угорі або скинь посилання боту чи через «В LIFE».';
}

// ---------- картка запису ----------
function detail(x) {
  const t = titleParts(x);
  const verb = DONE_VERB[x.fun] || 'Зробив';
  const hero = x.backdrop || x.shots[0] || x.cover;
  const blur = !x.backdrop && !x.shots[0];
  const chips = [];
  if (x.year) chips.push(x.year);
  if (epsText(x)) chips.push(epsText(x));
  if (typeof x.score === 'number') chips.push(`<b class="fd-score">${x.score}${x.fun === 'play' ? '' : '%'}</b> ${x.fun === 'play' ? 'Metacritic' : 'на AniList'}`);
  if (x.city) chips.push(esc(x.city));
  if (x.author) chips.push(esc(x.author));
  if (x.source && SRC[x.source] && x.source !== 'manual') chips.push(`з ${SRC[x.source]}`);
  const genres = [...new Set([...(x.anime?.genre ? [x.anime.genre] : []), ...(x.genres || []).map((g) => GENRE_UA[g] || g)])].slice(0, 5);
  const state = x.plan === 'done' ? `${verb} ${dm(x.planDay, D.today)}`
    : x.plan === 'doing' ? `Зараз, з ${dm(x.planDay, D.today)}`
      : x.plan === 'skip' ? `Не моє з ${dm(x.planDay, D.today)}`
        : `${planT(x.plan)} · чекає ${waitText(x.wait)}`;
  const facts = (x.facts || []).filter((f) => f && f.k && f.v);
  const yt = x.trailer ? `https://www.youtube.com/watch?v=${encodeURIComponent(x.trailer)}` : '';
  const ytIsUrl = x.url && /youtu/.test(x.url);
  const links = [];
  if (canWatch(x)) links.push(watchAct(x));
  if (x.fun === 'go') links.push(`<a class="fn-btn fn-big fn-light" href="${esc(safeUrl(gmaps(x)))}" target="_blank" rel="noopener noreferrer">${svg('map')} Google Maps</a>`);
  if (yt && !ytIsUrl) links.push(`<a class="fn-btn" href="${esc(safeUrl(yt))}" target="_blank" rel="noopener noreferrer">${svg('playbtn')} Трейлер</a>`);
  if (x.url) links.push(`<a class="fn-btn" href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener noreferrer">${svg('link')} ${['tiktok', 'instagram', 'youtube', 'github', 'telegram'].includes(x.source) ? `Відкрити в ${SRC[x.source]}` : 'Відкрити'}</a>`);
  if (x.info_url) links.push(`<a class="fn-btn" href="${esc(safeUrl(x.info_url))}" target="_blank" rel="noopener noreferrer">${svg('info')} ${/anilist/.test(x.info_url) ? 'AniList' : /tvmaze/.test(x.info_url) ? 'TVmaze' : 'Wikipedia'}</a>`);
  const shots = x.shots.filter((u) => u !== hero || !x.backdrop);
  const ask = S.ask;
  return `<div class="fd-back" data-close></div>
  <div class="fd" role="dialog" aria-modal="true" aria-labelledby="fd-t" tabindex="-1">
    <button type="button" class="fd-x" data-close aria-label="Закрити">${svg('close')}</button>
    <header class="fd-hero${blur ? ' blur' : ''}${hero ? '' : ' none'}">
      ${hero ? `<img class="fd-bg fn-img" src="${esc(hero)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div class="fd-hero-in">
        <span class="fd-poster fc-${shapeOf(x)}">${art(x)}</span>
        <div class="fd-head">
          <p class="fd-kicker">${svg(x.fun)}${esc(CAT[x.fun]?.t || '')}</p>
          <h2 id="fd-t">${esc(t.main)}</h2>
          ${t.orig ? `<p class="fd-orig">${esc(t.orig)}</p>` : ''}
          ${chips.length ? `<p class="fd-chips">${chips.map((c) => `<span>${c}</span>`).join('')}</p>` : ''}
        </div>
      </div>
    </header>
    <div class="fd-body">
      <div class="fd-acts">
        ${x.fun === 'play' ? (gstat(x) === 'done'
    ? `<span class="fd-done">${svg('check')} Пройдено</span>`
    : gstat(x) === 'wait' || gstat(x) === 'board' ? '' : `<button type="button" class="fn-btn fn-big fn-go" data-gst="done" data-id="${x.id}">${svg('check')} Пройшов</button>`)
    : x.plan === 'done'
      ? `<span class="fd-done">${svg('check')} ${esc(state)}</span>`
      : ask ? '' : `<button type="button" class="fn-btn fn-big fn-go" data-ask="${x.id}">${svg('check')} ${esc(verb)}</button>`}
        ${links.join('')}
      </div>
      ${x.plan !== 'done' && x.fun !== 'play' ? `<p class="fd-state">${esc(state)}</p>` : ''}
      ${canWatch(x) ? (S.wedit
    ? `<form class="fd-wform" data-id="${x.id}"><input name="u" type="url" inputmode="url" placeholder="https://…" value="${esc(x.watch_url || '')}" aria-label="Пряме посилання на сторінку перегляду"><button type="submit" class="fn-btn fn-go">Зберегти</button><button type="button" class="fn-btn" data-wedit="0">Скасувати</button></form>`
    : `<p class="fd-wnote">${x.watch_url ? `Веде одразу на сторінку. <button type="button" class="fd-edit" data-wedit="1">змінити</button>` : `Додай пряме посилання, де дивитись: <button type="button" class="fd-edit" data-wedit="1">Встав посилання</button>, і далі кнопка веде одразу туди.`}</p>`) : ''}
      ${S.flash ? `<p class="fn-flash" role="status">${esc(S.flash)}</p>` : ''}
      ${ask ? `<form class="fn-ask" data-id="${x.id}"><label for="fd-note">Як було? <small>одним реченням, можна пропустити</small></label><textarea id="fd-note" name="n" rows="2">${esc(x.plan_note || '')}</textarea><div class="fn-row"><button type="submit" class="fn-btn fn-go">${x.plan === 'done' ? 'Зберегти' : `✓ ${esc(verb)}`}</button><button type="button" class="fn-btn" data-askskip="${x.id}">${x.plan === 'done' ? 'Скасувати' : 'Без враження'}</button></div></form>` : ''}
      ${x.plan_note && !ask ? `<blockquote class="fn-note">${esc(x.plan_note)}<button type="button" class="fd-edit" data-ask="${x.id}">змінити</button></blockquote>` : ''}
      ${x.plan === 'done' && !x.plan_note && !ask ? `<button type="button" class="fn-btn" data-ask="${x.id}">Додати враження</button>` : ''}
      ${x.fun === 'play' ? gameBlock(x) : ''}
      ${genres.length ? `<p class="fd-genres">${genres.map((g) => `<span>${esc(g)}</span>`).join('')}</p>` : ''}
      ${x.about ? `<section class="fd-about"><h3 class="fd-h">${x.fun === 'go' ? 'Що це за місце' : x.fun === 'read' ? 'Про книжку' : x.fun === 'play' ? 'Про гру' : 'Про що'}</h3><p>${esc(x.about)}</p>${x.about_why ? `<p class="fd-why">${esc(x.about_why)}</p>` : ''}</section>` : ''}
      ${x.lead && x.lead !== x.summary && x.lead !== x.about ? `<p class="fd-lead">${esc(x.lead)}</p>` : ''}
      ${x.summary ? (x.about ? `<details class="fd-saved-txt"><summary>Що ти зберіг${x.source && SRC[x.source] && x.source !== 'manual' ? ` з ${SRC[x.source]}` : ''}</summary><p>${esc(x.summary)}</p></details>` : `<p class="fd-sum">${esc(x.summary)}</p>`) : ''}
      ${facts.length ? `<dl class="fn-facts">${facts.map((f) => `<dt>${esc(f.k)}</dt><dd>${esc(f.v)}</dd>`).join('')}</dl>` : ''}
      ${shots.length ? `<h3 class="fd-h">Кадри</h3><div class="fd-shots">${shots.map((u, i) => `<button type="button" class="fd-shot" data-shot="${i}"><img class="fn-img" src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer"></button>`).join('')}</div>` : ''}
      ${x.fun === 'play' ? gameStates(x) : `<div class="fd-states"><span>Стан</span><div role="group" aria-label="Стан">${PLANS.map((p) => `<button type="button" class="${x.plan === p.k ? 'on' : ''} st-${p.k}" ${p.k === 'done' && x.plan !== 'done' ? `data-ask="${x.id}"` : `data-plan="${p.k}" data-id="${x.id}"`}>${esc(planT(p.k, x.fun))}</button>`).join('')}</div></div>`}
      <p class="fd-saved">Збережено ${dm(x.saved, D.today)}${x.fun === 'go' && x.geo?.approx ? ' · точка на мапі приблизна' : ''}</p>
    </div>
    ${S.shot != null && shots[S.shot] ? `<div class="fd-view" data-viewclose>
      <img src="${esc(shots[S.shot])}" alt="" referrerpolicy="no-referrer">
      ${shots.length > 1 ? `<button type="button" class="fd-va l" data-shotnav="-1" aria-label="Попередній кадр">${svg('left')}</button><button type="button" class="fd-va r" data-shotnav="1" aria-label="Наступний кадр">${svg('right')}</button>` : ''}
      <span class="fd-vn">${S.shot + 1} / ${shots.length}</span></div>` : ''}
  </div>`;
}
// ---------- картка гри ----------
function gameStates(x) {
  const st = gstat(x) === 'online' ? (hasTag(x, 'не грав') ? 'unplayed' : 'played') : gstat(x);
  const fav = hasTag(x, 'улюблене');
  return `<div class="fd-states"><span>Статус</span><div role="group" aria-label="Статус гри">${GSTATUS.map((g) => `<button type="button" class="${st === g.k ? 'on' : ''}" data-gst="${g.k}" data-id="${x.id}" aria-pressed="${st === g.k}">${g.t}</button>`).join('')}
    <button type="button" class="fd-fav${fav ? ' on' : ''}" data-gfav="${fav ? 0 : 1}" data-id="${x.id}" aria-pressed="${fav}">${fav ? '♥ Улюблена' : '♡ Улюблена'}</button></div></div>`;
}
const pctTxt = (v) => (v == null ? '' : `${String(v < 1 ? Math.round(v * 10) / 10 : Math.round(v)).replace('.', ',')}%`);
function achRow(a, locked = false) {
  const day = a.at ? kyivDay(a.at) : null;
  return `<li class="ga${locked ? ' lk' : ''}"><span class="ga-i">${(locked ? a.g || a.i : a.i) ? `<img class="fn-img" src="${esc(locked ? a.g || a.i : a.i)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : svg(locked ? 'lock' : 'trophy')}</span>
    <span class="ga-t"><b>${esc(a.n || 'Приховане досягнення')}</b>${a.d ? `<small>${esc(a.d)}</small>` : ''}</span>
    <span class="ga-v">${a.pct != null ? `<b>${pctTxt(Number(a.pct))}</b><small>гравців</small>` : ''}${day ? `<small>${dm(day, D.today)}</small>` : ''}</span></li>`;
}
function achLists(x) {
  const g = GAME.get(x.id);
  if (g === 'loading' || g === undefined) return '<div class="fn-skel" style="height:120px"></div>';
  if (g.error) return `<p class="fd-state">Досягнення не завантажились: ${esc(g.error)}</p>`;
  const all = g.ach || [];
  if (!all.length) return '';
  const open = all.filter((a) => a.at);
  const locked = all.filter((a) => !a.at).sort((a, b) => (Number(b.pct) || 0) - (Number(a.pct) || 0));
  const rare = open.filter((a) => a.pct != null).sort((a, b) => a.pct - b.pct).slice(0, 4);
  const rareSet = new Set(rare);
  const recent = open.filter((a) => !rareSet.has(a)).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4);
  const shownLocked = S.achAll ? locked : locked.slice(0, 6);
  return `${rare.length ? `<h4 class="ga-h">Найрідкісніші твої</h4><ul class="ga-l">${rare.map((a) => achRow(a)).join('')}</ul>` : ''}
    ${recent.length ? `<h4 class="ga-h">Останні відкриті</h4><ul class="ga-l">${recent.map((a) => achRow(a)).join('')}</ul>` : ''}
    ${locked.length ? `<h4 class="ga-h">Що лишилось <em>${locked.length}</em> <small>спершу ті, що відкриває більшість</small></h4><ul class="ga-l">${shownLocked.map((a) => achRow(a, true)).join('')}</ul>
      ${locked.length > 6 ? `<button type="button" class="fn-btn" data-achall>${S.achAll ? 'Згорнути' : `Показати всі ${locked.length}`}</button>` : ''}` : ''}`;
}
function gameBlock(x) {
  const g = G(x);
  const a = achOf(x);
  const last = g.last_played;
  const tiles = [];
  if (hoursOf(x)) tiles.push(['clock', fmtH(hoursOf(x)), 'у грі']);
  if (last) tiles.push(['play', dm(last, D.today), `востаннє, ${waitText(days(last, D.today))} тому`]);
  if (a) tiles.push(['trophy', `${a[0]} з ${a[1]}`, `досягнень, ${Math.round((a[0] / a[1]) * 100)}%`]);
  if (g.platforms?.length) tiles.push(['link', g.platforms.map((p) => PLATF[p] || p).join(', '), plural(g.platforms.length, 'платформа', 'платформи', 'платформ')]);
  const xb = (g.xbox || []).filter((e) => e.gs_total);
  const cols = (g.cols || []).filter((c) => c.total);
  const sum = g.achs;
  if (!tiles.length && !xb.length && !cols.length) return '';
  return `<section class="gb">
    ${tiles.length ? `<div class="gb-t">${tiles.map(([i, v, t]) => `<div>${svg(i)}<b>${esc(v)}</b><span>${esc(t)}</span></div>`).join('')}</div>` : ''}
    ${a ? `<div class="gb-bar" title="${esc(a[0])} з ${esc(a[1])}"><i style="width:${((a[0] / a[1]) * 100).toFixed(1)}%"></i></div>` : ''}
    ${sum?.first ? `<p class="gb-note">Перше досягнення ${dm(kyivDay(sum.first), D.today)}, останнє ${dm(kyivDay(sum.last), D.today)}.</p>` : ''}
    ${xb.map((e) => `<p class="gb-xb"><b>Xbox</b> ${Number(e.gs).toLocaleString('uk-UA')} з ${Number(e.gs_total).toLocaleString('uk-UA')} G · ${Number(e.pct) || 0}%${e.last ? ` · востаннє ${esc(e.last)} тому` : ''}</p>`).join('')}
    ${cols.length ? `<h3 class="fd-h">Колекції</h3><div class="gb-cols">${cols.map((c) => `<a class="gb-col" ${c.url ? `href="${esc(safeUrl(c.url))}" target="_blank" rel="noopener noreferrer"` : ''}><span><b>${esc(c.t)}</b><em>${Number(c.have) || 0} з ${Number(c.total) || 0}</em></span><span class="gb-bar"><i style="width:${((c.have / c.total) * 100).toFixed(1)}%"></i></span>${c.url ? '<small>Відкрити трекер ›</small>' : ''}</a>`).join('')}</div>` : ''}
    ${a && G(x).platforms?.includes('steam') ? `<h3 class="fd-h">Досягнення</h3>${achLists(x)}` : ''}
  </section>`;
}
async function loadGame(id) {
  if (GAME.has(id)) return;
  GAME.set(id, 'loading');
  try {
    let ach;
    if (MOCK) ach = D.items.find((x) => x.id === id)?.game?.demo_ach || [];
    else {
      const { data, error } = await sb.rpc('fun_game', { p_id: id });
      if (error) throw error;
      ach = data.ach || [];
    }
    GAME.set(id, { ach });
  } catch (e) {
    GAME.set(id, { error: e.message || String(e) });
  }
  if (S.open === id) renderDetail();
}

const shotsOf = (x) => { const hero = x.backdrop || x.shots[0] || x.cover; return x.shots.filter((u) => u !== hero || !x.backdrop); };

function renderDetail() {
  const host = root.querySelector('.fn-dlg');
  const x = S.open != null && D ? D.items.find((y) => y.id === S.open) : null;
  if (!x) {
    if (!host.hidden) { host.hidden = true; host.innerHTML = ''; document.documentElement.classList.remove('fn-lock'); }
    return;
  }
  const wasOpen = !host.hidden;
  const sc = host.querySelector('.fd')?.scrollTop || 0;
  host.innerHTML = detail(x);
  keepImgs(host);
  host.hidden = false;
  document.documentElement.classList.add('fn-lock');
  const dlg = host.querySelector('.fd');
  if (wasOpen) dlg.scrollTop = sc; else { dlg.classList.add('fd-anim'); dlg.focus({ preventScroll: true }); }
  if (S.ask) requestAnimationFrame(() => { const t = host.querySelector('textarea'); t?.focus({ preventScroll: true }); t?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
}
function openItem(id, ask = false) {
  S.open = id; S.ask = ask; S.shot = null; S.flash = ''; S.wedit = false; S.achAll = false;
  renderDetail();
  const x = D?.items.find((y) => y.id === id);
  if (x && x.fun === 'play' && achOf(x)) loadGame(id);
}
function closeItem() { const id = S.open; S.open = null; S.ask = false; S.shot = null; renderDetail(); root.querySelector(`[data-open="${id}"]`)?.focus({ preventScroll: true }); }

// ---------- сторінка ----------
function render() {
  if (!root) return;
  const el = root.querySelector('.fn');
  if (!D) {
    el.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" style="height:60px"></div><div class="skel" style="height:300px"></div><div class="skel" style="height:300px"></div>';
    return;
  }
  // зберігаємо прокрутку рядів і вкладок, фокус пошуку між перемальовуваннями
  const keep = {};
  el.querySelectorAll('[data-rk]').forEach((r) => { keep[r.dataset.rk] = r.scrollLeft; });
  const tabsX = el.querySelector('.fn-tabs')?.scrollLeft || 0;
  const subX = el.querySelector('.fn-sub')?.scrollLeft || 0;
  const qEl = el.querySelector('[data-q]');
  const qFocus = qEl && document.activeElement === qEl ? [qEl.selectionStart, qEl.selectionEnd] : null;
  const searching = !!S.q.trim();
  const secs = sections();
  const showMap = !searching && S.cat === 'go' && S.list !== 'skip';
  const games = !searching && S.cat === 'play' && S.gsub === 'all';
  const goPts = () => inList().filter((x) => x.fun === 'go' && (!S.gcity || (x.city || 'Інше') === S.gcity));
  el.innerHTML = `<div class="fn-shell">
    ${navTree()}
    <div class="fn-main">
      ${toolbar()}
      ${S.flash && S.open == null ? `<p class="fn-flash" role="status">${esc(S.flash)}</p>` : ''}
      ${games ? gamesTop() : ''}
      ${showMap ? mapCard(goPts()) : ''}
      ${secs.length ? sectionsHtml(secs) : `<p class="empty fn-empty">${searching ? `Нічого не знайшов за «${esc(S.q.trim())}». Спробуй інше слово чи частину назви.` : emptyText()}</p>`}
      <p class="fn-foot">Нове додавай тут, через «В LIFE» з телефона чи словами боту: «хочу сходити в…», «подивився X, сподобалось». Обкладинки, кадри й опис підтягуються самі з AniList, TVmaze, Wikipedia й Wikimedia Commons; опис українською складає Claude лише з цих джерел. Години й досягнення ігор з публічного профілю Steam.</p>
    </div></div>`;
  keepImgs(el);
  el.querySelectorAll('[data-rk]').forEach((r) => { if (keep[r.dataset.rk]) r.scrollLeft = keep[r.dataset.rk]; railArrows(r); });
  // горизонтальні стрічки вкладок і чипів тримають свою прокрутку; вибране лише догортаємо, якщо воно за краєм
  [['.fn-tabs', tabsX], ['.fn-sub', subX]].forEach(([q, x]) => {
    const t2 = el.querySelector(q);
    if (!t2) return;
    t2.scrollLeft = x;
    const on = t2.querySelector('.on');
    if (on && (on.offsetLeft < t2.scrollLeft || on.offsetLeft + on.offsetWidth > t2.scrollLeft + t2.clientWidth)) t2.scrollLeft = on.offsetLeft - 16;
  });
  if (qFocus) { const q = el.querySelector('[data-q]'); q.focus({ preventScroll: true }); try { q.setSelectionRange(...qFocus); } catch { /* */ } }
  if (showMap) drawMap(goPts().filter((x) => x.geo));
  else if (map) { map.remove(); map = null; }
  renderDetail();
}
function railArrows(r) {
  const w = r.parentElement;
  w.classList.toggle('at-start', r.scrollLeft < 8);
  w.classList.toggle('at-end', r.scrollLeft + r.clientWidth > r.scrollWidth - 8);
}

// ---------- мапа ----------
let leafletP = null;
// Мапи (Leaflet з cdnjs і плитки OpenStreetMap) лише за прапорцем maps: true у config.js і з цими хостами в CSP.
// У демо мапа не вантажиться взагалі: демо не робить жодного запиту до чужих серверів.
const mapsOn = () => !MOCK && window.LIFE_CONFIG?.maps === true;
function leaflet() {
  if (!mapsOn()) return Promise.reject(new Error(MOCK ? 'У демо мапа вимкнена: жодних запитів до зовнішніх серверів.' : 'Мапу вимкнено: увімкни maps у config.js і додай cdnjs.cloudflare.com і сервер плиток у CSP.'));
  if (window.L) return Promise.resolve(window.L);
  leafletP ||= new Promise((ok, bad) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = LEAFLET.css[0]; css.integrity = LEAFLET.css[1]; css.crossOrigin = 'anonymous';
    document.head.append(css);
    const js = document.createElement('script');
    js.src = LEAFLET.js[0]; js.integrity = LEAFLET.js[1]; js.crossOrigin = 'anonymous';
    js.onload = () => ok(window.L);
    js.onerror = () => { leafletP = null; bad(new Error('мапа не завантажилась')); };
    document.head.append(js);
  });
  return leafletP;
}
async function drawMap(pts) {
  const el = root.querySelector('#fn-map');
  if (!el) return;
  let L;
  try { L = await leaflet(); } catch (e) { el.innerHTML = `<p class="empty">${esc(e.message)}</p>`; return; }
  if (!el.isConnected) return;
  if (map) { map.remove(); map = null; }
  map = L.map(el, { scrollWheelZoom: false, zoomControl: true, attributionControl: true, zoomSnap: 0.25 });
  L.tileLayer(TILE, { maxZoom: 19, attribution: ATTR, referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(map);
  const col = { want: cssVar('--c-fun'), doing: cssVar('--warn'), done: cssVar('--good'), later: cssVar('--muted'), skip: cssVar('--axis') };
  const inCity = pts.filter((x) => (x.city || 'Інше') === S.city);
  const bounds = [];
  pts.forEach((x) => {
    const ll = [x.geo.lat, x.geo.lng];
    L.circleMarker(ll, { radius: x.plan === 'want' || x.plan === 'doing' ? 8 : 6, weight: 2, color: '#fff', fillColor: col[x.plan] || col.want, fillOpacity: 1 })
      .bindTooltip(`${esc(x.title)}${x.geo.approx ? ' (приблизно)' : ''}`)
      .on('click', () => openItem(x.id))
      .addTo(map);
  });
  inCity.forEach((x) => bounds.push([x.geo.lat, x.geo.lng]));
  const m = map;
  requestAnimationFrame(() => {
    if (map !== m) return;
    m.invalidateSize();
    if (bounds.length === 1) m.setView(bounds[0], 14);
    else if (bounds.length) m.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 });
  });
}

// ---------- події ----------
// перемикання вкладок без стрибків: ряд кнопок, по якому клацнули, лишається на тому самому місці екрана,
// навіть коли новий вміст коротший (тоді знизу тимчасово тримаємо висоту); з меню зліва гортаємо вгору,
// лише якщо початок розділу вже сховався за верхнім краєм
function scroller() {
  for (let el = root.parentElement; el && el !== document.body; el = el.parentElement) {
    const o = getComputedStyle(el).overflowY;
    if ((o === 'auto' || o === 'scroll') && el.scrollHeight > el.clientHeight) return el;
  }
  return document.scrollingElement || document.documentElement;
}
function steady(b, fn) {
  const bar = b.closest('.fn-sub, .fn-tabs, .fn-seg');
  const sel = bar && ['fn-sub', 'fn-tabs', 'fn-seg'].find((c) => bar.classList.contains(c));
  const y = bar ? bar.getBoundingClientRect().top : 0;
  fn();
  const sc = scroller();
  const nb = sel && root.querySelector(`.${sel}`);
  if (nb && nb.offsetParent) {
    const d = nb.getBoundingClientRect().top - y;
    const m = root.querySelector('.fn-main');
    const room = sc.scrollHeight - sc.clientHeight - sc.scrollTop;
    if (m && d > room) {
      // сторінка має свою мінімальну висоту, тож частину добавки вона «з'їдає»: міряємо скільки й додаємо ще раз
      const h0 = m.offsetHeight, sh0 = sc.scrollHeight, add = d - room + 1;
      m.style.minHeight = `${h0 + add}px`;
      const eaten = add - (sc.scrollHeight - sh0);
      if (eaten > 0) m.style.minHeight = `${h0 + add + eaten}px`;
    }
    if (Math.abs(d) > 1) sc.scrollTop += d;
  } else if (b.closest('.fv, .fs-head, .fc-more') && root.getBoundingClientRect().top < 0) root.scrollIntoView({ block: 'start' });
}
function bind() {
  // обкладинка не завантажилась: плитка мапи, заглушка чи нічого
  root.addEventListener('error', (e) => {
    const t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.classList.contains('fn-img')) return;
    const x = t.dataset.fid && D?.items.find((y) => y.id === Number(t.dataset.fid));
    if (x) { t.outerHTML = x.geo && !x.geo.approx ? tileArt(x) : placeholder(x); return; }
    const sh = t.closest('.fd-shot');
    if (sh) sh.remove(); else t.remove();
  }, true);
  root.addEventListener('scroll', (e) => { if (e.target.matches?.('[data-rk]')) railArrows(e.target); }, true);
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-viewclose]') && !e.target.closest('button')) { S.shot = null; renderDetail(); return; }
    const b = e.target.closest('button, [data-close]');
    if (!b || !root.contains(b)) return;
    if (b.matches('[data-close]')) { closeItem(); return; }
    const nav = (fn) => steady(b, () => { fn(); S.q = ''; S.shown = 48; S.flash = ''; savePrefs(); render(); });
    if (b.dataset.sub) nav(() => { S.cat = 'watch'; S.sub = b.dataset.sub; });
    else if (b.dataset.gsub) nav(() => { S.cat = 'play'; S.gsub = b.dataset.gsub; });
    else if (b.dataset.gcity) nav(() => { S.cat = 'go'; S.gcity = b.dataset.gcity; S.city = b.dataset.gcity; });
    else if (b.dataset.cat != null) nav(() => { S.cat = b.dataset.cat; if (S.cat === 'play') S.gsub = 'all'; if (S.cat === 'go') S.gcity = ''; if (S.cat === 'watch') S.sub = 'all'; });
    else if (b.hasAttribute('data-achall')) { S.achAll = !S.achAll; renderDetail(); }
    else if (b.dataset.list) steady(b, () => { S.list = b.dataset.list; S.shown = 48; S.flash = ''; savePrefs(); render(); });
    else if (b.dataset.city) { S.city = b.dataset.city; savePrefs(); render(); }
    else if (b.dataset.wedit) { S.wedit = b.dataset.wedit === '1'; S.flash = ''; renderDetail(); if (S.wedit) root.querySelector('.fd-wform input')?.focus(); }
    else if (b.hasAttribute('data-add')) { S.adding = !S.adding; render(); if (S.adding) root.querySelector('.fn-add input')?.focus(); }
    else if (b.dataset.rail) { const r = b.parentElement.querySelector('[data-rk]'); r.scrollBy({ left: Number(b.dataset.rail) * r.clientWidth * 0.85, behavior: 'smooth' }); }
    else if (b.dataset.open) openItem(Number(b.dataset.open));
    else if (b.dataset.ask) { if (S.open !== Number(b.dataset.ask)) openItem(Number(b.dataset.ask), true); else { S.ask = true; renderDetail(); } }
    else if (b.dataset.askskip) { const id = Number(b.dataset.askskip); const it = D.items.find((x) => x.id === id); S.ask = false; if (it?.plan === 'done') renderDetail(); else setPlan(id, 'done', null); }
    else if (b.dataset.gst) { if (gstat(D.items.find((x) => x.id === Number(b.dataset.id))) !== b.dataset.gst) setGame(Number(b.dataset.id), b.dataset.gst, null); }
    else if (b.dataset.gfav) setGame(Number(b.dataset.id), null, b.dataset.gfav === '1');
    else if (b.dataset.plan) { S.ask = false; setPlan(Number(b.dataset.id), b.dataset.plan, null); }
    else if (b.dataset.shot) { S.shot = Number(b.dataset.shot); renderDetail(); }
    else if (b.dataset.shotnav) { const x = D.items.find((y) => y.id === S.open); const n = shotsOf(x).length; S.shot = (S.shot + Number(b.dataset.shotnav) + n) % n; renderDetail(); }
    else if (b.hasAttribute('data-more')) { S.shown += 48; render(); }
  });
  root.addEventListener('submit', (e) => {
    const f = e.target;
    e.preventDefault();
    if (f.classList.contains('fn-add')) { S.addCat = f.cat.value; savePrefs(); addItem(f.cat.value, f.t.value); }
    else if (f.classList.contains('fd-wform')) setWatch(Number(f.dataset.id), f.u.value);
    else if (f.classList.contains('fn-ask')) { const id = Number(f.dataset.id); S.ask = false; setPlan(id, 'done', f.n.value); }
  });
  root.addEventListener('change', (e) => {
    if (e.target.name === 'cat' && e.target.closest('.fn-add')) { S.addCat = e.target.value; savePrefs(); }
    else if (e.target.matches('[data-sort]')) { S.sort[sortKind(S.cat)] = e.target.value; S.shown = 48; savePrefs(); render(); }
  });
  root.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { S.q = e.target.value; S.shown = 48; render(); } });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && e.target.matches('[data-q]') && S.q) { e.stopPropagation(); S.q = ''; render(); } });
  document.addEventListener('keydown', (e) => {
    if (S.open == null || !root.isConnected || root.closest('[hidden]')) return;
    if (e.key === 'Escape') { if (S.shot != null) { S.shot = null; renderDetail(); } else closeItem(); }
    else if (S.shot != null && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const n = shotsOf(D.items.find((y) => y.id === S.open)).length;
      S.shot = (S.shot + (e.key === 'ArrowLeft' ? -1 : 1) + n) % n; renderDetail();
    }
  });
}

export async function show(opts) {
  ({ sb, mock: MOCK, fake } = opts);
  if (root !== opts.root) {
    root = opts.root;
    root.innerHTML = '<div class="fn"></div><div class="fn-dlg" hidden></div>';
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
