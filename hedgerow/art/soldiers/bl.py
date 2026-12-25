"""Small Blender helpers. Numpy arrays are in game space; Blender objects are x, -z, y."""
import bpy, math
import numpy as np
def B(V): V = np.asarray(V, float); return np.stack([V[..., 0], -V[..., 2], V[..., 1]], -1)
def G(V): V = np.asarray(V, float); return np.stack([V[..., 0], V[..., 2], -V[..., 1]], -1)
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def mesh(name, V, F, uv=None, mat=None, smooth=True):
    """uv: per-corner list matching F."""
    m = bpy.data.meshes.new(name); m.from_pydata(B(V).tolist(), [], [list(map(int, f)) for f in F]); m.update()
    if uv is not None:
        m.uv_layers.new(name='UVMap').data.foreach_set('uv', np.asarray(uv, np.float32).ravel())
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    if smooth: m.shade_smooth()
    if mat: m.materials.append(mat)
    return o
def coords(o, evaluated=True):
    if evaluated:
        o = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get('co', a); return G(a.reshape(-1, 3))
def mat(name, color, rough=.8, metal=0.):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*color, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    return m
def stage(res=(900, 900), samples=12, world=.55):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = samples; s.cycles.use_denoising = True; s.cycles.device = 'CPU'
    s.render.resolution_x, s.render.resolution_y = res; s.view_settings.view_transform = 'AgX'; s.cycles.max_bounces = 3
    s.render.threads_mode = 'FIXED'; s.render.threads = 3
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.75, .85, 1, 1); w.node_tree.nodes['Background'].inputs[1].default_value = world
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 3; l.angle = .1; l.color = (1, .93, .82); o = bpy.data.objects.new('sun', l); o.rotation_euler = (.9, 0, 2.5); s.collection.objects.link(o)
def shot(path, at, frm, fov=30):
    """at / frm in game space."""
    from mathutils import Vector
    s = bpy.context.scene; c = bpy.data.cameras.new('c'); c.lens_unit = 'FOV'; c.angle = math.radians(fov); o = bpy.data.objects.new('c', c); s.collection.objects.link(o)
    a, f = Vector(B(at)), Vector(B(frm)); o.location = f; o.rotation_euler = (a - f).to_track_quat('-Z', 'Y').to_euler(); s.camera = o
    s.render.filepath = path; bpy.ops.render.render(write_still=True)
