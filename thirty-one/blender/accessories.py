"""Avatar accessories -> hats.glb, hair.glb, extras.glb (glasses, facial hair, mouth items, neckwear).

Frames (Blender, front = -Y):
  hat_*      origin = head __Hat anchor (base ring radius ~0.165, head center ~0.13 below)
  hair_*     origin = head origin (neck); cranium sphere center (0,0,0.2) r=0.2
  glasses_*  origin = head __Face anchor (front of the eyes, eye centers at x=+-0.075)
  facial_*, mouth_*  origin = head __Mouth anchor (head center ~ (0, 0.19, 0.1) away)
  neck_*     origin = body __Neck anchor (collar front ~ (0, -0.065, -0.05))
Tinted materials: Hat (hatColor), Hair (hairColor), Neck (neckColor).
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *


def mats():
    mat("Hat", "#2f9e5a", rough=0.7)
    mat("HatBand", "#2a2420", rough=0.7)
    mat("Hair", "#3d2618", rough=0.85)
    mat("Neck", "#e04848", rough=0.65)
    mat("Gold", "#f0bf45", rough=0.28, metal=0.85)
    mat("Glow", "#ffe38a", rough=0.3, emit="#ffd34d", emit_strength=2.5)
    mat("White", "#f7f4ec", rough=0.7)
    mat("Dark", "#25242a", rough=0.6)
    mat("Visor", "#3fbf6a", rough=0.2, alpha=0.72)
    mat("Lens", "#bfe6ff", rough=0.05, alpha=0.35)
    mat("LensDark", "#1d2230", rough=0.1, alpha=0.9)
    mat("Wood", "#9a6a3c", rough=0.7)
    mat("Horn", "#efe3c4", rough=0.5)
    mat("Antler", "#8a5a34", rough=0.7)
    mat("Metal", "#a9b0b8", rough=0.35, metal=0.8)
    mat("Red", "#e5383b", rough=0.6)
    mat("Yellow", "#f7c948", rough=0.6)
    mat("Blue", "#3a86ff", rough=0.6)
    mat("Leaf", "#3fa34d", rough=0.7)
    mat("Pink", "#ff7eb6", rough=0.5)
    mat("Straw", "#e3c27a", rough=0.85)
    mat("Pearl", "#fbf6ee", rough=0.15, metal=0.1)
    mat("Gem", "#e0245e", rough=0.1, emit="#e0245e", emit_strength=0.3)
    mat("Gem2", "#2ec4f1", rough=0.1, emit="#2ec4f1", emit_strength=0.3)


def lathe_ring(b, m, r0, r1, z0, z1, seg=24, loc=(0, 0, 0), rot=(0, 0, 0)):
    """Closed thick ring/brim: inner radius r0, outer r1, from z0 to z1."""
    b.lathe(m, [(r0, z0), (r1, z0), (r1, z1), (r0, z1)], seg=seg, closed=True, loc=loc, rot=rot)


def brim(b, m, r0, r1, th=0.012, seg=32, z=0.0):
    b.lathe(m, [(r0, z - th / 2), (r1, z - th / 2), (r1 + th * 0.4, z), (r1, z + th / 2), (r0, z + th / 2)], seg=seg, closed=True)


def chain(b, m, pts, r0, r1, seg=10):
    n = len(pts) - 1
    for i in range(n):
        ra = r0 + (r1 - r0) * i / n
        rb = r0 + (r1 - r0) * (i + 1) / n
        b.limb(m, pts[i], pts[i + 1], ra, rb, seg=seg, smooth=True)
        if i < n - 1:
            b.sphere(m, pts[i + 1], rb, seg=seg, rings=6)


def dome(b, m, r=0.175, h=1.0, z=0.0, sc=None, seg=24):
    b.shell(m, (0, 0, z), sc or (r, r, r * h), planes=[((0, 0, 1), -0.02)], seg=seg, rings=16)


def star_pts(r1, r2, n=5, rot=90):
    pts = []
    for i in range(n * 2):
        a = math.radians(rot) + math.pi * i / n
        r = r1 if i % 2 == 0 else r2
        pts.append((r * math.cos(a), r * math.sin(a)))
    return pts


def heart_pts(s):
    pts = []
    for i in range(24):
        t = 2 * math.pi * i / 24
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * s / 16, y * s / 16))
    return pts


def new():
    mats()
    return B("a")


# ================================================================== hats
def visor():
    b = new()
    lathe_ring(b, "Hat", 0.165, 0.175, -0.035, 0.0)
    b.shell("Visor", (0, -0.05, -0.012), (0.205, 0.25, 0.02), planes=[((0, -1, 0), 0.4), ((0, 0, 1), -0.3)], seg=32, rings=10)
    lathe_ring(b, "White", 0.172, 0.177, -0.036, -0.03)
    return b.build()


def cowboy():
    b = new()
    b.lathe("Hat", [(0.165, 0.0), (0.172, 0.1), (0.155, 0.17), (0.09, 0.19), (0.03, 0.165), (0, 0.17)], seg=24, smooth=True)
    lathe_ring(b, "HatBand", 0.166, 0.174, 0.012, 0.04)
    v0 = b.vset()
    brim(b, "Hat", 0.15, 0.34, th=0.014)
    b.deform(v0, lambda p: (p.x, p.y, p.z + 1.4 * max(0, abs(p.x) - 0.17) ** 2 * 6 - 0.01))
    return b.build()


def tophat():
    b = new()
    brim(b, "Hat", 0.15, 0.26, th=0.014)
    b.lathe("Hat", [(0.16, 0.0), (0.165, 0.3), (0.17, 0.31), (0, 0.31)], seg=24)
    lathe_ring(b, "Red", 0.162, 0.169, 0.012, 0.06)
    return b.build()


def fedora():
    b = new()
    v0 = b.vset()
    b.lathe("Hat", [(0.166, 0.0), (0.168, 0.08), (0.15, 0.14), (0.1, 0.165), (0.02, 0.14), (0, 0.145)], seg=24, smooth=True)
    b.deform(v0, lambda p: (p.x * (1 - 0.18 * max(0, -p.y / 0.17) * max(0, p.z - 0.07) / 0.1), p.y, p.z))
    lathe_ring(b, "HatBand", 0.167, 0.173, 0.01, 0.04)
    v1 = b.vset()
    brim(b, "Hat", 0.15, 0.27, th=0.012)
    b.deform(v1, lambda p: (p.x, p.y, p.z + 0.5 * max(0, p.y - 0.12) ** 2 * 4 - 0.25 * max(0, -p.y - 0.15) ** 2 * 4))
    return b.build()


def _cap(b):
    dome(b, "Hat", sc=(0.178, 0.185, 0.14))
    b.shell("Hat", (0, -0.16, 0.012), (0.15, 0.16, 0.012), planes=[((0, -1, 0), -0.05)], seg=24, rings=8)
    b.sphere("Hat", (0, 0, 0.14), 0.018, seg=8, rings=5)
    b.rbox("White", (0, -0.17, 0.06), (0.06, 0.012, 0.035), r=0.008, rot=(-35, 0, 0))


def cap():
    b = new()
    _cap(b)
    return b.build()


def capback():
    b = new()
    b.xf = Matrix.Rotation(math.pi, 4, 'Z')
    _cap(b)
    b.xf = Matrix.Identity(4)
    return b.build()


def beanie():
    b = new()
    dome(b, "Hat", sc=(0.18, 0.185, 0.2))
    b.torus("Hat", 0.178, 0.026, loc=(0, 0, 0.02), seg=24, rseg=8)
    b.sphere("White", (0, 0, 0.215), 0.045, seg=10, rings=8)
    return b.build()


def bowler():
    b = new()
    dome(b, "Hat", sc=(0.172, 0.178, 0.17))
    v0 = b.vset()
    brim(b, "Hat", 0.15, 0.225, th=0.014)
    b.deform(v0, lambda p: (p.x, p.y, p.z + 3.0 * max(0, abs(p.x) - 0.18) ** 2 * 4))
    lathe_ring(b, "HatBand", 0.17, 0.176, 0.008, 0.035)
    return b.build()


def crown():
    b = new()
    lathe_ring(b, "Gold", 0.16, 0.172, -0.01, 0.09, seg=30)
    for i in range(6):
        a = 2 * math.pi * i / 6
        p = (math.cos(a) * 0.166, math.sin(a) * 0.166, 0.13)
        b.cone("Gold", p, 0.04, 0.004, 0.09, seg=6)
        b.sphere("Gold", (p[0], p[1], 0.18), 0.016, seg=8, rings=5)
        b.sphere("Gem" if i % 2 else "Gem2", (math.cos(a + 0.52) * 0.175, math.sin(a + 0.52) * 0.175, 0.04), 0.017, seg=8, rings=5)
    return b.build()


def _tall_cone(b, m, r=0.165, h=0.42, bend=0.12, n=6):
    pts = []
    for i in range(n + 1):
        t = i / n
        pts.append((0, bend * t ** 2, h * t))
    chain(b, m, pts, r, 0.006, seg=18)


def wizard():
    b = new()
    brim(b, "Hat", 0.14, 0.3, th=0.014)
    _tall_cone(b, "Hat", h=0.44, bend=0.16)
    for (x, z, s) in ((0.06, 0.1, 0.035), (-0.08, 0.18, 0.025), (0.03, 0.28, 0.02)):
        y = -0.17 + z * 0.37
        b.poly("Gold", star_pts(s, s * 0.45), 0.006, loc=(x, y + 0.012, z), rot=(-18, 0, 0))
    return b.build()


def witch():
    b = new()
    brim(b, "Hat", 0.14, 0.32, th=0.014)
    _tall_cone(b, "Hat", h=0.42, bend=0.2)
    lathe_ring(b, "HatBand", 0.157, 0.166, 0.01, 0.05)
    b.rbox("Gold", (0, -0.168, 0.03), (0.05, 0.012, 0.04), r=0.006)
    return b.build()


def tricorn():
    b = new()
    dome(b, "Hat", sc=(0.172, 0.178, 0.15))
    v0 = b.vset()
    brim(b, "Hat", 0.15, 0.3, th=0.014)

    def up(p):
        rr = math.hypot(p.x, p.y)
        th = math.atan2(p.y, p.x)
        f = 0.5 - 0.5 * math.cos(3 * (th + math.pi / 2))
        return (p.x * (1 - 0.15 * f), p.y * (1 - 0.15 * f), p.z + 1.25 * max(0, rr - 0.15) * f)
    b.deform(v0, up)
    b.sphere("White", (0, -0.16, 0.075), (0.028, 0.012, 0.026), seg=10, rings=6)
    for s in (1, -1):
        b.sphere("Dark", (s * 0.01, -0.172, 0.08), 0.006, seg=6, rings=4)
        b.limb("White", (s * 0.03, -0.165, 0.04), (-s * 0.03, -0.165, 0.02), 0.005, 0.005, seg=5)
    return b.build()


def viking():
    b = new()
    dome(b, "Metal", sc=(0.178, 0.184, 0.17))
    lathe_ring(b, "Gold", 0.172, 0.186, -0.005, 0.03, seg=28)
    b.limb("Gold", (0, -0.1, 0.15), (0, 0.1, 0.15), 0.012, 0.012, seg=6)
    for s in (1, -1):
        pts = [(s * 0.15, 0, 0.06), (s * 0.24, 0, 0.1), (s * 0.29, 0, 0.18), (s * 0.29, 0, 0.27)]
        chain(b, "Horn", pts, 0.042, 0.004, seg=10)
    return b.build()


def chef():
    b = new()
    b.lathe("White", [(0.165, -0.01), (0.175, 0.09), (0, 0.09)], seg=24)
    for i in range(7):
        a = 2 * math.pi * i / 7
        b.sphere("White", (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.17), 0.09, seg=12, rings=8)
    b.sphere("White", (0, 0, 0.21), 0.11, seg=12, rings=8)
    return b.build()


def party():
    b = new()
    b.lathe("Hat", [(0.13, 0.0), (0.0, 0.32)], seg=20)
    for i in range(5):
        z = 0.04 + i * 0.055
        r = 0.13 * (1 - z / 0.32)
        b.torus("Gold" if i % 2 else "White", r + 0.003, 0.008, loc=(0, 0, z), seg=20, rseg=5)
    b.sphere("White", (0, 0, 0.33), 0.035, seg=10, rings=6)
    return b.build()


def propeller():
    b = new()
    cols = ["Red", "Yellow", "Blue", "Hat"]
    for i in range(4):
        a0 = i * math.pi / 2
        b.shell(cols[i], (0, 0, 0), (0.178, 0.184, 0.15),
                lambda x, y, z, a0=a0: z > -0.02 and ((math.atan2(y, x) - a0) % (2 * math.pi)) <= math.pi / 2 + 0.2, seg=24, rings=12)
    b.torus("White", 0.176, 0.012, loc=(0, 0, 0.005), seg=24, rseg=5)
    b.limb("Dark", (0, 0, 0.14), (0, 0, 0.19), 0.008, 0.008, seg=6)
    root = b.build()
    p = B("prop")
    p.sphere("Red", (0, 0, 0.19), 0.018, seg=8, rings=6)
    for s in (1, -1):
        p.blade("Yellow", (0, 0, 0.19), (s * 0.13, 0, 0.19), 0.03, 0.006, ref=(0, 0, 1), seg=8, rings=4)
    child(root, "Spin", p, (0, 0, 0.19))
    return root


def sombrero():
    b = new()
    b.lathe("Hat", [(0.165, 0.0), (0.15, 0.18), (0.1, 0.22), (0, 0.22)], seg=24, smooth=True)
    v0 = b.vset()
    brim(b, "Hat", 0.15, 0.46, th=0.016, seg=40)
    b.deform(v0, lambda p: (p.x, p.y, p.z + 1.1 * max(0, math.hypot(p.x, p.y) - 0.36)))
    lathe_ring(b, "Gold", 0.155, 0.17, 0.02, 0.05)
    for i in range(16):
        a = 2 * math.pi * i / 16
        b.sphere("Red" if i % 2 else "Gold", (math.cos(a) * 0.27, math.sin(a) * 0.27, 0.012), 0.016, seg=6, rings=4)
    return b.build()


def beret():
    b = new()
    b.sphere("Hat", (0.03, 0.0, 0.04), (0.2, 0.2, 0.06), rot=(0, 10, 0), seg=20, rings=10)
    b.limb("Hat", (0.03, 0, 0.09), (0.035, 0, 0.12), 0.01, 0.006, seg=6)
    return b.build()


def flowers():
    b = new()
    b.torus("Leaf", 0.168, 0.01, loc=(0, 0, 0.0), seg=24, rseg=5)
    for i in range(9):
        a = 2 * math.pi * i / 9
        c = (math.cos(a) * 0.172, math.sin(a) * 0.172, 0.012)
        pm = ["Hat", "Pink", "White"][i % 3]
        for j in range(5):
            aj = 2 * math.pi * j / 5
            b.sphere(pm, (c[0] + math.cos(aj) * 0.024, c[1] + math.sin(aj) * 0.024, c[2] + 0.004), (0.02, 0.02, 0.01), seg=8, rings=5)
        b.sphere("Yellow", (c[0], c[1], c[2] + 0.012), 0.012, seg=8, rings=5)
        b.blade("Leaf", c, (math.cos(a + 0.3) * 0.2, math.sin(a + 0.3) * 0.2, 0.0), 0.012, 0.004)
    return b.build()


def santa():
    b = new()
    pts = [(0, 0, 0), (0, 0.02, 0.12), (0, 0.08, 0.22), (0.05, 0.17, 0.24), (0.1, 0.24, 0.17)]
    chain(b, "Hat", pts, 0.17, 0.02, seg=18)
    b.torus("White", 0.172, 0.035, loc=(0, 0, 0.0), seg=24, rseg=8)
    b.sphere("White", (0.105, 0.25, 0.15), 0.04, seg=10, rings=8)
    return b.build()


def hardhat():
    b = new()
    dome(b, "Hat", sc=(0.185, 0.195, 0.17))
    v0 = b.vset()
    brim(b, "Hat", 0.17, 0.23, th=0.014)
    b.deform(v0, lambda p: (p.x, p.y * (1.25 if p.y < 0 else 1.0), p.z))
    b.shell("Hat", (0, 0, 0.0), (0.03, 0.2, 0.185), planes=[((0, 0, 1), 0.05)], seg=10, rings=10)
    return b.build()


def gradcap():
    b = new()
    dome(b, "Dark", sc=(0.172, 0.178, 0.09))
    b.rbox("Dark", (0, 0, 0.1), (0.4, 0.4, 0.018), r=0.005)
    b.sphere("Gold", (0, 0, 0.112), 0.014, seg=8, rings=5)
    b.limb("Gold", (0, 0, 0.112), (0.15, -0.15, 0.11), 0.004, 0.004, seg=5)
    b.limb("Gold", (0.15, -0.15, 0.11), (0.16, -0.16, 0.02), 0.012, 0.004, seg=6)
    return b.build()


def fez():
    b = new()
    b.lathe("Hat", [(0.15, 0.0), (0.122, 0.17), (0, 0.17)], seg=24)
    b.limb("Dark", (0, 0, 0.17), (0.07, -0.04, 0.17), 0.004, 0.004, seg=5)
    b.limb("Dark", (0.07, -0.04, 0.17), (0.11, -0.06, 0.08), 0.014, 0.006, seg=6)
    return b.build()


def bucket():
    b = new()
    b.lathe("Hat", [(0.168, 0.0), (0.152, 0.12), (0.12, 0.15), (0, 0.155)], seg=24, smooth=True)
    b.lathe("Hat", [(0.16, 0.0), (0.27, -0.06), (0.275, -0.07), (0.16, -0.01)], seg=28, closed=True)
    for i in range(10):
        a = 2 * math.pi * i / 10
        b.sphere("White", (math.cos(a) * 0.16, math.sin(a) * 0.16, 0.08), 0.006, seg=6, rings=4)
    return b.build()


def halo():
    b = new()
    b.torus("Glow", 0.13, 0.018, loc=(0, 0, 0.17), seg=28, rseg=8)
    return b.build()


def antlers():
    b = new()
    for s in (1, -1):
        base = (s * 0.11, 0.0, -0.01)
        chain(b, "Antler", [base, (s * 0.17, 0.0, 0.1), (s * 0.24, 0.02, 0.2), (s * 0.27, 0.03, 0.3)], 0.022, 0.008, seg=8)
        chain(b, "Antler", [(s * 0.17, 0.0, 0.1), (s * 0.15, -0.03, 0.2)], 0.014, 0.006, seg=6)
        chain(b, "Antler", [(s * 0.24, 0.02, 0.2), (s * 0.33, 0.02, 0.24)], 0.012, 0.005, seg=6)
    return b.build()


def headphones():
    b = new()
    pts = []
    for i in range(9):
        a = math.pi * i / 8
        pts.append((math.cos(a) * 0.215, 0.0, -0.13 + math.sin(a) * 0.2))
    chain(b, "Hat", pts, 0.016, 0.016, seg=8)
    for s in (1, -1):
        b.cone("Hat", (s * 0.225, 0, -0.13), 0.06, 0.06, 0.04, rot=(0, 90, 0), seg=18, smooth=True)
        b.cone("Dark", (s * 0.2, 0, -0.13), 0.055, 0.055, 0.02, rot=(0, 90, 0), seg=18, smooth=True)
    return b.build()


def tiara():
    b = new()
    b.shell("Gold", (0, 0, -0.01), (0.172, 0.172, 0.04), lambda x, y, z: y < 0.1 and abs(z) < 0.5, seg=28, rings=6)
    for i, a in enumerate((-60, -30, 0, 30, 60)):
        r = math.radians(a - 90)
        h = 0.07 if a == 0 else 0.045
        b.cone("Gold", (math.cos(r) * 0.172, math.sin(r) * 0.172, h / 2 + 0.005), 0.018, 0.002, h, seg=5)
    b.sphere("Gem2", (0, -0.18, 0.02), 0.02, seg=10, rings=6)
    return b.build()


def straw():
    b = new()
    b.lathe("Straw", [(0.166, 0.0), (0.16, 0.11), (0.13, 0.13), (0, 0.13)], seg=24, smooth=True)
    lathe_ring(b, "Hat", 0.162, 0.17, 0.01, 0.04)
    v0 = b.vset()
    brim(b, "Straw", 0.15, 0.33, th=0.012, seg=36)
    b.deform(v0, lambda p: (p.x, p.y, p.z - 0.2 * max(0, math.hypot(p.x, p.y) - 0.2)))
    return b.build()


def newsboy():
    b = new()
    b.sphere("Hat", (0, -0.02, 0.04), (0.2, 0.215, 0.08), seg=20, rings=10)
    b.shell("Hat", (0, -0.15, 0.0), (0.14, 0.12, 0.012), planes=[((0, -1, 0), 0.0)], seg=20, rings=6)
    b.sphere("Hat", (0, -0.02, 0.12), 0.015, seg=8, rings=5)
    return b.build()


def deerstalker():
    b = new()
    dome(b, "Hat", sc=(0.18, 0.186, 0.16))
    for sy in (1, -1):
        b.shell("Hat", (0, sy * 0.15, 0.005), (0.13, 0.12, 0.012), planes=[((0, sy, 0), 0.0)], seg=20, rings=6)
    for s in (1, -1):
        b.rbox("Hat", (s * 0.15, 0, 0.1), (0.03, 0.09, 0.07), r=0.012, rot=(0, s * 35, 0))
    b.sphere("Hat", (0, 0, 0.16), 0.016, seg=8, rings=5)
    return b.build()


def mushroom():
    b = new()
    b.shell("Hat", (0, 0, -0.03), (0.26, 0.26, 0.19), planes=[((0, 0, 1), -0.05)], seg=28, rings=14)
    b.ellipse_disc("White", 0.26, 0.26, -0.035, seg=28, up=False)
    import random as _r
    rnd = _r.Random(7)
    for i in range(9):
        th = rnd.uniform(0, 2 * math.pi)
        el = rnd.uniform(0.25, 1.2)
        d = Vector((math.cos(th) * math.cos(el), math.sin(th) * math.cos(el), math.sin(el)))
        b.sphere("White", (d.x * 0.26, d.y * 0.26, -0.03 + d.z * 0.19), (0.04, 0.04, 0.012), rot=(0, math.degrees(math.pi / 2 - el), math.degrees(th)), seg=10, rings=5)
    return b.build()


def headband():
    b = new()
    lathe_ring(b, "Hat", 0.185, 0.198, -0.1, -0.05, seg=28)
    lathe_ring(b, "White", 0.196, 0.2, -0.082, -0.068, seg=28)
    return b.build()


def catears():
    b = new()
    pts = []
    for i in range(9):
        a = math.pi * i / 8
        pts.append((math.cos(a) * 0.205, 0.02, -0.1 + math.sin(a) * 0.2))
    chain(b, "Dark", pts, 0.009, 0.009, seg=6)
    for s in (1, -1):
        b.cone("Hat", (s * 0.11, 0.02, 0.1), 0.065, 0.004, 0.12, rot=(0, s * 25, 0), seg=4, sc=(1, 0.45, 1))
        b.cone("Pink", (s * 0.108, 0.006, 0.095), 0.04, 0.003, 0.08, rot=(0, s * 25, 0), seg=4, sc=(1, 0.3, 1))
    return b.build()


def unicorn():
    b = new()
    tip = Vector((0, -0.12, 0.24))
    base = Vector((0, -0.08, 0.0))
    b.limb("Horn", tuple(base), tuple(tip), 0.04, 0.003, seg=14, smooth=True)
    for i in range(18):
        t = i / 18
        p = base.lerp(tip, t)
        r = 0.041 * (1 - t) + 0.002
        a = t * 4 * 2 * math.pi
        b.sphere("Gold", (p.x + math.cos(a) * r, p.y + math.sin(a) * r * 0.4, p.z), 0.008 * (1 - t) + 0.003, seg=6, rings=4)
    return b.build()


HATS = {f"hat_{f.__name__}": f for f in [visor, cowboy, tophat, fedora, cap, capback, beanie, bowler, crown, wizard, tricorn,
                                         viking, chef, party, propeller, sombrero, beret, flowers, santa, hardhat, gradcap,
                                         fez, bucket, halo, antlers, headphones, witch, tiara, straw, newsboy, deerstalker,
                                         mushroom, headband, catears, unicorn]}


# ================================================================== hair (head frame)
HC = (0, 0, 0.2)
HS = (0.214, 0.205, 0.21)


HAIRLINE = ((0, 0.6, 1), 0.22)


def _hairline(x, y, z):
    return z + 0.6 * y > 0.22


def _base(b, plane=HAIRLINE, sc=1.0):
    n, d = plane
    nl = Vector(n).length
    b.shell("Hair", HC, (HS[0] * sc, HS[1] * sc, HS[2] * sc), planes=[(n, d / nl)], seg=28, rings=18)


def short():
    b = new()
    _base(b)
    for i, x in enumerate((-0.07, -0.02, 0.03, 0.075)):
        b.sphere("Hair", (x, -0.16, 0.33 - abs(x) * 0.3), (0.035, 0.03, 0.025), rot=(20, 0, 0), seg=8, rings=6)
    return b.build()


def buzz():
    b = new()
    _base(b, ((0, 0.55, 1), 0.3), sc=0.97)
    return b.build()


def long():
    b = new()
    _base(b)
    b.sphere("Hair", (0, 0.1, 0.06), (0.19, 0.1, 0.24), seg=16, rings=10)
    for s in (1, -1):
        b.sphere("Hair", (s * 0.175, -0.01, 0.07), (0.055, 0.09, 0.19), seg=12, rings=8)
    return b.build()


def ponytail():
    b = new()
    _base(b)
    b.torus("Dark", 0.03, 0.01, loc=(0, 0.205, 0.27), rot=(80, 0, 0), seg=12, rseg=5)
    chain(b, "Hair", [(0, 0.21, 0.27), (0, 0.27, 0.22), (0, 0.3, 0.12), (0, 0.29, 0.02)], 0.05, 0.02, seg=10)
    return b.build()


def bun():
    b = new()
    _base(b)
    b.sphere("Hair", (0, 0.08, 0.42), 0.085, seg=14, rings=10)
    b.torus("Dark", 0.06, 0.01, loc=(0, 0.06, 0.37), rot=(-20, 0, 0), seg=14, rseg=5)
    return b.build()


def afro():
    b = new()
    b.shell("Hair", (0, 0.03, 0.28), (0.3, 0.29, 0.26), planes=[((0, 0.7, 1), -0.2 / 1.2207), ((0, 0, 1), -0.55)], seg=28, rings=18)
    return b.build()


def mohawk():
    b = new()
    _base(b, ((0, 0.55, 1), 0.3), sc=0.97)
    for i in range(7):
        a = math.radians(-60 + i * 22)
        d = Vector((0, math.sin(a), math.cos(a)))
        p = Vector(HC) + Vector((0, d.y * 0.2, d.z * 0.2))
        b.cone("Hair", tuple(p + d * 0.06), 0.045, 0.004, 0.14 - abs(i - 3) * 0.012, rot=(math.degrees(a), 0, 0), seg=6, sc=(0.35, 1, 1))
    return b.build()


def curly():
    b = new()
    _base(b)
    import random as _r
    rnd = _r.Random(3)
    for i in range(46):
        th = rnd.uniform(0, 2 * math.pi)
        z = rnd.uniform(-0.2, 1.0)
        k = (1 - z * z) ** 0.5
        d = Vector((k * math.cos(th), k * math.sin(th), z))
        if not _hairline(d.x, d.y, d.z):
            continue
        b.sphere("Hair", (d.x * 0.215, d.y * 0.205, 0.2 + d.z * 0.21), 0.04, seg=8, rings=6)
    return b.build()


def spiky():
    b = new()
    _base(b)
    for i, (th, el) in enumerate([(0, 80), (40, 55), (110, 50), (180, 55), (250, 50), (320, 55), (75, 30), (145, 30), (215, 30), (285, 30), (0, 30)]):
        t, e = math.radians(th), math.radians(el)
        d = Vector((math.cos(t) * math.cos(e), math.sin(t) * math.cos(e), math.sin(e)))
        if d.y < -0.6:
            continue
        p = Vector(HC) + Vector((d.x * 0.2, d.y * 0.19, d.z * 0.2))
        M = Vector((0, 0, 1)).rotation_difference(d).to_euler()
        b.cone("Hair", tuple(p + d * 0.05), 0.045, 0.003, 0.11, rot=tuple(math.degrees(v) for v in M), seg=6)
    return b.build()


def pigtails():
    b = new()
    _base(b)
    for s in (1, -1):
        b.torus("Red", 0.025, 0.009, loc=(s * 0.2, 0.04, 0.26), rot=(0, 90, 0), seg=10, rseg=5)
        chain(b, "Hair", [(s * 0.2, 0.04, 0.26), (s * 0.27, 0.05, 0.22), (s * 0.29, 0.06, 0.12), (s * 0.27, 0.06, 0.05)], 0.045, 0.02, seg=10)
    return b.build()


def bob():
    b = new()
    b.shell("Hair", HC, (0.225, 0.218, 0.222), planes=[((0, 0.5, 1), -0.1 / 1.118)], seg=28, rings=18)
    b.sphere("Hair", (0, -0.15, 0.32), (0.15, 0.06, 0.05), rot=(25, 0, 0), seg=14, rings=8)
    return b.build()


def pompadour():
    b = new()
    _base(b)
    b.sphere("Hair", (0, -0.08, 0.4), (0.14, 0.13, 0.08), rot=(-15, 0, 0), seg=16, rings=10)
    b.sphere("Hair", (0, -0.17, 0.39), (0.1, 0.06, 0.06), rot=(-25, 0, 0), seg=12, rings=8)
    return b.build()


HAIRS = {f"hair_{f.__name__}": f for f in [short, buzz, long, ponytail, bun, afro, mohawk, curly, spiky, pigtails, bob, pompadour]}


# ================================================================== glasses (Face anchor frame)
EX = 0.075


def ring(b, m, x, a, bb, r=0.006, seg=24):
    """Lens frame ring in the XZ plane centered at (x, 0, 0)."""
    b.xf = Matrix.Translation((x, 0, 0)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    b.ellipse_sweep(m, a, bb, [(r * math.cos(2 * math.pi * k / 6), r * math.sin(2 * math.pi * k / 6)) for k in range(6)], seg=seg)
    b.xf = Matrix.Identity(4)


def lens(b, m, x, a, bb, seg=24):
    b.xf = Matrix.Translation((x, 0.002, 0)) @ Matrix.Rotation(math.radians(90), 4, 'X')
    b.ellipse_disc(m, a, bb, 0, seg=seg)
    b.ellipse_disc(m, a, bb, 0.001, seg=seg, up=False)
    b.xf = Matrix.Identity(4)


def temples(b, m, w=0.12, r=0.005):
    for s in (1, -1):
        b.limb(m, (s * w, 0, 0.005), (s * 0.19, 0.19, 0.0), r, r, seg=5)


def pair(b, m, a, bb, lens_m="Lens", r=0.006, bridge=True):
    for s in (1, -1):
        ring(b, m, s * EX, a, bb, r)
        lens(b, lens_m, s * EX, a * 0.97, bb * 0.97)
    if bridge:
        b.limb(m, (-EX + a, 0, 0.01), (EX - a, 0, 0.01), r * 0.8, r * 0.8, seg=5)
    temples(b, m, EX + a)


def g_round():
    b = new()
    pair(b, "Dark", 0.045, 0.045)
    return b.build()


def nerd():
    b = new()
    pair(b, "Dark", 0.052, 0.04, r=0.011)
    return b.build()


def sunglasses():
    b = new()
    pair(b, "Dark", 0.052, 0.04, lens_m="LensDark", r=0.008)
    return b.build()


def aviators():
    b = new()
    for s in (1, -1):
        b.xf = Matrix.Translation((s * EX, 0, -0.008)) @ Matrix.Rotation(math.radians(90), 4, 'X') @ Matrix.Rotation(math.radians(s * -10), 4, 'Z')
        b.ellipse_sweep("Gold", 0.05, 0.045, [(0.004 * math.cos(2 * math.pi * k / 5), 0.004 * math.sin(2 * math.pi * k / 5)) for k in range(5)], seg=24)
        b.xf = Matrix.Identity(4)
        lens(b, "LensDark", s * EX, 0.048, 0.043)
    b.limb("Gold", (-0.03, 0, 0.022), (0.03, 0, 0.022), 0.003, 0.003, seg=5)
    b.limb("Gold", (-0.028, 0, 0.005), (0.028, 0, 0.005), 0.003, 0.003, seg=5)
    temples(b, "Gold", 0.125, 0.003)
    return b.build()


def heart():
    b = new()
    for s in (1, -1):
        b.poly("Pink", heart_pts(0.05), 0.01, loc=(s * EX, -0.004, 0))
    b.limb("Pink", (-0.03, 0, 0.012), (0.03, 0, 0.012), 0.005, 0.005, seg=5)
    temples(b, "Pink", 0.12)
    return b.build()


def g_star():
    b = new()
    for s in (1, -1):
        b.poly("Yellow", star_pts(0.06, 0.03), 0.01, loc=(s * EX, -0.004, 0))
    b.limb("Yellow", (-0.03, 0, 0.0), (0.03, 0, 0.0), 0.005, 0.005, seg=5)
    temples(b, "Yellow", 0.12)
    return b.build()


def monocle():
    b = new()
    ring(b, "Gold", -EX, 0.045, 0.045, 0.005)
    lens(b, "Lens", -EX, 0.044, 0.044)
    pts = [(-EX - 0.045, 0, -0.01), (-0.13, 0.0, -0.06), (-0.14, -0.01, -0.13), (-0.12, -0.02, -0.2)]
    chain(b, "Gold", pts, 0.003, 0.003, seg=4)
    return b.build()


def eyepatch():
    b = new()
    b.sphere("Dark", (EX, 0.004, 0.0), (0.05, 0.016, 0.045), seg=14, rings=8)
    b.torus("Dark", 0.205, 0.007, loc=(0, 0.2, 0.0), rot=(0, -18, 0), sc=(1, 0.97, 1), seg=36, rseg=5)
    return b.build()


def g_3d():
    b = new()
    b.rbox("White", (0, 0.0, 0.0), (0.28, 0.012, 0.075), r=0.012)
    for s, m in ((1, "Red"), (-1, "Blue")):
        b.rbox(m, (s * EX, -0.008, 0.0), (0.09, 0.006, 0.05), r=0.01)
    temples(b, "White", 0.14)
    return b.build()


def goggles():
    b = new()
    for s in (1, -1):
        ring(b, "Yellow", s * EX, 0.05, 0.045, r=0.014)
        lens(b, "Lens", s * EX, 0.049, 0.044)
    b.limb("Yellow", (-0.03, 0, 0.0), (0.03, 0, 0.0), 0.012, 0.012, seg=6)
    b.torus("Dark", 0.205, 0.014, loc=(0, 0.2, 0.0), sc=(1, 0.97, 1), seg=36, rseg=5)
    return b.build()


GLASSES = {"glasses_round": g_round, "glasses_nerd": nerd, "glasses_sunglasses": sunglasses, "glasses_aviators": aviators,
           "glasses_heart": heart, "glasses_star": g_star, "glasses_monocle": monocle, "glasses_eyepatch": eyepatch,
           "glasses_3d": g_3d, "glasses_goggles": goggles}


# ================================================================== facial hair (Mouth anchor frame)
MC = (0, 0.19, 0.1)


def mustache():
    b = new()
    for s in (1, -1):
        b.sphere("Hair", (s * 0.03, -0.006, 0.028), (0.034, 0.016, 0.015), rot=(0, s * 14, 0), seg=10, rings=6)
    return b.build()


def handlebar():
    b = new()
    for s in (1, -1):
        b.sphere("Hair", (s * 0.027, -0.006, 0.028), (0.03, 0.015, 0.013), rot=(0, s * 10, 0), seg=10, rings=6)
        chain(b, "Hair", [(s * 0.05, -0.004, 0.026), (s * 0.08, 0.0, 0.035), (s * 0.09, 0.0, 0.06), (s * 0.075, 0.0, 0.07)], 0.011, 0.004, seg=6)
    return b.build()


def pencil():
    b = new()
    b.rbox("Hair", (0, -0.006, 0.028), (0.075, 0.012, 0.007), r=0.003)
    return b.build()


def goatee():
    b = new()
    b.cone("Hair", (0, 0.0, -0.06), 0.006, 0.032, 0.06, seg=10, smooth=True, sc=(1, 0.7, 1))
    for s in (1, -1):
        b.sphere("Hair", (s * 0.028, -0.006, 0.028), (0.026, 0.012, 0.011), rot=(0, s * 14, 0), seg=8, rings=5)
    return b.build()


def beard():
    b = new()
    b.shell("Hair", MC, (0.214, 0.205, 0.215), planes=[((0, 0, -1), 0.42), ((0, -1, 0), -0.35)], seg=28, rings=18)
    b.sphere("Hair", (0, 0.03, -0.06), (0.07, 0.05, 0.045), seg=12, rings=8)
    return mustache_into(b)


def mustache_into(b):
    for s in (1, -1):
        b.sphere("Hair", (s * 0.03, -0.006, 0.028), (0.034, 0.016, 0.015), rot=(0, s * 14, 0), seg=10, rings=6)
    return b.build()


def fullbeard():
    b = new()
    b.shell("Hair", MC, (0.222, 0.212, 0.222), planes=[((0, 0, -1), 0.08), ((0, -1, 0), -0.45)], seg=28, rings=18)
    b.sphere("Hair", (0, 0.05, -0.1), (0.13, 0.1, 0.1), seg=14, rings=10)
    return mustache_into(b)


def soulpatch():
    b = new()
    b.cone("Hair", (0, -0.004, -0.03), 0.004, 0.014, 0.025, rot=(180, 0, 0), seg=6, sc=(1, 0.5, 1))
    return b.build()


FACIAL = {"facial_mustache": mustache, "facial_handlebar": handlebar, "facial_pencil": pencil, "facial_goatee": goatee,
          "facial_beard": beard, "facial_fullbeard": fullbeard, "facial_soulpatch": soulpatch}


# ================================================================== mouth items
def toothpick():
    b = new()
    b.limb("Wood", (0.01, 0, 0), (0.09, -0.05, -0.02), 0.004, 0.003, seg=5)
    return b.build()


def lollipop():
    b = new()
    b.limb("White", (0.01, 0, 0), (0.07, -0.06, -0.02), 0.004, 0.004, seg=5)
    b.cone("Pink", (0.075, -0.065, -0.005), 0.04, 0.04, 0.014, rot=(90, 0, 30), seg=18, smooth=True)
    for k in (0.03, 0.018):
        b.torus("White", k, 0.004, loc=(0.075, -0.073, -0.005), rot=(90, 0, 30), seg=16, rseg=4)
    return b.build()


def rose():
    b = new()
    b.limb("Leaf", (-0.06, -0.008, 0.0), (0.1, -0.02, 0.012), 0.005, 0.005, seg=5)
    b.blade("Leaf", (0.02, -0.012, 0.004), (0.05, -0.03, 0.03), 0.012, 0.003)
    for i in range(5):
        a = 2 * math.pi * i / 5
        b.sphere("Red", (-0.075 + math.cos(a) * 0.012, -0.01, math.sin(a) * 0.012), 0.016, seg=8, rings=6)
    b.sphere("Red", (-0.082, -0.012, 0.0), 0.014, seg=8, rings=6)
    return b.build()


def pipe():
    b = new()
    b.limb("Dark", (0.01, 0, 0), (0.07, -0.06, -0.03), 0.006, 0.007, seg=6)
    b.lathe("Wood", [(0.02, -0.02), (0.026, 0.03), (0.022, 0.03), (0.016, -0.01)], seg=12, loc=(0.075, -0.065, -0.03), closed=True)
    b.ellipse_disc("Dark", 0.021, 0.021, -0.01, seg=12, loc=(0.075, -0.065, -0.03 + 0.035))
    return b.build()


def bubblegum():
    b = new()
    b.sphere("Pink", (0, -0.075, -0.005), 0.07, seg=18, rings=12)
    b.sphere("White", (0.025, -0.13, 0.025), 0.01, seg=6, rings=4)
    return b.build()


MOUTHS = {"mouth_toothpick": toothpick, "mouth_lollipop": lollipop, "mouth_rose": rose, "mouth_pipe": pipe, "mouth_bubblegum": bubblegum}


# ================================================================== neckwear (Neck anchor frame)
def bowtie():
    b = new()
    for s in (1, -1):
        b.cone("Neck", (s * 0.035, -0.072, -0.065), 0.032, 0.008, 0.06, rot=(0, s * -90, 0), seg=8, sc=(1, 0.45, 1))
    b.sphere("Neck", (0, -0.075, -0.065), (0.014, 0.012, 0.014), seg=8, rings=5)
    return b.build()


def tie():
    b = new()
    b.rbox("Neck", (0, -0.07, -0.07), (0.03, 0.02, 0.028), r=0.008)
    b.poly("Neck", [(0, -0.075), (-0.022, -0.09), (-0.032, -0.28), (0, -0.315), (0.032, -0.28), (0.022, -0.09)], 0.01, loc=(0, -0.105, 0.0), rot=(-14, 0, 0))
    return b.build()


def scarf():
    b = new()
    b.torus("Neck", 0.075, 0.03, loc=(0, 0, -0.04), seg=20, rseg=8)
    b.rbox("Neck", (0.04, -0.09, -0.15), (0.05, 0.022, 0.18), r=0.01, rot=(-12, 0, 6))
    for i in range(4):
        b.rbox("White", (0.04, -0.104, -0.08 - i * 0.045), (0.052, 0.004, 0.012), r=0.002, rot=(-12, 0, 6))
    return b.build()


def g_chain():
    b = new()
    b.torus("Gold", 0.105, 0.009, loc=(0, -0.035, -0.09), rot=(-38, 0, 0), seg=28, rseg=6)
    b.cone("Gold", (0, -0.13, -0.17), 0.028, 0.028, 0.008, rot=(80, 0, 0), seg=16, smooth=True)
    text_mesh(b, "Dark", "$", (0, -0.136, -0.17), 0.035, rot=(80, 0, 0), extrude=0.002)
    return b.build()


def bandana():
    b = new()
    b.poly("Neck", [(-0.09, 0.0), (0.09, 0.0), (0.0, -0.13)], 0.012, loc=(0, -0.085, -0.06), rot=(-20, 0, 0))
    b.torus("Neck", 0.07, 0.018, loc=(0, 0, -0.05), seg=18, rseg=6)
    return b.build()


def medal():
    b = new()
    for s in (1, -1):
        b.blade("Neck", (s * 0.055, -0.04, -0.03), (s * 0.008, -0.12, -0.19), 0.016, 0.004, ref=(0, 1, 0))
    b.cone("Gold", (0, -0.13, -0.22), 0.04, 0.04, 0.01, rot=(80, 0, 0), seg=18, smooth=True)
    b.poly("Yellow", star_pts(0.022, 0.01), 0.006, loc=(0, -0.138, -0.222), rot=(-10, 0, 0))
    return b.build()


def lei():
    b = new()
    n = 16
    for i in range(n):
        a = 2 * math.pi * i / n
        p = Vector((math.cos(a) * 0.115, math.sin(a) * 0.115, 0))
        p.rotate(Euler((math.radians(-30), 0, 0)))
        m = ["Neck", "Pink", "White", "Yellow"][i % 4]
        b.sphere(m, (p.x, p.y - 0.03, p.z - 0.08), 0.028, seg=8, rings=6)
    return b.build()


def collar():
    b = new()
    b.torus("Neck", 0.064, 0.016, loc=(0, 0, -0.04), seg=20, rseg=6)
    b.torus("Gold", 0.01, 0.003, loc=(0, -0.08, -0.06), rot=(90, 0, 0), seg=8, rseg=4)
    b.cone("Gold", (0, -0.082, -0.09), 0.024, 0.024, 0.005, rot=(90, 0, 0), seg=14, smooth=True)
    return b.build()


def pearls():
    b = new()
    for R, n, dz in ((0.095, 20, -0.07), (0.115, 24, -0.11)):
        for i in range(n):
            a = 2 * math.pi * i / n
            p = Vector((math.cos(a) * R, math.sin(a) * R, 0))
            p.rotate(Euler((math.radians(-32), 0, 0)))
            b.sphere("Pearl", (p.x, p.y - 0.02, p.z + dz), 0.012, seg=8, rings=6)
    return b.build()


NECKS = {"neck_bowtie": bowtie, "neck_tie": tie, "neck_scarf": scarf, "neck_chain": g_chain, "neck_bandana": bandana,
         "neck_medal": medal, "neck_lei": lei, "neck_collar": collar, "neck_pearls": pearls}

if __name__ == "__main__":
    run_group("hats", HATS)
    run_group("hair", HAIRS)
    run_group("extras", {**GLASSES, **FACIAL, **MOUTHS, **NECKS})
