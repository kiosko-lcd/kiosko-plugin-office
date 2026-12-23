"""The baked pictures into the plugin: assets/hd/*.webp and assets/hd.json.
  python3 pack-hd.py <offices graded> <landscapes> <people> [quality]
  python3 pack-hd.py <offices> <landscapes> <people> <quality> 2x
  python3 pack-hd.py - - <people> <quality> things
2x: the pictures of twice the size (all three made with FULL=1), for 4K, to
assets/hd/2x: each thing at the place hd.json says, times two (pack the
others first).
things: only the sheet of the cat, the sets of bricks and the decorations.
People: one sheet for work (at the desk, at your door, with a coffee, walking)
and one for the rest (on the phone, waiting seated, bored), by day and by
night with the same places. A frame: [sx, sy, w, h, x, y, head x, head y,
neck x, neck y], from its feet."""
import json, os, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter
off, land, people = map(Path, sys.argv[1:4])
Q = int(sys.argv[4]) if len(sys.argv) > 4 else 88
root = Path(__file__).resolve().parents[2] / 'assets'
out = root / 'hd'
out.mkdir(exist_ok=True)
WORLDS = ['modern', 'nordic', 'loft', 'retro', 'tropical', 'cabin', 'space']
WORK = {'typing': 4, 'thinking': 4, 'paper': 2, 'hand': 4, 'coffee': 4, 'slumped': 3, 'walk': 8}
REST = {'phone': 3, 'seated': 2, 'sleep': 3, 'bricks': 4, 'juggle': 4, 'dance': 4, 'console': 3, 'stretch': 3}
THINGS = {'cat': {'walk': 6, 'sit': 3, 'sleep': 2}, 'set': {'castle': 8, 'rocket': 8, 'robot': 8, 'ship': 8, 'dino': 8, 'lighthouse': 8}, 'chair': {'empty': 1}, 'thing': {'tree': 1, 'garland': 1, 'pumpkins': 1, 'pizza': 1}}
AX, AY = 78, 144
meta = {'lights': {}, 'people': [], 'things': {}}

ONLY = (sys.argv[5:] or [''])[0]
if ONLY: meta = json.loads((root / 'hd.json').read_text())
if ONLY == '2x':
    out = out / '2x'
    out.mkdir(exist_ok=True)

pool, jobs = ThreadPoolExecutor(8), []

def write(img, p, q, o):
    img.save(p, 'WEBP', quality=q, method=5, **o)
    return p.stat().st_size

def save(img, name, q=Q, **o):
    img.load()
    jobs.append(pool.submit(write, img, out / f'{name}.webp', q, o))

for w in [] if ONLY else WORLDS:
    if not (off / f'office-{w}.json').exists():
        print('missing office', w); continue
    for d in ('day', 'night'):
        save(Image.open(off / f'office-{w}-{d}.png'), f'{w}-{d}', 92, alpha_quality=92)
        f = land / f'land-{w}-{d}.png'
        # Space looks the same at any hour.
        if f.exists() and (w, d) != ('space', 'night'): save(Image.open(f), f'{w}-land-{d}', 86)
    save(Image.open(off / f'office-{w}-sun.png').convert('RGB'), f'{w}-sun', 82)
    save(Image.open(off / f'office-{w}-lights.png').convert('RGB'), f'{w}-lights', 84)
    if (land / f'aurora-{w}.png').exists(): save(Image.open(land / f'aurora-{w}.png'), f'{w}-aurora', 70)
    meta['lights'][w] = json.loads((off / f'office-{w}.json').read_text())

def soft(img):
    # The ink has hard edges at this size: a touch of blur.
    return img.convert('RGBa').filter(ImageFilter.GaussianBlur(0.5)).convert('RGBA')

def fine():
    for w in WORLDS:
        for d in ('day', 'night'):
            save(soft(Image.open(off / f'office-{w}-{d}.png').convert('RGBA')), f'{w}-{d}', alpha_quality=80)
            if (w, d) != ('space', 'night'): save(Image.open(land / f'land-{w}-{d}.png'), f'{w}-land-{d}')
        save(Image.open(off / f'office-{w}-sun.png').convert('RGB'), f'{w}-sun', Q - 6)
        # The lamps: each where the small sheet has it.
        big, places = Image.open(off / f'office-{w}-lights.png').convert('RGB'), json.loads((off / f'office-{w}.json').read_text())
        small = meta['lights'][w]
        s = Image.new('RGB', (max(v[0] + v[2] for v in small.values()) * 2, max(v[1] + v[3] for v in small.values()) * 2))
        for k, (sx, sy, lw, lh, x, y) in small.items():
            bx, by, bw, bh, X, Y = places[k]
            tile = Image.new('RGB', (lw * 2, lh * 2))
            tile.paste(big.crop((bx, by, bx + bw, by + bh)), (X - x * 2, Y - y * 2))
            s.paste(tile, (sx * 2, sy * 2))
        save(s, f'{w}-lights', Q - 6)
    def sheet2(cells, name):
        size = (860 * 2, max(c[1] + c[3] for _, c in cells) * 2)
        for d in ('day', 'night'):
            s = Image.new('RGBA', size)
            for f, (sx, sy, w, h, x, y, *_) in cells:
                X, Y = (x + AX) * 2, (y + AY) * 2
                s.paste(Image.open(people / f'{f}-{d}.png').convert('RGBA').crop((X, Y, X + w * 2, Y + h * 2)), (sx * 2, sy * 2))
            save(soft(s), f'{name}-{d}', alpha_quality=75)
    for p, poses in enumerate(meta['people']):
        for part, name in ((WORK, f'p{p:02d}'), (REST, f'p{p:02d}-x')):
            sheet2([(f'{p}-{q}-{i}', c) for q in part for i, c in enumerate(poses[q])], name)
    sheet2([(f"{k.replace('_', '-', 1)}-{i}", c) for k, cs in meta['things'].items() for i, c in enumerate(cs)], 'things')
    print(f'{sum(j.result() for j in jobs) / 1e6:.1f} MB')

if ONLY == '2x':
    fine()
    sys.exit()

def sheet(who, poses, name):
    items = []
    for pose, n in poses.items():
        for f in range(n):
            b = people / f'{who}-{pose}-{f}'
            if not b.with_suffix('.json').exists():
                print('missing', b.name); continue
            day, night = Image.open(f'{b}-day.png').convert('RGBA'), Image.open(f'{b}-night.png').convert('RGBA')
            box = ImageChops.lighter(day.getchannel('A'), night.getchannel('A')).point(lambda v: 255 if v > 5 else 0).getbbox()
            head = json.loads(b.with_suffix('.json').read_text())['head']
            items.append((pose, day.crop(box), night.crop(box), box, head))
    if not items: return None
    # Rows of 8 or so, tallest first.
    W = 860
    order = sorted(range(len(items)), key=lambda i: -items[i][1].height)
    at, x, y, row = {}, 0, 0, 0
    for i in order:
        w, h = items[i][1].size
        if x + w > W: x, y, row = 0, y + row + 1, 0
        at[i] = (x, y); x += w + 1; row = max(row, h)
    size = (W, y + row)
    for k, d in ((1, 'day'), (2, 'night')):
        s = Image.new('RGBA', size)
        for i, it in enumerate(items): s.paste(it[k], at[i])
        save(s, f'{name}-{d}', alpha_quality=90)
    res = {}
    for i, (pose, a, _, box, head) in enumerate(items):
        h = [round(head[0] - AX, 1), round(head[1] - AY, 1), round(head[2] - AX, 1), round(head[3] - AY, 1)] if head else []
        res.setdefault(pose, []).append([*at[i], a.width, a.height, box[0] - AX, box[1] - AY, *h])
    return res

for p in range(0 if ONLY else 16):
    a, b = sheet(p, WORK, f'p{p:02d}'), sheet(p, REST, f'p{p:02d}-x')
    if not a or not b: print('missing person', p)
    meta['people'].append({**(a or {}), **(b or {})})
# The cat, the bricks, an empty chair and the decorations, on one sheet.
names = {f'{w}-{pose}': (w, pose, n) for w, ps in THINGS.items() for pose, n in ps.items()}
items_ok = all((people / f'{w}-{pose}-{f}.json').exists() for w, pose, n in names.values() for f in range(n))
if items_ok:
    # sheet() reads "<who>-<pose>-<f>": here "<who>-<pose>" is the whole name.
    def many():
        import tempfile, shutil
        t = Path(tempfile.mkdtemp())
        for k, (w, pose, n) in names.items():
            for f in range(n):
                for e in ('-day.png', '-night.png', '.json'): shutil.copy(people / f'{w}-{pose}-{f}{e}', t / f"things-{k.replace('-', '_')}-{f}{e}")
        return t
    people = many()
    meta['things'] = sheet('things', {k.replace('-', '_'): n for k, (_, _, n) in names.items()}, 'things')
else: print('missing things')
(root / 'hd.json').write_text(json.dumps(meta, separators=(',', ':')) + '\n')
print(f'{sum(j.result() for j in jobs) / 1e6:.1f} MB')
