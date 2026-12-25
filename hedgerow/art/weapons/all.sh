#!/bin/sh
# all.sh gun... : model, bake, paint, export (needs PY = a python with bpy, numpy, scipy, pillow)
cd "$(dirname "$0")"
for g in "$@"; do $PY build.py $g model && $PY build.py $g bake && $PY paint.py $g && $PY export.py $g; done
