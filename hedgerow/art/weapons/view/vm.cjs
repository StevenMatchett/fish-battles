const {chromium}=require('/opt/node22/lib/node_modules/playwright');const [,,out,...specs]=process.argv;
(async()=>{const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const p=await b.newPage({viewport:{width:1280,height:720}});p.on('console',m=>['error','warning'].includes(m.type())&&!/GPU stall|GL Driver/.test(m.text())&&console.log(m.text().slice(0,400)));p.on('pageerror',e=>console.log(e.stack.slice(0,400)));
await p.goto('http://localhost:5269/vm.html');await p.waitForFunction(()=>window.R,{timeout:60000});
for(const s of specs){const [n,...a]=JSON.parse(s);await p.evaluate(a=>shot(...a),a);await p.screenshot({path:out+'/vm_'+n+'.png'});}await b.close()})();
