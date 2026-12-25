"""Stage 4: one GLB per kind: skeleton, LOD0 and LOD1 skinned meshes sharing one material with four webp maps.
python pack.py <kind> <workdir> <texdir> <out.glb>"""
import sys, json, struct, os, numpy as np, bpy
KIND, OUT, TEX, DST = sys.argv[1:5]; LOD = 3000
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import mh
d = np.load(f'{OUT}/{KIND}.npz'); names = list(d['names']); bones = list(d['bones']); J = d['joints']
V, F, T, W = [], [], [], []; k = 0
for n in names: V.append(d[n + '.V']); F.append(d[n + '.F'] + k); T.append(d[n + '.T']); W.append(d[n + '.W']); k += len(V[-1])
nb = k; V.append(d['CV']); F.append(d['CF'] + k); T.append(d['CT'][d['CF']]); W.append(d['CW'])
V, F, T, W = map(np.concatenate, (V, F, T, W)); card0 = sum(len(d[n + '.F']) for n in names)
def smoothN(V, F, seams=None):
    N = np.zeros_like(V); f = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for c in range(3): np.add.at(N, F[:, c], f)
    return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
def index(V, F, T, W):  # split vertices at uv seams
    N = smoothN(V, F); vi = F.ravel(); uv = T.reshape(-1, 2); key = np.concatenate([vi[:, None], np.round(uv * 65535)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); vi2 = vi[first]; return V[vi2], N[vi2], uv[first], W[vi2], inv.reshape(-1, 3)
A = index(V, F, T, W)
# LOD1: collapse, keeping uvs and carrying weights by nearest vertex
from scipy.spatial import cKDTree
bpy.ops.wm.read_factory_settings(use_empty=True); keep = np.ones(len(F), bool); keep[card0:] = (np.arange(len(F) - card0) // 14) % 2 == 0
me = bpy.data.meshes.new('l'); me.from_pydata(V.tolist(), [], F[keep].tolist()); u = me.uv_layers.new(name='uv'); u.data.foreach_set('uv', T[keep].ravel()); o = bpy.data.objects.new('l', me); bpy.context.scene.collection.objects.link(o); bpy.context.view_layer.objects.active = o; o.select_set(True)
hd = W[:, [bones.index('head'), bones.index('jaw')]].sum(1); g = o.vertex_groups.new(name='d'); [g.add([i], float(1 - .5 * hd[i]), 'REPLACE') for i in range(len(V))]
m = o.modifiers.new('d', 'DECIMATE'); m.ratio = LOD / keep.sum(); m.vertex_group = 'd'; bpy.ops.object.modifier_apply(modifier='d'); me = o.data; me.calc_loop_triangles()
V1 = np.array([q.co for q in me.vertices]); lt = np.array([q.loops for q in me.loop_triangles]); lv = np.array([q.vertex_index for q in me.loops]); uv1 = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv1); uv1 = uv1.reshape(-1, 2)
B1 = index(V1, lv[lt], uv1[lt], W[cKDTree(V).query(V1)[1]])
# glb
buf = bytearray(); views, acc = [], []
def view(b, target=None):
    while len(buf) % 4: buf.append(0)
    v = dict(buffer=0, byteOffset=len(buf), byteLength=len(b)); target and v.update(target=target); buf.extend(b); views.append(v); return len(views) - 1
CT = {np.dtype('f4'): 5126, np.dtype('u2'): 5123, np.dtype('u1'): 5121, np.dtype('i1'): 5120}
def accr(a, typ, target=None, norm=False, mm=False):
    q = dict(bufferView=view(a.tobytes(), target), componentType=CT[a.dtype], count=len(a) if typ != 'SCALAR' else a.size, type=typ); norm and q.update(normalized=True); mm and q.update(min=a.min(0).tolist(), max=a.max(0).tolist()); acc.append(q); return len(acc) - 1
def prim(V, N, T, W, F):
    j = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, j, 1); w /= w.sum(1, keepdims=True); w8 = np.round(w * 255).astype(int); w8[:, 0] += 255 - w8.sum(1); j = np.where(w8 > 0, j, 0)
    print('verts', len(V), 'tris', len(F)); N4 = np.zeros((len(N), 4), 'i1'); N4[:, :3] = np.round(N * 127); T = np.stack([T[:, 0], 1 - T[:, 1]], 1)
    nv = view(N4.tobytes(), 34962); views[nv]['byteStride'] = 4; acc.append(dict(bufferView=nv, componentType=5120, count=len(N), type='VEC3', normalized=True)); na = len(acc) - 1
    return dict(attributes=dict(POSITION=accr(V.astype('f4'), 'VEC3', 34962, mm=True), NORMAL=na, TEXCOORD_0=accr(np.round(np.clip(T, 0, 1) * 65535).astype('u2'), 'VEC2', 34962, True), JOINTS_0=accr(j.astype('u1'), 'VEC4', 34962), WEIGHTS_0=accr(w8.astype('u1'), 'VEC4', 34962, True)), indices=accr(F.astype('u2').reshape(-1, 1), 'SCALAR', 34963), material=0)
prims = [prim(*A), prim(*B1)]
ibm = np.tile(np.eye(4, dtype='f4'), (len(bones), 1, 1)); ibm[:, 3, :3] = -J; ib = accr(ibm.reshape(-1, 16), 'MAT4')
nodes = [dict(name=b, translation=(J[i] - (J[bones.index(mh.PARENT[b])] if mh.PARENT[b] else 0)).tolist(), children=[j for j, c in enumerate(bones) if mh.PARENT[c] == b]) for i, b in enumerate(bones)]
for q in nodes: q['children'] or q.pop('children')
nb = len(nodes); nodes += [dict(name='lod0', mesh=0, skin=0), dict(name='lod1', mesh=1, skin=0)]
imgs = [dict(mimeType='image/webp', bufferView=view(open(f'{TEX}/{KIND}_{f}.webp', 'rb').read())) for f in ('albedo', 'normal', 'orm', 'emissive')]
ei = d['eyes']; tip = d['tip']
js = dict(asset=dict(version='2.0', generator='hedgerow drowned'), extensionsUsed=['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired=['EXT_texture_webp', 'KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=[0, nb, nb + 1], extras=dict(eyes=ei.tolist(), tips=tip.tolist()))], nodes=nodes, skins=[dict(joints=list(range(nb)), inverseBindMatrices=ib, skeleton=0)],
    meshes=[dict(primitives=[p]) for p in prims], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], images=imgs, textures=[dict(sampler=0, extensions=dict(EXT_texture_webp=dict(source=i))) for i in range(4)],
    materials=[dict(name=KIND, doubleSided=True, alphaMode='MASK', alphaCutoff=.5, emissiveFactor=[1, 1, 1], emissiveTexture=dict(index=3), normalTexture=dict(index=1), occlusionTexture=dict(index=2), pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=2)))], accessors=acc, bufferViews=views)
while len(buf) % 4: buf.append(0)
js['buffers'] = [dict(byteLength=len(buf))]; s = json.dumps(js, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
open(DST, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(buf)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(buf), 0x004E4942) + bytes(buf)); print(DST, os.path.getsize(DST) // 1024, 'KB')
