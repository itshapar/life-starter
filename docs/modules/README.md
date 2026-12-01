# Як додати свій модуль

Модуль = таблиця в базі, функція для дашборда, інструмент для бота, розділ у дашборді й демо-дані. Нижче вісім кроків і повний приклад «Книжки» (одна таблиця): його SQL перевірено на чистому Postgres з міграціями стартера, 28 перевірок з 28.

Готові розділи з оригіналу (гроші, світло, екран тощо) описано поруч: `docs/modules/<розділ>.md`. Там сказано, що вони показують, які дані чекає дашборд і що для них знадобиться.

Скажи Claude Code: «Додай модуль Книжки за `docs/modules/README.md`», і він пройде ці кроки. Нижче те, що він має зробити і що варто перевірити тобі. Закладай на простий модуль, як цей, 1-2 години разом з перевіркою.

## Правила, без яких модуль не пускати

- Таблиця з RLS і `revoke all on <таблиця> from anon, authenticated`. Браузер таблицю не бачить взагалі.
- Кожна функція: `security definer`, `set search_path = ''`, імена з `public.`, у кінці `revoke all on function ... from public, anon, authenticated` (інакше Postgres дасть її виконувати всім). Міграція ядра закриває права за замовчуванням для нового від `postgres`, але це страховка, а не заміна: revoke у міграції модуля пиши завжди.
- Функцію для дашборда відкривай лише `grant execute ... to authenticated`, і перший її рядок `if not public.is_owner() then raise exception 'forbidden'`.
- Бот пише лише через `agent_<дія>(p jsonb)`: функція сама перевіряє кожне поле і повертає `{ok: false, error}` зрозумілим текстом. Вільного SQL і мережі бот не отримує.
- Демо лише вигадане. Ключі зовнішніх сервісів лише в секретах функцій чи Vault, не в коді й не в адресі.
- Трекінг на хвилину в день: якщо модуль вимагає більше, спершу подумай, чи він потрібен.

## 1. Міграція: таблиця і права

Файл `supabase/migrations/<час>_books.sql`, де `<час>` дає `date +%Y%m%d%H%M%S` (наприклад `20270115093012_books.sql`). Поточний час іде після всіх міграцій стартера і не збіжеться з тими, що прийдуть з оновленнями стартера.

```sql
-- LIFE starter: модуль «Книжки». Що читаю, скільки сторінок, що дочитав.
-- Таблиця books; дашборд кличе books_overview(); бот пише через agent_save_book(p).

create table if not exists public.books (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 1 and 200),
  author text check (length(author) <= 120),
  status text not null default 'reading' check (status in ('want', 'reading', 'done', 'dropped')),
  pages int check (pages between 1 and 5000),
  page int check (page between 0 and 5000),
  rating int check (rating between 1 and 5),
  started_on date,
  finished_on date,
  note text check (length(note) <= 500),
  source text not null default 'telegram',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.books is 'Книжки: що читаю (reading), хочу (want), дочитав (done), кинув (dropped). page = де зупинився.';
alter table public.books enable row level security;
revoke all on public.books from anon, authenticated;
```

Політик RLS не треба: без них таблицю не читає ніхто, крім функцій `security definer`. Так і задумано.

## 2. Функція для дашборда

Одна функція віддає все для розділу одним пакетом. Форма відповіді = форма демо-файлу з кроку 6.

```sql
create or replace function public.books_overview()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $fn$
begin
  if not public.is_owner() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'books', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'title', b.title, 'author', b.author, 'status', b.status,
        'pages', b.pages, 'page', b.page, 'rating', b.rating,
        'started_on', b.started_on, 'finished_on', b.finished_on, 'note', b.note)
      order by b.status = 'reading' desc, coalesce(b.finished_on, b.started_on) desc nulls last, b.id desc)
      from public.books b), '[]'::jsonb),
    'year_done', (select count(*) from public.books b
                  where b.status = 'done' and b.finished_on >= date_trunc('year', public.life_today())::date));
end;
$fn$;
```

Відповідь: `{books: [{id, title, author, status, pages, page, rating, started_on, finished_on, note}], year_done}`.

## 3. Функція для бота

Додає книжку або оновлює наявну (за `id` чи точною назвою без урахування регістру). Кожне поле перевіряється до запису, помилка повертається текстом, щоб агент переказав її людині.

```sql
create or replace function public.agent_save_book(p jsonb)
returns jsonb
language plpgsql security definer
set search_path = ''
as $fn$
declare
  v_today date := public.life_today();
  v_id bigint;
  v_title text := nullif(trim(p ->> 'title'), '');
  v_status text := nullif(p ->> 'status', '');
  v_page int;
  v_pages int;
  v_rating int;
  r public.books;
begin
  if jsonb_typeof(p) is distinct from 'object' then
    return jsonb_build_object('ok', false, 'error', 'expected an object');
  end if;
  begin
    v_id := (p ->> 'id')::bigint;
    v_page := (p ->> 'page')::int;
    v_pages := (p ->> 'pages')::int;
    v_rating := (p ->> 'rating')::int;
  exception when others then
    return jsonb_build_object('ok', false, 'error', 'id, page, pages, rating must be integers');
  end;
  if v_status is not null and v_status not in ('want', 'reading', 'done', 'dropped') then
    return jsonb_build_object('ok', false, 'error', 'status: want, reading, done, dropped');
  end if;
  if length(v_title) > 200 or length(p ->> 'author') > 120 or length(p ->> 'note') > 500 then
    return jsonb_build_object('ok', false, 'error', 'too long: title 200, author 120, note 500');
  end if;
  if v_page not between 0 and 5000 or v_pages not between 1 and 5000 or v_rating not between 1 and 5 then
    return jsonb_build_object('ok', false, 'error', 'page 0-5000, pages 1-5000, rating 1-5');
  end if;

  if v_id is null and v_title is not null then
    select b.id into v_id from public.books b
    where lower(b.title) = lower(v_title) order by b.status = 'done', b.id desc limit 1;
  end if;

  if v_id is null then
    if v_title is null then
      return jsonb_build_object('ok', false, 'error', 'title is required for a new book');
    end if;
    insert into public.books (title, author, status, pages, page, rating, note, started_on, finished_on)
    values (v_title, nullif(trim(p ->> 'author'), ''), coalesce(v_status, 'reading'), v_pages, v_page, v_rating,
            nullif(trim(p ->> 'note'), ''),
            case when coalesce(v_status, 'reading') in ('reading', 'done') then v_today end,
            case when v_status = 'done' then v_today end)
    returning * into r;
  else
    update public.books b set
      title = coalesce(v_title, b.title),
      author = coalesce(nullif(trim(p ->> 'author'), ''), b.author),
      status = coalesce(v_status, b.status),
      pages = coalesce(v_pages, b.pages),
      page = coalesce(v_page, case when v_status = 'done' then coalesce(v_pages, b.pages) end, b.page),
      rating = coalesce(v_rating, b.rating),
      note = coalesce(nullif(trim(p ->> 'note'), ''), b.note),
      started_on = coalesce(b.started_on, case when v_status in ('reading', 'done') then v_today end),
      finished_on = case when v_status = 'done' then coalesce(b.finished_on, v_today)
                         when v_status in ('want', 'reading') then null else b.finished_on end,
      updated_at = now()
    where b.id = v_id
    returning * into r;
    if r.id is null then
      return jsonb_build_object('ok', false, 'error', 'no book with this id');
    end if;
  end if;
  if r.page > r.pages then
    raise exception 'page % is beyond % pages', r.page, r.pages;
  end if;
  return jsonb_build_object('ok', true, 'book', to_jsonb(r) - 'source' - 'created_at' - 'updated_at',
    'reading', (select coalesce(jsonb_agg(b.title order by b.id), '[]'::jsonb) from public.books b where b.status = 'reading'));
end;
$fn$;

revoke all on function public.books_overview(), public.agent_save_book(jsonb) from public, anon, authenticated;
grant execute on function public.books_overview() to authenticated;
```

`raise exception` у кінці відкочує запис цілком: сторінка більша за обсяг книжки не збережеться. Боту `grant` не потрібен: функція бота ходить у базу службовим підключенням (`SUPABASE_DB_URL`), а з браузера `agent_save_book` недоступна.

## 4. Інструмент бота

`supabase/functions/telegram/prompt.ts`, у масив `TOOLS`:

```ts
  {
    name: "save_book",
    description: "Книжка: додати, записати сторінку, дочитав (status done), кинув (dropped), хочу прочитати (want). Шукає за id або точною назвою.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        title: { type: "string", maxLength: 200 },
        author: { type: "string", maxLength: 120 },
        status: { type: "string", enum: ["want", "reading", "done", "dropped"] },
        page: { type: "integer", minimum: 0, maximum: 5000 },
        pages: { type: "integer", minimum: 1, maximum: 5000 },
        rating: { type: "integer", minimum: 1, maximum: 5 },
        note: { type: "string", maxLength: 500 },
      },
    },
  },
```

І рядок у правила промпта (там же, де «Зважування словами...»): `- Книжки («дочитав X», «я на 120 сторінці»): save_book.`

`supabase/functions/telegram/index.ts`, у `TOOL_SQL`:

```ts
  save_book: async (a) => (await sql`select public.agent_save_book(${sql.json(a as never)}) as r`)[0].r,
```

`save_book` переписує вже записану книжку, тому в `READ_TOOLS` чи `ADD_TOOLS` її не додавай: коли повідомлення чуже (переслане, фото з підписом, довга вставка), код бота сам спитає кнопкою «Так» / «Ні», а твій власний текст виконає одразу. Так за замовчуванням з кожним новим інструментом; у `READ_TOOLS` чи `ADD_TOOLS` (`index.ts`) вписуй лише той, що тільки читає чи тільки додає новий запис. Позначка чужого тексту діє 36 годин (`TAINT_HOURS`), тож і наступні звичайні повідомлення людини в цей час ідуть через кнопку. Інструмент, що повертає збережений вільний текст (назви, нотатки, відгуки), впиши ще й у `STORED_TEXT_TOOLS`: після нього до кінця відповіді дії поза додаванням знову лише кнопкою. Дію, яка діє на кожну наступну відповідь бота (як `save_rule`), впиши в `BUTTON_ONLY`: вона завжди лише кнопкою. Інструменти агента виконуються з'єднанням `SUPABASE_DB_URL` (роль `postgres`), тому код інструмента ніколи не складає SQL з тексту моделі (`sql.unsafe`, `format()` з рядка, `execute` у plpgsql з вводу): лише виклик `agent_*` з параметрами. Якщо модулю колись знадобиться вільніший доступ, спершу окрема вузька роль бази лише з `execute` на його функції і окреме з'єднання для агента.

Перевір: `deno check supabase/functions/telegram/index.ts`.

## 5. Розділ у дашборді

Тека `dashboard/books/`: `books.js` з `export async function show({ root, sb, mock, fake })` і `books.css` зі своїм префіксом класів (тут `.bk-`; `.sc-*`, `.ct`, `.kv` уже зайняті). Без інлайнових скриптів і `onclick=""`: обробники вішаються з JS, інакше їх заблокує CSP.

```js
// LIFE «Книжки»: що читаю і що дочитав. Дані: RPC books_overview(). Демо: /demo/books.json (tools/demo_books.py).
let root, sb, MOCK, fake;
let D = null, err = null;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = { reading: 'Читаю', want: 'Хочу', done: 'Дочитав', dropped: 'Кинув' };

async function load() {
  try {
    if (MOCK) D = await fake();
    else {
      const { data, error } = await sb.rpc('books_overview');
      if (error) throw error;
      D = data;
    }
    err = null;
  } catch (e) { err = e.message || String(e); }
  render();
}

function card(b) {
  const pct = b.pages && b.page != null ? Math.min(100, Math.round((b.page / b.pages) * 100)) : null;
  return `<article class="card bk-card">
    <div class="bk-top"><b>${esc(b.title)}</b><span class="bk-st bk-${esc(b.status)}">${STATUS[b.status] || ''}</span></div>
    ${b.author ? `<p class="muted">${esc(b.author)}</p>` : ''}
    ${pct != null && b.status === 'reading' ? `<div class="bk-bar"><i style="width:${pct}%"></i></div><small>${b.page} з ${b.pages} с.</small>` : ''}
    ${b.rating ? `<small>Оцінка ${b.rating} з 5</small>` : ''}
  </article>`;
}

function render() {
  if (!root) return;
  if (err) { root.innerHTML = `<p class="empty">Не вдалось завантажити: ${esc(err)}</p>`; return; }
  if (!D) return;
  const books = D.books || [];
  root.innerHTML = `<p class="bk-sum">За цей рік дочитано: <b>${D.year_done || 0}</b></p>
    ${books.length ? `<div class="bk-grid">${books.map(card).join('')}</div>` : '<p class="empty">Поки порожньо. Напиши боту: «читаю Назва, 320 сторінок».</p>'}`;
}

export async function show(opts) {
  ({ sb, mock: MOCK, fake } = opts);
  root = opts.root;
  render();
  await load();
}
```

Інлайновий `style="width:..."` у розмітці дозволений (CSP забороняє лише скрипти), так роблять інші розділи.

```css
/* «Книжки»: префікс .bk- */
.bk-sum { margin: 0 0 12px; }
.bk-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.bk-top { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.bk-st { font-size: 12px; padding: 2px 8px; border-radius: 999px; background: var(--surface); white-space: nowrap; }
.bk-reading { color: var(--hue, var(--ink)); }
.bk-bar { height: 6px; border-radius: 3px; background: var(--surface); margin: 10px 0 4px; overflow: hidden; }
.bk-bar i { display: block; height: 100%; background: var(--hue, var(--ink)); }
```

Де розділ прописати в `dashboard/` (шукай за назвою, рядки зсуваються):

| Файл | Що додати |
|---|---|
| `app.js`, `MODS` | `'books'`: розділ вантажиться як модуль, контейнер `view-books` і адресу `#books` `app.js` створює сам |
| `app.js`, `SECTION_TITLES` | `books: 'Книжки'` |
| `app.js`, `SIDE_GROUPS` | `'books'` у потрібну групу меню, наприклад «Записи» |
| `app.js`, `ICONS` | іконка `books`: SVG-шлях без емодзі, як у сусідніх |
| `styles.css` | `.hue-books { --hue: var(--c-notes); }` або свій колір |

`index.html` модуль не чіпає: після кроку 5 налаштування git його не бачить (`--skip-worktree`), і рядок, дописаний туди, не потрапив би в коміт. Усі файли з таблиці комітяться звичайно.

## 6. Демо-дані

`tools/demo_books.py` пише `dashboard/demo/books.json` у формі відповіді `books_overview()`. Без нього в демо розділ порожній.

```python
#!/usr/bin/env python3
"""Вигадані дані для розділу «Книжки»: dashboard/demo/books.json у формі books_overview().

  python3 -I -B tools/demo_books.py
"""
import json
import os
import random
from datetime import date, timedelta
from pathlib import Path

TODAY = date.fromisoformat(os.environ.get('LIFE_DEMO_TODAY') or date.today().isoformat())
OUT = Path(__file__).resolve().parent.parent / 'dashboard' / 'demo' / 'books.json'
R = random.Random(71)

# (назва, автор, сторінок) вигадані
BOOKS = [('Тихий ранок', 'А. Вигадана', 280), ('Сад на балконі', 'П. Зразковий', 190),
         ('Мапа звичок', 'І. Приклад', 320), ('Північний маяк', 'О. Умовний', 410),
         ('Кава о сьомій', 'М. Тестова', 240), ('Літо без телефона', 'І. Демонстраційний', 300)]


def main():
    books = []
    for i, (title, author, pages) in enumerate(BOOKS, 1):
        status = ['reading', 'reading', 'done', 'done', 'want', 'dropped'][i - 1]
        start = TODAY - timedelta(days=R.randint(10, 120))
        books.append({
            'id': i, 'title': title, 'author': author, 'status': status, 'pages': pages,
            'page': R.randint(20, pages - 10) if status == 'reading' else pages if status == 'done' else None,
            'rating': R.randint(3, 5) if status == 'done' else None,
            'started_on': None if status == 'want' else start.isoformat(),
            'finished_on': (start + timedelta(days=R.randint(5, 30))).isoformat() if status == 'done' else None,
            'note': None,
        })
    order = {'reading': 0}
    books.sort(key=lambda b: (order.get(b['status'], 1), b['finished_on'] or b['started_on'] or ''), reverse=False)
    data = {'books': books, 'year_done': sum(b['status'] == 'done' for b in books)}
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    print(f'Записано {OUT.name}: {len(books)} книжок')


if __name__ == '__main__':
    main()
```

Збери демо розділу з кореня репо: `python3 -I -B tools/demo_books.py` (пише «Записано books.json: 6 книжок»).
Перевір: демо дашборда (`?demo`, адреса `#books`) показує 6 карток. Загальний збирач `tools/build_demo.py` сам підхоплює всі `tools/demo_*.py`: дописувати в нього нічого не треба, досить назвати файл `tools/demo_<ключ>.py`. Повний `build_demo.py` перезбирає всі демо на нову дату і міняє близько 49 файлів у `dashboard/demo/`: це нормально.

## 7. Позначити розділ підключеним

У `dashboard/config.js` (він комітиться, адреси й ключа в ньому немає) додай ключ розділу в `connected: [...]`, наприклад `connected: ['books']`. Розділ, якого немає в ядрі й у `connected`, показує демо з плашкою «розділ ще не підключено» і посиланням на `docs/modules/<розділ>.md` і в базу не ходить, тож без цього кроку модуль не запрацює.

## 8. Перевірити і викласти

1. Сторож з кореня репо: `python3 -I -B tools/check_private.py` має сказати «Чисто».
2. `deno check supabase/functions/telegram/index.ts` (Deno: deno.com; без нього пропусти, помилку покаже деплой).
3. Викласти базу: `npx -y supabase@2.122.0 db push` (версія та сама, що в CLAUDE.md, не `latest`). Локальна перевірка через `supabase db reset` потребує Docker; без нього перевіряй на хмарі запитами нижче.
4. Перевір у Supabase → SQL Editor (там ти `postgres`):
   `select public.agent_save_book('{"title":"Тест","pages":100}'::jsonb);` дає `ok: true` і саму книжку;
   `select public.agent_save_book('{"title":"Тест","rating":9}'::jsonb);` дає `ok: false` і текст помилки;
   `select has_function_privilege('anon', 'public.books_overview()', 'execute'), has_function_privilege('anon', 'public.agent_save_book(jsonb)', 'execute');` дає `false, false`;
   `select public.security_selfcheck();` дає `"ok": true` (інакше в `anon_functions` чи `anon_tables` видно, що лишилось відкритим);
   `select public.books_overview();` дає `forbidden`: так і має бути, бо SQL Editor не власник; дані покаже дашборд;
   прибери тестовий рядок: `delete from public.books where title = 'Тест';`.
   Якщо `db query` у твоїй версії CLI дає `forbidden` чи «unknown flag», ці запити теж лише через SQL Editor.
5. Викласти бота: `npx -y supabase@2.122.0 functions deploy telegram --project-ref <ref> --no-verify-jwt --use-api` (`--no-verify-jwt`: платформа не вимагає токена входу Supabase, бот сам звіряє секрет вебхука і власника), потім дашборд так само, як ти його викладав (Vercel). Деплой лише після того, як ти сам переглянув зміни.
6. У Telegram: «читаю Тихий ранок, 280 сторінок», потім «я на 120 сторінці», потім «дочитав, на 5». У дашборді розділ «Книжки» показує книжку з оцінкою.

## Що перевірено в цьому прикладі

На чистому Postgres з усіма міграціями стартера, заглушками Supabase Auth і ролями `anon`, `authenticated`, `authenticator` (28 з 28):

- міграція проходить і вдруге без помилок;
- бот додає книжку, знаходить її за назвою в іншому регістрі, пише сторінку, «дочитав» ставить дату й останню сторінку, «хочу» не ставить дату початку;
- погані дані повертають текст помилки і нічого не пишуть: невідомий статус, оцінка 9, сторінка «abc», нова книжка без назви, чужий `id`, назва довша за 200, не об'єкт, сторінка більша за обсяг;
- власник отримує `books_overview()`; інший акаунт отримує `forbidden`, `anon` не має права виконувати; прямий `select` з таблиці закрито і власнику, і `anon`; `agent_save_book` з браузера не викликається;
- RLS увімкнено, `search_path` задано в обох функціях; `security_selfcheck()` після міграції дає `ok: true`.

Пошук за назвою без урахування регістру покладається на `lower()` з локаллю UTF-8 (так у Supabase). На базі з локаллю `C` кириличні назви в різному регістрі не зійдуться.
