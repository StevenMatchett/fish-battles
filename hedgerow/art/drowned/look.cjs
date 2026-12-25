// look.cjs <url> <outdir> <spec,...>  spec = kind:dist:ang:action:height ; clean studio inside the live game at night
// look.cjs: pose any Drowned in the live game and photograph it
const { chromium } = require('playwright');
const [,, url, out, specs, spot='lamp'] = process.argv;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 600)));
  p.on('console', (m) => { if (/error|warn/.test(m.type()) && !/ERR_|fonts|GPU stall/.test(m.text())) console.log('console', m.text().slice(0, 500)); });
  await p.goto(`${url}/hedgerow/?debug`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__game, { timeout: 120000 });
  p.setDefaultTimeout(200000); await p.waitForSelector('.mode:nth-child(3)', { state: 'attached' }); await p.evaluate(() => document.querySelector('.mode:nth-child(3)').click()); await p.waitForTimeout(1500); await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Play with bots/.test(b.textContent)).click());
  await p.waitForFunction(() => window.__game.me.alive, { timeout: 120000 });
  await p.addStyleTag({ content: '#hud{opacity:0!important}' });
  await p.evaluate(async () => { const m = await import('/hedgerow/src/scene/drowned.js').catch(() => import(performance.getEntriesByType('resource').find((r) => /scene\/drowned/.test(r.name)).name)); window.mk = m.makeDrownedRig; window.mv = 1; });
  const res = await p.evaluate(async ([specs, spot]) => {
    const g = __game, S = [1, 0.9, 1.3], NAMES = ['wader', 'eel', 'barge'], SP = [1.7, 4.9, 1.35], shots = [], T = g.people.scene;
    window.requestAnimationFrame = () => 0; await new Promise((k) => setTimeout(k, 300)); const cam = g.camera; let base = spot === 'lamp' ? [-13, 0, 14] : [0, 0, -20]; if (/,/.test(spot)) base = spot.split(',').map(Number);
    const r = g.renderer; window.stopGame = true;
    
    
    g.vm && g.vm.root && (g.vm.root.visible = false);
    for (const q of g.people.drowned.values()) q.root.visible = false; for (const q of g.people.soldiers.values()) q.root.visible = false;
    for (const sp of specs.split(',')) {
      const [kinds, dist, ang, act, h] = sp.split(':'); const rigs = [], n = kinds.length;
      for (let i = 0; i < n; i++) {
        const kd = +kinds[i], q = mk(kd), sc = S[kd]; q.root.scale.setScalar(sc); T.add(q.root); const ox = (i - (n - 1) / 2) * 1.6; let z = base[2] - (act === 'idle' ? 0 : SP[kd] * 2), y = 0, hp = 100;
        const N = 80 + i * 7; const dead = act.startsWith('dead') ? +act.slice(4) : -1;
        if (act === 'wade') y = -1;
        for (let f = 0; f < N; f++) { const dt = 0.025; if (act !== 'idle') z += SP[kd] * dt; if (act.startsWith('swing') && f === N - 1 - Math.round(+act.slice(5))) q.swing = 1; if (act === 'hit' && f === N - 3) hp = 40; q.pose({ x: base[0] + ox, y, z, yaw: Math.PI, hp }, dt); }
        q.root.updateMatrixWorld(true);
        if (dead > 0) { q.die(); for (let f = 0; f < dead / 0.025; f++) q.fall(0.025); }
        rigs.push(q);
      }
      const a = +ang * Math.PI / 180, d = +dist, H = h ? +h : 1.55; let Z = 0; rigs.forEach((q) => { Z += q.root.position.z / rigs.length; });
      cam.position.set(base[0] + Math.sin(a) * d, H, Z + Math.cos(a) * d); cam.lookAt(base[0], h ? +h * 0.98 : (act.startsWith('dead') ? 0.4 : d < 2 ? 1.6 * S[+kinds[0]] : 1.0), Z); cam.fov = d > 8 ? 60 : 50; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      await new Promise((k) => setTimeout(k, 400));
      const fw = cam.getWorldDirection(cam.position.clone()); r.info.autoReset = false; for (let q = 0; q < 4; q++) { r.info.reset(); g.world.update(0.3, 5 + q * 0.3, cam.position, fw); g.post.render({ ...g.world.frameInfo(), dt: 0.3, time: 5 + q * 0.3, vm: null, ads: 0 }); } shots.push([sp, r.domElement.toDataURL('image/png'), r.info.render.calls, r.info.render.triangles]);
      rigs.forEach((q) => T.remove(q.root));
    }
    return shots;
  }, [specs, spot]);
  const fs = require('fs'); for (const [n, u, c, t] of res) { fs.writeFileSync(`${out}/g_${n.replace(/:/g, '_')}.png`, Buffer.from(u.split(',')[1], 'base64')); console.log(n, c, t); }
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
