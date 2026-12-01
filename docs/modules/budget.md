# Бюджет

Ключ розділу: `budget`. Це вкладка розділу «Гроші»: що показує, які дані чекає дашборд і як підключити, описано в [money.md](money.md).

Підключається разом з «Грошима»: додай `budget` у `connected: [...]` у `dashboard/config.js` після того, як працює її RPC.

RPC вкладки: `budget_status(p_month)` і `planned_overview()` (запис `planned_add`, `planned_set`), контракт у [money.md](money.md). Закладай 1-2 години.

Перевір: `select public.budget_status(date_trunc('month', public.life_today())::date);` у SQL Editor дає `forbidden` (так і має бути: там ти не власник), а `has_function_privilege('anon', 'public.budget_status(date)', 'execute')` дає `false`; у дашборді вкладка «Бюджет» без плашки «не підключено», конверти з твоїми сумами.
