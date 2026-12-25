const {chromium}=require('/opt/node22/lib/node_modules/playwright');const [,,key,out]=process.argv;
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:1600,height:900}});p.on('console',m=>m.type()=='error'&&console.log(m.text()));p.on('pageerror',e=>console.log(e.message));
await p.goto('http://localhost:5269/');await p.waitForFunction(()=>window.R);
const V={left:[[-2.2,.25,-.18],[0,0,-.18],30],rear:[[-.28,.3,.32],[0,.03,-.16],42],right:[[.4,.2,.12],[0,.04,-.1],42],front:[[-.35,.2,-.75],[0,.04,-.42],40]};
for(const v in V){await p.evaluate(([k,a])=>show(k,...a),[key,V[v]]);await p.screenshot({path:`${out}/${key}_${v}.png`});}await b.close()})();
