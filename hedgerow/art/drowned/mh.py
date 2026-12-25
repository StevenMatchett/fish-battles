"""MakeHuman CC0 base mesh: load, morph, skeleton, weights. Game space: metres, y up, facing -z."""
import json, os, re
import numpy as np
ROOT = os.environ.get('MAKEHUMAN', '/home/user/makehumancommunity/makehuman/makehuman') + '/data/'

def load():
    v, vt, groups, g = [], [], {}, None
    for l in open(ROOT + '3dobjs/base.obj'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append([float(q) for q in p[1:4]])
        elif p[0] == 'vt': vt.append([float(q) for q in p[1:3]])
        elif p[0] == 'g': g = groups.setdefault(p[1], [])
        elif p[0] == 'f': g.append([tuple(int(i) - 1 for i in q.split('/')[:2]) for q in p[1:]])
    return np.array(v), np.array(vt), groups

def target(name):
    idx, d = [], []
    for l in open(ROOT + 'targets/' + name + '.target'):
        if l[0] == '#' or not l.strip(): continue
        p = l.split(); idx.append(int(p[0])); d.append([float(q) for q in p[1:4]])
    return np.array(idx, int), np.array(d).reshape(-1, 3)

def morph(v, targets):
    """targets: {name: weight}; 'x/@-foo' expands to both l- and r-."""
    v = v.copy()
    for name, w in targets.items():
        for n in ([name.replace('@', 'l'), name.replace('@', 'r')] if '@' in name else [name]):
            i, d = target(n); v[i] += d * w
    return v

def to_game(v): return np.stack([-v[:, 0], v[:, 1], -v[:, 2]], 1) * 0.1

class Skel:
    def __init__(self):
        self.d = json.load(open(ROOT + 'rigs/default.mhskel'))
        self.w = json.load(open(ROOT + 'rigs/default_weights.mhw'))['weights']
        self.bones = self.d['bones']
    def joint(self, v, key):
        return v[self.d['joints'][key]].mean(0)
    def head(self, v, b): return self.joint(v, self.bones[b]['head'])
    def tail(self, v, b): return self.joint(v, self.bones[b]['tail'])
    def order(self):
        out = []
        def go(b):
            out.append(b)
            for k, q in self.bones.items():
                if q['parent'] == b: go(k)
        go('root'); return out

def rot(axis, a):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])

def repose(sk, v, turns):
    """Bend the full MakeHuman skeleton: {bone: 3x3 rotation in world axes}, or a (R, scale) pair. Returns new vertices."""
    n = len(v); acc = np.zeros((n, 3)); tot = np.zeros(n); M = {}
    for b in sk.order():
        p = sk.bones[b]['parent']; P = M[p] if p else np.eye(4)
        L = np.eye(4)
        if b in turns:
            R = turns[b]; h = sk.head(v, b); L[:3, :3] = R; L[:3, 3] = h - R @ h
        M[b] = P @ L
        if b in sk.w:
            a = np.array(sk.w[b]); i = a[:, 0].astype(int); w = a[:, 1]
            acc[i] += (v[i] @ M[b][:3, :3].T + M[b][:3, 3]) * w[:, None]; tot[i] += w
    # helper and joint vertices have no weights: carry them with the nearest weighted vertex's bones
    miss = np.where(tot < 1e-6)[0]
    out = np.where(tot[:, None] > 1e-6, acc / np.maximum(tot, 1e-6)[:, None], v)
    if len(miss):
        from scipy.spatial import cKDTree
        have = np.where(tot > 1e-6)[0]; near = have[cKDTree(v[have]).query(v[miss])[1]]
        dom = {}
        for b, a in sk.w.items():
            for i, w in a:
                if w > dom.get(int(i), (0, ''))[0]: dom[int(i)] = (w, b)
        for m, q in zip(miss, near):
            T = M[dom[q][1]]; out[m] = T[:3, :3] @ v[m] + T[:3, 3]
    return out

# our bones -> the MakeHuman bones whose weight they take
def our(b):
    s = b[-2:] if b[-2:] in ('.L', '.R') else ''
    n = b[:-2] if s else b
    if n in ('root', 'pelvis', 'spine05'): return 'hips'
    if n in ('spine04', 'spine03'): return 'spine'
    if n in ('spine02', 'spine01', 'breast'): return 'chest'
    if n.startswith('neck'): return 'neck'
    if n == 'clavicle': return 'clavicle' + s
    if n.startswith('shoulder') or n.startswith('upperarm'): return 'upperarm' + s
    if n.startswith('lowerarm'): return 'forearm' + s
    if n in ('wrist',) or n.startswith('metacarpal') or n.startswith('finger'): return 'hand' + s
    if n.startswith('upperleg'): return 'thigh' + s
    if n.startswith('lowerleg'): return 'shin' + s
    if n == 'foot': return 'foot' + s
    if n.startswith('toe'): return 'toe' + s
    if n == 'jaw' or n.startswith('tongue') or n in ('special04', 'oris01', 'oris02') or n.startswith('oris06.') or n.startswith('oris07'): return 'jaw'
    return 'head'
BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw'] + [b + s for s in ('.L', '.R') for b in ('clavicle', 'upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot', 'toe')]
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'jaw': 'head'}
for s in ('.L', '.R'):
    PARENT.update({'clavicle' + s: 'chest', 'upperarm' + s: 'clavicle' + s, 'forearm' + s: 'upperarm' + s, 'hand' + s: 'forearm' + s, 'thigh' + s: 'hips', 'shin' + s: 'thigh' + s, 'foot' + s: 'shin' + s, 'toe' + s: 'foot' + s})
SRC = {'hips': 'spine05', 'spine': 'spine04', 'chest': 'spine02', 'neck': 'neck01', 'head': 'head', 'jaw': 'jaw'}
for s in ('.L', '.R'):
    SRC.update({'clavicle' + s: 'clavicle' + s, 'upperarm' + s: 'upperarm01' + s, 'forearm' + s: 'lowerarm01' + s, 'hand' + s: 'wrist' + s, 'thigh' + s: 'upperleg01' + s, 'shin' + s: 'lowerleg01' + s, 'foot' + s: 'foot' + s, 'toe' + s: 'toe2-1' + s})

def weights(sk, n):
    W = np.zeros((n, len(BONES)))
    for b, a in sk.w.items():
        a = np.array(a); j = BONES.index(our(b)); np.add.at(W, (a[:, 0].astype(int), j), a[:, 1])
    s = W.sum(1, keepdims=True); return W / np.maximum(s, 1e-9), s[:, 0] > 1e-6
