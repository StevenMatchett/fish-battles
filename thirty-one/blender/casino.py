"""High-Roller Casino -> casino.glb: the VIP room. Red-and-gold diamond carpet, dark wood panels
with gold trim, crystal chandeliers, a row of glowing slot machines with stools, a roulette
wheel, velvet ropes, marble columns, a HIGH ROLLERS sign; a red-felt oval table with a gold rail,
velvet high-back chairs, champagne and martinis."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from place import *

L = layout()['casino']
T, S, RM, ST = L['table'], L['seats'], L['room'], L['stools']
H = RM['height']


def mats():
    mat("Carpet", "#7a1426", rough=0.95)
    mat("CarpetGold", "#d9a441", rough=0.9)
    mat("Panel", "#3a1c14", rough=0.5)
    mat("PanelLight", "#5a2c1c", rough=0.5)
    mat("WallUp", "#5a1424", rough=0.8)
    mat("Gold", "#f0c050", rough=0.25, metal=0.9)
    mat("Ceiling", "#2a1410", rough=0.8)
    mat("Marble", "#efe9e0", rough=0.3)
    mat("Crystal", "#e6f4ff", rough=0.05, alpha=0.55, emit="#cfe8ff", emit_strength=0.6)
    mat("Bulb", "#fff3d0", rough=0.3, emit="#ffe2a0", emit_strength=4.0)
    mat("Felt", "#9c1c2c", rough=0.95)
    mat("FeltLine", "#f0c050", rough=0.6)
    mat("Rail", "#1a0f0c", rough=0.4)
    mat("TableTop", "#4a2214", rough=0.4)
    mat("Velvet", "#7a1430", rough=0.85)
    mat("Velvet2", "#1c2a5a", rough=0.85)
    mat("Slot", "#2a2a3a", rough=0.35, metal=0.4)
    mat("SlotTop", "#ffd23f", rough=0.3, emit="#ffc61a", emit_strength=2.5)
    mat("SlotScreen", "#3fd0ff", rough=0.3, emit="#2fc0ff", emit_strength=1.8)
    mat("SlotRed", "#ff3f5f", rough=0.3, emit="#ff2f4f", emit_strength=2.0)
    mat("Neon", "#ffd23f", rough=0.3, emit="#ffc61a", emit_strength=3.5)
    mat("NeonBack", "#14100e", rough=0.8)
    mat("Roulette", "#1a0f0c", rough=0.4)
    mat("RouletteRed", "#c9283a", rough=0.5)
    mat("RouletteGreen", "#1f7a3a", rough=0.5)
    mat("Chrome", "#d9dee3", rough=0.15, metal=0.95)
    mat("Black", "#141418", rough=0.5)
    mat("White", "#f7f4ec", rough=0.5)
    mat("Glass", "#e6f4ff", rough=0.05, alpha=0.35)
    mat("Champagne", "#f6dc7a", rough=0.2, alpha=0.85)
    mat("Martini", "#e6f0d0", rough=0.2, alpha=0.6)
    mat("Whiskey", "#c9782a", rough=0.2, alpha=0.85)
    mat("Olive", "#6a8a2a", rough=0.6)
    mat("Leaf", "#2f7a3a", rough=0.7)
    mat("Leaf2", "#24603a", rough=0.7)
    mat("Pot", "#d9a441", rough=0.3, metal=0.8)


def room():
    b = B("cxroom")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    b.box("Carpet", (0, 0, -0.01), (x1 - x0, y1 - y0, 0.02))
    for i in range(int((x1 - x0) / 0.9)):
        for j in range(int((y1 - y0) / 0.9)):
            b.cone("CarpetGold", (x0 + 0.45 + i * 0.9, y0 + 0.45 + j * 0.9, 0.001), 0.14, 0.14, 0.004, seg=4)
            b.cone("Carpet", (x0 + 0.45 + i * 0.9, y0 + 0.45 + j * 0.9, 0.002), 0.09, 0.09, 0.004, seg=4)
    walls(b, RM, "WallUp", lower="Panel", lower_h=1.2, trim="Gold")
    for w in ('N', 'S', 'W', 'E'):
        ln = (x1 - x0) if w in 'NS' else (y1 - y0)
        with at(b, wall_frame(RM, w)):
            for k in range(int(ln / 1.2)):
                b.rbox("PanelLight", (-ln / 2 + 0.6 + k * 1.2, -0.035, 0.6), (0.9, 0.02, 0.8), r=0.02, seg=1)
    ceiling(b, RM, "Ceiling", beam="Gold", beams=(-3.0, 0.0, 3.0))
    # marble columns in the corners
    for (x, y) in ((x0 + 0.5, y0 + 0.5), (x0 + 0.5, y1 - 0.5), (x1 - 0.5, y0 + 0.5), (x1 - 0.5, y1 - 0.5)):
        b.lathe("Marble", [(0.32, 0.0), (0.32, 0.15), (0.22, 0.25), (0.2, H - 0.3), (0.3, H - 0.15), (0.32, H)], seg=18, loc=(x, y, 0), smooth=True)
        b.torus("Gold", 0.22, 0.025, loc=(x, y, 0.3), seg=18, rseg=5)
    # HIGH ROLLERS sign (south wall)
    with at(b, wall_frame(RM, 'S', 0)):
        b.rbox("NeonBack", (0, -0.02, 2.75), (3.6, 0.04, 0.6), r=0.06)
        text_mesh(b, "Neon", "HIGH ROLLERS", (0, -0.06, 2.72), 0.36, rot=(90, 0, 0), extrude=0.015)
        for k in range(16):
            b.sphere("Bulb", (-1.75 + k * 0.233, -0.06, 3.02), 0.025, seg=8, rings=5)
            b.sphere("Bulb", (-1.75 + k * 0.233, -0.06, 2.48), 0.025, seg=8, rings=5)
    plant(b, x0 + 1.3, y1 - 0.5, pot="Pot", seed=5)
    plant(b, x1 - 1.3, y1 - 0.5, pot="Pot", seed=6)
    root = b.build()
    anchor(root, "Light_sign_0", (0, y0 + 0.8, 2.6))
    return root


def slots():
    b = B("cxslots")
    y = 4.85
    for k, x in enumerate((-3.0, -2.0, -1.0, 0.0, 1.0, 2.0, 3.0)):
        b.rbox("Slot", (x, y, 0.75), (0.75, 0.6, 1.5), r=0.06)
        b.rbox("SlotScreen", (x, y - 0.31, 1.05), (0.55, 0.02, 0.36), r=0.03)
        for j in range(3):
            b.rbox("White", (x - 0.17 + j * 0.17, y - 0.33, 1.05), (0.13, 0.01, 0.26), r=0.02)
            b.sphere(["SlotRed", "Gold", "SlotScreen"][(j + k) % 3], (x - 0.17 + j * 0.17, y - 0.345, 1.05), 0.035, seg=8, rings=5)
        b.rbox("SlotTop", (x, y - 0.05, 1.62), (0.7, 0.5, 0.2), r=0.08)
        b.rbox("Black", (x, y - 0.38, 0.72), (0.6, 0.18, 0.05), r=0.02, rot=(-15, 0, 0))
        b.limb("Chrome", (x + 0.4, y - 0.1, 0.9), (x + 0.42, y - 0.1, 1.3), 0.015, 0.015, seg=6)
        b.sphere("SlotRed", (x + 0.42, y - 0.1, 1.33), 0.045, seg=10, rings=6)
    # roulette wheel on a little table (east)
    rx, ry = 5.4, 0.0
    b.lathe("TableTop", [(0.7, 0.0), (0.7, 0.05), (0.1, 0.1), (0.1, 0.85), (0.75, 0.88), (0.75, 0.92), (0.0, 0.92)], seg=24, loc=(rx, ry, 0), smooth=True)
    b.lathe("Roulette", [(0.0, 0.92), (0.55, 0.92), (0.55, 0.98), (0.48, 0.99), (0.0, 0.95)], seg=36, loc=(rx, ry, 0))
    for k in range(36):
        a = 2 * math.pi * k / 36
        b.rbox("RouletteRed" if k % 2 else "Black", (rx + math.cos(a) * 0.42, ry + math.sin(a) * 0.42, 0.975), (0.07, 0.035, 0.006), r=0.002, rot=(0, 0, math.degrees(a) + 90))
    b.rbox("RouletteGreen", (rx + 0.42, ry, 0.977), (0.07, 0.035, 0.006), r=0.002, rot=(0, 0, 90))
    b.cone("Gold", (rx, ry, 1.0), 0.08, 0.02, 0.08, seg=12)
    b.sphere("White", (rx + 0.3, ry + 0.1, 0.99), 0.015, seg=8, rings=5)
    # velvet ropes (west side, keeping clear of the podium area)
    posts = [(-5.6, 2.2), (-4.4, 2.6), (-3.2, 3.0)]
    for (x, y) in posts:
        b.lathe("Gold", [(0.14, 0.0), (0.14, 0.03), (0.03, 0.06), (0.025, 0.9), (0.05, 0.95), (0.0, 1.0)], seg=14, loc=(x, y, 0), smooth=True)
    for p, q in zip(posts, posts[1:]):
        for k in range(8):
            t0, t1 = k / 8, (k + 1) / 8
            za = 0.88 - 0.25 * 4 * t0 * (1 - t0)
            zb = 0.88 - 0.25 * 4 * t1 * (1 - t1)
            b.limb("Velvet", (p[0] + (q[0] - p[0]) * t0, p[1] + (q[1] - p[1]) * t0, za), (p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1, zb), 0.03, 0.03, seg=6)
    root = b.build()
    anchor(root, "Light_slots_0", (-1.5, y - 1.0, 1.6))
    anchor(root, "Light_slots_1", (1.5, y - 1.0, 1.6))
    return root


def table():
    b = B("cxtable")
    se_table(b, T, "TableTop", "Felt", rail_mat="Rail", apron_mat="TableTop", legs='pedestal', rail=T['rail'] / 2)
    b.se_sweep("FeltLine", T['feltA'] * 0.74, T['feltB'] * 0.66, 2, [(0.012, T['top'] + 0.001), (-0.012, T['top'] + 0.001), (-0.012, T['top'] + 0.003), (0.012, T['top'] + 0.003)], seg=72, smooth=False)
    b.se_sweep("Gold", T['a'] + 0.002, T['b'] + 0.002, 2, [(0.0, T['top'] - 0.1), (0.012, T['top'] - 0.095), (0.0, T['top'] - 0.09)], seg=96)
    text_mesh(b, "FeltLine", "HIGH ROLLERS", (0, 0.43, T['top'] + 0.002), 0.12, rot=(0, 0, 180), extrude=0.0)
    text_mesh(b, "FeltLine", "HIGH ROLLERS", (0, -0.43, T['top'] + 0.002), 0.12, rot=(0, 0, 0), extrude=0.0)
    return b.build()


def chandeliers():
    b = B("cxchand")
    z = L['lamp']['z']
    xs = (-1.2, 1.2)
    for x in xs:
        b.limb("Gold", (x, 0, z + 0.5), (x, 0, H), 0.015, 0.015, seg=6)
        for tier, (r, dz, n) in enumerate(((0.55, 0.3, 10), (0.38, 0.05, 8), (0.2, -0.2, 6))):
            b.torus("Gold", r, 0.02, loc=(x, 0, z + dz), seg=24, rseg=5)
            for k in range(n):
                a = 2 * math.pi * k / n
                p = (x + math.cos(a) * r, math.sin(a) * r, z + dz)
                b.limb("Crystal", p, (p[0], p[1], p[2] - 0.22), 0.012, 0.004, seg=5)
                b.sphere("Crystal", (p[0], p[1], p[2] - 0.24), 0.025, seg=8, rings=5)
                if tier == 0:
                    b.sphere("Bulb", (p[0], p[1], p[2] + 0.06), 0.03, seg=8, rings=5)
        b.sphere("Crystal", (x, 0, z - 0.4), 0.06, seg=10, rings=8)
    root = b.build()
    for i, x in enumerate((-1.2, 0.0, 1.2)):
        anchor(root, f"Light_lamp_{i}", (x, 0, z - 0.3))
    return root


def flute():
    b = B("flute")
    b.lathe("Glass", [(0.03, 0), (0.03, 0.006), (0.004, 0.012), (0.004, 0.09), (0.028, 0.12), (0.032, 0.22), (0.028, 0.22), (0.024, 0.12), (0.002, 0.095)], seg=16, closed=True)
    b.lathe("Champagne", [(0.0, 0.1), (0.024, 0.125), (0.028, 0.2), (0.0, 0.2)], seg=16)
    return b.build()


def martini():
    b = B("martini")
    b.lathe("Glass", [(0.035, 0), (0.035, 0.005), (0.005, 0.01), (0.005, 0.09), (0.065, 0.15), (0.06, 0.15), (0.004, 0.095)], seg=16, closed=True)
    b.lathe("Martini", [(0.0, 0.095), (0.055, 0.14), (0.0, 0.14)], seg=16)
    b.limb("Chrome", (0.02, 0, 0.12), (-0.02, 0, 0.19), 0.002, 0.002, seg=4)
    b.sphere("Olive", (0.01, 0, 0.135), 0.012, seg=8, rings=5)
    return b.build()


CASINO = {"casino_room": room, "casino_slots": slots, "casino_table": table, "casino_chandeliers": chandeliers}
XPROPS = {
    "casino_chair_0": chair("TableTop", "Velvet", style='highback'), "casino_chair_1": chair("TableTop", "Velvet2", style='highback'),
    "casino_stool": stool("Velvet", "Gold", top=ST['top']),
    "casino_flute": flute, "casino_martini": martini, "casino_whiskey": glass_drink("Glass", "Whiskey", h=0.09, r=0.04),
}

if __name__ == "__main__":
    run_place("casino", CASINO, XPROPS, mats)
