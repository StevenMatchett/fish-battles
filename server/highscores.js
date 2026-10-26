// Highscore table (wins first, then eggs saved, then wave reached), persisted to `${DATA_DIR || './data'}/highscores.json`.
// Never throws: if the directory is unwritable the table just lives in memory.
import fs from 'node:fs';
import path from 'node:path';

const MAX_ENTRIES = 10;
const DIFF_RANK = { hard: 3, normal: 2, easy: 1 };

/** Sort order: won, then eggs saved, then wave reached, then harder difficulty. */
export function compareScores(a, b) {
  return (b.won - a.won) || (b.eggs - a.eggs) || (b.wave - a.wave)
    || ((DIFF_RANK[b.difficulty] || 0) - (DIFF_RANK[a.difficulty] || 0));
}

function clean(e) {
  return {
    won: e.won === true,
    eggs: Number.isFinite(e.eggs) ? Math.max(0, Math.floor(e.eggs)) : 0,
    wave: Math.floor(e.wave),
    difficulty: Object.hasOwn(DIFF_RANK, e.difficulty) ? e.difficulty : 'normal',
    team: e.team.filter((n) => typeof n === 'string').slice(0, 12).map((n) => n.slice(0, 32)),
    date: typeof e.date === 'string' ? e.date.slice(0, 40) : '',
  };
}

/**
 * Bounded mkdir -p (fs.mkdir's own `recursive` can spin forever on odd filesystems such
 * as /proc, so walk up the path ourselves).
 */
async function mkdirp(dir, depth = 0) {
  try {
    await fs.promises.mkdir(dir);
  } catch (e) {
    if (e.code === 'EEXIST') return;
    const parent = path.dirname(dir);
    if (e.code !== 'ENOENT' || depth > 32 || parent === dir) throw e;
    await mkdirp(parent, depth + 1);
    await fs.promises.mkdir(dir).catch((e2) => { if (e2.code !== 'EEXIST') throw e2; });
  }
}

export class HighscoreStore {
  /** @param {string|null} dir directory to persist into; null => memory only */
  constructor(dir) {
    this.file = dir ? path.join(path.resolve(dir), 'highscores.json') : null;
    this.list = [];
    this.writing = false;
    this.dirty = false;
    this.warned = false;
    this._load();
  }

  _load() {
    if (!this.file) return;
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!Array.isArray(data)) return;
      this.list = data
        .filter((e) => e && Number.isFinite(e.wave) && Array.isArray(e.team))
        .map(clean)
        .sort(compareScores)
        .slice(0, MAX_ENTRIES);
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn(`[highscores] could not read ${this.file}: ${e.message}`);
    }
  }

  get top() {
    return this.list.map((e) => ({ ...e, team: [...e.team] }));
  }

  /**
   * Insert a finished game. Ties keep older entries first.
   * @param {{won:boolean, eggs:number, wave:number, difficulty:string, team:string[]}} result
   * @returns {number|undefined} 1-based rank if it made the table
   */
  add(result) {
    const entry = clean({ ...result, date: new Date().toISOString() });
    let i = this.list.findIndex((e) => compareScores(entry, e) < 0);
    if (i < 0) i = this.list.length;
    if (i >= MAX_ENTRIES) return undefined;
    this.list.splice(i, 0, entry);
    this.list.length = Math.min(this.list.length, MAX_ENTRIES);
    this._save();
    return i + 1;
  }

  _save() {
    if (!this.file) return;
    if (this.writing) { this.dirty = true; return; }
    this.writing = true;
    this.dirty = false;
    const tmp = `${this.file}.${process.pid}.tmp`;
    const json = JSON.stringify(this.list, null, 1);
    const done = (err) => {
      if (err && !this.warned) {
        this.warned = true;
        console.warn(`[highscores] not persisted (${err.message}); keeping them in memory`);
      }
      this.writing = false;
      if (this.dirty) this._save();
    };
    mkdirp(path.dirname(this.file))
      .then(() => fs.promises.writeFile(tmp, json))
      .then(() => fs.promises.rename(tmp, this.file))
      .then(() => done(null), (err) => { fs.promises.unlink(tmp).catch(() => {}); done(err); });
  }
}

let shared = null;
/** The process-wide store used by live rooms. */
export function defaultHighscores() {
  if (!shared) shared = new HighscoreStore(process.env.DATA_DIR || './data');
  return shared;
}
