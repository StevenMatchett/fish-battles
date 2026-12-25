"""Cuts the tunic and trousers out of the CC0 helper mesh, eases them outwards and drops them on the body with
Blender's cloth solver, so the folds are real ones. Saves <out>/<garment>.npz: low-res rest and draped cages plus the dense drape."""
import bpy, bmesh, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, rig, bl
from scipy.spatial import cKDTree
OUT = os.environ.get('SOL_OUT', '/tmp/sol'); os.makedirs(OUT, exist_ok=True)
BELT = 1.035

def sub(V, F, keep):
    F = [f for f, k in zip(F, keep) if k]; u = np.unique(np.concatenate(F)); m = {v: i for i, v in enumerate(u)}
    return V[u], [[m[i] for i in f] for f in F], u

def bm_of(V, F):
    b = bmesh.new(); vs = [b.verts.new(v) for v in bl.B(V)]
    for f in F: b.faces.new([vs[i] for i in f])
    b.normal_update(); return b
def cut(b, y, keep_above):
    bmesh.ops.bisect_plane(b, geom=b.verts[:] + b.edges[:] + b.faces[:], plane_co=(0, 0, y), plane_no=(0, 0, 1), dist=.004, clear_inner=keep_above, clear_outer=not keep_above)
def out(b):
    b.verts.index_update(); b.normal_update()
    return bl.G([v.co[:] for v in b.verts]), [[v.index for v in f.verts] for f in b.faces], bl.G([v.normal[:] for v in b.verts])

def smoothstep(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def garments():
    d = mh.data(); B_, V, eye, raw, dz = rig.bones()
    TV, TF, tu = sub(V, d['F'], d['G'] == 'helper-tights'); BV, BF, _ = sub(V, d['F'], d['G'] == 'body')
    b = bm_of(TV, TF); cut(b, BELT, True); cut(b, 1.505, False)
    # drop the neck tube above the collar line but keep the shoulders
    P, F, N = out(b); b.free()
    arm = smoothstep(.17, .3, np.abs(P[:, 0]))
    # distance along the arm for the cuff
    wr = np.abs(P[:, 0]) > .455
    ease = .013 + .008 * arm + .006 * smoothstep(1.35, 1.15, P[:, 1]) * (1 - arm)
    ease[wr] = .009
    R = P + N * ease[:, None]
    # the skirt of the tunic: rings hung from the belt line
    ring = np.where(np.abs(P[:, 1] - BELT) < .002)[0]; c = np.array([0, .06])
    ang = np.arctan2(P[ring, 2] - c[1], P[ring, 0]); ring = ring[np.argsort(ang)]; ang = np.sort(ang); n = len(ring)
    hipv = BV[(BV[:, 1] < BELT) & (BV[:, 1] > .74) & (np.abs(BV[:, 0]) < .3)]
    ha = np.arctan2(hipv[:, 2] - c[1], hipv[:, 0]); hr = np.hypot(hipv[:, 2] - c[1], hipv[:, 0])
    R2, F2, last = [], [], ring; base = len(P); rows = np.linspace(BELT, .79, 9)[1:]
    # tunic faces wind outwards; find the direction from an existing face
    prev = np.hypot(R[ring, 0], R[ring, 2] - c[1])
    for k, y in enumerate(rows):
        rad = np.zeros(n)
        for i, a in enumerate(ang):
            near = (np.abs(np.angle(np.exp(1j * (ha - a)))) < .22) & (hipv[:, 1] > y - .03) & (hipv[:, 1] < y + .09)
            rad[i] = (hr[near]).max() if near.any() else 0
        rad = np.maximum(rad + .024 + .012 * (k / len(rows)), prev * .995); rad = (np.roll(rad, 1) + rad * 2 + np.roll(rad, -1)) / 4; prev = rad
        R2.append(np.stack([np.cos(ang) * rad, np.full(n, y), np.sin(ang) * rad + c[1]], 1))
        cur = np.arange(n) + base + k * n
        for i in range(n): j = (i + 1) % n; F2.append([last[i], last[j], cur[j], cur[i]])
        last = cur
    R = np.concatenate([R] + R2); F = F + [list(map(int, f)) for f in F2]
    pin = np.zeros(len(R)); hem = R[:, 1]
    pin[np.abs(R[:, 1] - BELT) < .002] = 1
    pin[(R[:, 1] > 1.485) & (np.abs(R[:, 0]) < .12)] = 1
    pin[np.abs(R[:, 0]) > .468] = 1
    # belt pulls the waist in
    w = np.exp(-((R[:, 1] - BELT) / .02) ** 2) * (np.abs(R[:, 0]) < .3); R[:, 0] *= 1 - .025 * w; R[:, 2] = c[1] + (R[:, 2] - c[1]) * (1 - .025 * w)
    yield 'tunic', R, F, pin, BV, BF, dict(shrink=-.022, frames=30, bend=9, cuts=2)

    b = bm_of(TV, TF); cut(b, 1.05, False); cut(b, .3, True); P, F, N = out(b); b.free()
    y = P[:, 1]; ease = .008 + .02 * smoothstep(.98, .8, y) * smoothstep(.3, .46, y)
    R = P + N * ease[:, None]
    pin = ((y > 1.03) | (y < .315)).astype(float)
    yield 'trousers', R, F, pin, BV, BF, dict(shrink=-.05, frames=34, bend=.8, cuts=3)

def drape(name, R, F, pin, BV, BF, shrink, frames, bend, cuts):
    bl.reset(); sc = bpy.context.scene
    body = bl.mesh('body', BV, BF); m = body.modifiers.new('c', 'COLLISION'); body.collision.thickness_outer = .004; body.collision.cloth_friction = 12
    if name == 'tunic' and os.path.exists(f'{OUT}/trousers.npz'): # hangs over the trousers
        z = np.load(f'{OUT}/trousers.npz'); t = bl.mesh('t', z['hi'], [[i for i in f if i >= 0] for f in z['hi_f']]); t.modifiers.new('c', 'COLLISION'); t.collision.thickness_outer = .004; t.collision.cloth_friction = 10
    b = bm_of(R, F); bmesh.ops.recalc_face_normals(b, faces=b.faces[:])
    lay = b.verts.layers.float.new('pin'); b.verts.ensure_lookup_table()
    for v, p in zip(b.verts, pin): v[lay] = p
    low_f = [[v.index for v in f.verts] for f in b.faces]
    bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=cuts, use_grid_fill=True, smooth=0)
    me = bpy.data.meshes.new(name); b.to_mesh(me); 
    b.verts.ensure_lookup_table(); pv = np.array([v[lay] for v in b.verts]); b.free()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    g = o.vertex_groups.new(name='pin')
    for i in np.where(pv > .55)[0]: g.add([int(i)], 1, 'REPLACE')
    rng = np.random.default_rng(3); co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co)
    me.vertices.foreach_set('co', co + rng.normal(0, .0006, len(co)).astype(np.float32))
    c = o.modifiers.new('cloth', 'CLOTH'); s = c.settings
    s.quality = 7; s.mass = .25; s.tension_stiffness = s.compression_stiffness = 14; s.shear_stiffness = 6; s.bending_stiffness = bend; s.air_damping = 2
    s.tension_damping = s.compression_damping = 8; s.shear_damping = 6; s.bending_damping = .6
    s.vertex_group_mass = 'pin'; s.pin_stiffness = 1; s.shrink_min = shrink; s.shrink_max = shrink
    c.collision_settings.collision_quality = 3; c.collision_settings.distance_min = .003; c.collision_settings.use_self_collision = False; c.collision_settings.self_distance_min = .003
    c.point_cache.frame_start = 1; c.point_cache.frame_end = frames; sc.frame_end = frames
    for f in range(1, frames + 1): sc.frame_set(f)
    P = bl.coords(o); n = len(R)
    dense = [list(p.vertices) for p in me.polygons]
    print(name, 'low', n, len(low_f), 'dense', len(P), 'moved', np.abs(P[:n] - R).max(), flush=True)
    np.savez_compressed(f'{OUT}/{name}.npz', rest=R, low_f=np.array([f + [-1] * (5 - len(f)) if len(f) < 5 else f[:5] for f in low_f]), hi=P, hi_f=np.array([f if len(f) == 4 else f + [-1] * (4 - len(f)) for f in dense if len(f) < 5]), n=n)

if __name__ == '__main__':
    only = sys.argv[1:]
    for g in list(garments())[::-1]: # trousers first
        if not only or g[0] in only: drape(*g[:6], **g[6])
