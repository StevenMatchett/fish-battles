S=/tmp/claude-0/s/079128125177/scratchpad/a6; k=$1; a=(); n=""
for t in 0.08 0.17 0.24 0.40 0.50 0.60 0.74 0.80 0.86; do r=$(python3 -c "print(1-$t)"); a+=("[\"r$t\",\"$k\",{\"reload\":$r},0.8]"); n="$n r$t"; done
timeout 200 node $S/vm.cjs $S "${a[@]}"
$S/../venv/bin/python -c "
from PIL import Image
im=Image.new('RGB',(2400,1350))
for i,n in enumerate('$n'.split()): im.paste(Image.open('$S/vm_%s.png'%n).resize((800,450)),(i%3*800,i//3*450))
im.save('$S/reload.png')"
