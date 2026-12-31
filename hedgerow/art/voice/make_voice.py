#!/usr/bin/env python3
"""Speaks every line of shared/story.js into client/public/snd/voice, and writes client/src/voice_lines.js (their lengths).

The voices are synthetic: Kokoro-82M (Apache 2.0), blends of its own voices, nobody's in particular. See CREDITS.voice.md
for where the model comes from.  make_voice.py <workdir> [id ...]   workdir holds:
    kokoro-q8.onnx        the parts of npm kokoro-q8-shards 1.0.0, joined
    voices/*.bin          from npm kokoro-js
    phonemizer/           npm phonemizer, unpacked
Needs node, ffmpeg, and python3 with numpy, scipy, onnxruntime.
"""
import hashlib, json, os, re, subprocess, sys
import numpy as np, onnxruntime as ort
from scipy.signal import butter, fftconvolve, sosfilt

HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.abspath(sys.argv[1]); ONLY = sys.argv[2:]
OUT = f'{HERE}/../../client/public/snd/voice'; SR = 24000
IDS = {";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, " ": 16, "A": 24, "I": 25, "O": 31, "Q": 33, "W": 39, "Y": 41, "ᵊ": 42, "a": 43, "b": 44, "d": 46, "e": 47, "f": 48, "h": 50, "i": 51, "j": 52, "k": 53, "l": 54, "m": 55, "n": 56, "o": 57, "p": 58, "s": 61, "t": 62, "u": 63, "v": 64, "w": 65, "z": 68, "ɑ": 69, "ɒ": 71, "æ": 72, "ɔ": 76, "ð": 81, "ʤ": 82, "ə": 83, "ɛ": 86, "ɜ": 87, "ɡ": 92, "ɪ": 102, "ŋ": 112, "θ": 119, "ɹ": 123, "ʃ": 131, "ʧ": 133, "ʊ": 135, "ʌ": 138, "ʒ": 147, "ˈ": 156, "ˌ": 157, "ː": 158}
SWAP = [("eɪ", "A"), ("aɪ", "I"), ("aʊ", "W"), ("dʒ", "ʤ"), ("tʃ", "ʧ"), ("əʊ", "Q"), ("ɔɪ", "Y"), ("iə", "ɪə"), ("ɐ", "ə"), ("g", "ɡ"), ("r", "ɹ"), ("n̩", "ᵊn"), ("l̩", "ᵊl"), ("ɾ", "t"), ("ᵻ", "ɪ"), ("ʔ", "t"), ("ˈQdIl", "Qdˈiːl")]
# blend, speed, pitch (1 = as spoken), seconds between sentences
CAST = {
    'odile': (dict(bf_isabella=.6, af_nicole=.4), .86, .985, .50),
    'roe': (dict(bm_fable=.6, bm_daniel=.4), .95, .97, .26),
    'tale': (dict(bm_george=.6, bm_lewis=.4), .84, .92, .62),
}
# how far gone the line is, by where you are: more water, less voice. It only clears at the very end.
WET = {'landing': .12, 'school': .22, 'church': .36, 'pumps': .48, 'weir': .58}

rng = np.random.default_rng(7)
band = lambda x, lo, hi, n=2: sosfilt(butter(n, [lo, hi], 'band', fs=SR, output='sos'), x)
low = lambda x, f, n=2: sosfilt(butter(n, f, 'low', fs=SR, output='sos'), x)
high = lambda x, f, n=2: sosfilt(butter(n, f, 'high', fs=SR, output='sos'), x)
def level(x, rms=.11):
    loud = np.sqrt(low(x * x, 8, 1).clip(0)); on = loud > loud.max() * .15
    return x * rms / max(1e-6, np.sqrt((x[on] ** 2).mean()))
def bend(x, f):
    """Read x at varying speed: f is a factor, or one per sample."""
    t = np.cumsum(np.full(int(len(x) / np.mean(f)), f) if np.isscalar(f) else f); return np.interp(t[t < len(x) - 1], np.arange(len(x)), x)
def room(x, secs, wet, dull):
    n = int(secs * SR); ir = low(rng.normal(size=n), dull) * np.exp(-6 * np.arange(n) / n); ir /= np.sqrt((ir ** 2).sum())
    return np.pad(x, (0, n - 1)) + wet * fftconvolve(x, ir)

def bubbles(n, rate):
    """Water in the wire: small rising blips."""
    out = np.zeros(n + SR)
    for _ in range(int(n / SR * rate)):
        m = int(rng.uniform(.02, .07) * SR); t = np.arange(m) / SR; f = rng.uniform(380, 1100)
        i = rng.integers(0, max(1, n)); out[i:i + m] += rng.uniform(.3, 1) * np.sin(2 * np.pi * (f * t + f * 5 * t * t)) * np.sin(np.pi * np.arange(m) / m) ** 2
    return out[:n]

def telephone(x, wet):
    x = np.concatenate([np.zeros(int(.22 * SR)), x, np.zeros(int(.35 * SR))]); n = len(x); t = np.arange(n) / SR
    drift = 1 + wet * .012 * np.sin(2 * np.pi * .7 * t + 1) + wet * .006 * np.sin(2 * np.pi * 2.3 * t)
    x = bend(x, drift); n = len(x); t = np.arange(n) / SR
    v = np.tanh(band(x, 320, 3500 - 900 * wet) * 5) / 3.4
    if wet > .3: # herself again, a breath behind and lower
        g = bend(x, .84); g = np.pad(g, (int(.11 * SR), n))[:n]; v = v + (wet - .2) * .30 * low(band(g, 250, 1500), 1200)
    v *= 1 - wet * .35 * (.5 + .5 * np.sin(2 * np.pi * .9 * t + 2 * np.sin(1.7 * t))) # it comes and goes
    hiss = band(rng.normal(size=n), 700, 3000) * (.006 + .010 * wet) + .006 * np.sin(2 * np.pi * 100 * t) + .004 * np.sin(2 * np.pi * 300 * t)
    x = level(v, .11) + hiss + bubbles(n, 1 + 9 * wet) * .020 * (.4 + wet)
    e = int(.05 * SR); x[:e] *= np.linspace(0, 1, e); x[-e:] *= np.linspace(1, 0, e)
    return x

def under(x):
    """Something very low, only just there."""
    x = np.concatenate([np.zeros(int(.5 * SR)), x, np.zeros(int(1.2 * SR))]); t = np.arange(len(x)) / SR
    d = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in ((55, 1, 0), (55.4, 1, 1), (82.6, .5, 2), (110.3, .4, 0), (116.8, .22, 1))) + low(rng.normal(size=len(x)), 160) * 2
    return x + d * .013 * np.sin(np.pi * np.linspace(0, 1, len(x))) ** .6

def finish(who, id_, x):
    if who == 'odile':
        if id_ == 'note.5': return room(level(low(high(x, 110), 7000)), .5, .10, 2500) # her own book: no telephone, close by
        end = {'weir.won.0': .30, 'weir.won.1': .10, 'weir.won.3': 0}
        return telephone(x, end.get(id_, WET.get(id_.split('.')[0], .4)))
    if who == 'roe': return room(level(high(x, 95) + .25 * band(x, 1800, 4200)), .16, .09, 3500)
    x = room(level(high(x, 60) + .5 * low(x, 190)), .55, .07, 1800)
    return under(x) if id_.startswith(('landing.start', 'end.')) else x

js = "import('%s/../../shared/story.js').then(({LINES,NOTES,ENDING})=>{const o={};for(const k in LINES)LINES[k].forEach((l,i)=>{o[`${k}.${i}`]=[l.who,l.text]});NOTES.forEach((n,i)=>{o[`note.${i}`]=[n.who||'tale',n.aloud||n.text]});for(const k in ENDING)o[`end.${k}`]=['tale',ENDING[k][1]];console.log(JSON.stringify(o))})" % HERE
lines = json.loads(subprocess.check_output(['node', '-e', js]))
pieces = {}
for k, (who, text) in lines.items():
    text = text.replace('"', '')
    parts, held = [], ''
    for s in re.findall(r'[^.!?]+[.!?]+|\.{3}', text): # a word or two on its own sounds clipped: say it with its neighbour
        held += s
        if len(held.strip()) >= 14: parts.append(held.strip()); held = ''
    if held.strip():
        if parts and who != 'odile': parts[-1] += ' ' + held.strip()
        else: parts.append(held.strip())
    pieces[k] = parts
json.dump({f'{k}|{i}': p for k, ps in pieces.items() for i, p in enumerate(ps)}, open(f'{W}/_in.json', 'w'))
subprocess.run(['node', f'{HERE}/phones.mjs', f'{W}/phonemizer', f'{W}/_in.json', f'{W}/_out.json'], check=True)
phones = json.load(open(f'{W}/_out.json'))
for k, s in phones.items():
    for a, b in SWAP: s = s.replace(a, b)
    assert set(s) <= set(IDS), (k, s, set(s) - set(IDS))
    phones[k] = s
opt = ort.SessionOptions(); opt.intra_op_num_threads = os.cpu_count(); net = ort.InferenceSession(f'{W}/kokoro-q8.onnx', opt)
blends = {w: sum(a * np.fromfile(f'{W}/voices/{v}.bin', np.float32).reshape(510, 256) for v, a in c[0].items()) for w, c in CAST.items()}
os.makedirs(OUT, exist_ok=True); os.makedirs(f'{W}/dry', exist_ok=True)
save = lambda path, x, *a: subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags', '+bitexact', *a, path], input=np.clip(x, -.98, .98).astype('<f4').tobytes(), check=True)
table = f'{HERE}/../../client/src/voice_lines.js'
secs = json.loads(re.search(r'\{.*\}', open(table).read(), re.S)[0]) if ONLY and os.path.exists(table) else {}
for k, (who, text) in lines.items():
    if ONLY and k not in ONLY: continue
    rng = np.random.default_rng(int(hashlib.md5(k.encode()).hexdigest()[:8], 16))
    _, speed, pitch, gap = CAST[who]; dry = []
    for i, _ in enumerate(pieces[k]):
        ids = [IDS[c] for c in phones[f'{k}|{i}']]
        a = net.run(None, {'input_ids': np.array([[0, *ids, 0]], np.int64), 'style': blends[who][min(len(ids), 509)][None].astype(np.float32), 'speed': np.array([speed / pitch], np.float32)})[0].reshape(-1)
        on = np.flatnonzero(np.abs(a) > .012); a = a[max(0, on[0] - 700):on[-1] + 1800]; a[-600:] *= np.linspace(1, 0, 600) # trim the silence it adds
        if i: dry.append(np.zeros(int(gap * SR)))
        dry.append(bend(a, pitch))
    dry = np.concatenate(dry); save(f'{W}/dry/{k}.wav', level(dry), '-c:a', 'pcm_s16le')
    x = finish(who, k, dry); x *= min(1, .9 / np.abs(x).max())
    save(f'{OUT}/{k}.mp3', x, '-c:a', 'libmp3lame', '-b:a', '56k'); secs[k] = round(len(x) / SR, 2)
open(table, 'w').write('// Written by art/voice/make_voice.py: how long each recording in public/snd/voice lasts.\nexport const VOICE = ' + json.dumps(secs, indent=1, sort_keys=True) + ';\n')
print(len(secs), 'lines', round(sum(secs.values())), 's', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT)) // 1000, 'KB')
