# Дашборд в інтернеті і свій репозиторій на GitHub

Дашборд це статичний сайт з теки `dashboard/`: без збірки, без сервера. Його можна відкрити з цього комп'ютера (`python3 -m http.server 8000 --bind 127.0.0.1 -d dashboard`), а щоб відкривати з телефона, виклади на безкоштовний хостинг.

## Хостинг: Vercel (рекомендовано)

1. Акаунт на vercel.com (Hobby, безкоштовно).
2. Адреса бази й ключ у `dashboard/config.local.js`, ref у CSP трьох файлів (`index.html`, `vercel.json`, `_headers`). Це робить Claude Code на кроці 5 і ховає ці 4 файли від git (`--skip-worktree`).
3. У Терміналі: `npx -y vercel@65.17.0 login`, потім з теки `dashboard`: `npx -y vercel@65.17.0 deploy --prod`. Адресу, яку дасть Vercel, впиши в Supabase → Authentication → URL Configuration (Site URL і Redirect URL).
4. Оновив дашборд: та сама команда `deploy --prod` ще раз.

Деплой іде з твоєї теки, а не з GitHub, і це навмисно: файли з ref лежать лише у тебе локально, у репозиторії замість ref стоїть `PROJECT-REF`. Якщо підключити Vercel до GitHub-репозиторію, він збере сайт без адреси бази, і дашборд покаже лише демо.

Netlify і Cloudflare Pages теж підходять (заголовки з `_headers`). GitHub Pages для справжнього дашборда гірше: там працює лише мета-тег CSP, він не забороняє вбудувати сторінку в чужий сайт. Для публічного демо GitHub Pages якраз зручний: [demo.md](demo.md).

Адресу свого дашборда не показуй на скрінах і зйомках: для цього є демо.

## Свій репозиторій на GitHub

Навіщо: резервна копія коду, історія змін, зручно забирати оновлення стартера. Дані в репозиторій не йдуть: вони в базі.

1. Захист від витоку налаштовано (`git config core.hooksPath .githooks`, noreply-пошта в `git config user.email`, свої маркери в `~/.config/life-starter/private-markers.txt`). Без цього не пуш.
2. github.com → New repository → **Private**. Назва будь-яка. Саме новий репозиторій, а не Fork стартера: fork публічного репозиторію на GitHub завжди публічний.
3. Settings → Secrets and variables → Actions → секрет `PRIVATE_MARKERS` з тим самим текстом, що й у файлі маркерів. Settings → Code security → Secret scanning і Push protection.
4. У Терміналі з кореня репозиторію:
   ```bash
   git remote rename origin upstream
   git remote add origin https://github.com/<твій-логін>/<назва>.git
   git push -u origin main
   ```
   `upstream` лишається адресою стартера: з нього забираєш оновлення (`CLAUDE.md`, «Оновити стартер»), але ніколи туди не пушиш.
5. Дочекайся зеленого Action `privacy` (вкладка Actions). Публічним репозиторій роби лише після цього, і лише якщо справді хочеш ним ділитись.
6. За бажанням у `dashboard/config.js` → `docsUrl` впиши `https://github.com/<логін>/<назва>/blob/main/docs/modules`: тоді плашки розділів і Путівник ведуть на інструкції посиланням.

Відміть крок «Свій репозиторій на GitHub» у Путівнику.

## Чого не робити

- Не коміть `config.local.js`, `index.html`, `vercel.json`, `_headers` з ref і не став їм `private-ok`.
- Не давай Vercel чи іншим сервісам доступ до всіх своїх репозиторіїв: лише до потрібного.
- Не роби репозиторій публічним до зеленого `privacy`.
