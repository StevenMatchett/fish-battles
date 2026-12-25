"""Effect atlases, all computed from noise: nothing here comes from a photo or another game.

  python make_textures.py [smoke] [fire] [sprites] [decals]      -> client/public/tex/fx_*.webp

smoke   4x4 @256  R/G/B = light arriving from the right / above / the left, A = opacity
fire    8x4 @256  a fireball turning to smoke. R = heat, G = light from above, B = from the side, A = opacity
sprites 4x4 @256  small things, see SPRITES in scene/fx_particles.js for the order
decals  4x4 @256  bullet marks by surface (rows 0-1), scorches 512 px (rows 2-3) + matching normal map
"""
import sys, os
import numpy as np
from scipy import ndimage as ndi
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../client/public/tex')
C = 256
rng = np.random.default_rng(1944)
F = np.float32
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def periodic(shape, freq, seed):
    """Smooth periodic value noise in -1..1 (cubic interpolation of a random lattice)."""
    r = np.random.default_rng(seed)
    g = r.uniform(-1, 1, (freq,) * len(shape)).astype(F)
    co = np.meshgrid(*[np.arange(n) * freq / n for n in shape], indexing='ij')
    return ndi.map_coordinates(g, co, order=3, mode='grid-wrap').astype(F)


def fbm(shape, base, octs, seed, gain=0.5, billow=False):
    out, a, tot = np.zeros(shape, F), 1.0, 0
    for o in range(octs):
        n = periodic(shape, base * 2 ** o, seed + o * 17)
        out += a * ((1 - 2.2 * np.abs(n)) if billow else n)
        tot += a
        a *= gain
    return out / tot


def save(name, a, q=88):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA' if a.shape[2] == 4 else 'RGB')
    p = os.path.join(OUT, name)
    im.save(p, quality=q, method=6, exact=True, alpha_quality=92)
    print(name, im.size, os.path.getsize(p) // 1024, 'KB')


def edge(n=C, w=0.1):
    y, x = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
    return ss(1.0, 1 - w * 2, np.abs(x)) * ss(1.0, 1 - w * 2, np.abs(y))


def bleed(rgb, a, it=60):
    """Carry colour outwards under transparent pixels so mipmaps have no fringe."""
    w = np.clip(a, 0, 1)[..., None] + 1e-6
    c, k = rgb * w, w
    for s in (2, 6, 18):
        c2, k2 = ndi.gaussian_filter(c, (s, s, 0)), ndi.gaussian_filter(k, (s, s, 0))
        m = np.clip(a * 12, 0, 1)[..., None]
        rgb = rgb * m + (c2 / k2) * (1 - m)
        c, k = rgb * (k2 + 1e-6), k2 + 1e-6
    return rgb


# ---------------------------------------------------------------- volumes
N = 176
ax = np.linspace(-1, 1, N, dtype=F)
Z, Y, X = np.meshgrid(ax, ax, ax, indexing='ij')  # view along z, y up


def render(den, heat=None, k=9.0, shadow=5.0):
    """Orthographic march down z with light from the right, above, the left. Returns 2D maps, y down."""
    dz = 2 / N
    d = den * k * dz
    through = np.exp(-(np.cumsum(d, 0) - d))
    a = through * (1 - np.exp(-d))
    s = den * shadow * dz
    # multiple scattering: a slow second lobe keeps thick smoke from going black
    lit = lambda t: 0.62 * np.exp(-t) + 0.38 * np.exp(-t * 0.22)
    top = lit(np.cumsum(s[:, ::-1], 1)[:, ::-1])
    right = lit(np.cumsum(s[:, :, ::-1], 2)[:, :, ::-1])
    left = lit(np.cumsum(s, 2))
    al = a.sum(0)
    n = np.maximum(al, 1e-4)
    out = [(a * q).sum(0) / n for q in (right, top, left)] + [al]
    if heat is not None:
        out.append((a * heat).sum(0) / n)
    return [ndi.zoom(o, C / N, order=1)[::-1] for o in out]


def smoke():
    big = [fbm((N, N, N), 4, 5, 100 + i * 50, 0.62, billow=True) for i in range(4)]
    soft = [fbm((N, N, N), 2, 5, 900 + i * 50, 0.55) for i in range(4)]
    atlas = np.zeros((C * 4, C * 4, 4), F)
    for i in range(16):
        b, s = np.roll(big[i % 4], (i * 31, i * 17, i * 11), (0, 1, 2)), np.roll(soft[(i + 1) % 4], (i * 7, i * 41, i * 23), (0, 1, 2))
        # several overlapping lobes, so no two puffs share a silhouette
        r = np.random.default_rng(i)
        f = np.full((N, N, N), -9, F)
        if i < 8:  # billowing smoke
            for _ in range(8):
                c, rad = r.uniform(-0.42, 0.42, 3), r.uniform(0.28, 0.46)
                f = np.maximum(f, rad - np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2))
            den = ss(-0.02, 0.17 + 0.03 * (i % 4), f - 0.1 + b * 0.3 + s * 0.16) * (0.45 + 0.55 * ss(-0.3, 0.5, s))
            m = render(den, k=9, shadow=6)
        elif i < 12:  # thin wisps: ridged, sheared noise
            w = np.abs(s + 0.35 * b)
            env = ss(1.0, 0.1, np.sqrt(X ** 2 + Y ** 2 + (Z * 1.2) ** 2) + 0.3 * s) ** 1.5
            den = ss(0.3, 0.0, w) * env * (0.6 + 0.6 * b).clip(0)
            m = render(den, k=5, shadow=3)
        else:  # ragged dust with fine grit in it
            for _ in range(9):
                c, rad = r.uniform(-0.45, 0.45, 3), r.uniform(0.25, 0.44)
                f = np.maximum(f, rad - np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2))
            den = ss(-0.08, 0.36, f - 0.06 + s * 0.42 + b * 0.2)
            m = render(den, k=6, shadow=4)
        R, T, L, A = m
        A = A * edge()
        if i >= 12:
            g = ndi.gaussian_filter(r.standard_normal((C, C)), 0.8)
            A = np.clip(A * (1 + 0.22 * g), 0, 1)
        rgb = bleed(np.stack([R, T, L], -1), A)
        y, x = divmod(i, 4)
        atlas[y * C:y * C + C, x * C:x * C + C] = np.dstack([rgb, A])
    save('fx_smoke.webp', atlas, 84)


def fire():
    """A pyroclastic ball: a sphere pushed about by billow noise that swells, rises and burns out."""
    b = fbm((N, N, N), 4, 5, 4000, 0.62, billow=True)
    s = fbm((N, N, N), 2, 4, 5000, 0.5)
    atlas = np.zeros((C * 4, C * 8, 4), F)
    for i in range(32):
        t = i / 31
        R = 0.12 + 0.52 * (1 - np.exp(-t * 7)) + 0.09 * t
        rise = -0.12 + 0.3 * t
        px, py, pz = X / (0.55 + R * 0.9), (Y - rise) / (0.55 + R * 0.9), Z / (0.55 + R * 0.9)
        # noise moves outwards with the front and rolls upwards
        at = lambda v, o: ndi.map_coordinates(v, [((q * 0.5 + 0.5) * N + k) % N for q, k in ((pz, o * 3), (py - t * 0.34, 0), (px, o * 5))], order=1, mode='grid-wrap')
        B, S = at(b, 2 * t), at(s, 9)
        r = np.sqrt(X ** 2 + ((Y - rise) * (1.12 - 0.12 * t)) ** 2 + Z ** 2)
        f = R - r + (B * 0.42 + S * 0.4) * (0.2 + R) * (0.8 + 0.5 * t)
        den = ss(-0.01, 0.06 + 0.14 * t, f)
        # burnt-through holes as it thins
        den *= ss(1.25 * t - 0.75, 1.25 * t - 0.2, S * 0.5 + 0.5 + 0.25 * B)
        cool = 1.18 - 1.45 * t ** 0.62
        heat = np.clip(cool + 0.55 * ss(-0.02, 0.35, f) - 0.95 * ss(-0.35, 0.65, B) * (0.25 + 1.1 * t) + 0.12 * S, 0, 1.3) / 1.3
        Rr, T, L, A, H = render(den, heat, k=11 - 6 * t, shadow=6)
        A = A * edge(w=0.06)
        rgb = bleed(np.stack([H, T, Rr], -1), A)
        y, x = divmod(i, 8)
        atlas[y * C:y * C + C, x * C:x * C + C] = np.dstack([rgb, A])
    save('fx_fire.webp', atlas, 84)


# ---------------------------------------------------------------- sprites
v, u = np.mgrid[0:C, 0:C].astype(F) / (C - 1) * 2 - 1
v = -v  # up
rad, ang = np.hypot(u, v), np.arctan2(v, u)


def flash_front(seed, spikes):
    r = np.random.default_rng(seed)
    n = fbm((C, C), 5, 5, seed, 0.6)
    warp = ang + n * 0.35
    g = np.zeros((C, C), F)
    for _ in range(spikes):
        a, L, w = r.uniform(-np.pi, np.pi), r.uniform(0.6, 1.0), r.uniform(0.13, 0.3)
        d = np.abs(np.angle(np.exp(1j * (warp - a))))
        q = rad / L
        g = np.maximum(g, np.exp(-(d / (w * (1.15 - q).clip(0.02))) ** 2) * ss(1.05, 0.1, q) ** 1.4)
    core = np.exp(-(rad / 0.12) ** 2) * 1.2 + np.exp(-(rad / 0.27) ** 2) * 0.35
    return np.clip((g * (0.7 + 0.5 * n) + core) * ss(1, 0.75, rad), 0, 1)


def droplets(seed, n, lo, hi, spread, stretch=1.0, grav=0.0):
    """A scatter of small round-ended blobs. Returns alpha and a fake highlight."""
    r = np.random.default_rng(seed)
    a, hl = np.zeros((C, C), F), np.zeros((C, C), F)
    for _ in range(n):
        th, d = r.uniform(-np.pi, np.pi), spread * r.power(1.3)
        cx, cy, s = np.cos(th) * d, np.sin(th) * d, r.uniform(lo, hi) * (1.2 - d)
        st = 1 + stretch * r.uniform(0, 1) * d
        du, dv = u - cx, v - cy
        p, q = du * np.cos(th) + dv * np.sin(th), -du * np.sin(th) + dv * np.cos(th)
        e = np.sqrt((p / st) ** 2 + q ** 2) / s
        m = ss(1.15, 0.75, e)
        a = np.maximum(a, m)
        hl = np.maximum(hl, m * np.exp(-((du + s * 0.3) ** 2 + (dv - s * 0.35) ** 2) / (s * 0.35) ** 2))
    return a, hl


def leaf(seed, hue):
    r = np.random.default_rng(seed)
    n = fbm((C, C), 6, 4, seed)
    x = u * 1.06
    w = 0.4 * np.clip(1 - np.abs(x) ** 2.2, 0, 1) ** 0.8 * (1 - 0.32 * x) + 0.02 * np.sin(x * 60)
    bend = v - 0.09 * np.sin(x * 2.2)
    a = ss(w + 0.015, w - 0.015, np.abs(bend)) * (np.abs(x) < 0.97)
    a = np.maximum(a, ss(0.022, 0.01, np.abs(bend)) * (x > -1.03) * (x < -0.6))
    vein = ss(0.02, 0.004, np.abs(bend)) + 0.5 * ss(0.12, 0.0, np.abs(((np.abs(bend) * 1.1 - x) * 7) % 1 - 0.5)) * 0.6
    base = np.array(hue, F)[None, None] * (1 + 0.35 * n[..., None]) * (1 - 0.32 * vein[..., None])
    spot = ss(0.3, 0.6, fbm((C, C), 9, 3, seed + 3))[..., None]
    return base * (1 - 0.5 * spot), a


def sprites():
    cells = []
    grey = lambda g: (np.dstack([g] * 3), g)
    for s, k in ((11, 5), (12, 7), (13, 4), (14, 9)):  # 0-3 muzzle flash, head on
        cells.append(grey(flash_front(s, k)))
    # 4 flame along +x: a hot tongue breaking up at the tip
    n = fbm((C, C), 5, 5, 21, 0.6)
    x = u * 0.5 + 0.5
    w = 0.3 * np.sqrt(np.clip(x * 5, 0, 1)) * (1 - x) ** 0.7 + 0.02
    g = np.exp(-(np.abs(v + n * 0.13 * x) / w) ** 2) * ss(0.98, 0.5, x + n * 0.25) * ss(0, 0.05, x)
    cells.append(grey(np.clip(g * 1.3, 0, 1)))
    cells.append(grey(np.clip(0.75 * np.exp(-(rad / 0.16) ** 2) + 0.4 * np.exp(-(rad / 0.42) ** 2), 0, 1) * ss(1, 0.7, rad)))  # 5 glow
    cells.append(grey(np.exp(-(v / 0.14) ** 2) * ss(-1, 0.55, u) ** 1.7 * ss(1, 0.8, u)))  # 6 streak, head at +x
    # 7 ripple: a few concentric crests, broken up
    n = fbm((C, C), 4, 4, 31)
    q = rad + n * 0.02
    rip = sum(a * np.exp(-((q - r) / w) ** 2) for r, w, a in ((0.86, 0.035, 1), (0.7, 0.03, 0.55), (0.55, 0.028, 0.3), (0.4, 0.03, 0.15)))
    cells.append(grey(np.clip(rip * (0.75 + 0.5 * n), 0, 1)))
    # 8 a standing sheet of water, 9 loose spray
    n = fbm((C, C), 7, 5, 41, 0.62)
    fan = u / (0.35 + 0.8 * np.clip(v * 0.5 + 0.5, 0, 1))
    col = np.abs(fan + 0.16 * n) / 0.62
    streak = ndi.gaussian_filter1d(np.random.default_rng(5).standard_normal((C, C)).astype(F), 14, axis=0)
    streak = ndi.gaussian_filter1d(streak, 1.2, axis=1)
    streak /= streak.std()
    streak = ndi.map_coordinates(streak, [np.mgrid[0:C, 0:C][0], np.clip((fan * 0.5 + 0.5) * C, 0, C - 1)], order=1)
    a = ss(1.1, 0.2, col) * ss(0.85, -0.5, v + 0.75 * n + 0.22 * streak + 0.7 * fan ** 2) * ss(-1, -0.9, v) * np.clip(0.45 + 0.35 * streak + 0.3 * n, 0, 1)
    d, hl = droplets(42, 90, 0.008, 0.03, 0.85, 2.5)
    a = np.clip(a + d * ss(-0.5, 0.3, v) * 0.7, 0, 1) * edge()
    cells.append((np.dstack([np.clip(0.6 + 0.4 * n + hl * 0.5, 0, 1)] * 3), a))
    d, hl = droplets(43, 200, 0.008, 0.04, 0.95, 3)
    mist = 0.18 * np.exp(-(rad / 0.45) ** 2) * (1 + n)
    cells.append((np.dstack([np.clip(0.62 + hl, 0, 1)] * 3), np.clip(d * 0.9 + mist, 0, 1) * edge()))
    # 10 blood mist: fine droplets hanging in a haze
    n = fbm((C, C), 5, 5, 51, 0.6)
    d, hl = droplets(52, 260, 0.006, 0.03, 0.9, 2.2)
    haze = ss(0.15, 0.95, (1 - rad) + n * 0.45) * 0.75
    cells.append((np.dstack([np.clip(0.55 + 0.35 * n + 0.6 * hl, 0, 1)] * 3), np.clip(haze + d * 0.6, 0, 1) * edge()))
    # 11 clods of earth thrown out from the middle
    n = fbm((C, C), 20, 3, 61)
    d, hl = droplets(62, 130, 0.012, 0.055, 0.95, 1.6)
    d = d * ss(-0.35, 0.0, n + 0.25)
    cells.append((np.dstack([np.clip(0.55 + 0.6 * n + 0.3 * hl, 0, 1)] * 3), d * edge()))
    # 12 splinters: slivers flying outwards
    r = np.random.default_rng(71)
    a, c = np.zeros((C, C), F), np.zeros((C, C), F)
    for _ in range(46):
        th, d0, L, w, tilt = r.uniform(-np.pi, np.pi), r.uniform(0.1, 0.8), r.uniform(0.05, 0.2), r.uniform(0.006, 0.018), r.normal(0, 0.5)
        cx, cy, t = np.cos(th) * d0, np.sin(th) * d0, th + tilt
        p, q = (u - cx) * np.cos(t) + (v - cy) * np.sin(t), -(u - cx) * np.sin(t) + (v - cy) * np.cos(t)
        m = ss(1.1, 0.7, np.abs(p) / L) * ss(1.2, 0.7, np.abs(q) / (w * (1.1 - np.abs(p) / L).clip(0.05)))
        a = np.maximum(a, m)
        c = np.where(m > 0.4, r.uniform(0.55, 1), c)
    cells.append((np.dstack([np.clip(c, 0.4, 1)] * 3), a * edge()))
    # 13 spark star
    st = np.exp(-(rad / 0.09) ** 2) + 0.55 * np.exp(-np.abs(u) / 0.22 - np.abs(v) / 0.012) + 0.4 * np.exp(-np.abs(v) / 0.16 - np.abs(u) / 0.012)
    cells.append(grey(np.clip(st, 0, 1) * ss(1, 0.7, rad)))
    cells.append(leaf(81, (0.46, 0.3, 0.1)))  # 14, 15 dead leaves
    cells.append(leaf(82, (0.4, 0.38, 0.13)))
    atlas = np.zeros((C * 4, C * 4, 4), F)
    for i, (rgb, a) in enumerate(cells):
        y, x = divmod(i, 4)
        if i > 7:
            rgb = bleed(rgb.astype(F), a)
        atlas[y * C:y * C + C, x * C:x * C + C] = np.dstack([rgb, a])
    save('fx_sprites.webp', atlas, 88)


# ---------------------------------------------------------------- decals
def crater(seed, hole, chip, depth, jag, lip):
    """Height field of a bullet strike: a deep hole, a broken shallow chip round it, a raised lip."""
    n = fbm((C, C), 5, 5, seed, 0.6)
    a = ang + 0.25 * n
    r = np.random.default_rng(seed)
    edge_r = np.zeros((C, C), F)
    for k in range(2, 11):
        edge_r += np.cos(k * a + r.uniform(0, 6.28)) * r.normal(0, 1) / k ** 0.8
    q = rad * (1 + jag * edge_r * 0.35 + jag * n * 0.5)
    q = np.maximum(q, chip * ss(0.62, 0.92, rad) * 1.3)
    h = -depth * ss(chip, chip * 0.72, q) * (0.75 + 0.5 * n) - ss(hole * 1.25, hole * 0.7, q) * 1.0
    h += lip * np.exp(-((q - chip * 1.06) / (chip * 0.12)) ** 2)
    return h, q, n


def normal_of(h, k):
    g = ndi.gaussian_filter(h, 0.8)
    dy, dx = np.gradient(g)
    nx, ny = -dx * k, dy * k
    nz = np.ones_like(nx)
    L = np.sqrt(nx ** 2 + ny ** 2 + 1)
    return np.dstack([nx / L, ny / L, nz / L]) * 0.5 + 0.5


def decals():
    col, nor = np.zeros((C * 4, C * 4, 4), F), np.zeros((C * 4, C * 4, 3), F)
    nor[..., :] = (0.5, 0.5, 1)
    V = lambda *c: np.array(c, F)[None, None]
    mix = lambda a, b, t: a * (1 - t[..., None]) + b * t[..., None]
    # name, hole, chip, depth, jag, lip, fresh colour, hole colour, rim smudge
    rows = [
        ('stone', 0.13, 0.5, 0.3, 0.9, 0.0, (0.55, 0.52, 0.46), (0.075, 0.07, 0.062), (0.62, 0.6, 0.55)),
        ('plaster', 0.13, 0.6, 0.3, 1.2, 0.04, (0.6, 0.55, 0.47), (0.06, 0.05, 0.042), (0.72, 0.7, 0.64)),
        ('brick', 0.14, 0.5, 0.34, 1.0, 0.0, (0.5, 0.24, 0.15), (0.07, 0.035, 0.028), (0.55, 0.36, 0.28)),
        ('wood', 0.17, 0.3, 0.2, 0.5, 0.14, (0.6, 0.44, 0.26), (0.03, 0.021, 0.015), (0.36, 0.25, 0.15)),
        ('metal', 0.17, 0.32, 0.25, 0.15, 0.25, (0.2, 0.195, 0.19), (0.02, 0.02, 0.022), (0.16, 0.15, 0.14)),
        ('dirt', 0.2, 0.62, 0.3, 0.9, 0.2, (0.11, 0.08, 0.052), (0.035, 0.026, 0.018), (0.17, 0.13, 0.085)),
        ('cloth', 0.12, 0.26, 0.15, 0.8, 0.1, (0.3, 0.25, 0.17), (0.035, 0.03, 0.022), (0.24, 0.2, 0.13)),
        ('stone2', 0.12, 0.6, 0.26, 1.3, 0.0, (0.53, 0.5, 0.44), (0.07, 0.066, 0.06), (0.6, 0.58, 0.52)),
    ]
    for i, (name, hole, chip, depth, jag, lip, fresh, dark, rim) in enumerate(rows):
        h, q, n = crater(200 + i, hole, chip, depth, jag, lip)
        grain = fbm((C, C), 24, 3, 300 + i)
        inner, core = ss(chip * 1.02, chip * 0.9, q), ss(hole * 1.3, hole * 0.75, q)
        a = inner.copy()
        c = V(*rim) * (1 + 0.15 * grain[..., None])
        c = mix(c, V(*fresh) * (0.86 + 0.3 * n[..., None] + 0.22 * grain[..., None]), inner)
        if name == 'wood':  # torn fibres run with the grain (up)
            r = np.random.default_rng(9)
            for _ in range(38):
                x0, L, w, up = r.normal(0, 0.13), r.uniform(0.15, 0.62), r.uniform(0.007, 0.022), r.choice([-1, 1])
                t = np.clip(v * up / L, 0, 1)
                m = ss(w * 1.3, w * 0.5, np.abs(u - x0 - 0.05 * t * np.sign(x0))) * (v * up > -0.02) * ss(1, 0.7, t)
                a = np.maximum(a, m * 0.95)
                c = mix(c, V(0.62, 0.46, 0.28) * r.uniform(0.6, 1.15), m)
                h += m * 0.12 * r.uniform(-1, 1)
            for x0 in (-0.02, 0.035):
                m = ss(0.018, 0.004, np.abs(u - x0 + 0.02 * n)) * ss(0.8, 0.3, np.abs(v))
                a, c = np.maximum(a, m * 0.85), mix(c, V(0.05, 0.035, 0.025), m)
        if name == 'plaster':  # hairline cracks and a layer edge
            layer = ss(chip * 0.72, chip * 0.66, q)
            c = mix(c, V(0.42, 0.36, 0.29) * (0.8 + 0.5 * n[..., None]), layer)
            h -= layer * 0.16
        if name in ('plaster', 'stone', 'stone2', 'brick'):
            r = np.random.default_rng(40 + i)
            for _ in range(5):
                th = r.uniform(-np.pi, np.pi)
                d = np.abs(np.angle(np.exp(1j * (ang - th - 0.3 * n)))) * rad
                m = ss(0.012, 0.003, d) * ss(r.uniform(0.7, 0.95), 0.4, rad)
                a, c = np.maximum(a, m * 0.7), mix(c, V(*dark) * 1.8, m * 0.8)
                h -= m * 0.08
            dust = ss(1.0, 0.4, rad + 0.25 * n) * 0.3
            a = np.maximum(a, dust)
        if name == 'metal':
            sc = np.random.default_rng(3).standard_normal((C, C))
            burr = np.exp(-((q - hole * 1.5) / (hole * 0.3)) ** 2)
            c = mix(c, V(0.4, 0.39, 0.37) * (0.75 + 0.35 * n[..., None] + 0.3 * grain[..., None]), burr * (0.55 + 0.45 * n))
            soot = ss(0.8, 0.25, rad + 0.2 * n) * 0.55
            c, a = mix(c, V(0.03, 0.028, 0.026), (1 - inner) * 1.0), np.maximum(a, soot)
        if name == 'dirt':
            a = np.maximum(a * 0.92, ss(0.95, 0.3, rad + 0.5 * n) * 0.55)
        c = mix(c, V(*dark), core)
        a = np.maximum(a, core)
        occ = np.clip(1 + (ndi.gaussian_filter(h, 7) - h) * -0.0 + np.minimum(0, h - ndi.gaussian_filter(h, 7)) * 1.1, 0.45, 1)
        c = c * occ[..., None]
        a = a * edge(w=0.04)
        y, x = divmod(i, 4)
        col[y * C:y * C + C, x * C:x * C + C] = np.dstack([bleed(c.astype(F), a), a])
        nor[y * C:y * C + C, x * C:x * C + C] = normal_of(h, 26)
    # two scorches, 512 px each: soot thrown out in rays, a scooped middle, crumbs of soil
    S = 512
    y, x = np.mgrid[0:S, 0:S].astype(F) / (S - 1) * 2 - 1
    R, A = np.hypot(x, y), np.arctan2(-y, x)
    for i in range(2):
        n, fine = fbm((S, S), 5, 6, 700 + i * 40, 0.6), fbm((S, S), 40, 3, 800 + i * 40)
        ray = np.zeros((S, S), F)
        r = np.random.default_rng(70 + i)
        for k in range(3, 46):
            ray += np.cos(k * A + r.uniform(0, 6.28)) * r.normal(0, 1) / k ** 0.45
        ray /= ray.std()
        soot = ss(0.98, 0.12, R + 0.1 * ray * R + 0.26 * n) ** 1.5
        pit = ss(0.3, 0.1, R + 0.12 * n)
        crumbs = ss(0.32, 0.5, fine + 0.35 * n) * ss(0.95, 0.2, R)
        c = V(0.03, 0.026, 0.022) * (1 + 0.6 * fine[..., None])
        c = mix(c, V(0.1, 0.078, 0.055) * (1 + fine[..., None]), pit * 0.8)
        c = mix(c, V(0.17, 0.135, 0.095) * (0.8 + 0.8 * fine[..., None]), crumbs * 0.8)
        a = np.clip(np.maximum(soot * 0.94, crumbs * 0.8), 0, 1) * ss(1, 0.88, R)
        h = -pit * 1.4 + crumbs * 0.4 + 0.25 * fine * soot + 0.4 * np.exp(-((R - 0.33) / 0.07) ** 2) * (1 + n)
        sl = (slice(S, 2 * S), slice(i * S, i * S + S))
        col[sl] = np.dstack([bleed(np.clip(c, 0, 1).astype(F), a), a])
        nor[sl] = normal_of(h, 16)
    # albedo above is linear; store as sRGB
    rgb = np.clip(col[..., :3], 0, 1)
    col[..., :3] = np.where(rgb < 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055)
    save('fx_decals.webp', col, 88)
    save('fx_decals_n.webp', nor, 90)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k in sys.argv[1:] or ['smoke', 'fire', 'sprites', 'decals']:
        globals()[k]()
