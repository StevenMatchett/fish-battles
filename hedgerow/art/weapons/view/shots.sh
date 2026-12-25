# shots.sh gun : hip, ads, right-hand close-up, left-hand close-up
k=$1; S=/tmp/claude-0/s/079128125177/scratchpad/a6
node $S/vm.cjs $S "[\"hip\",\"$k\"]" "[\"ads\",\"$k\",{\"ads\":1}]" "[\"top\",\"$k\",{},2,{\"cam\":[-0.25,0.12,0.02],\"at\":[0.1,-0.17,-0.32],\"fov\":45}]" "[\"rh\",\"$k\",{},2,{\"cam\":[0.42,0.0,-0.5],\"at\":[0.12,-0.17,-0.3],\"fov\":45}]"
$S/../venv/bin/python -c "
from PIL import Image
im=Image.new('RGB',(2560,1440)); [im.paste(Image.open('$S/vm_%s.png'%n),(i%2*1280,i//2*720)) for i,n in enumerate(['hip','ads','top','rh'])]; im.save('$S/four.png')"
