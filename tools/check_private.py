#!/usr/bin/env python3
"""Сторож приватних даних: не дає закомітити чи запушити секрети й особисте.

Запуск з кореня репо (лише стандартна бібліотека Python):
  python3 -I -B tools/check_private.py            файли робочої теки (як піде в коміт)
  python3 -I -B tools/check_private.py --staged   лише те, що в git add (pre-commit)
  python3 -I -B tools/check_private.py --history  уся історія git, автори, коміти й теги (pre-push, CI)

Два шари перевірок:
1. Загальні правила (у цьому файлі): ключі API, JWT, токен бота, адреса чужого
   проєкту Supabase, пошта, IBAN, номер картки, телефон, домашня тека, GPS і камера в фото.
   Тип файлу визначається за вмістом, а не розширенням: текст у UTF-8 і UTF-16, текст
   метаданих картинок (PNG tEXt/zTXt/iTXt, EXIF, XMP у PNG, JPEG, WebP, HEIC) і відкритий
   текст у будь-якому чанку, сегменті й хвості картинки; дані поза пікселями (чужі чанки,
   APP3-APP15, байти після кінця) самі по собі знахідка. base64 у data:-адресах і будь-де
   в тексті. PDF, архіви, бази та інші бінарні файли лише через BINARY_OK (шлях + SHA-256).
   Git LFS (filter=lfs у .gitattributes чи вказівник LFS) зупиняє перевірку: вміст LFS
   іде повз сторожа. Файли з git update-index --skip-worktree у режимі робочої теки
   пропускаються (у коміт вони не підуть), у --staged і --history перевіряється все.
   Свідомий виняток на рядку: допиши в цей рядок коментар `private-ok`.
2. Твої приватні маркери: ім'я, пошта, ref бази, імена близьких, адреса тощо.
   Список НЕ лежить у репо (інакше він сам був би витоком):
   - локально файл ~/.config/life-starter/private-markers.txt (або шлях у LIFE_PRIVATE_MARKERS_FILE);
   - у GitHub Actions секрет репозиторію PRIVATE_MARKERS (той самий текст).
   Рядок файлу = підрядок без урахування регістру; `re:` на початку = регулярний вираз;
   `#` = коментар. Для маркерів винятків немає. Знайдений маркер друкується лише
   номером рядка у файлі маркерів, сам текст ніколи.
"""

import base64
import binascii
import hashlib
import os
import re
import struct
import zlib
import subprocess
import sys
import unicodedata
from pathlib import Path

MAX_BYTES = 2_000_000
TEXT_EXT = {
    ".md", ".txt", ".js", ".mjs", ".ts", ".json", ".sql", ".sh", ".py", ".toml", ".yml",
    ".yaml", ".html", ".css", ".svg", ".csv", ".env", ".example", ".webmanifest", "",
}
MAX_DATA_URI = 1_000_000  # base64 у data:-адресах розкодовуємо до 1 МБ
MAX_INFLATE = 1_000_000  # стиснений текст у картинках розпаковуємо до 1 МБ (захист від «бомби»)
DATA_URI = re.compile(rb"data:[\w.+/-]*(?:;[\w.+=-]+)*;base64,([A-Za-z0-9+/=\s]{16,})")
# base64 будь-де в тексті (atob("…"), рядок у JSON), зокрема URL-варіант і рядки, розбиті переносами
B64_RUN = re.compile(r"(?<![A-Za-z0-9+/_-])(?:[A-Za-z0-9+/_-]{16,}={0,2}(?:\\n|[ \t]*\r?\n[ \t]*)?)+")
SKIP_PATHS = ("tools/check_private.py",)  # тут самі шаблони правил
# Великі й бінарні файли сторож прочитати не може, тому не пропускає їх мовчки.
# Свідомий виняток: шлях файлу і SHA-256 його вмісту (інший файл на тому ж місці не пройде).
# Хеш: python3 -c "import hashlib,sys;print(hashlib.sha256(open(sys.argv[1],'rb').read()).hexdigest())" ФАЙЛ
BINARY_OK = {
    # шрифт Onest, ліцензія OFL (dashboard/fonts/OFL.txt)
    "dashboard/fonts/Onest.ttf": "966c5c29b4755da84b6854d5c21dd4eaa2420225d0e9874de602de176d4a9f31",
    # шрифт Fixel Display для віджета Mac, ліцензія OFL (widget/mac/Fonts/OFL.txt)
    "widget/mac/Fonts/FixelDisplay-Light.otf": "08be1e9e54ebd8fb79347ed94b81a6bbe713eb649584256173fa9ae29fb00c7b",
    "widget/mac/Fonts/FixelDisplay-Medium.otf": "19dc9816fd5daf1883cd5597c27225badce4974d5a25379007af9aa5fc35c5f0",
    "widget/mac/Fonts/FixelDisplay-Regular.otf": "a78277c8a164e87622505cf2c92f16effa384f0aa50d17f93687b214abb95372",
    "widget/mac/Fonts/FixelDisplay-SemiBold.otf": "d5932e9fece8e8ec939ff2fb62daf824fadcde339f43c3dd81d2f62b4c1f9bab",
}
# Бінарні формати, всередині яких текст стиснений чи закодований: прочитати їх сторож не може
BINARY_SIGS = ((b"%PDF", "PDF"), (b"PK\x03\x04", "архів zip, docx чи xlsx"), (b"PK\x05\x06", "архів zip"),
               (b"\x1f\x8b", "архів gzip"), (b"7z\xbc\xaf\x27\x1c", "архів 7z"), (b"\xfd7zXZ\x00", "архів xz"),
               (b"Rar!\x1a\x07", "архів rar"), (b"SQLite format 3\x00", "база SQLite"), (b"GIF8", "картинка GIF"),
               (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "старий документ Office"))
LFS_POINTER = b"version https://git-lfs.github.com/spec/"
LFS_ATTR = re.compile(rb"filter\s*=\s*lfs")
# У GitHub Actions журнал часто публічний: там не друкуємо ні шляхів файлів (у назві вже
# може бути приватне), ні жодного символу знайденого, лише номер версії файлу.
CI = bool(os.environ.get("GITHUB_ACTIONS"))

# Пошта, яку можна лишати: приклади, службові адреси і заглушка з шаблону supabase/config.toml.
OK_EMAIL = re.compile(
    r"(@(example\.(com|org|net)|users\.noreply\.github\.com|noreply\.github\.com)"
    r"|^admin@email\.com|^noreply@anthropic\.com"  # підпис Co-Authored-By від Claude Code
    r"|^noreply@github\.com)$", re.I)  # комітер злиття PR кнопкою на GitHub
# Прихована адреса GitHub: у ній лише логін, а він і так видно в адресі репозиторію,
# тож маркер-нік не має блокувати коміт з такою поштою.
GH_NOREPLY = re.compile(r"^(\d+\+)?[A-Za-z0-9-]+@users\.noreply\.github\.com$", re.I)
# Автоматичний рядок GitHub при злитті PR кнопкою: «Merge pull request #N from <логін>/<гілка>».
# Якщо логін у ньому той самий, що в автора цього коміту, він і так видно в адресі репозиторію
# і в самому коміті, тож маркер-нік на цьому рядку не знахідка. Решта повідомлення перевіряється як завжди.
GH_MERGE_LINE = re.compile(r"\AMerge pull request #\d+ from ([A-Za-z0-9-]+)/")

RULES = [
    ("приватний ключ", re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----")),
    ("JWT (ключ Supabase чи токен сесії)",
     re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+")),
    ("ключ Supabase", re.compile(r"\bsb_(secret|publishable)_[A-Za-z0-9_-]{16,}")),
    ("ключ Anthropic", re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}")),
    ("ключ OpenAI", re.compile(r"\bsk-(?!ant-)(proj-)?[A-Za-z0-9_-]{32,}")),
    ("ключ Groq", re.compile(r"\bgsk_[A-Za-z0-9]{20,}")),
    ("ключ Google", re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b")),
    ("токен GitHub", re.compile(r"\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})")),
    ("токен Telegram-бота", re.compile(r"\b\d{8,10}:AA[A-Za-z0-9_-]{33}\b")),
    ("токен Vercel чи id команди", re.compile(r"\bteam_[A-Za-z0-9]{24}\b")),
    ("пароль в адресі бази", re.compile(r"postgres(ql)?://[^:/\s]+:[^@\s<>]+@", re.I)),
    ("адреса конкретного проєкту Supabase",
     re.compile(r"\b(?!x{20})[a-z]{20}\.supabase\.(co|in)\b")),
    ("IBAN", re.compile(r"\b[A-Z]{2}\d{2}(?: ?\d){11,30}\b")),
    ("телефон", re.compile(r"(?<![\d.])\+?380[\s-]?\(?\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}(?!\d)")),
    ("домашня тека з іменем користувача",
     re.compile(r"(/Users/(?!Shared/)[A-Za-z0-9._-]+/|/home/(?!runner/)[a-z0-9._-]+/|C:\\Users\\[^\\\s]+\\)")),
]
# Фрагмент, без якого правило не може збігтися: якщо його немає у файлі, правило там не шукаємо.
# Це лише пришвидшення (правила з \\b на початку не вміють швидко шукати літерал), результат той самий.
RULE_HINTS = {
    "приватний ключ": ("PRIVATE KEY-----",), "JWT (ключ Supabase чи токен сесії)": ("eyJ",),
    "ключ Supabase": ("sb_",), "ключ Anthropic": ("sk-ant-",), "ключ OpenAI": ("sk-",), "ключ Groq": ("gsk_",),
    "ключ Google": ("AIza",), "токен GitHub": ("gh", "github_pat_"), "токен Telegram-бота": (":AA",),
    "токен Vercel чи id команди": ("team_",), "пароль в адресі бази": ("postgres",),  # без урахування регістру
    "адреса конкретного проєкту Supabase": (".supabase.",), "телефон": ("380",),
    "домашня тека з іменем користувача": ("/Users/", "/home/", "C:\\Users\\"),
}
EMAIL = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
CARD = re.compile(r"(?<![\d.])(?:\d[ -]?){15}\d(?![\d.])")


def luhn(digits):
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2:
            d = d * 2 - 9 if d > 4 else d * 2
        total += d
    return total % 10 == 0


def mask(s):
    s = s.strip()
    if CI:
        return "…"
    return (s[:4] + "…") if len(s) > 4 else "…"


def path_of(name):
    return name.split(" (версія")[0]


def shown(name):
    """Як назвати файл у звіті: локально шлях, у CI лише номер версії."""
    if not CI or name.startswith("повідомлення коміту"):
        return name
    m = re.search(r"\(версія (\w+)\)", name)
    return f"об'єкт {m.group(1)}" if m else "файл"


def load_markers():
    """[(номер рядка, скомпільований вираз)]: із секрету CI та/або локального файлу."""
    texts = []
    env = os.environ.get("PRIVATE_MARKERS", "")
    if env.strip():
        texts.append(("секрет PRIVATE_MARKERS", env))
    path = Path(os.environ.get("LIFE_PRIVATE_MARKERS_FILE",
                               Path.home() / ".config/life-starter/private-markers.txt"))
    if path.is_file():
        texts.append((str(path), path.read_text(encoding="utf-8")))
    markers = []
    for source, text in texts:
        for n, line in enumerate(text.splitlines(), 1):
            line = unicodedata.normalize("NFC", line.strip())
            if not line or line.startswith("#"):
                continue
            label = f"маркер №{n} ({'секрет CI' if source.startswith('секрет') else 'файл маркерів'})"
            try:
                if line.startswith("re:"):
                    rx = re.compile(line[3:], re.I)
                else:
                    rx = re.compile(re.escape(line), re.I)
            except re.error:
                # журнал CI публічний: там без номера маркера, лише факт
                print(f"! {'один з маркерів' if CI else label}: зламаний регулярний вираз, пропускаю", file=sys.stderr)
                continue
            markers.append((label, rx))
    return markers


def scan_text(name, text, markers, findings):
    nfc_name = unicodedata.normalize("NFC", name)
    for label, rx in markers:
        if rx.search(name) or rx.search(nfc_name):
            findings.append(f"{shown(name)}: {label} у назві файлу")
    rules_off = path_of(name) in SKIP_PATHS
    name = shown(name)
    # Методи search беремо один раз: у циклі по рядках це мільйони викликів
    msearch = [(label, rx.search) for label, rx in markers]
    folded = None
    rsearch = []
    for label, rx in RULES:
        hints = RULE_HINTS.get(label)
        if hints and rx.flags & re.I:
            folded = text.casefold() if folded is None else folded
            if not any(h.casefold() in folded for h in hints):
                continue
        elif hints and not any(h in text for h in hints):
            continue
        rsearch.append((label, rx.search))
    email = "@" in text
    for ln, line in enumerate(text.splitlines(), 1):
        for label in [label for label, f in msearch if f(line)]:
            findings.append(f"{name}:{ln}: {label}")
        if rules_off or "private-ok" in line:
            continue
        for label, f in rsearch:
            m = f(line)
            if m:
                findings.append(f"{name}:{ln}: {label} ({mask(m.group(0))})")
        for m in (EMAIL.finditer(line) if email else ()):
            if not OK_EMAIL.search(m.group(0)):
                findings.append(f"{name}:{ln}: пошта ({mask(m.group(0))})")
        for m in CARD.finditer(line):
            digits = re.sub(r"\D", "", m.group(0))
            if luhn(digits) and len(set(digits)) > 2:
                findings.append(f"{name}:{ln}: схоже на номер картки ({mask(digits)})")


def image_kind(data):
    """Картинка за сигнатурою (а не розширенням): png, jpeg, webp, tiff, heic чи None."""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data[:4] in (b"II*\x00", b"MM\x00*"):
        return "tiff"
    if data[4:8] == b"ftyp" and data[8:12] in (b"heic", b"heix", b"mif1", b"msf1", b"hevc", b"avif"):
        return "heic"
    return None


EXIF_TEXT_TAGS = {0x010E: "опис", 0x010F: "виробник камери", 0x0110: "модель камери", 0x0131: "програма",
                  0x013B: "автор", 0x8298: "авторське право", 0x9003: "дата зйомки", 0x9286: "коментар",
                  0xA430: "власник камери", 0xA431: "серійний номер", 0xA434: "об'єктив",
                  0x9C9B: "назва", 0x9C9C: "коментар", 0x9C9D: "автор", 0x9C9E: "ключові слова", 0x9C9F: "тема"}
# Що в EXIF саме по собі розкриває людину чи пристрій (решта, як-от розміри, нешкідлива)
EXIF_REVEALING = {0x010F, 0x0110, 0x013B, 0x9003, 0xA430, 0xA431, 0x9C9D}


def parse_exif(tiff):
    """EXIF (TIFF-структура) -> ({тег: текст}, чи є GPS). Лише IFD0, Exif і GPS, без залежностей."""
    out, gps = {}, False
    if len(tiff) < 8 or tiff[:2] not in (b"II", b"MM"):
        return out, gps
    e = "<" if tiff[:2] == b"II" else ">"
    sizes = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8}

    def ifd(off, depth=0):
        nonlocal gps
        if depth > 3 or off + 2 > len(tiff):
            return
        (n,) = struct.unpack(e + "H", tiff[off:off + 2])
        for i in range(min(n, 512)):
            at = off + 2 + i * 12
            if at + 12 > len(tiff):
                return
            tag, typ, cnt = struct.unpack(e + "HHI", tiff[at:at + 8])
            size = sizes.get(typ, 1) * cnt
            vo = at + 8 if size <= 4 else struct.unpack(e + "I", tiff[at + 8:at + 12])[0]
            if tag in (0x8769, 0xA005) and typ in (4, 13):
                ifd(struct.unpack(e + "I", tiff[at + 8:at + 12])[0], depth + 1)
            elif tag == 0x8825:
                (g,) = struct.unpack(e + "I", tiff[at + 8:at + 12])
                if g + 2 <= len(tiff) and struct.unpack(e + "H", tiff[g:g + 2])[0] > 0:
                    gps = True
            elif tag in EXIF_TEXT_TAGS and typ in (1, 2, 7) and vo + size <= len(tiff):
                raw = tiff[vo:vo + min(size, 65536)]
                if tag in (0x9C9B, 0x9C9C, 0x9C9D, 0x9C9E, 0x9C9F):
                    txt = raw.decode("utf-16-le", "replace")
                elif tag == 0x9286 and raw[:8] in (b"UNICODE\x00",):
                    txt = raw[8:].decode("utf-16-be" if e == ">" else "utf-16-le", "replace")
                else:
                    txt = (raw[8:] if tag == 0x9286 else raw).decode("utf-8", "replace")
                txt = txt.replace("\x00", " ").strip()
                if txt:
                    out[tag] = txt
    try:
        (first,) = struct.unpack(e + "I", tiff[4:8])
        ifd(first)
    except struct.error:
        pass
    return out, gps


def inflate(v):
    """zlib з межею: (текст, чи обрізано). «Бомба» не з'їсть пам'ять і час."""
    d = zlib.decompressobj()
    out = d.decompress(v, MAX_INFLATE)
    return out, bool(d.unconsumed_tail)


# Чанки PNG, які несуть лише картинку. Текстові чанки (tEXt, zTXt, iTXt, eXIf) розбираються окремо.
PNG_OK = {b"IHDR", b"PLTE", b"IDAT", b"IEND", b"tRNS", b"gAMA", b"cHRM", b"sRGB", b"iCCP", b"cICP", b"sBIT",
          b"pHYs", b"bKGD", b"acTL", b"fcTL", b"fdAT",  # анімований PNG
          b"iDOT",  # службовий чанк скрінів macOS: лише зсуви в файлі
          b"tEXt", b"zTXt", b"iTXt", b"eXIf"}
PNG_PIXELS = {b"IDAT", b"fdAT"}
WEBP_OK = {b"VP8 ", b"VP8L", b"VP8X", b"ALPH", b"ANIM", b"ANMF", b"ICCP", b"EXIF", b"XMP "}
WEBP_PIXELS = {b"VP8 ", b"VP8L", b"ALPH", b"ANMF"}


def xmp_blocks(data):
    """XMP де завгодно (HEIC, нерозпізнані місця). Пошук рядком, без регулярного виразу: лінійний час."""
    out, i, end = [], 0, min(len(data), 4_000_000)
    while len(out) < 50:
        a = data.find(b"<x:xmpmeta", i, end)
        if a < 0:
            break
        b = data.find(b"</x:xmpmeta>", a, end)
        if b < 0:
            break
        out.append(data[a:b + 12].decode("utf-8", "replace"))
        i = b + 12
    return out


def image_meta(kind, data):
    """Картинка -> (EXIF-блоки, тексти метаданих, зайві частини, байти поза пікселями).
    «Байти поза пікселями» це всі чанки, сегменти і хвіст, крім стиснених пікселів: у них шукається відкритий текст."""
    exifs, texts, extra, rest = [], [], [], []
    if kind == "png":
        i = 8
        while i + 8 <= len(data):
            n, typ = struct.unpack(">I4s", data[i:i + 8])
            body = data[i + 8:i + 8 + n]
            if typ not in PNG_PIXELS:
                rest.append(data[i:i + 12 + n])
            if typ not in PNG_OK:
                extra.append(f"чанк {typ.decode('latin-1')!r}")
            try:
                if typ == b"tEXt":
                    k, _, v = body.partition(b"\0")
                    texts.append(f"{k.decode('latin-1')}: {v.decode('latin-1')}")
                elif typ == b"zTXt":
                    k, _, v = body.partition(b"\0")
                    t, cut = inflate(v[1:])
                    if cut:
                        extra.append("стиснений текст понад 1 МБ")
                    texts.append(f"{k.decode('latin-1')}: {t.decode('latin-1')}")
                elif typ == b"iTXt":
                    k, _, rest_ = body.partition(b"\0")
                    comp, rest_ = rest_[0], rest_[2:]
                    lang, _, rest_ = rest_.partition(b"\0")
                    tkey, _, v = rest_.partition(b"\0")
                    if comp:
                        v, cut = inflate(v)
                        if cut:
                            extra.append("стиснений текст понад 1 МБ")
                    texts.append(f"{k.decode('latin-1')}: {tkey.decode('utf-8', 'replace')} {v.decode('utf-8', 'replace')}")
                elif typ == b"eXIf":
                    exifs.append(body)
            except (zlib.error, IndexError):
                texts.append(f"{typ.decode('latin-1')}: (не розібрати)")
            i += 12 + n
            if typ == b"IEND":
                tail = data[i:]
                if tail.strip(b"\0"):
                    extra.append("дані після кінця картинки (IEND)")
                    rest.append(tail)
                break
    elif kind == "jpeg":
        i, tail = 2, b""
        while i + 2 <= len(data):
            if data[i] != 0xFF:  # пошкоджений файл: решту просто перевіряємо як байти
                rest.append(data[i:])
                break
            marker = data[i + 1]
            if marker == 0xFF:
                i += 1
                continue
            if marker == 0xD9:  # кінець картинки
                tail = data[i + 2:]
                break
            if marker == 0x01 or 0xD0 <= marker <= 0xD7:
                i += 2
                continue
            if i + 4 > len(data):
                break
            (n,) = struct.unpack(">H", data[i + 2:i + 4])
            body = data[i + 4:i + 2 + n]
            rest.append(body)
            if marker == 0xE1:
                if body.startswith(b"Exif\0\0"):
                    exifs.append(body[6:])
                elif not body.startswith((b"http://ns.adobe.com/xap/1.0/\0", b"http://ns.adobe.com/xmp/extension/\0")):
                    extra.append("сегмент APP1")
            elif marker == 0xFE:  # коментар JPEG
                texts.append(body.decode("utf-8", "replace"))
            elif 0xE3 <= marker <= 0xEF and not (marker == 0xEE and body.startswith(b"Adobe") and n <= 16):
                extra.append(f"сегмент APP{marker - 0xE0}" + (" (IPTC: автор, права)" if marker == 0xED else ""))
            i += 2 + max(n, 2)
            if marker == 0xDA:  # стиснені пікселі до наступного маркера (FF00 і RSTn всередині не маркери)
                j = i
                while True:
                    j = data.find(b"\xff", j)
                    if j < 0 or j + 1 >= len(data):
                        j = len(data)
                        break
                    nx = data[j + 1]
                    if nx == 0 or 0xD0 <= nx <= 0xD7:
                        j += 2
                    elif nx == 0xFF:
                        j += 1
                    else:
                        break
                i = j
        if tail.strip(b"\0"):
            extra.append("дані після кінця картинки (FFD9)")
            rest.append(tail)
    elif kind == "webp":
        i = 12
        end = min(len(data), 8 + struct.unpack("<I", data[4:8])[0])
        while i + 8 <= end:
            typ, n = data[i:i + 4], struct.unpack("<I", data[i + 4:i + 8])[0]
            body = data[i + 8:i + 8 + n]
            if typ not in WEBP_PIXELS:
                rest.append(data[i:i + 8 + n])
            if typ not in WEBP_OK:
                extra.append(f"чанк {typ.decode('latin-1')!r}")
            if typ == b"EXIF":
                exifs.append(body[6:] if body.startswith(b"Exif\0\0") else body)
            elif typ == b"XMP ":
                texts.append(body.decode("utf-8", "replace"))
            i += 8 + n + (n & 1)
        if data[end:].strip(b"\0"):
            extra.append("дані після кінця картинки")
            rest.append(data[end:])
    elif kind == "tiff":
        exifs.append(data)
        rest.append(data)
    else:  # heic: EXIF лежить окремим елементом, XMP текстом
        j = data.find(b"Exif\0\0")
        if j >= 0:
            exifs.append(data[j + 6:j + 6 + 1_000_000])
        rest.append(data)
    texts += xmp_blocks(data)
    return exifs, texts, extra, b"\n".join(rest)


def scan_image(name, kind, data, markers, findings):
    exifs, texts, extra, rest = image_meta(kind, data)
    revealing, gps = set(), False
    for ex in exifs:
        tags, g = parse_exif(ex)
        gps |= g
        revealing |= {EXIF_TEXT_TAGS[t] for t in tags if t in EXIF_REVEALING}
        texts += [f"{EXIF_TEXT_TAGS[t]}: {v}" for t, v in tags.items()]
    xmp = "\n".join(dict.fromkeys(texts))
    if re.search(r"GPS(Latitude|Longitude|Position)", xmp):
        gps = True
    for k, label in (("tiff:Make", "виробник камери"), ("tiff:Model", "модель камери"),
                     ("exif:DateTimeOriginal", "дата зйомки"), ("photoshop:DateCreated", "дата зйомки"),
                     ("aux:SerialNumber", "серійний номер"), ("exifEX:BodySerialNumber", "серійний номер")):
        if k in xmp:
            revealing.add(label)
    if gps:
        revealing.add("GPS")
    if revealing:
        findings.append(f"{shown(name)}: у метаданих картинки {', '.join(sorted(revealing))}; "
                        "збережи без метаданих (наприклад, експорт без EXIF чи скрін екрана)")
    if extra:
        findings.append(f"{shown(name)}: у картинці є дані поза пікселями ({', '.join(dict.fromkeys(extra))}); "
                        "збережи картинку заново без метаданих (експорт чи скрін екрана)")
    meta = []
    if texts:
        scan_text(f"{name} (метадані)", xmp, markers, meta)
    # Відкритий текст у будь-якому чанку, сегменті чи хвості. Те, що вже знайдено в метаданих, не дублюємо.
    raw = []
    scan_text(f"{name} (байти)", rest.decode("utf-8", "replace"), markers, raw)
    seen = {f.split(": ", 1)[-1] for f in meta}
    findings += meta + [f for f in raw if f.split(": ", 1)[-1] not in seen]


def decode_text(data):
    """Байти -> текст або None (бінарний). UTF-8, UTF-16/32 з BOM, UTF-16 без BOM за нулями.
    Нульовий байт шукається в усьому файлі: бінарний хвіст після тексту теж робить файл бінарним."""
    for bom, enc in ((b"\xef\xbb\xbf", "utf-8"), (b"\xff\xfe\x00\x00", "utf-32-le"), (b"\x00\x00\xfe\xff", "utf-32-be"),
                     (b"\xff\xfe", "utf-16-le"), (b"\xfe\xff", "utf-16-be")):
        if data.startswith(bom):
            return data[len(bom):].decode(enc, "replace")
    if b"\0" not in data:
        return data.decode("utf-8", "replace")
    head = data[:8192]
    even, odd = head[0::2].count(0), head[1::2].count(0)
    half = len(head) // 2 or 1
    for enc, zeros in (("utf-16-le", odd), ("utf-16-be", even)):
        if zeros > 0.3 * half:
            text = data.decode(enc, "replace")
            printable = sum(ch.isprintable() or ch in "\r\n\t" for ch in text)
            if printable > 0.9 * len(text):
                return text
    return None


def as_text(raw):
    """Розкодований base64 -> текст, лише якщо це справді читабельний UTF-8 (інакше None)."""
    if len(raw) < 8:
        return None
    text = raw.decode("utf-8", "replace")  # кілька байтів сміття на початку (зсув) не заважають
    printable = sum((ch.isprintable() and ch != "\ufffd") or ch in "\r\n\t" for ch in text)
    return text if printable >= 0.9 * len(text) else None


def b64_candidates(s):
    """Рядок base64 -> розкодовані байти: цілий рядок, шматки між '=' і зсуви на 1-3 символи
    (коли перед base64 прилип символ з того ж алфавіту)."""
    pieces = [s] + ([p for p in s.split("=") if len(p) >= 40] if "=" in s.rstrip("=") else [])
    for piece in pieces:
        piece = piece.rstrip("=").translate(B64_URL)
        for off in range(4):
            p = piece[off:]
            if len(p) % 4 == 1:
                p = p[:-1]
            try:
                yield base64.b64decode(p + "=" * (-len(p) % 4), validate=True)
            except (binascii.Error, ValueError):
                continue


B64_URL = str.maketrans("-_", "+/")


def scan_base64(name, text, markers, findings, depth):
    """base64 поза data:-адресами: atob("…"), значення в JSON, рядки PEM."""
    n = 0
    for m in B64_RUN.finditer(text):
        if m.end() - m.start() < 24 or text[max(0, m.start() - 7):m.start()] == "base64,":
            continue  # закоротке; data:-адреси розбираються окремо
        s = re.sub(r"\\n|\s", "", m.group(0))
        if len(s) < 24:
            continue
        s = s[:MAX_DATA_URI * 4 // 3 + 4]
        for raw in b64_candidates(s):
            kind = image_kind(raw)
            inner = None if kind else as_text(raw)
            if kind or inner is not None:
                n += 1
                sub = f"{name} (base64 {n})"
                if kind:
                    scan_image(sub, kind, raw, markers, findings)
                else:
                    scan_text(sub, inner, markers, findings)
                    if depth < 1:
                        scan_base64(sub, inner, markers, findings, depth + 1)
                break


def binary_ok(name, data):
    want = BINARY_OK.get(path_of(name))
    return bool(want) and hashlib.sha256(data).hexdigest() == want


def binary_finding(name, data, what):
    if binary_ok(name, data):
        return None
    if path_of(name) in BINARY_OK:
        return (f"{shown(name)}: файл є в BINARY_OK, але його вміст змінився (SHA-256 не збігається). "
                f"Якщо заміна свідома, впиши новий хеш у BINARY_OK: {hashlib.sha256(data).hexdigest()}")
    return (f"{shown(name)}: {what}, сторож не може його перевірити. "
            "Якщо він свідомо в репо, додай шлях і SHA-256 у BINARY_OK")


def scan_blob(name, data, markers, findings, depth=0):
    path = path_of(name)
    if depth == 0 and data.startswith(LFS_POINTER):
        findings.append(f"{shown(name)}: файл під Git LFS. У git лежить лише вказівник, а вміст іде на сервер LFS "
                        "повз сторожа. Прибери LFS для цього файлу (git lfs untrack, git lfs migrate export)")
        return
    if depth == 0 and Path(path).name == ".gitattributes" and LFS_ATTR.search(data):
        findings.append(f"{shown(name)}: у .gitattributes увімкнено Git LFS (filter=lfs). Вміст таких файлів іде "
                        "на сервер LFS повз сторожа і CI. Прибери ці рядки (git lfs untrack) і поклади файли звичайно")
    if len(data) > MAX_BYTES:
        f = binary_finding(name, data, "великий файл (експорт, PDF, таблиця, база?)")
        if f:
            findings.append(f)
        return
    kind = image_kind(data)
    if kind:
        ext = Path(path).suffix.lower()
        if depth == 0 and ext in TEXT_EXT:
            findings.append(f"{shown(name)}: розширення {ext or '(немає)'} не збігається з вмістом (це картинка "
                            f"{kind}). Перейменуй файл або прибери його")
        scan_image(name, kind, data, markers, findings)
        return
    sig = next((what for s, what in BINARY_SIGS if data.startswith(s)), None)
    text = None if sig else decode_text(data)
    if text is None:
        f = binary_finding(name, data, f"бінарний файл ({sig or 'експорт, таблиця, база?'})")
        if f:
            findings.append(f)
        return
    scan_text(name, text, markers, findings)
    # Той самий текст в іншому записі маркер не бачить: розкладені літери з macOS (NFD: й = и + бреве),
    # json.dump за замовчуванням (\u041f…, у JS ще \u{41f}), байти в лапках (\xd0\x9f…), HTML-сутності
    # (&#1055;), адреси (%D0%9F…), листи .eml (quoted-printable =D0=9F…). Перевіряємо і розкодований варіант.
    if depth < 2:
        for label, dec in (("NFC", unescape_nfc), ("\\u-екранування", unescape_json),
                           ("\\x-екранування", unescape_hex), ("HTML-сутності", unescape_html),
                           ("%-кодування", unescape_pct), ("quoted-printable", unescape_qp)):
            alt = dec(text)
            if alt is not None and alt != text:
                scan_text(f"{name} ({label})", alt, markers, findings)
    if depth < 2:
        for i, m in enumerate(DATA_URI.finditer(text.encode("utf-8")), 1):
            raw = re.sub(rb"\s", b"", m.group(1))[:MAX_DATA_URI * 4 // 3 + 4]
            try:
                inner = base64.b64decode(raw + b"=" * (-len(raw) % 4))
            except (binascii.Error, ValueError):
                continue
            scan_blob(f"{name} (data:-вкладення {i})", inner, markers, findings, depth + 1)
        scan_base64(name, text, markers, findings, depth)


U_ESC = re.compile(r"\\u\{([0-9a-fA-F]{1,6})\}|\\u([dD][89abAB][0-9a-fA-F]{2})\\u([dD][c-fC-F][0-9a-fA-F]{2})"
                   r"|\\u([0-9a-fA-F]{4})")
X_ESC = re.compile(r"(?:\\x[0-9a-fA-F]{2})+")
H_ESC = re.compile(r"&#(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}));")
P_ESC = re.compile(r"(?:%[0-9a-fA-F]{2})+")
Q_ESC = re.compile(r"(?:=[0-9A-F]{2})+")


def unescape_nfc(text):
    return unicodedata.normalize("NFC", text)


def _u_char(m):
    if m.group(2):  # сурогатна пара \ud83d\ude00
        cp = 0x10000 + ((int(m.group(2), 16) - 0xD800) << 10) + (int(m.group(3), 16) - 0xDC00)
    else:
        cp = int(m.group(1) or m.group(4), 16)
    return chr(cp) if cp < 0x110000 and not 0xD800 <= cp <= 0xDFFF else m.group(0)


def unescape_json(text):
    if not U_ESC.search(text):
        return None
    return U_ESC.sub(_u_char, text)


def unescape_hex(text):
    if not X_ESC.search(text):
        return None
    return X_ESC.sub(lambda m: _bytes_run(m.group(0), "\\x"), text)


def unescape_html(text):
    if not H_ESC.search(text):
        return None
    return H_ESC.sub(lambda m: chr(int(m.group(1), 16) if m.group(1) else int(m.group(2))) if
                     (int(m.group(1), 16) if m.group(1) else int(m.group(2))) < 0x110000 else m.group(0), text)


def _bytes_run(run, sep):
    try:
        return bytes(int(h, 16) for h in run.split(sep)[1:]).decode("utf-8")
    except (ValueError, UnicodeDecodeError):
        return run


def unescape_pct(text):
    if not P_ESC.search(text):
        return None
    return P_ESC.sub(lambda m: _bytes_run(m.group(0), "%"), text)


def unescape_qp(text):
    if not Q_ESC.search(text):
        return None
    return Q_ESC.sub(lambda m: _bytes_run(m.group(0), "="), text.replace("=\r\n", "").replace("=\n", ""))


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True).stdout


SKIPPED_LOCAL = []


def files_worktree():
    try:
        names = git("ls-files", "-z", "--cached", "--others", "--exclude-standard").split(b"\0")
        # файли з git update-index --skip-worktree (наприклад config.local.js зі справжнім ref) у коміт не йдуть
        local = {l[2:] for l in git("ls-files", "-v", "-z").split(b"\0") if l[:2] == b"S "}
    except (subprocess.CalledProcessError, FileNotFoundError):
        names = [str(p).encode() for p in Path(".").rglob("*") if p.is_file()]
        local = set()
    for raw in names:
        if not raw:
            continue
        if raw in local:
            SKIPPED_LOCAL.append(raw.decode())
            continue
        name = raw.decode()
        p = Path(name)
        if p.is_symlink():  # git зберігає ціль посилання як вміст файлу
            yield name, os.readlink(name).encode("utf-8", "surrogateescape")
        elif p.is_file():
            yield name, p.read_bytes()


def files_staged():
    for raw in git("diff", "--cached", "--name-only", "-z", "--diff-filter=ACMR").split(b"\0"):
        if raw:
            name = raw.decode()
            yield name, git("show", f":{name}")


def files_history(markers, findings):
    """Кожна версія кожного файлу в історії, плюс автори й повідомлення комітів і тегів."""
    seen = set()
    for line in git("rev-list", "--all", "--objects").decode().splitlines():
        sha, _, name = line.partition(" ")
        if not name or sha in seen:
            continue
        seen.add(sha)
        if git("cat-file", "-t", sha).strip() != b"blob":
            continue
        yield f"{name} (версія {sha[:8]})", git("cat-file", "-p", sha)
    log = git("log", "--all", "--format=%H%x00%an%x00%ae%x00%cn%x00%ce%x00%B%x01").decode("utf-8", "replace")
    for entry in log.split("\x01"):
        parts = entry.strip("\n").split("\0")
        if len(parts) < 6:
            continue
        sha, an, ae, cn, ce, body = parts
        check_identity(f"коміт {sha[:8]}", an, ae, cn, ce, markers, findings)
        m = GH_MERGE_LINE.match(body)
        if m and m.group(1).casefold() == an.casefold():
            body = body[:m.start(1)] + "<логін>" + body[m.end(1):]
        scan_text(f"повідомлення коміту {sha[:8]}", body, markers, findings)
    # Назви гілок і тегів теж стають публічними після push
    for ref in git("for-each-ref", "--format=%(refname:short)").decode("utf-8", "replace").splitlines():
        scan_text(f"назва посилання {ref[:40]}", ref, markers, findings)
    # Анотовані теги: хто ставив і текст тегу (git log їх не показує)
    tags = git("for-each-ref", "refs/tags",
               "--format=%(objecttype)%00%(objectname)%00%(taggername)%00%(taggeremail)%00%(contents)%01")
    for entry in tags.decode("utf-8", "replace").split("\x01"):
        parts = entry.strip("\n").split("\0")
        if len(parts) < 5 or parts[0] != "tag":
            continue
        _, sha, tn, te, body = parts
        te = te.strip("<>")
        check_identity(f"тег {sha[:8]}", tn, te, tn, te, markers, findings)
        scan_text(f"повідомлення коміту, тег {sha[:8]}", body, markers, findings)


def check_identity(where, an, ae, cn, ce, markers, findings):
    for kind, email in (("автор", ae), ("комітер", ce)):
        if email and not OK_EMAIL.search(email):
            findings.append(f"{where}: пошта {kind}а не прихована ({mask(email)}); "
                            "постав git config user.email <id>+<логін>@users.noreply.github.com")
    for kind, name, email in (("автор", an, ae), ("комітер", cn, ce)):
        gh = GH_NOREPLY.search(email or "")
        # логін з прихованої адреси GitHub і так видно в адресі репозиторію: ім'я = логін не блокуємо
        login = (email or "").split("@")[0].split("+")[-1].lower() if gh else None
        for label, rx in markers:
            if email and not gh and rx.search(email):
                findings.append(f"{where}: {label} у пошті {kind}а")
            if name and name.strip().lower() != login and rx.search(name):
                findings.append(f"{where}: {label} в імені {kind}а (git config user.name)")


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "--worktree"
    if mode not in ("--worktree", "--staged", "--history"):
        print(__doc__)
        return 2
    markers = load_markers()
    findings = []
    if mode == "--history":
        blobs = files_history(markers, findings)
    elif mode == "--staged":
        blobs = files_staged()
        try:
            git("config", "user.email")
        except subprocess.CalledProcessError:
            findings.append("цей коміт: не задано git config user.email, тож git підставить ім'я@комп'ютер. "
                            "Постав git config user.email <id>+<логін>@users.noreply.github.com")
        # Хто реально піде в коміт (з урахуванням GIT_AUTHOR_EMAIL і подібних змінних)
        for var in ("GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"):
            try:
                m = re.match(r"(.*?) <(.*?)>", git("var", var).decode("utf-8", "replace"))
            except subprocess.CalledProcessError:
                continue
            if m:
                check_identity("цей коміт", m.group(1), m.group(2), m.group(1), m.group(2), markers, findings)
    else:
        blobs = files_worktree()
    count = 0
    for name, data in blobs:
        count += 1
        try:
            scan_blob(name, data, markers, findings)
        except Exception as e:  # пошкоджений файл не має валити сторожа і не має пройти мовчки
            findings.append(f"{shown(name)}: не вдалося розібрати файл ({type(e).__name__}); "
                            "перевір його вручну або прибери")

    where = {"--worktree": "файлів", "--staged": "файлів у коміті", "--history": "версій файлів в історії"}[mode]
    if not markers:
        print("! Список приватних маркерів не знайдено: перевіряю лише загальні правила.\n"
              "  Створи ~/.config/life-starter/private-markers.txt (див. CLAUDE.md, «Захист від витоку»).",
              file=sys.stderr)
    if findings and CI:
        # Журнал Actions публічного репо бачать усі: номер об'єкта з рядком і номером маркера вказує
        # нападнику точний приватний рядок, а лічильник маркерів розкриває їх кількість. У CI лише факт.
        print(f"✗ Знайдено підозрілі місця ({len(findings)}). Подробиці лише локально: "
              "python3 -I -B tools/check_private.py --history", file=sys.stderr)
        return 1
    if findings:
        print(f"✗ Знайдено {len(findings)} підозрілих місць у {count} {where}:", file=sys.stderr)
        for f in dict.fromkeys(findings):
            print("  " + f, file=sys.stderr)
        print("Прибери їх. Свідомий виняток для загального правила: `private-ok` у тому ж рядку.",
              file=sys.stderr)
        if CI:
            print("Шлях файлу за номером об'єкта знайди локально: git rev-list --all --objects | grep <номер>",
                  file=sys.stderr)
        return 1
    if SKIPPED_LOCAL:
        print(f"  Пропущено {len(SKIPPED_LOCAL)} локальних файлів (skip-worktree, у коміт не йдуть): "
              + ", ".join(SKIPPED_LOCAL[:5]))
    print(f"✓ Перевірено {count} {where}" + ("" if CI else f", маркерів: {len(markers)}") + ". Чисто.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
