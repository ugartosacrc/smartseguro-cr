// =========================================================================
// RECUPERACIÓN DE CONTRASEÑA (a24) — «¿Olvidaste tu contraseña?»
// Flujo: correo → enlace de Supabase → pantalla de contraseña nueva → cierre de sesión → ingreso normal.
// El enlace NUNCA entra directo a la aplicación: mientras la contraseña no se cambie, la sesión de recuperación
// no carga el perfil ni los datos (ver arranque). El 2FA se sigue exigiendo al ingresar con la contraseña nueva.
// =========================================================================
const REC_FLAG = 'smartseguro_rec_pendiente_v5';
const REC_ESPERA_MS = 60000;
const recUltimoEnvio = {};
const recSS = {
  hay() { try { return localStorage.getItem(REC_FLAG) === '1'; } catch (_) { return false; } },
  poner(v) { try { if (v) localStorage.setItem(REC_FLAG, '1'); else localStorage.removeItem(REC_FLAG); } catch (_) {} }
};
TAREA_ETQ.rec = 'Enviando el enlace';
TAREA_ETQ['rec-guardar'] = 'Guardando la contraseña nueva';
const REC_MSG_VENCIDO = 'El enlace venció o ya se usó. Solicita uno nuevo desde «¿Olvidaste tu contraseña?» (cada enlace sirve una sola vez).';

// Dirección a la que vuelve el enlace: debe estar en Supabase → Authentication → URL Configuration → Redirect URLs.
const urlRetornoRecuperacion = () => location.origin + String(location.pathname || '/').replace(/index\.html$/, '');

// Se lee ANTES de crear el cliente de Supabase (que limpia el hash por su cuenta).
function recDetectarURL() {
  const hash = new URLSearchParams(String(location.hash || '').replace(/^#/, ''));
  const qs = new URLSearchParams(String(location.search || ''));
  let r = { tipo: null };
  if (hash.get('error') || hash.get('error_code')) r = { tipo: 'error', codigo: hash.get('error_code') || hash.get('error') };
  else if (hash.get('type') === 'recovery' && hash.get('access_token')) r = { tipo: 'hash' };
  else if (qs.get('token_hash') && qs.get('type') === 'recovery') r = { tipo: 'token', tokenHash: qs.get('token_hash') };
  if ((r.tipo === 'error' || r.tipo === 'token') && history && history.replaceState) {
    try { history.replaceState(null, '', location.pathname); } catch (_) {}
  }
  return r;
}

// Devuelve true si la pantalla quedó en modo recuperación (entonces el arranque NO carga perfil ni datos).
async function recArrancar(rec) {
  if (rec.tipo === 'error') { ui.f.loginErr = REC_MSG_VENCIDO; return false; }
  if (rec.tipo === 'token') { ui.recMod = 'enlace'; ui.recTokenHash = rec.tokenHash; return true; }
  if (rec.tipo === 'hash') {
    let ses = null;
    try { const { data } = await sb.auth.getSession(); ses = data && data.session; } catch (_) {}
    if (ses) { ui.recMod = 'nueva'; recSS.poner(true); return true; }
    ui.f.loginErr = REC_MSG_VENCIDO; return false;
  }
  if (recSS.hay()) {   // quedó una recuperación a medias: se exige terminar el cambio antes de entrar
    let ses = null;
    try { const { data } = await sb.auth.getSession(); ses = data && data.session; } catch (_) {}
    if (ses) { ui.recMod = 'nueva'; return true; }
    recSS.poner(false);
  }
  return false;
}
function recRegistrarEventos() {
  try {
    sb.auth.onAuthStateChange(ev => {
      if (ev === 'PASSWORD_RECOVERY' && ui.recMod !== 'nueva') {
        recSS.poner(true); ui.recMod = 'nueva'; S.perfil = null; setTimeout(render, 0);
      }
    });
  } catch (_) {}
}

function recValidarClave(c1, c2) {
  if (c1 !== c2) return 'Las dos contraseñas no coinciden.';
  if (c1.length < 10) return 'La contraseña debe tener al menos 10 caracteres.';
  if (c1.length > 72) return 'La contraseña admite como máximo 72 caracteres.';
  if (c1 !== c1.trim()) return 'La contraseña no debe empezar ni terminar con espacios.';
  if (!/[A-Za-z]/.test(c1) || !/\d/.test(c1)) return 'La contraseña debe combinar letras y números.';
  return '';
}
const recNecesitaAAL2 = e => /aal2|insufficient_aal/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || ''));
function recMsgEnvio(e) {
  const t = String((e && e.code) || '') + ' ' + String((e && e.message) || '');
  if (/rate_limit|too many|429/i.test(t) || (e && e.status === 429)) return 'Se alcanzó el límite de correos por ahora. Espera unos minutos e inténtalo de nuevo.';
  return 'No se pudo enviar el correo: ' + errMsg(e) + ' Si el problema sigue, avisa al administrador.';
}
function recMsgGuardar(e) {
  const t = String((e && e.code) || '') + ' ' + String((e && e.message) || '') + ' ' + String((e && e.name) || '');
  if (/same_password|different from the old/i.test(t)) return 'La contraseña nueva debe ser distinta de la anterior.';
  if (/weak_password|weak|pwned|breach/i.test(t)) return 'La contraseña fue rechazada por débil o por aparecer en filtraciones conocidas. Elige otra más larga.';
  if (/session_not_found|session missing|AuthSessionMissing|bad_jwt|jwt|expired/i.test(t)) return 'REC_VENCIDO';
  return 'No se pudo guardar la contraseña: ' + errMsg(e);
}
function recPedirTotp() {
  return new Promise((ok, no) => {
    ui.mfaPend = true;
    ui.mfaOk = () => { ui.mfaPend = false; ui.mfaOk = ui.mfaCancel = null; ok(); };
    ui.mfaCancel = () => { ui.mfaPend = false; ui.mfaOk = ui.mfaCancel = null; cerrarModal(); no(new Error('Se canceló la verificación en dos pasos. Tu contraseña no se cambió.')); };
    abrirModalMFA(true);
  });
}

function vistaRecuperacion() {
  const m = ui.recMod, err = F('recErr');
  const aviso = err ? `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">${escapeHtml(err)}</div>` : '';
  const BTN = 'w-full py-3 rounded-xl bg-[#0b2545] hover:bg-slate-800 text-white font-extrabold text-sm shadow-md';
  const VOLVER = '<button type="button" data-act="rec-volver" class="w-full text-xs font-bold text-slate-600 hover:text-slate-900">← Volver al inicio de sesión</button>';
  let cuerpo = '';
  if (m === 'olvido') cuerpo = `<form data-form="rec-enviar" class="p-6 space-y-4">${aviso}
    <p class="text-xs text-slate-700 leading-relaxed">Escribe tu correo de acceso. Si está registrado, te enviaremos un enlace para crear una contraseña nueva.</p>
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Correo electrónico</label><input name="correo" type="email" required autocomplete="username" value="${escapeHtml(F('recCorreo'))}" class="${INPUT}"></div>
    <button class="${BTN}">${ocupado('rec') ? 'Enviando…' : 'Enviar enlace'}</button>${VOLVER}</form>`;
  else if (m === 'enviado') cuerpo = `<div class="p-6 space-y-4"><div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900 leading-relaxed">Si <span class="break-all">${escapeHtml(F('recCorreo'))}</span> está registrado, en unos minutos recibirás un correo con el enlace. Revisa también la carpeta de correo no deseado.</div>
    <p class="text-[11px] text-slate-500">El enlace sirve una sola vez y vence pronto. Si no llega, puedes pedir otro pasado un minuto.</p>
    <button type="button" data-act="rec-abrir" class="w-full py-2.5 rounded-xl border border-slate-300 text-xs font-extrabold text-slate-700">Pedir otro enlace</button>${VOLVER}</div>`;
  else if (m === 'enlace') cuerpo = `<div class="p-6 space-y-4">${aviso}<p class="text-xs text-slate-700 leading-relaxed">Pulsa el botón para confirmar el restablecimiento y elegir tu contraseña nueva.</p>
    <button type="button" data-act="rec-confirmar-enlace" class="${BTN}">${ocupado('rec') ? 'Verificando…' : 'Continuar'}</button>${VOLVER}</div>`;
  else if (m === 'nueva') cuerpo = `<form data-form="rec-guardar" class="p-6 space-y-4">${aviso}
    <p class="text-xs text-slate-700 leading-relaxed">Elige tu contraseña nueva. Mínimo 10 caracteres, con letras y números.</p>
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Contraseña nueva</label><input name="clave" type="password" required minlength="10" maxlength="72" autocomplete="new-password" class="${INPUT}"></div>
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Repite la contraseña nueva</label><input name="clave2" type="password" required minlength="10" maxlength="72" autocomplete="new-password" class="${INPUT}"></div>
    <button class="${BTN}">${ocupado('rec-guardar') ? 'Guardando…' : 'Guardar contraseña'}</button>
    <button type="button" data-act="rec-cancelar" class="w-full text-xs font-bold text-slate-600 hover:text-slate-900">Cancelar y volver al inicio</button></form>`;
  return `<div class="min-h-screen bg-gradient-to-br from-slate-950 via-[#0b2545] to-cyan-950 flex items-center justify-center p-4"><div class="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
  <div class="p-6 border-b border-slate-200 bg-slate-50">${logo(false, true)}</div>${cuerpo}</div></div>`;
}

ACC['rec-abrir'] = () => {
  const campoCorreo = document.querySelector('form[data-form="login"] [name="correo"]');
  if (campoCorreo && campoCorreo.value) ui.f.recCorreo = campoCorreo.value.trim();
  ui.recMod = 'olvido'; ui.f.recErr = ''; render();
};
ACC['rec-volver'] = () => { ui.recMod = null; ui.recTokenHash = null; ui.f.recErr = ''; render(); };
ACC['rec-cancelar'] = async () => {
  try { await sb.auth.signOut(); } catch (_) {}
  recSS.poner(false); ui.recMod = null; ui.f.recErr = ''; render();
};
ACC['rec-confirmar-enlace'] = () => conTarea('rec', async () => {
  const { error } = await sb.auth.verifyOtp({ token_hash: ui.recTokenHash, type: 'recovery' });
  ui.recTokenHash = null;
  if (error) { ui.recMod = null; ui.f.loginErr = REC_MSG_VENCIDO; return; }
  recSS.poner(true); ui.recMod = 'nueva'; ui.f.recErr = '';
});
FORMS['rec-enviar'] = fd => conTarea('rec', async () => {
  const correo = String(fd.get('correo') || '').trim().toLowerCase();
  ui.f.recCorreo = correo; ui.f.recErr = '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { ui.f.recErr = 'Escribe un correo válido.'; return; }
  if (Date.now() - (recUltimoEnvio[correo] || 0) < REC_ESPERA_MS) { ui.f.recErr = 'Ya enviamos un enlace hace un momento. Espera un minuto antes de pedir otro y revisa la carpeta de correo no deseado.'; return; }
  const { error } = await sb.auth.resetPasswordForEmail(correo, { redirectTo: urlRetornoRecuperacion() });
  if (error) { ui.f.recErr = recMsgEnvio(error); return; }
  recUltimoEnvio[correo] = Date.now(); ui.recMod = 'enviado';
});
FORMS['rec-guardar'] = fd => conTarea('rec-guardar', async () => {
  const c1 = String(fd.get('clave') || ''), c2 = String(fd.get('clave2') || '');
  ui.f.recErr = '';
  const malo = recValidarClave(c1, c2);
  if (malo) { ui.f.recErr = malo; return; }
  let { error } = await sb.auth.updateUser({ password: c1 });
  if (error && recNecesitaAAL2(error)) { await recPedirTotp(); ({ error } = await sb.auth.updateUser({ password: c1 })); }
  if (error) {
    const m = recMsgGuardar(error);
    if (m === 'REC_VENCIDO') { try { await sb.auth.signOut(); } catch (_) {} recSS.poner(false); ui.recMod = 'olvido'; ui.f.recErr = REC_MSG_VENCIDO; return; }
    ui.f.recErr = m; return;
  }
  try { await sb.rpc('registrar_actividad', { p_tipo: 'ACCESO', p_descripcion: 'Restableció su contraseña desde el enlace del correo', p_owner: null }); } catch (_) {}
  recSS.poner(false);
  try { await sb.auth.signOut(); } catch (_) {}   // cierra todas las sesiones: la persona ingresa de nuevo con la contraseña nueva (y su 2FA)
  S.perfil = null; ui.recMod = null; ui.f.recErr = ''; ui.f.loginErr = '';
  ui.f.loginOk = 'Contraseña actualizada. Ingresa con tu contraseña nueva.';
});
