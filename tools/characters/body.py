"""Everything below the chin: neck, shoulders, clothes, arms, hands and the things people hold."""
import numpy as np
from sdf import *
from face import rgb, merge

BUILD = {'slim': (1.05, 0.90, 0.27), 'average': (1.20, 1.0, 0.30), 'broad': (1.36, 1.1, 0.35), 'heavy': (1.34, 1.32, 0.42)}


class Body:
    def __init__(self, b, pose):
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
        P = {
            'down': [down(-1), down(1)],
            'rest': [rest(-1), rest(1)],
            'hold': [(v(-sh - 0.25, -0.35, -3.15), v(-0.80, -1.05, -2.55)), down(1)],
            'holdR': [down(-1), (v(sh + 0.25, -0.35, -3.15), v(0.80, -1.05, -2.55))],
            'present': [(v(-sh - 0.25, -0.35, -3.05), v(-0.60, -1.12, -2.66)), (v(sh + 0.25, -0.35, -3.05), v(0.60, -1.12, -2.66))],
            'wave': [down(-1), (v(sh + 0.42, -0.10, -3.0), v(sh + 0.30, -0.62, -1.75))],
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
GRIPS = {  # curls per finger (index..little) in degrees per joint, spread, thumb (out, fold)
    'open': ([6, 4, 6, 10], 9, (48, 4)),
    'relax': ([22, 26, 30, 34], 2, (28, 14)),
    'flat': ([10, 8, 9, 12], 3, (30, 8)),
    'pinch': ([42, 62, 68, 72], 1, (22, 42)),
    'fist': ([76, 78, 78, 78], 0, (14, 52)),
    'point': ([3, 78, 80, 80], 0, (14, 52)),
    'cup': ([24, 24, 24, 28], 2, (38, 10)),
}


class Hand:
    """Wrist at the origin, fingers along +z, palm towards -y, thumb on +x (mirrored for the other hand)."""

    def __init__(self, grip, size=1.0, slim=1.0, mirror=False):
        curls, spread, (tout, tfold) = GRIPS[grip]
        self.k, self.slim, self.mir = size, slim, mirror
        self.f = []
        xs = [0.135, 0.045, -0.045, -0.13]
        ls = [0.33, 0.37, 0.345, 0.27]
        zs = [0.375, 0.395, 0.38, 0.345]
        for x, L, z, c, i in zip(xs, ls, zs, curls, range(4)):
            sp = np.radians((1.5 - i) * spread * 0.55)
            pts = [np.array([x * (0.9 + 0.1 * slim), 0, z])]
            a = 0.0
            for j, seg in enumerate((0.44, 0.32, 0.24)):
                a += np.radians(c * (0.8 if j == 0 else 1.05))
                pts.append(pts[-1] + L * seg * np.array([np.sin(sp) * np.cos(a), -np.sin(a), np.cos(a) * np.cos(sp)]))
            self.f.append((np.array(pts, F), a))
        o, g = np.radians(tout), np.radians(tfold)
        b = np.array([0.115, -0.03, 0.10])
        d1 = np.array([np.sin(o), -0.35 * np.sin(g) - 0.15, np.cos(o)])
        d2 = np.array([np.sin(o - g), -0.75 * np.sin(g) - 0.1, np.cos(o - g)])
        p1 = b + d1 / np.linalg.norm(d1) * 0.20
        p2 = p1 + d2 / np.linalg.norm(d2) * 0.13
        p3 = p2 + d2 / np.linalg.norm(d2) * 0.10
        self.th = np.array([b, p1, p2, p3], F)

    def loc(self, p):
        q = p / self.k
        if self.mir:
            q = q * v(-1, 1, 1)
        return q

    def sdf(self, p):
        q = self.loc(p); s = self.slim
        d = box(q, (0, 0.0, 0.22), (0.175 * (0.9 + 0.1 * s), 0.062, 0.185), 0.06)
        d = smin(d, ell(q, (0.10, -0.045, 0.16), (0.09, 0.06, 0.14)), 0.06)
        d = smin(d, capsule(q, (0, 0.0, -0.10), (0, 0, 0.08), 0.105 * (0.8 + 0.2 * s), 0.115), 0.10)
        fing = None
        for pts, _ in self.f:
            e = chain(q, pts, [0.053 * s, 0.050 * s, 0.045 * s, 0.040 * s], 0.012)
            e = np.minimum(e, sphere(q, pts[1], 0.054 * s))
            fing = e if fing is None else smin(fing, e, 0.012)
        d = smin(d, fing, 0.045)
        d = smin(d, chain(q, self.th, [0.075, 0.060 * s, 0.054 * s, 0.045 * s], 0.02), 0.05)
        return d * self.k

    def nails(self):
        out = []
        for pts, a in self.f:
            t = (pts[3] - pts[2]) / np.linalg.norm(pts[3] - pts[2])
            up = np.array([0, np.cos(a), np.sin(a)])
            out.append((pts[3] + up * 0.030 * self.slim + t * 0.008, t, up))
        return out

    def paint(self, p, n, skin, polish=None):
        q = self.loc(p)
        col = np.tile(rgb(skin), (len(p), 1)) * (1 + 0.05 * noise(p, 9, 3))[:, None]
        warm = rgb(skin) * v(0.95, 0.60, 0.50)
        for pts, _ in self.f:
            for j in (1, 2, 3):
                k = 0.4 * np.exp(-(length(q - pts[j]) / 0.055) ** 2)
                col += (warm - col) * k[:, None]
        nc = rgb(polish) if polish else np.clip(rgb(skin) * 1.05 + v(0.10, 0.055, 0.05), 0, 1)
        for c, t, up in self.nails():
            w = q - c.astype(F)
            a = w @ t.astype(F); u = w @ up.astype(F)
            side = length(w - a[:, None] * t.astype(F) - u[:, None] * up.astype(F))
            k = smooth(1.15, 0.85, np.maximum(np.abs(a) / 0.036, side / (0.030 * self.slim))) * smooth(-0.022, -0.006, u)
            col += (nc - col) * k[:, None]
        return np.clip(col, 0, 1)

    def ring_at(self, finger):
        pts = self.f[finger][0]
        c = pts[0] * 0.42 + pts[1] * 0.58
        return c, (pts[1] - pts[0]) / np.linalg.norm(pts[1] - pts[0])
