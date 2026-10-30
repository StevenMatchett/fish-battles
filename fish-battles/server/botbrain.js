// Buddy bot AI. Runs ~5 Hz per bot (staggered) and drives the exact same message paths
// as a human client (input / ability / vote / emote via room.handle) — no cheating, it
// just reads the world state the way a client reads snapshots.
import { CLASS, CLASSES, TANK, CASTLE, BOT_TUNING, EMOTES, WATER, REVIVE, AI, EGGS } from '../shared/constants.js';
import { rand, random, clamp } from './util.js';
import { grimeRadius } from './game.js';

const HALF_W = TANK.W / 2;
const H = TANK.H;
const EMOTE_BLUB = 0;
const EMOTE_SOS = Math.max(0, EMOTES.indexOf('🆘'));
const EMOTE_THUMBS = Math.max(0, EMOTES.indexOf('👍'));

// Baseline desirability of each shop item for bots (see _scoreItem).
const ITEM_PREF = {
  bubbler: 9, skull: 8, heater: 7.5, helmet: 7, coral: 6.5, seaweed: 6, pineapple: 5.5,
  chest: 4, feeder: 4.5, snails: 4, filter: 4,
};

const hyp = Math.hypot;

export class BotBrain {
  constructor(room, p) {
    this.room = room;
    this.p = p;
    this.reset();
  }

  reset() {
    this.needAir = false;
    this.retreat = false;
    this.voteSerial = -1;
    this.voteAt = 0;
    this.jx = rand(-6, 6);
    this.jy = rand(-2, 4);
    this.emote = null;
    this.lastPhase = '';
  }

  _queueEmote(id, chance) {
    if (random() < chance) this.emote = { id, at: this.room.clockMs + rand(300, 900) };
  }
  onDowned() { this._queueEmote(EMOTE_SOS, 0.75); }
  onRevivedSomeone() { this._queueEmote(EMOTE_THUMBS, 0.6); }

  _send(msg) { this.room.handle(this.p, msg); }

  _move(f, tx, ty, dash = false, game = null) {
    let ax = 0, ay = 0;
    if (f) {
      tx = clamp(tx, -HALF_W + 1.5, HALF_W - 1.5);
      ty = clamp(ty, 1.2, H - 1.2);
      const dx = tx - f.x, dy = ty - f.y;
      const d = hyp(dx, dy);
      if (d > 0.5) { const m = Math.min(1, d / 3); ax = (dx / d) * m; ay = (dy / d) * m; }
      // Don't stack exactly on top of teammates.
      if (game) {
        for (const o of game.fish) {
          if (o === f || o.downed) continue;
          const ox = f.x - o.x, oy = f.y - o.y;
          const od = hyp(ox, oy);
          if (od > 0.01 && od < 2.5) { ax += (ox / od) * 0.35; ay += (oy / od) * 0.35; }
        }
      }
      const m = hyp(ax, ay);
      if (m > 1) { ax /= m; ay /= m; }
    }
    this._send({ t: 'input', ax: Math.round(ax * 100) / 100, ay: Math.round(ay * 100) / 100, dash });
  }

  think(game) {
    const room = this.room;
    if (this.emote && room.clockMs >= this.emote.at) {
      this._send({ t: 'emote', id: this.emote.id });
      this.emote = null;
    }
    if (game.phase !== this.lastPhase) {
      if (game.phase === 'intermission' && this.lastPhase === 'wave') this._queueEmote(EMOTE_BLUB, BOT_TUNING.emoteChance * 0.5);
      this.lastPhase = game.phase;
    }
    if (game.phase === 'intermission') this._vote(game);

    const f = game.fishBySlot[this.p.slot];
    if (!f) return;
    if (f.downed || f.scooped) { this._move(null, 0, 0); return; }
    if (f.caught) {
      // wiggle like crazy to help break the net
      const a = rand(0, Math.PI * 2);
      this._send({ t: 'input', ax: Math.round(Math.cos(a) * 100) / 100, ay: Math.round(Math.sin(a) * 100) / 100, dash: false });
      return;
    }
    if (game.phase === 'wave') this._fight(game, f);
    else this._calm(game, f);
  }

  // ------------------------------------------------------------- calm (countdown / intermission)
  _calm(game, f) {
    const g = this._bestGrime(game, f, Infinity);
    if (g && game.phase === 'intermission') {
      if (f.cls === CLASS.PLECO && f.abCd <= 0) {
        const near = this._grimeNear(game, f.x, f.y, CLASSES[CLASS.PLECO].ability.radius);
        if (near >= 120) this._send({ t: 'ability', x: f.x, y: f.y });
      }
      this._move(f, g.x, g.y, false, game);
      return;
    }
    this._move(f, CASTLE.x + this.jx * 2, CASTLE.spawnY + this.jy, false, game);
  }

  // ------------------------------------------------------------- wave
  _fight(game, f) {
    const def = CLASSES[f.cls];
    const hpFrac = f.hp / f.maxHp;
    const enemies = game.enemies;
    let ne = null, nd = Infinity;
    for (const e of enemies) {
      if (e.dead || !e.entered) continue;
      const d = hyp(e.x - f.x, e.y - f.y) - e.r;
      if (d < nd) { nd = d; ne = e; }
    }
    // Team centre (active fish incl. me).
    let cx = 0, cy = 0, cn = 0;
    for (const o of game.fish) if (!o.downed && o.p.connected) { cx += o.x; cy += o.y; cn++; }
    cx = cn ? cx / cn : CASTLE.x; cy = cn ? cy / cn : CASTLE.spawnY;

    if (f.o2 < BOT_TUNING.lowO2) this.needAir = true;
    else if (f.o2 > BOT_TUNING.o2Resume) this.needAir = false;
    if (hpFrac < BOT_TUNING.lowHpFrac) this.retreat = true;
    else if (hpFrac > BOT_TUNING.hpResumeFrac) this.retreat = false;

    this._ability(game, f, hpFrac);

    // 0) dodge telegraphed boss moves (EN_CHARGING is visible to every client)
    for (const e of enemies) {
      if (e.dead || !e.def.boss || e.sp === 'idle') continue;
      const dx = f.x - e.x, dy = f.y - e.y;
      const d = hyp(dx, dy) || 1;
      if (e.def.chargeEvery) {
        // get out of the line the shark is facing
        const fx = e.left ? -1 : 1;
        if (d < 50 && dx * fx > -e.r && Math.abs(dy) < e.r + 5) {
          const side = dy >= 0 ? 1 : -1;
          const ty = f.y + side * 9 > H - 2 || f.y + side * 9 < 2 ? f.y - side * 9 : f.y + side * 9;
          this._move(f, f.x, ty, f.dashCd <= 0 && f.o2 > 15, game);
          return;
        }
      } else if (d < e.def.slamRadius + AI.octoSlamReach + e.r + 3) {
        this._move(f, f.x + (dx / d) * 10, f.y + (dy / d) * 10, d < e.def.slamRadius && f.dashCd <= 0 && f.o2 > 15, game);
        return;
      }
    }

    // 0b) sidestep hostile projectiles about to hit me
    for (const pr of game.projectiles) {
      if (pr.friendly) continue;
      const rx = f.x - pr.x, ry = f.y - pr.y;
      const along = (rx * pr.vx + ry * pr.vy) / pr.sp; // distance ahead of the shot
      if (along < 0 || along > 7) continue;
      const side = (rx * pr.vy - ry * pr.vx) / pr.sp; // signed miss distance
      if (Math.abs(side) > pr.r + f.r + 0.8) continue;
      const s = side >= 0 ? 1 : -1;
      const px = (pr.vy / pr.sp) * s, py = (-pr.vx / pr.sp) * s;
      this._move(f, f.x + px * 6, f.y + py * 6, false, game);
      return;
    }

    // 0c) free a netted teammate: the clock is ticking
    let net = null, netD = Infinity;
    for (const e of enemies) {
      if (e.dead || !e.carrying || e.carrying === f) continue;
      const d = hyp(e.x - f.x, e.y - f.y);
      if (d < netD) { netD = d; net = e; }
    }
    if (net && netD < 70 && hpFrac > 0.25) {
      const a = def.attack;
      const stand = a.ranged ? Math.min(a.range * 0.6, 7) : 0;
      const dx = net.x - f.x, dy = net.y - f.y;
      const d = hyp(dx, dy) || 1;
      this._move(f, net.x - (dx / d) * stand, net.y - (dy / d) * stand, d > 15 && f.dashCd <= 0 && f.o2 > 20, game);
      return;
    }

    // 1) revive downed teammates (high priority when safe-ish)
    let dn = null, dd = Infinity;
    for (const o of game.fish) {
      if (o === f || !o.downed || !o.p.connected) continue;
      const d = hyp(o.x - f.x, o.y - f.y);
      if (d < dd) { dd = d; dn = o; }
    }
    let rescue = null; // enemy to clear off a downed teammate first
    if (dn && dd < 85 && f.o2 > 12) {
      let danger = 0, closest = null, cdist = Infinity;
      for (const e of enemies) {
        if (e.dead || !e.entered) continue;
        const d = hyp(e.x - dn.x, e.y - dn.y) - e.r;
        if (d < 9) danger += e.def.boss ? 3 : 1;
        if (d < 12 && d < cdist) { cdist = d; closest = e; }
      }
      const tough = f.cls === CLASS.PUFFER || hpFrac > 0.8;
      if (danger === 0 || (danger <= 1 && hpFrac > 0.45) || (danger <= 3 && tough) || (dd < REVIVE.radius && danger <= 2)) {
        this._move(f, dn.x, dn.y + 0.5, dd > 22 && f.dashCd <= 0, game);
        return;
      }
      if (hpFrac > 0.4) rescue = closest;
    }

    // 2) oxygen
    if (this.needAir) {
      const bub = game.items.find((i) => i.key === 'bubbler');
      const sx = f.x + clamp(cx - f.x, -8, 8) * 0.3;
      let tx = sx, ty = H - 1;
      if (bub) {
        const r = game._itemLvl('bubbler').radius;
        if (hyp(bub.x - f.x, f.y) < (H - f.y) + 6) { tx = bub.x; ty = Math.min(r * 0.5, 5); }
      }
      this._move(f, tx, ty, ne && nd < 3 && f.o2 > 15 && f.dashCd <= 0, game);
      return;
    }

    // 3) low HP: go heal if something can heal us (seaweed / bubbler / a pleco with its
    //    ability ready / food); otherwise only back off when swarmed.
    if (this.retreat) {
      const heal = this._healSpot(game, f);
      let close = 0;
      for (const e of enemies) if (!e.dead && hyp(e.x - f.x, e.y - f.y) - e.r < 5) close++;
      if (heal) {
        const hd = hyp(heal.x - f.x, heal.y - f.y);
        if (hd > 2) {
          let tx = heal.x, ty = heal.y;
          if (ne && nd < 6) { const am = hyp(f.x - ne.x, f.y - ne.y) || 1; tx += ((f.x - ne.x) / am) * 6; ty += ((f.y - ne.y) / am) * 6; }
          this._move(f, tx, ty, ne && nd < 3 && f.dashCd <= 0 && f.o2 > 25, game);
          return;
        }
      } else if (close >= 2 && ne) {
        const am = hyp(f.x - ne.x, f.y - ne.y) || 1;
        this._move(f, f.x + ((f.x - ne.x) / am) * 8 + (cx - f.x) * 0.2, f.y + ((f.y - ne.y) / am) * 8, nd < 2.5 && f.dashCd <= 0 && f.o2 > 25, game);
        return;
      }
    }

    // 4) plecos clean whenever it's safe around them; everyone helps when the water is
    //    getting dirty and nothing is right on top of them.
    const dirty = game.waterQuality < BOT_TUNING.dirtyWq || game.totalGrime() > BOT_TUNING.dirtyGrime;
    const leash = cn > 1 ? BOT_TUNING.cleanLeash : Infinity;
    if (!rescue && f.cls === CLASS.PLECO && (!ne || nd > 9)) {
      const g = this._bestGrime(game, f, 10, 40, cx, cy, leash);
      if (g) { this._move(f, g.x, g.y, false, game); return; }
    } else if (!rescue && dirty && (!ne || nd > 9)) {
      const g = this._bestGrime(game, f, 10, 22, cx, cy, leash);
      if (g) { this._move(f, g.x, g.y, false, game); return; }
    }

    // 5) fight the nearest threat near the team / castle
    let tgt = rescue, ts = rescue ? -Infinity : Infinity;
    for (const e of enemies) {
      if (e.dead || !e.entered) continue;
      const dMe = hyp(e.x - f.x, e.y - f.y);
      const dTeam = hyp(e.x - cx, e.y - cy);
      const raider = e.target && e.target.isEgg;
      if (dTeam > BOT_TUNING.engageRadius && dMe > 22 && !raider) continue;
      let s = dMe + 0.35 * hyp(e.x - CASTLE.x, e.y - CASTLE.spawnY);
      if (raider) s -= 18 + Math.max(0, 25 - hyp(e.x - e.target.x, e.y - e.target.y));
      if (e.def.grimeEvery) s -= 10; // polluters first
      if (e.def.boss) s -= 4;
      if (e.target && e.target !== f && e.target.hp < e.target.maxHp * 0.4) s -= 6; // protect hurt allies
      if (s < ts) { ts = s; tgt = e; }
    }
    if (tgt) {
      const dx = tgt.x - f.x, dy = tgt.y - f.y;
      const d = hyp(dx, dy) || 1;
      const ux = dx / d, uy = dy / d;
      const a = def.attack;
      if (a.ranged) {
        const want = a.range * 0.7;
        if (d - tgt.r < 5.5) this._move(f, f.x - ux * 6, f.y - uy * 6 + 1, d - tgt.r < 2.5 && f.dashCd <= 0 && f.o2 > 40, game);
        else if (d - tgt.r > a.range * 0.9) this._move(f, tgt.x - ux * want, tgt.y - uy * want, false, game);
        else this._move(f, f.x - uy * 1.5 * Math.sign(this.jx || 1), f.y + ux * 1.5 * Math.sign(this.jx || 1), false, game);
      } else if (a.aoe) {
        this._move(f, tgt.x - ux * Math.min(3, a.range * 0.6), tgt.y - uy * Math.min(3, a.range * 0.6), false, game);
      } else {
        this._move(f, tgt.x, tgt.y, d > 18 && f.dashCd <= 0 && f.o2 > 50, game);
      }
      return;
    }

    // 6) clean when nothing is nearby
    if (!ne || nd > BOT_TUNING.cleanSafeRadius) {
      const g = this._bestGrime(game, f, BOT_TUNING.cleanSafeRadius);
      if (g) { this._move(f, g.x, g.y, false, game); return; }
    }

    // 7) idle near the team / castle
    const ix = cn > 1 ? (cx + CASTLE.x) / 2 : CASTLE.x;
    const guard = this.p.slot % 3 === 0 && game.eggsAlive() > 0; // some bots babysit the nest
    if (guard) this._move(f, CASTLE.x + this.jx, EGGS.positions[0].y + 5 + Math.abs(this.jy), false, game);
    else this._move(f, ix + this.jx, CASTLE.spawnY + this.jy, false, game);
  }

  /** Nearest thing that heals: seaweed / bubbler aura, a pleco about to scrub, food. */
  _healSpot(game, f) {
    let best = null, bd = 60;
    for (const it of game.items) {
      if (it.key !== 'seaweed' && it.key !== 'bubbler') continue;
      const d = hyp(it.x - f.x, f.y);
      if (d < bd) { bd = d; best = { x: it.x, y: 3 }; }
    }
    for (const o of game.fish) {
      if (o === f || o.downed || o.cls !== CLASS.PLECO || !o.p.connected || o.abCd > 1.5) continue;
      const d = hyp(o.x - f.x, o.y - f.y);
      if (d < bd) { bd = d; best = { x: o.x, y: o.y }; }
    }
    for (const pk of game.pickups) {
      const d = hyp(pk.x - f.x, pk.y - f.y);
      if (d < bd * 0.7) { bd = d / 0.7; best = { x: pk.x, y: pk.y }; }
    }
    return best;
  }

  /**
   * Most attractive grime patch within `maxDist` of me (and `leash` of the team centre
   * cx,cy) with no enemy within `safe` of it.
   */
  _bestGrime(game, f, safe, maxDist = Infinity, cx = 0, cy = 0, leash = Infinity) {
    let best = null, bs = Infinity;
    for (const g of game.grime) {
      const d = hyp(g.x - f.x, g.y - f.y);
      if (d > maxDist) continue;
      if (leash < Infinity && hyp(g.x - cx, g.y - cy) > leash) continue;
      let s = d - g.amount * 0.15;
      if (safe < Infinity) {
        let threat = false;
        for (const e of game.enemies) if (!e.dead && hyp(e.x - g.x, e.y - g.y) < safe) { threat = true; break; }
        if (threat) continue;
      }
      // Several fish on one patch is wasteful: prefer patches nobody else is scrubbing.
      for (const o of game.fish) if (o !== f && o.cleaning && hyp(o.x - g.x, o.y - g.y) < grimeRadius(g.amount) + 1) s += 12;
      if (s < bs) { bs = s; best = g; }
    }
    return best;
  }

  _grimeNear(game, x, y, r) {
    let s = 0;
    for (const g of game.grime) if (hyp(g.x - x, g.y - y) - grimeRadius(g.amount) <= r) s += g.amount;
    return s;
  }

  // ------------------------------------------------------------- abilities
  _ability(game, f, hpFrac) {
    if (f.abCd > 0 || f.stunT > 0 || f.lanceT > 0) return;
    const ab = CLASSES[f.cls].ability;
    if (f.o2 < ab.o2 + 12) return;
    const near = (r, x = f.x, y = f.y) => {
      const out = [];
      for (const e of game.enemies) if (!e.dead && e.entered && hyp(e.x - x, e.y - y) - e.r <= r) out.push(e);
      return out;
    };
    let aim = null;
    switch (f.cls) {
      case CLASS.GOLDFISH: {
        const list = near(ab.range * 0.8);
        if (list.length >= 3 || list.some((e) => e.def.boss) || (list.length && list[0].hp > 90)) {
          list.sort((a, b) => hyp(a.x - f.x, a.y - f.y) - hyp(b.x - f.x, b.y - f.y));
          const k = Math.min(3, list.length);
          let x = 0, y = 0;
          for (let i = 0; i < k; i++) { x += list[i].x; y += list[i].y; }
          aim = { x: x / k, y: y / k };
        }
        break;
      }
      case CLASS.PUFFER: {
        const list = near(ab.radius);
        let allyInTrouble = false;
        for (const o of game.fish) {
          if (o === f || o.downed || hyp(o.x - f.x, o.y - f.y) > ab.radius) continue;
          if (o.hp < o.maxHp * 0.4 && list.length) allyInTrouble = true;
        }
        if (list.length >= 3 || (list.length >= 2 && hpFrac < 0.6) || list.some((e) => e.def.boss) || allyInTrouble) aim = { x: f.x, y: f.y };
        break;
      }
      case CLASS.SWORDFISH: {
        if (this.retreat) break;
        let best = 0, bestAim = null;
        for (const t of near(ab.distance * 0.9)) {
          const dx = t.x - f.x, dy = t.y - f.y;
          const d = hyp(dx, dy) || 1;
          const ex = f.x + (dx / d) * ab.distance, ey = f.y + (dy / d) * ab.distance;
          let n = 0;
          for (const e of game.enemies) {
            if (e.dead || !e.entered) continue;
            const rr = ab.width / 2 + e.r;
            if (segDist2(e.x, e.y, f.x, f.y, ex, ey) <= rr * rr) n += e.def.boss ? 3 : 1;
          }
          if (n > best) { best = n; bestAim = { x: t.x, y: t.y }; }
        }
        if (best >= 2 || (best === 1 && bestAim && hpFrac > 0.5 && random() < 0.3)) aim = bestAim;
        break;
      }
      case CLASS.EEL: {
        const list = near(ab.radius);
        if (list.length >= 3 || list.some((e) => e.def.boss) || (list.length >= 2 && hpFrac < 0.5)) aim = { x: f.x, y: f.y };
        break;
      }
      case CLASS.PLECO: {
        const grime = this._grimeNear(game, f.x, f.y, ab.radius);
        let hurt = 0, critical = false;
        for (const o of game.fish) {
          if (o.downed || !o.p.connected || hyp(o.x - f.x, o.y - f.y) > ab.radius) continue;
          if (o.hp < o.maxHp * 0.6) hurt++;
          if (o !== f && o.hp < o.maxHp * 0.35) critical = true;
        }
        if (grime >= 120 || hurt >= 2 || critical || (game.waterQuality < WATER.lowO2Threshold && grime >= 60)) aim = { x: f.x, y: f.y };
        break;
      }
      default:
        break;
    }
    if (aim) this._send({ t: 'ability', x: Math.round(aim.x * 100) / 100, y: Math.round(aim.y * 100) / 100 });
  }

  // ------------------------------------------------------------- shop voting
  _vote(game) {
    const shop = game.shop;
    if (shop.stage !== 'voting') return;
    if (this.voteSerial !== shop.serial) {
      this.voteSerial = shop.serial;
      this.voteAt = this.room.clockMs + rand(BOT_TUNING.voteDelay[0], BOT_TUNING.voteDelay[1]) * 1000;
    }
    if (this.room.clockMs < this.voteAt) return;
    const choice = this._choose(game);
    if (choice !== undefined && shop.votes.get(this.p.slot) !== choice) this._send({ t: 'vote', option: choice });
  }

  _choose(game) {
    const shop = game.shop;
    const opts = shop.options;
    const saveIdx = opts.length - 1;
    // Follow the humans: the option most humans currently vote for.
    const tally = new Map();
    for (const [slot, opt] of shop.votes) {
      const q = this.room.players[slot];
      if (q && !q.bot && q.connected) tally.set(opt, (tally.get(opt) || 0) + 1);
    }
    let lead = -1, lc = 0;
    for (const [opt, n] of tally) if (n > lc || (n === lc && opt < lead)) { lc = n; lead = opt; }
    if (lead >= 0 && (opts[lead].kind === 'save' || opts[lead].affordable)) return lead;

    let best = saveIdx, bs = 3; // must beat this to be worth buying
    opts.forEach((o, i) => {
      if (o.kind !== 'item' || !o.affordable) return;
      const s = this._scoreItem(game, o);
      if (s > bs) { bs = s; best = i; }
    });
    return best;
  }

  _scoreItem(game, o) {
    let s = ITEM_PREF[o.key] ?? 4;
    const w = game.wave;
    if (o.key === 'chest' && w <= 4) s += 3;
    const last = game.log[game.log.length - 1];
    const wqDrop = last ? last.wqStart - (last.wqEnd ?? last.wqStart) : 0;
    if ((o.key === 'filter' || o.key === 'snails') && game.waterQuality < 80) s += 3;
    if ((o.key === 'filter' || o.key === 'snails') && wqDrop > 20) s += 3;
    if (o.key === 'filter' && w >= 6 && o.level === 1) s += 2;
    if (o.key === 'snails' && game.totalGrime() > 300) s += 3;
    if (o.key === 'bubbler' && o.level > 1) s -= 3;
    if (o.level > 1) s -= 1.2 * (o.level - 1);
    if ((o.key === 'heater' || o.key === 'helmet') && w >= 6) s += 1.5;
    return s;
  }
}

function segDist2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  const qx = ax + dx * t - px, qy = ay + dy * t - py;
  return qx * qx + qy * qy;
}
