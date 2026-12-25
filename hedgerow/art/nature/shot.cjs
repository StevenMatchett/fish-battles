// Nature views, with per-frame draw calls and triangles.  NODE_PATH=$(npm root -g) node shot.cjs <baseUrl> <outDir> day|night view,view
// The camera is placed directly, so a dead player does not spoil the picture. Views are listed in V.
const { chromium } = require('/opt/node22/lib/node_modules/playwright');
const [,, url, out, when, list] = process.argv;
const V = { yard2:[-34.8,0,-9.6,2.6,0.02], tree2:[-33.5,0,-24,1.1,0.22], hedge2:[-34.2,0,-16.5,-1.2,-0.1], quay:[-12.6,0,-13.5,-0.35,-0.22], street:[-34,0,2.5,-1.57,0], canal:[-13.5,0,12,-0.9,-0.1], square:[-13,0,21,-1,0.02], bridge:[0,0,2,0,-0.05], bridge2:[2,0,-3,0.5,-0.12], mill:[-14,0,-15,0.35,0.05], yard:[-38,0,-14,-2.3,0], low:[-20,-1.2,-20,0.9,0.02], up:[-17,3,-9.5,-1.4,-0.05],
 north:[-6.5,0,-17,0.05,-0.03], hedge:[-34,0,-18.5,-1.57,-0.05], tree:[-38,0,12,0.05,0.15], grass:[-37,0,4,-0.6,-0.45], ivy:[-30,0,-9.5,-1.4,0.1], water:[-11,0,-1.2,-1.2,-0.5], pool:[-15,0,6.5,0.3,-0.45], prone:[-38,-1,-2,0.8,0] };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 960, height: 540 } });
  p.setDefaultTimeout(200000);
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 600)));
  p.on('console', (m) => { if (['error',].includes(m.type()) && !/fonts|ERR_|GPU stall/.test(m.text())) console.log(m.type(), m.text().slice(0, 900)); });
  await p.goto(`${url}/hedgerow/?debug`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game, { timeout: 200000 });
  await p.click(`.mode:nth-child(${when === 'night' ? 3 : 2})`); await p.click('text=Play with bots');
  await p.waitForFunction(() => window.__game.me.alive, { timeout: 200000 });
  await p.addStyleTag({ content: '#hud{opacity:0!important}' });
  await p.evaluate(() => { __game.vm.render = () => {}; const w = __game.world, u = w.update.bind(w), c = __game.camera; w.update = (dt, t, q) => { const v = window.view; if (v) { c.position.set(v[0], v[1] + 1.62, v[2]); c.rotation.set(v[4], v[3], 0); c.fov = 62; c.updateProjectionMatrix(); c.updateMatrixWorld(true); } u(dt, t, c.position); }; });
  for (const v of list.split(',')) {
    await p.evaluate((w) => { window.view = w; }, V[v]); await p.waitForTimeout(1500);
    const info = await p.evaluate(async () => { const r = __game.renderer, w = __game.world; r.info.autoReset = false; let n = 0; const f0 = r.info.render.frame;
      const frame = () => new Promise((q) => { const u = w.update; w.update = (...a) => { w.update = u; r.info.reset(); u(...a); requestAnimationFrame(() => q([r.info.render.calls, r.info.render.triangles])); }; });
      const all = await frame(); const g = w.nature.group; g.visible = false; w.scene.traverse(()=>{}); const none = await frame(); g.visible = true; w.nature.reflections = false; const nomir = await frame(); w.nature.reflections = true;
      return `all ${all} | without nature ${none} | no mirror ${nomir} | grass ${w.nature.grass.near.geometry.instanceCount} ${w.nature.grass.far.geometry.instanceCount}`; });
    await p.screenshot({ path: `${out}/${when}_${v}.png` }); console.log(v, info);
  }
  await b.close();
})().catch((e) => { console.log('FAIL', e.message.slice(0,500)); process.exit(1); });
