#!/usr/bin/env node
/*
 * Before/after screenshots + measurements for the corner buttons (S1 Pilih, S2 Menu solo, S9 Guru lobi).
 *   node scripts/shoot-layout.js <label>      -> audit-screens/layout-<label>/<viewport>/<state>.jpg + a measurement table
 * Needs the server running (see verify-ui.js).
 */
const path = require('path');
const { Browser, STATES, sleep } = require('./verify-ui.js');
const label = process.argv[2] || 'after';
const OUT = path.join(__dirname, '..', 'audit-screens', 'layout-' + label);
const BIG = '(() => { const P = Array.from({ length: 40 }, (_, i) => ({ id: i, name: "Siswa nomor " + (i + 1), online: true })); const d = document, g = d.getElementById("host-players"); g.innerHTML = ""; P.forEach((p) => { const c = d.createElement("div"); c.className = "chip"; c.innerHTML = "<span class=chip-av></span><span class=chip-name></span>"; c.firstChild.appendChild(NA.avatar(null, "md")); c.querySelector(".chip-name").textContent = p.name; g.appendChild(c); }); d.getElementById("host-count").textContent = P.length; d.getElementById("host-empty").hidden = true; d.getElementById("host-start").disabled = false; d.getElementById("host-summary").hidden = false; d.getElementById("host-settings-btn").hidden = true; })()';
const CASES = [
  ['s1', 'home', ['1920x1080', '1366x768', '1280x720', '390x844', '360x640']],
  ['s2', 'menu', ['1920x1080', '1366x768', '1280x720', '390x844', '360x640', '844x390']],
  ['s9-kosong', 'host-empty', ['1280x600', '1280x500', '1920x1080', '1366x768', '1280x720']],
  ['s9-ramai', 'host-many', ['1280x600', '1280x500', '1920x1080', '1366x768', '1280x720']],
];
const MEASURE = `(() => {
  const r = (sel) => { const e = document.querySelector(sel); if (!e || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const b = e.getBoundingClientRect(); return { x: +b.x.toFixed(1), y: +b.y.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
  const sc = document.scrollingElement;
  return {
    snd: r('.screen.active .snd-btn'), back: r('.screen.active .icon-back'), exit: r('#host-exit'), hs: r('.screen.active .hs-pill'),
    atur: r('#host-settings-btn'), mulai: r('#host-start'), qr: r('#host-qr'),
    pageScroll: sc.scrollHeight - innerHeight, pageScrollX: sc.scrollWidth - innerWidth,
    inner: [...document.querySelectorAll('.screen.active *')].filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.id || e.className).slice(0, 4),
  };
})()`;
(async () => {
  const errors = []; const b = new Browser(); await b.start(); const rows = [];
  try {
    for (const [name, state, sizes] of CASES) {
      for (const sz of sizes) {
        const [w, h] = sz.split('x').map(Number);
        const p = await b.page(`${name}-${sz}`, errors);
        await p.size(w, h); await p.go('http://localhost:8123/');
        await p.ev("localStorage.removeItem('sa.host')");
        if (state === 'home') await p.ev(STATES['01-pilih']);
        else if (state === 'menu') await p.ev(STATES['02-menu-solo']);
        else {
          await p.ev(STATES['11-guru-lobi-kosong']);
          if (state === 'host-many') await p.ev(BIG);
        }
        await sleep(1500);
        const m = await p.ev(MEASURE);
        await p.shot(path.join(OUT, sz, name + '.jpg'));
        rows.push({ name, sz, ...m });
      }
    }
  } finally { await b.stop(); }
  console.log(JSON.stringify(rows, null, 0).replace(/\},\{"name"/g, '},\n{"name"'));
  console.log('console errors:', [...new Set(errors)].length);
})();
