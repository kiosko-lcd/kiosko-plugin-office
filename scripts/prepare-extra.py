#!/usr/bin/env python3
"""
The office's extra pictures (0.2), from Gemini's ("nb3", 1K, the people's
sheets gente/a.png … d.png of the original art as the reference):

  scripts/extra/phone-a.png … phone-d.png   4 people × 2 poses each: on the
                                            phone, and sitting, waiting
  scripts/extra/pizza.png                   an open box of pizza

What it writes:

  assets/people-NN-x.png   each person's two extra poses, at the height of
                           their own typing pose (one file each: decoded only
                           for you on the phone, or for the queue sitting
                           while you are out)
  assets/deco-pizza.png    the pizza, at the office's scale
  assets/art.json          `extra[person]`: where each extra pose is

  python3 -I scripts/prepare-extra.py scripts/extra

Needs Pillow and NumPy. Run it after prepare-art.py (it adds to its art.json).
"""
import json, os, sys
from PIL import Image
import numpy as np

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
meta_path = os.path.join(OUT, 'art.json')
meta = json.load(open(meta_path))


def ink_box(im, threshold=24):
    a = np.asarray(im)[..., 3]
    return Image.fromarray(np.where(a > threshold, 255, 0).astype('uint8')).getbbox()


def blobs(band):
    """The two figures of a row: split at the widest empty run of columns between them."""
    a = np.asarray(band)[..., 3] > 24
    cols = a.any(axis=0)
    xs = np.flatnonzero(cols)
    lo, hi = xs[0], xs[-1]
    best, run, start = (0, 0), 0, None
    for x in range(lo, hi + 1):
        if not cols[x]:
            if start is None:
                start = x
            run = x - start + 1
            if run > best[0]:
                best = (run, start)
        else:
            start = None
    cut = best[1] + best[0] // 2
    left = band.crop((0, 0, cut, band.height))
    right = band.crop((cut, 0, band.width, band.height))
    return [left.crop(ink_box(left)), right.crop(ink_box(right))]


def clean(im):
    arr = np.asarray(im).copy()
    arr[..., 3] = np.where(arr[..., 3] >= 96, 255, 0)
    arr[arr[..., 3] == 0] = 0
    return Image.fromarray(arr, 'RGBA')


extra = []
for k in 'abcd':
    sheet = Image.open(os.path.join(SRC, f'phone-{k}.png')).convert('RGBA')
    rh = sheet.height // 4
    for row in range(4):
        person = 'abcd'.index(k) * 4 + row
        typing = meta['people'][person][0]
        figs = blobs(sheet.crop((0, row * rh, sheet.width, (row + 1) * rh)))
        # As tall as their own typing pose (the same chair), a little less: they sit upright, not leaning in.
        h = typing['h']
        sprites = [f.resize((max(1, round(f.width * h / f.height)), h), Image.LANCZOS) for f in figs]
        w = sum(s.width for s in sprites) + 2 * len(sprites) + 2
        atlas = Image.new('RGBA', (w, h + 2), (0, 0, 0, 0))
        rects, x = [], 1
        for s in sprites:
            atlas.alpha_composite(s, (x, 1))
            rects.append({'x': x, 'y': 1, 'w': s.width, 'h': s.height})
            x += s.width + 2
        atlas = clean(atlas).quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
        atlas.save(os.path.join(OUT, f'people-{person:02d}-x.png'), optimize=True)
        extra.append((person, rects))
meta['extra'] = [r for _, r in sorted(extra)]

# The pizza: knee high on the meeting table, like the decorations (prepare-deco.py).
im = Image.open(os.path.join(SRC, 'pizza.png')).convert('RGBA')
im.putalpha(Image.eval(im.getchannel('A'), lambda v: v if v > 110 else 0))
im = im.crop(ink_box(im, 110))
H = 44
im = im.resize((max(1, round(im.width * H / im.height)), H), Image.LANCZOS)
alpha = im.getchannel('A').point(lambda v: 255 if v > 96 else 0)
im = im.quantize(colors=64, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert('RGBA')
im.putalpha(alpha)
im.save(os.path.join(OUT, 'deco-pizza.png'), optimize=True)

with open(meta_path, 'w') as f:
    json.dump(meta, f, indent=1)
    f.write('\n')
print('extra poses for', len(meta['extra']), 'people; pizza', im.size)
