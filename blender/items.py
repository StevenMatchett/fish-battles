import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

F = -1  # camera-facing side is Blender -Y


def skull():
    mat("Bone", "#f2ead2", rough=0.6)
    mat("BoneDark", "#cfc2a0", rough=0.7)
    mat("Socket", "#1a1a22", rough=0.9)
    mat("Glow", "#4dff5a", rough=0.3, emit="#32ff4a", emit_strength=3.5)
    b = B("Skull")
    # crossbones underneath
    for s in (1, -1):
        b.limb("BoneDark", (s * 3.3, 0.3, 0.55), (-s * 3.3, 0.3, 1.1), 0.32, 0.32, seg=6, smooth=True)
    for s in (1, -1):
        for z in (0.55, 1.1):
            for dy in (0.3, -0.3):
                b.sphere("BoneDark", (s * 3.4, 0.3 + dy * 0.6, z), 0.45, seg=6, rings=4)
    cz = 3.9
    b.sphere("Bone", (0, 0.3, cz), (2.6, 2.3, 2.3), seg=16, rings=10)  # cranium
    b.sphere("Bone", (0, F * 0.5 + 0.0, cz - 1.5), (1.9, 1.5, 1.1), seg=12, rings=6)  # cheeks
    b.box("Bone", (0, -0.6, 1.9), (2.8, 2.0, 1.1))  # jaw
    b.sphere("BoneDark", (0, 0.3, cz + 1.2), (1.5, 1.4, 1.1), seg=8, rings=5)
    # eye sockets + glow
    for s in (1, -1):
        b.sphere("Socket", (s * 1.05, -1.65, cz + 0.1), (0.95, 0.5, 0.95), seg=10, rings=6)
        b.sphere("Glow", (s * 1.05, -1.9, cz + 0.05), (0.55, 0.3, 0.55), seg=10, rings=6)
    # nose
    b.cone("Socket", (0, -1.95, cz - 0.9), 0.5, 0.15, 0.7, rot=(90, 0, 0), seg=3)
    # teeth
    for i in range(6):
        x = -1.25 + i * 0.5
        b.box("Bone", (x, -1.62, 1.95), (0.42, 0.25, 0.8))
        b.box("Socket", (x + 0.25, -1.66, 1.95), (0.07, 0.2, 0.8))
    # little cracks
    b.box("Socket", (0.5, -2.0, cz + 1.9), (0.1, 0.1, 0.8), rot=(0, 20, 0))
    b.ground()
    return b.build()


def seaweed():
    mat("Kelp", "#2f9e4a", rough=0.6)
    mat("KelpLight", "#6fd36a", rough=0.6)
    mat("KelpDark", "#1f7a3c", rough=0.6)
    mat("KelpYellow", "#a6d84a", rough=0.6)
    mat("Pebble", "#8a7a68", rough=0.9)
    root = B("Seaweed")
    rnd = random.Random(7)
    for i in range(10):
        a = 2 * math.pi * i / 10
        root.sphere("Pebble", (math.cos(a) * 3.9, math.sin(a) * 0.9, 0.2), (0.8, 0.6, 0.45), seg=6, rings=4)
    root.sphere("KelpDark", (0, 0, 0.0), (4.2, 1.1, 0.5), seg=10, rings=5)
    root.floor(0.0)
    kids = []
    N = 11
    mats = ["Kelp", "KelpLight", "KelpDark", "KelpYellow"]
    for si in range(N):
        u = si / (N - 1)
        x0 = -3.9 + 7.8 * u + rnd.uniform(-0.25, 0.25)
        y0 = rnd.uniform(-0.7, 0.7)
        H = 5.2 + 2.6 * (1 - abs(u - 0.5) * 1.3) + rnd.uniform(-0.4, 0.6)
        ph = rnd.uniform(0, 6)
        st = B(f"Strand{si}")
        m = mats[si % 3]
        n = 7
        pts = [Vector((x0 + 0.55 * math.sin(H * i / n * 0.8 + ph) * (i / n + 0.1), y0 + 0.2 * math.sin(i + ph), H * i / n)) for i in range(n + 1)]
        for i in range(n):
            r1 = 0.3 * (1 - i / n) + 0.1
            r2 = 0.3 * (1 - (i + 1) / n) + 0.1
            st.limb(m, pts[i], pts[i + 1], r1, r2, seg=5, smooth=True)
            if i >= 1:
                sg = 1 if (i + si) % 2 else -1
                tip = pts[i] + Vector((sg * 1.2, 0.1 * sg, 1.1))
                st.blade("KelpLight" if m != "KelpLight" else "Kelp", pts[i], tip, 0.5, 0.08, seg=6, rings=3, ref=(0, 1, 0))
        st.blade("KelpLight", pts[-1], pts[-1] + Vector((0.1, 0, 1.2)), 0.45, 0.08, seg=6, rings=3, ref=(0, 1, 0))
        kids.append((f"Strand{si}", st, (x0, y0, 0.0)))
    return assemble(root, kids, "Seaweed")


def snail(b, x, y, face, sc, shell, shell2, body="Snailbody"):
    """One snail at (x,y) facing +X (face=1) or -X (face=-1); camera sees its side."""
    f = face
    def P(px, pz):
        return (x + f * px * sc, y, pz * sc)
    b.sphere(body, P(0, 0.35), (1.35 * sc, 0.55 * sc, 0.38 * sc), seg=10, rings=6)
    b.sphere(body, P(1.15, 0.7), (0.5 * sc, 0.42 * sc, 0.55 * sc), seg=8, rings=5)
    for sd in (1, -1):
        b.limb(body, (x + f * 1.25 * sc, y + sd * 0.2 * sc, 1.1 * sc), (x + f * 1.4 * sc, y + sd * 0.35 * sc, 1.75 * sc), 0.07 * sc, 0.06 * sc, seg=5)
        b.sphere("Eye", (x + f * 1.42 * sc, y + sd * 0.37 * sc, 1.8 * sc), 0.2 * sc, seg=8, rings=5)
        b.sphere("Pupil", (x + f * 1.58 * sc, y + sd * 0.4 * sc, 1.8 * sc), 0.1 * sc, seg=6, rings=4)
    # spiral shell made of shrinking spheres (axis along Y)
    cx, cz = -0.2, 1.35
    n = 12
    for i in range(n):
        th = i * 0.62
        rad = 0.95 - 0.65 * i / n
        R = rad * 0.62 * (1 - i / n * 0.3)
        px = cx + (0.15 + 0.8 * rad * 0.0) * 0 + 0.0
        ang = th
        rr = 0.82 * (1 - i / n)
        px = cx + math.cos(ang) * rr
        pz = cz + math.sin(ang) * rr
        r_ = 0.62 - 0.36 * i / n
        b.sphere(shell if i % 3 else shell2, (x + f * px * sc, y, pz * sc), (r_ * sc, 0.62 * sc * (1 - 0.25 * i / n), r_ * sc), seg=8, rings=5)
    b.sphere(shell2, (x + f * cx * sc, y - 0.0, cz * sc), (0.2 * sc, 0.66 * sc, 0.2 * sc), seg=6, rings=4)


def snails():
    mat("Snailbody", "#ffd9a0", rough=0.5)
    mat("SnailbodyB", "#d9f2c0", rough=0.5)
    mat("SnailbodyC", "#ffc8d8", rough=0.5)
    mat("ShellA", "#ff7a3d", rough=0.4)
    mat("ShellA2", "#ffc24a", rough=0.4)
    mat("ShellB", "#6a5be0", rough=0.4)
    mat("ShellB2", "#b6a8ff", rough=0.4)
    mat("ShellC", "#2fbf9a", rough=0.4)
    mat("ShellC2", "#a8f0d6", rough=0.4)
    mat("Eye", "#ffffff", rough=0.2)
    mat("Pupil", "#0a0a14", rough=0.15)
    b = B("Snails")
    snail(b, -2.2, 0.3, 1, 1.6, "ShellA", "ShellA2", "Snailbody")
    snail(b, 2.3, 0.6, -1, 1.35, "ShellB", "ShellB2", "SnailbodyB")
    snail(b, 0.2, -1.8, 1, 1.1, "ShellC", "ShellC2", "SnailbodyC")
    b.floor(0.0)
    b.ground()
    return b.build()


def filter_():
    mat("Plastic", "#2f8fd8", rough=0.4)
    mat("PlasticDark", "#1f5f9e", rough=0.45)
    mat("Lid", "#e8eef5", rough=0.4)
    mat("Water", "#8fdcff", rough=0.1, alpha=0.7)
    mat("Slot", "#12283a", rough=0.8)
    mat("Foam", "#ffffff", rough=0.3)
    mat("Cart", "#3a3a40", rough=0.8)
    b = B("Filter")
    b.box("Plastic", (0, 0.5, 4.5), (6.0, 2.6, 8.6))
    b.box("Lid", (0, 0.5, 8.9), (6.3, 2.9, 0.6))
    b.box("PlasticDark", (0, F * 0.95 + 0.5 - 0.35, 5.8), (5.0, 0.3, 4.2))  # label panel
    for k in range(5):
        b.box("Slot", (-1.6 + k * 0.8, -0.95, 5.8), (0.35, 0.3, 3.2))
    # logo drop
    b.sphere("Water", (0, -1.0, 3.2), (0.8, 0.2, 1.0), seg=8, rings=5)
    # waterfall spout shelf at the top front
    b.box("Lid", (0, -2.1, 7.6), (4.2, 1.8, 0.4))
    b.box("Lid", (-2.1, -2.1, 7.9), (0.3, 1.8, 0.5))
    b.box("Lid", (2.1, -2.1, 7.9), (0.3, 1.8, 0.5))
    b.box("Water", (0, -3.05, 6.0), (3.6, 0.35, 3.2))  # falling sheet
    b.box("Water", (0, -2.1, 7.75), (3.6, 1.5, 0.15))
    for (x, z) in ((-1.0, 4.2), (0.3, 3.9), (1.2, 4.3)):
        b.sphere("Water", (x, -3.2, z), 0.2, seg=6, rings=4)
    b.sphere("Foam", (0, -3.1, 1.2), (2.2, 1.0, 0.5), seg=8, rings=5)
    for (x, y, r) in ((-1.2, -3.3, 0.4), (0.1, -3.5, 0.5), (1.2, -3.2, 0.35)):
        b.sphere("Foam", (x, y, 0.9), r, seg=7, rings=5)
    # intake tube (side) with strainer
    b.limb("Lid", (2.6, 1.6, 8.3), (2.6, 1.6, 0.9), 0.38, 0.38, seg=8, smooth=True)
    b.sphere("Lid", (2.6, 1.6, 8.3), 0.38, seg=8, rings=4)
    b.cone("Cart", (2.6, 1.6, 0.9), 0.62, 0.62, 1.8, seg=10, smooth=True)
    for k in range(5):
        b.box("Slot", (2.6, 1.6 - 0.02, 0.35 + k * 0.28), (1.35, 1.3, 0.1))
    b.sphere("Cart", (2.6, 1.6, 1.8), (0.62, 0.62, 0.3), seg=8, rings=4)
    # power cord / knob
    b.cone("Lid", (-2.0, -0.8, 8.9), 0.35, 0.35, 0.7, seg=8, rot=(0, 0, 0))
    b.box("PlasticDark", (-2.4, 1.9, 1.5), (0.5, 0.6, 3.0))
    b.ground()
    return b.build()


def heater():
    mat("Glass", "#d6f4ff", rough=0.1, alpha=0.45)
    mat("Glow", "#ffa31f", rough=0.3, emit="#ff7a10", emit_strength=3.5)
    mat("Cap", "#2a2a32", rough=0.5)
    mat("CapRed", "#e0303a", rough=0.5)
    mat("Stand", "#3d3d48", rough=0.6)
    mat("Display", "#6aff9a", rough=0.3, emit="#3aff7a", emit_strength=1.5)
    mat("Silver", "#cfd6de", rough=0.3, metal=0.7)
    b = B("Heater")
    b.box("Stand", (0, 0, 0.35), (6.2, 3.2, 0.7))
    for sx in (-1, 1):
        b.box("Stand", (sx * 2.7, 0, 0.9), (0.8, 2.4, 0.6))
    b.cone("Silver", (0, 0, 1.2), 1.6, 1.4, 0.7, seg=14, smooth=True)
    # glow coil core + helix
    b.cone("Cap", (0, 0, 4.2), 0.3, 0.3, 6.0, seg=8)
    n = 36
    for i in range(n):
        u = i / n
        a = u * 2 * math.pi * 3.5
        b.sphere("Glow", (math.cos(a) * 0.9, math.sin(a) * 0.9, 1.9 + 4.6 * u), 0.3, seg=6, rings=4)
    # glass tube
    b.lathe("Glass", [(1.55, 1.5), (1.6, 2.0), (1.6, 6.6), (1.35, 7.0)], seg=16, smooth=True, caps=False)
    # top cap, dial, display
    b.cone("Cap", (0, 0, 7.4), 1.45, 1.3, 0.8, seg=16, smooth=True)
    b.cone("CapRed", (0, F * 0.0, 8.1), 0.9, 0.8, 0.6, seg=14, smooth=True)
    b.box("Cap", (0, -1.0, 7.4), (1.6, 0.8, 0.7))
    b.box("Display", (0, -1.42, 7.4), (1.2, 0.1, 0.45))
    b.cone("Cap", (0, 0, 8.6), 0.15, 0.15, 0.6, seg=6)
    # sucker cups
    for sx in (-1, 1):
        b.cone("CapRed", (sx * 2.7, 0, 0.0), 0.5, 0.35, 0.3, seg=8)
    b.ground()
    return b.build()


def feeder():
    mat("Drum", "#ffb02e", rough=0.4)
    mat("DrumDark", "#d98a10", rough=0.5)
    mat("Clear", "#d6f4ff", rough=0.1, alpha=0.5)
    mat("Base", "#3d4a6e", rough=0.5)
    mat("Hole", "#15151c", rough=0.9)
    mat("PelletA", "#d9622a", rough=0.5)
    mat("PelletB", "#6cc24a", rough=0.5)
    mat("PelletC", "#ffd24a", rough=0.5)
    mat("Cap", "#e0303a", rough=0.4)
    mat("Silver", "#cfd6de", rough=0.3, metal=0.7)
    b = B("Feeder")
    rnd = random.Random(5)
    b.box("Base", (0, 0, 0.5), (6.4, 3.6, 1.0))
    for k in range(3):
        b.sphere("Silver", (-2.0 + k * 2.0, F * 1.82, 0.5), (0.4, 0.15, 0.4), seg=8, rings=4)
    # horizontal drum (axis along Y) with disc face toward camera
    b.cone("Drum", (0, 0, 3.3), 2.3, 2.3, 3.0, rot=(90, 0, 0), seg=18, smooth=True)
    b.cone("DrumDark", (0, -1.52, 3.3), 2.0, 2.0, 0.1, rot=(90, 0, 0), seg=18)
    b.cone("Cap", (0, -1.62, 3.3), 0.7, 0.7, 0.2, rot=(90, 0, 0), seg=10)
    for k in range(8):
        a = k * math.pi / 4
        b.box("Cap", (math.cos(a) * 1.3, -1.7, 3.3 + math.sin(a) * 1.3), (0.4, 0.15, 0.2), rot=(0, -math.degrees(a), 0))
    # dispenser spout + hole at the bottom
    b.cone("DrumDark", (0.0, 0, 1.4), 0.9, 0.7, 0.9, seg=10, smooth=True)
    b.sphere("Hole", (0, -0.1, 1.0), (0.5, 0.5, 0.2), seg=8, rings=4)
    # falling pellets
    for i, (x, z) in enumerate([(0.1, 1.6), (-0.3, 1.4), (0.4, 1.3)]):
        pass
    # clear hopper on top with pellets
    b.cone("Clear", (0, 0, 6.2), 1.9, 1.6, 2.6, seg=14, smooth=True)
    b.cone("Cap", (0, 0, 7.7), 1.9, 1.9, 0.4, seg=14, smooth=True)
    b.sphere("Cap", (0, 0, 8.0), (0.5, 0.5, 0.25), seg=8, rings=4)
    pm = ["PelletA", "PelletB", "PelletC"]
    for i in range(34):
        r = 1.45 * math.sqrt(rnd.random())
        a = rnd.uniform(0, 6.28)
        b.sphere(pm[i % 3], (math.cos(a) * r * 0.9, math.sin(a) * r * 0.9, 5.0 + rnd.uniform(0, 1.5) * (1 - r / 2.0)), 0.3, seg=6, rings=4)
    b.floor(0.0)
    # pellets on the floor in front
    for i in range(14):
        b.sphere(pm[i % 3], (rnd.uniform(-1.0, 1.4), rnd.uniform(-2.9, -2.1), 0.2), 0.2, seg=6, rings=4)
    b.ground()
    return b.build()


def coral():
    mat("Fire", "#ff5a1f", rough=0.5)
    mat("FireLight", "#ff8f2a", rough=0.5)
    mat("FireRed", "#d62a1a", rough=0.5)
    mat("FireTip", "#ffe066", rough=0.4)
    mat("Rock", "#b87a54", rough=0.9)
    b = B("Coral")
    b.xf = Matrix.Diagonal((0.72, 0.9, 1.15, 1))
    rnd = random.Random(33)

    def branch(p, d, r, L, depth, m):
        q = p + d * L
        b.limb(m, p, q, r, r * 0.72, seg=6, smooth=True)
        b.sphere(m, q, r * 0.75, seg=6, rings=4)
        if depth == 0:
            b.sphere("FireTip", q + d * r * 0.4, r * 0.8, seg=6, rings=4)
            return
        k = 2
        for i in range(k):
            side = 1 if i == 0 else -1
            ax = Vector((0, 1, 0))
            ang = side * rnd.uniform(0.45, 0.75)
            nd = (Matrix.Rotation(ang, 3, ax) @ d + Vector((0, rnd.uniform(-0.25, 0.25), 0.25))).normalized()
            branch(q, nd, r * 0.78, L * 0.82, depth - 1, "FireLight" if m == "Fire" else ("FireRed" if m == "FireLight" else "Fire"))

    # wide flat fan of branches across x
    for i in range(5):
        u = (i - 2) / 2
        base = Vector((u * 2.2, rnd.uniform(-0.4, 0.4), 0.6))
        d = Vector((u * 0.55, 0, 1)).normalized()
        branch(base, d, 0.55 - 0.08 * abs(u), 1.25 - 0.2 * abs(u), 3, ["Fire", "FireRed", "FireLight"][i % 3])
    b.sphere("Rock", (0, 0, 0.1), (3.6, 1.5, 0.8), seg=10, rings=5)
    b.jitter(0.0)
    b.floor(0.0)
    b.ground()
    return b.build()


if __name__ == "__main__":
    run_models({"skull": skull, "seaweed": seaweed, "snails": snails, "filter": filter_, "heater": heater,
                "feeder": feeder, "coral": coral})
