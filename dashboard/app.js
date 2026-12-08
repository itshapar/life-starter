// LIFE dashboard. Дані бере з RPC у Supabase (public.dashboard() та інші), кожна сама перевіряє,
// що вхід зробив власник (is_owner: пошта з app_config і код TOTP). Тут лише публічний ключ.
// Адреса проєкту й publishable key лежать у config.local.js (його ховають від git), решта налаштувань у config.js.
// Поки config.local.js порожній, дашборд показує демо.
const CFG = window.LIFE_CONFIG || {};
const LOCAL = window.LIFE_LOCAL || {};
// Старі копії (до config.local.js) тримали адресу й ключ у config.js: беремо і звідти, щоб оновлення не вимкнуло вхід
const SUPABASE_URL = String(LOCAL.supabaseUrl || CFG.supabaseUrl || '').trim();
const SUPABASE_KEY = String(LOCAL.publishableKey || CFG.publishableKey || '').trim();
// без адреси бази лишається тільки демо (вийти з нього нікуди)
const NO_DB = !SUPABASE_URL || !SUPABASE_KEY;
// ім'я для привітання на «Дні» (кличний відмінок), необов'язкове
const GREET_NAME = String(CFG.greetName || '').trim();
const TZ = 'Europe/Kyiv';
// Демо-режим: щоб показувати LIFE іншим. Дані вигадані (/demo/*.json, tools/make_demo.py і tools/demo_*.py),
// до бази ні одного запиту: замість клієнта Supabase заглушка. Вмикається кнопкою «Демо» в шапці
// або сам, поки config.local.js порожній. Адреса /?demo на сайті з базою демо не вмикає, а питає (askDemo нижче):
// інакше будь-хто посиланням стирав би власнику кеш і після виходу з демо виводив з акаунта.
const DEMO_FLAG = 'life.demo';
const DEMO = (() => {
  if (NO_DB) return true;
  try { return localStorage.getItem(DEMO_FLAG) === '1'; } catch { return false; }
})();
const kyivToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
// «Сьогодні» демо-даних пише tools/build_demo.py у demo/meta.json. Відкрили пізніше: дати зсуваються на різницю днів,
// щоб демо не старіло (календарні свята з fixed: true стоять на місці). Демо беруть і непідключені розділи.
const DEMO_ANCHOR = await fetch('/demo/meta.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((m) => m?.anchor || null).catch(() => null) || kyivToday();
const DEMO_SHIFT = Math.round((Date.parse(kyivToday()) - Date.parse(DEMO_ANCHOR)) / 864e5);
// Перший день «Дня»: у демо пів року тому, у справжньому режимі приходить з dashboard().from (перший день даних)
let EXPERIMENT_START = DEMO ? new Date(Date.parse(kyivToday()) - 179 * 864e5).toISOString().slice(0, 10) : kyivToday();
const CACHE_KEY = 'life.dashboard.v1';

// Ціль відбою і час чек-інів: запасні значення для демо. У справжньому режимі applyTargets() бере їх з dashboard().targets
// (bedtime з sleep_goals, morning_checkin і evening_checkin з app_config). BEDTIME_FINAL: кінцева ціль, до якої зсуваєшся;
// у справжньому режимі без окремого ключа дорівнює BEDTIME_GOAL, і рядка «наступний крок» немає.
let BEDTIME_GOAL = '23:30';
let BEDTIME_FINAL = '23:00';
let MORNING_AT = '7:22';
let EVENING_AT = '22:22';
const nextStep = () => (BEDTIME_FINAL !== BEDTIME_GOAL ? ` Наступний крок цілі: ${BEDTIME_FINAL}.` : '');

const HABITS = [
  { key: 'exercise', label: 'Зарядка' },
  { key: 'meditation', label: 'Медитація' },
];
// Мілпреп раз на тиждень: тиждень із суботи по п'ятницю, зроблено = є партія в meal_presets (day_view.mealprep)
const weekStartSat = (day) => addDays(day, -((new Date(`${day}T12:00:00`).getDay() + 1) % 7));
const PHASES = [
  { key: 'deep', label: 'Глибокий', color: 'var(--deep)' },
  { key: 'core', label: 'Основний', color: 'var(--core)' },
  { key: 'rem', label: 'REM', color: 'var(--rem)' },
  { key: 'awake', label: 'Прокидання', color: 'var(--awake)' },
];
const KIND_LABELS = {
  link: 'посилання', note: 'нотатка', recipe: 'рецепт', place: 'місце', book: 'книга',
  film: 'фільм', software: 'софт', product: 'товар', tutorial: 'туторіал', article: 'стаття', tv: 'серіал',
  idea: 'ідея', quote: 'цитата', video: 'відео', game: 'гра', other: 'інше',
};
// Тип нотатки: значок і назва фільтра (множина)
const KIND_META = {
  recipe: ['🍳', 'Рецепти'], place: ['📍', 'Місця'], software: ['💻', 'Софт'], product: ['🛍️', 'Товари'],
  book: ['📚', 'Книги'], film: ['🎬', 'Фільми'], tv: ['📺', 'Серіали'], tutorial: ['🎓', 'Туторіали'],
  article: ['📰', 'Статті'], link: ['🔗', 'Посилання'], note: ['📝', 'Нотатки'],
  idea: ['💡', 'Ідеї'], quote: ['💬', 'Цитати'], video: ['▶️', 'Відео'], game: ['🎮', 'Ігри'], other: ['📎', 'Інше'],
};
const SOURCE_LABELS = {
  youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', telegram: 'Telegram', github: 'GitHub',
  x: 'X', web: 'Сайти', manual: 'Вручну', albo: 'Albo',
};
const NOTES_CACHE = 'life.notes.v1';
const MEDS_CACHE = 'life.meds.v1';
const HEALTH_CACHE = 'life.health.v1';
const DIARY_CACHE = 'life.diary.v1';
// MOCK = без бази (демо-режим). Окремого ?mock на localhost у стартері немає: файли mock-*.json ніколи не читаються.
const MOCK = DEMO;
// Ядро стартера: ці розділи беруть дані з бази одразу. Решта у справжньому режимі показують вигаданий приклад
// з плашкою і в базу не ходять, доки ключ розділу не вписано в config.js connected (як підключити:
// docs/modules/<ключ>.md). Вкладки «Грошей» підключаються лише разом з самими «Грошима», «Улюбленець» разом
// з «Лікарями» (у них спільна medical_overview).
const CORE_SECS = new Set(['guide', 'today', 'trends', 'know', 'me', 'path', 'wellness', 'food', 'sleep', 'weight', 'habits', 'notes', 'diary', 'settings']);
const CONNECTED = new Set((Array.isArray(CFG.connected) ? CFG.connected : []).map((s) => String(s).trim()));
const NEEDS = { budget: 'money', flows: 'money', purchases: 'money', capital: 'money', portfolio: 'money', ops: 'money', pet: 'health' };
// true: справжній режим, а розділ не підключено. У демо усе й так вигадане, плашки немає.
const sample = (sec) => !MOCK && !!sec && !CORE_SECS.has(sec) && !(CONNECTED.has(sec) && (!NEEDS[sec] || CONNECTED.has(NEEDS[sec])));
// Необов'язкова адреса тек docs/modules у своєму репозиторії: тоді плашка веде на інструкцію посиланням
const DOCS_URL = String(CFG.docsUrl || '').trim().replace(/\/+$/, '');
const NOTES_PAGE = 40;
const APP_VERSION = '0.3.1';
// Лист-запрошення Supabase (Invite user) і «Magic link» з панелі ведуть на #access_token=…&refresh_token=… (implicit),
// а вхід тут лише PKCE: такі токени клієнт не бере. Прибираємо їх з адреси й історії ще до createClient
// і на формі входу пояснюємо, що робити. Помилка з посилання (застаріле, уже використане) приходить
// як error_description у # чи ?: теж прибираємо й показуємо людською мовою.
const AUTH_URL = (() => {
  const h = new URLSearchParams(location.hash.slice(1));
  const q = new URLSearchParams(location.search);
  const tokens = h.has('access_token') || h.has('refresh_token');
  const failed = h.has('error_description') || q.has('error_description');
  if (!tokens && !failed) return {};
  for (const k of ['error', 'error_code', 'error_description']) q.delete(k);
  const qs = q.toString();
  history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''));
  return { invited: h.get('type') === 'invite', tokens, failed };
})();
// адреса, з якою відкрили LIFE (setTab її чистить): /#money одразу відкриває «Гроші»
const START_HASH = location.hash;
const START_SEC = START_HASH;

// У демо будь-який виклик sb.* одразу повертає помилку без мережі, тож справжні дані сюди не потраплять навіть випадково
const offline = new Proxy(function () {}, {
  get: (t, k) => (k === 'then' ? undefined : offline),
  apply: () => Promise.resolve({ data: { session: null, subscription: { unsubscribe() {} } }, error: { message: 'Демо-режим: база вимкнена' } }),
});
// PKCE: посилання з листа відкриває сесію лише в тому браузері, де його запросили; код з адреси клієнт обмінює сам
const sb = DEMO ? offline : window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

// Вигадані дані: у демо /demo/*.json із датами, зсунутими на сьогодні
const shiftDates = (v) => {
  if (!DEMO_SHIFT) return v;
  if (Array.isArray(v)) return v.map(shiftDates);
  if (v && typeof v === 'object' && v.fixed === true) return v;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shiftDates(x)]));
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return v;
  if (v.length === 10) return new Date(Date.parse(v) + DEMO_SHIFT * 864e5).toISOString().slice(0, 10);
  const t = Date.parse(v);
  return Number.isNaN(t) ? v : new Date(t + DEMO_SHIFT * 864e5).toISOString();
};
const fakeCache = {};
function fake(name) {
  const url = `/demo/${name}.json`;
  fakeCache[name] ||= fetch(url, { cache: 'no-store' }).then((r) => r.json()).then(shiftDates);
  return fakeCache[name];
}
// Приклад для непідключеного розділу: завжди /demo/*.json, жодного запиту в базу
const sampleCache = {};
function demoData(name) {
  sampleCache[name] ||= fetch(`/demo/${name}.json`, { cache: 'no-store' }).then((r) => r.json()).then(shiftDates);
  return sampleCache[name];
}
// Демо показує «сьогодні» лише до поточної хвилини: їжі й тренувань пізніше за зараз ще не було
const notYet = (iso) => DEMO && iso && Date.parse(iso) > Date.now();

const $ = (id) => document.getElementById(id);
// Картинка з data-drop, що не завантажилась, зникає (замість onerror="", який CSP блокує)
document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement && e.target.hasAttribute('data-drop')) e.target.remove(); }, true);
const state = {
  data: null, fetchedAt: null, tab: 'today', range: 30, loading: false, email: '',
  notes: null, notesAt: null, notesLoading: false, notesShown: NOTES_PAGE,
  nf: { q: '', kind: '', source: '', collection: '', onlyNew: false },
  meds: null, medsAt: null, medsLoading: false, mf: { q: '', group: '' },
  health: null, healthAt: null, healthLoading: false, hf: { who: 'me' },
  diary: null, diaryAt: null, diaryLoading: false, df: { q: '' },
  meals: null, money: null, car: null,
  day: null, dayView: {}, dayLoading: {}, summaryDays: null,
  section: null, nscope: '',
};

// ---------- час і формат ----------
const fmtTime = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fmtDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtDayShort = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', day: 'numeric', month: '2-digit' });
const fmtWeekday = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', weekday: 'short' });
const fmtDayLong = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });

const todayKey = () => fmtDayKey.format(new Date());
const dayDate = (key) => new Date(key + 'T12:00:00Z');
const addDays = (key, n) => { const d = dayDate(key); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayShort = (key) => fmtDayShort.format(dayDate(key));
const weekday = (key) => fmtWeekday.format(dayDate(key));
const timeOf = (iso) => (iso ? fmtTime.format(new Date(iso)) : '');
const hm = (h) => {
  if (h == null) return '–';
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60), mm = total % 60;
  return hh ? `${hh} год ${mm} хв` : `${mm} хв`;
};
const hmShort = (h) => {
  if (h == null) return '–';
  const total = Math.round(h * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
const num = (v) => (v == null ? '–' : Math.round(v).toLocaleString('uk-UA'));
// Поки дані вантажаться: сірі блоки з переливом замість «Завантажую…»
const SKEL = '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:|tel:|#)/i.test(s) ? s : '#'; };
const hasSafeUrl = (u) => safeUrl(u) !== '#';

// Хвилини від 18:00 за місцевим часом, щоб 00:30 було «пізніше» за 23:30
const minutesFrom18 = (iso) => {
  const [h, m] = fmtTime.format(new Date(iso)).split(':').map(Number);
  return (h * 60 + m - 18 * 60 + 1440) % 1440;
};
const clockToFrom18 = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return (h * 60 + m - 18 * 60 + 1440) % 1440; };
const from18ToClock = (min) => { const t = (min + 18 * 60) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
const diffText = (min) => {
  const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
  return h ? `${h} год ${m} хв` : `${m} хв`;
};

// ---------- вхід ----------
// Перший крок: посилання на пошту власника (PKCE). Другий, обов'язковий: код із застосунку-автентифікатора (TOTP).
// Сервер (is_owner) віддає дані лише сесії власника з aal2, тож перевірки тут лише для зручності.
// Адреса ?mfa=setup після входу з кодом підключає ще один автентифікатор (новий телефон).
const PARAMS = new URLSearchParams(location.search);
// Підказка на формі, коли прийшли з листа-запрошення чи з посилання, що не спрацювало (AUTH_URL вище)
const LOGIN_HINT = AUTH_URL.invited ? 'Запрошення прийнято. Тепер введи свою пошту і натисни «Надіслати посилання»: увійдеш за посиланням з нового листа.'
  : AUTH_URL.tokens ? 'Це посилання для іншого способу входу. Введи свою пошту і натисни «Надіслати посилання».'
  : AUTH_URL.failed ? 'Посилання не спрацювало: воно застаріле або вже використане. Надішли нове.' : '';
function showLogin(msg = '', isError = false) {
  $('main').hidden = true;
  $('mfa').hidden = true;
  $('login').hidden = false;
  setLoginMsg(msg || LOGIN_HINT, isError || (!msg && AUTH_URL.failed));
}
function setLoginMsg(msg, isError = false) {
  $('login-msg').textContent = msg;
  $('login-msg').classList.toggle('error', isError);
}
function setMfaMsg(msg, isError = false) {
  $('mfa-msg').textContent = msg;
  $('mfa-msg').classList.toggle('error', isError);
}
function showMfa(html) {
  $('login').hidden = true;
  $('main').hidden = true;
  $('mfa').hidden = false;
  $('mfa-body').innerHTML = html;
  setMfaMsg('');
}

// Вихід, що справді відкликає сесію на сервері. Якщо токен доступу прострочений (дашборд годинами в фоні), запит
// logout дає 401, supabase-js лише чистить localStorage, а сесія з живим refresh token лишається в auth.sessions.
// Тому спершу оновлюємо сесію; не вийшло (мережа, токен уже відкликано) — все одно виходимо локально.
async function signOutClean(opts = { scope: 'local' }) {
  try {
    const { data } = await sb.auth.getSession();
    if (data?.session) await sb.auth.refreshSession();
  } catch (e) { /* виходимо локально */ }
  try { return await sb.auth.signOut(opts); } catch (e) { return { error: e }; }
}

// Пауза між листами. Вбудована пошта Supabase шле 2 листи на годину на весь проєкт і рахує кожен запит /otp,
// навіть відхилений, тож повторні кліки з'їдають ліміт без жодного листа. Кнопка спить хвилину після натискання
// (або скільки сказав сервер), час пам'ятає localStorage, щоб перезавантаження сторінки не обходило паузу.
const OTP_KEY = 'life.otp.until';
let otpTimer = 0;
let otpUntil = 0;
function otpWait(sec) {
  try { localStorage.setItem(OTP_KEY, String(Date.now() + sec * 1000)); } catch (e) { /* лише в пам'яті */ }
  otpTick(Date.now() + sec * 1000);
}
function otpTick(until) {
  otpUntil = until;
  const btn = $('login-form').querySelector('button[type="submit"]');
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  clearInterval(otpTimer);
  const step = () => {
    const left = Math.ceil((until - Date.now()) / 1000);
    btn.disabled = left > 0;
    btn.textContent = left > 0 ? `Надіслати ще раз через ${left} с` : btn.dataset.label;
    if (left <= 0) clearInterval(otpTimer);
  };
  step();
  otpTimer = setInterval(step, 1000);
}
{ let until = 0; try { until = Number(localStorage.getItem(OTP_KEY)) || 0; } catch (e) { /* немає сховища */ }
  if (until > Date.now()) otpTick(Math.min(until, Date.now() + 3600e3)); }

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter || e.target.querySelector('button');
  if (btn.disabled || Date.now() < otpUntil) return;
  btn.disabled = true;
  setLoginMsg('Надсилаю…');
  // shouldCreateUser: false — чужа пошта акаунта не створить. Екран однаковий для будь-якої пошти, але API відповідає
  // по-різному (невідома пошта: помилка, пошта власника: 200), тож пошта власника не секрет: захищає TOTP, а не вона
  let error = null;
  try {
    ({ error } = await sb.auth.signInWithOtp({
      email: $('email').value.trim().toLowerCase(),
      options: { emailRedirectTo: location.origin + location.pathname, shouldCreateUser: false },
    }));
  } catch (err) { error = err; }
  const status = Number(error?.status) || 0;
  const after = Number(/after (\d+) second/i.exec(error?.message || '')?.[1]) || 0;
  const offline = !!error && (!status || status >= 500);
  otpWait(offline ? 10 : after || 60);
  if (status === 429 && after) {
    // ліміт на одну людину: лист на цю пошту йшов менше хвилини тому
    setLoginMsg(`Лист недавно вже надсилали. Перевір пошту (і «Спам») або надішли новий через ${after} с.`, true);
  } else if (status === 429) {
    setLoginMsg('Ліміт листів вичерпано: вбудована пошта Supabase шле лише 2 листи на годину на весь проєкт, і кожне натискання рахується. Зачекай годину або підключи свій SMTP (Authentication → Emails).', true);
  } else if (offline) {
    setLoginMsg('Не вдалось надіслати: немає зв\'язку з Supabase. Перевір інтернет і спробуй ще раз.', true);
  } else {
    // успіх і 4xx (чужа пошта, кривий формат) звучать однаково: екран не каже, чия це пошта
    setLoginMsg('Якщо пошта правильна, лист уже в дорозі. Відкрий посилання на цьому ж пристрої й у цьому браузері.');
  }
});

// Після посилання: або вже aal2, або ввести код, або вперше налаштувати автентифікатор
async function gate() {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !data) { showLogin(error ? error.message : '', !!error); return; }
  const { data: f, error: fe } = await sb.auth.mfa.listFactors();
  if (fe) { showLogin(fe.message, true); return; }
  if (data.currentLevel === 'aal2') {
    if (PARAMS.get('mfa') === 'setup') { showEnroll(f.all || [], true); return; }
    startApp();
    return;
  }
  // f.totp у supabase-js лише підтверджені фактори TOTP
  const totp = (f.totp || []).filter((x) => x.status !== 'unverified');
  if (totp.length) showChallenge(totp);
  else showEnroll(f.all || []);
}

const codeForm = (label) => `<form id="mfa-form" class="pw-form" autocomplete="off">
    <input id="mfa-code" class="code" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="one-time-code" placeholder="000000" required>
    <button type="submit" class="btn primary">${label}</button>
  </form>`;

// Код перевіряємо проти кожного підтвердженого фактора по черзі (спершу той, що спрацював минулого разу),
// тож годиться код з будь-якого підключеного телефона. Кожна невдала спроба рахується в ліміт GoTrue
// (~30 кодів, далі 429), тому на 429 зупиняємось одразу.
const MFA_LAST = 'life.mfa.last';
function bindCode(factorIds, done = gate) {
  let ids = [].concat(factorIds);
  try { const last = localStorage.getItem(MFA_LAST); if (ids.includes(last)) ids = [last, ...ids.filter((x) => x !== last)]; } catch (e) { /* без сховища */ }
  $('mfa-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = $('mfa-code').value.replace(/\D/g, '');
    if (code.length !== 6) { setMfaMsg('Потрібно 6 цифр.', true); return; }
    const btn = e.submitter || e.target.querySelector('button');
    btn.disabled = true;
    setMfaMsg('Перевіряю…');
    let error = null;
    for (const factorId of ids) {
      ({ error } = await sb.auth.mfa.challengeAndVerify({ factorId, code }));
      if (!error) { try { localStorage.setItem(MFA_LAST, factorId); } catch (e) { /* не страшно */ } break; }
      if (Number(error.status) === 429) break;
    }
    btn.disabled = false;
    if (error) {
      $('mfa-code').value = '';
      setMfaMsg(Number(error.status) === 429 ? 'Забагато спроб коду. Зачекай кілька хвилин і введи свіжий код.'
        : 'Код не підійшов. Дочекайся наступного коду і спробуй ще.', true);
      return;
    }
    done();
  });
  $('mfa-code').focus();
}

function showChallenge(factors) {
  const one = factors.length === 1 ? factors[0] : null;
  showMfa(`<h2>Другий крок</h2>
    <p class="muted">${one ? `Введи 6 цифр із застосунку-автентифікатора${one.friendly_name ? ` (${esc(one.friendly_name)})` : ''}.`
      : `Введи 6 цифр з будь-якого з підключених автентифікаторів (${factors.length}).`}</p>
    ${codeForm('Підтвердити')}`);
  bindCode(factors.map((x) => x.id));
}

async function showEnroll(all, extra = false) {
  // Незавершені спроби налаштування прибираємо, щоб почати з чистого ключа
  for (const f of all) {
    if (f.factor_type === 'totp' && f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id });
  }
  // назва фактора має бути унікальною: другий телефон того ж дня з назвою «LIFE <дата>» Supabase відхилить
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `LIFE ${todayKey()} ${Math.random().toString(36).slice(2, 6)}`, issuer: 'LIFE' });
  if (error) {
    const m = String(error.message || error);
    const why = /friendly name|already exists|name_conflict/i.test(m + (error.code || '')) ? 'автентифікатор з такою назвою вже є. Онови сторінку й спробуй ще раз.'
      : /insufficient_aal|aal2/i.test(m + (error.code || '')) ? 'спершу введи код з уже підключеного автентифікатора, потім додавай новий.'
      : /not.?enabled|enroll_not_enabled|enroll is disabled/i.test(m + (error.code || '')) ? 'у Supabase вимкнено TOTP. Увімкни його: Authentication → Multi-Factor (локально: [auth.mfa.totp] у config.toml).'
      : `${m}.`;
    showMfa(`<h2>${extra ? 'Ще один автентифікатор' : 'Захист входу'}</h2>`);
    setMfaMsg(`Не вдалось почати налаштування: ${why}`, true);
    return;
  }
  showMfa(`<h2>${extra ? 'Ще один автентифікатор' : 'Захист входу'}</h2>
    ${extra ? '<p class="muted">Додай той самий захист на ще один пристрій: новий ключ, старий автентифікатор теж лишається.</p>'
      : `<p class="muted">Один раз і обов'язково: без цього LIFE не відкриється. Посилання з пошти доводить, що пошта твоя, а другий крок захищає дані, навіть якщо хтось дістанеться до пошти.</p>
    <p class="muted">Знадобиться застосунок-автентифікатор на телефоні: він показує 6 цифр, що міняються кожні 30 секунд. Підійде будь-який з TOTP: Google Authenticator, Microsoft Authenticator, 1Password, Bitwarden (є в App Store і Google Play, безкоштовні). Не клади ключ туди, де лежить доступ до твоєї пошти.</p>`}
    <ol class="steps">
      <li>Скопіюй ключ і в автентифікаторі вибери «Ввести ключ вручну» (тип: за часом) або відскануй QR.</li>
      <li>Введи 6 цифр, які він покаже. Далі при кожному вході: посилання з пошти, потім код.</li>
    </ol>
    <div class="secret"><code>${esc(data.totp.secret)}</code><button type="button" id="copy-secret" class="btn ghost">Скопіювати</button></div>
    <details class="qr-box"><summary>QR-код</summary><img id="totp-qr" class="qr" alt="QR-код ключа"></details>
    ${codeForm('Увімкнути захист')}`);
  $('totp-qr').src = data.totp.qr_code;
  $('copy-secret').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(data.totp.secret); setMfaMsg('Ключ скопійовано.'); } catch { setMfaMsg('Скопіюй ключ вручну.', true); }
  });
  // після підключення прибираємо ?mfa=setup з адреси, щоб перезавантаження не почало ще одне
  // і з PARAMS теж: gate() читає саме його, інакше він почав би ще одне підключення
  bindCode(data.id, () => { if (extra) { PARAMS.delete('mfa'); history.replaceState(null, '', location.pathname); } gate(); });
}

$('mfa-logout').addEventListener('click', async () => {
  // виходимо лише на цьому пристрої (signOut без scope = global і викидає всі пристрої); усюди лише «Вийти на всіх пристроях»
  await signOutClean({ scope: 'local' });
  clearCache();
  showLogin();
});

// ---------- дані ----------
function loadCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return;
    const c = JSON.parse(raw);
    state.data = c.data;
    applyTargets(c.data?.targets);
    if (!DEMO && c.data?.from) EXPERIMENT_START = String(c.data.from).slice(0, 10);
    state.fetchedAt = c.at;
  } catch { /* кеш недоступний, не страшно */ }
  try {
    const n = JSON.parse(localStorage.getItem(NOTES_CACHE) || 'null');
    if (n) { state.notes = n.notes; state.notesAt = n.at; }
  } catch { /* */ }
  try {
    const m = sample('meds') ? null : JSON.parse(localStorage.getItem(MEDS_CACHE) || 'null');
    if (m) { state.meds = m.meds; state.medsAt = m.at; }
  } catch { /* */ }
  try {
    const h = sample('health') ? null : JSON.parse(localStorage.getItem(HEALTH_CACHE) || 'null');
    if (h) { state.health = h.health; state.healthAt = h.at; }
  } catch { /* */ }
  try {
    const j = JSON.parse(localStorage.getItem(DIARY_CACHE) || 'null');
    if (j) { state.diary = j.diary; state.diaryAt = j.at; }
  } catch { /* */ }
  for (const [key, x] of Object.entries(EXTRA)) {
    if (sample(x.sec)) continue;
    try {
      const c = JSON.parse(localStorage.getItem(x.cache) || 'null');
      if (c) state[key] = c.v;
    } catch { /* */ }
  }
}
// Що лишається після виходу: лише вигляд і службове. Усе інше з префіксом life. (кеші даних, чернетки, чекліст
// походів) стирається: на спільному комп'ютері нічого особистого на диску не лишається.
// Залишаємо: тему, діапазон, групу меню, налаштування розділів (life.<sec>.prefs*), вкладки (life.<sec>.tab),
// вибір пристрою екранного часу і прапорці демо.
const KEEP_KEY = /^life\.(theme|range|side\.group|screen\.dev|demo(\.signout)?|[a-z0-9]+\.prefs[a-z0-9.]*|[a-z0-9]+\.tab)$/;
function wipeLocal() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('life.') && !KEEP_KEY.test(k)) localStorage.removeItem(k);
  } catch { /* */ }
  try { sessionStorage.clear(); } catch { /* */ }
  // кеш обкладинок service worker (life-img): які ігри й фільми, видно з нього; кеш оболонки без особистого, лишаємо
  try { caches?.delete('life-img'); } catch { /* */ }
  try { indexedDB.deleteDatabase('life-money'); } catch { /* */ }
}
// Демо (кнопкою, /?demo без бази чи порожній config.local.js) справжніх даних не показує, тож і на диску їх не тримає:
// кеш з минулого входу стирається одразу. Сесія входу лишається, вихід з демо тоді виходить і з акаунта.
if (DEMO) wipeLocal();
// Автоблокування сюди не веде: воно лише перезавантажує сторінку, кеш лишається, щоб розблокування було швидким.
function clearCache() {
  wipeLocal();
  state.data = null;
  state.notes = null;
  state.meds = null;
  state.health = null;
  state.diary = null;
  for (const key of Object.keys(EXTRA)) state[key] = null;
  moneyMod?.forget();
  for (const m of Object.values(modLoaded)) m.forget?.();
}

async function loadNotes() {
  if (state.notesLoading) return;
  state.notesLoading = true;
  try {
    const { data, error } = await sb.rpc('notes_all');
    if (error) throw error;
    state.notes = data || [];
    state.notesAt = new Date().toISOString();
    try { localStorage.setItem(NOTES_CACHE, JSON.stringify({ notes: state.notes, at: state.notesAt })); } catch { /* */ }
  } catch (err) {
    if (!state.notes && $('notes-list')) $('notes-list').innerHTML = `<p class="empty">Не вдалось завантажити нотатки: ${esc(err.message || err)}</p>`;
  } finally {
    state.notesLoading = false;
  }
  if (state.notes) renderNotes();
  renderKnowAll();
  updateSettingsFresh();
}

async function loadMeds() {
  if (state.medsLoading) return;
  state.medsLoading = true;
  try {
    const { data, error } = sample('meds') ? { data: await demoData('meds') } : await sb.rpc('medicines_list');
    if (error) throw error;
    state.meds = data || [];
    state.medsAt = new Date().toISOString();
    if (!sample('meds')) try { localStorage.setItem(MEDS_CACHE, JSON.stringify({ meds: state.meds, at: state.medsAt })); } catch { /* */ }
  } catch (err) {
    if (!state.meds && $('meds-list')) $('meds-list').innerHTML = `<p class="empty">Не вдалось завантажити аптечку: ${esc(err.message || err)}</p>`;
  } finally {
    state.medsLoading = false;
  }
  if (state.meds) renderMeds();
  renderKnowAll();
}

async function loadHealth() {
  if (state.healthLoading) return;
  state.healthLoading = true;
  try {
    const { data, error } = sample('health') ? { data: await demoData('health') } : await sb.rpc('medical_overview');
    if (error) throw error;
    state.health = data || { records: [], appointments: [], pets: [] };
    state.healthErr = false;
    state.healthAt = new Date().toISOString();
    if (!sample('health')) try { localStorage.setItem(HEALTH_CACHE, JSON.stringify({ health: state.health, at: state.healthAt })); } catch { /* */ }
  } catch (err) {
    // запам'ятати збій: інакше wellNow() нижче знову кличе loadHealth(), і помилка крутиться запитами без кінця
    state.healthErr = true;
    if (!state.health && $('view-health')) $('view-health').innerHTML = `<p class="empty">Не вдалось завантажити: ${esc(err.message || err)}</p>`;
  } finally {
    state.healthLoading = false;
  }
  if (state.health) { renderHealth(); renderPet(); }
  if (!$('well-now').hidden) wellNow();
  renderKnowAll();
}
function saveCache() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ data: state.data, at: state.fetchedAt })); } catch { /* ігноруємо */ }
}

async function refresh() {
  if (state.loading || MOCK) return;
  state.loading = true;
  $('refresh').classList.add('spin');
  try {
    const { data, error } = await sb.rpc('dashboard', { p_from: null });
    if (error) {
      if (error.code === '42501' || /forbidden/i.test(error.message)) {
        const { data: lvl } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (lvl?.currentLevel !== 'aal2') { gate(); return; }
        await signOutClean({ scope: 'local' });
        clearCache();
        showLogin('Цей акаунт не має доступу до LIFE.', true);
        return;
      }
      throw error;
    }
    state.data = data;
    applyTargets(data?.targets);
    if (data?.from) EXPERIMENT_START = String(data.from).slice(0, 10);
    state.fetchedAt = new Date().toISOString();
    saveCache();
    render();
    loadDayView(curDay(), true);
    loadNotes();
    loadMeds();
    loadHealth();
    loadDiary();
    for (const key of Object.keys(EXTRA)) if (!EXTRA[key].lazy || state[key] != null) loadExtra(key);
    moneyMod?.load();
  } catch (err) {
    renderFreshness(navigator.onLine ? `Помилка оновлення: ${err.message || err}` : 'Немає мережі, показую збережене');
  } finally {
    state.loading = false;
    $('refresh').classList.remove('spin');
  }
}

async function startApp() {
  const { data: { session } } = await sb.auth.getSession();
  state.email = session?.user?.email || '';
  $('login').hidden = true;
  $('mfa').hidden = true;
  $('main').hidden = false;
  loadCache();
  renderSettings();
  if (state.data) render();
  if (state.notes) renderNotes();
  if (state.meds) renderMeds();
  if (state.health) { renderHealth(); renderPet(); }
  setTab(state.tab);
  if (startsInSection()) openSection(START_SEC.slice(1));
  if (START_SEC === '#me' || START_SEC === '#path') setTab('me');
  await refresh();
}

// ---------- допоміжне для даних ----------
function lastNight(d) {
  const nights = d.sleep || [];
  if (!nights.length) return null;
  const today = todayKey();
  return nights.find((n) => n.night === today) || nights[nights.length - 1];
}
const dayRow = (d, key) => (d.days || []).find((x) => x.day === key);
const checkin = (d, key, kind) => (d.checkins || []).find((c) => c.day === key && c.kind === kind);
const statRow = (d, key) => (d.stats || []).find((s) => s.day === key);
// задачі (знімок Todoist з вечірнього чек-іну) показуються, лише коли такі знімки вже є
const hasTasks = (d) => MOCK || (d?.stats || []).some((s) => s.tasks_done != null);
function lastValue(d, field) {
  const rows = (d.days || []).filter((r) => r[field] != null);
  return rows.length ? rows[rows.length - 1] : null;
}
function dayKeys(range) {
  const end = todayKey();
  let start = EXPERIMENT_START;
  if (range !== 'all') {
    const s = addDays(end, -(range - 1));
    if (s > start) start = s;
  }
  const out = [];
  for (let k = start; k <= end; k = addDays(k, 1)) out.push(k);
  return out;
}
function bedtimeStatus(startIso) {
  const m = minutesFrom18(startIso);
  const delta = m - clockToFrom18(BEDTIME_GOAL);
  if (delta <= 0) return { cls: 'good', text: delta === 0 ? 'рівно в ціль' : `на ${diffText(delta)} раніше цілі` };
  if (delta <= 30) return { cls: 'warn', text: `на ${diffText(delta)} пізніше цілі` };
  return { cls: 'bad', text: `на ${diffText(delta)} пізніше цілі` };
}

// ---------- рендер ----------
function render() {
  if (!state.data) return;
  renderDemoDb();
  renderFreshness();
  renderToday();
  renderTrends();
}

function renderFreshness(extra) {
  const d = state.data;
  const parts = DEMO ? ['вигадані дані'] : [];
  if (state.fetchedAt) parts.push(`оновлено ${timeOf(state.fetchedAt)}`);
  const hr = d?.last?.metrics?.heart_rate;
  if (hr) parts.push(`годинник ${dayShort(fmtDayKey.format(new Date(hr)))} ${timeOf(hr)}`);
  if (extra) parts.push(extra);
  $('freshness').textContent = parts.join(' · ');
}

function watchStale(d) {
  // поки в базі демо-дані (свіжа установка), «годинник мовчить» лише лякає: їхній пульс просто закінчується вчора
  if (d?.demo === true) return null;
  const hr = d?.last?.metrics?.heart_rate;
  if (!hr) return null;
  const hours = (Date.now() - new Date(hr).getTime()) / 3600000;
  return hours > 12 ? hr : null;
}

// Привітання і чесний рядок про відбій (час за місцевим часом)
function greeting() {
  const now = new Date().toISOString();
  const [h] = fmtTime.format(new Date()).split(':').map(Number);
  const m18 = minutesFrom18(now);
  const goal = clockToFrom18(BEDTIME_GOAL);
  const left = goal - m18;
  if (h >= 5 && h < 12) return { g: 'Доброго ранку', s: `Ранковий чек-ін о ${MORNING_AT}: сон, настрій, енергія.` };
  if (h >= 12 && h < 18) return { g: 'Доброго дня', s: `Відбій сьогодні о ${BEDTIME_GOAL}.${nextStep()}` };
  if (left > 0) {
    const s = m18 >= clockToFrom18(EVENING_AT)
      ? `До відбою ${diffText(left)}. Закривай ноутбук.`
      : `До відбою о ${BEDTIME_GOAL} лишилось ${diffText(left)}. Вечірній чек-ін о ${EVENING_AT}.`;
    return { g: 'Добрий вечір', s };
  }
  return { g: 'Доброї ночі', s: `Відбій о ${BEDTIME_GOAL} минув ${diffText(-left)} тому. Час спати, решта почекає.`, late: true };
}

// Сім ночей: коли ліг відносно цілі
function bedStrip(d, end = todayKey()) {
  const today = end;
  const keys = [];
  for (let i = 6; i >= 0; i--) keys.push(addDays(today, -i));
  const pts = keys.map((k) => {
    const n = (d.sleep || []).find((x) => x.night === k && x.start);
    return { k, m: n ? minutesFrom18(n.start) : null, t: n ? timeOf(n.start) : '' };
  });
  const have = pts.filter((p) => p.m != null);
  if (!have.length) return '';
  const goal = clockToFrom18(BEDTIME_GOAL);
  const lo = Math.min(goal - 45, ...have.map((p) => p.m));
  const hi = Math.max(goal + 90, ...have.map((p) => p.m));
  const W = 336, top = 16, bot = 54;
  const y = (m) => top + ((m - lo) / (hi - lo)) * (bot - top);
  const gy = y(goal);
  const onTime = have.filter((p) => p.m <= goal).length;
  const cols = pts.map((p, i) => {
    const x = 24 + i * 48;
    const lbl = `<text class="dl" x="${x}" y="88">${esc(weekday(p.k))}</text>`;
    if (p.m == null) return `<circle cx="${x}" cy="${gy}" r="2.5" fill="var(--axis)" stroke="none"/>${lbl}`;
    const delta = p.m - goal;
    const cls = delta <= 0 ? 'ok' : delta <= 30 ? 'meh' : 'late';
    const py = y(p.m);
    return `<line class="stem" x1="${x}" y1="${gy}" x2="${x}" y2="${py}"/><circle class="${cls}" cx="${x}" cy="${py}" r="6"><title>${esc(dayShort(p.k))}: ${esc(p.t)}</title></circle>
      <text class="tv" x="${x}" y="${py > gy ? py + 18 : py - 11}">${esc(p.t)}</text>${lbl}`;
  }).join('');
  return `<div class="bedstrip"><div class="bh"><span>Відбій за 7 ночей</span><span>${onTime} з ${have.length} вчасно</span></div>
    <svg viewBox="0 0 ${W} 92" role="img" aria-label="Час відбою за 7 ночей, ціль ${BEDTIME_GOAL}">
      <line class="goal" x1="0" x2="${W}" y1="${gy}" y2="${gy}"/><text class="gl" x="${W}" y="${gy - 4}" text-anchor="end">${BEDTIME_GOAL}</text>${cols}</svg></div>`;
}

// Мінітренд за 14 днів для плитки
function spark(d, field, end = todayKey(), minPts = 2) {
  const today = end;
  const vals = [];
  const get = typeof field === 'function' ? field : (k) => dayRow(d, k)?.[field];
  for (let i = 13; i >= 0; i--) vals.push(get(addDays(today, -i)) ?? null);
  const pts = vals.map((v, i) => (v == null ? null : [i, v])).filter(Boolean);
  if (pts.length < minPts) return '<svg class="spark" viewBox="0 0 100 30" aria-hidden="true"></svg>';
  const vs = pts.map((p) => p[1]);
  const mn = Math.min(...vs), mx = Math.max(...vs), span = mx - mn || 1;
  const f0 = pts[0][0], fw = Math.max(13 - f0, 1);
  const X = (i) => ((i - f0) / fw) * 100, Y = (v) => 26 - ((v - mn) / span) * 22;
  const line = pts.map(([i, v], j) => `${j ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${X(pts[pts.length - 1][0]).toFixed(1)} 30 L${X(pts[0][0]).toFixed(1)} 30 Z`;
  return `<svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="${area}"/><path class="l" d="${line}" vector-effect="non-scaling-stroke"/></svg>`;
}

// ---------- день: перемикання між днями, усі записи і висновок ----------
const DAY_STRIP = 14;
const curDay = () => state.day || todayKey();
const relDay = (key) => {
  const t = todayKey();
  if (key === t) return 'сьогодні';
  if (key === addDays(t, -1)) return 'вчора';
  return '';
};
const secs = (s) => hmShort((s || 0) / 3600);
let SCREEN_GOAL = BEDTIME_FINAL; // ноутбук закрито до кінцевої цілі відбою (applyTargets оновлює)
let STEPS_GOAL = 8000; // запасна ціль кроків; у справжньому режимі dashboard().targets.steps (habit_defs, звичка steps)
let KCAL_TARGET = 2000; // запасна норма (як у базі за замовчуванням) для демо; у справжньому режимі applyTargets() бере dashboard().targets.kcal

async function loadDayView(key, force) {
  if (state.dayLoading[key] || (!force && state.dayView[key])) return;
  state.dayLoading[key] = true;
  try {
    let data;
    if (DEMO) {
      const views = await fake('day');
      const off = Math.round((Date.parse(todayKey()) - Date.parse(key)) / 864e5);
      data = structuredClone(views[off] || views[Object.keys(views).length - 1]);
      data.workouts = (data.workouts || []).filter((w) => !notYet(w.start));
      data.day = key;
    } else if (MOCK) data = { ...(await fake('day')), day: key };
    else {
      const res = await sb.rpc('day_view', { p_day: key });
      if (res.error) throw res.error;
      data = res.data;
    }
    state.dayView[key] = data;
    if (data?.summary_days) state.summaryDays = new Set(data.summary_days);
  } catch (err) {
    state.dayView[key] = { error: String(err.message || err) };
  } finally {
    state.dayLoading[key] = false;
  }
  if (curDay() === key && state.data) renderToday();
}

function setDay(key) {
  const t = todayKey();
  if (key > t) key = t;
  if (key < EXPERIMENT_START) key = EXPERIMENT_START;
  state.day = key === t ? null : key;
  renderToday();
  loadDayView(key);
  // сусідні дні наперед, щоб перемикання було миттєвим
  loadDayView(addDays(key, -1));
  if (key < t) loadDayView(addDays(key, 1));
  // стрілки, стрічка днів і свайп тримають позицію (keepBar), нагору лише з клавіатури чи переходу з інших місць
  if (!keepTabs) window.scrollTo({ top: 0 });
}

function dayNav(day) {
  const t = todayKey();
  const end = day > addDays(t, -DAY_STRIP + 4) ? t : addDays(day, 3);
  const keys = [];
  for (let i = DAY_STRIP - 1; i >= 0; i--) {
    const k = addDays(end, -i);
    if (k >= EXPERIMENT_START) keys.push(k);
  }
  const has = state.summaryDays || new Set();
  const title = fmtDayLong.format(dayDate(day));
  const rel = relDay(day);
  const chev = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  // v31: дата ліворуч, позначка «сьогодні»/«вчора» поруч; стрілки однією парою праворуч («стрілочки некрасиві»)
  return `<nav class="daynav" aria-label="Вибір дня">
    <div class="dn-head">
      <div class="dn-title"><b>${esc(title.charAt(0).toUpperCase() + title.slice(1))}</b>${rel ? `<span class="dn-rel">${rel}</span>` : ''}${day !== t ? `<button type="button" class="dn-today" data-day="${t}">До сьогодні</button>` : ''}</div>
      <div class="dn-arrows">
        <button type="button" class="dn-arrow" data-day="${addDays(day, -1)}" ${day <= EXPERIMENT_START ? 'disabled' : ''} aria-label="Попередній день">${chev('M14.5 6l-6 6 6 6')}</button>
        <button type="button" class="dn-arrow" data-day="${addDays(day, 1)}" ${day >= t ? 'disabled' : ''} aria-label="Наступний день">${chev('M9.5 6l6 6-6 6')}</button>
      </div>
    </div>
    <div class="dn-strip" id="dn-strip">${keys.map((k) => `<button type="button" class="dn-d${k === day ? ' on' : ''}${k === t ? ' td' : ''}" data-day="${k}" aria-label="${esc(fmtDayLong.format(dayDate(k)))}"${k === day ? ' aria-current="date"' : ''}>
      <span class="w">${esc(weekday(k))}</span><span class="n">${Number(k.slice(8))}</span><i class="${has.has(k) ? 'ai' : ''}"></i></button>`).join('')}</div>
  </nav>`;
}

function summaryCard(day, v) {
  const isToday = day === todayKey();
  if (!v) return `<section class="card ai-card"><h2>Висновок дня</h2><p class="empty">Завантажую…</p></section>`;
  if (v.error) return `<section class="card ai-card"><h2>Висновок дня</h2><p class="empty">Не вдалось завантажити день: ${esc(v.error)}</p></section>`;
  const s = v.summary;
  if (!s) {
    return `<section class="card ai-card muted-card"><h2>Висновок дня</h2><p class="empty">${isToday
      ? `Зʼявиться після вечірнього чек-іну о ${EVENING_AT}: два-три речення про сон, їжу, рух і екран.`
      : 'За цей день висновку немає.'}</p></section>`;
  }
  const tone = { good: 'good', mixed: 'warn', bad: 'bad' }[s.tone] || '';
  return `<section class="card ai-card${tone ? ` tone-${tone}` : ''}">
    <h2>Висновок дня</h2>
    <p class="ai-text">${esc(s.text)}</p>
    ${(s.highlights || []).length ? `<ul class="ai-hl">${s.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
  </section>`;
}

const kjToKcal = (q, u) => (q == null ? null : /kj/i.test(u || '') ? q / 4.184 : q);
function workoutRow(w) {
  const d = w.data || {};
  const qty = (x) => (x && typeof x === 'object' ? x.qty : x);
  const dur = d.duration != null ? Number(d.duration) / 3600 : (w.end && w.start ? (new Date(w.end) - new Date(w.start)) / 3600000 : null);
  const kcal = kjToKcal(qty(d.activeEnergyBurned) ?? qty(d.activeEnergy), d.activeEnergyBurned?.units);
  const hr = qty(d.heartRate?.avg) ?? qty(d.avgHeartRate);
  const dist = qty(d.distance);
  const meta = [dur != null ? hm(dur) : '', dist ? `${(+dist).toFixed(1)} ${esc(d.distance?.units || 'км')}` : '', hr ? `пульс ${Math.round(hr)}` : ''].filter(Boolean).join(' · ');
  return `<li><span class="mt">${timeOf(w.start)}</span><span class="mb"><b>${esc(w.name || 'Тренування')}</b><small>${meta}</small></span><span class="mk">${kcal != null ? `${num(kcal)}<small>ккал</small>` : ''}</span></li>`;
}
function workoutsCard(day, v, row) {
  const list = v?.workouts || [];
  const ex = v?.exercise_min ?? row?.exercise_min;
  if (!list.length) {
    return `<section class="card hue-body"><h2>Тренування</h2>
      <p class="empty">${ex ? `Тренувань з годинника немає, але ${ex} хв вправ за кільцем «Вправи».` : 'Тренувань з годинника немає.'}</p></section>`;
  }
  return `<section class="card hue-body"><h2>Тренування${ex ? ` · ${ex} хв вправ` : ''}</h2><ul class="meals">${list.map(workoutRow).join('')}</ul></section>`;
}

// Екран: застосунки й сайти з іконками і часом (без груп), перемикач Mac / iPhone,
// «Ноутбук до», порівняння з тижнем і компактна погодинна смуга (05:00..05:00)
const SCR_DEV = { mac: 'Mac', iphone: 'iPhone' };
// Групи: ключ → назва і колір. На екрані більше не показуються (лише показник «Відео й соцмережі» в розділі «Екран»).
const SCR_GROUPS = {
  claude: { t: 'Робота в Claude', hue: 'var(--c-notes)' },
  code: { t: 'Код і термінал', hue: 'var(--c-sleep)' },
  creative: { t: 'Графіка й 3D', hue: 'var(--c-diary)' },
  office: { t: 'Робочі сервіси', hue: 'var(--c-health)' },
  comm: { t: 'Спілкування', hue: 'var(--c-pet)' },
  fun: { t: 'Відео й соцмережі', hue: 'var(--c-body)' },
  audio: { t: 'Музика й подкасти', hue: 'var(--c-money)' },
  web: { t: 'Інші сайти', hue: 'var(--c-food)' },
  other: { t: 'Інше', hue: 'var(--muted)' },
};
// Правила груп: перший збіг за app_id (bundle id), доменом сайту (local:<порт>, file:<тека>) чи id проєкту.
// Нове джерело = рядок тут.
const SCR_RULES = [
  ['claude', /^com\.anthropic\.|^claude:|^claude\.ai$/],
  ['audio', /spotify|^com\.apple\.(music|podcasts)|soundcloud|deezer|^music\.youtube\.com$/],
  ['fun', /youtube|tiktok|zhiliaoapp|instagram|com\.burbn\.|facebook|twitter|^x\.com$|reddit|netflix|twitch|megogo|pinterest|threads/],
  ['comm', /telegra|keepcoder|slack|whatsapp|viber|signal|discord|messenger|mobilesms|ichat|mobilephone|facetime|zoom|meet\.google|teams\.(microsoft|live)|whereby|jit\.si|^com\.apple\.(mail|mobilemail)$|readdle|mail\.google\.com|outlook/],
  ['creative', /figma|sketch|adobe|seriflabs|affinity|pixelmator|canva|framer|spline|blender|rive\.app|bambu|lightroom|photoshop/],
  ['code', /terminal|iterm|vscode|cursor|xcode|warp|dev\.zed|jetbrains|sublime|docker|github|gitlab|gitkraken|tableplus|postman|supabase|vercel|stackoverflow|^local:(517[89]|3000|5173|8080)$/],
  ['office', /notion|todoist|docs\.google|drive\.google|sheets|calendar|shopify|atlassian|jira|chatgpt|openai|linear|miro|airtable|clickup|^local:|^file:|numbers|pages|keynote|com\.apple\.notes/],
];
// Запасний шлях для застосунків: категорія App Store (якщо є) → група
const SCR_CAT_GROUP = {
  'developer-tools': 'code', 'graphics-design': 'creative', 'social-networking': 'comm', entertainment: 'fun',
  'photo-video': 'fun', games: 'fun', music: 'audio', productivity: 'office', business: 'office',
};
const SCR_BROWSER = /thebrowser|chrome|^com\.apple\.safari$|firefox|brave|edgemac|opera|vivaldi|zen-browser/i;
const scrGroupOf = (id, cat, site) => {
  const s = String(id || '').toLowerCase();
  for (const [g, re] of SCR_RULES) if (re.test(s)) return g;
  return (cat && SCR_CAT_GROUP[cat]) || (site ? 'web' : 'other');
};
const scrOpen = new Set(); // які групи розгорнуті (між перемальовуваннями дня)

function scrDevice(rows) {
  let pref = null;
  try { pref = localStorage.getItem('life.screen.dev'); } catch { /* */ }
  if (pref === 'mac' || pref === 'iphone') return pref;
  const best = [...rows].sort((a, b) => (b.active || 0) - (a.active || 0))[0];
  return best?.device || 'mac';
}
function scrHours(hours) {
  const max = Math.max(...hours, 1);
  // індекс 0 = 05:00; 18 = 23:00 і далі вже пізно
  const bars = hours.map((s, i) => `<i class="${i >= 18 ? 'late' : ''}" style="height:${s ? Math.max(6, (s / max) * 100).toFixed(0) : 0}%" title="${String((i + 5) % 24).padStart(2, '0')}:00 · ${hm(s / 3600)}"></i>`).join('');
  return `<div class="scr-hours" role="img" aria-label="Активність по годинах">${bars}</div>
    <div class="scr-ticks"><span>05</span><span>09</span><span>13</span><span>17</span><span>21</span><span class="late">01</span></div>`;
}

// Іконки застосунків і сайтів: стартер їх не везе, клади PNG 64×64 сам у screen/icons/<ключ>.png. Ключ = id у
// нижньому регістрі, все, крім [a-z0-9.-], замінено на «_». Списку іконок у коді немає (він публічний): буква лежить під
// картинкою, а коли файлу немає, картинка зникає (data-drop) і лишається буква.
const scrIconKey = (id) => String(id || '').toLowerCase().replace(/^www\./, '').replace(/[^a-z0-9.-]/g, '_');
function scrIcon(id, name) {
  const k = scrIconKey(id);
  const ch = String(name || id || '?').replace(/^[^\p{L}\p{N}]+/u, '').charAt(0).toUpperCase() || '?';
  const im = id ? `<img src="/screen/icons/${k}.png" alt="" width="28" height="28" loading="lazy" decoding="async" data-drop>` : '';
  return `<span class="sap-ic sap-l" aria-hidden="true">${esc(ch)}${im}</span>`;
}
const scrPct = (s, total) => {
  const p = total ? (s / total) * 100 : 0;
  return p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`;
};
// Список застосунків і сайтів з іконкою, часом і смугою частки. Спільний для картки на «Дні» і розділу «Екран».
// items: [{id, name, sec, tag?, dev?, subs?: [{name, sec}]}], відсортовані за часом.
// fmt форматує час (на добу чи за день), devDot малює крапку пристрою (у режимі «Разом»), cap = скільки до «Решти».
function scrAppsHtml(items, { total, cap = 12, fmt = secs, devDot = null, open = false, note = '' } = {}) {
  if (!items.length) return '';
  const max = items[0].sec || 1;
  const row = (it) => {
    const subs = (it.subs || []).filter((x) => x.sec >= 60);
    const subHtml = subs.length ? `<ul class="sap-subs">${subs.slice(0, 6).map((x) => `<li><span>${esc(x.name)}</span><b>${fmt(x.sec)}</b></li>`).join('')}${subs.length > 6 ? `<li class="more"><span>і ще ${subs.length - 6}</span></li>` : ''}</ul>` : '';
    const small = [it.tag, it.dev && devDot ? devDot(it.dev) : ''].filter(Boolean).join(' · ');
    return `<li class="sap${subHtml ? ' has-subs' : ''}">
      ${scrIcon(it.id, it.name)}
      <span class="sap-n" title="${esc([it.name, it.title || ''].filter(Boolean).join(' · '))}">${esc(it.name)}${small ? `<small>${small}</small>` : ''}</span>
      <span class="sap-b"><i style="width:${Math.max(2, (it.sec / max) * 100).toFixed(1)}%"></i></span>
      <b>${fmt(it.sec)}</b><span class="sap-p">${scrPct(it.sec, total)}</span>
      ${subHtml}</li>`;
  };
  const head = items.slice(0, cap), rest = items.slice(cap);
  const restSec = rest.reduce((a, x) => a + x.sec, 0);
  const more = rest.length ? `<details class="sap-more"${open ? ' open' : ''}><summary><span class="sap-ic sap-l" aria-hidden="true">+${rest.length > 99 ? '' : rest.length}</span><span class="sap-n">Решта<small>${rest.length} ${plural(rest.length, 'застосунок чи сайт', 'застосунки й сайти', 'застосунків і сайтів')}</small></span><span class="sap-b"></span><b>${fmt(restSec)}</b><span class="sap-p">${scrPct(restSec, total)}</span></summary>
    <ul class="sap-list">${rest.map(row).join('')}</ul></details>` : '';
  return `<ul class="sap-list">${head.map(row).join('')}</ul>${more}${note}`;
}

// Розклад дня на застосунки й сайти без подвійного рахунку: браузер ділиться на свої сайти (решта = «Решта вкладок»
// з іконкою браузера), Claude показує проєкти підрядками, активний час поза топом іде в «Дрібні застосунки».
function scrItems(r, v, dev) {
  const items = []; // {id, name, sec, tag, title, subs}
  const top = r.top || [];
  const projects = dev === 'mac' ? (v?.projects || []) : [];
  const web = dev === 'mac' ? (v?.web || []) : [];
  let browser = 0;
  const browsers = [];
  for (const a of top) {
    const id = a.app_id || '';
    const name = a.name || a.app_name || id;
    const sec = a.seconds || 0;
    if (dev === 'mac' && SCR_BROWSER.test(id)) { browser += sec; browsers.push({ id, name, sec }); continue; }
    const it = { id, name, sec };
    if (dev === 'mac' && /^com\.anthropic\.claude/.test(id) && projects.length) {
      // хвилини проєктів рахуються від фокуса Claude; підганяємо під активний час застосунку
      const pSum = projects.reduce((s, p) => s + (p.active ?? p.seconds ?? 0), 0);
      const k = pSum > sec ? sec / pSum : 1;
      it.subs = projects.map((p) => ({
        name: /:chat$/.test(p.id) ? 'Чат без проєкту' : /:scratch$/.test(p.id) ? 'Без теки' : (p.name || p.id).replace(/^Claude:\s*/, ''),
        sec: (p.active ?? p.seconds ?? 0) * k,
      })).sort((x, y) => y.sec - x.sec);
    }
    items.push(it);
  }
  // Сайти всередині часу браузера. Дзвінки йдуть і у фоні, тому їх не підганяємо під браузер.
  if (dev === 'mac') {
    const calls = web.filter((w) => w.call);
    const sites = web.filter((w) => !w.call);
    const sSum = sites.reduce((s, w) => s + (w.active ?? w.seconds ?? 0), 0);
    const k = browser && sSum > browser ? browser / sSum : 1;
    let used = 0;
    for (const w of sites) {
      const s = (w.active ?? w.seconds ?? 0) * k;
      used += s;
      const tag = w.active != null && w.seconds - w.active >= 300 ? 'сайт, зі звуком' : 'сайт';
      items.push({ id: w.domain, name: w.name || w.domain, sec: s, tag, title: w.domain });
    }
    for (const w of calls) items.push({ id: w.domain, name: w.name || w.domain, sec: w.seconds || 0, tag: 'дзвінок', title: w.domain });
    const rest = browser - used;
    if (rest >= 60) {
      const b = browsers.sort((x, y) => y.sec - x.sec)[0];
      items.push({ id: b?.id, name: sites.length ? `${b?.name || 'Браузер'}: решта вкладок` : browsers.map((x) => x.name).join(', '), sec: rest, tag: sites.length ? '' : 'сайти невідомі' });
    }
  }
  const topSum = top.reduce((s, a) => s + (a.seconds || 0), 0);
  if ((r.active || 0) - topSum >= 60) items.push({ id: '', name: 'Дрібні застосунки', sec: r.active - topSum, tag: 'поза топом' });
  const list = items.filter((x) => x.sec >= 30).sort((a, b) => (a.id === '' && a.name === 'Дрібні застосунки') - (b.id === '' && b.name === 'Дрібні застосунки') || b.sec - a.sec);
  return { items: list, total: list.reduce((s, x) => s + x.sec, 0) };
}

function screenCard(day, v) {
  const rows = v?.screen || [];
  const sync = v?.screen_sync || {};
  const dev = scrDevice(rows);
  const r = rows.find((x) => x.device === dev);
  const total = rows.reduce((a, x) => a + (x.active || 0), 0);
  const tabs = `<div class="seg scr-seg" role="tablist">${['mac', 'iphone'].map((k) => {
    const x = rows.find((y) => y.device === k);
    return `<button type="button" role="tab" data-scr="${k}" class="${k === dev ? 'on' : ''}" aria-selected="${k === dev}">${SCR_DEV[k]}<small>${x ? secs(x.active) : '–'}</small></button>`;
  }).join('')}</div>`;
  const head = `<div class="scr-head"><h2>Екран${total ? ` · ${secs(total)}` : ''}</h2>${tabs}</div>`;
  if (!r) {
    const until = sync[dev];
    const why = dev === 'iphone'
      ? `iPhone передає час на Mac через iCloud із запізненням до доби.${until ? ` Останні дані з телефона: ${dayShort(fmtDayKey.format(new Date(until)))} ${timeOf(until)}.` : ''}`
      : `За цей день з Mac нічого немає.${until ? ` Останні дані: ${dayShort(fmtDayKey.format(new Date(until)))} ${timeOf(until)}.` : ''}`;
    return `<section class="card hue-tasks scr-card">${head}<p class="empty">${why}</p></section>`;
  }
  let late = '';
  if (r.last) {
    const delta = minutesFrom18(r.last) - clockToFrom18(SCREEN_GOAL);
    const cls = delta <= 0 ? 'good' : delta <= 30 ? 'warn' : 'bad';
    const what = dev === 'mac' ? 'Ноутбук' : 'Телефон';
    late = `<span class="chip ${cls}"><span class="dot"></span>${what} до ${timeOf(r.last)}${delta > 0 ? `, на ${diffText(delta)} пізніше ${SCREEN_GOAL}` : ''}</span>`;
  }
  let cmp = '';
  if (r.avg7 && r.days7 >= 3) {
    const diff = (r.active - r.avg7) / 3600;
    cmp = Math.abs(diff) < 0.25 ? 'як зазвичай' : `на ${hm(Math.abs(diff))} ${diff > 0 ? 'більше' : 'менше'}, ніж зазвичай (${secs(r.avg7)})`;
  }
  const partial = dev === 'iphone' && day === todayKey() ? '<p class="sub">Сьогоднішні дані з iPhone доходять до доби пізніше, тут може бути не все.</p>' : '';
  const { items, total: iTotal } = scrItems(r, v, dev);
  return `<section class="card hue-tasks scr-card">${head}
    <div class="scr-main"><div class="sv">${secs(r.active)}<small>год активно</small></div>
      <div class="sh">${[r.first ? `${timeOf(r.first)}–${timeOf(r.last)}` : '', cmp].filter(Boolean).join(' · ')}</div></div>
    ${late ? `<div class="row scr-late">${late}</div>` : ''}
    ${partial}
    <div class="sap-wrap">${scrAppsHtml(items, { total: iTotal, cap: 10, open: scrOpen.has('more') })}</div>
    ${(r.hours || []).some(Boolean) ? `<div class="scr-hwrap">${scrHours(r.hours)}</div>` : ''}
  </section>`;
}

function otherCard(v) {
  if (!v || v.error) return '';
  const items = [];
  for (const a of sample('health') ? [] : v.appointments || []) items.push(`<li><span class="mt">${timeOf(a.at)}</span><span class="mb"><b>${esc(a.specialty || 'Лікар')}${a.pet ? ' · улюбленець' : ''}</b><small>${esc([a.doctor, a.clinic].filter(Boolean).join(' · '))}</small></span></li>`);
  for (const dd of v.diary || []) items.push(`<li class="tap" data-sec="diary"><span class="mt">${icon('diary')}</span><span class="mb"><b>${esc(dd.title || 'Запис у щоденнику')}</b><small>${esc((dd.excerpt || '').replace(/[#*_>`]/g, '').slice(0, 140))}</small></span></li>`);
  for (const n of v.notes || []) items.push(`<li><span class="mt">${icon('notes')}</span><span class="mb"><b>${esc(n.title || 'Нотатка')}</b><small>${esc([KIND_LABELS[n.kind], SOURCE_LABELS[n.source]].filter(Boolean).join(' · '))}</small></span></li>`);
  for (const c of sample('car') ? [] : v.car || []) items.push(`<li class="tap" data-sec="car"><span class="mt">${icon('car')}</span><span class="mb"><b>${esc(c.title)}</b><small>${esc([c.odometer ? `${num(c.odometer)} км` : '', c.cost ? uah(c.cost) : ''].filter(Boolean).join(' · '))}</small></span></li>`);
  if (!items.length) return '';
  return `<section class="card hue-notes"><h2>Інші записи</h2><ul class="meals rec">${items.join('')}</ul></section>`;
}

// Суть витрати замість назви операції з банку: категорія українською, мерчант дрібно
const SPEND_HINTS = [[/stomat|стомат|dental|dentist/i, 'Стоматолог']];
const spendLabel = (x) => {
  const src = `${x.merchant || ''} ${x.note || ''}`;
  const hit = SPEND_HINTS.find(([re]) => re.test(src));
  return hit ? hit[1] : x.cat || catUa(x.category) || x.merchant || 'Без назви';
};
const spendWhere = (x) => (x.merchant || '').replace(/^Поповнення\s+/, '');
function spendCard(day, v) {
  const list = v?.spend || [];
  const skip = v?.spend_skip || [];
  if (!list.length && !skip.length) return '';
  const sum = list.reduce((a, x) => a + (+x.amount || 0), 0);
  return `<section class="card hue-money tap" data-sec="money"><h2>Витрати · ${uah(sum)}</h2>
    <ul class="sapps spend">${list.slice(0, 8).map((x) => `<li><span>${esc(spendLabel(x))}<small> ${esc([spendWhere(x), x.note].filter(Boolean).join(' · '))}</small></span><b>${uah(x.amount)}</b></li>`).join('')}</ul>
    ${list.length > 8 ? `<p class="sub" style="margin-top:6px">і ще ${list.length - 8}</p>` : ''}
    ${skip.length ? `<p class="sub spend-skip">Не рахую: ${skip.map((x) => `${esc(x.merchant || x.cat || '')} ${uah(x.amount)} (${esc((x.note || x.flow_title || x.flow).replace(`${x.merchant}: `, ''))})`).join('; ')}</p>` : ''}
  </section>`;
}

function renderToday() {
  const d = state.data;
  const today = todayKey();
  const day = curDay();
  const isToday = day === today;
  const v = state.dayView[day];
  const el = $('view-today');
  const nav = el.querySelector('.daynav');
  if (!v) {
    loadDayView(day);
    // день ще вантажиться: лишаю попередні картки приглушеними і міняю лише навігацію, щоб нічого не блимало
    if (nav) {
      nav.outerHTML = dayNav(day);
      el.classList.add('busy');
      centerStrip();
      return;
    }
  }
  el.classList.remove('busy');
  const wide = isWide();
  const top = [dayNav(day)];
  const B = {}; // картки дня: на телефоні одна колонка, на десктопі три

  if (isToday) {
    const gr = greeting();
    top.push(`<div class="greet hue-sleep${gr.late ? ' late' : ''}"><p class="g">${esc(gr.g)}${GREET_NAME ? `, <em>${esc(GREET_NAME)}</em>` : ''}.</p><p class="s">${esc(gr.s)}</p></div>`);
    const stale = watchStale(d);
    if (stale) {
      top.push(`<div class="alert"><span class="ic">${icon('alert')}</span><div>
        <b>Дані з годинника не приходять з ${dayShort(fmtDayKey.format(new Date(stale)))} ${timeOf(stale)}</b>
        Кроки з iPhone є, а пульс і сон ні. Відкрий Health Auto Export на iPhone і перевір, що Apple Watch синхронізується зі «Здоров'ям».
      </div></div>`);
    }
  }

  B.summary = summaryCard(day, v);

  // Сон: ніч, що закінчилась уранці цього дня
  const n = isToday ? lastNight(d) : (d.sleep || []).find((x) => x.night === day);
  if (n) {
    const exact = n.night === day;
    const st = n.start ? bedtimeStatus(n.start) : null;
    const phases = PHASES.map((p) => ({ ...p, v: n[p.key] || 0 }));
    const sumPh = phases.reduce((a, p) => a + p.v, 0) || 1;
    // на телефоні тривалість уже в огляді вгорі, тож картка сну без великого числа
    B.sleep = `<section class="card sleep-card hue-sleep">
      <h2>${exact ? (isToday ? 'Минула ніч' : 'Ніч перед цим днем') : `Ніч на ${dayShort(n.night)}`}${wide ? '' : ` · ${hmShort(n.total)} год`}</h2>
      ${exact ? '' : `<p class="sub">За минулу ніч даних ще немає, показую останню.</p>`}
      ${wide ? `<div class="hero">${hmShort(n.total)}<small>год сну</small></div>` : ''}
      <div class="row muted">Заснув ${timeOf(n.start)} · прокинувся ${timeOf(n.end)}</div>
      ${st ? `<div class="row" style="margin-top:10px"><span class="chip ${st.cls}"><span class="dot"></span>Відбій ${st.text} ${BEDTIME_GOAL}</span></div>` : ''}
      <div class="phase-bar" role="img" aria-label="Фази сну">${phases.map((p) => p.v > 0 ? `<span style="flex:${p.v / sumPh};background:${p.color}"></span>` : '').join('')}</div>
      <div class="legend">${phases.map((p) => `<span><i style="background:${p.color}"></i>${p.label}<b>${hmShort(p.v)}</b></span>`).join('')}</div>
      ${bedStrip(d, day)}
    </section>`;
  } else {
    B.sleep = `<section class="card hue-sleep"><h2>Сон</h2><p class="empty">Даних про сон за цю ніч немає.</p></section>`;
  }

  // Плитки за цей день (для сьогодні пульс і HRV беремо останні відомі)
  const t = dayRow(d, day) || {};
  const pick = (field) => (isToday ? lastValue(d, field) : (t[field] != null ? t : null));
  const rhr = pick('rhr'), hrv = pick('hrv'), act = pick('active_kcal');

  // порожні блоки на телефоні не займають по картці, а збираються в один рядок унизу
  const empties = [];
  // картки з непідключених розділів (тренування, екран, витрати) на «Дні» не показуються взагалі
  B.workouts = sample('sport') ? '' : wide || v?.workouts?.length ? workoutsCard(day, v, t) : (empties.push('тренувань'), '');
  B.screen = sample('screen') ? '' : screenCard(day, v);

  // Чек-іни
  const m = checkin(d, day, 'morning');
  const ev = checkin(d, day, 'evening');
  const scores = (c, fields) => `<div class="scores">${fields.filter(([k]) => c[k] != null).map(([k, l]) => `<div class="score"><div class="n">${c[k]}<small>/10</small></div><div class="l">${l}</div></div>`).join('')}</div>`;
  const ciHalf = { m: !!m || wide, ev: !!ev || wide };
  B.checkins = !ciHalf.m && !ciHalf.ev ? (empties.push('чек-інів'), '') : `<section class="card hue-diary">
    <h2>Чек-іни</h2>
    <div class="${ciHalf.m && ciHalf.ev ? 'split' : ''}">
      ${ciHalf.m ? `<div>
        <h3>Ранок</h3>
        ${m ? `${scores(m, [['mood', 'настрій'], ['energy', 'енергія'], ['sleep_quality', 'якість сну']])}
          ${m.note ? `<dl class="kv"><dt>Нотатка</dt><dd>${esc(m.note)}</dd></dl>` : ''}`
        : `<p class="empty">${isToday ? `Ще не було. Ранковий чек-ін о ${MORNING_AT}.` : 'Не було.'}</p>`}
      </div>` : ''}
      ${ciHalf.ev ? `<div>
        <h3>Вечір</h3>
        ${ev ? `${scores(ev, [['mood', 'настрій'], ['energy', 'енергія']])}
          <dl class="kv">
            ${ev.food ? `<dt>Їжа</dt><dd>${esc(ev.food)}</dd>` : ''}
            ${ev.movement ? `<dt>Рух</dt><dd>${esc(ev.movement)}</dd>` : ''}
            ${ev.note ? `<dt>Нотатка</dt><dd>${esc(ev.note)}</dd>` : ''}
          </dl>`
        : `<p class="empty">${isToday ? `Ще не було. Вечірній чек-ін о ${EVENING_AT}, після нього закрий ноутбук.` : 'Не було.'}</p>`}
      </div>` : ''}
    </div>
  </section>`;

  const dayMeals = mealsOf(day);
  B.food = wide || dayMeals.length || state.meals == null ? foodDayCard(day) : (empties.push('записів їжі'), '');
  B.spend = sample('money') ? '' : spendCard(day, v);
  B.other = otherCard(v);

  // Звички за 7 днів до цього дня
  const week = [];
  for (let i = 6; i >= 0; i--) week.push(addDays(day, -i));
  const anyHabits = (d.checkins || []).some((c) => c.habits);
  const wk = weekStartSat(day);
  const preps = (v?.mealprep || []).filter((x) => x >= wk && x <= addDays(wk, 6));
  const lastPrep = (v?.mealprep || []).filter((x) => x <= day).sort().pop();
  const prepLine = `<p class="prep ${preps.length ? 'ok' : ''}"><span class="c ${preps.length ? 'yes' : 'na'}">${preps.length ? '✓' : ''}</span>Мілпреп на тиждень: ${preps.length
    ? `зроблено ${esc(weekday(preps[0]))} ${esc(dayShort(preps[0]))}, наступний ${esc(weekday(addDays(wk, 7)))} ${esc(dayShort(addDays(wk, 7)))}`
    : `ще не було${lastPrep ? ` (останній ${esc(dayShort(lastPrep))})` : ''}, на вихідних`}</p>`;
  const showHabits = wide || anyHabits || preps.length;
  if (!showHabits) empties.push('відміток звичок');
  B.habits = !showHabits ? '' : `<section class="card hue-meds">
    <h2>Звички</h2>
    <p class="sub">${anyHabits ? '7 днів до цього дня, з вечірнього чек-іну' : 'Відмічаються у вечірньому чек-іні. Поки порожньо.'}</p>
    <div class="habits">
      <span></span>${week.map((k) => `<span class="d${k === day ? ' on' : ''}">${weekday(k)}</span>`).join('')}
      ${HABITS.map((h) => `<span class="h">${h.label}</span>${week.map((k) => {
        const val = checkin(d, k, 'evening')?.habits?.[h.key];
        const cls = val === true ? 'yes' : val === false ? 'no' : 'na';
        const sym = val === true ? '✓' : val === false ? '✕' : '';
        return `<span class="c ${cls}" title="${h.label}, ${dayShort(k)}: ${val === true ? 'так' : val === false ? 'ні' : 'немає даних'}">${sym}</span>`;
      }).join('')}`).join('')}
    </div>
    ${prepLine}
  </section>`;

  // Задачі: знімок з вечірнього чек-іну (на десктопі окрема клітинка в «Коротко»)
  const s = statRow(d, day) || (isToday ? statRow(d, addDays(today, -1)) : null);

  // Головні числа дня однією карткою: три групи (відновлення, рух, день); на десктопі в один рядок і з мінітрендом за 14 днів
  {
    const ms = mealSum(dayMeals);
    const spendSum = v?.spend?.length ? v.spend.reduce((a, x) => a + (+x.amount || 0), 0) : null;
    const scrSum = (v?.screen || []).reduce((a, x) => a + (x.active || 0), 0);
    const cell = (hue, label, value, hint, sec, field) => `<${sec ? `button type="button" data-sec="${sec}"` : 'div'} class="gl hue-${hue}${sec ? ' tap' : ''}"><span class="gl-l">${label}</span><span class="gl-v">${value}</span><span class="gl-h">${hint || '&nbsp;'}</span>${wide && field ? spark(d, field, day, 5) : ''}</${sec ? 'button' : 'div'}>`;
    const st = n?.start ? bedtimeStatus(n.start) : null;
    // Три групи замість восьми чисел підряд: відновлення, рух, день
    const grp = (title, cells) => `<div class="gl-g"><div class="gl-t">${title}</div><div class="gl-row c${cells.filter(Boolean).length}">${cells.join('')}</div></div>`;
    B.glance = `<section class="card glance">
      ${grp('Відновлення', [
        cell('sleep', 'Сон', n ? hmShort(n.total) : '–', n ? `<i class="dot ${st?.cls || ''}"></i>відбій ${timeOf(n.start)}` : 'немає даних', null, (k) => (d.sleep || []).find((x) => x.night === k)?.total),
        cell('body', 'Пульс', rhr ? Math.round(rhr.rhr) : '–', rhr && rhr.day === day ? 'у спокої' : rhr ? `спокій, ${dayShort(rhr.day)}` : 'у спокої', null, 'rhr'),
        cell('sleep', 'HRV', hrv ? Math.round(hrv.hrv) : '–', hrv && hrv.day === day ? 'мс' : hrv ? `мс, ${dayShort(hrv.day)}` : 'мс', null, 'hrv'),
      ])}
      ${grp('Рух', [
        cell('notes', 'Кроки', num(t.steps), t.steps >= STEPS_GOAL ? `ціль ${num(STEPS_GOAL)} ✓` : `ціль ${num(STEPS_GOAL)}`, null, 'steps'),
        cell('recipes', 'Активність', act ? num(act.active_kcal) : '–', 'ккал', null, 'active_kcal'),
        cell('recipes', 'Вправи', act?.exercise_min ? num(act.exercise_min) : '–', 'хв', null, 'exercise_min'),
      ])}
      ${grp('День', [
        cell('food', 'Їжа', ms.known ? num(ms.kcal) : '–', ms.known ? `ккал з ${num(KCAL_TARGET)}` : 'не записано', 'food'),
        sample('screen') ? '' : cell('tasks', 'Екран', scrSum ? secs(scrSum) : '–', scrSum ? 'Mac і телефон' : 'немає даних'),
        sample('money') ? '' : cell('money', 'Витрати', spendSum != null ? num(spendSum) : '0', '₴ за день', 'money'),
        wide && hasTasks(d) ? cell('tasks', 'Задачі', s?.tasks_done ?? '–', s ? `Todoist, ${s.day === day ? 'за день' : dayShort(s.day)}` : 'після чек-іну') : '',
      ])}
    </section>`;
  }
  if (empties.length) {
    B.empty = `<p class="day-empty">${isToday ? 'Ще немає' : 'Не було'}: ${empties.join(', ')}.</p>`;
  }

  const pick2 = (keys) => keys.map((k) => B[k] || '').join('');
  const body = wide
    ? `${B.glance}<div class="day-cols"><div class="col">${pick2(['summary', 'sleep', 'checkins'])}</div><div class="col">${pick2(['food', 'workouts', 'spend'])}</div><div class="col">${pick2(['screen', 'habits', 'other'])}</div></div>`
    : pick2(['glance', 'summary', 'sleep', 'screen', 'food', 'checkins', 'workouts', 'spend', 'other', 'habits', 'empty']);
  el.innerHTML = top.join('') + body;
  centerStrip();
  if (state.tab === 'today' && !state.section) $('view-title').textContent = 'День';
}
function centerStrip() {
  const strip = $('dn-strip');
  const on = strip?.querySelector('.on');
  if (on) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2;
}

// Перемикання: стрілки, стрічка днів, свайп вліво-вправо, клавіші ← →
$('view-today').addEventListener('click', (e) => {
  const sc = e.target.closest('[data-scr]');
  if (sc) {
    try { localStorage.setItem('life.screen.dev', sc.dataset.scr); } catch { /* */ }
    renderToday();
    return;
  }
  const b = e.target.closest('[data-day]');
  if (b && !b.disabled) setDay(b.dataset.day);
});
// Розгорнуті групи «Екрана» лишаються розгорнутими при перемиканні днів і пристроїв (toggle не спливає, тому capture)
$('view-today').addEventListener('toggle', (e) => {
  const d = e.target;
  if (!d.matches?.('details.sap-more')) return;
  if (d.open) scrOpen.add('more'); else scrOpen.delete('more');
}, true);
{
  let sx = 0, sy = 0, st = 0;
  const el = $('view-today');
  el.addEventListener('touchstart', (e) => {
    if (e.target.closest('.dn-strip')) { st = 0; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (!st || Date.now() - st > 600) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) setDay(addDays(curDay(), dx < 0 ? 1 : -1));
  }, { passive: true });
}
document.addEventListener('keydown', (e) => {
  if (state.tab !== 'today' || state.section || $('main').hidden) return;
  if (e.target.closest('input, textarea, [contenteditable]')) return;
  if (e.key === 'ArrowLeft') setDay(addDays(curDay(), -1));
  if (e.key === 'ArrowRight') setDay(addDays(curDay(), 1));
});

// ---------- графіки (власний SVG) ----------
const charts = [];

function chartBox(id) { return `<div class="chart" id="${id}"></div>`; }

function niceMax(v) {
  if (!v || v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}
const compact = (v) => (v >= 1000 ? `${+(v / 1000).toFixed(v >= 10000 ? 0 : 1)}K` : `${Math.round(v * 10) / 10}`);

// spec: { el, keys, series:[{label,color,values:[]}], type:'bar'|'stack'|'line'|'dots', yMin, yMax, yTicks, yFmt, refs:[{y,label,cls}], tip:(i)=>html, invert }
function drawChart(spec) {
  const el = document.getElementById(spec.el);
  if (!el) return;
  const W = Math.max(280, el.clientWidth || 320);
  const H = spec.height || 170;
  const padL = 34, padR = 8, padT = 14, padB = 22;
  const iw = W - padL - padR, ih = H - padT - padB;
  const n = spec.keys.length;
  const band = iw / Math.max(n, 1);
  const x = (i) => padL + band * i + band / 2;

  let yMin = spec.yMin ?? 0;
  let yMax = spec.yMax;
  if (yMax == null) {
    const all = spec.type === 'stack'
      ? spec.keys.map((_, i) => spec.series.reduce((a, s) => a + (s.values[i] || 0), 0))
      : spec.series.flatMap((s) => s.values).filter((v) => v != null);
    const refs = (spec.refs || []).map((r) => r.y);
    yMax = niceMax(Math.max(...all, ...refs, 0) * 1.08);
  }
  const y = (v) => {
    const t = (v - yMin) / (yMax - yMin || 1);
    return spec.invert ? padT + t * ih : padT + ih - t * ih;
  };
  const ticks = spec.yTicks || [yMin, yMin + (yMax - yMin) / 2, yMax];
  const fmtY = spec.yFmt || compact;
  const parts = [];

  for (const tv of ticks) {
    const yy = y(tv);
    parts.push(`<line class="grid" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>`);
    parts.push(`<text class="tick" x="${padL - 6}" y="${yy + 4}" text-anchor="end">${fmtY(tv)}</text>`);
  }
  if (!spec.invert) parts.push(`<line class="base" x1="${padL}" x2="${W - padR}" y1="${padT + ih}" y2="${padT + ih}"/>`);

  // Підписи днів: не густіше ніж кожні ~36px
  const step = Math.max(1, Math.ceil(36 / band));
  spec.keys.forEach((k, i) => {
    if ((n - 1 - i) % step === 0) parts.push(`<text class="tick" x="${x(i)}" y="${H - 6}" text-anchor="middle">${(spec.xFmt || dayShort)(k)}</text>`);
  });

  for (const r of spec.refs || []) {
    const yy = y(r.y);
    parts.push(`<line class="${r.cls || 'ref'}" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>`);
    if (r.label) parts.push(`<text class="ref-label" x="${padL + 4}" y="${yy - 4}" text-anchor="start">${r.label}</text>`);
  }

  const bw = Math.min(24, Math.max(4, band * 0.62));
  const roundTop = (x0, y0, w, h, r) => {
    if (h <= 0) return '';
    r = Math.min(r, h, w / 2);
    return `M${x0},${y0 + h}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + h}Z`;
  };

  if (spec.type === 'bar') {
    const s = spec.series[0];
    s.values.forEach((v, i) => {
      if (v == null || v <= 0) return;
      const top = y(v), h = padT + ih - top;
      parts.push(`<path d="${roundTop(x(i) - bw / 2, top, bw, h, 4)}" fill="${s.color}"/>`);
    });
  } else if (spec.type === 'pair') {
    // Кілька стовпчиків поруч у кожній клітинці (дохід і витрати по місяцях)
    const k = spec.series.length;
    const w = Math.max(3, Math.min(14, (band * 0.72) / k - 2));
    spec.series.forEach((s, j) => {
      s.values.forEach((v, i) => {
        if (v == null || v <= 0) return;
        const top = y(v), h = padT + ih - top;
        const x0 = x(i) - (k * w + (k - 1) * 2) / 2 + j * (w + 2);
        parts.push(`<path d="${roundTop(x0, top, w, h, 3)}" fill="${s.color}"/>`);
      });
    });
  } else if (spec.type === 'stack') {
    spec.keys.forEach((_, i) => {
      let acc = 0;
      const segs = spec.series.map((s) => ({ s, v: s.values[i] || 0 })).filter((g) => g.v > 0);
      segs.forEach((g, j) => {
        const y0 = y(acc), y1 = y(acc + g.v);
        const gap = j > 0 ? 2 : 0;
        const h = Math.max(0, y0 - y1 - gap);
        if (j === segs.length - 1) parts.push(`<path d="${roundTop(x(i) - bw / 2, y1, bw, h, 4)}" fill="${g.s.color}"/>`);
        else parts.push(`<rect x="${x(i) - bw / 2}" y="${y1}" width="${bw}" height="${h}" fill="${g.s.color}"/>`);
        acc += g.v;
      });
    });
  } else if (spec.type === 'line') {
    for (const s of spec.series) {
      let dPath = '', pen = false;
      s.values.forEach((v, i) => {
        if (v == null) { pen = false; return; }
        dPath += `${pen ? 'L' : 'M'}${x(i)},${y(v)}`;
        pen = true;
      });
      if (dPath) parts.push(`<path d="${dPath}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      s.values.forEach((v, i) => {
        if (v == null) return;
        const prev = s.values[i - 1], next = s.values[i + 1];
        const isolated = prev == null && next == null;
        const isLast = s.values.slice(i + 1).every((u) => u == null);
        if (isolated || isLast) parts.push(`<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${s.color}" stroke="var(--surface)" stroke-width="2"/>`);
      });
    }
  } else if (spec.type === 'dots') {
    const s = spec.series[0];
    s.values.forEach((v, i) => {
      if (v == null) return;
      const c = spec.dotColor ? spec.dotColor(v) : s.color;
      parts.push(`<circle cx="${x(i)}" cy="${y(v)}" r="5" fill="${c}" stroke="var(--surface)" stroke-width="2"/>`);
    });
  }

  const hasAny = spec.series.some((s) => s.values.some((v) => v != null && v !== 0));
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(spec.label || '')}">${parts.join('')}
    <line class="hover-line" id="${spec.el}-hl" x1="0" x2="0" y1="${padT}" y2="${padT + ih}" visibility="hidden"/>
    <rect x="${padL}" y="0" width="${iw}" height="${H}" fill="transparent" class="hit"/></svg>
    ${hasAny ? '' : `<div class="nodata">${spec.empty || 'Даних ще немає'}</div>`}
    <div class="tip" hidden></div>`;

  if (!hasAny || !spec.tip) return;
  const svg = el.querySelector('svg');
  const tip = el.querySelector('.tip');
  const hl = el.querySelector(`#${spec.el}-hl`);
  const show = (evt) => {
    const rect = svg.getBoundingClientRect();
    const sx = ((evt.clientX - rect.left) / rect.width) * W;
    const i = Math.min(n - 1, Math.max(0, Math.floor((sx - padL) / band)));
    const content = spec.tip(i);
    if (!content) { tip.hidden = true; hl.setAttribute('visibility', 'hidden'); return; }
    tip.innerHTML = content;
    tip.hidden = false;
    // clientWidth, а не rect: rect екранний і на великому моніторі множиться на zoom
    const cw = svg.clientWidth, ch = svg.clientHeight;
    const px = (x(i) / W) * cw;
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(cw - half, Math.max(half, px))}px`;
    tip.style.top = `${(padT / H) * ch}px`;
    hl.setAttribute('x1', x(i)); hl.setAttribute('x2', x(i));
    hl.setAttribute('visibility', 'visible');
  };
  const hide = () => { tip.hidden = true; hl.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointerdown', show);
  svg.addEventListener('pointermove', show);
  svg.addEventListener('pointerleave', hide);
}
// Тап поза графіком ховає підказки
document.addEventListener('pointerdown', (e) => {
  document.querySelectorAll('.chart').forEach((c) => {
    if (c.contains(e.target)) return;
    c.querySelector('.tip')?.setAttribute('hidden', '');
    c.querySelector('.hover-line')?.setAttribute('visibility', 'hidden');
  });
});

function renderTrends() {
  const d = state.data;
  const keys = dayKeys(state.range);
  const sleepBy = Object.fromEntries((d.sleep || []).map((s) => [s.night, s]));
  const dayBy = Object.fromEntries((d.days || []).map((r) => [r.day, r]));
  const statBy = Object.fromEntries((d.stats || []).map((r) => [r.day, r]));
  const evBy = Object.fromEntries((d.checkins || []).filter((c) => c.kind === 'evening').map((c) => [c.day, c]));
  const mBy = Object.fromEntries((d.checkins || []).filter((c) => c.kind === 'morning').map((c) => [c.day, c]));

  const nights = keys.map((k) => sleepBy[k]).filter(Boolean);
  const avgSleep = nights.length ? nights.reduce((a, s) => a + (s.total || 0), 0) / nights.length : null;
  const bedMins = keys.map((k) => (sleepBy[k]?.start ? minutesFrom18(sleepBy[k].start) : null));
  const goalM = clockToFrom18(BEDTIME_GOAL);
  const onTime = bedMins.filter((v) => v != null && v <= goalM).length;
  const bedCount = bedMins.filter((v) => v != null).length;
  const avg = (arr) => { const v = arr.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

  const html = [];
  html.push(`<div class="row between">
    <div class="seg" role="group" aria-label="Період">
      ${[[7, '7 днів'], [30, '30 днів'], ['all', 'Усе']].map(([v, l]) => `<button data-range="${v}" class="${String(state.range) === String(v) ? 'on' : ''}">${l}</button>`).join('')}
    </div>
    <span class="muted small">старт ${dayShort(EXPERIMENT_START)}</span>
  </div>`);

  // Середні за період одним рядком, як ключові числа в «Грошах»
  const moods = keys.map((k) => (evBy[k] || mBy[k])?.mood ?? null);
  const aRhr = avg(keys.map((k) => dayBy[k]?.rhr)), aHrv = avg(keys.map((k) => dayBy[k]?.hrv)), aSteps = avg(keys.map((k) => dayBy[k]?.steps)), aMood = avg(moods);
  const kc = (hue, label, value, hint) => `<div class="gl hue-${hue}"><span class="gl-l">${label}</span><span class="gl-v">${value}</span><span class="gl-h">${hint}</span></div>`;
  html.push(`<section class="card glance trend-k"><div class="gl-g"><div class="gl-row c6">
    ${kc('sleep', 'Сон', avgSleep != null ? hmShort(avgSleep) : '–', 'год за ніч')}
    ${kc('sleep', 'Відбій', bedCount ? `${onTime}/${bedCount}` : '–', `вчасно, до ${BEDTIME_GOAL}`)}
    ${kc('body', 'Пульс', aRhr != null ? Math.round(aRhr) : '–', 'у спокої')}
    ${kc('sleep', 'HRV', aHrv != null ? Math.round(aHrv) : '–', 'мс')}
    ${kc('notes', 'Кроки', aSteps != null ? num(aSteps) : '–', 'на день')}
    ${kc('diary', 'Настрій', aMood != null ? aMood.toFixed(1).replace('.', ',') : '–', 'з 10, чек-іни')}
  </div></div></section>`);

  html.push(`<section class="card hue-sleep"><h2>Сон</h2>
    <p class="sub">${nights.length ? `У середньому ${hm(avgSleep)} за ніч · ночей з даними: ${nights.length}` : 'Ночей з даними ще немає'}</p>
    <div class="legend">${PHASES.map((p) => `<span><i style="background:${p.color}"></i>${p.label}</span>`).join('')}</div>
    ${chartBox('ch-sleep')}</section>`);

  html.push(`<section class="card hue-sleep"><h2>Відбій</h2>
    <p class="sub">${bedCount ? `У ціль ${BEDTIME_GOAL}: ${onTime} з ${bedCount} ночей${BEDTIME_FINAL !== BEDTIME_GOAL ? ` · далі ${BEDTIME_FINAL}` : ''}` : `Ціль ${BEDTIME_GOAL}${BEDTIME_FINAL !== BEDTIME_GOAL ? `, далі ${BEDTIME_FINAL}` : ''}`}</p>
    ${chartBox('ch-bed')}</section>`);

  html.push(`<section class="card hue-body"><h2>Пульс у спокої</h2><p class="sub">${avg(keys.map((k) => dayBy[k]?.rhr)) ? `Середнє ${Math.round(avg(keys.map((k) => dayBy[k]?.rhr)))} уд/хв, нижче краще` : 'уд/хв, нижче краще'}</p>${chartBox('ch-rhr')}</section>`);
  html.push(`<section class="card hue-sleep"><h2>HRV</h2><p class="sub">${avg(keys.map((k) => dayBy[k]?.hrv)) ? `Середнє ${Math.round(avg(keys.map((k) => dayBy[k]?.hrv)))} мс, вище краще` : 'мс, вище краще'}</p>${chartBox('ch-hrv')}</section>`);
  html.push(`<section class="card hue-notes"><h2>Кроки</h2><p class="sub">${avg(keys.map((k) => dayBy[k]?.steps)) ? `Середнє ${num(avg(keys.map((k) => dayBy[k]?.steps)))} на день` : 'на день'}</p>${chartBox('ch-steps')}</section>`);
  html.push(`<section class="card hue-diary"><h2>Настрій і енергія</h2><p class="sub">З чек-інів, 1-10. Вечір, а якщо його немає, ранок.</p>
    <div class="legend"><span><i style="background:var(--s1)"></i>Настрій</span><span><i style="background:var(--s2)"></i>Енергія</span></div>
    ${chartBox('ch-mood')}</section>`);
  if (hasTasks(d)) html.push(`<section class="card hue-tasks"><h2>Задачі Todoist</h2><p class="sub">Виконано за день</p>${chartBox('ch-tasks')}</section>`);
  if (!sample('money')) html.push(`<section class="card hue-money"><h2>Витрати</h2><p class="sub">За день</p>${chartBox('ch-spend')}</section>`);

  // Таблиця для точних значень
  html.push(`<section class="card"><details class="table"><summary>Таблиця по днях</summary><div class="tbl-wrap"><table>
    <thead><tr><th>День</th><th>Сон</th><th>Відбій</th><th>Пульс</th><th>HRV</th><th>Кроки</th><th>Настр.</th><th>Енерг.</th></tr></thead>
    <tbody>${[...keys].reverse().map((k) => {
      const s = sleepBy[k], r = dayBy[k] || {}, c = evBy[k] || mBy[k] || {};
      return `<tr><td>${weekday(k)} ${dayShort(k)}</td><td>${s ? hmShort(s.total) : '–'}</td><td>${s?.start ? timeOf(s.start) : '–'}</td><td>${r.rhr != null ? Math.round(r.rhr) : '–'}</td><td>${r.hrv != null ? Math.round(r.hrv) : '–'}</td><td>${num(r.steps)}</td><td>${c.mood ?? '–'}</td><td>${c.energy ?? '–'}</td></tr>`;
    }).join('')}</tbody></table></div></details></section>`);

  $('view-trends').innerHTML = html.join('');
  $('view-trends').querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    state.range = b.dataset.range === 'all' ? 'all' : Number(b.dataset.range);
    try { localStorage.setItem('life.range', String(state.range)); } catch { /* */ }
    renderTrends();
  }));

  charts.length = 0;
  const tipHead = (k) => `<b>${weekday(k)} ${dayShort(k)}</b>`;
  const sw = (c) => `<i style="background:${c}"></i>`;
  charts.push({
    el: 'ch-sleep', type: 'stack', keys, label: 'Сон за ніч з фазами',
    series: PHASES.map((p) => ({ label: p.label, color: p.color, values: keys.map((k) => sleepBy[k]?.[p.key] ?? null) })),
    yFmt: (v) => `${Math.round(v)}г`, empty: 'Ночей з даними ще немає',
    tip: (i) => { const s = sleepBy[keys[i]]; return s ? `${tipHead(keys[i])} · ${hmShort(s.total)}<br>${PHASES.map((p) => `${sw(p.color)}${p.label} ${hmShort(s[p.key])}`).join('<br>')}` : null; },
  });
  const minB = clockToFrom18('21:00');
  const maxB = Math.max(clockToFrom18('03:00'), ...bedMins.filter((v) => v != null).map((v) => Math.ceil((v + 15) / 60) * 60));
  const bedTicks = [];
  for (let t = minB; t <= maxB; t += 60) bedTicks.push(t);
  charts.push({
    el: 'ch-bed', type: 'dots', keys, invert: true, yMin: minB, yMax: maxB, yTicks: bedTicks, yFmt: from18ToClock, label: 'Час відбою',
    series: [{ label: 'Відбій', color: 'var(--s1)', values: bedMins }],
    dotColor: (v) => (v <= goalM ? 'var(--good)' : v <= goalM + 30 ? 'var(--warn)' : 'var(--critical)'),
    refs: [{ y: goalM, label: `ціль ${BEDTIME_GOAL}` }, { y: clockToFrom18(BEDTIME_FINAL), cls: 'ref2' }],
    empty: 'Ночей з даними ще немає',
    tip: (i) => { const s = sleepBy[keys[i]]; if (!s?.start) return null; const st = bedtimeStatus(s.start); return `${tipHead(keys[i])}<br>заснув ${timeOf(s.start)}<br>${st.text}`; },
  });
  const lineSpec = (el, field, label, unit, color) => ({
    el, type: 'line', keys, label, series: [{ label, color, values: keys.map((k) => dayBy[k]?.[field] ?? null) }],
    yMin: undefined,
    tip: (i) => { const v = dayBy[keys[i]]?.[field]; return v != null ? `${tipHead(keys[i])}<br>${Math.round(v)} ${unit}` : null; },
  });
  const rhrVals = keys.map((k) => dayBy[k]?.rhr).filter((v) => v != null);
  const hrvVals = keys.map((k) => dayBy[k]?.hrv).filter((v) => v != null);
  const padRange = (vals, pad) => (vals.length ? { yMin: Math.floor((Math.min(...vals) - pad) / 5) * 5, yMax: Math.ceil((Math.max(...vals) + pad) / 5) * 5 } : { yMin: 0, yMax: 100 });
  const rr = padRange(rhrVals, 4), hr = padRange(hrvVals, 6);
  charts.push({ ...lineSpec('ch-rhr', 'rhr', 'Пульс у спокої', 'уд/хв', 'var(--s1)'), ...rr, yTicks: [rr.yMin, Math.round((rr.yMin + rr.yMax) / 2), rr.yMax] });
  charts.push({ ...lineSpec('ch-hrv', 'hrv', 'HRV', 'мс', 'var(--s1)'), ...hr, yTicks: [hr.yMin, Math.round((hr.yMin + hr.yMax) / 2), hr.yMax] });
  charts.push({
    el: 'ch-steps', type: 'bar', keys, label: 'Кроки', series: [{ label: 'Кроки', color: 'var(--s1)', values: keys.map((k) => dayBy[k]?.steps ?? null) }],
    tip: (i) => { const v = dayBy[keys[i]]?.steps; return v != null ? `${tipHead(keys[i])}<br>${num(v)} кроків` : null; },
  });
  const moodSrc = (k) => evBy[k] || mBy[k];
  charts.push({
    el: 'ch-mood', type: 'line', keys, yMin: 0, yMax: 10, yTicks: [0, 5, 10], label: 'Настрій і енергія',
    series: [
      { label: 'Настрій', color: 'var(--s1)', values: keys.map((k) => moodSrc(k)?.mood ?? null) },
      { label: 'Енергія', color: 'var(--s2)', values: keys.map((k) => moodSrc(k)?.energy ?? null) },
    ],
    empty: `Чек-інів ще немає. Перші будуть після ${EVENING_AT}.`,
    tip: (i) => { const c = moodSrc(keys[i]); return c && (c.mood != null || c.energy != null) ? `${tipHead(keys[i])}<br>${sw('var(--s1)')}настрій ${c.mood ?? '–'}<br>${sw('var(--s2)')}енергія ${c.energy ?? '–'}` : null; },
  });
  charts.push({
    el: 'ch-tasks', type: 'bar', keys, label: 'Задачі', series: [{ label: 'Задачі', color: 'var(--s1)', values: keys.map((k) => statBy[k]?.tasks_done ?? null) }],
    empty: `Знімок Todoist пише вечірній чек-ін, перший буде сьогодні о ${EVENING_AT}.`,
    tip: (i) => { const v = statBy[keys[i]]?.tasks_done; return v != null ? `${tipHead(keys[i])}<br>${v} задач` : null; },
  });
  charts.push({
    el: 'ch-spend', type: 'bar', keys, label: 'Витрати', series: [{ label: 'Витрати', color: 'var(--s2)', values: keys.map((k) => statBy[k]?.spend ?? null) }],
    empty: `Знімок дня пише вечірній чек-ін, перший буде сьогодні о ${EVENING_AT}.`,
    tip: (i) => { const s = statBy[keys[i]]; return s?.spend != null ? `${tipHead(keys[i])}<br>${num(s.spend)} ${esc(s.spend_currency || '₴')}` : null; },
  });
  if (state.tab === 'trends') charts.forEach(drawChart);
}

function deviceName(ua = '') {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Macintosh/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : 'Невідомий пристрій';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : '';
  return br ? `${os}, ${br}` : os;
}

async function loadSecurity() {
  const box = $('sessions');
  if (!box) return;
  const { data, error } = await sb.rpc('security_info');
  if (error) box.innerHTML = `<p class="empty">Список входів недоступний: ${esc(error.message)}</p>`;
  else {
    box.innerHTML = (data.sessions || []).map((x) => `<div class="sess${x.aal === 'aal2' ? '' : ' warn'}">
      <div class="t">${esc(deviceName(x.user_agent))}${x.current ? '<span class="badge">цей</span>' : ''}</div>
      <div class="m">${dayShort(fmtDayKey.format(new Date(x.created_at)))} ${timeOf(x.created_at)}${x.ip ? ` · ${esc(x.ip)}` : ''} · ${x.aal === 'aal2' ? 'з кодом' : 'код не введено'}</div>
    </div>`).join('') || '<p class="empty">Входів ще немає.</p>';
  }
}

// ---------- нотатки ----------
const fmtDateY = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
const fmtDateM = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric', month: 'short' });
const noteDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return (fmtDayKey.format(d).slice(0, 4) === todayKey().slice(0, 4) ? fmtDateM : fmtDateY).format(d);
};
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Підпис «Відкрити в YouTube» лише коли адреса справді веде туди: url і source пише бот, підпис не має вводити в оману
const SOURCE_HOSTS = { youtube: /(^|\.)(youtube\.com|youtu\.be)$/, tiktok: /(^|\.)tiktok\.com$/, instagram: /(^|\.)instagram\.com$/,
  telegram: /(^|\.)(t\.me|telegram\.(me|org))$/, github: /(^|\.)github\.com$/, x: /(^|\.)(x\.com|twitter\.com)$/ };
const sourceHostOk = (src, u) => !!SOURCE_HOSTS[src]?.test(hostOf(u));
const noteGist = (n) => n.extract?.lead || n.summary || n.body || '';
const noteTitle = (n) => n.title || hostOf(n.url) || 'Без назви';
const sourceLabel = (n) => (n.source === 'web' ? hostOf(n.url) : SOURCE_LABELS[n.source] || n.source || '');
const authorLabel = (n) => (n.author ? (['tiktok', 'instagram', 'x', 'telegram'].includes(n.source) ? `@${n.author.replace(/^@/, '')}` : n.author) : '');
// Мітки з Albo: «5 mins, American, Lunch» або «Waterfall, 4.8» (число = рейтинг)
const noteLabels = (n) => (n.labels || '').split(',').map((x) => x.trim()).filter(Boolean)
  .map((x) => (/^\d(\.\d)?$/.test(x) ? `★ ${x}` : x));

// Куди веде нотатка: оригінал, а якщо його немає, мапа чи пошук
function noteLinks(n) {
  const out = [];
  const url = hasSafeUrl(n.url) ? safeUrl(n.url) : null;
  if (url) {
    const src = SOURCE_LABELS[n.source];
    out.push({ href: url, label: n.source && n.source !== 'web' && src && sourceHostOk(n.source, url) ? `Відкрити в ${src}` : `Відкрити ${hostOf(url)}`, primary: true });
  }
  if (!n.title) return out;
  const rel = url ? null : relatedNotes(n)[0];
  if (rel) out.push({ ...noteLinks(rel)[0], primary: true });
  if (n.kind === 'place') {
    out.push({ href: `https://maps.apple.com/?q=${encodeURIComponent(n.title)}`, label: 'На мапі', primary: !out.length });
  } else if (!url) {
    const hint = { recipe: 'рецепт', book: 'книга', film: 'фільм', tv: 'серіал', software: 'app', tutorial: 'tutorial' }[n.kind] || '';
    out.push({ href: `https://www.google.com/search?q=${encodeURIComponent(`${n.title} ${hint}`.trim())}`, label: 'Пошукати в Google', primary: false });
  }
  return out;
}
const linkBtn = (l) => `<a class="btn-sm${l.primary ? ' primary' : ''}" href="${esc(safeUrl(l.href))}" target="_blank" rel="noopener noreferrer">${esc(l.label)}<span aria-hidden="true">↗</span></a>`;

function matchNote(n, f, skip) {
  if (skip !== 'kind' && f.kind && n.kind !== f.kind) return false;
  if (skip !== 'source' && f.source && n.source !== f.source) return false;
  if (skip !== 'collection' && f.collection && !(n.collections || []).includes(f.collection)) return false;
  if (f.onlyNew && n.status !== 'new') return false;
  const q = f.q.trim().toLowerCase();
  if (q) {
    const hay = [n.title, n.summary, n.body, n.author, n.labels, n.url, ...(n.tags || []), ...(n.collections || []), n.extract ? JSON.stringify(n.extract) : ''].join(' ').toLowerCase();
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}
function countBy(notes, field, f) {
  const c = {};
  for (const n of notes) {
    if (!matchNote(n, f, field)) continue;
    const vals = field === 'collection' ? (n.collections || []) : [n[field]];
    for (const v of vals) if (v) c[v] = (c[v] || 0) + 1;
  }
  return Object.entries(c).sort((a, b) => b[1] - a[1]);
}

// v37: підсумок нотаток: скільки й чого збережено (смуга типів, тап фільтрує), збереження по місяцях
const KIND_COLORS = ['var(--k1)', 'var(--k2)', 'var(--k3)', 'var(--k4)', 'var(--k7)', 'var(--k5)', 'var(--k6)', 'var(--k8)'];
function monthBars(dates, n = 12) {
  const now = todayKey();
  const months = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(+now.slice(0, 4), +now.slice(5, 7) - 1 - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  const c = Object.fromEntries(months.map((m) => [m, 0]));
  for (const d of dates) { const m = String(d || '').slice(0, 7); if (m in c) c[m]++; }
  const max = Math.max(1, ...Object.values(c));
  const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
  return `<div class="ybars mbars">${months.map((m) => `<div class="yb" title="${MON[+m.slice(5) - 1]} ${m.slice(0, 4)}: ${c[m]}"><span class="yn">${c[m] || ''}</span><div class="ys" style="height:${((c[m] / max) * 100).toFixed(1)}%"><i style="flex:1;background:var(--hue, var(--c-notes))"></i></div><span class="yl">${MON[+m.slice(5) - 1]}</span></div>`).join('')}</div>`;
}
function notesOverview(all, fresh, week, full) {
  const kinds = {};
  for (const n of all) kinds[n.kind] = (kinds[n.kind] || 0) + 1;
  const ks = Object.entries(kinds).sort((a, b) => b[1] - a[1]);
  const color = (i) => (i < KIND_COLORS.length ? KIND_COLORS[i] : 'var(--k0)');
  const bar = `<div class="obar">${ks.map(([k, c], i) => `<button type="button" data-okind="${esc(k)}" class="${state.nf.kind && state.nf.kind !== k ? 'dim' : ''}" style="flex:${c};background:${color(i)}" title="${esc((KIND_META[k] || [0, k])[1])}: ${c}"></button>`).join('')}</div>
    <div class="olegend obtn">${ks.map(([k, c], i) => `<button type="button" data-okind="${esc(k)}" class="${state.nf.kind === k ? 'on' : ''}"><i style="background:${color(i)}"></i>${esc((KIND_META[k] || [0, k])[1])} <b>${c}</b></button>`).join('')}</div>`;
  // перший екран: що нового, ще не розібраного
  const news = all.filter((n) => n.status === 'new').sort((a, b) => String(b.saved_at || '').localeCompare(String(a.saved_at || '')));
  const head = news.length
    ? `<p class="ov-lead"><b>${num(news.length)} ${plural(news.length, 'нова нотатка чекає', 'нові нотатки чекають', 'нових нотаток чекають')}</b> розбору. Вечірній чек-ін допише вижимку сам, але переглянути можна вже зараз.</p>
      <div class="nnew">${news.slice(0, 4).map((n) => `<button type="button" class="nnew-i" data-nid="${n.id}"><span class="nnew-k">${esc([KIND_LABELS[n.kind] || n.kind, sourceLabel(n), noteDate(n.saved_at)].filter(Boolean).join(' · '))}</span><b>${esc(noteTitle(n))}</b></button>`).join('')}</div>
      ${news.length > 4 || !state.nf.onlyNew ? `<button type="button" class="link-btn" data-onlynew>${state.nf.onlyNew ? 'Показати всі нотатки' : `Показати всі нові (${news.length})`}</button>` : ''}`
    : `<p class="ov-lead">Усе розібрано. За тиждень збережено ${num(week)}, усього ${num(all.length)}.</p>`;
  return `<h2>Що нового</h2>${head}
    <details class="ov-more"><summary>Статистика: ${num(all.length)} збережено, +${num(week)} за тиждень</summary>
    ${ovStats([[num(all.length), 'збережено'], [num(fresh), 'нових, чекають розбору', fresh ? 'warn' : ''], [`+${num(week)}`, 'за тиждень'], [num(full), 'з повною вижимкою']])}
    <div class="ov-split"><div><h4 class="ovh">За типом</h4>${bar}</div><div><h4 class="ovh">Збережено по місяцях</h4>${monthBars(all.map((n) => n.saved_at))}</div></div></details>`;
}
// Рецепти: спершу підбір на мілпреп (багато білка, тримається в холодильнику), далі КБЖВ і рейтинги
const FRIDGE_RE = /холодильн|контейнер|мілпреп|meal ?prep|зберіга|на кілька днів|заморо|холодн/i;
const NO_PREP_RE = /смузі|коктейл|салат з авокадо|яйц[яе] пашот|омлет у кружці/i;
function mealprepPicks(nu) {
  const txt = (n) => `${n.title || ''} ${n.summary || ''} ${n.body || ''} ${JSON.stringify(n.extract?.sections || [])}`;
  return nu.filter((r) => +r.x.protein >= 20 && !NO_PREP_RE.test(r.n.title || ''))
    .map((r) => { const ratio = (+r.x.protein * 4) / +r.x.kcal; const fr = FRIDGE_RE.test(txt(r.n)); return { ...r, ratio, fr, score: ratio + (fr ? 0.12 : 0) + Math.min(+r.x.protein, 50) / 400 }; })
    .filter((r) => r.ratio >= 0.2).sort((a, b) => b.score - a.score).slice(0, 6);
}
function recipesOverview(all, full) {
  const nu = all.map((n) => ({ n, x: n.extract?.nutrition })).filter((r) => r.x && +r.x.kcal > 0);
  const avg = (k) => (nu.length ? Math.round(nu.reduce((a, r) => a + (+r.x[k] || 0), 0) / nu.length) : 0);
  const top = nu.filter((r) => +r.x.protein > 0).sort((a, b) => +b.x.protein - +a.x.protein).slice(0, 6);
  const maxP = Math.max(1, ...top.map((r) => +r.x.protein));
  const light = nu.filter((r) => +r.x.protein > 0).map((r) => ({ ...r, ratio: (+r.x.protein * 4) / +r.x.kcal })).sort((a, b) => b.ratio - a.ratio).slice(0, 6);
  const row = (r, v, w, sub) => `<button type="button" class="rrow" data-nid="${r.n.id}"><span class="rn">${esc(noteTitle(r.n))}</span><span class="rv">${v}</span><i style="width:${w}%"></i><small>${sub}</small></button>`;
  const picks = mealprepPicks(nu);
  const prep = picks.length
    ? `<p class="ov-lead">Що приготувати на мілпреп: <b>білкові страви з твоїх рецептів</b>, які можна зробити партією на кілька днів. Норма білка 150 г на день.</p>
      <div class="mprep">${picks.map((r) => `<button type="button" class="mprep-i" data-nid="${r.n.id}"><b>${esc(noteTitle(r.n))}</b><span class="mprep-n"><em>${num(r.x.protein)} г</em> білка · ${num(r.x.kcal)} ккал${r.x.per ? ` · ${esc(r.x.per)}` : ''}</span><small>${Math.round(r.ratio * 100)}% калорій з білка${r.fr ? ' · тримається в холодильнику' : ''}</small></button>`).join('')}</div>`
    : '<p class="muted small">Для підбору на мілпреп бракує КБЖВ у рецептах: вечірній чек-ін дописує його у вижимку.</p>';
  return `<h2>На мілпреп</h2>${prep}
    <details class="ov-more"><summary>Усі рецепти: ${num(all.length)}, середнє ${nu.length ? `${num(avg('kcal'))} ккал і ${num(avg('protein'))} г білка` : 'без КБЖВ'}</summary>
    ${ovStats([[num(all.length), 'рецептів'], [num(nu.length), 'з порахованим КБЖВ'], [nu.length ? num(avg('kcal')) : '–', 'ккал у середньому на порцію'], [nu.length ? `${num(avg('protein'))} г` : '–', 'білка в середньому']])}
    ${top.length ? `<div class="ov-split"><div><h4 class="ovh">Найбільше білка</h4><div class="rrows">${top.map((r) => row(r, `${num(r.x.protein)} г`, ((+r.x.protein / maxP) * 100).toFixed(1), `${num(r.x.kcal)} ккал${r.x.per ? ` · ${esc(r.x.per)}` : ''}`)).join('')}</div></div>
      <div><h4 class="ovh">Найлегші за калоріями на білок</h4><div class="rrows">${light.map((r) => row(r, `${Math.round(r.ratio * 100)}%`, Math.min(100, r.ratio * 200).toFixed(1), `${num(r.x.protein)} г білка · ${num(r.x.kcal)} ккал`)).join('')}</div><p class="muted small ovfoot">Відсоток = частка калорій з білка. Від 30% і вище добре тримає ситість на дефіциті.</p></div></div>` : ''}</details>`;
}

function renderNotes() {
  const v = $('view-notes');
  if (!v.dataset.ready) {
    v.innerHTML = `
      <section id="notes-stats" class="card ov notes-ov"></section>
      <label class="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <input id="nf-q" type="search" placeholder="Пошук: назва, вижимка, автор" autocomplete="off" enterkeyhint="search" aria-label="Пошук у нотатках">
      </label>
      <div id="nf-kinds" class="chips-scroll" role="group" aria-label="Тип"></div>
      <div class="filters">
        <select id="nf-source" aria-label="Джерело"></select>
        <select id="nf-collection" aria-label="Колекція"></select>
        <button type="button" id="nf-new" class="pill" aria-pressed="false">Лише нові</button>
      </div>
      <div class="row between"><span id="nf-count" class="muted small"></span><button type="button" id="nf-reset" class="link-btn" hidden>Скинути фільтри</button></div>
      <div id="notes-list" class="notes-list"></div>`;
    v.dataset.ready = '1';
    let t;
    $('nf-q').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { state.nf.q = e.target.value; state.notesShown = NOTES_PAGE; renderNotes(); }, 150);
    });
    $('nf-kinds').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b) return;
      state.nf.kind = b.dataset.kind === state.nf.kind ? '' : b.dataset.kind;
      state.notesShown = NOTES_PAGE;
      renderNotes();
    });
    $('nf-source').addEventListener('change', (e) => { state.nf.source = e.target.value; state.notesShown = NOTES_PAGE; renderNotes(); });
    $('nf-collection').addEventListener('change', (e) => { state.nf.collection = e.target.value; state.notesShown = NOTES_PAGE; renderNotes(); });
    $('nf-new').addEventListener('click', () => { state.nf.onlyNew = !state.nf.onlyNew; state.notesShown = NOTES_PAGE; renderNotes(); });
    $('nf-reset').addEventListener('click', () => {
      state.nf = { q: '', kind: '', source: '', collection: '', onlyNew: false };
      $('nf-q').value = '';
      state.notesShown = NOTES_PAGE;
      renderNotes();
    });
    $('notes-stats').addEventListener('click', (e) => {
      if (e.target.closest('[data-onlynew]')) { state.nf.onlyNew = !state.nf.onlyNew; state.notesShown = NOTES_PAGE; renderNotes(); return; }
      const k = e.target.closest('[data-okind]');
      if (k) { state.nf.kind = k.dataset.okind === state.nf.kind ? '' : k.dataset.okind; state.notesShown = NOTES_PAGE; renderNotes(); return; }
      const n = e.target.closest('[data-nid]');
      if (n) openNote(Number(n.dataset.nid));
    });
    $('notes-list').addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      if (e.target.closest('#nf-more')) { state.notesShown += NOTES_PAGE; renderNotes(); return; }
      const card = e.target.closest('[data-id]');
      if (card) openNote(Number(card.dataset.id));
    });
  }

  const scope = state.nscope;
  $('nf-kinds').hidden = !!scope;
  $('nf-q').placeholder = scope === 'recipe' ? 'Пошук: страва, інгредієнт' : 'Пошук: назва, вижимка, автор';
  const all = (state.notes || []).filter((n) => !scope || n.kind === scope);
  const f = state.nf;
  if (!state.notes) { $('notes-list').innerHTML = SKEL; return; }

  const fresh = all.filter((n) => n.status === 'new').length;
  const week = all.filter((n) => n.saved_at && Date.now() - new Date(n.saved_at).getTime() < 7 * 864e5).length;
  const full = all.filter((n) => n.extract).length;
  $('notes-stats').innerHTML = scope === 'recipe' ? recipesOverview(all, full) : notesOverview(all, fresh, week, full);

  const kinds = countBy(all, 'kind', f);
  $('nf-kinds').innerHTML = `<button type="button" class="fchip${f.kind ? '' : ' on'}" data-kind="">Усі</button>`
    + kinds.map(([k, c]) => `<button type="button" class="fchip${f.kind === k ? ' on' : ''}" data-kind="${esc(k)}">${esc((KIND_META[k] || [0, k])[1])}<span class="n">${c}</span></button>`).join('');

  const opts = (list, cur, allLabel, label) => `<option value="">${allLabel}</option>`
    + list.map(([k, c]) => `<option value="${esc(k)}"${cur === k ? ' selected' : ''}>${esc(label(k))} · ${c}</option>`).join('')
    + (cur && !list.some(([k]) => k === cur) ? `<option value="${esc(cur)}" selected>${esc(label(cur))} · 0</option>` : '');
  $('nf-source').innerHTML = opts(countBy(all, 'source', f), f.source, 'Джерело', (k) => SOURCE_LABELS[k] || k);
  $('nf-collection').innerHTML = opts(countBy(all, 'collection', f), f.collection, 'Колекція', (k) => k);
  $('nf-source').classList.toggle('on', !!f.source);
  $('nf-collection').classList.toggle('on', !!f.collection);
  $('nf-new').classList.toggle('on', f.onlyNew);
  $('nf-new').setAttribute('aria-pressed', String(f.onlyNew));

  const list = all.filter((n) => matchNote(n, f)).sort((a, b) => (b.status === 'new') - (a.status === 'new'));
  const filtered = f.q || f.kind || f.source || f.collection || f.onlyNew;
  $('nf-count').textContent = filtered ? `Знайдено ${list.length} з ${all.length}` : `Усього ${all.length}`;
  $('nf-reset').hidden = !filtered;

  const shown = list.slice(0, state.notesShown);
  $('notes-list').innerHTML = shown.map(noteCard).join('')
    + (list.length > shown.length ? `<button type="button" id="nf-more" class="btn ghost wide">Показати ще ${Math.min(NOTES_PAGE, list.length - shown.length)} з ${list.length - shown.length}</button>` : '')
    + (list.length ? '' : '<p class="empty">Нічого не знайдено. Спробуй інше слово або скинь фільтри.</p>');
}

function noteCard(n) {
  const meta = [KIND_LABELS[n.kind] || n.kind, sourceLabel(n), authorLabel(n), noteDate(n.saved_at)].filter(Boolean);
  const gist = noteGist(n);
  const x = n.extract;
  const facts = x?.facts?.length ? x.facts.map((f) => f.v).filter(Boolean) : [...(n.collections || []), ...noteLabels(n)];
  return `<article class="ncard" data-id="${n.id}" tabindex="0">
    <div class="ncard-top"><span class="nmeta">${meta.map(esc).join(' · ')}</span>${n.status === 'new' ? '<span class="badge">нове</span>' : ''}</div>
    <h3 class="ntitle">${esc(noteTitle(n))}</h3>
    ${x?.nutrition ? nutriRow(x.nutrition, true) : ''}
    ${gist ? `<p class="ngist">${esc(gist)}</p>` : `<p class="ngist dim">${n.status === 'new' ? 'Вижимку додасть вечірній чек-ін.' : 'Вижимки немає.'}</p>`}
    ${facts.length ? `<div class="nchips">${facts.slice(0, 4).map((c) => `<span class="tag">${esc(c)}</span>`).join('')}</div>` : ''}
  </article>`;
}

// Структурована вижимка notes.data.extract: lead, facts [{k,v}], nutrition {kcal,protein,fat,carbs,per}, sections [{title, items|text, ordered}]
const fmtNum = (v) => (v == null || v === '' ? '–' : esc(String(v)));
function nutriRow(nu, compact) {
  const cells = [['kcal', 'ккал'], ['protein', 'білки'], ['fat', 'жири'], ['carbs', 'вуглеводи']];
  return `<div class="nutri${compact ? ' compact' : ''}">${cells.map(([k, l]) => `<div><b>${fmtNum(nu[k])}</b><span>${l}</span></div>`).join('')}</div>${!compact && nu.per ? `<p class="muted small nutri-per">на ${esc(nu.per)}</p>` : ''}`;
}
function extractHtml(x) {
  const parts = [];
  if (x.lead) parts.push(`<p class="lead">${esc(x.lead)}</p>`);
  if (x.facts?.length) parts.push(`<dl class="facts">${x.facts.map((f) => `<div><dt>${esc(f.k)}</dt><dd>${esc(f.v)}</dd></div>`).join('')}</dl>`);
  if (x.nutrition) parts.push(nutriRow(x.nutrition, false));
  for (const sec of x.sections || []) {
    let inner = '';
    if (sec.items?.length) {
      const li = sec.items.map((it) => (typeof it === 'string'
        ? `<li>${esc(it)}</li>`
        : `<li class="qty"><span>${esc(it.t)}</span>${it.q ? `<span class="q">${esc(it.q)}</span>` : ''}</li>`)).join('');
      inner = sec.ordered ? `<ol class="xsteps">${li}</ol>` : `<ul class="xlist">${li}</ul>`;
    } else if (sec.text) inner = `<p class="txt">${esc(sec.text)}</p>`;
    parts.push(`<div class="sec"><h4>${esc(sec.title || '')}</h4>${inner}</div>`);
  }
  return parts.join('');
}

// Вижимки Albo без посилання: шукаємо збережене посилання з тією ж назвою
function relatedNotes(n) {
  if (n.url || !n.title || n.title.length < 4) return [];
  const t = n.title.toLowerCase();
  return (state.notes || []).filter((x) => x.url && x.id !== n.id
    && ((x.title || '').toLowerCase().includes(t) || (x.body || '').toLowerCase().includes(t))).slice(0, 3);
}

async function openNote(id) {
  const n = (state.notes || []).find((x) => x.id === id);
  if (!n) return;
  const dlg = $('note-sheet');
  const meta = [KIND_LABELS[n.kind] || n.kind, sourceLabel(n), authorLabel(n), noteDate(n.saved_at)].filter(Boolean);
  const tags = [...(n.collections || []), ...noteLabels(n), ...(n.tags || [])];
  const rel = relatedNotes(n);
  const x = n.extract;
  const bodyDiffers = n.body && n.body !== n.summary;
  const links = noteLinks(n).map((l) => ({ ...l, primary: false }));
  dlg.dataset.id = String(id);
  dlg.innerHTML = `<div class="sheet-in">
    <div class="sheet-bar"><span class="nmeta">${meta.map(esc).join(' · ')}</span><button type="button" class="close-btn" id="sheet-close" aria-label="Закрити">×</button></div>
    <h2>${esc(noteTitle(n))}</h2>
    ${n.status === 'new' ? '<p class="muted small">Ще не розібрано: вижимку і теги додасть вечірній чек-ін.</p>' : ''}
    ${x ? extractHtml(x) : ''}
    ${!x && n.summary ? `<div class="sec"><h4>Вижимка</h4><p class="txt">${esc(n.summary)}</p></div>` : ''}
    ${bodyDiffers ? (x ? `<div class="sec"><details><summary>Що збережено спочатку</summary><p class="txt transcript" id="sheet-body">${esc(n.body)}</p></details></div>` : `<div class="sec"><h4>${n.summary ? 'Що збережено' : 'Вижимка'}</h4><p class="txt" id="sheet-body">${esc(n.body)}</p></div>`) : ''}
    ${!x && !n.summary && !n.body ? '<div class="sec"><p class="muted">Вижимки ще немає.</p></div>' : ''}
    ${tags.length ? `<div class="sec"><h4>Мітки</h4><div class="nchips">${tags.map((c) => `<span class="tag">${esc(c)}</span>`).join('')}</div></div>` : ''}
    ${rel.length ? `<div class="sec"><h4>Звідки</h4>${rel.map((r) => `<a class="rel" href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener noreferrer">${esc(noteTitle(r))}<span class="muted small"> · ${esc(sourceLabel(r))} ↗</span></a>`).join('')}</div>` : ''}
    <div id="sheet-extra"></div>
    ${links.length ? `<div class="sec src"><h4>Джерело</h4><div class="nactions">${links.map(linkBtn).join('')}</div></div>` : ''}
  </div>`;
  $('sheet-close').addEventListener('click', () => dlg.close());
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (!n.has_transcript && !(n.body && n.body.length >= 2000)) return;
  // у демо розшифровка й опис відео лежать прямо в нотатці (make_demo.py, поле detail)
  const { data } = DEMO ? { data: n.detail } : await sb.rpc('note_get', { p_id: id });
  if (!data || !dlg.open || dlg.dataset.id !== String(id)) return;
  if (data.body && $('sheet-body')) $('sheet-body').textContent = data.body;
  const parts = [];
  if (data.description) parts.push(`<div class="sec"><h4>Опис під відео</h4><p class="txt">${esc(data.description)}</p></div>`);
  if (data.visual) parts.push(`<div class="sec"><h4>Що видно на екрані</h4><p class="txt">${esc(data.visual)}</p></div>`);
  if (data.transcript) parts.push(`<div class="sec"><details><summary>Розшифровка відео${data.duration ? ` · ${esc(data.duration)}` : ''}</summary><p class="txt transcript">${esc(data.transcript)}</p></details></div>`);
  $('sheet-extra').innerHTML = parts.join('');
}
$('note-sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

// ---------- аптечка ----------
// Групи «від чого» за словами в полі purpose; rx_only окремо
const MED_GROUPS = [
  { key: 'pain', emo: '🤒', label: 'Біль і температура', re: /біль|температур|спазм/ },
  { key: 'cold', emo: '😷', label: 'Застуда і горло', re: /застуд|горл|кашел/ },
  { key: 'allergy', emo: '🤧', label: 'Алергія', re: /алерг/ },
  { key: 'stomach', emo: '🍽️', label: 'Шлунок', re: /діаре|отруєн|здутт|печія|травлен|важкіст|мікрофлор|фермент|інтоксикац/ },
  { key: 'liver', emo: '🧪', label: 'Печінка', re: /печінк/ },
  { key: 'veins', emo: '🦵', label: 'Вени і синці', re: /вен|варикоз|синц|набряк|гемор/ },
  { key: 'calm', emo: '🧘', label: 'Нерви і дорога', re: /нерв|заколис/ },
  { key: 'vitamins', emo: '💊', label: 'Вітаміни', re: /вітамін/ },
  { key: 'rx', emo: '🩺', label: 'Лише з лікарем', test: (m) => m.rx_only },
];
// Розмовні слова → що шукати в описі
const MED_WORDS = {
  болить: ['біль', 'спазм'], голова: ['біль'], головний: ['біль'], зуб: ['біль'], зуби: ['біль'],
  пронос: ['діаре'], живіт: ['діаре', 'здутт', 'спазм', 'травлен', 'печія', 'важкіст'], шлунок: ['травлен', 'печія', 'важкіст', 'здутт'],
  нудить: ['отруєн', 'інтоксикац'], нудота: ['отруєн', 'інтоксикац'], отруївся: ['отруєн'],
  нежить: ['алерг', 'застуд'], чхаю: ['алерг'], кашляю: ['кашел'], жар: ['температур'],
  стрес: ['нерв'], нерви: ['нерв'], заснути: ['нерв'], укачує: ['заколис'], дорога: ['заколис'], літак: ['заколис'],
};
const medHay = (m) => [m.name, m.purpose, m.dosage, m.note, m.location].join(' ').toLowerCase();
const medGroups = (m) => MED_GROUPS.filter((g) => (g.test ? g.test(m) : g.re.test((m.purpose || '').toLowerCase()))).map((g) => g.key);
function matchMed(m, f, skipGroup) {
  if (!skipGroup && f.group && !medGroups(m).includes(f.group)) return false;
  const q = f.q.trim().toLowerCase();
  if (!q) return true;
  const hay = medHay(m);
  return q.split(/\s+/).every((w) => {
    const alts = [w, ...(MED_WORDS[w] || [])];
    if (w.length > 4) alts.push(w.slice(0, -1));
    return alts.some((a) => hay.includes(a));
  });
}
const fmtExp = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', month: '2-digit', year: 'numeric' });
function expiryBadge(m) {
  if (!m.expires_on) return '';
  const days = Math.round((dayDate(m.expires_on) - dayDate(todayKey())) / 864e5);
  if (days < 0) return `<span class="mbadge bad">прострочено ${dayShort(m.expires_on)}.${m.expires_on.slice(2, 4)}</span>`;
  if (days <= 60) return `<span class="mbadge warn">придатний до ${dayShort(m.expires_on)}</span>`;
  return `<span class="mbadge">до ${fmtExp.format(dayDate(m.expires_on))}</span>`;
}

function renderMeds() {
  const v = $('view-meds');
  if (!v.dataset.ready) {
    v.innerHTML = `
      <section id="meds-stats" class="card ov meds-ov"></section>
      <label class="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <input id="mf-q" type="search" placeholder="Від чого: горло, живіт або назва" autocomplete="off" enterkeyhint="search" aria-label="Пошук в аптечці">
      </label>
      <div id="mf-groups" class="gtiles" role="group" aria-label="Від чого"></div>
      <div class="row between"><span id="mf-count" class="muted small"></span><button type="button" id="mf-reset" class="link-btn" hidden>Скинути</button></div>
      <div id="meds-list" class="notes-list"></div>
      <p class="muted small med-note">Це домашній список, а не порада лікаря. Перед прийомом глянь інструкцію. Препарати з позначкою «лише з лікарем» самостійно не приймай. Додати ліки чи кількість: просто скажи Claude в чаті.</p>`;
    v.dataset.ready = '1';
    let t;
    $('mf-q').addEventListener('input', (e) => {
      clearTimeout(t);
      t = setTimeout(() => { state.mf.q = e.target.value; renderMeds(); }, 150);
    });
    $('mf-groups').addEventListener('click', (e) => {
      const b = e.target.closest('[data-group]');
      if (!b) return;
      state.mf.group = b.dataset.group === state.mf.group ? '' : b.dataset.group;
      renderMeds();
    });
    $('mf-reset').addEventListener('click', () => {
      state.mf = { q: '', group: '' };
      $('mf-q').value = '';
      renderMeds();
    });
  }
  if (!state.meds) { $('meds-list').innerHTML = SKEL; return; }

  const all = state.meds;
  const f = state.mf;
  const today = todayKey();
  const expired = all.filter((m) => m.in_stock && m.expires_on && m.expires_on < today).length;
  const withExp = all.filter((m) => m.expires_on).length;
  const home = all.filter((m) => m.in_stock);
  const soonList = home.filter((m) => m.expires_on && m.expires_on >= today && (dayDate(m.expires_on) - dayDate(today)) / 864e5 <= 60);
  const expList = home.filter((m) => m.expires_on && m.expires_on < today);
  const unknown = home.filter((m) => !m.expires_on).length;
  $('meds-stats').innerHTML = `<h2>Домашня аптечка</h2>
    ${ovStats([[num(home.length), 'препаратів удома'], [num(all.length - home.length), 'закінчились'], unknown === home.length ? ['?', 'прострочено: терміни ще не внесені'] : [num(expList.length), 'прострочено', expList.length ? 'bad' : 'ok'], unknown === home.length ? null : [num(soonList.length), 'закінчуються за 60 днів', soonList.length ? 'warn' : ''], [num(home.filter((m) => m.rx_only).length), 'лише з лікарем']])}
    ${expList.length || soonList.length ? `<h4 class="ovh">Перевір термін</h4><div class="nchips">${expList.map((m) => `<span class="mbadge bad">${esc(m.name)}</span>`).join('')}${soonList.map((m) => `<span class="mbadge warn">${esc(m.name)} до ${dayShort(m.expires_on)}</span>`).join('')}</div>` : ''}
    ${unknown ? `<p class="muted small ovfoot">Термін не вказано у ${unknown} з ${home.length}. Сфоткай коробки й скинь боту: він допише терміни й кількість.</p>` : ''}`;

  const base = all.filter((m) => matchMed(m, f, true));
  $('mf-groups').innerHTML = `<button type="button" class="gt${f.group ? '' : ' on'}" data-group=""><b>${base.length}</b><span>Усі</span></button>`
    + MED_GROUPS.map((g) => [g, base.filter((m) => medGroups(m).includes(g.key)), all.filter((m) => m.in_stock && medGroups(m).includes(g.key)).length])
      .filter(([g, l]) => l.length || f.group === g.key)
      .map(([g, l, home]) => `<button type="button" class="gt${f.group === g.key ? ' on' : ''}${home ? '' : ' none'}" data-group="${g.key}"><b>${l.length}</b><span>${esc(g.label)}</span><small>${home ? `${home} удома` : 'нічого вдома'}</small></button>`).join('');

  const list = all.filter((m) => matchMed(m, f));
  const filtered = f.q || f.group;
  $('mf-count').textContent = filtered ? `Знайдено ${list.length} з ${all.length}` : `Усього ${all.length}`;
  $('mf-reset').hidden = !filtered;
  $('meds-list').innerHTML = list.map(medCard).join('')
    || '<p class="empty">Нічого не знайдено. Спробуй інше слово, наприклад «біль», «горло» чи «живіт».</p>';
}

function medCard(m) {
  const meta = [m.quantity, m.location].filter(Boolean);
  return `<article class="mcard${m.in_stock ? '' : ' out'}">
    <div class="mtop"><h3 class="mname">${esc(m.name)}</h3>${m.rx_only ? '<span class="mbadge bad">лише з лікарем</span>' : ''}${m.in_stock ? '' : '<span class="mbadge">немає вдома</span>'}</div>
    ${m.purpose ? `<p class="mpurpose">${esc(m.purpose)}</p>` : ''}
    ${m.dosage ? `<p class="mdose">${esc(m.dosage)}</p>` : ''}
    ${meta.length || m.expires_on || m.note ? `<div class="mmeta">${expiryBadge(m)}${meta.map((x) => `<span class="tag">${esc(x)}</span>`).join('')}${m.note ? `<span class="muted small">${esc(m.note)}</span>` : ''}</div>` : ''}
  </article>`;
}

// ---------- налаштування ----------
const THEMES = [['auto', 'Авто'], ['light', 'Світла'], ['dark', 'Темна']];
function currentTheme() { try { return localStorage.getItem('life.theme') || 'auto'; } catch { return 'auto'; } }
function applyTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  // перемикач у налаштуваннях і швидкий у шапці (десктоп) показують одне й те саме
  document.querySelectorAll('[data-theme-set]').forEach((x) => {
    x.classList.toggle('on', x.dataset.themeSet === t);
    x.setAttribute('aria-pressed', String(x.dataset.themeSet === t));
  });
}
function setTheme(t) {
  try { localStorage.setItem('life.theme', t); } catch { /* */ }
  applyTheme(t);
}
document.querySelectorAll('#theme-quick [data-theme-set]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.themeSet)));

function renderSettings() {
  const theme = currentTheme();
  $('view-settings').innerHTML = `
    <section class="card"><h2>Вигляд</h2>
      <div class="set-row"><span>Тема</span>
        <div class="seg" role="group" aria-label="Тема">${THEMES.map(([k, l]) => `<button type="button" data-theme-set="${k}" class="${theme === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      </div>
    </section>
    <section class="card"><h2>Путівник</h2>
      <p class="sub">Що ще налаштувати, як саме і що вже зроблено: база, бот, годинник, вхід, свої дані, ментор.</p>
      <button type="button" class="btn ghost wide" data-sec="guide">Відкрити путівник</button>
    </section>
    <section class="card"><h2>Безпека</h2>
      <p class="sub">Вхід: посилання на пошту власника і код з автентифікатора. Без коду дані не відкриваються навіть із посиланням.</p>
      <h3 class="h3">Останні входи</h3>
      <div id="sessions"><p class="empty">Завантажую…</p></div>
      <h3 class="h3">Автентифікатор</h3>
      <p class="muted small">Новий телефон: <a href="?mfa=setup">підключити ще один автентифікатор</a> (спершу введи код зі старого).</p>
    </section>
    <section class="card" id="set-demo" hidden><h2>Демо-дані в базі</h2>
      <p class="sub">Після установки в базі лежать вигадані записи за минулий місяць, щоб було видно, як усе працює. Твої справжні записи вони не чіпають і поступово витісняються ними.</p>
      <p class="muted small" id="set-demo-rows"></p>
      <button type="button" id="demo-clear" class="btn ghost wide">Прибрати демо-дані</button>
    </section>
    <section class="card"><h2>Дані</h2>
      <p class="sub" id="set-fresh"></p>
      <button type="button" id="set-refresh" class="btn ghost wide">Оновити зараз</button>
      <p class="muted small set-ver">LIFE ${APP_VERSION}${state.email ? ` · ${esc(state.email)}` : ''}</p>
    </section>
    <div class="footer-actions"><button type="button" id="logout" class="btn ghost">Вийти</button><button type="button" id="logout-all" class="btn ghost">Вийти на всіх пристроях</button></div>`;

  $('view-settings').querySelectorAll('[data-theme-set]').forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.themeSet)));
  $('set-refresh').addEventListener('click', async () => { await refresh(); updateSettingsFresh(); });
  $('demo-clear').addEventListener('click', (e) => clearDemoDb(e.currentTarget));
  renderDemoDb();
  $('logout').addEventListener('click', async () => {
    await signOutClean({ scope: 'local' });
    clearCache();
    showLogin('Ти вийшов.');
  });
  $('logout-all').addEventListener('click', async () => {
    await signOutClean({ scope: 'global' });
    clearCache();
    showLogin('Вийшов на всіх пристроях.');
  });
  updateSettingsFresh();
}
// ---------- демо-дані в базі ----------
// dashboard().demo = true, поки в базі лежать вигадані записи стартера (demo_load при установці). Тоді плашка над
// розділами і картка в «Налаштуваннях»; кнопка кличе demo_clear(), а вона видаляє лише рядки з is_demo.
function renderDemoDb() {
  const on = !MOCK && state.data?.demo === true;
  $('demo-db').hidden = !on;
  if ($('set-demo')) $('set-demo').hidden = !on;
  if (on && state.section === 'settings' && $('set-demo-rows') && !$('set-demo-rows').textContent) loadDemoRows();
}
const DEMO_ROWS = { meals: 'їжа', checkins: 'чек-іни', health_metrics: 'показники годинника', day_summaries: 'підсумки днів', habit_marks: 'звички', path_days: 'Шлях', path_calendar: 'календар Шляху', notes: 'нотатки', diary: 'щоденник', dreams: 'сни' };
async function loadDemoRows() {
  const el = $('set-demo-rows');
  el.textContent = 'Рахую записи…';
  const { data, error } = await sb.rpc('demo_status');
  if (error || !data) { el.textContent = ''; return; }
  const rows = Object.entries(data.rows || {}).filter(([, n]) => +n > 0);
  el.textContent = rows.length ? `Зараз: ${rows.map(([k, n]) => `${DEMO_ROWS[k] || k} ${num(n)}`).join(', ')}.` : 'Демо-записів уже не лишилось.';
}
async function clearDemoDb(btn) {
  if (!confirm('Прибрати з бази всі демо-записи? Видаляються лише вигадані рядки стартера, твої записи лишаються. Повернути демо можна в SQL Editor: select public.demo_load();')) return;
  btn.disabled = true;
  btn.textContent = 'Прибираю…';
  try {
    const { error } = await sb.rpc('demo_clear');
    if (error) throw error;
    // у кешах пристрою ще лежать демо-записи: стираю кеші даних (вхід лишається) і завантажую все заново
    wipeLocal();
    location.reload();
  } catch (err) {
    btn.disabled = false;
    btn.textContent = 'Прибрати демо-дані';
    $('set-demo-rows').textContent = `Не вдалось прибрати: ${err.message || err}`;
  }
}
$('demo-db-go').addEventListener('click', () => { openSection('settings'); $('set-demo')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
function updateSettingsFresh() {
  const el = $('set-fresh');
  if (!el) return;
  const parts = [];
  if (state.fetchedAt) parts.push(`Показники оновлено ${dayShort(fmtDayKey.format(new Date(state.fetchedAt)))} о ${timeOf(state.fetchedAt)}`);
  if (state.notesAt) parts.push(`нотатки о ${timeOf(state.notesAt)}`);
  if (state.medsAt && !sample('meds')) parts.push(`аптечка о ${timeOf(state.medsAt)}`);
  if (state.healthAt && !sample('health')) parts.push(`лікарі о ${timeOf(state.healthAt)}`);
  el.textContent = parts.length ? `${parts.join(', ')}. Годинник надсилає дані щогодини.` : 'Годинник надсилає дані щогодини.';
}

// ---------- знання ----------
const ICONS = {
  notes: '<path d="M6.5 3.5h8l3.5 3.5v13.5h-11.5z M14 3.5v4h4 M9.5 12.5h5.5 M9.5 16h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>',
  recipes: '<path d="M3.5 11.5h17c0 4.7-3.8 8.5-8.5 8.5s-8.5-3.8-8.5-8.5z M9 8.5c0-1.4 1.2-1.8 1.2-3.2 M13.6 8.5c0-1.4 1.2-1.8 1.2-3.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  meds: '<rect x="3.5" y="7" width="17" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M12 10.5v6M9 13.5h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  health: '<path d="M6 3.5v4.5a4 4 0 0 0 8 0V3.5 M10 12v3a4.5 4.5 0 0 0 9 0v-1.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="19" cy="11.5" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  diary: '<path d="M6.5 3.5h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1h-11a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z M8.5 3.5v17 M11.5 8.5h4.5 M11.5 12h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>',
  pet: '<path d="M5 9.5V4l4.2 3.6a9 9 0 0 1 5.6 0L19 4v5.5c1 1.2 1.5 2.6 1.5 4.1 0 3.9-3.8 6.4-8.5 6.4s-8.5-2.5-8.5-6.4c0-1.5.5-2.9 1.5-4.1z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 13.2v.1M15 13.2v.1" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M11 16.2l1 .8 1-.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 10v4.2M12 17v.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  food: '<path d="M7 3.5v17M4.5 3.5v4.2a2.5 2.5 0 0 0 5 0V3.5M16.5 20.5v-17c-2.2 1-3.6 3.6-3.6 7.2v3.3h3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  portfolio: '<path d="M7 4v3M7 15v5M17 3.5v4M17 13v3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><rect x="4.75" y="7" width="4.5" height="8" rx="1" fill="none" stroke="currentColor" stroke-width="1.7"/><rect x="14.75" y="7.5" width="4.5" height="5.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  money: '<path d="M16.5 7.5V5.8a1.3 1.3 0 0 0-1.6-1.3L5.4 7A2 2 0 0 0 4 8.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><rect x="4" y="7.5" width="16.5" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M20.5 11.5h-3.5a2 2 0 0 0 0 4h3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  mac: '<path d="M5.5 6.5A1.5 1.5 0 0 1 7 5h10a1.5 1.5 0 0 1 1.5 1.5V15h-13z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M3 17.5h18M10.5 15.8h3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  car: '<path d="M4 16.5v-3.6l1.9-4.8A2 2 0 0 1 7.8 6.8h8.4a2 2 0 0 1 1.9 1.3l1.9 4.8v3.6M3.8 12.6h16.4M4 16.5h2M10 16.5h4M18 16.5h2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="8" cy="16.8" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16" cy="16.8" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  // хрест аптеки
  wellness: '<path d="M9.6 4h4.8v5.6H20v4.8h-5.6V20H9.6v-5.6H4V9.6h5.6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  // група «Тіло» в меню: серце з пульсом
  g_body: '<path d="M12 19.5s-7.5-4.4-7.5-9.8A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.3c0 5.4-7.5 9.8-7.5 9.8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7.2 12.2h2.4l1.2-2 2 3.6 1.2-1.6h2.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  sport: '<circle cx="14.5" cy="4.8" r="1.8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 20l3-5.5 3 2.5V21M6.5 11.5l3-3.5h4l2.5 3.5 3 .5M11 8l-1.5 6.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  tokens: '<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.5 15.5v-3M12 15.5v-7M15.5 15.5v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  scooter: '<circle cx="5.5" cy="17.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="18.5" cy="17.5" r="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 17.5h8l-3-12h3.5M13 5.5h-2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  guide: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M15.2 8.8l-2 4.4-4.4 2 2-4.4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  path: '<path d="M6 20.5c0-3 2.2-4 6-4s6-1 6-4-2.2-4-6-4-6-1-6-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="6" cy="4.5" r="1.6" fill="currentColor"/><circle cx="6" cy="20.5" r="1.6" fill="currentColor"/>',
  habits: '<rect x="4" y="4" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 12.2l2.6 2.6L16 9.3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  screen: '<rect x="3" y="4.5" width="13" height="9.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M7 17.5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><rect x="15.5" y="9" width="6" height="11" rx="1.6" fill="var(--surface, #fff)" stroke="currentColor" stroke-width="1.7"/>',
  power: '<path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.4 1.1 2.2v1h5v-1c0-.8.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9.8 19.3h4.4M10.8 21.6h2.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  edu: '<path d="M3 9l9-4.5L21 9l-9 4.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7 11v4.5c1.4 1.3 3 2 5 2s3.6-.7 5-2V11M21 9v5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  content: '<rect x="4" y="5" width="16" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.5 9.5v5l4-2.5z" fill="currentColor"/><path d="M4 9h16" fill="none" stroke="currentColor" stroke-width="1.4" opacity=".5"/>',
  // хмарка з сердечком (замість значка «поділитись»)
  social: '<path d="M5.5 4.8h13a2 2 0 0 1 2 2v8.4a2 2 0 0 1-2 2h-7.7l-4.3 3.3v-3.3h-1a2 2 0 0 1-2-2V6.8a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M12 14.4s-3.3-1.9-3.3-4.1a1.75 1.75 0 0 1 3.3-.85 1.75 1.75 0 0 1 3.3.85c0 2.2-3.3 4.1-3.3 4.1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  gifts: '<rect x="4" y="9" width="16" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 9h17M12 9v11M12 9c-1.5-3.8-6-4.5-6-1.8C6 9 12 9 12 9zm0 0c1.5-3.8 6-4.5 6-1.8C18 9 12 9 12 9z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  subs: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v3.6h-3.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 8.5v7M14 10c-.4-.7-1.1-1-2-1-1.1 0-2 .6-2 1.5s.9 1.3 2 1.5 2 .6 2 1.5-.9 1.5-2 1.5c-.9 0-1.6-.3-2-1" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
  // блоки «Гроші»
  budget: '<rect x="3.5" y="6" width="17" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 10h17M7 14.5h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 6V4.5M17 6V4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  flows: '<path d="M4.5 8v8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M6.5 10c6 0 6.5-4.5 13-4.5M6.5 12h13M6.5 14c6 0 6.5 4.5 13 4.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  purchases: '<path d="M5.5 8h13l-1 11.5h-11z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 10V7a3 3 0 0 1 6 0v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  utils: '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 7.5h8v3.5H8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M12.6 13.2 10.6 16h2.6l-1.9 2.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
  home: '<path d="M4 11.2 12 4.5l8 6.7M6.3 9.6V19.5h11.4V9.6M10 19.5v-5.2h4v5.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>',
  video: '<rect x="3" y="5" width="18" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.2 9.4v5.2l4.4-2.6z" fill="currentColor"/>',
  talks: '<path d="M4.5 6.5a2.5 2.5 0 0 1 2.5-2.5h10a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-6l-4 3.5V16a2.5 2.5 0 0 1-2.5-2.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M9 8.5v4M12 7.5v6M15 9v3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  study: '<path d="M2.8 9.2 12 5l9.2 4.2L12 13.4 2.8 9.2Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M6.6 11v4.6c1.4 1.6 3.3 2.4 5.4 2.4s4-.8 5.4-2.4V11M21.2 9.2v5.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  capital: '<path d="M4 20h16M5.5 20v-8M10 20v-8M14 20v-8M18.5 20v-8M3.5 12h17L12 5.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  ops: '<path d="M9 6.5h11M9 12h11M9 17.5h11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4.8" cy="6.5" r="1.15" fill="currentColor"/><circle cx="4.8" cy="12" r="1.15" fill="currentColor"/><circle cx="4.8" cy="17.5" r="1.15" fill="currentColor"/>',
  fun: '<path d="M4 8.5V6.5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2a2.5 2.5 0 0 0 0 5v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a2.5 2.5 0 0 0 0-5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14.5 6v2M14.5 10v2M14.5 14v2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`;
const fmtApptDay = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, day: 'numeric', month: 'short' });
const fmtDiaryDay = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
};

// Тварина: вік, вага, щеплення з pets (birth_date, data.weights, data.vaccinations)
function petAge(birth) {
  if (!birth) return null;
  const [by, bm, bd] = birth.split('-').map(Number);
  const [ty, tm, td] = todayKey().split('-').map(Number);
  let months = (ty - by) * 12 + (tm - bm) - (td < bd ? 1 : 0);
  const y = Math.floor(months / 12), m = months % 12;
  return { y, m, text: `${y} ${plural(y, 'рік', 'роки', 'років')}${m ? ` ${m} міс` : ''}`, short: `${y} р.${m ? ` ${m} міс` : ''}` };
}
function petWeight(p) {
  const w = [...(p?.data?.weights || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  return w[0] || null;
}
function petVacc(p) {
  const v = [...(p?.data?.vaccinations || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  const last = v[0];
  if (!last) return null;
  const dues = String(last.next_due || '').match(/\d{4}-\d{2}-\d{2}/g) || [];
  const due = dues[dues.length - 1] || null;
  const today = todayKey();
  const overdue = due && due < today;
  let months = 0;
  if (overdue) {
    const [dy, dm] = due.split('-').map(Number);
    const [ty, tm] = today.split('-').map(Number);
    months = (ty - dy) * 12 + (tm - dm);
  }
  const soon = due && !overdue && (dayDate(due) - dayDate(today)) / 86400000 <= 45;
  return { last, due, dueFrom: dues[0] || due, overdue, months, soon };
}
// «Лікарі» підключено, «Улюбленця» ні: тварина з прикладу, а не справжні записи
const petHealth = () => (sample('pet') && !sample('health') ? state.healthDemo : state.health);
const petOf = () => (petHealth()?.pets || [])[0] || null;
const shortDate = (key) => fmtRecDate.format(dayDate(key));

function knowData() {
  const notes = state.notes || [];
  const recipes = notes.filter((n) => n.kind === 'recipe');
  const meds = state.meds || [];
  const today = todayKey();
  const expired = meds.filter((m) => m.in_stock && m.expires_on && m.expires_on < today);
  const soon = meds.filter((m) => m.in_stock && m.expires_on && m.expires_on >= today && (dayDate(m.expires_on) - dayDate(today)) / 86400000 <= 60);
  const h = state.health;
  const mine = h ? (h.records || []).filter((r) => !r.pet_id) : [];
  const appt = h?.appointments?.find((a) => !a.pet_id);
  const lastLab = mine.find((r) => (r.labs || []).length);
  const flags = lastLab ? lastLab.labs.filter((l) => l.flag && l.flag !== 'normal') : [];
  const diary = state.diary || [];
  const pet = petOf();
  return { notes, recipes, meds, expired, soon, h, mine, appt, lastLab, flags, diary, pet };
}

function knowTiles(mini) {
  const k = knowData();
  const fresh = k.notes.filter((n) => n.status === 'new').length;
  const pending = k.diary.filter((e) => e.sync !== 'synced').length;
  const lastDiary = k.diary.find((e) => e.excerpt && !/^\[?Вміст скорочено/i.test(e.excerpt)) || k.diary[0];
  const pet = k.pet;
  const vacc = pet ? petVacc(pet) : null;
  const age = pet ? petAge(pet.birth_date) : null;
  const w = pet ? petWeight(pet) : null;
  const wait = '…';
  const ft = mealSum(mealsOf(todayKey()));
  const mn = state.money?.days?.length ? moneyNow() : null;
  const cs = state.car ? carStats() : null;

  if (mini) {
    const t = [
      { sec: 'diary', title: 'Щоденник', km: state.diary ? (lastDiary?.date ? `${dayShort(lastDiary.date)}` : 'порожньо') : wait },
      { sec: 'pet', title: pet?.name || 'Улюбленець', km: pet ? (vacc?.overdue ? 'щеплення!' : age?.short || '') : wait, bad: vacc?.overdue },
      { sec: 'food', title: 'Їжа', km: state.meals ? (ft.n ? `${num(ft.kcal)} ккал` : 'не записано') : wait },
      { sec: 'money', title: 'Витрати', km: state.money ? (mn ? `${(mn.month / 1000).toFixed(1).replace('.', ',')} тис ₴` : 'немає даних') : wait },
      { sec: 'car', title: 'Машина', km: state.car ? (cs?.odo ? `${num(cs.odo.odometer)} км` : 'журнал') : wait },
      { sec: 'notes', title: 'Нотатки', km: state.notes ? (fresh ? `${fresh} нових` : `${k.notes.length}`) : wait },
      { sec: 'recipes', title: 'Рецепти', km: state.notes ? `${k.recipes.length}` : wait },
      { sec: 'meds', title: 'Аптечка', km: state.meds ? (k.expired.length ? `${k.expired.length} прострочено` : `${k.meds.filter((m) => m.in_stock).length} удома`) : wait, bad: k.expired.length > 0 },
      { sec: 'health', title: 'Лікарі', km: k.appt ? fmtApptDay.format(new Date(k.appt.starts_at)) : k.h ? `${k.mine.length} док.` : wait },
    ];
    // непідключений розділ: на плитці не число з прикладу, а позначка
    for (const x of t) if (sample(x.sec)) Object.assign(x, { km: 'не підключено', bad: false, title: x.sec === 'pet' ? SECTION_TITLES.pet : x.title });
    return t.map((x) => `<button type="button" class="kcard hue-${x.sec}" data-sec="${x.sec}"><span class="kic">${icon(x.sec)}</span><span class="kt">${esc(x.title)}</span><span class="km${x.bad ? ' bad' : ''}">${esc(x.km)}</span></button>`).join('');
  }

  return '';
}
function renderKnow() {
  // На телефоні лише навігація: ті самі розділи і в тому самому порядку, що в меню на десктопі
  $('view-know').innerHTML = SIDE_GROUPS.map(([, t, secs]) => `<h3 class="kgh">${t}</h3><div class="klist">${secs.map((s) => `<button type="button" class="kli hue-${s}${sample(s) ? ' is-sample' : ''}" data-sec="${s}">${icon(s)}<span>${sideLabel(s)}${sampleTag(s)}</span></button>`).join('')}</div>`).join('');
}
function renderKnowAll() {
  if ($('know-mini')) $('know-mini').innerHTML = knowTiles(true);
  if (state.tab === 'know' && !state.section) renderKnow();
}
document.addEventListener('click', (e) => {
  if (e.target.closest('details.mgroup')) return; // розгортання прийому їжі не відкриває розділ
  const b = e.target.closest('[data-sec]');
  if (b?.dataset.fday) state.foodDay = b.dataset.fday === todayKey() ? null : b.dataset.fday; // картка «Їжа» на «Дні» відкриває той самий день
  if (b) openSection(b.dataset.sec);
});

// ---------- щоденник ----------
// Щоденник живе в public.diary. Поле sync (pending, failed) лишене для того, хто сам допише перенесення в інший сервіс
// (наприклад Notion): тоді запис позначено, поки він туди не дійшов. Без такого перенесення sync завжди 'synced'.
const DRAFT_KEY = 'life.diary.draft';
async function loadDiary() {
  if (state.diaryLoading) return;
  state.diaryLoading = true;
  try {
    const { data, error } = await sb.rpc('diary_list');
    if (error) throw error;
    state.diary = data || [];
    state.diaryAt = new Date().toISOString();
    try { localStorage.setItem(DIARY_CACHE, JSON.stringify({ diary: state.diary, at: state.diaryAt })); } catch { /* */ }
  } catch (err) {
    if (!state.diary && $('diary-list')) $('diary-list').innerHTML = `<p class="empty">Не вдалось завантажити щоденник: ${esc(err.message || err)}</p>`;
  } finally {
    state.diaryLoading = false;
  }
  if (state.diary) renderDiaryList();
  renderKnowAll();
}

// Markdown запису в безпечний HTML: заголовки, списки, цитати, жирний, курсив, посилання
function mdHtml(md) {
  const src = String(md || '').replace(/\r/g, '').replace(/<\/?[a-z][^>]*>/gi, '');
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])\*(?!\s)([^*]+?)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const out = [];
  let para = [], list = null;
  const flush = () => {
    if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; }
    if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; }
  };
  for (const raw of src.split('\n')) {
    const line = raw.replace(/\t/g, '  ');
    const t = line.trim();
    let m;
    if (!t) { flush(); continue; }
    if ((m = t.match(/^#{1,6}\s+(.*)$/))) { flush(); out.push(`<h4>${inline(m[1])}</h4>`); continue; }
    if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); out.push('<hr>'); continue; }
    if ((m = t.match(/^>\s?(.*)$/))) { flush(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue; }
    if ((m = t.match(/^(?:[-*•]|\[[ x]\])\s+(.*)$/i)) || (m = t.match(/^\d+[.)]\s+(.*)$/))) {
      const tag = /^\d/.test(t) ? 'ol' : 'ul';
      if (para.length) { const l = list; list = null; flush(); list = l; }
      if (!list || list.tag !== tag) { flush(); list = { tag, items: [] }; }
      list.items.push(m[1].replace(/^\[[ x]\]\s+/i, ''));
      continue;
    }
    if (list) flush();
    para.push(t);
  }
  flush();
  return out.join('');
}

function renderDiary() {
  const v = $('view-diary');
  if (!$('diary-list')) {
    let draft = { t: '', b: '' };
    if (!DEMO) try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null') || draft; } catch { /* */ }
    v.innerHTML = `<section class="card composer">
        <h2 class="hue-diary">Новий запис · ${esc(fmtDiaryDay.format(dayDate(todayKey())))}</h2>
        <input id="dc-title" type="text" placeholder="Заголовок, можна без нього" maxlength="200" value="${esc(draft.t)}">
        <textarea id="dc-body" placeholder="Що сьогодні було? На iPhone натисни мікрофон на клавіатурі й надиктуй.">${esc(draft.b)}</textarea>
        <div class="row"><span class="hint" id="dc-msg">Збережеться одразу.</span><button type="button" class="btn" id="dc-save">Зберегти</button></div>
      </section>
      <div class="dstats" id="diary-stats"></div>
      <label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <input id="df-q" type="search" placeholder="Пошук у щоденнику" autocomplete="off"></label>
      <div id="diary-list" class="notes-list"></div>`;
    const keep = () => { if (DEMO) return; try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ t: $('dc-title').value, b: $('dc-body').value })); } catch { /* */ } };
    $('dc-title').addEventListener('input', keep);
    $('dc-body').addEventListener('input', keep);
    $('dc-save').addEventListener('click', saveDiary);
    $('df-q').addEventListener('input', (e) => { state.df.q = e.target.value; renderDiaryList(); });
  }
  renderDiaryList();
}
function renderDiaryList() {
  if (!$('diary-list')) return;
  const all = state.diary;
  if (!all) { $('diary-list').innerHTML = SKEL; return; }
  const words = all.reduce((a, e) => a + (e.words || 0), 0);
  const years = new Set(all.map((e) => String(e.date || '').slice(0, 4)).filter(Boolean));
  $('diary-stats').innerHTML = `<div><b>${all.length}</b><span>${plural(all.length, 'запис', 'записи', 'записів')}</span></div>
    <div><b>${years.size}</b><span>${plural(years.size, 'рік', 'роки', 'років')}</span></div>
    <div><b>${words >= 10000 ? `${Math.round(words / 1000)} тис.` : num(words)}</b><span>слів</span></div>`;
  const q = state.df.q.trim().toLowerCase();
  const list = q ? all.filter((e) => `${e.title || ''} ${e.excerpt || ''} ${(e.tags || []).join(' ')}`.toLowerCase().includes(q)) : all;
  let year = '';
  const html = [];
  const perYear = {};
  for (const e of list) { const y = String(e.date || '').slice(0, 4) || 'без дати'; perYear[y] = (perYear[y] || 0) + 1; }
  for (const e of list) {
    const y = String(e.date || '').slice(0, 4) || 'без дати';
    if (y !== year) { year = y; html.push(`<h3 class="dyear">${esc(y)}<span>${perYear[y]} ${plural(perYear[y], 'запис', 'записи', 'записів')}</span></h3>`); }
    const d = e.date ? dayDate(e.date) : null;
    const cut = /^\[?Вміст скорочено/i.test(e.excerpt || '');
    html.push(`<button type="button" class="dentry" data-diary="${e.id}">
      <span class="ddate">${d ? `<b>${d.getUTCDate()}</b><span>${esc(new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', month: 'short' }).format(d))}</span>` : '<b>·</b>'}</span>
      <span><p class="dt">${esc(e.title || (e.excerpt || '').slice(0, 60) || 'Без назви')}</p>
      ${e.excerpt && e.title ? `<p class="dx">${esc(e.excerpt)}</p>` : ''}
      <span class="dm">${e.words ? `<span>${num(e.words)} ${plural(e.words, 'слово', 'слова', 'слів')}</span>` : ''}${cut ? '<span class="kpill warn">скорочено</span>' : ''}${e.sync === 'pending' ? '<span class="kpill warn">чекає перенесення</span>' : e.sync === 'failed' ? '<span class="kpill bad">не перенеслось</span>' : ''}${e.mood ? `<span class="tag">${esc(e.mood)}</span>` : ''}${(e.tags || []).slice(0, 3).map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</span></span>
    </button>`);
  }
  $('diary-list').innerHTML = html.join('') || `<p class="empty">${q ? 'Нічого не знайшов.' : 'Записів ще немає.'}</p>`;
  $('diary-list').querySelectorAll('[data-diary]').forEach((b) => b.addEventListener('click', () => openDiary(Number(b.dataset.diary))));
}
async function saveDiary() {
  const title = $('dc-title').value.trim();
  const body = $('dc-body').value.trim();
  const msg = $('dc-msg');
  if (!body) { msg.textContent = 'Порожній запис не зберігаю.'; return; }
  $('dc-save').disabled = true;
  msg.textContent = 'Зберігаю…';
  try {
    if (MOCK) {
      state.diary.unshift({ id: Date.now(), date: todayKey(), title, excerpt: body.slice(0, 280), words: body.split(/\s+/).length, origin: 'life', sync: 'synced', body });
    } else {
      const { error } = await sb.rpc('diary_add', { p_title: title || null, p_body: body });
      if (error) throw error;
      await loadDiary();
    }
    $('dc-title').value = '';
    $('dc-body').value = '';
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* */ }
    msg.textContent = 'Збережено.';
    renderDiaryList();
    renderKnowAll();
  } catch (err) {
    msg.textContent = `Не вдалось: ${err.message || err}. Текст лишився в полі.`;
  } finally {
    $('dc-save').disabled = false;
  }
}
async function openDiary(id) {
  const e = (state.diary || []).find((x) => x.id === id);
  if (!e) return;
  const dlg = $('note-sheet');
  dlg.dataset.id = `d${id}`;
  const head = [e.date ? fmtDiaryDay.format(dayDate(e.date)) : '', e.date ? weekday(e.date) : ''].filter(Boolean).join(', ');
  dlg.innerHTML = `<div class="sheet-in hue-diary">
    <div class="sheet-bar"><span class="nmeta">${esc(head)}</span><button type="button" class="close-btn" id="sheet-close" aria-label="Закрити">×</button></div>
    <h2>${esc(e.title || 'Без назви')}</h2>
    <div class="prose" id="diary-body">${e.body ? mdHtml(e.body) : `<p class="muted">${esc(e.excerpt || '')}…</p>`}</div>
    ${e.sync === 'pending' ? `<p class="muted small">Цей запис ще не перенесено в зовнішній сервіс.</p>` : ''}
    ${hasSafeUrl(e.url) ? `<div class="sec src"><div class="nactions"><a class="btn-sm" href="${esc(safeUrl(e.url))}" target="_blank" rel="noopener noreferrer">Відкрити джерело ↗</a></div></div>` : ''}
  </div>`;
  $('sheet-close').addEventListener('click', () => dlg.close());
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  if (e.body || MOCK) return;
  const { data } = await sb.rpc('diary_get', { p_id: id });
  if (!data || !dlg.open || dlg.dataset.id !== `d${id}`) return;
  e.body = data.body;
  $('diary-body').innerHTML = mdHtml(data.body) || '<p class="muted">Порожній запис.</p>';
}

// ---------- лікарі ----------
const REC_KINDS = { visit: 'візит', lab: 'аналізи', imaging: 'дослідження', diagnostic: 'діагностика', procedure: 'процедура', surgery: 'операція', vaccination: 'щеплення', certificate: 'довідка' };
const fmtRecDate = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const fmtApptFull = new Intl.DateTimeFormat('uk-UA', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function apptsHtml(appts, empty) {
  // «наступні» = ще попереду (з запасом 3 год на сам візит), минулі заплановані сюди не потрапляють
  const soon = Date.now() - 3 * 3600000;
  appts = appts.filter((a) => a.status !== 'cancelled' && a.status !== 'done' && new Date(a.starts_at).getTime() >= soon);
  return `<section class="card"><h2>Наступні записи</h2>${appts.length
    ? appts.map((a) => `<div class="appt"><div class="t">${esc(fmtApptFull.format(new Date(a.starts_at)))}</div><div>${esc([a.specialty, a.doctor].filter(Boolean).join(', '))}</div><div class="muted small">${esc([a.clinic, a.reason].filter(Boolean).join(' · '))}</div></div>`).join('')
    : `<p class="empty">${empty}</p>`}</section>`;
}
function historyHtml(recs) {
  let year = '';
  const list = [];
  for (const r of recs) {
    const y = String(r.date || '').slice(0, 4);
    if (y !== year) { year = y; list.push(`<h3 class="year">${esc(y)}</h3>`); }
    const bad = (r.labs || []).filter((l) => l.flag && l.flag !== 'normal');
    const rx = (r.prescriptions || []).map((x) => [x.name, x.dosage, x.duration].filter(Boolean).join(', '));
    const more = r.complaints || r.findings || r.recommendations || (r.labs || []).length;
    list.push(`<article class="hcard">
      <div class="nmeta">${esc([fmtRecDate.format(dayDate(r.date)), REC_KINDS[r.kind] || r.kind, r.specialty].filter(Boolean).join(' · '))}</div>
      <h3 class="ntitle">${esc(r.title)}</h3>
      ${r.summary ? `<p class="ngist">${esc(r.summary)}</p>` : ''}
      ${r.diagnosis ? `<p class="hline${r.diagnosis.length > 180 ? ' hclamp' : ''}"><b>Діагноз</b> ${esc(r.diagnosis)}</p>` : ''}
      ${rx.length ? `<p class="hline"><b>Призначення</b> ${rx.map(esc).join('; ')}</p>` : ''}
      ${r.follow_up ? `<p class="hline"><b>Далі</b> ${esc(r.follow_up)}</p>` : ''}
      ${bad.length ? `<div class="nchips">${bad.slice(0, 6).map((l) => `<span class="mbadge ${l.flag === 'high' || l.flag === 'abnormal' ? 'bad' : 'warn'}">${esc(l.test)} ${esc(l.value || '')}${l.flag === 'high' ? ' ↑' : l.flag === 'low' ? ' ↓' : ''}</span>`).join('')}</div>` : ''}
      ${more || (r.diagnosis || '').length > 180 ? `<details class="hmore"><summary>Детальніше</summary>
        ${(r.diagnosis || '').length > 180 ? `<p class="hline"><b>Діагноз повністю</b> ${esc(r.diagnosis)}</p>` : ''}
        ${r.complaints ? `<p class="hline"><b>Скарги</b> ${esc(r.complaints)}</p>` : ''}
        ${r.findings ? `<p class="hline"><b>Огляд, висновок</b> ${esc(r.findings)}</p>` : ''}
        ${r.recommendations ? `<p class="hline"><b>Рекомендації</b> ${esc(r.recommendations)}</p>` : ''}
        ${(r.labs || []).length ? `<div class="tbl-wrap"><table><thead><tr><th>Показник</th><th>Значення</th><th>Норма</th></tr></thead><tbody>${r.labs.map((l) => `<tr class="${l.flag && l.flag !== 'normal' ? 'flag' : ''}"><td>${esc(l.test)}</td><td>${esc([l.value, l.units].filter(Boolean).join(' '))}</td><td>${esc(l.ref || '')}</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${[r.clinic, r.doctor].filter(Boolean).length ? `<p class="muted small">${esc([r.clinic, r.doctor].filter(Boolean).join(' · '))}</p>` : ''}
      </details>` : ''}
    </article>`);
  }
  return `<section class="hist"><h2 class="sec-h">Історія · ${recs.length}</h2>${list.join('') || '<p class="empty">Записів ще немає.</p>'}</section>`;
}
// v37: зверху кожного розділу наочний підсумок
// з числами й графіками, далі як раніше списки. Кольори видів записів з перевіреної палітри --k1..--k8.
const REC_COLORS = { visit: 'var(--k1)', lab: 'var(--k3)', imaging: 'var(--k7)', diagnostic: 'var(--k4)', procedure: 'var(--k2)', surgery: 'var(--k8)', vaccination: 'var(--k6)', certificate: 'var(--k0)' };
function ovStats(items) {
  return `<div class="ovs">${items.filter(Boolean).map(([v, l, cls]) => `<div class="${cls || ''}"><b>${v}</b><span>${l}</span></div>`).join('')}</div>`;
}
// Стовпчики по роках, кожен стос за видом: rows = [{y, kind}]
function yearBars(rows, colors, labels) {
  if (!rows.length) return '';
  const ys = rows.map((r) => +r.y).filter(Boolean);
  const y0 = Math.min(...ys), y1 = Math.max(+todayKey().slice(0, 4), ...ys);
  const years = [];
  for (let y = y0; y <= y1; y++) years.push(y);
  const by = new Map(years.map((y) => [y, {}]));
  for (const r of rows) { const m = by.get(+r.y); if (m) m[r.kind] = (m[r.kind] || 0) + 1; }
  const max = Math.max(1, ...years.map((y) => Object.values(by.get(y)).reduce((a, b) => a + b, 0)));
  const order = Object.keys(colors);
  const cols = years.map((y) => {
    const m = by.get(y), tot = Object.values(m).reduce((a, b) => a + b, 0);
    const tip = order.filter((k) => m[k]).map((k) => `${labels[k] || k} ${m[k]}`).join(', ');
    return `<div class="yb" title="${y}: ${tot}${tip ? ` (${esc(tip)})` : ''}"><span class="yn">${tot || ''}</span><div class="ys" style="height:${((tot / max) * 100).toFixed(1)}%">${order.filter((k) => m[k]).map((k) => `<i style="flex:${m[k]};background:${colors[k]}"></i>`).join('')}</div><span class="yl">${y1 - y0 > 7 ? `’${String(y).slice(2)}` : y}</span></div>`;
  }).join('');
  const used = order.filter((k) => rows.some((r) => r.kind === k));
  return `<div class="ybars">${cols}</div><div class="olegend">${used.map((k) => `<span><i style="background:${colors[k]}"></i>${esc(labels[k] || k)}</span>`).join('')}</div>`;
}
const ddmmyy = (k) => `${k.slice(8, 10)}.${k.slice(5, 7)}.${k.slice(2, 4)}`;
// Значення з тексту аналізу: «5,1», «<0.5», «101» → число
const labNum = (v) => { const m = String(v ?? '').replace(',', '.').match(/-?\d+(\.\d+)?/); return m ? +m[0] : null; };
function refRange(ref) {
  const t = String(ref || '').replace(/,/g, '.');
  let m = t.match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/);
  if (m) return [+m[1], +m[2]];
  m = t.match(/(?:до|<|≤)\s*(\d+(?:\.\d+)?)/);
  if (m) return [null, +m[1]];
  m = t.match(/(?:від|>|≥)\s*(\d+(?:\.\d+)?)/);
  return m ? [+m[1], null] : null;
}
// Міні-графік показника: точки за датами, смуга норми, остання точка підписана
function labSpark(pts, ref) {
  const W = 180, H = 46, pad = 4;
  const vals = pts.map((p) => p.v).concat(ref ? ref.filter((x) => x != null) : []);
  let mn = Math.min(...vals), mx = Math.max(...vals);
  if (mx === mn) { mx += 1; mn -= 1; }
  const t0 = dayDate(pts[0].d).getTime(), t1 = dayDate(pts[pts.length - 1].d).getTime(), span = t1 - t0 || 1;
  const X = (d) => pad + ((dayDate(d).getTime() - t0) / span) * (W - pad * 2), Y = (v) => H - pad - ((v - mn) / (mx - mn)) * (H - pad * 2);
  const band = ref ? `<rect class="nb" x="0" width="${W}" y="${Y(ref[1] ?? mx).toFixed(1)}" height="${Math.max(0, Y(ref[0] ?? mn) - Y(ref[1] ?? mx)).toFixed(1)}"/>` : '';
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.d).toFixed(1)} ${Y(p.v).toFixed(1)}`).join(' ');
  return `<svg class="lspark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${band}<path class="l" d="${line}" vector-effect="non-scaling-stroke"/>${pts.map((p) => `<circle class="${p.bad ? 'bad' : ''}" cx="${X(p.d).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="3"/>`).join('')}</svg>`;
}
// Показники, що повторювались: спершу ті, що бували поза нормою
function labTrends(recs, limit = 6) {
  const by = new Map();
  for (const r of [...recs].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    for (const l of r.labs || []) {
      const v = labNum(l.value);
      if (v == null) continue;
      const k = l.test.trim();
      if (!by.has(k)) by.set(k, []);
      by.get(k).push({ d: r.date, v, raw: l.value, units: l.units, ref: l.ref, flag: l.flag, bad: l.flag && l.flag !== 'normal' });
    }
  }
  const list = [...by.entries()].filter(([, pts]) => pts.length >= 2 && new Set(pts.map((p) => p.d)).size >= 2)
    .map(([test, pts]) => ({ test, pts, bad: pts.some((p) => p.bad), lastBad: pts[pts.length - 1].bad }))
    .sort((a, b) => b.lastBad - a.lastBad || b.bad - a.bad || b.pts.length - a.pts.length);
  if (!list.length) return '';
  return `<div class="ltrends">${list.slice(0, limit).map((t) => {
    const last = t.pts[t.pts.length - 1], ref = refRange(last.ref);
    const arrow = last.flag === 'high' ? ' ↑' : last.flag === 'low' ? ' ↓' : '';
    return `<div class="ltr${t.lastBad ? ' bad' : ''}"><div class="lth"><b>${esc(t.test)}</b><span>${esc(String(last.raw))}${last.units ? ` ${esc(last.units)}` : ''}${arrow}</span></div>
      ${labSpark(t.pts, ref)}
      <div class="ltf"><span>${esc(ddmmyy(t.pts[0].d))}</span><span>${t.pts.length} ${plural(t.pts.length, 'раз', 'рази', 'разів')}${last.ref ? ` · норма ${esc(last.ref)}` : ''}</span><span>${esc(ddmmyy(last.d))}</span></div></div>`;
  }).join('')}</div>`;
}
function kindChips(recs, cur) {
  const n = {};
  for (const r of recs) n[r.kind] = (n[r.kind] || 0) + 1;
  return `<div class="chips-scroll hk" role="group" aria-label="Вид запису"><button type="button" class="fchip${cur ? '' : ' on'}" data-hk="">Усі<span class="n">${recs.length}</span></button>${Object.keys(REC_COLORS).filter((k) => n[k]).map((k) => `<button type="button" class="fchip${cur === k ? ' on' : ''}" data-hk="${k}"><i class="dot" style="background:${REC_COLORS[k]}"></i>${esc(REC_KINDS[k])}<span class="n">${n[k]}</span></button>`).join('')}</div>`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-hk]');
  if (!b) return;
  state.hk = b.dataset.hk;
  if (state.section === 'pet') renderPet(); else renderHealth();
});

function renderHealth() {
  const v = $('view-health');
  const h = state.health;
  if (!h) { v.innerHTML = SKEL; return; }
  const recs = (h.records || []).filter((r) => !r.pet_id);
  const appts = (h.appointments || []).filter((a) => !a.pet_id);
  const years = recs.map((r) => String(r.date).slice(0, 4)).filter(Boolean).sort();
  const lastVisit = recs.find((r) => r.kind === 'visit');
  const labs = recs.filter((r) => r.kind === 'lab');
  // поза нормою: остання здача кожного показника
  const lastOf = new Map();
  for (const r of [...recs].sort((a, b) => (a.date < b.date ? -1 : 1))) for (const l of r.labs || []) lastOf.set(l.test.trim(), l);
  const badNow = [...lastOf.values()].filter((l) => l.flag && l.flag !== 'normal').length;
  const spec = {};
  for (const r of recs) if (r.kind === 'visit' && r.specialty) spec[r.specialty] = (spec[r.specialty] || 0) + 1;
  const specs = Object.entries(spec).sort((a, b) => b[1] - a[1]);
  const trends = labTrends(recs);
  const shown = state.hk ? recs.filter((r) => r.kind === state.hk) : recs;
  v.innerHTML = `<div class="hue-health" style="display:contents">
    <section class="card ov ov-health"><h2>Здоров'я в документах</h2>
      ${ovStats([
        [num(recs.length), years.length ? `документів за ${years[0]}–${years[years.length - 1]}` : 'документів'],
        [num(recs.filter((r) => r.kind === 'visit').length), 'візитів до лікарів'],
        [num(labs.length), 'аналізів'],
        [badNow ? num(badNow) : '0', 'показників поза нормою за останнім аналізом', badNow ? 'bad' : 'ok'],
      ])}
      <div class="ov-split"><div><h4 class="ovh">Документи по роках</h4>${yearBars(recs.map((r) => ({ y: String(r.date).slice(0, 4), kind: r.kind })), REC_COLORS, REC_KINDS)}</div>
      ${specs.length ? `<div><h4 class="ovh">До кого ходив</h4><div class="spec">${specs.slice(0, 8).map(([k, n]) => `<span><b>${n}</b>${esc(k)}</span>`).join('')}</div>${lastVisit ? `<p class="muted small ovfoot">Останній візит ${esc(shortDate(lastVisit.date))}: ${esc(lastVisit.specialty || lastVisit.title)}</p>` : ''}</div>` : ''}</div>
    </section>
    ${apptsHtml(appts, 'Записів немає. Записався до лікаря: скажи Claude в чаті, коли і до кого, і він з\'явиться тут.')}
    ${trends ? `<section class="card ov"><h2>Аналізи в динаміці</h2><p class="muted small ovsub">Показники, які здавав хоча б двічі. Зелена смуга це норма, червоні точки поза нею.</p>${trends}</section>` : ''}
    ${kindChips(recs, state.hk)}
    ${historyHtml(shown)}
    <p class="muted small med-note">Це твій архів документів, а не порада лікаря. Нові висновки й аналізи додає Claude, коли скажеш. Записи улюбленець в її розділі.</p></div>`;
}

// ---------- улюбленець ----------
// Стрічка життя: від народження до сьогодні, крапки = записи ветеринара за видом, щеплення, операції
function petTimeline(p, recs) {
  if (!p.birth_date) return '';
  const t0 = dayDate(p.birth_date).getTime(), t1 = Date.now(), span = t1 - t0 || 1;
  const X = (d) => (((dayDate(d).getTime() - t0) / span) * 100).toFixed(2);
  const y0 = +p.birth_date.slice(0, 4), y1 = +todayKey().slice(0, 4);
  let ticks = '';
  for (let y = y0 + 1; y <= y1; y++) ticks += `<span class="tk" style="left:${X(`${y}-01-01`)}%">${y}</span>`;
  const dots = recs.map((r) => `<i class="td" style="left:${X(r.date)}%;background:${REC_COLORS[r.kind] || 'var(--k0)'}" title="${esc(shortDate(r.date))}: ${esc(r.title)}"></i>`).join('');
  const vacc = (p.data?.vaccinations || []).filter((x) => !recs.some((r) => r.date === x.date)).map((x) => `<i class="td" style="left:${X(x.date)}%;background:${REC_COLORS.vaccination}" title="${esc(shortDate(x.date))}: щеплення"></i>`).join('');
  return `<div class="ptl"><div class="ptl-line"><span class="pb" title="Народилась ${esc(shortDate(p.birth_date))}"></span>${ticks}${dots}${vacc}<span class="pn" title="Сьогодні"></span></div></div>`;
}
function weightChart(weights) {
  const w = [...weights].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (w.length < 2) return '';
  const W = 640, H = 180, padL = 40, padR = 24, padT = 26, padB = 28;
  const vs = w.map((x) => +x.kg);
  const mn = Math.floor((Math.min(...vs) - 0.2) * 10) / 10, mx = Math.ceil((Math.max(...vs) + 0.2) * 10) / 10;
  const t0 = dayDate(w[0].date).getTime(), t1 = dayDate(w[w.length - 1].date).getTime(), span = t1 - t0 || 1;
  const X = (d) => padL + ((dayDate(d).getTime() - t0) / span) * (W - padL - padR), Y = (v) => padT + (1 - (v - mn) / (mx - mn)) * (H - padT - padB);
  const line = w.map((x, i) => `${i ? 'L' : 'M'}${X(x.date).toFixed(1)} ${Y(+x.kg).toFixed(1)}`).join(' ');
  const kg = (v) => String(v).replace('.', ',');
  // підписи лише там, де вони не налазять один на одного (останній завжди)
  let lastX = -1e9;
  const keep = new Set();
  for (let i = w.length - 1; i >= 0; i--) { const x = X(w[i].date); if (i === w.length - 1 || lastX - x > 64) { keep.add(i); lastX = x; } }
  const anchor = (i) => (X(w[i].date) < padL + 30 ? 'start' : X(w[i].date) > W - padR - 30 ? 'end' : 'middle');
  return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Вага по датах">
    <line class="g" x1="${padL}" x2="${W - padR}" y1="${Y(mx)}" y2="${Y(mx)}"/><line class="g" x1="${padL}" x2="${W - padR}" y1="${Y(mn)}" y2="${Y(mn)}"/>
    <text x="${padL - 8}" y="${Y(mx) + 4}" text-anchor="end">${kg(mx)}</text><text x="${padL - 8}" y="${Y(mn) + 4}" text-anchor="end">${kg(mn)}</text>
    <path class="l" d="${line}"/>
    ${w.map((x, i) => `<circle cx="${X(x.date).toFixed(1)}" cy="${Y(+x.kg).toFixed(1)}" r="4"><title>${esc(shortDate(x.date))}: ${kg(x.kg)} кг</title></circle>${keep.has(i) ? `<text class="v" x="${X(x.date).toFixed(1)}" y="${(Y(+x.kg) - 10).toFixed(1)}" text-anchor="${anchor(i)}">${kg(x.kg)}</text><text class="d" x="${X(x.date).toFixed(1)}" y="${H - 8}" text-anchor="${anchor(i)}">${esc(ddmmyy(x.date))}</text>` : ''}`).join('')}
  </svg>`;
}
// «Що відстежувати» одним абзацом читати важко: ділимо на речення, частину до двокрапки виділяємо
function factList(text) {
  const parts = String(text).split(/(?<=[.;])\s+(?=[А-ЯІЇЄҐA-Z])/).map((x) => x.trim()).filter(Boolean);
  return `<ul class="facts">${parts.map((x) => {
    const m = x.match(/^([^:]{3,40}):\s*(.+)$/);
    return `<li>${m ? `<b>${esc(m[1])}</b> ${esc(m[2])}` : esc(x)}</li>`;
  }).join('')}</ul>`;
}
// Корм: баночки на день без щоденного трекінгу. Відомі замовлення (чек, лист) рахуються поштучно,
// решта покупок вологого корму в тих самих магазинах оцінюється за ціною баночки з найближчого відомого чека.
// Споживання = баночки всіх замовлень, крім останнього, поділені на дні від першого до останнього (за останні 12 міс.).
function petFoodModel() {
  const f = state.petfood;
  if (!f) return null;
  const sum = (xs, k) => xs.reduce((s, i) => s + (Number(i[k]) || 0), 0);
  // кожне замовлення зі складом: вологий поштучно (для «скільки їсть»), сухий, ласощі й решта окремо (для «скільки коштує»)
  const known = (f.buys || []).map((b) => {
    const it = b.items || [];
    const wet = it.filter((i) => i.kind === 'wet'), dry = it.filter((i) => i.kind === 'dry');
    const units = sum(wet, 'qty');
    const wetUah = sum(wet, 'price');
    return {
      day: b.day, store: b.store, tx: b.tx_id, items: it, exact: true, units,
      grams: wet.reduce((s, i) => s + (i.qty || 0) * (i.unit_g || 85), 0),
      dryG: dry.reduce((s, i) => s + (i.qty || 1) * (i.unit_g || 0), 0),
      wet: wetUah, dry: sum(dry, 'price'), treat: sum(it.filter((i) => i.kind === 'treat'), 'price'), other: sum(it.filter((i) => i.kind === 'other'), 'price'),
      uah: Number(b.total_uah) || sum(it, 'price'), unit: units ? wetUah / units : null,
    };
  });
  const ktx = new Set(known.map((b) => b.tx).filter(Boolean));
  // магазини, звідки є чеки: їхні банківські списання вже враховані в замовленнях
  const kst = [...new Set(known.map((b) => String(b.store || '').trim().toLowerCase()).filter((x) => x.length >= 3))];
  const fromKnown = (m) => { const x = String(m || '').toLowerCase(); return kst.some((st) => x.includes(st)); };
  // корм з банку без складу (інші магазини): у витрати йде, у «скільки їсть» ні
  const extra = (f.spend || []).filter((t) => !ktx.has(t.id) && !fromKnown(t.merchant) && t.category === 'e:pets/pet-food')
    .map((t) => ({ day: t.day, store: t.merchant, uah: Number(t.uah) || 0 }));
  const meals = known.filter((b) => b.units).sort((a, b) => (a.day < b.day ? -1 : 1));
  const today = todayKey();
  const from = new Date(dayDate(today) - 365 * 864e5).toISOString().slice(0, 10);
  const win = meals.filter((b) => b.day >= from);
  const last = meals.at(-1);
  let perDay = null, gPerDay = null, span = 0;
  if (win.length >= 2) {
    span = Math.round((dayDate(win.at(-1).day) - dayDate(win[0].day)) / 864e5);
    const eaten = win.slice(0, -1);
    perDay = span ? eaten.reduce((s, b) => s + b.units, 0) / span : null;
    gPerDay = span ? eaten.reduce((s, b) => s + b.grams, 0) / span : null;
  }
  const years = {};
  const Y = (d) => (years[d.slice(0, 4)] ||= { wet: 0, dry: 0, treat: 0, other: 0, shops: 0 });
  for (const b of known) { const y = Y(b.day); y.wet += b.wet; y.dry += b.dry; y.treat += b.treat; y.other += b.other; }
  for (const t of extra) Y(t.day).shops += t.uah;
  const food = (y) => y.wet + y.dry + y.treat + y.shops;
  const yearFood = known.filter((b) => b.day >= from).reduce((s, b) => s + b.wet + b.dry + b.treat, 0) + extra.filter((t) => t.day >= from).reduce((s, t) => s + t.uah, 0);
  const since = last ? Math.round((dayDate(today) - dayDate(last.day)) / 864e5) : 0;
  const left = last && perDay ? Math.max(0, last.units - perDay * since) : null;
  const runOut = left != null && perDay ? new Date(dayDate(today).getTime() + (left / perDay) * 864e5).toISOString().slice(0, 10) : null;
  return { known, meals, extra, win, last, perDay, gPerDay, span, years, food, yearFood, since, left, runOut, unit: last?.unit };
}
function petFoodCard(p) {
  const m = petFoodModel();
  if (!m || !m.known.length) return '';
  const dm = (k) => `${k.slice(8, 10)}.${k.slice(5, 7)}${k.slice(0, 4) === todayKey().slice(0, 4) ? '' : '.' + k.slice(2, 4)}`;
  const d1 = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const r0 = (v) => (v ? num(Math.round(v)) : '–');
  const head = m.perDay ? `<div class="fd-big"><b>${d1(m.perDay)}</b><span>${plural(Math.round(m.perDay * 10) / 10 === 1 ? 1 : 2, 'баночка', 'баночки', 'баночки')} вологого на день</span></div>
    <div class="fd-row"><div><b>~${num(Math.round(m.perDay * 30.4))}</b><span>на місяць</span></div><div><b>~${num(Math.round(m.gPerDay))} г</b><span>вологого на день</span></div><div><b>~${num(Math.round(m.unit || 0))} ₴</b><span>за баночку зараз</span></div><div><b>~${num(Math.round(m.yearFood / 12))} ₴</b><span>корм на місяць за рік</span></div></div>` : '<p class="muted small">Щоб порахувати, скільки вона їсть, треба ще одне замовлення зі складом.</p>';
  const stock = m.left != null ? `<p class="fd-stock">Останнє замовлення ${esc(dm(m.last.day))}: ${m.last.units} шт. Зараз лишилось приблизно <b>${Math.round(m.left)}</b>${m.runOut ? `, вистачить до ~<b>${esc(dm(m.runOut))}</b>` : ''}.</p>` : '';
  const ys = Object.keys(m.years).sort().reverse();
  const table = `<div class="fd-years"><div class="fd-yh"><span>Рік</span><span>Вологий</span><span>Сухий</span><span>Ласощі</span><span>Корм</span><span>Інше</span></div>
    ${ys.map((y) => { const v = m.years[y]; return `<div><span>${y}</span><span>${r0(v.wet)}</span><span>${r0(v.dry)}${v.shops ? `<small>+${num(Math.round(v.shops))}</small>` : ''}</span><span>${r0(v.treat)}</span><b>${r0(m.food(v))}</b><span class="muted">${r0(v.other)}</span></div>`; }).join('')}</div>`;
  const rows = [...m.known].sort((a, b) => (a.day < b.day ? 1 : -1)).map((b) => `<div class="fd-buy"><span>${esc(dm(b.day))}</span><span>${b.units ? `${b.units} шт.` : ''}${b.dryG ? `${b.units ? ' + ' : ''}сухий ${d1(b.dryG / 1000)} кг` : ''}${!b.units && !b.dryG ? '<small>не корм</small>' : ''}</span><span>${num(Math.round(b.uah))} ₴</span></div>`).join('');
  const shops = m.extra.length ? `<details class="fd-list"><summary>Корм в інших магазинах, без складу: ${m.extra.length}</summary>${[...m.extra].reverse().map((t) => `<div class="fd-buy"><span>${esc(dm(t.day))}</span><span>${esc(t.store || '')}</span><span>${num(Math.round(t.uah))} ₴</span></div>`).join('')}</details>` : '';
  return `<section class="card fd-card"><h2>Корм</h2>${head}${stock}
    <h3 class="fd-h3">Скільки йде на корм, ₴</h3>${table}
    <details class="fd-list"><summary>Замовлення зі складом: ${m.known.length}</summary>${rows}</details>${shops}
    <p class="muted small">Баночки рахую від проміжків між замовленнями вологого корму за рік. «Корм» = вологий, сухий і ласощі; «+» у сухому = корм з інших магазинів, видно лише суму з банку. «Інше» = наповнювач, кігтеточки, засоби від бліх, у корм не входить. Новий чек чи скрін замовлення кидай боту.</p>
  </section>`;
}
function renderPet() {
  const v = $('view-pet');
  const h = petHealth();
  if (!h) { v.innerHTML = SKEL; return; }
  const p = petOf();
  if (!p) { v.innerHTML = '<p class="empty">Профілю тварини ще немає.</p>'; return; }
  const age = petAge(p.birth_date);
  const w = petWeight(p);
  const vacc = petVacc(p);
  const recs = (h.records || []).filter((r) => r.pet_id === p.id);
  const appts = (h.appointments || []).filter((a) => a.pet_id === p.id);
  const d = p.data || {};
  const vaccs = [...(d.vaccinations || [])].sort((a, b) => (a.date < b.date ? 1 : -1));
  const weights = [...(d.weights || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const wAgo = w ? Math.round((dayDate(todayKey()) - dayDate(w.date)) / (30.4 * 86400000)) : 0;
  const wPrev = weights.length > 1 ? weights[weights.length - 2] : null;
  const wDelta = w && wPrev ? +w.kg - +wPrev.kg : 0;
  const hero = `<section class="card pet-hero">
    <div class="ph"><span class="pet-ava">${icon('pet')}</span>
      <div><h2 class="pn">${esc(p.name)}</h2><p class="pm">${esc([p.species, p.breed, p.sex].filter(Boolean).join(' · '))}</p></div></div>
    <div class="pfacts">
      <div><b>${age ? `${age.y} ${plural(age.y, 'рік', 'роки', 'років')}` : '–'}</b><span>${age?.m ? `і ${age.m} міс, ` : ''}${p.birth_date ? `з ${dayShort(p.birth_date)}.${p.birth_date.slice(0, 4)}` : ''}</span></div>
      <div class="${wAgo > 6 || wDelta < -0.2 ? 'warn' : ''}"><b>${w ? `${String(w.kg).replace('.', ',')} кг` : '–'}</b><span>${w ? (wAgo > 6 ? `${wAgo} міс тому` : `${shortDate(w.date)}${wDelta ? ` · ${wDelta > 0 ? '+' : '−'}${String(Math.abs(Math.round(wDelta * 100) / 100)).replace('.', ',')} кг` : ''}`) : 'не зважували'}</span></div>
      <div class="${vacc?.overdue ? 'bad' : ''}"><b>${vacc ? (vacc.overdue ? `−${vacc.months} міс` : `до ${dayShort(vacc.due)}`) : '–'}</b><span>${vacc ? (vacc.overdue ? `щеплення прострочене, з ${dayShort(vacc.dueFrom)}.${vacc.dueFrom.slice(0, 4)}` : 'наступне щеплення') : 'щеплення'}</span></div>
      <div><b>${recs.length}</b><span>${plural(recs.length, 'запис', 'записи', 'записів')} ветеринара</span></div>
    </div>
    ${petTimeline(p, recs)}
  </section>`;
  const alert = vacc?.overdue ? `<div class="alert"><span class="ic">${icon('alert')}</span><div><b>Щеплення прострочене на ${vacc.months} міс</b>Останнє було ${esc(shortDate(vacc.last.date))}. Запиши ${esc(p.name)} у клініку і скажи Claude дату, запис з'явиться тут.</div></div>` : '';
  const left = [
    apptsHtml(appts, `Записів до ветеринара немає. Записав ${esc(p.name)}: скажи Claude в чаті.`),
    d.care?.length ? `<section class="card"><h2>Догляд</h2><div class="care-grid">${d.care.map((c) => {
      const [main, ...rest] = String(c.v).split(/:\s+/);
      return `<div class="ct"><b>${esc(c.k)}</b><span>${esc(rest.length ? main : c.v)}</span>${rest.length ? `<small>${esc(rest.join(': '))}</small>` : ''}</div>`;
    }).join('')}</div></section>` : '',
    d.chronic ? `<section class="card"><h2>Що відстежувати</h2>${factList(d.chronic)}</section>` : '',
    d.clinics?.length || p.note ? `<section class="card"><h2>Довідка</h2>${d.clinics?.length ? `<p class="hline"><b>Клініки</b> ${d.clinics.map(esc).join('; ')}</p>` : ''}${p.note ? `<p class="hline"><b>Примітки</b> ${esc(p.note)}</p>` : ''}</section>` : '',
  ];
  const right = [
    petFoodCard(p),
    weights.length > 1 ? `<section class="card"><h2>Вага</h2>${weightChart(weights)}</section>` : '',
    vaccs.length ? `<section class="card"><h2>Щеплення</h2>${vaccs.map((x, i) => `<div class="vline${i === 0 && vacc?.overdue ? ' bad' : ''}"><i></i><div><div class="vt">${esc(shortDate(x.date))}</div><div class="muted small">${esc(x.vaccine || '')}${x.next_due ? ` · наступне ${esc(x.next_due.replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3.$2.$1').replace(' .. ', ' до '))}` : ''}</div></div></div>`).join('')}</section>` : '',
    recs.length > 2 ? `<section class="card ov"><h2>Візити по роках</h2>${yearBars(recs.map((r) => ({ y: String(r.date).slice(0, 4), kind: r.kind })), REC_COLORS, REC_KINDS)}</section>` : '',
    historyHtml(recs),
  ];
  v.innerHTML = `<div class="hue-pet" style="display:contents">${hero}${alert}
    <div class="pcols"><div class="pcol">${left.join('')}</div><div class="pcol">${right.join('')}</div></div>
    <p class="muted small med-note">Це архів документів, а не порада ветеринара.</p></div>`;
}

// ---------- навігація ----------
// Три вкладки знизу (Сьогодні, Тренди, Знання). Розділи Знань і налаштування відкриваються поверх із кнопкою «Назад».
// ---------- їжа, витрати, машина ----------
// Один завантажувач на розділ: RPC лише для is_owner(), результат у state[key] і в localStorage
const EXTRA = {
  meals: { rpc: 'meals_list', sec: 'food', cache: 'life.meals.v1', view: 'food', render: () => renderFood() },
  // finance_overview лише для плиток «Дня» і «Знань»; сам розділ «Гроші» це модуль money/money.js на money_app()
  money: { rpc: 'finance_overview', sec: 'money', cache: 'life.money.v1', view: '_money', render: () => {} },
  car: { rpc: 'car_overview', sec: 'car', cache: 'life.car.v1', view: 'car', render: () => renderCar() },
  carmoney: { rpc: 'car_money', sec: 'car', cache: 'life.carmoney.v1', view: 'car', render: () => renderCar(), lazy: true, quiet: true },
  scooter: { rpc: 'scooter_overview', sec: 'scooter', cache: 'life.scooter.v1', view: 'scooter', render: () => renderScooter(), lazy: true },
  petfood: { rpc: 'pet_food_overview', sec: 'pet', cache: 'life.petfood.v1', view: 'pet', render: () => renderPet(), lazy: true, quiet: true },
};
const VIEW_KEY = { food: 'meals', car: 'car', pet: 'petfood', scooter: 'scooter' };
// Розділ «Гроші» (LIFE Money): вантажиться при першому відкритті, далі живе в #view-money
let moneyMod = null;
// непідключена вкладка «Грошей» живе в окремому екземплярі модуля (#view-moneyx) з вигаданим пакетом,
// щоб приклад і справжні дані не змішались у спільному стані модуля
let moneyDemoMod = null;
// «Гроші» = один модуль money.js, а кожен його блок свій пункт меню й адреса: #money Огляд, #budget,
// #flows, #purchases, #capital, #portfolio, #ops
const MONEY_SECS = ['money', 'budget', 'flows', 'purchases', 'capital', 'portfolio', 'ops'];
async function openMoney(section = 'money') {
  const v = encodeURIComponent(APP_VERSION);
  if (sample(section)) {
    moneyDemoMod ||= await import(`/money/money.js?v=${v}&sample=1`);
    moneyDemoMod.show({ root: $('view-moneyx'), sb: offline, mock: true, fake: (n = 'money-app') => demoData(n), section });
    return;
  }
  moneyMod ||= await import(`/money/money.js?v=${v}`);
  moneyMod.show({ root: $('view-money'), sb, mock: MOCK, fake: (n = 'money-app') => fake(n), section, live: (k) => !sample(k) });
}
// ---------- Самокат ----------
// Пробіг = покази одометра (боту числом чи скріном), витрати = банк (e:transport/e-bike) + записи поза банком,
// зарядка й окупність оцінкою з параметрів у scooters (Вт·год/км, частка вдома, тариф, ціна км таксі).
function scooterModel() {
  const o = state.scooter;
  const sc = o?.scooter;
  if (!sc) return null;
  const odo = (o.log || []).filter((l) => l.kind === 'odometer' && l.odometer_km != null).sort((a, b) => (a.day < b.day ? -1 : 1));
  const start = { day: sc.bought_on, km: Number(sc.odo_at_purchase || 0) };
  const last = odo.at(-1) || start;
  const km = Math.max(0, Number(last.km ?? last.odometer_km) - start.km);
  const days = Math.max(1, Math.round((dayDate(last.day) - dayDate(start.day)) / 864e5));
  const perDay = km / days;
  const bank = (o.spend || []).map((t) => ({ day: t.day, title: t.merchant, note: t.note, uah: Number(t.uah) }));
  const cash = (o.log || []).filter((l) => l.uah).map((l) => ({ day: l.day, title: l.note || l.kind, uah: Number(l.uah), cash: true }));
  const costs = [...bank, ...cash].sort((a, b) => (a.day < b.day ? -1 : 1));
  const cost = costs.reduce((s, c) => s + c.uah, 0);
  const kwh = (km * Number(sc.wh_per_km || 15)) / 1000;
  const charge = kwh * Number(sc.home_share ?? 0.5) * Number(sc.tariff_uah_kwh || 0);
  const perKmCharge = km ? charge / km : (Number(sc.wh_per_km || 15) / 1000) * Number(sc.home_share ?? 0.5) * Number(sc.tariff_uah_kwh || 0);
  // окупність проти кожного варіанта: таксі за км, маршрутка за поїздку, своя машина за пальне (data.alts)
  const alts = (sc.data?.alts?.length ? sc.data.alts : [{ k: 'taxi', t: 'Таксі', per_km: Number(sc.alt_uah_per_km || 18) }]).map((a) => {
    const perKm = a.per_km != null ? Number(a.per_km)
      : a.trip_uah != null ? Number(a.trip_uah) / Math.max(0.5, Number(a.trip_km || 5))
      : (Number(a.l_per_100 || 0) / 100) * Number(a.fuel_uah || 0);
    const would = km * perKm;
    const saved = would - charge;
    const pct = cost ? Math.max(0, saved / cost) : 0;
    const never = perKm <= perKmCharge;
    const leftKm = !never && saved < cost ? (cost - saved) / (perKm - perKmCharge) : 0;
    const eta = leftKm && perDay ? new Date(dayDate(todayKey()).getTime() + (leftKm / perDay) * 864e5).toISOString().slice(0, 10) : null;
    return { ...a, perKm, would, saved, pct, never, leftKm, eta };
  });
  const stale = Math.round((dayDate(todayKey()) - dayDate(last.day)) / 864e5);
  return { sc, odo, start, last, km, days, perDay, costs, cost, kwh, charge, alts, stale, cycles: (km * Number(sc.wh_per_km || 15)) / Number(sc.battery_wh || 477) };
}
function renderScooter() {
  const v = $('view-scooter');
  if (!v) return;
  if (!state.scooter) { v.innerHTML = SKEL; return; }
  const m = scooterModel();
  if (!m) { v.innerHTML = '<p class="empty">Самоката ще немає.</p>'; return; }
  const dm = (k) => `${k.slice(8, 10)}.${k.slice(5, 7)}.${k.slice(2, 4)}`;
  const kmFmt = (x) => num(x);
  const lastKm = Number(m.last.odometer_km ?? m.last.km);
  // шапка: фото, пробіг великим, км на день і окупність кільцем проти першого варіанта (таксі)
  const alt0 = m.alts.find((a) => !a.never) || m.alts[0];
  const pay = Math.min(1, alt0?.pct || 0);
  const R = 46, C = 2 * Math.PI * R;
  const ring = `<svg class="sc-ring" viewBox="0 0 120 120" role="img" aria-label="Окупність ${Math.round(pay * 100)}%">
    <circle cx="60" cy="60" r="${R}" class="tr"/><circle cx="60" cy="60" r="${R}" class="fg" stroke-dasharray="${(pay * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 60 60)"/>
    <text x="60" y="58" text-anchor="middle" class="v">${pay >= 1 ? '✓' : `${Math.round(pay * 100)}%`}</text><text x="60" y="78" text-anchor="middle" class="l">окупився</text></svg>`;
  const perDayTxt = String(Math.round(m.perDay * 10) / 10).replace('.', ',');
  v.innerHTML = `<div class="sc-grid">
  <section class="card sc-hero sc-hero2">
    <figure class="vh-photo sc-photo"><img src="${SCOOTER_PHOTO.src}" alt="${esc(m.sc.name)}" decoding="async">${SCOOTER_PHOTO.credit ? `<figcaption>${esc(SCOOTER_PHOTO.credit)}</figcaption>` : ''}</figure>
    <div class="sc-hb">
      <h2>${esc(m.sc.name)}</h2>
      <div class="sc-big"><b>${kmFmt(m.km)}</b><span>км проїхав сам за ${m.days} ${plural(m.days, 'день', 'дні', 'днів')}${m.sc.data?.odo_approx ? ` <small>≈, при покупці було близько ${kmFmt(m.start.km)}</small>` : ''}</span></div>
      <div class="sc-kpis">
        <div><b>${perDayTxt}</b><span>км на день</span></div>
        <div><b>~${kmFmt(m.perDay * 30.4)}</b><span>км на місяць</span></div>
        <div><b>${kmFmt(lastKm)}</b><span>на одометрі, ${esc(dm(m.last.day))}</span></div>
      </div>
    </div>
    <div class="sc-payring">${ring}<p><b>${alt0 ? esc(alt0.t) : ''}</b>${alt0 ? (pay >= 1 ? 'уже окупився' : `ще ~${kmFmt(alt0.leftKm)} км${alt0.eta ? `, до ${esc(dm(alt0.eta))}` : ''}`) : ''}</p></div>
    ${m.stale > 14 ? `<p class="sc-hint">Останній пробіг ${m.stale} ${plural(m.stale, 'день', 'дні', 'днів')} тому. Кинь боту «самокат ${kmFmt(lastKm + Math.round(m.perDay * m.stale))}» чи скрін із Segway.</p>` : ''}
  </section>
  <section class="card sc-pay"><h2>Окупність</h2>
    <p class="sc-lead">Самокат коштував <b>${uah(m.cost)}</b>, зарядка вдома за ${kmFmt(m.km)} км ~${uah(m.charge)}. Скільки з цього вже повернулось, якби ці кілометри їхав інакше:</p>
    ${m.alts.map((a) => {
      const w = Math.min(100, Math.round(a.pct * 100));
      const per = String(Math.round(a.perKm * 10) / 10).replace('.', ',');
      return `<div class="sc-alt">
      <div class="sc-alt-h"><b>${esc(a.t)}</b><span class="muted">~${per} ₴/км</span><b class="sc-alt-p">${a.pct >= 1 ? 'окупився' : `${w}%`}</b></div>
      <div class="sc-bar"><i style="width:${w}%"></i></div>
      <p class="muted small">Заплатив би ~${uah(a.would)}. ${a.never ? 'Дешевше за зарядку не буває, не окупиться.' : a.pct >= 1 ? 'Вже окупився.' : `Ще ~${kmFmt(a.leftKm)} км${a.eta ? `, за цим темпом до ${esc(dm(a.eta))}` : ''}.`}${a.how ? ` ${esc(a.how)}${a.fuel ? `, ${esc(a.fuel)} ${String(a.fuel_uah).replace('.', ',')} ₴/л` : ''}.` : ''}</p>
    </div>`;
    }).join('')}
  </section>
  <section class="card"><h2>Зарядка</h2>
    <div class="fd-row">
      <div><b>~${String(Math.round(m.kwh * 10) / 10).replace('.', ',')} кВт·год</b><span>з розетки за весь час</span></div>
      <div><b>~${uah(m.charge)}</b><span>вдома (${Math.round((m.sc.home_share ?? 0.5) * 100)}%), офіс безкоштовно</span></div>
      <div><b>~${Math.round(m.cycles)}</b><span>повних зарядок батареї</span></div>
      <div><b>~${String(Math.round((m.charge / Math.max(1, m.km)) * 100) / 100).replace('.', ',')} ₴</b><span>за км</span></div>
    </div>
    <p class="muted small">Оцінка: ${m.sc.wh_per_km} Вт·год на км з урахуванням втрат зарядки, батарея ${m.sc.battery_wh} Вт·год, тариф ${String(m.sc.tariff_uah_kwh).replace('.', ',')} ₴ за кВт·год (денна зона, звір зі своїм рахунком).</p>
  </section>
  <section class="card"><h2>Витрати на самокат</h2>
    ${m.costs.map((c) => `<div class="fd-buy"><span>${esc(dm(c.day))}</span><span>${esc(c.title || '')}${c.note ? ` <small class="muted">${esc(c.note)}</small>` : ''}${c.cash ? ' <small>готівка</small>' : ''}</span><span>${uah(c.uah)}</span></div>`).join('')}
    <div class="fd-buy sc-total"><span></span><span>Разом</span><span>${uah(m.cost)}</span></div>
    <p class="muted small">З банку автоматично (категорія «Електросамокат»): нова запчастина чи ремонт з цією категорією з'явиться тут сам.</p>
  </section>
  <section class="card"><h2>Пробіг</h2>
    ${[...m.odo].reverse().map((r) => `<div class="fd-buy"><span>${esc(dm(r.day))}</span><span>${esc(r.note || '')}</span><span>${r.data?.approx ? '≈' : ''}${kmFmt(r.odometer_km)} км</span></div>`).join('')}
    <p class="muted small">Застосунок Segway Mobility не віддає поїздок (ні експорту, ні Health, ні Strava), тож пробіг сюди йде з одометра: раз на тиждень-два кинь боту число чи скрін.</p>
  </section>
</div>`;
}
const extraLoading = {};
const secCharts = {};
async function loadExtra(key) {
  const x = EXTRA[key];
  if (extraLoading[key]) return;
  // «Витрати» з finance_overview потрібні лише плиткам «Дня» і «Знань»: без підключених «Грошей» їх там немає
  const smp = sample(x.sec);
  if (smp && key === 'money') return;
  extraLoading[key] = true;
  try {
    const { data, error } = smp ? { data: await demoData(key) } : await sb.rpc(x.rpc, x.args);
    if (error) throw error;
    state[key] = data;
    if (!smp) try { localStorage.setItem(x.cache, JSON.stringify({ v: data, at: new Date().toISOString() })); } catch { /* */ }
  } catch (err) {
    if (!x.quiet && state[key] == null && $(`view-${x.view}`)) $(`view-${x.view}`).innerHTML = `<p class="empty">Не вдалось завантажити: ${esc(err.message || err)}</p>`;
  } finally {
    extraLoading[key] = false;
  }
  if (state[key] != null) {
    if (state.section === x.view) x.render();
    if (key !== 'car' && !x.lazy && state.data) renderToday();
  }
  renderKnowAll();
}
// «Останні 14 днів» у Їжі на телефоні згорнуто: графік малюється, коли розгорнули
document.addEventListener('toggle', (e) => {
  if (!e.target.classList?.contains('f14d')) return;
  if (!WIDE.matches) state.f14open = e.target.open;
  if (e.target.open) drawSection('food');
}, true);
function drawSection(view) {
  if (state.section === view) (secCharts[view] || []).forEach(drawChart);
}
const uah = (v) => `${(v || 0) < 0 ? '−' : ''}${num(Math.abs(v || 0))} ₴`;
// Категорії зі старого обліку можуть прийти англійською
const CAT_UA = {
  Home: 'Дім', Work: 'Робота', Groceries: 'Продукти', Taxes: 'Податки', 'Eating out': 'Кафе і ресторани', Travel: 'Подорожі',
  Hobby: 'Хобі', Car: 'Машина', Healthcare: 'Здоров\'я', 'Clothes & Shoes': 'Одяг і взуття', Pets: 'Тварини', Technics: 'Техніка',
  Gifts: 'Подарунки', Subscriptions: 'Підписки', Charity: 'Благодійність', Debts: 'Борги', Entertainment: 'Розваги',
  Transport: 'Транспорт', Other: 'Інше', Beauty: 'Краса', Delivery: 'Доставка', 'Balance correction': 'Корекція балансу',
  Smoking: 'Куріння', Educations: 'Навчання', Education: 'Навчання', Cash: 'Готівка', Rewards: 'Винагороди', Fees: 'Комісії',
  'Realized FX gain/loss': 'Курсова різниця', 'Realized capital gain/loss': 'Інвестиції', 'Без категорії': 'Без категорії',
};
const catUa = (c) => CAT_UA[c] || c;
const hbars = (rows, fmt) => {
  const max = Math.max(...rows.map((r) => Math.abs(r.v)), 1);
  return `<ul class="hbars">${rows.map((r) => `<li><span class="hl">${esc(r.label)}</span><span class="hv">${fmt(r.v)}${r.extra ? ` <small>${esc(r.extra)}</small>` : ''}</span><i style="width:${Math.max(2, (Math.abs(r.v) / max) * 100).toFixed(1)}%"></i></li>`).join('')}</ul>`;
};

// Їжа: public.meals (оцінка КБЖВ з чек-інів і чату)
const MEAL_LABELS = { breakfast: 'Сніданок', lunch: 'Обід', dinner: 'Вечеря', snack: 'Перекус', drink: 'Напій' };
// Запасні норми для демо; у справжньому режимі applyTargets() бере їх з dashboard().targets (nutrition_targets)
const NUTRI = [
  { k: 'protein', l: 'Білки', goal: 120, u: 'г', c: 'var(--n-p)', kc: 4 },
  { k: 'fat', l: 'Жири', goal: 70, min: 60, u: 'г', c: 'var(--n-f)', kc: 9 },
  { k: 'carbs', l: 'Вуглеводи', goal: 220, u: 'г', c: 'var(--n-c)', kc: 4 },
  { k: 'fiber', l: 'Клітковина', goal: 30, u: 'г', c: 'var(--n-fb)' },
];
let WATER_TARGET = 2000; // nutrition_targets.fluid_ml
// Норма з бази (target_of: kcal, protein, fat, carbs, fiber, fluid_ml). Демо лишає запасні значення.
function applyTargets(t) {
  if (MOCK || !t || typeof t !== 'object') return;
  const n = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
  KCAL_TARGET = n(t.kcal) ?? KCAL_TARGET;
  STEPS_GOAL = n(t.steps) ?? STEPS_GOAL;
  WATER_TARGET = n(t.fluid_ml) ?? WATER_TARGET;
  // Години: 'HH:MI' чи 'HH:MI:SS' (тип time). Ранок без нуля попереду, як у демо: «7:22»
  const hm = (v) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v ?? '')); return m && +m[1] < 24 && +m[2] < 60 ? `${+m[1]}:${m[2]}` : null; };
  const pad = (x) => (x && x.length === 4 ? `0${x}` : x);
  const bed = pad(hm(t.bedtime));
  if (bed) { BEDTIME_GOAL = bed; BEDTIME_FINAL = pad(hm(t.bedtime_final)) || bed; SCREEN_GOAL = BEDTIME_FINAL; }
  MORNING_AT = hm(t.morning_checkin) || MORNING_AT;
  EVENING_AT = hm(t.evening_checkin) || EVENING_AT;
  for (const x of NUTRI) {
    const g = n(t[x.k]);
    if (g == null) continue;
    if (x.min) x.min = Math.round((g * x.min) / x.goal);
    x.goal = g;
  }
}
const GLASS = 250;
// орієнтир, яку частку добової норми дає прийом (як у трекерах калорій)
const MEAL_SHARE = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 };
const mealsOf = (day) => (state.meals || []).filter((m) => m.day === day);
// чиста вода окремим рядком (так пишуть бот і кнопки): у калорії й «день із записами» не йде
const isWater = (m) => m.meal === 'drink' && !(+m.kcal > 5) && /^(вода|water|мінерал|моршинськ[аі]\s*(газ|негаз|$))/i.test((m.title || '').trim());
function mealSum(list) {
  const s = { kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, fiberKnown: false, caffeine: 0, fluid: 0, water: 0, n: 0, known: 0 };
  for (const m of list) {
    s.fluid += +m.fluid || 0;
    if (isWater(m)) { s.water += +m.fluid || 0; continue; }
    s.n++;
    if (m.kcal != null) { s.kcal += +m.kcal; s.known++; }
    s.protein += +m.protein || 0; s.fat += +m.fat || 0; s.carbs += +m.carbs || 0; s.caffeine += +m.caffeine || 0;
    if (m.fiber != null) { s.fiber += +m.fiber; s.fiberKnown = true; }
  }
  return s;
}
const bju = (s) => `Б ${num(s.protein)} · Ж ${num(s.fat)} · В ${num(s.carbs)}${s.fiber != null && (s.fiberKnown ?? true) ? ` · К ${num(s.fiber)}` : ''}`;
const MEAL_ORDER = ['breakfast', 'lunch', 'dinner', 'snack', 'drink'];
const mealKey = (m) => (MEAL_ORDER.includes(m.meal) ? m.meal : 'snack');
const mealRank = (m) => MEAL_ORDER.indexOf(mealKey(m));
const sortMeals = (list) => list.slice().sort((a, b) => (a.at && b.at ? (a.at < b.at ? -1 : 1) : mealRank(a) - mealRank(b)));
const MEAL_COLORS = { breakfast: 'var(--k4)', lunch: 'var(--k3)', dinner: 'var(--k7)', snack: 'var(--k2)', drink: 'var(--k1)' };

// v50: «не вистачає переключення між днями, іконок і візуалізації, кругові
// заповнення замість ліній; вода не трекається» і «щоб їжа виглядала не гірше за дорогі платні трекери».
// Будова як у трекерах калорій: тиждень зверху з кільцем кожного дня, головне кільце «лишилось»,
// кільця Б/Ж/В/клітковини, прийоми з іконками й часткою норми, вода склянками, тренди за 14 днів.
const FOOD_SVG = {
  kcal: '<path d="M12 21a6 6 0 0 0 6-6c0-4-3-6.5-4-10.5-2 2-3 4.3-3 6.3-1-.8-1.6-2-1.6-3.3C7.2 9.8 6 12.4 6 15a6 6 0 0 0 6 6z"/>',
  breakfast: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5 7 7M17 17l1.5 1.5M5.5 18.5 7 17M17 7l1.5-1.5"/>',
  lunch: '<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="4.4"/>',
  dinner: '<path d="M19.6 14.6A8.2 8.2 0 1 1 9.4 4.4a6.6 6.6 0 0 0 10.2 10.2z"/>',
  snack: '<path d="M12 7.4c-2-1.5-6.1-1.1-6.9 2.7-.8 4 1.9 9.5 4.4 9.5 1 0 1.5-.5 2.5-.5s1.5.5 2.5.5c2.5 0 5.2-5.5 4.4-9.5C18.1 6.3 14 5.9 12 7.4z"/><path d="M12 7.4c0-2 1-3.6 3-4.2"/>',
  drink: '<path d="M5 8.5h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V8.5z"/><path d="M17 10.5h1.4a2.4 2.4 0 0 1 0 4.8H17M9 3.6c0 1-1 1.4-1 2.4M13 3.6c0 1-1 1.4-1 2.4"/>',
  protein: '<path d="M15.4 4.2a4.9 4.9 0 0 1 2.9 8.3 4.9 4.9 0 0 1-5.5 1.1l-3.4 3.4a1.9 1.9 0 1 1-2.6 2.6 1.9 1.9 0 1 1-2.6-2.6 1.9 1.9 0 1 1 2.6-2.6l3.4-3.4a4.9 4.9 0 0 1 5.2-6.8z"/>',
  fat: '<path d="M12 3.4s-6 6.5-6 10.6a6 6 0 0 0 12 0c0-4.1-6-10.6-6-10.6z"/><path d="M9.3 14.6a2.8 2.8 0 0 0 2.4 2.6"/>',
  carbs: '<path d="M12 21V8.5M12 12.4c-2.4 0-3.9-1.4-3.9-3.8 2.4 0 3.9 1.4 3.9 3.8zm0 0c2.4 0 3.9-1.4 3.9-3.8-2.4 0-3.9 1.4-3.9 3.8zm0 4.3c-2.4 0-3.9-1.4-3.9-3.8 2.4 0 3.9 1.4 3.9 3.8zm0 0c2.4 0 3.9-1.4 3.9-3.8-2.4 0-3.9 1.4-3.9 3.8zM12 8.5c-1-1-1-3 0-4.6 1 1.6 1 3.6 0 4.6z"/>',
  fiber: '<path d="M5.2 18.8C5.2 11 10 6 18.8 5.2 18 14 13 18.8 5.2 18.8z"/><path d="M5.2 18.8c2.9-3.9 5.8-6.8 9.7-9.7"/>',
  water: '<path d="M6.2 4h11.6l-1.6 15.1a2 2 0 0 1-2 1.8H9.8a2 2 0 0 1-2-1.8L6.2 4z"/><path d="M7 9.2c1.7-.9 3.3-.9 5 0s3.3.9 5 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  undo: '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 0 1 0 10h-2"/>',
};
const fic = (k, s = 18) => `<svg class="fic" viewBox="0 0 24 24" width="${s}" height="${s}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${FOOD_SVG[k] || ''}</svg>`;
// Кільце прогресу: pathLength 100, тож заповнення = dashoffset; поява анімується в CSS (.rv)
function ring(p, o = {}) {
  const size = o.size || 64, sw = o.sw || 7, h = size / 2, r = (size - sw) / 2, f = Math.max(0, Math.min(1, p || 0));
  return `<span class="fring${o.over ? ' over' : ''}${o.cls ? ` ${o.cls}` : ''}" style="--rc:${o.color || 'var(--c-food)'};--rs:${size}px">
    <svg viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle class="rt" cx="${h}" cy="${h}" r="${r}" stroke-width="${sw}"/>${f > 0.004
      ? `<circle class="rv" cx="${h}" cy="${h}" r="${r}" stroke-width="${sw}" pathLength="100" style="--off:${(100 - f * 100).toFixed(2)}" transform="rotate(-90 ${h} ${h})"/>` : ''}</svg>${o.inner != null ? `<span class="ri">${o.inner}</span>` : ''}</span>`;
}
function nutState(n, v) {
  return {
    ok: n.min ? v >= n.min && v <= n.goal * 1.05 : v >= n.goal * 0.9,
    over: v > n.goal * 1.15 && n.k !== 'protein' && n.k !== 'fiber',
  };
}
function kcalBar(kcal, slim) {
  const p = Math.min(1, kcal / KCAL_TARGET), over = kcal > KCAL_TARGET * 1.05;
  return `<span class="kbar${slim ? ' slim' : ''}${over ? ' over' : ''}"><i style="width:${(p * 100).toFixed(1)}%"></i></span>`;
}
const waterRing = (fl, size, sw, inner) => ring(fl / WATER_TARGET, { size, sw, color: 'var(--n-w)', inner });
const litres = (ml) => `${String(Math.round(ml / 100) / 10).replace('.', ',')} л`;

// Головне кільце + кільця нутрієнтів. compact = картка на «Дні»
function foodHero(s, o = {}) {
  const big = !o.compact;
  const left = KCAL_TARGET - s.kcal, over = s.kcal > KCAL_TARGET * 1.05;
  const main = ring(s.kcal / KCAL_TARGET, {
    size: big ? 176 : 118, sw: big ? 15 : 11, color: 'var(--c-food)', over, cls: 'fr-main',
    inner: `${fic('kcal', big ? 20 : 15)}<b>${num(Math.abs(left))}</b><small>${left >= 0 ? 'лишилось' : 'понад норму'}</small>`,
  });
  const side = `<div class="fh-side">
    <div><span class="fh-l">З'їдено</span><b>${num(s.kcal)}</b><small>ккал</small></div>
    <div><span class="fh-l">Норма</span><b>${num(KCAL_TARGET)}</b><small>ккал</small></div>
    ${big ? `<div><span class="fh-l">Кофеїн</span><b>${num(s.caffeine)}</b><small>мг</small></div>` : ''}
  </div>`;
  const nut = NUTRI.map((n) => {
    const known = n.k !== 'fiber' || s.fiberKnown;
    const v = s[n.k] || 0, st = nutState(n, v);
    return `<div class="fn${known && st.ok ? ' ok' : ''}${st.over ? ' over' : ''}" style="--rc:${n.c}">
      ${ring(known ? v / n.goal : 0, { size: big ? 62 : 46, sw: big ? 6 : 5, color: n.c, over: st.over, inner: fic(n.k, big ? 22 : 17) })}
      <span class="fn-l">${n.l}</span>
      <span class="fn-v"><b>${known ? num(v) : '–'}</b>${big ? `/${n.min ? `${n.min}–` : ''}${n.goal}` : ''} ${n.u}</span>
      ${big && known ? `<span class="fn-s">${st.over ? `понад на ${num(v - n.goal)}` : v >= n.goal * 0.9 ? 'норма ✓' : `ще ${num(n.goal - v)} ${n.u}`}</span>` : ''}
    </div>`;
  }).join('');
  const wat = o.water ? `<div class="fn" style="--rc:var(--n-w)">${waterRing(s.fluid, big ? 62 : 46, big ? 6 : 5, fic('water', big ? 22 : 17))}
    <span class="fn-l">Рідина</span><span class="fn-v"><b>${litres(s.fluid)}</b>${big ? `/${litres(WATER_TARGET)}` : ''}</span></div>` : '';
  return `<div class="fhero${big ? '' : ' compact'}"><div class="fh-top">${main}${side}</div><div class="fnuts${o.water ? ' n5' : ''}">${nut}${wat}</div></div>`;
}
// Частка калорій з Б/Ж/В проти цільової (150 г білка, 65 г жирів, 180 г вуглеводів)
function macroSplit(s) {
  const parts = NUTRI.filter((n) => n.kc).map((n) => ({ ...n, e: (s[n.k] || 0) * n.kc, t: (n.min ? (n.min + n.goal) / 2 : n.goal) * n.kc }));
  const tot = parts.reduce((a, p) => a + p.e, 0), tt = parts.reduce((a, p) => a + p.t, 0);
  if (tot < 50) return '';
  const bar = (key) => `<div class="msp-bar">${parts.map((p) => `<span style="flex:${p[key]};background:${p.c}"></span>`).join('')}</div>`;
  return `<div class="msp"><div class="msp-h"><span>Баланс калорій: з чого вони</span></div>
    <div class="msp-row"><small>Факт</small>${bar('e')}</div>
    <div class="msp-row"><small>Ціль</small>${bar('t')}</div>
    <div class="msp-leg">${parts.map((p) => `<span><i style="background:${p.c}"></i>${p.l} <b>${Math.round((p.e / tot) * 100)}%</b> <small>з ${Math.round((p.t / tt) * 100)}%</small></span>`).join('')}</div></div>`;
}
function mealLi(m, full) {
  const meta = [m.at ? timeOf(m.at) : '', m.place, m.homemade ? 'домашнє' : '', m.fluid ? `${num(m.fluid)} мл` : ''].filter(Boolean).join(' · ');
  return `<li><span class="fb"><b>${esc(m.title)}</b><small>${esc(meta)}${m.protein != null && +m.kcal > 0 ? `<span class="fm">${bju({ ...m, fiberKnown: m.fiber != null })}</span>` : ''}</small>${full && m.items ? `<small class="fi">${esc(m.items)}</small>` : ''}</span>
    <span class="fc">${m.kcal != null ? num(m.kcal) : '–'}<small>ккал</small></span></li>`;
}
// Прийоми з іконкою, сумою і часткою норми прийому; вода сюди не йде (своя картка)
function mealSections(list, o = {}) {
  const food = list.filter((m) => !isWater(m));
  return `<div class="fmeals">${MEAL_ORDER.map((k) => {
    const items = sortMeals(food.filter((m) => mealKey(m) === k));
    if (!items.length && (o.compact || k === 'drink')) return '';
    const s = mealSum(items);
    const goal = MEAL_SHARE[k] ? Math.round((KCAL_TARGET * MEAL_SHARE[k]) / 10) * 10 : null;
    const t = items.find((m) => m.at)?.at;
    const sub = items.length ? [t ? timeOf(t) : '', `Б ${num(s.protein)} · Ж ${num(s.fat)} · В ${num(s.carbs)}`].filter(Boolean).join(' · ') : 'нічого не записано';
    return `<div class="fmg${items.length ? '' : ' empty'}" style="--mc:${MEAL_COLORS[k]}">
      <div class="fmg-h"><span class="fmi">${fic(k, 20)}</span>
        <span class="fmg-t"><b>${MEAL_LABELS[k]}</b><small>${sub}</small></span>
        <span class="fmg-k"><b>${items.length ? num(s.kcal) : '0'}</b><small>${goal ? `з ~${num(goal)}` : 'ккал'}</small></span></div>
      ${goal && !o.compact ? `<span class="fmg-bar${s.kcal > goal * 1.25 ? ' over' : ''}"><i style="width:${Math.min(100, (s.kcal / goal) * 100).toFixed(1)}%"></i></span>` : ''}
      ${items.length ? `<ul class="flist">${items.map((m) => mealLi(m, o.items)).join('')}</ul>` : ''}
    </div>`;
  }).join('')}</div>`;
}
function foodDayCard(day = todayKey()) {
  if (state.meals == null) return '';
  const isToday = day === todayKey();
  const list = mealsOf(day);
  if (!list.length) {
    return `<section class="card hue-food tap" data-sec="food" data-fday="${day}"><h2>Їжа${isToday ? ' сьогодні' : ''}</h2>
      <p class="empty">${isToday ? 'Ще нічого не записано. Напиши боту чи Claude, що їв і пив, КБЖВ порахується сам.' : 'За цей день нічого не записано.'}</p></section>`;
  }
  const s = mealSum(list);
  return `<section class="card hue-food tap fcard" data-sec="food" data-fday="${day}"><h2>Їжа${isToday ? ' сьогодні' : ''} · оцінка</h2>
    ${foodHero(s, { compact: true, water: true })}${mealSections(list, { compact: true })}
  </section>`;
}

// ---- вода ----
const DRINK_KIND = [
  { k: 'water', l: 'Вода', c: 'var(--n-w)', t: isWater },
  { k: 'coffee', l: 'Кава', c: 'var(--k4)', t: (m) => /кав|americano|американо|капуч|латте|еспрес|флет|coffee|раф/i.test(m.title || '') },
  { k: 'tea', l: 'Чай', c: 'var(--k3)', t: (m) => /чай|tea/i.test(m.title || '') },
  { k: 'other', l: 'Інше', c: 'var(--k0)', t: () => true },
];
const canWater = (day) => !DEMO && day <= todayKey() && day >= addDays(todayKey(), -2);
function waterCard(day, list) {
  const s = mealSum(list), fl = s.fluid;
  const isToday = day === todayKey();
  const slots = Math.max(WATER_TARGET / GLASS, Math.ceil(fl / GLASS));
  const glasses = Array.from({ length: slots }, (_, i) => {
    const f = Math.max(0, Math.min(1, fl / GLASS - i));
    return `<span class="fg${f >= 1 ? ' on' : f > 0 ? ' part' : ''}${i >= WATER_TARGET / GLASS ? ' extra' : ''}" style="--f:${(f * 100).toFixed(0)}%">${fic('water', 26)}</span>`;
  }).join('');
  const by = Object.fromEntries(DRINK_KIND.map((d) => [d.k, 0]));
  for (const m of list) if (+m.fluid > 0) by[DRINK_KIND.find((d) => d.t(m)).k] += +m.fluid;
  const mix = DRINK_KIND.filter((d) => by[d.k] > 0);
  // рівномірний графік норми з 08:00 до 21:00 (правило бота food.nudge)
  let pace = '';
  if (isToday) {
    const now = new Date();
    const hh = +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: 'numeric', hourCycle: 'h23' }).format(now) + now.getMinutes() / 60;
    const due = Math.round((WATER_TARGET * Math.max(0, Math.min(1, (hh - 8) / 13))) / 50) * 50;
    if (fl >= WATER_TARGET) pace = `<p class="fw-pace ok">Норму рідини на сьогодні виконано.</p>`;
    else if (due - fl > 250) pace = `<p class="fw-pace warn">Відстаєш від графіка на ${num(due - fl)} мл: випий склянку води зараз.</p>`;
    else if (due > 0) pace = `<p class="fw-pace ok">Ідеш за графіком: на цю годину треба ~${num(due)} мл.</p>`;
  }
  // за годинами: коли пив
  const hours = Array(24).fill(0);
  for (const m of list) if (+m.fluid > 0 && m.at) hours[+new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Kyiv', hour: 'numeric', hourCycle: 'h23' }).format(new Date(m.at))] += +m.fluid;
  const hmax = Math.max(...hours, 1), span = hours.slice(7, 24);
  const timeline = span.some((v) => v) ? `<div class="fw-hours" aria-label="Рідина за годинами">${span.map((v, i) => `<span title="${i + 7}:00 · ${num(v)} мл"><i style="height:${v ? Math.max(8, (v / hmax) * 100) : 0}%"></i></span>`).join('')}</div>
    <div class="fw-hl"><span>07</span><span>12</span><span>17</span><span>23</span></div>` : '';
  const lastBtn = (state.meals || []).filter((m) => m.day === day && m.source === 'dashboard' && isWater(m)).sort((a, b) => (a.id < b.id ? 1 : -1))[0];
  return `<section class="card fwater">
    <h2>Вода й напої</h2>
    <div class="fw-top">
      ${waterRing(fl, 112, 11, `<b>${litres(fl)}</b><small>з ${litres(WATER_TARGET)}</small>`)}
      <div class="fw-glasses">${glasses}</div>
    </div>
    ${mix.length ? `<div class="fw-mix"><div class="msp-bar">${mix.map((d) => `<span style="flex:${by[d.k]};background:${d.c}"></span>`).join('')}</div>
      <div class="msp-leg">${mix.map((d) => `<span><i style="background:${d.c}"></i>${d.l} <b>${num(by[d.k])} мл</b></span>`).join('')}${s.caffeine ? `<span>Кофеїн <b>${num(s.caffeine)} мг</b></span>` : ''}</div></div>` : ''}
    ${pace}${timeline}
    ${canWater(day) ? `<div class="fw-btns">
      <button type="button" class="btn fw-add" data-water="250">${fic('plus', 16)} Склянка 250 мл</button>
      <button type="button" class="btn ghost fw-add" data-water="500">${fic('plus', 16)} 0,5 л</button>
      ${lastBtn ? `<button type="button" class="btn ghost fw-undo" data-wundo="${lastBtn.id}" aria-label="Скасувати останню склянку">${fic('undo', 16)}</button>` : ''}
    </div>` : ''}
    ${state.waterMsg ? `<p class="fw-msg">${esc(state.waterMsg)}</p>` : ''}
    <p class="muted small">Каву, чай і сік бот рахує в рідину сам; воду можна натиснути тут або написати боту «випив пів літра води».</p>
  </section>`;
}
async function waterAdd(ml) {
  const day = state.foodDay || todayKey();
  if (!canWater(day) || state.waterBusy) return;
  state.waterBusy = true; state.waterMsg = '';
  try {
    if (MOCK) {
      state.meals.unshift({ id: Date.now(), day, at: day === todayKey() ? new Date().toISOString() : null, meal: 'drink', title: `Вода ${ml} мл`, homemade: true, kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, fluid: ml, source: 'dashboard' });
    } else {
      const { data, error } = await sb.rpc('water_add', { p_ml: ml, p_day: day });
      if (error) throw error;
      state.meals.unshift({ id: data.id, day, at: day === todayKey() ? new Date().toISOString() : null, meal: 'drink', title: `Вода ${ml} мл`, homemade: true, kcal: 0, protein: 0, fat: 0, carbs: 0, fiber: 0, fluid: ml, source: 'dashboard' });
    }
  } catch (err) {
    state.waterMsg = `Не записалось: ${err.message || err}`;
  } finally {
    state.waterBusy = false;
  }
  renderFood();
}
async function waterUndo(id) {
  if (state.waterBusy) return;
  state.waterBusy = true; state.waterMsg = '';
  try {
    if (!MOCK) {
      const { data, error } = await sb.rpc('water_undo', { p_id: +id });
      if (error) throw error;
      if (!data?.deleted) throw new Error('цю склянку вже не скасувати');
    }
    state.meals = state.meals.filter((m) => String(m.id) !== String(id));
  } catch (err) {
    state.waterMsg = `Не скасувалось: ${err.message || err}`;
  } finally {
    state.waterBusy = false;
  }
  renderFood();
}

// ---- перемикач днів (як на «Дні», але кільце калорій замість крапки) ----
// meals_list віддає 60 днів: стільки й можна гортати, порожні дні показуються з порожнім кільцем
const foodFirst = () => addDays(todayKey(), -60);
function foodNav(day) {
  const t = todayKey(), first = foodFirst();
  const end = day > addDays(t, -DAY_STRIP + 4) ? t : addDays(day, 3);
  const keys = [];
  for (let i = DAY_STRIP - 1; i >= 0; i--) { const k = addDays(end, -i); if (k >= first) keys.push(k); }
  const title = fmtDayLong.format(dayDate(day)), rel = relDay(day);
  const chev = (d) => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  return `<nav class="daynav fnav" aria-label="Вибір дня">
    <div class="dn-head">
      <div class="dn-title"><b>${esc(title.charAt(0).toUpperCase() + title.slice(1))}</b>${rel ? `<span class="dn-rel">${rel}</span>` : ''}${day !== t ? `<button type="button" class="dn-today" data-fday="${t}">До сьогодні</button>` : ''}</div>
      <div class="dn-arrows">
        <button type="button" class="dn-arrow" data-fday="${addDays(day, -1)}" ${day <= first ? 'disabled' : ''} aria-label="Попередній день">${chev('M14.5 6l-6 6 6 6')}</button>
        <button type="button" class="dn-arrow" data-fday="${addDays(day, 1)}" ${day >= t ? 'disabled' : ''} aria-label="Наступний день">${chev('M9.5 6l6 6-6 6')}</button>
      </div>
    </div>
    <div class="dn-strip fd-strip">${keys.map((k) => {
      const s = mealSum(mealsOf(k));
      return `<button type="button" class="dn-d fd-d${k === day ? ' on' : ''}${k === t ? ' td' : ''}" data-fday="${k}" aria-label="${esc(fmtDayLong.format(dayDate(k)))}${s.known ? `, ${num(s.kcal)} ккал` : ''}"${k === day ? ' aria-current="date"' : ''}>
        <span class="w">${esc(weekday(k))}</span>${ring(s.known ? s.kcal / KCAL_TARGET : 0, { size: 34, sw: 3.5, over: s.kcal > KCAL_TARGET * 1.05, inner: `<span class="n">${Number(k.slice(8))}</span>` })}</button>`;
    }).join('')}</div>
  </nav>`;
}
function setFoodDay(key) {
  const t = todayKey();
  if (!key || key > t || key < foodFirst()) return;
  state.foodDay = key === t ? null : key;
  state.waterMsg = '';
  renderFood();
}
$('view-food')?.addEventListener('click', (e) => {
  const w = e.target.closest('[data-water]');
  if (w) { waterAdd(+w.dataset.water); return; }
  const u = e.target.closest('[data-wundo]');
  if (u) { waterUndo(u.dataset.wundo); return; }
  const d = e.target.closest('[data-fday]');
  if (d && !d.disabled) setFoodDay(d.dataset.fday);
});
{
  let sx = 0, sy = 0, st = 0;
  const el = $('view-food');
  el?.addEventListener('touchstart', (e) => {
    if (e.target.closest('.dn-strip, .chart')) { st = 0; return; }
    sx = e.touches[0].clientX; sy = e.touches[0].clientY; st = Date.now();
  }, { passive: true });
  el?.addEventListener('touchend', (e) => {
    if (!st || Date.now() - st > 600) return;
    const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 45) setFoodDay(addDays(state.foodDay || todayKey(), dx < 0 ? 1 : -1));
  }, { passive: true });
}
document.addEventListener('keydown', (e) => {
  if (state.section !== 'food' || $('main').hidden || e.target.closest('input, textarea, select, [contenteditable]')) return;
  if (e.key === 'ArrowLeft') setFoodDay(addDays(state.foodDay || todayKey(), -1));
  if (e.key === 'ArrowRight') setFoodDay(addDays(state.foodDay || todayKey(), 1));
});

// v37: з чого складались калорії за 14 днів: прийоми, де їв, що найчастіше
function foodMix(list) {
  const withK = list.filter((m) => m.kcal != null && !isWater(m));
  if (withK.length < 3) return '';
  const tot = withK.reduce((a, m) => a + +m.kcal, 0) || 1;
  const by = {};
  for (const m of withK) by[mealKey(m)] = (by[mealKey(m)] || 0) + +m.kcal;
  const parts = MEAL_ORDER.filter((k) => by[k]).map((k) => ({ k, v: by[k] }));
  const bar = (rows) => `<div class="obar static">${rows.map((r) => `<span style="flex:${r.v};background:${r.c}" title="${esc(r.l)}: ${num(r.v)} ккал"></span>`).join('')}</div>
    <div class="olegend">${rows.map((r) => `<span><i style="background:${r.c}"></i>${esc(r.l)} <b>${Math.round((r.v / tot) * 100)}%</b></span>`).join('')}</div>`;
  const homeK = withK.filter((m) => m.homemade).reduce((a, m) => a + +m.kcal, 0);
  const cnt = {};
  for (const m of withK) { const t = m.title.trim(); cnt[t] = cnt[t] || { n: 0, k: 0 }; cnt[t].n++; cnt[t].k += +m.kcal || 0; }
  const top = Object.entries(cnt).filter(([, x]) => x.n > 1).sort((a, b) => b[1].n - a[1].n || b[1].k - a[1].k).slice(0, 6);
  return `<h4 class="ovh">Калорії за прийомами</h4>${bar(parts.map((p) => ({ v: p.v, c: MEAL_COLORS[p.k], l: MEAL_LABELS[p.k] })))}
    <h4 class="ovh">Вдома чи поза домом</h4>${bar([{ v: homeK, c: 'var(--c-food)', l: 'Домашнє' }, { v: tot - homeK, c: 'var(--k0)', l: 'Кафе, доставка, перекуси' }].filter((r) => r.v > 0))}
    ${top.length ? `<h4 class="ovh">Що їв найчастіше</h4><div class="spec">${top.map(([t, x]) => `<span><b>${x.n}×</b>${esc(t)}</span>`).join('')}</div>` : ''}`;
}
function renderFood() {
  const v = $('view-food');
  if (!v) return;
  if (state.meals == null) { v.innerHTML = SKEL; return; }
  const today = todayKey();
  if (state.foodDay && (state.foodDay > today || state.foodDay < foodFirst())) state.foodDay = null;
  const day = state.foodDay || today;
  const keys = [];
  for (let i = 13; i >= 0; i--) keys.push(addDays(today, -i));
  const byDay = Object.fromEntries(keys.map((k) => [k, mealSum(mealsOf(k))]));
  // середні лише по завершених днях з записами, сьогодні не тягне вниз
  const logged = keys.filter((k) => byDay[k].known && k !== today);
  const avgOf = (f) => (logged.length ? logged.reduce((a, k) => a + f(byDay[k]), 0) / logged.length : null);
  const avg = avgOf((x) => x.kcal), avgP = avgOf((x) => x.protein);
  const fluidDays = keys.filter((k) => byDay[k].fluid > 0 && k !== today);
  const avgFl = fluidDays.length ? fluidDays.reduce((a, k) => a + byDay[k].fluid, 0) / fluidDays.length : null;
  const inNorm = logged.filter((k) => Math.abs(byDay[k].kcal - KCAL_TARGET) <= KCAL_TARGET * 0.1).length;
  const protOk = logged.filter((k) => byDay[k].protein >= 135).length;
  let streak = 0;
  for (let k = byDay[today]?.known ? today : addDays(today, -1); mealSum(mealsOf(k)).known; k = addDays(k, -1)) streak++;
  const recent = (state.meals || []).filter((m) => m.day >= keys[0]);
  const hm = recent.filter((m) => m.homemade != null && m.meal !== 'drink');
  const home = hm.filter((m) => m.homemade).length;

  const list = mealsOf(day), s = mealSum(list);
  const rel = relDay(day);
  const stat = (icon, val, label, sub) => `<div class="fst">${icon ? `<span class="fst-i">${fic(icon, 16)}</span>` : ''}<b>${val}</b><span>${label}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
  v.innerHTML = `${foodNav(day)}
  <div class="food-grid">
    <div class="fcol">
      <section class="card fcard f-hero">
        <h2>${rel ? esc(rel.charAt(0).toUpperCase() + rel.slice(1)) : esc(dayShort(day))} · калорії й нутрієнти</h2>
        ${foodHero(s)}
        ${macroSplit(s)}
        ${s.n && s.known < s.n ? `<p class="muted small">${s.n - s.known} ${plural(s.n - s.known, 'запис', 'записи', 'записів')} без калорій.</p>` : ''}
      </section>
      <section class="card f-meals"><h2>Прийоми їжі</h2>
        ${mealSections(list, { items: true })}
        ${!s.n ? `<p class="muted small">${day === today ? 'Напиши боту чи Claude, що їв: КБЖВ порахується сам і з\'явиться тут.' : 'За цей день їжу не записано.'}</p>` : ''}
      </section>
    </div>
    <div class="fcol">
      ${waterCard(day, list)}
      <section class="card f-14"><details class="f14d"${WIDE.matches || state.f14open ? ' open' : ''}>
        <summary><h2>Останні 14 днів</h2><span class="f14-line">${avg != null ? `у середньому <b>${num(avg)}</b> ккал проти ${num(KCAL_TARGET)}${avgP != null ? `, білка <b>${num(avgP)} г</b> проти 150` : ''}, у нормі ${inNorm} з ${logged.length} ${plural(logged.length, 'дня', 'днів', 'днів')}` : 'ще немає днів із записами'}</span></summary>
        <div class="fstats">
          ${stat('kcal', avg != null ? num(avg) : '–', 'ккал у середньому', logged.length ? `${logged.length} ${plural(logged.length, 'день', 'дні', 'днів')} із записами` : 'ще немає днів')}
          ${stat('protein', avgP != null ? `${num(avgP)} г` : '–', 'білка в середньому', `135+ г: ${protOk} з ${logged.length || 0}`)}
          ${stat(null, logged.length ? `${inNorm} з ${logged.length}` : '–', 'днів у нормі ккал', '±10% від 1 900')}
          ${stat('water', avgFl != null ? litres(avgFl) : '–', 'рідини на день', `норма ${litres(WATER_TARGET)}`)}
          ${stat(null, hm.length ? `${Math.round((home / hm.length) * 100)}%` : '–', 'домашньої їжі', hm.length ? `${home} з ${hm.length} прийомів` : '')}
          ${stat(null, `${streak}`, plural(streak, 'день поспіль', 'дні поспіль', 'днів поспіль'), 'із записом їжі')}
        </div>
        ${chartBox('ch-food')}
        <p class="sub">Стовпчик = калорії дня, лінія = норма ${num(KCAL_TARGET)} ккал.</p>
        ${foodMix(recent)}
      </details></section>
    </div>
  </div>
  <p class="muted small know-hint">КБЖВ це оцінка за описом, не зважування. Записувати: бот у Telegram, чат Claude чи чек-іни.</p>`;
  secCharts.food = [{
    el: 'ch-food', type: 'bar', keys, label: 'Калорії за день', height: 170,
    series: [{ label: 'ккал', color: 'var(--c-food)', values: keys.map((k) => (byDay[k].known ? byDay[k].kcal : null)) }],
    refs: [{ y: KCAL_TARGET }],
    yFmt: compact, empty: 'Записів за 14 днів ще немає',
    tip: (i) => { const x = byDay[keys[i]]; return x.known ? `<b>${weekday(keys[i])} ${dayShort(keys[i])}</b> · ${num(x.kcal)} ккал<br>${bju(x)}${x.fluid ? ` · рідина ${litres(x.fluid)}` : ''}` : null; },
  }];
  drawSection('food');
  const strip = v.querySelector('.fd-strip'), on = strip?.querySelector('.on');
  if (strip && on) strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.clientWidth / 2;
}

// Витрати: операції банку, щоденна синхронізація
const fmtMonth = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', month: 'short' });
const fmtMonthLong = new Intl.DateTimeFormat('uk-UA', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const monthKey = (day) => day.slice(0, 7);
const monthShort = (mk) => fmtMonth.format(new Date(mk + '-15T12:00:00Z')).replace('.', '');
const monthLong = (mk) => { const t = fmtMonthLong.format(new Date(mk + '-15T12:00:00Z')).replace(' р.', ''); return t.charAt(0).toUpperCase() + t.slice(1); };
function moneyNow() {
  const f = state.money;
  if (!f) return null;
  const today = todayKey();
  const mk = monthKey(today);
  const prev = monthKey(addDays(mk + '-01', -1));
  const dom = Number(today.slice(8, 10));
  const sumDays = (pred) => (f.days || []).filter((d) => pred(d.day)).reduce((a, d) => a + (+d.total || 0), 0);
  const month = sumDays((d) => d.startsWith(mk));
  const prevSame = sumDays((d) => d.startsWith(prev) && Number(d.slice(8, 10)) <= dom);
  const todaySum = sumDays((d) => d === today);
  return { today, mk, prev, dom, month, prevSame, todaySum, avg: month / dom };
}
// Машина: public.vehicles і public.car_log (перенесено з Notion)
const CAR_KINDS = {
  fuel: 'Пальне', service: 'ТО', repair: 'Ремонт', parts: 'Запчастини', tires: 'Шини', insurance: 'Страховка',
  tax: 'Податки', wash: 'Мийка', parking: 'Парковка', fine: 'Штрафи', mileage: 'Пробіг', other: 'Інше',
};
function carStats() {
  const c = state.car;
  if (!c) return null;
  const car = (c.vehicles || [])[0] || null;
  const log = (c.log || []).filter((r) => !car || !r.vehicle_id || r.vehicle_id === car.id);
  const odo = log.filter((r) => r.odometer != null).sort((a, b) => (a.date < b.date ? 1 : -1));
  const last = log[0] || null;
  const fuel = log.filter((r) => r.kind === 'fuel' && r.liters && r.odometer).sort((a, b) => a.odometer - b.odometer);
  let per100 = null;
  if (fuel.length >= 3) {
    const dist = fuel[fuel.length - 1].odometer - fuel[0].odometer;
    const liters = fuel.slice(1).reduce((a, r) => a + +r.liters, 0);
    if (dist > 300) per100 = (liters / dist) * 100;
  }
  return { car, log, odo: odo[0] || null, last, per100 };
}
// ---------- машина з банку: заправки, штрафи, утримання (car_money) ----------
const FUEL_NETS = [[/wog|вог/i, 'WOG'], [/klo|^kl_|кло/i, 'KLO'], [/okko|окко/i, 'OKKO'], [/upg/i, 'UPG'], [/socar/i, 'SOCAR'],
  [/amic/i, 'AMIC'], [/брсм|brsm/i, 'БРСМ-Нафта'], [/ukrnafta|укрнафта/i, 'Укрнафта'], [/ovis/i, 'OVIS']];
const fuelNet = (m) => { const x = String(m || '').replace(/^Скасування\.\s*/, ''); return (FUEL_NETS.find(([re]) => re.test(x)) || [0, x ? 'Інші АЗС' : ''])[1]; };
const CAR_GROUPS = [['fuel', 'Пальне'], ['service', 'Сервіс і запчастини'], ['insurance', 'Страховка'], ['park', 'Паркування й мийка'], ['fine', 'Штрафи'], ['other', 'Інше']];
const carGroup = (k) => (k === 'fuel' || k === 'fine' || k === 'insurance' ? k : /service|parts|tires|accessor/.test(k) ? 'service' : /parking|wash/.test(k) ? 'park' : 'other');
const FINE_KIND = (m) => (/паркуван|parking/i.test(m || '') ? ['parking', 'Паркування'] : /дія/i.test(m || '') ? ['police', 'Дія'] : /оплата штрафу/i.test(m || '') ? ['pdr', 'ПДР'] : ['other', 'Інше']);
// оплачено за 10 днів зі знижкою 50%: серед штрафів є вдвічі більша сума (той самий штраф повністю)
const halfCount = (xs) => { const c = new Set(xs.map((f) => Math.round(f.uah * 100))); return xs.filter((f) => c.has(Math.round(f.uah * 100) * 2)).length; };
function carMoneyModel() {
  const cm = state.carmoney;
  if (!cm?.tx?.length) return null;
  const price = Object.fromEntries((cm.prices || []).map((x) => [x.m, +x.p]));
  const tx = cm.tx.map((t) => ({ ...t, uah: +t.uah, y: String(t.d).slice(0, 4), mo: String(t.d).slice(0, 7), g: carGroup(t.k) }));
  const years = {};
  for (const t of tx) { const y = (years[t.y] ||= { sum: 0 }); y[t.g] = (y[t.g] || 0) + t.uah; y.sum += t.uah; }
  // пальне: лише операції банку з назвою (річні підсумки без назви йдуть тільки в роки)
  const fuel = tx.filter((t) => t.k === 'fuel' && t.m);
  for (const t of fuel) { t.net = fuelNet(t.m); t.p = price[t.mo] || null; t.l = t.p ? t.uah / t.p : null; }
  const nets = {};
  for (const t of fuel) {
    const n = (nets[t.net] ||= { n: 0, uah: 0, l: 0, last: '' });
    n.uah += t.uah; n.l += t.l || 0; n.n += t.uah > 0 ? 1 : -1; if (t.d > n.last) n.last = t.d;
  }
  const months = {};
  for (const t of fuel) { const m = (months[t.mo] ||= { uah: 0, l: 0 }); m.uah += t.uah; m.l += t.l || 0; }
  const fines = tx.filter((t) => t.k === 'fine' && t.m).map((t) => ({ ...t, fk: FINE_KIND(t.m) }));
  return { tx, years, fuel, nets, months, fines, finesAll: tx.filter((t) => t.k === 'fine'), price };
}
function carMoneyCards(html, s) {
  if (state.carmoney == null) { if (!extraLoading.carmoney) loadExtra('carmoney'); html.push('<section class="card"><h2>Гроші на машину</h2><p class="empty">Завантажую з банку…</p></section>'); return []; }
  const m = carMoneyModel();
  if (!m) return [];
  const yNow = todayKey().slice(0, 4);
  const mNow = todayKey().slice(0, 7);
  // пальне
  const fy = m.fuel.filter((t) => t.y === yNow);
  const lY = fy.reduce((a, t) => a + (t.l || 0), 0);
  const uY = fy.reduce((a, t) => a + t.uah, 0);
  const per100 = s.per100 || 9.5;
  const mk = Object.keys(m.months).sort().slice(-18);
  const last6 = Object.keys(m.months).filter((k) => k < mNow).sort().slice(-6);
  const avg6 = last6.reduce((a, k) => a + m.months[k].uah, 0) / (last6.length || 1);
  const fills = fy.filter((t) => t.uah > 0 && !/^Скасування/.test(t.m)).length - fy.filter((t) => t.uah < 0).length;
  html.push(`<section class="card"><h2>Пальне</h2>
    <div class="pfacts">
      <div><b>${uah(uY)}</b><span>за ${yNow}, ${fills} ${plural(fills, 'заправка', 'заправки', 'заправок')}</span></div>
      <div><b>≈${num(lY)} л</b><span>А-95 за середньою ціною місяця</span></div>
      <div><b>≈${num((lY / per100) * 100)} км</b><span>при ${(+per100).toFixed(1).replace('.', ',')} л / 100 км</span></div>
      <div><b>${uah(avg6)}</b><span>на місяць, середнє за 6 міс.</span></div>
    </div>
    <div class="chart" id="ch-car-fuel"></div>
    <p class="muted small">Банк знає суму, а не літри: літри = сума / середня ціна А-95 того місяця (${m.price[mNow] ? `зараз ${String(m.price[mNow]).replace('.', ',')} ₴` : 'ціна з fuel_prices'}), тож це оцінка ±5%. Скасування WOG (холд на колонці) уже відняті.</p></section>`);
  // мережі
  const nets = Object.entries(m.nets).filter(([, n]) => n.uah > 1).sort((a, b) => b[1].uah - a[1].uah);
  const tot = nets.reduce((a, [, n]) => a + n.uah, 0) || 1;
  html.push(`<section class="card"><h2>Де заправляюсь</h2>
    <p class="sub">З 2025 за мережами АЗС: скільки разів, сума, середній чек.</p>
    <div class="car-nets">${nets.map(([k, n]) => `<div><span class="cn-n">${esc(k)}</span><span class="bar"><i style="width:${(n.uah / nets[0][1].uah) * 100}%"></i></span><b>${num(n.uah)} ₴</b><small>${Math.round((n.uah / tot) * 100)}% · ${n.n} ${plural(n.n, 'раз', 'рази', 'разів')} · чек ${num(n.uah / Math.max(1, n.n))} ₴ · ≈${num(n.l)} л · ост. ${esc(dayShort(n.last))}</small></div>`).join('')}</div></section>`);
  // витрата
  const odo = s.log.filter((r) => r.odometer != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  const o2 = odo.at(-1), o1 = [...odo].reverse().find((r) => r.date < (o2?.date || '') && o2.odometer - r.odometer > 300 && r.date >= '2025-01-01');
  let real = null;
  if (o1 && o2) {
    const l = m.fuel.filter((t) => t.d > o1.date && t.d <= o2.date).reduce((a, t) => a + (t.l || 0), 0);
    // без заправок між двома показами пробігу витрату не рахуємо: вийшло б «0,0 л на 100 км»
    if (l > 0) real = { l, km: o2.odometer - o1.odometer, per: (l / (o2.odometer - o1.odometer)) * 100, a: o1, b: o2 };
  }
  const since = o2 ? m.fuel.filter((t) => t.d > o2.date).reduce((a, t) => a + (t.l || 0), 0) : 0;
  html.push(`<section class="card"><h2>Витрата палива</h2>
    ${real ? `<div class="pfacts"><div><b>${real.per.toFixed(1).replace('.', ',')} л</b><span>на 100 км, ${esc(dayShort(real.a.date))} – ${esc(dayShort(real.b.date))}</span></div><div><b>${num(real.km)} км</b><span>≈${num(real.l)} л за цей час</span></div></div>`
      : `<div class="pfacts"><div><b>9,5 л</b><span>на 100 км, з твоїх слів</span></div><div><b>${o2 ? num(o2.odometer) : '–'}</b><span>останній пробіг${o2 ? `, ${esc(shortDate(o2.date))}` : ''}</span></div><div><b>≈${num((since / 9.5) * 100)} км</b><span>мав би проїхати з того часу (≈${num(since)} л)</span></div></div>
      <p class="muted small">Справжню витрату порахую, щойно буде свіжий пробіг: скинь боту число з приладки (наприклад «пробіг 162 300»). Далі вистачить пробігу раз на місяць-два: літри між двома показами / кілометри.</p>`}
  </section>`);
  // штрафи: статистика замість списку
  const F = m.fines;
  const FA = m.finesAll;
  const fSum = FA.reduce((a, t) => a + t.uah, 0);
  const byK = {};
  for (const f of F) { const k = (byK[f.fk[0]] ||= { label: f.fk[1], v: 0, n: 0 }); k.n += 1; k.v += f.uah; }
  const half = halfCount(F);
  const fy2 = {};
  for (const f of FA) { const y = (fy2[f.y] ||= { v: 0, n: 0 }); y.v += f.uah; if (f.m) y.n += 1; }
  const fLast = [...F].sort((a, b) => (a.d < b.d ? 1 : -1))[0];
  const fNow = F.filter((f) => f.y === yNow);
  const fDays = fLast ? Math.round((dayDate(todayKey()) - dayDate(fLast.d)) / 864e5) : null;
  const yRows = Object.keys(fy2).sort().reverse().map((y) => ({ label: `${y}${y === yNow ? ', поки' : ''}${fy2[y].n ? ` · ${fy2[y].n} ${plural(fy2[y].n, 'штраф', 'штрафи', 'штрафів')}` : ' · одна сума'}`, v: fy2[y].v }));
  const kRows = Object.values(byK).sort((a, b) => b.v - a.v).map((k) => ({ label: `${k.label} · ${k.n}`, v: k.v }));
  html.push(`<section class="card car-span car-fines"><h2>Штрафи</h2>
    <div class="pfacts">
      <div><b>${uah(fSum)}</b><span>усього з 2023</span></div>
      <div><b>${F.length}</b><span>${plural(F.length, 'штраф', 'штрафи', 'штрафів')} з банку з 2025, у середньому ${uah(F.length ? F.reduce((a, f) => a + f.uah, 0) / F.length : 0)}</span></div>
      <div><b>${fNow.length ? uah(fNow.reduce((a, f) => a + f.uah, 0)) : '0 ₴'}</b><span>за ${yNow}, ${fNow.length} ${plural(fNow.length, 'штраф', 'штрафи', 'штрафів')}</span></div>
      <div class="${fDays != null && fDays < 30 ? 'warn' : ''}"><b>${fLast ? `${num(fLast.uah)} ₴` : '–'}</b><span>${fLast ? `останній ${esc(dayShort(fLast.d))} (${fDays} ${plural(fDays, 'день', 'дні', 'днів')} тому), ${esc(fLast.fk[1])}` : 'штрафів з банку немає'}</span></div>
      <div><b>${half} з ${F.length}</b><span>оплачено за 10 днів зі знижкою 50%</span></div>
    </div>
    <div class="car-fstat">
      <div><h3>За роками</h3>${hbars(yRows, uah)}</div>
      <div><h3>За видом</h3>${kRows.length ? hbars(kRows, uah) : '<p class="empty">Немає штрафів з банку.</p>'}</div>
    </div>
    <p class="muted small">«ПДР, Monobank» це штрафи з камер і поліції, оплачені в застосунку банку; «Паркування» це оплата паркування в міському застосунку. Сума з комісією сервісу. За що саме кожен, банк не каже: деталі в Дії чи застосунку міста. До 2025 лише річні суми.</p></section>`);
  // утримання по роках
  const ys = Object.keys(m.years).sort().reverse();
  html.push(`<section class="card car-span car-years"><h2>Скільки коштує машина</h2>
    <p class="sub">З банку: усе, що пішло на машину, без купівлі. ${yNow}: ${uah(m.years[yNow]?.sum || 0)}, у середньому ${uah((m.years[yNow]?.sum || 0) / +todayKey().slice(5, 7))} на місяць.</p>
    <div class="cy cy-h"><span>Рік</span>${CAR_GROUPS.map(([, t]) => `<span>${t}</span>`).join('')}<span>Разом</span></div>
    ${ys.map((y) => { const r = m.years[y]; return `<div class="cy"><span>${esc(y)}${y === yNow ? ' <small>поки</small>' : ''}</span>${CAR_GROUPS.map(([g]) => `<span>${r[g] ? num(r[g]) : '–'}</span>`).join('')}<b>${num(r.sum)}</b></div>`; }).join('')}
    <p class="muted small">Лише операції з банку, без купівлі машини.</p></section>`);
  return [{ el: 'ch-car-fuel', type: 'bar', keys: mk, xFmt: (k) => `${k.slice(5, 7)}.${k.slice(2, 4)}`, label: 'Пальне',
    series: [{ label: 'Пальне', color: 'var(--hue)', values: mk.map((k) => Math.round(m.months[k].uah)) }],
    tip: (i) => { const x = m.months[mk[i]]; return `<b>${esc(mk[i].slice(5, 7))}.${esc(mk[i].slice(0, 4))}</b><br>${uah(x.uah)}<br>≈${num(x.l)} л${m.price[mk[i]] ? ` по ${String(m.price[mk[i]]).replace('.', ',')} ₴` : ''}`; } }];
}

// Малюнки в шапках Машини й Самоката: нейтральні SVG. Своє фото: поклади файл у dashboard/img/
// (до ~1200 px, стиснуто) і зміни src; credit це підпис поверх картинки.
const CAR_PHOTO = { src: '/img/car.svg', credit: '' };
const SCOOTER_PHOTO = { src: '/img/scooter.svg', credit: '' };
function renderCar() {
  const v = $('view-car');
  if (!v) return;
  if (state.car == null) { v.innerHTML = SKEL; return; }
  const s = carStats();
  const html = [];
  const car = s.car;
  const name = car ? [car.make, car.model].filter(Boolean).join(' ') || car.name : 'Машина';
  // перший екран: скільки коштує на місяць, пробіг, що наступне
  const cm = state.carmoney ? carMoneyModel() : null;
  const mNow = todayKey().slice(0, 7);
  let perMonth = null, split = [], next = [];
  if (cm) {
    const fullM = [...new Set(cm.tx.map((t) => t.mo))].filter((k) => k < mNow && k >= '2025-01').sort().slice(-6);
    if (fullM.length) {
      const g = {};
      for (const t of cm.tx) if (fullM.includes(t.mo)) g[t.g] = (g[t.g] || 0) + t.uah;
      perMonth = Object.values(g).reduce((a, x) => a + x, 0) / fullM.length;
      split = CAR_GROUPS.filter(([k]) => (g[k] || 0) / fullM.length >= 50).map(([k, t]) => [t, g[k] / fullM.length]).sort((a, b) => b[1] - a[1]);
    }
    const lastOf = (pred) => [...cm.tx].filter(pred).sort((a, b) => (a.d < b.d ? 1 : -1))[0];
    const addY = (d) => `${+d.slice(0, 4) + 1}${d.slice(4)}`;
    const ins = lastOf((t) => t.k === 'insurance' && t.uah > 0);
    if (ins) { const due = addY(ins.d); const left = Math.round((dayDate(due) - dayDate(todayKey())) / 86400000); next.push({ t: 'Страховка', v: left < 0 ? 'прострочена?' : `до ${shortDate(due)}`, sub: `оплачено ${dayShort(ins.d)}`, cls: left < 30 ? (left < 0 ? 'bad' : 'warn') : '' }); }
    const svc = lastOf((t) => t.g === 'service' && t.uah > 500);
    const svcLog = s.log.filter((r) => r.kind === 'service').sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    const svcD = [svc?.d, svcLog?.date].filter(Boolean).sort().at(-1);
    if (svcD) { const mo = Math.round((dayDate(todayKey()) - dayDate(svcD)) / 86400000 / 30.4); next.push({ t: 'Сервіс', v: mo >= 12 ? 'час на ТО' : `${mo} міс тому`, sub: `останній ${dayShort(svcD)}`, cls: mo >= 12 ? 'warn' : '' }); }
  }
  const odoDays = s.odo ? Math.round((dayDate(todayKey()) - dayDate(s.odo.date)) / 86400000) : null;
  const sentence = perMonth != null
    ? `Машина коштує в середньому <b>${uah(perMonth)}</b> на місяць за останні півроку${split.length ? `: ${split.slice(0, 3).map(([t, x]) => `${t.toLowerCase()} ${uah(x)}`).join(', ')}` : ''}.`
    : 'Скільки коштує машина на місяць, порахую з банку, щойно дані завантажаться.';
  // Картинка: CAR_PHOTO (img/car.svg), можна замінити своїм фото.
  html.push(`<section class="card pet-hero car-span car-hero">
    ${CAR_PHOTO.src ? `<figure class="vh-photo"><img src="${CAR_PHOTO.src}" alt="${esc(name)}" decoding="async">${CAR_PHOTO.credit ? `<figcaption>${CAR_PHOTO.credit}</figcaption>` : ''}</figure>` : ''}
    <div class="vh-body">
    <div class="ph"><span class="pet-ava">${icon('car')}</span>
      <div><h2 class="pn car">${esc(name)}</h2><p class="pm">${esc([car?.year, car?.data?.body, car?.data?.color, car?.engine, car?.fuel, car?.plate].filter(Boolean).join(' · '))}</p></div></div>
    <p class="car-sum">${sentence}</p>
    <div class="pfacts">
      <div><b>${perMonth != null ? uah(perMonth) : '–'}</b><span>на місяць, середнє за 6 міс.</span></div>
      <div class="${odoDays > 60 ? 'warn' : ''}"><b>${s.odo ? num(s.odo.odometer) : '–'}</b><span>${s.odo ? `км, ${odoDays > 60 ? `${Math.round(odoDays / 30.4)} міс тому` : esc(shortDate(s.odo.date))}` : 'пробіг'}</span></div>
      ${next.map((x) => `<div class="${x.cls}"><b>${esc(x.v)}</b><span>${esc(x.t)}, ${esc(x.sub)}</span></div>`).join('')}
    </div></div>
  </section>`);
  if (odoDays == null || odoDays > 60) html.push(`<div class="alert soft"><span class="ic">${icon('car')}</span><div><b>Скинь пробіг боту</b>Останній ${s.odo ? `${num(s.odo.odometer)} км ${esc(shortDate(s.odo.date))}` : 'невідомий'}. Одне число з приладки, і я порахую справжню витрату пального й нагадаю про ТО.</div></div>`);
  const moneyCharts = carMoneyCards(html, s);
  // Витрати за категоріями: лише записи в гривнях, інші валюти окремим рядком
  const isBuy = (r) => r.kind === 'other' && /купів|пригін/i.test(r.title || '');
  const buy = s.log.filter(isBuy).reduce((acc, r) => acc + Math.abs(+r.cost || 0), 0);
  const costs = s.log.filter((r) => r.cost != null && +r.cost !== 0 && !isBuy(r));
  const cur = {};
  for (const r of costs) { const k = r.currency || 'UAH'; cur[k] = (cur[k] || 0) + Math.abs(+r.cost); }
  const kinds = {};
  for (const r of costs.filter((r) => (r.currency || 'UAH') === 'UAH')) kinds[r.kind] = (kinds[r.kind] || 0) + Math.abs(+r.cost);
  const rows = Object.entries(kinds).map(([k, val]) => ({ label: CAR_KINDS[k] || k, v: val })).sort((a, b) => b.v - a.v);
  if (rows.length) {
    html.push(`<section class="card"><h2>Витрати на машину</h2>
      <p class="sub">Утримання ${uah(cur.UAH || 0)}${Object.entries(cur).filter(([k]) => k !== 'UAH').map(([k, val]) => ` · ${num(val)} ${esc(k)}`).join('')} за весь журнал${buy ? `, окремо купівля і пригін ${uah(buy)}` : ''}</p>
      ${hbars(rows, uah)}</section>`);
  }
  const years = {};
  for (const r of s.log) (years[String(r.date).slice(0, 4)] ||= []).push(r);
  const ys = Object.keys(years).sort().reverse();
  if (ys.length) {
    html.push(`<section class="card"><details class="car-log"><summary><h2>Журнал</h2><span class="muted small">${s.log.length} ${plural(s.log.length, 'запис', 'записи', 'записів')}</span></summary>${ys.map((y) => `<div class="fday"><h3>${esc(y)}<span>${years[y].length} ${plural(years[y].length, 'запис', 'записи', 'записів')}</span></h3>
      <ul class="txs">${years[y].map((r) => `<li>
        <span class="tb"><b>${esc(r.title || CAR_KINDS[r.kind] || '')}</b><small>${esc([dayShort(r.date), CAR_KINDS[r.kind], r.odometer ? `${num(r.odometer)} км` : '', r.liters ? `${String(r.liters).replace('.', ',')} л` : '', r.place].filter(Boolean).join(' · '))}</small></span>
        <span class="ta">${r.cost != null && +r.cost ? `${num(Math.abs(r.cost))} ${r.currency && r.currency !== 'UAH' ? esc(r.currency) : '₴'}` : ''}</span>
      </li>`).join('')}</ul></div>`).join('')}</details></section>`);
  } else {
    html.push('<section class="card"><h2>Журнал</h2><p class="empty">Записів ще немає.</p></section>');
  }
  html.push(`<p class="muted small know-hint">Новий запис: напиши Claude, наприклад «заправився 40 л за 2300, пробіг 187 400» або «ТО, заміна масла, 3500». Заправки й штрафи підтягуються з банку самі.</p>`);
  v.innerHTML = html.join('');
  secCharts.car = moneyCharts;
  drawSection('car');
}

// ---------- мій Mac: навантаження протягом дня, тижня й місяця (модуль /macload/macload.js) ----------
let macMod = null;
async function openMyMac(root) {
  const v = encodeURIComponent(APP_VERSION);
  if (!document.querySelector('link[data-mod="macload"]')) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" data-mod="macload" href="/macload/macload.css?v=${v}">`);
  try {
    macMod ||= await import(`/macload/macload.js?v=${v}`);
    const smp = sample('mac');
    if (root.isConnected) await macMod.show({ root, sb: smp ? offline : sb, mock: MOCK || smp, fake: smp ? demoData : fake });
  } catch (err) {
    root.innerHTML = `<p class="empty">Не вдалось відкрити: ${esc(err.message || err)}</p>`;
  }
}

function renderMac() {
  const v = $('view-mac');
  if (!v) return;
  v.innerHTML = `<div id="mac-my">${SKEL}</div>`;
  secCharts.mac = [];
  openMyMac($('mac-my'));
}

// Розділи-модулі: кожен у своїй теці /<sec>/<sec>.js з export show({ root, sb, mock, fake }) і стилями /<sec>/<sec>.css.
// Новий модуль: ключ сюди, назву в SECTION_TITLES, пункт у SIDE_GROUPS, іконку в ICONS; екран і адреса #<ключ> з'являються самі
const MODS = ['guide', 'sport', 'sleep', 'weight', 'habits', 'subs', 'tokens', 'fun', 'power', 'social', 'content', 'edu', 'study', 'gifts', 'utils', 'screen', 'recipes', 'video', 'talks', 'path'];
const VIEWS = ['today', 'trends', 'know', 'notes', 'meds', 'health', 'diary', 'pet', 'food', 'money', 'moneyx', 'car', 'mac', 'scooter', 'settings', ...MODS];
// Контейнер view-<розділ> для кожного розділу, якого немає в index.html: новий модуль index.html не чіпає
// (index.html після підключення бази схований від git, а модуль має жити в репозиторії). Колір розділу: клас hue-<розділ>.
{
  const host = $('view-today').parentElement;
  const last = $('view-settings');
  for (const v of VIEWS) {
    if ($(`view-${v}`)) continue;
    const el = document.createElement('div');
    el.id = `view-${v}`;
    el.className = `view hue-${v}`;
    el.hidden = true;
    host.insertBefore(el, last);
  }
}
const TAB_TITLES = { trends: 'Тренди', know: 'Знання', me: 'Я' };
const SECTION_TITLES = { guide: 'Путівник', content: 'Контент', edu: 'Навчання', study: 'Я вчуся', notes: 'Нотатки', recipes: 'Рецепти', meds: 'Аптечка', health: 'Лікарі', diary: 'Щоденник', pet: 'Улюбленець', food: 'Їжа', money: 'Гроші', budget: 'Бюджет', flows: 'Потоки', purchases: 'Покупки', capital: 'Капітал', ops: 'Операції', portfolio: 'Інвестиції', car: 'Машина', mac: 'Навантаження Mac', scooter: 'Самокат', settings: 'Налаштування', wellness: 'Здоров\'я', sport: 'Спорт', sleep: 'Сон', weight: 'Вага', habits: 'Звички', subs: 'Підписки', tokens: 'Токени', fun: 'Розваги', power: 'Світло', social: 'Соцмережі', gifts: 'Подарунки', utils: 'Комуналка', screen: 'Екран', video: 'Відео', talks: 'Розмови', path: 'Шлях' };
function todayTitle() {
  const t = fmtDayLong.format(dayDate(todayKey()));
  return t.charAt(0).toUpperCase() + t.slice(1);
}
// Коли сірі блоки SKEL змінює справжній вміст (дані доїхали), він плавно з'являється
function replayEnter(el) {
  el.classList.add('enter');
  clearTimeout(el._enter);
  el._enter = setTimeout(() => el.classList.remove('enter'), 700);
}
const skelWatch = new MutationObserver((recs) => {
  for (const r of recs) {
    if (![...r.removedNodes].some((n) => n.nodeType === 1 && (n.matches('.skel') || n.querySelector('.skel')))) continue;
    // гортання всередині розділу (разом зі скелетом прибрали й старий перемикач зі стрілками) не анімуємо:
    // інакше стрілки щоразу підстрибують на 6 px і блимають
    if ([...r.removedNodes].some((n) => n.nodeType === 1 && (n.matches('.navpair, .dn-arrows') || n.querySelector('.navpair, .dn-arrows')))) continue;
    const v = r.target.closest?.('.view');
    if (v && !v.querySelector('.skel')) replayEnter(v);
  }
});
function showView(id) {
  for (const v of VIEWS) {
    const el = $(`view-${v}`);
    const show = v === id;
    if (show && el.hidden) replayEnter(el);
    if (!el._watched) { el._watched = true; skelWatch.observe(el, { childList: true, subtree: true }); }
    el.hidden = !show;
  }
  // перемикач лишився на екрані (вкладки «Здоров'я», перемальований модуль): позицію тримає keepBar;
  // кнопка перемикача повела в інший розділ (рядок сховався разом зі старим розділом): як звичайний перехід
  if (keepTabs && !(keepEl?.isConnected && keepEl.offsetParent === null)) return;
  keepTabs = false;
  releaseHold();
  window.scrollTo({ top: 0 });
}
// Вкладки всередині розділу (Здоров'я, Розваги, Контент та інші tablist): рядок вкладок
// лишається на тому самому місці екрана, а якщо його вже прокрутили вище, стає під шапку. Нагору веде лише
// перехід в інший розділ. Щоб коротка вкладка чи скелет, поки вантажиться, не підтягували скрол, <main> тримає
// висоту, а при гортанні вгору віддає зайве, коли воно вже за нижнім краєм екрана.
// не лише tablist, а будь-який
// перемикач усередині розділу: стрілки днів і періодів (.navpair, .dn-arrows), стрічка днів, сегменти «День /
// Тиждень», чіпи, вкладки, а також свайп ліворуч-праворуч. Safari на iPhone не має scroll anchoring, тож без
// цього перемальований модуль (коротший чи зі скелетом) підтягував скрол.
const SWITCH = '#well-tabs, [role="tablist"], .navpair, .dn-arrows, .dn-strip, .daynav, [class*="-nav"], .seg, [class*="-seg"], [class*="-tabs"], [class*="chips"]';
let keepTabs = false, holdEl = null, keepEl = null;
const zoomF = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1;
function releaseHold() {
  if (holdEl) holdEl.style.minHeight = '';
  holdEl = null;
}
// зсув від анімацій появи (rise: translateY 6px) у предків: міряємо, де елемент стане, коли анімація скінчиться
//
function transY(el) {
  let ty = 0;
  for (let p = el; p && p !== document.body; p = p.parentElement) {
    const m = getComputedStyle(p).transform;
    if (m && m !== 'none') ty += new DOMMatrixReadOnly(m).m42;
  }
  return ty;
}
const restTop = (el) => el.getBoundingClientRect().top - transY(el);
// верх рядка без sticky: там, де він стоїть у потоці сторінки
function barTop(bar) {
  const s = bar.style.position;
  bar.style.position = 'static';
  const t = restTop(bar);
  bar.style.position = s;
  return t;
}
// exact: рядок лишається рівно там, де був, навіть якщо він уже вище шапки (свайп по графіку нижче)
function keepBar(bar, exact = false) {
  const main = document.querySelector('main');
  const view = bar.closest('.view');
  // модуль може перемалювати рядок наново: шукаємо його потім за розділом, першим класом і порядковим номером
  // (у розділі буває кілька однакових сегментів чи пар стрілок)
  const scope = bar.id ? document : view || main;
  const sel = bar.id ? `#${CSS.escape(bar.id)}` : bar.classList[0] ? `.${CSS.escape(bar.classList[0])}` : `[role="${bar.getAttribute('role')}"]`;
  const before = [...scope.querySelectorAll(sel)];
  const idx = before.indexOf(bar);
  const z = zoomF();
  const head = document.querySelector('#main > .top')?.getBoundingClientRect().bottom || 0;
  const want = exact ? barTop(bar) : Math.max(barTop(bar), head);
  main.style.minHeight = `${main.getBoundingClientRect().height / z}px`;
  holdEl = main;
  keepTabs = true;
  keepEl = bar;
  // після всіх обробників кліку, до наступного кадру: вміст уже новий, а намальованого стрибка ще не було.
  // Запасний таймер: у фоні rAF не приходить, і без нього keepTabs лишився б увімкненим (перехід у розділ не вів би нагору)
  let ran = false;
  const done = () => {
    if (ran) return;
    ran = true;
    keepTabs = false;
    keepEl = null;
    const after = [...scope.querySelectorAll(sel)];
    let nb = after.length === before.length ? after[idx] : null;
    if (!nb) nb = after.filter((n) => n.offsetParent !== null).sort((a, b) => Math.abs(barTop(a) - want) - Math.abs(barTop(b) - want))[0];
    if (!nb || nb.offsetParent === null) return;
    // координати й скрол у тих самих одиницях, на zoom ділимо лише висоту в стилі
    const y = Math.max(0, scrollY + barTop(nb) - want);
    main.style.minHeight = `${Math.max(0, (y - scrollY + innerHeight - main.getBoundingClientRect().top) / z)}px`;
    holdEl = main;
    scrollTo({ top: y, behavior: 'instant' });
  };
  requestAnimationFrame(done);
  setTimeout(done, 150);
}
// Тапнута кнопка лишається під пальцем: розділ
// перемальовується (одразу чи після запиту), а над кнопкою з'являється чи зникає вміст. Кнопку шукаємо знову за тегом,
// data-атрибутами й текстом (той самий вузол чи новий з тим самим підписом) і докручуємо сторінку до перемальовки.
// Змінився текст («Ще 5» → «Згорнути») чи сторінку прокрутив хтось інший: не втручаємось. «Гроші» тримають позицію самі.
const tapSig = (b) => `${b.tagName}|${Object.entries(b.dataset).map(([k, v]) => `${k}=${v}`).sort().join('&')}|${(b.getAttribute('aria-label') || b.textContent).replace(/\s+/g, ' ').trim().slice(0, 80)}`;
function holdTap(btn, view) {
  const sig = tapSig(btn), y0 = restTop(btn);
  let lastY = scrollY;
  const find = () => {
    if (btn.isConnected && btn.offsetParent !== null) return btn;
    const same = [...view.querySelectorAll(btn.tagName)].filter((x) => x.offsetParent !== null && tapSig(x) === sig);
    return same.sort((a, b) => Math.abs(a.getBoundingClientRect().top - y0) - Math.abs(b.getBoundingClientRect().top - y0))[0];
  };
  const mo = new MutationObserver(() => {
    if (Math.abs(scrollY - lastY) > 2) { mo.disconnect(); return; }
    const n = find();
    if (!n) return;
    const d = restTop(n) - y0;
    if (Math.abs(d) > 1) scrollBy(0, d);
    lastY = scrollY;
  });
  mo.observe(view, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
  setTimeout(() => mo.disconnect(), 2500);
}
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button, [role="tab"]');
  if (!btn || btn.disabled || btn.closest('dialog')) return;
  const bar = btn.closest(SWITCH);
  if (!bar) {
    // інша кнопка розділу (день на графіку, «показати ще»): лише не даємо коротшому вмісту підтягнути скрол
    const main = btn.closest('main');
    const view = btn.closest('.view');
    if (main && view) {
      main.style.minHeight = `${main.getBoundingClientRect().height / zoomF()}px`; holdEl = main;
      if (view.id !== 'view-money' && !btn.closest('[data-nohold]') && !btn.dataset.sec) holdTap(btn, view);
    }
    return;
  }
  if (!bar.closest('main')) return;
  if (btn.classList.contains('on') || btn.getAttribute('aria-selected') === 'true' || btn.hasAttribute('aria-current')) return;
  keepBar(bar);
}, true);
// свайп ліворуч-праворуч (День, Їжа, Світло, Екран, Гроші гортають ним дні й періоди): ловимо раніше за модуль
// і тримаємо найближчий до пальця перемикач там, де він був
{
  let sw = null;
  document.addEventListener('touchstart', (e) => {
    sw = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, el: e.target } : null;
  }, { passive: true, capture: true });
  document.addEventListener('touchend', (e) => {
    const s = sw; sw = null;
    if (!s || keepTabs) return;
    const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y;
    if (Math.abs(dx) <= 70 || Math.abs(dy) >= 45) return;
    const view = s.el.closest?.('main .view');
    if (!view || s.el.closest('dialog')) return;
    const bars = [...view.querySelectorAll(SWITCH)].filter((b) => b.offsetParent !== null);
    if (!bars.length) return;
    const dist = (b) => Math.abs(b.getBoundingClientRect().top - s.y);
    keepBar(bars.reduce((a, b) => (dist(b) < dist(a) ? b : a)), true);
  }, { passive: true, capture: true });
}
addEventListener('scroll', () => {
  if (!holdEl || keepTabs) return;
  const r = holdEl.getBoundingClientRect();
  const kids = [...holdEl.children].filter((c) => c.offsetParent !== null);
  const bottom = Math.max(r.top, ...kids.map((c) => c.getBoundingClientRect().bottom));
  if (bottom >= innerHeight) { releaseHold(); return; }
  const z = zoomF();
  const need = (innerHeight - r.top) / z;
  if (need < r.height / z - 1) holdEl.style.minHeight = `${need}px`;
}, { passive: true });

// Десктоп (від 1100 px): меню зліва з усіма розділами, «День» у три колонки. Телефон без змін.
const WIDE = matchMedia('(min-width: 1100px)');
const isWide = () => WIDE.matches;
// Розділи групами: група = один рядок з іконкою,
// розділи всередині як підпункти, відкрита лише одна група (акордеон). [ключ, назва, розділи, іконка групи з ICONS]
const SIDE_GROUPS = [
  ['start', 'Старт', ['guide'], 'guide'],
  ['body', 'Тіло', ['food', 'recipes', 'wellness', 'habits', 'screen'], 'g_body'],
  ['money', 'Гроші', ['money', 'budget', 'flows', 'purchases', 'capital', 'portfolio', 'subs', 'utils', 'ops'], 'money'],
  ['home', 'Дім', ['power', 'pet'], 'home'],
  ['move', 'Авто й техніка', ['car', 'scooter', 'mac'], 'car'],
  ['free', 'Дозвілля', ['fun', 'gifts'], 'fun'],
  ['notes', 'Записи', ['diary', 'notes', 'video', 'talks'], 'diary'],
  ['learn', 'Контент і навчання', ['content', 'social', 'edu', 'study', 'tokens'], 'edu'],
];
const SIDE_SECS = SIDE_GROUPS.flatMap((g) => g[2]);
const sideGroupOf = (sec) => SIDE_GROUPS.find((g) => g[2].includes(sec))?.[0] || null;
// у меню й «Знаннях» перший пункт групи «Гроші» зветься «Огляд», заголовок розділу лишається «Гроші»
const sideLabel = (s) => (s === 'money' ? 'Огляд' : SECTION_TITLES[s]);
// позначка в меню й «Знаннях»: розділ ще не підключено, всередині приклад
const sampleTag = (s) => (sample(s) ? '<small class="smp-tag" title="Розділ ще не підключено: усередині приклад з вигаданими даними">приклад</small>' : '');
// Плашка над непідключеним розділом: що це приклад і де інструкція
function sampleNote(sec) {
  const el = $('sample-note');
  if (!el) return;
  el.hidden = !sample(sec);
  if (el.hidden) return;
  const path = `docs/modules/${sec}.md`;
  const link = DOCS_URL ? `<a href="${esc(`${DOCS_URL}/${sec}.md`)}" target="_blank" rel="noopener noreferrer">${path}</a>` : `<code>${path}</code>`;
  el.innerHTML = `<b>Приклад з вигаданими даними. Розділ ще не підключено.</b><span>Як підключити: ${link}, потім додай «${esc(sec)}» у connected у config.js.</span>`;
}
const SIDE_OPEN = 'life.side.group';
let sideOpen = null, sideSecSeen;
try { sideOpen = localStorage.getItem(SIDE_OPEN) || null; } catch { /* */ }
// «Здоров'я» це п'ять вкладок: Сон, Спорт, Вага, Лікарі, Аптечка (щоденне першим); меню веде на останню відкриту
const WELL = ['sleep', 'sport', 'weight', 'health', 'meds'];
const WELL_TAB = 'life.well.tab';
const WELL_TITLES = { health: 'Лікарі', meds: 'Аптечка', sport: 'Спорт', sleep: 'Сон', weight: 'Вага' };
const sideKey = (sec) => (WELL.includes(sec) ? 'wellness' : sec);
function wellTabs(sec) {
  const el = $('well-tabs');
  el.hidden = !WELL.includes(sec);
  if (el.hidden) { $('well-now').hidden = true; return; }
  el.innerHTML = WELL.map((s) => `<button type="button" class="${s === sec ? 'on' : ''}" data-sec="${s}">${WELL_TITLES[s]}</button>`).join('');
  try { localStorage.setItem(WELL_TAB, sec); } catch { /* */ }
  wellNow();
}
// «Зараз» над вкладками «Здоров'я»: одна відповідь «як я відновлююсь» до будь-яких деталей:
// ніч, пульс спокою і HRV проти 14 днів, останнє тренування, найближчий запис до лікаря. Тап веде у вкладку.
function wellNow() {
  const el = $('well-now');
  el.hidden = $('well-tabs').hidden;
  if (el.hidden) return;
  if (!state.health && !state.healthLoading && !state.healthErr && !MOCK) loadHealth();
  const d = state.data || {};
  const chips = [];
  const n = lastNight(d);
  if (n) {
    const st = n.start ? bedtimeStatus(n.start) : null;
    chips.push({ sec: 'sleep', k: n.night === todayKey() ? 'Минула ніч' : `Ніч на ${dayShort(n.night)}`, v: `${hmShort(n.total)} год`, sub: `заснув ${timeOf(n.start)}${st ? ` · ${st.text}` : ''}`, cls: st?.cls || '' });
  } else chips.push({ sec: 'sleep', k: 'Минула ніч', v: '–', sub: 'ще не доїхала з годинника' });
  const days = (d.days || []).filter((x) => x.day <= todayKey());
  const avgOf = (f) => { const v = days.slice(-15, -1).map((x) => x[f]).filter((x) => x != null); return v.length >= 4 ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const rhr = lastValue(d, 'rhr'), hrv = lastValue(d, 'hrv');
  if (rhr || hrv) {
    const ar = avgOf('rhr'), ah = avgOf('hrv');
    const dr = rhr && ar ? rhr.rhr - ar : 0, dh = hrv && ah ? hrv.hrv - ah : 0;
    // гірше: пульс вище звичного на 4+ або HRV нижче на 15%+
    const bad = dr >= 4 || (ah && dh <= -0.15 * ah);
    const good = !bad && (dr <= -2 || (ah && dh >= 0.1 * ah));
    chips.push({ sec: 'sleep', k: 'Відновлення', v: bad ? 'гірше звичного' : good ? 'краще звичного' : 'як зазвичай', cls: bad ? 'warn' : good ? 'good' : '',
      sub: [rhr ? `пульс ${Math.round(rhr.rhr)}${ar ? ` (звично ${Math.round(ar)})` : ''}` : '', hrv ? `HRV ${Math.round(hrv.hrv)}${ah ? ` (${Math.round(ah)})` : ''}` : ''].filter(Boolean).join(' · ') });
  }
  const w = [...(d.workouts || [])].sort((a, b) => (a.start < b.start ? 1 : -1))[0];
  const today = days.find((x) => x.day === todayKey());
  if (w) {
    const ago = Math.round((dayDate(todayKey()) - dayDate(fmtDayKey.format(new Date(w.start)))) / 864e5);
    chips.push({ sec: 'sport', k: 'Останнє тренування', v: ago === 0 ? 'сьогодні' : ago === 1 ? 'вчора' : `${ago} дн. тому`, sub: `${w.name || 'Тренування'}${today?.steps ? ` · сьогодні ${num(today.steps)} кроків` : ''}`, cls: ago > 4 ? 'warn' : '' });
  } else chips.push({ sec: 'sport', k: 'Рух сьогодні', v: today?.steps ? `${num(today.steps)} кроків` : '–', sub: `мета ${num(STEPS_GOAL)}`, cls: today?.steps >= STEPS_GOAL ? 'good' : '' });
  const soon = Date.now() - 3 * 3600e3;
  const appt = (state.health?.appointments || []).filter((a) => !a.pet_id && a.status !== 'cancelled' && a.status !== 'done' && new Date(a.starts_at).getTime() >= soon)
    .sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1))[0];
  if (!sample('health')) chips.push(appt
    ? { sec: 'health', k: 'Наступний лікар', v: fmtApptDay.format(new Date(appt.starts_at)), sub: [appt.specialty, appt.clinic].filter(Boolean).join(' · ') }
    : { sec: 'health', k: 'Лікар', v: state.health ? 'записів немає' : '…', sub: state.health ? 'запис скажи боту' : '' });
  el.innerHTML = chips.map((c) => `<button type="button" class="wn ${c.cls || ''}" data-sec="${c.sec}"><span class="wn-k">${esc(c.k)}</span><b>${esc(c.v)}</b>${c.sub ? `<small>${esc(c.sub)}</small>` : ''}</button>`).join('');
}
// /#<розділ> одразу відкриває розділ: «Гроші» з вкладками, Mac, самокат, «Здоров'я» і будь-який модуль з MODS
// (новий модуль сюди дописувати не треба; #path відкриває вкладка «Я», бо «Шлях» живе там)
const startsInSection = () => [...MONEY_SECS, 'mac', 'scooter', 'wellness', ...MODS.filter((m) => m !== 'path')].includes(START_SEC.slice(1));
const modLoaded = {};
async function openMod(sec) {
  const v = encodeURIComponent(APP_VERSION);
  if (!document.querySelector(`link[data-mod="${sec}"]`)) document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" data-mod="${sec}" href="/${sec}/${sec}.css?v=${v}">`);
  const view = $(`view-${sec}`);
  if (!view.children.length) view.innerHTML = SKEL;
  try {
    modLoaded[sec] ||= await import(`/${sec}/${sec}.js?v=${v}`);
    const smp = sample(sec);
    await modLoaded[sec].show({ root: $(`view-${sec}`), sb: smp ? offline : sb, mock: MOCK || smp, fake: () => (smp ? demoData(sec) : fake(sec)), lib: { SCR_GROUPS, SCR_BROWSER, scrGroupOf, SCREEN_GOAL, STEPS_GOAL, BEDTIME_GOAL, scrAppsHtml, openNote: async (id) => { if (!state.notes) await loadNotes(); openNote(id); } } });
  } catch (err) {
    $(`view-${sec}`).innerHTML = `<p class="empty">Не вдалось відкрити розділ: ${esc(err.message || err)}</p>`;
  }
}
function buildSide() {
  const el = $('side-secs');
  el.innerHTML = SIDE_GROUPS.map(([k, t, secs, ic]) => `<div class="side-g" data-g="${k}">
    <button type="button" class="side-gh" data-sg="${k}" aria-expanded="false">${icon(ic)}<span>${t}</span><svg class="side-ch" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4"/></svg></button>
    <div class="side-gl">${secs.map((s) => `<button type="button" class="side-sec hue-${s}${sample(s) ? ' is-sample' : ''}" data-sec="${s}"><span>${sideLabel(s)}</span>${sampleTag(s)}</button>`).join('')}</div></div>`).join('');
  el.addEventListener('click', (e) => {
    const h = e.target.closest('[data-sg]');
    if (!h) return;
    // акордеон: відкрити цю групу й закрити решту, повторний тап закриває
    sideOpen = sideOpen === h.dataset.sg ? null : h.dataset.sg;
    try { if (sideOpen) localStorage.setItem(SIDE_OPEN, sideOpen); else localStorage.removeItem(SIDE_OPEN); } catch { /* */ }
    markSide();
  });
}
function markSide() {
  const cur = sideKey(state.section);
  // перейшов у розділ іншої групи: відкривається вона (а не та, що була відкрита)
  if (cur !== sideSecSeen) { sideSecSeen = cur; const g = sideGroupOf(cur); if (g) sideOpen = g; }
  document.querySelectorAll('.side-sec').forEach((b) => b.classList.toggle('active', b.dataset.sec === cur));
  document.querySelectorAll('.side-g').forEach((g) => {
    const open = sideOpen === g.dataset.g;
    g.classList.toggle('open', open);
    g.classList.toggle('has-active', !!g.querySelector('.side-sec.active'));
    g.querySelector('.side-gh').setAttribute('aria-expanded', open);
  });
  // на десктопі розділ видно в меню, тож «Знання» світиться лише на оглядовій сторінці
  if (isWide() && state.section) document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
}
WIDE.addEventListener('change', () => {
  if (isWide() && state.tab === 'know' && !state.section) setTab('today');
  render();
  markSide();
  if (state.section) drawSection(state.section);
});
function setTab(tab) {
  if (tab === 'know' && isWide()) tab = 'today';
  state.tab = tab;
  state.section = null;
  sampleNote(null);
  $('well-tabs').hidden = true;
  $('well-now').hidden = true;
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  showView(tab === 'me' ? 'path' : tab);
  $('back').hidden = true;
  $('view-title').textContent = tab === 'today' ? 'День' : TAB_TITLES[tab];
  if (tab === 'trends') charts.forEach(drawChart);
  if (tab === 'know') renderKnow();
  // вкладка «Я» (Шлях, гейміфікація): модуль dashboard/path/ у view-path
  if (tab === 'me') { history.replaceState(null, '', '#me'); openMod('path'); }
  markSide();
}
function openSection(sec) {
  if (sec === 'wellness') {
    let t = 'sleep';
    try { t = localStorage.getItem(WELL_TAB) || t; } catch { /* */ }
    sec = WELL.includes(t) ? t : 'sleep';
  }
  wellTabs(sec);
  if (sec !== 'settings') {
    state.tab = 'know';
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === 'know'));
  }
  state.section = sec;
  sampleNote(sec);
  markSide();
  $('back').hidden = false;
  $('view-title').textContent = sec === 'pet' ? (petOf()?.name || SECTION_TITLES.pet) : WELL.includes(sec) ? SECTION_TITLES.wellness : SECTION_TITLES[sec];
  if (sec === 'notes') {
    const scope = '';
    if (state.nscope !== scope) {
      state.nscope = scope;
      state.nf = { q: '', kind: '', source: '', collection: '', onlyNew: false };
      if ($('nf-q')) $('nf-q').value = '';
      state.notesShown = NOTES_PAGE;
    }
    $('view-notes').className = `view hue-${sec}`;
    showView('notes');
    if (state.notes) renderNotes(); else loadNotes();
    return;
  }
  showView(MONEY_SECS.includes(sec) ? (sample(sec) ? 'moneyx' : 'money') : sec);
  // адреса /#money відкриває «Гроші» одразу (старе посилання /money теж веде сюди), /#budget, /#portfolio тощо свій блок
  if (MONEY_SECS.includes(sec)) { history.replaceState(null, '', `#${sec}`); openMoney(sec); } else if (sec === 'mac' || sec === 'scooter' || MODS.includes(sec)) { history.replaceState(null, '', `#${sec}`); if (MODS.includes(sec)) openMod(sec); } else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  if (sec === 'meds' && !state.meds) loadMeds();
  if (sec === 'health') { if (state.health) renderHealth(); else loadHealth(); }
  if (sec === 'pet') {
    if (sample('pet') && !sample('health')) { if (state.healthDemo) renderPet(); else demoData('health').then((h) => { state.healthDemo = h; renderPet(); renderKnowAll(); }); }
    else if (state.health) renderPet(); else loadHealth();
  }
  if (sec === 'diary') { renderDiary(); if (!state.diary) loadDiary(); }
  if (VIEW_KEY[sec]) { const key = VIEW_KEY[sec]; EXTRA[key].render(); if (state[key] == null) loadExtra(key); }
  if (sec === 'mac') renderMac();
  if (sec === 'settings') { updateSettingsFresh(); loadSecurity(); renderDemoDb(); }
}
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  // повторний тап по «День» повертає до сьогодні
  if (b.dataset.tab === 'today' && state.tab === 'today' && !state.section && state.day) { setDay(todayKey()); return; }
  setTab(b.dataset.tab);
}));
$('back').addEventListener('click', () => setTab(state.tab));
buildSide();
// перехід усередині «Грошей» (наприклад до «Операцій»): меню, заголовок і адреса за блоком
for (const id of ['view-money', 'view-moneyx']) $(id).addEventListener('mny:view', (e) => {
  const sec = MONEY_SECS.includes(e.detail) ? e.detail : 'money';
  if (!MONEY_SECS.includes(state.section)) return;
  // перехід між підключеною вкладкою і прикладом: інший екземпляр модуля
  if (sample(sec) !== (id === 'view-moneyx')) { openSection(sec); return; }
  state.section = sec;
  sampleNote(sec);
  $('view-title').textContent = SECTION_TITLES[sec];
  history.replaceState(null, '', `#${sec}`);
  markSide();
});
$('open-settings').addEventListener('click', () => openSection('settings'));

// ---------- демо-режим ----------
// Увійти можна будь-коли одним тапом. Вихід з демо на пристрої, де є вхід в LIFE, теж виходить з акаунта:
// той, кому дали телефон подивитись демо, справжніх даних без посилання з пошти і коду не відкриє.
const hasRealSession = () => { try { return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)); } catch { return false; } };
const DEMO_SIGNOUT = 'life.demo.signout';
function enterDemo() {
  wipeLocal();
  try { localStorage.setItem(DEMO_FLAG, '1'); } catch { /* */ }
  location.replace('/');
}
function leaveDemo(signOut) {
  wipeLocal();
  try {
    localStorage.removeItem(DEMO_FLAG);
    if (signOut) localStorage.setItem(DEMO_SIGNOUT, '1');
  } catch { /* */ }
  location.replace('/');
}
function openDemoSheet() {
  const dlg = $('note-sheet');
  const guard = hasRealSession();
  dlg.dataset.id = 'demo';
  dlg.innerHTML = `<div class="sheet-in hue-sleep">
    <div class="sheet-bar"><span class="nmeta">Демо-режим</span><button type="button" class="close-btn" id="sheet-close" aria-label="Закрити">×</button></div>
    <h2>Усе тут вигадане</h2>
    <p class="lead">Сон, їжа, гроші, нотатки, лікарі, щоденник і машина в демо не справжні, а до бази не йде жодного запиту.</p>
    <p class="muted">${NO_DB ? 'Базу ще не підключено: впиши адресу проєкту Supabase і publishable key у config.local.js, тоді з\'явиться вхід.'
      : guard ? 'Вихід з демо на цьому пристрої виходить і з акаунта: далі знову посилання з пошти і код.' : 'Після виходу з\'явиться вхід.'}</p>
    <div class="nactions">${NO_DB ? '' : '<button type="button" class="btn primary" id="demo-exit">Вийти з демо</button>'}<button type="button" class="btn ghost" id="demo-stay">Лишитись</button></div>
  </div>`;
  $('sheet-close').addEventListener('click', () => dlg.close());
  $('demo-stay').addEventListener('click', () => dlg.close());
  $('demo-exit')?.addEventListener('click', () => leaveDemo(guard));
  if (!dlg.open) dlg.showModal();
}
// Посилання /?demo на сайті з базою: спершу питаємо, бо вхід у демо стирає збережене на пристрої
function askDemo() {
  const dlg = $('note-sheet');
  const guard = hasRealSession();
  dlg.dataset.id = 'demo';
  dlg.innerHTML = `<div class="sheet-in hue-sleep">
    <div class="sheet-bar"><span class="nmeta">Демо-режим</span><button type="button" class="close-btn" id="sheet-close" aria-label="Закрити">×</button></div>
    <h2>Відкрити демо?</h2>
    <p class="lead">Посилання просить показати LIFE з вигаданими даними.</p>
    <p class="muted">${guard ? 'Збережене на цьому пристрої зітреться, а вихід з демо виходить і з акаунта: далі знову посилання з пошти і код. Не відкривав це посилання сам: просто закрий.' : 'Збережене на цьому пристрої зітреться. Справжніх даних демо не показує.'}</p>
    <div class="nactions"><button type="button" class="btn primary" id="demo-yes">Відкрити демо</button><button type="button" class="btn ghost" id="demo-no">Ні</button></div>
  </div>`;
  $('sheet-close').addEventListener('click', () => dlg.close());
  $('demo-no').addEventListener('click', () => dlg.close());
  $('demo-yes').addEventListener('click', enterDemo);
  if (!dlg.open) dlg.showModal();
}
$('demo-btn').addEventListener('click', () => (DEMO ? openDemoSheet() : enterDemo()));
if (!DEMO && PARAMS.has('demo')) {
  const u = new URL(location.href);
  u.searchParams.delete('demo');
  history.replaceState(null, '', u.pathname + u.search + u.hash);
  askDemo();
}
$('demo-login')?.addEventListener('click', enterDemo);
if (DEMO) {
  document.documentElement.classList.add('demo');
  $('demo-btn').classList.add('on');
  $('demo-btn').setAttribute('aria-label', 'Демо-режим увімкнено. Вийти з демо');
}
$('refresh').addEventListener('click', refresh);

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (state.tab === 'trends' && !state.section) charts.forEach(drawChart); if (state.section) drawSection(state.section); }, 150);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || $('main').hidden) return;
  const age = state.fetchedAt ? Date.now() - new Date(state.fetchedAt).getTime() : Infinity;
  if (age > 5 * 60 * 1000) refresh();
});

// ---------- старт ----------
applyTheme(currentTheme());
try {
  const r = localStorage.getItem('life.range');
  if (r) state.range = r === 'all' ? 'all' : Number(r);
} catch { /* */ }

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

sb.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_OUT') { clearCache(); showLogin(); }
});

// ---------- автовихід ----------
// Без дій довше autoSignOutMin хвилин (config.js, за замовчуванням 60, 0 = вимкнено) дашборд виходить з акаунта на цьому
// пристрої і стирає збережене: забутий відкритим ноутбук чи телефон без блокування не тримає LIFE відкритим.
// Час останньої дії спільний для всіх вкладок (localStorage); вкладку, що спала у фоні, перевіряємо, щойно вона ожила.
const IDLE_MIN = (() => { const v = Number(CFG.autoSignOutMin ?? 60); return Number.isFinite(v) && v > 0 ? v : 0; })();
const IDLE_KEY = 'life.idle.at';
let idleTouched = 0;
const idleAt = () => { try { return Number(localStorage.getItem(IDLE_KEY)) || 0; } catch { return 0; } };
function idleTouch(force) {
  const now = Date.now();
  if (!force && now - idleTouched < 30e3) return;
  idleTouched = now;
  try { localStorage.setItem(IDLE_KEY, String(now)); } catch { /* */ }
}
const idleStale = () => { const at = idleAt(); return !!at && Date.now() - at > IDLE_MIN * 60e3; };
const idleMsg = () => `Вийшов сам: понад ${IDLE_MIN >= 60 && IDLE_MIN % 60 === 0 ? `${IDLE_MIN / 60} год` : `${IDLE_MIN} хв`} без дій. Увійди знову посиланням з пошти.`;
async function idleSignOut() {
  await signOutClean({ scope: 'local' });
  clearCache();
  showLogin(idleMsg());
}
function idleCheck() {
  if (!IDLE_MIN || MOCK || $('login').hidden === false) return;
  if (idleStale()) idleSignOut();
}
if (IDLE_MIN && !MOCK) {
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => { if (!idleStale()) idleTouch(); }, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') idleCheck(); });
  setInterval(idleCheck, 60e3);
}

// Без входу: демо (/demo/*.json, деплоїться)
if (MOCK) {
  state.data = await fake('data');
  state.fetchedAt = new Date().toISOString();
  $('login').hidden = true;
  $('main').hidden = false;
  state.notes = await fake('notes');
  state.notesAt = state.fetchedAt;
  state.meds = await fake('meds');
  state.medsAt = state.fetchedAt;
  state.health = await fake('health');
  state.healthAt = state.fetchedAt;
  state.diary = await fake('diary');
  state.diaryAt = state.fetchedAt;
  for (const key of Object.keys(EXTRA)) state[key] = await fake(key);
  if (DEMO) {
    // годинник «щойно надіслав», а прийомів їжі й вечірнього чек-іну пізніше за зараз ще не було
    const now = new Date(Date.now() - 7 * 60000).toISOString();
    state.data = { ...state.data, generated_at: now, last: { metrics: { heart_rate: now }, ingest_at: now } };
    state.data.checkins = state.data.checkins.filter((c) => !(c.day === todayKey() && c.kind === 'evening'));
    state.meals = state.meals.filter((m) => !notYet(m.at));
  }
  renderSettings();
  render();
  renderNotes();
  renderMeds();
  renderHealth();
  renderPet();
  setTab('today');
  if (startsInSection()) openSection(START_SEC.slice(1));
  if (START_SEC === '#me' || START_SEC === '#path') setTab('me');
} else {
  // «Вийти з акаунта» з демо: прибрати сесію на цьому пристрої і показати вхід
  let signOut = false;
  try { signOut = localStorage.getItem(DEMO_SIGNOUT) === '1'; localStorage.removeItem(DEMO_SIGNOUT); } catch { /* */ }
  if (signOut) await signOutClean({ scope: 'local' });
  const { data: { session } } = await sb.auth.getSession();
  // щойно прийшли з посилання з пошти (?code=): це свіжий вхід, старий час бездіяльності не рахуємо
  if (session && IDLE_MIN && idleStale() && !PARAMS.has('code')) await idleSignOut();
  else if (session) { idleTouch(true); gate(); }
  else showLogin();
}
