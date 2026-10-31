"""Write models/manifest.json: the GLB list plus a content hash per file. The client requests
<file>?v=<hash>, so browsers and CDNs can never serve an outdated model after a rebuild.
Usage: python3 blender/write_manifest.py [models_dir]"""
import hashlib, json, os, sys

out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'public', 'models')
files = sorted(f for f in os.listdir(out) if f.endswith('.glb'))
hashes = {f: hashlib.sha1(open(os.path.join(out, f), 'rb').read()).hexdigest()[:10] for f in files}
json.dump({'files': files, 'hashes': hashes}, open(os.path.join(out, 'manifest.json'), 'w'), indent=2)
print('manifest:', ', '.join(f'{f}@{h}' for f, h in hashes.items()))
