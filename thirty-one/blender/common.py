"""Shared helpers for Thirty-One procedural Blender models (Blender 4.5, Z-up, front = -Y, exports Y-up glTF)."""
import bpy, bmesh, math, os, sys, random, json
from mathutils import Vector, Matrix, Euler

_mats = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(h):
    """'#rrggbb' sRGB hex -> linear rgb tuple."""
    h = h.lstrip('#')
    return tuple(_lin(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def mat(name, hexcol, rough=0.7, metal=0.0, alpha=1.0, emit=None, emit_strength=1.0, sheen=0.0, sheen_rough=0.5, coat=0.0, coat_rough=0.1):
    if name in _mats:
        return name
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    c = rgb(hexcol)
    b.inputs["Base Color"].default_value = (*c, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    m.diffuse_color = (*c, alpha)
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        try:
            m.blend_method = 'BLEND'
        except Exception:
            pass
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
        b.inputs["Sheen Roughness"].default_value = sheen_rough
    if coat:
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb(emit), 1)
        b.inputs["Emission Strength"].default_value = emit_strength
    _mats[name] = m
    return name


def rotm(rot):
    return Euler(tuple(math.radians(a) for a in rot), 'XYZ').to_matrix().to_4x4()


def dirm(d):
    d = Vector(d).normalized()
    return Vector((0, 0, 1)).rotation_difference(d).to_matrix().to_4x4()


def blade_m(a, b, w, t, ref=(0, 0, 1)):
    """Matrix for a unit sphere/cube -> flat leaf from a to b (local x=width, y=thickness, z=length)."""
    a, b = Vector(a), Vector(b)
    z = (b - a)
    L = z.length
    z.normalize()
    x = z.cross(Vector(ref))
    if x.length < 1e-3:
        x = Vector((1, 0, 0))
    x.normalize()
    y = z.cross(x).normalized()
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = (a + b) / 2
    return m @ Matrix.Diagonal((w, t, L / 2, 1))


class B:
    """Mesh builder: accumulates primitives (in world/Blender coords) into one object with material slots."""

    def __init__(s, name):
        s.name = name
        s.bm = bmesh.new()
        s.mats = []
        s.xf = Matrix.Identity(4)

    def _mi(s, m):
        if m not in s.mats:
            s.mats.append(m)
        return s.mats.index(m)

    def _tag(s, faces, m, smooth):
        i = s._mi(m)
        for f in faces:
            f.material_index = i
            f.smooth = smooth

    def _faces(s, verts):
        fs = set()
        for v in verts:
            fs.update(v.link_faces)
        return fs

    def _M(s, loc, rot, sc):
        if isinstance(sc, (int, float)):
            sc = (sc, sc, sc)
        return s.xf @ Matrix.Translation(loc) @ rotm(rot) @ Matrix.Diagonal((*sc, 1))

    def sphere(s, m, loc, sc=1.0, seg=10, rings=6, rot=(0, 0, 0), smooth=True):
        r = bmesh.ops.create_uvsphere(s.bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=s._M(loc, rot, sc))
        s._tag(s._faces(r['verts']), m, smooth)

    def box(s, m, loc, size, rot=(0, 0, 0)):
        r = bmesh.ops.create_cube(s.bm, size=1.0, matrix=s._M(loc, rot, size))
        s._tag(s._faces(r['verts']), m, False)

    def cone(s, m, loc, r1, r2, depth, rot=(0, 0, 0), seg=8, caps=True, smooth=False, sc=(1, 1, 1)):
        r = bmesh.ops.create_cone(s.bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r1, radius2=r2,
                                  depth=depth, matrix=s._M(loc, rot, sc))
        s._tag(s._faces(r['verts']), m, smooth)

    def limb(s, m, a, b, r1, r2, seg=6, caps=True, smooth=False):
        a, b = Vector(a), Vector(b)
        d = b - a
        M = s.xf @ Matrix.Translation((a + b) / 2) @ dirm(d)
        r = bmesh.ops.create_cone(s.bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r1, radius2=r2,
                                  depth=d.length, matrix=M)
        s._tag(s._faces(r['verts']), m, smooth)

    def blade(s, m, a, b, w, t, seg=8, rings=5, smooth=True, ref=(0, 0, 1)):
        M = s.xf @ blade_m(a, b, w, t, ref)
        r = bmesh.ops.create_uvsphere(s.bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=M)
        s._tag(s._faces(r['verts']), m, smooth)

    def lathe(s, m, prof, seg=12, loc=(0, 0, 0), rot=(0, 0, 0), sc=1.0, smooth=False, closed=False, caps=True):
        prof = [tuple(p) for p in prof]
        if not closed and caps:
            if prof[0][0] > 1e-6:
                prof.insert(0, (0.0, prof[0][1]))
            if prof[-1][0] > 1e-6:
                prof.append((0.0, prof[-1][1]))
        M = s._M(loc, rot, sc)
        rings = []
        for (r, z) in prof:
            if r < 1e-6:
                rings.append([s.bm.verts.new(M @ Vector((0, 0, z)))])
            else:
                rings.append([s.bm.verts.new(M @ Vector((r * math.cos(2 * math.pi * i / seg),
                                                          r * math.sin(2 * math.pi * i / seg), z))) for i in range(seg)])
        faces = []
        n = len(rings)
        for k in range(n if closed else n - 1):
            ra, rb = rings[k], rings[(k + 1) % n]
            for i in range(seg):
                j = (i + 1) % seg
                v = [ra[i % len(ra)], ra[j % len(ra)], rb[j % len(rb)], rb[i % len(rb)]]
                q = [x for idx, x in enumerate(v) if x is not v[idx - 1]]
                if len(q) >= 3:
                    try:
                        faces.append(s.bm.faces.new(q))
                    except ValueError:
                        pass
        s._tag(faces, m, smooth)

    def torus(s, m, R, r, loc=(0, 0, 0), rot=(0, 0, 0), seg=16, rseg=8, sc=1.0, smooth=True):
        prof = [(R + r * math.cos(2 * math.pi * k / rseg), r * math.sin(2 * math.pi * k / rseg)) for k in range(rseg)]
        s.lathe(m, prof, seg=seg, loc=loc, rot=rot, sc=sc, smooth=smooth, closed=True)

    def poly(s, m, pts, thick=0.05, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False):
        """Extruded flat polygon: pts are (x,z) in the XZ plane, thickness along Y."""
        M = s._M(loc, rot, 1.0)
        h = thick / 2
        fr = [s.bm.verts.new(M @ Vector((u, h, v))) for u, v in pts]
        bk = [s.bm.verts.new(M @ Vector((u, -h, v))) for u, v in pts]
        n = len(pts)
        fs = [s.bm.faces.new(fr), s.bm.faces.new(bk[::-1])]
        for i in range(n):
            j = (i + 1) % n
            fs.append(s.bm.faces.new([fr[i], bk[i], bk[j], fr[j]]))
        bmesh.ops.recalc_face_normals(s.bm, faces=fs)
        s._tag(fs, m, smooth)

    def rbox(s, m, loc, size, r=0.03, seg=2, rot=(0, 0, 0)):
        """Box with rounded (bevelled) edges: the cartoon workhorse."""
        if isinstance(size, (int, float)):
            size = (size, size, size)
        before = set(s.bm.faces)
        res = bmesh.ops.create_cube(s.bm, size=1.0, matrix=s._M(loc, rot, size))
        vs = res['verts']
        es = list({e for v in vs for e in v.link_edges})
        r = min(r, min(size) * 0.45)
        if r > 1e-4:
            bmesh.ops.bevel(s.bm, geom=es, offset=r, segments=seg, affect='EDGES', profile=0.5, clamp_overlap=True)
        s._tag([f for f in s.bm.faces if f not in before], m, seg > 1)

    def ellipse_sweep(s, m, a, b, prof, seg=64, loc=(0, 0, 0), smooth=True, closed=True):
        """Sweep a 2D profile [(out, z)] around an ellipse with semi-axes a (x), b (y).
        `out` is the offset along the ellipse's outward normal."""
        rings = []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            px, py = a * math.cos(t), b * math.sin(t)
            nx, ny = b * math.cos(t), a * math.sin(t)
            nl = math.hypot(nx, ny)
            nx, ny = nx / nl, ny / nl
            rings.append([s.bm.verts.new(s.xf @ Vector((loc[0] + px + nx * o, loc[1] + py + ny * o, loc[2] + z))) for o, z in prof])
        faces = []
        n = len(prof)
        for i in range(seg):
            ra, rb = rings[i], rings[(i + 1) % seg]
            for k in range(n if closed else n - 1):
                k2 = (k + 1) % n
                try:
                    faces.append(s.bm.faces.new([ra[k], rb[k], rb[k2], ra[k2]]))
                except ValueError:
                    pass
        bmesh.ops.recalc_face_normals(s.bm, faces=faces)
        s._tag(faces, m, smooth)

    def se_sweep(s, m, a, b, n, prof, seg=96, loc=(0, 0, 0), smooth=True, closed=True):
        """ellipse_sweep for a superellipse |x/a|^n + |y/b|^n = 1 (n=2 is an ellipse)."""
        rings = []
        for i in range(seg):
            t = 2 * math.pi * i / seg
            px, py = se_point(a, b, n, t)
            nx, ny = se_normal(a, b, n, px, py)
            rings.append([s.bm.verts.new(s.xf @ Vector((loc[0] + px + nx * o, loc[1] + py + ny * o, loc[2] + z))) for o, z in prof])
        faces = []
        k = len(prof)
        for i in range(seg):
            ra, rb = rings[i], rings[(i + 1) % seg]
            for j in range(k if closed else k - 1):
                j2 = (j + 1) % k
                try:
                    faces.append(s.bm.faces.new([ra[j], rb[j], rb[j2], ra[j2]]))
                except ValueError:
                    pass
        bmesh.ops.recalc_face_normals(s.bm, faces=faces)
        s._tag(faces, m, smooth)

    def se_disc(s, m, a, b, n, z, seg=96, loc=(0, 0, 0), up=True):
        vs = []
        for i in range(seg):
            px, py = se_point(a, b, n, 2 * math.pi * i / seg)
            vs.append(s.bm.verts.new(s.xf @ Vector((loc[0] + px, loc[1] + py, loc[2] + z))))
        f = s.bm.faces.new(vs if up else vs[::-1])
        s._tag([f], m, False)

    def ellipse_disc(s, m, a, b, z, seg=64, loc=(0, 0, 0), up=True):
        vs = [s.bm.verts.new(s.xf @ Vector((loc[0] + a * math.cos(2 * math.pi * i / seg), loc[1] + b * math.sin(2 * math.pi * i / seg), loc[2] + z))) for i in range(seg)]
        f = s.bm.faces.new(vs if up else vs[::-1])
        s._tag([f], m, False)

    def cap(s, m, loc, r, cut, sc=(1, 1, 1), seg=16, rings=10, smooth=True):
        """Sphere with the part below cut(x, y) [local, unscaled, r=1 units] removed: hair caps, domes."""
        M = s._M(loc, (0, 0, 0), (r * sc[0], r * sc[1], r * sc[2]))
        res = bmesh.ops.create_uvsphere(s.bm, u_segments=seg, v_segments=rings, radius=1.0, matrix=Matrix.Identity(4))
        vs = res['verts']
        kill = [v for v in vs if v.co.z < cut(v.co.x, v.co.y) - 1e-6]
        keep = [v for v in vs if v not in set(kill)]
        bmesh.ops.delete(s.bm, geom=kill, context='VERTS')
        for v in keep:
            v.co = M @ v.co
        s._tag(s._faces(keep), m, smooth)
        # thicken slightly by duplicating inward is overkill; render double-sided in the client

    def shell(s, m, loc, sc, keep=None, rot=(0, 0, 0), seg=22, rings=14, smooth=True, planes=None):
        """Ellipsoid surface (open shell; the client renders it double-sided), trimmed either by
        `planes` = [((nx, ny, nz), d), ...] keeping n.p > d (clean bisect cuts, unit-sphere coords)
        and/or by keep(x, y, z) (per-vertex, for shapes a plane can't describe)."""
        if isinstance(sc, (int, float)):
            sc = (sc, sc, sc)
        M = s._M(loc, rot, sc)
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=seg, v_segments=rings, radius=1.0)
        for n, d in planes or []:
            n = Vector(n).normalized() if Vector(n).length > 0 else Vector((0, 0, 1))
            d = d / Vector(n).length if False else d
            nn = Vector(n)
            geom = list(tmp.verts) + list(tmp.edges) + list(tmp.faces)
            bmesh.ops.bisect_plane(tmp, geom=geom, dist=1e-6, plane_co=nn * d, plane_no=nn, clear_inner=True)
        if keep:
            kill = [v for v in tmp.verts if not keep(v.co.x, v.co.y, v.co.z)]
            bmesh.ops.delete(tmp, geom=kill, context='VERTS')
        me = bpy.data.meshes.new('shell_tmp')
        tmp.to_mesh(me)
        tmp.free()
        me.transform(M)
        before = set(s.bm.faces)
        s.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        s._tag([f for f in s.bm.faces if f not in before], m, smooth)

    def vset(s):
        return set(s.bm.verts)

    def deform(s, since, fn):
        """Apply fn(Vector) -> Vector to every vert created after `since = b.vset()`."""
        for v in s.bm.verts:
            if v not in since:
                v.co = Vector(fn(v.co.copy()))

    def floor(s, z0=0.0):
        for v in s.bm.verts:
            if v.co.z < z0:
                v.co.z = z0

    def ground(s):
        mz = min(v.co.z for v in s.bm.verts)
        for v in s.bm.verts:
            v.co.z -= mz

    def jitter(s, amt, seed=1):
        rnd = random.Random(seed)
        for v in s.bm.verts:
            v.co += Vector((rnd.uniform(-amt, amt), rnd.uniform(-amt, amt), rnd.uniform(-amt, amt)))

    def build(s, origin=None):
        bmesh.ops.remove_doubles(s.bm, verts=s.bm.verts, dist=1e-5)
        me = bpy.data.meshes.new(s.name)
        s.bm.to_mesh(me)
        s.bm.free()
        for m in s.mats:
            me.materials.append(bpy.data.materials[m])
        me.update()
        ob = bpy.data.objects.new(s.name, me)
        bpy.context.scene.collection.objects.link(ob)
        if origin is not None:
            p = Vector(origin)
            me.transform(Matrix.Translation(-p))
            ob.location = p
        return ob


def se_point(a, b, n, t):
    """Point on the superellipse |x/a|^n + |y/b|^n = 1 at parameter angle t."""
    c, si = math.cos(t), math.sin(t)
    return (a * math.copysign(abs(c) ** (2 / n), c), b * math.copysign(abs(si) ** (2 / n), si))


def se_normal(a, b, n, x, y):
    """Outward unit normal of the superellipse at (x, y)."""
    gx = math.copysign(abs(x / a) ** (n - 1), x) / a if x else 0.0
    gy = math.copysign(abs(y / b) ** (n - 1), y) / b if y else 0.0
    ln = math.hypot(gx, gy) or 1.0
    return gx / ln, gy / ln


def se_inside(a, b, n, x, y):
    return abs(x / a) ** n + abs(y / b) ** n <= 1.0


def parent(child, par):
    child.parent = par
    child.matrix_parent_inverse = par.matrix_world.inverted()


def tris(ob):
    ob.data.calc_loop_triangles()
    return len(ob.data.loop_triangles)


def total_tris():
    return sum(tris(o) for o in bpy.data.objects if o.type == 'MESH')


def outdir():
    argv = sys.argv
    return os.path.abspath(argv[argv.index('--') + 1]) if '--' in argv else os.path.abspath('.')


def export(name, out=None):
    out = out or outdir()
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, name + '.glb')
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True,
                              use_selection=False, export_cameras=False, export_lights=False,
                              export_materials='EXPORT', export_image_format='NONE',
                              export_animations=False, export_extras=False, export_vertex_color='ACTIVE')
    print(f"[export] {name}: {os.path.getsize(path)} bytes, {total_tris()} tris")


def run_models(funcs):
    """funcs: {name: callable}. Each is built in a fresh scene and exported; failures are reported but don't abort."""
    for name, fn in funcs.items():
        try:
            reset()
            fn()
            export(name)
        except Exception as e:  # noqa
            import traceback
            traceback.print_exc()
            print(f"[FAIL] {name}: {e}")




# ------------------------------------------------------------------ groups of models in one GLB
CUR = {'key': ''}


def anchor(root, suffix, loc=(0, 0, 0), sc=1.0, rot=(0, 0, 0)):
    """Empty child node '<key>__<suffix>' the client attaches accessories to."""
    e = bpy.data.objects.new(f"{CUR['key']}__{suffix}", None)
    bpy.context.scene.collection.objects.link(e)
    e.location = loc
    e.rotation_euler = tuple(math.radians(a) for a in rot)
    e.scale = (sc, sc, sc) if isinstance(sc, (int, float)) else sc
    e.parent = root
    return e


def child(root, suffix, b, origin):
    """Build B as a child mesh '<key>__<suffix>' pivoting at origin (animated parts)."""
    ob = b.build(origin=origin)
    ob.name = ob.data.name = f"{CUR['key']}__{suffix}"
    parent(ob, root)
    return ob


def run_group(fname, builders, out=None):
    """builders: {key: fn() -> root object}. All models go into one GLB as separate root nodes."""
    reset()
    ok = 0
    for key, fn in builders.items():
        CUR['key'] = key
        try:
            ob = fn()
            ob.name = key
            if ob.data is not None:
                ob.data.name = key
            ok += 1
        except Exception as e:  # noqa
            import traceback
            traceback.print_exc()
            print(f"[FAIL] {key}: {e}")
    export(fname, out)
    print(f"[group] {fname}: {ok}/{len(builders)} models")


def layout():
    p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'shared', 'layout.json')
    return json.load(open(p))


def text_mesh(b, m, body, loc, size, rot=(90, 0, 0), extrude=0.006, align='CENTER'):
    """Adds extruded text (Blender font) to builder b. Default rot puts it upright facing -Y."""
    cu = bpy.data.curves.new('txt', 'FONT')
    cu.body = body
    cu.size = size
    cu.extrude = extrude
    cu.align_x = align
    cu.align_y = 'CENTER'
    ob = bpy.data.objects.new('txt', cu)
    bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    M = b._M(loc, rot, 1.0)
    me.transform(M)
    before = set(b.bm.faces)
    b.bm.from_mesh(me)
    b._tag([f for f in b.bm.faces if f not in before], m, False)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
