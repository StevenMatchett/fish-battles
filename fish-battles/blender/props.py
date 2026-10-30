import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *


def plant_a():
    mat("Kelp", "#2f9e4a", rough=0.7)
    mat("KelpLight", "#6fd36a", rough=0.7)
    mat("KelpDark", "#1f7a3c", rough=0.7)
    b = B("PlantA")
    strands = [(0, 0, 8.2, 0.0), (-1.4, 0.6, 6.4, 1.3), (1.5, -0.4, 5.6, 2.4)]
    for si, (x0, y0, H, ph) in enumerate(strands):
        n = 9
        pts = []
        for i in range(n + 1):
            z = H * i / n
            pts.append(Vector((x0 + 0.45 * math.sin(z * 0.9 + ph) * (i / n + 0.2), y0 + 0.25 * math.sin(z * 0.7 + ph), z)))
        for i in range(n):
            r1 = 0.32 * (1 - i / n) + 0.1
            r2 = 0.32 * (1 - (i + 1) / n) + 0.1
            b.limb("Kelp", pts[i], pts[i + 1], r1, r2, seg=6, smooth=True)
            b.sphere("Kelp", pts[i], r1, seg=6, rings=4)
            if i >= 1:
                sgn = 1 if i % 2 else -1
                tip = pts[i] + Vector((sgn * 1.5, 0.15 * sgn, 1.3))
                b.blade("KelpLight" if i % 2 else "Kelp", pts[i], tip, 0.6, 0.07, seg=6, rings=4, ref=(0, 1, 0))
        b.blade("KelpLight", pts[-1], pts[-1] + Vector((0.1, 0, 1.2)), 0.5, 0.07, seg=6, rings=4, ref=(0, 1, 0))
    b.cone("KelpDark", (0, 0, 0.2), 1.6, 1.1, 0.4, seg=8)
    b.floor(0.0)
    return b.build()


def plant_b():
    mat("Grass", "#4cc24a", rough=0.7)
    mat("GrassLight", "#9be05a", rough=0.7)
    mat("GrassDark", "#2c9442", rough=0.7)
    b = B("PlantB")
    rnd = random.Random(7)
    mats = ["Grass", "GrassLight", "GrassDark"]
    for i in range(18):
        a = rnd.uniform(0, 2 * math.pi)
        d = rnd.uniform(0.0, 1.1)
        base = Vector((math.cos(a) * d, math.sin(a) * d * 0.7, 0))
        H = rnd.uniform(2.4, 4.6) * (1.1 - d * 0.25)
        lean = Vector((math.cos(a), math.sin(a) * 0.5, 0)) * rnd.uniform(0.4, 1.6)
        mid = base + Vector((0, 0, H * 0.55)) + lean * 0.35
        tip = base + Vector((0, 0, H)) + lean
        m = mats[i % 3]
        b.limb(m, base, mid, 0.26, 0.19, seg=4, smooth=False)
        b.limb(m, mid, tip, 0.19, 0.0, seg=4, smooth=False)
    b.cone("GrassDark", (0, 0, 0.2), 1.6, 1.2, 0.4, seg=8)
    b.floor(0.0)
    return b.build()


def plant_c():
    mat("Leaf", "#35b24d", rough=0.7)
    mat("LeafLight", "#7fe06a", rough=0.7)
    mat("Pot", "#d8734a", rough=0.8)
    mat("Berry", "#ff5470", rough=0.5)
    b = B("PlantC")
    rnd = random.Random(3)
    b.cone("LeafLight", (0, 0, 0.35), 0.35, 0.3, 0.7, seg=6)
    n = 16
    for i in range(n):
        a = 2 * math.pi * i / n + rnd.uniform(-0.1, 0.1)
        ring = i % 2
        h = 2.6 + ring * 1.0
        out = 1.9 + (1 - ring) * 0.5
        base = Vector((0, 0, 0.5))
        tip = Vector((math.cos(a) * out, math.sin(a) * out, base.z + h + rnd.uniform(-0.3, 0.3)))
        b.blade("LeafLight" if ring else "Leaf", base, tip, 0.9, 0.12, seg=8, rings=5)
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        b.sphere("Berry", (math.cos(a) * 0.8, math.sin(a) * 0.8, 1.8), 0.28, seg=6, rings=4)
    b.cone("Leaf", (0, 0, 2.0), 0.18, 0.0, 0.1, seg=4)
    b.sphere("Berry", (0, 0, 3.3), 0.4, seg=6, rings=4)
    b.limb("Leaf", (0, 0, 0.5), (0, 0, 3.2), 0.2, 0.15, seg=5)
    return b.build()


def rock(name, seed, W, Hh, cols, extra=()):
    mat("Rock", cols[0], rough=0.95)
    mat("RockLight", cols[1], rough=0.95)
    mat("Moss", "#5fb04a", rough=0.9)
    b = B(name)
    rnd = random.Random(seed)

    def blob(cx, cy, w, d, h, m):
        r = bmesh.ops.create_icosphere(b.bm, subdivisions=2, radius=1.0, matrix=Matrix.Translation((cx, cy, h * 0.35)) @ Matrix.Diagonal((w / 2, d / 2, h, 1)))
        for v in r['verts']:
            v.co += Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-1, 1))) * 0.08 * w
        b._tag(b._faces(r['verts']), m, False)
        for v in r['verts']:
            if v.co.z < 0:
                v.co.z = 0.0

    blob(0, 0, W, W * 0.8, Hh, "Rock")
    blob(-W * 0.32, W * 0.28, W * 0.5, W * 0.45, Hh * 0.6, "RockLight")
    blob(W * 0.36, -W * 0.15, W * 0.4, W * 0.4, Hh * 0.5, "Rock")
    for (cx, cy, w, d, h, m) in extra:
        blob(cx, cy, w, d, h, m)
    # moss cap
    r = bmesh.ops.create_icosphere(b.bm, subdivisions=1, radius=1.0, matrix=Matrix.Translation((0.1 * W, 0, Hh * 0.92)) @ Matrix.Diagonal((W * 0.22, W * 0.2, Hh * 0.12, 1)))
    b._tag(b._faces(r['verts']), "Moss", False)
    return b.build()


def rock_a():
    rock("RockA", 11, 5.0, 3.6, ("#8a8f9a", "#a9aeb8"))


def rock_b():
    rock("RockB", 5, 3.6, 2.6, ("#7a6a62", "#9c8a7e"), extra=[(0.6, 0.9, 1.4, 1.2, 1.2, "RockLight")])


def coral_a():
    mat("Coral", "#ff6fa5", rough=0.6)
    mat("CoralLight", "#ff9fc3", rough=0.6)
    mat("CoralTip", "#ffd166", rough=0.5)
    b = B("CoralA")
    rnd = random.Random(21)

    def branch(p, d, r, L, depth):
        q = p + d * L
        m = "Coral" if depth % 2 == 0 else "CoralLight"
        b.limb(m, p, q, r, r * 0.78, seg=6, smooth=True)
        b.sphere(m, q, r * 0.8, seg=6, rings=4)
        if depth == 0:
            b.sphere("CoralTip", q + d * r * 0.5, r * 0.75, seg=6, rings=4)
            return
        k = 2 if depth > 1 else 3
        for i in range(k):
            ang = rnd.uniform(0.5, 0.95) * (1 if i % 2 == 0 else -1)
            az = rnd.uniform(0, 2 * math.pi)
            ax = Vector((math.cos(az), math.sin(az), 0))
            rot = Matrix.Rotation(ang, 3, ax.cross(d) if ax.cross(d).length > 0.1 else Vector((1, 0, 0)))
            nd = (rot @ d).normalized()
            nd = (nd + Vector((0, 0, 0.35))).normalized()
            branch(q, nd, r * 0.76, L * 0.8, depth - 1)

    for i in range(3):
        a = 2 * math.pi * i / 3
        base = Vector((math.cos(a) * 0.7, math.sin(a) * 0.7, 0.0))
        d = (Vector((math.cos(a) * 0.35, math.sin(a) * 0.35, 1))).normalized()
        branch(base, d, 0.5, 1.4, 2)
    b.cone("CoralLight", (0, 0, 0.3), 1.8, 1.3, 0.6, seg=8)
    b.floor(0.0)
    return b.build()


def bubbler():
    mat("Sand", "#e8d29a", rough=0.95)
    mat("Rock", "#8a8f9a", rough=0.95)
    mat("Brass", "#d9a13a", rough=0.3, metal=0.7)
    mat("BrassDark", "#a8721f", rough=0.35, metal=0.7)
    mat("Glass", "#8fe3ff", rough=0.1, emit="#50c0f0", emit_strength=0.4)
    mat("Wood", "#9a5a2a", rough=0.8)
    mat("Gold", "#ffcc33", rough=0.3, metal=0.6)
    mat("Hose", "#3b3b44", rough=0.7)
    b = B("Bubbler")
    b.lathe("Sand", [(1.9, 0.0), (1.7, 0.5), (1.1, 0.8)], seg=12)
    b.sphere("Rock", (-0.9, 0.5, 0.7), (0.8, 0.7, 0.7), seg=6, rings=4, smooth=False)
    # tiny diver helmet
    b.lathe("BrassDark", [(0.8, 0.7), (0.8, 1.0), (0.6, 1.2)], seg=10, caps=False)
    b.sphere("Brass", (0.1, 0, 1.75), (0.75, 0.75, 0.68), seg=10, rings=7)
    b.torus("BrassDark", 0.33, 0.1, loc=(0.1, -0.68, 1.8), rot=(90, 0, 0), seg=10, rseg=5)
    b.cone("Glass", (0.1, -0.75, 1.8), 0.32, 0.32, 0.12, rot=(90, 0, 0), seg=10)
    b.cone("BrassDark", (0.1, 0, 2.5), 0.12, 0.2, 0.35, seg=8)  # bubble outlet
    b.sphere("Gold", (0.1, 0, 2.7), 0.1, seg=5, rings=3)
    # tiny chest
    b.box("Wood", (-0.9, -0.9, 0.55), (1.0, 0.7, 0.5), rot=(0, 0, 20))
    b.box("Wood", (-0.9, -0.9, 0.9), (1.0, 0.7, 0.2), rot=(0, 0, 20))
    b.box("Gold", (-0.9, -0.9, 0.78), (1.05, 0.2, 0.15), rot=(0, 0, 20))
    b.sphere("Gold", (0.9, -1.0, 0.3), 0.15, seg=5, rings=3)
    b.sphere("Gold", (1.15, -0.8, 0.25), 0.12, seg=5, rings=3)
    b.limb("Hose", (0.8, 0.3, 1.2), (1.5, 0.9, 0.7), 0.1, 0.1, seg=5)
    return b.build()


def hand():
    mat("Skin", "#ffc9a0", rough=0.6)
    mat("SkinDark", "#f0a97c", rough=0.6)
    mat("Cuff", "#ffffff", rough=0.7)
    mat("Sleeve", "#3d6fe0", rough=0.7)
    mat("Food", "#ff9a3d", rough=0.5)
    b = B("Hand")
    # Fingertip pinch at origin (y=0), wrist at +Z (+Y in three). Palm faces -Y (camera).
    b.cone("Sleeve", (0, 0, 10.4), 2.2, 2.6, 3.0, seg=12, smooth=False)
    b.cone("Cuff", (0, 0, 8.9), 2.15, 2.15, 0.7, seg=12)
    b.sphere("Skin", (0, 0, 7.6), (2.2, 1.0, 2.2), seg=12, rings=8)  # wrist taper
    b.sphere("Skin", (0, 0, 6.2), (2.55, 1.1, 2.2), seg=14, rings=8)  # palm
    # fingers converge to pinch
    xs = [-1.65, -0.6, 0.6, 1.65]
    lens = [2.8, 3.4, 3.4, 2.9]
    for i, x in enumerate(xs):
        base = Vector((x, 0, 5.2))
        tipx = x * 0.3
        k1 = Vector((x * 0.7, -0.15, 5.2 - lens[i] * 0.5))
        tip = Vector((tipx, -0.35, 1.0 + (0.5 if i in (0, 3) else 0.0)))
        r = 0.62 if i in (1, 2) else 0.55
        b.sphere("Skin", base, r, seg=8, rings=5)
        b.limb("Skin", base, k1, r, r * 0.95, seg=8, smooth=True)
        b.sphere("Skin", k1, r * 0.95, seg=8, rings=5)
        b.limb("Skin", k1, tip, r * 0.95, r * 0.8, seg=8, smooth=True)
        b.sphere("Skin", tip, r * 0.8, seg=8, rings=5)
    # thumb meeting the fingertips from the front/side
    t0 = Vector((2.3, -0.2, 6.2))
    t1 = Vector((2.6, -0.6, 4.4))
    t2 = Vector((0.9, -1.0, 2.0))
    b.limb("Skin", t0, t1, 0.8, 0.7, seg=8, smooth=True)
    b.sphere("Skin", t1, 0.72, seg=8, rings=5)
    b.limb("Skin", t1, t2, 0.7, 0.62, seg=8, smooth=True)
    b.sphere("Skin", t2, 0.62, seg=8, rings=5)
    b.sphere("SkinDark", (0.3, -0.7, 1.15), 0.2, seg=5, rings=3)
    # nails
    for i, x in enumerate(xs):
        b.sphere("SkinDark", (x * 0.3, -0.75, 1.05 + (0.4 if i in (0, 3) else 0)), (0.3, 0.1, 0.35), seg=6, rings=4)
    b.ground()
    return b.build()


def paw():
    mat("Fur", "#ffa03a", rough=0.85)
    mat("FurLight", "#ffd9a8", rough=0.85)
    mat("Stripe", "#c9661a", rough=0.85)
    mat("Bean", "#ff8fb0", rough=0.6)
    mat("BeanDark", "#f2709a", rough=0.6)
    b = B("Paw")
    # arm from top (z=12) to paw; pads face -Y (camera)
    b.limb("Fur", (0, 0, 4.0), (0, 0, 12.0), 2.1, 2.4, seg=14, smooth=True)
    for z in (6.2, 8.2, 10.2):
        b.lathe("Stripe", [(2.2 + 0.1 * (z - 6) / 4, z - 0.4), (2.25 + 0.1 * (z - 6) / 4, z + 0.4)], seg=14, smooth=True, caps=False)
    b.sphere("FurLight", (0, 0, 12.0), (2.4, 2.4, 0.3), seg=14, rings=4)
    # paw head
    b.sphere("Fur", (0, 0, 3.0), (3.3, 2.6, 3.0), seg=16, rings=10)
    # toes
    tx = [-2.45, -0.85, 0.85, 2.45]
    tz = [1.45, 0.95, 0.95, 1.45]
    for x, z in zip(tx, tz):
        b.sphere("Fur", (x, -1.0, z + 0.3), (1.0, 1.25, 1.0), seg=10, rings=7)
    # toe beans
    for x, z in zip(tx, tz):
        b.sphere("Bean", (x * 1.0, -2.1, z + 0.25), (0.55, 0.35, 0.5), seg=8, rings=5)
    # main pad: three lobes
    b.sphere("BeanDark", (0, -2.45, 2.7), (1.45, 0.45, 1.05), seg=10, rings=6)
    b.sphere("BeanDark", (-1.1, -2.35, 3.5), (0.65, 0.4, 0.55), seg=8, rings=5)
    b.sphere("BeanDark", (1.1, -2.35, 3.5), (0.65, 0.4, 0.55), seg=8, rings=5)
    b.sphere("BeanDark", (0, -2.35, 3.9), (0.65, 0.4, 0.55), seg=8, rings=5) if False else None
    b.floor(0.0)
    # fur tufts on cuff
    for i in range(8):
        a = 2 * math.pi * i / 8
        b.cone("FurLight", (math.cos(a) * 2.0, math.sin(a) * 2.0, 11.7), 0.4, 0.0, 0.7, seg=4, rot=(0, 0, 0))
    b.ground()
    return b.build()


if __name__ == "__main__":
    run_models({"plant_a": plant_a, "plant_b": plant_b, "plant_c": plant_c, "rock_a": rock_a, "rock_b": rock_b,
                "coral_a": coral_a, "bubbler": bubbler, "hand": hand, "paw": paw})
