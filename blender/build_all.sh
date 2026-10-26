#!/usr/bin/env bash
# Builds all GLB models headless and writes manifest.json. Usage: bash blender/build_all.sh
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/../client/public/models"
mkdir -p "$OUT"
rm -f "$OUT"/*.glb "$OUT/manifest.json"
for s in fish decor props enemies items; do
  echo "== $s.py"
  blender -b --factory-startup -P "$HERE/$s.py" -- "$OUT" 2>&1 | grep -E "^\[(export|FAIL)\]|Traceback|Error" || true
done
python3 - "$OUT" <<'PY'
import json, os, sys
out = sys.argv[1]
models = {os.path.splitext(f)[0]: {"file": f} for f in sorted(os.listdir(out)) if f.endswith(".glb")}
json.dump({"models": models}, open(os.path.join(out, "manifest.json"), "w"), indent=2)
print("manifest:", ", ".join(models))
PY
