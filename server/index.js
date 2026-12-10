/*
 * Serangan Angka: one small Node server that
 *   - serves the game (index.html, css/, js/, assets/),
 *   - creates rooms:   POST /api/rooms  {settings?}  ->  { code, hostToken }
 *   - runs the rooms over WebSocket:   /ws?room=CODE   (JSON messages, see server/room.js)
 *   - answers GET /healthz and GET /api/info (the LAN address, so a teacher on "localhost" can show a QR that phones can open)
 *
 *   npm start            (PORT, HOST: environment variables; default 8123 on all interfaces)
 *
 * Rooms live in memory only: a restart closes every room. Run ONE instance.
 */
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const NA = require('./shared');
const { Room } = require('./room');

const R = NA.Room;
const ROOT = path.join(__dirname, '..');
const PORT = Number(process.env.PORT) || 8123;
const HOST = process.env.HOST || '0.0.0.0';
const MAX_ROOMS = 500;
const IDLE_CLOSE_MS = 2 * 60 * 60 * 1000;     // a room nobody touched for 2 hours is closed
const CREATE_PER_MIN = 20;                    // rooms one IP may create per minute

/* ---------------- rooms ---------------- */
const rooms = new Map();
function newCode() {
  for (let i = 0; i < 50; i++) {
    let code = '';
    for (let k = 0; k < R.CODE_LENGTH; k++) code += R.CODE_ALPHABET[crypto.randomInt(R.CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  throw new Error('no free room code');
}
function createRoom(settings) {
  const room = new Room(newCode(), R.isValidSettings(settings) ? R.canonicalSettings(settings) : null);
  rooms.set(room.code, room);
  return room;
}
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.closed || now - room.lastActive > IDLE_CLOSE_MS) {
      room.close();
      for (const c of [...room.conns.values()]) c.close();
      rooms.delete(code);
      continue;
    }
    try { room.tick(now); } catch (e) { console.error(`[room ${code}] tick`, e); }
  }
}, 250).unref();

/* ---------------- HTTP ---------------- */
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.ico': 'image/x-icon',
};
const PUBLIC = ['css', 'js', 'assets', 'vendor', 'tests'];       // folders that may be served (never server/, .git, ...)
const PUBLIC_FILES = new Set(['index.html', 'favicon.svg', 'manifest.webmanifest']);

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors }); res.end(JSON.stringify(body)); };

const hits = new Map();       // ip -> [timestamps] of room creations
function allowCreate(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= CREATE_PER_MIN) { hits.set(ip, list); return false; }
  list.push(now);
  hits.set(ip, list);
  return true;
}
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  }
  return out;
}

function readBody(req, limit = 4096) {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (d) => { s += d; if (s.length > limit) { req.destroy(); resolve(null); } });
    req.on('end', () => resolve(s));
    req.on('error', () => resolve(null));
  });
}

function serveStatic(req, res) {
  let p;
  try { p = decodeURIComponent(req.url.split('?')[0]); } catch { res.writeHead(400); return res.end(); }
  if (p === '/') p = '/index.html';
  const rel = path.normalize(p).replace(/^[/\\]+/, '');
  const top = rel.split(/[/\\]/)[0];
  if (!(PUBLIC_FILES.has(rel) || PUBLIC.includes(top))) { res.writeHead(404); return res.end('Not found'); }
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });   // phones always get the newest files (a stale student page is worse than a few KB)
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (url === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', ...cors }); return res.end('ok'); }
  if (url === '/api/info') return json(res, 200, { lan: lanAddresses(), port: PORT, rooms: rooms.size });
  if (url === '/api/rooms' && req.method === 'POST') {
    if (!allowCreate(clientIp(req))) return json(res, 429, { error: 'rate', message: R.ERROR_TEXT.rate });
    if (rooms.size >= MAX_ROOMS) return json(res, 503, { error: 'server', message: R.ERROR_TEXT.server });
    const body = await readBody(req);
    let settings = null;
    try { settings = body ? JSON.parse(body).settings : null; } catch { /* no settings: the teacher sets them in the lobby */ }
    const room = createRoom(settings);
    return json(res, 200, { code: room.code, hostToken: room.hostToken });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res);
});

/* ---------------- WebSocket ---------------- */
const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
let connSeq = 0;
server.on('upgrade', (req, socket, head) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname !== '/ws') { socket.destroy(); return; }
  const code = R.normalizeCode(u.searchParams.get('room') || '');
  wss.handleUpgrade(req, socket, head, (ws) => {
    const room = rooms.get(code);
    const conn = { id: `c${++connSeq}`, send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, close: () => ws.close() };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    if (!room || room.closed) {
      // unknown room: answer every request with "not found" so the browser shows the right message
      ws.on('message', (raw) => {
        try { const r = JSON.parse(String(raw)); conn.send({ t: 'res', id: r.id, ok: false, error: 'not-found', message: R.ERROR_TEXT['not-found'] }); } catch { /* ignore */ }
      });
      return;
    }
    room.connect(conn);
    ws.on('message', (raw) => room.receive(conn, String(raw)));
    ws.on('close', () => room.disconnect(conn));
    ws.on('error', () => room.disconnect(conn));
  });
});
setInterval(() => {                   // drop connections that stopped answering (phone in a pocket, wifi gone)
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 20000).unref();

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`Serangan Angka on http://localhost:${PORT}`);
    for (const ip of lanAddresses()) console.log(`  same Wi-Fi (phones): http://${ip}:${PORT}`);
  });
}
module.exports = { server, rooms, createRoom };
