/*
 * QR code as an inline SVG (library: vendor/qrcode.js, Kazuhiko Arase, MIT - the same one Pacuan-Kuda uses).
 * The library (59 KB) is loaded on first use - only a teacher who opens a room needs it - so solo players and students never download it.
 * The colours come from CSS (.qr), the size from the box it sits in.
 *   NA.qr(text, label)  -> the box at once; the drawing is filled in as soon as the library is there
 *   NA.qr.preload()     -> start loading early (the teacher pressed "Buat Ruangan")
 */
(function () {
  const NA = window.NA;
  const ready = () => typeof window.qrcode === 'function';
  let loading = null;
  function load() {
    if (ready()) return Promise.resolve();
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'vendor/qrcode.js';
        s.onload = resolve;
        s.onerror = () => { loading = null; s.remove(); reject(new Error('qrcode.js')); };
        document.head.appendChild(s);
      });
    }
    return loading;
  }
  NA.qr = function (text, label) {
    const box = document.createElement('div');
    box.className = 'qr';
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', label || 'Kode QR');
    const draw = () => {
      try {
        const qr = window.qrcode(0, 'M');
        qr.addData(text);
        qr.make();
        box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })   /* 16 = a 4-module quiet zone inside the drawing: it grows with the code, so cameras find it at any size */;
      } catch (e) { /* text too long: leave the box empty */ }
    };
    if (ready()) draw(); else load().then(draw, () => { /* offline: the link can still be copied */ });
    return box;
  };
  NA.qr.preload = () => { load().catch(() => {}); };
})();
