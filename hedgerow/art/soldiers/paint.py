"""Paints the atlases from the position maps: every seam, stitch, pocket, button, lace, pore and splash of mud is a function
of where the texel sits on the body. Heights become normals. Outputs client/public/tex/sol_*.webp"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
OUT = os.environ['SOL_OUT']; HERE = os.path.dirname(os.path.abspath(__file__)); TEX = f'{HERE}/../../client/public/tex'; os.makedirs(TEX, exist_ok=True)
WOOL, TROUSER, CANVAS, LEATHER, BOOT, METAL, SCARF, FELT, SOLE = range(9); BELT = 1.035
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def lin(h): c = np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def srgb(c): c = np.clip(c, 0, 1); return np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
class Noise:
    def __init__(s, seed): s.g = np.random.default_rng(seed).random((48, 48, 48)).astype(np.float32)
    def __call__(s, P, f, stretch=(1, 1, 1)):
        q = (P * np.array(stretch) * f); return nd.map_coordinates(s.g, [q[..., i] % 47.999 for i in range(3)], order=1, mode='grid-wrap')
    def fbm(s, P, f, o=4, stretch=(1, 1, 1)):
        a, t, r = 1., 0., 0.
        for i in range(o): r = r + a * s(P + i * 1.37, f * 2 ** i, stretch); t += a; a *= .5
        return r / t
N1, N2 = Noise(4), Noise(9)
def dilate(img, mask, it=12):
    """Push island colours outwards so mips and filtering never see the background."""
    d, (y, x) = nd.distance_transform_edt(~mask, return_indices=True); return img[y, x]
def relief(h, mask, mpt):
    """height (metres) -> tangent slopes, ignoring island borders."""
    h = dilate(h, mask); return -nd.sobel(h, 1) / 8 / mpt, -nd.sobel(h, 0) / 8 / mpt
def line(d, w): return np.exp(-(d / w) ** 2)
def stitch(d, along, w=.0011, step=.0055): return line(d, w) * (.35 + .65 * (np.mod(along, step) < step * .62))
def save(name, a, q=86, size=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)[::-1])
    if size: im = im.resize((size, size), Image.LANCZOS)
    im.save(f'{TEX}/{name}.webp', quality=q, method=6); print(name, os.path.getsize(f'{TEX}/{name}.webp') // 1024, 'KB')

def kit():
    z = np.load(f'{OUT}/kitmap.npz'); b = np.load(f'{OUT}/kitbake.npz'); pid, P, V, N = z['pid'], z['P'], z['V'], z['N']; names = list(z['names']); S = pid.shape[0]; mask = pid >= 0; mpt = float(z['mpu']) / S
    kind = np.where(mask, z['kinds'][pid], -1); x, y, zz = P[..., 0], P[..., 1], P[..., 2]; ax = np.abs(x)
    is_ = lambda *n: np.isin(pid, [i for i, k in enumerate(names) if k.startswith(n)])
    rng = np.random.default_rng(5); fine = nd.gaussian_filter(rng.standard_normal((S, S)), .8); fine /= fine.std()
    n_big, n_mid, n_sm = N1.fbm(P, 5), N2.fbm(P, 22), N1.fbm(P, 90, 3)
    ao = np.where(np.isfinite(b['ao']), b['ao'], 1); ao = nd.gaussian_filter(dilate(ao, mask), .8); g = is_('tunic', 'trousers'); ao[g] = np.maximum(ao[g], .5) # where layers touch at rest they part in motion
    bn = b['nm'] * 2 - 1; cloth = is_('tunic', 'trousers'); bad = (np.linalg.norm(b['nm'], axis=2) < .1) | ~cloth; bn[bad] = [0, 0, 1]; bn = np.where(cloth[..., None], dilate(bn, ~(cloth & (bn[..., 2] < .5))), bn); bn = nd.gaussian_filter(bn, (.7, .7, 0))
    h = np.zeros((S, S)); alb = np.zeros((S, S, 3)); rough = np.full((S, S), .85); metal = np.zeros((S, S)); tint = np.zeros((S, S)); wear = np.zeros((S, S)); seam = np.zeros((S, S)); thread = np.zeros((S, S))
    front = zz < .045

    # ---- wool tunic and collar (neutral grey, dyed in the shader)
    m = kind == WOOL; alb[m] = .36; tint[m] = 1; rough[m] = .93
    t = is_('tunic'); arm = ax > .2; torso = t & ~arm
    pl = torso & front & (y > .79); e = x - .026 # overlapping front edge
    h += pl * .0016 * ss(.0015, -.0015, e) * ss(-.09, -.05, x); seam += pl * line(e, .0016) ; thread += pl * (stitch(e + .007, y) + stitch(e + .042, y) * .7)
    # breast pockets with pointed flaps
    for sg in (-1, 1):
        u, v = (x * sg - .108) / .062, (y - 1.245) / .075; g = torso & front & (x * sg > 0)
        d = np.maximum(np.abs(u) - 1, np.abs(v) - 1) * .068; h += g * .0013 * ss(.0012, -.0012, d); seam += g * line(d, .0016); thread += g * stitch(d + .006, x + y)
        pleat = g & (d < 0); h -= pleat * .0011 * line(u * .062, .0022)
        fl = y - (1.292 - .017 * (1 - np.abs(u))); inside = g & (np.abs(u) < 1.05) & (y < 1.335); h += inside * .0022 * ss(-.0012, .0012, fl); seam += inside * line(fl, .0017) * 1.2; thread += inside * stitch(fl - .006, x)
        r = np.hypot(x * sg - .108, y - 1.290); bt = g * ss(.0088, .0075, r); h += bt * .003 * (1 - .5 * line(r, .003)); alb[bt > .5] = lin('3b2a1c'); tint[bt > .5] = 0; rough[bt > .5] = .4; seam += g * line(r - .009, .0015)
        # hip pocket flaps
        u, v = (x * sg - .125) / .07, (y - .945) / .03; g = torso & front & (x * sg > 0) & (y < 1.0); d = np.maximum((np.abs(u) - 1) * .07, (np.abs(v) - 1) * .03); h += g * .002 * ss(.0012, -.0012, d); seam += g * line(d, .0018); thread += g * stitch(d + .006, x + y)
    for by in (1.42, 1.335, 1.25, 1.165, 1.085, .985):
        r = np.hypot(x - .008, y - by); g = pl & (r < .02); bt = g * ss(.0105, .009, r); h += bt * .0036 * (1 - .4 * line(r, .004)); q = bt > .5; alb[q] = lin('3b2a1c'); tint[q] = 0; rough[q] = .38; seam += g * line(r - .0105, .0018); hole = q & (np.minimum(np.hypot(np.abs(x - .008) - .0022, np.abs(y - by) - .0022), 1) < .0011); alb[hole] = .01
        d = np.abs(y - by); bh = pl & (x > .012) & (x < .026); thread += bh * line(d, .0012) * .7
    # armholes, side seams, cuffs, hem, back yoke
    s = t & (y > 1.2); da = ax - (.168 + .06 * ss(1.42, 1.25, y)); seam += s * line(da, .002) * .9; h -= s * .0012 * line(da, .0022); thread += s * stitch(da + .006, y) * .6
    sd = torso & (np.abs(zz - .055) < .02); seam += sd * line(zz - .055, .0015) * .8; h -= sd * .0008 * line(zz - .055, .002)
    cf = t & (ax > .36); d = ax - .432; h += cf * .0014 * ss(-.001, .001, d); seam += cf * line(d, .0016); thread += cf * (stitch(d - .005, y) + stitch(ax - .468, y) * .8)
    hm = t & (y < .84) & ~arm; thread += hm * stitch(y - .806, np.arctan2(x, zz) * .2); h += hm * .0007 * ss(.807, .805, y); wear += t * .8 * line(y - .79, .004) + cf * line(ax - .478, .006)
    yk = torso & ~front; seam += yk * line(y - 1.37 - .012 * np.cos(x * 14), .0016); thread += yk * stitch(y - 1.377, x) * .7; h += yk * .001 * ss(1.369, 1.372, y); seam += yk * line(x, .0014) * (y < 1.37) * .8
    c = is_('collar'); thread += c * stitch(np.abs(y - 1.42) - .0, x + zz) * .0; wear += c * .5 * n_mid
    c = is_('tab'); r = np.hypot(ax - .122, zz - .043); q = c & (r < .008); alb[q] = lin('3b2a1c'); tint[q] = 0; rough[q] = .4; h += c * .002 * ss(.0085, .007, r); thread += c * stitch(np.abs(zz - .043) - .015, x)
    alb[m & (alb[..., 0] == .36)] *= 1
    # ---- trousers: darker, partly dyed
    m = kind == TROUSER; alb[m] = np.array([.30, .285, .26]) * .82; tint[m] = .5; rough[m] = .92
    so = m & (np.abs(zz - .045) < .02) & (ax > .13); d = zz - .045; seam += so * line(d, .0016); h -= so * .0009 * line(d, .002); thread += so * stitch(d - .005, y) * .5
    # knee patches, sewn on
    for sg in (-1, 1): d = np.maximum(np.abs(x * sg - .158) - .062, np.abs(y - .535) - .085); g = m & front & (x * sg > .02); d = d + .02 * (np.hypot(np.maximum(0, np.abs(x * sg - .158) - .045) / .017, np.maximum(0, np.abs(y - .535) - .068) / .017) > 1) * .4; h += g * .0012 * ss(.0014, -.0014, d); seam += g * line(d, .0016) * .8; thread += g * stitch(d + .005, x + y); alb[g & (d < 0)] *= .86
    # ---- canvas
    m = kind == CANVAS; alb[m] = lin('8d8062') * (.8 + .4 * n_big[m])[:, None]; rough[m] = .88
    g = is_('gaiter'); al = np.arctan2(zz - .05, ax - .19); thread += g * (stitch(y - .343, al * .05) + stitch(y - .335, al * .05) + stitch(y - .112, al * .05)); outer = g & (x * np.sign(x) > .19)
    d = zz - .035; seam += outer * line(d, .0016); h += outer * .0014 * ss(.0014, -.0014, d); thread += outer * stitch(d + .006, y)
    for by in np.arange(.145, .33, .036): # studs and straps up the outside
        r = np.hypot(d + .016, y - by); q = outer * ss(.0062, .005, r); h += q * .0024; k = q > .5; alb[k] = lin('6d5d3c'); metal[k] = .85; rough[k] = .42; seam += outer * line(r - .007, .0015) * .8
    under = g & (y < .13); alb[under] *= .9
    for nm in ('pouch', 'flap', 'bag', 'pack'):
        q = is_(nm) & (kind == CANVAS); edge = nd.distance_transform_edt(q) * mpt; thread += q * stitch(edge - .006, x + y + zz) * .8
    q = is_('belt', 'strap'); edge = nd.distance_transform_edt(q) * mpt; thread += q * stitch(edge - .004, x + y + zz) * .6
    q = is_('belt') & front; r = np.hypot(np.mod(np.arctan2(x, .05 - zz) * .15, .026) - .013, np.abs(y - BELT) - .012); k = q * ss(.0042, .003, r); h -= k * .001; alb[k > .5] = lin('4a4231'); 
    # ---- scarf, bedroll: coarse knitted wool
    m = kind == SCARF; alb[m] = lin('77705c'); rough[m] = .96
    q = is_('bedroll'); alb[q] = lin('6c6a55') * (.85 + .3 * n_big[q])[:, None]; tint[q] = .25; r = np.hypot(y - 1.49, zz - .27); al = np.arctan2(y - 1.49, zz - .27); h -= q * .003 * line(np.mod(r * 1. + al * .0016, .010) - .005, .0014) * (ax > .19); wrap = q & (ax < .19); h += wrap * .0018 * np.sin(x * 95 + 6 * n_big) * n_mid
    q = is_('scarf', 'tail'); fold = N1.fbm(P, 16, 3, (1, 3.2, 1)); h += q * .007 * (fold - .5); rib = np.sin((np.arctan2(x, zz) * .09 if False else (x + zz * .6)) * 2 * np.pi / .0052); h += q * .00035 * rib; tail = is_('tail'); h += tail * .0005 * np.sin(y * 2 * np.pi / .006)
    stripe = is_('tail') & (np.abs(np.mod(y - 1.33, .2) - .02) < .008); alb[stripe] *= .55
    # ---- felt hats
    m = kind == FELT; alb[m] = .27; tint[m] = 1; rough[m] = .95; q = is_('beret'); alb[q & (kind == FELT)] = .2; h += m * .0012 * (N1.fbm(P, 30, 3) - .5); q = is_('hat') & (kind == FELT); rr = np.hypot(x / .086, zz / .108); thread += q * stitch((rr - 1.70) * .095, np.arctan2(x, zz) * .16) * .8; wear += q * line(rr - 1.76, .06) * .8
    # ---- leather
    m = kind == LEATHER; alb[m] = lin('4b2f1d') * (.7 + .6 * n_mid[m])[:, None]; rough[m] = .52 + .2 * n_sm[m]; h += m * .0005 * N2.fbm(P, 220, 2)
    q = is_('hatband'); alb[q] = lin('2b211a')
    # ---- boots: toe cap, laces, welt, creases
    m = kind == BOOT; alb[m] = lin('3a2417') * (.72 + .55 * n_mid[m])[:, None]; rough[m] = .46 + .3 * n_sm[m]
    fx = ax - .1985 - (zz * -.095 + .004); toez = -.118; bt = is_('boot'); d = zz - toez - 10 * fx ** 2; h += bt * .0013 * ss(.001, -.001, d); seam += bt * line(d, .0016); thread += bt * stitch(d + .004, x) * .6 + bt * stitch(d + .008, x) * .5
    cr = bt & (zz > -.115) & (zz < -.045); h -= cr * .0024 * np.maximum(0, np.sin(zz * 480 + 9 * n_mid)) ** 3 * ss(.05, .07, y); lz = bt & (zz > -.105) & (zz < .03) & (np.abs(fx) < .028) & (y > .055)
    tg = lz & (np.abs(fx) < .017); alb[tg] *= .75; seam += lz * line(np.abs(fx) - .017, .0015)
    lac = np.abs(np.mod(zz + np.abs(fx) * .5, .0135) - .0067); k = lz * ss(.0024, .0014, lac) * (np.abs(fx) < .02); h += k * .003; alb[k > .5] = lin('1d1712'); rough[k > .5] = .8
    r = np.hypot(np.abs(fx) - .021, np.mod(zz + .0105, .0135) - .0067); k = lz * ss(.0034, .0026, r); alb[k > .5] = lin('5b513f'); metal[k > .5] = .8
    m = kind == SOLE; alb[m] = lin('241a13'); rough[m] = .85; h -= m * .001 * (np.mod(x + zz, .012) < .004) * (N[..., 1] < -.7); seam += m * line(y - .029, .0014)
    # ---- metal: dull, painted brass worn at the edges
    m = kind == METAL; alb[m] = lin('6f6146') * (.75 + .5 * n_mid[m])[:, None]; metal[m] = .9; rough[m] = .42 + .25 * n_sm[m]

    # ---- the cloth surface itself: pull lines, pilling, seams that pucker
    cl = np.isin(kind, [WOOL, TROUSER, CANVAS, SCARF, FELT]); wv = np.isin(kind, [WOOL, TROUSER])
    h += cl * .0011 * (n_mid - .5) + cl * .00055 * (n_sm - .5) + cl * 5e-5 * fine; pucker = nd.gaussian_filter(np.minimum(seam, 1), 5); h += wv * .0022 * pucker * (N1.fbm(P, 75, 2) - .5)
    h -= .0007 * np.minimum(seam, 1.2) * (kind != METAL); h += .00055 * np.minimum(thread, 1)
    bn[kind == TROUSER] = bn[kind == TROUSER] * [.6, .6, 1]; gx, gy = relief(h, mask, mpt); nx, ny = bn[..., 0] / np.maximum(bn[..., 2], .25) * 1.15 + gx, bn[..., 1] / np.maximum(bn[..., 2], .25) * 1.15 + gy
    nn = np.stack([nx, ny, np.ones_like(nx)], -1); nn /= np.linalg.norm(nn, axis=2, keepdims=True)
    # cavities and ridges from the finished surface (gently on the trousers, or their folds read as stripes)
    wn = dilate(nn, mask); curv = sum(nd.gaussian_filter(nd.sobel(wn[..., i], 1 - i) / 8, 2.2) for i in (0, 1)); ridge = np.clip(curv * 9, 0, 1); cav = np.clip(-curv * 9, 0, 1); q = kind == TROUSER; ridge[q] *= .25; cav[q] *= .3

    # ---- colour life: fading, folds, thread, dust, mud
    fleck = 1 + cl * (.05 * fine + .16 * (n_sm - .5)); alb *= fleck[..., None]
    fade = .8 + .45 * n_big + .18 * (n_mid - .5); alb *= np.where(cl, fade, 1)[..., None]; sun = cl * np.clip(N[..., 1], 0, 1) * .14; alb = alb * (1 + sun[..., None])
    rub = np.clip(wear * n_mid * 1.5 + ridge * .55, 0, 1); alb = alb * (1 + (rub * np.where(np.isin(kind, [LEATHER, BOOT]), 1.3, .4))[..., None]); alb *= (1 - .45 * cav - .5 * np.minimum(seam, 1) * .8)[..., None]; alb *= (1 + .22 * np.minimum(thread, 1) * cl)[..., None]
    hy = V[..., 1]; low = np.exp(-hy / .16); edge_n = N2.fbm(V, 14, 4)
    mud = np.clip(ss(.42, .75, low * 1.05 + (edge_n - .5) * .9), 0, 1) * .85; knee = is_('trousers') * line(np.hypot(ax - .158, y - .54), .09) * (zz < .06) * ss(.42, .62, edge_n) * .6; elb = t * line(np.hypot(ax - .36, y - 1.2), .06) * ss(.4, .6, edge_n) * .4; seat = is_('trousers') * line(y - .88, .06) * ~front * .25
    spl = ss(.66, .74, N1.fbm(V, 60, 2)) * ss(.75, .3, hy) * .6; mud = np.clip(mud + knee + elb + seat + spl, 0, .9) * (kind != METAL); mc = lin('6b5a43') * (.65 + .6 * n_mid)[..., None]
    alb = alb * (1 - mud[..., None]) + mc * mud[..., None]; tint *= 1 - mud; rough = rough * (1 - mud) + .93 * mud; metal *= 1 - mud
    dust = cl * (.10 + .12 * n_big); g_ = alb.mean(2, keepdims=True); alb = alb * (1 - dust[..., None] * .4) + np.array([.22, .2, .165]) * dust[..., None] * .4
    ao2 = (.22 + .78 * np.clip(ao, 0, 1)) * (1 - .35 * cav) * (1 - .3 * np.minimum(seam, 1)); alb *= (.72 + .28 * ao2)[..., None]
    fix = lambda a: dilate(a, mask)
    save('sol_kit_c', srgb(fix(alb)), 88); save('sol_kit_n', fix(nn) * .5 + .5, 88); save('sol_kit_orm', np.stack([fix(ao2), fix(rough), fix(metal)], -1), 80, 1024); save('sol_kit_m', np.repeat(fix(tint)[..., None], 3, 2), 80, 1024)
    print('metres per uv', float(z['mpu']))

def skin():
    z = np.load(f'{OUT}/skinmap.npz'); mk = np.load(f'{OUT}/skinmask.npz'); pid, P, N = z['pid'], z['V'], z['N']; kinds = z['kinds']; S = pid.shape[0]; mask = pid >= 0; kind = np.where(mask, kinds[pid], ''); M = {k: nd.gaussian_filter(mk['M'][..., i], 1.2) for i, k in enumerate(mk['keys'])}
    x, y, zz = P[..., 0], P[..., 1], P[..., 2]; ax = np.abs(x); rng = np.random.default_rng(8); fine = nd.gaussian_filter(rng.standard_normal((S, S)), .9); fine /= fine.std(); med = nd.gaussian_filter(rng.standard_normal((S, S)), 3); med /= med.std()
    U, W = np.meshgrid((np.arange(S) + .5) / S, (np.arange(S) + .5) / S); face, hand, hair = np.isin(kind, ['head']), kind == 'hand', np.isin(kind, ['hair', 'bun'])
    n1, n2, n3 = N1.fbm(P, 28), N2.fbm(P, 90, 3), N1.fbm(P, 260, 2)
    raw = np.maximum(M['lipU'], M['lipL']) > .16; near = (np.abs(W - .5) < .06) & (np.abs(U - .39) < .06); raw &= near
    lipm = nd.gaussian_filter(nd.binary_closing(raw, iterations=26).astype(float), 5) * (face | near); lipm = ss(.25, .8, lipm)
    hole = near & ~mask; slit = nd.distance_transform_edt(~hole) if hole.any() else np.full((S, S), 99.); soft = lambda a, k: nd.gaussian_filter(a, k)
    sys.path.insert(0, HERE); from skin import is_ear; ear = soft(is_ear(P), 2) * face; aos = z['ao'] if 'ao' in z else np.ones((S, S))
    ly = float(np.average(y[face], weights=(lipm[face] ** 2 + 1e-9))); lz = float(np.average(zz[face], weights=lipm[face] ** 2 + 1e-9)); print('mouth', ly, lz)
    nose = soft(ss(.2, .9, M['nose']), 16) * face
    def make(female):
        base = lin('c39c84'); alb = np.ones((S, S, 3)) * base; h = np.zeros((S, S)); rough = np.full((S, S), .52)
        # blood under thin skin: cheeks, nose, ears, knuckles; yellower brow; cooler jaw
        red = face * (.5 * line(np.hypot((ax - .042) / 1.2, y - (ly + .035)), .024) + .55 * nose + .8 * ear) + hand * .35 * n1
        alb *= 1 + (red * (.6 + .8 * n1))[..., None] * np.array([.05, -.17, -.16]); alb *= 1 + (face * ss(1.665, 1.70, y))[..., None] * np.array([.03, .02, -.06])
        alb *= 1 + ((n1 - .5) * .34)[..., None] * np.array([.7, 1, 1.1]) + ((n2 - .5) * .22)[..., None]; fr = ss(.7, .78, n3) * (face * (y > ly)) * .12; alb *= 1 - fr[..., None] * np.array([.5, 1, 1.2])
        eye = np.hypot((ax - .0287) / 1.45, y - 1.64) ; sock = face * ss(.021, .010, eye); alb *= 1 - sock[..., None] * np.array([.22, .30, .22]) * (.6 if female else 1); bag = face * line(np.hypot((ax - .0287) / 1.8, y - 1.626), .006); alb *= 1 - bag[..., None] * np.array([.10, .17, .10])
        rim = face * ss(.0085, .0065, eye * 1.0); alb *= 1 - rim[..., None] * np.array([.3, .45, .4]) * .7
        # lips
        lc = lin('a9594d') if female else lin('9f6455'); alb = alb * (1 - .72 * lipm[..., None]) + lc * (.85 + .3 * n2[..., None]) * .72 * lipm[..., None]; rough -= .14 * lipm; h -= lipm * .00025 * np.abs(np.sin(x * 2100 + 3 * n2))
        part_ = np.exp(-(slit / 5.) ** 2); alb *= 1 - .75 * part_[..., None]
        # creases: brow, eyes, smile lines
        wr = face * (line(np.mod(y - 1.683 + .004 * np.cos(x * 40), .009) - .0045, .0011) * ss(1.675, 1.685, y) * ss(1.712, 1.700, y) * .8 + line((ax - .046) - (np.abs(y - 1.638)) * .0 - .001, .006) * line(np.mod(y + ax * .3, .005) - .0025, .0008) * .8 * line(y - 1.64, .009)); h -= (.25 if female else 1) * wr * .0005
        sm = face * line((ax - .026) - (ly + .032 - y) * .42, .0022) * ss(ly - .012, ly + .002, y) * ss(ly + .036, ly + .022, y); h -= (.25 if female else .9) * sm * .0008; alb *= 1 - (.05 if female else .14) * sm[..., None]
        # pores
        h += (face | hand) * (6e-5 * fine + .00016 * (n3 - .5) + .00025 * (n2 - .5)); 
        # brows: strokes that fan outwards
        cx = ax - .0305; arc = y - (1.6625 + (.0035 if female else .0015) - 9 * (cx - .002) ** 2 + .04 * cx); wd = (.0034 if female else .0052) * ss(.024, .006, np.abs(cx + .001)) + .0004; strokes = nd.gaussian_filter(rng.standard_normal((S, S)), (.6, 2.2)); strokes /= strokes.std()
        brow = np.clip(face * ss(1.25, .55, np.abs(arc) / wd) * ss(.021, .017, np.abs(cx)) * (.72 + .3 * strokes), 0, 1) * (zz < -.03); h += brow * .0004 * (1 + .5 * strokes)
        # beard shadow and stubble
        jaw = face * ss(.035, .0, zz) * ss(ly + .026 + .35 * np.maximum(ax - .03, 0) * 1.6, ly + .012 + .35 * np.maximum(ax - .03, 0) * 1.6, y) * ss(1.525, 1.545, y) * (1 - lipm) * (1 - .8 * nose); jaw *= 1 - .75 * line(np.hypot(ax - .055, y - ly - .02), .018)
        sb = np.zeros((S, S)) if female else jaw * (.62 + .5 * n1); dots = ss(.9, 1.7, nd.gaussian_filter(rng.standard_normal((S, S)), .75) * 2.6); alb *= 1 - (sb * .30)[..., None] * np.array([1.15, 1.0, .8]); alb *= 1 - (sb * dots * .55)[..., None]; h += sb * dots * .00012; rough += sb * .1
        # hair: painted scalp under the shell, and the shell itself with ragged edges in alpha
        dark = lin('2a1d14'); a_ = np.ones((S, S))
        import importlib; sys.path.insert(0, HERE); from skin import hairline
        hb = hairline(P.reshape(-1, 3)).reshape(S, S); jag = .006 * strokes; sc = face * ss(-.006, .012, hb + jag) * .88 * (1 - ear); alb = alb * (1 - sc[..., None]) + dark * sc[..., None]; alb = alb * (1 - brow[..., None] * .9) + dark * .8 * brow[..., None]
        st = nd.gaussian_filter(rng.standard_normal((S, S)), (9, .8)); st /= st.std(); st2 = nd.gaussian_filter(rng.standard_normal((S, S)), (26, 2.4)); st2 /= st2.std()
        hc = dark * np.clip(1 + .34 * st + .3 * st2, .25, 2.4)[..., None]; box = (U > .55) & (W > .48); alb[box] = hc[box]; rough[box] = .62; h[box] = (.0006 * st + .0009 * st2)[box]
        a_[hair & (kind == 'hair')] = ss(-.004, .010, (hb + .0045 * st + .002 * st2))[hair & (kind == 'hair')]; a_[box & ~hair] = 1
        # hands: knuckles, nails, grime in the creases
        alb[hand] *= np.array([1.0, .95, .93]); gr = hand * ss(.5, .75, n1 * .6 + n2 * .5) * .5 + face * ss(.62, .8, N2.fbm(P, 18)) * .22; alb = alb * (1 - gr[..., None] * .5) + lin('5a4636') * gr[..., None] * .5; rough += gr * .15 + hand * .06
        rough -= face * .10 * (nose + ss(1.67, 1.69, y)) * n1
        fl = (face | hand); k_ = (.45 + .55 * np.clip(aos, 0, 1) ** 1.2)[..., None]; alb = np.where(fl[..., None], alb * np.stack([k_[..., 0] ** .8, k_[..., 0], k_[..., 0] ** 1.05], -1), alb)
        # eyes
        ex, ey, es = .56, .26, .16; u, v = (U - ex) / es - .5, (W - ey) / es - .5; r = np.hypot(u, v) * 2 / .92 * .0125; ang = np.arctan2(v, u); eb = (np.abs(u) < .5) & (np.abs(v) < .5)
        fib = N1(np.stack([np.cos(ang) * 1.4, np.sin(ang) * 1.4, r * 60], -1), 14); fib2 = N2(np.stack([np.cos(ang), np.sin(ang), r * 0], -1), 26); iris = (lin('5e6f72') if female else lin('6a5236')) * (.45 + 1.2 * fib2 * .6 + .4 * fib)[..., None] * (.75 + .6 * line(r - .0032, .0012))[..., None]
        white = lin('d8cdc2') * (1 - .10 * ss(.006, .011, r))[..., None] * np.stack([np.ones_like(r), 1 - .16 * ss(.007, .012, r), 1 - .16 * ss(.007, .012, r)], -1); k = ss(.0061, .0055, r)[..., None]; col = white * (1 - k) + iris * k * (1 - .7 * line(r - .0059, .0006))[..., None]; col *= ss(.0019, .0024, r)[..., None] * .985 + .015; col *= (1 - .45 * ss(.1, .42, v))[..., None]
        alb[eb] = col[eb]; rough[eb] = .08; h[eb] = 0
        # lashes: alpha comb
        lx, lw = (U - .75) / .22, (W - .30) / .09; lb = (lx > -.03) & (lx < 1.03) & (lw > -.05) & (lw < 1.05); alb[lb] = .012; comb = np.abs(np.mod(lx * 34 + .6 * np.sin(lx * 19), 1) - .5) * 2; a_[lb] = (ss(.15, .55, comb) * ss(1.0, .55, np.clip(lw, 0, 1)))[lb] * .9; rough[lb] = .8; h[lb] = 0
        full = mask | eb | lb | box; gx, gy = relief(h, full, 2.0 * .235 / S * 1.05); nn = np.stack([gx, gy, np.ones_like(gx)], -1); nn /= np.linalg.norm(nn, axis=2, keepdims=True); d = lambda a: dilate(a, full)
        return d(alb), d(nn), d(rough), a_, d(np.where(hair | box, 1., np.where(eb | lb, .5, 0.) ) + np.maximum(sc, brow) * face)
    for k, fem in (('m', False), ('f', True)):
        a, n, r, al, hm = make(fem); rgba = np.concatenate([srgb(a), al[..., None]], -1); save(f'sol_skin_{k}', rgba, 88)
        if not fem: save('sol_skin_n', n * .5 + .5, 84); save('sol_skin_rm', np.stack([np.clip(hm, 0, 1), r, np.zeros_like(r)], -1), 80, 1024)

def weave(n=256):
    """A tile of 2/2 twill, 16 threads across: slopes in rg, shade in b."""
    x, y = np.meshgrid(np.arange(n), np.arange(n)); k = 16; u, v = x / n * k, y / n * k; i, j = np.floor(u), np.floor(v); over = np.mod(i + j, 4) < 2; fu, fv = u - i - .5, v - j - .5
    rng = np.random.default_rng(2); r = rng.random((k, 2)); hh = np.where(over, np.sqrt(np.clip(1 - (fu * 1.9) ** 2, 0, 1)) * (.8 + .3 * r[i.astype(int), 0]), np.sqrt(np.clip(1 - (fv * 1.9) ** 2, 0, 1)) * (.65 + .3 * r[j.astype(int), 1]))
    fz = nd.gaussian_filter(rng.standard_normal((n, n)), 1.1, mode='wrap'); fz /= fz.std(); hh = nd.gaussian_filter(hh, 1.4, mode='wrap') + .09 * fz; gx, gy = [-nd.sobel(hh, a, mode='wrap') / 8 * 3.2 for a in (1, 0)]
    save('sol_weave', np.stack([gx * .5 + .5, gy * .5 + .5, np.clip(hh * .62 + .16, 0, 1)], -1), 90)
if __name__ == '__main__':
    for s in sys.argv[1:] or ['kit', 'skin', 'weave']: globals()[s]()
