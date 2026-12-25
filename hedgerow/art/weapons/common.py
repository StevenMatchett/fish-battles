"""Shared fittings for the invented firearms (outside shapes only). Origin = trigger hand, barrel to -z."""
import math
import kit
from kit import *
PI = math.pi
META = {
    'warden': dict(sight=0.106, muzzle=-0.78, muzzleY=0.05, fore=[0, 0.0, -0.36]),
    'wasp': dict(sight=0.1, muzzle=-0.46, muzzleY=0.045, fore=[0, -0.05, -0.2]),
    'anvil': dict(sight=0.15, muzzle=-0.88, muzzleY=0.055, fore=[0, -0.02, -0.34]),
    'knocker': dict(sight=0.098, muzzle=-0.68, muzzleY=0.052, fore=[0, -0.005, -0.33]),
    'heron': dict(sight=0.13, muzzle=-0.92, muzzleY=0.052, fore=[0, -0.005, -0.36], scope=True),
    'pip': dict(sight=0.078, muzzle=-0.2, muzzleY=0.047, fore=[0.0, -0.05, 0.0]),
}
last = lambda: kit._objs[-1]


def guard(name, z0, z1, y0, y1, w=0.011, t=0.0024, mat='blued', **kw):
    """Flat bow from (z0,y0) down to y1 and back up at z1 (z0 is the front)."""
    pts = [(0, y0, z0), (0, (y0 + y1 * 2) / 3, z0 + 0.001), (0, y1, z0 + 0.012), (0, y1 - 0.0015, (z0 + z1) / 2), (0, y1, z1 - 0.012), (0, (y0 + y1 * 2) / 3, z1 - 0.001), (0, y0, z1)]
    return sweep(name, mat, pts, w, t, smooth=5, **kw)


def trigger(z, y, h=0.024, w=0.0062):
    return sweep('trigger', 'bright', [(0, y, z + 0.002), (0, y - h * 0.35, z - 0.0005), (0, y - h * 0.7, z), (0, y - h, z - 0.0045)], w, 0.0042, smooth=4, grp='trigger', b=0.0014)


def tube_ring(name, mat, z0, z1, r0, r1, at, seg=32, **kw):
    """A short tube with real wall thickness."""
    return lathe(name, mat, [(z0, r0), (z0, r1), (z1, r1), (z1, r0), (z0, r0)], seg=seg, at=at, b=kw.pop('b', 0.0006), **kw)


def ring_sight(sight, z, rin, base_y, grp='body'):
    """Aperture ring on a post with a windage drum."""
    tube_ring('rear ring', 'phos', -0.0028, 0.0028, rin, rin + 0.0026, (0, sight, z), grp=grp, tex=1.5)
    h = sight - rin - 0.001 - base_y
    prism('rear post', 'phos', [(z - 0.008, base_y), (z - 0.0028, base_y + h), (z + 0.0028, base_y + h), (z + 0.009, base_y)], 0.013, grp=grp, tex=1.3)
    lathe('windage drum', 'phos', [(0, 0), (0, 0.0062), (0.0085, 0.0062), (0.0085, 0.0035), (0.0098, 0.003), (0.0098, 0)], seg=24, at=(0.0065, base_y + h * 0.42, z), axis='x', grp=grp, detail='knurl', tex=1.4)


def post_sight(sight, z, base_y, w=0.0034, ears=0.0105, ear_h=0.006, hood=False, ear_t=0.0022, zl=0.013):
    prism('front post', 'black', [(z - 0.004, base_y), (z - 0.0022, sight), (z + 0.0012, sight), (z + 0.006, base_y)], w, b=0.0003, bseg=1)
    prism('front base', 'phos', [(z - 0.014, base_y - 0.004), (z - 0.009, base_y + 0.004), (z + 0.009, base_y + 0.004), (z + 0.016, base_y - 0.004)], ears * 2 + ear_t, b=0.0012)
    if hood:
        tube_ring('front hood', 'phos', -zl / 2, zl / 2, ears, ears + ear_t, (0, sight, z), b=0.0005)
        prism('hood foot', 'phos', [(z - zl / 2, base_y), (z - zl / 2 + 0.001, sight - ears), (z + zl / 2 - 0.001, sight - ears), (z + zl / 2, base_y)], 0.007, b=0.0006)
    else:
        for s in (-1, 1):   # stout wings, tapered in side view and splayed at the top
            prism('front ear', 'phos', [(z - 0.0135, base_y), (z - 0.006, sight + ear_h, 0.003), (z + 0.004, sight + ear_h, 0.003), (z + 0.0135, base_y)], ear_t + 0.0006, x=s * (ears + 0.0008), b=0.0009, tex=1.2)


def swivel(z, y, r=0.012, x=0, grp='body'):
    sweep('swivel', 'phos', [(x - r, y, z), (x - r, y - 0.008, z), (x - r * 0.6, y - 0.013, z), (x + r * 0.6, y - 0.013, z), (x + r, y - 0.008, z), (x + r, y, z)], 0.0016, smooth=3, seg=8, up=(0, 0, 1), grp=grp)
    lathe('swivel boss', 'phos', [(-r - 0.002, 0), (-r - 0.002, 0.0036), (r + 0.002, 0.0036), (r + 0.002, 0)], seg=14, at=(x, y + 0.001, z), axis='x', grp=grp)


def rounds(z, y, grp='mag', n=1, r=0.0058, L=0.056):
    """The top cartridges showing in a magazine's mouth."""
    for i in range(n):
        x, yy = 0.0036 * (-1) ** i, y + 0.0045 - i * 0.0055
        lathe('case', 'brass', [(-L * 0.1, r * 0.62), (-L * 0.02, r * 0.66), (L * 0.06, r), (L * 0.47, r), (L * 0.475, r * 0.82), (L * 0.49, r * 0.82), (L * 0.492, r * 1.02), (L * 0.52, r * 1.02), (L * 0.52, 0)], seg=16, at=(x, yy, z), grp=grp, b=0.0003, tex=0.7)
        lathe('bullet', 'brass', [(-L * 0.48, 0), (-L * 0.46, r * 0.14), (-L * 0.38, r * 0.34), (-L * 0.25, r * 0.55), (-L * 0.09, r * 0.6)], seg=14, at=(x, yy, z), grp=grp, b=0, tint=(1.0, 0.62, 0.42), tex=0.7)


def bore(z0, z1, r, y, grp='body'):
    lathe('bore', 'black', [(z0, r), (z1, r), (z1, 0)], seg=18, at=(0, y, 0), b=0, tex=0.4, flip=True, grp=grp)
