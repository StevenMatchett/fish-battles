"""Heads, hands, eyes and hair: MakeHuman shapes, cut, posed into a grip and laid out in one skin atlas."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, mh, rig, bl, cloth
from scipy.spatial.transform import Rotation as Rot
ss = cloth.smoothstep
M, Fm = mh.MACRO['male'], mh.MACRO['female']
def mac(sex, race, age='young'): return {f'macrodetails/{r}-{sex}-{age}': w for r, w in race.items()}
def body(sex, age='young'): return {k.replace('young', age): v for k, v in mh.MACRO[sex].items() if 'universal' in k}
T = lambda **k: {('/'.join(a.split('__'))).replace('_', '-'): v for a, v in k.items()}
HEADS = {
    'm1': {**mac('male', {'caucasian': 1}), **body('male'), **T(nose__nose_hump_incr=.45, chin__chin_width_incr=.3, head__head_square=.35, forehead__forehead_temple_decr=.2)},
    'm2': {**mac('male', {'african': .75, 'caucasian': .25}), **body('male'), **T(head__head_oval=.4, chin__chin_prominent_incr=.25)},
    'm3': {**mac('male', {'asian': .7, 'caucasian': .3}), **body('male'), **T(head__head_rectangular=.35, nose__nose_width2_incr=.2)},
    'm4': {**mac('male', {'caucasian': .45}), **mac('male', {'caucasian': .55}, 'old'), **{k: v * .5 for k, v in body('male').items()}, **{k: v * .5 for k, v in body('male', 'old').items()}, **T(nose__nose_scale_depth_incr=.3, head__head_fat_decr=.35, mouth__mouth_angles_down=.3)},
    'f1': {**mac('female', {'caucasian': 1}), **body('female'), **T(chin__chin_width_decr=.15, head__head_oval=.3)},
    'f2': {**mac('female', {'african': .45, 'asian': .25, 'caucasian': .3}), **body('female'), **T(head__head_diamond=.3)},
}
for i, n in enumerate(HEADS): # a set, narrowed look instead of a stare
    X_ = 'expression/units/caucasian/'; e = [.26, .3, .16, .34, .2, .24][i]; b = [.45, .5, .25, .6, .2, .3][i]
    HEADS[n].update({X_ + 'eye-left-closure': e, X_ + 'eye-right-closure': e, X_ + 'eyebrows-left-down': b, X_ + 'eyebrows-right-down': b, X_ + 'mouth-compression': [.3, .15, .2, .4, .1, .1][i]})
EYE_UV, HAIR_UV, LASH_UV = (.56, .26, .16), (.55, .48, .45, .52), (.75, .30, .22, .09)

def head_uv(t): return np.stack([(t[..., 0] - .64) / .68, (t[..., 1] - .145) / .68], -1)
def hand_uv(t): return np.stack([.55 + (t[..., 0] - .36) * 1.09, .005 + t[..., 1] * 1.09], -1)

def variant(name, base, dz):
    """Head morph blended onto the shared body so every neck fits the same collar."""
    V, _ = mh.to_game(mh.shape(HEADS[name])); j = mh.data()['rig']['joints']; e = lambda P: (P[j['eye.L____head']].mean(0) + P[j['eye.R____head']].mean(0)) / 2
    V = V + (e(base) - e(V)) * [1, 1, 1]
    # keep skulls the same width as the hats
    k = ss(1.505, 1.565, base[:, 1]) * (np.abs(base[:, 0]) < .14)
    return base + (V - base) * k[:, None]

def grip(V, s, curls, thumb):
    """Curl the fingers with MakeHuman's own finger weights. Returns verts and the hand's frame."""
    d = mh.data(); J = mh.joints(V); V = V.copy(); g = lambda n: J[f'{n}.{s}____head']
    F = g('finger3-1') - g('wrist'); F /= np.linalg.norm(F); K = g('finger2-1') - g('finger5-1'); K -= F * (K @ F); K /= np.linalg.norm(K)
    N = np.cross(F, K); N *= np.sign(-N[1]) if abs(N[1]) > .2 else 1
    sg = np.sign(np.cross(K, F) @ N); W = np.zeros(len(V)); out = np.zeros_like(V); pts = {}
    for f in range(1, 6):
        R, p = Rot.identity(), None
        for i in range(1, 4):
            b = f'finger{f}-{i}'; h = J[f'{b}.{s}____head']
            if f == 1:
                ax = F if i == 1 else None; f1 = J[f'finger1-3.{s}____head'] - J[f'finger1-2.{s}____head']; f1 /= np.linalg.norm(f1)
                c = np.cross(f1, N); c /= np.linalg.norm(c)
                r = Rot.from_rotvec(np.cross(K, N) * thumb[0]) if i == 1 else Rot.from_rotvec(c * thumb[i - 1])
            else: r = Rot.from_rotvec(K * sg * curls[f - 2][i - 1])
            nh = h if p is None else R.apply(h - p[0]) + p[1]
            R = R * r if False else Rot.from_matrix(R.as_matrix() @ r.as_matrix()); p = (h, nh); pts[(f, i)] = nh
            ix, w = d['fine'][f'{b}.{s}']; out[ix] += w[:, None] * (R.apply(V[ix] - h) + nh); W[ix] += w
        t = J[f'finger{f}-3.{s}____tail']; pts[(f, 4)] = R.apply(t - p[0]) + p[1]
    m = W > 0; r = 1 - W[m]; V[m] = out[m] + r[:, None] * V[m]
    palm = (g('wrist') * .35 + g('finger3-1') * .65)
    c = np.mean([pts[(f, i)] for f in (3, 4) for i in (1, 2, 3, 4)] + [palm + N * .012] * 4, 0)
    return V, dict(F=F, K=K, N=N, c=c, wrist=g('wrist'))

HAND = {'R': ([[.35, .55, .35], [.85, 1.25, .7], [.95, 1.3, .7], [1.05, 1.3, .7]], [.5, .35, .45]), 'L': ([[.6, .75, .45], [.7, .85, .5], [.75, .9, .5], [.8, .95, .5]], [.25, .15, .2])}

def islands(F):
    p = {}
    def find(a):
        while p.setdefault(a, a) != a: p[a] = p[p[a]]; a = p[a]
        return a
    for f in F:
        for v in f[1:]: p[find(v)] = find(f[0])
    return [find(f[0]) for f in F]

def hairline(P):
    """> 0 inside the hair; metres above the hairline."""
    x, y, z = P.T; fr = ss(-.02, -.06, z); back = ss(.02, .07, z)
    fr = ss(-.035, -.07, z) # forehead only: the temples are covered
    line = 1.705 * fr + (1 - fr) * (1.632 * (1 - back) + 1.575 * back)
    ear = np.exp(-(((y - 1.635) / .03) ** 2 + ((z - .03) / .018) ** 2)) * .035 # leave room round the ear
    return y - line - ear

def is_ear(P):
    """1 on the ear itself: it stands proud of the skull."""
    x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]
    return ss(.0745, .0765, x) * ss(.052, .046, np.abs(z - .018)) * ss(.046, .041, np.abs(y - 1.632))

def build():
    """-> dict(name -> list of parts), hands, frames. Each part: V, F, UV (per corner), W (bones)."""
    d = mh.data(); _, base, eye, raw, dz = rig.bones(); W = d['W']; FT = d['FT']; T_ = d['T']; G = d['G']; F = d['F']
    NM = mh.NAMES; ih, inn = NM.index('head'), NM.index('neck')
    hv, frames = base.copy(), {}
    for s in 'LR': hv, frames[s] = grip(hv, s, *HAND[s])
    bi = [i for i, g in enumerate(G) if g == 'body']
    hands = []
    for s in 'LR':
        k = NM.index(f'hand.{s}'); f_ = NM.index(f'forearm.{s}'); fi = [i for i in bi if np.mean(W[F[i], k]) > .02]
        hands.append(part(hv, [F[i] for i in fi], hand_uv(T_[np.concatenate([FT[i] for i in fi])]), W))
    hw = W[:, ih] + W[:, inn] + W[:, NM.index('chest')] * (base[:, 1] > 1.475) * (np.abs(base[:, 0]) < .1)
    top = lambda P: P[:, 1] > 1.722
    fi = [i for i in bi if np.mean(hw[F[i]]) > .35 and base[F[i], 1].mean() > 1.47]
    isl = islands([FT[i] for i in fi]); big = max(set(isl), key=isl.count); print('islands', {k: (isl.count(k), base[F[fi[isl.index(k)]]].mean(0).round(3).tolist()) for k in set(isl)})
    neck = [k for k in set(isl) if k != big and base[F[fi[isl.index(k)]], 1].mean() < 1.56 and abs(base[F[fi[isl.index(k)]], 2].mean()) < .06 and isl.count(k) < 300][:1]
    # (the other islands are the inside of the mouth and the eye sockets: never seen)
    keep = [(i, k in neck) for i, k in zip(fi, isl) if (k == big or k in neck) and base[F[i], 1].max() < 1.704]
    fi = [i for i, _ in keep]; isneck = np.concatenate([[q] * len(F[i]) for i, q in keep]).astype(bool)
    earv = is_ear(base) > .5 # no hair on the ears
    out = {}
    for n in HEADS:
        P = variant(n, base, dz); parts = []
        uv = T_[np.concatenate([FT[i] for i in fi])]; nu = uv[isneck]; lo, hi = nu.min(0), nu.max(0)
        U = head_uv(uv); U[isneck] = np.array([.75, .40]) + (nu - lo) / (hi - lo) * [.24, .07]
        parts.append(part(P, [F[i] for i in fi], U, W, 'head'))
        for s in 'lr':
            ei = [i for i, g in enumerate(G) if g == f'helper-{s}-eye']; ev = np.concatenate([F[i] for i in ei]); c = (P[ev].min(0) + P[ev].max(0)) / 2; R = np.ptp(P[ev][:, 0]) / 2
            keep = [i for i in ei if P[F[i], 2].mean() < c[2] - R * .15]
            q = P[np.concatenate([F[i] for i in keep])]; uv = np.stack([EYE_UV[0] + EYE_UV[2] * (.5 + (q[:, 0] - c[0]) / R * .46), EYE_UV[1] + EYE_UV[2] * (.5 + (q[:, 1] - c[1]) / R * .46)], 1)
            e = part(P, [F[i] for i in keep], uv, None, 'eye'); parts.append(e)
            for k in (1, 2):
                li = [i for i, g in enumerate(G) if g == f'helper-{s}-eyelashes-{k}']; lv = np.concatenate([F[i] for i in li]); tt = T_[np.concatenate([FT[i] for i in li])]; tt = (tt - tt.min(0)) / np.ptp(tt, 0)
                if not li: continue
                parts.append(part(P, [F[i] for i in li], np.array([LASH_UV[0], LASH_UV[1]]) + tt * [LASH_UV[2], LASH_UV[3]], None, 'lash'))
        # cropped hair: a shell over the scalp, thicker for the women, who also wear a bun
        female = n[0] == 'f'; hb = hairline(base); si = [i for i in fi if hb[F[i]].max() > -.012 and base[F[i], 1].max() < 1.698 and not earv[F[i]].any()]
        N_ = np.zeros_like(P)
        for i in fi:
            a = P[F[i]]; nn = np.cross(a[1] - a[0], a[2] - a[1]); N_[F[i]] += nn
        N_ /= np.maximum(np.linalg.norm(N_, axis=1), 1e-12)[:, None]
        thick = ss(-.004, .022, hb) * (.010 if female else .0065) * (1 - .75 * ss(1.668, 1.69, base[:, 1])) + .0008
        S = P + N_ * thick[:, None]; q = base[np.concatenate([F[i] for i in si])]
        a = np.arctan2(q[:, 0], q[:, 2] - .005) # back = 0
        parts.append(part(S, [F[i] for i in si], np.stack([HAIR_UV[0] + HAIR_UV[2] * (.5 + a / (2 * np.pi) * .98), HAIR_UV[1] + HAIR_UV[3] * np.clip((q[:, 1] - 1.55) / .19, 0, 1)], 1), None, 'hair'))
        if female:
            b = bmesh.new(); uvl = b.loops.layers.uv.new('u'); bmesh.ops.create_uvsphere(b, u_segments=16, v_segments=10, radius=1, calc_uvs=True)
            BV, BF, _ = cloth.out(b); u = np.array([l[b.loops.layers.uv.active].uv[:] for f in b.faces for l in f.loops]); b.free()
            BV = BV * [.036, .031, .027] + [0, 1.625, .128]
            parts.append(part(BV, BF, np.array([HAIR_UV[0] + .02, HAIR_UV[1] + HAIR_UV[3] * .5]) + u * [.3, HAIR_UV[3] * .4], None, 'bun'))
        out[n] = parts
    return out, hands, frames, base, dz

def part(P, F, UV, W, kind='hand'):
    u = np.unique(np.concatenate(F)); m = {int(v): i for i, v in enumerate(u)}
    w = W[u] if W is not None else np.eye(len(mh.NAMES))[[mh.NAMES.index('head')] * len(u)]
    return dict(V=np.asarray(P)[u], F=[[m[int(i)] for i in f] for f in F], UV=np.asarray(UV), W=w, kind=kind)

if __name__ == '__main__':
    OUT = os.environ['SOL_OUT']; H, hands, fr, base, dz = build()
    for s in fr: print(s, {k: v.round(4).tolist() for k, v in fr[s].items()})
    for n, p in H.items(): print(n, [(q['kind'], sum(len(f) - 2 for f in q['F'])) for q in p])
    print('hand', [sum(len(f) - 2 for f in q['F']) for q in hands])
    bl.reset(); bl.stage((1800, 800), 24); C = dict(head=(.55, .36, .27), eye=(.7, .7, .68), lash=(.02, .02, .02), hair=(.09, .06, .04), bun=(.09, .06, .04), hand=(.55, .36, .27))
    M_ = {k: bl.mat(k, c, .25 if k == 'eye' else .6) for k, c in C.items()}
    for i, (n, ps) in enumerate(H.items()):
        for q in ps: bl.mesh(n, q['V'] @ np.array([[np.cos(.35), 0, -np.sin(.35)], [0, 1, 0], [np.sin(.35), 0, np.cos(.35)]]) + [(i - 2.5) * .27, 0, 0], q['F'], mat=M_[q['kind']])
    for i, q in enumerate(hands):
        c = fr['LR'[i]]['c']; bl.mesh('h', (q['V'] - c) * 1.2 + [-.75 + .22 * i, 1.35, 0], q['F'], mat=M_['hand'])
        bl.mesh('h', ((q['V'] - c) * 1.2) @ np.diag([-1, 1, -1]) + [.1 + .22 * i, 1.35, 0], q['F'], mat=M_['hand'])
    bl.shot(f'{OUT}/r/heads.png', [0, 1.52, 0], [0, 1.56, -4], 24)
