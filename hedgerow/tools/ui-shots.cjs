// Screenshots of every menu and HUD state, driven through the real client (dev server only).
//   node hedgerow/tools/ui-shots.cjs <baseUrl> <outDir> [WxH] [shot,shot...]
const { chromium } = require('playwright');
const [,, url, out, size = '1280x720', list] = process.argv;
const [width, height] = size.split('x').map(Number), want = list && list.split(','), yes = (n) => !want || want.includes(n);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const open = async () => {
    const p = await b.newPage({ viewport: { width, height } });
    p.on('pageerror', (e) => console.log('PAGE ERROR', e.stack.slice(0, 500)));
    p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)); });
    return p;
  };
  const boot = async (p) => {
    await p.goto(`${url}/hedgerow/?debug`, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__game, null, { timeout: 120000 });
    await p.evaluate(async () => {
      // vite stamps edited modules with ?t=: import the copy the page is already running
      window.own = (f) => import(performance.getEntriesByType('resource').map((r) => r.name).filter((n) => n.includes(`/hedgerow/src/${f}`)).pop());
      const [{ state }, { Hud }] = await Promise.all([own('state.js'), own('ui/hud.js')]);
      const f = Hud.prototype.frame; // rewrite what the server says just before it is drawn
      Hud.prototype.frame = function (v) { window.theHud = this; if (state.me && window.patch) window.patch(state.me, state.snap, v); f.call(this, v); };
      const pr = Hud.prototype.prompts; Hud.prototype.prompts = function (t, k) { pr.call(this, window.ask ?? '', window.askP ?? k); };
    });
  };
  const shot = async (p, n, wait = 900) => {
    await p.waitForTimeout(wait);
    const bad = await p.evaluate(() => [...document.querySelectorAll('#screens:not(.hidden) *, #hud:not(.hidden) *')].filter((e) => {
      if (e.closest('svg') || e.closest('.names,.scope,.dirs,.cross,.marker') || !e.getClientRects().length) return false;
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      return r.right > innerWidth + 2 || r.left < -2 || (e.scrollWidth > e.clientWidth + 2 && s.overflowX === 'visible' && s.display !== 'inline' && e.clientWidth);
    }).map((e) => `${e.tagName}.${e.className}`).slice(0, 6));
    if (bad.length) console.log(n, 'overflow:', bad.join(' '));
    await p.screenshot({ path: `${out}/${n}.png` });
  };
  const hudP = async (mode) => {
    const p = await open(); await boot(p);
    await p.click(`.mode:nth-child(${{ dm: 1, tdm: 2, night: 3 }[mode]})`);
    await p.click('text=Play with bots');
    await p.waitForFunction(() => window.__game.me.alive && window.theHud, null, { timeout: 120000 });
    await p.evaluate(() => { window.at = [-13, 0, 21, -1.0, 0.02]; setInterval(() => { const v = window.at, g = window.__game; Object.assign(g.me.body, { x: v[0], y: v[1], z: v[2], yaw: v[3], pitch: v[4], vx: 0, vy: 0, vz: 0 }); }, 8); });
    return p;
  };

  if (yes('join') || yes('loading') || yes('lobby')) {
    const p = await open();
    if (yes('loading')) {
      await p.route(/main\.js/, () => {}); await p.goto(`${url}/hedgerow/`, { waitUntil: 'commit' }); await p.waitForSelector('.loading');
      await p.evaluate(() => { document.querySelector('.loading').style.setProperty('--done', 0.62); document.querySelector('.loading-note').textContent = 'Unpacking 31 of 50'; });
      await shot(p, 'loading'); await p.unroute(/main\.js/);
    }
    await boot(p);
    if (yes('join')) { await p.click('.mode:nth-child(2)'); await shot(p, 'join', 1500); await p.click('.mode:nth-child(3)'); await shot(p, 'join_night', 1200); }
    if (yes('lobby')) {
      await p.click('text=Create a room'); await p.waitForSelector('.lobby'); await p.click('text=Fill with bots');
      for (const [i, m] of ['dm', 'tdm', 'night'].entries()) { await p.click(`.mode:nth-child(${i + 1})`); await shot(p, `lobby_${m}`); }
    }
    await p.close();
  }
  if (yes('day')) {
    const p = await hudP('tdm');
    await shot(p, 'hud_day', 4200);
    await p.evaluate(() => {
      theHud.kill({ s: 1, v: 5, h: 'heron', head: true }); theHud.kill({ s: __game.state.you, v: 6, h: 'warden' }); theHud.kill({ s: 3, v: 2, h: 'grenade' }); theHud.kill({ s: 4, v: 1, h: 'melee' });
      window.patch = (m, s, v) => { m.hp = 34; v.ammo = 2; v.stance = 1; s.sc = [31, 44]; s.left = 21; };
      const later = window.setTimeout; window.setTimeout = (f, t) => later(f, t * 20); theHud.damage(1.9); theHud.damage(-0.5); window.setTimeout = later; theHud.hit(true, true); theHud.say('', 'You got Marzipan with a headshot');
    });
    // hold the short animations a moment in, or a slow screenshot misses them
    const hold = await p.addStyleTag({ content: '.marker,.confirm,.dirs i{animation-play-state:paused!important;animation-delay:-.12s!important}.confirm{animation-delay:-.6s!important}' });
    await shot(p, 'hud_hurt', 700);
    await hold.evaluate((e) => e.remove());
    await p.evaluate(() => { window.patch = (m, s, v) => { v.key = 'heron'; v.ads = 1; v.ammo = 4; v.spreadPx = 0; }; __game.vm.root && (__game.vm.root.visible = false); });
    await shot(p, 'hud_scope', 800);
    await p.evaluate(() => { window.patch = (m, s, v) => { v.alive = false; m.al = false; m.hp = 0; m.rs = 2.6; m.nc = 2; theHud.killedBy = 'Marzipan got you with the Heron'; }; });
    await shot(p, 'hud_dead', 1200);
    await p.evaluate(() => { window.patch = null; });
    await p.keyboard.down('Tab'); await shot(p, 'hud_scores', 500); await p.keyboard.up('Tab');
    await p.evaluate(() => document.exitPointerLock()); await p.waitForTimeout(1200);
    if (!(await p.$('.pause'))) await p.keyboard.press('Escape');
    await p.waitForSelector('.pause');
    await shot(p, 'pause', 900);
    await p.evaluate(async () => { const { state } = await own('state.js'), { Menus } = await own('ui/menu.js');
      const list = [...state.players.values()].map((q, i) => ({ slot: q.slot, name: q.name, team: q.team, kills: 21 - i * 2, deaths: 6 + i, assists: i % 4, score: 100, revives: 2 }));
      document.getElementById('hud').classList.add('hidden'); window.mm = new Menus(document.getElementById('screens'), {}); mm.over({ mode: 'tdm', winner: list[0].team, scores: [50, 41], time: 400, players: list, wave: 0 }); });
    await shot(p, 'results', 1000);
    await p.close();
  }
  if (yes('night')) {
    const p = await hudP('night');
    await shot(p, 'hud_wave', 600);
    await p.evaluate(() => { window.at = [18, 0, -3.2, 2.2, -0.05]; window.patch = (m, s) => { m.sc = 1450; m.ar = 60; m.fg = 1; s.n = [6, 0, 14, 0, 0]; }; });
    await shot(p, 'hud_night', 3500);
    await p.evaluate(() => { window.ask = 'F  🔨 Forge: +50% weapon damage  ·  ⚙ 2000'; });
    await shot(p, 'hud_shop', 500);
    await p.evaluate(() => { window.ask = 'F  🔫 Knocker shotgun  ·  ⚙ 700'; }); await shot(p, 'hud_shop2', 500);
    await p.evaluate(() => { window.ask = 'Hold F to revive Crumpet'; window.askP = 0.55; });
    await shot(p, 'hud_revive', 500);
    await p.evaluate(() => { window.ask = ''; window.patch = (m, s, v) => { v.alive = false; m.al = true; m.dn = true; m.hp = 1; for (const q of s.p) if (q[0] === __game.state.you) q[14] = 22; s.n = [6, 0, 14, 5, 0]; }; });
    await shot(p, 'hud_down', 1100);
    await p.close();
  }
  await b.close();
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
