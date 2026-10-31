"""The bar: room shell, decor, the green-felt oval poker table -> room.glb; movable props -> props.glb.

Blender frame: Z-up, table centered at the origin with its long axis along X. Numbers shared
with the client live in shared/layout.json. Empties named Light_<kind>_<n> mark where the
client puts lights; child meshes named *__Spin rotate (ceiling fans).
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

L = layout()
T, S, RM, BAR = L['table'], L['seats'], L['room'], L['bar']
H = RM['height']


def mats():
    mat("Wood1", "#8a5a36", rough=0.75)
    mat("Wood2", "#7a4e2e", rough=0.75)
    mat("Wood3", "#946240", rough=0.75)
    mat("DarkWood", "#4a2c1c", rough=0.6)
    mat("Panel", "#5b3522", rough=0.65)
    mat("Wall", "#7b3a30", rough=0.9)
    mat("Wall2", "#723429", rough=0.9)
    mat("Trim", "#3a2216", rough=0.6)
    mat("Ceiling", "#2f2019", rough=0.9)
    mat("Rug", "#7a2430", rough=0.95)
    mat("RugTrim", "#d9a441", rough=0.9)
    mat("Felt", "#2e8048", rough=0.95)
    mat("FeltLine", "#e6cf78", rough=0.8)
    mat("FeltLogo", "#3a9356", rough=0.95)
    mat("Rail", "#2b1a14", rough=0.45)
    mat("TableWood", "#6e3f22", rough=0.5)
    mat("Brass", "#d4a446", rough=0.3, metal=0.85)
    mat("Chrome", "#c9ced6", rough=0.2, metal=0.9)
    mat("LampShade", "#1f6b3e", rough=0.5)
    mat("LampGlow", "#fff1c2", rough=0.4, emit="#ffe2a0", emit_strength=4.0)
    mat("Bulb", "#fff6dc", rough=0.3, emit="#ffe9b8", emit_strength=6.0)
    mat("Neon", "#ff4f8b", rough=0.3, emit="#ff3d7f", emit_strength=2.5)
    mat("Neon2", "#4fe3ff", rough=0.3, emit="#39d6ff", emit_strength=2.5)
    mat("Neon3", "#ffd23f", rough=0.3, emit="#ffc61a", emit_strength=2.2)
    mat("NeonBack", "#1a1418", rough=0.8)
    mat("Night", "#1b2a55", rough=0.2, emit="#1d2f66", emit_strength=0.6)
    mat("Star", "#ffffff", rough=0.2, emit="#ffffff", emit_strength=3.0)
    mat("Moon", "#fff4c9", rough=0.2, emit="#fff0b5", emit_strength=2.5)
    mat("Mirror", "#9fb5bf", rough=0.08, metal=0.9)
    mat("Glass", "#cfe9f2", rough=0.05, alpha=0.4)
    mat("Bottle1", "#2f7d3a", rough=0.15, alpha=0.85)
    mat("Bottle2", "#8a4b1c", rough=0.15, alpha=0.85)
    mat("Bottle3", "#3a5fb0", rough=0.15, alpha=0.85)
    mat("Bottle4", "#c9b98a", rough=0.15, alpha=0.85)
    mat("Bottle5", "#b03a48", rough=0.15, alpha=0.85)
    mat("Label", "#f3ead2", rough=0.8)
    mat("Black", "#1a1a1e", rough=0.6)
    mat("White", "#f4f1ea", rough=0.7)
    mat("Red", "#d63a3a", rough=0.6)
    mat("Green", "#3c8f4a", rough=0.7)
    mat("Leaf", "#3f9a4c", rough=0.7)
    mat("Leaf2", "#2f7d3d", rough=0.7)
    mat("Pot", "#b5653a", rough=0.8)
    mat("Cork", "#c49a62", rough=0.9)
    mat("Chalk", "#26302a", rough=0.95)
    mat("ChalkLine", "#e9efe6", rough=0.9)
    mat("Juke1", "#e5383b", rough=0.4, emit="#ff4d4d", emit_strength=1.2)
    mat("Juke2", "#ffbe0b", rough=0.4, emit="#ffbe0b", emit_strength=1.2)
    mat("Juke3", "#3a86ff", rough=0.4, emit="#3a86ff", emit_strength=1.2)
    mat("Canvas1", "#2a4d6e", rough=0.9)
    mat("Canvas2", "#e8dcc0", rough=0.9)
    mat("Canvas3", "#3d5c3a", rough=0.9)
    mat("Sconce", "#f7e2b0", rough=0.4, emit="#ffd99a", emit_strength=2.5)


def heart_pts(s, n=28):
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = 16 * math.sin(t) ** 3
        y = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * s / 16, y * s / 16 + s * 0.15))
    return pts


def suit(b, m, kind, loc, s, rot=(0, 0, 0), th=0.02):
    """Card-suit glyph built from primitives in the XZ plane (facing -Y) at loc."""
    x, y, z = loc
    if kind == 'heart':
        b.poly(m, heart_pts(s), th, loc=loc, rot=rot)
    elif kind == 'diamond':
        b.poly(m, [(0, s), (s * 0.72, 0), (0, -s), (-s * 0.72, 0)], th, loc=loc, rot=rot)
    elif kind == 'spade':
        b.poly(m, [(px, -pz + s * 0.25) for px, pz in heart_pts(s)][::-1], th, loc=loc, rot=rot)
        b.poly(m, [(-s * 0.12, -s * 0.3), (s * 0.12, -s * 0.3), (s * 0.3, -s * 0.95), (-s * 0.3, -s * 0.95)], th, loc=loc, rot=rot)
    elif kind == 'club':
        for (cx, cz) in ((0, s * 0.42), (-s * 0.45, -s * 0.12), (s * 0.45, -s * 0.12)):
            b.cone(m, (x + cx, y, z + cz), s * 0.42, s * 0.42, th, rot=(90, 0, 0), seg=18)
        b.poly(m, [(-s * 0.1, 0), (s * 0.1, 0), (s * 0.3, -s * 0.95), (-s * 0.3, -s * 0.95)], th, loc=loc, rot=rot)


# ------------------------------------------------------------------ room shell
def shell():
    b = B("room")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    # plank floor
    w = 0.26
    n = int((y1 - y0) / w)
    rnd = random.Random(31)
    for i in range(n):
        y = y0 + (i + 0.5) * w
        xs = x0
        while xs < x1 - 0.01:
            ln = min(x1 - xs, rnd.uniform(2.0, 4.5))
            b.rbox(rnd.choice(["Wood1", "Wood2", "Wood3"]), (xs + ln / 2, y, -0.02), (ln - 0.01, w - 0.012, 0.04), r=0.006, seg=1)
            xs += ln
    b.box("DarkWood", ((x0 + x1) / 2, (y0 + y1) / 2, -0.05), (x1 - x0, y1 - y0, 0.04))
    # walls: wainscot + striped wallpaper + trims, ceiling with beams
    walls = [((x0 + x1) / 2, y1, 0), ((x0 + x1) / 2, y0, 0), (x0, (y0 + y1) / 2, 90), (x1, (y0 + y1) / 2, 90)]
    for (cx, cy, rz) in walls:
        horiz = rz == 0
        length = (x1 - x0) if horiz else (y1 - y0)
        inward = (0, -1 if cy > 0 else 1) if horiz else (-1 if cx > 0 else 1, 0)
        def P(u, d, z):
            return (cx + (u if horiz else 0) + inward[0] * d, cy + (0 if horiz else u) + inward[1] * d, z)
        size = lambda l, d, hh: (l, d, hh) if horiz else (d, l, hh)
        b.box("Wall", P(0, -0.05, H / 2), size(length, 0.1, H))
        k = int(length / 0.5)
        for j in range(k):
            if j % 2:
                u = -length / 2 + (j + 0.5) * 0.5
                b.box("Wall2", P(u, 0.003, (1.15 + H) / 2), size(0.25, 0.01, H - 1.15))
        b.box("Panel", P(0, 0.02, 0.55), size(length, 0.06, 1.1))
        for j in range(int(length / 1.0)):
            u = -length / 2 + (j + 0.5) * 1.0
            b.rbox("DarkWood", P(u, 0.055, 0.58), size(0.8, 0.02, 0.75), r=0.01, seg=1)
        b.rbox("Trim", P(0, 0.06, 1.12), size(length, 0.06, 0.06), r=0.015)
        b.rbox("Trim", P(0, 0.05, 0.06), size(length, 0.05, 0.12), r=0.01)
        b.rbox("Trim", P(0, 0.06, H - 0.08), size(length, 0.1, 0.14), r=0.02)
    b.box("Ceiling", ((x0 + x1) / 2, (y0 + y1) / 2, H + 0.02), (x1 - x0, y1 - y0, 0.04))
    for xb in (-4.5, -1.5, 1.5, 4.5):
        b.rbox("DarkWood", (xb, 0, H - 0.1), (0.22, y1 - y0, 0.2), r=0.02)
    return b.build()


def rug():
    b = B("rug")
    a, bb = T['railA'] + 1.55, T['railB'] + 1.45
    b.ellipse_disc("Rug", a, bb, 0.006, seg=72)
    b.ellipse_sweep("RugTrim", a - 0.12, bb - 0.12, [(0.04, 0.007), (-0.04, 0.007), (-0.04, 0.009), (0.04, 0.009)], seg=72, smooth=False)
    b.ellipse_sweep("RugTrim", a - 0.02, bb - 0.02, [(0.02, 0.0065), (-0.02, 0.0065), (-0.02, 0.0085), (0.02, 0.0085)], seg=72, smooth=False)
    return b.build()


# ------------------------------------------------------------------ the table
def table():
    b = B("table")
    top = T['top']
    ra, rb, fa, fb = T['railA'], T['railB'], T['feltA'], T['feltB']
    r = T['rail'] / 2
    # felt bed + its printing
    b.ellipse_disc("Felt", fa + 0.02, fb + 0.02, top, seg=72)
    b.ellipse_sweep("FeltLine", fa * 0.74, fb * 0.66, [(0.012, top + 0.001), (-0.012, top + 0.001), (-0.012, top + 0.003), (0.012, top + 0.003)], seg=72, smooth=False)
    text_mesh(b, "FeltLogo", "THIRTY-ONE", (0, 0.43, top + 0.001), 0.13, rot=(0, 0, 180), extrude=0.0)
    text_mesh(b, "FeltLogo", "THIRTY-ONE", (0, -0.43, top + 0.001), 0.13, rot=(0, 0, 0), extrude=0.0)
    for i, k in enumerate(('spade', 'heart', 'club', 'diamond')):
        xx = (-1.18, -0.82, 0.82, 1.18)[i]
        b.xf = Matrix.Translation((xx, 0, top + 0.002)) @ Matrix.Rotation(math.radians(-90), 4, 'X')
        suit(b, "FeltLogo", k, (0, 0, 0), 0.09, th=0.002)
        b.xf = Matrix.Identity(4)
    # wooden racetrack between felt and rail
    b.ellipse_sweep("TableWood", (fa + ra - 2 * r) / 2, (fb + rb - 2 * r) / 2,
                    [(-(ra - 2 * r - fa) / 2 - 0.01, top - 0.005), ((ra - 2 * r - fa) / 2 + 0.01, top - 0.005),
                     ((ra - 2 * r - fa) / 2 + 0.01, top + 0.012), (-(ra - 2 * r - fa) / 2 - 0.01, top + 0.012)], seg=72, smooth=False)
    # padded leather rail
    prof = [(r * math.cos(2 * math.pi * k / 12), top + 0.03 + r * 0.85 * math.sin(2 * math.pi * k / 12)) for k in range(12)]
    b.ellipse_sweep("Rail", ra - r, rb - r, prof, seg=96)
    # apron and underside
    b.ellipse_sweep("TableWood", ra - 0.04, rb - 0.04, [(0.0, top - 0.12), (0.03, top - 0.08), (0.03, top - 0.0), (0.0, top - 0.0)], seg=72)
    b.ellipse_disc("DarkWood", ra - 0.03, rb - 0.03, top - 0.12, seg=72, up=False)
    b.ellipse_sweep("Brass", ra - 0.012, rb - 0.012, [(0.006, top - 0.1), (0.012, top - 0.095), (0.006, top - 0.09)], seg=72)
    # pedestals
    for xx in (-1.0, 1.0):
        b.lathe("TableWood", [(0.42, 0.0), (0.42, 0.06), (0.3, 0.1), (0.12, 0.16), (0.09, 0.3), (0.11, 0.45), (0.08, 0.55),
                              (0.12, top - 0.14), (0.25, top - 0.12)], seg=20, loc=(xx, 0, 0), smooth=True)
    return b.build()


# ------------------------------------------------------------------ lamp over the table
def lamp():
    b = B("lamp")
    z = L['lamp']['z']
    b.rbox("Brass", (0, 0, z + 0.28), (2.9, 0.06, 0.05), r=0.02)
    for xx in (-1.2, 1.2):
        b.limb("Brass", (xx, 0, z + 0.3), (xx, 0, H), 0.01, 0.01, seg=6)
    for xx in (-1.2, 0.0, 1.2):
        b.limb("Brass", (xx, 0, z + 0.12), (xx, 0, z + 0.26), 0.015, 0.015, seg=8)
        b.lathe("LampShade", [(0.04, z + 0.14), (0.12, z + 0.12), (0.3, z - 0.02), (0.34, z - 0.06), (0.335, z - 0.07)], seg=24, smooth=True)
        b.lathe("LampGlow", [(0.33, z - 0.068), (0.29, z - 0.03), (0.12, z + 0.1), (0.03, z + 0.12)], seg=24, smooth=True)
        b.sphere("Bulb", (xx, 0, z - 0.02), 0.06, seg=12, rings=8)
        b.torus("Brass", 0.338, 0.008, loc=(xx, 0, z - 0.066), seg=24, rseg=5)
    root = b.build()
    for i, xx in enumerate((-1.2, 0.0, 1.2)):
        anchor(root, f"Light_lamp_{i}", (xx, 0, z - 0.08))
    return root


# ------------------------------------------------------------------ bar
def bar():
    b = B("bar")
    y, x0, x1, top = BAR['y'], BAR['x0'], BAR['x1'], BAR['top']
    cx = (x0 + x1) / 2
    ln = x1 - x0
    b.rbox("DarkWood", (cx, y, (top - 0.05) / 2), (ln, 0.55, top - 0.05), r=0.03)
    for j in range(int(ln / 0.8)):
        u = x0 + 0.4 + j * 0.8
        b.rbox("Panel", (u, y - 0.28, top * 0.5), (0.65, 0.02, top * 0.7), r=0.015, seg=1)
    b.rbox("TableWood", (cx, y - 0.04, top), (ln + 0.1, 0.72, 0.07), r=0.03)
    b.limb("Brass", (x0, y - 0.45, 0.22), (x1, y - 0.45, 0.22), 0.025, 0.025, seg=10, smooth=True)
    for j in range(int(ln / 1.2) + 1):
        u = x0 + j * ln / int(ln / 1.2)
        b.limb("Brass", (u, y - 0.45, 0.22), (u, y - 0.28, 0.12), 0.012, 0.012, seg=6)
    # taps
    for k, u in enumerate((cx - 0.6, cx - 0.35, cx - 0.1)):
        b.limb("Brass", (u, y + 0.12, top + 0.035), (u, y + 0.12, top + 0.4), 0.025, 0.025, seg=10, smooth=True)
        b.limb("Brass", (u, y + 0.12, top + 0.38), (u, y - 0.02, top + 0.36), 0.015, 0.012, seg=8, smooth=True)
        b.rbox(["Red", "Green", "Black"][k], (u, y + 0.12, top + 0.5), (0.04, 0.03, 0.14), r=0.015)
    # register
    b.rbox("Brass", (x1 - 0.6, y + 0.05, top + 0.17), (0.4, 0.32, 0.26), r=0.04)
    b.rbox("Black", (x1 - 0.6, y - 0.08, top + 0.33), (0.3, 0.1, 0.1), r=0.02)
    # back bar: mirror, shelves of bottles
    by = RM['maxY'] - 0.05
    b.rbox("DarkWood", (cx, by - 0.25, 0.5), (ln, 0.45, 1.0), r=0.03)
    b.box("Mirror", (cx, by - 0.02, 1.85), (ln - 0.6, 0.02, 1.1))
    b.rbox("Trim", (cx, by - 0.04, 2.45), (ln - 0.4, 0.08, 0.1), r=0.02)
    rnd = random.Random(5)
    for sz in (1.02, 1.42, 1.86):
        b.rbox("DarkWood", (cx, by - 0.16, sz), (ln - 0.5, 0.3, 0.04), r=0.01)
        u = x0 + 0.45
        while u < x1 - 0.45:
            hgt = rnd.uniform(0.2, 0.32)
            rr = rnd.uniform(0.035, 0.05)
            m = rnd.choice(["Bottle1", "Bottle2", "Bottle3", "Bottle4", "Bottle5"])
            b.lathe(m, [(rr, 0), (rr, hgt * 0.62), (rr * 0.45, hgt * 0.78), (rr * 0.3, hgt * 0.95), (rr * 0.32, hgt)], seg=10, loc=(u, by - 0.16, sz + 0.02), smooth=True)
            b.cone("Label", (u, by - 0.16, sz + 0.02 + hgt * 0.35), rr + 0.002, rr + 0.002, hgt * 0.25, seg=10, caps=False)
            u += rr * 2 + rnd.uniform(0.04, 0.14)
    # neon over the bar
    b.rbox("NeonBack", (cx, by - 0.03, 2.8), (2.6, 0.04, 0.5), r=0.05)
    text_mesh(b, "Neon", "THIRTY-ONE", (cx, by - 0.07, 2.8), 0.34, rot=(90, 0, 0), extrude=0.015)
    root = b.build()
    anchor(root, "Light_bar_0", (cx - 2.2, y - 0.3, 2.4))
    anchor(root, "Light_bar_1", (cx + 2.2, y - 0.3, 2.4))
    anchor(root, "Light_neon_0", (cx, by - 0.6, 2.7))
    return root


def neon_wall():
    """West wall: big neon '31' with a card fan; east wall: dartboard, chalkboard; south: windows."""
    b = B("decor")
    x0, x1, y0, y1 = RM['minX'], RM['maxX'], RM['minY'], RM['maxY']
    # --- west: neon 31 + spade
    wx = x0 + 0.08
    b.xf = Matrix.Translation((wx, 0, 0)) @ Matrix.Rotation(math.radians(90), 4, 'Z')
    b.rbox("NeonBack", (0, 0.0, 2.15), (1.9, 0.05, 1.05), r=0.08)
    text_mesh(b, "Neon2", "31", (-0.25, -0.05, 2.15), 0.8, rot=(90, 0, 0), extrude=0.02)
    suit(b, "Neon", 'spade', (0.55, -0.05, 2.18), 0.24, th=0.03)
    b.rbox("Black", (-2.6, 0.02, 1.85), (0.9, 0.04, 1.2), r=0.02)
    b.rbox("Chalk", (-2.6, -0.005, 1.85), (0.8, 0.02, 1.1), r=0.01)
    text_mesh(b, "ChalkLine", "HOUSE\nRULES", (-2.6, -0.02, 2.13), 0.12, rot=(90, 0, 0), extrude=0.0)
    for k, line in enumerate(["A = 11", "K Q J = 10", "1 SUIT ONLY", "31 WINS!"]):
        text_mesh(b, "ChalkLine", line, (-2.6, -0.02, 1.85 - k * 0.13), 0.075, rot=(90, 0, 0), extrude=0.0)
    for k, (u, kind, cm) in enumerate(((2.3, 'heart', "Canvas2"), (3.5, 'club', "Canvas3"))):
        b.rbox("Brass", (u, 0.0, 1.9), (0.75, 0.05, 0.95), r=0.02)
        b.rbox(cm, (u, -0.02, 1.9), (0.62, 0.02, 0.82), r=0.01)
        suit(b, "Red" if kind == 'heart' else "Black", kind, (u, -0.04, 1.92), 0.18)
    b.xf = Matrix.Identity(4)
    # --- east: dartboard, pictures, door
    ex = x1 - 0.08
    b.xf = Matrix.Translation((ex, 0, 0)) @ Matrix.Rotation(math.radians(-90), 4, 'Z')
    b.cone("Black", (-1.2, -0.03, 1.75), 0.3, 0.3, 0.05, rot=(90, 0, 0), seg=32)
    for k, (rr, m) in enumerate(((0.26, "Cork"), (0.2, "Red"), (0.15, "Cork"), (0.1, "Green"), (0.04, "Red"))):
        b.cone(m, (-1.2, -0.06 - k * 0.003, 1.75), rr, rr, 0.005, rot=(90, 0, 0), seg=32)
    for k, (u, kind, cm) in enumerate(((0.6, 'diamond', "Canvas2"), (1.7, 'spade', "Canvas1"))):
        b.rbox("Brass", (u, 0.0, 1.9), (0.75, 0.05, 0.95), r=0.02)
        b.rbox(cm, (u, -0.02, 1.9), (0.62, 0.02, 0.82), r=0.01)
        suit(b, "Red" if kind == 'diamond' else "White", kind, (u, -0.04, 1.92), 0.2)
    b.rbox("DarkWood", (3.6, -0.02, 1.15), (1.15, 0.08, 2.3), r=0.03)
    b.rbox("Panel", (3.6, -0.07, 1.12), (0.95, 0.04, 2.15), r=0.02)
    b.sphere("Brass", (3.25, -0.12, 1.1), 0.04, seg=10, rings=6)
    b.rbox("Glass", (3.6, -0.09, 1.7), (0.6, 0.02, 0.5), r=0.02)
    b.rbox("NeonBack", (3.6, -0.02, 2.55), (0.9, 0.04, 0.24), r=0.04)
    text_mesh(b, "Neon3", "EXIT", (3.6, -0.06, 2.55), 0.16, rot=(90, 0, 0), extrude=0.01)
    b.xf = Matrix.Identity(4)
    # --- south: windows onto a starry night
    sy = y0 + 0.08
    b.xf = Matrix.Translation((0, sy, 0)) @ Matrix.Rotation(math.radians(180), 4, 'Z')
    rnd = random.Random(9)
    for u in (-4.2, -1.4, 1.4, 4.2):
        b.rbox("DarkWood", (u, 0.0, 1.95), (1.5, 0.1, 1.3), r=0.03)
        b.box("Night", (u, -0.03, 1.95), (1.3, 0.04, 1.1))
        b.box("DarkWood", (u, -0.06, 1.95), (0.05, 0.04, 1.1))
        b.box("DarkWood", (u, -0.06, 1.95), (1.3, 0.04, 0.05))
        for _ in range(7):
            b.sphere("Star", (u + rnd.uniform(-0.6, 0.6), -0.055, 1.95 + rnd.uniform(-0.5, 0.5)), rnd.uniform(0.006, 0.012), seg=6, rings=4)
        b.rbox("DarkWood", (u, -0.09, 1.28), (1.6, 0.16, 0.05), r=0.02)
    b.sphere("Moon", (1.75, -0.055, 2.25), 0.12, seg=16, rings=10)
    b.xf = Matrix.Identity(4)
    # sconces between windows / on side walls
    root_pts = []
    for u in (-2.8, 0.0, 2.8):
        p = (u, y0 + 0.12, 2.15)
        b.rbox("Brass", (u, y0 + 0.07, 2.05), (0.12, 0.06, 0.2), r=0.02)
        b.lathe("Sconce", [(0.06, -0.05), (0.1, 0.08), (0.08, 0.1), (0.0, 0.1)], seg=14, loc=(u, y0 + 0.16, 2.12), smooth=True)
        root_pts.append(p)
    root = b.build()
    for i, p in enumerate(root_pts):
        anchor(root, f"Light_sconce_{i}", (p[0], p[1] + 0.25, p[2]))
    anchor(root, "Light_neon_1", (x0 + 0.7, 0, 2.15))
    anchor(root, "Light_neon_2", (x1 - 0.7, -3.6, 2.4))
    return root


def jukebox():
    b = B("juke")
    x, y = RM['minX'] + 0.55, RM['maxY'] - 0.75
    b.xf = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(-45), 4, 'Z')
    b.rbox("DarkWood", (0, 0, 0.6), (0.8, 0.5, 1.2), r=0.06)
    b.shell("DarkWood", (0, 0, 1.2), (0.4, 0.25, 0.32), planes=[((0, 0, 1), 0.0)], seg=24, rings=10)
    b.ellipse_disc("DarkWood", 0.4, 0.25, 1.2, seg=24, loc=(0, 0, 0), up=False)
    for k, m in enumerate(("Juke1", "Juke2", "Juke3")):
        rr = 0.36 - k * 0.07
        pts = []
        for j in range(13):
            a = math.pi * j / 12
            pts.append((math.cos(a) * rr, -0.26, 1.2 + math.sin(a) * rr * 0.8))
        for j in range(12):
            b.limb(m, pts[j], pts[j + 1], 0.018, 0.018, seg=6)
        b.limb(m, (-rr, -0.26, 1.2), (-rr, -0.26, 0.3), 0.018, 0.018, seg=6)
        b.limb(m, (rr, -0.26, 1.2), (rr, -0.26, 0.3), 0.018, 0.018, seg=6)
    b.rbox("Glass", (0, -0.25, 0.95), (0.4, 0.02, 0.3), r=0.03)
    b.rbox("Chrome", (0, -0.26, 0.55), (0.5, 0.03, 0.18), r=0.02)
    b.xf = Matrix.Identity(4)
    root = b.build()
    anchor(root, "Light_juke_0", (x + 0.45, y - 0.45, 1.0))
    return root


def plants():
    b = B("plants")
    rnd = random.Random(2)
    for (x, y) in ((RM['maxX'] - 0.5, RM['maxY'] - 0.5), (RM['minX'] + 0.5, RM['minY'] + 0.5), (RM['maxX'] - 0.5, RM['minY'] + 0.5)):
        b.lathe("Pot", [(0.18, 0.0), (0.25, 0.45), (0.27, 0.48), (0.0, 0.48)], seg=16, loc=(x, y, 0), smooth=True)
        for i in range(9):
            a = rnd.uniform(0, 2 * math.pi)
            el = rnd.uniform(0.3, 1.2)
            ln = rnd.uniform(0.5, 0.8)
            tip = (x + math.cos(a) * math.cos(el) * ln, y + math.sin(a) * math.cos(el) * ln, 0.48 + math.sin(el) * ln)
            b.blade(rnd.choice(["Leaf", "Leaf2"]), (x, y, 0.45), tip, 0.07, 0.012, ref=(0, 0, 1))
    return b.build()


def side_tables():
    b = B("side")
    for (x, y) in ((-5.3, -3.8), (5.0, 1.0)):
        b.lathe("DarkWood", [(0.3, 0.0), (0.3, 0.04), (0.06, 0.08), (0.05, 0.98), (0.4, 1.0), (0.4, 1.04), (0, 1.04)], seg=20, loc=(x, y, 0), smooth=True)
        b.lathe("Glass", [(0.04, 0), (0.05, 0.15), (0.0, 0.15)], seg=10, loc=(x + 0.1, y, 1.04))
        b.lathe("Bottle2", [(0.045, 0), (0.045, 0.2), (0.015, 0.28), (0.015, 0.32)], seg=10, loc=(x - 0.12, y + 0.05, 1.04), smooth=True)
    return b.build()


def fans():
    root = None
    b = B("fans")
    for xx in (-4.5, 4.5):
        b.limb("Brass", (xx, 0, H - 0.05), (xx, 0, H - 0.4), 0.02, 0.02, seg=8)
        b.sphere("Brass", (xx, 0, H - 0.45), (0.1, 0.1, 0.07), seg=12, rings=8)
    root = b.build()
    for i, xx in enumerate((-4.5, 4.5)):
        f = B("fan")
        for k in range(4):
            a = math.pi / 2 * k
            f.rbox("DarkWood", (xx + math.cos(a) * 0.38, math.sin(a) * 0.38, H - 0.46), (0.6, 0.14, 0.015), r=0.006, rot=(0, 0, math.degrees(a)))
        child(root, f"Fan{i}__Spin", f, (xx, 0, H - 0.46))
    return root


ROOM = {"room_shell": shell, "room_rug": rug, "table": table, "lamp": lamp, "bar": bar, "decor": neon_wall,
        "jukebox": jukebox, "plants": plants, "side_tables": side_tables, "fans": fans}


# ------------------------------------------------------------------ props (placed by the client)
def chair():
    b = B("chair")
    sh = S['seatHeight']
    b.rbox("DarkWood", (0, 0.02, sh - 0.04), (0.5, 0.48, 0.05), r=0.02)
    b.rbox("Rug", (0, 0.02, sh - 0.005), (0.46, 0.44, 0.05), r=0.025)
    for sx in (1, -1):
        for sy in (1, -1):
            b.limb("DarkWood", (sx * 0.21, 0.02 + sy * 0.2, sh - 0.06), (sx * 0.22, 0.02 + sy * 0.21, 0.0), 0.025, 0.02, seg=8, smooth=True)
    for sx in (1, -1):
        b.limb("DarkWood", (sx * 0.21, 0.24, sh - 0.04), (sx * 0.2, 0.28, sh + 0.52), 0.022, 0.02, seg=8, smooth=True)
    b.rbox("DarkWood", (0, 0.28, sh + 0.5), (0.48, 0.05, 0.1), r=0.025, rot=(-8, 0, 0))
    for k in (-0.1, 0.0, 0.1):
        b.limb("DarkWood", (k, 0.25, sh), (k, 0.28, sh + 0.46), 0.012, 0.012, seg=6)
    return b.build()


def stool():
    b = B("stool")
    b.lathe("Chrome", [(0.22, 0), (0.22, 0.02), (0.05, 0.05), (0.04, 0.72), (0.0, 0.72)], seg=20, smooth=True)
    b.torus("Chrome", 0.17, 0.012, loc=(0, 0, 0.3), seg=20, rseg=6)
    b.lathe("Rug", [(0.0, 0.72), (0.2, 0.72), (0.21, 0.75), (0.19, 0.79), (0.0, 0.8)], seg=24, smooth=True)
    return b.build()


def chip():
    b = B("chip")
    b.cone("Chip", (0, 0, 0.005), 0.026, 0.026, 0.01, seg=20, smooth=False)
    for k in range(6):
        a = 2 * math.pi * k / 6
        b.rbox("White", (math.cos(a) * 0.024, math.sin(a) * 0.024, 0.005), (0.008, 0.006, 0.0104), r=0.001, seg=1, rot=(0, 0, math.degrees(a) + 90))
    b.cone("White", (0, 0, 0.005), 0.015, 0.015, 0.0102, seg=16)
    return b.build()


def dealer():
    b = B("dealer")
    b.cone("White", (0, 0, 0.01), 0.06, 0.06, 0.02, seg=28, smooth=False)
    b.torus("Black", 0.058, 0.004, loc=(0, 0, 0.02), seg=28, rseg=4)
    text_mesh(b, "Black", "D", (0, 0, 0.0205), 0.07, rot=(0, 0, 0), extrude=0.001)
    return b.build()


def mug():
    b = B("mug")
    b.lathe("Glass", [(0.04, 0), (0.045, 0.14), (0.04, 0.14), (0.036, 0.008)], seg=16, closed=True)
    b.lathe("Bottle4", [(0.0, 0.008), (0.037, 0.008), (0.04, 0.12), (0.0, 0.12)], seg=16)
    b.lathe("White", [(0.0, 0.12), (0.043, 0.12), (0.046, 0.145), (0.02, 0.165), (0.0, 0.165)], seg=16, smooth=True)
    b.torus("Glass", 0.035, 0.009, loc=(0.06, 0, 0.07), rot=(90, 0, 0), seg=14, rseg=6)
    return b.build()


def cocktail():
    b = B("cocktail")
    b.lathe("Glass", [(0.035, 0), (0.035, 0.005), (0.005, 0.01), (0.005, 0.09), (0.06, 0.15), (0.055, 0.15), (0.004, 0.095)], seg=16, closed=True)
    b.lathe("Bottle5", [(0.0, 0.095), (0.05, 0.14), (0.0, 0.14)], seg=16)
    b.sphere("Red", (0.03, 0, 0.15), 0.012, seg=8, rings=6)
    b.limb("Label", (0.03, 0, 0.15), (0.0, 0, 0.2), 0.002, 0.002, seg=4)
    return b.build()


def soda():
    b = B("soda")
    b.lathe("Glass", [(0.035, 0), (0.04, 0.13), (0.036, 0.13), (0.031, 0.006)], seg=16, closed=True)
    b.lathe("Bottle2", [(0.0, 0.006), (0.032, 0.006), (0.036, 0.11), (0.0, 0.11)], seg=16)
    b.limb("Red", (0.01, 0, 0.05), (0.03, 0.01, 0.2), 0.005, 0.005, seg=6)
    for k in range(3):
        b.rbox("Glass", (-0.01 + k * 0.01, 0.005 * k, 0.1), (0.022, 0.022, 0.022), r=0.004, rot=(k * 20, k * 30, 0))
    return b.build()


def podium():
    """Winners' podium: classic white tiered blocks (2nd | 1st | 3rd) with gold/silver/bronze tops
    and big numbers on the front (-Y), a red carpet, and a lit WINNERS marquee arch behind.
    Anchors podium__Spot1/2/3 mark where each winner stands (top centre of their block)."""
    b = B("podium")
    mat("PodiumWhite", "#f5f1e8", rough=0.45)
    mat("PodiumGold", "#f2c14e", rough=0.3, metal=0.7)
    mat("PodiumSilver", "#d3dae2", rough=0.3, metal=0.7)
    mat("PodiumBronze", "#d08a4e", rough=0.35, metal=0.6)
    mat("Banner", "#8c1c2c", rough=0.6)
    mat("Marquee", "#fff2c8", rough=0.3, emit="#ffe2a0", emit_strength=1.6)
    W, D = 0.84, 0.8
    blocks = ((-W, 0.42, "PodiumSilver", "2"), (0.0, 0.62, "PodiumGold", "1"), (W, 0.28, "PodiumBronze", "3"))
    # plinth under everything
    b.rbox("DarkWood", (0, 0.02, 0.03), (W * 3 + 0.24, D + 0.24, 0.06), r=0.02)
    for x, h, m, n in blocks:
        z0 = 0.06
        b.rbox("PodiumWhite", (x, 0, z0 + h / 2), (W - 0.02, D, h), r=0.035, seg=3)
        b.rbox(m, (x, 0, z0 + h + 0.018), (W - 0.06, D - 0.06, 0.036), r=0.015)  # metal top plate
        b.rbox(m, (x, -D / 2 - 0.004, z0 + 0.05), (W - 0.06, 0.012, 0.035), r=0.006)  # kick stripe
        num = min(0.3, h * 0.62)
        text_mesh(b, m, n, (x, -D / 2 - 0.01, z0 + h * 0.52), num, rot=(90, 0, 0), extrude=0.025)
        for sx in (-1, 1):  # side pinstripes
            b.rbox(m, (x + sx * (W / 2 - 0.035), -D / 2 - 0.004, z0 + h / 2), (0.018, 0.01, h - 0.12), r=0.004)
    # red carpet runway to the front
    b.rbox("Rug", (0, -D / 2 - 0.75, 0.012), (1.1, 1.5, 0.024), r=0.01)
    b.rbox("RugTrim", (-0.55, -D / 2 - 0.75, 0.014), (0.04, 1.5, 0.026), r=0.006)
    b.rbox("RugTrim", (0.55, -D / 2 - 0.75, 0.014), (0.04, 1.5, 0.026), r=0.006)
    # WINNERS marquee arch behind, high enough to clear the winners' heads
    by = D / 2 + 0.3
    top = 2.75
    bz = 2.5  # banner centre
    for sx in (-1, 1):
        px = sx * (W * 1.5 + 0.12)
        b.lathe("Brass", [(0.09, 0), (0.09, 0.05), (0.04, 0.08), (0.035, top), (0.0, top)], seg=14, loc=(px, by, 0), smooth=True)
        b.sphere("PodiumGold", (px, by, top + 0.07), 0.07, seg=12, rings=8)
    b.rbox("Banner", (0, by, bz), (W * 3 + 0.1, 0.06, 0.42), r=0.03)
    b.rbox("Brass", (0, by - 0.035, bz), (W * 3 + 0.18, 0.02, 0.5), r=0.02)
    b.rbox("Banner", (0, by - 0.05, bz), (W * 3 + 0.06, 0.02, 0.4), r=0.02)
    text_mesh(b, "PodiumGold", "WINNERS", (0, by - 0.07, bz - 0.02), 0.24, rot=(90, 0, 0), extrude=0.02)
    nb = 18
    for i in range(nb):  # marquee bulbs along top and bottom edges
        x = -W * 1.5 + (i + 0.5) * (W * 3 / nb)
        for z in (bz + 0.23, bz - 0.23):
            b.sphere("Marquee", (x, by - 0.07, z), 0.02, seg=8, rings=6)
    # a trophy on the banner
    b.lathe("PodiumGold", [(0.07, 0), (0.07, 0.025), (0.02, 0.05), (0.018, 0.13), (0.06, 0.16), (0.1, 0.3), (0.095, 0.31), (0.0, 0.2)], seg=18, loc=(0, by, bz + 0.22), smooth=True)
    for sx in (-1, 1):
        b.torus("PodiumGold", 0.045, 0.01, loc=(sx * 0.11, by, bz + 0.45), rot=(90, 0, 0), seg=14, rseg=5)
    root = b.build()
    for i, (x, h, _m, n) in enumerate((blocks[1], blocks[0], blocks[2])):
        anchor(root, f"Spot{i + 1}", (x, -0.05, 0.06 + h + 0.036))
    return root


PROPS = {"podium": podium, "chair": chair, "stool": stool, "chip": chip, "dealer": dealer, "mug": mug, "cocktail": cocktail, "soda": soda}

if __name__ == "__main__":
    mats()
    run_group("room", {k: (lambda f=f: (mats(), f())[1]) for k, f in ROOM.items()})
    mat("Chip", "#e04848", rough=0.5)
    run_group("props", {k: (lambda f=f: (mats(), mat("Chip", "#e04848", rough=0.5), f())[2]) for k, f in PROPS.items()})
