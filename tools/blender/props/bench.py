"""Workbench (crafting minigame) props: the jeweler's bench with pin and catch tray, the stage tools
(chasing hammer, mini torch, prong pusher, ring mandrel, polishing motor) and bench clutter.

Built by build_bench.py (NOT build_props.py: the registry here is BENCH_PROPS, so the counter-scene
pipeline never picks these up). Conventions as in README.md (meters, Z-up, front -Y, origin at base
centre) except the hand tools, whose origins are their pivots / working tips (see each docstring and
the manifest notes).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import _lib as L

R = math.radians
TAU = math.tau


# ------------------------------------------------------------------------------------------- helpers
def empty(name, parent, loc=(0, 0, 0), rot=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.02
    bpy.context.scene.collection.objects.link(e)
    e.parent = parent
    e.location = loc
    e.rotation_euler = rot
    return e


def _recalc(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free()
    return ob


def tube(name, pts, r, segs=12, cap=True, **kw):
    """Sweep a circle along a polyline (parallel-transport frames). r: float or f(t in 0..1)."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    rr = r if callable(r) else (lambda t: r)
    T = [(pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized() for i in range(n)]
    up = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    N = (up - T[0] * up.dot(T[0])).normalized()
    verts, faces, uvs = [], [], []
    for i, p in enumerate(pts):
        N = (N - T[i] * N.dot(T[i])).normalized()
        B = T[i].cross(N)
        rad = rr(i / (n - 1))
        for j in range(segs):
            a = TAU * j / segs
            verts.append(tuple(p + (N * math.cos(a) + B * math.sin(a)) * rad))
    for i in range(n - 1):
        for j in range(segs):
            j2 = (j + 1) % segs
            faces.append([i * segs + j, i * segs + j2, (i + 1) * segs + j2, (i + 1) * segs + j])
    if cap:
        verts.append(tuple(pts[0])); c0 = len(verts) - 1
        verts.append(tuple(pts[-1])); c1 = len(verts) - 1
        for j in range(segs):
            j2 = (j + 1) % segs
            faces.append([c0, j2, j])
            faces.append([c1, (n - 1) * segs + j, (n - 1) * segs + j2])
    return _recalc(L.mesh_from_pydata(name, verts, faces, **kw))


def bezier(p0, p1, p2, p3, n=16):
    out = []
    for k in range(n + 1):
        t = k / n
        a = (1 - t) ** 3; b = 3 * (1 - t) ** 2 * t; c = 3 * (1 - t) * t * t; d = t ** 3
        out.append(tuple(a * p0[i] + b * p1[i] + c * p2[i] + d * p3[i] for i in range(3)))
    return out


def scale_mesh(ob, sx, sy, sz=1.0):
    ob.data.transform(Matrix.Diagonal((sx, sy, sz, 1)))
    return ob


def wood(name, light, dark, seed, rings=20, coat=0.3):
    c, r = L.tex_wood(name, light, dark, seed=seed, rings=rings)
    return L.mat(name, tex=c, rough_tex=r, coat=coat)


# ------------------------------------------------------------------------------------------- bench
def bench():
    """Jeweler's bench section: maple top with the half-moon cut-out, bench pin (V-notch) in a steel
    bracket, leather catch skin slung under the cut-out (with gold filings), back rail with tool holes."""
    top = L.root("bench")
    wtop = wood("bench_top", 0xa86c3e, 0x5e3820, seed=31, rings=26, coat=0.15)
    wpin = wood("pin_maple", 0xdcb582, 0xa77a4a, seed=32, rings=14, coat=0.0)
    W, D0, D1, T = 1.3, -0.30, 0.42, 0.045
    rc = 0.17
    pts = [(-W / 2, D0), (-rc, D0)]
    for k in range(1, 24):
        a = math.pi - math.pi * k / 24
        pts.append((rc * math.cos(a), D0 + rc * 0.82 * math.sin(a)))
    pts += [(rc, D0), (W / 2, D0), (W / 2, D1), (-W / 2, D1)]
    t = L.extrude_profile("top", pts, T, axis="Z", loc=(0, 0, -T / 2), mats=[wtop], parent=top, sharp_angle=40)
    L.box_uv(t, 1.4); L.add_bevel(t, 0.004, 2, angle=50)
    # front edge banding (darker hardwood strip)
    dark = wood("bench_band", 0x6e4328, 0x3a2012, seed=33, rings=30, coat=0.2)
    for x0, x1 in ((-W / 2, -rc - 0.002), (rc + 0.002, W / 2)):
        b = L.box("banding", (x1 - x0, 0.02, T + 0.004), ((x0 + x1) / 2, D0 - 0.008, -T / 2 - 0.002), mats=[dark], parent=top)
        L.box_uv(b, 2); L.add_bevel(b, 0.003, 2)
    # bench pin: V-notched maple wedge, top 4 mm proud of the bench, sitting in the cut-out
    py0, py1, pw, nd, nw = D0 + rc * 0.82 + 0.01, D0 - 0.05, 0.085, 0.075, 0.024
    pin_pts = [(-pw / 2, py0), (-pw / 2, py1 + 0.01), (-pw / 2 + 0.008, py1), (-nw, py1), (0, py1 + nd),
               (nw, py1), (pw / 2 - 0.008, py1), (pw / 2, py1 + 0.01), (pw / 2, py0)]
    pin = L.extrude_profile("pin", pin_pts, 0.026, axis="Z", loc=(0, 0, 0.004 - 0.013), mats=[wpin], parent=top, sharp_angle=40)
    L.box_uv(pin, 3); L.add_bevel(pin, 0.002, 2, angle=50)
    # saw nicks + filing grooves worn into the pin
    nick = L.mat("pin_nick", 0x5a3a1e, rough=0.9)
    for i, (x, y, a) in enumerate(((-0.03, py1 + 0.012, 8), (0.032, py1 + 0.018, -12), (-0.022, py1 + 0.03, 20), (0.026, py1 + 0.04, -4))):
        L.box("nick", (0.0012, 0.016, 0.0006), (x, y, 0.004), rot=(0, 0, R(a)), mats=[nick], parent=top)
    steel = L.M("steel_brushed")
    br = L.box("pin_bracket", (0.11, 0.13, 0.008), (0, py0 + 0.02, -0.013 - 0.008), base=True, mats=[steel], parent=top)
    L.add_bevel(br, 0.002, 2)
    L.cyl("bracket_screw", 0.009, 0.03, (0, py0 + 0.06, -0.06), segs=16, mats=[steel], parent=top, bevel=0.001)
    L.cyl("bracket_knob", 0.016, 0.008, (0, py0 + 0.06, -0.068), segs=20, mats=[L.M("black_plastic")], parent=top, bevel=0.002)
    # catch tray: wooden frame rails + sagging leather skin under the cut-out
    rail_w = wood("tray_rail", 0x8a5634, 0x4a2a16, seed=34, rings=18)
    tx, ty0, ty1, tz = 0.34, D0 - 0.08, D0 + 0.24, -0.16
    for x in (-tx, tx):
        r_ = L.box("tray_rail", (0.024, ty1 - ty0, 0.024), (x, (ty0 + ty1) / 2, tz), mats=[rail_w], parent=top)
        L.box_uv(r_, 3); L.add_bevel(r_, 0.003, 2)
    fr = L.box("tray_rail_front", (2 * tx + 0.024, 0.024, 0.024), (0, ty0, tz), mats=[rail_w], parent=top)
    L.box_uv(fr, 3); L.add_bevel(fr, 0.003, 2)
    lc = L.tex_noise_color("leather", 0x8a5430, 0x4e2a16, seed=35, base=(28, 28), contrast=1.6)
    leather = L.mat("leather", tex=lc, rough=0.62, coat=0.15, coat_rough=0.4)
    nx, ny = 18, 14
    verts, faces = [], []
    for i in range(nx + 1):
        for j in range(ny + 1):
            u, v = i / nx, j / ny
            x = -tx + 2 * tx * u
            y = ty0 + (ty1 - ty0) * v
            sag = 0.06 * math.sin(math.pi * u) * (math.sin(math.pi * v * 0.5 + 0.5 * math.pi * 0) ** 0.6) * (1 - 0.35 * v)
            verts.append((x, y, tz + 0.012 - sag))
    for i in range(nx):
        for j in range(ny):
            a = i * (ny + 1) + j; b = a + ny + 1
            faces.append([a, b, b + 1, a + 1])
    uvs = [((i // (ny + 1)) / nx, (i % (ny + 1)) / ny) for i in range(len(verts))]
    sk = L.mesh_from_pydata("leather", verts, faces, mats=[leather], parent=top)
    me = sk.data; uvl = me.uv_layers.new(name="UVMap")
    for p in me.polygons:
        for li in p.loop_indices:
            uvl.data[li].uv = uvs[me.loops[li].vertex_index]
    _recalc(sk); L.add_solidify(sk, 0.003)
    # gold + silver filings caught in the leather
    import random
    rnd = random.Random(7)
    gold_dust, silver_dust = L.mat("filings_gold", 0xe8b83e, metal=1, rough=0.4), L.mat("filings_silver", 0xd0d4d8, metal=1, rough=0.4)
    for k in range(40):
        u, v = rnd.uniform(0.25, 0.75), rnd.uniform(0.2, 0.7)
        x = -tx + 2 * tx * u; y = ty0 + (ty1 - ty0) * v
        sag = 0.06 * math.sin(math.pi * u) * (math.sin(math.pi * v * 0.5) ** 0.6) * (1 - 0.35 * v)
        L.box("filing", (rnd.uniform(0.002, 0.005), rnd.uniform(0.001, 0.002), 0.0008), (x, y, tz + 0.0136 - sag),
              rot=(0, 0, rnd.uniform(0, 3.14)), mats=[gold_dust if k % 3 else silver_dust], parent=top)
    # back rail with tool holes (burs / gravers stand in it)
    rail = L.box("back_rail", (W, 0.05, 0.035), (0, D1 - 0.03, 0), base=True, mats=[dark], parent=top)
    L.box_uv(rail, 2); L.add_bevel(rail, 0.004, 2)
    hole = L.mat("hole", 0x1a0e08, rough=1)
    for k in range(14):
        L.cyl("rail_hole", 0.0045, 0.0008, (-0.4 + k * 0.062, D1 - 0.03, 0.0352), segs=12, mats=[hole], parent=top)
    return top


def anvil_block():
    """Polished steel bench block on a leather pad."""
    top = L.root("anvil_block")
    pad = L.box("pad", (0.122, 0.122, 0.008), (0, 0, 0), base=True, mats=[L.mat("pad_leather", 0x3a2216, rough=0.8)], parent=top)
    L.add_bevel(pad, 0.003, 2)
    b = L.box("block", (0.1, 0.1, 0.024), (0, 0, 0.008), base=True, mats=[L.mat("block_steel", 0xc4c9ce, metal=1, rough=0.14)],
              parent=top, sharp_angle=30)
    L.add_bevel(b, 0.0025, 3)
    # worn, hammer-marked face (slightly duller inset)
    L.box("face", (0.08, 0.08, 0.0006), (0, 0, 0.032), base=True, mats=[L.mat("block_face", 0xb0b5ba, metal=1, rough=0.3)], parent=top)
    return top


# ------------------------------------------------------------------------------------------- stage tools
def hammer():
    """Chasing hammer. Origin = grip end of the handle (the swing pivot); handle along +Y (three.js -Z),
    head at y=0.235 with the wide flat face pointing down (-Z) and the ball peen up."""
    top = L.root("hammer")
    hw = wood("hammer_wood", 0xd4a46a, 0x9a6a3a, seed=41, rings=10, coat=0.6)
    # chasing-hammer handle: thin neck, bulbous grip
    prof = [(0, 0), (0.008, 0), (0.0125, 0.008), (0.0145, 0.03), (0.0135, 0.06), (0.0095, 0.1), (0.006, 0.15),
            (0.0045, 0.2), (0.0048, 0.226), (0, 0.228)]
    L.lathe("handle", prof, 20, rot=(R(-90), 0, 0), mats=[hw], parent=top)
    head = empty("head", top, (0, 0.235, 0))
    st = L.mat("hammer_steel", 0x9aa0a6, metal=1, rough=0.3)
    face = L.mat("hammer_face", 0xe4e8ec, metal=1, rough=0.08)
    # face end (down): wide flat face
    L.lathe("head_face", [(0, -0.045), (0.0125, -0.045), (0.0135, -0.043), (0.0135, -0.035), (0.0095, -0.022), (0.0085, 0.0),
                          (0.0085, 0.008), (0, 0.008)], 32, mats=[st], parent=head, sharp_angle=40)
    L.lathe("face", [(0, -0.0452), (0.0122, -0.0452), (0, -0.0452)], 32, mats=[face], parent=head)
    L.cyl("face_disc", 0.0123, 0.0006, (0, 0, -0.0456), segs=32, mats=[face], parent=head)
    # peen end (up): tapered neck ending in a ball
    L.lathe("head_peen", [(0, 0.006), (0.0085, 0.006), (0.0075, 0.02), (0.0058, 0.032), (0.0062, 0.036), (0.0066, 0.039),
                          (0.0062, 0.043), (0.004, 0.0465), (0, 0.0475)], 24, mats=[st], parent=head)
    # wedge/eye collar where the handle goes through
    L.cyl("collar", 0.0062, 0.004, (0, 0.0, -0.002), rot=(R(90), 0, 0), segs=16, mats=[L.M("brass")], parent=head)
    return top


def torch():
    """Refillable butane mini torch on its foot. Empty 'flame_origin' sits at the nozzle mouth; its local
    -Y axis (three.js +Z) is the flame direction (forward, tilted 25 deg down)."""
    top = L.root("torch")
    red = L.mat("torch_red", 0xb8322a, rough=0.25, coat=0.8, coat_rough=0.05)
    blk = L.M("black_plastic")
    chrome = L.M("chrome")
    L.lathe("foot", [(0, 0), (0.042, 0), (0.044, 0.004), (0.04, 0.012), (0.03, 0.016), (0, 0.016)], 32, mats=[blk], parent=top)
    L.lathe("tank", [(0, 0.014), (0.024, 0.014), (0.0255, 0.02), (0.0255, 0.1), (0.022, 0.112), (0.016, 0.118), (0, 0.118)],
            32, mats=[red], parent=top)
    # gripping band + label
    L.lathe("grip", [(0.0258, 0.04), (0.0262, 0.042), (0.0262, 0.072), (0.0258, 0.074)], 32, mats=[L.M("rubber")], parent=top)
    L.lathe("label", [(0.0257, 0.078), (0.0257, 0.096)], 32, arc=R(140), start=R(-160), mats=[L.mat("torch_label", 0xf2e6c8, rough=0.8)], parent=top)
    # head: black housing with a trigger, gas knob, angled chrome nozzle
    hd = L.box("housing", (0.04, 0.05, 0.045), (0, -0.006, 0.114), base=True, mats=[blk], parent=top, sharp_angle=30)
    L.add_bevel(hd, 0.01, 4)
    L.box("trigger", (0.016, 0.012, 0.022), (0, 0.022, 0.118), base=True, rot=(R(-12), 0, 0), mats=[L.mat("trigger", 0xe8b83e, rough=0.3)], parent=top)
    L.cyl("gas_knob", 0.011, 0.012, (0.021, -0.004, 0.14), rot=(0, R(90), 0), segs=20, mats=[L.M("brass")], parent=top, bevel=0.0015)
    tilt = R(25)
    d = Vector((0, -math.cos(tilt), -math.sin(tilt)))
    p0 = Vector((0, -0.028, 0.142))
    noz = L.lathe("nozzle", [(0, 0), (0.0085, 0), (0.0085, 0.012), (0.0065, 0.016), (0.0062, 0.05), (0.0072, 0.052),
                             (0.0072, 0.058), (0.0055, 0.0585), (0.0042, 0.056), (0, 0.056)], 24, mats=[chrome], parent=top)
    noz.rotation_mode = "QUATERNION"; noz.rotation_quaternion = d.to_track_quat("Z", "Y"); noz.location = p0
    # air holes on the nozzle
    for k in range(4):
        a = TAU * k / 4
        q = p0 + d * 0.024 + Vector((math.cos(a), 0, 0)) * 0.0056 + Vector((0, math.sin(tilt), -math.cos(tilt))) * math.sin(a) * 0.0056
        L.cyl("air_hole", 0.0016, 0.001, tuple(q), segs=10, mats=[L.mat("hole_dark", 0x101010, rough=1)], parent=top)
    tip = p0 + d * 0.0585
    fo = empty("flame_origin", top, tuple(tip))
    fo.rotation_mode = "QUATERNION"; fo.rotation_quaternion = (-d).to_track_quat("Y", "Z")
    return top


def pusher():
    """Prong pusher. Origin = the serrated working tip; the tool stands up +Z from it."""
    top = L.root("pusher")
    hw = wood("pusher_wood", 0xc0884e, 0x7a4a22, seed=51, rings=12, coat=0.6)
    L.box("tip", (0.0065, 0.0048, 0.006), (0, 0, 0), base=True, mats=[L.mat("pusher_tip", 0x8c9298, metal=1, rough=0.45)], parent=top)
    for k in range(4):  # serrations
        L.box("serration", (0.0066, 0.0005, 0.0006), (0, -0.0018 + k * 0.0012, -0.0003), base=True, mats=[L.mat("serr", 0x4a4e52, metal=1, rough=0.6)], parent=top)
    L.lathe("shaft", [(0, 0.005), (0.0028, 0.005), (0.0028, 0.048), (0.0036, 0.05), (0, 0.05)], 16, mats=[L.M("steel")], parent=top)
    L.lathe("ferrule", [(0, 0.048), (0.0062, 0.048), (0.0068, 0.05), (0.0068, 0.06), (0, 0.06)], 20, mats=[L.M("brass")], parent=top)
    L.lathe("handle", [(0, 0.058), (0.0068, 0.058), (0.0085, 0.066), (0.012, 0.08), (0.017, 0.092), (0.0185, 0.1), (0.017, 0.107),
                       (0.011, 0.111), (0, 0.112)], 24, mats=[hw], parent=top)
    return top


def mandrel():
    """Steel ring mandrel with size grooves and a wooden handle. Lying along +X: origin = centre of the
    narrow tip (r 7.5 mm); the taper ends at x=0.28 where the handle starts."""
    top = L.root("mandrel")
    st = L.mat("mandrel_steel", 0xc8cdd2, metal=1, rough=0.18)
    groove = L.mat("mandrel_groove", 0x3a3e42, metal=1, rough=0.5)
    Lm, r0, r1 = 0.28, 0.0075, 0.0135
    prof = [(0, 0), (r0 - 0.0015, 0), (r0, 0.002)]
    for k in range(1, 13):
        z = Lm * k / 12
        prof.append((r0 + (r1 - r0) * z / Lm, z))
    prof += [(r1 + 0.001, Lm + 0.002), (0, Lm + 0.002)]
    L.lathe("taper", prof, 40, rot=(0, R(90), 0), mats=[st], parent=top)
    for k in range(1, 12):
        z = Lm * k / 12
        r = r0 + (r1 - r0) * z / Lm
        L.torus("size_groove", r + 0.00005, 0.00028, 40, 4, loc=(z, 0, 0), rot=(0, R(90), 0), mats=[groove], parent=top)
    hw = wood("mandrel_wood", 0x8a4a2a, 0x4a2010, seed=61, rings=12, coat=0.5)
    L.lathe("handle", [(0, 0), (0.016, 0), (0.0175, 0.01), (0.018, 0.06), (0.0165, 0.1), (0.013, 0.11), (0, 0.112)],
            24, loc=(Lm + 0.002, 0, 0), rot=(0, R(90), 0), mats=[hw], parent=top)
    L.lathe("ferrule", [(0, 0), (0.0172, 0), (0.0172, 0.012), (0, 0.012)], 24, loc=(Lm, 0, 0), rot=(0, R(90), 0),
            mats=[L.M("brass")], parent=top)
    return top


def tweezers():
    """Cross-locking tweezers lying flat, fibre grips; tips toward -X. Origin at base centre."""
    top = L.root("tweezers")
    st = L.M("steel")
    fib = L.mat("fiber_grip", 0x7a4a2a, rough=0.7)
    for s in (-1, 1):
        pts = []
        for k in range(17):
            t = k / 16
            x = -0.08 + 0.16 * t
            y = s * (0.0015 + 0.006 * math.sin(math.pi * min(1.0, t * 1.15)) ** 0.7 * (1 - t * 0.2))
            pts.append((x, y, 0.003 + 0.0015 * s))
        w = lambda t: 0.0012 + 0.0022 * min(1, t * 3)
        leg = tube("leg", pts, lambda t: 0.0014 + 0.0012 * min(1, t * 3), 8, mats=[st], parent=top)
        scale_mesh(leg, 1, 1, 0.45)
        tube("grip", pts[6:13], 0.0028, 10, mats=[fib], parent=top).data.transform(Matrix.Diagonal((1, 1, 0.6, 1)))
    L.box("lock_pin", (0.002, 0.016, 0.003), (0.052, 0, 0.0015), mats=[L.M("brass")], parent=top)
    return top


def solder_pick():
    """Titanium solder pick: turned handle along +X, bent wire tip at -X. Origin at base centre."""
    top = L.root("solder_pick")
    hw = wood("pick_wood", 0x2e1a10, 0x140a06, seed=71, rings=10, coat=0.7)
    L.lathe("handle", [(0, 0), (0.006, 0), (0.0075, 0.01), (0.0068, 0.05), (0.0078, 0.085), (0.007, 0.094), (0, 0.096)],
            16, loc=(-0.02, 0, 0.008), rot=(0, R(90), 0), mats=[hw], parent=top)
    L.lathe("ferrule", [(0, 0), (0.0055, 0), (0.0062, 0.012), (0, 0.012)], 16, loc=(-0.03, 0, 0.008), rot=(0, R(90), 0),
            mats=[L.M("brass")], parent=top)
    ti = L.mat("titanium", 0x6e7480, metal=1, rough=0.35)
    tube("wire", [(-0.028, 0, 0.008), (-0.08, 0, 0.008), (-0.088, 0, 0.0065), (-0.091, 0, 0.002)], 0.0009, 6, mats=[ti], parent=top)
    return top


def polisher():
    """Bench polishing motor with a stitched cotton buffing wheel. Wheel axis = X; node 'wheel' is centred
    on the axis (rotate its X to spin). Origin at the base centre; the wheel hangs at +X."""
    top = L.root("polisher")
    green = L.mat("motor_green", 0x2f6b4f, rough=0.32, coat=0.5)
    cream = L.mat("motor_cream", 0xe8dcc0, rough=0.4, coat=0.4)
    iron = L.mat("cast_iron", 0x262422, rough=0.55)
    base = L.box("base", (0.2, 0.13, 0.018), (0, 0, 0), base=True, mats=[iron], parent=top)
    L.add_bevel(base, 0.006, 3)
    zc = 0.095
    ped = L.box("pedestal", (0.09, 0.06, zc - 0.03), (0, 0, 0.018), base=True, mats=[green], parent=top)
    L.add_bevel(ped, 0.008, 3)
    body = L.lathe("motor", [(0, -0.075), (0.04, -0.075), (0.052, -0.068), (0.056, -0.055), (0.056, 0.055), (0.052, 0.068),
                             (0.04, 0.075), (0, 0.075)], 40, loc=(0, 0, zc), rot=(0, R(90), 0), mats=[green], parent=top)
    for k in range(7):  # cooling fins
        L.torus("fin", 0.0565, 0.0022, 40, 6, loc=(-0.045 + k * 0.015, 0, zc), rot=(0, R(90), 0), mats=[green], parent=top)
    L.lathe("end_cap", [(0, 0), (0.046, 0), (0.044, 0.008), (0.03, 0.014), (0.012, 0.016), (0, 0.016)], 32,
            loc=(0.075, 0, zc), rot=(0, R(90), 0), mats=[cream], parent=top)
    L.lathe("end_cap_l", [(0, 0), (0.046, 0), (0.044, 0.008), (0.03, 0.014), (0, 0.016)], 32,
            loc=(-0.075, 0, zc), rot=(0, R(-90), 0), mats=[cream], parent=top)
    L.box("nameplate", (0.06, 0.002, 0.022), (0, -0.0565, zc - 0.011), base=True, mats=[L.M("brass")], parent=top)
    sw = L.box("switch", (0.022, 0.016, 0.012), (-0.06, -0.045, 0.018), base=True, mats=[cream], parent=top)
    L.add_bevel(sw, 0.003, 2)
    L.box("toggle", (0.004, 0.004, 0.012), (-0.06, -0.045, 0.028), base=True, rot=(R(20), 0, 0), mats=[L.M("chrome")], parent=top)
    # tapered threaded spindle out to +X
    L.lathe("spindle", [(0, 0), (0.006, 0), (0.005, 0.04), (0.0035, 0.07), (0.0015, 0.08), (0, 0.081)], 16,
            loc=(0.091, 0, zc), rot=(0, R(90), 0), mats=[L.M("steel")], parent=top)
    wheel = empty("wheel", top, (0.135, 0, zc))
    cot = L.mat("buff_cotton", 0xf0e6d0, rough=0.95, sheen=0.8, sheen_tint=0xfff6e0)
    rouge = L.mat("buff_rouge", 0xa8402e, rough=0.9)
    stitch = L.mat("buff_stitch", 0xc8b48a, rough=0.9)
    Rw, Wd = 0.058, 0.026
    # fluffy rim: wavy lathe profile so the silhouette isn't a perfect disc
    prof = [(0, -Wd / 2), (0.012, -Wd / 2)]
    for k in range(9):
        a = k / 8
        prof.append((Rw - 0.004 + 0.004 * math.sin(math.pi * a), -Wd / 2 + Wd * a))
    prof += [(0.012, Wd / 2), (0, Wd / 2)]
    w = L.lathe("buff", prof, 56, rot=(0, R(90), 0), mats=[cot], parent=wheel)
    # irregular fluff on the rim so the spin reads
    me = w.data
    for v in me.vertices:
        r = math.hypot(v.co.x, v.co.y)
        if r > Rw * 0.7:
            a = math.atan2(v.co.y, v.co.x)
            f = 1 + 0.035 * math.sin(a * 7) + 0.02 * math.sin(a * 13 + 1)
            v.co.x *= f; v.co.y *= f
    # rouge compound smeared on part of the rim
    L.lathe("rouge", [(Rw - 0.0005, -Wd * 0.35), (Rw + 0.0012, -Wd * 0.1), (Rw + 0.0012, Wd * 0.2), (Rw - 0.0005, Wd * 0.38)],
            56, arc=R(120), start=R(20), rot=(0, R(90), 0), mats=[rouge], parent=wheel)
    for s in (-1, 1):
        for rr in (0.02, 0.03, 0.04):
            L.torus("stitch", rr, 0.0007, 48, 4, loc=(s * Wd / 2, 0, 0), rot=(0, R(90), 0), mats=[stitch], parent=wheel)
        L.cyl("washer", 0.012, 0.002, (s * (Wd / 2 + 0.001), 0, 0), rot=(0, R(90), 0), segs=20, mats=[L.M("steel")], parent=wheel)
    # power cord
    tube("cord", bezier((-0.09, 0.02, zc - 0.02), (-0.14, 0.04, zc - 0.03), (-0.14, 0.08, 0.004), (-0.2, 0.12, 0.004), 14),
         0.0035, 8, mats=[L.M("rubber")], parent=top)
    return top


def pickle_pot():
    """Small ceramic pickle pot (mini slow cooker): cream housing, brown crock, glass lid, copper tongs."""
    top = L.root("pickle_pot")
    cream = L.mat("pot_cream", 0xeadfc4, rough=0.35, coat=0.6)
    brown = L.mat("crock_brown", 0x5a3020, rough=0.15, coat=0.8)
    L.lathe("housing", [(0, 0.004), (0.07, 0.004), (0.078, 0.012), (0.082, 0.04), (0.08, 0.085), (0.074, 0.092), (0.07, 0.092),
                        (0.07, 0.086), (0, 0.086)], 40, mats=[cream], parent=top)
    for a in (45, 135, 225, 315):
        L.cyl("foot", 0.008, 0.005, (0.058 * math.cos(R(a)), 0.058 * math.sin(R(a)), 0), segs=12, mats=[L.M("rubber")], parent=top)
    L.lathe("crock", [(0, 0.03), (0.058, 0.03), (0.064, 0.05), (0.066, 0.096), (0.072, 0.1), (0.072, 0.104), (0.062, 0.104),
                      (0.06, 0.096), (0.058, 0.04), (0, 0.04)], 40, mats=[brown], parent=top)
    L.lathe("pickle", [(0, 0.075), (0.059, 0.075), (0, 0.075)], 32, mats=[L.mat("pickle_liquid", 0x6fa8a0, rough=0.05)], parent=top)
    L.cyl("pickle_surface", 0.059, 0.0005, (0, 0, 0.075), segs=32, mats=[L.mat("pickle_liquid", 0x6fa8a0, rough=0.05)], parent=top)
    glass = L.mat("lid_glass", 0xe8f0f0, rough=0.04, ior=1.5, transmission=0.9)
    L.lathe("lid", [(0, 0.124), (0.03, 0.122), (0.06, 0.112), (0.073, 0.104), (0.073, 0.102), (0.06, 0.109), (0.03, 0.119), (0, 0.121)],
            40, mats=[glass], parent=top)
    L.torus("lid_rim", 0.073, 0.0022, 48, 6, loc=(0, 0, 0.103), mats=[L.M("steel")], parent=top)
    L.lathe("knob", [(0, 0.122), (0.008, 0.122), (0.006, 0.128), (0.012, 0.133), (0.012, 0.138), (0, 0.14)], 20, mats=[brown], parent=top)
    L.cyl("dial", 0.012, 0.008, (0, -0.079, 0.03), rot=(R(90), 0, 0), segs=20, mats=[L.M("black_plastic")], parent=top, bevel=0.002)
    L.box("lamp_dot", (0.005, 0.003, 0.005), (0.025, -0.078, 0.03), mats=[L.mat("pilot", 0xff5030, rough=0.3, emission=0xff5030, emission_strength=3)], parent=top)
    cu = L.mat("copper", 0xc8743e, metal=1, rough=0.3)
    for s in (-1, 1):
        tube("tong", bezier((0.09, -0.04 + s * 0.006, 0.0025), (0.12, -0.02 + s * 0.01, 0.0025), (0.16, 0.0 + s * 0.012, 0.0025),
                            (0.2, 0.02 + s * 0.006, 0.0025), 10), 0.0025, 8, mats=[cu], parent=top).data.transform(Matrix.Diagonal((1, 1, 0.6, 1)))
    return top


def solder_block():
    """Honeycomb ceramic soldering block with a scorched centre."""
    top = L.root("solder_block")
    import numpy as np
    n = 256
    y, x = np.mgrid[0:n, 0:n] / n
    gx, gy = (x * 22) % 1 - 0.5, (y * 15) % 1 - 0.5
    holes = (gx ** 2 + gy ** 2) < 0.09
    scorch = np.exp(-(((x - 0.5) / 0.22) ** 2 + ((y - 0.5) / 0.28) ** 2))
    base = np.array([0.93, 0.9, 0.84]) * (1 - 0.55 * scorch[..., None]) + np.array([0.25, 0.12, 0.05]) * 0.3 * scorch[..., None]
    col = np.where(holes[..., None], base * 0.35, base)
    col *= (0.92 + 0.08 * L.fbm(n, n, 81, (8, 8), 3))[..., None]
    path = L.save_png("solder_honeycomb", col, (n, n))
    m = L.mat("ceramic", tex=path, rough=0.95)
    b = L.box("block", (0.11, 0.075, 0.014), (0, 0, 0), base=True, mats=[m], parent=top)
    L.add_bevel(b, 0.0015, 2)
    return top


def task_lamp():
    """Articulated jeweler's task lamp: weighted base, two arms with springs, conical brass shade aimed
    forward-down at the work. 'bulb' gets the SpotLight; the shade mouth looks along -Y and down 55 deg."""
    top = L.root("task_lamp")
    blk = L.mat("lamp_black", 0x1c1816, rough=0.35, coat=0.4)
    brass = L.M("brass")
    L.lathe("base", [(0, 0), (0.075, 0), (0.077, 0.004), (0.07, 0.02), (0.05, 0.028), (0.016, 0.03), (0, 0.03)], 40, mats=[blk], parent=top)
    L.cyl("pivot_post", 0.009, 0.03, (0, 0, 0.028), segs=16, mats=[brass], parent=top)
    a0 = Vector((0, 0, 0.055)); a1 = Vector((0, -0.06, 0.34)); a2 = Vector((0, -0.3, 0.36))
    for s in (-1, 1):
        o = Vector((s * 0.008, 0, 0))
        tube("arm1", [a0 + o, a1 + o], 0.0035, 10, mats=[blk], parent=top)
        tube("arm2", [a1 + o, a2 + o], 0.0032, 10, mats=[blk], parent=top)
    for p in (a0, a1, a2):
        L.cyl("knuckle", 0.011, 0.026, tuple(p + Vector((-0.013, 0, 0))), rot=(0, R(90), 0), segs=16, mats=[brass], parent=top)
    # springs: coils along a short span beside each arm
    for (p, q) in ((a0, a1), (a1, a2)):
        d = (q - p)
        pts = []
        for k in range(121):
            t = 0.25 + 0.4 * k / 120
            c = p + d * t + Vector((0.022, 0, 0))
            ang = k / 120 * TAU * 14
            n1 = d.normalized().cross(Vector((1, 0, 0))).normalized()
            pts.append(tuple(c + (Vector((1, 0, 0)) * math.cos(ang) + n1 * math.sin(ang)) * 0.004))
        tube("spring", pts, 0.0009, 5, cap=False, mats=[L.M("steel")], parent=top)
    # shade: brass cone, mouth pointing forward-down
    shade = empty("shade_pivot", top, tuple(a2))
    shade.rotation_euler = (R(-35), 0, 0)
    sh = L.lathe("shade", [(0.014, 0.0), (0.02, -0.005), (0.04, -0.04), (0.068, -0.09), (0.072, -0.096)], 40,
                 mats=[brass], parent=shade)
    L.add_solidify(sh, 0.0018, offset=1)
    L.lathe("shade_inner", [(0.0135, -0.001), (0.0395, -0.04), (0.067, -0.0905)], 40, mats=[L.mat("shade_inner", 0xf6efe0, rough=0.5)], parent=shade)
    L.cyl("cap", 0.016, 0.02, (0, 0, -0.004), segs=20, mats=[blk], parent=shade, bevel=0.002)
    L.lathe("bulb", [(0, -0.07), (0.012, -0.066), (0.02, -0.052), (0.019, -0.036), (0.011, -0.022), (0.009, -0.012), (0, -0.012)],
            24, mats=[L.M("emit_bulb")], parent=shade)
    return top


# ------------------------------------------------------------------------------------------- clutter
def files():
    """Three needle files fanned out: flat, half-round and round, with turned handles."""
    top = L.root("files")
    steel = L.mat("file_steel", 0x5c6066, metal=1, rough=0.55)
    cols = [0xb8322a, 0x2f6b4f, 0xe8b83e]
    for i, (ang, kind) in enumerate(((R(-10), "flat"), (R(4), "half"), (R(17), "round"))):
        g = empty(f"file_{i}", top, (0, 0.004 + i * 0.0, 0), (0, 0, ang))
        g.location = (0, -0.02 + i * 0.02, 0.0045)
        L.lathe("handle", [(0, 0), (0.004, 0), (0.0048, 0.01), (0.0045, 0.07), (0.003, 0.075), (0, 0.076)], 14,
                loc=(0.0, 0, 0), rot=(0, R(90), 0), mats=[L.mat(f"file_handle{i}", cols[i], rough=0.35, coat=0.4)], parent=g)
        if kind == "round":
            L.lathe("blade", [(0, 0), (0.0022, 0), (0.0012, 0.1), (0, 0.1)], 10, rot=(0, R(-90), 0), mats=[steel], parent=g)
        else:
            pts = [(0, -0.0025), (-0.1, -0.0006), (-0.1, 0.0006), (0, 0.0025)]
            b = L.extrude_profile("blade", pts, 0.0018 if kind == "flat" else 0.0026, axis="Z", mats=[steel], parent=g)
            if kind == "half":
                for v in b.data.vertices:
                    if v.co.z > 0:
                        v.co.z *= 1.6
    return top


def pliers():
    """Chain-nose pliers lying flat, slightly open, with teal dipped grips."""
    top = L.root("pliers")
    st = L.mat("plier_steel", 0x8a9096, metal=1, rough=0.32)
    grip = L.mat("plier_grip", 0x3a8a8a, rough=0.5, coat=0.3)
    for s in (-1, 1):
        jaw = [(0.0, 0.0, 0.006), (-0.025, s * 0.0015, 0.006), (-0.05, s * 0.0045, 0.006)]
        tube("jaw", jaw, lambda t: 0.0055 * (1 - t) + 0.0012, 10, mats=[st], parent=top).data.transform(Matrix.Diagonal((1, 1, 0.7, 1)))
        h = bezier((0.0, 0.0, 0.006), (0.03, -s * 0.004, 0.006), (0.07, s * 0.02, 0.006), (0.12, s * 0.03, 0.006), 14)
        tube("handle", h[:5], 0.0036, 10, mats=[st], parent=top).data.transform(Matrix.Diagonal((1, 1, 0.75, 1)))
        tube("grip", h[4:], lambda t: 0.0055 - 0.001 * t, 12, mats=[grip], parent=top).data.transform(Matrix.Diagonal((1, 1, 0.75, 1)))
    L.cyl("box_joint", 0.008, 0.012, (0, 0, 0), segs=20, mats=[st], parent=top, bevel=0.002)
    L.cyl("rivet", 0.0035, 0.0125, (0, 0, 0), segs=12, mats=[L.M("chrome")], parent=top)
    tube("spring", bezier((0.012, -0.003, 0.008), (0.03, -0.008, 0.012), (0.03, 0.008, 0.012), (0.012, 0.003, 0.008), 10),
         0.0007, 5, mats=[L.M("steel")], parent=top)
    return top


def bur_jar():
    """Short glass jar of rotary burs standing in a foam insert."""
    top = L.root("bur_jar")
    import random
    rnd = random.Random(3)
    glass = L.mat("jar_glass", 0xeef6f4, rough=0.03, ior=1.5, transmission=0.95)
    L.lathe("jar", [(0, 0), (0.026, 0), (0.028, 0.003), (0.028, 0.05), (0.026, 0.054), (0.0255, 0.054), (0.0255, 0.004), (0, 0.004)],
            32, mats=[glass], parent=top)
    L.cyl("foam", 0.0252, 0.03, (0, 0, 0.004), segs=28, mats=[L.mat("foam", 0x2a5a8a, rough=0.95)], parent=top)
    shank = L.M("steel")
    heads = [L.mat("bur_gold", 0xd6a645, metal=1, rough=0.5), L.mat("bur_steel", 0xa0a6ac, metal=1, rough=0.4),
             L.mat("bur_diamond", 0x8a8e92, metal=1, rough=0.8)]
    for k in range(14):
        a = k * 2.4; rr = 0.006 + 0.016 * math.sqrt((k + 0.5) / 14)
        x, y = rr * math.cos(a), rr * math.sin(a)
        h = 0.06 + rnd.uniform(-0.006, 0.006)
        tilt = (rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), 0)
        g = empty("bur", top, (x, y, 0.02), tilt)
        L.cyl("shank", 0.0012, h - 0.02, (0, 0, 0), segs=8, mats=[shank], parent=g)
        kind = k % 4
        hm = heads[k % 3]
        if kind == 0:
            L.lathe("bur_head", [(0, h - 0.0205), (0.0016, h - 0.02), (0.0022, h - 0.018), (0.0022, h - 0.0168), (0.0016, h - 0.0152), (0, h - 0.0148)], 10, mats=[hm], parent=g)
        elif kind == 1:
            L.lathe("bur_head", [(0, h - 0.0205), (0.0024, h - 0.02), (0.0024, h - 0.0155), (0, h - 0.0145)], 10, mats=[hm], parent=g)
        elif kind == 2:
            L.lathe("bur_head", [(0, h - 0.0205), (0.0026, h - 0.0185), (0.0001, h - 0.012)], 10, mats=[hm], parent=g)
        else:
            L.lathe("bur_head", [(0, h - 0.0205), (0.0014, h - 0.0205), (0.0024, h - 0.0195), (0.0024, h - 0.0185), (0, h - 0.0185)], 10, mats=[hm], parent=g)
    return top


def ring_sizer():
    """Ring sizer gauge set: numbered steel rings fanned on a split ring, lying flat."""
    top = L.root("ring_sizer")
    st = L.mat("sizer_steel", 0xc8cdd2, metal=1, rough=0.25)
    tag = L.mat("sizer_tag", 0xb0b5ba, metal=1, rough=0.35)
    L.torus("split_ring", 0.014, 0.0012, 32, 6, loc=(0.0, 0.0, 0.0013), mats=[st], parent=top)
    for k in range(11):
        a = R(-70 + k * 13)
        Rin = 0.0075 + k * 0.0004
        cx = 0.014 * math.cos(a) + (0.012 + Rin) * math.cos(a)
        cy = 0.014 * math.sin(a) + (0.012 + Rin) * math.sin(a)
        z = 0.0012 + k * 0.0011
        L.torus("sizer", Rin + 0.001, 0.0011, 32, 6, profile_scale=(0.9, 0.6), loc=(cx, cy, z), mats=[st], parent=top)
        tb = L.box("sizer_tab", (0.012, 0.006, 0.0012), (0.014 * math.cos(a) + 0.006 * math.cos(a), 0.014 * math.sin(a) + 0.006 * math.sin(a), z),
                   rot=(0, 0, a), mats=[tag], parent=top)
        L.add_bevel(tb, 0.0008, 1)
    return top


def sketch_pad():
    """Spiral-bound sketch pad lying flat with a pencil. 'paper' plane (0.15 x 0.2, UV 0..1, image top at
    +Y = away from the viewer) takes a CanvasTexture."""
    top = L.root("sketch_pad")
    W, H = 0.16, 0.21
    L.box("backing", (W, H, 0.003), (0, 0, 0), base=True, mats=[L.mat("pad_card", 0x6a5a48, rough=0.9)], parent=top)
    L.box("sheets", (W - 0.004, H - 0.012, 0.004), (0, -0.004, 0.003), base=True, mats=[L.mat("pad_sheets", 0xeee6d2, rough=0.95)], parent=top)
    L.plane("paper", W - 0.006, H - 0.016, (0, -0.005, 0.0071), mats=[L.M("paper")], parent=top)
    for k in range(13):
        x = -W / 2 + 0.012 + k * (W - 0.024) / 12
        L.torus("coil", 0.0045, 0.0007, 16, 4, arc=R(250), start=R(-35), loc=(x, H / 2 - 0.006, 0.004), rot=(0, R(90), 0),
                mats=[L.M("steel")], parent=top)
    p = empty("pencil", top, (0.095, -0.02, 0.0045), (0, 0, R(100)))
    L.cyl("pencil_body", 0.0045, 0.15, (0, 0, 0), rot=(0, R(90), 0), segs=6, mats=[L.mat("pencil_yellow", 0xe8b02a, rough=0.5)], parent=p)
    L.lathe("pencil_tip", [(0, 0), (0.0045, 0), (0, 0.016)], 12, loc=(0.15, 0, 0), rot=(0, R(90), 0), mats=[L.mat("pencil_wood", 0xe0c08a, rough=0.8)], parent=p)
    L.cyl("pencil_ferrule", 0.0047, 0.008, (-0.008, 0, 0), rot=(0, R(90), 0), segs=12, mats=[L.M("brass")], parent=p)
    L.cyl("eraser", 0.0044, 0.008, (-0.016, 0, 0), rot=(0, R(90), 0), segs=12, mats=[L.mat("eraser", 0xe08a8a, rough=0.8)], parent=p)
    return top


BENCH_PROPS = {
    "bench": dict(build=bench, order=1, nodes=["top", "pin", "leather", "back_rail"],
                  notes="Bench top surface at z=0 (three.js y=0), front edge at y=-0.30 (three.js z=+0.30) with a 17 cm half-moon cut-out; "
                        "bench pin (top at +4 mm) sticks out of the cut-out toward the viewer, V-notch tip at three.js z~0.35; leather catch skin hangs 15 cm below."),
    "anvil_block": dict(build=anvil_block, order=2, nodes=["block"], notes="10 cm steel bench block on a leather pad, top at 32 mm."),
    "hammer": dict(build=hammer, order=10, nodes=["head", "handle", "face"],
                   notes="Origin = grip end (swing pivot); handle along three.js -Z, head 23.5 cm away, flat face down (y=-4.5 cm)."),
    "torch": dict(build=torch, order=11, nodes=["nozzle", "flame_origin"],
                  notes="Mini butane torch on its foot; empty 'flame_origin' at the nozzle mouth, flame dir = forward (+Z three.js) tilted 25 deg down."),
    "pusher": dict(build=pusher, order=12, nodes=["tip", "handle"], notes="Prong pusher, origin = working tip, tool stands up +Y."),
    "mandrel": dict(build=mandrel, order=13, nodes=["taper", "handle"],
                    notes="Ring mandrel along +X, origin = centre of the 7.5 mm tip, taper to 13.5 mm at x=0.28, handle beyond."),
    "polisher": dict(build=polisher, order=14, nodes=["wheel", "motor"],
                     notes="Polishing motor; 'wheel' node centred on the X axis at (0.135, 0.095, 0): rotate .x to spin; buff radius 5.8 cm."),
    "tweezers": dict(build=tweezers, order=20, nodes=[], notes="Cross-lock tweezers lying flat, tips toward -X."),
    "solder_pick": dict(build=solder_pick, order=21, nodes=["wire"], notes="Titanium pick, wire tip toward -X."),
    "pickle_pot": dict(build=pickle_pot, order=22, nodes=["lid"], notes="Mini slow-cooker pickle pot with copper tongs."),
    "solder_block": dict(build=solder_block, order=23, nodes=["block"], notes="Honeycomb ceramic block 11 x 7.5 x 1.4 cm."),
    "task_lamp": dict(build=task_lamp, order=24, nodes=["bulb", "shade"],
                      notes="Articulated lamp; shade at three.js (0, 0.36, 0.30) from the base, aimed forward-down."),
    "files": dict(build=files, order=30, nodes=[], notes="Three needle files fanned, blades toward -X."),
    "pliers": dict(build=pliers, order=31, nodes=[], notes="Chain-nose pliers lying flat, jaws toward -X."),
    "bur_jar": dict(build=bur_jar, order=32, nodes=["jar"], notes="Glass jar of burs."),
    "ring_sizer": dict(build=ring_sizer, order=33, nodes=[], notes="Ring gauge set fanned flat."),
    "sketch_pad": dict(build=sketch_pad, order=34, nodes=["paper"],
                       notes="Spiral pad lying flat; 'paper' plane 0.154 x 0.194 (UV 0..1, image top toward three.js -Z)."),
}
