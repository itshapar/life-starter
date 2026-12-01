#!/usr/bin/env python3
"""Збирає всі демо-дані однією командою:

  python3 -I tools/build_demo.py                     # «сьогодні» демо = дата збірки
  python3 -I tools/build_demo.py --today 2027-02-14  # будь-яка дата (те саме число = ті самі файли)
  python3 -I tools/build_demo.py --selftest          # перевірка: 12 дат (перше число кожного місяця) і 29 лютого

Усі генератори беруть одне «сьогодні» (змінна LIFE_DEMO_TODAY), тож розділи сходяться між собою, а свята стоять
на своїх датах. make_demo.py пише його в dashboard/demo/meta.json; дашборд, відкритий пізніше, зсуває дати демо
на різницю днів (календарні свята з fixed: true не зсуває). Демо не застаріває: перезбери цією командою.

Збірка йде в тимчасову теку (копія tools/ і порожня dashboard/demo/), кожен генератор окремим процесом.
Упав хоч один: dashboard/demo/ лишається як був. Усі пройшли: готові файли замінюють старі по одному.
Генератори з фіксованим зерном нічого не читають, крім уже зібраного в цій же збірці."""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEMO = HERE.parent / 'dashboard' / 'demo'


def generators(tools: Path):
    return [tools / 'make_demo.py'] + sorted(tools.glob('demo_*.py'))


def build(today: date, quiet=False) -> Path:
    """Збирає демо на дату в тимчасову теку. Повертає теку з json або кидає RuntimeError з назвою генератора."""
    root = Path(tempfile.mkdtemp(prefix='life-demo-')).resolve()
    tools = root / 'tools'
    tools.mkdir()
    for p in [HERE / 'make_demo.py', *HERE.glob('demo_*.py')]:
        shutil.copy2(p, tools / p.name)
    out = root / 'dashboard' / 'demo'
    out.mkdir(parents=True)
    env = {**os.environ, 'LIFE_DEMO_TODAY': today.isoformat()}
    for p in generators(tools):
        if not quiet:
            print(f'→ {p.name}')
        r = subprocess.run([sys.executable, '-I', '-B', str(p)], env=env, cwd=root, capture_output=True, text=True)
        if r.returncode != 0:
            shutil.rmtree(root, ignore_errors=True)
            tail = '\n'.join((r.stderr or r.stdout).strip().splitlines()[-6:])
            raise RuntimeError(f'{p.name} впав на даті {today.isoformat()}:\n{tail}')
        if not quiet and r.stdout.strip():
            print('  ' + r.stdout.strip().replace(str(root) + '/', '').replace('\n', '\n  '))
    return out


def install(src: Path):
    """Готові файли замінюють старі по одному (os.replace у межах теки атомарний)."""
    DEMO.mkdir(parents=True, exist_ok=True)
    for f in sorted(src.glob('*.json')):
        tmp = DEMO / f'.{f.name}.new'
        shutil.copyfile(f, tmp)
        os.replace(tmp, DEMO / f.name)


def selftest() -> int:
    year = date.today().year + 1
    days = [date(year, m, 1) for m in range(1, 13)]
    leap = next(y for y in range(year, year + 4) if y % 4 == 0 and (y % 100 or y % 400 == 0))
    days.append(date(leap, 2, 29))
    bad = 0
    for d in days:
        try:
            out = build(d, quiet=True)
            n = len(list(out.glob('*.json')))
            shutil.rmtree(out.parent.parent, ignore_errors=True)
            print(f'✓ {d.isoformat()}: {n} файлів')
        except RuntimeError as e:
            bad += 1
            print(f'✗ {e}')
    print('Самоперевірка: усе зібралось.' if not bad else f'Самоперевірка: {bad} з {len(days)} дат впали. dashboard/demo/ не змінено.')
    return 1 if bad else 0


def main():
    ap = argparse.ArgumentParser(description='Зібрати dashboard/demo/*.json')
    ap.add_argument('--today', type=date.fromisoformat, default=date.today(), help='«сьогодні» демо, РРРР-ММ-ДД')
    ap.add_argument('--selftest', action='store_true', help='зібрати на 12 дат і 29 лютого в тимчасові теки, dashboard/demo/ не чіпати')
    args = ap.parse_args()
    if args.selftest:
        sys.exit(selftest())
    try:
        out = build(args.today)
    except RuntimeError as e:
        print(f'✗ {e}\ndashboard/demo/ не змінено.', file=sys.stderr)
        sys.exit(1)
    install(out)
    shutil.rmtree(out.parent.parent, ignore_errors=True)
    print(f'Готово: демо на {args.today.isoformat()}')


if __name__ == '__main__':
    main()
