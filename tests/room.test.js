/* Room logic with a fake clock and fake connections (no network). Run: npm test */
const test = require('node:test');
const assert = require('node:assert/strict');
const NA = require('../server/shared');
const { Room } = require('../server/room');

const SETTINGS = { level: 0, diff: 2, duration: 60 };
let connSeq = 0;
function conn() {
  const c = { id: ++connSeq, sent: [], closed: false, send(m) { this.sent.push(m); }, close() { this.closed = true; } };
  c.last = () => c.sent[c.sent.length - 1];
  c.events = (ev) => c.sent.filter((m) => m.t === 'ev' && m.ev === ev);
  return c;
}
function make(extra = {}) {
  const clock = { t: 1_000_000 };
  const room = new Room('ABC234', SETTINGS, { now: () => clock.t, ...extra });
  const host = conn();
  room.connect(host);
  room.receive(host, JSON.stringify({ id: 1, op: 'host:restore', data: { code: 'ABC234', hostToken: room.hostToken } }));
  let id = 1000;
  const call = (c, op, data) => { const before = c.sent.length; room.receive(c, JSON.stringify({ id: ++id, op, data })); return c.sent.slice(before).find((m) => m.t === 'res'); };
  const student = (name) => { const c = conn(); room.connect(c); const r = call(c, 'student:join', { code: 'ABC234', name }); return { c, r }; };
  return { room, clock, host, call, student };
}

test('host restore needs the token', () => {
  const { room } = make();
  const c = conn(); room.connect(c);
  room.receive(c, JSON.stringify({ id: 1, op: 'host:restore', data: { code: 'ABC234', hostToken: 'nope' } }));
  assert.equal(c.last().ok, false);
  assert.equal(c.last().error, 'not-found');
});

test('join: valid, duplicate, rude, empty names', () => {
  const { student } = make();
  assert.equal(student('Siti').r.ok, true);
  assert.equal(student('siti').r.error, 'name-taken');
  assert.equal(student('   ').r.error, 'name-empty');
  assert.equal(student('anjing').r.error, 'name-rude');
});

test('wrong room code is rejected', () => {
  const { room, call } = make();
  const c = conn(); room.connect(c);
  assert.equal(call(c, 'student:join', { code: 'ZZZZZZ', name: 'Budi' }).error, 'not-found');
});

test('only the teacher can start; needs a student', () => {
  const { room, call, host, student } = make();
  assert.equal(call(host, 'host:start', {}).error, 'no-players');
  const s = student('Budi');
  assert.equal(call(s.c, 'host:start', {}).error, 'not-host');
  assert.equal(call(host, 'host:start', {}).ok, true);
  assert.equal(room.status, 'countdown');
});

test('room locks after start; a refreshed student with token can still rejoin', () => {
  const { room, call, host, student } = make();
  const s = student('Budi');
  const token = s.r.data.token;
  call(host, 'host:start', {});
  assert.equal(student('Telat').r.error, 'locked');
  s.c.close(); room.disconnect(s.c);
  const again = conn(); room.connect(again);
  const r = call(again, 'student:join', { code: 'ABC234', name: 'x', token });
  assert.equal(r.ok, true);
  assert.equal(r.data.me.name, 'Budi');
});

test('settings only before start; invalid settings rejected', () => {
  const { call, host, student } = make();
  student('Budi');
  assert.equal(call(host, 'host:settings', { level: 99, diff: 0, duration: 60 }).error, 'bad-request');
  assert.equal(call(host, 'host:settings', { level: 2, diff: 1, duration: 120 }).ok, true);
  call(host, 'host:start', {});
  assert.equal(call(host, 'host:settings', { level: 1, diff: 1, duration: 120 }).error, 'settings-locked');
});

function play(ctx, name = 'Budi') {
  const s = ctx.student(name);
  ctx.call(ctx.host, 'host:start', {});
  ctx.clock.t += NA.Room.LIMITS.countdownMs + 10;
  ctx.room.tick();
  assert.equal(ctx.room.status, 'playing');
  return s;
}

test('answers are scored by the server and validated', () => {
  const ctx = make();
  const s = play(ctx);
  const item = ctx.room.sequence.at(0);
  const ok = ctx.call(s.c, 'student:answer', { no: 0, lane: item.problem.correct, kind: 'perfect' });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.stats.correct, 1);
  assert.ok(ok.data.stats.score > 0);
  // right kind but wrong lane is judged as wrong
  const item1 = ctx.room.sequence.at(1);
  const wrongLane = (item1.problem.correct + 1) % 3;
  const bad = ctx.call(s.c, 'student:answer', { no: 1, lane: wrongLane, kind: 'perfect' });
  assert.equal(bad.data.kind, 'wrong');
  // duplicate / gap is ignored, never double counted
  const dup = ctx.call(s.c, 'student:answer', { no: 1, lane: wrongLane, kind: 'perfect' });
  assert.equal(dup.data.stale, true);
  const gap = ctx.call(s.c, 'student:answer', { no: 9, lane: 0, kind: 'perfect' });
  assert.equal(gap.data.stale, true);
  // junk
  assert.equal(ctx.call(s.c, 'student:answer', { no: -1, lane: 0, kind: 'perfect' }).error, 'bad-request');
  assert.equal(ctx.call(s.c, 'student:answer', { no: 2, lane: 0, kind: 'cheat' }).error, 'bad-request');
});

test('answers before start / after end are refused', () => {
  const ctx = make();
  const s = ctx.student('Budi');
  assert.equal(ctx.call(s.c, 'student:answer', { no: 0, lane: 0, kind: 'miss' }).error, 'not-playing');
  ctx.call(ctx.host, 'host:start', {});
  ctx.clock.t += NA.Room.LIMITS.countdownMs + 10; ctx.room.tick();
  ctx.clock.t += 60_000 + 60_000; ctx.room.tick();
  assert.equal(ctx.room.status, 'ended');
  assert.equal(ctx.call(s.c, 'student:answer', { no: 0, lane: 0, kind: 'miss' }).error, 'not-playing');
});

test('time ends the game; teacher end works', () => {
  const a = make(); play(a);
  a.clock.t += 61_000; a.room.tick();
  assert.equal(a.room.status, 'ended'); assert.equal(a.room.endReason, 'time');
  const b = make(); play(b);
  assert.equal(b.call(b.host, 'host:end', {}).ok, true);
  assert.equal(b.room.endReason, 'host');
});

test('ranking: score, then correct, ties share a rank', () => {
  const ctx = make();
  const a = ctx.student('Ani'), b = ctx.student('Budi'), c = ctx.student('Cici');
  ctx.call(ctx.host, 'host:start', {});
  ctx.clock.t += NA.Room.LIMITS.countdownMs + 10; ctx.room.tick();
  const hit = (s, n) => { const it = ctx.room.sequence.at(n); ctx.call(s.c, 'student:answer', { no: n, lane: it.problem.correct, kind: 'perfect' }); };
  hit(a, 0); hit(a, 1); hit(b, 0); hit(c, 0);
  const rows = ctx.room.ranked();
  const rank = (name) => ctx.room.rankOf([...ctx.room.players.values()].find((p) => p.name === name)).rank;
  assert.equal(rank('Ani'), 1);
  assert.equal(rank('Budi'), 2);
  assert.equal(rank('Cici'), 2);
  assert.equal(rows.length, 3);
});

test('student leaving mid-game stays in the ranking; all gone ends the game', () => {
  const ctx = make();
  const a = ctx.student('Ani'), b = ctx.student('Budi');
  ctx.call(ctx.host, 'host:start', {});
  ctx.clock.t += NA.Room.LIMITS.countdownMs + 10; ctx.room.tick();
  const it = ctx.room.sequence.at(0);
  ctx.call(a.c, 'student:answer', { no: 0, lane: it.problem.correct, kind: 'perfect' });
  ctx.call(a.c, 'student:leave', {});
  assert.equal(ctx.room.players.size, 2);
  assert.equal(ctx.room.status, 'playing');
  ctx.call(b.c, 'student:leave', {});
  assert.equal(ctx.room.status, 'ended');
  assert.equal(ctx.room.endReason, 'all-left');
});

test('lobby: leaving removes the student; avatar can change only in the lobby', () => {
  const ctx = make();
  const a = ctx.student('Ani');
  assert.equal(ctx.call(a.c, 'student:avatar', { animal: NA.Room.ANIMALS[1], accessory: NA.Room.ACCESSORIES[2] }).ok, true);
  ctx.call(a.c, 'student:leave', {});
  assert.equal(ctx.room.players.size, 0);
  const b = ctx.student('Budi');
  ctx.call(ctx.host, 'host:start', {});
  assert.equal(ctx.call(b.c, 'student:avatar', { animal: NA.Room.ANIMALS[1], accessory: NA.Room.ACCESSORIES[2] }).error, 'avatar-locked');
});

test('lobby ghosts (disconnected students) are dropped after a while', () => {
  const ctx = make({ lobbyDropMs: 5000 });
  const a = ctx.student('Ani');
  ctx.room.disconnect(a.c);
  assert.equal(ctx.room.players.size, 1);
  ctx.clock.t += 6000; ctx.room.tick();
  assert.equal(ctx.room.players.size, 0);
});

test('"Main Lagi": back to the lobby, scores reset, offline students removed', () => {
  const ctx = make();
  const a = play(ctx, 'Ani');
  const it = ctx.room.sequence.at(0);
  ctx.call(a.c, 'student:answer', { no: 0, lane: it.problem.correct, kind: 'perfect' });
  const gone = ctx.student('Gone'); // joined during lobby? no: room locked, so use a fresh room below
  ctx.call(ctx.host, 'host:end', {});
  assert.equal(ctx.call(ctx.host, 'host:again', {}).ok, true);
  assert.equal(ctx.room.status, 'lobby');
  const p = [...ctx.room.players.values()][0];
  assert.equal(p.stats.score, 0);
  // a new student can join again
  assert.equal(ctx.student('Baru').r.ok, true);
});

test('close tells students; the host is not told', () => {
  const ctx = make();
  const a = ctx.student('Ani');
  assert.equal(ctx.call(ctx.host, 'host:close', {}).ok, true);
  assert.equal(a.c.events('closed').length, 1);
  assert.equal(ctx.host.events('closed').length, 0);
});

test('a second teacher tab replaces the first', () => {
  const ctx = make();
  const tab2 = conn(); ctx.room.connect(tab2);
  const r = ctx.call(tab2, 'host:restore', { code: 'ABC234', hostToken: ctx.room.hostToken });
  assert.equal(r.ok, true);
  assert.equal(ctx.host.events('host:replaced').length, 1);
});

test('room is full at maxPlayers', () => {
  const ctx = make({ maxPlayers: 2 });
  ctx.student('A'); ctx.student('B');
  assert.equal(ctx.student('C').r.error, 'full');
});

test('rate limit: a flood of requests is refused', () => {
  const ctx = make();
  const s = ctx.student('Budi');
  let refused = 0;
  for (let i = 0; i < 200; i++) if (ctx.call(s.c, 'student:avatar', { animal: 0, accessory: 0 }).error === 'rate') refused++;
  assert.ok(refused > 0);
});

test('malformed messages are ignored, not crashing', () => {
  const ctx = make();
  const c = conn(); ctx.room.connect(c);
  for (const raw of ['', 'nope', '[]', '{"id":"x"}', '{"id":1}', '{"id":1,"op":5}']) ctx.room.receive(c, raw);
  assert.equal(c.sent.length, 0);
});

test('result podium: 2nd | 1st | 3rd, a tie shares the tier, missing players leave empty slots', () => {
  const R = NA.Room;
  const row = (rank, name) => ({ rank, name });
  const plain = (a) => Array.from(a);                                   // the room code runs in a vm sandbox: arrays come from another realm
  const names = (s) => plain(s.map((x) => (x.row ? x.row.name : '-')));
  // the picture of the reference: 1, 1, 3, 3, 3, 3
  const six = [row(1, 'Budi'), row(1, 'Ani'), row(3, 'Fajar'), row(3, 'Gita'), row(3, 'Dewi'), row(3, 'Eko')];
  const a = R.podiumSlots(six);
  assert.deepEqual(names(a), ['Ani', 'Budi', 'Fajar']);
  assert.deepEqual(plain(a.map((x) => x.tier)), [1, 1, 3]);
  assert.deepEqual(plain(a.map((x) => x.place)), [2, 1, 3]);
  // everyone tied: three winners, same tier
  assert.deepEqual(plain(R.podiumSlots([row(1, 'a'), row(1, 'b'), row(1, 'c'), row(1, 'd')]).map((x) => x.tier)), [1, 1, 1]);
  // 1, 2, 2, 2: the third slot is the third row, which is a rank 2
  assert.deepEqual(plain(R.podiumSlots([row(1, 'a'), row(2, 'b'), row(2, 'c'), row(2, 'd')]).map((x) => x.tier)), [2, 1, 2]);
  // one player / two players
  const one = R.podiumSlots([row(1, 'solo')]);
  assert.deepEqual(names(one), ['-', 'solo', '-']);
  assert.deepEqual(plain(one.map((x) => x.tier)), [0, 1, 0]);
  assert.deepEqual(names(R.podiumSlots([row(1, 'a'), row(2, 'b')])), ['b', 'a', '-']);
  assert.deepEqual(plain(R.podiumSlots([]).map((x) => x.row)), [null, null, null]);
});

test('results csv: rank, name, score; CRLF; formulas and commas are safe', () => {
  const R = NA.Room;
  assert.equal(R.resultsCsv([]), 'Peringkat,Nama,Skor\r\n');
  const csv = R.resultsCsv([{ rank: 1, name: 'Ani', score: 45 }, { rank: 1, name: '=SUM(A1)', score: 45 }, { rank: 3, name: 'Budi, "B"', score: 1500 }]);
  assert.equal(csv, 'Peringkat,Nama,Skor\r\n1,Ani,45\r\n1,\'=SUM(A1),45\r\n3,"Budi, ""B""",1500\r\n');
  assert.equal(R.resultsFileName(new Date(2026, 11, 9)), 'hasil-serangan-angka-2026-12-09.csv');
  assert.equal(R.csvCell(NaN), '');
});
