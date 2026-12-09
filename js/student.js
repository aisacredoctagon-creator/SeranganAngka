/*
 * The student: join with a code + name, pick a character in the waiting room, the shared 3-2-1, play the room's
 * problems (every answer is reported to the server, which keeps the score), then see the rank + podium.
 */
(function () {
  const NA = window.NA, R = NA.Room, C = NA.CONFIG, Net = NA.Net, UI = NA.RoomUI, A = NA.Audio, G = NA.Game;
  const $ = UI.$;
  const show = (n) => NA.UI.show(n);

  let conn = null, sess = null, st = null;           // connection, { code, token }, last state from the server
  let joined = false;                                 // joined at least once on this connection object
  let deadline = 0;                                   // performance.now() when the current phase ends
  let phase = 'none';                                 // none | join | wait | play | result
  let tick = 0, tab = 'animal', playing = false, starting = false, prepared = '';
  let outbox = [], flushing = false, mine = null, rankNow = 0, countNow = 0, resultTimer = 0, askedResult = false;

  // ---- the join form -----------------------------------------------------------------------------------------------
  const codeInput = $('join-code'), nameInput = $('join-name'), errBox = $('join-error'), goBtn = $('join-go');
  function setError(msg, field) {
    errBox.hidden = !msg;
    errBox.textContent = msg || '';
    codeInput.setAttribute('aria-invalid', String(field === 'code'));
    nameInput.setAttribute('aria-invalid', String(field === 'name'));
    if (field) (field === 'code' ? codeInput : nameInput).focus();
  }
  function openJoin(code) {
    leave(false);
    phase = 'join';
    const prefs = Net.session.prefs();
    codeInput.value = R.normalizeCode(code || '');
    nameInput.value = prefs.name || '';
    setError('');
    goBtn.disabled = false;
    goBtn.textContent = 'Masuk';
    show('join');
    // Only a pointer device gets the cursor placed for it; on a phone the keyboard would jump up the moment the screen opens.
    if (matchMedia('(hover: hover)').matches) setTimeout(() => (codeInput.value ? nameInput : codeInput).focus({ preventScroll: true }), 120);
  }
  // Where the keyboard does not resize the layout (iOS Safari), keep the focused field in view.
  for (const el of [codeInput, nameInput]) el.addEventListener('focus', () => setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300));
  codeInput.addEventListener('input', () => { const v = R.normalizeCode(codeInput.value); if (v !== codeInput.value) codeInput.value = v; setError(''); if (v.length === 6 && !nameInput.value) nameInput.focus(); });
  nameInput.addEventListener('input', () => setError(''));
  $('join-back').addEventListener('click', () => { leave(false); phase = 'none'; show('home'); });
  document.querySelectorAll('[data-act="join"]').forEach((b) => b.addEventListener('click', () => openJoin()));
  $('join-form').addEventListener('submit', (e) => { e.preventDefault(); submitJoin(); });

  async function submitJoin() {
    const code = R.normalizeCode(codeInput.value);
    const name = R.cleanName(nameInput.value);
    if (!R.isCode(code)) return setError('Kode ruangan terdiri dari 6 huruf atau angka.', 'code');
    if (!name) return setError(R.ERROR_TEXT['name-empty'], 'name');
    if (R.isRudeName(name)) return setError(R.ERROR_TEXT['name-rude'], 'name');
    if (!Net.canServe) return setError('Buka game lewat alamat server dari gurumu, bukan dari berkas.');
    setError('');
    goBtn.disabled = true;
    goBtn.textContent = 'Memasuki…';
    A.init();                                           // inside the tap, so the browser lets the song play later
    const old = Net.session.student();
    try {
      await connect(code, { name, token: old && old.code === code ? old.token : undefined });
    } catch (e) {
      leave(false);
      goBtn.disabled = false;
      goBtn.textContent = 'Masuk';
      setError(e.message || R.ERROR_TEXT.server, e.code === 'name-taken' || e.code === 'name-rude' || e.code === 'name-empty' ? 'name' : 'code');
    }
  }

  // ---- connection ------------------------------------------------------------------------------------------------------
  // First call: resolves with the first state (or rejects with the reason). Later (reconnect) the same join is repeated
  // with the token, so a lost connection never loses the place in the room.
  function connect(code, first) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (fn, v) => { if (!settled) { settled = true; fn(v); } };
      conn = Net.connect(code, {
        onStatus: (s) => { if (joined) UI.connection(s); },
        onEvent: onEvent,
        onOpen: () => {
          const prefs = Net.session.prefs();
          const data = joined || first.token ? { code, token: sess ? sess.token : first.token, name: first.name || (st && st.me.name) || prefs.name || '' }
            : { code, name: first.name, avatar: prefs.avatar };
          conn.request('student:join', data).then((s) => {
            sess = { code, token: s.token };
            Net.session.setStudent(sess);
            if (first.name) Net.session.setPrefs({ name: first.name });
            const again = joined;
            joined = true;
            apply(s, again);
            settle(resolve, s);
            flush();
          }).catch((e) => {
            if (!settled) return settle(reject, e);
            if (e.code === 'not-found' || e.code === 'locked') { serverGone(e.code === 'locked' ? R.ERROR_TEXT.locked : 'Ruangan sudah ditutup.'); }
          });
        },
      });
      setTimeout(() => settle(reject, Net.offlineError()), 9000);
    });
  }

  function onEvent(ev, data) {
    if (ev === 'student:state') apply(data, true);
    else if (ev === 'student:tick') {
      deadline = performance.now() + data.remainingMs;
      setRank(data.rank, data.count);
    } else if (ev === 'closed') serverGone('Guru menutup ruangan.');
  }

  function serverGone(msg) {
    const wasPlaying = G.isRoom();
    leave(true);
    if (wasPlaying) G.finishRoom();
    UI.modal({ title: 'Ruangan ditutup', body: (el) => { el.innerHTML = `<p class="rm-modal-text">${UI.esc(msg)}</p>`; }, actions: [{ label: 'Balik Menu', kind: 'primary' }] });
  }

  function leave(toMenu) {
    clearInterval(tick);
    clearTimeout(resultTimer);
    if (conn) { conn.close(); conn = null; }
    sess = null; st = null; joined = false; playing = false; starting = false; outbox = []; flushing = false; prepared = ''; askedResult = false;
    G.inputLocked = false;
    UI.countdown.hide();
    UI.connection('closed');
    UI.closeModal();
    $('overlay-room-menu').classList.remove('open');
    $('screen-game').classList.remove('room');
    $('room-hud').hidden = true;
    if (G.isRoom()) G.finishRoom();
    if (toMenu) { phase = 'none'; Net.session.setStudent(null); show('home'); }
  }

  async function leaveRoom() {
    const wasPlaying = G.isRoom();
    const ok = await UI.confirm({ title: 'Keluar dari ruangan?', text: wasPlaying ? 'Permainan sedang berjalan. Kalau keluar, kamu tidak bisa ikut lagi di putaran ini.' : 'Kamu bisa masuk lagi dengan kode yang sama selama permainan belum dimulai.', ok: 'Keluar', cancel: 'Tetap di sini', danger: true });
    if (!ok) return;
    try { if (conn) await conn.request('student:leave'); } catch (e) { /* the server drops us anyway */ }
    leave(true);
  }
  $('wait-leave').addEventListener('click', leaveRoom);
  $('rmm-leave').addEventListener('click', leaveRoom);
  $('sr-leave').addEventListener('click', async () => { try { if (conn) await conn.request('student:leave'); } catch (e) { /* ignore */ } leave(true); });
  $('wait-help').addEventListener('click', () => UI.howTo());

  // ---- state -----------------------------------------------------------------------------------------------------------
  function apply(s, again) {
    const was = st ? st.status : '';
    const hadBoard = !!(st && st.board);
    st = s;
    mine = s.stats;
    deadline = performance.now() + s.remainingMs;
    setRank(s.rank, s.count);
    clearInterval(tick);
    tick = setInterval(onTick, 100);
    preload();

    if (s.status === 'lobby') {
      if (playing) { G.finishRoom(); playing = false; $('screen-game').classList.remove('room'); }
      UI.countdown.hide();
      $('overlay-room-menu').classList.remove('open');
      G.inputLocked = false;
      clearTimeout(resultTimer);
      askedResult = false;
      paintWait();
      if (phase !== 'wait') { phase = 'wait'; show('wait'); if (was === 'ended') UI.toast('Guru membuka permainan baru'); }
    } else if (s.status === 'countdown') {
      paintWait();
      if (phase !== 'wait') { phase = 'wait'; show('wait'); }
      onTick();
    } else if (s.status === 'playing') {
      if (!playing && !starting) begin();
    } else if (s.status === 'ended') {
      finishToResult(!hadBoard);
    }
  }

  const levelBpm = () => NA.bpmFor(st.settings.level, st.settings.diff);
  function preload() {                                  // start loading the song as soon as the game is known
    if (!st || !st.settings) return;
    const key = `${st.settings.level}|${st.settings.diff}`;
    if (prepared === key) return;
    prepared = key;
    try { A.init(); A.prepare(st.settings.level, levelBpm()); } catch (e) { /* the game still runs without the file */ }
  }

  function onTick() {
    if (!st) return;
    const left = deadline - performance.now();
    if (st.status === 'countdown') {
      const n = Math.ceil(left / 1000);
      paintWaitStatus();
      if (n >= 1) UI.countdown.show(Math.min(n, 3));
      else if (!playing && !starting) begin();                       // 0: everybody starts together, no waiting for the message
    } else if (st.status === 'playing' && playing) {
      $('rh-time').textContent = UI.fmtTime(left);
      $('rh-time').parentElement.classList.toggle('low', left <= 10000);
      if (left <= 0) timeUp();
    }
  }

  // ---- waiting room ---------------------------------------------------------------------------------------------------------
  function paintWait() {
    const me = st.me;
    $('wait-name').textContent = `Halo, ${me.name}!`;
    const hero = $('wait-avatar');
    if (!hero.firstChild) hero.appendChild(NA.avatar(me.avatar, 'hero', true));
    const before = hero.firstChild.dataset.avatar;
    NA.setAvatar(hero.firstChild, me.avatar);
    if (before && before !== hero.firstChild.dataset.avatar) { hero.classList.remove('pop'); void hero.offsetWidth; hero.classList.add('pop'); }
    const code = sess ? sess.code : '------';
    if ($('wait-code').textContent !== code) $('wait-code').textContent = code;
    paintWaitStatus();
    paintFriends();
    paintPicker();
  }

  // the status line under the picker: "Menunggu guru memulai" + dots, or the countdown (the big number is the game's own overlay)
  function paintWaitStatus() {
    const counting = st.status === 'countdown';
    const text = counting ? `Permainan dimulai dalam ${Math.max(1, Math.ceil((deadline - performance.now()) / 1000))}…` : 'Menunggu guru memulai';
    const label = $('wait-status').firstElementChild;
    if (label.textContent !== text) label.textContent = text;
    $('wait-status').lastElementChild.hidden = counting;
  }

  // friends row: avatars are kept and updated in place (no rebuild); hidden when there are no friends
  function paintFriends() {
    const box = $('wait-friends'), stack = box.firstElementChild, more = box.lastElementChild;
    const others = Math.max(0, (st.count || 1) - 1);
    const shown = (st.friends || []).slice(0, others);
    const rest = Math.max(0, others - shown.length);
    shown.forEach((f, i) => {
      if (stack.children[i]) NA.setAvatar(stack.children[i], f);
      else stack.appendChild(NA.avatar(f, 'sm'));
    });
    while (stack.children.length > shown.length) stack.lastElementChild.remove();
    stack.hidden = shown.length === 0;
    const text = rest > 0 ? `+${rest} Teman` : '';
    if (more.textContent !== text) more.textContent = text;
    more.hidden = rest === 0;
    box.hidden = shown.length === 0 && rest === 0;
  }

  function paintPicker() {
    const grid = $('pick-grid'), me = st.me;
    const locked = st.status !== 'lobby';
    const items = tab === 'animal' ? R.ANIMALS : R.ACCESSORIES;
    const key = `${tab}|${me.avatar.animal}|${me.avatar.accessory}|${locked}`;
    if (grid.dataset.key === key) return;
    grid.dataset.key = key;
    $('tab-animal').setAttribute('aria-selected', String(tab === 'animal'));
    $('tab-accessory').setAttribute('aria-selected', String(tab === 'accessory'));
    grid.setAttribute('aria-labelledby', `tab-${tab}`);
    grid.innerHTML = '';
    items.forEach((id) => {
      const spec = tab === 'animal' ? { animal: id, accessory: me.avatar.accessory } : { animal: me.avatar.animal, accessory: id };
      const on = (tab === 'animal' ? me.avatar.animal : me.avatar.accessory) === id;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pick-cell' + (on ? ' on' : '') + (id === 'none' ? ' none' : '');
      b.disabled = locked;
      b.setAttribute('aria-pressed', String(on));
      b.setAttribute('aria-label', tab === 'animal' ? R.ANIMAL_LABEL[id] : R.ACCESSORY_LABEL[id]);
      b.title = tab === 'animal' ? R.ANIMAL_LABEL[id] : R.ACCESSORY_LABEL[id];
      if (id === 'none') b.innerHTML = `<span class="pick-none">${NA.icon('ban', 28)}</span>`;
      else b.appendChild(NA.avatar(id === 'none' ? spec : spec, 'md'));
      b.addEventListener('click', () => choose(spec));
      grid.appendChild(b);
    });
  }
  document.querySelectorAll('.pick-tab').forEach((t) => t.addEventListener('click', () => { tab = t.dataset.tab; if (st) { $('pick-grid').dataset.key = ''; paintPicker(); } }));

  async function choose(spec) {
    if (!st || st.status !== 'lobby' || R.sameAvatar(spec, st.me.avatar)) return;
    const prev = st.me.avatar;
    st.me.avatar = spec;                                           // at once; the server confirms (or we go back)
    paintWait();
    try {
      await conn.request('student:avatar', spec);
      Net.session.setPrefs({ avatar: spec });
    } catch (e) {
      if (st) { st.me.avatar = prev; paintWait(); }
      UI.toast(e.message, 'bad');
    }
  }

  // ---- playing -----------------------------------------------------------------------------------------------------------------
  async function begin() {
    if (!st || !st.settings || playing || starting) return;
    starting = true;
    if (st.status === 'countdown') { deadline += st.settings.duration * 1000; st.status = 'playing'; }     // the countdown reached 0: from here on the clock runs to the end of the game
    const run = async () => {
      const { level, diff } = st.settings;
      await Promise.race([Promise.all([A.prepare(level, NA.bpmFor(level, diff)), A.ready(1500)]), new Promise((r) => setTimeout(r, 1500))]);
      if (!st || st.status === 'ended' || st.status === 'lobby') { starting = false; return; }
      phase = 'play';
      playing = true;
      starting = false;
      UI.countdown.go();
      $('screen-game').classList.add('room');
      $('room-hud').hidden = false;
      show('game');
      setRank(rankNow, countNow);
      G.startRoom({
        levelIdx: level, diffIdx: diff,
        seq: new NA.Sequence({ seed: st.seed, levelIdx: level }),
        stats: st.stats.answered ? st.stats : null,
        startIndex: st.stats.answered || 0,
        onJudge: report,
      });
      onTick();
    };
    // coming back into a running game by reloading the page: audio may need a tap first
    if (st.status === 'playing' && !A.isRunning()) {
      starting = false;
      UI.modal({
        title: 'Lanjut main?', dismissible: false, body: (el) => { el.innerHTML = '<p class="rm-modal-text">Ketuk tombol untuk melanjutkan permainan. Waktu terus berjalan.</p>'; },
        actions: [{ label: 'Lanjut Main', kind: 'primary', onClick: () => { A.init(); starting = true; run(); } }],
      });
      return;
    }
    run();
  }

  function setRank(rank, count) {
    rankNow = rank || rankNow;
    countNow = count || countNow;
    $('rh-rank').textContent = rankNow ? String(rankNow) : '-';
    $('rh-count').textContent = countNow ? String(countNow) : '-';
  }

  // every judged problem goes to the server, in order; a lost connection only delays them
  function report(ev) { outbox.push(ev); flush(); }
  async function flush() {
    if (flushing) return;
    flushing = true;
    try {
      while (outbox.length && conn) {
        const ev = outbox[0];
        try {
          const res = await conn.request('student:answer', ev);
          outbox.shift();
          if (res.stale) {                                       // the server already has it (or is further): continue from its count
            const have = res.stats.answered;
            outbox = outbox.filter((o) => o.no >= have);
          } else mine = res.stats;
          setRank(res.rank, res.count);
        } catch (e) {
          if (e.code === 'offline') { await new Promise((r) => setTimeout(r, 700)); if (!conn) break; continue; }   // keep it, try again
          if (e.code === 'not-playing') { outbox = []; break; }
          outbox.shift();                                         // a bad request will never succeed
        }
      }
    } finally { flushing = false; }
  }

  function timeUp() {
    if (!playing) return;
    playing = false;
    G.finishRoom(true);
    $('screen-game').classList.remove('room');
    $('room-hud').hidden = true;
    $('overlay-room-menu').classList.remove('open');
    G.inputLocked = false;
    st.status = 'ended';
    st.endReason = st.endReason || 'time';
    paintResult(false);
    show('sresult');
    phase = 'result';
    clearTimeout(resultTimer);
    resultTimer = setTimeout(askResult, 3500);                    // the server normally sends the final board by itself
  }
  async function askResult() {
    if (!conn || (st && st.board) || askedResult) return;
    askedResult = true;
    try { const s = await conn.request('student:join', { code: sess.code, token: sess.token, name: st.me.name }); if (s.status === 'ended' || s.status === 'lobby') apply(s, true); } catch (e) { /* the next state event will do it */ }
  }

  function finishToResult(fresh) {
    if (playing) { playing = false; G.finishRoom(true); }
    starting = false;
    G.inputLocked = false;
    UI.countdown.hide();
    $('overlay-room-menu').classList.remove('open');
    $('screen-game').classList.remove('room');
    $('room-hud').hidden = true;
    paintResult(fresh);
    if (phase !== 'result' || !$('screen-sresult').classList.contains('active')) { phase = 'result'; show('sresult'); }
  }

  // ---- result ----------------------------------------------------------------------------------------------------------------------
  const OVER_TITLE = { time: 'Waktu Habis!', host: 'Permainan Selesai', 'all-left': 'Permainan Selesai' };
  const podium = UI.createHostPodium($('sr-podium'));       // the same podium as the teacher's, built once
  UI.studentResult = { podium };                            // the debug panel paints through the same instance
  function paintResult(first) {
    const s = st, board = s.board;
    const title = OVER_TITLE[s.endReason] || 'Permainan Selesai';
    if ($('sr-title').textContent !== title) $('sr-title').textContent = title;
    const final = !!board;
    $('sr-rank-num').textContent = final && s.rank ? String(s.rank) : '…';
    $('sr-rank-of').textContent = final ? String(s.count) : '…';
    $('sr-rank').dataset.state = final ? 'final' : 'wait';
    $('sr-wait').textContent = final ? 'Menunggu guru: bisa main lagi atau menutup ruangan.' : 'Menghitung hasil akhir…';
    if (!board) { $('sr-podium').hidden = true; $('sr-rest').hidden = true; $('sr-list').replaceChildren(); podium.reset(); return; }
    const rows = board.map((b) => ({ key: b.name, rank: b.rank, name: b.name, avatar: b.avatar, score: b.score, correct: b.correct, accuracy: b.accuracy, maxStreak: b.maxStreak }));
    $('sr-podium').hidden = false;
    podium.render(rows, s.me.name);
    const rest = rows.slice(3);                                // ranks 4+; the first three are on the podium
    $('sr-rest').hidden = rest.length === 0;
    UI.renderRankList($('sr-list'), rest, { meKey: s.me.name, still: true });
    if (first && s.rank && s.rank <= 3) UI.confetti($('screen-sresult'));
  }

  // ---- menu inside the game ------------------------------------------------------------------------------------------------------
  const menu = $('overlay-room-menu');
  function toggleMenu(open) {
    const next = open === undefined ? !menu.classList.contains('open') : open;
    menu.classList.toggle('open', next);
    G.inputLocked = next;
    if (next) setTimeout(() => $('rmm-resume').focus({ preventScroll: true }), 30);
  }
  G.onRoomMenu = () => { if (!UI.hasModal()) toggleMenu(); };
  $('rmm-resume').addEventListener('click', () => toggleMenu(false));
  menu.addEventListener('pointerdown', (e) => { if (e.target === menu) toggleMenu(false); });

  // ---- start-up: a link with ?room=CODE, or a refresh in the middle of a room --------------------------------------------------------
  const params = new URLSearchParams(location.search);
  const linkCode = R.normalizeCode(params.get('room') || '');
  const saved = Net.session.student();
  if (params.has('join') || R.isCode(linkCode)) {
    if (saved && R.isCode(linkCode) && saved.code === linkCode && Net.canServe) {
      phase = 'join';
      show('join');
      connect(saved.code, { token: saved.token, name: '' }).catch(() => { Net.session.setStudent(null); openJoin(linkCode); });
    } else { if (saved) Net.session.setStudent(null); openJoin(linkCode); }
  } else if (saved && Net.canServe) {
    connect(saved.code, { token: saved.token, name: '' }).catch(() => { Net.session.setStudent(null); leave(false); show('home'); });
  } else if (NA.Host) NA.Host.resumeIfAny();
})();
