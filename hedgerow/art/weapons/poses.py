"""python poses.py <gun...> : solves how each hand holds each gun and writes client/src/scene/arms_poses.json.
A grasp = palm placement + fingers closed joint by joint until they touch the mesh. Left hands are solved mirrored."""
import functools
import sys, os, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, bpy
from mathutils.bvhtree import BVHTree
from mathutils import Vector
from scipy.optimize import minimize
from scipy.spatial.transform import Rotation as Rot
from armsrc import load, BONES
from grasps import GRASPS
OUT = os.environ.get('GUN_WORK', '/tmp/guns'); DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../client/src/scene/arms_poses.json')
A = load(); H, T_, AX = A['head'], A['tail'], A['ax']; d = np.load(f'{OUT}/hand.npz'); V, W = d['V'], d['W'] / np.maximum(d['W'].sum(1, keepdims=True), 1e-9); NN = d['N']
FJ = [(f, j) for f in range(1, 6) for j in (1, 2, 3)]; bi = {b: i for i, b in enumerate(BONES)}
DOM = W.argmax(1); unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
# thumb: flexing brings the tip towards the little finger's knuckle
q = Rot.from_rotvec(AX['f12'] * -0.3).apply(T_['f13'] - H['f12']) + H['f12']; THS = -1 if np.linalg.norm(q - H['f51']) < np.linalg.norm(T_['f13'] - H['f51']) else 1


def fk(rots):
    """rots: {(f,j): Rotation in the resting hand frame} -> per bone (R, t) mapping rest points to posed hand space."""
    M = {'hand': (Rot.identity(), np.zeros(3))}
    for f, j in FJ:
        b = f'f{f}{j}'; pR, pt = M['hand' if j == 1 else f'f{f}{j - 1}']; R = pR * rots.get((f, j), Rot.identity()); M[b] = (R, pR.apply(H[b]) + pt - R.apply(H[b]))
    return M


def skin(M, idx):
    o = np.zeros((len(idx), 3))
    for b, (R, t) in M.items():
        w = W[idx, bi[b]]; k = w > 0.001
        if k.any(): o[k] += w[k, None] * (R.apply(V[idx[k]]) + t)
    r = W[idx][:, [bi['twist'], bi['fore'], bi['upper']]].sum(1); return o + r[:, None] * V[idx]


VI = {(f, j): np.where(DOM == bi[f'f{f}{j}'])[0] for f, j in FJ}; PALM = np.where((DOM == bi['hand']) & (V[:, 1] < -0.004) & (V[:, 2] < -0.03))[0]


class Gun:
    def __init__(s, key, groups=None, mirror=False, skip=(), extra=None):
        bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{key}.blend'); me = bpy.data.objects[key].data; info = json.load(open(f'{OUT}/{key}.json')); gid = [a.value for a in me.attributes['gid'].data]; pid = [info['parts'][a.value - 1]['name'] for a in me.attributes['pid'].data]
        want = None if groups is None else {info['groups'].index(g) for g in groups}; m = np.array([-1 if mirror else 1, 1, 1.0]); vs = [tuple(np.array(v.co) * m) for v in me.vertices]
        polys = [tuple(p.vertices)[::-1 if mirror else 1] for p, g, n in zip(me.polygons, gid, pid) if (want is None or g in want) and n not in skip]
        if extra is not None: k = len(vs); vs += [tuple(v * m) for v in extra]; polys += [tuple(int(i) + k for i in (t[::-1] if mirror else t)) for t in d['I']]
        s.t = BVHTree.FromPolygons(vs, polys)
    def sd(s, pts, far=0.05):
        """Signed distance, negative inside."""
        o = np.empty(len(pts))
        for i, p in enumerate(pts):
            c, n, _, dist = s.t.find_nearest(Vector(p), far)
            o[i] = far if c is None else (dist if (Vector(p) - c).dot(n) >= 0 or dist > 0.018 else -dist)
        return o


def pad_of(f):
    """Fingertip pad: its vertices and the way it faces (the way the finger flexes)."""
    h, t = H[f'f{f}3'], T_[f'f{f}3']; d = unit(t - h); n = unit(np.cross(AX[f'f{f}3'] * (THS if f == 1 else -1), d)); idx = np.where(DOM == bi[f'f{f}3'])[0]
    k = idx[(NN[idx] @ n > 0.75) & (np.abs((V[idx] - h) @ d / np.linalg.norm(t - h) - 0.6) < 0.3)]; return k, n


@functools.lru_cache(None)
def pinch(w):
    """Thumb and forefinger pads facing each other, w apart. Returns joint rotations and the point between the pads (hand frame)."""
    (ki, ni), (kt, nt) = pad_of(2), pad_of(1)
    def rots(x): return {(2, 1): Rot.from_rotvec(AX['f21'] * -x[0]), (2, 2): Rot.from_rotvec(AX['f22'] * -x[1]), (2, 3): Rot.from_rotvec(AX['f23'] * -x[2]), (1, 1): Rot.from_euler('xyz', x[3:6]), (1, 2): Rot.from_rotvec(AX['f12'] * THS * x[6]), (1, 3): Rot.from_rotvec(AX['f13'] * THS * x[7])}
    lo, hi = np.array([0.1, 0.15, 0.05, -0.9, -0.9, -0.9, 0.0, 0.0]), np.array([1.1, 1.2, 0.6, 0.9, 0.9, 0.9, 0.7, 0.8]); mid = np.array([0.6, 0.6, 0.25, 0, 0, 0, 0.25, 0.3])
    def look(x):
        r = rots(x); M = fk(r); a, b = skin(M, ki).mean(0), skin(M, kt).mean(0); face = lambda f, n: (r[(f, 1)] * r[(f, 2)] * r[(f, 3)]).apply(n); return r, a, b, face(2, ni), face(1, nt)
    def cost(x):
        r, a, b, na, nb = look(x); d = b - a; return 4e5 * ((d - na * w) @ (d - na * w)) + 6 * (1 + na @ nb) + 0.6 * ((x - mid) ** 2).sum() + 200 * (np.maximum(0, lo - x) ** 2 + np.maximum(0, x - hi) ** 2).sum()
    best = min((minimize(cost, x0, method='Powell', options=dict(maxiter=60)) for x0 in (mid, mid + [0.2, 0.2, 0, 0.3, 0.3, 0.3, 0, 0], mid + [0.2, 0.2, 0, -0.3, -0.3, -0.3, 0, 0], mid + [0, 0, 0, 0.3, -0.3, 0.3, 0.1, 0.1])), key=lambda r: r.fun)
    r, a, b, na, nb = look(best.x); print('    pinch', w, 'gap', round(1000 * float(np.linalg.norm(b - a)), 1), 'facing', round(float(na @ nb), 2), best.x.round(2).tolist()); return r, (a + b) / 2


def solve(g, spec):
    grip = pinch(spec['pinch']) if 'pinch' in spec else None
    if grip: spec = dict(spec, anchor=grip[1])
    F, N = unit(spec['fingers']), np.array(spec['palm'], float); N = unit(N - F * (N @ F)); X = np.cross(N, F); R = Rot.from_matrix(np.stack([X, -N, -F], 1))   # columns: images of hand x, y, z
    a = np.array(spec.get('anchor', [0.004, -0.024, -0.078])); at = np.array(spec['at'], float); world = lambda p, o: R.apply(p - a) + at + o
    pv = V[PALM[::3]]; s = -0.05 if spec.get('push', True) else 0.0                      # slide the palm along its normal until it touches
    while spec.get('push', True) and s < 0.05:
        if np.sort(g.sd(world(pv, N * s)))[len(pv) // 40] < -spec.get('sink', 0.0015): break
        s += 0.001
    o = N * (s - 0.0005 if spec.get('push', True) else 0); rots = {}
    ab = spec.get('spread', {}); start = spec.get('start', {}); cap = spec.get('cap', {})
    def R0(f, th):
        r = {}
        for j in (1, 2, 3):
            ang = THS * th[j - 1] if f == 1 else -th[j - 1]; q = Rot.from_rotvec(AX[f'f{f}{j}'] * ang)
            if j == 1 and f in ab: q = Rot.from_euler('y', ab[f]) * q
            if j == 1 and f == 1 and 'thumb' in spec: q = Rot.from_euler('xyz', spec['thumb']) * Rot.from_rotvec(AX['f11'] * ang)
            r[(f, j)] = q
        return r
    rep = {}
    if grip: rots.update(grip[0])
    for f in (3, 4, 5) if grip else (1, 2, 3, 4, 5):
        if f == 2 and 'trigger' in spec:
            tgt = np.array(spec['trigger'], float); pad = np.where(DOM == bi['f23'])[0]; pp = V[pad]; mid = H['f23'] * 0.45 + T_['f23'] * 0.55; k = pad[np.argsort(np.linalg.norm(pp - (mid + np.array([0, -0.008, 0.003])), axis=1))[:8]]; vis = np.concatenate([VI[(2, j)][::9] for j in (1, 2, 3)])
            def cost(x):
                r = {(2, 1): Rot.from_euler('y', x[3]) * Rot.from_rotvec(AX['f21'] * -x[0]), (2, 2): Rot.from_rotvec(AX['f22'] * -x[1]), (2, 3): Rot.from_rotvec(AX['f23'] * -x[2])}; M = fk(r); e = world(skin(M, k), o).mean(0) - tgt; pen = np.minimum(g.sd(world(skin(M, vis), o)) + 0.0004, 0)
                return 3e5 * (e @ e) + 6e4 * (pen ** 2).mean() * 10 + 0.05 * (x[0] ** 2 + x[3] ** 2 * 4) + 0.1 * max(0, -x[1] - 0.2) + 0.1 * max(0, -x[2] - 0.1) + 5 * max(0, x[1] - 1.5) + 5 * max(0, -x[1] - 0.45) + 5 * max(0, x[2] - 0.9) + 5 * max(0, -x[2] - 0.4) + 5 * max(0, abs(x[3]) - 0.35)
            best = min((minimize(cost, x0, method='Nelder-Mead', options=dict(maxiter=170)) for x0 in ([0.2, 0.3, 0.1, 0], [0.6, 0.0, 0.0, 0.1])), key=lambda r: r.fun); x = best.x
            rots.update({(2, 1): Rot.from_euler('y', x[3]) * Rot.from_rotvec(AX['f21'] * -x[0]), (2, 2): Rot.from_rotvec(AX['f22'] * -x[1]), (2, 3): Rot.from_rotvec(AX['f23'] * -x[2])}); rep['trigger mm'] = round(1000 * float(np.linalg.norm(world(skin(fk(rots), k), o).mean(0) - tgt)), 1); continue
        th = np.array(start.get(f, [-0.25, -0.35, -0.2] if f > 1 else [-0.3, -0.2, -0.1]), float); lim = np.array(cap.get(f, [1.25, 1.5, 1.0] if f > 1 else [0.7, 0.8, 1.0])); free = [True] * 3; hit = [False] * 3; rate = np.array(spec.get('rate', [1.0, 1.05, 0.7])) * 0.03
        for _ in range(90):
            if not any(free): break
            nx = np.where(free, np.minimum(th + rate, lim), th); M = fk({**rots, **R0(f, nx)}); c = [np.sort(g.sd(world(skin(M, VI[(f, j)][::4]), o)))[1] < -0.0006 for j in (1, 2, 3)]
            if not any(c[j] and (free[: j + 1].count(True)) for j in range(3)): th = nx; free = [a_ and t < l - 1e-6 for a_, t, l in zip(free, nx, lim)]; continue
            for j in range(3):
                if c[j]:
                    hit[j] = True
                    for q in range(j + 1): free[q] = False
        rots.update(R0(f, th)); M = fk(rots); m = np.concatenate([VI[(f, j)] for j in (2, 3)]); sd = g.sd(world(skin(M, m), o)); rep[f] = f'{th.round(2).tolist()} gap {1000 * sd.min():.1f}'
    print('   ', rep)
    return R, world(np.zeros(3), o), rots


def out(R, p, rots, mirror):
    m = np.array([1, -1, -1, 1]) if mirror else np.ones(4); r5 = lambda a: [round(float(x), 5) for x in a]
    return dict(p=r5(p * np.array([-1 if mirror else 1, 1, 1])), q=r5(R.as_quat() * m), f=[r5(rots.get(k, Rot.identity()).as_quat() * m) for k in FJ])


if __name__ == '__main__':
    res = json.load(open(DST)) if os.path.exists(DST) else {}
    for key in sys.argv[1:] or GRASPS:
        res.setdefault(key, {})
        for name, spec in GRASPS[key].items():
            left = name[0] == 'L'
            if 'angles' in spec:
                r = {(f, j): Rot.from_rotvec(AX[f'f{f}{j}'] * (THS if f == 1 else -1) * spec['angles'][f - 1][j - 1]) for f, j in FJ}; res[key][name] = out(Rot.identity(), np.zeros(3), r, left); continue
            mir = np.array([-1, 1, 1.0]); s = dict(spec)
            if left:
                for k in ('fingers', 'palm', 'at', 'trigger'):
                    if k in s: s[k] = (np.array(s[k], float) * mir).tolist()
            print(key, name); sol = solve(Gun(key, s.get('groups'), left, s.get('skip', ('guard', 'trigger') if name in ('R', 'Rads') else ()), posed if s.get('plus') else None), s); res[key][name] = out(*sol, left)
            if name == 'R': posed = sol[0].apply(skin(fk(sol[2]), np.arange(len(V)))) + sol[1]
        json.dump(res, open(DST, 'w'), separators=(',', ':'))
