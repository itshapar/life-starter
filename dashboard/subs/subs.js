// LIFE «Підписки»: що списується щомісяця чи щороку, хто платить і що можна скасувати.
// Дані: RPC subscriptions_overview(). Підписки знаходить
// subscriptions_detect() щоночі в банківських списаннях (cron life-subs-detect), правки робить бот.

const CACHE = 'life.subs.v1';
const PREFS = 'life.subs.prefs.v1';
const WHO = { me: 'Я', business: 'Бізнес', company: 'Компанія' };
const WHO_LONG = { me: 'зі своєї кишені', business: 'платить бізнес', company: 'платить компанія' };
const FILTERS = [['me', 'Мої'], ['business', 'Бізнес'], ['company', 'Компанія'], ['cancelled', 'Скасовані']];
const PERIOD = { month: 'щомісяця', year: 'щороку', week: 'щотижня' };
const LIVE = new Set(['active', 'trial', 'paused']);
// Схожі сервіси: якщо в одній групі дві живі підписки зі своєї кишені чи бізнесу, підказуємо
const OVERLAP = [
  { re: /spotify|apple music|youtube (premium|music)|deezer|tidal/i, why: 'музика: YouTube Premium уже має YouTube Music' },
  { re: /netflix|megogo|sweet\.?tv|disney|hbo|prime video|kyivstar tv/i, why: 'кіно й серіали' },
  { re: /openai|chatgpt|claude|openrouter|gemini|perplexity|midjourney|cursor|copilot/i, why: 'ШІ-асистенти' },
  { re: /icloud|google one|dropbox|onedrive/i, why: 'хмарне сховище' },
  { re: /figma|framer|webflow|canva|канва|adobe|sketch/i, why: 'дизайн-інструменти' },
];

let root, sb, MOCK, fake;
let D = null;
let err = null;
const S = { f: 'me', open: null, allUp: false };
try { Object.assign(S, JSON.parse(localStorage.getItem(PREFS) || '{}')); } catch { /* */ }
S.open = null;
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ f: S.f })); } catch { /* */ } };

// ---------- формат ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const grp = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const uah = (n) => `${grp(String(Math.round(n || 0)))} ₴`;
function money(a, c) {
  if (a == null) return '—';
  const s = Number.isInteger(+a) ? grp(String(+a)) : (+a).toFixed(2).replace('.', ',');
  if (c === 'USD') return `$${s}`;
  if (c === 'EUR') return `€${s}`;
  return `${s} ₴`;
}
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const WD = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const dt = (iso) => new Date(`${iso}T12:00:00Z`);
const dm = (iso) => { const d = dt(iso); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
const dmy = (iso, today) => (iso.slice(0, 4) === today.slice(0, 4) ? dm(iso) : `${dm(iso)} ${iso.slice(0, 4)}`);
const addDays = (iso, n) => { const d = dt(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const days = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
function step(iso, period) {
  const d = dt(iso);
  if (period === 'year') d.setUTCFullYear(d.getUTCFullYear() + 1);
  else if (period === 'week') d.setUTCDate(d.getUTCDate() + 7);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };

// ---------- дані ----------
function prep(raw) {
  const today = raw.today || new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
  const subs = (raw.subs || []).map((s) => {
    const ch = (s.charges || []).slice().sort((a, b) => (a.d < b.d ? 1 : -1));
    const same = ch.filter((c) => c.c === s.currency);
    const last = same[0] || null;
    const prev = same[1] || null;
    const near = (a, b) => b > 0 && Math.abs(a / b - 1) < 0.02;
    // сума щоразу різна (поповнення, оплата за використання): тоді «подорожчала» не показуємо
    const levels = [];
    for (const c of same.slice(0, 6)) {
      const l = levels.find((x) => near(c.a, x.a));
      if (l) l.n += 1; else levels.push({ a: c.a, n: 1 });
    }
    const variable = levels.length >= 3 && Math.max(...levels.map((l) => l.n)) <= 2;
    // «попередня ціна» = найчастіша серед 5 списань перед останнім (разове $12 між $20 не рахується)
    const before = [];
    for (const c of same.slice(1, 6)) {
      const l = before.find((x) => near(c.a, x.a));
      if (l) l.n += 1; else before.push({ a: c.a, n: 1 });
    }
    const usual = before.sort((x, y) => y.n - x.n)[0];
    let change = null;
    if (!variable && last && prev && usual && near(last.a, s.amount) && !near(last.a, usual.a)) change = { from: usual.a, to: last.a, on: last.d };
    // ціна рік тому, якщо відрізняється від нинішньої (навіть коли останні два списання однакові)
    const old = same.filter((c) => days(c.d, today) <= 400).pop();
    const yearAgo = !variable && old && last && old !== last && near(last.a, s.amount) && !near(last.a, old.a) ? old : null;
    const name = String(s.name || '').replace(/ · (\d+(?:\.\d+)?) (USD|EUR|UAH)$/, (m, a, c) => ` · ${money(+a, c)}`);
    return { ...s, name, ch, last, change, yearAgo, variable, live: LIVE.has(s.status) };
  });
  // Apple та інші списують кілька підписок одним платежем: «пропущена» може сидіти в чужому списанні
  for (const x of subs) {
    if (!(x.live && x.days_overdue > 0 && x.next_due)) continue;
    const base = baseOf(x);
    for (const o of subs) {
      if (o === x || baseOf(o) !== base || o.currency !== x.currency) continue;
      const c = o.ch.find((c) => Math.abs(days(c.d, x.next_due)) <= 3 && c.c === x.currency && !(Math.abs(c.a / (o.amount || 1) - 1) < 0.02) && c.a >= x.amount * 0.95);
      if (c) { x.bundled = { with: o.name, d: c.d, a: c.a, c: c.c }; break; }
    }
  }
  return { ...raw, today, subs };
}
// Значок сервісу: перша літера назви на плитці кольору розділу. Логотипів брендів стартер не везе (вони не під MIT).
// Свій: PNG 64×64 у subs/logos/<ключ>.png, ключ = перше слово назви латиницею в нижньому регістрі
// («ChatGPT Plus» → chatgpt.png). Картинка лягає поверх літери, без файлу зникає (data-drop).
const logoKey = (name) => String(name || '').toLowerCase().split(/[\s·(]+/)[0].replace(/[^a-z0-9.-]/g, '');
const logo = (s, small) => {
  const k = logoKey(s.name);
  const im = k.length > 1 ? `<img src="/subs/logos/${k}.png" alt="" loading="lazy" decoding="async" data-drop>` : '';
  return `<span class="sb-logo${small ? ' sm' : ''} letter" aria-hidden="true">${esc((String(s.name || '?').trim()[0] || '?').toUpperCase())}${im}</span>`;
};
const baseOf = (s) => String(s.name || '').toLowerCase().split(/[\s·(]+/)[0];

async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('subscriptions_overview');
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

// ---------- обчислення ----------
const mine = (s) => s.live && s.status !== 'paused';
function totals() {
  const t = { me: 0, business: 0, company: 0, n: { me: 0, business: 0, company: 0 }, usd: 0 };
  for (const s of D.subs) {
    if (!mine(s)) continue;
    t[s.paid_by] += s.monthly_uah || 0;
    t.n[s.paid_by] += 1;
    if (s.paid_by === 'me' && s.currency !== 'UAH') t.usd += s.monthly_uah || 0;
  }
  return t;
}

function upcoming(horizon = 30) {
  const end = addDays(D.today, horizon - 1);
  const out = [];
  for (const s of D.subs) {
    // давно не списувалась (можливо, вже скасована): у календар не йде, вона в підказках
    if (!mine(s) || !s.next_due || (s.days_overdue > 7 && !s.bundled)) continue;
    let d = s.next_due;
    // прострочені (мали списатись, але ще не було) у календар не йдуть: вони в підказках
    let guard = 0;
    while (d < D.today && guard++ < 60) d = step(d, s.period);
    while (d <= end && guard++ < 120) {
      out.push({ d, s, a: s.amount, u: (s.amount || 0) * (s.currency === 'UAH' ? 1 : (D.fx?.[s.currency] || 0)) });
      d = step(d, s.period);
    }
  }
  return out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (b.u - a.u)));
}

function hints() {
  const out = [];
  for (const s of D.subs) {
    if (s.charged_after_cancel) {
      out.push({ s, kind: 'bad', text: `Позначена скасованою${s.cancelled_on ? ` ${dmy(s.cancelled_on, D.today)}` : ''}, але ${dmy(s.charged_after_cancel, D.today)} знову списалось ${money(s.ch[0]?.a, s.ch[0]?.c)}. Перевір, чи підписка справді вимкнена, і попроси повернення.` });
    }
    if (mine(s) && s.days_overdue > 7 && s.bundled) {
      out.push({ s, kind: 'dup', text: `Окремого списання ${dmy(s.next_due, D.today)} не було, але того дня ${s.bundled.d === s.next_due ? '' : `(${dmy(s.bundled.d, D.today)}) `}пройшло ${money(s.bundled.a, s.bundled.c)} одним платежем (зараз приписаний до «${s.bundled.with}»). Схоже, кілька підписок списались разом і ця жива. Що це за тарифи, видно в налаштуваннях акаунта сервісу.` });
    } else if (mine(s) && s.days_overdue > 7) {
      out.push({ s, kind: 'warn', text: `Мала списатись ${dmy(s.next_due, D.today)}, а останнє списання було ${s.last_charge_on ? dmy(s.last_charge_on, D.today) : 'давно'}. Можливо, вже скасована або змінилась картка. Якщо так, скажи боту «${s.name} скасована».` });
    }
    if (mine(s) && s.status === 'trial') {
      out.push({ s, kind: 'warn', text: `Пробний період, перше платне списання ${dmy(s.next_due, D.today)}. Не потрібна, то скасуй до цього дня.` });
    }
  }
  // однакові назви: кілька підписок одного сервісу
  const live = D.subs.filter((s) => mine(s) && s.paid_by !== 'company');
  const byBase = {};
  for (const s of live) (byBase[baseOf(s)] ||= []).push(s);
  const seen = new Set();
  for (const list of Object.values(byBase)) {
    if (list.length < 2) continue;
    list.forEach((s) => seen.add(s.id));
    const total = list.reduce((a, s) => a + (s.monthly_uah || 0), 0);
    out.push({ s: list[0], kind: 'dup', text: `${list.length} ${plural(list.length, 'підписка', 'підписки', 'підписок')} одного сервісу: ${list.map((s) => `${esc(s.name)} ${money(s.amount, s.currency)}`).join(', ')}. Разом ${uah(total)} на місяць. Перевір, що це за тарифи і чи потрібні всі.`, raw: true });
  }
  for (const g of OVERLAP) {
    const list = live.filter((s) => g.re.test(s.name));
    if (list.length < 2 || list.every((s) => seen.has(s.id))) continue;
    const total = list.reduce((a, s) => a + (s.monthly_uah || 0), 0);
    out.push({ s: list[0], kind: 'dup', text: `Схожі сервіси (${g.why}): ${list.map((s) => esc(s.name)).join(', ')}. Разом ${uah(total)} на місяць. Чи потрібні всі?`, raw: true });
  }
  return out;
}

// ---------- розмітка ----------
function hero(t) {
  const all = t.me + t.business + t.company;
  const bar = all ? ['me', 'business', 'company'].filter((k) => t[k] > 0)
    .map((k) => `<i class="sb-seg ${k}" style="flex:${t[k].toFixed(0)}" title="${WHO_LONG[k]}: ${uah(t[k])}"></i>`).join('') : '';
  const usdShare = t.me ? Math.round((100 * t.usd) / t.me) : 0;
  return `<section class="card sb-hero sb-wide">
    <h2>Скільки коштують</h2>
    <div class="sb-hero-row">
      <div class="sb-main">
        <span class="sb-k">На місяць зі своєї кишені</span>
        <b class="sb-big">${uah(t.me)}</b>
        <span class="sb-sub">${uah(t.me * 12)} на рік · ${t.n.me} ${plural(t.n.me, 'підписка', 'підписки', 'підписок')}${usdShare >= 30 ? ` · ${usdShare}% у доларах, ціна росте з курсом` : ''}</span>
      </div>
      <div class="sb-side">
        <div><span class="sb-k">Бізнес</span><b>${uah(t.business)}</b><span class="sb-sub">на місяць · ${t.n.business}</span></div>
        <div><span class="sb-k">Платить компанія</span><b>${uah(t.company)}</b><span class="sb-sub">на місяць · ${t.n.company}</span></div>
      </div>
    </div>
    ${bar ? `<div class="sb-bar">${bar}</div><div class="sb-legend">${['me', 'business', 'company'].filter((k) => t[k] > 0).map((k) => `<span><i class="sb-dot ${k}"></i>${WHO_LONG[k]}</span>`).join('')}</div>` : ''}
  </section>`;
}

function calendar(list) {
  const horizon = 30;
  const byDay = {};
  for (const x of list) (byDay[x.d] ||= []).push(x);
  const cells = [];
  for (let i = 0; i < horizon; i++) {
    const d = addDays(D.today, i);
    const xs = byDay[d] || [];
    const sum = xs.reduce((a, x) => a + x.u, 0);
    const w = dt(d).getUTCDay();
    const mineSum = xs.filter((x) => x.s.paid_by === 'me').reduce((a, x) => a + x.u, 0);
    cells.push(`<div class="sb-cell${xs.length ? ' has' : ''}${mineSum ? ' me' : ''}${w === 0 || w === 6 ? ' we' : ''}${i === 0 ? ' today' : ''}" title="${dm(d)}${xs.length ? `: ${esc(xs.map((x) => `${x.s.name} ${money(x.a, x.s.currency)}`).join(', '))}` : ''}">
      <span class="sb-cd">${dt(d).getUTCDate()}</span>${xs.length ? `<span class="sb-cs">${sum >= 1000 ? `${(sum / 1000).toFixed(1).replace('.', ',')}к` : Math.round(sum)}</span>` : ''}
    </div>`);
  }
  const total = list.filter((x) => x.s.paid_by === 'me').reduce((a, x) => a + x.u, 0);
  const shown = S.allUp ? list : list.slice(0, 8);
  const rows = shown.map((x) => {
    const w = dt(x.d).getUTCDay();
    const inDays = days(D.today, x.d);
    const when = inDays === 0 ? 'сьогодні' : inDays === 1 ? 'завтра' : `${WD[w]}, через ${inDays} ${plural(inDays, 'день', 'дні', 'днів')}`;
    return `<li class="sb-up ${kls(x.s.paid_by)}"><span class="sb-ud"><b>${dm(x.d)}</b><small>${when}</small></span>
      <span class="sb-un">${logo(x.s, true)}${esc(x.s.name)}${x.s.paid_by !== 'me' ? ` <em class="sb-who ${kls(x.s.paid_by)}">${esc(WHO[x.s.paid_by] || x.s.paid_by)}</em>` : ''}</span>
      <span class="sb-ua">${money(x.a, x.s.currency)}${x.s.currency !== 'UAH' ? `<small>≈ ${uah(x.u)}</small>` : ''}</span></li>`;
  }).join('');
  return `<section class="card sb-cal sb-wide">
    <h2>Найближчі 30 днів</h2>
    <p class="sub">${list.length ? `${list.length} ${plural(list.length, 'списання', 'списання', 'списань')}, з них зі своєї кишені ${uah(total)}` : 'Жодного списання не очікується'}</p>
    <div class="sb-grid">${cells.join('')}</div>
    ${rows ? `<ul class="sb-ups">${rows}</ul>` : ''}
    ${list.length > 8 ? `<button type="button" class="sb-all" data-allup>${S.allUp ? 'Згорнути' : `Показати всі ${list.length}`}</button>` : ''}
  </section>`;
}

function hintsCard(hs) {
  if (!hs.length) return '';
  const cls = { bad: 'bad', warn: 'warn', dup: 'dup' };
  return `<section class="card sb-hints">
    <h2>Можна скасувати?</h2>
    <ul>${hs.map((h) => `<li class="${cls[h.kind]}"><b>${esc(h.s.name)}</b><span>${h.raw ? h.text : esc(h.text)}</span></li>`).join('')}</ul>
  </section>`;
}

function cardOf(s) {
  const t = D.today;
  const foreign = s.currency !== 'UAH';
  let next = '';
  if (s.status === 'cancelled') next = `скасована${s.cancelled_on ? ` ${dmy(s.cancelled_on, t)}` : ''}`;
  else if (s.status === 'paused') next = 'на паузі';
  else if (s.next_due && s.days_overdue > 0 && !s.bundled) next = `мала списатись ${dmy(s.next_due, t)}`;
  else if (s.bundled) next = `списалась разом з іншою ${dmy(s.bundled.d, t)}`;
  else if (s.next_due) {
    const n = days(t, s.next_due);
    next = `наступна ${dmy(s.next_due, t)}${n <= 7 ? ` <small>(${n === 0 ? 'сьогодні' : n === 1 ? 'завтра' : `за ${n} ${plural(n, 'день', 'дні', 'днів')}`})</small>` : ''}`;
  }
  const badges = [];
  if (s.change && s.change.to > s.change.from) badges.push(`<span class="sb-badge up">подорожчала з ${money(s.change.from, s.currency)}</span>`);
  else if (s.change) badges.push(`<span class="sb-badge down">подешевшала з ${money(s.change.from, s.currency)}</span>`);
  if (s.status === 'trial') badges.push('<span class="sb-badge warn">пробна</span>');
  if (s.live && s.days_overdue > 7 && !s.bundled) badges.push('<span class="sb-badge warn">давно не списувалась</span>');
  if (s.variable) badges.push('<span class="sb-badge">сума щоразу різна</span>');
  if (s.charged_after_cancel) badges.push('<span class="sb-badge bad">списалась після скасування</span>');
  const open = S.open === s.id;
  const hist = open ? `<ul class="sb-hist">${s.ch.slice(0, 24).map((c) => `<li><span>${dmy(c.d, t)}</span><span>${c.acc ? esc(c.acc) : ''}</span><b>${money(c.a, c.c)}</b>${c.c !== 'UAH' ? `<small>${uah(c.u)}</small>` : '<small></small>'}</li>`).join('')}</ul>
    ${s.ch.length > 24 ? `<p class="sb-more">і ще ${s.ch.length - 24}</p>` : ''}` : '';
  const yearLine = !s.change && s.yearAgo ? `<p class="sb-note">${s.yearAgo.a < s.last.a ? 'Подорожчала' : 'Подешевшала'} за рік: ${money(s.yearAgo.a, s.currency)} у ${MON[dt(s.yearAgo.d).getUTCMonth()]} → ${money(s.last.a, s.currency)}</p>` : '';
  return `<article class="sb-card ${kls(s.paid_by)}${s.live ? '' : ' off'}${open ? ' open' : ''}" data-id="${esc(s.id)}">
    <button type="button" class="sb-tap" data-open="${s.id}" aria-expanded="${open}">
      <span class="sb-top"><span class="sb-nm">${logo(s)}<b class="sb-name">${esc(s.name)}</b></span>${S.f === 'cancelled' ? `<em class="sb-who ${kls(s.paid_by)}">${esc(WHO[s.paid_by] || s.paid_by)}</em>` : ''}</span>
      <span class="sb-price"><b>${money(s.amount, s.currency)}</b><small>${PERIOD[s.period] || ''}</small></span>
      ${foreign || s.period !== 'month' ? `<span class="sb-uah">≈ ${uah(s.monthly_uah)} на місяць${s.period === 'year' ? '' : `, ${uah(s.yearly_uah)} на рік`}</span>` : `<span class="sb-uah">${uah(s.yearly_uah)} на рік</span>`}
      ${badges.length ? `<span class="sb-badges">${badges.join('')}</span>` : ''}
      <span class="sb-dates"><span>${s.last_charge_on ? `востаннє ${dmy(s.last_charge_on, t)}` : 'ще не списувалась'}</span><span>${next}</span></span>
    </button>
    ${s.note ? `<p class="sb-note">${esc(s.note)}</p>` : ''}
    ${yearLine}
    ${hist}
  </article>`;
}

function listCard() {
  const counts = {
    me: D.subs.filter((s) => s.live && s.paid_by === 'me').length,
    business: D.subs.filter((s) => s.live && s.paid_by === 'business').length,
    company: D.subs.filter((s) => s.live && s.paid_by === 'company').length,
    cancelled: D.subs.filter((s) => !s.live).length,
  };
  const pick = S.f === 'cancelled' ? D.subs.filter((s) => !s.live) : D.subs.filter((s) => s.live && s.paid_by === S.f);
  pick.sort((a, b) => (S.f === 'cancelled' ? ((b.last_charge_on || '') > (a.last_charge_on || '') ? 1 : -1) : (b.monthly_uah || 0) - (a.monthly_uah || 0)));
  const empty = {
    me: 'Особистих підписок не знайдено.',
    business: 'Бізнес-підписок зараз немає.',
    company: 'Підписок, які оплачує компанія, немає.',
    cancelled: 'Скасованих підписок немає.',
  };
  return `<section class="card sb-list sb-full">
    <div class="sb-head"><h2>Усі підписки</h2>
      <div class="seg sb-seg" role="tablist">${FILTERS.map(([k, l]) => `<button type="button" data-f="${k}" class="${S.f === k ? 'on' : ''}">${l}<span class="n">${counts[k]}</span></button>`).join('')}</div>
    </div>
    ${pick.length ? `<div class="sb-cards">${pick.map(cardOf).join('')}</div>` : `<p class="empty">${empty[S.f]}</p>`}
    ${S.f === 'cancelled' && pick.length ? `<p class="sb-saved">Скасовані раніше коштували б ${uah(pick.reduce((a, s) => a + (s.monthly_uah || 0), 0))} на місяць.</p>` : ''}
  </section>`;
}

function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити підписки: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const t = totals();
  const fx = D.fx?.USD ? `$1 = ${D.fx.USD.toFixed(2).replace('.', ',')} ₴` : '';
  root.innerHTML = `<div class="sb">
    ${err ? `<p class="sb-warn">Показую збережене: ${esc(err)}</p>` : ''}
    <div class="sb-layout">
      ${hero(t)}
      ${hintsCard(hints())}
      ${calendar(upcoming())}
      ${listCard()}
    </div>
    <p class="sb-foot">Підписки шукаю щоночі в банківських списаннях за 13 місяців: той самий сервіс, схожа сума, раз на місяць чи на рік. Валютні перераховано за курсом НБУ (${fx}). Додати, скасувати чи виправити можна в боті: «Netflix 279 ₴ щомісяця», «Spotify скасував», «це не підписка».</p>
  </div>`;
}

function bind() {
  root.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]');
    if (f) { S.f = f.dataset.f; S.open = null; savePrefs(); render(); return; }
    if (e.target.closest('[data-allup]')) { S.allUp = !S.allUp; render(); return; }
    const o = e.target.closest('[data-open]');
    if (o) { const id = +o.dataset.open; S.open = S.open === id ? null : id; render(); }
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
  render();
  if (!MOCK) load();
}

export function forget() {
  try { localStorage.removeItem(CACHE); } catch { /* */ }
  D = null;
}
