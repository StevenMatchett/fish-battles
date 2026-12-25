"""Packs the rendered cells into atlases and makes the water, noise and bark textures.
   python pack.py <cells dir> <aframe-enviropacks asset dir>"""
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
CELLS, SCANS = sys.argv[1:3]
OUT = os.path.join(os.path.dirname(__file__), '../../client/public/tex/')
rng = np.random.default_rng(5)

def bleed(a):
    """Fill the colour of see-through pixels from the nearest leaf, so mipmaps don't get dark fringes."""
    al = a[..., 3]; i = ndi.distance_transform_edt(al < 200, return_distances=False, return_indices=True)
    return a[i[0], i[1]][..., :3]
def cell(name, size):
    a = np.array(Image.open(f'{CELLS}/{name}_a.png').convert('RGBA')); n = np.array(Image.open(f'{CELLS}/{name}_n.png').convert('RGBA'))
    al = a[..., 3].astype(float); n = n[..., :3].copy()
    a4 = np.dstack([bleed(a), np.clip(al * 1.15, 0, 255).astype('u1')]); i = ndi.distance_transform_edt(al < 200, return_distances=False, return_indices=True); n = n[i[0], i[1]]
    b = 6; a4[:b, :, 3] = 0; a4[:, :b, 3] = 0; a4[:, -b:, 3] = 0
    f = lambda q: np.array(Image.fromarray(q).resize((size, size), Image.LANCZOS)) if q.shape[0] != size else q
    return f(a4), f(n)
def mute(rgb, k=0.80):
    """Outdoor greens are duller than they are remembered."""
    g = rgb[..., :3].astype(float); y = g @ [.3, .59, .11]; out = rgb.copy(); out[..., :3] = np.clip(y[..., None] + (g - y[..., None]) * k, 0, 255); return out
def atlas(out, names, cols, size):
    rows = -(-len(names) // cols); A = np.zeros((rows * size, cols * size, 4), 'u1'); N = np.full((rows * size, cols * size, 3), (128, 128, 255), 'u1')
    for k, name in enumerate(names):
        if not name: continue
        y, x = (k // cols) * size, (k % cols) * size; A[y:y + size, x:x + size], N[y:y + size, x:x + size] = cell(name, size)
    Image.fromarray(mute(A)).save(f'{OUT}nat_{out}.webp', quality=86, alpha_quality=90, method=6, exact=True)
    Image.fromarray(N if out == 'leaves' else np.array(Image.fromarray(N).resize((cols * size // 2, rows * size // 2), Image.LANCZOS))).save(f'{OUT}nat_{out}_n.webp', quality=88, method=6)
atlas('leaves', ['elm', 'beech', 'thorn', 'ivy'], 2, 1024)
atlas('plants', ['grass1', 'grass2', 'grass3', 'dry1', 'nettle', 'daisy', 'butter', 'poppy', 'dock', 'clover', 'fern', '', 'litter', 'litter2', '', ''], 4, 512)
for name, k in (('thicket', .74), ('turf', .85)):
    Image.fromarray(mute(np.array(Image.open(f'{CELLS}/{name}_a.png').convert('RGB')), k)).save(f'{OUT}nat_{name}.webp', quality=88, method=6)
    Image.open(f'{CELLS}/{name}_n.png').convert('RGB').save(f'{OUT}nat_{name}_n.webp', quality=86, method=6)

# ---- tileable noise by shaping white noise in the frequency domain
def spectral(n, f):
    k = np.fft.fftfreq(n) * n; K = np.hypot(k[:, None], k[None, :]); h = np.fft.ifft2(np.fft.fft2(rng.normal(size=(n, n))) * f(K, k[:, None], k[None, :])).real
    return (h - h.mean()) / h.std()
fbm = lambda n, p=1.7, lo=1: spectral(n, lambda K, *_: np.where(K >= lo, np.maximum(K, 1) ** -p, 0))
def normals(h, s):
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s
    v = np.dstack([-gx, gy, np.ones_like(h)]); v /= np.linalg.norm(v, axis=2, keepdims=True); return ((v * .5 + .5) * 255).round().astype('u1')
# slow canal water: soft swell plus wind ripple, a little longer across the flow
w = spectral(512, lambda K, ky, kx: np.exp(-((np.log(np.maximum(np.hypot(kx * 1.35, ky), .5)) - np.log(9)) ** 2) / .9) * (K > 1) + .14 * np.exp(-((K - 42) / 20) ** 2))
Image.fromarray(normals(w, 1.6)).save(f'{OUT}nat_water_n.webp', quality=92, method=6)

# ---- scum sheet: R foam lace, G duckweed, B cloudy noise
n = 1024; wrap = lambda p: np.concatenate([p + [a, b] for a in (-n, 0, n) for b in (-n, 0, n)])
yx = np.stack(np.mgrid[:n, :n], -1).reshape(-1, 2); warp = np.stack([fbm(n, 1.9), fbm(n, 1.9)], -1).reshape(-1, 2) * 9
def lace(count):
    d, _ = cKDTree(wrap(rng.uniform(0, n, (count, 2)))).query(yx + warp, k=2); return (d[:, 1] - d[:, 0]).reshape(n, n)
foam = np.clip(1 - lace(420) / 5.5, 0, 1) * .8 + np.clip(1 - lace(2600) / 3, 0, 1) * .5; foam *= np.clip(.5 + fbm(n, 1.6, 2) * .55, 0, 1); foam += (fbm(n, .9, 4) > 2.1) * .5
weed = np.zeros((n, n)); clump = fbm(n, 1.5, 2)
P = rng.uniform(0, n, (26000, 2)); r = rng.uniform(2, 4.2, len(P)); keep = clump[P[:, 0].astype(int), P[:, 1].astype(int)] + rng.normal(0, .3, len(P)) > -.1
for (y, x), q in zip(P[keep], r[keep]):
    a = np.arange(int(y - q) - 1, int(y + q) + 2); b = np.arange(int(x - q) - 1, int(x + q) + 2); d = np.hypot(a[:, None] - y, b[None] - x); ix = np.ix_(a % n, b % n)
    weed[ix] = np.maximum(weed[ix], np.clip(q - d, 0, 1) * (.6 + .4 * (q - 2) / 2.2 * (1 - d / q / 3)))
cloud = np.clip(fbm(n, 1.6) * .18 + .5, 0, 1)
Image.fromarray((np.dstack([np.clip(foam, 0, 1), weed, cloud]) * 255).astype('u1')).save(f'{OUT}nat_scum.webp', quality=88, method=6)

b = f'{SCANS}/bark_brown_02_2k_jpg/bark_brown_02'
Image.open(b + '_diff_2k.jpg').convert('RGB').resize((1024, 1024), Image.LANCZOS).save(OUT + 'nat_bark.webp', quality=82, method=6)
import glob
nrm = [f for f in glob.glob(b + '*') if 'nor' in f][0]; print(nrm)
Image.open(nrm).convert('RGB').resize((1024, 1024), Image.LANCZOS).save(OUT + 'nat_bark_n.webp', quality=85, method=6)
