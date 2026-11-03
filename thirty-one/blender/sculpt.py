"""SDF sculpting: organic models described as smooth-blended distance fields, meshed with surface
nets, decimated, then re-projected. Vertex normals come from the field's gradient, so a few
thousand triangles shade like a dense sculpt. Colors are exact curves cut into the mesh (paint
layers); soft shading (ambient occlusion, blush) goes in vertex colors, which multiply the
material color -- so the client can still re-tint any material.
"""
import math
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

F = np.float32


# ------------------------------------------------------------------ primitives: f(P[N,3]) -> d[N]
def _xf(c, rot):
    """Move P into a primitive's local frame (rot = XYZ euler degrees)."""
    c = np.array(c, F)
    if not rot or not any(rot):
        return lambda P: P - c
    a, b, g = (math.radians(x) for x in rot)
    ca, sa, cb, sb, cg, sg = math.cos(a), math.sin(a), math.cos(b), math.sin(b), math.cos(g), math.sin(g)
    Rx = np.array([[1, 0, 0], [0, ca, -sa], [0, sa, ca]], F)
    Ry = np.array([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]], F)
    Rz = np.array([[cg, -sg, 0], [sg, cg, 0], [0, 0, 1]], F)
    R = Rz @ Ry @ Rx
    return lambda P: (P - c) @ R  # row vectors: multiply by R == apply R^-1


def ell(c, r, rot=None):
    """Ellipsoid (r may be a number)."""
    r = np.array((r, r, r) if isinstance(r, (int, float)) else r, F)
    X = _xf(c, rot)
    def f(P):
        q = X(P)
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)
    return f


def cap(a, b, ra, rb=None):
    """Capsule from a to b, radius tapering ra -> rb."""
    a, b = np.array(a, F), np.array(b, F)
    rb = ra if rb is None else rb
    ab = b - a
    L2 = float(ab @ ab) or 1e-9
    def f(P):
        pa = P - a
        t = np.clip(pa @ ab / L2, 0, 1)
        return np.linalg.norm(pa - t[:, None] * ab, axis=1) - (ra + (rb - ra) * t)
    return f


def path(pts, ra, rb=None):
    """Tapered capsule chain through pts."""
    rb = ra if rb is None else rb
    n = len(pts) - 1
    parts = [cap(pts[i], pts[i + 1], ra + (rb - ra) * i / n, ra + (rb - ra) * (i + 1) / n) for i in range(n)]
    def f(P):
        d = parts[0](P)
        for g in parts[1:]:
            d = np.minimum(d, g(P))
        return d
    return f


def box(c, size, r=0.0, rot=None):
    """Rounded box; size = full extents."""
    h = np.array(size, F) / 2 - r
    X = _xf(c, rot)
    def f(P):
        q = np.abs(X(P)) - h
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
    return f


def plane(n, h):
    """Half-space: inside where dot(P, n) > h."""
    n = np.array(n, F) / np.linalg.norm(n)
    return lambda P: h - P @ n


def lens(c, w, h, tilt=0.0, depth=(-1.0, 1.0)):
    """Almond in the XZ plane (half width w, half height h, tilt degrees), extruded along Y."""
    R = (w * w + h * h) / (2 * h)
    off = R - h
    ct, st = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    cx, cy, cz = c
    def f(P):
        x, z = P[:, 0] - cx, P[:, 2] - cz
        u, v = x * ct + z * st, -x * st + z * ct
        d = np.maximum(np.hypot(u, v + off), np.hypot(u, v - off)) - R
        y = P[:, 1] - cy
        return np.maximum(d, np.maximum(depth[0] - y, y - depth[1]))
    return f


def mirror(f):
    """Reflect across x=0 (both sides from one definition)."""
    def g(P):
        Q = P.copy()
        Q[:, 0] = np.abs(Q[:, 0])
        return f(Q)
    return g


def both(fn):
    """fn(side) -> f for side=+1,-1, unioned."""
    a, b = fn(1), fn(-1)
    return lambda P: np.minimum(a(P), b(P))


def inter(*fs, k=0.0):
    def f(P):
        d = fs[0](P)
        for g in fs[1:]:
            d = smax(d, g(P), k)
        return d
    return f


def bend(f, cz=0.0):
    """Curve a shape: z shifted by cz*x^2 (a smile is cz > 0)."""
    def g(P):
        Q = P.copy()
        Q[:, 2] -= cz * Q[:, 0] ** 2
        return f(Q)
    return g


def smin(a, b, k):
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------ meshing
def surface_nets(D, org, h):
    """D: field on a grid (x,y,z). Returns (verts, quads)."""
    nx, ny, nz = D.shape
    neg = D < 0
    cell = lambda a, b, c: (a * (ny - 1) + b) * (nz - 1) + c
    n = (nx - 1) * (ny - 1) * (nz - 1)
    acc = np.zeros((n, 3), np.float64)
    cnt = np.zeros(n, np.int32)
    idx = np.indices(D.shape, dtype=np.int32)
    for ax in range(3):
        s0 = [slice(None)] * 3
        s1 = [slice(None)] * 3
        s0[ax] = slice(0, -1)
        s1[ax] = slice(1, None)
        s0, s1 = tuple(s0), tuple(s1)
        m = neg[s0] != neg[s1]
        I = [idx[i][s0][m] for i in range(3)]
        d0, d1 = D[s0][m], D[s1][m]
        t = d0 / (d0 - d1)
        pos = np.stack([I[i] + (t if i == ax else 0) for i in range(3)], 1)
        others = [i for i in range(3) if i != ax]
        for da in (0, -1):
            for db in (0, -1):
                J = list(I)
                J[others[0]] = I[others[0]] + da
                J[others[1]] = I[others[1]] + db
                ok = (J[0] >= 0) & (J[1] >= 0) & (J[2] >= 0) & (J[0] < nx - 1) & (J[1] < ny - 1) & (J[2] < nz - 1)
                c = cell(J[0][ok], J[1][ok], J[2][ok])
                # the cell's vertex is the mean of its crossings, in grid units
                np.add.at(acc, c, pos[ok])
                np.add.at(cnt, c, 1)
    act = np.nonzero(cnt)[0]
    remap = -np.ones(n, np.int64)
    remap[act] = np.arange(len(act))
    V = acc[act] / cnt[act][:, None] * h + org
    quads = []
    for ax in range(3):
        s0 = [slice(None)] * 3
        s1 = [slice(None)] * 3
        s0[ax] = slice(0, -1)
        s1[ax] = slice(1, None)
        s0, s1 = tuple(s0), tuple(s1)
        m = neg[s0] != neg[s1]
        I = [idx[i][s0][m] for i in range(3)]
        u, v = [i for i in range(3) if i != ax]
        ok = (I[u] >= 1) & (I[v] >= 1) & (I[u] < D.shape[u] - 1) & (I[v] < D.shape[v] - 1)
        I = [a[ok] for a in I]
        def C(du, dv):
            J = list(I)
            J[u] = I[u] + du
            J[v] = I[v] + dv
            return remap[cell(J[0], J[1], J[2])]
        quads.append(np.stack([C(-1, -1), C(0, -1), C(0, 0), C(-1, 0)], 1))
    return V.astype(F), np.concatenate(quads)


def field_grid(fn, lo, hi, h):
    """Sample fn on a grid, coarse first, so the fine field is only computed near the surface."""
    lo, hi = np.array(lo, F), np.array(hi, F)
    S = 4
    n = (np.ceil((hi - lo) / h).astype(int) + 1)
    n = ((n - 1) // S + 1) * S + 1  # a whole number of coarse cells
    cn = (n - 1) // S + 1
    ax = [lo[i] + np.arange(cn[i], dtype=F) * h * S for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3)
    C = fn(G).reshape(cn)
    band = h * S * 3.0  # fields here aren't exact: stay generous
    # a coarse cell is active if any of its corners is near the surface
    near = np.abs(C) < band
    act = near[:-1, :-1, :-1] | near[1:, :-1, :-1] | near[:-1, 1:, :-1] | near[:-1, :-1, 1:] | near[1:, 1:, :-1] | near[1:, :-1, 1:] | near[:-1, 1:, 1:] | near[1:, 1:, 1:]
    # everything else: nearest coarse sign, far from zero
    D = np.repeat(np.repeat(np.repeat(np.where(C < 0, -band, band), S, 0), S, 1), S, 2)[:n[0], :n[1], :n[2]]
    I = np.argwhere(act)
    sub = np.stack(np.meshgrid(*[np.arange(S + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    pts = (I[:, None, :] * S + sub[None, :, :]).reshape(-1, 3)
    pts = np.unique(pts, axis=0)
    D[pts[:, 0], pts[:, 1], pts[:, 2]] = fn(lo + pts.astype(F) * h)
    return D, lo, n


def _decimate(V, T, ratio, keep=None):
    """keep: per-vertex 0..1, where 1 resists collapsing (faces get more triangles than backs of heads)."""
    me = bpy.data.meshes.new('tmp')
    me.from_pydata(V.tolist(), [], T.tolist())
    ob = bpy.data.objects.new('tmp', me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE')
    mod.ratio = ratio
    if keep is not None:
        vg = ob.vertex_groups.new(name='keep')
        for i, w in enumerate(keep.tolist()):
            vg.add([i], 0.3 + 0.4 * w, 'REPLACE')  # 0 would lock a vertex outright
        mod.vertex_group = 'keep'
        mod.invert_vertex_group = True  # by default a heavier vertex collapses sooner
        mod.vertex_group_factor = 1.0
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    res = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    res.calc_loop_triangles()
    Vn = np.zeros(len(res.vertices) * 3, F)
    res.vertices.foreach_get('co', Vn)
    Tn = np.zeros(len(res.loop_triangles) * 3, np.int32)
    res.loop_triangles.foreach_get('vertices', Tn)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    bpy.data.meshes.remove(res)
    return Vn.reshape(-1, 3), Tn.reshape(-1, 3)


def _cut(V, T, g):
    """Split triangles along g(V)=0 so a color boundary is a clean line, not a staircase."""
    gv = g(V)
    neg = gv[T] < 0
    mix = neg.any(1) & ~neg.all(1)
    if not mix.any():
        return V, T
    keep = [T[~mix]]
    extra, added, cache = [], [], {}
    n0 = len(V)
    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in cache:
            t = gv[a] / (gv[a] - gv[b])
            cache[key] = n0 + len(added)
            added.append(V[a] + (V[b] - V[a]) * t)
        return cache[key]
    for tri, ng in zip(T[mix].tolist(), neg[mix].tolist()):
        # rotate so vertex 0 is alone on its side
        i = 0 if ng[1] == ng[2] else (1 if ng[0] == ng[2] else 2)
        a, b, c = tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]
        ab, ac = mid(a, b), mid(a, c)
        extra += [(a, ab, ac), (ab, b, c), (ab, c, ac)]
    return np.concatenate([V, np.array(added, F)]), np.concatenate(keep + [np.array(extra, np.int32)])


_DIRS = None


def _ao_dirs(n=28):
    global _DIRS
    if _DIRS is None:
        # cosine-weighted hemisphere, Fibonacci spiral
        ga = math.pi * (3 - 5 ** 0.5)
        _DIRS = [(math.sqrt((i + 0.5) / n) * math.cos(i * ga), math.sqrt((i + 0.5) / n) * math.sin(i * ga), math.sqrt(1 - (i + 0.5) / n)) for i in range(n)]
    return _DIRS


def bake_ao(V, N, T, extra=(), dist=0.22):
    """Per-vertex ambient occlusion by ray casting (1 = open, 0 = fully buried)."""
    if extra:
        vs, ts, off = [V], [T], len(V)
        for (v2, t2) in extra:
            vs.append(v2)
            ts.append(t2 + off)
            off += len(v2)
        Vb, Tb = np.concatenate(vs), np.concatenate(ts)
    else:
        Vb, Tb = V, T
    tree = BVHTree.FromPolygons(Vb.tolist(), Tb.tolist(), all_triangles=True)
    dirs = _ao_dirs()
    out = np.ones(len(V), F)
    for i, (p, n) in enumerate(zip(V.tolist(), N.tolist())):
        n = Vector(n)
        t1 = n.orthogonal().normalized()
        t2 = n.cross(t1)
        o = Vector(p) + n * 0.002
        vis = 0.0
        for (x, y, z) in dirs:
            hit = tree.ray_cast(o, t1 * x + t2 * y + n * z, dist)
            if hit[0] is None:
                vis += 1.0
            else:
                vis += min(1.0, hit[3] / dist) ** 0.5 * 0.7  # far hits only shade a little
        out[i] = vis / len(dirs)
    return out


# ------------------------------------------------------------------ the sculpture
class Sculpt:
    def __init__(s, name, base, lo, hi, voxel=0.004, tris=5000):
        s.name, s.base, s.lo, s.hi, s.h, s.tris = name, base, lo, hi, voxel, tris
        s.ops = []      # field operations, in order
        s.layers = []   # (f, material): later layers paint over earlier ones
        s.soft = []     # (f, rgb, width): soft vertex-color multiply where f < 0
        s.ao = 0.9
        s.detail = []   # regions that keep more triangles

    def add(s, f, mat=None, k=0.02, grow=None):
        """Union with blend radius k. mat paints this shape's surface."""
        s.ops.append(('add', f, k))
        if mat:
            g = 0.25 * k + 0.0015 if grow is None else grow
            s.layers.append((lambda P, f=f, g=g: f(P) - g, mat))
        return s

    def cut(s, f, k=0.01, mat=None, grow=0.002):
        """Subtract with blend radius k. mat paints the carved surface (a hollow, a lid edge)."""
        s.ops.append(('cut', f, k))
        if mat:
            s.layers.append((lambda P, f=f, g=grow: f(P) - g, mat))
        return s

    def clip(s, f, k=0.0):
        """Intersect everything so far with f."""
        s.ops.append(('and', f, k))
        return s

    def paint(s, f, mat):
        s.layers.append((f, mat))
        return s

    def disp(s, fn):
        """fn(P) -> offset added to the field so far (+ = dents in, - = bulges out); shapes added later sit on top."""
        s.ops.append(('disp', fn, 0))
        return s

    def shade(s, f, rgb, width=0.03):
        """Soft color multiply: full rgb inside f, fading out over width."""
        s.soft.append((f, np.array(rgb, F), width))
        return s

    def field(s, P):
        d = np.full(len(P), 1e3, F)
        for (kind, f, k) in s.ops:
            if kind == 'add':
                d = smin(d, f(P), k)
            elif kind == 'cut':
                d = smax(d, -f(P), k)
            elif kind == 'disp':
                d = d + f(P)
            else:
                d = smax(d, f(P), k)
        return d

    def _grad(s, P, e=None):
        e = e or s.h * 0.75
        G = np.empty_like(P)
        for i in range(3):
            A, B = P.copy(), P.copy()
            A[:, i] += e
            B[:, i] -= e
            G[:, i] = s.field(A) - s.field(B)
        return G / np.maximum(np.linalg.norm(G, axis=1, keepdims=True), 1e-9)

    def _project(s, V, n=2):
        for _ in range(n):
            V = V - s._grad(V) * np.clip(s.field(V), -s.h * 2, s.h * 2)[:, None]
        return V

    def mesh(s):
        """-> V, T (triangles, outward), M (material name per triangle)."""
        D, org, _ = field_grid(s.field, s.lo, s.hi, s.h)
        V, Q = surface_nets(D, org, s.h)
        del D
        T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
        if len(T) > s.tris:
            keep = None
            if s.detail:
                d = np.minimum.reduce([f(V) for f in s.detail])
                keep = 1 - smoothstep(0, 0.012, d)
            V, T = _decimate(V, T, s.tris / len(T), keep)
        V = s._project(V)
        for (f, m) in s.layers:
            if m != s.base:
                V, T = _cut(V, T, f)
        # consistent winding: triangle normal agrees with the field's gradient
        a, b, c = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
        n = np.cross(b - a, c - a)
        flip = (n * s._grad((a + b + c) / 3)).sum(1) < 0
        T[flip] = T[flip][:, [0, 2, 1]]
        M = np.array([s.base] * len(T), dtype=object)
        for (f, m) in s.layers:
            M[f(V)[T].mean(1) < 0] = m  # after cutting, a triangle's corners are all on one side
        return V.astype(F), T, M

    def colors(s, V, N, T, occ=()):
        ao = bake_ao(V, N, T, occ)
        ao = np.clip(ao / np.percentile(ao, 90), 0, 1)  # an open surface should stay its true color
        ao = 1 - (1 - ao) * s.ao
        # shadows run warm rather than gray
        C = np.stack([ao ** 0.82, ao ** 1.02, ao ** 1.1], 1)
        for (f, rgb, w) in s.soft:
            t = (1 - smoothstep(0, w, f(V)))[:, None]
            C = C * (1 + (rgb[None, :] - 1) * t)
        return C

    def build(s, origin=None, occ=(), share=None):
        """Make a Blender object; (V, T) of this mesh are kept in s.geo for others' occlusion."""
        V, T, M = s.mesh()
        N = s._grad(V)
        C = s.colors(V, N, T, occ)
        s.geo = (V.copy(), T.copy())
        org = np.array(origin or (0, 0, 0), F)
        me = bpy.data.meshes.new(s.name)
        me.from_pydata((V - org).tolist(), [], T.tolist())
        names = []
        for m in M.tolist():
            if m not in names:
                names.append(m)
        for nm in names:
            me.materials.append(bpy.data.materials[nm])
        ix = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [ix[m] for m in M.tolist()])
        me.polygons.foreach_set('use_smooth', [True] * len(T))
        me.update()
        me.normals_split_custom_set_from_vertices(N.tolist())
        col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        col.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1), F)], 1).ravel())
        ob = bpy.data.objects.new(s.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = tuple(org)
        return ob


def attach(root, key, suffix, ob):
    """Parent a mesh to root as the animated child '<key>__<suffix>'."""
    ob.name = ob.data.name = f"{key}__{suffix}"
    ob.parent = root
    ob.location = Vector(ob.location) - Vector(root.location)
    return ob


def flat(f, sy, y0=0.0):
    """Squash a shape along Y about y0 (ears, patches)."""
    def g(P):
        Q = P.copy()
        Q[:, 1] = y0 + (Q[:, 1] - y0) / sy
        return f(Q) * sy
    return g


def groove(pts, r, y0, y1):
    """A line drawn in the XZ plane, r thick, extruded along Y from y0 to y1: draws on any surface."""
    A = np.array([(p[0], p[1]) for p in pts], F)
    def f(P):
        q = P[:, [0, 2]]
        d = np.full(len(P), 1e3, F)
        for a, b in zip(A[:-1], A[1:]):
            ab = b - a
            t = np.clip((q - a) @ ab / float(ab @ ab), 0, 1)
            d = np.minimum(d, np.linalg.norm(q - a - t[:, None] * ab, axis=1))
        return np.maximum(d - r, np.maximum(y0 - P[:, 1], P[:, 1] - y1))
    return f


def outside(f):
    return lambda P: -f(P)


def union(*fs):
    def f(P):
        d = fs[0](P)
        for g in fs[1:]:
            d = np.minimum(d, g(P))
        return d
    return f


def torus(R, r, c, tilt=0.0):
    """Ring around Z through c, tilted about X."""
    X = _xf(c, (tilt, 0, 0))
    def f(P):
        q = X(P)
        return np.hypot(np.hypot(q[:, 0], q[:, 1]) - R, q[:, 2]) - r
    return f
