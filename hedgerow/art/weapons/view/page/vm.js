import * as THREE from 'three';
import { ready } from '/wt/client/src/scene/assets.js';
const m = await import('/wt/client/src/scene/viewmodel.js'); await ready();
const r=new THREE.WebGLRenderer({canvas:document.getElementById('c'),antialias:true,preserveDrawingBuffer:true});r.setSize(1280,720);r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=.92;r.autoClear=false;r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFShadowMap;
const vm=window.vm=new m.ViewModel();const bg=new THREE.Scene();
window.shot=(key,o={},T=2,opt={})=>{bg.background=new THREE.Color(opt.night?0x141a26:0x8f9a94);vm.setNight(!!opt.night);if(opt.sleeve)vm.setSleeve(opt.sleeve);vm.select(key);vm.low=vm.lowWas=vm.toss=vm.melee=0;vm.cycle=-1;const base={ads:0,sprint:false,moving:false,dx:0,dy:0,reload:0,lean:0,hidden:false};
 for(let i=0;i<T*60;i++)vm.update(1/60,{...base,...o});if(opt.fire){vm.fire(1);for(let i=0;i<opt.fire;i++)vm.update(1/60,{...base,...o});}
 for(const f of ['toss','melee'])if(opt[f]){vm[f]=1;for(let i=0;i<opt[f];i++)vm.update(1/60,{...base,...o});vm[f+'Shown']=vm[f];}
 vm.camera.position.set(...(opt.cam||[0,0,0]));if(opt.at)vm.camera.lookAt(...opt.at);else vm.camera.rotation.set(0,0,0);vm.camera.fov=opt.fov||58;vm.camera.updateProjectionMatrix();
 r.clear();r.render(bg,vm.camera);vm.render(r,16/9);};
window.R=1;
