"""
The dated decorations (assets/deco-*.png) from Gemini's pictures: a
Christmas tree, a garland and Halloween pumpkins, each cut to what it
shows (the faint haze around it dropped), scaled to the office picture
(1920 px wide) and reduced to a palette.

  python3 -I scripts/prepare-deco.py scripts/deco

Gemini's pictures and their prompts are in scripts/deco/ (Gemini "nb3", 1K, transparent
background, with a sheet of the office's people as the style reference).
"""
import sys
from pathlib import Path
from PIL import Image

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parent.parent / 'assets'
# Height in the office picture: the tree a little taller than a standing person, pumpkins knee high.
HEIGHT = {'tree': 136, 'pumpkins': 40, 'garland': 30}

for name, h in HEIGHT.items():
    im = Image.open(SRC / f'{name}.png').convert('RGBA')
    a = im.getchannel('A').point(lambda v: 255 if v > 110 else 0)
    im.putalpha(Image.eval(im.getchannel('A'), lambda v: v if v > 110 else 0))
    im = im.crop(a.getbbox())
    w = max(1, round(im.width * h / im.height))
    im = im.resize((w, h), Image.LANCZOS)
    alpha = im.getchannel('A').point(lambda v: 255 if v > 96 else 0)
    im = im.quantize(colors=96, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).convert('RGBA')
    im.putalpha(alpha)
    im.save(OUT / f'deco-{name}.png', optimize=True)
    print(name, w, h)
