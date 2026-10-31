"""Space Station -> space.glb: an orbital lounge. Metal deck panels, a huge window onto a ringed
planet and the stars, glowing consoles, pipes, a little robot bartender at a counter with hover
stools, a squircle table with a glowing rim, egg chairs and glowing drinks."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import *

L = layout()['space']
T, S, RM, ST = L['table'], L['seats'], L['room'], L['stools']
H = RM['height']


def mats():
    mat("Panel", "#c9ced8", rough=0.45, metal=0.3)
    mat("Panel2", "#aeb4c0", rough=0.45, metal=0.3)
    mat("Seam", "#5a606c", rough=0.6)
    mat("Wall", "#e6e9ef", rough=0.5)
    mat("WallDark", "#3a4150", rough=0.5)
    mat("Space", "#05060f", rough=1.0)
    mat("Star", "#ffffff", rough=0.2, emit="#ffffff", emit_strength=3.0)
    mat("Planet", "#d9875a", rough=0.8, emit="#7a3a20", emit_strength=0.4)
    mat("Planet2", "#f2c48a", rough=0.8, emit="#8a5a30", emit_strength=0.4)
    mat("Ring", "#cfc0a0", rough=0.6, alpha=0.75, emit="#6a5a40", emit_strength=0.3)
    mat("Moon", "#9fb0c8", rough=0.8, emit="#3a4a60", emit_strength=0.3)
    mat("Cyan", "#3fe0ff", rough=0.3, emit="#2fd8ff", emit_strength=3.0)
    mat("Magenta", "#ff4fd8", rough=0.3, emit="#ff3fd0", emit_strength=2.5)
    mat("Green", "#4fff8a", rough=0.3, emit="#3fff7a", emit_strength=2.5)
    mat("Amber", "#ffb84a", rough=0.3, emit="#ffa830", emit_strength=2.5)
    mat("Screen", "#123a5a", rough=0.3, emit="#1a5a8a", emit_strength=1.2)
    mat("Glass", "#bfe6ff", rough=0.05, alpha=0.25)
    mat("TableTop", "#1a2340", rough=0.25, metal=0.3)
    mat("Felt", "#22305a", rough=0.8)
    mat("Chrome", "#d9dee3", rough=0.15, metal=0.95)
    mat("White", "#f4f6fa", rough=0.35)
    mat("Robot", "#e8ecf2", rough=0.3, metal=0.4)
    mat("Black", "#14161c", rough=0.4)
    mat("Pipe", "#8a93a3", rough=0.35, metal=0.7)
    mat("Leaf", "#4fb05a", rough=0.7)
    mat("Leaf2", "#3a8a48", rough=0.7)
    mat("Pot", "#e6e9ef", rough=0.5)
    mat("Goo", "#7dff9a", rough=0.2, alpha=0.85, emit="#4fff7a", emit_strength=1.5)
    mat("Goo2", "#ff7ae0", rough=0.2, alpha=0.85, emit="#ff4fd0", emit_strength=1.5)
    mat("Goo3", "#7ad8ff", rough=0.2, alpha=0.85, emit="#4fc8ff", emit_strength=1.5)


def station():
    b = B("sstation")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    floor_tiles(b, RM, ["Panel", "Panel2"], t=1.0)
    for i in range(15):
        b.box("Seam", (x0 + i * 1.0, 0, 0.001), (0.02, y1 - y0, 0.004))
    # glowing floor strip ring around the table
    b.se_sweep("Cyan", S['a'] + 0.75, S['b'] + 0.75, 4, [(0.04, 0.003), (-0.04, 0.003), (-0.04, 0.006), (0.04, 0.006)], seg=96, smooth=False)
    walls(b, RM, "Wall", lower="WallDark", lower_h=0.9, walls_=('S', 'W', 'E'))
    ceiling(b, RM, "WallDark", beam="Pipe", beams=(-4.0, -2.0, 0.0, 2.0, 4.0))
    # the big window (north wall): frame ribs, space, planet with rings, a moon, stars
    wy = y1
    b.box("WallDark", (0, wy + 0.05, 0.4), (x1 - x0, 0.1, 0.8))
    b.box("WallDark", (0, wy + 0.05, H - 0.2), (x1 - x0, 0.1, 0.4))
    b.box("Glass", (0, wy, 1.9), (x1 - x0, 0.03, 2.2))
    for k in range(8):
        x = x0 + k * (x1 - x0) / 7
        b.rbox("WallDark", (x, wy - 0.05, 1.9), (0.18, 0.14, 2.3), r=0.04)
    b.box("Space", (0, wy + 9, 2), (60, 0.1, 30))
    rnd = random.Random(5)
    for _ in range(180):
        b.sphere("Star", (rnd.uniform(-28, 28), wy + 8.8, rnd.uniform(-6, 14)), rnd.uniform(0.03, 0.09), seg=5, rings=3)
    b.sphere("Planet", (4.5, wy + 7.5, 3.6), 2.6, seg=28, rings=18)
    for k in range(5):
        b.torus("Planet2", 2.62 - k * 0.0, 0.05, loc=(4.5, wy + 7.5, 3.6 - 1.4 + k * 0.7), sc=(1, 1, 0.2), seg=36, rseg=4)
    b.torus("Ring", 4.0, 0.5, loc=(4.5, wy + 7.5, 3.6), rot=(70, 10, 0), sc=(1, 1, 0.08), seg=48, rseg=4)
    b.sphere("Moon", (-6, wy + 8, 5.2), 0.7, seg=16, rings=10)
    # consoles along the west and east walls
    for w, us in (('W', (2.6, 3.8)), ('E', (-0.5, 1.2, 3.0))):
        for u in us:
            with at(b, wall_frame(RM, w, u)):
                b.rbox("WallDark", (0, -0.35, 0.5), (1.1, 0.6, 1.0), r=0.05)
                b.rbox("Screen", (0, -0.62, 1.05), (0.9, 0.04, 0.4), r=0.02, rot=(-30, 0, 0))
                for j in range(6):
                    b.sphere(["Cyan", "Magenta", "Green", "Amber"][j % 4], (-0.35 + j * 0.14, -0.66, 0.82), 0.025, seg=8, rings=5)
                b.rbox("Screen", (0, -0.03, 1.9), (0.9, 0.04, 0.6), r=0.03)
                b.rbox("Cyan", (0, -0.06, 2.25), (0.95, 0.02, 0.03), r=0.01)
    # pipes along the south wall
    with at(b, wall_frame(RM, 'S')):
        for z in (2.6, 2.85):
            b.limb("Pipe", (-6.8, -0.2, z), (6.8, -0.2, z), 0.07, 0.07, seg=10, smooth=True)
        for u in (-4.2, -1.4, 1.4, 4.2):
            b.rbox("Glass", (u, -0.05, 1.6), (1.4, 0.04, 0.9), r=0.12)
            b.box("Space", (u, 0.02, 1.6), (1.3, 0.02, 0.8))
            for _ in range(6):
                b.sphere("Star", (u + rnd.uniform(-0.6, 0.6), 0.0, 1.6 + rnd.uniform(-0.35, 0.35)), 0.012, seg=5, rings=3)
    plant(b, x1 - 0.6, y0 + 0.6, pot="Pot", seed=6)
    root = b.build()
    anchor(root, "Light_planet_0", (4.5, wy - 1.0, 3.0))
    for i, (x, y) in enumerate(((-6.0, 3.2), (6.0, 1.0))):
        anchor(root, f"Light_console_{i}", (x, y, 1.6))
    return root


def bar():
    b = B("sbar")
    y, x0, x1, top = 4.95, -3.0, 2.0, 1.05
    b.rbox("WallDark", ((x0 + x1) / 2, y, top / 2), (x1 - x0, 0.6, top), r=0.12)
    b.rbox("Magenta", ((x0 + x1) / 2, y - 0.31, 0.15), (x1 - x0 - 0.2, 0.02, 0.04), r=0.01)
    b.rbox("White", ((x0 + x1) / 2, y - 0.03, top + 0.03), (x1 - x0 + 0.1, 0.72, 0.06), r=0.03)
    # robot bartender behind the bar
    rx, ry = -0.5, y + 0.3
    b.lathe("Robot", [(0.18, 0.4), (0.22, 0.7), (0.2, 1.2), (0.0, 1.25)], seg=18, loc=(rx, ry, 0), smooth=True)
    b.sphere("Robot", (rx, ry, 1.42), (0.2, 0.18, 0.17), seg=16, rings=10)
    b.rbox("Black", (rx, ry - 0.16, 1.44), (0.26, 0.04, 0.1), r=0.04)
    for sx in (-1, 1):
        b.sphere("Cyan", (rx + sx * 0.06, ry - 0.185, 1.44), 0.022, seg=8, rings=5)
        b.limb("Robot", (rx + sx * 0.2, ry, 1.1), (rx + sx * 0.32, ry - 0.25, 1.02), 0.035, 0.03, seg=8, smooth=True)
    b.limb("Chrome", (rx, ry, 1.6), (rx, ry, 1.72), 0.008, 0.008, seg=4)
    b.sphere("Amber", (rx, ry, 1.74), 0.025, seg=8, rings=5)
    # bottles of glowing goo on a floating shelf
    for k, m in enumerate(("Goo", "Goo2", "Goo3", "Goo", "Goo2", "Goo3")):
        b.lathe(m, [(0.05, 0), (0.05, 0.16), (0.02, 0.22), (0.0, 0.22)], seg=12, loc=(x0 + 0.5 + k * 0.4, y + 0.5, 1.75), smooth=True)
    b.rbox("WallDark", ((x0 + x1) / 2, y + 0.5, 1.73), (x1 - x0, 0.3, 0.04), r=0.01)
    return b.build()


def table():
    b = B("stable")
    se_table(b, T, "TableTop", "Felt", rail_mat="TableTop", apron_mat="WallDark", legs='pedestal')
    b.se_sweep("Cyan", T['a'] - 0.005, T['b'] - 0.005, T['n'], [(0.0, T['top'] - 0.02), (0.012, T['top'] - 0.01), (0.0, T['top'] + 0.0)], seg=128)
    b.se_sweep("Magenta", T['feltA'] * 0.7, T['feltB'] * 0.7, T['n'], [(0.008, T['top'] + 0.001), (-0.008, T['top'] + 0.001), (-0.008, T['top'] + 0.003), (0.008, T['top'] + 0.003)], seg=96, smooth=False)
    return b.build()


def lamp():
    b = B("slamp")
    z = L['lamp']['z']
    b.limb("Pipe", (0, 0, z + 0.1), (0, 0, H), 0.05, 0.05, seg=10)
    b.se_sweep("Chrome", 1.0, 0.65, 4, [(0.06, z), (-0.06, z), (-0.06, z + 0.06), (0.06, z + 0.06)], seg=64, smooth=False)
    b.se_sweep("Cyan", 1.0, 0.65, 4, [(0.04, z - 0.005), (-0.04, z - 0.005), (-0.04, z), (0.04, z)], seg=64, smooth=False)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        b.limb("Pipe", (0, 0, z + 0.1), (math.cos(a) * 0.75, math.sin(a) * 0.5, z + 0.04), 0.02, 0.02, seg=6)
    root = b.build()
    for i, x in enumerate((-0.8, 0.0, 0.8)):
        anchor(root, f"Light_lamp_{i}", (x, 0, z - 0.1))
    return root


def drink_tube(m):
    def build():
        b = B("tube")
        b.lathe("Glass", [(0.03, 0), (0.03, 0.18), (0.027, 0.18), (0.027, 0.004)], seg=14, closed=True)
        b.lathe(m, [(0.0, 0.004), (0.026, 0.004), (0.026, 0.15), (0.0, 0.15)], seg=14)
        b.lathe("Chrome", [(0.035, 0.0), (0.035, 0.015), (0.0, 0.015)], seg=14)
        return b.build()
    return build


SPACE = {"space_station": station, "space_bar": bar, "space_table": table, "space_lamp": lamp}
SPROPS = {
    "space_chair_0": chair("White", "Cyan", style='egg'), "space_chair_1": chair("White", "Magenta", style='egg'),
    "space_stool": stool("White", "Chrome", top=ST['top']),
    "space_tube_0": drink_tube("Goo"), "space_tube_1": drink_tube("Goo2"), "space_tube_2": drink_tube("Goo3"),
}

if __name__ == "__main__":
    run_place("space", SPACE, SPROPS, mats)
