"""Shelf decor: velvet ring boxes, snake plant, necklace display bust."""
import math

import numpy as np
from mathutils import Matrix, Vector

from . import _lib as L

R = math.radians


def gem_mat(name, color, ior, vol=None, density=20.0, rough=0.0, thickness=0.005):
    """Faceted gem: transmission + IOR + volume (attenuation) -> KHR_materials_transmission/ior/volume."""
    return L.mat(name, color, rough=rough, ior=ior, transmission=1.0,
                 volume_color=vol if vol is not None else color, volume_density=density, thickness=thickness)


def frame_along(points, closed=False):
    """Yield (pos, tangent) at the given polyline points."""
    n = len(points)
    for i, p in enumerate(points):
        a = points[(i - 1) % n] if (closed or i > 0) else p
        b = points[(i + 1) % n] if (closed or i < n - 1) else p
        t = (b - a).normalized()
        yield p, t


def resample(points, step, closed=False):
    pts = list(points) + ([points[0]] if closed else [])
    out = [pts[0].copy()]
    acc = 0.0
    for a, b in zip(pts, pts[1:]):
        seg = (b - a).length
        d = step - acc
        while d <= seg:
            out.append(a.lerp(b, d / seg)); d += step
        acc = seg - (d - step)
    return out


def link_matrices(points, up_fn, closed=False, twist=math.pi / 2, scale=1.0):
    """Chain-link placement: X along the tangent, Z = up_fn(pos); every other link rotated by twist about X."""
    mats = []
    for i, (p, t) in enumerate(frame_along(points, closed)):
        up = up_fn(p)
        side = up.cross(t).normalized()
        up = t.cross(side).normalized()
        M = Matrix((t, side, up)).transposed().to_4x4()
        M.translation = p
        if i % 2:
            M = M @ Matrix.Rotation(twist, 4, "X")
        mats.append(M @ Matrix.Scale(scale, 4))
    return mats


def ring_band(name, Rin, width, thick, *, shoulder=1.0, segs=64, csegs=12, **kw):
    """Upright ring band (axis = Y, front face toward -Y), base touching z=0.
    Superellipse cross-section; shoulder>1 thickens the top (for settings)."""
    verts, faces = [], []
    for i in range(segs):
        a = math.tau * i / segs  # 0 = bottom
        top = (1 - math.cos(a)) / 2  # 0 bottom .. 1 top
        k = 1 + (shoulder - 1) * top ** 3
        w, t = width * (0.85 + 0.15 * k) * 0.5, thick * k * 0.5
        rc = Rin + t
        cx, cz = math.sin(a), -math.cos(a)
        for j in range(csegs):
            b = math.tau * j / csegs
            cb, sb = math.cos(b), math.sin(b)
            # superellipse (n = 3)
            u = math.copysign(abs(cb) ** (2 / 3), cb) * t
            v = math.copysign(abs(sb) ** (2 / 3), sb) * w
            r = rc + u
            verts.append((r * cx, v, r * cz))
    for i in range(segs):
        i2 = (i + 1) % segs
        for j in range(csegs):
            j2 = (j + 1) % csegs
            faces.append([i * csegs + j, i * csegs + j2, i2 * csegs + j2, i2 * csegs + j])
    ob = L.mesh_from_pydata(name, verts, faces, **kw)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.translate(bm, vec=(0, 0, Rin + thick / 2 * 1.0), verts=bm.verts)
    bm.to_mesh(ob.data); bm.free()
    return ob


# ---------------------------------------------------------------------------------------------- ring boxes
def _ringbox(name, color, sheen_tint):
    top = L.root(name)
    velvet = L.mat(name + "_velvet", color, rough=0.95, sheen=1.0, sheen_tint=sheen_tint)
    satin = L.mat(name + "_satin", 0xb8a283, rough=0.5, sheen=0.4, sheen_tint=0xe8dcc8)
    W, D, Hb, Hl = 0.085, 0.085, 0.042, 0.032
    base = L.box("base", (W, D, Hb), (0, 0, 0), base=True, mats=[velvet], parent=top, sharp_angle=30)
    L.add_bevel(base, 0.01, 4)
    # cushion with a slit
    for x in (-0.0185, 0.0185):
        c = L.box("cushion", (0.034, 0.068, 0.012), (x, 0.0, Hb - 0.006), base=True, mats=[satin], parent=top)
        L.add_bevel(c, 0.0055, 3)
    # ring in the slit
    ring = ring_band("ring", 0.0105, 0.0035, 0.0022, shoulder=1.6, segs=40, csegs=8, mats=[L.M("gold")], parent=top)
    ring.location = (0, -0.004, Hb - 0.011)
    ring.rotation_euler = (R(-12), 0, 0)
    gem = L.brilliant("ring_stone", 0.0075, mats=[gem_mat(name + "_gem", 0xf2fbff, 2.4, 0xffffff, 0.0)], parent=ring)
    gem.location = (0, 0, 0.0236)
    # hinged lid (open ~105 deg)
    hinge = L.root("lid_hinge"); hinge.parent = top; hinge.location = (0, D / 2 - 0.002, Hb)
    hinge.rotation_euler = (R(-105), 0, 0)
    lid = L.box("lid", (W, D, Hl), (0, -D / 2 + 0.002, 0), base=True, mats=[velvet], parent=hinge, sharp_angle=30)
    L.add_bevel(lid, 0.01, 4)
    L.plane("lid_lining", W - 0.012, D - 0.012, (0, -D / 2 + 0.002, -0.0008), rot=(R(180), 0, 0), mats=[satin], parent=hinge)
    L.box("hinge_pin", (0.03, 0.004, 0.004), (0, D / 2 + 0.0005, Hb - 0.001), mats=[L.M("brass")], parent=top)
    return top


def ringbox_red():
    return _ringbox("ringbox_red", 0x4a0c18, 0x8a2a40)


def ringbox_blue():
    return _ringbox("ringbox_blue", 0x0e1a38, 0x34508a)


# ---------------------------------------------------------------------------------------------- plant
def _tex_snake():
    h, w = 512, 128
    n = L.fbm(h, w, 77, (16, 2), 4)
    v = np.linspace(0, 1, h)[:, None]
    u = np.linspace(0, 1, w)[None, :]
    band = np.sin((v * 34 + n * 2.5 + np.abs(u - 0.5) * 3) * math.tau) * 0.5 + 0.5
    band = band ** 3
    dark = L.hexrgb(0x1d4228); mid = L.hexrgb(0x3f7a44); light = L.hexrgb(0x8fb878)
    col = dark * (1 - band[..., None]) + mid * band[..., None]
    col = col * (1 - 0.25 * band[..., None]) + light * 0.25 * band[..., None]
    edge = np.clip((np.abs(u - 0.5) - 0.41) / 0.05, 0, 1)[..., None] * np.ones((h, 1, 1))
    col = col * (1 - edge) + L.hexrgb(0xd8c85a) * edge
    return L.save_png("snake_leaf", col, (h, w))


def plant():
    top = L.root("plant")
    terra = L.mat("terracotta", tex=L.tex_noise_color("terracotta", 0xc06a3c, 0x9a4e2c, seed=8, base=(8, 8), contrast=1.5), rough=0.9)
    L.lathe("pot", [(0, 0), (0.05, 0), (0.052, 0.004), (0.062, 0.09), (0.07, 0.092), (0.072, 0.12), (0.066, 0.122),
                    (0.064, 0.112), (0.058, 0.03), (0, 0.03)], 40, mats=[terra], parent=top, sharp_angle=40)
    L.lathe("saucer", [(0, 0), (0.07, 0), (0.078, 0.012), (0.074, 0.013), (0.066, 0.004), (0, 0.004)], 40, mats=[terra], parent=top)
    L.lathe("soil", [(0, 0.104), (0.062, 0.104), (0.0625, 0.108), (0, 0.11)], 24,
            mats=[L.mat("soil", 0x2a1c14, rough=1.0)], parent=top)
    leaf_m = L.mat("leaf", tex=_tex_snake(), rough=0.45, coat=0.3)
    rng = np.random.default_rng(5)
    blades = [(0.30, 0.05, 0.0, R(10), R(4)), (0.26, 0.046, 0.022, R(60), R(10)), (0.27, 0.048, 0.026, R(165), R(12)),
              (0.22, 0.044, 0.028, R(245), R(15)), (0.24, 0.046, 0.024, R(320), R(12)), (0.17, 0.04, 0.034, R(110), R(22)),
              (0.15, 0.038, 0.036, R(205), R(24)), (0.19, 0.042, 0.03, R(20), R(18)), (0.12, 0.034, 0.04, R(285), R(26))]
    for k, (h, w, rad, az, lean) in enumerate(blades):
        ny = 14
        verts, faces, uvs = [], [], []
        twist = rng.uniform(-0.6, 0.6)
        for j in range(ny + 1):
            t = j / ny
            width = w * (math.sin(math.pi * min(1.0, 0.15 + t * 0.95)) ** 0.7) * (1 - t ** 4) + 0.0008
            z = h * t
            bend = 0.04 * t * t
            tw = twist * t
            for s, cr in ((-1, 0.0), (0, 0.006), (1, 0.0)):
                x = s * width / 2
                y = -cr * (1 - t)  # V-fold, flattens to the tip
                xr = x * math.cos(tw) - y * math.sin(tw)
                yr = x * math.sin(tw) + y * math.cos(tw)
                verts.append((xr, yr + bend, z)); uvs.append(((s + 1) / 2, t))
        for j in range(ny):
            a = j * 3
            faces += [[a, a + 1, a + 4, a + 3], [a + 1, a + 2, a + 5, a + 4]]
        b = L.mesh_from_pydata(f"leaf_{k}", verts, faces, uvs, mats=[leaf_m], parent=top,
                               loc=(rad * math.cos(az), rad * math.sin(az), 0.1), rot=(lean, 0, az + R(90)))
        L.add_solidify(b, 0.0018, offset=0)
    return top


# ---------------------------------------------------------------------------------------------- bust
BUST_PROFILE = [(0, 0.02), (0.022, 0.02), (0.02, 0.03), (0.016, 0.06), (0.017, 0.09), (0.03, 0.125), (0.055, 0.155),
                (0.072, 0.18), (0.078, 0.198), (0.074, 0.212), (0.05, 0.225), (0.03, 0.235), (0.025, 0.25),
                (0.0245, 0.29), (0.022, 0.302), (0.012, 0.308), (0, 0.309)]
BSX, BSY = 1.35, 0.6


def _bust_r(z):
    pts = BUST_PROFILE
    for (r0, z0), (r1, z1) in zip(pts, pts[1:]):
        if z0 <= z <= z1 and z1 > z0:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return 0.0


def bust():
    top = L.root("bust")
    velvet = L.mat("bust_velvet", 0x141216, rough=0.95, sheen=1.0, sheen_tint=0x6a6070)
    gloss = L.mat("bust_base", 0x0e0c0c, rough=0.15, coat=1.0)
    plinth = L.box("plinth", (0.15, 0.1, 0.022), (0, 0, 0), base=True, mats=[gloss], parent=top, sharp_angle=30)
    L.add_bevel(plinth, 0.006, 3)
    b = L.lathe("form", BUST_PROFILE, 48, mats=[velvet], parent=top)
    b.data.transform(Matrix.Diagonal((BSX, BSY, 1, 1)))
    # necklace path on the surface: behind the neck high, dipping to a V on the chest
    pts = []
    N = 160
    for i in range(N):
        phi = math.tau * i / N  # 0 = front
        f = ((1 + math.cos(phi)) / 2) ** 2.2
        z = 0.218 - 0.052 * f
        r = _bust_r(z) + 0.0018
        pts.append(Vector((r * BSX * math.sin(phi), -r * BSY * math.cos(phi), z)))
    pts = resample(pts, 0.0052, closed=True)
    link = L.torus("link", 0.0028, 0.00075, 8, 5, ry=0.0016, mats=[L.M("gold")])
    centre = Vector((0, 0, 0.2))
    mats = link_matrices(pts, lambda p: (p - Vector((0, 0, p.z))).normalized(), closed=True)
    L.instance_copies("necklace", link, mats, parent=top)
    # pendant: bail + sapphire drop at the front
    front = min(pts, key=lambda p: p.y)
    bail = L.torus("bail", 0.0028, 0.0008, 16, 6, mats=[L.M("gold")], parent=top,
                   loc=(0, front.y - 0.001, front.z - 0.003), rot=(0, R(90), 0))
    gem = L.brilliant("pendant", 0.016, mats=[gem_mat("sapphire_bust", 0x1f48c8, 1.77, 0x1a3aa8, 60.0)], parent=top)
    g0 = Vector((0, front.y + 0.001, front.z - 0.0165))
    gem.location = g0
    gem.rotation_euler = (R(80), 0, 0)
    gird = g0 + 0.0069 * Vector((0, -math.sin(R(80)), math.cos(R(80))))
    L.lathe("collet", [(0.0082, -0.0014), (0.0087, 0.0), (0.0082, 0.0016), (0.0077, 0.0016), (0.0077, -0.0014)], 24,
            loc=gird, rot=(R(80), 0, 0), mats=[L.M("gold")], parent=top)
    return top


PROPS = {
    "ringbox_red": dict(build=ringbox_red, order=13, nodes=["lid_hinge", "ring"], notes="Burgundy velvet ring box, open, gold solitaire inside."),
    "ringbox_blue": dict(build=ringbox_blue, order=14, nodes=["lid_hinge", "ring"], notes="Navy velvet ring box, open."),
    "plant": dict(build=plant, order=15, notes="Snake plant in a terracotta pot with saucer."),
    "bust": dict(build=bust, order=16, nodes=["necklace", "pendant"], notes="Black velvet necklace bust, gold cable chain, sapphire pendant."),
}
