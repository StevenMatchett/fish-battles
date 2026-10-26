"""Shared helpers for Fish Battles procedural Blender models (Blender 4.5, Z-up, exports Y-up glTF)."""
import bpy, bmesh, math, os, sys, random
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


def mat(name, hexcol, rough=0.7, metal=0.0, alpha=1.0, emit=None, emit_strength=1.0):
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
                              export_animations=False, export_extras=False)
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


def std_fish_mats():
    mat("Body", "#ffffff", rough=0.45)
    mat("Eye", "#ffffff", rough=0.2)
    mat("Pupil", "#0a0a14", rough=0.15)
    mat("Fin", "#fff4ea", rough=0.5, alpha=0.88)
    mat("Accent", "#ffb347", rough=0.5)
    return "Body", "Eye", "Pupil", "Fin", "Accent"


def eyes(b, x, y, z, r, look=(0.28, 0.6, -0.1), pr=0.52):
    for s_ in (1, -1):
        b.sphere("Eye", (x, s_ * y, z), r, seg=12, rings=8)
        b.sphere("Pupil", (x + look[0] * r, s_ * (y + look[1] * r * 0.95), z + look[2] * r), r * pr, seg=10, rings=6)


def finish_fish(body_b, tail_b, joint):
    body = body_b.build()
    tail = tail_b.build(origin=joint)
    body.name = body.data.name = "Fish"
    tail.name = tail.data.name = "Tail"
    parent(tail, body)
    return body, tail


def assemble(root_b, children, root_name):
    """root_b: B for the root mesh; children: [(name, B, origin_in_blender_coords)]. Returns root object."""
    root = root_b.build()
    root.name = root.data.name = root_name
    for nm, cb, org in children:
        ch = cb.build(origin=org)
        ch.name = ch.data.name = nm
        parent(ch, root)
    return root


def brow(b, m, x, y, z, length=0.3, th=0.07, tilt=28, side=1):
    """Angry eyebrow for a side-facing creature (slopes down toward +X)."""
    b.box(m, (x, y, z), (length, th * 1.4, th), rot=(0, tilt, 0))
