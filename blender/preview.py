"""Contact sheet: blender -b --factory-startup -P preview.py -- <models_dir> <out.png> [front|angle] [names,comma]"""
import bpy, sys, os, json, math
from mathutils import Vector

a = sys.argv[sys.argv.index('--') + 1:]
mdir, outp = a[0], a[1]
view = a[2] if len(a) > 2 else 'front'
only = a[3].split(',') if len(a) > 3 else None
man = json.load(open(os.path.join(mdir, 'manifest.json')))['models']
names = [n for n in man if (only is None or n in only)]
bpy.ops.wm.read_factory_settings(use_empty=True)
cols = 6 if len(names) > 12 else 4
cell = 5.0
rows = math.ceil(len(names) / cols)
for idx, n in enumerate(names):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(mdir, man[n]['file']))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == 'MESH']
    pts = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    ctr = (mn + mx) / 2
    s = 4.0 / max(mx - mn)
    emp = bpy.data.objects.new('g_' + n, None)
    bpy.context.scene.collection.objects.link(emp)
    for o in new:
        if o.parent is None:
            o.parent = emp
    r, c = divmod(idx, cols)
    emp.scale = (s, s, s)
    emp.location = (c * cell - ctr.x * s, 0 - ctr.y * s, -r * cell - ctr.z * s)
    # label
    bpy.ops.object.text_add(location=(c * cell - 1.2, 0, -r * cell - 2.3), rotation=(math.radians(90), 0, 0))
    t = bpy.context.object
    t.data.body = n
    t.data.size = 0.35
    t.data.materials.append(bpy.data.materials.new('lbl'))
sc = bpy.context.scene
cam = bpy.data.cameras.new('c')
cam.type = 'ORTHO'
cam.ortho_scale = max(cols, rows) * cell * 1.05
co = bpy.data.objects.new('c', cam)
sc.collection.objects.link(co)
cx = (cols - 1) * cell / 2
cz = -(rows - 1) * cell / 2
if view == 'front':
    co.location = (cx, -40, cz)
    co.rotation_euler = (math.radians(90), 0, 0)
else:
    d = Vector((0.55, -0.8, 0.45)).normalized()
    co.location = Vector((cx, 0, cz)) + d * 40
    co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = 1600, 900
cam.ortho_scale = max(cols * cell * 1.05, rows * cell * 1.05 * 16 / 9)
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading
sh.light = 'STUDIO'
sh.color_type = 'MATERIAL'
sh.show_cavity = False
sc.world = bpy.data.worlds.new('w')
sc.world.color = (0.55, 0.78, 0.9)
sc.render.film_transparent = False
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = outp
bpy.ops.render.render(write_still=True)
print('rendered', outp)
