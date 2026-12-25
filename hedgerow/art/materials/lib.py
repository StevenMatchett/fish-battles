"""Shared pieces for the surface textures. Everything is periodic (tiles seamlessly) and works on
N x N float32 arrays; heights are in metres so normals and AO have the true slope of the thing."""
import base64, io, json, os, re, struct
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy import fft as sfft
from scipy.spatial import cKDTree

N = 2048  # working size; outputs are reduced from it
SCANS = os.environ.get('HEDGEROW_SCANS', '/tmp/claude-0/s/079128125177/scratchpad/npm')
OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../client/public/tex'))
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
U, V = (xx + 0.5) / N, 1 - (yy + 0.5) / N  # v goes up, as in the game


def rng(seed): return np.random.default_rng(seed)
def lerp(a, b, t): return a + (b - a) * t
def clip(x, a=0., b=1.): return np.clip(x, a, b)
def step(a, b, x):
    t = clip((x - a) / (b - a)); return t * t * (3 - 2 * t)
def rgb(*c): return np.array(c, np.float32) / 255
def mix3(a, b, t):
    """Blend colours (arrays HxWx3 or plain triples) by a mask."""
    return a + (b - a) * t[..., None]
def lum(c): return c @ np.array([.2126, .7152, .0722], np.float32)
def blur(a, s): return nd.gaussian_filter(a, s if a.ndim == 2 else (*np.broadcast_to(s, 2), 0), mode='wrap')


def noise(seed, lo, hi=None, slope=1.0, ax=1.0, ay=1.0):
    """Band-limited periodic noise, about 0 +- 1. lo..hi are cycles per tile; slope is the fall-off of
    amplitude with frequency; ax/ay stretch it (ay=8: features 8x longer along y)."""
    hi = hi or N / 3
    fx = sfft.rfftfreq(N, 1 / N)[None] * ax; fy = sfft.fftfreq(N, 1 / N)[:, None] * ay
    f = np.sqrt(fx * fx + fy * fy); f[0, 0] = 1
    amp = f ** -(slope + 1) * (1 - np.exp(-(f / lo) ** 4)) * np.exp(-(f / hi) ** 4); amp[0, 0] = 0
    ph = rng(seed).standard_normal((2, N, N // 2 + 1))
    a = sfft.irfft2((ph[0] + 1j * ph[1]) * amp, s=(N, N), workers=2)
    return (a / a.std()).astype(np.float32)


def take(img, x, y):
    """Sample a periodic image at pixel positions (bilinear)."""
    c = [np.asarray(y, np.float32) % N, np.asarray(x, np.float32) % N]
    if img.ndim == 2: return nd.map_coordinates(img, c, order=1, mode='grid-wrap').astype(np.float32)
    return np.stack([nd.map_coordinates(img[..., k], c, order=1, mode='grid-wrap') for k in range(img.shape[-1])], -1).astype(np.float32)


def warp(img, dx, dy): return take(img, xx + dx, yy + dy)


# ---------------------------------------------------------------- photo scans (CC0)
def _open(f, rep=1, size=N):
    im = Image.open(f)
    im = im.convert('RGB').resize((size // rep, size // rep), Image.LANCZOS)
    a = np.asarray(im, np.float32) / 255
    return np.tile(a, (rep, rep, 1))
def scan(name, kind, rep=1):
    """kind: diff | nor | rough | ao | disp of the aframe-enviropacks scans."""
    d = f'{SCANS}/aframe-enviropacks/package/asset/'
    folder = next(x for x in sorted(os.listdir(d)) if x.lower().startswith(name.lower()))
    word = {'diff': ('diff', 'color'), 'nor': ('nor_', 'normal'), 'rough': ('rough',), 'ao': ('_ao', 'occlusion'), 'disp': ('disp',)}[kind]
    f = next(x for x in sorted(os.listdir(d + folder)) if any(w in x.lower() for w in word))
    a = _open(f'{d}{folder}/{f}', rep)
    return a if kind in ('diff', 'nor') else a[..., 0]
def fitout(name, i, rep=1):
    """Image i (0 colour, 1 normal, 2 ORM) of a fitout-assets material: a GLB in base64."""
    b = base64.b64decode(re.search(r'"([A-Za-z0-9+/=]{100,})"', open(f'{SCANS}/fitout-assets/package/models/{name}.js').read()).group(1))
    n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); b = b[28 + n:]
    v = j['bufferViews'][j['images'][i]['bufferView']]; o = v.get('byteOffset', 0)
    return _open(io.BytesIO(b[o:o + v['byteLength']]), rep)


def from_normal(nor, metres, flip=False):
    """Height (metres) from a tileable GL normal map, by least squares in Fourier space."""
    n = nor * 2 - 1; z = np.maximum(n[..., 2], .2); p = -n[..., 0] / z; q = n[..., 1] / z * (-1 if flip else 1)
    fx = sfft.rfftfreq(N)[None] * 2 * np.pi; fy = sfft.fftfreq(N)[:, None] * 2 * np.pi
    P, Q = sfft.rfft2(p - p.mean()), sfft.rfft2(q - q.mean())
    d = fx * fx + fy * fy; d[0, 0] = 1
    H = (-1j * fx * P - 1j * fy * Q) / d; H[0, 0] = 0
    return (sfft.irfft2(H, s=(N, N)) * metres / N).astype(np.float32)


def flat(a, s):
    """Take the slow light/dark drift out of a photo so that only its detail is left (mean 1)."""
    l = a if a.ndim == 2 else lum(a); b = blur(l, s)
    return a / b if a.ndim == 2 else a / b[..., None]


# ---------------------------------------------------------------- laid units (stones, bricks, tiles)
class Laid:
    """Units from a label map: id per pixel and distance (px) to the nearest edge between units."""
    def __init__(self, ids):
        self.id = ids; self.n = int(ids.max()) + 1
        e = (ids != np.roll(ids, 1, 0)) | (ids != np.roll(ids, 1, 1)); p = N // 8
        self.d = nd.distance_transform_edt(~np.pad(e, p, mode='wrap'))[p:-p, p:-p].astype(np.float32)
    def per(self, vals): return np.asarray(vals, np.float32)[self.id]
    def rand(self, seed, a=0., b=1.): return self.per(rng(seed).uniform(a, b, self.n))
    def norm(self, seed, s=1.): return self.per(np.clip(rng(seed).standard_normal(self.n), -2.2, 2.2) * s)
    def scatter(self, img, seed, flips=True):
        """Give every unit its own piece of a photo."""
        r = rng(seed); ox, oy = r.integers(0, N, self.n)[self.id], r.integers(0, N, self.n)[self.id]
        x, y = xx.astype(np.int32), yy.astype(np.int32)
        if flips:
            f = r.integers(0, 2, self.n).astype(bool)[self.id]; x = np.where(f, -x, x)
            f = r.integers(0, 2, self.n).astype(bool)[self.id]; x, y = np.where(f, y, x), np.where(f, x, y)
        return img[(y + oy) % N, (x + ox) % N]


def courses(rows, widths, seed, bond=None, wob=0., wx=None, wy=None, jitter=0.):
    """Rows of units. rows: relative heights; widths(row, rng) -> relative widths; bond(row) -> shift 0..1.
    wx/wy: pixel displacement of the joints. Adjacent rows never share ids."""
    r = rng(seed); y = yy if wy is None else (yy + wy); x = xx if wx is None else (xx + wx)
    y = y % N; x = x % N
    edges = np.cumsum(np.asarray(rows, float)); edges = edges / edges[-1] * N
    row = np.minimum(np.searchsorted(edges, y.ravel(), side='right').reshape(N, N), len(rows) - 1)
    ids = np.zeros((N, N), np.int32); base = 0; info = []
    for k in range(len(rows)):
        w = np.asarray(widths(k, r), float); w = w * (1 + r.uniform(-jitter, jitter, len(w))); c = np.cumsum(w); c = c / c[-1] * N
        shift = (bond(k) if bond else r.uniform()) * N; m = row == k
        ids[m] = base + np.minimum(np.searchsorted(c, (x[m] + shift) % N, side='right'), len(w) - 1); base += len(w)
    return ids, row, np.r_[0, edges]


def cells(n, seed, jitter=1., ax=1.):
    """Periodic Voronoi: ids, distance to nearest point, and to the second nearest (px)."""
    r = rng(seed)
    if np.isscalar(n): p = r.uniform(0, N, (n, 2))
    else:
        gy, gx = np.mgrid[0:n[0], 0:n[1]]; p = np.stack([(gx + .5 * (gy % 2)).ravel() / n[1], (gy.ravel() + .5) / n[0]], 1) * N
        p = p + r.uniform(-.5, .5, p.shape) * jitter * N / np.array([n[1], n[0]])
    p %= N; q = np.concatenate([p + np.array([i, j]) * N for i in (-1, 0, 1) for j in (-1, 0, 1)])
    d, i = cKDTree(q * [ax, 1]).query(np.stack([xx.ravel() * ax, yy.ravel()], 1), k=2, workers=2)
    return (i[:, 0] % len(p)).reshape(N, N), d[:, 0].reshape(N, N).astype(np.float32), d[:, 1].reshape(N, N).astype(np.float32)


# ---------------------------------------------------------------- scattered things, z-buffered
class Pile:
    """Leaves, straws, pebbles: small parts dropped on a surface, the highest one showing."""
    def __init__(self, h, col): self.h = h.copy(); self.c = col.copy(); self.k = np.zeros((N, N), np.float32)
    def strand(self, x, y, ang, L, w, z0, z1, col0, col1, bend=0., thick=None, tip=0.15, k=1.):
        """A blade from its foot (x,y): px, height from z0 to z1 m, curling by bend radians."""
        r = L * .5 + w + 2 + abs(bend) * L * .3; ca, sa = np.cos(ang), np.sin(ang)
        cx, cy = x + ca * L / 2, y + sa * L / 2
        X = np.arange(int(cx - r), int(cx + r) + 1); Y = np.arange(int(cy - r), int(cy + r) + 1)
        dx, dy = X[None] - x, Y[:, None] - y
        t = (dx * ca + dy * sa) / L; o = -dx * sa + dy * ca - bend * L * t * t
        W = w * clip(np.minimum((1 - t) / tip, (t + .04) / .04)) ** .7; q = np.abs(o) / np.maximum(W, 1e-3)
        m = (t > 0) & (t < 1) & (q < 1); iy, ix = np.nonzero(m)
        if not len(iy): return
        t, q = t[m], q[m]; Yw, Xw = Y[iy] % N, X[ix] % N
        z = z0 + (z1 - z0) * t + (thick or w * .4 * PX) * np.sqrt(1 - q * q)
        up = z > self.h[Yw, Xw]; Yw, Xw, z, t = Yw[up], Xw[up], z[up], t[up]
        self.h[Yw, Xw] = z; self.c[Yw, Xw] = col0 + (col1 - col0) * t[:, None]; self.k[Yw, Xw] = k
    def pebble(self, x, y, q, r, z, col):
        """A rounded lump about q px in radius, sitting at height z."""
        R_ = int(q * 1.7) + 2; X = np.arange(int(x) - R_, int(x) + R_ + 1); Y = np.arange(int(y) - R_, int(y) + R_ + 1); dx, dy = X[None] - x, Y[:, None] - y
        a = np.arctan2(dy, dx); e = sum(r.uniform(0, .16 / k) * np.cos(k * a + r.uniform(0, 6.3)) for k in (2, 3, 5)); t = np.hypot(dx, dy) / (q * (1 + e)); m = t < 1; iy, ix = np.nonzero(m)
        Yw, Xw = Y[iy] % N, X[ix] % N; zz = z + np.sqrt(1 - t[m] ** 2) * q * r.uniform(.4, .8) * PX; up = zz > self.h[Yw, Xw]; Yw, Xw = Yw[up], Xw[up]
        self.h[Yw, Xw] = zz[up]; self.c[Yw, Xw] = col * r.uniform(.9, 1.06) * (1 - .12 * t[m][up] ** 6)[:, None]; self.k[Yw, Xw] = 0
    def leaf(self, x, y, ang, L, w, z, tiltx, tilty, col, vein=0.12):
        r = L * .5 + 2; X = np.arange(int(x - r), int(x + r) + 1); Y = np.arange(int(y - r), int(y + r) + 1)
        dx, dy = X[None] - x, Y[:, None] - y; ca, sa = np.cos(ang), np.sin(ang)
        a, b = (dx * ca + dy * sa) / (L / 2), (-dx * sa + dy * ca) / (w / 2)
        q = np.abs(b) / np.maximum(np.maximum(1 - a * a, 0) ** .75 * (1 - .28 * a), 1e-3)
        m = (np.abs(a) < 1) & (q < 1); iy, ix = np.nonzero(m)
        if not len(iy): return
        A, B, q = a[m], b[m], q[m]; Yw, Xw = Y[iy] % N, X[ix] % N
        zz = z + (dx * tiltx + dy * tilty)[m] * PX + (np.abs(B) * .12 + .05 * (1 - A * A)) * w * PX  # folded along the rib
        up = zz > self.h[Yw, Xw]; Yw, Xw, zz, A, B, q = Yw[up], Xw[up], zz[up], A[up], B[up], q[up]
        rib = np.exp(-(B / .07) ** 2) * .5 + .22 * np.maximum(0, np.cos((A * 9 - np.abs(B) * 3.2) * np.pi)) ** 8
        self.h[Yw, Xw] = zz; self.c[Yw, Xw] = col * (1 + vein * (rib * 2.2 - .4) - .12 * q[:] ** 4)[:, None]; self.k[Yw, Xw] = 1
PX = 1 / N  # metres per working pixel, set by save()'s callers through metres()
def metres(m):
    global PX
    PX = m / N; return PX


# ---------------------------------------------------------------- out
def ao_of(h, px, strength=1.):
    o = np.zeros_like(h)
    for m, w in ((.004, .5), (.012, .7), (.035, .8), (.1, .5)):
        s = m / px
        if .6 < s < N / 6: o += w * np.maximum(blur(h, s) - h, 0) / m
    return np.exp(-o * strength * 1.6)
def shrink(a, n):
    f = N // n
    return a.reshape(n, f, n, f, *a.shape[2:]).mean((1, 3))
def save(key, m, h, col, rough, metal=0., size=1024, orm=None, nstr=1., ao=1., q=(80, 82, 74), cavity=.35, alpha=None, nsize=None):
    """Writes surf_<key>_{c,n,o}.webp. h in metres over an m-metre tile."""
    px = m / N; A = ao_of(h, px, ao)
    col = clip(col * (1 - cavity * (1 - A))[..., None])  # dirt sits in the hollows: a little of the AO in the paint
    nsize = nsize or size; hs = shrink(h, nsize); d = m / nsize / nstr
    gx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) / (2 * d); gy = (np.roll(hs, 1, 0) - np.roll(hs, -1, 0)) / (2 * d)
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # minified normals flatten out, so put the slope they lose into the roughness
    orm = orm or size // 2
    o = np.stack([A, clip(np.broadcast_to(rough, A.shape), .04), np.broadcast_to(np.float32(metal), A.shape)], -1)
    C = shrink(col.astype(np.float32), size)
    if alpha is not None: C = np.dstack([C, shrink(np.broadcast_to(alpha, A.shape).astype(np.float32), size)])
    tot = 0
    for s, a, k in (('c', C, 0), ('n', n * .5 + .5, 1), ('o', shrink(o, orm), 2)):
        f = f'{OUT}/surf_{key}_{s}.webp'
        Image.fromarray((clip(a) * 255 + .5).astype(np.uint8)).save(f, quality=q[k], method=6, exact=True)
        tot += os.path.getsize(f)
    print(f'{key:10s} {size} {tot / 1024:.0f} KB  albedo {np.round(C[..., :3].mean((0, 1)) * 255)}  slope {np.abs(gx).mean():.2f}', flush=True)
