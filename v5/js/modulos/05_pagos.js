// =========================================================================
// VISTA: PAGOS Y COMISIONES
// =========================================================================
VISTAS.pagos = () => {
  const { mes, anio, y } = mesAnio(), corte = F('corte', 'TODO');
  const pagQ = normalizeTextKey(F('pagQ')), pagConc = F('pagConc', 'TODOS'), pagMon = F('pagMon', 'TODAS');
  // v4.3: «Para reclamo» revisa todos los meses; los demás filtros respetan el mes y el corte.
  const lista = pagVisibles().filter(p => pagConc === 'RECLAMO' || (String(p.fecha_pago).startsWith(`${anio}-${mes}`) && (corte === 'TODO' || (corte === '1' ? +p.fecha_pago.slice(8, 10) <= 15 : +p.fecha_pago.slice(8, 10) >= 16))))
    .filter(p => {
      const est = estadoComision(p);
      if ((pagConc === 'SI' || pagConc === 'PAGADA') && est !== 'PAGADA') return false;
      if ((pagConc === 'NO' || pagConc === 'ESPERA') && est === 'PAGADA') return false;
      if (pagConc === 'RECLAMO' && est !== 'RECLAMO') return false;
      if (pagMon !== 'TODAS' && p.moneda !== pagMon) return false;
      if (!pagQ) return true;
      const po = S.polizas.find(x => x.id === p.poliza_id) || {};
      return normalizeTextKey((po.numero_poliza || '') + ' ' + (clienteDe(po).nombre || '') + ' ' + (p.referencia || '')).includes(pagQ);
    }).sort((a, b) => String(b.fecha_pago).localeCompare(String(a.fecha_pago)));
  const polDe = id => S.polizas.find(x => x.id === id) || {};
  const tot = { CRC: { m: 0, n: 0, b: 0, f: 0 }, USD: { m: 0, n: 0, b: 0, f: 0 } };
  const filasCalc = lista.map(p => {
    const pol = polDe(p.poliza_id);
    if (esAsist()) {
      const t = tot[p.moneda] || tot.CRC;
      t.m = roundMoney(t.m + Number(p.monto || 0));
      return { p, pol, primaNeta: null, pctCom: null, comBruta: null, pctAdm: null, comFinal: null };
    }
    const est = comisionEstim(Number(p.monto || 0), { ...pol, tipo_movimiento: p.tipo_movimiento || pol.tipo_movimiento || 'Renovación', owner_id: p.owner_id || pol.owner_id });
    const primaNeta = p.prima_neta !== undefined && p.prima_neta !== null ? Number(p.prima_neta) : est.primaNeta;
    const pctCom = p.pct_comision !== undefined && p.pct_comision !== null ? Number(p.pct_comision) : est.pctComision;
    const comBruta = p.comision_bruta !== undefined && p.comision_bruta !== null ? Number(p.comision_bruta) : est.comisionBruta;
    const pctAdm = p.pct_admin !== undefined && p.pct_admin !== null ? Number(p.pct_admin) : est.pctAdmin;
    const comFinal = p.comision_final !== undefined && p.comision_final !== null ? Number(p.comision_final) : est.comisionFinal;
    const t = tot[p.moneda] || tot.CRC;
    t.m = roundMoney(t.m + Number(p.monto || 0)); t.n = roundMoney(t.n + primaNeta); t.b = roundMoney(t.b + comBruta); t.f = roundMoney(t.f + comFinal);
    return { p, pol, primaNeta, pctCom, comBruta, pctAdm, comFinal };
  });
  const filasOrd = aplicarOrden('pagos', filasCalc, {
    fecha: r => r.p.fecha_pago || '', poliza: r => r.pol.numero_poliza || '', mov: r => r.p.tipo_movimiento || '', monto: r => Number(r.p.monto || 0),
    neta: r => Number(r.primaNeta || 0), comb: r => Number(r.comBruta || 0), neto: r => Number(r.comFinal || 0), conc: r => r.p.conciliado_aseguradora ? 1 : 0
  });
  const pg = paginar('pagos', filasOrd, 50);
  ui._pagFiltrados = filasOrd.map(r => r.p.id);
  const tarj = m => `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"><div class="text-[10px] font-extrabold uppercase text-slate-500">Total Recaudado ${m}</div><div class="text-lg font-black tabular-nums">${fmtMonto(tot[m].m, m)}</div>${!esAsist() ? `<div class="text-[11px] text-slate-600 tabular-nums">Com. bruta ${fmtMonto(tot[m].b, m)} • <strong class="text-emerald-700">Neto intermediario ${fmtMonto(tot[m].f, m)}</strong></div>` : '<div class="text-[11px] text-slate-500">Vista operativa de recibos</div>'}</div>`;

  return `<div class="space-y-4">
    ${cabecera(esAsist() ? 'Recibos y Pagos Operativos' : 'Pagos y Liquidación de Comisiones (Cortes Quincenales INS)', esAsist() ? 'Registro operativo de recibos cobrados en cartera.' : 'Prima bruta → prima neta (s/13% IVA) → comisión bruta (MOD 00/1er año = Emisión) → neto intermediario (−% Admin. Cartera).',
      `${btnAyuda('pagos')}${selAgente()}${buscador('pagQ', 'Buscar póliza, asegurado o recibo...')}<select data-in="pagConc" class="${SEL}"><option value="TODOS">Comisión: todas</option><option value="ESPERA" ${['ESPERA', 'NO'].includes(pagConc) ? 'selected' : ''}>⏳ En espera</option><option value="RECLAMO" ${pagConc === 'RECLAMO' ? 'selected' : ''}>⚠️ Para reclamo (todos los meses)</option><option value="PAGADA" ${['PAGADA', 'SI'].includes(pagConc) ? 'selected' : ''}>✅ Pagada</option></select><select data-in="pagMon" class="${SEL}"><option value="TODAS">CRC y USD</option><option value="CRC" ${pagMon === 'CRC' ? 'selected' : ''}>Solo CRC</option><option value="USD" ${pagMon === 'USD' ? 'selected' : ''}>Solo USD</option></select><select data-in="mes" class="${SEL}">${MESES.map(([v, n]) => `<option value="${v}" ${mes === v ? 'selected' : ''}>${n}</option>`).join('')}</select><select data-in="anio" class="${SEL}">${[+y - 1, +y].map(a => `<option ${String(anio) === String(a) ? 'selected' : ''}>${a}</option>`).join('')}</select><select data-in="corte" class="${SEL}"><option value="TODO">Todo el mes</option><option value="1" ${corte === '1' ? 'selected' : ''}>Corte INS 1 (1 al 15)</option><option value="2" ${corte === '2' ? 'selected' : ''}>Corte INS 2 (16 a fin de mes)</option></select>`)}
    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${tarj('CRC')}${tarj('USD')}</div>
    ${!esAsist() && pagosPorDefinir().length ? avisoComisionesPorDefinir() : ''}
    ${!esAsist() ? barraComisiones(filasOrd) : ''}
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">
      ${esAsist() ? thSort('pagos', [{ k: 'fecha', l: 'Fecha pago' }, { k: 'poliza', l: 'Póliza / Asegurado' }, { k: 'mov', l: 'Mov. / Ref.' }, { k: 'monto', l: 'Monto Cobrado', right: true }]) : thSort('pagos', [{ k: 'fecha', l: 'Fecha pago' }, { k: 'poliza', l: 'Póliza / Asegurado' }, { k: 'mov', l: 'Mov. / Ref.' }, { k: 'monto', l: 'Prima bruta', right: true }, { k: 'neta', l: 'Prima neta', right: true }, { k: 'comb', l: 'Com. bruta', right: true }, { k: 'neto', l: 'Neto intermediario', right: true }, { k: 'conc', l: 'Conc.' }])}
      <tbody class="divide-y divide-slate-100">
      ${pg.filas.length ? pg.filas.map(({ p, pol, primaNeta, pctCom, comBruta, pctAdm, comFinal }) => `<tr class="hover:bg-slate-50"><td class="px-4 py-2.5 font-mono whitespace-nowrap">${!esAsist() ? `<input type="checkbox" data-act="pag-sel" data-id="${p.id}" ${ui.pagSel.has(p.id) ? 'checked' : ''} class="mr-2 align-middle">` : ''}${fmtFecha(p.fecha_pago)}</td><td class="px-4 py-2.5"><div class="font-mono font-bold">${escapeHtml(pol.numero_poliza || '')}</div><div class="text-[11px] text-slate-500">${mayusHtml(clienteDe(pol).nombre || '')}</div></td>
       <td class="px-4 py-2.5">${escapeHtml(p.tipo_movimiento || '')}<div class="text-[10px] text-slate-500 font-mono">${mayusHtml(p.referencia)} • ${p.origen}</div>${!esAsist() ? badgeComision(p) : ''}${insigniaDePago(p)}</td><td class="px-4 py-2.5 text-right tabular-nums font-bold">${fmtMonto(p.monto, p.moneda)}${chipCredito(p)}</td>
       ${!esAsist() ? `<td class="px-4 py-2.5 text-right tabular-nums">${fmtMonto(primaNeta, p.moneda)}</td>
       <td class="px-4 py-2.5 text-right tabular-nums">${fmtMonto(comBruta, p.moneda)}<div class="text-[10px] text-slate-500">${pctCom === null || pctCom === undefined ? '<span class="text-amber-700 font-bold" title="La línea no tiene % definido: la comisión queda en 0 hasta completarlo">por definir</span>' : pctCom + '%'}</div></td><td class="px-4 py-2.5 text-right tabular-nums font-bold ${p.comision_suspendida ? 'text-purple-700' : 'text-emerald-700'}">${fmtMonto(comFinal, p.moneda)}<div class="text-[10px] text-slate-500">${p.comision_suspendida ? 'Suspendida (En Traspaso)' : `−${pctAdm}% admin`}</div></td>
       <td class="px-4 py-2.5 text-right">${esAdmin() ? `<button data-act="pago-revertir" data-id="${p.id}" class="px-2 py-1 rounded-lg bg-rose-100 text-rose-800 text-[10px] font-bold">Revertir</button>` : ''}</td>` : ''}</tr>`).join('') : `<tr><td colspan="${esAsist() ? 4 : 8}" class="px-4 py-8 text-center text-slate-400">Sin pagos en el período.</td></tr>`}</tbody></table>${pg.nav}</div></div>`;
};
const chipCredito = p => { const v = ui.verif.porPago.get(p.id); return v && Number(v.credito_aplicado) > 0 ? `<div class="text-[10px] font-bold text-orange-800">crédito aplicado ${fmtMonto(v.credito_aplicado, p.moneda)}</div>` : ''; };
// ===================== v4.3: CICLO DE LA COMISIÓN (EN ESPERA → PAGADA) =====================
// Fin de la quincena siguiente a la del pago: si el pago fue del 1 al 15 → último día del mes;
// del 16 en adelante → día 15 del mes siguiente. Pasada esa fecha sin pagarse, la comisión es «Para reclamo».
function finQuincenaSiguiente(fechaPago) {
  const d = Number(String(fechaPago).slice(8, 10));
  if (d <= 15) return addDaysISO(addMonthsISO(String(fechaPago).slice(0, 8) + '01', 1), -1);
  return addMonthsISO(String(fechaPago).slice(0, 8) + '15', 1);
}
function estadoComision(p) {
  if (p.conciliado_aseguradora) return 'PAGADA';
  if (p.comision_suspendida || !(Number(p.comision_bruta || 0) > 0)) return 'SIN';
  return getTodayISO() > finQuincenaSiguiente(p.fecha_pago) ? 'RECLAMO' : 'ESPERA';
}
function badgeComision(p) {
  const e = estadoComision(p);
  if (e === 'PAGADA') return `<div class="mt-0.5"><span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-bold" title="${escapeHtml((p.comision_pagada_origen || '') + ' ' + (p.comision_pagada_ref || ''))}">✅ Comisión pagada${p.comision_pagada_fecha ? ' ' + fmtFecha(p.comision_pagada_fecha) : ''}</span></div>`;
  if (e === 'RECLAMO') return `<div class="mt-0.5"><span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-900 text-[10px] font-bold">⚠️ Para reclamo (${diffDaysISO(p.fecha_pago, getTodayISO())} días)</span></div>`;
  if (e === 'ESPERA') return `<div class="mt-0.5"><span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">⏳ Comisión en espera</span></div>`;
  return '';
}
function barraComisiones(filas) {
  const sel = filas.filter(r => ui.pagSel.has(r.p.id));
  const selEspera = sel.filter(r => estadoComision(r.p) !== 'PAGADA' && estadoComision(r.p) !== 'SIN');
  const selPagadas = sel.filter(r => estadoComision(r.p) === 'PAGADA');
  const nRec = pagVisibles().filter(p => estadoComision(p) === 'RECLAMO').length;
  return `<div class="flex flex-wrap items-center gap-2 bg-white rounded-2xl border border-slate-200 px-3 py-2 shadow-sm text-xs">
    <label class="inline-flex items-center gap-1.5 font-bold text-slate-700"><input type="checkbox" data-act="pag-sel-todos" ${filas.length && filas.every(r => ui.pagSel.has(r.p.id)) ? 'checked' : ''}> Seleccionar todos (${filas.length})</label>
    <span class="text-slate-400">|</span><span class="font-bold">${sel.length} seleccionado(s)</span>
    <button data-act="com-pagada-abrir" ${selEspera.length ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl bg-emerald-700 text-white font-extrabold disabled:opacity-40">✅ Marcar comisión pagada (${selEspera.length})</button>
    ${esAdmin() ? `<button data-act="com-espera" ${selPagadas.length ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl border border-slate-300 font-bold disabled:opacity-40">↩ Volver a «En espera» (${selPagadas.length})</button>` : ''}
    <button data-act="com-reclamo-xlsx" class="ml-auto px-3 py-1.5 rounded-xl bg-rose-700 text-white font-extrabold">📋 Reporte de reclamo (${nRec})</button>
  </div>`;
}
ACC['pag-sel'] = el => { if (el.checked) ui.pagSel.add(el.dataset.id); else ui.pagSel.delete(el.dataset.id); render(); };
ACC['pag-sel-todos'] = el => {
  const ids = [...document.querySelectorAll('[data-act="pag-sel"]')].map(x => x.dataset.id);
  // Toda la lista filtrada (no solo la página visible): se recalcula desde la vista.
  const todos = ui._pagFiltrados || ids;
  todos.forEach(id => { if (el.checked) ui.pagSel.add(id); else ui.pagSel.delete(id); });
  render();
};
ACC['com-pagada-abrir'] = () => {
  const ids = [...ui.pagSel].filter(id => { const p = S.pagos.find(x => x.id === id); return p && !['PAGADA', 'SIN'].includes(estadoComision(p)); });
  const tot = { CRC: 0, USD: 0 }; ids.forEach(id => { const p = S.pagos.find(x => x.id === id); tot[p.moneda === 'USD' ? 'USD' : 'CRC'] += Number(p.comision_final || 0); });
  abrirModal('Marcar comisión pagada', `<form data-form="com-pagada" class="space-y-3 text-xs">
    <p>${ids.length} pago(s) seleccionados. Comisión neta: <strong>${fmtMonto(roundMoney(tot.CRC), 'CRC')}</strong> • <strong>${fmtMonto(roundMoney(tot.USD), 'USD')}</strong> (monedas separadas).</p>
    <div class="grid grid-cols-2 gap-3">${campo('fecha', 'Fecha en que la aseguradora pagó', { req: true, tipo: 'date', val: getTodayISO() })}${campo('referencia', 'Referencia de la liquidación (N.º, quincena, transferencia)', { req: true })}</div>
    <input type="hidden" name="ids" value="${ids.join(',')}">
    <div class="flex justify-end gap-2"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">✅ Marcar pagada</button></div></form>`);
};
FORMS['com-pagada'] = fd => conTarea('com-pagada', async () => {
  const ids = String(fd.get('ids') || '').split(',').filter(Boolean); if (!ids.length) throw new Error('No hay pagos seleccionados.');
  const fecha = fd.get('fecha'), ref = String(fd.get('referencia') || '').trim();
  let n = 0;
  for (let i = 0; i < ids.length; i += 200) { const { data, error } = await sb.rpc('marcar_comision_pagada', { p_pago_ids: ids.slice(i, i + 200), p_fecha: fecha, p_referencia: ref, p_origen: 'MANUAL' }); if (error) throw new Error(errMsg(error)); n += Number(data || 0); }
  ids.forEach(id => { const p = S.pagos.find(x => x.id === id); if (p) Object.assign(p, { conciliado_aseguradora: true, comision_pagada_fecha: fecha, comision_pagada_ref: ref, comision_pagada_origen: 'MANUAL', comision_pagada_por: S.perfil.id }); });
  ui.pagSel.clear(); cerrarModal(); toast(`${n} comisión(es) marcadas como pagadas.`);
});
ACC['com-espera'] = () => conTarea('com-espera', async () => {
  const ids = [...ui.pagSel].filter(id => { const p = S.pagos.find(x => x.id === id); return p && p.conciliado_aseguradora; });
  const { data, error } = await sb.rpc('desmarcar_comision_pagada', { p_pago_ids: ids }); if (error) throw new Error(errMsg(error));
  ids.forEach(id => { const p = S.pagos.find(x => x.id === id); if (p) Object.assign(p, { conciliado_aseguradora: false, comision_pagada_fecha: null, comision_pagada_ref: null, comision_pagada_origen: null, comision_pagada_por: null }); });
  ui.pagSel.clear(); toast(`${data || 0} comisión(es) devueltas a «En espera».`, 'info');
});
// Reporte de reclamo: comisiones en espera pasada la quincena siguiente, por aseguradora y moneda (sin mezclar CRC/USD).
ACC['com-reclamo-xlsx'] = () => {
  const lista = pagVisibles().filter(p => estadoComision(p) === 'RECLAMO').sort((a, b) => String(a.fecha_pago).localeCompare(String(b.fecha_pago)));
  if (!lista.length) { toast('No hay comisiones pendientes para reclamar.', 'info'); return; }
  const wb = XLSX.utils.book_new(), resumen = [];
  const grupos = new Map();
  lista.forEach(p => { const pol = S.polizas.find(x => x.id === p.poliza_id) || {}; const k = `${asegNombre(pol.aseguradora_id)}|${p.moneda === 'USD' ? 'USD' : 'CRC'}`; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push({ p, pol }); });
  for (const [k, filas] of grupos) {
    const [aseg, mon] = k.split('|');
    const datos = filas.map(({ p, pol }) => ({
      'Fecha pago cliente': fmtFecha(p.fecha_pago), 'Quincena límite': fmtFecha(finQuincenaSiguiente(p.fecha_pago)), 'Días': diffDaysISO(p.fecha_pago, getTodayISO()),
      'N.º póliza': pol.numero_poliza || '', 'Asegurado': clienteDe(pol).nombre || '', 'Cédula': clienteDe(pol).cedula || '', 'Producto': lineaNombre(pol.linea_id), 'Recibo': p.referencia || '',
      'Movimiento': p.tipo_movimiento || '', 'Moneda': mon, 'Prima cobrada': Number(p.monto || 0), 'Prima neta': Number(p.prima_neta || 0), '% comisión': Number(p.pct_comision || 0), 'Comisión bruta reclamada': Number(p.comision_bruta || 0), 'Intermediario': ownerNombre(p.owner_id)
    }));
    const total = roundMoney(filas.reduce((a, r) => a + Number(r.p.comision_bruta || 0), 0));
    datos.push({ 'N.º póliza': 'TOTAL', 'Comisión bruta reclamada': total });
    resumen.push({ Aseguradora: aseg, Moneda: mon, Pagos: filas.length, 'Comisión bruta reclamada': total });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(datos), `${aseg.slice(0, 22)} ${mon}`.replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31));
  }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), 'Resumen');
  wb.SheetNames.unshift(wb.SheetNames.pop());
  const nombre = `Reclamo_comisiones_${(S.sociedad && S.sociedad.codigo_sugese) || 'sociedad'}_${getTodayISO()}.xlsx`;
  XLSX.writeFile(wb, nombre); toast(`Reporte de reclamo exportado: ${nombre}`);
  logActividad('EXPORTACION', `Exportó ${nombre}`);
};
ACC['pago-revertir'] = el => {
  const p = S.pagos.find(x => x.id === el.dataset.id); if (!p) return;
  abrirModal('Confirmar reversión de pago', `<div class="space-y-4 text-xs"><p>¿Revertir el pago <strong class="font-mono">${mayusHtml(p.referencia)}</strong>? La póliza volverá a su fecha de vencimiento anterior y el recibo quedará liberado.</p><div class="flex justify-end gap-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button data-act="pago-revertir-ok" data-id="${p.id}" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">Sí, revertir pago</button></div></div>`, 'max-w-md');
};
ACC['pago-revertir-ok'] = el => conTarea('rev', async () => { await revertirPago(S.pagos.find(p => p.id === el.dataset.id)); cerrarModal(); toast('Pago revertido.', 'info'); });

