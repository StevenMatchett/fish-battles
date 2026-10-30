"""Perspective render of the assembled bar from a seat (layout check).
blender -b --factory-startup -P scene_preview.py -- <models_dir> <out.png> [seat_angle_deg]"""
import bpy, sys, os, math, json
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
d, outp = a[0], a[1]
ang = math.radians(float(a[2]) if len(a) > 2 else -90)
L = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'shared', 'layout.json')))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(d, 'room.glb'))
sc = bpy.context.scene
cam = bpy.data.cameras.new('c'); cam.lens = 22
co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co)
sa, sb = L['seats']['a'], L['seats']['b']
p = Vector((math.cos(ang) * (sa + 0.7), math.sin(ang) * (sb + 0.7), 1.65))
co.location = p
tgt = Vector((0, 0, 0.7))
co.rotation_euler = (tgt - p).to_track_quat('-Z', 'Y').to_euler()
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y = 1280, 720
sc.render.engine = 'BLENDER_WORKBENCH'
sh = sc.display.shading; sh.light = 'STUDIO'; sh.color_type = 'MATERIAL'; sh.show_cavity = True; sh.show_shadows = True
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = outp
bpy.ops.render.render(write_still=True)
