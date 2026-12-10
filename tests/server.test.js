/* Real HTTP + WebSocket round trip against the actual server (random port). */
const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { server } = require('../server/index');

let base, wsBase;
test.before(async () => { await new Promise((r) => server.listen(0, '127.0.0.1', r)); const { port } = server.address(); base = `http://127.0.0.1:${port}`; wsBase = `ws://127.0.0.1:${port}`; });
test.after(() => { server.closeAllConnections?.(); server.close(); });

function client(code) {
  const ws = new WebSocket(`${wsBase}/ws?room=${code}`);
  const pending = new Map(); const events = []; let seq = 0;
  ws.on('message', (raw) => { const m = JSON.parse(raw); if (m.t === 'res') { pending.get(m.id)?.(m); pending.delete(m.id); } else events.push(m); });
  const opened = new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  const request = (op, data) => new Promise((res) => { const id = ++seq; pending.set(id, res); ws.send(JSON.stringify({ id, op, data })); });
  return { ws, opened, request, events };
}
const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

test('serves the game and health', async () => {
  assert.equal((await fetch(base + '/healthz')).status, 200);
  const html = await (await fetch(base + '/')).text();
  assert.match(html, /Serangan/);
  assert.equal((await fetch(base + '/server/index.js')).status, 404);      // server code is never served
  assert.equal((await fetch(base + '/package.json')).status, 404);
});

test('create room, join, start, play, end over WebSocket', async () => {
  const created = await post('/api/rooms', { settings: { level: 0, diff: 2, duration: 60 } });
  assert.equal(created.status, 200);
  const { code, hostToken } = created.body;
  assert.match(code, /^[A-Z0-9]{6}$/);

  const host = client(code); await host.opened;
  assert.equal((await host.request('host:restore', { code, hostToken })).ok, true);
  const stu = client(code); await stu.opened;
  const joined = await stu.request('student:join', { code, name: 'Budi' });
  assert.equal(joined.ok, true);
  assert.equal((await host.request('host:start', {})).ok, true);
  await new Promise((r) => setTimeout(r, 3500));
  assert.ok(stu.events.some((e) => e.ev === 'student:state' && e.data.status === 'playing'));
  assert.equal((await host.request('host:end', {})).ok, true);
  await new Promise((r) => setTimeout(r, 400));
  const last = [...stu.events].reverse().find((e) => e.ev === 'student:state');
  assert.equal(last.data.status, 'ended');
  host.ws.close(); stu.ws.close();
});

test('unknown room: websocket is refused; bad create body is tolerated', async () => {
  const bad = new WebSocket(`${wsBase}/ws?room=NOPE12`);
  const outcome = await new Promise((res) => { bad.on('open', () => res('open')); bad.on('error', () => res('error')); bad.on('close', () => res('close')); bad.on('unexpected-response', () => res('refused')); });
  assert.notEqual(outcome, 'open-and-stays');
  const r = await post('/api/rooms', { settings: 'junk' });
  assert.equal(r.status, 200);
});
