#!/usr/bin/env python3
"""Збирає публічне демо дашборда для GitHub Pages (чи будь-якого статичного хостингу в підтеці):

  python3 -I tools/build_pages_demo.py _site
  python3 -I tools/build_pages_demo.py _site --check   # ще й перевірити, що в збірці немає адреси бази й ключа

Демо = той самий дашборд з порожнім config.local.js: без адреси бази він сам вмикає демо з вигаданими даними
(dashboard/demo/*.json), без входу і без жодного запиту в мережу. Що робить збірка:
- копіює dashboard/ без vercel.json і _headers (Pages їх не читає);
- config.local.js завжди порожній, навіть якщо у твоїй копії там адреса бази;
- шляхи від кореня сайту (/app.js, /demo/..., /<розділ>/<розділ>.js) стають відносними, бо Pages віддає сайт
  з підтеки https://<логін>.github.io/<репозиторій>/;
- CSP у мета-тезі: запити лише до самого сайту (connect-src 'self'), без адрес Supabase;
- .nojekyll, щоб Pages віддавав файли як є.
Оригінальні файли в dashboard/ не змінюються.
"""
import argparse
import re
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / 'dashboard'
SKIP = {'vercel.json', '_headers', '.vercel', '.DS_Store', 'config.local.js'}
TEXT = {'.js', '.html', '.css', '.webmanifest', '.json'}
EMPTY_LOCAL = """// Публічне демо: адреси бази й ключа тут немає, тож дашборд показує лише вигадані дані.
window.LIFE_LOCAL = {
  supabaseUrl: "",
  publishableKey: "",
};
"""


def relativize(text: str, tops: list[str]) -> str:
    alt = '|'.join(re.escape(t) for t in sorted(tops, key=len, reverse=True))
    # '/app.js', "/demo/x.json", `/money/...`, (url(/fonts/...)
    text = re.sub(rf"""(['"`(])/(?=(?:{alt})(?:[/?'"`)#]|$))""", r'\1./', text)
    # import(`/${sec}/${sec}.js`) і href="/${sec}/...": перша частина шляху зі змінної. Лише ці два місця:
    # у шаблонах `/${n}` це ще й дріб «з 2 000» на екрані, його чіпати не можна
    text = text.replace('import(`/${', 'import(`./${').replace('href="/${', 'href="./${')
    # корінь сайту лише в цих місцях: вихід з демо і перелік та nav у sw.js. Загальну заміну '/' не робити:
    # split('/') і join('/') у розділах зламались би
    text = text.replace("location.replace('/')", "location.replace('./')")
    text = text.replace("  '/', './theme-boot.js'", "  './', './theme-boot.js'").replace("const nav = '/';", "const nav = './';")
    return text


def build(out: Path):
    if out.exists():
        shutil.rmtree(out)
    shutil.copytree(SRC, out, ignore=lambda d, names: [n for n in names if n in SKIP])
    (out / 'config.local.js').write_text(EMPTY_LOCAL, encoding='utf-8')
    tops = [p.name for p in SRC.iterdir() if p.name not in SKIP] + ['config.local.js']
    for p in out.rglob('*'):
        if p.is_file() and p.suffix in TEXT and p.parent.name != 'demo' and 'vendor' not in p.parts:
            s = p.read_text(encoding='utf-8')
            t = relativize(s, tops)
            if t != s:
                p.write_text(t, encoding='utf-8')
    idx = out / 'index.html'
    s = idx.read_text(encoding='utf-8')
    s2 = re.sub(r"connect-src [^;]*;", "connect-src 'self';", s)
    if s2 == s:
        raise SystemExit('index.html: не знайшов connect-src у CSP')
    idx.write_text(s2, encoding='utf-8')
    (out / '.nojekyll').write_text('', encoding='utf-8')


def check(out: Path) -> list[str]:
    bad = []
    pat = re.compile(r'[a-z0-9]{20}\.supabase\.co|sb_publishable_|sb_secret_|eyJhbGciOi|service_role', re.I)
    for p in out.rglob('*'):
        if not p.is_file() or p.suffix not in TEXT or 'vendor' in p.parts:
            continue
        s = p.read_text(encoding='utf-8', errors='replace')
        if pat.search(s):
            bad.append(f'{p.relative_to(out)}: схоже на адресу бази чи ключ')
        if p.suffix in {'.js', '.html'} and 'vendor' not in p.parts:
            for m in re.finditer(r"""(?:fetch|import|href=|src=)\(?\s*['"`]/[a-z]""", s):
                bad.append(f'{p.relative_to(out)}: шлях від кореня сайту: {m.group(0)}')
    if 'supabaseUrl: ""' not in (out / 'config.local.js').read_text(encoding='utf-8'):
        bad.append('config.local.js не порожній')
    return bad


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('out', type=Path)
    ap.add_argument('--check', action='store_true')
    a = ap.parse_args()
    out = a.out.resolve()
    if out == SRC or SRC in out.parents:
        sys.exit('тека збірки не може бути всередині dashboard/')
    build(out)
    n = sum(1 for p in out.rglob('*') if p.is_file())
    print(f'Демо зібрано: {out} ({n} файлів)')
    if a.check:
        bad = check(out)
        for b in bad:
            print('  ' + b)
        if bad:
            sys.exit(1)
        print('Перевірка: адреси бази, ключів і шляхів від кореня немає.')


if __name__ == '__main__':
    main()
