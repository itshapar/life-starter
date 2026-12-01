// Вкладка «Вага» в «Здоров'ї»: ваги Xiaomi → Zepp Life → «Здоров'я» → Health Auto Export.
// Дані: RPC body_overview(), у демо: /demo/weight.json (tools/demo_weight.py).
// Zepp Life передає в «Здоров'я» лише вагу, відсоток жиру, суху масу й ІМТ; м'язи, кістки, воду, вісцеральний жир
// і вік тіла видно лише в самому Zepp Life.
// Одна вага на день: перше зважування дня (ранок). Тренд = згладжена вага (як у Hacker's Diet: 10 % на день),
// темп = нахил прямої за 28 днів, коридор = ціль body_goals від першого зважування.
// Корекція норми як у CLAUDE.md: раз на 2-3 тижні за середньою вагою тижня, менше 0,3 кг → мінус 150 ккал, понад 1 кг → плюс 150.

const CACHE = 'life.weight.v1';
const PREFS = 'life.weight.prefs';
const TZ = 'Europe/Kyiv';
const ALPHA = 0.1;       // згладжування тренду за день
const RATE_DAYS = 28;    // вікно темпу
const RATE_MIN_N = 3;    // стільки зважувань треба для темпу (зважування раз на тиждень)
const AHEAD = 14;        // на скільки днів уперед малювати коридор

let root, sb, MOCK, fake;
let STEPS = 8000; // ціль кроків з dashboard().targets.steps (через lib), запасна 8 000
let D = null;
let err = null;
let loading = false;
let tipEl = null;
let ro = null;
let lastW = 0;
const S = { range: 90, tips: [] };
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if ([30, 90, 0].includes(p.range)) S.range = p.range; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ range: S.range })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const day = (s) => new Date(`${s}T12:00:00`);
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return iso(d); };
const diffDays = (a, b) => Math.round((day(b) - day(a)) / 864e5);
const dd = (s) => `${String(day(s).getDate()).padStart(2, '0')}.${String(day(s).getMonth() + 1).padStart(2, '0')}`;
const fmtTime = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const num = (x, k = 1) => (x == null || Number.isNaN(+x) ? '–' : Number(x).toFixed(k).replace('.', ','));
const int = (x) => (x == null ? '–' : Math.round(x).toLocaleString('uk-UA').replace(/ /g, ' '));
const sgn = (x, k = 1) => (x == null ? '–' : `${x > 0 ? '+' : x < 0 ? '−' : '±'}${num(Math.abs(x), k)}`);
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const mean = (a) => { const v = a.filter((x) => x != null && !Number.isNaN(+x)).map(Number); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
// понеділок тижня
const monday = (s) => { const d = day(s); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return iso(d); };

// лінійні іконки 24×24 у стилі ICONS дашборда (обведення 1,7, круглі кінці)
const ICON = {
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4.5"/><path d="M8 10.5a4.6 4.6 0 0 1 8 0M12 10.5l1.6-2.3"/>',
  flag: '<path d="M6 20.5v-16M6 4.5h11.5l-2.6 4 2.6 4H6"/>',
  gauge: '<path d="M4 16.5a8 8 0 1 1 16 0"/><path d="M12 16.5l3.8-4.6"/><circle cx="12" cy="16.5" r="1.2"/>',
  chart: '<path d="M3.5 20h17M4.5 15.5l4.5-5 3.6 3 6.9-7.5"/>',
  phone: '<rect x="6.5" y="3" width="11" height="18" rx="2.6"/><path d="M10.5 18h3"/>',
  pie: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12l6.1 5.9"/>',
  food: '<path d="M7 3.5v17M4.5 3.5v4.2a2.5 2.5 0 0 0 5 0V3.5M16.5 20.5v-17c-2.2 1-3.6 3.6-3.6 7.2v3.3h3.6"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  ok: '<path d="M6.5 12.5l3.6 3.6 7.4-8.2"/>',
  warn: '<path d="M12 6.5v7M12 17.3v.2"/>',
  bad: '<path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6"/>',
  wait: '<path d="M12 7V12l3.2 2.2"/>',
};
const ico = (k, c = 'wt-i') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const h2 = (k, t) => `<h2 class="wt-h2"><span class="wt-hi">${ico(k, '')}</span>${t}</h2>`;
const tip = (html) => { S.tips.push(html); return `data-ti="${S.tips.length - 1}"`; };

// плашка «що це означає»: good / warn / bad, wait = даних ще мало
const ST = { good: ['ok', 'Добре'], warn: ['warn', 'Увага'], bad: ['bad', 'Погано'], wait: ['wait', 'Ще рано'] };
const say = (cls, text, title) => `<div class="wt-st ${cls}"><span class="wt-st-i">${ico(ST[cls][0], '')}</span><p><b>${title || ST[cls][1]}.</b> ${text}</p></div>`;

// горизонтальна шкала із зонами: marks kind 'now' підпис зверху, 'prev' знизу
function scale({ min, max, zones, ticks, marks, label }) {
  const p = (v) => Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
  const al = (q) => (q < 12 ? 'l' : q > 88 ? 'r' : '');
  const mk = (m) => `<span class="wt-sc-m ${m.kind} ${al(p(m.v))}" style="left:${p(m.v)}%">${m.label}</span>`;
  const top = marks.filter((m) => m.kind === 'now'), bot = marks.filter((m) => m.kind !== 'now');
  return `<div class="wt-sc" role="img" aria-label="${esc(label)}">
    ${top.length ? `<div class="wt-sc-row">${top.map(mk).join('')}</div>` : ''}
    <div class="wt-sc-bar">${zones.map(([a, b, c]) => `<i class="${c}" style="left:${p(a)}%;width:${p(b) - p(a)}%"></i>`).join('')}${marks.map((m) => `<s class="${m.kind}" style="left:${p(m.v)}%"></s>`).join('')}</div>
    ${bot.length ? `<div class="wt-sc-row bot">${bot.map(mk).join('')}</div>` : ''}
    <div class="wt-sc-ticks">${ticks.map(([v, t]) => `<span class="${al(p(v))}" style="left:${p(v)}%">${t}</span>`).join('')}</div>
  </div>`;
}

// найближча субота (якщо сьогодні субота і вже зважився, то наступна)
const nextSat = (s, skipToday) => { let n = (6 - day(s).getDay() + 7) % 7; if (!n && skipToday) n = 7; return addDays(s, n); };
const dmy = (s) => `${dd(s)}.${s.slice(0, 4)}`;

// ---------- дані ----------

async function load() {
  if (loading) return;
  loading = true;
  try {
    if (MOCK) {
      D = prep(await fake());
    } else {
      const { data, error } = await sb.rpc('body_overview');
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
  const n = (x) => (x == null || x === '' ? null : Number(x));
  d.today ||= iso(new Date());
  d.goal ||= { since: d.today, rate_min: 0.4, rate_max: 0.7 };
  d.goal.rate_min = n(d.goal.rate_min) ?? 0.4;
  d.goal.rate_max = n(d.goal.rate_max) ?? 0.7;
  d.goal.target_weight = n(d.goal.target_weight);
  d.target ||= {};
  const all = (d.weighings || []).map((w) => ({ ...w, weight: n(w.weight), fat_pct: n(w.fat_pct), lean: n(w.lean), bmi: n(w.bmi) }))
    .filter((w) => w.weight != null).sort((a, b) => (a.ts < b.ts ? -1 : 1));
  d.count = all.length;
  // одна вага на день: перше зважування (ранок)
  const by = new Map();
  for (const w of all) if (!by.has(w.day)) by.set(w.day, w);
  d.W = [...by.values()];
  d.by = by;
  d.days = new Map((d.days || []).map((x) => [x.day, { kcal: n(x.kcal), protein: n(x.protein), meals: n(x.meals) || 0, steps: n(x.steps) }]));
  // тренд по кожному календарному дню від першого зважування до сьогодні
  d.trend = new Map();
  if (d.W.length) {
    let t = d.W[0].weight, prev = d.W[0].day;
    for (let s = d.W[0].day; s <= d.today; s = addDays(s, 1)) {
      const w = by.get(s);
      if (w) { const a = 1 - (1 - ALPHA) ** Math.max(1, diffDays(prev, s)); t += a * (w.weight - t); prev = s; }
      d.trend.set(s, t);
    }
  }
  d.first = d.W[0] || null;
  d.last = d.W.at(-1) || null;
  d.rate = rate(d.W, d.today);
  // показники зі скріна Zepp Life (Apple Health їх не має): вісцеральний жир, м'язи, вода, кістки, білок, обмін
  d.X = (d.extras || []).map((x) => ({ ...x, visceral: n(x.visceral), muscle: n(x.muscle), water: n(x.water), bone: n(x.bone), protein: n(x.protein), bmr: n(x.bmr) }))
    .sort((a, b) => (a.ts < b.ts ? -1 : 1));
  return d;
}

// нахил прямої за RATE_DAYS днів, кг на тиждень (мінус = худну)
function rate(W, today) {
  const from = addDays(today, -RATE_DAYS);
  const pts = W.filter((w) => w.day > from);
  if (pts.length < RATE_MIN_N || diffDays(pts[0].day, pts.at(-1).day) < 14) return null;
  const xs = pts.map((w) => diffDays(pts[0].day, w.day)), ys = pts.map((w) => w.weight);
  const mx = mean(xs), my = mean(ys);
  let a = 0, b = 0;
  xs.forEach((x, i) => { a += (x - mx) * (ys[i] - my); b += (x - mx) ** 2; });
  return b ? (a / b) * 7 : null;
}

// межі коридору на день s: [повільно, швидко] від першого зважування
function corridor(s) {
  if (!D.first) return null;
  const wk = diffDays(D.first.day, s) / 7;
  if (wk < 0) return null;
  return [D.first.weight - D.goal.rate_min * wk, D.first.weight - D.goal.rate_max * wk];
}

function rateStatus(r) {
  if (r == null) return null;
  const loss = -r;
  if (loss > 1) return { cls: 'bad', k: 'fast', text: 'швидше за план: ризик втратити м\'язи' };
  if (loss > D.goal.rate_max) return { cls: 'warn', k: 'quick', text: 'трохи швидше за коридор' };
  if (loss >= D.goal.rate_min) return { cls: 'good', k: 'ok', text: 'у коридорі' };
  if (loss >= 0.1) return { cls: 'warn', k: 'slow', text: 'повільніше за коридор' };
  return { cls: 'bad', k: 'stall', text: 'вага стоїть або росте' };
}

// де останнє зважування відносно коридору плану (тренд при зважуванні раз на тиждень відстає на тиждень)
function planStatus() {
  const l = D.last, c = corridor(l.day);
  if (!c || D.W.length < 3 || diffDays(D.first.day, l.day) < 14) {
    return { cls: 'wait', text: 'Зелена смуга показує, де маєш бути за планом. Відхилення видно після 2-3 тижнів зважувань.' };
  }
  const v = `Зважування ${dd(l.day)} ${num(l.weight)} кг`, band = `план ${num(c[1])}-${num(c[0])} кг`;
  if (l.weight > c[0] + 1) return { cls: 'bad', text: `${v}, вище плану на ${num(l.weight - c[0])} кг (${band}). Перевір, чи вся їжа записана, і кроки.` };
  if (l.weight > c[0] + 0.4) return { cls: 'warn', text: `${v}, трохи вище плану (${band}). Поки це в межах води, дивись наступні 1-2 тижні.` };
  if (l.weight < c[1] - 0.5) return { cls: 'warn', text: `${v}, нижче плану (${band}): худнеш швидше. Стеж, щоб не йшла суха маса.` };
  return { cls: 'good', text: `${v}, у коридорі (${band}).` };
}

// тижні пн-нд від першого зважування
function weeks() {
  if (!D.first) return [];
  const out = [];
  for (let m = monday(D.first.day); m <= D.today; m = addDays(m, 7)) {
    const ds = Array.from({ length: 7 }, (_, i) => addDays(m, i)).filter((s) => s <= D.today);
    const ws = ds.map((s) => D.by.get(s)).filter(Boolean);
    const food = ds.map((s) => D.days.get(s)).filter((x) => x && x.meals > 0);
    const steps = ds.map((s) => D.days.get(s)?.steps).filter((x) => x != null);
    out.push({
      mon: m, sun: addDays(m, 6), full: addDays(m, 6) < D.today, days: ds.length,
      n: ws.length, avg: mean(ws.map((w) => w.weight)), fat: mean(ws.map((w) => w.fat_pct)),
      foodDays: food.length, kcal: mean(food.map((x) => x.kcal)), protein: mean(food.map((x) => x.protein)),
      steps: mean(steps),
    });
  }
  out.forEach((w, i) => { const p = out[i - 1]; w.delta = p && p.avg != null && w.avg != null ? w.avg - p.avg : null; });
  return out;
}

// ---------- сторінка ----------

function render() {
  if (!root) return;
  S.tips = [];
  const box = root.querySelector('.wt');
  if (!D) {
    box.innerHTML = err
      ? `<section class="card"><p class="empty">Не вдалось завантажити вагу: ${esc(err)}</p></section>`
      : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  lastW = root.clientWidth;
  if (!D.W.length) {
    box.innerHTML = `<section class="card"><div class="wt-head">${h2('scale', 'Вага')}</div><p class="wt-sub">Зважувань ще немає. Стань на ваги, відкрий Zepp Life, і за кілька хвилин вага приїде через Health Auto Export.</p></section>`;
    return;
  }
  const W = weeks();
  box.innerHTML = `
    ${err ? `<p class="wt-warn">Не вдалось оновити: ${esc(err)}. Показую збережене.</p>` : ''}
    <div class="wt-grid">
      ${heroCard()}
      ${goalCard()}
      ${paceCard()}
      ${chartCard()}
      ${zeppCard()}
      ${compCard()}
      ${normCard(W)}
      ${weeksCard(W)}
    </div>
    <p class="wt-foot">Ваги Xiaomi через Zepp Life і Health Auto Export. Відсоток жиру й суху масу ваги оцінюють за опором тіла: вони скачуть від води, їжі й тренування на 1-2 %, тож дивись на тренд за 2-3 тижні, а не на один ранок. Зважуйся раз на тиждень, у суботу зранку: напередодні легка вечеря без солоного й алкоголю, вранці після туалету, до їжі, босоніж. Вісцеральний жир, м'язи, воду, кістки, білок і обмін Apple Health не приймає: вони потрапляють сюди зі скріна Zepp Life, який ти скидаєш боту чи Claude. Це не медичний висновок.</p>`;
}

const Wd = (full) => {
  const w = root.clientWidth || 360;
  const two = w >= 760;
  return Math.max(260, Math.round((full || !two ? w : (w - 12) / 2) - 34));
};

function heroCard() {
  const l = D.last, prev = D.W.at(-2);
  const t = D.trend.get(D.today) ?? l.weight;
  const st = rateStatus(D.rate);
  const fromStart = D.W.length > 1 ? t - D.first.weight : null;
  const height = l.bmi ? Math.sqrt(l.weight / l.bmi) * 100 : null;
  const when = l.day === D.today ? 'сьогодні' : l.day === addDays(D.today, -1) ? 'вчора' : dd(l.day);
  const fatKg = l.fat_pct != null ? (l.weight * l.fat_pct) / 100 : null;
  const sat = nextSat(D.today, D.by.has(D.today));
  const bmiCls = l.bmi == null ? 'm' : l.bmi < 18.5 || l.bmi >= 30 ? 'bad' : l.bmi >= 25 ? 'warn' : 'good';
  return `<section class="card wt-full wt-hero">
    <div class="wt-head">${h2('scale', 'Вага зараз')}<span class="wt-count">${D.count} ${plural(D.count, 'зважування', 'зважування', 'зважувань')} · наступне сб ${dd(sat)}</span></div>
    <div class="wt-big"><b>${num(l.weight)}<small> кг</small></b>
      <span>${when}, ${fmtTime.format(new Date(l.ts))}${prev ? ` · <span class="${l.weight < prev.weight ? 'good' : 'm'}">${sgn(l.weight - prev.weight)} кг</span> від ${dd(prev.day)}` : ''}</span></div>
    ${heroSay(sat)}
    <div class="wt-tiles">
      <div class="wt-tile"><span class="lbl">Тренд</span><b>${num(t)}<small> кг</small></b><small class="m">згладжена вага</small></div>
      <div class="wt-tile ${st?.cls || ''}"><span class="lbl">Темп</span><b>${D.rate == null ? '–' : `${sgn(D.rate)}<small> кг/тиж</small>`}</b><small class="${st ? st.cls : 'm'}">${st ? st.text : `рахую після ${RATE_MIN_N} зважувань за 10+ днів`}</small></div>
      <div class="wt-tile"><span class="lbl">Від старту</span><b>${fromStart == null ? '–' : `${sgn(fromStart)}<small> кг</small>`}</b><small class="m">з ${dd(D.first.day)}, ${num(D.first.weight)} кг</small></div>
      <div class="wt-tile"><span class="lbl">Жир</span><b>${num(l.fat_pct)}<small> %</small></b><small class="m">${fatKg != null ? `≈ ${num(fatKg)} кг жиру` : 'немає з ваг'}</small></div>
      <div class="wt-tile"><span class="lbl">Суха маса</span><b>${num(l.lean)}<small> кг</small></b><small class="m">м'язи, кістки, вода</small></div>
      <div class="wt-tile"><span class="lbl">ІМТ</span><b>${num(l.bmi)}</b><small class="${bmiCls}">норма 18,5-25${height ? `<span class="m"> · зріст ≈ ${Math.round(height)} см</span>` : ''}</small></div>
    </div>
  </section>`;
}

// що означає остання зміна: порівнюю з зважуванням хоча б 5 днів тому (зважування раз на тиждень)
function heroSay(sat) {
  const l = D.last, ago = diffDays(l.day, D.today);
  if (ago >= 8) return say(ago >= 14 ? 'bad' : 'warn', `Останнє зважування ${ago} ${plural(ago, 'день', 'дні', 'днів')} тому. Стань на ваги в суботу ${dd(sat)} зранку, до їжі.`);
  if (D.W.length < 2) return say('wait', `Це точка старту. Наступне зважування в суботу ${dd(sat)} зранку: тоді буде видно першу зміну.`);
  const ref = [...D.W].reverse().find((w) => diffDays(w.day, l.day) >= 5) || D.W.at(-2);
  const d = l.weight - ref.weight, per = (d / Math.max(1, diffDays(ref.day, l.day))) * 7;
  const from = `${sgn(d)} кг від ${dd(ref.day)}`;
  if (per < -1) return say('warn', `${from}: швидше за план. Частина цього вода, дивись на тренд.`);
  if (per <= -0.3) return say('good', `${from}: так і має йти.`);
  if (per > 0.2) return say('warn', `${from}. Одне зважування гойдають вода й сіль: висновок за трендом 2-3 тижнів.`);
  return say('warn', `${from}, майже без змін. Один тиждень ще нічого не значить, дивись на тренд.`);
}

function goalCard() {
  const tw = D.goal.target_weight, s0 = D.first.weight, t = D.last.weight;
  const head = `<div class="wt-head">${h2('flag', 'До цілі')}<span class="wt-count">старт ${dd(D.first.day)}, ${num(s0)} кг</span></div>`;
  if (!tw || tw >= s0) {
    return `<section class="card wt-half">${head}
      <div class="wt-num"><b>${sgn(t - s0)}<small> кг</small></b><span>від старту</span></div>
      ${say('wait', 'Ціль ваги ще не задана. Скажи Claude число, наприклад «ціль 76 кг», і тут з\'явиться шкала й орієнтовна дата.', 'Ціль не задана')}
    </section>`;
  }
  const total = s0 - tw, done = s0 - t, left = t - tw;
  const P = (v) => Math.max(0, Math.min(100, ((s0 - v) / total) * 100));
  const pct = P(t), c = corridor(D.last.day);
  const plan = c ? `<i class="plan" style="left:${P(c[0])}%;width:${Math.max(1.5, P(c[1]) - P(c[0]))}%"></i>` : '';
  const eta = (r) => (r > 0 ? addDays(D.today, Math.ceil((left / r) * 7)) : null);
  const e1 = eta(D.goal.rate_max), e2 = eta(D.goal.rate_min);
  const rs = rateStatus(D.rate);
  let st;
  if (left <= 0) st = say('good', 'Ціль досягнута. Далі завдання втримати вагу: норму можна підняти до підтримки, обговори з Claude.', 'Ціль є');
  else if (!rs) st = say('wait', `Лишилось ${num(left)} кг. За коридором це ${dmy(e1)}-${dmy(e2)}; точнішу дату дам, коли буде темп.`);
  else if (-D.rate < 0.1) st = say('bad', `Лишилось ${num(left)} кг, а вага зараз не йде вниз, тож дати немає. За коридором було б ${dmy(e1)}-${dmy(e2)}.`);
  else st = say(rs.cls, `Лишилось ${num(left)} кг. Поточним темпом приблизно ${dmy(eta(-D.rate))}${rs.k === 'ok' ? '' : `, за коридором ${dmy(e1)}-${dmy(e2)}`}.`);
  return `<section class="card wt-half">${head}
    <div class="wt-num"><b>${num(Math.max(0, (done / total) * 100), 0)}<small> %</small></b><span>${done > 0 ? `мінус ${num(done)} кг з ${num(total)}` : `ще ${num(total)} кг до цілі`}</span></div>
    <div class="wt-prog" role="img" aria-label="Від ${num(s0)} кг до цілі ${num(tw)} кг, пройдено ${num(pct, 0)} %">
      <div class="wt-prog-bar"><i class="fill" style="width:${pct}%"></i>${plan}<s style="left:${pct}%"></s></div>
      <div class="wt-prog-lab"><span>старт <b>${num(s0)}</b></span><span>зараз <b>${num(t)}</b></span><span>ціль <b>${num(tw)}</b></span></div>
    </div>
    ${c ? '<div class="wt-legend"><span><i class="fillk"></i>пройдено</span><span><i class="bandi"></i>де маєш бути за планом</span></div>' : ''}
    ${st}
  </section>`;
}

function paceCard() {
  const mn = D.goal.rate_min, mx = D.goal.rate_max, rs = rateStatus(D.rate);
  const n = D.W.filter((w) => w.day > addDays(D.today, -RATE_DAYS)).length;
  const head = `<div class="wt-head">${h2('gauge', 'Темп')}<span class="wt-count">за ${RATE_DAYS} днів · ${n} ${plural(n, 'зважування', 'зважування', 'зважувань')}</span></div>`;
  const sc = scale({
    min: -0.4, max: 1.4,
    zones: [[-0.4, 0.1, 'bad'], [0.1, mn, 'warn'], [mn, mx, 'good'], [mx, 1, 'warn'], [1, 1.4, 'bad']],
    ticks: [[0, '0'], [mn, `−${num(mn)}`], [mx, `−${num(mx)}`], [1, '−1']],
    marks: D.rate == null ? [] : [{ v: Math.max(-0.4, Math.min(1.4, -D.rate)), label: `зараз ${sgn(D.rate)}`, kind: 'now' }],
    label: `Темп ${D.rate == null ? 'ще не порахований' : `${sgn(D.rate)} кг на тиждень`}, коридор мінус ${num(mn)}-${num(mx)}`,
  });
  const est = [addDays(D.first.day, 14), nextSat(D.today, D.by.has(D.today))].sort().at(-1);
  const T = {
    ok: `У коридорі мінус ${num(mn)}-${num(mx)} кг на тиждень: іде жир, без голоду. Нічого не міняй.`,
    quick: 'Трохи швидше за коридор. Перевір, що їси досить і білок 150 г: швидше не треба.',
    fast: 'Понад кілограм на тиждень: так іде й м\'язова маса. Правило каже плюс 150 ккал, тримай білок і силові.',
    slow: 'Повільніше за коридор. Спершу перевір, чи вся їжа записана; норму міняє лише правило двох тижнів.',
    stall: 'Вага стоїть або росте. Подивись записи їжі й кроки за тиждень; одне зважування ще не вирок.',
  };
  return `<section class="card wt-half">${head}
    <div class="wt-num"><b>${D.rate == null ? '–' : sgn(D.rate)}<small> кг/тиж</small></b><span class="${rs ? rs.cls : 'm'}">${rs ? rs.text : 'ще рахую'}</span></div>
    ${sc}
    <div class="wt-sc-ends"><span>набираю</span><span>худну швидше</span></div>
    ${rs ? say(rs.cls, T[rs.k]) : say('wait', `Темп рахую після ${RATE_MIN_N} зважувань за 14+ днів, орієнтовно з ${dd(est)}. Коридор мінус ${num(mn)}-${num(mx)} кг на тиждень.`)}
  </section>`;
}

const seg = () => `<div class="seg wt-seg">${[30, 90, 0].map((r) => `<button type="button" data-range="${r}" class="${S.range === r ? 'on' : ''}">${r ? `${r} дн.` : 'Усе'}</button>`).join('')}</div>`;

function chartCard() {
  const end = addDays(D.today, AHEAD);
  const start = S.range ? (addDays(D.today, -S.range + 1) < D.first.day ? D.first.day : addDays(D.today, -S.range + 1)) : D.first.day;
  const span = Math.max(7, diffDays(start, end));
  const w = Wd(true), h = 220, l = 38, r = 12, t = 14, b = 24;
  const x = (s) => l + ((w - l - r) * diffDays(start, s)) / span;
  const ws = D.W.filter((p) => p.day >= start);
  const cor = [];
  for (let s = start; s <= end; s = addDays(s, 1)) { const c = corridor(s); if (c) cor.push([s, c]); }
  const vals = [...ws.map((p) => p.weight), ...cor.flatMap(([, c]) => c)];
  if (D.goal.target_weight && D.goal.target_weight > Math.min(...vals) - 3) vals.push(D.goal.target_weight);
  let lo = Math.floor((Math.min(...vals) - 0.4) * 2) / 2, hi = Math.ceil((Math.max(...vals) + 0.4) * 2) / 2;
  if (hi - lo < 3) { const c = (hi + lo) / 2; lo = Math.floor((c - 1.5) * 2) / 2; hi = lo + 3; }
  const y = (v) => t + (h - t - b) * (1 - (v - lo) / (hi - lo));
  const stepY = hi - lo > 8 ? 2 : hi - lo > 4 ? 1 : 0.5;
  let grid = '';
  for (let v = Math.ceil(lo / stepY) * stepY; v <= hi + 1e-9; v += stepY) grid += `<line class="g" x1="${l}" x2="${w - r}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${l - 6}" y="${y(v) + 4}" text-anchor="end">${num(v, stepY < 1 ? 1 : 0)}</text>`;
  const labs = Math.max(2, Math.floor((w - l) / 56));
  const every = Math.max(1, Math.ceil(span / labs));
  let xl = '';
  for (let i = 0; i <= span; i += every) { const s = addDays(start, i); xl += `<text class="ax" x="${x(s)}" y="${h - 6}" text-anchor="middle">${dd(s)}</text>`; }
  const band = cor.length > 1 ? `<polygon class="band" points="${[...cor.map(([s, c]) => `${x(s)},${y(c[0])}`), ...[...cor].reverse().map(([s, c]) => `${x(s)},${y(c[1])}`)].join(' ')}"/>` : '';
  const future = `<rect class="fut" x="${x(D.today)}" y="${t}" width="${Math.max(0, x(end) - x(D.today))}" height="${h - t - b}"/><text class="ax fut-l" x="${(x(D.today) + x(end)) / 2}" y="${t + 12}" text-anchor="middle">далі</text>`;
  const tr = [];
  for (let s = start; s <= D.today; s = addDays(s, 1)) { const v = D.trend.get(s); if (v != null) tr.push(`${x(s)},${y(v)}`); }
  const goalLine = D.goal.target_weight && D.goal.target_weight >= lo ? `<line class="goal" x1="${l}" x2="${w - r}" y1="${y(D.goal.target_weight)}" y2="${y(D.goal.target_weight)}"/>` : '';
  const hitW = Math.max(10, (w - l - r) / span);
  const dots = ws.map((p) => {
    const tv = D.trend.get(p.day), c = corridor(p.day);
    const html = `<b>${dd(p.day)}</b> · ${fmtTime.format(new Date(p.ts))}<br>${num(p.weight)} кг${tv != null ? ` · тренд ${num(tv)}` : ''}${p.fat_pct != null ? `<br>жир ${num(p.fat_pct)} % · суха ${num(p.lean)} кг` : ''}${c ? `<br><span class="m">коридор ${num(c[1])}-${num(c[0])} кг</span>` : ''}`;
    return `<circle class="pt" cx="${x(p.day)}" cy="${y(p.weight)}" r="3.5"/><rect class="hit" x="${x(p.day) - hitW / 2}" y="${t}" width="${hitW}" height="${h - t - b}" ${tip(html)}/>`;
  }).join('');
  const c14 = corridor(end);
  const ps = planStatus();
  return `<section class="card wt-full">
    <div class="wt-head">${h2('chart', 'Вага по днях')}${seg()}</div>
    <svg class="wt-chart" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Вага по днях, тренд і коридор темпу">
      ${band}${future}${grid}${xl}${goalLine}
      ${tr.length > 1 ? `<polyline class="tr" points="${tr.join(' ')}"/>` : ''}
      ${dots}
    </svg>
    <div class="wt-legend"><span><i class="dot"></i>зважування</span><span><i class="ln"></i>тренд</span><span><i class="bandi"></i>коридор ${num(D.goal.rate_min)}-${num(D.goal.rate_max)} кг/тиж</span>${D.goal.target_weight ? '<span><i class="ln dash"></i>ціль</span>' : ''}</div>
    ${say(ps.cls, `${ps.text}${c14 ? ` За планом на ${dd(end)}: ${num(c14[1])}-${num(c14[0])} кг.` : ''}`)}
  </section>`;
}

// показники зі скріна Zepp Life: останній скрін і зміна від попереднього; вісцеральний жир головний (норма Xiaomi до 9)
const ZX = [
  ['visceral', 'Вісцеральний жир', '', 0, -1, (v) => (v <= 9 ? 'норма до 9' : 'вище норми, мета 9 і нижче')],
  ['muscle', 'М\'язи', ' кг', 1, 1, () => 'разом з водою в м\'язах'],
  ['water', 'Вода', ' %', 1, 1, () => 'частка ваги'],
  ['protein', 'Білок', ' %', 1, 1, () => 'частка ваги'],
  ['bone', 'Кістки', ' кг', 2, 0, () => 'майже не міняється'],
  ['bmr', 'Базовий обмін', ' ккал', 0, 0, () => 'у спокої за добу'],
];
function zeppCard() {
  const l = D.X.at(-1), p = D.X.at(-2);
  const head = `<div class="wt-head">${h2('phone', 'Зі скріна Zepp Life')}<span class="wt-count">${l ? `${dd(l.day)}${l.body_type ? ` · статура «${esc(l.body_type)}»` : ''}` : 'ще не було'}</span></div>`;
  if (!l) return `<section class="card wt-full">${head}${say('wait', 'Після суботнього зважування скинь скрін екрана з усіма показниками боту в Telegram чи Claude: вісцеральний жир, м\'язи, вода, кістки, білок і обмін з\'являться тут.', 'Скріна ще немає')}</section>`;
  const ago = diffDays(l.day, D.today);
  const tiles = ZX.filter(([k]) => k !== 'visceral' && l[k] != null).map(([k, label, unit, dig, better, hint]) => {
    const d = p && p[k] != null ? l[k] - p[k] : null;
    const cls = d == null || !better || Math.abs(d) < 10 ** -dig ? 'm' : d * better > 0 ? 'good' : 'warn';
    return `<div class="wt-tile"><span class="lbl">${label}</span><b>${k === 'bmr' ? int(l[k]) : num(l[k], dig)}<small>${unit}</small></b><small class="${d == null ? 'm' : cls}">${d == null ? esc(hint(l[k])) : `${sgn(d, dig)}${unit} від ${dd(p.day)}`}</small></div>`;
  }).join('');
  return `<section class="card wt-full">${head}
    ${l.visceral != null ? visceralBlock(l, p) : ''}
    ${ago >= 8 ? say('warn', `Останній скрін ${ago} ${plural(ago, 'день', 'дні', 'днів')} тому: після суботнього зважування скинь новий.`) : ''}
    ${tiles ? `<div class="wt-tiles">${tiles}</div>` : ''}
    <p class="wt-m">${ico('info')}<span>Ці цифри ваги оцінюють за опором тіла, тож дивись на зміну за кілька тижнів.</span></p>
  </section>`;
}

// вісцеральний жир за шкалою Xiaomi: 1-9 норма, 10-14 підвищений, 15-30 високий
function visceralBlock(l, p) {
  const v = l.visceral, pv = p?.visceral ?? null;
  const marks = [{ v, label: `зараз ${num(v, 0)}`, kind: 'now' }];
  if (pv != null) marks.push({ v: pv, label: `минулого разу ${num(pv, 0)} · ${dd(p.day)}`, kind: 'prev' });
  const sc = scale({
    min: 0.5, max: 30.5,
    zones: [[0.5, 9.5, 'good'], [9.5, 14.5, 'warn'], [14.5, 30.5, 'bad']],
    ticks: [[1, '1'], [9, '9'], [14, '14'], [30, '30']],
    marks, label: `Вісцеральний жир ${num(v, 0)} зі шкали 1-30, норма до 9`,
  });
  const d = pv == null ? null : v - pv;
  const move = d == null ? '' : d < 0 ? ` Від ${dd(p.day)} мінус ${num(-d, 0)}: рухається.` : d > 0 ? ` Від ${dd(p.day)} плюс ${num(d, 0)}.` : ` Від ${dd(p.day)} без змін: він міняється повільно, це нормально.`;
  const st = v <= 9 ? say('good', `${num(v, 0)}, у нормі Xiaomi (до 9). Тримай.${move}`)
    : v <= 14 ? say('warn', `${num(v, 0)}, вище норми 9. Жир навколо органів іде від дефіциту, кроків і силових; мінус 1 за 1-2 місяці це добре.${move}`)
    : say('bad', `${num(v, 0)}, високий. Варто показати лікарю разом з аналізами.${move}`);
  return `<div class="wt-vis">
    <div class="wt-num"><b>${num(v, 0)}</b><span>вісцеральний жир · ще ${v > 9 ? `${num(v - 9, 0)} до норми` : 'в нормі'}</span></div>
    ${sc}
    <div class="wt-sc-ends"><span>норма до 9</span><span>високий з 15</span></div>
    ${st}
  </div>`;
}

// середнє перших і останніх трьох зважувань: одне зважування для складу тіла надто шумне
function compCard() {
  const fat = D.W.filter((p) => p.fat_pct != null && p.lean != null);
  const head = `<div class="wt-head">${h2('pie', 'Склад тіла')}<span class="wt-count">що саме худне</span></div>`;
  if (fat.length < 2) {
    return `<section class="card wt-half">${head}
      ${fat.length ? `<div class="wt-split"><div><span class="lbl">Жир</span><b>${num((fat[0].weight * fat[0].fat_pct) / 100)} кг</b><small class="m">${num(fat[0].fat_pct)} %</small></div><div><span class="lbl">Суха маса</span><b>${num(fat[0].lean)} кг</b><small class="m">${num(100 - fat[0].fat_pct)} %</small></div></div>` : ''}
      ${say('wait', 'Через кілька тижнів тут буде видно, скільки з втраченої ваги це жир, а скільки суха маса (м\'язи, вода, кістки). Головне, щоб ішов жир.')}
      <p class="wt-m">${ico('info')}<span>Порівнюю середнє перших і останніх трьох зважувань.</span></p>
    </section>`;
  }
  const k = Math.min(3, Math.floor(fat.length / 2));
  const a = fat.slice(0, k), z = fat.slice(-k);
  const fm = (ps) => mean(ps.map((p) => (p.weight * p.fat_pct) / 100));
  const dW = mean(z.map((p) => p.weight)) - mean(a.map((p) => p.weight));
  const dF = fm(z) - fm(a);
  const dL = mean(z.map((p) => p.lean)) - mean(a.map((p) => p.lean));
  const dP = mean(z.map((p) => p.fat_pct)) - mean(a.map((p) => p.fat_pct));
  let verdict;
  if (Math.abs(dW) < 1) verdict = say('wait', 'Зміна менша за 1 кг: ділити її на жир і м\'язи ще рано, ваги так точно не міряють.');
  else if (dW < 0 && dL < 0 && -dL > 0.35 * -dW) verdict = say('warn', `Суха маса пішла помітно: ${num(-dL)} кг з ${num(-dW)}. Тримай білок ${D.target.protein || 150} г і силові 2-3 рази на тиждень.`);
  else if (dW < 0) verdict = say('good', `Більша частина втраченого це жир: ${num(-dF)} кг з ${num(-dW)}.`);
  else verdict = say('warn', 'Вага росте. Перевір, чи записана вся їжа, і дивись на тиждень, а не на день.');
  return `<section class="card wt-half">${head}
    <p class="wt-sub">З ${dd(a[0].day)} по ${dd(z.at(-1).day)}: вага <b>${sgn(dW)} кг</b>, з них жир <b>${sgn(dF)} кг</b>, суха маса <b>${sgn(dL)} кг</b>.</p>
    <div class="wt-split">
      <div><span class="lbl">Жир</span><b>${num(fm(z))} кг</b><small class="${dF < 0 ? 'good' : 'm'}">${sgn(dP)} п. п. · зараз ${num(mean(z.map((p) => p.fat_pct)))} %</small></div>
      <div><span class="lbl">Суха маса</span><b>${num(mean(z.map((p) => p.lean)))} кг</b><small class="${dL < -0.35 * Math.abs(dW) && dW < 0 ? 'bad' : 'm'}">${sgn(dL)} кг</small></div>
    </div>
    ${spark(fat, 'fat_pct', 'Відсоток жиру', '%')}
    ${verdict}
  </section>`;
}

function spark(ps, key, label, unit) {
  const w = Wd(false) - 4, h = 64, p = 6;
  const v = ps.map((x) => x[key]);
  const lo = Math.min(...v), hi = Math.max(...v), rg = hi - lo || 1;
  const xs = (i) => p + ((w - 2 * p) * i) / Math.max(1, ps.length - 1);
  const ys = (x) => p + (h - 2 * p) * (1 - (x - lo) / rg);
  return `<h3>${esc(label)}</h3><svg class="wt-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">
    <polyline points="${ps.map((x, i) => `${xs(i)},${ys(x[key])}`).join(' ')}"/>
    ${ps.map((x, i) => `<circle cx="${xs(i)}" cy="${ys(x[key])}" r="2.5"/><rect class="hit" x="${xs(i) - 6}" y="0" width="12" height="${h}" ${tip(`<b>${dd(x.day)}</b> · ${num(x[key])} ${unit}`)}/>`).join('')}
  </svg>`;
}

// правило корекції: останні повні тижні, у кожному хоча б одне зважування
function normCard(W) {
  const kcal = D.target.kcal || 2000, prot = D.target.protein || 120;
  const full = W.filter((w) => w.full && w.n >= 1);
  const head = `<div class="wt-head">${h2('food', 'Норма їжі')}<span class="wt-count">${int(kcal)} ккал · білок ${prot} г</span></div>`;
  if (full.length < 2) {
    const firstMon = addDays(monday(D.first.day), D.first.day === monday(D.first.day) ? 0 : 7);
    const decide = addDays(firstMon, 14);
    return `<section class="card wt-half">${head}
      <p class="wt-sub">Норму міняємо раз на 2-3 тижні за середньою вагою тижня, а не за ранком: менше ніж мінус 0,3 кг за тиждень → мінус 150 ккал, понад мінус 1 кг → плюс 150, між ними лишаємо.</p>
      ${say('wait', `Поки їж за нормою. Перше рішення після двох повних тижнів зі зважуванням: ${dd(decide)}.`)}
      <p class="wt-m">${ico('info')}<span>Калорії тренувань не доїдаємо: норма фіксована, рухає її лише тренд ваги.</span></p>
    </section>`;
  }
  // темп за 2 тижні (тиждень проти тижня надто шумний), якщо є лише два тижні, то за один
  const b = full.at(-1), a = full.at(-3) || full.at(-2);
  const wks = diffDays(a.mon, b.mon) / 7;
  const loss = (a.avg - b.avg) / wks;
  const foodOk = b.foodDays >= 5;
  let st;
  if (loss < 0.3) st = say('warn', `Худнеш повільніше за 0,3 кг на тиждень. Нова норма ${int(kcal - 150)} ккал на день.`, 'Мінус 150 ккал');
  else if (loss > 1) st = say('warn', `Худнеш швидше за 1 кг на тиждень, це вже й м'язи. Нова норма ${int(kcal + 150)} ккал на день.`, 'Плюс 150 ккал');
  else st = say('good', `Темп у межах 0,3-1 кг на тиждень: ${int(kcal)} ккал працюють.`, 'Норма лишається');
  return `<section class="card wt-half">${head}
    <p class="wt-sub">Середня вага тижня ${dd(a.mon)}-${dd(a.sun)} → ${dd(b.mon)}-${dd(b.sun)}: ${num(a.avg)} → ${num(b.avg)} кг, тобто <b>${sgn(-loss)} кг на тиждень</b>.</p>
    ${st}
    ${foodOk ? '' : say('warn', `Їжа записана лише ${b.foodDays} ${plural(b.foodDays, 'день', 'дні', 'днів')} з 7, тож висновок слабкий. Норму міняй, коли записано хоча б 5 днів.`, 'Мало записів')}
    <p class="wt-m">${ico('info')}<span>Міняй норму не частіше ніж раз на 2 тижні: скажи боту чи Claude, і вона зміниться всюди.</span></p>
  </section>`;
}

function weeksCard(W) {
  const rows = [...W].reverse().slice(0, 12);
  const kcal = D.target.kcal || 2000;
  return `<section class="card wt-full">
    <div class="wt-head">${h2('cal', 'По тижнях')}<span class="wt-count">пн-нд</span></div>
    ${weekSay(W, kcal)}
    <div class="wt-tbl-wrap"><table class="wt-tbl">
      <thead><tr><th>Тиждень</th><th>Вага</th><th>Зміна</th><th>Зважувань</th><th>Ккал</th><th>Білок</th><th>Кроки</th></tr></thead>
      <tbody>${rows.map((w) => `<tr>
        <td>${dd(w.mon)}-${dd(w.sun)}${w.full ? '' : ' <span class="m">зараз</span>'}</td>
        <td><b>${w.avg == null ? '–' : num(w.avg)}</b></td>
        <td class="${w.delta == null ? 'm' : w.delta < -1 ? 'warn' : w.delta <= -0.3 ? 'good' : 'warn'}">${w.delta == null ? '–' : sgn(w.delta)}</td>
        <td class="${!w.n && w.full ? 'warn' : ''}">${w.n}</td>
        <td class="${w.kcal == null ? 'm' : w.kcal > kcal + 150 ? 'warn' : ''}">${w.kcal == null ? '–' : int(w.kcal)}${w.foodDays ? ` <span class="m">${w.foodDays} дн.</span>` : ''}</td>
        <td>${w.protein == null ? '–' : `${int(w.protein)} г`}</td>
        <td class="${w.steps != null && w.steps >= STEPS ? 'good' : ''}">${int(w.steps)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="wt-m">${ico('info')}<span>Зміна зелена в коридорі мінус 0,3-1 кг. Ккал середні лише за дні, коли їжа записана. Мета кроків ${int(STEPS)}.</span></p>
  </section>`;
}

// підсумок останнього повного тижня
function weekSay(W, kcal) {
  const w = [...W].reverse().find((x) => x.full);
  if (!w) return say('wait', 'Перший повний тиждень закінчиться в неділю: тоді тут буде його підсумок.');
  const name = `Тиждень ${dd(w.mon)}-${dd(w.sun)}`;
  if (!w.n) return say('warn', `${name} без зважування. Субота зранку, одна хвилина.`);
  const extra = `${w.kcal != null && w.kcal > kcal + 150 ? ` Їжа в середньому ${int(w.kcal)} ккал, вище норми.` : ''}${w.steps != null && w.steps < STEPS ? ` Кроки ${int(w.steps)} на день, мета ${int(STEPS)}.` : ''}`;
  if (w.delta == null) return say('wait', `${name}: ${num(w.avg)} кг. Зміну видно після наступного тижня.${extra}`);
  if (w.delta < -1) return say('warn', `${name}: ${sgn(w.delta)} кг, швидше за план; частина цього вода.${extra}`);
  if (w.delta <= -0.3) return say('good', `${name}: ${sgn(w.delta)} кг, у коридорі.${extra}`);
  return say('warn', `${name}: ${sgn(w.delta)} кг, ${w.delta > 0.2 ? 'вага трохи виросла' : 'повільніше за план'}. Один тиждень ще не привід міняти норму.${extra}`);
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
    const rg = t.closest('[data-range]');
    if (rg) { S.range = Number(rg.dataset.range); savePrefs(); render(); return; }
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
  ro = new ResizeObserver(() => {
    const w = root.clientWidth;
    if (D && w && Math.abs(w - lastW) > 24) render();
  });
  ro.observe(root);
}

export async function show(opts) {
  const g = Number(opts.lib?.STEPS_GOAL);
  if (Number.isFinite(g) && g > 0) STEPS = g;
  sb = opts.sb;
  MOCK = opts.mock;
  fake = opts.fake;
  if (root !== opts.root) {
    root = opts.root;
    root.innerHTML = '<div class="wt"></div>';
    if (!tipEl) {
      tipEl = document.createElement('div');
      tipEl.className = 'wt-tip';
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
