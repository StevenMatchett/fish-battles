"""Vectorised value noise, ridges and cells on 3D points."""
import numpy as np
def _h(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1274126177 + s * 974711) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1103515245) & 0xffffffff
    n = ((n ^ (n >> 16)) * 2246822519) & 0xffffffff
    return ((n ^ (n >> 15)) & 0xffffff) / 0xffffff
def value(p, f=1.0, s=0):
    q = np.asarray(p) * f; i = np.floor(q).astype(np.int64); t = q - i; t = t * t * t * (t * (t * 6 - 15) + 10)
    x, y, z = i[..., 0], i[..., 1], i[..., 2]; a, b, c = t[..., 0], t[..., 1], t[..., 2]; r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                r = r + _h(x + dx, y + dy, z + dz, s) * (a if dx else 1 - a) * (b if dy else 1 - b) * (c if dz else 1 - c)
    return r
def fbm(p, f=1.0, o=4, s=0, g=0.5):
    r = 0; a = 1; n = 0
    for k in range(o): r = r + a * value(p, f * 2.03 ** k, s + k * 17); n += a; a *= g
    return r / n
def ridge(p, f=1.0, o=4, s=0, g=0.5):
    r = 0; a = 1; n = 0
    for k in range(o): r = r + a * (1 - abs(value(p, f * 2.03 ** k, s + k * 17) * 2 - 1)); n += a; a *= g
    return r / n
def cell(p, f=1.0, s=0):
    """(distance to nearest feature, distance to second, id)"""
    q = np.asarray(p) * f; i = np.floor(q).astype(np.int64); d1 = np.full(q.shape[:-1], 9.0); d2 = d1.copy(); idn = np.zeros(q.shape[:-1])
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = i + [dx, dy, dz]; h = [_h(c[..., 0], c[..., 1], c[..., 2], s + m) for m in (1, 2, 3)]
                d = np.sqrt(sum((c[..., m] + h[m] - q[..., m]) ** 2 for m in range(3)))
                n = d < d1; d2 = np.where(n, d1, np.minimum(d2, d)); d1 = np.where(n, d, d1); idn = np.where(n, h[0], idn)
    return d1, d2, idn
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
