"""Stage 3: paint. Every texel knows its 3D rest position, so skin, cloth, wood and rust are painted in space, not in UV.
python tex.py <kind> <workdir> <outdir>   (image rows are v-up until the final flip)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter, distance_transform_edt
from noise3 import *
KIND, OUT, DST = sys.argv[1:4]
d = np.load(f'{OUT}/{KIND}.npz', allow_pickle=False); names = list(d['names']); SZ = np.load(f'{OUT}/{KIND}_ao.npy').shape[0]
BN = np.load(f'{OUT}/{KIND}_normal.npy').astype(np.float32) * 2 - 1; AO = np.load(f'{OUT}/{KIND}_ao.npy').astype(np.float32)
bones = list(d['bones']); J = {b: d['joints'][i] for i, b in enumerate(bones)}; EY = d['eyes']; neckY = J['neck'][1]; hipY = J['hips'][1]

# ---------------------------------------------------------------- rasterise position, normal, bone, part
pos = np.zeros((SZ, SZ, 3), np.float32); nor = np.zeros((SZ, SZ, 3), np.float32); part = np.full((SZ, SZ), -1, np.int8); bw = np.zeros((SZ, SZ, 3), np.float32)
hi_ = [bones.index(b) for b in ('hand.L', 'hand.R')]; ft = [i for i, b in enumerate(bones) if b[:4] in ('foot', 'toe.')]; hd = [bones.index(b) for b in ('head', 'jaw')]
for pi, n in enumerate(names):
    V, F, T, W = d[n + '.V'], d[n + '.F'], d[n + '.T'], d[n + '.W']; NN = np.zeros_like(V); fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for c in range(3): np.add.at(NN, F[:, c], fn)
    NN /= np.maximum(np.linalg.norm(NN, axis=1, keepdims=True), 1e-9); G = np.stack([W[:, hi_].sum(1), W[:, ft].sum(1), W[:, hd].sum(1)], 1)
    for f, t in zip(F, T * SZ - .5):
        x0, y0 = np.floor(t.min(0)).astype(int) - 1; x1, y1 = np.ceil(t.max(0)).astype(int) + 2
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, SZ), min(y1, SZ)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); a, b, c = t; D = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(D) < 1e-9: continue
        w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / D; w2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / D; w0 = 1 - w1 - w2; m = (w0 > -.02) & (w1 > -.02) & (w2 > -.02)
        yy, xx = Y[m], X[m]; q = np.stack([w0[m], w1[m], w2[m]], 1); pos[yy, xx] = q @ V[f]; nor[yy, xx] = q @ NN[f]; bw[yy, xx] = q @ G[f]; part[yy, xx] = pi
mask = part >= 0; print(KIND, 'atlas used', mask.mean().round(3))
P = pos[mask].astype(np.float64); N = nor[mask]; N = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-6); pt = part[mask]; hand, foot, head = bw[mask].T; ao = AO[mask]; n_ = len(P)
is_ = lambda k: (pt == names.index(k)) if k in names else np.zeros(n_, bool)
x, y, z = P.T
col = np.zeros((n_, 3)); rough = np.full(n_, .6); metal = np.zeros(n_); h = np.zeros(n_); alpha = np.ones(n_); emis = np.zeros((n_, 3))
def srgb(c): c = np.array([int(c[i:i + 2], 16) for i in (0, 2, 4)]) / 255; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def lerp(a, b, t): return a + (b - a) * np.clip(t, 0, 1)[:, None]
g = lambda c, r, Q=P: np.exp(-((Q - c) ** 2).sum(1) / (2 * r * r))
big, mid = fbm(P, 7, 4, 1), fbm(P, 22, 4, 2)

# ---------------------------------------------------------------- skin
PAL = {'wader': dict(base='b4b9ac', pale='d6d6c8', green='84917a', blue='7f8d98', red='8a5a50', dark='3e4034', vein='46525a', rough=.6),
       'eel': dict(base='707a70', pale='a9ab98', green='4c5e4d', blue='4b5b63', red='7a544c', dark='2a302c', vein='34444a', rough=.52),
       'barge': dict(base='adada0', pale='cfccba', green='66714f', blue='5e6769', red='8f5f4e', dark='39382c', vein='4d565a', rough=.6)}[KIND]
C = {k: srgb(v) for k, v in PAL.items() if k != 'rough'}
def skin(P, N, ao, under=False):
    """colour, roughness, height for any point of the body"""
    x, y, z = P.T; big, mid, fine = fbm(P, 7, 4, 1), fbm(P, 24, 4, 2), fbm(P, 110, 3, 6)
    c = lerp(C['base'][None], C['pale'][None], smooth(.42, .72, big))
    c = lerp(c, C['green'][None], .75 * smooth(.52, .74, fbm(P, 9, 4, 11))); c = lerp(c, C['blue'][None], .6 * smooth(.5, .75, fbm(P, 12, 3, 13)))
    ext = np.zeros(len(P))
    c = lerp(c, C['red'][None], .45 * smooth(.56, .75, mid) * smooth(.4, .6, fbm(P, 5, 2, 19)))        # livid blotches
    warp = P + .02 * np.stack([value(P, 25, k) - .5 for k in (31, 32, 33)], 1)
    ve = np.maximum(smooth(.93, .985, ridge(warp, 15, 2, 41, .35)), .7 * smooth(.94, .99, ridge(warp, 34, 1, 43))) * smooth(.4, .6, fbm(P, 6, 2, 45)); c = lerp(c, C['vein'][None], .5 * ve)
    wr = smooth(.66, .95, ridge(P * [1, 2.1, 1], 48, 3, 21)); pore = cell(P, 520, 5)[0]
    ey = sum(g(e, .019, P) for e in EY); c = lerp(c, lerp(C['red'][None], C['dark'][None], np.array([.6])) * .8, .85 * smooth(.1, 1.1, ey * (.75 + .5 * mid)))                # bruised sockets
    my = EY[0][1] - .073; mouth = np.exp(-((y - my) / .012) ** 2 - (x / .034) ** 2) * (z < J['head'][2] - .03); c = lerp(c, C['dark'][None], .7 * mouth)
    c = c * (1 - .3 * wr)[:, None] * (.86 + .28 * fine)[:, None]
    dirt = smooth(.5, .72, fbm(P, 16, 4, 61) + .35 * (1 - ao) + .22 * smooth(.35, .05, y)) * (1 - .7 * smooth(neckY, neckY + .06, y)); c = lerp(c, srgb('2f2a1f')[None], .62 * dirt)     # canal mud
    r = PAL['rough'] + .16 * (fine - .5) + .25 * dirt - .26 * smooth(.45, .7, fbm(P, 11, 3, 71)) - .1 * ey
    hh = -.0011 * wr - .00022 * (1 - np.clip(pore * 1.6, 0, 1)) + .0008 * (fine - .5) + .0007 * ve + .0006 * dirt
    if KIND == 'eel':
        belly = smooth(.15, .75, -N[:, 2]) * smooth(hipY, hipY + .1, y) * smooth(neckY + .1, neckY - .1, y); c = lerp(c, C['pale'][None] * .75, .55 * belly)
        cd = cell(P * [1, .6, 1], 260, 9); hh += .0005 * (1 - cd[0]); c = c * (.8 + .4 * cd[2])[:, None]; r -= .05
        spots = smooth(.36, .22, cell(P, 34, 15)[0] + .2 * mid) * smooth(-.2, .5, N[:, 2] + .3 * abs(N[:, 0])); c = lerp(c, C['dark'][None], .7 * spots)
    return c, np.clip(r, .36, .95), hh
GAIN = np.array({'wader': [.46, .47, .41], 'eel': [.74, .66, .60], 'barge': [.46, .49, .41]}[KIND])  # lit skin must peak at a pale grey-green, never white: eyes and outline do the finding
s = is_('skin'); k = s & (head < .5); ao[k] = .34 + .66 * ao[k]; AO[mask] = ao; col[s], rough[s], h[s] = skin(P[s], N[s], ao[s])
col[s] = np.clip(col[s] * GAIN, 0, .8)
tip = np.minimum(np.linalg.norm(P - d['tip'][0], axis=1), np.linalg.norm(P - d['tip'][1], axis=1)); k = s & (hand > .6); col[k] = lerp(col[k], C['dark'][None], .75 * smooth(.085, .02, tip[k]) + .25 * smooth(.45, .6, mid[k]))
k = s & (foot > .5); col[k] = lerp(col[k], srgb('2b261c')[None], .5 + .4 * smooth(.4, .6, mid[k]))
cv = s & (head > .5); q_ = P[cv]; ins = smooth(.012, .004, cKDTree(d['cav']).query(q_)[0]) * smooth(.75, .45, ao[cv]); col[cv] = lerp(col[cv], srgb('1a1010')[None], ins)                                              # mouth cavity

# ---------------------------------------------------------------- cloth
def cloth(name, base, faded, weave, stripe=None, hole=.0, fray=.022, patch=False, rgh=.9):
    k = is_(name)
    if not k.any(): return
    Q, M = P[k], N[k]; X, Y, Z = Q.T; e = d[name + '.edge']; ed = cKDTree(e).query(Q)[0]
    top = e[:, 1].max(); clean = e[:, 1] > top - .05 if name == 'trousers' else (e[:, 1] > neckY - .05) & (abs(e[:, 0]) < .13); plk = (abs(e[:, 0]) < .1) & (e[:, 2] < 0) & (e[:, 1] > hipY + .1) & (name == 'shirt'); T = cKDTree(e[clean]).query(Q)[0] if clean.any() else np.full(len(Q), 9.); T = np.minimum(T, cKDTree(e[plk]).query(Q)[0] if plk.any() else 9.)
    rag = ~(clean | plk); er = cKDTree(e[rag]).query(Q)[0]; neat = (ed < .05) & (er > ed + .004)
    a = np.where(abs(M[:, 0]) > .7, Z, X); th = np.arctan2(M[:, 0], -M[:, 2]) * .05 + a; nf = fbm(Q, 60, 3, 81)
    wu, wv = np.sin(th * 2 * np.pi / weave + nf * 5), np.sin(Y * 2 * np.pi / weave + nf * 5); wv_ = np.where(wu * wv > 0, abs(wu), abs(wv))
    c = lerp(srgb(base)[None], srgb(faded)[None], smooth(.35, .7, fbm(Q, 6, 4, 83)) * .8)
    if stripe: c = lerp(c, srgb(stripe)[None], .55 * smooth(.62, .9, np.cos(th * 2 * np.pi / .019)))
    b1, b2 = fbm(Q, 8, 4, 85), fbm(Q, 20, 4, 86)
    mud = smooth(.42, .62, b1 + .5 * smooth(.6, .02, Y) - .16 + .12 * (1 - ao[k])); c = lerp(c, srgb('30291c')[None], .72 * mud); c = lerp(c, srgb('3d4a29')[None], .5 * smooth(.55, .7, b2) * smooth(.45, .6, fbm(Q, 4, 2, 87)))
    tide = np.exp(-((Y - hipY - .12 - .05 * (b1 - .5) * 4) / .008) ** 2); c = lerp(c, srgb('8c866c')[None], .22 * tide)                        # waterline
    wet = smooth(.46, .6, fbm(Q, 5, 3, 88) + .2 * smooth(.9, .2, Y)); c = c * (1 - .3 * wet)[:, None] * (.85 + .3 * wv_)[:, None] * (.75 + .5 * nf)[:, None]
    r = rgh - .3 * wet + .1 * (nf - .5) + .1 * mud; hh = .00035 * wv_ * (1 - .5 * wet) + .0005 * nf
    # moth holes and rips: painted-through to skin
    hf = cell(Q * [1, .55, 1] + .012 * np.stack([nf, b2, nf], 1), 7.5, 91); ho = hole * (.6 + .8 * hf[2]) - hf[0] + .22 * (nf - .5); inn = smooth(.0, .03, ho); rim = np.exp(-(ho / .035) ** 2)
    sc, sr, shh = skin(Q, M, ao[k] * .6); c = lerp(c, sc * (.42 + .3 * smooth(.0, .16, ho))[:, None], inn); r = r + (sr - r) * inn; hh = hh * (1 - inn) + (shh - .004) * inn; c = lerp(c, srgb(faded)[None], .35 * rim * (1 - inn))
    # hems: threads and tongues of torn cloth
    thr = value(np.stack([th * 170, Y * 18, Z * 18], 1), 1, 93); big_ = fbm(Q, 24, 3, 94); need = fray * (2.2 * smooth(.35, .7, big_) + 1.1 * smooth(.35, .8, thr)); need = np.where(neat, .0035 * smooth(.45, .6, big_) + .002 * thr, need); al = np.where(ed < need, 0., 1.)
    c = lerp(c, srgb(faded)[None], .4 * np.exp(-((ed - need) / .006) ** 2)); hh += .0008 * smooth(.012, .0, abs(ed - need - .006))
    if name == 'shirt': sb = np.exp(-((T - .024) / .0016) ** 2) + .8 * np.exp(-((T - .004) / .0016) ** 2); hh += .001 * smooth(.026, .022, T) - .0012 * sb; c *= (1 - .3 * sb)[:, None]
    if name == 'trousers': # waistband, pockets and seams
        sb = np.exp(-((T - .045) / .0022) ** 2); hh -= .0012 * sb; c *= (1 - .3 * sb)[:, None]
    seam = np.exp(-(X / .0022) ** 2) * (abs(M[:, 2]) > .5); hh -= .0012 * seam; c *= (1 - .3 * seam)[:, None]
    col[k], rough[k], h[k], alpha[k] = c, np.clip(r, .15, .95), hh, al
if KIND == 'wader': cloth('shirt', '484e53', '7a8084', .0021, hole=.27, fray=.03); cloth('trousers', '5f584b', '857b66', .0026, hole=.17, fray=.034)
if KIND == 'eel': cloth('trousers', '4a453c', '716a5b', .0026, hole=.24, fray=.045)
if KIND == 'barge': cloth('trousers', '555962', '7a7c78', .0028, hole=.15); cloth('sack', '655c4a', '867c68', .0058, hole=.2, fray=.04, rgh=.95)

# ---------------------------------------------------------------- props
k = is_('barrel')
if k.any():
    Q, M = P[k], N[k]; th = np.arctan2(Q[:, 2] - J['spine'][2] + .012, Q[:, 0]); st = np.floor((th + np.pi / 2) / (2 * np.pi / 17) + .5); ids = value(np.stack([st, st * 0, st * 0], 1), 1, 5); G = np.stack([th * 9, Q[:, 1] * .55, ids * 40], 1)
    gr = fbm(G, 5, 5, 3); ln = ridge(G + .1 * fbm(G, 3, 2, 8)[:, None], 13, 3, 4); c = lerp(srgb('4a3a28')[None], srgb('8a7758')[None], gr * 1.1 + .5 * (ids - .5)); cr = smooth(.8, .97, ln); c *= (1 - .55 * cr)[:, None]
    grn = smooth(.5, .72, fbm(Q, 9, 4, 6) + .18 * smooth(hipY + .3, hipY, Q[:, 1])); c = lerp(c, srgb('3c4a26')[None], .65 * grn); wet = smooth(.45, .62, fbm(Q, 5, 3, 7)); c *= (1 - .4 * wet)[:, None]
    # mussels and barnacles in patches
    bc = cell(Q, 62, 12); bm_ = smooth(.55, .66, fbm(Q, 8, 3, 14)); bar = smooth(.42, .3, bc[0]) * bm_; pit = smooth(.13, .08, bc[0]) * bm_; c = lerp(c, srgb('b3ad98')[None], .85 * bar); c = lerp(c, srgb('15130f')[None], pit)
    col[k], rough[k], h[k] = c, np.clip(.82 - .45 * wet + .1 * gr, .2, .95), -.0016 * cr + .0012 * gr + .005 * bar * (1 - pit) + .0007 * grn
for nme in ('hoops', 'chain'):
    k = is_(nme)
    if k.any():
        Q = P[k]; r1, r2 = fbm(Q, 26, 4, 3), fbm(Q, 90, 3, 5); rust = smooth(.3, .55, r1); c = lerp(srgb('4b4a48')[None], srgb('6b3d20')[None], rust); c = lerp(c, srgb('8f5a2c')[None], .6 * smooth(.55, .75, r2)); c = lerp(c, srgb('2a1d14')[None], .6 * smooth(.6, .8, fbm(Q, 40, 3, 9)))
        col[k], rough[k], metal[k], h[k] = c, np.clip(.45 + .4 * rust - .2 * smooth(.5, .65, fbm(Q, 7, 2, 4)), .2, .95), .85 * (1 - rust), .0012 * r2 + .0008 * r1
k = is_('braces')
if k.any(): Q = P[k]; f = fbm(Q, 40, 3, 3); col[k] = lerp(srgb('3a2a1d')[None], srgb('5d4631')[None], f) * (.85 + .3 * (np.sin(Q[:, 1] * 2 * np.pi / .003) > 0))[:, None]; rough[k] = .55 + .2 * f; h[k] = .0005 * f
k = is_('boot')
if k.any():
    Q = P[k]; f, cr = fbm(Q, 24, 4, 3), smooth(.75, .97, ridge(Q * [1, 1.8, 1], 40, 3, 5)); c = lerp(srgb('1d1712')[None], srgb('43352a')[None], f); c = lerp(c, srgb('6a5a47')[None], .35 * cr); mud = smooth(.4, .6, fbm(Q, 14, 4, 7) + .4 * smooth(.09, .0, Q[:, 1])); c = lerp(c, srgb('3a3122')[None], .8 * mud)
    fz = J['foot.L'][2]; lace = np.exp(-(((Q[:, 1] * 1.0 - Q[:, 2] * .8) * 55) % 1 - .5) ** 2 / .02) * (abs(Q[:, 0] - J['foot.L'][0] + .003) < .02) * (N[k][:, 1] > .25) * (Q[:, 2] < fz - .01) * (Q[:, 1] > .06); c = lerp(c, srgb('0e0b08')[None], lace)
    col[k], rough[k], h[k] = c, np.clip(.4 + .4 * mud + .1 * f, .2, .95), -.0009 * cr + .002 * lace + .001 * mud
k = is_('teeth')
if k.any(): f = fbm(P[k], 160, 3, 3); col[k] = lerp(srgb('5a5138')[None], srgb('a39a78')[None], f) * (.45 + .55 * ao[k])[:, None]; rough[k] = .28; h[k] = .0002 * f
k = is_('eye')
if k.any():
    Q = P[k]; e = EY[(Q[:, 0] > 0).astype(int)]; o = Q - e; o /= np.linalg.norm(o, axis=1, keepdims=True); a = np.arccos(np.clip(-o[:, 2], -1, 1)); vein = smooth(.85, .97, ridge(Q, 140, 2, 3))
    iris = smooth(.5, .42, a); pup = smooth(.17, .11, a); c = lerp(srgb('8f927c')[None], srgb('7d5a4a')[None], .5 * vein); c = lerp(c, srgb('9fb58c')[None], iris); col[k], rough[k] = c, .08
    ang = np.arctan2(o[:, 1], o[:, 0]); st = .75 + .25 * value(np.stack([np.cos(ang) * 9, np.sin(ang) * 9, a * 4], 1), 1, 5)
    glow = (.05 * smooth(1.25, .5, a) + iris * st * (1 - .72 * pup)) * (1 - .4 * vein * (1 - iris)); emis[k] = np.array([.56, 1., .5]) * glow[:, None]

# ---------------------------------------------------------------- height -> normal, on top of the bake
def grid(a, fill=0): r = np.full((SZ, SZ) + a.shape[1:], fill, np.float32); r[mask] = a; return r
H = grid(h); same = lambda ax, s: (np.roll(part, s, ax) == part) & mask & (np.linalg.norm(np.roll(pos, s, ax) - pos, axis=2) < .012)
def grad(ax):
    f, b = same(ax, -1), same(ax, 1); du = np.where(f, np.linalg.norm(np.roll(pos, -1, ax) - pos, axis=2), 0) + np.where(b, np.linalg.norm(pos - np.roll(pos, 1, ax), axis=2), 0)
    return (np.where(f, np.roll(H, -1, ax) - H, 0) + np.where(b, H - np.roll(H, 1, ax), 0)) / np.maximum(du, 2e-4)
gu, gv = np.clip(grad(1), -1.6, 1.6), np.clip(grad(0), -1.6, 1.6)
soft = np.isin(part, [names.index(q) for q in ('shirt', 'trousers', 'sack') if q in names]); BN[soft, :2] *= .72
bad = np.linalg.norm(BN, axis=2) < .5; BN[bad] = [0, 0, 1]; nz = np.maximum(BN[..., 2], .25); nn = np.stack([BN[..., 0] / nz - gu, BN[..., 1] / nz - gv, np.ones((SZ, SZ))], 2); nn /= np.linalg.norm(nn, axis=2, keepdims=True)
ALB, RGH, MET, A, EM = grid(np.clip(col, 0, 1)), grid(rough, .6), grid(metal), grid(alpha, 0), grid(emis); AO = np.where(mask, np.clip(AO * 1.12, 0, 1), 1)
AO = AO ** .7; ALB *= (.75 + .25 * AO)[..., None]                                                                      # a little grime sits in the folds
# bleed island borders outwards, keeping cut-out alpha as it is
i = distance_transform_edt(~mask, return_distances=True, return_indices=True); idx = i[1]; near = i[0] < 14
for M_ in (ALB, nn, RGH, MET, AO, A): M_[~mask] = np.where((near if M_.ndim == 2 else near[..., None]), M_[idx[0], idx[1]], M_)[~mask]
hidden = (A < .5) & near;

# ---------------------------------------------------------------- weed and hair lanes, u .897-1
x0 = int(.8955 * SZ); vv, uu = np.meshgrid((np.arange(SZ) + .5) / SZ, (np.arange(x0, SZ) + .5) / SZ, indexing='ij'); lane = (uu - .897) / (.105 / 4); li = np.clip(np.floor(lane).astype(int), 0, 3); lx = (lane - li) * 2 - 1; t = 1 - vv
rg = np.random.default_rng(5); sa, sc_, sn = np.zeros_like(uu), np.zeros(uu.shape + (3,)), np.zeros_like(uu); q3 = lambda f, s: value(np.stack([lx * f + li * 9, t * 40, li * 3.], -1), 1, s)
for L in range(4):
    m = li == L
    for j in range(24 if L == 3 else 9):
        c0, amp, ph, fr = rg.uniform(-.75, .75), rg.uniform(.05, .22), rg.uniform(0, 6), rg.uniform(2, 6); end = rg.uniform(.55, 1.); w = rg.uniform(.035, .07) if L == 3 else rg.uniform(.06, .2)
        cx = c0 * (1 - .35 * t) + amp * np.sin(t * fr * 3 + ph) * t ** .5 + .05 * np.sin(t * 37 + ph); ww = w * np.sqrt(np.clip((end - t) / .25, 0, 1)) * (1 if L == 3 else 1 + .45 * np.sin(t * 70 + j * 2) * (L != 1))
        if L == 2: ww = ww * (.45 + 1.1 * (np.sin(t * 160 + j) > .2))    # bladderwrack-like beads
        dd = abs(lx - cx) / np.maximum(ww, 1e-4); on = m & (dd < 1) & (t < end); tone = rg.uniform(.6, 1.25); shade = np.sqrt(np.clip(1 - dd ** 2, 0, 1))
        base = [srgb('3b4126'), srgb('2c3520'), srgb('463f24'), srgb('1d1914')][L] * tone; mid_ = (1 - .35 * np.exp(-(dd / .2) ** 2)) if L < 3 else 1
        sc_[on] = (base * (.45 + .65 * shade * mid_)[..., None])[on]; sn[on] = (np.sign(lx - cx) * dd * .8)[on]; sa[on] = 1
j = distance_transform_edt(sa < .5, return_distances=False, return_indices=True); sc_ = sc_[j[0], j[1]]
strip = (slice(None), slice(x0, SZ)); ALB[strip] = sc_; A[strip] = sa; RGH[strip] = np.where(li == 3, .42, .42 + .25 * q3(6, 3)); MET[strip] = 0; AO[strip] = .85; nn[strip] = np.stack([sn, sn * 0, np.sqrt(1 - sn ** 2)], -1); EM[strip] = 0

# ---------------------------------------------------------------- save
os.makedirs(DST, exist_ok=True); enc = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055); u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)[::-1]
print('mean albedo', enc(ALB[mask]).mean(0).round(2), 'rough', RGH[mask].mean().round(2))
# shipped sizes: decoded with mips, all four maps come to about 24 MB per kind
def fit(a, w, h):  # channels apart, so cut-out alpha never darkens the colour under it
    return np.dstack([np.asarray(Image.fromarray(c).resize((w, h), Image.BOX if SZ % w == 0 and SZ % h == 0 else Image.LANCZOS)) for c in np.moveaxis(a, 2, 0)])
save = lambda a, f, q, w, h, **kw: Image.fromarray(fit(a, w, h)).save(f'{DST}/{f}', 'WEBP', quality=q, method=6, **kw)
save(np.dstack([u8(enc(ALB)), u8(A)]), f'{KIND}_albedo.webp', 90, 2048, 1024, exact=True); save(u8(nn * .5 + .5), f'{KIND}_normal.webp', 92, 1024, 1024)
save(np.dstack([u8(AO), u8(RGH), u8(MET)]), f'{KIND}_orm.webp', 88, 1024, 1024); save(u8(enc(EM)), f'{KIND}_emissive.webp', 90, 512, 512)
for f in ('albedo', 'normal', 'orm', 'emissive'): print(f, os.path.getsize(f'{DST}/{KIND}_{f}.webp') // 1024, 'KB')
