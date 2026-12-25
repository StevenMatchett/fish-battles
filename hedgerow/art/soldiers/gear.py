"""The militia kit, modelled round the draped clothes. Each part: name, V, F, kind (material id), bone rule, tint 0..1."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, mh, rig, bl, cloth
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
OUT = os.environ.get('SOL_OUT', '/tmp/sol'); BELT = cloth.BELT
WOOL, TROUSER, CANVAS, LEATHER, BOOT, METAL, SCARF, FELT, SOLE = range(9)

def quads(z): return [[int(i) for i in f if i >= 0] for f in z]
def grid(rings, closed=True, cap=False):
    """rings: list of (n,3) arrays -> verts, faces."""
    n = len(rings[0]); V = np.concatenate(rings); F = []
    for r in range(len(rings) - 1):
        for i in range(n if closed else n - 1):
            j = (i + 1) % n; F.append([r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i])
    if cap:
        F.append(list(range(n))[::-1]); F.append([(len(rings) - 1) * n + i for i in range(n)])
    return V, F
def face_out(V, F):
    """Open tubes fool recalc_face_normals: decide by whether the faces point away from the middle."""
    V = np.asarray(V); c = V.mean(0); s = 0
    for f in F:
        for i in range(1, len(f) - 1): a, b, d = V[f[0]], V[f[i]], V[f[i + 1]]; s += np.cross(b - a, d - a) @ ((a + b + d) / 3 - c)
    return F if s > 0 else [f[::-1] for f in F]
def outward(V, F):
    b = cloth.bm_of(V, F); bmesh.ops.recalc_face_normals(b, faces=b.faces[:]); P, F, _ = cloth.out(b); b.free(); return P, face_out(P, F)
def flip(F): return [f[::-1] for f in F]

def box(w, h, d, r=.006, bulge=0., taper=0., seg=2, cuts=0):
    """Soft box centred on 0: x width, y height, z depth (front is -z)."""
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); bmesh.ops.scale(b, vec=(w, d, h), verts=b.verts)
    if cuts: bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=cuts, use_grid_fill=True)
    P = np.array([v.co[:] for v in b.verts]); q = P / [w / 2, d / 2, h / 2]
    puff = bulge * (1 - q[:, 0] ** 2 * .8) * (1 - q[:, 2] ** 2 * .8)
    P[:, 1] += np.sign(q[:, 1]) * (np.abs(q[:, 1]) > .9) * puff; P[:, 0] *= 1 + taper * q[:, 2]
    for v, p in zip(b.verts, P): v.co = p
    if r: 
        sharp = [e for e in b.edges if len(e.link_faces) == 2 and e.calc_face_angle() > .8]
        bmesh.ops.bevel(b, geom=sharp, offset=r, segments=seg, profile=.5, affect='EDGES')
    V, F, _ = cloth.out(b); b.free(); return V, F

def rot(V, pitch=0, yaw=0, roll=0):
    from scipy.spatial.transform import Rotation as R
    return R.from_euler('YXZ', [yaw, pitch, roll]).apply(V)

class Surface:
    def __init__(s, V, F):
        s.t = BVHTree.FromPolygons([Vector(v) for v in V], F); s.V = V
    def ray(s, o, d):
        d = np.asarray(d, float); d /= np.linalg.norm(d); h = s.t.ray_cast(Vector(o), Vector(d)); return None if h[0] is None else (np.array(h[0]), np.array(h[1]))
    def near(s, p): h = s.t.find_nearest(Vector(p)); return np.array(h[0]), np.array(h[1])

def strap(pts, nrm, w, t=.003):
    """Flat band along pts with outward normals, w wide."""
    pts, nrm = np.array(pts), np.array(nrm); T = np.gradient(pts, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    S = np.cross(T, nrm); S /= np.linalg.norm(S, axis=1)[:, None]; N = np.cross(S, T); N *= np.sign((N * nrm).sum(1))[:, None]
    prof = [(-.5, 0), (-.5, .7), (-.44, 1), (.44, 1), (.5, .7), (.5, 0)]
    return outward(*grid(np.array([pts + S * w * a + N * t * b for a, b in prof]).transpose(1, 0, 2), closed=True, cap=True))
def smooth(p, n=3):
    p = np.array(p, float)
    for _ in range(n): p[1:-1] = (p[:-2] + 2 * p[1:-1] + p[2:]) / 4
    return p

def build():
    parts = []
    def add(name, V, F, kind, bind, tint=0.): parts.append(dict(name=name, V=np.asarray(V, float), F=[list(map(int, f)) for f in F], kind=kind, bind=bind, tint=tint))
    d = mh.data(); _, V, eye, raw, dz = rig.bones()
    tz, rz = (np.load(f'{OUT}/{g}.npz') for g in ('tunic', 'trousers'))
    # ---- low cages of the simulated clothes: the drape itself, slightly relaxed
    for nm, z, kind in (('tunic', tz, WOOL), ('trousers', rz, TROUSER)):
        n = int(z['n']); add(nm, z['hi'][:n], quads(z['low_f']), kind, 'near', 1 if nm == 'tunic' else .55)
        parts[-1]['rest'] = z['rest']
    tun = Surface(tz['hi'], quads(tz['hi_f'])); n = int(tz['n'])
    for p in parts: p['F'] = face_out(p['V'], p['F'])
    # hem and cuffs turn inwards so no edge is paper thin
    P, F = parts[0]['V'], parts[0]['F']
    from collections import Counter
    ec = Counter(tuple(sorted((f[i], f[(i + 1) % len(f)]))) for f in F for i in range(len(f)))
    bd = [e for e, c in ec.items() if c == 1]; bv = np.unique(bd); m = {int(v): len(P) + i for i, v in enumerate(bv)}
    ctr = np.where(np.abs(P[bv, 0])[:, None] > .4, np.sign(P[bv, 0])[:, None] * [.45, 0, 0] + [0, 1.12, -.1], np.stack([0 * bv, P[bv, 1] + .02, 0 * bv + .05], 1))
    inn = P[bv] + (ctr - P[bv]) / np.linalg.norm(ctr - P[bv], axis=1)[:, None] * .016
    F2 = []
    dirs = {(f[i], f[(i + 1) % len(f)]) for f in F for i in range(len(f))}
    for a, b in bd:
        if (a, b) not in dirs: a, b = b, a
        F2.append([b, a, m[a], m[b]])
    parts[0]['V'] = np.concatenate([P, inn]); parts[0]['F'] = F + F2; parts[0]['rest'] = np.concatenate([parts[0]['rest'], parts[0]['rest'][bv]])

    # ---- boots and gaiters from the smooth foot of the helper mesh
    TV, TF, _ = cloth.sub(V, d['F'], d['G'] == 'helper-tights')
    b = cloth.bm_of(TV, TF); cloth.cut(b, .19, False); FV, FF, FN = cloth.out(b); b.free()
    J = {n_: np.array(h) for n_, _, h, _ in rig.bones()[0]}
    for s, sg in (('L', -1), ('R', 1)):
        keep = [np.mean(FV[f, 0]) * sg > 0 for f in FF]; u = np.unique(np.concatenate([f for f, k in zip(FF, keep) if k])); mp = {int(v): i for i, v in enumerate(u)}
        P, N = FV[u].copy(), FN[u]; F = [[mp[int(i)] for i in f] for f, k in zip(FF, keep) if k]
        ax = J[f'toe.{s}'] - J[f'foot.{s}']; ax[1] = 0; ax /= np.linalg.norm(ax); sd = np.array([-ax[2], 0, ax[0]]); o = J[f'foot.{s}']
        lon = (P - o) @ ax; lat = (P - o) @ sd
        low = cloth.smoothstep(.1, .05, P[:, 1])
        P = P + N * (.007 + .004 * low)[:, None]
        toe = cloth.smoothstep(.11, .2, lon) # round, roomy toe cap
        P[:, 1] += toe * .012 * cloth.smoothstep(.045, .06, P[:, 1]); P += ax * (toe * .006)[:, None]
        P[:, 1] = np.maximum(P[:, 1], .031)
        F = outward(P, F)[1]
        add(f'boot.{s}', P, F, BOOT, 'near')
        lon = (P - o) @ ax; lat = (P - o) @ sd; sel = P[:, 1] < .065
        # sole: outline of the boot, heel block, arch
        ts = np.linspace(0, 2 * np.pi, 29)[:-1]; pts2 = np.stack([lon[sel], lat[sel]], 1); c0 = np.array([(lon[sel].max() + lon[sel].min()) / 2, np.median(lat[sel])]); L_ = (lon[sel].max() - lon[sel].min()) / 2
        rim = []
        for t in ts:
            x = c0[0] + np.cos(t) * (L_ + .003); near = np.abs(lon - x) < .02; near &= sel
            ya, yb = (lat[near].min(), lat[near].max()) if near.any() else (c0[1], c0[1])
            k = np.sqrt(max(0, 1 - np.abs(np.cos(t)) ** 5)); mid = (ya + yb) / 2; rim.append([x, mid + (np.sign(np.sin(t)) * k) * ((yb - ya) / 2 + .003)])
        rim = np.array(rim); rim[1:-1] = (rim[:-2] + 2 * rim[1:-1] + rim[2:]) / 4
        W3 = lambda r, y: o * [1, 0, 1] + r[:, :1] * ax + r[:, 1:] * sd + np.stack([0 * r[:, 0], y, 0 * r[:, 0]], 1)
        arch = cloth.smoothstep(-.012, -.004, rim[:, 0]) * cloth.smoothstep(.075, .05, rim[:, 0]); tip = cloth.smoothstep(.13, .2, rim[:, 0])
        bot = .0 + arch * .009 + tip * .008
        cen = rim.mean(0); shr = lambda k: cen + (rim - cen) * k
        rings = [W3(shr(.93), np.full(28, .036)), W3(rim, np.full(28, .034)), W3(rim, np.full(28, .024)), W3(shr(.985), np.maximum(bot, .004)), W3(shr(.95), bot)]
        SV, SF = grid(rings, cap=True); add(f'sole.{s}', *outward(SV, SF), SOLE, f'foot.{s}')
        # gaiter: canvas tube over the shin, flared over the boot
        rings = []; b2 = cloth.bm_of(TV, TF); cloth.cut(b2, .05, True); cloth.cut(b2, .45, False); GV, _, _ = cloth.out(b2); b2.free(); GV = GV[GV[:, 0] * sg > 0]
        kt = cKDTree(GV); hz = rz['hi']; hz = hz[(hz[:, 0] * sg > 0) & (hz[:, 1] < .42)]
        ys = [.355, .345, .30, .25, .2, .155, .125, .108, .1]; A = np.linspace(0, 2 * np.pi, 25)[:-1]
        for i, y in enumerate(ys):
            q = GV[np.abs(GV[:, 1] - y) < .016]; cc = np.array([(q[:, 0].max() + q[:, 0].min()) / 2, (q[:, 2].max() + q[:, 2].min()) / 2]) if y > .15 else None
            if cc is None: cc = np.array([J[f'foot.{s}'][0], J[f'foot.{s}'][2] - .012])
            an = np.arctan2(q[:, 1 + 1] - cc[1], q[:, 0] - cc[0]); ra = np.hypot(q[:, 2] - cc[1], q[:, 0] - cc[0]); rr = []
            for a_ in A:
                nr = np.abs(np.angle(np.exp(1j * (an - a_)))) < .3; rr.append(ra[nr].max() if nr.any() else .05)
            rr = np.array(rr); rr = np.minimum(rr, .085 if y > .15 else .098); rr = (np.roll(rr, 1) + 2 * rr + np.roll(rr, -1)) / 4 + [.004, .013, .013, .012, .011, .012, .014, .016, .008][i]
            rings.append(np.stack([cc[0] + np.cos(A) * rr, np.full(24, y), cc[1] + np.sin(A) * rr], 1))
        add(f'gaiter.{s}', *outward(*grid(rings)), CANVAS, 'near')

    # ---- belt
    ring = []
    for a_ in np.linspace(0, 2 * np.pi, 49)[:-1]:
        dr = np.array([np.cos(a_), 0, np.sin(a_)]); best = 0
        for y in (BELT - .022, BELT, BELT + .022):
            h = tun.ray(np.array([0, y, .045]) + dr * .255, -dr); best = max(best, np.dot(h[0] - [0, y, .045], dr) if h else .13)
        ring.append(best)
    ring = np.array(ring)
    for _ in range(6): ring = np.maximum(ring * .5 + .25 * (np.roll(ring, 1) + np.roll(ring, -1)), ring * .93)
    An = np.linspace(0, 2 * np.pi, 49)[:-1]; br = lambda e, y: np.stack([np.cos(An) * (ring + e), np.full(48, y), np.sin(An) * (ring + e) + .045], 1)
    add('belt', *outward(*grid([br(-.012, BELT - .025), br(.003, BELT - .024), br(.0045, BELT - .02), br(.0045, BELT + .02), br(.003, BELT + .024), br(-.012, BELT + .025)])), CANVAS, 'belt')
    def on_belt(a_, y=BELT, e=.004):
        r = np.interp(a_ % (2 * np.pi), np.append(An, 2 * np.pi), np.append(ring, ring[0])) + e; dr = np.array([np.cos(a_), 0, np.sin(a_)]); return np.array([0, y, .045]) + dr * r, np.arctan2(-dr[0], -dr[2])
    FRONT = -np.pi / 2
    def hang(name, geo, a_, y, e, kind, tint=0., pitch=0, bind='belt'):
        p, yaw = on_belt(a_, y, e); add(name, rot(geo[0], pitch, yaw) + p, geo[1], kind, bind, tint)
    # buckle: a plain two-bar frame
    for i, (w, h, x, y) in enumerate(((.052, .008, 0, .023), (.052, .008, 0, -.023), (.008, .054, .026, 0), (.008, .054, -.026, 0), (.006, .046, .004, 0))):
        g = box(w, h, .006, .002, seg=1); g = (g[0] + [x, y, 0], g[1]); hang(f'buckle{i}', g, FRONT, BELT, .007, METAL)
    # pouches: two deep ones each side with buttoned flaps
    for i, a_ in enumerate((-.52, -.93, .52, .93)):
        hang(f'pouch{i}', box(.078, .1, .04, .008, .006, -.04, cuts=1), FRONT + a_, BELT - .018, .024, CANVAS)
        fl = box(.084, .048, .046, .007, .004); hang(f'flap{i}', fl, FRONT + a_, BELT + .012, .026, CANVAS)
        hang(f'stud{i}', box(.011, .011, .006, .003), FRONT + a_, BELT - .002, .052, METAL)
    # canteen (left hip), bread bag (right hip)
    b = bmesh.new(); bmesh.ops.create_uvsphere(b, u_segments=16, v_segments=9, radius=1); bmesh.ops.scale(b, vec=(.068, .036, .085), verts=b.verts); cv = cloth.out(b)[:2]; b.free()
    hang('canteen', cv, np.pi - .55, BELT - .105, .038, CANVAS, .15); hang('cork', box(.026, .03, .026, .007), np.pi - .55, BELT - .012, .038, METAL)
    hang('bag', box(.2, .19, .055, .014, .016, .03, cuts=2), .55, BELT - .115, .034, CANVAS); hang('bagflap', box(.206, .105, .062, .012, .012, cuts=1), .55, BELT - .068, .036, CANVAS)

    # ---- shoulder straps (over the tunic, crossing behind) and pack
    def trace(guide, off=.0035):
        P_, N_ = [], []
        for p, dr in guide:
            h = tun.ray(np.array(p) - np.array(dr) * .5, dr)
            if h: nn = h[1] if np.dot(h[1], dr) < 0 else -h[1]; P_.append(h[0] + nn * off); N_.append(nn)
        P_, N_ = smooth(P_, 4), smooth(N_, 5); N_ /= np.linalg.norm(N_, axis=1)[:, None]; return P_ + N_ * .002, N_
    for s, sg in (('L', -1), ('R', 1)):
        g = [((sg * (.075 + .02 * t), BELT + .03 + t * .3, .05), (0, 0, 1)) for t in np.linspace(0, 1, 9)]
        g += [((sg * (.095 + .004 * np.sin(t)), 1.36, .045), (0, -np.sin(t), np.cos(t))) for t in np.linspace(.15, np.pi - .15, 14)]
        g += [((sg * (.095 - .03 * t), 1.33 - t * .27, .05), (0, 0, -1)) for t in np.linspace(0, 1, 8)]
        add(f'strap.{s}', *strap(*trace(g), .042), CANVAS, 'near')
        q, nn = trace([((sg * .082, 1.13 + t, .05), (0, 0, 1)) for t in np.linspace(0, .04, 4)], .006); add(f'slide.{s}', *strap(q, nn, .05, .004), METAL, 'near')
    back = tun.ray((0, 1.3, .8), (0, 0, -1))[0][2]
    PZ = back + .062
    pk = box(.29, .31, .115, .024, .012, .02, 3, cuts=3); wob = .004 * np.sin(pk[0][:, :1] * 41 + pk[0][:, 1:2] * 23)
    add('pack', pk[0] + wob + [0, 1.285, PZ], pk[1], CANVAS, 'chest'); add('packflap', box(.3, .15, .128, .022, .008, cuts=2)[0] + [0, 1.375, PZ + .002], box(.3, .15, .128, .022, .008, cuts=2)[1], CANVAS, 'chest')
    for x in (-.075, .075):
        add(f'pstrap{x}', box(.024, .3, .008, .002, seg=1)[0] + [x, 1.285, PZ + .072], box(.024, .3, .008, .002, seg=1)[1], LEATHER, 'chest'); add(f'pbuckle{x}', box(.034, .028, .008, .003, seg=1)[0] + [x, 1.235, PZ + .077], box(.034, .028, .008, .003, seg=1)[1], METAL, 'chest')
    # bedroll strapped on top, ends drooping a little
    R_ = []; A = np.linspace(0, 2 * np.pi, 15)[:-1]
    for t, r in zip((-1, -.985, -.93, -.62, -.56, -.5, -.2, .2, .5, .56, .62, .93, .985, 1), (.03, .052, .058, .06, .052, .06, .061, .061, .06, .052, .06, .058, .052, .03)):
        R_.append(np.stack([np.full(14, t * .205), 1.497 - .03 * t * t + np.cos(A) * r, PZ + .006 + np.sin(A) * r], 1))
    add('bedroll', *outward(*grid(R_, cap=True)), SCARF, 'chest', .35)
    for x in (-.115, .115): add(f'rollstrap{x}', *outward(*grid([np.stack([np.full(14, x + o_), 1.488 + np.cos(A) * .0565, PZ + .006 + np.sin(A) * .0565], 1) for o_ in (-.011, .011)])), LEATHER, 'chest')

    # ---- collar: stand and fall, open at the throat
    th = np.linspace(-np.pi / 2 + .16, 1.5 * np.pi - .16, 33); fr = (1 - np.sin(th)) / 2 # 1 at the throat
    def cr(rx, rz, y, dy, cz): return np.stack([np.cos(th) * rx, y - dy * fr, cz + np.sin(th) * rz], 1)
    pt = fr ** 6 # collar points
    fall = cr(.112, .1, 1.478, .058, .036); fall[:, 1] -= .022 * pt; fall[:, 2] -= .012 * pt; fall[:, 0] *= 1 + .12 * pt
    rings = [cr(.084, .078, 1.478, .03, .036), cr(.077, .072, 1.512, .032, .032), cr(.079, .074, 1.52, .033, .032), cr(.085, .08, 1.516, .034, .033), fall, fall * [.985, 1, 1] + [0, .003, .004]]
    add('collar', *grid(rings, closed=False), WOOL, 'neckline', 1); parts[-1]['F'] = outward(parts[-1]['V'], parts[-1]['F'])[1]
    # shoulder tabs
    for s, sg in (('L', -1), ('R', 1)):
        q, nn = trace([((sg * x, 1.7, .043), (0, -1, 0)) for x in np.linspace(.11, .19, 7)], .004); add(f'tab.{s}', *strap(q, nn, .04, .003), WOOL, 'near', 1)

    # ---- scarf: a thick wrap round the neck, with two short tails
    A = np.linspace(0, 2 * np.pi, 45)[:-1]; B_ = np.linspace(0, 2 * np.pi, 13)[:-1]; R_ = []
    for b_ in B_:
        fold = 1 + .13 * np.sin(3 * b_ + 2 * A) + .07 * np.sin(5 * A - 2 * b_ + 1) + .05 * np.sin(9 * A + b_)
        out_ = np.cos(b_) * .021 * fold; up = np.sin(b_) * .031 * fold; f_ = (1 - np.sin(A)) / 2
        rx, rzz = .083 + out_ + .008 * f_, .083 + out_ + .012 * f_
        R_.append(np.stack([np.cos(A) * rx, 1.531 - .034 * f_ + up + .004 * np.sin(2 * A + 1), .026 + np.sin(A) * rzz - .012 * f_], 1))
    add('scarf', *outward(*grid(R_ + [R_[0]])), SCARF, 'neckline', 0.); weld(parts[-1])
    for i, (x, tx, L_) in enumerate(((.012, .035, .15), (-.022, -.05, .11))):
        q, nn = trace([((x + (tx - x) * t, 1.475 - t * L_, .05), (0, 0, 1)) for t in np.linspace(0, 1, 7)], .010 + .004 * i)
        q[0] += [0, .012, -.012]; g = strap(q, nn, .052, .011); g[0][:, 0] += .004 * np.sin(g[0][:, 1] * 60); add(f'tail{i}', *g, SCARF, 'near')

    # ---- hats. Kestrels: soft beret pulled to the right. Foxes: brimmed felt with a dented crown.
    n_ = 36; A = np.linspace(0, 2 * np.pi, n_ + 1)[:-1]; hc = .006
    def band(rx, rz, y, tilt=0., roll=0.): return np.stack([np.cos(A) * rx, y + np.sin(A) * tilt + np.cos(A) * roll, hc + np.sin(A) * rz], 1)
    fz = np.sin(A); fx = np.cos(A)
    rings = [band(.079, .1, 1.70, -.012), band(.083, .105, 1.699, -.012), band(.085, .107, 1.703, -.012), band(.084, .106, 1.716, -.012)]
    for t in np.linspace(.12, 1, 8):
        r = 1.0 + .36 * np.sin(np.pi * min(1, t * 1.05) ** .8) ** 1.1 if t < .55 else 1.36 * np.sqrt(max(.0, 1 - ((t - .55) / .46) ** 2.4))
        drop = .042 * ((1 + fx) / 2) ** 2.2 * t * (1 - .6 * max(0, t - .55) / .45); wr = .0016 * np.sin(3 * A + 5 * t) + .001 * np.sin(5 * A - 4 * t)
        cx = .02 * min(1, t * 1.6); rings.append(np.stack([cx + fx * .085 * r * (1 + wr * 3) , 1.716 + .052 * t ** .7 - drop + wr - .012 * fz * (1 - t), hc + .004 + fz * .106 * r ** .82 * (1 + wr * 3)], 1))
    BV, BF = grid(rings, cap=False); BF.append([(len(rings) - 1) * n_ + i for i in range(n_)]); add('beret', *outward(BV, BF), FELT, 'head', 1)
    add('beretband', *outward(*grid([band(.0835, .1055, 1.694, -.012), band(.0865, .1085, 1.695, -.012), band(.0868, .1088, 1.7055, -.012), band(.085, .107, 1.707, -.012)])), LEATHER, 'head')
    brim = lambda r: .013 * ((r - 1) / .75) ** 2 * (np.abs(fx) ** 2 * 1.9 - .55) - .004 * (r - 1) * (fz < 0) * -fz * 6
    rings = [band(.079, .1, 1.712)]
    for r in (1.0, 1.2, 1.45, 1.68, 1.76): rings.append(np.stack([fx * .086 * r, 1.704 - .006 * (r - 1) + brim(r), hc + fz * .108 * r], 1))
    rings.append(rings[-1] + [0, .0035, 0])
    for r in (1.68, 1.45, 1.2, 1.035): rings.append(np.stack([fx * .086 * r, 1.7085 - .006 * (r - 1) + brim(r), hc + fz * .108 * r], 1))
    for y, r, q in ((1.718, 1.0, 0), (1.742, .985, 0), (1.775, .95, 0), (1.80, .87, 1), (1.812, .72, 1), (1.806, .5, 1), (1.796, .25, 1)):
        pinch = 1 - .16 * q * np.exp(-((A - 1.5 * np.pi) / .7) ** 2) - .05 * q; dent = -.02 * q * np.exp(-(fx * r / .3) ** 2) * (1 - .3 * fz)
        rings.append(np.stack([fx * .086 * r * pinch, y + dent * (r < .9), hc + .004 + fz * .108 * r], 1))
    HV, HF = grid(rings); HF.append([(len(rings) - 1) * n_ + i for i in range(n_)]); add('hat', *outward(HV, HF), FELT, 'head', 1)
    add('hatband', *outward(*grid([band(.0865, .1105, 1.7085), band(.089, .112, 1.711), band(.0885, .1115, 1.729), band(.0855, .1085, 1.7315)])), LEATHER, 'head')
    t = parts[1]; t['F'] = [f for f in t['F'] if t['V'][f, 1].min() < .92] # the rest is under the tunic
    y = t['V'][:, 1]; c = np.stack([np.sign(t['V'][:, 0]) * .09, y, 0 * y + .05], 1); v = c - t['V']; t['V'] = t['V'] + v / np.linalg.norm(v, axis=1)[:, None] * (.018 * cloth.smoothstep(.79, .85, y))[:, None] # room to move under the skirt
    for p in parts:
        if p['name'].startswith(('beret', 'hat')): p['V'] = (p['V'] - [0, 1.69, .006]) * [.935, 1, .96] + [0, 1.69 - (.024 if p['name'][0] == 'b' else .018), .008]
    return parts

def weld(p):
    b = cloth.bm_of(p['V'], p['F']); bmesh.ops.remove_doubles(b, verts=b.verts, dist=1e-5); p['V'], p['F'], _ = cloth.out(b); b.free()
    p['F'] = outward(p['V'], p['F'])[1]

if __name__ == '__main__':
    parts = build(); T = 0
    for p in parts: t = sum(len(f) - 2 for f in p['F']); T += t; print(p['name'], t, end='; ')
    print('\ntris', T)
    d = mh.data(); _, V, *_ = rig.bones(); bl.reset(); bl.stage((1700, 1150), 16)
    C = [(.13, .19, .28), (.2, .17, .13), (.36, .31, .2), (.12, .06, .03), (.045, .025, .016), (.3, .27, .2), (.3, .26, .19), (.1, .14, .2), (.03, .025, .02)]
    M = [bl.mat(str(i), c, .85 if i not in (3, 4, 5) else .45, float(i == 5)) for i, c in enumerate(C)]; sk = bl.mat('s', (.55, .36, .27), .5)
    BF = [f for f, q in zip(d['F'], d['G']) if q == 'body']
    for x, a, hat in ((-.95, 0, 'beret'), (0, 2.5, 'beret'), (.95, .55, 'hat')):
        T = lambda P: rot(P, 0, a) + [x, 0, 0]
        bl.mesh('b', T(V), BF, mat=sk)
        for p in parts:
            if p['name'].startswith(('beret', 'hat')) and not p['name'].startswith(hat): continue
            bl.mesh(p['name'], T(p['V']), p['F'], mat=M[p['kind']])
    bl.shot(f'{OUT}/r/gear.png', [0, .93, 0], [0, 1.25, -5], 32)
