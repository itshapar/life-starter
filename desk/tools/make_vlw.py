"""Onest (variable TTF) -> згладжені шрифти VLW для LovyanGFX у вигляді C-масивів.

python3 -I tools/make_vlw.py ../dashboard/fonts/Onest.ttf include/fonts.h  (з теки desk/)
Потрібні pillow і fonttools.
"""
import struct
import sys

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

UA = "".join(chr(c) for c in range(0x410, 0x450)) + "ҐґЄєІіЇї’«»"
ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
SYM = "°·–…×−₴€→↑↓"
FULL = ASCII + UA + SYM
DIGITS = " 0123456789:.,%+−-°$"

# назва, розмір px, вага, набір
FONTS = [
    ("F_S", 15, 470, FULL),
    ("F_M", 19, 520, FULL),
    ("F_L", 25, 600, FULL),
    ("F_XL", 34, 600, FULL),
    ("F_XXL", 60, 500, DIGITS),
]


def vlw(path, size, wght, chars, cmap):
    font = ImageFont.truetype(path, size)
    try:
        font.set_variation_by_axes([wght])
    except Exception:
        pass
    ascent, descent = font.getmetrics()
    glyphs, bitmaps = [], []
    for ch in sorted(set(chars), key=ord):
        if ord(ch) not in cmap:
            continue
        adv = round(font.getlength(ch))
        l, t, r, b = font.getbbox(ch, anchor="ls")
        w, h = max(r - l, 0), max(b - t, 0)
        if w == 0 or h == 0:
            w, h, l, t = 1, 1, 0, 0
            bmp = b"\x00"
        else:
            img = Image.new("L", (w, h), 0)
            ImageDraw.Draw(img).text((-l, -t), ch, font=font, fill=255, anchor="ls")
            bmp = img.tobytes()
        glyphs.append((ord(ch), h, w, adv, -t, l, 0))
        bitmaps.append(bmp)
    out = struct.pack(">6i", len(glyphs), 11, size, 0, ascent, descent)
    for g in glyphs:
        out += struct.pack(">7i", *g)
    for b in bitmaps:
        out += b
    return out, len(glyphs)


def main():
    src, dst = sys.argv[1], sys.argv[2]
    cmap = TTFont(src).getBestCmap()
    parts = ["// Згенеровано tools/make_vlw.py з Onest (SIL OFL). Не правити руками.", "#pragma once", "#include <Arduino.h>"]
    total = 0
    for name, size, wght, chars in FONTS:
        data, n = vlw(src, size, wght, chars, cmap)
        total += len(data)
        body = ",".join(str(x) for x in data)
        parts.append(f"// {size}px, вага {wght}, гліфів {n}, {len(data)} байт")
        parts.append(f"static const uint8_t {name}[] PROGMEM = {{{body}}};")
    open(dst, "w").write("\n".join(parts) + "\n")
    print(f"ok: {total} bytes")


if __name__ == "__main__":
    main()
