#!/usr/bin/env python3
"""Render customers. See README.md.
  python render.py --out out --only rosa hood --moods neutral happy --scale 0.5 --samples 24"""
import argparse, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import stage as S
from cast import CAST
from face import MOODS
from person import Person


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--out', default='out'); a.add_argument('--only', nargs='*'); a.add_argument('--moods', nargs='*', default=list(MOODS))
    a.add_argument('--scale', type=float, default=1.0); a.add_argument('--samples', type=int, default=48); a.add_argument('--threads', type=int, default=0)
    o = a.parse_args()
    out = Path(o.out).resolve(); out.mkdir(parents=True, exist_ok=True)
    for spec in CAST:
        if o.only and spec['id'] not in o.only:
            continue
        for mood in o.moods:
            t = time.time()
            S.reset(); S.studio(o.scale, o.samples)
            if o.threads:
                bpy.context.scene.render.threads_mode = 'FIXED'; bpy.context.scene.render.threads = o.threads
            Person(spec, mood, q=min(1.0, 0.55 + 0.45 * o.scale)).build()
            t1 = time.time()
            S.shoot(str(out / f"{spec['id']}_{mood}.png"))
            print(f"{spec['id']} {mood}: built {t1 - t:.0f}s, rendered {time.time() - t1:.0f}s", flush=True)


if __name__ == '__main__':
    main()
