// Alliance bookkeeping: requests, forming, betrayal, dissolution.
import { MAX_ALLIANCE, MAX_PLAYERS, BETRAYAL_COOLDOWN, ALLY_REQUEST_TIMEOUT } from '../shared/constants.js';

const MAX_PENDING_OUT = 3;

export class Alliances {
  constructor(room) {
    this.room = room;
    this.map = new Map(); // id -> Set<slot>
    this.nextId = 1;
    this.requests = []; // { from, to, expires }
  }

  reset() {
    this.map.clear();
    this.requests = [];
    for (const p of this.room.players) if (p) p.allianceId = null;
  }

  get now() {
    return this.room.world ? this.room.world.time : 0;
  }

  size(p) {
    return p.allianceId !== null ? this.map.get(p.allianceId)?.size ?? 1 : 1;
  }

  _blocked(p, q) {
    const room = this.room;
    if (room.state !== 'playing') return 'Alliances can only be made during a round.';
    if (room.fishForItself) return 'Every fish for itself! No more alliances.';
    if (!q || q === p || !q.connected) return 'That fish is not available.';
    if (p.allianceId !== null && p.allianceId === q.allianceId) return `You're already allied with ${q.name}.`;
    if (p.betrayCd > 0) return `Nobody trusts a traitor... wait ${Math.ceil(p.betrayCd)}s.`;
    if (q.betrayCd > 0) return `${q.name} betrayed recently and can't ally for ${Math.ceil(q.betrayCd)}s.`;
    if (this.size(p) + this.size(q) > MAX_ALLIANCE) return `That alliance would be too big (max ${MAX_ALLIANCE}).`;
    return null;
  }

  request(p, to) {
    if (!Number.isInteger(to) || to < 0 || to >= MAX_PLAYERS) return;
    const room = this.room;
    const q = room.players[to];
    const err = this._blocked(p, q);
    if (err) return room.toast(p, err);
    // They already asked us -> treat as accept.
    if (this.requests.some((r) => r.from === to && r.to === p.slot)) return this.respond(p, to, true);
    if (this.requests.some((r) => r.from === p.slot && r.to === to)) return room.toast(p, 'Request already sent.');
    if (this.requests.filter((r) => r.from === p.slot).length >= MAX_PENDING_OUT) {
      return room.toast(p, 'Too many pending alliance requests.');
    }
    this.requests.push({ from: p.slot, to, expires: this.now + ALLY_REQUEST_TIMEOUT });
    room.send(q, { t: 'ally_request', from: p.slot });
    room.toast(p, `Alliance proposed to ${q.name}.`);
  }

  respond(p, from, accept) {
    if (!Number.isInteger(from) || from < 0 || from >= MAX_PLAYERS) return;
    const room = this.room;
    const i = this.requests.findIndex((r) => r.from === from && r.to === p.slot);
    if (i < 0) return room.toast(p, 'That alliance request is no longer valid.');
    this.requests.splice(i, 1);
    const a = room.players[from];
    if (!a) return;
    if (accept !== true) {
      const msg = { t: 'ally', kind: 'declined', a: from, b: p.slot };
      room.send(a, msg);
      room.send(p, msg);
      return;
    }
    const err = this._blocked(a, p);
    if (err) {
      room.toast(p, err);
      room.toast(a, `Alliance with ${p.name} failed: ${err}`);
      return;
    }
    this._merge(a, p);
    room.broadcast({ t: 'ally', kind: 'formed', a: from, b: p.slot });
  }

  _merge(a, b) {
    const players = this.room.players;
    let id;
    if (a.allianceId !== null && b.allianceId !== null) {
      id = a.allianceId;
      const into = this.map.get(id);
      const old = b.allianceId;
      for (const s of this.map.get(old)) {
        into.add(s);
        players[s].allianceId = id;
      }
      this.map.delete(old);
    } else if (a.allianceId !== null || b.allianceId !== null) {
      id = a.allianceId ?? b.allianceId;
      const set = this.map.get(id);
      set.add(a.slot).add(b.slot);
      a.allianceId = b.allianceId = id;
    } else {
      id = this.nextId++;
      this.map.set(id, new Set([a.slot, b.slot]));
      a.allianceId = b.allianceId = id;
    }
    // Drop now-pointless requests between members of the same alliance.
    this.requests = this.requests.filter((r) => {
      const pa = players[r.from], pb = players[r.to];
      return !(pa && pb && pa.allianceId !== null && pa.allianceId === pb.allianceId);
    });
  }

  /** Voluntarily leaving = betrayal. */
  leave(p) {
    const room = this.room;
    if (p.allianceId === null) return room.toast(p, "You're not in an alliance.");
    if (room.state !== 'playing') return;
    const id = p.allianceId;
    this.map.get(id)?.delete(p.slot);
    p.allianceId = null;
    p.betrayals++;
    p.betrayCd = BETRAYAL_COOLDOWN;
    this.requests = this.requests.filter((r) => r.from !== p.slot && r.to !== p.slot);
    room.broadcast({ t: 'ally', kind: 'betrayal', a: p.slot });
    this._checkDissolve(id, true);
  }

  _checkDissolve(id, announce) {
    const set = this.map.get(id);
    if (!set || set.size > 1) return;
    this.map.delete(id);
    for (const s of set) {
      const q = this.room.players[s];
      if (q) q.allianceId = null;
      if (announce) this.room.broadcast({ t: 'ally', kind: 'dissolved', a: s });
    }
  }

  /** Player left the room for good (not a betrayal). */
  removeSlot(slot) {
    this.requests = this.requests.filter((r) => r.from !== slot && r.to !== slot);
    const p = this.room.players[slot];
    if (!p || p.allianceId === null) return;
    const id = p.allianceId;
    this.map.get(id)?.delete(slot);
    p.allianceId = null;
    this._checkDissolve(id, true);
  }

  dissolveAll() {
    this.reset();
  }

  update() {
    if (!this.requests.length) return;
    const now = this.now;
    const room = this.room;
    this.requests = this.requests.filter((r) => {
      if (now < r.expires) return true;
      const msg = { t: 'ally', kind: 'expired', a: r.from, b: r.to };
      room.send(room.players[r.from], msg);
      room.send(room.players[r.to], msg);
      return false;
    });
  }

  list() {
    const out = [];
    for (const [id, set] of this.map) out.push({ id, members: [...set].sort((x, y) => x - y) });
    return out;
  }
}
