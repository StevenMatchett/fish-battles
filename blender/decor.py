import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

FRONT = -1  # Blender -Y is the camera-facing side (three.js +Z)


def crenels(b, m, x0, x1, y, z, n, size=(0.7, 0.9, 0.7)):
    for i in range(n):
        x = x0 + (x1 - x0) * (i + 0.5) / n
        b.box(m, (x, y, z + size[2] / 2), (size[0], size[1], size[2]))


def castle():
    mat("Stone", "#d9c6a0", rough=0.9)
    mat("StoneDark", "#b09a74", rough=0.9)
    mat("Roof", "#d8334a", rough=0.6)
    mat("RoofB", "#7b4bd6", rough=0.6)
    mat("Wood", "#7a4a25", rough=0.8)
    mat("Dark", "#2a1d2e", rough=0.9)
    mat("Gold", "#ffcc33", rough=0.3, metal=0.6)
    mat("FlagR", "#ff4d4d", rough=0.7)
    mat("FlagY", "#ffd23d", rough=0.7)
    mat("Window", "#5ad0ff", rough=0.2, emit="#2aa8e0", emit_strength=0.5)
    b = B("Castle")
    b.box("StoneDark", (0, 0, 0.3), (17, 11, 0.6))  # base slab
    # curtain walls + keep
    for sx in (1, -1):
        b.box("Stone", (sx * 4.5, -0.5, 3.3), (4.5, 2.2, 5.4))
        crenels(b, "Stone", sx * 4.5 - 2.25, sx * 4.5 + 2.25, -0.5 - 0.8, 6.0, 5, (0.65, 0.5, 0.7))
        crenels(b, "Stone", sx * 4.5 - 2.25, sx * 4.5 + 2.25, -0.5 + 0.8, 6.0, 5, (0.65, 0.5, 0.7))
    b.box("Stone", (0, 1.0, 4.5), (7, 5, 8.0))  # keep
    crenels(b, "Stone", -3.5, 3.5, -1.3, 8.5, 7, (0.8, 0.7, 0.9))
    crenels(b, "Stone", -3.5, 3.5, 3.3, 8.5, 7, (0.8, 0.7, 0.9))
    # gate
    gy = -1.52
    b.box("Wood", (0, gy, 2.3), (2.6, 0.5, 3.4))
    b.cone("Wood", (0, gy, 4.0), 1.3, 1.3, 0.5, rot=(90, 0, 0), seg=14, caps=True)
    b.box("Dark", (0, gy - 0.15, 2.3), (2.0, 0.3, 3.0))
    b.cone("Dark", (0, gy - 0.15, 3.8), 1.0, 1.0, 0.3, rot=(90, 0, 0), seg=14)
    for sz in (1.2, 2.6):
        b.box("Gold", (0, gy - 0.32, sz), (2.0, 0.1, 0.12))
    b.sphere("Gold", (0.55, gy - 0.35, 2.4), 0.14, seg=6, rings=4)
    # towers
    def tower(x, y, r, h, roof, rh, flag, win=2):
        b.lathe("Stone", [(r, 0.3), (r, h)], seg=14, loc=(x, y, 0), smooth=False)
        b.lathe("StoneDark", [(r + 0.25, h - 0.6), (r + 0.25, h + 0.25)], seg=14, loc=(x, y, 0))
        b.cone(roof, (x, y, h + 0.25 + rh / 2), r + 0.55, 0.0, rh, seg=14)
        b.limb("Gold", (x, y, h + 0.25 + rh - 0.1), (x, y, h + 0.25 + rh + 1.2), 0.07, 0.07, seg=5)
        b.poly(flag, [(0, 0), (1.5, 0.4), (0.0, 0.9)], 0.06, loc=(x, y, h + 0.25 + rh + 0.55))
        for k in range(win):
            z = h * (0.45 + 0.28 * k)
            b.box("Dark", (x, y - r + 0.02, z), (0.55, 0.3, 1.0))
            b.cone("Dark", (x, y - r + 0.02, z + 0.5), 0.28, 0.28, 0.3, rot=(90, 0, 0), seg=8)
    tower(-6.0, -0.5, 2.0, 7.5, "Roof", 3.4, "FlagR")
    tower(6.0, -0.5, 2.0, 7.5, "Roof", 3.4, "FlagY")
    tower(0, 1.0, 2.0, 9.0, "RoofB", 3.8, "FlagR", win=1)
    # keep windows
    for sx in (1, -1):
        b.box("Window", (sx * 2.0, -1.52, 6.3), (0.9, 0.2, 1.4))
        b.cone("Window", (sx * 2.0, -1.52, 7.0), 0.45, 0.45, 0.2, rot=(90, 0, 0), seg=8)
    return b.build()


def chest():
    mat("Wood", "#9a5a2a", rough=0.8)
    mat("WoodDark", "#6b3a1a", rough=0.8)
    mat("Gold", "#ffcc33", rough=0.3, metal=0.6)
    mat("GoldB", "#ffe066", rough=0.3, metal=0.6)
    mat("Inside", "#3a1f0e", rough=0.9)
    mat("Gem", "#ff3d7f", rough=0.2, emit="#ff3d7f", emit_strength=0.3)
    b = B("Chest")
    W, D, H = 11.0, 7.0, 4.2
    b.box("Wood", (0, 0, H / 2), (W, D, H))
    for x in (-3.6, 3.6):
        b.box("Gold", (x, 0, H / 2), (0.9, D + 0.25, H + 0.2))
    b.box("Gold", (0, -D / 2 - 0.05, H - 0.2), (W + 0.2, 0.2, 0.7))
    b.box("Inside", (0, 0, H + 0.02), (W - 0.8, D - 0.8, 0.1))
    # coin mound in the chest
    b.sphere("GoldB", (0, 0, H - 0.2), (4.8, 2.9, 1.5), seg=10, rings=6)
    # lock plate
    b.box("Gold", (0, -D / 2 - 0.15, H - 0.9), (1.2, 0.3, 1.4))
    b.sphere("Dark" if False else "Inside", (0, -D / 2 - 0.32, H - 1.0), (0.2, 0.1, 0.35), seg=6, rings=4)
    # open lid: hinged at back top edge (y=+D/2, z=H), swung open ~115deg
    hinge = Vector((0, D / 2, H))
    b.xf = Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(-115), 4, 'X')
    # local frame: lid extends toward -Y from hinge
    lid_pts = []
    for k in range(0, 9):
        a = math.pi * k / 8
        lid_pts.append((-D / 2 + (D / 2) * (1 - math.cos(a)) * 1.0 - D / 2 + D / 2, 0))
    # semicircular barrel profile in (y,z): center at (-D/2, 0.0), radius D/2, extruded along X
    prof = [(-D / 2 - (D / 2) * math.cos(math.pi * k / 10), (D / 2) * 0.75 * math.sin(math.pi * k / 10)) for k in range(0, 11)]
    prof = [(-D / 2 + (D / 2) * math.cos(math.pi - math.pi * k / 10), 0.0 + 1.35 * math.sin(math.pi * k / 10) + 0.0) for k in range(0, 11)]
    # build barrel via poly in YZ plane: poly uses (x,z)->, rotate so local x=Y
    for x in (0,):
        b.poly("Wood", [(y, z) for y, z in prof] + [(prof[0][0], -0.0)], W, rot=(0, 0, 90))
    b.box("WoodDark", (0, -D / 2, -0.15), (W, D, 0.3))
    for x in (-3.6, 3.6):
        b.poly("Gold", [(y, z + 0.0) for y, z in [(p[0], p[1] * 1.0) for p in prof]] + [(prof[0][0], 0.0)], 0.9, loc=(0, 0, 0.0), rot=(0, 0, 90)) if False else None
        for k in range(len(prof) - 1):
            pass
        b.box("Gold", (x, -D / 2, 1.2 * 0.0 + 0.1), (0.9, D + 0.3, 0.35)) if False else None
    b.xf = Matrix.Identity(4)
    # coins spilling out the front
    rnd = random.Random(4)
    for i in range(34):
        a = rnd.uniform(0, 1)
        x = rnd.uniform(-4.2, 4.2)
        y = -D / 2 - 0.3 - rnd.random() ** 1.4 * 4.2
        z = 0.12 + max(0, 0.9 - (-D / 2 - y) * 0.18) * rnd.random() if False else 0.1 + 0.9 * max(0.0, 1 - (abs(y) - D / 2) / 4.2) * rnd.random()
        b.cone("GoldB" if i % 2 else "Gold", (x, y, z), 0.55, 0.55, 0.14, rot=(rnd.uniform(-35, 35), rnd.uniform(-35, 35), 0), seg=10)
    for i in range(14):
        x = rnd.uniform(-3, 3)
        y = rnd.uniform(-1.5, 1.5)
        b.cone("GoldB" if i % 2 else "Gold", (x, y, H + 0.9 + rnd.uniform(0, 0.5) - 0.5 * abs(x) / 3), 0.55, 0.55, 0.14,
               rot=(rnd.uniform(-45, 45), rnd.uniform(-45, 45), 0), seg=10)
    b.sphere("Gem", (-1.2, -2.0, H + 0.7), 0.4, seg=6, rings=4)
    b.sphere("Gem", (2.5, -4.6, 0.35), 0.3, seg=6, rings=4)
    b.floor(0.0)
    return b.build()


def pineapple():
    mat("Pine", "#ffae1a", rough=0.7)
    mat("PineDark", "#e07a0c", rough=0.7)
    mat("Leaf", "#2fae3f", rough=0.7)
    mat("LeafDark", "#1f8a34", rough=0.7)
    mat("Wood", "#8a4f24", rough=0.8)
    mat("Gold", "#ffcc33", rough=0.3, metal=0.5)
    mat("Glass", "#7fd8ff", rough=0.15, emit="#40b8f0", emit_strength=0.4)
    b = B("Pineapple")
    prof = []
    for k in range(0, 11):
        a = math.pi * k / 10 - math.pi / 2  # -90..90
        prof.append((math.cos(a) ** 0.5 * 5.0 if k not in (0, 10) else 0.0, 4.9 + math.sin(a) * 4.9))
    prof[0] = (0.0, 0.0)
    prof[-1] = (0.0, 9.8)
    b.lathe("Pine", prof, seg=14, smooth=False)
    # diamond bumps
    rnd = random.Random(2)
    for zi, z in enumerate([1.8, 3.4, 5.0, 6.6, 8.1]):
        r = max(prof_r(prof, z), 0)
        n = 9 if zi < 4 else 6
        for i in range(n):
            a = 2 * math.pi * (i + (0.5 if zi % 2 else 0)) / n
            if math.sin(a) < -0.45 and abs(math.cos(a)) < 0.62 and z < 5.8:
                continue  # leave front clear for door/window
            p = Vector((math.cos(a) * r, math.sin(a) * r, z))
            b.sphere("PineDark", p * 1.0, (0.55, 0.55, 0.7), seg=5, rings=3, rot=(0, 0, math.degrees(a)))
    # leaves
    for i in range(9):
        a = 2 * math.pi * i / 9
        h = 3.4 + (i % 3) * 0.7
        tip = Vector((math.cos(a) * (1.9 + (i % 2) * 0.5), math.sin(a) * (1.9 + (i % 2) * 0.5), 9.4 + h))
        b.limb("Leaf" if i % 2 else "LeafDark", (math.cos(a) * 0.4, math.sin(a) * 0.4, 9.3), tip, 1.0, 0.0, seg=4)
    b.limb("Leaf", (0, 0, 9.3), (0, 0, 13.0), 0.7, 0.0, seg=4)
    # round-topped door + porthole window, placed on the front surface
    rd = prof_r(prof, 2.4)
    b.cone("Wood", (0, -rd + 0.35, 2.4), 1.3, 1.3, 1.1, rot=(90, 0, 0), seg=14, sc=(1.0, 1.5, 1))
    b.sphere("Gold", (0.75, -rd - 0.3, 2.2), 0.22, seg=6, rings=4)
    rw = prof_r(prof, 6.4)
    b.torus("Gold", 1.0, 0.24, loc=(0, -rw + 0.1, 6.4), rot=(90, 0, 0), seg=14, rseg=6)
    b.cone("Glass", (0, -rw + 0.15, 6.4), 1.0, 1.0, 0.5, rot=(90, 0, 0), seg=14)
    for sx in (1, -1):
        rs = prof_r(prof, 4.4)
        a = math.radians(55)
        p = (sx * rs * math.cos(a) * 0.98, -rs * math.sin(a) * 0.98, 4.4)
        b.torus("Gold", 0.55, 0.15, loc=p, rot=(90, 0, sx * (90 - 55)), seg=10, rseg=5)
        b.cone("Glass", p, 0.55, 0.55, 0.3, rot=(90, 0, sx * (90 - 55)), seg=10)
    return b.build()


def prof_r(prof, z):
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        if z0 <= z <= z1:
            return r0 + (r1 - r0) * (z - z0) / (z1 - z0)
    return 0.0


def helmet():
    mat("Brass", "#d9a13a", rough=0.3, metal=0.7)
    mat("BrassDark", "#a8721f", rough=0.35, metal=0.7)
    mat("Glass", "#8fe3ff", rough=0.1, emit="#50c0f0", emit_strength=0.4)
    mat("Rivet", "#f2c25a", rough=0.3, metal=0.6)
    mat("Hose", "#3b3b44", rough=0.7)
    b = B("Helmet")
    # corselet (shoulder collar)
    b.lathe("BrassDark", [(5.0, 0.0), (5.0, 0.6), (4.6, 1.4), (3.9, 2.2), (3.9, 2.8)], seg=18, smooth=False)
    b.torus("Brass", 4.0, 0.35, loc=(0, 0, 2.7), seg=18, rseg=6)
    for i in range(14):
        a = 2 * math.pi * i / 14
        b.sphere("Rivet", (math.cos(a) * 4.2, math.sin(a) * 4.2, 0.9), 0.28, seg=6, rings=4)
    # dome
    b.sphere("Brass", (0, 0, 6.5), (4.2, 4.2, 3.8), seg=18, rings=10, smooth=True)
    b.lathe("Brass", [(3.9, 2.8), (4.1, 3.5), (4.15, 4.4)], seg=18, caps=False, smooth=True)
    # front porthole
    b.torus("BrassDark", 2.0, 0.5, loc=(0, -4.05, 6.2), rot=(90, 0, 0), seg=16, rseg=6)
    b.cone("Glass", (0, -4.2, 6.2), 1.95, 1.95, 0.4, rot=(90, 0, 0), seg=16)
    for i in range(8):
        a = 2 * math.pi * i / 8
        b.sphere("Rivet", (math.cos(a) * 2.5, -4.05 - 0.45, 6.2 + math.sin(a) * 2.5), 0.22, seg=5, rings=3)
    # side portholes
    for sx in (1, -1):
        b.torus("BrassDark", 1.05, 0.33, loc=(sx * 4.05, -0.8, 6.3), rot=(90, 0, sx * 80), seg=12, rseg=5)
        b.cone("Glass", (sx * 4.15, -0.8, 6.3), 1.0, 1.0, 0.3, rot=(90, 0, sx * 80), seg=12)
    # top knob + valve
    b.cone("BrassDark", (0, 0, 10.4), 0.8, 0.5, 0.8, seg=10)
    b.sphere("Brass", (0, 0, 11.0), 0.6, seg=8, rings=5)
    b.cone("Brass", (3.9, 1.9, 4.2), 0.5, 0.5, 1.2, rot=(0, 70, 0), seg=8)
    b.limb("Hose", (3.7, 2.0, 3.7), (5.0, 2.4, 1.3), 0.3, 0.3, seg=6, smooth=True)
    b.ground()
    return b.build()


def ship():
    mat("Hull", "#8a5226", rough=0.85)
    mat("HullDark", "#5e3517", rough=0.9)
    mat("Deck", "#b97a3e", rough=0.85)
    mat("Sail", "#f2ead5", rough=0.9)
    mat("Gold", "#ffcc33", rough=0.3, metal=0.5)
    mat("Dark", "#1d1520", rough=0.9)
    mat("Red", "#c8353b", rough=0.7)
    mat("Seaweed", "#2fae3f", rough=0.8)
    b = B("Ship")
    # tilt whole wreck: roll about X and pitch about Y
    b.xf = Matrix.Rotation(math.radians(-14), 4, 'Y') @ Matrix.Rotation(math.radians(16), 4, 'X') @ Matrix.Translation((0, 0, 3.0))
    prof = [(0.0, -1.0)] + [(math.sin(math.pi / 2 * k / 6), -math.cos(math.pi / 2 * k / 6)) for k in range(1, 7)]
    prof = [(0.0, -1.0)] + [(math.sin(math.pi / 2 * k / 6), -math.cos(math.pi / 2 * k / 6)) for k in range(1, 7)]
    # hull: elongated half-ellipsoid, flatter bottom; open top then deck
    b.lathe("Hull", prof, seg=14, loc=(0, 0, 0), rot=(0, 0, 0), sc=(7.5, 3.0, 2.8), smooth=False, caps=False)
    b.lathe("Deck", [(0.0, -0.05), (1.0, -0.05)], seg=14, sc=(7.5, 3.0, 1), caps=False) if False else None
    b.cone("Deck", (0, 0, -0.05), 1.0, 1.0, 0.1, seg=14, sc=(7.4, 2.95, 1))
    b.torus("HullDark", 1.0, 0.04, loc=(0, 0, 0.05), seg=14, rseg=5, sc=(7.5, 3.0, 4.0))
    # raised stern castle + bow
    b.box("Hull", (-5.3, 0, 1.0), (3.2, 4.4, 2.0))
    b.box("Deck", (-5.3, 0, 2.05), (3.4, 4.6, 0.2))
    b.limb("HullDark", (6.2, 0, 0.6), (9.2, 0, 2.6), 0.3, 0.2, seg=6)  # bowsprit
    # side bands and portholes
    for sy in (1, -1):
        for x in (-2.5, -0.5, 1.5, 3.2):
            yy = sy * 2.95 * math.sqrt(max(0, 1 - (x / 7.5) ** 2 - 0.1)) * 0.98
            b.torus("Gold", 0.4, 0.1, loc=(x, yy, -0.2), rot=(90, 0, 0), seg=8, rseg=4)
            b.cone("Dark", (x, yy - sy * 0.02, -0.2), 0.4, 0.4, 0.1, rot=(90, 0, 0), seg=8)
    # broken mast
    b.cone("HullDark", (1.2, 0, 3.8), 0.4, 0.3, 7.6, seg=8, smooth=False)
    b.cone("HullDark", (1.2, 0, 7.9), 0.3, 0.12, 0.8, seg=5, rot=(0, 12, 0))
    b.cone("HullDark", (1.45, 0, 7.4), 0.2, 0.05, 0.9, seg=4, rot=(0, -20, 0))
    # yard arm with torn sail
    b.cone("HullDark", (1.2, 0, 6.6), 0.18, 0.18, 5.0, rot=(90, 0, 0), seg=6)
    b.poly("Sail", [(-1.7, 0.0), (1.7, 0.0), (1.9, -1.4), (1.0, -2.2), (0.6, -1.3), (-0.2, -2.8), (-0.8, -1.6), (-1.8, -2.0)], 0.1,
           loc=(1.2, 0, 6.5), rot=(0, 0, 90))
    # skull flag-ish red cloth on the broken mast
    b.poly("Red", [(0, 0), (1.4, -0.25), (0.9, -0.55), (1.2, -1.0), (0, -0.9)], 0.06, loc=(1.2, 0.0, 7.6), rot=(0, 0, 0))
    # fallen spar lying across the deck
    b.cone("HullDark", (-1.8, 0.3, 0.45), 0.25, 0.2, 4.5, rot=(0, 78, 18), seg=6)
    # ship wheel at stern
    b.torus("HullDark", 0.8, 0.1, loc=(-4.3, 0, 2.9), rot=(0, 90, 0), seg=12, rseg=4)
    b.cone("Gold", (-4.3, 0, 2.9), 0.15, 0.15, 0.3, rot=(0, 90, 0), seg=6)
    b.cone("HullDark", (-4.3, 0, 2.5), 0.12, 0.12, 0.8, seg=5)
    # rudder
    b.box("HullDark", (-7.7, 0, -0.6), (0.3, 0.3, 1.6), rot=(0, 15, 0))
    # barrels on deck
    for (x, y) in ((3.5, 1.0), (4.2, -0.3)):
        b.cone("Hull", (x, y, 0.55), 0.55, 0.55, 1.0, seg=8)
        b.torus("Gold", 0.57, 0.05, loc=(x, y, 0.35), seg=8, rseg=4)
    b.xf = Matrix.Identity(4)
    b.ground()
    return b.build()


if __name__ == "__main__":
    run_models({"castle": castle, "chest": chest, "pineapple": pineapple, "helmet": helmet, "ship": ship})
