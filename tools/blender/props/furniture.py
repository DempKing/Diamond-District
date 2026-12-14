"""Bigger shop props: banker's lamp, CRT computer, LED clock, safe, radio."""
import math

import bmesh
from mathutils import Matrix

from . import _lib as L

R = math.radians


def _scale_mesh(ob, sx, sy, sz=1.0):
    ob.data.transform(Matrix.Diagonal((sx, sy, sz, 1)))
    ob.data.update()
    return ob


def _frustum(name, w0, h0, w1, h1, depth, **kw):
    """Box tapering along +Y from a front rect (w0 x h0, centred at y=0) to a back rect (w1 x h1 at y=depth).
    Both rects are vertically centred on z=0."""
    v = []
    for y, w, h in ((0, w0, h0), (depth, w1, h1)):
        v += [(-w / 2, y, -h / 2), (w / 2, y, -h / 2), (w / 2, y, h / 2), (-w / 2, y, h / 2)]
    f = [[0, 1, 2, 3][::-1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]
    ob = L.mesh_from_pydata(name, v, f, **kw)
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
    return ob


def lamp():
    top = L.root("lamp")
    zs = 0.355  # shade axis height (classic banker's lamps are ~40-45 cm tall)
    dz = zs - 0.268
    brass = L.M("brass")
    green = L.mat("shade_green", 0x0f5a34, rough=0.08, coat=1.0, coat_rough=0.03, specular=0.6)
    opal = L.mat("shade_opal", 0xf3ead2, rough=0.4, emission=0xffe6b8, emission_strength=0.6)
    # base: stepped oval
    base = L.lathe("base", [(0, 0), (0.1, 0), (0.104, 0.004), (0.104, 0.012), (0.096, 0.016), (0.07, 0.024),
                            (0.062, 0.03), (0.03, 0.034), (0, 0.034)], 48, mats=[brass], parent=top)
    _scale_mesh(base, 1.25, 0.75)
    # stem + collar knobs
    L.lathe("stem", [(0, 0.03), (0.016, 0.03), (0.013, 0.04), (0.0065, 0.05), (0.0065, 0.27 + dz), (0.009, 0.275 + dz),
                     (0.009, 0.285 + dz), (0, 0.29 + dz)], 24, loc=(0, 0.03, 0), mats=[brass], parent=top)
    # yoke: arm forward from the stem top to the shade, plus a curved harp under the shade
    L.cyl("arm", 0.0055, 0.045, (0, 0.03, zs + 0.015), rot=(R(90), 0, 0), segs=16, mats=[brass], parent=top)
    # shade: elliptical half-cylinder shell, opening down, tilted forward
    Ls, ry, rz = 0.27, 0.085, 0.072
    nx, na = 12, 28
    verts, faces = [], []
    for i in range(nx + 1):
        x = -Ls / 2 + Ls * i / nx
        for j in range(na + 1):
            a = math.pi * j / na
            verts.append((x, -ry * math.cos(a), rz * math.sin(a)))
    for i in range(nx):
        for j in range(na):
            a = i * (na + 1) + j; b = a + na + 1
            faces.append([a, b, b + 1, a + 1])
    for side in (0, nx):  # flat end caps as fans
        c = len(verts); verts.append((-Ls / 2 + Ls * side / nx, 0, 0))
        for j in range(na):
            a = side * (na + 1) + j
            faces.append([c, a, a + 1] if side == 0 else [c, a + 1, a])
    shade = L.mesh_from_pydata("shade", verts, faces, mats=[green, opal], parent=top,
                               loc=(0, -0.012, zs), rot=(R(-12), 0, 0), sharp_angle=50)
    bm = bmesh.new(); bm.from_mesh(shade.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(shade.data); bm.free()
    L.add_solidify(shade, 0.0035, offset=-1, mat_offset=1)
    m = shade.modifiers.new("bevel", "BEVEL"); m.width = 0.0012; m.segments = 2; m.limit_method = "ANGLE"; m.angle_limit = R(40)
    # brass end trims
    remap = Matrix(((0, 0, 1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    for x in (-Ls / 2 - 0.001, Ls / 2 + 0.001):
        t = L.torus("trim", ry, 0.0038, 28, 8, ry=rz, arc=math.pi, loc=(x, -0.012, zs), rot=(R(-12), 0, 0),
                    mats=[brass], parent=top)
        t.data.transform(remap)
    # bulb under the shade
    bulb = L.lathe("bulb", [(0, -0.05), (0.012, -0.046), (0.02, -0.034), (0.019, -0.018), (0.011, -0.006), (0.009, 0), (0, 0)],
                   20, loc=(0, -0.012, zs), rot=(R(90), 0, R(90)), mats=[L.M("emit_bulb")], parent=top)
    bulb.rotation_euler = (0, R(90), 0)
    bulb.location = (0.06, -0.012, zs - 0.006)
    L.cyl("socket", 0.011, 0.03, (0.07, -0.012, zs - 0.006), rot=(0, R(90), 0), segs=16, mats=[brass], parent=top)
    # pull chain with a bead pull
    for k in range(9):
        L.lathe("bead", [(0, -0.0018), (0.0013, -0.0012), (0.0018, 0), (0.0013, 0.0012), (0, 0.0018)], 8,
                loc=(0.07, -0.06, zs - 0.013 - k * 0.0055), mats=[brass], parent=top)
    L.lathe("pull", [(0, 0), (0.004, 0.003), (0.0045, 0.01), (0.002, 0.016), (0, 0.017)], 12,
            loc=(0.07, -0.06, zs - 0.08), mats=[brass], parent=top)
    # felt pad under the base
    felt = L.lathe("felt", [(0, -0.0001), (0.098, -0.0001), (0.098, 0.0006), (0, 0.0006)], 32, mats=[L.M("felt_green")], parent=top)
    _scale_mesh(felt, 1.25, 0.75)
    return top


def crt():
    top = L.root("crt")
    beige = L.M("beige_plastic"); beige2 = L.M("beige_dark"); dark = L.M("black_plastic")
    # desktop case
    case = L.box("case", (0.5, 0.42, 0.09), (0, 0.04, 0), base=True, mats=[beige], parent=top, sharp_angle=30)
    L.add_bevel(case, 0.01, 3)
    for k, x in enumerate((-0.13, 0.04)):
        L.box(f"drive_{k}", (0.15, 0.004, 0.022), (x, -0.171, 0.042), base=True, mats=[beige2], parent=top)
        L.box(f"slot_{k}", (0.1, 0.006, 0.004), (x, -0.172, 0.051), base=True, mats=[dark], parent=top)
    L.box("badge", (0.05, 0.004, 0.012), (0.19, -0.171, 0.06), base=True, mats=[L.M("brass_old")], parent=top)
    L.cyl("power_led", 0.003, 0.004, (0.19, -0.171, 0.035), rot=(R(90), 0, 0), segs=12,
          mats=[L.mat("led_green", 0x40ff80, emission=0x40ff80, emission_strength=3.0)], parent=top)
    L.box("power_btn", (0.028, 0.008, 0.018), (0.225, -0.172, 0.026), base=True, mats=[beige2], parent=top)
    # swivel base
    sw = L.lathe("swivel", [(0, 0.09), (0.11, 0.09), (0.105, 0.1), (0.07, 0.108), (0.06, 0.115), (0, 0.115)], 32,
            loc=(0, 0.05, 0), mats=[beige2], parent=top)
    _scale_mesh(sw, 1.0, 0.8)
    # monitor: front bezel + tapering tube housing
    mz = 0.115 + 0.175  # centre height of the monitor
    bez = L.box("bezel", (0.42, 0.07, 0.35), (0, -0.075, mz), mats=[beige], parent=top, sharp_angle=30)
    L.add_bevel(bez, 0.018, 4)
    back = _frustum("housing", 0.38, 0.31, 0.24, 0.2, 0.26, loc=(0, -0.045, mz), mats=[beige], parent=top, sharp_angle=30)
    L.add_bevel(back, 0.02, 3)
    # vents on the housing top
    for k in range(6):
        L.box("vent", (0.16, 0.008, 0.003), (0, 0.04 + k * 0.022, mz + 0.147 - k * 0.0175), base=True,
              rot=(R(-23), 0, 0), mats=[beige2], parent=top)
    # recessed dark surround + slightly bulging glass 'screen'
    sur = L.box("surround", (0.34, 0.01, 0.265), (0, -0.111, mz + 0.012), mats=[L.mat("surround", 0x2a2824, rough=0.6)], parent=top)
    L.add_bevel(sur, 0.012, 3)
    W, H, nx, ny = 0.3, 0.225, 10, 8
    v, f, uv = [], [], []
    for j in range(ny + 1):
        for i in range(nx + 1):
            u, t = i / nx, j / ny
            x, z = (u - 0.5) * W, (t - 0.5) * H
            bulge = 0.006 * (1 - (2 * u - 1) ** 2) * (1 - (2 * t - 1) ** 2)
            v.append((x, -bulge, z)); uv.append((u, t))
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            f.append([a, a + 1, a + nx + 2, a + nx + 1])
    L.mesh_from_pydata("screen", v, f, uv, loc=(0, -0.1175, mz + 0.012), mats=[L.M("screen_dark")], parent=top)
    # little knobs under the screen
    for k, x in enumerate((0.11, 0.14)):
        L.cyl(f"knob_{k}", 0.006, 0.006, (x, -0.108, mz - 0.148), rot=(R(90), 0, 0), segs=12, mats=[beige2], parent=top)
    L.box("logo", (0.06, 0.004, 0.012), (-0.12, -0.111, mz - 0.15), base=True, mats=[L.M("brass_old")], parent=top)
    # keyboard in front of the case
    kb = L.root("keyboard"); kb.parent = top; kb.location = (0.0, -0.27, 0)
    slab = _frustum("kb_body", 0.46, 0.022, 0.46, 0.034, 0.17, loc=(0, -0.085, 0.014), mats=[beige], parent=kb)
    L.add_bevel(slab, 0.006, 2)
    key = L.box("key", (0.0165, 0.0165, 0.01), mats=[beige2])
    L.add_bevel(key, 0.002, 1, weighted=False)
    mats = []
    for r in range(5):
        y = -0.06 + r * 0.022
        z = 0.022 + r * 0.0028
        n = 14 if r < 4 else 1
        for c in range(n):
            x = -0.165 + c * 0.0205 + (r % 2) * 0.006
            if r == 4:
                mats.append(L.rot_matrix(loc=(0.0, y - 0.044 - 0.022 * 0, z - 0.011)) @ Matrix.Diagonal((7, 1, 1, 1)))
            else:
                mats.append(L.rot_matrix(rx=R(-7), loc=(x, y, z)))
    # numpad block
    for r in range(4):
        for c in range(3):
            mats.append(L.rot_matrix(rx=R(-7), loc=(0.15 + c * 0.0205, -0.06 + r * 0.022, 0.022 + r * 0.0028)))
    keys = L.instance_copies("keys", key, mats, parent=kb)
    for p in keys.data.polygons:
        p.use_smooth = True
    return top


def clock():
    top = L.root("clock")
    body = L.mat("clock_body", 0x1d1b1a, rough=0.3, coat=0.5)
    b = L.box("body", (0.34, 0.08, 0.14), (0, 0, 0.004), base=True, mats=[body], parent=top, sharp_angle=30)
    L.add_bevel(b, 0.014, 3)
    # recessed smoked-acrylic window with the 'display' plane just behind its surface
    fr = L.box("frame", (0.31, 0.006, 0.112), (0, -0.04, 0.074), mats=[L.mat("clock_frame", 0x0c0b0b, rough=0.2)], parent=top)
    L.add_bevel(fr, 0.003, 2)
    L.plane("display", 0.296, 0.1, (0, -0.0436, 0.074), rot=(R(90), 0, 0), mats=[L.M("screen_dark")], parent=top)
    for k, x in enumerate((-0.12, -0.09, 0.12)):
        L.box(f"button_{k}", (0.018, 0.014, 0.006), (x, 0.012, 0.144), base=True,
              mats=[L.mat("clock_btn", 0x4a4644, rough=0.4)], parent=top)
    for x in (-0.13, 0.13):
        L.cyl("foot", 0.012, 0.005, (x, 0, 0), segs=16, mats=[L.M("rubber")], parent=top)
    L.cyl("cord", 0.0025, 0.08, (0.14, 0.035, 0.02), rot=(R(-90), 0, 0), segs=8, mats=[L.M("black_plastic")], parent=top)
    return top


def safe():
    top = L.root("safe")
    paint = L.mat("safe_paint", 0x23382c, rough=0.32, metal=0.25, coat=0.7, coat_rough=0.15)
    paint_dk = L.mat("safe_paint_dk", 0x1a2a21, rough=0.35, metal=0.25, coat=0.5)
    W, H, D = 0.27, 0.27, 0.24
    body = L.box("body", (W, D, H), (0, 0, 0.012), base=True, mats=[paint], parent=top, sharp_angle=30)
    L.add_bevel(body, 0.014, 3)
    door = L.box("door", (W - 0.04, 0.02, H - 0.04), (0, -D / 2 - 0.004, 0.012 + 0.02), base=True,
                 mats=[paint_dk], parent=top, sharp_angle=30)
    L.add_bevel(door, 0.008, 3)
    # gold pin-stripe frame on the door
    for (sx, sz, x, z) in ((0.19, 0.003, 0, 0.21), (0.19, 0.003, 0, 0.064), (0.003, 0.149, -0.095, 0.0625), (0.003, 0.149, 0.095, 0.0625)):
        L.box("stripe", (sx, 0.001, sz), (x, -D / 2 - 0.0145, z), base=True, mats=[L.M("gold_old")], parent=top)
    # combination dial: knurled knob + chrome ring + index mark
    dz = 0.165
    L.lathe("dial_ring", [(0, 0), (0.034, 0), (0.036, 0.003), (0.034, 0.006), (0, 0.006)], 40,
            loc=(0, -D / 2 - 0.014, dz), rot=(R(90), 0, 0), mats=[L.M("chrome")], parent=top)
    L.lathe("dial", [(0, 0.004), (0.026, 0.004), (0.027, 0.012), (0.024, 0.02), (0.012, 0.022), (0.011, 0.028), (0, 0.029)], 32,
            loc=(0, -D / 2 - 0.014, dz), rot=(R(90), 0, 0), mats=[L.M("black_plastic")], parent=top)
    L.box("dial_mark", (0.003, 0.004, 0.008), (0, -D / 2 - 0.015, dz + 0.036), base=True, mats=[L.M("gold")], parent=top)
    # 3-spoke handle
    hz = 0.105
    L.lathe("hub", [(0, 0), (0.014, 0), (0.014, 0.012), (0.009, 0.02), (0, 0.02)], 20,
            loc=(0, -D / 2 - 0.014, hz), rot=(R(90), 0, 0), mats=[L.M("chrome")], parent=top)
    for k in range(3):
        a = R(90 + 120 * k)
        sp = L.lathe("spoke", [(0, 0), (0.004, 0), (0.0035, 0.04), (0.007, 0.042), (0.0075, 0.05), (0.004, 0.055), (0, 0.056)],
                     12, loc=(0, -D / 2 - 0.03, hz), rot=(0, a, 0), mats=[L.M("chrome")], parent=top)
        sp.rotation_mode = "XYZ"; sp.rotation_euler = (0, a, 0)
    # hinges on the left
    for z in (0.06, 0.2):
        L.cyl("hinge", 0.007, 0.04, (-W / 2 + 0.008, -D / 2 - 0.006, z), segs=16, mats=[L.M("chrome")], parent=top)
    # brass maker plate above the dial
    L.box("plate", (0.08, 0.002, 0.018), (0, -D / 2 - 0.0146, 0.224), base=True, mats=[L.M("brass")], parent=top)
    for x in (-0.11, 0.11):
        for y in (-0.095, 0.095):
            L.lathe("foot", [(0, 0), (0.012, 0), (0.014, 0.006), (0.012, 0.012), (0, 0.012)], 16, loc=(x, y, 0),
                    mats=[L.M("black_plastic")], parent=top)
    return top


def radio():
    top = L.root("radio")
    wc, wr = L.tex_wood("wood_radio", 0xa8683a, 0x5a2e14, seed=33, rings=26)
    wood = L.mat("radio_wood", tex=wc, rough_tex=wr, coat=0.8, coat_rough=0.08)
    W, D, H = 0.34, 0.13, 0.2
    # cabinet with an arched top (profile in XZ, extruded along Y)
    prof = [(-W / 2, 0)]
    prof += [(W / 2, 0)]
    for k in range(13):
        a = R(0 + 180 * k / 12)
        x = (W / 2) * math.cos(a)
        z = H - 0.055 + 0.055 * math.sin(a) ** 0.6 if 0 < k < 12 else H - 0.055
        prof.append((x, z))
    prof = [(-W / 2, 0), (W / 2, 0)] + [((W / 2) * math.cos(R(180 * k / 12)), H - 0.06 + 0.06 * math.sin(R(180 * k / 12))) for k in range(13)]
    cab = L.extrude_profile("cabinet", prof[:2] + prof[2:], D, axis="Y", mats=[wood], parent=top, sharp_angle=40)
    L.box_uv(cab, 2.5); L.add_bevel(cab, 0.008, 3)
    # front: grille cloth panel (left), dial window (right), knobs
    cloth = L.tex_weave("grille_cloth", 0xb89464, 0x4a3420)
    grille = L.box("grille", (0.15, 0.004, 0.12), (-0.075, -D / 2 - 0.001, 0.03), base=True,
                   mats=[L.mat("grille", tex=cloth, rough=0.95, uv_scale=(1, 1))], parent=top)
    L.add_bevel(grille, 0.002, 1)
    for k in range(4):
        L.box("grille_bar", (0.004, 0.006, 0.12), (-0.13 + k * 0.037, -D / 2 - 0.003, 0.03), base=True, mats=[L.M("bakelite_brown")], parent=top)
    win = L.box("dial_frame", (0.13, 0.006, 0.06), (0.085, -D / 2 - 0.001, 0.095), base=True, mats=[L.M("brass_old")], parent=top)
    L.add_bevel(win, 0.003, 2)
    L.plane("dial", 0.118, 0.048, (0.085, -D / 2 - 0.0045, 0.125), rot=(R(90), 0, 0),
            mats=[L.mat("dial_glow", 0xf4d58a, rough=0.3, emission=0xffb84a, emission_strength=1.2)], parent=top)
    L.box("needle", (0.002, 0.001, 0.04), (0.07, -D / 2 - 0.0052, 0.105), base=True, mats=[L.mat("needle", 0xa8221a)], parent=top)
    for k, x in enumerate((0.05, 0.12)):
        L.lathe(f"knob_{k}", [(0, 0), (0.017, 0), (0.0175, 0.004), (0.016, 0.014), (0.012, 0.018), (0, 0.019)], 24,
                loc=(x, -D / 2, 0.045), rot=(R(90), 0, 0), mats=[L.M("bakelite")], parent=top)
    # base plinth strip and feet
    pl = L.box("plinth", (W + 0.01, D + 0.01, 0.014), (0, 0, 0), base=True, mats=[L.M("bakelite_brown")], parent=top)
    L.add_bevel(pl, 0.004, 2)
    # telescopic antenna
    L.cyl("antenna_base", 0.006, 0.012, (0.13, 0.04, H - 0.01), segs=12, mats=[L.M("chrome")], parent=top)
    for k, (r, ln) in enumerate(((0.0032, 0.085), (0.0024, 0.085), (0.0016, 0.08))):
        z0 = H + k * 0.13
        a = L.cyl(f"antenna_{k}", r, ln, (0.13 + math.sin(R(-28)) * -0.13 * k, 0.04, z0), segs=8, mats=[L.M("chrome")], parent=top)
    # simpler: one leaning rod made of three segments sharing a pivot
    for ob in [o for o in top.children if o.name.startswith("antenna_") and o.name != "antenna_base"]:
        k = int(ob.name.split("_")[1][0])
        ob.location = (0.13 + math.sin(R(45)) * 0.08 * k, 0.04, H + math.cos(R(45)) * 0.08 * k)
        ob.rotation_euler = (0, R(45), 0)  # leans clear of the shelf above it in the shop
    return top


PROPS = {
    "lamp": dict(build=lamp, order=4, nodes=["bulb", "shade"],
                 notes="Brass banker's lamp, green cased-glass shade (opal inside), 'bulb' emissive under the shade."),
    "crt": dict(build=crt, order=5, nodes=["screen", "keyboard"],
                notes="Beige desktop + CRT monitor; 'screen' is a slightly bulged plane (UV 0..1, canvas 320x240); 'keyboard' sub-node."),
    "clock": dict(build=clock, order=6, nodes=["display"],
                  notes="LED clock; 'display' plane 0.296x0.1 behind the smoked frame (canvas 256x96)."),
    "safe": dict(build=safe, order=7, nodes=["door", "dial"],
                 notes="Small enamel-green safe with chrome dial and 3-spoke handle."),
    "radio": dict(build=radio, order=12, nodes=["dial"],
                  notes="1940s walnut tabletop radio, emissive 'dial' window, telescopic antenna."),
}
