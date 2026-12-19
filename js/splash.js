/* صفحه‌ی ورودی متحرک: حداقل ۱.۹ ثانیه نشان داده می‌شود و بعد از آماده شدن صفحه محو می‌شود. */
(function () {
  var el = document.getElementById('mb-splash');
  if (!el) return;
  var MIN = 1900, MAX = 7000, t0 = Date.now(), closed = false;
  var meta = document.querySelector('meta[name="theme-color"]');
  var oldColor = meta ? meta.getAttribute('content') : null;
  if (meta) meta.setAttribute('content', '#1a5f5e');
  function close() {
    if (closed) return; closed = true;
    if (meta && oldColor) meta.setAttribute('content', oldColor);
    el.classList.add('sp-hide');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 700);
  }
  function later() { setTimeout(close, Math.max(0, MIN - (Date.now() - t0))); }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later);
  setTimeout(close, MAX);
})();
