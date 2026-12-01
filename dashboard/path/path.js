// LIFE «Я» (вкладка поруч з «День» і «Тренди»): гейміфікація, напрям «Портрет».
// Свій характер замість Duolingo: Onest, папір LIFE, картки 14 px без тіні, лінійні SVG-іконки, без емодзі.
// 16.11: міні-застосунок. Шапка (хто я, серія, рівень, день шляху) і вкладки: Шлях (дні згори вниз, сьогодні з героєм,
// попереду події й віхи), День (якорі з планкою, вижимка, гортання днів, підказка, режим), Цілі, Нагороди.
// Герой «віртуальний я» (hero.js) стоїть у сцені, що міняється з часом доби; настрій з даних дня (mood()).
// Ядро v2 (supabase/175_path_core.sql, 179_path_steps.sql): три якорі (Відбій, Ранок, Паливо), драбини сходинок,
// серія, заморозки, режими дня path_mode. Шлях v3 (181_path_journey.sql): шлях днів 01.11 → 05.03 з вижимкою
// кожного дня й подіями попереду, великі цілі з тижневими квотами й віхами, досягнення.
// Дані: RPC path_full() (ядро + journey), path_mode(day, mode). Демо: /demo/path.json (tools/demo_path.py).

import { hero } from './hero.js';
import { badge, badgeColor, hexMini, levelBadge } from './badges.js';

const CACHE = 'life.path.v3';

let root, sb, MOCK, fake;
let D = null;
let err = null;
let busy = false;
let tab = 'path';      // вкладка міні-застосунку: path, day, goals, awards
let dayView = null;    // день у вкладці «День» (null = сьогодні)
let openGoal = null;   // відкрита ціль
let openAch = null;    // вибрана нагорода
let jumped = false;    // шлях уже прокручено до сьогодні
const TAB_KEY = 'life.path.tab';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const dShort = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}.${m}`; };
const WD = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
const WD_L = ['Неділя', 'Понеділок', 'Вівторок', 'Середа', 'Четвер', 'Пʼятниця', 'Субота'];
const MON = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const MON_G = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MON_S = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const dt = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00`);
const wd = (iso) => WD[dt(iso).getDay()];
const iso = (x) => { const y = x.getFullYear(), m = String(x.getMonth() + 1).padStart(2, '0'), d = String(x.getDate()).padStart(2, '0'); return `${y}-${m}-${d}`; };
const add = (s, n) => { const x = dt(s); x.setDate(x.getDate() + n); return iso(x); };
const monday = (s) => { const x = dt(s); return add(s, -((x.getDay() + 6) % 7)); };
const daysBetween = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const dLong = (s) => { const x = dt(s); return `${x.getDate()} ${MON_G[x.getMonth()]}`; };
const pct = (a, b) => Math.max(0, Math.min(100, Math.round((100 * (a || 0)) / (b || 1))));
const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const dec = (n) => String(n).replace('.', ',');
// короткі підписи сходинок для сегментів драбини
const short = (s) => String(s || '').replace(/^Ліг до |^Встав до /, '').replace(/^Їжа записана, /, '').replace(/^Записав їжу.*/, 'Записав').replace(/ і 10 хв руху/, ' + рух');

const ANC = {
  bed: { v: '--c-sleep', sub: 'Лягати раніше по 30 хв' },
  wake: { v: '--c-pet', sub: 'Ранній підйом і трохи руху' },
  fuel: { v: '--c-food', sub: 'Їжа записана, потім білок' },
};
const MODES = [
  ['normal', 'Звичайний'],
  ['bad', 'Поганий день'],
  ['sick', 'Хворію'],
  ['nopower', 'Без світла'],
];
const MODE_T = {
  normal: 'Рахується як завжди.',
  bad: 'Будь-яка добра звичка зберігає серію.',
  sick: 'Серія на паузі, до 7 днів.',
  nopower: 'Планка Відбою м\'якша на годину.',
};
const GOAL_C = { steps: '--c-pet', sport: '--c-body', weight: '--c-health', content: '--c-fun', course: '--c-tasks', mealprep: '--c-food' };

// ---------- іконки: лінійні, currentColor ----------
const sv = (d, w = 2) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const IC = {
  bed: sv('M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z'),
  wake: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  fuel: sv('M12 7.5c-1.4-1.6-4.4-1.8-6 .4-2 2.8-.6 8 2 11 1.3 1.4 2.6 1.6 4 .8 1.4.8 2.7.6 4-.8 2.6-3 4-8.2 2-11-1.6-2.2-4.6-2-6-.4ZM12 7.5c0-2 1-3.4 3-4.2'),
  check: sv('M5 12.5l4.5 4.5L19 7.5', 2.6),
  cross: sv('M7 7l10 10M17 7 7 17', 2.4),
  arrow: sv('M5 12h13M13 6.5l5.5 5.5-5.5 5.5'),
  flame: sv('M12.5 3c.4 3-2.8 4.6-3.9 7.4-.4-1.2-1-2-2-2.6C5.5 9.6 5 11.4 5 13.4 5 17.6 8.1 21 12 21s7-3.1 7-7.2C19 9 15.8 6 12.5 3Z'),
  ice: sv('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9'),
  lock: sv('M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5M6 10.5h12v9.5H6z', 1.8),
  chev: sv('M9 6l6 6-6 6'),
  // цілі
  steps: sv('M8.5 3.5c1.6 0 2.4 1.8 2.2 4.2-.2 2.2-1 3.8-2.4 3.8S6 10 6 7.6c0-2.3 1-4.1 2.5-4.1ZM6.5 14.5h3.6l-.3 2.6c-.2 1.6-1 2.4-1.9 2.4-1 0-1.6-.9-1.5-2.4ZM15.5 7.5c1.5 0 2.5 1.8 2.5 4.1 0 2.4-.9 3.9-2.3 3.9s-2.2-1.6-2.4-3.8c-.2-2.4.6-4.2 2.2-4.2ZM13.9 18.5h3.6l.1 1.6c.1 1.5-.5 2.4-1.5 2.4-.9 0-1.7-.8-1.9-2.4Z', 1.7),
  sport: sv('M3.5 9.5v5M6.5 7.5v9M17.5 7.5v9M20.5 9.5v5M6.5 12h11'),
  weight: sv('M5 5.5h14l1.5 14h-17ZM9 9.5a3.2 3.2 0 0 1 6 0M12 9.5l1.4-2'),
  content: sv('M4 7.5h10.5v9H4zM14.5 10.5l5.5-3v9l-5.5-3'),
  course: sv('M12 3.5a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0v-5a3 3 0 0 1 3-3ZM6.5 11a5.5 5.5 0 0 0 11 0M12 16.5v4M9 20.5h6'),
  mealprep: sv('M4 9.5h16v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM3 9.5h18M9 6l1-2.5h4L15 6'),
  // події
  flag: sv('M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11'),
  gift: sv('M4 10h16v4H4zM5.5 14h13v6.5h-13zM12 10v10.5M12 10c-1-3-4.5-4.2-5.2-2.3C6.3 9.3 9.5 10 12 10Zm0 0c1-3 4.5-4.2 5.2-2.3.5 1.6-2.7 2.3-5.2 2.3Z', 1.7),
  trip: sv('M3 19.5h18M5 19.5l4.5-8 3 4.5 2.5-3.5 4 7M15 6.5a2 2 0 1 0 0-.01'),
  star: sv('M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8L3.5 9.7l5.9-.8Z', 1.7),
  dot: sv('M12 11.9v.2', 6),
  pen: sv('M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z', 1.8),
  medal: sv('M8 3.5h8l-2 5h-4ZM12 21a6 6 0 1 0 0-12 6 6 0 0 0 0 12ZM12 12.5v4', 1.8),
};
const EV_IC = { holiday: IC.star, birthday: IC.gift, trip: IC.trip, deadline: IC.flag, event: IC.dot, goal: IC.medal, finish: IC.flag };

// ---------- герой: настрій зі стану дня ----------
const anc = (k) => (D.anchors || []).find((a) => a.key === k);
function mood() {
  const h = D.history || [];
  const t = h[h.length - 1], prev = h[h.length - 2];
  if (D.mode === 'sick') return 'tired';
  if (t && (t.s === 'done' || t.s === 'perfect' || t.s === 'bad_ok')) return 'happy';
  if (!D.streak && prev?.s === 'miss') return 'sad';
  const bed = anc('bed');
  if (bed?.yesterday?.v === false) return 'tired';
  if (bed?.yesterday?.v === true) return 'fresh';
  return 'ok';
}
function sayText(m) {
  const nx = D.next?.title ? `«${D.next.title}»` : 'один якір';
  if (D.mode === 'sick') return 'Хворієш, серія на паузі. Відпочивай, я почекаю.';
  if (D.mode === 'bad') return 'Важкий день. Будь-яка добра дрібниця збереже серію.';
  return {
    happy: 'День уже в серії. Можна зупинитись, а можна закрити всі три якорі.',
    fresh: `Виспався, сили є. Наступний крок: ${nx}.`,
    tired: `Ліг пізно, тому сонний. Сьогодні вистачить мінімуму: ${nx}.`,
    sad: 'Серія згоріла. Нічого, нова починається з одного дня.',
    ok: `Зроби ${nx}, і серія росте.`,
  }[m];
}
// сцена за місцевим часом: ранок 5-11, день 11-17, вечір 17-22, ніч; без світла завжди ніч з лампою
function scene() {
  if (D.mode === 'nopower') return 'night nopower';
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Kyiv' }).format(new Date()));
  return h >= 5 && h < 11 ? 'morning' : h < 17 && h >= 11 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'night';
}

// ---------- дані ----------
async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      let { data, error } = await sb.rpc('path_full');
      if (error && /path_full/.test(error.message || '')) ({ data, error } = await sb.rpc('path_state'));  // база ще без 181
      if (error) throw error;
      raw = data;
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data })); } catch { /* */ }
    }
    D = raw || {};
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  render();
}

async function setMode(mode) {
  if (busy || !D || (D.mode || 'normal') === mode) return;
  busy = true;
  const before = D.mode;
  D.mode = mode;
  render();
  try {
    if (!MOCK) {
      const { error } = await sb.rpc('path_mode', { p_day: D.today, p_mode: mode });
      if (error) throw error;
      busy = false;
      await load();
      return;
    }
  } catch (e) {
    D.mode = before;
    err = e.message || String(e);
    render();
  }
  busy = false;
}


// ---------- шапка: хто я і де я ----------
function top() {
  const m = mood();
  const J = D.journey;
  const need = D.level_need || 500;
  const on = (D.streak || 0) > 0;
  return `<header class="me-top">
    <div class="me-ava s-${scene()}" aria-hidden="true"><span class="me-sky"></span><span class="me-orb"></span><span class="me-stars"></span><div class="me-fig">${hero(m)}</div></div>
    <div class="me-who"><h2>Я</h2><p>${esc(sayText(m))}</p></div>
    <div class="me-kpi">
      <div class="${on ? '' : 'off'}" title="Серія: днів поспіль хоч з одним якорем"><span class="me-ki fl">${IC.flame}</span><b>${D.streak || 0}</b><small>серія${D.best ? `, рекорд ${D.best}` : ''}</small></div>
      <div title="Досвід за якорі й цілі, рівень кожні ${need}"><span class="me-ki lv">${IC.medal}</span><b>${D.level || 1}</b><small>рівень, ${D.level_xp || 0}/${need}</small><span class="me-bar"><i style="width:${pct(D.level_xp, need)}%"></i></span></div>
      ${J ? `<div title="Шлях від ${dLong(J.start)} до ${dLong(J.finish)}"><span class="me-ki pa">${IC.flag}</span><b>${J.passed}</b><small>день з ${J.total}</small><span class="me-bar"><i style="width:${pct(J.passed, J.total)}%"></i></span></div>` : ''}
    </div>
  </header>`;
}

const TABS = [['path', 'Шлях'], ['day', 'День'], ['goals', 'Цілі'], ['awards', 'Нагороди']];
function nav() {
  return `<nav class="me-nav" role="tablist" aria-label="Розділи «Я»">${TABS.map(([k, t]) =>
    `<button type="button" role="tab" data-tab2="${k}" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</nav>`;
}

// ---------- Шлях: дні згори вниз, як у Duolingo, але плитками ----------
const SWAY = [0, 34, 56, 34, 0, -34, -56, -34];
function pathPane() {
  const J = D.journey;
  if (!J) return '<p class="me-sub">Шлях з\'явиться, коли база віддасть path_full().</p>';
  const T = J.today, S = J.start, F = J.finish;
  const byDay = Object.fromEntries((J.days || []).map((x) => [x.d, x]));
  const futBy = {};
  for (const e of J.future || []) (futBy[e.d] ||= []).push(e);
  const goalsByWeek = {};
  for (const g of J.goals || []) for (const w of g.weeks || []) (goalsByWeek[w.w] ||= []).push(w.ok);
  let html = '', lastMon = -1, i = 0;
  for (let d = S; d <= F; d = add(d, 1), i++) {
    const x = dt(d);
    if (x.getMonth() !== lastMon) {
      lastMon = x.getMonth();
      const n = daysBetween(S, d) + 1;
      html += `<div class="me-unit"><b>${MON[lastMon]}</b><small>${d < T ? 'пройдено' : d.slice(0, 7) === T.slice(0, 7) ? 'зараз тут' : 'попереду'} · день ${n}</small></div>`;
    } else if (x.getDay() === 1) {
      const q = goalsByWeek[d];
      html += `<div class="me-wkline"><span>тиждень з ${dShort(d)}${q && d <= T ? `, квоти ${q.filter(Boolean).length} з ${q.length}` : ''}</span></div>`;
    }
    const off = SWAY[i % SWAY.length];
    const ev = (futBy[d] || []);
    const big = ev.find((e) => e.k !== 'goal' && e.k !== 'event');
    if (d < T || d === T) {
      const s = byDay[d] || { s: 'nodata' };
      const now = d === T;
      html += `<div class="me-row${now ? ' now' : ''}" style="--x:${off}px">
        <button type="button" class="me-nd past s-${kls(s.s || 'nodata')}${now ? ' now' : ''}" data-open="${d}" aria-label="${dLong(d)}: ${esc(ST_T[s.s] || '')}${now ? ', сьогодні' : ''}">
          <b>${x.getDate()}</b><span>${(s.a || [null, null, null]).map((v) => `<em class="${v === true ? 'y' : v === false ? 'n' : ''}"></em>`).join('')}</span>
        </button>
        ${now ? `<div class="me-here" data-open="${d}"><div class="me-fig">${hero(mood())}</div><span class="me-bub">Ти тут. ${esc(D.next?.title ? `Далі: ${D.next.title}` : 'Відкрий день')}</span></div>`
          : (s.vid || s.mp || s.ev) ? `<span class="me-tag2">${s.vid ? 'відео вийшло' : s.ev ? esc(s.ev) : 'мілпреп'}</span>` : ''}
      </div>`;
    } else {
      const fin = d === F;
      const lbl = ev.map((e) => `<span class="me-tag2 k-${kls(e.k)}">${esc(e.t)}</span>`).join('');
      html += `<div class="me-row fut${big || fin ? ' big' : ''}" style="--x:${off}px">
        <span class="me-nd fut${big ? ` k-${kls(big.k)}` : ev.length ? ' k-goal' : ''}${fin ? ' fin' : ''}" title="${dLong(d)}">${big || fin ? (EV_IC[big?.k] || IC.flag) : ev.length ? IC.medal : `<b>${x.getDate()}</b>`}</span>
        ${fin ? `<span class="me-tag2 k-birthday">${dLong(F)}: фініш, ${esc(big?.t || 'день народження')}</span>` : lbl}
      </div>`;
    }
  }
  return `<div class="me-ptop"><span>Пройдено ${J.passed} з ${J.total} днів, лишилось ${J.left}</span><button type="button" class="me-link" data-jump="1">До сьогодні</button></div>
    <div class="me-road">${html}</div>
    <div class="me-legend"><span class="s-perfect"><i></i>усі три якорі</span><span class="s-done"><i></i>у серії</span><span class="s-frozen"><i></i>заморозка</span><span class="s-miss"><i></i>пропуск</span><span class="s-nodata"><i></i>без даних</span></div>
    ${J.cal_at ? '' : '<p class="me-note">Події з Google Calendar ще не підключені: поки видно свята, день народження й віхи цілей.</p>'}`;
}

// ---------- День: сьогодні детально, гортання на попередні дні ----------
function dayPane() {
  const J = D.journey || {};
  const T = J.today || D.today;
  const S = J.start || T;
  const d = dayView && dayView >= S && dayView <= T ? dayView : T;
  const x = (J.days || []).find((y) => y.d === d) || { d, s: 'nodata' };
  const isT = d === T;
  const x0 = dt(d);
  const head = `<div class="me-dhead">
    <span class="navpair"><button type="button" data-dstep="-1" aria-label="Попередній день"${d <= S ? ' disabled' : ''}>${sv('M15 6l-6 6 6 6')}</button><button type="button" data-dstep="1" aria-label="Наступний день"${isT ? ' disabled' : ''}>${IC.chev}</button></span>
    <div><b>${isT ? 'Сьогодні' : `${WD_L[x0.getDay()]}, ${dLong(d)}`}</b><small>${isT ? dLong(d) : `день ${daysBetween(S, d) + 1} шляху`} · ${esc(ST_T[x.s] || ST_T.nodata)}${x.m ? `, ${MODE_S[x.m]}` : ''}</small></div>
    <button type="button" class="me-link${isT ? ' is-off' : ''}" data-dstep="0">До сьогодні</button>
  </div>`;
  // якорі: сьогодні з ядра (з планкою), минулі з історії
  const rows = (D.anchors || []).map((a, k) => {
    const u = ANC[a.key] || ANC.bed;
    const t = isT ? (a.today || {}) : { v: (x.a || [])[k] };
    const yes = t.v === true, no = t.v === false;
    const steps = a.steps?.length ? a.steps : [a.label];
    const note = isT ? (t.t || (a.key === 'bed' && !yes && !no ? 'зарахується зранку, коли ніч доїде з телефона' : '')) : '';
    return `<li class="${yes ? 'yes' : no ? 'no' : ''}" style="--c:var(${u.v})">
      <span class="me-ai">${yes ? IC.check : no ? IC.cross : IC[a.key]}</span>
      <div class="me-am"><b>${esc(a.title)}</b><span>${isT ? `Планка: ${esc(a.label)}` : yes ? 'зараховано' : no ? 'не вийшло' : 'без даних'}</span>${note ? `<small>${esc(note)}</small>` : ''}
        ${isT ? `<span class="me-step" title="Планка росте, коли 5 днів з 7 виконано">${steps.map((_, i) => `<i class="${i < a.level ? 'done' : i === a.level ? 'cur' : ''}"></i>`).join('')}<small>${a.got || 0} з ${a.need || 5} днів до ${a.next_label ? `«${esc(short(a.next_label))}»` : 'кінця драбини'}</small></span>` : ''}
      </div>
      <span class="me-tag">${yes ? '+10' : no ? '' : isT ? 'чекає' : ''}</span></li>`;
  }).join('');
  const nx = isT && D.next ? `<div class="me-next"><span>${IC.arrow}</span><div><b>${esc(D.next.title)}</b>${D.next.why ? `<small>${esc(D.next.why)}</small>` : ''}</div></div>` : '';
  const cur = D.mode || 'normal';
  const modes = isT ? `<div class="me-card"><div class="me-ch"><h3>Який сьогодні день</h3></div>
    <div class="me-chips">${MODES.map(([k, t]) => `<button type="button" class="me-chip${cur === k ? ' on' : ''}" data-mode="${k}" aria-pressed="${cur === k}">${t}</button>`).join('')}</div>
    <p class="me-note">${esc(MODE_T[cur] || '')}</p></div>` : '';
  return `${head}
    <div class="me-card me-today"><div class="me-ch"><h3>Якорі дня</h3><span>1 якір = день у серії</span></div><ul>${rows}</ul>${nx}</div>
    <div class="me-card"><div class="me-ch"><h3>Вижимка</h3><span>з даних і твоїх слів</span></div>${dayDetail(x)}</div>
    ${isT ? tip() : ''}${modes}`;
}

// одна найсильніша підказка з даних замість цілого блоку комбо
function tip() {
  const ch = (D.chains || []).filter((c) => c.n_yes > 0 && c.n_no > 0 && (c.p_yes ?? 0) - (c.p_no ?? 0) >= 15)
    .sort((a, b) => ((b.p_yes || 0) - (b.p_no || 0)) - ((a.p_yes || 0) - (a.p_no || 0)));
  const c = ch.find((y) => (D.next?.key === 'bed' ? y.b === 'bed_ontime' : true)) || ch[0];
  if (!c) return '';
  const a = CH_A[c.a] || String(c.a_title || '').toLowerCase();
  const b = CH_B[c.b] || c.b_title;
  const tx = times(c.p_yes || 0, c.p_no || 0);
  return `<div class="me-card me-tip"><span>${IC.star}</span><div><b>Підказка з твоїх даних</b>
    <p>У дні, коли ${esc(a)}, ти ${esc(b)} у ${c.p_yes}% випадків. Без цього лише у ${c.p_no}%${tx ? `, тобто ${tx}` : ''}.</p>
    <small>Порівняння ${c.n_yes} і ${c.n_no} днів${D.start ? ` з ${dShort(D.start)}` : ''}. Підказка, а не закон.</small></div></div>`;
}

// ---------- Нагороди: рівень, досягнення ----------
// ---------- Нагороди: рівень, найближча, усі значки ----------
const LV_N = ['Старт', 'Розгін', 'Ритм', 'Звичка', 'Система', 'Стійкість', 'Майстер', 'Легенда'];
const XP_T = [['Якір дня', 10], ['Усі три якорі за день', 15], ['Тренування', 30], ['Крок по відео чи уроку', 25], ['Мілпреп', 40], ['Відео вийшло', 100], ['Закритий тиждень цілей', 100]];
function awardsPane() {
  const L = D.level || 1, need = D.level_need || 500, xp = D.level_xp || 0;
  return `<section class="me-card me-lvc">
      <div class="me-lvt"><span class="me-lvb" style="--c:var(--c-pet)">${levelBadge(L)}</span>
        <div class="me-lvm"><small>Рівень ${L}</small><h3>${LV_N[Math.min(L, LV_N.length) - 1]}</h3>
          <span class="me-bar big"><i style="width:${pct(xp, need)}%"></i></span>
          <p>${num(xp)} з ${num(need)} досвіду, ще ${num(need - xp)} до рівня ${L + 1}</p></div></div>
      <div class="me-lvs">
        <div style="--c:var(--critical)"><span>${IC.flame}</span><b>${D.streak || 0}</b><small>серія</small></div>
        <div style="--c:var(--c-pet)"><span>${IC.star}</span><b>${D.best || 0}</b><small>рекорд</small></div>
        <div style="--c:var(--c-sleep)"><span>${IC.ice}</span><b>${D.freezes || 0}</b><small>заморозки</small></div>
      </div>
      <details class="me-how"><summary>Як заробити досвід</summary>
        <ul>${XP_T.map(([t, v]) => `<li><span>${esc(t)}</span><b>+${v}</b></li>`).join('')}</ul>
        <p>За воду, кнопки й просто записи балів немає. Заморозка рятує один пропуск, дається за кожні 7 днів серії.</p></details>
    </section>
    ${achievements()}`;
}

function achProg(a) {
  const G = D.journey?.goals || [];
  const goal = (k) => G.find((g) => g.key === k);
  const m = a.key.match(/^(streak|sport|lessons)(\d+)$/);
  if (m) {
    const need = Number(m[2]);
    const have = m[1] === 'streak' ? (D.streak || 0) : goal(m[1] === 'sport' ? 'sport' : 'course')?.total;
    if (have == null) return null;
    return { have: Math.min(have, need), need, u: m[1] === 'streak' ? 'днів серії' : m[1] === 'sport' ? 'тренувань' : 'уроків' };
  }
  if (a.key === 'kg2') {
    const w = goal('weight');
    if (!w?.total) return null;
    const lost = Math.max(0, Math.round(((w.params?.start_kg || 83.5) - w.total) * 10) / 10);
    return { have: Math.min(lost, 2), need: 2, u: 'кг' };
  }
  if (a.key === 'mpmonth') {
    const ws = goal('mealprep')?.weeks || [];
    let n = 0;
    for (let i = ws.length - 1; i >= 0; i--) { if (ws[i].ok) n++; else if (i < ws.length - 1) break; }
    return { have: Math.min(n, 4), need: 4, u: 'тижнів поспіль' };
  }
  return null;
}

function achievements() {
  const A = (D.journey?.achievements || []).map((a) => ({ ...a, p: a.on ? null : achProg(a) }));
  if (!A.length) return '';
  const fr = (a) => (a.p ? a.p.have / a.p.need : -1);
  const on = A.filter((a) => a.on).sort((a, b) => (a.on < b.on ? 1 : -1));
  const off = A.filter((a) => !a.on).sort((a, b) => fr(b) - fr(a));
  const sel = A.find((a) => a.key === openAch);
  const near = off.find((a) => a.p && a.p.have > 0);
  const f = sel || near || on[0];
  let feat = '';
  if (f) {
    const kick = sel ? (f.on ? 'Відкрито' : 'Ще попереду') : f.on ? 'Остання нагорода' : 'Найближча нагорода';
    const st = f.on ? `<p class="me-fd">Відкрито ${dLong(f.on)}</p>`
      : f.p ? `<span class="me-bar"><i style="width:${pct(f.p.have, f.p.need)}%"></i></span><p class="me-fd">${dec(f.p.have)} з ${f.p.need} ${f.p.u}, лишилось ${dec(Math.round((f.p.need - f.p.have) * 10) / 10)}</p>`
      : '<p class="me-fd">Відкриється само, щойно станеться</p>';
    feat = `<section class="me-card me-feat${f.on ? ' on' : ''}" style="--c:var(${badgeColor(f.key)})" aria-live="polite">
      <span class="me-fb">${badge(f.key, !!f.on)}</span>
      <div><small>${kick}</small><h3>${esc(f.t)}</h3><p>${esc(f.sub)}</p>${st}</div>
    </section>`;
  }
  const item = (a) => `<li><button type="button" class="me-bdg${a.on ? ' on' : ''}${openAch === a.key ? ' sel' : ''}" data-ach="${esc(a.key)}" style="--c:var(${badgeColor(a.key)})" aria-pressed="${openAch === a.key}">
    ${badge(a.key, !!a.on)}<b>${esc(a.t)}</b><small>${a.on ? dShort(a.on) : a.p ? `${dec(a.p.have)} з ${a.p.need}` : 'ще закрито'}</small>
    ${!a.on && a.p ? `<span class="me-bar"><i style="width:${pct(a.p.have, a.p.need)}%"></i></span>` : ''}</button></li>`;
  return `${feat}
    <section class="me-card me-ach">
      <div class="me-ch"><h3>Відкриті</h3><span>${on.length} з ${A.length}</span></div>
      ${on.length ? `<ul>${on.map(item).join('')}</ul>` : '<p class="me-sub">Перша нагорода відкриється з першим повним днем.</p>'}
      <div class="me-ch me-ch2"><h3>Попереду</h3><span>${off.length}</span></div>
      <ul>${off.map(item).join('')}</ul>
    </section>`;
}


// ---------- шлях днів ----------
const ST_T = { perfect: 'Усі три якорі', done: 'У серії', bad_ok: 'Поганий день, серію збережено', frozen: 'Врятувала заморозка', shield: 'Хворів, серія на паузі', miss: 'Пропуск', nodata: 'Немає даних', pending: 'Ще рахується' };
const MODE_S = { bad: 'поганий день', sick: 'хворів', nopower: 'без світла' };
const ANC_T = ['Відбій', 'Ранок', 'Паливо'];

function dayLine(x) {
  const p = [];
  if (x.bed) p.push(`ліг ${x.bed}`);
  if (x.sleep) p.push(`${dec(x.sleep)} год сну`);
  if (x.steps) p.push(`${num(x.steps)} кроків`);
  if (x.kcal) p.push(`${num(x.kcal)} ккал`);
  return p.length ? p.join(' · ') : 'дані не прийшли';
}
function dayMarks(x) {
  const m = [];
  if (x.wk) m.push(['sport', 'тренування']);
  if (x.vid) m.push(['content', 'відео вийшло']);
  else if (x.ec) m.push(['content', 'крок по відео']);
  if (x.ee) m.push(['course', 'крок по курсу']);
  if (x.mp) m.push(['mealprep', 'мілпреп']);
  if (x.w) m.push(['weight', `${dec(x.w)} кг`]);
  if (x.ev) m.push(['flag', x.ev]);
  if (x.diary || x.note) m.push(['pen', 'є запис']);
  return m.map(([k, t]) => `<span class="me-mk k-${k}" title="${esc(t)}">${IC[k]}</span>`).join('');
}
function dayDetail(x) {
  const L = [];
  const sl = [x.bed && `ліг ${x.bed}`, x.sleep && `спав ${dec(x.sleep)} год`, x.wake && `встав ${x.wake}`].filter(Boolean);
  L.push(['bed', 'Сон', sl.length ? sl.join(', ') : 'ночі немає']);
  const mv = [x.steps && `${num(x.steps)} кроків`, x.ex && `${x.ex} хв вправ`, x.sport, x.move && `зранку: ${x.move}`].filter(Boolean);
  L.push(['steps', 'Рух', mv.length ? mv.join(', ') : 'немає даних']);
  const fd = [x.meals && `${x.meals} прийоми`, x.kcal && `${num(x.kcal)} ккал`, x.protein && `білок ${x.protein} г`].filter(Boolean);
  L.push(['fuel', 'Їжа', fd.length ? fd.join(', ') : 'не записано']);
  if (x.a) L.push(['check', 'Якорі', x.a.map((v, i) => `${ANC_T[i]} ${v === true ? 'так' : v === false ? 'ні' : 'без даних'}`).join(', ')]);
  const md = [x.m && MODE_S[x.m], x.pw && `без світла ${Math.round(x.pw / 60)} год`].filter(Boolean);
  if (md.length) L.push(['ice', 'Режим', md.join(', ')]);
  const gs = [x.steps_t, x.vid && 'відео вийшло', x.mp && `мілпреп: ${x.mp}`, x.w && `зважування ${dec(x.w)} кг`].filter(Boolean);
  if (gs.length) L.push(['medal', 'Цілі', gs.join('; ')]);
  if (x.ev) L.push(['flag', 'Подія', x.ev]);
  if (x.mood) L.push(['star', 'Настрій', `${x.mood} з 10`]);
  const txt = x.diary || x.note;
  return `<div class="me-dd-det">
    <ul>${L.map(([i, t, v]) => `<li><span>${IC[i]}</span><b>${t}</b><em>${esc(v)}</em></li>`).join('')}</ul>
    ${txt ? `<blockquote>${esc(txt)}</blockquote>` : ''}
  </div>`;
}


// ---------- великі цілі ----------
// ---------- Цілі: тиждень, кільце квоти, тижні, наступна віха ----------
const GOAL_G = { steps: 'steps', sport: 'sport', weight: 'scale', content: 'play', course: 'mic', mealprep: 'box' };
function ring(got, need) {
  const r = 22, C = 2 * Math.PI * r, p = Math.max(0, Math.min(1, (got || 0) / (need || 1)));
  return `<svg class="me-ring" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="${r}" class="rg-b"/>${p ? `<circle cx="26" cy="26" r="${r}" class="rg-f" stroke-dasharray="${(C * p).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 26 26)"/>` : ''}</svg>`;
}
function goals() {
  const G = D.journey?.goals;
  if (!G?.length) return '';
  const fin = D.journey.finish;
  const T = D.journey.today || D.today;
  const left = 7 - ((dt(T).getDay() + 6) % 7);
  const okN = G.filter((g) => g.week?.ok).length;
  const head = `<section class="me-card me-gsum">
    <div><small>Цей тиждень</small><h3>Закрито ${okN} з ${G.length}</h3><p>${left === 1 ? 'Останній день тижня' : `До кінця тижня ${left} ${left < 5 ? 'дні' : 'днів'}`}. Квота, що не вийшла, нічого не рве.</p></div>
    <div class="me-gdots">${G.map((g) => `<span class="${g.week?.ok ? 'ok' : ''}" style="--c:var(${GOAL_C[g.key] || '--accent'})" title="${esc(g.title)}">${IC[g.key] || IC.medal}</span>`).join('')}</div>
  </section>`;
  const cards = G.map((g) => {
    const wk = g.week || { got: 0, need: g.quota };
    const isW = g.key === 'weight';
    const open = openGoal === g.key;
    const sub = isW && wk.avg ? `середнє ${dec(wk.avg)} кг${wk.prev ? `, минулого ${dec(wk.prev)}` : ''}` : g.quota_t;
    const weeks = (g.weeks || []).slice(-8).map((x, i, a) => `<i class="${x.ok ? 'ok' : i === a.length - 1 ? 'cur' : 'no'}" title="тиждень з ${dShort(x.w)}: ${x.got} з ${x.need}${x.avg ? `, середнє ${dec(x.avg)} кг` : ''}">${x.ok ? IC.check : ''}</i>`).join('');
    const nx = g.next;
    const nxt = nx ? (() => {
      const prog = isW ? `зараз ${dec(g.total)} кг` : `${dec(g.total)} з ${nx.n}`;
      const when = nx.plan ? (nx.plan > fin ? 'після фінішу' : `за планкою до ${dShort(nx.plan)}`) : '';
      return `<button type="button" class="me-gnx" data-goal="${esc(g.key)}" aria-expanded="${open}">${hexMini(false)}
        <span><b>Далі: ${esc(nx.t)}</b><small>${prog}${when ? ` · ${when}` : ''}</small>${!isW && nx.n ? `<span class="me-bar"><i style="width:${pct(g.total, nx.n)}%"></i></span>` : ''}</span>
        <em>${IC.chev}</em></button>`;
    })() : `<button type="button" class="me-gnx" data-goal="${esc(g.key)}" aria-expanded="${open}">${hexMini(true, GOAL_G[g.key])}<span><b>Усі віхи взято</b></span><em>${IC.chev}</em></button>`;
    const sug = g.suggest === 'down' ? '<p class="me-sug">2 тижні поспіль мимо. Може, знизити планку? Міняєш ти, не система.</p>'
      : g.suggest === 'up' ? '<p class="me-sug up">3 тижні поспіль виконано. Можна підняти планку.</p>' : '';
    const ms = open ? `<ol class="me-mt">${(g.milestones || []).map((m) => `<li class="${m.on ? 'on' : ''}">${hexMini(!!m.on, GOAL_G[g.key])}<b>${esc(m.t)}</b><small>${m.on ? `взято ${dShort(m.on)}` : !m.plan ? 'попереду' : m.plan > fin ? 'після фінішу' : `план ${dShort(m.plan)}`}</small></li>`).join('')}</ol>` : '';
    return `<li class="me-gc${wk.ok ? ' ok' : ''}${open ? ' open' : ''}" style="--c:var(${GOAL_C[g.key] || '--accent'})">
      <div class="me-gt"><span class="me-gi">${IC[g.key] || IC.medal}</span>
        <div class="me-gm"><b>${esc(g.title)}</b><small>${esc(sub)}</small></div>
        <div class="me-gr">${ring(wk.got, wk.need)}<b>${isW ? `${wk.got}/${wk.need}` : `${dec(wk.got)}/${dec(wk.need)}`}</b>${wk.ok ? `<i>${IC.check}</i>` : ''}</div></div>
      <div class="me-gwk"><span>${weeks}</span><small>${wk.ok ? 'тиждень закрито' : isW ? 'зважування цього тижня' : 'цього тижня'}</small></div>
      ${nxt}${sug}${ms}
    </li>`;
  }).join('');
  return `${head}<ul class="me-gl">${cards}</ul>`;
}


// ---------- комбо: людською мовою ----------
// Ланцюжки з path_full().chains (a, b: ключі звичок). Тут лише граматика речення без годин і порогів: «вчасно» і «рано»
// означають твої власні цілі з бази (habit_defs, path_anchors), тож текст не бреше, коли ціль змінилась.
// Невідомий ключ: назва з бази (a_title, b_title).
const CH_A = { bed_ontime: 'ліг вчасно', wake_early: 'встав рано', exercise: 'тренувався', steps: 'пройшов норму кроків' };
const CH_B = { bed_ontime: 'наступного вечора лягаєш вчасно', wake_early: 'наступного ранку встаєш рано', steps: 'проходиш норму кроків', exercise: 'тренуєшся того ж дня' };
const times = (a, b) => {
  if (!b) return a > 0 ? 'а без цього ні разу' : '';
  const x = a / b;
  if (x < 1.5) return '';
  if (x < 2) return 'у півтора раза частіше';
  const r = Math.round(x * 10) / 10;
  const w = r % 1 ? 'раза' : r < 5 ? 'рази' : 'разів';
  return `у ${dec(r)} ${w} частіше`;
};

// ---------- рендер ----------
function render() {
  if (!root) return;
  const el = root.querySelector('.pth');
  if (!D) {
    el.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>`
      : '<div class="me-load" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  const pane = tab === 'day' ? dayPane() : tab === 'goals' ? (goals() || '<p class="me-sub">Цілей ще немає.</p>') : tab === 'awards' ? awardsPane() : pathPane();
  const topH = document.querySelector('.top')?.offsetHeight || 0;
  el.innerHTML = `<div class="me" style="--me-top:${topH}px">
    ${err ? `<p class="me-err">${esc(err)}</p>` : ''}
    ${top()}${nav()}
    <div class="me-pane p-${tab}" role="tabpanel">${pane}</div>
  </div>`;
  const me = el.querySelector('.me'), nv = el.querySelector('.me-nav');
  if (me && nv) me.style.setProperty('--me-nav', `${nv.offsetHeight}px`);
  if (tab === 'path' && !jumped) { jumped = true; requestAnimationFrame(() => jump('auto')); }
}

// при зміні вкладки чи дня: якщо сторінка прокручена нижче вкладок, ставимо початок вкладки під липку навігацію,
// щоб нічого не стрибало і новий день починався згори
function toPane() {
  const pane = root?.querySelector('.me-pane'), nv = root?.querySelector('.me-nav');
  if (!pane || !nv) return;
  const topH = document.querySelector('.top')?.offsetHeight || 0;
  const y = Math.max(0, Math.round(window.scrollY + pane.getBoundingClientRect().top - topH - nv.offsetHeight - 14));
  if (window.scrollY > y) window.scrollTo({ top: y, behavior: 'instant' });
}

function jump(behavior = 'smooth') {
  const n = root?.querySelector('.me-row.now');
  if (n && n.offsetParent) n.scrollIntoView({ block: 'center', behavior });
}

function setTab(k) {
  if (!TABS.some(([t]) => t === k)) return;
  tab = k;
  try { localStorage.setItem(TAB_KEY, k); } catch { /* */ }
  if (k === 'path') jumped = false;
  render();
  if (k !== 'path') toPane();
}

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab2]');
    if (t) { setTab(t.dataset.tab2); return; }
    const m = e.target.closest('[data-mode]');
    if (m) { setMode(m.dataset.mode); return; }
    const o = e.target.closest('[data-open]');
    if (o) { dayView = o.dataset.open; setTab('day'); return; }
    const s = e.target.closest('[data-dstep]');
    if (s && !s.disabled) {
      const J = D.journey || {};
      const T = J.today || D.today;
      const n = Number(s.dataset.dstep);
      const cur = dayView || T;
      dayView = n === 0 ? null : add(cur, n);
      if (dayView && (dayView >= T || dayView < (J.start || T))) dayView = dayView >= T ? null : J.start;
      render();
      toPane();
      return;
    }
    if (e.target.closest('[data-jump]')) { jump(); return; }
    const g = e.target.closest('[data-goal]');
    if (g) { openGoal = openGoal === g.dataset.goal ? null : g.dataset.goal; render(); return; }
    const ac = e.target.closest('[data-ach]');
    if (ac) { openAch = openAch === ac.dataset.ach ? null : ac.dataset.ach; render(); root.querySelector('.me-feat')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  root.addEventListener('keydown', (e) => {
    const t = e.target.closest('[data-tab2]');
    if (!t || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = TABS.findIndex(([k]) => k === tab) + (e.key === 'ArrowRight' ? 1 : -1);
    const k = TABS[(i + TABS.length) % TABS.length][0];
    setTab(k);
    root.querySelector(`[data-tab2="${k}"]`)?.focus();
  });
}

export async function show(opts) {
  sb = opts.sb;
  MOCK = opts.mock;
  fake = opts.fake;
  if (root !== opts.root) {
    root = opts.root;
    root.innerHTML = '<div class="pth"></div>';
    bind();
    try { const k = new URLSearchParams(location.search).get('metab') || localStorage.getItem(TAB_KEY); if (TABS.some(([t]) => t === k)) tab = k; } catch { /* */ }
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.data) D = c.data; } catch { /* */ }
    }
  }
  jumped = false;
  render();
  await load();
}

export function forget() {
  D = null;
  dayView = null;
  openGoal = null;
  openAch = null;
  try { localStorage.removeItem(CACHE); localStorage.removeItem('life.path.v2'); localStorage.removeItem('life.path.v1'); } catch { /* */ }
}
