/*
 * Small pieces the room screens share: toasts, the modal dialog, the connection banner, countdown overlay,
 * the ranking list (with the rows sliding to their new place), the podium, confetti.
 */
(function () {
  const NA = window.NA, R = NA.Room, C = NA.CONFIG;
  const $ = (id) => document.getElementById(id);
  const reduced = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const UI = (NA.RoomUI = { $, esc });

  UI.fmtNum = NA.fmtNum;
  UI.fmtTime = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  UI.icon = (name, size) => NA.icon(name, size || 20);

  // ---- toast ---------------------------------------------------------------------------------------------------
  UI.toast = function (msg, kind) {
    const box = $('rm-toast');
    const t = document.createElement('div');
    t.className = 'rm-toast-item' + (kind ? ` ${kind}` : '');
    t.textContent = msg;
    while (box.children.length >= 2) box.firstChild.remove();
    box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3000);
  };

  // ---- connection banner (only shown while the connection is lost) -----------------------------------------------
  let connWasLost = false, connTimer = 0;
  UI.connection = function (status) {
    const b = $('rm-conn');
    clearTimeout(connTimer);
    if (status === 'open') {
      if (!connWasLost) { b.hidden = true; return; }
      connWasLost = false;
      b.className = 'rm-conn ok';
      b.innerHTML = `${NA.icon('check', 18)}<span>Tersambung kembali</span>`;
      b.hidden = false;
      connTimer = setTimeout(() => { b.hidden = true; }, 1600);
    } else if (status === 'reconnecting') {
      connWasLost = true;
      connTimer = setTimeout(() => {                                  // a short blip is not worth a banner
        b.className = 'rm-conn';
        b.innerHTML = `${NA.icon('wifi-off', 18)}<span>Koneksi terputus. Menyambung kembali…</span>`;
        b.hidden = false;
      }, 1200);
    } else { connWasLost = false; b.hidden = true; }
  };

  // ---- modal -----------------------------------------------------------------------------------------------------
  let current = null;
  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

  /*  UI.modal({ title, body: (el, api) => void | string, actions: [{ label, kind, icon, onClick(api) }], dismissible, wide })
   *  An action's onClick may return false to keep the dialog open. Returns api = { el, body, close(result) }.      */
  UI.modal = function (o) {
    if (current) current.close(undefined, true);
    const overlay = $('overlay-room'), box = $('rm-modal');
    const prevFocus = document.activeElement;
    box.className = 'modal rm-modal' + (o.wide ? ' wide' : '') + (o.className ? ` ${o.className}` : '');
    box.innerHTML = `<h2 id="rm-modal-title" class="rm-modal-title">${esc(o.title)}</h2><div class="rm-modal-body"></div><div class="rm-modal-actions"></div>`;
    const body = box.querySelector('.rm-modal-body'), bar = box.querySelector('.rm-modal-actions');
    const dismissible = o.dismissible !== false;
    let done = false, resolve;
    const closed = new Promise((r) => { resolve = r; });
    const api = {
      el: box, body, closed,
      close(result, silent) {
        if (done) return;
        done = true;
        overlay.classList.remove('open');
        overlay.removeEventListener('pointerdown', onBackdrop);
        document.removeEventListener('keydown', onKey, true);
        current = null;
        if (!silent && prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus({ preventScroll: true });
        resolve(result);
      },
    };
    function onBackdrop(e) { if (dismissible && e.target === overlay) api.close(undefined); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (dismissible) api.close(undefined); return; }
      if (e.key !== 'Tab') return;
      const items = [...box.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    const content = o.body ? o.body(body, api) : null;
    if (typeof content === 'string') body.innerHTML = content;
    (o.actions || []).forEach((a) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `m-btn ${a.kind || 'outline'}`;
      b.innerHTML = (a.icon ? NA.icon(a.icon, 22) : '') + `<span>${esc(a.label)}</span>`;
      b.addEventListener('click', () => { const r = a.onClick ? a.onClick(api) : undefined; if (r !== false) api.close(a.value); });
      if (a.autofocus) b.dataset.autofocus = '1';
      bar.appendChild(b);
    });
    if (!bar.children.length) bar.remove();
    overlay.addEventListener('pointerdown', onBackdrop);
    document.addEventListener('keydown', onKey, true);
    overlay.classList.add('open');
    current = api;
    const target = box.querySelector('[data-autofocus]') || box.querySelector('.m-btn.primary, .m-btn.danger') || box.querySelector(FOCUSABLE);
    if (target) setTimeout(() => target.focus({ preventScroll: true }), 30);
    return api;
  };
  UI.closeModal = () => { if (current) current.close(undefined, true); };
  UI.hasModal = () => !!current;

  /* a yes/no question: resolves true when the main button is pressed */
  UI.confirm = function (o) {
    return UI.modal({
      title: o.title, className: 'confirm', body: (el) => { el.innerHTML = `<p class="rm-modal-text">${esc(o.text || '')}</p>`; },
      actions: [
        { label: o.ok || 'Ya', kind: o.danger ? 'danger' : 'primary', value: true },
        { label: o.cancel || 'Batal', kind: 'outline', value: false, autofocus: !!o.danger },
      ],
    }).closed.then((v) => v === true);
  };

  // ---- how to play (student) ---------------------------------------------------------------------------------------
  UI.howTo = function () {
    const keys = C.keys[3].map((k) => `<kbd class="key-chip">${k.label}</kbd>`).join('');
    return UI.modal({
      title: 'Cara Main', className: 'howto',
      body: (el) => {
        el.innerHTML = `<ol class="howto-list">
          <li><b>Tunggu</b> guru menekan tombol Mulai. Hitung mundur 3-2-1 akan muncul.</li>
          <li>Soal <b>jatuh</b> ke garis. Pilih jawaban yang benar <b>tepat saat soal menyentuh garis</b>, seirama dengan musik.</li>
          <li>Ketuk jalur jawaban di layar, atau tekan ${keys} di keyboard.</li>
          <li>Makin tepat waktunya, makin besar poinnya. Jawaban beruntun menaikkan <b>combo</b>.</li>
          <li>Tidak ada nyawa. Waktu habis, siswa dengan <b>skor tertinggi</b> jadi juara.</li>
        </ol>`;
      },
      actions: [{ label: 'Mengerti', kind: 'primary' }],
    });
  };

  // ---- countdown overlay (shared 3-2-1) ----------------------------------------------------------------------------
  const cd = { shown: 0, timer: 0 };
  UI.countdown = {
    show(n) {
      clearTimeout(cd.timer);
      const c = $('countdown'), num = $('countdown-num');
      c.classList.add('open');
      if (cd.shown !== n) {
        cd.shown = n;
        num.textContent = n;
        num.classList.remove('tick'); void num.offsetWidth; num.classList.add('tick');
      }
    },
    go() {                                          // "Mulai!" for a moment, then away
      const c = $('countdown'), num = $('countdown-num');
      clearTimeout(cd.timer);
      cd.shown = 0;
      if (!c.classList.contains('open')) return;
      num.textContent = 'Mulai!';
      num.classList.add('go');
      num.classList.remove('tick'); void num.offsetWidth; num.classList.add('tick');
      cd.timer = setTimeout(UI.countdown.hide, 650);
    },
    hide() {
      clearTimeout(cd.timer);
      cd.shown = 0;
      const c = $('countdown'), num = $('countdown-num');
      c.classList.remove('open');
      num.classList.remove('go');
    },
    get open() { return $('countdown').classList.contains('open'); },
  };

  // ---- clipboard ---------------------------------------------------------------------------------------------------
  UI.copy = async function (text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  };

  // ---- ranking list ------------------------------------------------------------------------------------------------
  /*  rows: [{ key, rank, name, avatar, score, correct, accuracy, maxStreak, online }]
   *  opts: { meKey, bars (show the score bar) }                                                                      */
  function makeRow(key) {
    const li = document.createElement('li');
    li.className = 'rk-row';
    li.dataset.key = key;
    li.innerHTML =
      '<span class="rk-rank"></span>' +
      '<span class="rk-who"><span class="rk-av"></span><span class="rk-text"><span class="rk-name"></span><span class="rk-sub"></span></span></span>' +
      '<span class="rk-num c-correct"></span><span class="rk-num c-acc"></span><span class="rk-num c-combo"></span>' +
      '<b class="rk-num c-score"></b><span class="rk-bar" aria-hidden="true"><i></i></span>';
    li.querySelector('.rk-av').appendChild(NA.avatar(null, 'sm'));
    return li;
  }
  const setText = (el, v) => { if (el.textContent !== v) el.textContent = v; };

  UI.renderRankList = function (ol, rows, opts) {
    const o = opts || {};
    const old = new Map();
    for (const li of ol.children) old.set(li.dataset.key, li);
    const before = new Map();
    const animate = !reduced() && !o.still && ol.isConnected && ol.offsetParent !== null && old.size > 0 && rows.length <= 120;
    if (animate) for (const [k, li] of old) before.set(k, li.getBoundingClientRect().top);

    const top = Math.max(1, ...rows.map((r) => r.score));
    const frag = [];
    rows.forEach((r) => {
      const key = String(r.key);
      let li = old.get(key);
      const fresh = !li;
      if (!li) li = makeRow(key);
      old.delete(key);
      li.classList.toggle('me', o.meKey !== undefined && String(o.meKey) === key);
      li.classList.toggle('offline', r.online === false);
      li.dataset.rank = r.rank <= 3 ? r.rank : '';
      setText(li.querySelector('.rk-rank'), String(r.rank));
      setText(li.querySelector('.rk-name'), r.name);
      NA.setAvatar(li.querySelector('.avatar'), r.avatar || { animal: 'cat', accessory: 'none' });
      setText(li.querySelector('.rk-sub'), `${r.correct} benar • ${r.accuracy}%`);
      setText(li.querySelector('.c-correct'), String(r.correct));
      setText(li.querySelector('.c-acc'), `${r.accuracy}%`);
      setText(li.querySelector('.c-combo'), `×${r.maxStreak || 0}`);
      const sc = li.querySelector('.c-score');
      const text = UI.fmtNum(r.score);
      if (sc.textContent !== text) {
        const grew = !fresh && Number(sc.dataset.v || 0) < r.score;
        sc.textContent = text;
        sc.dataset.v = r.score;
        if (grew && !reduced()) { sc.classList.remove('bump'); void sc.offsetWidth; sc.classList.add('bump'); }
      }
      if (o.bars) li.querySelector('.rk-bar i').style.width = `${Math.round((r.score / top) * 100)}%`;
      if (fresh && animate) li.classList.add('enter');
      frag.push(li);
    });
    for (const li of old.values()) li.remove();
    // put the rows in order (only touching the DOM when the order really changed)
    const same = frag.length === ol.children.length && frag.every((li, i) => ol.children[i] === li);
    if (!same) frag.forEach((li, i) => { if (ol.children[i] !== li) ol.insertBefore(li, ol.children[i] || null); });

    if (animate) {
      for (const li of frag) {
        const was = before.get(li.dataset.key);
        if (was === undefined) continue;
        const dy = was - li.getBoundingClientRect().top;
        if (Math.abs(dy) < 2) continue;
        li.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.25,1)' });
      }
    }
  };

  // ---- podium (the first three of the list) -----------------------------------------------------------------------
  UI.podium = function (el, rows, meKey) {
    el.innerHTML = '';
    const top = rows.slice(0, 3);
    el.hidden = top.length === 0;
    el.classList.toggle('single', top.length === 1);
    const order = [top[1], top[0], top[2]];                          // 2nd left, 1st centre, 3rd right
    order.forEach((r, slot) => {
      const col = document.createElement('div');
      col.className = `pod pod-${slot === 1 ? 1 : slot === 0 ? 2 : 3}`;
      if (!r) { col.classList.add('empty'); col.setAttribute('aria-hidden', 'true'); el.appendChild(col); return; }
      col.dataset.rank = r.rank;
      if (meKey !== undefined && String(meKey) === String(r.key)) col.classList.add('me');
      const crown = r.rank === 1 ? `<span class="pod-crown">${NA.icon('crown', 28)}</span>` : '';
      col.innerHTML = `${crown}<span class="pod-av"></span><span class="pod-name"></span><span class="pod-score"></span><span class="pod-block"><b></b></span>`;
      col.querySelector('.pod-av').appendChild(NA.avatar(r.avatar, 'lg'));
      col.querySelector('.pod-name').textContent = r.name;
      col.querySelector('.pod-score').textContent = UI.fmtNum(r.score);
      col.querySelector('.pod-block b').textContent = r.rank;
      el.appendChild(col);
    });
  };

  // ---- the teacher's final screen: podium + the full list (BeratMana structure, Serangan Angka look) -----------------------
  /*  Podium: three fixed slots, left to right 2nd | 1st | 3rd (R.podiumSlots). Built once; render() only touches what changed.
   *  A missing player leaves a dashed ghost block, so the layout never shifts. Heights follow the tier (a tie shares it). */
  UI.createHostPodium = function (ol) {
    const slots = R.PODIUM_ORDER.map((index) => {
      const li = document.createElement('li');
      li.className = 'hpod-slot';
      li.dataset.place = String(index + 1);
      li.dataset.empty = 'true';
      li.setAttribute('aria-hidden', 'true');
      li.innerHTML = '<span class="hpod-who"><span class="hpod-av"></span><span class="hpod-crown" aria-hidden="true"></span></span>' +
        '<span class="hpod-block"><b class="hpod-num" aria-hidden="true"></b><span class="hpod-name"></span><span class="hpod-score"></span></span>';
      const av = NA.avatar(null, 'lg');
      li.querySelector('.hpod-av').appendChild(av);
      li.querySelector('.hpod-crown').innerHTML = NA.icon('crown', 32);
      ol.appendChild(li);
      return { li, av, num: li.querySelector('.hpod-num'), name: li.querySelector('.hpod-name'), score: li.querySelector('.hpod-score') };
    });
    let sig = '';
    return {
      render(rows) {
        const next = rows.slice(0, 3).map((r) => [r.key, r.rank, r.name, r.score].join('|')).join('\n');
        if (next === sig) return;                                      // same podium: nothing to touch
        sig = next;
        R.podiumSlots(rows).forEach((s, i) => {
          const o = slots[i], r = s.row;
          o.li.dataset.empty = String(!r);
          if (!r) {
            delete o.li.dataset.tier;
            o.li.removeAttribute('aria-label');
            o.li.setAttribute('aria-hidden', 'true');
            o.name.textContent = o.score.textContent = o.num.textContent = '';
            return;
          }
          o.li.removeAttribute('aria-hidden');
          o.li.setAttribute('aria-label', 'Peringkat ' + r.rank + ': ' + r.name + ', ' + UI.fmtNum(r.score) + ' poin');
          o.li.dataset.tier = String(s.tier);
          NA.setAvatar(o.av, r.avatar || { animal: 'cat', accessory: 'none' });
          o.name.textContent = r.name;
          o.score.textContent = UI.fmtNum(r.score);
          o.num.textContent = String(r.rank);
        });
      },
      reset() { sig = ''; },
    };
  };

  /*  Full list: rank badge | name | score. One li per student id, so a re-paint only adds / updates / removes what changed;
   *  off-screen rows are skipped by the browser (content-visibility in CSS), so 200 students cost no more than 20.      */
  UI.createResultList = function (ol) {
    const items = new Map();                                            // student key -> { li, badge, name, score, rank, text, pts }
    let sig = '';
    return {
      render(rows) {
        const next = rows.map((r) => [r.key, r.rank, r.name, r.score].join('|')).join('\n');
        if (next === sig) return;
        sig = next;
        const live = new Set();
        const order = rows.map((r) => {
          const key = String(r.key);
          live.add(key);
          let it = items.get(key);
          if (!it) {
            const li = document.createElement('li');
            li.className = 'rt-row';
            li.dataset.key = key;
            li.innerHTML = '<span class="rt-c-rank"><span class="rt-badge"></span></span><span class="rt-name"></span><span class="rt-c-score"></span>';
            it = { li, badge: li.querySelector('.rt-badge'), name: li.querySelector('.rt-name'), score: li.querySelector('.rt-c-score'), rank: -1, text: '', pts: -1 };
            items.set(key, it);
          }
          if (it.rank !== r.rank) {
            it.rank = r.rank;
            it.badge.textContent = String(r.rank);
            if (r.rank <= 3) it.li.dataset.tier = String(r.rank); else delete it.li.dataset.tier;
          }
          if (it.text !== r.name) { it.text = r.name; it.name.textContent = r.name; it.name.title = r.name; }
          if (it.pts !== r.score) { it.pts = r.score; it.score.textContent = UI.fmtNum(r.score); }
          return it.li;
        });
        for (const [key, it] of items) if (!live.has(key)) { it.li.remove(); items.delete(key); }
        order.forEach((li, i) => { if (ol.children[i] !== li) ol.insertBefore(li, ol.children[i] || null); });
      },
      reset() { sig = ''; items.clear(); ol.replaceChildren(); },
    };
  };

  // ---- confetti ----------------------------------------------------------------------------------------------------
  UI.confetti = function (host) {
    if (reduced() || !host) return () => {};
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    const colors = ['#FF5722', '#FFD600', '#00E676', '#6C38FF', '#33B1FF', '#FF4081'];
    for (let i = 0; i < 44; i++) {
      const p = document.createElement('i');
      p.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};--dx:${(Math.random() * 120 - 60).toFixed(0)}px;--rot:${(Math.random() * 720 - 360).toFixed(0)}deg;animation-delay:${(Math.random() * 0.5).toFixed(2)}s;animation-duration:${(1.8 + Math.random() * 1.4).toFixed(2)}s`;
      layer.appendChild(p);
    }
    host.appendChild(layer);
    const timer = setTimeout(() => layer.remove(), 3800);
    return () => { clearTimeout(timer); layer.remove(); };            // stop it at once (Main Lagi, closing the room)
  };

  // ---- make the sound clicks / hovers of the other screens work on the room screens too ----------------------------
  ['screen-join', 'screen-wait', 'screen-host', 'screen-sresult'].forEach((id) => NA.UI.buttonSounds($(id), ['host-start']));
  NA.UI.buttonSounds($('overlay-room'), []);
  NA.UI.buttonSounds($('overlay-room-menu'), []);
  NA.UI.icons();
})();
