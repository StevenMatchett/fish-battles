"""Shared building blocks for location scripts (lounge, bbq, pirate, space, cabin, casino):
room shells, wall-mounted decor frames, superellipse tables, chairs, stools, drinks, string
lights, sky domes. Blender frame: Z-up, table at the origin, long axis X, front = -Y.

Every location GLB holds its room pieces as root models (the client adds them all) plus its
props (chairs, stool, drinks; named in client/src/locations.js) and Light_<kind>_<n> empties.
"""
import math, random
from common import *


class at:
    """with at(b, M): build in a local frame (b.xf = M), restoring afterwards."""

    def __init__(s, b, M):
        s.b, s.M = b, M

    def __enter__(s):
        s.prev = s.b.xf
        s.b.xf = s.prev @ s.M
        return s.b

    def __exit__(s, *a):
        s.b.xf = s.prev


def wall_frame(room, wall, u=0.0, d=0.0):
    """Frame on a wall: local x runs along the wall, local -Y points into the room, z = height.
    wall: 'N' (y = maxY), 'S', 'W' (x = minX), 'E'. u = position along the wall, d = offset inward."""
    x0, x1, y0, y1 = room['minX'], room['maxX'], room['minY'], room['maxY']
    if wall == 'N':
        return Matrix.Translation((u, y1 - d, 0))
    if wall == 'S':
        return Matrix.Translation((-u, y0 + d, 0)) @ Matrix.Rotation(math.pi, 4, 'Z')
    if wall == 'W':
        return Matrix.Translation((x0 + d, u, 0)) @ Matrix.Rotation(math.pi / 2, 4, 'Z')
    return Matrix.Translation((x1 - d, -u, 0)) @ Matrix.Rotation(-math.pi / 2, 4, 'Z')


def floor_tiles(b, room, mats, t=0.6, z=-0.01):
    x0, x1, y0, y1 = room['minX'], room['maxX'], room['minY'], room['maxY']
    for i in range(int((x1 - x0) / t)):
        for j in range(int((y1 - y0) / t)):
            b.box(mats[(i + j) % len(mats)], (x0 + (i + 0.5) * t, y0 + (j + 0.5) * t, z), (t, t, 0.02))


def floor_planks(b, room, mats, w=0.24, seed=3, z=-0.02, x_range=None, y_range=None):
    x0, x1 = x_range or (room['minX'], room['maxX'])
    y0, y1 = y_range or (room['minY'], room['maxY'])
    rnd = random.Random(seed)
    for i in range(int((y1 - y0) / w)):
        y = y0 + (i + 0.5) * w
        xs = x0
        while xs < x1 - 0.01:
            ln = min(x1 - xs, rnd.uniform(1.6, 3.8))
            b.rbox(rnd.choice(mats), (xs + ln / 2, y, z), (ln - 0.01, w - 0.012, 0.04), r=0.006, seg=1)
            xs += ln


def walls(b, room, wall_mat, lower=None, lower_h=1.0, trim=None, walls_=('N', 'S', 'W', 'E')):
    x0, x1, y0, y1 = room['minX'], room['maxX'], room['minY'], room['maxY']
    H = room['height']
    for w in walls_:
        ln = (x1 - x0) if w in 'NS' else (y1 - y0)
        with at(b, wall_frame(room, w)):
            b.box(wall_mat, (0, 0.05, H / 2), (ln, 0.1, H))
            if lower:
                b.box(lower, (0, -0.015, lower_h / 2), (ln, 0.03, lower_h))
            if trim:
                b.rbox(trim, (0, -0.04, lower_h + 0.02 if lower else 0.05), (ln, 0.05, 0.05 if lower else 0.1), r=0.012)
                b.rbox(trim, (0, -0.03, 0.05), (ln, 0.04, 0.1), r=0.01)
                b.rbox(trim, (0, -0.05, H - 0.07), (ln, 0.08, 0.12), r=0.02)


def ceiling(b, room, mat, beam=None, beams=(-3.6, -1.2, 1.2, 3.6)):
    x0, x1, y0, y1 = room['minX'], room['maxX'], room['minY'], room['maxY']
    H = room['height']
    b.box(mat, ((x0 + x1) / 2, (y0 + y1) / 2, H + 0.02), (x1 - x0, y1 - y0, 0.04))
    if beam:
        for yb in beams:
            b.rbox(beam, (0, yb, H - 0.08), (x1 - x0, 0.18, 0.16), r=0.02)


def sky_dome(b, mat, r=40.0, z=-2.0):
    """Big inward-facing hemisphere (outdoor locations)."""
    before = set(b.bm.faces)
    b.shell(mat, (0, 0, z), (r, r, r * 0.7), planes=[((0, 0, 1), -0.05)], seg=32, rings=16, smooth=True)
    new = [f for f in b.bm.faces if f not in before]
    bmesh.ops.reverse_faces(b.bm, faces=new)


def string_lights(b, pts, bulb, wire, sag=0.35, per_m=3.0, r=0.03):
    """Catenary-ish strands between consecutive points, with bulbs."""
    for p, q in zip(pts, pts[1:]):
        p, q = Vector(p), Vector(q)
        n = max(2, int((q - p).length * per_m))
        prev = p
        for k in range(1, n + 1):
            t = k / n
            c = p.lerp(q, t)
            c.z -= sag * 4 * t * (1 - t)
            b.limb(wire, tuple(prev), tuple(c), 0.005, 0.005, seg=4)
            if k < n:
                b.sphere(bulb, (c.x, c.y, c.z - 0.04), r, seg=8, rings=6)
            prev = c


def plant(b, x, y, pot="Pot", leaves=("Leaf", "Leaf2"), seed=2, h=0.5, n=10, size=0.7):
    b.lathe(pot, [(0.18, 0.0), (0.25, h), (0.27, h + 0.03), (0.0, h + 0.03)], seg=16, loc=(x, y, 0), smooth=True)
    rnd = random.Random(seed)
    for _ in range(n):
        a, el, ln = rnd.uniform(0, 6.28), rnd.uniform(0.35, 1.2), rnd.uniform(0.6, 1.0) * size
        b.blade(rnd.choice(leaves), (x, y, h), (x + math.cos(a) * math.cos(el) * ln, y + math.sin(a) * math.cos(el) * ln, h + math.sin(el) * ln), 0.07, 0.012)


def se_table(b, t, top_mat, felt_mat, rail_mat=None, apron_mat=None, leg_mat=None, legs='pedestal', rail=0.06, seg=128):
    """Superellipse table: felt (or cloth) surface at t['top'], optional padded rail, apron, legs."""
    a, bb, n, top = t['a'], t['b'], t['n'], t['top']
    b.se_disc(felt_mat, t['feltA'] + 0.02, t['feltB'] + 0.02, n, top, seg=seg)
    if rail_mat:
        prof = [(rail * math.cos(2 * math.pi * k / 10), top + 0.025 + rail * 0.8 * math.sin(2 * math.pi * k / 10)) for k in range(10)]
        b.se_sweep(rail_mat, a - rail, bb - rail, n, prof, seg=seg)
        b.se_sweep(top_mat, (t['feltA'] + a - 2 * rail) / 2, (t['feltB'] + bb - 2 * rail) / 2, n,
                   [(-(a - 2 * rail - t['feltA']) / 2 - 0.01, top - 0.004), ((a - 2 * rail - t['feltA']) / 2 + 0.01, top - 0.004),
                    ((a - 2 * rail - t['feltA']) / 2 + 0.01, top + 0.01), (-(a - 2 * rail - t['feltA']) / 2 - 0.01, top + 0.01)], seg=seg, smooth=False)
    else:
        b.se_sweep(top_mat, a, bb, n, [(-0.12, top - 0.002), (0.0, top - 0.002), (0.0, top - 0.06), (-0.12, top - 0.06)], seg=seg, smooth=False)
    b.se_disc(apron_mat or top_mat, a - 0.02, bb - 0.02, n, top - 0.06 if not rail_mat else top - 0.1, seg=seg, up=False)
    if apron_mat:
        b.se_sweep(apron_mat, a - 0.06, bb - 0.06, n, [(0.0, top - 0.16), (0.03, top - 0.16), (0.03, top - 0.05), (0.0, top - 0.05)], seg=seg, smooth=False)
    lm = leg_mat or apron_mat or top_mat
    if legs == 'pedestal':
        xs = (-min(1.0, a * 0.45), min(1.0, a * 0.45)) if a > bb * 1.25 else (0.0,)
        for x in xs:
            b.lathe(lm, [(0.4, 0.0), (0.4, 0.06), (0.28, 0.1), (0.1, 0.16), (0.08, 0.3), (0.1, 0.45), (0.07, 0.55), (0.11, top - 0.14), (0.24, top - 0.12)], seg=20, loc=(x, 0, 0), smooth=True)
    elif legs == 'four':
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.lathe(lm, [(0.045, 0.0), (0.05, 0.08), (0.04, 0.3), (0.05, 0.5), (0.045, top - 0.12), (0.0, top - 0.12)], seg=12, loc=(sx * (a - 0.22), sy * (bb - 0.18), 0), smooth=True)


def chair(paint, cushion, seat_h=0.44, style='ladder'):
    """Chair prop builder (origin on the floor under the seat, back toward +Y)."""
    def build():
        b = B("chair")
        sh = seat_h
        if style == 'barrel':
            b.lathe(paint, [(0.2, 0.0), (0.23, sh * 0.5), (0.2, sh), (0.0, sh)], seg=20, smooth=True)
            for z in (0.06, sh * 0.5, sh - 0.06):
                b.torus(cushion, 0.2 + 0.03 * (1 - abs(z - sh * 0.5) / (sh * 0.5)), 0.012, loc=(0, 0, z), seg=20, rseg=5)
            return b.build()
        if style == 'egg':
            b.lathe("Chrome", [(0.25, 0.0), (0.25, 0.02), (0.04, 0.05), (0.035, sh - 0.12), (0.0, sh - 0.12)], seg=18, smooth=True)
            b.shell(paint, (0, 0.06, sh + 0.2), (0.32, 0.3, 0.45), planes=[((0, 1, 0.5), -0.25)], seg=24, rings=14)
            b.rbox(cushion, (0, 0.0, sh - 0.02), (0.4, 0.4, 0.08), r=0.035)
            return b.build()
        b.rbox(paint, (0, 0.02, sh - 0.035), (0.46, 0.44, 0.045), r=0.02)
        b.rbox(cushion, (0, 0.02, sh - 0.002), (0.4, 0.38, 0.035), r=0.016)
        for sx in (1, -1):
            for sy in (1, -1):
                b.limb(paint, (sx * 0.19, 0.02 + sy * 0.18, sh - 0.05), (sx * 0.2, 0.02 + sy * 0.19, 0.0), 0.022, 0.018, seg=8, smooth=True)
        if style == 'ladder':
            for sx in (1, -1):
                b.limb(paint, (sx * 0.19, 0.22, sh - 0.04), (sx * 0.18, 0.26, sh + 0.55), 0.02, 0.018, seg=8, smooth=True)
            for k in range(3):
                b.rbox(paint, (0, 0.245 + k * 0.006, sh + 0.2 + k * 0.13), (0.36, 0.025, 0.06), r=0.012, rot=(-6, 0, 0))
        elif style == 'modern':
            b.rbox(paint, (0, 0.24, sh + 0.28), (0.44, 0.04, 0.42), r=0.08, rot=(-10, 0, 0))
        elif style == 'highback':
            for sx in (1, -1):
                b.limb("Gold", (sx * 0.2, 0.22, sh - 0.04), (sx * 0.2, 0.27, sh + 0.7), 0.02, 0.018, seg=8, smooth=True)
            b.rbox(cushion, (0, 0.25, sh + 0.36), (0.38, 0.06, 0.6), r=0.06, rot=(-8, 0, 0))
            b.sphere("Gold", (0.2, 0.27, sh + 0.72), 0.03, seg=8, rings=5)
            b.sphere("Gold", (-0.2, 0.27, sh + 0.72), 0.03, seg=8, rings=5)
        elif style == 'lawn':
            for sx in (1, -1):
                b.limb("Chrome", (sx * 0.22, 0.2, sh - 0.04), (sx * 0.24, 0.32, sh + 0.45), 0.014, 0.014, seg=6)
                b.limb("Chrome", (sx * 0.22, -0.2, sh + 0.12), (sx * 0.22, 0.18, sh + 0.14), 0.012, 0.012, seg=6)
            for k in range(5):
                b.rbox(cushion if k % 2 else paint, (0, 0.24 + k * 0.016, sh + 0.06 + k * 0.08), (0.44, 0.015, 0.07), r=0.006, rot=(-14, 0, 0))
        elif style == 'log':
            for sx in (1, -1):
                b.limb(paint, (sx * 0.2, 0.22, sh - 0.04), (sx * 0.19, 0.26, sh + 0.5), 0.035, 0.03, seg=8, smooth=True)
            for k in range(2):
                b.limb(paint, (-0.22, 0.25, sh + 0.25 + k * 0.2), (0.22, 0.25, sh + 0.25 + k * 0.2), 0.03, 0.03, seg=8, smooth=True)
        return b.build()
    return build


def stool(seat_mat, leg_mat, top=0.8, style='bar'):
    def build():
        b = B("stool")
        if style == 'crate':
            b.rbox(seat_mat, (0, 0, top / 2), (0.46, 0.46, top), r=0.02)
            for z in (0.08, top - 0.08):
                b.rbox(leg_mat, (0, -0.232, z), (0.46, 0.01, 0.06), r=0.004)
            b.rbox(leg_mat, (0, -0.232, top / 2), (0.06, 0.012, top), r=0.004, rot=(0, 45, 0))
            return b.build()
        if style == 'bale':
            b.rbox(seat_mat, (0, 0, top / 2), (0.7, 0.45, top), r=0.06)
            for x in (-0.2, 0.2):  # twine straps
                b.box(leg_mat, (x, 0, top + 0.003), (0.025, 0.46, 0.008))
                b.box(leg_mat, (x, -0.228, top / 2), (0.025, 0.008, top))
            return b.build()
        b.lathe(leg_mat, [(0.2, 0.0), (0.2, 0.02), (0.05, 0.05), (0.04, top - 0.08), (0.0, top - 0.08)], seg=18, smooth=True)
        b.torus(leg_mat, 0.15, 0.012, loc=(0, 0, 0.3), seg=18, rseg=5)
        b.lathe(seat_mat, [(0.0, top - 0.08), (0.19, top - 0.08), (0.2, top - 0.05), (0.18, top), (0.0, top + 0.005)], seg=22, smooth=True)
        return b.build()
    return build


def glass_drink(glass, liquid, h=0.14, r=0.035, garnish=None):
    def build():
        b = B("drink")
        b.lathe(glass, [(r, 0), (r + 0.005, h), (r + 0.001, h), (r - 0.004, 0.006)], seg=16, closed=True)
        b.lathe(liquid, [(0.0, 0.006), (r - 0.003, 0.006), (r + 0.002, h * 0.82), (0.0, h * 0.82)], seg=16)
        if garnish:
            b.sphere(garnish, (r * 0.6, 0, h * 0.85), 0.014, seg=8, rings=6)
        return b.build()
    return build


def mug_drink(mug, liquid, topping=None):
    def build():
        b = B("mug")
        b.lathe(mug, [(0.042, 0), (0.045, 0.1), (0.041, 0.1), (0.038, 0.008)], seg=18, closed=True)
        b.lathe(mug, [(0.0, 0.0), (0.042, 0.0), (0.042, 0.008), (0.0, 0.008)], seg=18)
        b.lathe(liquid, [(0.0, 0.085), (0.04, 0.085), (0.0, 0.086)], seg=18)
        b.torus(mug, 0.028, 0.008, loc=(0.056, 0, 0.05), rot=(90, 0, 0), seg=14, rseg=6)
        if topping:
            for k in range(4):
                b.rbox(topping, (math.cos(k * 1.6) * 0.016, math.sin(k * 1.6) * 0.016, 0.095), (0.02, 0.02, 0.02), r=0.006, rot=(k * 20, k * 30, 0))
        return b.build()
    return build


def can_drink(can, band):
    def build():
        b = B("can")
        b.lathe(can, [(0.03, 0), (0.033, 0.01), (0.033, 0.11), (0.026, 0.122), (0.0, 0.122)], seg=18, smooth=True)
        b.cone(band, (0, 0, 0.06), 0.0335, 0.0335, 0.035, seg=18, caps=False)
        return b.build()
    return build


def poster(b, w, h, bg, frame, title, title_mat, icon=None, z=1.85):
    """Framed poster in the current wall frame (centered at x=0), with a title and an icon builder."""
    b.rbox(frame, (0, -0.02, z), (w + 0.1, 0.04, h + 0.1), r=0.02)
    b.rbox(bg, (0, -0.045, z), (w, 0.02, h), r=0.01)
    text_mesh(b, title_mat, title, (0, -0.06, z - h * 0.34), min(0.11, w * 0.11), rot=(90, 0, 0), extrude=0.004)
    if icon:
        icon(b, z + h * 0.08)


def run_place(name, models, props, mats_fn):
    run_group(name, {k: (lambda f=f: (mats_fn(), f())[1]) for k, f in {**models, **props}.items()})
