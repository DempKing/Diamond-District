"""Bench tools the player clicks: scale, acid kit, loupe, hot-sheet clipboard, notepad stand."""
import math

from . import _lib as L

R = math.radians


def scale():
    top = L.root("scale")
    body = L.mat("scale_body", 0x3b4048, rough=0.38, coat=0.4)
    panel = L.mat("scale_panel", 0x121314, rough=0.25)
    pan_m = L.mat("pan_steel", 0xc9ced3, metal=1, rough=0.3)
    # side profile (y, z): flat top at the back, sloped control panel at the front
    prof = [(0.12, 0.006), (0.12, 0.052), (-0.035, 0.052), (-0.12, 0.022), (-0.12, 0.006)]
    b = L.extrude_profile("body", prof, 0.30, mats=[body], parent=top, sharp_angle=30)
    L.add_bevel(b, 0.008, 3)
    # black slope panel inset
    ang = math.atan2(0.030, 0.085)
    mid_y, mid_z = (-0.035 - 0.12) / 2, (0.052 + 0.022) / 2
    nrm = (-math.sin(ang), math.cos(ang))  # (y, z) outward normal of the slope
    def on_slope(off, dy=0.0):
        # dy measured along the slope (positive = toward the back/top)
        return (mid_y + nrm[0] * off + math.cos(ang) * dy, mid_z + nrm[1] * off + math.sin(ang) * dy)
    y, z = on_slope(0.0012)
    p = L.box("panel", (0.27, 0.074, 0.003), (0, y, z), rot=(ang, 0, 0), mats=[panel], parent=top, sharp_angle=30)
    L.add_bevel(p, 0.0012, 2)
    y, z = on_slope(0.0036, 0.004)
    L.plane("screen", 0.118, 0.038, (-0.045, y, z), rot=(ang, 0, 0), mats=[L.M("screen_dark")], parent=top)
    # bezel ring around the screen
    y, z = on_slope(0.0022, 0.004)
    bz = L.box("bezel", (0.128, 0.046, 0.0016), (-0.045, y, z), rot=(ang, 0, 0), mats=[L.mat("bezel", 0x26292d, rough=0.3)], parent=top)
    L.add_bevel(bz, 0.0007, 1)
    for i, (x, col) in enumerate(((0.055, 0xb8432e), (0.085, 0x9aa3ab), (0.115, 0x9aa3ab))):
        y, z = on_slope(0.0035, 0.004)
        k = L.cyl(f"button_{i}", 0.0085, 0.004, (x, y, z), rot=(ang, 0, 0), segs=20,
                  mats=[L.mat(f"btn{i}", col, rough=0.35)], parent=top, bevel=0.0015)
    # weighing pan: post + dished round platter with a lip
    L.cyl("post", 0.018, 0.008, (0, 0.04, 0.051), mats=[pan_m], parent=top, segs=24)
    pan = L.lathe("pan", [(0, 0.059), (0.07, 0.0595), (0.084, 0.061), (0.088, 0.066), (0.0905, 0.0665),
                          (0.091, 0.0645), (0.089, 0.059), (0.03, 0.057), (0, 0.057)], 64,
                  loc=(0, 0.04, 0), mats=[pan_m], parent=top)
    # rubber feet
    for x in (-0.13, 0.13):
        for yy in (-0.1, 0.1):
            L.cyl("foot", 0.012, 0.007, (x, yy, 0), mats=[L.M("rubber")], parent=top, segs=16)
    # spirit level bubble at back-right
    L.cyl("level", 0.009, 0.003, (0.12, 0.095, 0.051), segs=20, mats=[L.mat("level_glass", 0x9fe0b8, rough=0.05)], parent=top, bevel=0.001)
    return top


def acid_kit():
    top = L.root("acid_kit")
    wc, wr = L.tex_wood("wood_walnut", 0x8a5a34, 0x4a2a16, seed=4)
    wood = L.mat("rack_wood", tex=wc, rough_tex=wr, coat=0.3)
    # rack: base board + top rail with holes (rail is a frame of boxes so bottles show through)
    base = L.box("rack_base", (0.32, 0.12, 0.022), (0, 0, 0), base=True, mats=[wood], parent=top)
    L.box_uv(base, 3); L.add_bevel(base, 0.004, 2)
    for x in (-0.155, 0.155):
        s = L.box("rack_side", (0.014, 0.1, 0.09), (x, 0.0, 0.022), base=True, mats=[wood], parent=top)
        L.box_uv(s, 3); L.add_bevel(s, 0.003, 2)
    rail = L.box("rack_rail", (0.324, 0.06, 0.014), (0, 0.0, 0.10), base=True, mats=[wood], parent=top)
    L.box_uv(rail, 3); L.add_bevel(rail, 0.003, 2)
    # brass label plate
    L.box("plate", (0.08, 0.002, 0.016), (0, -0.0605, 0.004), base=True, mats=[L.M("brass")], parent=top)
    glass = L.mat("bottle_glass", 0x8a4a1a, rough=0.06, ior=1.5, transmission=0.85, volume_color=0x7a3a10, volume_density=12.0)
    cap = L.M("bakelite")
    labels = [0xf2d36a, 0xe9e2d0, 0xd8a24a, 0xc84a3a]  # 10K, 14K, 18K, silver ... colour-coded caps/labels
    xs = [-0.105, -0.035, 0.035, 0.105]
    for i, x in enumerate(xs):
        # boston-round dropper bottle, 30 ml-ish (scaled a bit up for readability)
        prof = [(0, 0), (0.021, 0), (0.0235, 0.003), (0.0235, 0.064), (0.021, 0.074), (0.012, 0.082),
                (0.0105, 0.086), (0.0105, 0.089), (0, 0.089)]
        b = L.lathe(f"bottle_{i}", prof, 32, loc=(x, 0, 0.022), mats=[glass], parent=top)
        # liquid inside (opaque-ish colour so the bottle reads even without transmission)
        L.lathe(f"liquid_{i}", [(0, 0.002), (0.021, 0.002), (0.021, 0.05), (0, 0.05)], 24, loc=(x, 0, 0.022),
                mats=[L.mat(f"acid{i}", [0xd8b23a, 0x9ab0a8, 0xc0782a, 0xb84a3a][i], rough=0.1, alpha=1.0)], parent=top)
        # paper label wrapping the front
        L.lathe(f"label_{i}", [(0.0238, 0.018), (0.0238, 0.05)], 32, arc=math.radians(200), start=math.radians(-190),
                loc=(x, 0, 0.022), mats=[L.mat(f"label{i}", labels[i], rough=0.85)], parent=top)
        # ribbed bakelite dropper collar + rubber bulb
        L.lathe(f"cap_{i}", [(0, 0.086), (0.0135, 0.086), (0.014, 0.088), (0.014, 0.106), (0.0125, 0.109), (0.006, 0.11), (0, 0.11)],
                24, loc=(x, 0, 0.022), mats=[cap], parent=top)
        L.lathe(f"bulb_{i}", [(0, 0.109), (0.0085, 0.109), (0.0095, 0.118), (0.009, 0.128), (0.0065, 0.136), (0, 0.139)],
                20, loc=(x, 0, 0.022), mats=[L.M("rubber") if i % 2 else L.mat("bulb_red", 0x7a1e18, rough=0.6)], parent=top)
    # touchstone slab leaning at the back
    ts = L.box("touchstone", (0.07, 0.01, 0.05), (0.0, 0.05, 0.022), base=True, rot=(R(-8), 0, 0),
               mats=[L.mat("slate", 0x1a1a1c, rough=0.7)], parent=top)
    L.add_bevel(ts, 0.002, 2)
    return top


def loupe():
    """Jeweler's hand magnifier lying flat: brass rim, glass lens, turned wood handle."""
    top = L.root("loupe")
    wc, wr = L.tex_wood("wood_rose", 0x6a2e22, 0x30120c, seed=9, rings=30)
    handle_m = L.mat("handle_wood", tex=wc, rough_tex=wr, coat=0.7, coat_rough=0.1)
    rim_m = L.M("brass")
    Rr, t = 0.058, 0.008
    zc = t + 0.001
    rim = L.torus("rim", Rr, t, 64, 16, profile_scale=(0.8, 1.15), loc=(0, 0, zc), mats=[rim_m], parent=top)
    lens = L.lathe("lens", [(0, zc - 0.006), (Rr * 0.6, zc - 0.0045), (Rr - 0.002, zc - 0.0015), (Rr - 0.002, zc + 0.0015),
                            (Rr * 0.6, zc + 0.0045), (0, zc + 0.006)], 48, mats=[L.M("lens")], parent=top)
    # handle along +X; ferrule + turned grip with beads
    hp = [(0, 0), (0.007, 0), (0.0075, 0.01), (0.0105, 0.012), (0.0105, 0.018), (0.009, 0.02),
          (0.0115, 0.05), (0.0128, 0.09), (0.0122, 0.115), (0.0135, 0.12), (0.0135, 0.126), (0.011, 0.132), (0.005, 0.136), (0, 0.137)]
    h = L.lathe("handle", hp, 24, loc=(Rr + 0.004, 0, zc), rot=(0, R(90), 0), mats=[handle_m], parent=top)
    L.lathe("ferrule", [(0, -0.001), (0.0085, -0.001), (0.0095, 0.004), (0.0112, 0.006), (0.0112, 0.019), (0.0085, 0.021), (0, 0.021)],
            24, loc=(Rr + 0.004, 0, zc), rot=(0, R(90), 0), mats=[rim_m], parent=top)
    L.lathe("end_cap", [(0, 0), (0.0136, 0), (0.0136, 0.004), (0.009, 0.007), (0, 0.008)], 24,
            loc=(Rr + 0.004 + 0.124, 0, zc), rot=(0, R(90), 0), mats=[rim_m], parent=top)
    return top


def clipboard():
    """Hot-sheet clipboard. 'paper' plane takes the CanvasTexture (UV 0..1, top of image at +Z)."""
    top = L.root("clipboard")
    hb = L.tex_noise_color("hardboard", 0xb07a44, 0x8a5a30, seed=12, base=(20, 3), contrast=1.6)
    board_m = L.mat("hardboard", tex=hb, rough=0.6, coat=0.2)
    # stands upright, front toward -Y, base at z=0
    W, H, T = 0.24, 0.32, 0.006
    b = L.box("board", (W, T, H), (0, 0, 0), base=True, mats=[board_m], parent=top)
    L.box_uv(b, 3); L.add_bevel(b, 0.004, 2)
    L.plane("paper", 0.205, 0.27, (0, -T / 2 - 0.0012, 0.142), rot=(R(90), 0, 0), mats=[L.M("paper")], parent=top)
    # second sheet edge peeking out under the top one
    L.box("sheet2", (0.205, 0.0006, 0.27), (0.004, -T / 2 - 0.0005, 0.005), base=True, rot=(0, R(-1.2), 0),
          mats=[L.mat("paper2", 0xe9dcc0, rough=0.9)], parent=top)
    # lever clip: base plate + rolled lever
    clip = L.M("steel")
    cp = L.box("clip_plate", (0.1, 0.004, 0.035), (0, -T / 2 - 0.002, H - 0.045), base=True, mats=[clip], parent=top)
    L.add_bevel(cp, 0.0015, 2)
    lev = L.box("clip_lever", (0.085, 0.006, 0.028), (0, -T / 2 - 0.006, H - 0.032), base=True, rot=(R(12), 0, 0), mats=[clip], parent=top)
    L.add_bevel(lev, 0.0025, 3)
    L.cyl("clip_roll", 0.004, 0.09, (-0.045, -T / 2 - 0.004, H - 0.016), rot=(0, R(90), 0), segs=16, mats=[clip], parent=top)
    L.box("hang_hole", (0.02, T + 0.002, 0.008), (0, 0, H - 0.008), base=True, mats=[L.M("black_plastic")], parent=top)
    return top


def notepad():
    """Appraisal notepad on a tilted wooden lectern stand. 'paper' plane takes the CanvasTexture."""
    top = L.root("notepad")
    wc, wr = L.tex_wood("wood_oak", 0xb0784a, 0x6a4024, seed=21, rings=16)
    wood = L.mat("stand_wood", tex=wc, rough_tex=wr, coat=0.35)
    tilt = 0.6  # radians back from vertical (matches the old procedural board)
    W, H, T = 0.40, 0.47, 0.016
    # board: rotate about X so the face looks up/toward the player (-Y)
    import mathutils
    rot = (-tilt, 0, 0)
    # bottom edge sits on a lip at y=-0.06, z=0.02
    by, bz = -0.13, 0.014
    up = (math.sin(tilt), math.cos(tilt))  # direction along the board (y, z)
    cy, cz = by + up[0] * H / 2, bz + up[1] * H / 2
    b = L.box("board", (W, T, H), (cy * 0 + 0, cy, cz), rot=rot, mats=[wood], parent=top)
    L.box_uv(b, 2.5); L.add_bevel(b, 0.004, 2)
    # board surface normal (y, z) = (-cos(tilt), sin(tilt)) ... front face is at -T/2 along local -Y
    n = (-math.cos(tilt), math.sin(tilt))
    off = T / 2 + 0.0012
    py, pz = cy + n[0] * off + up[0] * -0.003, cz + n[1] * off + up[1] * -0.003
    L.plane("paper", 0.36, 0.45, (0, py, pz), rot=(R(90) - tilt, 0, 0), mats=[L.M("paper")], parent=top)
    # pad backing (cardboard) slightly larger than the paper
    off2 = T / 2 + 0.0006
    L.plane("pad_back", 0.37, 0.465, (0, cy + n[0] * off2 + up[0] * -0.002, cz + n[1] * off2 + up[1] * -0.002),
            rot=(R(90) - tilt, 0, 0), mats=[L.mat("cardboard", 0x6a5a48, rough=0.9)], parent=top)
    # binding strip at the top of the pad
    tyy, tzz = cy + n[0] * (T / 2 + 0.003) + up[0] * 0.222, cz + n[1] * (T / 2 + 0.003) + up[1] * 0.222
    s = L.box("binding", (0.372, 0.006, 0.022), (0, tyy, tzz), rot=rot, mats=[L.mat("binding", 0x7a2a22, rough=0.5)], parent=top)
    L.add_bevel(s, 0.002, 2)
    # front lip / ledge
    lip = L.box("lip", (W + 0.02, 0.05, 0.022), (0, by - 0.012, 0), base=True, mats=[wood], parent=top)
    L.box_uv(lip, 2.5); L.add_bevel(lip, 0.004, 2)
    # back strut: from the back of the board (60% up) down to the bench behind it
    back = (math.cos(tilt), -math.sin(tilt))
    Py = by + up[0] * H * 0.6 + back[0] * T / 2
    Pz = bz + up[1] * H * 0.6 + back[1] * T / 2
    Fy, Fz = Py + 0.07, 0.0
    ln = math.hypot(Py - Fy, Pz - Fz)
    st = L.box("strut", (0.05, 0.014, ln), (0, (Py + Fy) / 2, (Pz + Fz) / 2), rot=(math.asin((Fy - Py) / ln), 0, 0),
               mats=[wood], parent=top)
    L.box_uv(st, 2.5); L.add_bevel(st, 0.003, 2)
    # pencil resting on the ledge
    L.cyl("pencil", 0.0045, 0.17, (-0.1, by - 0.024, 0.0265), rot=(0, R(90), R(3)), segs=6,
          mats=[L.mat("pencil", 0xe8b02a, rough=0.5)], parent=top)
    L.lathe("pencil_tip", [(0, 0), (0.0045, 0), (0, 0.016)], 12, loc=(0.07, by - 0.0231, 0.0265 + 0.0089), rot=(0, R(90), R(3)),
            mats=[L.mat("pencil_wood", 0xe0c08a, rough=0.8)], parent=top)
    return top


PROPS = {
    "scale": dict(build=scale, order=1, nodes=["screen", "pan"],
                  notes="Jeweler's bench scale. 'screen' = LCD plane on the sloped front panel (UV 0..1, canvas 200x64)."),
    "acid_kit": dict(build=acid_kit, order=2, nodes=["bottle_0..3"],
                     notes="Walnut rack, 4 amber dropper bottles (transmission+volume), touchstone."),
    "loupe": dict(build=loupe, order=3, nodes=["lens", "rim", "handle"],
                  notes="Hand magnifier lying flat; lens centred on origin XZ, handle toward +X."),
    "clipboard": dict(build=clipboard, order=10, nodes=["paper"],
                      notes="Upright clipboard, base at origin; 'paper' plane 0.205x0.27 for the hot-sheet canvas (256x320)."),
    "notepad": dict(build=notepad, order=11, nodes=["paper"],
                    notes="Tilted lectern stand (0.6 rad); 'paper' plane 0.36x0.45 for the appraisal canvas (512x640)."),
}
