"""Signed-distance sculpting: small numpy shapes that blend like clay, and a mesher that only looks near the surface.
Space: x = viewer's right, y = away from the viewer (the face looks down -y), z = up. One unit is about half a head.
Every shape takes p, an (n, 3) array, and returns n distances (negative inside)."""
import numpy as np
from skimage.measure import marching_cubes

F = np.float32


def v(*a):
    return np.array(a, F)


def length(q):
    return np.sqrt(np.einsum('ij,ij->i', q, q))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# ---- blends
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


# ---- shapes
def sphere(p, c, r):
    return length(p - v(*c)) - r


def ell(p, c, r, rot=None):
    q = p - v(*c)
    if rot is not None:
        q = q @ rot
    r = v(*r)
    k0 = length(q / r)
    k1 = length(q / (r * r))
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def capsule(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = v(*a), v(*b)
    ab = b - a
    h = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return length(p - a - h[:, None] * ab) - (ra + (rb - ra) * h)


def chain(p, pts, rs, k=0.0):
    """Capsules end to end through pts with a radius at each point."""
    d = None
    for i in range(len(pts) - 1):
        e = capsule(p, pts[i], pts[i + 1], rs[i], rs[i + 1])
        d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d


def box(p, c, half, r=0.02, rot=None):
    q = p - v(*c)
    if rot is not None:
        q = q @ rot
    q = np.abs(q) - (v(*half) - r)
    return length(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - r


def torus(p, c, R, r, rot=None, squash=(1, 1, 1)):
    """Ring in the local xz plane (faces the viewer)."""
    q = p - v(*c)
    if rot is not None:
        q = q @ rot
    q = q / v(*squash)
    a = np.hypot(q[:, 0], q[:, 2]) - R
    return np.hypot(a, q[:, 1]) - r


def poly2(x, z, pts):
    """Signed distance to a closed 2D polygon."""
    pts = np.asarray(pts, F)
    d = np.full(x.shape, 1e9, F)
    s = np.ones(x.shape, F)
    n = len(pts)
    for i in range(n):
        a, b = pts[i], pts[i - 1]
        ex, ez = b - a
        wx, wz = x - a[0], z - a[1]
        h = np.clip((wx * ex + wz * ez) / (ex * ex + ez * ez + 1e-12), 0, 1)
        bx, bz = wx - ex * h, wz - ez * h
        d = np.minimum(d, bx * bx + bz * bz)
        c1, c2, c3 = z >= a[1], z < b[1], ex * wz > ez * wx
        flip = (c1 & c2 & c3) | (~c1 & ~c2 & ~c3)
        s = np.where(flip, -s, s)
    return s * np.sqrt(d)


def curve_dist(p, pts):
    """Distance to a polyline and how far along it (0..1)."""
    pts = np.asarray(pts, F)
    best = np.full(len(p), 1e9, F)
    t = np.zeros(len(p), F)
    for i in range(len(pts) - 1):
        a, ab = pts[i], pts[i + 1] - pts[i]
        h = np.clip((p - a) @ ab / (ab @ ab + 1e-12), 0, 1)
        d = length(p - a - h[:, None] * ab)
        m = d < best
        best = np.where(m, d, best)
        t = np.where(m, (i + h) / (len(pts) - 1), t)
    return best, t


def spline(pts, n=24):
    """Catmull-Rom through pts, n samples."""
    P = np.asarray(pts, float)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    u = np.linspace(0, len(P) - 3 - 1e-6, n)
    i = u.astype(int)
    t = (u - i)[:, None]
    a, b, c, d = P[i], P[i + 1], P[i + 2], P[i + 3]
    return (0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)).astype(F)


def rot(x=0, y=0, z=0):
    """Rotation matrix (degrees); use as p @ rot(...) to go into the turned shape's space."""
    x, y, z = np.radians([x, y, z])
    X = np.array([[1, 0, 0], [0, np.cos(x), -np.sin(x)], [0, np.sin(x), np.cos(x)]])
    Y = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
    Z = np.array([[np.cos(z), -np.sin(z), 0], [np.sin(z), np.cos(z), 0], [0, 0, 1]])
    return (Z @ Y @ X).astype(F)


def noise(p, f=1.0, seed=0):
    """Cheap smooth noise in about -1..1 from a few turned sine waves."""
    r = np.random.default_rng(seed)
    out = 0
    for i in range(6):
        d = r.normal(size=3); d /= np.linalg.norm(d)
        out = out + np.sin((p @ d.astype(F)) * f * r.uniform(0.7, 1.7) + r.uniform(0, 6.28) + 1.7 * np.sin((p @ np.roll(d, 1).astype(F)) * f * 0.8 + i))
    return out / 3.2


def normals(fn, p, e=0.004):
    g = np.empty_like(p)
    for i in range(3):
        o = np.zeros(3, F); o[i] = e
        g[:, i] = fn(p + o) - fn(p - o)
    return g / np.maximum(length(g), 1e-9)[:, None]


def mesh(fn, lo, hi, h, chunk=1_500_000):
    """Marching cubes over the box lo..hi with cell size h, evaluated only in blocks the surface can pass through."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    B = 12
    nb = np.maximum(np.ceil((hi - lo) / h / B).astype(int), 1)
    cen = np.stack(np.meshgrid(*[lo[i] + (np.arange(nb[i]) + 0.5) * B * h for i in range(3)], indexing='ij'), -1).reshape(-1, 3).astype(F)
    dc = fn(cen)
    vol = np.repeat(np.repeat(np.repeat(dc.reshape(nb), B, 0), B, 1), B, 2).astype(F)
    near = np.flatnonzero(np.abs(dc) < B * h * 1.35)
    off = (np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3) * h).astype(F)
    ijk = np.stack(np.unravel_index(near, nb), 1)
    per = max(1, chunk // len(off))
    for s in range(0, len(near), per):
        ix = ijk[s:s + per]
        base = (lo + ix * B * h).astype(F)
        d = fn((base[:, None] + off[None]).reshape(-1, 3)).reshape(-1, B, B, B)
        for (a, b, c), blk in zip(ix, d):
            vol[a * B:a * B + B, b * B:b * B + B, c * B:c * B + B] = blk
    if vol.min() >= 0 or vol.max() <= 0:
        return np.zeros((0, 3), F), np.zeros((0, 3), int)
    ve, fa, _, _ = marching_cubes(vol, 0.0, spacing=(h, h, h))
    return (ve + lo).astype(F), fa[:, ::-1]


def raycast_front(fn, xz, y0=-1.6, y1=0.6, steps=48):
    """First surface point met going from the viewer (-y) into the scene at each (x, z)."""
    xz = np.asarray(xz, F).reshape(-1, 2)
    y = np.full(len(xz), y0, F)
    for _ in range(steps):
        d = fn(np.stack([xz[:, 0], y, xz[:, 1]], 1))
        y = np.minimum(y + d * 0.8, y1)
    return np.stack([xz[:, 0], y, xz[:, 1]], 1)
