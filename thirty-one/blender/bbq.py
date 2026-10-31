"""Backyard BBQ -> bbq.glb: a picnic table on a deck at dusk under string lights. Grass, a wooden
fence, the back of the house with glowing windows, a smoking grill, a cooler, a kiddie pool, a
pink flamingo, trees, hay bales to sit on, folding lawn chairs and lemonade."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import *

L = layout()['bbq']
T, S, RM, ST = L['table'], L['seats'], L['room'], L['stools']


def mats():
    mat("Grass", "#5f9e48", rough=0.95)
    mat("Grass2", "#4f8a3c", rough=0.95)
    mat("Deck", "#b07a4a", rough=0.7)
    mat("Deck2", "#9c6a3e", rough=0.7)
    mat("Fence", "#c99a68", rough=0.8)
    mat("Sky", "#ff9e6b", rough=1.0, emit="#e9876b", emit_strength=0.9)
    mat("House", "#d9d0bf", rough=0.85)
    mat("Roof", "#6b4a3a", rough=0.8)
    mat("Window", "#ffd88a", rough=0.3, emit="#ffc96b", emit_strength=2.0)
    mat("Wood", "#a8743f", rough=0.7)
    mat("WoodDark", "#6e4524", rough=0.6)
    mat("TableTop", "#b88450", rough=0.65)
    mat("Gingham", "#3f7ad9", rough=0.9)
    mat("GinghamW", "#f3f6fb", rough=0.9)
    mat("Grill", "#25262b", rough=0.4, metal=0.4)
    mat("Ember", "#ff7a2a", rough=0.5, emit="#ff5a1a", emit_strength=3.0)
    mat("Smoke", "#d8d4cf", rough=1.0, alpha=0.45)
    mat("Chrome", "#cfd5dc", rough=0.2, metal=0.9)
    mat("Bulb", "#fff1c4", rough=0.3, emit="#ffd98a", emit_strength=5.0)
    mat("Wire", "#2a2a2e", rough=0.6)
    mat("Cooler", "#3a86ff", rough=0.4)
    mat("White", "#f7f4ec", rough=0.6)
    mat("Pool", "#56c9f0", rough=0.2, alpha=0.85)
    mat("PoolRing", "#ff7aa0", rough=0.4)
    mat("Flamingo", "#ff7eb6", rough=0.5)
    mat("Black", "#1d1d22", rough=0.5)
    mat("Trunk", "#6b4a2e", rough=0.8)
    mat("Leaf", "#3f8a3c", rough=0.8)
    mat("Leaf2", "#2f7034", rough=0.8)
    mat("Hay", "#e3c26a", rough=0.95)
    mat("Twine", "#9b6a3a", rough=0.9)
    mat("Red", "#e04848", rough=0.6)
    mat("Yellow", "#f5c842", rough=0.6)
    mat("Orange", "#f08a35", rough=0.6)
    mat("Green", "#3fae5c", rough=0.6)
    mat("Glass", "#d6eef7", rough=0.05, alpha=0.4)
    mat("Lemonade", "#fff07a", rough=0.3, alpha=0.85)
    mat("Melon", "#ff5a6a", rough=0.6)
    mat("Rind", "#3f9a4c", rough=0.6)
    mat("Sausage", "#b5532e", rough=0.5)
    mat("Pot", "#c9693c", rough=0.8)


def yard():
    b = B("byard")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    sky_dome(b, "Sky", r=38)
    b.box("Grass", (0, 0, -0.03), (60, 60, 0.04))
    rnd = random.Random(2)
    for _ in range(260):
        x, y = rnd.uniform(-14, 14), rnd.uniform(-12, 12)
        if abs(x) < 3.6 and abs(y) < 2.4:
            continue
        b.cone(rnd.choice(["Grass", "Grass2"]), (x, y, 0.04), 0.05, 0.0, 0.12, seg=3)
    # deck under the table
    floor_planks(b, RM, ["Deck", "Deck2"], w=0.22, x_range=(-4.2, 4.2), y_range=(-2.8, 2.8), z=0.01)
    b.rbox("WoodDark", (0, 0, -0.04), (8.5, 5.7, 0.08), r=0.02)
    # fence around the yard
    for (cx, cy, ln, rz) in ((0, y1 + 1.2, 2 * x1 + 2.4, 0), (0, y0 - 1.2, 2 * x1 + 2.4, 0), (x0 - 1.2, 0, 2 * y1 + 2.4, 90), (x1 + 1.2, 0, 2 * y1 + 2.4, 90)):
        with at(b, Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.radians(rz), 4, 'Z')):
            for k in range(int(ln / 0.16)):
                u = -ln / 2 + k * 0.16
                b.rbox("Fence", (u, 0, 0.75), (0.13, 0.03, 1.5), r=0.01, seg=1)
                b.cone("Fence", (u, 0, 1.53), 0.065, 0.0, 0.06, seg=4, rot=(0, 0, 45))
            for z in (0.4, 1.15):
                b.box("WoodDark", (0, 0.03, z), (ln, 0.03, 0.08))
    # back of the house (north, behind the fence line)
    hy = y1 + 1.3
    b.box("House", (0, hy + 1.5, 2.2), (16, 3.0, 4.4))
    b.cone("Roof", (0, hy + 1.5, 5.0), 9.5, 0.1, 1.6, seg=4, rot=(0, 0, 45), sc=(1.2, 0.36, 1))
    for x in (-5, -2, 2, 5):
        b.rbox("WoodDark", (x, hy - 0.02, 2.4), (1.2, 0.06, 1.1), r=0.03)
        b.box("Window", (x, hy - 0.05, 2.4), (1.0, 0.02, 0.9))
    b.rbox("WoodDark", (0, hy - 0.02, 1.1), (1.1, 0.08, 2.2), r=0.03)
    b.box("Window", (0, hy - 0.06, 1.6), (0.6, 0.02, 0.6))
    # trees beyond the fence
    for (x, y, h) in ((-9.5, 3.0, 4.5), (-10, -4.0, 5.0), (9.5, 4.5, 4.2), (10, -2.5, 5.2), (-6, -9, 4.8), (5, -9.5, 4.4)):
        b.limb("Trunk", (x, y, 0), (x, y, h * 0.45), 0.18, 0.13, seg=8)
        for k in range(4):
            b.sphere(rnd.choice(["Leaf", "Leaf2"]), (x + rnd.uniform(-0.6, 0.6), y + rnd.uniform(-0.6, 0.6), h * 0.55 + k * 0.45), rnd.uniform(0.9, 1.3), seg=12, rings=8)
    # string lights between four poles around the deck
    poles = [(-4.4, 2.9), (4.4, 2.9), (4.4, -2.9), (-4.4, -2.9)]
    for (x, y) in poles:
        b.limb("WoodDark", (x, y, 0), (x, y, 3.1), 0.05, 0.045, seg=8)
    string_lights(b, [(x, y, 3.0) for (x, y) in poles + [poles[0]]], "Bulb", "Wire", sag=0.45, per_m=2.0, r=0.035)
    string_lights(b, [(poles[0][0], poles[0][1], 3.0), (poles[2][0], poles[2][1], 3.0)], "Bulb", "Wire", sag=0.6, per_m=2.0, r=0.035)
    root = b.build()
    anchor(root, "Light_house_0", (0, hy - 1.0, 2.2))
    for i, (x, y) in enumerate(poles):
        anchor(root, f"Light_string_{i}", (x * 0.8, y * 0.8, 2.6))
    anchor(root, "Light_sun_0", (-12, -14, 3.0))
    return root


def stuff():
    b = B("bstuff")
    # kettle grill + smoke + sausages (east)
    gx, gy = 5.6, 1.6
    b.shell("Grill", (gx, gy, 0.85), (0.35, 0.35, 0.3), planes=[((0, 0, -1), 0.0)], seg=20, rings=10)
    b.ellipse_disc("Grill", 0.35, 0.35, 0.85, seg=20, loc=(gx, gy, 0))
    for k in range(3):
        a = k * 2.1
        b.limb("Grill", (gx + math.cos(a) * 0.25, gy + math.sin(a) * 0.25, 0.65), (gx + math.cos(a) * 0.38, gy + math.sin(a) * 0.38, 0.0), 0.02, 0.02, seg=6)
    for k in range(5):
        b.limb("Chrome", (gx - 0.3, gy - 0.2 + k * 0.1, 0.87), (gx + 0.3, gy - 0.2 + k * 0.1, 0.87), 0.004, 0.004, seg=4)
    for k in range(4):
        b.limb("Sausage", (gx - 0.15, gy - 0.12 + k * 0.08, 0.9), (gx + 0.15, gy - 0.12 + k * 0.08, 0.9), 0.025, 0.025, seg=8, smooth=True)
    b.sphere("Ember", (gx, gy, 0.82), (0.28, 0.28, 0.03), seg=14, rings=6)
    for k in range(5):
        b.sphere("Smoke", (gx + 0.05 * k, gy + 0.03 * k, 1.15 + k * 0.3), 0.12 + k * 0.06, seg=10, rings=8)
    # cooler
    b.rbox("Cooler", (5.0, -0.6, 0.22), (0.7, 0.45, 0.44), r=0.06)
    b.rbox("White", (5.0, -0.6, 0.46), (0.74, 0.49, 0.08), r=0.04)
    # kiddie pool + flamingo (south-east)
    b.torus("PoolRing", 1.0, 0.16, loc=(4.8, -3.8, 0.16), seg=32, rseg=10)
    b.ellipse_disc("Pool", 0.95, 0.95, 0.22, seg=32, loc=(4.8, -3.8, 0))
    fx, fy = 6.2, -2.4
    b.sphere("Flamingo", (fx, fy, 0.75), (0.16, 0.09, 0.11), seg=12, rings=8)
    b.limb("Flamingo", (fx + 0.12, fy, 0.8), (fx + 0.16, fy, 1.1), 0.025, 0.02, seg=8, smooth=True)
    b.sphere("Flamingo", (fx + 0.18, fy, 1.13), 0.05, seg=10, rings=6)
    b.cone("Black", (fx + 0.25, fy, 1.11), 0.02, 0.003, 0.07, rot=(0, 110, 0), seg=6)
    for sx in (-1, 1):
        b.limb("Black", (fx, fy + sx * 0.03, 0.68), (fx, fy + sx * 0.03, 0.0), 0.006, 0.006, seg=4)
    plant(b, -6.2, 4.4, seed=3)
    root = b.build()
    anchor(root, "Light_grill_0", (gx, gy, 1.2))
    return root


def table():
    b = B("btable")
    a, bb, n, top = T['a'], T['b'], T['n'], T['top']
    # plank top with a blue gingham runner down the middle
    with at(b, Matrix.Identity(4)):
        b.se_disc("TableTop", a, bb, n, top - 0.004, seg=96)
        b.se_sweep("TableTop", a, bb, n, [(-0.1, top - 0.004), (0.0, top - 0.004), (0.0, top - 0.07), (-0.1, top - 0.07)], seg=96, smooth=False)
        for k in range(int(bb * 2 / 0.18)):
            y = -bb + (k + 0.5) * 0.18
            b.box("WoodDark", (0, y + 0.088, top - 0.002), (2 * a - 0.2, 0.006, 0.004))
    c = 0.12
    for i in range(int(2 * (a - 0.4) / c)):
        for j in range(int(0.84 / c)):
            x, y = -a + 0.4 + i * c, -0.42 + j * c
            m = "Gingham" if (i + j) % 2 == 0 else "GinghamW"
            vs = [b.bm.verts.new(Vector(v)) for v in ((x, y, top + 0.001), (x + c, y, top + 0.001), (x + c, y + c, top + 0.001), (x, y + c, top + 0.001))]
            b._tag([b.bm.faces.new(vs)], m, False)
    for sx in (-1, 1):  # A-frame legs
        for sy in (-1, 1):
            b.limb("Wood", (sx * (a - 0.35), sy * 0.25, top - 0.07), (sx * (a - 0.35), sy * (bb - 0.05), 0.0), 0.045, 0.045, seg=8)
    # watermelon slices + ketchup/mustard at the ends
    for sx in (-1, 1):
        x = sx * 1.3
        b.shell("Melon", (x, 0, top + 0.002), (0.12, 0.05, 0.1), planes=[((0, 0, 1), 0.0)], seg=16, rings=8)
        b.shell("Rind", (x, 0.004, top + 0.002), (0.13, 0.05, 0.11), planes=[((0, 0, 1), 0.0), ((0, 1, 0), 0.1)], seg=16, rings=8)
        b.lathe("Red" if sx < 0 else "Yellow", [(0.03, 0), (0.032, 0.14), (0.012, 0.18), (0.0, 0.19)], seg=12, loc=(x + sx * 0.25, 0.1, top), smooth=True)
    return b.build()


BBQ = {"bbq_yard": yard, "bbq_stuff": stuff, "bbq_table": table}
BPROPS = {
    "bbq_chair_0": chair("Chrome", "Red", style='lawn'), "bbq_chair_1": chair("Chrome", "Green", style='lawn'),
    "bbq_chair_2": chair("Chrome", "Orange", style='lawn'), "bbq_chair_3": chair("Chrome", "Cooler", style='lawn'),
    "bbq_stool": stool("Hay", "Twine", top=ST['top'], style='bale'),
    "bbq_lemonade": glass_drink("Glass", "Lemonade", garnish="Yellow"), "bbq_soda": can_drink("Red", "White"),
    "bbq_rootbeer": can_drink("WoodDark", "Orange"),
}

if __name__ == "__main__":
    run_place("bbq", BBQ, BPROPS, mats)
