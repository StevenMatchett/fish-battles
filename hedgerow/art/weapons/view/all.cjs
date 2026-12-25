// Screenshots of the running client from fixed viewpoints.
//   node hedgerow/tools/shot.cjs <baseUrl> <outDir> [day|night] [view,view...]
// Views: x,y,z,yaw,pitch presets below; "hip" / "ads" show the viewmodel. Hides the HUD.
const { chromium } = require('playwright');
const [,, url, out, when = 'day', list] = process.argv;
const VIEWS = {
  street: [-34, 0, 2.5, -1.57, 0], canal: [-13.5, 0, 12, -0.9, -0.1], square: [-13, 0, 21, -1.0, 0.02], chapel: [0, 0, -7, -0.6, 0.12],
  bridge: [0, 0, 2, 0, -0.05], mill: [-14, 0, -15, 0.35, 0.05], inside: [-18, 0, -3, 0.9, 0], upstairs: [-19, 3, -4, -1.2, -0.05], barn: [-18, 0, 24, 1.2, 0], yard: [-38, 0, -14, -2.3, 0], wall: [-15.1, 0, -8.5, 1.57, 0], ground: [-13.5, 0, 0, -2.4, -0.9],
};
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 500)));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|fonts/.test(m.text())) console.log('console', m.text().slice(0, 300)); });
  await p.goto(`${url}/hedgerow/?debug`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game, { timeout: 120000 });
  p.setDefaultTimeout(120000);
  await p.click(`.mode:nth-child(${when === 'night' ? 3 : 2})`);
  await p.click('text=Play with bots');
  await p.waitForFunction(() => window.__game.me.alive, { timeout: 120000 });
  await p.addStyleTag({ content: '#hud{opacity:0!important}' });
  await p.evaluate(() => { window.iv = setInterval(() => { const v = window.view; if (v) { const b = __game.me.body; Object.assign(b, { x: v[0], y: v[1], z: v[2], yaw: v[3], pitch: v[4], vx: 0, vy: 0, vz: 0 }); __game.me.camY = v[1]; } }, 4); });
  const pick = await p.evaluate(() => { const v = __game.vm, f = v.select.bind(v); v.select = () => f(window.gunKey || 'warden'); return 1; });
  for (const g of (list || 'warden,wasp,anvil,knocker,heron,pip').split(',')) for (const a of [false, true]) {
    if (g === 'heron' && a) continue;
    await p.evaluate(([w, a, g]) => { window.view = w; window.gunKey = g; __game.mouse.aim = a; }, [VIEWS.street, a, g]);
    await p.waitForTimeout(a ? 2600 : 1800);
    await p.screenshot({ path: out + '/' + when + '_' + g + (a ? '_ads' : '') + '.png' });
  }
  console.log(JSON.stringify(await p.evaluate(() => { const r = __game.renderer; r.info.autoReset = false; r.info.reset(); return new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(() => q({ calls: r.info.render.calls, tris: r.info.render.triangles, textures: r.info.memory.textures })))); })));
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
