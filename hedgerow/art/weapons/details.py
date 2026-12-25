"""Per-part relief (heights in metres on c.Hx), rubbed-bright areas (c.rub), extra dirt (c.dark) and engraved marks. Names on the guns are invented."""
from surface import *


def _axial(c):
    (at, ax) = c.part['axis3']; q = c.p - np.array(at, np.float32); i = 'xyz'.index(ax); o = [k for k in range(3) if k != i]
    return q[:, i], np.arctan2(q[:, o[1]], q[:, o[0]]), np.hypot(q[:, o[0]], q[:, o[1]]), np.abs(c.n[:, i])


def knurl(c):
    a, t, r, face = _axial(c); R = max(r.max(), 1e-3); n = round(2 * math.pi * R / 0.0013); u = t / (2 * math.pi) * n; v = a / 0.0013
    d = np.minimum(tri(u + v), tri(u - v)) * (face < 0.5) * ss(R * 0.8, R * 0.93, r); on = (face < 0.5) * ss(R * 0.8, R * 0.93, r)
    c.Hx += d * 3.2e-4; c.dark += on * (1 - ss(0.0, 0.35, d)) * 0.55; c.rub += on * ss(0.6, 0.95, d) * 0.55


def bolt(c): c.rub += 0.3 * ss(0.4, 0.6, fbm(c.p, (400, 400, 12), 2, 301)); c.ro += 0.1 * (fbm(c.p, (900, 900, 20), 2, 303) - 0.5)


def mag_ribs(c):
    z, y = c.p[:, 2], c.p[:, 1]; s = np.abs(c.n[:, 0]) > 0.7
    for z0 in (-0.15, -0.131, -0.112):
        d = 0.0032 - np.abs(z - z0 + 0.07 * (y + 0.0)); inside = ss(0, 0.0018, d) * ss(-0.049, -0.045, y) * ss(0.004, -0.004, y); c.Hx += s * inside * 5.5e-4; c.rub += s * inside * 0.16
    c.rub += s * ss(-0.03, 0.0, y) * 0.3 * ss(0.4, 0.62, fbm(c.p, (300, 14, 300), 2, 305))     # drawn in and out of the well


def _panel(c, poly, pitch=0.0017, border=0.0016):
    z, y = c.p[:, 2], c.p[:, 1]; s = np.abs(c.n[:, 0]) > 0.45; d = dist_poly(z, y, poly); k = checker(z, y, pitch)
    wornin = 0.35 + 0.65 * ss(0.62, 0.35, fbm(c.p, 60, 3, 311))
    on = s * ss(border * 0.8, border * 1.0, d); edge = s * ss(border * 0.55, border * 0.3, np.abs(d - border * 0.5))
    c.Hx += on * (np.minimum(k * wornin + (1 - wornin) * 0.6, 0.85) * 4.6e-4 - 4.0e-4) - edge * 3.5e-4
    c.dark += on * (1 - ss(0.0, 0.5, k)) * 0.62 + edge * 0.6; c.ro += on * 0.12


def stock_w(c):
    _panel(c, [(0.052, 0.03), (0.098, 0.022), (0.122, 0.015), (0.13, -0.012), (0.113, -0.03), (0.078, -0.022), (0.054, -0.008)])
    _panel(c, [(-0.425, 0.036), (-0.29, 0.036), (-0.305, 0.0245), (-0.29, 0.012), (-0.4, 0.0165), (-0.425, 0.025)])
    _roundel(c, 0.31, -0.022, 0.0095)


def _roundel(c, z0, y0, r):
    """A small inlaid brass-coloured disc is drawn as a burnt-in stamp: two rings and a wedge."""
    z, y = c.p[:, 2] - z0, c.p[:, 1] - y0; q = np.hypot(z, y); s = c.n[:, 0] > 0.5
    a = s * (ss(0.0009, 0.0004, np.abs(q - r)) + ss(0.0007, 0.0003, np.abs(q - r * 0.72)) + (q < r * 0.6) * ss(0.0007, 0.0003, np.abs(np.abs(z) * 1.6 + y - 0.002)))
    c.dark += 0.75 * np.clip(a, 0, 1); c.Hx -= 2e-4 * np.clip(a, 0, 1)


def receiver_w(c):
    z, y = c.p[:, 2], c.p[:, 1]; s = np.abs(c.n[:, 0]) > 0.7
    c.Hx -= s * ss(0.0006, 0.0002, np.abs(y - 0.0515)) * 3e-4 * (z < 0.0); c.dark += s * ss(0.0007, 0.0002, np.abs(y - 0.0515)) * 0.5 * (z < 0)
    milled = fbm(c.p, (400, 30, 1100), 2, 321); c.Hx += (milled - 0.5) * 1.5e-5


def leather_pad(c): c.ro -= 0.08 * ss(0.4, 0.6, fbm(c.p, 30, 3, 331))


def _side(c, k=0.7): return np.abs(c.n[:, 0]) > k


def _groove(c, mask, d, w=0.0004, depth=3e-4, ink=0.5):
    g = mask * ss(w * 1.6, w * 0.5, np.abs(d)); c.Hx -= depth * g; c.dark += ink * g


def mag_ribs_h(c):
    z, y = c.p[:, 2], c.p[:, 1]; s = _side(c); c.p = c.p.copy()
    for y0 in (-0.004, -0.016, -0.028): i = ss(0, 0.0016, 0.0032 - np.abs(y - y0)) * ss(-0.143, -0.138, z) * ss(-0.077, -0.082, z); c.Hx += s * i * 5e-4; c.rub += s * i * 0.18


def mag_beads(c):
    z, y = c.p[:, 2], c.p[:, 1]; s = _side(c); zc = -0.2005 + 0.05 * np.minimum(0, y + 0.12)
    for i in range(7): y0 = -0.045 - i * 0.021; b = ss(0, 0.0014, 0.0026 - np.abs(y - y0)) * ss(0.0135, 0.011, np.abs(z - zc)); c.Hx += s * b * 6e-4; c.rub += s * b * 0.2
    c.rub += s * ss(-0.05, -0.02, y) * 0.35 * ss(0.4, 0.62, fbm(c.p, (300, 14, 300), 2, 305))


def housing(c): z, y = c.p[:, 2], c.p[:, 1]; _groove(c, _side(c), np.maximum(np.abs(z + 0.2) - 0.021, np.abs(y - 0.0) - 0.014), 0.0006, 3e-4, 0.4)


def tube_s(c): z = c.p[:, 2]; [_groove(c, np.ones(c.n_), z - q, 0.0005, 3e-4, 0.45) for q in (-0.165, 0.105, 0.112)]


def serr_y(c): k = tri(c.p[:, 1] / 0.0021); m = np.abs(c.n[:, 1]) < 0.6; c.Hx += m * (k - 1) * 3.5e-4; c.dark += m * (1 - ss(0, 0.5, k)) * 0.45


def serr_top(c): k = tri(c.p[:, 2] / 0.0019); m = c.n[:, 1] > 0.6; c.Hx += m * (k - 1) * 2.8e-4; c.dark += m * (1 - ss(0, 0.5, k)) * 0.4


def grip_ch(c):
    s = c.part['tag'] if 'tag' in c.part else 0; y = c.p[:, 1]; z = c.p[:, 2] - 0.0235 + 0.27 * (y - 0.008)
    m = _side(c, 0.35); d = np.minimum(0.0138 - np.abs(z), np.minimum(-0.008 - y, y + 0.09)); hole = np.hypot(c.p[:, 2] - (0.032 if c.key == 'wasp' else 0.037), y + 0.045) - 0.0075; d = np.minimum(d, hole)
    k = checker(c.p[:, 2], y, 0.0017); on = m * ss(0.0010, 0.0013, d); worn = 0.4 + 0.6 * ss(0.62, 0.35, fbm(c.p, 60, 3, 311))
    c.Hx += on * (np.minimum(k * worn + (1 - worn) * 0.6, 0.85) * 4.6e-4 - 4e-4); c.dark += on * (1 - ss(0, 0.5, k)) * 0.6; _groove(c, m, d - 0.0005, 0.0004, 3e-4, 0.5); c.ro += on * 0.12


def scale_ch(c):
    y = c.p[:, 1]; z = c.p[:, 2] - 0.0165 + 0.2 * y; m = _side(c, 0.5); d = np.minimum(0.0155 - np.abs(z), np.minimum(-0.0105 - y, y + 0.078))
    dia = np.minimum(*[np.abs(z - 0.0) * 1.0 + np.abs(y + q) * 0.55 - 0.0068 for q in (0.016, 0.0725)]); d = np.minimum(d, dia); k = checker(c.p[:, 2], y, 0.0015); on = m * ss(0.0008, 0.0011, d)
    c.Hx += on * (np.minimum(k, 0.85) * 4e-4 - 3.6e-4); c.dark += on * (1 - ss(0, 0.5, k)) * 0.6; _groove(c, m, d - 0.0004, 0.0004, 3e-4, 0.5); c.ro += on * 0.1


def receiver_a(c):
    z, y = c.p[:, 2], c.p[:, 1]; s = _side(c)
    for z0 in (-0.185, 0.1): i = s * ss(0, 0.002, 0.0035 - np.abs(z - z0)) * ss(0.012, 0.016, y) * ss(0.078, 0.074, y); c.Hx += 7e-4 * i


def cover_a(c):
    z, x = c.p[:, 2], c.p[:, 0]; t = c.n[:, 1] > 0.6
    for x0 in (-0.013, 0.0, 0.013): i = t * ss(0, 0.0018, 0.0032 - np.abs(x - x0)) * ss(-0.16, -0.152, z) * ss(-0.002, -0.01, z); c.Hx += 8e-4 * i


def drum(c):
    a, t, r, face = _axial(c); f = face > 0.6
    for k in range(16): d = np.abs((t / (2 * math.pi) * 16 - k + 8) % 16 - 8) / 16 * 2 * math.pi * r; i = f * ss(0, 0.0016, 0.0028 - d) * ss(0.0245, 0.028, r) * ss(0.0445, 0.041, r); c.Hx += 6e-4 * i; c.rub += 0.12 * i
    rim = (face < 0.5) * (r > 0.066); _groove(c, rim, np.abs(a) - 0.004, 0.0005, 3e-4, 0.5); c.rub += 0.12 * f * ss(0.4, 0.6, fbm(c.p, 200, 3, 341)) * (r > 0.046)


def fore_groove(c): y = c.p[:, 1]; z = c.p[:, 2]; m = ss(-0.425, -0.42, z) * ss(-0.265, -0.27, z) * (np.abs(c.n[:, 2]) < 0.5); [_groove(c, m, y - q, 0.0009, 9e-4, 0.55) for q in (0.004, -0.0025, -0.009, 0.0245)]


def pump(c): z = c.p[:, 2]; m = ss(-0.408, -0.405, z) * ss(-0.252, -0.255, z) * (np.abs(c.n[:, 2]) < 0.8); k = np.abs(((z / 0.0092) % 1) - 0.5) * 0.0092; g = m * ss(0.0022, 0.0004, k); c.Hx -= 1.1e-3 * g; c.dark += 0.6 * m * ss(0.0014, 0.0002, k); c.ro += 0.1 * g


def receiver_k(c):
    z, y = c.p[:, 2], c.p[:, 1]; s = _side(c, 0.55); right = c.n[:, 0] > 0
    P = [(-0.092, 0.006), (-0.092, 0.062), (0.052, 0.062), (0.09, 0.046), (0.1, 0.014), (0.05, 0.002)]; d = dist_poly(z, y, P); open_ = np.where(right, np.maximum(np.abs(z + 0.035) - 0.046, np.abs(y - 0.054) - 0.0145) > 0, True)
    _groove(c, s * open_, d, 0.00035, 2e-4, 0.55); _groove(c, s * open_, d - 0.0028, 0.0002, 1.4e-4, 0.45)
    # hand-cut fan of short strokes in the rear corner
    u, v = z - 0.094, y - 0.012; r = np.hypot(u, v); t = np.arctan2(v, -u); k = (t / 0.11) % 1 - 0.5
    fan = s * (d > 0.0045) * ss(0.012, 0.0135, r) * ss(0.036 + 0.004 * np.cos(np.floor(t / 0.11) * math.pi), 0.033 + 0.004 * np.cos(np.floor(t / 0.11) * math.pi), r) * (t > 0) * (t < 1.7); _groove(c, fan, k * 0.11 * r, 0.00022, 1.5e-4, 0.5)


def stock_k(c): _panel(c, [(0.13, 0.024), (0.175, 0.021), (0.205, 0.012), (0.2, -0.018), (0.17, -0.019), (0.135, -0.004)]); _roundel(c, 0.31, -0.02, 0.009)


def stock_h(c):
    _panel(c, [(0.052, 0.03), (0.09, 0.024), (0.122, 0.015), (0.134, -0.012), (0.115, -0.031), (0.078, -0.022), (0.054, -0.006)]); _panel(c, [(-0.44, 0.036), (-0.3, 0.036), (-0.315, 0.024), (-0.3, 0.011), (-0.42, 0.018)])


def slide(c): y = c.p[:, 1]; z = c.p[:, 2]; k = tri(z / 0.0022); m = (c.n[:, 1] > 0.88) * (z < 0.02) * (z > -0.15) * (np.abs(c.p[:, 0]) < 0.0035); c.Hx += m * (k - 1) * 1.6e-4; c.dark += m * (1 - ss(0, 0.5, k)) * 0.3


def scope(c): a, t, r, f = _axial(c); [_groove(c, f < 0.5, a - q, 0.0004, 2.5e-4, 0.5) for q in (-0.212, -0.2515, 0.0905)]


def sling(c):
    x = c.p[:, 0]; s = c.p[:, 2]; w = fbm(c.p, 90, 3, 351); c.ro += 0.1 * (w - 0.5); k = np.abs(((s / 0.021) % 1) - 0.5) * 0.021


DETAILS = {k: v for k, v in globals().items() if callable(v) and not k.startswith('_') and getattr(v, '__module__', '') == __name__}


def m_warden(L, R):
    engrave(L, -0.206, 0.0608, 'BRACKWATER ORDNANCE WORKS', 0.0036, 0.0003, True); engrave(L, -0.196, 0.0668, 'WARDEN  NO.3', 0.0036, 0.0003, True)
    engrave(L, -0.045, 0.0555, 'S', 0.004, 0.0004, True); engrave(L, -0.232, 0.044, 'B 41739', 0.0042, 0.00035, True)
    engrave(R, 0.0, 0.053, 'B 41739', 0.004, 0.00035)


def m_wasp(L, R): engrave(L, -0.222, -0.002, 'TALLIS', 0.0042, 0.00035, True); engrave(L, -0.222, -0.009, 'NO.8207', 0.0036, 0.0003, True); engrave(L, -0.12, 0.036, 'TALLIS & ROE  WASP II', 0.004, 0.0003, True); engrave(L, 0.02, 0.0105, 'A   S', 0.0034, 0.0003, True); engrave(R, 0.1, 0.036, 'TALLIS & ROE', 0.004, 0.0003)
def m_anvil(L, R): engrave(L, -0.165, 0.042, 'ANVIL MK.IV  LIGHT AUTOMATIC', 0.0058, 0.0004, True); engrave(L, -0.165, 0.0335, 'BRACKWATER ORDNANCE WORKS', 0.0038, 0.0003, True); engrave(L, 0.05, 0.03, 'NO. 1186', 0.0046, 0.00035, True); engrave(R, -0.02, 0.014, 'NO. 1186', 0.0046, 0.00035)
def m_knocker(L, R): engrave(L, -0.082, 0.043, 'HALLOWDENE', 0.0072, 0.0004, True); engrave(L, -0.082, 0.032, 'GUNSMITHS', 0.0046, 0.00032, True); engrave(L, -0.082, 0.022, '12 KNOCKER', 0.0046, 0.00032, True); engrave(R, 0.03, 0.02, 'HALLOWDENE', 0.0056, 0.00035)
def m_heron(L, R): engrave(L, -0.17, 0.0535, 'FENWICK & DAUGHTERS  PATTERN HERON', 0.0042, 0.0003, True); engrave(L, -0.17, 0.0605, 'NO. 00362', 0.0036, 0.0003, True)
def m_pip(L, R): engrave(L, -0.14, 0.0545, 'TALLIS & ROE', 0.005, 0.00035, True); engrave(L, -0.14, 0.0475, 'PIP  9 SHOT', 0.0034, 0.00028, True); engrave(R, -0.095, 0.0505, 'P 7741', 0.0044, 0.00033)


MARKS = dict(warden=m_warden, wasp=m_wasp, anvil=m_anvil, knocker=m_knocker, heron=m_heron, pip=m_pip)
