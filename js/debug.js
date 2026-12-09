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

  // ---- fake room data (no server needed) ---------------------------------------------------------------------------------
  const NAMES = ['Budi', 'Siti', 'Andi Pratama Putra', 'Dewi', 'Rizky', 'Ayu', 'Fajar', 'Lestari', 'Bagus', 'Nina', 'Yoga', 'Tiara', 'Eko', 'Wulan'];
  const people = () => NAMES.map((name, i) => ({ id: i + 1, name, online: i !== 3 }));
  const rows = () => NAMES.map((name, i) => ({ key: i + 1, rank: i + 1, name, avatar: null, score: 3000 - i * 170, correct: 20 - i, accuracy: 0.9 - i * 0.04, maxStreak: 9 - (i % 5), online: i !== 3, me: i === 2 }));
  const hostView = (v) => { stopGame(); NA.UI.show('host'); ['lobby', 'live', 'result'].forEach((k) => { $('host-' + k).hidden = k !== v; }); $('screen-host').dataset.view = v; };
  const hostLobby = (n) => {
    hostView('lobby');
    const P = people().slice(0, n), g = $('host-players');
    $('host-code').textContent = 'MWQXFF'; $('host-count').textContent = P.length; $('host-empty').hidden = P.length > 0;
    $('host-settings-text').textContent = 'Penjumlahan • 60 BPM • 2 menit'; $('host-summary').hidden = false; $('host-settings-btn').hidden = true;
    g.innerHTML = '';
    P.forEach((p) => { const c = document.createElement('div'); c.className = 'chip' + (p.online ? '' : ' offline'); c.innerHTML = '<span class="chip-av"></span><span class="chip-name"></span>'; c.firstChild.appendChild(NA.avatar(null, 'md')); c.querySelector('.chip-name').textContent = p.name; g.appendChild(c); });
    $('host-start').disabled = !P.length;
  };
  const hostLive = () => { hostView('live'); $('live-summary').textContent = 'Penjumlahan • 60 BPM • 2 menit'; $('live-time').textContent = '1:23'; NA.RoomUI.renderRankList($('live-board'), rows(), { bars: true, still: true }); };
  // the teacher's final screen, painted by the same components host.js uses. 'six' = the picture of the reference (ties 1,1,3,3,3,3)
  const resultRows = (kind) => {
    const sets = {
      six: [['Budi', 45, 1], ['Ani', 45, 1], ['Fajar', 15, 3], ['Gita', 15, 3], ['Dewi', 15, 3], ['Eko', 15, 3]],
      one: [['Budi', 45, 1]],
      two: [['Budi', 45, 1], ['Ani', 45, 1]],
      three: [['Budi', 45, 1], ['Ani', 45, 1], ['Fajar', 45, 1]],
      forty: Array.from({ length: 40 }, (_, i) => [i === 2 ? 'Nama Lima Belas' : i === 5 ? 'Andi Pratama Putra Wijaya' : 'Siswa ' + (i + 1), 3000 - i * 45, i + 1]),
    };
    return sets[kind || 'six'].map(([name, score, rank], i) => ({ key: i + 1, rank, name, avatar: null, score }));
  };
  const hostResult = (kind) => { hostView('result'); $('hr-sub').textContent = NA.Room.END_TEXT.host; const r = resultRows(kind); NA.RoomUI.result.podium.render(r); NA.RoomUI.result.list.render(r); $('hr-csv').disabled = !r.length; };
  const studentResult = () => { stopGame(); NA.UI.show('sresult'); NA.RoomUI.podium($('sr-podium'), rows()); NA.RoomUI.renderRankList($('sr-list'), rows(), { still: true }); $('sr-name').textContent = 'Budi'; $('sr-rank-num').textContent = '3'; $('sr-rank-of').textContent = '14'; };
  const studentWait = (alone) => { stopGame(); NA.UI.show('wait'); $('wait-name').textContent = 'Halo, Budi!'; const f = $('wait-friends'); f.hidden = false; f.innerHTML = alone ? '<span class="friends-text">Kamu yang pertama masuk!</span>' : '<span class="friends-text">Ada 13 teman di sini</span>'; };
  const roomGame = () => {                                // the student's game inside a room (HUD with time + rank)
    stopGame(); closeOverlays();
    $('screen-game').classList.add('room'); $('room-hud').hidden = false; NA.UI.show('game');
    $('rh-time').textContent = '1:23'; $('rh-rank').textContent = '3'; $('rh-count').textContent = '14';
    G.startRoom({ levelIdx: 0, diffIdx: 0, seq: new NA.Sequence({ seed: 1234, levelIdx: 0 }), stats: null, startIndex: 0, onJudge: () => {} });
  };
  const joinError = (key) => { stopGame(); NA.UI.show('join'); const e = $('join-error'); e.hidden = false; e.textContent = NA.Room.ERROR_TEXT[key] || key; };

  const SCREENS = [
    ['S1', 'Pilih (awal)', go('home')],
    ['S2', 'Menu solo', go('menu')],
    ['S3', 'Main solo (game)', () => { stopGame(); $('screen-game').classList.remove('room'); $('room-hud').hidden = true; NA.UI.show('menu'); $('btn-play').click(); }],
    ['S3.r', 'Main di ruangan (siswa)', roomGame],
    ['S4', 'Hasil', () => { stopGame(); NA.UI.previewResults(sampleResults()); }],
    ['S5', 'Hasil: nyawa habis', () => { stopGame(); NA.UI.previewResults({ ...sampleResults(), gameOver: true, stars: 0, score: 640, accuracy: 0.4, maxStreak: 2, miss: 6 }); }],
    ['S6', 'Gabung (siswa)', go('join')],
    ['S6.e', 'Gabung: kode salah', () => joinError('not-found')],
    ['S7', 'Tunggu (siswa)', () => studentWait(true)],
    ['S7.2', 'Tunggu: ada teman', () => studentWait(false)],
    ['S8', 'Hasil siswa', studentResult],
    ['S9', 'Guru: buat ruangan (asli)', () => { stopGame(); NA.UI.show('home'); document.querySelector('[data-act="host"]').click(); }],
    ['S9.1', 'Guru: lobi + siswa', () => hostLobby(14)],
    ['S9.0', 'Guru: lobi kosong', () => hostLobby(0)],
    ['S9.2', 'Guru: papan langsung', hostLive],
    ['S9.3', 'Guru: hasil (6 siswa, seri)', () => hostResult('six')],
    ['S9.3a', 'Guru: hasil, 1 siswa', () => hostResult('one')],
    ['S9.3b', 'Guru: hasil, 2 seri juara 1', () => hostResult('two')],
    ['S9.3c', 'Guru: hasil, 3 seri semua', () => hostResult('three')],
    ['S9.3d', 'Guru: hasil, 40 siswa', () => hostResult('forty')],
  ];
  const OVERLAYS = [
    ['O1', 'Jeda', () => $('overlay-pause').classList.toggle('open')],
    ['O2', 'Hitung mundur', () => { const c = $('countdown'); c.classList.toggle('open'); $('countdown-num').textContent = '3'; }],
    ['O3', 'Menu ruangan', () => $('overlay-room-menu').classList.toggle('open')],
    ['O4', 'Dialog (contoh)', () => NA.RoomUI.modal({ title: 'Contoh Dialog', body: (el) => { el.innerHTML = '<p class="rm-modal-text">Isi dialog contoh.</p>'; }, actions: [{ label: 'Oke', kind: 'primary' }, { label: 'Batal', kind: 'outline' }] })],
    ['O5', 'Cara main', () => NA.RoomUI.howTo()],
    ['O6', 'Toast', () => NA.RoomUI.toast('Pesan contoh', 'bad')],
    ['O7', 'Banner koneksi putus', () => { const b = $('rm-conn'); b.className = 'rm-conn'; b.innerHTML = NA.icon('wifi-off', 18) + '<span>Koneksi terputus. Menyambung kembali…</span>'; b.hidden = !b.hidden; }],
    ['O8', 'Banner error', () => { const b = $('error-banner'); b.hidden = !b.hidden; b.textContent = 'Terjadi kesalahan: contoh  (tekan F12 untuk detail)'; }],
    ['O0', 'Tutup overlay', () => { closeOverlays(); try { NA.RoomUI.closeModal(); } catch (e) { /* none open */ } $('rm-conn').hidden = true; $('error-banner').hidden = true; }],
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
