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


DETAILS = {k: v for k, v in globals().items() if callable(v) and not k.startswith('_') and getattr(v, '__module__', '') == __name__}


def m_warden(L, R):
    engrave(L, -0.206, 0.0608, 'BRACKWATER ORDNANCE WORKS', 0.0036, 0.0003, True); engrave(L, -0.196, 0.0668, 'WARDEN  NO.3', 0.0036, 0.0003, True)
    engrave(L, -0.045, 0.0555, 'S', 0.004, 0.0004, True); engrave(L, -0.232, 0.044, 'B 41739', 0.0042, 0.00035, True)
    engrave(R, 0.0, 0.053, 'B 41739', 0.004, 0.00035)


MARKS = dict(warden=m_warden)
