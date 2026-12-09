#!/usr/bin/env node
/*
 * UI verification without extra dependencies: drives the installed Chrome over the DevTools protocol (using the `ws` package the
 * project already has).  Needs the server running (npm start / npm run dev) and Chrome or Edge installed.
 *
 *   node scripts/verify-ui.js screens     screenshot of every screen x viewport into audit-screens/, plus console errors
 *   node scripts/verify-ui.js multi       1 teacher + 3 students in separate browser contexts: wrong code, name taken, full room,
 *                                         student leaves, game running (locked), teacher closes the room
 *   node scripts/verify-ui.js             both
 *
 * Environment: BASE (default http://localhost:8123), CHROME (path to chrome.exe / msedge.exe).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const BASE = process.env.BASE || 'http://localhost:8123';
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => fs.existsSync(p));
const OUT = path.join(__dirname, '..', 'audit-screens');
const PORT = 9333;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------------- DevTools plumbing
const getJson = (url) => new Promise((res, rej) => http.get(url, (r) => { let b = ''; r.on('data', (d) => (b += d)); r.on('end', () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } }); }).on('error', rej));

class Browser {
  async start() {
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sa-verify-'));
    this.proc = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${this.dir}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
    let info;
    for (let i = 0; i < 50 && !info; i++) { try { info = await getJson(`http://127.0.0.1:${PORT}/json/version`); } catch (e) { await sleep(200); } }
    if (!info) throw new Error('Chrome did not start');
    this.ws = new WebSocket(info.webSocketDebuggerUrl);
    await new Promise((r) => this.ws.once('open', r));
    this.id = 0; this.pending = new Map(); this.handlers = new Map();
    this.ws.on('message', (m) => {
      const d = JSON.parse(m);
      if (d.id && this.pending.has(d.id)) { const { res, rej } = this.pending.get(d.id); this.pending.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result); }
      else if (d.method && this.handlers.has(d.sessionId)) this.handlers.get(d.sessionId)(d.method, d.params);
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params, sessionId })); });
  }
  async page(name, errors) {
    const { browserContextId } = await this.send('Target.createBrowserContext');         // own storage: teacher and students do not share localStorage
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const p = new Page(this, sessionId, name, errors);
    await p.init();
    return p;
  }
  async stop() { try { await this.send('Browser.close'); } catch (e) { /* closing */ } try { this.proc.kill(); } catch (e) { /* gone */ } await sleep(300); try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch (e) { /* locked on Windows: leave it to the OS temp cleanup */ } }
}

class Page {
  constructor(b, sessionId, name, errors) { this.b = b; this.s = sessionId; this.name = name; this.errors = errors; }
  async init() {
    this.b.handlers.set(this.s, (m, p) => {
      if (m === 'Runtime.exceptionThrown') this.errors.push(`${this.name}: ${p.exceptionDetails.exception ? p.exceptionDetails.exception.description : p.exceptionDetails.text}`.split('\n')[0]);
      if (m === 'Runtime.consoleAPICalled' && p.type === 'error') this.errors.push(`${this.name}: console.error ${p.args.map((a) => a.value || a.description || '').join(' ')}`.slice(0, 200));
      if (m === 'Log.entryAdded' && p.entry.level === 'error' && !/favicon/.test(p.entry.url || '')) this.errors.push(`${this.name}: ${p.entry.text} ${p.entry.url || ''}`.slice(0, 200));
    });
    for (const m of ['Page.enable', 'Runtime.enable', 'Log.enable']) await this.b.send(m, {}, this.s);
  }
  cmd(m, p) { return this.b.send(m, p, this.s); }
  async size(w, h) {
    const mobile = w < 900;
    await this.cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    if (mobile) await this.cmd('Emulation.setTouchEmulationEnabled', { enabled: true });
  }
  async go(url) { await this.cmd('Page.navigate', { url }); await sleep(900); await this.ev('document.fonts.ready.then(() => 1)'); }
  async ev(expr) {
    const r = await this.cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text).split('\n')[0]);
    return r.result.value;
  }
  async shot(file) { fs.mkdirSync(path.dirname(file), { recursive: true }); const r = await this.cmd('Page.captureScreenshot', { format: 'jpeg', quality: 72 }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); }
  async waitFor(expr, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await this.ev(expr)) return true; } catch (e) { /* page still loading */ } await sleep(150); } return false; }
}

// ------------------------------------------------------------------------------------------------------------- screens
const people = Array.from({ length: 14 }, (_, i) => ({ id: i + 1, name: ['Budi', 'Siti', 'Andi Pratama Putra', 'Dewi', 'Rizky', 'Ayu', 'Fajar', 'Lestari', 'Bagus', 'Nina', 'Yoga', 'Tiara', 'Eko', 'Wulan'][i], score: 3000 - i * 170, correct: 20 - i, accuracy: 0.9 - i * 0.04, maxStreak: 9 - (i % 5), online: i !== 3, rank: i + 1 }));
const ROWS = JSON.stringify(people.map((p) => ({ key: p.id, rank: p.rank, name: p.name, avatar: null, score: p.score, correct: p.correct, accuracy: p.accuracy, maxStreak: p.maxStreak, online: p.online, me: p.id === 3 })));
const PEOPLE = JSON.stringify(people);
const RES = (over) => JSON.stringify({ levelIdx: 2, diffIdx: 1, bpm: 80, gameOver: false, stars: 2, score: 4820, accuracy: 0.8, maxStreak: 7, perfect: 9, good: 6, offBeat: 3, miss: 2, correct: 15, review: [{ text: '6 + 2 = 8', reason: 'Kamu menjawab 7' }, { text: '9 + 4 = 13', reason: 'Waktu habis' }], ...over });
const hostView = (v) => `(() => { NA.UI.show('host'); for (const id of ['host-lobby','host-live','host-result']) document.getElementById(id).hidden = id !== 'host-${v}'; })()`;
const STATES = {
  '01-pilih': 'NA.UI.show("home")',
  '02-menu-solo': 'NA.UI.show("menu")',
  '03-game': 'NA.UI.show("menu"), document.getElementById("btn-play").click(), new Promise(r => setTimeout(r, 3800))',
  '04-jeda': 'NA.UI.show("menu"), document.getElementById("overlay-pause").classList.add("open")',
  '05-hasil': `NA.UI.previewResults(${RES({})})`,
  '06-hasil-nyawa-habis': `NA.UI.previewResults(${RES({ gameOver: true, stars: 0, score: 640, accuracy: 0.4, miss: 6, review: [] })})`,
  '07-gabung': 'NA.UI.show("join")',
  '08-gabung-galat': 'NA.UI.show("join"), (() => { const e = document.getElementById("join-error"); e.hidden = false; e.textContent = NA.Room.ERROR_TEXT["not-found"]; })()',
  '09-tunggu': 'NA.UI.show("wait"), (() => { document.getElementById("wait-name").textContent = "Halo, Budi!"; const f = document.getElementById("wait-friends"); f.hidden = false; f.innerHTML = "<span class=friends-text>Kamu yang pertama masuk!</span>"; })()',
  '10-guru-lobi': `(() => { ${hostView('lobby')}; const d = document, P = ${PEOPLE}; d.getElementById('host-code').textContent = 'MWQXFF'; d.getElementById('host-count').textContent = P.length; d.getElementById('host-empty').hidden = true; d.getElementById('host-settings-text').textContent = 'Penjumlahan • 60 BPM • 2 menit'; d.getElementById('host-summary').hidden = false; d.getElementById('host-settings-btn').hidden = true; const g = d.getElementById('host-players'); g.innerHTML = ''; P.forEach((p) => { const c = d.createElement('div'); c.className = 'chip' + (p.online ? '' : ' offline'); c.innerHTML = '<span class=chip-av></span><span class=chip-name></span>'; c.firstChild.appendChild(NA.avatar(null, 'md')); c.querySelector('.chip-name').textContent = p.name; g.appendChild(c); }); d.getElementById('host-start').disabled = false; })()`,
  '11-guru-lobi-kosong': `(() => { ${hostView('lobby')}; const d = document; d.getElementById('host-code').textContent = 'MWQXFF'; d.getElementById('host-players').innerHTML = ''; d.getElementById('host-empty').hidden = false; d.getElementById('host-count').textContent = '0'; d.getElementById('host-summary').hidden = true; d.getElementById('host-settings-btn').hidden = false; d.getElementById('host-start').disabled = true; })()`,
  '12-guru-langsung': `(() => { ${hostView('live')}; document.getElementById('live-summary').textContent = 'Penjumlahan • 60 BPM • 2 menit'; document.getElementById('live-time').textContent = '1:23'; NA.RoomUI.renderRankList(document.getElementById('live-board'), ${ROWS}, { bars: true, still: true }); })()`,
  '13-guru-hasil': `(() => { ${hostView('result')}; const R = [['Budi', 45, 1], ['Ani', 45, 1], ['Fajar', 15, 3], ['Gita', 15, 3], ['Dewi', 15, 3], ['Eko', 15, 3]].map(([name, score, rank], i) => ({ key: i + 1, rank, name, avatar: null, score })); document.getElementById('hr-sub').textContent = NA.Room.END_TEXT.host; NA.RoomUI.result.podium.render(R); NA.RoomUI.result.list.render(R); })()`,
  '14-hasil-siswa': `(() => { NA.UI.show('sresult'); NA.RoomUI.podium(document.getElementById('sr-podium'), ${ROWS}); NA.RoomUI.renderRankList(document.getElementById('sr-list'), ${ROWS}, { still: true }); document.getElementById('sr-name').textContent = 'Budi'; document.getElementById('sr-rank-num').textContent = '3'; document.getElementById('sr-rank-of').textContent = '14'; })()`,
  '15-menu-ruangan': 'NA.UI.show("menu"), document.getElementById("overlay-room-menu").classList.add("open")',
  '16-hitung-mundur': 'NA.UI.show("menu"), document.getElementById("countdown").classList.add("open"), document.getElementById("countdown-num").textContent = "3"',
  '17-cara-main': 'NA.UI.show("menu"), NA.RoomUI.howTo()',
};
const VIEWPORTS = [['hp-360x640', 360, 640], ['hp-390x844', 390, 844], ['hp-landscape-844x390', 844, 390], ['tablet-768x1024', 768, 1024], ['tablet-landscape-1024x768', 1024, 768], ['laptop-1366x768', 1366, 768], ['desktop-1920x1080', 1920, 1080]];
const RESET = `(async () => { try { NA.Game.stop(); } catch (e) {} for (const id of ['overlay-pause','overlay-room-menu','overlay-room','countdown']) document.getElementById(id).classList.remove('open'); try { NA.RoomUI.closeModal(); } catch (e) {} localStorage.removeItem('sa.host'); })()`;

async function screens(b, errors) {
  const results = [];
  for (const [vp, w, h] of VIEWPORTS) {
    const p = await b.page(vp, errors);
    await p.size(w, h);
    await p.go(BASE + '/');
    for (const [name, expr] of Object.entries(STATES)) {
      await p.ev(RESET);
      await p.ev(expr);
      await sleep(550);
      const m = await p.ev('({ ov: document.documentElement.scrollWidth > innerWidth + 1, active: (document.querySelector(".screen.active") || {}).id })');
      await p.shot(path.join(OUT, vp, `${name}.jpg`));
      results.push({ vp, name, ...m });
    }
  }
  const overflow = results.filter((r) => r.ov);
  console.log(`screens: ${results.length} screenshots in audit-screens/, horizontal overflow in ${overflow.length}`);
  overflow.forEach((r) => console.log(`  overflow ${r.vp}/${r.name}`));
}

// ------------------------------------------------------------------------------------------------------------ multiplayer
const checks = [];
const check = (name, ok, detail) => { checks.push({ name, ok }); console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${name}${detail ? ' - ' + detail : ''}`); };
const clickText = (sel, text) => `(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.trim().startsWith(${JSON.stringify(text)})); if (b) b.click(); return !!b; })()`;
const fillJoin = (code, name) => `(() => { const c = document.getElementById('join-code'), n = document.getElementById('join-name'); c.value = ${JSON.stringify(code)}; c.dispatchEvent(new Event('input', { bubbles: true })); n.value = ${JSON.stringify(name)}; n.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('join-go').click(); })()`;
const errText = "(document.getElementById('join-error') || {}).hidden === false ? document.getElementById('join-error').textContent : ''";
const modalText = "(document.querySelector('#overlay-room.open .rm-modal') || {}).textContent || ''";

async function multi(b, errors) {
  const dir = path.join(OUT, 'multiplayer');
  const mk = async (name, w = 390, h = 844) => { const p = await b.page(name, errors); await p.size(w, h); await p.go(BASE + '/'); return p; };
  const host = await mk('guru', 1366, 768), s1 = await mk('siswa1'), s2 = await mk('siswa2'), s3 = await mk('siswa3');

  console.log('guru membuka ruangan');
  await host.ev(clickText('.choice', 'Buat Ruangan'));
  check('guru: layar lobi tampil', await host.waitFor("document.querySelector('.screen.active').id === 'screen-host'"));
  await host.waitFor("/^[A-Z0-9]{6}$/.test(document.getElementById('host-code').textContent.trim())");
  const code = (await host.ev("document.getElementById('host-code').textContent.trim()"));
  check('guru: kode 6 karakter', /^[A-Z0-9]{6}$/.test(code), code);

  console.log('kode salah / input tidak valid');
  await s1.ev(clickText('.choice', 'Gabung Ruangan'));
  await s1.waitFor("document.querySelector('.screen.active').id === 'screen-join'");
  await s1.ev(fillJoin('ZZZZZZ', 'Budi')); await s1.waitFor(`${errText}`);
  const e1 = await s1.ev(errText); check('siswa: kode salah menampilkan pesan', /tidak ditemukan/i.test(e1), e1);
  await s1.shot(path.join(dir, '01-kode-salah.jpg'));
  await s1.ev(fillJoin('AB', 'Budi')); const e2 = await s1.ev(errText); check('siswa: kode terlalu pendek ditolak', /6 huruf/i.test(e2), e2);
  await s1.ev(fillJoin(code, '')); const e3 = await s1.ev(errText); check('siswa: nama kosong ditolak', /nama/i.test(e3), e3);

  console.log('dua siswa masuk');
  await s1.ev(fillJoin(code, 'Budi'));
  check('siswa 1 masuk ruang tunggu', await s1.waitFor("document.querySelector('.screen.active').id === 'screen-wait'"));
  await s2.ev(clickText('.choice', 'Gabung Ruangan')); await s2.waitFor("document.querySelector('.screen.active').id === 'screen-join'");
  await s2.ev(fillJoin(code, 'Siti'));
  check('siswa 2 masuk ruang tunggu', await s2.waitFor("document.querySelector('.screen.active').id === 'screen-wait'"));
  check('guru melihat 2 siswa', await host.waitFor("document.getElementById('host-count').textContent.trim() === '2'"));
  await s3.ev(clickText('.choice', 'Gabung Ruangan')); await s3.waitFor("document.querySelector('.screen.active').id === 'screen-join'");
  await s3.ev(fillJoin(code, 'budi')); await s3.waitFor(errText);
  const e4 = await s3.ev(errText); check('siswa 3: nama kembar ditolak', /sudah dipakai/i.test(e4), e4);
  await host.shot(path.join(dir, '02-guru-2-siswa.jpg')); await s1.shot(path.join(dir, '03-siswa-tunggu.jpg'));

  console.log('siswa keluar');
  await s2.ev(clickText('#wait-leave', '')); await sleep(300);
  await s2.ev(`(() => { const b = document.querySelector('#overlay-room.open .rm-modal-actions button:not(.outline)'); if (b) b.click(); })()`);
  check('siswa 2 kembali ke layar Pilih', await s2.waitFor("document.querySelector('.screen.active').id === 'screen-home'"));
  check('guru melihat 1 siswa setelah siswa keluar', await host.waitFor("document.getElementById('host-count').textContent.trim() === '1'"));

  console.log('permainan berjalan (ruangan terkunci)');
  await host.ev("document.getElementById('host-start').click()");
  check('siswa 1 masuk layar game', await s1.waitFor("document.querySelector('.screen.active').id === 'screen-game'", 12000));
  check('guru melihat papan langsung', await host.waitFor("!document.getElementById('host-live').hidden", 12000));
  await sleep(1500);
  await s3.ev(fillJoin(code, 'Rizky')); await s3.waitFor(errText);
  const e5 = await s3.ev(errText); check('siswa 3: ruangan terkunci saat game berjalan', /sudah dimulai/i.test(e5), e5);
  await s1.shot(path.join(dir, '04-siswa-main.jpg')); await host.shot(path.join(dir, '05-guru-langsung.jpg'));

  console.log('guru menutup ruangan');
  await host.ev(clickText('#host-exit', '')); await sleep(300);
  await host.ev(`(() => { const b = document.querySelector('#overlay-room.open .rm-modal-actions button:not(.outline)'); if (b) b.click(); })()`);
  check('guru kembali ke layar Pilih', await host.waitFor("document.querySelector('.screen.active').id === 'screen-home'"));
  const closed = await s1.waitFor(`document.querySelector('.screen.active').id !== 'screen-game' && document.querySelector('.screen.active').id !== 'screen-wait'`, 8000);
  const sShown = await s1.ev("document.querySelector('.screen.active').id + ' | ' + ((document.querySelector('#overlay-room.open .rm-modal') || {}).textContent || '').slice(0, 80)");
  check('siswa 1 keluar dari game saat guru menutup ruangan', closed, sShown);
  await s1.shot(path.join(dir, '06-siswa-ruangan-ditutup.jpg'));

  console.log('ruangan penuh (200 bot)');
  await host.ev(clickText('.choice', 'Buat Ruangan'));
  await host.waitFor(`/^[A-Z0-9]{6}$/.test(document.getElementById('host-code').textContent.trim()) && document.getElementById('host-code').textContent.trim() !== '${code}'`);   // the old code stays in the DOM until the new room paints
  const code2 = await host.ev("document.getElementById('host-code').textContent.trim()"); if (process.env.DEBUG_BOTS) console.log('code2', code2);
  const bots = [0, 1, 2, 3].map((i) => spawn(process.execPath, [path.join(__dirname, '..', 'server', 'bots.js'), code2, '-n', '50', '--prefix', 'B' + 'ABCD'[i], '-u', BASE, '--speed', '4'], { stdio: process.env.DEBUG_BOTS ? 'inherit' : 'ignore' }));
  const full = await host.waitFor("Number(document.getElementById('host-count').textContent) >= 200", 40000);
  check('200 bot masuk', full, await host.ev("document.getElementById('host-count').textContent"));
  await s3.ev(clickText('.choice', 'Gabung Ruangan')).catch(() => {});
  await s3.ev("NA.UI.show('home')"); await s3.ev(clickText('.choice', 'Gabung Ruangan')); await s3.waitFor("document.querySelector('.screen.active').id === 'screen-join'");
  await s3.ev(fillJoin(code2, 'Terakhir')); await s3.waitFor(errText);
  const e6 = await s3.ev(errText); check('siswa: ruangan penuh ditolak', /penuh/i.test(e6), e6);
  await s3.shot(path.join(dir, '07-ruangan-penuh.jpg'));
  bots.forEach((x) => x.kill());
  await host.ev(clickText('#host-exit', '')); await sleep(300);
  await host.ev(`(() => { const b = document.querySelector('#overlay-room.open .rm-modal-actions button:not(.outline)'); if (b) b.click(); })()`);

  const bad = checks.filter((c) => !c.ok);
  console.log(`multi: ${checks.length - bad.length}/${checks.length} lolos`);
}

module.exports = { Browser, Page, STATES, PEOPLE, BASE, sleep };

if (require.main === module) (async () => {
  const mode = process.argv[2] || 'all';
  if (!CHROME) { console.error('Chrome/Edge not found: set CHROME'); process.exit(2); }
  const errors = [];
  const b = new Browser();
  await b.start();
  try {
    if (mode === 'all' || mode === 'screens') await screens(b, errors);
    if (mode === 'all' || mode === 'multi') await multi(b, errors);
  } finally { await b.stop(); }
  const uniq = [...new Set(errors)];
  console.log(`console errors: ${uniq.length}`);
  uniq.slice(0, 15).forEach((e) => console.log('  ' + e));
  process.exit(uniq.length || checks.some((c) => !c.ok) ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
