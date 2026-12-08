// LIFE «Путівник»: що ще треба налаштувати, як саме і що вже зроблено.
// Кроки, які видно в базі, позначаються самі (RPC setup_status(), міграція 17_guide). Кроки, яких база не бачить
// (захист від витоку, GitHub, реєстрація в панелі Supabase, ментор, імпорт), людина відмічає сама: setup_mark(key, done),
// позначка живе в базі й однакова на всіх пристроях. Демо: /demo/guide.json (tools/demo_guide.py), позначки лише в пам'яті.
// Кожен крок: навіщо, що зробити, фраза для Claude Code і інструкція в репозиторії.
// Картка «Прогрес на платформі курсу» (міграція 19_course_link, за бажанням): після зв'язування кодом з уроку база шле
// на платформу курсу лише стан кроків (ключ і done / part / todo). Без міграції 19 картки немає, решта працює як була.

let root, sb, MOCK, fake;
let D = null;
let err = null;
const open = new Set();
let C = null; // course_status(): null = міграції 19 немає або демо
let cErr = '';
let cBusy = false;
let pushed = false;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CFG = window.LIFE_CONFIG || {};
const LOCAL = window.LIFE_LOCAL || {};
const SB_URL = String(LOCAL.supabaseUrl || CFG.supabaseUrl || '').trim().replace(/\/+$/, '');
const SB_KEY = String(LOCAL.publishableKey || CFG.publishableKey || '').trim();
// Чи вимкнено реєстрацію, Supabase каже публічно (GET /auth/v1/settings → disable_signup): true / false, null якщо не вдалось
async function signupDisabled() {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(SB_URL) || !SB_KEY) return null;
  try {
    const r = await fetch(`${SB_URL}/auth/v1/settings`, { headers: { apikey: SB_KEY }, cache: 'no-store' });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.disable_signup === 'boolean' ? j.disable_signup : null;
  } catch {
    return null;
  }
}
// docsUrl веде на docs/modules у репозиторії людини: з нього беремо корінь репозиторію для посилань на інструкції
const REPO = String(CFG.docsUrl || '').trim().replace(/\/docs\/modules\/?$/, '');
const CONNECTED = (Array.isArray(CFG.connected) ? CFG.connected : []).filter(Boolean);
const isLocal = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const n = (v) => Number(v) || 0;
const plural = (k, a, b, c) => { const m10 = k % 10, m100 = k % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const dm = (iso) => (iso ? new Date(iso).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' }) : '');

// state: done | todo | part | manual (база не бачить, відмічаєш сам). opt: необов'язковий крок.
const STEPS = [
  {
    key: 'privacy', title: 'Захист від витоку', manual: true,
    why: 'Твоя копія обросте особистим: адреса бази, ім\'я, імена близьких. Хуки не пустять це в коміт.',
    how: ['git config core.hooksPath .githooks', 'пошта комітів: noreply-адреса GitHub', 'свої маркери в ~/.config/life-starter/private-markers.txt'],
    say: 'Налаштуй захист від витоку, крок 0 з CLAUDE.md',
    doc: ['README.md#захист-від-витоку', 'README, «Захист від витоку»'],
  },
  {
    key: 'supabase', title: 'База в Supabase',
    why: 'Уся система живе у твоєму безкоштовному проєкті: таблиці, бот, розклад.',
    how: ['акаунт на supabase.com, новий проєкт (регіон ближче до себе)', 'у Терміналі: login, link, db push', 'Database → Extensions: pg_cron і pg_net, якщо db push попросить'],
    say: 'Налаштуй мені LIFE',
    doc: ['docs/setup/supabase.md', 'Supabase: реєстрація і проєкт'],
    st: (s) => (s.schema && s.selfcheck ? ['done', 'Схема на місці, для анонімів нічого не відкрито'] : s.schema ? ['part', 'Схема є, але security_selfcheck() бачить відкрите для анонімів'] : ['todo']),
  },
  {
    key: 'settings', title: 'Ти і твої цілі',
    why: 'Звертання, часовий пояс, час чек-інів, норма їжі й ціль сну. Від них рахуються звички й Шлях.',
    how: ['Claude Code спитає і запише сам (крок 2 у CLAUDE.md)'],
    say: 'Запиши мої налаштування: ім\'я, часовий пояс, чек-іни, норма їжі, ціль сну',
    doc: ['CLAUDE.md', 'CLAUDE.md, крок 2'],
    st: (s) => {
      const miss = [];
      if (!s.settings?.name) miss.push('звертання');
      if (!s.settings?.email) miss.push('пошта входу');
      if (!s.settings?.checkins) miss.push('час чек-інів');
      if (!s.targets?.food) miss.push('норма їжі');
      if (!s.targets?.sleep) miss.push('ціль сну');
      return miss.length ? ['part', `Бракує: ${miss.join(', ')}`] : ['done', `Часовий пояс ${s.settings?.timezone || ''}`];
    },
  },
  {
    key: 'bot', title: 'Telegram-бот',
    why: 'Головний вхід даних: «з\'їв омлет», вага, нотатки, чек-іни кнопками.',
    how: ['поповни баланс Claude API (console.anthropic.com → Billing)', 'бот у @BotFather', 'у Терміналі: bash tools/setup_telegram.sh <ref>'],
    say: 'Підключи Telegram-бота, крок 3',
    doc: ['CLAUDE.md', 'CLAUDE.md, крок 3'],
    st: (s) => (s.bot?.functions_url && n(s.bot?.messages_in) ? ['done', `Повідомлень від тебе: ${n(s.bot.messages_in)}, останнє ${dm(s.bot.last_in)}`]
      : s.bot?.functions_url ? ['part', 'Функція є, але ти ще не писав боту'] : ['todo']),
  },
  {
    key: 'watch', title: 'Дані з годинника', opt: true,
    why: 'Сон, кроки, пульс, вага з ваг приходять самі, без жодного введення.',
    how: ['iPhone + Health Auto Export (платний)', 'ключ: select public.ingest_key_new(); у SQL Editor, одразу в заголовок x-life-key', 'Automations → REST API на health-ingest'],
    say: 'Підключи годинник, крок 4',
    doc: ['docs/setup/watch.md', 'Годинник: Health Auto Export'],
    st: (s) => (n(s.watch?.ok_7d) ? ['done', `Пакетів за тиждень: ${n(s.watch.ok_7d)}, останній ${dm(s.watch.last_ok)}`]
      : s.watch?.key ? ['part', 'Ключ є, але пакетів за тиждень не було'] : ['todo']),
  },
  {
    key: 'hosting', title: 'Дашборд в інтернеті',
    why: 'Щоб відкривати LIFE з телефона. Сайт статичний, хостинг безкоштовний.',
    how: ['адреса бази й ключ у config.local.js, ref у CSP', 'Vercel, Netlify чи Cloudflare Pages (GitHub Pages гірше: без захисту від вбудовування)', 'Supabase → Authentication → URL Configuration: адреса дашборда'],
    say: 'Виклади дашборд, крок 5',
    doc: ['docs/setup/hosting.md', 'Хостинг і GitHub'],
    st: (s) => (s.hosting ? ['done', s.hosting] : isLocal() ? ['part', 'Зараз відкрито з цього комп\'ютера'] : ['done', location.hostname]),
  },
  {
    key: 'login', title: 'Вхід і замок',
    why: 'Лише ти: пошта, код з автентифікатора, саме твій фактор, закрита реєстрація.',
    how: ['owner_uid і owner_factor (крок 6)', 'Authentication: вимкнути реєстрацію нових користувачів', 'на чужому пристрої після роботи «Вийти»'],
    say: 'Закрий двері, крок 6',
    doc: ['docs/setup/risks.md', 'Ризики і як їх закрито'],
    st: (s, m) => {
      const l = s.login || {};
      if (l.locked) return ['part', 'Дашборд заблоковано сторожем коду: select public.auth_unlock(); у панелі'];
      const miss = [];
      if (!l.owner_uid) miss.push('owner_uid');
      if (!l.owner_factor) miss.push('owner_factor');
      if (!l.mfa_required) miss.push('другий крок вимкнено');
      // реєстрацію перевіряємо запитом до Supabase; ручна позначка лише коли запит не вдався (демо, мережа)
      if (s.signup_disabled === false) miss.push('реєстрація відкрита: Authentication → Sign In / Providers → вимкни Allow new users to sign up');
      else if (s.signup_disabled == null && !m.signup_off) miss.push('відміть, що реєстрацію вимкнено');
      return miss.length ? ['part', `Бракує: ${miss.join(', ')}`] : ['done', 'Вхід лише твоїм кодом'];
    },
    mark: 'signup_off', markLabel: 'Реєстрацію в Supabase вимкнено',
  },
  {
    key: 'demo', title: 'Прибрати демо-дані',
    why: 'Вигадані 30 днів показують, як усе працює. Коли надивився, прибери.',
    how: ['«Налаштування» → «Прибрати демо-дані»', 'або select public.demo_clear();'],
    say: 'Прибери демо-дані',
    doc: ['CLAUDE.md', 'CLAUDE.md, «Демо-дані»'],
    st: (s) => (s.demo ? ['todo', 'Демо ще в базі'] : ['done', 'Лише твої дані']),
  },
  {
    key: 'import', title: 'Свої дані й імпорт',
    why: 'Історія ваги, їжі, щоденника з інших застосунків, щоб графіки не починались з нуля.',
    how: ['щодня: просто пиши боту', 'історія: CSV чи експорт застосунку, Claude Code перекладе в SQL', 'спершу пробний імпорт на 10 рядків'],
    say: 'Імпортуй мою історію ваги з файлу за docs/setup/import.md',
    doc: ['docs/setup/import.md', 'Внесення й імпорт даних'],
    st: (s, m) => {
      const o = s.own || {};
      const total = n(o.meals) + n(o.checkins) + n(o.notes) + n(o.diary) + n(o.weight);
      const bits = [['їжа', o.meals], ['чек-іни', o.checkins], ['нотатки', o.notes], ['щоденник', o.diary], ['зважування', o.weight]].filter(([, v]) => n(v)).map(([k, v]) => `${k} ${n(v)}`);
      if (m.import) return ['done', bits.length ? bits.join(', ') : 'Відмічено'];
      return total ? ['part', `Твоїх записів: ${bits.join(', ')}`] : ['todo', 'Твоїх записів ще немає'];
    },
    mark: 'import', markLabel: 'Історію перенесено (або не потрібна)',
  },
  {
    key: 'github', title: 'Свій репозиторій на GitHub', opt: true, manual: true,
    why: 'Резервна копія коду і зручні оновлення. Лише приватний: публічним роби, коли Action privacy зелений.',
    how: ['новий приватний репозиторій, push', 'секрет PRIVATE_MARKERS, Secret scanning', 'docsUrl у config.js, тоді плашки ведуть на інструкції'],
    say: 'Підключи мій GitHub за docs/setup/hosting.md',
    doc: ['docs/setup/hosting.md', 'Хостинг і GitHub'],
  },
  {
    key: 'modules', title: 'Розділи поза ядром', opt: true,
    why: 'Гроші, світло, підписки, машина: кожен має інструкцію і показує приклад, поки не підключений.',
    how: ['обери один розділ, почни з тих, де дані вводиш боту', 'ключ розділу в connected у config.js'],
    say: 'Підключи розділ «Подарунки» за docs/modules/gifts.md',
    doc: ['docs/modules/README.md', 'Розділи і свій модуль'],
    st: () => (CONNECTED.length ? ['done', `Підключено: ${CONNECTED.join(', ')}`] : ['todo', 'Поки лише ядро']),
  },
  {
    key: 'mentor', title: 'Ментор у Notion', opt: true, manual: true,
    why: 'Сторінка, з якої ChatGPT чи Claude знає твій контекст і веде розмови як ментор, а не з нуля.',
    how: ['сторінка «Ментор» з шаблону', 'дай асистенту доступ до неї через застосунок Notion', 'раз на тиждень оновлюй «Поточний контекст»'],
    say: 'Налаштуй ментора в Notion за docs/setup/mentor.md',
    doc: ['docs/setup/mentor.md', 'Ментор у Notion'],
  },
];

const STATE_TXT = { done: 'Зроблено', part: 'Частково', todo: 'Не зроблено', manual: 'Відміть сам' };

function docLink([path, label]) {
  if (REPO) return `<a href="${esc(`${REPO}/blob/main/${path}`)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  return `${esc(label)} <code>${esc(path.replace(/#.*$/, ''))}</code>`;
}

function stepState(step, s, marks) {
  if (step.manual) return marks[step.key] ? ['done', `Відмічено ${marks[step.key].split('-').reverse().slice(0, 2).join('.')}`] : ['manual'];
  return step.st ? step.st(s, marks) : ['todo'];
}

// Стан кожного кроку для платформи: лише done / part / todo (manual = ще не відмічено = todo)
function courseSteps(rows) {
  const out = {};
  for (const { st, s } of rows) out[st.key] = s[0] === 'manual' ? 'todo' : s[0];
  return out;
}

const tm = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(+d) ? `${d.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}` : '';
};
const CODE_TXT = {
  200: 'платформа прийняла',
  401: 'платформа не впізнала код: візьми новий в уроці і зв\'яжи ще раз',
  429: 'забагато запитів, спробує пізніше',
};

function courseCard() {
  if (!C) return '';
  const head = '<div class="gd-ch-h"><b>Прогрес на платформі курсу</b><small>за бажанням</small></div>';
  const note = cErr ? `<p class="gd-note gd-cerr">${esc(cErr)}</p>` : '';
  if (!C.linked) {
    return `<section class="card gd-course">${head}
      <p class="gd-cl">Якщо ти на курсі, візьми код в уроці «Налаштування LIFE» і встав сюди: на платформі твій прогрес установки позначатиметься сам.</p>
      <form class="gd-cf" data-clink>
        <input type="text" name="code" placeholder="lp_..." autocomplete="off" spellcheck="false" aria-label="Код з уроку" required>
        <button type="submit" class="btn-sm primary"${cBusy ? ' disabled' : ''}>Зв'язати</button>
      </form>
      ${note}
      <p class="gd-note">Іде лише стан ${STEPS.length} кроків: зроблено, частково чи ні. Жодних твоїх даних, платформа нічого не читає з твоєї бази.</p>
    </section>`;
  }
  const when = C.last_at ? `Надіслано ${esc(tm(C.last_at))}${C.last_code ? `, ${esc(CODE_TXT[C.last_code] || `платформа відповіла ${C.last_code}`)}` : ''}.` : 'Ще не надсилали.';
  return `<section class="card gd-course is-linked">${head}
    <p class="gd-cl"><span class="gd-ok">Зв'язано.</span> ${when} Оновлюється, коли відкриваєш Путівник, і раз на добу.</p>
    ${note}
    <button type="button" class="btn-sm" data-cunlink${cBusy ? ' disabled' : ''}>Відв'язати</button>
  </section>`;
}

function render() {
  if (!root) return;
  if (err && !D) { root.innerHTML = `<p class="empty">Не вдалось отримати стан установки: ${esc(err)}</p>`; return; }
  if (!D) return;
  const marks = D.marks || {};
  const rows = STEPS.map((st) => ({ st, s: stepState(st, D, marks) }));
  const need = rows.filter((r) => !r.st.opt);
  const doneN = need.filter((r) => r.s[0] === 'done').length;
  const next = rows.find((r) => !r.st.opt && r.s[0] !== 'done') || rows.find((r) => r.s[0] !== 'done');
  if (next && !open.size) open.add(next.st.key);
  const pct = Math.round((doneN / need.length) * 100);
  if (C?.linked && !pushed && !MOCK && !err) { pushed = true; coursePush(courseSteps(rows)); }
  root.innerHTML = `<div class="gd">
    <section class="card gd-top">
      <div class="gd-sum"><b>${doneN} з ${need.length}</b> обов'язкових ${plural(need.length, 'кроку', 'кроків', 'кроків')} ${doneN === need.length ? 'зроблено. Система твоя.' : 'зроблено'}</div>
      <div class="gd-bar" role="img" aria-label="${pct}%"><i style="width:${pct}%"></i></div>
      <p class="gd-lead">${next ? `Далі: <b>${esc(next.st.title)}</b>. Скажи Claude Code в теці репозиторію: «${esc(next.st.say)}».` : 'Усе зроблено. Далі живи і дописуй те, що потрібно саме тобі.'}</p>
      ${MOCK ? '<p class="gd-note">Демо: стан вигаданий, позначки не зберігаються.</p>' : ''}
      ${err ? `<p class="gd-note">Показано збережений стан: ${esc(err)}</p>` : ''}
    </section>
    ${courseCard()}
    <ol class="gd-list">${rows.map(({ st, s }, i) => `<li class="card gd-step is-${s[0]}${open.has(st.key) ? ' is-open' : ''}" data-k="${st.key}">
      <button type="button" class="gd-h" data-tog="${st.key}" aria-expanded="${open.has(st.key)}">
        <span class="gd-n">${s[0] === 'done' ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : i + 1}</span>
        <span class="gd-t"><b>${esc(st.title)}</b>${st.opt ? '<small>за бажанням</small>' : ''}<span class="gd-st">${STATE_TXT[s[0]]}${s[1] ? ` · ${esc(s[1])}` : ''}</span></span>
        <svg class="gd-ch" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="gd-b"${open.has(st.key) ? '' : ' hidden'}>
        <p>${esc(st.why)}</p>
        <ul>${st.how.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
        <p class="gd-say">Скажи Claude Code: <q>${esc(st.say)}</q></p>
        <p class="gd-doc">Інструкція: ${docLink(st.doc)}</p>
        ${st.manual || st.mark ? `<label class="gd-mark"><input type="checkbox" data-mark="${st.mark || st.key}"${marks[st.mark || st.key] ? ' checked' : ''}> ${esc(st.markLabel || 'Зроблено')}</label>` : ''}
      </div>
    </li>`).join('')}</ol>
    <p class="gd-foot">Кроки з базою позначаються самі. Решту база не бачить: відмічай сам, позначка однакова на всіх пристроях.</p>
  </div>`;
}

async function courseStatus() {
  const r = await sb.rpc('course_status');
  // немає функції (міграція 19 не застосована) чи інша помилка: картку не показуємо
  C = r.error ? null : r.data || null;
}

async function coursePush(steps, force) {
  try {
    const r = await sb.rpc('course_push', { p_steps: steps });
    if (r.error) throw r.error;
    if (r.data?.sent || force) setTimeout(() => courseStatus().then(render, () => {}), 4000);
  } catch (e) {
    cErr = `Не вдалось надіслати: ${e.message || e}`;
    render();
  }
}

async function courseLink(code) {
  cBusy = true; cErr = ''; render();
  try {
    const r = await sb.rpc('course_link', { p_token: code.trim() });
    if (r.error) throw r.error;
    C = r.data;
    pushed = false; // render() одразу надішле поточний стан
  } catch (e) {
    cErr = /bad code/.test(e.message || '') ? 'Це не схоже на код з уроку: він починається з lp_ і має 46 знаків.' : `Не вдалось зв'язати: ${e.message || e}`;
  }
  cBusy = false;
  render();
}

async function courseUnlink() {
  if (!confirm('Відв\'язати LIFE від платформи курсу? Платформа зітре твій прогрес установки.')) return;
  cBusy = true; cErr = ''; render();
  try {
    const r = await sb.rpc('course_unlink');
    if (r.error) throw r.error;
    C = { linked: false };
  } catch (e) {
    cErr = `Не вдалось відв'язати: ${e.message || e}`;
  }
  cBusy = false;
  render();
}

async function load() {
  try {
    let data;
    if (MOCK) data = await fake();
    else {
      const [r, signup] = await Promise.all([sb.rpc('setup_status'), signupDisabled(), courseStatus().catch(() => { C = null; })]);
      if (r.error) throw r.error;
      data = { ...(r.data || {}), signup_disabled: signup };
    }
    D = data || {};
    err = null;
  } catch (e) {
    err = e.message || String(e);
  }
  render();
}

async function setMark(key, done, box) {
  box.disabled = true;
  try {
    if (MOCK) {
      D.marks = { ...(D.marks || {}) };
      if (done) D.marks[key] = new Date().toISOString().slice(0, 10); else delete D.marks[key];
    } else {
      const r = await sb.rpc('setup_mark', { p_key: key, p_done: done });
      if (r.error) throw r.error;
      D.marks = r.data || {};
    }
  } catch (e) {
    box.checked = !done;
    err = e.message || String(e);
  }
  render();
}

function bind() {
  root.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-clink]');
    if (!f) return;
    e.preventDefault();
    if (!cBusy) courseLink(f.elements.code.value);
  });
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-cunlink]')) { if (!cBusy) courseUnlink(); return; }
    const t = e.target.closest('[data-tog]');
    if (!t) return;
    const k = t.dataset.tog;
    if (open.has(k)) open.delete(k); else open.add(k);
    render();
  });
  root.addEventListener('change', (e) => {
    const b = e.target.closest('[data-mark]');
    if (b) setMark(b.dataset.mark, b.checked, b);
  });
}

export async function show(opts) {
  if (!root) {
    ({ sb, mock: MOCK, fake } = opts);
    root = opts.root;
    bind();
  }
  if (!D) root.innerHTML = '<div class="skel gd-skel"></div>';
  await load();
}

export function forget() { D = null; }
