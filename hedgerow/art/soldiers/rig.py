"""Writes hedgerow/art/shared_rig.json: the skeleton the soldiers and the Drowned share."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh
def bones():
    raw = mh.shape(mh.MACRO['male']); V, s = mh.to_game(raw); J = mh.joints(V)
    # stand the ankles' line under the origin: x, z of the hips' floor point = (0, 0)
    dz = (J['foot.L____head'][2] + J['foot.R____head'][2]) / 2 - 0.045
    out = []
    for n, p, a, b in mh.BONES:
        h, t = J[a].copy(), J[b].copy(); h[2] -= dz; t[2] -= dz
        if n[-2:] not in ('.L', '.R'): h[0] = t[0] = 0
        out.append([n, p, h, t])
    eye = J['eye.L____head'].copy(); eye[2] -= dz
    return out, V - [0, 0, dz], eye, raw, dz
if __name__ == '__main__':
    B, V, eye, _, dz = bones()
    r = lambda v: [round(float(c), 5) for c in v]
    d = {'space': 'metres, y up, facing -z (left = -x). Blender: (x, -z, y), facing +y.', 'roll': 0,
         'eyeHeight': mh.EYE, 'eye.L': r(eye), 'soleHeight': mh.SOLE,
         'notes': 'Rest pose is MakeHuman\'s A-pose. Rest/bone rolls are irrelevant to the game: rig.js animates world-space deltas from whatever rest pose the GLB holds. Keep names (GLTFLoader drops the dot) and joint positions.',
         'mhToBone': {b: mh.our_bone(b) for b in mh.data()['fine']},
         'mhMacro': mh.MACRO['male'], 'bones': [{'name': n, 'parent': p, 'head': r(h), 'tail': r(t), 'roll': 0} for n, p, h, t in B]}
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'shared_rig.json')
    json.dump(d, open(out, 'w'), indent=1)
    for b in d['bones']: print(b['name'], b['parent'], b['head'], b['tail'])
    print('eye', eye, 'top', V[:, 1].max(), 'dz', dz)
