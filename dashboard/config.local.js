// Лише адреса проєкту Supabase і publishable key. Цей файл ховаєш від git після того, як вписав значення:
//   git update-index --skip-worktree dashboard/config.local.js dashboard/index.html dashboard/vercel.json dashboard/_headers
// Ключ можна класти в браузер (таблиці закриті, дані віддають лише RPC з is_owner() і лише власнику),
// але разом з адресою він показує, де твоя база, тож у публічний репозиторій не йде.
// Разом з адресою заміни PROJECT-REF на ref проєкту в index.html, vercel.json і _headers (CSP).
// Поки тут порожньо, дашборд показує демо з вигаданими даними.
// Усе інше (ім'я, підключені розділи, мапи, автовихід) у config.js: його комітиш звичайно.
window.LIFE_LOCAL = {
  supabaseUrl: "",
  publishableKey: "",
};
