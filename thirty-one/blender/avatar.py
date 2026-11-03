"""Avatar heads (one per species) and bodies (one per outfit, seated and standing) -> heads.glb,
bodies.glb, bodies_stand.glb. Sculpted as distance fields (see sculpt.py).

Head frame: origin at the neck joint, cranium about (0,0,0.2) r=0.2, front = -Y.
Every head carries anchors <key>__Hat, __Face (glasses), __Mouth (facial hair / mouth items), the
eyeballs <key>__EyeL / __EyeR (pivot at their centers: the client aims them) and __Blink (closed
lids, hidden except during a blink).
Tinted materials: Skin (main fur/skin), Skin2 (markings), Hair (human brows), Iris.

Body frame: origin on the floor under the seat center (chair seat top z=0.44), front = -Y.
Bodies carry <key>__Neck (head + neckwear go here), <key>__Cards (held cards) and two
animated child meshes <key>__ArmL / __ArmR pivoting at the shoulders.
Tinted materials: Skin (hands/neck), Shirt, Trim, Pants.
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from sculpt import *

BLUSH = (1.0, 0.87, 0.84)
FUR_BLUSH = (1.0, 0.86, 0.84)
HEAD_LO, HEAD_HI = (-0.3, -0.34, -0.06), (0.3, 0.27, 0.46)
FACE_DETAIL = ell((0, -0.2, 0.17), (0.15, 0.11, 0.16))


def head_mats():
    mat("Skin", "#f1c19c", rough=0.62, sheen=0.35, sheen_rough=0.55)
    mat("Skin2", "#fbfaf5", rough=0.7, sheen=0.5, sheen_rough=0.6)
    mat("Eye", "#f7f5ef", rough=0.18, coat=1.0, coat_rough=0.05)
    mat("Iris", "#5b3a1e", rough=0.2, coat=1.0, coat_rough=0.05)
    mat("IrisRim", "#1d140e", rough=0.25, coat=1.0, coat_rough=0.05)
    mat("Pupil", "#0c0a0f", rough=0.12, coat=1.0, coat_rough=0.05)
    mat("Shine", "#ffffff", rough=0.1, emit="#ffffff", emit_strength=1.4)
    mat("Lash", "#241a17", rough=0.7)
    mat("Mouth", "#47161f", rough=0.6)
    mat("Nose", "#2b2228", rough=0.28, coat=0.5, coat_rough=0.2)
    mat("NosePink", "#e88a98", rough=0.35, coat=0.4, coat_rough=0.2)
    mat("EarPink", "#efa6ad", rough=0.7, sheen=0.4)
    mat("Hair", "#3d2618", rough=0.55, sheen=0.6, sheen_rough=0.4)
    mat("Beak", "#f2a33a", rough=0.38, coat=0.3, coat_rough=0.25)
    mat("Tooth", "#fffdf6", rough=0.25)
    mat("Tongue", "#e86a7d", rough=0.4)
    mat("White", "#f5f2ea", rough=0.75, sheen=0.5)


def new_head(lo=HEAD_LO, hi=HEAD_HI, tris=5600):
    head_mats()
    s = Sculpt("h", "Skin", lo, hi, voxel=0.0028, tris=tris)
    s.detail = [FACE_DETAIL]
    return s


def eye_site(s, x, y, z, r, w=None, h=None, tilt=4.0, lid=1.17):
    """A socket: a lid mound on the face, with an almond opening carved down to the eyeball's surface
    (the hole stays flush with the ball, so there's no dark cave at the corners)."""
    w = w or r * 0.96
    h = h or r * 0.66
    s.add(mirror(ell((x, y + r * 0.12, z), (r * lid * 1.02, r * lid * 0.95, r * lid))), k=0.018)
    ball = ell((x, y, z), r * 0.97)
    opening = lens((x, 0, z), w, h, tilt=tilt, depth=(y - r * 2.5, y + r * 0.6))
    s.cut(mirror(lambda P: np.maximum(opening(P), -ball(P))), k=0.003, mat="Lash", grow=0.0017)


def eyeballs(root, x, y, z, r, lid_mat="Skin", iris=0.58, pupil=0.27, slit=None):
    """EyeL/EyeR children pivot at the eyeball's center; Blink is the closed lids."""
    def rings(b, m, x0, t0, t1, n):
        prof = []
        for i in range(n + 1):
            t = math.radians(t0 + (t1 - t0) * i / n)
            prof.append((r * math.sin(t), r * math.cos(t)))
        b.lathe(m, prof, seg=24, rot=(90, 0, 0), loc=(x0, y, z), smooth=True, caps=False)
    ti = math.degrees(math.asin(min(0.95, iris)))
    tp = math.degrees(math.asin(pupil))
    for side, nm in ((1, "EyeL"), (-1, "EyeR")):
        x0 = side * x
        b = B("eye")
        if slit:
            rings(b, "Iris", x0, 0.5, ti * 0.9, 5)
            b.sphere("Pupil", (x0, y - r * 0.93, z), (r * slit[0], r * 0.1, r * slit[1]), seg=12, rings=8)
        else:
            rings(b, "Pupil", x0, 0.5, tp, 3)
            rings(b, "Iris", x0, tp, ti * 0.9, 3)
        rings(b, "IrisRim", x0, ti * 0.9, ti, 1)
        rings(b, "Eye", x0, ti, 165, 8)
        b.sphere("Shine", (x0 + r * 0.26, y - r * 0.93, z + r * 0.3), r * 0.15, seg=8, rings=6)
        b.sphere("Shine", (x0 - r * 0.2, y - r * 0.95, z - r * 0.22), r * 0.07, seg=6, rings=4)
        child(root, nm, b, (x0, y, z))
    b = B("lids")
    for side in (1, -1):
        b.shell(lid_mat, (side * x, y, z), (r * 1.09, r * 1.09, r * 1.09), lambda px, py, pz: py < 0.25, seg=22, rings=14)
    child(root, "Blink", b, (0, 0, 0))


def finish(s, eye, hat=(0.33, 1.0), face=(-0.2, 0.225, 1.0), mouth=(-0.19, 0.1, 1.0), hat_y=0.0, hat_tilt=-6, lid_mat="Skin", whisk=None, **kw):
    root = s.build()
    eyeballs(root, *eye, lid_mat=lid_mat, **kw)
    if whisk:
        b = B("whisk")
        y, z, spread = whisk
        for side in (1, -1):
            for dz in (0.016, 0.0, -0.016):
                b.limb("Lash", (side * 0.05, y, z + dz * 0.5), (side * spread * 0.86, y + 0.03, z + dz * 2.2), 0.0024, 0.0009, seg=4)
        child(root, "Whiskers", b, (0, 0, 0))
    anchor(root, "Hat", (0, hat_y, hat[0]), hat[1], rot=(hat_tilt, 0, 0))
    anchor(root, "Face", (0, face[0], face[1]), face[2])
    anchor(root, "Mouth", (0, mouth[0], mouth[1]), mouth[2])
    return root


# ------------------------------------------------------------------ shared face parts
def skull(s, sc=(1.0, 0.95, 0.97), z=0.2, jaw=1.0):
    s.add(ell((0, 0, z), (0.2 * sc[0], 0.2 * sc[1], 0.2 * sc[2])), k=0)
    s.add(ell((0, -0.05, z - 0.085), (0.15 * sc[0] * jaw, 0.13, 0.115)), k=0.05)


def pointy_ear(s, x, y, z, h, w=0.07, lean=0.25, m=None, inner="EarPink", thick=0.38):
    """Flat triangular ear with a hollowed, colored inner."""
    tip = (x + h * lean, y, z + h)
    ear = flat(cap((x, y, z), tip, w, 0.006), thick, y)
    s.add(mirror(ear), m, k=0.022)
    tip2 = (x + h * lean * 0.82, y, z + h * 0.8)
    s.cut(mirror(flat(cap((x, y - w * 0.32, z + h * 0.05), (tip2[0], y - w * 0.32, tip2[2]), w * 0.56, 0.004), thick * 0.7, y - w * 0.32)), k=0.006, mat=inner, grow=0.003)


def round_ear(s, x, y, z, r, m=None, inner="EarPink", thick=0.42):
    s.add(mirror(ell((x, y, z), (r, r * thick, r))), m, k=0.016)
    s.cut(mirror(ell((x, y - r * thick * 0.75, z - r * 0.04), (r * 0.62, r * thick * 0.5, r * 0.62))), k=0.006, mat=inner, grow=0.003)


def snout(s, y, z, w, h, length, m=None, k=0.035):
    """A muzzle from the face out to y."""
    s.add(ell((0, y + length * 0.3, z), (w, length, h)), m, k=k)


def tri_nose(s, y, z, w=0.024, m="Nose"):
    """Rounded triangle: wide on top, tapering to the mouth."""
    s.add(inter(ell((0, y, z), (w, w * 0.8, w * 0.72)), plane((0, -0.25, 1), z * 0.97 - y * 0.25 - w * 0.62), k=0.006), m, k=0.006, grow=0.002)


def animal_mouth(s, y, z, w=0.032, drop=0.02):
    """The classic inverted-Y: a line down from the nose, then a smile each side."""
    s.cut(mirror(groove([(0, z + drop), (0, z), (w * 0.45, z - 0.01), (w, z + 0.002)], 0.0021, y - 0.08, y + 0.05)), k=0.0025, mat="Mouth", grow=0.0012)


def tufts(s, pts, m=None, k=0.02):
    """Pointed fur clumps: (base, tip, radius)."""
    for (a, b_, r) in pts:
        s.add(mirror(cap(a, b_, r, 0.004)), m, k=k)


def fluff(s, amp=0.0006):
    """A faint hand-sculpted ripple, so fur doesn't read as plastic."""
    s.disp(lambda P: amp * np.sin(P[:, 0] * 90 + np.sin(P[:, 2] * 50) * 1.8) * np.sin(P[:, 2] * 100 + P[:, 1] * 60))


# ------------------------------------------------------------------ heads
def human():
    # Built like the animals on purpose: big simple eyes, a button nose and a drawn-on smile. Modeled
    # lips, nostrils and small realistic eyes land in the uncanny valley on a head this shape.
    s = new_head(tris=5000)
    # the round skull with only a hint of chin, so beards and collars still fit around it
    s.add(ell((0, 0, 0.2), (0.2, 0.19, 0.194)), k=0)
    s.add(ell((0, -0.07, 0.09), (0.1, 0.09, 0.085)), k=0.05)
    eye = (0.074, -0.14, 0.214, 0.043)
    eye_site(s, *eye, w=0.041, h=0.031, tilt=0, lid=1.12)
    s.add(ell((0, -0.19, 0.152), (0.021, 0.019, 0.017)), k=0.022)
    s.cut(mirror(groove([(0, 0.098), (0.02, 0.102), (0.038, 0.114), (0.044, 0.122)], 0.0026, -0.3, -0.1)), k=0.0028, mat="Mouth", grow=0.0012)
    s.add(mirror(ell((0.192, 0.0, 0.18), (0.022, 0.04, 0.054), rot=(0, 0, -16))), k=0.014)
    s.cut(mirror(ell((0.208, -0.01, 0.182), (0.012, 0.022, 0.032), rot=(0, 0, -16))), k=0.008)
    s.detail.append(ell((0, -0.15, 0.295), (0.13, 0.07, 0.03)))
    s.paint(mirror(groove([(0.04, 0.29), (0.07, 0.3), (0.105, 0.291)], 0.0066, -0.3, -0.05)), "Hair")
    s.shade(mirror(ell((0.112, -0.135, 0.135), (0.036, 0.03, 0.024))), BLUSH, 0.04)
    s.shade(mirror(ell((0.2, 0.0, 0.18), (0.03, 0.05, 0.05))), (1, 0.9, 0.87), 0.02)
    return finish(s, eye, iris=0.66, pupil=0.36)


def cat():
    s = new_head()
    skull(s, (1.05, 0.95, 0.92))
    tufts(s, [((0.15, -0.04, 0.13), (0.26, -0.01, 0.075), 0.05), ((0.15, -0.03, 0.09), (0.235, 0.0, 0.03), 0.04)])
    pointy_ear(s, 0.115, 0.0, 0.31, 0.15, w=0.07, lean=0.28)
    eye = (0.078, -0.135, 0.222, 0.05)
    eye_site(s, *eye, w=0.048, h=0.032, tilt=10)
    s.add(mirror(ell((0.032, -0.17, 0.122), (0.045, 0.04, 0.034))), "Skin2", k=0.016)
    s.add(ell((0, -0.16, 0.088), (0.033, 0.03, 0.024)), "Skin2", k=0.014)
    tri_nose(s, -0.207, 0.15, w=0.02, m="NosePink")
    animal_mouth(s, -0.2, 0.122, w=0.03, drop=0.016)
    s.shade(mirror(ell((0.1, -0.15, 0.14), 0.03)), FUR_BLUSH, 0.04)
    fluff(s)
    return finish(s, eye, mouth=(-0.215, 0.1, 1.0), hat=(0.31, 1.03), slit=(0.11, 0.42), iris=0.8, whisk=(-0.195, 0.125, 0.2))


def dog():
    s = new_head()
    skull(s)
    eye = (0.078, -0.14, 0.235, 0.046)
    eye_site(s, *eye, w=0.045, h=0.032)
    # brow bumps, muzzle, floppy ears
    s.add(mirror(ell((0.07, -0.16, 0.285), (0.032, 0.022, 0.016))), "Skin2", k=0.02)
    snout(s, -0.2, 0.125, 0.08, 0.066, 0.075, "Skin2", k=0.04)
    s.add(ell((0, -0.277, 0.155), (0.034, 0.024, 0.026)), "Nose", k=0.006, grow=0.002)
    s.cut(mirror(ell((0.014, -0.298, 0.15), (0.006, 0.007, 0.006))), k=0.003)
    animal_mouth(s, -0.27, 0.108, w=0.05, drop=0.03)
    s.add(ell((0.016, -0.232, 0.054), (0.024, 0.024, 0.024), rot=(-20, 0, 0)), "Tongue", k=0.004, grow=0.002)
    s.add(mirror(path([(0.17, 0.02, 0.31), (0.225, 0.02, 0.26), (0.235, 0.015, 0.14)], 0.06, 0.05)), "Skin2", k=0.018, grow=0.006)
    fluff(s)
    return finish(s, eye, mouth=(-0.262, 0.1, 1.0))


def bear():
    s = new_head()
    skull(s, (1.08, 1.0, 0.96), jaw=1.15)
    round_ear(s, 0.15, 0.02, 0.355, 0.068, inner="Skin2")
    eye = (0.08, -0.15, 0.236, 0.04)
    eye_site(s, *eye, w=0.038, h=0.028)
    snout(s, -0.19, 0.13, 0.085, 0.062, 0.058, "Skin2", k=0.03)
    s.add(ell((0, -0.242, 0.158), (0.033, 0.021, 0.022)), "Nose", k=0.006, grow=0.002)
    animal_mouth(s, -0.235, 0.118, w=0.034, drop=0.024)
    fluff(s)
    return finish(s, eye, mouth=(-0.235, 0.09, 1.0), hat=(0.33, 1.06))


def fox():
    s = new_head()
    skull(s, (1.0, 0.95, 0.93))
    tufts(s, [((0.14, -0.04, 0.12), (0.255, 0.0, 0.08), 0.05), ((0.14, -0.04, 0.085), (0.23, 0.0, 0.02), 0.04)], "Skin2")
    pointy_ear(s, 0.115, 0.02, 0.32, 0.2, w=0.075, lean=0.24)
    eye = (0.078, -0.135, 0.232, 0.046)
    eye_site(s, *eye, w=0.045, h=0.028, tilt=13)
    s.add(cap((0, -0.12, 0.13), (0, -0.285, 0.122), 0.074, 0.022), "Skin2", k=0.03)
    s.paint(mirror(ell((0.13, -0.09, 0.09), (0.09, 0.09, 0.08))), "Skin2")
    s.add(ell((0, -0.3, 0.13), (0.023, 0.02, 0.019)), "Nose", k=0.005, grow=0.002)
    animal_mouth(s, -0.29, 0.1, w=0.03, drop=0.014)
    fluff(s)
    return finish(s, eye, mouth=(-0.255, 0.095, 1.0), hat=(0.32, 1.0), slit=(0.11, 0.42), iris=0.8, whisk=(-0.24, 0.112, 0.2))


def bunny():
    s = new_head(hi=(0.3, 0.27, 0.72))
    skull(s)
    # long upright ears
    for side in (1,):
        s.add(mirror(flat(ell((0.075, 0.03, 0.5), (0.052, 0.052, 0.19), rot=(0, 12, 0)), 0.55, 0.03)), k=0.022)
        s.cut(mirror(flat(ell((0.076, 0.01, 0.51), (0.031, 0.04, 0.15), rot=(0, 12, 0)), 0.3, 0.01)), k=0.006, mat="EarPink", grow=0.003)
    eye = (0.08, -0.14, 0.222, 0.05)
    eye_site(s, *eye, w=0.048, h=0.034)
    s.add(mirror(ell((0.034, -0.172, 0.125), (0.042, 0.036, 0.034))), k=0.018)
    s.add(mirror(ell((0.11, -0.12, 0.125), (0.048, 0.05, 0.045))), k=0.04)
    s.add(ell((0, -0.205, 0.158), (0.019, 0.012, 0.013)), "NosePink", k=0.004, grow=0.002)
    animal_mouth(s, -0.2, 0.13, w=0.028, drop=0.016)
    s.add(mirror(box((0.012, -0.186, 0.092), (0.019, 0.012, 0.03), r=0.004)), "Tooth", k=0.001, grow=0.0012)
    s.shade(mirror(ell((0.11, -0.15, 0.14), 0.03)), BLUSH, 0.04)
    fluff(s)
    return finish(s, eye, mouth=(-0.205, 0.1, 1.0), whisk=(-0.19, 0.125, 0.19))


def frog():
    s = new_head()
    s.add(ell((0, 0, 0.16), (0.235, 0.2, 0.15)), k=0)
    s.add(ell((0, -0.085, 0.06), (0.17, 0.11, 0.07)), "Skin2", k=0.03)
    eye = (0.108, -0.1, 0.295, 0.066)
    eye_site(s, *eye, w=0.06, h=0.042, lid=1.16, tilt=0)
    s.cut(groove([(0.0, 0.112), (0.1, 0.122), (0.17, 0.142), (0.195, 0.155)], 0.0, -0.3, 0.1), k=0.0)
    s.cut(mirror(groove([(0.0, 0.112), (0.1, 0.122), (0.17, 0.142), (0.195, 0.155)], 0.0024, -0.3, -0.03)), k=0.0028, mat="Mouth", grow=0.0012)
    s.cut(mirror(ell((0.022, -0.196, 0.18), (0.006, 0.006, 0.005))), k=0.003)
    s.shade(mirror(ell((0.165, -0.13, 0.14), 0.026)), BLUSH, 0.03)
    return finish(s, eye, hat=(0.3, 1.05), face=(-0.152, 0.3, 1.05), mouth=(-0.178, 0.1, 1.15), hat_y=0.02, slit=(0.42, 0.12), iris=0.86)


def pig():
    s = new_head()
    skull(s, (1.05, 0.97, 0.95), jaw=1.15)
    pointy_ear(s, 0.125, -0.01, 0.325, 0.11, w=0.06, lean=0.5, inner="EarPink", thick=0.34)
    eye = (0.08, -0.145, 0.245, 0.04)
    eye_site(s, *eye, w=0.038, h=0.027)
    s.add(ell((0, -0.2, 0.152), (0.066, 0.052, 0.055)), "Skin2", k=0.024)
    s.cut(mirror(ell((0.022, -0.254, 0.152), (0.012, 0.012, 0.02))), k=0.005, mat="Nose", grow=0.0015)
    s.cut(bend(ell((0, -0.2, 0.08), (0.05, 0.03, 0.002)), 8), k=0.003, mat="Mouth", grow=0.001)
    s.shade(mirror(ell((0.118, -0.135, 0.13), 0.028)), BLUSH, 0.04)
    return finish(s, eye, mouth=(-0.22, 0.07, 1.0))


def panda():
    s = new_head()
    skull(s, (1.06, 1.0, 0.96), jaw=1.15)
    round_ear(s, 0.15, 0.02, 0.36, 0.066, m="Skin2", inner="Skin2")
    eye = (0.08, -0.152, 0.226, 0.038)
    eye_site(s, *eye, w=0.036, h=0.028, tilt=-8)
    s.paint(mirror(flat(ell((0.082, -0.16, 0.215), (0.062, 0.1, 0.075), rot=(0, -25, 0)), 1.0, -0.16)), "Skin2")
    snout(s, -0.185, 0.132, 0.072, 0.054, 0.05, k=0.028)
    s.add(ell((0, -0.232, 0.155), (0.029, 0.019, 0.019)), "Nose", k=0.005, grow=0.002)
    animal_mouth(s, -0.225, 0.122, w=0.028, drop=0.02)
    fluff(s)
    return finish(s, eye, mouth=(-0.225, 0.095, 1.0), hat=(0.33, 1.05), lid_mat="Skin2")


def raccoon():
    s = new_head()
    skull(s, (1.04, 0.95, 0.93))
    pointy_ear(s, 0.125, 0.02, 0.33, 0.12, w=0.07, lean=0.2, inner="White")
    tufts(s, [((0.15, -0.04, 0.12), (0.25, 0.0, 0.07), 0.045)])
    eye = (0.08, -0.15, 0.226, 0.042)
    eye_site(s, *eye, w=0.04, h=0.028, tilt=6)
    s.paint(mirror(flat(ell((0.09, -0.15, 0.222), (0.095, 0.11, 0.05), rot=(0, 12, 0)), 1.0, -0.15)), "Skin2")
    s.add(mirror(ell((0.065, -0.17, 0.283), (0.052, 0.03, 0.015))), "White", k=0.016)
    s.add(cap((0, -0.12, 0.135), (0, -0.25, 0.122), 0.07, 0.024), "White", k=0.03)
    s.add(ell((0, -0.262, 0.13), (0.024, 0.019, 0.019)), "Nose", k=0.005, grow=0.002)
    animal_mouth(s, -0.25, 0.1, w=0.026, drop=0.012)
    fluff(s)
    return finish(s, eye, mouth=(-0.235, 0.095, 1.0), lid_mat="Skin2", whisk=(-0.21, 0.116, 0.2))


def owl():
    s = new_head()
    skull(s, (1.05, 0.95, 1.0))
    # facial discs, ear tufts, beak
    s.add(mirror(ell((0.082, -0.125, 0.22), (0.092, 0.05, 0.095))), "Skin2", k=0.02)
    tufts(s, [((0.12, 0.0, 0.34), (0.175, 0.0, 0.46), 0.05)])
    eye = (0.082, -0.135, 0.226, 0.058)
    eye_site(s, *eye, w=0.056, h=0.05, tilt=0, lid=1.12)
    s.add(cap((0, -0.175, 0.19), (0, -0.215, 0.13), 0.028, 0.004), "Beak", k=0.006, grow=0.002)
    s.add(cap((0, -0.15, 0.31), (0, -0.18, 0.255), 0.03, 0.004), "Skin2", k=0.02)
    s.disp(lambda P: 0.0024 * np.sin(P[:, 2] * 130 + np.abs(P[:, 0]) * 40) * smoothstep(0.17, 0.05, P[:, 2]))
    return finish(s, eye, mouth=(-0.205, 0.1, 1.0), hat=(0.34, 1.04), iris=0.7, pupil=0.36)


def monkey():
    s = new_head()
    skull(s)
    round_ear(s, 0.205, 0.02, 0.22, 0.074, inner="Skin2", thick=0.4)
    # heart-shaped face mask
    s.add(mirror(ell((0.065, -0.11, 0.232), (0.074, 0.075, 0.075))), "Skin2", k=0.02)
    s.add(ell((0, -0.145, 0.125), (0.104, 0.082, 0.078)), "Skin2", k=0.024)
    eye = (0.066, -0.145, 0.228, 0.042)
    eye_site(s, *eye, w=0.04, h=0.03)
    s.cut(mirror(ell((0.014, -0.226, 0.165), (0.0065, 0.008, 0.005))), k=0.003, mat="Nose", grow=0.0012)
    s.cut(bend(ell((0, -0.215, 0.098), (0.06, 0.03, 0.002)), 6), k=0.003, mat="Mouth", grow=0.001)
    fluff(s)
    return finish(s, eye, mouth=(-0.232, 0.1, 1.0))


def lion():
    s = new_head(lo=(-0.36, -0.34, -0.14), hi=(0.36, 0.3, 0.52))
    # a big mane of clumps, then the face on top
    n = 14
    s.add(ell((0, 0.075, 0.2), (0.25, 0.135, 0.26)), "Skin2", k=0, grow=0.006)
    for i in range(n):
        a = 2 * math.pi * (i + 0.5) / n
        s.add(cap((math.cos(a) * 0.16, 0.05, 0.2 + math.sin(a) * 0.17), (math.cos(a) * 0.255, 0.085, 0.2 + math.sin(a) * 0.265), 0.085, 0.052), "Skin2", k=0.035, grow=0.008)
    skull(s, (1.0, 0.95, 0.97))
    round_ear(s, 0.145, -0.02, 0.365, 0.05, inner="EarPink")
    eye = (0.08, -0.14, 0.232, 0.045)
    eye_site(s, *eye, w=0.043, h=0.029, tilt=8)
    s.add(mirror(ell((0.034, -0.178, 0.125), (0.048, 0.04, 0.036))), k=0.02)
    s.add(ell((0, -0.16, 0.09), (0.04, 0.03, 0.026)), k=0.014)
    tri_nose(s, -0.218, 0.16, w=0.027)
    animal_mouth(s, -0.21, 0.122, w=0.032, drop=0.02)
    fluff(s)
    return finish(s, eye, mouth=(-0.215, 0.1, 1.0), hat=(0.39, 1.18), iris=0.72, whisk=(-0.205, 0.128, 0.2))


def mouse():
    s = new_head()
    skull(s, (1.0, 0.95, 0.95))
    s.add(mirror(flat(ell((0.17, 0.03, 0.36), (0.105, 0.1, 0.105), rot=(0, -15, 0)), 0.26, 0.03)), k=0.016)
    s.cut(mirror(flat(ell((0.17, 0.016, 0.36), (0.074, 0.05, 0.074), rot=(0, -15, 0)), 0.2, 0.016)), k=0.006, mat="EarPink", grow=0.003)
    eye = (0.078, -0.14, 0.225, 0.044)
    eye_site(s, *eye, w=0.042, h=0.03)
    s.add(cap((0, -0.12, 0.145), (0, -0.25, 0.13), 0.06, 0.02), k=0.03)
    s.add(ell((0, -0.268, 0.14), 0.02), "NosePink", k=0.004, grow=0.002)
    animal_mouth(s, -0.25, 0.11, w=0.024, drop=0.012)
    s.shade(mirror(ell((0.1, -0.15, 0.14), 0.028)), BLUSH, 0.04)
    fluff(s)
    return finish(s, eye, mouth=(-0.235, 0.105, 1.0), whisk=(-0.22, 0.13, 0.2))


HEADS = {f"head_{f.__name__}": f for f in [human, cat, dog, bear, fox, bunny, frog, pig, panda, raccoon, owl, monkey, lion, mouse]}


# ------------------------------------------------------------------ bodies
SHOULDER = 0.218
SH_Z = 0.785
WAIST = 0.545


def body_mats():
    mat("Skin", "#f1c19c", rough=0.62, sheen=0.35, sheen_rough=0.55)
    mat("Shirt", "#3a6fd8", rough=0.82, sheen=0.7, sheen_rough=0.45)
    mat("Trim", "#f6f4ee", rough=0.82, sheen=0.7, sheen_rough=0.45)
    mat("Pants", "#1f2026", rough=0.85, sheen=0.7, sheen_rough=0.45)
    mat("Shoe", "#3b2a22", rough=0.32, coat=0.4, coat_rough=0.25)
    mat("Sole", "#17140f", rough=0.75)
    mat("White", "#f5f2ea", rough=0.8, sheen=0.5)
    mat("Gold", "#e7b53a", rough=0.3, metal=0.8)
    mat("Dark", "#26252b", rough=0.7)


def new_body(standing):
    body_mats()
    s = Sculpt("b", "Shirt", (-0.34, -0.62 if not standing else -0.27, -0.02), (0.34, 0.26, 1.02), voxel=0.0042, tris=6000)
    s.detail = [ell((0, -0.1, 0.72), (0.2, 0.1, 0.17)), lambda P: np.abs(P[:, 2] - WAIST) - 0.03]
    return s


CHEST = ell((0, 0.018, 0.74), (0.195, 0.133, 0.135))
BELLY = ell((0, 0.022, 0.63), (0.168, 0.122, 0.125))
PELVIS = ell((0, 0.03, 0.525), (0.178, 0.135, 0.09))


def trunk(s, m="Shirt", shoulders=None):
    s.add(PELVIS, k=0)
    s.add(BELLY, k=0.05)
    s.add(CHEST, k=0.06)
    # shoulder slope from the neck out to the deltoid
    s.add(mirror(cap((0.05, 0.02, 0.84), (0.2, 0.02, 0.79), 0.058, 0.066)), shoulders, k=0.045)


def neck(s):
    s.add(cap((0, 0.008, 0.82), (0, 0.0, 0.945), 0.058, 0.052), "Skin", k=0.018, grow=0.002)


def legs(s, m, standing):
    """Legs + shoes. m paints the pants; the pelvis takes the same color below the waist."""
    if standing:
        parts = (
            cap((0.1, 0.03, 0.5), (0.098, 0.0, 0.28), 0.092, 0.066),
            cap((0.098, 0.0, 0.28), (0.096, 0.015, 0.06), 0.062, 0.044),
            ell((0.097, 0.03, 0.2), (0.052, 0.056, 0.09)),
        )
    else:
        parts = (
            cap((0.098, 0.015, 0.49), (0.098, -0.36, 0.475), 0.094, 0.068),
            cap((0.098, -0.37, 0.47), (0.098, -0.4, 0.09), 0.064, 0.045),
            ell((0.098, -0.355, 0.3), (0.05, 0.055, 0.1)),
        )
    for f in parts:
        s.add(mirror(f), k=0.032)
        # generous, since blending swells the surface, but kept off the shirt above the lap
        g = mirror(f)
        s.paint(lambda P, g=g: np.maximum(g(P) - 0.016, np.minimum(P[:, 2] - (WAIST - 0.02), P[:, 1] + 0.14)), m)
    if standing:
        s.disp(lambda P: 0.002 * np.sin(P[:, 2] * 120 + P[:, 0] * 40) * (1 - smoothstep(0.02, 0.06, np.abs(P[:, 2] - 0.28))) * (P[:, 2] < 0.42))
        shoe(s, 0.096, 0.015)
    else:
        # creases where the leg bends: at the knee and across the lap
        s.disp(lambda P: 0.0022 * np.sin(P[:, 1] * 70 + P[:, 2] * 110 + np.abs(P[:, 0]) * 30) * (1 - smoothstep(0.03, 0.08, np.abs(P[:, 1] + 0.34))) * smoothstep(0.34, 0.4, P[:, 2]) * (P[:, 2] < 0.56))
        s.disp(lambda P: 0.0018 * np.sin(np.abs(P[:, 0]) * 90 + P[:, 1] * 60) * (1 - smoothstep(0.02, 0.07, P[:, 1] + 0.14)) * smoothstep(0.42, 0.48, P[:, 2]) * (1 - smoothstep(0.52, 0.54, P[:, 2])) * (P[:, 1] > -0.3))
        shoe(s, 0.098, -0.4)


def shoe(s, x, y):
    upper = union(ell((x, y - 0.075, 0.056), (0.054, 0.098, 0.05)), ell((x, y + 0.012, 0.074), (0.048, 0.06, 0.07)))
    s.add(mirror(upper), "Shoe", k=0.02, grow=0.004)
    sole = union(ell((x, y - 0.075, 0.018), (0.057, 0.106, 0.024)), ell((x, y + 0.02, 0.018), (0.048, 0.06, 0.024)))
    s.add(mirror(sole), "Sole", k=0.002, grow=0.002)
    s.clip(plane((0, 0, 1), 0.001))


def shirt_folds(s, amp=0.0026):
    """Fabric: diagonal pulls down from the chest, gathering at the waist."""
    s.disp(lambda P: amp * np.sin(P[:, 2] * 62 + np.abs(P[:, 0]) * 44 + np.sin(P[:, 0] * 33) * 0.9) * smoothstep(WAIST - 0.02, WAIST + 0.04, P[:, 2]) * (1 - smoothstep(0.66, 0.76, P[:, 2])))


def hem(s, m, z=WAIST - 0.01, th=0.014, out=0.009):
    """A shirt's bottom edge, standing proud of the waist."""
    ring = inter(belly_low(out), plane((0, 0, 1), z), plane((0, 0, -1), -(z + th)))
    s.add(ring, m, k=0.002, grow=0.0025)


def belly_low(out):
    return ell((0, 0.026, 0.56), (0.176 + out, 0.132 + out, 0.1 + out))


def collar_ring(s, m, r=0.072, z=0.866, th=0.014, tilt=8):
    s.add(torus(r, th, (0, -0.002, z), tilt), m, k=0.004, grow=0.002)


# ---- arms
_arms = {}


def arm(side, sleeve, fore, cuff, cuff_at=0.84, sleeve_to=0.72):
    """In world coords (the arm's mesh origin is the shoulder), resting forward to hold cards.
    sleeve runs from the shoulder to sleeve_to along the upper arm when it differs from fore."""
    sg = side
    sh = (sg * SHOULDER, 0.02, SH_Z)
    def P(x, y, z):
        return (sh[0] + sg * x, sh[1] + y, sh[2] + z)
    el, wr = P(0.04, -0.12, -0.17), P(-0.098, -0.305, -0.03)
    s = Sculpt("arm", fore, (sg * SHOULDER - 0.24, -0.5, 0.56), (sg * SHOULDER + 0.2, 0.14, 0.9), voxel=0.0026, tris=2600)
    s.ao = 0.75
    s.add(ell(P(0, 0, 0), (0.06, 0.064, 0.066)), k=0)
    s.add(cap(P(0, 0, -0.02), el, 0.053, 0.042), k=0.03)
    s.add(cap(el, wr, 0.042, 0.03), k=0.018)
    s.add(ell(tuple(a + (b - a) * 0.3 for a, b in zip(el, wr)), (0.044, 0.05, 0.044)), k=0.03)
    if sleeve != fore:
        tip = tuple(a + (e - a) * sleeve_to for a, e in zip(P(0, 0, 0), el))
        d = [e - a for a, e in zip(P(0, 0, 0), el)]
        s.add(inter(cap(P(0, 0, 0), el, 0.066, 0.05), plane(tuple(-v for v in d), -sum(v * t for v, t in zip(d, tip)))), sleeve, k=0.003, grow=0.006)
    if cuff:
        c0 = tuple(a + (b - a) * cuff_at for a, b in zip(el, wr))
        c1 = tuple(a + (b - a) * 1.02 for a, b in zip(el, wr))
        s.add(cap(c0, c1, 0.037), cuff, k=0.003, grow=0.003)
    if sleeve == fore and fore not in ("Skin",):
        # elbow folds on long sleeves
        ex, ey, ez = el
        s.disp(lambda Q: 0.0026 * np.sin(Q[:, 2] * 150 + Q[:, 1] * 90) * (1 - smoothstep(0.025, 0.075, np.linalg.norm(Q - np.array(el, F), axis=1))))
    hand(s, sg, P)
    return s, sh


# Where each hand grips the fan: the card's bottom edge, on its way up the card and out toward its
# owner (matches the cards placed in SeatView, client/src/scene/table.js).
GRIP = (0.115, -0.31, 0.784)
CARD_UP = (-0.48, 0.88)  # (y, z)
CARD_OUT = (0.88, 0.48)  # (y, z)


def hand(s, sg, P):
    """Holding a fan of cards: palm and fingers behind them, the thumb over the bottom edge onto their faces."""
    def G(a, b, c):  # a toward the middle, b up the card, c toward its owner
        return P(GRIP[0] - SHOULDER - a, GRIP[1] - 0.02 + b * CARD_UP[0] + c * CARD_OUT[0], GRIP[2] - SH_Z + b * CARD_UP[1] + c * CARD_OUT[1])
    s.add(cap(P(-0.098, -0.305, -0.03), G(-0.004, -0.008, -0.024), 0.029, 0.027), "Skin", k=0.014, grow=0.006)
    s.add(cap(G(-0.012, 0.0, -0.029), G(0.022, 0.018, -0.029), 0.024), "Skin", k=0.012, grow=0.003)
    for off, L in ((-0.027, 0.85), (-0.009, 1.0), (0.009, 1.08), (0.027, 1.0)):  # little finger to index
        ba, bb = 0.005 + 0.55 * 0.026 + 0.83 * off, 0.01 + 0.83 * 0.026 - 0.55 * off
        at = lambda d, c: G(ba + 0.55 * d * L, bb + 0.83 * d * L, c)
        s.add(path([at(0, -0.024), at(0.03, -0.025), at(0.052, -0.016)], 0.0108, 0.009), "Skin", k=0.006, grow=0.002)
    s.add(path([G(0.03, -0.014, -0.016), G(0.046, -0.01, 0.012), G(0.058, 0.03, 0.016)], 0.0135, 0.0105), "Skin", k=0.012, grow=0.002)


def arms(root, sleeve, fore, cuff):
    occ = []
    for side, nm in ((1, "ArmL"), (-1, "ArmR")):
        key = (side, sleeve, fore, cuff)
        if key not in _arms or _arms[key][0].name not in bpy.data.meshes:
            s, sh = arm(side, sleeve, fore, cuff)
            ob = s.build(origin=sh)
            me = ob.data
            bpy.data.objects.remove(ob)
            _arms[key] = (me, sh, s.geo)
        me, sh, geo = _arms[key]
        ob = bpy.data.objects.new(f"{CUR['key']}__{nm}", me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = sh
        ob.parent = root
        occ.append(geo)
    return occ


STANCE = {'standing': False}  # body builders run twice: seated (the table) and standing (the podium)


def outfit(build):
    """build(s) -> (sleeve, fore, cuff, pants) adds the outfit to a torso; the rest is shared."""
    def make():
        st = STANCE['standing']
        s = new_body(st)
        trunk(s)
        sleeve, fore, cuff, pants, after = build(s)
        neck(s)
        s.layers.insert(0, (lambda P: P[:, 2] - (WAIST - 0.004), pants))
        legs(s, pants, st)
        # arms first: they're what the torso's shadows in the armpits and lap come from
        placeholder = bpy.data.objects.new("tmp_root", None)
        bpy.context.scene.collection.objects.link(placeholder)
        occ = arms(placeholder, sleeve, fore, cuff)
        root = s.build(occ=occ)
        for o in list(placeholder.children):
            o.parent = root
        bpy.data.objects.remove(placeholder)
        if after:
            after(root)
        anchor(root, "Neck", (0, 0, 0.9))
        anchor(root, "Cards", (0, -0.37, 0.83))
        return root
    make.__name__ = build.__name__
    return make


@outfit
def tee(s):
    shirt_folds(s)
    collar_ring(s, "Trim")
    s.add(box((0.085, -0.116, 0.725), (0.062, 0.016, 0.066), r=0.006, rot=(-14, 0, 0)), "Shirt", k=0.002)
    hem(s, "Shirt")
    return "Shirt", "Skin", None, "Pants", None


@outfit
def tank(s):
    s.detail.append(ell((0, 0.02, 0.8), (0.24, 0.16, 0.1)))
    shirt_folds(s, 0.002)
    # bare shoulders: paint everything above the scoop and outside the straps as skin
    def bare(P):
        x, z = np.abs(P[:, 0]), P[:, 2]
        scoop = (0.74 + np.maximum(x - 0.04, 0) * 0.8) - z  # negative above the neckline...
        strap = 0.032 - np.abs(x - 0.0875)                  # ...except on the straps
        arm = (0.172 - (0.76 - z) * 0.25) - x               # negative outside the armhole
        return np.minimum(np.maximum(scoop, strap), arm)
    s.paint(bare, "Skin")
    hem(s, "Shirt")
    return "Skin", "Skin", None, "Pants", None


@outfit
def hoodie(s):
    shirt_folds(s, 0.003)
    # the hood bunched behind the neck, a pocket, drawstrings, a ribbed hem
    s.add(torus(0.09, 0.044, (0, 0.05, 0.855), -18), "Shirt", k=0.018)
    s.add(ell((0, 0.135, 0.825), (0.135, 0.062, 0.105)), "Shirt", k=0.03)
    s.add(box((0, -0.122, 0.615), (0.2, 0.03, 0.1), r=0.012, rot=(-8, 0, 0)), "Shirt", k=0.004)
    for sd in (1, -1):
        s.add(path([(sd * 0.03, -0.1, 0.84), (sd * 0.035, -0.135, 0.76), (sd * 0.034, -0.132, 0.7)], 0.0058), "Trim", k=0.002, grow=0.0015)
    hem(s, "Trim", th=0.024, out=0.011)
    return "Shirt", "Shirt", "Trim", "Pants", None


def _vee(depth, w=2.2):
    """Negative inside a V neckline on the chest's front: above depth, narrowing downward."""
    return lambda P: ((depth + np.abs(P[:, 0]) * w) - P[:, 2]) * 0.4 + np.maximum(P[:, 1] + 0.02, 0) * 10


@outfit
def vest(s):
    # a dress shirt with a buttoned vest over it
    s.ops.clear()
    s.base = "Trim"
    trunk(s)
    jacket = lambda P: smax(inter(ell((0, 0.02, 0.72), (0.2, 0.14, 0.2)), plane((0, 0, 1), WAIST - 0.012))(P) - 0.012, -_vee(0.64)(P), 0.0)
    s.add(jacket, "Shirt", k=0.003, grow=0.0035)
    s.paint(lambda P: np.maximum(np.maximum(WAIST - 0.012 - P[:, 2], P[:, 2] - 0.66), -_vee(0.64)(P)), "Shirt")
    for i in range(3):
        s.add(ell((0, -0.12, 0.6 + i * 0.038), 0.0098), "Gold", k=0.001, grow=0.0015)
    return "Trim", "Trim", "White", "Pants", None


@outfit
def suit(s):
    s.detail.append(ell((0, 0, 0.84), (0.15, 0.14, 0.07)))
    s.ops.clear()
    s.base = "White"
    trunk(s, shoulders=None)
    shirt_folds(s, 0.0018)
    jacket = lambda P: smax(inter(union(ell((0, 0.02, 0.72), (0.205, 0.145, 0.205)), mirror(cap((0.05, 0.02, 0.845), (0.2, 0.02, 0.795), 0.066, 0.076))), plane((0, 0, 1), WAIST - 0.03))(P) - 0.011, -_vee(0.58, w=2.6)(P), 0.0)
    s.add(jacket, "Shirt", k=0.003, grow=0.0035)
    s.paint(lambda P: np.maximum(np.maximum(WAIST - 0.03 - P[:, 2], P[:, 2] - 0.66), -_vee(0.58, w=2.6)(P)), "Shirt")
    for sd in (1, -1):
        s.add(flat(cap((sd * 0.016, -0.133, 0.6), (sd * 0.094, -0.112, 0.8), 0.012, 0.024), 0.4, -0.125), "Shirt", k=0.004)
    s.add(ell((0, -0.137, 0.56), 0.011), "Dark", k=0.001, grow=0.0015)
    s.add(box((-0.095, -0.127, 0.74), (0.055, 0.012, 0.02), r=0.004, rot=(-16, 0, 0)), "White", k=0.0015, grow=0.0015)
    return "Shirt", "Shirt", "White", "Pants", None


@outfit
def hawaiian(s):
    shirt_folds(s, 0.002)
    rnd = random.Random(31)
    pts = []
    for i in range(46):
        pts.append((rnd.uniform(-0.2, 0.2), rnd.uniform(-0.15, 0.15), rnd.uniform(WAIST + 0.01, 0.84)))
    def petals(P):
        d = np.full(len(P), 1e3, F)
        for (x, y, z) in pts:
            dx, dy, dz = P[:, 0] - x, P[:, 1] - y, P[:, 2] - z
            r = np.sqrt(dx * dx + dz * dz)
            d = np.minimum(d, np.maximum(r - (0.02 + 0.011 * np.cos(5 * np.arctan2(dz, dx))), np.abs(dy) - 0.2))
        return d
    s.paint(petals, "Trim")
    for sd in (1, -1):
        s.add(box((sd * 0.05, -0.1, 0.82), (0.08, 0.045, 0.055), r=0.006, rot=(-28, 0, sd * 24)), "Shirt", k=0.002)
    s.add(box((0, -0.126, 0.66), (0.022, 0.012, 0.25), r=0.004), "Shirt", k=0.003)
    hem(s, "Shirt")
    return "Shirt", "Skin", None, "Pants", None


@outfit
def overalls(s):
    s.ops.clear()
    s.base = "Trim"
    trunk(s)
    s.add(box((0, -0.107, 0.625), (0.215, 0.05, 0.2), r=0.014, rot=(-5, 0, 0)), "Shirt", k=0.008, grow=0.003)
    s.add(box((0, -0.13, 0.64), (0.09, 0.009, 0.075), r=0.004, rot=(-5, 0, 0)), "Shirt", k=0.002)
    for sd in (1, -1):
        s.add(path([(sd * 0.082, -0.115, 0.72), (sd * 0.105, -0.075, 0.82), (sd * 0.115, 0.03, 0.88), (sd * 0.1, 0.145, 0.74), (sd * 0.05, 0.155, 0.6)], 0.013), "Shirt", k=0.003, grow=0.002)
        s.add(ell((sd * 0.083, -0.128, 0.712), 0.014), "Gold", k=0.001, grow=0.0015)
    s.add(ell((0, 0.026, 0.56), (0.19, 0.145, 0.05)), "Shirt", k=0.006, grow=0.002)
    return "Trim", "Skin", None, "Shirt", None


@outfit
def sweater(s):
    shirt_folds(s, 0.002)
    for z in (0.595, 0.66, 0.725):
        s.paint(lambda P, z=z: np.abs(P[:, 2] - z) - 0.018, "Trim")
    # a rolled turtleneck
    s.add(cap((0, 0.008, 0.825), (0, 0.0, 0.885), 0.07, 0.066), "Shirt", k=0.012)
    s.add(torus(0.064, 0.017, (0, 0.002, 0.888)), "Shirt", k=0.006)
    hem(s, "Trim", th=0.022, out=0.01)
    return "Shirt", "Shirt", "Trim", "Pants", None


def _numbers(root):
    b = B("num")
    text_mesh(b, "Trim", "31", (0, 0.158, 0.67), 0.17, rot=(90, 0, 180), extrude=0.005)
    text_mesh(b, "Trim", "31", (0.08, -0.121, 0.74), 0.06, rot=(76, 0, 0), extrude=0.004)
    child(root, "Number", b, (0, 0, 0))


@outfit
def jersey(s):
    shirt_folds(s, 0.002)
    s.paint(mirror(lambda P: np.abs(P[:, 0] - 0.17 + (P[:, 2] - 0.65) * 0.1) - 0.016), "Trim")
    collar_ring(s, "Trim", th=0.015)
    hem(s, "Shirt", th=0.016)
    return "Shirt", "Skin", None, "Pants", _numbers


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
    want = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
    if not want or 'heads' in want:
        run_group("heads", HEADS)
    if not want or 'bodies' in want:
        run_group("bodies", BODIES)
    if not want or 'stand' in want:
        run_group("bodies_stand", BODIES_STAND)
