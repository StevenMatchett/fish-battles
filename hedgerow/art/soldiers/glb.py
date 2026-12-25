"""A tiny GLB writer: skinned, quantised meshes on one skeleton whose bones all rest unrotated."""
import json, struct
import numpy as np
def normals(V, F3, weld):
    """Area-weighted normals, shared across uv seams (weld: id of the original vertex)."""
    n = np.cross(V[F3[:, 1]] - V[F3[:, 0]], V[F3[:, 2]] - V[F3[:, 0]]); a = np.zeros((weld.max() + 1, 3))
    for i in range(3): np.add.at(a, weld[F3[:, i]], n)
    a /= np.maximum(np.linalg.norm(a, axis=1), 1e-12)[:, None]; return a[weld]
def write(path, bones, meshes):
    """bones: [(name, parent, head)], meshes: {name: (V, N, UV, W, F3)}. uv v is up (flipped here)."""
    buf, views, acc = bytearray(), [], []
    def put(a, comp, typ, norm=False, target=34962, mm=False):
        while len(buf) % 4: buf.append(0)
        views.append(dict(buffer=0, byteOffset=len(buf), byteLength=a.nbytes, target=target, **({'byteStride': a.strides[0]} if target == 34962 else {}))); buf.extend(a.tobytes())
        q = dict(bufferView=len(views) - 1, componentType=comp, count=len(a), type=typ)
        if norm: q['normalized'] = True
        if mm: q['min'], q['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(q); return len(acc) - 1
    names = [b[0] for b in bones]; H = {b[0]: np.asarray(b[2], float) for b in bones}
    nodes = [dict(name=n, translation=(H[n] - (H[p] if p else 0)).tolist()) for n, p, _ in bones]
    for i, (n, p, _) in enumerate(bones):
        if p: nodes[names.index(p)].setdefault('children', []).append(i)
    ibm = np.tile(np.eye(4, dtype=np.float32), (len(bones), 1, 1))
    for i, n in enumerate(names): ibm[i, 3, :3] = -H[n]
    ms, top = [], [0]
    for name, (V, N, UV, W, F3) in meshes.items():
        o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w = w / w.sum(1, keepdims=True); q = np.round(w * 255).astype(int); q[:, 0] += 255 - q.sum(1); o = np.where(q > 0, o, 0)
        n8 = np.zeros((len(V), 4), np.int8); n8[:, :3] = np.round(N * 127)
        uv = np.stack([UV[:, 0], 1 - UV[:, 1]], 1); uv = np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16)
        at = dict(POSITION=put(np.ascontiguousarray(V, np.float32), 5126, 'VEC3', mm=True), NORMAL=None, TEXCOORD_0=put(uv, 5123, 'VEC2', True), JOINTS_0=put(o.astype(np.uint8), 5121, 'VEC4'), WEIGHTS_0=put(q.astype(np.uint8), 5121, 'VEC4', True))
        at['NORMAL'] = put(n8, 5120, 'VEC3', True)
        ix = put(F3.astype(np.uint16 if len(V) < 65536 else np.uint32).ravel(), 5123 if len(V) < 65536 else 5125, 'SCALAR', target=34963)
        ms.append(dict(name=name, primitives=[dict(attributes=at, indices=ix, material=0)])); nodes.append(dict(name=name, mesh=len(ms) - 1, skin=0)); top.append(len(nodes) - 1)
    im = put(ibm, 5126, 'MAT4', target=None); views[-1].pop('target')
    j = dict(asset=dict(version='2.0', generator='hedgerow art'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=top)], nodes=nodes, meshes=ms, materials=[dict(name='m')],
             skins=[dict(joints=list(range(len(bones))), inverseBindMatrices=im, skeleton=0)], accessors=acc, bufferViews=views, buffers=[dict(byteLength=len(buf) + (-len(buf)) % 4)])
    while len(buf) % 4: buf.append(0)
    t = json.dumps(j, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(t) + len(buf)) + struct.pack('<II', len(t), 0x4E4F534A) + t + struct.pack('<II', len(buf), 0x004E4942) + buf)
