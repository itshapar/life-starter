"""LIFE Desk, екран Cozy: піксельні сцени 160×120 (на екрані ×2) -> include/cozy_art.h.

Кожна сцена: власна палітра на 15 кольорів (індекс 0 = прозорий у спрайтах), тло 4 біти на піксель,
спрайти з кадрами і опис руху для рушія в main.cpp: шари (цикл, маятник, рідкісний рух, плавець),
частинки без стану (дощ, сніг, пара й іскри, мерехтіння, відблиски) і анімація палітри (вогонь, світіння).
Усе намальовано тут кодом, без чужих картинок.

  python3 -I tools/make_cozy.py include/cozy_art.h [тека_для_прев'ю]   (з теки desk/)
Потрібні pillow і numpy: python3 -m venv .venv && .venv/bin/pip install pillow numpy
"""
import math
import random
import sys

import numpy as np
from PIL import Image, ImageDraw

W, H = 160, 120
BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16.0

# типи для рушія (мають збігатися з enum у cozy_art.h)
L_LOOP, L_PING, L_BLINK, L_SWIM = 0, 1, 2, 3
P_RAIN, P_SNOW, P_RISE, P_TWINKLE, P_SHIMMER, P_WISP = 0, 1, 2, 3, 4, 5
A_FLICKER, A_PULSE = 0, 1


class Canvas:
    def __init__(self, w=W, h=H, fill=0):
        self.a = np.full((h, w), fill, dtype=np.uint8)
        self.w, self.h = w, h

    def img(self):
        return Image.fromarray(self.a, "L")

    def put(self, im):
        self.a = np.array(im, dtype=np.uint8)

    def draw(self, fn):
        im = self.img()
        fn(ImageDraw.Draw(im))
        self.put(im)

    def rect(self, x0, y0, x1, y1, c):
        self.a[max(y0, 0):y1 + 1, max(x0, 0):x1 + 1] = c

    def px(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.a[y, x] = c

    def ellipse(self, x0, y0, x1, y1, c):
        self.draw(lambda d: d.ellipse([x0, y0, x1, y1], fill=c))

    def poly(self, pts, c):
        self.draw(lambda d: d.polygon(pts, fill=c))

    def line(self, pts, c, w=1):
        self.draw(lambda d: d.line(pts, fill=c, width=w))

    def vgrad(self, x0, y0, x1, y1, ca, cb, mask=None):
        """Дизеринг Баєра від ca (верх) до cb (низ)."""
        for y in range(y0, y1 + 1):
            t = (y - y0) / max(y1 - y0, 1)
            for x in range(x0, x1 + 1):
                if mask is not None and self.a[y, x] not in mask:
                    continue
                self.a[y, x] = cb if BAYER[y % 4][x % 4] < t else ca

    def glow(self, cx, cy, r, c, strength=1.0, only=None, ry=None):
        ry = ry or r
        for y in range(max(0, int(cy - ry)), min(self.h, int(cy + ry) + 1)):
            for x in range(max(0, int(cx - r)), min(self.w, int(cx + r) + 1)):
                d = math.hypot((x - cx) / r, (y - cy) / ry)
                if d >= 1:
                    continue
                if only is not None and self.a[y, x] not in only:
                    continue
                if BAYER[y % 4][x % 4] < (1 - d) * strength:
                    self.a[y, x] = c


def rgb(h):
    return ((h >> 16) & 255, (h >> 8) & 255, h & 255)


# ---------------------------------------------------------------- сцени
def scene_rain():
    pal = [0, 0x1A2132, 0x243049, 0x151B29, 0x0F131D, 0xE7AB5C, 0x7F95B8, 0xBFD0E6,
           0x1C1814, 0x29231C, 0x4A3626, 0x6B4E35, 0x2F5A3A, 0x4E8A4F, 0xA25A3A, 0xF3C66B]
    c = Canvas(fill=8)
    c.glow(80, 52, 92, 9, 0.75, ry=70)
    # вікно
    c.rect(28, 6, 131, 91, 10)
    c.rect(28, 6, 131, 6, 11)
    c.rect(28, 6, 28, 91, 11)
    c.vgrad(32, 10, 127, 87, 1, 2)
    rnd = random.Random(7)
    for layer, col, hmin, hmax, wmin, wmax, lit in ((0, 3, 12, 34, 6, 14, 0.16), (1, 4, 5, 18, 8, 18, 0.22)):
        x = 32
        while x <= 127:
            bw, bh = rnd.randint(wmin, wmax), rnd.randint(hmin, hmax)
            top = 87 - bh
            c.rect(x, top, min(x + bw - 1, 127), 87, col)
            if layer == 0 and rnd.random() < 0.4:
                c.rect(x + bw // 2, top - 3, x + bw // 2, top - 1, col)  # антена
            for yy in range(top + 2, 86, 3):
                for xx in range(x + 1, min(x + bw - 1, 127), 2 + layer):
                    if rnd.random() < lit:
                        c.px(xx, yy, 5)
            x += bw + rnd.randint(0, 2)
    # рами
    c.rect(78, 10, 81, 87, 10)
    c.rect(78, 10, 78, 87, 11)
    c.rect(32, 47, 127, 49, 10)
    c.rect(32, 47, 127, 47, 11)
    # підвіконня
    c.rect(22, 88, 137, 95, 10)
    c.rect(22, 88, 137, 89, 11)
    c.rect(24, 96, 135, 96, 8)
    # вазон з рослиною
    c.poly([(37, 77), (52, 77), (50, 88), (39, 88)], 14)
    c.rect(36, 76, 53, 78, 14)
    c.rect(36, 76, 53, 76, 11)
    c.rect(48, 79, 50, 87, 10)
    for ang, ln, col in ((-60, 16, 12), (-95, 20, 13), (-120, 15, 12), (-80, 22, 12), (-105, 13, 13), (-40, 12, 13)):
        a = math.radians(ang)
        x1, y1 = 44 + ln * math.cos(a), 76 + ln * math.sin(a)
        mx, my = 44 + ln * 0.5 * math.cos(a) + 2, 76 + ln * 0.5 * math.sin(a)
        c.poly([(44, 76), (mx - 2, my), (x1, y1), (mx + 2, my + 1)], col)
    # книжки і свічка справа
    c.rect(102, 82, 126, 87, 14)
    c.rect(102, 82, 126, 82, 11)
    c.rect(104, 77, 123, 81, 12)
    c.rect(104, 77, 123, 77, 13)
    c.rect(112, 69, 116, 76, 7)
    c.rect(116, 69, 116, 76, 6)
    c.rect(114, 66, 114, 68, 15)
    c.px(114, 65, 15)
    c.glow(114, 67, 10, 9, 0.5, only={8})
    # стіл
    c.rect(0, 106, 159, 119, 10)
    c.rect(0, 106, 159, 106, 11)
    for y in (110, 114, 117):
        for x in range(0, 160):
            if BAYER[y % 4][x % 4] < 0.3 and (x * 7 + y * 3) % 11 < 6:
                c.px(x, y, 8)
    layers, sprites = [], []
    parts = [
        (P_RAIN, 46, 6, 6, 32, 10, 96, 78, -2, 95, 4, 1, 5),
        (P_RAIN, 7, 7, 7, 32, 10, 96, 78, 0, 5, 2, 1, 5),
    ]
    anims = [(A_FLICKER, 15, 0xF6CF78, 0xD9893A, 120)]
    return pal, c, sprites, layers, parts, anims


def cat_tail(sway, n=16, h=24):
    s = Canvas(n, h)
    pts = []
    for i in range(40):
        t = i / 39
        x = 4 + sway * 5 * math.sin(t * math.pi * 0.8) + (t > 0.72) * (t - 0.72) / 0.28 * 4 * (1 if sway >= 0 else -1) * 1.2
        y = 1 + t * (h - 4)
        pts.append((x, y))
    for (x, y) in pts:
        s.ellipse(x - 1.5, y - 1.5, x + 1.5, y + 1.5, 13)
    for (x, y) in pts[::2]:
        s.px(int(round(x + 1.6)), int(round(y)), 14)
    return s


def scene_cat():
    pal = [0, 0x151B2E, 0x1E2741, 0x2B3657, 0x0E121C, 0xF1E7C8, 0xC7B992, 0xE8EEF7,
           0x1A1714, 0x5A3A3D, 0x40292C, 0x6B5A48, 0x3C3228, 0x0A0A0D, 0x46506F, 0x2B2520]
    c = Canvas(fill=8)
    c.rect(20, 6, 139, 86, 15)
    c.vgrad(23, 9, 136, 83, 1, 2)
    c.glow(112, 30, 30, 3, 0.9, only={1, 2})
    c.ellipse(103, 21, 121, 39, 5)
    c.ellipse(101, 23, 115, 37, 0)  # тимчасово, щоб вирізати серп тіні
    c.a[c.a == 0] = 6
    c.ellipse(105, 22, 120, 38, 5)
    for (x, y) in ((108, 26), (114, 33), (111, 31)):
        c.px(x, y, 6)
    # дахи
    rnd = random.Random(3)
    x = 23
    while x < 137:
        bw = rnd.randint(12, 22)
        top = rnd.randint(66, 74)
        c.rect(x, top, min(x + bw, 136), 83, 4)
        if rnd.random() < 0.6:
            c.poly([(x - 1, top), (x + bw // 2, top - rnd.randint(4, 7)), (x + bw + 1, top)], 4)
        if rnd.random() < 0.5:
            cx = x + rnd.randint(2, max(bw - 4, 3))
            c.rect(cx, top - 8, cx + 2, top, 4)
        for yy in range(top + 3, 82, 4):
            for xx in range(x + 2, min(x + bw - 1, 135), 4):
                if rnd.random() < 0.12:
                    c.px(xx, yy, 6)
        x += bw + 1
    c.rect(79, 9, 80, 83, 15)
    # фіранки
    for (x0, x1, tie) in ((8, 32, 26), (127, 151, 133)):
        for y in range(2, 93):
            narrow = max(0, 1 - abs(y - 58) / 22) * 7
            if x0 < 80:
                a, b = x0, int(x1 - narrow)
            else:
                a, b = int(x0 + narrow), x1
            c.rect(a, y, b, y, 9)
            for fx in range(a + 2, b, 5):
                wob = int(round(math.sin(y / 7 + fx) * 0.8))
                c.px(fx + wob, y, 10)
        c.rect(tie - 3, 56, tie + 3, 59, 11)
    c.rect(4, 1, 155, 2, 12)
    # підвіконня
    c.rect(14, 84, 146, 86, 11)
    c.rect(16, 87, 144, 92, 12)
    c.rect(16, 93, 144, 93, 8)
    # кіт зі спини (вуха окремим шаром)
    c.ellipse(57, 58, 85, 90, 13)
    c.rect(57, 80, 85, 85, 13)
    c.ellipse(62, 44, 80, 60, 13)
    c.rect(56, 84, 86, 85, 13)
    for y in range(46, 85):
        row = np.where(c.a[y, 60:90] == 13)[0]
        if len(row):
            c.px(60 + row[-1], y, 14)
    # нижче: радіатор
    for x in range(30, 130, 6):
        c.rect(x, 100, x + 3, 118, 12)
        c.rect(x, 100, x, 118, 11)
    c.rect(28, 98, 131, 99, 12)
    sprites, layers = [], []
    tail = [cat_tail(s) for s in [math.sin(i / 10 * math.pi * 2) for i in range(10)]]
    sprites.append(tail)
    ear = []
    for f in range(3):
        e = Canvas(20, 8)
        dl = [0, 2, 1][f]
        e.poly([(1, 7), (3, 0), (8, 6)], 13)
        e.poly([(11, 6), (16 + dl, 0 + dl), (18, 7)], 13)
        e.px(16 + dl, 1 + dl, 14)
        e.px(17, 4, 14)
        ear.append(e)
    sprites.append(ear)
    layers = [
        (0, L_PING, 81, 84, 0, 260, 0, 0),
        (1, L_BLINK, 61, 40, 0, 140, 6500, 0),
    ]
    parts = [
        (P_TWINKLE, 26, 3, 7, 23, 9, 113, 52, 0, 0, 900, 1, 2),
        (P_SNOW, 30, 7, 7, 23, 9, 113, 75, 2, 7, 0, 1, 4),
    ]
    anims = []
    return pal, c, sprites, layers, parts, anims


def flame_frame(f, n=8, w=44, h=40):
    s = Canvas(w, h)
    tongues = [(-11, 0.62, 0.0), (-4, 0.92, 1.7), (3, 1.0, 3.1), (10, 0.7, 4.6), (-7, 0.5, 2.4), (7, 0.55, 5.5)]
    for y in range(h):
        for x in range(w):
            v = 0.0
            fy = (h - 1 - y) / (h - 1)  # 0 знизу, 1 вгорі
            for (ox, ht, ph) in tongues:
                k = ht * (0.82 + 0.18 * math.sin(2 * math.pi * f / n + ph))
                sway = math.sin(2 * math.pi * f / n * 2 + ph + fy * 3) * 2.2 * fy
                cx = w / 2 + ox * (1 - fy * 0.5) + sway
                width = 7.5 * (1 - fy / max(k, 0.05)) ** 0.7 if fy < k else 0
                if width > 0:
                    d = abs(x - cx) / width
                    v = max(v, (1 - d) * (1 - fy / k) ** 0.35)
            if v <= 0.05:
                continue
            j = BAYER[y % 4][x % 4] * 0.12
            v += j
            col = 5 if v < 0.32 else 6 if v < 0.55 else 7 if v < 0.78 else 8
            s.px(x, y, col)
    return s


def scene_fire():
    pal = [0, 0x0D0A08, 0x2A160C, 0x3B2416, 0x6A4128, 0xC2401F, 0xEB7A22, 0xF6C14A,
           0xFCEBB0, 0x3A201A, 0x55301F, 0x7E432D, 0x24170F, 0x4F3A2A, 0x6E5440, 0x2A1F1C]
    c = Canvas(fill=12)
    rnd = random.Random(5)
    for row, y in enumerate(range(0, 120, 6)):
        off = 0 if row % 2 == 0 else 6
        for x in range(-12 + off, 160, 12):
            d = math.hypot((x + 6 - 80) / 70, (y - 75) / 55)
            col = 11 if rnd.random() < max(0, 1 - d) * 1.3 else rnd.choice([9, 10, 10])
            c.rect(x, y, x + 10, y + 4, col)
            if col != 11 and rnd.random() < 0.3:
                c.rect(x, y, x + 10, y, 11 if d < 0.6 else 10)
    # полиця
    c.rect(14, 30, 145, 31, 14)
    c.rect(14, 32, 145, 36, 13)
    c.rect(16, 37, 143, 37, 12)
    # картина і свічки на полиці
    c.rect(64, 8, 96, 29, 13)
    c.rect(66, 10, 94, 27, 2)
    c.poly([(66, 27), (74, 16), (80, 22), (86, 14), (94, 27)], 10)
    c.poly([(84, 16), (86, 14), (88, 17)], 14)
    for (x, h) in ((28, 12), (34, 8), (124, 10)):
        c.rect(x, 30 - h, x + 3, 29, 14)
        c.px(x + 1, 28 - h, 7)
        c.px(x + 1, 27 - h, 8)
    # портал каміна
    c.rect(28, 38, 131, 104, 13)
    c.rect(28, 38, 131, 39, 14)
    c.rect(28, 38, 29, 104, 14)
    # топка з аркою
    c.rect(40, 58, 119, 102, 1)
    c.ellipse(40, 46, 119, 72, 1)
    c.glow(80, 92, 34, 2, 0.95, only={1}, ry=30)
    c.rect(26, 103, 133, 110, 14)
    c.rect(26, 103, 133, 103, 8)
    c.rect(26, 109, 133, 110, 13)
    # дрова (заднє поліно)
    c.poly([(52, 96), (106, 88), (108, 94), (54, 101)], 3)
    c.line([(54, 96), (104, 89)], 4)
    c.ellipse(103, 87, 110, 95, 4)
    c.ellipse(105, 89, 108, 93, 3)
    # підлога
    c.rect(0, 111, 159, 119, 15)
    for x in range(2, 160, 6):
        c.px(x, 114, 9)
        c.px(x + 3, 117, 9)
    front = Canvas(64, 14)
    front.poly([(2, 4), (58, 9), (57, 13), (1, 9)], 3)
    front.line([(4, 5), (56, 9)], 4)
    front.ellipse(0, 3, 7, 11, 4)
    front.ellipse(2, 5, 5, 9, 3)
    front.px(30, 7, 6)
    front.px(44, 9, 5)
    sprites = [[flame_frame(f) for f in range(8)], [front]]
    layers = [(0, L_LOOP, 58, 58, 0, 110, 0, 0), (1, L_LOOP, 48, 90, 0, 1000, 0, 0)]
    parts = [(P_RISE, 14, 8, 5, 62, 72, 36, 10, 4, 15, 2600, 1, 2)]
    anims = [(A_FLICKER, 11, 0x6A3A28, 0x9C5636, 90), (A_FLICKER, 2, 0x1C0F09, 0x3E1E0E, 110)]
    return pal, c, sprites, layers, parts, anims


def scene_sea():
    pal = [0, 0x0E1325, 0x161E37, 0x232D4C, 0xDCE2F2, 0xF2E9CC, 0x323B5A, 0x0B1322,
           0x121D33, 0x1E2C48, 0xE8DDB8, 0x7F7D72, 0x08090E, 0xC9C2B4, 0x9A3B32, 0xFFE6A0]
    c = Canvas(fill=1)
    c.vgrad(0, 0, 159, 36, 1, 2)
    c.vgrad(0, 37, 159, 66, 2, 3)
    c.glow(52, 30, 24, 6, 0.85)
    c.ellipse(42, 20, 62, 40, 5)
    for (x, y) in ((47, 26), (55, 33), (50, 34), (57, 25)):
        c.px(x, y, 11)
    # море
    c.rect(0, 67, 159, 119, 8)
    c.rect(0, 67, 159, 67, 9)
    c.vgrad(0, 90, 159, 119, 8, 7)
    rnd = random.Random(4)
    for _ in range(70):
        y = rnd.randint(69, 118)
        ln = int(2 + (y - 67) / 6 + rnd.randint(0, 4))
        x = rnd.randint(0, 159)
        c.rect(x, y, min(x + ln, 159), y, 9)
    # острів і маяк
    c.poly([(108, 70), (114, 62), (124, 60), (140, 61), (152, 66), (158, 70)], 12)
    c.poly([(125, 62), (127, 36), (133, 36), (135, 62)], 13)
    for y in (42, 50, 57):
        c.rect(126, y, 134, y + 2, 14)
    c.rect(125, 35, 135, 36, 12)
    c.rect(126, 30, 134, 34, 15)
    c.rect(126, 30, 126, 34, 12)
    c.rect(134, 30, 134, 34, 12)
    c.poly([(125, 30), (130, 25), (135, 30)], 12)
    beam = [Canvas(60, 14) for _ in range(3)]
    for f, b in enumerate(beam):
        if f == 0:
            continue
        for y in range(14):
            for x in range(60):
                spread = (60 - x) / 60 * 6.5
                if abs(y - 7) <= spread and BAYER[y % 4][x % 4] < (0.55 if f == 2 else 0.3) * (x / 60 + 0.2):
                    b.px(x, y, 6)
    sprites = [beam]
    layers = [(0, L_BLINK, 66, 25, 0, 420, 5200, 0)]
    parts = [
        (P_TWINKLE, 40, 3, 4, 0, 0, 160, 60, 0, 0, 1300, 1, 3),
        (P_SHIMMER, 10, 11, 10, 46, 69, 12, 10, 3, 0, 500, 7, 9),
        (P_SHIMMER, 22, 11, 10, 38, 79, 28, 40, 6, 0, 650, 7, 9),
        (P_SHIMMER, 18, 0, 9, 0, 70, 160, 49, 5, 0, 900, 7, 8),
    ]
    anims = [(A_PULSE, 15, 0x4A3A22, 0xFFE6A0, 5200)]
    return pal, c, sprites, layers, parts, anims



# ---------------------------------------------------------------- денні сцени
def sprite_from(rows, cmap):
    h, w = len(rows), max(len(r) for r in rows)
    cv = Canvas(w, h)
    for y, r in enumerate(rows):
        for x, ch in enumerate(r):
            if ch in cmap:
                cv.px(x, y, cmap[ch])
    return cv


def cloud_sprite(w, h, body, shade):
    cv = Canvas(w, h)
    r = h // 2
    cv.ellipse(0, h - 2 * r * 3 // 4 - 1, w // 2, h - 1, body)
    cv.ellipse(w // 4, 0, w * 3 // 4, h - 1, body)
    cv.ellipse(w // 2 - 2, h // 4, w - 1, h - 1, body)
    cv.rect(2, h - 3, w - 3, h - 1, body)
    for x in range(3, w - 3):
        if BAYER[(h - 1) % 4][x % 4] < 0.6:
            cv.px(x, h - 1, shade)
    return cv


def scene_lake():
    pal = [0, 0x5E9BD3, 0x8BBFE6, 0xBEDDF1, 0xF6F7F2, 0x86A894, 0x3D6A47, 0x5E8E53,
           0x3C78A0, 0x6AA3C6, 0xEAF6FB, 0x80B24F, 0x52843A, 0x8A6844, 0xE9A23B, 0xFFF1BE]
    c = Canvas(fill=1)
    c.vgrad(0, 0, 159, 30, 1, 2)
    c.vgrad(0, 31, 159, 56, 2, 3)
    c.glow(128, 18, 22, 3, 0.8, only={1, 2})
    c.ellipse(120, 10, 136, 26, 15)
    # далекі пагорби й ліс
    c.poly([(0, 56), (22, 47), (48, 52), (76, 44), (104, 51), (130, 46), (159, 53), (159, 62), (0, 62)], 5)
    rnd = random.Random(11)
    for x in range(-4, 164, 7):
        hgt = rnd.randint(7, 13)
        col = 6 if rnd.random() < 0.5 else 7
        c.ellipse(x, 62 - hgt, x + 9, 64, col)
    c.rect(0, 60, 159, 64, 6)
    # вода
    c.rect(0, 65, 159, 101, 8)
    c.vgrad(0, 65, 159, 74, 9, 8)
    for _ in range(46):
        y = rnd.randint(68, 99)
        ln = rnd.randint(3, 9)
        x = rnd.randint(0, 159)
        c.rect(x, y, min(x + ln, 159), y, 9)
    for y in range(67, 100, 2):  # доріжка сонця на воді: рвані відблиски, ширшають ближче до берега
        w = 2 + (y - 66) // 4
        x = 128 - w + rnd.randint(0, 2)
        while x < 128 + w:
            ln = rnd.randint(1, 3 + (y - 66) // 10)
            c.rect(x, y, min(x + ln, 128 + w), y, 10 if rnd.random() < 0.55 else 9)
            x += ln + rnd.randint(1, 3)
    # берег, очерет і квіти
    c.poly([(0, 100), (40, 97), (90, 100), (130, 96), (159, 99), (159, 119), (0, 119)], 11)
    c.vgrad(0, 108, 159, 119, 11, 12)
    for _ in range(60):
        x = rnd.randint(0, 159)
        y = rnd.randint(100, 118)
        c.rect(x, y - rnd.randint(1, 3), x, y, 12)
    for x in (8, 12, 15, 146, 150, 154, 157):
        top = rnd.randint(82, 88)
        c.rect(x, top, x, 101, 12)
        c.rect(x, top, x, top + 3, 13)
    for _ in range(14):
        c.px(rnd.randint(20, 140), rnd.randint(103, 117), rnd.choice((15, 14, 4)))
    cl1, cl2 = cloud_sprite(34, 12, 4, 3), cloud_sprite(24, 9, 4, 3)
    rows = ["........66..",
            ".......666ee",
            "........66..",
            "..ddd...dd..",
            ".dddddddddd.",
            "dddddddddd..",
            ".dddddddd..."]
    cm = {"6": 6, "e": 14, "d": 13, "w": 9, "x": 10}
    duck = [sprite_from(rows + [r], cm) for r in (".w.xww.wx.w.", "w.wx.ww.xw.w", ".xw.w.xww.w.")]
    small = [sprite_from(["....66.", "...666e", "dd..dd.", "ddddddd", ".ddddd.", r], cm)
             for r in ("w.x.ww.", ".wxw.xw", "x.w.w.x")]
    sprites = [[cl1], [cl2], duck, small]
    layers = [
        (0, L_SWIM, -6, 8, 96, 1000, 52000, 0),
        (1, L_SWIM, 30, 24, 120, 1000, 41000, 0),
        (2, L_SWIM, 18, 76, 104, 420, 16000, 1),
        (3, L_SWIM, 34, 86, 118, 380, 16000, 1),
    ]
    parts = [
        (P_SHIMMER, 26, 0, 10, 0, 66, 160, 34, 4, 0, 600, 8, 9),
        (P_SHIMMER, 14, 0, 4, 112, 66, 32, 34, 3, 0, 380, 8, 10),
        (P_TWINKLE, 10, 0, 15, 10, 100, 140, 18, 0, 0, 1700, 11, 12),
    ]
    anims = [(A_PULSE, 15, 0xFFE7A6, 0xFFF8DA, 4600)]
    return pal, c, sprites, layers, parts, anims


def scene_morning():
    pal = [0, 0xE6D3B5, 0xD2BB98, 0xF4E6CC, 0xF8F3EA, 0x7DB6E2, 0xB7DAF1, 0x6C9C58,
           0xC2683F, 0x467F37, 0x78B04C, 0xA2703F, 0x74502E, 0x4A3326, 0xB64A3B, 0xFFF9EC]
    c = Canvas(fill=1)
    c.vgrad(0, 60, 159, 92, 1, 2)
    # вікно
    c.rect(28, 6, 112, 74, 4)
    c.vgrad(31, 9, 109, 70, 5, 6)
    for (x0, y0, w, h) in ((38, 16, 26, 9), (74, 30, 22, 7), (92, 13, 14, 5)):
        c.ellipse(x0, y0 + h // 3, x0 + w // 2, y0 + h, 4)
        c.ellipse(x0 + w // 4, y0, x0 + w * 3 // 4, y0 + h, 4)
        c.ellipse(x0 + w // 2, y0 + h // 4, x0 + w, y0 + h, 4)
    rnd = random.Random(5)
    for x in range(30, 110, 6):
        hgt = rnd.randint(6, 12)
        c.ellipse(x, 70 - hgt, x + 8, 72, 7)
    c.rect(31, 66, 109, 70, 7)
    c.rect(69, 9, 71, 70, 4)
    c.rect(31, 38, 109, 39, 4)
    c.rect(24, 72, 116, 76, 4)
    c.rect(24, 76, 116, 77, 2)
    # промінь сонця від вікна на стіну й стіл
    for y in range(78, 120):
        t = (y - 78) / 42
        x0, x1 = int(70 + t * 26), int(112 + t * 34)
        for x in range(x0, min(x1, 160)):
            if c.a[y, x] in (1, 2) and BAYER[y % 4][x % 4] < 0.55:
                c.a[y, x] = 3
    # стіл
    c.rect(0, 93, 159, 119, 11)
    c.rect(0, 93, 159, 94, 12)
    for y in range(97, 120, 5):
        c.rect(rnd.randint(0, 40), y, rnd.randint(60, 159), y, 12)
    for y in range(95, 120):
        t = (y - 78) / 42
        x0, x1 = int(70 + t * 26), int(112 + t * 34)
        for x in range(x0, min(x1, 160)):
            if c.a[y, x] == 11 and BAYER[y % 4][x % 4] < 0.4:
                c.a[y, x] = 3
    # книжки
    c.rect(18, 86, 52, 92, 14)
    c.rect(18, 86, 52, 86, 13)
    c.rect(22, 81, 48, 85, 9)
    c.rect(22, 81, 48, 81, 13)
    c.rect(20, 87, 50, 87, 4)
    # чашка
    c.rect(108, 80, 121, 93, 4)
    c.ellipse(119, 83, 127, 90, 4)
    c.ellipse(121, 85, 125, 88, 1)
    c.rect(109, 80, 120, 81, 13)
    c.rect(108, 93, 121, 93, 2)
    c.rect(104, 93, 125, 94, 12)
    # горщик на підвіконні
    c.poly([(36, 62), (54, 62), (51, 72), (39, 72)], 8)
    c.rect(35, 60, 55, 62, 8)
    c.rect(35, 62, 55, 62, 12)
    leaf = []
    for f in range(3):
        cv = Canvas(26, 24)
        sw = (f - 1) * 1.5
        for (ang, ln, col) in ((-70, 18, 9), (-100, 21, 10), (-125, 16, 9), (-45, 14, 10), (-150, 12, 10)):
            a = math.radians(ang + sw * 3)
            ex, ey = 13 + math.cos(a) * ln, 23 + math.sin(a) * ln
            cv.line([(13, 23), (ex, ey)], 9, 1)
            cv.ellipse(int(ex) - 3, int(ey) - 2, int(ex) + 3, int(ey) + 2, col)
        leaf.append(cv)
    bird = [sprite_from(r, {"b": 13}) for r in (["b.....b", ".b...b.", "..b.b..", "...b..."],
                                                ["...b...", "bbb.bbb", "...b...", "......."],
                                                [".......", "bb.b.bb", "..b.b..", "......."])]
    sprites = [leaf, bird]
    layers = [(0, L_PING, 32, 38, 0, 900, 0, 0), (1, L_SWIM, 36, 22, 96, 160, 11000, 2)]
    parts = [
        (P_RISE, 16, 15, 15, 76, 84, 66, 34, 3, 2, 7000, 3, 3),
        (P_WISP, 2, 4, 15, 110, 78, 8, 15, 2, 6, 0, 1, 3),
    ]
    anims = [(A_PULSE, 3, 0xF0E0C2, 0xF8EDD8, 6200)]
    return pal, c, sprites, layers, parts, anims


def scene_meadow():
    pal = [0, 0x5B9AD6, 0x8DC1EA, 0xC6E3F4, 0xF7F8F3, 0x9DC86A, 0x75AE4C, 0x4E8836,
           0x356A2A, 0xF4D35E, 0xE07A5F, 0xFFFFFF, 0x6C4A2E, 0xD6489A, 0x2D2A26, 0xFFF1BE]
    c = Canvas(fill=1)
    c.vgrad(0, 0, 159, 40, 1, 2)
    c.vgrad(0, 41, 159, 70, 2, 3)
    c.glow(26, 20, 20, 3, 0.8, only={1, 2})
    c.ellipse(18, 12, 34, 28, 15)
    c.poly([(0, 66), (30, 58), (70, 64), (110, 55), (159, 62), (159, 80), (0, 80)], 6)
    c.poly([(0, 82), (50, 72), (100, 78), (159, 70), (159, 119), (0, 119)], 5)
    c.vgrad(0, 96, 159, 119, 5, 6)
    rnd = random.Random(8)
    # дерево праворуч
    c.rect(132, 58, 135, 76, 12)
    for (x, y, r, col) in ((124, 50, 10, 8), (140, 48, 11, 8), (132, 40, 12, 7), (128, 46, 8, 7), (141, 42, 7, 7)):
        c.ellipse(x - r, y - r, x + r, y + r, col)
    for _ in range(80):
        x = rnd.randint(0, 159)
        y = rnd.randint(80, 118)
        c.rect(x, y - rnd.randint(1, 3), x, y, 7 if y > 100 else 6)
    for _ in range(40):
        x, y = rnd.randint(2, 157), rnd.randint(84, 117)
        col = rnd.choice((9, 10, 11, 13))
        c.px(x, y, col)
        if y > 100:
            c.px(x + 1, y, col)
    # нитка змія
    c.line([(96, 30), (88, 50), (74, 78), (64, 104)], 14, 1)
    cl1, cl2 = cloud_sprite(36, 13, 4, 3), cloud_sprite(26, 10, 4, 3)
    kite = []
    for f in range(3):
        cv = Canvas(16, 26)
        cv.poly([(8, 0), (15, 7), (8, 15), (1, 7)], 10)
        cv.poly([(8, 0), (15, 7), (8, 7)], 9)
        cv.poly([(1, 7), (8, 15), (8, 7)], 9)
        cv.line([(8, 0), (8, 15)], 14)
        cv.line([(1, 7), (15, 7)], 14)
        pts = [(8 + math.sin(k * 0.9 + f * 2.1) * 2.2, 15 + k * 2.2) for k in range(5)]
        cv.line(pts, 14)
        for k in (1, 3):
            x, y = pts[k]
            cv.rect(int(x) - 1, int(y), int(x) + 1, int(y), 13 if k == 1 else 9)
        kite.append(cv)
    bf = lambda col: [sprite_from(r, {"a": col, "b": 14}) for r in (
        ["aa...aa", "aaabaaa", ".aabaa.", "aa.b.aa"],
        [".a...a.", ".aabaa.", "..aba..", ".a.b.a."],
        ["...b...", "..aba..", "..aba..", "...b..."])]
    sprites = [[cl1], [cl2], kite, bf(11), bf(13)]
    layers = [
        (0, L_SWIM, 40, 6, 120, 1000, 47000, 0),
        (1, L_SWIM, -4, 34, 70, 1000, 36000, 0),
        (2, L_PING, 88, 16, 0, 230, 3100, 2),
        (3, L_SWIM, 20, 86, 72, 110, 6200, 3),
        (4, L_SWIM, 70, 96, 128, 120, 7400, 3),
    ]
    parts = [
        (P_SHIMMER, 22, 0, 5, 0, 80, 160, 38, 3, 0, 700, 6, 7),
        (P_RISE, 10, 11, 11, 10, 100, 140, 18, 6, 3, 9000, 1, 7),
    ]
    anims = [(A_PULSE, 15, 0xFFE7A6, 0xFFF8DA, 5000)]
    return pal, c, sprites, layers, parts, anims


SCENES = [
    ("rain", "Дощ", scene_rain),
    ("cat", "Кіт", scene_cat),
    ("fire", "Вогник", scene_fire),
    ("sea", "Море", scene_sea),
    ("lake", "Озеро", scene_lake),
    ("morning", "Ранок", scene_morning),
    ("meadow", "Поле", scene_meadow),
]


# ---------------------------------------------------------------- вивід
def pack4(arr):
    h, w = arr.shape
    rb = (w + 1) // 2
    out = bytearray(rb * h)
    for y in range(h):
        for x in range(w):
            v = int(arr[y, x]) & 15
            if x % 2 == 0:
                out[y * rb + x // 2] |= v << 4
            else:
                out[y * rb + x // 2] |= v
    return bytes(out)


def carr(name, data):
    lines = []
    for i in range(0, len(data), 32):
        lines.append("  " + ",".join(str(b) for b in data[i:i + 32]))
    return f"static const uint8_t {name}[] = {{\n" + ",\n".join(lines) + "\n};\n"


def preview(path, pal, c, sprites, layers, scale=3):
    a = c.a.copy()
    for (si, kind, x, y, x1, fms, per, bob) in layers:
        s = sprites[si][0].a
        for yy in range(s.shape[0]):
            for xx in range(s.shape[1]):
                if s[yy, xx] and 0 <= y + yy < H and 0 <= x + xx < W:
                    a[y + yy, x + xx] = s[yy, xx]
    img = Image.fromarray(a, "P")
    flat = []
    for h in pal:
        flat += rgb(h)
    img.putpalette(flat + [0] * (768 - len(flat)))
    img.convert("RGB").resize((W * scale, H * scale), Image.NEAREST).save(path)


def main():
    out = sys.argv[1]
    prev = sys.argv[2] if len(sys.argv) > 2 else None
    total = 0
    src = ["// Згенеровано tools/make_cozy.py, руками не правити.", "#pragma once", "#include <stdint.h>", "",
           "enum { CZ_LOOP, CZ_PING, CZ_BLINK, CZ_SWIM };",
           "enum { CZ_RAIN, CZ_SNOW, CZ_RISE, CZ_TWINKLE, CZ_SHIMMER, CZ_WISP };",
           "enum { CZ_FLICKER, CZ_PULSE };",
           "struct CzSpr { uint8_t w, h, n; const uint8_t* d; };  // 4 біти, рядок = (w+1)/2 байта, кадри підряд",
           "struct CzLayer { uint8_t spr, kind; int16_t x, y, x1; uint16_t fms, per; int8_t bob; };",
           "// частинка: kind, кількість, колір c0..c1, прямокутник, vx/дрейф, vy (px/с), життя/такт мс, маска індексів тла m0..m1",
           "struct CzPart { uint8_t kind, n, c0, c1; int16_t x, y, w, h, vx, vy; uint16_t life; uint8_t m0, m1; };",
           "struct CzAnim { uint8_t kind, idx; uint32_t a, b; uint16_t ms; };",
           "struct CzScene { const char* key; const char* name; const uint32_t* pal; const uint8_t* bg;",
           "  const CzSpr* spr; const CzLayer* lay; uint8_t nl; const CzPart* part; uint8_t np; const CzAnim* anim; uint8_t na; };",
           ""]
    tail = []
    for key, name, fn in SCENES:
        pal, c, sprites, layers, parts, anims = fn()
        assert c.a.max() <= 15 and c.a.min() >= 1, key
        if prev:
            preview(f"{prev}/cozy_{key}.png", pal, c, sprites, layers)
        bg = pack4(c.a)
        total += len(bg)
        src.append(f"static const uint32_t cz_{key}_pal[16] = {{{', '.join(f'0x{p:06X}' for p in pal)}}};")
        src.append(carr(f"cz_{key}_bg", bg))
        sp = []
        for i, frames in enumerate(sprites):
            w, h = frames[0].w, frames[0].h
            data = b"".join(pack4(f.a) for f in frames)
            total += len(data)
            src.append(carr(f"cz_{key}_s{i}", data))
            sp.append(f"{{{w}, {h}, {len(frames)}, cz_{key}_s{i}}}")
        if sp:
            src.append(f"static const CzSpr cz_{key}_spr[] = {{{', '.join(sp)}}};")
        if layers:
            src.append(f"static const CzLayer cz_{key}_lay[] = {{" + ", ".join(
                "{%d, %d, %d, %d, %d, %d, %d, %d}" % l for l in layers) + "};")
        if parts:
            src.append(f"static const CzPart cz_{key}_part[] = {{" + ", ".join(
                "{%d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d, %d}" % p for p in parts) + "};")
        if anims:
            src.append(f"static const CzAnim cz_{key}_anim[] = {{" + ", ".join(
                "{%d, %d, 0x%06X, 0x%06X, %d}" % a for a in anims) + "};")
        src.append("")
        tail.append('  {"%s", "%s", cz_%s_pal, cz_%s_bg, %s, %s, %d, %s, %d, %s, %d}' % (
            key, name, key, key,
            f"cz_{key}_spr" if sp else "nullptr", f"cz_{key}_lay" if layers else "nullptr", len(layers),
            f"cz_{key}_part" if parts else "nullptr", len(parts), f"cz_{key}_anim" if anims else "nullptr", len(anims)))
    src.append("static const CzScene CZ_SCENES[] = {\n" + ",\n".join(tail) + "\n};")
    src.append(f"static const int CZ_N = {len(SCENES)};")
    with open(out, "w") as f:
        f.write("\n".join(src) + "\n")
    print(f"{len(SCENES)} сцен, {total / 1024:.1f} КБ даних -> {out}")


if __name__ == "__main__":
    main()
