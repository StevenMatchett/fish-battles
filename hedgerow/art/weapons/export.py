"""python export.py <gun> : textured GLBs. gun_<key>.glb = first person with named moving nodes, gun_<key>_lod.glb = ~2k triangles, 512 px."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import numpy as np
from PIL import Image
key = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get('GUN_WORK', '/tmp/guns'); PUB = os.path.join(HERE, '../../client/public/models'); os.makedirs(PUB, exist_ok=True)
info = json.load(open(f'{OUT}/{key}.json')); groups = info['groups']; parts = info['parts']


def material(name, size):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    def tex(kind, srgb):
        # first person: 24 MB with mipmaps. The albedo carries grain, wear and engraving, so it gets the most
        z = {'albedo': 1536, 'normal': 1024, 'orm': 1024}[kind] if size == 2048 else size; p = f'{OUT}/{key}_{kind}_{z}.png'
        Image.open(f'{OUT}/{key}_{kind}.png').resize((z, z), Image.LANCZOS).save(p)
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = bpy.data.images.load(p); n.image.colorspace_settings.name = 'sRGB' if srgb else 'Non-Color'; return n
    nt.links.new(tex('albedo', True).outputs[0], b.inputs['Base Color'])
    s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex('orm', False).outputs[0], s.inputs[0])
    nt.links.new(s.outputs[1], b.inputs['Roughness']); nt.links.new(s.outputs[2], b.inputs['Metallic'])
    nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex('normal', False).outputs[0], nm.inputs['Color']); nt.links.new(nm.outputs[0], b.inputs['Normal'])
    return m


def write(objs, path, q):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=False, export_image_format='WEBP', export_image_quality=q, export_materials='EXPORT', export_attributes=False, export_extras=True, export_animations=False)
    print(os.path.basename(path), os.path.getsize(path) // 1024, 'KB', sum(len(o.data.polygons) for o in objs), 'tris')


def drop(o, keep):
    bm = bmesh.new(); bm.from_mesh(o.data); g, p = bm.faces.layers.int['gid'], bm.faces.layers.int['pid']
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f[g], f[p])], context='FACES'); bm.to_mesh(o.data); bm.free()


bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{key}.blend')
src = bpy.data.objects[key]; src.data.materials.clear()
fp = material(f'gun_{key}', 2048); lens = bpy.data.materials.new('lens'); lens.use_nodes = True
lensp = {i + 1 for i, p in enumerate(parts) if p['mat'] == 'lens'}
objs = []
for gi, g in enumerate(groups):
    o = src.copy(); o.data = src.data.copy(); bpy.context.scene.collection.objects.link(o); drop(o, lambda a, b: a == gi and b not in lensp); o.name = g; o.data.name = g; o.data.materials.append(fp)
    if g != 'body':
        v = np.array([x.co for x in o.data.vertices]); c = (v.min(0) + v.max(0)) / 2
        if g in ('trigger',): c[1] = v[:, 1].max()
        if g == 'hammer': c[1] = v[:, 1].min()
        if g == 'cover': c = np.array([0, 0.094, -0.208])
        if g == 'bolt' and key == 'heron': c = np.array([0, 0.0575, 0])
        o.data.transform(__import__('mathutils').Matrix.Translation(-c)); o.location = c
    objs.append(o)
if lensp:
    o = src.copy(); o.data = src.data.copy(); bpy.context.scene.collection.objects.link(o); drop(o, lambda a, b: b in lensp); o.name = 'lens'; o.data.materials.append(lens); objs.append(o)
write(objs, f'{PUB}/gun_{key}.glb', 86)
# third person: drop what nobody can see, collapse the rest
tiny = {'screw', 'bore', 'case', 'bullet', 'inner', 'windage drum', 'pin', 'rivet', 'roof rib', 'stop pad', 'lace', 'trigger', 'swivel boss', 'gas tube', 'mag round', 'hinge pin', 'scope hood', 'scope eye hood', 'objective', 'eyepiece'}
o = src; o.name = f'{key}_lod'; drop(o, lambda a, b: parts[b - 1]['name'] not in tiny); o.data.materials.append(material(f'gun_{key}_lod', 512))
bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
md = o.modifiers.new('d', 'DECIMATE'); md.ratio = min(1, 2100 / len(o.data.polygons)); md.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
write([o], f'{PUB}/gun_{key}_lod.glb', 82)
