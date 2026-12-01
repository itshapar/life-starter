# Гроші

Ключ розділу: `money` (вкладки як окремі пункти меню: `money` Огляд, `budget`, `flows`, `purchases`, `capital`, `portfolio`, `ops`). Складність: складно. Фронт: `dashboard/money/money.js`, `money.css`.

## Що показує
Весь леджер у браузері одним пакетом: огляд витрат і доходів за місяць, квартал, рік (категорії, мерчанти, діаграма потоку), бюджет з конвертами й майбутніми витратами, потоки (куди йдуть гроші, окремо особистий і бізнес-облік), покупки (їжа, маркетплейси з чеками), капітал (активи мінус зобов'язання по місяцях), інвестиційний портфель, список операцій з правкою категорії, потоку й нотатки.

Це найбільший розділ. Не підключай його весь одразу: спершу `money_app` (Огляд, Потоки, Операції), решту вкладок додавай окремо, кожна має свою RPC.

## Звідки дані в оригіналі
- Банк з відкритим API (у оригіналі Monobank): виписка → сирі таблиці → cron збирає з них леджер. Нові операції приходять вебхуком (edge function) і перебудовою за день.
- Старіші роки: разовий імпорт з експорту сервісу обліку (у оригіналі річні підсумки до 2025). Готівка й дрібне: рядки, які записує бот.
- Чеки: лист із чеками в пошті чи фото в боті → `receipts`, далі прив'язка до операції. Кабінети маркетплейсів (Rozetka, Prom) → імпорт замовлень скриптом.
- Брокер: звіт брокера → архів → `portfolio_sync()` розкладає в угоди; ціни тягне `portfolio_prices_fetch` з публічного API котирувань. Капітал: решта вводиться вручну (`capital_manual`).
- Курси НБУ в `fx_rates` (для перемикача UAH/USD).

## Що чекає дашборд
Усі RPC без параметрів, якщо не вказано, повертають `jsonb`, перша перевірка `is_owner()`.
- `money_app()`: `v` num, `at` ts, `accounts[]` {id, k (card|fop|jar|cash|bank|broker), t, c (валюта), alive bool, bal num, until ts}, `cats[]` {id (`e:...` витрати, `i:...` доходи, дочірні `e:батько/дитина`), k (expense|income), p (батько|null), t}, `kinds[]` {k, ledger (personal|business), real (spend|income|null), t}, `usd` {"РРРР-ММ": курс}, `items` (необов'язково: {tx_id: [позиції чека]}), `tx[]`: масив масивів, кожен рядок: [0 id, 1 tx_id чи null, 2 дата, 3 E/I/T, 4 сума в грн, 5 сума операції чи null, 6 валюта чи null, 7 category_id, 8 потік (kind), 9 правило потоку (`override`, `default` чи ключ), 10 мерчант, 11 нотатка, 12 номер рахунку в `accounts`, 13 джерело, 14 чек 0/1, 15 час]. Сортування: дата й час за спаданням. Розбір рядка: функція `parseRow` у `money.js`.
- `money_edit(p_tx_id text, p_patch jsonb)`: пише. Ключі патча `category_id`, `flow`, `note` (null = прибрати ручну правку). Повертає масив змінених рядків у тому ж форматі `tx`. Править лише таблицю правок, сирі дані не чіпає.
- `finance_overview(p_from date default null, p_ledger text default 'personal')`: потрібен «Дню» і «Знанням» (плитка «Витрати»): `currency`, `days[]` {day, total}, `month_categories[]` {month, category, total}.
- `budget_status(p_month date)`: `month`, `budget_month`, `own` bool, `today`, `days`, `days_left`, `income_plan`, `income`, `tax_rate`, `esv`, `save_share`, `tax_reserve`, `tax_reserve_plan`, `tax_paid`, `limit`, `spent`, `red_line`, `save_target`, `saved`, `var_left`, `per_day`, `envelopes[]` {key, title, kind (fixed|variable|reserve), limit, median, spent, today, left, note}, `trust` {share, open, open_uah}, `big[]` {id, tx_date, amount_uah, merchant, category, env, confirmed}, `jars[]`, `jar_events[]` {id, at, title, amount, answer, note}, `months[]`, `goal` {goal {title, usd, by, from, note}, usd_rate, saved_usd, tax_jar, jars[]}, `history[]` {month, spent, income}.
- `planned_overview()`: `today`, `cushion` {usd, usd_rate, eur_rate, parts[] {t, g, amt, ccy, uah, as_of}}, `loan` {title, by, repay_until}, `items[]` {id, title, amount, currency (UAH|USD|EUR), kind (out|in|fee), due_month, approx bool, pool (cushion|month|undecided), status (planned|done|cancelled), category_id, note, candidates[], actual, done_on}. Пише: `planned_add(p jsonb)` і `planned_set(p_id bigint, p jsonb)` (патч тих самих полів, `status = done` ставить `done_on`).
- `capital_overview()`: `at`, `parts[]` {k, t, g (cash|broker|cards|fop|jars|installments), side (asset|liability), ccy, amt, uah, src (manual|mono), as_of}, `history[]` {m "РРРР-ММ", uah, src (live|snapshot|...)}.
- `portfolio_overview()`: `at`, `usd_now`, `prices_at`, `value` num, `statement` {id, date_end, cash, qty {тікер: к-сть}, prices, net_assets}, `securities[]` {t, name, kind (stock|etf)}, `trades[]` {id, d, k (buy|sell|deposit|withdraw|bonus), t, q, p, a, f, pr, eur, fx}, `funding[]` {id, d, eur, usd, uah, note, ok, nbu_usd, nbu_eur}, `prices` {тікер: [[день, закриття], ...]}.
- `marketplace_overview()`: `at`, `receipts[]` {id, mp (rozetka|prom|aliexpress|...), at, total, store, items[] {name, qty, price}, delivery, pay, order, tx, flow, src}, `charges[]` {id, mp, d, at, uah, m, note, acc, cat, flow, rid}.

## Таблиці
Мінімум для стартера (оригінальний леджер складніший: сирі виписки, двійники, правила, перерахунок через view `fin_flows`; тут його спрощено до однієї таблиці операцій).
- `money_accounts`: id text pk, title, kind, currency, alive bool, balance, synced_until.
- `money_categories`: id text pk (`e:`/`i:`), kind, title, parent_id, sort, active.
- `money_flow_kinds`: kind pk, title, ledger (personal|business), real (spend|income|null), sort.
- `money_tx`: id text pk, tx_id, tx_date, at, type (EXPENSE|INCOME|TRANSFER), amount_uah, op_amount, op_currency, category_id, flow (kind), flow_rule, merchant, note, account_id, source, has_receipt. Ручні правки в окрему таблицю `money_overrides` (tx_id pk, category_id, flow, note), щоб перебудова їх не стирала.
- `fx_rates`: currency, day, rate, pk (currency, day).
- `budget_months`, `budget_envelopes` (month, key, title, kind, limit_uah, cats text[], median_uah, sort), `budget_confirms`, `budget_jar_events`.
- `planned_expenses`: поля як в `items[]` вище, плюс `source`, `sort`.
- `capital_manual` (as_of, side, grp, title, amount, currency), `capital_snapshots` (day pk, total_uah, parts jsonb).
- `portfolio_securities`, `portfolio_trades`, `portfolio_prices`, `portfolio_funding`.
- `receipts`: merchant, store, purchased_at, total_uah, items jsonb, fees jsonb, source, external_id unique, tx_id.
Усім RLS і `revoke all ... from anon, authenticated`.

## Що знадобиться
- Мінімум: нічого платного. Операції можна вносити ботом. Готового імпорту CSV у репозиторії немає: Claude Code напише імпорт під CSV твого банку.
- Автоматично: токен API банку (Monobank: особистий токен безкоштовний), вебхук на edge function. Токен лише в секретах функції чи Vault.
- Брокер і маркетплейси: за бажанням, окремо.

## Залежить від того, чого може не бути
- Леджер побудований під Monobank і українські реалії (гривня, ФОП із податком 6% та ЄСВ у «Бюджеті», MCC-коди, курс НБУ). Інший банк: напиши імпорт, який кладе рядки в `money_tx` у тому ж форматі.
- Облік ФОП і податки потрібні лише якщо ти ФОП. Без них поля `tax_*`, `esv` лишаються нулями, вкладку можна прибрати.
- Брокер і кабінети Rozetka/Prom це приклади; без них вкладки «Інвестиції» і «Маркетплейси» просто порожні.
- Дуже чутливі дані: без `require_mfa = 'true'` (CLAUDE.md, налаштування, крок 6) розділ не вмикай.

## Як підключити
Закладай вечір на мінімум (Огляд, Потоки, Операції з операціями від бота): SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки. Імпорт з банку і кожна інша вкладка окремо, ще по 1-2 години.
1. Прочитай `README.md` у цій теці.
2. Міграція з таблицями вище: RLS, `revoke all ... from anon, authenticated`. Починай з `money_accounts`, `money_categories`, `money_flow_kinds`, `money_tx`, `fx_rates`.
3. RPC `money_app()`, `money_edit()` і `finance_overview()` (її кличуть «День» і «Знання», щойно гроші підключено): `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `revoke all ... from public, anon, authenticated`, `grant execute ... to authenticated`. Інші RPC додавай по вкладках.
4. Імпорт: edge function чи скрипт з банку, ключ лише заголовком, не в адресі. Для бота: `agent_money_add(p jsonb)` (готівка, коментар до операції). Інструмент бота: SQL-функція в міграції, опис у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
5. Демо вже є: `tools/make_demo.py` (`money-app.json`, `money.json`, `budget.json`, `capital.json`, `portfolio.json`), `tools/demo_planned.py`, `tools/demo_marketplaces.py`; усе разом `python3 -I -B tools/build_demo.py`. Змінюєш форму відповіді RPC, правиш і генератор.
6. Додай Огляд, Потоки й Операції в `connected` у `dashboard/config.js`: `connected: ['money', 'flows', 'ops']`. Інші вкладки (`budget`, `purchases`, `capital`, `portfolio`) дописуй, коли працює їхня RPC.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції, `select public.security_selfcheck();` дає `"ok": true`; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
