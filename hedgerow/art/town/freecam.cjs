// free camera through the real post chain: node hedgerow/art/town/freecam.cjs <url> <out> day|night name:x,y,z,yaw,pitch[,fov] ...
const { chromium } = require('playwright');
const [,, url, out, when, ...views] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 500)));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|fonts/.test(m.text())) console.log('console', m.text().slice(0, 400)); });
  await p.goto(`${url}/hedgerow/?debug`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game, null, { timeout: 120000 });
  await p.addStyleTag({ content: 'body > *:not(canvas){opacity:0!important}' });
  await p.evaluate((night) => {
    const { world, camera, post } = __game;
    if (world.night !== night) world.setNight(night);
    const upd = world.update.bind(world);
    world.update = (dt, t, c) => { if (window.view) { const a = window.view; camera.position.set(a[0], a[1], a[2]); camera.rotation.set(a[4], a[3], 0); camera.fov = a[5] || 70; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); } if (world.night !== night) world.setNight(night); window.frames_ = (window.frames_ || 0) + 1; return upd(dt, t, camera.position); };
  }, when === 'night');
  for (const v of views) {
    const [n, c] = v.split(':');
    await p.evaluate((a) => { window.view = a; window.frames_ = 0; }, c.split(',').map(Number));
    await p.waitForFunction(() => window.frames_ > 5, null, { timeout: 120000 });
    await p.screenshot({ path: `${out}/${n}.png` });
  }
  console.log(JSON.stringify(await p.evaluate(() => { const r = __game.renderer; r.info.autoReset = false; r.info.reset(); return new Promise((q) => requestAnimationFrame(() => requestAnimationFrame(() => q({ calls: r.info.render.calls, tris: r.info.render.triangles })))); })));
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
