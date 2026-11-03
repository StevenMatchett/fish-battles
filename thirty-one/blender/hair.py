"""Hairdos, sculpted like the heads they sit on (see sculpt.py), with combed strands in the surface.
Origin = head origin (neck); skull about (0,0,0.2), radii (0.2, 0.19, 0.194); front = -Y."""
import math, random
import numpy as np
from common import mat
from sculpt import *

SKULL = (0, 0, 0.2), (0.2, 0.19, 0.194)
FACE = ell((0, -0.21, 0.14), (0.15, 0.13, 0.17))
LO, HI = (-0.36, -0.34, -0.26), (0.36, 0.42, 0.72)


def new_hair(tris=2800, lo=LO, hi=HI):
    mat("Hair", "#3d2618", rough=0.6, sheen=0.6, sheen_rough=0.4)
    mat("HairTie", "#d94ab5", rough=0.5)
    s = Sculpt("hair", "Hair", lo, hi, voxel=0.0034, tris=tris)
    s.ao = 1.0
    return s


def scalp(lift=0.012, front=0.318, back=0.085, ear=0.215):
    """A cap of hair: follows the skull, stopping at a hairline high over the forehead, above the ears, low at the nape."""
    c, r = SKULL
    shell = ell(c, tuple(v + lift for v in r))
    def f(P):
        y = P[:, 1]
        t = smoothstep(-0.13, 0.04, y)
        line = front + (ear - front) * t
        line = line + (back - ear) * smoothstep(0.08, 0.17, y)
        return smax(shell(P), line - P[:, 2], 0.012)
    return f


def combed(s, amp=0.0022, n=46, part=(0.05, -0.17)):
    """Strands fanning back and down from the part."""
    px, py = part
    def fn(P):
        a = np.arctan2(P[:, 0] - px, P[:, 1] - py)
        return amp * (np.sin(a * n) + 0.45 * np.sin(a * n * 2.3 + 1.3))
    s.disp(fn)


def falling(s, amp=0.0016, n=26):
    """Strands running straight down (long styles): grooves around the head's vertical axis."""
    s.disp(lambda P: amp * np.sin(np.arctan2(P[:, 0], P[:, 1] - 0.02) * n))


def short():
    s = new_hair()
    s.add(scalp(0.015), k=0)
    # a side-swept lock off the part
    s.add(path([(0.05, -0.165, 0.335), (-0.02, -0.19, 0.335), (-0.11, -0.16, 0.315)], 0.03, 0.016), k=0.03)
    s.add(mirror(ell((0.175, -0.03, 0.205), (0.022, 0.03, 0.05))), k=0.02)  # sideburns
    combed(s)
    return s.build()


def buzz():
    s = new_hair(tris=1600)
    s.add(scalp(0.0055, front=0.305, back=0.1), k=0)
    s.disp(lambda P: 0.0007 * np.sin(P[:, 0] * 260) * np.sin(P[:, 2] * 240 + P[:, 1] * 200))
    return s.build()


def long():
    s = new_hair(tris=3400)
    s.add(scalp(0.016), k=0)
    s.add(ell((0, 0.085, 0.09), (0.2, 0.115, 0.27)), k=0.05)
    s.add(mirror(path([(0.17, -0.04, 0.25), (0.185, -0.03, 0.08), (0.17, -0.0, -0.13)], 0.044, 0.026)), k=0.04)
    s.clip(plane((0, 0, 1), -0.2), k=0.02)
    s.cut(FACE, k=0.02)
    falling(s)
    return s.build()


def ponytail():
    s = new_hair()
    s.add(scalp(0.013), k=0)
    s.add(path([(0, 0.19, 0.26), (0, 0.285, 0.25), (0, 0.32, 0.1), (0, 0.29, -0.06), (0, 0.27, -0.14)], 0.05, 0.016), k=0.012)
    combed(s, part=(0, -0.2))
    s.add(torus(0.044, 0.012, (0, 0.205, 0.262), 85), "HairTie", k=0.002, grow=0.003)
    return s.build()


def bun():
    s = new_hair()
    s.add(scalp(0.013), k=0)
    combed(s, part=(0, -0.2))
    s.add(ell((0, 0.05, 0.445), (0.082, 0.08, 0.072)), k=0.006)
    s.disp(lambda P: 0.002 * np.sin(np.arctan2(P[:, 0], P[:, 1] - 0.05) * 3 + (P[:, 2] - 0.44) * 80) * (P[:, 2] > 0.37))
    s.add(torus(0.05, 0.01, (0, 0.04, 0.39)), "HairTie", k=0.002, grow=0.003)
    return s.build()


def afro():
    s = new_hair(tris=3000)
    s.add(ell((0, 0.03, 0.29), (0.29, 0.27, 0.25)), k=0)
    s.cut(ell((0, -0.25, 0.14), (0.17, 0.2, 0.17)), k=0.03)
    # a tight curl: bumps at two scales
    s.disp(lambda P: 0.006 * np.sin(P[:, 0] * 95) * np.sin(P[:, 1] * 95) * np.sin(P[:, 2] * 95) + 0.003 * np.sin(P[:, 0] * 210 + 1) * np.sin(P[:, 1] * 210) * np.sin(P[:, 2] * 210 + 2))
    return s.build()


def mohawk():
    s = new_hair(tris=2200)
    # shaved sides and one tall crest of swept tufts, front to nape
    n = 8
    for i in range(n):
        t = i / (n - 1)
        a = math.radians(-50 + 190 * t)
        base = (0, math.sin(a) * 0.17, 0.2 + math.cos(a) * 0.18)
        tip = (0, math.sin(a) * 0.3 + 0.03, 0.2 + math.cos(a) * 0.325)
        s.add(flat_x(cap(base, tip, 0.05, 0.007), 0.5), k=0.018)
    s.disp(lambda P: 0.0016 * np.sin(P[:, 0] * 300))
    return s.build()


def flat_x(f, sx):
    def g(P):
        Q = P.copy()
        Q[:, 0] = Q[:, 0] / sx
        return f(Q) * sx
    return g


def _on_skull(rnd, n, lift, front=-0.14, floor=0.12):
    """Random points scattered over the hair-bearing part of the skull."""
    (cx, cy, cz), (a, b, c) = SKULL
    pts = []
    while len(pts) < n:
        th, zz = rnd.uniform(0, 2 * math.pi), rnd.uniform(-0.3, 1)
        k = (1 - zz * zz) ** 0.5
        p = (cx + (a + lift) * k * math.cos(th), cy + (b + lift) * k * math.sin(th), cz + (c + lift) * zz)
        if p[2] < floor or (p[1] < front and p[2] < 0.31):
            continue
        pts.append(p)
    return pts


def curly():
    s = new_hair(tris=3200)
    s.add(scalp(0.014), k=0)
    for p in _on_skull(random.Random(7), 44, 0.018):
        s.add(ell(p, 0.04), k=0.01)
    s.disp(lambda P: 0.0022 * np.sin((P[:, 0] + P[:, 2]) * 170) * np.sin((P[:, 1] - P[:, 2]) * 170))
    return s.build()


def spiky():
    s = new_hair(tris=3000)
    s.add(scalp(0.012), k=0)
    for p in _on_skull(random.Random(11), 24, 0.0, front=-0.1, floor=0.2):
        c = np.array((0, 0.02, 0.17), float)
        d = (np.array(p) - c)
        d /= np.linalg.norm(d)
        tip = tuple(np.array(p) + d * 0.095 + np.array((0, 0.018, 0.012)))
        s.add(cap(p, tip, 0.038, 0.004), k=0.012)
    return s.build()


def pigtails():
    s = new_hair()
    s.add(scalp(0.013), k=0)
    combed(s, part=(0, -0.2))
    s.add(mirror(path([(0.205, 0.04, 0.27), (0.29, 0.05, 0.22), (0.315, 0.06, 0.08), (0.29, 0.06, -0.04)], 0.058, 0.024)), k=0.012)
    s.add(mirror(torus(0.036, 0.011, (0.21, 0.04, 0.268), 0)), "HairTie", k=0.002, grow=0.003)
    return s.build()


def bob():
    s = new_hair()
    s.add(scalp(0.018), k=0)
    # rounded sides down to the jaw, bangs across the forehead
    s.add(ell((0, 0.02, 0.17), (0.232, 0.215, 0.215)), k=0.03)
    s.clip(plane((0, 0, 1), 0.012), k=0.02)
    s.cut(ell((0, -0.25, 0.14), (0.155, 0.17, 0.15)), k=0.018)
    falling(s)
    return s.build()


def pompadour():
    s = new_hair()
    s.add(scalp(0.013), k=0)
    # the big swept roll over the forehead
    s.add(ell((0, -0.105, 0.375), (0.14, 0.11, 0.08), rot=(-18, 0, 0)), k=0.04)
    combed(s, amp=0.0026, n=38, part=(0, -0.24))
    return s.build()


def _beard(lift, chin, drop):
    """Origin = the head's __Mouth anchor, so the skull's center is at (0, 0.19, 0.1)."""
    s = new_hair(tris=2200, lo=(-0.3, -0.16, -0.42), hi=(0.3, 0.34, 0.16))
    shell = ell((0, 0.19, 0.1), (0.2 + lift, 0.19 + lift, 0.194 + lift))
    s.add(lambda P: smax(smax(shell(P), P[:, 2] - (-0.012 + np.abs(P[:, 0]) * 0.42), 0.012), P[:, 1] - 0.17, 0.02), k=0)
    s.add(ell(chin, drop), k=0.03)
    s.cut(ell((0, -0.04, 0.0), (0.056, 0.08, 0.02)), k=0.012)  # room for the smile
    s.disp(lambda P: 0.0018 * np.sin(np.arctan2(P[:, 0], P[:, 1] - 0.19) * 44))
    s.add(mirror(ell((0.03, -0.012, 0.03), (0.036, 0.017, 0.015), rot=(0, 14, 0))), k=0.006)  # the mustache on top
    return s.build()


def beard():
    return _beard(0.012, (0, -0.015, -0.085), (0.085, 0.05, 0.05))


def fullbeard():
    return _beard(0.026, (0, -0.02, -0.12), (0.135, 0.075, 0.11))


HAIRS = {f"hair_{f.__name__}": f for f in [short, buzz, long, ponytail, bun, afro, mohawk, curly, spiky, pigtails, bob, pompadour]}
