window.__SS_ERRORS__ = [];
function __ssShowFatal(msg) {
  var root = document.getElementById('app-root');
  if (!root) return;
  root.innerHTML = '<div style="max-width:720px;margin:40px auto;padding:20px;background:#fff1f2;border:2px solid #f43f5e;border-radius:16px;font-family:sans-serif;color:#881337">' +
    '<h2 style="margin:0 0 8px;font-size:16px;font-weight:900">⚠️ Diagnóstico Técnico SmartSeguro CR (v4.1)</h2>' +
    '<p style="margin:0 0 10px;font-size:12px">Detalle técnico del error detectado:</p>' +
    '<pre style="background:#ffe4e6;padding:12px;border-radius:10px;font-size:11px;white-space:pre-wrap;overflow:auto">' + String(msg || '') + '</pre></div>';
}
window.addEventListener('error', function(ev) {
  var txt = (ev.message || 'Error de script') + ' (línea ' + (ev.lineno || '?') + ')';
  window.__SS_ERRORS__.push(txt);
  __ssShowFatal(window.__SS_ERRORS__.join('\n'));
});
window.addEventListener('unhandledrejection', function(ev) {
  var reason = ev.reason && (ev.reason.message || String(ev.reason));
  if (reason && !/auth|session/i.test(reason)) window.__SS_ERRORS__.push('Promesa rechazada: ' + reason);
});
