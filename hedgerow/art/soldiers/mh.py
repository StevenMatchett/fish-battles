"""Reads the CC0 MakeHuman base mesh, morph targets and weights (data only) with numpy.
Everything is returned in game space: metres, y up, facing -z, the person's left at -x."""
import json, os
import numpy as np
MH = os.environ.get('MAKEHUMAN', '/home/user/makehumancommunity/makehuman/makehuman/data')

def load_base():
    V, T, F, FT, G, g = [], [], [], [], [], ''
    for l in open(f'{MH}/3dobjs/base.obj'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(c) for c in p[1:4]])
        elif p[0] == 'vt': T.append([float(c) for c in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            a = [c.split('/') for c in p[1:]]
            F.append([int(c[0]) - 1 for c in a]); FT.append([int(c[1]) - 1 for c in a]); G.append(g)
    return np.array(V), np.array(T), F, FT, np.array(G)

def target(name, n):
    d = np.zeros((n, 3))
    for l in open(f'{MH}/targets/{name}.target'):
        if l[0] == '#' or not l.strip(): continue
        p = l.split(); d[int(p[0])] = [float(c) for c in p[1:4]]
    return d

MACRO = {
    'male': {'macrodetails/caucasian-male-young': 1, 'macrodetails/universal-male-young-averagemuscle-averageweight': .6,
             'macrodetails/universal-male-young-maxmuscle-averageweight': .25, 'macrodetails/universal-male-young-averagemuscle-minweight': .15},
    'female': {'macrodetails/caucasian-female-young': 1, 'macrodetails/universal-female-young-averagemuscle-averageweight': .8,
               'macrodetails/universal-female-young-maxmuscle-averageweight': .2},
}
# our bone <- MakeHuman bones
BONES = [  # name, parent, head joint, tail joint
    ('hips', None, 'root____head', 'spine04____head'), ('spine', 'hips', 'spine04____head', 'spine02____head'), ('chest', 'spine', 'spine02____head', 'neck01____head'),
    ('neck', 'chest', 'neck01____head', 'head____head'), ('head', 'neck', 'head____head', 'head____tail')]
for s in 'LR':
    BONES += [(f'clavicle.{s}', 'chest', f'clavicle.{s}____head', f'upperarm01.{s}____head'), (f'upperarm.{s}', f'clavicle.{s}', f'upperarm01.{s}____head', f'lowerarm01.{s}____head'),
              (f'forearm.{s}', f'upperarm.{s}', f'lowerarm01.{s}____head', f'wrist.{s}____head'), (f'hand.{s}', f'forearm.{s}', f'wrist.{s}____head', f'finger3-1.{s}____head'),
              (f'thigh.{s}', 'hips', f'upperleg01.{s}____head', f'lowerleg01.{s}____head'), (f'shin.{s}', f'thigh.{s}', f'lowerleg01.{s}____head', f'foot.{s}____head'),
              (f'foot.{s}', f'shin.{s}', f'foot.{s}____head', f'toe3-1.{s}____head'), (f'toe.{s}', f'foot.{s}', f'toe3-1.{s}____head', f'toe3-3.{s}____tail')]
NAMES = [b[0] for b in BONES]

def our_bone(b):
    s = b[-2:] if b[-2:] in ('.L', '.R') else ''
    k = b.split('.')[0]
    if k in ('root', 'pelvis', 'spine05'): return 'hips'
    if k in ('spine04', 'spine03'): return 'spine'
    if k in ('spine02', 'spine01', 'breast'): return 'chest'
    if k.startswith('neck'): return 'neck'
    if k in ('clavicle', 'shoulder01'): return 'clavicle' + s
    if k.startswith('upperarm'): return 'upperarm' + s
    if k.startswith('lowerarm'): return 'forearm' + s
    if k == 'wrist' or k.startswith(('finger', 'metacarpal')): return 'hand' + s
    if k.startswith('upperleg'): return 'thigh' + s
    if k.startswith('lowerleg'): return 'shin' + s
    if k == 'foot': return 'foot' + s
    if k.startswith('toe'): return 'toe' + s
    return 'head'

_c = {}
def data():
    if not _c:
        V, T, F, FT, G = load_base()
        rig = json.load(open(f'{MH}/rigs/default.mhskel')); w = json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']
        W = np.zeros((len(V), len(NAMES)))
        fine = {}
        for b, l in w.items():
            a = np.array(l); i = a[:, 0].astype(int); W[i, NAMES.index(our_bone(b))] += a[:, 1]; fine[b] = (i, a[:, 1])
        W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
        _c.update(V=V, T=T, F=F, FT=FT, G=G, rig=rig, W=W, fine=fine)
    return _c

def shape(targets):
    """Raw MakeHuman vertices (decimetres, facing +z) with {target: amount} applied."""
    d = data(); V = d['V'].copy()
    for k, a in targets.items(): V += a * target(k, len(V))
    return V

EYE = 1.64      # STANCES[0].eye
SOLE = 0.032    # boot sole under the bare foot
def to_game(V, ref=None):
    """Scale so the eyes sit at EYE with the bare soles at SOLE; turn to face -z. ref: raw verts the scale is measured on."""
    d = data(); r = V if ref is None else ref; j = d['rig']['joints']
    body = np.unique(np.concatenate([f for f, g in zip(d['F'], d['G']) if g == 'body']))
    lo = r[body, 1].min(); eye = r[j['eye.L____head']].mean(0)[1]
    s = (EYE - SOLE) / (eye - lo)
    hip = r[j['root____head']].mean(0)
    out = (V - [hip[0], lo, 0]) * s; out[:, 1] += SOLE
    return out * [-1, 1, -1], s

def joints(Vg):
    j = data()['rig']['joints']
    return {k: Vg[i].mean(0) for k, i in j.items()}
