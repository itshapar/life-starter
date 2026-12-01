# Покупки

Ключ розділу: `purchases`. Це вкладка розділу «Гроші»: що показує, які дані чекає дашборд і як підключити, описано в [money.md](money.md).

Підключається разом з «Грошима»: додай `purchases` у `connected: [...]` у `dashboard/config.js` після того, як працює її RPC.

RPC вкладки: `marketplace_overview()`, контракт у [money.md](money.md). Закладай 1-2 години на ручні чеки, імпорт з кабінету магазину окремо.

Перевір: `has_function_privilege('anon', 'public.marketplace_overview()', 'execute')` дає `false`; у дашборді вкладка «Покупки» без плашки, чеки прив'язані до своїх операцій.
