"""Everything below the chin: neck, shoulders, clothes, arms, hands and the things people hold."""
import numpy as np
from sdf import *
from face import rgb, merge

BUILD = {'slim': (1.05, 0.90, 0.27), 'average': (1.20, 1.0, 0.30), 'broad': (1.36, 1.1, 0.35), 'heavy': (1.34, 1.32, 0.42)}


# things carried in both hands: centre, half width, half depth
HELD = {'box': ((0, -1.52, -2.50), 0.29, 0.22), 'pouch': ((0, -1.55, -2.46), 0.33, 0.24), 'parcel': ((0, -1.50, -2.42), 0.46, 0.26)}


class Body:
    def __init__(self, b, pose, held=None, hand=1.0):
        self.b = b
        self.sh, self.fat, self.arm = BUILD[b.get('build', 'average')]
        self.nr = b.get('neck', 0.33)
        self.pose = pose
        sh = self.sh
        z = -2.08
        self.shz = z
        S = [v(-sh, 0.12, z), v(sh, 0.12, z)]
        down = lambda s: (v(s * (sh + 0.20), 0.05, -3.2), v(s * (sh + 0.10), -0.35, -4.2))
        rest = lambda s: (v(s * (sh + 0.24), -0.62, -3.02), v(s * 0.60, -1.12, -2.66))
        c, hx, hy = HELD.get(held, HELD['box'])
        carry = lambda s: (v(s * (sh + 0.25), -0.35, -3.05), v(s * (hx + 0.14 * hand), c[1] - hy + 0.34 * hand, c[2] - 0.27))
        belly = float(raycast_front(self.trunk, [[0.0, -2.55]])[0, 1]) - 0.05
        P = {
            'down': [down(-1), down(1)],
            'rest': [rest(-1), rest(1)],
            'hold': [(v(-sh - 0.25, -0.35, -3.15), v(-0.80, -1.05, -2.55)), down(1)],
            'holdR': [down(-1), (v(sh + 0.25, -0.35, -3.15), v(0.80, -1.05, -2.55))],
'present': [carry(-1), carry(1)],
            'wave': [down(-1), (v(sh + 0.42, -0.10, -3.0), v(sh + 0.30, -0.62, -1.75))],
            'camera': [(v(-sh - 0.34, -0.60, -3.10), v(-0.86, belly - 0.20, -2.70)), (v(sh + 0.42, -0.10, -3.0), v(sh + 0.30, -0.62, -1.75))],
            'chin': [rest(-1), (v(sh + 0.10, -0.62, -3.05), v(0.42, -1.10, -1.92))],
        }[pose]
        self.arms = [(S[i], P[i][0], P[i][1]) for i in (0, 1)]

    def neck(self, p):
        return smin(capsule(p, (0, 0.16, -0.55), (0, 0.18, -1.7), self.nr, self.nr * 1.08), 1e3 + 0 * p[:, 0], 0.1)

    def trunk(self, p):
        """Neck, shoulders and chest without arms."""
        q = p.copy(); q[:, 0] = np.abs(q[:, 0])
        sh, k = self.sh, self.fat
        d = capsule(q, (0, 0.20, -1.42), (sh * 0.92, 0.16, self.shz + 0.06), 0.30, 0.30)
        d = smin(d, ell(q, (0, 0.10, -2.95), (sh * 0.98 * (0.55 + 0.45 * k), 0.62 * k, 1.25)), 0.35)
        d = smin(d, ell(q, (0.42, -0.28 * k, -2.45), (0.50, 0.32, 0.45)), 0.30)
        if self.b.get('bust'):
            d = smin(d, ell(q, (0.38, -0.46, -2.72), (0.30, 0.26, 0.30)), 0.18)
        d = smin(d, capsule(q, (0.30 * sh, 0.10, -2.9), (0.30 * sh, 0.10, -4.6), 0.58 * k), 0.35)
        if k > 1.2:
            d = smin(d, ell(q, (0, -0.30, -3.3), (1.05, 0.75, 0.85)), 0.4)
        return smin(d, self.neck(p), 0.28)

    def sleeve(self, p, i, extra=0.0, end=0.0):
        s, e, w = self.arms[i]
        w2 = w + (e - w) / np.linalg.norm(e - w) * end
        r = self.arm + extra
        return smin(capsule(p, s, e, r + 0.05, r * 0.86), capsule(p, e, w2, r * 0.86, r * 0.62), 0.10)


def region_front(p, poly, off, thick, B, r=0.02, sym=True):
    """A flat pattern piece (2D outline seen from the front) draped over the body surface B at height off."""
    x = np.abs(p[:, 0]) if sym else p[:, 0]
    e = poly2(x, p[:, 2], poly)
    e = np.maximum(e, p[:, 1] - 0.12)
    s = np.abs(B - off) - thick / 2
    return smax(s, e, r)


# ---------------------------------------------------------------- hands
GRIPS = {  # per finger, index..little: (knuckle, middle joint) bend in degrees; spread; thumb joints and tip (None = meet the index fingertip)
    'open': ([(5, 7), (2, 7), (5, 9), (10, 14)], 9, [(0.200, -0.045, 0.215), (0.300, -0.052, 0.325), (0.365, -0.055, 0.420)]),
    'relax': ([(14, 20), (19, 25), (24, 28), (31, 32)], 2.5, [(0.170, -0.060, 0.235), (0.205, -0.095, 0.370), (0.205, -0.125, 0.475)]),
    'pinch': ([(38, 46), (56, 66), (64, 76), (70, 84)], 1, [(0.180, -0.110, 0.215), (0.190, -0.215, 0.325), None]),
    'fist': ([(72, 96), (76, 98), (78, 98), (80, 98)], 0, [(0.180, -0.110, 0.200), (0.150, -0.225, 0.300), (0.045, -0.262, 0.345)]),
    'point': ([(4, 8), (76, 98), (79, 98), (82, 98)], 0, [(0.180, -0.110, 0.200), (0.150, -0.225, 0.300), (0.045, -0.262, 0.345)]),
    'wrap': ([(50, 32), (54, 34), (56, 35), (58, 38)], 2, [(0.175, -0.055, 0.220), (0.220, -0.110, 0.350), (0.225, -0.175, 0.445)]),
}
TIP = 0.62  # the last joint bends with the middle one


class Hand:
    """Wrist at the origin, fingers along +z, palm towards -y, thumb on +x (mirrored for the other hand).
    arm: points from the wrist back up the arm with a radius each, already in this space, so hand and forearm are one piece."""

    def __init__(self, grip, size=1.0, slim=1.0, mirror=False, arm=None):
        bends, spread, thumb = GRIPS[grip]
        self.k, self.slim, self.mir, self.arm = size, slim, mirror, arm
        self.f = []
        wide = 0.40 + 0.60 * slim
        self.base = []
        for x, y, z, L, (c1, c2), i in zip([0.134, 0.046, -0.042, -0.124], [0.0, 0.012, 0.006, -0.010], [0.385, 0.405, 0.388, 0.350], [0.37, 0.42, 0.39, 0.31], bends, range(4)):
            sp = np.radians((1.5 - i) * spread * 0.55)
            pts = [np.array([x * wide, y, z])]
            a = 0.0
            for seg, c in zip((0.44, 0.31, 0.25), (c1, c2, c2 * TIP)):
                a += np.radians(c)
                pts.append(pts[-1] + L * seg * np.array([np.sin(sp) * np.cos(a), -np.sin(a), np.cos(a) * np.cos(sp)]))
            self.f.append((np.array(pts, F), a))
            self.base.append(pts[0])
        tip = thumb[2] if thumb[2] else self.f[0][0][3] + np.array([0.012, -0.030, -0.082])
        self.th = np.array([(0.062, -0.030, 0.075), thumb[0], thumb[1], tip], F)

    def loc(self, p):
        q = p / self.k
        if self.mir:
            q = q * v(-1, 1, 1)
        return q

    def out(self, p):
        """Hand space to the space of the mesh."""
        return np.asarray(p) * self.k * (v(-1, 1, 1) if self.mir else 1)

    def sdf(self, p):
        q = self.loc(p); s = self.slim; wide = 0.40 + 0.60 * s
        # palm: one bone to each knuckle, so the back of the hand has a shape instead of being a pad
        d = None
        for (x, y, z), r in zip(self.base, (0.054, 0.055, 0.053, 0.048)):
            e = capsule(q, (x * 0.42, 0.0, 0.05), (x * 0.99, y - 0.008, z - 0.03), 0.060, r * (0.5 + 0.5 * s))
            d = e if d is None else smin(d, e, 0.045)
        d = smin(d, ell(q, (0.080 * wide, -0.045, 0.165), (0.070, 0.050, 0.125), rot(y=16)), 0.05)
        d = smin(d, ell(q, (-0.085 * wide, -0.034, 0.170), (0.050, 0.046, 0.130)), 0.05)
        flat = q * v(1, 1.22, 1)
        r = 0.092 * (0.45 + 0.55 * s)
        d = smin(d, capsule(flat, (0, 0, -0.10), (0, 0, 0.06), r, r), 0.07)
        if self.arm is not None:
            P, R = self.arm
            d = smin(d, chain(p, P, R, 0.10) / self.k, 0.06)
        fing = None
        for pts, _ in self.f:
            e = chain(q, pts, [0.0455 * s, 0.0420 * s, 0.0385 * s, 0.0335 * s], 0.010)
            for j, rr in ((1, 0.0440), (2, 0.0400)):  # joints
                e = smin(e, sphere(q, pts[j], rr * s), 0.012)
            fing = e if fing is None else smin(fing, e, 0.007)
        near = np.min([length(q - b.astype(F)) for b in self.base], 0)
        d = smin(d, fing, 0.006 + 0.042 * smooth(0.15, 0.05, near))  # webbed at the knuckles, separate further out
        for (x, y, z), (pts, a) in zip(self.base, self.f):
            d = smin(d, sphere(q, (x, y + 0.010, z), 0.037 * (0.5 + 0.5 * s)), 0.030)
        t = chain(q, self.th, [0.058, 0.050 * (0.4 + 0.6 * s), 0.0445 * s, 0.0365 * s], 0.015)
        t = smin(t, sphere(q, self.th[2], 0.0465 * s), 0.012)
        near = length(q - self.th[1])
        d = smin(d, t, 0.008 + 0.045 * smooth(0.16, 0.06, near) + 0.03 * (q[:, 2] < 0.15))
        for c, tt, up, w in self.nails():  # a raised nail with a groove round it
            a, u, side = self.nail_axes(q, c, tt, up)
            e = np.maximum(np.abs(a) / 1.15, side) - w
            d = d - 0.0045 * smooth(0.004, -0.004, e) * (np.abs(u) < 0.03) + 0.003 * np.exp(-((e - 0.004) / 0.004) ** 2) * (np.abs(u) < 0.03)
        return d * self.k

    def nails(self):
        out = []
        for pts, a in self.f:
            t = (pts[3] - pts[2]) / np.linalg.norm(pts[3] - pts[2])
            up = np.array([0, np.cos(a), np.sin(a)]); up -= t * (up @ t); up /= np.linalg.norm(up)
            out.append((pts[3] + up * 0.033 * self.slim + t * 0.006, t, up, 0.0235 * self.slim))
        t = (self.th[3] - self.th[2]) / np.linalg.norm(self.th[3] - self.th[2])
        up = np.array([0.80, 0.60, 0.0]); up -= t * (up @ t); up /= np.linalg.norm(up)
        out.append((self.th[3] + up * 0.036 * self.slim + t * 0.004, t, up, 0.0275 * self.slim))
        return out

    def nail_axes(self, q, c, t, up):
        w = q - np.asarray(c, F)
        a = w @ np.asarray(t, F); u = w @ np.asarray(up, F)
        return a, u, np.abs(w @ np.cross(t, up).astype(F))

    def paint(self, p, n, skin, polish=None):
        q = self.loc(p)
        col = np.tile(rgb(skin), (len(p), 1)) * (1 + 0.05 * noise(p, 9, 3))[:, None]
        warm = rgb(skin) * v(0.93, 0.62, 0.52)
        for pts, a in self.f:
            for j, r, g in ((0, 0.060, 0.22), (1, 0.042, 0.34), (2, 0.036, 0.28), (3, 0.040, 0.30)):
                k = g * np.exp(-(length(q - pts[j]) / r) ** 2)
                col += (warm - col) * k[:, None]
        k = 0.30 * np.exp(-(length(q - self.th[3]) / 0.05) ** 2)
        col += (warm - col) * k[:, None]
        nc = rgb(polish) if polish else np.clip(rgb(skin) * 1.12 + v(0.15, 0.085, 0.085), 0, 1)
        for c, t, up, w in self.nails():
            a, u, side = self.nail_axes(q, c, t, up)
            k = smooth(0.003, -0.003, np.maximum(np.abs(a) / 1.15, side) - w) * smooth(-0.024, -0.010, u)
            col += (nc - col) * k[:, None]
        return np.clip(col, 0, 1)

    def ring_at(self, finger):
        pts = self.f[finger][0]
        c = pts[0] * 0.42 + pts[1] * 0.58
        return c, (pts[1] - pts[0]) / np.linalg.norm(pts[1] - pts[0])
