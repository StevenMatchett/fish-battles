"""Game Night Lounge -> lounge.glb: the neutral room everyone starts in before the vote. A round
blue-felt table under a big drum lamp, posters of every location on the walls (vote hints), a
snack counter with a popcorn machine, string lights, a couch, bean bags and arcade cabinets."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import *

L = layout()['lounge']
T, S, RM = L['table'], L['seats'], L['room']
H = RM['height']


def mats():
    mat("Carpet", "#5b4a7d", rough=0.95)
    mat("CarpetDot", "#e7b84f", rough=0.9)
    mat("WallLow", "#2f6f73", rough=0.8)
    mat("WallUp", "#f2e3c4", rough=0.9)
    mat("Trim", "#e9dcc0", rough=0.6)
    mat("Ceiling", "#f6efe2", rough=0.9)
    mat("Wood", "#9a6a3c", rough=0.6)
    mat("WoodDark", "#5a3a22", rough=0.6)
    mat("Felt", "#2f6fb0", rough=0.95)
    mat("Rail", "#3a2418", rough=0.45)
    mat("Gold", "#e7b53a", rough=0.3, metal=0.8)
    mat("Chrome", "#cfd5dc", rough=0.2, metal=0.9)
    mat("Shade", "#f4d36b", rough=0.5)
    mat("ShadeIn", "#fff3d0", rough=0.4, emit="#ffe2a0", emit_strength=3.0)
    mat("Bulb", "#fff6dc", rough=0.3, emit="#ffe9b8", emit_strength=4.0)
    mat("Wire", "#2a2a2e", rough=0.6)
    mat("Neon", "#ff5fa8", rough=0.3, emit="#ff4d9a", emit_strength=3.0)
    mat("Neon2", "#5fe8ff", rough=0.3, emit="#3fd8ff", emit_strength=3.0)
    mat("NeonBack", "#1b1622", rough=0.8)
    mat("Couch", "#d95f4f", rough=0.85)
    mat("Cushion", "#f2b84b", rough=0.85)
    mat("Bean1", "#4fb37a", rough=0.85)
    mat("Bean2", "#f28c38", rough=0.85)
    mat("Arcade", "#2b2b6b", rough=0.5)
    mat("Screen", "#7fe0ff", rough=0.3, emit="#6fd0ff", emit_strength=1.5)
    mat("Counter", "#e85d75", rough=0.5)
    mat("CounterTop", "#f6efe2", rough=0.4)
    mat("Glass", "#d6eef7", rough=0.05, alpha=0.4)
    mat("Popcorn", "#fff2c4", rough=0.9)
    mat("Red", "#e04848", rough=0.6)
    mat("White", "#f7f4ec", rough=0.6)
    mat("Yellow", "#f5c842", rough=0.6)
    mat("Blue", "#3a6fd8", rough=0.6)
    mat("Green", "#3fae5c", rough=0.6)
    mat("Purple", "#8a5fd0", rough=0.6)
    mat("Black", "#1d1d22", rough=0.5)
    mat("Leaf", "#4f9a4c", rough=0.7)
    mat("Leaf2", "#3a7d3e", rough=0.7)
    mat("Pot", "#c9693c", rough=0.8)
    mat("Cola", "#3a1d12", rough=0.3, alpha=0.9)
    for i, c in enumerate(("#c94b4b", "#e7b84f", "#3f8fd2", "#4fae6c", "#8a5fd0", "#2f2f3a", "#d97a3a")):
        mat(f"Poster{i}", c, rough=0.8)


# ------------------------------------------------------------------ poster icons (built in a wall frame)
def ic_bar(b, z):
    b.cone("White", (0, -0.07, z + 0.08), 0.1, 0.004, 0.12, rot=(180, 0, 0), seg=16)
    b.limb("White", (0, -0.07, z), (0, -0.07, z - 0.14), 0.008, 0.008, seg=6)
    b.cone("White", (0, -0.07, z - 0.15), 0.05, 0.05, 0.01, seg=14)


def ic_kitchen(b, z):
    b.cone("White", (0, -0.07, z - 0.03), 0.12, 0.11, 0.12, rot=(90, 0, 0), seg=4, sc=(1, 1, 0.1))
    b.lathe("White", [(0.11, -0.06), (0.11, 0.06), (0.0, 0.06)], seg=20, loc=(0, -0.08, z - 0.05), rot=(90, 0, 0))
    b.limb("White", (-0.17, -0.08, z), (-0.11, -0.08, z), 0.012, 0.012, seg=6)
    b.limb("White", (0.11, -0.08, z), (0.17, -0.08, z), 0.012, 0.012, seg=6)


def ic_bbq(b, z):
    b.shell("White", (0, -0.07, z), (0.13, 0.03, 0.1), planes=[((0, 0, -1), 0.0)], seg=16, rings=8)
    for sx in (-1, 1):
        b.limb("White", (sx * 0.08, -0.07, z - 0.08), (sx * 0.11, -0.07, z - 0.2), 0.008, 0.008, seg=5)


def ic_pirate(b, z):
    b.limb("White", (0, -0.07, z - 0.18), (0, -0.07, z + 0.18), 0.008, 0.008, seg=6)
    b.poly("White", [(0.01, 0.15), (0.14, -0.05), (0.01, -0.05)], 0.01, loc=(0, -0.07, z))
    b.poly("White", [(-0.16, -0.1), (0.16, -0.1), (0.11, -0.17), (-0.11, -0.17)], 0.01, loc=(0, -0.07, z))


def ic_space(b, z):
    b.limb("White", (0, -0.07, z - 0.1), (0, -0.07, z + 0.08), 0.05, 0.05, seg=12)
    b.cone("White", (0, -0.07, z + 0.12), 0.05, 0.0, 0.08, seg=12)
    for sx in (-1, 1):
        b.poly("White", [(0, 0), (sx * 0.06, -0.04), (0, 0.06)], 0.01, loc=(sx * 0.045, -0.07, z - 0.08))


def ic_cabin(b, z):
    for k, (r, dz) in enumerate(((0.13, -0.08), (0.1, 0.0), (0.07, 0.08))):
        b.cone("White", (0, -0.07, z + dz), r, 0.0, 0.12, seg=3, sc=(1, 0.15, 1))
    b.box("White", (0, -0.07, z - 0.17), (0.04, 0.02, 0.06))


def ic_casino(b, z):
    b.rbox("White", (0, -0.07, z), (0.18, 0.04, 0.18), r=0.03, rot=(0, 15, 0))
    for (dx, dz) in ((-0.045, 0.045), (0.0, 0.0), (0.045, -0.045)):
        b.sphere("Black", (dx, -0.095, z + dz), 0.016, seg=8, rings=5)


POSTERS = [("W", -0.4, "THE BAR", 0, ic_bar), ("W", 2.6, "KITCHEN", 1, ic_kitchen),
           ("E", -2.8, "BACKYARD BBQ", 3, ic_bbq), ("E", 0.0, "PIRATE SHIP", 2, ic_pirate), ("E", 2.8, "SPACE STATION", 5, ic_space),
           ("S", -2.4, "COZY CABIN", 4, ic_cabin), ("S", 2.4, "HIGH ROLLERS", 6, ic_casino)]


def shell():
    b = B("lshell")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    b.box("Carpet", (0, 0, -0.01), (x1 - x0, y1 - y0, 0.02))
    for i in range(int((x1 - x0) / 0.7)):
        for j in range(int((y1 - y0) / 0.7)):
            if (i + j) % 2 == 0:
                b.cone("CarpetDot", (x0 + 0.35 + i * 0.7, y0 + 0.35 + j * 0.7, 0.001), 0.06, 0.06, 0.004, seg=10)
    walls(b, RM, "WallUp", lower="WallLow", lower_h=1.1, trim="Trim")
    ceiling(b, RM, "Ceiling")
    for (w, u, title, ci, icon) in POSTERS:
        with at(b, wall_frame(RM, w, u)):
            poster(b, 0.9, 1.2, f"Poster{ci}", "Gold", title, "White", icon=icon, z=1.95)
    # GAME NIGHT neon over the snack counter
    with at(b, wall_frame(RM, 'N', 0.2)):
        b.rbox("NeonBack", (0, -0.02, 2.65), (3.2, 0.04, 0.6), r=0.06)
        text_mesh(b, "Neon", "GAME", (-0.75, -0.06, 2.65), 0.42, rot=(90, 0, 0), extrude=0.015)
        text_mesh(b, "Neon2", "NIGHT", (0.75, -0.06, 2.65), 0.42, rot=(90, 0, 0), extrude=0.015)
    # string lights zigzagging across the ceiling
    pts = []
    for k in range(7):
        x = x0 + 0.5 + k * (x1 - x0 - 1) / 6
        pts.append((x, (y1 - 0.4) if k % 2 == 0 else (y0 + 0.4), H - 0.15))
    string_lights(b, pts, "Bulb", "Wire", sag=0.5, per_m=2.2)
    root = b.build()
    anchor(root, "Light_neon_0", (0.2, y1 - 0.6, 2.6))
    for i, (x, y) in enumerate(((-4.0, -3.0), (4.0, 3.0), (4.0, -3.0))):
        anchor(root, f"Light_string_{i}", (x, y, H - 0.5))
    return root


def counter():
    b = B("lcounter")
    y, x0, x1, top = 4.9, -2.6, 3.0, 1.05
    b.rbox("Counter", ((x0 + x1) / 2, y, top / 2), (x1 - x0, 0.6, top), r=0.04)
    for k in range(int((x1 - x0) / 0.5)):
        b.rbox("White", (x0 + 0.25 + k * 0.5, y - 0.305, top * 0.5), (0.06, 0.01, top * 0.8), r=0.01)
    b.rbox("CounterTop", ((x0 + x1) / 2, y - 0.04, top + 0.03), (x1 - x0 + 0.1, 0.72, 0.06), r=0.02)
    # popcorn machine
    px = x0 + 0.6
    b.rbox("Red", (px, y, top + 0.1), (0.5, 0.4, 0.14), r=0.02)
    b.rbox("Glass", (px, y, top + 0.42), (0.48, 0.38, 0.5), r=0.02)
    b.rbox("Red", (px, y, top + 0.72), (0.52, 0.42, 0.1), r=0.03)
    b.cone("Yellow", (px, y, top + 0.82), 0.12, 0.02, 0.1, seg=12)
    rnd = random.Random(1)
    for _ in range(40):
        b.sphere("Popcorn", (px + rnd.uniform(-0.2, 0.2), y + rnd.uniform(-0.15, 0.15), top + 0.2 + rnd.uniform(0, 0.12)), 0.025, seg=6, rings=4)
    # soda fountain + candy jars
    sx = x0 + 1.7
    b.rbox("Chrome", (sx, y + 0.08, top + 0.35), (0.6, 0.3, 0.6), r=0.04)
    for k, m in enumerate(("Red", "Yellow", "Green")):
        b.rbox(m, (sx - 0.18 + k * 0.18, y - 0.08, top + 0.45), (0.12, 0.02, 0.16), r=0.02)
        b.limb("Chrome", (sx - 0.18 + k * 0.18, y - 0.1, top + 0.3), (sx - 0.18 + k * 0.18, y - 0.1, top + 0.22), 0.012, 0.012, seg=6)
    for k, m in enumerate(("Red", "Blue", "Yellow", "Purple", "Green")):
        cx = x1 - 1.6 + k * 0.32
        b.lathe("Glass", [(0.09, 0), (0.1, 0.2), (0.06, 0.24), (0.0, 0.24)], seg=14, loc=(cx, y - 0.05, top + 0.06), smooth=True)
        for j in range(8):
            b.sphere(m, (cx + math.cos(j) * 0.05, y - 0.05 + math.sin(j) * 0.05, top + 0.1 + (j % 3) * 0.04), 0.025, seg=6, rings=4)
    return b.build()


def corners():
    b = B("lcorners")
    # couch (north-east)
    cx, cy = 5.0, 4.6
    b.rbox("Couch", (cx, cy, 0.25), (2.2, 0.9, 0.42), r=0.12)
    b.rbox("Couch", (cx, cy + 0.38, 0.62), (2.2, 0.26, 0.6), r=0.12)
    for sx in (-1, 1):
        b.rbox("Couch", (cx + sx * 1.05, cy, 0.48), (0.26, 0.9, 0.42), r=0.11)
    for k in range(2):
        b.rbox("Cushion", (cx - 0.45 + k * 0.9, cy - 0.05, 0.5), (0.8, 0.7, 0.14), r=0.07)
    # bean bags (east)
    for (x, y, m) in ((5.6, -2.0, "Bean1"), (5.0, -3.8, "Bean2")):
        b.sphere(m, (x, y, 0.26), (0.48, 0.44, 0.3), seg=18, rings=10)
        b.sphere(m, (x + 0.1, y + 0.18, 0.5), (0.34, 0.24, 0.24), seg=14, rings=8)
    # arcade cabinets (north-west)
    for k, y in enumerate((3.8, 2.7)):
        x = RM['minX'] + 0.45
        with at(b, Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')):
            b.rbox("Arcade", (0, 0, 0.85), (0.7, 0.7, 1.7), r=0.04)
            b.rbox("Screen", (0, -0.36, 1.3), (0.5, 0.02, 0.38), r=0.02, rot=(-12, 0, 0))
            b.rbox("Black", (0, -0.42, 0.95), (0.6, 0.2, 0.06), r=0.02, rot=(-20, 0, 0))
            for j, m in enumerate(("Red", "Yellow", "Blue")):
                b.sphere(m, (-0.1 + j * 0.1, -0.46, 0.99), 0.022, seg=8, rings=5)
            b.rbox("Neon" if k == 0 else "Neon2", (0, -0.36, 1.62), (0.66, 0.02, 0.12), r=0.02)
    plant(b, RM['maxX'] - 0.5, RM['minY'] + 0.5, seed=4)
    plant(b, RM['minX'] + 0.5, RM['maxY'] - 0.5, seed=8)
    root = b.build()
    anchor(root, "Light_arcade_0", (RM['minX'] + 1.2, 3.25, 1.4))
    return root


def table():
    b = B("ltable")
    se_table(b, T, "Wood", "Felt", rail_mat="Rail", apron_mat="WoodDark", legs='pedestal')
    b.se_sweep("Gold", T['feltA'] * 0.7, T['feltB'] * 0.7, 2, [(0.01, T['top'] + 0.001), (-0.01, T['top'] + 0.001), (-0.01, T['top'] + 0.003), (0.01, T['top'] + 0.003)], seg=64, smooth=False)
    return b.build()


def lamp():
    b = B("llamp")
    z = L['lamp']['z']
    b.limb("Wire", (0, 0, z + 0.3), (0, 0, H), 0.01, 0.01, seg=6)
    b.lathe("Shade", [(0.9, z - 0.15), (0.92, z + 0.15), (0.88, z + 0.16), (0.86, z - 0.14)], seg=40, closed=True, smooth=True)
    b.ellipse_disc("ShadeIn", 0.86, 0.86, z + 0.14, seg=40, up=False)
    for k in range(5):
        a = 2 * math.pi * k / 5
        b.sphere("Bulb", (math.cos(a) * 0.4, math.sin(a) * 0.4, z + 0.05), 0.05, seg=10, rings=6)
        b.limb("Wire", (math.cos(a) * 0.4, math.sin(a) * 0.4, z + 0.1), (math.cos(a) * 0.86, math.sin(a) * 0.86, z + 0.15), 0.006, 0.006, seg=4)
    root = b.build()
    for i, (x, y) in enumerate(((-0.45, 0.0), (0.0, 0.0), (0.45, 0.0))):
        anchor(root, f"Light_lamp_{i}", (x, y, z - 0.1))
    return root


LOUNGE = {"lounge_shell": shell, "lounge_counter": counter, "lounge_corners": corners, "lounge_table": table, "lounge_lamp": lamp}
LPROPS = {
    "lounge_chair_0": chair("Red", "White", style='modern'), "lounge_chair_1": chair("Blue", "White", style='modern'),
    "lounge_chair_2": chair("Yellow", "White", style='modern'), "lounge_chair_3": chair("Green", "White", style='modern'),
    "lounge_stool": stool("Counter", "Chrome", top=S.get('stoolTop', 0.8)),
    "lounge_soda": can_drink("Red", "White"), "lounge_cola": glass_drink("Glass", "Cola", garnish="Red"),
    "lounge_juice": can_drink("Blue", "Yellow"),
}

if __name__ == "__main__":
    run_place("lounge", LOUNGE, LPROPS, mats)
