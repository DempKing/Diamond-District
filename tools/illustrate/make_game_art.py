#!/usr/bin/env python3
"""Make the in-game customer cut-outs: site/assets/customers/<id>_<expr>.png -> site/assets/customers_game/<id>_<expr>.webp
(520x640, Lanczos, WebP quality 90, method 6). Reads ids and expressions from the manifest.
Usage: python3 make_game_art.py            # all characters in the manifest
       python3 make_game_art.py rosa mei    # only these ids
"""
import json, sys, pathlib
from PIL import Image

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE / 'site/assets/customers'
DST = HERE / 'site/assets/customers_game'
SIZE = (520, 640)

def main(ids):
    man = json.loads((SRC / 'manifest.json').read_text())
    DST.mkdir(parents=True, exist_ok=True)
    chars = man['characters']
    for cid in ids or list(chars):
        for expr, fn in chars[cid]['files'].items():
            im = Image.open(SRC / fn).convert('RGBA').resize(SIZE, Image.LANCZOS)
            im.save(DST / f'{cid}_{expr}.webp', 'WEBP', quality=90, method=6)
        print('ok', cid)

if __name__ == '__main__':
    main(sys.argv[1:])
