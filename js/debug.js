/*
 * Debug panel. Only wakes up when the address has ?debug  (e.g. http://localhost:8123/?debug). Toggle with the ` key.
 *   - jump to any screen / overlay
 *   - add test students ("bots") to the open room: they join over a real WebSocket and play the real problems
 */
(function () {
  if (!/[?&]debug(=|&|$)/.test(location.search)) return;
  const NA = window.NA, C = NA.CONFIG, G = NA.Game, Net = NA.Net;
  const $ = (id) => document.getElementById(id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- bots ----------------------------------------------------------------------------------------------------------
  const bots = [];                       // { conn, name, stop }
  let seq = 0;

  function addBot(code, accuracy) {
    const name = `Bot ${++seq}`;
    let state = null, playing = false, dead = false;
    const conn = Net.connect(code, { onEvent: (ev, data) => {
      if (ev !== 'student:state') return;
      state = data;
      if (data.status !== 'playing') playing = false;
      else if (!playing) { playing = true; play(); }
    } });
    const bot = { conn, name, stop() { dead = true; conn.close(); } };
    bots.push(bot);

    async function play() {
      const s = state.settings, sq = new NA.Sequence({ seed: state.seed, levelIdx: s.level });
      const spb = 60 / C.difficulties[s.diff].bpm, every = C.levels[s.level].noteEveryBeats;
      const acc = Math.max(0.05, Math.min(0.99, accuracy + (Math.random() - 0.5) * 0.3));
      for (let n = state.stats.answered; !dead && state.status === 'playing'; n++) {
        await sleep(spb * every * 1000);
        if (dead || state.status !== 'playing') break;
        const p = sq.at(n).problem, r = Math.random();
        let lane = p.correct, kind;
        if (r < acc) kind = ['perfect', 'good', 'good', 'early', 'late'][Math.floor(Math.random() * 5)];
        else if (r < acc + (1 - acc) / 2) { lane = (p.correct + 1) % p.options.length; kind = 'wrong'; }
        else { lane = null; kind = 'pass'; }
        try { await conn.request('student:answer', { no: n, lane, kind }); } catch (e) { break; }
      }
    }

    // the connection may still be opening: retry the join a few times
    (async () => {
      for (let i = 0; i < 20 && !dead; i++) {
        try { state = await conn.request('student:join', { code, name }); return; } catch (e) { if (e.code && e.code !== 'offline') { bot.error = e.message; break; } await sleep(250); }
      }
      if (!dead) bot.error = bot.error || 'gagal gabung';
    })();
  }

  // ---- screens ---------------------------------------------------------------------------------------------------------
  const sampleResults = () => ({
    levelIdx: 0, diffIdx: 0, bpm: 60, gameOver: false, stars: 2, score: 4820, accuracy: 0.8, maxStreak: 7,
    perfect: 9, good: 6, offBeat: 3, miss: 2, correct: 15,
    review: [{ text: '6 + 2 = 8', reason: 'Kamu Menjawab 7' }, { text: '9 + 4 = 13', reason: 'Waktu habis' }],
  });
  const stopGame = () => { try { G.stop(); } catch (e) { /* not running */ } };
  const closeOverlays = () => ['overlay-pause', 'overlay-room-menu', 'overlay-room', 'countdown'].forEach((id) => $(id).classList.remove('open'));
  const go = (name) => () => { stopGame(); NA.UI.show(name); };

  const SCREENS = [
    ['S1', 'Pilih (awal)', go('home')],
    ['S2', 'Menu solo', go('menu')],
    ['S3', 'Main (game)', () => { stopGame(); NA.UI.show('menu'); $('btn-play').click(); }],
    ['S4', 'Hasil', () => { stopGame(); NA.UI.previewResults(sampleResults()); }],
    ['S5', 'Hasil: nyawa habis', () => { stopGame(); NA.UI.previewResults({ ...sampleResults(), gameOver: true, stars: 0, score: 640, accuracy: 0.4, maxStreak: 2, miss: 6 }); }],
    ['S6', 'Gabung (siswa)', go('join')],
    ['S7', 'Tunggu (siswa)', go('wait')],
    ['S8', 'Hasil siswa', go('sresult')],
    ['S9', 'Guru (buat ruangan)', () => { stopGame(); NA.UI.show('home'); document.querySelector('[data-act="host"]').click(); }],
  ];
  const OVERLAYS = [
    ['O1', 'Jeda', () => $('overlay-pause').classList.toggle('open')],
    ['O2', 'Hitung mundur', () => { const c = $('countdown'); c.classList.toggle('open'); $('countdown-num').textContent = '3'; }],
    ['O3', 'Menu ruangan', () => $('overlay-room-menu').classList.toggle('open')],
    ['O0', 'Tutup overlay', closeOverlays],
  ];

  // ---- panel -----------------------------------------------------------------------------------------------------------
  const css = document.createElement('style');
  css.textContent = `
    #dbg{position:fixed;right:8px;bottom:8px;z-index:99999;width:230px;font:12px/1.3 system-ui,sans-serif;color:#222;background:#fffdf5;border:2px solid #222;border-radius:10px;box-shadow:0 4px 0 rgba(0,0,0,.25)}
    #dbg.min .dbg-body{display:none}
    #dbg .dbg-head{display:flex;justify-content:space-between;align-items:center;padding:6px 10px;font-weight:800;cursor:pointer;user-select:none;background:#ffd84d;border-radius:8px 8px 0 0}
    #dbg.min .dbg-head{border-radius:8px}
    #dbg .dbg-body{padding:8px;max-height:70vh;overflow:auto}
    #dbg h4{margin:8px 0 4px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#777}
    #dbg h4:first-child{margin-top:0}
    #dbg .dbg-grid{display:flex;flex-wrap:wrap;gap:4px}
    #dbg button{font:inherit;padding:4px 7px;border:1.5px solid #222;border-radius:6px;background:#fff;cursor:pointer;color:#222}
    #dbg button:hover{background:#eef}
    #dbg label{display:flex;align-items:center;gap:4px;margin:3px 0}
    #dbg input{font:inherit;width:60px;padding:2px 4px;border:1.5px solid #222;border-radius:5px;color:#222;background:#fff}
    #dbg input.code{width:80px;text-transform:uppercase}
    #dbg .dbg-info{margin-top:4px;color:#555}
    #dbg .dbg-code{display:inline-block;min-width:22px;padding:0 3px;margin-right:2px;border-radius:4px;background:#222;color:#ffd84d;font-size:10px;text-align:center}
    #dbg .dbg-state{margin:0 0 6px;padding:4px 6px;border-radius:6px;background:#222;color:#ffd84d;font:700 12px/1.3 ui-monospace,Consolas,monospace;word-break:break-all}
    #dbg-badge{position:fixed;left:8px;bottom:8px;z-index:99999;padding:3px 8px;border-radius:6px;background:#222;color:#ffd84d;font:700 12px/1.3 ui-monospace,Consolas,monospace;pointer-events:none;opacity:.9}
  `;
  document.head.appendChild(css);

  const root = document.createElement('div');
  root.id = 'dbg';
  root.innerHTML = `
    <div class="dbg-head"><span>🐞 Debug</span><span>\`</span></div>
    <div class="dbg-body">
      <div class="dbg-state" data-f="state"></div>
      <label>Kode <input data-f="go" placeholder="S6 lalu Enter" style="width:120px"></label>
      <h4>Lompat layar</h4><div class="dbg-grid" data-g="screens"></div>
      <h4>Overlay</h4><div class="dbg-grid" data-g="overlays"></div>
      <h4>Bot</h4>
      <label>Kode <input class="code" data-f="code" maxlength="6" placeholder="auto"></label>
      <label>Jumlah <input type="number" data-f="n" value="5" min="1" max="60"></label>
      <label>Akurasi <input type="number" data-f="acc" value="0.75" min="0.05" max="0.99" step="0.05"></label>
      <div class="dbg-grid"><button data-a="add">Tambah bot</button><button data-a="clear">Hapus semua</button></div>
      <div class="dbg-info" data-f="info"></div>
    </div>`;
  document.body.appendChild(root);
  ['keydown', 'keyup', 'keypress'].forEach((t) => root.addEventListener(t, (e) => e.stopPropagation()));

  const fill = (sel, list) => list.forEach(([code, label, fn]) => {
    const b = document.createElement('button'); b.innerHTML = `<b class="dbg-code">${code}</b> ${label}`; b.dataset.code = code; b.addEventListener('click', fn);
    root.querySelector(`[data-g="${sel}"]`).appendChild(b);
  });
  fill('screens', SCREENS);
  fill('overlays', OVERLAYS);

  const f = (k) => root.querySelector(`[data-f="${k}"]`);
  const currentCode = () => {
    const h = Net.session.host(), s = Net.session.student();
    return (f('code').value || (h && h.code) || (s && s.code) || '').trim().toUpperCase();
  };
  const paintInfo = () => {
    const bad = bots.filter((b) => b.error);
    f('info').textContent = `${bots.length} bot` + (bad.length ? ` (${bad.length} gagal: ${bad[0].error})` : '') + ` · kode: ${currentCode() || '-'}`;
  };
  root.addEventListener('click', async (e) => {
    const a = e.target.dataset && e.target.dataset.a;
    if (a === 'add') {
      const code = currentCode();
      if (!code) { f('info').textContent = 'Buat ruangan dulu (Guru) atau isi kode.'; return; }
      const n = Math.max(1, Math.min(60 - bots.length, Number(f('n').value) || 1)), acc = Number(f('acc').value) || 0.75;
      for (let i = 0; i < n; i++) { addBot(code, acc); await sleep(40); }
    }
    if (a === 'clear') { bots.splice(0).forEach((b) => b.stop()); seq = 0; }
    paintInfo();
  });
  setInterval(paintInfo, 1000);
  paintInfo();

  const head = root.querySelector('.dbg-head');
  const toggle = () => root.classList.toggle('min');
  head.addEventListener('click', toggle);
  window.addEventListener('keydown', (e) => { if (e.key === '`' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName || '')) toggle(); });
  // ---- state codes: say "S6" or "S9.2" instead of describing a screen ------------------------------------------------------
  const ALL = [...SCREENS, ...OVERLAYS];
  const jump = (code) => { const hit = ALL.find((x) => x[0].toLowerCase() === String(code).trim().toLowerCase()); if (hit) hit[2](); return !!hit; };
  const SCREEN_CODE = { 'screen-home': 'S1', 'screen-menu': 'S2', 'screen-game': 'S3', 'screen-join': 'S6', 'screen-wait': 'S7', 'screen-sresult': 'S8' };
  function currentState() {
    const scr = document.querySelector('.screen.active');
    const id = scr ? scr.id : '-';
    let code = SCREEN_CODE[id] || '?';
    if (id === 'screen-results') code = $('res-title').textContent.includes('Nyawa') ? 'S5' : 'S4';
    if (id === 'screen-host') code = 'S9.' + (!$('host-live').hidden ? '2' : !$('host-result').hidden ? '3' : '1');   // 1 lobi, 2 papan langsung, 3 hasil
    if (id === 'screen-game' && $('screen-game').classList.contains('room')) code = 'S3.r';
    const ov = [['overlay-pause', 'O1'], ['countdown', 'O2'], ['overlay-room-menu', 'O3'], ['overlay-room', 'O4']].filter(([i]) => $(i).classList.contains('open')).map((x) => x[1]);
    return { code, id, ov, text: code + (ov.length ? ' + ' + ov.join(' + ') : '') };
  }
  const badge = document.createElement('div');
  badge.id = 'dbg-badge';
  document.body.appendChild(badge);
  const paintState = () => { const st = currentState(); badge.textContent = st.text; badge.title = st.id + (st.ov.length ? ' + ' + st.ov.join(', ') : '') + ' · ' + innerWidth + '×' + innerHeight; const h = root.querySelector('[data-f="state"]'); if (h) h.textContent = st.text + '  (' + st.id + ') ' + innerWidth + '×' + innerHeight; };
  setInterval(paintState, 250);
  paintState();
  const goInput = root.querySelector('[data-f="go"]');
  goInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { goInput.style.borderColor = jump(goInput.value) ? '#2a2' : '#d22'; } });
  NA.Debug = { addBot, bots, jump, state: currentState, screens: SCREENS.map((s) => s[0] + ' ' + s[1]) };
})();
