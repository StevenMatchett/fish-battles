"""Look at a packed GLB: python view.py <glb> <out.png> [full|face|back|high:<blend>]"""
import sys, bpy, math
from mathutils import Vector
glb, out, mode = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else 'full')
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
if mode.startswith('high'):
    bpy.ops.wm.open_mainfile(filepath=glb); s = bpy.context.scene
    for o in bpy.data.objects: o.hide_render = o.name.endswith('_low')
    top = max((o.matrix_world @ Vector(c)).z for o in bpy.data.objects for c in o.bound_box)
else:
    bpy.ops.import_scene.gltf(filepath=glb)
    for o in bpy.data.objects:
        if o.type == 'MESH': o.hide_render = o.name.startswith('lod1') or 'lod0' not in o.name
    top = max((o.matrix_world @ Vector(c)).z for o in bpy.data.objects if o.name.startswith('lod0') for c in o.bound_box)
s.render.engine = 'CYCLES'; s.cycles.samples = 20; s.cycles.use_denoising = False; s.render.threads_mode = 'FIXED'; s.render.threads = 3; s.view_settings.view_transform = 'AgX'
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.35, .42, .5, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .5; s.world = w
def lamp(p, e, c, sz):
    l = bpy.data.lights.new('l', 'AREA'); l.energy = e; l.color = c; l.size = sz; o = bpy.data.objects.new('l', l); o.location = p; o.rotation_euler = (Vector((0, 0, 1.2)) - Vector(p)).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o)
lamp((2.2, 2.2, 2.6), 90, (1, .86, .7), .6); lamp((-2.5, -1.5, 2.5), 110, (.7, .85, 1), .8); lamp((-1.6, 2.4, 1), 14, (1, 1, 1), 1.5)
def shot(f, at, dist, ang, res, z=0, lens=60):
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); a = math.radians(ang); at = Vector(at); o.location = at + Vector((math.sin(a) * dist, math.cos(a) * dist, z)); o.rotation_euler = (at - o.location).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o); s.camera = o; s.render.resolution_x, s.render.resolution_y = res; s.render.filepath = f; bpy.ops.render.render(write_still=True)
ims = []
m = mode.split(':')[0]
for i, (at, dist, ang, z) in enumerate([((0, 0, top * .5), 4.1, 20, .2), ((0, 0, top * .5), 4.1, 200, .2)] if m in ('full', 'high') else [((0, .05, top - .13), .85, 18, .02), ((0, .05, top - .13), .85, 75, .02)]):
    shot(out + f'.{i}.png', at, dist, ang, (560, 840), z); ims.append(out + f'.{i}.png')
from PIL import Image; import os
q = [Image.open(i).convert('RGB') for i in ims]; r = Image.new('RGB', (sum(i.width for i in q), q[0].height)); xx = 0
for i in q: r.paste(i, (xx, 0)); xx += i.width
r.save(out); [os.remove(i) for i in ims]
