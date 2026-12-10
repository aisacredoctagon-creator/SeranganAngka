/*
 * One room of Serangan Angka multiplayer: lobby -> countdown -> playing -> ended.
 *
 * TRANSPORT-FREE: the room does not know about WebSockets. The adapter (server/index.js, or a test) calls
 *   connect(conn) / receive(conn, rawJson) / disconnect(conn) / tick()
 * and supplies `conn` objects ({ id, send(msg), close() }) to talk back.
 *
 * The server is the reference for time, scores and ranking. A rhythm game is judged on the student's own device (the
 * beat is in their audio), so a student reports each judged problem {no, lane, kind}; the server re-checks everything
 * it can: the problems come from the same seeded sequence as in the browser (a "correct" report must name the right
 * lane, a wrong lane is scored as wrong), the points are counted with the same NA.Score code, the problem number must
 * be the next one, and the clock is the server's. (Only the timing grade itself - perfect / good / off - is trusted.)
 */
const crypto = require('crypto');
const NA = require('./shared');

const R = NA.Room;
const Score = NA.Score;
const C = NA.CONFIG;

const LOBBY_DROP_MS = 30000;          // a student who drops out of the lobby is removed after this
const OFFLINE_END_MS = 60000;         // while playing, a student offline this long no longer keeps the room alive
const HOST_PUSH_MS = 250;             // the teacher's board is pushed at most 4x per second
const SYNC_MS = 1000;                 // time + rank to every student once per second while playing
const GRACE_MS = 1500;                // judgments of the last problems still count just after time is up
const BUCKET_MAX = 40;                // flood limit per connection (token bucket): 40 at once, refilled 20 per second
const BUCKET_RATE = 20;

const token = () => crypto.randomBytes(16).toString('hex');
const newSeed = () => crypto.randomInt(1, 0x7fffffff);
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const isObject = (v) => typeof v === 'object' && v !== null;

class RoomError extends Error {
  constructor(code) { super(R.ERROR_TEXT[code]); this.code = code; }
}

const publicStats = (s) => ({ ...s, answered: Score.answered(s) });

class Room {
  constructor(code, settings, opts = {}) {
    this.code = code;
    this.settings = settings;                       // null until the teacher has set it up (in the lobby)
    this.hostToken = token();
    this.status = 'lobby';
    this.closed = false;
    this.now = opts.now || Date.now;
    this.countdownMs = opts.countdownMs !== undefined ? opts.countdownMs : R.LIMITS.countdownMs;
    this.lobbyDropMs = opts.lobbyDropMs !== undefined ? opts.lobbyDropMs : LOBBY_DROP_MS;
    this.offlineEndMs = opts.offlineEndMs !== undefined ? opts.offlineEndMs : OFFLINE_END_MS;
    this.maxPlayers = opts.maxPlayers || R.LIMITS.maxPlayers;
    this.lastActive = this.now();

    this.host = null;
    this.conns = new Map();
    this.players = new Map();
    this.byConn = new Map();
    this.buckets = new Map();
    this.nextId = 1;
    this.seed = 0;
    this.sequence = null;
    this.startAt = 0;
    this.endsAt = 0;
    this.endReason = null;
    this.rejected = 0;
    this.hostDirty = true;
    this.lastHostPush = 0;
    this.lastStudentSync = 0;
    this.sentCount = -1;
    this.avatarDirty = false;
  }

  /* ================= connections ================= */
  connect(conn) { this.conns.set(conn.id, conn); }

  receive(conn, raw) {
    let req;
    try {
      const parsed = JSON.parse(raw);
      if (!isObject(parsed) || typeof parsed.id !== 'number' || typeof parsed.op !== 'string') return;
      req = parsed;
    } catch { return; }
    if (!this.take(conn.id)) return this.fail(conn, req.id, 'rate');
    try {
      const data = this.dispatch(conn, req.op, isObject(req.data) ? req.data : {});
      conn.send({ t: 'res', id: req.id, ok: true, data });
    } catch (e) {
      if (e instanceof RoomError) this.fail(conn, req.id, e.code);
      else { console.error(`[room ${this.code}] handler error`, e); this.fail(conn, req.id, 'server'); }
    }
  }

  disconnect(conn) {
    this.conns.delete(conn.id);
    this.buckets.delete(conn.id);
    if (this.host === conn) this.host = null;        // the room stays alive; the teacher comes back with the token
    const id = this.byConn.get(conn.id);
    this.byConn.delete(conn.id);
    const p = id === undefined ? undefined : this.players.get(id);
    if (!p || p.conn !== conn) return;
    p.conn = null;
    p.online = false;
    p.offlineSince = this.now();
    if (this.status === 'lobby') p.dropAt = this.now() + this.lobbyDropMs;   // no "ghost" students in the lobby
    this.hostDirty = true;
  }

  fail(conn, id, error) { conn.send({ t: 'res', id, ok: false, error, message: R.ERROR_TEXT[error] }); }

  take(connId) {
    const now = this.now();
    const b = this.buckets.get(connId) || { tokens: BUCKET_MAX, at: now };
    b.tokens = Math.min(BUCKET_MAX, b.tokens + ((now - b.at) / 1000) * BUCKET_RATE);
    b.at = now;
    this.buckets.set(connId, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  emit(conn, ev, data) { if (conn) conn.send({ t: 'ev', ev, data }); }

  dispatch(conn, op, data) {
    this.lastActive = this.now();
    switch (op) {
      case 'host:restore': return this.hostRestore(conn, data);
      case 'host:settings': this.requireHost(conn); return this.setSettings(data);
      case 'host:start': this.requireHost(conn); this.start(); return {};
      case 'host:end':
        this.requireHost(conn);
        if (this.status !== 'playing' && this.status !== 'countdown') throw new RoomError('not-playing');
        this.end('host');
        return {};
      case 'host:again': this.requireHost(conn); this.again(); return {};
      case 'host:close': this.requireHost(conn); this.close(); return {};
      case 'student:join': return this.join(conn, data);
      case 'student:avatar': return this.setAvatar(conn, data);
      case 'student:answer': return this.answer(conn, data);
      case 'student:leave': this.leave(conn); return {};
      default: throw new RoomError('bad-request');
    }
  }

  /* ================= teacher ================= */
  requireHost(conn) { if (this.host !== conn) throw new RoomError('not-host'); }

  hostRestore(conn, data) {
    const tok = typeof data.hostToken === 'string' ? data.hostToken : '';
    if (R.normalizeCode(data.code) !== this.code || !safeEqual(tok, this.hostToken)) throw new RoomError('not-found');
    if (this.host && this.host !== conn) this.emit(this.host, 'host:replaced', {});   // the teacher opened another tab
    this.host = conn;
    return this.hostState();
  }

  setSettings(data) {
    if (this.status !== 'lobby') throw new RoomError('settings-locked');
    if (!R.isValidSettings(data)) throw new RoomError('bad-request');
    this.settings = R.canonicalSettings(data);
    this.broadcastState();
    return this.settings;
  }

  start() {
    if (this.status !== 'lobby') throw new RoomError('not-playing');
    if (!this.settings) throw new RoomError('no-settings');
    if (![...this.players.values()].some((p) => !p.left)) throw new RoomError('no-players');
    this.seed = newSeed();
    this.sequence = new NA.Sequence({ seed: this.seed, levelIdx: this.settings.level });
    for (const p of this.players.values()) p.stats = Score.newStats();
    this.status = 'countdown';
    this.startAt = this.now() + this.countdownMs;
    this.endsAt = this.startAt + this.settings.duration * 1000;
    this.endReason = null;
    this.broadcastState();
  }

  end(reason) {
    if (this.status !== 'playing' && this.status !== 'countdown') return;
    this.status = 'ended';
    this.endReason = reason;
    this.broadcastState();
  }

  /** "Main Lagi": back to the lobby with the students who are still connected, scores reset. */
  again() {
    if (this.status !== 'ended') throw new RoomError('not-playing');
    for (const p of [...this.players.values()]) {
      if (p.left || !p.online) this.removePlayer(p);
      else p.stats = Score.newStats();
    }
    this.status = 'lobby';
    this.seed = 0;
    this.sequence = null;
    this.endReason = null;
    this.rejected = 0;
    this.broadcastState();
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const conn of this.conns.values()) if (conn !== this.host) this.emit(conn, 'closed', {});
  }

  /* ================= students ================= */
  join(conn, data) {
    if (R.normalizeCode(data.code) !== this.code) throw new RoomError('not-found');

    // rejoin with the old token (page refresh / lost connection)
    const tok = typeof data.token === 'string' ? data.token : '';
    const known = tok ? [...this.players.values()].find((p) => safeEqual(p.token, tok)) : undefined;
    if (known) {
      if (known.conn && known.conn !== conn) { const old = known.conn; this.byConn.delete(old.id); old.close(); }
      this.bind(known, conn);
      known.left = false;
      return this.studentState(known);
    }
    const current = this.byConn.get(conn.id);
    if (current !== undefined) { const p = this.players.get(current); if (p) return this.studentState(p); }

    // token lost (tab closed / phone swapped): the same name takes over a student who is currently DISCONNECTED
    const key0 = R.cleanName(data.name).toLowerCase();
    const dropped = key0 && this.status !== 'ended' ? [...this.players.values()].find((p) => p.key === key0 && !p.online && !p.left) : undefined;
    if (dropped) { this.bind(dropped, conn); return this.studentState(dropped); }

    // ROOM LOCK: new students only get in during the lobby (the only way in, checked here on the server)
    if (this.status !== 'lobby') { this.rejected++; this.hostDirty = true; throw new RoomError('locked'); }
    if (this.players.size >= this.maxPlayers) throw new RoomError('full');
    const name = R.cleanName(data.name);
    if (!name) throw new RoomError('name-empty');
    if (R.isRudeName(name)) throw new RoomError('name-rude');
    const key = name.toLowerCase();
    if ([...this.players.values()].some((p) => p.key === key)) throw new RoomError('name-taken');

    const p = {
      id: this.nextId++, token: token(), name, key,
      avatar: R.parseAvatar(data.avatar) || R.randomAvatar(),
      conn: null, online: false, left: false, offlineSince: 0, dropAt: 0,
      stats: Score.newStats(),
    };
    this.players.set(p.id, p);
    this.bind(p, conn);
    return this.studentState(p);
  }

  setAvatar(conn, data) {
    const p = this.playerOf(conn);
    if (!p) throw new RoomError('not-found');
    const next = R.parseAvatar(data);
    if (!next) throw new RoomError('bad-request');
    if (this.status !== 'lobby') throw new RoomError('avatar-locked');
    p.avatar = next;
    this.avatarDirty = true;
    this.hostDirty = true;
    return next;
  }

  bind(p, conn) {
    p.conn = conn; p.online = true; p.offlineSince = 0; p.dropAt = 0;
    this.byConn.set(conn.id, p.id);
    this.hostDirty = true;
  }

  playerOf(conn) {
    const id = this.byConn.get(conn.id);
    return id === undefined ? null : this.players.get(id) || null;
  }

  /** A student reports one judged problem: { no, lane, kind }. */
  answer(conn, data) {
    const p = this.playerOf(conn);
    if (!p) throw new RoomError('not-found');
    const now = this.now();
    if (this.status !== 'playing' || now >= this.endsAt + GRACE_MS || !this.sequence || !this.settings) throw new RoomError('not-playing');
    const { no, lane, kind } = data;
    if (!Number.isInteger(no) || no < 0 || !Score.isKind(kind) || (lane !== null && lane !== undefined && !Number.isInteger(lane))) throw new RoomError('bad-request');
    if (no !== Score.answered(p.stats)) {
      // a duplicate or a gap: ignored, the browser syncs to the official numbers
      return { stats: publicStats(p.stats), stale: true, ...this.rankOf(p) };
    }
    const item = this.sequence.at(no);
    let judged = kind;
    if (Score.isHit(kind) && lane !== item.problem.correct) judged = 'wrong';     // "correct" must name the right lane
    const gained = Score.apply(p.stats, judged, C.difficulties[this.settings.diff].scoreMult);
    this.hostDirty = true;
    return { stats: publicStats(p.stats), kind: judged, gained, ...this.rankOf(p) };
  }

  leave(conn) {
    const p = this.playerOf(conn);
    if (!p) return;
    this.byConn.delete(conn.id);
    if (this.status === 'lobby') this.removePlayer(p);
    else { p.left = true; p.conn = null; p.online = false; p.offlineSince = this.now(); }
    this.hostDirty = true;
    if (this.status === 'playing') this.checkAllGone(this.now());
  }

  removePlayer(p) {
    if (p.conn) this.byConn.delete(p.conn.id);
    this.players.delete(p.id);
    this.hostDirty = true;
  }

  /** The game ends when every student has left or has been offline too long. */
  checkAllGone(now) {
    if (this.players.size === 0) return this.end('all-left');
    for (const p of this.players.values()) {
      if (!p.left && (p.online || now - p.offlineSince < this.offlineEndMs)) return;
    }
    this.end('all-left');
  }

  /* ================= time ================= */
  /** Called by the adapter about every 250 ms. */
  tick(now = this.now()) {
    if (this.closed) return;
    if (this.status === 'lobby') {
      for (const p of [...this.players.values()]) if (!p.online && p.dropAt && now >= p.dropAt) this.removePlayer(p);
      if (this.players.size !== this.sentCount || this.avatarDirty) this.broadcastState();
    } else if (this.status === 'countdown') {
      if (now >= this.startAt) { this.status = 'playing'; this.broadcastState(); }
    } else if (this.status === 'playing') {
      if (now >= this.endsAt) this.end('time');
      else this.checkAllGone(now);
      if (this.status === 'playing' && now - this.lastStudentSync >= SYNC_MS) {
        this.lastStudentSync = now;
        const count = this.players.size, remainingMs = this.remainingMs(now);
        for (const { p, rank } of this.ranked()) if (p.conn) this.emit(p.conn, 'student:tick', { remainingMs, rank, count });
      }
    }
    const due = this.hostDirty ? HOST_PUSH_MS : this.status === 'playing' || this.status === 'countdown' ? SYNC_MS : Infinity;
    if (now - this.lastHostPush >= due) this.pushHost(now);
  }

  remainingMs(now = this.now()) {
    switch (this.status) {
      case 'lobby': return this.settings ? this.settings.duration * 1000 : 0;
      case 'countdown': return Math.max(0, this.startAt - now);
      case 'playing': return Math.max(0, this.endsAt - now);
      default: return 0;
    }
  }

  /* ================= ranking + state ================= */
  /** Order: most points, then most correct, then fewest missed. A full tie (points + correct) shares the number. */
  ranked() {
    const arr = [...this.players.values()].sort(
      (a, b) => b.stats.score - a.stats.score || b.stats.correct - a.stats.correct || a.stats.miss - b.stats.miss || a.id - b.id,
    );
    let rank = 0;
    return arr.map((p, i) => {
      const prev = arr[i - 1];
      if (!prev || prev.stats.score !== p.stats.score || prev.stats.correct !== p.stats.correct) rank = i + 1;
      return { p, rank };
    });
  }

  rankOf(p) {
    const row = this.ranked().find((r) => r.p === p);
    return { rank: row ? row.rank : 0, count: this.players.size };
  }

  publicPlayer(p, rank) {
    const s = p.stats;
    return {
      id: p.id, name: p.name, avatar: p.avatar, online: p.online, left: p.left, rank,
      score: s.score, correct: s.correct, miss: s.miss, streak: s.streak, maxStreak: s.maxStreak,
      accuracy: Math.round(Score.accuracy(s) * 100),
    };
  }

  hostState(now = this.now()) {
    return {
      code: this.code, status: this.status, settings: this.settings, remainingMs: this.remainingMs(now),
      players: this.ranked().map(({ p, rank }) => this.publicPlayer(p, rank)),
      endReason: this.endReason, rejected: this.rejected,
    };
  }

  board() {
    return this.ranked().map(({ p, rank }) => ({
      rank, name: p.name, avatar: p.avatar, score: p.stats.score, correct: p.stats.correct,
      accuracy: Math.round(Score.accuracy(p.stats) * 100), maxStreak: p.stats.maxStreak,
    }));
  }

  studentState(p, board = this.status === 'ended' ? this.board() : null) {
    return {
      code: this.code, status: this.status, token: p.token,
      me: { id: p.id, name: p.name, avatar: p.avatar },
      friends: this.status === 'lobby' || this.status === 'countdown' ? this.friendsOf(p) : [],
      settings: this.settings, seed: this.seed,
      stats: publicStats(p.stats), accuracy: Math.round(Score.accuracy(p.stats) * 100),
      remainingMs: this.remainingMs(), ...this.rankOf(p), endReason: this.endReason, board,
    };
  }

  /** Avatars of the other students, the newest first (waiting room only). */
  friendsOf(p) {
    const out = [], all = [...this.players.values()];
    for (let i = all.length - 1; i >= 0 && out.length < R.LIMITS.friendsMax; i--) if (all[i] !== p) out.push(all[i].avatar);
    return out;
  }

  pushHost(now) {
    this.lastHostPush = now;
    this.hostDirty = false;
    this.emit(this.host, 'host:state', this.hostState(now));
  }

  /** The room status changed: every student and the teacher get the full state right now. */
  broadcastState() {
    const board = this.status === 'ended' ? this.board() : null;
    for (const { p, rank } of this.ranked()) {
      if (p.conn) this.emit(p.conn, 'student:state', { ...this.studentState(p, board), rank });
    }
    this.lastStudentSync = this.now();
    this.sentCount = this.players.size;
    this.avatarDirty = false;
    this.pushHost(this.now());
  }
}

module.exports = { Room, RoomError, token };
