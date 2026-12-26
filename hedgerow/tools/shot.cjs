// Screenshots of the running client from fixed viewpoints.
//   node hedgerow/tools/shot.cjs <baseUrl> <outDir> [day|night] [view,view...]
// Views: x,y,z,yaw,pitch presets below; "hip" / "ads" show the viewmodel. Hides the HUD.
const { chromium } = require('playwright');
const [,, url, out, when = 'day', list] = process.argv;
const VIEWS = {
  street: [-30, 0, 1.2, -1.57, 0], canal: [-14.4, 0, 13, -0.75, -0.08], market: [-6, 0, 3.4, -1.0, 0.02], chapel: [-2.5, 0, -13.2, -0.75, 0.12], island: [-15, 0, 3.4, -1.45, 0],
  bridge: [2, 0, -6, 0, -0.03], mill: [-14.8, 0, -13, 0.25, 0.08], inside: [-18, 0, -3.4, 0.9, 0], upstairs: [-18, 3, -5, -1.3, -0.1], barn: [-18, 0, 24.6, 1.0, 0], boats: [-7, 0, 16.4, 3.14, 0], yard: [-34, 0, -9, -2.3, 0], court: [3, 0, 18, 2.6, 0], wall: [-16.1, 0, -8, 1.57, 0]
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
  for (const v of (list || Object.keys(VIEWS).join()).split(',')) {
    const ads = v === 'ads';
    await p.evaluate(([w, a]) => { window.view = w; __game.mouse.aim = a; }, [VIEWS[v] || VIEWS.street, ads]);
    await p.waitForTimeout(ads ? 2500 : 1300);
    await p.screenshot({ path: `${out}/${when}_${v}.png` });
  }
  // exactly one frame: from one animation frame to the next. "was" is the old reading, which waited two.
  console.log(JSON.stringify(await p.evaluate(() => new Promise((done) => {
    const r = __game.renderer, read = () => ({ calls: r.info.render.calls, tris: r.info.render.triangles });
    r.info.autoReset = false;
    requestAnimationFrame(() => { r.info.reset(); requestAnimationFrame(() => { const one = read(); requestAnimationFrame(() => done({ ...one, textures: r.info.memory.textures, was: read() })); }); });
  }))));
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
