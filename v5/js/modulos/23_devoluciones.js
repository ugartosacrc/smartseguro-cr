// =====================================================================
// SmartSeguro CR v5 — a27: devoluciones y créditos (base v3.37, R-129)
// Pestaña en Comisiones, líneas negativas en la ficha, bien asegurado y
// datos anteriores. La base valida y guarda; aquí solo se muestra y pide.
// =====================================================================
const DEV_TIPO = { ENDOSO: 'Endoso', LIQUIDACION_RT: 'Liquidación RT', CANCELACION: 'Cancelación', TRASLADO: 'Traslado', REVERSA: 'Reversa', OTRO: 'Otro' };
const DEV_SIT = { PENDIENTE: ['Pendiente de compensar', 'bg-amber-100 text-amber-950'], POR_DEVOLVER: ['Por devolver al asegurado', 'bg-rose-100 text-rose-900'], SALDADO: ['Saldado', 'bg-emerald-100 text-emerald-900'], DEVUELTO: ['Devuelto al asegurado', 'bg-sky-100 text-sky-900'], POR_CONFIRMAR: ['Por confirmar (no se descuenta)', 'bg-violet-100 text-violet-900'], RETENIDO: ['Retenido: decidir', 'bg-rose-100 text-rose-900'] };
ui.devPol = ui.devPol || new Map(); // poliza_id → filas de fn_devoluciones_poliza | 'cargando' | { error }
const devEsRT = p => !!p && (/^\d{7,8}$/.test(p.numero_poliza) || !!p.datos_rt);
const devChip = k => DEV_SIT[k] ? `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${DEV_SIT[k][1]}">${DEV_SIT[k][0]}</span>` : '';
const devBtn = (act, id, txt, extra = '') => `<button data-act="${act}" data-id="${id}" ${extra} class="px-2 py-1 rounded-lg border border-slate-300 text-[10px] font-bold whitespace-nowrap">${txt}</button>`;

// ---------- Comisiones ----------
function devLista() {
  // Sin filtro de quincena (los créditos no tienen): así nada por clasificar queda escondido.
  const vivas = (ui.comis.dev || []).filter(d => d.estado !== 'ANULADA').map(d => ({ ...d, conciliacion_id: null, _conc: d.conciliacion_id }));
  return comFiltrar(vivas, d => [d.numero_poliza, d.recibo_ins, d.intermediario, d.contraparte, d.nota].join(' '));
}
function comTablaDevoluciones(lista) {
  if (ui.comis.devError) return `<div class="p-6 text-center text-sm text-rose-800">No se pudieron leer las devoluciones: ${escapeHtml(ui.comis.devError)}</div>`;
  const orden = d => d.estado === 'POR_CLASIFICAR' ? 0 : 1;
  const reporte = lista.filter(d => d.linea_id).sort((a, b) => orden(a) - orden(b) || String(b.fecha).localeCompare(String(a.fecha)));
  const creditos = lista.filter(d => d.credito).sort((a, b) => String(a.credito_situacion).localeCompare(String(b.credito_situacion)) || String(b.fecha).localeCompare(String(a.fecha)));
  const pol = d => `<button data-act="pol-ficha" data-id="${d.poliza_id}" class="font-mono font-bold hover:underline">${escapeHtml(d.numero_poliza || '—')}</button> <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">${d.moneda}</span>`;
  const vacio = n => `<tr><td colspan="${n}" class="px-4 py-6 text-center text-slate-400">No hay registros con los filtros actuales.</td></tr>`;
  const th = cols => `<thead class="bg-slate-800 text-white"><tr>${cols.map(c => `<th class="px-3 py-1.5">${c}</th>`).join('')}</tr></thead>`;
  return `<div class="px-4 py-2 bg-orange-50 text-xs font-extrabold text-orange-950">Del reporte del INS (${reporte.length}) • por clasificar: ${reporte.filter(d => d.estado === 'POR_CLASIFICAR').length}</div>
    <table class="w-full text-left text-xs">${th(['Póliza', 'Fecha', 'Intermediario', 'Prima', 'Comisión rebajada', 'Tipo', ''])}<tbody class="divide-y divide-slate-100">${reporte.length ? reporte.map(d => `<tr>
      <td class="px-3 py-2">${pol(d)}<div class="text-[10px] text-slate-500">Recibo del INS ${escapeHtml(d.recibo_ins || '—')}${d.periodo ? ' • ' + comQuincenaTxt(d) : ''}</div></td><td class="px-3 py-2 font-mono">${fmtFecha(d.fecha)}</td>
      <td class="px-3 py-2">${d.owner_id ? mayusHtml(d.intermediario || ownerNombre(d.owner_id)) : '<strong class="text-rose-700">Falta elegirlo</strong>'}</td>
      <td class="px-3 py-2 tabular-nums">${d.prima == null ? '—' : fmtMonto(d.prima, d.moneda)}</td><td class="px-3 py-2 tabular-nums">${d.comision == null ? '—' : fmtMonto(d.comision, d.moneda)}</td>
      <td class="px-3 py-2">${d.estado === 'POR_CLASIFICAR' ? '<strong class="text-amber-700">Por clasificar</strong>' : escapeHtml(DEV_TIPO[d.tipo] || '—')}${d.estado === 'POR_CLASIFICAR' && d.tipo_sugerido ? `<div class="text-[10px]">Sugerido: ${DEV_TIPO[d.tipo_sugerido]}</div>` : ''}${d.contraparte ? `<div class="text-[10px] text-slate-500">Contraparte <span class="font-mono">${escapeHtml(d.contraparte)}</span></div>` : ''}</td>
      <td class="px-3 py-2 text-right">${esAdmin() ? devBtn('dev-clasificar', d.id, d.estado === 'POR_CLASIFICAR' ? 'Clasificar' : 'Cambiar') : ''}</td></tr>`).join('') : vacio(7)}</tbody></table>
    <div class="px-4 py-2 bg-orange-50 text-xs font-extrabold text-orange-950 border-t border-orange-200">Créditos a favor del asegurado (${creditos.length})</div>
    <table class="w-full text-left text-xs">${th(['Póliza', 'Fecha', 'Devolución', 'Saldo del crédito', 'Situación', ''])}<tbody class="divide-y divide-slate-100">${creditos.length ? creditos.map(d => `<tr>
      <td class="px-3 py-2">${pol(d)}</td><td class="px-3 py-2 font-mono">${fmtFecha(d.fecha)}</td><td class="px-3 py-2 tabular-nums">${d.monto == null ? '—' : fmtMonto(d.monto, d.moneda)}</td>
      <td class="px-3 py-2 tabular-nums font-bold">${fmtMonto(d.credito_saldo || 0, d.moneda)}</td><td class="px-3 py-2">${devChip(d.credito_situacion)}${d.contrato_hasta ? `<div class="text-[10px] text-slate-500">Contrato hasta ${fmtFecha(d.contrato_hasta)}</div>` : ''}</td>
      <td class="px-3 py-2 text-right space-x-1">${devBotonesCredito(d)}${!esAdmin() || d.credito_situacion === 'RETENIDO' ? '' : d.credito === 'DEVUELTO' ? devBtn('dev-devuelto', d.id, 'Quitar marca') : (d.credito === 'PENDIENTE' && !d.recibo_compensa_id ? devBtn('dev-devuelto', d.id, 'Marcar devuelto') : '')}</td></tr>`).join('') : vacio(6)}</tbody></table>`;
}
const devFila = id => { const d = (ui.comis.dev || []).find(x => x.id === id); if (!d) throw new Error('Devolución no encontrada: recargue la pantalla.'); return d; };
async function devRefrescar(polizaId) { ui.devPol.delete(polizaId); await cargarComisiones(); await refrescarVerif(); }

// ---------- v3.39: confirmar un crédito manual y resolver un crédito retenido (ADMIN) ----------
function devBotonesCredito(d) {
  if (!esAdmin() || d.credito !== 'PENDIENTE') return '';
  if (d.credito_situacion === 'RETENIDO') return devBtn('cred-retenido', d.id, 'El pago ya lo usó', 'data-si="1"') + ' ' + devBtn('cred-retenido', d.id, 'No lo usó', 'data-si="0"');
  if (d.origen === 'CONDICIONES') return '';
  return devBtn('cred-confirmar', d.id, d.credito_confirmado ? 'Quitar confirmación' : 'Confirmar crédito', `data-si="${d.credito_confirmado ? '0' : '1'}"`);
}
ACC['cred-confirmar'] = el => {
  const d = devFila(el.dataset.id), si = el.dataset.si === '1';
  abrirModal(`${si ? 'Confirmar crédito' : 'Quitar confirmación'} — ${d.numero_poliza}`, `<form data-form="cred-confirmar" class="space-y-3 text-xs"><input type="hidden" name="id" value="${d.id}"><input type="hidden" name="si" value="${si ? 1 : 0}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Devolución del ${fmtFecha(d.fecha)} • saldo ${fmtMonto(d.credito_saldo || 0, d.moneda)}</div>
    <p>${si ? 'Al confirmar, el crédito se descuenta en avisos, cobro, portal y cajero.' : 'El crédito deja de descontarse hasta que se vuelva a confirmar.'}</p>
    ${campo('nota', si ? 'Nota (opcional)' : 'Motivo (mínimo 5 caracteres)', { req: !si })}${modalBtns(si ? 'Confirmar crédito' : 'Quitar confirmación')}</form>`);
};
FORMS['cred-confirmar'] = fd => conTarea('com-accion', async () => {
  const d = devFila(fd.get('id')), si = fd.get('si') === '1', nota = String(fd.get('nota') || '').trim();
  if (!si && nota.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('confirmar_credito', { p_id: d.id, p_confirma: si, p_nota: nota || null }));
  cerrarModal(); await devRefrescar(d.poliza_id); toast(si ? 'Crédito confirmado.' : 'Confirmación quitada.');
});
ACC['cred-retenido'] = el => {
  const d = devFila(el.dataset.id), si = el.dataset.si === '1', r = ui.verif.idx.get(d.retenido_recibo_id);
  abrirModal(`Crédito retenido — ${d.numero_poliza}`, `<form data-form="cred-retenido" class="space-y-3 text-xs"><input type="hidden" name="id" value="${d.id}"><input type="hidden" name="si" value="${si ? 1 : 0}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Saldo del crédito ${fmtMonto(d.credito_saldo || 0, d.moneda)}${r ? ` • recibo del ${fmtFecha(r.vigencia_desde)} (${fmtMonto(r.monto_confirmado ?? r.monto_esperado ?? 0, r.moneda)})` : ''}</div>
    <p class="font-bold">${si ? 'El asegurado pagó ese recibo usando el crédito: el crédito se gasta en él.' : 'El pago no usó el crédito: el crédito pasa a la cuota siguiente.'}</p>
    ${campo('nota', 'Motivo (mínimo 5 caracteres)', { req: true })}${modalBtns(si ? 'Sí, ya lo usó' : 'No lo usó')}</form>`);
};
FORMS['cred-retenido'] = fd => conTarea('com-accion', async () => {
  const d = devFila(fd.get('id')), si = fd.get('si') === '1', nota = String(fd.get('nota') || '').trim();
  if (nota.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('resolver_credito_retenido', { p_id: d.id, p_aplicado: si, p_nota: nota }));
  cerrarModal(); await devRefrescar(d.poliza_id); toast('Crédito retenido resuelto.');
});

const DEV_MOTIVO = { REPORTE: 'según el reporte del INS', PRIMA_BAJO: 'la prima bajó dentro del mismo módulo', LINEA_NEGATIVA_CONDICIONES: 'las condiciones traen una línea negativa cercana' };
ACC['dev-clasificar'] = async el => {
  const d = devFila(el.dataset.id), p = S.polizas.find(x => x.id === d.poliza_id);
  let sug = null;
  if (d.estado === 'POR_CLASIFICAR') { try { sug = await q(sb.rpc('fn_sugerencia_devolucion', { p_id: d.id })); } catch (e) { toast('No se pudo leer la sugerencia: ' + errMsg(e), 'warning'); } }
  const tipos = Object.entries(DEV_TIPO).filter(([k]) => k !== 'LIQUIDACION_RT' || devEsRT(p));
  const fija = d.owner_id && d.estado_quincena === 'CERRADA';
  abrirModal(`Clasificar devolución — ${d.numero_poliza}`, `<form data-form="dev-clasificar" class="space-y-3 text-xs"><input type="hidden" name="id" value="${d.id}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">${fmtFecha(d.fecha)} • prima ${d.prima == null ? '—' : fmtMonto(d.prima, d.moneda)} • comisión ${d.comision == null ? '—' : fmtMonto(d.comision, d.moneda)}${d.contraparte ? ` • contraparte <span class="font-mono">${escapeHtml(d.contraparte)}</span>` : ''}</div>
    ${selectCampo('tipo', 'Tipo', [['', '— Elija —'], ...tipos], d.tipo || d.tipo_sugerido || (sug && sug.sugerido) || '')}
    ${sug && sug.sugerido ? `<div class="p-2 rounded-lg bg-sky-50 border border-sky-200">Sugerido <strong>${escapeHtml(DEV_TIPO[sug.sugerido] || sug.sugerido)}</strong>: ${escapeHtml(DEV_MOTIVO[sug.motivo] || '')}. Confírmelo antes de guardar.${(sug.cambios || []).filter(x => x.baja).map(x => `<div>${fmtFecha(x.fecha)}: prima ${fmtMonto(x.prima_antes, d.moneda)} → ${fmtMonto(x.prima_ahora, d.moneda)}</div>`).join('')}</div>` : ''}
    ${selectCampo('owner', 'Intermediario que asume el rebajo', [['', '— Elija —'], ...getOwners().map(o => [o.id, mayus(o.nombre)])], d.owner_id || '', !d.owner_id, fija ? 'disabled' : '')}
    ${campo('nota', 'Nota (obligatoria si cambia el intermediario)', { val: d.nota || '' })}
    ${modalBtns('Guardar clasificación')}</form>`);
};
FORMS['dev-clasificar'] = fd => conTarea('com-accion', async () => {
  const d = devFila(fd.get('id')), tipo = fd.get('tipo'), owner = fd.get('owner') || null, nota = String(fd.get('nota') || '').trim();
  if (!tipo) throw new Error('Elija el tipo de devolución.');
  if (!owner && !d.owner_id) throw new Error('No se sabe a quién se le pagó la comisión: elija el intermediario.');
  const cambia = owner && owner !== d.owner_id;
  if (cambia && d.owner_id && nota.length < 5) throw new Error('Para cambiar el intermediario indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('clasificar_devolucion', { p_id: d.id, p_tipo: tipo, p_owner: cambia ? owner : null, p_nota: nota || null }));
  cerrarModal(); await devRefrescar(d.poliza_id); toast('Devolución clasificada.');
});
ACC['dev-devuelto'] = el => {
  const d = devFila(el.dataset.id), quitar = d.credito === 'DEVUELTO';
  abrirModal(`${quitar ? 'Quitar la marca de devuelto' : 'Marcar como devuelto al asegurado'} — ${d.numero_poliza}`, `<form data-form="dev-devuelto" class="space-y-3 text-xs"><input type="hidden" name="id" value="${d.id}"><input type="hidden" name="devuelto" value="${quitar ? '0' : '1'}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Devolución del ${fmtFecha(d.fecha)} • ${fmtMonto(d.monto || 0, d.moneda)}</div>
    ${quitar ? '' : campo('fecha', 'Fecha en que se devolvió el dinero', { tipo: 'date', req: true, extra: `min="${d.fecha}" max="${getTodayISO()}"` })}
    ${campo('nota', quitar ? 'Motivo (mínimo 5 caracteres)' : 'Nota (opcional)', { req: quitar })}
    ${modalBtns(quitar ? 'Quitar marca' : 'Marcar devuelto')}</form>`);
};
FORMS['dev-devuelto'] = fd => conTarea('com-accion', async () => {
  const d = devFila(fd.get('id')), devuelto = fd.get('devuelto') === '1', nota = String(fd.get('nota') || '').trim(), fecha = fd.get('fecha') || null;
  if (devuelto && !fecha) throw new Error('Indique la fecha en que se devolvió el dinero.');
  if (!devuelto && nota.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('marcar_credito_devuelto', { p_id: d.id, p_devuelto: devuelto, p_fecha: devuelto ? fecha : null, p_nota: nota || null }));
  cerrarModal(); await devRefrescar(d.poliza_id); toast(devuelto ? 'Marcado como devuelto al asegurado.' : 'Marca quitada.');
});

// ---------- Ficha de póliza ----------
async function devCargarPoliza(id) {
  ui.devPol.set(id, 'cargando');
  try { const r = await q(sb.rpc('fn_devoluciones_poliza', { p_poliza: id })); ui.devPol.set(id, Array.isArray(r) ? r : []); }
  catch (e) { ui.devPol.set(id, { error: errMsg(e) }); }
  if (ui.modal && ui.fichaPolId === id && (ui.fichaTab === 'resumen' || ui.fichaTab === 'recibos')) { const p = S.polizas.find(x => x.id === id); if (p) modalFichaPoliza(p); }
}
function devDePoliza(id) {
  const c = ui.devPol.get(id);
  if (c === undefined) { ui.devPol.set(id, 'cargando'); setTimeout(() => devCargarPoliza(id), 0); return []; }
  return Array.isArray(c) ? c : [];
}
// Próximo pago: lo calcula la base (v3.39); aquí solo se muestra.
function bloqueProximoPago(p) {
  if (!cobroListo()) return '';
  const c = cobroDe(p);
  if (!(c.credito > 0 || c.cubierto || c.otro || c.situacion === 'REVISAR')) return '';
  return `<div class="sm:col-span-2 p-2 rounded-lg bg-orange-50 border border-orange-300 text-orange-950">Próximo pago (${fmtFecha(c.venc)}): <div class="inline-block align-top">${htmlCobro(p, c)}</div></div>`;
}
function devIntercalar(recibos, filas, devs) {
  const out = filas.map((h, i) => ({ f: String(recibos[i].vigencia_desde || ''), h }));
  devs.slice().sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))).forEach(d => {
    const monto = d.monto != null ? d.monto : d.prima;
    const h = `<tr class="bg-orange-50"><td class="px-2 py-1.5 text-center">−</td><td class="px-2 py-1.5"><span class="font-mono">${fmtFecha(d.fecha)}</span><div class="text-[10px] font-bold">Recibo de devolución • ${escapeHtml(DEV_TIPO[d.tipo] || 'por clasificar')}</div>${d.nota ? `<div class="text-[10px] text-slate-500">${escapeHtml(d.nota)}</div>` : ''}</td>
      <td class="px-2 py-1.5 text-right tabular-nums font-bold text-rose-700">${monto == null ? '—' : '−' + fmtMonto(monto, d.moneda)}</td><td class="px-2 py-1.5">${devChip(d.credito_situacion) || escapeHtml(d.estado === 'CONFIRMADA' ? 'En el reporte del INS' : d.estado === 'POR_CLASIFICAR' ? 'Por clasificar' : 'Registrada')}</td><td class="px-2 py-1.5 text-[10px] text-slate-500">${escapeHtml({ REPORTE: 'Reporte de comisiones', CONDICIONES: 'Condiciones', MANUAL: 'Registro manual' }[d.origen] || '')}</td>
      <td class="px-2 py-1.5 text-right">${d.estado === 'REGISTRADA' ? devBtn('dev-anular', d.id, 'Anular', `data-pol="${ui.fichaPolId}"`) : ''}</td></tr>`;
    const i = out.findIndex(x => x.f > String(d.fecha));
    out.splice(i < 0 ? out.length : i, 0, { f: String(d.fecha), h });
  });
  return out.map(x => x.h);
}
ACC['dev-nueva'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id);
  const tipos = ['ENDOSO', 'LIQUIDACION_RT', 'CANCELACION', 'OTRO'].filter(k => k !== 'LIQUIDACION_RT' || devEsRT(p)).map(k => [k, DEV_TIPO[k]]);
  abrirModal(`Registrar devolución — ${p.numero_poliza}`, `<form data-form="dev-nueva" class="space-y-3 text-xs"><input type="hidden" name="poliza_id" value="${p.id}">
    ${selectCampo('tipo', 'Tipo', tipos, 'ENDOSO')}
    <div class="grid sm:grid-cols-2 gap-3">${campo('monto', `Monto devuelto (${p.moneda}, en positivo)`, { tipo: 'number', req: true, extra: 'step="0.01" min="0.01"' })}${campo('fecha', 'Fecha', { tipo: 'date', req: true, val: getTodayISO(), extra: `max="${getTodayISO()}"` })}</div>
    ${campo('nota', 'Nota (mínimo 5 caracteres)', { req: true })}${campo('referencia_ins', 'Referencia del INS (opcional)')}
    ${modalBtns('Registrar devolución')}</form>`);
};
FORMS['dev-nueva'] = fd => conTarea('sec', async () => {
  const p = { poliza_id: fd.get('poliza_id'), tipo: fd.get('tipo'), monto: Number(fd.get('monto')), fecha: fd.get('fecha') || null, nota: String(fd.get('nota') || '').trim(), referencia_ins: String(fd.get('referencia_ins') || '').trim() || null };
  if (!(p.monto > 0)) throw new Error('Escriba el monto devuelto en positivo.');
  if (p.nota.length < 5) throw new Error('La nota es obligatoria (mínimo 5 caracteres).');
  const pol = S.polizas.find(x => x.id === p.poliza_id) || {};
  const ok = await confirmarAccion({ titulo: 'Confirmar la devolución', boton: 'Registrar', filas: [['Póliza', escapeHtml(pol.numero_poliza || '')], ['Tipo', DEV_TIPO[p.tipo]], ['Monto', fmtMonto(p.monto, pol.moneda)], ['Fecha', fmtFecha(p.fecha)]], check: 'Confirmo que los datos de la devolución son correctos.' });
  if (!ok) return;
  await q(sb.rpc('registrar_devolucion', { p }));
  cerrarModal(); ui.devPol.delete(p.poliza_id); ui.comis.cargado = false; await refrescarVerif(); toast('Devolución registrada.');
  if (pol.id) modalFichaPoliza(pol);
});
ACC['dev-anular'] = el => {
  abrirModal('Anular devolución', `<form data-form="dev-anular" class="space-y-3 text-xs"><input type="hidden" name="id" value="${el.dataset.id}"><input type="hidden" name="pol" value="${el.dataset.pol}">
    <p>Solo se anula una devolución que aún no llega en el reporte del INS.</p>${campo('motivo', 'Motivo (mínimo 5 caracteres)', { req: true })}${modalBtns('Anular devolución')}</form>`);
};
FORMS['dev-anular'] = fd => conTarea('sec', async () => {
  const motivo = String(fd.get('motivo') || '').trim(); if (motivo.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('anular_devolucion', { p_id: fd.get('id'), p_motivo: motivo }));
  const id = fd.get('pol'), pol = S.polizas.find(x => x.id === id);
  cerrarModal(); ui.devPol.delete(id); ui.comis.cargado = false; await refrescarVerif(); toast('Devolución anulada.');
  if (pol) modalFichaPoliza(pol);
});

// ---------- Bien asegurado y datos anteriores ----------
const DEV_AUTO = [['marca', 'Marca'], ['modelo', 'Modelo'], ['placa', 'Placa'], ['anio', 'Año'], ['tipo_entidad', 'Tipo de entidad'], ['color', 'Color'], ['serie', 'Serie'], ['motor', 'Motor'], ['chasis', 'Chasis'], ['pasajeros', 'Pasajeros'], ['combustible', 'Combustible'],
  ['tipo_vehiculo', 'Tipo de vehículo'], ['via', 'Vía'], ['tipo_carga', 'Tipo de carga'], ['peso', 'Peso'], ['monto_asegurado', 'Valor asegurado'], ['forma_aseguramiento', 'Forma de aseguramiento'], ['clase_tarifaria', 'Clase tarifaria'], ['conductor', 'Conductor']];
function devTablaAuto(a, moneda) {
  const pares = DEV_AUTO.filter(([k]) => a[k] != null && a[k] !== '').map(([k, l]) => `<div><span class="text-slate-500">${l}:</span> <strong>${k === 'monto_asegurado' ? fmtMonto(a[k], moneda) : escapeHtml(a[k])}</strong></div>`).join('');
  const cob = (a.coberturas || []).map(c => `<li><span class="font-mono">${escapeHtml(c.codigo)}</span> ${escapeHtml(c.nombre)}${c.suma ? ' • ' + fmtMonto(c.suma, moneda) : ''}${c.deducible ? ' • ' + escapeHtml(c.deducible) : ''}</li>`).join('');
  return `<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">${pares}</div>${cob ? `<details><summary class="cursor-pointer font-bold">Coberturas (${a.coberturas.length})</summary><ul class="list-disc pl-4">${cob}</ul></details>` : ''}`;
}
function bloqueBienAsegurado(p) {
  return p.datos_auto ? `<div class="p-3 rounded-xl border border-slate-200 space-y-2"><div class="font-extrabold">🚗 Bien asegurado</div>${devTablaAuto(p.datos_auto, p.moneda)}</div>` : '';
}
function bloqueDatosAnteriores(a) {
  if (!a) return '';
  const sueltos = [['placa', 'Placa'], ['forma_pago', 'Forma de pago'], ['asegurado', 'Asegurado'], ['cedula', 'Identificación']].filter(([k]) => a[k]).map(([k, l]) => `<div>${l}: <strong>${escapeHtml(a[k])}</strong></div>`).join('');
  return `<details class="ml-1"><summary class="cursor-pointer text-slate-600">Datos anteriores</summary><div class="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1">${sueltos}${a.auto ? devTablaAuto(a.auto, 'CRC') : ''}</div></details>`;
}
