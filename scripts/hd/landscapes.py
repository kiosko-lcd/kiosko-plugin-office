#!/usr/bin/env python3
"""What is outside each world's windows, by day and by night: painted with numpy and
Pillow (mountains and seas from noise, cities, palms and firs from shapes), without
its sky, which the office paints by the sun and the weather. The space station's has
its own: a planet, its clouds and the stars.

    python3 scripts/hd/landscapes.py <out folder> [world]
"""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

W, H, Y0 = 1920, 260, 84  # the strip of the office's picture the windows show
S = 2
# FULL=1: kept at the size they are worked out at, twice the office's (4K screens).
FULL = S if os.environ.get('FULL') else 1
w, h = W * S, H * S
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / S


def value_noise(x, y, seed):
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    u, v = x - xi, y - yi
    u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v)

    def r(a, b):
        k = (a * 374761393 + b * 668265263 + seed * 69069) & 0xFFFFFFFF
        k = ((k ^ (k >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((k ^ (k >> 16)) & 0xFFFF) / 65535.0
    return (r(xi, yi) * (1 - u) + r(xi + 1, yi) * u) * (1 - v) + (r(xi, yi + 1) * (1 - u) + r(xi + 1, yi + 1) * u) * v


def fbm(x, y, seed, o=5):
    a, s, t = 0.5, 0, 0
    for i in range(o):
        s = s + a * value_noise(x, y, seed + i * 17)
        t += a
        x, y, a = x * 2.03 + 3.1, y * 2.03 + 1.7, a * 0.5
    return s / t


def c(hexa):
    return np.array([int(hexa[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def lerp(a, b, t):
    return a + (b - a) * t


class Layer:
    def __init__(self):
        self.rgb = np.zeros((h, w, 3), np.float32)
        self.a = np.zeros((h, w), np.float32)

    def over(self, rgb, a):
        a = np.clip(a, 0, 1)[..., None]
        A = self.a[..., None]
        out = a + A * (1 - a)
        self.rgb = np.where(out > 1e-5, (rgb * a + self.rgb * A * (1 - a)) / np.maximum(out, 1e-5), 0)
        self.a = out[..., 0]

    def image(self, im):
        p = np.asarray(im, np.float32) / 255
        self.over(p[..., :3], p[..., 3])

    def save(self, name, glow=0):
        rgb = self.rgb
        im = Image.fromarray((np.dstack([rgb, self.a]).clip(0, 1) * 255).astype(np.uint8), 'RGBA').resize((W * FULL, H * FULL), Image.LANCZOS)
        if glow:
            p = np.asarray(im, np.float32) / 255
            lit = p[..., :3] * p[..., 3:] * (p[..., :3].max(-1, keepdims=True) > 0.62)
            b = sum(np.asarray(Image.fromarray((lit * 255).clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r * FULL)), np.float32) / 255 * k for r, k in ((2, 0.7), (7, 0.6)))
            rgb = 1 - (1 - p[..., :3]) * (1 - (b * glow).clip(0, 1))
            im = Image.fromarray((np.dstack([rgb, np.maximum(p[..., 3], (b.max(-1) * glow).clip(0, 1) * 0.6)]).clip(0, 1) * 255).astype(np.uint8), 'RGBA')
        im.save(f'{out}/{name}.png')


def canvas():
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


def rgb8(v, a=255):
    return tuple(int(max(0, min(1, x)) * 255) for x in v) + (a,)


def city(night, layers, warm, cool, seed, tall=1.0, base=250, brick=False):
    L = Layer()
    for d, (haze, y0, hmin, hmax, wmin, wmax) in enumerate(layers):
        rng = np.random.default_rng(seed + d)
        im, g = canvas()
        x = -20
        while x < W + 20:
            bw = rng.uniform(wmin, wmax)
            mid = 1 - 0.55 * abs(((x + bw / 2) / W) * 2 - 1.05)
            bh = (hmin + (hmax - hmin) * rng.random() ** 1.7 * mid) * tall
            top = y0 - bh
            tone = rng.uniform(0.75, 1.15)
            if night:
                col = lerp(c('#0b1026'), c('#27305c'), haze) * tone
            else:
                fac = c('#8a5a48') if brick and rng.random() < 0.6 else c(['#51698c', '#6d7f99', '#8796a8', '#3f5878', '#a39c93'][rng.integers(5)])
                col = lerp(fac * tone, c('#b9d3ea'), haze)
            g.rectangle([x * S, top * S, (x + bw) * S, base * S], fill=rgb8(col))
            side = bw * rng.uniform(0.2, 0.42)
            g.rectangle([(x + bw - side) * S, top * S, (x + bw) * S, base * S], fill=rgb8(col * (0.72 if not night else 0.7)))
            if rng.random() < 0.45 and bw > 18:
                g.rectangle([(x + bw * 0.2) * S, (top - 7) * S, (x + bw * 0.7) * S, top * S], fill=rgb8(col * 0.9))
            if rng.random() < 0.3 and hmax > 90:
                ax = x + bw * 0.45
                g.line([ax * S, (top - 24) * S, ax * S, top * S], fill=rgb8(col * 0.8), width=S)
                if night:
                    g.ellipse([(ax - 1.2) * S, (top - 26) * S, (ax + 1.2) * S, (top - 23.6) * S], fill=(255, 60, 50, 255))
            sx, sy = rng.choice([4.2, 5.2, 6.5]), rng.choice([5.0, 6.4])
            glass = rng.random() < 0.35 and not brick
            for wy in np.arange(top + 4, base - 3, sy):
                floor = rng.random()
                for wx in np.arange(x + 2.2, x + bw - 2.5, sx):
                    r = rng.random()
                    if night:
                        if r < (0.34 if floor > 0.18 else 0.85) * (1 - haze * 0.45):
                            q = lerp(c(warm), c(cool), 0 if rng.random() < 0.72 else 1) * rng.uniform(0.5, 1.12)
                            g.rectangle([wx * S, wy * S, (wx + sx * 0.52) * S, (wy + sy * 0.5) * S], fill=rgb8(lerp(q, col, haze * 0.35)))
                    else:
                        q = lerp(c('#cfe6fa') if r < 0.25 else c('#33485f'), c('#b9d3ea'), haze * 0.9)
                        g.rectangle([wx * S, wy * S, (wx + sx * (0.8 if glass else 0.55)) * S, (wy + sy * 0.6) * S], fill=rgb8(q, 190))
            if brick and rng.random() < 0.25 and d > 0:
                tx = x + bw * 0.5
                g.rectangle([(tx - 5) * S, (top - 16) * S, (tx + 5) * S, (top - 6) * S], fill=rgb8(col * 0.7))
                g.polygon([((tx - 6) * S, (top - 16) * S), (tx * S, (top - 22) * S), ((tx + 6) * S, (top - 16) * S)], fill=rgb8(col * 0.55))
                for q in (-4, 4):
                    g.line([(tx + q) * S, (top - 6) * S, (tx + q) * S, top * S], fill=rgb8(col * 0.5), width=S)
            x += bw + rng.uniform(-3, 5)
        L.image(im)
        # Air between one row and the next.
        mist = np.clip((yy - (y0 - 70)) / 120, 0, 1) * (0.34 if not night else 0.28) * (1 if d < len(layers) - 1 else 0.3)
        L.over(np.broadcast_to(c('#cfe0ee') if not night else c('#3a3568'), (h, w, 3)), mist * (L.a > 0))
    return L


def ridge(seed, y, amp, scale, rough=5):
    n = 1 - np.abs(2 * fbm(xx[0:1] / scale, np.full((1, w), seed * 7.3, np.float32), seed, rough) - 1)
    return y - amp * n[0] ** 1.5


def mountains(L, line, rock, snow, haze, hazec, light, seed, snowline):
    m = np.clip((yy - line[None]) * S, 0, 1)
    n = fbm(xx / 26, yy / 15 + xx / 60, seed, 6)
    gx = np.gradient(n, axis=1) * 26 * S
    ln = np.gradient(line)[None] * S
    sh = np.clip(0.55 + light * (gx * 1.5 + ln * 0.5), 0.12, 1.25)[..., None]
    cover = np.clip((snowline - (yy - line[None]) + (n - 0.5) * 60) / 9, 0, 1)[..., None]
    col = lerp(rock * (0.7 + 0.6 * n[..., None]), snow, cover) * sh
    fog = np.clip(haze + np.clip((yy - line[None]) / 130, 0, 1) * 0.25, 0, 1)[..., None]
    L.over(lerp(col, hazec, fog), m)


def water(L, y, deep, shore, sparkle, seed, glint=None, night=False):
    m = np.clip((yy - y) * S, 0, 1)
    t = np.clip((yy - y) / (H - y), 0, 1)
    n = fbm(xx / (14 + 90 * (1 - t)), yy / (0.7 + 3.2 * t), seed, 4)
    col = lerp(deep, shore, (t ** 1.3)[..., None]) * (0.8 + 0.4 * n[..., None])
    k = np.clip((n - 0.6) * 7, 0, 1) * (0.5 if night else 0.75)
    if glint is not None:
        k = k * (0.25 + 1.5 * np.exp(-((xx - glint) / (30 + 190 * t)) ** 2))
    col = col + sparkle * k[..., None]
    L.over(col, m)


def fir(g, x, y, size, col, snow, rng):
    n = 8
    for i in range(n):
        t = i / n
        ww, yt, yb = size * 0.26 * (1 - t) + 1, y - size * (t + 0.2), y - size * t
        jag = [(x - ww + rng.uniform(-1, 1), yb), (x - ww * 0.45, yb - size * 0.045), (x - ww * 0.2, yb + size * 0.012), (x + ww * 0.25, yb - size * 0.02), (x + ww * 0.6, yb + size * 0.01), (x + ww, yb), (x, yt)]
        g.polygon([(a * S, b * S) for a, b in jag], fill=rgb8(col * (0.8 + 0.3 * t)))
        if snow is not None:
            g.polygon([(a * S, b * S) for a, b in [(x, yt), (x - ww * 0.8, yb - size * 0.03), (x - ww * 0.3, yb - size * 0.055), (x + ww * 0.1, yb - size * 0.03), (x + ww * 0.55, yb - size * 0.06)]], fill=rgb8(snow * (0.86 + 0.14 * t)))


def palm(g, x, y, size, lean, col, rng, lit=None):
    pts = [(x + lean * (t ** 1.7), y - size * t) for t in np.linspace(0, 1, 14)]
    for i in range(13):
        r = size * 0.026 * (1.5 - i / 13)
        g.line([pts[i][0] * S, pts[i][1] * S, pts[i + 1][0] * S, pts[i + 1][1] * S], fill=rgb8(lerp(c('#8a6646'), col, 0.45 if lit is None else 0.95) * (0.86 if i % 2 else 1.05)), width=max(1, int(r * 2 * S)))
    tx, ty = pts[-1]
    for k in range(13):
        a = np.pi * (0.02 + 1.96 * k / 13) + rng.uniform(-0.1, 0.1)
        ln = size * rng.uniform(0.36, 0.5)
        P = [(tx + np.cos(a) * ln * t, ty - np.sin(a) * ln * 0.5 * t + size * 0.34 * t * t * (0.7 + 0.4 * abs(np.cos(a)))) for t in np.linspace(0, 1, 15)]
        q = col * rng.uniform(0.7, 1.35)
        for i in range(1, 15):
            t = i / 14
            u = np.array(P[i]) - np.array(P[i - 1])
            u /= np.hypot(*u) + 1e-6
            wd = size * 0.085 * np.sin(np.pi * min(1, t * 0.9 + 0.1)) + 0.6
            for sd in (-1, 1):
                e = np.array(P[i]) + (np.array([-u[1], u[0]]) * sd + u * 0.8) * wd + np.array([0, wd * 0.5])
                g.polygon([(P[i - 1][0] * S, P[i - 1][1] * S), (P[i][0] * S, P[i][1] * S), (e[0] * S, e[1] * S)], fill=rgb8(q * (1.1 if sd < 0 else 0.85)))
        if lit is not None:
            g.line([v * S for p in P for v in p], fill=rgb8(lit, 200), width=1)


def modern(night):
    rows = [(0.8, 235, 60, 150, 26, 52), (0.5, 250, 60, 190, 30, 58), (0.18, 262, 30, 120, 34, 70)]
    L = city(night, rows, '#ffc877', '#a8d4ff', 11)
    L.save(f'land-modern-{"night" if night else "day"}', 0.9 if night else 0)


def loft(night):
    L = Layer()
    A = city(night, [(0.72, 225, 40, 120, 22, 46), (0.42, 236, 25, 80, 24, 48)], '#ffbe6b', '#ffe3b0', 31, 1, 262)
    L.over(A.rgb, A.a)
    # A hanging bridge over the river.
    im, g = canvas()
    k = lerp(c('#26304a'), c('#5f7894'), 0 if night else 0.8)
    deck = 205
    for t in (560, 940, 1420):
        for q in (-7, 7):
            g.rectangle([(t + q - 2) * S, 118 * S, (t + q + 2) * S, 240 * S], fill=rgb8(k))
        for y in (124, 160, 200):
            g.rectangle([(t - 7) * S, y * S, (t + 7) * S, (y + 4) * S], fill=rgb8(k))
    P = lambda a, b: [(a + (b - a) * t, 122 + 74 * (4 * t * (1 - t))) for t in np.linspace(0, 1, 40)]
    for a, b in ((180, 560), (560, 940), (940, 1420), (1420, 1900)):
        q = P(a, b)
        g.line([(x * S, y * S) for x, y in q], fill=rgb8(k), width=S * 2)
        for i, (x, y) in enumerate(q):
            g.line([x * S, y * S, x * S, deck * S], fill=rgb8(k, 170), width=S // 2 or 1)
            if night and i % 2 == 0:
                g.ellipse([(x - 1.3) * S, (y - 1.3) * S, (x + 1.3) * S, (y + 1.3) * S], fill=(255, 226, 170, 255))
    g.rectangle([0, deck * S, w, (deck + 5) * S], fill=rgb8(k * 0.85))
    L.image(im)
    water(L, 222, c('#101a38') if night else c('#5f8bb0'), c('#0b1228') if night else c('#3f6f97'), c('#c9964c') * 0.6 if night else c('#dff0ff') * 0.5, 5, None, night)
    B = city(night, [(0.05, 268, 18, 74, 34, 80)], '#ffb45e', '#ffe0a8', 77, 1, 262, True)
    L.over(B.rgb, B.a)
    L.save(f'land-loft-{"night" if night else "day"}', 0.9 if night else 0)


def nordic(night):
    L = Layer()
    hz = c('#182347') if night else c('#b7d2e6')
    k = 0.2 if night else 1
    for i, (y, amp, sc, hzk, sl) in enumerate([(165, 110, 260, 0.62, 60), (190, 120, 330, 0.36, 46), (205, 95, 240, 0.14, 26)]):
        mountains(L, ridge(41 + i, y, amp, sc), c('#4d6070') * k, c('#f3f8ff') * (0.32 if night else 1) + (c('#101a40') * 0.5 if night else 0), hzk * (0.9 if night else 1), hz, 1.0, 50 + i, sl)
    im, g = canvas()
    rng = np.random.default_rng(4)
    for i in range(420):
        x = rng.uniform(0, W)
        if 0.35 < value_noise(np.array([x / 210.0]), np.array([0.5]), 9)[0]:
            fir(g, x, 201 + rng.uniform(-3, 3), rng.uniform(10, 26), (c('#0c1c24') if night else c('#2c5a48') * rng.uniform(0.7, 1.2)), None, rng)
    for x, cc in ((610, '#b5382c'), (655, '#d8a13c'), (700, '#b5382c'), (1010, '#e9e4d8'), (1052, '#b5382c'), (1395, '#b5382c'), (1440, '#3f6a8a'), (1500, '#b5382c')):
        q = c(cc) * (0.2 if night else 1)
        g.rectangle([x * S, 190 * S, (x + 22) * S, 203 * S], fill=rgb8(q))
        g.polygon([((x - 2) * S, 190 * S), ((x + 11) * S, 180 * S), ((x + 24) * S, 190 * S)], fill=rgb8(c('#2b2f38') * (0.4 if night else 1)))
        for dx in (4, 13):
            g.rectangle([(x + dx) * S, 194 * S, (x + dx + 4) * S, 199 * S], fill=(255, 205, 120, 255) if night else (240, 246, 250, 255))
    L.image(im)
    refl = Layer()
    refl.rgb, refl.a = np.copy(L.rgb), np.copy(L.a)
    y = 203
    water(L, y, c('#142449') if night else c('#5d93b4'), c('#0b1733') if night else c('#2f6d8f'), c('#8fb2e6') * (0.35 if night else 0.55), 6, 1000 if night else 760, night)
    n = (value_noise(xx / 30, yy / 1.6, 3) - 0.5) * 10
    sy = np.clip((2 * y - yy) * S, 0, h - 1).astype(int)
    sx = np.clip((xx + n) * S, 0, w - 1).astype(int)
    L.over(refl.rgb[sy, sx] * 0.85, refl.a[sy, sx] * (yy > y) * np.clip(0.62 - (yy - y) / 90, 0, 1))
    L.save(f'land-nordic-{"night" if night else "day"}', 0.9 if night else 0)
    if night:
        aurora('nordic')


def aurora(name):
    a = np.zeros((h, w, 3), np.float32)
    for i, (b, col1, col2) in enumerate([(70, '#39ff9e', '#7b5cff'), (46, '#28e6c0', '#d04dff'), (92, '#5dffb0', '#3f7dff')]):
        base = b + 34 * (fbm(xx[0:1] / 230, np.full((1, w), i * 9.1, np.float32), 71 + i, 4)[0] * 2 - 1)
        rays = fbm(xx[0:1] / 9, np.full((1, w), i * 3.1, np.float32), 81 + i, 3)[0] ** 1.6
        br = np.clip(fbm(xx[0:1] / 160, np.full((1, w), i * 5.7, np.float32), 91 + i, 3)[0] * 2.4 - 0.75, 0, 1)
        d = base[None] - yy
        up = np.where(d > 0, np.exp(-d / (26 + 60 * rays[None])), np.exp(d / 5))
        a += (lerp(c(col1), c(col2), np.clip(d / 85, 0, 1)[..., None])) * (up * br[None] * (0.35 + 0.9 * rays[None]))[..., None]
    a = np.asarray(Image.fromarray((a.clip(0, 1) * 255).astype(np.uint8)).resize((W * FULL, H * FULL), Image.LANCZOS))
    Image.fromarray(a).save(f'{out}/aurora-{name}.png')


def cabin(night):
    L = Layer()
    hz = c('#1a2750') if night else c('#c6daec')
    for i, (y, amp, sc, hzk, sl) in enumerate([(175, 135, 300, 0.5, 120), (196, 95, 230, 0.24, 90)]):
        mountains(L, ridge(11 + i, y, amp, sc), c('#59697c') * (0.25 if night else 1), c('#f6faff') * (0.42 if night else 1) * (c('#8fa8e8') if night else 1), hzk, hz, 1.1, 60 + i, sl)
    for r, (y, n, s0, s1, hzk) in enumerate([(196, 260, 18, 34, 0.45), (214, 150, 34, 60, 0.18), (246, 46, 80, 150, 0.0)]):
        rng = np.random.default_rng(20 + r)
        bank = y - 5 * fbm(xx / 120, np.zeros_like(xx), 5 + r, 3)
        snow = lerp(c('#eef4fc'), c('#c3d6ee'), np.clip((yy - y) / 60, 0, 1)[..., None]) * (1 if not night else c('#5a70b4'))
        im, g = canvas()
        for x in sorted(rng.uniform(-20, W + 20, n)):
            size = rng.uniform(s0, s1)
            sn = lerp(c('#f4f8ff') if not night else c('#6f86c8'), hz, hzk * 0.6)
            fir(g, x, y + rng.uniform(-2, 5), size, lerp(c('#24483c') if not night else c('#0a1626'), hz, hzk), sn, rng)
        L.image(im)
        L.over(lerp(np.broadcast_to(snow, (h, w, 3)), hz, hzk * 0.5), np.clip((yy - bank) * S, 0, 1))
    if night:
        im, g = canvas()
        for x in (900, 1180, 1460):
            g.rectangle([x * S, 200 * S, (x + 20) * S, 210 * S], fill=(38, 24, 20, 255)); g.polygon([((x - 3) * S, 200 * S), ((x + 10) * S, 190 * S), ((x + 23) * S, 200 * S)], fill=(120, 142, 205, 255))
            for d in (4, 12):
                g.rectangle([(x + d) * S, 203 * S, (x + d + 4) * S, 207 * S], fill=(255, 200, 110, 255))
        L.image(im)
        aurora('cabin')
    L.save(f'land-cabin-{"night" if night else "day"}', 0.8 if night else 0)


def tropical(night):
    L = Layer()
    hor = 158
    im, g = canvas()
    for x0, ww, hh in ((330, 260, 34), (1180, 330, 46), (1560, 200, 26)):
        t = np.linspace(0, 1, 60)
        prof = np.sin(np.pi * t) ** 0.8 * hh * (0.7 + 0.5 * value_noise(t * 7, np.zeros(60), int(x0)))
        g.polygon([(x0 * S, hor * S)] + [((x0 + ww * a) * S, (hor - b) * S) for a, b in zip(t, prof)] + [((x0 + ww) * S, hor * S)], fill=rgb8(c('#14233f') if night else lerp(c('#3f7f62'), c('#a9d6e6'), 0.5)))
    L.image(im.filter(ImageFilter.GaussianBlur(1)))
    water(L, hor, c('#0d2350') if night else c('#1583b8'), c('#134a74') if night else c('#48dccf'), c('#cfe0ff') * (0.8 if night else 0.55), 9, 1000, night)
    shore = 224 + 9 * np.sin(xx / 150) + 5 * np.sin(xx / 47 + 1)
    foam = np.exp(-((yy - shore + 3) / 2.6) ** 2) + 0.7 * np.exp(-((yy - shore + 15 + 3 * np.sin(xx / 60)) / 1.7) ** 2) * (fbm(xx / 40, yy / 6, 8) > 0.42)
    sand = lerp(c('#fbe6b8'), c('#e2bd83'), np.clip((yy - shore) / 40, 0, 1)[..., None]) * (0.92 + 0.16 * fbm(xx / 5, yy / 3, 14)[..., None])
    L.over(sand * (c('#3f4d86') if night else 1), np.clip((yy - shore) * 0.7, 0, 1))
    L.over(np.broadcast_to(c('#ffffff') * (0.5 if night else 1), (h, w, 3)), foam * 0.85)
    im, g = canvas()
    rng = np.random.default_rng(8)
    for x, y, s, ln in ((430, 262, 150, 46), (520, 256, 105, -30), (905, 262, 128, 38), (1105, 258, 165, -52), (1330, 262, 120, 30), (1500, 262, 170, -40), (1620, 258, 120, 26), (1735, 262, 150, -46), (240, 262, 165, 36)):
        palm(g, x, y, s, ln, c('#12263a') if night else c('#2f8a4a'), rng, c('#5d86c8') if night else None)
    if not night:
        for x, cc in ((760, '#ff6f59'), (1235, '#ffd166')):
            g.pieslice([(x - 26) * S, 212 * S, (x + 26) * S, 252 * S], 180, 360, fill=rgb8(c(cc))); g.pieslice([(x - 9) * S, 212 * S, (x + 9) * S, 252 * S], 180, 360, fill=(255, 255, 255, 255)); g.line([x * S, 230 * S, (x + 3) * S, 256 * S], fill=(240, 235, 225, 255), width=S)
    L.image(im)
    L.save(f'land-tropical-{"night" if night else "day"}', 0.5 if night else 0)


def retro(night):
    L = Layer()
    # The striped sun over a grid that goes to the horizon.
    hor = 172
    for sx in (560, 1000, 1455):
        r = np.hypot(xx - sx, yy - 138)
        t = np.clip((yy - 78) / 120, 0, 1)
        cut = ((yy - 118) % 11 < (yy - 118) * 0.085 + 0.6) & (yy > 118)
        if sx == 1000 or True:
            L.over(lerp(c('#ffe66b'), c('#ff2f8e'), t[..., None]), np.clip((60 - r) * S, 0, 1) * (~cut) * (1 if night else 0.9))
    B = city(night, [(0.55, hor + 2, 14, 74, 16, 34), (0.2, hor + 4, 8, 44, 18, 40)], '#ff7ad1', '#5fe3ff', 91, 1, hor + 2)
    tint = c('#2a1150') if night else c('#7a4fb0')
    L.over(lerp(B.rgb, tint, 0.45), B.a)
    d = np.maximum(yy - hor, 0.01)
    ground = lerp(c('#ff4fa8') if not night else c('#5a1a86'), c('#3a1a78') if not night else c('#0d0524'), np.clip(d / 50, 0, 1)[..., None])
    z = 900 / d
    gx = np.abs(((xx - 960) * z / 900 / 1.05 + 0.5) % 1 - 0.5) * 1.05 * 900 / z
    gz = np.abs((z / 5.2 + 0.5) % 1 - 0.5) * 5.2 / z * d
    line = np.clip(1.35 - gx, 0, 1) + np.clip(1.2 - gz, 0, 1)
    L.over(ground, np.clip((yy - hor) * S, 0, 1))
    L.over(np.broadcast_to(c('#58f0ff') if night else c('#ffd0f0'), (h, w, 3)), np.clip(line, 0, 1) * (yy > hor) * np.clip(d / 9, 0.15, 1) * 0.95)
    im, g = canvas()
    rng = np.random.default_rng(3)
    for x, s, ln in ((430, 150, 26), (700, 120, -20), (860, 160, 30), (1150, 140, -26), (1340, 120, 18), (1590, 150, -24), (230, 150, 20)):
        palm(g, x, 262, s, ln, c('#0c0420') if night else c('#3a1560'), rng, c('#ff4fb0'))
    L.image(im)
    L.save(f'land-retro-{"night" if night else "day"}', 0.9 if night else 0.25)


def space(night):
    L = Layer()
    base = lerp(c('#02030a'), c('#0a1030'), np.clip(yy / 260, 0, 1)[..., None])
    neb = fbm(xx / 260, yy / 120, 3, 6)
    n2 = fbm(xx / 170 + 9, yy / 90, 8, 6)
    base = base + c('#5a2f9e') * (np.clip(neb - 0.48, 0, 1) * 1.9)[..., None] + c('#1f6fb8') * (np.clip(n2 - 0.52, 0, 1) * 1.8)[..., None] + c('#d2568a') * (np.clip(neb * n2 - 0.31, 0, 1) * 2.4)[..., None]
    L.over(base, np.ones((h, w), np.float32))
    im, g = canvas()
    rng = np.random.default_rng(12)
    for _ in range(1500):
        x, y, m = rng.uniform(0, W), rng.uniform(0, H), rng.random() ** 9
        q = lerp(c('#a9c8ff'), c('#ffe2c0'), rng.random())
        r = 0.32 + m * 1.1
        g.ellipse([(x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S], fill=rgb8(q, int(90 + 165 * min(1, m * 3 + rng.random() * 0.5))))
    L.image(im)
    # The planet: a great curve under the windows, its air shining at the edge.
    cx, cy, R = 1000, 1010, 860
    dx, dy = (xx - cx) / R, (yy - cy) / R
    r2 = dx * dx + dy * dy
    z = np.sqrt(np.clip(1 - r2, 0, 1))
    lon, lat = np.arctan2(dx, z + 0.22) * 9, dy * 14
    land = fbm(lon * 1.3, lat * 1.3, 21, 7)
    cl = fbm(lon * 2 + 3 * fbm(lon, lat * 2, 5, 3), lat * 4.4, 33, 7)
    ocean = lerp(c('#0a3d7c'), c('#1f86bf'), np.clip(land * 2 - 0.4, 0, 1)[..., None])
    ground = lerp(c('#3f7a45'), c('#c3a067'), np.clip((fbm(lon * 5, lat * 5, 44, 5) - 0.35) * 2.4, 0, 1)[..., None])
    s = lerp(ocean, ground, np.clip((land - 0.53) * 26, 0, 1)[..., None])
    s = lerp(s, c('#ffffff'), np.clip((cl - 0.47) * 4.6, 0, 1)[..., None] * 0.95)
    sun = np.clip(0.25 + (0.95 if not night else 0.95) * ((dx * (0.75 if not night else -1.9)) - dy * 0.55 + z * 0.55 - (0 if not night else 0.42)), 0, 1.15)[..., None]
    lights = np.clip((fbm(lon * 26, lat * 26, 61, 3) - 0.56) * 9, 0, 1) * np.clip((land - 0.5) * 8, 0, 1)
    p = s * sun + c('#ffc36b') * (lights * np.clip(1 - sun[..., 0] * 3.4, 0, 1))[..., None] * 1.3
    rim = np.exp(-(1 - np.sqrt(np.minimum(r2, 1))) * 26)
    p = lerp(p, c('#7fd0ff') * np.clip(sun * 1.25 + 0.08, 0, 1.2), (rim * 0.85)[..., None])
    L.over(p, np.clip((1 - np.sqrt(r2)) * R * S, 0, 1))
    out_ = np.sqrt(np.maximum(r2, 1)) - 1
    side = np.clip(0.5 + (dx * (0.8 if not night else -1.6)), 0.12, 1)
    L.rgb = L.rgb + (c('#4fb4ff') * ((r2 > 1) * (np.exp(-out_ * 85) * 0.95 + np.exp(-out_ * 22) * 0.28) * side)[..., None])
    # A moon.
    mx, my, mr = 640, 74, 24
    q = np.hypot(xx - mx, yy - my) / mr
    mz = np.sqrt(np.clip(1 - q * q, 0, 1))
    mo = (0.5 + 0.6 * fbm(xx / 7, yy / 7, 55, 5))[..., None] * c('#d9d4cc') * np.clip(0.1 + ((xx - mx) / mr) * 0.6 + mz * 0.6 - (yy - my) / mr * 0.35, 0.02, 1.1)[..., None]
    L.over(mo, np.clip((1 - q) * mr * S, 0, 1))
    L.save(f'land-space-{"night" if night else "day"}', 0.25)


out = sys.argv[1]
only = sys.argv[2:] or ['modern', 'nordic', 'loft', 'retro', 'tropical', 'cabin', 'space']
for name in only:
    for n in (False, True):
        globals()[name](n)
    print(name)
