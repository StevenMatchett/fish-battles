"""python build.py <gun> model|bake : mesh + UVs to $GUN_WORK/<gun>.blend, then support maps to <gun>_maps.npz"""
import sys, os, json, math, importlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit
from kit import *
key, step = sys.argv[1], sys.argv[2]
OUT = os.environ.get('GUN_WORK', '/tmp/guns'); os.makedirs(OUT, exist_ok=True)
SIZE = int(os.environ.get('GUN_TEX', 2048))

if step == 'model':
    kit.reset(); importlib.import_module(key).make()
    o, groups = kit.join()
    flips = [i + 1 for i, p in enumerate(kit.parts) if p.get('flip')]
    if flips:  # shells seen from inside
        bpy.ops.object.mode_set(mode='EDIT'); bm = bmesh.from_edit_mesh(o.data); L = bm.faces.layers.int['pid']
        bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f[L] in flips]); bmesh.update_edit_mesh(o.data); bpy.ops.object.mode_set(mode='OBJECT')
    o.name = key
    json.dump(dict(groups=groups, parts=kit.parts), open(f'{OUT}/{key}.json', 'w'))
    uv = np.empty(len(o.data.loops) * 2); o.data.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    v = np.empty(len(o.data.vertices) * 3); o.data.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    li = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', li)
    T = li.reshape(-1, 3); a3 = np.linalg.norm(np.cross(v[T[:, 1]] - v[T[:, 0]], v[T[:, 2]] - v[T[:, 0]]), axis=1).sum() / 2
    q = uv.reshape(-1, 3, 2); A, B = q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    a2 = np.abs(A[:, 0] * B[:, 1] - A[:, 1] * B[:, 0]).sum() / 2
    print(key, 'tris', len(o.data.polygons), 'uv fill %.2f' % a2, 'mm/texel %.3f' % (1000 * math.sqrt(a3 / a2) / SIZE), 'uv', uv.min(), uv.max(), 'bounds', v.min(0).round(3), v.max(0).round(3), groups)
    bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/{key}.blend')

if step == 'bake':
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{key}.blend')
    o = bpy.data.objects[key]; bpy.context.view_layer.objects.active = o; o.select_set(True)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
    m = bpy.data.materials.new('bake'); m.use_nodes = True; o.data.materials.clear(); o.data.materials.append(m)
    nt = m.node_tree; N = nt.nodes; N.clear()
    out = N.new('ShaderNodeOutputMaterial'); em = N.new('ShaderNodeEmission'); img = N.new('ShaderNodeTexImage')
    im = bpy.data.images.new('b', SIZE, SIZE, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'; img.image = im
    nt.links.new(em.outputs[0], out.inputs[0]); N.active = img
    res = {}
    def bake(name, src, spp, typ='EMIT', ch=3):
        if typ == 'EMIT': nt.links.new(src, em.inputs[0])
        sc.cycles.samples = spp
        bpy.ops.object.bake(type=typ, margin=0, use_clear=True, **(dict(normal_space='TANGENT') if typ == 'NORMAL' else {}))
        a = np.empty(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a)
        res[name] = a.reshape(SIZE, SIZE, 4)[..., :ch].astype(np.float32 if name in ('pos', 'pid') else np.float16)
        print(name, 'ok', flush=True)
    geo = N.new('ShaderNodeNewGeometry'); at = N.new('ShaderNodeAttribute'); at.attribute_name = 'pid'
    bake('pid', at.outputs['Fac'], 1, ch=1)
    bake('pos', geo.outputs['Position'], 1)
    bake('nrm', geo.outputs['Normal'], 1)
    ao = N.new('ShaderNodeAmbientOcclusion'); ao.samples = 12; ao.inputs['Distance'].default_value = 0.05
    bake('ao', ao.outputs['AO'], 4, ch=1)
    ao.inputs['Distance'].default_value = 0.006
    bake('cav', ao.outputs['AO'], 3, ch=1)
    ao.inside = True; ao.inputs['Distance'].default_value = 0.0022
    bake('conv', ao.outputs['AO'], 4, ch=1)
    bv = N.new('ShaderNodeBevel'); bv.samples = 6; bv.inputs['Radius'].default_value = 0.0007
    bs = N.new('ShaderNodeBsdfDiffuse'); nt.links.new(bv.outputs[0], bs.inputs['Normal']); nt.links.new(bs.outputs[0], out.inputs[0])
    bake('tn', None, 6, typ='NORMAL')
    np.savez(f'{OUT}/{key}_maps.npz', **res)
