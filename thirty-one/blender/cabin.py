"""Cozy Cabin -> cabin.glb: a log cabin on a snowy night. Log walls, a big stone fireplace with a
crackling fire, snowy windows, a moose head, bookshelf, plaid couch and rug, skis by the door,
a rustic log table, log chairs with plaid cushions, stools by the window, hot cocoa."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import *

L = layout()['cabin']
T, S, RM, ST = L['table'], L['seats'], L['room'], L['stools']
H = RM['height']


def mats():
    mat("Floor", "#9a6a3c", rough=0.7)
    mat("Floor2", "#8a5c32", rough=0.7)
    mat("Log", "#a0703f", rough=0.8)
    mat("Log2", "#8e6236", rough=0.8)
    mat("LogEnd", "#d9b07a", rough=0.8)
    mat("Ceiling", "#7a5230", rough=0.8)
    mat("Stone", "#8e8a84", rough=0.9)
    mat("Stone2", "#6f6b66", rough=0.9)
    mat("Fire", "#ff8a2a", rough=0.5, emit="#ff6a1a", emit_strength=4.0)
    mat("Fire2", "#ffd24a", rough=0.5, emit="#ffc22a", emit_strength=5.0)
    mat("Ember", "#c9381a", rough=0.6, emit="#a02a10", emit_strength=1.5)
    mat("Night", "#1b2a55", rough=0.2, emit="#22356a", emit_strength=0.8)
    mat("Snow", "#f6f9ff", rough=0.8, emit="#c8d8f0", emit_strength=0.3)
    mat("Plaid", "#b8332e", rough=0.9)
    mat("PlaidDark", "#2a3a2a", rough=0.9)
    mat("Leather", "#6b3a22", rough=0.6)
    mat("Antler", "#e8dcc0", rough=0.6)
    mat("Fur", "#6a4528", rough=0.95)
    mat("Book1", "#8a2a2a", rough=0.8)
    mat("Book2", "#2a4a8a", rough=0.8)
    mat("Book3", "#2a6a3a", rough=0.8)
    mat("Book4", "#c9a03a", rough=0.8)
    mat("Ski", "#e04848", rough=0.4)
    mat("Iron", "#2c2d33", rough=0.4, metal=0.6)
    mat("Lantern", "#ffcf6b", rough=0.3, emit="#ffb84a", emit_strength=3.0)
    mat("TableTop", "#b5824c", rough=0.7)
    mat("Wood", "#9a6a3c", rough=0.7)
    mat("WoodDark", "#5a3a22", rough=0.6)
    mat("Mug", "#f2efe6", rough=0.4)
    mat("Mug2", "#2f5a8a", rough=0.4)
    mat("Cocoa", "#5a3018", rough=0.4)
    mat("Marsh", "#fffaf2", rough=0.8)
    mat("Cider", "#d98a2a", rough=0.3, alpha=0.9)
    mat("Glass", "#d6eef7", rough=0.05, alpha=0.4)
    mat("Leaf", "#2f6b3a", rough=0.8)
    mat("Leaf2", "#24552e", rough=0.8)
    mat("Pot", "#7a4a2a", rough=0.8)
    mat("Red", "#c9383a", rough=0.6)
    mat("Gold", "#e7b53a", rough=0.3, metal=0.8)


def cabin():
    b = B("cshell")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    floor_planks(b, RM, ["Floor", "Floor2"], w=0.3, seed=7)
    # log walls: stacked horizontal logs with rounded ends at the corners
    for w in ('N', 'S', 'W', 'E'):
        ln = (x1 - x0) if w in 'NS' else (y1 - y0)
        with at(b, wall_frame(RM, w)):
            for k in range(int(H / 0.26)):
                z = 0.13 + k * 0.26
                b.limb("Log" if k % 2 else "Log2", (-ln / 2 - 0.15, 0.05, z), (ln / 2 + 0.15, 0.05, z), 0.15, 0.15, seg=10, smooth=True)
    for (cx, cy) in ((x0, y0), (x0, y1), (x1, y0), (x1, y1)):
        for k in range(int(H / 0.26)):
            b.cone("LogEnd", (cx, cy, 0.13 + k * 0.26), 0.15, 0.15, 0.32, rot=(0, 90 if k % 2 else 0, 90 if not k % 2 else 0), seg=10)
    ceiling(b, RM, "Ceiling", beam="Log2", beams=(-3.0, 0.0, 3.0))
    # snowy windows (south wall) and snow falling outside
    rnd = random.Random(3)
    for u in (-3.0, 0.0, 3.0):
        with at(b, wall_frame(RM, 'S', u)):
            b.rbox("WoodDark", (0, -0.1, 1.8), (1.3, 0.14, 1.1), r=0.03)
            b.box("Night", (0, -0.12, 1.8), (1.1, 0.04, 0.9))
            b.box("WoodDark", (0, -0.17, 1.8), (0.05, 0.04, 0.9))
            b.box("WoodDark", (0, -0.17, 1.8), (1.1, 0.04, 0.05))
            b.rbox("Snow", (0, -0.18, 1.33), (1.2, 0.12, 0.06), r=0.03)
            for _ in range(14):
                b.sphere("Snow", (rnd.uniform(-0.5, 0.5), -0.14, 1.8 + rnd.uniform(-0.4, 0.4)), rnd.uniform(0.008, 0.016), seg=5, rings=3)
    # moose head (west wall) and crossed skis (east wall by the door)
    with at(b, wall_frame(RM, 'W', -0.6)):
        b.cone("WoodDark", (0, -0.14, 2.2), 0.3, 0.3, 0.06, rot=(90, 0, 0), seg=6)
        b.sphere("Fur", (0, -0.35, 2.15), (0.2, 0.25, 0.22), seg=14, rings=10)
        b.sphere("Fur", (0, -0.58, 2.05), (0.13, 0.2, 0.12), seg=12, rings=8)
        for sx in (-1, 1):
            b.sphere("Black" if False else "WoodDark", (sx * 0.1, -0.5, 2.24), 0.025, seg=8, rings=5)
            chainp = [(sx * 0.15, -0.3, 2.3), (sx * 0.45, -0.3, 2.5), (sx * 0.6, -0.3, 2.75)]
            for i in range(2):
                b.limb("Antler", chainp[i], chainp[i + 1], 0.04, 0.03, seg=6)
            b.blade("Antler", (sx * 0.45, -0.3, 2.5), (sx * 0.7, -0.3, 2.55), 0.08, 0.02, ref=(0, 1, 0))
    with at(b, wall_frame(RM, 'E', 3.4)):
        b.rbox("WoodDark", (0.8, -0.04, 1.1), (1.0, 0.08, 2.2), r=0.03)
        for sx in (-1, 1):
            b.rbox("Ski", (-0.4 + sx * 0.08, -0.08, 1.0), (0.08, 0.02, 1.8), r=0.03, rot=(0, sx * 8, 0))
    # bookshelf (east wall)
    with at(b, wall_frame(RM, 'E', 0.6)):
        b.rbox("WoodDark", (0, -0.2, 1.1), (1.4, 0.4, 2.2), r=0.02)
        for k, z in enumerate((0.3, 0.8, 1.3, 1.8)):
            u = -0.6
            while u < 0.6:
                w = rnd.uniform(0.04, 0.08)
                hgt = rnd.uniform(0.25, 0.38)
                b.box(rnd.choice(["Book1", "Book2", "Book3", "Book4"]), (u + w / 2, -0.3, z + hgt / 2), (w - 0.005, 0.25, hgt))
                u += w
    root = b.build()
    for i, u in enumerate((-3.0, 3.0)):
        anchor(root, f"Light_window_{i}", (u, y0 + 0.8, 1.8))
    return root


def hearth():
    b = B("chearth")
    y1 = RM['maxY']
    cx = 0.0
    rnd = random.Random(11)
    # stone fireplace (north wall) with a chimney up to the ceiling
    for k in range(70):
        x = cx + rnd.uniform(-1.3, 1.3)
        z = rnd.uniform(0.1, H - 0.1)
        if abs(x - cx) < 0.7 and z < 1.2:
            continue
        w = 0.55 if z < 1.6 else 0.4
        if abs(x - cx) > (1.3 if z < 1.6 else 0.8):
            continue
        b.sphere(rnd.choice(["Stone", "Stone2"]), (x, y1 - 0.35, z), (rnd.uniform(0.14, 0.22), 0.16, rnd.uniform(0.1, 0.16)), seg=8, rings=6)
    b.rbox("Stone2", (cx, y1 - 0.35, 0.8), (2.7, 0.7, 1.6), r=0.06)
    b.rbox("Stone", (cx, y1 - 0.35, H / 2 + 0.8), (1.6, 0.6, H - 1.6), r=0.06)
    b.rbox("Black" if False else "Iron", (cx, y1 - 0.62, 0.6), (1.3, 0.2, 1.0), r=0.12)
    b.rbox("WoodDark", (cx, y1 - 0.72, 1.62), (2.9, 0.4, 0.1), r=0.02)  # mantel
    for k, x in enumerate((-0.25, 0.0, 0.25)):
        b.limb("Log", (cx - 0.35, y1 - 0.72 + k * 0.05, 0.22 + (k % 2) * 0.1), (cx + 0.35, y1 - 0.72 - k * 0.05, 0.22 + (k % 2) * 0.1), 0.07, 0.07, seg=8)
    for k in range(7):  # flames
        x = cx + rnd.uniform(-0.3, 0.3)
        h = rnd.uniform(0.25, 0.5)
        b.cone("Fire" if k % 2 else "Fire2", (x, y1 - 0.74, 0.32 + h / 2), rnd.uniform(0.08, 0.12), 0.0, h, seg=8)
    b.sphere("Ember", (cx, y1 - 0.74, 0.2), (0.4, 0.15, 0.05), seg=12, rings=6)
    # on the mantel: lanterns, a clock, a little pine
    for x in (-1.1, 1.1):
        b.rbox("Iron", (cx + x, y1 - 0.72, 1.82), (0.16, 0.16, 0.3), r=0.02)
        b.rbox("Lantern", (cx + x, y1 - 0.72, 1.82), (0.12, 0.12, 0.2), r=0.02)
    b.cone("Leaf", (cx + 0.6, y1 - 0.72, 1.85), 0.12, 0.0, 0.35, seg=8)
    # plaid couch + rug in front of the fire (left and right of the hearth)
    for sx in (-1, 1):
        x = cx + sx * 3.4
        b.rbox("Plaid", (x, y1 - 0.9, 0.25), (1.9, 0.85, 0.42), r=0.12)
        b.rbox("Plaid", (x, y1 - 0.55, 0.62), (1.9, 0.24, 0.6), r=0.12)
        for k in range(6):
            b.box("PlaidDark", (x - 0.8 + k * 0.32, y1 - 0.9, 0.465), (0.04, 0.86, 0.01))
    b.ellipse_disc("Plaid", 1.6, 0.9, 0.006, seg=40, loc=(cx, y1 - 2.0, 0))
    b.ellipse_disc("PlaidDark", 1.3, 0.7, 0.008, seg=40, loc=(cx, y1 - 2.0, 0))
    plant(b, RM['minX'] + 0.5, RM['maxY'] - 0.5, seed=9)
    root = b.build()
    anchor(root, "Light_fire_0", (cx, y1 - 1.2, 0.6))
    return root


def table():
    b = B("ctable")
    a, bb, n, top = T['a'], T['b'], T['n'], T['top']
    b.se_disc("TableTop", a, bb, n, top, seg=96)
    b.se_disc("TableTop", a, bb, n, top - 0.09, seg=96, up=False)
    b.se_sweep("LogEnd", a, bb, n, [(-0.04, top - 0.09), (0.0, top - 0.06), (0.0, top - 0.02), (-0.04, top)], seg=96, smooth=True)
    for k in range(5):  # live-edge plank lines
        y = -bb + (k + 1) * 2 * bb / 6
        b.box("WoodDark", (0, y, top + 0.0005), (2 * a - 0.3, 0.008, 0.002))
    for sx in (-1, 1):  # log legs in X pairs
        for sy in (-1, 1):
            b.limb("Log", (sx * (a - 0.35), sy * 0.1, top - 0.09), (sx * (a - 0.25), sy * (bb - 0.12), 0.0), 0.07, 0.07, seg=10, smooth=True)
    # a candle in a lantern and a little stack of firewood
    b.rbox("Iron", (1.3, 0.0, top + 0.015), (0.17, 0.17, 0.03), r=0.01)
    b.rbox("Iron", (1.3, 0.0, top + 0.245), (0.17, 0.17, 0.03), r=0.01)
    b.cone("Iron", (1.3, 0.0, top + 0.29), 0.09, 0.02, 0.06, seg=4)
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box("Iron", (1.3 + sx * 0.075, sy * 0.075, top + 0.13), (0.015, 0.015, 0.22))
    b.rbox("Lantern", (1.3, 0.0, top + 0.13), (0.11, 0.11, 0.18), r=0.02)
    for k in range(3):
        b.limb("Log2", (-1.45, -0.1 + k * 0.09, top + 0.04 + (k % 2) * 0.06), (-1.15, -0.1 + k * 0.09, top + 0.04 + (k % 2) * 0.06), 0.04, 0.04, seg=8)
    return b.build()


def lamp():
    b = B("clamp")
    z = L['lamp']['z']
    # antler chandelier
    b.limb("Iron", (0, 0, z + 0.3), (0, 0, H), 0.015, 0.015, seg=6)
    b.torus("Antler", 0.55, 0.05, loc=(0, 0, z + 0.25), seg=24, rseg=6)
    for k in range(6):
        a = k * math.pi / 3
        p = (math.cos(a) * 0.55, math.sin(a) * 0.55, z + 0.25)
        b.limb("Antler", p, (p[0] * 1.3, p[1] * 1.3, z + 0.55), 0.03, 0.015, seg=6)
        b.lathe("Mug", [(0.035, 0), (0.035, 0.12), (0.0, 0.12)], seg=10, loc=(p[0], p[1], z + 0.28))
        b.sphere("Lantern", (p[0], p[1], z + 0.43), 0.035, seg=8, rings=6)
    root = b.build()
    for i, x in enumerate((-0.5, 0.0, 0.5)):
        anchor(root, f"Light_lamp_{i}", (x, 0, z + 0.2))
    return root


CABIN = {"cabin_shell": cabin, "cabin_hearth": hearth, "cabin_table": table, "cabin_lamp": lamp}
CPROPS = {
    "cabin_chair_0": chair("Log", "Plaid", style='log'), "cabin_chair_1": chair("Log2", "PlaidDark", style='log'),
    "cabin_stool": stool("Log", "WoodDark", top=ST['top'], style='crate'),
    "cabin_cocoa": mug_drink("Mug", "Cocoa", topping="Marsh"), "cabin_cocoa2": mug_drink("Mug2", "Cocoa", topping="Marsh"),
    "cabin_cider": glass_drink("Glass", "Cider", garnish="Red"),
}

if __name__ == "__main__":
    run_place("cabin", CABIN, CPROPS, mats)
