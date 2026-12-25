"""Loads one arm of the CC0 MakeHuman base mesh into the right-hand frame: origin at the wrist, -z along the hand, +y out of the back of the hand."""
import json, os, numpy as np
MH = os.environ.get('MAKEHUMAN', '/home/user/makehumancommunity/makehuman/makehuman/data')
FINGERS = [f'finger{f}-{j}' for f in range(1, 6) for j in range(1, 4)]
BONES = ['upper', 'fore', 'twist', 'hand'] + [f'f{f}{j}' for f in range(1, 6) for j in range(1, 4)]


def load():
    V, F, g = [], [], ''
    for l in open(f'{MH}/3dobjs/base.obj'):
        if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
        elif l.startswith('g '): g = l.split()[1]
        elif l.startswith('f ') and g == 'body': F.append([int(t.split('/')[0]) - 1 for t in l.split()[1:]])
    V = np.array(V)
    def target(p, k):
        for l in open(f'{MH}/targets/{p}.target'):
            q = l.split()
            if q and q[0].isdigit(): V[int(q[0])] += k * np.array([float(x) for x in q[1:4]])
    target('macrodetails/caucasian-male-young', 1); target('macrodetails/universal-male-young-averagemuscle-averageweight', 0.4); target('macrodetails/universal-male-young-maxmuscle-averageweight', 0.6)
    target('armslegs/l-hand-fingers-diameter-incr', 0.35)
    sk = json.load(open(f'{MH}/rigs/default.mhskel')); W = json.load(open(f'{MH}/rigs/default_weights.mhw'))['weights']
    J = lambda b, e: V[sk['joints'][sk['bones'][b + '.L'][e]]].mean(0)
    src = {'upper': ['upperarm01', 'upperarm02'], 'fore': ['lowerarm01'], 'twist': ['lowerarm02'], 'hand': ['wrist', 'metacarpal1', 'metacarpal2', 'metacarpal3', 'metacarpal4']}
    src.update({f'f{f}{j}': [f'finger{f}-{j}'] for f in range(1, 6) for j in range(1, 4)})
    head = {b: J(src[b][0], 'head') for b in BONES}; tail = {b: J(src[b][-1], 'tail') for b in BONES}
    tail['hand'] = head['f31']
    # frame: -z from wrist to the middle knuckle, x across the knuckles; mirror x so +x (left body side) becomes a right hand
    d = head['f31'] - head['hand']; d /= np.linalg.norm(d); a = head['f21'] - head['f51']; a -= d * (a @ d); a /= np.linalg.norm(a)
    up = np.cross(a, d)        # sign fixed below with the palm (fingers curl towards the palm)
    curl = tail['f33'] - head['f31'] - d * ((tail['f33'] - head['f31']) @ d)
    if up @ curl > 0: up = -up
    R = np.stack([-a, up, -d]); O = head['hand']       # rows: new x (thumb side = -x), y, z
    T = lambda p: ((p - O) @ R.T) * 0.1
    if np.linalg.det(R) < 0: print('mirrored frame (left -> right)')
    W2 = np.zeros((len(V), len(BONES)))
    for i, b in enumerate(BONES):
        for s in src[b]:
            for vi, w in W.get(s + '.L', []): W2[vi, i] += w
    P = T(V); keep = W2.sum(1) > 0.5
    head = {b: T(head[b]) for b in BONES}; tail = {b: T(tail[b]) for b in BONES}
    # flexion axes: rotating by a negative angle about ax closes the finger
    ax = {}
    for f in range(2, 6):
        for j in (1, 2, 3):
            dd = tail[f'f{f}{j}'] - head[f'f{f}{j}']; dd /= np.linalg.norm(dd)
            knuck = head['f21'] - head['f51']; x = -knuck / np.linalg.norm(knuck) if False else np.array([1.0, 0, 0]); x = x - dd * (x @ dd); ax[f'f{f}{j}'] = x / np.linalg.norm(x)
    n = np.cross(tail['f13'] - head['f12'], head['f11'] - head['f12']); n /= np.linalg.norm(n)
    for j in (1, 2, 3): ax[f'f1{j}'] = n
    return dict(P=P, F=F, W=W2, head=head, tail=tail, ax=ax, det=float(np.linalg.det(R)))


if __name__ == '__main__':
    a = load(); print('det', a['det'])
    for b in BONES: print(b, a['head'][b].round(4), a['tail'][b].round(4), a['ax'].get(b, np.zeros(3)).round(2))
