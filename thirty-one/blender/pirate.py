"""Pirate Ship -> pirate.glb: the deck of a pirate ship at night. Plank deck, railings, a big
mast with sails and the Jolly Roger, rigging, cannons, lanterns, treasure chests, a ship's wheel,
the moonlit sea all around; a plank table on barrels, barrel seats, crates, grog tankards."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import *

L = layout()['pirate']
T, S, RM, ST = L['table'], L['seats'], L['room'], L['stools']


def mats():
    mat("Deck", "#8a5a34", rough=0.75)
    mat("Deck2", "#7a4e2c", rough=0.75)
    mat("Hull", "#4a2c1a", rough=0.7)
    mat("Rail", "#5a3620", rough=0.6)
    mat("Sea", "#173a63", rough=0.3, metal=0.2)
    mat("Sky", "#0d1838", rough=1.0, emit="#16255a", emit_strength=0.5)
    mat("Star", "#ffffff", rough=0.2, emit="#ffffff", emit_strength=3.0)
    mat("Moon", "#fff4c9", rough=0.2, emit="#fff0b5", emit_strength=2.5)
    mat("Sail", "#efe3c4", rough=0.9)
    mat("Rope", "#b08a5a", rough=0.9)
    mat("Flag", "#141418", rough=0.8)
    mat("Bone", "#f2efe6", rough=0.6)
    mat("Iron", "#2c2d33", rough=0.4, metal=0.6)
    mat("Brass", "#d4a446", rough=0.3, metal=0.85)
    mat("Lantern", "#ffcf6b", rough=0.3, emit="#ffb84a", emit_strength=3.5)
    mat("Wood", "#9a6a3c", rough=0.7)
    mat("WoodDark", "#5a3a22", rough=0.6)
    mat("TableTop", "#a0703f", rough=0.7)
    mat("Map", "#e8d5a0", rough=0.9)
    mat("Ink", "#5a3a22", rough=0.9)
    mat("Gold", "#f2c14e", rough=0.3, metal=0.8)
    mat("Gem", "#e0245e", rough=0.1, emit="#e0245e", emit_strength=0.4)
    mat("Barrel", "#8a5a30", rough=0.7)
    mat("Band", "#3a3a40", rough=0.4, metal=0.5)
    mat("Crate", "#b08850", rough=0.8)
    mat("Pewter", "#a7adb5", rough=0.35, metal=0.7)
    mat("Grog", "#5a3418", rough=0.4)
    mat("Foam", "#f6efe0", rough=0.8)
    mat("Bottle", "#2f6b3a", rough=0.15, alpha=0.85)
    mat("Coconut", "#6b4a2e", rough=0.8)
    mat("Red", "#c9383a", rough=0.6)
    mat("Parrot", "#3fbf5a", rough=0.6)
    mat("Yellow", "#f5c842", rough=0.6)
    mat("Black", "#1d1d22", rough=0.5)


def ship():
    b = B("pship")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    sky_dome(b, "Sky", r=40)
    rnd = random.Random(9)
    for _ in range(120):
        th, el = rnd.uniform(0, 6.28), rnd.uniform(0.15, 1.3)
        r = 37
        b.sphere("Star", (math.cos(th) * math.cos(el) * r, math.sin(th) * math.cos(el) * r, -2 + math.sin(el) * r * 0.7), rnd.uniform(0.06, 0.14), seg=6, rings=4)
    b.sphere("Moon", (-18, 26, 14), 2.2, seg=20, rings=12)
    b.box("Sea", (0, 0, -1.2), (90, 90, 0.05))
    # hull + deck (an elongated hull shape a bit bigger than the play area)
    ha, hb = x1 + 0.6, y1 + 0.5
    b.se_disc("Deck", ha, hb, 3, -0.02, seg=96)
    for k in range(int(2 * hb / 0.24)):
        y = -hb + k * 0.24
        b.box("Deck2", (0, y, -0.015), (2 * ha * (1 - abs(y / hb) ** 3) ** (1 / 3) * 0.98, 0.012, 0.012))
    b.se_sweep("Hull", ha, hb, 3, [(0.0, -1.2), (0.25, -0.6), (0.3, 0.0), (0.22, 0.95), (0.05, 0.95), (0.05, 0.0)], seg=96, smooth=False)
    b.se_sweep("Rail", ha + 0.14, hb + 0.14, 3, [(-0.08, 0.95), (0.08, 0.95), (0.08, 1.05), (-0.08, 1.05)], seg=96, smooth=False)
    for i in range(40):  # balusters
        t = 2 * math.pi * i / 40
        px, py = se_point(ha + 0.14, hb + 0.14, 3, t)
        b.limb("Rail", (px, py, 0.0), (px, py, 0.95), 0.03, 0.03, seg=6)
    # mast, sails, flag, rigging (north side, out of the podium's way)
    mx, my = 1.5, 4.7  # well behind the north seats (and their cameras)
    b.limb("Wood", (mx, my, 0), (mx, my, 9.5), 0.22, 0.14, seg=12, smooth=True)
    for (z, w, h) in ((3.2, 5.2, 2.6), (6.3, 4.0, 2.3)):
        b.limb("Wood", (mx - w / 2 - 0.2, my, z + h / 2 + 0.1), (mx + w / 2 + 0.2, my, z + h / 2 + 0.1), 0.07, 0.07, seg=8)
        b.shell("Sail", (mx, my - 0.05, z), (w / 2, 0.45, h / 2), planes=[((0, -1, 0), 0.0)], seg=20, rings=12)
    b.lathe("Wood", [(0.55, 8.6), (0.6, 9.0), (0.55, 9.05), (0.0, 9.05)], seg=16, loc=(mx, my, 0), closed=False)
    b.poly("Flag", [(0, 0), (1.2, -0.1), (1.1, -0.7), (0, -0.75)], 0.02, loc=(mx + 0.1, my, 10.2))
    b.limb("Wood", (mx, my, 9.5), (mx, my, 10.25), 0.04, 0.04, seg=6)
    b.sphere("Bone", (mx + 0.6, my - 0.02, 9.85), 0.16, seg=10, rings=8)
    for sx in (-1, 1):
        b.limb("Bone", (mx + 0.6 - 0.3, my - 0.02, 9.85 + sx * 0.25), (mx + 0.6 + 0.3, my - 0.02, 9.85 - sx * 0.25), 0.03, 0.03, seg=6)
    for (px, py) in ((-ha * 0.9, hb * 0.2), (ha * 0.9, hb * 0.2), (-3.5, hb * 0.95), (6.0, hb * 0.6)):
        b.limb("Rope", (px, py, 1.0), (mx, my, 8.5), 0.015, 0.015, seg=4)
    # cannons along the south rail (pointing out to sea)
    for x in (2.5, 4.5, 6.0):
        y = -hb * (1 - (abs(x) / ha) ** 3) ** (1 / 3) + 0.6
        b.rbox("WoodDark", (x, y, 0.15), (0.6, 0.7, 0.3), r=0.04)
        b.limb("Iron", (x, y + 0.2, 0.42), (x, y - 0.55, 0.5), 0.13, 0.1, seg=12, smooth=True)
        b.torus("Iron", 0.12, 0.03, loc=(x, y - 0.55, 0.5), rot=(90, 0, 0), seg=14, rseg=5)
    # ship's wheel (north-west) + treasure chests + a parrot on the rail
    wx, wy = -4.8, 3.2
    b.limb("WoodDark", (wx, wy, 0), (wx, wy, 1.0), 0.08, 0.08, seg=8)
    b.torus("Wood", 0.42, 0.04, loc=(wx, wy - 0.12, 1.1), rot=(90, 0, 0), seg=24, rseg=6)
    for k in range(8):
        a = k * math.pi / 4
        b.limb("Wood", (wx, wy - 0.12, 1.1), (wx + math.cos(a) * 0.6, wy - 0.12, 1.1 + math.sin(a) * 0.6), 0.025, 0.02, seg=6)
    for (cx, cy, rz) in ((5.6, -1.4, 20), (-6.2, 1.2, 80)):
        with at(b, Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.radians(rz), 4, 'Z')):
            b.rbox("WoodDark", (0, 0, 0.22), (0.8, 0.5, 0.44), r=0.03)
            b.shell("WoodDark", (0, 0, 0.44), (0.4, 0.25, 0.18), planes=[((0, 0, 1), 0.0)], seg=16, rings=8)
            for x in (-0.25, 0.25):
                b.rbox("Brass", (x, 0, 0.35), (0.05, 0.52, 0.5), r=0.01)
            for k in range(14):
                b.cone("Gold", (-0.25 + (k % 7) * 0.08, -0.1 + (k // 7) * 0.12, 0.6), 0.035, 0.035, 0.01, seg=10)
            b.sphere("Gem", (0.1, 0.05, 0.62), 0.04, seg=8, rings=6)
    px, py = 6.4, 2.0
    b.sphere("Parrot", (px, py, 1.2), (0.08, 0.07, 0.13), seg=10, rings=8)
    b.sphere("Parrot", (px, py - 0.02, 1.36), 0.065, seg=10, rings=8)
    b.cone("Yellow", (px, py - 0.09, 1.35), 0.025, 0.002, 0.06, rot=(100, 0, 0), seg=6)
    b.poly("Red", [(0, 0), (0.06, -0.25), (-0.06, -0.25)], 0.02, loc=(px, py + 0.04, 1.12))
    root = b.build()
    for i, (x, y) in enumerate(((-5.5, 0.0), (5.5, -0.5), (mx, my - 0.5), (-2.0, -4.6))):
        anchor(root, f"Light_lantern_{i}", (x, y, 2.0))
    anchor(root, "Light_moon_0", (-18, 26, 14))
    return root


def lanterns():
    b = B("plant")
    z = L['lamp']['z']
    b.limb("Rope", (-3.7, 0, 3.3), (3.7, 0, 3.3), 0.02, 0.02, seg=6)
    for k, x in enumerate((-1.2, 0.0, 1.2)):
        b.limb("Rope", (x, 0, 3.3), (x, 0, z + 0.3), 0.012, 0.012, seg=4)
        b.rbox("Iron", (x, 0, z + 0.25), (0.22, 0.22, 0.04), r=0.01)
        b.rbox("Lantern", (x, 0, z + 0.05), (0.18, 0.18, 0.32), r=0.03)
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.limb("Iron", (x + sx * 0.1, sy * 0.1, z - 0.12), (x + sx * 0.1, sy * 0.1, z + 0.24), 0.008, 0.008, seg=4)
        b.rbox("Iron", (x, 0, z - 0.13), (0.22, 0.22, 0.03), r=0.01)
    for sx in (-1, 1):  # posts at the table ends (clear of every seat) holding the rope line
        b.limb("WoodDark", (sx * 3.7, 0, 0), (sx * 3.7, 0, 3.4), 0.07, 0.06, seg=8)
    root = b.build()
    for i, x in enumerate((-1.2, 0.0, 1.2)):
        anchor(root, f"Light_lamp_{i}", (x, 0, z - 0.2))
    return root


def table():
    b = B("ptable")
    a, bb, n, top = T['a'], T['b'], T['n'], T['top']
    b.se_disc("TableTop", a, bb, n, top, seg=96)
    b.se_disc("TableTop", a, bb, n, top - 0.07, seg=96, up=False)
    b.se_sweep("TableTop", a, bb, n, [(-0.06, top - 0.07), (0.0, top - 0.07), (0.0, top), (-0.06, top)], seg=96, smooth=False)
    for k in range(int(2 * a / 0.26)):
        x = -a + (k + 0.5) * 0.26
        b.box("WoodDark", (x + 0.128, 0, top + 0.0005), (0.008, 2 * bb * (1 - abs(x / a) ** n) ** (1 / n) * 0.97, 0.002))
    b.se_sweep("Band", a + 0.004, bb + 0.004, n, [(0.0, top - 0.06), (0.008, top - 0.05), (0.008, top - 0.02), (0.0, top - 0.01)], seg=96, smooth=False)
    for x in (-1.0, 1.0):  # barrels as legs
        b.lathe("Barrel", [(0.3, 0.0), (0.36, (top - 0.07) / 2), (0.3, top - 0.07), (0.0, top - 0.07)], seg=20, loc=(x, 0, 0), smooth=True)
        for z in (0.08, (top - 0.07) / 2, top - 0.15):
            b.torus("Band", 0.31 + 0.05 * (1 - abs(z - (top - 0.07) / 2) / ((top - 0.07) / 2)), 0.014, loc=(x, 0, z), seg=20, rseg=5)
    # treasure map at one end, a candle in a bottle at the other
    b.rbox("Map", (1.25, 0.15, top + 0.003), (0.5, 0.36, 0.004), r=0.02, rot=(0, 0, 12))
    b.limb("Ink", (1.12, 0.05, top + 0.007), (1.32, 0.22, top + 0.007), 0.006, 0.006, seg=4)
    b.cone("Red", (1.36, 0.24, top + 0.008), 0.03, 0.03, 0.004, seg=4, rot=(0, 0, 45))
    b.lathe("Bottle", [(0.05, 0), (0.055, 0.14), (0.02, 0.2), (0.018, 0.26), (0.0, 0.26)], seg=14, loc=(-1.3, 0.0, top), smooth=True)
    b.lathe("Bone", [(0.016, 0.26), (0.016, 0.34), (0.0, 0.34)], seg=10, loc=(-1.3, 0, top))
    b.sphere("Lantern", (-1.3, 0, top + 0.36), 0.018, seg=8, rings=6)
    return b.build()


PIRATE = {"pirate_ship": ship, "pirate_lanterns": lanterns, "pirate_table": table}
PPROPS = {
    "pirate_chair_0": chair("Barrel", "Band", style='barrel'), "pirate_chair_1": chair("WoodDark", "Band", style='barrel'),
    "pirate_stool": stool("Crate", "WoodDark", top=ST['top'], style='crate'),
    "pirate_tankard": mug_drink("Pewter", "Foam"), "pirate_bottle": glass_drink("Bottle", "Grog", h=0.2, r=0.03),
    "pirate_coconut": glass_drink("Coconut", "Foam", h=0.1, r=0.045, garnish="Red"),
}

if __name__ == "__main__":
    run_place("pirate", PIRATE, PPROPS, mats)
