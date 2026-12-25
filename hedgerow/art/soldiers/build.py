"""Unwraps the kit into one atlas, bakes the drape and the occlusion, writes position maps for paint.py and soldier.glb."""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh, mh, rig, bl, cloth, gear, skin, glb
from scipy.spatial import cKDTree
OUT = os.environ['SOL_OUT']; HERE = os.path.dirname(os.path.abspath(__file__)); PUB = f'{HERE}/../../client/public'
SIZE = int(os.environ.get('SOL_SIZE', 2048)); NM = mh.NAMES; ss = cloth.smoothstep

def weights(p, V, W, tree, bi):
    P = p.get('rest', p['V']); b = p['bind']; w = np.zeros((len(P), len(NM))); set_ = lambda **k: None
    def rigid(d):
        for k, v in d.items(): w[:, NM.index(k)] = v
        return w
    if b == 'belt': return rigid({'hips': .55, 'spine': .45})
    if b == 'neckline': return rigid({'chest': .72, 'neck': .28})
    if b in NM: return rigid({b: 1})
    dist, ix = tree.query(P, 8); k = 1 / (dist + .008) ** 2; k /= k.sum(1, keepdims=True); w = (W[bi][ix] * k[..., None]).sum(1)
    if p['name'] == 'tunic':
        y = P[:, 1]; low = (y < gear.BELT + .001) & (np.abs(P[:, 0]) < .34)
        t = ss(1.0, .8, y) * .92; r = ss(-.09, .09, P[:, 0]); s = np.zeros_like(w)
        s[:, NM.index('thigh.L')] = t * (1 - r); s[:, NM.index('thigh.R')] = t * r; up = ss(.98, 1.036, y) * .45
        s[:, NM.index('hips')] = (1 - t) * (1 - up); s[:, NM.index('spine')] = (1 - t) * up; w[low] = s[low]
    if p['name'].startswith('gaiter') or p['name'].startswith('boot'):
        s = p['name'][-1]; keep = [NM.index(f'{q}.{s}') for q in ('shin', 'foot', 'toe')]; m = np.zeros(len(NM)); m[keep] = 1; w = w * m
        if p['name'][0] == 'g': w[:, keep[2]] = 0
    return w / w.sum(1, keepdims=True)

def object_of(parts, bones=True, name='m'):
    """Join parts (V, F, W, uv optional) into one Blender mesh with a 'src' attribute and vertex groups."""
    V, F, W, U, src, o = [], [], [], [], [], 0
    for i, p in enumerate(parts):
        V.append(p['V']); F += [[v + o for v in f] for f in p['F']]; W.append(p['W']); o += len(p['V']); src += [i] * len(p['F'])
        if 'UV' in p: U.append(p['UV'])
    ob = bl.mesh(name, np.concatenate(V), F, uv=np.concatenate(U) if U else None); W = np.concatenate(W)
    a = ob.data.attributes.new('src', 'INT', 'FACE'); a.data.foreach_set('value', src)
    if bones:
        for j, n in enumerate(NM):
            g = ob.vertex_groups.new(name=n)
            for i in np.where(W[:, j] > .004)[0]: g.add([int(i)], float(W[i, j]), 'REPLACE')
    return ob
def ops(ob, fn):
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); fn(); bpy.ops.object.mode_set(mode='OBJECT')

def cutseams(b, V, name):
    """Tailor's seams as shortest paths along the mesh: shoulders, underarm + side, or side + inseam."""
    import heapq
    bd = [v.index for v in b.verts if any(len(e.link_faces) == 1 for e in v.link_edges)]
    def near(p, only=None): c = np.array(only if only is not None else bd); return int(c[np.argmin(((V[c] - p) ** 2).sum(1))])
    def path(i, j, cost):
        D, prev, h = {i: 0}, {}, [(0, i)]
        while h:
            x, u = heapq.heappop(h)
            if u == j: break
            if x > D[u]: continue
            for e in b.verts[u].link_edges:
                w = e.other_vert(b.verts[u]).index; y = x + e.calc_length() * cost((V[u] + V[w]) / 2)
                if y < D.get(w, 1e9): D[w] = y; prev[w] = (u, e); heapq.heappush(h, (y, w))
        while j != i: j, e = prev[j]; e.seam = True
    B_ = np.array(bd)
    for sg in (-1, 1):
        sd = B_[V[B_, 0] * sg > .02]
        if name == 'tunic':
            cuff = B_[(np.abs(V[B_, 0]) > .4) & (V[B_, 0] * sg > 0)]; hem = B_[(V[B_, 1] < .9) & (V[B_, 0] * sg > 0)]; neck = B_[(V[B_, 1] > 1.42) & (np.abs(V[B_, 0]) < .3)]
            top = cuff[np.argmax(V[cuff, 1])]; low = cuff[np.argmin(V[cuff, 1])]
            path(near([sg * .11, 1.5, .045], neck), int(top), lambda p: 1 + 60 * abs(p[2] - .045 + max(0, abs(p[0]) - .34) * 1.4) + 6 * max(0, 1.46 - p[1]) * (abs(p[0]) < .2))
            path(int(low), near([sg * .2, .79, .05], hem), lambda p: 1 + 30 * abs(p[2] - .05 + max(0, abs(p[0]) - .34) * 1.4))
        else:
            ank = B_[(V[B_, 1] < .4) & (V[B_, 0] * sg > 0)]; wst = B_[V[B_, 1] > .8]
            path(int(ank[np.argmax(V[ank, 0] * sg)]), near([sg * .2, 1, .04], wst), lambda p: 1 + 40 * abs(p[2] - .045))
            mid = near([0, .84, .04], list(range(len(V)))) if sg < 0 else mid
            path(int(ank[np.argmin(V[ank, 0] * sg)]), mid, lambda p: 1 + 40 * abs(p[2] - .045))
def unwrap(parts):
    big = []
    for p in parts:
        V = p.get('rest', p['V']); ob = bl.mesh('u', V, p['F']); me = ob.data
        if p['name'] in ('tunic', 'trousers'):
            b = bmesh.new(); b.from_mesh(me); b.verts.ensure_lookup_table(); cutseams(b, V, p['name'])
            b.to_mesh(me); b.free(); me.uv_layers.new(name='UVMap')
            ops(ob, lambda: bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=.002)); print('^', p['name'])
        elif p['name'] == 'scarf':
            uv = []; c = V.mean(0); rc = .088
            for f in p['F']:
                q = V[f] - c; A = np.arctan2(q[:, 2], q[:, 0]); A = A[0] + np.angle(np.exp(1j * (A - A[0]))); m = np.angle(np.mean(np.exp(1j * A))); A = m + np.angle(np.exp(1j * (A - m)))
                f_ = (1 - np.sin(A)) / 2; b_ = np.arctan2(q[:, 1] + .034 * (f_ - .5), np.hypot(q[:, 0], q[:, 2] ) - rc); m2 = np.angle(np.mean(np.exp(1j * b_))); b_ = m2 + np.angle(np.exp(1j * (b_ - m2)))
                uv += np.stack([A * .1, b_ * .027], 1).tolist()
            me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(uv, np.float32).ravel())
        elif p['name'].startswith(('gaiter', 'bedroll', 'beret', 'hat', 'belt')) :
            b = bmesh.new(); b.from_mesh(me)
            ang = lambda v: (np.arctan2(v.y, v.x - (np.mean(V[:, 0]) if p['name'][0] == 'g' else 0)))
            top = V[:, 1].max()
            for e in b.edges:
                sh = len(e.link_faces) == 2 and e.calc_face_angle() > 1.15
                a, c = (e.verts[0].co, e.verts[1].co)
                e.seam = bool(sh)
            # one cut down the back for the tubes
            cx = np.mean(V[:, 0]); cy = -np.mean(V[:, 2])
            for e in b.edges:
                a, c = e.verts[0].co, e.verts[1].co
                if p['name'] == 'bedroll': cut = abs(a.x - c.x) > .003 and max(a.y, c.y) > cy + .035 and abs(a.z - c.z) < .02 and abs(a.z - 1.485) < .012
                else: cut = abs(a.x - cx) < .012 and abs(c.x - cx) < .012 and max(a.y, c.y) < cy - .02 and (abs(a.z - c.z) + abs(a.y - c.y)) > 1e-4 and not abs(a.x - c.x) > .008
                if bool(cut): e.seam = True
            b.to_mesh(me); b.free(); me.uv_layers.new(name='UVMap'); ops(ob, lambda: bpy.ops.uv.unwrap(method='MINIMUM_STRETCH', margin=.002))
        else:
            me.uv_layers.new(name='UVMap'); ops(ob, lambda: bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.002, correct_aspect=False))
        big.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in big: o.select_set(True)
    bpy.context.view_layer.objects.active = big[0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(rotate=True, rotate_method='CARDINAL', margin=.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
    for o, p in zip(big, parts):
        u = np.empty(len(o.data.loops) * 2, np.float32); o.data.uv_layers[0].data.foreach_get('uv', u); p['UV'] = u.reshape(-1, 2)
    for o in big: bpy.data.objects.remove(o) # or they would shade everything baked later
    print('uv range', np.min([p['UV'].min(0) for p in parts], 0), np.max([p['UV'].max(0) for p in parts], 0))

def tris(p):
    """fan triangles as (vertex ids, corner ids)"""
    a, b, c = [], [], 0
    for f in p['F']:
        for i in range(1, len(f) - 1): a.append([f[0], f[i], f[i + 1]]); b.append([c, c + i, c + i + 1])
        c += len(f)
    return np.array(a), np.array(b)

def raster(parts, size, attrs):
    """Fill size^2 maps of per-vertex attributes; returns dict + part id (-1 outside)."""
    out = {k: np.zeros((size, size, parts[0][k].shape[1]), np.float32) for k in attrs}; pid = np.full((size, size), -1, np.int16)
    for i, p in enumerate(parts):
        a, b = tris(p); uv = p['UV'] * size - .5
        for t, c in zip(a, b):
            q = uv[c]; x0, y0 = np.floor(q.min(0) - .6).astype(int); x1, y1 = np.ceil(q.max(0) + .6).astype(int) + 1; x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size), min(y1, size)
            if x1 <= x0 or y1 <= y0: continue
            X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); d = (q[1, 0] - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (q[1, 1] - q[0, 1])
            if abs(d) < 1e-9: continue
            l1 = ((X - q[0, 0]) * (q[2, 1] - q[0, 1]) - (q[2, 0] - q[0, 0]) * (Y - q[0, 1])) / d; l2 = ((q[1, 0] - q[0, 0]) * (Y - q[0, 1]) - (X - q[0, 0]) * (q[1, 1] - q[0, 1])) / d; l0 = 1 - l1 - l2
            e = -.7 / np.sqrt(abs(d)) if abs(d) > 1 else -.5; m = (l0 >= e) & (l1 >= e) & (l2 >= e)
            if not m.any(): continue
            for k in attrs: out[k][Y[m], X[m]] = l0[m][:, None] * p[k][t[0]] + l1[m][:, None] * p[k][t[1]] + l2[m][:, None] * p[k][t[2]]
            pid[Y[m], X[m]] = i
    return out, pid

def bake(ob, kind, high=None, samples=24, extra=()):
    img = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=True, is_data=True); m = bpy.data.materials.new('bk'); m.use_nodes = True; n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; m.node_tree.nodes.active = n
    ob.data.materials.clear(); ob.data.materials.append(m); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.render.threads_mode = 'FIXED'; s.render.threads = 3
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    if high: high.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type=kind, use_selected_to_active=bool(high), cage_extrusion=.02, max_ray_distance=.05, margin=0, use_clear=True)
    a = np.empty(SIZE * SIZE * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(SIZE, SIZE, 4)[..., :3]

def extract(ob, ratio, bones):
    if ratio < 1:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); me.calc_loop_triangles()
    V = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', V); V = bl.G(V.reshape(-1, 3))
    L = np.array([t.loops[:] for t in me.loop_triangles]); lv = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); uv = np.empty(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    W = np.zeros((len(V), len(NM)))
    for i, v in enumerate(me.vertices):
        for g in v.groups: W[i, g.group] = g.weight
    key = np.concatenate([lv[:, None], np.round(uv * 16384).astype(int)], 1); _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    vi = lv[fi]; F3 = inv[L]; F3 = F3[(F3[:, 0] != F3[:, 1]) & (F3[:, 1] != F3[:, 2]) & (F3[:, 0] != F3[:, 2])]
    # weld by position so shading runs across uv seams
    _, wd = np.unique(np.round(V[vi], 5), axis=0, return_inverse=True)
    r = (V[vi], glb.normals(V[vi], F3, wd.ravel()), uv[fi], W[vi] + 1e-9, F3); e.to_mesh_clear()
    if ratio < 1: ob.modifiers.clear()
    return r

if __name__ == '__main__':
    steps = sys.argv[1:] or ['kit', 'bake', 'skin', 'glb']
    parts = gear.build(); d = mh.data(); B, V, eye, raw, dz = rig.bones(); bi = np.unique(np.concatenate([f for f, g in zip(d['F'], d['G']) if g == 'helper-tights']))
    tree = cKDTree(V[bi]); bl.reset()
    for p in parts: p['W'] = weights(p, V, d['W'], tree, bi); p['P'] = p.get('rest', p['V'])
    if 'kit' in steps:
        unwrap(parts); np.savez(f'{OUT}/uv.npz', **{p['name']: p['UV'] for p in parts})
        area = sum(np.linalg.norm(np.cross(p['V'][t[:, 1]] - p['V'][t[:, 0]], p['V'][t[:, 2]] - p['V'][t[:, 0]]), axis=1).sum() / 2 for p in parts for t in [tris(p)[0]])
        cr = lambda a, b: np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum() / 2
        uva = sum(cr(p['UV'][c[:, 1]] - p['UV'][c[:, 0]], p['UV'][c[:, 2]] - p['UV'][c[:, 0]]) for p in parts for c in [tris(p)[1]]); print('cover', uva, 'metres per uv', np.sqrt(area / uva))
        for p in parts: # world normals
            a, _ = tris(p); p['N'] = glb.normals(p['V'], a, np.arange(len(p['V'])))
        r, pid = raster(parts, SIZE, ['P', 'V', 'N']); np.savez(f'{OUT}/kitmap.npz', pid=pid, mpu=np.sqrt(area / uva), names=np.array([p['name'] for p in parts]), kinds=np.array([p['kind'] for p in parts]), tints=np.array([p['tint'] for p in parts]), **r)
    else:
        z = np.load(f'{OUT}/uv.npz')
        for p in parts: p['UV'] = z[p['name']]
    if 'bake' in steps:
        cl = [p for p in parts if p['name'] in ('tunic', 'trousers')]; low = object_of(cl, False, 'low'); hi = []
        for g in ('tunic', 'trousers'):
            z = np.load(f'{OUT}/{g}.npz'); hi.append(dict(V=z['hi'] , F=gear.quads(z['hi_f']), W=np.zeros((len(z['hi']), 1))))
        h = object_of(hi, False, 'high'); m = h.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = 1
        nm = bake(low, 'NORMAL', h, 1); bpy.data.objects.remove(low); bpy.data.objects.remove(h); print('normals', flush=True)
        bf = [f for f, g in zip(d['F'], d['G']) if g == 'body']; bt = np.array([t for f in bf for t in ([f[0], f[1], f[2]], [f[0], f[2], f[3]] if len(f) > 3 else [f[0], f[1], f[2]])])
        sk = bl.mesh('body', V - .016 * glb.normals(V, bt, np.arange(len(V))), [f for f, g in zip(d['F'], d['G']) if g == 'body']) # occluder
        S0 = SIZE; SIZE = 1024; ao = [] # occlusion is soft: half size will do
        for hat in ('hat', 'beret'): # the beret only sees itself and the head
            o = object_of([p for p in parts if p['name'].startswith(hat) or (hat == 'hat' and not p['name'].startswith('beret'))], False, 'ao'); ao.append(bake(o, 'AO', None, 20)[..., 0]); bpy.data.objects.remove(o); print('ao', hat, flush=True)
        bpy.data.objects.remove(sk); SIZE = S0; from scipy import ndimage as nd
        np.savez(f'{OUT}/kitbake.npz', nm=nm, ao=nd.zoom(np.maximum(*ao), SIZE // 1024, order=1))
    H, hands, fr, base, dz = skin.build()
    if 'skin' in steps:
        ps = []
        for q in H['m1'] + hands + [p for p in H['f1'] if p['kind'] == 'bun']:
            if q['kind'] == 'lash': continue
            a, _ = tris(q); q['N'] = glb.normals(q['V'], a, np.arange(len(q['V']))); ps.append(q)
        # paint on the neutral shared base, not on one person's face
        z = dict(size=SIZE)
        import skin as S
        r, pid = raster(ps, SIZE, ['V', 'N']); S0 = SIZE; SIZE = 1024; o = object_of([q for q in ps if q['kind'] in ('head', 'hand')] , False, 'ao'); ao = bake(o, 'AO', None, 32)[..., 0]; bpy.data.objects.remove(o); SIZE = S0
        from scipy import ndimage as nd
        np.savez(f'{OUT}/skinmap.npz', ao=nd.gaussian_filter(np.kron(ao, np.ones((SIZE // 1024,) * 2)), 1.5), pid=pid, kinds=np.array([q['kind'] for q in ps]), **r)
        # landmark masks from the shapes of MakeHuman's own morph targets
        tg = dict(lipU='mouth/mouth-upperlip-volume-incr', lipL='mouth/mouth-lowerlip-volume-incr', nose='nose/nose-volume-incr', brow='eyebrows/eyebrows-trans-up', cheek='cheek/l-cheek-volume-incr', cheekr='cheek/r-cheek-volume-incr', ears='ears/l-ear-scale-incr', earsr='ears/r-ear-scale-incr')
        n = len(d['V']); tm = {k: np.linalg.norm(mh.target(v, n), axis=1) for k, v in tg.items() if os.path.exists(f'{mh.MH}/targets/{v}.target')}; print('masks', list(tm))
        T = np.stack([v / v.max() for v in tm.values()], 1); head = H['m1'][0]; t2 = cKDTree(skin.variant('m1', base, dz)); head['M'] = T[t2.query(head['V'])[1]]
        r, _ = raster([head], SIZE, ['M']); np.savez_compressed(f'{OUT}/skinmask.npz', M=r['M'], keys=np.array(list(tm)))
    if 'glb' in steps:
        meshes = {}; hats = ('beret', 'hat'); kit = [p for p in parts if not p['name'].startswith(hats)]
        for l, r in ((0, .82), (1, .3), (2, .09)):
            o = object_of(kit, name=f'kit{l}'); meshes[f'kit{l}'] = extract(o, r, B); bpy.data.objects.remove(o)
            for h in hats: o = object_of([p for p in parts if p['name'].startswith(h)], name=h); meshes[f'{h}{l}'] = extract(o, (.75, .3, .12)[l], B); bpy.data.objects.remove(o)
            for n, ps in H.items():
                hd = [p for p in ps if p['kind'] == 'head']; rest = [p for p in ps if p['kind'] != 'head' and not (l and p['kind'] == 'lash') and not (l == 2 and p['kind'] == 'eye')]
                q = []
                for g, rt in ((hd, (.58, .16, .05)[l]), (hands, (.36, .1, .03)[l]), (rest, (1, .5, .2)[l] if l else 1)):
                    if g: o = object_of([{**p, 'W': p['W']} for p in g], name=n); q.append(extract(o, rt, B)); bpy.data.objects.remove(o)
                off = np.cumsum([0] + [len(x[0]) for x in q]); meshes[f'{n}_{l}'] = tuple(np.concatenate([x[i] for x in q]) for i in range(4)) + (np.concatenate([x[4] + f for x, f in zip(q, off)]),)
        for k, m in meshes.items(): print(k, len(m[4]), len(m[0]), end='; ')
        os.makedirs(f'{PUB}/models', exist_ok=True); glb.write(f'{PUB}/models/soldier.glb', [(n, p, h) for n, p, h, _ in B], meshes); print('\nglb', os.path.getsize(f'{PUB}/models/soldier.glb'))
