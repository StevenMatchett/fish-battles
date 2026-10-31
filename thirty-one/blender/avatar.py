"""Avatar heads (one per species) and seated bodies (one per outfit) -> heads.glb, bodies.glb.

Head frame: origin at the neck joint, cranium sphere centered at (0,0,0.2) r=0.2, front = -Y.
Every head carries anchors <key>__Hat, __Face (glasses), __Mouth (facial hair / mouth items).
Tinted materials: Skin (main fur/skin), Skin2 (markings), Hair (human brows).

Body frame: origin on the floor under the seat center (chair seat top z=0.44), front = -Y.
Bodies carry <key>__Neck (head + neckwear go here), <key>__Cards (held cards) and two
animated child meshes <key>__ArmL / __ArmR pivoting at the shoulders.
Tinted materials: Skin (hands/neck), Shirt, Trim, Pants.
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

C = (0, 0, 0.2)  # cranium center
R = 0.2


def head_mats():
    mat("Skin", "#f1c19c", rough=0.75)
    mat("Skin2", "#fbfaf5", rough=0.75)
    mat("Eye", "#ffffff", rough=0.25)
    mat("Pupil", "#1b1a22", rough=0.2)
    mat("Shine", "#ffffff", rough=0.1, emit="#ffffff", emit_strength=0.6)
    mat("Nose", "#2b2228", rough=0.35)
    mat("Mouth", "#5a1e2a", rough=0.5)
    mat("Cheek", "#f2929f", rough=0.8)
    mat("Brow", "#2c2420", rough=0.8)
    mat("Hair", "#3d2618", rough=0.8)
    mat("Beak", "#f2a33a", rough=0.5)
    mat("Tooth", "#fffdf6", rough=0.3)
    mat("Tongue", "#e86a7d", rough=0.5)
    mat("White", "#f5f2ea", rough=0.75)


def cranium(b, sc=(1.0, 0.95, 0.97), z=0.2, m="Skin"):
    b.sphere(m, (0, 0, z), (R * sc[0], R * sc[1], R * sc[2]), seg=22, rings=14)


def eyes(b, x=0.072, y=-0.158, z=0.225, r=0.048, pr=0.55, tall=1.12):
    for s in (1, -1):
        b.sphere("Eye", (s * x, y, z), (r, r * 0.7, r * tall), seg=14, rings=10)
        b.sphere("Pupil", (s * x, y - r * 0.6, z - r * 0.05), (r * pr, r * 0.32, r * pr * tall), seg=12, rings=8)
        b.sphere("Shine", (s * x + r * 0.2, y - r * 0.86, z + r * 0.3), r * 0.17, seg=6, rings=4)


def smile(b, y=-0.188, z=0.105, w=0.045):
    # A little curved smile made of three squashed beads.
    b.sphere("Mouth", (0, y, z - 0.008), (w * 0.5, 0.012, 0.016), seg=10, rings=6)
    b.sphere("Tongue", (0, y - 0.004, z - 0.013), (w * 0.28, 0.008, 0.007), seg=8, rings=5)
    for s in (1, -1):
        b.limb("Mouth", (s * w * 0.45, y + 0.002, z - 0.006), (s * w * 0.95, y + 0.008, z + 0.012), 0.008, 0.006, seg=6)


def whiskers(b, y, z, spread=0.16):
    for s in (1, -1):
        for dz in (0.012, -0.012):
            b.limb("Brow", (s * 0.05, y, z), (s * spread, y - 0.02, z + dz * 3), 0.004, 0.002, seg=4)


def anchors(root, hat=(0.33, 1.0), face=(-0.2, 0.225, 1.0), mouth=(-0.19, 0.1, 1.0), hat_y=0.0, hat_tilt=-6):
    anchor(root, "Hat", (0, hat_y, hat[0]), hat[1], rot=(hat_tilt, 0, 0))
    anchor(root, "Face", (0, face[0], face[1]), face[2])
    anchor(root, "Mouth", (0, mouth[0], mouth[1]), mouth[2])


def done(b, **kw):
    root = b.build()
    anchors(root, **kw)
    return root


# ------------------------------------------------------------------ heads
def human():
    head_mats()
    b = B("h")
    cranium(b)
    eyes(b)
    for s in (1, -1):
        b.sphere("Skin", (s * 0.195, 0.0, 0.2), (0.035, 0.05, 0.065), seg=10, rings=6)
        b.sphere("Cheek", (s * 0.112, -0.152, 0.145), (0.034, 0.014, 0.022), seg=8, rings=5)
        b.rbox("Hair", (s * 0.074, -0.181, 0.293), (0.07, 0.02, 0.02), r=0.008, rot=(0, s * -8, 0))
    b.sphere("Skin", (0, -0.2, 0.17), (0.03, 0.03, 0.034), seg=10, rings=6)
    smile(b)
    return done(b)


def cat():
    head_mats()
    b = B("h")
    cranium(b, (1.05, 0.95, 0.92))
    eyes(b, y=-0.152, r=0.05)
    for s in (1, -1):
        b.cone("Skin", (s * 0.12, 0.0, 0.345), 0.075, 0.004, 0.15, rot=(0, s * 18, 0), seg=4, sc=(1, 0.5, 1))
        b.cone("Skin2", (s * 0.118, -0.018, 0.338), 0.045, 0.003, 0.1, rot=(0, s * 18, 0), seg=4, sc=(1, 0.3, 1))
        b.sphere("Skin2", (s * 0.032, -0.178, 0.12), (0.045, 0.035, 0.035), seg=10, rings=6)
    b.sphere("Skin2", (0, -0.165, 0.09), (0.035, 0.03, 0.025), seg=8, rings=5)
    b.sphere("Cheek", (0, -0.212, 0.148), (0.022, 0.014, 0.016), seg=8, rings=5)
    whiskers(b, -0.205, 0.125)
    return done(b, mouth=(-0.215, 0.1, 1.0), hat=(0.31, 1.03))


def dog():
    head_mats()
    b = B("h")
    cranium(b)
    eyes(b, y=-0.155, z=0.235)
    b.sphere("Skin2", (0, -0.19, 0.125), (0.085, 0.085, 0.068), seg=14, rings=8)
    b.sphere("Nose", (0, -0.272, 0.15), (0.038, 0.026, 0.028), seg=10, rings=6)
    b.sphere("Shine", (0.012, -0.29, 0.162), 0.008, seg=6, rings=4)
    b.sphere("Tongue", (0.02, -0.25, 0.075), (0.022, 0.012, 0.03), seg=8, rings=5)
    for s in (1, -1):
        b.sphere("Skin2", (s * 0.195, 0.01, 0.22), (0.045, 0.075, 0.13), rot=(0, s * 22, 0), seg=10, rings=8)
    return done(b, mouth=(-0.262, 0.1, 1.0))


def bear():
    head_mats()
    b = B("h")
    cranium(b, (1.08, 1.0, 0.95))
    eyes(b, x=0.078, y=-0.165, z=0.235, r=0.042)
    for s in (1, -1):
        b.sphere("Skin", (s * 0.15, 0.02, 0.36), (0.065, 0.035, 0.06), seg=12, rings=8)
        b.sphere("Skin2", (s * 0.15, -0.006, 0.358), (0.038, 0.012, 0.035), seg=10, rings=6)
    b.sphere("Skin2", (0, -0.18, 0.13), (0.085, 0.06, 0.06), seg=12, rings=8)
    b.sphere("Nose", (0, -0.24, 0.15), (0.034, 0.022, 0.024), seg=10, rings=6)
    smile(b, y=-0.232, z=0.1, w=0.03)
    return done(b, mouth=(-0.235, 0.09, 1.0), hat=(0.33, 1.06))


def fox():
    head_mats()
    b = B("h")
    cranium(b, (1.0, 0.95, 0.93))
    eyes(b, y=-0.15, z=0.235, r=0.046)
    for s in (1, -1):
        b.cone("Skin", (s * 0.12, 0.02, 0.36), 0.08, 0.004, 0.2, rot=(0, s * 16, 0), seg=4, sc=(1, 0.45, 1))
        b.cone("Skin2", (s * 0.118, 0.0, 0.35), 0.048, 0.003, 0.14, rot=(0, s * 16, 0), seg=4, sc=(1, 0.3, 1))
        b.sphere("Skin2", (s * 0.13, -0.09, 0.1), (0.07, 0.06, 0.06), seg=10, rings=6)
    b.limb("Skin2", (0, -0.12, 0.13), (0, -0.29, 0.125), 0.075, 0.02, seg=10, smooth=True)
    b.sphere("Skin2", (0, -0.15, 0.125), (0.075, 0.05, 0.06), seg=10, rings=6)
    b.sphere("Nose", (0, -0.295, 0.13), (0.024, 0.02, 0.02), seg=8, rings=5)
    return done(b, mouth=(-0.255, 0.095, 1.0), hat=(0.32, 1.0))


def bunny():
    head_mats()
    b = B("h")
    cranium(b)
    eyes(b, y=-0.155, r=0.05)
    for s in (1, -1):
        b.sphere("Skin", (s * 0.075, 0.03, 0.5), (0.05, 0.028, 0.17), rot=(0, s * 12, 0), seg=12, rings=8)
        b.sphere("Skin2", (s * 0.072, 0.008, 0.5), (0.03, 0.012, 0.13), rot=(0, s * 12, 0), seg=10, rings=6)
        b.sphere("Skin", (s * 0.035, -0.178, 0.125), (0.04, 0.032, 0.032), seg=10, rings=6)
        b.rbox("Tooth", (s * 0.011, -0.19, 0.088), (0.02, 0.01, 0.03), r=0.004)
    b.sphere("Skin2", (0, -0.21, 0.155), (0.02, 0.014, 0.014), seg=8, rings=5)
    whiskers(b, -0.2, 0.13, 0.15)
    return done(b, mouth=(-0.205, 0.1, 1.0))


def frog():
    head_mats()
    b = B("h")
    b.sphere("Skin", (0, 0, 0.16), (0.235, 0.2, 0.15), seg=22, rings=12)
    b.sphere("Skin2", (0, -0.1, 0.06), (0.17, 0.1, 0.06), seg=14, rings=8)
    for s in (1, -1):
        b.sphere("Skin", (s * 0.105, -0.06, 0.29), 0.075, seg=14, rings=10)
        b.sphere("Eye", (s * 0.105, -0.1, 0.3), (0.06, 0.045, 0.062), seg=14, rings=10)
        b.sphere("Pupil", (s * 0.105, -0.142, 0.3), (0.035, 0.012, 0.022), seg=10, rings=6)
        b.sphere("Shine", (s * 0.105 + 0.015, -0.148, 0.315), 0.009, seg=6, rings=4)
        b.sphere("Cheek", (s * 0.16, -0.13, 0.13), (0.03, 0.014, 0.02), seg=8, rings=5)
    b.limb("Mouth", (-0.15, -0.168, 0.118), (0.15, -0.168, 0.118), 0.008, 0.008, seg=6)
    for s in (1, -1):
        b.limb("Mouth", (s * 0.15, -0.168, 0.118), (s * 0.18, -0.15, 0.135), 0.008, 0.006, seg=6)
    return done(b, hat=(0.3, 1.05), face=(-0.152, 0.3, 1.05), mouth=(-0.178, 0.1, 1.15), hat_y=0.02)


def pig():
    head_mats()
    b = B("h")
    cranium(b, (1.05, 0.97, 0.95))
    eyes(b, y=-0.158, z=0.245, r=0.042)
    b.cone("Skin2", (0, -0.2, 0.15), 0.065, 0.065, 0.07, rot=(90, 0, 0), seg=16, smooth=True, sc=(1, 0.8, 1))
    for s in (1, -1):
        b.sphere("Nose", (s * 0.022, -0.236, 0.15), (0.012, 0.006, 0.02), seg=8, rings=5)
        b.cone("Skin2", (s * 0.13, -0.03, 0.35), 0.06, 0.004, 0.11, rot=(-30, s * 30, 0), seg=4, sc=(1, 0.35, 1))
        b.sphere("Cheek", (s * 0.12, -0.15, 0.13), (0.03, 0.012, 0.02), seg=8, rings=5)
    smile(b, y=-0.18, z=0.075, w=0.035)
    return done(b, mouth=(-0.22, 0.07, 1.0))


def panda():
    head_mats()
    b = B("h")
    cranium(b, (1.06, 1.0, 0.95))
    for s in (1, -1):
        b.sphere("Skin2", (s * 0.15, 0.02, 0.36), (0.065, 0.035, 0.06), seg=12, rings=8)
        b.sphere("Skin2", (s * 0.078, -0.15, 0.218), (0.06, 0.035, 0.075), rot=(0, s * -25, 0), seg=12, rings=8)
    eyes(b, x=0.078, y=-0.168, z=0.225, r=0.04)
    b.sphere("Skin", (0, -0.175, 0.13), (0.075, 0.055, 0.055), seg=12, rings=8)
    b.sphere("Nose", (0, -0.228, 0.15), (0.03, 0.02, 0.02), seg=10, rings=6)
    smile(b, y=-0.222, z=0.105, w=0.028)
    return done(b, mouth=(-0.225, 0.095, 1.0), hat=(0.33, 1.05))


def raccoon():
    head_mats()
    b = B("h")
    cranium(b, (1.04, 0.95, 0.93))
    for s in (1, -1):
        b.sphere("Skin2", (s * 0.08, -0.145, 0.225), (0.075, 0.04, 0.05), rot=(0, s * 12, 0), seg=12, rings=8)
        b.cone("Skin", (s * 0.13, 0.02, 0.35), 0.07, 0.006, 0.13, rot=(0, s * 20, 0), seg=4, sc=(1, 0.45, 1))
        b.cone("White", (s * 0.128, 0.002, 0.343), 0.04, 0.004, 0.09, rot=(0, s * 20, 0), seg=4, sc=(1, 0.3, 1))
    eyes(b, x=0.078, y=-0.165, r=0.042)
    b.limb("White", (0, -0.12, 0.13), (0, -0.25, 0.125), 0.07, 0.025, seg=10, smooth=True)
    b.sphere("Nose", (0, -0.255, 0.13), (0.024, 0.02, 0.02), seg=8, rings=5)
    whiskers(b, -0.215, 0.12, 0.17)
    return done(b, mouth=(-0.235, 0.095, 1.0))


def owl():
    head_mats()
    b = B("h")
    cranium(b, (1.05, 0.95, 1.0))
    for s in (1, -1):
        b.sphere("Skin2", (s * 0.08, -0.14, 0.22), (0.085, 0.04, 0.085), seg=14, rings=8)
        b.cone("Skin", (s * 0.13, 0.0, 0.37), 0.05, 0.004, 0.1, rot=(0, s * 32, 0), seg=5, sc=(1, 0.5, 1))
    eyes(b, x=0.08, y=-0.17, z=0.225, r=0.058, pr=0.6, tall=1.0)
    b.cone("Beak", (0, -0.2, 0.155), 0.03, 0.002, 0.07, rot=(160, 0, 0), seg=6, sc=(1, 0.8, 1))
    b.cone("Skin2", (0, -0.17, 0.31), 0.03, 0.002, 0.06, rot=(-20, 0, 0), seg=4)
    return done(b, mouth=(-0.205, 0.1, 1.0), hat=(0.34, 1.04))


def monkey():
    head_mats()
    b = B("h")
    cranium(b)
    for s in (1, -1):
        b.sphere("Skin2", (s * 0.065, -0.145, 0.225), (0.07, 0.05, 0.07), seg=12, rings=8)
        b.sphere("Skin", (s * 0.21, 0.02, 0.22), (0.03, 0.07, 0.075), seg=12, rings=8)
        b.sphere("Skin2", (s * 0.228, 0.01, 0.22), (0.012, 0.045, 0.05), seg=10, rings=6)
        b.sphere("Nose", (s * 0.014, -0.232, 0.15), (0.008, 0.005, 0.006), seg=6, rings=4)
    b.sphere("Skin2", (0, -0.17, 0.13), (0.1, 0.065, 0.07), seg=14, rings=8)
    eyes(b, x=0.065, y=-0.168, r=0.044)
    smile(b, y=-0.23, z=0.11, w=0.04)
    return done(b, mouth=(-0.232, 0.1, 1.0))


def lion():
    head_mats()
    b = B("h")
    n = 16
    for i in range(n):
        a = 2 * math.pi * i / n
        b.sphere("Skin2", (math.cos(a) * 0.205, 0.04, 0.2 + math.sin(a) * 0.215), (0.085, 0.07, 0.085), seg=10, rings=6)
    b.sphere("Skin2", (0, 0.07, 0.2), (0.22, 0.12, 0.23), seg=14, rings=8)
    cranium(b, (1.0, 0.95, 0.97))
    for s in (1, -1):
        b.sphere("Skin", (s * 0.14, -0.02, 0.36), (0.05, 0.03, 0.045), seg=10, rings=6)
        b.sphere("Skin", (s * 0.03, -0.18, 0.125), (0.045, 0.035, 0.035), seg=10, rings=6)
    eyes(b, y=-0.158, z=0.235, r=0.045)
    b.cone("Nose", (0, -0.215, 0.155), 0.03, 0.004, 0.035, rot=(180, 0, 0), seg=3, sc=(1, 0.6, 1))
    whiskers(b, -0.205, 0.125)
    return done(b, mouth=(-0.215, 0.1, 1.0), hat=(0.39, 1.18))


def mouse():
    head_mats()
    b = B("h")
    cranium(b, (1.0, 0.95, 0.95))
    for s in (1, -1):
        b.sphere("Skin", (s * 0.165, 0.03, 0.36), (0.1, 0.025, 0.1), rot=(0, s * -15, 0), seg=16, rings=8)
        b.sphere("Skin2", (s * 0.163, 0.012, 0.36), (0.07, 0.008, 0.07), rot=(0, s * -15, 0), seg=14, rings=6)
    eyes(b, y=-0.155, r=0.044)
    b.sphere("Skin", (0, -0.19, 0.14), (0.06, 0.08, 0.05), seg=12, rings=8)
    b.sphere("Skin2", (0, -0.267, 0.15), 0.022, seg=8, rings=5)
    whiskers(b, -0.23, 0.14, 0.17)
    return done(b, mouth=(-0.235, 0.105, 1.0))


HEADS = {f"head_{f.__name__}": f for f in [human, cat, dog, bear, fox, bunny, frog, pig, panda, raccoon, owl, monkey, lion, mouse]}


# ------------------------------------------------------------------ bodies
TORSO = ((0, 0.02, 0.665), (0.205, 0.15, 0.225))
SHOULDER = 0.225
SH_Z = 0.785


def body_mats():
    mat("Skin", "#f1c19c", rough=0.75)
    mat("Shirt", "#3a6fd8", rough=0.8)
    mat("Trim", "#f6f4ee", rough=0.8)
    mat("Pants", "#1f2026", rough=0.85)
    mat("Shoe", "#3b2a22", rough=0.6)
    mat("White", "#f5f2ea", rough=0.75)
    mat("Gold", "#e7b53a", rough=0.3, metal=0.8)
    mat("Dark", "#26252b", rough=0.7)


def torso_ring_r(z):
    """Ellipsoid cross-section semi-axes at height z (for stripes / bands)."""
    (cx, cy, cz), (a, b_, c) = TORSO
    k = max(0.0, 1 - ((z - cz) / c) ** 2) ** 0.5
    return a * k, b_ * k, cy


def band(b, m, z, th=0.014, out=0.004):
    a, bb, cy = torso_ring_r(z)
    b.ellipse_sweep(m, a, bb, [(out, -th), (out + th * 0.8, 0), (out, th), (-0.01, 0)], seg=32, loc=(0, cy, z))


def torso(b, m="Shirt", shoulders=None, hips="Pants"):
    (loc, sc) = TORSO
    b.sphere(m, loc, sc, seg=22, rings=14)
    for s in (1, -1):
        b.sphere(shoulders or m, (s * 0.165, 0.02, SH_Z - 0.005), (0.08, 0.075, 0.07), seg=12, rings=8)
    b.sphere(hips, (0, 0.03, 0.5), (0.19, 0.15, 0.09), seg=16, rings=8)


def neck(b):
    b.limb("Skin", (0, 0.0, 0.83), (0, 0.0, 0.93), 0.055, 0.05, seg=12, smooth=True)


STANCE = {'standing': False}  # body builders run twice: seated (the table) and standing (the podium)


def legs(b, m="Pants"):
    if STANCE['standing']:
        # straight legs down to the floor (same hips/torso, so every head and accessory fits)
        for s in (1, -1):
            x = s * 0.1
            b.limb(m, (x, 0.02, 0.5), (x, 0.0, 0.27), 0.08, 0.068, seg=12, smooth=True)
            b.sphere(m, (x, 0.0, 0.27), 0.068, seg=12, rings=8)
            b.limb(m, (x, 0.0, 0.27), (x, 0.0, 0.09), 0.064, 0.056, seg=12, smooth=True)
            b.rbox("Shoe", (x, -0.045, 0.045), (0.115, 0.21, 0.09), r=0.04)
        return
    for s in (1, -1):
        x = s * 0.095
        b.limb(m, (x, 0.0, 0.48), (x, -0.36, 0.47), 0.078, 0.07, seg=12, smooth=True)
        b.sphere(m, (x, -0.37, 0.465), 0.07, seg=12, rings=8)
        b.limb(m, (x, -0.38, 0.46), (x, -0.4, 0.1), 0.062, 0.055, seg=12, smooth=True)
        b.rbox("Shoe", (x, -0.45, 0.05), (0.11, 0.2, 0.09), r=0.04)


def arm(side, sleeve="Shirt", fore="Shirt", cuff=None):
    """Arm in shoulder-local coordinates (+X side = character's left), resting forward to hold cards."""
    s = side
    b = B("arm")
    sh = (s * SHOULDER, 0.02, SH_Z)
    def P(x, y, z):
        return (sh[0] + s * x, sh[1] + y, sh[2] + z)
    el = P(0.04, -0.12, -0.16)
    wr = P(-0.1, -0.31, -0.02)
    b.sphere(sleeve, P(0, 0, 0), 0.068, seg=12, rings=8)
    b.limb(sleeve, P(0, 0, 0), el, 0.064, 0.056, seg=12, smooth=True)
    b.sphere(fore, el, 0.056, seg=10, rings=6)
    b.limb(fore, el, wr, 0.054, 0.046, seg=12, smooth=True)
    if cuff:
        b.limb(cuff, P(-0.085, -0.288, -0.035), P(-0.1, -0.31, -0.02), 0.052, 0.052, seg=12, smooth=True)
    b.sphere("Skin", P(-0.115, -0.33, -0.01), (0.05, 0.055, 0.045), seg=12, rings=8)
    b.sphere("Skin", P(-0.145, -0.31, 0.02), (0.02, 0.02, 0.028), seg=8, rings=5)
    return b, sh


def body_base(sleeve="Shirt", fore="Shirt", cuff=None, legs_m="Pants"):
    body_mats()
    return B("b")


def finish_body(b, sleeve="Shirt", fore="Shirt", cuff=None, legs_m="Pants"):
    neck(b)
    legs(b, legs_m)
    root = b.build()
    for s, nm in ((1, "ArmL"), (-1, "ArmR")):
        ab, sh = arm(s, sleeve, fore, cuff)
        child(root, nm, ab, sh)
    anchor(root, "Neck", (0, 0, 0.9))
    anchor(root, "Cards", (0, -0.37, 0.83))
    return root


def tee():
    b = body_base()
    torso(b)
    b.torus("Trim", 0.065, 0.014, loc=(0, 0.0, 0.858), rot=(8, 0, 0), seg=20, rseg=6)
    b.rbox("Trim", (0.085, -0.128, 0.73), (0.06, 0.02, 0.06), r=0.01, rot=(-20, 0, 0))
    return finish_body(b, sleeve="Shirt", fore="Skin")


def tank():
    b = body_base()
    torso(b, shoulders="Skin")
    for s in (1, -1):
        b.limb("Trim", (s * 0.1, -0.11, 0.78), (s * 0.12, 0.13, 0.78), 0.016, 0.016, seg=6, smooth=True)
    band(b, "Trim", 0.79, th=0.01)
    return finish_body(b, sleeve="Skin", fore="Skin")


def hoodie():
    b = body_base()
    torso(b)
    b.torus("Shirt", 0.095, 0.042, loc=(0, 0.06, 0.86), rot=(-18, 0, 0), seg=20, rseg=8)
    b.sphere("Shirt", (0, 0.13, 0.84), (0.13, 0.06, 0.1), seg=14, rings=8)
    b.rbox("Trim", (0, -0.14, 0.56), (0.2, 0.03, 0.085), r=0.02, rot=(-12, 0, 0))
    for s in (1, -1):
        b.limb("Trim", (s * 0.03, -0.1, 0.84), (s * 0.034, -0.16, 0.71), 0.007, 0.007, seg=5)
        b.sphere("Trim", (s * 0.034, -0.162, 0.705), 0.013, seg=6, rings=4)
    band(b, "Trim", 0.485, th=0.02)
    return finish_body(b, cuff="Trim")


def _shell(b, m, keep, loc, sc, seg=22, rings=14):
    b.shell(m, loc, sc, keep, seg=seg, rings=rings)


def _vneck(x, y, z):
    return not (y < -0.25 and z > -0.05 + 2.2 * abs(x))


def vest():
    b = body_base()
    (loc, sc) = TORSO
    torso(b, m="Trim", shoulders="Trim")
    _shell(b, "Shirt", _vneck, loc, (sc[0] + 0.008, sc[1] + 0.008, sc[2] - 0.01))
    for i in range(3):
        b.sphere("Gold", (0, -0.165, 0.6 - i * 0.055 + 0.03), 0.012, seg=8, rings=5)
    b.rbox("Dark", (0, -0.15, 0.71), (0.012, 0.01, 0.01), r=0.002)
    band(b, "Shirt", 0.5, th=0.016)
    return finish_body(b, sleeve="Trim", fore="Trim", cuff="White")


def suit():
    b = body_base()
    (loc, sc) = TORSO
    torso(b, m="White", shoulders="Shirt")
    _shell(b, "Shirt", lambda x, y, z: not (y < -0.25 and z > -0.25 + 2.0 * abs(x)), loc, (sc[0] + 0.01, sc[1] + 0.01, sc[2] - 0.005))
    for s in (1, -1):
        b.blade("Trim", (s * 0.03, -0.15, 0.6), (s * 0.1, -0.11, 0.82), 0.03, 0.008, ref=(0, 1, 0))
        b.rbox("Trim", (s * -0.11, -0.12, 0.74), (0.05, 0.02, 0.025), r=0.006, rot=(-25, 0, 0)) if s > 0 else None
    b.sphere("Dark", (0, -0.165, 0.55), 0.012, seg=8, rings=5)
    b.blade("Shirt", (0, 0.16, 0.48), (0, 0.17, 0.62), 0.004, 0.004)
    return finish_body(b, cuff="White")


def hawaiian():
    b = body_base()
    torso(b)
    import random as _r
    rnd = _r.Random(31)
    (cx, cy, cz), (a, bb, c) = TORSO
    for i in range(26):
        th = rnd.uniform(0, 2 * math.pi)
        zz = rnd.uniform(-0.75, 0.7)
        k = (1 - zz * zz) ** 0.5
        p = (cx + a * k * math.cos(th), cy + bb * k * math.sin(th), cz + c * zz)
        n = Vector((math.cos(th) * k / a, math.sin(th) * k / bb, zz / c)).normalized()
        for j in range(5):
            ang = 2 * math.pi * j / 5
            t1 = n.cross(Vector((0, 0, 1))).normalized()
            t2 = n.cross(t1)
            off = (t1 * math.cos(ang) + t2 * math.sin(ang)) * 0.018
            q = Vector(p) + off + n * 0.002
            b.sphere("Trim", tuple(q), 0.013, seg=6, rings=4)
        b.sphere("White", tuple(Vector(p) + n * 0.006), 0.008, seg=6, rings=4)
    for s in (1, -1):
        b.poly("Shirt", [(0, 0), (s * 0.07, -0.04), (s * 0.06, 0.03)], 0.012, loc=(s * 0.02, -0.1, 0.83), rot=(-30, 0, 0))
    return finish_body(b, sleeve="Shirt", fore="Skin")


def overalls():
    b = body_base()
    torso(b, m="Trim", hips="Shirt")
    b.rbox("Shirt", (0, -0.135, 0.63), (0.2, 0.05, 0.2), r=0.02, rot=(-8, 0, 0))
    b.rbox("Shirt", (0, -0.163, 0.65), (0.08, 0.008, 0.06), r=0.006, rot=(-8, 0, 0))
    for s in (1, -1):
        b.limb("Shirt", (s * 0.08, -0.15, 0.72), (s * 0.11, -0.05, 0.86), 0.018, 0.018, seg=6, smooth=True)
        b.limb("Shirt", (s * 0.11, -0.05, 0.86), (s * 0.1, 0.16, 0.66), 0.018, 0.018, seg=6, smooth=True)
        b.sphere("Gold", (s * 0.08, -0.165, 0.71), 0.016, seg=8, rings=5)
    band(b, "Shirt", 0.53, th=0.04, out=0.002)
    return finish_body(b, sleeve="Trim", fore="Skin", legs_m="Shirt")


def sweater():
    b = body_base()
    torso(b)
    for z in (0.56, 0.64, 0.72):
        band(b, "Trim", z, th=0.016)
    b.limb("Shirt", (0, 0.0, 0.82), (0, 0.0, 0.89), 0.075, 0.07, seg=14, smooth=True)
    b.torus("Shirt", 0.07, 0.018, loc=(0, 0, 0.89), seg=18, rseg=6)
    return finish_body(b, cuff="Trim")


def jersey():
    b = body_base()
    torso(b)
    for s in (1, -1):
        b.blade("Trim", (s * 0.2, 0.02, 0.5), (s * 0.18, 0.02, 0.78), 0.012, 0.03, ref=(0, 1, 0))
    b.torus("Trim", 0.066, 0.016, loc=(0, 0.0, 0.858), rot=(8, 0, 0), seg=20, rseg=6)
    text_mesh(b, "Trim", "31", (0, 0.17, 0.68), 0.17, rot=(90, 0, 180), extrude=0.008)
    text_mesh(b, "Trim", "31", (0.08, -0.152, 0.72), 0.06, rot=(80, 0, 0), extrude=0.005)
    return finish_body(b, sleeve="Shirt", fore="Skin", cuff=None)


BODIES = {f"body_{f.__name__}": f for f in [tee, hoodie, vest, suit, hawaiian, overalls, sweater, tank, jersey]}


def _standing(fn):
    def build():
        STANCE['standing'] = True
        try:
            return fn()
        finally:
            STANCE['standing'] = False
    return build


# body_<outfit>_stand: the same outfits standing up (podium)
BODIES_STAND = {f"{k}_stand": _standing(f) for k, f in BODIES.items()}

if __name__ == "__main__":
    run_group("heads", HEADS)
    run_group("bodies", BODIES)
    run_group("bodies_stand", BODIES_STAND)
