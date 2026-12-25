"""python paint.py <gun> : support maps -> albedo / normal / ORM textures (png in $GUN_WORK)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from surface import *
from details import DETAILS, MARKS
OUT = os.environ.get('GUN_WORK', '/tmp/guns')


def wood(c):
    p, n = c.p, c.n; k = c.n_
    w = np.stack([p[:, 0], p[:, 1], p[:, 2]], 1)
    warp = (fbm(p, (9, 9, 5), 3, 1) - 0.5)[:, None] * 0.03; q = p + warp * np.array([1, 1, 0.0], np.float32)
    ring = np.hypot(q[:, 0] + 0.055, (q[:, 1] + 0.12) * 0.8) + (fbm(p, (30, 30, 7), 3, 5) - 0.5) * 0.006 + p[:, 2] * 0.012
    r = (ring / 0.0034 + 0.7 * fbm(p, (45, 45, 9), 3, 7)) % 1; band = np.where(r < 0.72, (r / 0.72) ** 1.3, 1 - (r - 0.72) / 0.28) * (0.35 + 0.9 * vnoise(p, (120, 120, 6), 9))       # slow early wood, sharp late wood
    broad = fbm(p, (26, 26, 5), 3, 11)
    fibre = fbm(p, (1500, 1500, 34), 2, 21); fine = vnoise(p, (3200, 3200, 90), 29)
    pores = ss(0.70, 0.80, vnoise(p, (1900, 1900, 75), 31)) * (0.35 + 0.65 * band)
    curl = ss(0.35, 0.75, fbm(p, (14, 14, 60), 2, 41)) * ss(0.45, 0.7, vnoise(p, 9, 43))       # a little figure
    t = np.clip(0.30 + 0.30 * band * (0.5 + broad) + 1.25 * (broad - 0.5) + 0.34 * (fibre - 0.5) + 0.2 * (fine - 0.5), 0, 1)[:, None]
    a, b, d = lin(122, 85, 57), lin(82, 54, 36), lin(44, 29, 21)
    col = np.where(t < 0.5, mix(a, b, t * 2), mix(b, d, t * 2 - 1)) * (1 + 0.16 * curl[:, None])
    col = col * (1 - 0.55 * pores[:, None]) * np.array(c.tint, np.float32)
    # handling: grime in the corners, oil-dark where hands sit, bare pale wood on knocked edges
    dirt = np.clip((1 - c.cav) * 1.2, 0, 1) * 0.55 + ss(0.5, 0.75, fbm(p, 24, 4, 51)) * 0.22
    col = col * (1 - 0.6 * np.clip(dirt, 0, 1)[:, None])
    e = c.wear(0.10, 0.55, 0.5)
    pale = lin(168, 128, 88) * (0.8 + 0.4 * fibre[:, None])
    col = mix(col, pale, 0.6 * e[:, None])
    sc = c.scr * ss(0.35, 0.65, vnoise(p, 30, 61)); col = mix(col, lin(150, 108, 72), (0.30 * sc)[:, None])
    dents = ss(0.80, 0.9, vnoise(p, 150, 71)) * ss(0.5, 0.65, vnoise(p, 14, 73)); col *= (1 - 0.28 * dents)[:, None]
    H = -pores * 6e-5 - fibre * 2.5e-5 - dents * 2.2e-4 - sc * 6e-5
    rough = 0.36 + 0.14 * fibre + 0.22 * pores + 0.22 * e + 0.2 * np.clip(dirt, 0, 1) + (fbm(p, 40, 3, 81) - 0.5) * 0.22 + 0.15 * sc
    return col, H, rough, np.zeros(k)


def steel(c, base, rough0, wear0, metal=1.0, grain=1.0, edge=(150, 148, 142)):
    p = c.p; cloud = fbm(p, 38, 4, 101); fine = fbm(p, 900, 2, 111); mott = fbm(p, 190, 3, 121)
    col = np.repeat(np.asarray(base, np.float32)[None], c.n_, 0) * (0.72 + 0.56 * cloud)[:, None] * (0.86 + 0.28 * mott)[:, None] * np.array(c.tint, np.float32)
    # thin brown patina where blueing has gone, and old oil
    pat = ss(0.52, 0.74, cloud * 0.6 + mott * 0.4) * 0.65; col = mix(col, lin(70, 54, 42) * (0.7 + 0.5 * mott[:, None]), (pat * 0.38)[:, None])
    e = c.wear(0.16, 0.62, wear0); rub = c.rub
    bare = lin(*edge) * (0.82 + 0.3 * fine[:, None])
    k = np.clip(e * 0.88 + rub * 0.6, 0, 1); col = mix(col, bare, k[:, None])
    sc = c.scr * ss(0.38, 0.7, vnoise(p, 45, 131)); col = mix(col, bare, (0.42 * sc)[:, None])
    grime = np.clip((1 - c.cav) * 1.5, 0, 1); rust = grime * ss(0.55, 0.75, fbm(p, 120, 3, 141))
    col = mix(col, lin(40, 32, 26), (0.55 * grime * (1 - k))[:, None]); col = mix(col, lin(98, 58, 34), (0.30 * rust * (1 - k))[:, None])
    H = (fine - 0.5) * 2.2e-5 * grain - sc * 2.5e-5 + (mott - 0.5) * 3e-5 * grain
    rough = rough0 + (mott - 0.5) * 0.18 + (cloud - 0.5) * 0.2 + 0.10 * pat - 0.10 * k + 0.28 * grime + 0.1 * sc
    m = metal * (1 - 0.6 * rust) * (1 - 0.45 * grime * (1 - k)); m = np.maximum(m, k * 0.98)
    return col, H, rough, m


def mats(c):
    m, p = c.mat, c.p
    if m == 'wood': return wood(c)
    if m == 'blued': return steel(c, lin(90, 92, 97), 0.33, 0.7)
    if m == 'phos': return steel(c, lin(112, 112, 106), 0.5, 0.62, 0.92, 2.4, edge=(140, 138, 132))
    if m == 'bright':
        col, H, r, me = steel(c, lin(168, 165, 158), 0.30, 0.3, 1, 0.8, edge=(205, 202, 196)); brush = fbm(p, (60, 1400, 1400), 2, 151)
        return col * (0.85 + 0.3 * brush[:, None]), H + (brush - 0.5) * 1.6e-5, r + (brush - 0.5) * 0.14, me
    if m == 'black': return steel(c, lin(38, 38, 38), 0.62, 0.12, 0.6)
    if m == 'brass': return steel(c, lin(214, 172, 96), 0.30, 0.4, 1, 0.6, edge=(238, 208, 140))
    if m == 'paint':
        base, H, r, me = steel(c, lin(78, 78, 74), 0.5, 0.6); cl = fbm(p, 30, 4, 161); f = fbm(p, 420, 3, 163)
        col = np.repeat(lin(70, 74, 56)[None], c.n_, 0) * (0.82 + 0.36 * cl)[:, None] * (0.93 + 0.14 * f)[:, None]
        col = mix(col, lin(92, 90, 72), (0.35 * ss(0.5, 0.75, cl))[:, None])
        g = np.clip((1 - c.cav) * 1.3, 0, 1); col = mix(col, lin(46, 40, 30), (0.6 * g)[:, None])
        near = ss(0.03, 0.3, c.edge); chip = np.clip(ss(0.34, 0.42, c.edge * 1.15 + (fbm(p, 320, 4, 171) - 0.5) * 0.8 + (fbm(p, 45, 3, 173) - 0.5) * 0.8) + ss(0.76, 0.78, fbm(p, 620, 4, 175) + 0.14 * near) * ss(0.5, 0.62, fbm(p, 24, 3, 177)) + ss(0.55, 0.8, c.scr) * ss(0.5, 0.7, cl), 0, 1)
        return mix(col, base, chip[:, None]), H * chip + (1 - chip) * (4.5e-5 + (f - 0.5) * 2.5e-5), mix(0.62 + (cl - 0.5) * 0.2, r, chip), me * chip
    if m == 'leather':
        cell = fbm(p, 700, 3, 181); cl = fbm(p, 32, 4, 183); crease = ss(0.47, 0.5, vnoise(p, (90, 90, 260), 187)) * ss(0.53, 0.5, vnoise(p, (90, 90, 260), 187))
        col = np.repeat(lin(112, 70, 42)[None], c.n_, 0) * (0.6 + 0.8 * cl)[:, None] * (0.85 + 0.3 * cell)[:, None] * np.array(c.tint, np.float32)
        e = c.wear(0.1, 0.6, 0.5); col = mix(col, lin(158, 116, 76), (0.5 * e)[:, None]) * (1 - 0.35 * crease)[:, None]
        return col, (cell - 0.5) * 9e-5 - crease * 1.4e-4, 0.55 + 0.25 * (cl - 0.5) + 0.15 * crease, np.zeros(c.n_)
    if m == 'bakelite':
        cl = fbm(p, 60, 4, 191); f = fbm(p, 800, 2, 193); e = c.wear(0.15, 0.6, 0.5)
        col = np.repeat(lin(52, 36, 28)[None], c.n_, 0) * (0.7 + 0.6 * cl)[:, None]; col = mix(col, lin(96, 76, 60), (0.45 * e)[:, None])
        return col, (f - 0.5) * 3e-5, 0.42 + 0.3 * (cl - 0.5) + 0.2 * e, np.zeros(c.n_)
    if m == 'lens': return np.repeat(np.array([[0.012, 0.016, 0.03]], np.float32), c.n_, 0), np.zeros(c.n_), np.full(c.n_, 0.05), np.zeros(c.n_)
    raise KeyError(m)


class Ctx:
    def wear(s, a, b, amt):
        """Broken-up edge wear: convexity pushed around by two scales of noise."""
        n1 = fbm(s.p, 42, 3, 201); n2 = fbm(s.p, 330, 3, 203)
        return np.clip(ss(a, b, s.edge * (0.35 + 1.3 * n1) + (n2 - 0.5) * 0.36 - 0.03) * (0.4 + 1.1 * ss(0.3, 0.62, n1)), 0, 1) * np.clip(amt * 1.6, 0, 1)


def run(key):
    d = np.load(f'{OUT}/{key}_maps.npz'); info = json.load(open(f'{OUT}/{key}.json')); parts = info['parts']
    pid = np.rint(d['pid'][..., 0]).astype(int); m = pid > 0; pos = d['pos']; S = pid.shape[0]
    ao = blur_masked(d['ao'][..., 0], m, 1.2); cav = blur_masked(d['cav'][..., 0], m, 1.0); edge = np.clip(1 - blur_masked(d['conv'][..., 0], m, 0.8), 0, 1)
    alb = np.zeros((S, S, 3), np.float32); H = np.zeros((S, S), np.float32); R = np.full((S, S), 0.6, np.float32); M = np.zeros((S, S), np.float32)
    side = scratches(-0.93, 0.45, -0.22, 0.18, 5200, 3); top = scratches(-0.93, 0.45, -0.07, 0.07, 2200, 5)
    marks = MARKS.get(key); left = Decal(-0.5, 0.45, -0.12, 0.13, 0.0001); right = Decal(-0.5, 0.45, -0.12, 0.13, 0.0001)
    if marks: marks(left, right)
    for i, q in enumerate(parts):
        s = pid == i + 1
        if not s.any(): continue
        c = Ctx(); c.p = pos[s].astype(np.float32); c.n = d['nrm'][s].astype(np.float32); c.n_ = len(c.p); c.mat = q['mat']; c.tint = q.get('tint', (1, 1, 1)); c.part = q
        c.ao, c.cav, c.edge = ao[s], cav[s], edge[s]; hz, hy, hx = c.p[:, 2], c.p[:, 1], c.p[:, 0]
        c.scr = np.where(np.abs(c.n[:, 0]) > 0.55, side.sample(hz + 0.0, hy), top.sample(hz, hx)) if True else 0
        c.rub = np.zeros(c.n_, np.float32); c.key = key; c.dark = np.zeros(c.n_, np.float32); c.ro = np.zeros(c.n_, np.float32); c.Hx = np.zeros(c.n_, np.float32)
        if q.get('detail') in DETAILS: DETAILS[q['detail']](c)
        L = np.where(c.n[:, 0] < -0.6, left.sample(hz, hy), 0) + np.where(c.n[:, 0] > 0.6, right.sample(hz, hy), 0)
        col, h, r, me = mats(c)
        col = col * (1 - 0.72 * np.clip(L + c.dark, 0, 1))[:, None]
        alb[s] = col; H[s] = h + c.Hx - 2.2e-4 * L; R[s] = r + c.ro + 0.25 * L; M[s] = me
    n = height_to_normal(H, pos, pid, d['tn'])
    alb *= (0.72 + 0.28 * ao)[..., None]      # a touch of baked-in occlusion: direct light ignores the AO map
    orm = np.stack([ao, np.clip(R, 0.12, 0.95), np.clip(M, 0, 1)], -1)
    sv = lambda a, nm: Image.fromarray((np.clip(dilate(a, m)[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)).save(f'{OUT}/{key}_{nm}.png')
    sv(srgb(alb), 'albedo'); sv(n * 0.5 + 0.5, 'normal'); sv(orm, 'orm'); print(key, 'painted')


if __name__ == '__main__': run(sys.argv[1])
