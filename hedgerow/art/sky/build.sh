#!/usr/bin/env bash
# Rebuilds the sky textures and the light grid. Needs gcc (OpenMP), node, and python3 with numpy + pillow.
# Re-run the grids whenever shared/map_town.js or map_weir.js changes (a few minutes on 4 cores).   build.sh [workdir]
set -euo pipefail
cd "$(dirname "$0")"
W=${1:-$(mktemp -d)}; PY=${PYTHON:-python3}
gcc -O3 -march=native -ffast-math -fopenmp clouds.c -o "$W/clouds" -lm
gcc -O3 -march=native -ffast-math -fopenmp bake_volume.c -o "$W/bake" -lm
node export_boxes.mjs "$W/boxes.txt"
read -r SX SY SZ < <(sed -n 2p "$W/boxes.txt"); read -r MX MY MZ < <(sed -n 3p "$W/boxes.txt")
"$W/clouds" "$W/day.raw" 4096 "$SX" "$SY" "$SZ" 0.5 0.3
"$W/clouds" "$W/night.raw" 2048 "$MX" "$MY" "$MZ" 0.46 0.62
"$W/bake" "$W/boxes.txt" "$W/vol.bin"
"$PY" pack.py "$W" ../../client/public/tex
node export_boxes.mjs "$W/weir.txt" weir
"$W/bake" "$W/weir.txt" "$W/weir.bin"
gzip -9nc "$W/weir.bin" > ../../client/public/tex/sky_volume_weir.bin
