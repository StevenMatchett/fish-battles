"""Builds every sound in Hedgerow. Guns, hands, feet, impacts, throats and weather are recordings (recorded.py);
the bell, horn, interface ticks, ricochets, bullet cracks and echoes are synthesised here.

  python make_sounds.py [wavdir]  -> client/public/snd/fx_*.mp3 and client/src/audio_sprite.js (offsets)
"""
import os, sys, json, subprocess, tempfile
import numpy as np
from scipy import signal as sg
from scipy.io import wavfile
import recorded

HERE = os.path.dirname(os.path.abspath(__file__))
SND, JS = os.path.join(HERE, '../../client/public/snd'), os.path.join(HERE, '../../client/src/audio_sprite.js')
SR = 44100
LEAD = 0.3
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


# ---------------------------------------------------------------- bullets arriving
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


one = lambda f: (1, lambda i: f())
BANK = recorded.BANK | {
    'ricochet': (4, lambda i: ricochet()), 'whizz': (3, lambda i: whizz()), 'bell': one(bell), 'horn': one(horn), 'clear': one(lambda: chord([293.7, 370, 440, 587.3], 0.16, 0.55, 2.0)),
    'hit': one(lambda: tick(1250, 0.012)), 'head': one(lambda: tick(2350, 0.045)), 'kill': one(kill), 'click': one(lambda: tick(620, 0.01, 0.6)), 'ringing': one(ringing),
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
    # a marker click, then silence: decoders pad the start by different amounts, audio.js finds this and lines up on it.
    # Nothing else may start before LEAD, or a loud first take gets taken for the click and every sound loses its attack.
    out, table, at = [np.zeros(n_(LEAD))], {}, LEAD
    out[0][n_(0.05):n_(0.05) + 3] = 0.95, 0.95, -0.95
    for name, (count, make) in BANK.items():
        table[name] = []
        for i in range(count):
            x = make(i)
            x = np.concatenate([recorded.level(name, x) if name in recorded.BANK else x, np.zeros(n_(0.05))])
            if wav: wavfile.write(os.path.join(wav, f'{name}_{i}.wav'), SR, (x * 32767).astype(np.int16))
            table[name].append([round(at, 4), round(len(x) / SR, 4)]); out.append(x); at += len(x) / SR
    mp3(np.concatenate(out), 'fx_bank.mp3', '128k')
    s, i = impulse('street'), impulse('room')
    k = max(np.abs(s).max(), np.abs(i).max()) / 0.9
    ir = np.zeros((n_(2.8), 2)); ir[n_(0.05):n_(0.05) + 3] = [[0.95], [0.95], [-0.95]]; ir[n_(LEAD):n_(LEAD) + len(s)] = s / k; ir[n_(2.1):n_(2.1) + len(i)] = i / k
    mp3(ir, 'fx_rooms.mp3', '128k')
    for name, f in (('day', recorded.day), ('night', recorded.night)):
        L = f(); L = L / np.abs(L).max() * 0.8
        if wav: wavfile.write(os.path.join(wav, f'{name}.wav'), SR, (L * 32767).astype(np.int16))
        mp3(L, f'fx_{name}.mp3', '96k')
    rows = ',\n'.join(f'  {n}: {json.dumps(v)}' for n, v in table.items())
    open(JS, 'w').write(f'// Written by art/fx/make_sounds.py. [start, length] in seconds of every take in public/snd/fx_bank.mp3;\n// a marker click sits at MARK so the table survives whatever padding the decoder adds.\nexport const MARK = 0.05;\nexport const ROOMS = {{ street: [{LEAD}, 1.7], room: [2.1, 0.55], gain: {k:.4f} }};\nexport const BANK = {{\n{rows},\n}};\n')
