/*
 * Test students ("bots") for a room: no phones needed to try the teacher screens or to load-test a server.
 * Every bot opens its own WebSocket, joins with a unique name, and plays the room's real problem sequence with a random
 * accuracy and timing, exactly as a browser would report it.
 *
 *   node server/bots.js ABC234                    30 bots join the (already open) room ABC234
 *   node server/bots.js ABC234 -n 12 -a 0.7       12 bots, average accuracy 70 %
 *   node server/bots.js --create --start          the bots open a room themselves, act as teacher and start it
 *   node server/bots.js --help
 */
const WebSocket = require('ws');
const NA = require('./shared');

const R = NA.Room, C = NA.CONFIG;

const args = process.argv.slice(2);
const flag = (...names) => args.some((a) => names.includes(a));
const opt = (names, def) => { const i = args.findIndex((a) => names.includes(a)); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def; };
if (flag('--help', '-h')) {
  console.log(`usage: node server/bots.js [CODE] [-n 30] [-a 0.75] [-u http://localhost:8123] [--create] [--start]
          [--level 0] [--diff 0] [--duration 60] [--speed 1] [--prefix Bot]
  -n         number of bots (max 60)           -a   average accuracy 0..1
  --create   open a room (the bots are the teacher too)   --start   start it once the bots are in
  --speed    1 = real time, 4 = four times faster (quick tests)`);
  process.exit(0);
}
const base = opt(['-u', '--url'], 'http://localhost:8123').replace(/\/$/, '');
const N = Math.min(60, Number(opt(['-n'], 30)));
const ACC = Number(opt(['-a', '--accuracy'], 0.75));
const SPEED = Number(opt(['--speed'], 1));
const PREFIX = opt(['--prefix'], 'Bot');
let code = (args.find((a) => /^[A-Za-z0-9]{6}$/.test(a)) || '').toUpperCase();

const wsUrl = (c) => base.replace(/^http/, 'ws') + '/ws?room=' + c;

class Client {
  constructor(c, onEvent) {
    this.pending = new Map(); this.seq = 0; this.onEvent = onEvent || (() => {});
    this.ws = new WebSocket(wsUrl(c));
    this.opened = new Promise((res, rej) => { this.ws.on('open', res); this.ws.on('error', rej); });
    this.ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      if (m.t === 'res') { const p = this.pending.get(m.id); if (p) { this.pending.delete(m.id); p(m); } } else this.onEvent(m.ev, m.data);
    });
  }
  async req(op, data) { await this.opened; return new Promise((res) => { const id = ++this.seq; this.pending.set(id, res); this.ws.send(JSON.stringify({ id, op, data })); }); }
  close() { this.ws.close(); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { bots: 0, answers: 0, errors: 0 };

async function bot(i, accuracy) {
  let state = null, playing = false;
  const c = new Client(code, (ev, data) => { if (ev === 'student:state') { state = data; if (data.status === 'playing' && !playing) { playing = true; play(); } } });
  const name = `${PREFIX} ${i + 1}`;
  const res = await c.req('student:join', { code, name });
  if (!res.ok) { console.log(`${name}: ${res.message}`); stats.errors++; return null; }
  state = res.data; stats.bots++;
  async function play() {
    const s = state.settings, seq = new NA.Sequence({ seed: state.seed, levelIdx: s.level });
    const spb = 60 / C.difficulties[s.diff].bpm, interval = C.levels[s.level].noteEveryBeats;
    const acc = Math.max(0.05, Math.min(0.99, accuracy + (Math.random() - 0.5) * 0.3));
    for (let n = state.stats.answered; state.status === 'playing'; n++) {
      await sleep((spb * interval * 1000) / SPEED);
      if (state.status !== 'playing') break;
      const item = seq.at(n), correct = item.problem.correct, r = Math.random();
      let lane = correct, kind;
      if (r < acc) kind = ['perfect', 'good', 'good', 'early', 'late'][Math.floor(Math.random() * 5)];
      else if (r < acc + (1 - acc) / 2) { lane = (correct + 1) % item.problem.options.length; kind = 'wrong'; }
      else { lane = null; kind = 'pass'; }
      const out = await c.req('student:answer', { no: n, lane, kind });
      stats.answers++;
      if (!out.ok) { if (out.error !== 'not-playing') stats.errors++; break; }
    }
  }
  return c;
}

(async () => {
  let host = null, hostState = null;
  if (flag('--create') || !code) {
    const r = await fetch(base + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: { level: Number(opt(['--level'], 0)), diff: Number(opt(['--diff'], 0)), duration: Number(opt(['--duration'], 60)) } }) }).then((x) => x.json());
    code = r.code;
    host = new Client(code, (ev, data) => { if (ev === 'host:state') hostState = data; });
    const rs = await host.req('host:restore', { code, hostToken: r.hostToken });
    hostState = rs.data;
    console.log(`room ${code} opened (${R.settingsSummary(hostState.settings)})  ->  ${base}/?room=${code}`);
  }
  console.log(`${N} bots joining room ${code}, accuracy ~${Math.round(ACC * 100)} %`);
  const clients = [];
  for (let i = 0; i < N; i++) { const c = await bot(i, ACC); if (c) clients.push(c); await sleep(40); }
  if (flag('--start') && host) {
    await sleep(500);
    const r = await host.req('host:start', {});
    console.log(r.ok ? 'started' : 'start failed: ' + r.message);
  }
  const t = setInterval(() => {
    const top = hostState ? hostState.players.slice(0, 3).map((p) => `${p.rank}.${p.name} ${p.score}`).join('  ') : '';
    console.log(`bots ${stats.bots}  answers ${stats.answers}  errors ${stats.errors}  ${hostState ? hostState.status : ''}  ${top}`);
    if (hostState && hostState.status === 'ended') { clearInterval(t); console.log('final:', hostState.players.slice(0, 5).map((p) => `${p.rank}.${p.name} ${p.score}`).join(', ')); clients.forEach((c) => c.close()); if (host) host.close(); setTimeout(() => process.exit(0), 300); }
  }, 2000);
})().catch((e) => { console.error(e); process.exit(1); });
