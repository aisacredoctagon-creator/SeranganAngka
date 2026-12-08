/*
 * The teacher: open a room, show the code / QR, set up the game, start it, watch the live scoreboard, end it,
 * see the podium + the full list, play again or close the room.  (Pacuan-Kuda / BeratMana flow.)
 */
(function () {
  const NA = window.NA, R = NA.Room, C = NA.CONFIG, Net = NA.Net, UI = NA.RoomUI, A = NA.Audio;
  const $ = UI.$;

  let conn = null, creds = null, st = null;           // connection, { code, hostToken }, last state from the server
  let deadline = 0;                                    // performance.now() when the current phase ends (countdown / play)
  let tick = 0, lanHost = '', prevStatus = '', shownCode = '', busy = false;
  let confettiFor = '';

  const show = (n) => NA.UI.show(n);
  const views = { lobby: $('host-lobby'), live: $('host-live'), result: $('host-result') };
  function setView(name) {
    for (const [k, el] of Object.entries(views)) el.hidden = k !== name;
    $('screen-host').dataset.view = name;
    $('screen-host').querySelector('.rm-scroll').scrollTop = 0;
  }

  // ---- entering / leaving ------------------------------------------------------------------------------------------
  async function openRoom() {
    if (busy) return;
    if (!Net.canServe) {
      UI.modal({ title: 'Buka lewat server', body: (el) => { el.innerHTML = '<p class="rm-modal-text">Ruang kelas butuh server. Jalankan <b>npm install</b> lalu <b>npm start</b> di folder game, kemudian buka alamat yang tampil di terminal (mis. http://localhost:8123).</p>'; }, actions: [{ label: 'Mengerti', kind: 'primary' }] });
      return;
    }
    const saved = Net.session.host();
    if (saved && saved.code && saved.hostToken) { enter(saved, true); return; }     // a room of mine is still open: carry on with it
    busy = true;
    const btns = document.querySelectorAll('[data-act="host"]');
    const names = [...btns].map((b) => b.querySelector('.choice-name') || b);
    const labels = names.map((n) => n.textContent);
    btns.forEach((b, i) => { b.disabled = true; b.setAttribute('aria-busy', 'true'); names[i].textContent = 'Membuat ruangan…'; });
    try {
      const made = await Net.createRoom(R.DEFAULT_SETTINGS);
      creds = { code: made.code, hostToken: made.hostToken };
      Net.session.setHost(creds);
      enter(creds, false);
    } catch (e) {
      UI.toast(e.message || R.ERROR_TEXT.server, 'bad');
    } finally { busy = false; btns.forEach((b, i) => { b.disabled = false; b.removeAttribute('aria-busy'); names[i].textContent = labels[i]; }); }
  }

  function enter(c, silent) {
    creds = c;
    st = null;
    prevStatus = '';
    shownCode = '';
    show('host');
    setView('lobby');
    paintCode(c.code);
    paintShare();
    paintPlayers([]);
    paintDeck();
    Net.info().then((info) => {
      lanHost = info && info.lan && info.lan[0] ? info.lan[0] : '';
      if (creds) paintShare(true);
    });
    conn = Net.connect(c.code, {
      onStatus: (s) => UI.connection(s),
      onOpen: restore,
      onEvent: (ev, data) => {
        if (ev === 'host:state') apply(data);
        else if (ev === 'host:replaced') {
          leave(false);
          UI.modal({ title: 'Ruangan dibuka di tab lain', body: (el) => { el.innerHTML = '<p class="rm-modal-text">Ruangan ini sekarang dikendalikan dari tab atau perangkat lain.</p>'; }, actions: [{ label: 'Mengerti', kind: 'primary' }] });
        }
      },
    });
    clearInterval(tick);
    tick = setInterval(onTick, 100);
    function restore() {
      conn.request('host:restore', { code: c.code, hostToken: c.hostToken }).then(apply).catch((e) => {
        if (e.code === 'not-found') {
          Net.session.setHost(null);
          leave(false);
          if (silent) UI.toast('Ruangan sebelumnya sudah ditutup. Buat yang baru.'); else UI.toast(e.message, 'bad');
        }
      });
    }
  }

  function leave(toMenu) {
    clearInterval(tick);
    if (conn) { conn.close(); conn = null; }
    creds = null;
    st = null;
    UI.countdown.hide();
    UI.connection('closed');
    UI.closeModal();
    if (toMenu !== false) show('home');
  }

  async function exitRoom() {
    const ok = await UI.confirm({ title: 'Keluar dari ruangan?', text: 'Ruangan akan ditutup dan semua siswa dikeluarkan. Skor yang belum diunduh akan hilang.', ok: 'Tutup Ruangan', cancel: 'Tetap di sini', danger: true });
    if (!ok) return;
    await closeRoom();
  }
  async function closeRoom() {
    try { if (conn) await conn.request('host:close'); } catch (e) { /* the room expires by itself */ }
    Net.session.setHost(null);
    leave(true);
  }

  // ---- applying the state of the room --------------------------------------------------------------------------------
  function apply(s) {
    const was = st;
    st = s;
    deadline = performance.now() + s.remainingMs;
    if (s.code !== shownCode) paintCode(s.code);
    if (s.status !== prevStatus) onPhase(s.status, prevStatus);
    prevStatus = s.status;
    if (s.status === 'lobby') { paintPlayers(s.players); paintDeck(); }
    else if (s.status === 'countdown') { paintPlayers(s.players); }
    else if (s.status === 'playing') paintLive();
    else if (s.status === 'ended') paintResult(was && was.status !== 'ended');
    onTick();
  }

  function onPhase(status, from) {
    if (status === 'lobby') { setView('lobby'); UI.countdown.hide(); confettiFor = ''; }
    else if (status === 'countdown') { setView('lobby'); }
    else if (status === 'playing') { setView('live'); if (from === 'countdown') UI.countdown.go(); }
    else if (status === 'ended') { UI.countdown.hide(); setView('result'); }
    if (status === 'playing') $('live-summary').textContent = st.settings ? R.settingsSummary(st.settings) : '';
  }

  function onTick() {
    if (!st) return;
    const left = deadline - performance.now();
    if (st.status === 'countdown') {
      const n = Math.ceil(left / 1000);
      if (n >= 1) UI.countdown.show(Math.min(n, 3));
    } else if (st.status === 'playing') {
      const t = $('live-time');
      const txt = UI.fmtTime(left);
      if (t.textContent !== txt) t.textContent = txt;
      t.parentElement.classList.toggle('low', left <= 10000);
    }
  }

  // ---- lobby ---------------------------------------------------------------------------------------------------------
  function paintCode(code) {
    shownCode = code;
    $('host-code').textContent = code;
    paintShare(true);
  }
  let shareKey = '';
  function paintShare(force) {
    const code = shownCode || (creds && creds.code) || '';
    if (!code) return;
    const link = Net.joinLink(code, lanHost);
    const key = code + '|' + link;
    if (key === shareKey && !force) return;
    shareKey = key;
    const qr = $('host-qr');
    qr.replaceChildren(NA.qr(link, `Kode QR untuk bergabung ke ruangan ${code}`));
    $('host-site').textContent = link.replace(/^https?:\/\//, '').replace(/\?.*$/, '').replace(/\/$/, '');
    const warn = $('host-warn');
    const onlyHere = Net.isLocalPage && !lanHost;
    warn.hidden = !onlyHere;
    if (onlyHere) warn.textContent = 'Alamat ini hanya bisa dibuka di komputer ini. Sambungkan ke Wi-Fi yang sama dengan siswa, atau pakai alamat server yang bisa diakses mereka.';
  }

  function paintPlayers(players) {
    const grid = $('host-players');
    const list = players.filter((p) => !p.left);
    $('host-count').textContent = String(list.length);
    $('host-empty').hidden = list.length > 0;
    const old = new Map([...grid.children].map((n) => [n.dataset.id, n]));
    list.forEach((p) => {
      let chip = old.get(String(p.id));
      if (!chip) {
        chip = document.createElement('div');
        chip.className = 'chip enter';
        chip.dataset.id = p.id;
        chip.innerHTML = '<span class="chip-av"></span><span class="chip-name"></span>';
        chip.firstChild.appendChild(NA.avatar(p.avatar, 'md'));
        setTimeout(() => chip.classList.remove('enter'), 700);
      }
      old.delete(String(p.id));
      NA.setAvatar(chip.querySelector('.avatar'), p.avatar);
      if (chip.querySelector('.chip-name').textContent !== p.name) chip.querySelector('.chip-name').textContent = p.name;
      chip.classList.toggle('offline', !p.online);
      grid.appendChild(chip);                                         // (moves it to the end only when it was new; order = join order)
    });
    for (const n of old.values()) n.remove();
  }

  function paintDeck() {
    const set = st && st.settings;
    $('host-settings-text').textContent = set ? R.settingsSummary(set) : 'Belum diatur';
    const n = st ? st.players.filter((p) => !p.left).length : 0;
    const start = $('host-start');
    start.disabled = !st || !set || n === 0 || st.status !== 'lobby';
    // With no students yet the list already says "Belum ada siswa", so the hint only speaks when it adds something.
    const hint = $('host-start-hint');
    hint.textContent = !set ? 'Atur permainan dulu sebelum mulai.' : n === 0 ? '' : `${n} siswa siap. Setelah mulai, siswa baru tidak bisa masuk.`;
    hint.hidden = !hint.textContent;
  }

  async function startGame() {
    if (!conn || !st) return;
    const btn = $('host-start');
    btn.disabled = true;
    try { A.init(); await conn.request('host:start'); } catch (e) { UI.toast(e.message, 'bad'); paintDeck(); }
  }

  // ---- settings dialog ---------------------------------------------------------------------------------------------------
  function openSettings() {
    if (!st || st.status !== 'lobby') return;
    const draft = { ...(st.settings || R.DEFAULT_SETTINGS) };
    UI.modal({
      title: 'Atur Permainan', wide: true, className: 'settings',
      body: (el) => {
        const group = (id, label) => `<div class="set-group" role="radiogroup" aria-labelledby="${id}"><div class="set-label" id="${id}">${label}</div><div class="set-opts" data-g="${id}"></div></div>`;
        el.innerHTML = group('set-level', 'Level') + group('set-diff', 'Kecepatan') + group('set-dur', 'Durasi');
        const fill = (id, items, key, make) => {
          const box = el.querySelector(`[data-g="${id}"]`);
          box.innerHTML = '';
          items.forEach((it, i) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'radio');
            make(b, it, i);
            b.addEventListener('click', () => { draft[key] = it.value; refresh(); });
            box.appendChild(b);
          });
        };
        const refresh = () => {
          el.querySelectorAll('.set-opts button').forEach((b) => b.setAttribute('aria-checked', String(String(draft[b.dataset.k]) === b.dataset.v)));
        };
        fill('set-level', C.levels.map((L, i) => ({ value: i, L })), 'level', (b, it, i) => {
          b.className = 'opt opt-level'; b.dataset.k = 'level'; b.dataset.v = i; b.dataset.tone = i % 7;
          const glyph = it.L.glyph || it.L.sample;
          b.innerHTML = `<span class="opt-sym${glyph.includes(' ') && !glyph.includes('{') ? ' multi' : ''}">${NA.fmt.html(glyph)}</span><span class="opt-text"><small>LEVEL ${i + 1}</small>${it.L.name}</span>`;
        });
        fill('set-diff', C.difficulties.map((d, i) => ({ value: i, d })), 'diff', (b, it, i) => {
          b.className = 'opt opt-diff'; b.dataset.k = 'diff'; b.dataset.v = i;
          b.innerHTML = `${NA.icon({ 60: 'half-note', 80: 'eighth-notes', 100: 'sixteenth-notes', 120: 'thirty-second-notes' }[it.d.bpm] || 'eighth-notes', 24)}<span>${it.d.label}</span>`;
        });
        fill('set-dur', R.LIMITS.durations.map((d) => ({ value: d })), 'duration', (b, it) => {
          b.className = 'opt opt-dur'; b.dataset.k = 'duration'; b.dataset.v = it.value;
          b.innerHTML = `<span>${R.durationLabel(it.value)}</span>`;
        });
        refresh();
      },
      actions: [
        {
          label: 'Simpan', kind: 'primary',
          onClick: (api) => {
            conn.request('host:settings', draft).then((set) => { if (st) st.settings = set; paintDeck(); api.close(true); })
              .catch((e) => UI.toast(e.message, 'bad'));
            return false;
          },
        },
        { label: 'Batal', kind: 'outline' },
      ],
    });
  }

  // ---- live scoreboard -------------------------------------------------------------------------------------------------
  const toRow = (p) => ({ key: p.id, rank: p.rank, name: p.name, avatar: p.avatar, score: p.score, correct: p.correct, accuracy: p.accuracy, maxStreak: p.maxStreak, online: p.online && !p.left });
  function paintLive() {
    const rows = st.players.map(toRow);
    UI.renderRankList($('live-board'), rows, { bars: true });
  }
  async function endGame() {
    const ok = await UI.confirm({ title: 'Akhiri permainan?', text: 'Permainan berhenti sekarang untuk semua siswa. Skor saat ini jadi hasil akhir.', ok: 'Akhiri', cancel: 'Lanjutkan', danger: true });
    if (!ok || !conn) return;
    try { await conn.request('host:end'); } catch (e) { UI.toast(e.message, 'bad'); }
  }

  // ---- result ----------------------------------------------------------------------------------------------------------------
  function paintResult(first) {
    const rows = st.players.map(toRow);
    $('hr-title').textContent = R.END_TEXT[st.endReason] || 'Selesai';
    $('hr-sub').textContent = `${st.settings ? R.settingsSummary(st.settings) : ''} • ${rows.length} siswa`;
    UI.podium($('hr-podium'), rows);
    UI.renderRankList($('hr-list'), rows, { still: true });
    $('hr-csv').disabled = rows.length === 0;
    if (first && confettiFor !== st.code + st.endReason) { confettiFor = st.code + st.endReason; UI.confetti($('screen-host')); }
  }

  function downloadCsv() {
    if (!st) return;
    const safe = (v) => {
      let t = String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;                         // a name must never turn into a spreadsheet formula
      return '"' + t.replace(/"/g, '""') + '"';
    };
    const lines = [['Peringkat', 'Nama', 'Skor', 'Benar', 'Terlewat', 'Akurasi (%)', 'Combo Maks']];
    st.players.forEach((p) => lines.push([p.rank, p.name, p.score, p.correct, p.miss, p.accuracy, p.maxStreak]));
    const csv = '﻿' + lines.map((r) => r.map(safe).join(';')).join('\r\n');            // ';' opens neatly in Indonesian Excel
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `hasil-serangan-angka-${st.code}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function playAgain() {
    const b = $('hr-again');
    b.disabled = true;
    try { await conn.request('host:again'); } catch (e) { UI.toast(e.message, 'bad'); } finally { b.disabled = false; }
  }
  async function closeFromResult() {
    const ok = await UI.confirm({ title: 'Tutup ruangan?', text: 'Siswa dikembalikan ke menu dan kode ini tidak bisa dipakai lagi.', ok: 'Tutup Ruangan', cancel: 'Batal', danger: true });
    if (ok) closeRoom();
  }

  // ---- buttons ---------------------------------------------------------------------------------------------------------------
  document.querySelectorAll('[data-act="host"]').forEach((b) => b.addEventListener('click', openRoom));
  $('host-exit').addEventListener('click', exitRoom);
  $('host-settings-btn').addEventListener('click', openSettings);
  $('host-start').addEventListener('click', startGame);
  $('live-end').addEventListener('click', endGame);
  $('hr-csv').addEventListener('click', downloadCsv);
  $('hr-again').addEventListener('click', playAgain);
  $('hr-close').addEventListener('click', closeFromResult);
  $('host-copy').addEventListener('click', async () => {
    if (!shownCode) return;
    const ok = await UI.copy(Net.joinLink(shownCode, lanHost));
    const btn = $('host-copy'), txt = $('host-copy-text');
    if (!ok) { UI.toast('Gagal menyalin. Salin alamat di layar secara manual.', 'bad'); return; }
    btn.classList.add('done');
    txt.textContent = 'Link Tersalin!';
    setTimeout(() => { btn.classList.remove('done'); txt.textContent = 'Salin Link'; }, 1800);
  });

  // a refresh of the page: carry on with the open room (silently gives up when it is gone)
  NA.Host = { resumeIfAny() { const s = Net.session.host(); if (s && s.code && s.hostToken && Net.canServe) enter(s, true); } };
})();
