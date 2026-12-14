// =========================================================================
// VISTA: ASEGURADOS / CLIENTES
// =========================================================================
function filtrarClientesVista() {
  const q = normalizeTextKey(F('cli')), est = F('cliEst', 'TODOS');
  return cliVisibles().filter(c => {
    if (est === 'DEPURAR' && c.identidad_verificada && c.contacto_verificado) return false;
    if (est === 'DIRECCION' && !c.direccion_revisar) return false;
    if (est === 'SIN_ID' && c.identidad_verificada) return false;
    if (est === 'SIN_CONTACTO' && c.contacto_verificado) return false;
    if (est === 'VERIFICADOS' && !(c.identidad_verificada && c.contacto_verificado)) return false;
    if (est === 'SIN_DATOS' && (c.telefono || c.correo)) return false;
    return !q || normalizeTextKey(c.nombre + ' ' + (c.nombre_contacto || '') + ' ' + c.cedula).includes(q);
  });
}
VISTAS.clientes = () => {
  const est = F('cliEst', 'TODOS');
  let lista = filtrarClientesVista();
  const nPol = id => S.polizas.filter(p => p.cliente_id === id).length;
  lista = aplicarOrden('cli', lista, {
    cedula: c => c.cedula, nombre: c => c.nombre, contacto: c => c.nombre_contacto || '', owner: c => ownerNombre(c.owner_id),
    polizas: c => nPol(c.id), ver: c => (c.identidad_verificada && c.contacto_verificado) ? 1 : 0
  });
  if (!ui.sort.cli) lista.sort((a, b) => a.nombre.localeCompare(b.nombre));

  const pg = paginar('cli', lista);
  const allVisChecked = pg.filas.length > 0 && pg.filas.every(c => ui.cliSel.has(c.id));
  const porDepurar = cliVisibles().filter(c => !(c.identidad_verificada && c.contacto_verificado)).length;
  // v4.2: una sola verificación del asegurado (marca identidad y contacto a la vez)
  const ind = c => (c.identidad_verificada && c.contacto_verificado)
    ? `<button data-act="cli-ver" data-v="0" data-id="${c.id}" title="Clic para retirar la verificación" class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold">🛡️ Verificado</button>`
    : `<button data-act="cli-ver" data-v="1" data-id="${c.id}" title="Clic para verificar" class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">Pendiente · verificar</button>`;

  return `<div class="space-y-4">
    ${cabecera('Asegurados / Clientes', `Los contactos reales se conservan íntegros en Supabase incluso durante el Modo de Prueba. Por depurar: <strong>${porDepurar}</strong> asegurado(s).`,
      `${btnAyuda('clientes')}${selAgente()}${buscador('cli', 'Buscar asegurado, contacto o cédula...')}
      <select data-in="cliEst" class="${SEL}"><option value="TODOS" ${est === 'TODOS' ? 'selected' : ''}>Todos</option><option value="DEPURAR" ${est === 'DEPURAR' ? 'selected' : ''}>Por verificar</option><option value="SIN_DATOS" ${est === 'SIN_DATOS' ? 'selected' : ''}>Sin teléfono ni correo</option><option value="DIRECCION" ${est === 'DIRECCION' ? 'selected' : ''}>Dirección por corregir</option><option value="VERIFICADOS" ${est === 'VERIFICADOS' ? 'selected' : ''}>Verificados</option></select>
      ${ui.cliSel.size ? `<button data-act="cli-verificar-lote" class="px-3 py-2 rounded-xl bg-teal-700 text-white text-xs font-extrabold">🛡️ Verificar (${ui.cliSel.size})</button><button data-act="cli-exportar-sel" class="px-3 py-2 rounded-xl bg-slate-700 text-white text-xs font-extrabold">📥 Exportar (${ui.cliSel.size})</button>` : ''}
      <button data-act="cli-nuevo" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">+ Nuevo asegurado</button>`)}

    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">
      <table class="w-full text-left text-xs">
        ${thSort('cli', [`<input type="checkbox" data-act="cli-sel-todos" ${allVisChecked ? 'checked' : ''}>`, { k: 'cedula', l: 'Identificación' }, { k: 'nombre', l: 'Asegurado' }, { k: 'contacto', l: 'Nombre Contacto' }, 'Teléfono / Correo', { k: 'polizas', l: 'Pólizas' }, { k: 'ver', l: 'Verificación' }, '>Acciones'])}
        <tbody class="divide-y divide-slate-100">
          ${pg.filas.length ? pg.filas.map(c => {
            const cntPol = nPol(c.id);
            return `<tr class="hover:bg-slate-50">
              <td class="px-4 py-2.5"><input type="checkbox" data-act="cli-sel" data-id="${c.id}" ${ui.cliSel.has(c.id) ? 'checked' : ''}></td>
              <td class="px-4 py-2.5 font-mono font-bold">${escapeHtml(c.cedula)}<div class="font-sans font-normal text-[10px] ${c.tipo_identificacion ? 'text-slate-500' : 'text-amber-700 font-bold'}">${escapeHtml((TIPOS_ID.find(t => t[0] === c.tipo_identificacion) || [])[1] || '⚠️ Tipo por definir')}</div></td>
              <td class="px-4 py-2.5"><button data-act="cli-ficha" data-id="${c.id}" class="font-bold text-slate-900 hover:text-emerald-800 hover:underline text-left">${mayusHtml(c.nombre)}</button>${esAdmin() ? `<div class="text-[10px] text-slate-500">Cartera: ${escapeHtml(ownerNombre(c.owner_id))}</div>` : ''}</td>
              <td class="px-4 py-2.5 text-slate-700">${escapeHtml(c.nombre_contacto || '—')}</td>
              <td class="px-4 py-2.5"><div>${escapeHtml(c.telefono || '—')}${c.telefono_secundario ? ` <span class="text-slate-400">/ ${escapeHtml(c.telefono_secundario)}</span>` : ''}</div><div class="text-[11px] text-slate-500">${escapeHtml(c.correo || '')}</div>${c.direccion_revisar ? '<div class="text-[10px] font-bold text-amber-700">⚠️ Dirección por corregir</div>' : ''}</td>
              <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded-full bg-slate-100 font-extrabold text-slate-800">${cntPol} póliza(s)</span></td>
              <td class="px-4 py-2.5">${ind(c)}</td>
              <td class="px-4 py-2.5 text-right whitespace-nowrap space-x-1"><button data-act="cli-editar" data-id="${c.id}" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[11px] font-bold">✏️ Editar</button>${!esAsist() ? `<button data-act="portal-abrir" data-id="${c.id}" title="Acceso del asegurado al portal" class="px-2.5 py-1 rounded-lg bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 text-[11px] font-bold">🌐 Portal</button>` : ''}${esAdmin() ? `<button data-act="cli-borrar" data-id="${c.id}" class="px-2.5 py-1 rounded-lg bg-rose-100 hover:bg-rose-200 text-rose-800 border border-rose-200 text-[11px] font-bold">🗑️ Borrar</button>` : ''}</td>
            </tr>`;
          }).join('') : '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">Sin asegurados en este filtro.</td></tr>'}
        </tbody>
      </table>${pg.nav}
    </div>
  </div>`;
};

ACC['cli-sel'] = el => { if (el.checked) ui.cliSel.add(el.dataset.id); else ui.cliSel.delete(el.dataset.id); render(); };
ACC['cli-sel-todos'] = el => { filtrarClientesVista().forEach(c => { if (el.checked) ui.cliSel.add(c.id); else ui.cliSel.delete(c.id); }); render(); };
// Verificación por indicador (identidad | contacto). El trigger de BD valida requisitos y calcula `verificado`.
ACC['cli-ver'] = el => conTarea('cli-ver', async () => {
  const v = el.dataset.v === '1';
  await actualizarCliente(el.dataset.id, { identidad_verificada: v, contacto_verificado: v });
  toast(v ? 'Asegurado verificado.' : 'Verificación retirada.', 'info');
});
ACC['cli-exportar-sel'] = () => {
  const filas = S.clientes.filter(c => ui.cliSel.has(c.id)).map(c => ({ Identificacion: c.cedula, Tipo: (TIPOS_ID.find(t => t[0] === c.tipo_identificacion) || [])[1] || '', Asegurado: c.nombre, Contacto: c.nombre_contacto || '', Telefono: c.telefono || '', Telefono_2: c.telefono_secundario || '', Correo: c.correo || '', Direccion: direccionTexto(c), Cartera: ownerNombre(c.owner_id), Verificado: c.identidad_verificada && c.contacto_verificado ? 'SÍ' : 'NO' }));
  exportarFilasXlsx(filas, 'Asegurados', `Asegurados_seleccion_${getTodayISO()}.xlsx`);
};
ACC['cli-verificar-lote'] = el => conTarea('cli-lote', async () => {
  const ids = [...ui.cliSel]; let ok = 0; const fallos = [];
  for (const [n, id] of ids.entries()) { progreso('Verificando asegurados', n, ids.length); try { await actualizarCliente(id, { identidad_verificada: true, contacto_verificado: true }); ok++; } catch (e) { const c = S.clientes.find(x => x.id === id); fallos.push(`${c ? c.cedula : id}: ${errMsg(e)}`); } }
  ui.cliSel.clear();
  toast(`${ok} verificado(s)${fallos.length ? ` • ${fallos.length} omitido(s): ${fallos.slice(0, 2).join(' | ')}` : ''}.`, fallos.length ? 'info' : 'success');
});

function modalFichaCliente(c) {
  if (!c) return;
  const pols = S.polizas.filter(p => p.cliente_id === c.id);
  const verif = c.identidad_verificada && c.contacto_verificado;
  abrirModal(`Ficha de Asegurado — ${mayus(c.nombre)}`, `
    <div class="space-y-4 text-xs">
      ${c.direccion_revisar ? '<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold">⚠️ La dirección quedó sin provincia, cantón o distrito (se cargó desde un archivo o cambió el catálogo). Complétalos en Editar; no son obligatorios.</div>' : ''}
      ${c.telefono ? '' : '<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">📵 Falta el celular: los avisos por WhatsApp necesitan un teléfono principal móvil.</div>'}
      <div class="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div><span class="text-slate-500">Identificación:</span> <strong class="font-mono">${escapeHtml(c.cedula)}</strong> <span class="${c.tipo_identificacion ? 'text-slate-500' : 'text-amber-700 font-bold'}">(${escapeHtml((TIPOS_ID.find(t => t[0] === c.tipo_identificacion) || [])[1] || '⚠️ tipo por definir: edite el asegurado')})</span></div>
        <div><span class="text-slate-500">Verificación:</span> <strong>${verif ? '🛡️ Verificado' : '⏳ Pendiente'}</strong></div>
        <div><span class="text-slate-500">Asegurado:</span> <strong>${mayusHtml(c.nombre)}</strong></div>
        <div><span class="text-slate-500">Nombre Contacto:</span> <strong>${escapeHtml(c.nombre_contacto || '—')}</strong></div>
        <div><span class="text-slate-500">Teléfono (celular):</span> <strong class="font-mono">${escapeHtml(c.telefono || 'En blanco')}</strong>${c.telefono_secundario ? ` <span class="text-slate-500">• 2.°:</span> <strong class="font-mono">${escapeHtml(c.telefono_secundario)}</strong>` : ''}</div>
        <div><span class="text-slate-500">Correo:</span> <strong>${escapeHtml(c.correo || 'En blanco')}</strong></div>
        <div class="sm:col-span-2"><span class="text-slate-500">Dirección:</span> <strong>${mayusHtml(direccionTexto(c) || 'En blanco')}</strong></div>
        <div><span class="text-slate-500">Cumpleaños:</span> <strong class="font-mono">${c.fecha_nacimiento ? fmtFecha(c.fecha_nacimiento) : 'En blanco'}</strong></div>
        <div><span class="text-slate-500">Cartera:</span> <strong>${escapeHtml(ownerNombre(c.owner_id))}</strong></div>
      </div>
      <div>
        <div class="font-extrabold text-slate-700 mb-1.5">Pólizas vinculadas (${pols.length}):</div>
        ${pols.length ? `<div class="border rounded-xl overflow-hidden max-h-72 overflow-y-auto"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2.5 py-1.5">Aseguradora / Póliza</th><th class="px-2.5 py-1.5">Referencia</th><th class="px-2.5 py-1.5">Forma de pago</th><th class="px-2.5 py-1.5">Próx. pago</th><th class="px-2.5 py-1.5 text-right">Monto</th></tr></thead><tbody class="divide-y">${pols.map(p => { const lf = calcularCicloVida(p); return `<tr class="bg-white hover:bg-slate-50 ${lf.estado !== 'Vigente' ? 'opacity-60' : ''}"><td class="px-2.5 py-1.5">${asegLogoBadge(p.aseguradora_id)} <button data-act="pol-ficha" data-id="${p.id}" class="font-mono font-bold text-emerald-800 hover:underline">${escapeHtml(p.numero_poliza)}</button></td><td class="px-2.5 py-1.5 font-mono">${escapeHtml(p.referencia || '—')}</td><td class="px-2.5 py-1.5">${escapeHtml(p.forma_pago || '')}</td><td class="px-2.5 py-1.5 font-mono">${lf.estado === 'Vigente' ? fmtFecha(p.fecha_vencimiento) : escapeHtml(lf.estatus)}</td><td class="px-2.5 py-1.5 text-right font-bold tabular-nums">${fmtMonto(p.prima_total, p.moneda)}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="text-slate-400">Sin pólizas registradas.</div>'}
      </div>
      <div class="flex flex-wrap justify-end gap-2">
        ${!verif ? `<button data-act="cli-ver" data-v="1" data-id="${c.id}" class="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-extrabold">🛡️ Verificar asegurado</button>` : ''}
        <button data-act="cli-editar" data-id="${c.id}" class="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold">✏️ Editar</button>
        ${esAdmin() ? `<button data-act="cli-borrar" data-id="${c.id}" class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold">🗑️ Borrar</button>` : ''}
      </div>
    </div>
  `, 'max-w-3xl');
}
function direccionTexto(c) {
  if (!c) return '';
  const d = (S.cat.distritos || []).find(x => x.codigo === Number(c.distrito_codigo));
  const ca = d ? (S.cat.cantones || []).find(x => x.codigo === d.canton_codigo) : null;
  const pr = ca ? (S.cat.provincias || []).find(x => x.codigo === ca.provincia_codigo) : null;
  const partes = (c.pais && c.pais !== 'Costa Rica') ? [c.direccion_detalle, c.pais] : [c.direccion_detalle, d && d.nombre, ca && ca.nombre, pr && pr.nombre];
  return partes.filter(Boolean).join(', ');
}
function modalCliente(c, v = null) {
  const owners = getOwners();
  const ownerOpts = owners.length ? owners.map(o => [o.id, mayus(o.nombre)]) : [[S.perfil.id, mayus(S.perfil.nombre)]];
  const val = (k, d = '') => v && v[k] !== undefined ? v[k] : (c && c[k] !== undefined && c[k] !== null ? c[k] : d);
  // Dirección: listas dependientes provincia → cantón → distrito
  const dAct = (S.cat.distritos || []).find(x => x.codigo === Number(val('distrito_codigo')));
  const cAct = dAct ? (S.cat.cantones || []).find(x => x.codigo === dAct.canton_codigo) : null;
  const prov = v && v.provincia !== undefined ? v.provincia : (cAct ? String(cAct.provincia_codigo) : '');
  const cant = v && v.canton !== undefined ? v.canton : (cAct ? String(cAct.codigo) : '');
  const pais = val('pais', 'Costa Rica') || 'Costa Rica';
  const cantones = (S.cat.cantones || []).filter(x => String(x.provincia_codigo) === String(prov)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const distritos = (S.cat.distritos || []).filter(x => String(x.canton_codigo) === String(cant)).sort((a, b) => a.nombre.localeCompare(b.nombre));
  const verif = v ? v.verificado === 'on' : !!(c && c.identidad_verificada && c.contacto_verificado);
  abrirModal(c ? 'Editar ficha de asegurado' : 'Nuevo asegurado', `<form data-form="cliente" class="space-y-3"><input type="hidden" name="id" value="${c ? c.id : ''}">
   ${esAdmin() ? selectCampo('owner_id', 'Cartera (intermediario destino)', ownerPorDefecto() || val('owner_id') ? ownerOpts : [['', '— Elija el intermediario —'], ...ownerOpts], val('owner_id') || ownerPorDefecto()) : `<input type="hidden" name="owner_id" value="${c ? c.owner_id : ownerPorDefecto()}">`}
   <div class="grid grid-cols-2 gap-3">${selectCampo('tipo_identificacion', 'Tipo de identificación', [['', '— Defina el tipo —'], ...TIPOS_ID], val('tipo_identificacion') || deducirTipoId(val('cedula')) || '')}${campo('cedula', 'Número de identificación', { req: true, val: val('cedula'), extra: c ? 'readonly' : '' })}</div>
   ${campo('nombre', 'Asegurado (Nombre completo o Razón social)', { req: true, val: val('nombre') })}
   ${campo('nombre_contacto', 'Nombre de contacto (persona encargada en empresas)', { val: val('nombre_contacto') })}
   <div class="grid grid-cols-3 gap-3">${campo('telefono', 'Teléfono (celular, para avisos)', { val: val('telefono') })}${campo('telefono_secundario', 'Teléfono secundario', { val: val('telefono_secundario') })}${campo('correo', 'Correo electrónico', { tipo: 'email', val: val('correo') })}</div>
   <div class="grid grid-cols-2 gap-3">${campo('fecha_nacimiento', 'Fecha de cumpleaños', { tipo: 'date', val: val('fecha_nacimiento') })}<div></div></div>
   <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
     <div class="text-xs font-extrabold text-slate-700">📍 Dirección (opcional)</div>
     <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
       <div><label class="block text-xs font-bold text-slate-700 mb-1">País</label><select name="pais" data-act-change="cli-geo" class="${INPUT}">${['Costa Rica', 'Otro país'].map(x => `<option ${(x === 'Costa Rica') === (pais === 'Costa Rica') ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
       ${pais === 'Costa Rica' ? `
       <div><label class="block text-xs font-bold text-slate-700 mb-1">Provincia</label><select name="provincia" data-act-change="cli-geo" class="${INPUT}"><option value="">—</option>${(S.cat.provincias || []).map(x => `<option value="${x.codigo}" ${String(x.codigo) === String(prov) ? 'selected' : ''}>${mayusHtml(x.nombre)}</option>`).join('')}</select></div>
       <div><label class="block text-xs font-bold text-slate-700 mb-1">Cantón</label><select name="canton" data-act-change="cli-geo" class="${INPUT}" ${prov ? '' : 'disabled'}><option value="">—</option>${cantones.map(x => `<option value="${x.codigo}" ${String(x.codigo) === String(cant) ? 'selected' : ''}>${mayusHtml(x.nombre)}</option>`).join('')}</select></div>
       <div><label class="block text-xs font-bold text-slate-700 mb-1">Distrito</label><select name="distrito_codigo" class="${INPUT}" ${cant ? '' : 'disabled'}><option value="">—</option>${distritos.map(x => `<option value="${x.codigo}" ${String(x.codigo) === String(val('distrito_codigo')) ? 'selected' : ''}>${mayusHtml(x.nombre)}</option>`).join('')}</select></div>` : `<div class="sm:col-span-3"><label class="block text-xs font-bold text-slate-700 mb-1">Nombre del país</label><input name="pais_otro" value="${escapeHtml(pais !== 'Costa Rica' && pais !== 'Otro país' ? pais : (v && v.pais_otro) || '')}" class="${INPUT}"></div>`}
     </div>
     ${campo('direccion_detalle', 'Detalle de la dirección', { val: val('direccion_detalle') })}
   </div>
   <label class="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" name="verificado" ${verif ? 'checked' : ''}> 🛡️ Asegurado verificado (identidad y contacto revisados; habilita los avisos)</label>
   ${modalBtns('Guardar ficha')}</form>`, 'max-w-3xl');
}
CAMBIOS['cli-geo'] = el => {
  const fd = Object.fromEntries(new FormData(el.form));
  if (el.name === 'provincia') { fd.canton = ''; fd.distrito_codigo = ''; }
  if (el.name === 'canton') fd.distrito_codigo = '';
  if (el.name === 'pais') { fd.provincia = ''; fd.canton = ''; fd.distrito_codigo = ''; }
  if (fd.pais === 'Otro país' && el.name !== 'pais') fd.pais = fd.pais_otro || 'Otro país';
  const c = fd.id ? S.clientes.find(x => x.id === fd.id) : null;
  modalCliente(c, { ...fd, canton: fd.canton ?? '', provincia: fd.provincia ?? '' });
};
ACC['cli-ficha'] = el => modalFichaCliente(S.clientes.find(c => c.id === el.dataset.id));
ACC['cli-nuevo'] = () => modalCliente(null);
ACC['cli-editar'] = el => modalCliente(S.clientes.find(c => c.id === el.dataset.id));
ACC['cli-borrar'] = el => {
  const c = S.clientes.find(x => x.id === el.dataset.id); if (!c) return;
  if (!esAdmin()) { toast('Solo el administrador borra asegurados. Use «Inactivar» para dejarlo fuera de uso.', 'error'); return; }
  abrirModal('Confirmar eliminación de asegurado', `<form data-form="cli-borrar" class="space-y-4 text-xs"><input type="hidden" name="id" value="${c.id}"><p>¿Eliminar definitivamente de Supabase a <strong>${mayusHtml(c.nombre)}</strong> (<span class="font-mono">${escapeHtml(c.cedula)}</span>)? Solo se permite si no tiene pólizas. Queda copia completa en la bitácora.</p><div><label class="block text-xs font-bold text-slate-700 mb-1">Motivo del borrado *</label><textarea name="motivo" required minlength="5" rows="2" class="${INPUT}"></textarea></div><div class="flex justify-end gap-2"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button type="submit" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">🗑️ Sí, eliminar</button></div></form>`, 'max-w-md');
};
FORMS['cli-borrar'] = fd => conTarea('cli-del', async () => { await borrarClienteBD(fd.get('id'), fd.get('motivo')); cerrarModal(); toast('Asegurado eliminado (copia en bitácora).', 'info'); render(); });
FORMS.cliente = fd => conTarea('cliente', async () => {
  const owner = fd.get('owner_id'); if (!owner) throw new Error('Elige la cartera del asegurado.');
  const dueno = S.cat.perfiles.find(p => p.id === owner);
  const esCR = fd.get('pais') === 'Costa Rica';
  const tel = repartirTelefonos(fd.get('telefono'), fd.get('telefono_secundario'));
  const verif = fd.get('verificado') === 'on';
  await guardarCliente({ id: fd.get('id') || null, sociedad_id: dueno.sociedad_id, owner_id: owner, cedula: fd.get('cedula'), tipo_identificacion: fd.get('tipo_identificacion'), nombre: fd.get('nombre'), nombre_contacto: fd.get('nombre_contacto'), telefono: fd.get('telefono'), telefono_secundario: fd.get('telefono_secundario'), correo: fd.get('correo'), fecha_nacimiento: fd.get('fecha_nacimiento'), pais: esCR ? 'Costa Rica' : (String(fd.get('pais_otro') || '').trim() || 'Otro país'), distrito_codigo: esCR ? fd.get('distrito_codigo') : null, direccion_detalle: fd.get('direccion_detalle'), identidad_verificada: verif, contacto_verificado: verif });
  cerrarModal(); toast(fd.get('telefono') && !tel.telefono ? 'Ficha guardada. El número es fijo: quedó como secundario y falta el celular para avisos.' : 'Ficha guardada.', fd.get('telefono') && !tel.telefono ? 'info' : 'success');
});

