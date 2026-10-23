"""Validate GLBs: python3 blender/check_models.py [models_dir]"""
import json, os, struct, sys
d = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'public', 'models')
FISH = ["goldfish", "guppy", "puffer", "swordfish", "eel", "shark"]
DECOR = ["castle", "chest", "pineapple", "helmet", "ship", "plant_a", "plant_b", "plant_c", "rock_a", "rock_b", "coral_a", "bubbler", "hand", "paw"]
man = json.load(open(os.path.join(d, 'manifest.json')))['models']
ok = True
tot = 0
print(f"{'model':10} {'KB':>6} {'tris':>5}  bbox (three.js x,y,z)")
for n in FISH + DECOR:
    if n not in man:
        print("MISSING", n); ok = False; continue
    p = os.path.join(d, man[n]['file'])
    b = open(p, 'rb').read()
    ln, = struct.unpack('<I', b[12:16])
    j = json.loads(b[20:20 + ln])
    names = [x.get('name') for x in j['nodes']]
    mats = [m['name'] for m in j.get('materials', [])]
    tr = 0
    mn = [1e9] * 3; mx = [-1e9] * 3
    for me in j['meshes']:
        for pr in me['primitives']:
            tr += j['accessors'][pr['indices']]['count'] // 3
    # bbox of root mesh nodes (ignoring node transforms except translation on children)
    def walk(i, off):
        nd = j['nodes'][i]
        t = nd.get('translation', [0, 0, 0])
        o = [off[k] + t[k] for k in range(3)]
        if 'mesh' in nd:
            for pr in j['meshes'][nd['mesh']]['primitives']:
                a = j['accessors'][pr['attributes']['POSITION']]
                for k in range(3):
                    mn[k] = min(mn[k], a['min'][k] + o[k]); mx[k] = max(mx[k], a['max'][k] + o[k])
        for c in nd.get('children', []):
            walk(c, o)
    for r in j['scenes'][0]['nodes']:
        walk(r, [0, 0, 0])
    size = [round(mx[k] - mn[k], 2) for k in range(3)]
    msg = ""
    if n in FISH:
        if 'Tail' not in names: msg += " NO Tail node"; ok = False
        if 'Body' not in mats: msg += " NO Body mat"; ok = False
        if (mx[0] + mn[0]) < -0.01 and False: pass
        msg += f" nose_x={mx[0]:.2f} tail_x={mn[0]:.2f}"
    else:
        msg += f" ymin={mn[1]:.2f}"
        if abs(mn[1]) > 0.01 and n not in ("hand",): msg += " (base not at 0?)"
    if 'cameras' in j or 'KHR_lights_punctual' in j.get('extensions', {}): msg += " HAS CAM/LIGHT"; ok = False
    tot += os.path.getsize(p)
    print(f"{n:10} {os.path.getsize(p)/1024:6.1f} {tr:5d}  size={size}{msg}  nodes={names if n in FISH else len(names)}")
print("total KB", round(tot / 1024), "OK" if ok else "PROBLEMS")
sys.exit(0 if ok else 1)
