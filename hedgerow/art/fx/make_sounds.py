"""Every sound in Hedgerow, synthesised from noise, sines and filters. No recordings are used.

  python make_sounds.py [wavdir]  -> client/public/snd/fx_*.mp3 and client/src/audio_sprite.js (offsets)
"""
import os, sys, json, subprocess, tempfile
import numpy as np
from scipy import signal as sg
from scipy.io import wavfile

HERE = os.path.dirname(os.path.abspath(__file__))
SND, JS = os.path.join(HERE, '../../client/public/snd'), os.path.join(HERE, '../../client/src/audio_sprite.js')
SR = 44100
rng = np.random.default_rng(6)
U, G = lambda a, b: rng.uniform(a, b), lambda s=1.0: 1 + rng.normal(0, 0.04 * s)
n_ = lambda d: int(d * SR)
T = lambda d: np.arange(n_(d)) / SR


def noise(d, color=0):
    x = rng.standard_normal(n_(d))
    if color:  # 1 pink-ish, 2 brown-ish
        f = np.fft.rfft(x); k = np.maximum(np.arange(len(f)) / len(f) * SR / 2, 20)
        x = np.fft.irfft(f / k ** (color / 2), len(x))
    return x / (x.std() + 1e-9)


def bp(x, lo, hi, order=2):
    if lo and hi: s = sg.butter(order, [lo, min(hi, SR * 0.49)], 'band', fs=SR, output='sos')
    elif lo: s = sg.butter(order, lo, 'high', fs=SR, output='sos')
    else: s = sg.butter(order, hi, 'low', fs=SR, output='sos')
    return sg.sosfilt(s, x)


def env(d, a, r):
    t = T(d)
    return np.minimum(1, t / a) * np.exp(-np.maximum(0, t - a) / r)


def sweep_lp(x, f0, f1, tau):
    """Low-pass whose cutoff falls exponentially: one-pole twice, per sample."""
    f = f1 + (f0 - f1) * np.exp(-np.arange(len(x)) / SR / tau)
    a = 1 - np.exp(-2 * np.pi * f / SR)
    y = np.empty_like(x); s1 = s2 = 0.0
    for i in range(len(x)):
        s1 += a[i] * (x[i] - s1); s2 += a[i] * (s1 - s2); y[i] = s2
    return y


def glide(d, f0, f1, tau):
    t = T(d)
    return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / tau)) / SR)


def modal(d, fs, taus, amps=None):
    t = T(d)
    amps = amps or [1] * len(fs)
    return sum(a * np.exp(-t / q) * np.sin(2 * np.pi * f * t + U(0, 6)) for f, q, a in zip(fs, taus, amps))


def put(buf, x, at, g=1.0):
    i = n_(at)
    if i >= len(buf): return buf
    m = min(len(x), len(buf) - i)
    buf[i:i + m] += x[:m] * g
    return buf


def norm(x, peak=0.9):
    x = x - bp(x, None, 18, 1) if len(x) > 4000 else x
    return x / (np.abs(x).max() + 1e-9) * peak


def fade(x, a=0.0008, b=0.02):
    x = x.copy(); i, j = max(1, n_(a)), min(len(x) // 2, n_(b))
    x[:i] *= np.linspace(0, 1, i); x[-j:] *= np.linspace(1, 0, j) ** 1.5
    return x


sat = lambda x, k: np.tanh(x * k) / np.tanh(k)


def clack(d=0.09, f=2400, body=700, bright=1.0):
    """Steel on steel: a short tick, a few inharmonic rings, a dull knock behind it."""
    fs = [f * r * G() for r in (1, 1.47, 2.09, 2.56, 3.4)]
    x = modal(d, fs, [0.012, 0.009, 0.007, 0.006, 0.004], [1, 0.8, 0.6, 0.5, 0.4]) * 0.3 * bright
    x += bp(noise(d), 1500, 9000) * env(d, 0.0004, 0.004) * 0.5 * bright
    return x + modal(d, [body * G(), body * 1.6 * G()], [0.014, 0.01]) * 0.35 + bp(noise(d), 200, 1400) * env(d, 0.001, 0.012) * 0.35


# ---------------------------------------------------------------- guns
# crack level, body band, body decay, thump f0/f1/decay/level, drive, tail level + decay, brightness
GUNS = {
    'rifle': (1.0, (180, 2600), 0.05, (190, 52, 0.055, 1.0), 2.6, (0.24, 0.42), 9000),
    'smg': (0.6, (260, 2900), 0.024, (230, 85, 0.03, 0.75), 2.2, (0.10, 0.2), 7800),
    'lmg': (0.8, (150, 2200), 0.042, (170, 58, 0.05, 1.05), 2.8, (0.17, 0.3), 7600),
    'shotgun': (0.55, (90, 1700), 0.085, (135, 38, 0.1, 1.35), 3.2, (0.32, 0.46), 6200),
    'sniper': (1.25, (120, 2800), 0.075, (175, 40, 0.09, 1.2), 3.2, (0.38, 0.62), 10500),
    'pistol': (0.75, (320, 3200), 0.026, (260, 100, 0.028, 0.7), 2.2, (0.11, 0.2), 8800),
}


def shot(kind):
    ck, (lo, hi), bd, (f0, f1, td, tl), drive, (gl, gd), bright = GUNS[kind]
    d = min(1.5, 0.35 + gd * 2.4)
    x = np.zeros(n_(d))
    # 1 the crack: a pressure step with a sharp return, and the hiss right behind it
    w = n_(U(0.00022, 0.0003))
    nw = np.concatenate([np.linspace(1, -0.75, w * 2), np.linspace(-0.75, 0, w)])
    put(x, nw, 0.0006, 1.5 * ck)
    put(x, bp(noise(0.06), 1800, bright) * env(0.06, 0.0003, 0.0065), 0.0006, 0.75 * ck)
    # 2 the body: a band of noise whose top closes as the gas slows
    b = sweep_lp(noise(0.5), hi * 2.4, lo * 1.6, bd * 0.9)
    b = bp(b, lo * 0.6, None) * env(0.5, 0.0009, bd)
    put(x, b / (np.abs(b).max() + 1e-9), 0.0008, 1.05)
    put(x, bp(noise(0.3), 380 * G(), 950 * G()) * env(0.3, 0.001, bd * 0.8), 0.001, 0.28)
    # 3 the thump you feel
    th = glide(0.5, f0 * G(), f1 * G(), 0.018) * env(0.5, 0.0012, td)
    rough = bp(noise(0.5), 45, 260) * env(0.5, 0.0015, td * 0.9)  # air, not a drum: break the sine up
    put(x, th * 0.55 + rough / np.abs(rough).max() * 0.75, 0.001, tl * 0.72)
    x = sat(x, drive)
    put(x, bp(noise(0.09), 1500, bright) * env(0.09, 0.0002, 0.009), 0.0004, 0.42 * ck)  # crack rides on top of the squashed body
    # 4 blast coming back off nearby walls: smeared, darker copies
    tail = np.zeros(len(x))
    for k in range(16):
        t = 0.018 + 0.36 * gd * (k / 15) ** 1.4 * 2 + U(0, 0.012)
        e = bp(noise(0.12), 140, 3800 * np.exp(-t * 3.2)) * env(0.12, 0.004, 0.022 + t * 0.05)
        put(tail, e, t, np.exp(-t / gd) * U(0.5, 1))
    rumble = bp(noise(d, 1), 45, 900) * env(d, 0.02, gd)
    rumble = sweep_lp(rumble, 2600, 160, gd * 0.6)
    tail = tail / (np.abs(tail).max() + 1e-9) * 0.9 + rumble / (np.abs(rumble).max() + 1e-9) * 1.1
    x += tail * gl * 1.9
    # 5 the action cycling
    if kind in ('rifle', 'smg', 'lmg', 'pistol'):
        t0 = {'rifle': 0.05, 'smg': 0.03, 'lmg': 0.036, 'pistol': 0.034}[kind]
        put(x, clack(0.08, 2100, 520), t0 * G(), 0.10); put(x, clack(0.08, 2900, 800), t0 * 1.9 * G(), 0.12)
    if kind == 'rifle': put(x, modal(0.25, [3650, 5480, 8100], [0.05, 0.035, 0.02]), 0.055, 0.018)
    return fade(norm(x, 0.94), 0.0002, 0.12)


def far_shot(big):
    """What's left of a shot after a few streets: no crack, a soft thud and a long roll."""
    d = 2.0 if big else 1.3
    x = np.zeros(n_(d))
    put(x, bp(noise(0.4), 70, 620) * env(0.4, 0.006, 0.05), 0, 0.5)
    for k in range(9):
        t = U(0.03, 0.9 if big else 0.5)
        put(x, bp(noise(0.5), 60, 700 - 380 * t) * env(0.5, 0.02, 0.07), t, 0.32 * np.exp(-t * 3))
    x += sweep_lp(noise(d, 1), 900, 90, 0.4) * env(d, 0.03, 0.38 if big else 0.22) * 0.5
    return fade(norm(x, 0.8), 0.003, 0.3)


def boom():
    d = 3.4
    x = np.zeros(n_(d))
    w = n_(0.0009)
    put(x, np.concatenate([np.linspace(1, -0.8, w * 2), np.linspace(-0.8, 0, w * 2)]), 0.0005, 2.2)
    put(x, bp(noise(0.2), 900, 9000) * env(0.2, 0.0005, 0.02), 0, 0.9)
    b = sweep_lp(noise(1.4), 5200, 130, 0.13) * env(1.4, 0.002, 0.24)
    put(x, b / np.abs(b).max(), 0.001, 1.7)
    put(x, glide(1.4, 120, 27, 0.07) * env(1.4, 0.003, 0.3), 0.001, 1.9)
    x = sat(x, 2.4)
    r = sweep_lp(noise(d, 1), 1500, 65, 0.7) * env(d, 0.05, 0.75)
    x += r / np.abs(r).max() * 0.62
    for k in range(10):
        t = U(0.08, 1.0); put(x, bp(noise(0.5), 60, 1500 * np.exp(-t * 1.8)) * env(0.5, 0.012, 0.08), t, 0.13 * np.exp(-t * 1.6))
    # earth and stones coming down
    for k in range(150):
        t = 0.35 + rng.gamma(2.6, 0.32)
        g = 0.1 * np.exp(-t * 0.7) * U(0.2, 1)
        put(x, (bp(noise(0.05), U(300, 900), U(1500, 5200)) * env(0.05, 0.0008, U(0.004, 0.014))), t, g)
        if k % 6 == 0: put(x, modal(0.07, [U(180, 420), U(600, 1400)], [0.014, 0.01]), t, g * 1.3)
    return fade(norm(x, 0.97), 0.0003, 0.5)


# ---------------------------------------------------------------- feet
def step(kind):
    d = 0.42
    x = np.zeros(n_(d))
    toe = U(0.055, 0.085)
    if kind == 'water':
        x += bp(noise(d), 300, 2600) * env(d, 0.02, 0.06) * 0.5 + bp(noise(d), 1500, 7000) * env(d, 0.05, 0.07) * 0.2
        for _ in range(16):
            t, f = U(0.03, 0.3), U(420, 1500)
            put(x, np.sin(2 * np.pi * np.cumsum(f * (1 + T(0.05) * U(4, 14))) / SR) * env(0.05, 0.003, 0.011), t, U(0.05, 0.22))
        put(x, glide(0.15, 120, 60, 0.03) * env(0.15, 0.006, 0.04), 0, 0.5)
        return fade(norm(x, 0.7), 0.002, 0.08)
    for t, g in ((0, 1.0), (toe, 0.62)):
        put(x, glide(0.12, 135 * G(3), 62, 0.02) * env(0.12, 0.002, 0.022), t, 0.75 * g)
        if kind == 'stone':
            put(x, bp(noise(0.07), 900, 4200) * env(0.07, 0.0006, 0.006), t, 0.5 * g)
            put(x, modal(0.05, [U(1500, 2100), U(2700, 3500)], [0.004, 0.003]), t, 0.3 * g)
            put(x, bp(noise(0.12), 2200, 8500) * env(0.12, 0.012, 0.022), t + 0.012, 0.13 * g)
        elif kind == 'wood':
            f = U(150, 210)
            put(x, modal(0.22, [f, f * 1.83, f * 2.7, f * 4.4], [0.045, 0.03, 0.02, 0.01], [1, 0.7, 0.45, 0.3]), t, 0.75 * g)
            put(x, bp(noise(0.06), 500, 3000) * env(0.06, 0.0008, 0.007), t, 0.4 * g)
        elif kind == 'metal':
            put(x, modal(0.3, [U(420, 520), 910, 1630, 2380], [0.07, 0.05, 0.04, 0.02], [1, 0.8, 0.5, 0.3]), t, 0.35 * g)
            put(x, bp(noise(0.05), 1200, 6000) * env(0.05, 0.0006, 0.005), t, 0.35 * g)
        else:  # earth and grass: a crunch made of many small grains
            for _ in range(26 if kind == 'dirt' else 34):
                put(x, bp(noise(0.02), *((500, 3200) if kind == 'dirt' else (1800, 8000))) * env(0.02, 0.0008, U(0.002, 0.006)), t + abs(rng.normal(0.012, 0.022)), U(0.06, 0.2) * g)
            put(x, bp(noise(0.12), 200, 1100) * env(0.12, 0.006, 0.02), t, 0.35 * g)
            if kind == 'grass': put(x, bp(noise(0.2), 2500, 9000) * env(0.2, 0.05, 0.035), t, 0.1 * g)
    if rng.random() < 0.6: put(x, bp(noise(0.16), 1200, 5000) * env(0.16, 0.06, 0.03), U(0, 0.1), 0.06)  # trouser cloth
    return fade(norm(x, 0.72), 0.0008, 0.08)


# ---------------------------------------------------------------- bullets arriving
def strike(kind):
    d = 0.5
    x = np.zeros(n_(d))
    if kind == 'stone':
        put(x, bp(noise(0.1), 1400, 9500) * env(0.1, 0.0003, 0.008), 0, 1); put(x, modal(0.08, [U(1900, 2600), U(3400, 4600)], [0.007, 0.005]), 0, 0.4)
        put(x, glide(0.1, 420, 160, 0.01) * env(0.1, 0.0006, 0.014), 0, 0.6)
        for _ in range(16): put(x, bp(noise(0.02), 2500, 9000) * env(0.02, 0.0005, 0.0025), 0.03 + rng.gamma(2, 0.06), U(0.03, 0.16))
    elif kind == 'plaster':
        put(x, bp(noise(0.12), 500, 4800) * env(0.12, 0.0005, 0.013), 0, 1); put(x, glide(0.1, 300, 120, 0.012) * env(0.1, 0.0008, 0.018), 0, 0.7)
        for _ in range(26): put(x, bp(noise(0.02), 1500, 6500) * env(0.02, 0.0005, 0.003), 0.02 + rng.gamma(2, 0.05), U(0.03, 0.14))
    elif kind == 'wood':
        f = U(280, 380)
        put(x, bp(noise(0.08), 900, 6000) * env(0.08, 0.0003, 0.006), 0, 0.9); put(x, modal(0.2, [f, f * 1.9, f * 2.9, f * 4.7], [0.03, 0.02, 0.012, 0.008], [1, 0.8, 0.5, 0.4]), 0, 0.7)
        for _ in range(5): put(x, bp(noise(0.02), 1800, 7000) * env(0.02, 0.0004, 0.002), U(0.008, 0.07), U(0.2, 0.5))
    elif kind == 'metal':
        f = U(900, 1300)
        put(x, bp(noise(0.05), 2500, 13000) * env(0.05, 0.0002, 0.004), 0, 0.8)
        put(x, modal(0.5, [f, f * 1.61, f * 2.43, f * 3.37, f * 4.9], [0.09, 0.075, 0.05, 0.035, 0.02], [0.8, 1, 0.8, 0.5, 0.4]), 0, 0.4); put(x, glide(0.08, 500, 180, 0.01) * env(0.08, 0.0006, 0.012), 0, 0.5)
    else:  # soft: earth, sandbags, hay
        put(x, bp(noise(0.14), 120, 1500) * env(0.14, 0.001, 0.018), 0, 1); put(x, glide(0.14, 210, 70, 0.016) * env(0.14, 0.001, 0.026), 0, 1)
        for _ in range(22): put(x, bp(noise(0.02), 900, 5000) * env(0.02, 0.0006, 0.004), 0.03 + rng.gamma(2, 0.07), U(0.02, 0.1))
    return fade(norm(x, 0.75), 0.0002, 0.06)


def ricochet():
    d = U(0.55, 0.85); t = T(d)
    f = U(2600, 4200) * np.exp(-t * U(1.0, 2.0)) * (1 + 0.012 * np.sin(2 * np.pi * U(28, 55) * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = (np.sin(ph) + 0.5 * np.sin(ph * 2.01 + 1) + 0.25 * np.sin(ph * 3.02)) * (0.7 + 0.3 * np.sin(2 * np.pi * U(35, 70) * t))
    nz = noise(d) * 0.35
    x = (x + nz * np.sin(ph)) * np.minimum(1, t / 0.012) * np.exp(-t / 0.17)
    put(x, bp(noise(0.03), 2500, 12000) * env(0.03, 0.0003, 0.004), 0, 0.9)
    return fade(norm(x, 0.6), 0.0005, 0.1)


def whizz():
    """A round going by: the snap of its shock wave, then torn air falling in pitch."""
    d = 0.3; t = T(d); x = np.zeros(len(t))
    w = n_(0.00016)
    put(x, np.concatenate([np.linspace(1, -1, w * 2), np.linspace(-1, 0, w)]), 0.004, 1.3)
    put(x, bp(noise(0.04), 2800, 14000) * env(0.04, 0.0002, 0.0035), 0.004, 0.7)
    f = 900 + 3600 / (1 + np.exp((t - 0.05) / 0.018))
    hiss = noise(d); y = np.zeros(len(t)); s = b = 0.0
    for i in range(len(t)):  # swept state-variable band-pass
        g = 2 * np.sin(np.pi * f[i] / SR); s += g * b; h = hiss[i] - s - 0.35 * b; b += g * h; y[i] = b
    x += y / np.abs(y).max() * np.exp(-((t - 0.035) / 0.05) ** 2) * 0.6
    return fade(norm(x, 0.8), 0.0005, 0.06)


# ---------------------------------------------------------------- hands
def cloth(d=0.3, g=1.0):
    t = T(d)
    m = np.clip(bp(noise(d), None, 26, 1), 0, None); m /= m.max()
    return bp(noise(d), 900, 5200) * m * np.sin(np.pi * t / d) * 0.16 * g


def foley(parts, d):
    x = np.zeros(n_(d))
    for t, y, g in parts: put(x, y, t, g)
    return fade(norm(x, 0.62), 0.001, 0.05)


def slide(d, f0, f1):
    t = T(d)
    return bp(noise(d), f0, f1) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** 0.7 * (0.6 + 0.4 * np.sign(np.sin(2 * np.pi * 95 * t))) * 0.3


H = {
    'mag_out': lambda: foley([(0, cloth(0.25), 1), (0.05, clack(0.09, 2500, 600), 0.6), (0.075, slide(0.12, 1200, 5200), 0.8), (0.2, cloth(0.2), 1)], 0.45),
    'mag_in': lambda: foley([(0, cloth(0.2), 1), (0.05, slide(0.09, 900, 4200), 0.7), (0.135, clack(0.1, 1900, 380), 1.0), (0.15, modal(0.12, [170, 330], [0.03, 0.02]), 0.4), (0.165, clack(0.06, 3100, 900), 0.45)], 0.42),
    'bolt': lambda: foley([(0, clack(0.07, 2700, 700), 0.6), (0.02, slide(0.1, 1300, 6500), 0.9), (0.12, clack(0.08, 2000, 480), 0.8), (0.2, slide(0.055, 1500, 7000), 0.8), (0.25, clack(0.12, 2350, 420), 1.15)], 0.45),
    'bolt_open': lambda: foley([(0, clack(0.06, 3000, 900), 0.7), (0.05, slide(0.12, 1200, 6000), 0.9), (0.17, clack(0.09, 2100, 520), 0.9)], 0.32),
    'bolt_close': lambda: foley([(0, slide(0.11, 1200, 6000), 0.9), (0.11, clack(0.09, 2300, 460), 1.0), (0.17, clack(0.08, 3200, 800), 0.7)], 0.34),
    'pump': lambda: foley([(0, slide(0.09, 600, 3800), 1), (0.085, clack(0.11, 1500, 330), 1.1), (0.21, slide(0.08, 700, 4200), 1), (0.285, clack(0.12, 1750, 300), 1.2)], 0.5),
    'shell': lambda: foley([(0, cloth(0.12), 0.8), (0.03, clack(0.06, 1700, 500, 0.5), 0.6), (0.06, slide(0.08, 700, 3000), 0.8), (0.13, clack(0.08, 2200, 420), 0.9)], 0.28),
    'clip': lambda: foley([(0, clack(0.06, 3300, 1100), 0.6), (0.06, slide(0.15, 1800, 7500), 1), (0.1, clack(0.05, 3900, 1200), 0.35), (0.14, clack(0.05, 3700, 1200), 0.35), (0.2, clack(0.09, 2400, 600), 0.9)], 0.36),
    'lid': lambda: foley([(0, clack(0.09, 1500, 420), 0.9), (0.06, modal(0.2, [640, 1130, 1890], [0.05, 0.04, 0.03]), 0.25)], 0.3),
    'belt': lambda: foley([(k * 0.034 * G(2), clack(0.04, U(2600, 4200), 1200), U(0.25, 0.6)) for k in range(11)] + [(0, cloth(0.35), 1)], 0.5),
    'dry': lambda: foley([(0, clack(0.05, 3400, 1300), 0.8), (0.012, clack(0.06, 2300, 750), 0.7)], 0.14),
    'pin': lambda: foley([(0, clack(0.05, 4200, 1600), 0.5), (0.02, slide(0.05, 3000, 9000), 0.7), (0.07, modal(0.25, [4300, 6150, 7900], [0.06, 0.04, 0.03]), 0.35), (0.1, cloth(0.25), 1.6)], 0.42),
}


def swish(d=0.28, lo=500, hi=2600):
    t = T(d); f = lo + (hi - lo) * np.sin(np.pi * t / d) ** 2
    nz, y, s, b = noise(d), np.zeros(len(t)), 0.0, 0.0
    for i in range(len(t)):
        g = 2 * np.sin(np.pi * f[i] / SR); s += g * b; h = nz[i] - s - 0.8 * b; b += g * h; y[i] = b
    return fade(norm(y * np.sin(np.pi * t / d) ** 2 + cloth(d) * 2, 0.6), 0.002, 0.04)


def clink():
    f = U(1500, 1900)
    x = modal(0.4, [f, f * 1.52, f * 2.31, f * 3.4], [0.045, 0.035, 0.02, 0.012], [1, 0.7, 0.5, 0.4]) * 0.35
    put(x, bp(noise(0.05), 1200, 8000) * env(0.05, 0.0004, 0.004), 0, 0.6); put(x, glide(0.08, 330, 130, 0.01) * env(0.08, 0.0008, 0.016), 0, 0.8)
    put(x, clack(0.05, 3000, 900), U(0.06, 0.09), 0.2)
    return fade(norm(x, 0.65), 0.0003, 0.06)


def plip():
    d = 0.75; x = np.zeros(n_(d))
    put(x, bp(noise(0.12), 700, 8000) * env(0.12, 0.0006, 0.014), 0, 0.9)
    put(x, glide(0.16, 240, 85, 0.02) * env(0.16, 0.001, 0.03), 0, 0.9)
    f = U(380, 560)
    put(x, np.sin(2 * np.pi * np.cumsum(f * np.exp(T(0.14) * 8.5)) / SR) * env(0.14, 0.004, 0.035), 0.028, 0.55)
    x += bp(noise(d), 1300, 6500) * env(d, 0.05, 0.12) * 0.2
    for _ in range(26): put(x, np.sin(2 * np.pi * np.cumsum(U(900, 2600) * (1 + T(0.03) * 12)) / SR) * env(0.03, 0.002, 0.006), 0.12 + rng.gamma(2, 0.09), U(0.03, 0.13))
    return fade(norm(x, 0.75), 0.0004, 0.1)


# ---------------------------------------------------------------- throats
def growl(i, long=False):
    """A drowned throat: rough pulses through two moving formants, with water bubbling in it."""
    d = U(1.5, 2.0) if long else U(0.8, 1.2)
    t = T(d); k = t / d
    f0 = U(58, 88) * (1 + 0.35 * np.sin(np.pi * k) - 0.35 * k)
    jit = bp(noise(d), None, 34, 1); jit /= jit.std()
    ph = np.cumsum(f0 * (1 + 0.095 * jit)) / SR
    saw = 2 * (ph % 1) - 1
    pulse = np.exp(-(ph % 1) * 9) - 0.12 + 0.55 * (np.exp(-((ph * 0.5) % 1) * 14) - 0.07)  # subharmonic fry
    src = pulse + 0.18 * saw + 0.16 * noise(d) * (0.35 + np.exp(-(ph % 1) * 4))
    def formant(x, f, q):
        y, s, b = np.zeros(len(x)), 0.0, 0.0
        for j in range(len(x)):
            g = 2 * np.sin(np.pi * f[j] / SR); s += g * b; h = x[j] - s - q * b; b += g * h; y[j] = b
        return y
    o = np.sin(np.pi * np.clip(k * 1.25, 0, 1))
    y = formant(src, 330 + 300 * o * U(0.7, 1.2), 0.22) * 1.0 + formant(src, 800 + 420 * o, 0.2) * 0.6 + formant(src, np.full(len(t), U(2100, 2600)), 0.25) * 0.14
    y = sat(y / y.std() * 0.5, 1.5)
    gur = bp(noise(d), 7, 22, 1); gur = 0.5 + 0.5 * np.clip(gur / gur.std(), -1, 1)  # gargle
    y *= gur
    for _ in range(int(22 * d)):
        f = U(180, 620); m = 0.07
        put(y, np.sin(2 * np.pi * np.cumsum(f * np.exp(T(m) * U(6, 14))) / SR) * env(m, 0.004, 0.017), U(0, d * 0.85), U(0.1, 0.5))
    y += bp(noise(d), 700, 3800) * np.sin(np.pi * k) ** 2 * 0.05  # breath
    y *= np.minimum(1, t / 0.09) * np.minimum(1, (1 - k) / 0.35) ** 1.3
    return fade(norm(bp(y, 60, 5200), 0.8), 0.004, 0.08)


def splat():
    d = 0.9; x = np.zeros(n_(d))
    put(x, bp(noise(0.3), 100, 1500) * env(0.3, 0.002, 0.045), 0, 1); put(x, glide(0.3, 140, 48, 0.03) * env(0.3, 0.002, 0.07), 0, 1.0)
    for _ in range(46):
        t = rng.gamma(1.6, 0.11); f = U(250, 1500)
        put(x, np.sin(2 * np.pi * np.cumsum(f * np.exp(T(0.05) * U(-12, 14))) / SR) * env(0.05, 0.002, U(0.005, 0.014)), t, U(0.05, 0.35) * np.exp(-t * 2))
        put(x, bp(noise(0.03), 700, 4800) * env(0.03, 0.001, 0.005), t, U(0.03, 0.25))
    return fade(norm(sat(x, 1.4), 0.8), 0.0008, 0.1)


def hurt():
    x = np.zeros(n_(0.4))
    put(x, bp(noise(0.12), 150, 2200) * env(0.12, 0.0008, 0.014), 0, 0.9); put(x, glide(0.35, 150, 46, 0.03) * env(0.35, 0.001, 0.07), 0, 1.2); put(x, cloth(0.3), 0.02, 1.4)
    return fade(norm(sat(x, 1.8), 0.85), 0.0004, 0.08)


# ---------------------------------------------------------------- the town
def bell():
    """One bell, cast from its partials: hum, prime, minor tierce, quint, nominal and up, each a slow-beating pair."""
    d = 8.0; x = np.zeros(n_(d)); f = 233.0
    P = [(0.5, 5.5, 0.5), (1, 3.6, 0.6), (1.19, 3.0, 0.7), (1.5, 1.9, 0.28), (2, 2.4, 0.75), (2.52, 1.3, 0.28), (2.67, 1.1, 0.26), (3.01, 1.0, 0.38), (4.1, 0.7, 0.3), (5.35, 0.45, 0.24), (6.7, 0.3, 0.18), (8.2, 0.2, 0.14), (10.1, 0.12, 0.1)]
    for t0, g in ((0, 1.0), (1.9, 0.72), (3.75, 0.5)):
        m = d - t0; t = T(m)
        for r, tau, a in P:
            b = U(0.25, 0.9) * r
            put(x, (np.sin(2 * np.pi * f * r * t + U(0, 6)) + 0.7 * np.sin(2 * np.pi * (f * r + b) * t + U(0, 6))) * np.exp(-t / tau) * np.minimum(1, t / 0.0015) * a, t0, g * 0.5)
        put(x, bp(noise(0.08), 900, 7000) * env(0.08, 0.0004, 0.009) + modal(0.08, [610, 1370, 2890], [0.015, 0.012, 0.008]) * 0.4, t0, 0.7 * g)
    return fade(norm(x, 0.85), 0.0005, 0.8)


def horn():
    """Night falls: a hand-cranked siren far off, sliding up and never quite settling."""
    d = 4.6; t = T(d); k = t / d
    f = 92 + 118 * np.clip(1 - np.exp(-t * 1.5), 0, 1) - 95 * np.clip((k - 0.6) / 0.4, 0, 1) ** 1.6
    ph = 2 * np.pi * np.cumsum(f) / SR
    x = sum(np.sin(ph * n + n) / n ** 1.15 for n in range(1, 13)) + 0.6 * sum(np.sin(ph * 1.503 * n + n) / n ** 1.3 for n in range(1, 9))
    x = bp(sat(x * 0.5, 1.2), 90, 1500) * (0.9 + 0.1 * np.sin(2 * np.pi * 5.2 * t)) + bp(noise(d, 1), 60, 380) * 0.12
    x *= np.minimum(1, t / 0.5) * np.minimum(1, (1 - k) / 0.35)
    y = np.zeros(len(x) + n_(0.9))
    for dt, g in ((0, 1), (0.13, 0.35), (0.31, 0.3), (0.52, 0.2), (0.77, 0.12)): put(y, bp(x, None, 1500 - 1300 * dt), dt, g)
    return fade(norm(y, 0.7), 0.01, 0.4)


def chord(fs, gap, tau, d):
    x = np.zeros(n_(d))
    for i, f in enumerate(fs):
        put(x, modal(d, [f, f * 2.0, f * 3.01, f * 4.17], [tau, tau * 0.5, tau * 0.3, tau * 0.15], [1, 0.35, 0.2, 0.12]), i * gap, 0.5)
        put(x, bp(noise(0.02), 1500, 6000) * env(0.02, 0.0005, 0.003), i * gap, 0.12)
    return fade(norm(x, 0.6), 0.001, 0.2)


def tick(f, tau, g=1.0):
    x = modal(0.12, [f, f * 2.4], [tau, tau * 0.5], [1, 0.3]); put(x, bp(noise(0.02), 2000, 9000) * env(0.02, 0.0002, 0.002), 0, 0.5 * g)
    return fade(norm(x, 0.6), 0.0004, 0.02)


def kill():
    x = np.zeros(n_(0.35)); put(x, tick(760, 0.022), 0, 1); put(x, tick(1140, 0.05), 0.075, 0.9); put(x, glide(0.12, 220, 90, 0.02) * env(0.12, 0.001, 0.025), 0, 0.5)
    return fade(norm(x, 0.65), 0.0004, 0.05)


def coins():
    x = np.zeros(n_(0.6))
    for k in range(6): put(x, modal(0.3, [U(3000, 3600), U(4700, 5400), U(7000, 8000)], [0.05, 0.04, 0.025]), 0.04 * k * G(4) + 0.01, 0.3 * U(0.5, 1))
    put(x, clack(0.1, 1600, 360), 0.27, 0.5)
    return fade(norm(x, 0.55), 0.0005, 0.08)


def ringing():
    t = T(2.6)
    return fade((np.sin(2 * np.pi * 4150 * t) + 0.5 * np.sin(2 * np.pi * 6230 * t)) * np.exp(-t / 0.7) * 0.25, 0.05, 0.3)


# ---------------------------------------------------------------- rooms and air
def impulse(kind):
    d = 1.7 if kind == 'street' else 0.55
    out = []
    for ch in range(2):
        x = np.zeros(n_(d))
        if kind == 'street':  # facades either side, then the length of the street
            for t, g in ((0.017, 0.5), (0.031, 0.42), (0.048, 0.36), (0.071, 0.34), (0.102, 0.28), (0.139, 0.24), (0.187, 0.2), (0.251, 0.15), (0.33, 0.1)):
                put(x, bp(noise(0.03), 150, 6500 * np.exp(-t * 4)) * env(0.03, 0.0015, 0.005), t * U(0.93, 1.07), g * 0.75)
            tail = sweep_lp(noise(d), 4200, 420, 0.4) * env(d, 0.05, 0.36)
            x += tail / np.abs(tail).max() * 0.33
        else:  # a small plastered room with a board floor
            for k in range(26):
                t = 0.0025 + 0.055 * (k / 26) ** 1.3 * U(0.8, 1.2)
                put(x, bp(noise(0.012), 250, 7500 - 3000 * k / 26) * env(0.012, 0.0004, 0.002), t, 0.6 * np.exp(-t * 26))
            tail = sweep_lp(noise(d), 6000, 900, 0.12) * env(d, 0.008, 0.095)
            x += tail / np.abs(tail).max() * 0.5
        out.append(fade(bp(x, 90, None, 1), 0.0002, 0.1))
    s = np.stack(out, 1)
    return s / np.sqrt((s ** 2).sum(0).mean())  # unit energy: a send level means what it says


def spread(L, x, at, pan, g, wet=0.35, dark=3500):
    """Put a mono event into a stereo bed with a little distance on it."""
    y = np.zeros(len(x) + n_(1.2)); y[:len(x)] = x
    put(y, bp(x, None, dark), 0.09, wet * 0.6); put(y, bp(x, None, dark * 0.7), 0.21, wet * 0.4); put(y, bp(x, None, dark * 0.5), 0.39, wet * 0.25)
    i = n_(at)
    for ch, k in ((0, np.cos((pan + 1) * np.pi / 4)), (1, np.sin((pan + 1) * np.pi / 4))):
        idx = (i + np.arange(len(y))) % len(L)
        np.add.at(L[:, ch], idx, y * g * k)


def slow(d, f):
    """Smooth positive modulation that loops, 0..1."""
    n = n_(d); t = np.arange(n) / n
    m = sum(np.sin(2 * np.pi * (k * t + U(0, 1))) / k ** 0.5 for k in range(1, max(2, int(f * d))))
    m = (m - m.min()) / (m.max() - m.min())
    return m


def wind(d, lo, hi, gust):
    L = np.zeros((n_(d), 2))
    shared = slow(d, gust)
    for ch in range(2):
        a, b, c = noise(d, 1), noise(d, 1), slow(d, gust * 2)
        L[:, ch] = bp(a, lo, hi, 1) * (0.35 + 0.65 * shared) + bp(b, hi, hi * 3.2, 1) * (shared * 0.7 + c * 0.3) ** 2 * 0.7
    return L / L.std()


def bird(kind):
    def tone(d, f, a): return np.sin(2 * np.pi * np.cumsum(f) / SR) * a
    if kind == 'sparrow':
        x = np.zeros(n_(1.6)); t0 = 0
        for _ in range(rng.integers(3, 7)):
            d = U(0.05, 0.09); t = T(d); k = t / d; f = U(3600, 4600) + 1700 * np.sin(np.pi * k) - 900 * k
            put(x, tone(d, f, np.sin(np.pi * k) ** 0.8) + 0.25 * tone(d, f * 1.98, np.sin(np.pi * k)), t0); t0 += U(0.15, 0.26)
        return x
    if kind == 'warbler':
        x = np.zeros(n_(3.2)); t0 = 0; f = U(3000, 3600)
        while t0 < 2.7:
            d = U(0.06, 0.18); t = T(d); k = t / d; f2 = np.clip(f + U(-900, 900), 2300, 5200)
            put(x, tone(d, f + (f2 - f) * k + U(0, 260) * np.sin(2 * np.pi * U(18, 45) * t), np.sin(np.pi * k) ** 0.6) * U(0.4, 1), t0); f = f2; t0 += d + U(0.005, 0.07)
        return x
    if kind == 'pigeon':  # five soft notes, the middle one longest
        x = np.zeros(n_(3.4))
        for t0, d, g in ((0, 0.28, 0.6), (0.36, 0.62, 1), (1.05, 0.5, 0.85), (1.72, 0.25, 0.6), (2.02, 0.3, 0.5)):
            t = T(d); k = t / d; f = 455 + 26 * np.sin(np.pi * k)
            put(x, (tone(d, f, 1) + 0.18 * tone(d, 2 * f, 1) + 0.1 * bp(noise(d), 350, 800)) * np.sin(np.pi * k) ** 0.7 * (0.85 + 0.15 * np.sin(2 * np.pi * 24 * t)), t0, g)
        return x
    x = np.zeros(n_(4.2))  # owl: one long call, a pause, then a shaken one
    for t0, d, g, tr in ((0, 0.75, 1, 0), (2.0, 0.16, 0.5, 0), (2.4, 1.45, 0.95, 1)):
        t = T(d); k = t / d; f = 395 + 34 * np.sin(np.pi * np.clip(k * 1.3, 0, 1)) - 22 * k
        put(x, (tone(d, f, 1) + 0.16 * tone(d, f * 2, 1) + 0.05 * tone(d, 3 * f, 1)) * np.minimum(1, t / 0.07) * np.minimum(1, (1 - k) / 0.3) * (1 - tr * 0.45 * (0.5 + 0.5 * np.sin(2 * np.pi * 8.5 * t)) * (1 - k)), t0, g)
    return x


def day():
    d = 36; L = wind(d, 110, 420, 0.22) * 0.016
    hiss = slow(d, 0.3)[:, None] ** 2
    L += np.stack([bp(noise(d), 2600, 8000, 1) for _ in range(2)], 1) * hiss * 0.007  # leaves
    for k in range(11): spread(L, norm(bird('sparrow')), U(0, d), U(-0.9, 0.9), U(0.018, 0.06))
    for k in range(5): spread(L, norm(bird('warbler')), U(0, d), U(-0.9, 0.9), U(0.012, 0.035), 0.6)
    for t in (5, 9.1, 25): spread(L, norm(bird('pigeon')), t, -0.55, 0.035, 0.6)
    for k in range(9):  # guns a long way off, felt more than heard
        m = 3.2; r = sweep_lp(noise(m, 1), 260, 45, 0.8) * env(m, 0.05, 0.7)
        spread(L, norm(r), U(0, d), U(-0.7, 0.7), U(0.05, 0.13), 0.7, 220)
    return L


def night():
    d = 36; L = wind(d, 90, 300, 0.16) * 0.018
    moan = slow(d, 0.2)
    ph = 2 * np.pi * np.cumsum(205 + 40 * moan) / SR
    nz = bp(noise(d), 150, 420)
    L += (np.stack([nz * np.sin(ph), np.roll(nz, 900) * np.sin(ph * 1.003)], 1)) * (moan[:, None] ** 3) * 0.018
    for k in range(64):  # the canal slapping stone
        m = U(0.25, 0.6); t = T(m)
        x = bp(noise(m), U(250, 420), U(800, 1700)) * np.sin(np.pi * t / m) ** 2 * 0.5
        for _ in range(rng.integers(2, 7)): put(x, np.sin(2 * np.pi * np.cumsum(U(330, 1100) * (1 + T(0.06) * U(3, 11))) / SR) * env(0.06, 0.005, 0.014), U(0, m), U(0.15, 0.5))
        spread(L, x, U(0, d), U(-0.8, 0.8), U(0.02, 0.055), 0.4)
    spread(L, norm(bird('owl')), 7, 0.6, 0.06, 0.8, 1500); spread(L, norm(bird('owl')), 24, -0.7, 0.03, 0.9, 1200)
    for k in range(3): spread(L, norm(modal(2.2, [U(160, 190), U(410, 450), 690], [0.3, 0.2, 0.15]) * np.minimum(1, T(2.2) / 0.03)), U(0, d), U(-0.6, 0.6), 0.018, 0.9, 900)  # timber and iron settling
    return L


BANK = {f'shot_{k}': (3, lambda k=k: shot(k)) for k in GUNS}
BANK |= {f'step_{k}': (5, lambda k=k: step(k)) for k in ('stone', 'wood', 'dirt', 'grass', 'water', 'metal')}
BANK |= {f'strike_{k}': (3, lambda k=k: strike(k)) for k in ('stone', 'plaster', 'wood', 'metal', 'soft')}
BANK |= {k: (2 if k in ('clack', 'shell', 'bolt') else 1, f) for k, f in H.items()}
BANK |= {
    'far_big': (2, lambda: far_shot(True)), 'far_small': (2, lambda: far_shot(False)), 'boom': (2, boom), 'ricochet': (4, ricochet), 'whizz': (3, whizz), 'swish': (2, swish), 'clink': (3, clink), 'plip': (3, plip),
    'growl': (5, lambda: growl(0)), 'groan': (3, lambda: growl(0, True)), 'splat': (3, splat), 'hurt': (2, hurt), 'bell': (1, bell), 'horn': (1, horn),
    'clear': (1, lambda: chord([293.7, 370, 440, 587.3], 0.16, 0.55, 2.0)), 'hit': (1, lambda: tick(1250, 0.012)), 'head': (1, lambda: tick(2350, 0.045)), 'kill': (1, kill), 'coins': (1, coins), 'click': (1, lambda: tick(620, 0.01, 0.6)), 'ringing': (1, ringing),
}


def mp3(x, name, rate):
    x = np.asarray(x); pk = np.abs(x).max()
    assert pk <= 1.0, (name, pk)
    with tempfile.TemporaryDirectory() as td:
        w = os.path.join(td, 'a.wav'); wavfile.write(w, SR, (x * 32767).astype(np.int16))
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', w, '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', rate, os.path.join(SND, name)], check=True)
    print(name, f'{len(x) / SR:.1f}s', os.path.getsize(os.path.join(SND, name)) // 1024, 'KB', f'peak {pk:.2f}')


if __name__ == '__main__':
    os.makedirs(SND, exist_ok=True)
    wav = sys.argv[1] if len(sys.argv) > 1 else None
    if wav: os.makedirs(wav, exist_ok=True)
    out, table, at = [np.zeros(n_(0.1))], {}, 0.1
    # a marker click: decoders pad the start by different amounts, audio.js finds this and lines up on it
    out[0][n_(0.05)] = 0.9
    for name, (count, make) in BANK.items():
        table[name] = []
        for i in range(count):
            x = np.concatenate([make(), np.zeros(n_(0.05))])
            if wav: wavfile.write(os.path.join(wav, f'{name}_{i}.wav'), SR, (x * 32767).astype(np.int16))
            table[name].append([round(at, 4), round(len(x) / SR, 4)]); out.append(x); at += len(x) / SR
    mp3(np.concatenate(out), 'fx_bank.mp3', '112k')
    s, i = impulse('street'), impulse('room')
    k = max(np.abs(s).max(), np.abs(i).max()) / 0.9
    ir = np.zeros((n_(2.6), 2)); ir[n_(0.05)] = 0.9; ir[n_(0.1):n_(0.1) + len(s)] = s / k; ir[n_(1.9):n_(1.9) + len(i)] = i / k
    mp3(ir, 'fx_rooms.mp3', '128k')
    for name, f in (('day', day), ('night', night)):
        L = f(); L = L / np.abs(L).max() * 0.8
        if wav: wavfile.write(os.path.join(wav, f'{name}.wav'), SR, (L * 32767).astype(np.int16))
        mp3(L, f'fx_{name}.mp3', '96k')
    rows = ',\n'.join(f'  {n}: {json.dumps(v)}' for n, v in table.items())
    open(JS, 'w').write(f'// Written by art/fx/make_sounds.py. [start, length] in seconds of every take in public/snd/fx_bank.mp3;\n// a marker click sits at MARK so the table survives whatever padding the decoder adds.\nexport const MARK = 0.05;\nexport const ROOMS = {{ street: [0.1, 1.7], room: [1.9, 0.55], gain: {k:.4f} }};\nexport const BANK = {{\n{rows},\n}};\n')
