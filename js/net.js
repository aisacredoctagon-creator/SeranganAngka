/*
 * Browser side of the room connection.
 *   NA.Net.createRoom(settings) -> { code, hostToken }      (HTTP, the teacher opens a room)
 *   NA.Net.connect(code, { onEvent, onOpen, onStatus })      (WebSocket, reconnects by itself)
 *       .request(op, data) -> Promise(data)                  (rejects with Error{code, message})
 *       .close()
 *   NA.Net.session       what survives a refresh: the teacher's token (localStorage), the student's token (sessionStorage)
 *
 * Where the server lives: the page's own address by default (npm start serves the game AND the rooms). A game hosted
 * somewhere static (e.g. GitHub Pages) names its server with <meta name="sa-server" content="https://..."> in index.html,
 * or with ?server=https://... in the link (the QR code of the teacher adds it by itself).
 */
(function () {
  const NA = window.NA, R = NA.Room;
  const Net = (NA.Net = {});

  // ---- which server -------------------------------------------------------------------------------------------
  const params = new URLSearchParams(location.search);
  const meta = document.querySelector('meta[name="sa-server"]');
  const clean = (u) => String(u || '').trim().replace(/\/+$/, '');
  const fromUrl = clean(params.get('server'));
  const fromMeta = clean(meta && meta.content);
  const chosen = /^https?:\/\//i.test(fromUrl) ? fromUrl : /^https?:\/\//i.test(fromMeta) ? fromMeta : '';
  Net.explicitServer = !!chosen;
  Net.base = chosen || location.origin;                                   // e.g. http://localhost:8123
  Net.isLocalPage = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  Net.canServe = /^https?:$/.test(location.protocol);                      // false when index.html was opened from a file
  const wsBase = () => Net.base.replace(/^http/i, 'ws');

  const fail = (code, message) => Object.assign(new Error(message || R.ERROR_TEXT[code] || R.ERROR_TEXT.server), { code });
  const offline = () => fail('offline', 'Tidak bisa terhubung ke server. Periksa internetmu, lalu coba lagi.');
  Net.offlineError = offline;

  // ---- HTTP ------------------------------------------------------------------------------------------------------
  async function http(path, opt) {
    let res;
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 8000);
      try { res = await fetch(Net.base + path, { ...opt, signal: ctl.signal }); } finally { clearTimeout(timer); }
    } catch (e) { throw offline(); }
    let body = null;
    try { body = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) throw fail((body && body.error) || 'server', body && body.message);
    return body;
  }
  Net.createRoom = (settings) => http('/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: settings || null }) });
  Net.info = () => http('/api/info').catch(() => null);

  // ---- WebSocket with request/response + automatic reconnect -------------------------------------------------------
  Net.connect = function (code, handlers) {
    const h = handlers || {};
    let ws = null, closed = false, tries = 0, timer = 0, seq = 0, status = 'connecting';
    const pending = new Map();                                              // id -> { resolve, reject, timer }

    const setStatus = (s) => { if (s !== status) { status = s; if (h.onStatus) h.onStatus(s); } };
    const flush = (err) => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(err); } pending.clear(); };

    function open() {
      if (closed) return;
      clearTimeout(timer);
      setStatus(tries === 0 ? 'connecting' : 'reconnecting');
      try { ws = new WebSocket(`${wsBase()}/ws?room=${encodeURIComponent(code)}`); } catch (e) { return retry(); }
      const mine = ws;
      mine.onopen = () => { tries = 0; setStatus('open'); if (h.onOpen) h.onOpen(); };
      mine.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch (err) { return; }
        if (m.t === 'res') {
          const p = pending.get(m.id);
          if (!p) return;
          pending.delete(m.id);
          clearTimeout(p.timer);
          if (m.ok) p.resolve(m.data); else p.reject(fail(m.error, m.message));
        } else if (m.t === 'ev' && h.onEvent) h.onEvent(m.ev, m.data);
      };
      mine.onclose = () => { if (mine !== ws) return; ws = null; flush(offline()); if (!closed) retry(); };
      mine.onerror = () => { /* onclose follows */ };
    }
    function retry() {
      setStatus('reconnecting');
      const wait = Math.min(5000, 400 * 2 ** Math.min(tries, 4));
      tries++;
      timer = setTimeout(open, wait);
    }
    const wake = () => { if (closed || (ws && ws.readyState <= 1)) return; tries = 0; open(); };      // network is back / tab visible again
    window.addEventListener('online', wake);
    const onVisible = () => { if (!document.hidden) wake(); };
    document.addEventListener('visibilitychange', onVisible);

    open();
    return {
      get status() { return status; },
      request(op, data) {
        return new Promise((resolve, reject) => {
          if (closed || !ws || ws.readyState !== 1) return reject(offline());
          const id = ++seq;
          const t = setTimeout(() => { pending.delete(id); reject(offline()); }, 8000);
          pending.set(id, { resolve, reject, timer: t });
          try { ws.send(JSON.stringify({ id, op, data: data || {} })); } catch (e) { pending.delete(id); clearTimeout(t); reject(offline()); }
        });
      },
      close() {
        closed = true;
        clearTimeout(timer);
        window.removeEventListener('online', wake);
        document.removeEventListener('visibilitychange', onVisible);
        flush(offline());
        if (ws) { const w = ws; ws = null; try { w.close(); } catch (e) { /* ignore */ } }
        status = 'closed';
      },
    };
  };

  // ---- what survives a page refresh --------------------------------------------------------------------------------
  const read = (store, key) => { try { return JSON.parse(store.getItem(key) || 'null'); } catch (e) { return null; } };
  const write = (store, key, v) => { try { if (v == null) store.removeItem(key); else store.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } };
  Net.session = {
    host: () => read(localStorage, 'sa.host'),                                // { code, hostToken }
    setHost: (v) => write(localStorage, 'sa.host', v),
    student: () => read(sessionStorage, 'sa.student'),                        // { code, token }
    setStudent: (v) => write(sessionStorage, 'sa.student', v),
    prefs: () => read(localStorage, 'sa.prefs') || {},                        // { name, avatar }
    setPrefs: (v) => write(localStorage, 'sa.prefs', { ...(read(localStorage, 'sa.prefs') || {}), ...v }),
  };

  // ---- link the students open (the QR code) ------------------------------------------------------------------------
  // The teacher may sit on "localhost": phones cannot open that, so the LAN address from /api/info takes its place.
  Net.joinLink = function (code, lanHost) {
    let origin = location.origin;
    if (Net.canServe && Net.isLocalPage && lanHost) origin = `${location.protocol}//${lanHost}${location.port ? ':' + location.port : ''}`;
    const path = location.pathname.replace(/index\.html$/, '');
    let url = `${origin}${path}?room=${code}`;
    if (Net.explicitServer && !fromMeta) url += `&server=${encodeURIComponent(Net.base)}`;
    return url;
  };
})();
