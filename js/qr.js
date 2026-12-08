/*
 * QR code as an inline SVG (library: vendor/qrcode.js, Kazuhiko Arase, MIT - the same one Pacuan-Kuda uses).
 * The colours come from CSS (.qr), the size from the box it sits in.
 */
(function () {
  const NA = window.NA;
  NA.qr = function (text, label) {
    const box = document.createElement('div');
    box.className = 'qr';
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', label || 'Kode QR');
    if (typeof window.qrcode !== 'function') return box;
    try {
      const qr = window.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
    } catch (e) { /* text too long: leave the box empty */ }
    return box;
  };
})();
