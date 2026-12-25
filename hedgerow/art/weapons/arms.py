"""python arms.py bake|paint : hand mesh (subdivided MakeHuman), sleeve, textures and client/public/models/arms.glb"""
import sys, os, io, json, struct, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from armsrc import load, BONES
OUT = os.environ.get('GUN_WORK', '/tmp/guns'); PUB = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../client/public/models'); SIZE = 2048
A = load(); H, T_, AX = A['head'], A['tail'], A['ax']
unit = lambda v: v / np.linalg.norm(v, axis=-1, keepdims=True)
FB = [b for b in BONES if b[0] == 'f' and b[1:].isdigit()]
DORS = {}
for b in FB: DORS[b] = unit(np.cross(AX[b], unit(T_[b] - H[b])))          # dorsal direction of every phalanx
for b in FB:
    if DORS[b][1] < 0 and b[1] != '1': DORS[b] = -DORS[b]
if DORS['f12'] @ np.array([-0.5, 0.6, 0.2]) < 0:
    for j in '123': DORS['f1' + j] = -DORS['f1' + j]


def bake():
    import bpy, bmesh
    bpy.ops.wm.read_factory_settings(use_empty=True)
    P, W = A['P'], A['W']; ok = np.zeros(len(P), bool); hb = W[:, 3:].sum(1) > 0.02; ok[hb] = True; ok |= (W[:, 2] > 0.3) & (P[:, 2] < 0.085)
    faces = [f for f in A['F'] if all(ok[v] for v in f)]; used = sorted({v for f in faces for v in f}); ix = {v: i for i, v in enumerate(used)}
    me = bpy.data.meshes.new('hand'); me.from_pydata([tuple(P[v]) for v in used], [], [[ix[v] for v in f][::-1 if A['det'] < 0 else 1] for f in faces]); o = bpy.data.objects.new('hand', me); bpy.context.scene.collection.objects.link(o)
    for i, b in enumerate(BONES):
        g = o.vertex_groups.new(name=b)
        for v in used:
            if W[v, i] > 0.001: g.add([ix[v]], float(W[v, i]), 'REPLACE')
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    md = o.modifiers.new('s', 'SUBSURF'); md.levels = 1; bpy.ops.object.modifier_apply(modifier='s')
    # seam along the sides of the hand: back and palm become two islands
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update(); dl = bm.verts.layers.deform.active; side = {}
    for f in bm.faces:
        w = np.zeros(len(BONES))
        for v in f.verts:
            for k, x in v[dl].items(): w[k] += x
        b = BONES[int(w.argmax())]; d = DORS.get(b, np.array([0, 1.0, 0])); side[f] = np.array(f.normal) @ d
    for _ in range(3): side = {f: 0.5 * side[f] + 0.5 * np.mean([side[g] for e in f.edges for g in e.link_faces if g != f] or [side[f]]) for f in bm.faces}
    # clean up islands of the wrong sign
    for e in bm.edges:
        e.seam = bool(len(e.link_faces) == 2 and (side[e.link_faces[0]] > 0) != (side[e.link_faces[1]] > 0)); e.smooth = True
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0.004); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=0.004, rotate=True); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
    print('hand tris', len(me.polygons), 'verts', len(me.vertices))
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.threads_mode = 'FIXED'; sc.render.threads = 3
    m = bpy.data.materials.new('b'); m.use_nodes = True; me.materials.append(m); nt = m.node_tree; N = nt.nodes; N.clear()
    out, em, img = N.new('ShaderNodeOutputMaterial'), N.new('ShaderNodeEmission'), N.new('ShaderNodeTexImage')
    im = bpy.data.images.new('b', SIZE, SIZE, float_buffer=True, alpha=False); im.colorspace_settings.name = 'Non-Color'; img.image = im; nt.links.new(em.outputs[0], out.inputs[0]); N.active = img
    geo, ao = N.new('ShaderNodeNewGeometry'), N.new('ShaderNodeAmbientOcclusion'); ao.samples = 16; res = {}
    vc = N.new('ShaderNodeValue'); vc.outputs[0].default_value = 1
    for name, src, spp, dist in (('mask', vc.outputs[0], 1, 0), ('pos', geo.outputs['Position'], 1, 0), ('nrm', geo.outputs['Normal'], 1, 0), ('ao', ao.outputs['AO'], 4, 0.015)):
        if dist: ao.inputs['Distance'].default_value = dist
        nt.links.new(src, em.inputs[0]); sc.cycles.samples = spp; bpy.ops.object.bake(type='EMIT', margin=0, use_clear=True)
        a = np.empty(SIZE * SIZE * 4, np.float32); im.pixels.foreach_get(a); res[name] = a.reshape(SIZE, SIZE, 4)[..., :3]
    # vertex data per loop, welded
    n = len(me.loops); vi = np.empty(n, int); me.loops.foreach_get('vertex_index', vi); uv = np.empty(n * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    co = np.array([v.co for v in me.vertices]); no = np.array([v.normal for v in me.vertices]); w = np.zeros((len(co), len(BONES)))
    for v in me.vertices:
        for g in v.groups: w[v.index, g.group] = g.weight
    key = np.round(np.c_[vi, uv * 1e5]).astype(np.int64); u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    np.savez(f'{OUT}/hand.npz', V=co[vi[first]], N=no[vi[first]], UV=uv[first], W=w[vi[first]], I=inv.reshape(-1, 3), **res)


def paint_skin():
    from surface import lin, srgb, fbm, vnoise, ss, mix, height_to_normal, dilate, blur_masked
    from PIL import Image
    d = np.load(f'{OUT}/hand.npz'); m = d['mask'][..., 0] > 0.5; p = d['pos'][m].astype(np.float32); n = d['nrm'][m].astype(np.float32); ao = blur_masked(d['ao'][..., 0], m, 1.5)[m]; k = len(p)
    # nearest phalanx, position along it
    best = np.full(k, 9.0); who = np.zeros(k, int); S = np.zeros(k); lat = np.zeros(k); dor = n[:, 1].copy()
    for i, b in enumerate(FB):
        a, t = H[b], T_[b]; v = t - a; L2 = v @ v; s = ((p - a) @ v) / L2; q = a + np.clip(s, 0, 1)[:, None] * v; dist = np.linalg.norm(p - q, axis=1); u = dist < best
        best[u] = dist[u]; who[u] = i; S[u] = s[u]; x = unit(AX[b][None])[0]; lat[u] = ((p - a) @ x)[u]; dor[u] = (n @ DORS[b])[u]
    on = best < 0.013; back = ss(-0.1, 0.45, dor); palm = ss(0.1, -0.35, dor)
    Hh = np.zeros(k); dark = np.zeros(k); red = np.zeros(k); jit = (fbm(p, 260, 3, 3) - 0.5)
    J = np.array([int(FB[i][2]) for i in who]); Fi = np.array([int(FB[i][1]) for i in who]); Ls = np.array([np.linalg.norm(T_[b] - H[b]) for b in FB])[who]
    def folds(b, count, gap, depth, mask, sway=0.0, w=0.00055, jitter=0.0013, ink=0.32):
        nonlocal Hh, dark
        a = H[b]; nx = unit((T_[b] - H[b])[None])[0]; prev = 'f%s%d' % (b[1], int(b[2]) - 1); pr = unit((T_[prev] - H[prev])[None])[0] if prev in H else nx; axx = unit((nx + pr)[None])[0]
        near = np.linalg.norm(p - a, axis=1) < 0.021; c = (p - a) @ axx; x = (p - a) @ unit(AX[b][None])[0]
        for i in range(count):
            off = (i - (count - 1) / 2) * gap; l = c - off - jit * jitter * 2 - sway * (x / 0.008) ** 2 * (1 if off >= 0 else -1); g = near * mask * np.exp(-(l / w) ** 2) * (0.55 + 0.9 * vnoise(p, 130, 90 + i)); Hh -= depth * g; dark += ink * g
    for f in range(2, 6):
        folds(f'f{f}2', 7, 0.0019, 2.6e-4, back, 0.0014, 0.0005); folds(f'f{f}3', 4, 0.0014, 2.0e-4, back, 0.0006, 0.0004); folds(f'f{f}1', 4, 0.0034, 0.9e-4, back * (np.linalg.norm(p - H[f'f{f}1'], axis=1) < 0.0125), 0.001, 0.0008, 0.0016, 0.12)
        folds(f'f{f}2', 2, 0.0026, 5e-4, palm, 0, 0.0007); folds(f'f{f}3', 1, 0.002, 5e-4, palm, 0, 0.0007)
        a = H[f'f{f}1'] + np.array([0, -0.006, -0.017]); l = (p - a) @ unit((T_[f'f{f}1'] - H[f'f{f}1'])[None])[0] - jit * 0.002
        for o in (0, 0.0028): g = (np.linalg.norm(p - a, axis=1) < 0.015) * palm * np.exp(-((l - o) / 0.0008) ** 2); Hh -= 5e-4 * g; dark += 0.6 * g
    folds('f13', 5, 0.0018, 2.6e-4, back, 0.001, 0.0005); folds('f13', 2, 0.0026, 4e-4, palm, 0, 0.0007); folds('f12', 3, 0.0035, 1.2e-4, back, 0, 0.0009)
    # palm lines
    def line(pts, w, depth):
        nonlocal Hh, dark
        P = np.array(pts, float) / 1000; dd = np.full(k, 9.0); xz = p[:, [0, 2]] + jit[:, None] * 0.003
        for a, b in zip(P[:-1], P[1:]): v = b - a; t = np.clip(((xz - a) @ v) / (v @ v), 0, 1); dd = np.minimum(dd, np.linalg.norm(xz - a - t[:, None] * v, axis=1))
        g = np.exp(-(dd / w) ** 2) * palm * (p[:, 2] > -0.125) * (~on | (J == 1)); Hh -= depth * g; dark += 0.4 * g
    line([(38, -86), (20, -80), (4, -86), (-14, -103)], 0.0009, 6e-4); line([(-36, -82), (-10, -76), (14, -66), (30, -56)], 0.0009, 5.5e-4); line([(-36, -84), (-18, -72), (-4, -50), (-2, -22), (-6, -6)], 0.001, 6.5e-4)
    for i in range(3): line([(-22, 2 + i * 5), (0, 0 + i * 5), (24, 3 + i * 5)], 0.0007, 3e-4)
    # tendons, veins, knuckles
    for f in range(2, 6):
        a, b = np.array([H[f'f{f}1'][0] * 0.35, H[f'f{f}1'][2] * 0.25]), H[f'f{f}1'][[0, 2]]; v = b - a; t = np.clip(((p[:, [0, 2]] - a) @ v) / (v @ v), 0, 1); q = np.linalg.norm(p[:, [0, 2]] - a - t[:, None] * v, axis=1)
        Hh += 9e-4 * np.exp(-(q / 0.0028) ** 2) * back * ss(0, 0.3, t) * (p[:, 2] < 0)
    hand = back * (p[:, 2] < 0.05) * (~on | ((J == 1) & (S < 0.2)))
    vn = np.abs(fbm(p + (fbm(p, 60, 2, 7)[:, None] - 0.5) * 0.02, (42, 42, 20), 2, 17) - 0.5); vein = ss(0.032, 0.008, vn) * hand; Hh += 5.5e-4 * vein
    # fine skin: crossed lines on the back, ridges on the palm, pores everywhere
    wob = (fbm(p, 420, 2, 23)[:, None] - 0.5) * 0.0022; q = p + wob
    lines = np.abs(vnoise(q, (900, 900, 420), 31) - 0.5) + np.abs(vnoise(q, (520, 700, 1200), 33) - 0.5); cell = vnoise(p, 1500, 37); pore = ss(0.8, 0.92, vnoise(p, 1100, 39))
    Hh += ((lines - 0.4) * 2.6e-4 + (cell - 0.5) * 7e-5) * (0.35 + 0.65 * back) - pore * 1.2e-4
    # nails
    nail = np.zeros(k); edge = np.zeros(k); tip = np.zeros(k)
    for f in range(1, 6):
        b = f'f{f}3'; s = who == FB.index(b); wd = 0.0076 if f == 1 else 0.0050 if f == 5 else 0.0061; u = lat / wd; v = (S - 0.76) / (0.40 if f > 1 else 0.38); r = np.where(v > 0, np.maximum(np.abs(u), np.abs(v)) * 0.5 + 0.5 * np.hypot(u, v), (np.abs(u) ** 2.6 + np.abs(v) ** 2.6) ** (1 / 2.6))
        inn = s * (dor > 0.05); nail = np.maximum(nail, inn * ss(1.03, 0.97, r)); edge = np.maximum(edge, inn * np.exp(-((r - 1.05) / 0.07) ** 2)); tip = np.maximum(tip, inn * ss(1.03, 0.97, r) * ss(0.62, 0.78, v))
    # colour
    cl = fbm(p, 55, 4, 41); fine = fbm(p, 420, 3, 43); base = mix(lin(156, 108, 84), lin(186, 140, 113), np.clip(cl * 1.5 - 0.25, 0, 1)[:, None]); col = np.where(True, base, base)
    col = mix(col, lin(182, 124, 102), (0.5 * palm)[:, None])
    kn = np.zeros(k)
    for b in FB: kn += np.exp(-(np.linalg.norm(p - H[b], axis=1) / 0.0125) ** 2) * back * (0.8 if b[2] != '1' else 0.6)
    red = np.clip(kn + on * (J == 3) * ss(0.3, 1.0, S) * 0.65 + palm * ss(0.5, 0.7, cl) * 0.4, 0, 1); col = mix(col, lin(158, 82, 66), (0.5 * red)[:, None])
    col = mix(col, lin(146, 120, 108), (0.34 * vein)[:, None]); col = col * (0.86 + 0.28 * fine)[:, None] * (1 - 0.18 * pore)[:, None]
    mot = fbm(p, 170, 4, 81); col = col * (0.78 + 0.44 * mot)[:, None]; fre = ss(0.74, 0.8, fbm(p, 300, 2, 47)) * back; col = mix(col, lin(140, 86, 60), (0.3 * fre)[:, None])
    grime = np.clip(ss(0.46, 0.72, fbm(p, 34, 5, 51)) * 0.6 + ss(0.55, 0.75, fbm(p, 130, 4, 53)) * 0.35 + (1 - ao) * 0.5, 0, 1); depth = np.clip(dark, 0, 1)
    col = mix(col, lin(150, 82, 62), (0.5 * depth)[:, None])
    col = mix(col, lin(62, 45, 34), np.clip(0.62 * grime ** 1.3 + 0.7 * depth * (0.35 + grime) + 0.55 * edge, 0, 0.8)[:, None])
    ncol = mix(lin(178, 126, 108), lin(190, 164, 138), tip[:, None]) * (0.9 + 0.2 * fbm(p, (200, 200, 60), 2, 57))[:, None]; ncol = mix(ncol, lin(66, 48, 36), (0.9 * tip * ss(0.35, 0.6, fbm(p, 260, 2, 59)) + 0.4 * grime)[:, None]); col = mix(col, ncol, nail[:, None])
    Hh += 2.2e-4 * nail - 3.2e-4 * edge; Hh = np.where(nail > 0.5, 2.2e-4 + (vnoise(p, (900, 900, 60), 61) - 0.5) * 1e-5, Hh)
    rough = np.clip(0.50 + 0.2 * (mot - 0.5) + 0.16 * (cell - 0.5) + 0.14 * grime + 0.1 * depth - 0.05 * red, 0.3, 0.9); rough = mix(rough, 0.34 + 0.2 * grime, nail)
    full = lambda a, bg=0.0: (lambda o: (o.__setitem__(m, a), o)[1])(np.full((SIZE, SIZE) + a.shape[1:], bg, np.float32))
    flat = np.zeros((SIZE, SIZE, 3), np.float32); flat[..., :2] = 0.5; flat[..., 2] = 1
    nm = height_to_normal(full(Hh), d['pos'], m.astype(int), flat); aoo = np.clip(ao - 0.35 * depth, 0, 1)
    img = lambda a: Image.fromarray((np.clip(dilate(a, m)[::-1], 0, 1) * 255 + 0.5).astype(np.uint8))
    return img(srgb(full(col * (0.8 + 0.2 * ao)[:, None]))), img(nm * 0.5 + 0.5), img(np.stack([full(aoo), full(rough), full(np.zeros(k))], -1)), d


def sleeve():
    """A tube of cloth round the arm with folds, a buttoned cuff and a turned-in hem; textures straight from its height field."""
    from surface import fbm, vnoise, ss, mix, tri
    from PIL import Image
    from scipy.ndimage import gaussian_filter as gf
    P, W = A['P'], A['W']; arm = (W[:, :3].sum(1) > 0.4); pts = P[arm]
    e, w0 = H['fore'], H['hand']; up = unit((H['upper'] - e)[None])[0]; fd = unit((e - w0)[None])[0]
    raw = np.array([w0 + fd * s for s in np.linspace(-0.026, np.linalg.norm(e - w0), 60)] + [e + up * s for s in np.linspace(0.004, 0.17, 40)])
    for _ in range(60): raw[1:-1] = 0.5 * raw[1:-1] + 0.25 * (raw[:-2] + raw[2:])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(raw, axis=0), axis=1))]; tot = L[-1]
    axis = lambda s: np.stack([np.interp(s, L, raw[:, i]) for i in range(3)], -1); tang = lambda s: unit(axis(np.minimum(s + 0.004, tot)) - axis(np.maximum(s - 0.004, 0)))
    samp = np.linspace(0, tot, 60); C = axis(samp); dd = np.linalg.norm(pts[:, None] - C[None], axis=2); near = dd.argmin(1); rad = np.array([np.percentile(dd[near == i, i], 85) if (near == i).sum() > 6 else np.nan for i in range(60)])
    ok = ~np.isnan(rad); rad = gf(np.interp(samp, samp[ok], rad[ok]), 3); print('arm radius', rad.min().round(4), rad.max().round(4), 'length', tot.round(3))
    r0 = lambda s: np.interp(s, samp, rad) + np.interp(s, [0, 0.055, 0.075, 0.13, tot], [0.0025, 0.0042, 0.0125, 0.013, 0.013])
    CUFF = 0.058; elbow = np.linalg.norm(e - w0) + 0.026; Hs, Ws = 2048, 2048
    def coords(s, th):
        c = 0.045; return np.stack([np.cos(th) * c, np.sin(th) * c, s], -1).reshape(-1, 3).astype(np.float32)
    def macro(s, th):
        q = coords(s, th); q = q + (fbm(q, 14, 2, 5)[:, None] - 0.5) * 0.05
        q2 = q.copy(); q2[:, 2] += 0.35 * q[:, 0] + 0.2 * q[:, 1]
        a = 1 - np.abs(fbm(q2, (13, 13, 40), 2, 9) - 0.5) * 5.5; b = 1 - np.abs(fbm(q2 * [1, 1, 1], (22, 22, 70), 2, 19) - 0.5) * 5
        S_ = s.ravel(); env = 0.35 + 0.9 * np.exp(-((S_ - elbow) / 0.055) ** 2) + 0.9 * np.exp(-((S_ - CUFF - 0.03) / 0.032) ** 2) + 0.35 * ss(0.12, 0.3, S_)
        env *= ss(CUFF - 0.003, CUFF + 0.014, S_) ; cuffw = 0.0007 * (fbm(q, 45, 2, 29) - 0.5) * 2 * (S_ < CUFF)
        gather = np.exp(-((S_ - CUFF) / 0.012) ** 2) * (S_ > CUFF) * 0.0011 * np.sin(th.ravel() * 19 + 5 * fbm(q, 20, 2, 39))
        return ((np.clip(a, 0, 1) ** 1.6 * 0.0046 + np.clip(b, 0, 1) ** 1.6 * 0.0017 - 0.0016) * env + cuffw + gather + np.where(S_ < CUFF, 0.0021, 0)).reshape(s.shape)
    # textures: rows = s (v up), columns = theta
    s, th = np.meshgrid((np.arange(Hs) + 0.5) / Hs * tot, (np.arange(Ws) + 0.5) / Ws * 2 * np.pi, indexing='ij'); mc = macro(s, th); du = 2 * np.pi * 0.05 / Ws; dv = tot / Hs
    x = th * 0.05; q = coords(s, th); det = np.zeros_like(s)
    tw = 0.00125; a = tri((x + s * 0.9) / tw + 0.15 * vnoise(q, 300, 3).reshape(s.shape)); fz = fbm(q, 1500, 2, 13).reshape(s.shape); slub = vnoise(q, (900, 900, 60), 15).reshape(s.shape)
    det += 1.1e-4 * a + 6e-5 * (fz - 0.5) + 5e-5 * (slub - 0.5); TH0 = 5.2 * 0.05      # seam line of the placket
    dark = np.zeros_like(s); stitch = np.zeros_like(s)
    def seam(d, along, depth=5e-4):   # a row of stitches at distance d from a line
        nonlocal det, dark, stitch
        dash = ss(0.25, 0.4, tri(along / 0.0031)); g = np.exp(-(d / 0.00045) ** 2); det += -depth * 0.6 * np.exp(-(d / 0.0011) ** 2) + g * dash * 5e-4; stitch += g * dash; dark += 0.35 * np.exp(-(d / 0.0009) ** 2) * (1 - g * dash)
    incuff = s < CUFF
    for c in (0.0035, CUFF - 0.0035, CUFF - 0.0075): seam(s - c, x)
    det += -9e-4 * np.exp(-((s - CUFF) / 0.0008) ** 2); dark += 0.8 * np.exp(-((s - CUFF) / 0.0013) ** 2)
    pl = x - TH0; det += incuff * 1.1e-3 * ss(0.0004, -0.0004, pl) * ss(-0.03, -0.012, pl); dark += incuff * 0.7 * np.exp(-((pl - 0.0004) / 0.0009) ** 2); seam(np.where(incuff, pl + 0.0035, 1), s)
    sm = np.abs(x - 0.5 * np.pi * 0.05 * 4 / 4 * 0.6); ends = ~incuff; det += -6e-4 * np.exp(-(sm / 0.0007) ** 2) * ends; dark += 0.6 * np.exp(-(sm / 0.0011) ** 2) * ends; seam(np.where(ends, x - 0.5 * np.pi * 0.05 * 0.6 - 0.0026, 1), s)
    h = mc + det; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * du); gy = np.gradient(h, dv, axis=0)
    # the mesh already carries the coarse folds: subtract what 48 x 72 vertices can show
    lowm = gf(mc, (Hs / 72 * 0.55, Ws / 48 * 0.55), mode=('nearest', 'wrap')); gx -= (np.roll(lowm, -1, 1) - np.roll(lowm, 1, 1)) / (2 * du); gy -= np.gradient(lowm, dv, axis=0)
    nm = np.stack([-gx, -gy, np.ones_like(gx)], -1); nm = unit(nm)
    occ = np.clip((gf(mc, (18, 18), mode=('nearest', 'wrap')) - mc) * 340, 0, 1) * 0.6 + np.clip((gf(mc, (55, 55), mode=('nearest', 'wrap')) - mc) * 240, 0, 1) * 0.5; ao = np.clip(1 - occ - 0.4 * dark, 0.1, 1)
    cl = fbm(q, 22, 5, 71).reshape(s.shape); wear = np.clip((mc - gf(mc, (26, 26), mode=('nearest', 'wrap'))) * 420, 0, 1); dirt = ss(0.5, 0.78, fbm(q, 16, 5, 73)).reshape(s.shape) * 0.32 + ss(0.045, 0.0, s) * 0.45 * cl
    val = (0.70 + 0.15 * a * 0.8 + 0.14 * (fz - 0.5) + 0.10 * (slub - 0.5) + 0.2 * (cl - 0.5) + 0.12 * wear) * (1 - 0.34 * dark) * (0.72 + 0.28 * ao)
    col = val[..., None] * np.array([1, 0.985, 0.95]); col = mix(col, col * np.array([0.62, 0.53, 0.43]), np.clip(dirt, 0, 1)[..., None]); col = mix(col, np.array([0.80, 0.77, 0.68]) * (0.8 + 0.4 * fz[..., None]), np.clip(stitch, 0, 1)[..., None] * 0.55)
    orm = np.stack([ao, np.clip(0.86 + 0.1 * (fz - 0.5) - 0.06 * wear, 0, 1), np.zeros_like(s)], -1)
    # patch of texture for the buttons, top right corner
    n_ = 96; yy, xx = np.mgrid[0:n_, 0:n_]; R = np.hypot(xx - n_ / 2, yy - n_ / 2) / (n_ / 2); hole = np.min([np.hypot(xx - n_ / 2 - i * 11, yy - n_ / 2 - j * 11) for i in (-1, 1) for j in (-1, 1)], 0) < 5
    col[-n_:, -n_:] = (np.array([0.62, 0.52, 0.42]) * (0.75 + 0.25 * ss(0.62, 0.7, R))[..., None]) * (1 - 0.8 * hole)[..., None]; orm[-n_:, -n_:] = [1, 0.42, 0]; nm[-n_:, -n_:] = [0, 0, 1]
    img = lambda a, z: Image.fromarray((np.clip(a[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)).resize((z, z), Image.LANCZOS)
    tex = img(col, 1024), img(nm * 0.5 + 0.5, 2048), img(orm, 1024)
    # mesh
    nt, ns = 48, 72; ss_ = np.linspace(0, tot, ns); X = [[0, 1, 0]]; V, UV, WW, I = [], [], [], []
    rows = [(0.02, -0.0036, 0.0), (0.006, -0.0030, 0.004), (0.0006, -0.0024, 0.002), (0.0, -0.0008, 0.0)] + [(float(q), 0.0, float(q)) for q in ss_[1:]]
    t_ = np.linspace(0, 2 * np.pi, nt + 1); arms = P[arm]; aw = W[arm][:, :4]; aw = aw / aw.sum(1, keepdims=True)
    for sr, off, vs in rows:
        c = axis(np.array([sr]))[0]; t = tang(np.array([sr]))[0]; bx_ = unit((np.array([1, 0, 0]) - t * t[0])[None])[0]; by = np.cross(t, bx_); lm = lowm[min(Hs - 1, int(sr / tot * Hs))][(np.minimum(t_ / (2 * np.pi), 1) * Ws).astype(int) % Ws]
        r = r0(sr) + off + lm; flat = 1 - 0.13 * np.exp(-(sr / 0.09) ** 2)
        for j, tt in enumerate(t_): V.append(c + bx_ * np.cos(tt) * r[j] * (1.06 if sr < 0.09 else 1.0) + by * np.sin(tt) * r[j] * flat); UV.append((tt / (2 * np.pi), min(vs, tot) / tot))
        # smooth analytic weights along the sleeve: hand -> twist -> fore -> upper
        el = np.linalg.norm(e - w0) + 0.026; w = np.zeros(len(BONES)); kf = ss(el + 0.045, el - 0.045, sr); tw_ = ss(el * 0.85, el * 0.25, sr); w[0] = 1 - kf; w[1] = kf * (1 - tw_); w[2] = kf * tw_; WW += [w] * (nt + 1)
    for i in range(len(rows) - 1):
        for j in range(nt): a_, b_ = i * (nt + 1) + j, (i + 1) * (nt + 1) + j; I += [(a_, b_, a_ + 1), (a_ + 1, b_, b_ + 1)]
    V, UV, WW = np.array(V), np.array(UV), np.array(WW)
    if True:   # orient outwards
        I = np.array(I); fc = V[I]; nn = np.cross(fc[:, 1] - fc[:, 0], fc[:, 2] - fc[:, 0]); mid = fc.mean(1); cc = C[np.linalg.norm(mid[:, None] - C[None], axis=2).argmin(1)]
        if ((nn * (mid - cc)).sum(1) > 0).mean() < 0.5: I = I[:, ::-1]
    N = np.zeros_like(V); fc = V[I]; nn = np.cross(fc[:, 1] - fc[:, 0], fc[:, 2] - fc[:, 0]); [np.add.at(N, I[:, i], nn) for i in range(3)]
    for i in range(len(rows)): a_, b_ = i * (nt + 1), i * (nt + 1) + nt; N[a_] = N[b_] = N[a_] + N[b_]
    N = unit(N)
    # two buttons on the cuff
    for sb in (0.02, 0.04):
        tb = (TH0 - 0.0105) / 0.05; i = np.argmin(np.linalg.norm(V[:len(rows) * (nt + 1)] - (axis(np.array([sb]))[0]), axis=1)); row = 3 + int(np.argmin(np.abs(ss_ - sb))); j = int(round(tb / (2 * np.pi) * nt)); c, nb = V[row * (nt + 1) + j], N[row * (nt + 1) + j]; ta = unit(np.cross(nb, [0, 0, 1.0])[None])[0]; bb = np.cross(nb, ta); st = len(V); vv, uu, nn2 = [], [], []
        for r, hh in ((0.0062, 0.0004), (0.0062, 0.0022), (0.0054, 0.0029), (0.0044, 0.0026), (0.0038, 0.002)):
            for q_ in range(16): g = q_ / 16 * 2 * np.pi; dr = ta * np.cos(g) + bb * np.sin(g); vv.append(c + dr * r + nb * hh); uu.append((1 - 48 / 2048 + np.cos(g) * r / 0.0066 * 44 / 2048, 1 - 48 / 2048 + np.sin(g) * r / 0.0066 * 44 / 2048)); nn2.append(unit((dr * (1 if r > 0.006 else 0.3) + nb)[None])[0])
        vv.append(c + nb * 0.002); uu.append((1 - 48 / 2048, 1 - 48 / 2048)); nn2.append(nb); f = []
        for r in range(4):
            for q_ in range(16): a_, b_ = st + r * 16 + q_, st + r * 16 + (q_ + 1) % 16; f += [(a_, b_, a_ + 16), (b_, b_ + 16, a_ + 16)]
        f += [(st + 64 + q_, st + 64 + (q_ + 1) % 16, st + 80) for q_ in range(16)]; f = np.array(f); V = np.vstack([V, vv]); UV = np.vstack([UV, uu]); N = np.vstack([N, nn2]); WW = np.vstack([WW, [WW[row * (nt + 1)]] * len(vv)])
        g = V[f[0]]; f = f[:, ::-1] if np.cross(g[1] - g[0], g[2] - g[0]) @ (g.mean(0) - c - nb * 0.0013) < 0 else f; I = np.vstack([I, f])
    print('sleeve tris', len(I)); return V, N, UV, WW, I, tex


def glb(path, meshes, images):
    """meshes: (name, V, N, UV, W, I, material index); one skin per side (names end in R / L)."""
    bb = bytearray(); views, acc, nodes, gm = [], [], [], []
    def view(b, target=None):
        while len(bb) % 4: bb.append(0)
        views.append(dict(buffer=0, byteOffset=len(bb), byteLength=len(b), **({'target': target} if target else {}))); bb.extend(b); return len(views) - 1
    def access(a, ct, ty, tg=None, mm=False): v = view(a.tobytes(), tg); acc.append(dict(bufferView=v, componentType=ct, count=len(a), type=ty, **(dict(min=a.min(0).tolist(), max=a.max(0).tolist()) if mm else {}))); return len(acc) - 1
    par = {'upper': None, 'fore': None, 'twist': None, 'hand': None, **{f'f{f}{j}': ('hand' if j == 1 else f'f{f}{j - 1}') for f in range(1, 6) for j in (1, 2, 3)}}; skins = []; roots = []
    for sd in 'RL':
        sg = np.array([1 if sd == 'R' else -1, 1, 1.0]); ix = {}
        for b in BONES: ix[b] = len(nodes); nodes.append(dict(name=f'{b}_{sd}', translation=((H[b] - (H[par[b]] if par[b] else 0)) * sg).tolist()))
        for b in BONES:
            ch = [ix[c] for c in BONES if par[c] == b]
            if ch: nodes[ix[b]]['children'] = ch
        root = len(nodes); nodes.append(dict(name=f'arm_{sd}', children=[ix[b] for b in BONES if not par[b]])); roots.append(root)
        ib = np.tile(np.eye(4, dtype=np.float32), (len(BONES), 1, 1))
        for i, b in enumerate(BONES): ib[i, 3, :3] = -H[b] * sg
        skins.append(dict(joints=[ix[b] for b in BONES], inverseBindMatrices=access(ib.reshape(-1, 16), 5126, 'MAT4'), skeleton=root))
    for name, V, N, UV, W, I, mat in meshes:
        W = W / np.maximum(W.sum(1, keepdims=True), 1e-9); o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w /= w.sum(1, keepdims=True)
        for si, sd in enumerate('RL'):
            sg = np.array([1 if sd == 'R' else -1, 1, 1.0]); idx = I if sd == 'R' else I[:, ::-1]
            at = dict(POSITION=access((V * sg).astype('<f4'), 5126, 'VEC3', 34962, True), NORMAL=access((N * sg).astype('<f4'), 5126, 'VEC3', 34962), TEXCOORD_0=access(np.c_[UV[:, 0], 1 - UV[:, 1]].astype('<f4'), 5126, 'VEC2', 34962), JOINTS_0=access(o.astype('u1'), 5121, 'VEC4', 34962), WEIGHTS_0=access(w.astype('<f4'), 5126, 'VEC4', 34962))
            gm.append(dict(name=name + sd, primitives=[dict(attributes=at, indices=access(idx.astype('<u2').ravel(), 5123, 'SCALAR', 34963), material=mat)])); roots.append(len(nodes)); nodes.append(dict(name=f'{name}_{sd}', mesh=len(gm) - 1, skin=si))
    ims = []
    for im, q in images: f = io.BytesIO(); im.save(f, 'WEBP', quality=q, method=6); ims.append(dict(bufferView=view(f.getvalue()), mimeType='image/webp')); print('image', im.size, len(f.getvalue()) // 1024, 'KB')
    texs = [dict(extensions=dict(EXT_texture_webp=dict(source=i)), sampler=0) for i in range(len(ims))]
    mt = lambda n, i, k: dict(name=n, pbrMetallicRoughness=dict(baseColorTexture=dict(index=i), metallicRoughnessTexture=dict(index=i + 2)), normalTexture=dict(index=i + 1), occlusionTexture=dict(index=i + 2), **k)
    js = dict(asset=dict(version='2.0'), extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'], scene=0, scenes=[dict(nodes=roots)], nodes=nodes, meshes=gm, skins=skins, accessors=acc, bufferViews=views, buffers=[dict(byteLength=0)], images=ims, textures=texs, samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)], materials=[mt('skin', 0, {}), mt('sleeve', 3, {})])
    while len(bb) % 4: bb.append(0)
    js['buffers'][0]['byteLength'] = len(bb); j = json.dumps(js).encode(); j += b' ' * (-len(j) % 4)
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(bb)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(bb), b'BIN\0') + bytes(bb)); print(path, os.path.getsize(path) // 1024, 'KB')


if sys.argv[1] == 'bake': bake()
if sys.argv[1] == 'paint':
    a, n, o, d = paint_skin(); V, N, UV, W, I, tex = sleeve()
    a.save(f'{OUT}/skin_albedo.png'); n.save(f'{OUT}/skin_normal.png'); tex[0].save(f'{OUT}/sleeve_albedo.png'); tex[1].save(f'{OUT}/sleeve_normal.png')
    from PIL import Image
    glb(f'{PUB}/arms.glb', [('hand', d['V'], d['N'], d['UV'], d['W'], d['I'], 0), ('sleeve', V, N, UV, W, I, 1)], [(i.resize((z, z), Image.LANCZOS), q) for i, z, q in ((a, 1536, 86), (n, 1024, 88), (o, 512, 80), (tex[0], 1024, 84), (tex[1], 1024, 86), (tex[2], 512, 80))])
