"""Models leaves, grasses and flowers and renders them to the nature atlases.
   python foliage.py <outdir> [cell,cell...]      writes <cell>_a.png (albedo+alpha) and <cell>_n.png (normal)
   then pack.py turns those into client/public/tex/nat_*.webp
Everything here is original geometry; nothing is downloaded."""
import bpy, sys, os, math
import numpy as np

OUT = sys.argv[1]; WANT = sys.argv[2].split(',') if len(sys.argv) > 2 else None
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(3)
U = lambda a, b, n=None: rng.uniform(a, b, n)


class Mesh:
    """Grows arrays of grid patches: positions, uv, colour (linear albedo), vein strength."""
    def __init__(s): s.v, s.f, s.uv, s.c, s.k, s.n = [], [], [], [], [], 0
    def grid(s, P, uv, col, vein):
        a, b = P.shape[:2]
        i = np.arange(a * b).reshape(a, b) + s.n
        s.f.append(np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4))
        s.v.append(P.reshape(-1, 3)); s.uv.append(uv.reshape(-1, 2))
        s.c.append(np.broadcast_to(col, (a, b, 3)).reshape(-1, 3)); s.k.append(np.full(a * b, vein)); s.n += a * b
    def build(s, fit=False):
        v, f, uv, c, k = (np.concatenate(q) for q in (s.v, s.f, s.uv, s.c, s.k))
        if fit:  # keep the whole spray inside the cell
            lo, hi = v[:, :2].min(0), v[:, :2].max(0); v[:, :2] -= (lo + hi) / 2; v *= 1.95 / (hi - lo).max()
        me = bpy.data.meshes.new('m')
        me.from_pydata(v.tolist(), [], f.tolist())
        me.polygons.foreach_set('use_smooth', np.ones(len(f), bool))
        for name, data in (('col', np.c_[c, k]), ('luv', np.c_[uv, np.zeros(len(uv)), np.ones(len(uv))])):
            at = me.attributes.new(name, 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', data.astype('f').ravel())
        ob = bpy.data.objects.new('m', me); bpy.context.scene.collection.objects.link(ob); return ob


def norm(v): return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-9)
def frame(d, up):
    d = norm(np.asarray(d, float)); s = norm(np.cross(d, up)); return d, s, np.cross(s, d)

SHAPES = {  # half width along the leaf (0..1), as fraction of length
    'ovate': lambda t: 0.36 * np.sin(np.pi * t ** 0.72) ** 0.85,
    'round': lambda t: 0.44 * np.sin(np.pi * t ** 0.85) ** 0.62,
    'lance': lambda t: 0.17 * np.sin(np.pi * t ** 0.6) ** 0.9,
    'hawthorn': lambda t: 0.40 * np.sin(np.pi * t ** 0.62) ** 0.8 * (1 - 0.42 * np.abs(np.sin(t * np.pi * 3.0)) ** 3),
    'ivy': lambda t: np.interp(t, [0, .04, .16, .24, .34, .42, .60, .8, 1], [.05, .30, .44, .52, .36, .33, .30, .16, 0]),
    'nettle': lambda t: 0.30 * np.sin(np.pi * t ** 0.55) ** 0.95,
}
def leaf(m, p, d, up, L, shape, col, fold=0.25, curl=0.25, serr=0.0, vein=1.0, wob=0.06, na=18, nb=7, petiole=0.0):
    """p base, d direction, up = the leaf's upper side."""
    d, s, n = frame(d, up)
    t = np.linspace(0, 1, na)[:, None]; u = np.linspace(-1, 1, nb)[None, :]
    w = SHAPES[shape](t) * L
    if serr: w = w * (1 + serr * (np.arange(na)[:, None] % 2 - 0.5) * np.sin(np.pi * t))
    x, y = u * w, t * L
    z = np.abs(x) * fold - curl * L * (t - 0.3) ** 2 + wob * L * np.sin(t * U(5, 10) + u * 2.2 + U(0, 6)) * np.abs(u)
    P = np.asarray(p) + d * (petiole * L + y)[..., None] + s * x[..., None] + n * z[..., None]
    uv = np.stack(np.broadcast_arrays(u, t), -1)
    c = np.asarray(col) * (1 + 0.16 * (t - 0.5))[..., None]
    m.grid(P, uv, np.broadcast_to(c, P.shape), vein)
    if petiole: tube(m, [p, np.asarray(p) + d * petiole * L], L * 0.018, L * 0.014, np.asarray(col) * [1.3, 1.0, .8])


def tube(m, pts, r0, r1, col, seg=6):
    pts = np.asarray(pts, float); T = norm(np.gradient(pts, axis=0))
    s = norm(np.cross(T, [0.3, 0.2, 1.0])); b = np.cross(T, s)
    a = np.linspace(0, 2 * np.pi, seg + 1); r = np.linspace(r0, r1, len(pts))[:, None, None]
    P = pts[:, None] + r * (s[:, None] * np.cos(a)[None, :, None] + b[:, None] * np.sin(a)[None, :, None])
    m.grid(P, np.zeros((*P.shape[:2], 2)), np.asarray(col), 0.0)

def curve(p, d, L, bend=0.3, n=8, zbend=0.15):
    p, d = np.array(p, float), norm(np.array(d, float)); out = [p.copy()]; k = np.array([U(-bend, bend), U(-bend, bend), U(-zbend, zbend)])
    for _ in range(n - 1): d = norm(d + k / n); p = p + d * L / (n - 1); out.append(p.copy())
    return np.array(out)

BARK = np.array([0.085, 0.06, 0.04])
def green(base, dv=0.28, warm=0.18):
    c = np.array(base) * (1 + U(-dv, dv)); c[0] *= 1 + U(-warm, warm * 1.8); c[2] *= 1 + U(-0.3, 0.3); return np.clip(c, 0.004, 0.9)

def spray(m, shape, base, L, reach, n1, n2, gap, spread=(0.5, 1.1), dead=0.03, tilt=0.55, **kw):
    """A leafy branch tip fanning out from the bottom of the unit square, seen from its upper side."""
    main = curve([U(-.04, .04), -0.94, -0.12], [U(-.15, .15), 1, 0.08], reach, 0.3, 12)
    tube(m, main, 0.014, 0.004, BARK)
    twigs = [main]
    for i in range(n1):
        t = (i + 0.6) / n1; q = main[int(t * 11)]; side = 1 if i % 2 else -1; a = side * U(*spread) * (1.15 - 0.45 * t)
        d = np.array([math.sin(a), math.cos(a) * 0.9, U(-.28, .3)])
        c = curve(q, d, reach * U(0.42, 0.62) * (1.12 - 0.62 * t), 0.7, 9, 0.35); tube(m, c, 0.008, 0.003, BARK * 1.2); twigs.append(c)
        for j in range(n2):
            u = (j + 0.8) / (n2 + .3); q2 = c[int(u * 8)]; a2 = a + (1 if j % 2 else -1) * U(0.5, 1.0)
            c2 = curve(q2, [math.sin(a2), math.cos(a2), U(-.35, .4)], reach * U(0.12, 0.27), 0.8, 7, 0.4); tube(m, c2, 0.004, 0.002, BARK * 1.5); twigs.append(c2)
    for c in twigs:
        length = np.linalg.norm(np.diff(c, axis=0), axis=1).sum(); n = max(3, int(length / gap))
        for i in range(n + 1):
            t = 0.16 + 0.84 * i / n; x = t * (len(c) - 1); a = int(min(x, len(c) - 2)); p = c[a] + (c[a + 1] - c[a]) * (x - a)
            T = norm(c[a + 1] - c[a]); side = 1 if i % 2 else -1; S = np.array([T[1], -T[0], 0]) * side
            ang = U(0.6, 1.15) if i < n else U(-.2, .2)
            d = T * math.cos(ang) + S * math.sin(ang) + [0, 0, U(-.35, .3)]
            up = np.array([U(-tilt, tilt), U(-tilt, tilt) + .12, 1.0])
            col = green(base); 
            if rng.random() < dead: col = np.array([0.24, 0.17, 0.04]) * U(.6, 1.2)
            leaf(m, p, d, up, L * U(.72, 1.22), shape, col, curl=U(.05, .5), fold=U(.05, .45), petiole=.12, **kw)

def elm(m): spray(m, 'ovate', [0.075, 0.135, 0.024], 0.15, 1.62, 13, 4, 0.056, serr=.14)
def beech(m):
    spray(m, 'round', [0.105, 0.16, 0.028], 0.14, 1.55, 11, 4, 0.058, serr=.05, dead=.05)
def thorn(m):
    spray(m, 'hawthorn', [0.062, 0.118, 0.022], 0.125, 1.6, 12, 5, 0.046, spread=(.5, 1.25), serr=.10, dead=.04)
def ivy(m):
    # separate shoots climbing side by side, each of its own length, with wall showing between them
    shoots = []
    for i in range(9):
        x = -.72 + i * .18 + U(-.05, .05); c = curve([x, -.95 + U(0, .25), 0], [U(-.35, .35), 1, 0], U(.8, 1.85), 1.0, 26, .04); shoots.append(c)
        for _ in range(3):  # side shoots
            k = rng.integers(4, 20); shoots.append(curve(c[k], [U(-1, 1), U(.1, .9), 0], U(.2, .5), 1.4, 12, .04))
    for n, c in enumerate(shoots):
        tube(m, c, .008, .003, BARK * 1.3); tone = U(.75, 1.3)
        for i, q in enumerate(c):
            t = i / (len(c) - 1)
            for _ in range(4 if t < .7 else 2):
                p = q + [U(-.075, .075) * (1.1 - .7 * t), U(-.05, .05), U(0, .10)]
                if max(abs(p[0]), abs(p[1])) > .95: continue
                a = U(-1.6, 1.6) + math.pi; young = rng.random() < .12 + .5 * t ** 2; L = U(.075, .13) * (.72 if young else 1)
                leaf(m, p, [math.sin(a), math.cos(a) * .9, U(-.1, .4)], [U(-.5, .5), U(-.2, .7), 1], L, 'ivy', green([.115, .150, .038] if young else [.050, .084, .026], .3) * tone, curl=U(-.05, .4), fold=U(.0, .3), vein=1.6, na=20, nb=7, petiole=.25)

def turf(m):
    """A mown-by-sheep sward from above, seamless; the whole cell is 1.6 m."""
    def put(x, y, L, w, col, z, bend):
        a = U(0, 6.283); t = np.linspace(0, 1, 6)[:, None]; u = np.array([[-1., 0, 1]]); X = t * L; Y = bend * L * t ** 2; W = w * (1 - t ** 2.5) + .0006
        px = X * math.cos(a) - (Y + u * W) * math.sin(a); py = X * math.sin(a) + (Y + u * W) * math.cos(a); P = np.stack(np.broadcast_arrays(px, py, z + .05 * np.sin(t * 2.6) * U(.3, 1) + (1 - np.abs(u)) * w * .6), -1)
        for ox in ((0, -2) if x > .85 else (0, 2) if x < -.85 else (0,)):
            for oy in ((0, -2) if y > .85 else (0, 2) if y < -.85 else (0,)): m.grid(P + [x + ox, y + oy, 0], np.stack(np.broadcast_arrays(u, t), -1), np.asarray(col) * (.62 + .5 * t[..., None]), .3)
    m.grid(np.stack([*np.meshgrid(np.linspace(-1.2, 1.2, 9), np.linspace(-1.2, 1.2, 9)), np.full((9, 9), -.10)], -1), np.zeros((9, 9, 2)), np.array([.075, .062, .036]), 0)
    N = 26000
    for i in range(N):
        dry = rng.random() < .10; c = np.array([.24, .20, .095]) * U(.6, 1.1) if dry else green([.088, .122, .034], .3)
        put(U(-1, 1), U(-1, 1), U(.07, .17), U(.0035, .0065), c, -.09 + .09 * i / N, U(-.7, .7))
    for _ in range(260):
        x, y = U(-.97, .97, 2); a = U(0, 6.28); L = U(.018, .03); c = green([.07, .125, .036], .2)
        for k in range(3): b = a + 2.094 * k; leaf(m, [x, y, U(-.01, .03)], [math.cos(b), math.sin(b), .1], [0, 0, 1], L, 'round', c, na=6, nb=3)

def thicket(m):
    """Seamless dense hedge face: leaves over leaves, wrapped at the edges."""
    n = 5200
    for i in range(n):
        x, y = U(-1, 1, 2); z = (i / n) ** 0.7 * 0.5 - 0.5
        a = U(0, 6.28); d = [math.sin(a), math.cos(a) + .25, U(-.5, .2)]; up = np.array([U(-.8, .8), U(-.5, .9), 1.0]); L = U(.075, .13) * (1 if rng.random() < .8 else 1.25)
        col = green([.062, .118, .022]) if rng.random() < .955 else np.array([.2, .14, .04]) * U(.5, 1.2)
        sh = 'hawthorn' if rng.random() < .7 else 'round'; st = rng.bit_generator.state
        for ox in ((0, -2) if x > .8 else (0, 2) if x < -.8 else (0,)):
            for oy in ((0, -2) if y > .8 else (0, 2) if y < -.8 else (0,)):
                rng.bit_generator.state = st
                leaf(m, [x + ox, y + oy, z], d, up, L, sh, col, curl=U(.05, .5), fold=U(.05, .45), serr=.1, na=12, nb=5)
    for i in range(46):
        x, y = U(-.85, .85, 2); c = curve([x, y, U(-.45, -.2)], [U(-1, 1), U(.1, 1), .1], U(.2, .55), .8, 8, .1); c[:, :2] = np.clip(c[:, :2], -.98, .98); tube(m, c, .010, .004, BARK * 1.3)

# ------------------------------------------------------------ ground plants, seen from the side; y -1 is the soil
def blade(m, x, h, w, lean, col0, col1, z=0.0, droop=.35, n=12):
    t = np.linspace(0, 1, n)[:, None]; u = np.linspace(-1, 1, 5)[None, :]
    ang = U(-.9, .9); width = w * (1 - t ** 2.2) * (0.75 + .5 * np.minimum(t * 3, 1)) + .0008
    X = x + lean * (t ** 1.7) * h + u * width * math.cos(ang); Y = -0.985 + h * (t - droop * np.abs(lean) * t ** 3)
    Z = z + u * width * math.sin(ang) + np.abs(u) * width * .5 + U(-.3, .3) * t ** 2 * h
    c = np.asarray(col0) * (1 - t[..., None]) + np.asarray(col1) * t[..., None]
    m.grid(np.stack(np.broadcast_arrays(X, Y, Z), -1), np.stack(np.broadcast_arrays(u, t), -1), np.broadcast_to(c, (n, 5, 3)), .35)
def tuft(m, n, hmax, width=.62, dry=.1, w=.013, lush=(.12, .185, .035)):
    for i in range(n):
        x = np.clip(rng.normal(0, width * .5), -width, width); h = hmax * U(.35, 1) * (1 - .35 * abs(x) / width)
        d = rng.random() < dry; c1 = np.array([.36, .29, .12]) * U(.7, 1.15) if d else green(lush, .3); c0 = c1 * ([.75, .7, .8] if d else [.62, .55, .6])
        blade(m, x, h, w * U(.7, 1.35), np.clip(x * .7 + rng.normal(0, .33), -.95, .95) * .75, c0, c1, z=U(-.3, .3))
def stem(m, x, h, lean, col=(.10, .15, .035), r=.007):
    t = np.linspace(0, 1, 10); c = np.stack([x + lean * t ** 1.6 * h, -.985 + h * t, np.full(10, U(-.1, .25))], -1); tube(m, c, r, r * .7, col); return c
def disc_flower(m, p, r, petals, pc, cc, centre=.33, tilt=.7, layers=1, wide=.3):
    up = norm(np.array([U(-tilt, tilt), U(.15, .9), 1.0])); a0 = norm(np.cross(up, [0, 1, .1])); b0 = np.cross(up, a0)
    for l in range(layers):
        for i in range(petals):
            a = 6.283 * (i + .5 * l) / petals + U(-.06, .06); d = a0 * math.cos(a) + b0 * math.sin(a) + up * (.12 + .35 * l)
            leaf(m, p + up * .004 * l, d, up, r * U(.9, 1.08) * (1 - .22 * l), 'round' if wide > .3 else 'lance', np.array(pc) * U(.85, 1.08), fold=.1, curl=U(.05, .3), vein=.25, na=8, nb=5)
    t = np.linspace(0, 1, 5)[:, None]; a = np.linspace(0, 6.283, 12)[None, :]; R = r * centre
    P = np.asarray(p) + up * (R * .5 * np.sqrt(np.clip(1 - t ** 2, 0, 1)) + .004)[..., None] + (a0 * np.cos(a)[..., None] + b0 * np.sin(a)[..., None]) * (R * t)[..., None]
    m.grid(P, np.zeros((5, 12, 2)), np.array(cc), 0)

def grass1(m): tuft(m, 95, 1.75, dry=.06)
def grass2(m): tuft(m, 120, 1.35, .74, dry=.16)
def grass3(m):
    tuft(m, 70, 1.25, dry=.3)
    for i in range(9):  # seed heads
        x = U(-.4, .4); c = stem(m, x, U(1.35, 1.86), U(-.2, .2), (.30, .26, .11), .005)
        for k in range(26):
            q = c[-1] - (c[-1] - c[-4]) * (k / 26); a = U(-.7, .7); leaf(m, q, [math.sin(a) * .8, .8, U(-.2, .3)], [0, 0, 1], .055 * U(.7, 1.1), 'lance', np.array([.34, .28, .13]) * U(.7, 1.15), vein=0, na=5, nb=3)
def dry1(m): tuft(m, 90, 1.15, .72, dry=.85, w=.011)
def nettle(m):
    for i in range(7):
        x = (i - 3) * .2 + U(-.12, .12); h = U(.8, 1.85) * (1 - .25 * abs(x)); c = stem(m, x, h, x * .25 + U(-.28, .28), (.10, .13, .04), .010); n = 8
        for k in range(1, n + 1):
            t = k / n; j = t * 9; a = int(min(j, 8)); p = c[a] + (c[a + 1] - c[a]) * (j - a)
            for s in (-1, 1):
                if k % 2: d = [s, .1 - .3 * (1 - t), .15]
                else: d = [s * .5, -.1, .9]
                leaf(m, p, np.array(d) + U(-.15, .15, 3), [U(-.2, .2), 1, .75], .33 * (1.12 - .72 * t) * U(.85, 1.1), 'nettle', green([.055, .115, .022], .2), serr=.26, curl=U(.2, .6), fold=.2, vein=1.5, na=22, petiole=.1)
def daisy(m):
    tuft(m, 55, .75, .8, w=.012)
    for i in range(11):
        x = U(-.72, .72); c = stem(m, x, U(.7, 1.55), U(-.15, .15)); disc_flower(m, c[-1], .105, 17, [.50, .49, .44], [.45, .28, .02], .34, wide=.2)
def butter(m):
    tuft(m, 60, .9, .8, w=.011)
    for i in range(10):
        x = U(-.7, .7); c = stem(m, x, U(.8, 1.75), U(-.2, .2)); disc_flower(m, c[-1], .075, 5, [.52, .36, .015], [.5, .36, .03], .3, wide=.5)
    for i in range(3):
        x = U(-.6, .6); c = stem(m, x, U(.6, 1.2), U(-.2, .2)); disc_flower(m, c[-1], .12, 20, [.52, .32, .012], [.7, .38, .01], .3, layers=3, wide=.2)
def poppy(m):
    tuft(m, 50, .95, .75, dry=.35, w=.011)
    for i in range(5):
        x = (i - 2) * .27 + U(-.08, .08); c = stem(m, x, U(1.15, 1.72), U(-.15, .15), (.09, .12, .05), .006); disc_flower(m, c[-1], .16, 4, [.34, .020, .012], [.02, .02, .015], .2, layers=2, wide=.6)
    for i in range(3): c = stem(m, U(-.6, .6), U(.8, 1.3), U(-.3, .3), (.10, .13, .05), .005); leaf(m, c[-1], [.3, -1, .2], [0, 0, 1], .1, 'round', [.08, .11, .04])
def dock(m):
    # broad rosette weeds: dock, plantain, dandelion leaves
    for i in range(24):
        a = U(-1.35, 1.35); d = [math.sin(a), math.cos(a) * .8 + .1, U(-.2, .7)]; L = U(.6, 1.15) * (1.15 - .25 * abs(a))
        leaf(m, [U(-.08, .08), -.97, U(-.1, .1)], d, [-.3 * math.sin(a), -.5, 1], L, 'lance' if i % 3 else 'ovate', green([.075, .135, .03] if i % 7 else [.22, .10, .03], .22), curl=U(.25, .7), fold=.3, vein=1.6, wob=.05, na=20)
    tuft(m, 24, .7, .5, w=.010)
def clover(m):
    for i in range(70):
        x = U(-.85, .85); c = stem(m, x * .8, U(.25, .85) * (1.1 - .4 * abs(x)), x * .35, r=.005); up = [U(-.3, .3), .55, 1]; a = U(0, 6.28); col = green([.06, .135, .03], .22)
        for k in range(3): b = a + k * 2.094; leaf(m, c[-1], [math.cos(b), math.sin(b) * .8, .1 - .5 * math.sin(b)], up, .125 * U(.85, 1.1), 'round', col, fold=.3, curl=.1, vein=.9, na=9, nb=5)
    for i in range(5): c = stem(m, U(-.6, .6), U(.7, 1.05), U(-.1, .1), r=.005); disc_flower(m, c[-1], .07, 14, [.42, .36, .34], [.6, .5, .45], .55, layers=3, wide=.2)
def litter(m, n=38, small=False):
    # fallen leaves from above
    for i in range(n):
        r = math.sqrt(rng.random()) * .8; a = U(0, 6.28); p = [r * math.cos(a), r * math.sin(a), i * .004]; b = U(0, 6.28)
        col = [np.array([.20, .115, .035]), np.array([.13, .068, .026]), np.array([.30, .20, .05]), np.array([.12, .12, .035])][rng.integers(4)] * U(.6, 1.25)
        leaf(m, p, [math.cos(b), math.sin(b), U(-.1, .1)], [U(-.45, .45), U(-.45, .45), 1], U(.17, .28), ['ovate', 'round', 'ovate'][rng.integers(3)], col, curl=U(-.5, .8), fold=U(-.3, .6), wob=.12, serr=.08, vein=1.2, petiole=.18)
def litter2(m): litter(m, 13)
def fern(m):
    for i in range(7):
        a = (i - 3) * .38 + U(-.08, .08); c = curve([U(-.03, .03), -.97, 0], [math.sin(a), math.cos(a) + .25, U(-.1, .4)], U(1.1, 1.65) * (1 - .12 * abs(i - 3)), .9, 24, .5); tube(m, c, .008, .003, [.10, .12, .035]); col = green([.075, .15, .025], .2)
        for k in range(3, 24, 2):
            t = k / 23; T = norm(c[k] - c[k - 1]); S = np.array([T[1], -T[0], 0])
            for s in (-1, 1): leaf(m, c[k], S * s + T * .45, [0, .2, 1], .30 * math.sin(math.pi * min(1, t * .93 + .06)) ** .8 + .02, 'lance', col * U(.8, 1.15), serr=.9, na=22, nb=3, vein=.5, curl=.3)

CELLS = dict(elm=(elm, 1024), beech=(beech, 1024), thorn=(thorn, 1024), ivy=(ivy, 1024), thicket=(thicket, 1024), turf=(turf, 1024), **{k: (f, 512) for k, f in dict(
    grass1=grass1, grass2=grass2, grass3=grass3, dry1=dry1, nettle=nettle, daisy=daisy, butter=butter, poppy=poppy, dock=dock, clover=clover, litter=litter, litter2=litter2, fern=fern).items()})


def material(normal):
    mat = bpy.data.materials.new('x'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); N = nt.nodes.new; L = nt.links.new
    out, em = N('ShaderNodeOutputMaterial'), N('ShaderNodeEmission'); L(em.outputs[0], out.inputs[0])
    def math_(op, a, b=None, c=None):
        q = N('ShaderNodeMath'); q.operation = op
        for i, v in enumerate((a, b, c)):
            if v is None: continue
            if isinstance(v, (int, float)): q.inputs[i].default_value = v
            else: L(v, q.inputs[i])
        return q.outputs[0]
    luv = N('ShaderNodeAttribute'); luv.attribute_name = 'luv'; sep = N('ShaderNodeSeparateColor'); L(luv.outputs['Color'], sep.inputs[0]); u, v = sep.outputs[0], sep.outputs[1]
    col = N('ShaderNodeAttribute'); col.attribute_name = 'col'; k = col.outputs['Alpha']
    au = math_('ABSOLUTE', u)
    mid = math_('SMOOTH_MAX', math_('SUBTRACT', 1, math_('MULTIPLY', au, 9)), 0, .1)
    side = math_('POWER', math_('ABSOLUTE', math_('SINE', math_('MULTIPLY', math_('SUBTRACT', v, math_('MULTIPLY', au, .22)), 25))), 14)
    side = math_('MULTIPLY', side, math_('SUBTRACT', 1, math_('MULTIPLY', au, .7)))
    vein = math_('MULTIPLY', math_('ADD', mid, math_('MULTIPLY', side, .5)), k)
    if normal:
        g = N('ShaderNodeNewGeometry'); bump = N('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; bump.inputs['Distance'].default_value = .012; L(math_('MULTIPLY', vein, -1), bump.inputs['Height'])
        a = N('ShaderNodeVectorMath'); a.operation = 'MULTIPLY_ADD'; L(bump.outputs[0], a.inputs[0]); a.inputs[1].default_value = (.5,) * 3; a.inputs[2].default_value = (.5,) * 3; L(a.outputs[0], em.inputs[0])
    else:
        geo = N('ShaderNodeNewGeometry'); noise = N('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = 16; noise.inputs['Detail'].default_value = 5; L(geo.outputs['Position'], noise.inputs['Vector'])
        ao = N('ShaderNodeAmbientOcclusion'); ao.samples = 6; ao.inputs['Distance'].default_value = .28; ao.only_local = False
        f = math_('ADD', .80, math_('MULTIPLY', noise.outputs[0], .4)); f = math_('MULTIPLY', f, math_('ADD', 1, math_('MULTIPLY', vein, .38)))
        f = math_('MULTIPLY', f, math_('ADD', .34, math_('MULTIPLY', ao.outputs['AO'], .74)))
        f = math_('MULTIPLY', f, math_('SUBTRACT', 1.08, math_('MULTIPLY', math_('POWER', au, 6), .25)))
        mx = N('ShaderNodeVectorMath'); mx.operation = 'SCALE'; L(col.outputs['Color'], mx.inputs[0]); L(f, mx.inputs['Scale']); L(mx.outputs[0], em.inputs[0])
    return mat


for name, (fn, size) in CELLS.items():
    if WANT and name not in WANT: continue
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    rng = np.random.default_rng(sum(map(ord, name)))
    m = Mesh(); fn(m); ob = m.build(name in ('elm', 'beech', 'thorn', 'ivy', 'fern')); ob.data.materials.append(material(False))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 2; cam.location = (0, 0, 5)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 20; sc.cycles.use_denoising = False; sc.cycles.pixel_filter_type = 'BLACKMAN_HARRIS'; sc.cycles.filter_width = 1.2
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = size; sc.render.image_settings.color_mode = 'RGBA'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
    sc.world = bpy.data.worlds.new('w'); sc.view_settings.view_transform = 'Standard'
    sc.render.filepath = f'{OUT}/{name}_a.png'; bpy.ops.render.render(write_still=True)
    ob.data.materials[0] = material(True); sc.view_settings.view_transform = 'Raw'; sc.cycles.samples = 12
    sc.render.filepath = f'{OUT}/{name}_n.png'; bpy.ops.render.render(write_still=True)
    print('CELL', name, len(ob.data.polygons), flush=True)
