"""The head: skull, jaw, nose, eyes, lips and ears sculpted from sdf.py shapes, posed by a mood, plus its skin colours."""
import numpy as np
from sdf import *

FACE = dict(
    skin='#E0AA84', w=1.0, tall=0.0, jaw=1.0, jawdrop=0.0, chin=0.19, chinw=0.12, chinf=0.0, cheek=0.5, gaunt=0.0, brow=0.4, jowl=0.0, dimple=0.0,
    nose=dict(len=1.0, w=1.0, tip=1.0, bump=0.0, up=0.0, bridge=1.0),
    eye=dict(r=0.225, sp=0.325, z=0.05, w=1.0, h=1.0, tilt=0.03, color='#5A3A26', shadow=None, liner=0.35, bags=0.0),
    lips=dict(w=0.27, up=0.06, lo=0.075, color=None, z=-0.60),
    ears=1.0, age=0.0, freckles=0.0, blush=0.35, blushc='#D8584A', stubble=None, mole=None, grey=0.0,
)
# lid: how open the eyes are, low: lower lid raise, bi/bo/ba: inner / outer / arch brow lift, smile: corner lift, gap: mouth opening,
# mw: mouth width, skew: one-sided corner lift, look: gaze (right, up) in degrees, tilt/nod: head turn in degrees
MOODS = {
    'neutral': dict(lid=0.80, low=0.10, bi=0.0, bo=0.0, ba=0.0, smile=0.015, gap=0.0, mw=1.0, skew=0.0, look=(0, 0), tilt=0, nod=0, puff=0.0),
    'happy': dict(lid=0.68, low=0.44, bi=0.07, bo=0.01, ba=0.05, smile=0.14, gap=0.108, mw=1.20, skew=0.0, look=(0, 0), tilt=4, nod=1, puff=1.0),
    'nervous': dict(lid=1.02, low=0.10, bi=0.13, bo=-0.06, ba=-0.02, smile=-0.05, gap=0.075, mw=1.12, skew=0.0, look=(12, 1), tilt=-3, nod=3, puff=0.0, clench=1),
    'annoyed': dict(lid=0.58, low=0.26, bi=-0.11, bo=0.05, ba=-0.02, smile=-0.085, gap=0.0, mw=0.95, skew=0.0, look=(0, 0), tilt=1, nod=2, puff=0.0, furrow=1),
    'proud': dict(lid=0.60, low=0.14, bi=0.05, bo=0.08, ba=0.05, smile=0.05, gap=0.0, mw=1.08, skew=0.075, look=(0, -3), tilt=-4, nod=-5, puff=0.35),
    'surprised': dict(lid=1.18, low=0.0, bi=0.14, bo=0.13, ba=0.07, smile=-0.02, gap=0.17, mw=0.62, skew=0.0, look=(0, 0), tilt=0, nod=-3, puff=0.0, raised=1),
    'shifty': dict(lid=0.55, low=0.28, bi=-0.05, bo=0.04, ba=0.0, smile=-0.01, gap=0.0, mw=0.9, skew=-0.05, look=(26, 0), tilt=-4, nod=3, puff=0.0),
}


def rgb(h):
    h = h.lstrip('#')
    c = np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)  # linear


def merge(a, b):
    out = dict(a)
    for k, x in (b or {}).items():
        out[k] = merge(a[k], x) if isinstance(x, dict) and isinstance(a.get(k), dict) else x
    return out


class Head:
    def __init__(self, f, mood):
        self.f = f = merge(FACE, f)
        self.m = m = mood
        self.side = np.array([-1, 1], F)
        w = f['w']
        self.earx = 0.755 * w
        nz = f['nose']
        L = nz['len']
        tipz = -0.27 * L - 0.02 + nz['up'] * 0.05
        self.tip = (0, -0.98 - 0.10 * L, tipz)
        self.nk = nz
        self.chinz = -0.97 - f['jawdrop']
        # ---- eyes sit where the socket surface is
        e = f['eye']
        self.re = e['r']
        xs = np.array([[s * e['sp'], e['z']] for s in (-1, 1)])
        pts = raycast_front(self.base, xs)
        self.eyes = [v(xs[i][0], pts[i][1] + self.re * 0.80, e['z']) for i in range(2)]
        # ---- mouth line laid on the face
        l = f['lips']
        self.mw = l['w'] * m['mw']
        self.mz = l['z'] - f['jawdrop'] * 0.45
        u = np.linspace(-1, 1, 17)
        zm, zu, zl = self.mouth(u)
        self.u = u
        bell = np.sqrt(np.maximum(1 - u * u, 0))
        cupid = 1 - 0.35 * np.exp(-(u / 0.16) ** 2) + 0.12 * np.exp(-((np.abs(u) - 0.3) / 0.16) ** 2)
        self.ru = l['up'] * (0.25 + 0.75 * bell * cupid)
        self.rl = l['lo'] * (0.22 + 0.78 * bell)
        self.upper = self.on_face(np.stack([u * self.mw, zu + self.ru * 0.55], 1), 0.028)
        self.lower = self.on_face(np.stack([u * self.mw, zl - self.rl * 0.6], 1), 0.030)
        self.grooves = self.make_grooves()

    def mouth(self, u):
        m = self.m
        c = np.clip(np.abs(u), 0, 1.15)
        zm = self.mz + m['smile'] * (c ** 1.8 - 0.25) + m['skew'] * u * np.abs(u)
        b = np.maximum(1 - u * u, 0)
        o = m['gap']
        if m['mw'] < 0.8:
            b = np.sqrt(b)
        return zm, zm + o * 0.32 * b, zm - o * 0.9 * b

    # ---- everything but eyes, lips and creases
    def base(self, p):
        f, m, nz = self.f, self.m, self.nk
        w, jw = f['w'], f['jaw']
        q = p.copy(); q[:, 0] = np.abs(q[:, 0])
        t = f['tall']
        d = ell(q, (0, 0.12, 0.36 + t * 0.5), (0.75 * w, 0.90, 0.78 + t * 0.5))
        d = smin(d, ell(q, (0, -0.16, -0.26), (0.60 * w, 0.62, 0.72)), 0.25)
        cz = self.chinz
        d = smin(d, chain(q, [(0.52 * w * jw, 0.08, -0.40), (0.44 * w * jw, -0.16, -0.72), (f['chinw'], -0.52 - f['chinf'], cz + 0.03)], [0.17, 0.19 + f['jowl'] * 0.08, f['chin'] * 0.9]), 0.34)
        d = smin(d, sphere(q, (0, -0.60 - f['chinf'], cz + 0.04), f['chin']), 0.16)
        if f['jowl']:
            d = smin(d, ell(q, (0.40 * w * jw, -0.32, -0.80), (0.21, 0.24, 0.20)), 0.10 + 0.1 * f['jowl'])
            d = smin(d, ell(q, (0, -0.28, cz + 0.02), (0.42 * jw, 0.40, 0.16 + 0.10 * f['jowl'])), 0.15)
        up = m['puff'] * 0.05
        d = smin(d, ell(q, (0.40 * w, -0.54 - m['puff'] * 0.03, -0.27 + up), (0.15 + 0.12 * f['cheek'], 0.15 + 0.12 * f['cheek'], 0.14 + 0.10 * f['cheek'])), 0.30)
        if f['gaunt']:
            d = smax(d, -ell(q, (0.60 * w, -0.52, -0.56), (0.15, 0.22, 0.24)), 0.22 * f['gaunt'] + 0.02)
        d = smin(d, chain(q, [(0, -0.72, 0.28), (0.30, -0.70, 0.33), (0.54 * w, -0.44, 0.24)], [0.05 + 0.06 * f['brow']] * 3), 0.18)
        d = smin(d, ell(q, (0, -0.62, self.f['lips']['z'] + 0.02), (0.33, 0.26, 0.25)), 0.18)
        # sockets
        e = f['eye']
        d = smax(d, -ell(q, (e['sp'], -0.93, e['z']), (0.23, 0.19, 0.17)), 0.17)
        # nose
        W, T = nz['w'], nz['tip']
        tx, ty, tz = self.tip
        d = smin(d, chain(q, [(0, -0.72, 0.20), (0, -0.83 - nz['bump'] * 0.10, 0.02 - nz['bump'] * 0.04), (0, ty + 0.05, tz + 0.03)], [0.060 * nz['bridge'], 0.072 * nz['bridge'], 0.085 * T], 0.05), 0.11)
        d = smin(d, sphere(q, (0, ty, tz), 0.108 * T), 0.05)
        d = smin(d, ell(q, (0.105 * W, ty + 0.13, tz - 0.035), (0.062 * W, 0.095, 0.066)), 0.045)
        d = smax(d, -ell(q, (0.058 * W, ty + 0.085, tz - 0.112), (0.036 * W, 0.052, 0.035)), 0.03)
        # ears
        k = f['ears']
        r = rot(x=-8, z=24)
        c = (self.earx, 0.10, -0.04)
        ear = ell(q, c, (0.065, 0.17 * k, 0.25 * k), r)
        ear = smin(ear, ell(q, (self.earx - 0.01, 0.05, -0.22 * k - 0.04), (0.055, 0.09 * k, 0.09 * k), r), 0.06)
        ear = smax(ear, -ell(q, (self.earx + 0.045, 0.045, -0.02), (0.055, 0.095 * k, 0.16 * k), r), 0.045)
        ear = smin(ear, ell(q, (self.earx + 0.012, -0.02, -0.07), (0.03, 0.04, 0.05)), 0.03)
        return smin(d, ear, 0.06)

    def on_face(self, xz, lift=0.0):
        p = raycast_front(self.base, xz)
        if lift:
            p = p + normals(self.base, p) * v(0.3, 1, 0.3) * lift - normals(self.base, p) * v(0.3, 1, 0.3) * 0.045
        return p.astype(F)

    def make_grooves(self):
        """Creases: (points on the surface, depth, width)."""
        f, m, a = self.f, self.m, self.f['age']
        g = []
        add = lambda xz, dep, wid: g.append((self.on_face(spline(xz, 12)), dep, wid))
        tz = self.tip[2]
        W = self.nk['w']
        for s in (-1, 1):
            corner = self.mw + 0.05
            czz = self.mouth(np.array([s * 1.0]))[0][0]
            nl = 0.010 + 0.024 * a + 0.028 * m['puff']
            add([(s * (0.15 * W + 0.02), tz + 0.02), (s * (0.27 + 0.05 * m['puff']), tz - 0.12), (s * (corner + 0.07), czz + 0.06), (s * (corner + 0.05), czz - 0.10 - 0.08 * a)], nl, 0.034)
            e = f['eye']
            bag = 0.007 + 0.016 * max(a, e['bags']) + 0.006 * m['puff']
            x, z = e['sp'], e['z']
            add([(s * (x - 0.17), z - 0.15), (s * x, z - 0.235), (s * (x + 0.17), z - 0.17)], bag, 0.026)
            if a > 0.4 or m['puff'] > 0.9:
                k = 0.012 * max(a, 0.4 * m['puff'])
                for dz in (-0.045, 0.03):
                    add([(s * (x + 0.235), z - 0.01 + dz * 0.5), (s * (x + 0.33), z + dz * 1.6)], k, 0.016)
            if m.get('furrow'):
                add([(s * 0.055, 0.17), (s * 0.075, 0.33)], 0.020, 0.024)
            if self.f['dimple'] and m['puff']:
                add([(s * (corner + 0.15), czz + 0.03), (s * (corner + 0.16), czz - 0.07)], 0.02, 0.03)
        fh = 0.014 * a + 0.014 * m.get('raised', 0)
        if fh > 0.005:
            for z in (0.46, 0.57, 0.67)[:3 if a > 0.5 or m.get('raised') else 2]:
                add([(-0.36, z), (-0.15, z + 0.03), (0.15, z + 0.03), (0.36, z)], fh, 0.026)
        add([(-0.10, self.chinz + 0.18), (0, self.chinz + 0.20), (0.10, self.chinz + 0.18)], 0.014, 0.05)
        add([(0, tz - 0.14), (0, self.mz + 0.09)], 0.014, 0.034)
        return g

    # ---- eye opening: an almond in front of each eye, in units of the eye radius
    def opening(self, p, i, grow=0.0):
        e, m = self.f['eye'], self.m
        c, s = self.eyes[i], self.side[i]
        x = (p[:, 0] - c[0]) * s / self.re  # + is away from the nose
        z = (p[:, 2] - c[2]) / self.re - e['tilt'] * 3.0 * x
        hw = 0.98 * e['w']
        k = np.clip(x / hw, -1.3, 1.3)
        lid = m['lid'] - e.get('sleepy', 0)
        hu = 0.72 * lid * e['h']
        hl = 0.60 * (1 - m['low']) * e['h']
        up = hu * (1 - np.abs(k + 0.12 * (1 - k * k)) ** 2.3)
        dn = -hl * (1 - np.abs(k) ** 2.2)
        return smax(z - up, dn - z, 0.08) * self.re * 0.85 - grow

    def sculpt(self, p):
        """Head with lids, lips, open mouth and creases."""
        d = self.base(p)
        for pts, dep, wid in self.grooves:
            m = (length(p - pts.mean(0)) < 0.75)
            if m.any():
                q, t = curve_dist(p[m], pts)
                d[m] += dep * np.exp(-(q / wid) ** 2) * np.clip(np.minimum(t, 1 - t) * 6 + 0.15, 0, 1)
        for i, c in enumerate(self.eyes):
            near = length(p - c) < 0.5
            if not near.any():
                continue
            q = p[near]
            s = d[near]
            lid = sphere(q, c, self.re + 0.032)
            s = smin(s, lid, 0.045)
            o = self.opening(q, i)
            crease = np.exp(-((o - 0.052) / 0.014) ** 2) * (q[:, 2] > c[2]) * smooth(0.02, 0.09, q[:, 2] - c[2])
            s = s + 0.017 * crease
            front = smax(o, q[:, 1] - (c[1] + 0.02), 0.01)
            s = smax(s, -front, 0.022)
            d[near] = s
        near = (np.abs(p[:, 0]) < self.mw + 0.2) & (np.abs(p[:, 2] - self.mz) < 0.45) & (p[:, 1] < -0.3)
        if near.any():
            q, s = p[near], d[near]
            s = smin(s, self.lip(q), 0.022)
            u = q[:, 0] / self.mw
            zm, zu, zl = self.mouth(u)
            if self.m['gap'] > 0:
                cut = np.maximum(np.maximum(q[:, 2] - zu, zl - q[:, 2]), np.abs(q[:, 0]) - self.mw * 0.97) * 0.8
                cut = smax(cut, q[:, 1] + 0.40, 0.02)
                s = smax(s, -cut, 0.018)
            else:
                yy = np.interp(q[:, 0], self.upper[:, 0], self.upper[:, 1])
                line = np.hypot(q[:, 2] - zm, np.maximum(np.abs(q[:, 0]) - self.mw * 1.02, 0))
                s = s + 0.030 * np.exp(-(line / 0.013) ** 2) * smooth(0.10, 0.0, np.abs(q[:, 1] - yy))
            for sd in (-1, 1):  # tucked corners
                cx, cz = sd * self.mw * 1.04, self.mouth(np.array([sd * 1.03]))[0][0]
                s = s + 0.022 * np.exp(-((q[:, 0] - cx) ** 2 + (q[:, 2] - cz) ** 2) / 0.042 ** 2)
            d[near] = s
        return d

    def lip(self, p):
        return np.minimum(chain(p, self.upper, self.ru * 0.72), chain(p, self.lower, self.rl * 0.78))

    # ---- skin
    def paint(self, p, n):
        f, m = self.f, self.m
        sk = rgb(f['skin'])
        L = float(sk @ v(0.3, 0.6, 0.1))
        col = np.tile(sk, (len(p), 1))
        mixin = lambda c, k: col.__iadd__((c - col) * np.clip(k, 0, 1)[:, None])
        warm = np.clip(sk * v(1.0, 0.62, 0.52), 0, 1)
        blush = rgb(f['blushc'])
        ax = np.abs(p[:, 0])
        front = smooth(0.1, -0.4, p[:, 1])
        g = lambda cx, cy, cz, r: np.exp(-(((ax - cx) ** 2 + (p[:, 1] - cy) ** 2 + (p[:, 2] - cz) ** 2) / r ** 2))
        col *= (1 + 0.05 * noise(p, 6, 1) + 0.03 * noise(p, 17, 2))[:, None]
        mixin(warm, 0.55 * g(self.tip[0], self.tip[1], self.tip[2], 0.20))
        mixin(warm, 0.55 * g(self.earx + 0.05, 0.05, -0.05, 0.28))
        mixin(warm, 0.30 * g(0, -0.7, self.chinz, 0.2))
        b = f['blush'] + 0.25 * m['puff']
        mixin(blush * (0.45 + 0.9 * L) , 0.62 * b * g(0.46 * f['w'], -0.62, -0.25, 0.25) * front)
        mixin(sk * v(0.62, 0.50, 0.50), 0.42 * g(f['eye']['sp'], -0.75, f['eye']['z'], 0.24) * front)  # sockets
        for pts, dep, wid in self.grooves:
            q, _ = curve_dist(p, pts)
            mixin(sk * v(0.60, 0.42, 0.38), min(dep * 17, 0.55) * np.exp(-(q / (wid * 0.8)) ** 2))
        # lids and lash line
        e = f['eye']
        for i, c in enumerate(self.eyes):
            o = self.opening(p, i)
            nr = (length(p - c) < self.re + 0.11) & (p[:, 1] < c[1] + 0.05)
            upper = smooth(-0.02, 0.03, p[:, 2] - c[2] - 0.0)
            if e['shadow']:
                mixin(rgb(e['shadow']), 0.75 * nr * upper * smooth(0.13, 0.0, o))
            mixin(sk * v(0.5, 0.33, 0.33), 0.5 * nr * smooth(0.035, 0.0, o))
            mixin(v(0.012, 0.007, 0.006), nr * upper * smooth(0.020 + 0.03 * e['liner'], 0.004, o) * (0.55 + 0.45 * min(1, e['liner'] * 2)))
        # lips
        l = f['lips']
        lc = rgb(l['color']) if l['color'] else np.clip(sk * v(0.80, 0.46, 0.44), 0, 1)
        lp = self.lip(p)
        mixin(lc, smooth(0.016, 0.001, lp) * (0.95 if l['color'] else 0.75) * (p[:, 1] < -0.4))
        zm, zu, zl = self.mouth(p[:, 0] / self.mw)
        inside = (ax < self.mw) & (p[:, 2] < zu + 0.004) & (p[:, 2] > zl - 0.004) & (p[:, 1] > np.interp(p[:, 0], self.upper[:, 0], self.upper[:, 1]) + 0.035) & (p[:, 1] < -0.3)
        if m['gap'] > 0:
            mixin(v(0.045, 0.006, 0.008), inside * 1.0)
        mixin(lc * 0.25, 0.8 * np.exp(-((p[:, 2] - zm) / 0.011) ** 2) * (ax < self.mw * 1.03) * (p[:, 1] < -0.6) * (m['gap'] == 0))
        if f['freckles']:
            r = np.random.default_rng(5)
            for _ in range(70):
                x, z = r.normal(0, 0.30), r.normal(-0.17, 0.09)
                q = (p[:, 0] - x) ** 2 + (p[:, 2] - z) ** 2
                mixin(sk * v(0.58, 0.38, 0.28), f['freckles'] * r.uniform(0.35, 0.8) * smooth(r.uniform(0.012, 0.024) ** 2, 0.00004, q) * front)
        if f['mole']:
            x, z = f['mole']
            mixin(v(0.05, 0.02, 0.015), smooth(0.030 ** 2, 0.020 ** 2, (p[:, 0] - x) ** 2 + (p[:, 2] - z) ** 2) * front)
        if f['stubble']:
            c, k = f['stubble']
            mixin(sk * 0.35 + rgb(c) * 0.45, k * self.beard_mask(p) * 0.6)
        if f.get('hairtint'):
            mixin(rgb(f['hairtint']), f['hairtint_k'] * smooth(-0.02, 0.10, f['scalp'](p)))
        return np.clip(col, 0, 1)

    def beard_mask(self, p, cheek=0.0):
        """1 where a beard grows: jaw, chin and upper lip, fading up the cheeks."""
        ax = np.abs(p[:, 0]) / self.f['w']
        top = np.interp(ax, [0, 0.12, 0.24, 0.34, 0.50, 0.62, 0.74], [-0.42, -0.42, -0.47, -0.62, -0.50, -0.28, 0.02]) + cheek
        k = smooth(0.05, -0.06, p[:, 2] - top) * smooth(0.22, 0.10, p[:, 1])
        k = k * smooth(self.chinz - 0.28, self.chinz - 0.10, p[:, 2])
        lp = self.lip(p)
        return k * smooth(0.012, 0.035, lp)
