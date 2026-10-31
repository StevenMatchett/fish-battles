"""The kitchen location -> kitchen.glb: a sunny family kitchen with a long farmhouse dinner table
(gingham tablecloth), a counter with sink/window/stove, a retro fridge, an island with stools,
a hutch, a sleeping cat... plus the location's props (mismatched chairs, stools, drinks).

Blender frame: Z-up, table centered at the origin with its long axis along X (same room size as
the bar so the podium / dressing spots carry over). Numbers shared with the client are in
shared/layout.json ("kitchen"). Empties Light_<kind>_<n> mark lights for the client.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

L = layout()['kitchen']
T, S, RM, CT, IS = L['table'], L['seats'], L['room'], L['counter'], L['island']
H = RM['height']


def mats():
    mat("TileA", "#efe6d2", rough=0.6)
    mat("TileB", "#a9c49f", rough=0.6)
    mat("KWall", "#f4dba0", rough=0.9)
    mat("Wainscot", "#f6f1e6", rough=0.7)
    mat("KTrim", "#ffffff", rough=0.5)
    mat("KCeiling", "#fbf6ea", rough=0.9)
    mat("Beam", "#c9a06c", rough=0.7)
    mat("Cabinet", "#9fd3c5", rough=0.55)
    mat("Cabinet2", "#f2c9a0", rough=0.55)
    mat("Butcher", "#c8925a", rough=0.6)
    mat("Knob", "#d4a446", rough=0.3, metal=0.85)
    mat("Steel", "#c3c9cf", rough=0.25, metal=0.85)
    mat("DarkSteel", "#4a4f57", rough=0.4, metal=0.6)
    mat("Burner", "#25262b", rough=0.6)
    mat("Subway", "#fbfaf5", rough=0.25)
    mat("Grout", "#d9d6cd", rough=0.8)
    mat("Sky", "#a9dcff", rough=0.3, emit="#b8e4ff", emit_strength=1.2)
    mat("Cloud", "#ffffff", rough=0.5, emit="#ffffff", emit_strength=0.8)
    mat("Curtain", "#e85d5d", rough=0.85)
    mat("CurtainW", "#fff5ee", rough=0.85)
    mat("Fridge", "#f4ecd8", rough=0.35)
    mat("Chrome", "#d9dee3", rough=0.15, metal=0.95)
    mat("Wood", "#a8743f", rough=0.6)
    mat("WoodDark", "#6e4524", rough=0.6)
    mat("TableTop", "#b88450", rough=0.55)
    mat("ClothRed", "#d9433f", rough=0.9)
    mat("ClothPink", "#f0a19a", rough=0.9)
    mat("ClothWhite", "#fbf5ee", rough=0.9)
    mat("Plate", "#fbfbf6", rough=0.3)
    mat("PlateRim", "#3f72c8", rough=0.4)
    mat("RugA", "#c9583f", rough=0.95)
    mat("RugB", "#e8c27a", rough=0.95)
    mat("RugC", "#6f9c7a", rough=0.95)
    mat("Leaf", "#4f9a4c", rough=0.7)
    mat("Leaf2", "#3a7d3e", rough=0.7)
    mat("Pot", "#c9693c", rough=0.8)
    mat("RedPot", "#d8443a", rough=0.4)
    mat("Lampshade", "#e8504a", rough=0.4)
    mat("LampIn", "#fff4d8", rough=0.4, emit="#ffe6b0", emit_strength=3.0)
    mat("Bulb", "#fff6dc", rough=0.3, emit="#ffe9b8", emit_strength=5.0)
    mat("Cord", "#2a2a2e", rough=0.6)
    mat("Ginger", "#e8913c", rough=0.8)
    mat("GingerLight", "#fbe3c4", rough=0.8)
    mat("Black", "#1d1d22", rough=0.5)
    mat("White", "#f7f4ec", rough=0.6)
    mat("Pink", "#f4a3b4", rough=0.6)
    mat("Red", "#d63a3a", rough=0.6)
    mat("Yellow", "#f5c842", rough=0.6)
    mat("Blue", "#4a7fd6", rough=0.6)
    mat("Green", "#4fae5c", rough=0.6)
    mat("Glass", "#d6eef7", rough=0.05, alpha=0.4)
    mat("Milk", "#fbfbf7", rough=0.4)
    mat("Juice", "#ffa62b", rough=0.3, alpha=0.9)
    mat("Coffee", "#4a2c1a", rough=0.3)
    mat("Mug1", "#e8504a", rough=0.4)
    mat("Bread", "#d9a35a", rough=0.8)
    mat("Basket", "#a7773f", rough=0.9)
    mat("Paper", "#fbf8ef", rough=0.9)
    mat("Petal", "#ff8fb1", rough=0.6)
    mat("Petal2", "#ffd65a", rough=0.6)


# ------------------------------------------------------------------ room shell
def shell():
    b = B("kshell")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    t = 0.6
    nx, ny = int((x1 - x0) / t), int((y1 - y0) / t)
    for i in range(nx):
        for j in range(ny):
            b.box("TileA" if (i + j) % 2 == 0 else "TileB", (x0 + (i + 0.5) * t, y0 + (j + 0.5) * t, -0.01), (t, t, 0.02))
    walls = [((x0 + x1) / 2, y1, 0), ((x0 + x1) / 2, y0, 0), (x0, (y0 + y1) / 2, 90), (x1, (y0 + y1) / 2, 90)]
    for (cx, cy, rz) in walls:
        horiz = rz == 0
        length = (x1 - x0) if horiz else (y1 - y0)
        inward = (0, -1 if cy > 0 else 1) if horiz else (-1 if cx > 0 else 1, 0)

        def P(u, d, z):
            return (cx + (u if horiz else 0) + inward[0] * d, cy + (0 if horiz else u) + inward[1] * d, z)
        size = lambda l, d, hh: (l, d, hh) if horiz else (d, l, hh)
        b.box("KWall", P(0, -0.05, H / 2), size(length, 0.1, H))
        b.box("Wainscot", P(0, 0.015, 0.5), size(length, 0.03, 1.0))
        for k in range(int(length / 0.12)):  # beadboard grooves
            u = -length / 2 + (k + 0.5) * 0.12
            b.box("Grout", P(u, 0.031, 0.5), size(0.008, 0.004, 0.94))
        b.rbox("KTrim", P(0, 0.04, 1.02), size(length, 0.05, 0.05), r=0.012)
        b.rbox("KTrim", P(0, 0.03, 0.05), size(length, 0.04, 0.1), r=0.01)
        b.rbox("KTrim", P(0, 0.05, H - 0.07), size(length, 0.08, 0.12), r=0.02)
    b.box("KCeiling", ((x0 + x1) / 2, (y0 + y1) / 2, H + 0.02), (x1 - x0, y1 - y0, 0.04))
    for yb in (-3.6, -1.2, 1.2, 3.6):
        b.rbox("Beam", (0, yb, H - 0.08), (x1 - x0, 0.18, 0.16), r=0.02)
    return b.build()


def window(b, cx, cz, w, h, wall_y, facing=-1):
    """A sunny window in a north/south wall (facing = direction into the room along y)."""
    y = wall_y + facing * 0.03
    b.rbox("KTrim", (cx, y, cz), (w + 0.14, 0.08, h + 0.14), r=0.02)
    b.box("Sky", (cx, y + facing * 0.01, cz), (w, 0.04, h))
    rnd = random.Random(int(cx * 10))
    for _ in range(3):
        b.sphere("Cloud", (cx + rnd.uniform(-w * 0.35, w * 0.35), y + facing * 0.035, cz + rnd.uniform(0, h * 0.35)), (rnd.uniform(0.08, 0.16), 0.01, rnd.uniform(0.04, 0.07)), seg=10, rings=6)
    b.box("KTrim", (cx, y + facing * 0.04, cz), (0.035, 0.03, h))
    b.box("KTrim", (cx, y + facing * 0.04, cz), (w, 0.03, 0.035))
    b.rbox("KTrim", (cx, y + facing * 0.09, cz - h / 2 - 0.05), (w + 0.24, 0.16, 0.04), r=0.015)
    # gingham-ish cafe curtains
    for sx in (-1, 1):
        for k in range(5):
            m = "Curtain" if k % 2 == 0 else "CurtainW"
            b.rbox(m, (cx + sx * (w / 2 + 0.02 - k * 0.05), y + facing * 0.08, cz + h * 0.08), (0.05, 0.02, h * 0.95), r=0.008)
    b.limb("Wood", (cx - w / 2 - 0.2, y + facing * 0.1, cz + h / 2 + 0.06), (cx + w / 2 + 0.2, y + facing * 0.1, cz + h / 2 + 0.06), 0.015, 0.015, seg=8)


# ------------------------------------------------------------------ counter / stove / sink
def counter():
    b = B("kcounter")
    y, x0, x1, top, d = CT['y'], CT['x0'], CT['x1'], CT['top'], CT['depth']
    cx = (x0 + x1) / 2
    ln = x1 - x0
    wall = RM['maxY']
    b.rbox("Cabinet", (cx, y, (top - 0.1) / 2 + 0.08), (ln, d, top - 0.1 - 0.08), r=0.02)
    b.box("WoodDark", (cx, y + 0.03, 0.04), (ln, d - 0.08, 0.08))
    n = int(ln / 0.6)
    sink_x, stove_x = -1.2, 1.6
    for k in range(n):
        u = x0 + (k + 0.5) * (ln / n)
        if abs(u - stove_x) < 0.4:
            continue
        b.rbox("Cabinet", (u, y - d / 2 - 0.01, 0.48), (ln / n - 0.05, 0.02, 0.66), r=0.015)
        b.sphere("Knob", (u + (ln / n) * 0.3, y - d / 2 - 0.035, 0.7), 0.018, seg=8, rings=5)
    b.rbox("Butcher", (cx, y - 0.02, top - 0.025), (ln + 0.04, d + 0.06, 0.05), r=0.01)
    # sink
    b.box("Steel", (sink_x, y - 0.03, top - 0.055), (0.7, 0.42, 0.012))
    b.box("DarkSteel", (sink_x, y - 0.03, top - 0.12), (0.62, 0.36, 0.01))
    chain = [(sink_x, y + 0.2, top), (sink_x, y + 0.2, top + 0.3), (sink_x, y + 0.08, top + 0.36), (sink_x, y - 0.02, top + 0.3)]
    for i in range(3):
        b.limb("Chrome", chain[i], chain[i + 1], 0.016, 0.016, seg=8, smooth=True)
    # stove
    b.rbox("White", (stove_x, y, (top - 0.02) / 2), (0.76, d, top - 0.02), r=0.02)
    b.rbox("Black", (stove_x, y - d / 2 - 0.005, 0.42), (0.6, 0.02, 0.38), r=0.03)
    b.rbox("Glass", (stove_x, y - d / 2 - 0.012, 0.45), (0.42, 0.01, 0.2), r=0.02)
    b.limb("Chrome", (stove_x - 0.25, y - d / 2 - 0.05, 0.66), (stove_x + 0.25, y - d / 2 - 0.05, 0.66), 0.012, 0.012, seg=8)
    for k in range(4):
        b.cone("Black", (stove_x - 0.27 + k * 0.18, y - d / 2 - 0.03, top - 0.1), 0.025, 0.025, 0.03, rot=(90, 0, 0), seg=12)
    b.box("Black", (stove_x, y, top + 0.005), (0.74, d - 0.04, 0.01))
    for (bx, by_) in ((-0.17, -0.12), (0.17, -0.12), (-0.17, 0.14), (0.17, 0.14)):
        b.torus("Burner", 0.08, 0.012, loc=(stove_x + bx, y + by_, top + 0.016), seg=16, rseg=5)
    # a red pot simmering + a kettle
    b.lathe("RedPot", [(0.13, 0), (0.135, 0.17), (0.0, 0.17)], seg=20, loc=(stove_x - 0.17, y - 0.12, top + 0.02))
    b.lathe("RedPot", [(0.0, 0.17), (0.14, 0.17), (0.12, 0.2), (0.02, 0.21), (0.03, 0.24), (0.0, 0.24)], seg=20, loc=(stove_x - 0.17, y - 0.12, top + 0.02), smooth=True)
    for sx in (-1, 1):
        b.rbox("RedPot", (stove_x - 0.17 + sx * 0.16, y - 0.12, top + 0.15), (0.05, 0.03, 0.025), r=0.01)
    b.lathe("Chrome", [(0.09, 0), (0.1, 0.06), (0.08, 0.14), (0.03, 0.17), (0.0, 0.18)], seg=18, loc=(stove_x + 0.17, y + 0.14, top + 0.02), smooth=True)
    b.limb("Chrome", (stove_x + 0.24, y + 0.14, top + 0.1), (stove_x + 0.32, y + 0.08, top + 0.18), 0.015, 0.008, seg=6)
    # range hood
    b.rbox("Steel", (stove_x, y + 0.08, top + 0.92), (0.82, 0.5, 0.08), r=0.02)
    b.rbox("Steel", (stove_x, y + 0.2, top + 1.35), (0.26, 0.24, 0.8), r=0.02)
    # backsplash subway tiles
    for row in range(8):
        z = top + 0.04 + row * 0.08
        off = 0.0 if row % 2 == 0 else 0.075
        u = x0 + off
        while u < x1 - 0.01:
            w = min(0.15, x1 - u)
            if abs(u + w / 2 - stove_x) > 0.45 or row > 7:
                b.rbox("Subway", (u + w / 2, wall - 0.02, z), (w - 0.008, 0.012, 0.072), r=0.004, seg=1)
            u += 0.15
    b.box("Grout", (cx, wall - 0.012, top + 0.36), (ln, 0.006, 0.66))
    # window over the sink, upper cabinets either side
    window(b, sink_x, top + 0.95, 1.1, 0.8, wall, facing=-1)
    for (ux0, ux1) in ((x0, sink_x - 0.8), (sink_x + 0.8, stove_x - 0.5), (stove_x + 0.5, x1)):
        if ux1 - ux0 < 0.3:
            continue
        ucx = (ux0 + ux1) / 2
        b.rbox("Cabinet", (ucx, wall - 0.19, 2.0), (ux1 - ux0, 0.36, 0.72), r=0.02)
        k = max(1, int((ux1 - ux0) / 0.5))
        for j in range(k):
            u = ux0 + (j + 0.5) * (ux1 - ux0) / k
            b.rbox("Cabinet", (u, wall - 0.375, 2.0), ((ux1 - ux0) / k - 0.05, 0.02, 0.64), r=0.015)
            b.sphere("Knob", (u, wall - 0.395, 1.72), 0.016, seg=8, rings=5)
    # herbs on the sill, a radio, a fruit bowl, a cookie jar
    for k, xx in enumerate((sink_x - 0.35, sink_x, sink_x + 0.35)):
        b.lathe("Pot", [(0.06, 0), (0.075, 0.1), (0.0, 0.1)], seg=12, loc=(xx, wall - 0.12, top + 0.46))
        for j in range(6):
            a = j * 1.05 + k
            b.blade("Leaf", (xx, wall - 0.12, top + 0.55), (xx + math.cos(a) * 0.08, wall - 0.12 + math.sin(a) * 0.05, top + 0.68), 0.025, 0.006)
    rx = x0 + 0.6
    b.rbox("Red", (rx, y - 0.05, top + 0.14), (0.42, 0.18, 0.26), r=0.06)
    b.rbox("Cabinet2", (rx - 0.06, y - 0.141, top + 0.14), (0.22, 0.01, 0.16), r=0.03)
    b.cone("Knob", (rx + 0.13, y - 0.15, top + 0.16), 0.03, 0.03, 0.02, rot=(90, 0, 0), seg=14)
    b.limb("Chrome", (rx + 0.12, y + 0.03, top + 0.26), (rx + 0.22, y + 0.03, top + 0.5), 0.004, 0.003, seg=4)
    root = b.build()
    anchor(root, "Light_window_0", (sink_x, wall - 0.8, top + 0.95))
    return root


def fridge():
    b = B("kfridge")
    fx, fy = CT['x1'] + 0.75, CT['y'] - 0.02
    b.rbox("Fridge", (fx, fy, 0.95), (0.9, 0.72, 1.86), r=0.14, seg=4)
    b.box("Grout", (fx, fy - 0.365, 1.25), (0.82, 0.01, 0.012))
    for (z0, z1) in ((1.35, 1.75), (0.45, 1.05)):
        b.limb("Chrome", (fx - 0.36, fy - 0.4, z0), (fx - 0.36, fy - 0.4, z1), 0.018, 0.018, seg=8, smooth=True)
        b.limb("Chrome", (fx - 0.36, fy - 0.365, z0), (fx - 0.36, fy - 0.4, z0), 0.012, 0.012, seg=6)
        b.limb("Chrome", (fx - 0.36, fy - 0.365, z1), (fx - 0.36, fy - 0.4, z1), 0.012, 0.012, seg=6)
    rnd = random.Random(5)
    for m in ("Red", "Yellow", "Blue", "Green", "Pink", "Red", "Blue"):
        b.rbox(m, (fx + rnd.uniform(-0.25, 0.3), fy - 0.37, rnd.uniform(0.6, 1.7)), (0.05, 0.015, 0.05), r=0.012)
    # a kid's drawing held by magnets: sun, house, stick figure
    px, pz = fx + 0.08, 1.5
    b.box("Paper", (px, fy - 0.366, pz), (0.26, 0.005, 0.2))
    b.cone("Yellow", (px + 0.08, fy - 0.37, pz + 0.05), 0.03, 0.03, 0.004, rot=(90, 0, 0), seg=12)
    b.poly("Red", [(-0.06, -0.06), (0.04, -0.06), (0.04, 0.0), (-0.01, 0.04), (-0.06, 0.0)], 0.004, loc=(px - 0.04, fy - 0.37, pz - 0.02))
    b.rbox("Blue", (px, fy - 0.37, pz + 0.105), (0.04, 0.015, 0.04), r=0.01)
    return b.build()


def island():
    b = B("kisland")
    x, y0, y1, top = IS['x'], IS['y0'], IS['y1'], IS['top']
    cy = (y0 + y1) / 2
    ln = y1 - y0
    b.rbox("Cabinet2", (x, cy, (top - 0.05) / 2), (0.8, ln, top - 0.05), r=0.03)
    for k in range(int(ln / 0.55)):
        v = y0 + (k + 0.5) * ln / int(ln / 0.55)
        b.rbox("Cabinet2", (x + 0.41, v, 0.48), (0.02, ln / int(ln / 0.55) - 0.05, 0.6), r=0.012)
    b.rbox("Butcher", (x - 0.06, cy, top - 0.02), (1.0, ln + 0.1, 0.05), r=0.015)
    # fruit bowl + cookie jar + cake stand
    b.lathe("PlateRim", [(0.0, 0.0), (0.06, 0.0), (0.16, 0.08), (0.15, 0.085), (0.05, 0.01), (0.0, 0.01)], seg=18, loc=(x, cy - 0.6, top), smooth=True)
    for k, (m, dx, dy, r) in enumerate((("Red", 0.0, 0.0, 0.05), ("Green", 0.06, 0.03, 0.045), ("Yellow", -0.05, 0.04, 0.045), ("Red", 0.02, -0.06, 0.045))):
        b.sphere(m, (x + dx, cy - 0.6 + dy, top + 0.08 + (0.03 if k == 0 else 0)), r, seg=10, rings=8)
    b.lathe("Glass", [(0.08, 0), (0.1, 0.18), (0.07, 0.2), (0.0, 0.2)], seg=16, loc=(x, cy + 0.5, top), smooth=True)
    b.lathe("Bread", [(0.0, 0.02), (0.08, 0.02), (0.08, 0.12), (0.0, 0.12)], seg=16, loc=(x, cy + 0.5, top))
    b.lathe("Plate", [(0.0, 0.0), (0.03, 0.0), (0.02, 0.1), (0.16, 0.11), (0.16, 0.12), (0.0, 0.12)], seg=20, loc=(x, cy + 0.05, top))
    b.lathe("Pink", [(0.0, 0.12), (0.12, 0.12), (0.12, 0.22), (0.0, 0.23)], seg=20, loc=(x, cy + 0.05, top), smooth=True)
    b.sphere("Red", (x, cy + 0.05, top + 0.25), 0.02, seg=8, rings=6)
    return b.build()


def hutch():
    b = B("khutch")
    x = RM['minX'] + 0.3
    y = 2.8
    b.rbox("Cabinet", (x, y, 0.45), (0.5, 1.4, 0.9), r=0.03)
    b.rbox("Butcher", (x + 0.02, y, 0.92), (0.56, 1.46, 0.04), r=0.01)
    b.rbox("Cabinet", (x - 0.08, y, 1.7), (0.3, 1.4, 1.5), r=0.03)
    for sz in (1.25, 1.65, 2.05):
        b.rbox("Wood", (x + 0.02, y, sz), (0.28, 1.3, 0.025), r=0.006)
        for k in range(5):
            yy = y - 0.5 + k * 0.25
            b.cone("Plate", (x + 0.05, yy, sz + 0.13), 0.11, 0.11, 0.015, rot=(0, 75, 0), seg=20)
            b.torus("PlateRim", 0.1, 0.006, loc=(x + 0.058, yy, sz + 0.13), rot=(0, 75, 0), seg=20, rseg=4)
    for k in range(2):
        yy = y - 0.35 + k * 0.7
        b.rbox("Cabinet", (x + 0.26, yy, 0.45), (0.02, 0.62, 0.7), r=0.012)
        b.sphere("Knob", (x + 0.285, yy + (0.2 if k == 0 else -0.2), 0.55), 0.018, seg=8, rings=5)
    return b.build()


def decor():
    b = B("kdecor")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    # south windows onto a sunny day
    for u in (-3.2, 0.0, 3.2):
        window(b, u, 1.75, 1.3, 1.0, y0, facing=1)
    # wall clock (west wall)
    cx, cy, cz = x0 + 0.06, -0.4, 2.25
    b.cone("Red", (cx, cy, cz), 0.26, 0.26, 0.05, rot=(0, 90, 0), seg=28)
    b.cone("White", (cx + 0.03, cy, cz), 0.22, 0.22, 0.02, rot=(0, 90, 0), seg=28)
    for k in range(12):
        a = 2 * math.pi * k / 12
        b.sphere("Black", (cx + 0.045, cy + math.cos(a) * 0.18, cz + math.sin(a) * 0.18), 0.012, seg=6, rings=4)
    b.rbox("Black", (cx + 0.05, cy, cz + 0.06), (0.006, 0.014, 0.13), r=0.003)
    b.rbox("Black", (cx + 0.052, cy + 0.06, cz - 0.03), (0.006, 0.12, 0.012), r=0.003, rot=(30, 0, 0))
    # HOME SWEET HOME sign (west wall)
    b.rbox("Wood", (x0 + 0.04, -2.6, 2.0), (0.04, 1.2, 0.36), r=0.03)
    b.xf = Matrix.Translation((x0 + 0.07, -2.6, 2.0)) @ Matrix.Rotation(math.radians(90), 4, 'Z')
    text_mesh(b, "White", "HOME SWEET HOME", (0, 0, 0), 0.13, rot=(90, 0, 0), extrude=0.008)
    b.xf = Matrix.Identity(4)
    # back door (west wall, south end)
    b.rbox("WoodDark", (x0 + 0.04, -4.3, 1.1), (0.08, 1.0, 2.2), r=0.03)
    b.rbox("Sky", (x0 + 0.09, -4.3, 1.55), (0.02, 0.6, 0.6), r=0.02)
    b.sphere("Knob", (x0 + 0.12, -3.95, 1.05), 0.035, seg=10, rings=6)
    # calendar by the fridge (east wall)
    b.rbox("Paper", (x1 - 0.04, 3.2, 1.6), (0.02, 0.4, 0.55), r=0.01)
    b.rbox("Red", (x1 - 0.05, 3.2, 1.8), (0.02, 0.4, 0.14), r=0.01)
    for r_ in range(4):
        for c in range(5):
            b.box("Grout", (x1 - 0.052, 3.04 + c * 0.08, 1.66 - r_ * 0.08), (0.004, 0.06, 0.06))
    # a big potted plant in the south-east corner
    px, py = x1 - 0.6, y0 + 0.6
    b.lathe("Pot", [(0.2, 0.0), (0.27, 0.5), (0.29, 0.53), (0.0, 0.53)], seg=18, loc=(px, py, 0), smooth=True)
    rnd = random.Random(4)
    for _ in range(11):
        a, el, ln = rnd.uniform(0, 6.28), rnd.uniform(0.4, 1.2), rnd.uniform(0.5, 0.85)
        b.blade(rnd.choice(["Leaf", "Leaf2"]), (px, py, 0.5), (px + math.cos(a) * math.cos(el) * ln, py + math.sin(a) * math.cos(el) * ln, 0.5 + math.sin(el) * ln), 0.08, 0.012)
    # braided rug under the table
    for k, m in enumerate(("RugA", "RugB", "RugC", "RugB", "RugA", "RugC")):
        aa, bb = T['a'] + 1.25 - k * 0.11, T['b'] + 1.2 - k * 0.11
        b.se_sweep(m, aa, bb, 6, [(0.055, 0.004), (0.0, 0.012), (-0.055, 0.004)], seg=96)
    b.se_disc("RugC", T['a'] + 1.25 - 6 * 0.11 + 0.05, T['b'] + 1.2 - 6 * 0.11 + 0.05, 6, 0.006, seg=96)
    root = b.build()
    anchor(root, "Light_window_1", (0, y0 + 0.9, 1.75))
    anchor(root, "Light_sun_0", (2.5, y0 - 3.0, 4.5))
    return root


def cat():
    """A ginger cat napping on the counter by the window."""
    b = B("kcat")
    x, y, z = CT['x0'] + 1.5, CT['y'] - 0.05, CT['top']
    b.sphere("Ginger", (x, y, z + 0.1), (0.2, 0.12, 0.1), seg=16, rings=10)
    b.sphere("GingerLight", (x - 0.02, y - 0.06, z + 0.07), (0.14, 0.07, 0.06), seg=12, rings=8)
    b.sphere("Ginger", (x + 0.2, y - 0.02, z + 0.12), (0.09, 0.085, 0.08), seg=14, rings=10)
    for s in (1, -1):
        b.cone("Ginger", (x + 0.22, y - 0.02 + s * 0.05, z + 0.2), 0.03, 0.002, 0.06, rot=(s * -18, 0, 0), seg=4)
        b.limb("Black", (x + 0.27, y - 0.06 + s * 0.025, z + 0.13), (x + 0.285, y - 0.065 + s * 0.035, z + 0.13), 0.004, 0.004, seg=4)  # closed eyes
    b.sphere("Pink", (x + 0.29, y - 0.03, z + 0.105), 0.01, seg=6, rings=4)
    tail = [(x - 0.18, y, z + 0.06), (x - 0.12, y - 0.14, z + 0.04), (x + 0.05, y - 0.16, z + 0.04), (x + 0.16, y - 0.12, z + 0.04)]
    for i in range(3):
        b.limb("Ginger", tail[i], tail[i + 1], 0.03, 0.026, seg=8, smooth=True)
    for i in range(4):  # stripes
        b.torus("WoodDark", 0.105 - abs(i - 1.5) * 0.015, 0.01, loc=(x - 0.1 + i * 0.06, y, z + 0.11), rot=(0, 90, 0), sc=(1, 1.15, 0.9), seg=14, rseg=4)
    return b.build()


# ------------------------------------------------------------------ dinner table
def table():
    b = B("ktable")
    a, bb, n, top = T['a'], T['b'], T['n'], T['top']
    # wooden top, apron and turned legs
    b.se_disc("TableTop", a, bb, n, top - 0.05, seg=128, up=False)
    b.se_sweep("TableTop", a - 0.08, bb - 0.08, n, [(0.0, top - 0.17), (0.04, top - 0.17), (0.04, top - 0.06), (0.0, top - 0.06)], seg=96, smooth=False)
    for sx in (-1, 1):
        for sy in (-1, 1):
            p = (sx * (a - 0.2), sy * (bb - 0.16), 0)
            b.lathe("Wood", [(0.04, 0.0), (0.05, 0.05), (0.035, 0.1), (0.05, 0.25), (0.03, 0.4), (0.045, 0.5), (0.04, top - 0.17), (0.0, top - 0.17)], seg=14, loc=p, smooth=True)
    # gingham tablecloth: red / pink / white checks, then a drape all round
    c = 0.13
    nx, ny = int(a * 2 / c) + 2, int(bb * 2 / c) + 2
    for i in range(nx):
        for j in range(ny):
            x = -a + i * c
            y = -bb + j * c
            cx_, cy_ = x + c / 2, y + c / 2
            if not se_inside(a, bb, n, cx_, cy_):
                continue
            m = "ClothRed" if (i % 2 and j % 2) else "ClothPink" if (i % 2 or j % 2) else "ClothWhite"
            vs = [b.bm.verts.new(Vector(v)) for v in ((x, y, top), (x + c, y, top), (x + c, y + c, top), (x, y + c, top))]
            b._tag([b.bm.faces.new(vs)], m, False)
    b.se_disc("ClothWhite", a, bb, n, top - 0.003, seg=128)
    # drape hangs straight down like fabric (a thin band, slightly flared at the hem)
    b.se_sweep("ClothRed", a, bb, n, [(-0.006, top + 0.0012), (0.008, top - 0.002), (0.014, top - 0.02), (0.022, top - 0.17), (0.012, top - 0.172), (0.004, top - 0.02)], seg=128, smooth=False)
    # table decor at the ends of the middle (the deck and discard sit in the centre)
    vx = 1.3
    b.lathe("Glass", [(0.04, 0.0), (0.06, 0.08), (0.035, 0.2), (0.03, 0.22), (0.0, 0.22)], seg=14, loc=(vx, 0, top), smooth=True)
    for k in range(7):
        ang = k * 0.9
        tip = (vx + math.cos(ang) * 0.08, math.sin(ang) * 0.08, top + 0.36 + (k % 3) * 0.03)
        b.limb("Leaf2", (vx, 0, top + 0.18), tip, 0.004, 0.004, seg=4)
        m = "Petal" if k % 2 else "Petal2"
        for j in range(5):
            aj = j * 1.26
            b.sphere(m, (tip[0] + math.cos(aj) * 0.022, tip[1] + math.sin(aj) * 0.022, tip[2]), 0.018, seg=6, rings=4)
        b.sphere("Yellow", tip, 0.012, seg=6, rings=4)
    bx = -1.3
    b.lathe("Basket", [(0.0, 0.0), (0.12, 0.0), (0.17, 0.09), (0.165, 0.1), (0.11, 0.01), (0.0, 0.01)], seg=20, loc=(bx, 0, top), smooth=True, sc=(1.25, 0.9, 1))
    for k in range(4):
        b.sphere("Bread", (bx - 0.1 + k * 0.07, (k % 2) * 0.04 - 0.02, top + 0.08), (0.06, 0.045, 0.04), rot=(0, 0, k * 30), seg=10, rings=6)
    for k, m in enumerate(("White", "Black")):  # salt & pepper
        b.lathe(m, [(0.022, 0), (0.025, 0.07), (0.015, 0.09), (0.0, 0.095)], seg=12, loc=(bx + 0.28, -0.04 + k * 0.08, top), smooth=True)
    return b.build()


def lamps():
    b = B("klamps")
    z = L['lamp']['z']
    xs = (-1.35, 0.0, 1.35)
    for x in xs:
        b.limb("Cord", (x, 0, z + 0.18), (x, 0, H), 0.008, 0.008, seg=6)
        b.lathe("Lampshade", [(0.03, z + 0.2), (0.06, z + 0.17), (0.22, z + 0.02), (0.26, z - 0.06), (0.255, z - 0.065)], seg=24, smooth=True, loc=(x, 0, 0))
        b.lathe("LampIn", [(0.25, z - 0.063), (0.2, z + 0.0), (0.05, z + 0.15), (0.02, z + 0.16)], seg=24, smooth=True, loc=(x, 0, 0))
        b.sphere("Bulb", (x, 0, z - 0.02), 0.055, seg=12, rings=8)
        b.cone("Cord", (x, 0, H - 0.02), 0.05, 0.05, 0.04, seg=12)
    root = b.build()
    for i, x in enumerate(xs):
        anchor(root, f"Light_lamp_{i}", (x, 0, z - 0.08))
    return root


KITCHEN = {"kitchen_shell": shell, "kitchen_table": table, "kitchen_lamps": lamps, "kitchen_counter": counter,
           "kitchen_fridge": fridge, "kitchen_island": island, "kitchen_hutch": hutch, "kitchen_decor": decor, "kitchen_cat": cat}


# ------------------------------------------------------------------ props (placed by the client)
def _chair(paint):
    def build():
        b = B("kchair")
        sh = S['seatHeight']
        b.rbox(paint, (0, 0.02, sh - 0.035), (0.46, 0.44, 0.045), r=0.02)
        b.rbox("ClothRed", (0, 0.02, sh - 0.002), (0.4, 0.38, 0.035), r=0.016)  # gingham-red cushion
        for sx in (1, -1):
            for sy in (1, -1):
                b.limb(paint, (sx * 0.19, 0.02 + sy * 0.18, sh - 0.05), (sx * 0.2, 0.02 + sy * 0.19, 0.0), 0.022, 0.018, seg=8, smooth=True)
            b.limb(paint, (sx * 0.19, 0.22, sh - 0.04), (sx * 0.18, 0.26, sh + 0.55), 0.02, 0.018, seg=8, smooth=True)
        for k in range(3):  # ladder back slats
            b.rbox(paint, (0, 0.245 + k * 0.006, sh + 0.2 + k * 0.13), (0.36, 0.025, 0.06), r=0.012, rot=(-6, 0, 0))
        b.sphere(paint, (0.18, 0.26, sh + 0.57), 0.025, seg=8, rings=5)
        b.sphere(paint, (-0.18, 0.26, sh + 0.57), 0.025, seg=8, rings=5)
        return b.build()
    return build


def stool():
    b = B("kstool")
    b.cone("Wood", (0, 0, 0.78), 0.19, 0.19, 0.04, seg=24, smooth=False)
    b.cone("Cabinet", (0, 0, 0.805), 0.17, 0.17, 0.012, seg=24, smooth=False)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        b.limb("Wood", (math.cos(a) * 0.12, math.sin(a) * 0.12, 0.76), (math.cos(a) * 0.19, math.sin(a) * 0.19, 0.0), 0.02, 0.018, seg=8, smooth=True)
    b.torus("Wood", 0.15, 0.012, loc=(0, 0, 0.3), seg=20, rseg=5)
    return b.build()


def milk():
    b = B("milk")
    b.lathe("Glass", [(0.035, 0), (0.04, 0.14), (0.036, 0.14), (0.031, 0.006)], seg=16, closed=True)
    b.lathe("Milk", [(0.0, 0.006), (0.032, 0.006), (0.036, 0.12), (0.0, 0.12)], seg=16)
    return b.build()


def juice():
    b = B("juice")
    b.lathe("Glass", [(0.033, 0), (0.042, 0.13), (0.038, 0.13), (0.029, 0.006)], seg=16, closed=True)
    b.lathe("Juice", [(0.0, 0.006), (0.03, 0.006), (0.038, 0.11), (0.0, 0.11)], seg=16)
    b.cone("Yellow", (0.03, 0, 0.13), 0.03, 0.03, 0.006, rot=(0, 70, 0), seg=14)
    return b.build()


def coffee():
    b = B("coffee")
    b.lathe("Mug1", [(0.042, 0), (0.044, 0.1), (0.04, 0.1), (0.038, 0.008)], seg=18, closed=True)
    b.lathe("Mug1", [(0.0, 0.0), (0.042, 0.0), (0.042, 0.008), (0.0, 0.008)], seg=18)
    b.lathe("Coffee", [(0.0, 0.085), (0.039, 0.085), (0.0, 0.086)], seg=18)
    b.torus("Mug1", 0.028, 0.008, loc=(0.055, 0, 0.05), rot=(90, 0, 0), seg=14, rseg=6)
    return b.build()


KPROPS = {"kitchen_chair_0": _chair("Red"), "kitchen_chair_1": _chair("Cabinet"), "kitchen_chair_2": _chair("Yellow"),
          "kitchen_chair_3": _chair("Blue"), "kitchen_stool": stool, "milk": milk, "juice": juice, "coffee": coffee}

if __name__ == "__main__":
    run_group("kitchen", {k: (lambda f=f: (mats(), f())[1]) for k, f in {**KITCHEN, **KPROPS}.items()})
