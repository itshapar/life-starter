// Тема до першого малювання (окремим файлом, бо CSP не пускає інлайнові скрипти)
try { const t = localStorage.getItem('life.theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* */ }
// Захист від вбудовування в чужу сторінку (клікджекінг) там, де хостинг не віддає frame-ancestors / X-Frame-Options
// (GitHub Pages: мета-тег CSP цю директиву ігнорує). У вбудованому вікні сторінка просто не показується.
if (window.top !== window.self) document.documentElement.style.display = 'none';
