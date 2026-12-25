"""Stage 2: high -> low normal and AO maps. python bake.py <kind> <workdir> [size]"""
import sys, bpy, numpy as np
KIND, OUT = sys.argv[1], sys.argv[2]; SZ = int(sys.argv[3]) if len(sys.argv) > 3 else 2048
bpy.ops.wm.open_mainfile(filepath=f'{OUT}/{KIND}.blend'); scn = bpy.context.scene
scn.render.engine = 'CYCLES'; scn.cycles.device = 'CPU'; scn.render.threads_mode = 'FIXED'; scn.render.threads = 3
names = [o.name[:-4] for o in bpy.data.objects if o.name.endswith('_low')]
w = scn.world or bpy.data.worlds.new('w'); scn.world = w; w.light_settings.distance = .35
imgs = {k: bpy.data.images.new(k, SZ, SZ, float_buffer=True, is_data=True) for k in ('normal', 'ao')}
mat = bpy.data.materials.new('bake'); mat.use_nodes = True; node = mat.node_tree.nodes.new('ShaderNodeTexImage'); mat.node_tree.nodes.active = node
for o in bpy.data.objects: o.data.materials.clear(); o.data.materials.append(mat)
for o in bpy.data.objects: o.hide_render = o.name.endswith('_low')
b = scn.render.bake; b.use_selected_to_active = True; b.margin = 6; b.use_clear = False; b.margin_type = 'EXTEND'
ext = {'skin': .012, 'shirt': .02, 'trousers': .02, 'sack': .025, 'boot': .015, 'barrel': .015, 'hoops': .006, 'chain': .006, 'braces': .006, 'eye': .004, 'teeth': .003}
for k, n in (('normal', 1), ('ao', 24)):
    node.image = imgs[k]; scn.cycles.samples = n
    for m in names:
        lo, hi = bpy.data.objects[m + '_low'], bpy.data.objects[m + '_high']
        for o in bpy.data.objects: o.select_set(False)
        lo.hide_render = False; hi.select_set(True); lo.select_set(True); bpy.context.view_layer.objects.active = lo
        b.cage_extrusion = ext[m]; b.max_ray_distance = ext[m] * 2.6
        bpy.ops.object.bake(type='NORMAL' if k == 'normal' else 'AO'); lo.hide_render = True
    a = np.empty(SZ * SZ * 4, np.float32); imgs[k].pixels.foreach_get(a); a = a.reshape(SZ, SZ, 4)
    np.save(f'{OUT}/{KIND}_{k}.npy', (a[..., :3] if k == 'normal' else a[..., 0]).astype(np.float16)); print(k, 'done')
