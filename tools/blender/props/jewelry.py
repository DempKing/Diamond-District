"""The customers' pieces, modelled at real-world size (the game scales them up on the mat; see
'display_scale' in the notes). Gems are faceted, flat-shaded transmission materials with IOR + volume."""
import math

import bmesh
import numpy as np
from mathutils import Matrix, Vector

from . import _lib as L
from .decor import gem_mat, link_matrices, resample, ring_band

R = math.radians


def _rod(name, a, b, r, segs=8, **kw):
    """Cylinder from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    ob = L.cyl(name, r, d.length, segs=segs, **kw)
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = d.normalized().to_track_quat("Z", "Y")
    ob.location = a
    return ob


def _ball(name, r, loc, segs=8, **kw):
    prof = [(r * math.sin(math.pi * k / 4), -r * math.cos(math.pi * k / 4)) for k in range(5)]
    prof[0] = (0, -r); prof[-1] = (0, r)
    return L.lathe(name, prof, segs, loc=loc, **kw)


def ring_gold():
    top = L.root("ring_gold")
    gold = L.M("gold_old")
    Rin = 0.0091
    band = ring_band("band", Rin, 0.0032, 0.0018, shoulder=1.9, segs=72, csegs=14, mats=[gold], parent=top)
    zt = Rin + 0.0009 + Rin + 0.0018 * 1.9 - 0.0012  # just inside the top of the band
    cup = L.lathe("bezel", [(0, 0.0004), (0.0024, 0.0), (0.0038, 0.0026), (0.0039, 0.0036), (0.0033, 0.0037),
                             (0.0031, 0.0029), (0.0012, 0.0008), (0, 0.0008)], 40, loc=(0, 0, zt), mats=[gold], parent=top,
                  sharp_angle=60)
    cup.data.transform(Matrix.Diagonal((1.3, 1, 1, 1)))
    # small gold beads (milgrain-ish) around the bezel rim
    for k in range(16):
        a = math.tau * k / 16
        _ball("bead", 0.00042, (0.0036 * 1.3 * math.cos(a), 0.0036 * math.sin(a), zt + 0.0036), segs=6, mats=[gold], parent=top)
    st = L.brilliant("stone", 0.0058, pavilion=0.45, crown=0.2, mats=[gem_mat("sapphire", 0x2448c8, 1.77, 0x1a36b0, 140.0)], parent=top)
    st.data.transform(Matrix.Diagonal((1.3, 1, 1, 1)))
    st.location = (0, 0, zt + 0.0009)
    return top


def solitaire():
    top = L.root("solitaire")
    wg = L.M("white_gold")
    Rin = 0.0087
    ring_band("band", Rin, 0.0022, 0.0016, shoulder=1.35, segs=72, csegs=12, mats=[wg], parent=top)
    z0 = 2 * Rin + 0.0016 * 1.35 + 0.0004
    d = 0.0066  # ~1 ct round
    # cathedral shoulders: two rods rising from the band to the gallery
    for s in (-1, 1):
        _rod("shoulder", (s * 0.0042, 0, z0 - 0.0028), (s * 0.0016, 0, z0 + 0.0006), 0.0007, mats=[wg], parent=top)
    gal = L.torus("gallery", 0.0022, 0.00045, 32, 6, loc=(0, 0, z0 + 0.0009), mats=[wg], parent=top)
    zc = z0 + 0.0002            # culet height
    zg = zc + 0.43 * d          # girdle height
    for k in range(6):
        a = math.tau * k / 6 + math.tau / 12
        c, s_ = math.cos(a), math.sin(a)
        p0 = (0.0012 * c, 0.0012 * s_, z0 - 0.0002)
        p1 = (0.0034 * c, 0.0034 * s_, zg + 0.0006)
        _rod("prong", p0, p1, 0.00042, mats=[wg], parent=top)
        _ball("prong_tip", 0.00055, (0.0031 * c, 0.0031 * s_, zg + 0.0008), mats=[wg], parent=top)
    st = L.brilliant("stone", d, mats=[gem_mat("cz", 0xffffff, 2.15, 0xf4f8ff, 0.5)], parent=top)
    st.location = (0, 0, zc)
    return top


def _catmull(ctrl, n=24, z=0.0):
    pts = [Vector((x, y, z)) for x, y in ctrl]
    out = []
    P = [pts[0]] + pts + [pts[-1]]
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t
                              + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t))
    out.append(pts[-1])
    return out


def chain():
    top = L.root("chain")
    plated = L.mat("plated_gold", 0xe9b84a, metal=1, rough=0.2)
    ctrl = [(-0.085, -0.03), (-0.075, 0.025), (-0.035, 0.05), (0.015, 0.05), (0.065, 0.03), (0.085, -0.01),
            (0.06, -0.045), (0.015, -0.05), (-0.03, -0.042), (-0.055, -0.02), (-0.04, 0.008), (0.0, 0.015),
            (0.035, 0.0)]
    path = resample(_catmull(ctrl, 20), 0.0056)
    link = L.torus("link", 0.0038, 0.00105, 12, 6, ry=0.0025, mats=[plated])
    mats = link_matrices(path, lambda p: Vector((0, 0, 1)), twist=math.pi / 2)
    for i, M in enumerate(mats):  # flat links rest on the mat, standing links on their edge
        M.translation.z = 0.00105 if i % 2 == 0 else 0.0025 + 0.00105
    L.instance_copies("links", link, mats, parent=top)
    # lobster clasp at the start, jump ring + tag at the end
    p0, p1 = path[0], path[1]
    t = (p0 - p1).normalized()
    clasp = L.torus("clasp", 0.0045, 0.0014, 20, 8, ry=0.0028, mats=[plated], parent=top,
                    loc=p0 + t * 0.006 + Vector((0, 0, 0.0016)), rot=(0, 0, math.atan2(t.y, t.x)))
    q0, q1 = path[-1], path[-2]
    t2 = (q0 - q1).normalized()
    L.torus("jump_ring", 0.003, 0.0008, 16, 6, mats=[plated], parent=top,
            loc=q0 + t2 * 0.004 + Vector((0, 0, 0.0009)))
    tag = L.box("tag", (0.006, 0.0035, 0.0008), q0 + t2 * 0.009 + Vector((0, 0, 0.0004)), rot=(0, 0, math.atan2(t2.y, t2.x)),
                mats=[plated], parent=top)
    L.add_bevel(tag, 0.0004, 2)
    return top


def sapphire_rough():
    top = L.root("sapphire_rough")
    rng = np.random.default_rng(11)
    pts = []
    Lh, Rr = 0.0062, 0.0045
    for ring_z, scale in ((-Lh, 0.35), (-Lh * 0.7, 0.85), (-Lh * 0.25, 1.0), (Lh * 0.25, 0.97), (Lh * 0.7, 0.8), (Lh, 0.3)):
        for k in range(6):
            a = math.tau * k / 6 + rng.uniform(-0.08, 0.08)
            r = Rr * scale * rng.uniform(0.88, 1.08)
            pts.append(Vector((ring_z + rng.uniform(-0.0004, 0.0004), r * math.cos(a), r * math.sin(a))))
    bm = bmesh.new()
    for p in pts:
        bm.verts.new(p)
    bmesh.ops.convex_hull(bm, input=bm.verts)
    # random chips: bisect a few planes away
    for k in range(5):
        n = Vector(rng.normal(size=3)).normalized()
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=n * Rr * 0.82, plane_no=n, clear_outer=True)
        edges = [e for e in res["geom_cut"] if isinstance(e, bmesh.types.BMEdge)]
        if edges:
            bmesh.ops.contextual_create(bm, geom=edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.verts.ensure_lookup_table()
    zmin = min(v.co.z for v in bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, -zmin), verts=bm.verts)
    m = gem_mat("sapphire_rough", 0x2d5ad8, 1.77, 0x2448b8, 90.0, rough=0.12)
    ob = L.from_bmesh("stone", bm, mats=[m], parent=top, smooth=False)
    return top


def tennis_bracelet():
    top = L.root("tennis_bracelet")
    wg = L.M("white_gold")
    N, Rb, d = 40, 0.029, 0.0036
    cup = L.box("cup", (0.0041, 0.0043, 0.0021), (0, 0, 0), base=True, mats=[wg])
    L.add_bevel(cup, 0.0005, 2, weighted=False)
    lnk = L.box("hinge", (0.0012, 0.0015, 0.0009), (0, 0.00245, 0.0004), base=True, mats=[wg])
    tips = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            tips.append(_ball("tip", 0.00045, (sx * 0.0017, sy * 0.0017, 0.0026), segs=6, mats=[wg]))
    stone = L.brilliant("stone_src", d, mats=[gem_mat("diamond", 0xffffff, 2.42, 0xffffff, 0.0)])
    stone.location = (0, 0, 0.0026 - 0.43 * d)
    stone.data.transform(Matrix.Translation(stone.location)); stone.location = (0, 0, 0)
    mats = []
    for k in range(N):
        a = math.tau * k / N
        # unit's local +Y follows the circle (tangent), X points outward
        mats.append(Matrix.Translation((Rb * math.cos(a), Rb * math.sin(a), 0)) @ Matrix.Rotation(a, 4, "Z"))
    L.instance_copies("settings", cup, mats, parent=top)
    L.instance_copies("hinges", lnk, mats, parent=top)
    src = tips[0]
    L.instance_copies("prongs", src, [M @ Matrix.Translation(t.location - src.location) for M in mats for t in tips], parent=top)
    for t in tips[1:]:
        import bpy
        bpy.data.objects.remove(t)
    st = L.instance_copies("stones", stone, mats, parent=top)
    # box clasp replacing nothing: a slim bar under one unit
    cl = L.box("clasp", (0.003, 0.009, 0.0016), (Rb, 0, -0.0), base=True, mats=[wg], parent=top)
    L.add_bevel(cl, 0.0004, 2)
    cl.location.z = 0.0
    return top


PROPS = {
    "ring_gold": dict(build=ring_gold, order=20, nodes=["band", "stone"],
                      notes="Real size (18 mm ID). Upright, front -Z/+Z facing camera. 'stone' = oval sapphire; tint it for other stones. display_scale 5."),
    "chain": dict(build=chain, order=21, nodes=["links"],
                  notes="Real size ~45 cm cable chain laid in a loose loop on the mat, gold-plated brass. display_scale 2.8."),
    "sapphire_rough": dict(build=sapphire_rough, order=22, nodes=["stone"],
                           notes="Real size ~12 mm hexagonal barrel crystal with chipped faces. display_scale 7."),
    "tennis_bracelet": dict(build=tennis_bracelet, order=23, nodes=["stones", "settings"],
                            notes="Real size, 40 x 3.6 mm brilliants in white gold, laid flat. display_scale 3.6."),
    "solitaire": dict(build=solitaire, order=24, nodes=["band", "stone"],
                      notes="Real size, 6-prong cathedral solitaire, 1 ct 'CZ' (IOR 2.15). display_scale 5."),
}
