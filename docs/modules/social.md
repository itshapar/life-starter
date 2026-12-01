# Соцмережі

Ключ розділу: `social`. Складність: складно.

## Що показує
- Підписники, перегляди, лайки, коментарі, поширення, час перегляду по днях і платформах (TikTok, YouTube, Instagram, свій сайт).
- Зміна за період, порівняння з попереднім, найкращі пости, графіки зростання.
- Для сайту: відвідувачі й перегляди з GA4 та Clarity.
- Приховані відео YouTube (unlisted, private) у рахунок публічних не входять.

## Звідки дані в оригіналі
- Офіційні API замість читання студій у браузері: так безпечніше для акаунтів і не прив'язано до Mac.
  - YouTube: Data API і Analytics API через OAuth (client id і secret з Google Cloud, refresh token).
  - Instagram: Graph API через Meta (бізнес-акаунт, застосунок Meta, токен системного користувача).
  - TikTok: TikTok for Developers (client key і secret, OAuth).
  - Сайт: GA4 Data API (OAuth) і Microsoft Clarity (токен проєкту).
- Edge function `social` з трьома шляхами (підключення, callback, синхронізація) і cron двічі на добу. Посилання на вхід одноразове, діє 15 хвилин, токени лягають у Vault.

## Що чекає дашборд
`social_overview()`: obj `{accounts, daily, posts, plan, now}`.
- `accounts`: масив `{platform, handle, url, followers, posts, updated_at, data}`; `data` obj із додатковими лічильниками (`likes`, `total_views`, `source`).
- `daily`: масив `{platform, day, views, followers, followers_delta, likes, comments, shares, watch_min, reach, saves, posts, profile_views}`. За останні 400 днів.
- `posts`: масив `{platform, kind, external_id, url, thumb, title, posted_at, views, likes, comments, shares, saves, reach, follows, privacy, watch_s, duration_s, avg_watch_s}`. `privacy`: `public`, `unlisted`, `private` або `null`.
- `plan`: масив, у оригіналі завжди порожній (контент-план винесено в `content`). `now`: у оригіналі не віддається, демо його має.
Платформи: `tiktok`, `youtube`, `instagram`, `site`.

## Таблиці
- `social_accounts`: `platform` (PK), `handle`, `url`, `followers`, `posts`, `data jsonb`, `updated_at`.
- `social_daily`: `platform`, `day`, `followers`, `followers_delta`, `views`, `reach`, `profile_views`, `likes`, `comments`, `shares`, `saves`, `watch_min`, `posts`, `data`; ключ (`platform`, `day`).
- `social_posts`: `platform`, `external_id`, `posted_at`, `kind`, `title`, `url`, `thumb`, `duration_s`, `views`, `reach`, `likes`, `comments`, `shares`, `saves`, `watch_s`, `avg_watch_s`, `follows`, `data jsonb`; ключ (`platform`, `external_id`).
- RLS і `revoke all ... from anon, authenticated`; токени лише в Vault, не в таблицях.

## Що знадобиться
- Облікові записи розробника: Google Cloud (YouTube, GA4), Meta for Developers і Meta Business, TikTok for Developers. Безкоштовно, але схвалення застосунків і перевірка бізнесу забирають дні.
- Облікові записи в самих соцмережах (бізнес- чи творчі для Instagram). Clarity безкоштовний.
- Ключі застосунків вносите у Vault самі, вони ніколи не йдуть у чат чи репозиторій.

## Залежить від того, чого може не бути
- Найважча частина: схвалення застосунків. TikTok і Meta можуть відмовити або довго перевіряти; Instagram у оригіналі на початку довелося відкласти через проблеми входу й особливості токенів Meta.
- Хмара: Mac не потрібен. API дають не все (немає частини метрик, стару історію не віддають).
- Простий шлях без API: вводити підписників і перегляди раз на тиждень через бота чи самим у таблицю `social_daily`: розділ покаже графіки.
- Сайт без GA4 просто не з'явиться: фронт ховає платформи без даних.

## Як підключити
Закладай 1-2 години на ручний старт (кроки 1-3 і 5-7): SQL пишеться з нуля за контрактом вище, Claude Code зробить це за `README.md` цієї теки. Кожна платформа з API (крок 4) це окремий вечір плюс дні на схвалення застосунку.
1. Міграція за зразком `README.md` у цій теці: три таблиці, RLS, `revoke`.
2. RPC `social_overview()`: `security definer`, `set search_path = ''`, перша перевірка `is_owner()`, `grant execute ... to authenticated`; чисти `data` з постів і щоденних рядків.
3. Для старту без API: `agent_social_add(p jsonb)` для бота, що пише знімок у `social_daily` (підписники й перегляди зі слів користувача); для ручного старту це достатньо. Інструмент бота: SQL-функція в міграції, опис у `supabase/functions/telegram/prompt.ts` (`TOOLS` і рядок правил) і рядок у `TOOL_SQL` в `index.ts`, як у `README.md` цієї теки, кроки 3-4.
4. Пізніше, по одній платформі: edge function `social` з двома адресами, `/social/callback` (приймає згоду і пише токен у Vault) і `/social/sync` (синхронізація за розкладом, ключ cron окремий, лише заголовком). Посилання на згоду дає RPC з `is_owner()`, з одноразовим `state` на 15 хвилин.
   - Redirect URI в кожному застосунку: `https://<ref>.supabase.co/functions/v1/social/callback`. Google і TikTok у формі застосунку просять ще адреси політики приватності й умов: досить двох простих сторінок на твоєму дашборді.
   - YouTube і GA4: Google Cloud Console → APIs & Services, увімкни YouTube Data API v3, YouTube Analytics API (для сайту ще Google Analytics Data API і Admin API) → Credentials → OAuth client (Web). У Vault: `youtube_client_id`, `youtube_client_secret`; після згоди функція сама кладе `youtube_refresh_token` (і `ga_refresh_token`). Застосунок переведи в production, інакше refresh token живе 7 днів.
   - Instagram: Meta for Developers → застосунок у твоєму бізнес-портфоліо, Instagram з бізнес- чи творчим акаунтом. У Vault: `meta_app_id`, `meta_app_secret`; токен після згоди `instagram_token`. Вхід у Meta міняється частіше за інші, тож звір актуальний спосіб з документацією Meta.
   - TikTok: TikTok for Developers → застосунок з Login Kit і Display API; поки не схвалено, працює sandbox з тобою як тестовим користувачем. У Vault: `tiktok_client_key`, `tiktok_client_secret`; токен після згоди `tiktok_token`.
   - Сайт: Clarity → Settings → Data Export → Generate new API token, у Vault `clarity_token` (API віддає лише останні 1-3 доби і 10 запитів на добу).
   Значення ключів людина вносить сама: Supabase → Integrations → Vault; у чат і в код вони не йдуть.
5. Демо: `python3 -I -B tools/demo_social.py` пише `dashboard/demo/social.json`.
6. Додай `"social"` у `connected: [...]` у `dashboard/config.js`.
7. Перевір: у Supabase → SQL Editor `has_function_privilege('anon', 'public.<rpc>(...)', 'execute')` дає `false` для кожної нової функції; тестовий виклик `agent_…` з добрими даними дає `ok: true`, з поганими `ok: false` з текстом помилки (тестовий рядок потім прибери); у дашборді розділ без плашки «не підключено» і з твоїми даними; якщо є бот, він записує словами.
