import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
from fish import pect


def angry_eyes(b, x, y, z, r, brow_m="Brow", look=(0.3, 0.55, -0.1), pr=0.55, tilt=28, bl=None, em="Eye", pm="Pupil"):
    for s_ in (1, -1):
        b.sphere(em, (x, s_ * y, z), r, seg=12, rings=8)
        b.sphere(pm, (x + look[0] * r, s_ * (y + look[1] * r * 0.95), z + look[2] * r), r * pr, seg=10, rings=6)
        bl_ = bl or r * 2.0
        b.box(brow_m, (x + r * 0.1, s_ * (y + r * 0.35), z + r * 0.95), (bl_, r * 0.5, r * 0.4), rot=(0, tilt, 0))


def pleco():
    std_fish_mats()
    mat("Plate", "#c9b48c", rough=0.6)
    mat("Mouth", "#ff9aa8", rough=0.5)
    b, t = B("b"), B("t")
    b.sphere("Body", (0.0, 0, 0.1), (0.85, 0.5, 0.46), seg=14, rings=8)
    b.sphere("Body", (0.55, 0, 0.0), (0.5, 0.5, 0.34), seg=12, rings=7)  # big round head
    b.box("Body", (0.1, 0, -0.22), (1.3, 0.8, 0.1))  # flat belly slab
    # bony plates in rows along the back and flanks
    for i in range(6):
        x = 0.4 - i * 0.2
        b.sphere("Plate", (x, 0, 0.5 - 0.03 * i), (0.11, 0.3, 0.12), seg=8, rings=5)
        for s in (1, -1):
            b.sphere("Plate", (x - 0.02, s * 0.36, 0.28), (0.11, 0.14, 0.12), seg=6, rings=4)
            b.sphere("Plate", (x - 0.04, s * 0.42, 0.02), (0.11, 0.12, 0.1), seg=6, rings=4)
    # tall dorsal sail
    b.poly("Fin", [(0.3, 0.45), (0.25, 1.1), (0.0, 1.3), (-0.2, 1.0), (-0.4, 0.6), (-0.5, 0.4)], 0.05)
    b.poly("Accent", [(0.22, 0.7), (0.17, 1.05), (0.0, 1.2), (-0.15, 0.95), (-0.25, 0.7)], 0.06)
    for k in range(3):
        b.limb("Plate", (0.28 - k * 0.2, 0, 0.45), (0.2 - k * 0.17, 0, 1.15 - k * 0.1), 0.035, 0.02, seg=4)
    b.poly("Fin", [(-0.1, -0.2), (-0.25, -0.5), (-0.5, -0.2)], 0.03)
    pect(b, 0.45, 0.42, -0.1, 0.5, ang=-15)
    pect(b, 0.0, 0.38, -0.16, 0.32, ang=-15)
    # charming big eyes on top of head
    for s in (1, -1):
        b.sphere("Eye", (0.62, s * 0.3, 0.25), 0.2, seg=12, rings=8)
        b.sphere("Pupil", (0.75, s * 0.35, 0.26), 0.1, seg=8, rings=5)
    # sucker mouth underslung at the front
    b.sphere("Mouth", (0.98, 0, -0.14), (0.2, 0.3, 0.1), seg=12, rings=6)
    b.torus("Accent", 0.17, 0.06, loc=(1.0, 0, -0.17), seg=10, rseg=5, sc=(0.9, 1.2, 1.0))
    b.sphere("Pupil", (1.04, 0, -0.17), (0.07, 0.11, 0.05), seg=6, rings=4)
    for s in (1, -1):
        b.limb("Accent", (1.0, s * 0.35, -0.08), (1.2, s * 0.55, -0.18), 0.04, 0.015, seg=4)
        b.limb("Accent", (0.9, s * 0.42, -0.04), (1.05, s * 0.66, -0.1), 0.035, 0.012, seg=4)
        b.sphere("Accent", (1.2, s * 0.55, -0.18), 0.05, seg=5, rings=3)
    t.limb("Body", (-0.6, 0, 0.05), (-0.95, 0, 0.0), 0.24, 0.1, seg=8, smooth=True)
    t.poly("Fin", [(-0.9, 0.0), (-1.1, 0.5), (-1.3, 0.55), (-1.25, 0.12), (-1.3, -0.1), (-1.22, -0.45), (-1.05, -0.55)], 0.04)
    t.poly("Accent", [(-0.95, 0.0), (-1.1, 0.28), (-1.2, 0.08), (-1.2, -0.12), (-1.1, -0.3)], 0.05)
    finish_fish(b, t, (-0.7, 0, 0.03))


def piranha():
    std_fish_mats()
    mat("Silver", "#8f9aa6", rough=0.35, metal=0.3)
    mat("SilverDark", "#4f5a66", rough=0.4)
    mat("Red", "#e0252d", rough=0.5)
    mat("Teeth", "#fffbe8", rough=0.3)
    mat("Mouth", "#5a0a14", rough=0.5)
    mat("Brow", "#1a1020", rough=0.6)
    mat("EyeY", "#ffe14a", rough=0.2)
    b, t = B("b"), B("t")
    b.sphere("Silver", (0.0, 0, 0.1), (0.85, 0.4, 0.5), seg=14, rings=9)
    b.sphere("Red", (0.1, 0, -0.22), (0.75, 0.36, 0.34), seg=12, rings=7)
    b.sphere("Silver", (0.62, 0, 0.12), (0.4, 0.37, 0.4), seg=10, rings=6)
    # big underbite jaw
    b.sphere("Red", (0.78, 0, -0.18), (0.36, 0.3, 0.17), seg=10, rings=6)
    b.sphere("Mouth", (0.88, 0, -0.04), (0.25, 0.26, 0.08), seg=8, rings=4)
    # teeth: lower row sticks up, upper row hangs down
    for i in range(6):
        for s in (1, -1):
            y = s * (0.05 + 0.04 * i) * (1 if i else 0) if i else 0
        x = 0.62 + i * 0.1
    for k in range(6):
        y = -0.25 + k * 0.1
        xk = 1.06 - 0.05 * abs(k - 2.5)
        b.cone("Teeth", (xk, y, -0.02), 0.045, 0.0, 0.2, seg=4, caps=False)
        b.cone("Teeth", (xk - 0.04, y, -0.03), 0.04, 0.0, 0.16, seg=4, caps=False, rot=(180, 0, 0))
    for s in (1, -1):
        for k in range(3):
            b.cone("Teeth", (0.95 - k * 0.12, s * 0.28, -0.03), 0.04, 0.0, 0.16, seg=4, caps=False)
    # eyes: yellow with tiny red pupil, furious brows
    for s in (1, -1):
        b.sphere("EyeY", (0.66, s * 0.3, 0.28), 0.16, seg=12, rings=8)
        b.sphere("Pupil", (0.74, s * 0.34, 0.26), 0.08, seg=8, rings=5)
        b.box("Brow", (0.7, s * 0.31, 0.46), (0.36, 0.1, 0.09), rot=(0, 30, s * -12))
    b.poly("SilverDark", [(0.3, 0.5), (0.1, 0.95), (-0.25, 0.9), (-0.4, 0.4)], 0.04)
    b.poly("Red", [(0.0, -0.45), (-0.2, -0.7), (-0.4, -0.4)], 0.04)
    pect(b, 0.4, 0.32, -0.12, 0.35, m="Red", ang=25)
    t.limb("Silver", (-0.6, 0, 0.05), (-0.9, 0, 0.05), 0.22, 0.08, seg=8, smooth=True)
    t.poly("SilverDark", [(-0.85, 0.05), (-1.1, 0.55), (-1.15, 0.55), (-1.0, 0.05), (-1.15, -0.5), (-1.1, -0.55)], 0.05)
    t.poly("Red", [(-0.95, 0.05), (-1.05, 0.25), (-1.05, -0.2)], 0.06)
    finish_fish(b, t, (-0.65, 0, 0.05))


def algae():
    mat("Slime", "#5fb82c", rough=0.25)
    mat("SlimeDark", "#3b8a1e", rough=0.3)
    mat("SlimeLight", "#9be045", rough=0.2)
    mat("Eye", "#f4ffd8", rough=0.2)
    mat("Pupil", "#0a1408", rough=0.15)
    mat("Brow", "#1f4a10", rough=0.6)
    mat("Mouth", "#254d12", rough=0.5)
    b, t = B("b"), B("t")
    b.sphere("Slime", (0, 0, 0.05), (1.0, 0.95, 0.9), seg=14, rings=9)
    b.sphere("SlimeDark", (-0.2, 0, -0.55), (0.9, 0.85, 0.4), seg=10, rings=5)
    # lumps
    for (x, y, z, r) in [(-0.3, 0.3, 0.85, 0.3), (0.0, -0.4, 0.88, 0.25), (-0.5, -0.3, 0.7, 0.22), (0.2, 0.45, 0.75, 0.2)]:
        b.sphere("SlimeLight", (x, y, z), r, seg=8, rings=5)
    for s in (1, -1):
        b.sphere("Slime", (-0.1, s * 0.95, 0.0), (0.3, 0.3, 0.4), seg=8, rings=5)
    # drips
    drips = [(0.5, 0.5, 0.5), (0.2, -0.6, 0.6), (-0.4, 0.55, 0.7), (-0.5, -0.5, 0.45), (0.65, -0.2, 0.35), (-0.1, 0.1, 0.55)]
    for (x, y, L) in drips:
        z0 = -0.5
        b.limb("Slime", (x, y, z0 + 0.15), (x, y, z0 - L * 0.55), 0.13, 0.09, seg=6, smooth=True)
        b.sphere("SlimeLight", (x, y, z0 - L * 0.6), (0.14, 0.14, 0.17), seg=6, rings=4)
    # grumpy face
    for s in (1, -1):
        b.sphere("Eye", (0.55, s * 0.72, 0.3), 0.3, seg=12, rings=8)
        b.sphere("Pupil", (0.72, s * 0.8, 0.26), 0.14, seg=8, rings=5)
        b.box("Brow", (0.6, s * 0.74, 0.65), (0.55, 0.14, 0.12), rot=(0, 30, 0))
    b.sphere("Mouth", (0.92, 0, -0.18), (0.1, 0.34, 0.1), seg=8, rings=4)
    for s in (1, -1):
        b.cone("SlimeLight", (0.97, s * 0.16, -0.1), 0.05, 0.0, 0.1, seg=4, caps=False, rot=(180, 0, 0))
    # tiny wobble tail blob
    t.sphere("SlimeDark", (-0.95, 0, -0.1), (0.3, 0.25, 0.25), seg=8, rings=5)
    t.sphere("SlimeLight", (-1.15, 0, -0.1), 0.15, seg=6, rings=4)
    finish_fish(b, t, (-0.8, 0, -0.1))


def crab():
    """Faces the camera (Blender -Y = three.js +Z); claws spread to -X (ClawL) and +X (ClawR)."""
    mat("Shell", "#e8431e", rough=0.45)
    mat("ShellLight", "#ff8a3d", rough=0.45)
    mat("ShellDark", "#a82a14", rough=0.5)
    mat("Eye", "#ffffff", rough=0.2)
    mat("Pupil", "#0a0a14", rough=0.15)
    mat("Brow", "#2a0a08", rough=0.6)
    mat("Teeth", "#fff4dc", rough=0.4)
    mat("Mouth", "#4a0a14", rough=0.5)
    b = B("Crab")
    zc = -0.45
    b.sphere("Shell", (0, 0, zc + 0.25), (1.0, 0.75, 0.5), seg=16, rings=8)
    b.sphere("ShellLight", (0, -0.1, zc + 0.05), (0.85, 0.7, 0.3), seg=12, rings=5)
    for (x, z) in [(-0.45, 0.2), (0.45, 0.2), (0.0, 0.5), (0.0, -0.1)]:
        b.sphere("ShellDark", (x, -0.55, zc + 0.5 + z * 0.3), (0.13, 0.08, 0.13), seg=6, rings=4)
    for s in (1, -1):
        # eye stalks, big angry eyes, brows slanting down toward the middle
        b.limb("ShellLight", (s * 0.32, -0.3, zc + 0.6), (s * 0.34, -0.38, zc + 1.0), 0.08, 0.08, seg=5)
        b.sphere("Eye", (s * 0.34, -0.42, zc + 1.1), 0.25, seg=10, rings=7)
        b.sphere("Pupil", (s * 0.31, -0.64, zc + 1.07), 0.12, seg=8, rings=5)
        b.box("Brow", (s * 0.36, -0.44, zc + 1.38), (0.5, 0.12, 0.1), rot=(0, -26 * s, 0))
    # cute grumpy mouth with two little teeth
    b.box("Mouth", (0, -0.72, zc + 0.15), (0.5, 0.1, 0.14))
    for s in (1, -1):
        b.cone("Teeth", (s * 0.12, -0.74, zc + 0.1), 0.05, 0.0, 0.12, seg=4, caps=False, rot=(180, 0, 0))
    # chunky bent legs, 3 per side, splaying out along +-X
    for s in (1, -1):
        for k in range(3):
            y = 0.1 + 0.3 * (k - 1)
            p0 = Vector((s * 0.8, y, zc + 0.25 - 0.05 * k))
            p1 = Vector((s * (1.35 + 0.2 * k), y, zc + 0.55 - 0.1 * k))
            p2 = Vector((s * (1.6 + 0.3 * k), y, -1.0))
            b.limb("ShellDark", p0, p1, 0.15, 0.13, seg=6)
            b.sphere("ShellDark", p1, 0.15, seg=6, rings=4)
            b.limb("ShellDark", p1, p2, 0.13, 0.08, seg=6)
    kids = []
    for nm, s in (("ClawL", -1), ("ClawR", 1)):
        c = B(nm)
        j = Vector((s * 0.85, -0.25, zc + 0.35))
        e = Vector((s * 1.3, -0.35, zc + 0.8))
        c.sphere("ShellLight", j, 0.25, seg=7, rings=5)
        c.limb("ShellLight", j, e, 0.2, 0.23, seg=6, smooth=True)
        c.sphere("ShellLight", e, 0.26, seg=7, rings=5)
        pc = e + Vector((s * 0.15, -0.05, 0.4))
        c.sphere("Shell", pc, (0.42, 0.34, 0.42), seg=10, rings=7)
        # two pincer fingers forming a V that opens upward
        for (ang, L, m) in ((-8, 0.6, "Shell"), (42, 0.5, "ShellDark")):
            a = math.radians(ang)
            d = Vector((s * math.sin(a), 0, math.cos(a)))
            base = pc + Vector((s * (0.1 if ang > 0 else -0.08), 0, 0.15))
            tip = base + d * L
            c.limb(m, base, tip, 0.2, 0.12, seg=6, smooth=True)
            c.sphere(m, tip, 0.12, seg=6, rings=4)
        kids.append((nm, c, tuple(j)))
    return assemble(b, kids, "Crab")


def jelly():
    mat("Bell", "#f26fc2", rough=0.2, alpha=0.75)
    mat("BellInner", "#b04be0", rough=0.3, alpha=0.8)
    mat("Tentacle", "#c46ae8", rough=0.3, alpha=0.8)
    mat("Eye", "#ffffff", rough=0.2)
    mat("Pupil", "#240a30", rough=0.15)
    mat("Brow", "#3a0f50", rough=0.6)
    mat("Mouth", "#5a1050", rough=0.5)
    b = B("Jelly")
    bz = 0.2
    prof = [(0.0, bz + 0.95), (0.4, bz + 0.88), (0.7, bz + 0.65), (0.88, bz + 0.3), (0.95, bz + 0.0), (0.88, bz - 0.12), (0.8, bz - 0.05)]
    b.lathe("Bell", prof, seg=14, smooth=True, caps=False)
    b.sphere("BellInner", (-0.05, 0, bz + 0.25), (0.45, 0.45, 0.35), seg=8, rings=5)
    for k in range(7):
        a = 2 * math.pi * k / 7
        b.sphere("Bell", (0.9 * math.cos(a), 0.9 * math.sin(a), bz - 0.08), 0.12, seg=6, rings=4)
    for s in (1, -1):
        b.sphere("Eye", (0.7, s * 0.3, bz + 0.25), 0.2, seg=10, rings=7)
        b.sphere("Pupil", (0.86, s * 0.32, bz + 0.22), 0.1, seg=8, rings=5)
        b.box("Brow", (0.72, s * 0.31, bz + 0.5), (0.38, 0.11, 0.09), rot=(0, 28, 0))
    b.sphere("Mouth", (0.9, 0, bz - 0.05), (0.05, 0.18, 0.06), seg=6, rings=4)
    tn = B("Tentacles")
    org = (0, 0, bz - 0.05)
    # 4 long ribbon tentacles + 5 short oral arms
    for k in range(6):
        a = 2 * math.pi * k / 6
        r0 = 0.55
        x0, y0 = r0 * math.cos(a), r0 * math.sin(a)
        L = 1.5 if k % 2 == 0 else 1.1
        pts = [Vector((x0 + 0.1 * math.sin(i * 1.3 + k) * i / 4, y0 + 0.1 * math.cos(i * 1.3 + k) * i / 4, bz - 0.05 - L * i / 5)) for i in range(6)]
        for i in range(5):
            tn.limb("Tentacle", pts[i], pts[i + 1], 0.07 * (1 - i / 6) + 0.03, 0.07 * (1 - (i + 1) / 6) + 0.025, seg=5, smooth=True)
            tn.sphere("Tentacle", pts[i], 0.07 * (1 - i / 6) + 0.03, seg=5, rings=3)
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.5
        p0 = Vector((0.2 * math.cos(a), 0.2 * math.sin(a), bz - 0.05))
        p1 = p0 + Vector((0.05, 0, -0.9))
        tn.blade("BellInner", p0, p1, 0.2, 0.05, seg=6, rings=4)
    root = assemble(b, [("Tentacles", tn, org)], "Jelly")
    return root


def angler():
    mat("Navy", "#2a2a6e", rough=0.45)
    mat("NavyLight", "#4a3a9a", rough=0.45)
    mat("NavyDark", "#15153a", rough=0.5)
    mat("Glow", "#d8ff3a", rough=0.3, emit="#d8ff3a", emit_strength=4.0)
    mat("Mouth", "#6a0f3a", rough=0.5)
    mat("Teeth", "#f4f4e0", rough=0.3)
    mat("Eye", "#ffe94a", rough=0.2)
    mat("Pupil", "#0a0a14", rough=0.15)
    mat("Brow", "#0a0a1e", rough=0.6)
    b, t = B("b"), B("t")
    b.sphere("Navy", (-0.05, 0, 0.05), (0.85, 0.65, 0.7), seg=14, rings=9)
    b.sphere("NavyLight", (-0.1, 0, -0.35), (0.7, 0.55, 0.3), seg=10, rings=5)
    # huge gaping mouth: dark interior wedge + jaw
    b.sphere("Mouth", (0.62, 0, -0.08), (0.35, 0.5, 0.42), seg=10, rings=6)
    b.sphere("Navy", (0.55, 0, -0.5), (0.5, 0.52, 0.2), seg=10, rings=5)  # lower jaw
    for k in range(7):
        ang = -0.45 + k * 0.15
        yy = math.sin(ang) * 0.52
        xx = 0.88 - abs(ang) * 0.25
        b.cone("Teeth", (xx, yy * 1.0, 0.28), 0.06, 0.0, 0.28, seg=4, caps=False, rot=(180, 0, 0))
        b.cone("Teeth", (xx - 0.03, yy * 0.95, -0.38), 0.06, 0.0, 0.3, seg=4, caps=False)
    # eyes + brows
    for s in (1, -1):
        b.sphere("Eye", (0.35, s * 0.5, 0.45), 0.2, seg=10, rings=7)
        b.sphere("Pupil", (0.5, s * 0.53, 0.43), 0.1, seg=8, rings=5)
        b.box("Brow", (0.38, s * 0.5, 0.68), (0.4, 0.1, 0.1), rot=(0, 30, 0))
    # lure on a stalk
    pts = [Vector((0.2, 0, 0.65)), Vector((0.3, 0, 1.0)), Vector((0.6, 0, 1.15)), Vector((0.95, 0, 1.0))]
    for i in range(3):
        b.limb("NavyDark", pts[i], pts[i + 1], 0.045, 0.04, seg=5, smooth=True)
    b.sphere("Glow", pts[-1] + Vector((0, 0, -0.1)), 0.17, seg=10, rings=7)
    b.poly("NavyLight", [(0.25, 0.6), (0.0, 1.0), (-0.3, 0.9), (-0.45, 0.5)], 0.05)
    pect(b, 0.1, 0.62, -0.15, 0.45, m="NavyLight", ang=25)
    t.limb("Navy", (-0.65, 0, 0.0), (-0.95, 0, 0.0), 0.28, 0.1, seg=8, smooth=True)
    t.poly("NavyLight", [(-0.9, 0.0), (-1.1, 0.5), (-1.25, 0.4), (-1.15, 0.0), (-1.25, -0.4), (-1.1, -0.5)], 0.05)
    finish_fish(b, t, (-0.7, 0, 0.0))


def gulper():
    mat("Sludge", "#7a6a2c", rough=0.35)
    mat("SludgeDark", "#4f4a1c", rough=0.4)
    mat("Gunk", "#6fb02c", rough=0.15)
    mat("GunkDark", "#3a5a18", rough=0.2)
    mat("Mouth", "#2a1a10", rough=0.6)
    mat("Lip", "#a07a3a", rough=0.5)
    mat("Can", "#e0262e", rough=0.3, metal=0.5)
    mat("CanSilver", "#c8ccd4", rough=0.25, metal=0.8)
    mat("Eye", "#f4f0b0", rough=0.2)
    mat("Pupil", "#0a0a0a", rough=0.15)
    mat("Brow", "#241a0a", rough=0.6)
    b, t = B("b"), B("t")
    b.sphere("Sludge", (0, 0, 0.0), (0.88, 0.75, 0.78), seg=14, rings=9)
    b.sphere("SludgeDark", (-0.1, 0, -0.45), (0.8, 0.65, 0.4), seg=10, rings=5)
    # open mouth
    b.sphere("Lip", (0.8, 0, -0.1), (0.25, 0.48, 0.42), seg=12, rings=7)
    b.sphere("Mouth", (0.95, 0, -0.1), (0.15, 0.36, 0.3), seg=10, rings=6)
    for k in range(4):
        y = -0.18 + k * 0.12
        b.cone("Lip", (1.05, y, 0.14), 0.04, 0.0, 0.12, seg=4, caps=False, rot=(180, 0, 0))
    # gunk drool
    for (y, L) in ((-0.2, 0.55), (0.1, 0.8), (0.28, 0.4)):
        b.limb("Gunk", (1.0, y, -0.32), (1.0, y, -0.32 - L), 0.07, 0.05, seg=5, smooth=True)
        b.sphere("Gunk", (1.0, y, -0.34 - L), (0.09, 0.09, 0.12), seg=6, rings=4)
    # gunk blobs on body
    for (x, y, z, r) in [(-0.2, 0.0, 0.72, 0.28), (0.1, 0.5, 0.45, 0.2), (-0.4, -0.45, 0.35, 0.22), (-0.5, 0.4, 0.2, 0.18)]:
        b.sphere("Gunk", (x, y, z), (r, r, r * 0.7), seg=8, rings=5)
    for s in (1, -1):
        b.limb("GunkDark", (-0.3, s * 0.62, 0.5), (-0.3, s * 0.68, 0.0), 0.06, 0.05, seg=5, smooth=True)
        b.sphere("Gunk", (-0.3, s * 0.68, -0.02), (0.08, 0.08, 0.11), seg=6, rings=4)
    # soda can stuck in the back
    b.cone("Can", (-0.15, 0.2, 0.9), 0.2, 0.2, 0.55, seg=8, rot=(35, 0, 25), smooth=True)
    b.cone("CanSilver", (-0.04, 0.34, 1.12), 0.2, 0.2, 0.05, seg=8, rot=(35, 0, 25))
    b.cone("CanSilver", (-0.15, 0.2, 0.9), 0.205, 0.205, 0.08, seg=8, rot=(35, 0, 25))
    # eyes (mismatched) + brows
    for s, r in ((1, 0.2), (-1, 0.15)):
        b.sphere("Eye", (0.5, s * 0.55, 0.38), r, seg=10, rings=7)
        b.sphere("Pupil", (0.5 + 0.5 * r * 1.4, s * (0.55 + 0.6 * r), 0.36), r * 0.5, seg=8, rings=5)
        b.box("Brow", (0.52, s * 0.55, 0.38 + r * 1.05), (0.4, 0.1, 0.09), rot=(0, 28, 0))
    b.poly("SludgeDark", [(0.1, 0.7), (-0.1, 1.0), (-0.45, 0.6)], 0.04)
    pect(b, 0.1, 0.7, -0.15, 0.4, m="SludgeDark", ang=20)
    t.limb("Sludge", (-0.65, 0, 0.0), (-0.9, 0, 0.0), 0.3, 0.12, seg=8, smooth=True)
    t.poly("SludgeDark", [(-0.85, 0.0), (-1.1, 0.45), (-1.2, 0.2), (-1.2, -0.2), (-1.1, -0.45)], 0.05)
    t.sphere("Gunk", (-1.1, 0.0, 0.25), (0.1, 0.06, 0.1), seg=6, rings=4)
    finish_fish(b, t, (-0.7, 0, 0.0))


def octopus():
    mat("Purple", "#a638c8", rough=0.4)
    mat("PurpleLight", "#d56be8", rough=0.4)
    mat("Magenta", "#e0307f", rough=0.4)
    mat("Sucker", "#ffc6e6", rough=0.4)
    mat("Eye", "#fff8d0", rough=0.2)
    mat("Pupil", "#10000a", rough=0.15)
    mat("Brow", "#2a0a3a", rough=0.6)
    mat("Mouth", "#4a0a3a", rough=0.5)
    b = B("Octopus")
    b.sphere("Purple", (0, 0, 0.45), (0.72, 0.68, 0.85), seg=14, rings=9)
    b.sphere("PurpleLight", (-0.1, 0, 0.85), (0.5, 0.45, 0.45), seg=8, rings=5)
    for (x, y, z) in [(-0.2, 0.3, 1.1), (-0.1, -0.35, 1.05), (-0.4, 0.0, 0.95), (0.1, 0.0, 1.3)]:
        b.sphere("Magenta", (x, y, z), 0.12, seg=6, rings=4)
    b.sphere("Purple", (0, 0, -0.1), (0.75, 0.7, 0.3), seg=10, rings=5)
    for s in (1, -1):
        b.sphere("Eye", (0.5, s * 0.4, 0.5), 0.27, seg=12, rings=8)
        b.sphere("Pupil", (0.72, s * 0.44, 0.46), 0.13, seg=8, rings=5)
        b.box("Brow", (0.55, s * 0.41, 0.82), (0.54, 0.14, 0.12), rot=(0, 30, 0))
    b.sphere("Mouth", (0.7, 0, 0.08), (0.08, 0.24, 0.07), seg=8, rings=4)
    kids = []
    for k in range(8):
        a = 2 * math.pi * k / 8
        ca, sa = math.cos(a), math.sin(a)
        c = B(f"Tentacle{k}")
        root = Vector((0.55 * ca, 0.55 * sa, -0.15))
        out = Vector((ca, sa, 0))
        tang = Vector((-sa, ca, 0))
        n = 7
        pts = []
        for i in range(n + 1):
            u = i / n
            r = 0.55 + 0.75 * u
            z = -0.15 - 0.55 * math.sin(u * 2.2) + 0.9 * u ** 3
            sw = 0.28 * math.sin(u * 4.5 + k * 1.3) * u
            pts.append(Vector((0, 0, z)) + out * r + tang * sw)
        for i in range(n):
            r1 = 0.2 * (1 - i / n) + 0.05
            r2 = 0.2 * (1 - (i + 1) / n) + 0.05
            c.limb("Purple", pts[i], pts[i + 1], r1, r2, seg=6, smooth=True)
            c.sphere("Purple", pts[i], r1, seg=6, rings=4)
            if 0 < i < n - 1:
                c.sphere("Sucker", pts[i] + Vector((0, 0, -r1 * 0.75)), r1 * 0.4, seg=5, rings=3)
        c.sphere("Magenta", pts[-1], 0.06, seg=5, rings=3)
        kids.append((f"Tentacle{k}", c, tuple(root)))
    return assemble(b, kids, "Octopus")


def fin_wrap(fn):
    """Fish-style models are built through finish_fish (no return); wrap for run_models."""
    return fn


if __name__ == "__main__":
    run_models({"pleco": pleco, "piranha": piranha, "algae": algae, "crab": crab, "jelly": jelly,
                "angler": angler, "gulper": gulper, "octopus": octopus})
