"""Validate the GLBs against the avatar catalog: python3 blender/check_models.py [models_dir]
Every option in shared/avatar.js must have a model; heads need Hat/Face/Mouth anchors, bodies
need Neck/Cards anchors + ArmL/ArmR; the room needs the table and its light anchors."""
import json, os, re, struct, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
d = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'client', 'public', 'models')
want = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    "import { allAvatarModels } from './shared/avatar.js'; console.log(JSON.stringify(allAvatarModels()))"], cwd=os.path.join(HERE, '..')))
want += ['table', 'room_shell', 'lamp', 'bar', 'decor', 'chair', 'stool', 'chip', 'dealer', 'mug', 'cocktail', 'soda', 'podium',
         # the kitchen location
         'kitchen_shell', 'kitchen_table', 'kitchen_lamps', 'kitchen_counter', 'kitchen_fridge', 'kitchen_island',
         'kitchen_chair_0', 'kitchen_chair_1', 'kitchen_chair_2', 'kitchen_chair_3', 'kitchen_stool', 'milk', 'juice', 'coffee']

roots, nodes, sizes = {}, set(), {}
files = json.load(open(os.path.join(d, 'manifest.json')))['files']
for f in files:
    b = open(os.path.join(d, f), 'rb').read()
    ln, = struct.unpack('<I', b[12:16])
    j = json.loads(b[20:20 + ln])
    names = [n.get('name', '') for n in j['nodes']]
    nodes.update(names)
    for r in j['scenes'][0]['nodes']:
        roots[names[r]] = f
    if 'KHR_lights_punctual' in j.get('extensionsUsed', []) or j.get('cameras'):
        print(f'{f}: contains lights/cameras'); sys.exit(1)
    sizes[f] = len(b)
ok = True
for n in want:
    if n not in roots:
        print('MISSING model', n); ok = False
for n in [r for r in roots if r.startswith('head_')]:
    for a in ('Hat', 'Face', 'Mouth'):
        if f'{n}__{a}' not in nodes: print(f'{n}: no {a} anchor'); ok = False
for n in [r for r in roots if r.startswith('body_') and not r.endswith('_stand')]:
    if f'{n}_stand' not in roots: print(f'{n}: no standing version ({n}_stand, used on the podium)'); ok = False
for n in [r for r in roots if r.startswith('body_')]:
    for a in ('Neck', 'Cards', 'ArmL', 'ArmR'):
        if f'{n}__{a}' not in nodes: print(f'{n}: no {a} node'); ok = False
for i in (1, 2, 3):
    if f'podium__Spot{i}' not in nodes: print(f'podium: no Spot{i} anchor'); ok = False
lights = [n for n in nodes if re.search(r'__Light_lamp_\d$', n)]
if len(lights) < 1: print('no lamp light anchors'); ok = False
for f, s in sorted(sizes.items()): print(f'{f:12} {s / 1024:7.0f} KB')
print(f'{len(roots)} models,', 'OK' if ok else 'PROBLEMS')
sys.exit(0 if ok else 1)
