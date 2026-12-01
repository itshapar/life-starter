// LIFE «Я вчуся»: курси, які проходиш сам (шляхи навчання з кількох курсів).
// Окремо від «Навчання», де курси, які робиш для інших. Позначки ставить розширення браузера
// «LIFE Навчання» (функція learn → таблиця learn_progress),
// сюди RPC learn_overview() з is_owner(): уроки, години, темп за 14 днів, тижні, курси. Демо tools/demo_study.py.

const CACHE = 'life.study.v1';
const DAY = 864e5;
const SITE = {}; // шлях → [назва школи, адреса], напр. { 'my-path': ['Школа', 'https://…'] }

let root = null, sb = null, MOCK = false, fake = null, D = null, err = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hrs = (m) => (m / 60).toLocaleString('uk-UA', { maximumFractionDigits: 1 });
const num = (n) => n.toLocaleString('uk-UA', { maximumFractionDigits: 1 });
const plural = (n, a, b, c) => { const t = n % 10, h = n % 100; return t === 1 && h !== 11 ? a : t >= 2 && t <= 4 && (h < 12 || h > 14) ? b : c; };
const safeUrl = (u) => (/^https:\/\//.test(u || '') ? u : '');
// Посилання курсу: на Claude Academy сторінка курсу, а не його перший урок
const courseUrl = (u) => safeUrl(u);

async function load() {
  try {
    let data;
    if (MOCK) data = await fake();
    else {
      const r = await sb.rpc('learn_overview');
      if (r.error) throw r.error;
      data = r.data;
      try { localStorage.setItem(CACHE, JSON.stringify({ at: Date.now(), data })); } catch { /* */ }
    }
    D = data;
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  render();
}

function weeks(p) {
  const mon = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
  const w0 = mon(Date.now());
  const wk = Array.from({ length: 8 }, (_, i) => {
    const t = w0 - (7 - i) * 7 * DAY;
    const hit = (p.weeks || []).find((w) => mon(`${w.week}T12:00:00`) === t);
    return { t, n: hit ? hit.done : 0 };
  });
  const max = Math.max(1, ...wk.map((w) => w.n));
  return `<div class="lr-weeks" aria-label="Уроки по тижнях, останні 8">${wk.map((w) => {
    const d = new Date(w.t).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' });
    return `<span title="Тиждень з ${d}: ${w.n}"><i style="height:${Math.max(3, (w.n / max) * 44).toFixed(0)}px"${w.n ? '' : ' class="z"'}></i><em>${d}</em></span>`;
  }).join('')}</div>`;
}

function pathCard(p) {
  const left = p.lessons - p.done;
  const pace = p.done14 / 2;
  const eta = !left ? 'пройдено' : pace > 0 ? new Date(Date.now() + (left / pace) * 7 * DAY).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' }) : '—';
  const pct = Math.round((100 * p.done) / Math.max(1, p.lessons));
  const site = SITE[p.path];
  const kpi = (v, t) => `<div class="lr-kpi"><b>${v}</b><span>${esc(t)}</span></div>`;
  const last = p.last ? new Date(p.last).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' }) : '';
  return `<section class="card lr-path">
    <div class="lr-h"><h2>${esc(p.title || p.path)}</h2>${site ? `<a href="${esc(site[1])}" target="_blank" rel="noopener">${esc(site[0])}</a>` : ''}</div>
    <div class="lr-bar" role="img" aria-label="Пройдено ${pct}%"><i style="width:${pct}%"></i></div>
    <div class="lr-kpis">
      ${kpi(`${p.done}<small> з ${p.lessons}</small>`, `${plural(p.lessons, 'урок', 'уроки', 'уроків')} · ${pct}%`)}
      ${kpi(`${hrs(p.minutes_done)}<small> з ${hrs(p.minutes)}</small>`, 'годин за оцінкою курсів')}
      ${kpi(num(pace), `уроків на тиждень · ${hrs(p.minutes14 / 2)} год (за 14 днів)`)}
      ${kpi(esc(eta), left ? (pace > 0 ? `фініш у цьому темпі, лишилось ${left}` : 'фініш з’явиться, коли піде темп') : 'шлях пройдено')}
    </div>
    ${weeks(p)}
    <p class="lr-note">${last ? `Остання позначка ${esc(last)}.` : 'Ще жодної позначки.'} Позначки ставиш у розширенні «LIFE Навчання» на сторінці уроку.</p>
  </section>
  ${courses(p)}`;
}

function courses(p) {
  const list = p.courses || [];
  if (!list.length) return '';
  return `<section class="card lr-courses">
    <h2>Курси шляху</h2>
    <ol>${list.map((c, i) => {
      const pct = Math.round((100 * c.done) / Math.max(1, c.lessons));
      const st = c.done === c.lessons ? 'пройдено' : c.done ? 'в процесі' : '';
      const u = courseUrl(c.url);
      const t = esc(c.title || c.course);
      return `<li class="${c.done === c.lessons ? 'full' : c.done ? 'on' : ''}">
        <span class="lr-n">${i + 1}</span>
        <div class="lr-c">
          <div class="lr-ct">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>` : t}${st ? `<em>${st}</em>` : ''}</div>
          <div class="lr-bar sm"><i style="width:${pct}%"></i></div>
        </div>
        <span class="lr-cn">${c.done}/${c.lessons}${c.minutes ? `<small>${hrs(c.minutes)} год</small>` : ''}</span>
      </li>`;
    }).join('')}</ol>
  </section>`;
}

function render() {
  if (!root) return;
  if (!D) { if (err) root.innerHTML = `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>`; return; }
  const paths = D.paths || [];
  root.innerHTML = `<div class="lr">
    ${err ? `<p class="lr-alarm">Показую збережене: ${esc(err)}</p>` : ''}
    ${paths.length ? paths.map(pathCard).join('') : '<p class="card lr-empty">Ще немає жодного шляху. Постав розширення «LIFE Навчання» і познач перший урок: шлях з\'явиться тут сам.</p>'}
  </div>`;
}

export async function show(opts) {
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    if (!MOCK) {
      try { const c = JSON.parse(localStorage.getItem(CACHE) || 'null'); if (c?.data) D = c.data; } catch { /* */ }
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
