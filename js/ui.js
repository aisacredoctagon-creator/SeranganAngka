/*
 * Menu, results screen, overlays, saving, and touch/gesture hygiene.
 */
(function () {
  const NA = window.NA, C = NA.CONFIG, A = NA.Audio, G = NA.Game;
  const $ = (id) => document.getElementById(id);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];

  // ---- URL options (handy for testing / teachers) ---------------------------
  const q = new URLSearchParams(location.search);
  if (['3', '4', '5'].includes(q.get('lanes'))) C.laneOverride = +q.get('lanes');   // force lane count in every level

  $$('[data-icon]').forEach((n) => { n.innerHTML = NA.icon(n.dataset.icon, +n.dataset.size || 24); });

  // ---- Save data --------------------------------------------------------------
  const KEY = 'serangan-angka.v1';
  const save = { best: {}, level: 0, diff: 0, vol: {}, mute: {} };
  try { Object.assign(save, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* private mode */ }
  if (save.v !== 2) { save.v = 2; save.diff = 0; delete save.movement; }       // v2: new speed list; the Gerakan choice is no longer remembered
  // Sound settings. The panel has two sliders: Musik, and Efek = the melody you play AND the sound effects together
  // (two audio buses, one control). Older saves stored melody / sfx separately: the sfx value is used for Efek.
  const CHANNELS = [
    { id: 'music', label: 'Musik', icon: 'music', buses: ['music'] },
    { id: 'fx',    label: 'Efek',  icon: 'sparkles', buses: ['melody', 'sfx'] },     // (the menu button is a speaker: a different symbol)
  ];
  save.vol = save.vol || {};
  save.mute = save.mute || {};
  if (typeof save.vol.music !== 'number') save.vol.music = NA.MUSIC.volumeDefaults.music;
  if (typeof save.vol.fx !== 'number') save.vol.fx = typeof save.vol.sfx === 'number' ? save.vol.sfx : NA.MUSIC.volumeDefaults.sfx;
  if (typeof save.mute.music !== 'boolean') save.mute.music = false;
  if (typeof save.mute.fx !== 'boolean') save.mute.fx = !!save.mute.sfx;
  if (save.sfx === false) save.mute.fx = true;
  if (save.music === false) save.mute.music = true;
  delete save.sfx;
  delete save.music;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* ignore */ } };

  const highScore = () => Math.max(0, ...Object.values(save.best));
  if (!(save.level >= 0 && save.level < C.levels.length)) save.level = 0;
  save.diff = Math.min(save.diff, C.difficulties.length - 1);
  // the 120 BPM speed opens after one finished level (or with ?unlock=all)
  const isLocked = (d) => !!d.locked && !save.hardOpen && q.get('unlock') !== 'all';
  if (isLocked(C.difficulties[save.diff])) save.diff = 0;

  // Movement mode: always starts as Halus ('smooth', the config default) - the menu switch is for this visit only; ?mode=step for testing
  const MODES = ['smooth', 'step'];
  const urlMode = q.get('mode');
  if (MODES.includes(urlMode)) C.movementMode = urlMode;

  // ---- Screens ----------------------------------------------------------------
  function show(name) {
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${name}`));
    document.body.classList.toggle('playing', name === 'game');          // hides the decorative background while playing
    $('overlay-pause').classList.remove('open');
    $('overlay-room-menu').classList.remove('open');
    $('countdown').classList.remove('open');
    $('screen-game').classList.remove('paused');
    if (name === 'menu') renderMenu();
    syncMusic();
  }
  function syncMusic() { if (onMenuScreen()) startMenuMusic(); else A.menuMusic(false); }

  // ---- Menu -------------------------------------------------------------------
  // The menu BGM starts as soon as the browser lets audio run (first click / key press) and stops when a game starts.
  let launching = false;
  // the menu BGM plays on the home and menu screens and carries on through the room screens before a game (join, the teacher's lobby and final result; silent only while the game is live)
  const onMenuScreen = () => ['menu', 'home', 'join'].some((n) => $('screen-' + n).classList.contains('active')) ||
    ($('screen-host').classList.contains('active') && $('screen-host').dataset.view !== 'live');
  function startMenuMusic() {
    if (launching) return;
    A.ready(1500).then((ok) => {
      if (ok && !launching && onMenuScreen()) { A.menuTempo(NA.bpmFor(save.level, save.diff)); A.menuMusic(true); }
    });
  }
  // hover + click sounds for every button of a screen (hover only for a real pointer, not for touch);
  // the buttons that start a game (Main!, Main Lagi, Lanjut Level) get the rising "start" sound
  function buttonSounds(screen, startIds) {
    let hovered = null;
    screen.addEventListener('pointerover', (e) => {
      const b = e.pointerType === 'touch' ? null : e.target.closest('button');
      if (b === hovered) return;
      hovered = b;
      if (b && !b.disabled) A.uiHover();
    });
    screen.addEventListener('pointerleave', () => { hovered = null; });
    screen.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (startIds.includes(b.id)) A.uiStart(); else A.uiClick();
    });
  }
  buttonSounds($('screen-home'), []);
  buttonSounds($('screen-menu'), ['btn-play']);
  buttonSounds($('screen-results'), ['res-again', 'res-next']);

  function renderMenu() {
    $('hs-value').textContent = NA.fmtNum(highScore());
    renderLevels();
    renderDiffs();
    renderMotion();
    renderHint();
    syncSound();
  }

  function renderHint() {
    const keys = C.keys[NA.laneCount(save.level)];
    $('key-chips').innerHTML = keys.map((k) => `<kbd class="key-chip">${k.label}</kbd>`).join('');
  }

  function renderMotion() {
    $$('#motion .mode-btn').forEach((b) => {
      const on = b.dataset.mode === C.movementMode;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  $$('#motion .mode-btn').forEach((b) => b.addEventListener('click', () => {
    C.movementMode = b.dataset.mode;
    renderMotion();
  }));

  // Level cards: coloured "LEVEL n" badge + name + operator tile + a dot (filled orange = chosen, hollow = not chosen).
  function renderLevels() {
    const box = $('levels');
    box.innerHTML = '';
    C.levels.forEach((L, i) => {
      const on = i === save.level;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'level' + (on ? ' selected' : '');
      b.dataset.tone = i % 7;                                              // colour of the card (css: --lv)
      b.setAttribute('aria-pressed', String(on));
      const glyph = L.glyph || L.sample;
      b.innerHTML =
        `<span class="lv-top"><span class="lv-num">LEVEL ${i + 1}</span><i class="lv-dot"></i></span>` +
        `<span class="lv-name">${L.name}</span>` +
        `<span class="lv-sym${glyph.includes(' ') && !glyph.includes('{') ? ' multi' : ''}">${NA.fmt.html(glyph)}</span>`;
      b.addEventListener('click', () => { save.level = i; persist(); renderLevels(); renderHint(); });
      box.appendChild(b);
    });
  }

  // Speed choices: a note symbol + the BPM (more flags = faster). A locked one is faded; hover / tap shows why.
  const NOTE_ICON = { 60: 'half-note', 80: 'eighth-notes', 100: 'sixteenth-notes', 120: 'thirty-second-notes' };
  function renderDiffs() {
    const box = $('diffs');
    box.innerHTML = '';
    C.difficulties.forEach((d, i) => {
      const locked = isLocked(d);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'diff-btn' + (i === save.diff ? ' selected' : '') + (locked ? ' locked' : '');
      b.setAttribute('aria-pressed', String(i === save.diff));
      if (locked) b.setAttribute('aria-disabled', 'true');
      b.innerHTML = `${NA.icon(NOTE_ICON[d.bpm] || 'eighth-notes', 24)}<span class="diff-name">${d.label}</span>` +
        (locked ? `<span class="diff-tip" role="tooltip">${d.lockHint}</span>` : '');
      b.addEventListener('click', () => {
        if (locked) {                                                      // (touch: there is no hover, so a tap shows the hint)
          b.classList.add('tip');
          setTimeout(() => b.classList.remove('tip'), 2600);
          return;
        }
        save.diff = i; persist(); renderDiffs();
        A.menuTempo(d.bpm);                                                // the menu music follows the chosen speed
        A.prepare(save.level, NA.bpmFor(save.level, i));                   // start loading that song already
      });
      box.appendChild(b);
    });
  }

  // Sound panel: a mute button + volume slider for each of music / melody / effects.
  // The same panel is built in the menu pop-up and in the pause overlay and kept in sync.
  function buildSoundPanels() {
    $$('[data-sound-panel]').forEach((panel) => {
      panel.innerHTML = CHANNELS.map((c) => `
        <div class="snd-row" data-ch="${c.id}">
          <button type="button" class="snd-mute" aria-label="Bisukan ${c.label}">${NA.icon(c.icon, 20)}</button>
          <span class="snd-label">${c.label}</span>
          <input type="range" class="snd-range" min="0" max="100" step="5" aria-label="Volume ${c.label}">
          <output class="snd-val"></output>
        </div>`).join('');
      $$('.snd-row', panel).forEach((row) => {
        const ch = row.dataset.ch;
        const range = row.querySelector('.snd-range');
        row.querySelector('.snd-mute').addEventListener('click', () => {
          save.mute[ch] = !save.mute[ch];
          applyChannel(ch);
          persist();
          syncSound();
        });
        range.addEventListener('input', (e) => {
          save.vol[ch] = e.target.value / 100;
          if (save.mute[ch] && save.vol[ch] > 0) save.mute[ch] = false;                              // moving the slider un-mutes
          applyChannel(ch);
          persist();
          syncSound();
        });
        range.addEventListener('change', () => { if (ch === 'fx') { A.init(); A.click(); } });
      });
    });
    syncSound();
  }
  function syncSound() {
    $$('.snd-row').forEach((row) => {
      const ch = row.dataset.ch;
      const m = save.mute[ch];
      const mb = row.querySelector('.snd-mute');
      mb.classList.toggle('muted', m);
      mb.setAttribute('aria-pressed', String(!m));
      const r = row.querySelector('.snd-range');
      r.value = Math.round(save.vol[ch] * 100);
      r.style.setProperty('--fill', `${r.value}%`);
      row.querySelector('.snd-val').textContent = r.value;
      row.classList.toggle('off', m);
    });
  }
  function applyChannel(id) {
    const c = CHANNELS.find((x) => x.id === id);
    c.buses.forEach((b) => { A.setVolume(b, save.vol[id]); A.setMute(b, save.mute[id]); });
  }
  CHANNELS.forEach((c) => applyChannel(c.id));
  buildSoundPanels();

  // menu pop-up
  const sndWraps = $$('.snd-wrap').map((w) => ({ btn: w.querySelector('.snd-btn'), pop: w.querySelector('.snd-pop') }));
  const setPop = (w, open) => { w.pop.hidden = !open; w.btn.setAttribute('aria-expanded', String(open)); };
  sndWraps.forEach((w) => w.btn.addEventListener('click', (e) => { e.stopPropagation(); setPop(w, w.pop.hidden); }));
  document.addEventListener('click', (e) => sndWraps.forEach((w) => { if (!w.pop.hidden && !w.pop.contains(e.target)) setPop(w, false); }));
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape') sndWraps.forEach((w) => setPop(w, false)); });

  // home: solo -> level menu; the menu's back arrow returns here (join / open a room are wired in student.js / host.js)
  document.querySelectorAll('[data-act="solo"]').forEach((b) => b.addEventListener('click', () => show('menu')));
  $('menu-back').addEventListener('click', () => show('home'));

  // Optional audio files (see js/music.js) are loaded first; with the built-in synth this returns at once.
  async function launch(level, diff) {
    if (launching) return;
    launching = true;
    A.menuMusic(false);
    try {
      A.init();                                       // inside the click, so the browser allows audio
      const btn = $('btn-play');
      const label = btn.innerHTML;
      btn.disabled = true;                            // while the audio device wakes up and the song loads
      btn.classList.add('loading');                   // smaller text (css .main-btn.loading)
      btn.textContent = 'Memuat musik…';
      // Start the game only when the audio clock is really running, so beat and visuals begin together.
      await Promise.race([
        Promise.all([A.prepare(level, NA.bpmFor(level, diff)), A.ready(3000)]),
        new Promise((r) => setTimeout(r, 15000)),     // a slow connection: start without the song after 15 s
      ]);
      btn.innerHTML = label;
      btn.classList.remove('loading');
      btn.disabled = false;
      show('game');
      G.start(level, diff);
    } finally { launching = false; }
  }
  function startGame() { launch(save.level, isLocked(C.difficulties[save.diff]) ? 0 : save.diff); }
  $('btn-play').addEventListener('click', startGame);

  window.addEventListener('keydown', (e) => {
    if (!$('screen-menu').classList.contains('active')) return;
    if (e.code === 'Enter') { e.preventDefault(); startGame(); }
    if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
      const dir = e.code === 'ArrowRight' ? 1 : -1;
      const i = save.level + dir;
      if (i >= 0 && i < C.levels.length) { save.level = i; persist(); renderLevels(); renderHint(); }
    }
  });

  // ---- Pause overlay / countdown ---------------------------------------------
  $('btn-pause').addEventListener('click', (e) => { e.currentTarget.blur(); if (G.isRoom()) { if (G.onRoomMenu) G.onRoomMenu(); } else G.pause(); });
  $('pause-resume').addEventListener('click', () => G.resume());
  $('pause-restart').addEventListener('click', () => { $('overlay-pause').classList.remove('open'); $('screen-game').classList.remove('paused'); G.restart(); });
  $('pause-menu').addEventListener('click', () => { G.stop(); show('menu'); });

  // while paused / counting down the moving dashed lines stand still too (css: .paused)
  G.onPause = (paused) => { $('overlay-pause').classList.toggle('open', paused); $('screen-game').classList.toggle('paused', paused); };
  G.onCountdown = (n) => {
    const c = $('countdown');
    if (n === null) { c.classList.remove('open'); $('screen-game').classList.remove('paused'); return; }
    c.classList.add('open');
    $('screen-game').classList.add('paused');
    const num = $('countdown-num');
    num.textContent = n;
    num.classList.remove('tick'); void num.offsetWidth; num.classList.add('tick');
  };

  // while the 3-2-1 is on screen nothing behind it can take focus or taps (the "GO!" flash is excluded: play has already begun)
  {
    const cd = $('countdown'), num = $('countdown-num');
    const sync = () => { const on = cd.classList.contains('open') && !num.classList.contains('go'); $$('.screen').forEach((s) => { s.inert = on; }); };
    const mo = new MutationObserver(sync);
    mo.observe(cd, { attributes: true, attributeFilter: ['class'] });
    mo.observe(num, { attributes: true, attributeFilter: ['class'] });
  }

  // ---- Results ------------------------------------------------------------------
  let last = null;
  G.onFinish = function (res) {
    last = res;
    const prev = save.best[res.levelIdx] || 0;
    if (res.score > prev) save.best[res.levelIdx] = res.score;
    if (!res.gameOver) save.hardOpen = true;                                 // a finished level opens the fastest speed
    persist();
    renderResults(res);
    show('results');
  };

  function renderResults(r) {
    const L = C.levels[r.levelIdx];
    $('res-stars').innerHTML = [1, 2, 3].map((n) => `<span class="star${n <= r.stars ? ' on' : ''}" style="--i:${n}">${NA.icon('star', 30)}</span>`).join('');
    $('res-title').textContent = r.gameOver ? 'Nyawa Habis' : 'Selesai';
    $('res-sub').innerHTML = `<span>${L.name}</span><i>•</i><span>${r.bpm} BPM</span>`;
    $('res-score').textContent = NA.fmtNum(r.score);
    $('res-acc').textContent = `${Math.round(r.accuracy * 100)}%`;
    $('res-combo').textContent = `×${r.maxStreak}`;
    const total = Math.max(1, r.perfect + r.good + r.offBeat + r.miss);
    [['perfect', r.perfect], ['good', r.good], ['off', r.offBeat], ['miss', r.miss]].forEach(([k, v]) => {
      $(`res-${k}`).textContent = v;
      $(`bar-${k}`).style.width = `${Math.max(v ? 6 : 0, (v / total) * 100)}%`;
    });
    $('res-missbadge').textContent = `${r.miss} Soal Terlewat`;
    $('res-missbadge').hidden = r.miss === 0;
    $('res-answered').textContent = `${r.correct || 0}/${(r.correct || 0) + r.miss}`;               // right answers / all problems that were played
    $('rv-sub').hidden = r.miss === 0;
    // each missed problem: "6 + 2 = <your answer, red>" and the right answer as a green chip ("?" = it ran out of time)
    $('res-review').innerHTML = r.review.length
      ? r.review.map((x) => {
        const m = /^Kamu Menjawab (.*)$/.exec(x.reason);
        const k = x.text.lastIndexOf(' = ');
        const ask = k < 0 ? x.text : x.text.slice(0, k + 3);
        const right = k < 0 ? '' : x.text.slice(k + 3);
        return `<li><span class="rv-q"><span class="rv-eq">${NA.fmt.html(ask)}<b class="rv-wrong">${m ? NA.fmt.html(m[1]) : '?'}</b></span></span>` +
          (right ? `<span class="rv-ok">${NA.fmt.html(right)}</span>` : '') + '</li>';
      }).join('')
      : '<li class="rv-empty">Tidak ada yang salah. Keren!</li>';
  }

  $('res-again').addEventListener('click', () => launch(last.levelIdx, last.diffIdx));
  // "Lanjut Level" is always available (all levels are open); after the last level it wraps to level 1.
  $('res-next').addEventListener('click', () => {
    if (!last) return;
    save.level = (last.levelIdx + 1) % C.levels.length; persist();
    launch(save.level, last.diffIdx);
  });
  $('res-menu').addEventListener('click', () => { save.level = last.levelIdx; persist(); show('menu'); });

  // ---- touch hygiene --------------------------------------------------------------
  // no pinch-zoom (iOS ignores user-scalable=no), no long-press menu while playing
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault()));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', (e) => { if (document.body.classList.contains('playing')) e.preventDefault(); });
  // Mobile browsers only start audio from a user gesture: create + resume the AudioContext on the very first touch/key.
  // Firefox only counts click / keydown / touchend as a gesture (not pointerdown), so listen to all of them and keep
  // trying until the context is really running.
  const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  const unlockAudio = () => {
    A.init();
    if (onMenuScreen()) startMenuMusic();
    if (A.isRunning()) UNLOCK_EVENTS.forEach((ev) => window.removeEventListener(ev, unlockAudio, true));
  };
  UNLOCK_EVENTS.forEach((ev) => window.addEventListener(ev, unlockAudio, true));

  // ---- show unexpected errors on screen instead of failing silently ---------------------
  function showError(msg) {
    const b = $('error-banner');
    b.hidden = false;
    b.textContent = `Terjadi kesalahan: ${msg}  (tekan F12 untuk detail)`;
  }
  window.addEventListener('error', (e) => showError(e.message));
  window.addEventListener('unhandledrejection', (e) => showError(String(e.reason && e.reason.message || e.reason)));

  // what the room screens (js/room-ui.js, host.js, student.js) use from here
  NA.UI = { show, syncMusic, previewResults: (r) => { last = r; renderResults(r); show('results'); }, buttonSounds, icons: () => $$('[data-icon]').forEach((n) => { if (!n.firstChild) n.innerHTML = NA.icon(n.dataset.icon, +n.dataset.size || 24); }) };

  // ---- go ---------------------------------------------------------------------------
  G.init();
  show('home');
})();
