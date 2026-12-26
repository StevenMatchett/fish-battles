"""Turns the recorded takes in rec/ into the sounds the game plays. cut_takes.py says where each one came from."""
import glob, os, subprocess
import numpy as np
from scipy import signal as sg

SR, REC = 44100, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rec')
rng = np.random.default_rng(11)
n_ = lambda d: int(d * SR)


def rec(name, i=0, ch=1):
    f = sorted(glob.glob(os.path.join(REC, f'{name}_[0-9].*')))
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', f[i % len(f)], '-ac', str(ch), '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(r, np.float32).astype(float)
    return x.reshape(-1, ch) if ch > 1 else x


def band(x, lo=None, hi=None, order=2):
    if lo and hi: s = sg.butter(order, [lo, hi], 'band', fs=SR, output='sos')
    else: s = sg.butter(order, lo or hi, 'high' if lo else 'low', fs=SR, output='sos')
    return sg.sosfilt(s, x, axis=0)


def pitch(x, k):
    """Faster and higher (k > 1) or slower and lower."""
    return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)


def onset(x, th=0.25):
    """Drop everything before the first sharp edge, keeping a millisecond of it."""
    return x[max(0, int(np.argmax(np.abs(x) > th * np.abs(x).max())) - n_(0.001)):]


def mix(d, *parts):
    y = np.zeros(n_(d))
    for t, x, g in parts:
        i = n_(t); m = min(len(x), len(y) - i)
        if m > 0: y[i:i + m] += x[:m] * g
    return y


def done(x, peak=0.62, out=0.05):
    x = band(x, 25, None, 1); a, j = n_(0.0006), min(len(x) // 2, n_(out))
    x[:a] *= np.linspace(0, 1, a); x[-j:] *= np.linspace(1, 0, j) ** 1.5
    return x / (np.abs(x).max() + 1e-9) * peak


unit = lambda x: x / (np.abs(x).max() + 1e-9)
fall = lambda x, hold, tau: x * np.exp(-np.maximum(0, np.arange(len(x)) / SR - hold) / tau)

# length, level of the far microphone, chest thump, drive, seconds the close take holds and fades over, pitch, top end
GUNS = {
    'rifle': (1.15, 0.55, 0.75, 2.2, 0.10, 0.12, 0.97, 0.35), 'smg': (0.62, 0.40, 0.42, 1.9, 0.055, 0.07, 0.94, 0.15), 'lmg': (0.80, 0.42, 0.70, 2.3, 0.075, 0.09, 0.90, 0.3),
    'shotgun': (1.35, 0.60, 1.0, 2.6, 0.13, 0.15, 0.95, 0.35), 'sniper': (1.75, 0.70, 1.0, 2.5, 0.13, 0.17, 0.95, 0.4), 'pistol': (0.75, 0.45, 0.40, 2.0, 0.06, 0.08, 1.0, 0.25),
}


def shot(kind, i):
    d, far, low, drive, hold, tau, k, top = GUNS[kind]
    k *= 1 + (i - 1) * 0.012
    near, mid = unit(onset(pitch(rec(f'{kind}_near', i), k))), unit(onset(pitch(rec(f'{kind}_mid', i + 1), k)))
    body = fall(near, hold, tau) + top * band(fall(near, 0.012, 0.03), 3000, None)
    thump = unit(band(fall(onset(rec('thump', i), 0.15), 0.05, 0.07), 38, 150))
    # squash the blast for weight, then let the open-air tail ring out from under it
    x = np.tanh(mix(d, (0, body, 1), (0.0015, thump, low)) * drive) / np.tanh(drive)
    air = fall(band(mid, 110, 6500), 0.12, d * 0.3)
    return done(x + mix(d, (0.004, air, far)), 0.94, d * 0.35)


def far_shot(big, i):
    if big: return done(band(fall(pitch(onset(rec('far_big', i)), 0.86), 0.25, 0.5), 50, 1500), 0.8, 0.6)
    return done(band(fall(pitch(onset(rec('far_small', i)), 0.9), 0.12, 0.28), 90, 2100), 0.8, 0.4)


def boom(i):
    crack, blast, rumble = unit(onset(rec('bang', i))), unit(onset(rec('shotgun_near', i))), unit(rec('boom'))
    x = np.tanh(mix(3.3, (0, pitch(blast, 0.62), 0.9), (0.002, pitch(crack, 0.7 + 0.05 * i), 0.9), (0.004, rumble, 0.9)) * 2) / np.tanh(2)
    debris = [(0.22 + rng.uniform(0, 1.1), pitch(unit(onset(rec('stone', int(rng.integers(5))))), rng.uniform(0.9, 1.6)), rng.uniform(0.02, 0.07)) for _ in range(16)]
    return done(x + mix(3.3, (0.02, unit(band(rec('sniper_mid', i), 80, 3000)), 0.4), *debris), 0.94, 1.2)


def step(kind, i):
    if kind == 'metal': return done(mix(0.42, (0, unit(rec('step_stone', i)), 0.8), (0.004, pitch(unit(onset(rec('metal_light', i))), 0.6), 0.25)), 0.6)
    x = unit(rec(f'step_{kind}', i))
    if kind == 'water': x = mix(0.46, (0, pitch(x, 0.92 + 0.06 * (i % 3)), 0.8), (0.03, unit(onset(rec('splash', i))), 0.35))
    return done(x, 0.6)


def strike(kind, i):
    a = {'stone': ('stone', 1.15), 'plaster': ('plaster', 0.8), 'wood': ('plank', 1.1), 'metal': ('metal', 1.25), 'soft': ('soft', 1.0)}[kind]
    x = fall(pitch(unit(onset(rec(a[0], i))), a[1]), 0.05, 0.12)
    grit = pitch(unit(onset(rec('stone', i + 2))), 1.7)
    return done(mix(0.5, (0, x, 1), (0.035, fall(grit, 0.02, 0.06), 0.25 if kind in ('stone', 'plaster') else 0)), 0.75)


def hand(name, i=0, k=1.0):
    return done(pitch(rec(name, i), k))


def splat(i):
    return done(mix(0.9, (0, unit(rec('punch', i)), 0.8), (0.01, unit(rec('slime', i)), 0.8), (0.12, unit(rec('slime', i + 3)), 0.4), (0.18, unit(rec('splash', i)), 0.3)), 0.8, 0.2)


def throat(name, i, k):
    """A little water in the lungs: the voice lowered, with slime under it."""
    x = pitch(unit(rec(name, i)), k); d = len(x) / SR + 0.12
    return done(np.tanh(mix(d, (0, x, 1), (0.08, pitch(unit(rec('slime', i)), 0.7), 0.3)) * 1.4), 0.72, 0.15)


BANK = {f'shot_{k}': (3, lambda i, k=k: shot(k, i)) for k in GUNS}
BANK |= {f'step_{k}': (5, lambda i, k=k: step(k, i)) for k in ('stone', 'wood', 'dirt', 'grass', 'water', 'metal')}
BANK |= {f'strike_{k}': (4, lambda i, k=k: strike(k, i)) for k in ('stone', 'plaster', 'wood', 'metal', 'soft')}
BANK |= {k: (1, lambda i, k=k: hand(k)) for k in ('mag_out', 'mag_in', 'bolt_open', 'bolt_close', 'pump', 'clip', 'lid', 'belt', 'dry', 'pin')}
BANK |= {
    'bolt': (2, lambda i: hand('bolt', 0, 1 - 0.05 * i)), 'shell': (2, lambda i: hand(('shell', 'shell2')[i])), 'swish': (4, lambda i: hand('swish', i, 0.75)), 'coins': (2, lambda i: hand('coins', i)),
    'far_big': (2, lambda i: far_shot(True, i)), 'far_small': (2, lambda i: far_shot(False, i)), 'boom': (2, boom), 'plip': (4, lambda i: done(rec('splash', i), 0.6, 0.2)),
    'clink': (4, lambda i: done(fall(pitch(rec('metal_light', i), 1.2), 0.05, 0.08), 0.6)), 'hurt': (3, lambda i: done(mix(0.4, (0, unit(rec('punch', i)), 1), (0, unit(rec('soft', i)), 0.5)), 0.8)),
    'growl': (9, lambda i: throat('growl', i, 0.82)), 'groan': (4, lambda i: throat('groan', i, 0.72)), 'splat': (4, splat),
}


# how loud each should be: RMS of its loudest 0.12 s, in dB. audio.js mixes on top of these.
LEVEL = {'shot_rifle': -11.5, 'shot_smg': -13, 'shot_lmg': -11.5, 'shot_shotgun': -10.5, 'shot_sniper': -10.5, 'shot_pistol': -14, 'step': -18.5, 'strike': -19, 'far': -14, 'boom': -7, 'plip': -21, 'clink': -21, 'hurt': -12, 'growl': -13, 'groan': -13, 'splat': -12.5, 'swish': -18, 'coins': -19, 'dry': -24}


def level(name, x):
    """Bring a take to its level; peaks that would clip are rounded over, not cut."""
    want = LEVEL.get(name, LEVEL.get(name.split('_')[0], -21.5)); w = min(n_(0.12), len(x))
    x = x * 10 ** (want / 20) / np.sqrt(np.convolve(x ** 2, np.ones(w) / w, 'valid').max() + 1e-12)
    a = np.abs(x); return np.where(a > 0.6, np.sign(x) * (0.6 + 0.35 * np.tanh((a - 0.6) / 0.35)), x)


# ---------------------------------------------------------------- the air of the place, 40 s, stereo
def lay(L, x, at, g, pan=0.0):
    """Mix into the loop, carrying what runs off the end back round to the start."""
    if x.ndim == 1: x = np.stack([x * np.sqrt((1 - pan) / 2), x * np.sqrt((1 + pan) / 2)], 1)
    np.add.at(L, (n_(at) + np.arange(len(x))) % len(L), x * g)


def soft(x, s):
    x = x.copy(); j = n_(s); w = np.linspace(0, 1, j) ** 0.5
    if x.ndim > 1: w = w[:, None]
    x[:j] *= w; x[-j:] *= w[::-1]
    return x


def air(L, g):
    for k in range(9): lay(L, soft(band(pitch(unit(rec('wind', k)), 0.8), 140, None), 1.2), k * 4.6, g * rng.uniform(0.6, 1), rng.uniform(-0.6, 0.6))


def day(guns=True):
    L = np.zeros((n_(40), 2)); air(L, 0.10)
    lay(L, soft(rec('forest', 0, 2)[:n_(43)], 3), 0, 0.55); lay(L, soft(rec('birds', 0, 2), 4), 6, 0.10)
    for _ in range(7 if guns else 0):  # somebody else's war, a long way off
        t, x = rng.uniform(0, 40), band(far_shot(True, int(rng.integers(2))), None, 420)
        for j in range(int(rng.integers(1, 5))): lay(L, x, t + j * rng.uniform(0.12, 0.5), rng.uniform(0.05, 0.12), rng.uniform(-0.8, 0.8))
    return L


def night():
    L = np.zeros((n_(40), 2)); air(L, 0.035)
    c = band(rec('crickets'), None, 7000)
    for k in range(2): lay(L, soft(c, 3), k * 20, 0.10, 0.5 - k)
    for k in range(9): lay(L, pitch(done(rec('splash', k), 0.6, 0.2), rng.uniform(0.5, 0.8)), rng.uniform(0, 40), rng.uniform(0.02, 0.06), rng.uniform(-0.8, 0.8))
    for k in range(3): lay(L, band(throat('groan', k, 0.5), None, 700), 5 + k * 13 + rng.uniform(0, 5), 0.03, rng.uniform(-0.7, 0.7))
    return L
