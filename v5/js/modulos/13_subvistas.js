// =========================================================================
// SUBVISTAS: COMISIONES, USUARIOS (CON EDICIÓN COMPLETA), CUENTAS, SUGESE, BD
// =========================================================================
function paramComisiones() {
  const asegs = S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
  const asegId = F('comAseg', (asegs.find(a => esAseguradoraINS(a)) || asegs[0] || {}).id || '');
  const q = normalizeTextKey(F('comQ'));
  const soloActivas = F('comSoloAct', '0') === '1';
  let lineas = S.cat.lineas.filter(l => {
    if (asegId && l.aseguradora_id !== asegId) return false;
    const activa = tarifaEfectiva(l.id).habilitada;
    if (soloActivas && !activa) return false;
    if (F('comSinSimb', '0') === '1' && simbolosDeLinea(l).size) return false;
    if (F('comSinPct', '0') === '1') { const te0 = tarifaEfectiva(l.id); if (te0.em !== null && te0.ren !== null) return false; }
    return !q || normalizeTextKey(l.ramo + ' ' + l.nombre + ' ' + (l.symb || '')).includes(q);
  });
  lineas = aplicarOrden('com-lin', lineas, {
    ramo: l => l.ramo, nombre: l => l.nombre, symb: l => l.symb || '',
    emision: l => { const v = tarifaEfectiva(l.id).em; return v === null ? -1 : v; },
    renov: l => { const v = tarifaEfectiva(l.id).ren; return v === null ? -1 : v; }
  });
  if (!ui.sort['com-lin']) lineas.sort((a, b) => (a.ramo + a.nombre).localeCompare(b.ramo + b.nombre));
  const pg = paginar('com-lin', lineas, 100);

  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
    ${!esAsist() && pagosPorDefinir().length ? avisoComisionesPorDefinir() : ''}
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div><h2 class="text-sm font-extrabold text-slate-900">💰 Tarifario de Comisiones por Línea (${lineas.length} líneas)</h2><p class="text-xs text-slate-500">Los % en gris son la base del catálogo (aplican a todas las sociedades). Escribir un % lo cambia solo para esta sociedad; dejarlo vacío vuelve a la base. "Habilitada" oculta o muestra el producto en las listas de esta sociedad.</p></div>
      <div class="flex flex-wrap items-center gap-2">
        <select data-in="comAseg" class="${SEL}">${asegs.map(a => `<option value="${a.id}" ${a.id === asegId ? 'selected' : ''}>${mayusHtml(a.nombre)}</option>`).join('')}</select>
        ${buscador('comQ', 'Filtrar ramo, línea o símbolo...')}
        <label class="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold cursor-pointer"><input type="checkbox" data-act="com-solo-act" ${soloActivas ? 'checked' : ''}> Solo marcadas</label>
        <label class="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold cursor-pointer"><input type="checkbox" data-act="com-sin-simb" ${F('comSinSimb', '0') === '1' ? 'checked' : ''}> Sin símbolo (${S.cat.lineas.filter(l => (!asegId || l.aseguradora_id === asegId) && !simbolosDeLinea(l).size).length})</label>
        <label class="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold cursor-pointer"><input type="checkbox" data-act="com-sin-pct" ${F('comSinPct', '0') === '1' ? 'checked' : ''}> % sin definir</label>
        <button data-act="com-activar-todas" class="px-3 py-2 rounded-xl bg-cyan-700 text-white text-xs font-extrabold">✓ Activar todas</button>
        ${esSuper() ? `<button data-act="com-nueva-linea" class="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold">+ Agregar línea / producto</button>` : ''}
        ${esSuper() ? `<label class="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold cursor-pointer">📥 Cargar SUGESE (.xlsx)<input type="file" data-file="sugese-prod" accept=".xlsx,.xls" class="hidden"></label>` : ''}
      </div>
    </div>
    <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">
      ${thSort('com-lin', ['Habilitada', { k: 'ramo', l: 'Ramo SUGESE' }, { k: 'nombre', l: 'Línea / Producto' }, { k: 'symb', l: 'Símbolo' }, { k: 'emision', l: '% Emisión' }, { k: 'renov', l: '% Renovación' }, 'Lleva 13% IVA', 'Renueva'])}
      <tbody class="divide-y divide-slate-100">
        ${pg.filas.length ? pg.filas.map(l => {
          const te = tarifaEfectiva(l.id), actLin = te.habilitada, iva = te.iva;
          const pctIn = (k, propio, efectivo, base) => { const sinDef = efectivo === null || efectivo === undefined; return `<input type="number" step="0.01" min="0" data-act-change="${k}" data-id="${l.id}" value="${propio ? efectivo : ''}" placeholder="${sinDef ? 'definir' : Number(base)}" title="${propio ? 'Propio de esta sociedad' : (sinDef ? 'Sin definir: las comisiones de esta línea quedan «por definir» (0) hasta completar el %' : 'Base del catálogo')}" class="w-24 px-2 py-1 rounded-lg border ${propio ? 'border-emerald-500 bg-emerald-50 font-bold' : (sinDef ? 'border-amber-400 bg-amber-50' : 'border-slate-300')} text-xs tabular-nums">`; };
          return `<tr class="hover:bg-slate-50 ${actLin ? '' : 'opacity-60'}">
            <td class="px-4 py-2"><input type="checkbox" data-act="tarifa-activa" data-id="${l.id}" ${actLin ? 'checked' : ''}></td>
            <td class="px-4 py-2 font-semibold text-slate-700">${escapeHtml(l.ramo)}</td>
            <td class="px-4 py-2 font-bold text-slate-900">${mayusHtml(l.nombre)}</td>
            <td class="px-4 py-2">${esSuper() ? `<input data-act-change="lin-symb" data-id="${l.id}" value="${escapeHtml([...simbolosDeLinea(l)].join(', '))}" placeholder="AUT, AUC…" title="Varios símbolos separados por coma" class="w-40 px-2 py-1 rounded-lg border ${simbolosDeLinea(l).size ? 'border-slate-300' : 'border-amber-400 bg-amber-50'} font-mono uppercase text-xs">` : `<span class="font-mono">${escapeHtml([...simbolosDeLinea(l)].join(', ') || '—')}</span>`}</td>
            <td class="px-4 py-2">${pctIn('tarifa-em', te.emPropio, te.em, l.pct_emision_base)}</td>
            <td class="px-4 py-2">${pctIn('tarifa-ren', te.renPropio, te.ren, l.pct_renovacion_base)}</td>
            <td class="px-4 py-2"><input type="checkbox" data-act="tarifa-iva" data-id="${l.id}" ${iva ? 'checked' : ''}></td>
            <td class="px-4 py-2">${esSuper() ? `<input type="checkbox" data-act="lin-renueva" data-id="${l.id}" ${l.renovable !== false ? 'checked' : ''}>` : (l.renovable !== false ? 'Sí' : 'No')}</td>
          </tr>`;
        }).join('') : '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">No hay líneas cargadas para esta aseguradora.</td></tr>'}
      </tbody>
    </table></div>${pg.nav}
  </div>`;
}
ACC['com-sin-pct'] = el => { ui.f.comSinPct = el.checked ? '1' : '0'; render(); };
ACC['com-sin-simb'] = el => { ui.f.comSinSimb = el.checked ? '1' : '0'; render(); };
ACC['com-solo-act'] = el => { ui.f.comSoloAct = el.checked ? '1' : '0'; render(); };
ACC['tarifa-activa'] = el => guardarTarifa(el.dataset.id, { activa: el.checked }).then(() => { toast(el.checked ? 'Producto habilitado en esta sociedad.' : 'Producto oculto en las listas de esta sociedad.', 'info'); render(); });
ACC['lin-renueva'] = el => q(sb.from('lineas').update({ renovable: el.checked }).eq('id', el.dataset.id)).then(() => { const l = S.cat.lineas.find(x => x.id === el.dataset.id); if (l) l.renovable = el.checked; rebuildIndexes(); toast(el.checked ? 'El producto renueva.' : 'El producto no renueva: sus pólizas se dan por concluidas al cubrir el período pagado.', 'info'); render(); });
ACC['com-activar-todas'] = () => conTarea('com-act-all', async () => {
  const asegs = S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
  const asegId = F('comAseg', (asegs.find(a => esAseguradoraINS(a)) || asegs[0] || {}).id || '');
  const list = S.cat.lineas.filter(l => !asegId || l.aseguradora_id === asegId);
  for (const l of list) await guardarTarifa(l.id, { activa: true });
  toast(`${list.length} línea(s) marcadas como activas.`);
});
ACC['com-nueva-linea'] = () => {
  const asegs = S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
  const asegId = F('comAseg', (asegs.find(a => esAseguradoraINS(a)) || asegs[0] || {}).id || '');
  abrirModal('Agregar Línea de Seguro', `<form data-form="com-nueva-linea" class="space-y-3">
    ${selectCampo('aseguradora_id', 'Aseguradora', asegs.map(a => [a.id, a.nombre]), asegId)}
    <div class="grid grid-cols-2 gap-3">${campo('categoria', 'Categoría', { val: 'Seguros Generales' })}${campo('ramo', 'Ramo', { req: true, val: 'Daños / Generales' })}</div>
    ${campo('nombre', 'Nombre de la línea / producto', { req: true })}
    <div class="grid grid-cols-2 gap-3">${campo('symb', 'Símbolo (opcional)')}${selectCampo('monedas', 'Moneda(s)', [['CRC', 'Colones'], ['USD', 'Dólares'], ['CRC,USD', 'Colones y dólares']], 'CRC')}</div>
    <div class="grid grid-cols-2 gap-3">${campo('pct_em', '% Comisión emisión (base) — vacío = sin definir', { tipo: 'number', val: '', extra: 'step="0.01" min="0"' })}${campo('pct_ren', '% Comisión renovación (base) — vacío = sin definir', { tipo: 'number', val: '', extra: 'step="0.01" min="0"' })}</div>
    <div class="flex flex-wrap gap-4 text-xs font-bold text-slate-700"><label class="flex items-center gap-2"><input type="checkbox" name="paga_iva" checked> Lleva 13 % IVA</label><label class="flex items-center gap-2"><input type="checkbox" name="renovable" checked> Renueva</label></div>
    ${modalBtns('Agregar línea')}</form>`, 'max-w-lg');
};
FORMS['com-nueva-linea'] = fd => conTarea('com-add-lin', async () => {
  const fila = { aseguradora_id: fd.get('aseguradora_id'), categoria: String(fd.get('categoria') || '').trim() || null, ramo: String(fd.get('ramo')).trim(), nombre: String(fd.get('nombre')).trim(), symb: String(fd.get('symb') || '').trim().toUpperCase(), monedas: fd.get('monedas') || 'CRC', paga_iva: fd.get('paga_iva') === 'on', renovable: fd.get('renovable') === 'on', pct_emision_base: (fd.get('pct_em') === '' || fd.get('pct_em') === null) ? null : roundMoney(fd.get('pct_em')), pct_renovacion_base: (fd.get('pct_ren') === '' || fd.get('pct_ren') === null) ? null : roundMoney(fd.get('pct_ren')), origen: 'INTERNO', activa: true };
  if (!fila.ramo || !fila.nombre) throw new Error('Ramo y Nombre son obligatorios.');
  const toks = tokensSimbolo(fila.symb); fila.symb = toks.join('|');
  await upsertChunks('lineas', [fila], 'aseguradora_id,ramo,nombre');
  S.cat.lineas = await fetchAll('lineas');
  if (toks.length) { const nl = S.cat.lineas.find(l => l.aseguradora_id === fila.aseguradora_id && l.ramo === fila.ramo && l.nombre === fila.nombre); if (nl) { await q(sb.from('linea_simbolos').upsert(toks.map(simbolo => ({ linea_id: nl.id, simbolo })), { onConflict: 'linea_id,simbolo' })); S.cat.lineaSimbolos = await fetchAll('linea_simbolos'); } }
  rebuildIndexes();
  cerrarModal();
  toast('Línea agregada y disponible en Comisiones y Pólizas.');
});
CAMBIOS['lin-symb'] = async el => { try { await guardarSimbolosLinea(el.dataset.id, el.value); toast('Símbolos actualizados.', 'info'); render(); } catch (e) { toast('No se pudo guardar: ' + (e.message || e), 'error'); } };
CAMBIOS['tarifa-em'] = el => guardarTarifa(el.dataset.id, { pct_emision: el.value === '' ? null : roundMoney(el.value) }).then(async () => { await recalcularPorDefinir(null, { silencioso: true }); toast(el.value === '' ? 'Emisión: vuelve al % base del catálogo.' : 'Tarifa de emisión guardada para esta sociedad.', 'info'); render(); });
CAMBIOS['tarifa-ren'] = el => guardarTarifa(el.dataset.id, { pct_renovacion: el.value === '' ? null : roundMoney(el.value) }).then(async () => { await recalcularPorDefinir(null, { silencioso: true }); toast(el.value === '' ? 'Renovación: vuelve al % base del catálogo.' : 'Tarifa de renovación guardada para esta sociedad.', 'info'); render(); });
ACC['tarifa-iva'] = el => guardarTarifa(el.dataset.id, { paga_iva: el.checked }).then(() => toast('Condición de IVA actualizada.', 'info'));
ARCHIVOS['sugese-prod'] = async files => {
  let totalRows = [];
  for (const file of files) {
    const wb = await leerLibro(file);
    for (const sh of wb.SheetNames) {
      const { filas } = leerHojaFilas(wb, sh);
      if (filas.length) totalRows = totalRows.concat(filas);
    }
  }
  const res = await importarCatalogosSugese({ productos: parseCatalogoSugese('productos', totalRows) });
  S.cat.lineas = await fetchAll('lineas');
  rebuildIndexes();
  toast(`${res.lineas || 0} líneas sincronizadas desde ${totalRows.length} fila(s).`);
};

// v4.3: intermediarios ACTIVOS de la sociedad elegida (antes, los que no tenían agencia coincidían con
// cualquier sociedad y la lista mostraba todo el padrón). Agente Directo (AD) = agentes independientes sin agencia.
function intermediariosPadronSociedad(socId) {
  const soc = (S.cat.sociedades || []).find(z => z.id === (socId || S.sociedadId)), all = S.cat.intermediarios || [];
  if (!soc) return [];
  const conUsuario = x => S.cat.perfiles.some(p => (x.licencia && String(p.licencia_sugese || '') === String(x.licencia)) || (x.cedula && sanitizeCedula(p.cedula || '') === sanitizeCedula(x.cedula)));
  const lista = soc.tipo === 'AD'
    ? all.filter(x => x.activo && x.tipo === 'AS' && !String(x.agencia_vinculada || '').trim())
    : all.filter(x => x.activo && interDeSociedad(x, soc));
  return lista.filter(x => !conUsuario(x)).sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
}

const puedeCambiarCorreo = u => !!u && (esSuper() || (rol() === 'ADMIN' && ['AGENTE', 'ASISTENTE'].includes(u.rol) && u.sociedad_id === S.perfil.sociedad_id));
function paramUsuarios() {
  const usrQ = normalizeTextKey(F('usrQ')), usrEst = F('usrEst', 'TODOS');
  // v5.0.0-a20: el SUPERADMIN filtra por sociedad (por defecto, la sociedad activa).
  const usrSoc = esSuper() ? F('usrSoc', 'ACTIVA') : 'ACTIVA';
  const pasaSoc = p => usrSoc === 'TODAS' ? true : usrSoc === 'NINGUNA' ? !p.sociedad_id
    : usrSoc === 'ACTIVA' ? (esSuper() ? (!S.sociedadId || p.sociedad_id === S.sociedadId || p.rol === 'SUPERADMIN') : p.sociedad_id === S.sociedadId)
    : p.sociedad_id === usrSoc;
  const socNombre = id => { const s = (S.cat.sociedades || []).find(x => x.id === id); return s ? s.nombre : ''; };
  const selSoc = esSuper() ? `<select data-in="usrSoc" class="${SEL} max-w-[260px]"><option value="ACTIVA">Sociedad activa${S.sociedad ? ' (' + escapeHtml(mayus(S.sociedad.nombre)) + ')' : ''}</option><option value="TODAS" ${usrSoc === 'TODAS' ? 'selected' : ''}>Todas las sociedades</option><option value="NINGUNA" ${usrSoc === 'NINGUNA' ? 'selected' : ''}>Sin sociedad</option>${[...(S.cat.sociedades || [])].sort((a, b) => String(a.nombre).localeCompare(String(b.nombre))).map(s => `<option value="${s.id}" ${usrSoc === s.id ? 'selected' : ''}>${escapeHtml(mayus(s.nombre))}${s.activa === false ? ' (inactiva)' : ''}</option>`).join('')}</select>` : '';
  let lista = S.cat.perfiles.filter(pasaSoc)
    .filter(u => (usrEst === 'TODOS' || (usrEst === 'ACTIVOS' ? u.activo : !u.activo)) && (!usrQ || normalizeTextKey(u.nombre + ' ' + u.correo + ' ' + u.rol).includes(usrQ)));
  lista = aplicarOrden('usr', lista, { nombre: u => u.nombre || '', rol: u => u.rol || '', doble: u => u.es_agente ? 1 : 0, pct: u => Number(u.pct_admin_cartera || 0), estado: u => u.activo ? 1 : 0 });
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div><h2 class="text-sm font-extrabold text-slate-900">👥 Usuarios, Intermediarios SUGESE, Doble Función y % Administración</h2><p class="text-xs text-slate-500">Edita perfiles, licencia, teléfono, correo, agente asignado o % administración, o crea nuevos usuarios.</p></div>
      <div class="flex flex-wrap items-center gap-2">${selSoc}${buscador('usrQ', 'Buscar nombre, correo o rol...')}<select data-in="usrEst" class="${SEL}"><option value="TODOS">Todos</option><option value="ACTIVOS" ${usrEst === 'ACTIVOS' ? 'selected' : ''}>Activos</option><option value="INACTIVOS" ${usrEst === 'INACTIVOS' ? 'selected' : ''}>Inactivos</option></select><button data-act="mi-seguridad" class="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-xs font-extrabold" title="Verificación en dos pasos (2FA) y portal del asegurado">🔐 Seguridad (2FA)</button><button data-act="usr-nuevo" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">+ Nuevo usuario</button>${faltantesPadron().length && esSuper() ? `<button data-act="usr-crear-faltantes" class="px-3.5 py-2 rounded-xl bg-cyan-700 text-white text-xs font-extrabold" title="Crea, sin acceso a la app, a los intermediarios activos del padrón que aún no tienen usuario">➕ Crear ${faltantesPadron().length} intermediario(s) del padrón</button>` : ''}</div>
    </div>
    <p class="text-[11px] text-slate-500">Los usuarios no se eliminan: se <strong>inactivan</strong>. Inactivar bloquea el acceso a los datos y el inicio de sesión. El SUPERADMIN no puede inactivarse.</p>
    <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">
      ${thSort('usr', [{ k: 'nombre', l: 'Nombre / Correo' }, { k: 'rol', l: 'Rol / Licencia' }, { k: 'doble', l: 'Doble Función' }, { k: 'pct', l: '% Admin.' }, { k: 'estado', l: 'Estado' }, '>Acciones'])}
      <tbody class="divide-y divide-slate-100">
        ${lista.map(u => `<tr class="hover:bg-slate-50 ${u.activo ? '' : 'opacity-60 bg-slate-50'}">
          <td class="px-4 py-2.5"><div class="font-bold text-slate-900">${mayusHtml(u.nombre)}</div>${esSuper() && usrSoc !== 'ACTIVA' ? `<div class="text-[10px] font-bold text-indigo-700">${u.sociedad_id ? escapeHtml(mayus(socNombre(u.sociedad_id) || 'Sociedad desconocida')) : 'SIN SOCIEDAD'}</div>` : ''}<div class="text-[11px] text-slate-500">${u.sin_acceso ? '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">Sin acceso a la app</span>' : escapeHtml(u.correo)}${u.telefono ? ' • ' + escapeHtml(u.telefono) : ''}</div></td>
          <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-100 font-bold">${u.rol === 'AGENTE' ? 'INTERMEDIARIO' : escapeHtml(u.rol)}</span>${u.licencia_sugese ? ' • <span class="font-mono">' + escapeHtml(u.licencia_sugese) + '</span>' : ''}${u.rol === 'ASISTENTE' && u.agente_id ? `<div class="text-[10px] text-slate-500">Asiste a: ${escapeHtml(ownerNombre(u.agente_id))}</div>` : ''}</td>
          <td class="px-4 py-2.5">${(u.rol === 'ADMIN' || u.rol === 'SUPERADMIN') && !esSuper() ? (u.es_agente ? '<span class="text-cyan-900 font-bold" title="Solo el SUPERADMIN cambia la doble función">Cartera propia</span>' : '—') : (u.rol === 'ADMIN' || u.rol === 'SUPERADMIN') ? `<label class="inline-flex items-center gap-1.5 font-bold text-cyan-900 cursor-pointer"><input type="checkbox" data-act="usr-es-agente" data-id="${u.id}" ${u.es_agente ? 'checked' : ''}><span>Cartera propia</span></label>` : (u.rol === 'AGENTE' ? '<span class="text-emerald-700 font-bold">Sí</span>' : '—')}</td>
          <td class="px-4 py-2.5"><input type="number" step="0.01" data-act-change="usr-admin-pct" data-id="${u.id}" value="${Number(u.pct_admin_cartera || 0)}" class="w-20 px-2 py-1 rounded-lg border border-slate-300 text-xs tabular-nums"></td>
          <td class="px-4 py-2.5">${u.rol === 'SUPERADMIN' ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold" title="El SUPERADMIN no se puede inactivar">🔒 Activo</span>' : u.sin_acceso ? `<button data-act="usr-habilitar" data-id="${u.id}" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[11px]">🔑 Habilitar acceso</button>` : `<label class="inline-flex items-center gap-1.5 cursor-pointer"><input type="checkbox" data-act="usr-activo" data-id="${u.id}" ${u.activo ? 'checked' : ''}> ${u.activo ? 'Activo' : '<strong class="text-rose-700">Inactivo</strong>'}</label>`}</td>
          <td class="px-4 py-2.5 text-right whitespace-nowrap"><button data-act="usr-editar" data-id="${u.id}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[11px] font-bold">✏️ Editar</button></td>
        </tr>`).join('')}
      </tbody>
    </table></div>
  </div>`;
}
CAMBIOS['usr-admin-pct'] = el => actualizarPerfil(el.dataset.id, { pct_admin_cartera: roundMoney(el.value) }).then(() => toast('% Administración actualizado.', 'info'));
ACC['usr-es-agente'] = el => actualizarPerfil(el.dataset.id, { es_agente: el.checked }).then(() => { toast(el.checked ? 'Doble función activada.' : 'Doble función desactivada.', 'info'); render(); });
ACC['usr-activo'] = async el => {
  try {
    const u = S.cat.perfiles.find(x => x.id === el.dataset.id);
    if (u && u.rol === 'SUPERADMIN') throw new Error('El SUPERADMIN no se puede inactivar.');
    if (el.dataset.id === S.perfil.id && !el.checked) throw new Error('No puedes inactivar tu propio usuario.');
    await actualizarPerfil(el.dataset.id, { activo: el.checked });
    toast(el.checked ? 'Usuario activado: puede iniciar sesión.' : 'Usuario inactivado: ya no puede iniciar sesión ni ver datos.', 'info'); render();
  } catch (e) { render(); throw e; }
};

function modalEditarUsuario(u, v = {}) {
  if (!u) return;
  const rolActual = v.rol || u.rol;
  const rolesOpts = esSuper()
    ? [['SUPERADMIN', 'SUPERADMIN'], ['ADMIN', 'ADMIN (Administrador Sociedad)'], ['AGENTE', 'INTERMEDIARIO (CS- / AS-)'], ['ASISTENTE', 'ASISTENTE']]
    : [['AGENTE', 'INTERMEDIARIO (CS- / AS-)'], ['ASISTENTE', 'ASISTENTE']];
  const agentesSoc = S.cat.perfiles.filter(p => p.activo && p.id !== u.id && (!u.sociedad_id || p.sociedad_id === u.sociedad_id) && (p.rol === 'AGENTE' || p.es_agente));
  abrirModal(`Editar Usuario — ${mayus(u.nombre)}`, `<form data-form="usr-editar" class="space-y-3">
    <input type="hidden" name="id" value="${u.id}">
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
      ${campo('nombre', 'Nombre completo', { req: true, val: v.nombre !== undefined ? v.nombre : u.nombre })}
      <div><label class="block text-xs font-bold text-slate-700 mb-1">Correo de acceso</label><input readonly value="${escapeHtml(u.correo)}" class="${INPUT} bg-slate-100"><div class="flex flex-wrap gap-2 mt-1.5">${puedeCambiarCorreo(u) ? `<button type="button" data-act="usr-cambiar-correo" data-id="${u.id}" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-bold">✉️ Cambiar correo de acceso</button>` : ''}<button type="button" data-act="usr-reset-clave" data-id="${u.id}" class="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-[11px] font-bold">🔑 Enviar restablecimiento de contraseña</button></div></div>
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      ${esSuper()
        ? `<div><label class="block text-xs font-bold text-slate-700 mb-1">Rol *</label><select name="rol" data-act-change="usr-ed-rol" class="${INPUT}">${rolesOpts.map(([val, lbl]) => `<option value="${val}" ${val === rolActual ? 'selected' : ''}>${lbl}</option>`).join('')}</select></div>`
        : `<input type="hidden" name="rol" value="${u.rol}"><div><label class="block text-xs font-bold text-slate-700 mb-1">Rol</label><input readonly value="${u.rol === 'AGENTE' ? 'INTERMEDIARIO' : u.rol}" class="${INPUT} bg-slate-100"></div>`}
      ${campo('licencia_sugese', 'Licencia SUGESE', { val: v.licencia_sugese !== undefined ? v.licencia_sugese : (u.licencia_sugese || '') })}
      ${campo('pct_admin_cartera', '% Admin. Cartera', { tipo: 'number', val: v.pct_admin_cartera !== undefined ? v.pct_admin_cartera : (u.pct_admin_cartera ?? 20), extra: 'step="0.01" min="0" max="100"' })}
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      ${campo('cedula', 'Cédula', { val: v.cedula !== undefined ? v.cedula : (u.cedula || '') })}
      ${campo('telefono', 'Teléfono (8 dígitos)', { val: v.telefono !== undefined ? v.telefono : (u.telefono || '') })}
      ${campo('fecha_nacimiento', 'Fecha nacimiento', { tipo: 'date', val: v.fecha_nacimiento !== undefined ? v.fecha_nacimiento : (u.fecha_nacimiento || '') })}
    </div>
    ${rolActual === 'ASISTENTE'
      ? selectCampo('agente_id', 'Intermediario asignado', agentesSoc.map(a => [a.id, a.nombre]), v.agente_id !== undefined ? v.agente_id : (u.agente_id || ''), agentesSoc.length > 0)
      : `<input type="hidden" name="agente_id" value="">`}
    <div class="flex flex-wrap gap-4 pt-1">
      <label class="inline-flex items-center gap-2 text-xs font-bold text-cyan-900 cursor-pointer"><input type="checkbox" name="es_agente" ${(v.es_agente !== undefined ? v.es_agente : u.es_agente) ? 'checked' : ''}> Doble función (cartera propia)</label>
      ${u.sin_acceso ? '<p class="text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">Sin acceso a la app. Completa aquí los datos y después usa «🔑 Habilitar acceso» en la lista de Usuarios.</p>' : `<label class="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 cursor-pointer"><input type="checkbox" name="activo" ${(v.activo !== undefined ? v.activo : u.activo) ? 'checked' : ''}> Usuario activo</label>`}
    </div>
    ${modalBtns('Guardar cambios')}
  </form>`, 'max-w-2xl');
}
ACC['usr-editar'] = el => modalEditarUsuario(S.cat.perfiles.find(p => p.id === el.dataset.id));
ACC['usr-cambiar-correo'] = el => {
  const u = S.cat.perfiles.find(p => p.id === el.dataset.id); if (!u || !puedeCambiarCorreo(u)) throw new Error('No tienes permiso para cambiar este correo.');
  abrirModal(`Cambiar correo de acceso — ${mayus(u.nombre)}`, `<form data-form="usr-correo" class="space-y-3"><input type="hidden" name="id" value="${u.id}">
    <p class="text-xs text-slate-600">Correo actual: <strong>${escapeHtml(u.correo)}</strong>. El usuario iniciará sesión con el nuevo correo; después envíale el restablecimiento de contraseña.</p>
    ${campo('correo', 'Nuevo correo', { tipo: 'email', req: true })}${modalBtns('Cambiar correo')}</form>`, 'max-w-md');
};
FORMS['usr-correo'] = fd => conTarea('usr-correo', async () => {
  const id = fd.get('id'), nuevo = String(fd.get('correo') || '').trim().toLowerCase();
  const { error } = await sb.rpc('admin_cambiar_correo_usuario', { p_usuario: id, p_correo: nuevo });
  if (error) throw new Error(errMsg(error));
  const u = S.cat.perfiles.find(p => p.id === id); if (u) u.correo = nuevo;
  cerrarModal(); toast('Correo de acceso actualizado. Envía el restablecimiento de contraseña al nuevo correo.');
});
ACC['usr-reset-clave'] = el => conTarea('usr-reset', async () => {
  const u = S.cat.perfiles.find(p => p.id === el.dataset.id); if (!u) return;
  const { error } = await sb.auth.resetPasswordForEmail(u.correo, { redirectTo: urlRetornoRecuperacion() });
  if (error) throw new Error(errMsg(error));
  toast(`Se envió el correo de restablecimiento a ${u.correo}.`, 'info');
});
CAMBIOS['usr-ed-rol'] = el => {
  const fd = Object.fromEntries(new FormData(el.form));
  const u = S.cat.perfiles.find(p => p.id === fd.id);
  modalEditarUsuario(u, { ...fd, es_agente: el.form.es_agente && el.form.es_agente.checked, activo: el.form.activo && el.form.activo.checked, modo_prueba: el.form.modo_prueba && el.form.modo_prueba.checked });
};
FORMS['usr-editar'] = fd => conTarea('usr-ed', async () => {
  const id = fd.get('id');
  const u = S.cat.perfiles.find(p => p.id === id);
  if (!u) throw new Error('Usuario no encontrado.');
  const telRaw = String(fd.get('telefono') || '').trim();
  const telClean = sanitizePhone8(telRaw);
  if (telRaw && !telClean) throw new Error('El teléfono debe tener 8 dígitos válidos de Costa Rica.');
  const rolNuevo = fd.get('rol') || u.rol;
  const esAg = rolNuevo === 'AGENTE' || fd.get('es_agente') === 'on';
  const campos = {
    nombre: String(fd.get('nombre') || '').trim(),
    rol: rolNuevo,
    es_agente: esAg,
    licencia_sugese: String(fd.get('licencia_sugese') || '').trim() || null,
    pct_admin_cartera: fd.get('pct_admin_cartera') === '' ? 0 : roundMoney(fd.get('pct_admin_cartera')),
    cedula: sanitizeCedula(fd.get('cedula')) || null,
    telefono: telClean || null,
    fecha_nacimiento: fd.get('fecha_nacimiento') || null,
    agente_id: rolNuevo === 'ASISTENTE' ? (fd.get('agente_id') || null) : null,
    activo: u.sin_acceso ? false : fd.get('activo') === 'on'
  };
  if (esSuper()) campos.modo_prueba = false; // v4.3: el modo de prueba es solo por sesión
  if (!campos.nombre) throw new Error('El nombre es obligatorio.');
  if (rolNuevo === 'ASISTENTE' && !campos.agente_id) throw new Error('El asistente debe tener un intermediario asignado.');
  await actualizarPerfil(id, campos);
  cerrarModal();
  toast('Usuario actualizado correctamente.');
});

function modalCrearUsuario(pref = {}) {
  const rolSel = pref.rol || 'AGENTE';
  const rolesOpts = esSuper()
    ? [['ADMIN', 'ADMIN (Administrador Sociedad)'], ['AGENTE', 'INTERMEDIARIO (CS- / AS-)'], ['ASISTENTE', 'ASISTENTE']]
    : [['AGENTE', 'INTERMEDIARIO (CS- / AS-)'], ['ASISTENTE', 'ASISTENTE']];
  const socSel = pref.sociedad_id || S.sociedadId;
  const socObj = (S.cat.sociedades || []).find(z => z.id === socSel) || {};
  const padronSoc = intermediariosPadronSociedad(socSel);
  const padronOpts = [['', '— Seleccionar del Padrón SUGESE vinculado —']].concat(padronSoc.map(x => [x.id, `${x.licencia} — ${mayus(x.nombre)} (${x.cedula || 'Sin cédula'})`]));
  abrirModal('Crear Nuevo Usuario', `<form data-form="usr-crear" class="space-y-3">
    ${esSuper() ? selectCampo('sociedad_id', 'Sociedad', S.cat.sociedades.filter(s => s.activa).map(s => [s.id, mayus(s.nombre)]), socSel, true, 'data-act-change="usr-rol-chg"') : `<input type="hidden" name="sociedad_id" value="${S.sociedadId}">`}
    <div class="grid grid-cols-2 gap-3">
      <div><label class="block text-xs font-bold text-slate-700 mb-1">Rol *</label><select name="rol" data-act-change="usr-rol-chg" class="${INPUT}">${rolesOpts.map(([v, l]) => `<option value="${v}" ${v === rolSel ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${campo('pct_admin_cartera', '% Admin. Cartera', { tipo: 'number', val: pref.pct_admin_cartera ?? 20, extra: 'step="0.01"' })}
    </div>
    ${rolSel === 'AGENTE' || (rolSel === 'ADMIN') ? `<div><label class="block text-xs font-bold text-slate-700 mb-1">${socObj.tipo === 'AD' ? 'Agentes independientes del padrón SUGESE (activos, sin agencia, sin usuario)' : 'Intermediarios activos de esta sociedad en el padrón SUGESE (sin usuario)'} — ${padronSoc.length}</label>${padronSoc.length ? `<select name="padron_id" data-act-change="usr-padron-pick" class="${INPUT}">${padronOpts.map(([v, l]) => `<option value="${v}" ${String(v) === String(pref.padron_id || '') ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select>` : `<p class="text-[11px] text-amber-800">No hay intermediarios activos de esta sociedad sin usuario. Revise el padrón (Parámetros → Padrón Intermediarios).</p>`}</div>` : ''}
    <div class="grid grid-cols-2 gap-3">${campo('nombre', 'Nombre completo', { req: true, val: pref.nombre || '' })}${campo('licencia', 'Licencia SUGESE (CS- / AS-)', { val: pref.licencia || '' })}</div>
    <div class="grid grid-cols-2 gap-3">${campo('correo', 'Correo electrónico', { tipo: 'email', req: true, val: pref.correo || '' })}${campo('clave', 'Contraseña (mín. 8 car.)', { tipo: 'password', req: true, val: pref.clave || '' })}</div>
    <div class="grid grid-cols-2 gap-3">${campo('cedula', 'Cédula', { val: pref.cedula || '' })}${campo('telefono', 'Teléfono', { val: pref.telefono || '' })}</div>
    ${rolSel === 'ASISTENTE' ? selectCampo('agente_id', 'Intermediario asignado en esta sociedad', getOwners().map(o => [o.id, mayus(o.nombre)]), pref.agente_id || '') : `<input type="hidden" name="agente_id" value="">`}
    ${rolSel === 'ADMIN' ? `<label class="flex items-center gap-2 text-xs font-bold text-cyan-900"><input type="checkbox" name="es_agente" ${pref.es_agente ? 'checked' : ''}> Doble función: también opera cartera propia como Intermediario</label>` : ''}
    <label class="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" name="inactivo" ${pref.inactivo && pref.inactivo !== 'off' ? 'checked' : ''}> Crear inactivo (no puede ingresar hasta activarlo en Usuarios)</label>
    ${modalBtns('Crear usuario')}</form>`, 'max-w-xl');
}
ACC['usr-nuevo'] = () => modalCrearUsuario({});
CAMBIOS['usr-rol-chg'] = el => modalCrearUsuario(Object.fromEntries(new FormData(el.form)));
CAMBIOS['usr-padron-pick'] = el => {
  const fd = Object.fromEntries(new FormData(el.form));
  const it = (S.cat.intermediarios || []).find(x => String(x.id) === String(el.value)); // v4.3: id numérico
  if (it) { fd.nombre = it.nombre; fd.cedula = it.cedula || ''; fd.licencia = it.licencia || ''; }
  modalCrearUsuario(fd);
};
FORMS['usr-crear'] = fd => conTarea('usr', async () => {
  await crearUsuario({
    sociedad_id: fd.get('sociedad_id'), rol: fd.get('rol'), nombre: fd.get('nombre'), correo: fd.get('correo'),
    clave: fd.get('clave'), cedula: fd.get('cedula'), telefono: fd.get('telefono'), licencia: fd.get('licencia'),
    agente_id: fd.get('agente_id'), pct_admin_cartera: fd.get('pct_admin_cartera'), es_agente: fd.get('es_agente') === 'on', activo: fd.get('inactivo') !== 'on'
  });
  cerrarModal(); toast(fd.get('inactivo') === 'on' ? 'Usuario creado inactivo: actívelo en Parámetros → Usuarios cuando corresponda.' : 'Usuario creado correctamente.');
});

function superCuentas() {
  const asegs = S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));
  const sel = asegs.find(a => a.id === F('mpAseg')) || asegs[0];
  if (!sel) return '<div class="bg-white rounded-2xl border p-6 text-sm text-slate-500">Carga primero los catálogos SUGESE.</div>';
  const m = mediosDe(sel), av = asegVisual(sel);
  const lista = (mon, arr, col) => `<div class="bg-white rounded-xl border border-${col}-200 p-3 space-y-2"><div class="flex items-center justify-between"><span class="font-extrabold text-${col}-900">Cuentas en ${mon === 'CRC' ? 'colones (CRC)' : 'dólares (USD)'}</span>${esSuper() ? `<button data-act="cta-nueva" data-m="${mon}" class="px-2.5 py-1 rounded-lg bg-${col}-700 text-white text-[11px] font-bold">+ Agregar</button>` : ''}</div><div class="divide-y divide-slate-100">${arr.length ? arr.map((c, i) => `<div class="py-2 flex items-center justify-between gap-2"><div><div class="font-bold text-slate-900">${escapeHtml(c.entidad)}</div><div class="font-mono text-[11px] text-slate-600">Cta: ${escapeHtml(c.cuenta)}${c.cuentaCliente ? ' | CC: ' + escapeHtml(c.cuentaCliente) : ''} | IBAN: ${escapeHtml(c.iban)}</div></div>${esSuper() ? `<button data-act="cta-borrar" data-m="${mon}" data-i="${i}" class="px-2 py-1 rounded bg-rose-100 text-rose-800 font-bold text-[11px]">Quitar</button>` : ''}</div>`).join('') : '<div class="py-3 text-slate-400">Sin cuentas registradas.</div>'}</div></div>`;
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h2 class="text-sm font-extrabold text-slate-900">🏦 Aseguradoras, Identidad Visual y Medios de Pago</h2><p class="text-xs text-slate-500">Nombre corto complementario, logo opcional, colores de cartera y cuentas bancarias.</p></div>
      <div class="flex flex-wrap gap-2"><select data-in="mpAseg" class="${SEL}">${asegs.map(a => `<option value="${a.id}" ${a.id === sel.id ? 'selected' : ''}>${escapeHtml(asegVisual(a).corto)} — ${mayusHtml(a.nombre)}</option>`).join('')}</select>${esSuper() ? `<button data-act="mp-sync-base" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">☁️ Guardar cuentas base</button><button data-act="aseg-nueva" class="px-3.5 py-2 rounded-xl bg-cyan-800 text-white text-xs font-extrabold">+ Agregar aseguradora</button>` : ''}</div>
    </div>
    <div class="p-4 rounded-2xl border border-slate-200 space-y-3 text-xs" style="${av.rowStyle}">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>${asegLogoBadge(sel, true)}</div>
        ${esSuper() ? `<button data-act="save-aseg-visual" data-id="${sel.id}" class="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white font-extrabold">💾 Guardar Identidad Visual</button>` : ''}
      </div>
      ${esSuper() ? `<div class="grid sm:grid-cols-4 gap-2.5">
        <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Nombre Corto</label><input id="av-corto-${sel.id}" value="${escapeHtml(av.corto)}" class="${INPUT} font-bold"></div>
        <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">URL Logo (Opcional)</label><input id="av-logo-${sel.id}" value="${escapeHtml(av.logoUrl)}" placeholder="https://..." class="${INPUT}"></div>
        <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Color Primario</label><input type="color" id="av-p-${sel.id}" value="${escapeHtml(av.primario)}" class="w-full h-9 rounded-xl border border-slate-300 cursor-pointer"></div>
        <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Color Secundario</label><input type="color" id="av-s-${sel.id}" value="${escapeHtml(av.secundario)}" class="w-full h-9 rounded-xl border border-slate-300 cursor-pointer"></div>
      </div>` : ''}
    </div>
    <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-4 text-xs"><div class="grid sm:grid-cols-2 gap-3"><div><label class="block font-bold text-slate-700 mb-1">SINPE Móvil</label><input ${esSuper() ? 'data-act-change="mp-meta" data-c="sinpe"' : 'readonly'} value="${escapeHtml(m.sinpe)}" class="${INPUT}"></div><div><label class="block font-bold text-slate-700 mb-1">Nota de referencia</label><input ${esSuper() ? 'data-act-change="mp-meta" data-c="nota"' : 'readonly'} value="${escapeHtml(m.nota)}" class="${INPUT}"></div></div><div class="grid lg:grid-cols-2 gap-4">${lista('CRC', m.cuentasCRC, 'emerald')}${lista('USD', m.cuentasUSD, 'teal')}</div></div>
  </div>`;
}
const mpSel = () => S.cat.aseguradoras.find(a => a.id === F('mpAseg')) || S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre))[0];
ACC['save-aseg-visual'] = async el => {
  const id = el.dataset.id;
  const upd = {
    nombre_corto: ((document.getElementById(`av-corto-${id}`) || {}).value || '').trim(),
    logo_url: ((document.getElementById(`av-logo-${id}`) || {}).value || '').trim() || null,
    color_primario: (document.getElementById(`av-p-${id}`) || {}).value || '#059669',
    color_secundario: (document.getElementById(`av-s-${id}`) || {}).value || '#0284c7'
  };
  await q(sb.from('aseguradoras').update(upd).eq('id', id));
  const item = S.cat.aseguradoras.find(x => x.id === id); if (item) Object.assign(item, upd);
  render(); toast('Identidad visual guardada.');
};
CAMBIOS['mp-meta'] = async el => { const a = mpSel(), m = mediosDe(a); m[el.dataset.c] = el.value; await guardarMediosPago(a.id, m); toast('Medio de pago actualizado.', 'info'); };
ACC['cta-borrar'] = async el => { const a = mpSel(), m = mediosDe(a); (el.dataset.m === 'CRC' ? m.cuentasCRC : m.cuentasUSD).splice(Number(el.dataset.i), 1); await guardarMediosPago(a.id, m); render(); toast('Cuenta eliminada.', 'info'); };
ACC['cta-nueva'] = el => abrirModal(`Agregar cuenta (${el.dataset.m})`, `<form data-form="cta-nueva" class="space-y-3"><input type="hidden" name="m" value="${el.dataset.m}">${campo('entidad', 'Banco / Entidad', { req: true })}${campo('cuenta', 'Número de cuenta', { req: true })}${campo('cuentaCliente', 'Cuenta Cliente (opcional)')}${campo('iban', 'IBAN (CR...)', { req: true })}${modalBtns('Agregar cuenta')}</form>`, 'max-w-md');
FORMS['cta-nueva'] = async fd => { const a = mpSel(), m = mediosDe(a); (fd.get('m') === 'CRC' ? m.cuentasCRC : m.cuentasUSD).push({ entidad: fd.get('entidad'), cuenta: fd.get('cuenta'), cuentaCliente: fd.get('cuentaCliente'), iban: fd.get('iban') }); await guardarMediosPago(a.id, m); cerrarModal(); render(); toast('Cuenta agregada.'); };
ACC['aseg-nueva'] = () => abrirModal('Nueva Aseguradora', `<form data-form="aseg-nueva" class="space-y-3">${campo('nombre', 'Nombre Legal de la Aseguradora', { req: true })}${campo('nombre_corto', 'Nombre Corto (ej. INS, ASSA)')}${campo('cedula', 'Cédula Jurídica')}${campo('sinpe', 'SINPE Móvil')}${modalBtns('Crear aseguradora')}</form>`, 'max-w-md');
FORMS['aseg-nueva'] = async fd => { await crearAseguradora(Object.fromEntries(fd)); cerrarModal(); render(); toast('Aseguradora creada.'); };
ACC['mp-sync-base'] = () => conTarea('mp-sync', async () => { let n = 0; for (const a of S.cat.aseguradoras) { if (MEDIOS_PAGO_DEFECTO.find(d => d.nombre.test(a.nombre || ''))) { await guardarMediosPago(a.id, mediosDe(a)); n++; } } toast(`${n} aseguradora(s) sincronizadas.`); });

function paramWhatsapp() {
  const ch = getWaChannel(), delaySec = (getWaDelayMs() / 1000).toFixed(1);
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4 text-xs">
    <h2 class="text-sm font-extrabold text-slate-900">📲 Configuración de WhatsApp Desktop y Asistentes Auto-Enter</h2>
    <div class="grid md:grid-cols-2 gap-4">
      <div><label class="block font-bold text-slate-700 mb-1">Canal de Apertura</label><select data-act-change="wa-cfg-channel" class="${INPUT}"><option value="APP" ${ch === 'APP' ? 'selected' : ''}>Aplicación Instalada Directa (whatsapp://send)</option><option value="WEB" ${ch === 'WEB' ? 'selected' : ''}>WhatsApp Web (web.whatsapp.com)</option></select></div>
      <div><label class="block font-bold text-slate-700 mb-1">Pausa entre mensajes en bloque</label><select data-act-change="wa-cfg-delay" class="${INPUT}"><option value="4000" ${delaySec === '4.0' ? 'selected' : ''}>4.0 segundos</option><option value="5500" ${delaySec === '5.5' ? 'selected' : ''}>5.5 segundos (Recomendado)</option><option value="7500" ${delaySec === '7.5' ? 'selected' : ''}>7.5 segundos</option><option value="10000" ${delaySec === '10.0' ? 'selected' : ''}>10.0 segundos</option></select></div>
    </div>
    <div class="flex flex-wrap gap-3">
      <button data-act="wa-dl-win" class="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-extrabold">🪟 Asistente Windows (.bat)</button>
      <button data-act="wa-dl-mac" class="px-4 py-2.5 rounded-xl bg-slate-800 text-white font-extrabold">🍎 Asistente Apple macOS (.command)</button>
    </div>
  </div>`;
}
CAMBIOS['wa-cfg-channel'] = el => { setWaChannel(el.value); render(); };
CAMBIOS['wa-cfg-delay'] = el => { setWaDelayMs(Number(el.value)); render(); };

function paramBccr() {
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4 text-xs">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h2 class="text-sm font-extrabold text-slate-900">💱 Histórico Diario Tipo de Cambio BCCR</h2><p class="text-xs text-slate-500">Máximo 1 registro diario salvo variación de Compra o Venta.</p></div>
      <div class="flex items-center gap-2"><input type="time" data-act-change="bccr-hour" value="${escapeHtml(getBccrHour())}" class="${SEL}"><button data-act="sync-tc" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">🔄 Consultar BCCR</button></div>
    </div>
    <div class="overflow-x-auto max-h-80"><table class="w-full text-left text-xs">${th('Fecha', 'Hora', '>Compra', '>TC Venta', 'Fuente')}<tbody class="divide-y">
      ${S.tc.slice(0, 60).map(t => `<tr><td class="px-4 py-2 font-mono font-bold">${fmtFecha(t.fecha)}</td><td class="px-4 py-2 font-mono">${escapeHtml(t.hora)}</td><td class="px-4 py-2 text-right tabular-nums">₡${Number(t.compra).toFixed(2)}</td><td class="px-4 py-2 text-right tabular-nums font-bold text-cyan-900">₡${Number(t.venta).toFixed(2)}</td><td class="px-4 py-2">${escapeHtml(t.fuente)}</td></tr>`).join('')}
    </tbody></table></div>
  </div>`;
}
CAMBIOS['bccr-hour'] = el => { setBccrHour(el.value); toast('Hora BCCR guardada.', 'info'); };

function paramSociedades() {
  const q = normalizeTextKey(F('socQ'));
  const lista = S.cat.sociedades.filter(s => !q || normalizeTextKey(s.nombre + ' ' + s.codigo_sugese).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const pg = paginar('soc', lista, 50);
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><h2 class="text-sm font-extrabold">🏛️ Sociedades SUGESE (SC- y SA-)</h2>${buscador('socQ', 'Filtrar sociedad o código...')}</div>
    <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">${th('Código SUGESE', 'Tipo', 'Nombre', 'Cédula Jurídica', 'Activa')}<tbody class="divide-y">
      ${pg.filas.map(s => `<tr><td class="px-4 py-2 font-mono font-bold">${escapeHtml(s.codigo_sugese)}</td><td class="px-4 py-2">${s.tipo}</td><td class="px-4 py-2 font-bold">${mayusHtml(s.nombre)}</td><td class="px-4 py-2 font-mono">${escapeHtml(s.cedula_juridica || '—')}</td><td class="px-4 py-2"><input type="checkbox" data-act="soc-activa" data-id="${s.id}" ${s.activa ? 'checked' : ''}></td></tr>`).join('')}
    </tbody></table></div>${pg.nav}
  </div>`;
}
ACC['soc-activa'] = async el => {
  if (!esSuper()) { render(); throw new Error('Solo el Superadministrador activa o inactiva sociedades.'); }
  if (!el.checked) {
    const nUsr = S.cat.perfiles.filter(p => p.sociedad_id === el.dataset.id).length;
    if (!window.confirm(`Al inactivar esta sociedad, sus ${nUsr} usuario(s) pierden el acceso (solo el Superadministrador conserva el suyo). Los datos NO se borran y al reactivarla todo vuelve. ¿Inactivar?`)) { render(); return; }
  }
  await activarSociedad(el.dataset.id, el.checked);
  const s = S.cat.sociedades.find(x => x.id === el.dataset.id);
  if (el.checked && s && !S.cat.perfiles.some(p => p.sociedad_id === s.id && p.rol === 'ADMIN')) {
    modalCrearUsuario({ sociedad_id: s.id, rol: 'ADMIN' });
  }
  render(); toast(el.checked ? 'Sociedad activada.' : 'Sociedad inactivada.', 'info');
};

// v4.2: el padrón se ve según el rol. SUPERADMIN: todo el padrón, activa/desactiva y traslada.
// ADMIN: intermediarios de su sociedad y vincula activos libres del tipo que le corresponde.
const sociedadDeInter = x => x.tipo === 'CS' ? (x.sociedad_nombre || '') : (x.agencia_vinculada || '');
// v4.3: SUGESE corta el nombre de la entidad a 35 caracteres; se acepta el nombre completo o su inicio cortado.
const interDeSociedad = (x, soc) => {
  if (!soc) return false;
  const v = normalizeTextKey(sociedadDeInter(x)), n = normalizeTextKey(soc.nombre);
  if (!v) return false;
  return v === n || (String(sociedadDeInter(x)).trim().length >= 34 && n.startsWith(v));
};
function paramPadron() {
  const q = normalizeTextKey(F('padQ')), tipoF = F('padTipo', 'TODOS'), soc = S.sociedad;
  const alcance = esSuper() ? F('padAlc', 'SOCIEDAD') : F('padAlc', 'SOCIEDAD') === 'VINCULAR' ? 'VINCULAR' : 'SOCIEDAD';
  const tipoSoc = soc ? (soc.tipo === 'SA' ? 'AS' : 'CS') : null;
  let lista = (S.cat.intermediarios || []).filter(x => {
    if (alcance === 'SOCIEDAD' && !interDeSociedad(x, soc)) return false;
    if (alcance.startsWith('SOC:') && !interDeSociedad(x, (S.cat.sociedades || []).find(z => z.id === alcance.slice(4)))) return false;
    if (alcance === 'INDEPENDIENTES' && !(x.tipo === 'AS' && !String(x.agencia_vinculada || '').trim())) return false;
    if (alcance === 'VINCULAR' && !(x.activo && x.tipo === tipoSoc && !String(sociedadDeInter(x)).trim())) return false;
    if (tipoF !== 'TODOS' && x.tipo !== tipoF) return false;
    return !q || normalizeTextKey(x.nombre + ' ' + x.licencia + ' ' + (x.cedula || '') + ' ' + sociedadDeInter(x)).includes(q);
  });
  lista = aplicarOrden('pad', lista, { lic: x => x.licencia, tipo: x => x.tipo, nombre: x => x.nombre, ced: x => x.cedula || '', soc: x => sociedadDeInter(x), aseg: x => asegNombre(x.aseguradora_id), act: x => x.activo ? 1 : 0 });
  if (!ui.sort.pad) lista.sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  const pg = paginar('pad', lista, 50);
  const accion = x => {
    if (!esSuper()) return '';
    const bEd = `<button data-act="pad-ed" data-id="${x.id}" class="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 font-bold text-[11px]">✏️ Editar</button>`;
    const bVin = alcance === 'VINCULAR' ? ` <button data-act="pad-vincular" data-id="${x.id}" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold text-[11px]">🔗 Vincular a ${escapeHtml(soc ? soc.nombre : 'la sociedad activa')}</button>` : '';
    return bEd + bVin;
  };
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><div><h2 class="text-sm font-extrabold">🧑‍💼 Padrón de Intermediarios (CS- y AS-) — ${lista.length}</h2><p class="text-xs text-slate-500">${esSuper() ? 'Solo el Superadministrador activa, desactiva y traslada intermediarios entre sociedades.' : 'Ves los intermediarios de tu sociedad. Para agregar uno, busca entre los activos que aún no tienen sociedad.'}</p></div>
      <div class="flex flex-wrap gap-2">${buscador('padQ', 'Filtrar licencia, nombre o sociedad...')}
        <select data-in="padAlc" class="${SEL}"><option value="SOCIEDAD" ${alcance === 'SOCIEDAD' ? 'selected' : ''}>De ${escapeHtml(soc ? soc.nombre : 'la sociedad activa')}</option><option value="VINCULAR" ${alcance === 'VINCULAR' ? 'selected' : ''}>Activos sin sociedad (para vincular)</option>${esSuper() ? `<option value="TODOS" ${alcance === 'TODOS' ? 'selected' : ''}>Todo el padrón</option><option value="INDEPENDIENTES" ${alcance === 'INDEPENDIENTES' ? 'selected' : ''}>Agentes independientes (sin agencia)</option><optgroup label="Otra correduría o agencia">${(S.cat.sociedades || []).filter(z => z.tipo === 'SC' || z.tipo === 'SA').slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(z => `<option value="SOC:${z.id}" ${alcance === 'SOC:' + z.id ? 'selected' : ''}>${escapeHtml(z.codigo_sugese || '')} · ${mayusHtml(z.nombre)}</option>`).join('')}</optgroup>` : ''}</select>
        <select data-in="padTipo" class="${SEL}"><option value="TODOS">Todos</option><option value="CS" ${tipoF === 'CS' ? 'selected' : ''}>Corredores (CS-)</option><option value="AS" ${tipoF === 'AS' ? 'selected' : ''}>Agentes (AS-)</option></select></div></div>
    <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">${thSort('pad', [{ k: 'act', l: 'Activo' }, { k: 'lic', l: 'Licencia' }, { k: 'tipo', l: 'Tipo' }, { k: 'nombre', l: 'Nombre' }, { k: 'ced', l: 'Cédula' }, { k: 'soc', l: 'Sociedad / Agencia' }, { k: 'aseg', l: 'Aseguradora' }, '>Acción'])}<tbody class="divide-y">
      ${pg.filas.length ? pg.filas.map(x => `<tr class="${x.activo ? '' : 'opacity-60'}"><td class="px-4 py-2">${esSuper() ? `<input type="checkbox" data-act="pad-activo" data-id="${x.id}" ${x.activo ? 'checked' : ''}>` : (x.activo ? 'Sí' : 'No')}</td><td class="px-4 py-2 font-mono font-bold">${escapeHtml(x.licencia)}</td><td class="px-4 py-2">${escapeHtml(x.tipo)}</td><td class="px-4 py-2 font-bold">${mayusHtml(x.nombre)}</td><td class="px-4 py-2 font-mono">${escapeHtml(x.cedula || '—')}</td><td class="px-4 py-2">${escapeHtml(sociedadDeInter(x) || '—')}</td><td class="px-4 py-2">${escapeHtml(asegNombre(x.aseguradora_id))}</td><td class="px-4 py-2 text-right">${accion(x)}</td></tr>`).join('') : '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Sin intermediarios en este filtro.</td></tr>'}
    </tbody></table></div>${pg.nav}
  </div>`;
}
ACC['pad-activo'] = el => q(sb.from('sugese_intermediarios').update({ activo: el.checked }).eq('id', el.dataset.id)).then(async () => {
  const it = S.cat.intermediarios.find(i => String(i.id) === el.dataset.id); if (it) it.activo = el.checked;
  toast(el.checked ? 'Intermediario activado.' : 'Intermediario desactivado.', 'info'); render();
  // v5: al activar un intermediario ligado a una sociedad sin usuario, se crea su usuario SIN ACCESO (inactivo, sin correo ni teléfono):
  // sirve para asignarle carteras; la cuenta se crea en el servidor (función «intermediarios-padron»).
  if (el.checked && it) {
    const soc = S.cat.sociedades.find(z => z.activa && interDeSociedad(it, z));
    const tieneUsuario = S.cat.perfiles.some(pf => (it.licencia && String(pf.licencia_sugese || '') === String(it.licencia)) || (it.cedula && sanitizeCedula(pf.cedula || '') === sanitizeCedula(it.cedula)));
    if (soc && !tieneUsuario) await crearIntermediarioSinAcceso(it.id, soc.id);
  }
});
async function llamarIntermediarios(cuerpo) {
  const { data, error } = await sb.functions.invoke('intermediarios-padron', { body: cuerpo });
  let msg = data && data.error;
  if (error && !msg) { try { const j = await error.context.json(); msg = j && j.error; } catch (_) {} msg = msg || errMsg(error); }
  if (msg) throw new Error(msg);
  return data;
}
async function crearIntermediarioSinAcceso(sugeseId, socId) {
  const r = await llamarIntermediarios({ accion: 'activar', sugese_id: sugeseId, sociedad_id: socId });
  S.cat.perfiles = (await fetchAll('perfiles_operativos')); rebuildIndexes(); render();
  toast(`${mayus(r.nombre)} quedó como intermediario SIN ACCESO: ya puedes asignarle carteras.`);
}
function faltantesPadron() {
  const soc = S.sociedad; if (!soc || !soc.activa) return [];
  return intermediariosPadronSociedad(soc.id);
}
ACC['usr-crear-faltantes'] = () => conTarea('pad-sin', async () => {
  const lista = faltantesPadron(); if (!lista.length) return;
  let ok = 0; const fallos = [];
  for (const x of lista) {
    try { await llamarIntermediarios({ accion: 'activar', sugese_id: x.id, sociedad_id: S.sociedadId }); ok++; }
    catch (e) { fallos.push(`${x.licencia}: ${e.message}`); }
  }
  S.cat.perfiles = (await fetchAll('perfiles_operativos')); rebuildIndexes(); render();
  toast(`${ok} intermediario(s) creados sin acceso.` + (fallos.length ? ` Fallaron ${fallos.length}: ${fallos.slice(0, 2).join(' | ')}` : ''), fallos.length ? 'error' : undefined);
});
ACC['usr-habilitar'] = el => {
  const u = S.cat.perfiles.find(p => p.id === el.dataset.id); if (!u) return;
  abrirModal(`Habilitar acceso — ${mayus(u.nombre)}`, `<form data-form="usr-habilitar" class="space-y-3"><input type="hidden" name="id" value="${u.id}">
    <p class="text-xs text-slate-600">Conserva su cartera y su historial. Se le asigna un correo real y una contraseña inicial; después puede cambiarla con «¿Olvidaste tu contraseña?».</p>
    ${campo('correo', 'Correo de acceso', { tipo: 'email', req: true })}${campo('clave', 'Contraseña inicial (mín. 8 car.)', { tipo: 'password', req: true })}${modalBtns('Habilitar acceso')}</form>`, 'max-w-md');
};
FORMS['usr-habilitar'] = fd => conTarea('usr-hab', async () => {
  await llamarIntermediarios({ accion: 'habilitar', perfil_id: fd.get('id'), correo: String(fd.get('correo') || '').trim(), clave: String(fd.get('clave') || '') });
  S.cat.perfiles = (await fetchAll('perfiles_operativos')); rebuildIndexes(); cerrarModal(); toast('Acceso habilitado: ya puede iniciar sesión.'); render();
});
ACC['pad-vincular'] = el => conTarea('pad-vinc', async () => {
  if (!esSuper() || !S.sociedadId) throw new Error('Solo el Superadministrador vincula intermediarios, con una sociedad activa.');
  const it0 = S.cat.intermediarios.find(i => String(i.id) === el.dataset.id);
  if (!it0 || !window.confirm(`¿Vincular a ${mayus(it0.nombre)} (${it0.licencia}) con ${S.sociedad.nombre}?`)) return;
  const { error } = await sb.rpc('vincular_intermediario', { p_id: Number(el.dataset.id), p_sociedad_id: S.sociedadId });
  if (error) throw new Error(errMsg(error));
  const it = S.cat.intermediarios.find(i => String(i.id) === el.dataset.id);
  if (it) { if (it.tipo === 'CS') it.sociedad_nombre = S.sociedad.nombre; else it.agencia_vinculada = S.sociedad.nombre; }
  toast('Intermediario vinculado a la sociedad activa.');
});
ACC['pad-ed'] = el => {
  // v4.2: el id del padrón es numérico; antes se comparaba con texto y "Vincular" no abría.
  const x = (S.cat.intermediarios || []).find(i => String(i.id) === el.dataset.id); if (!x) return;
  const asegsOpts = [['', '— Sin aseguradora —']].concat(S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(a => [a.id, a.nombre]));
  abrirModal('Editar Intermediario del Padrón SUGESE', `<form data-form="pad-ed" class="space-y-3"><input type="hidden" name="id" value="${x.id}">
    <div class="grid grid-cols-2 gap-3">${campo('licencia', 'Licencia SUGESE', { req: true, val: x.licencia })}${selectCampo('tipo', 'Tipo', [['CS', 'CS (Corredor)'], ['AS', 'AS (Agente)']], x.tipo)}</div>
    ${campo('nombre', 'Nombre completo', { req: true, val: x.nombre })}
    <div class="grid grid-cols-2 gap-3">${campo('cedula', 'Cédula', { val: x.cedula || '' })}${selectCampo('aseguradora_id', 'Aseguradora', asegsOpts, x.aseguradora_id || '', false)}</div>
    <p class="text-[11px] text-slate-500">La sociedad o agencia del intermediario cambia solo con Parámetros → Migración de Agente y Cartera, al confirmarse el oficio de la aseguradora.</p>
    ${modalBtns('Guardar cambios')}</form>`, 'max-w-lg');
};
FORMS['pad-ed'] = async fd => {
  const id = fd.get('id'), upd = { licencia: fd.get('licencia'), tipo: fd.get('tipo'), nombre: fd.get('nombre'), cedula: sanitizeCedula(fd.get('cedula')), aseguradora_id: fd.get('aseguradora_id') || null };
  await q(sb.from('sugese_intermediarios').update(upd).eq('id', id));
  const it = S.cat.intermediarios.find(i => String(i.id) === String(id)); if (it) Object.assign(it, upd);
  cerrarModal(); render(); toast('Intermediario actualizado.');
};

function paramUbicaciones() {
  const prov = F('geoProv', '1'), cant = F('geoCant', '');
  const cantones = (S.cat.cantones || []).filter(x => String(x.provincia_codigo) === String(prov)).sort((a, b) => a.codigo - b.codigo);
  const distritos = (S.cat.distritos || []).filter(x => String(x.canton_codigo) === String(cant)).sort((a, b) => a.codigo - b.codigo);
  const fila = (tipo, x) => `<tr><td class="px-3 py-1.5 font-mono">${x.codigo}</td><td class="px-3 py-1.5"><input data-act-change="geo-renombrar" data-t="${tipo}" data-id="${x.codigo}" value="${mayusHtml(x.nombre)}" class="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs"></td><td class="px-3 py-1.5 text-right whitespace-nowrap">${tipo === 'CANTON' ? `<button data-act="geo-ver" data-id="${x.codigo}" class="px-2 py-1 rounded-lg ${String(x.codigo) === String(cant) ? 'bg-cyan-700 text-white' : 'bg-slate-100 border border-slate-300'} text-[11px] font-bold">Distritos ›</button> ` : ''}<button data-act="geo-quitar" data-t="${tipo}" data-id="${x.codigo}" class="px-2 py-1 rounded-lg bg-rose-100 text-rose-800 text-[11px] font-bold">Quitar</button></td></tr>`;
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs">
    <div><h2 class="text-sm font-extrabold">🗺️ Provincias, Cantones y Distritos de Costa Rica</h2><p class="text-slate-500">Catálogo fijo, cargado una sola vez. Solo para ajustes puntuales: agregar, quitar o renombrar. Los cambios de nombre se guardan al salir del campo.</p></div>
    <div class="flex flex-wrap gap-2 items-center"><span class="font-bold">Provincia:</span><select data-act-change="geo-prov" class="${SEL}">${(S.cat.provincias || []).map(x => `<option value="${x.codigo}" ${String(x.codigo) === String(prov) ? 'selected' : ''}>${x.codigo} · ${mayusHtml(x.nombre)}</option>`).join('')}</select></div>
    <div class="grid lg:grid-cols-2 gap-4">
      <div class="border border-slate-200 rounded-xl"><div class="px-3 py-2 flex justify-between items-center bg-slate-50 rounded-t-xl"><strong>Cantones (${cantones.length})</strong><button data-act="geo-nuevo" data-t="CANTON" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold">+ Cantón</button></div>
        <div class="tabla-scroll"><table class="w-full text-left">${th('Código', 'Nombre', '>Acción')}<tbody class="divide-y">${cantones.map(x => fila('CANTON', x)).join('')}</tbody></table></div></div>
      <div class="border border-slate-200 rounded-xl"><div class="px-3 py-2 flex justify-between items-center bg-slate-50 rounded-t-xl"><strong>Distritos ${cant ? `de ${escapeHtml(((S.cat.cantones || []).find(x => String(x.codigo) === String(cant)) || {}).nombre || '')} (${distritos.length})` : '— elige un cantón'}</strong>${cant ? `<button data-act="geo-nuevo" data-t="DISTRITO" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold">+ Distrito</button>` : ''}</div>
        <div class="tabla-scroll"><table class="w-full text-left">${th('Código', 'Nombre', '>Acción')}<tbody class="divide-y">${distritos.map(x => fila('DISTRITO', x)).join('')}</tbody></table></div></div>
    </div></div>`;
}
const geoTabla = t => t === 'CANTON' ? 'cantones' : 'distritos';
CAMBIOS['geo-prov'] = el => { ui.f.geoProv = el.value; ui.f.geoCant = ''; render(); };
ACC['geo-ver'] = el => { ui.f.geoCant = el.dataset.id; render(); };
CAMBIOS['geo-renombrar'] = el => conTarea('geo', async () => {
  const nombre = String(el.value).trim(); if (!nombre) throw new Error('El nombre no puede quedar vacío.');
  await q(sb.from(geoTabla(el.dataset.t)).update({ nombre }).eq('codigo', Number(el.dataset.id)));
  const x = S.cat[geoTabla(el.dataset.t)].find(z => z.codigo === Number(el.dataset.id)); if (x) x.nombre = nombre;
  toast('Nombre actualizado.', 'info');
});
ACC['geo-nuevo'] = el => {
  const t = el.dataset.t, padre = t === 'CANTON' ? F('geoProv', '1') : F('geoCant');
  const hermanos = t === 'CANTON' ? S.cat.cantones.filter(x => String(x.provincia_codigo) === String(padre)) : S.cat.distritos.filter(x => String(x.canton_codigo) === String(padre));
  const sig = hermanos.length ? Math.max(...hermanos.map(x => x.codigo)) + 1 : Number(padre) * 100 + 1;
  abrirModal(t === 'CANTON' ? 'Agregar cantón' : 'Agregar distrito', `<form data-form="geo-nuevo" class="space-y-3"><input type="hidden" name="t" value="${t}"><input type="hidden" name="padre" value="${padre}">
    <div class="grid grid-cols-3 gap-3">${campo('codigo', 'Código', { tipo: 'number', req: true, val: sig })}<div class="col-span-2">${campo('nombre', 'Nombre', { req: true })}</div></div>${modalBtns('Agregar')}</form>`, 'max-w-md');
};
FORMS['geo-nuevo'] = fd => conTarea('geo', async () => {
  const t = fd.get('t'), fila = t === 'CANTON' ? { codigo: Number(fd.get('codigo')), provincia_codigo: Number(fd.get('padre')), nombre: String(fd.get('nombre')).trim() } : { codigo: Number(fd.get('codigo')), canton_codigo: Number(fd.get('padre')), nombre: String(fd.get('nombre')).trim() };
  await q(sb.from(geoTabla(t)).insert([fila])); S.cat[geoTabla(t)].push(fila); cerrarModal(); toast('Agregado al catálogo.');
});
ACC['geo-quitar'] = el => conTarea('geo', async () => {
  const t = el.dataset.t, cod = Number(el.dataset.id);
  const { data: n, error } = await sb.rpc('asegurados_en_ubicacion', { p_tipo: t, p_codigo: cod }); if (error) throw new Error(errMsg(error));
  const x = S.cat[geoTabla(t)].find(z => z.codigo === cod) || {};
  abrirModal(`Quitar ${t === 'CANTON' ? 'cantón' : 'distrito'}`, `<div class="space-y-3 text-xs"><p>¿Quitar <strong>${mayusHtml(x.nombre || '')}</strong> (${cod})${t === 'CANTON' ? ' con todos sus distritos' : ''}?</p>
    ${n ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold">⚠️ ${n} asegurado(s) tienen esta ubicación. Quedarán sin distrito y marcados para corregir la dirección.</div>` : '<p class="text-slate-500">Ningún asegurado usa esta ubicación.</p>'}
    <div class="flex justify-end gap-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button data-act="geo-quitar-ok" data-t="${t}" data-id="${cod}" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">Sí, quitar</button></div></div>`, 'max-w-md');
});
ACC['geo-quitar-ok'] = el => conTarea('geo', async () => {
  const t = el.dataset.t, cod = Number(el.dataset.id);
  await q(sb.from(geoTabla(t)).delete().eq('codigo', cod));
  if (t === 'CANTON') { S.cat.cantones = S.cat.cantones.filter(x => x.codigo !== cod); S.cat.distritos = S.cat.distritos.filter(x => x.canton_codigo !== cod); if (String(F('geoCant')) === String(cod)) ui.f.geoCant = ''; }
  else S.cat.distritos = S.cat.distritos.filter(x => x.codigo !== cod);
  const afectados = new Set(t === 'CANTON' ? [] : [cod]);
  S.clientes.forEach(c => { if (afectados.has(Number(c.distrito_codigo)) || (t === 'CANTON' && c.distrito_codigo && !S.cat.distritos.some(d => d.codigo === Number(c.distrito_codigo)))) { c.distrito_codigo = null; c.direccion_revisar = true; } });
  cerrarModal(); toast('Quitado del catálogo.', 'info');
});

function paramCatalogos() {
  const item = (k, t) => `<div class="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2"><span class="font-bold text-xs">${t}</span><input type="file" data-file="cat-${k}" accept=".xlsx,.xls" class="text-xs"></div>`;
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"><h2 class="text-sm font-extrabold">📚 Carga Oficial de Catálogos SUGESE (.xlsx)</h2><div class="grid md:grid-cols-2 gap-3">${item('aseguradoras', '1. Aseguradoras (.xlsx)')}${item('productos', '2. Productos / Líneas (.xlsx)')}${item('corredurias', '3. Corredurías SC- (.xlsx)')}${item('agencias', '4. Agencias SA- (.xlsx)')}${item('corredores', '5. Corredores CS- (.xlsx)')}${item('agentes', '6. Agentes AS- (.xlsx)')}</div></div>`;
}
['aseguradoras', 'productos', 'corredurias', 'agencias', 'corredores', 'agentes'].forEach(tipo => {
  ARCHIVOS['cat-' + tipo] = async files => {
    let totalRows = [];
    for (const file of files) {
      const wb = await leerLibro(file);
      for (const sh of wb.SheetNames) {
        const { filas } = leerHojaFilas(wb, sh);
        if (filas.length) totalRows = totalRows.concat(filas);
      }
    }
    const parsed = parseCatalogoSugese(tipo, totalRows);
    await importarCatalogosSugese({ [tipo]: parsed });
    await cargarDatos();
    toast(`Catálogo ${tipo} importado (${parsed.length} filas).`);
  };
});

// v4.3: pólizas duplicadas por cambio de módulo (mismos 14 primeros caracteres) dentro de la sociedad activa.
function gruposDuplicadosModulo() {
  const m = new Map();
  S.polizas.filter(p => p.sociedad_id === S.sociedadId).forEach(p => { const k = prefijoPoliza(p.numero_poliza); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(p); });
  return [...m.values()].filter(g => g.length > 1).map(g => g.sort((a, b) => String(b.numero_poliza).localeCompare(String(a.numero_poliza))));
}
function tarjetaDuplicados() {
  const grupos = gruposDuplicadosModulo();
  const nPagos = id => S.pagos.filter(x => x.poliza_id === id).length;
  return `<div class="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2"><div class="font-extrabold text-amber-950">🔀 Pólizas duplicadas por cambio de módulo (${grupos.length})</div>${grupos.length ? `<button data-act="dup-fusionar-todo" class="px-3 py-1.5 rounded-xl bg-amber-700 text-white font-extrabold">Fusionar las ${grupos.length}</button>` : ''}</div>
    <p class="text-slate-600">Se conserva la de módulo mayor; sus pagos, conciliaciones y avisos pasan a ella y el historial anota la fusión. Revise la lista antes de fusionar.</p>
    ${grupos.length ? `<div class="max-h-72 overflow-auto border border-amber-200 rounded-lg bg-white"><table class="w-full text-left"><thead class="sticky top-0 bg-amber-100 text-[10px] uppercase"><tr><th class="px-2 py-1">Se conserva</th><th class="px-2 py-1">Se fusiona</th><th class="px-2 py-1">Asegurado</th><th class="px-2 py-1"></th></tr></thead><tbody class="divide-y">${grupos.map(g => `<tr><td class="px-2 py-1.5 font-mono font-bold">${escapeHtml(g[0].numero_poliza)}<div class="font-sans font-normal text-[10px] text-slate-500">vence ${fmtFecha(g[0].fecha_vencimiento)} • ${nPagos(g[0].id)} pago(s)</div></td><td class="px-2 py-1.5 font-mono">${g.slice(1).map(x => `${escapeHtml(x.numero_poliza)} <span class="font-sans text-[10px] text-slate-500">(${fmtFecha(x.fecha_vencimiento)}, ${nPagos(x.id)} pago(s))</span>`).join('<br>')}</td><td class="px-2 py-1.5">${escapeHtml(clienteDe(g[0]).nombre || '')}</td><td class="px-2 py-1.5 text-right"><button data-act="dup-fusionar" data-k="${escapeHtml(prefijoPoliza(g[0].numero_poliza))}" class="px-2 py-1 rounded-lg bg-amber-600 text-white font-bold text-[11px]">Fusionar</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="text-emerald-800 font-bold">No hay duplicados.</p>'}
  </div>`;
}
async function fusionarGrupo(g) {
  const { error } = await sb.rpc('fusionar_polizas_duplicadas', { p_conservar: g[0].id, p_eliminar: g.slice(1).map(x => x.id) });
  if (error) throw new Error(errMsg(error));
}
ACC['dup-fusionar'] = el => conTarea('dup', async () => { const g = gruposDuplicadosModulo().find(x => prefijoPoliza(x[0].numero_poliza) === el.dataset.k); if (!g) return; await fusionarGrupo(g); await cargarDatos(); toast('Pólizas fusionadas.'); });
ACC['dup-fusionar-todo'] = () => conTarea('dup', async () => { const gs = gruposDuplicadosModulo(); let i = 0; for (const g of gs) { await fusionarGrupo(g); i++; progreso('Fusionando duplicados', i, gs.length); } await cargarDatos(); toast(`${gs.length} grupo(s) fusionados.`); });
function paramAdminBD() {
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4 text-xs">
    <h2 class="text-sm font-extrabold text-slate-900">🗄️ Administración de Base de Datos (Exclusivo Superadministrador)</h2>
    <div class="grid md:grid-cols-2 gap-4">
      <div class="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-2"><div class="font-extrabold text-emerald-950">💾 Respaldo Completo (.json)</div><button data-act="bd-backup" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">⬇️ Descargar Respaldo</button></div>
      <div class="p-4 rounded-xl bg-rose-50/60 border border-rose-200 space-y-2"><div class="font-extrabold text-rose-950">🧹 Limpiar Datos Operativos (RPC Atómico)</div><button data-act="bd-limpiar" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">🗑️ Limpiar Datos Operativos</button></div>
    </div>
    ${tarjetaDuplicados()}
  </div>`;
}
ACC['bd-backup'] = () => {
  const payload = { fecha: getTodayISO(), hora: getCostaRicaTime24(), sociedad: S.sociedad, clientes: S.clientes, polizas: S.polizas, pagos: S.pagos, tarifas: S.cat.sociedadLineas };
  descargarArchivoTexto(`Respaldo_SmartSeguro_${S.sociedad ? S.sociedad.codigo_sugese : 'BD'}_${getTodayISO()}.json`, JSON.stringify(payload, null, 2), 'application/json');
  toast('Respaldo descargado.');
};
ACC['bd-limpiar'] = () => {
  if (!S.sociedadId) throw new Error('Selecciona primero una sociedad.');
  abrirModal('Confirmar Limpieza Atómica', `<form data-form="bd-limpiar-ok" class="space-y-3 text-xs"><p>Se borrarán todos los <strong>pagos, pólizas y asegurados</strong> de <strong>${mayusHtml(S.sociedad.nombre)}</strong>. Escribe <strong>BORRAR</strong>:</p>${campo('confirm', 'Escribe BORRAR', { req: true })}${modalBtns('Ejecutar limpieza')}</form>`, 'max-w-md');
};
FORMS['bd-limpiar-ok'] = fd => conTarea('bd-clean', async () => {
  if (String(fd.get('confirm')).trim().toUpperCase() !== 'BORRAR') throw new Error('Debes escribir BORRAR exactamente.');
  await limpiarDatosProduccionSociedad(S.sociedadId);
  cerrarModal(); toast('Datos operativos eliminados atómicamente.', 'info');
});

