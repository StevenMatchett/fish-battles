"""Contact sheet of every root model in one or more GLBs.
blender -b --factory-startup -P preview.py -- <out.png> [front|angle|back] <a.glb> [b.glb ...]"""
import bpy, sys, os, math
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
outp, view, files = a[0], a[1], a[2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
for f in files:
    bpy.ops.import_scene.gltf(filepath=f)
roots = sorted([o for o in bpy.data.objects if o.parent is None], key=lambda o: o.name)
n = len(roots)
cols = max(1, math.ceil(math.sqrt(n * 16 / 9)))
rows = math.ceil(n / cols)
cell = 5.0
bpy.context.view_layer.update()
for idx, o in enumerate(roots):
    objs = [o] + list(o.children_recursive)
    pts = [m.matrix_world @ Vector(c) for m in objs if m.type == 'MESH' for c in m.bound_box]
    if not pts:
        continue
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (mn + mx) / 2
    s = 3.6 / max(max(mx - mn), 1e-3)
    emp = bpy.data.objects.new('g_' + o.name, None)
    bpy.context.scene.collection.objects.link(emp)
    o.parent = emp
    r, c = divmod(idx, cols)
    emp.scale = (s, s, s)
    emp.location = (c * cell - ctr.x * s, -ctr.y * s, -r * cell - ctr.z * s)
    bpy.ops.object.text_add(location=(c * cell - 2.2, 0, -r * cell - 2.3), rotation=(math.radians(90), 0, 0))
    t = bpy.context.object
    t.data.body = o.name.replace('head_', '').replace('body_', '').replace('hat_', '')
    t.data.size = 0.42
sc = bpy.context.scene
cam = bpy.data.cameras.new('c')
cam.type = 'ORTHO'
co = bpy.data.objects.new('c', cam)
sc.collection.objects.link(co)
cx = (cols - 1) * cell / 2
cz = -(rows - 1) * cell / 2
d = {'front': Vector((0, -1, 0)), 'back': Vector((0, 1, 0.15)), 'angle': Vector((0.6, -0.8, 0.35))}[view].normalized()
co.location = Vector((cx, 0, cz)) + d * 40
co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = 1600, 900
cam.ortho_scale = max(cols * cell * 1.04, rows * cell * 1.04 * 16 / 9)
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.color_type = 'MATERIAL'
sh.show_cavity = True
sc.world = bpy.data.worlds.new('w')
sc.world.color = (0.2, 0.32, 0.25)
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = outp
bpy.ops.render.render(write_still=True)
print('rendered', outp, n, 'models')
