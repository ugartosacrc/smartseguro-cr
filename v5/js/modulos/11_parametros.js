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
      ['traspasos', '🔄 Migración de Agente y Cartera'],
      ['padron', '🧑‍💼 Padrón Intermediarios']
    );
  }
  if (esSuper()) {
    tabs.push(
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
  else if (tab === 'padron' && esAdmin()) body = paramPadron();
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
        <h2 class="text-sm font-extrabold text-slate-900">🧪 Modo de Prueba por Sesión (${escapeHtml(S.perfil.nombre)})</h2>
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

function paramTemaEncabezado() {
  const cur = loadPrefs().headerMes || 'AUTO';
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs">
    <h2 class="text-sm font-extrabold text-slate-900">🇨🇷 Encabezamiento Dinámico Cultural de Costa Rica (12 Meses)</h2>
    <p class="text-xs text-slate-500">En modo automático detecta el mes calendario de Costa Rica y calcula astronómicamente si Semana Santa cae en Marzo o Abril.</p>
    <div class="max-w-md"><select data-act-change="header-mes" class="${INPUT}">
      <option value="AUTO" ${cur === 'AUTO' ? 'selected' : ''}>🔄 Automático según mes actual de Costa Rica</option>
      ${MESES.map(([v, n]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>Previsualizar ${n}</option>`).join('')}
    </select></div>
  </div>`;
}
CAMBIOS['header-mes'] = el => { savePrefs({ headerMes: el.value }); render(); };

