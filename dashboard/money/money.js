// LIFE Money v2: розділ «Гроші» всередині LIFE. Бокове меню й шапка LIFE лишаються, тут лише вміст
// розділу з власною навігацією зверху. Увесь леджер приходить одним пакетом з public.money_app(), тож періоди,
// фільтри, кільця категорій і потік рахуються тут і миттєві. Правка операції йде в public.money_edit(): вона пише
// лише overrides (сирі дані моно й старого обліку не чіпає) і перебудовує леджер за день операції.

const TZ = 'Europe/Kyiv';
const CACHE_KEY = 'app.v1';
const PREFS = 'life.money.prefs.v1';
// до 2025 у старому обліку лише річні підсумки одним днем
const DETAIL_FROM = '2025-01-01';
const PAGE = 150;
// вкладок усередині розділу більше немає, кожен вигляд
// це свій пункт бокового меню LIFE і своя адреса. SEC_VIEW: розділ LIFE (адреса) → вигляд тут.
const VIEWS = ['overview', 'budget', 'flow', 'shop', 'capital', 'portfolio', 'ops'];
const SEC_VIEW = { money: 'overview', budget: 'budget', flows: 'flow', purchases: 'shop', capital: 'capital', portfolio: 'portfolio', ops: 'ops' };
const VIEW_SEC = Object.fromEntries(Object.entries(SEC_VIEW).map(([s, v]) => [v, s]));
const UNITS = [['month', 'Місяць'], ['quarter', 'Квартал'], ['half', 'Півроку'], ['year', 'Рік'], ['all', 'Усе']];
// 8 перевірених кольорів категорій (валідатор палітри, світла й темна тема), далі «Інше» сірим
const NCOL = 8;
const OTHER = 'var(--k0)';

let sb = null, MOCK = false, fake = null, root = null, tipEl = null, dlg = null;
// LIVE(ключ): чи підключено цю вкладку в config.js connected. Непідключену LIFE відкриває окремим екземпляром
// модуля з прикладом, а тут її RPC не кличемо зовсім (інакше впала б функція, якої в базі ще немає).
let LIVE = () => true;
const notYetErr = (t) => Object.assign(new Error(`${t} ще не підключено`), { code: 'not_connected' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const q = (sel) => root.querySelector(sel);

// ---------- дати ----------
const fmtDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtTime = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtStamp = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtDayHead = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' });
const fmtDayFull = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const fmtDayShort = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const MONTHS = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const QUARTERS = ['I', 'II', 'III', 'IV'];

const todayKey = () => fmtDayKey.format(new Date());
const dd = (k) => new Date(k + 'T12:00:00Z');
const addDays = (k, n) => { const d = dd(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((dd(b) - dd(a)) / 864e5);
const pad = (n) => String(n).padStart(2, '0');
const ym = (k) => k.slice(0, 7);
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const minKey = (a, b) => (a < b ? a : b);
const monthLabel = (key) => `${MON[+key.slice(5, 7) - 1]} ${key.slice(2, 4)}`;
const dayLabel = (key) => `${+key.slice(8, 10)} ${MON[+key.slice(5, 7) - 1]}`;
const fmtWdDay = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long' });

function period(unit, anchor) {
  const y = +anchor.slice(0, 4), m = +anchor.slice(5, 7);
  if (unit === 'month') return { unit, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}`, label: `${MONTHS[m - 1]} ${y}`, short: `${MON[m - 1]} ${y}` };
  if (unit === 'quarter') {
    const qq = Math.ceil(m / 3), m1 = qq * 3 - 2;
    return { unit, from: `${y}-${pad(m1)}-01`, to: `${y}-${pad(m1 + 2)}-${pad(lastDay(y, m1 + 2))}`, label: `${QUARTERS[qq - 1]} квартал ${y}`, short: `${QUARTERS[qq - 1]} кв. ${y}` };
  }
  if (unit === 'half') {
    const h = m <= 6 ? 1 : 2, m1 = h === 1 ? 1 : 7;
    return { unit, from: `${y}-${pad(m1)}-01`, to: `${y}-${pad(m1 + 5)}-${pad(lastDay(y, m1 + 5))}`, label: `${h === 1 ? 'Перше' : 'Друге'} півріччя ${y}`, short: `${h} пів. ${y}` };
  }
  if (unit === 'year') return { unit, from: `${y}-01-01`, to: `${y}-12-31`, label: `${y} рік`, short: String(y) };
  return { unit, from: S.minDay, to: todayKey(), label: 'Увесь час', short: 'увесь час' };
}
function shift(unit, anchor, n) {
  const step = unit === 'month' ? 1 : unit === 'quarter' ? 3 : unit === 'half' ? 6 : 12;
  const t = (+anchor.slice(0, 4)) * 12 + (+anchor.slice(5, 7) - 1) + n * step;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}-01`;
}

// ---------- стан ----------
const S = {
  raw: null, tx: [], byId: new Map(), kinds: {}, cats: {}, accounts: [], usd: {}, usdKeys: [], rates: new Map(),
  minDay: '2020-01-01', ver: 0, monthlyKey: '', monthlyMap: null, pal: new Map(), flowOpen: new Set(), flowAll: false,
  // з 1 по 3 число поточний місяць ще порожній, тож «Гроші» відкриваються на минулому
  view: 'overview', ledger: 'personal', ccy: 'UAH', unit: 'month', anchor: +todayKey().slice(8, 10) <= 3 ? shift('month', todayKey().slice(0, 8) + '01', -1) : todayKey().slice(0, 8) + '01',
  f: { q: '', type: 'main', cat: '', flow: '', acc: '', noReceipt: false }, shown: PAGE,
  drill: { sp: null, inc: null }, leaf: { sp: null, inc: null }, grp: { sp: null, inc: null }, mer: { sp: null, inc: null }, wview: { sp: null, inc: null }, catAll: false, items: {}, trend: 'pair', tips: [], loading: false, err: '',
  cap: null, capLoading: false, capErr: '', savedKey: '', savedMap: null,
  pf: null, pfLoading: false, pfErr: '', pfGran: 'day',
  bud: new Map(), budLoading: false, budErr: '', budMonth: todayKey().slice(0, 8) + '01', budTab: 'month',
  plan: null, planLoading: false, planErr: '',
  mp: null, mpLoading: false, mpErr: '', mpSel: null, mpGrp: null, mpMonth: null, mpShown: 60, mpRepAll: false,
  // «Покупки»: стаття категорії (food, market чи id кореня), у статті вибрана підкатегорія, група товарів
  shopCat: 'food', shopSub: null, shopGrp: null, shopBase: null, shopVer: -1,
  food: null, foodVer: -1, foodSel: null, foodMer: null, foodGrp: null, foodMonth: null, foodShown: 60, foodRepAll: false, foodMerAll: false,
};
try {
  const p = JSON.parse(localStorage.getItem(PREFS) || '{}');
  if (p.ledger === 'business') S.ledger = 'business';
  if (p.ccy === 'USD') S.ccy = 'USD';
  if (UNITS.some(([u]) => u === p.unit)) S.unit = p.unit;
  if (p.trend === 'cats') S.trend = 'cats';
  if (p.pfGran === 'month') S.pfGran = 'month';
  if (p.budTab === 'future') S.budTab = 'future';
  // старі вигляди «Їжа» і «Маркетплейси» тепер статті «Покупок»
  if (typeof p.shopCat === 'string' && p.shopCat) S.shopCat = p.shopCat;
  else if (p.view === 'market' || p.view === 'food') S.shopCat = p.view;
} catch { /* */ }
function resetDrill() {
  S.drill = { sp: null, inc: null }; S.leaf = { sp: null, inc: null }; S.grp = { sp: null, inc: null }; S.buysAll = false;
  S.mer = { sp: null, inc: null }; S.wview = { sp: null, inc: null };
}
const savePrefs = () => {
  try { localStorage.setItem(PREFS, JSON.stringify({ view: S.view, ledger: S.ledger, ccy: S.ccy, unit: S.unit, trend: S.trend, pfGran: S.pfGran, shopCat: S.shopCat, budTab: S.budTab })); } catch { /* */ }
};

// ---------- кеш у IndexedDB (пакет ~1,5 МБ, у localStorage тісно поруч з LIFE) ----------
const idb = {
  db: null,
  open() {
    this.db ||= new Promise((res, rej) => {
      const r = indexedDB.open('life-money', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return this.db;
  },
  async get(k) {
    try {
      const db = await this.open();
      return await new Promise((res) => { const g = db.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); });
    } catch { return null; }
  },
  async set(k, v) { try { (await this.open()).transaction('kv', 'readwrite').objectStore('kv').put(v, k); } catch { /* */ } },
  async del(k) { try { (await this.open()).transaction('kv', 'readwrite').objectStore('kv').delete(k); } catch { /* */ } },
};

// ---------- дані ----------
// рядок money_row: [id, tx_id (null = як id), дата, E/I/T, сума грн, сума операції, валюта, категорія, потік,
//                   правило потоку, мерчант, нотатка, № рахунку, джерело, чек 0/1, час]
function rateFor(d) {
  const k = ym(d);
  if (S.rates.has(k)) return S.rates.get(k);
  let r = null;
  for (const x of S.usdKeys) { if (x <= k) r = S.usd[x]; else break; }
  r = +(r || S.usd[S.usdKeys[0]] || 40);
  S.rates.set(k, r);
  return r;
}
function parseRow(r) {
  return {
    r, id: r[0], txid: r[1] || r[0], d: r[2], ty: r[3], uah: +r[4] || 0, amt: r[5], ccy: r[6], cat: r[7], flow: r[8], rule: r[9],
    m: r[10] || '', note: r[11] || '', acc: r[12], src: r[13], rc: r[14], at: r[15], what: r[16] || '', usdv: (+r[4] || 0) / rateFor(r[2]),
  };
}
function ingest(raw) {
  S.raw = raw;
  S.kinds = Object.fromEntries((raw.kinds || []).map((k) => [k.k, k]));
  S.cats = Object.fromEntries((raw.cats || []).map((c) => [c.id, c]));
  S.accounts = raw.accounts || [];
  S.usd = raw.usd || {};
  S.usdKeys = Object.keys(S.usd).sort();
  S.rates = new Map();
  S.items = raw.items || {};
  S.tx = (raw.tx || []).map(parseRow);
  adjustTx();
  S.byId = new Map(S.tx.map((t) => [t.id, t]));
  S.minDay = S.tx.length ? S.tx[S.tx.length - 1].d : todayKey();
  S.ver++;
}

// Поправки поверх леджера лише для показу (база, бот і бюджет їх не бачать), з 2025 року, де дані детальні:
// 1) повернення гасить свою покупку (той самий мерчант, до 120 днів раніше): повне прибирає обидві операції
//    з витрат, часткове зменшує покупку в її ж місяці;
// 2) податки (5% єдиний + 1% військовий) нараховуються витратою в день кожного доходу на ФОП, ЄСВ першого
//    числа щомісяця, а самі сплати раз на квартал ідуть «поза підрахунком», тож місяці не стрибають.
//    Податок з бізнес-доходу іде в бізнес-облік, решта в особистий.
const TAX_RATE = 0.06;
const ESV = { 2025: 1760, 2026: 1902.34 };
const PSEUDO = {
  refunded: { k: 'refunded', t: 'Куплено й повернуто', real: null, ledger: 'personal', pseudo: true },
  tax_paid: { k: 'tax_paid', t: 'Податки сплачено (нараховані з доходу)', real: null, ledger: 'personal', pseudo: true },
};
function adjustTx() {
  Object.assign(S.kinds, PSEUDO);
  const tx = S.tx, calc = [];
  // «Скасування. BOLT» це повернення від Bolt: префікс і регістр не враховуємо
  const mkey = (m) => merchKey(String(m || '').replace(/^скасування\.?\s*/i, ''));
  const isSpend = (t) => t.ty === 'E' && S.kinds[t.flow]?.real === 'spend';
  const ledgerOf = (t) => S.kinds[t.flow]?.ledger;
  const reprice = (t) => { t.usdv = t.uah / rateFor(t.d); };
  const refunds = tx.filter((r) => r.d >= DETAIL_FROM && isSpend(r) && r.uah < 0 && r.m);
  // спершу всі точні пари по сумі, потім часткові: інакше дрібне повернення займає чужу покупку
  for (const exact of [true, false]) for (const r of refunds) {
    if (r.vflow) continue;
    const amt = -r.uah, m = mkey(r.m), lim = addDays(r.d, -120);
    let best = null, bestScore = Infinity;
    for (const p of tx) {
      if (p === r || p.vflow || p.d > r.d || p.d < lim || p.uah < amt - 1 || !isSpend(p) || ledgerOf(p) !== ledgerOf(r) || mkey(p.m) !== m) continue;
      const same = Math.abs(p.uah - amt) < 1;
      if (exact && !same) continue;
      const score = (same ? 0 : 1e6) + daysBetween(p.d, r.d);
      if (score < bestScore) { best = p; bestScore = score; }
    }
    if (!best) continue;
    best.uah0 ??= best.uah;
    best.uah = Math.max(0, best.uah - amt); reprice(best);
    best.refunded = (best.refunded || 0) + amt;
    if (best.uah < 0.5) best.vflow = 'refunded';
    r.vflow = 'refunded'; r.refundOf = best.id;
  }
  const fop = new Set(S.accounts.map((a, i) => (a.k === 'fop' ? i : -1)).filter((i) => i >= 0));
  const add = (o) => { const t = { r: null, amt: null, ccy: null, cat: 'e:taxes', rule: 'calc', src: 'calc', rc: 0, at: null, what: '', calc: true, ...o }; t.txid = t.id; reprice(t); calc.push(t); };
  const src = (t) => (t.m || catName(t.cat)).replace(/^Від:\s*/i, '');
  let last = DETAIL_FROM;
  for (const t of tx) {
    if (t.d < DETAIL_FROM) continue;
    if (t.d > last) last = t.d;
    if (t.flow === 'tax' && t.ty === 'E') { t.vflow = 'tax_paid'; continue; }
    if (t.ty !== 'I' || !fop.has(t.acc) || (t.flow !== 'income' && t.flow !== 'business_income') || t.rule === 'income-self-transfer') continue;
    add({ id: `calc:tax:${t.id}`, d: t.d, ty: 'E', uah: t.uah * TAX_RATE, flow: t.flow === 'business_income' ? 'business' : 'tax', acc: t.acc,
      m: `Податок 6% з ${src(t)}`, what: `Податок 6% з ${src(t)}`, note: `дохід ${nf0.format(Math.round(t.uah))} ₴`, of: t.id });
  }
  const now = todayKey() > last ? todayKey() : last;
  for (let m = DETAIL_FROM; m <= now; m = shift('month', m, 1)) {
    const y = +m.slice(0, 4), v = ESV[y] ?? ESV[Math.max(...Object.keys(ESV).map(Number))];
    add({ id: `calc:esv:${ym(m)}`, d: m, ty: 'E', uah: v, flow: 'tax', acc: null, m: 'ЄСВ', what: 'ЄСВ за місяць', note: 'Єдиний соціальний внесок' });
  }
  S.tx = tx.concat(calc).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
}

const val = (t) => (S.ccy === 'USD' ? t.usdv : t.uah);
const kindOf = (t) => S.kinds[t.vflow || t.flow] || { k: t.flow, t: t.flow, real: null, ledger: 'personal' };
// spend / income поточного обліку, other = рахується в іншому обліку, off = не рахується взагалі
function roleOf(t) {
  const k = kindOf(t);
  if (k.real && t.ty === (k.real === 'spend' ? 'E' : 'I')) return k.ledger === S.ledger ? k.real : 'other';
  return 'off';
}
// нараховані податки мають свою категорію навіть там, де довідник її не знає (демо)
const CAT_FALLBACK = { 'e:taxes': 'Податки' };
const catName = (id) => (!id || id === '_none' ? 'Без категорії' : S.cats[id]?.t || CAT_FALLBACK[id] || id.replace(/^[ei]:/, ''));
function rootOf(id) {
  let c = S.cats[id], guard = 0;
  while (c && c.p && S.cats[c.p] && guard++ < 6) c = S.cats[c.p];
  return c ? c.id : (id || '_none');
}
function catPath(id) {
  const r = rootOf(id);
  return r !== id && S.cats[r] ? `${catName(r)} · ${catName(id)}` : catName(id);
}
const accName = (i) => S.accounts[i]?.t || '';
const ledgerName = () => (S.ledger === 'business' ? 'Бізнес' : 'Особисті');

// ---------- формат ----------
const nf0 = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function money(v, exact = false) {
  const a = Math.abs(v), sign = v < 0 ? '−' : '';
  const s = exact ? nf2.format(a) : nf0.format(Math.round(a));
  return S.ccy === 'USD' ? `${sign}$${s}` : `${sign}${s} ₴`;
}
function compact(v) {
  const a = Math.abs(v), sign = v < 0 ? '−' : '', c = S.ccy === 'USD' ? '$' : '';
  if (a >= 1e6) return `${sign}${c}${nf1.format(a / 1e6)} млн`;
  if (a >= 1e3) return `${sign}${c}${nf0.format(Math.round(a / 1e3))} тис.`;
  return `${sign}${c}${nf0.format(Math.round(a))}`;
}
const CCY_SIGN = { EUR: '€', USD: '$', UAH: '₴', GBP: '£', PLN: 'zł' };
const origAmount = (t) => (t.ccy ? `${CCY_SIGN[t.ccy] || t.ccy + ' '}${nf2.format(Math.abs(t.amt))}` : '');
const pct = (a, b) => (b > 0 ? `${nf0.format(Math.round((a / b) * 100))}%` : '');
const plural = (n, one, few, many) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
// Зміна проти минулого періоду стрілкою і словом-кольором: для витрат зростання погане, для доходу добре.
// Колір лише від 10%, менше вважаємо шумом.
function deltaChip(cur, prev, upIsGood) {
  if (!(prev > 0) || cur == null) return '';
  const p = (cur - prev) / prev;
  if (Math.abs(p) < 0.005) return '<span class="dchip">без змін</span>';
  const cls = Math.abs(p) < 0.1 ? '' : (p > 0) === upIsGood ? ' good' : ' bad';
  return `<span class="dchip${cls}">${p > 0 ? '↑' : '↓'} ${nf0.format(Math.round(Math.abs(p) * 100))}%</span>`;
}
function deltaCell(cur, prev, upIsGood) {
  if (prev == null) return '<span class="cdl n">нова</span>';
  if (!(prev > 0)) return '';
  const p = (cur - prev) / prev;
  if (Math.abs(p) < 0.005) return '<span class="cdl">0%</span>';
  const cls = Math.abs(p) < 0.1 ? '' : (p > 0) === upIsGood ? ' good' : ' bad';
  return `<span class="cdl${cls}">${p > 0 ? '↑' : '↓'}${nf0.format(Math.min(999, Math.round(Math.abs(p) * 100)))}%</span>`;
}

// ---------- підрахунки ----------
function addCat(map, id, v) {
  const r = rootOf(id);
  let e = map.get(r);
  if (!e) { e = { id: r, v: 0, n: 0, kids: new Map() }; map.set(r, e); }
  e.v += v; e.n++;
  const kid = id || '_none';
  const k = e.kids.get(kid) || { id: kid, v: 0, n: 0 };
  k.v += v; k.n++;
  e.kids.set(kid, k);
}
const bump = (map, k, v) => map.set(k, (map.get(k) || 0) + v);

function agg(from, to) {
  const r = { inc: 0, sp: 0, spCats: new Map(), incCats: new Map(), merch: new Map(), merchN: new Map(), days: new Map(), off: new Map(), other: { inc: 0, sp: 0 }, spRows: [], n: 0 };
  for (const t of S.tx) {
    if (t.d < from || t.d > to) continue;
    const role = roleOf(t), v = val(t);
    if (role === 'spend') {
      r.sp += v; r.n++;
      addCat(r.spCats, t.cat, v);
      const mk = t.m || catName(t.cat);
      bump(r.merch, mk, v); bump(r.merchN, mk, 1);
      bump(r.days, t.d, v);
      r.spRows.push(t);
    } else if (role === 'income') {
      r.inc += v;
      addCat(r.incCats, t.cat, v);
    } else if (role === 'other') {
      if (t.ty === 'E') r.other.sp += v; else r.other.inc += v;
    } else if (t.ty !== 'T' && t.vflow !== 'refunded') {
      bump(r.off, `${t.vflow || t.flow}|${t.ty}`, v);
    }
  }
  return r;
}
// доходи й витрати по місяцях поточного обліку й валюти (і витрати за коренем категорії), кеш до зміни даних
function monthly() {
  const key = `${S.ledger}|${S.ccy}|${S.ver}`;
  if (S.monthlyKey === key) return S.monthlyMap;
  const m = new Map();
  for (const t of S.tx) {
    const role = roleOf(t);
    if (role !== 'spend' && role !== 'income') continue;
    const k = ym(t.d);
    let e = m.get(k);
    if (!e) { e = { inc: 0, sp: 0, cats: new Map() }; m.set(k, e); }
    if (role === 'spend') { e.sp += val(t); bump(e.cats, rootOf(t.cat), val(t)); } else e.inc += val(t);
  }
  S.monthlyKey = key; S.monthlyMap = m;
  return m;
}

// Кольори: 8 перевірених відтінків отримують 8 найбільших категорій вибраного періоду, решта сіра. Щоб колір ішов
// за категорією, а не за місцем у списку, кожна має «свій» відтінок за рангом за останні 12 місяців (підкатегорії
// за всі детальні дані): «Дім» синій у будь-якому місяці, де він серед восьми. Вільний відтінок дістається
// категорії, яка цього періоду піднялась у вісімку. Кільце, список, тренд і потік на екрані беруть ту саму мапу.
function totals(kind, parent, from, to) {
  const role = kind === 'inc' ? 'income' : 'spend';
  const tot = new Map();
  for (const t of S.tx) {
    if (t.d < from || t.d > to || roleOf(t) !== role) continue;
    const r = rootOf(t.cat);
    if (parent) { if (r === parent) bump(tot, t.cat || '_none', t.uah); } else bump(tot, r, t.uah);
  }
  return [...tot.entries()].filter(([id, v]) => id !== '_none' && v > 0).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
function palette(kind, parent = null) {
  const p = period(S.unit, S.anchor);
  const key = `${S.ledger}|${kind}|${parent || ''}|${p.from}|${p.to}|${S.ver}`;
  if (S.pal.has(key)) return S.pal.get(key);
  const today = todayKey();
  const pref = totals(kind, parent, parent ? DETAIL_FROM : addDays(today, -365), today);
  const rank = new Map(pref.map((id, i) => [id, i]));
  const top = totals(kind, parent, p.from, minKey(p.to, today)).slice(0, NCOL)
    .sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
  const slot = new Map(), used = new Set();
  for (const id of top) { const r = rank.get(id); if (r != null && r < NCOL && !used.has(r)) { slot.set(id, r); used.add(r); } }
  for (const id of top) {
    if (slot.has(id)) continue;
    let i = 0;
    while (used.has(i)) i++;
    slot.set(id, i); used.add(i);
  }
  const map = new Map([...slot.entries()].sort((a, b) => a[1] - b[1]).map(([id, i]) => [id, `var(--k${i + 1})`]));
  S.pal.set(key, map);
  return map;
}
const colorOf = (kind, id, parent = null) => palette(kind, parent).get(id) || OTHER;
// колір вузла для провалювання: сіра (дев'ята й далі) категорія бере колір витрат чи доходу, щоб її було видно на сірому
const nodeColor = (kind, id) => { const c = colorOf(kind, id); return c === OTHER ? (kind === 'inc' ? 'var(--inc)' : 'var(--sp)') : c; };

// ---------- іконки категорій ----------
// Лінійні іконки 24×24 (stroke = колір категорії). Ключ = id кореня без «e:» / «i:», невідома категорія = три крапки.
const ICON_SVG = {
  cart: '<path d="M3 4h2.2l2.3 10.5h10.3L20 7.5H6.4"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
  food: '<path d="M6.5 3v18M4 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2.2 1.4-3.2 4-3.2 8H17"/>',
  home: '<path d="M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5M10 20v-5h4v5"/>',
  car: '<path d="M4.5 12.5 6.8 7h10.4l2.3 5.5v4h-15z"/><path d="M7 16.5V19M17 16.5V19M7.5 13.5h1M15.5 13.5h1"/>',
  health: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
  shirt: '<path d="M8 4 4 7l2 3 2-1v11h8V9l2 1 2-3-4-3c-.5 1.5-2 2.5-4 2.5S8.5 5.5 8 4Z"/>',
  gift: '<rect x="4" y="8.5" width="16" height="4" rx="1"/><path d="M5.5 12.5V20h13v-7.5M12 8.5V20M12 8.5S9.5 4 7.6 5.6C6 7 8.5 8.5 12 8.5Zm0 0s2.5-4.5 4.4-2.9C18 7 15.5 8.5 12 8.5Z"/>',
  plane: '<path d="M3.5 12.5 20.5 5l-4 14-4.7-4.4L8.5 17v-4.2zM11.8 14.6l8.7-9.6"/>',
  bus: '<rect x="5.5" y="4" width="13" height="13" rx="2.5"/><path d="M5.5 11h13M8.5 14h.01M15.5 14h.01M7.5 17v2.5M16.5 17v2.5"/>',
  paw: '<path d="M12 20c-2.8 0-4.8-1.4-4.8-3.4 0-2.3 2.4-5.1 4.8-5.1s4.8 2.8 4.8 5.1c0 2-2 3.4-4.8 3.4Z"/><circle cx="6" cy="10.5" r="1.6"/><circle cx="9.4" cy="6.5" r="1.6"/><circle cx="14.6" cy="6.5" r="1.6"/><circle cx="18" cy="10.5" r="1.6"/>',
  monitor: '<rect x="3.5" y="5" width="17" height="11" rx="1.8"/><path d="M9 20h6M12 16v4"/>',
  repeat: '<path d="M4 11a7 7 0 0 1 12.2-4.7l2.3 2.2M20 13a7 7 0 0 1-12.2 4.7l-2.3-2.2M18.5 4v4.5H14M5.5 20v-4.5H10"/>',
  receipt: '<path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3zM9 8.5h6M9 12h6M9 15.5h3.5"/>',
  heart: '<path d="M12 19.5s-7.5-4.5-7.5-9.8A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.5c0 5.3-7.5 9.8-7.5 9.8Z"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-3.6 3.5-5.5 7-5.5s6.2 1.9 7 5.5"/>',
  card: '<rect x="3.5" y="6" width="17" height="12" rx="2"/><path d="M3.5 10h17M7 14.5h4"/>',
  cash: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5h.01M17.5 14.5h.01"/>',
  sparkle: '<path d="M11 3.5 12.8 9l5.7 1.9-5.7 1.9L11 18.5l-1.8-5.7-5.7-1.9L9.2 9z"/><path d="M18.5 15.5v4.5M16.3 17.8h4.4"/>',
  ticket: '<path d="M4 7.5h16v3a1.8 1.8 0 0 0 0 3.6v3H4v-3a1.8 1.8 0 0 0 0-3.6z"/><path d="M14 8.5v1.5M14 11.3v1.4M14 14v1.5"/>',
  book: '<path d="M4.5 5.5c2.5-1 5-1 7.5.5 2.5-1.5 5-1.5 7.5-.5v13c-2.5-1-5-1-7.5.5-2.5-1.5-5-1.5-7.5-.5zM12 6v13"/>',
  case: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 12.5h17"/>',
  box: '<path d="M4 8 12 4l8 4v8.5L12 20.5 4 16.5zM4 8l8 4 8-4M12 12v8.5"/>',
  trend: '<path d="M4 17 9.5 11.5l3.5 3.5L20 8M15 8h5v5"/>',
  flame: '<path d="M12 20.5c-3.3 0-5.5-2.2-5.5-5.2 0-3.5 3-5.3 3.5-9.3 2.8 1.5 3.5 4.3 3.3 6.3 1-.5 1.7-1.6 2-2.8 1.4 1.5 2.2 3.4 2.2 5.6 0 3.1-2.3 5.4-5.5 5.4Z"/>',
  recycle: '<path d="M8 8.5l2.3-3.9a2 2 0 0 1 3.4 0l2 3.4M17.8 11l2 3.5a2 2 0 0 1-1.7 3H14M10 17.5H5.9a2 2 0 0 1-1.7-3l2-3.5"/><path d="M14 8.5h2.2V6.3M15.5 19.7 14 17.5l1.5-2.2M5 10l1.2 1.5 2.1-.7"/>',
  target: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>',
  cap: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.5V16c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4.5M21.5 9.5V14"/>',
  dots: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
  scale: '<path d="M12 4v16M8 20h8M5 7.5h14M7.5 7.5 5 13a2.5 2.5 0 0 0 5 0zM16.5 7.5 14 13a2.5 2.5 0 0 0 5 0z"/>',
  coins: '<ellipse cx="9.5" cy="8" rx="5" ry="2.5"/><path d="M4.5 8v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5V8M9.5 14.5v2c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4c0-1.4-2.2-2.5-5-2.5"/>',
  mountain: '<path d="M3 19.5 9.5 8l3.5 6 2-3 6 8.5zM9.5 8V4.5l3 1.2-3 1.2"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
};
const CAT_ICON = {
  groceries: 'cart', 'eating-out': 'food', home: 'home', car: 'car', healthcare: 'health', 'clothes-shoes': 'shirt', gifts: 'gift',
  travel: 'plane', transport: 'bus', pets: 'paw', technics: 'monitor', subscriptions: 'repeat', taxes: 'receipt', charity: 'heart',
  weeding: 'heart', debts: 'card', fees: 'card', rewards: 'card', cash: 'cash', beauty: 'sparkle', entertainment: 'ticket',
  educations: 'book', work: 'case', business: 'case', freelance: 'case', aliexpress: 'box', delivery: 'box',
  investments: 'trend', 'crypto-investing': 'trend', 'realized-capital-gain-loss': 'trend', smoking: 'flame', 'waste-sorting': 'recycle',
  'airsoft-gun': 'target', teaching: 'cap', other: 'dots', 'balance-correction': 'scale', 'realized-fx-gain-loss': 'scale',
  'cashback-rewards': 'coins', hobby: 'mountain', _transfer: 'swap',
};
const iconKey = (id) => CAT_ICON[String(id || '').replace(/^[ei]:/, '').split('/')[0]] || 'dots';
// значок категорії в кольоровій плитці; size = клас розміру (s для рядків операцій)
const catIcon = (id, color, size = '') => `<span class="cic${size ? ` ${size}` : ''}" style="--c:${color}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON_SVG[iconKey(id)]}</svg></span>`;

// ---------- підказки ----------
const tipAt = (html) => { S.tips.push(html); return S.tips.length - 1; };
function showTip(html, x, y) {
  tipEl.innerHTML = html;
  tipEl.hidden = false;
  const r = tipEl.getBoundingClientRect();
  let left = x + 14, top = y + 14;
  if (left + r.width > innerWidth - 8) left = x - r.width - 14;
  if (top + r.height > innerHeight - 8) top = y - r.height - 14;
  // на великому моніторі сторінка в zoom (styles.css, --z): координати миші екранні, style.left ні
  const z = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  tipEl.style.left = `${Math.max(8, left) / z}px`;
  tipEl.style.top = `${Math.max(8, top) / z}px`;
}
const hideTip = () => { if (tipEl) tipEl.hidden = true; };
// Перехрестя: елемент з data-ti може нести data-hg="y|колір|підпис;..." (горизонтальні лінії до осі) і data-vx (вертикаль).
// Малює їх guides() поверх графіка в <g class="xh">, яку кожен графік кладе останньою (xhG).
const hg = (vx, lines) => ` data-vx="${vx.toFixed(1)}" data-hg="${esc(lines.filter((l) => l && Number.isFinite(l[0])).map(([y, c, t]) => `${y.toFixed(1)}|${c}|${t}`).join(';'))}"`;
const xhG = (x1, x2, y1, y2) => `<g class="xh" data-x1="${x1}" data-x2="${x2}" data-y1="${y1}" data-y2="${y2}"></g>`;
let guideFor = null;
function guides(el) {
  if (guideFor === el) return;
  clearGuides();
  const g = el?.closest('svg')?.querySelector(':scope > .xh');
  if (!g || el.dataset.vx == null) return;
  guideFor = el;
  const { x1, x2, y1, y2 } = g.dataset;
  let h = `<line class="xv" x1="${el.dataset.vx}" x2="${el.dataset.vx}" y1="${y1}" y2="${y2}"/>`;
  for (const part of (el.dataset.hg || '').split(';').filter(Boolean)) {
    const [y, c, t] = part.split('|');
    const w = t.length * 6.6 + 12;
    h += `<line class="xl" x1="${x1}" x2="${x2}" y1="${y}" y2="${y}" style="stroke:${c}"/>
      <rect class="xp" x="${+x1 - w - 3}" y="${+y - 9}" width="${w}" height="18" rx="5" style="fill:${c}"/><text class="xt" x="${+x1 - 9}" y="${+y + 4}" text-anchor="end">${t}</text>`;
  }
  g.innerHTML = h;
}
function clearGuides() {
  if (!guideFor) return;
  guideFor.closest('svg')?.querySelector(':scope > .xh')?.replaceChildren();
  guideFor = null;
}
const tipRow = (color, name, v, tot) => `<div class="r${tot ? ' tot' : ''}"><span>${color ? `<i style="background:${color}"></i>` : ''}${esc(name)}</span><span>${v}</span></div>`;

// ---------- графіки ----------
// Чисті поділки осі: крок 1, 2, 2.5 чи 5 на порядок, верх осі кратний кроку
function niceStep(v) {
  const p = 10 ** Math.floor(Math.log10(v)), n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
function axis(v) {
  const step = niceStep(Math.max(v, 1) / 4);
  const top = Math.max(step, Math.ceil(Math.max(v, 1) / step) * step);
  const ticks = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(t);
  return { max: top, ticks };
}
// Стовпчик з заокругленим верхом, низ на базовій лінії
function barPath(x, top, bw, base) {
  const hh = base - top;
  if (hh <= 0.5) return '';
  const r = Math.min(4, hh, bw / 2);
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${base} Z`;
}

// Пари стовпчиків: дохід і витрати за місяць чи рік. items: [{key, label, title, inc, sp, sel}]
// Скільки графік може підрости, щоб панель не була нижчою за сусідню в тому ж ряду (інакше під графіком порожнеча)
function rowFill(el) {
  const pnl = el.closest('.pnl');
  const sibs = pnl ? [...pnl.parentElement.children].filter((x) => x !== pnl && x.offsetTop === pnl.offsetTop) : [];
  if (!sibs.length) return 0;
  const all = [pnl, ...sibs];
  all.forEach((x) => { x.style.alignSelf = 'start'; });
  const ex = Math.max(...sibs.map((x) => x.offsetHeight)) - pnl.offsetHeight;
  all.forEach((x) => { x.style.alignSelf = ''; });
  return ex > 16 ? Math.min(ex, 360) : 0;
}
function barsSvg(items, w, h = 240) {
  const padL = 56, padR = 6, padT = 10, padB = 26;
  const { max, ticks } = axis(Math.max(...items.map((i) => Math.max(i.inc, i.sp))));
  const pw = w - padL - padR, ph = h - padT - padB, base = padT + ph;
  const gw = pw / Math.max(1, items.length);
  const bw = Math.max(3, Math.min(26, (gw - 10) / 2));
  const y = (v) => padT + ph - (Math.max(0, v) / max) * ph;
  const every = Math.ceil(items.length / Math.max(1, Math.floor(pw / 46)));
  const anySel = items.some((i) => i.sel);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Дохід і витрати">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`;
  items.forEach((it, i) => {
    const cx = padL + gw * i + gw / 2;
    const tip = tipAt(`<b>${esc(it.title || it.label)}</b>${tipRow('var(--inc)', 'Дохід', money(it.inc))}${tipRow('var(--sp)', 'Витрати', money(it.sp))}${tipRow('', 'Залишилось', money(it.inc - it.sp), true)}`);
    s += `<g class="bar-g${it.sel ? ' sel' : ''}" data-pick="${it.key}" data-ti="${tip}"${hg(cx, [[y(it.inc), 'var(--inc)', compact(it.inc)], [y(it.sp), 'var(--sp)', compact(it.sp)]])}>
      <rect class="hit" x="${padL + gw * i}" y="${padT}" width="${gw}" height="${ph + padB}"/>
      <path class="m" fill="var(--inc)" d="${barPath(cx - bw - 1, y(it.inc), bw, base)}"/><path class="m" fill="var(--sp)" d="${barPath(cx + 1, y(it.sp), bw, base)}"/>
      ${i % every === 0 || it.sel ? `<text class="lab" x="${cx}" y="${h - 7}" text-anchor="middle">${esc(it.label)}</text>` : ''}
    </g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${base}" y2="${base}"/>${xhG(padL, w - padR, padT, base)}</svg>`;
  return { html: s, sel: anySel };
}

// Витрати по місяцях стосом за категоріями. items: [{key, label, title, cats: Map root -> v, sp, sel}]
function stackSvg(items, w, h = 260) {
  const padL = 56, padR = 6, padT = 10, padB = 26;
  const { max, ticks } = axis(Math.max(...items.map((i) => i.sp)));
  const pw = w - padL - padR, ph = h - padT - padB, base = padT + ph;
  const gw = pw / Math.max(1, items.length);
  const bw = Math.max(6, Math.min(44, gw - 12));
  const k = ph / max;
  const every = Math.ceil(items.length / Math.max(1, Math.floor(pw / 46)));
  const pal = palette('sp');
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Витрати за категоріями по місяцях">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${base - t * k}" y2="${base - t * k}"/><text x="${padL - 8}" y="${base - t * k + 4}" text-anchor="end">${compact(t)}</text>`;
  items.forEach((it, i) => {
    const x = padL + gw * i + (gw - bw) / 2;
    // спершу 8 кольорових у порядку палітри, решта одним сірим шматком згори
    const segs = [];
    let rest = 0;
    for (const [id, v] of it.cats) { if (v <= 0) continue; const c = pal.get(id); if (c && c !== OTHER) segs.push({ id, v, c }); else rest += v; }
    segs.sort((a, b) => +a.c.match(/\d+/)[0] - +b.c.match(/\d+/)[0]);
    if (rest > 0) segs.push({ id: '_rest', v: rest, c: OTHER });
    let yTop = base, rects = '';
    segs.forEach((g, j) => {
      const hh = g.v * k;
      yTop -= hh;
      if (j === segs.length - 1) rects += `<path class="m" fill="${g.c}" d="${barPath(x, yTop, bw, yTop + hh)}"/>`;
      else if (hh >= 0.5) rects += `<rect class="m" x="${x}" y="${yTop}" width="${bw}" height="${hh}" fill="${g.c}"/>`;
    });
    const top5 = segs.filter((g) => g.id !== '_rest').sort((a, b) => b.v - a.v).slice(0, 6);
    const tip = tipAt(`<b>${esc(it.title || it.label)}</b>${top5.map((g) => tipRow(g.c, catName(g.id), money(g.v))).join('')}${rest > 0 ? tipRow(OTHER, 'Решта категорій', money(rest)) : ''}${tipRow('', 'Усього', money(it.sp), true)}`);
    s += `<g class="bar-g stk${it.sel ? ' sel' : ''}" data-pick="${it.key}" data-ti="${tip}"${hg(x + bw / 2, [[base - it.sp * k, 'var(--sp)', compact(it.sp)]])}>
      <rect class="hit" x="${padL + gw * i}" y="${padT}" width="${gw}" height="${ph + padB}"/>${rects}
      ${i % every === 0 || it.sel ? `<text class="lab" x="${x + bw / 2}" y="${h - 7}" text-anchor="middle">${esc(it.label)}</text>` : ''}
    </g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${base}" y2="${base}"/>${xhG(padL, w - padR, padT, base)}</svg>`;
  return { html: s, sel: items.some((i) => i.sel) };
}

// Накопичені витрати місяця проти середнього трьох попередніх
function cumChart(el, cur, ref, nDays, monthKey, daily, h = 250) {
  const w = Math.max(280, el.clientWidth), padL = 56, padR = 74, padT = 12, padB = 26;
  const pw = w - padL - padR, ph = h - padT - padB;
  const { max, ticks } = axis(Math.max(cur[cur.length - 1] || 0, ref ? ref[nDays - 1] : 0));
  const x = (i) => padL + (nDays > 1 ? (i / (nDays - 1)) * pw : 0);
  const y = (v) => padT + ph - (Math.max(0, v) / max) * ph;
  const line = (arr) => arr.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Витрати накопичено за місяць">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${padL + pw}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`;
  for (const dday of [1, 8, 15, 22, 29]) if (dday <= nDays) s += `<text x="${x(dday - 1)}" y="${h - 7}" text-anchor="middle">${dday}</text>`;
  if (ref) s += `<path d="${line(ref)}" fill="none" stroke="var(--muted)" stroke-width="2" stroke-dasharray="4 4" stroke-linecap="round"/>`;
  if (cur.length) {
    const last = cur.length - 1;
    s += `<path d="${line(cur)} L${x(last)},${padT + ph} L${x(0)},${padT + ph} Z" fill="var(--sp)" opacity=".12"/>
      <path d="${line(cur)}" fill="none" stroke="var(--sp)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
      <circle cx="${x(last)}" cy="${y(cur[last])}" r="5" fill="var(--sp)" stroke="var(--surface)" stroke-width="2"/>
      <text x="${x(last) + 10}" y="${y(cur[last]) + 4}" style="fill:var(--ink);font-weight:650">${compact(cur[last])}</text>`;
    if (ref && last < nDays - 1) s += `<text x="${x(nDays - 1) + 6}" y="${y(ref[nDays - 1]) + 4}">${compact(ref[nDays - 1])}</text>`;
  }
  s += `<line class="base" x1="${padL}" x2="${padL + pw}" y1="${padT + ph}" y2="${padT + ph}"/>
    <line class="cl" x1="0" x2="0" y1="${padT}" y2="${padT + ph}" stroke="var(--axis)" stroke-width="1" visibility="hidden"/>
    <circle class="cd" r="5" fill="var(--sp)" stroke="var(--surface)" stroke-width="2" visibility="hidden"/>
    ${xhG(padL, padL + pw, padT, padT + ph)}<rect data-cross="1" x="${padL}" y="${padT}" width="${pw}" height="${ph}" fill="transparent"/></svg>`;
  el.innerHTML = s;
  const svg = el.querySelector('svg'), cl = svg.querySelector('.cl'), cd = svg.querySelector('.cd');
  const hit = svg.querySelector('[data-cross]');
  const move = (e) => {
    const box = svg.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * w;
    const i = Math.max(0, Math.min(nDays - 1, Math.round(((px - padL) / pw) * (nDays - 1))));
    cl.setAttribute('x1', x(i)); cl.setAttribute('x2', x(i)); cl.setAttribute('visibility', 'visible');
    if (i < cur.length) { cd.setAttribute('cx', x(i)); cd.setAttribute('cy', y(cur[i])); cd.setAttribute('visibility', 'visible'); } else cd.setAttribute('visibility', 'hidden');
    hit.dataset.vx = x(i);
    hit.dataset.hg = [i < cur.length ? `${y(cur[i])}|var(--sp)|${compact(cur[i])}` : '', ref ? `${y(ref[i])}|var(--muted)|${compact(ref[i])}` : ''].filter(Boolean).join(';');
    guideFor = null;
    guides(hit);
    const day = `${monthKey}-${pad(i + 1)}`;
    showTip(`<b>${fmtDayShort.format(dd(day))}</b>
      ${i < cur.length ? `${tipRow('var(--sp)', 'Накопичено', money(cur[i]))}${tipRow('', 'За день', money(daily.get(day) || 0))}` : ''}
      ${ref ? tipRow('var(--muted)', 'Середнє', money(ref[i])) : ''}`, e.clientX, e.clientY);
  };
  hit.addEventListener('pointermove', move);
  hit.addEventListener('pointerdown', move);
  hit.addEventListener('pointerleave', () => { cl.setAttribute('visibility', 'hidden'); cd.setAttribute('visibility', 'hidden'); clearGuides(); hideTip(); });
}

// Кільце: сегменти з проміжком 2 px кольору картки (stroke у CSS), у центрі сума або наведена категорія
function arcPath(a0, a1, R, r) {
  const c = 110;
  const p = (a, rad) => `${(c + rad * Math.sin(a)).toFixed(2)},${(c - rad * Math.cos(a)).toFixed(2)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M${p(a0, R)} A${R},${R} 0 ${large} 1 ${p(a1, R)} L${p(a1, r)} A${r},${r} 0 ${large} 0 ${p(a0, r)} Z`;
}
// sel = виділений шматок (розгорнута категорія), slice.go = куди веде тап по шматку (кільце-орієнтир провалювання)
function donut(slices, total, center, fm = money, fc = compact, sel = null) {
  const R = 108, r = 76;
  let a = 0, s = '<svg viewBox="0 0 220 220" role="img" aria-label="Частки категорій">';
  const sum = slices.reduce((x, y) => x + y.v, 0) || 1;
  for (const sl of slices) {
    const da = (sl.v / sum) * Math.PI * 2;
    if (da <= 0) continue;
    const tip = tipAt(`<b>${esc(sl.name)}</b>${tipRow(sl.color, fm(sl.v), pct(sl.v, total))}`);
    // повне коло одним шматком SVG-дуга не малює, ділимо навпіл
    const d = da >= Math.PI * 2 - 1e-6 ? `${arcPath(0, Math.PI, R, r)} ${arcPath(Math.PI, Math.PI * 2 - 1e-6, R, r)}` : arcPath(a, a + da, R, r);
    const go = sl.go ? ` data-act="${sl.go.act}" data-kind="${sl.go.kind}" data-id="${esc(sl.go.id)}"` : '';
    s += `<path data-cid="${esc(sl.id)}"${sl.id === sel ? ' class="on"' : ''}${go} data-ti="${tip}" data-n="${esc(sl.name)}" data-v="${esc(fc(sl.v))}" data-p="${pct(sl.v, total)}" fill="${sl.color}" d="${d}"/>`;
    a += da;
  }
  if (!slices.length) s += `<circle cx="110" cy="110" r="${(R + r) / 2}" fill="none" stroke="var(--grid)" stroke-width="${R - r}"/>`;
  s += '</svg>';
  const on = sel && slices.find((x) => x.id === sel);
  const c0 = on ? { v: fc(on.v), l: `${on.name} · ${pct(on.v, total)}` } : center;
  return `<div class="donut${on ? ' hl' : ''}">${s}<div class="dc" data-c="${esc(center.v)}" data-l="${esc(center.l)}"><b>${esc(c0.v)}</b><span>${esc(c0.l)}</span></div></div>`;
}

// ---------- огляд ----------
function compareFor(p, end, live) {
  if (S.unit === 'all') return null;
  const pp = period(S.unit, shift(S.unit, S.anchor, -1));
  const span = daysBetween(p.from, end);
  const ppEnd = live ? minKey(pp.to, addDays(pp.from, span)) : pp.to;
  return { a: agg(pp.from, ppEnd), label: live ? `${pp.short}, ті ж ${span + 1} дн.` : pp.short,
    html: live ? `${esc(pp.short)}<span class="m-hide">, ті ж ${span + 1} дн.</span>` : esc(pp.short) };
}

// ---------- що саме куплено ----------
// Пояснення покупки: ручна нотатка (бот, Claude, правка в «Операціях»), відповідь з допиту, позиції чека.
// Нотатку, що лише повторює магазин («Алло» в Allo), не показуємо.
const norm = (x) => String(x || '').toLowerCase().replace(/[^a-zа-яіїєґ0-9]/gi, '');
const TRANSLIT = { epicentr: 'епіцентр', epicentrk: 'епіцентрк' };
const LAT = { a: 'а', b: 'б', c: 'к', d: 'д', e: 'е', f: 'ф', g: 'г', h: 'х', i: 'і', j: 'й', k: 'к', l: 'л', m: 'м', n: 'н', o: 'о', p: 'п', q: 'к', r: 'р', s: 'с', t: 'т', u: 'у', v: 'в', w: 'в', x: 'кс', y: 'и', z: 'з' };
const cyr = (x) => TRANSLIT[x] || x.replace(/sh|ch|zh|kh|ts|ya|yu|[a-z]/g, (m) => ({ sh: 'ш', ch: 'ч', zh: 'ж', kh: 'х', ts: 'ц', ya: 'я', yu: 'ю' }[m] || LAT[m]));
function cleanNote(t) {
  const n = norm(t.note), m = norm(t.m);
  if (!n || n.length < 3) return '';
  if (m && ((n.includes(m) && n.length - m.length < 4) || m.includes(n) || cyr(m) === n || cyr(m) === cyr(n))) return '';
  return t.note;
}
const shortName = (x) => String(x).replace(/\s+\d+([.,]\d+)?\s*(г|гр|кг|мл|л|шт|уп)\.?\b.*$/i, '').replace(/\s{2,}/g, ' ').trim().slice(0, 48);
function itemsOf(t) {
  if (t.id !== t.txid || !t.ty || t.ty !== 'E') return null;
  const it = S.items[t.txid];
  return it && it.length ? it : null;
}
// пояснення взялось з самого чека: тоді плашки товарів під ним лише повторюють його
const whatFromItems = (t) => !cleanNote(t) && !t.what && !!itemsOf(t);
function whatOf(t, long = false) {
  if (t.calc) return t.what;
  if (t.ty === 'E' && t.uah < 0) return `Повернення${t.m ? `: ${t.m.replace(/^Скасування\.?\s*/i, '')}` : ''}`;
  const note = cleanNote(t);
  if (note) return note;
  if (t.what) return long || t.what.length <= 110 ? t.what : `${t.what.slice(0, 108).replace(/\s+\S*$/, '')}…`;
  const it = itemsOf(t);
  if (it) {
    const real = it.filter((x) => itemGroup(x[0]) !== 'fees');
    const names = real.slice(0, 2).map((x) => shortName(x[0]));
    return names.join(', ') + (real.length > 2 ? ` і ще ${real.length - 2}` : '');
  }
  // переказ на картку (у банку лише маска картки): назва категорії зрозуміліша за номер
  if (/\*{4}/.test(t.m || '') && t.cat && t.cat !== '_none') return catName(t.cat);
  return '';
}
// Групи товарів у чеках (їжа, доставка). Перша група, чий вираз збігся з назвою, виграє.
const ITEM_GROUPS = [
  ['fees', 'Доставка й сервісні збори', /delivery|service fee|packag|доставк|сервісн|упаков|чайов|\btip\b|small order|прискорен/i],
  ['smoke', 'Тютюн', /terea|heets|iqos|тютюн|сигарет|стіки/i],
  ['alco', 'Алкоголь', /пиво|beer|вино(?![а-яіїєґ])|вина(?![а-яіїєґ])|wine|глінтве|сангрі|просекк|prosecco|ігрист|шампанськ|сидр|jager|aperol|апероль|аперитив|горілк|vodka|віскі|whisk|коньяк|бренді|джин(?![а-яіїєґ])|ром(?![а-яіїєґ])|лікер|настоянк|совіньйон|шардоне|мерло|каберне|рислінг|алаз|0,75\s*л?\s*\.?$/i],
  ['ready', 'Готова їжа й напівфабрикати', /сирник|пельмен|варени(?!к)|вареник|хачапур|піц|pizza|бургер|burger|чізбургер|сендвіч|шаурм|рол[иі]|суші|меню|наггетс|нагетс|картопля фрі|фрі|млинц|котлет|заморож|напівфабр|канап|борщ|суп |суп$|lunch|combo|фалафел|печеня|су-від|салат(?! айсберг)|вінегрет|віні-грет/i],
  ['sport', 'Протеїн і спортпит', /протеїн|protein|gymbeam|креатин|насіння чіа|чіа(?![а-яіїєґ])|whey|джерки|jerky|ізолят/i],
  ['sweet', 'Солодке й снеки', /шокол|цукер|батонч|морозив|печив|печен|вафл|kinder|milky|snickers|twix|bounty|mars\b|желе|чипс|чіпс|lay's|pringles|кранч|торт|тістеч|пряник|мармелад|зефір|халв|снек|горіх|фундук|мигдал|кеш'ю|кешью|фісташ|арахіс|сухар|крекер|круасан|донат|еклер|кекс|мафін|чурос|попкорн|сироп|тірам|тартал|бісквіт|пиріг|крамбл|жуйк|orbit|dirol|gummi|маршмел|печ |печ$| печ |шок |шок$|мороз|згущ|стружк|toblerone|цук |цук$|кокос|драже|трубочк|mr'corn|кукурузн палич/i],
  ['dairy', 'Молочне, сир і яйця', /молок|кефір|йогурт|сир |сир$|сирок|сметан|яйце|йог |йог$|вершк|масло(?!\s*(олив|соняш|кокос|рафін|для))|ряжан|творог|яйц|яєчн|моцарел|philadelphia|айран|маскарпоне|гауда|маасдам|пармез|пармідж|грана падано|горгонзол|сыр|babybel|камамбер|брі(?![а-яіїєґ])|рікот|чедер|бринз|фета|скир/i],
  ['meat', 'М\'ясо, риба, ковбаси', /шинк|ковбас|сосис|сардель|курк|курин|курят|кур\.|(^|[^а-яіїєґ])кур(?![а-яіїєґ])|филе|філе|фiле|крильц|стегн|гомілк|голен|тапака|бройлер|ялович|свинин|свиняч|телят|фарш|м'яс|мяс|риб|лосос|сьомг|форел|дорад|скумбр|тунець|тунц|оселед|тріск|креветк|крев(?![а-яіїєґ])|краб|кальмар|мідії|ікр|бекон|паштет|ятр|печінк|люля|кебаб|індич|гуляш|стейк|салямі|пеперон|кабанос|говяж|мідія|мідії|крило|лікарськ|рулет|слайси/i],
  ['bread', 'Хліб, крупи, макарони', /хліб|хлібц|батон|лаваш|тортил|булк|багет|рис |рис$|рисов|гречк|гречан|вівсян|круп|макарон|паста|спагет|вермішел|мівін|локшин|птітім|фарфал|ріжки|спіраль|рігатон|пенне|брускет|борошн|мюслі|гранол|пластівц|сніданк|завтрак|булгур|кускус|кіноа|нут(?![а-яіїєґ])|квасол|сочевиц/i],
  ['sauce', 'Соуси, спеції, олія', /майонез|кетчуп|соус|сос(?![а-яіїєґ])|песто|пестро|гірчиц|спец|приправ|сіль|цукор|сахар|прованськ|олія|оцет|ваніл|екстракт|прянощ|мелен|суміш перц|kamis|мед |мед$|варення|джем|хумус|бульйон|vegeta|бальз/i],
  ['veg', 'Овочі, фрукти, зелень', /банан|яблук|груш|апельс|мандарин|лимон |лимон$|лайм|авокад|томат|помідор|черрі|огір|картоп|картофел|лук реп|тыкв|кукуруз|горошок|кавун|ананас|цибул|морк|капуст|перець|паприк|кріп|петрушк|зелен|ягід|ягод|чорниц|лохин|малин|ожин|смородин|полуниц|виноград|гриб|печериц|шампін|часник|кабач|баклаж|лечо|броколі|кукурудз|оливк|маслин|олив\s|мексиканськ|фрукт|овоч|ківі|буряк|салат айсберг|шпинат|руккол|гарбуз|персик|слив|хурм|гранат|інжир|яблоко|фінік|родзин|курага|чорнослив/i],
  ['drink', 'Кава, чай, напої', /кава|кавов|coffee|кофе|jacobs|nescaf|комбуч|tonic|тонік|schweppes|borjomi|боржомі|limonat|лід плит|чай |чай$|pepsi|cola|кола|сік |сік$|нектар|вода|мінерал|напій|енергет|лимонад|капучин|лате|американо|еспресо|ambassador|monster|burn|компот|морс/i],
  ['home', 'Побут, хімія й посуд', /пакет|серветк|салфет|(^|[^а-яіїєґ])серв|папір|паперов|бумаж|туалет|туал|zewa|рушн|полотенц|мийн|порош|гель|persil|ariel|silan|ополіск|омивач|шампун|губк|фольг|плівк|засіб|мило|зубн|пелюшк|відр|смітт|контейнер|каструл|сковор|кришк|форма|дошк|тарілк|шейкер|склянк|скл низ|акум холоду|bref|frosch|sano|вішалк|сумка|точил|пак д|стакан пап|duck|корм для|презерв|durex|ватн/i],
];
const ITEM_GROUP_NAMES = Object.fromEntries([...ITEM_GROUPS.map(([k, n]) => [k, n]), ['other', 'Інші товари'], ['_noreceipt', 'Без чека']]);
const groupCache = new Map();
function itemGroup(name) {
  let g = groupCache.get(name);
  // «чипси зі смаком йогурту» це чипси: смак не враховуємо
  if (!g) { const n = String(name).replace(/\s(зі|із|з|со)\s(смаком|ароматом)\b.*$/i, ''); g = ITEM_GROUPS.find(([, , re]) => re.test(n))?.[0] || 'other'; groupCache.set(name, g); }
  return g;
}
const FOOD_ROOTS = new Set(['e:groceries', 'e:eating-out']);
// Операції періоду в межах кореня (і, якщо треба, листа) категорії
function drillRows(kind, root, leaf) {
  const p = period(S.unit, S.anchor), today = todayKey();
  const to = minKey(p.to, today), role = kind === 'inc' ? 'income' : 'spend';
  // лист = корінь: у категорії з підкатегоріями це «без підкатегорії», без підкатегорій це вся категорія
  const own = leaf && leaf === root && hasKids(root);
  return S.tx.filter((t) => t.d >= p.from && t.d <= to && roleOf(t) === role && rootOf(t.cat) === root
    && (!leaf || (own ? (t.cat || '_none') === root : leaf === root || t.cat === leaf)));
}
const hasKids = (root) => Object.values(S.cats).some((c) => c.p === root);
// Позиції чеків у валюті екрана; чек, що не сходиться з операцією (знижка, частковий), масштабуємо до суми операції
function scaledItems(t) {
  const it = itemsOf(t);
  if (!it) return null;
  const sum = it.reduce((a, x) => a + (+x[2] || 0), 0);
  const k = sum > 0 && Math.abs(sum - t.uah) / t.uah < 0.35 ? val(t) / sum : (S.ccy === 'USD' ? 1 / rateFor(t.d) : 1);
  return it.map((x) => ({ name: x[0], qty: +x[1] || 1, v: (+x[2] || 0) * k }));
}

// Покупка = за щось заплатив у магазині чи сервісі. Обов'язкові платежі (оренда, комуналка, податки, розстрочки,
// гроші сім'ї, благодійність, підписки) рахуються витратою, але в «найбільших покупках» і «де найбільше» лише заважають.
const NOT_BUY = new Set(['e:taxes', 'e:debts', 'e:charity', 'e:fees', 'e:cash', 'e:balance-correction', 'e:crypto-investing', 'e:subscriptions',
  'e:home/rent', 'e:home/utility', 'e:home/internet', 'e:home/concierge']);
const isPurchase = (t) => !t.calc && !NOT_BUY.has(t.cat) && !NOT_BUY.has(rootOf(t.cat)) && !['family', 'tax', 'tax_paid'].includes(t.vflow || t.flow) && val(t) > 0;
// Одне місце під різними підписами банку: «KAVA CULT» і «KAVA CULT KAVIARNIA», «McDonald's» і «MCDONALDS»
const MERCH_NOISE = new Set(['тов', 'фоп', 'пп', 'llc', 'ltd', 'магазин', 'супермаркет', 'маркет', 'kaviarnia', 'кавярня', 'ресторан', 'cafe', 'kafe', 'кафе', 'shop', 'store', 'ua']);
const merchKeyCache = new Map();
function merchKey(m) {
  const raw = String(m || '');
  let k = merchKeyCache.get(raw);
  if (k == null) {
    k = raw.toLowerCase().replace(/['’`ʼ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter((w) => w && !MERCH_NOISE.has(w)).slice(0, 2).join(' ') || '_none';
    merchKeyCache.set(raw, k);
  }
  return k;
}
// Місця категорії: сума, скільки разів, середній чек; підпис = найчастіша назва з банку
function merchGroups(rows) {
  const by = new Map();
  for (const t of rows) {
    const k = merchKey(t.m);
    const o = by.get(k) || { k, v: 0, n: 0, names: new Map(), rc: 0 };
    o.v += val(t); o.n++; bump(o.names, t.m || 'Без назви', 1); if (itemsOf(t)) o.rc++;
    by.set(k, o);
  }
  return [...by.values()].filter((o) => o.v > 0).map((o) => ({ ...o, name: [...o.names].sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => b.v - a.v);
}
const WVIEWS = { where: 'Де купував', what: 'Що купував', buys: 'Покупки' };

// Де купував групу товарів: магазини за позиціями чеків (сума групи, у скількох чеках). Тап відкриває групу в магазині.
function groupShops(rows, grp, gt, kind, color = 'var(--sp)') {
  const by = new Map();
  for (const t of rows) {
    const it = scaledItems(t);
    if (!it) continue;
    const v = it.filter((x) => itemGroup(x.name) === grp).reduce((a, x) => a + x.v, 0);
    if (v <= 0) continue;
    const k = merchKey(t.m);
    const o = by.get(k) || { k, v: 0, n: 0, names: new Map() };
    o.v += v; o.n++; bump(o.names, t.m || 'Без назви', 1);
    by.set(k, o);
  }
  const arr = [...by.values()].map((o) => ({ ...o, name: [...o.names].sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => b.v - a.v);
  if (!arr.length) return '';
  const max = arr[0].v;
  return `<div class="buys"><div class="bh"><h4>Де купував: ${esc(ITEM_GROUP_NAMES[grp])}</h4><span>${arr.length} ${plural(arr.length, 'місце', 'місця', 'місць')}</span></div><div class="lrows">${arr.slice(0, 10).map((o) => `<div class="lrow" data-act="mergrp" data-kind="${kind}" data-id="${esc(o.k)}"><div class="n"><span>${esc(o.name)}</span></div><div class="a">${money(o.v)}</div><div class="s">у ${o.n} ${plural(o.n, 'чеку', 'чеках', 'чеках')} · ~${money(o.v / o.n)} за раз</div><div class="s2">${pct(o.v, gt)}</div><div class="bar"><i style="width:${((o.v / max) * 100).toFixed(1)}%;background:${color}"></i></div></div>`).join('')}</div></div>`;
}

// ---------- категорії: дерево і провалювання ----------
// Дерево: корені з іконкою, сумою, часткою від усіх витрат і зміною; корінь з підкатегоріями розгортається на місці
// (решта категорій лишається видно), кільце зверху це підсумок за коренями. Підкатегорія чи корінь без підкатегорій
// відкриває рівень «що саме»: угорі шлях від усіх витрат до поточного вузла, кожен рівень з сумою й часткою від
// рівня вище, кільце-орієнтир (сусіди сірим, поточний своїм кольором), список за місцями, групами товарів чи покупками.
const sumV = (rows) => rows.reduce((a, t) => a + val(t), 0);
const FADE = 'color-mix(in srgb, var(--k0) 42%, var(--surface))';
const shareBar = (v, max, color) => `<span class="cbar"><i style="width:${max > 0 ? Math.max(1.5, Math.min(100, (v / max) * 100)).toFixed(1) : 0}%;background:${color}"></i></span>`;
const chev = (cls = '') => `<span class="chv${cls}" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M6 3.5 10.5 8 6 12.5"/></svg></span>`;
const listHead = (label, cols, delta = false) => (cols === ' ctree-r'
  ? `<div class="crow chead ctree-r" aria-hidden="true"><span></span><span class="cn">${label}</span><span class="cv">${delta ? 'Сума · зміна' : 'Сума'}</span><span></span></div>`
  : `<div class="crow chead${cols}" aria-hidden="true"><span class="cn">${label}</span><span class="cv">Сума</span><span class="cs">Частка</span><span></span></div>`);
// сума і під нею зміна проти минулого періоду (як у банківських застосунках), щоб назві лишалось місце
const sumCell = (v, prev, upIsGood) => `<span class="cr"><span class="cv">${money(v)}</span>${prev !== undefined ? deltaCell(v, prev, upIsGood) : ''}</span>`;

function trailHtml(kind, steps, opsId) {
  const last = steps.length - 1;
  const rowsH = steps.map((s, i) => {
    const share = i === 0 ? esc(s.sub || '') : `${pct(s.v, steps[i - 1].v) || '0%'} від «${esc(steps[i - 1].name)}»`;
    const name = i === last ? `<b>${esc(s.name)}</b>` : `<button type="button" data-act="${s.act}" data-kind="${kind}">${esc(s.name)}</button>`;
    return `<div class="ct${i === last ? ' cur' : ''}" style="--lvl:${i}">${i ? '<span class="ctj" aria-hidden="true"></span>' : ''}${s.icon || ''}<span class="ctn">${name}<small>${share}</small></span><span class="ctv">${money(s.v)}</span></div>`;
  }).join('');
  return `<div class="ctools"><button type="button" class="cback" data-act="up" data-kind="${kind}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>Назад</button>
    <button type="button" class="cops" data-act="opscat" data-kind="${kind}" data-id="${esc(opsId)}">Операції цієї категорії ${chev()}</button></div>
    <nav class="ctrail" aria-label="Де я">${rowsH}</nav>`;
}

// Кільце-орієнтир: сусіди поточного вузла сірим, сам вузол своїм кольором; тап по сусіду переходить на нього
function locator(kind, sibs, curId, color, center, act) {
  const arr = sibs.filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const tot = arr.reduce((a, x) => a + x.v, 0);
  const top = arr.slice(0, 14);
  const rest = arr.slice(14).reduce((a, x) => a + x.v, 0);
  const slices = top.map((x) => ({ id: `loc:${x.id}`, name: x.name, v: x.v, color: x.id === curId ? color : FADE, go: x.id === curId ? null : { act: x.act || act, kind, id: x.id } }));
  if (rest > 0) slices.push({ id: 'loc:_rest', name: `Ще ${arr.length - 14}`, v: rest, color: FADE });
  return donut(slices, tot, center);
}

function whatPanel(kind, c) {
  const { root, leaf, map, grand } = c;
  let { rows, total } = c;
  const isFood = FOOD_ROOTS.has(root);
  const color = nodeColor(kind, root);
  const kidsHere = hasKids(root);
  const rootE = map.get(root);
  const leafRows = rows, leafTotal = total;
  const leafMerch = merchGroups(leafRows);
  // вибране місце звужує все нижче до його покупок
  const merSel = S.mer?.[kind];
  const merName = merSel ? (leafMerch.find((o) => o.k === merSel)?.name || merSel) : '';
  if (merSel) { rows = rows.filter((t) => merchKey(t.m) === merSel); total = sumV(rows); }
  const withItems = rows.filter((t) => itemsOf(t));
  const covered = sumV(withItems);
  // «що купував» є для їжі з чеками, а у вибраному місці для будь-якої категорії, якщо звідти є чек
  const views = ['where', ...((isFood || merSel) && covered > 0 ? ['what'] : []), 'buys'].filter((v) => !(merSel && v === 'where'));
  let view = S.wview?.[kind];
  if (!views.includes(view)) view = merSel ? (covered > 0 ? 'what' : 'buys') : (isFood || leafMerch.length < rows.length * 0.7 ? 'where' : 'buys');
  // чесно, скільки покупок з чеком: товари видно лише з них
  const nBuy = rows.filter((t) => val(t) > 0).length;
  const cover = withItems.length
    ? `<p class="mny-note buys-note">Товари видно лише з чеків: чек є для ${withItems.length} з ${nBuy} ${plural(nBuy, 'покупки', 'покупок', 'покупок')} (${pct(covered, total) || '0%'} суми).${withItems.length < nBuy ? ' Решту видно лише як суму в магазині.' : ''}</p>`
    : '';
  const grpSel = view === 'what' ? S.grp[kind] : null;
  // групи товарів з чеків; операції без чека окремим рядком «Ще без чека»
  const groups = new Map(), gCount = new Map(), names = new Map();
  if (view === 'what') {
    for (const t of rows) {
      const it = scaledItems(t);
      if (!it) { bump(groups, '_noreceipt', val(t)); continue; }
      for (const x of it) {
        const g = itemGroup(x.name);
        bump(groups, g, x.v); bump(gCount, g, 1);
        if (grpSel === g) { const k = shortName(x.name).toLowerCase(); const o = names.get(k) || { name: shortName(x.name), v: 0, n: 0, q: 0 }; o.v += x.v; o.n++; o.q += x.qty; names.set(k, o); }
      }
    }
  }

  // шлях: усі витрати → корінь → підкатегорія → місце → група товарів
  const word = kind === 'inc' ? 'Увесь дохід' : 'Усі витрати';
  const rootIcon = catIcon(root, color, 's');
  const steps = [{ name: word, v: grand, sub: period(S.unit, S.anchor).label, act: 'undrill' }];
  if (kidsHere && leaf != null) {
    steps.push({ name: catName(root), v: rootE.v, act: 'unleaf', icon: rootIcon });
    steps.push({ name: leaf === root ? 'Без підкатегорії' : catName(leaf), v: leafTotal, act: 'unmer' });
  } else steps.push({ name: kidsHere ? `${catName(root)}: усе` : catName(root), v: leafTotal, act: 'unmer', icon: rootIcon });
  if (merSel) steps.push({ name: merName, v: total, act: 'ungrp' });
  if (grpSel) steps.push({ name: ITEM_GROUP_NAMES[grpSel], v: groups.get(grpSel) || 0 });
  const trail = trailHtml(kind, steps, leaf != null && leaf !== root ? leaf : root);

  // кільце-орієнтир на рівень вище поточного
  const curV = steps[steps.length - 1].v, parentName = steps[steps.length - 2].name;
  const center = { v: compact(curV), l: `${pct(curV, steps[steps.length - 2].v) || '0%'} від «${parentName}»` };
  let loc = '';
  if (!c.noDonut) {
    if (grpSel) loc = locator(kind, [...groups.entries()].filter(([g]) => g !== '_noreceipt').map(([g, v]) => ({ id: g, name: ITEM_GROUP_NAMES[g], v })), grpSel, color, center, 'grp');
    else if (merSel) loc = locator(kind, leafMerch.map((o) => ({ id: o.k, name: o.name, v: o.v })), merSel, color, center, 'mer');
    else if (kidsHere && leaf != null) loc = locator(kind, [...rootE.kids.values()].map((k) => ({ id: k.id, name: k.id === root ? 'Без підкатегорії' : catName(k.id), v: k.v, act: k.id === root ? 'leafself' : 'leaf' })), leaf, color, center, 'leaf');
    else loc = locator(kind, [...map.values()].map((e) => ({ id: e.id, name: catName(e.id), v: e.v })), root, color, center, 'drill');
  }

  const seg = views.length > 1 ? `<div class="seg wseg">${views.map((v) => `<button type="button" class="${v === view ? 'on' : ''}" data-act="wview" data-kind="${kind}" data-id="${v}">${WVIEWS[v]}</button>`).join('')}</div>` : '';
  const more = (n, word5) => `<button type="button" class="more" data-act="buysall">${S.buysAll ? 'Згорнути' : `Усі ${n} ${word5}`}</button>`;
  let head = '', listRows = '', below = '';
  if (view === 'where') {
    const arr = leafMerch, max = arr[0]?.v || 1;
    if (isFood) below = cover;
    head = listHead('Місце', ' nosw');
    listRows = arr.slice(0, S.buysAll ? arr.length : 12).map((o) => `<button type="button" class="crow nosw" data-act="mer" data-kind="${kind}" data-id="${esc(o.k)}"><span class="cn"><b>${esc(o.name)}</b><small>${o.n} ${plural(o.n, 'раз', 'рази', 'разів')} · ~${money(o.v / o.n)} за раз${o.rc ? ` · ${o.rc} з чеком` : ''}</small>${shareBar(o.v, max, color)}</span><span class="cv">${money(o.v)}</span><span class="cs">${pct(o.v, total)}</span>${chev()}</button>`).join('')
      + (arr.length > 12 ? more(arr.length, plural(arr.length, 'місце', 'місця', 'місць')) : '');
  } else if (view === 'what' && grpSel) {
    const arr = [...names.values()].sort((a, b) => b.v - a.v), gt = groups.get(grpSel) || 0, max = arr[0]?.v || 1;
    if (!merSel) below = groupShops(rows, grpSel, gt, kind, color) + cover;
    head = listHead('Товар', ' nosw');
    listRows = arr.slice(0, S.buysAll ? 200 : 25).map((x) => `<div class="crow nosw static"><span class="cn"><b>${esc(x.name)}</b><small>${x.n} ${plural(x.n, 'раз', 'рази', 'разів')}${x.q > x.n && x.q === Math.round(x.q) ? ` · ${x.q} шт.` : ''}</small>${shareBar(x.v, max, color)}</span><span class="cv">${money(x.v)}</span><span class="cs">${pct(x.v, gt)}</span><span></span></div>`).join('')
      + (arr.length > 25 ? more(arr.length, 'товарів') : '');
  } else if (view === 'what') {
    // групи лише з того, що є в чеках; покупки без чека окремим рядком знизу
    const arr = [...groups.entries()].filter(([g]) => g !== '_noreceipt').sort((a, b) => b[1] - a[1]);
    const noRc = groups.get('_noreceipt') || 0, max = arr[0]?.[1] || 1;
    below = cover;
    head = listHead('Група товарів', ' nosw');
    listRows = arr.map(([g, v]) => `<button type="button" class="crow nosw" data-act="grp" data-kind="${kind}" data-id="${g}"><span class="cn"><b>${esc(ITEM_GROUP_NAMES[g])}</b><small>${gCount.get(g) || 0} ${plural(gCount.get(g) || 0, 'позиція', 'позиції', 'позицій')}</small>${shareBar(v, max, color)}</span><span class="cv">${money(v)}</span><span class="cs">${pct(v, covered)}</span>${chev()}</button>`).join('')
      + (noRc > 0 ? `<div class="crow nosw static nrc"><span class="cn"><b>Ще без чека</b><small>${rows.length - withItems.length} оп. · скинь чек боту, і тут з'являться товари</small></span><span class="cv">${money(noRc)}</span><span class="cs"></span><span></span></div>` : '');
  } else {
    if (merSel && !covered) below = `<p class="mny-note buys-note">Чеків з «${esc(merName)}» за цей період немає, тож що саме куплено, не видно. Скинь фото чека боту, і тут з'являться групи товарів.</p>`;
    else if (isFood && !covered) below = `<p class="mny-note buys-note">Товари видно з чеків: за цей період у ${esc(catName(leaf || root))} жодного. Скинь фото чека чи скрін замовлення боту, і тут з'являться групи товарів (молочне, м'ясо, солодке...) і самі позиції.</p>`;
    const list = rows.slice().sort((a, b) => val(b) - val(a)), max = Math.max(1, val(list[0] || { uah: 0 }));
    head = listHead('Покупка', ' nosw');
    listRows = list.slice(0, S.buysAll ? list.length : 12).map((t) => {
      const what = whatOf(t), it = !whatFromItems(t) || (itemsOf(t) || []).length > 2 ? scaledItems(t) : null;
      // у вибраному місці назва та сама, тож заголовком стає дата
      const byDate = merSel && !what;
      const sub = [what && t.m && !merSel ? t.m : '', byDate ? '' : fmtDayShort.format(dd(t.d)), leaf == null || (leaf === root && kidsHere) ? catName(t.cat) : ''].filter(Boolean).join(' · ');
      const items = it ? `<span class="bitems">${it.filter((x) => itemGroup(x.name) !== 'fees').slice(0, 4).map((x) => `<span>${esc(shortName(x.name))} <b>${compact(x.v)}</b></span>`).join('')}</span>` : '';
      return `<button type="button" class="crow nosw buyrow${what ? '' : ' unk'}" data-act="edit" data-id="${esc(t.id)}"><span class="cn"><b>${esc(what || (byDate ? fmtDayShort.format(dd(t.d)) : t.m || catName(t.cat)))}</b><small>${esc(sub)}${what ? '' : `${sub ? ' · ' : ''}${FOOD_ROOTS.has(root) ? 'без чека' : '<em>що це було? тапни й допиши</em>'}`}</small>${items}${shareBar(Math.max(0, val(t)), max, color)}</span><span class="cv">${money(val(t))}</span><span class="cs">${pct(val(t), total)}</span><span></span></button>`;
    }).join('') + (list.length > 12 ? more(list.length, plural(list.length, 'покупка', 'покупки', 'покупок')) : '');
  }
  return `<div class="cfocus" data-kind="${kind}">${trail}<div class="cat-wrap focus${c.noDonut ? ' nod' : ''}" data-kind="${kind}">${loc}
    <div class="clist">${seg}${head}${listRows}</div></div>${below}</div>`;
}

// Телефон: категорія огляду
// відкривається окремим екраном поверх сторінки, «Назад» веде на рівень угору, з верхнього рівня закриває.
const PHONE = matchMedia('(max-width: 699px)');
const phone = () => PHONE.matches;
function catSheet(cur, cmp) {
  const el = q('.mny-sheet');
  if (!el) return;
  const kind = S.view === 'overview' && phone() ? (S.drill[S.sheetKind] ? S.sheetKind : ['sp', 'inc'].find((k) => S.drill[k])) : null;
  const html = kind ? catPanel(kind, cur, cmp, { sheet: true, noDonut: true }) : '';
  if (!html) { if (!el.hidden) { el.hidden = true; el.innerHTML = ''; S.sheetKey = ''; } return; }
  // новий рівень відкривається згори, а «Усі N» чи зміна вигляду лишають прокрутку на місці
  const key = [kind, S.drill[kind], S.leaf[kind], S.mer[kind], S.grp[kind], S.wview[kind]].join('|');
  const st = key === S.sheetKey ? el.scrollTop : 0;
  const top = S.leaf[kind] ? (S.leaf[kind] === '_all' ? `${catName(S.drill[kind])}: усе` : catName(S.leaf[kind] === S.drill[kind] ? S.drill[kind] : S.leaf[kind])) : catName(S.drill[kind]);
  el.innerHTML = `<div class="msh-bar"><button type="button" class="msh-back" data-act="up" data-kind="${kind}" aria-label="Назад"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <h2>${esc(top)}</h2><button type="button" class="msh-x" data-act="undrill" data-kind="${kind}" aria-label="Закрити"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>
    <div class="msh-in">${html}</div>`;
  el.hidden = false;
  el.scrollTop = st;
  S.sheetKey = key;
}
function catPanel(kind, cur, cmp, opts = {}) {
  const map = kind === 'inc' ? cur.incCats : cur.spCats;
  const cmpMap = cmp ? (kind === 'inc' ? cmp.a.incCats : cmp.a.spCats) : null;
  const total = kind === 'inc' ? cur.inc : cur.sp;
  const up = kind === 'inc';
  // на телефоні провалювання живе в окремому екрані (catSheet): тут дерево лишається згорнутим, сторінка під пальцем не їде
  let parent = opts.flat ? null : S.drill[kind];
  if (parent && !map.has(parent)) { resetDrill(); parent = null; }
  // підкатегорія, «уся категорія» (_all) і корінь без підкатегорій одразу показують «що саме»
  const kidsOf = parent ? [...map.get(parent).kids.keys()].filter((k) => k !== parent) : [];
  if (parent && (S.leaf[kind] || !kidsOf.length)) {
    const leaf = S.leaf[kind] === '_all' ? null : (S.leaf[kind] || parent);
    const rows = drillRows(kind, parent, leaf);
    if (rows.length) return whatPanel(kind, { root: parent, leaf, rows, total: sumV(rows), map, grand: total, noDonut: opts.noDonut });
    S.leaf[kind] = null;
    if (!kidsOf.length) { S.drill[kind] = null; parent = null; }
  }
  if (opts.sheet && !parent) return '';
  const rows = [...map.values()].map((e) => ({
    id: e.id, name: catName(e.id), v: e.v, n: e.n, kids: [...e.kids.values()].filter((k) => k.id !== e.id && Math.abs(k.v) >= 0.5),
    own: e.kids.get(e.id), prev: cmpMap ? (cmpMap.get(e.id)?.v ?? null) : undefined, color: colorOf(kind, e.id),
  })).filter((x) => Math.abs(x.v) >= 0.5).sort((a, b) => b.v - a.v);
  // кільце: кольорові окремо, усі сірі одним шматком «Решта категорій»
  const slices = [];
  let grey = 0;
  for (const x of rows) { if (x.v <= 0) continue; if (x.color === OTHER) grey += x.v; else slices.push({ id: x.id, name: x.name, v: x.v, color: x.color }); }
  if (grey > 0) slices.push({ id: '_grey', name: 'Решта категорій', v: grey, color: OTHER });
  const word = kind === 'inc' ? 'дохід' : 'витрати';
  const center = { v: compact(total), l: `${word} за період` };
  const limit = opts.limit ?? 10;
  const shown = S.catAll || !limit ? rows : rows.slice(0, Math.max(limit, rows.findIndex((x) => x.id === parent) + 1));
  const max = Math.max(1, rows[0]?.v || 0);
  const cmpE = (id) => cmpMap?.get(id);
  const list = rows.length ? shown.map((x) => {
    const open = x.id === parent, hasK = x.kids.length > 0;
    const sub = [`${pct(x.v, total) || '0%'} ${kind === 'inc' ? 'доходу' : 'витрат'}`, `${x.n} оп.`, hasK ? `${x.kids.length} ${plural(x.kids.length, 'підкатегорія', 'підкатегорії', 'підкатегорій')}` : ''].filter(Boolean).join(' · ');
    const row = `<button type="button" class="crow ctree-r${open ? ' open' : ''}" data-act="drill" data-kind="${kind}" data-id="${esc(x.id)}" data-cid="${esc(x.color === OTHER ? '_grey' : x.id)}"${hasK ? ` aria-expanded="${open}"` : ''}>
      ${catIcon(x.id, nodeColor(kind, x.id))}
      <span class="cn"><b>${esc(x.name)}</b><small>${sub}</small>${shareBar(x.v, max, nodeColor(kind, x.id))}</span>
      ${sumCell(x.v, x.prev, up)}
      ${chev(hasK ? ' tw' : '')}
    </button>`;
    if (!open || !hasK) return row;
    return row + kidsHtml(x);
  }).join('') : `<p class="empty">${kind === 'inc' ? 'Доходу' : 'Витрат'} за цей період немає.</p>`;
  // підкатегорії на місці: частка від категорії смугою й словами, у колонці «Частка» частка від усіх, як у коренів
  function kidsHtml(x) {
    const ce = cmpE(x.id);
    const kids = [...x.kids, ...(x.own && Math.abs(x.own.v) >= 0.5 ? [{ ...x.own, self: true }] : [])].sort((a, b) => b.v - a.v);
    const kmax = Math.max(1, kids[0]?.v || 0), kc = nodeColor(kind, x.id);
    return `<div class="ckids" style="--c:${kc}">${kids.map((k) => `<button type="button" class="crow ctree-r csub" data-act="${k.self ? 'leafself' : 'leaf'}" data-kind="${kind}" data-id="${esc(k.id)}">
        <span class="ctj" aria-hidden="true"></span>
        <span class="cn"><b>${esc(k.self ? 'Без підкатегорії' : catName(k.id))}</b><small>${pct(k.v, x.v) || '0%'} категорії · ${k.n} оп.</small>${shareBar(k.v, kmax, kc)}</span>
        ${sumCell(k.v, cmpMap ? (ce ? (ce.kids.get(k.id)?.v ?? null) : null) : undefined, up)}
        ${chev()}
      </button>`).join('')}
      <div class="ckfoot"><button type="button" data-act="leaf" data-kind="${kind}" data-id="_all">Усі покупки: ${esc(x.name)} ${chev()}</button><button type="button" data-act="opscat" data-kind="${kind}" data-id="${esc(x.id)}">Операції ${chev()}</button></div></div>`;
  }
  // окремий екран категорії на телефоні: шапка з сумою, далі лише її підкатегорії
  if (opts.sheet) {
    const x = rows.find((r) => r.id === parent);
    if (!x) return '';
    const sub = [`${pct(x.v, total) || '0%'} ${kind === 'inc' ? 'доходу' : 'витрат'}`, `${x.n} оп.`, period(S.unit, S.anchor).label].join(' · ');
    return `<div class="msh-sum">${catIcon(x.id, nodeColor(kind, x.id))}<span class="cn"><b>${esc(x.name)}</b><small>${esc(sub)}</small></span><span class="msh-v">${money(x.v)}</span></div>
      <div class="cat-wrap ctree nod msh-tree" data-kind="${kind}"><div class="clist">${listHead('Підкатегорія', ' ctree-r', !!cmpMap)}${kidsHtml(x)}</div></div>`;
  }
  const more = limit && rows.length > limit ? `<button type="button" class="more" data-act="catall">${S.catAll ? 'Згорнути' : `Ще ${rows.length - limit} ${plural(rows.length - limit, 'категорія', 'категорії', 'категорій')}`}</button>` : '';
  const sel = parent && map.has(parent) ? (colorOf(kind, parent) === OTHER ? '_grey' : parent) : null;
  return `<div class="cat-wrap ctree${opts.noDonut ? ' nod' : ''}" data-kind="${kind}"${sel ? ` data-sel="${esc(sel)}"` : ''}>${opts.noDonut ? '' : donut(slices, total, center, money, compact, sel)}
    <div class="clist">${rows.length ? listHead(kind === 'inc' ? 'Джерело' : 'Категорія', ' ctree-r', !!cmpMap) : ''}${list}${more}</div></div>`;
}

function offRows(a) {
  const list = [...a.off.entries()].map(([k, v]) => { const [flow, ty] = k.split('|'); return { flow, ty, v }; })
    .filter((x) => Math.abs(x.v) >= 0.5);
  let html = '';
  const other = S.ledger === 'personal' ? 'Бізнес' : 'Особистий облік';
  if (a.other.sp || a.other.inc) {
    html += `<div class="lrow" data-act="opsother"><div class="n"><span>${other}</span></div><div class="a"></div>
      <div class="s">витрати ${money(a.other.sp)} · дохід ${money(a.other.inc)}</div><div class="s2">окремий облік</div></div>`;
  }
  const byFlow = new Map();
  for (const x of list) { const o = byFlow.get(x.flow) || { out: 0, in: 0 }; if (x.ty === 'E') o.out += x.v; else o.in += x.v; byFlow.set(x.flow, o); }
  for (const [flow, o] of [...byFlow.entries()].sort((x, y) => (y[1].out + y[1].in) - (x[1].out + x[1].in))) {
    const main = o.out ? `−${money(o.out).replace('−', '')}` : `+${money(o.in).replace('−', '')}`;
    const sub = o.out && o.in ? `і прийшло ${money(o.in)}` : o.out ? 'вийшло' : 'прийшло';
    html += `<div class="lrow" data-act="opsflow" data-id="${esc(flow)}"><div class="n"><span>${esc(kindOf({ flow }).t)}</span></div>
      <div class="a">${main}</div><div class="s">${sub}</div><div></div></div>`;
  }
  return html ? `<div class="lrows">${html}</div>` : '<p class="empty">Усе за цей період враховано.</p>';
}

// За який квартал сплата, як tax_payment_quarter у базі: єдиний податок і військовий збір (18050400, 11011700)
// платяться за попередній квартал, ЄСВ (71040000) в останній місяць кварталу за цей квартал, інакше за попередній;
// штрафи й решта (переказ людині з потоком tax) у розрахунок не йдуть.
function taxQuarter(t) {
  const txt = `${t.m} ${t.note}`;
  if (/штраф|22030106|21081300/i.test(txt)) return null;
  const qc = period('quarter', t.d).from;
  if (/71040000/.test(txt)) return +t.d.slice(5, 7) % 3 === 0 ? qc : shift('quarter', qc, -1);
  if (/18050400|11011700|єдиного податку|УДКСУ/i.test(txt)) return shift('quarter', qc, -1);
  return null;
}

// Податки ФОП на сьогодні, як capital_tax_due у базі: нараховане (6% доходу ФОП обох обліків і ЄСВ) за попередній
// і поточний квартал мінус сплачене саме за ці квартали (ЄСВ за 3-й квартал, сплачений у вересні, теж), проти
// банки «Податки». У «Залишилось» податок уже віднято в день доходу, тож банка показує, чи відкладено стільки,
// скільки нараховано.
function taxStatus() {
  const today = todayKey(), qc = period('quarter', today).from, qp = shift('quarter', qc, -1);
  const s = { prev: 0, cur: 0, paidPrev: 0, paidCur: 0, qc, qp, jar: null, jarName: '' };
  for (const t of S.tx) {
    if (t.d < qp || t.d > today) continue;
    if (t.calc) { if (t.d < qc) s.prev += t.uah; else s.cur += t.uah; }
    else if (t.vflow === 'tax_paid') { const q = taxQuarter(t); if (q === qp) s.paidPrev += t.uah; else if (q === qc) s.paidCur += t.uah; }
  }
  s.paid = s.paidPrev + s.paidCur;
  const jar = S.accounts.find((a) => a.k === 'jar' && /^податки/i.test(a.t || ''));
  if (jar && jar.bal != null) { s.jar = +jar.bal; s.jarName = jar.t; }
  s.due = Math.max(0, s.prev + s.cur - s.paid);
  return s;
}
function taxPanel() {
  const s = taxStatus(), r = S.ccy === 'USD' ? rateFor(todayKey()) : 1, cv = (u) => u / r;
  const qn = (k) => `${QUARTERS[Math.ceil(+k.slice(5, 7) / 3) - 1]} квартал`;
  // єдиний податок і військовий збір 3-ї групи: 40 днів на декларацію і ще 10 на сплату, тобто до 19 числа
  const prevLeft = Math.max(0, s.prev - s.paidPrev);
  const deadline = `19 ${fmtDayShort.format(dd(shift('month', s.qc, 1))).replace(/^\d+\s*/, '')}`;
  const row = (n, v, sub, act = '') => `<div class="lrow"${act}><div class="n"><span>${n}</span></div><div class="a">${v}</div><div class="s">${sub}</div><div></div></div>`;
  let html = row(`Нараховано за ${qn(s.qp)}`, money(cv(s.prev)), '6% з доходу ФОП і ЄСВ')
    + row(`Нараховано за ${qn(s.qc)}`, money(cv(s.cur)), 'з початку кварталу по сьогодні')
    + row(`Сплачено за ${qn(s.qp)}`, s.paidPrev ? `−${money(cv(s.paidPrev))}` : money(0), s.paidPrev ? 'податки й ЄСВ з рахунків' : 'ще нічого', ' data-act="opsflow" data-id="tax_paid"')
    + (s.paidCur ? row(`Сплачено за ${qn(s.qc)}`, `−${money(cv(s.paidCur))}`, 'ЄСВ наперед', ' data-act="opsflow" data-id="tax_paid"') : '')
    + `<div class="lrow tax-total"><div class="n"><span>Ще треба сплатити</span></div><div class="a">${money(cv(s.due))}</div><div class="s">${prevLeft > 0.5 ? `з них за ${qn(s.qp)} ${money(cv(prevLeft))}, до ${deadline}` : 'за попередній квартал сплачено'}</div><div></div></div>`;
  let verdict = '';
  if (s.jar != null) {
    const gap = s.due - s.jar;
    html += row(`У банці «${esc(s.jarName)}»`, money(cv(s.jar)), 'відкладено на податки');
    verdict = gap > 0.5
      ? `<p class="tax-v bad">Бракує <b>${money(cv(gap))}</b>: у банці менше, ніж нараховано. Або доклади, або напиши боту, де лежить решта.</p>`
      : `<p class="tax-v good">Відкладено з запасом <b>${money(cv(-gap))}</b>.</p>`;
  } else verdict = '<p class="tax-v">Банки «Податки» в моно не видно, тож порівняти нема з чим.</p>';
  return `<div class="lrows wrap-s">${html}</div>${verdict}<p class="mny-note">У «Залишилось» податок уже віднято в день доходу, тож гроші в банці вільними не рахуються.</p>`;
}

// Чому на рахунках змінилось не стільки, скільки «Залишилось». Рахунки банку змінюються на всі операції, крім
// готівки й нарахованих податків. Різниця: витрати готівкою, податок нараховано, але ще не сплачено (або сплачено
// за минулий квартал), і все, що «поза підрахунком»: транзит, позики, свої гроші, інший облік.
// Переказ у леджері не має напрямку, тож готівку, внесену на картку, видно лише з опису (як правило
// internal-cash-deposit у базі). «Рахунки» тут живі рахунки банку: готівка й закриті рахунки старого обліку до них не входять.
const CASH_IN_RE = /^(термінал|city24|easypay|а-банк)/i;
function bridgeOf(from, to, net) {
  const bank = new Set(S.accounts.map((a, i) => (a.alive && a.k !== 'cash' ? i : -1)).filter((i) => i >= 0));
  const b = { cashSp: 0, cashInc: 0, cashIn: 0, taxCalc: 0, taxPaid: 0, other: 0, flows: new Map() };
  for (const t of S.tx) {
    if (t.d < from || t.d > to || t.vflow === 'refunded') continue;
    if (t.ty === 'T') { if (bank.has(t.acc) && CASH_IN_RE.test(t.m)) b.cashIn += val(t); continue; }
    const role = roleOf(t), v = val(t), sg = t.ty === 'I' ? v : -v;
    if (t.calc) { if (role === 'spend') b.taxCalc += v; continue; }
    if (!bank.has(t.acc)) { if (role === 'spend') b.cashSp += v; else if (role === 'income') b.cashInc += v; continue; }
    if (role === 'spend' || role === 'income') continue;
    if (t.vflow === 'tax_paid') b.taxPaid += sg;
    else if (role === 'other') b.other += sg;
    else bump(b.flows, t.flow, sg);
  }
  b.bank = net + b.cashSp - b.cashInc + b.cashIn + b.taxCalc + b.taxPaid + b.other + [...b.flows.values()].reduce((s, v) => s + v, 0);
  return b;
}
function bridgePanel(from, to, net) {
  const b = bridgeOf(from, to, net);
  const sgn = (v) => (v >= 0 ? `+${money(v)}` : money(v));
  const rows = [];
  const add = (n, v, sub, act = '') => { if (Math.abs(v) >= 0.5) rows.push(`<div class="lrow"${act}><div class="n"><span>${n}</span></div><div class="a">${sgn(v)}</div><div class="s">${sub}</div><div></div></div>`); };
  add('Витрати готівкою', b.cashSp, 'у витратах є, з банку не списувались');
  add('Дохід готівкою', -b.cashInc, 'у дохід пішов, у банк не прийшов');
  add('Готівку внесено на картку', b.cashIn, 'термінал і City24: свої гроші, не дохід');
  add('Податок нараховано', b.taxCalc, 'віднято з доходу, ще лежить на рахунку');
  add('Податки сплачено', b.taxPaid, 'нараховані раніше, списані тепер', ' data-act="opsflow" data-id="tax_paid"');
  const FLOW_SUB = { internal: 'зняття готівки, інші свої рахунки', transit: 'чужі гроші пройшли через тебе', loan: 'позичив чи повернули', work: 'компанія платить чи компенсує', invest: 'поповнення брокера', adjust: 'корекції й курсові' };
  for (const [flow, v] of [...b.flows.entries()].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]))) add(esc(kindOf({ flow }).t), v, FLOW_SUB[flow] || 'поза підрахунком', ` data-act="opsflow" data-id="${esc(flow)}"`);
  add(S.ledger === 'personal' ? 'Бізнес' : 'Особистий облік', b.other, 'окремий облік', ' data-act="opsother"');
  return `<div class="lrows wrap-s"><div class="lrow tax-total"><div class="n"><span>Залишилось</span></div><div class="a">${money(net)}</div><div class="s">дохід мінус витрати</div><div></div></div>
    ${rows.join('')}
    <div class="lrow tax-total"><div class="n"><span>На рахунках змінилось</span></div><div class="a">${sgn(b.bank)}</div><div class="s">картки, ФОП і банки моно, за операціями</div><div></div></div></div>
    <p class="mny-note">Це рух за операціями. Валюта на рахунках ще переоцінюється курсом, тож залишок у банку може відрізнятись на кілька сотень.</p>`;
}

// Прогноз витрат до кінця періоду. Множити на дні можна лише щоденні витрати: оренда, комуналка, підписки,
// податки, борги й разові покупки від 5 000 ₴ трапляються раз, тож їх додаємо як є. У кварталі й році обов'язкові
// ще не сплачених місяців беремо як середнє за вже закриті місяці періоду.
const FIXED_CATS = new Set(['e:home/rent', 'e:home/utility', 'e:home/internet', 'e:home/concierge', 'e:taxes', 'e:debts', 'e:subscriptions']);
const ONE_OFF_UAH = 5000;
const isFixed = (t) => !!t.calc || FIXED_CATS.has(t.cat) || FIXED_CATS.has(rootOf(t.cat)) || ['family', 'tax'].includes(t.vflow || t.flow);
function projectSpend(rows, p, end, elapsed, nDays) {
  let fixed = 0, once = 0, vari = 0;
  for (const t of rows) {
    const v = val(t);
    if (isFixed(t)) fixed += v;
    else if (t.uah >= ONE_OFF_UAH) once += v;
    else vari += v;
  }
  let fixedAll = fixed;
  if (S.unit !== 'month') {
    // закриті місяці періоду: за ними видно, скільки обов'язкових на місяць
    const months = (+p.to.slice(0, 4) - +p.from.slice(0, 4)) * 12 + (+p.to.slice(5, 7) - +p.from.slice(5, 7)) + 1;
    const done = (+end.slice(0, 4) - +p.from.slice(0, 4)) * 12 + (+end.slice(5, 7) - +p.from.slice(5, 7));
    if (done > 0) {
      const fixedDone = rows.filter((t) => isFixed(t) && ym(t.d) < ym(end)).reduce((a, t) => a + val(t), 0);
      fixedAll = fixed + (fixedDone / done) * (months - done - 1);
    }
  }
  const perDay = vari / elapsed;
  const total = fixedAll + once + perDay * nDays;
  const tip = tipAt(`<b>Як рахується прогноз</b>${tipRow('', `Щоденні: ${money(vari)} за ${elapsed} дн.`, `${money(perDay)}/день`)}${tipRow('', `× ${nDays} дн.`, money(perDay * nDays))}${tipRow('', 'Обов\'язкові (оренда, податки…)', money(fixedAll))}${tipRow('', `Разові від ${nf0.format(ONE_OFF_UAH)} ₴`, money(once))}${tipRow('', 'Разом', money(total), true)}`);
  return { total, perDay, fixed: fixedAll, once, tip };
}

function renderOverview() {
  const el = q('[data-pane="overview"]');
  const p = period(S.unit, S.anchor), today = todayKey();
  const live = p.from <= today && p.to >= today;
  const end = live ? today : p.to;
  const cur = agg(p.from, end);
  const cmp = compareFor(p, end, live);
  // телефон: тапи в окремому екрані категорії не чіпають огляд під ним. Перемальовка обнуляла б прокрутку сторінки,
  // і після «Назад» ти опинявся б не там, де тапнув
  const ovKey = [S.ledger, S.ccy, S.unit, S.anchor, S.trend, S.catAll, lastW, phone()].join('|');
  if (phone() && S.ovRaw === S.raw && S.ovKey === ovKey && el.childElementCount) { S.tips = S.ovTips || S.tips; catSheet(cur, cmp); return; }
  S.ovRaw = S.raw; S.ovKey = ovKey; S.ovTips = S.tips;
  const ms = monthly();
  let avg = null;
  if (S.unit === 'month') {
    const keys = [1, 2, 3, 4, 5, 6].map((i) => ym(shift('month', S.anchor, -i))).filter((k) => ms.has(k) && k >= ym(DETAIL_FROM));
    if (keys.length >= 3) avg = { inc: mean(keys.map((k) => ms.get(k).inc)), sp: mean(keys.map((k) => ms.get(k).sp)), n: keys.length };
  }
  const net = cur.inc - cur.sp, rate = cur.inc > 0 ? net / cur.inc : null;
  const cmpNet = cmp ? cmp.a.inc - cmp.a.sp : null;
  const cmpRate = cmp && cmp.a.inc > 0 ? cmpNet / cmp.a.inc : null;
  const nDays = daysBetween(p.from, p.to) + 1, elapsed = daysBetween(p.from, end) + 1;
  const pr = live && S.unit !== 'all' && elapsed >= 5 && elapsed < nDays ? projectSpend(cur.spRows, p, end, elapsed, nDays) : null;
  const proj = pr ? pr.total : null;
  const vs = cmp ? `<span>проти ${cmp.html}</span>` : '';
  const pp = (v) => `${nf0.format(Math.round(v * 100) || 0)}%`;

  const kpis = `<div class="mny-kpis">
    <div class="kpi"><div class="kl"><span class="sw" style="background:var(--inc)"></span>Дохід</div><div class="kv">${money(cur.inc)}</div>
      <div class="kd">${cmp ? deltaChip(cur.inc, cmp.a.inc, true) + vs : ''}</div>${avg ? `<div class="ks">середнє за ${avg.n} міс. <b>${money(avg.inc)}</b></div>` : ''}</div>
    <div class="kpi"><div class="kl"><span class="sw" style="background:var(--sp)"></span>Витрати</div><div class="kv">${money(cur.sp)}</div>
      <div class="kd">${cmp ? deltaChip(cur.sp, cmp.a.sp, false) + vs : ''}</div>${proj ? `<div class="ks" data-ti="${pr.tip}">за цим темпом <b>${money(proj)}</b> на ${({ month: 'місяць', quarter: 'квартал', half: 'півріччя', year: 'рік' })[S.unit] || 'період'}</div><div class="ks m-hide">щоденні ${compact(pr.perDay)} на день × ${nDays} дн. + обов'язкові й разові ${compact(pr.fixed + pr.once)}</div>` : avg ? `<div class="ks">середнє за ${avg.n} міс. <b>${money(avg.sp)}</b></div>` : ''}</div>
    <div class="kpi"><div class="kl">Залишилось</div><div class="kv${net < 0 ? ' neg' : ''}">${money(net)}</div>
      <div class="kd">${cmpNet != null ? `<span>${cmp.html}: <b>${money(cmpNet)}</b></span>` : '<span>дохід мінус витрати</span>'}</div><div class="ks">податок уже віднято, це не залишок на рахунках</div></div>
    <div class="kpi"><div class="kl">Заощаджено</div><div class="kv${rate != null && rate < 0 ? ' neg' : ''}">${rate == null ? '–' : pp(rate)}</div>
      <div class="kd">${cmpRate != null ? `<span>${cmp.html}: <b>${pp(cmpRate)}</b></span>` : '<span>частка доходу, що лишилась</span>'}</div>${avg && avg.inc > 0 ? `<div class="ks">середнє <b>${pp((avg.inc - avg.sp) / avg.inc)}</b></div>` : ''}</div>
  </div>`;

  const early = p.from < DETAIL_FROM;
  const mainTitle = S.unit === 'month' ? 'Витрати накопичено' : S.unit === 'all' ? 'По роках' : 'По місяцях';
  const legendMain = S.unit === 'month'
    ? `<div class="legend"><span><i class="line"></i>${esc(p.short)}</span><span><i class="dash"></i>середнє 3 попередніх міс.</span></div>`
    : '<div class="legend"><span><i style="background:var(--inc)"></i>Дохід</span><span><i style="background:var(--sp)"></i>Витрати</span></div>';
  const trendTitle = S.unit === 'year' ? 'Усі роки' : 'Останні 12 місяців';
  const trendSeg = S.unit === 'year' ? '' : `<div class="seg" role="group" aria-label="Що показати">${[['pair', 'Дохід і витрати'], ['cats', 'Категорії']].map(([k, l]) => `<button type="button" data-trend="${k}" class="${S.trend === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const cmpMeta = cmp ? `зміна проти ${cmp.html}` : '';

  el.innerHTML = `${kpis}
    ${early && S.unit !== 'all' ? '<p class="mny-note">До 2025 року в архіві лише річні підсумки старого обліку одним записом, тож по місяцях і днях картина неточна.</p>' : ''}
    <div class="mny-grid">
      <section class="pnl w-cats"><div class="ph"><h3>Куди пішли гроші</h3><span class="meta">${cmpMeta}</span></div>${catPanel('sp', cur, cmp, { limit: 10, flat: phone() })}</section>
      <section class="pnl w-inc"><div class="ph"><h3>Звідки дохід</h3><span class="meta">${cmpMeta}</span></div>${catPanel('inc', cur, cmp, { limit: 0, flat: phone() })}</section>
      <section class="pnl w-main"><div class="ph"><h3>${mainTitle}</h3><span class="meta">${ledgerName()}</span></div>${legendMain}<div class="mchart" data-ch="main"></div></section>
      <section class="pnl w-off"><div class="ph"><h3>Податки ФОП</h3><span class="meta">на сьогодні</span></div>${taxPanel()}</section>
      ${S.unit !== 'all' ? `<section class="pnl w-trend"><div class="ph"><h3>${trendTitle}</h3><span class="meta">${S.trend === 'cats' && S.unit !== 'year' ? 'кольори: 8 найбільших категорій вибраного періоду' : 'тап по стовпчику відкриває період'}</span>${trendSeg}</div><div class="legend" data-legend="trend"></div><div class="mchart" data-ch="trend"></div></section>` : ''}
    </div>`;

  // головний графік
  const main = q('[data-ch="main"]');
  if (S.unit === 'month') {
    const mk = ym(p.from);
    const cumOf = (days, from, n, upto) => { const out = []; let acc = 0; for (let i = 0; i < upto; i++) { acc += days.get(`${ym(from)}-${pad(i + 1)}`) || 0; out.push(acc); } while (out.length < n) out.push(acc); return out; };
    const curArr = cumOf(cur.days, p.from, 0, elapsed);
    const refs = [];
    for (let i = 1; i <= 3; i++) {
      const pm = period('month', shift('month', S.anchor, -i));
      if (pm.from < DETAIL_FROM) continue;
      const a = agg(pm.from, pm.to);
      refs.push(cumOf(a.days, pm.from, nDays, Math.min(nDays, daysBetween(pm.from, pm.to) + 1)));
    }
    const ref = refs.length ? Array.from({ length: nDays }, (_, i) => mean(refs.map((r) => r[i]))) : null;
    cumChart(main, curArr, ref, nDays, mk, cur.days);
    const ex = rowFill(main);
    if (ex) cumChart(main, curArr, ref, nDays, mk, cur.days, 250 + ex);
  } else {
    let items;
    if (S.unit === 'all') {
      const ys = new Map();
      for (const [k, e] of ms) { const y = k.slice(0, 4); const o = ys.get(y) || { inc: 0, sp: 0 }; o.inc += e.inc; o.sp += e.sp; ys.set(y, o); }
      items = [...ys.entries()].sort().map(([y, e]) => ({ key: `${y}-01-01|year`, label: y, inc: e.inc, sp: e.sp }));
    } else {
      items = [];
      for (let k = p.from; k <= p.to; k = shift('month', k, 1)) {
        const e = ms.get(ym(k)) || { inc: 0, sp: 0 };
        items.push({ key: `${k}|month`, label: S.unit === 'year' ? MON[+k.slice(5, 7) - 1] : monthLabel(k), title: `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`, inc: e.inc, sp: e.sp });
      }
    }
    main.innerHTML = barsSvg(items, Math.max(280, main.clientWidth)).html;
    const ex = rowFill(main);
    if (ex) main.innerHTML = barsSvg(items, Math.max(280, main.clientWidth), 240 + ex).html;
  }

  // нижній тренд
  const tr = q('[data-ch="trend"]');
  if (tr) {
    let items = [];
    const mode = S.unit === 'year' ? 'pair' : S.trend;
    if (S.unit === 'year') {
      const ys = new Map();
      for (const [k, e] of ms) { const y = k.slice(0, 4); const o = ys.get(y) || { inc: 0, sp: 0 }; o.inc += e.inc; o.sp += e.sp; ys.set(y, o); }
      items = [...ys.entries()].sort().map(([y, e]) => ({ key: `${y}-01-01|year`, label: y, inc: e.inc, sp: e.sp, sel: y === p.from.slice(0, 4) }));
    } else {
      const lastM = ym(minKey(p.to, today)) + '-01';
      for (let i = 11; i >= 0; i--) {
        const k = shift('month', lastM, -i);
        const e = ms.get(ym(k)) || { inc: 0, sp: 0, cats: new Map() };
        items.push({ key: `${k}|month`, label: monthLabel(k), title: `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`, inc: e.inc, sp: e.sp, cats: e.cats, sel: k >= p.from && k <= p.to });
      }
    }
    const b = mode === 'cats' ? stackSvg(items, Math.max(280, tr.clientWidth)) : barsSvg(items, Math.max(280, tr.clientWidth));
    tr.innerHTML = b.html;
    tr.classList.toggle('has-sel', b.sel);
    const lg = q('[data-legend="trend"]');
    if (mode === 'cats') {
      const pal = palette('sp');
      lg.innerHTML = [...pal.entries()].filter(([, c]) => c !== OTHER).map(([id, c]) => `<span><i style="background:${c}"></i>${esc(catName(id))}</span>`).join('') + `<span><i style="background:${OTHER}"></i>Решта категорій</span>`;
    } else lg.innerHTML = '<span><i style="background:var(--inc)"></i>Дохід</span><span><i style="background:var(--sp)"></i>Витрати</span>';
  }
  catSheet(cur, cmp);
}

function pickPeriod(key) {
  const [anchor, unit] = key.split('|');
  S.anchor = anchor; S.unit = unit;
  resetDrill();
  savePrefs(); render();
}

// ---------- операції ----------
function opsMatch(t, p) {
  if (t.d < p.from || t.d > p.to) return false;
  const f = S.f;
  const fl = t.vflow || t.flow;
  if (f.type === 'main' && fl === 'internal' && !f.flow) return false;
  if (f.type !== 'all' && f.type !== 'main') {
    const role = roleOf(t);
    if (f.type === 'spend' && role !== 'spend') return false;
    if (f.type === 'income' && role !== 'income') return false;
    if (f.type === 'off' && (role === 'spend' || role === 'income')) return false;
    if (f.type === 'other' && role !== 'other') return false;
  }
  if (f.cat && t.cat !== f.cat && rootOf(t.cat) !== f.cat && !(f.cat === '_none' && !t.cat)) return false;
  if (f.flow && fl !== f.flow) return false;
  if (f.acc !== '' && String(t.acc) !== f.acc) return false;
  if (f.noReceipt && (t.rc || roleOf(t) !== 'spend' || t.calc || t.vflow)) return false;
  if (f.q) {
    // шукає й пояснення з допиту, позиції чека, рахунок і суму («3399», «моно»)
    const hay = `${t.m} ${t.note} ${t.what || ''} ${catName(t.cat)} ${accName(t.acc)} ${Math.round(Math.abs(t.uah))} ${(itemsOf(t) || []).map((x) => x[0]).join(' ')}`.toLowerCase();
    if (!f.q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

function catOptions(sel, kinds = ['expense', 'income']) {
  const all = Object.values(S.cats);
  let html = '';
  for (const k of kinds) {
    const roots = all.filter((c) => c.k === k && (!c.p || !S.cats[c.p])).sort((a, b) => a.t.localeCompare(b.t, 'uk'));
    html += `<optgroup label="${k === 'expense' ? 'Витрати' : 'Доходи'}">`;
    for (const r of roots) {
      html += `<option value="${esc(r.id)}"${r.id === sel ? ' selected' : ''}>${esc(r.t)}</option>`;
      for (const c of all.filter((x) => x.p === r.id).sort((a, b) => a.t.localeCompare(b.t, 'uk'))) {
        html += `<option value="${esc(c.id)}"${c.id === sel ? ' selected' : ''}>   ${esc(c.t)}</option>`;
      }
    }
    html += '</optgroup>';
  }
  return html;
}
// у правці лише потоки, доречні для напрямку: витраті не можна поставити «Дохід»
const flowOptionsFor = (t) => Object.values(S.kinds).filter((k) => !k.pseudo && !(t.ty === 'E' && k.real === 'income') && !(t.ty === 'I' && k.real === 'spend'))
  .map((k) => `<option value="${esc(k.k)}"${k.k === t.flow ? ' selected' : ''}>${esc(k.t)}</option>`).join('');
const flowOptions = (sel, pseudo = false) => Object.values(S.kinds).filter((k) => pseudo || !k.pseudo).map((k) => `<option value="${esc(k.k)}"${k.k === sel ? ' selected' : ''}>${esc(k.t)}</option>`).join('');

function renderOps() {
  const el = q('[data-pane="ops"]');
  if (!q('.ops-list')) {
    const used = new Map();
    for (const t of S.tx) used.set(t.acc, (used.get(t.acc) || 0) + 1);
    const accs = [...used.keys()].filter((i) => i != null && S.accounts[i]).sort((a, b) => used.get(b) - used.get(a));
    el.innerHTML = `<section class="pnl mny-ops">
      <div class="mny-filters">
        <input type="search" data-f="q" placeholder="Пошук: мерчант, нотатка, категорія" value="${esc(S.f.q)}" aria-label="Пошук">
        <select data-f="type" aria-label="Тип">
          <option value="main">Без переказів між своїми</option><option value="all">Усі операції</option><option value="spend">Витрати</option><option value="income">Доходи</option>
          <option value="off">Поза підрахунком</option><option value="other">Інший облік</option>
        </select>
        <select data-f="cat" aria-label="Категорія"><option value="">Усі категорії</option>${catOptions(S.f.cat)}</select>
        <select data-f="flow" aria-label="Потік"><option value="">Усі потоки</option>${flowOptions(S.f.flow, true)}</select>
        <select data-f="acc" aria-label="Рахунок"><option value="">Усі рахунки</option>${accs.map((i) => `<option value="${i}">${esc(accName(i))}</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" data-f="rc"${S.f.noReceipt ? ' checked' : ''}> без чека</label>
        <button type="button" class="reset" data-act="freset">Скинути</button>
      </div>
      <div class="ops-cat"></div>
      <div class="ops-sum"></div>
      <div class="ops-list"></div></section>`;
    q('[data-f="type"]').value = S.f.type;
    q('[data-f="acc"]').value = S.f.acc;
    const upd = () => {
      S.f = { q: q('[data-f="q"]').value.trim().toLowerCase(), type: q('[data-f="type"]').value, cat: q('[data-f="cat"]').value, flow: q('[data-f="flow"]').value, acc: q('[data-f="acc"]').value, noReceipt: q('[data-f="rc"]').checked };
      S.shown = PAGE;
      renderOpsList();
    };
    let timer;
    q('[data-f="q"]').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(upd, 120); });
    for (const k of ['type', 'cat', 'flow', 'acc', 'rc']) q(`[data-f="${k}"]`).addEventListener('change', upd);
  }
  renderOpsList();
}

function opRow(t) {
  const role = roleOf(t), v = val(t);
  const k = kindOf(t);
  // знак від напрямку грошей: повернення витрати це плюс, від'ємний дохід мінус; повністю повернута покупка закреслена
  const gone = t.vflow === 'refunded' && t.uah0 != null;
  const shown = gone ? (S.ccy === 'USD' ? t.uah0 / rateFor(t.d) : t.uah0) : v;
  const sign = t.ty === 'T' ? '' : (t.ty === 'E') === (shown >= 0) ? '−' : '+';
  const cls = role === 'income' ? 'inc' : role === 'spend' ? '' : 'off';
  const chips = [];
  if (role === 'other') chips.push(`<span class="chip biz">${esc(k.t)}</span>`);
  else if (role === 'off' || (k.k !== 'spend' && k.k !== 'income')) chips.push(`<span class="chip">${esc(k.t)}</span>`);
  if (t.rule === 'override') chips.push('<span class="chip edit">правка</span>');
  if (t.calc) chips.push('<span class="chip">нараховано</span>');
  if (t.refunded && t.vflow !== 'refunded') chips.push('<span class="chip">частину повернуто</span>');
  if (t.rc) chips.push('<span class="chip">чек</span>');
  const isT = t.ty === 'T' && !t.cat;
  const cname = isT ? 'Переказ' : catName(t.cat);
  const color = role === 'spend' ? colorOf('sp', rootOf(t.cat)) : role === 'income' ? colorOf('inc', rootOf(t.cat)) : 'var(--k0)';
  return `<div class="op" data-act="edit" data-id="${esc(t.id)}">
    ${catIcon(isT ? '_transfer' : rootOf(t.cat), color)}
    <div style="min-width:0"><div class="t">${esc(t.m || cname)}</div><div class="m">${chips.join('')}<span><span class="mcat">${esc(cname)}${whatOf(t) ? ' · ' : ''}</span>${esc(whatOf(t))}</span></div></div>
    <div class="cat"><span>${esc(isT ? 'Переказ' : catPath(t.cat))}</span></div>
    <div class="acc">${esc(accName(t.acc))}${t.at ? ` · ${fmtTime.format(new Date(t.at))}` : ''}</div>
    <div><div class="a ${cls}">${gone ? '<s>' : ''}${sign}${money(Math.abs(shown)).replace('−', '')}${gone ? '</s>' : ''}</div>${t.ccy ? `<div class="o">${origAmount(t)}</div>` : ''}</div>
  </div>`;
}

// Вибрана категорія в «Операціях»: шлях з іконкою і підкатегорії чипами, щоб звузити чи розширити одним тапом
function opsCatBar(p) {
  const id = S.f.cat;
  if (!id || !S.cats[id]) return '';
  const r = rootOf(id);
  const kind = S.cats[r]?.k === 'income' ? 'inc' : 'sp';
  const cnt = new Map();
  for (const t of S.tx) if (t.d >= p.from && t.d <= p.to && t.cat && rootOf(t.cat) === r) bump(cnt, t.cat, 1);
  const kids = Object.values(S.cats).filter((c) => c.p === r && (cnt.get(c.id) || c.id === id)).sort((a, b) => (cnt.get(b.id) || 0) - (cnt.get(a.id) || 0));
  const chip = (cid, t, n) => `<button type="button" class="${cid === id ? 'on' : ''}" data-act="fcat" data-id="${esc(cid)}">${esc(t)}${n ? ` <span>${n}</span>` : ''}</button>`;
  const all = [...cnt.values()].reduce((a, n) => a + n, 0);
  return `<div class="ops-cath">${catIcon(r, nodeColor(kind, r))}<div class="t"><small>Категорія</small><b>${esc(catName(r))}${id !== r ? `<span aria-hidden="true"> › </span>${esc(catName(id))}` : ''}</b></div>
    <button type="button" class="ops-x" data-act="fcat" data-id="" aria-label="Прибрати фільтр категорії"><svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
    ${kids.length ? `<div class="ops-chips">${chip(r, 'Уся категорія', all)}${kids.map((c) => chip(c.id, c.t, cnt.get(c.id))).join('')}</div>` : ''}`;
}

function renderOpsList() {
  const p = period(S.unit, S.anchor);
  const cb = q('.ops-cat');
  if (cb) cb.innerHTML = opsCatBar(p);
  const list = S.tx.filter((t) => opsMatch(t, p));
  // як в «Огляді»: інший облік окремо, перекази між своїми й повернення не рахуються
  let sp = 0, inc = 0, off = 0, oth = 0;
  for (const t of list) {
    const r = roleOf(t);
    if (r === 'spend') sp += val(t); else if (r === 'income') inc += val(t);
    else if (r === 'other') oth += Math.abs(val(t));
    else if (t.ty !== 'T' && t.vflow !== 'refunded') off += Math.abs(val(t));
  }
  q('.ops-sum').innerHTML = `<span><b>${nf0.format(list.length)}</b> ${plural(list.length, 'операція', 'операції', 'операцій')}</span><span>витрати <b>${money(sp)}</b></span><span>дохід <b>${money(inc)}</b></span>${off ? `<span>поза підрахунком <b>${money(off)}</b></span>` : ''}${oth ? `<span>${S.ledger === 'personal' ? 'бізнес' : 'особисте'} <b>${money(oth)}</b></span>` : ''}`;
  if (!list.length) { q('.ops-list').innerHTML = '<p class="empty">Нічого не знайшов за цими фільтрами в цьому періоді.</p>'; return; }
  const daySp = new Map();
  for (const t of list) if (roleOf(t) === 'spend') bump(daySp, t.d, val(t));
  let html = '', day = null;
  for (const t of list.slice(0, S.shown)) {
    if (t.d !== day) {
      day = t.d;
      html += `<div class="day-h"><span>${fmtDayHead.format(dd(day))}</span>${daySp.get(day) ? `<b>${money(daySp.get(day))}</b>` : ''}</div>`;
    }
    html += opRow(t);
  }
  if (list.length > S.shown) html += `<button type="button" class="btn ghost more-all" data-act="more">Показати ще ${nf0.format(Math.min(PAGE, list.length - S.shown))} з ${nf0.format(list.length - S.shown)}</button>`;
  q('.ops-list').innerHTML = html;
}

// перехід між виглядами зсередини (наприклад «Усі покупки в «Операціях»»): LIFE міняє пункт меню й адресу за подією
function setView(v) {
  S.view = v;
  savePrefs(); render(); paneIn();
  scrollTo({ top: 0 });
  root.dispatchEvent(new CustomEvent('mny:view', { detail: VIEW_SEC[v] || 'money' }));
}
function goOps(f) {
  S.f = { q: '', type: 'main', cat: '', flow: '', acc: '', noReceipt: false, ...f };
  S.shown = PAGE;
  q('[data-pane="ops"]').innerHTML = '';
  setView('ops');
}

// ---------- правка (шторка LIFE) ----------
function openEdit(id) {
  const t = S.byId.get(id);
  if (!t) return;
  const k = kindOf(t), role = roleOf(t);
  if (t.calc) {
    const src = t.of && S.byId.get(t.of);
    dlg.innerHTML = `<form method="dialog" class="mny-edit">
      <h3>${esc(t.m)}</h3>
      <div class="amt">−${money(val(t), true).replace('−', '')}</div>
      <dl><dt>Коли</dt><dd>${fmtDayFull.format(dd(t.d))}</dd><dt>Звідки</dt><dd>${esc(t.note)}</dd><dt>Облік</dt><dd>${esc(k.t)}</dd></dl>
      <p class="mny-note">${src ? `Нараховано ${nf0.format(TAX_RATE * 100)}% (5% єдиний і 1% військовий) у день, коли гроші прийшли на ФОП.` : 'ЄСВ нараховується першого числа кожного місяця.'} Справжня сплата раз на квартал стоїть «поза підрахунком», щоб не рахувати податок двічі.</p>
      <div class="acts"><button type="submit" class="btn primary">Зрозуміло</button></div></form>`;
    dlg.showModal();
    return;
  }
  const split = t.id.includes('#') || t.rule === 'split';
  const kinds = t.ty === 'E' ? ['expense'] : t.ty === 'I' ? ['income'] : ['expense', 'income'];
  const ruleTxt = t.rule === 'override' ? 'поставлено вручну' : t.rule === 'split' ? 'розділена операція' : t.rule === 'hint' || t.rule === 'default' ? 'звичайна витрата чи дохід' : 'автоматичне правило';
  dlg.innerHTML = `<form method="dialog" class="mny-edit">
    <h3>${esc(t.m || catName(t.cat))}</h3>
    <div class="amt ${role === 'income' ? 'inc' : ''}">${t.ty === 'T' ? '' : (t.ty === 'E') === (val(t) >= 0) ? '−' : '+'}${money(Math.abs(val(t)), true).replace('−', '')}${t.ccy ? ` <span class="muted small">${origAmount(t)}</span>` : ''}</div>
    <dl>
      <dt>Коли</dt><dd>${fmtDayFull.format(dd(t.d))}${t.at ? `, ${fmtTime.format(new Date(t.at))}` : ''}</dd>
      <dt>Рахунок</dt><dd>${esc(accName(t.acc) || '–')}</dd>
      <dt>Категорія</dt><dd>${esc(t.ty === 'T' && !t.cat ? 'Переказ' : catPath(t.cat))}</dd>
      <dt>Джерело</dt><dd>${t.src === 'mono' ? 'Monobank' : t.src === 'archive' ? 'архів старого обліку' : esc(t.src)}${t.rc ? ' · є чек' : ''}</dd>
      <dt>Потік</dt><dd>${esc(k.t)} <span class="muted">(${esc(ruleTxt)})</span></dd>
      ${t.refunded ? `<dt>Повернуто</dt><dd>${money(S.ccy === 'USD' ? t.refunded / rateFor(t.d) : t.refunded)} з ${money(S.ccy === 'USD' ? t.uah0 / rateFor(t.d) : t.uah0)}, у витратах лише різниця</dd>` : ''}
      ${t.refundOf ? `<dt>Повернення</dt><dd>гасить покупку ${esc(fmtDayFull.format(dd(S.byId.get(t.refundOf)?.d || t.d)))}, у витрати не йде</dd>` : ''}
    </dl>
    ${split ? '<p class="mny-note">Це частина розділеної операції. Поділ міняється в боті Telegram.</p>' : `
    <label>Категорія<select data-e="cat"><option value=""${t.cat ? '' : ' selected'}>Як за правилами</option>${catOptions(t.cat, kinds)}</select></label>
    <label>Потік<select data-e="flow">${flowOptionsFor(t)}<option value="">Як за правилами</option></select></label>
    <label>Нотатка<textarea data-e="note" maxlength="500">${esc(t.note)}</textarea></label>`}
    <p class="msg" data-e="msg"></p>
    <div class="acts">
      ${split || t.rule !== 'override' ? '' : '<button type="button" class="btn ghost reset" data-e="reset">Повернути як за правилами</button>'}
      <button type="button" class="btn ghost" data-e="close">Закрити</button>
      ${split ? '' : '<button type="submit" class="btn primary">Зберегти</button>'}
    </div>
  </form>`;
  const e = (k2) => dlg.querySelector(`[data-e="${k2}"]`);
  dlg.showModal();
  e('close').addEventListener('click', () => dlg.close());
  if (split) return;
  const send = async (patch) => {
    if (!Object.keys(patch).length) { dlg.close(); return; }
    e('msg').textContent = 'Зберігаю і перебудовую день…';
    e('msg').classList.remove('error');
    dlg.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      await applyEdit(t.txid, patch);
      dlg.close();
      render();
    } catch (err) {
      e('msg').textContent = `Не вдалось: ${err.message || err}`;
      e('msg').classList.add('error');
      dlg.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    }
  };
  dlg.querySelector('form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const patch = {};
    const cat = e('cat').value, flow = e('flow').value, note = e('note').value.trim();
    if (cat !== (t.cat || '')) patch.category_id = cat || null;
    if (flow !== t.flow) patch.flow = flow || null;
    if (note !== t.note) patch.note = note || null;
    send(patch);
  });
  // скидає лише потік і категорію; пояснення (нотатку) не чіпає, бо його часто писав бот
  e('reset')?.addEventListener('click', () => { if (confirm('Повернути категорію і потік як за правилами?')) send({ category_id: null, flow: null }); });
}

async function applyEdit(txid, patch) {
  let rows;
  if (MOCK) {
    rows = S.tx.filter((t) => t.txid === txid).map((t) => {
      const r = t.r.slice();
      if ('category_id' in patch && patch.category_id) r[7] = patch.category_id;
      if ('flow' in patch && patch.flow) { r[8] = patch.flow; r[9] = 'override'; }
      if ('note' in patch) r[11] = patch.note;
      return r;
    });
  } else {
    const { data, error } = await sb.rpc('money_edit', { p_tx_id: txid, p_patch: patch });
    if (error) throw error;
    rows = data || [];
  }
  // міняємо сирі рядки й розбираємо пакет заново: так повернення й нараховані податки перераховуються,
  // а в кеш потрапляють лише справжні рядки (у нарахованих r = null)
  const old = new Set(S.tx.filter((t) => t.txid === txid && t.r).map((t) => t.r));
  const at = S.raw.tx.findIndex((r) => old.has(r));
  const raw = S.raw.tx.filter((r) => !old.has(r));
  raw.splice(at < 0 ? 0 : at, 0, ...rows);
  ingest({ ...S.raw, tx: raw });
  idb.set(CACHE_KEY, S.raw);
  q('[data-pane="ops"]').innerHTML = '';
}

// ---------- потік ----------
// Вузол: { id, name, v, color, act, tipName?, op? (прозорість підкатегорії), head? (заголовок розгорнутої групи) }.
// На телефоні підписи стоять усередині, біля своїх вузлів, тож стрічкам лишається вся ширина.
function sankey(el, left, right, total, midTip) {
  const w = Math.max(300, el.clientWidth);
  const narrow = w < 640;
  const nodeW = narrow ? 10 : 12, gap = narrow ? 8 : 10, minSlot = narrow ? 32 : 36, headH = 22;
  const labelW = narrow ? 0 : 210;
  const x0 = labelW, x2 = w - labelW - nodeW, xc = (x0 + x2) / 2;
  const k = (narrow ? 300 : 420) / total;
  const layout = (nodes) => { let y = 0; for (const n of nodes) { if (n.head) y += headH; n.h = Math.max(1.5, n.v * k); n.y0 = y; y += Math.max(n.h, minSlot) + gap; } return y - gap; };
  const hl = layout(left), hr = layout(right), hc = total * k;
  const H = Math.max(hl, hr, hc) + 28;
  // коротша колонка по центру, але не далі 60 px від верху: коли розгорнуто всі категорії, джерела не губляться внизу
  const off = (h) => Math.min((H - h) / 2, 60) + 6;
  const offL = off(hl), offR = off(hr), cy0 = off(hc);
  const room = narrow ? Math.max(8, Math.floor((xc - nodeW - 22) / 6.8)) : 30;
  const cut = (s) => (s.length > room ? `${s.slice(0, room - 1)}…` : s);
  const tipOf = (n) => tipAt(`<b>${esc(n.tipName || n.name)}</b>${tipRow(n.color, money(n.v), pct(n.v, total))}`);
  const lkStyle = (n) => (n.op ? ` style="fill-opacity:${(0.26 * n.op).toFixed(3)}"` : '');
  let s = `<svg class="sankey${narrow ? ' inner' : ''}" viewBox="0 0 ${w} ${H + 6}" role="img" aria-label="Потік грошей">`;
  let cy = cy0;
  for (const n of left) {
    const y0 = offL + n.y0, h = n.h, a = x0 + nodeW, b = xc, m = (a + b) / 2;
    s += `<path class="lk" data-ti="${tipOf(n)}" fill="${n.color}"${lkStyle(n)} d="M${a},${y0} C${m},${y0} ${m},${cy} ${b},${cy} L${b},${cy + h} C${m},${cy + h} ${m},${y0 + h} ${a},${y0 + h} Z"/>`;
    cy += h;
  }
  cy = cy0;
  for (const n of right) {
    const y0 = offR + n.y0, h = n.h, a = xc + nodeW, b = x2, m = (a + b) / 2;
    s += `<path class="lk" data-ti="${tipOf(n)}" fill="${n.color}"${lkStyle(n)} d="M${a},${cy} C${m},${cy} ${m},${y0} ${b},${y0} L${b},${y0 + h} C${m},${y0 + h} ${m},${cy + h} ${a},${cy + h} Z"/>`;
    cy += h;
  }
  const node = (n, x, y, side) => {
    const mid = y + n.h / 2;
    const tx = side === 'l' ? (narrow ? x + nodeW + 6 : x - 8) : (narrow ? x - 6 : x + nodeW + 8);
    const anchor = (side === 'l') === narrow ? 'start' : 'end';
    let g = '';
    if (n.head) {
      g += `<g class="nd hd" data-act="flowclose" data-id="${esc(n.head.id)}"><text x="${tx}" y="${y - 8}" text-anchor="${anchor}">${esc(cut(n.head.name))} <tspan class="v">${compact(n.head.v)} · згорнути</tspan></text></g>`;
    }
    g += `<g class="nd${n.more ? ' more' : ''}" data-act="${n.act || ''}" data-id="${esc(n.id || '')}" data-ti="${tipOf(n)}">
      <rect x="${x}" y="${y}" width="${nodeW}" height="${n.h}" rx="2" fill="${n.color}"${n.op ? ` fill-opacity="${n.op.toFixed(2)}"` : ''}/>
      <text x="${tx}" y="${mid - 2}" text-anchor="${anchor}">${esc(cut(n.name))}${n.more ? ' ›' : ''}</text>
      <text class="v" x="${tx}" y="${mid + 13}" text-anchor="${anchor}">${compact(n.v)}</text>
    </g>`;
    return g;
  };
  for (const n of left) s += node(n, x0, offL + n.y0, 'l');
  for (const n of right) s += node(n, x2, offR + n.y0, 'r');
  s += `<g data-ti="${midTip}"><rect x="${xc}" y="${cy0}" width="${nodeW}" height="${hc}" rx="2" fill="var(--ink-2)"/>
    <text x="${xc + nodeW / 2}" y="${Math.max(12, cy0 - 8)}" text-anchor="middle" style="font-weight:650">${compact(total)}</text></g></svg>`;
  el.innerHTML = s;
}

// Модель потоку з тих самих сум, що й KPI «Огляду» (agg за той самий період, з поправками adjustTx).
// Категорії, де за період повернули більше, ніж купили, мають від'ємну суму: стрічка з мінусом неможлива, тож їх
// повернення стоять ліворуч окремим джерелом «Повернення». Так дохід ліворуч = KPI «Дохід», категорії праворуч
// мінус повернення = KPI «Витрати», а «Заощаджено» = KPI «Залишилось».
function flowModel(a, narrow, planned) {
  const nL = narrow ? 4 : 6, nR = narrow ? 8 : 10;
  const left = [], right = [], refundNames = [], backNames = [];
  let refund = 0, back = 0;
  const incList = [...a.incCats.values()].sort((x, y) => y.v - x.v);
  for (const e of incList) if (e.v < 0) { back += -e.v; backNames.push(catName(e.id)); }
  const incPos = incList.filter((e) => e.v > 0);
  for (const e of incPos.slice(0, nL)) left.push({ id: e.id, name: catName(e.id), v: e.v, color: colorOf('inc', e.id), act: 'opscat' });
  const restL = incPos.slice(nL);
  if (restL.length) left.push({ name: `Решта (${restL.length})`, v: restL.reduce((x, e) => x + e.v, 0), color: OTHER, act: '' });

  const spList = [...a.spCats.values()].sort((x, y) => y.v - x.v);
  for (const e of spList) if (e.v < 0) { refund += -e.v; refundNames.push(catName(e.id)); }
  const pos = spList.filter((e) => e.v > 0);
  const rest = [];
  pos.forEach((e, i) => {
    if (!(S.flowAll || i < nR || S.flowOpen.has(e.id))) { rest.push(e); return; }
    const color = colorOf('sp', e.id);
    const kids = [...e.kids.values()];
    const more = kids.some((x) => x.id !== e.id);
    if (!more || !S.flowOpen.has(e.id)) {
      right.push({ id: e.id, name: catName(e.id), v: e.v, color, act: more ? 'flowopen' : 'opscat', more });
      return;
    }
    for (const x of kids) if (x.v < 0) { refund += -x.v; refundNames.push(catPath(x.id)); }
    kids.filter((x) => x.v > 0).sort((x, y) => y.v - x.v).forEach((x, j) => right.push({
      id: x.id, name: x.id === e.id ? 'Без підкатегорії' : catName(x.id), tipName: x.id === e.id ? `${catName(e.id)}: без підкатегорії` : catPath(x.id),
      v: x.v, color, op: Math.max(0.4, 1 - j * 0.15), act: 'opscat', head: j === 0 ? { id: e.id, name: catName(e.id), v: e.v } : null,
    }));
  });
  if (rest.length) right.push({ name: `Решта (${rest.length})`, tipName: `Решта: ${rest.slice(0, 6).map((e) => catName(e.id)).join(', ')}${rest.length > 6 ? '…' : ''}`, v: rest.reduce((x, e) => x + e.v, 0), color: OTHER, act: 'flowall', more: true });
  if (refund >= 0.5) left.push({ id: '_refund', name: 'Повернення', tipName: `Повернення: ${refundNames.slice(0, 4).join(', ')}`, v: refund, color: 'var(--muted)', act: '' });
  if (back >= 0.5) right.push({ name: 'Повернуто з доходу', tipName: `Повернуто з доходу: ${backNames.slice(0, 4).join(', ')}`, v: back, color: 'var(--muted)', act: '' });
  const inSum = left.reduce((x, n) => x + n.v, 0), outSum = right.reduce((x, n) => x + n.v, 0);
  // поточний місяць: те, що ще лежить у конвертах бюджету, вже розписане на витрати, тож це не заощадження
  const surplus = inSum - outSum, env = planned > 0 && surplus > 0 ? Math.min(planned, surplus) : 0;
  if (env >= 0.5) right.push({ name: 'Ще в конвертах', tipName: 'Ще в конвертах: розписано на витрати цього місяця, але ще не витрачено', v: env, color: ENV_COLOR, act: 'budview' });
  if (surplus - env >= 0.5) right.push({ name: env >= 0.5 ? 'Відкладено' : 'Заощаджено', v: surplus - env, color: 'var(--inc)' });
  else if (outSum - inSum >= 0.5) left.push({ name: 'З заощаджень', v: outSum - inSum, color: 'var(--critical)' });
  return { left, right, total: Math.max(inSum, outSum), refund, refundNames, back, inSum, env };
}

// Скільки ще лежить у конвертах бюджету поточного місяця (особистий облік, період з сьогоднішнім днем):
// зарплата розкладена по банках під конверти, і до кінця місяця ці гроші ще будуть витрачені.
const ENV_COLOR = 'color-mix(in srgb, var(--inc) 38%, var(--surface))';
function envPlanned(p) {
  const today = todayKey(), m = curMonth();
  if (S.ledger !== 'personal' || !(p.from <= today && p.to >= today)) return 0;
  const B = S.bud.get(m);
  if (!B) { if (!S.budLoading && !S.budErr) loadBud(m); return 0; }
  if (B.empty) return 0;
  const left = (B.envelopes || []).reduce((x, e) => x + Math.max(0, +e.limit - +e.spent), 0);
  return S.ccy === 'USD' ? left / rateFor(today) : left;
}

function renderFlow() {
  const el = q('[data-pane="flow"]');
  const p = period(S.unit, S.anchor), today = todayKey();
  const end = p.from <= today && p.to >= today ? today : p.to;
  const a = agg(p.from, end);
  const net = a.inc - a.sp;
  const planned = envPlanned(p), envV = net > 0 ? Math.min(planned, net) : 0;
  const open = [...S.flowOpen].filter((id) => a.spCats.has(id));
  const tools = open.length || S.flowAll
    ? `<div class="fl-tools">${open.map((id) => `<button type="button" class="fl-chip" data-act="flowclose" data-id="${esc(id)}">${esc(catName(id))} <span aria-hidden="true">×</span></button>`).join('')}${S.flowAll ? '<button type="button" class="fl-chip" data-act="flowall">Лише найбільші <span aria-hidden="true">×</span></button>' : ''}</div>`
    : '';
  el.innerHTML = `<section class="pnl"><div class="ph"><h3>Звідки прийшли гроші і куди пішли</h3><span class="meta">${ledgerName()} · ${esc(p.label)}</span></div>
      <div class="fl-sum">
        <div><span><i style="background:var(--inc)"></i>Дохід</span><b>${money(a.inc)}</b></div>
        <div><span><i style="background:var(--sp)"></i>Витрати</span><b>${money(a.sp)}</b></div>
        ${envV >= 0.5 ? `<div><span><i style="background:${ENV_COLOR}"></i>Ще в конвертах</span><b>${money(envV)}</b></div>
        <div><span><i style="background:var(--inc)"></i>Відкладено</span><b>${money(net - envV)}</b></div>`
    : `<div><span>${net >= 0 ? 'Заощаджено' : 'З заощаджень'}</span><b class="${net < 0 ? 'neg' : ''}">${money(Math.abs(net))}</b></div>`}
      </div>
      <p class="mny-note" style="margin:0 0 10px">Ліворуч джерела доходу, праворуч категорії витрат тими самими кольорами, що й в огляді. Тап по категорії зі стрілкою розгортає її підкатегорії. <span data-fl-note></span></p>
      ${tools}
      <div class="mchart" data-ch="sankey"></div><p class="mny-note fl-refund" data-fl-refund hidden></p></section>
    <div class="mny-grid">
      <section class="pnl w-half"><div class="ph"><h3>Поза підрахунком</h3></div><p class="mny-note" style="margin:-6px 0 8px">Гроші рухались, але це не твої витрати чи дохід: перекази між своїми, транзит, інвестиції, позики, інший облік.</p>${offRows(a)}</section>
      ${p.from >= DETAIL_FROM && S.unit !== 'all' ? `<section class="pnl w-half"><div class="ph"><h3>Залишилось і рахунки</h3><span class="hint">чому на рахунках інша сума</span></div>${bridgePanel(p.from, end, net)}</section>` : ''}
    </div>`;
  const ch = q('[data-ch="sankey"]');
  const M = flowModel(a, ch.clientWidth < 640, planned);
  q('[data-fl-note]').textContent = M.env >= 0.5
    ? 'Блідо-зелений праворуч: гроші, що лежать у банках під конверти бюджету і ще підуть на витрати цього місяця. Зелений: що справді відкладено зверху. Переказ у свою банку не витрата, тож витратою гроші стають, коли з банки платиш.'
    : net >= 0 ? 'Зелений праворуч: що лишилось.' : 'Червоний ліворуч: скільки взято із заощаджень.';
  if (M.refund >= 0.5 || M.back >= 0.5) {
    const n = q('[data-fl-refund]');
    n.hidden = false;
    n.textContent = [
      M.refund >= 0.5 ? `Повернення ${money(M.refund)} (${M.refundNames.slice(0, 3).join(', ')}${M.refundNames.length > 3 ? '…' : ''}): за період повернули більше, ніж купили, бо покупка була раніше. У «Витратах» вони вже віднято, тож тут це окреме джерело ліворуч, а категорії праворуч разом на стільки ж більші.` : '',
      M.back >= 0.5 ? `Повернуто з доходу ${money(M.back)}: від'ємні надходження, у «Доході» вже віднято.` : '',
    ].filter(Boolean).join(' ');
  }
  if (M.total < 1) { ch.innerHTML = '<p class="empty">За цей період немає ні доходу, ні витрат.</p>'; return; }
  const midTip = tipAt(`<b>Гроші періоду</b>${tipRow('var(--inc)', 'Дохід', money(a.inc))}${M.refund >= 0.5 ? tipRow('var(--muted)', 'Повернення', money(M.refund)) : ''}${tipRow('var(--sp)', 'Витрати', money(a.sp))}${M.env >= 0.5 ? `${tipRow(ENV_COLOR, 'Ще в конвертах', money(M.env))}${tipRow('var(--inc)', 'Відкладено', money(net - M.env), true)}` : tipRow('', net >= 0 ? 'Заощаджено' : 'З заощаджень', money(Math.abs(net)), true)}`);
  sankey(ch, M.left, M.right, M.total, midTip);
}

// ---------- капітал ----------
// Склад і історію дає public.capital_overview(): картки, ФОП і банки моно наживо, готівка й брокер руками
// (capital_manual), розстрочки мінусом. Історія: власний знімок кінця місяця, а до першого знімка капітал зі старого обліку.
// «Відкладено» = дохід мінус витрати обох обліків, бо гроші ФОП теж у капіталі.
const CAP_GROUPS = {
  cards: ['Картки', 'var(--k1)'], fop: ['ФОП', 'var(--k7)'], jars: ['Банки', 'var(--k3)'], cash: ['Готівка', 'var(--k4)'],
  broker: ['Брокер', 'var(--k2)'], other: ['Інше', 'var(--k0)'], taxdue: ['Податки до сплати', 'var(--critical)'], installments: ['Розстрочки', 'var(--critical)'],
};
const CAP_ORDER = ['cards', 'fop', 'jars', 'cash', 'broker', 'other', 'taxdue', 'installments'];
const CAP_DEBT = new Set(['taxdue', 'installments']);
const capRate = (k) => (S.ccy === 'USD' ? rateFor(k.length === 7 ? `${k}-15` : k) : 1);

async function loadCap() {
  if (S.capLoading) return;
  S.capLoading = true;
  S.capErr = '';
  try {
    let data;
    if (MOCK) data = await fake('capital');
    else if (!LIVE('capital')) throw notYetErr('Капітал');
    else {
      const { data: d, error } = await sb.rpc('capital_overview');
      if (error) throw error;
      data = d;
    }
    S.cap = data;
  } catch (err) {
    S.capErr = err.code === '42501' ? 'Немає доступу: увійди знову' : `Не вдалось порахувати капітал: ${err.message || err}`;
  } finally {
    S.capLoading = false;
  }
  if (S.view === 'capital') render();
}

// дохід і витрати по місяцях обох обліків у вибраній валюті
function savedMonthly() {
  const key = `${S.ccy}|${S.ver}`;
  if (S.savedKey === key) return S.savedMap;
  const m = new Map();
  for (const t of S.tx) {
    const k = kindOf(t);
    if (!k.real || t.ty !== (k.real === 'spend' ? 'E' : 'I')) continue;
    const mk = ym(t.d);
    let e = m.get(mk);
    if (!e) { e = { inc: 0, sp: 0 }; m.set(mk, e); }
    if (k.real === 'spend') e.sp += val(t); else e.inc += val(t);
  }
  S.savedKey = key; S.savedMap = m;
  return m;
}

function capHistory() {
  const now = ym(todayKey());
  const byM = new Map();
  for (const h of S.cap.history || []) {
    const m = String(h.m).slice(0, 7);
    if (m > now) continue;
    byM.set(m, { m, v: +h.uah / capRate(m === now ? todayKey() : m), src: h.src });
  }
  const parts = S.cap.parts || [];
  const total = parts.reduce((s, p) => s + (S.ccy === 'USD' && p.ccy === 'USD' ? +p.amt * (p.side === 'liability' ? -1 : 1) : +p.uah / capRate(todayKey())), 0);
  byM.set(now, { m: now, v: total, src: 'live' });
  return [...byM.values()].sort((a, b) => (a.m < b.m ? -1 : 1));
}

// Капітал по місяцях лінією з площею; точки зі старого обліку порожні
function capLineSvg(pts, w, h = 250) {
  const padL = 56, padR = 12, padT = 14, padB = 26;
  const pw = w - padL - padR, ph = h - padT - padB, base = padT + ph;
  const lo = Math.min(0, ...pts.map((p) => p.v));
  const { max, ticks } = axis(Math.max(...pts.map((p) => p.v)) - lo);
  const x = (i) => padL + (pts.length > 1 ? (i / (pts.length - 1)) * pw : pw / 2);
  const y = (v) => padT + ph - ((v - lo) / max) * ph;
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const every = Math.ceil(pts.length / Math.max(1, Math.floor(pw / 52)));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Капітал по місяцях">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${y(t + lo)}" y2="${y(t + lo)}"/><text x="${padL - 8}" y="${y(t + lo) + 4}" text-anchor="end">${compact(t + lo)}</text>`;
  s += `<path d="${line} L${x(pts.length - 1)},${base} L${x(0)},${base} Z" fill="var(--accent)" opacity=".1"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const colW = pw / Math.max(1, pts.length - 1);
  pts.forEach((p, i) => {
    const prev = pts[i - 1];
    const tip = tipAt(`<b>${MONTHS[+p.m.slice(5, 7) - 1]} ${p.m.slice(0, 4)}</b>${tipRow('var(--accent)', p.src === 'live' ? 'Зараз' : 'Кінець місяця', money(p.v))}${prev ? tipRow('', 'За місяць', `${p.v >= prev.v ? '+' : ''}${money(p.v - prev.v)}`) : ''}<div class="r"><span>${p.src === 'archive' ? 'за даними старого обліку' : p.src === 'live' ? 'наживо з банку' : 'знімок LIFE'}</span></div>`);
    const last = i === pts.length - 1;
    s += `<g data-ti="${tip}"${hg(x(i), [[y(p.v), 'var(--accent)', compact(p.v)]])}><rect x="${x(i) - colW / 2}" y="${padT}" width="${colW}" height="${ph + padB}" fill="transparent"/>
      <circle cx="${x(i)}" cy="${y(p.v)}" r="${last ? 5 : 3.5}" fill="${p.src === 'archive' && !last ? 'var(--surface)' : 'var(--accent)'}" stroke="${last ? 'var(--surface)' : 'var(--accent)'}" stroke-width="2"/>
      ${(i % every === 0 && pts.length - 1 - i >= every) || last ? `<text class="lab" x="${x(i)}" y="${h - 7}" text-anchor="middle">${esc(monthLabel(p.m + '-01'))}</text>` : ''}</g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${base}" y2="${base}"/>${xhG(padL, w - padR, padT, base)}</svg>`;
  return s;
}

// Пари стовпчиків з від'ємними значеннями: приріст капіталу і відкладене за місяць
function capBarsSvg(items, w, h = 240) {
  const padL = 56, padR = 6, padT = 10, padB = 26;
  const vals = items.flatMap((i) => [i.a ?? 0, i.b]);
  const hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
  const { max, ticks } = axis(hi - lo);
  const step = ticks[1] || max;
  const lo2 = lo < 0 ? -Math.ceil(-lo / step) * step : 0;
  const span = Math.max(max, Math.ceil(hi / step) * step - lo2);
  const pw = w - padL - padR, ph = h - padT - padB;
  const y = (v) => padT + ph - ((v - lo2) / span) * ph;
  const zero = y(0);
  const gw = pw / Math.max(1, items.length);
  const bw = Math.max(3, Math.min(24, (gw - 10) / 2));
  const every = Math.ceil(items.length / Math.max(1, Math.floor(pw / 46)));
  const bar = (x0, v, fill) => {
    if (v == null || Math.abs(y(v) - zero) < 0.5) return '';
    return v >= 0 ? `<path class="m" fill="${fill}" d="${barPath(x0, y(v), bw, zero)}"/>`
      : `<rect class="m" x="${x0}" y="${zero}" width="${bw}" height="${y(v) - zero}" rx="2" fill="${fill}"/>`;
  };
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Приріст капіталу і відкладене по місяцях">`;
  for (let t = lo2; t <= lo2 + span + step / 2; t += step) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`;
  items.forEach((it, i) => {
    const cx = padL + gw * i + gw / 2;
    const rate = it.inc > 0 ? `${nf0.format(Math.round((it.b / it.inc) * 100))}%` : '–';
    const tip = tipAt(`<b>${esc(it.title)}</b>${it.a != null ? tipRow('var(--accent)', 'Капітал змінився', `${it.a >= 0 ? '+' : ''}${money(it.a)}`) : ''}${tipRow('var(--inc)', 'Відкладено', money(it.b))}${tipRow('', 'Дохід', money(it.inc))}${tipRow('', 'Витрати', money(it.sp))}${tipRow('', 'Частка доходу', rate, true)}`);
    s += `<g class="bar-g" data-ti="${tip}"${hg(cx, [it.a != null ? [y(it.a), 'var(--accent)', compact(it.a)] : null, [y(it.b), it.b < 0 ? 'var(--critical)' : 'var(--inc)', compact(it.b)]])}>
      <rect class="hit" x="${padL + gw * i}" y="${padT}" width="${gw}" height="${ph + padB}"/>
      ${bar(cx - bw - 1, it.a, 'var(--accent)')}${bar(cx + 1, it.b, it.b < 0 ? 'var(--critical)' : 'var(--inc)')}
      ${(i % every === 0 && items.length - 1 - i >= every) || i === items.length - 1 ? `<text class="lab" x="${cx}" y="${h - 7}" text-anchor="middle">${esc(it.label)}</text>` : ''}
    </g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${zero}" y2="${zero}"/>${xhG(padL, w - padR, padT, padT + ph)}</svg>`;
  return s;
}

// банка «Податки» проти нарахованого: чи вистачає відкладеного
function taxJarNote(due, parts) {
  const jar = parts.find((p) => p.tag === 'tax_jar');
  if (!jar) return '6% з доходу ФОП і ЄСВ, ще не сплачені, віднімаються';
  const gap = -due - jar.v;
  return `ще не сплачені · у банці «${esc(jar.t)}» ${money(jar.v)}, ${gap > 0.5 ? `бракує ${money(gap)}` : 'вистачає'}`;
}
function renderCapital() {
  const el = q('[data-pane="capital"]');
  if (!S.cap) {
    el.innerHTML = `<p class="empty">${S.capErr ? esc(S.capErr) : 'Рахую капітал…'}</p>`;
    if (!S.capLoading && !S.capErr) loadCap();
    return;
  }
  const today = todayKey(), now = ym(today), r = capRate(today);
  // доларова позиція в доларах показується точно, решта за курсом
  const parts = (S.cap.parts || []).map((p) => ({ ...p, g: p.tag === 'tax_due' ? 'taxdue' : p.g, v: S.ccy === 'USD' && p.ccy === 'USD' ? +p.amt * (p.side === 'liability' ? -1 : 1) : +p.uah / r }));
  const assets = parts.filter((p) => p.side !== 'liability').reduce((s, p) => s + p.v, 0);
  const debts = -parts.filter((p) => p.side === 'liability').reduce((s, p) => s + p.v, 0);
  const total = assets - debts;
  const hist = capHistory();
  const hm = new Map(hist.map((p) => [p.m, p]));
  const prevM = ym(shift('month', `${now}-01`, -1));
  const prev = hm.get(prevM);
  const yearAgo = hm.get(ym(shift('month', `${now}-01`, -12))) || hist[0];
  const months = yearAgo ? Math.max(1, (+now.slice(0, 4) - +yearAgo.m.slice(0, 4)) * 12 + (+now.slice(5, 7) - +yearAgo.m.slice(5, 7))) : 0;
  const growth = yearAgo && yearAgo.m !== now ? total - yearAgo.v : null;
  const sm = savedMonthly();
  const cur = sm.get(now) || { inc: 0, sp: 0 };
  const curSaved = cur.inc - cur.sp;
  const full = [1, 2, 3, 4, 5, 6].map((i) => ym(shift('month', `${now}-01`, -i))).filter((k) => sm.has(k) && k >= ym(DETAIL_FROM));
  const avgInc = mean(full.map((k) => sm.get(k).inc)), avgSaved = mean(full.map((k) => sm.get(k).inc - sm.get(k).sp));
  const pp = (a, b) => (b > 0 ? `${nf0.format(Math.round((a / b) * 100))}%` : '–');
  const mname = (k) => MONTHS[+k.slice(5, 7) - 1].toLowerCase();

  const kpis = `<div class="mny-kpis">
    <div class="kpi"><div class="kl"><span class="sw" style="background:var(--accent)"></span>Чистий капітал</div><div class="kv${total < 0 ? ' neg' : ''}">${money(total)}</div>
      <div class="kd">${prev ? `${deltaChip(total, prev.v, true)}<span>проти кінця ${esc(MON[+prevM.slice(5, 7) - 1])}</span>` : ''}</div>
      <div class="ks">${debts > 0 ? `активи <b>${money(assets)}</b> · борги <b>${money(debts)}</b>` : 'боргів у капіталі немає'}</div></div>
    <div class="kpi"><div class="kl">Приріст за ${months === 12 ? 'рік' : `${months} міс.`}</div><div class="kv${growth != null && growth < 0 ? ' neg' : ''}">${growth == null ? '–' : `${growth >= 0 ? '+' : ''}${money(growth)}`}</div>
      <div class="kd">${growth != null ? `${deltaChip(total, yearAgo.v, true)}<span>з ${esc(monthLabel(yearAgo.m + '-01'))}</span>` : ''}</div>
      ${growth != null ? `<div class="ks">в середньому <b>${growth >= 0 ? '+' : ''}${money(growth / months)}</b> на місяць</div>` : ''}</div>
    <div class="kpi"><div class="kl"><span class="sw" style="background:var(--inc)"></span>Відкладено, ${esc(mname(now))}</div><div class="kv${curSaved < 0 ? ' neg' : ''}">${money(curSaved)}</div>
      <div class="kd"><span>дохід <b>${money(cur.inc)}</b> · витрати <b>${money(cur.sp)}</b></span></div>
      <div class="ks">${cur.inc > 0 ? `<b>${pp(curSaved, cur.inc)}</b> доходу, місяць ще йде` : 'місяць ще йде'}</div></div>
    <div class="kpi"><div class="kl">Відкладаєш у середньому</div><div class="kv${avgSaved < 0 ? ' neg' : ''}">${full.length ? money(avgSaved) : '–'}</div>
      <div class="kd"><span>за ${full.length} ${plural(full.length, 'повний місяць', 'повні місяці', 'повних місяців')}</span></div>
      ${full.length ? `<div class="ks"><b>${pp(avgSaved, avgInc)}</b> доходу</div>` : ''}</div>
  </div>`;

  // склад: групи з позиціями всередині
  const groups = CAP_ORDER.map((g) => {
    const items = parts.filter((p) => p.g === g).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    return { g, items, v: items.reduce((s, p) => s + p.v, 0) };
  }).filter((x) => x.items.length);
  const slices = groups.filter((x) => x.v > 0 && !CAP_DEBT.has(x.g)).map((x) => ({ id: x.g, name: CAP_GROUPS[x.g][0], v: x.v, color: CAP_GROUPS[x.g][1] }));
  const itemLine = (p) => {
    const orig = p.ccy && p.ccy !== (S.ccy === 'USD' ? 'USD' : 'UAH') ? `${CCY_SIGN[p.ccy] || p.ccy + ' '}${nf2.format(Math.abs(+p.amt))}` : '';
    const when = p.src === 'manual' && p.as_of ? `оновлено ${fmtDayShort.format(dd(p.as_of))}` : '';
    const sub = [orig, when].filter(Boolean).join(' · ');
    return `<div class="cap-i"><span class="n">${esc(p.t)}</span><span class="s">${esc(sub)}</span><span class="a">${money(p.v)}</span></div>`;
  };
  const list = groups.map((x) => `<div class="crow cap-g" data-cid="${x.g}">
      <span class="sw" style="background:${CAP_GROUPS[x.g][1]}"></span>
      <span class="cn"><b>${CAP_GROUPS[x.g][0]}</b><small>${x.g === 'installments' ? 'залишок боргу, віднімається' : x.g === 'taxdue' ? taxJarNote(x.v, parts) : `${pct(x.v, assets)} активів · ${x.items.length} ${plural(x.items.length, 'позиція', 'позиції', 'позицій')}`}</small></span>
      <span class="cv">${money(x.v)}</span>
    </div><div class="cap-items">${x.items.map(itemLine).join('')}</div>`).join('');
  const noInst = !groups.some((x) => x.g === 'installments');

  // валюти: у чому лежать гроші (лише активи)
  const byCcy = new Map();
  for (const p of parts) {
    if (p.side === 'liability') continue;
    const o = byCcy.get(p.ccy) || { v: 0, amt: 0 };
    o.v += p.v; o.amt += +p.amt;
    byCcy.set(p.ccy, o);
  }
  const ccyRows = [...byCcy.entries()].sort((a, b) => b[1].v - a[1].v);
  const cMax = ccyRows.length ? ccyRows[0][1].v : 1;
  const CCY_NAME = { UAH: 'Гривня', USD: 'Долар', EUR: 'Євро' };
  const ccyHtml = ccyRows.length ? `<div class="lrows">${ccyRows.map(([c, o]) => `<div class="lrow cap-c"><div class="n"><span>${esc(CCY_NAME[c] || c)}</span></div><div class="a">${money(o.v)}</div>
      <div class="s">${c !== (S.ccy === 'USD' ? 'USD' : 'UAH') ? `${CCY_SIGN[c] || c + ' '}${nf0.format(Math.round(o.amt))}` : ''}</div><div class="s2">${pct(o.v, assets)}</div>
      <div class="bar"><i style="width:${((o.v / cMax) * 100).toFixed(1)}%;background:var(--accent)"></i></div></div>`).join('')}</div>` : '<p class="empty">Немає.</p>';

  const fromOld = hist.filter((p) => p.src === 'archive');
  el.innerHTML = `${kpis}
    <div class="mny-grid">
      <section class="pnl w-cats"><div class="ph"><h3>Із чого складається</h3><span class="meta">на ${esc(fmtStamp.format(new Date(S.cap.at || Date.now())))}</span></div>
        <div class="cat-wrap">${donut(slices, assets, { v: compact(assets), l: 'активи' })}<div class="clist">${list || '<p class="empty">Поки нічого.</p>'}</div></div>
        ${noInst ? '<p class="mny-note cap-hint">Розстрочок тут ще немає: банк не віддає їхній залишок. Напиши боту, скільки лишилось сплатити, і борг відніматиметься від капіталу.</p>' : ''}</section>
      <section class="pnl w-inc"><div class="ph"><h3>У чому лежать гроші</h3></div>${ccyHtml}
        <p class="mny-note cap-hint">Готівку банк не бачить: її оновлює бот, коли скажеш нову суму. Брокер рахується з портфеля: ціни щодня, нові купівлі після нової виписки. Позики людям у капітал не входять.</p></section>
      <section class="pnl w-trend"><div class="ph"><h3>Як ріс капітал</h3><span class="meta">кінець кожного місяця${fromOld.length ? ' · порожні точки з архіву старого обліку' : ''}</span></div><div class="mchart" data-ch="cap-line"></div></section>
      <section class="pnl w-trend"><div class="ph"><h3>Щомісяця: приріст і відкладене</h3><span class="meta">останні 12 місяців</span></div>
        <div class="legend"><span><i style="background:var(--accent)"></i>Капітал змінився</span><span><i style="background:var(--inc)"></i>Відкладено (дохід мінус витрати)</span></div>
        <div class="mchart" data-ch="cap-bars"></div>
        <p class="mny-note">Різниця між стовпчиками це курс валют, інвестиції, позики й перекази, які не є ні доходом, ні витратою. Відкладене рахує обидва обліки, бо гроші ФОП теж твої.</p></section>
    </div>`;

  const ln = q('[data-ch="cap-line"]');
  ln.innerHTML = hist.length > 1 ? capLineSvg(hist, Math.max(280, ln.clientWidth)) : '<p class="empty">Історія з\'явиться з першого місяця.</p>';
  const items = [];
  for (let i = 11; i >= 0; i--) {
    const k = ym(shift('month', `${now}-01`, -i));
    const e = sm.get(k) || { inc: 0, sp: 0 };
    const pk = ym(shift('month', `${k}-01`, -1));
    const a = hm.has(k) && hm.has(pk) ? hm.get(k).v - hm.get(pk).v : null;
    items.push({ label: monthLabel(`${k}-01`), title: `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}${k === now ? ', поки що' : ''}`, a, b: e.inc - e.sp, inc: e.inc, sp: e.sp });
  }
  const bc = q('[data-ch="cap-bars"]');
  bc.innerHTML = capBarsSvg(items, Math.max(280, bc.clientWidth));
}

// ---------- портфель ----------
// public.portfolio_overview(): угоди брокера з виписок, ціни щодня з публічного API котирувань, поповнення з гривнями з моно.
// Позиції рахуються тут методом середньої ціни: продаж зменшує вхід на середню ціну, комісії окремо.
// Кеш рахунку = поповнення + продажі − купівлі − комісії, а різниця з кешем виписки (дивіденди, бонуси
// без дат) додається з дати виписки. Усе в доларах, гривні лише для поповнень.
const usd = (v, exact = false) => `${v < 0 ? '−' : ''}$${(exact ? nf2 : nf0).format(exact ? Math.abs(v) : Math.round(Math.abs(v)))}`;
const usdS = (v, exact = false) => `${v > 0 ? '+' : ''}${usd(v, exact)}`;
const pctS = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${nf1.format(Math.abs(v * 100))}%`;
const gainCls = (v) => (v > 0.005 ? 'up' : v < -0.005 ? 'dn' : '');
const PF_KIND = { buy: 'Купівля', sell: 'Продаж', deposit: 'Поповнення', withdraw: 'Виведення', bonus: 'Бонус' };

async function loadPf() {
  if (S.pfLoading) return;
  S.pfLoading = true;
  S.pfErr = '';
  try {
    let data;
    if (MOCK) data = await fake('portfolio');
    else if (!LIVE('portfolio')) throw notYetErr('Інвестиції');
    else {
      const { data: d, error } = await sb.rpc('portfolio_overview');
      if (error) throw error;
      data = d;
    }
    S.pf = data;
  } catch (err) {
    S.pfErr = err.code === '42501' ? 'Немає доступу: увійди знову' : `Не вдалось завантажити портфель: ${err.message || err}`;
  } finally {
    S.pfLoading = false;
  }
  if (S.view === 'portfolio') render();
}

const pfCash = (t) => (t.k === 'deposit' ? +t.a : t.k === 'withdraw' ? -t.a : t.k === 'sell' ? +t.a - +t.f : t.k === 'buy' ? -t.a - +t.f : 0);

// остання ціна до дня включно (масив [[день, ціна]] за зростанням)
function closeAt(pts, day) {
  if (!pts?.length || pts[0][0] > day) return null;
  let lo = 0, hi = pts.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (pts[m][0] <= day) lo = m; else hi = m - 1; }
  return +pts[lo][1];
}

function pfModel() {
  const P = S.pf;
  const trades = (P.trades || []).slice().sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const prices = P.prices || {};
  const names = Object.fromEntries((P.securities || []).map((s) => [s.t, s]));
  const st = P.statement || {};
  const today = todayKey();
  const cashTo = (day) => trades.reduce((s, t) => (t.d <= day ? s + pfCash(t) : s), 0);
  const adj = st.date_end ? +st.cash - cashTo(st.date_end) : 0;
  const cashAt = (day) => cashTo(day) + (st.date_end && day >= st.date_end ? adj : 0);

  const pos = new Map();
  let fees = 0, realized = 0;
  for (const t of trades) {
    fees += +t.f || 0;
    if (!t.t) continue;
    let p = pos.get(t.t);
    if (!p) { p = { t: t.t, q: 0, cost: 0, buys: 0, first: t.d, realized: 0, fees: 0, trades: [] }; pos.set(t.t, p); }
    p.trades.push(t);
    p.fees += +t.f || 0;
    if (t.k === 'buy' || t.k === 'bonus') { p.q += +t.q; p.cost += +t.a; if (t.k === 'buy') p.buys++; }
    else if (t.k === 'sell') {
      const avg = p.q > 0 ? p.cost / p.q : 0;
      const r = +t.a - avg * +t.q;
      p.realized += r; realized += r;
      p.cost -= avg * +t.q; p.q -= +t.q;
      if (p.q < 1e-9) { p.q = 0; p.cost = 0; }
    }
  }
  const open = [], closed = [];
  for (const p of pos.values()) {
    const pts = prices[p.t] || [];
    p.name = names[p.t]?.name || p.t;
    p.kind = names[p.t]?.kind || 'stock';
    p.price = closeAt(pts, today);
    p.priceDay = pts.length ? pts[pts.length - 1][0] : null;
    const prevDay = pts.length > 1 ? pts[pts.length - 2] : null;
    p.prev = prevDay ? +prevDay[1] : null;
    p.avg = p.q > 0 ? p.cost / p.q : null;
    p.value = p.q * (p.price || 0);
    p.gain = p.value - p.cost;
    p.gainP = p.cost > 0 ? p.gain / p.cost : null;
    p.day = p.prev ? (p.price - p.prev) * p.q : 0;
    (p.q > 0 ? open : closed).push(p);
  }
  open.sort((a, b) => b.value - a.value);
  const stocks = open.reduce((s, p) => s + p.value, 0);
  const cost = open.reduce((s, p) => s + p.cost, 0);
  const cash = cashAt(today);
  const value = stocks + cash;
  const dep = trades.filter((t) => t.k === 'deposit');
  const invested = dep.reduce((s, t) => s + +t.a, 0) - trades.filter((t) => t.k === 'withdraw').reduce((s, t) => s + +t.a, 0);
  const investedEur = dep.reduce((s, t) => s + (+t.eur || 0), 0);
  const dayChange = open.reduce((s, p) => s + p.day, 0);

  // вартість рахунку на кінець кожного місяця з першого поповнення
  const valueAt = (day) => {
    let v = cashAt(day);
    const q = new Map();
    for (const t of trades) {
      if (t.d > day || !t.t) continue;
      q.set(t.t, (q.get(t.t) || 0) + (t.k === 'sell' ? -t.q : +t.q));
    }
    for (const [tk, n] of q) if (n > 1e-9) v += n * (closeAt(prices[tk], day) || 0);
    return v;
  };
  const months = [];
  if (trades.length) {
    let m = ym(trades[0].d);
    const now = ym(today);
    while (m <= now) {
      const end = m === now ? today : addDays(shift('month', `${m}-01`, 1), -1);
      const inv = trades.reduce((s, t) => (t.d <= end ? s + (t.k === 'deposit' ? +t.a : t.k === 'withdraw' ? -t.a : 0) : s), 0);
      months.push({ m, end, v: valueAt(end), inv, live: m === now });
      m = ym(shift('month', `${m}-01`, 1));
    }
    months.forEach((x, i) => {
      const pv = i ? months[i - 1] : { v: 0, inv: 0 };
      x.added = x.inv - pv.inv;
      x.gain = x.v - pv.v - x.added;
    });
  }

  // по днях торгів: зміна вартості мінус поповнення того ж проміжку, останні 60 днів
  const daily = [];
  if (trades.length) {
    const tds = [...new Set(Object.values(prices).flatMap((pts) => (pts || []).map((x) => x[0])))].filter((d) => d >= trades[0].d && d <= today).sort();
    const last = tds.slice(-61);
    let prev = null;
    for (const d of last) {
      const v = valueAt(d);
      if (prev) {
        const added = trades.reduce((sum, t) => (t.d > prev.d && t.d <= d ? sum + (t.k === 'deposit' ? +t.a : t.k === 'withdraw' ? -t.a : 0) : sum), 0);
        daily.push({ d, v, added, gain: v - prev.v - added });
      }
      prev = { d, v };
    }
  }

  // поповнення: гривні з моно проти курсу НБУ того дня
  const fund = (P.funding || []).map((f) => {
    const fair = f.uah != null ? +f.usd * +f.nbu_usd : null;
    // lossUsd: скільки доларів дали б ці гривні за курсом НБУ мінус ті, що дійшли
    return { ...f, fair, loss: f.uah != null ? +f.uah - fair : null, lossUsd: f.uah != null ? +f.uah / +f.nbu_usd - +f.usd : null,
      eff: f.uah != null ? +f.uah / +f.usd : null, cross: +f.nbu_eur / +f.nbu_usd };
  });
  return { trades, prices, st, open, closed, stocks, cost, cash, value, invested, investedEur, fees, realized, dayChange, months, daily, fund, adj };
}

// Вартість рахунку по місяцях лінією, вкладене пунктиром
function pfLineSvg(pts, w, h = 250) {
  const padL = 56, padR = 12, padT = 14, padB = 26;
  const pw = w - padL - padR, ph = h - padT - padB, base = padT + ph;
  const { max, ticks } = axis(Math.max(...pts.map((p) => Math.max(p.v, p.inv))));
  const x = (i) => padL + (pts.length > 1 ? (i / (pts.length - 1)) * pw : pw / 2);
  const y = (v) => padT + ph - (v / max) * ph;
  const path = (k) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ');
  const line = path('v');
  const every = Math.ceil(pts.length / Math.max(1, Math.floor(pw / 52)));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Вартість рахунку по місяцях">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${t >= 1000 ? `$${nf1.format(t / 1000)} тис.` : `$${nf0.format(t)}`}</text>`;
  s += `<path d="${line} L${x(pts.length - 1)},${base} L${x(0)},${base} Z" fill="var(--accent)" opacity=".1"/>
    <path d="${path('inv')}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 4"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const colW = pw / Math.max(1, pts.length - 1);
  pts.forEach((p, i) => {
    const tip = tipAt(`<b>${MONTHS[+p.m.slice(5, 7) - 1]} ${p.m.slice(0, 4)}${p.live ? ', зараз' : ''}</b>${tipRow('var(--accent)', 'Вартість', usd(p.v))}${tipRow('var(--muted)', 'Вкладено', usd(p.inv))}${tipRow('', 'Прибуток', `${usdS(p.v - p.inv)} (${p.inv > 0 ? pctS((p.v - p.inv) / p.inv) : '–'})`, true)}${tipRow('', 'Ринок за місяць', usdS(p.gain))}`);
    const last = i === pts.length - 1;
    s += `<g data-ti="${tip}"${hg(x(i), [[y(p.v), 'var(--accent)', usdC(p.v)], [y(p.inv), 'var(--muted)', usdC(p.inv)]])}><rect x="${x(i) - colW / 2}" y="${padT}" width="${colW}" height="${ph + padB}" fill="transparent"/>
      <circle cx="${x(i)}" cy="${y(p.v)}" r="${last ? 5 : 3.5}" fill="var(--accent)" stroke="${last ? 'var(--surface)' : 'var(--accent)'}" stroke-width="2"/>
      ${(i % every === 0 && pts.length - 1 - i >= every) || last ? `<text class="lab" x="${x(i)}" y="${h - 7}" text-anchor="middle">${esc(monthLabel(p.m + '-01'))}</text>` : ''}</g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${base}" y2="${base}"/>${xhG(padL, w - padR, padT, base)}</svg>`;
  return s;
}

// Ріст по місяцях без поповнень: стовпчики вгору і вниз від нуля
function pfBarsSvg(items, w, h = 220) {
  const padL = 56, padR = 6, padT = 10, padB = 26;
  const hi = Math.max(0, ...items.map((i) => i.gain)), lo = Math.min(0, ...items.map((i) => i.gain));
  const { max, ticks } = axis(hi - lo || 1);
  const step = ticks[1] || max;
  const lo2 = lo < 0 ? -Math.ceil(-lo / step) * step : 0;
  const span = Math.max(max, Math.ceil(hi / step) * step - lo2);
  const pw = w - padL - padR, ph = h - padT - padB;
  const y = (v) => padT + ph - ((v - lo2) / span) * ph;
  const zero = y(0);
  const gw = pw / Math.max(1, items.length);
  const bw = Math.max(4, Math.min(28, gw - 10));
  const every = Math.ceil(items.length / Math.max(1, Math.floor(pw / 46)));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Ріст рахунку ${items[0]?.m ? 'по місяцях' : 'по днях'} без поповнень">`;
  for (let t = lo2; t <= lo2 + span + step / 2; t += step) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${t < 0 ? '−' : ''}$${nf0.format(Math.abs(t))}</text>`;
  items.forEach((it, i) => {
    const cx = padL + gw * i + gw / 2, x0 = cx - bw / 2, v = it.gain;
    const prevV = it.v - it.gain - it.added;
    const head = it.m ? `${MONTHS[+it.m.slice(5, 7) - 1]} ${it.m.slice(0, 4)}${it.live ? ', поки що' : ''}` : fmtWdDay.format(dd(it.d));
    const tip = tipAt(`<b>${esc(head)}</b>${tipRow(v >= 0 ? 'var(--inc)' : 'var(--critical)', 'Ріст ринку', `${usdS(v, !it.m)}${prevV > 0 ? ` (${pctS(v / prevV)})` : ''}`)}${it.added ? tipRow('', 'Поповнив', usd(it.added)) : ''}${tipRow('', it.m ? 'Вартість на кінець' : 'Вартість на закритті', usd(it.v), true)}`);
    const fill = v >= 0 ? 'var(--inc)' : 'var(--critical)';
    const bar = Math.abs(y(v) - zero) < 0.5 ? '' : v >= 0 ? `<path class="m" fill="${fill}" d="${barPath(x0, y(v), bw, zero)}"/>` : `<rect class="m" x="${x0}" y="${zero}" width="${bw}" height="${y(v) - zero}" rx="2" fill="${fill}"/>`;
    s += `<g class="bar-g" data-ti="${tip}"${hg(cx, [[y(v), fill, usdS(Math.round(v))]])}><rect class="hit" x="${padL + gw * i}" y="${padT}" width="${gw}" height="${ph + padB}"/>${bar}
      ${(i % every === 0 && items.length - 1 - i >= every) || i === items.length - 1 ? `<text class="lab" x="${cx}" y="${h - 7}" text-anchor="middle">${esc(it.m ? monthLabel(it.m + '-01') : dayLabel(it.d))}</text>` : ''}</g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${zero}" y2="${zero}"/>${xhG(padL, w - padR, padT, padT + ph)}</svg>`;
  return s;
}

// мініграфік ціни з першої купівлі, пунктир = середня ціна купівлі
function pfSpark(p, pts) {
  const sl = (pts || []).filter((x) => x[0] >= p.first);
  if (sl.length < 2) return '';
  const w = 120, h = 34, vals = sl.map((x) => +x[1]).concat(p.avg || []);
  const lo = Math.min(...vals), hi = Math.max(...vals), sp = hi - lo || 1;
  const x = (i) => (i / (sl.length - 1)) * w, y = (v) => 2 + (h - 4) * (1 - (v - lo) / sp);
  const d = sl.map((pt, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(+pt[1]).toFixed(1)}`).join(' ');
  const col = p.gain >= 0 ? 'var(--inc)' : 'var(--critical)';
  return `<svg class="pf-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${p.avg ? `<line x1="0" x2="${w}" y1="${y(p.avg)}" y2="${y(p.avg)}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` : ''}<path d="${d}" fill="none" stroke="${col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}


// ---------- портфель: розподіл, ринок, доходність («як у Snowball: більше таблиць і графіків») ----------
// Країна й сектор тікера: Freedom їх не віддає. Новий тікер без запису тут піде в «Інше».
const PF_PROFILE = {
  SPYM: ['США', 'Широкий ринок'], SPLG: ['США', 'Широкий ринок'], VOO: ['США', 'Широкий ринок'], SPY: ['США', 'Широкий ринок'],
  QQQM: ['США', 'Технології'], QQQ: ['США', 'Технології'],
  GOOG: ['США', 'Інтернет'], GOOGL: ['США', 'Інтернет'], MSFT: ['США', 'Технології'], NVDA: ['США', 'Технології'],
  ADBE: ['США', 'Технології'], FIG: ['США', 'Технології'], WMT: ['США', 'Споживчі товари'], KYIV: ['Україна', 'Телеком'],
};
const PF_COLORS = ['var(--k1)', 'var(--k2)', 'var(--k3)', 'var(--k4)', 'var(--k7)', 'var(--k5)', 'var(--k6)', 'var(--k8)'];
const pctL = (a, b) => (b > 0 && a > 0 && a / b < 0.005 ? '<1%' : pct(a, b));
const usdC = (v) => (Math.abs(v) >= 1000 ? `$${nf1.format(v / 1000)} тис.` : `$${nf0.format(Math.round(v))}`);
const BENCH = [{ id: 'sp', name: 'S&P 500', t: ['SPYM', 'SPLG', 'VOO', 'SPY', 'IVV'] }, { id: 'nq', name: 'Nasdaq 100', t: ['QQQM', 'QQQ'] }];

// Доходність рахунку по місяцях без впливу поповнень: ріст ринку / (вартість на початку + поповнення),
// поповнення вважаються внесеними на початку місяця (зазвичай рахунок поповнюють на початку місяця).
function pfReturns(M) {
  let idx = 1;
  return M.months.map((x, i) => {
    const base = (i ? M.months[i - 1].v : 0) + x.added;
    const r = base > 0 ? x.gain / base : 0;
    idx *= 1 + r;
    return { ...x, r, idx };
  });
}
// Індекс ринку на ті самі кінці місяців, від ціни в день першої угоди (тоді ж стартує рахунок)
function pfBench(M, rets) {
  const startDay = M.trades[0]?.d || `${rets[0].m}-01`;
  return BENCH.map((b) => {
    const tk = b.t.find((t) => M.prices[t]?.length);
    if (!tk) return null;
    const pts = M.prices[tk];
    const first = pts.find((p) => p[0] >= startDay) || pts[0];
    const base = closeAt(pts, first[0]);
    return { ...b, tk, vals: rets.map((x) => { const c = closeAt(pts, x.end); return c && base ? c / base : null; }) };
  }).filter(Boolean);
}

// Лінії «рахунок проти ринку» у відсотках від старту
function pfCmpSvg(rets, bench, w, h = 250) {
  const padL = 48, padR = 12, padT = 14, padB = 26;
  const series = [{ name: 'Мій рахунок', color: 'var(--accent)', vals: rets.map((x) => x.idx), main: true }, ...bench.map((b, i) => ({ name: b.name, color: i ? 'var(--k4)' : 'var(--k2)', vals: b.vals }))];
  const all = series.flatMap((s) => s.vals.filter((v) => v != null).map((v) => v - 1)).concat(0);
  const lo0 = Math.min(...all), hi0 = Math.max(...all);
  const step = niceStep(Math.max(0.01, (hi0 - lo0) / 4));
  const lo = Math.floor(lo0 / step) * step, hi = Math.ceil(hi0 / step) * step || step;
  const pw = w - padL - padR, ph = h - padT - padB;
  const n = rets.length;
  const x = (i) => padL + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
  const y = (v) => padT + ph - ((v - lo) / (hi - lo || 1)) * ph;
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Рахунок проти ринку">`;
  for (let t = lo; t <= hi + step / 2; t += step) s += `<line class="${Math.abs(t) < 1e-9 ? 'base' : 'gl'}" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${t > 1e-9 ? '+' : t < -1e-9 ? '−' : ''}${nf0.format(Math.abs(t * 100))}%</text>`;
  for (const sr of series.slice().reverse()) {
    const d = sr.vals.map((v, i) => (v == null ? '' : `${i && sr.vals[i - 1] != null ? 'L' : 'M'}${x(i).toFixed(1)},${y(v - 1).toFixed(1)}`)).join(' ');
    s += `<path d="${d}" fill="none" stroke="${sr.color}" stroke-width="${sr.main ? 2.4 : 1.6}" ${sr.main ? '' : 'stroke-dasharray="5 4"'} stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  const every = Math.ceil(n / Math.max(1, Math.floor(pw / 52)));
  const colW = pw / Math.max(1, n - 1);
  rets.forEach((p, i) => {
    const tip = tipAt(`<b>${MONTHS[+p.m.slice(5, 7) - 1]} ${p.m.slice(0, 4)}${p.live ? ', зараз' : ''}</b>${series.map((sr) => tipRow(sr.color, sr.name, sr.vals[i] != null ? pctS(sr.vals[i] - 1) : '–')).join('')}`);
    const last = i === n - 1;
    s += `<g data-ti="${tip}"${hg(x(i), series.map((sr) => (sr.vals[i] != null ? [y(sr.vals[i] - 1), sr.color, pctS(sr.vals[i] - 1)] : null)))}><rect x="${x(i) - colW / 2}" y="${padT}" width="${colW}" height="${ph + padB}" fill="transparent"/>
      ${last ? series.map((sr) => (sr.vals[i] != null ? `<circle cx="${x(i)}" cy="${y(sr.vals[i] - 1)}" r="4" fill="${sr.color}" stroke="var(--surface)" stroke-width="2"/>` : '')).join('') : ''}
      ${(i % every === 0 && n - 1 - i >= every) || last ? `<text class="lab" x="${x(i)}" y="${h - 7}" text-anchor="middle">${esc(monthLabel(p.m + '-01'))}</text>` : ''}</g>`;
  });
  return `${s}${xhG(padL, w - padR, padT, padT + ph)}</svg>`;
}

// Теплова карта: площа = вартість позиції, колір = прибуток у відсотках (squarified)
function pfTreemap(items, W, H) {
  const tot = items.reduce((a, b) => a + b.value, 0);
  if (!tot) return '';
  const rects = [];
  const lay = (list, x, y, w, h) => {
    if (!list.length) return;
    const sum = list.reduce((a, b) => a + b.value, 0);
    if (list.length === 1) { rects.push({ ...list[0], x, y, w, h }); return; }
    const horiz = w >= h, side = horiz ? h : w;
    const area = (v) => (v / sum) * w * h;
    const worst = (row) => { const s = row.reduce((a, b) => a + area(b.value), 0); const mx = Math.max(...row.map((r) => area(r.value))), mn = Math.min(...row.map((r) => area(r.value))); return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn)); };
    let row = [list[0]], i = 1;
    while (i < list.length && worst([...row, list[i]]) <= worst(row)) { row.push(list[i]); i++; }
    const rs = row.reduce((a, b) => a + area(b.value), 0), thick = rs / side;
    let off = 0;
    for (const r of row) {
      const len = area(r.value) / thick;
      rects.push(horiz ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (horiz) lay(list.slice(i), x + thick, y, w - thick, h); else lay(list.slice(i), x, y + thick, w, h - thick);
  };
  lay(items.slice().sort((a, b) => b.value - a.value), 0, 0, W, H);
  return `<div class="pf-tm" style="height:${H}px">${rects.map((r) => {
    const g = r.gainP ?? 0, k = Math.min(1, Math.abs(g) / 0.35);
    const col = r.cash ? 'var(--surface-2)' : `color-mix(in srgb, ${g >= 0 ? 'var(--inc)' : 'var(--critical)'} ${Math.round(28 + k * 62)}%, var(--surface-2))`;
    // W і H у справжніх пікселях панелі: підпис лише туди, де влазить
    const tiny = r.w < 46 || r.h < 28, small = !tiny && (r.w < 96 || r.h < 70);
    const tip = tipAt(`<b>${esc(r.t)}${r.name && r.name !== r.t ? ` · ${esc(r.name)}` : ''}</b>${tipRow('', 'Вартість', usd(r.value, true))}${r.cash ? '' : tipRow('', 'Прибуток', `${usdS(r.gain, true)} (${pctS(g)})`)}${tipRow('', 'Частка', pct(r.value, tot))}`);
    return `<div class="pf-tc${small ? ' sm' : ''}${r.cash ? ' cash' : ''}" data-ti="${tip}" style="left:${(r.x / W) * 100}%;top:${(r.y / H) * 100}%;width:${(r.w / W) * 100}%;height:${(r.h / H) * 100}%;background:${col}">
      ${tiny ? '' : `<b>${esc(r.t)}</b>`}${small || tiny ? '' : `<span>${r.cash ? usd(r.value) : pctS(g)}</span><small>${usd(r.value)}</small>`}</div>`;
  }).join('')}</div>`;
}

// 100%-смуга з легендою: тип, країна, сектор
function pfStack(title, parts, total) {
  const list = [...parts.entries()].map(([name, v]) => ({ name, v })).filter((x) => x.v > 0.005).sort((a, b) => b.v - a.v);
  const colorOf2 = (i, name) => (name === 'Кеш' ? 'var(--k0)' : PF_COLORS[i % PF_COLORS.length]);
  return `<div class="pf-st"><div class="pf-sth">${esc(title)}</div>
    <div class="pf-stb">${list.map((x, i) => `<i data-ti="${tipAt(`<b>${esc(x.name)}</b>${tipRow(colorOf2(i, x.name), usd(x.v), pct(x.v, total))}`)}" style="width:${((x.v / total) * 100).toFixed(2)}%;background:${colorOf2(i, x.name)}"></i>`).join('')}</div>
    <div class="pf-stl">${list.map((x, i) => `<span><i style="background:${colorOf2(i, x.name)}"></i>${esc(x.name)} <b>${pctL(x.v, total)}</b></span>`).join('')}</div></div>`;
}

// Таблиця доходності: рік × місяць, колір клітинки за знаком і силою
function pfReturnsTable(rets) {
  const years = [...new Set(rets.map((x) => x.m.slice(0, 4)))];
  const cell = (r, live) => {
    if (r == null) return '<td class="e"></td>';
    const k = Math.min(1, Math.abs(r) / 0.08);
    const bg = `color-mix(in srgb, ${r >= 0 ? 'var(--inc)' : 'var(--critical)'} ${Math.round(10 + k * 55)}%, transparent)`;
    return `<td style="background:${bg}"${live ? ' class="live"' : ''}>${pctS(r)}</td>`;
  };
  const rows = years.map((yr) => {
    const ms = rets.filter((x) => x.m.startsWith(yr));
    const yearR = ms.reduce((a, x) => a * (1 + x.r), 1) - 1;
    const by = Object.fromEntries(ms.map((x) => [+x.m.slice(5, 7), x]));
    return `<tr><th>${yr}</th>${MON.map((_, i) => cell(by[i + 1]?.r, by[i + 1]?.live)).join('')}<td class="yr">${pctS(yearR)}</td></tr>`;
  }).join('');
  return `<div class="pf-rtw"><table class="pf-rt"><thead><tr><th></th>${MON.map((m) => `<th>${m}</th>`).join('')}<th>Рік</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function renderPortfolio() {
  const el = q('[data-pane="portfolio"]');
  if (!S.pf) {
    el.innerHTML = `<p class="empty">${S.pfErr ? esc(S.pfErr) : 'Рахую портфель…'}</p>`;
    if (!S.pfLoading && !S.pfErr) loadPf();
    return;
  }
  const M = pfModel();
  if (!M.trades.length) { el.innerHTML = '<p class="empty">Угод ще немає: закинь виписку брокера.</p>'; return; }
  const total = M.value - M.invested;
  const unreal = M.stocks - M.cost;
  const known = M.fund.filter((f) => f.uah != null);
  const fUah = known.reduce((s, f) => s + +f.uah, 0), fLoss = known.reduce((s, f) => s + f.loss, 0), fUsd = known.reduce((s, f) => s + +f.usd, 0);
  const fLossUsd = known.reduce((s, f) => s + f.lossUsd, 0);
  const unknown = M.fund.filter((f) => f.uah == null);
  const stDate = M.st.date_end ? fmtDayShort.format(dd(M.st.date_end)) : '';
  const priceDay = M.open.map((p) => p.priceDay).filter(Boolean).sort().pop();
  const usdNow = +S.pf.usd_now || 0;

  const D1 = M.daily[M.daily.length - 1];
  const sumLast = (n) => M.daily.slice(-n).reduce((s, x) => s + x.gain, 0);
  const upDays = M.daily.slice(-20).filter((x) => x.gain > 0).length;
  const dayKpi = D1 ? `<div class="kpi"><div class="kl">За день</div><div class="kv pf-g ${gainCls(D1.gain)}">${usdS(D1.gain, true)}</div>
      <div class="kd"><span class="pf-g ${gainCls(D1.gain)}">${D1.v - D1.gain - D1.added > 0 ? pctS(D1.gain / (D1.v - D1.gain - D1.added)) : ''}</span><span>${esc(fmtWdDay.format(dd(D1.d)))}, закриття</span></div>
      <div class="ks">7 днів торгів <b class="pf-g ${gainCls(sumLast(7))}">${usdS(sumLast(7))}</b> · 30 <b class="pf-g ${gainCls(sumLast(30))}">${usdS(sumLast(30))}</b> · у плюсі ${upDays} з ${Math.min(20, M.daily.length)}</div></div>` : '';
  const kpis = `<div class="mny-kpis${dayKpi ? ' k5' : ''}">
    ${dayKpi}
    <div class="kpi"><div class="kl"><span class="sw" style="background:var(--accent)"></span>Вартість рахунку</div><div class="kv">${usd(M.value)}</div>
      <div class="kd"><span>з першого поповнення ${esc(fmtDayShort.format(dd(M.trades[0].d)))}</span></div>
      <div class="ks">акції <b>${usd(M.stocks)}</b> · кеш <b>${usd(M.cash, true)}</b>${usdNow ? ` · ≈ ${nf0.format(Math.round(M.value * usdNow / 1000))} тис. ₴` : ''}</div></div>
    <div class="kpi"><div class="kl">Прибуток рахунку</div><div class="kv pf-g ${gainCls(total)}">${usdS(total)}</div>
      <div class="kd"><span class="pf-g ${gainCls(total)}">${M.invested > 0 ? pctS(total / M.invested) : ''}</span><span>до вкладених ${usd(M.invested)}</span></div>
      <div class="ks">${known.length ? `мінус поповнення <b class="pf-g ${gainCls(total - fLossUsd)}">${usdS(total - fLossUsd)}</b> · ` : ''}поповнив <b>€${nf0.format(Math.round(M.investedEur))}</b> → <b>${usd(M.invested)}</b></div></div>
    <div class="kpi"><div class="kl">Ріст позицій</div><div class="kv pf-g ${gainCls(unreal)}">${usdS(unreal)}</div>
      <div class="kd"><span class="pf-g ${gainCls(unreal)}">${M.cost > 0 ? pctS(unreal / M.cost) : ''}</span><span>до ціни входу ${usd(M.cost)}</span></div>
      <div class="ks">${[Math.abs(M.realized) >= 0.5 && `зафіксовано продажами <b>${usdS(M.realized)}</b>`, Math.abs(M.adj) >= 0.5 && `дивіденди й бонуси <b>${usdS(M.adj)}</b>`].filter(Boolean).join(' · ') || 'продажів і дивідендів ще не було'}</div></div>
    <div class="kpi"><div class="kl">Коштувало поповнення</div><div class="kv${fLossUsd > 0 ? ' neg' : ''}">${known.length ? `−${usd(fLossUsd)}` : '–'}</div>
      <div class="kd">${known.length ? `<span class="dchip bad">${nf1.format((fLoss / fUah) * 100)}%</span><span>від переказаних гривень · ${nf0.format(Math.round(fLoss))} ₴</span>` : '<span>немає гривень поповнень</span>'}</div>
      <div class="ks">комісії брокера <b>${usd(M.fees, true)}</b>${M.cost > 0 ? ` · ${nf1.format((M.fees / (M.cost + M.fees)) * 100)}% купівель` : ''}</div></div>
  </div>`;

  const rows = M.open.map((p) => {
    const w = M.stocks > 0 ? p.value / M.stocks : 0;
    return `<div class="pf-row">
      <div class="pf-n"><b>${esc(p.t)}</b><span>${esc(p.name)}${p.kind === 'etf' ? ' · фонд' : ''}</span></div>
      <div class="pf-q"><span class="pf-k">Кількість</span>${nf2.format(p.q).replace(/,00$/, '')} шт</div>
      <div class="pf-avg"><span class="pf-k">Сер. купівля</span>${usd(p.avg, true)}</div>
      <div class="pf-px"><span class="pf-k">Ціна зараз</span>${p.price != null ? usd(p.price, true) : '–'}</div>
      <div class="pf-in"><span class="pf-k">Вхід</span>${usd(p.cost, true)}</div>
      <div class="pf-v"><span class="pf-k">Вартість</span><b>${usd(p.value, true)}</b></div>
      <div class="pf-gain pf-g ${gainCls(p.gain)}"><span class="pf-k">Прибуток</span><b>${usdS(p.gain, true)}</b><small>${p.gainP != null ? pctS(p.gainP) : ''}</small></div>
      <div class="pf-sp">${pfSpark(p, M.prices[p.t])}</div>
      <div class="pf-w"><span class="pf-wb"><i style="width:${(w * 100).toFixed(1)}%"></i></span><span>${pct(p.value, M.stocks)} портфеля · ${p.buys} ${plural(p.buys, 'купівля', 'купівлі', 'купівель')} з ${esc(fmtDayShort.format(dd(p.first)))} ${p.first.slice(0, 4)}</span></div>
    </div>`;
  }).join('');
  const closedHtml = M.closed.length ? `<p class="mny-note">Продано: ${M.closed.map((p) => `${esc(p.t)} ${usdS(p.realized, true)}${p.trades.some((t) => t.k === 'bonus') ? ' (акція прийшла бонусом)' : ''}`).join(' · ')}.</p>` : '';

  const fundRows = M.fund.map((f) => `<div class="pf-f">
      <div class="d">${esc(fmtDayShort.format(dd(f.d)))} ${f.d.slice(0, 4)}</div>
      <div class="m">€${nf2.format(+f.eur)} → ${usd(+f.usd, true)}</div>
      <div class="u">${f.uah != null ? `${nf0.format(+f.uah)} ₴` : '<span class="muted">звідки, невідомо</span>'}</div>
      <div class="r">${f.uah != null ? `${nf2.format(f.eff)} ₴/$ <small>НБУ ${nf2.format(+f.nbu_usd)}</small>` : ''}</div>
      <div class="l">${f.uah != null ? `<b class="pf-g dn">−${usd(f.lossUsd, true)}</b><small>${nf1.format((f.loss / +f.uah) * 100)}% · ${nf0.format(Math.round(f.loss))} ₴</small>` : ''}</div>
    </div>`).join('');
  const fundHtml = `<div class="pf-fund">${fundRows}
      ${known.length ? `<div class="pf-f tot"><div class="d">Разом</div><div class="m">${usd(fUsd, true)}</div><div class="u">${nf0.format(fUah)} ₴</div><div class="r">${nf2.format(fUah / fUsd)} ₴/$</div><div class="l"><b class="pf-g dn">−${usd(fLossUsd, true)}</b><small>${nf1.format((fLoss / fUah) * 100)}% · ${nf0.format(Math.round(fLoss))} ₴</small></div></div>` : ''}
    </div>
    <p class="mny-note">Втрата = скільки доларів дали б ці гривні за курсом НБУ того дня мінус долари, що дійшли до рахунку (у гривнях дрібно). Відсоток рахується від переказаних гривень, а не від доходу чи портфеля. Обмін євро на долари у Freedom майже по ринку (відхилення від крос-курсу НБУ до 0,5%), тож майже вся втрата на шляху гривня → євро.${unknown.length ? ` Для ${unknown.map((f) => fmtDayShort.format(dd(f.d))).join(' і ')} переказу з моно того дня немає: скажи боту, звідки ці гроші, і вони теж порахуються.` : ''} Пари знайдено за датою й сумою, перевір їх.</p>`;

  const trades = M.trades.slice().reverse().map((t) => `<div class="pf-t">
      <div class="d">${+t.d.slice(8, 10)} ${MON[+t.d.slice(5, 7) - 1]} ${t.d.slice(2, 4)}</div>
      <div class="k">${PF_KIND[t.k] || t.k}${t.t ? ` <b>${esc(t.t)}</b>` : ''}</div>
      <div class="q">${t.k === 'deposit' || t.k === 'withdraw' ? `€${nf2.format(+t.eur || 0)} за курсом ${String(+t.fx || 0).replace('.', ',')}` : `${nf2.format(+t.q).replace(/,00$/, '')} × ${usd(+t.p, true)}`}</div>
      <div class="a">${t.k === 'bonus' ? '$0' : `${t.k === 'buy' ? '−' : '+'}${usd(+t.a, true).replace('−', '')}`}${+t.f ? `<small>комісія ${usd(+t.f, true)}</small>` : ''}</div>
    </div>`).join('');

  // розподіл за позиціями (+ кеш), структура, внесок у прибуток
  const alloc = M.open.map((p, i) => ({ id: p.t, name: p.t, v: p.value, color: PF_COLORS[i % PF_COLORS.length], p }));
  if (M.cash > 0.5) alloc.push({ id: '_cash', name: 'Кеш', v: M.cash, color: 'var(--k0)' });
  const allocList = alloc.map((a) => `<div class="crow pf-al" data-cid="${esc(a.id)}">
      <span class="sw" style="background:${a.color}"></span>
      <span class="cn"><b>${esc(a.name)}</b><small>${a.p ? esc(a.p.name) : 'вільні долари'}</small></span>
      <span class="cv">${usd(a.v)}</span>
      <span class="cs">${pctL(a.v, M.value)}</span>
      ${a.p ? `<span class="cdl ${a.p.gain >= 0 ? 'good' : 'bad'}">${a.p.gainP != null ? pctS(a.p.gainP) : ''}</span>` : '<span></span>'}
    </div>`).join('');
  const byType = new Map(), byCountry = new Map(), bySector = new Map();
  const add = (m, k, v) => m.set(k, (m.get(k) || 0) + v);
  for (const p of M.open) {
    const pr = PF_PROFILE[p.t] || ['Інше', 'Інше'];
    add(byType, p.kind === 'etf' ? 'Фонди (ETF)' : 'Акції', p.value);
    add(byCountry, pr[0], p.value);
    add(bySector, pr[1], p.value);
  }
  if (M.cash > 0.5) { add(byType, 'Кеш', M.cash); add(byCountry, 'Кеш', M.cash); add(bySector, 'Кеш', M.cash); }
  const top1 = M.open[0], top2 = M.open.slice(0, 2).reduce((a, p) => a + p.value, 0);
  const contrib = [...M.open, ...M.closed].map((p) => ({ t: p.t, v: (p.q > 0 ? p.gain : 0) + p.realized, open: p.q > 0 })).filter((x) => Math.abs(x.v) >= 0.5).sort((a, b) => b.v - a.v);
  const cMax = Math.max(1, ...contrib.map((x) => Math.abs(x.v)));
  const contribHtml = `<div class="pf-cb">${contrib.map((x) => `<div class="pf-cr" data-ti="${tipAt(`<b>${esc(x.t)}</b>${tipRow('', x.open ? 'Прибуток позиції' : 'Зафіксовано продажем', usdS(x.v, true))}`)}">
      <span class="t">${esc(x.t)}${x.open ? '' : '<small> продано</small>'}</span>
      <span class="b"><i class="${x.v >= 0 ? 'up' : 'dn'}" style="width:${((Math.abs(x.v) / cMax) * 50).toFixed(1)}%"></i></span>
      <span class="v pf-g ${gainCls(x.v)}">${usdS(x.v)}</span></div>`).join('')}</div>`;
  const rets = M.months.length > 1 ? pfReturns(M) : [];
  const bench = rets.length ? pfBench(M, rets) : [];
  const last = rets[rets.length - 1];
  const cmpNote = last ? `Мій рахунок <b class="pf-g ${gainCls(last.idx - 1)}">${pctS(last.idx - 1)}</b>${bench.map((b) => { const v = b.vals[b.vals.length - 1]; return v != null ? ` · ${esc(b.name)} <b>${pctS(v - 1)}</b>` : ''; }).join('')} з ${esc(monthLabel(rets[0].m + '-01'))}. Рахується без впливу поповнень, як у брокерів (зважено за часом).` : '';
  const tmItems = [...M.open.map((p) => ({ t: p.t, name: p.name, value: p.value, gain: p.gain, gainP: p.gainP })), ...(M.cash > 0.5 ? [{ t: 'Кеш', value: M.cash, cash: true }] : [])];

  el.innerHTML = `${kpis}
    <div class="mny-grid">
      <section class="pnl w-cats"><div class="ph"><h3>Розподіл</h3><span class="meta">частка кожної позиції в рахунку</span></div>
        <div class="cat-wrap">${donut(alloc.map(({ id, name, v, color }) => ({ id, name, v, color })), M.value, { v: usdC(M.value), l: 'рахунок' }, (v) => usd(v), usdC)}<div class="clist">${allocList}</div></div></section>
      <section class="pnl w-inc"><div class="ph"><h3>Структура</h3></div>
        ${pfStack('Тип', byType, M.value)}${pfStack('Країна', byCountry, M.value)}${pfStack('Сектор', bySector, M.value)}
        <div class="pf-conc">${top1 ? `<span>Найбільша позиція <b>${esc(top1.t)} ${pct(top1.value, M.value)}</b></span>` : ''}${M.open.length > 1 ? `<span>Дві найбільші <b>${pct(top2, M.value)}</b></span>` : ''}<span>Позицій <b>${M.open.length}</b></span></div></section>
      <section class="pnl w-trend"><div class="ph"><h3>Позиції</h3><span class="meta">ціни на ${priceDay ? esc(fmtDayShort.format(dd(priceDay))) : '–'} · пунктир = середня ціна купівлі</span></div>
        <div class="pf-rows"><div class="pf-row pf-head"><div class="pf-n">Позиція</div><div class="pf-q">Кількість</div><div class="pf-avg">Сер. купівля</div><div class="pf-px">Ціна</div><div class="pf-in">Вхід</div><div class="pf-v">Вартість</div><div class="pf-gain">Прибуток</div><div class="pf-sp">З першої купівлі</div></div>${rows}
          <div class="pf-row pf-cash"><div class="pf-n"><b>Кеш</b><span>вільні долари на рахунку</span></div><div class="pf-v"><span class="pf-k">Вартість</span><b>${usd(M.cash, true)}</b></div></div></div>
        ${closedHtml}</section>
      <section class="pnl w-big"><div class="ph"><h3>Теплова карта</h3><span class="meta">площа = вартість, колір = прибуток</span></div><div data-ch="pf-tm"></div></section>
      <section class="pnl w-big"><div class="ph"><h3>Хто приніс прибуток</h3><span class="meta">у доларах, разом із продажами</span></div>${contribHtml}</section>
      ${rets.length ? `<section class="pnl w-trend"><div class="ph"><h3>Рахунок проти ринку</h3><span class="meta">зміна від старту, без поповнень</span></div>
        <div class="legend"><span><i style="background:var(--accent)"></i>Мій рахунок</span>${bench.map((b, i) => `<span><i style="background:${i ? 'var(--k4)' : 'var(--k2)'}"></i>${esc(b.name)} (${esc(b.tk)}, пунктир)</span>`).join('')}</div>
        <div class="mchart" data-ch="pf-cmp"></div><p class="mny-note">${cmpNote}</p></section>` : ''}
      <section class="pnl w-trend"><div class="ph"><h3>Рахунок по місяцях</h3><span class="meta">кінець місяця</span></div>
        <div class="legend"><span><i style="background:var(--accent)"></i>Вартість рахунку</span><span><i style="background:var(--muted)"></i>Вкладено (пунктир)</span></div>
        <div class="mchart" data-ch="pf-line"></div></section>
      ${rets.length ? `<section class="pnl w-trend"><div class="ph"><h3>Доходність по місяцях</h3><span class="meta">у відсотках, без поповнень</span></div>${pfReturnsTable(rets)}</section>` : ''}
      <section class="pnl w-trend"><div class="ph"><h3>Ріст у доларах без поповнень</h3><div class="seg" role="group" aria-label="Крок">${[['day', 'По днях'], ['month', 'По місяцях']].map(([k, l]) => `<button type="button" data-pfgran="${k}" class="${S.pfGran === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <p class="mny-note">${S.pfGran === 'day' ? `Останні ${M.daily.length} днів торгів: зміна вартості на закритті мінус гроші, які доклав.` : 'Кінець місяця: зміна вартості мінус гроші, які доклав.'}</p>
        <div class="mchart" data-ch="pf-bars"></div></section>
      <section class="pnl w-cats"><div class="ph"><h3>Скільки коштувало поповнення</h3><span class="meta">у доларах проти курсу НБУ</span></div>${fundHtml}</section>
      <section class="pnl w-inc"><div class="ph"><h3>Угоди</h3><span class="meta">${M.trades.length} з виписки на ${esc(stDate)}</span></div><div class="pf-trades">${trades}</div></section>
    </div>`;

  const ln = q('[data-ch="pf-line"]');
  ln.innerHTML = M.months.length > 1 ? pfLineSvg(M.months, Math.max(280, ln.clientWidth)) : '<p class="empty">Історія з\'явиться з другого місяця.</p>';
  const bc = q('[data-ch="pf-bars"]');
  bc.innerHTML = pfBarsSvg(S.pfGran === 'day' && M.daily.length > 1 ? M.daily : M.months, Math.max(280, bc.clientWidth));
  const tm = q('[data-ch="pf-tm"]');
  const tw = Math.max(260, tm.clientWidth);
  tm.innerHTML = pfTreemap(tmItems, tw, Math.round(tw < 500 ? tw * 0.85 : Math.min(400, tw * 0.6)));
  const cc = q('[data-ch="pf-cmp"]');
  if (cc) cc.innerHTML = pfCmpSvg(rets, bench, Math.max(280, cc.clientWidth));
}

// ---------- бюджет ----------
// public.budget_status(місяць): конверти, межа «половина чистого доходу», податки окремо від витрат (6% доходу
// і ЄСВ знімаються з доходу одразу, відкладене рахується від решти), великі операції з підтвердженням кнопкою
// в боті, ціль накопичення з банок моно. Усе в гривнях: бюджет живе в гривнях, долари лише поруч для цілі.
const MONTHS_GEN = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const BUD_GROUPS = [
  ['fixed', 'Обов\'язкові', 'платяться так чи інакше'],
  ['variable', 'Змінні', 'з них рахується «можна сьогодні»'],
  ['reserve', 'Резерв', 'нерегулярне: техніка, ремонт, ветеринар'],
];
// з цієї дати бот питає кнопками про великі операції (app_config.budget_confirm_from)
const BUD_ASK_FROM = '2026-10-27';
const JAR_ANSWERS = { return: 'поверну', goal: 'на ціль', need: 'було треба' };
const uah = (v) => `${v < 0 ? '−' : ''}${nf0.format(Math.round(Math.abs(v)))} ₴`;
const uahC = (v) => { const a = Math.abs(v), sg = v < 0 ? '−' : ''; return a >= 1e3 ? `${sg}${nf0.format(Math.round(a / 1e3))} тис.` : `${sg}${nf0.format(Math.round(a))}`; };
const curMonth = () => todayKey().slice(0, 8) + '01';

// гортати можна рік назад (видно, як жилось би за бюджетом) і вперед до останнього запланованого місяця
function budRange() {
  const cur = curMonth();
  if (MOCK) return [cur, cur];
  const months = [...S.bud.values()].find((b) => b.months)?.months || [];
  const last = months.length ? String(months[months.length - 1]).slice(0, 10) : cur;
  return [shift('month', cur, -11), last > cur ? last : cur];
}
// демо: вигаданий місяць завжди поточний
function mockBudget(d) {
  const t = todayKey(), m = curMonth(), days = lastDay(+t.slice(0, 4), +t.slice(5, 7)), left = days - +t.slice(8, 10) + 1;
  return { ...d, month: m, budget_month: m, own: true, today: t, days, days_left: left, per_day: Math.round(d.var_left / left), months: [m] };
}
async function loadBud(m = S.budMonth) {
  if (S.budLoading) return;
  S.budLoading = true;
  S.budErr = '';
  try {
    let data;
    if (MOCK) data = mockBudget(await fake('budget'));
    else if (!LIVE('budget')) throw notYetErr('Бюджет');
    else {
      const { data: d, error } = await sb.rpc('budget_status', { p_month: m });
      if (error) throw error;
      data = d;
    }
    S.bud.set(m, data);
  } catch (err) {
    S.budErr = err.code === '42501' ? 'Немає доступу: увійди знову' : `Не вдалось порахувати бюджет: ${err.message || err}`;
  } finally {
    S.budLoading = false;
  }
  if (S.view === 'budget' || S.view === 'flow') render();
}

function budHistSvg(items, line, w, h = 230) {
  const padL = 56, padR = 6, padT = 14, padB = 26;
  const { max, ticks } = axis(Math.max(line, ...items.map((i) => i.sp)));
  const pw = w - padL - padR, ph = h - padT - padB, base = padT + ph;
  const gw = pw / Math.max(1, items.length), bw = Math.max(4, Math.min(28, gw - 10));
  const y = (v) => padT + ph - (Math.max(0, v) / max) * ph;
  const every = Math.ceil(items.length / Math.max(1, Math.floor(pw / 46)));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Витрати по місяцях проти межі">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${y(t)}" y2="${y(t)}"/><text x="${padL - 8}" y="${y(t) + 4}" text-anchor="end">${uahC(t)}</text>`;
  items.forEach((it, i) => {
    const x = padL + gw * i + (gw - bw) / 2;
    const tip = tipAt(`<b>${esc(it.title)}</b>${tipRow(it.sp > line ? 'var(--critical)' : 'var(--sp)', 'Витрати без податків', uah(it.sp))}${tipRow('', 'Дохід', uah(it.inc))}${tipRow('', it.sp <= line ? 'Нижче межі на' : 'Вище межі на', uah(Math.abs(line - it.sp)), true)}`);
    s += `<g class="bar-g${it.sel ? ' sel' : ''}"${it.pick ? ` data-act="budpick" data-id="${it.key}"` : ''} data-ti="${tip}"${hg(x + bw / 2, [[y(it.sp), it.sp > line ? 'var(--critical)' : 'var(--sp)', uahC(it.sp)]])}>
      <rect class="hit" x="${padL + gw * i}" y="${padT}" width="${gw}" height="${ph + padB}"/>
      <path class="m" fill="${it.sp > line ? 'var(--critical)' : 'var(--sp)'}" d="${barPath(x, y(it.sp), bw, base)}"/>
      ${(i % every === 0 && items.length - 1 - i >= every) || i === items.length - 1 || it.sel ? `<text class="lab" x="${x + bw / 2}" y="${h - 7}" text-anchor="middle">${esc(it.label)}</text>` : ''}
    </g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${base}" y2="${base}"/>
    <line class="rl" x1="${padL}" x2="${w - padR}" y1="${y(line)}" y2="${y(line)}"/>
    <text class="rlt" x="${w - padR}" y="${y(line) - 6}" text-anchor="end">межа ${uahC(line)}</text>${xhG(padL, w - padR, padT, base)}</svg>`;
  return s;
}

function goalPanel(B) {
  const G = B.goal || {}, g = G.goal;
  if (!g) return '';
  const rate = +G.usd_rate || 41.5, saved = +G.saved_usd || 0, target = +g.usd || 0;
  const cur = curMonth(), start = g.from > cur ? g.from : cur, endM = String(g.by).slice(0, 8) + '01';
  let n = 0;
  for (let m = start; m < endM; m = shift('month', m, 1)) n++;
  const need = Math.max(0, target - saved) / Math.max(1, n);
  const thisM = B.month === cur && +B.income > 0 ? Math.max(0, +B.saved) / rate : null;
  const jars = (G.jars || []).filter((j) => +j.balance > 0 || /ціль|машин/i.test(j.title));
  const hasGoalJar = (G.jars || []).some((j) => /ціль|машин/i.test(j.title));
  const ev = (B.jar_events || []).map((j) => `<div class="lrow"><div class="n"><span>З банки «${esc(j.title)}»</span></div><div class="a">${uah(Math.abs(+j.amount))}</div>
    <div class="s">${esc(fmtStamp.format(new Date(j.at)))}</div><div class="s2">${j.answer ? esc(JAR_ANSWERS[j.answer] || j.answer) : 'без відповіді'}</div></div>`).join('');
  return `<section class="pnl"><div class="ph"><h3>Ціль: ${esc(g.title)}</h3><span class="meta">до ${esc(fmtDayFull.format(dd(String(g.by).slice(0, 10))))}</span></div>
    <div class="bgoal"><b>$${nf0.format(saved)}</b><span> з $${nf0.format(target)}</span></div>
    <div class="bbar big"><i style="width:${target > 0 ? Math.min(100, (saved / target) * 100).toFixed(1) : 0}%;background:var(--inc)"></i></div>
    <p class="mny-note">${n > 0 ? `Лишилось ${n} ${plural(n, 'місяць', 'місяці', 'місяців')}: треба по <b>$${nf0.format(Math.ceil(need / 10) * 10)}</b> на місяць${` (≈ ${uahC(need * rate)} ₴)`}.` : 'Строк настав.'}${thisM != null ? ` Цього місяця поки відкладено ≈ $${nf0.format(thisM)}.` : ''}</p>
    ${g.note ? `<p class="mny-note bud-sub">${esc(g.note)}</p>` : ''}
    ${jars.length ? `<div class="lrows bud-jars">${jars.map((j) => `<div class="lrow"><div class="n"><span>Банка «${esc(j.title)}»</span></div><div class="a">${uah(+j.uah)}</div><div class="s"></div><div class="s2">$${nf0.format(+j.usd)}</div></div>`).join('')}</div>` : ''}
    ${hasGoalJar ? '' : '<p class="mny-note cap-hint">Створи в monobank банку «Машина» і відкладай туди в день зарплати. Тоді прогрес рахуватиметься сам, а бот питатиме щоразу, коли з неї знімаєш.</p>'}
    ${ev ? `<h4 class="bud-h4">Зняття з банок цього місяця</h4><div class="lrows">${ev}</div>` : ''}
  </section>`;
}

function formulaPanel(B) {
  const net = (v, tax) => v - tax;
  const fut = B.today < B.month;
  const pNet = net(+B.income_plan, +B.tax_reserve_plan), aNet = net(+B.income, +B.tax_reserve);
  const row = (name, plan, fact, cls = '') => `<tr class="${cls}"><th>${name}</th><td>${plan}</td><td>${fut ? '–' : fact}</td></tr>`;
  return `<section class="pnl"><details class="bfxd"><summary><h3>Як рахується місяць</h3><span class="meta">план і факт</span></summary>
    <table class="bfx"><thead><tr><th></th><th>План</th><th>Факт</th></tr></thead><tbody>
      ${row('Дохід', uah(+B.income_plan), uah(+B.income))}
      ${row(`Податки ${nf0.format(+B.tax_rate * 100)}% і ЄСВ`, `−${uah(+B.tax_reserve_plan)}`, `−${uah(+B.tax_reserve)}`, 'tax')}
      ${row('Чистий дохід', uah(pNet), uah(aNet), 'sum')}
      ${row('Витрати', `≤ ${uah(+B.red_line)}`, uah(+B.spent))}
      ${row('Відкладено', `≥ ${uah(+B.save_target)}`, uah(+B.saved), 'sum')}
    </tbody></table>
    <p class="mny-note bud-sub">Податки не витрата: це гроші держави, що пройшли через рахунок. Вони знімаються з доходу одразу, а за рік їх видно в «Огляді». Ліміт конвертів ${uah(+B.limit)}, межа «половина» ${uah(+B.red_line)}: між ними запас ${uah(+B.red_line - +B.limit)}.</p>
  </details></section>`;
}

// Конверт рядком таблиці: іконка, назва, тонка смуга з рискою
// темпу місяця, витрачено з ліміту і скільки лишилось. На телефоні смуга йде під назвою на всю ширину.
const ENV_ICON = { rent: 'home', utility: 'home', subs: 'repeat', charity: 'heart', installments: 'card', groceries: 'cart',
  eating: 'food', home: 'home', health: 'health', car: 'car', hobby: 'mountain', gifts: 'gift', clothes: 'shirt', travel: 'plane',
  other: 'dots', reserve: 'monitor' };
function envRow(e, pace) {
  const lim = +e.limit || 0, sp = +e.spent || 0, over = sp > lim + 0.5;
  const fill = lim > 0 ? Math.min(100, (sp / lim) * 100) : sp > 0 ? 100 : 0;
  const ahead = !over && pace != null && lim > 0 && sp / lim > pace + 0.1;
  const cls = over ? 'bad' : ahead ? 'warn' : '';
  const color = over ? 'var(--critical)' : ahead ? 'var(--serious)' : 'var(--sp)';
  const ik = ENV_ICON[e.key] || (e.cats?.[0] ? iconKey(e.cats[0]) : 'dots');
  const sub = [+e.today > 0 ? `сьогодні ${uah(+e.today)}` : '', e.median != null ? `зазвичай ${uahC(+e.median)}` : ''].filter(Boolean).join(' · ');
  return `<div class="erow ${cls}"${e.note ? ` title="${esc(e.note)}"` : ''}>
    <span class="cic s" style="--c:${color}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON_SVG[ik] || ICON_SVG.dots}</svg></span>
    <div class="en"><b>${esc(e.title)}</b>${sub ? `<small>${sub}</small>` : ''}</div>
    <div class="eb"><span class="bbar"><i style="width:${fill.toFixed(1)}%;background:${color}"></i>${pace != null ? `<u style="left:${(pace * 100).toFixed(1)}%"></u>` : ''}</span></div>
    <div class="es">${uahC(sp)} <small>з ${uahC(lim)}</small></div>
    <div class="el">${over ? `+${uah(sp - lim)}` : uah(lim - sp)}<small>${over ? 'понад ліміт' : ahead ? 'швидше за темп' : 'лишилось'}</small></div>
  </div>`;
}

// Смуга місяця: чистий дохід (без податків) і на що він іде. Витрачено групами конвертів, ще заплановано
// в конвертах штрихом, решта відкладається; риска = межа «половина».
function monthBar(B, net, fut) {
  const env = B.envelopes || [];
  const sum = (k) => env.filter((e) => e.kind === k).reduce((a, e) => a + (+e.spent || 0), 0);
  const parts = [['fixed', 'Обов\'язкові', 'var(--k1)'], ['variable', 'Змінні', 'var(--sp)'], ['reserve', 'Резерв', 'var(--k4)']]
    .map(([k, t, c]) => ({ k, t, c, v: sum(k) }));
  const envSp = parts.reduce((a, x) => a + x.v, 0);
  const other = Math.max(0, +B.spent - envSp);
  if (other > 0.5) parts.push({ k: 'other', t: 'Поза конвертами', c: OTHER, v: other });
  const spent = +B.spent, limit = +B.limit;
  const planned = fut ? limit : Math.max(0, limit - Math.min(spent, limit));
  const scale = Math.max(net, spent + planned, +B.red_line, 1);
  const free = Math.max(0, net - spent - planned);
  const over = Math.max(0, spent + planned - net);
  const w = (v) => `${((v / scale) * 100).toFixed(2)}%`;
  const seg = (v, c, t, cls = '') => (v > 0.5 ? `<i class="${cls}" style="width:${w(v)};${c ? `background:${c}` : ''}" data-ti="${tipAt(`<b>${esc(t)}</b>${tipRow(c || '', uah(v), pct(v, net))}`)}"></i>` : '');
  const bar = parts.map((x) => seg(x.v, x.c, x.t)).join('') + seg(planned, '', fut ? 'Заплановано в конвертах' : 'Ще заплановано в конвертах', 'plan') + seg(free, 'var(--inc)', fut ? 'Відкладеться, якщо вкластись у конверти' : 'Відкладеться, якщо вкластись у конверти', 'free');
  const red = +B.red_line > 0 ? `<u class="red" style="left:${w(+B.red_line)}"><span>межа «половина» ${uahC(+B.red_line)}</span></u>` : '';
  const netMark = net > 0 && net < scale ? `<u class="net" style="left:${w(net)}"><span>чистий дохід</span></u>` : '';
  const legend = [...parts.filter((x) => x.v > 0.5).map((x) => `<span><i style="background:${x.c}"></i>${esc(x.t)} <b>${uahC(x.v)}</b></span>`),
    planned > 0.5 ? `<span><i class="plan"></i>Заплановано <b>${uahC(planned)}</b></span>` : '',
    free > 0.5 ? `<span><i style="background:var(--inc)"></i>Відкладеться <b>${uahC(free)}</b></span>` : '',
    over > 0.5 ? `<span class="bad"><i style="background:var(--critical)"></i>Не вистачає доходу <b>${uahC(over)}</b></span>` : ''].filter(Boolean).join('');
  return `<div class="mbar"><div class="mtrack">${bar}</div>${red}${netMark}</div><div class="legend mleg">${legend}</div>`;
}

// ---------- майбутні витрати ----------
// public.planned_overview(): planned_expenses (великі витрати поза бюджетом місяця), подушка зараз (готівка $ і банки
// на кшталт «Долари») і до коли триває повернення позики (loan.repay_until). pool: cushion = з подушки, month = з бюджету
// того місяця, goal = з грошей на ціль, undecided = ще не вирішено. kind: out витрата, in надходження в пул, fee накладні (комісії, курс).
// Нова витрата: кнопка «Додати» (planned_add) або бот за правилом life_rules money.planned.
const POOLS = { cushion: 'З подушки', month: 'З бюджету місяця', goal: 'З грошей на ціль', undecided: 'Ще не вирішено' };
const PKINDS = { out: 'Витрата', in: 'Надходження', fee: 'Накладні' };
async function loadPlan() {
  if (S.planLoading) return;
  S.planLoading = true;
  S.planErr = '';
  try {
    let data;
    if (MOCK) data = structuredClone(await fake('planned'));
    else if (!LIVE('budget')) throw notYetErr('Майбутні витрати');
    else {
      const { data: d, error } = await sb.rpc('planned_overview');
      if (error) throw error;
      data = d;
    }
    S.plan = data;
  } catch (err) {
    S.planErr = err.code === '42501' ? 'Немає доступу: увійди знову' : `Не вдалось завантажити майбутні витрати: ${err.message || err}`;
  } finally {
    S.planLoading = false;
  }
  if (S.view === 'budget') render();
}
const planUsdRate = () => +S.plan?.cushion?.usd_rate || 41.5;
const planToUsd = (it, v = +it.amount) => (it.currency === 'USD' ? v : it.currency === 'EUR' ? v * (+S.plan?.cushion?.eur_rate || 48) / planUsdRate() : v / planUsdRate());
const planAmt = (it, v = +it.amount) => (it.currency === 'UAH' ? uah(v) : `${CCY_SIGN[it.currency]}${nf0.format(v)}`);
const usdR = (v) => `${v < 0 ? '−' : ''}$${nf0.format(Math.round(Math.abs(v)))}`;
const planMonth = (it) => String(it.due_on || it.due_month || '').slice(0, 7);
const planMonthName = (k) => (k ? `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}` : 'Без дати');
const planDay = (d) => `${+String(d).slice(8, 10)} ${MON[+String(d).slice(5, 7) - 1]}`;
function planIcon(it) {
  if (it.kind === 'out' && it.category_id) return catIcon(it.category_id, it.pool === 'cushion' ? 'var(--k3)' : 'var(--k5)');
  const c = it.kind === 'in' ? 'var(--good-text)' : 'var(--ink-3)';
  return `<span class="cic" style="--c:${c}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON_SVG[it.kind === 'in' ? 'cash' : 'coins'] || ICON_SVG.cash}</svg></span>`;
}
function planRow(it, compact = false) {
  const sign = it.kind === 'in' ? '+' : '−';
  const note = String(it.note || '').split(/(?<=\.)\s/)[0];
  const cand = (it.candidates || []).length;
  const fact = it.status === 'done' && it.actual != null && +it.actual !== +it.amount;
  return `<div class="pl-it click" data-act="plan" data-id="${it.id}">
    ${planIcon(it)}
    <div class="pl-t"><span>${esc(it.title)}</span><small>${compact ? esc(POOLS[it.pool] || '') : esc(note)}</small></div>
    <div class="pl-a ${it.kind}"><b>${sign}${planAmt(it, fact ? +it.actual : +it.amount)}</b>${it.currency !== 'USD' ? `<small>≈ ${usdR(planToUsd(it, fact ? +it.actual : +it.amount))}</small>` : ''}</div>
    ${compact ? '' : `<div class="pl-p">${it.status === 'done' ? `<span class="bst ok">✓ ${it.done_on ? planDay(it.done_on) : 'відбулось'}${fact ? `, план ${planAmt(it)}` : ''}</span>` : it.status === 'cancelled' ? '<span class="bst">скасовано</span>' : `<span>${esc(POOLS[it.pool] || '')}${it.approx ? ' · дата приблизна' : ''}</span>${cand ? '<span class="bst warn">схоже, вже оплачено</span>' : ''}`}</div>`}
  </div>`;
}
function renderFuture(el, tabs) {
  const P = S.plan;
  if (!P) {
    el.innerHTML = `${tabs}${S.planErr ? `<p class="empty">${esc(S.planErr)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>'}`;
    if (!S.planLoading && !S.planErr) loadPlan();
    return;
  }
  const items = P.items || [];
  const open = items.filter((i) => i.status === 'planned');
  const closed = items.filter((i) => i.status !== 'planned');
  const C = P.cushion || {}, have = +C.usd || 0, rate = planUsdRate();
  const cush = open.filter((i) => i.pool === 'cushion');
  const sumU = (xs) => xs.reduce((a, i) => a + planToUsd(i), 0);
  const cIn = cush.filter((i) => i.kind === 'in'), cOut = cush.filter((i) => i.kind === 'out'), cFee = cush.filter((i) => i.kind === 'fee');
  const vin = sumU(cIn), vout = sumU(cOut), vfee = sumU(cFee);
  const left = have + vin - vout - vfee;
  const repay = P.loan?.repay_until ? String(P.loan.repay_until) : '';
  const parts = (C.parts || []).map((p) => (p.ccy === 'USD'
    ? `${esc(String(p.t).replace(/\s*\$$/, ''))} $${nf0.format(+p.amt)}${p.as_of ? ` (на ${planDay(p.as_of)})` : ''}`
    : `банка «${esc(p.t)}» ${uah(+p.amt)} ≈ $${nf0.format(+p.uah / rate)}`)).join(' + ');
  const names = (xs) => xs.map((i) => `${esc(i.title)} ${planAmt(i)}`).join(', ');
  const tot = Math.max(1, have + vin, vout + vfee);
  const seg = (v, cls, t) => (v > 0.5 ? `<i class="${cls}" style="width:${(v / tot * 100).toFixed(2)}%" title="${esc(t)}"></i>` : '');
  const verdict = left < 0 ? `Подушки бракує ${usdR(-left)}`
    : repay ? `Решта лежить до ${MONTHS_GEN[+repay.slice(5, 7) - 1]} ${repay.slice(0, 4)}: запас на час, коли зарплата йде на повернення позики`
    : 'Решта лишається запасом';
  const hero = `<section class="pnl pl-hero">
    <div class="pl-main"><div class="kl">Подушка після запланованого</div>
      <div class="bh-v${left < 0 ? ' neg' : ''}">≈ ${usdR(left)}</div>
      <div class="bh-s">≈ ${uah(left * rate)} · зараз ${usdR(have)}</div>
      <div class="bh-verdict ${left < 0 ? 'bad' : 'good'}">${esc(verdict)}</div></div>
    <div class="pl-side">
      <div class="pl-sum"><span>Є зараз</span><b>${usdR(have)}</b><small>${parts || 'готівки й банки «Долари» не знайшов'}</small></div>
      ${cIn.length ? `<div class="pl-sum"><span>Прийде</span><b class="inc">+${usdR(vin)}</b><small>${names(cIn)}</small></div>` : ''}
      <div class="pl-sum"><span>Заплановано</span><b>−${usdR(vout + vfee)}</b><small>${cOut.length || cFee.length ? names([...cOut, ...cFee]) : 'нічого'}</small></div>
      <div class="pl-bar" role="img" aria-label="Подушка: лишиться ${usdR(left)}, піде ${usdR(vout + vfee)}">${seg(Math.max(0, left), 'l', `Лишиться ${usdR(left)}`)}${seg(vout, 'o', `Витрати ${usdR(vout)}`)}${seg(vfee, 'f', `Накладні ${usdR(vfee)}`)}</div>
      <div class="legend"><span><i class="pl-lg l"></i>Лишиться</span><span><i class="pl-lg o"></i>Витрати</span>${vfee ? '<span><i class="pl-lg f"></i>Накладні</span>' : ''}</div>
    </div>
  </section>`;

  // стрічка: майбутні по місяцях (усі пули), підсумок місяця в доларах
  const byM = new Map();
  for (const it of open) { const k = planMonth(it); if (!byM.has(k)) byM.set(k, []); byM.get(k).push(it); }
  const months = [...byM.keys()].sort((a, b) => (a || '9999').localeCompare(b || '9999'));
  const timeline = months.map((k) => {
    const xs = byM.get(k);
    const net = xs.reduce((a, i) => a + (i.kind === 'in' ? 1 : -1) * planToUsd(i), 0);
    return `<div class="pl-m"><div class="pl-mh"><b>${esc(planMonthName(k))}</b><span>${net < 0 ? '−' : '+'}${usdR(Math.abs(net))}</span></div>${xs.map((i) => planRow(i)).join('')}</div>`;
  }).join('');

  // звідки гроші: пули з відкритими витратами
  const pools = Object.keys(POOLS).map((p) => {
    const xs = open.filter((i) => i.pool === p && i.kind !== 'in');
    if (!xs.length) return '';
    return `<div class="pl-pool"><span>${esc(POOLS[p])}</span><b>${usdR(sumU(xs))}</b><small>${xs.length} ${plural(xs.length, 'запис', 'записи', 'записів')}</small></div>`;
  }).join('');

  el.innerHTML = `${tabs}${hero}
    <div class="mny-grid">
      <section class="pnl w-cats"><div class="ph"><h3>Що попереду</h3><button type="button" class="go" data-act="planadd">Додати</button></div>
        ${timeline || '<p class="empty">Нічого не заплановано.</p>'}
        <p class="mny-note bud-sub">Тап відкриває запис: змінити суму чи місяць, позначити «Відбулось» або скасувати. Боту можна написати «заплануй … на березень з подушки» чи «Буковель обійшовся в 1 300».</p></section>
      <div class="w-inc bud-side">
        <section class="pnl"><div class="ph"><h3>Звідки гроші</h3></div>${pools || '<p class="empty">–</p>'}
          <p class="mny-note bud-sub">Подушка (готівка доларами і банка «Долари») не входить у бюджет місяця, тож ці витрати не з'їдають конверти. Банки під конверти на це не беремо.</p></section>
        ${closed.length ? `<section class="pnl"><div class="ph"><h3>Вже було</h3><span class="meta">${closed.length}</span></div>${closed.map((i) => planRow(i)).join('')}</section>` : ''}
      </div>
    </div>`;
}
// панель на вкладці «Місяць»: що цього місяця йде поза конвертами
function planMonthPanel(m) {
  if (!S.plan) { if (!S.planLoading && !S.planErr) loadPlan(); return ''; }
  const k = m.slice(0, 7);
  const xs = (S.plan.items || []).filter((i) => i.status !== 'cancelled' && planMonth(i) === k);
  if (!xs.length) return '';
  return `<section class="pnl"><div class="ph"><h3>Поза бюджетом цього місяця</h3><button type="button" class="go" data-act="budtab" data-id="future">Усі майбутні</button></div>
    ${xs.map((i) => planRow(i, true)).join('')}
    <p class="mny-note bud-sub">Великі витрати з подушки й інших пулів. У конверти й межу «половина» не входять.</p></section>`;
}
async function planSave(id, patch) {
  if (MOCK) {
    const items = S.plan.items;
    if (id) Object.assign(items.find((i) => String(i.id) === String(id)), patch, patch.status === 'done' ? { done_on: todayKey() } : {});
    else items.push({ id: Date.now(), status: 'planned', candidates: [], ...patch });
    return;
  }
  const { error } = id ? await sb.rpc('planned_set', { p_id: +id, p: patch }) : await sb.rpc('planned_add', { p: patch });
  if (error) throw error;
  S.plan = null;
  await loadPlan();
}
function openPlan(id) {
  const it = id ? (S.plan?.items || []).find((i) => String(i.id) === String(id)) : null;
  if (id && !it) return;
  const v = it || { title: '', amount: '', currency: 'UAH', kind: 'out', pool: 'cushion', approx: true, due_month: shift('month', curMonth(), 1), note: '', status: 'planned' };
  const opt = (o, cur) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const cands = (it?.candidates || []).map((c) => `<button type="button" class="btn ghost pl-cand" data-cand="${esc(c.id)}" data-uah="${+c.uah}">${esc(planDay(c.d))} · ${uah(+c.uah)} · ${esc(c.merchant || catName(c.cat) || 'операція')}</button>`).join('');
  const st = v.status;
  dlg.innerHTML = `<form method="dialog" class="mny-edit">
    <h3>${it ? esc(it.title) : 'Нова майбутня витрата'}</h3>
    <label>Що<input data-e="title" maxlength="120" value="${esc(v.title)}" placeholder="Новий рік у Буковелі"></label>
    <div class="pl-2"><label>Сума<input data-e="amount" type="number" inputmode="decimal" min="1" step="1" value="${v.amount === '' ? '' : +(st === 'done' && v.actual != null ? v.actual : v.amount)}"></label>
      <label>Валюта<select data-e="currency">${opt({ UAH: '₴ гривні', USD: '$ долари', EUR: '€ євро' }, v.currency)}</select></label></div>
    <div class="pl-2"><label>Місяць<input data-e="month" type="month" value="${esc(String(v.due_month || '').slice(0, 7))}"></label>
      <label>Що це<select data-e="kind">${opt(PKINDS, v.kind)}</select></label></div>
    <label>Звідки гроші<select data-e="pool">${opt(POOLS, v.pool)}</select></label>
    <label class="chk"><input type="checkbox" data-e="approx"${v.approx ? ' checked' : ''}> Дата приблизна</label>
    <label>Нотатка<textarea data-e="note" maxlength="1000">${esc(v.note || '')}</textarea></label>
    ${cands ? `<div class="pl-cands"><b>Схоже на операцію в банку</b><span class="muted small">Тап позначить витрату оплаченою цією операцією.</span>${cands}</div>` : ''}
    <p class="msg" data-e="msg"></p>
    <div class="acts">
      ${it && st === 'planned' ? '<button type="button" class="btn ghost reset" data-e="cancel">Скасувати витрату</button>' : ''}
      ${it && st !== 'planned' ? '<button type="button" class="btn ghost reset" data-e="back">Повернути в план</button>' : ''}
      <button type="button" class="btn ghost" data-e="close">Закрити</button>
      ${it && st === 'planned' ? '<button type="button" class="btn ghost" data-e="done">Відбулось</button>' : ''}
      <button type="submit" class="btn primary">${it ? 'Зберегти' : 'Додати'}</button>
    </div>
  </form>`;
  const e = (k) => dlg.querySelector(`[data-e="${k}"]`);
  dlg.showModal();
  const fields = () => {
    const mon = e('month').value;
    return { title: e('title').value.trim(), amount: +e('amount').value, currency: e('currency').value, kind: e('kind').value,
      pool: e('pool').value, approx: e('approx').checked, due_month: mon ? `${mon}-01` : null, note: e('note').value.trim() };
  };
  const send = async (patch) => {
    if (patch.title === '' || (patch.amount != null && !(patch.amount > 0))) { e('msg').textContent = 'Потрібні назва і сума.'; e('msg').classList.add('error'); return; }
    e('msg').textContent = 'Зберігаю…';
    e('msg').classList.remove('error');
    dlg.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    try {
      await planSave(it?.id, patch);
      dlg.close();
      render();
    } catch (err) {
      e('msg').textContent = `Не вдалось: ${err.message || err}`;
      e('msg').classList.add('error');
      dlg.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    }
  };
  e('close').addEventListener('click', () => dlg.close());
  dlg.querySelector('form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const f = fields();
    // у закритому записі сума = скільки вийшло насправді
    if (it && st === 'done') { const { amount, ...rest } = f; send({ ...rest, actual: amount }); } else send(f);
  });
  e('done')?.addEventListener('click', () => { const f = fields(); send({ ...f, amount: it.amount, status: 'done', actual: f.amount }); });
  e('cancel')?.addEventListener('click', () => send({ status: 'cancelled' }));
  e('back')?.addEventListener('click', () => send({ status: 'planned', actual: null, tx_id: null }));
  dlg.querySelectorAll('[data-cand]').forEach((b) => b.addEventListener('click', () => {
    const u = +b.dataset.uah;
    const actual = it.currency === 'UAH' ? u : it.currency === 'USD' ? Math.round(u / planUsdRate()) : Math.round(u / (+S.plan?.cushion?.eur_rate || 48));
    send({ status: 'done', tx_id: b.dataset.cand, actual });
  }));
}

function renderBudget() {
  const el = q('[data-pane="budget"]');
  // дві вкладки всередині: бюджет місяця і майбутні великі витрати (подушка й інші пули)
  const tabs = `<div class="seg bud-tabs" role="group" aria-label="Що показати">${[['month', 'Місяць'], ['future', 'Майбутні витрати']].map(([k, l]) => `<button type="button" data-act="budtab" data-id="${k}" class="${S.budTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (S.budTab === 'future') { renderFuture(el, tabs); return; }
  const B = S.bud.get(S.budMonth);
  const [lo, hi] = budRange(), cur = curMonth(), m = S.budMonth;
  // стрілки парою перед назвою місяця: назва міняє довжину, а стрілки лишаються на місці
  const nav = `<div class="mny-pnav bud-nav">
    <span class="navpair"><button type="button" data-nav="-1" aria-label="Попередній місяць"${m <= lo ? ' disabled' : ''}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" data-nav="1" aria-label="Наступний місяць"${m >= hi ? ' disabled' : ''}><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></span>
    <h2 data-act="budtoday" title="До поточного місяця">${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}</h2>
    ${m !== cur ? '<button type="button" class="go" data-act="budtoday">До поточного</button>' : ''}
  </div>`;
  if (!B) {
    el.innerHTML = `${tabs}${nav}<p class="empty">${S.budErr ? esc(S.budErr) : 'Рахую бюджет…'}</p>`;
    if (!S.budLoading && !S.budErr) loadBud();
    return;
  }
  if (B.empty) { el.innerHTML = `${tabs}${nav}<p class="empty">Бюджету ще немає.</p>`; return; }

  const past = B.today > String(B.month).slice(0, 8) + pad(B.days), fut = B.today < B.month;
  const live = !past && !fut;
  const env = B.envelopes || [];
  const pace = live ? (B.days - B.days_left + 1) / B.days : null;
  const hasInc = +B.income > 0;
  // поточний місяць: доки зарплати не прийшли, факт менший за план, тож беремо більше з двох (кешбек 390 ₴ не робить місяць мінусовим)
  const netPlan = +B.income_plan - +B.tax_reserve_plan, netFact = +B.income - +B.tax_reserve;
  const useFact = past ? hasInc : live && hasInc && netFact >= netPlan;
  const net = useFact ? netFact : netPlan;
  const rate = +(B.goal?.usd_rate) || 41.5;
  const bm = String(B.budget_month).slice(0, 10);
  const banner = !B.own ? `<p class="mny-note bud-banner">${bm > B.month ? `Бюджет діє з ${MONTHS_GEN[+bm.slice(5, 7) - 1]}` : 'Окремого бюджету на цей місяць немає'}: показую цей місяць проти плану ${MONTHS_GEN[+bm.slice(5, 7) - 1]}, щоб було видно, як вийшло б.</p>` : '';

  // головне число: сьогодні, в минулому місяці підсумок, у майбутньому план
  const saved = +B.saved, target = +B.save_target;
  const verdict = fut ? 'План на місяць'
    : +B.spent > +B.red_line ? `Вище межі «половина» на ${uah(+B.spent - +B.red_line)}`
    : live ? `До межі «половина» ще ${uah(+B.red_line - +B.spent)}`
    : saved >= target ? 'Місяць у межах, ціль відкладеного є' : 'Місяць у межах, але відкладено менше цілі';
  const vcls = !fut && +B.spent > +B.red_line ? 'bad' : !fut && (live || saved >= target) ? 'good' : '';
  const hero = `<section class="pnl bud-hero">
    <div class="bh-main">
      ${live ? `<div class="kl">Можна сьогодні</div><div class="bh-v${+B.per_day < 0 ? ' neg' : ''}">${uah(+B.per_day || 0)}</div>
        <div class="bh-s">ще ${B.days_left} ${plural(B.days_left, 'день', 'дні', 'днів')} · у змінних конвертах ${uah(+B.var_left)}</div>`
      : `<div class="kl">${fut ? 'Ліміт конвертів' : 'Витрачено за місяць'}</div><div class="bh-v">${uah(fut ? +B.limit : +B.spent)}</div>
        <div class="bh-s">${fut ? `${env.length} ${plural(env.length, 'конверт', 'конверти', 'конвертів')}` : `з ${uah(+B.limit)} ліміту конвертів`}</div>`}
      <div class="bh-verdict ${vcls}">${esc(verdict)}</div>
    </div>
    <div class="bh-bar">
      <div class="bh-head"><b>${useFact ? 'Чистий дохід' : 'Чистий дохід за планом'} ${uah(net)}</b><span>дохід ${uah(useFact ? +B.income : +B.income_plan)} мінус податки ${uah(useFact ? +B.tax_reserve : +B.tax_reserve_plan)}</span></div>
      ${monthBar(B, net, fut)}
    </div>
    <div class="bh-stats">
      <div><span>Витрачено</span><b>${uah(+B.spent)}</b><small>${pct(+B.spent, +B.limit)} ліміту</small></div>
      <div><span>Відкладено</span><b class="${saved < 0 && !live ? 'neg' : ''}">${fut ? '–' : uah(saved)}</b><small>${live ? 'поки · ' : ''}ціль ${uahC(target)} · ≈ $${nf0.format(Math.max(0, saved) / rate)}</small></div>
      <div><span>Податки</span><b>${uah(fut ? +B.tax_reserve_plan : +B.tax_reserve)}</b><small>${nf0.format(+B.tax_rate * 100)}% і ЄСВ, не витрата</small></div>
    </div>
  </section>`;

  const groups = BUD_GROUPS.map(([kind, title, sub]) => {
    const es = env.filter((e) => e.kind === kind);
    if (!es.length) return '';
    const lim = es.reduce((a, e) => a + +e.limit, 0), sp = es.reduce((a, e) => a + +e.spent, 0);
    return `<div class="egrp"><div class="egh"><b>${title}</b><span>${sub}</span><em>${uah(sp)} з ${uah(lim)}</em></div>
      ${es.slice().sort((a, b) => (+b.spent > +b.limit) - (+a.spent > +a.limit) || +b.limit - +a.limit).map((e) => envRow(e, kind === 'variable' ? pace : null)).join('')}</div>`;
  }).join('');

  // що потребує уваги: конверти понад ліміт і операції без відповіді
  const envTitle = Object.fromEntries(env.map((e) => [e.key, e.title]));
  const overs = env.filter((e) => +e.spent > +e.limit + 0.5);
  // повернення й куплене-повернуте не чекають кнопки: бот про них не питає
  const big = (B.big || []).filter((o) => S.byId.get(o.id)?.vflow !== 'refunded').slice().sort((a, b) => (a.confirmed ? 1 : 0) - (b.confirmed ? 1 : 0) || Math.abs(+b.amount_uah) - Math.abs(+a.amount_uah));
  const bigHtml = big.map((o) => {
    const t = S.byId.get(o.id), a = +o.amount_uah;
    const what = t ? whatOf(t) : '';
    return `<div class="bop${t ? ' click' : ''}"${t ? ` data-act="edit" data-id="${esc(o.id)}"` : ''}>
      <div class="bd">${+String(o.tx_date).slice(8, 10)} ${MON[+String(o.tx_date).slice(5, 7) - 1]}</div>
      <div class="bt"><span>${esc(what || o.merchant || o.category || 'Без назви')}</span><small>${what && o.merchant ? `${esc(o.merchant)} · ` : ''}${esc(o.category || '')}${envTitle[o.env] ? ` · ${esc(envTitle[o.env])}` : ''}</small></div>
      <div class="bam">${a < 0 ? '<small>повернення</small> ' : ''}${uah(Math.abs(a))}</div>
      <div class="bc">${o.confirmed ? '<span class="bst ok">✓ ясно</span>' : what && t?.note ? '<span class="bst ok">✓ пояснено</span>' : String(o.tx_date) < BUD_ASK_FROM ? '<span class="bst">до старту бота</span>' : '<span class="bst warn">чекає кнопки</span>'}</div>
    </div>`;
  }).join('');
  const T = B.trust || {};
  const alerts = overs.length ? `<div class="balerts">${overs.map((e) => `<span class="bst bad">${esc(e.title)}: понад на ${uah(+e.spent - +e.limit)}</span>`).join('')}</div>` : '';

  el.innerHTML = `${tabs}${nav}${banner}${hero}
    <div class="mny-grid">
      <section class="pnl w-cats"><div class="ph"><h3>Конверти</h3><span class="meta">${pace != null ? `риска: минуло ${Math.round(pace * 100)}% місяця` : fut ? 'план місяця' : 'підсумок місяця'}</span></div>
        <div class="etable">${groups}</div></section>
      <div class="w-inc bud-side">
        <section class="pnl"><div class="ph"><h3>Великі операції</h3><span class="meta">${T.share != null ? `ясно ${T.share}% витрат` : ''}${T.open ? ` · ${T.open} без відповіді на ${uah(+T.open_uah)}` : ''}</span></div>
          ${alerts}${bigHtml ? `<div class="bops">${bigHtml}</div>` : '<p class="empty">Операцій від 3 000 ₴ цього місяця немає.</p>'}
          <p class="mny-note bud-sub">Від 3 000 ₴ бот питає кнопками: моя, сім'я, транзит, борг, робоче. Поки немає відповіді, операція рахується особистою витратою. Тап відкриває правку.</p></section>
        ${planMonthPanel(m)}
        ${goalPanel(B)}
      </div>
      <section class="pnl w-cats"><div class="ph"><h3>Місяці проти межі</h3><span class="meta">витрати без податків</span></div>
        <div class="legend"><span><i style="background:var(--sp)"></i>Нижче межі</span><span><i style="background:var(--critical)"></i>Вище межі</span><span><i class="dash"></i>Межа «половина»</span></div>
        <div class="mchart" data-ch="bud-hist"></div></section>
      <div class="w-inc bud-side">${formulaPanel(B)}</div>
    </div>`;

  const hc = q('[data-ch="bud-hist"]');
  const items = (B.history || []).map((h) => {
    const k = String(h.month).slice(0, 8) + '01';
    return { key: k, label: monthLabel(k), title: `${MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}${k === cur ? ', поки що' : ''}`, sp: +h.spent || 0, inc: +h.income || 0, sel: k === m, pick: k >= lo && k <= hi };
  }).filter((i) => i.key <= cur);
  hc.classList.toggle('has-sel', items.some((i) => i.sel));
  hc.innerHTML = items.length ? budHistSvg(items, +B.red_line, Math.max(280, hc.clientWidth)) : '<p class="empty">Історії ще немає.</p>';
}

// ---------- маркетплейси ----------
// Усе за весь час, без періоду й обліку. public.marketplace_overview() віддає сирі чеки й списання банку, а що з них
// рахувати грошима, вирішує mode маркетплейсу: receipts = лише чеки (кабінет Rozetka повний з 2025, а банк ділить
// оплату по продавцях і розстрочках), charges = лише банк (у AliExpress чек старого обліку на кожен товар, а оплата одна на
// кошик), hybrid = банк плюс чеки без пари в банку (накладений платіж, розстрочка). Новий маркетплейс = рядок тут і
// гілка в public.marketplace_of().
const MARKETS = {
  rozetka: { name: 'Rozetka', c: 'var(--k3)', mode: 'receipts' },
  prom: { name: 'Prom.ua', c: 'var(--k7)', mode: 'hybrid' },
  aliexpress: { name: 'AliExpress', c: 'var(--k2)', mode: 'charges' },
  temu: { name: 'Temu', c: 'var(--k4)', mode: 'hybrid' },
  olx: { name: 'OLX', c: 'var(--k1)', mode: 'hybrid' },
  allo: { name: 'Allo', c: 'var(--k8)', mode: 'hybrid' },
  monomarket: { name: 'Monomarket', c: 'var(--k5)', mode: 'hybrid' },
};
const mpName = (k) => MARKETS[k]?.name || k;
const mpColor = (k) => MARKETS[k]?.c || OTHER;
// Перша літера на кольорі майданчика. Свій логотип: PNG 64×64 у money/logos/<ключ>.png (ключ з MARKETS),
// він ляже поверх літери; без файлу картинка зникає (data-drop). Логотипів брендів стартер не везе.
const mpLogo = (k, cls = '') => `<span class="mp-logo mp-logo-l ${cls}" style="background:${mpColor(k)}">${esc(mpName(k).slice(0, 1))}` +
  `${/^[a-z0-9_-]{1,40}$/.test(String(k)) ? `<img src="/money/logos/${k}.png" alt="" loading="lazy" decoding="async" data-drop>` : ''}</span>`;
// позики, транзит і перекази між своїми не покупки
const MP_SKIP_FLOW = new Set(['loan', 'transit', 'internal']);
const MP_FEE = /^(delivery fee|other|order items|доставка)$/i;
// Групи товарів за назвою (українською й англійською, бо AliExpress пише англійською). Порядок важливий: перша
// група, що впізнала назву, забирає товар. Новий частий товар без групи → дописати слово сюди.
const MP_GROUPS = [
  ['pets', 'Для улюбленця', /кот|кіш|собак|тварин|кігтеточ|дряпк|комір|kotiv|кліщ|переноск/i],
  ['maker', '3D-друк', /3d|філамент|\bpla\b|bambu|ptfe/i],
  ['coffee', 'Кава', /кава|кави|кофе|coffee|дріп/i],
  ['food', 'Їжа й снеки', /їdlo|джерки|сироп|макарон|суп\b|гречк|полент|пюре|картопл|гаспачо|спец|глутамат|ваніл|рисовий папір|шоколад|peanut|кленов/i],
  ['household', 'Побутова хімія й папір', /туалетний папір|рушник паперов|persil|прання|silan|ополіскувач|серветки/i],
  ['hygiene', 'Догляд і гігієна', /зубн|toothbrush|іригатор|interdental|шампун|shampoo|глина для|беруші|бритв|oneblade|oral|hygiene|toothpick|soap|підсвічування дзеркала/i],
  ['clothes', 'Одяг і взуття', /шкарпет|носки|футболк|капці|тапочк|шапк|кепк|фуражк|socks|\bcap\b/i],
  ['outdoor', 'Спорт, похід і вело', /сквош|теніс|dunlop|рукавиці спорт|боксу|бігу|bicycle|велосип|camping|кемпінг|туристич|гермомішок|naturehike|tent|purifier|filter|ліхтарик|ніж-брелок|opinel|каністр|пальник|газов|gas refill|edc|ретрактор|co2|riderace|cxwxc|гетри|шеврон|pouch|fishing|saddle|замок для|самокат/i],
  ['phone', 'Телефон, фото й аксесуари', /iphone|захисне скло|phone|tripod|camera|quick release|ray-ban|ремін|garmin|frameless|mi band/i],
  ['cables', 'Зарядки й кабелі', /кабел|cable|зарядн|charger|power bank|умб|перехідник|адаптер|розгалуж|четверник|power strip|акумулятор|батарейк|\busb|displayport|hdmi|\bplug\b/i],
  ['appliances', 'Побутова техніка', /кухонна машина|блендер|соковиж|пароочис|відпарюв|очищувач|холодильник|пилосос|ваги|електропростир|підігрів/i],
  ['tech', 'Техніка й гаджети', /маршрут|роутер|router|навушник|проєктор|лампоч|aqara|рація|\bmic\b|dji|карта пам|світч|switch/i],
  ['home', 'Дім і порядок', /контейнер|ємність|банка скляна|маслянка|лопатка|форми|органайзер|organ|гачок|кріплення|прищіпк|світильник|нічник|вакуумн|ящик|стяжк|ролик|підставка|термосумк|силікагель|hygrometer|tape|самоклеюч|клей|ніж канцелярськ|маркер|storage|sewing|адгез|підшипник|мастило/i],
  ['gifts', 'Подарунки, книги й інше', /сертифікат|євв|книг/i],
];
// те, що закінчується: для них «Купую знову» підказує, коли пора замовляти
const MP_USED_UP = new Set(['coffee', 'food', 'household', 'hygiene', 'maker', 'pets']);
const MP_GROUP = Object.fromEntries([...MP_GROUPS.map(([k, n]) => [k, { n }]), ['other', { n: 'Інше' }]]);
const mpGroupOf = (name) => MP_GROUPS.find(([, , re]) => re.test(name))?.[0] || 'other';
// той самий товар у різних замовленнях: перші п'ять слів без розмірів і розділових знаків
const mpItemKey = (n) => String(n).toLowerCase().replace(/[^a-zа-яіїєґ0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ');
const PAY_KIND = [['parts', 'Частинами', /частинами|розстроч/i], ['cod', 'При отриманні', /отриманн|наложен|накладен/i], ['seller', 'На рахунок продавця', /рахунок продавця/i], ['card', 'Карткою, Apple чи Google Pay', /pay|картк|visa|master/i]];

async function loadMp() {
  if (S.mpLoading) return;
  S.mpLoading = true;
  S.mpErr = '';
  try {
    let data;
    if (MOCK) data = await fake('marketplaces');
    else if (!LIVE('purchases')) throw notYetErr('Маркетплейси');
    else {
      const { data: d, error } = await sb.rpc('marketplace_overview');
      if (error) throw error;
      data = d;
    }
    S.mp = mpModel(data);
  } catch (err) {
    S.mpErr = err.code === '42501' ? 'Немає доступу: увійди знову' : `Не вдалось завантажити маркетплейси: ${err.message || err}`;
  } finally {
    S.mpLoading = false;
  }
  if (S.view === 'shop' && S.shopCat === 'market') render();
}

function mpModel(D) {
  const dayOf = (at) => fmtDayKey.format(new Date(at));
  const recs = (D.receipts || []).filter((r) => MARKETS[r.mp] && !MP_SKIP_FLOW.has(r.flow)).map((r) => {
    const d = dayOf(r.at);
    const raw = (r.items || []).filter((x) => x && x.name);
    const sum = raw.reduce((s, x) => s + (+x.price || 0), 0);
    const goods = r.total != null ? +r.total - (+r.delivery || 0) : sum;
    // ціни в чеку бувають у доларах (AliExpress) чи за одиницю: зводимо до гривень суми чека
    const k = sum > 0 && goods > 0 && Math.abs(goods / sum - 1) > 0.1 ? goods / sum : 1;
    const items = raw.filter((x) => !MP_FEE.test(String(x.name).trim()))
      .map((x) => ({ n: String(x.name).trim(), q: +x.qty || 1, uah: (+x.price || 0) * k, d, mp: r.mp, store: r.store }));
    return { ...r, d, items, total: r.total == null ? null : +r.total, used: false };
  });
  const orders = [];
  const charge = (c) => ({ id: c.id, d: c.d, mp: c.mp, uah: +c.uah, items: [], note: c.note, m: c.m, flow: c.flow, src: 'bank', store: null, pay: null });
  const own = (r) => ({ id: `r${r.id}`, d: r.d, mp: r.mp, uah: r.total ?? r.items.reduce((s, x) => s + x.uah, 0), items: r.items, store: r.store, pay: r.pay, flow: r.flow, src: 'receipt' });
  const attach = (o, r) => { o.items.push(...r.items); o.store = o.store || r.store; o.pay = o.pay || r.pay; r.used = true; };
  for (const mp of Object.keys(MARKETS)) {
    const mode = MARKETS[mp].mode, rs = recs.filter((r) => r.mp === mp);
    const cs = (D.charges || []).filter((c) => c.mp === mp && !MP_SKIP_FLOW.has(c.flow)).map(charge);
    // з банку тут беремо лише повернення за покупку, що є в чеках (скасування неоплаченого замовлення в чеки не
    // потрапляє, тож і його повернення не рахуємо)
    if (mode === 'receipts') {
      rs.forEach((r) => { if (r.total != null || r.items.length) orders.push(own(r)); r.used = true; });
      const paid = (o) => rs.some((r) => r.d <= o.d && daysBetween(r.d, o.d) <= 120 && [r.total, ...r.items.map((x) => x.uah)].some((v) => v != null && Math.abs(v + o.uah) <= 1));
      orders.push(...cs.filter((o) => o.uah < 0 && paid(o)));
      continue;
    }
    const byId = new Map(cs.map((o) => [o.id, o]));
    for (const r of rs) if (r.tx && byId.has(r.tx)) attach(byId.get(r.tx), r);
    const left = new Map(cs.map((o) => [o, o.uah - o.items.reduce((x, i) => x + i.uah, 0)]));
    // AliExpress: спершу дорожчі товари в оплату поруч, де ще вистачає суми, інакше в найближчу
    if (mode === 'charges') {
      for (const r of [...rs].filter((x) => !x.used && x.total != null).sort((a, b) => b.total - a.total)) {
        const near = cs.filter((o) => o.uah > 0 && Math.abs(daysBetween(r.d, o.d)) <= 3);
        const fit = near.filter((o) => left.get(o) >= r.total * 0.98).sort((a, b) => Math.abs(daysBetween(r.d, a.d)) - Math.abs(daysBetween(r.d, b.d)) || left.get(a) - left.get(b))[0];
        if (fit) { attach(fit, r); left.set(fit, left.get(fit) - r.total); }
      }
    }
    for (const r of rs) {
      if (r.used) continue;
      // чек без пари: найближче списання того ж маркетплейсу (AliExpress: будь-яке до 3 днів, бо оплата за кошик;
      // інші: сума до 2% і списання від 3 днів до чека до 10 днів після)
      let best = null, bd = 1e9;
      for (const o of cs) {
        if (o.uah <= 0) continue;
        const gap = daysBetween(r.d, o.d);
        const ok = mode === 'charges' ? Math.abs(gap) <= 3
          : r.total != null && !o.items.length && gap >= -3 && gap <= 10
            // знижка на касі: у чеку ціна без неї, тож поруч за датою пускаємо до 10%
            && Math.abs(o.uah - r.total) <= Math.max(3, o.uah * (Math.abs(gap) <= 2 ? 0.1 : 0.02));
        if (ok && Math.abs(gap) < bd) { best = o; bd = Math.abs(gap); }
      }
      if (best) attach(best, r);
      else if (mode === 'hybrid' && r.total != null && !r.tx) { orders.push(own(r)); r.used = true; }
    }
    orders.push(...cs);
  }
  orders.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : 0));
  // товари: з усіх чеків, навіть якщо гроші рахує банк
  const all = recs.flatMap((r) => r.items).filter((x) => x.uah > 0);
  // повернення гасить товар тієї ж ціни, куплений до 120 днів раніше: він не покупка
  for (const o of orders) {
    if (o.uah >= 0) continue;
    const hit = all.filter((x) => !x.ret && x.mp === o.mp && Math.abs(x.uah - -o.uah) <= 1 && x.d <= o.d && daysBetween(x.d, o.d) <= 120).sort((a, b) => (a.d < b.d ? 1 : -1))[0];
    if (hit) { hit.ret = true; o.retItem = hit.n; }
  }
  const items = all.filter((x) => !x.ret).map((x) => ({ ...x, g: mpGroupOf(x.n), key: mpItemKey(x.n) }));
  return { at: D.at, orders, items };
}

function mpStats(M, sel, W = null) {
  let orders = sel ? M.orders.filter((o) => o.mp === sel) : M.orders;
  let items = sel ? M.items.filter((x) => x.mp === sel) : M.items;
  if (W) { orders = orders.filter((o) => W.in(o.d)); items = items.filter((x) => W.in(x.d)); }
  const buys = orders.filter((o) => o.uah > 0);
  const total = orders.reduce((s, o) => s + o.uah, 0);
  const refunds = -orders.filter((o) => o.uah < 0).reduce((s, o) => s + o.uah, 0);
  const first = buys.length ? buys[buys.length - 1].d : todayKey();
  const now = todayKey();
  const nMonths = Math.max(1, (+now.slice(0, 4) - +first.slice(0, 4)) * 12 + (+now.slice(5, 7) - +first.slice(5, 7)) + 1);
  const yearAgo = addDays(now, -365);
  const last12 = orders.filter((o) => o.d > yearAgo).reduce((s, o) => s + o.uah, 0);
  const byMp = new Map();
  for (const o of orders) {
    const e = byMp.get(o.mp) || { v: 0, n: 0, first: o.d, last: o.d };
    e.v += o.uah; if (o.uah > 0) e.n += 1;
    if (o.d < e.first) e.first = o.d;
    if (o.d > e.last) e.last = o.d;
    byMp.set(o.mp, e);
  }
  const byMonth = new Map(), byYear = new Map();
  for (const o of orders) {
    const m = ym(o.d);
    const e = byMonth.get(m) || new Map();
    e.set(o.mp, (e.get(o.mp) || 0) + o.uah);
    byMonth.set(m, e);
    const y = o.d.slice(0, 4), ye = byYear.get(y) || { v: 0, n: 0 };
    ye.v += o.uah; if (o.uah > 0) ye.n += 1;
    byYear.set(y, ye);
  }
  const groups = new Map();
  for (const x of items) {
    const e = groups.get(x.g) || { v: 0, n: 0, items: [] };
    e.v += x.uah; e.n += 1; e.items.push(x);
    groups.set(x.g, e);
  }
  // повторні покупки: той самий товар у різні дні
  const rep = new Map();
  for (const x of items) {
    const e = rep.get(x.key) || { n: x.n, g: x.g, days: new Set(), v: 0, q: 0, mps: new Set() };
    e.days.add(x.d); e.v += x.uah; e.q += x.q; e.mps.add(x.mp);
    rep.set(x.key, e);
  }
  const repeats = [...rep.values()].filter((e) => e.days.size >= 2).map((e) => {
    const ds = [...e.days].sort();
    const gap = daysBetween(ds[0], ds[ds.length - 1]) / (ds.length - 1);
    return { ...e, times: ds.length, last: ds[ds.length - 1], gap, next: ds.length >= 3 && MP_USED_UP.has(e.g) ? addDays(ds[ds.length - 1], Math.round(gap)) : null };
  }).sort((a, b) => b.times - a.times || b.v - a.v);
  const sellers = new Map();
  for (const o of orders) {
    if (!o.store || o.uah <= 0) continue;
    const k = `${o.mp}|${o.store}`, e = sellers.get(k) || { mp: o.mp, store: o.store, v: 0, n: 0 };
    e.v += o.uah; e.n += 1;
    sellers.set(k, e);
  }
  const pays = new Map();
  for (const o of buys) {
    if (!o.pay) continue;
    const k = PAY_KIND.find(([, , re]) => re.test(o.pay))?.[0] || 'other';
    const e = pays.get(k) || { v: 0, n: 0 };
    e.v += o.uah; e.n += 1;
    pays.set(k, e);
  }
  const covered = buys.filter((o) => o.items.length).reduce((s, o) => s + o.uah, 0);
  return { orders, items, buys, total, refunds, nMonths, first, last12, byMp, byMonth, byYear, groups, repeats, sellers, pays, covered };
}

// Витрати на маркетплейсах по місяцях стосом за маркетплейсом. items: [{key, label, title, v: Map mp -> uah, total}]
// o: стос не за маркетплейсами (вкладка «Їжа» складає підкатегорії)
function mpStackSvg(items, w, h = 240, o = {}) {
  const { order = Object.keys(MARKETS), color = mpColor, name = mpName, act = 'mpmonth', label = 'Покупки на маркетплейсах по місяцях' } = o;
  const padL = 56, padR = 6, padT = 10, padB = 26;
  const { max, ticks } = axis(Math.max(1, ...items.map((i) => i.total)));
  const pw = w - padL - padR, ph = h - padT - padB, base = padT + ph;
  const gw = pw / Math.max(1, items.length);
  const bw = Math.max(6, Math.min(40, gw - 10));
  const k = ph / max;
  const every = Math.ceil(items.length / Math.max(1, Math.floor(pw / 46)));
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">`;
  for (const t of ticks) s += `<line class="gl" x1="${padL}" x2="${w - padR}" y1="${base - t * k}" y2="${base - t * k}"/><text x="${padL - 8}" y="${base - t * k + 4}" text-anchor="end">${compact(t)}</text>`;
  items.forEach((it, i) => {
    const x = padL + gw * i + (gw - bw) / 2;
    const segs = order.map((mp) => ({ mp, v: it.v.get(mp) || 0 })).filter((g) => g.v > 0);
    let yTop = base, rects = '';
    segs.forEach((g, j) => {
      const hh = g.v * k;
      yTop -= hh;
      if (j === segs.length - 1) rects += `<path class="m" fill="${color(g.mp)}" d="${barPath(x, yTop, bw, yTop + hh)}"/>`;
      else if (hh >= 0.5) rects += `<rect class="m" x="${x}" y="${yTop}" width="${bw}" height="${hh}" fill="${color(g.mp)}"/>`;
    });
    const tip = tipAt(`<b>${esc(it.title)}</b>${[...segs].sort((a, b) => b.v - a.v).map((g) => tipRow(color(g.mp), name(g.mp), money(g.v))).join('')}${tipRow('', 'Усього', money(it.total), true)}`);
    s += `<g class="bar-g stk${it.sel ? ' sel' : ''}" data-act="${act}" data-id="${it.key}" data-ti="${tip}"${hg(x + bw / 2, [[base - Math.max(0, it.total) * k, 'var(--sp)', compact(it.total)]])}>
      <rect class="hit" x="${padL + gw * i}" y="${padT}" width="${gw}" height="${ph + padB}"/>${rects}
      ${i % every === 0 || it.sel ? `<text class="lab" x="${x + bw / 2}" y="${h - 7}" text-anchor="middle">${esc(it.label)}</text>` : ''}
    </g>`;
  });
  s += `<line class="base" x1="${padL}" x2="${w - padR}" y1="${base}" y2="${base}"/>${xhG(padL, w - padR, padT, base)}</svg>`;
  return s;
}

const mpWhat = (o) => {
  if (o.uah < 0) return `Повернення${o.retItem ? `: ${shortName(o.retItem)}` : ''}`;
  if (o.items.length) {
    const names = o.items.slice(0, 2).map((x) => shortName(x.n));
    return names.join(', ') + (o.items.length > 2 ? ` і ще ${o.items.length - 2}` : '');
  }
  return o.note || 'Без чека: що саме, невідомо';
};
const mpFlowTag = (f) => (f === 'family' ? 'сім\'я' : f === 'business' ? 'бізнес' : f === 'work' ? 'робоче' : '');

function renderMarket(el) {
  if (!S.mp) {
    el.innerHTML = S.mpErr ? `<p class="empty">${esc(S.mpErr)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    if (!S.mpLoading && !S.mpErr) loadMp();
    return;
  }
  const sel = S.mpSel && MARKETS[S.mpSel] ? S.mpSel : null;
  const W = shopWin();
  // A і TF за весь час (кольори, графік, роки, повтори), AW і T лише за вибраний період
  const A = mpStats(S.mp, null), TF = sel ? mpStats(S.mp, sel) : A;
  const AW = mpStats(S.mp, null, W), T = sel ? mpStats(S.mp, sel, W) : AW;
  const pvTot = TF.orders.reduce((s, o) => (W.inPrev(o.d) ? s + o.uah : s), 0);
  const now = todayKey();
  const nb = T.buys.length;
  const avg = nb ? T.buys.reduce((s, o) => s + o.uah, 0) / nb : 0;
  const top = [...AW.byMp.entries()].sort((a, b) => b[1].v - a[1].v);

  const kpis = `<div class="mny-kpis">
    <div class="kpi"><div class="kl">${sel ? mpLogo(sel, 'sm') : '<span class="sw" style="background:var(--sp)"></span>'}${sel ? esc(mpName(sel)) : 'На маркетплейсах'}</div><div class="kv">${money(T.total)}</div>
      <div class="kd">${winChip(W, T.total, pvTot)}${W.prev ? winVs(W, pvTot) : `<span>з ${esc(fmtDayFull.format(dd(TF.first)))}</span>`}</div>
      <div class="ks">${esc(W.label)}${T.refunds > 0 ? ` · повернули <b>${money(T.refunds)}</b>` : ''}</div></div>
    <div class="kpi"><div class="kl">Замовлень</div><div class="kv">${nf0.format(nb)}</div>
      <div class="kd"><span>середній чек <b>${money(avg)}</b></span></div>
      <div class="ks">${W.multi ? `≈ ${nf1.format(nb / W.months)} на місяць` : `за ${W.days} ${plural(W.days, 'день', 'дні', 'днів')}`}</div></div>
    <div class="kpi"><div class="kl">У середньому на місяць</div><div class="kv">${money(W.multi ? T.total / W.months : TF.total / TF.nMonths)}</div>
      <div class="kd"><span>${W.multi ? `за ${esc(W.short)}` : `за весь час, ${TF.nMonths} ${plural(TF.nMonths, 'місяць', 'місяці', 'місяців')}`}</span></div>
      <div class="ks">за весь час <b>${money(TF.total)}</b></div></div>
    <div class="kpi"><div class="kl">Знаю, що саме купив</div><div class="kv">${T.total > 0 ? pct(T.covered, T.buys.reduce((s, o) => s + o.uah, 0)) : '–'}</div>
      <div class="kd"><span>${nf0.format(T.items.length)} ${plural(T.items.length, 'товар', 'товари', 'товарів')} з чеків</span></div>
      <div class="ks">решта лише сумою з банку</div></div>
  </div>`;

  // де замовляю
  const aBuy = AW.total || 1;
  const mpRows = top.length ? top.map(([mp, e]) => `<div class="lrow mp-r${mp === sel ? ' on' : ''}" data-act="mpsel" data-id="${mp}">
      <div class="n">${mpLogo(mp)}<span>${esc(mpName(mp))}</span></div><div class="a">${money(e.v)}</div>
      <div class="s">${e.n} ${plural(e.n, 'замовлення', 'замовлення', 'замовлень')} · ~${money(e.n ? e.v / e.n : 0)} · ${esc(monthLabel(e.first))}–${esc(monthLabel(e.last))}</div><div class="s2">${pct(e.v, aBuy)}</div>
      <div class="bar"><i style="width:${((Math.max(0, e.v) / Math.max(1, top[0][1].v)) * 100).toFixed(1)}%;background:${mpColor(mp)}"></i></div></div>`).join('') : '<p class="empty">За цей період замовлень немає.</p>';

  // що купую
  // колір групи за рангом серед усіх покупок, щоб не мінявся, коли лишаєш один маркетплейс
  const gRank = [...A.groups.entries()].filter(([g]) => g !== 'other').sort((a, b) => b[1].v - a[1].v).map(([g]) => g);
  const gcol = (g) => (gRank.indexOf(g) >= 0 && gRank.indexOf(g) < NCOL ? `var(--k${gRank.indexOf(g) + 1})` : OTHER);
  const gl = [...T.groups.entries()].sort((a, b) => b[1].v - a[1].v);
  const gTot = gl.reduce((s, [, e]) => s + e.v, 0);
  const grp = S.mpGrp && T.groups.has(S.mpGrp) ? S.mpGrp : null;
  let what;
  if (grp) {
    const e = T.groups.get(grp);
    const its = [...e.items].sort((a, b) => b.uah - a.uah);
    what = `<div class="ctools"><button type="button" class="cback" data-act="mpgrp" data-id=""><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>Усі групи</button>
        <span class="mp-gh"><span class="sw" style="background:${gcol(grp)}"></span><b>${esc(MP_GROUP[grp].n)}</b> · ${money(e.v)} · ${e.n} ${plural(e.n, 'товар', 'товари', 'товарів')}</span></div>
      <div class="lrows mp-items">${its.map((x) => `<div class="lrow"><div class="n"><span>${esc(x.n)}</span></div><div class="a">${money(x.uah)}</div>
        <div class="s">${esc(fmtDayShort.format(dd(x.d)))} ${x.d.slice(0, 4)} · ${esc(mpName(x.mp))}${x.q > 1 ? ` · ${x.q} шт.` : ''}</div></div>`).join('')}</div>`;
  } else {
    const slices = gl.map(([g, e]) => ({ id: g, name: MP_GROUP[g].n, v: e.v, color: gcol(g) }));
    const list = gl.map(([g, e]) => `<div class="crow mp-crow" data-cid="${g}" data-act="mpgrp" data-id="${g}"><span class="sw" style="background:${gcol(g)}"></span>
        <span class="cn"><b>${esc(MP_GROUP[g].n)}</b><small>${pct(e.v, gTot)} · ${e.n} ${plural(e.n, 'товар', 'товари', 'товарів')}</small></span><span class="cv">${money(e.v)}</span></div>`).join('');
    what = gl.length ? `<div class="cat-wrap">${donut(slices, gTot, { v: compact(gTot), l: 'з чеків' })}<div class="clist">${list}</div></div>` : '<p class="empty">Чеків з товарами тут ще немає.</p>';
  }

  // по місяцях з 2025: за весь час, вибраний період підсвічено
  const mItems = shopMonths(W).map(({ m, sel: on }) => {
    const v = TF.byMonth.get(m) || new Map();
    return { key: m, label: monthLabel(`${m}-01`), title: `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`, v, total: [...v.values()].reduce((s, x) => s + x, 0), sel: on };
  });
  const legend = Object.keys(MARKETS).filter((mp) => TF.byMp.has(mp)).map((mp) => `<span><i style="background:${mpColor(mp)}"></i>${esc(mpName(mp))}</span>`).join('');
  const years = [...TF.byYear.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([y, e]) => {
    const n = y === now.slice(0, 4) ? +now.slice(5, 7) : 12;
    return `<span class="mp-y"><b>${y}</b> ${money(e.v)} · ${e.n} ${plural(e.n, 'замовлення', 'замовлення', 'замовлень')} · ${money(e.v / n)} на місяць${y === now.slice(0, 4) ? ', рік іде' : ''}</span>`;
  }).join('');

  // купую знову
  const reps = TF.repeats.slice(0, S.mpRepAll ? 60 : 8);
  const repHtml = reps.length ? `<div class="lrows">${reps.map((r) => {
    const due = r.next && r.next <= now;
    const nxt = r.next ? ` · ${due ? 'мабуть, пора знову' : `далі ≈ ${fmtDayShort.format(dd(r.next))}`}` : '';
    return `<div class="lrow"><div class="n"><span class="sw" style="background:${gcol(r.g)}"></span><span>${esc(shortName(r.n))}</span></div><div class="a">${r.times}×</div>
      <div class="s">${money(r.v)} разом · раз на ${Math.max(1, Math.round(r.gap))} дн. · востаннє ${esc(fmtDayShort.format(dd(r.last)))}${esc(nxt)}</div><div class="s2">${due ? '<span class="dchip bad">пора</span>' : ''}</div></div>`;
  }).join('')}</div>${TF.repeats.length > 8 ? `<button type="button" class="more" data-act="mprepall">${S.mpRepAll ? 'Згорнути' : `Усі ${TF.repeats.length}`}</button>` : ''}` : '<p class="empty">Повторних покупок ще не видно.</p>';

  // найдорожче
  const big = [...T.items].sort((a, b) => b.uah - a.uah).slice(0, 10);
  const bigHtml = big.length ? `<div class="lrows">${big.map((x) => `<div class="lrow"><div class="n">${mpLogo(x.mp, 'sm')}<span>${esc(x.n)}</span></div><div class="a">${money(x.uah)}</div>
      <div class="s">${esc(fmtDayFull.format(dd(x.d)))} · ${esc(mpName(x.mp))} · ${esc(MP_GROUP[x.g].n)}</div></div>`).join('')}</div>` : '<p class="empty">Немає.</p>';

  // продавці
  const sl = [...T.sellers.values()].sort((a, b) => b.v - a.v).slice(0, 10);
  const sMax = sl.length ? sl[0].v : 1;
  const sellHtml = sl.length ? `<div class="lrows">${sl.map((e) => `<div class="lrow"><div class="n">${mpLogo(e.mp, 'sm')}<span>${esc(e.store)}</span></div><div class="a">${money(e.v)}</div>
      <div class="s">${esc(mpName(e.mp))} · ${e.n} ${plural(e.n, 'замовлення', 'замовлення', 'замовлень')}</div>
      <div class="bar"><i style="width:${((e.v / sMax) * 100).toFixed(1)}%;background:${mpColor(e.mp)}"></i></div></div>`).join('')}</div>` : '<p class="empty">Продавців у чеках немає.</p>';

  // як платив
  const pl = [...T.pays.entries()].sort((a, b) => b[1].v - a[1].v);
  const pTot = pl.reduce((s, [, e]) => s + e.v, 0);
  const payName = (k) => PAY_KIND.find(([x]) => x === k)?.[1] || 'Інше';
  const payHtml = pl.length ? `<div class="lrows">${pl.map(([k, e]) => `<div class="lrow"><div class="n"><span>${esc(payName(k))}</span></div><div class="a">${money(e.v)}</div>
      <div class="s">${e.n} ${plural(e.n, 'замовлення', 'замовлення', 'замовлень')}</div><div class="s2">${pct(e.v, pTot)}</div>
      <div class="bar"><i style="width:${((e.v / pl[0][1].v) * 100).toFixed(1)}%;background:var(--accent)"></i></div></div>`).join('')}</div>
      <p class="mny-note mp-sub">Спосіб оплати знаю лише з кабінету Rozetka і частини чеків Prom.</p>` : '<p class="empty">Спосіб оплати в чеках не вказано.</p>';

  // усі замовлення
  const list = T.orders;
  const shown = list.slice(0, S.mpShown);
  let lastM = '', ordHtml = '';
  for (const o of shown) {
    const m = ym(o.d);
    if (m !== lastM) {
      const mo = list.filter((x) => ym(x.d) === m);
      ordHtml += `<div class="mp-mh"><b>${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}</b><span>${mo.filter((x) => x.uah > 0).length} · ${money(mo.reduce((s, x) => s + x.uah, 0))}</span></div>`;
      lastM = m;
    }
    const tag = mpFlowTag(o.flow);
    const sub = [fmtDayShort.format(dd(o.d)), mpName(o.mp), o.store && o.store !== mpName(o.mp) ? o.store : '', tag].filter(Boolean).join(' · ');
    const head = `${mpLogo(o.mp, 'sm')}<span class="n">${esc(mpWhat(o))}</span><span class="a${o.uah < 0 ? ' pos' : ''}">${o.uah < 0 ? '+' : ''}${money(Math.abs(o.uah))}</span><span class="s">${esc(sub)}</span>`;
    ordHtml += o.items.length > 1
      ? `<details class="mp-o"><summary>${head}</summary><div class="mp-oi">${o.items.map((x) => `<div><span>${esc(x.n)}${x.q > 1 ? ` <small>× ${x.q}</small>` : ''}</span><b>${money(x.uah)}</b></div>`).join('')}</div></details>`
      : `<div class="mp-o">${head}</div>`;
  }
  const moreBtn = list.length > S.mpShown ? `<button type="button" class="more" data-act="mpmore">Показати ще ${Math.min(60, list.length - S.mpShown)}</button>` : '';

  el.innerHTML = `${sel ? `<div class="mp-filter">${mpLogo(sel, 'sm')}Лише ${esc(mpName(sel))}<button type="button" data-act="mpsel" data-id="${sel}" aria-label="Показати всі маркетплейси">✕</button></div>` : ''}
    ${kpis}
    <div class="mny-grid">
      <section class="pnl w-half"><div class="ph"><h3>Де замовляю</h3><span class="meta">${esc(W.short)} · тап лишає один</span></div><div class="lrows">${mpRows}</div></section>
      <section class="pnl w-half"><div class="ph"><h3>Що купую</h3><span class="meta">${esc(W.short)} · за товарами з чеків</span></div>${what}</section>
      <section class="pnl w-trend"><div class="ph"><h3>По місяцях</h3><span class="meta">з 2025 · тап відкриває місяць</span></div>
        <div class="legend">${legend}</div><div class="mchart" data-ch="mp-months"></div><div class="mp-years">${years}</div></section>
      <section class="pnl w-half"><div class="ph"><h3>Купую знову</h3><span class="meta">той самий товар у різні дні, за весь час</span></div>${repHtml}</section>
      <section class="pnl w-half"><div class="ph"><h3>Найдорожче</h3><span class="meta">${esc(W.short)} · окремі товари</span></div>${bigHtml}</section>
      <section class="pnl w-half"><div class="ph"><h3>Продавці</h3><span class="meta">${esc(W.short)} · з чеків</span></div>${sellHtml}</section>
      <section class="pnl w-half"><div class="ph"><h3>Як платив</h3><span class="meta">${esc(W.short)}</span></div>${payHtml}</section>
      <section class="pnl w-trend" data-mp-orders><div class="ph"><h3>Замовлення · ${esc(W.label)}</h3><span class="meta">${list.filter((o) => o.uah > 0).length} · ${money(list.reduce((s, o) => s + o.uah, 0))}</span></div>
        <div class="mp-orders">${ordHtml || '<p class="empty">Замовлень немає.</p>'}</div>${moreBtn}</section>
    </div>`;
  const mc = q('[data-ch="mp-months"]');
  mc.classList.toggle('has-sel', mItems.some((i) => i.sel));
  mc.innerHTML = mpStackSvg(mItems, Math.max(280, mc.clientWidth), 240, { act: 'shopm' });
}

// ---------- їжа ----------
// Продукти, кафе й доставка за весь час з 2025 (раніше в леджері лише річні підсумки старого обліку). Рядки беруться з уже
// завантаженого леджера (особистий облік, категорії Продукти і Кафе й ресторани), товари з чеків (S.items), тож
// окремої функції в базі немає. Облік і період тут не діють, валюта діє.
const FOOD_FROM = '2025-01-01';
// на чому найлегше витрачати менше: категорії банку і групи товарів з чеків
const FOOD_EASY = [['cat', 'e:eating-out/fast-food'], ['cat', 'e:eating-out/food-delivery'], ['grp', 'fees'], ['grp', 'ready'], ['grp', 'sweet'], ['grp', 'alco'], ['grp', 'smoke']];
const WEEKDAYS = ['Понеділок', 'Вівторок', 'Середа', 'Четвер', "П'ятниця", 'Субота', 'Неділя'];
const isPersonalSpend = (t) => { const k = kindOf(t); return t.ty === 'E' && k.real === 'spend' && k.ledger === 'personal'; };
const prodKey = (n) => shortName(n).toLowerCase().replace(/[^a-zа-яіїєґ0-9 ]/gi, ' ').replace(/\s+/g, ' ').trim();

function foodBase() {
  if (S.foodVer === S.ver) return S.food;
  const all = S.tx.filter((t) => t.d >= FOOD_FROM && !t.calc && isPersonalSpend(t));
  const rows = all.filter((t) => FOOD_ROOTS.has(rootOf(t.cat)));
  // колір підкатегорії за рангом за весь час: не міняється, коли звужуєш до магазину
  const rank = new Map();
  for (const t of rows) bump(rank, t.cat || '_none', t.uah);
  const cats = [...rank.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  S.food = { rows, all, allUah: all.reduce((s, t) => s + t.uah, 0), cats };
  S.foodVer = S.ver;
  return S.food;
}
const foodColor = (c) => { const i = S.food.cats.indexOf(c); return i >= 0 && i < NCOL ? `var(--k${i + 1})` : OTHER; };

function foodStats(rows) {
  const now = todayKey();
  const total = sumV(rows);
  const buys = rows.filter((t) => val(t) > 0);
  const first = rows.length ? rows[rows.length - 1].d : now;
  const nMonths = Math.max(1, (+now.slice(0, 4) - +first.slice(0, 4)) * 12 + (+now.slice(5, 7) - +first.slice(5, 7)) + 1);
  const yearAgo = addDays(now, -365), monthAgo = addDays(now, -30);
  const last30 = sumV(rows.filter((t) => t.d > monthAgo));
  const year = sumV(rows.filter((t) => t.d > yearAgo));
  const yearDays = Math.max(30, daysBetween(first > yearAgo ? first : yearAgo, now));
  const byCat = new Map(), byRoot = new Map(), byMonth = new Map(), byYear = new Map(), wd = new Map();
  for (const t of rows) {
    const c = t.cat || '_none', v = val(t);
    const e = byCat.get(c) || { v: 0, n: 0 };
    e.v += v; if (v > 0) e.n += 1;
    byCat.set(c, e);
    bump(byRoot, rootOf(t.cat), v);
    const m = ym(t.d), me = byMonth.get(m) || new Map();
    me.set(c, (me.get(c) || 0) + v);
    byMonth.set(m, me);
    const y = t.d.slice(0, 4), ye = byYear.get(y) || { v: 0, n: 0 };
    ye.v += v; if (v > 0) ye.n += 1;
    byYear.set(y, ye);
    const w = (dd(t.d).getUTCDay() + 6) % 7, we = wd.get(w) || { v: 0, out: 0, n: 0 };
    we.v += v; we.n += 1; if (rootOf(t.cat) === 'e:eating-out') we.out += v;
    wd.set(w, we);
  }
  const weeks = Math.max(1, (daysBetween(first, now) + 1) / 7);
  // товари з чеків
  const items = [], groups = new Map(), prods = new Map();
  let covered = 0, nRc = 0;
  for (const t of rows) {
    const it = scaledItems(t);
    if (!it) continue;
    covered += val(t); nRc++;
    for (const x of it) {
      const g = itemGroup(x.name);
      const o = { n: x.name, q: x.qty, v: x.v, d: t.d, m: t.m, g, id: t.id };
      items.push(o);
      const ge = groups.get(g) || { v: 0, n: 0 };
      ge.v += x.v; ge.n += 1;
      groups.set(g, ge);
      if (g === 'fees') continue;
      const k = prodKey(x.name);
      if (!k) continue;
      const p = prods.get(k) || { n: shortName(x.name), g, v: 0, q: 0, days: new Set(), pts: [], shops: new Map() };
      p.v += x.v; p.q += x.qty; p.days.add(t.d); bump(p.shops, t.m || '', 1);
      if (x.qty > 0 && x.v > 0) p.pts.push({ d: t.d, u: x.v / x.qty });
      prods.set(k, p);
    }
  }
  const products = [...prods.values()].map((p) => {
    const pts = p.pts.sort((a, b) => (a.d < b.d ? -1 : 1));
    // ціна за одиницю: перша покупка проти останньої, коли між ними щонайменше два місяці
    const chg = pts.length >= 3 && daysBetween(pts[0].d, pts[pts.length - 1].d) >= 60 ? pts[pts.length - 1].u / pts[0].u - 1 : null;
    const ds = [...p.days].sort();
    return { ...p, times: ds.length, last: ds[ds.length - 1], unit: p.v / Math.max(p.q, 1e-9), chg: chg != null && Math.abs(chg) < 3 ? chg : null,
      shop: [...p.shops].sort((a, b) => b[1] - a[1])[0]?.[0] || '' };
  });
  return { rows, total, buys, first, nMonths, last30, year, yearDays, byCat, byRoot, byMonth, byYear, wd, weeks, items, groups, products, covered, nRc };
}

// «Їжа».
// Згори висновок одним реченням і чотири числа за останній рік, далі дерево «Уся їжа → категорія → підкатегорія» зліва
// і деталі вибраного вузла справа (де купую, що купую, що найчастіше), нижче місяці, на чому легко менше і що подорожчало.
// Повного списку покупок тут немає: він у «Операціях» за кнопкою.
// '<корінь>#self' = операції самої категорії без підкатегорії (щоб не плутати з усією категорією)
const SELF = '#self';
const foodBaseId = (id) => (id && id.endsWith(SELF) ? id.slice(0, -SELF.length) : id);
function foodNodeRows(B, node) {
  if (!node) return B.rows;
  if (node.endsWith(SELF)) { const b = foodBaseId(node); return B.rows.filter((t) => t.cat === b); }
  if (FOOD_ROOTS.has(node)) return B.rows.filter((t) => rootOf(t.cat) === node);
  return B.rows.filter((t) => (t.cat || '_none') === node);
}
function renderFood(el) {
  const B = foodBase();
  if (!B.rows.length) { el.innerHTML = '<p class="empty">Витрат на їжу з 2025 року ще немає.</p>'; return; }
  const now = todayKey(), yearAgo = addDays(now, -365);
  const W = shopWin();
  const M = (rows) => {
    let y = 0, pv = 0, n = 0;
    for (const t of rows) { const v = val(t); if (W.in(t.d)) { y += v; if (v > 0) n++; } else if (W.inPrev(t.d)) pv += v; }
    return { y, pv, pm: y / W.months, n };
  };
  const sb = foodBaseId(S.foodSel);
  const node = S.foodSel && (S.cats[sb] || FOOD_ROOTS.has(sb) || S.foodSel === '_none') ? S.foodSel : null;
  const isRoot = node && FOOD_ROOTS.has(node);
  const parent = node && !isRoot ? rootOf(foodBaseId(node)) : null;
  const all = M(B.rows);

  // діти вузла: корені, підкатегорії кореня; для підкатегорії її сусіди з підсвіткою
  const catsIn = (r) => [...new Set(B.rows.filter((t) => rootOf(t.cat) === r).map((t) => (t.cat === r ? r + SELF : t.cat || '_none')))];
  const listOf = !node ? [...FOOD_ROOTS] : isRoot ? catsIn(node) : catsIn(parent);
  const listParent = !node ? null : isRoot ? node : parent;
  const kids = listOf.map((id) => ({ id, ...M(foodNodeRows(B, id)) })).filter((k) => k.y > 0 || k.pv > 0).sort((a, b) => b.y - a.y);
  const pM = listParent ? M(foodNodeRows(B, listParent)) : all;
  const kMax = Math.max(1, ...kids.map((k) => k.y));
  const nm = (id) => (id.endsWith(SELF) ? `${catName(foodBaseId(id))}: без підкатегорії` : catName(id));
  const crumbs = [`<button type="button" class="fd-cr${!node ? ' on' : ''}" data-act="foodsel" data-id="">Уся їжа</button>`];
  if (listParent) crumbs.push(`<button type="button" class="fd-cr${isRoot ? ' on' : ''}" data-act="foodsel" data-id="${listParent}">${esc(catName(listParent))}</button>`);
  if (node && !isRoot) crumbs.push(`<span class="fd-cr on">${esc(nm(node))}</span>`);
  const treeHtml = `<div class="fd-crumbs">${crumbs.join('<span class="fd-sep">›</span>')}</div>
    <div class="lrows fd-tree">${kids.map((k) => {
      const canDrill = FOOD_ROOTS.has(k.id) && k.id !== listParent;
      const sub = [pct(k.y, pM.y) || '0%', W.multi && k.y > 0 ? `~${money(k.pm)} на місяць` : '', W.prev ? `${esc(W.prev.short)}: ${money(k.pv)}` : ''].filter(Boolean).join(' · ');
      return `<div class="lrow mp-r${k.id === node ? ' on' : ''}" data-act="foodsel" data-id="${esc(k.id)}">
        <div class="n">${catIcon(FOOD_ROOTS.has(k.id) ? k.id : rootOf(foodBaseId(k.id)), foodColor(foodBaseId(k.id)), 's')}<span>${esc(nm(k.id))}</span>${canDrill ? '<span class="fd-chev">›</span>' : ''}</div>
        <div class="a">${money(k.y)}</div>
        <div class="s">${sub} ${winChip(W, k.y, k.pv)}</div>
        <div class="bar"><i style="width:${((Math.max(0, k.y) / kMax) * 100).toFixed(1)}%;background:${foodColor(foodBaseId(k.id))}"></i></div></div>`;
    }).join('') || '<p class="empty">За цей період витрат на їжу немає.</p>'}</div>`;

  // деталі вибраного вузла
  const R = foodNodeRows(B, node);
  const yr = R.filter((t) => W.in(t.d));
  const nM = M(R);
  const title = node ? nm(node) : 'Уся їжа';
  const buys = yr.filter((t) => val(t) > 0);
  const RS = receiptStats(yr, true);
  const whatHtml = buyGroups(RS, 1, S.foodGrp, 'foodgrp', 'var(--sp)', '');
  const detail = `<div class="fd-dhead"><b>${esc(title)}</b><span>${money(nM.y)} за період · ${buys.length} ${plural(buys.length, 'покупка', 'покупки', 'покупок')} · ~${money(buys.length ? sumV(buys) / buys.length : 0)} за раз</span></div>
    <h4 class="fd-h4">Де купую <small>${esc(W.short)}</small></h4>${placesHtml(yr, 1, sumV(yr), 6, 'var(--sp)', '')}
    ${RS.covered ? `<p class="mny-note mp-sub">${coverNote(RS)}</p>` : '<p class="mny-note mp-sub">Чеків тут немає: видно лише місця й суми з банку.</p>'}
    <button type="button" class="cops" data-act="opscat" data-kind="sp" data-id="${esc(foodBaseId(node) || '')}">Усі покупки в «Операціях» ${chev()}</button>`;

  // висновок одним реченням: період проти попереднього такого самого
  const diffs = [...FOOD_ROOTS].map((c) => { const m = M(foodNodeRows(B, c)); return { c, d: m.y - m.pv }; }).sort((a, b) => b.d - a.d);
  const up = W.prev && all.pv > 0 && all.y > all.pv * 1.1, down = W.prev && all.pv > 0 && all.y < all.pv * 0.9;
  const mover = up ? diffs[0] : down ? diffs[diffs.length - 1] : null;
  const lead = `За ${esc(W.phrase)} на їжу <b>${money(all.y)}</b>${W.multi ? `, ${money(all.pm)} на місяць` : ''}${W.prev && all.pv > 0 ? `: ${up ? `на ${pct(all.y - all.pv, all.pv)} більше` : down ? `на ${pct(all.pv - all.y, all.pv)} менше` : 'приблизно стільки ж'}, ніж за ${esc(W.prev.short)} (${money(all.pv)})` : ''}.${mover && Math.abs(mover.d) > 300 ? ` ${up ? 'Найбільше додали' : 'Найбільше зекономив на'} «${esc(catName(mover.c))}»: ${up ? '+' : '−'}${money(Math.abs(mover.d))}.` : ''}`;

  // числа
  const months = new Map();
  for (const t of B.rows) if (t.d > yearAgo && ym(t.d) < ym(now)) months.set(ym(t.d), (months.get(ym(t.d)) || 0) + val(t));
  const mv = [...months.values()].sort((a, b) => a - b);
  const median = mv.length ? (mv.length % 2 ? mv[(mv.length - 1) / 2] : (mv[mv.length / 2 - 1] + mv[mv.length / 2]) / 2) : all.pm;
  const outW = M(B.rows.filter((t) => rootOf(t.cat) === 'e:eating-out')), grocW = M(B.rows.filter((t) => rootOf(t.cat) === 'e:groceries'));
  const allSp = sumV(B.all.filter((t) => W.in(t.d)));
  const kpis = `<div class="mny-kpis">
    <div class="kpi"><div class="kl"><span class="sw" style="background:var(--sp)"></span>За період</div><div class="kv">${money(all.y)}</div>
      <div class="kd">${winChip(W, all.y, all.pv)}${winVs(W, all.pv)}</div>
      <div class="ks">продукти <b>${compact(grocW.y)}</b> · кафе й доставка <b>${compact(outW.y)}</b></div></div>
    <div class="kpi"><div class="kl">Звичайний місяць</div><div class="kv">${money(median)}</div>
      <div class="kd"><span>медіана повних місяців за рік</span></div>
      <div class="ks">${W.multi ? `за період <b>${compact(all.pm)}</b> на місяць` : `сьогодні ${W.days}-й день місяця`}</div></div>
    <div class="kpi"><div class="kl">Кафе й доставка</div><div class="kv">${pct(outW.y, all.y) || '0%'}</div>
      <div class="kd"><span>їжі за період${W.prev && outW.pv > 0 ? `, ${esc(W.prev.short)} ${pct(outW.pv, all.pv) || '0%'}` : ''}</span></div>
      <div class="ks">цю частину найлегше міняти</div></div>
    <div class="kpi"><div class="kl">Частка всіх витрат</div><div class="kv">${pct(all.y, allSp) || '0%'}</div>
      <div class="kd"><span>особистих за період</span></div></div>
  </div>`;

  // на чому легко менше (за період) і що подорожчало (за весь час, бо ціні потрібна історія)
  const AY = foodStats(B.rows.filter((t) => W.in(t.d)));
  const easy = FOOD_EASY.map(([k, id]) => {
    const v = k === 'cat' ? (AY.byCat.get(id)?.v || 0) : (AY.groups.get(id)?.v || 0);
    return { k, id, v, name: k === 'cat' ? catName(id) : ITEM_GROUP_NAMES[id] };
  }).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 5);
  const eMax = easy.length ? easy[0].v : 1;
  const easyHtml = easy.length ? `<div class="lrows">${easy.map((x) => `<div class="lrow"><div class="n"><span>${esc(x.name)}</span></div><div class="a">${money(x.v)}</div>
      <div class="s">${x.k === 'grp' ? 'щонайменше, лише з чеків' : 'за банком'}${W.multi ? ` · ~${money(x.v / W.months)} на місяць` : ''}</div>
      <div class="bar"><i style="width:${((x.v / eMax) * 100).toFixed(1)}%;background:var(--critical)"></i></div></div>`).join('')}</div>` : '<p class="empty">Тут поки чисто.</p>';
  const A = foodStats(B.rows);
  const pricey = A.products.filter((p) => p.chg != null && p.times >= 3).sort((a, b) => b.chg - a.chg).slice(0, 5);
  const priceHtml = pricey.length ? `<div class="lrows">${pricey.map((p) => `<div class="lrow"><div class="n"><span>${esc(p.n)}</span></div><div class="a"><span class="dchip ${p.chg > 0.1 ? 'bad' : p.chg < -0.1 ? 'good' : ''}">${p.chg > 0 ? '+' : '−'}${nf0.format(Math.abs(Math.round(p.chg * 100)))}%</span></div>
      <div class="s">${p.times} ${plural(p.times, 'покупка', 'покупки', 'покупок')} · тепер ~${money(p.unit)} за одиницю${p.shop ? ` · ${esc(p.shop)}` : ''}</div></div>`).join('')}</div>
      <p class="mny-note mp-sub">Ціна за одиницю: перша покупка проти останньої, коли між ними щонайменше два місяці.</p>` : '<p class="empty">Повторних товарів у чеках ще мало.</p>';

  // по місяцях: вибраний вузол, вибраний період підсвічено
  const T = foodStats(R);
  const mItems = shopMonths(W).map(({ m, sel }) => {
    const v = T.byMonth.get(m) || new Map();
    return { key: m, label: monthLabel(`${m}-01`), title: `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`, v, total: [...v.values()].reduce((s, x) => s + x, 0), sel };
  });
  const legend = B.cats.filter((c) => T.byCat.has(c)).slice(0, NCOL).map((c) => `<span><i style="background:${foodColor(c)}"></i>${esc(catName(c))}</span>`).join('');

  el.innerHTML = `<p class="fd-lead">${lead}</p>
    ${kpis}
    <div class="mny-grid">
      <section class="pnl w-half"><div class="ph"><h3>Куди йдуть гроші на їжу</h3><span class="meta">${esc(W.short)} · тап відкриває</span></div>${treeHtml}</section>
      <section class="pnl w-half fd-detail">${detail}</section>
      ${whatHtml ? `<section class="pnl w-trend"><div class="ph"><h3>Що купую${node ? `: ${esc(title)}` : ''}</h3><span class="meta">частка серед розібраних чеків · ${esc(W.short)} · тап показує товари</span></div>${whatHtml}</section>` : ''}
      <section class="pnl w-trend"><div class="ph"><h3>По місяцях${node ? `: ${esc(title)}` : ''}</h3><span class="meta">з 2025 · тап відкриває місяць</span></div>
        <div class="legend">${legend}</div><div class="mchart" data-ch="food-months"></div></section>
      <section class="pnl w-half"><div class="ph"><h3>На чому легко менше</h3><span class="meta">${esc(W.short)}</span></div>${easyHtml}</section>
      <section class="pnl w-half"><div class="ph"><h3>Що подорожчало</h3><span class="meta">з чеків за весь час</span></div>${priceHtml}</section>
    </div>`;
  const mc = q('[data-ch="food-months"]');
  mc.classList.toggle('has-sel', mItems.some((i) => i.sel));
  mc.innerHTML = mpStackSvg(mItems, Math.max(280, mc.clientWidth), 220, { order: [...B.cats].reverse(), color: foodColor, name: catName, act: 'shopm', label: 'Витрати на їжу по місяцях' });
}

// ---------- «Покупки» (окрема стаття на кожну категорію, де є дані) ----------
// Зліва (на телефоні чипами) Їжа, Маркетплейси і категорії з покупками з 2025; справа стаття вибраної.
// Значок місця: перша літера назви. Свій логотип: PNG 64×64 у money/logos/<ключ>.png, де ключ з MERCH_LOGO
// (нове місце = рядок тут і файл), браузер нікуди за ним не ходить. Без файлу картинка зникає (data-drop),
// лишається літера. Логотипів брендів стартер не везе: вони не під MIT.
const MERCH_LOGO = [
  ['fora', /фора|fora/i], ['novus', /novus|новус/i], ['atb', /^атб|\batb\b|атб-маркет/i], ['silpo', /сільпо|silpo/i], ['metro', /metro|метро кеш/i],
  ['loko', /loko|локо/i], ['auchan', /ашан|auchan/i], ['mcdonalds', /mcdonald|макдональдс/i], ['glovo', /glovo/i], ['bolt', /bolt/i],
  ['uklon', /uklon|уклон/i], ['kfc', /\bkfc\b/i], ['puzata', /пузата|puzata/i], ['epicentr', /епіцентр|epicentr|epicenter/i], ['wog', /\bwog\b/i],
  ['upg', /\bupg\b/i], ['novaposhta', /нова пошта|nova ?poshta|novaposhta/i], ['zara', /\bzara\b/i], ['intertop', /intertop|інтертоп/i],
  ['adidas', /adidas/i], ['puma', /\bpuma\b/i], ['eva', /^eva\b|^ева\b|\beva\.ua/i], ['jysk', /jysk/i], ['airbnb', /airbnb/i],
  ['pethouse', /pethouse|пет ?хаус/i], ['planetakino', /планета кіно|planeta ?kino/i], ['steam', /steam/i], ['apple', /^apple|apple\.com/i],
  ['yasno', /^yasno|^ясно\b/i], ['uz', /ukrzaliznytsia|укрзалізниц|\buz\.gov/i],
  ['rozetka', /rozetka|розетка/i], ['prom', /prom\.ua|^prom\b|пром\.юа/i], ['aliexpress', /aliexpress|аліекспрес/i], ['temu', /temu/i],
  ['olx', /\bolx\b/i], ['allo', /^allo\b|алло/i],
];
function merchLogo(name, cls = '') {
  const s = String(name || '');
  const hit = MERCH_LOGO.find(([, re]) => re.test(s));
  const ch = s.replace(/^[^0-9A-Za-zА-Яа-яІіЇїЄєҐґ]+/, '').slice(0, 1).toUpperCase() || '·';
  const im = hit ? `<img src="/money/logos/${hit[0]}.png" alt="" loading="lazy" decoding="async" data-drop>` : '';
  return `<span class="mp-logo mp-logo-n ${cls}" aria-hidden="true">${esc(ch)}${im}</span>`;
}
// «Де купую»: місця з логотипами, частка, на місяць, скільки разів
function placesHtml(rows, mw, total, n = 8, color = 'var(--sp)', per = ' / міс.') {
  const mers = merchGroups(rows).slice(0, n);
  if (!mers.length) return '<p class="empty">Немає.</p>';
  const max = mers[0].v;
  return `<div class="lrows shop-pl">${mers.map((o) => `<div class="lrow"><div class="n">${merchLogo(o.name)}<span>${esc(o.name)}</span></div>
    <div class="a">${money(o.v / mw)}${per ? `<small>${per}</small>` : ''}</div>
    <div class="s">${pct(o.v, total)} · ${o.n} ${plural(o.n, 'раз', 'рази', 'разів')} · ~${money(o.v / o.n)} за раз</div>
    <div class="bar"><i style="width:${((o.v / max) * 100).toFixed(1)}%;background:${color}"></i></div></div>`).join('')}</div>`;
}
// групи товарів з чеків: для їжі харчові групи, для решти групи маркетплейсів, а що туди не влізло, харчові
const shopGrpOf = (name, food) => {
  if (food) return itemGroup(name);
  const m = mpGroupOf(name);
  if (m !== 'other') return `m:${m}`;
  const f = itemGroup(name);
  return f === 'other' ? 'other' : `f:${f}`;
};
const shopGrpName = (g) => (g.startsWith('m:') ? MP_GROUP[g.slice(2)]?.n : g.startsWith('f:') ? ITEM_GROUP_NAMES[g.slice(2)] : ITEM_GROUP_NAMES[g]) || 'Інше';
function receiptStats(rows, food) {
  const groups = new Map(), prods = new Map();
  let covered = 0, nRc = 0, itemsSum = 0;
  const total = sumV(rows);
  for (const t of rows) {
    const it = scaledItems(t);
    if (!it) continue;
    covered += val(t); nRc++;
    for (const x of it) {
      const g = shopGrpOf(x.name, food);
      itemsSum += x.v;
      const ge = groups.get(g) || { v: 0, n: 0 };
      ge.v += x.v; ge.n += 1;
      groups.set(g, ge);
      const k = g === 'fees' ? `fee:${shortName(x.name).toLowerCase()}` : prodKey(x.name);
      if (!k) continue;
      const p = prods.get(k) || { n: shortName(x.name), g, v: 0, q: 0, days: new Set(), pts: [], shops: new Map() };
      p.v += x.v; p.q += x.qty || 0; p.days.add(t.d); bump(p.shops, t.m || '', 1);
      if (x.qty > 0 && x.v > 0) p.pts.push({ d: t.d, u: x.v / x.qty });
      prods.set(k, p);
    }
  }
  const products = [...prods.values()].map((p) => {
    const pts = p.pts.sort((a, b) => (a.d < b.d ? -1 : 1));
    const chg = pts.length >= 3 && daysBetween(pts[0].d, pts[pts.length - 1].d) >= 60 ? pts[pts.length - 1].u / pts[0].u - 1 : null;
    const ds = [...p.days].sort();
    return { ...p, times: ds.length, last: ds[ds.length - 1], unit: p.q > 0 ? p.v / p.q : null, chg: chg != null && Math.abs(chg) < 3 ? chg : null,
      shop: [...p.shops].sort((a, b) => b[1] - a[1])[0]?.[0] || '' };
  });
  return { total, covered, nRc, itemsSum, groups, products };
}
const qtyFmt = (q) => (q > 0 ? (Math.abs(q - Math.round(q)) < 0.01 ? nf0.format(Math.round(q)) : nf1.format(q)) : '');
// «Що купую»: частка групи серед розібраних чеків, на місяць; тап по групі показує товари
function buyGroups(R, mw, sel, act, color = 'var(--sp)', per = ' / міс.') {
  const perW = per ? ' на місяць' : '';
  const gl = [...R.groups.entries()].filter(([, e]) => e.v > 0).sort((a, b) => b[1].v - a[1].v);
  if (!gl.length) return '';
  const grp = sel && R.groups.has(sel) ? sel : null;
  if (grp) {
    const ps = R.products.filter((p) => p.g === grp).sort((a, b) => b.v - a.v).slice(0, 15);
    const ge = R.groups.get(grp);
    return `<button type="button" class="cback" data-act="${act}" data-id=""><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5"/></svg>Усі групи</button>
      <div class="shop-gh"><b>${esc(shopGrpName(grp))}</b><span>${pct(ge.v, R.itemsSum)} розібраних чеків · ${money(ge.v / mw)}${perW} · ${ps.length} ${plural(ps.length, 'товар', 'товари', 'товарів')}</span></div>
      <div class="lrows shop-prod">${ps.map((p) => `<div class="lrow"><div class="n"><span>${esc(p.n)}</span></div>
        <div class="a">${money(p.v / mw)}${per ? `<small>${per}</small>` : ''}</div>
        <div class="s">${p.times} ${plural(p.times, 'раз', 'рази', 'разів')}${p.q > 0 ? ` · к-сть ${qtyFmt(p.q)}` : ''}${p.unit ? ` · ~${money(p.unit)} за од.` : ''}${p.shop ? ` · ${esc(p.shop)}` : ''}</div>
        <div class="s2">${p.chg != null ? `<span class="dchip ${p.chg > 0.1 ? 'bad' : p.chg < -0.1 ? 'good' : ''}">${p.chg > 0 ? '+' : '−'}${nf0.format(Math.abs(Math.round(p.chg * 100)))}%</span>` : ''}</div></div>`).join('')}</div>
      <p class="mny-note mp-sub">Ціна за одиницю: середня. Зміна ціни: перша покупка проти останньої, коли між ними щонайменше два місяці.</p>`;
  }
  const max = gl[0][1].v;
  return `<div class="lrows shop-grp">${gl.slice(0, 12).map(([g, e]) => `<div class="lrow mp-r" data-act="${act}" data-id="${esc(g)}">
      <div class="n"><span>${esc(shopGrpName(g))}</span><span class="fd-chev">›</span></div>
      <div class="a">${pct(e.v, R.itemsSum)}</div>
      <div class="s">${money(e.v / mw)}${perW} · ${e.n} ${plural(e.n, 'позиція', 'позиції', 'позицій')}</div>
      <div class="bar"><i style="width:${((e.v / max) * 100).toFixed(1)}%;background:${color}"></i></div></div>`).join('')}</div>`;
}
const coverNote = (R) => (R.total > 0
  ? `Що саме куплено, видно з чеків: ${R.nRc} ${plural(R.nRc, 'чек', 'чеки', 'чеків')}, ${pct(R.covered, R.total) || '0%'} суми. Решта лише сумою з банку.`
  : '');

// «Покупки» за вибраним періодом: вікно = період,
// обрізаний сьогоднішнім днем і початком детальних даних (2025). Суми показуються за період, порівняння з попереднім
// таким самим періодом (поточний період з тими ж днями попереднього).
function shopWin() {
  const now = todayKey(), p = period(S.unit, S.anchor);
  const from = p.from < FOOD_FROM ? FOOD_FROM : p.from, to = p.to > now ? now : p.to;
  const days = Math.max(1, daysBetween(from, to) + 1);
  let prev = null;
  if (S.unit !== 'all') {
    const pp = period(S.unit, shift(S.unit, S.anchor, -1)), live = p.to > now;
    const pt = live ? minKey(pp.to, addDays(pp.from, days - 1)) : pp.to;
    if (pp.from >= FOOD_FROM) prev = { from: pp.from, to: pt, short: live ? `${pp.short}, ті ж ${days} дн.` : pp.short };
  }
  const phrase = S.unit === 'all' ? 'весь час з 2025' : S.unit === 'month' ? p.label.charAt(0).toLowerCase() + p.label.slice(1) : p.label;
  const months = Math.max(1, days / 30.4);
  return { from, to, days, months, label: p.label, short: S.unit === 'all' ? 'з 2025' : p.short, phrase, prev, multi: S.unit !== 'month',
    in: (d) => d >= from && d <= to, inPrev: (d) => !!prev && d >= prev.from && d <= prev.to };
}
// порівняння з попереднім періодом одним чипом
const winChip = (W, cur, prev) => (W.prev && prev > 0 ? deltaChip(cur, prev, false) : '');
const winVs = (W, prev) => (W.prev ? `<span>${esc(W.prev.short)}: ${money(prev)}</span>` : '');
// місяці з 2025 для графіка «По місяцях»; вибраний період підсвічено, тап відкриває місяць
const shopMonths = (W) => {
  const out = [];
  for (let m = ym(FOOD_FROM); m <= ym(todayKey()); m = ym(shift('month', `${m}-01`, 1))) out.push({ m, sel: S.unit !== 'all' && m >= ym(W.from) && m <= ym(W.to) });
  return out;
};

// категорії «Покупок» з 2025: особисті покупки, у яких за весь час щонайменше 3 000 ₴ і 3 покупки
const SHOP_SKIP = new Set(['e:other', 'e:work', '_none']);
function shopBase() {
  if (S.shopVer === S.ver && S.shopBase) return S.shopBase;
  const now = todayKey(), yearAgo = addDays(now, -365);
  const rows = S.tx.filter((t) => t.d >= FOOD_FROM && isPersonalSpend(t) && isPurchase(t));
  const by = new Map();
  for (const t of rows) {
    const r = rootOf(t.cat) || '_none';
    if (FOOD_ROOTS.has(r) || SHOP_SKIP.has(r)) continue;
    const o = by.get(r) || { id: r, rows: [], all: 0, y: 0, n: 0 };
    o.rows.push(t); o.all += t.uah; if (t.d > yearAgo) o.y += t.uah; o.n++;
    by.set(r, o);
  }
  const cats = [...by.values()].filter((o) => o.all >= 3000 && o.n >= 3).sort((a, b) => b.y - a.y || b.all - a.all);
  S.shopBase = { cats, by };
  S.shopVer = S.ver;
  return S.shopBase;
}
function renderShop() {
  const el = q('[data-pane="shop"]');
  const SB = shopBase();
  const ids = new Set(['food', 'market', ...SB.cats.map((c) => c.id)]);
  if (!ids.has(S.shopCat)) S.shopCat = 'food';
  const W = shopWin(), FB = foodBase();
  const sumIn = (rows) => rows.reduce((a, t) => (W.in(t.d) ? a + val(t) : a), 0);
  const nav = [
    { id: 'food', name: 'Їжа', icon: 'food', color: 'var(--k1)', pm: FB.rows.length ? sumIn(FB.rows) : null },
    { id: 'market', name: 'Маркетплейси', icon: 'box', color: 'var(--k2)', pm: null },
    ...SB.cats.map((c) => ({ id: c.id, name: catName(c.id), icon: iconKey(c.id), color: catColor(c.id), pm: sumIn(c.rows) })),
  ];
  const navHtml = nav.map((o) => `<button type="button" class="shop-ni${o.id === S.shopCat ? ' on' : ''}" data-act="shopcat" data-id="${esc(o.id)}" ${o.id === S.shopCat ? 'aria-current="true"' : ''}>
      <span class="cic s" style="--c:${o.color}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON_SVG[o.icon] || ICON_SVG.dots}</svg></span>
      <span class="shop-nn">${esc(o.name)}</span>${o.pm != null ? `<small>${o.pm > 0 ? compact(o.pm) : '–'}</small>` : ''}</button>`).join('');
  el.innerHTML = `<div class="shop">
    <nav class="shop-nav" aria-label="Категорії покупок"><p class="shop-nh">Категорії · ${esc(W.short)}</p>${navHtml}</nav>
    <div class="shop-art" data-shop-art></div></div>`;
  // на телефоні категорії йдуть стрічкою: вибрана завжди видна
  const nv = q('.shop-nav'), on = nv.querySelector('.on');
  if (on && nv.scrollWidth > nv.clientWidth + 1) nv.scrollLeft = on.offsetLeft - (nv.clientWidth - on.offsetWidth) / 2;
  const art = q('[data-shop-art]');
  if (S.shopCat === 'food') renderFood(art);
  else if (S.shopCat === 'market') renderMarket(art);
  else renderCatArticle(art, S.shopCat);
}
// колір категорії «Покупок» за рангом серед них (Їжа й Маркетплейси займають перші два відтінки)
const catColor = (id) => { const i = (S.shopBase?.cats || []).findIndex((c) => c.id === id) + 2; return i >= 2 && i < NCOL ? `var(--k${i + 1})` : 'var(--sp)'; };

function renderCatArticle(el, rootId) {
  const SB = shopBase();
  const C = SB.by.get(rootId);
  if (!C) { el.innerHTML = '<p class="empty">Покупок у цій категорії немає.</p>'; return; }
  const W = shopWin();
  const subs = [...new Set(C.rows.map((t) => t.cat || rootId))];
  const sub = S.shopSub && subs.includes(S.shopSub) ? S.shopSub : null;
  const rowsAll = sub ? C.rows.filter((t) => (t.cat || rootId) === sub) : C.rows;
  const yr = rowsAll.filter((t) => W.in(t.d));
  const y = sumV(yr), pm = y / W.months, pv = sumV(rowsAll.filter((t) => W.inPrev(t.d)));
  const buys = yr.filter((t) => val(t) > 0);
  const avg = buys.length ? sumV(buys) / buys.length : 0;
  const allSp = sumV(S.tx.filter((t) => W.in(t.d) && isPersonalSpend(t)));
  const title = sub ? catName(sub) : catName(rootId);
  const vs = W.prev ? (pv > 0 && Math.abs(y / pv - 1) >= 0.1 ? ` ${y > pv ? 'Більше' : 'Менше'}, ніж за ${esc(W.prev.short)} (${money(pv)}).` : pv > 0 ? ` Як за ${esc(W.prev.short)}.` : '') : '';
  const lead = y > 0
    ? `За ${esc(W.phrase)} на «${esc(title)}» <b>${money(y)}</b>${W.multi ? `, у середньому ${money(pm)} на місяць` : ''}.${vs}`
    : `За ${esc(W.phrase)} покупок у «${esc(title)}» не було.${W.prev && pv > 0 ? ` За ${esc(W.prev.short)} було ${money(pv)}.` : ''}`;
  const kpis = `<div class="mny-kpis">
    <div class="kpi"><div class="kl"><span class="sw" style="background:${catColor(rootId)}"></span>За період</div><div class="kv">${money(y)}</div><div class="kd">${winChip(W, y, pv)}${winVs(W, pv)}</div></div>
    <div class="kpi"><div class="kl">${W.multi ? 'На місяць' : 'На день'}</div><div class="kv">${money(W.multi ? pm : y / W.days)}</div><div class="kd"><span>у середньому за ${W.days} дн.</span></div></div>
    <div class="kpi"><div class="kl">Покупок</div><div class="kv">${nf0.format(buys.length)}</div><div class="kd"><span>~${money(avg)} за раз</span></div></div>
    <div class="kpi"><div class="kl">Частка витрат</div><div class="kv">${pct(y, allSp) || '0%'}</div><div class="kd"><span>особистих за період</span></div></div>
  </div>`;
  const subChips = subs.length > 1 ? `<div class="shop-subs">${[['', 'Усе'], ...subs.map((s) => [s, s === rootId ? 'Без підкатегорії' : catName(s)])].map(([id, n]) => `<button type="button" class="chip${(id || null) === sub ? ' on' : ''}" data-act="shopsub" data-id="${esc(id)}">${esc(n)}</button>`).join('')}</div>` : '';
  const R = receiptStats(yr, false);
  const what = buyGroups(R, 1, S.shopGrp, 'shopgrp', catColor(rootId), '');
  // місяці стосом за підкатегоріями
  const subRank = [...subs].sort((a, b) => sumV(C.rows.filter((t) => (t.cat || rootId) === b)) - sumV(C.rows.filter((t) => (t.cat || rootId) === a)));
  const subColor = (c) => { const i = subRank.indexOf(c); return i >= 0 && i < NCOL ? `var(--k${i + 1})` : OTHER; };
  const byM = new Map();
  for (const t of rowsAll) { const m = ym(t.d), e = byM.get(m) || new Map(); bump(e, t.cat || rootId, val(t)); byM.set(m, e); }
  const mItems = shopMonths(W).map(({ m, sel }) => { const v = byM.get(m) || new Map(); return { key: m, label: monthLabel(`${m}-01`), title: `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`, v, total: [...v.values()].reduce((s, x) => s + x, 0), sel }; });
  const subLabel = (c) => (c === rootId ? 'Без підкатегорії' : catName(c));
  const legend = subs.length > 1 ? subRank.slice(0, NCOL).map((c) => `<span><i style="background:${subColor(c)}"></i>${esc(subLabel(c))}</span>`).join('') : '';
  const big = [...yr].filter((t) => val(t) > 0).sort((a, b) => val(b) - val(a)).slice(0, 8);
  const bigHtml = big.length ? `<div class="lrows">${big.map((t) => `<div class="lrow mp-r" data-act="edit" data-id="${esc(t.id)}"><div class="n">${merchLogo(t.m)}<span>${esc(t.what || t.note || t.m || catName(t.cat))}</span></div>
      <div class="a">${money(val(t))}</div><div class="s">${esc(fmtDayShort.format(dd(t.d)))}${t.m && (t.what || t.note) ? ` · ${esc(t.m)}` : ''} · ${esc(catName(t.cat))}</div></div>`).join('')}</div>` : '<p class="empty">Немає.</p>';
  el.innerHTML = `<p class="fd-lead">${lead}</p>${subChips}${kpis}
    <div class="mny-grid">
      <section class="pnl w-half"><div class="ph"><h3>Де купую</h3><span class="meta">${esc(W.short)}</span></div>${placesHtml(yr, 1, y, 8, catColor(rootId), '')}</section>
      <section class="pnl w-half"><div class="ph"><h3>Найбільші покупки</h3><span class="meta">${esc(W.short)} · тап відкриває</span></div>${bigHtml}</section>
      ${what ? `<section class="pnl w-trend"><div class="ph"><h3>Що купую</h3><span class="meta">з чеків · ${esc(W.short)}</span></div>${what}<p class="mny-note mp-sub">${coverNote(R)}</p></section>`
        : `<section class="pnl w-trend"><p class="mny-note">Чеків у цій категорії за цей період немає, тож видно лише місця й суми з банку.</p></section>`}
      <section class="pnl w-trend"><div class="ph"><h3>По місяцях</h3><span class="meta">з 2025 · тап відкриває місяць</span></div>${legend ? `<div class="legend">${legend}</div>` : ''}<div class="mchart" data-ch="shop-months"></div></section>
    </div>
    <button type="button" class="cops" data-act="opscat" data-kind="sp" data-id="${esc(sub || rootId)}">Усі покупки в «Операціях» ${chev()}</button>`;
  const mc = q('[data-ch="shop-months"]');
  mc.classList.toggle('has-sel', mItems.some((i) => i.sel));
  mc.innerHTML = mpStackSvg(mItems, Math.max(280, mc.clientWidth), 220, { order: [...subRank].reverse(), color: subColor, name: subLabel, act: 'shopm', label: `${title} по місяцях` });
}

// ---------- каркас ----------
function shell() {
  root.innerHTML = `<div class="mny">
    <div class="mny-top">
      <div class="mny-period">
        <div class="mny-pnav">
          <span class="navpair"><button type="button" data-nav="-1" aria-label="Попередній період"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button type="button" data-nav="1" aria-label="Наступний період"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button></span>
          <h2 data-act="today" title="До поточного періоду"></h2>
        </div>
        <div class="seg mny-units" role="group" aria-label="Період">${UNITS.map(([u, l]) => `<button type="button" data-unit="${u}">${l}</button>`).join('')}</div>
        <select class="mny-unit-sel" data-unit-sel aria-label="Період">${UNITS.map(([u, l]) => `<option value="${u}">${l}</option>`).join('')}</select>
      </div>
      <div class="mny-ctl">
        <div class="seg" role="group" aria-label="Облік" data-ledger-seg><button type="button" data-ledger="personal">Особисті</button><button type="button" data-ledger="business">Бізнес</button></div>
        <div class="seg" role="group" aria-label="Валюта" data-ccy-seg><button type="button" data-ccy="UAH">₴</button><button type="button" data-ccy="USD">$</button></div>
      </div>
      <span class="mny-fresh"></span>
    </div>
    <div class="mny-body">${VIEWS.map((v) => `<div class="mny-pane" data-pane="${v}" hidden></div>`).join('')}</div>
    <p class="mny-foot"></p>
    <div class="mny-sheet" role="dialog" aria-modal="true" aria-label="Категорія" hidden></div>
  </div>`;
}
// Кожен блок «Грошей» окремий пункт меню LIFE: вигляд міняє лише LIFE (show з section), тут лише перемикачі
function syncControls() {
  root.querySelectorAll('[data-ledger]').forEach((b) => b.classList.toggle('on', b.dataset.ledger === S.ledger));
  root.querySelectorAll('[data-ccy]').forEach((b) => b.classList.toggle('on', b.dataset.ccy === S.ccy));
  root.querySelectorAll('[data-unit]').forEach((b) => b.classList.toggle('on', b.dataset.unit === S.unit));
  q('[data-unit-sel]').value = S.unit;
  // капітал і портфель рахуються на зараз і за обома обліками: період і облік там не діють, портфель лише в доларах
  // бюджет має свій перемикач місяців, лише особистий облік і лише гривні; «Покупки» за весь час з 2025
  const fixed = S.view === 'capital' || S.view === 'portfolio' || S.view === 'budget';
  q('.mny-period').hidden = fixed;
  q('[data-ledger-seg]').hidden = fixed || S.view === 'shop';
  q('[data-ccy-seg]').hidden = S.view === 'portfolio' || S.view === 'budget' || (S.view === 'shop' && S.shopCat === 'market');
  const ctl = q('.mny-ctl');
  ctl.hidden = q('[data-ledger-seg]').hidden && q('[data-ccy-seg]').hidden;
}
function renderFresh() {
  const f = q('.mny-fresh');
  if (S.err) { f.textContent = S.err; return; }
  if (!S.raw) { f.textContent = S.loading ? 'Завантажую…' : ''; return; }
  const until = S.accounts.filter((a) => a.until).map((a) => a.until).sort().pop();
  f.textContent = `${MOCK ? 'Вигадані дані · ' : ''}дані на ${fmtStamp.format(new Date(S.raw.at))}${until ? ` · банк до ${fmtTime.format(new Date(until))}` : ''}`;
  // на телефоні рядок свіжості живе внизу, щоб верх розділу був коротшим
  const foot = S.view === 'shop' && S.shopCat === 'food'
    ? `${MOCK ? 'Вигадані дані. ' : ''}Їжа з 2025: особисті витрати з категорій «Продукти» і «Кафе і ресторани» з банку, товари з чеків магазинів, Glovo і фото в боті. Лише особистий облік.`
    : S.view === 'shop' && S.shopCat === 'market'
    ? `${MOCK ? 'Вигадані дані. ' : ''}Маркетплейси з 2025: Rozetka з кабінету, AliExpress з банку (товари з чеків старого обліку), Prom, Temu, OLX і решта з банку плюс чеки без пари в банку. Позики й транзит не рахуються.`
    : S.view === 'shop'
    ? `${MOCK ? 'Вигадані дані. ' : ''}Покупки з 2025: особисті витрати з банку, товари з чеків там, де вони є. Лише особистий облік.`
    : S.view === 'budget'
    ? `${MOCK ? 'Вигадані дані. ' : ''}Бюджет: особисті витрати без податків. Податки (6% доходу і ЄСВ) знімаються з доходу одразу, відкладене рахується від того, що лишилось.`
    : S.view === 'portfolio'
    ? `${MOCK ? 'Вигадані дані. ' : ''}Портфель: угоди з останньої виписки брокера, ціни щогодини в торгові години. Нові купівлі з\'являються після нової виписки.`
    : S.view === 'capital'
    ? `${MOCK ? 'Вигадані дані. ' : ''}Капітал: картки, ФОП і банки з Monobank наживо, готівка й брокер з останньої суми, розстрочки мінусом. Позики не рахуються.`
    : S.ledger === 'business'
    ? 'Бізнес рахується окремо від особистого і з ним не складається.'
    : 'Витрати: особисті, сім\'я і податки. Транзит, інвестиції, позики й перекази між своїми рахунками не рахуються.';
  q('.mny-foot').innerHTML = `${esc(foot)}<span class="m-only"> ${esc(f.textContent.replace('Вигадані дані · ', ''))}.</span>`;
}
let lastW = 0;
// нова вкладка «Грошей» з'являється плавно, а смуга вкладок і період лишаються на місці
function paneIn() {
  const el = q(`[data-pane="${S.view}"]`);
  if (!el) return;
  el.classList.remove('pane-in');
  void el.offsetWidth;
  el.classList.add('pane-in');
  clearTimeout(el._in);
  el._in = setTimeout(() => el.classList.remove('pane-in'), 600);
}
function pinCard(el) {
  const card = el.closest('.pnl') || el;
  const i = [...root.querySelectorAll('.pnl')].indexOf(card), top = card.getBoundingClientRect().top;
  return () => {
    const c = root.querySelectorAll('.pnl')[i];
    const d = c ? c.getBoundingClientRect().top - top : 0;
    if (Math.abs(d) > 1) scrollBy(0, d);
  };
}
function render() {
  if (!root) return;
  syncControls();
  renderFresh();
  if (!S.raw) {
    q('[data-pane="overview"]').hidden = false;
    q('[data-pane="overview"]').innerHTML = (S.err ? `<p class="empty">${esc(S.err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>');
    return;
  }
  S.tips = [];
  hideTip();
  const p = period(S.unit, S.anchor);
  q('.mny-pnav h2').textContent = p.label;
  q('[data-nav="-1"]').disabled = S.unit === 'all' || p.from <= S.minDay;
  q('[data-nav="1"]').disabled = S.unit === 'all' || p.to >= todayKey();
  root.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== S.view; });
  lastW = q('.mny-body').clientWidth;
  if (S.view === 'overview') renderOverview();
  else if (S.view === 'ops') renderOps();
  else if (S.view === 'budget') renderBudget();
  else if (S.view === 'capital') renderCapital();
  else if (S.view === 'portfolio') renderPortfolio();
  else if (S.view === 'shop') renderShop();
  else renderFlow();
  if (S.view !== 'overview') catSheet();
}
function go(n) {
  if (S.view === 'budget') {
    if (S.budTab === 'future') return;
    const next = shift('month', S.budMonth, n), [lo, hi] = budRange();
    if (next < lo || next > hi) return;
    S.budMonth = next;
    S.budErr = '';
    render();
    return;
  }
  if (S.unit === 'all' || S.view === 'capital' || S.view === 'portfolio') return;
  const next = shift(S.unit, S.anchor, n);
  if (n > 0 && next > todayKey()) return;
  if (n < 0 && period(S.unit, next).to < S.minDay) return;
  S.anchor = next;
  S.shown = PAGE;
  resetDrill();
  render();
}
const visible = () => root && !root.hidden && root.offsetParent !== null;

// підсвітка: рядок списку і сегмент кільця однієї категорії світяться разом, центр кільця показує її частку
function highlight(wrap, cid) {
  // без наведення світиться розгорнута категорія (data-sel), якщо є
  cid = cid || wrap.dataset.sel || null;
  const dn = wrap.querySelector('.donut');
  wrap.querySelectorAll('.crow').forEach((r) => r.classList.toggle('on', !!cid && r.dataset.cid === cid));
  if (!dn) return;
  dn.classList.toggle('hl', !!cid);
  dn.querySelectorAll('path').forEach((p) => p.classList.toggle('on', p.dataset.cid === cid));
  const dc = dn.querySelector('.dc');
  const seg = cid && dn.querySelector(`path[data-cid="${CSS.escape(cid)}"]`);
  if (seg) { dc.innerHTML = `<b>${esc(seg.dataset.v)}</b><span>${esc(seg.dataset.n)} · ${esc(seg.dataset.p)}</span>`; return; }
  dc.innerHTML = `<b>${esc(dc.dataset.c)}</b><span>${esc(dc.dataset.l)}</span>`;
}

function setUnit(u) {
  S.unit = u;
  if (S.unit !== 'all' && S.anchor > todayKey()) S.anchor = todayKey().slice(0, 8) + '01';
  resetDrill();
  savePrefs(); render();
}
function bind() {
  q('[data-unit-sel]').addEventListener('change', (e) => setUnit(e.target.value));
  PHONE.addEventListener('change', () => { if (visible()) render(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && visible() && !q('.mny-sheet').hidden) q('.mny-sheet .msh-back')?.click(); });
  root.addEventListener('click', (e) => {
    const t = e.target;
    const b = t.closest('[data-ledger],[data-ccy],[data-unit],[data-nav],[data-trend],[data-pfgran],[data-pick],[data-act]');
    if (!b) return;
    if (b.dataset.ledger) { if (S.ledger === b.dataset.ledger) return; S.ledger = b.dataset.ledger; resetDrill(); q('[data-pane="ops"]').innerHTML = ''; savePrefs(); render(); return; }
    if (b.dataset.ccy) { S.ccy = b.dataset.ccy; savePrefs(); render(); return; }
    if (b.dataset.unit) { setUnit(b.dataset.unit); return; }
    if (b.dataset.nav) { go(+b.dataset.nav); return; }
    if (b.dataset.trend) { S.trend = b.dataset.trend; savePrefs(); render(); return; }
    if (b.dataset.pfgran) { S.pfGran = b.dataset.pfgran; savePrefs(); hideTip(); render(); return; }
    if (b.dataset.pick) { pickPeriod(b.dataset.pick); return; }
    const { act, id, kind } = b.dataset;
    if (!act) return;
    // провалювання перемальовує розділ: картка, по якій тапнули, лишається там само на екрані (на телефоні стрибало вгору)
    const keep = act === 'edit' || act.startsWith('ops') || act === 'mpmonth' || act === 'foodmonth' ? null : pinCard(b);
    if (act === 'drill' && S.drill[kind] === id && !S.leaf[kind]) { S.drill[kind] = null; hideTip(); render(); }
    else if (act === 'drill') { S.sheetKind = kind; S.drill[kind] = id; S.leaf[kind] = null; S.grp[kind] = null; S.mer[kind] = null; S.wview[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'leaf' || act === 'leafself') { S.leaf[kind] = id; S.grp[kind] = null; S.mer[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'grp') { S.grp[kind] = id; S.buysAll = false; hideTip(); render(); }
    else if (act === 'undrill') { S.drill[kind] = null; S.leaf[kind] = null; S.grp[kind] = null; S.mer[kind] = null; S.wview[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'unleaf') { S.leaf[kind] = null; S.grp[kind] = null; S.mer[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'ungrp') { S.grp[kind] = null; S.buysAll = false; hideTip(); render(); }
    // «Назад»: на один рівень угору (група → місце → підкатегорія → дерево з розгорнутою категорією → усі)
    else if (act === 'up') {
      if (S.grp[kind] && S.wview[kind] === 'what') S.grp[kind] = null;
      else if (S.mer[kind]) { S.mer[kind] = null; S.grp[kind] = null; }
      else if (S.leaf[kind] && hasKids(S.drill[kind])) { S.leaf[kind] = null; S.grp[kind] = null; S.wview[kind] = null; }
      else { S.drill[kind] = null; S.leaf[kind] = null; S.grp[kind] = null; S.wview[kind] = null; }
      S.buysAll = false; hideTip(); render();
    }
    else if (act === 'buysall') { S.buysAll = !S.buysAll; render(); }
    else if (act === 'wview') { S.wview[kind] = id; S.grp[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'mer') { S.mer[kind] = id; S.grp[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'unmer') { S.mer[kind] = null; S.grp[kind] = null; S.buysAll = false; hideTip(); render(); }
    else if (act === 'flowopen') { S.flowOpen.add(id); hideTip(); render(); }
    else if (act === 'flowclose') { S.flowOpen.delete(id); hideTip(); render(); }
    else if (act === 'budview') { S.budMonth = curMonth(); hideTip(); setView('budget'); }
    else if (act === 'flowall') { S.flowAll = !S.flowAll; hideTip(); render(); }
    else if (act === 'mergrp') { S.mer[kind] = id; S.wview[kind] = 'what'; S.buysAll = false; hideTip(); render(); }
    // з категорії витрат чи доходу: лише ті самі операції, що дали суму в огляді (без транзиту й іншого обліку)
    else if (act === 'opscat') goOps({ cat: id === '_grey' ? '' : id, ...(kind ? { type: kind === 'inc' ? 'income' : 'spend' } : {}) });
    else if (act === 'fcat') { S.f.cat = id; q('[data-f="cat"]').value = id; S.shown = PAGE; renderOpsList(); }
    else if (act === 'opsflow') goOps({ flow: id });
    else if (act === 'opsother') goOps({ type: 'other' });
    else if (act === 'opsq') goOps({ q: id.toLowerCase() });
    else if (act === 'catall') { S.catAll = !S.catAll; render(); }
    else if (act === 'edit') openEdit(id);
    else if (act === 'more') { S.shown += PAGE; renderOpsList(); }
    else if (act === 'freset') { S.f = { q: '', type: 'main', cat: '', flow: '', acc: '', noReceipt: false }; S.shown = PAGE; q('[data-pane="ops"]').innerHTML = ''; renderOps(); }
    else if (act === 'mpsel') { S.mpSel = S.mpSel === id ? null : id; S.mpGrp = null; S.mpMonth = null; S.mpShown = 60; hideTip(); render(); }
    else if (act === 'mpgrp') { S.mpGrp = id || null; hideTip(); render(); }
    else if (act === 'mpmonth') { S.mpMonth = id && S.mpMonth !== id ? id : null; S.mpShown = 60; hideTip(); render(); if (S.mpMonth) q('[data-mp-orders]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    else if (act === 'mpmore') { S.mpShown += 60; render(); }
    else if (act === 'mprepall') { S.mpRepAll = !S.mpRepAll; render(); }
    else if (act === 'shopcat') { if (S.shopCat === id) return; S.shopCat = id; S.shopSub = null; S.shopGrp = null; savePrefs(); hideTip(); render(); paneIn(); if (q('.shop-art').getBoundingClientRect().top < 0) q('.shop-art').scrollIntoView({ block: 'start' }); return; }
    else if (act === 'shopsub') { S.shopSub = id || null; S.shopGrp = null; hideTip(); render(); }
    else if (act === 'shopgrp') { S.shopGrp = id || null; hideTip(); render(); }
    else if (act === 'foodsel') { S.foodSel = id || null; S.foodGrp = null; hideTip(); render(); }
    else if (act === 'shopm') { S.unit = 'month'; S.anchor = `${id}-01`; savePrefs(); hideTip(); render(); }
    else if (act === 'foodnop') { /* місяць у графіку їжі лише показує підказку */ }
    else if (act === 'foodgrp') { S.foodGrp = id || null; hideTip(); render(); }
    else if (act === 'budtab') { if (S.budTab === id) return; S.budTab = id; savePrefs(); hideTip(); render(); paneIn(); return; }
    else if (act === 'plan') openPlan(id);
    else if (act === 'planadd') openPlan(null);
    else if (act === 'budtoday') { S.budMonth = todayKey().slice(0, 8) + '01'; render(); }
    else if (act === 'budpick') { S.budMonth = id; S.budErr = ''; render(); }
    else if (act === 'today') { S.anchor = todayKey().slice(0, 8) + '01'; resetDrill(); render(); }
    keep?.();
  });
  // сегмент кільця → категорія (той самий шлях, що й тап по рядку)
  root.addEventListener('click', (e) => {
    const seg = e.target.closest('.donut path[data-cid]');
    if (!seg) return;
    // сірий шматок = «решта»: розгортає список, а не відкриває першу сіру категорію чи покупку
    if (seg.dataset.cid === '_grey') { if (seg.closest('.cat-wrap').querySelector('[data-act="buysall"]')) S.buysAll = true; else S.catAll = true; render(); return; }
    const row = seg.closest('.cat-wrap').querySelector(`.crow[data-cid="${CSS.escape(seg.dataset.cid)}"]`);
    if (row) row.click();
  });
  root.addEventListener('pointerover', (e) => {
    const el = e.target.closest('[data-cid]');
    const wrap = e.target.closest('.cat-wrap');
    if (wrap) highlight(wrap, el ? el.dataset.cid : null);
  });
  root.addEventListener('pointerout', (e) => {
    const wrap = e.target.closest('.cat-wrap');
    if (wrap && !wrap.contains(e.relatedTarget)) highlight(wrap, null);
  });
  document.addEventListener('pointermove', (e) => {
    if (!visible()) return;
    const el = e.target.closest?.('[data-ti]');
    if (el && root.contains(el)) { showTip(S.tips[+el.dataset.ti] || '', e.clientX, e.clientY); guides(el); return; }
    if (!e.target.closest?.('[data-cross]')) { hideTip(); clearGuides(); }
  });
  addEventListener('scroll', hideTip, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (!visible() || dlg.open || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
  });
  let touch = null;
  root.addEventListener('touchstart', (e) => { if (e.touches.length === 1 && !e.target.closest('.mchart,.donut,input,select')) touch = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  root.addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    touch = null;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 40) go(dx < 0 ? 1 : -1);
  }, { passive: true });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  let rz;
  new ResizeObserver(() => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (!visible() || S.view === 'ops') return;
      const w = q('.mny-body').clientWidth;
      if (Math.abs(w - lastW) > 20) render();
    }, 150);
  }).observe(root);
}

// ---------- завантаження ----------
export async function load() {
  if (!root || S.loading) return;
  S.loading = true;
  S.err = '';
  if (!S.raw) render();
  try {
    let data;
    // без бази (демо) пакет дає LIFE: вигадані дані, у кеш IndexedDB не пишемо
    if (MOCK) data = await fake();
    else {
      const { data: d, error } = await sb.rpc('money_app');
      if (error) throw error;
      data = d;
    }
    ingest(data);
    if (!MOCK) idb.set(CACHE_KEY, data);
    if (S.cap || S.view === 'capital') loadCap();
    if (S.pf || S.view === 'portfolio') loadPf();
    if (S.bud.size || S.view === 'budget') loadBud();
    if (S.mp || (S.view === 'shop' && S.shopCat === 'market')) loadMp();
    q('[data-pane="ops"]').innerHTML = '';
  } catch (err) {
    S.err = !navigator.onLine ? 'Немає мережі, показую збережене' : (err.code === '42501' ? 'Немає доступу: увійди знову' : `Помилка оновлення: ${err.message || err}`);
  } finally {
    S.loading = false;
  }
  render();
}

// Монтує розділ у #view-money. Повторний виклик лише перемальовує.
export async function show(opts) {
  // кожен блок «Грошей» свій пункт меню LIFE: секція відкриває свій вигляд (#money = Огляд)
  const nv = SEC_VIEW[opts.section] || 'overview';
  // посилання з інших розділів просять відкрити «Бюджет» на вкладці майбутніх витрат
  try { if (nv === 'budget' && sessionStorage.getItem('life.money.budtab') === 'future') { S.budTab = 'future'; sessionStorage.removeItem('life.money.budtab'); } } catch { /* */ }
  const changed = nv !== S.view;
  S.view = nv;
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    if (opts.live) LIVE = opts.live;
    root = opts.root;
    tipEl = document.createElement('div');
    tipEl.className = 'mny-tip';
    tipEl.hidden = true;
    document.body.append(tipEl);
    dlg = document.createElement('dialog');
    dlg.className = 'sheet';
    document.body.append(dlg);
    shell();
    bind();
    const cached = MOCK ? null : await idb.get(CACHE_KEY);
    if (cached?.tx && !S.raw) ingest(cached);
    render();
    load();
    return;
  }
  // повернувся в «Гроші» з іншого розділу: окремий екран категорії на телефоні закритий, починаю з огляду
  if (phone()) resetDrill();
  render();
  if (changed) { paneIn(); scrollTo({ top: 0 }); }
}

export async function forget() {
  await idb.del(CACHE_KEY);
  S.raw = null;
  S.cap = null;
  S.pf = null;
  S.mp = null;
  S.bud.clear();
}
