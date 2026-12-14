// =========================================================================
// v5.0.0-a22 (Sesión 14: botón «Verificar esta sesión con mi código»). Base a21 (Sesión 12) — 2FA, cierre de meses (listado completo) y portal del asegurado
// Requiere el SQL v3.32. Si la base aún no lo tiene, cada pieza avisa sin romper el resto de la app.
// =========================================================================

// ---- 1. Casilla «listado completo» en el control de la carga ----
ACC['cap-completo'] = el => {
  const a = ui.cap && ui.cap.control && ui.cap.control.archivos[Number(el.dataset.i)]; if (!a) return;
  a.completo = !!el.checked; render();
};

// ---- 2. Segundo factor (TOTP) al iniciar sesión ----
// Solo se pide a ADMIN/SUPERADMIN y solo si el SUPERADMIN encendió la exigencia en la base (config_seguridad).
async function exigir2FA(userId) {
  let rows = [];
  try { rows = await q(sb.from('perfiles').select('rol,activo').eq('id', userId)); } catch (_) { return; }
  if (!rows.length || !rows[0].activo || !['ADMIN', 'SUPERADMIN'].includes(rows[0].rol)) return;
  let exigido = false;
  try { exigido = !!(await q(sb.rpc('fn_exigir_2fa_activo'))); } catch (_) { return; } // base sin v3.32: no se exige
  if (!exigido) return;
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw new Error('No se pudo revisar la verificación en dos pasos: ' + errMsg(error));
  if (data.currentLevel === 'aal2') return;
  await new Promise((ok, no) => {
    ui.mfaPend = true;
    ui.mfaOk = () => { ui.mfaPend = false; ui.mfaOk = ui.mfaCancel = null; ok(); };
    ui.mfaCancel = async () => { ui.mfaPend = false; ui.mfaOk = ui.mfaCancel = null; cerrarModal(); try { await sb.auth.signOut(); } catch (_) {} no(new Error('Se canceló la verificación en dos pasos. Ingresa de nuevo.')); };
    abrirModalMFA(data.nextLevel === 'aal2');
  });
}
(function () {
  const o = cargarPerfil;
  cargarPerfil = async function (userId) { await exigir2FA(userId); return o(userId); };
  const cm = ACC['cerrar-modal'];
  ACC['cerrar-modal'] = (el, e) => { if (ui.mfaPend && ui.mfaCancel) return ui.mfaCancel(); return cm(el, e); };
})();

async function abrirModalMFA(yaTieneFactor, opciones = {}) {
  ui.mfa = { yaTieneFactor, enrol: null, error: '', opciones };
  if (!yaTieneFactor) {
    try {
      const lf = await sb.auth.mfa.listFactors();
      for (const f of ((lf.data && lf.data.all) || []).filter(x => x.factor_type === 'totp' && x.status !== 'verified')) await sb.auth.mfa.unenroll({ factorId: f.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'SmartSeguro ' + new Date().toISOString().slice(0, 16) });
      if (error) throw new Error(errMsg(error));
      ui.mfa.enrol = { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
    } catch (e) { ui.mfa.error = 'No se pudo preparar el alta del segundo factor: ' + errMsg(e) + ' (Revisa en Supabase → Authentication → MFA que TOTP esté habilitado.)'; }
  }
  pintarModalMFA();
}
function pintarModalMFA() {
  const m = ui.mfa; if (!m) return;
  const err = m.error ? `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">${escapeHtml(m.error)}</div>` : '';
  const alta = m.enrol ? `<div class="text-center space-y-2"><p class="text-xs text-slate-700">1. En tu teléfono abre una app de autenticación (Google Authenticator, Microsoft Authenticator, Authy…).<br>2. Escanea este código QR o escribe la clave.<br>3. Escribe el código de 6 dígitos que muestra la app.</p>
      <img src="${escapeHtml(m.enrol.qr)}" alt="Código QR" class="mx-auto w-44 h-44 border border-slate-200 rounded-xl p-1 bg-white">
      <div class="text-[11px] text-slate-600">Clave manual: <span class="font-mono font-bold select-all">${escapeHtml(m.enrol.secret)}</span></div></div>` : '';
  const intro = m.yaTieneFactor ? '<p class="text-xs text-slate-700">Escribe el código de 6 dígitos de tu app de autenticación.</p>' : '';
  abrirModal(m.yaTieneFactor ? '🔐 Verificación en dos pasos' : '🔐 Activar la verificación en dos pasos',
    `<form data-form="mfa-verificar" class="space-y-3">${err}${intro}${alta}
      <div><label class="block text-xs font-bold text-slate-700 mb-1">Código de 6 dígitos</label><input name="codigo" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" class="${INPUT} text-center text-lg tracking-widest font-mono"></div>
      <div class="flex justify-end gap-2 pt-1"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">${ui.mfaPend ? 'Cancelar e ir al inicio' : 'Salir sin cambios'}</button><button class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">Verificar</button></div></form>`, 'max-w-md');
}
FORMS['mfa-verificar'] = async fd => {
  const m = ui.mfa; if (!m) return;
  const codigo = String(fd.get('codigo') || '').trim();
  try {
    let factorId = m.enrol && m.enrol.id;
    if (!factorId) {
      const lf = await sb.auth.mfa.listFactors();
      const f = ((lf.data && lf.data.totp) || []).find(x => x.status === 'verified');
      if (!f) throw new Error('No hay un segundo factor activo en tu cuenta.');
      factorId = f.id;
    }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: codigo });
    if (error) throw new Error(/invalid/i.test(errMsg(error)) ? 'Código incorrecto o vencido. Inténtalo con el código nuevo de la app.' : errMsg(error));
    ui.mfa = null; cerrarModal();
    if (ui.mfaOk) ui.mfaOk(); else if (m.yaTieneFactor) { toast('Sesión verificada con tu código.'); ACC['mi-seguridad'](); } else toast('Verificación en dos pasos activada.');
  } catch (e) { m.error = errMsg(e); pintarModalMFA(); }
};

// ---- 3. «Mi seguridad» (todos) y configuración (SUPERADMIN) ----
ACC['mi-seguridad'] = async () => {
  let totp = [], cfg = null;
  try { const lf = await sb.auth.mfa.listFactors(); totp = ((lf.data && lf.data.totp) || []).filter(f => f.status === 'verified'); } catch (_) {}
  try { cfg = await q(sb.rpc('config_seguridad_estado')); } catch (_) {}
  const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel().then(r => r.data && r.data.currentLevel).catch(() => null);
  const sup = typeof esSuper === 'function' && esSuper();
  abrirModal('🔐 Mi seguridad', `<div class="space-y-3 text-xs text-slate-700">
    <div class="p-3 rounded-xl border ${totp.length ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}"><strong>Verificación en dos pasos:</strong> ${totp.length ? 'activada en tu cuenta' : 'no activada'}${aal ? ` (sesión actual: ${aal === 'aal2' ? 'verificada' : 'solo contraseña'})` : ''}.
      <div class="mt-2">${totp.length ? (aal !== 'aal2' ? '<button data-act="mfa-verificar-sesion" class="px-3 py-1.5 rounded-xl bg-cyan-700 text-white font-extrabold">Verificar esta sesión con mi código</button><p class="mt-1 text-[11px] text-slate-600">Necesario para poder encender la exigencia de 2FA.</p>' : '') : '<button data-act="mfa-activar" class="px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-extrabold">Activar ahora</button>'}</div></div>
    ${cfg ? `<div class="p-3 rounded-xl border border-slate-200 bg-slate-50"><div><strong>Exigir 2FA a ADMIN y SUPERADMIN:</strong> ${cfg.exigir_2fa ? '<span class="font-extrabold text-emerald-800">ENCENDIDO</span>' : '<span class="font-extrabold text-slate-600">apagado</span>'}</div>
      <div class="mt-1"><strong>Portal del asegurado:</strong> ${cfg.portal_habilitado ? '<span class="font-extrabold text-emerald-800">habilitado</span>' : '<span class="font-extrabold text-slate-600">apagado</span>'}</div>
      ${sup ? `<div class="mt-2 flex flex-wrap gap-2"><button data-act="cfg-2fa" data-v="${cfg.exigir_2fa ? '0' : '1'}" class="px-3 py-1.5 rounded-xl ${cfg.exigir_2fa ? 'bg-slate-200 text-slate-900' : 'bg-emerald-700 text-white'} font-extrabold">${cfg.exigir_2fa ? 'Apagar exigencia de 2FA' : 'Encender exigencia de 2FA'}</button>
        <button data-act="cfg-portal" data-v="${cfg.portal_habilitado ? '0' : '1'}" class="px-3 py-1.5 rounded-xl ${cfg.portal_habilitado ? 'bg-slate-200 text-slate-900' : 'bg-cyan-700 text-white'} font-extrabold">${cfg.portal_habilitado ? 'Apagar el portal' : 'Habilitar el portal'}</button></div>
        <p class="mt-2 text-[11px] text-slate-500">Para encender la exigencia debes haber entrado con tu código (sesión verificada). Quienes aún no tengan segundo factor deberán registrarlo al ingresar.</p>` : ''}</div>` : '<div class="p-3 rounded-xl border border-slate-200 bg-slate-50 text-[11px]">La configuración de seguridad estará disponible cuando se aplique la actualización v3.32 de la base.</div>'}
    <div class="text-right"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Cerrar</button></div></div>`, 'max-w-lg');
};
ACC['mfa-activar'] = () => abrirModalMFA(false);
ACC['mfa-verificar-sesion'] = () => abrirModalMFA(true);
async function cfgSet(clave, el) {
  const on = el.dataset.v === '1';
  if (clave === 'exigir_2fa' && on && !confirm('Desde este momento todo ADMIN y SUPERADMIN deberá ingresar con su código de 6 dígitos. ¿Encender?')) return;
  await q(sb.rpc('config_seguridad_set', { p_clave: clave, p_valor: on, p_nota: null }));
  toast('Configuración guardada.'); await ACC['mi-seguridad']();
}
ACC['cfg-2fa'] = el => cfgSet('exigir_2fa', el);
ACC['cfg-portal'] = el => cfgSet('portal_habilitado', el);

// ---- 4. Cierre de meses (listado completo) ----
(function () {
  const o = VISTAS.capturas;
  VISTAS.capturas = () => `<div class="flex justify-end mb-2"><button data-act="cierre-meses" class="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-extrabold">📅 Cierre de meses (listados completos)</button></div>` + o();
})();
const CIERRE_ETQ = { COMPLETO: ['Completo', 'bg-emerald-100 text-emerald-900'], PARCIAL: ['Parcial', 'bg-amber-100 text-amber-950'], FALTA: ['Falta', 'bg-rose-100 text-rose-900'] };
ACC['cierre-meses'] = async () => {
  if (!S.sociedadId) throw new Error('Elige primero una sociedad.');
  let meses = [], cargas = [];
  try { meses = await q(sb.rpc('fn_cierre_meses', { p_soc: S.sociedadId })); }
  catch (e) { throw new Error('No se pudo consultar el cierre de meses (¿ya se aplicó la actualización v3.32 de la base?): ' + errMsg(e)); }
  cargas = await q(sb.from('cargas_archivo').select('id,tipo,nombre_archivo,periodo,listado_completo,created_at').eq('sociedad_id', S.sociedadId).in('tipo', ['VENC_DANOS', 'VENC_RT']).order('periodo', { ascending: false }).order('created_at', { ascending: false }));
  const etq = k => { const [t, c] = CIERRE_ETQ[k] || [k, 'bg-slate-100']; return `<span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${c}">${t}</span>`; };
  const mesTxt = iso => (typeof mesDe === 'function' ? mesDe(String(iso).slice(0, 7) + '-01') : String(iso).slice(0, 7));
  abrirModal('📅 Cierre de meses', `<div class="space-y-3 text-xs">
    <p class="text-slate-600">Un mes solo se puede cerrar cuando están cargados como <strong>listado completo</strong> el mes anterior, el propio mes y el siguiente (Daños y RT), y el cajero del mes. Lo cargado como filtro a mano cuenta como Parcial.</p>
    <div class="border border-slate-200 rounded-xl overflow-hidden"><table class="w-full text-[11px]"><thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="px-2 py-1.5 text-left">Mes</th><th class="px-2 py-1.5">Daños</th><th class="px-2 py-1.5">RT</th><th class="px-2 py-1.5">Cajero</th><th class="px-2 py-1.5">¿Cerrable?</th></tr></thead><tbody class="divide-y divide-slate-100">
      ${meses.map(m => `<tr class="text-center"><td class="px-2 py-1.5 text-left font-bold">${escapeHtml(mesTxt(m.mes))}</td><td>${etq(m.danos)}</td><td>${etq(m.rt)}</td><td>${m.cajero ? etq('COMPLETO').replace('Completo', 'Cargado') : etq('FALTA')}</td><td>${m.cerrable ? '<span class="font-extrabold text-emerald-800">Sí</span>' : '<span class="text-slate-400">No</span>'}</td></tr>`).join('') || '<tr><td colspan="5" class="px-3 py-4 text-center text-slate-400">Sin cargas todavía.</td></tr>'}</tbody></table></div>
    <div class="font-extrabold text-slate-800">Archivos cargados</div>
    <div class="border border-slate-200 rounded-xl overflow-auto max-h-60"><table class="w-full text-[11px]"><tbody class="divide-y divide-slate-100">
      ${cargas.map(c => `<tr><td class="px-2 py-1.5"><div class="font-bold">${escapeHtml(c.nombre_archivo)}</div><div class="text-slate-500">${c.tipo === 'VENC_RT' ? 'RT' : 'Daños'} • ${escapeHtml(mesTxt(c.periodo || ''))}</div></td><td class="px-2 py-1.5 text-right whitespace-nowrap">${c.listado_completo ? etq('COMPLETO') : etq('PARCIAL')}${esAdmin() ? ` <button data-act="cierre-marcar" data-id="${c.id}" data-v="${c.listado_completo ? '0' : '1'}" class="ml-1 px-2 py-0.5 rounded-lg bg-white border border-slate-300 font-bold">${c.listado_completo ? 'Marcar parcial' : 'Marcar completo'}</button>` : ''}</td></tr>`).join('') || '<tr><td class="px-3 py-3 text-slate-400">Sin archivos.</td></tr>'}</tbody></table></div>
    <div class="text-right"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Cerrar</button></div></div>`, 'max-w-2xl');
};
ACC['cierre-marcar'] = async el => {
  const on = el.dataset.v === '1';
  await q(sb.rpc('marcar_listado_completo', { p_carga: el.dataset.id, p_completo: on, p_nota: null }));
  toast(on ? 'Marcado como listado completo.' : 'Marcado como parcial.'); await ACC['cierre-meses']();
};

// ---- 5. Portal del asegurado: invitar desde la lista de asegurados ----
ACC['portal-abrir'] = async el => {
  const c = (S.clientes || []).find(x => x.id === el.dataset.id); if (!c) return;
  let acc = null, cfg = null;
  try { const r = await q(sb.from('portal_accesos').select('*').eq('cliente_id', c.id)); acc = r[0] || null; } catch (e) { throw new Error('El portal aún no está disponible en la base (falta la actualización v3.32): ' + errMsg(e)); }
  try { cfg = await q(sb.rpc('config_seguridad_estado')); } catch (_) {}
  const url = new URL('portal/', location.href).href;
  const estado = acc ? { INVITADO: ['Invitado (aún no ha ingresado)', 'bg-amber-100 text-amber-950'], ACTIVO: ['Activo', 'bg-emerald-100 text-emerald-900'], BLOQUEADO: ['Bloqueado', 'bg-rose-100 text-rose-900'] }[acc.estado] : null;
  abrirModal('🌐 Portal del asegurado', `<form data-form="portal-invitar" class="space-y-3 text-xs"><input type="hidden" name="id" value="${c.id}">
    <div><div class="font-extrabold text-slate-900">${mayusHtml(c.nombre)}</div><div class="text-slate-500">${escapeHtml(c.cedula || '')}</div></div>
    ${cfg && !cfg.portal_habilitado ? '<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 font-bold text-amber-950">El portal está apagado: las invitaciones se guardan, pero nadie puede entrar hasta que el SUPERADMIN lo habilite (🔐 → Mi seguridad).</div>' : ''}
    ${estado ? `<div>Estado: <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${estado[1]}">${estado[0]}</span>${acc.ultimo_ingreso ? ` • último ingreso ${escapeHtml(fmtFecha(String(acc.ultimo_ingreso).slice(0, 10)))}` : ''}</div>` : ''}
    <div><label class="block font-bold text-slate-700 mb-1">Correo del asegurado *</label><input name="correo" type="email" required value="${escapeHtml(acc ? acc.correo : (c.correo || ''))}" class="${INPUT}"></div>
    <p class="text-slate-600">El asegurado entra en <span class="font-mono select-all">${escapeHtml(url)}</span> con ese correo: recibe un código de un solo uso, sin contraseña. Solo ve sus pólizas vigentes y sus recibos; nunca comisiones.</p>
    <div class="flex flex-wrap justify-end gap-2 pt-1">${acc ? `<button type="button" data-act="portal-bloquear" data-id="${c.id}" data-v="${acc.estado === 'BLOQUEADO' ? '0' : '1'}" class="px-3 py-2 rounded-xl border ${acc.estado === 'BLOQUEADO' ? 'border-emerald-400 text-emerald-900' : 'border-rose-300 text-rose-800'} font-bold">${acc.estado === 'BLOQUEADO' ? 'Reactivar acceso' : 'Bloquear acceso'}</button>` : ''}
      <button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">${acc ? 'Actualizar invitación' : 'Invitar al portal'}</button></div></form>`, 'max-w-lg');
};
FORMS['portal-invitar'] = async fd => {
  const r = await q(sb.rpc('portal_invitar', { p_cliente: fd.get('id'), p_correo: String(fd.get('correo') || '').trim() }));
  cerrarModal(); toast(`Invitación guardada para ${r.correo}.`);
};
ACC['portal-bloquear'] = async el => {
  await q(sb.rpc('portal_bloquear', { p_cliente: el.dataset.id, p_bloquear: el.dataset.v === '1' }));
  toast(el.dataset.v === '1' ? 'Acceso bloqueado.' : 'Acceso reactivado.'); cerrarModal();
};
