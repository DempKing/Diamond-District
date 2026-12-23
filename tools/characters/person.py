"""Builds one customer in one mood: head, hair, clothes, hands, jewelry. Everything a character can wear lives here."""
import math
import numpy as np
from mathutils import Matrix
import stage as S
from sdf import *
from face import Head, MOODS, rgb, merge
import hair as Hr
from body import Body, Hand, HELD, region_front

PIV = v(0, 0.16, -0.95)
GOLD, SILVER = (0.83, 0.52, 0.16), (0.80, 0.82, 0.84)


def m4(R, t=(0, 0, 0)):
    M = Matrix.Identity(4)
    for i in range(3):
        for j in range(3):
            M[i][j] = float(R[i][j])
        M[i][3] = float(t[i])
    return M


def aim(f, n):
    """Rotation whose z axis is f and whose -y axis is as close to n as it can be."""
    f = np.array(f, float); f /= np.linalg.norm(f)
    n = np.array(n, float); n -= f * (n @ f); n /= np.linalg.norm(n)
    y = -n
    return np.stack([np.cross(y, f), y, f], 1)


class Person:
    def __init__(self, spec, mood='neutral', q=1.0):
        self.s, self.q = spec, q
        self.rng = np.random.default_rng(abs(hash_id(spec['id'])))
        m = merge(MOODS[mood], (spec.get('moods') or {}).get(mood))
        if 'lookside' in spec:
            m['look'] = (m['look'][0] * spec['lookside'], m['look'][1]); m['skew'] *= spec['lookside']
        self.mood, self.m = mood, m
        fc = dict(spec['face'])
        h = self.h = spec.get('hair', dict(style='bald'))
        if h['style'] != 'bald':
            fc['hairtint'] = h['color']; fc['hairtint_k'] = 0.85 if h['style'] != 'fringe' else 0.0
            fc['scalp'] = lambda p: Hr.scalp(p, h.get('front', 0), h.get('side', 0), h.get('recede', 0))
        self.head = Head(fc, m)
        self.calm = self.head if mood == 'neutral' else Head(fc, MOODS['neutral'])  # hair grows on this one, so it is the same in every mood
        turn = spec.get('turn', 0)
        look = m['look'][0]
        self.R = rot(x=m['nod'] + spec.get('nod', 0), y=m['tilt'] * (1 if turn >= 0 else -1) + spec.get('tilt', 0), z=turn)
        self.gaze = (look - turn * 0.75, m['look'][1] - m['nod'] * 0.6)
        self.Rb = rot(z=turn * 0.45, y=spec.get('lean', 0))
        held = next((a['kind'] for a in spec.get('acc', []) if a['kind'] in HELD), None)
        self.body = Body(spec['body'], spec.get('pose', 'down'), held, 1.12 * spec.get('hand', 1.0))
        self.root = S.empty('root', (spec.get('x', 0), 0, spec.get('up', 0)))
        k = spec.get('scale', 1.0); self.root.scale = (k, k, k)
        self.hp = S.empty('headspace'); self.hp.parent = self.root
        self.hp.matrix_basis = m4(self.R, PIV - self.R @ PIV)
        self.bp = S.empty('bodyspace'); self.bp.parent = self.root
        self.bp.matrix_basis = m4(self.Rb)
        self.mats = {}

    def to_head(self, p):
        return (p - PIV) @ self.R + PIV

    def to_body(self, p):
        return p @ self.Rb

    def mat(self, kind, **k):
        key = (kind, tuple(sorted(k.items())))
        if key not in self.mats:
            base = dict(
                skin=dict(rough=0.46, sss=0.07, spec=0.45, bump=(60, 0.16, 'n'), uneven=0.16), eye=dict(rough=0.06, coat=1.0), lip=dict(rough=0.3),
                cloth=dict(rough=0.92, sheen=0.35, spec=0.12, bump=(70, 0.45, 'n'), fibre=0.22), wool=dict(rough=0.97, sheen=0.5, spec=0.08, bump=(60, 0.8, 'n'), fibre=0.35),
                knit=dict(fibre=0.25, rough=0.95, sheen=0.45, spec=0.1, bump=(26, 0.55, 'weave')), silk=dict(rough=0.45, sheen=0.3, spec=0.4), satin=dict(rough=0.62, sheen=0.25, spec=0.25, bump=(60, 0.4, 'n'), fibre=0.16), nylon=dict(rough=0.48, spec=0.45, sheen=0.0, bump=(16, 0.45, 'n'), fibre=0.08),
                leather=dict(rough=0.42, spec=0.5, coat=0.15, bump=(45, 0.18, 'n')), plastic=dict(rough=0.28, coat=0.4), metal=dict(rough=0.2, metal=1.0), gem=dict(rough=0.03, spec=0.9, coat=1.0, emit=0.12),
                pearl=dict(rough=0.18, coat=0.8, sheen=0.3), teeth=dict(rough=0.18, coat=0.5, sss=0.0), paper=dict(rough=0.8), felt=dict(rough=0.97, sheen=0.5, spec=0.08, bump=(60, 0.6, 'n'), fibre=0.30),
                glass=dict(rough=0.03, alpha=0.05, spec=1.0), dark=dict(rough=0.05, alpha=0.88, coat=1.0))[kind]
            self.mats[key] = S.principled(kind, **{**base, **k})
        return self.mats[key]

    def part(self, name, fn, lo, hi, h, mat, col, parent=None):
        V, T = mesh(fn, lo, hi, h / self.q)
        if not len(V):
            return None
        if callable(col):
            c = col(V)
        else:
            c = np.tile(rgb(col) if isinstance(col, str) else v(*col), (len(V), 1))
        return S.add_mesh(name, V, T, self.mat(mat) if isinstance(mat, str) else mat, np.clip(c, 0, 1), parent or self.bp)

    # ================================================================ build
    def build(self):
        self.build_head()
        self.build_hair()
        self.build_clothes()
        self.build_hands()
        for a in self.s.get('acc', []):
            k = dict(a); getattr(self, 'acc_' + k.pop('kind'))(**k)

    def build_head(self):
        H, B = self.head, self.body
        hat = self.s.get('hat')

        def fn(p):
            q = self.to_head(p)
            d = np.full(len(p), 9.0, F)
            up = p[:, 2] > -1.75
            if up.any():
                d[up] = H.sculpt(q[up])
            return smin(d, B.trunk(self.to_body(p)), 0.13)
        V, T = mesh(fn, (-1.15, -1.45, -2.75), (1.15, 1.35, 1.45), 0.0145 / self.q)
        q = self.to_head(V)
        col = H.paint(q, None)
        self.skinV, self.skinT = q, T
        ob = S.add_mesh('skin', V, T, self.mat('skin'), col, self.root)
        # eyes
        e = H.f['eye']
        r = H.re
        gx, gz = np.radians(self.gaze[0]), np.radians(self.gaze[1])
        gx = np.clip(gx, -0.62, 0.62)
        d = v(math.sin(gx) * math.cos(gz), -math.cos(gx) * math.cos(gz), math.sin(gz))
        ic = rgb(e['color'])
        for c in H.eyes:
            def paint(p):
                n = p / length(p)[:, None]
                a = np.degrees(np.arccos(np.clip(n @ d, -1, 1)))
                th = np.arctan2(p[:, 2], p[:, 0])
                R = 35.0 * e.get('iris', 1.0)
                pup = (17.0 if self.mood not in ('nervous', 'surprised') else 12.0)
                white = v(0.80, 0.765, 0.72) * (1 - 0.35 * smooth(0.02, 0.17, p[:, 2]))[:, None]
                fib = 0.85 + 0.25 * np.sin(th * 23) * np.sin(th * 7 + 1)
                ring = ic * (0.75 + 1.1 * smooth(pup, R, a) * smooth(0.6, -0.9, p[:, 2] / r))[:, None] * fib[:, None]
                ring = ring * (1 - 0.85 * smooth(R - 7, R, a))[:, None]
                c0 = np.where((a < R)[:, None], ring, white)
                k = smooth(pup + 1.2, pup - 1.2, a)[:, None]
                c0 = c0 * (1 - k) + v(0.004, 0.004, 0.005) * k
                # the catchlight everyone looks for
                hl = v(-0.40, -0.80, 0.42); hl = hl / np.linalg.norm(hl); hl = (d * 1.6 + hl); hl /= np.linalg.norm(hl)
                w = smooth(9.5, 7.5, np.degrees(np.arccos(np.clip(n @ hl, -1, 1))))[:, None]
                return c0 * (1 - w) + v(1, 0.97, 0.92) * w
            V2, T2 = mesh(lambda p: sphere(p, (0, 0, 0), r), (-r - .03,) * 3, (r + .03,) * 3, 0.0075)
            S.add_mesh('eye', V2 + c, T2, self.mat('eye'), paint(V2), self.hp)
        # teeth and tongue
        m = self.m
        if m['gap'] > 0:
            ymid = float(np.interp(0, H.upper[:, 0], H.upper[:, 1]))
            zm, zu, zl = [a[0] for a in H.mouth(np.array([0.0]))]
            zc = H.mouth(np.array([0.85]))[0][0]
            f = H.f
            gold = f.get('goldtooth')

            def arch(p, z0, z1, bow):
                x, y, z = p.T
                yy = ymid + 0.075 + 1.35 * x * x
                zz = z - bow * (x / H.mw) ** 2 * (zc - zm)
                gaps = 0.010 * np.exp(-((((x / 0.074) + 0.5) % 1 - 0.5) / 0.10) ** 2)
                return np.maximum(smax(np.abs(y - yy) - 0.022, np.abs(zz - (z0 + z1) / 2) - (z1 - z0) / 2, 0.03), np.abs(x) - 0.33) * 0.7 + gaps

            def tcol(p):
                c = np.tile(v(0.80, 0.74, 0.62), (len(p), 1))
                if f.get('braces'):
                    k = smooth(0.012, 0.006, np.abs(p[:, 2] - 0.75 * (p[:, 0] / H.mw) ** 2 * (zc - zm) - (zu - 0.030)))
                    c += (v(0.30, 0.33, 0.37) - c) * k[:, None]
                if gold:
                    k = (np.abs(p[:, 0] - 0.111) < 0.036)[:, None]
                    c = np.where(k, v(0.80, 0.47, 0.10), c)
                return c
            cl = m.get('clench')
            self.part('teeth', lambda p: arch(p, zu - (0.075 if not cl else 0.045), zu + 0.05, 0.8), (-.4, -1.2, zu - .2), (.4, -.2, zu + .3), 0.009, 'teeth', tcol, self.hp)
            if cl:
                self.part('teethlow', lambda p: arch(p, zl - 0.05, zu - 0.050, 0.8), (-.4, -1.2, zl - .2), (.4, -.2, zu + .2), 0.009, 'teeth', tcol, self.hp)
            else:
                self.part('tongue', lambda p: ell(p, (0, ymid + 0.24, zl - 0.02), (0.17, 0.20, 0.075)), (-.3, -1.2, zl - .2), (.3, 0, zl + .2), 0.012, 'eye', (0.40, 0.09, 0.08), self.hp)

    def solid(self, p):
        """What hair lies against: the head without its features, and the shoulders."""
        return np.minimum(self.calm.base(p), self.body.trunk(p) - 0.11)

    def build_hair(self):
        s, H, rng, h = self.s, self.head, self.rng, self.h
        V, T = self.skinV, self.skinT
        up = (V[T[:, 0], 2] > -1.3)
        T = T[up]
        if h['style'] != 'bald':
            mt = S.hair_mat('hair', rgb(h['color']), h.get('rough', 0.34), h.get('shine', 0.45), h.get('vary', 0.35))
            alt = S.hair_mat('hair2', rgb(h['grey']), 0.4, 0.4, 0.3) if h.get('grey') else None
            Vc, Tc = mesh(self.calm.base, (-1.15, -1.45, -1.3), (1.15, 1.35, 1.45), 0.025)
            for P, r in Hr.styled(self.calm, Vc, Tc, h, np.random.default_rng(7), self.solid):
                if self.s.get('hat'):  # tuck under the hat
                    ok = self.under_hat(P)
                    P = P[ok]
                if alt is not None:
                    g = np.abs(P[:, 0, 0]) > 0.56
                    g &= (P[:, 0, 1] < 0.35) & (rng.random(len(P)) < 0.75)
                    S.add_hair('greys', P[g], r, alt, self.hp); P = P[~g]
                S.add_hair('hair', P, r, mt, self.hp)
        # ---- brows
        b = s.get('brows', {})
        bc = S.hair_mat('brow', rgb(b.get('color', h.get('color', '#2A1C16'))), 0.5, 0.25, 0.3)
        th, m = b.get('thick', 1.0), self.m
        e = H.f['eye']
        for sd in (-1, 1):
            x0, x1 = e['sp'] - 0.21, e['sp'] + 0.27
            zb = e['z'] + 0.335 + b.get('y', 0)
            ex = 0.10 if (m.get('lift') == sd) else 0.0
            pts = [(sd * x0, zb - 0.02 + m['bi'] + ex * .6), (sd * (x0 + 0.17), zb + 0.045 + m['ba'] + m['bi'] * 0.45 + m['bo'] * 0.45 + b.get('arch', 0) * 0.6 + ex), (sd * (x0 + 0.33), zb + 0.045 + m['ba'] * 0.8 + m['bo'] * 0.85 + b.get('arch', 0) + ex), (sd * x1, zb - 0.045 + m['bo'] * 0.9 + ex * .6)]
            line = H.on_face(spline(pts, 30))
            n = int(520 * th * (1.3 if b.get('bushy') else 1))
            t = rng.random(n) ** 0.9
            i = np.minimum((t * 29).astype(int), 28); f = (t * 29 - i)[:, None]
            root = line[i] * (1 - f) + line[i + 1] * f
            tan = Hr.unit(line[i + 1] - line[i])
            wid = 0.044 * th * np.interp(t, [0, 0.25, 0.7, 1], [0.8, 1.0, 0.7, 0.22])
            off = rng.uniform(-1, 1, n).astype(F)
            root = root + np.stack([0 * off, 0 * off, off * wid], 1)
            nn = normals(H.base, root, 0.02)
            root = root - nn * H.base(root)[:, None]
            upz = np.interp(t, [0, 0.3, 1], [0.9, 0.25, -0.12]).astype(F) - off * 0.30
            d = Hr.unit(tan + v(0, 0, 1) * upz[:, None] + rng.normal(0, 0.10, (n, 3)).astype(F))
            L = (0.095 + 0.07 * b.get('bushy', 0)) * rng.uniform(0.7, 1.1, n).astype(F)
            k = np.linspace(0, 1, 6, dtype=F)[None, :, None]
            lift = 0.012 + 0.03 * b.get('bushy', 0)
            P = root[:, None] + d[:, None] * k * L[:, None, None] + nn[:, None] * (0.006 + lift * k * (1.2 - k * 0.8))
            S.add_hair('brow', P, 0.0075 * np.array([1, 1, 1, .9, .7, .3]), bc, self.hp)
        # ---- lashes
        la = e.get('lashes', 0)
        if la:
            lm = S.hair_mat('lash', (0.008, 0.006, 0.006), 0.5, 0.2, 0.1)
            for i, c in enumerate(H.eyes):
                sd = H.side[i]
                k = np.linspace(-0.75, 0.97, 44)
                hu = 0.72 * (m['lid'] - e.get('sleepy', 0)) * e['h']
                z = hu * (1 - np.abs(k + 0.12 * (1 - k * k)) ** 2.3) + e['tilt'] * 3 * k * 0.98
                x = k * 0.98 * e['w']
                y = -np.sqrt(np.maximum(1.05 ** 2 - x * x - z * z, 0.02))
                root = (np.stack([x * sd, y, z], 1) * H.re + c).astype(F)
                fan = np.stack([sd * (0.15 + 0.75 * k), -0.75 + 0.3 * k, 0.35 + 0 * k], 1).astype(F)
                tt = np.linspace(0, 1, 7, dtype=F)[None, :, None]
                L = (0.085 * la * np.interp(k, [-0.75, 0.3, 0.97], [0.45, 0.85, 1.15])).astype(F)[:, None, None]
                P = root[:, None] + (Hr.unit(fan)[:, None] * tt + v(0, 0, 0.8) * tt ** 2) * L
                S.add_hair('lash', P, 0.0085 * np.array([1, 1, .9, .8, .6, .4, .15]), lm, self.hp)
        # ---- beard and moustache
        fh = s.get('beard')
        if fh:
            col = rgb(fh['color']); mt = S.hair_mat('beard', col, 0.42, 0.3, 0.4)
            L, n = fh.get('len', 0.2), fh.get('n', 9000)
            sel = lambda p: H.beard_mask(p, fh.get('cheek', 0.0)) * (1.0 if not fh.get('goatee') else smooth(0.30, 0.22, np.abs(p[:, 0]))) * smooth(-0.40 - 0.1 * (fh.get('nolip', 0)), -0.50, p[:, 2] - 0.09 * (1 - fh.get('nolip', 0)))
            g = Hr.sample(V, T, sel, 200, rng); r = Hr.sample(V, T, sel, n, rng)
            if len(g):
                puff = fh.get('puff', 0.4)
                flow = lambda p, t, q: -v(0, 0, 1) * (0.7 + 0.7 * t) + normals(H.base, q, 0.02) * puff * (1 - 0.6 * t) + v(1, 0, 0) * (p[:, 0] * 0.3)[:, None] - v(1, 0, 0) * (p[:, 0] * 0.9 * t)[:, None]
                mouth = np.abs(g[:, 2] - H.mz) < 0.14
                G = Hr.grow(g, flow, L * np.where(mouth, 0.45, 1.0) * np.interp(np.abs(g[:, 0]), [0, 0.35, 0.7], [1.0, 0.85, 0.40]), H.base, lambda t, q: 0.012 + 0.12 * L * t, 10)
                P = Hr.lock(G, r, rng, 0.45 if L > 0.1 else 0.0, 0.05 * L + 0.003, 0.25)
                x = P[..., 0]; _, zu, zl = H.mouth(x / H.mw)
                lipz = np.interp(x, H.upper[:, 0], H.upper[:, 2] + H.ru * 0.6)
                hang = (P[:, :1, 2] > lipz) & (np.abs(x) < H.mw * 1.05)  # whiskers above the lip stop at it
                P[..., 2] = np.where(hang, np.maximum(P[..., 2], lipz + 0.004), P[..., 2])
                if self.m['gap'] > 0:  # keep the open mouth clear
                    P = P[~((np.abs(x) < H.mw) & (P[..., 2] < zu + 0.02) & (P[..., 2] > zl - 0.02)).any(1)]
                S.add_hair('beard', P, 0.0070 * np.interp(np.linspace(0, 1, 10), [0, .7, 1], [1, .9, .3]), mt, self.hp)
        mo = s.get('moustache')
        if mo:
            mt = S.hair_mat('mo', rgb(mo['color']), 0.42, 0.3, 0.35)
            k = mo['style']
            zt = H.tip[2] - 0.135
            zl = float(np.interp(0, H.upper[:, 0], H.upper[:, 2])) + 0.045
            zz = (zt + zl) / 2
            for sd in (-1, 1):
                w = H.mw
                sp = {'brush': [(-0.01, zz + 0.02), (0.14, zz + 0.015), (0.25, zz - 0.05), (0.31, zz - 0.13)],
                      'walrus': [(-0.02, zz + 0.02), (0.15, zz + 0.02), (0.28, zz - 0.08), (0.35, zz - 0.24)],
                      'pencil': [(0.03, zl + 0.005), (0.12, zl + 0.015), (0.21, zl - 0.02), (0.27, zl - 0.055)],
                      'trim': None, 'handlebar': [(0.015, zz + 0.01), (0.16, zz + 0.01), (0.30, zz - 0.06), (0.40, zz - 0.02), (0.44, zz + 0.10), (0.38, zz + 0.15)]}[k]
                xz = np.stack([sd * np.linspace(-0.01, w * 1.12, 22), 0.056 + np.interp(np.linspace(0, 1.12, 22), H.u, H.upper[:, 2] + H.ru * 0.6) - 0.05 * smooth(0.85, 1.12, np.linspace(0, 1.12, 22))], 1) if k == 'trim' else spline([(sd * x, z + (0.35 * m['smile'] * (x / 0.3) ** 2)) for x, z in sp or [(0, 0)]], 22)
                rr, tp, nn = {'brush': (0.068, (0.75, 1, 0.8, 0.25), 1500), 'walrus': (0.095, (0.7, 1, 0.95, 0.35), 2600), 'pencil': (0.017, (0.6, 1, 0.8, 0.3), 420), 'trim': (0.042, (0.7, 1, 1, 0.8, 0.5), 1300), 'handlebar': (0.062, (0.75, 1, 0.75, 0.38, 0.22, 0.12), 1500)}[k]
                line = raycast_front(H.sculpt, xz)
                if k == 'handlebar':
                    line[12:, 1] = np.minimum(line[12:, 1], line[11, 1] + 0.05)
                line = line - v(0, 1, 0) * (rr * 0.45 * np.interp(np.linspace(0, 1, 22), np.linspace(0, 1, len(tp)), tp))[:, None].astype(F)
                P = Hr.bundle(line, nn, rr, rng, tp, 0.8, 0.75)
                P = P + rng.normal(0, 0.006, (nn, 1, 3)) * np.linspace(0, 1, 22)[None, :, None]
                S.add_hair('mo', P, 0.0070 * np.interp(np.linspace(0, 1, 22), [0, .8, 1], [1, .9, .3]), mt, self.hp)

    # ================================================================ clothes
    def build_clothes(self):
        o = self.s['outfit']; B = self.body
        k = o['type']
        lo, hi = (-2.55, -1.75, -4.1), (2.55, 1.0, -0.75)
        T = B.trunk
        col = o['color']
        gar = o.get('mat', 'cloth')
        off = {'puffer': 0.15, 'coat': 0.09, 'hoodie': 0.09, 'jacket': 0.09, 'cardigan': 0.08, 'suit': 0.075, 'shirt': 0.05, 'blouse': 0.045, 'dress': 0.035}[k]
        f1 = o.get('fold', 1.0)
        arms = B.arms

        def shade(p, base):
            return base

        def pattern(p, base):
            c = np.tile(rgb(base), (len(p), 1))
            pt = o.get('pattern')
            if not pt:
                return c * (1 + 0.05 * noise(p, 5, 8))[:, None]
            pc = rgb(o['pcolor'])
            u, z = p[:, 0], p[:, 2]
            on_arm = np.minimum(B.sleeve(p, 0), B.sleeve(p, 1)) < T(p) - 0.02
            # on sleeves measure across the arm instead of across the chest
            for i in (0, 1):
                s, e, w = arms[i]
                near = on_arm & (np.sign(p[:, 0]) == (-1 if i == 0 else 1))
                hseg = np.where((length(p - (s + e) / 2) < length(p - (e + w) / 2))[:, None], (e - s) / np.linalg.norm(e - s), (w - e) / np.linalg.norm(w - e))
                rel = p - e
                across = rel[:, 0] * hseg[:, 2] - rel[:, 2] * hseg[:, 0]
                along = np.einsum('ij,ij->i', rel, hseg)
                u = np.where(near, -across, u); z = np.where(near, along, z)
            tri = lambda a, w: np.abs(((a / w) % 1) - 0.5) * w
            if pt == 'pinstripe':
                kk = smooth(0.013, 0.005, tri(u, 0.125))
            elif pt == 'stripe':
                kk = smooth(0.05, 0.045, tri(z, 0.2))
            elif pt == 'check':
                kk = 0.45 * (smooth(0.012, 0.006, tri(u, 0.26)) + smooth(0.012, 0.006, tri(z, 0.26))) + 0.10 * (np.sin(u * 95) * np.sin(z * 95) > 0)
            elif pt == 'tweed':
                kk = 0.28 * (np.sin((u + z) * 80) * np.sin((u - z) * 80) > 0) + 0.18 * (noise(p, 40, 4) > 0.4)
            elif pt == 'floral':
                kk = np.zeros(len(p)); g = 0.34
                rngf = np.random.default_rng(3)
                for ox, oz, sz in ((0, 0, 0.105), (0.17, 0.17, 0.075)):
                    a, b = (u - ox) / g, (z - oz) / g
                    ia, ib = np.round(a), np.round(b)
                    dx, dz = (a - ia) * g, (b - ib) * g
                    rr = np.hypot(dx, dz); an = np.arctan2(dz, dx) + ia * 2.1 + ib * 1.3
                    kk = np.maximum(kk, smooth(0.008, -0.004, rr - sz * (0.62 + 0.38 * np.cos(an * 5))))
                    c = np.where((rr < sz * 0.22)[:, None], rgb('#E8B040'), c); kk = np.where(rr < sz * 0.22, 0, kk)
            else:
                kk = 0
            return c + (pc - c) * np.clip(kk, 0, 1)[:, None]

        short = o.get('short')
        def cloth(p):
            d = T(p) - off
            a = None
            for i in (0, 1):
                x = B.sleeve(p, i, off * 0.7, -0.10)
                if short:
                    s, e, _ = arms[i]
                    ax = (e - s) / np.linalg.norm(e - s)
                    x = capsule(p, s, s + ax * 0.62, B.arm + 0.13, B.arm + 0.10); x = smax(x, (p - s) @ ax - 0.60, 0.03)
                a = x if a is None else np.minimum(a, x)
                # creases bunch at the elbow
                e = arms[i][1]; w = arms[i][2]
                if not short and w[2] > -3.6:  # square end for the cuff
                    fa = (w - e) / np.linalg.norm(w - e)
                    a = np.where(np.sign(p[:, 0]) == (-1 if i == 0 else 1), smax(a, (p - w) @ fa, 0.03), a)
                near = np.exp(-(length(p - e) / 0.55) ** 2)
                a = a + 0.040 * f1 * near * np.sin((p @ v(2.0, 1.0, 14.0)) + 3 * noise(p, 2.2, 5))
            d = smin(d, a, 0.13)
            if k != 'puffer':  # armhole seam
                d = d + 0.013 * np.exp(-((T(p) - off - a) / 0.012) ** 2) * (p[:, 2] < -1.7)
            d = d + f1 * 0.016 * noise(p * v(2.2, 1, 0.9), 2.6, 7)
            for sd, fr, am in ((21, 1.5, 0.026), (22, 2.6, 0.015)):  # sharp little valleys between soft folds
                d = d + f1 * am * np.exp(-(noise(p * v(1.5, 1.0, 0.8) + v(0.35, 0, 0) * p[:, 2:3], fr, sd) / 0.13) ** 2) * smooth(-1.55, -2.0, p[:, 2])
            # pull lines from the armpit
            ax = np.abs(p[:, 0])
            arm = np.exp(-(((ax - B.sh + 0.10) / 0.24) ** 2 + ((p[:, 2] + 2.75) / 0.42) ** 2))
            d = d + f1 * 0.020 * arm * np.sin(p[:, 2] * 17 + ax * 14)
            d = np.minimum(d, T(p) - (0.066 if o.get('collar') == 'turtleneck' else 0.046))  # never let a shirt poke through
            if k == 'puffer':
                w = 0.36
                phz = ((p[:, 2] + 0.10 * ax) / w) % 1
                d = d - 0.085 * np.sqrt(np.maximum(np.sin(np.pi * phz), 0)) + 0.03 + 0.012 * noise(p, 9, 2)
            return d

        z = p2 = None
        x_ = lambda p: np.abs(p[:, 0])
        top = lambda p, zc=-1.40, tilt=0.35: (p[:, 2] - (zc + tilt * (p[:, 1] - 0.15))) * 0.9
        prism = lambda p, poly: np.maximum(poly2(x_(p), p[:, 2], poly), p[:, 1] - 0.10)
        V_ = o.get('vee', -2.80)
        Vp = [(-0.5, -0.9), (0.40, -0.9), (0.37, -1.42), (0.0 + 0.02, V_), (-0.5, V_)]
        piece = lambda name, fn, h=0.017, mat=gar, c=col: self.part(name, fn, lo, hi, h, mat, c)
        pat = lambda p: pattern(p, col)
        dk = lambda c, m=0.8: tuple(rgb(c) * m)

        # ---- shirts and necks under the outer layer
        sc = o.get('shirt')
        neckwear = o.get('collar')
        if sc and k in ('suit', 'coat', 'cardigan', 'jacket', 'puffer', 'hoodie'):
            zc = {'turtleneck': -1.02, 'crew': -1.36, 'shirt': -1.36, 'open': -1.62}.get(neckwear, -1.36)
            offs = 0.05 if neckwear == 'turtleneck' else 0.03
            ribs = (lambda p: 0.006 * np.sin(np.arctan2(p[:, 0], -p[:, 1]) * 60) * (p[:, 2] > -1.48)) if neckwear in ('turtleneck', 'crew') else (lambda p: 0)
            Vn = [(-0.5, -0.9), (0.33, -0.9), (0.30, -1.28), (0.02, -1.98), (-0.5, -1.98)]

            def under(p):
                d = smax(T(p) - offs + ribs(p), top(p, zc, 0.10 if neckwear == 'turtleneck' else 0.3), 0.04)
                if neckwear == 'turtleneck':
                    d = smin(d, smax(np.abs(T(p) - 0.075) - 0.035, np.abs(p[:, 2] + 1.20) - 0.14, 0.05), 0.02)
                if neckwear == 'crew':
                    d = smin(d, smax(np.abs(T(p) - 0.04) - 0.025, np.abs(p[:, 2] - 0.3 * (p[:, 1] - 0.15) + 1.44) - 0.06, 0.03), 0.01)
                if neckwear == 'open':
                    d = smax(d, -prism(p, Vn), 0.02)
                return d
            self.part('shirt', under, lo, hi, 0.018, o.get('smat', 'cloth'), sc)
        if neckwear in ('shirt', 'open'):
            cc = o.get('collarc', sc or col)
            y = 0.0 if neckwear == 'shirt' else 0.16
            leaf = [(0.015 + y * 1.2, -1.42 - y * 0.4), (0.20 + y * 0.6, -1.20), (0.40, -1.10), (0.56, -1.36), (0.33 + y * 0.9, -1.76 - y * 0.2)]

            def collar(p):
                t = T(p)
                band = smax(np.abs(t - 0.055) - 0.022, np.abs(p[:, 2] - 0.42 * (p[:, 1] - 0.1) + 1.21) - 0.13, 0.03)
                band = np.maximum(band, -(p[:, 1] + 0.12)) if neckwear == 'open' else np.maximum(band, -(p[:, 1] + 0.30))
                return smin(region_front(p, leaf, 0.115, 0.036, t, 0.025), band, 0.02)
            self.part('collar', collar, (-0.8, -1, -2.1), (0.8, 1, -0.8), 0.0125, o.get('smat', 'cloth'), (lambda p: pattern(p, cc)) if k in ('shirt',) else cc)
        if o.get('tie'):
            blade = [(-0.055, -1.56), (0.055, -1.56), (0.16, -2.75), (0, -3.0), (-0.16, -2.75)]
            knot = [(-0.105, -1.40), (0.105, -1.40), (0.062, -1.62), (-0.062, -1.62)]
            tc = rgb(o['tie']); ts = rgb(o.get('tiestripe', o['tie']))

            def tcol(p):
                q = (p[:, 0] * 0.8 + p[:, 2]) / 0.20
                kk = smooth(0.16, 0.12, np.abs(q % 1 - 0.5))
                return tc + (ts - tc) * kk[:, None]
            self.part('tie', lambda p: smin(region_front(p, blade, 0.075, 0.05, T(p), 0.045, False), region_front(p, knot, 0.13, 0.10, T(p), 0.07, False), 0.015), (-0.4, -1.4, -3.2), (0.4, 0.2, -1.2), 0.0125, 'silk', tcol)
        if o.get('bowtie'):
            y = float(raycast_front(T, [[0, -1.48]])[0, 1]) - 0.13

            def bow(p):
                q = p - v(0, y, -1.49); a = np.abs(q[:, 0])
                w = 0.055 + 0.085 * smooth(0.02, 0.30, a)
                d = smax(np.maximum(np.abs(q[:, 2]) - w, a - 0.33), np.abs(q[:, 1] - 0.35 * a * a) - 0.05, 0.05) + 0.006 * np.sin(q[:, 2] * 70) * smooth(0.2, 0.05, a)
                return smin(d * 0.8, box(q, (0, -0.03, 0), (0.055, 0.055, 0.065), 0.03), 0.01)
            self.part('bow', bow, (-0.45, -1.2, -1.75), (0.45, 0.2, -1.2), 0.011, 'silk', o['bowtie'])

        # ---- outer garments
        if k in ('suit', 'coat'):
            wd = 1.0 if k == 'suit' else 1.18
            lap = [(0.30, -1.18), (0.50, -1.24), (0.70 * wd, -1.58), (0.55 * wd, -1.70), (0.80 * wd, -1.78), (0.66 * wd, -2.20), (0.05, V_ - 0.06), (0.015, V_ - 0.02), (0.31, -1.55)]
            piece('jacket', lambda p: smax(smax(cloth(p), top(p, -1.36), 0.03), -prism(p, Vp), 0.02), 0.0165, gar, pat)

            def lapel(p):
                t = T(p)
                d = region_front(p, lap, off + 0.045, 0.045, t, 0.03)
                roll = smax(np.abs(t - off - 0.03) - 0.035, np.abs(p[:, 2] - 0.55 * (p[:, 1] - 0.15) + 1.30) - 0.15, 0.03)
                d = smin(d, np.maximum(np.maximum(roll, -(p[:, 1] + 0.10)), x_(p) - 0.66), 0.03)
                notch = np.abs(p[:, 2] + 1.40 + 0.42 * x_(p)) + 0.6 * smooth(0.5, 0.3, x_(p))  # seam between collar and lapel
                return d + 0.012 * np.exp(-(notch / 0.018) ** 2)
            piece('lapel', lapel, 0.0135, o.get('lapelmat', gar), (lambda p: np.tile(rgb(o['lapel']), (len(p), 1))) if o.get('lapel') else lambda p: pattern(p, col) * 0.92)
            if o.get('square'):
                q0 = raycast_front(lambda p: cloth(p), [[-0.80 * self.body.sh / 1.2, -2.33]])[0]
                sx, sz = float(q0[0]), float(q0[2]) - 0.05
                peaks = [(sx + x, sz + zz) for x, zz in [(-0.14, -0.04), (-0.14, 0.06), (-0.04, 0.17), (0.04, 0.085), (0.12, 0.10), (0.12, -0.04)]]
                self.part('square', lambda p: smax(np.abs(cloth(p) - 0.018) - 0.020, poly2(p[:, 0], p[:, 2], peaks), 0.015), q0 - .35, q0 + .35, 0.0105, 'silk', o['square'])
                self.part('pocket', lambda p: box(p, q0 + v(-0.005, -0.012, -0.085), (0.165, 0.045, 0.035), 0.012, rot(y=3)), q0 - .3, q0 + .3, 0.012, gar, tuple(rgb(col) * 0.75))
        elif k == 'cardigan':
            piece('knit', lambda p: smax(smax(cloth(p), top(p, -1.34), 0.05), -prism(p, Vp), 0.03), 0.0165, 'knit', pat)

            def band(p):
                e = poly2(x_(p), p[:, 2], Vp)
                t = T(p)
                d = smax(np.abs(t - off - 0.02) - 0.040, np.maximum(np.abs(e - 0.055) - 0.075, p[:, 1] - 0.12), 0.04)
                back = smax(np.abs(t - off - 0.02) - 0.040, np.abs(p[:, 2] - 0.35 * (p[:, 1] - 0.15) + 1.33) - 0.09, 0.04)
                d = smin(d, np.maximum(back, -(p[:, 1] + 0.10)), 0.03)
                return d + 0.007 * np.sin(p[:, 2] * 85)
            piece('band', band, 0.0135, 'knit', o.get('trim', col))
        elif k in ('jacket', 'puffer'):
            z0 = o.get('zip', -2.35)
            Vj = [(-0.5, -0.8), (0.50, -0.8), (0.36, -1.35), (0.015, z0), (-0.5, z0)]
            piece('jacket', lambda p: smax(smax(cloth(p), top(p, -1.42), 0.05), -prism(p, Vj), 0.03), 0.0165, o.get('mat', 'nylon' if k == 'puffer' else 'cloth'), pat)

            def stand(p):
                t = T(p); e = poly2(x_(p), p[:, 2], [(-0.5, -0.6), (0.62, -0.6), (0.30, -1.45), (0.02, z0 - 0.02), (-0.5, z0)])
                h2 = 0.20 if k == 'jacket' else 0.24
                w = (0.045 if k == 'jacket' else 0.085)
                d = smax(np.abs(t - off - 0.05 - 0.10 * smooth(-1.5, -1.0, p[:, 2])) - w, np.abs(p[:, 2] - 0.42 * (p[:, 1] - 0.15) + 1.27) - h2, w * 0.9)
                d = np.maximum(d, -np.maximum(e, p[:, 1] - 0.1))
                d = smax(d, x_(p) - 0.86, 0.04)
                if k == 'jacket' and o.get('rib'):
                    d = d + 0.005 * np.sin(np.arctan2(p[:, 0], 0.15 - p[:, 1]) * 80)
                return d
            piece('stand', stand, 0.0145, 'knit' if o.get('rib') else o.get('mat', 'nylon' if k == 'puffer' else 'cloth'), o.get('trim', col))
            edge = lambda p: np.maximum(np.hypot(poly2(x_(p), p[:, 2], Vj) - 0.012, T(p) - off - 0.03) - 0.024 + 0.008 * np.sin(p[:, 2] * 130), p[:, 1] - 0.0)
            piece('zip', edge, 0.0125, 'metal', o.get('zipc', '#C9B48A'))
            piece('zipline', lambda p: smax(box(p, (0, -0.9, (z0 - 4.2) / 2), (0.022, 0.9, (4.2 + z0) / 2), 0.01), np.abs(T(p) - off - (0.04 if k == 'puffer' else 0.0)) - 0.02, 0.01), 0.0125, 'metal', o.get('zipc', '#C9B48A'))
            if o.get('yoke'):
                piece('yoke', lambda p: smax(np.abs(cloth(p) + 0.0) - 0.012, np.abs(p[:, 2] + 2.42 - 0.25 * x_(p)) - 0.075, 0.01), 0.0135, 'cloth', o['yoke'])
        elif k == 'hoodie':
            piece('hoodie', lambda p: smax(cloth(p), top(p, -1.46), 0.05), 0.0165, gar, pat)
            if not self.s.get('hat', {}).get('kind') == 'hood':
                def roll(p):
                    q = p - v(0, 0.22, -1.44)
                    q = q @ rot(x=16)
                    a = np.hypot(q[:, 0], q[:, 1] * 1.05) - 0.50
                    th = smooth(-0.45, 0.5, q[:, 1])
                    d = np.hypot(a, q[:, 2] / 1.25) - (0.115 + 0.11 * th)
                    return d * 0.85 + 0.014 * np.sin(np.arctan2(q[:, 0], q[:, 1]) * 7 + 2 * a * 10)
                piece('hoodroll', roll, 0.0165, gar, pat)
            for s in (-1, 1):
                xz = spline([(s * 0.17, -1.62), (s * 0.20, -1.95), (s * 0.16, -2.35)], 14)
                L = raycast_front(cloth, xz) - v(0, 0.02, 0)
                self.part('cord', lambda p: chain(p, L, [0.021] * 14), (-.5, -1.6, -2.7), (.5, .2, -1.4), 0.011, 'cloth', o.get('trim', '#E8DCC4'))
                self.part('tip', lambda p: capsule(p, L[-1], L[-1] - v(0, 0, 0.09), 0.026), (-.5, -1.6, -2.7), (.5, .2, -2.2), 0.011, 'metal', GOLD)
        elif k in ('shirt', 'blouse'):
            Vs = [(-0.5, -0.9), (0.40, -0.9), (0.33, -1.42), (0.015, V_), (-0.5, V_)]
            piece('shirt', lambda p: smax(smax(cloth(p), top(p, -1.40), 0.03), -prism(p, Vs), 0.02), 0.0165, gar, pat)
            if o.get('pan'):  # round collar
                r = spline([(0.02, -1.50), (0.24, -1.30), (0.42, -1.12), (0.68, -1.36), (0.72, -1.62), (0.50, -1.82), (0.22, -1.80), (0.06, -1.66), (0.02, -1.50)], 40)[:-1]
                fn = lambda p: smin(region_front(p, r, off + 0.03, 0.035, T(p), 0.03), np.maximum(smax(np.abs(T(p) - off - 0.02) - 0.02, np.abs(p[:, 2] - 0.4 * (p[:, 1] - 0.15) + 1.34) - 0.10, 0.03), -(p[:, 1] + 0.05)), 0.03)
                tr = rgb(o['trim'])
                piece('pan', fn, 0.0125, 'cloth', lambda p: rgb(o['pan']) + (tr - rgb(o['pan'])) * (smooth(0.020, 0.008, np.abs(poly2(x_(p), p[:, 2], r) + 0.030)) * (p[:, 1] < 0.1))[:, None])
            for zz in np.arange(V_ - 0.12, -3.6, -0.36):
                c = raycast_front(cloth, [[0.0, zz]])[0]
                self.part('btn', lambda p: ell(p, c, (0.038, 0.022, 0.038)), c - .08, c + .08, 0.010, 'pearl', o.get('button', '#F0E6D4'))
        elif k == 'dress':
            neck = [(-0.5, -0.5), (1.6, -0.5), (1.30, -1.80), (0.75, -2.12), (0.32, -2.30), (0.0, -2.24), (-0.5, -2.24)]
            piece('dress', lambda p: smax(smax(T(p) - off, poly2(x_(p), p[:, 2], neck) * -1, 0.03), p[:, 2] + 1.7, 0.03), 0.0165, gar, pat)
        if o.get('buttons'):
            for zz in o['buttons']:
                c = raycast_front(cloth, [[0.07, zz]])[0]
                self.part('btn', lambda p: ell(p, c, (0.055, 0.03, 0.055)) + 0.008 * np.exp(-(np.hypot(p[:, 0] - c[0], p[:, 2] - c[2]) / 0.03) ** 2), c - .1, c + .1, 0.011, 'plastic', o.get('button', '#2A1A12'))
        self.cloth = cloth if k != 'dress' else (lambda p: T(p) - off)
        # ---- cuffs
        if not short and k != 'dress':
            for i, (s, e, w) in enumerate(arms):
                if w[2] < -3.6:
                    continue
                ax = (w - e) / np.linalg.norm(w - e)
                r = B.arm * 0.62 + off * 0.7
                c2 = o.get('cuff', sc if k in ('suit', 'coat') else o.get('trim'))
                if c2:
                    self.part('cuff', lambda p: smax(capsule(p, w - ax * 0.15, w + ax * 0.10, r - 0.012 if k in ('suit', 'coat') else r + 0.02) + (0.007 * np.sin(p @ np.cross(ax, v(0, 1, 0)).astype(F) * 90) if gar == 'knit' or k in ('hoodie', 'jacket', 'cardigan') else 0), np.abs((p - w) @ ax - 0.0) - 0.085, 0.03), w - .5, w + .5, 0.013, 'cloth', c2)

    # ================================================================ hands
    def build_hands(self):
        s = self.s; pose = s.get('pose', 'down')
        A = self.body.arms
        size = s.get('hand', 1.0); slim = s.get('slim', 1.0)
        L, Rr = A[0][2], A[1][2]
        sets = {
            'down': [],
            'rest': [(0, L + v(0.05, -0.05, 0.02), (0.90, -0.30, 0.10), (0.05, 0.85, -0.50), 'relax'), (1, Rr + v(-0.05, 0.03, -0.02), (-0.92, -0.10, 0.06), (0, 0.85, -0.5), 'relax')],
            'hold': [(0, L + v(0.02, -0.02, 0.06), (0.34, -0.10, 0.93), (0.72, -0.62, 0.0), s.get('grip', 'pinch'))],
            'holdR': [(1, Rr + v(-0.02, -0.02, 0.06), (-0.34, -0.10, 0.93), (-0.72, -0.62, 0.0), s.get('grip', 'pinch'))],
            'present': [(0, L, (0.12, -1.0, 0.10), (0.80, 0.10, 0.60), 'wrap'), (1, Rr, (-0.12, -1.0, 0.10), (-0.80, 0.10, 0.60), 'wrap')],
            'camera': [(0, L + v(0.02, -0.02, 0.02), (0.95, -0.02, 0.30), (0.0, 1.0, 0.0), 'relax'), (1, Rr + v(0, -0.03, 0.06), (-0.10, -0.12, 1.0), (-0.12, -1.0, 0.0), 'open')],
            'wave': [(1, Rr + v(0, -0.03, 0.06), (-0.10, -0.12, 1.0), (-0.12, -1.0, 0.0), 'open')],
            'chin': [(0, L + v(0.02, -0.03, 0.02), (0.92, -0.22, 0.10), (0.05, 0.85, -0.50), 'relax'), (1, Rr + v(-0.0, 0.0, 0.06), (-0.42, 0.10, 0.90), (-0.35, 0.90, -0.2), 'pinch')],
        }[pose]
        self.hands = []
        bare = bool(s['outfit'].get('short')) or s['outfit']['type'] == 'dress'
        for i, w, f, n, grip in sets:
            R = aim(f, n).astype(F)
            h = Hand(grip, 1.12 * size, slim, bool(i), self.forearm(i, R, w, bare))
            e = S.empty('hand'); e.parent = self.bp; e.matrix_basis = m4(R, w)
            pts = np.vstack([h.arm[0], [(-.45, -.50, -.10), (.45, .15, 1.0)]])
            V, T = mesh(h.sdf, pts.min(0) - 0.12 - 0.25 * bare, pts.max(0) + 0.12 + 0.25 * bare, 0.0105 / self.q)
            S.add_mesh('hand', V, T, self.mat('skin'), h.paint(V, None, s['face']['skin'], s.get('polish')), e)
            self.hands.append((h, R, w, e))
            for j, (fi, kind, c) in enumerate(s.get('rings', [])):
                if (j % 2 == i) or len(sets) == 1:
                    ct, d = h.ring_at(fi)
                    if h.mir: ct, d = ct * [-1, 1, 1], d * [-1, 1, 1]
                    ct = ct * h.k
                    up = np.array([0, d[2], -d[1]]); up /= np.linalg.norm(up)
                    M = np.stack([np.cross(d, up), d, up], 1).astype(F)
                    rr = 0.050 * h.k * slim
                    self.part('band', lambda p: torus((p - v(*ct)) @ M, (0, 0, 0), rr, 0.016), ct - .16, ct + .16, 0.0085, 'metal', kind, e)
                    if c:
                        self.gem(ct + up * (rr + 0.022), 0.040, c, e, M)

    def forearm(self, i, R, w, bare):
        """The arm behind the wrist in the hand's space: a short piece that ends inside a sleeve, or the whole arm when it is bare."""
        S0, E, W = self.body.arms[i]
        k = 1.12 * self.s.get('hand', 1.0) * (0.45 + 0.55 * self.s.get('slim', 1.0))
        t = lambda a: E + (w - E) * a
        if not bare:
            P, r = [w, t(0.80), t(0.62)], [0.088 * k, 0.100 * k, 0.115 * k]
        else:
            b = self.body.arm * 0.68
            P, r = [w, t(0.82), t(0.45), t(0.15), E, (S0 + E) / 2, S0], [0.088 * k, 0.100 * k, b * 0.92, b, b * 0.95, b * 1.08, b * 1.15]
        return (np.array(P, F) - w) @ R, r

    def gem(self, c, r, color, parent, M=None, stretch=(1, 1, 1)):
        """A faceted stone, crown up along local z."""
        a = np.arange(8) / 8 * 2 * np.pi
        ring = lambda R, z, o=0: np.stack([np.cos(a + o) * R, np.sin(a + o) * R, 0 * a + z], 1)
        V = np.vstack([ring(0.6, 0.42), ring(1, 0.12, np.pi / 8), [[0, 0, 0.42]], [[0, 0, -0.8]]]) * r * np.array(stretch)
        T = []
        for i in range(8):
            j = (i + 1) % 8
            T += [(16, i, j), (i, 8 + i, j), (j, 8 + i, 8 + j), (17, 8 + j, 8 + i)]
        V = V.astype(F)
        if M is not None:
            V = V @ np.asarray(M, F).T
        V = V + v(*c)
        T = np.array(T)
        V2 = V[T].reshape(-1, 3); T2 = np.arange(len(V2)).reshape(-1, 3)
        k = self.rng.uniform(0.55, 1.7, len(T)).repeat(3)[:, None]
        ob = S.add_mesh('gem', V2, T2, self.mat('gem'), np.clip(rgb(color) * k, 0, 1), parent)
        ob.data.polygons.foreach_set('use_smooth', np.zeros(len(ob.data.polygons), bool))
        return ob

    # ================================================================ hats
    def under_hat(self, P):
        h = self.s['hat']; k = h['kind']
        if k == 'hood':
            n = P.shape[1]
            return (self.hood_inner(P.reshape(-1, 3)).reshape(-1, n).max(1) < 0.03)
        zz = h.get('z', 0.42) + 0.10
        root = P[:, 0]
        return root[:, 2] < zz - 0.12 + 0.30 * np.maximum(root[:, 1] * -0.3, -0.4)

    def hood_inner(self, p):
        return ell(p, (0, 0.12, 0.10), (0.875 * self.head.f['w'], 1.01, 1.05))

    def acc_hat(self):
        h = self.s['hat']; H = self.head; w = H.f['w']; c = h['color']; z0 = h.get('z', 0.42)
        dome = lambda p, g: ell(p, (0, 0.12, 0.34), (0.75 * w + g, 0.90 + g, 0.80 + g + h.get('tall', 0)))
        plane = lambda p: z0 + 0.10 * -p[:, 1]
        lo, hi = (-1.6, -2.0, -0.4), (1.6, 1.7, 1.75)
        k = h['kind']
        if k == 'beanie':
            rib = lambda p: 0.014 * np.sin(np.arctan2(p[:, 0], p[:, 1] - 0.12) * 44)
            self.part('beanie', lambda p: smax(dome(p, 0.10) + rib(p), plane(p) - p[:, 2], 0.04), lo, hi, 0.0155, 'knit', c, self.hp)
            self.part('cuff', lambda p: smax(np.abs(dome(p, 0.13)) - 0.05 + rib(p), np.abs(p[:, 2] - plane(p) - 0.13) - 0.16, 0.06), lo, hi, 0.0145, 'knit', h.get('trim', c), self.hp)
        elif k == 'cap':
            back = h.get('back')
            sg = 1 if back else -1

            def cap(p):
                d = smax(dome(p, 0.075), plane(p) - 0.02 - p[:, 2], 0.03)
                th = np.arctan2(p[:, 0], p[:, 1] - 0.12)
                return d + 0.010 * np.exp(-((((th / (np.pi / 3)) + 0.5) % 1 - 0.5) / 0.018) ** 2)
            self.part('cap', lambda p: np.minimum(cap(p), sphere(p, (0, 0.12, 1.22), 0.05)), lo, hi, 0.0145, 'cloth', c, self.hp)

            def bill(p):
                q = p - v(0, sg * 0.72 + 0.04, z0 + 0.075)
                yy = q[:, 1] * sg
                edge = np.hypot(q[:, 0] / 0.66, (yy) / 0.78) - 1
                surf = q[:, 2] + 0.55 * q[:, 0] ** 2 + 0.10 * yy + 0.05
                return smax(np.abs(surf) - 0.022, np.maximum(edge * 0.6, -yy - 0.30), 0.02) * 0.8
            self.part('bill', bill, lo, hi, 0.0145, 'cloth', h.get('trim', c), self.hp)
            if h.get('badge'):
                q = raycast_front(lambda p: dome(p, 0.075), [[0, z0 + 0.36]], -2)[0]
                Rm = rot(x=-22)
                self.part('badge', lambda p: smax(np.abs(sphere(p, q + v(0, 0.13, 0), 0.19)) - 0.03, length((p - q) * v(1, 0, 1)) - 0.13, 0.02), q - .3, q + .3, 0.0125, 'metal', h['badge'], self.hp)
        elif k in ('bucket', 'fedora'):
            fed = k == 'fedora'
            up = 0.12 if fed else 0.0

            def crown(p):
                d = smax(dome(p, 0.085), plane(p) - p[:, 2], 0.03)
                if fed:
                    d = smax(d, -capsule(p, (0, -0.55, 1.34), (0, 0.6, 1.30), 0.13, 0.16), 0.15)
                    for s in (-1, 1): d = smax(d, -sphere(p, (s * 0.60, -0.72, 1.10), 0.24), 0.16)
                return d

            def brim(p):
                q = p - v(0, 0.12, 0); rx, ry = 0.75 * w + 0.07, 0.97
                rr = np.hypot(q[:, 0] / rx, q[:, 1] / ry)
                wd = (rr - 1) * 0.85
                W = h.get('brim', 0.38)
                surf = p[:, 2] - plane(p) + (0.62 * wd if not fed else -0.55 * wd * wd * 2 * smooth(0.3, 1.2, np.abs(q[:, 0])) + 0.12 * wd * smooth(0, -1, q[:, 1]) * 2) - 0.02
                return smax(np.abs(surf) - 0.022, np.maximum(wd - W, -0.05 - wd), 0.03) * 0.75 + (0.004 * np.sin(wd * 110) if not fed else 0)
            mt = 'felt' if fed else 'cloth'
            self.part('crown', crown, lo, hi, 0.0155, mt, c, self.hp)
            self.part('brim', brim, lo, hi, 0.0145, mt, c, self.hp)
            self.part('hatband', lambda p: smax(np.abs(dome(p, 0.10)) - 0.022, np.abs(p[:, 2] - plane(p) - 0.10) - 0.075, 0.02), lo, hi, 0.0145, 'silk', h.get('trim', '#2A1A12'), self.hp)
        elif k == 'hood':
            def hood(p):
                x = np.abs(p[:, 0])
                out = ell(p, (0, 0.16, 0.12), (0.97 * w, 1.08, 1.16))
                out = smin(out, chain(p, [(0, 0.22, -0.55), (0, 0.18, -1.15), (0, 0.16, -1.62)], [0.74, 0.76, 0.98], 0.1), 0.35)
                out = smin(out, ell(p, (0, 0.10, 1.02), (0.36, 0.85, 0.30)), 0.4)
                hole = smin(ell(p, (0, -1.05, -0.10), (0.69 * w, 1.05, 0.97)), ell(p, (0, -1.05, -1.05), (0.40, 0.85, 0.62)), 0.35)
                inner = smin(self.hood_inner(p), capsule(p, (0, 0.2, -0.6), (0, 0.15, -1.8), 0.58, 0.70), 0.3)
                fold = (0.022 * np.sin(p[:, 2] * 6 + x * 6 + 2.4 * noise(p, 1.6, 4)) + 0.02 * noise(p, 3.0, 9)) * smooth(0.7, -0.6, p[:, 2])
                d = smax(smax(out + fold, -hole, 0.10), -inner, 0.05)
                d = smax(d, -1.86 + 0.35 * x - p[:, 2], 0.12)
                return d + 0.010 * np.exp(-((hole - 0.115) / 0.014) ** 2)
            self.part('hood', hood, (-1.6, -1.6, -2.2), (1.6, 1.8, 1.7), 0.0165, self.s['outfit'].get('mat', 'cloth'), c, self.hp)

    # ================================================================ things to wear
    def acc_glasses(self, shape='round', color=GOLD, on_head=False, cord=None, size=1.0, dark=False, thick=0.020, metal=True, low=0.0, gradient=None):
        H = self.head; e = H.f['eye']
        re = H.re * size
        out = {
            'round': [(math.cos(a) * 1.20, math.sin(a) * 1.18) for a in np.linspace(0, 6.283, 28, endpoint=False)],
            'square': [(1.28, 0.95), (0.4, 1.02), (-0.6, 1.0), (-1.12, 0.85), (-1.18, 0.0), (-0.98, -0.85), (-0.2, -1.02), (0.7, -0.98), (1.22, -0.70), (1.36, 0.15)],
            'cat': [(1.78, 1.28), (0.8, 1.02), (-0.4, 0.88), (-1.10, 0.55), (-1.12, -0.25), (-0.65, -0.88), (0.2, -0.98), (1.0, -0.70), (1.42, 0.05)],
            'half': [(1.18, 0.16), (0.0, 0.12), (-1.14, 0.16), (-1.12, -0.35), (-0.65, -0.86), (0.1, -0.98), (0.8, -0.80), (1.18, -0.30)],
            'aviator': [(1.30, 0.80), (0.2, 0.92), (-0.95, 0.80), (-1.10, 0.20), (-0.80, -0.75), (0.0, -1.12), (0.90, -0.85), (1.40, 0.0)],
        }[shape]
        y0 = min(H.eyes[0][1], H.eyes[1][1]) - H.re - 0.085
        cz = e['z'] + low
        par = self.hp
        if on_head:
            par = S.empty('up'); par.parent = self.hp
            z1 = on_head if isinstance(on_head, float) else 0.80
            q = raycast_front(self.head.base, [[0, z1]])[0]
            a = math.radians(-34)
            par.matrix_basis = Matrix.Translation((0, q[1] - 0.17, z1 + 0.02)) @ Matrix.Rotation(a, 4, 'X') @ Matrix.Translation((0, -y0, -cz))
        mt = 'metal' if metal else 'plastic'
        for sd in (-1, 1):
            pts = np.array([(sd * (e['sp'] * 1.0 + x * re), y0 + 0.10 * max(x, 0) ** 2 * re * 1.2, cz + z * re) for x, z in out], F)
            loop = pts if shape == 'round' else spline(np.vstack([pts[-1:], pts, pts[:2]]), 40)
            if shape == 'round': loop = np.vstack([loop, loop[:1]])
            lo, hi = loop.min(0) - 0.1, loop.max(0) + 0.1
            self.part('rim', lambda p: curve_dist(p, loop)[0] - thick, lo, hi, 0.0095, mt, color, par)
            # lens
            c = pts.mean(0); n = len(loop)
            V = np.vstack([[c - v(0, 0.02, 0)], loop]); T = np.array([(0, i + 1, i + 2) for i in range(n - 1)])
            S.add_mesh('lens', V, T, self.mat('dark' if dark else 'glass'), np.tile(rgb(gradient) if gradient else (v(0.01, 0.01, 0.012) if dark else v(0.8, 0.9, 0.9)), (len(V), 1)), par)
            # arm back to the ear
            ox = pts[np.argmax(np.abs(pts[:, 0]))]
            hinge = v(ox[0], ox[1] + 0.02, cz + (0.55 if shape != 'half' else 0.12) * re)
            ear = v(sd * (H.earx + 0.045), 0.02, e['z'] + 0.16)
            self.part('temple', lambda p: chain(p, [ox if shape == 'round' else hinge, v(sd * max(abs(ox[0]) + 0.03, H.earx * 0.96), y0 + 0.24, hinge[2]), ear, ear + v(0, 0.14, -0.12)], [thick * 0.9] * 4), np.minimum(hinge, ear) - .35, np.maximum(hinge, ear) + .35, 0.0105, mt, color, par)
        ix = e['sp'] - re * 1.12
        zb = cz + (0.25 if shape != 'half' else 0.12) * re
        br = spline([(-ix, y0, zb), (0, y0 - 0.02, zb + 0.05), (ix, y0, zb)], 10) if False else np.array([(-ix, y0, zb), (-ix * .5, y0 - .015, zb + .04), (0, y0 - 0.02, zb + 0.05), (ix * .5, y0 - .015, zb + .04), (ix, y0, zb)], F)
        self.part('bridge', lambda p: curve_dist(p, br)[0] - thick, br.min(0) - .08, br.max(0) + .08, 0.0095, mt, color, par)
        if cord:
            for sd in (-1, 1):
                x = sd * (H.earx + 0.07)
                L = spline([(x, 0.0, 0.18), (x + sd * 0.05, -0.12, -0.35), (x * 0.95, -0.05, -0.95), (x * 0.8, 0.05, -1.35)], 26)
                self.beads(L, 0.017, 0.0, cord, 'metal', self.hp)

    def beads(self, L, r, gap, color, mat, parent=None, big=0):
        """Round beads (pearls, chain links) evenly along a line."""
        L = np.asarray(L, F)
        seg = np.r_[0, np.cumsum(length(np.diff(L, axis=0)))]
        n = max(2, int(seg[-1] / (2 * r + gap)) + 1)
        t = np.linspace(0, seg[-1], n)
        P = np.stack([np.interp(t, seg, L[:, i]) for i in range(3)], 1)
        a, b = np.meshgrid(np.linspace(0, np.pi, 11), np.arange(16) / 16 * 2 * np.pi, indexing='ij')
        base = np.stack([np.sin(a) * np.cos(b), np.sin(a) * np.sin(b), np.cos(a)], -1).reshape(-1, 3)
        T = []
        for i in range(10):
            for j in range(16):
                k = (j + 1) % 16
                T += [(i * 16 + j, (i + 1) * 16 + j, (i + 1) * 16 + k), (i * 16 + j, (i + 1) * 16 + k, i * 16 + k)]
        T = np.array(T)
        rr = r * (1 + big * np.sin(np.linspace(0, np.pi, n)))
        V = (P[:, None] + base[None] * rr[:, None, None]).reshape(-1, 3)
        TT = (T[None] + (np.arange(n) * len(base))[:, None, None]).reshape(-1, 3)
        c = rgb(color) if isinstance(color, str) else v(*color)
        S.add_mesh('beads', V, TT, self.mat(mat), np.tile(c, (len(V), 1)), parent or self.bp)
        return P

    def acc_earrings(self, style='stud', metal=GOLD, gem=None, only=None):
        H = self.head; k = H.f['ears']
        for sd in (-1, 1):
            if only and sd != only:
                continue
            c = v(sd * (H.earx + 0.045), -0.02, -0.31 * k)
            if style == 'pearl':
                self.beads([c, c + v(0, 0, -0.001)], 0.062, 0, '#EDE2D2', 'pearl', self.hp)
            elif style == 'stud':
                self.gem(c + v(sd * 0.02, -0.05, 0), 0.055, gem, self.hp, aim((sd * 0.35, -1, 0), (0, 0, 1)))
            elif style == 'hoop':
                self.part('hoop', lambda p: torus(p, c + v(sd * 0.02, 0, -0.16), 0.17, 0.020, rot(z=sd * 28)), c - .5, c + .5, 0.0105, 'metal', metal, self.hp)
            elif style == 'drop':
                self.beads([c, c + v(0, 0, -0.12)], 0.022, 0, metal, 'metal', self.hp)
                self.gem(c + v(0, -0.03, -0.22), 0.072, gem, self.hp, aim((sd * 0.2, -1, 0.1), (0, 0, 1)), (0.8, 1.35, 1))
                self.part('cap', lambda p: torus(p, c + v(0, -0.01, -0.22), 0.080, 0.016, rot(z=0), (0.85, 1, 1.35)), c - .45, c + .4, 0.0105, 'metal', metal, self.hp)

    def acc_tiara(self, metal=GOLD, gem='#EAF6FF', centre='#12925A'):
        th = np.linspace(-1.15, 1.15, 31)
        f = lambda z: raycast_front(self.head.base, np.stack([np.sin(th) * 0.70 * self.head.f['w'], z + 0 * th], 1), -1.6, 0.4)
        L = f(0.83 - 0.10 * np.abs(th)) + v(0, -0.17, 0.02)
        self.beads(spline(L, 60), 0.022, 0.0, metal, 'metal', self.hp)
        for i in range(1, 30, 2):
            k = 1 - abs(i - 15) / 17
            c = L[i] + v(0, 0.02, 0.06 + 0.20 * k ** 1.5)
            self.beads([L[i], c], 0.014, 0, metal, 'metal', self.hp)
            self.gem(c, 0.045 + 0.045 * (i == 15) + 0.012 * k, centre if i == 15 else gem, self.hp, aim((0, -1, 0.2), (0, 0, 1)), (0.85, 1.2, 1))

    def necklace_line(self, drop, wide=0.36, n=40, surf=None, lift=0.03):
        t = np.linspace(-1, 1, n)
        z = -1.30 - (drop + 1.30 * 0) * (1 - np.abs(t) ** 2.0)
        xz = np.stack([t * wide * (1 + 0.45 * (1 - t * t)), z], 1)
        f = surf or self.body.trunk
        return raycast_front(f, xz) - v(0, lift, 0)

    def acc_necklace(self, style='chain', metal=GOLD, drop=0.55, r=0.026, gem=None, pendant=None, over=False, wide=0.36, lift=0.03):
        L = self.necklace_line(drop, wide, surf=self.cloth if over else None, lift=lift)
        if style == 'pearls':
            self.beads(L, r, 0.002, '#EDE2D2', 'pearl', big=0.25)
        elif style == 'curb':
            P = self.beads(L[:2], r * .5, 0, metal, 'metal')
            seg = np.r_[0, np.cumsum(length(np.diff(L, axis=0)))]
            n = int(seg[-1] / (r * 2.1)); t = np.linspace(0, seg[-1], n)
            Q = np.stack([np.interp(t, seg, L[:, i]) for i in range(3)], 1).astype(F)
            for i in range(1, n - 1):
                d = Q[i + 1] - Q[i - 1]; a = math.degrees(math.atan2(d[2], d[0]))
                M = rot(y=-a) @ rot(x=28 if i % 2 else -28)
                self.part('link', lambda p: torus((p - Q[i]) @ M, (0, 0, 0), r * 0.95, r * 0.42, None, (1.45, 1, 0.95)), Q[i] - .2, Q[i] + .2, 0.0125, 'metal', metal)
        else:
            self.beads(L, r * 0.6, 0.0, metal, 'metal')
        c = L[len(L) // 2]
        if pendant == 'gem':
            self.gem(c + v(0, -0.03, -0.11), 0.085, gem, self.bp, aim((0, -1, 0.15), (0, 0, 1)), (0.85, 1.25, 1))
            self.part('bezel', lambda p: torus(p, c + v(0, -0.01, -0.11), 0.092, 0.017, None, (0.88, 1, 1.25)), c - .35, c + .3, 0.0105, 'metal', metal)
        elif pendant == 'locket':
            self.part('locket', lambda p: smin(ell(p, c + v(0, -0.02, -0.13), (0.10, 0.045, 0.125)), torus(p, c + v(0, -0.02, -0.13), 0.098, 0.014, None, (1, 1, 1.25)), 0.01), c - .4, c + .3, 0.0105, 'metal', metal)
        elif pendant == 'loupe':
            self.part('loupe', lambda p: torus(p, c + v(0, -0.05, -0.20), 0.13, 0.034, None, (1, 1.6, 1)), c - .5, c + .3, 0.0115, 'metal', metal)
            self.part('glass', lambda p: ell(p, c + v(0, -0.05, -0.20), (0.12, 0.04, 0.12)), c - .5, c + .3, 0.0115, 'eye', (0.22, 0.38, 0.40))

    def acc_brooch(self, color, at=(-0.62, -1.98), metal=GOLD):
        c = raycast_front(self.cloth, [at])[0] - v(0, 0.12, 0)
        M = aim((0, -1, 0.12), (0, 0, 1))
        self.gem(c, 0.085, color, self.bp, M, (0.85, 1.15, 1))
        self.beads([c + v(math.cos(a) * 0.115, 0.01, math.sin(a) * 0.145) for a in np.linspace(0, 6.283, 30)], 0.022, 0.004, metal, 'metal')

    def acc_scarf(self, color, stripe=None, mat='silk', ends=True):
        T = self.body.trunk

        def wrap(p):
            q = (p - v(0, 0.14, -1.36)) @ rot(x=14)
            a = np.arctan2(q[:, 0], -q[:, 1])
            R = 0.43 + 0.05 * np.cos(a)
            rr = np.hypot(q[:, 0], q[:, 1]) - R
            d = np.hypot(rr, q[:, 2] / 1.35) - 0.135
            d = d * 0.85 + 0.022 * np.sin(q[:, 2] * 26 + 2.2 * np.sin(a * 2) + a * 1.5)
            if ends:
                fan = [(-0.10, -1.55), (0.10, -1.55), (0.36, -2.30), (0.10, -2.42), (-0.18, -2.28)]
                e = region_front(p, fan, 0.20, 0.07, T(p), 0.05, False) + 0.014 * np.sin(np.arctan2(p[:, 0], p[:, 2] + 1.3) * 34)
                d = smin(d, e, 0.05)
                d = smin(d, sphere(p, v(0.0, -0.47, -1.54), 0.115), 0.04)
            return d
        c, s2 = rgb(color), rgb(stripe or color)
        self.part('scarf', wrap, (-1, -1.4, -2.6), (1, 1, -0.95), 0.0145, mat, lambda p: c + (s2 - c) * smooth(0.06, 0.05, np.abs(((p[:, 2] + 0.5 * np.abs(p[:, 0])) / 0.34) % 1 - 0.5) * 0.34)[:, None] * 0.9)

    def acc_fur(self, color='#E9E0D2', n=26000):
        """A fur stole round the shoulders."""
        sh = self.body.sh
        pts = [(-0.34, -1.02, -2.95), (-0.80, -0.66, -2.45), (-sh * 0.98, -0.12, -2.02), (-0.80, 0.46, -1.72), (0, 0.62, -1.60), (0.80, 0.46, -1.72), (sh * 0.98, -0.12, -2.02), (0.80, -0.66, -2.45), (0.34, -1.02, -2.95)]
        L = spline(pts, 40)
        fn = lambda p: chain(p, L, [0.25 + 0.09 * math.sin(i / 39 * math.pi) for i in range(40)])
        V, T = mesh(fn, (-2.2, -1.6, -3.5), (2.2, 1.3, -1.1), 0.03)
        S.add_mesh('stole', V, T, self.mat('wool'), np.tile(rgb(color) * 0.8, (len(V), 1)), self.bp)
        rng = self.rng
        g = Hr.sample(V, T, lambda p: np.ones(len(p)), 900, rng); r = Hr.sample(V, T, lambda p: np.ones(len(p)), n, rng)
        G = Hr.grow(g, lambda p, t, q: normals(fn, q, .02) * (0.9 - 0.4 * t) - v(0, 0, 1) * 0.65 * (0.4 + t) + Hr.noise3(q, 5) * 0.35, 0.22, fn, lambda t, q: 0.02 + 0.1 * t, 8)
        P = Hr.lock(G, r, rng, 0.55, 0.02, 0.35)
        S.add_hair('fur', P, 0.0085 * np.array([1, 1, 1, .9, .8, .6, .4, .15]), S.hair_mat('fur', rgb(color), 0.55, 0.2, 0.12), self.bp)

    def acc_headphones(self, color='#20242C', trim=GOLD, up=False):
        ring = lambda p: (lambda q: smax(np.hypot(np.hypot(q[:, 0], q[:, 1] * 1.0) - 0.60, q[:, 2] * 0.55) - 0.052, -q[:, 1] - 0.18, 0.05))((p - v(0, 0.10, -1.50)) @ rot(x=22))
        self.part('band', ring, (-1, -1.2, -2.2), (1, 1.2, -0.9), 0.0145, 'plastic', color)
        for s in (-1, 1):
            c = v(s * 0.52, -0.62, -1.80)
            c[1] = raycast_front(self.cloth, [[c[0], c[2]]])[0][1] - 0.10
            M = aim((s * 0.35, -0.80, 0.45), (0, 0, 1)).astype(F)
            q = lambda p: (p - c) @ M
            cyl = lambda p, r, z0, z1, rd: (lambda w: smax(np.hypot(w[:, 0], w[:, 1] * 0.88) - r, np.abs(w[:, 2] - (z0 + z1) / 2) - (z1 - z0) / 2, rd))(q(p))
            self.part('cup', lambda p: cyl(p, 0.235, -0.08, 0.10, 0.09), c - .5, c + .5, 0.0135, 'plastic', color)
            self.part('pad', lambda p: cyl(p, 0.255, -0.16, -0.04, 0.09), c - .5, c + .5, 0.0135, 'leather', '#1A1416')
            self.part('disc', lambda p: cyl(p, 0.135, 0.09, 0.125, 0.02), c - .5, c + .5, 0.0125, 'metal', trim)

    def acc_strap(self, color='#3A2418', w=0.085, side=1, buckle=GOLD):
        poly = [(-side * 1.02, -1.50), (-side * (1.02 - w * 2.1), -1.50), (side * 0.95, -4.0), (side * (0.95 - w * 2.6), -4.0)]
        poly = [poly[0], poly[1], poly[2], poly[3]]
        self.part('strap', lambda p: smax(np.abs(self.cloth(p) - 0.03) - 0.028, np.maximum(poly2(p[:, 0], p[:, 2], poly), p[:, 1] - 0.3), 0.02), (-1.6, -1.8, -4), (1.6, .6, -1.2), 0.0145, 'leather', color)

    def acc_badge(self, text=None, color='#E86A3A', at=(-0.62, -2.35)):
        c = raycast_front(self.cloth, [at])[0]
        self.part('patch', lambda p: box(p, c, (0.17, 0.05, 0.10), 0.02), c - .3, c + .3, 0.0125, 'cloth', color)

    # ================================================================ things to hold (placed in body space)
    def hold_point(self):
        h, R, w, e = self.hands[0]
        a = (h.f[0][0][3] + h.th[3]) / 2 * h.k
        if h.mir: a = a * [-1, 1, 1]
        return R @ a + w

    def acc_watch(self, metal=GOLD):
        c = self.hold_point().astype(F) + v(0.02, -0.06, -0.10)
        M = rot(x=-6, y=6)
        q = lambda p: (p - c) @ M
        strap = [(0, 0.02, 0.42), (0, -0.015, 0.24), (0, 0, 0), (0, -0.015, -0.24), (0.03, 0.02, -0.50)]
        self.part('strapw', lambda p: smax(np.abs(curve_dist(q(p) * v(0, 1, 1), np.array(strap) * [0, 1, 1])[0]) - 0.022, np.abs(q(p)[:, 0]) - 0.085, 0.02), c - .7, c + .7, 0.0125, 'leather', '#5A2A1A')
        self.part('case', lambda p: smin(torus(q(p), (0, -0.02, 0), 0.165, 0.034), smax(length(q(p) * v(1, 0, 1)) - 0.165, np.abs(q(p)[:, 1]) - 0.035, 0.02), 0.01), c - .3, c + .3, 0.0105, 'metal', metal)

        def face(p):
            w = q(p); r = np.hypot(w[:, 0], w[:, 2]); a = np.arctan2(w[:, 0], w[:, 2])
            c0 = np.tile(rgb('#F6EBD2'), (len(p), 1))
            tick = (np.abs(((a / (np.pi / 6)) + 0.5) % 1 - 0.5) < 0.10) & (r > 0.105) & (r < 0.14)
            hand = lambda ang, L, wd: (np.abs(w[:, 0] * math.cos(ang) - w[:, 2] * math.sin(ang)) < wd) & (w[:, 0] * math.sin(ang) + w[:, 2] * math.cos(ang) > 0) & (r < L)
            return np.where((tick | hand(-1.0, 0.075, 0.010) | hand(0.9, 0.11, 0.007))[:, None], v(0.02, 0.015, 0.01), c0)
        self.part('dial', lambda p: smax(length(q(p) * v(1, 0, 1)) - 0.150, np.abs(q(p)[:, 1] + 0.035) - 0.008, 0.004), c - .3, c + .3, 0.0065, 'paper', face)

    def acc_loupe(self, metal=GOLD):
        c = self.hold_point().astype(F) + v(0.10, -0.05, 0.20)
        self.part('ring', lambda p: smin(torus(p, c, 0.165, 0.040, rot(z=14), (1, 1.5, 1)), capsule(p, c + v(-0.05, 0, -0.18), c + v(-0.14, 0.02, -0.40), 0.036), 0.03), c - .6, c + .4, 0.0115, 'metal', metal)
        self.part('lens', lambda p: ell(p, c, (0.158, 0.05, 0.158), rot(z=14)), c - .3, c + .3, 0.0115, 'eye', (0.30, 0.46, 0.46))

    def acc_box(self, color='#4A1620', lining='#E9DFCB', gem='#3FA36A'):
        c = v(0, -1.52, -2.50)
        q = lambda p: (p - c) @ rot(x=8)
        self.part('box', lambda p: smax(box(q(p), (0, 0, 0), (0.29, 0.22, 0.13), 0.04), -box(q(p), (0, 0, 0.13), (0.245, 0.175, 0.08), 0.02), 0.01), c - .6, c + .6, 0.0125, 'leather', color)
        self.part('pad', lambda p: box(q(p), (0, 0, 0.05), (0.24, 0.17, 0.075), 0.05), c - .6, c + .6, 0.0125, 'felt', lining)
        lid = lambda p: (q(p) - v(0, 0.21, 0.12)) @ rot(x=-72)
        self.part('lid', lambda p: smax(box(lid(p), (0, -0.20, 0.05), (0.29, 0.22, 0.07), 0.04), -box(lid(p), (0, -0.20, -0.01), (0.25, 0.18, 0.06), 0.02), 0.01), c - .8, c + .8, 0.0125, 'leather', color)
        self.part('satin', lambda p: box(lid(p), (0, -0.20, 0.055), (0.25, 0.18, 0.03), 0.02), c - .8, c + .8, 0.0125, 'silk', lining)
        r = c + v(0, -0.02, 0.20)
        self.part('ring', lambda p: torus(p, r, 0.095, 0.020), r - .2, r + .2, 0.0085, 'metal', GOLD)
        self.gem(r + v(0, -0.01, 0.125), 0.062, gem, self.bp, aim((0, -0.6, 0.8), (0, 0.8, 0.6)))

    def acc_pouch(self, color='#7A4A28', cord=GOLD):
        c = v(0, -1.55, -2.46)

        def sack(p):
            d = smin(ell(p, c, (0.33, 0.27, 0.25)), capsule(p, c + v(0, 0, 0.14), c + v(0, 0, 0.27), 0.10, 0.075), 0.12)
            a = np.arctan2(p[:, 0] - c[0], p[:, 1] - c[1])
            frill = np.maximum(np.abs(p[:, 2] - c[2] - 0.36) - 0.075, np.abs(np.hypot(p[:, 0] - c[0], p[:, 1] - c[1]) - 0.08 - 0.5 * (p[:, 2] - c[2] - 0.28)) - 0.02) * 0.7
            return smin(d, frill, 0.03) + 0.016 * np.sin(a * 11) * smooth(-0.05, 0.25, p[:, 2] - c[2])
        self.part('pouch', sack, c - .5, c + .7, 0.0125, 'leather', color)
        self.part('tie', lambda p: np.hypot(np.hypot(p[:, 0] - c[0], p[:, 1] - c[1]) - 0.092, p[:, 2] - c[2] - 0.275) - 0.024, c - .4, c + .5, 0.0115, 'metal', cord)
        # a few broken chain ends spilling out
        rng = self.rng
        for i in range(4):
            a = -1.2 + i * 0.8
            L = spline([c + v(0.0, 0, 0.36), c + v(math.sin(a) * 0.16, -0.12, 0.40), c + v(math.sin(a) * 0.30, -0.24, 0.16), c + v(math.sin(a) * 0.34, -0.30, -0.12 - 0.08 * (i % 2))], 30)
            self.beads(L, 0.021, 0.001, GOLD, 'metal')

    def acc_parcel(self, color='#B98A55', tape='#E8D9B0'):
        c = v(0, -1.50, -2.42)
        M = rot(y=-3, x=6)
        q = lambda p: (p - c) @ M

        def pc(p):
            w = q(p); k = np.minimum(np.abs(np.abs(w[:, 0]) - 0.0), 9)
            c0 = np.tile(rgb(color), (len(p), 1)) * (1 + 0.06 * noise(p, 14, 3))[:, None]
            t = (np.abs(w[:, 0]) < 0.055) | (np.abs(w[:, 2]) < 0.030)
            c0 = np.where(t[:, None], rgb('#8E2F2A'), c0)
            lab = (np.abs(w[:, 0] - 0.24) < 0.13) & (np.abs(w[:, 2] - 0.10) < 0.055)
            ln = lab & (np.abs(((w[:, 2] - 0.10) / 0.034) % 1 - 0.5) < 0.16) & (np.abs(w[:, 0] - 0.23) < 0.09)
            c0 = np.where(lab[:, None], rgb(tape), c0)
            return np.where(ln[:, None], v(0.08, 0.05, 0.04), c0)
        self.part('parcel', lambda p: box(q(p), (0, 0, 0), (0.46, 0.26, 0.24), 0.03), c - .8, c + .8, 0.0105, 'paper', pc)

    def acc_camera(self):
        x, zc = 0.02, -2.55
        y = float(raycast_front(self.cloth, [[x, zc]])[0][1]) - 0.16
        c = v(x, y, zc)
        self.part('cam', lambda p: smin(box(p, c, (0.33, 0.13, 0.20), 0.04), box(p, c + v(0, 0, 0.21), (0.11, 0.10, 0.05), 0.02), 0.01), c - .6, c + .6, 0.0125, 'leather', '#1C1614')
        self.part('trim', lambda p: box(p, c + v(0, 0, 0.165), (0.335, 0.135, 0.045), 0.02), c - .6, c + .6, 0.0125, 'metal', SILVER)
        cyl = lambda p, r, a, b: smax(np.hypot(p[:, 0] - c[0], p[:, 2] - c[2] + 0.03) - r, np.abs(p[:, 1] - c[1] + (a + b) / 2) - (b - a) / 2, 0.02)
        self.part('barrel', lambda p: smax(cyl(p, 0.145, 0.1, 0.27), -cyl(p, 0.10, 0.22, 0.4), 0.01), c - .6, c + .6, 0.0115, 'metal', SILVER)
        self.part('glass', lambda p: ell(p, c + v(0, -0.20, -0.03), (0.105, 0.05, 0.105)), c - .4, c + .4, 0.0115, 'eye', (0.02, 0.05, 0.09))
        for s in (-1, 1):
            xz = spline([(c[0] + s * 0.32, zc + 0.12), (s * 0.42, -1.95), (s * 0.40, -1.45)], 16)
            L = raycast_front(self.cloth, xz) - v(0, 0.02, 0)
            self.part('camstrap', lambda p: curve_dist(p, L)[0] - 0.034, (-.8, -1.8, -2.8), (.8, .4, -1.2), 0.0125, 'leather', '#5A2F1C')


def hash_id(s):
    h = 2166136261
    for ch in s:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h
