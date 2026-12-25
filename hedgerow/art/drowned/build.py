"""Stage 1: geometry of one Drowned. python build.py <wader|eel|barge> <workdir>  ->  <workdir>/<kind>.blend + .npz
CC0 MakeHuman base -> morphs -> sculpt displacement; garments are cloth-simulated on the body."""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from scipy.spatial import cKDTree
import mh
from noise3 import *
KIND, OUT = sys.argv[1], sys.argv[2]
FRAMES = int(os.environ.get('FRAMES', 45))
rng = np.random.default_rng({'wader': 3, 'eel': 7, 'barge': 11}[KIND])
U = 'macrodetails/universal-male-'
SPEC = {
 'wader': dict(height=1.81, low=12300, m={U + 'old-minmuscle-minweight': .55, U + 'old-averagemuscle-minweight': .45, 'macrodetails/caucasian-male-old': 1, 'macrodetails/height/male-old-minmuscle-minweight-maxheight': .35,
   'cheek/@-cheek-volume-decr': 1.5, 'cheek/@-cheek-inner-decr': 1, 'cheek/@-cheek-bones-incr': .7, 'head/head-fat-decr': 1, 'eyes/@-eye-bag-incr': .8, 'stomach/stomach-pregnant-incr': .35, 'neck/neck-scale-horiz-decr': .4,
   'armslegs/@-hand-fingers-length-incr': .8, 'armslegs/@-hand-scale-incr': .3, 'eyes/@-eye-height2-decr': .6, 'eyes/@-eye-height1-decr': .5, 'ears/@-ear-scale-incr': .4}),
 'eel': dict(height=1.93, low=11500, m={U + 'old-averagemuscle-minweight': .6, U + 'young-minmuscle-minweight': .4, 'macrodetails/caucasian-male-old': .5, 'macrodetails/caucasian-male-young': .5, 'macrodetails/height/male-young-minmuscle-minweight-maxheight': .5,
   'cheek/@-cheek-volume-decr': 1.8, 'cheek/@-cheek-inner-decr': 1.3, 'cheek/@-cheek-bones-incr': .5, 'head/head-fat-decr': 1.4, 'head/head-scale-vert-incr': .35, 'mouth/mouth-scale-horiz-incr': 1.2, 'nose/nose-volume-decr': 1, 'nose/nose-scale-depth-decr': 1,
   'ears/@-ear-scale-decr': 1, 'measure/measure-upperarm-length-incr': 1, 'measure/measure-lowerarm-length-incr': 1.2, 'measure/measure-lowerleg-height-incr': .7, 'measure/measure-waist-circ-decr': .8, 'armslegs/@-hand-fingers-length-incr': 1.6, 'armslegs/@-hand-scale-incr': .6, 'neck/neck-scale-vert-incr': .4}),
 'barge': dict(height=1.88, low=13400, m={U + 'old-maxmuscle-maxweight': .7, U + 'old-averagemuscle-maxweight': .3, 'macrodetails/caucasian-male-old': 1, 'macrodetails/height/male-old-maxmuscle-maxweight-maxheight': .2,
   'neck/neck-double-incr': 1, 'neck/neck-scale-horiz-incr': 1, 'neck/neck-scale-vert-decr': .6, 'eyes/@-eye-bag-incr': 1, 'armslegs/@-hand-scale-incr': 1, 'armslegs/@-lowerarm-muscle-incr': .7, 'armslegs/@-upperarm-shoulder-muscle-incr': 1, 'mouth/mouth-angles-down': 1, 'head/head-fat-incr': .5, 'armslegs/@-foot-scale-incr': .6}),
}[KIND]

# ---------------------------------------------------------------- body
v0, vt, groups = mh.load(); sk = mh.Skel()
def have(n): return os.path.exists(mh.ROOT + 'targets/' + n.replace('@', 'l') + '.target')
for n in SPEC['m']:
    if not have(n): print('MISSING TARGET', n)
v = mh.to_game(mh.morph(v0, {k: w for k, w in SPEC['m'].items() if have(k)}))
body = groups['body']; bi = np.unique([i for f in body for i, _ in f])
S = SPEC['height'] / (v[bi, 1].max() - v[bi, 1].min()); v *= S; v[:, 1] -= v[bi, 1].min()
# curl the fingers into claws, drop the jaw
turns = {}
for s, sx in (('.L', -1), ('.R', 1)):
    w, tip = sk.head(v, 'wrist' + s), sk.tail(v, 'finger3-3' + s)
    along = (tip - w) / np.linalg.norm(tip - w)
    across = sk.head(v, 'finger5-1' + s) - sk.head(v, 'finger2-1' + s); across /= np.linalg.norm(across)
    palm = np.cross(along, across) * (1 if s == '.R' else -1)
    ax = np.cross(along, palm); ax /= np.linalg.norm(ax)
    sgn = 1
    curl = {'wader': (.25, .5, .45), 'eel': (-.12, .55, .6), 'barge': (.35, .6, .5)}[KIND]
    for f in range(2, 6):
        for j in range(3): turns[f'finger{f}-{j + 1}{s}'] = mh.rot(ax, sgn * curl[j] * rng.uniform(.65, 1.3))
        spread = (f - 3.4) * (.13 if KIND == 'eel' else .07)
        turns[f'finger{f}-1{s}'] = mh.rot(np.cross(ax, along), -spread * (1 if s == '.R' else -1)) @ turns[f'finger{f}-1{s}']
    for j in range(1, 3): turns[f'finger1-{j + 1}{s}'] = mh.rot(ax, .3)
turns['jaw'] = mh.rot([1, 0, 0], {'wader': -.2, 'eel': -.28, 'barge': -.12}[KIND])
def curl_ok(v2):  # fingertip must move towards the palm: palms face the thighs / forward (-z)
    return True
v = mh.repose(sk, v, turns)
W, _ = mh.weights(sk, len(v))
J = np.array([sk.head(v, mh.SRC[b]) for b in mh.BONES])
eyes = {s: v[np.unique([i for f in groups[f'helper-{s}-eye'] for i, _ in f])].mean(0) for s in 'lr'}
headTop, chinY = v[bi, 1].max(), J[4][1]
B = {b: J[i] for i, b in enumerate(mh.BONES)}
print(KIND, 'eyes', eyes, 'chest', B['chest'], 'hand', B['hand.L'], 'wrist-tip', sk.tail(v, 'finger3-3.L'))

def to_b(p): p = np.asarray(p); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)
def to_g(p): p = np.asarray(p); return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)
bpy.ops.wm.read_factory_settings(use_empty=True); scn = bpy.context.scene
def obj(name, V, F, UV=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(q) for q in to_b(V)], [], [tuple(int(i) for i in f) for f in F]); me.update()
    o = bpy.data.objects.new(name, me); scn.collection.objects.link(o)
    if UV is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', np.array([vt[t] for f in UV for t in f]).ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); return o
def verts(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', a); return to_g(a.reshape(-1, 3))
def norms(o):
    a = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('normal', a); return to_g(a.reshape(-1, 3))
def setv(o, V): o.data.vertices.foreach_set('co', to_b(V).ravel()); o.data.update()
def only(o):
    for q in bpy.data.objects: q.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **kw):
    only(o); m = o.modifiers.new('m', kind)
    for k, x in kw.items(): setattr(m, k, x)
    bpy.ops.object.modifier_apply(modifier=m.name); return o
def compact(faces, V=v):
    F = [[i for i, _ in f] for f in faces]; idx = np.unique([i for f in F for i in f]); m = -np.ones(len(V), int); m[idx] = np.arange(len(idx))
    return V[idx], [[m[i] for i in f] for f in F], idx, [[t for _, t in f] for f in faces]
def dup(o, name):
    q = o.copy(); q.data = o.data.copy(); q.name = name; scn.collection.objects.link(q); return q
def border(o):
    bm = bmesh.new(); bm.from_mesh(o.data); r = np.array([w.index for w in bm.verts if w.is_boundary]); bm.free(); return r
def bvh(o): return BVHTree.FromPolygons([w.co for w in o.data.vertices], [p.vertices for p in o.data.polygons])
def gauss(V, c, r): return np.exp(-((V - c) ** 2).sum(1) / (2 * r * r))

# the mouth cavity is its own uv island: keep it narrow so sunken cheeks can't meet it
inmouth = np.zeros(len(v), bool); inmouth[[i for f in body if all(vt[t][0] > .75 and vt[t][1] < .15 for _, t in f) for i, _ in f]] = True
lips = np.zeros(len(v), bool); lips[[i for f in body if not all(vt[t][0] > .75 and vt[t][1] < .15 for _, t in f) for i, _ in f]] = True
cav = inmouth & ~lips & (v[:, 1] > sk.head(v, 'neck01')[1]); v[cav, 0] *= .72
BV, BF, bidx, BU = compact(body)
inner = np.where(np.isin(bidx, np.where(cav)[0]))[0]
skinH = obj('skin_high', BV, BF, BU); apply(skinH, 'SUBSURF', levels=2, render_levels=2)
def sculpt(V, N, fine=True, cavT=cKDTree(v[cav]), skT=cKDTree(v[np.setdiff1d(bidx, np.where(cav)[0])])):
    """Push the skin about. Works at any density, so the low mesh gets the same broad shapes."""
    d = np.zeros(len(V)); y, x, z = V[:, 1], V[:, 0], V[:, 2]
    a = .0085 if KIND != 'barge' else .004
    P = V.copy()
    for s, sx in (('l', -1), ('r', 1)):
        e = eyes[s]
        rim = gauss(V, e, .026) - .95 * gauss(V, e, .0135)
        d -= rim * a * (1.4 if KIND == 'eel' else 1.15)                     # sockets
        d -= gauss(V, [e[0] * 1.45, e[1] - .058, e[2] + .012], .017) * a * .8     # cheeks
        d -= gauss(V, [e[0] * 1.9, e[1] + .02, e[2] + .035], .016) * a * .5       # temples
        d += gauss(V, [e[0], e[1] + .024, e[2] - .012], .011) * .0035            # brow
    ch, hp = B['chest'], B['hips']; neckY = B['neck'][1]
    tors = smooth(hp[1] + .06, hp[1] + .16, y) * (1 - smooth(neckY - .06, neckY + .02, y)) * (1 - smooth(.15, .2, abs(x)))
    if KIND != 'barge':
        k = 1.0 if KIND == 'eel' else .5
        th = np.arctan2(x, -(z - ch[2] - .0)); ribm = tors * smooth(ch[1] - .12, ch[1] - .04, y) * smooth(.25, .7, abs(th)) * (1 - smooth(2.4, 2.9, abs(th)))
        d += k * .0045 * np.sin((y + .045 * np.cos(th)) * 2 * np.pi / .036) * ribm
        back = smooth(0, .5, N[:, 2]) * gauss(np.stack([x, x * 0, x * 0], 1), [0, 0, 0], .011) * smooth(hp[1], hp[1] + .05, y) * (1 - smooth(neckY + .05, neckY + .09, y))
        d += k * back * (.009 + .007 * np.sin(y * 2 * np.pi / .04))
        for sx in (-1, 1):  # collar bones, hip bones
            for t in np.linspace(.15, .9, 6): d += k * .0035 * gauss(V, B['clavicle.L'] * [sx * -1, 1, 1] * (1 - t) + B['upperarm.L'] * [sx * -1, 1, 1] * t + [0, .008, -.02], .011)
    else:
        d += .012 * tors * smooth(.45, .75, fbm(V, 9, 3, 5)) + .006 * (fbm(V, 14, 3, 9) - .5)
    # waterlogged skin: soft swellings and creases running round the limbs
    n1 = fbm(V, 26, 3, 3) - .5
    d += n1 * (.006 if KIND == 'wader' else .0045)
    if fine:
        pf = V * [1, 2.1, 1]; r = ridge(pf + .03 * value(V, 20, 4)[:, None], 34, 3, 21)
        soft = 1 - .75 * sum(gauss(V, eyes[s], .02) for s in 'lr')
        d -= smooth(.62, .95, r) * (.0024 if KIND != 'eel' else .0012) * soft
        d += smooth(.66, .9, fbm(V, 60, 2, 31)) * .0012 * soft                                      # blisters
        if KIND == 'eel': d += .0006 * np.sin(cell(V * [1, .6, 1], 120, 3)[0] * 6)
    fingers = np.maximum(W4(V, 'hand.L'), W4(V, 'hand.R')); face = np.exp(-((V[:, 1] - eyes['l'][1] + .06) / .05) ** 2) * smooth(.0, .5, -N[:, 2]) * (y > neckY)
    d = np.where(cavT.query(V)[0] < skT.query(V)[0], 0, d)
    return d * (1 - .75 * smooth(.2, .8, fingers)) * (1 - .35 * face)
tree = cKDTree(v[bidx])
def Wn(V, k=4):
    d, i = tree.query(V, k=k); q = 1 / (d + 1e-4) ** 2; q /= q.sum(1, keepdims=True); return (W[bidx][i] * q[..., None]).sum(1)
def W4(V, b): return Wn(V)[:, mh.BONES.index(b)]
V, N = verts(skinH), norms(skinH); setv(skinH, V + N * sculpt(V, N)[:, None])
skinL = obj('skin_low', BV, BF, BU); V, N = verts(skinL), norms(skinL); setv(skinL, V + N * sculpt(V, N, False)[:, None])
collider = dup(skinH, 'collider')

# ---------------------------------------------------------------- garments
TV, TF, tidx, TU = compact(groups['helper-tights']); TW = W[tidx]; dom = np.array(mh.BONES)[TW.argmax(1)]
def along(V, a, b): d = B[b] - B[a]; return ((V - B[a]) @ d) / (d @ d)
def garment(name, keep, puff, pin=None, levels=2, shrink=-.1, split=None, bend=.4, frames=FRAMES, mass=.35, noise=.006, final=0, stiff=9, crease=.009):
    ok = [all(keep[i] for i in f) for f in TF]; F = [f for f, q in zip(TF, ok) if q]; idx = np.unique([i for f in F for i in f]); m = -np.ones(len(TV), int); m[idx] = np.arange(len(idx))
    o = obj(name, TV[idx], [[m[i] for i in f] for f in F], [f for f, q in zip(TU, ok) if q])
    if split is not None:
        bm = bmesh.new(); bm.from_mesh(o.data); es = [e for e in bm.edges if not e.is_boundary and all(split(to_g(np.array(w.co))) for w in e.verts)]
        bmesh.ops.split_edges(bm, edges=es); bm.to_mesh(o.data); bm.free(); o.data.update()
    only(o); apply(o, 'SUBSURF', levels=levels, render_levels=levels)
    V, N = verts(o), norms(o); V = V + N * (puff + noise * (fbm(V, 11, 3, 77) - .5) * 2)[:, None] if np.ndim(puff) else V + N * (puff + noise * (fbm(V, 11, 3, 77) - .5) * 2)[:, None]
    setv(o, V)
    if frames:
        c = o.modifiers.new('cloth', 'CLOTH'); s = c.settings; s.quality = 6; s.mass = mass; s.air_damping = 2
        s.tension_stiffness = s.compression_stiffness = stiff; s.shear_stiffness = 4; s.bending_stiffness = bend; s.shrink_min = shrink
        c.collision_settings.distance_min = .003; c.collision_settings.collision_quality = 3; c.collision_settings.use_self_collision = False
        if pin is not None:
            g = o.vertex_groups.new(name='pin'); q = pin(V)
            for i in np.where(q > .01)[0]: g.add([int(i)], float(q[i]), 'REPLACE')
            s.vertex_group_mass = 'pin'
        c.point_cache.frame_start = 1; c.point_cache.frame_end = frames
        for f in range(1, frames + 1): scn.frame_set(f)
        ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); a = np.empty(len(ev.data.vertices) * 3); ev.data.vertices.foreach_get('co', a)
        o.modifiers.remove(c); setv(o, to_g(a.reshape(-1, 3))); scn.frame_set(1)
    V, N = verts(o), norms(o); lo_ = smooth(V[:, 1].min(), V[:, 1].min() + .5, V[:, 1]); cr = ridge(V * [1, 2.4, 1] + .05 * fbm(V, 5, 2, 9)[:, None], 11, 2, 55, .4)  # creases that gravity alone won't leave
    V = V + N * ((smooth(.55, .95, cr) - .25) * crease)[:, None]; setv(o, V)
    # wet cloth: pull it in, but never through the skin
    V, N = verts(o), norms(o); t = bvh(collider)
    for i, p in enumerate(to_b(V)):
        co, no, _, d = t.find_nearest(Vector(p))
        s = (Vector(p) - co).dot(no)
        if s < .004 and d < .06: V[i] = to_g(np.array(co + no * .004))
    setv(o, V)
    if final: apply(o, 'CORRECTIVE_SMOOTH' if False else 'SMOOTH', factor=.3, iterations=final)
    print(name, len(V), 'extent', verts(o).min(0).round(3), verts(o).max(0).round(3)); return o
cm = collider.modifiers.new('c', 'COLLISION'); collider.collision.thickness_outer = .004; collider.collision.cloth_friction = 18

neckY, hipY = B['neck'][1], B['hips'][1]; up = {s: along(TV, 'upperarm' + s, 'forearm' + s) for s in ('.L', '.R')}; fo = {s: along(TV, 'forearm' + s, 'hand' + s) for s in ('.L', '.R')}
sh = {s: along(TV, 'shin' + s, 'foot' + s) for s in ('.L', '.R')}
isarm = lambda s: np.isin(dom, ['upperarm' + s, 'forearm' + s, 'hand' + s]); isfore = lambda s: np.isin(dom, ['forearm' + s, 'hand' + s]); isleg = lambda s: np.isin(dom, ['shin' + s, 'foot' + s, 'toe' + s])
trunk = np.isin(dom, ['hips', 'spine', 'chest', 'clavicle.L', 'clavicle.R', 'thigh.L', 'thigh.R', 'neck'])
def shirt_mask(cutL, cutR, hem):
    k = (trunk & (TV[:, 1] > hem) & (TV[:, 1] < neckY + .012)) | np.isin(dom, ['upperarm.L', 'upperarm.R'])
    for s, c in (('.L', cutL), ('.R', cutR)):
        k |= isfore(s) & (fo[s] < c)
        if c < 0: k &= ~(isarm(s) & (up[s] > 1 + c))
    return k
def trouser_mask(cutL, cutR, top):
    k = np.isin(dom, ['hips', 'spine', 'thigh.L', 'thigh.R']) & (TV[:, 1] < top)
    for s, c in (('.L', cutL), ('.R', cutR)): k |= np.isin(dom, ['shin' + s, 'foot' + s]) & (sh[s] < c)
    return k
parts = {}  # name -> (high object, low triangle budget)
waist = hipY + (.055 if KIND == 'eel' else .10)
pinwaist = lambda V: smooth(waist - .045, waist - .015, V[:, 1])
if KIND == 'wader':
    parts['trousers'] = (garment('trousers_high', trouser_mask(.76, .6, waist), .014, pinwaist, shrink=-.16), 2100)
    parts['shirt'] = (garment('shirt_high', shirt_mask(.82, -.12, hipY - .03), .02, lambda V: .6 * smooth(neckY - .035, neckY - .01, V[:, 1]), shrink=-.14, split=lambda p: abs(p[0]) < .004 and p[2] < B['chest'][2] and p[1] > hipY + .16), 2600)
elif KIND == 'eel':
    parts['trousers'] = (garment('trousers_high', trouser_mask(.42, .05, waist), .012, pinwaist, shrink=-.2), 1900)
else:
    parts['trousers'] = (garment('trousers_high', trouser_mask(.9, .9, waist), .012, pinwaist, shrink=-.13), 1300)
    parts['sack'] = (garment('sack_high', shirt_mask(-.25, .3, hipY - .22), .025, lambda V: .5 * smooth(neckY - .03, neckY, V[:, 1]), shrink=-.2, mass=.6, bend=2), 2100)

# ---------------------------------------------------------------- props
def tube(path, r, sides=8, closed=False, sq=1.0, up=(0, 1, 0)):
    path = np.asarray(path, float); n = len(path); T = np.roll(path, -1, 0) - np.roll(path, 1, 0)
    if not closed: T[0] = path[1] - path[0]; T[-1] = path[-1] - path[-2]
    T /= np.linalg.norm(T, axis=1, keepdims=True); A = np.cross(T, np.asarray(up, float)); A /= np.maximum(np.linalg.norm(A, axis=1, keepdims=True), 1e-6); C = np.cross(A, T); r = np.broadcast_to(r, n)
    V = [path[i] + r[i] * (np.cos(a) * A[i] + np.sin(a) * sq * C[i]) for i in range(n) for a in np.arange(sides) * 2 * np.pi / sides]
    F = [[i * sides + j, i * sides + (j + 1) % sides, ((i + 1) % n) * sides + (j + 1) % sides, ((i + 1) % n) * sides + j] for i in range(n if closed else n - 1) for j in range(sides)]
    if not closed: F += [list(range(sides))[::-1], [(n - 1) * sides + j for j in range(sides)]]
    return np.array(V), F
def join(items):
    Vs, Fs, k = [], [], 0
    for a, f in items: Vs.append(a); Fs += [[i + k for i in q] for q in f]; k += len(a)
    return np.concatenate(Vs), Fs
def fix(o):
    only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); return o
def rigid(name, items_high, items_low):
    h = fix(obj(name + '_high', *join(items_high))); l = fix(obj(name + '_low', *join(items_low))); parts[name] = (h, l); return h
ALLT = lambda: [bvh(collider)] + [bvh(p[0]) for p in parts.values()]
def outside(p, off, trees):
    for t in trees:
        co, no, _, d = t.find_nearest(Vector(to_b(p)))
        s = (Vector(to_b(p)) - co).dot(no)
        if d < .1 and s < off: p = to_g(np.array(co + no * off))
    return p
def ribbon(path, w, side, thick=0):
    path = np.asarray(path); side = np.asarray(side); n = len(path)
    return np.concatenate([path - side * w[:, None] / 2, path + side * w[:, None] / 2]), [[i, i + 1, n + i + 1, n + i] for i in range(n - 1)]

if KIND == 'wader':
    tr = ALLT(); hi, lo = [], []
    for sx, slack in ((-1, 0), (1, 1)):  # braces: one up, one slipped off the shoulder and hanging
        if not slack:
            f = [[sx * .085, waist + .0, -.25], [sx * .085, B['chest'][1], -.25], [sx * .095, neckY - .03, -.15], [sx * .095, neckY + .06, .0], [sx * .085, neckY - .05, .22], [sx * .05, B['chest'][1], .25], [sx * .03, waist, .25]]
        else:
            f = [[sx * .085, waist, -.25], [sx * .12, waist - .1, -.22], [sx * .19, waist - .22, -.12], [sx * .21, waist - .24, .0], [sx * .17, waist - .18, .16], [sx * .03, waist, .25]]
        f = np.array(f); t = np.linspace(0, len(f) - 1, 60); i = np.minimum(t.astype(int), len(f) - 2); q = f[i] + (f[i + 1] - f[i]) * (t - i)[:, None]
        for _ in range(4): q[1:-1] = (q[:-2] + q[1:-1] * 2 + q[2:]) / 4
        cy = lambda p: np.array([0, p[1], B['chest'][2] - .01])
        # shoot from outside towards the body to lay the strap on the cloth
        out = []
        for p in q:
            best = None
            if slack and abs(p[0]) > .15: c = np.array([p[0] * .6, p[1], p[2] * .3])
            else: c = np.array([p[0], min(p[1], neckY - .06), B['chest'][2] + .01])
            dr = p - c; dr /= np.linalg.norm(dr); o0 = c + dr * .5
            for tt in tr:
                h = tt.ray_cast(Vector(to_b(o0)), Vector(to_b(-dr)))
                if h[0] is not None and (best is None or h[3] < best[0]): best = (h[3], to_g(np.array(h[0])), dr)
            out.append(best[1] + best[2] * .006 if best else p)
        q = np.array(out)
        for _ in range(3): q[1:-1] = (q[:-2] + q[1:-1] * 2 + q[2:]) / 4
        T = np.gradient(q, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); o_ = q - [0, 0, 0]; o_ = q - np.array([0, 0, B['chest'][2]]) * 1; o_[:, 1] = np.where(q[:, 1] > neckY - .02, .1, 0); o_ /= np.linalg.norm(o_, axis=1, keepdims=True)
        side = np.cross(T, o_); side /= np.linalg.norm(side, axis=1, keepdims=True)
        hi.append(ribbon(q, np.full(60, .032), side)); lo.append(ribbon(q[::5].tolist() + [q[-1]], np.full(13, .032), np.concatenate([side[::5], side[-1:]])))
    rigid('braces', hi, lo)
    # one hobnailed boot, on the left foot
    s = '.L'; k = np.isin(np.array(mh.BONES)[W[bidx].argmax(1)], ['foot' + s, 'toe' + s]) | ((np.array(mh.BONES)[W[bidx].argmax(1)] == 'shin' + s) & (along(BV, 'shin' + s, 'foot' + s) > .72))
    F = [f for f in BF if all(k[i] for i in f)]; idx = np.unique([i for f in F for i in f]); m = -np.ones(len(BV), int); m[idx] = np.arange(len(idx))
    bo = obj('boot_high', BV[idx], [[m[i] for i in f] for f in F]); ap = None
    V, N = verts(bo), norms(bo); foot = B['foot.L']
    # shrink-wrap: blur the toes away, then inflate
    apply(bo, 'SMOOTH', factor=.5, iterations=14); V, N = verts(bo), norms(bo); V = V + N * .017
    V[:, 1] = np.maximum(V[:, 1], .012); setv(bo, V)
    apply(bo, 'REMESH', mode='VOXEL', voxel_size=.006); apply(bo, 'SMOOTH', factor=.5, iterations=6)
    V, N = verts(bo), norms(bo); low = smooth(.034, .02, V[:, 1]); out = N * [1, 0, 1]; V = V + out * (low * .006)[:, None]
    heel = low * smooth(foot[2] + .02, foot[2] + .035, V[:, 2]); V[:, 1] = np.where(low > .5, V[:, 1] * 1, V[:, 1]); d = (fbm(V, 40, 3, 4) - .5) * .006 * (1 - low) - .004 * smooth(.6, .95, ridge(V * [1, 1.6, 1], 26, 2, 5)) * (1 - low)
    setv(bo, V + N * d[:, None]); parts['boot'] = (bo, 700)
if KIND == 'barge':
    tr = ALLT(); cy, cz = hipY + .235, B['spine'][2] - .012; H = .52
    # how wide must it be? as wide as whatever it is wrapped round
    pts = np.concatenate([verts(collider)] + [verts(p[0]) for p in parts.values()]); ww = Wn(pts)[:, [mh.BONES.index(b) for b in ('hips', 'spine', 'chest')]].sum(1)
    p = pts[(abs(pts[:, 1] - cy) < H / 2 - .1) & (ww > .75)]; R = np.quantile(np.hypot(p[:, 0], p[:, 2] - cz), .97) + .012; print('barrel R', R)
    ns = 17; hi, lo, hh, hl = [], [], [], []
    prof = lambda t: R * (.9 + .13 * np.cos((t - .5) * 2.1)) / 1.03
    broken = {0: (.0, .55), 1: (.0, .33), 16: (.12, .8), 5: (.0, .72), 9: (.3, 1.), 12: (0, .86)}
    for k in range(ns):
        a0 = -np.pi / 2 + (k - .5) * 2 * np.pi / ns + .006 + rng.uniform(0, .008); a1 = a0 + 2 * np.pi / ns - .018; lo_t, hi_t = broken.get(k, (0, 1)); hi_t += rng.uniform(-.015, .015) if hi_t > .99 else 0
        off = rng.uniform(-.006, .006) + (.022 if k in broken else 0); lean = rng.uniform(-.02, .02) if k in broken else 0
        def stave(nt, na, jag):
            Vs = []
            for ins in (0, 1):
                for i in range(nt):
                    for j in range(na):
                        a = a0 + (a1 - a0) * j / (na - 1); t = lo_t + (hi_t - lo_t) * i / (nt - 1)
                        e = .10 * (value(np.array([[a * 14, k, 0]]), 3, 8)[0] - .3) + .05 * (value(np.array([[a * 60, k, 1]]), 3, 8)[0] - .5)
                        if jag and hi_t < .95: t -= max(0, (i / (nt - 1) - .7) / .3) * e * 1.6
                        if jag and lo_t > .05: t += max(0, (.3 - i / (nt - 1)) / .3) * e * 1.6
                        r = prof(t) + off + lean * (t - .5) * 2 - ins * .019 + (0 if ins else -.0025 * (abs(j / (na - 1) - .5) * 2) ** 6)
                        Vs.append([np.cos(a) * r, cy - H / 2 + t * H, cz + np.sin(a) * r])
            g = lambda s, i, j: s * nt * na + i * na + j
            F = [[g(0, i, j), g(0, i + 1, j), g(0, i + 1, j + 1), g(0, i, j + 1)] for i in range(nt - 1) for j in range(na - 1)] + [[g(1, i, j), g(1, i, j + 1), g(1, i + 1, j + 1), g(1, i + 1, j)] for i in range(nt - 1) for j in range(na - 1)]
            for i in range(nt - 1): F += [[g(0, i, 0), g(1, i, 0), g(1, i + 1, 0), g(0, i + 1, 0)], [g(0, i, na - 1), g(0, i + 1, na - 1), g(1, i + 1, na - 1), g(1, i, na - 1)]]
            for j in range(na - 1): F += [[g(0, 0, j), g(0, 0, j + 1), g(1, 0, j + 1), g(1, 0, j)], [g(0, nt - 1, j), g(1, nt - 1, j), g(1, nt - 1, j + 1), g(0, nt - 1, j + 1)]]
            return np.array(Vs), F
        hi.append(stave(60, 12, True)); lo.append(stave(5, 3, True))
    for t, gap in ((.12, 0), (.3, 0), (.74, .5), (.9, 0)):
        def hoop(n, m):
            a = np.linspace(-np.pi / 2 + gap, 3 * np.pi / 2 - gap * .3, n); r = prof(t) + .02 + .004 * np.sin(a * 5 + t * 9)
            if gap: r = r + .09 * smooth(.6, 0, a + np.pi / 2 - gap) ** 2
            Vs = [[np.cos(a[i]) * (r[i] - (.0 if s in (1, 2) else .012)), cy - H / 2 + t * H + (.018 if s in (0, 1) else -.018) + .012 * np.sin(a[i] + t * 20), cz + np.sin(a[i]) * (r[i] - (.0 if s in (1, 2) else .012))] for i in range(n) for s in range(4)]
            return np.array(Vs), [[i * 4 + s, i * 4 + (s + 1) % 4, i * 4 + 4 + (s + 1) % 4, i * 4 + 4 + s] for i in range(n - 1) for s in range(4)]
        hh.append(hoop(160, 4)); hl.append(hoop(23, 4))
    rigid('barrel', hi, lo); rigid('hoops', hh, hl)
    # a mooring chain, over the left shoulder and round under the right arm
    tr = ALLT(); path = []
    for a in np.linspace(0, 2 * np.pi, 220, endpoint=False):
        n_ = np.array([.62, .0, 0]); c = np.array([0, B['chest'][1] + .02, B['chest'][2]]); u_ = np.array([-.66, .75, 0]); d_ = np.cos(a) * u_ + np.sin(a) * np.array([0, 0, -1]); best = 0
        for tt in tr:
            h = tt.ray_cast(Vector(to_b(c + d_ * .9)), Vector(to_b(-d_)))
            if h[0] is not None: best = max(best, .9 - h[3])
        path.append(c + d_ * (best + .034))
    path = np.array(path)
    for _ in range(6): path = np.maximum(0, 0) + (np.roll(path, 1, 0) + 2 * path + np.roll(path, -1, 0)) / 4
    seg = np.linalg.norm(np.roll(path, -1, 0) - path, axis=1); L = np.concatenate([[0], np.cumsum(seg)]); nl = int(L[-1] / .062); hi, lo = [], []; cc = path.mean(0)
    for k in range(nl):
        s0 = (k + .5) * L[-1] / nl; p = np.array([np.interp(s0, L, np.append(path[:, m], path[0, m])) for m in range(3)]); p2 = np.array([np.interp((s0 + .01) % L[-1], L, np.append(path[:, m], path[0, m])) for m in range(3)])
        T = (p2 - p) / np.linalg.norm(p2 - p); O = p - cc; O -= T * (O @ T); O /= np.linalg.norm(O); Q = np.cross(T, O); A = (O + Q) / 2 ** .5 if k % 2 else (O - Q) / 2 ** .5
        def link(n, sd): a = np.arange(n) * 2 * np.pi / n; return tube([p + T * (np.cos(q) * .021 + np.sign(np.cos(q)) * .018) + A * np.sin(q) * .023 for q in a], .0085, sd, True, up=np.cross(T, A))
        hi.append(link(20, 10)); lo.append(link(8, 4))
    rigid('chain', hi, lo); print('links', nl)

# eyes and teeth
for s in 'lr': pass
def helper(names):
    F = [f for n in names for f in groups[n]]; return compact(F)
EV, EF, ei, _ = helper(['helper-l-eye', 'helper-r-eye']); eh = obj('eye_high', EV, EF); apply(eh, 'SUBSURF', levels=2, render_levels=2); parts['eye'] = (eh, 140)
TV2, TF2, _, _ = helper(['helper-upper-teeth', 'helper-lower-teeth']); th = obj('teeth_high', TV2, TF2); 
if KIND == 'eel':  # needle teeth
    items = []
    for up_ in ('helper-upper-teeth', 'helper-lower-teeth'):
        q = v[np.unique([i for f in groups[up_] for i, _ in f])]; c = q.mean(0); down = -1 if 'upper' in up_ else 1
        fr, bk = q[:, 2].min(), q[:, 2].max(); wd = abs(q[:, 0]).max(); y0 = q[:, 1].max() if down < 0 else q[:, 1].min()
        for a in np.linspace(-1.25, 1.25, 15):
            b = np.array([np.sin(a) * wd * .98, y0 + down * -.002, bk - (bk - fr) * np.cos(a * .95) ** .6]); ln = rng.uniform(.012, .02)
            items.append(tube([b, b + [0, down * ln * .5, -.001], b + [rng.uniform(-.002, .002), down * ln, .002]], np.array([.0026, .002, .0002]), 4))
    bpy.data.objects.remove(th); th = fix(obj('teeth_high', *join(items))); parts['teeth'] = (th, dup(th, 'teeth_low'))
else: apply(th, 'SUBSURF', levels=1, render_levels=1); parts['teeth'] = (th, 150)

# ---------------------------------------------------------------- low meshes
def decimate(o, tris):
    apply(o, 'TRIANGULATE'); n = len(o.data.polygons)
    if n > tris: apply(o, 'DECIMATE', ratio=tris / n)
    return o
# throw away skin that is never seen
covers = [bvh(parts[n][0]) for n in ('trousers', 'shirt', 'sack', 'boot') if n in parts]
edges = [cKDTree(verts(parts[n][0])[border(parts[n][0])]) for n in ('trousers', 'shirt', 'sack') if n in parts]
bm = bmesh.new(); bm.from_mesh(skinL.data); kill = []
bm.normal_update()
for f in bm.faces:
    c = f.calc_center_median(); g_ = to_g(np.array(c)); cov = False
    if g_[1] > neckY - .01: continue
    for t in covers:
        h = t.ray_cast(c - f.normal * .002, f.normal, .11)
        if h[0] is not None: cov = True
    near = min([t.query(g_)[0] for t in edges])
    if KIND == 'wader' and 'boot' in parts and g_[0] < 0 and g_[1] < .1: cov = True; near = 1
    if cov and near > .14: kill.append(f)
bmesh.ops.delete(bm, geom=kill, context='FACES'); bm.to_mesh(skinL.data); bm.free(); print('hidden skin faces', len(kill), 'left', len(skinL.data.polygons))
parts['skin'] = (skinH, skinL); names = list(parts)
# head and hands keep more triangles than the rest
g = skinL.vertex_groups.new(name='d'); V = verts(skinL); q = 1 - np.clip(.95 * smooth(neckY + .03, neckY + .08, V[:, 1]) * smooth(.4, -.3, norms(skinL)[:, 2]) + .55 * (W4(V, 'hand.L') + W4(V, 'hand.R')), 0, .95)
for i in range(len(V)): g.add([i], float(q[i]), 'REPLACE')
apply(skinL, 'TRIANGULATE'); want = SPEC['low'] - sum(p[1] if isinstance(p[1], int) else sum(len(f.vertices) - 2 for f in p[1].data.polygons) for n, p in parts.items() if n != 'skin')
want = max(want, 3600); n = len(skinL.data.polygons); print('skin tris', n, '->', want)
apply(skinL, 'DECIMATE', ratio=min(1, want / n), vertex_group='d', vertex_group_factor=1.0)
for n in names:
    h, l = parts[n]
    if isinstance(l, int): l = decimate(dup(h, n + '_low'), l); parts[n] = (h, l)
    else: apply(l, 'TRIANGULATE')
    l.name = n + '_low'; h.name = n + '_high'; print(n, 'high', len(h.data.polygons), 'low', len(l.data.polygons))
bpy.data.objects.remove(collider)

# ---------------------------------------------------------------- UVs: everything in one atlas, u < 0.9; the strip on the right is for weed and hair
DENS = {'skin': 1.0, 'eye': 2.0, 'teeth': 1.2, 'shirt': .85, 'trousers': .8, 'sack': .8, 'barrel': .85, 'hoops': .8, 'chain': .6, 'braces': .7, 'boot': .8}
def islands(uv, li):
    import scipy.sparse as sp, scipy.sparse.csgraph as cg
    _, inv = np.unique(np.concatenate([np.round(uv, 6), li[:, None]], 1), axis=0, return_inverse=True); t = inv.ravel().reshape(-1, 3); n = t.max() + 1
    A = sp.coo_matrix((np.ones(len(t) * 2), (np.concatenate([t[:, 0], t[:, 1]]), np.concatenate([t[:, 1], t[:, 2]]))), (n, n)); return cg.connected_components(A, False)[1][t[:, 0]]
def loops(o):
    m = o.data; uv = np.empty(len(m.loops) * 2); m.uv_layers[0].data.foreach_get('uv', uv); li = np.empty(len(m.loops), int); m.loops.foreach_get('vertex_index', li); return uv.reshape(-1, 2), li
def areas(uv, P):
    T = uv.reshape(-1, 3, 2); e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; return abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]), np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1)
def rescue(o, uv0, lab):
    """The solver gives up on some islands and leaves them crushed: put those back to their original cut."""
    uv, li = loops(o); P = verts(o)[li].reshape(-1, 3, 3); a2, a3 = areas(uv, P); b2, _ = areas(uv0, P); lab3 = np.repeat(lab, 3); good = []; bad = []
    for q in np.unique(lab):
        k = lab == q; r = a2[k] / np.maximum(a3[k], 1e-12); (bad if (r < .15 * a2[k].sum() / a3[k].sum()).mean() > .12 or a2[k].sum() < .02 * a3[k].sum() / a3.sum() * a2.sum() else good).append(q)
    g = np.isin(lab, good); dens = a2[g].sum() / a3[g].sum() if g.any() else 1
    for n_, q in enumerate(bad): k = lab == q; j = lab3 == q; uv[j] = uv0[j] * np.sqrt(dens * a3[k].sum() / b2[k].sum()) + [3 + 3 * n_, 0]
    o.data.uv_layers[0].data.foreach_set('uv', uv.ravel()); print(o.name, 'islands', len(good) + len(bad), 'rescued', len(bad))
seen_uv = {}
for n in names:
    o = parts[n][1]; only(o); own = n in ('skin', 'shirt', 'trousers', 'sack')
    if not own:
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='uv')
    if own: uv0, li0 = loops(o); lab0 = islands(uv0, li0)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if own:  # the base mesh's own cuts, relaxed to even texel density
        bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.seams_from_islands(); bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', iterations=40, fill_holes=True); bpy.ops.object.mode_set(mode='OBJECT'); rescue(o, uv0, lab0); bpy.ops.object.mode_set(mode='EDIT')
    elif n == 'braces': bpy.ops.uv.smart_project(angle_limit=1.5, island_margin=.002)
    else: bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.002, area_weight=.3)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    # scale to a common density, with the face (front of the head) and hands up
    m = o.data; uv = np.empty(len(m.loops) * 2); m.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); li = np.empty(len(m.loops), int); m.loops.foreach_get('vertex_index', li); P = verts(o)[li].reshape(-1, 3, 3); T = uv.reshape(-1, 3, 2)
    a3 = np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum(); e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]; a2 = abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]).sum()
    uv *= np.sqrt(a3 / max(a2, 1e-12)) * DENS[n]
    if n == 'skin':
        # islands on the head get twice the texels
        import scipy.sparse as sp, scipy.sparse.csgraph as cg
        key = np.round(uv, 6); _, inv = np.unique(np.concatenate([key, li[:, None]], 1), axis=0, return_inverse=True); inv = inv.ravel(); tr3 = inv.reshape(-1, 3); nn = inv.max() + 1
        A = sp.coo_matrix((np.ones(len(tr3) * 2), (np.concatenate([tr3[:, 0], tr3[:, 1]]), np.concatenate([tr3[:, 1], tr3[:, 2]]))), (nn, nn)); _, lab = cg.connected_components(A, False); lab = lab[inv]; hy = verts(o)[li]
        hw = Wn(hy)
        for q in range(lab.max() + 1):
            k = lab == q
            if hy[k, 1].mean() > neckY + .04: uv[k] *= 2.3
            elif hw[k][:, [mh.BONES.index('hand.L'), mh.BONES.index('hand.R')]].sum(1).mean() > .6: uv[k] *= 1.25
    m.uv_layers[0].data.foreach_set('uv', uv.ravel())
for q in bpy.data.objects: q.select_set(False)
for n in names: parts[n][1].select_set(True)
bpy.context.view_layer.objects.active = parts['skin'][1]
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=.003, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
allm = []
for n in names:
    m = parts[n][1].data; uv = np.empty(len(m.loops) * 2); m.uv_layers[0].data.foreach_get('uv', uv); allm.append(uv.reshape(-1, 2))
mx = np.concatenate(allm).max(0); print('packed extent', mx)
for n, uv in zip(names, allm): uv[:, 0] *= .895 / max(mx[0], 1e-6); uv[:, 1] /= max(mx[1], 1); parts[n][1].data.uv_layers[0].data.foreach_set('uv', uv.ravel())

uv, li = loops(parts['skin'][1]); P_ = verts(parts['skin'][1])[li].reshape(-1, 3, 3); a2, a3 = areas(uv, P_); hd_ = P_[:, :, 1].mean(1) > neckY + .06; share = (a2[hd_].sum() / a3[hd_].sum()) / (a2[~hd_].sum() / a3[~hd_].sum()); starved = (a2[hd_] < .02 * a2[hd_].sum() / a3[hd_].sum() * a3[hd_]).mean(); print('head texel density x', share.round(2), 'starved', starved.round(3)); assert share > 1.5 and starved < .1, 'the head has no texels'
# ---------------------------------------------------------------- weed and hair: ribbons laid over the body
tr = [bvh(p[0]) for n, p in parts.items() if n not in ('eye', 'teeth')]
cards = []
def drape(p, d, length, w, lane, steps=7, off=.008, cling=1.):
    """Walk from p in direction d, falling, kept outside the body."""
    path = [np.array(p, float)]; d = np.array(d, float); st = length / steps
    for i in range(steps):
        d = d * .55 + np.array([rng.normal(0, .12), -.75, rng.normal(0, .12)]); d /= np.linalg.norm(d); q = outside(path[-1] + d * st, off + .004 * i * (1 - cling), tr); path.append(q)
    path = np.array(path); T = np.gradient(path, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True); nn = []
    for q in path:
        b = min((t.find_nearest(Vector(to_b(q))) for t in tr), key=lambda h: h[3]); nn.append(to_g(np.array(b[1])))
    side = np.cross(T, np.array(nn)); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
    for i in range(1, len(side)):
        if side[i] @ side[i - 1] < 0: side[i] *= -1
    side[1:-1] = side[:-2] + 2 * side[1:-1] + side[2:]; side /= np.linalg.norm(side, axis=1, keepdims=True)
    if path[0][1] - path[-1][1] < .35 * length or np.linalg.norm(np.diff(path, axis=0), axis=1).max() > 2.2 * st: return  # slid off somewhere silly
    cards.append((path, side, w * np.linspace(1, .8, len(path)), lane))
def cast(o0, o1):
    d = np.array(o1, float) - o0; L = np.linalg.norm(d); d /= L; best = None
    for t in tr:
        h = t.ray_cast(Vector(to_b(np.array(o0))), Vector(to_b(d)))
        if h[0] is not None and (best is None or h[3] < best[0]): best = (h[3], to_g(np.array(h[0])), to_g(np.array(h[1])))
    return best
hc = np.array([0, eyes['l'][1] + .055, B['head'][2] - .02]); top = np.array([0, headTop, hc[2] + .02])
nh = {'wader': 34, 'eel': 14, 'barge': 24}[KIND]
for k in range(nh):  # sparse wet hair, parted by nothing in particular
    a = rng.uniform(-np.pi, np.pi); r = rng.uniform(.0, .8); dirh = np.array([np.sin(a) * r, .75, np.cos(a) * r + .15]); h = cast(hc + dirh / np.linalg.norm(dirh) * .4, hc)
    if h: front = np.cos(a) < -.55; drape(h[1] + h[2] * .003, [np.sin(a), .1, np.cos(a) * .8], rng.uniform(.10, .17) if front else rng.uniform(.15, .27), rng.uniform(.025, .045), 3, off=.004)
def weeds(n, y0, y1, l0, l1, w0=.03, w1=.06, front=None):
    for k in range(n):
        a = rng.uniform(-np.pi, np.pi) if front is None else rng.normal(0, 1) + (0 if front < 0 else np.pi); y = rng.uniform(y0, y1); c = np.array([0, y, B['chest'][2]]); h = cast(c + [np.sin(a) * .6, .02, -np.cos(a) * .6], c)
        if h and abs(h[1][0]) < .3: drape(h[1] + h[2] * .006, h[2] * .2, rng.uniform(l0, l1), rng.uniform(w0, w1), rng.integers(0, 3), off=.009, cling=.6)
if KIND == 'wader': weeds(13, neckY - .04, neckY + .015, .2, .6, .02, .045); weeds(9, waist - .02, waist + .04, .2, .42, .02, .04)
if KIND == 'eel': weeds(5, neckY - .05, neckY + .01, .2, .45, .02, .04); weeds(8, waist - .04, waist + .01, .15, .4)
if KIND == 'barge':
    weeds(12, neckY - .05, neckY + .02, .25, .5, .04, .07); weeds(12, cy - .1, cy + H / 2 - .03, .25, .55, .04, .08); weeds(8, waist - .16, waist - .1, .2, .4, .04, .07)
for s in ('.L', '.R'):  # over the arms and off the wrists
    for k in range({'wader': 4, 'eel': 3, 'barge': 4}[KIND]):
        t = rng.uniform(.1, .95); a, b = ('upperarm', 'forearm') if k % 2 else ('forearm', 'hand'); c = B[a + s] * (1 - t) + B[b + s] * t; h = cast(c + [0, .3, 0], c)
        if h: drape(h[1] + h[2] * .005, [rng.normal(0, .3), .1, rng.choice([-1, 1])], rng.uniform(.12, .3), rng.uniform(.025, .045), rng.integers(0, 3), steps=5, off=.008, cling=.2)
for h in cast(hc + [0, .4, .05], hc), cast(hc + [.25, .3, 0], hc), cast(hc + [-.2, .3, .1], hc):  # and on the head
    if h: drape(h[1] + h[2] * .006, [rng.normal(0, 1), .1, rng.uniform(0, 1)], rng.uniform(.22, .42), .04, rng.integers(0, 3), off=.008)
CV, CF, CT, cw = [], [], [], []; k0 = 0; lanew = .105 / 4
for path, side, w, lane in cards:
    n = len(path); f = rng.random() < .5; seg = rng.uniform(0, .3)
    CV += list(path - side * w[:, None] / 2) + list(path + side * w[:, None] / 2); u0 = .897 + lane * lanew + .001; u1 = u0 + lanew - .002; vv = 1 - (seg + np.linspace(0, .7 - seg * .0, n)) if lane == 3 else 1 - np.linspace(0 if seg < .2 else .3, 1, n)
    CT += [[u1 if f else u0, y] for y in vv] + [[u0 if f else u1, y] for y in vv]
    for i in range(n - 1): CF += [[k0 + i, k0 + i + 1, k0 + n + i + 1], [k0 + i, k0 + n + i + 1, k0 + n + i]]
    cw += [1 - np.linspace(0, 1, n)] * 2; k0 += 2 * n
print('cards', len(cards), len(CF))

# ---------------------------------------------------------------- weights + save
out = dict(bones=np.array(mh.BONES), joints=J, eyes=np.array([eyes['l'], eyes['r']]), CV=np.array(CV), CF=np.array(CF), CT=np.array(CT), names=np.array(names), cav=v[cav], waist=waist, tip=np.array([sk.tail(v, 'finger3-3.L'), sk.tail(v, 'finger3-3.R')]), body=v[bi])
def partW(n, V):
    w = Wn(V, 8 if n in ('shirt', 'sack', 'trousers') else 4)
    if n in ('trousers', 'shirt', 'sack', 'boot'):  # cloth: no fingers or jaw, and soften
        w[:, mh.BONES.index('jaw')] = 0
    one = {'barrel': 'spine', 'hoops': 'spine', 'eye': 'head'}.get(n)
    if one: w[:] = 0; w[:, mh.BONES.index(one)] = 1
    if n == 'chain': k = [mh.BONES.index(b) for b in ('spine', 'chest', 'clavicle.L')]; q = np.zeros_like(w); q[:, k] = w[:, k] + 1e-4; w = q
    if n == 'braces': k = [mh.BONES.index(b) for b in ('hips', 'spine', 'chest', 'clavicle.L', 'clavicle.R', 'thigh.R')]; q = np.zeros_like(w); q[:, k] = w[:, k] + 1e-4; w = q
    if n == 'skin': w = Wn(V, 3)
    if n == 'teeth': up_ = V[:, 1] > (J[mh.BONES.index('jaw')][1] * 0 + v[np.unique([i for f in groups['helper-upper-teeth'] for i, _ in f]), 1].min()); w[:] = 0; w[up_, mh.BONES.index('head')] = 1; w[~up_, mh.BONES.index('jaw')] = 1
    return w / w.sum(1, keepdims=True)
for n in names:
    h, l = parts[n]; m = l.data; uv = np.empty(len(m.loops) * 2); m.uv_layers[0].data.foreach_get('uv', uv); li = np.empty(len(m.loops), int); m.loops.foreach_get('vertex_index', li)
    V = verts(l); out[n + '.V'] = V; out[n + '.F'] = li.reshape(-1, 3); out[n + '.T'] = uv.reshape(-1, 3, 2); out[n + '.W'] = partW(n, V)
    if n in ('trousers', 'shirt', 'sack'): out[n + '.edge'] = verts(h)[border(h)]
# weed hangs from its anchor: use the weights at the top of the strand most of the way down
CVa = np.array(CV); wC = []; k0 = 0
tw = {n: cKDTree(out[n + '.V']) for n in names if n not in ('eye', 'teeth')}
def wAny(P):
    r = np.zeros((len(P), len(mh.BONES))); best = np.full(len(P), 9.)
    for n, t in tw.items(): d, i = t.query(P); k = d < best; r[k] = out[n + '.W'][i[k]]; best = np.minimum(best, d)
    return r
for path, side, w, lane in cards:
    n = len(path); q = wAny(path); t = np.linspace(0, 1, n)[:, None]; q = q * .8 + q[:1] * .2 if lane != 3 else np.repeat(q[:1], n, 0); q[:, mh.BONES.index('jaw')] = 0; q /= np.maximum(q.sum(1, keepdims=True), 1e-6); wC += [q, q]
out['CW'] = np.concatenate(wC); out['Csway'] = np.concatenate([np.tile(np.linspace(0, 1, len(c[0])), 2) for c in cards])
np.savez(f'{OUT}/{KIND}.npz', **out)
bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{KIND}.blend'); print('TOTAL low', sum(len(out[n + '.F']) for n in names) + len(CF))
