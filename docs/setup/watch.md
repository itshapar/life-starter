# Дані з годинника

Сон з фазами, кроки, активність, пульс у спокої, HRV, вага з розумних ваг приходять самі. Шлях: Apple Watch → застосунок Здоров'я на iPhone → Health Auto Export → функція `health-ingest` у твоєму Supabase → таблиця `health_metrics`.

## Що потрібно

- iPhone (годинник не обов'язковий: кроки рахує і сам телефон).
- Health Auto Export з App Store: автоматичний експорт є лише в платній версії (ціна в App Store).
- Задеплоєна функція `health-ingest` (її ставить `tools/setup_telegram.sh` разом з ботом).

## Налаштування

1. Ключ. Supabase → SQL Editor: `select public.ingest_key_new();`. Це робиш ти сам, не Claude Code: інакше ключ потрапить у сесію. Скопіюй результат одразу в застосунок (крок 3), у чат і нотатки не клади. База зберігає лише його хеш і вдруге ключ не покаже. Загубив чи засвітив: та сама команда ще раз, старий перестане діяти за пів хвилини.
2. Health Auto Export → Automations → нова автоматизація **REST API**.
3. URL `https://<ref>.supabase.co/functions/v1/health-ingest`, формат JSON, заголовок `x-life-key` зі значенням ключа. Ключ лише в заголовку, ніколи в адресі.
4. Агрегація Hours (або Minutes), період Since last sync.
5. Метрики: Sleep Analysis, Step Count, Active Energy, Apple Exercise Time, Apple Stand Hour, Resting Heart Rate, Heart Rate Variability, Heart Rate, Respiratory Rate, Weight, Body Fat Percentage, Time in Daylight. Назви можуть трохи відрізнятись.
6. Запусти вручну один раз (Manual Export / Sync now).

## Перевір

- `select at, ok, error from public.ingest_log order by id desc limit 5;` показує `ok = true`.
- У Путівнику крок «Дані з годинника» зелений, на «Дні» з'являються сон і кроки.
- Порожньо після синхронізації: ключ не той (401) або забагато хибних спроб (429, зачекай 10 хвилин). Код відповіді видно в Health Auto Export і в Supabase → Edge Functions → health-ingest → Logs.

## Що знати

- Ніч приходить лише після того, як ти розблокував iPhone вранці: телефон не віддає дані Здоров'я, поки заблокований.
- Застосунок шле у фоні, коли iOS дозволить. Якщо даних немає годинами, відкрий його.
- Історія до першого експорту не приходить сама: її можна перенести разово, [import.md](import.md).

## Без годинника

Вагу пиши боту («вага 78,4»), сон оцінюй у ранковому чек-іні кнопками. Звички «Ліг вчасно» і «Кроки» без годинника рахуватись не будуть: відмічай їх у вечірньому чек-іні. Android: Health Auto Export немає; аналог з REST-експортом можна підключити тим самим ключем у заголовку, але це не перевірено.
