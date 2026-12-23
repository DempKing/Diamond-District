#!/usr/bin/env python3
"""Turn rendered PNGs into the game's WebP files:  python pack.py out [ids...]"""
import sys
from pathlib import Path
from PIL import Image

DST = Path(__file__).resolve().parents[2] / 'prototype/web/assets/customers_game'
src, ids = Path(sys.argv[1]), sys.argv[2:]
n = size = 0
for f in sorted(src.glob('*_*.png')):
    if ids and f.stem.rsplit('_', 1)[0] not in ids:
        continue
    out = DST / (f.stem + '.webp')
    Image.open(f).convert('RGBA').save(out, 'WEBP', quality=88, method=6)
    n += 1; size += out.stat().st_size
print(f'{n} files, {size / 1e6:.1f} MB -> {DST}')
