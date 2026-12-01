// LIFE «Подарунки»: два окремі блоки.
// 1) Дні народження: люди (gift_people), найближчі зверху, скільки днів лишилось, що кому вже дарував
//    (gift_ideas зі статусом given, given_to = ім'я чи relation людини). Дату можна додати чи змінити тут.
// 2) Подарунки: лише те, що точно можна подарувати (gift_ideas): універсальні з власних замовлень (тег «універсальний»)
//    і кілька речей з 3Д-друку. Бібліотека MakerWorld сюди більше не потрапляє.
// Дані: RPC gifts_overview(): {ideas, people}. Запис: gift_add(p), gift_set(id, p),
// gift_person_set(p). Демо: /demo/gifts.json (tools/demo_gifts.py).

const CACHE = 'life.gifts.v2';
const PREFS = 'life.gifts.prefs';

let root, sb, MOCK, fake;
let D = null;
let err = null;
const S = { kind: '', st: 'open', q: '', n: 24, add: false, giving: null, pedit: null, padd: false };
try { const p = JSON.parse(localStorage.getItem(PREFS) || '{}'); if (p.st) S.st = p.st; if (p.kind != null) S.kind = p.kind; } catch { /* */ }
const savePrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify({ st: S.st, kind: S.kind })); } catch { /* */ } };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// значення з даних у класі: лише [a-z0-9-]
const kls = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '');
const safeUrl = (u) => { const s = String(u ?? '').trim(); return /^(https?:\/\/|mailto:|tel:|#)/i.test(s) ? s : '#'; };
const num = (n) => (n == null ? '' : (Math.round(n * 100) / 100).toLocaleString('uk-UA', { maximumFractionDigits: n < 100 ? 2 : 0 }));
const uah = (n) => `${num(n)} ₴`;
const plural = (n, a, b, c) => { const m10 = n % 10, m100 = n % 100; return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? b : c; };
const MON = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру'];
const MONG = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];
const MONN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
const dmy = (iso) => { const d = new Date(iso); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const UNI = 'універсальний';

const STAT = { idea: 'Ідея', planned: 'У плані', bought: 'Куплено', given: 'Подаровано', skip: 'Не варто' };
const STATES = [['open', 'Актуальні'], ['planned', 'У плані'], ['bought', 'Куплено'], ['given', 'Подаровано'], ['skip', 'Не варто']];
const KINDS = { buy: 'Купити', print: 'Надрукувати', make: 'Зробити', experience: 'Враження' };
const SRC = { prom: 'Prom', aliexpress: 'AliExpress', makerworld: 'MakerWorld', rozetka: 'Rozetka' };
const SVG = {
  print: '<path d="M4.5 4.5h15M7 4.5v4h10v-4M12 8.5v3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.5 11.5h3l-1.5 2z" fill="currentColor"/><path d="M6 20.5h12M8 20.5v-3.5h8v3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  buy: '<path d="M5 8h14l-1.2 11.5H6.2zM9 8V6.5a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 9h17M12 9v11M12 9c-1.5-3.8-6-4.5-6-1.8C6 9 12 9 12 9zm0 0c1.5-3.8 6-4.5 6-1.8C18 9 12 9 12 9z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  cake: '<path d="M4.5 20.5h15v-7a2 2 0 0 0-2-2h-11a2 2 0 0 0-2 2zM4.5 15.5c1.5 1.3 3 1.3 4.5 0s3-1.3 4.5 0 3 1.3 4.5 0 1.5-.6 1.5-.6M8 11.5v-3M12 11.5v-3M16 11.5v-3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 6.5c-.8-.8-.5-1.8 0-2.5.5.7.8 1.7 0 2.5zM12 6.5c-.8-.8-.5-1.8 0-2.5.5.7.8 1.7 0 2.5zM16 6.5c-.8-.8-.5-1.8 0-2.5.5.7.8 1.7 0 2.5z" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const ic = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[k] || SVG.gift}</svg>`;

function prep(raw) {
  const ideas = (raw.ideas || []).map((i) => ({ ...i, for_whom: i.for_whom || [], occasions: i.occasions || [], tags: i.tags || [] }));
  return { ideas, people: raw.people || [] };
}
async function load() {
  try {
    let raw;
    if (MOCK) raw = await fake();
    else {
      const { data, error } = await sb.rpc('gifts_overview');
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

const isOpen = (i) => i.status === 'idea' || i.status === 'planned';
const isUni = (i) => i.tags.includes(UNI);
const priceOf = (i) => (i.kind === 'print' ? (i.print_g ? `≈${Math.round(i.print_g)} г пластику` : '') : i.price_uah ? uah(i.price_uah) : '');

// ---------- дні народження ----------
function today0() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function nextBday(p) {
  if (!p.month) return null;
  const now = today0();
  const mk = (y) => {
    // 29 лютого в невисокосний рік святкуємо 28-го
    const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
    return new Date(y, p.month - 1, p.month === 2 && p.day === 29 && !leap ? 28 : p.day);
  };
  let t = mk(now.getFullYear());
  if (t < now) t = mk(now.getFullYear() + 1);
  return { date: t, days: Math.round((t - now) / 864e5) };
}
const norm = (s) => String(s || '').trim().toLowerCase();
function givenTo(p) {
  const keys = [norm(p.name), norm(p.relation)].filter(Boolean);
  return D.ideas.filter((i) => i.status === 'given' && keys.includes(norm(i.given_to)))
    .sort((a, b) => String(b.given_at || '').localeCompare(String(a.given_at || '')));
}
function whenText(nb) {
  if (nb.days === 0) return 'сьогодні';
  if (nb.days === 1) return 'завтра';
  return `через ${nb.days} ${plural(nb.days, 'день', 'дні', 'днів')}`;
}
function bdayCard() {
  const P = D.people.map((p) => ({ ...p, nb: nextBday(p) }));
  const dated = P.filter((p) => p.nb).sort((a, b) => a.nb.days - b.nb.days);
  const undated = P.filter((p) => !p.nb);
  const first = dated[0];
  const lead = first
    ? `Найближчий: ${esc(first.name)}, ${first.nb.date.getDate()} ${MONG[first.nb.date.getMonth()]}, ${whenText(first.nb)}.`
    : 'Дат поки немає: додай їх нижче.';
  const soon = dated.filter((p) => p.nb.days <= 30).length;
  return `<section class="card gf-bd gf-full">
    <div class="gf-h"><h2>Дні народження</h2>
      <button type="button" class="gf-addbtn" data-padd aria-expanded="${S.padd}">${ic('plus')}Людина</button>
    </div>
    <p class="gf-lead">${lead}${soon > 1 ? ` За місяць ${soon} ${plural(soon, 'свято', 'свята', 'свят')}.` : ''}${undated.length ? ` Без дати: ${undated.length}.` : ''}</p>
    ${S.padd ? personForm(null) : ''}
    ${dated.length ? `<ul class="gf-people">${dated.map(personRow).join('')}</ul>` : ''}
    ${undated.length ? `<h3 class="gf-sub2">Без дати</h3><ul class="gf-people">${undated.map(personRow).join('')}</ul>` : ''}
    ${P.length ? '' : '<p class="gf-note">Людей ще немає.</p>'}
  </section>`;
}
function personRow(p) {
  const g = givenTo(p);
  const nb = p.nb;
  const age = nb && p.year ? nb.date.getFullYear() - p.year : null;
  const edit = S.pedit === p.id;
  const near = nb && nb.days <= 14;
  return `<li class="gf-person${near ? ' is-near' : ''}${nb ? '' : ' no-date'}">
    <span class="gf-av" aria-hidden="true">${nb && nb.days === 0 ? ic('cake') : esc(p.name.slice(0, 1).toUpperCase())}</span>
    <div class="gf-pb">
      <span class="gf-pn">${esc(p.name)}${p.relation && norm(p.relation) !== norm(p.name) ? `<em>${esc(p.relation)}</em>` : ''}</span>
      <span class="gf-pd">${nb ? `${p.approx ? '≈ ' : ''}${p.day} ${MONG[p.month - 1]}${age ? `, виповниться ${age}` : ''}` : 'дати немає'}</span>
      ${g.length ? `<span class="gf-pg">${ic('gift')}Дарував: ${g.slice(0, 3).map((i) => `${esc(i.title)}${i.given_at ? ` (${MON[new Date(i.given_at).getMonth()]} ${new Date(i.given_at).getFullYear()})` : ''}`).join(', ')}</span>` : ''}
      ${p.approx && p.note ? `<span class="gf-pnote">${esc(p.note)}</span>` : ''}
    </div>
    <div class="gf-pr">
      ${nb ? `<b class="gf-days">${nb.days === 0 ? 'сьогодні' : nb.days}</b>${nb.days ? `<span class="gf-dl">${nb.days === 1 ? 'завтра' : plural(nb.days, 'день', 'дні', 'днів')}</span>` : ''}`
        : `<button type="button" class="gf-pbtn pri" data-pedit="${p.id}">Додати дату</button>`}
      ${nb ? `<button type="button" class="gf-pbtn" data-pedit="${p.id}">${p.approx ? 'Уточнити' : 'Змінити'}</button>` : ''}
    </div>
    ${edit ? personForm(p) : ''}
  </li>`;
}
function personForm(p) {
  const m = p?.month || '', d = p?.day || '';
  return `<form class="gf-pform" data-pform="${p ? esc(p.id) : ''}">
    ${p ? '' : '<input name="name" placeholder="Ім\'я" maxlength="60" required autocomplete="off">'}
    <input name="relation" placeholder="Хто це (брат, друг…)" maxlength="60" value="${esc(p?.relation || '')}" autocomplete="off">
    <select name="day" aria-label="День"><option value="">день</option>${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${d === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>
    <select name="month" aria-label="Місяць"><option value="">місяць</option>${MONN.map((t, i) => `<option value="${i + 1}" ${m === i + 1 ? 'selected' : ''}>${t}</option>`).join('')}</select>
    <input name="year" type="number" inputmode="numeric" min="1900" max="${new Date().getFullYear()}" placeholder="Рік (не обов'язково)" value="${p?.year || ''}">
    <div class="gf-pfa"><button type="submit">Зберегти</button><button type="button" data-pcancel>Скасувати</button>${p ? `<button type="button" class="gf-hide" data-phide="${p.id}">Прибрати зі списку</button>` : ''}</div>
    ${p?.note && !p.approx ? `<p class="gf-pnote">${esc(p.note)}</p>` : ''}
  </form>`;
}

// ---------- подарунки ----------
function filtered() {
  const q = S.q.trim().toLowerCase();
  return D.ideas.filter((i) => {
    if (S.st === 'open' ? !isOpen(i) : i.status !== S.st) return false;
    if (S.kind === 'uni' && !isUni(i)) return false;
    if (S.kind === 'print' && i.kind !== 'print') return false;
    if (S.kind === 'buy' && i.kind === 'print') return false;
    if (q && !`${i.title} ${i.why || ''} ${i.note || ''} ${i.tags.join(' ')} ${i.for_whom.join(' ')} ${i.given_to || ''}`.toLowerCase().includes(q)) return false;
    return true;
  }).sort((a, b) => (a.status === 'planned' ? 0 : 1) - (b.status === 'planned' ? 0 : 1) || isUni(b) - isUni(a) || (a.price_uah || 0) - (b.price_uah || 0));
}
function giftsCard() {
  const base = D.ideas.filter((i) => (S.st === 'open' ? isOpen(i) : i.status === S.st));
  const stCount = Object.fromEntries(STATES.map(([k]) => [k, D.ideas.filter((i) => (k === 'open' ? isOpen(i) : i.status === k)).length]));
  const kinds = [['', 'Усе', base.length], ['uni', 'Універсальні', base.filter(isUni).length], ['buy', 'Купити', base.filter((i) => i.kind !== 'print').length], ['print', 'Надрукувати', base.filter((i) => i.kind === 'print').length]];
  const list = filtered();
  const shown = list.slice(0, S.n);
  const uni = D.ideas.filter((i) => isOpen(i) && isUni(i));
  const cheap = uni.filter((i) => i.price_uah).map((i) => i.price_uah);
  return `<section class="card gf-ideas gf-full">
    <div class="gf-h"><h2>Подарунки</h2>
      <div class="gf-seg">${STATES.map(([k, t]) => `<button type="button" data-st="${k}" class="${S.st === k ? 'on' : ''}">${t}${stCount[k] ? ` <span>${stCount[k]}</span>` : ''}</button>`).join('')}</div>
      <button type="button" class="gf-addbtn" data-addform aria-expanded="${S.add}">${ic('plus')}Додати</button>
    </div>
    ${uni.length ? `<p class="gf-lead">${uni.length} ${plural(uni.length, 'універсальний подарунок', 'універсальні подарунки', 'універсальних подарунків')} під рукою${cheap.length ? `, від ${uah(Math.min(...cheap))} до ${uah(Math.max(...cheap))} за штуку` : ''}: те, що ти вже замовляв і роздаєш.</p>` : ''}
    ${S.add ? addForm() : ''}
    <div class="gf-filters">
      <div class="gf-chips gf-kinds">${kinds.map(([k, t, n]) => `<button type="button" data-kind="${k}" class="${S.kind === k ? 'on' : ''}">${t}${n ? ` <span>${n}</span>` : ''}</button>`).join('')}</div>
      ${D.ideas.length > 12 ? `<input type="search" class="gf-q" data-q placeholder="Пошук" value="${esc(S.q)}">` : ''}
    </div>
    ${shown.length ? `<div class="gf-grid">${shown.map(idea).join('')}</div>` : `<p class="gf-note">${D.ideas.length ? 'Тут порожньо.' : 'Подарунків ще немає: додай перший.'}</p>`}
    ${list.length > shown.length ? `<button type="button" class="gf-more" data-more>Показати ще ${Math.min(24, list.length - shown.length)} з ${list.length - shown.length}</button>` : ''}
    <datalist id="gf-people">${D.people.map((p) => `<option value="${esc(p.name)}">`).join('')}</datalist>
  </section>`;
}
function idea(i) {
  const pr = priceOf(i);
  const giving = S.giving === i.id;
  const acts = i.status === 'idea' ? [['planned', 'У план'], ['given', 'Подарував'], ['skip', 'Не варто']]
    : i.status === 'planned' ? [['bought', i.kind === 'print' ? 'Надрукував' : 'Купив'], ['given', 'Подарував'], ['idea', 'З плану']]
      : i.status === 'bought' ? [['given', 'Подарував'], ['planned', 'Назад у план']]
        : [['idea', 'Повернути']];
  const tags = i.tags.filter((t) => t !== UNI && t !== '3д');
  const qty = Number(i.qty_bought) > 1 ? `купував ${Number(i.qty_bought)} шт.` : '';
  return `<article class="gf-card st-${kls(i.status)}">
    <${i.url ? `a href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer"` : 'span'} class="gf-img">${i.img ? `<img src="${esc(i.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-drop>` : ''}<span class="gf-ph">${ic(i.kind === 'print' ? 'print' : 'buy')}</span>${i.status !== 'idea' ? `<span class="gf-badge">${STAT[i.status]}</span>` : isUni(i) ? '<span class="gf-badge uni">Універсальний</span>' : ''}</${i.url ? 'a' : 'span'}>
    <div class="gf-b">
      <span class="gf-t">${esc(i.title)}</span>
      <span class="gf-m">${ic(i.kind === 'print' ? 'print' : 'buy')}${KINDS[i.kind] || ''}${pr ? ` · <b>${esc(pr)}</b>` : ''}${SRC[i.source] ? ` · ${SRC[i.source]}` : ''}${qty ? ` · ${qty}` : ''}</span>
      ${i.why ? `<p class="gf-why">${esc(i.why)}</p>` : ''}
      ${i.status === 'given' ? `<p class="gf-given">${ic('gift')}${i.given_to ? esc(i.given_to) : 'Подаровано'}${i.given_at ? `, ${dmy(i.given_at)}` : ''}</p>` : ''}
      ${tags.length ? `<div class="gf-tags">${tags.map((t) => `<span>${esc(t)}</span>`).join('')}</div>` : ''}
      ${giving ? `<form class="gf-give" data-give="${i.id}"><input name="to" list="gf-people" placeholder="Кому подарував" maxlength="60" autocomplete="off"><button type="submit">Зберегти</button><button type="button" data-givex>Скасувати</button></form>`
        : `<div class="gf-acts">${acts.map(([s, t]) => `<button type="button" data-set="${esc(i.id)}" data-to="${esc(s)}" class="${s === 'given' ? 'pri' : ''}">${t}</button>`).join('')}</div>`}
    </div>
  </article>`;
}
function addForm() {
  return `<form class="gf-add" data-add>
    <input name="title" placeholder="Що подарувати" maxlength="200" required autocomplete="off">
    <select name="kind">${Object.entries(KINDS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select>
    <input name="price" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Ціна, ₴">
    <input name="url" type="url" placeholder="Посилання (https://…)">
    <input name="note" placeholder="Нотатка: для кого, чому" maxlength="500">
    <label class="gf-chk"><input type="checkbox" name="uni" checked> Універсальний: підійде майже будь-кому</label>
    <button type="submit">Додати подарунок</button>
  </form>`;
}

// ---------- рендер ----------
function render() {
  if (!root) return;
  if (!D) {
    root.innerHTML = err ? `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>` : '<div class="skel" aria-busy="true" aria-label="Завантажую"><i></i><i></i><i></i></div>';
    return;
  }
  root.innerHTML = `<div class="gf">
    ${err ? `<p class="gf-warn">${esc(err)}</p>` : ''}
    <div class="gf-layout">
      ${bdayCard()}
      ${giftsCard()}
    </div>
    <p class="gf-foot">Люди й подарунки лежать у базі LIFE (gift_people, gift_ideas), їх може дописувати й бот. Дати з позначкою «≈» взято з календаря чи щоденника, їх варто уточнити. Ціна за штуку з твого замовлення.</p>
  </div>`;
}
function swap(sel, html) {
  const el = root.querySelector(sel);
  if (!el) { render(); return; }
  el.outerHTML = html;
}
function keepFocus(attr, fn) {
  const q = root.querySelector(`[${attr}]`);
  const pos = q && q === document.activeElement ? q.selectionStart : null;
  fn();
  if (pos != null) { const n = root.querySelector(`[${attr}]`); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }
}
const bdSwap = () => swap('.gf-bd', bdayCard());
const ideasSwap = () => keepFocus('data-q', () => swap('.gf-ideas', giftsCard()));

async function setStatus(id, status, extra = {}) {
  const i = D.ideas.find((x) => x.id === id);
  if (!i) return;
  const old = { ...i };
  Object.assign(i, { status }, extra);
  if (status === 'given' && !i.given_at) i.given_at = new Date().toISOString().slice(0, 10);
  S.giving = null;
  ideasSwap();
  bdSwap();
  if (MOCK) return;
  const { data, error } = await sb.rpc('gift_set', { p_id: id, p: { status, ...extra } });
  if (error || !data?.ok) { Object.assign(i, old); err = `Не збережено: ${error?.message || 'помилка'}`; render(); }
}
async function addIdea(p) {
  if (MOCK) {
    D.ideas.unshift({ id: Date.now(), status: 'idea', for_whom: [], occasions: [], tags: p.tags || [], kind: p.kind || 'buy', title: p.title, url: p.url, price_uah: p.price_uah, source: 'manual', note: p.note });
    S.add = false;
    render();
    return;
  }
  const { data, error } = await sb.rpc('gift_add', { p });
  if (error || !data?.ok) { err = `Не додано: ${error?.message || data?.error || 'помилка'}`; render(); return; }
  S.add = false;
  await load();
}
async function savePerson(p) {
  const ERR = { date: 'такої дати немає', year: 'рік не схожий на справжній', name: 'потрібне ім\'я' };
  if (MOCK) {
    if (p.id) {
      const x = D.people.find((y) => y.id === p.id);
      if (p.hidden) D.people = D.people.filter((y) => y !== x);
      else Object.assign(x, { relation: p.relation ?? x.relation, month: p.month ?? null, day: p.day ?? null, year: p.year ?? null, approx: false });
    } else D.people.push({ id: Date.now(), name: p.name, relation: p.relation, month: p.month, day: p.day, year: p.year, approx: false });
    S.pedit = null; S.padd = false;
    bdSwap(); ideasSwap();
    return;
  }
  const { data, error } = await sb.rpc('gift_person_set', { p });
  if (error || !data?.ok) { err = `Не збережено: ${error?.message || ERR[data?.error] || 'помилка'}`; render(); return; }
  S.pedit = null; S.padd = false;
  await load();
}

function bind() {
  root.addEventListener('click', (e) => {
    const t = e.target.closest('[data-st], [data-kind], [data-more], [data-set], [data-givex], [data-addform], [data-padd], [data-pedit], [data-pcancel], [data-phide]');
    if (!t || !D) return;
    const d = t.dataset;
    if (d.st) { S.st = d.st; S.n = 24; savePrefs(); ideasSwap(); }
    else if (d.kind != null) { S.kind = d.kind; S.n = 24; savePrefs(); ideasSwap(); }
    else if (d.more != null) { S.n += 24; ideasSwap(); }
    else if (d.set) {
      const id = +d.set;
      if (d.to === 'given') { S.giving = id; ideasSwap(); root.querySelector(`[data-give="${id}"] input`)?.focus(); }
      else setStatus(id, d.to);
    } else if (d.givex != null) { S.giving = null; ideasSwap(); }
    else if (d.addform != null) { S.add = !S.add; ideasSwap(); if (S.add) root.querySelector('[data-add] input')?.focus(); }
    else if (d.padd != null) { S.padd = !S.padd; S.pedit = null; bdSwap(); if (S.padd) root.querySelector('[data-pform=""] input')?.focus(); }
    else if (d.pedit) { S.pedit = S.pedit === +d.pedit ? null : +d.pedit; S.padd = false; bdSwap(); }
    else if (d.pcancel != null) { S.pedit = null; S.padd = false; bdSwap(); }
    else if (d.phide) { if (confirm('Прибрати людину зі списку днів народження?')) savePerson({ id: +d.phide, hidden: true }); }
  });
  root.addEventListener('input', (e) => {
    if (e.target.matches('[data-q]')) { S.q = e.target.value; S.n = 24; ideasSwap(); }
  });
  root.addEventListener('submit', (e) => {
    const f = e.target;
    e.preventDefault();
    if (f.matches('[data-give]')) setStatus(+f.dataset.give, 'given', { given_to: f.elements.to.value.trim() || null });
    else if (f.matches('[data-add]')) {
      const title = f.elements.title.value.trim();
      if (!title) return;
      const url = f.elements.url.value.trim();
      addIdea({ title, kind: f.elements.kind.value, price_uah: f.elements.price.value || null, url: /^https:\/\//.test(url) ? url : null, note: f.elements.note.value.trim() || null, tags: f.elements.uni.checked ? [UNI] : [] });
    } else if (f.matches('[data-pform]')) {
      const el = f.elements;
      const month = el.month.value ? +el.month.value : null, day = el.day.value ? +el.day.value : null;
      if ((month == null) !== (day == null)) { err = 'Вибери і день, і місяць (або жодного).'; render(); return; }
      const p = { relation: el.relation.value.trim(), month, day, year: el.year.value ? +el.year.value : null };
      if (f.dataset.pform) p.id = +f.dataset.pform;
      else { p.name = el.name.value.trim(); if (!p.name) return; }
      err = null;
      savePerson(p);
    }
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
  try { localStorage.removeItem(CACHE); localStorage.removeItem('life.gifts.v1'); } catch { /* */ }
  D = null;
}
