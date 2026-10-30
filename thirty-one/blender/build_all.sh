#!/usr/bin/env bash
# Builds every GLB headless (Blender 4.5+ on PATH) and writes manifest.json.
# Usage: bash blender/build_all.sh   (or: npm run models)
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/../client/public/models"
mkdir -p "$OUT"
rm -f "$OUT"/*.glb "$OUT/manifest.json"
for s in avatar accessories room; do
  echo "== $s.py"
  blender -b --factory-startup -P "$HERE/$s.py" -- "$OUT" 2>&1 | grep -E "^\[(export|group|FAIL)\]|Traceback|Error" || true
done
python3 - "$OUT" <<'PY'
import json, os, sys
out = sys.argv[1]
files = sorted(f for f in os.listdir(out) if f.endswith(".glb"))
json.dump({"files": files}, open(os.path.join(out, "manifest.json"), "w"), indent=2)
print("manifest:", ", ".join(files))
PY
