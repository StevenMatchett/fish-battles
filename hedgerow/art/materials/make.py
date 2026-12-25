"""Builds the town's surface textures:  python hedgerow/art/materials/make.py [key ...]
Photo detail comes from CC0 scans (see art/CREDITS.materials.md), layout and wear are made here."""
import sys
import lib
from lib import *

memo = {}
def S(name, kind, rep=1):
    k = (name, kind, rep)
    if k not in memo: memo[k] = scan(name, kind, rep)
    return memo[k]
def scan_h(name, m, s=60, rep=1):
    """Relief of a scan (metres, if the tile is m metres wide), without its slow swell."""
    h = from_normal(S(name, 'nor', rep), m, flip=name == 'WoodFloor041'); return h - blur(h, s)
def tone(img, grey=0.75, s=90, gain=1.):
    """Photo detail as a multiplier round 1, with most of the photo's own hue taken out."""
    f = flat(img, s); l = lum(f)[..., None]
    return clip(l ** gain * lerp(f / np.maximum(l, .02), np.float32(1), grey), .2, 2.4)
def pick(L, pal, p, seed, dv=.07, dh=.02):
    r = rng(seed); c = np.array(pal, np.float32)[r.choice(len(pal), L.n, p=np.array(p) / sum(p))] / 255
    c = c * (1 + r.normal(0, dv, (L.n, 1)).clip(-.2, .2)) * (1 + r.normal(0, dh, (L.n, 3)))
    return c[L.id].astype(np.float32)
def centre(L): return L.per(nd.mean(xx, L.id, range(L.n))), L.per(nd.mean(yy, L.id, range(L.n)))


# ---------------------------------------------------------------- masonry
def rubble(seed=11, m=3.2):
    """Coursed limestone rubble in lime mortar: height, colour, roughness and where the stone shows."""
    px = metres(m); r = rng(seed)
    rows = []
    while sum(rows) < m: rows.append(r.choice([.11, .14, .17, .2, .24], p=[.16, .26, .28, .2, .1]))
    def widths(k, r):
        w = []
        while sum(w) < m: w.append(rows[k] * r.uniform(1.0, 2.7) if r.random() > .1 else rows[k] * r.uniform(.6, .9))
        return w
    wx = noise(seed + 1, 3, 12) * 7 + noise(seed + 2, 14, 60) * 3.4
    wy = noise(seed + 3, 2, 9) * 8 + noise(seed + 4, 12, 50) * 3.4
    ids, *_ = courses(rows, widths, seed + 5, wx=wx, wy=wy)
    # some long stones are two thin ones on top of each other
    L = Laid(ids); cy = centre(L)[1]
    span = np.array([o[0].stop - o[0].start if o else 0 for o in nd.find_objects(ids + 1)])
    two = (rng(seed + 6).random(L.n) < .12) & (span * px > .18) & (span < N / 3)
    ids = np.where(two[ids] & (yy + wx * 1.3 > cy + L.norm(seed + 7) * 6), ids + L.n, ids)
    L = Laid(np.unique(ids, return_inverse=True)[1].reshape(N, N).astype(np.int32))
    fine = noise(seed + 8, 40, 300, .4); mid = noise(seed + 9, 10, 60, .6)
    j = (.0045 + .0035 * L.rand(seed + 10) + .0022 * mid + .0013 * fine) / px
    d = L.d - j; face = step(-1.2, 1.6, d); dm = np.maximum(d, 0) * px
    which = L.rand(seed + 11) > .35
    det = np.where(which, L.scatter(scan_h('rock_05', 1.6, 70), seed + 12), L.scatter(scan_h('mossy_rock', 1.6, 70), seed + 13))
    cx, cy = centre(L)
    h = L.rand(seed + 15, .010, .024) * (1 - np.exp(-dm / L.rand(seed + 14, .010, .030) * 2.2)) + .004 + det * 2.0 + L.norm(seed + 16) * .0025
    h += (L.norm(seed + 17) * (xx - cx) + L.norm(seed + 18) * (yy - cy)).clip(-90, 90) * px * .018
    mortar = .0035 + noise(seed + 19, 6, 40) * .0014 + noise(seed + 20, 90, 700, .1) * .00045
    H = lerp(mortar, np.maximum(h, mortar + .0008), face)
    col = pick(L, [(172, 161, 139), (161, 152, 133), (148, 141, 126), (164, 147, 121), (137, 129, 115), (182, 173, 153), (146, 129, 108)], [6, 6, 4, 2, 2, 2.4, .8], seed + 21, .065, .006)
    ton = np.where(which[..., None], L.scatter(tone(S('rock_05', 'diff'), .9, 60, .75), seed + 12), L.scatter(tone(S('sandstone_cracks', 'diff'), .9, 60, 1.6), seed + 13))
    col = col * ton * (1 + .07 * noise(seed + 22, 4, 30))[..., None]
    lich = step(.95, 1.5, noise(seed + 23, 12, 90, .8) + .45 * L.norm(seed + 24)) * step(.004, .02, dm)
    col = mix3(col, rgb(168, 165, 146) * (1 + .12 * fine[..., None]), lich * .55)
    grime = step(.4, 1.8, noise(seed + 25, 6, 60, .8) - .3 * L.norm(seed + 26)); col = col * (1 - .3 * grime)[..., None]
    mc = rgb(184, 175, 155) * (1 + .055 * noise(seed + 27, 60, 700, .1) + .1 * noise(seed + 28, 7, 20) * .6)[..., None]
    col = mix3(mc, col, face) * (1 - .15 * np.exp(-(d / 2.2) ** 2))[..., None]
    return H, col, lerp(.95, .84 + .05 * L.rand(seed + 29) - .04 * fine, face)
def stone():
    H, c, r = rubble(); save('stone', 3.2, H, c, r, size=2048, orm=1024, nstr=.95, q=(78, 74, 66), cavity=.15)


def brick():
    m = 2.0; px = metres(m); s = 210
    wx = noise(s, 3, 20) * 1.6 + noise(s + 1, 25, 120) * 1.3; wy = noise(s + 2, 2, 12) * 2.6 + noise(s + 3, 25, 120) * 1.3
    ids, *_ = courses([1] * 28, lambda k, r: [2, 1] * 6, s + 4, bond=lambda k: (k % 2) * .125 + rng(k).uniform(-.006, .006), wx=wx, wy=wy, jitter=.05)
    L = Laid(ids); fine = noise(s + 5, 60, 500, .3); mid = noise(s + 6, 15, 90, .6)
    j = (.0042 + .0016 * L.rand(s + 7) + .0012 * mid + .0009 * fine) / px; d = L.d - j; face = step(-1, 1.5, d); dm = np.maximum(d, 0) * px
    dep = noise(s + 9, 20, 200, .7); spall = step(1.0, 1.35, L.norm(s + 10) * .75 + noise(s + 11, 8, 60) * .6)
    h = .006 * (1 - np.exp(-dm / .0045)) + L.scatter(scan_h('rock_05', 1.2, 40), s + 8, False) * 1.1 + L.norm(s + 12) * .0011 + dep * .00025 - spall * .006 + .004
    mortar = .0028 + noise(s + 13, 6, 40) * .0009 + noise(s + 14, 120, 700, 0) * .00035
    H = lerp(mortar, np.maximum(h, .001), face)
    col = pick(L, [(132, 90, 74), (122, 83, 69), (143, 102, 84), (111, 78, 67), (99, 76, 68), (149, 116, 96), (86, 72, 67)], [7, 7, 4, 4, 2, 1.2, .5], s + 15, .065, .012)
    col = col * L.scatter(tone(S('rock_05', 'diff'), .75, 50, .7), s + 8, False) * (1 + .05 * dep)[..., None]
    col = mix3(col, rgb(163, 121, 98), spall * .5)
    bloom = step(.5, 1.9, noise(s + 16, 8, 60, .8) + .3 * L.norm(s + 17)); col = mix3(col, rgb(172, 160, 143), bloom * .34 * (.8 + .2 * fine))
    col = col * (1 - .3 * step(.5, 1.9, noise(s + 18, 8, 40, .8)))[..., None]
    mc = rgb(156, 146, 128) * (1 + .06 * noise(s + 19, 90, 700, 0) + .12 * noise(s + 20, 3, 25))[..., None]
    col = mix3(mc, col, face) * (1 - .18 * np.exp(-(d / 2.2) ** 2))[..., None]
    save('brick', m, H, col, lerp(.95, .86 + .04 * L.rand(s + 21), face), orm=1024)


def flag():
    m = 3.0; px = metres(m); s = 310
    wx = noise(s, 2, 14) * 2.5 + noise(s + 1, 20, 90) * 1.4; wy = noise(s + 2, 2, 14) * 2.5 + noise(s + 3, 20, 90) * 1.4
    ids, *_ = courses([.55, .45, .6, .5, .4, .5], lambda k, r: r.uniform(.45, .85, 5), s + 4, wx=wx, wy=wy)
    L = Laid(ids); fine = noise(s + 5, 60, 500, .3); mid = noise(s + 6, 8, 60, .7)
    d = L.d - (.004 + .0012 * mid + .0008 * fine) / px; face = step(-1, 1.5, d); dm = np.maximum(d, 0) * px
    worn = blur(L.d, 20) * px
    h = .004 * (1 - np.exp(-dm / .008)) - .004 * step(.05, .25, worn) + L.scatter(scan_h('sandstone_cracks', 2, 60), s + 7) * .3 + L.norm(s + 8) * .0012 + mid * .0003 + .006
    H = lerp(.002 + noise(s + 9, 80, 500, 0) * .0004, h, face)
    col = pick(L, [(158, 148, 128), (146, 138, 121), (168, 158, 138), (132, 126, 113), (150, 139, 119)], [4, 4, 3, 2, 1.2], s + 10, .05, .005)
    col = col * L.scatter(tone(S('sandstone_cracks', 'diff'), .75, 80, 1.3), s + 7) * (1 + .05 * noise(s + 11, 3, 40, .8))[..., None]
    col = col * (1 - .22 * step(.6, 1.8, noise(s + 12, 5, 70, .7)))[..., None]
    col = mix3(rgb(92, 85, 73) * (1 + .1 * fine[..., None]), col, face)
    save('flag', m, H, col, lerp(.93, .62 + .1 * noise(s + 13, 3, 30).clip(-1, 1) - .1 * step(.05, .2, worn), face))


def cobble():
    m = 4.0; px = metres(m); s = 410; n = 36
    wx = noise(s, 2, 8) * 5 + noise(s + 1, 24, 160) * 1.5; wy = noise(s + 2, 1, 6) * 7 + noise(s + 3, 24, 160) * 1.5
    ids, *_ = courses(rng(s).uniform(.78, 1.22, n), lambda k, r: r.uniform(.7, 1.6, 30), s + 4, wx=wx, wy=wy)
    L = Laid(ids); fine = noise(s + 5, 80, 600, .2); mid = noise(s + 6, 20, 100, .6)
    j = (.0024 + .0026 * L.rand(s + 7) + .0013 * mid + .001 * fine) / px; d = L.d - j; dm = np.maximum(d, 0) * px; face = step(-1.5, 2, d)
    sink = noise(s + 10, 1, 5) * .006; cx, cy = centre(L)
    h = .017 * (1 - np.exp(-dm / L.rand(s + 8, .006, .013))) + .03 * np.minimum(dm, .04) + L.scatter(scan_h('rock_05', 1.1, 40), s + 9) * 1.1 + L.norm(s + 11) * .0032 + sink
    h += (L.norm(s + 12) * (xx - cx) + L.norm(s + 13) * (yy - cy)).clip(-40, 40) * px * .022
    dirt = .0074 + noise(s + 14, 8, 40, .7) * .0022 + sink + noise(s + 15, 150, 700, 0) * .0007
    H = np.maximum(lerp(.004 + sink, h, face), dirt); top = step(.0002, .0028, H - dirt)
    col = pick(L, [(122, 118, 112), (108, 106, 103), (134, 128, 118), (96, 95, 95), (128, 116, 102), (112, 112, 116), (141, 131, 116)], [5, 5, 4, 3, 2.2, 2, 1.4], s + 16, .07, .012)
    col = col * L.scatter(tone(S('rock_05', 'diff'), .86, 40, .75), s + 9) * (1 + .07 * noise(s + 17, 250, 1000, 0))[..., None]  # granite's salt and pepper
    polish = step(.012, .03, dm) * step(-.5, 1.2, noise(s + 18, 2, 12)); col = col * (1 + .07 * polish)[..., None]
    earth = rgb(112, 101, 83) * (1 + .13 * noise(s + 19, 60, 700, .1) + .12 * noise(s + 20, 3, 20))[..., None]
    gr = step(1.35, 1.6, noise(s + 21, 180, 900, 0)); earth = mix3(earth, rgb(136, 128, 114), gr * .6)
    mo = step(.6, 1.6, noise(s + 22, 7, 60, .7) + .25 * fine); earth = mix3(earth, rgb(74, 78, 44) * (1 + .22 * fine[..., None]), mo * .75)
    film = step(.3, 1.8, noise(s + 23, 8, 60, .7)) * .4 * (1 - .4 * polish)
    col = mix3(earth, mix3(col, rgb(112, 101, 84), film), top)
    H = H + (1 - top) * (gr * .0014 + mo * .001 * (1 + .5 * fine))
    save('cobble', m, H, col, lerp(.93, .7 - .13 * polish + .1 * film, top), size=2048, orm=1024, nstr=.85, q=(74, 70, 62))


# ---------------------------------------------------------------- lime render: cream, rose and the indoor plaster share one relief
render_m = 3.2; _r = []
def line(e):
    """Distance in px to where e is 0, however slowly e changes there."""
    return e / np.maximum(np.hypot(np.roll(e, 1, 0) - np.roll(e, -1, 0), np.roll(e, 1, 1) - np.roll(e, -1, 1)) / 2, .6)
def render_h():
    metres(render_m); s = 510
    trowel = noise(s, 5, 20, .6, 1, 1.6) * .0011 + noise(s + 1, 14, 90, .7, 1.5, 1) * .0006
    grit = scan_h('sandstone_cracks', 1.6, 40) * .8 + noise(s + 2, 160, 900, 0) * .00022 + warp(from_normal(fitout('wall.plaster-clay', 1), 1.), noise(s + 3, 2, 8) * 20, 0) * .25
    pit = step(2.1, 2.8, noise(s + 4, 60, 300, .1)); chip = step(2.45, 2.6, noise(s + 5, 14, 160, .6))
    wxy = noise(s + 6, 5, 50, .8) * 22, noise(s + 7, 5, 50, .8) * 22
    _, d0, d1 = cells(7, s + 28); crack = np.exp(-(line(warp(d1 - d0, *[w * .6 for w in wxy])) / .7) ** 2) * step(.3, 1.3, noise(s + 9, 1.5, 8)) * .55
    _, d0, d1 = cells(260, s + 10); craze = np.exp(-(line(warp(d1 - d0, wxy[0] * .4, wxy[1] * .4)) / .9) ** 2) * step(.8, 1.7, noise(s + 11, 1.5, 9)) * .7
    return trowel + grit - pit * .0012 - chip * .003 - crack * .003 - craze * .0012, dict(crack=crack, craze=craze, chip=chip, pit=pit)
def render_col(base, s, under, dirt=1.):
    if not _r: _r.append(render_h())
    H, k = _r[0]; under = np.float32(under)
    col = base * (1 + .02 * noise(s, 2, 6) + .02 * noise(s + 1, 8, 90, .6) + .02 * noise(s + 2, 150, 900, 0))[..., None]
    col = col * clip(lerp(1, flat(fitout('wall.plaster-white', 0, 2), 300), .3 * dirt), 0, 1.5)
    col = mix3(col, under, step(-.2, 1.4, noise(s + 3, 6, 50, .8)) * .2)  # limewash worn through
    col = col * (1 - np.float32([.035, .045, .06]) * dirt * step(.3, 2., noise(s + 4, 6, 90, .7, .8, 1.5))[..., None])
    col = col * (1 - .05 * dirt * step(0, 1.6, noise(s + 5, 8, 60, .6)))[..., None]
    col = col * (1 - .5 * k['crack'] - .3 * k['craze'] - .22 * k['pit'])[..., None]
    return H, mix3(col, under * .92, k['chip'] * .8), clip(.9 + .03 * noise(s + 6, 4, 60) + .05 * k['chip'])
def cream():
    H, c, r = render_col(rgb(206, 196, 174), 540, rgb(176, 167, 149)); save('cream', render_m, H, c, r, size=2048, orm=1024, q=(80, 74, 66))
def rose(): colour_only('rose', render_col(rgb(186, 159, 142), 560, rgb(181, 164, 147))[1])
def plaster(): colour_only('plaster', render_col(rgb(204, 199, 186), 580, rgb(182, 174, 158), .6)[1])
def colour_only(key, c, size=1024, q=80):
    f = f'{OUT}/surf_{key}_c.webp'; Image.fromarray((clip(shrink(c, size)) * 255 + .5).astype(np.uint8)).save(f, quality=q, method=6)
    print(key, os.path.getsize(f) // 1024, 'KB', np.round(c.mean((0, 1)) * 255), flush=True)


# ---------------------------------------------------------------- roofs
def hung(s, m, rows, across):
    """Overlapping courses: units, and t = 0 at the top of the part that shows, 1 at its lower edge."""
    metres(m); wx = noise(s, 3, 20) * 2; wy = noise(s + 1, 2, 10) * 2.4 + noise(s + 2, 20, 90) * 1.1
    def lay(wy): return courses([1] * rows, lambda k, r: [1] * across, s + 3, bond=lambda k: ((k % 2) * .5 + rng(s + k).uniform(-.1, .1)) / across, wx=wx, wy=wy, jitter=.05)
    wy = wy + Laid(lay(wy)[0]).norm(s + 4) * 3.  # lower edges hang unevenly
    ids, row, _ = lay(wy); t = ((yy + wy) % N - row * N / rows) / (N / rows)
    return Laid(ids), clip(t)
def roof_():
    s = 610; m = 2.4; L, t = hung(s, m, 20, 14); fine = noise(s + 5, 60, 500, .3); mid = noise(s + 6, 12, 80, .7)
    gap = step(0, 2.2, L.d - .5 - .5 * mid); chip = step(1.75, 1.95, noise(s + 7, 18, 120, .7) + .5 * step(.75, 1, t))
    h = .013 * t + L.norm(s + 8) * .0022 * (t - .4) ** 2 + L.norm(s + 9) * .0022 * t + L.scatter(scan_h('rock_05', 1.2, 40), s + 10) * .75 + mid * .0003 - chip * .005
    h = h * lerp(1, gap, .8) - (1 - gap) * .006 * t
    col = pick(L, [(126, 91, 74), (115, 83, 69), (137, 103, 84), (103, 78, 67), (92, 75, 67), (133, 112, 93)], [6, 6, 3, 4, 3, 2], s + 11, .08, .012) * L.scatter(tone(S('rock_05', 'diff'), .8, 40, .7), s + 10)
    weather = step(-.6, 1.6, noise(s + 12, 7, 80, .7)); col = mix3(col, rgb(100, 90, 78), weather * .42)
    lic = step(1.45, 1.8, noise(s + 13, 60, 420, .45) + .55 * L.norm(s + 14)); col = mix3(col, rgb(150, 148, 129) * (1 + .1 * fine[..., None]), lic * .75)
    yel = step(2.3, 2.6, noise(s + 15, 70, 420, .45) + .5 * L.norm(s + 16)); col = mix3(col, rgb(150, 127, 74), yel * .6)
    moss = step(1.0, 1.9, noise(s + 17, 12, 200, .6) + .9 * (1 - step(0, .3, t)) - .3 + .6 * (1 - gap)); col = mix3(col, rgb(70, 74, 40) * (1 + .25 * fine[..., None]), moss * .85)
    h += moss * .003 * (1 + .4 * fine) + lic * .0006
    col = col * lerp(.5, 1, gap)[..., None] * (1 - .42 * np.exp(-t / .07))[..., None]
    save('roof', m, h, col, clip(.86 + .06 * weather + .05 * lic))
def slate():
    s = 660; m = 2.4; L, t = hung(s, m, 20, 12); fine = noise(s + 5, 60, 500, .3); mid = noise(s + 6, 12, 80, .7)
    gap = step(0, 1.8, L.d - .3 - .3 * mid); chip = step(1.9, 2.0, noise(s + 7, 18, 120, .7) + .5 * step(.7, 1, t))
    cleft = blur(np.round(noise(s + 8, 4, 40, 1., 1, 1.8) * 2.2 + L.norm(s + 9)) * .0005, 1.2)
    h = .0065 * t + L.norm(s + 10) * .0011 * t + cleft + fine * .00008 - chip * .004; h = h * lerp(1, gap, .8) - (1 - gap) * .004 * t
    col = pick(L, [(88, 92, 98), (78, 82, 88), (99, 101, 104), (70, 73, 79), (92, 90, 88), (86, 92, 92)], [6, 6, 3, 4, 1.2, 2], s + 11, .07, .006) * (1 + .05 * fine + .07 * noise(s + 12, 5, 90, .7, 1, 2.5))[..., None]
    lic = step(1.5, 1.85, noise(s + 13, 60, 420, .45) + .5 * L.norm(s + 14)); col = mix3(col, rgb(136, 137, 126) * (1 + .1 * fine[..., None]), lic * .7)
    moss = step(1.4, 2.3, noise(s + 17, 12, 200, .6) + .9 * (1 - step(0, .3, t))); col = mix3(col, rgb(72, 76, 48) * (1 + .22 * fine[..., None]), moss * .75)
    col = col * lerp(.45, 1, gap)[..., None] * (1 - .42 * np.exp(-t / .06))[..., None]
    save('slate', m, h + moss * .002, col, clip(.58 + .04 * mid + .3 * lic + .3 * moss))


# ---------------------------------------------------------------- wood (grain runs up the tile)
def planks():
    m = 2.0; metres(m); s = 710; c = S('WoodFloor041', 'diff'); h = from_normal(S('WoodFloor041', 'nor'), m, True); h -= blur(h, 200)
    c = c * lerp(1, .24 / np.maximum(blur(lum(c), 22), .05), .7)[..., None]  # even out the photo's pale boards
    c = lerp(c, lum(c)[..., None] * rgb(268, 252, 232), .4) * 1.62
    worn = step(-.2, 1.6, noise(s, 2, 30, .8, 1, 2.5)); c = mix3(c, (lum(c) * 1.05 + .05)[..., None] * rgb(255, 238, 212), worn * .5)
    dirt = step(.4, 1.9, noise(s + 1, 3, 50, .8)); c = c * (1 - .22 * dirt)[..., None]
    save('planks', m, h * 5 + (lum(flat(c, 12)) - 1) * .0004, c, clip(.78 - .1 * worn + .12 * dirt))
def barn():
    """The scanned lap boards stood on end, with an old tar wash weathered off in streaks."""
    m = 1.5; metres(m); s = 760; c = np.rot90(S('brown_planks_04', 'diff')).copy(); h = np.rot90(scan_h('brown_planks_04', 1.2, 400)).copy()
    l = np.maximum(lum(c), .02); g = noise(s, 2, 25, .8, 1, 5); streak = noise(s + 1, 20, 300, .5, 1, 14)
    base = lerp(c / l[..., None], np.float32(1), .55) * (l ** 1.1 * .92)[..., None] * rgb(250, 238, 222)
    tar = step(-.6, 1.2, g + .35 * streak); base = mix3(base, base * rgb(147, 130, 115), tar * .8) * (1 + .1 * streak)[..., None]
    green = step(.9, 2., noise(s + 2, 3, 40, .8, 1, 3)); base = mix3(base, rgb(92, 94, 72) * (l / l.mean())[..., None], green * .4)
    save('barn', m, h * 1.2 + streak * .00025, base, clip(.88 - .06 * tar))
def grain(s, along=9):
    """Sawn timber with knots: growth rings, fibre, drying checks, knots."""
    wx = noise(s, 1.5, 6, 1, 1, 4) * 26 + noise(s + 1, 5, 30, 1, 1, 6) * 5; r = rng(s + 2); kn = np.zeros((N, N), np.float32); push = kn.copy()
    for _ in range(5):
        x, y, q = r.uniform(0, N), r.uniform(0, N), r.uniform(14, 30); dx, dy = (xx - x + N / 2) % N - N / 2, (yy - y + N / 2) % N - N / 2
        kn = np.maximum(kn, np.exp(-(np.sqrt(dx ** 2 + (dy / 1.7) ** 2) / q) ** 4)); push += np.sign(dx) * q * 1.3 * np.exp(-(dx / q / 2) ** 2) * np.exp(-(dy / q / 4.5) ** 2)
    x = xx + wx - push
    return take(noise(s + 3, 26, 500, .35, 1, 60), x, yy), take(noise(s + 4, 150, 1000, 0, 1, 26), x, yy), step(2.05, 2.5, take(noise(s + 5, 55, 420, .5, 1, along * 5), x, yy) + .45 * noise(s + 6, 3, 14, .5, 1, 3)), kn
def timber():
    m = 1.0; metres(m); s = 810; g, fib, ck, kn = grain(s); w = noise(s + 9, 1.5, 20, .8, 1, 3)
    col = mix3(np.broadcast_to(rgb(118, 104, 87), (N, N, 3)), rgb(82, 68, 54), step(-.9, 1.3, g) * .8) * (1 + .09 * fib + .09 * w)[..., None]
    col = mix3(col, rgb(140, 131, 117) * (1 + .09 * fib + .06 * g)[..., None], step(.1, 1.5, w) * .55); col = mix3(col, rgb(58, 45, 36), kn * .7) * (1 - .72 * ck)[..., None]
    adze = noise(s + 10, 5, 16, .5, 1, 1.4) * .0016; worm = step(2.7, 3., noise(s + 11, 130, 330, 0)); col = col * (1 - .5 * worm)[..., None]
    save('timber', m, adze - g * .00035 + fib * .0001 - ck * .003 - worm * .0015, col, clip(.84 + .04 * g))
def trim():
    m = 1.0; metres(m); s = 850; g, fib, ck, kn = grain(s, 14); brush = noise(s + 6, 60, 600, .1, 1, 22); w = noise(s + 7, 2, 40, .9)
    craq = step(1.7, 2.3, noise(s + 8, 90, 600, .3, 1, 14) + .6 * w); flake = step(1.95, 2.05, w + .5 * noise(s + 9, 30, 400, .4, 1, 4) + .3 * g)
    paint = rgb(206, 202, 192) * (1 + .018 * brush + .03 * w)[..., None] * (1 - np.float32([.1, .13, .18]) * step(.2, 2., noise(s + 10, 2, 60, .8, 1, 2))[..., None])
    paint = paint * (1 - .3 * craq * (1 - flake))[..., None]; bare = rgb(136, 122, 104) * (1 + .1 * fib - .13 * g)[..., None]
    save('trim', m, brush * .00007 - craq * .0002 - flake * .0006 - ck * flake * .002 - g * .0001 * flake, mix3(paint, bare, flake), lerp(.56 + .05 * w, .88, flake))
def plank_photo(lx, ly, k):
    """The scanned planks as loose boards: lx 0..1 across, ly px along, k which board. -> grey 0..1 round 1, relief."""
    if 'pl' not in memo:
        c = lum(np.rot90(S('brown_planks_04', 'diff'))); h = np.rot90(scan_h('brown_planks_04', 1.2, 60)); memo['pl'] = np.ascontiguousarray(c / blur(c, 170)), np.ascontiguousarray(h)
    x = (np.array([420, 760, 1095, 1430])[k % 4] + np.clip(lx, 0, 1) * 262) % N  # clear of the laps
    y = ly + k * 377; y = np.abs((y + N) % (2 * N) - N) * .985 + 12  # there and back: the photo's ends never meet
    return take(memo['pl'][0], x, y), take(memo['pl'][1], x, y)
def boards(lx, ly, k, seed, pal, p):
    k = np.asarray(k, np.int32); n = int(k.max()) + 1; r = rng(seed); f, h = plank_photo(lx, ly, k + r.integers(0, 9, n)[k] * 4 + r.integers(0, 4, n)[k])
    c = np.array(pal, np.float32)[r.choice(len(pal), n, p=np.array(p) / sum(p))] / 255 * (1 + r.normal(0, .06, (n, 1)))
    return c[k].astype(np.float32) * clip(f, .3, 1.6)[..., None] ** 1.25, h * 1.2 + r.normal(0, .0006, n)[k]
def cart():
    m = 1.0; metres(m); s = 880; q = ((xx + noise(s + 6, 2, 9, 1, 1, 3) * 1.5) % N) / N * 6; L = Laid(np.int32(q)); gap = step(1, 5, L.d)
    col, h = boards(q % 1, yy, np.int32(q), s + 7, [(121, 103, 83), (110, 95, 78), (131, 115, 96), (100, 86, 71)], [1, 1, 1, 1]); l = lum(col)
    col = mix3(col, rgb(130, 124, 113) * (l / l.mean())[..., None], step(-.2, 1.6, noise(s + 9, 5, 60, .7, 1, 3)) * .55)
    mud = step(.4, 2.2, noise(s + 10, 6, 200, .6)); col = mix3(col, rgb(104, 90, 70), mud * .4) * lerp(.22, 1, gap)[..., None]
    save('cart', m, h - (1 - gap) * .008, col, clip(.85 + .06 * mud))
def nail(col, H, x, y, r=6):
    d = np.hypot(xx - x, yy - y); st = np.exp(-(np.abs(xx - x) / 5) ** 2) * np.exp(-np.maximum(yy - y, 0) / 40) * (yy > y - 4)
    return mix3(col, rgb(76, 58, 46), np.maximum(1 - step(r - 1, r + 1, d), st * .45)), H - .001 * (1 - step(r - 1, r + 1, d))
def crate():
    """One whole face: six boards behind a nailed frame with a diagonal brace."""
    m = 1.1; metres(m); s = 910; fr = .115 * N; zero = np.zeros((N, N), np.int32)
    pal, p = [(152, 129, 98), (141, 119, 91), (160, 138, 108), (131, 111, 86)], [3, 3, 2, 2]
    q = clip((xx + noise(s + 1, 2, 8, 1, 1, 3) * 2) / N, 0, .9999) * 6; L = Laid(np.int32(q)); gap = step(1.5, 5, L.d)
    col, H = boards(q % 1, yy, np.int32(q), s + 2, pal, p); col = col * lerp(.2, 1, gap)[..., None]; H = H - (1 - gap) * .008
    def lay(d, a, b, seed, col, H, z):
        c2, h2 = boards(a, b, zero, seed, pal, p); e = step(0, 3, d); sh = np.exp(-np.maximum(-d, 0) / 14) * (d < 0)
        return mix3(col * (1 - .45 * sh)[..., None], c2 * lerp(.72, 1, step(0, 7, d))[..., None], e), lerp(H, h2 + z, e)
    o = (xx - yy) / np.sqrt(2); al = (xx + yy) / np.sqrt(2); w = fr * .92
    col, H = lay(w / 2 - np.abs(o), o / w + .5, al, s + 20, col, H, .013); wob = noise(s + 21, 3, 20) * 1.2
    for i, y in enumerate((yy, N - 1 - yy)): col, H = lay(fr - y + wob, y / fr, xx, s + 30 + i * 3, col, H, .018)
    for i, x in enumerate((xx, N - 1 - xx)): col, H = lay(np.minimum(fr - x + wob, np.minimum(yy, N - 1 - yy) - fr - 2), x / fr, yy, s + 40 + i * 3, col, H, .018)
    r = rng(s + 50)
    for i in range(7):
        for y in (fr * .5, N - fr * .5): col, H = nail(col, H, (i + .5) / 7 * N + r.normal(0, 14), y + r.normal(0, 12))
    for y in (.2, .4, .6, .8):
        for x in (fr * .5, N - fr * .5): col, H = nail(col, H, x + r.normal(0, 12), y * N)
    col = col * (1 - .22 * step(.2, 2.2, noise(s + 60, 4, 200, .6)) - .22 * step(.75, 1, 1 - V))[..., None]; col = mix3(col, rgb(120, 113, 101), step(-.1, 2., noise(s + 61, 4, 200, .6, 1, 2)) * .5)
    save('crate', m, H, col, .84, nstr=.9, ao=.8)


# ---------------------------------------------------------------- ground
def pebbles(P, r, n, a, b, z):
    for _ in range(n):
        q = r.uniform(a, b); c = np.array([(126, 118, 106), (108, 100, 90), (142, 132, 114), (94, 90, 86)][r.integers(4)], np.float32) / 255 * r.uniform(.8, 1.15)
        P.pebble(*r.uniform(0, N, 2), q, r, z * .3, c)
def straw(P, r, l0, l1, w0, w1, z, bright=1.):
    c = np.array([(172, 150, 104), (156, 134, 90), (186, 166, 122), (138, 116, 78), (150, 138, 104)][r.integers(5)], np.float32) / 255 * r.uniform(.75, 1.12) * bright
    z0 = r.uniform(0, z); P.strand(*r.uniform(0, N, 2), r.uniform(0, 6.3), r.uniform(l0, l1), r.uniform(w0, w1), z0, z0 + r.normal(0, z * .5), c, c * .9, r.normal(0, .12), tip=.03)
def grass():
    m = 4.0; metres(m); s = 1010; r = rng(s); f = tone(S('forrest_ground_03', 'diff'), .85, 120)
    big = noise(s, 3, 9, .6); mid = noise(s + 1, 5, 40, .7); lush = step(-1.9, -.1, big + .6 * mid)
    P = Pile(mid * .004 + scan_h('forrest_ground_03', 2, 120) * 1.5, mix3(rgb(104, 94, 74) * f, rgb(78, 74, 45) * f, lush) * .8)
    n = 60000; X, Y = r.uniform(0, N, (2, n)); A = noise(s + 2, 2, 10) * 1.3
    greens = np.array([(94, 99, 54), (83, 91, 48), (106, 107, 62), (118, 112, 72), (136, 122, 84), (152, 136, 98), (72, 80, 43)], np.float32) / 255
    for i in range(n):
        xi, yi = int(X[i]), int(Y[i]); q = lush[yi, xi]
        if r.random() > .12 + .9 * q: continue
        dry = r.random() > .72 + .2 * q
        c = greens[r.integers(4, 6) if dry else r.choice([0, 1, 2, 3, 6], p=[.3, .26, .2, .1, .14])] * r.uniform(.78, 1.18)
        P.strand(X[i], Y[i], A[yi, xi] + r.normal(0, 1.1), r.uniform(18, 46) * (.7 if dry else 1), r.uniform(1.0, 2.1), r.uniform(0, .006), r.uniform(.002, .022) * r.uniform(.4, 1), c * .55, c * 1.1, r.normal(0, .35), tip=.6)
    for _ in range(900):  # clover here and there
        x, y = r.uniform(0, N, 2)
        if mid[int(y), int(x)] + big[int(y), int(x)] < .5: continue
        a = r.uniform(0, 6.28); sz = r.uniform(8, 14); c = rgb(74, 84, 48) * r.uniform(.85, 1.15)
        for k in range(3): b = a + k * 2.09; P.leaf(x + np.cos(b) * sz * .5, y + np.sin(b) * sz * .5, b, sz, sz * .85, .014, 0, 0, c)
    c = P.c * (1 + .1 * mid + .1 * big)[..., None]; c = lerp(c, lum(c)[..., None], .08)
    save('grass', m, P.h, c, .94, size=2048, orm=512, nstr=.55, ao=.5, q=(70, 62, 60), cavity=.5)
def dirt():
    m = 2.5; metres(m); s = 1060; r = rng(s); mid = noise(s, 3, 40, .8); c = rgb(120, 107, 87) * tone(S('forrest_ground_03', 'diff'), .85, 120) * (1 + .1 * mid)[..., None]
    P = Pile(scan_h('forrest_ground_03', 2, 120) * 1.6 + mid * .003 + noise(s + 1, 90, 600, .2) * .0006, c); pebbles(P, r, 700, 3, 11, .004)
    for _ in range(1500): straw(P, r, 60, 200, 1.6, 3.2, .006)
    save('dirt', m, P.h, P.c * (1 - .25 * step(.3, 1.8, noise(s + 2, 2, 20, .8)))[..., None], .94, ao=.7)
def hay():
    m = 1.6; metres(m); s = 1090; r = rng(s); P = Pile(noise(s, 3, 12) * .008, np.ones((N, N, 3), np.float32) * rgb(92, 74, 46))
    for i in range(17000): straw(P, r, 90, 380, 2.2, 5.2, .012 + .022 * i / 17000, .62 + .4 * i / 17000)
    save('hay', m, blur(P.h, .7), P.c * (1 + .08 * noise(s + 1, 2, 12))[..., None], .85, nstr=.55, ao=.45, cavity=.6)
def mud():
    m = 4.0; px = metres(m); s = 1110; r = rng(s); w = noise(s, 2, 30, 1.1)
    h = w * .009 + noise(s + 1, 12, 60, .5, .4, 1.6) * .0022 + noise(s + 2, 60, 500, .5) * .0005 + scan_h('forrest_ground_03', 2, 60) * .5; lo = 1 - step(-1, .2, w)
    c = rgb(84, 74, 56) * (1 + .09 * noise(s + 3, 4, 60, .7) + .05 * noise(s + 4, 150, 800, 0))[..., None]; c = mix3(c, rgb(62, 62, 43), step(0, 1.6, noise(s + 5, 3, 40, .8)) * .6)
    P = Pile(h, c * tone(S('forrest_ground_03', 'diff'), .8, 60, .5))
    for _ in range(420):
        q = 4 + 20 * r.random() ** 3; x, y = r.uniform(0, N, 2); cc = np.array([(98, 92, 80), (78, 74, 64), (112, 104, 88)][r.integers(3)], np.float32) / 255; z = h[int(y), int(x)] - .003
        P.pebble(x, y, q, r, z, cc)
    save('mud', m, P.h, mix3(P.c, P.c * .72, lo), lerp(.62, .3, lo), nstr=.9)


# ---------------------------------------------------------------- plants
def hedge():
    m = 1.6; metres(m); s = 1210; r = rng(s); P = Pile(np.full((N, N), -.08, np.float32), np.ones((N, N, 3), np.float32) * rgb(30, 28, 19))
    for _ in range(500): P.strand(*r.uniform(0, N, 2), r.normal(-1.57, .9), r.uniform(150, 420), r.uniform(3, 7), -.075, r.uniform(-.06, -.03), rgb(70, 58, 45), rgb(84, 70, 52), r.normal(0, .2), tip=.1)
    pal = np.array([(62, 74, 38), (72, 84, 42), (54, 65, 35), (84, 94, 50), (98, 100, 58), (108, 92, 54)], np.float32) / 255; lump = noise(s + 1, 3, 9); n = 8200
    for i in range(n):
        x, y = r.uniform(0, N, 2); q = i / n; L = r.uniform(42, 82); c = pal[r.choice(6, p=[.26, .24, .2, .16, .1, .04])] * r.uniform(.8, 1.15) * (.5 + .55 * q)
        P.leaf(x, y, r.normal(-1.57, 1.3), L, L * r.uniform(.45, .62), -.07 + .07 * q + lump[int(y), int(x)] * .012, r.normal(0, .45), r.normal(-.15, .4), c)
    save('hedge', m, blur(P.h, .6), P.c, .62, nstr=.6, ao=.42, cavity=.75, q=(76, 72, 66))
def bark():
    m = 1.2; metres(m); c = S('bark_brown_02', 'diff'); l = lum(c); f = l / blur(l, 160) * l.mean(); hue = c / np.maximum(l, .03)[..., None]; warm = np.float32([1.06, 1., .88])
    col = f[..., None] * lerp(hue / blur(hue, 120) * warm, warm, .55); col = mix3(col, col * np.float32([.8, .98, .62]), step(.5, 2, noise(1250, 2, 30, .8, 1, 2)) * .6)
    save('bark', m, scan_h('bark_brown_02', m, 200) * 1.3, col * .92, .93)


# ---------------------------------------------------------------- cloth
def weave(n, s, slack=1.):
    """Plain weave with n threads a side: height 0..1, thread brightness."""
    u = (xx + noise(s, 4, 40) * 2.2 * slack) / N * n; v = (yy + noise(s + 1, 4, 40) * 2.2 * slack) / N * n; iu, iv = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - iu - .5, v - iv - .5
    over = np.where((iu + iv) % 2 == 0, .5, -.5); r = rng(s + 2); ta, tb = r.normal(0, 1, n).clip(-1.5, 1.5)[iu % n], r.normal(0, 1, n).clip(-1.5, 1.5)[iv % n]
    ha = np.sqrt(np.maximum(0, 1 - (fu / (.36 + .07 * ta)) ** 2)) * (1 + over * np.cos(fv * np.pi)); hb = np.sqrt(np.maximum(0, 1 - (fv / (.36 + .07 * tb)) ** 2)) * (1 - over * np.cos(fu * np.pi))
    return np.maximum(ha, hb).astype(np.float32) / 1.5, np.where(ha > hb, ta, tb).astype(np.float32)
def burlap():
    m = .8; metres(m); s = 1310; h, t = weave(168, s); c = rgb(148, 126, 91) * (1 + .045 * t + .05 * noise(s + 5, 200, 900, 0))[..., None] * lerp(.42, 1.08, h)[..., None]
    c = mix3(c, rgb(112, 98, 76) * lerp(.65, 1., h)[..., None], step(-.5, 2.2, noise(s + 6, 4, 200, .6)) * .5)
    save('burlap', m, h * .0011 + noise(s + 7, 2, 10) * .003, c, .95, q=(74, 66, 60))
def sandbag():
    m = 1.2; px = metres(m); s = 1340; w, th = weave(240, s + 1, 1.4); wx = noise(s + 2, 3, 12) * 9; wy = noise(s + 3, 3, 12) * 10
    ids, *_ = courses([1, 1.04, .96, 1.02, 1, .98], lambda k, r: [1, 1.05], s + 4, bond=lambda k: (k % 2) * .25 + rng(k + 3).uniform(-.05, .05), wx=wx, wy=wy, jitter=.06); L = Laid(ids); d = L.d * px
    crease = noise(s + 5, 7, 40, .8, .7, 1.5); H = np.sqrt(1 - (1 - clip(d / .075)) ** 2) * .055 + crease * .0024 * (1 + 1.4 * np.exp(-d / .03)) + w * .0008 + noise(s + 6, 3, 9) * .004
    col = pick(L, [(168, 150, 118), (156, 140, 112), (178, 162, 132), (146, 133, 107)], [3, 3, 2, 2], s + 7, .06, .012) * (1 + .035 * th)[..., None] * lerp(.62, 1.06, w)[..., None]
    # the sewn mouth: a line of stitches down one end of each bag
    end = nd.gaussian_filter1d(L.d, 2, axis=1, order=1, mode='wrap') > .6
    sx = np.exp(-((d - .024) / .0016) ** 2) * (np.cos(yy * px / .011 * 2 * np.pi) > -.2) * end; col = mix3(col, rgb(182, 168, 136), sx * .8); H = H + sx * .0016
    col = mix3(col, rgb(108, 94, 72) * lerp(.7, 1, w)[..., None], step(-.2, 1.7, noise(s + 9, 2, 40, .8)) * .55) * (1 - .22 * step(.5, 1.8, noise(s + 10, 1.5, 12)))[..., None]
    save('sandbag', m, H, col * lerp(.6, 1, step(0, .012, d))[..., None], .95, nstr=.7, ao=.35, cavity=.35)
def canvas():
    m = 1.0; metres(m); s = 1370; h, t = weave(256, s, .5); c = rgb(122, 118, 92) * (1 + .025 * t + .03 * noise(s + 6, 4, 30, .8))[..., None] * lerp(.72, 1.04, h)[..., None]
    save('canvas', m, h * .0005 + noise(s + 5, 2, 9, 1.2) * .004, c * (1 - .2 * step(0, 2.6, noise(s + 7, 5, 300, .6)))[..., None], .92, q=(70, 64, 60))
def rope():
    m = .25; metres(m); s = 1390; tw = (U * 6 + V * 5) % 1; st = np.sqrt(np.maximum(1 - (tw * 2 - 1) ** 2, 0)); yarn = np.cos((tw * 7 + V * 40) * 2 * np.pi); fz = noise(s, 90, 700, .1)
    c = rgb(158, 136, 98) * (1 + .1 * yarn + .09 * fz + .08 * noise(s + 1, 2, 20))[..., None] * lerp(.38, 1.05, st)[..., None]; save('rope', m, st * .012 + yarn * .0009 + fz * .0002, c, .93, size=512, orm=256, nstr=.7, ao=.6)


# ---------------------------------------------------------------- metal, glass, cast and cut stone
def iron():
    m = 1.0; metres(m); s = 1410; ham = noise(s, 9, 40, .4); w = noise(s + 1, 2, 60, .8); ru = step(1.5, 2.6, .9 * w + .6 * noise(s + 2, 40, 500, .5)); pits = noise(s + 3, 80, 600, .2)
    rc = mix3(rgb(94, 62, 44) * (1 + .15 * pits)[..., None], rgb(126, 80, 50) * (1 + .12 * pits)[..., None], step(.2, 1.4, noise(s + 4, 12, 200, .5)))
    save('iron', m, ham * .0005 + ru * (.0003 + pits * .00018), mix3(rgb(52, 52, 52) * (1 + .1 * ham)[..., None], rc, ru * .6), lerp(.55 + .06 * ham, .9, ru), .75 * (1 - ru), q=(74, 70, 66))
def metalDark():
    m = 1.0; metres(m); s = 1440; b = scan('Metal009', 'rough'); b = b / blur(b, 60); w = noise(s, 2, 60, .8); scr = step(2.2, 2.7, noise(s + 1, 60, 500, .1, 1, 40)) + step(2.4, 2.8, noise(s + 2, 60, 500, .1, 30, 1))
    ru = step(2.2, 3., w + .7 * noise(s + 3, 60, 500, .3)) * .6; c = mix3(rgb(74, 76, 80) * (1 + .06 * w + .35 * scr)[..., None], rgb(98, 68, 50), ru * .7)
    save('metalDark', m, noise(s + 4, 5, 30) * .0002 - scr * .00004 + ru * .0002, c, clip(lerp(.42 * b + .05 * w, .85, ru), .2), 1 - .8 * ru, size=512)
def truck():
    m = 2.0; metres(m); s = 1470; w = noise(s, 2, 60, .8); f = noise(s + 1, 40, 400, .4); q = w * .6 + f * .8 - .25; chip = step(1.75, 1.85, q); edge = step(1.45, 1.75, q) - chip
    c = mix3(rgb(86, 89, 66) * (1 + .04 * w + .02 * f)[..., None], rgb(104, 104, 82), step(-.5, 2, noise(s + 2, 3, 30, .8)) * .35); c = mix3(c, rgb(98, 66, 47) * (1 + .15 * f[..., None]), chip) * (1 - .15 * edge)[..., None]
    c = mix3(c, rgb(88, 66, 48), step(.9, 2., noise(s + 3, 12, 150, .5, 1, 9)) * .3); dust = step(-.5, 1.5, noise(s + 4, 2, 40, .8)); c = mix3(c, rgb(124, 112, 90), dust * .38)
    save('truck', m, noise(s + 5, 3, 12) * .0008 + noise(s + 6, 300, 900, 0) * .00003 - chip * .0005, c, clip(lerp(.58 + .2 * dust, .9, chip)), q=(76, 72, 66))
def glass():
    m = .6; metres(m); s = 1500; dust = step(-.2, 1.8, noise(s + 1, 2, 60, .8)); drip = step(1.2, 2.6, noise(s + 2, 30, 300, .5, 1, 10)); d = clip(.12 + .45 * dust + .2 * drip)
    c = mix3(np.broadcast_to(rgb(38, 46, 44), (N, N, 3)), rgb(136, 130, 114), d * .45); save('glass', m, noise(s, 3, 14, 1, 1, 1.6) * .0006, c, .05 + .32 * d, size=512, orm=512, alpha=clip(.42 + .4 * d), ao=0)
def concrete():
    m = 2.4; metres(m); s = 1530; L = Laid(np.int32(V * 8)); w = noise(s + 1, 2, 50, .8); hole = step(2.9, 3.2, noise(s + 2, 40, 260, .1)); gr = noise(s + 3, 9, 300, .5, 9, 1)
    c = rgb(146, 142, 133) * lerp(1, flat(fitout('wall.concrete', 0), 260), .7) * (1 + .04 * w + .025 * gr + .02 * noise(s + 4, 200, 900, 0) + .02 * L.norm(s + 5))[..., None]
    c = c * (1 - .16 * step(.2, 2.6, noise(s + 6, 8, 160, .6, 1, 4)))[..., None] * (1 - .4 * hole)[..., None]
    save('concrete', m, L.norm(s) * .0012 + (L.d < 2) * .0012 + gr * .0002 + w * .0005 - hole * .003 + noise(s + 7, 200, 900, 0) * .0001, c, clip(.86 + .05 * w))
def limestone():
    m = 1.5; metres(m); s = 1560; w = noise(s + 1, 2, 60, .8); chip = step(2.2, 2.4, noise(s + 2, 10, 120, .7)); pit = step(1.9, 2.5, noise(s + 3, 90, 400, .1))
    c = rgb(186, 175, 152) * tone(S('sandstone_cracks', 'diff'), .9, 80, .6) * (1 + .05 * w)[..., None] * (1 - np.float32([.17, .18, .19]) * step(-.2, 2.4, noise(s + 4, 5, 200, .6))[..., None])
    c = mix3(c, rgb(124, 122, 104), step(1.1, 1.6, noise(s + 5, 14, 120, .8)) * .5) * (1 - .25 * pit)[..., None]
    save('limestone', m, scan_h('sandstone_cracks', 1.5, 70) * .3 + noise(s, 40, 160, .2, 5, .8) * .0005 * (1 - chip) - chip * .004 - pit * .0012 + w * .0008, c, .88)


def macro():
    """Slow variation the shader reads in world space: R broad, G medium, B fine (for ragged edges)."""
    a = [noise(1610, 1, 7, .9), noise(1611, 3, 24, .8), noise(1612, 5, 110, .8)]
    Image.fromarray((np.dstack([clip(shrink(q, 512) * .2 + .5) for q in a]) * 255 + .5).astype(np.uint8)).save(f'{OUT}/surf_macro.webp', quality=92, method=6)


ALL = dict(stone=stone, brick=brick, flag=flag, cobble=cobble, cream=cream, rose=rose, plaster=plaster, roof=roof_, slate=slate, planks=planks, barn=barn, timber=timber, trim=trim, cart=cart, crate=crate,
           grass=grass, dirt=dirt, hay=hay, mud=mud, hedge=hedge, bark=bark, burlap=burlap, sandbag=sandbag, canvas=canvas, rope=rope, iron=iron, metalDark=metalDark, truck=truck, glass=glass, concrete=concrete, limestone=limestone, macro=macro)
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for k in sys.argv[1:] or ALL: ALL[k]()
