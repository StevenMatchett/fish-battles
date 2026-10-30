import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *


def pect(b, x, y, z, size=0.3, m="Fin", ang=25):
    pts = [(0, 0), (-size * 0.5, size * 0.38), (-size * 1.1, size * 0.12), (-size * 0.8, -size * 0.3)]
    for s in (1, -1):
        b.poly(m, pts, 0.03, loc=(x, s * y, z), rot=(0, 0, -ang * s))


def goldfish():
    std_fish_mats()
    mat("Cheek", "#ffd0d8", rough=0.6)
    b, t = B("b"), B("t")
    b.sphere("Body", (0.15, 0, 0), (0.62, 0.46, 0.52), seg=14, rings=9)
    b.sphere("Body", (0.62, 0, -0.08), (0.28, 0.3, 0.26), seg=10, rings=6)  # chubby snout
    eyes(b, 0.5, 0.3, 0.3, 0.22)
    b.sphere("Accent", (0.82, 0, -0.1), 0.05, seg=6, rings=4)
    for s in (1, -1):
        b.sphere("Cheek", (0.55, s * 0.37, -0.15), (0.1, 0.05, 0.08), seg=6, rings=4)
    b.poly("Fin", [(0.4, 0.38), (0.2, 0.85), (-0.15, 0.95), (-0.35, 0.5), (-0.4, 0.3)], 0.04, loc=(0, 0, 0.0))
    b.poly("Fin", [(0.05, -0.4), (-0.12, -0.62), (-0.3, -0.42)], 0.04)
    pect(b, 0.3, 0.38, -0.12, 0.34)
    # double flowing tail
    fan = [(-0.38, 0), (-0.7, 0.18), (-1.0, 0.55), (-1.3, 0.62), (-1.28, 0.3), (-1.4, 0.08),
           (-1.3, -0.2), (-1.38, -0.5), (-1.05, -0.58), (-0.7, -0.2)]
    rel = [(x + 0.38, z) for x, z in fan]
    for s in (1, -1):
        t.poly("Body", rel, 0.04, loc=(-0.38, s * 0.07, 0), rot=(0, 0, s * 14))
        t.poly("Body", [(x * 0.75, z * 0.75) for x, z in rel], 0.04, loc=(-0.38, s * 0.07, 0.05), rot=(0, 0, s * 8))
    finish_fish(b, t, (-0.38, 0, 0))


def guppy():
    std_fish_mats()
    mat("Spot", "#ff5fa2", rough=0.5)
    b, t = B("b"), B("t")
    b.sphere("Body", (0.3, 0, 0), (0.52, 0.27, 0.32), seg=12, rings=8)
    eyes(b, 0.58, 0.18, 0.12, 0.16, look=(0.3, 0.6, 0))
    for s in (1, -1):
        for i, (x, z) in enumerate([(0.2, 0.12), (0.0, -0.05)]):
            b.sphere("Spot", (x, s * 0.25, z), 0.07, seg=6, rings=4)
    b.poly("Fin", [(0.35, 0.28), (0.15, 0.62), (-0.05, 0.3)], 0.03)
    b.poly("Fin", [(0.15, -0.28), (0.0, -0.5), (-0.1, -0.28)], 0.03)
    pect(b, 0.4, 0.22, -0.1, 0.22)
    fan = [(-0.2, 0.0), (-0.55, 0.15), (-0.95, 0.7), (-1.25, 0.6), (-1.35, 0.1), (-1.38, -0.2), (-1.2, -0.65),
           (-0.9, -0.7), (-0.5, -0.15)]
    t.poly("Body", fan, 0.04, loc=(0, 0, 0))
    t.poly("Spot", [(-0.9, 0.1), (-1.0, 0.25), (-1.15, 0.12), (-1.05, -0.02)], 0.05)
    t.poly("Spot", [(-0.85, -0.2), (-1.0, -0.12), (-1.1, -0.35), (-0.95, -0.4)], 0.05)
    finish_fish(b, t, (-0.2, 0, 0))


def puffer():
    std_fish_mats()
    mat("Belly", "#fff2cf", rough=0.5)
    b, t = B("b"), B("t")
    b.sphere("Body", (0, 0, 0), (0.85, 0.8, 0.8), seg=14, rings=10)
    b.sphere("Belly", (0.1, 0, -0.35), (0.7, 0.62, 0.5), seg=10, rings=6)
    eyes(b, 0.55, 0.45, 0.28, 0.24)
    b.sphere("Accent", (0.82, 0, -0.12), (0.16, 0.2, 0.1), seg=8, rings=5)  # pouty lips
    # spikes
    n = 34
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        zc = 1 - 2 * (i + 0.5) / n
        rr = math.sqrt(1 - zc * zc)
        th = ga * i
        d = Vector((rr * math.cos(th), rr * math.sin(th), zc))
        if d.x < -0.75 or (d.x > 0.55 and abs(d.y) < 0.5 and d.z < 0.3) or (d.x > 0.35 and abs(d.y) > 0.4 and d.z > 0.1 and d.z < 0.7):
            continue
        p0 = Vector((d.x * 0.85, d.y * 0.8, d.z * 0.8)) * 0.96
        p1 = Vector((d.x * 0.85, d.y * 0.8, d.z * 0.8)) + d * 0.22
        b.limb("Accent", p0, p1, 0.07, 0.0, seg=5, caps=False)
    pect(b, 0.15, 0.78, -0.1, 0.35, ang=-10)
    b.poly("Fin", [(-0.1, 0.75), (-0.3, 1.05), (-0.5, 0.7)], 0.04)
    t.poly("Fin", [(-0.7, 0), (-1.0, 0.3), (-1.18, 0.15), (-1.12, -0.12), (-1.0, -0.3)], 0.05, loc=(0, 0, 0))
    t.poly("Fin", [(-0.95, 0.0), (-1.05, 0.12), (-1.05, -0.12)], 0.06, loc=(0, 0, 0))
    finish_fish(b, t, (-0.75, 0, 0))


def swordfish():
    std_fish_mats()
    mat("Stripe", "#4aa3ff", rough=0.4)
    b, t = B("b"), B("t")
    b.sphere("Body", (-0.15, 0, 0), (0.62, 0.22, 0.25), seg=14, rings=8)
    b.limb("Accent", (0.4, 0, 0.0), (1.05, 0, 0.0), 0.075, 0.0, seg=8)
    b.sphere("Stripe", (-0.1, 0, -0.1), (0.5, 0.215, 0.14), seg=10, rings=5)
    eyes(b, 0.28, 0.15, 0.1, 0.13, look=(0.3, 0.6, 0))
    b.poly("Fin", [(0.15, 0.2), (-0.1, 0.62), (-0.3, 0.6), (-0.55, 0.15)], 0.03)
    b.poly("Fin", [(-0.35, -0.2), (-0.5, -0.4), (-0.65, -0.15)], 0.03)
    pect(b, 0.15, 0.17, -0.12, 0.3)
    sick = [(-0.6, 0.05), (-0.85, 0.12), (-1.05, 0.5), (-0.99, 0.1), (-0.92, 0), (-0.99, -0.1), (-1.05, -0.5),
            (-0.85, -0.12), (-0.6, -0.05)]
    t.poly("Body", sick, 0.04)
    finish_fish(b, t, (-0.62, 0, 0))


def eel():
    mat("Accent", "#ffe629", rough=0.3, emit="#ffd400", emit_strength=0.6)
    std_fish_mats()
    b, t = B("b"), B("t")
    b.xf = t.xf = Matrix.Translation((-0.12, 0, 0)) @ Matrix.Diagonal((0.8, 1, 1, 1))
    w = lambda x: 0.14 * math.sin(x * 3.2)
    xs = [1.0, 0.8, 0.6, 0.4, 0.2, 0.0, -0.2, -0.4, -0.6]
    rad = lambda x: 0.17 + 0.03 * math.cos((x - 0.2) * 2) if x > -0.5 else 0.14
    P = [Vector((x, 0, w(x))) for x in xs]
    R = [0.19 if x > 0.9 else 0.17 for x in xs]
    for i, p in enumerate(P):
        b.sphere("Body", p, (0.14, R[i], R[i]), seg=10, rings=6)
        if i < len(P) - 1:
            b.limb("Body", p, P[i + 1], R[i], R[i + 1], seg=10, smooth=True)
        if 0 < i < len(P) and i % 2 == 1:
            b.sphere("Accent", p + Vector((0, 0, R[i] * 0.85)), (0.09, 0.12, 0.06), seg=6, rings=4)
            for s in (1, -1):
                b.sphere("Accent", p + Vector((0.0, s * R[i] * 0.88, 0.0)), (0.1, 0.03, 0.1), seg=6, rings=4)
    # head
    h = P[0]
    b.sphere("Body", h + Vector((0.12, 0, -0.01)), (0.26, 0.2, 0.19), seg=12, rings=8)
    b.sphere("Accent", h + Vector((0.15, 0, 0.17)), (0.12, 0.1, 0.04), seg=6, rings=4)
    eyes(b, h.x + 0.14, 0.14, h.z + 0.09, 0.1, look=(0.3, 0.6, 0))
    b.sphere("Accent", h + Vector((0.37, 0, -0.04)), (0.05, 0.08, 0.04), seg=6, rings=4)
    # dorsal ribbon fin on body
    pts = [(P[i].x, P[i].z + R[i] * 0.9) for i in range(1, len(P))]
    top = [(x, z + 0.07) for x, z in pts]
    b.poly("Fin", pts[::-1][:0] or (top + pts[::-1]), 0.03)
    # tail
    jt = P[-1]
    q = [Vector((x, 0, w(x))) for x in (-0.6, -0.78, -0.95, -1.1)]
    qr = [0.14, 0.11, 0.07, 0.03]
    for i in range(len(q) - 1):
        t.limb("Body", q[i], q[i + 1], qr[i], qr[i + 1], seg=10, smooth=True)
    t.sphere("Body", q[0], (0.14, 0.14, 0.14), seg=10, rings=6)
    t.sphere("Accent", q[1] + Vector((0, 0, 0.1)), (0.08, 0.1, 0.05), seg=6, rings=4)
    t.poly("Fin", [(-0.85, w(-0.85) + 0.1), (-1.0, w(-1.0) + 0.14), (-1.17, w(-1.17)), (-1.0, w(-1.0) - 0.14), (-0.85, w(-0.85) - 0.1)], 0.03)
    finish_fish(b, t, tuple(b.xf @ jt))


def shark():
    std_fish_mats()
    mat("Teeth", "#ffffff", rough=0.3)
    mat("Mouth", "#5a1020", rough=0.5)
    mat("Belly", "#f4f7fa", rough=0.5)
    b, t = B("b"), B("t")
    cx, ax, ay, az = 0.1, 0.78, 0.38, 0.4
    prof = [(0.0, -0.62), (0.1, -0.55), (0.2, -0.4), (0.31, -0.15), (0.38, 0.1), (0.4, 0.3), (0.36, 0.5),
            (0.27, 0.68), (0.14, 0.82), (0.0, 0.9)]
    b.lathe("Body", [(r, x) for r, x in prof], seg=16, rot=(0, 90, 0), sc=(1.05, 0.95, 1), smooth=True, caps=False)
    b.sphere("Belly", (0.2, 0, -0.2), (0.62, 0.3, 0.22), seg=12, rings=6)
    eyes(b, 0.5, 0.28, 0.14, 0.1, look=(0.3, 0.6, 0), pr=0.6)
    # grin
    def surf(x, z):
        r = 0.0
        for (r0, x0), (r1, x1) in zip(prof, prof[1:]):
            if x0 <= x <= x1:
                r = r0 + (r1 - r0) * (x - x0) / (x1 - x0)
        return 0.95 * math.sqrt(max(r * r - (z / 1.05) ** 2, 0.0))
    pts = []
    for i in range(9):
        x = 0.82 - i * 0.065
        z = -0.1 - 0.17 + 1.3 * (x - 0.52) ** 2 * 0.9
        pts.append((x, z))
    for s in (1, -1):
        V = [Vector((x, s * (surf(x, z) * 1.0 + 0.02), z)) for x, z in pts]
        for i in range(len(V) - 1):
            b.limb("Mouth", V[i], V[i + 1], 0.035, 0.035, seg=5, caps=False)
        for i in range(1, len(V)):
            v = V[i]
            b.cone("Teeth", v + Vector((0, 0, -0.06)), 0.05, 0.0, 0.12, seg=4, caps=False, rot=(180, 0, 0))
    b.poly("Body", [(0.35, 0.37), (0.05, 0.95), (-0.15, 0.95), (-0.35, 0.3)], 0.05)
    pect(b, 0.25, 0.3, -0.28, 0.55, m="Body", ang=30)
    b.poly("Body", [(-0.2, -0.38), (-0.35, -0.55), (-0.5, -0.36)], 0.04)
    t.poly("Body", [(-0.5, 0.06), (-0.75, 0.2), (-1.0, 0.7), (-1.12, 0.7), (-1.0, 0.22), (-1.05, 0.0),
                    (-1.12, -0.42), (-1.2, -0.45), (-0.95, -0.12), (-0.75, -0.14)], 0.07)
    t.limb("Body", (-0.4, 0, 0), (-0.8, 0, 0.0), 0.2, 0.07, seg=10, smooth=True)
    finish_fish(b, t, (-0.55, 0, 0))


if __name__ == "__main__":
    run_models({"goldfish": goldfish, "guppy": guppy, "puffer": puffer, "swordfish": swordfish,
                "eel": eel, "shark": shark})
