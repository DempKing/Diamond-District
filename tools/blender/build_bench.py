#!/usr/bin/env python
"""Build the workbench (crafting minigame) props to .glb, and optionally to the game's .gltf.json.

  .venv/bin/python build_bench.py --list
  .venv/bin/python build_bench.py                                   # all -> out_bench/*.glb + ../site/assets/bench/*.gltf.json
  .venv/bin/python build_bench.py --only hammer torch --preview     # + out_bench/preview/<name>.png (Cycles CPU)
  .venv/bin/python build_bench.py --json ''                         # .glb only, skip the glTF-JSON conversion

Same conventions and manifest format as build_props.py; the registry is props/bench.py BENCH_PROPS
(kept apart from PROPS so build_props.py never builds these into assets/props/).
"""
import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402

from props import _lib as L  # noqa: E402
from props import bench  # noqa: E402

GLB2JSON = os.path.join(HERE, "..", "glb2json.cjs")


def export(path):
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", export_apply=True, export_yup=True,
        export_image_format="JPEG", export_image_quality=88, export_materials="EXPORT",
        export_cameras=False, export_lights=False, export_extras=False, export_vertex_color="NONE",
        export_texcoords=True, export_normals=True, export_tangents=False, export_animations=False,
        use_selection=False)


def preview(path, objs):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = 384
    sc.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("w"); sc.world = world
    if world.node_tree is None:
        world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.32, 0.27, 0.23, 1); bg.inputs[1].default_value = 0.6
    lo, hi = L.bounds(objs)
    c = (lo + hi) / 2
    rad = max((hi - lo).length / 2, 0.01)
    bpy.ops.mesh.primitive_plane_add(size=rad * 30, location=(c.x, c.y, lo.z))
    bpy.context.active_object.data.materials.append(L.mat("_floor", 0x5a3a26, rough=0.6))
    for loc, e, size in (((2, -2.5, 3), 220, 2), ((-3, -1, 1.5), 60, 3), ((0, 3, 2), 120, 2)):
        ld = bpy.data.lights.new("l", "AREA"); ld.energy = e * rad * rad * 8; ld.size = size * rad
        lo_ = bpy.data.objects.new("l", ld); sc.collection.objects.link(lo_)
        lo_.location = c + Vector(loc) * rad * 2.2
        lo_.rotation_euler = (c - lo_.location).to_track_quat("-Z", "Y").to_euler()
    cd = bpy.data.cameras.new("cam"); cd.lens = 70; cd.clip_start = rad * 0.02; cd.clip_end = rad * 200
    cam = bpy.data.objects.new("cam", cd); sc.collection.objects.link(cam); sc.camera = cam
    d = Vector((0.55, -1.0, 0.75)).normalized()
    cam.location = c + d * rad / math.tan(math.atan(18 / 70)) * 1.15
    cam.rotation_euler = (c - cam.location).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    reg = dict(sorted(bench.BENCH_PROPS.items(), key=lambda kv: (kv[1].get("order", 99), kv[0])))
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "out_bench"), help=".glb + manifest + previews")
    ap.add_argument("--json", default=os.path.join(HERE, "..", "site", "assets", "bench"),
                    help="convert to .gltf.json here (empty string to skip)")
    ap.add_argument("--only", nargs="*")
    ap.add_argument("--preview", action="store_true")
    ap.add_argument("--list", action="store_true")
    a = ap.parse_args()
    if a.list:
        for n, s in reg.items():
            print(f"{n:14s} {s.get('notes', '')}")
        return
    names = a.only or list(reg)
    bad = [n for n in names if n not in reg]
    if bad:
        raise SystemExit(f"unknown prop(s): {bad}; try --list")
    os.makedirs(a.out, exist_ok=True)
    man_path = os.path.join(a.out, "manifest.json")
    manifest = {}
    if os.path.exists(man_path):
        manifest = {p["name"]: p for p in json.load(open(man_path)).get("props", [])}
    built = []
    for n in names:
        t0 = time.time()
        spec = reg[n]
        L.reset_scene(); L.clear_mat_cache()
        top = spec["build"]()
        objs = [top] + list(top.children_recursive)
        tris = L.tri_count(objs)
        lo, hi = L.bounds(objs)
        size = hi - lo
        f = os.path.join(a.out, n + ".glb")
        export(f)
        built.append(f)
        entry = {"name": n, "file": n + ".gltf.json", "size_m": [round(size.x, 4), round(size.z, 4), round(size.y, 4)],
                 "tris": tris, "bytes": os.path.getsize(f), "nodes": spec.get("nodes", []), "notes": spec.get("notes", "")}
        if a.preview:
            png = os.path.join(a.out, "preview", n + ".png")
            os.makedirs(os.path.dirname(png), exist_ok=True)
            preview(png, objs)
            entry["preview"] = "preview/" + n + ".png"
        manifest[n] = entry
        print(f"[{n}] {tris} tris, {size.x:.3f}x{size.z:.3f}x{size.y:.3f} m, {entry['bytes'] // 1024} KB, {time.time() - t0:.1f}s", flush=True)
    order = list(reg)
    json.dump({"generator": "dd3d/blender/build_bench.py", "units": "meters, +Y up, origin at base center unless noted",
               "props": sorted(manifest.values(), key=lambda p: order.index(p["name"]) if p["name"] in order else 999)},
              open(man_path, "w"), indent=1)
    if a.json:
        # glb2json converts every .glb in a folder: stage just the ones we built
        stage = os.path.join(a.out, "_stage"); shutil.rmtree(stage, ignore_errors=True); os.makedirs(stage)
        for f in built:
            shutil.copy(f, stage)
        subprocess.run(["node", GLB2JSON, stage, a.json], check=True)
        shutil.rmtree(stage)
        shutil.copy(man_path, os.path.join(a.json, "manifest.json"))
        print("glTF JSON ->", os.path.abspath(a.json))


if __name__ == "__main__":
    main()
