"""Hair: guide strands grown over the head along a style's flow, each fattened into a lock of fine strands."""
import numpy as np
from sdf import *

HAIRLINE = ([0, 0.45, 0.8, 1.1, 1.32, 1.5, 1.72, 2.0, 2.4, 3.15], [0.72, 0.70, 0.60, 0.32, 0.02, -0.12, 0.14, -0.12, -0.45, -0.62])


def scalp(p, front=0.0, side=0.0, recede=0.0):
    """Positive where head hair grows, measured up from the hairline."""
    th = np.arctan2(np.abs(p[:, 0]), -p[:, 1] - 0.0)
    z = np.interp(th, *HAIRLINE)
    z = z + front * smooth(1.2, 0.4, th) + side * smooth(0.9, 1.3, th) + recede * np.exp(-((th - 0.72) / 0.28) ** 2)
    return (p[:, 2] - z).astype(F)


def sample(V, T, keep, n, rng):
    """n random points on the mesh where keep(p) beats a random number."""
    a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    ar = length(np.cross(b - a, c - a)) * np.clip(keep((a + b + c) / 3), 0, 1)
    if ar.sum() <= 0:
        return np.zeros((0, 3), F)
    i = rng.choice(len(T), n, p=ar / ar.sum())
    u, w = rng.random((2, n, 1)).astype(F)
    f = u + w > 1
    u, w = np.where(f, 1 - u, u), np.where(f, 1 - w, w)
    return (a[i] + u * (b[i] - a[i]) + w * (c[i] - a[i])).astype(F)


def unit(a):
    return a / np.maximum(length(a), 1e-6)[:, None]


def grow(roots, flow, L, solid, lift, n=16, hug=0.0):
    """Walk each root along flow(p, t, root), staying at least lift(t, root) above the solid.
    hug > 0 also draws locks that wander off back towards that height, so hair follows the head instead of flying."""
    p = roots.copy()
    L = np.broadcast_to(L, len(roots)).astype(F)[:, None]
    out = [p.copy()]
    for k in range(1, n):
        t = k / (n - 1)
        nn = normals(solid, p, 0.02)
        d = flow(p, t, roots)
        inward = np.minimum(np.einsum('ij,ij->i', d, nn), 0)
        if hug:
            inward = inward + np.maximum(np.einsum('ij,ij->i', d, nn), 0) * hug * smooth(-0.45, 0.1, p[:, 2])
        d = unit(d - nn * inward[:, None])
        p = p + d * L / (n - 1)
        for _ in range(2):
            s = solid(p)
            p = p + normals(solid, p, 0.02) * np.maximum(lift(t, roots) - s, 0)[:, None]
        if hug:
            s = solid(p)
            p = p - normals(solid, p, 0.02) * (np.maximum(s - lift(t, roots), 0) * hug * 0.6 * smooth(-0.45, 0.1, p[:, 2]))[:, None]
        out.append(p.copy())
    return np.stack(out, 1).astype(F)


def lock(guides, roots, rng, clump=0.6, frizz=0.01, trim=0.12, solid=None, shape=None):
    """Children of the nearest guide: they start at their own root and draw together towards the tip."""
    n = guides.shape[1]
    t = np.linspace(0, 1, n, dtype=F)[None, :, None]
    near = np.empty(len(roots), int)
    for s in range(0, len(roots), 4000):
        q = roots[s:s + 4000]
        near[s:s + 4000] = ((q[:, None] - guides[None, :, 0]) ** 2).sum(-1).argmin(1)
    g = guides[near]
    off = (roots - g[:, 0])[:, None]
    if shape is not None:  # guides already wound into curls
        g = shape[near]; n = g.shape[1]; t = np.linspace(0, 1, n, dtype=F)[None, :, None]
    path = g + off * (1 - clump * t ** 0.8)
    wob = rng.normal(size=(len(roots), 1, 3)).astype(F) * frizz * t ** 0.7 + rng.normal(size=(len(roots), 1, 3)).astype(F) * frizz * 0.6 * np.sin(t * rng.uniform(4, 10, (len(roots), 1, 1)).astype(F))
    path = path + wob
    # trim: uneven lengths
    cut = (1 - trim * rng.random(len(roots))).astype(F)
    u = np.linspace(0, 1, n)[None] * cut[:, None] * (n - 1)
    i = np.minimum(u.astype(int), n - 2); f = (u - i)[..., None].astype(F)
    r = np.arange(len(roots))[:, None]
    path = path[r, i] * (1 - f) + path[r, i + 1] * f
    if solid is not None:
        q = path[:, 1:].reshape(-1, 3)
        s = solid(q)
        q = q + normals(solid, q, 0.02) * np.maximum(0.006 - s, 0)[:, None]
        path[:, 1:] = q.reshape(len(roots), n - 1, 3)
    return path


def curl(paths, radius, turns, rng, start=0.15):
    """Wind each path into a corkscrew."""
    s, n, _ = paths.shape
    m = max(n, int(turns * 9))
    u = np.linspace(0, n - 1.001, m); i = u.astype(int); f = (u - i)[None, :, None]
    P = paths[:, i] * (1 - f) + paths[:, i + 1] * f
    T = np.gradient(P, axis=1); T /= np.maximum(np.linalg.norm(T, axis=2, keepdims=True), 1e-6)
    a = np.cross(T, np.array([0.31, 0.9, 0.3])); a /= np.maximum(np.linalg.norm(a, axis=2, keepdims=True), 1e-6)
    b = np.cross(T, a)
    t = np.linspace(0, 1, m)[None]
    ph = rng.uniform(0, 6.28, (s, 1)) + t * turns * 6.283
    k = radius * np.clip(t / max(start, 1e-3), 0, 1)
    return (P + (a * np.cos(ph)[..., None] + b * np.sin(ph)[..., None]) * k[..., None]).astype(F)


def bundle(spine, n, r, rng, taper=(1, 1), twist=0.0, flat=1.0):
    """n strands running along a spine, filling a round (or flattened) lock of radius r that tapers."""
    S = np.asarray(spine, F); m = len(S)
    T = np.gradient(S, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-6)
    a = np.cross(T, np.array([0.0, 1.0, 0.05])); a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-6)
    b = np.cross(T, a)
    t = np.linspace(0, 1, m)
    w = r * np.interp(t, np.linspace(0, 1, len(taper)), taper)
    rr, ph = np.sqrt(rng.random((n, 1))), rng.uniform(0, 6.28, (n, 1)) + twist * t[None]
    return (S[None] + (a[None] * np.cos(ph)[..., None] + b[None] * flat * np.sin(ph)[..., None]) * (rr * w[None])[..., None]).astype(F)


# ---- styles: each returns a list of (paths, strand radius) in head space
def styled(head, V, T, h, rng, solid):
    st = h['style']
    n = h.get('n', 26000)
    vol = h.get('vol', 1.0)
    mask = lambda p: smooth(-0.03, 0.05, scalp(p, h.get('front', 0), h.get('side', 0), h.get('recede', 0)) - 0.0)
    under = h.get('under')          # hats: hair only shows below this height
    if h.get('keep'):
        kf, m0 = h['keep'], mask
        mask = lambda p: m0(p) * kf(p)
    out = []
    X, Y, Z = np.eye(3, dtype=F)
    px = h.get('part', 0.0)

    def make(flow, L, lift, ng=320, nn=n, clump=0.55, frizz=0.012, keep=mask, steps=16, trim=0.12, rad=0.0068, post=None, gpost=None, hug=0.9):
        g = sample(V, T, keep, ng, rng); r = sample(V, T, keep, nn, rng)
        if not len(g):
            return
        G = grow(g, flow, L(g) if callable(L) else L, solid, lift, steps, hug)
        P = lock(G, r, rng, clump, frizz, trim, None if gpost else solid, gpost(G) if gpost else None)
        if post:
            P = post(P)
        k = P.shape[1]
        out.append((P, rad * np.interp(np.linspace(0, 1, k), [0, 0.7, 1], [1, 1, 0.35])))

    if st == 'bald':
        return out
    if st == 'fringe':  # bald on top, hair round the sides and back
        ring = lambda p: mask(p) * smooth(h.get('ring', 0.42), h.get('ring', 0.42) - 0.10, p[:, 2])
        make(lambda p, t, r: Y * 0.9 - Z * 0.45 + unit(p * v(1, 0.4, 0)) * 0.35, 0.34 * vol, lambda t, r: 0.02 + 0.10 * vol * t, 160, n // 2, 0.5, 0.03, ring)
    elif st == 'crop':
        make(lambda p, t, r: (Y * -0.55 * smooth(0.2, 0.8, r[:, 2])[:, None] - Z * 0.6 * smooth(0.9, 0.2, r[:, 2])[:, None] + Y * 0.6 * smooth(0.7, 0.0, r[:, 2])[:, None] + X * 0.3), 0.20 * vol, lambda t, r: 0.012 + 0.05 * vol * t, 300, n, 0.45, 0.015)
    elif st == 'slick':
        make(lambda p, t, r: Y * 1.0 - Z * (0.10 + 0.5 * smooth(0.2, 0.9, p[:, 1]))[:, None] + X * (0.18 * np.sign(r[:, 0]))[:, None], lambda g: 0.5 + 0.5 * smooth(0.2, 0.9, g[:, 2]), lambda t, r: 0.018 + 0.10 * vol * np.sin(np.pi * min(t * 1.1, 1)) * smooth(0.4, 0.95, r[:, 2]), 260, n, 0.35, 0.006)
    elif st == 'sidepart':
        s = h.get('dir', 1)

        def flow(p, t, r):
            over = np.where(r[:, 0] * s > px * s, s, -s)
            top = smooth(0.35, 0.85, r[:, 2])
            return X * (over * (0.35 + 0.75 * top))[:, None] + Y * (0.55 + 0.1 * t) - Z * (0.35 + 0.8 * (1 - top) + 0.7 * t)[:, None]
        make(flow, lambda g: 0.30 + 0.62 * smooth(0.4, 0.95, g[:, 2]), lambda t, r: 0.016 + 0.15 * vol * np.sin(np.pi * min(t * 0.9 + 0.1, 1)) * smooth(0.45, 0.95, r[:, 2]) * smooth(0.02, 0.2, np.abs(r[:, 0] - px)), 300, n, 0.45, 0.009)
    elif st == 'quiff':
        s = h.get('dir', 1)
        topk = lambda r: smooth(0.62, 0.85, r[:, 2]) * smooth(0.5, -0.4, r[:, 1])
        make(lambda p, t, r: Y * (0.25 + 1.0 * t) + Z * (topk(r) * (1.9 - 2.8 * t))[:, None] + X * s * 0.35 - Z * (0.7 * (1 - topk(r)))[:, None], lambda g: 0.17 + (0.50 * vol) * topk(g), lambda t, r: 0.014 + (0.30 * vol * np.sin(np.pi * min(0.75 * t + 0.05, 1))) * topk(r), 300, n, 0.6, 0.012, hug=0.25)
    elif st == 'messy':
        make(lambda p, t, r: X * (np.sign(r[:, 0] + 0.1) * 0.6)[:, None] - Y * 0.55 * smooth(0.3, 0.8, r[:, 2])[:, None] - Z * (0.4 + 0.8 * t) + unit(noise3(r, 9)) * 0.55, 0.36 * vol, lambda t, r: 0.02 + 0.13 * vol * np.sin(np.pi * min(t + 0.1, 1)), 200, n, 0.8, 0.012, hug=0.3)
    elif st in ('long', 'bob', 'curly', 'waves'):
        end = h.get('end', -1.0)
        under_curl = h.get('tuck', 0.0)

        def flow(p, t, r):
            sd = np.where(r[:, 0] > px, 1.0, -1.0)
            hi = smooth(0.25, 0.95, p[:, 2])
            frontish = smooth(0.2, -0.6, p[:, 1])
            d = X * (sd * 1.2 * hi)[:, None] + Y * (0.45 * hi + h.get('sweep', 0.25) * frontish * hi)[:, None] - Z * (0.25 + 1.1 * (1 - hi))[:, None]
            tk = under_curl * smooth(end + 0.45, end + 0.05, p[:, 2])
            return d + (X * (-np.sign(p[:, 0]))[:, None] - Y * 0.6) * tk[:, None]
        L = lambda g: np.maximum(0.25, 0.55 * (1.15 - np.abs(g[:, 0])) * smooth(0.0, 0.9, g[:, 2]) + (g[:, 2] - end)) * 1.0
        lift = lambda t, r: 0.03 + h.get('body', 0.13) * vol * smooth(0, 0.35, t)
        kw = {}
        if st == 'curly':
            kw = dict(gpost=lambda P: curl(P, h.get('curl', 0.05), h.get('turns', 6), rng), clump=0.72, frizz=0.022, trim=0.22, ng=h.get('locks', 330), rad=0.0066)
        if st == 'waves':
            def wave(P):
                z = P[..., 2]; k = np.clip((0.55 - z) / 0.5, 0, 1)
                P = P.copy(); a = 0.055 * k * np.sin(z * h.get('freq', 11) + 0.4 * np.sign(P[..., 0]))
                P[..., 0] += a * np.sign(P[..., 0]); P[..., 1] -= a * 0.8
                return P
            kw = dict(post=wave, steps=26, clump=0.4, frizz=0.008, trim=0.06)
        bangs = h.get('bangs')
        kp = mask
        if bangs is not None:
            isb = lambda p: (p[:, 1] < -0.18) & (np.abs(p[:, 0]) < 0.60) & (p[:, 2] > 0.4)
            kp = lambda p: mask(p) * ~isb(p)
        make(flow, L, lift, keep=kp, **{**dict(ng=340, clump=0.45, frizz=0.010, steps=22, trim=0.07), **kw})
        if bangs is not None:
            make(lambda p, t, r: -Y * 0.9 * (1 - t) + X * (r[:, 0] * 0.35)[:, None] - Z * (0.25 + 1.6 * t), lambda g: (g[:, 2] - bangs) * 1.12 + 0.10, lambda t, r: 0.03 + 0.075 * vol, 90, n // 4, 0.35, 0.006, lambda p: mask(p) * isb(p), trim=0.05)
    elif st == 'afro':
        rad = h.get('size', 0.34) * vol
        make(lambda p, t, r: unit(p - v(0, 0.12, 0.25)) + noise3(r, 7) * 0.4, rad, lambda t, r: 0.01 + rad * t * 0.9, 900, n, 0.75, 0.03, post=lambda P: curl(P, 0.026, 5, rng, 0.05), trim=0.25, steps=10, hug=0)
    elif st == 'updo':  # everything drawn back and up into a roll or bun
        c = v(*h.get('bun', (0, 0.42, 1.12)))
        make(lambda p, t, r: unit(c - p), lambda g: length(c - g) * 1.15, lambda t, r: 0.02 + h.get('body', 0.07) * vol * np.sin(np.pi * min(t + 0.05, 1)) + 0 * r[:, 0], 300, n, 0.30, 0.006, trim=0.02)
        R = h.get('bunr', 0.26)
        ph = np.linspace(0, 1, 40)
        for k in range(9):
            tl = rng.uniform(-0.6, 0.6)
            a = ph * 6.6 + rng.uniform(0, 6.28)
            rr = R * (0.72 + 0.12 * np.sin(a * 2 + k)); zz = (k / 8 - 0.5) * R * 1.3
            w = np.sqrt(np.maximum(R * R - zz * zz, 0.004)) * 0.86
            sp = np.stack([c[0] + np.cos(a) * w, c[1] + np.sin(a) * w, c[2] + zz + 0.04 * np.sin(a + k) + tl * 0.05], 1)
            out.append((bundle(sp, 700, R * 0.24, rng, (0.7, 1, 1, 0.7), 5), 0.0062))
    elif st == 'braid':
        c = v(0.42, 0.55, -0.55)
        make(lambda p, t, r: X * (np.where(r[:, 0] > px, 1.1, -1.1) * smooth(0.2, 0.9, p[:, 2]))[:, None] + unit(c - p) * 0.9 + Y * 0.3, lambda g: length(c - g) * 1.25, lambda t, r: 0.025 + 0.05 * vol * np.sin(np.pi * min(t + 0.05, 1)) + 0 * r[:, 0], 300, n, 0.35, 0.007, trim=0.02)
        S = spline([(0.42, 0.50, -0.55), (0.72, 0.10, -1.02), (0.80, -0.42, -1.55), (0.72, -0.72, -2.1), (0.66, -0.80, -2.75)], 90)
        t = np.linspace(0, 1, 90)
        for k in range(3):
            a = t * 6.283 * 4.6 + k * 2.094
            w = np.interp(t, [0, 0.1, 0.8, 1], [0.05, 0.10, 0.085, 0.03])
            sp = S + np.stack([np.sin(a) * w, -np.abs(np.cos(a)) * 0 - np.sin(2 * a) * w * 0.55, np.zeros(90)], 1)
            out.append((bundle(sp, 1500, 0.085, rng, (0.8, 1, 0.9, 0.35), 2), 0.0062))
    return out


def noise3(p, f):
    return np.stack([noise(p, f, s) for s in (11, 12, 13)], 1).astype(F)
