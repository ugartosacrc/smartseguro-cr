// =========================================================================
// VISTA: PARÁMETROS, MODO DE PRUEBA, TEMA CR, ASEGURADORAS Y REPORTERÍA
// =========================================================================
VISTAS.parametros = () => {
  const tabs = [
    ['prueba', '🧪 Modo de Prueba'],
    ['tema', '🇨🇷 Tema Encabezado'],
    ['bitacora', '🧾 Bitácora de actividad']
  ];
  if (esAdmin()) {
    tabs.push(
      ['comisiones', '📦 Productos y Líneas'],
      ['usuarios', '👥 Usuarios'],
      ['cuentas', '🏦 Aseguradoras y Cuentas'],
      ['whatsapp', '📲 WhatsApp Desktop'],
      ['bccr', '💱 Tipo Cambio BCCR'],
      ['traspasos', '🔄 Migración de Agente y Cartera']
    );
  }
  if (esSuper()) {
    tabs.push(
      ['padron', '🧑‍💼 Padrón Intermediarios'],
      ['sociedades', '🏛️ Sociedades SUGESE'],
      ['ubicaciones', '🗺️ Provincias, Cantones y Distritos'],
      ['catalogos', '📚 Catálogos SUGESE'],
      ['bd', '🗄️ Administración de BD']
    );
  }
  const tab = tabs.some(t => t[0] === ui.paramTab) ? ui.paramTab : tabs[0][0];
  const nav = tabs.map(([id, l]) => `<button data-act="param-tab" data-t="${id}" class="px-3 py-2 rounded-xl text-xs font-extrabold ${tab === id ? 'bg-[#0b2545] text-white shadow-sm' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'}">${l}</button>`).join('');
  let body = '';
  if (tab === 'prueba') body = paramModoPrueba();
  else if (tab === 'traspasos' && esAdmin()) body = VISTAS.traspasos();
  else if (tab === 'ubicaciones' && esSuper()) body = paramUbicaciones();
  else if (tab === 'tema') body = paramTemaEncabezado();
  else if (tab === 'bitacora') body = paramBitacora();
  else if (tab === 'comisiones' && esAdmin()) body = paramComisiones();
  else if (tab === 'usuarios' && esAdmin()) body = paramUsuarios();
  else if (tab === 'cuentas' && esAdmin()) body = superCuentas();
  else if (tab === 'whatsapp' && esAdmin()) body = paramWhatsapp();
  else if (tab === 'bccr' && esAdmin()) body = paramBccr();
  else if (tab === 'sociedades' && esSuper()) body = paramSociedades();
  else if (tab === 'padron' && esSuper()) body = paramPadron();
  else if (tab === 'catalogos' && esSuper()) body = paramCatalogos();
  else if (tab === 'bd' && esSuper()) body = paramAdminBD();

  return `<div class="space-y-4">
    ${cabecera('Parámetros y Configuración de Plataforma', 'Modo de prueba, comisiones, usuarios, aseguradoras, traspasos de cartera, padrón y catálogos SUGESE.', btnAyuda('parametros'))}
    <div class="flex flex-wrap gap-2">${nav}</div>
    ${body}
  </div>`;
};
ACC['param-tab'] = el => { ui.paramTab = el.dataset.t; if (ui.paramTab === 'bitacora') { cargarBitacora(); return; } render(); };

function paramModoPrueba() {
  const st = getSessionTest();
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4 text-xs">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-sm font-extrabold text-slate-900">🧪 Modo de Prueba por Sesión (${mayusHtml(S.perfil.nombre)})</h2>
        <p class="text-xs text-slate-500">Por defecto toma el teléfono y correo del usuario activo. Los contactos reales de clientes en Supabase nunca se modifican.</p>
      </div>
      <label class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border font-extrabold cursor-pointer ${st.activo ? 'bg-amber-100 border-amber-300 text-amber-950' : 'bg-slate-50 border-slate-200 text-slate-700'}">
        <input type="checkbox" data-act="toggle-session-test" ${st.activo ? 'checked' : ''}>
        <span>${st.activo ? 'Modo de Prueba ACTIVADO en esta sesión' : 'Activar Modo de Prueba en esta sesión'}</span>
      </label>
    </div>
    <div class="grid sm:grid-cols-2 gap-3 max-w-2xl">
      <div><label class="block font-bold text-slate-700 mb-1">Teléfono destino de pruebas (8 dígitos CR)</label><input data-act-change="test-tel" value="${escapeHtml(st.telefono || '')}" placeholder="88484955" class="${INPUT} font-mono"></div>
      <div><label class="block font-bold text-slate-700 mb-1">Correo destino de pruebas</label><input data-act-change="test-mail" value="${escapeHtml(st.correo || '')}" placeholder="correo@dominio.cr" class="${INPUT}"></div>
    </div>
  </div>`;
}
ACC['toggle-session-test'] = el => { setSessionTest({ activo: el.checked }); render(); toast(el.checked ? 'Modo de prueba activado.' : 'Modo de prueba desactivado.', 'info'); };
CAMBIOS['test-tel'] = el => { const tel = sanitizePhone8(el.value); if (el.value.trim() && !tel) throw new Error('Ingresa 8 dígitos válidos de Costa Rica.'); setSessionTest({ telefono: tel }); render(); toast('Teléfono de prueba actualizado.', 'info'); };
CAMBIOS['test-mail'] = el => { setSessionTest({ correo: el.value.trim() }); render(); toast('Correo de prueba actualizado.', 'info'); };

const TEMA_MODOS = [
  ['MENSUAL', '🗓️ Mensual', 'Un tema distinto cada mes de Costa Rica (como hasta ahora).'],
  ['EFEMERIDES', '🇨🇷 Efemérides', 'El día de una efeméride muestra su propio dibujo; el resto de los días rige el tema del mes.'],
  ['SIN', '⬜ Sin ilustración', 'Encabezado liso, sin dibujos ni leyenda.']
];
function paramTemaEncabezado() {
  const modo = S.temaModo || 'MENSUAL', sup = esSuper();
  const prefs = loadPrefs(), y = Number(getTodayISO().slice(0, 4));
  const efs = typeof efemeridesDelAnio === 'function' ? efemeridesDelAnio(y) : [];
  const curMes = prefs.headerMes || 'AUTO', curFecha = prefs.headerFecha || '';
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4 text-xs">
    <h2 class="text-sm font-extrabold text-slate-900">🇨🇷 Tema del encabezado (para todos los usuarios)</h2>
    <p class="text-slate-500">${sup ? 'Lo que elijas aquí lo ven todos los usuarios al recargar la aplicación.' : 'Lo define el SUPERADMIN y vale para todos. Modo actual: <strong>' + escapeHtml((TEMA_MODOS.find(m => m[0] === modo) || [])[1] || modo) + '</strong>.'}</p>
    <div class="grid sm:grid-cols-3 gap-2">${TEMA_MODOS.map(([v, n, d]) => `<label class="flex gap-2 items-start p-3 rounded-xl border ${modo === v ? 'border-emerald-500 bg-emerald-50' : 'border-slate-200'} ${sup ? 'cursor-pointer' : 'opacity-70'}"><input type="radio" name="tema-modo" value="${v}" data-act-change="tema-modo" ${modo === v ? 'checked' : ''} ${sup ? '' : 'disabled'} class="mt-0.5"><span><span class="block font-extrabold text-slate-900">${n}</span><span class="block text-slate-600">${d}</span></span></label>`).join('')}</div>
    ${sup ? `<div class="border-t pt-3 space-y-2"><h3 class="font-extrabold text-slate-800">Vista previa (solo para ti, en este navegador)</h3>
      <div class="grid sm:grid-cols-2 gap-2 max-w-2xl">
        <select data-act-change="header-mes" class="${INPUT}"><option value="AUTO" ${curMes === 'AUTO' ? 'selected' : ''}>Mes: el actual de Costa Rica</option>${MESES.map(([v, n]) => `<option value="${v}" ${curMes === v ? 'selected' : ''}>Previsualizar ${n}</option>`).join('')}</select>
        <select data-act-change="header-fecha" class="${INPUT}"><option value="">Efeméride: ninguna (rige el modo elegido)</option>${efs.map(e => `<option value="${y}-${e.md}" ${curFecha === y + '-' + e.md ? 'selected' : ''}>${e.md.slice(3)}/${e.md.slice(0, 2)} · ${escapeHtml(e.badge.replace(/^\S+\s/, '').split('•').pop().trim())}${e.fuente === 'PROPUESTA' ? ' ⚑ propuesta' : ''}</option>`).join('')}</select>
      </div><p class="text-slate-500">${efs.length} efemérides cargadas para ${y}. «⚑ propuesta» = fecha sugerida por Claude, pendiente de confirmar.</p></div>` : ''}
  </div>`;
}
CAMBIOS['header-mes'] = el => { savePrefs({ headerMes: el.value }); render(); };
CAMBIOS['header-fecha'] = el => { savePrefs({ headerFecha: el.value }); render(); };
CAMBIOS['tema-modo'] = async el => {
  if (!esSuper()) throw new Error('Solo el SUPERADMIN cambia el tema.');
  S.temaModo = await q(sb.rpc('tema_encabezado_set', { p_modo: el.value }));
  render(); toast('Tema del encabezado actualizado para todos los usuarios.', 'info');
};

