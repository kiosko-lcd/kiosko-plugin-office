#!/usr/bin/env python3
"""
Prepares the office's art for the package (assets/), from the pictures as
they were generated (Gemini image models, at 3061×1312):

  luz/<day>_dia.png, luz/<day>_noche.png   the office by day and by night
  cielo/<day>.png                          white where the sky shows
  gente/a.png … d.png                      16 people × 6 poses, 416×416 cells

What it writes:
  assets/office-<style>-day.png, -night.png   1920×462 (the band y 302–1038),
                                              reduced with Lanczos, 256 colours
  assets/sky-<style>.png                      the sky mask, cut to where it is
  assets/people-00.png … people-15.png        each person's six poses, at the
                                              size they have on a 1920-wide bar
                                              (one file each: only the people
                                              in the office are decoded)
  assets/art.json                             where each of those is

  python3 -I scripts/prepare-art.py <art folder>

Needs Pillow and NumPy. Run it again only when the art changes.
"""
import json, os, statistics, sys
from PIL import Image
import numpy as np

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets')
os.makedirs(OUT, exist_ok=True)
W, H = 1920, 462
BAND = (0, 302, 3061, 1038)
K = W / 3061
DAYS = ['1_lunes', '2_martes', '3_miercoles', '4_jueves', '5_viernes', '6_sabado', '7_domingo']
STYLES = ['modern', 'nordic', 'loft', 'retro', 'tropical', 'cabin', 'space']
meta = {'width': W, 'height': H, 'offices': {}, 'people': {}}


def band(path, mode='RGB'):
    return Image.open(path).convert(mode).crop(BAND).resize((W, H), Image.LANCZOS)


def palette(im, colors=256):
    # libimagequant where Pillow has it (better gradients), else median cut; Floyd-Steinberg either way.
    try:
        q = im.quantize(colors, method=Image.Quantize.LIBIMAGEQUANT, dither=Image.Dither.FLOYDSTEINBERG)
    except Exception:
        q = im.quantize(colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    return q


for day, style in zip(DAYS, STYLES):
    for when, suffix in (('dia', 'day'), ('noche', 'night')):
        im = band(os.path.join(SRC, 'luz', f'{day}_{when}.png'))
        palette(im).save(os.path.join(OUT, f'office-{style}-{suffix}.png'), optimize=True)
        if suffix == 'day':
            # The colour of the dark bands above and below, for tiles of another shape.
            a = np.asarray(im)
            top = a[:12].reshape(-1, 3).mean(0)
            bottom = a[-12:].reshape(-1, 3).mean(0)
            meta['offices'][style] = {'band': ['#%02x%02x%02x' % tuple(int(v) for v in top), '#%02x%02x%02x' % tuple(int(v) for v in bottom)]}
    m = band(os.path.join(SRC, 'cielo', f'{day}.png'), 'L')
    m = m.point(lambda v: 255 if v >= 128 else 0)
    box = m.getbbox()
    cut = m.crop(box)
    la = Image.merge('LA', (Image.new('L', cut.size, 255), cut))
    la.save(os.path.join(OUT, f'sky-{style}.png'), optimize=True)
    meta['offices'][style]['sky'] = {'x': box[0], 'y': box[1], 'w': box[2] - box[0], 'h': box[3] - box[1]}

# People: 16 of them, 6 poses each. Each sprite is cut to its ink, brought to
# the median height of its pose (some came out a little smaller) and to the
# scale of the office (0.56 of the 3061-wide picture).
sheets = [Image.open(os.path.join(SRC, 'gente', f'{k}.png')).convert('RGBA') for k in 'abcd']
CELL = 416
SCALE = 0.56 * K
cuts = {}
for person in range(16):
    for pose in range(6):
        sh = sheets[person // 4]
        row = person % 4
        c = sh.crop((pose * CELL, row * CELL, (pose + 1) * CELL, (row + 1) * CELL))
        a = np.asarray(c)[..., 3]
        c = c.crop(Image.fromarray(np.where(a > 24, 255, 0).astype('uint8')).getbbox())
        cuts[(person, pose)] = c
median = {pose: statistics.median(cuts[(p, pose)].height for p in range(16)) for pose in range(6)}
sprites = {}
for (person, pose), c in cuts.items():
    fit = min(1.15, max(0.85, median[pose] / c.height))
    s = SCALE * fit
    sprites[(person, pose)] = c.resize((max(1, round(c.width * s)), max(1, round(c.height * s))), Image.LANCZOS)
cw = max(s.width for s in sprites.values()) + 2
ch = max(s.height for s in sprites.values()) + 2
atlas = Image.new('RGBA', (cw * 6, ch * 16), (0, 0, 0, 0))
for (person, pose), s in sprites.items():
    x, y = pose * cw + 1, person * ch + 1
    atlas.alpha_composite(s, (x, y))
    meta['people'].setdefault(str(person), []).append({'x': x, 'y': y, 'w': s.width, 'h': s.height})
# Cut alpha to on/off around the edges' faint halo, then 256 colours with alpha.
arr = np.asarray(atlas).copy()
arr[..., 3] = np.where(arr[..., 3] >= 96, 255, 0)
arr[arr[..., 3] == 0] = 0
atlas = Image.fromarray(arr, 'RGBA')
atlas = atlas.quantize(255, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)
# One row per person, in a file of its own (the same palette): where each pose is, from its row's top.
for person in range(16):
    atlas.crop((0, person * ch, atlas.width, (person + 1) * ch)).save(os.path.join(OUT, f'people-{person:02d}.png'), optimize=True)
    for r in meta['people'][str(person)]:
        r['y'] -= person * ch
meta['people'] = [meta['people'][str(p)] for p in range(16)]
with open(os.path.join(OUT, 'art.json'), 'w') as f:
    json.dump(meta, f, indent=1)
    f.write('\n')
total = sum(os.path.getsize(os.path.join(OUT, n)) for n in os.listdir(OUT))
print(f'assets: {len(os.listdir(OUT))} files, {total / 1e6:.2f} MB')
