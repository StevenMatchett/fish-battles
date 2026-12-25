"""Hard-surface modelling helpers for the weapons (raw game axes: x right, y up, -z forward, metres).
Every helper adds one bpy object with metric UVs plus face attributes: mid (material), pid (part), grp (node)."""
import bpy, bmesh, math
import numpy as np
from mathutils import Matrix, Vector

MATS = ['wood', 'blued', 'phos', 'bright', 'paint', 'brass', 'leather', 'bakelite', 'black', 'glass', 'lens', 'white']
parts = []   # dicts: name, mat, grp, tint, detail, tex (texel density)
_objs = []


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts.clear(); _objs.clear()


def pchip(xs, ys, x):
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(np.asarray(xs, float), np.asarray(ys, float))(x)


def finish(bm, name, mat, grp='body', tex=1.0, detail=None, tint=(1, 1, 1), uv=True, rot=None, at=None, sharp=35, smooth=True, about=None, **kw):
    """bmesh -> object. rot/at: applied to vertices. Smart-projects UVs unless the caller already made them."""
    if rot or at:
        m = Matrix.Translation(at or (0, 0, 0))
        for ax, a in (rot or []):
            m = m @ Matrix.Rotation(a, 4, ax)
        if about:
            m = m @ Matrix.Translation([-c for c in about])
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        if m.determinant() < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
    pid = len(parts) + 1
    parts.append(dict(name=name, mat=mat, grp=grp, detail=detail, tint=tint, **kw))
    bm.normal_update()
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp)
    for f in bm.faces:
        f.smooth = smooth
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    area = sum(f.calc_area() for f in bm.faces)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if uv:
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        me.uv_layers.new(name='UVMap')
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.003, area_weight=0.3, scale_to_bounds=False, correct_aspect=False)
        bpy.ops.object.mode_set(mode='OBJECT')
        uvs = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uvs); uvs = uvs.reshape(-1, 2)
        a = 0
        for p in me.polygons:
            q = uvs[p.loop_start:p.loop_start + p.loop_total]
            a += abs(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - q[:, 1] * np.roll(q[:, 0], -1))) / 2
        uvs *= math.sqrt(area / max(a, 1e-12)) * tex
        me.uv_layers[0].data.foreach_set('uv', uvs.ravel())
    elif tex != 1:
        uvs = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uvs)
        me.uv_layers[0].data.foreach_set('uv', uvs * tex)
    for k, v in (('mid', MATS.index(mat)), ('pid', pid)):
        at_ = me.attributes.new(k, 'INT', 'FACE'); at_.data.foreach_set('value', [v] * len(me.polygons))
    at_ = me.attributes.new('grpname', 'STRING', 'FACE') if False else None
    o['grp'] = grp
    _objs.append(o)
    return o


# ---------------------------------------------------------------- revolved
def chamfer(profile, b, minang=22):
    out = [profile[0]]
    for i in range(1, len(profile) - 1):
        p0, p, p1 = (np.array(q[:2], float) for q in profile[i - 1:i + 2])
        a, c = p0 - p, p1 - p
        la, lc = np.linalg.norm(a), np.linalg.norm(c)
        if la < 1e-9 or lc < 1e-9: continue
        ang = math.degrees(math.acos(np.clip(np.dot(a, c) / la / lc, -1, 1)))
        if 180 - ang < minang: out.append(tuple(p)); continue
        k = min(b, la * 0.4, lc * 0.4)
        out += [tuple(p + a / la * k), tuple(p + c / lc * k)]
    return out + [profile[-1]]


def lathe(name, mat, profile, seg=28, at=(0, 0, 0), axis='z', b=0.0008, chunk=0.26, rot=None, **kw):
    """profile: (z, r) pairs along the axis, from -z to +z. Revolved round z, optional axis swap, then moved."""
    pr = chamfer([tuple(p) for p in profile], b) if b else list(profile)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    rings = []
    for z, r in pr:
        rings.append([bm.verts.new((0, 0, z))] if r < 1e-6 else [bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    off = 0.0; cur = None; start = 0; v = 0.0; rr = 0.0
    for k in range(len(pr) - 1):
        (z0, r0), (z1, r1) = pr[k], pr[k + 1]
        L = math.hypot(z1 - z0, r1 - r0)
        disc = abs(r1 - r0) > 1.6 * abs(z1 - z0)
        cls = 'd' if disc else 'c'
        if cls != cur or (cls == 'c' and v - start > chunk) or disc:
            off += 1.0; cur = cls; start = v
            rr = max(q[1] for q in pr[k:k + 6]) if cls == 'c' else 0
            if cls == 'c':  # radius for this chunk
                rr = max(r0, r1); vv = v; j = k
                while j < len(pr) - 1 and vv - start <= chunk and abs(pr[j + 1][1] - pr[j][1]) <= 1.6 * abs(pr[j + 1][0] - pr[j][0]):
                    rr = max(rr, pr[j][1], pr[j + 1][1]); vv += math.hypot(pr[j + 1][0] - pr[j][0], pr[j + 1][1] - pr[j][1]); j += 1
        A, B = rings[k], rings[k + 1]
        for i in range(seg):
            j = (i + 1) % seg
            def uvof(which, ii):
                if disc:
                    r = r0 if which == 0 else r1
                    return (off + r * math.cos(2 * math.pi * ii / seg), r * math.sin(2 * math.pi * ii / seg))
                return (off + 2 * math.pi * rr * ii / seg, v + (0 if which == 0 else L))
            vs = []
            if len(A) == 1 and len(B) == 1: continue
            if len(A) == 1: vs = [(A[0], uvof(0, i + 0.5)), (B[j], uvof(1, i + 1)), (B[i], uvof(1, i))]
            elif len(B) == 1: vs = [(A[i], uvof(0, i)), (A[j], uvof(0, i + 1)), (B[0], uvof(1, i + 0.5))]
            else: vs = [(A[i], uvof(0, i)), (A[j], uvof(0, i + 1)), (B[j], uvof(1, i + 1)), (B[i], uvof(1, i))]
            f = bm.faces.new([q[0] for q in vs])
            for lo, q in zip(f.loops, vs): lo[uvl].uv = q[1]
        v += L
    m = Matrix.Identity(4)
    if axis == 'x': m = Matrix.Rotation(math.pi / 2, 4, 'Y')
    if axis == 'y': m = Matrix.Rotation(-math.pi / 2, 4, 'X')
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    kw.setdefault('uv', False)
    kw.setdefault('axis3', (at, axis))
    return finish(bm, name, mat, rot=rot, at=at, **kw)


# ---------------------------------------------------------------- lofted (stocks, grips)
def loft(name, mat, zs, top, bot, width, nu=2.3, nl=2.3, m=28, rings=40, axis='z', xoff=0, cap=0.004, bias=None, **kw):
    """Side outlines top/bot = [(z,y)..], width = [(z,w)..]; superellipse sections with exponents nu (upper) nl (lower), numbers or [(z,n)..]."""
    f = lambda d, z: float(pchip([p[0] for p in d], [p[1] for p in d], z)) if isinstance(d, (list, tuple)) else d
    z0, z1 = zs
    # rounded ends: extra shrunken rings
    ts = np.linspace(0, 1, rings)
    zz = [(z0 + (z1 - z0) * t, 1.0) for t in ts]
    L = abs(z1 - z0); s = np.sign(z1 - z0)
    if cap:
        c = [(0.0, 1 - 0.0), ]
        head = [(z0 + s * cap * (1 - math.cos(a)), 1, cap * (1 - math.sin(a))) for a in (0.0, math.pi / 5, math.pi / 2.6)]
        tail = [(z1 - s * cap * (1 - math.cos(a)), 1, cap * (1 - math.sin(a))) for a in (math.pi / 2.6, math.pi / 5, 0.0)]
        mid = [(z, 1, 0) for z, _ in zz if abs(z - z0) > cap * 1.2 and abs(z - z1) > cap * 1.2]
        zz = head + mid + tail
    else:
        zz = [(z, 1, 0) for z, _ in zz]
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    rows = []; uvrows = []
    v = 0; prev = None
    for z, _, inset in zz:
        yt, yb, w, a, b_ = f(top, z), f(bot, z), f(width, z), f(nu, z), f(nl, z)
        cy = (yt + yb) / 2; hy = (yt - yb) / 2 - inset; hw = w / 2 - inset
        pts = []
        dens = np.linspace(0, 2 * math.pi, 400, endpoint=False) - math.pi / 2
        n = np.where(np.sin(dens) >= 0, a, b_)
        X = np.sign(np.cos(dens)) * np.abs(np.cos(dens)) ** (2 / n) * hw
        Y = np.sign(np.sin(dens)) * np.abs(np.sin(dens)) ** (2 / n) * hy
        P = np.stack([X, Y], 1); Pc = np.vstack([P, P[:1]])
        d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Pc, axis=0), axis=1))]
        want = np.linspace(0, d[-1], m, endpoint=False)
        X = np.interp(want, d, Pc[:, 0]); Y = np.interp(want, d, Pc[:, 1])
        rows.append([bm.verts.new((xoff + x, cy + y, z)) for x, y in zip(X, Y)])
        if prev is not None: v += math.hypot(z - prev[0], ((yt - prev[1]) + (yb - prev[2])) / 2)
        prev = (z, yt, yb)
        uvrows.append((v, d[-1]))
    tot = v; ch = max(1, math.ceil(tot / 0.27)); cl = tot / ch
    flip = s < 0
    maxper = [max((p for vv, p in uvrows if c * cl - 0.02 <= vv <= (c + 1) * cl + 0.02), default=0.1) for c in range(ch)]
    for k in range(len(rows) - 1):
        c = min(ch - 1, int((uvrows[k][0] + uvrows[k + 1][0]) / 2 / cl))
        for i in range(m):
            j = (i + 1) % m
            q = [(rows[k][i], (c + maxper[c] * i / m * 1.0, uvrows[k][0])), (rows[k][j], (c + maxper[c] * (i + 1) / m, uvrows[k][0])),
                 (rows[k + 1][j], (c + maxper[c] * (i + 1) / m, uvrows[k + 1][0])), (rows[k + 1][i], (c + maxper[c] * i / m, uvrows[k + 1][0]))]
            if flip: q = q[::-1]
            fc = bm.faces.new([a[0] for a in q])
            for lo, a in zip(fc.loops, q): lo[uvl].uv = a[1]
    for r, fl in ((rows[0], not flip), (rows[-1], flip)):
        fc = bm.faces.new(r[::-1] if fl else r)
        for lo in fc.loops: lo[uvl].uv = (lo.vert.co.x + 40 + (3 if fl else 0), lo.vert.co.y)
    if axis == 'y':  # loft axis becomes -y (grips): local z -> -y, local y -> z (front = -)
        bmesh.ops.transform(bm, matrix=Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, -1, 0, 0), (0, 0, 0, 1))), verts=bm.verts)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    kw.setdefault('uv', False)
    return finish(bm, name, mat, **kw)


# ---------------------------------------------------------------- extruded side profiles
def rounded(outline, seg=4):
    """[(z,y[,r])] -> polygon with arc corners."""
    n = len(outline); out = []
    for i, p in enumerate(outline):
        r = p[2] if len(p) > 2 else 0
        P = np.array(p[:2], float)
        if not r: out.append(tuple(P)); continue
        a = np.array(outline[i - 1][:2], float) - P; b = np.array(outline[(i + 1) % n][:2], float) - P
        la, lb = np.linalg.norm(a), np.linalg.norm(b); a /= la; b /= lb
        half = math.acos(np.clip(np.dot(a, b), -1, 1)) / 2
        d = min(r / math.tan(half), la * 0.48, lb * 0.48); rr = d * math.tan(half)
        c = P + (a + b) / np.linalg.norm(a + b) * rr / math.sin(half)
        s0, s1 = P + a * d - c, P + b * d - c
        a0, a1 = math.atan2(s0[1], s0[0]), math.atan2(s1[1], s1[0])
        da = (a1 - a0 + math.pi) % (2 * math.pi) - math.pi
        for k in range(seg + 1):
            t = a0 + da * k / seg
            out.append((c[0] + rr * math.cos(t), c[1] + rr * math.sin(t)))
    return out


def _prism_bm(outline, x0, x1, seg=4):
    pts = rounded(outline, seg)
    bm = bmesh.new()
    A = [bm.verts.new((x0, y, z)) for z, y in pts]; B = [bm.verts.new((x1, y, z)) for z, y in pts]
    bm.faces.new(A); bm.faces.new(B[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        bm.faces.new((A[j], A[i], B[i], B[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _cut(bm, cutters):
    me = bpy.data.meshes.new('t'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('t', me); bpy.context.scene.collection.objects.link(o)
    cs = []
    for c in cutters:
        cm = bpy.data.meshes.new('c'); c.to_mesh(cm); c.free()
        co = bpy.data.objects.new('c', cm); bpy.context.scene.collection.objects.link(co); cs.append(co)
        md = o.modifiers.new('b', 'BOOLEAN'); md.object = co; md.operation = 'DIFFERENCE'; md.solver = 'EXACT'
    dg = bpy.context.evaluated_depsgraph_get()
    out = bmesh.new(); out.from_mesh(o.evaluated_get(dg).to_mesh())
    for x in cs + [o]: bpy.data.objects.remove(x)
    bmesh.ops.remove_doubles(out, verts=out.verts, dist=1e-5)
    bmesh.ops.dissolve_limit(out, angle_limit=0.02, verts=out.verts, edges=out.edges)
    return out


def bevel(bm, b, seg=2, ang=35):
    if not b: return bm
    bm.normal_update()
    es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(ang)]
    bmesh.ops.bevel(bm, geom=es, offset=b, segments=seg, profile=0.6, affect='EDGES', clamp_overlap=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-6)
    return bm


def cbox(x, y, z, w, h, d, rot=None):
    """Cutter: box."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    m = Matrix.Translation((x, y, z))
    for ax, a in (rot or []): m = m @ Matrix.Rotation(a, 4, ax)
    bmesh.ops.transform(bm, matrix=m @ Matrix.Diagonal((w, h, d, 1)), verts=bm.verts)
    return bm


def ccyl(x, y, z, r, l, axis='x', seg=16, r2=None, sz=1.0):
    """Cutter: cylinder (sz stretches it along z for oblong holes)."""
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r2 or r, depth=l)
    rot = {'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'z': Matrix.Identity(4)}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((1, 1, sz, 1)) @ rot, verts=bm.verts)
    return bm


def cprism(outline, x0, x1, seg=4):
    return _prism_bm(outline, x0, x1, seg)


def prism(name, mat, outline, w, x=0, b=0.0012, cuts=None, seg=4, bseg=2, **kw):
    bm = _prism_bm(outline, x - w / 2, x + w / 2, seg)
    if cuts: bm = _cut(bm, cuts)
    return finish(bevel(bm, b, bseg), name, mat, **kw)


def box(name, mat, x, y, z, w, h, d, b=0.0012, rot=None, cuts=None, bseg=2, **kw):
    bm = cbox(0, 0, 0, w, h, d)
    if cuts: bm = _cut(bm, cuts)
    return finish(bevel(bm, b, bseg), name, mat, rot=rot, at=(x, y, z), **kw)


def carve(o, cutters, b=0.0006, bseg=1, keepuv=False):
    """Boolean + bevel an existing part (re-unwraps it)."""
    i = _objs.index(o); p = parts[o.data.attributes['pid'].data[0].value - 1]
    bm = bmesh.new(); bm.from_mesh(o.data)
    pid = o.data.attributes['pid'].data[0].value
    for l in list(bm.loops.layers.uv): bm.loops.layers.uv.remove(l)
    for l in list(bm.faces.layers.int): bm.faces.layers.int.remove(l)
    for f in bm.faces: f.smooth = False
    bm2 = _cut(bm, cutters)
    if b:  # only bevel the freshly cut edges: sharper than 50 degrees
        bevel(bm2, b, bseg, 50)
    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    grp = o['grp']; bpy.data.objects.remove(o); _objs.pop(i)
    q = {k: v for k, v in p.items() if k not in ('name', 'mat', 'grp', 'detail', 'tint')}
    n = finish(bm2, p['name'], p['mat'], grp=grp, detail=p['detail'], tint=p['tint'], tex=p.get('tx', 1), **q)
    np_ = parts.pop(); parts[pid - 1] = np_
    n.data.attributes['pid'].data.foreach_set('value', [pid] * len(n.data.polygons))
    return n


def merge_prism(name, mat, bm, b=0.001, bseg=2, **kw):
    return finish(bevel(bm, b, bseg), name, mat, **kw)


# ---------------------------------------------------------------- swept wires and straps
def catmull(pts, n=8):
    P = np.array(pts, float); P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]]); out = []
    for i in range(1, len(P) - 2):
        for k in range(n):
            t = k / n; a, b, c, d = P[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [P[-2]])


def sweep(name, mat, pts, w, t=None, seg=10, smooth=0, closed=False, up=(1, 0, 0), b=0.0005, **kw):
    """t given: rectangle section, w along `up` and t across. Otherwise a round wire of radius w."""
    P = catmull(pts, smooth) if smooth else np.array(pts, float)
    n = len(P); bm = bmesh.new(); uvl = bm.loops.layers.uv.new('UVMap')
    if t is None: sec = [(w * math.cos(2 * math.pi * i / seg), w * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    else:
        h, q = w / 2, t / 2; c = min(b, q * 0.8)
        sec = [(-h + c, -q), (h - c, -q), (h, -q + c), (h, q - c), (h - c, q), (-h + c, q), (-h, q - c), (-h, -q + c)]
    m = len(sec); per = np.r_[0, np.cumsum([math.dist(sec[i], sec[(i + 1) % m]) for i in range(m)])]
    U = np.array(up, float); rows = []; vs = [0]
    for i in range(n):
        if closed: T = P[(i + 1) % n] - P[i - 1]
        else: T = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]
        T /= np.linalg.norm(T); A = U - T * np.dot(U, T); A /= np.linalg.norm(A); B = np.cross(T, A)
        rows.append([bm.verts.new(P[i] + A * a + B * b_) for a, b_ in sec])
        if i: vs.append(vs[-1] + np.linalg.norm(P[i] - P[i - 1]))
    if closed: vs.append(vs[-1] + np.linalg.norm(P[0] - P[-1]))
    for k in range(n if closed else n - 1):
        for i in range(m):
            j = (i + 1) % m; k1 = (k + 1) % n
            f = bm.faces.new((rows[k][i], rows[k][j], rows[k1][j], rows[k1][i]))
            for lo, uv in zip(f.loops, ((per[i], vs[k]), (per[i + 1], vs[k]), (per[i + 1], vs[k + 1]), (per[i], vs[k + 1]))):
                ch = int(vs[k] / 0.27); lo[uvl].uv = (uv[0] + ch, uv[1])
    if not closed:
        for r, o in ((rows[0], 50), (rows[-1], 51)):
            f = bm.faces.new(r[::-1] if o == 50 else r)
            for lo, s in zip(f.loops, sec[::-1] if o == 50 else sec): lo[uvl].uv = (o + s[0], s[1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    kw.setdefault('uv', False)
    return finish(bm, name, mat, sharp=50, **kw)


def screw(x, y, z, r=0.0035, axis='x', side=1, mat='blued', ang=0.4, h=0.0012, slot=True, grp='body', name='screw', **kw):
    """Slotted, domed screw head facing side*axis."""
    bm = bmesh.new()
    prof = [(r, -0.002), (r, h * 0.45), (r * 0.82, h * 0.85), (r * 0.45, h)]
    seg = 16; rows = []
    for rr, zz in prof: rows.append([bm.verts.new((rr * math.cos(2 * math.pi * i / seg), rr * math.sin(2 * math.pi * i / seg), zz)) for i in range(seg)])
    for k in range(len(rows) - 1):
        for i in range(seg): bm.faces.new((rows[k][i], rows[k][(i + 1) % seg], rows[k + 1][(i + 1) % seg], rows[k + 1][i]))
    bm.faces.new(rows[-1]); bm.faces.new(rows[0][::-1])
    if slot: bm = _cut(bm, [cbox(0, 0, h, r * 2.4, r * 0.32, h * 1.3)])
    m = {'x': Matrix.Rotation(side * math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-side * math.pi / 2, 4, 'X'), 'z': Matrix.Rotation(0 if side > 0 else math.pi, 4, 'X')}[axis] @ Matrix.Rotation(ang, 4, 'Z')
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return finish(bm, name, mat, grp=grp, at=(x, y, z), **kw)


# ---------------------------------------------------------------- join, pack
def join(density_margin=0.0018):
    groups = sorted({o['grp'] for o in _objs}, key=lambda g: (g != 'body', g))
    for o in _objs:
        a = o.data.attributes.new('gid', 'INT', 'FACE'); a.data.foreach_set('value', [groups.index(o['grp'])] * len(o.data.polygons))
    bpy.ops.object.select_all(action='DESELECT')
    for o in _objs: o.select_set(True)
    bpy.context.view_layer.objects.active = _objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    md = o.modifiers.new('tri', 'TRIANGULATE'); md.keep_custom_normals = False; md.quad_method = 'BEAUTY'
    bpy.ops.object.modifier_apply(modifier='tri')
    md = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); md.keep_sharp = True; md.weight = 60; md.mode = 'FACE_AREA'
    bpy.ops.object.modifier_apply(modifier='wn')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='CARDINAL', scale=True, margin_method='FRACTION', margin=density_margin, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    return o, groups
