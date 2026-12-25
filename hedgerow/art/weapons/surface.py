"""Procedural surface library working on baked position maps: 3D noise, decals, height -> normal."""
import numpy as np, math
from PIL import Image, ImageDraw, ImageFont
rng = np.random.default_rng(7)
_T = rng.random(1 << 16).astype(np.float32)


def vnoise(p, f, seed=0):
    """Smooth value noise 0..1 at points p (n,3), frequency f (scalar or 3)."""
    q = p * np.asarray(f, np.float32) + seed * 17.31 + 1000
    i = np.floor(q).astype(np.int64); u = (q - i).astype(np.float32); u = u * u * u * (u * (u * 6 - 15) + 10)
    def h(dx, dy, dz): return _T[((i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791 ^ seed * 7919) & 0xffff]
    a = h(0, 0, 0) * (1 - u[:, 0]) + h(1, 0, 0) * u[:, 0]; b = h(0, 1, 0) * (1 - u[:, 0]) + h(1, 1, 0) * u[:, 0]
    c = h(0, 0, 1) * (1 - u[:, 0]) + h(1, 0, 1) * u[:, 0]; d = h(0, 1, 1) * (1 - u[:, 0]) + h(1, 1, 1) * u[:, 0]
    return (a * (1 - u[:, 1]) + b * u[:, 1]) * (1 - u[:, 2]) + (c * (1 - u[:, 1]) + d * u[:, 1]) * u[:, 2]


def fbm(p, f, oct=4, seed=0, gain=0.5):
    s, a, t = 0, 1, 0; f = np.asarray(f, np.float32)
    for k in range(oct): s = s + a * vnoise(p, f * 2.03 ** k, seed + k * 3); t += a; a *= gain
    return s / t


ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t
def lin(r, g, b):
    c = np.array([r, g, b], np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


class Decal:
    """A drawing on a plane, looked up by position. plane 'side' = (z,y), 'top' = (z,x). Supersampled greyscale."""
    def __init__(s, z0, z1, y0, y1, res=0.00012):
        s.o = (z0, y1); s.res = res; s.im = Image.new('F', (int((z1 - z0) / res), int((y1 - y0) / res)), 0.0); s.d = ImageDraw.Draw(s.im)
    def px(s, z, y): return ((z - s.o[0]) / s.res, (s.o[1] - y) / s.res)
    def line(s, pts, w=0.0003, v=1.0): s.d.line([s.px(*p) for p in pts], fill=v, width=max(1, round(w / s.res)), joint='curve')
    def poly(s, pts, v=1.0): s.d.polygon([s.px(*p) for p in pts], fill=v)
    def sample(s, z, y):
        a = np.asarray(s.im); H, W = a.shape
        fx = (z - s.o[0]) / s.res - 0.5; fy = (s.o[1] - y) / s.res - 0.5
        x0 = np.clip(np.floor(fx).astype(int), 0, W - 2); y0 = np.clip(np.floor(fy).astype(int), 0, H - 2)
        u = np.clip(fx - x0, 0, 1); v = np.clip(fy - y0, 0, 1)
        r = (a[y0, x0] * (1 - u) + a[y0, x0 + 1] * u) * (1 - v) + (a[y0 + 1, x0] * (1 - u) + a[y0 + 1, x0 + 1] * u) * v
        return np.where((fx < 0) | (fy < 0) | (fx > W - 1) | (fy > H - 1), 0, r).astype(np.float32)


# a tiny stroke alphabet, so engraving needs no font files (strokes on a 4 x 6 grid)
F = {'A': '04,60;64,04;12,52', 'B': '00,06,36,45,44,33,03;33,42,41,30,00', 'C': '45,36,16,05,01,10,30,41', 'D': '00,06,26,44,42,20,00', 'E': '40,00,06,46;03,33', 'F': '00,06,46;03,33', 'G': '45,36,16,05,01,10,30,41,43,23',
     'H': '00,06;40,46;03,43', 'I': '20,26', 'J': '46,41,30,10,01', 'K': '00,06;46,02;13,40', 'L': '06,00,40', 'M': '00,06,23,46,40', 'N': '00,06,40,46', 'O': '10,01,05,16,36,45,41,30,10', 'P': '00,06,36,45,44,33,03',
     'Q': '10,01,05,16,36,45,41,30,10;22,40', 'R': '00,06,36,45,44,33,03;23,40', 'S': '45,36,16,05,04,13,33,42,41,30,10,01', 'T': '06,46;26,20', 'U': '06,01,10,30,41,46', 'V': '06,20,46', 'W': '06,10,23,30,46', 'X': '00,46;06,40',
     'Y': '06,23,46;23,20', 'Z': '06,46,00,40', '0': '10,01,05,16,36,45,41,30,10', '1': '15,26,20', '2': '05,16,36,45,44,00,40', '3': '05,16,36,45,44,33,42,41,30,10,01', '4': '30,36,02,42', '5': '46,06,04,34,43,41,30,10,01',
     '6': '36,16,05,01,10,30,41,42,33,13,02', '7': '06,46,10', '8': '13,04,05,16,36,45,44,33,13,02,01,10,30,41,42,33', '9': '10,30,41,45,36,16,05,04,13,43', '.': '20,21', '-': '13,33', '&': '40,05,16,25,02,01,10,20,42', '/': '00,46', ' ': ''}
F['A'] = '00,26,40;12,32'


def engrave(d, z, y, text, h, w=0.00035, flip=False, v=1.0):
    """flip: text on the left (-x) side reads with z increasing away from the viewer's left."""
    s = h / 6; adv = 6 * s
    for ch in text:
        for st in F.get(ch, '').split(';'):
            if st: d.line([(z + (1 if flip else -1) * int(c[0]) * s, y + int(c[1]) * s) for c in st.split(',')], w, v)
        z += (1 if flip else -1) * adv * (0.62 if ch in 'I.1 ' else 1)
    return z


def scratches(z0, z1, y0, y1, n, seed, res=0.0002):
    r = np.random.default_rng(seed); d = Decal(z0, z1, y0, y1, res)
    for _ in range(n):
        z, y = r.uniform(z0, z1), r.uniform(y0, y1); L = r.exponential(0.012) + 0.002; a = r.normal(0, 0.5) if r.random() < 0.7 else r.uniform(0, 3.1); c = r.normal(0, 6)
        pts = [(z + math.cos(a + c * t * L) * t * L, y + math.sin(a + c * t * L) * t * L) for t in np.linspace(0, 1, 6)]
        d.line(pts, res, float(r.uniform(0.25, 1)))
    return d


def tri(x): return np.abs((x % 1) * 2 - 1)


def checker(z, y, pitch=0.0016, ang=0.52):
    """Checkering: little pyramids, 0 in the grooves, 1 at the points."""
    a = tri((z * math.sin(ang) + y * math.cos(ang)) / pitch); b = tri((z * math.sin(ang) - y * math.cos(ang)) / pitch)
    return np.minimum(a, b)


def dist_poly(z, y, poly):
    """Signed distance (positive inside) to a polygon."""
    P = np.array(poly, float); d = np.full(z.shape, 1e9); ins = np.zeros(z.shape, bool)
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]; e = b - a; wz, wy = z - a[0], y - a[1]
        t = np.clip((wz * e[0] + wy * e[1]) / (e @ e), 0, 1); d = np.minimum(d, np.hypot(wz - e[0] * t, wy - e[1] * t))
        c = ((a[1] > y) != (b[1] > y)) & (z < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1] + 1e-12) + a[0]); ins ^= c
    return np.where(ins, d, -d)


def blur_masked(a, m, s):
    from scipy.ndimage import gaussian_filter as g
    w = g(m.astype(np.float32), s); return np.where(m, g(np.where(m, a, 0).astype(np.float32), s) / np.maximum(w, 1e-4), 0)


def height_to_normal(H, pos, pid, tn, k=1.0):
    """Perturb the baked tangent normal by the slope of a height field (metres), using real texel size."""
    def slope(ax):
        f, b = np.roll(H, -1, ax), np.roll(H, 1, ax); pf, pb = np.roll(pos, -1, ax), np.roll(pos, 1, ax)
        L = np.linalg.norm(pf - pb, axis=-1); ok = (np.roll(pid, -1, ax) == pid) & (np.roll(pid, 1, ax) == pid) & (L < 0.004) & (L > 1e-6)
        return np.where(ok, (f - b) / np.maximum(L, 1e-6), 0)
    n = tn.astype(np.float32) * 2 - 1; n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    nz = np.maximum(n[..., 2], 0.05)
    x = n[..., 0] / nz - slope(1) * k; y = n[..., 1] / nz - slope(0) * k
    o = np.stack([x, y, np.ones_like(x)], -1); return o / np.linalg.norm(o, axis=-1, keepdims=True)


def dilate(a, m, r=8):
    from scipy.ndimage import distance_transform_edt as edt
    d, (i, j) = edt(~m, return_indices=True); return a[i, j]
