"""The Hedgerow grenade: a ribbed cast egg with a screwed collar, a turned wooden cap and a wire pull ring.
Own design. python make_grenade.py -> client/public/models/fx_grenade.glb  (origin at its middle, y up, metres)"""
import os, math
import bpy, bmesh
import numpy as np
from mathutils import noise, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
SEG = 40


def lathe(prof, seg=SEG, rib=None):
    v, f = [], []
    for r, y in prof:
        for i in range(seg):
            a = i / seg * 2 * math.pi
            k = r * (rib(a, y) if rib else 1)
            v.append((k * math.cos(a), k * math.sin(a), y))
    for j in range(len(prof) - 1):
        for i in range(seg):
            q = (i + 1) % seg
            f.append((j * seg + i, j * seg + q, (j + 1) * seg + q, (j + 1) * seg + i))
    return v, f


def torus(R, r, c, axis, seg=22, tube=7):
    v, f = [], []
    for i in range(seg):
        a = i / seg * 2 * math.pi
        for j in range(tube):
            b = j / tube * 2 * math.pi
            p = ((R + r * math.cos(b)) * math.cos(a), r * math.sin(b), (R + r * math.cos(b)) * math.sin(a))
            v.append(tuple(np.array(p) @ axis + np.array(c)))
            f.append((i * tube + j, ((i + 1) % seg) * tube + j, ((i + 1) % seg) * tube + (j + 1) % tube, i * tube + (j + 1) % tube))
    return v, f


# body: an egg, fatter below, five waists cast round it
body = []
for k in range(45):
    t = k / 44
    y = -0.043 + 0.08 * t
    r = 0.0295 * math.sin(math.pi * min(1, (t * 0.93 + 0.035))) ** 0.55 * (1.06 - 0.16 * t)
    w = abs(math.sin(t * math.pi * 5))
    if 0.1 < t < 0.92:
        r -= 0.0016 * math.exp(-(w / 0.22) ** 2)
    body.append((r, y))
grooves = lambda a, y: 1 - (0.045 * math.exp(-((abs(math.sin(a * 4))) / 0.2) ** 2) if -0.031 < y < 0.029 else 0)
IRON, WOOD, BRASS, WIRE = (0.085, 0.092, 0.062), (0.3, 0.17, 0.08), (0.42, 0.29, 0.11), (0.3, 0.3, 0.29)
parts = [
    (*lathe(body, 64, grooves), IRON, 0.55, 0.35),
    (*lathe([(0.0135, 0.034), (0.0165, 0.036), (0.0165, 0.041), (0.0145, 0.0425), (0.0145, 0.045), (0.0125, 0.046)]), BRASS, 0.42, 0.9),
    (*lathe([(0.0115, 0.044), (0.0128, 0.047), (0.0142, 0.053), (0.0142, 0.062), (0.0128, 0.0675), (0.0085, 0.0705), (0.001, 0.071)]), WOOD, 0.62, 0.0),
    (*lathe([(0.0148, 0.0555), (0.0151, 0.0565), (0.0151, 0.0585), (0.0148, 0.0595)]), WIRE, 0.4, 0.9),
    (*torus(0.0105, 0.0011, (0.0245, 0, 0.0535), np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]])), WIRE, 0.35, 0.95),
]
me = bpy.data.meshes.new('fx_grenade')
V, F, C, R = [], [], [], []
for v, f, col, rough, metal in parts:
    o = len(V)
    V += v
    F += [tuple(i + o for i in q) for q in f]
    C += [(*col, rough, metal)] * len(v)
me.from_pydata(V, [], F)
bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
# wear: paint rubbed to metal on the ribs, dirt down in the grooves
colr = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
nor = [Vector(v.normal) for v in me.vertices]
neigh = [[] for _ in me.vertices]
for e in me.edges:
    a, b = e.vertices
    neigh[a].append(b); neigh[b].append(a)
for i, v in enumerate(me.vertices):
    c = sum(((me.vertices[j].co - v.co).normalized().dot(nor[i]) for j in neigh[i]), 0) / max(1, len(neigh[i]))
    n = noise.fractal(v.co * 130, 1, 2, 4)
    base = np.array(C[i][:3]) * (1 + 0.3 * n)
    if C[i][:3] == IRON:
        wear = min(1, max(0, -c * 5 - 0.25 + 0.5 * n)); dirt = min(1, max(0, c * 7 + 0.25 * n))
        base = base * (1 - wear) + np.array((0.3, 0.29, 0.27)) * wear
        base = base * (1 - dirt * 0.7) + np.array((0.05, 0.036, 0.022)) * dirt * 0.7
    colr.data[i].color = (*np.clip(base, 0, 1), 1)
ob = bpy.data.objects.new('fx_grenade', me); bpy.context.collection.objects.link(ob)
for p in me.polygons:
    p.use_smooth = True
m = bpy.data.materials.new('grenade'); m.use_nodes = True
nt = m.node_tree; b = nt.nodes['Principled BSDF']
vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Color'
nt.links.new(vc.outputs[0], b.inputs['Base Color'])
b.inputs['Roughness'].default_value = 0.52; b.inputs['Metallic'].default_value = 0.35
me.materials.append(m)
out = os.path.join(HERE, '../../client/public/models/fx_grenade.glb')
os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_vertex_color='MATERIAL')
print('tris', sum(len(p.vertices) - 2 for p in me.polygons), os.path.getsize(out) // 1024, 'KB')
