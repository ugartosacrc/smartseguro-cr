// =========================================================================
// VISTA FASE 5: CONCILIACIÓN DE COMISIONES DE LA ASEGURADORA (INS Y EXTENSIBLE)
// =========================================================================
// v4.6.0: arma el pago + los campos de la póliza SIN grabar (misma lógica que registrarPago), para las propuestas de pago.
function armarPagoParaPoliza(pol, { monto, fecha, referencia, origen }) {
  const ap = aplicarCobroAPoliza(pol, fecha, {});
  const payloadPago = {
    id: uid(), fecha_pago: fecha, monto, moneda: pol.moneda, referencia, origen,
    tipo_movimiento: ap.tipoMovimiento, numero_cuota: pol.numero_cuota, snapshot_previo: ap.snapshot,
    periodo_desde: ap.periodo ? ap.periodo.desde : null, periodo_hasta: ap.periodo ? ap.periodo.hasta : null
  };
  const campos = {
    fecha_vencimiento: ap.poliza.fecha_vencimiento, fecha_limite_pago: ap.poliza.fecha_limite_pago,
    vigencia_contrato_desde: ap.poliza.vigencia_contrato_desde, vigencia_contrato_hasta: ap.poliza.vigencia_contrato_hasta,
    mod_poliza: ap.poliza.mod_poliza, numero_cuota: ap.poliza.numero_cuota, tipo_movimiento: ap.poliza.tipo_movimiento, cancelada_manual: false
  };
  return { ap, payloadPago, campos };
}
// Clasifica los cobros por deducción que el reporte trae y el sistema no tiene:
//  · DEDUCCION_PROPUESTA: hay un período pendiente → se propone el pago (período = el siguiente pendiente de la póliza).
//  · POSIBLE_COBRO_DOBLE: el período de esa fecha ya está cubierto en el sistema (pago anterior a la ventana del vencimiento pendiente).
//  · COBRO_SIN_PERIODO: la póliza no tiene un período pendiente (cancelada, sin vencimiento, etc.): se muestra para revisión, sin propuesta.
function proponerPagosDeduccion(items, v) {
  let propuestas = 0, revisar = 0;
  const cand = items.filter(i => i.escenario === 'FALTA_PAGO_SISTEMA' && i.poliza && i.pagoReintNeto > 0 && (i.poliza.forma_pago === 'Deducción' || i.lineas.some(l => l.frecPago === 'D')));
  for (const i0 of cand) {
    const polBase = S.polizas.find(p => p.id === i0.poliza.id) || i0.poliza;
    // v4.6.2: cada recibo/cuota del reporte es un registro aparte con su propio período (agrupar todo perdería los períodos incumplidos).
    const porRecibo = new Map();
    i0.lineas.forEach(l => { const k = String(l.recibo || [...(i0.recibos || [])][0] || ''); if (!porRecibo.has(k)) porRecibo.set(k, []); porRecibo.get(k).push(l); });
    const grupos = [...porRecibo.entries()].map(([rc, ls]) => ({
      rc, ls, neto: roundMoney(ls.reduce((a, l) => a + l.pagoReint, 0)),
      cobros: roundMoney(ls.reduce((a, l) => a + (l.pagoReint > 0 ? l.pagoReint : 0), 0)),
      deducciones: roundMoney(ls.reduce((a, l) => a + (l.pagoReint < 0 ? -l.pagoReint : 0), 0)),
      fecha: ls.map(l => l.fechaMov).filter(Boolean).sort().pop() || ''
    })).filter(g => g.neto !== 0)
      .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || a.rc.localeCompare(b.rc, undefined, { numeric: true }));
    let polCursor = polBase;   // cada propuesta aplicada avanza el período pendiente de la siguiente
    let usado = false;
    for (const g of grupos) {
      const it = !usado ? i0 : { ...i0, key: `${i0.key}|${g.rc || 'SR'}`, indicadores: new Set(i0.indicadores), propuesta: null };
      if (usado) items.push(it);
      usado = true;
      it.recibos = new Set(g.rc ? [g.rc] : []); it.lineas = g.ls; it.pagoReintNeto = g.neto; it.totalCobros = g.cobros; it.totalDeducciones = g.deducciones;
      it.fechaMovimiento = g.fecha || i0.fechaMovimiento; it.recibo = g.rc || null; it.periodoOrigen = 'SIGUIENTE_PENDIENTE';
      if (g.neto < 0) { it.escenario = 'DEDUCCION_CANCELACION'; it.estadoResolucion = 'PENDIENTE'; it.nota = `Deducción/ajuste del recibo ${g.rc || '—'} (${fmtMonto(g.neto, it.moneda)}).`; continue; }
      const fecha = it.fechaMovimiento || v.hasta;
      const neta = roundMoney(g.ls.reduce((a, l) => a + (l.pagoReint > 0 ? Number(l.prima || 0) : 0), 0));
      const monto = roundMoney(neta > 0 ? neta * (tarifaEfectiva(polBase.linea_id).iva ? 1.13 : 1) : Number(polBase.prima_total || 0));
      const ref = `DED-${g.rc || 'INS'}-${String(i0.numeroPoliza).slice(-9)}`;
      if (S.refsPoliza.has(`${polBase.id}|${ref}`)) continue;   // ya registrado antes: lo cruza el motor normal
      let arm = null, motivo = '';
      if (!(monto > 0)) motivo = 'No se pudo determinar el monto cobrado (el reporte no trae prima).';
      else if (!polCursor.fecha_vencimiento) motivo = 'La póliza no tiene fecha de vencimiento: no hay período pendiente.';
      else { try { arm = armarPagoParaPoliza(polCursor, { monto, fecha, referencia: ref, origen: 'EXTERNO' }); } catch (e) { motivo = errMsg(e); } }
      if (arm && arm.ap.historico) { it.escenario = 'POSIBLE_COBRO_DOBLE'; it.nota = `Período ya cubierto — revisar: el recibo ${g.rc || '—'} trae un cobro por deducción del ${fmtFecha(fecha)}, pero el sistema ya tiene pagado ese período (vence ${fmtFecha(polCursor.fecha_vencimiento)}). La aseguradora desactiva el recibo al pagarse, así que debería ser un error de captura o de la propia aseguradora: verifícalo con ella.`; revisar++; continue; }
      if (!arm || !arm.ap.periodo) { it.escenario = 'COBRO_SIN_PERIODO'; it.nota = `Cobro sin período pendiente (recibo ${g.rc || '—'}): ${motivo || 'la póliza no tiene un período por cobrar.'}${(() => { try { const e = calcularCicloVida(polBase, getTodayISO()).estado; return e && e !== 'Vigente' ? ` La póliza figura como ${e} (inactiva) en el sistema.` : ''; } catch (_) { return ''; } })()} Revisa si la póliza se omitió de la lista de vencimientos con que se armó la cartera.`; revisar++; continue; }
      it.escenario = 'DEDUCCION_PROPUESTA';
      it.propuesta = { pagoPayload: arm.payloadPago, polizaCampos: arm.campos, baseVencimiento: polCursor.fecha_vencimiento, periodo: arm.ap.periodo, monto, tipo: arm.ap.tipoMovimiento, recibo: g.rc || null };
      it.nota = `Propuesta (recibo ${g.rc || '—'}): registrar pago por deducción de ${fmtMonto(monto, polBase.moneda)} (período ${fmtFecha(arm.ap.periodo.desde)} → ${fmtFecha(arm.ap.periodo.hasta)}), con la comisión del INS ${fmtMonto(g.neto, it.moneda)}. Nuevo vencimiento: ${fmtFecha(arm.campos.fecha_vencimiento)}.`;
      polCursor = { ...polCursor, ...arm.campos };
      propuestas++;
    }
  }
  return { propuestas, revisar };
}
ARCHIVOS['comisiones-ins'] = async files => {
  let todasLineas = [];
  const nombres = [];
  for (const f of files) {
    const wb = await leerLibro(f);
    for (const sh of wb.SheetNames) {
      const { filas } = leerHojaFilas(wb, sh);
      if (filas.length) {
        todasLineas = todasLineas.concat(parseReporteComisionesINS(filas));
      }
    }
    nombres.push(f.name);
  }
  if (!todasLineas.length) throw new Error('No se encontraron registros válidos con PAGO_REINT / POLIZA en los archivos.');
  const avisos = [];
  const agentes = [...new Set(todasLineas.map(l => l.agenteIns).filter(Boolean))];
  const soc = (S.cat.sociedades || []).find(x => x.id === S.sociedadId);
  const codSoc = soc && soc.codigo_interno_ins ? String(soc.codigo_interno_ins).trim() : '';
  if (!codSoc) avisos.push(`La sociedad no tiene "código interno INS" configurado; el reporte trae el agente ${agentes.join(', ') || '—'}.`);
  else { const ajenos = agentes.filter(a => a !== codSoc); if (ajenos.length) avisos.push(`El reporte incluye código(s) de agente INS ${ajenos.join(', ')} distinto(s) al de la sociedad (${codSoc}).`); }
  const noReconocidas = todasLineas.filter(l => l.tipoPoliza === 'DESCONOCIDO').length;
  if (noReconocidas) avisos.push(`${noReconocidas} línea(s) con formato de póliza no reconocido.`);
  todasLineas.forEach(l => (l.avisos || []).forEach(a => avisos.push(`Fila ${l.fila}: ${a}`)));
  const v = ventanaQuincenaINS(todasLineas);
  const pagosTodos = pagVisibles();
  const pagosVentana = pagosTodos.filter(p => p.fecha_pago >= v.desde && p.fecha_pago <= v.hasta);
  let items = conciliarReporteComisionesINS(todasLineas, polVisibles(), pagosVentana, pagosTodos);
  // v4.6.0: las pólizas por deducción de planilla no pasan por el cajero; el reporte de comisiones es la prueba del cobro.
  // Ya NO se registran solas al cargar: se generan PROPUESTAS de pago que el usuario confirma (en bloque o una por una) en la bandeja.
  const resumenProp = proponerPagosDeduccion(items, v);
  if (resumenProp.propuestas) avisos.unshift(`${resumenProp.propuestas} pago(s) por deducción propuestos: confírmalos o descártalos en la bandeja «Propuestas de pago».`);
  if (resumenProp.revisar) avisos.unshift(`${resumenProp.revisar} cobro(s) por deducción para revisar (posible cobro doble o sin período pendiente).`);
  let saldoPrevio = [];
  try { saldoPrevio = await fetchAll('v_saldo_comisiones_quincena', x => S.sociedadId ? x.eq('sociedad_id', S.sociedadId) : x); } catch (_) { saldoPrevio = []; }
  ui.concCom = { archivo: nombres.join(' + '), periodo: `${fmtFecha(v.desde)} – ${fmtFecha(v.hasta)}`, ventana: v, avisos, items, subTab: 'TODOS', saldoPrevio };
  S.vista = 'conciliacion_comisiones';
  toast(`${todasLineas.length} líneas leídas y agrupadas en ${items.length} registros de conciliación.`, 'info');
};

VISTAS.conciliacion_comisiones = () => {
  const cc = ui.concCom;
  if (!cc) {
    return `<div class="space-y-4">
      ${cabecera('Conciliación de Comisiones de la Aseguradora', 'Agrupa por (N° Póliza, Moneda) sobre PAGO_REINT, interpreta fechas AAAAMMDD e INDICADOR (cobros vs. deducciones/cancelaciones) manteniendo CRC y USD separados.', btnAyuda('conciliacion'))}
      <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <p class="text-sm text-slate-600">Carga uno o varios reportes quincenales de comisiones del INS (<code>COMISIONES I Q</code> / <code>II Q .xlsx</code>) para iniciar el cruce.</p>
        <input type="file" multiple data-file="comisiones-ins" accept=".xlsx,.xls" class="text-xs">
      </div></div>`;
  }

  let brutoCRC = 0, dedCRC = 0, netoCRC = 0, brutoUSD = 0, dedUSD = 0, netoUSD = 0;
  cc.items.forEach(it => {
    if (it.escenario === 'FALTA_REPORTE_ASEG') return;
    if (it.moneda === 'USD') {
      brutoUSD = roundMoney(brutoUSD + it.totalCobros);
      dedUSD = roundMoney(dedUSD + it.totalDeducciones);
      netoUSD = roundMoney(netoUSD + it.pagoReintNeto);
    } else {
      brutoCRC = roundMoney(brutoCRC + it.totalCobros);
      dedCRC = roundMoney(dedCRC + it.totalDeducciones);
      netoCRC = roundMoney(netoCRC + it.pagoReintNeto);
    }
  });

  const sub = cc.subTab || 'TODOS';
  const tabs = [
    ['TODOS', `Todos (${cc.items.length})`],
    ['CUADRADO', `✅ Cuadrados (${cc.items.filter(x => x.escenario === 'CUADRADO').length}${cc.items.some(x => x.ajusteAuto) ? `, ${cc.items.filter(x => x.ajusteAuto).length} con ajuste` : ''})`],
    ['DIFERENCIA_MONTO', `⚖️ Diferencia Monto (${cc.items.filter(x => x.escenario === 'DIFERENCIA_MONTO').length})`],
    ['DEDUCCION_CANCELACION', `🔻 Deducciones / Cancelación (${cc.items.filter(x => x.escenario === 'DEDUCCION_CANCELACION').length})`],
    ['DEDUCCION_PROPUESTA', `🧾 Propuestas de pago (${cc.items.filter(x => x.escenario === 'DEDUCCION_PROPUESTA').length})`],
    ['REVISAR_DED', `⚠️ Cobros a revisar (${cc.items.filter(x => ['POSIBLE_COBRO_DOBLE', 'COBRO_SIN_PERIODO'].includes(x.escenario)).length})`],
    ['FALTA_PAGO_SISTEMA', `📥 En INS / Sin Pago Sistema (${cc.items.filter(x => x.escenario === 'FALTA_PAGO_SISTEMA').length})`],
    ['FUERA_CARTERA', `🗂️ Fuera de la cartera cargada (${cc.items.filter(x => x.escenario === 'FUERA_CARTERA').length})`],
    ['FALTA_REPORTE_ASEG', `📤 En Sistema / No en INS (${cc.items.filter(x => x.escenario === 'FALTA_REPORTE_ASEG').length})`]
  ];
  const ccMon = F('ccMon', 'TODAS'), ccQ = normalizeTextKey(F('ccQ'));
  let filtrados = (sub === 'TODOS' ? cc.items : sub === 'REVISAR_DED' ? cc.items.filter(x => ['POSIBLE_COBRO_DOBLE', 'COBRO_SIN_PERIODO'].includes(x.escenario)) : cc.items.filter(x => x.escenario === sub)).filter(x => (ccMon === 'TODAS' || x.moneda === ccMon) && (!ccQ || normalizeTextKey(x.numeroPoliza + ' ' + (x.aseguradoReportado || '')).includes(ccQ)));
  filtrados = aplicarOrden('ccom', filtrados, {
    poliza: x => x.numeroPoliza, asegurado: x => x.aseguradoReportado || '', ind: x => x.indicadorTexto || '', ins: x => Number(x.pagoReintNeto || 0),
    sis: x => Number(x.comSistema || 0), dif: x => Math.abs(Number(x.diferencia || 0)), diag: x => x.nota || ''
  });
  const pg = paginar('conc-com', filtrados, 50);

  return `<div class="space-y-4">
    ${cabecera('Conciliación de Comisiones de la Aseguradora', `${escapeHtml(cc.archivo)} • Agrupado por póliza y moneda (CRC / USD separados) • Pagos del sistema: ${escapeHtml(cc.periodo || '')}`,
      `${buscador('ccQ', 'Buscar póliza o asegurado...')}<select data-in="ccMon" class="${SEL}"><option value="TODAS">CRC y USD</option><option value="CRC" ${ccMon === 'CRC' ? 'selected' : ''}>Solo CRC</option><option value="USD" ${ccMon === 'USD' ? 'selected' : ''}>Solo USD</option></select><input type="file" multiple data-file="comisiones-ins" accept=".xlsx,.xls" class="text-xs">`)}
    <div class="flex flex-wrap items-center gap-2"><button data-act="ccom-guardar" data-e="EN_REVISION" class="px-3.5 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">💾 Guardar borrador</button><button data-act="ccom-guardar" data-e="CERRADA" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">🔒 Cerrar conciliación y marcar pagos conciliados</button><span class="text-[11px] text-slate-500">${cc.guardadaId ? `Guardada (${escapeHtml(cc.guardadaEstado || '')}).` : 'Aún no guardada en la base de datos.'} Cerrar exige que no queden registros pendientes.</span></div>
    ${(cc.avisos || []).length ? `<ul class="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 list-disc pl-7">${cc.avisos.slice(0, 8).map(a => `<li>${escapeHtml(a)}</li>`).join('')}${cc.avisos.length > 8 ? `<li>… y ${cc.avisos.length - 8} avisos más</li>` : ''}</ul>` : ''}

    <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div class="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm text-xs space-y-1">
        <div class="font-extrabold uppercase text-emerald-900">🇨🇷 Liquidación Comisiones Colones (CRC — LOC 01)</div>
        <div class="flex justify-between"><span>Cobros positivos (PAGO_REINT &gt; 0):</span><strong class="tabular-nums">${fmtMonto(brutoCRC, 'CRC')}</strong></div>
        <div class="flex justify-between text-rose-700"><span>Deducciones / Cancelaciones (INDICADOR):</span><strong class="tabular-nums">−${fmtMonto(dedCRC, 'CRC')}</strong></div>
        <div class="pt-1 border-t flex justify-between text-sm font-black text-emerald-800"><span>Comisión Bruta Neta a Liquidar (CRC):</span><span class="tabular-nums">${fmtMonto(netoCRC, 'CRC')}</span></div>
      </div>
      <div class="bg-white rounded-2xl border border-teal-200 p-4 shadow-sm text-xs space-y-1">
        <div class="font-extrabold uppercase text-teal-900">🇺🇸 Liquidación Comisiones Dólares (USD — LOC 02)</div>
        <div class="flex justify-between"><span>Cobros positivos (PAGO_REINT &gt; 0):</span><strong class="tabular-nums">${fmtMonto(brutoUSD, 'USD')}</strong></div>
        <div class="flex justify-between text-rose-700"><span>Deducciones / Cancelaciones (INDICADOR):</span><strong class="tabular-nums">−${fmtMonto(dedUSD, 'USD')}</strong></div>
        <div class="pt-1 border-t flex justify-between text-sm font-black text-teal-800"><span>Comisión Bruta Neta a Liquidar (USD):</span><span class="tabular-nums">${fmtMonto(netoUSD, 'USD')}</span></div>
      </div>
    </div>

    ${sub === 'FALTA_REPORTE_ASEG' ? (() => { const hoyC = getTodayISO(); const por = m => cc.items.filter(x => x.escenario === 'FALTA_REPORTE_ASEG' && x.moneda === m); const resumen = m => { const l = por(m); const tot = roundMoney(l.reduce((a, x) => a + Number(x.comSistema || 0), 0)); const viejo = l.reduce((a, x) => Math.max(a, x.fechaMovimiento ? diffDaysISO(x.fechaMovimiento, hoyC) : 0), 0); return `<div class="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs"><div class="font-extrabold text-amber-900 uppercase">Comisión esperada no pagada por la aseguradora (${m})</div><div class="text-base font-black tabular-nums">${fmtMonto(tot, m)}</div><div class="text-[11px] text-amber-900">${l.length} pago(s) • el más antiguo hace ${viejo} día(s)</div></div>`; }; return `<div class="grid grid-cols-1 md:grid-cols-2 gap-3">${resumen('CRC')}${resumen('USD')}</div>`; })() : ''}
    ${resumenIntermediariosCC(cc)}
    ${tarjetaLlenadoPct(cc)}
    ${(() => { const pp = cc.items.filter(x => x.escenario === 'DEDUCCION_PROPUESTA'), pend = pp.filter(x => x.estadoResolucion === 'PENDIENTE'); return pp.length ? `<div class="bg-cyan-50 border border-cyan-300 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-900"><div><strong>🧾 ${pp.length} propuesta(s) de pago por deducción</strong> — ${pp.filter(x => x.estadoResolucion === 'CONFIRMADO').length} confirmadas, ${pp.filter(x => x.estadoResolucion === 'DESCARTADO').length} descartadas, ${pend.length} pendientes. Se registran recién al cerrar la conciliación.</div>${pend.length ? `<div class="flex gap-2"><button data-act="ccom-confirmar-todas" class="px-3 py-2 rounded-xl bg-cyan-800 text-white font-extrabold">✓ Confirmar las ${pend.length} pendientes</button><button data-act="ccom-descartar-todas" class="px-3 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-extrabold">Descartar pendientes</button></div>` : ''}</div>` : ''; })()}
    <div class="flex flex-wrap gap-1.5">${tabs.map(([id, lbl]) => `<button data-act="ccom-tab" data-t="${id}" class="px-3 py-1.5 rounded-xl text-xs font-extrabold ${sub === id ? 'bg-[#0b2545] text-white' : 'bg-white border border-slate-200 text-slate-700'}">${lbl}</button>`).join('')}</div>

    ${ccBarraMasiva(filtrados)}
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">
      <table class="w-full text-left text-xs">
        ${thSort('ccom', [ccCasillaTodos(filtrados), { k: 'poliza', l: 'Póliza / Moneda' }, { k: 'asegurado', l: 'Asegurado / Intermediario' }, { k: 'ind', l: 'Indicador / Fecha' }, { k: 'ins', l: 'INS PAGO_REINT', right: true }, { k: 'sis', l: 'Sistema Bruta', right: true }, { k: 'dif', l: 'Diferencia', right: true }, { k: 'diag', l: 'Diagnóstico' }, '>Revisión Usuario'])}
        <tbody class="divide-y divide-slate-100">
          ${pg.filas.length ? pg.filas.map(it => {
            const pol = it.poliza;
            const cliNom = pol ? (clienteDe(pol).nombre || it.aseguradoReportado) : it.aseguradoReportado;
            const intNom = pol ? ownerNombre(pol.owner_id) : '—';
            let accion = '';
            if (it.estadoResolucion !== 'PENDIENTE' && it.escenario !== 'FUERA_CARTERA') {
              accion = `<span class="px-2 py-0.5 rounded-full ${it.estadoResolucion === 'DESCARTADO' ? 'bg-slate-200 text-slate-700' : 'bg-emerald-100 text-emerald-900'} text-[10px] font-bold">✓ ${escapeHtml(it.estadoResolucion)}</span>${['CONFIRMADO', 'DESCARTADO', 'OMITIDO'].includes(it.estadoResolucion) ? ` <button data-act="ccom-deshacer" data-k="${escapeHtml(it.key)}" class="px-2 py-0.5 rounded-lg bg-white border border-slate-300 text-[10px] font-bold">↩ Deshacer</button>` : ''}`;
            } else if (it.escenario === 'FUERA_CARTERA') {
              accion = esAdmin() ? `<button data-act="ccom-crear-fuera" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-cyan-800 text-white text-[11px] font-bold">➕ Crear póliza</button>` : '<span class="text-[10px] text-slate-500">Solo el administrador puede crearla</span>';
            } else if (it.escenario === 'DEDUCCION_PROPUESTA') {
              accion = `<button data-act="ccom-confirmar" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-cyan-800 text-white text-[11px] font-bold">✓ Confirmar</button> <button data-act="ccom-descartar" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold">Descartar</button>`;
            } else if (it.escenario === 'POSIBLE_COBRO_DOBLE' || it.escenario === 'COBRO_SIN_PERIODO') {
              accion = `<button data-act="ccom-omitir" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-bold">✓ Revisado</button> <button data-act="ccom-reclamo" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold">Reclamar INS</button>`;
            } else if (it.escenario === 'DIFERENCIA_MONTO' && it.pagosPol.length) {
              accion = `<button data-act="ccom-aprobar-dif" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold">✓ Aprobar monto INS</button>`;
            } else if (it.escenario === 'DEDUCCION_CANCELACION') {
              accion = `${pol && !pol.cancelada_manual ? `<button data-act="pol-cancelar" data-id="${pol.id}" class="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold mb-1">Cancelar póliza</button> ` : ''}<button data-act="ccom-marcar-rev" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-slate-800 text-white text-[11px] font-bold">✓ Rebajo aplicado</button>`;
            } else if (it.escenario === 'FALTA_PAGO_SISTEMA' && pol) {
              accion = `<button data-act="cobro" data-id="${pol.id}" class="px-2.5 py-1 rounded-lg bg-cyan-800 text-white text-[11px] font-bold">💳 Registrar pago</button>`;
            } else if (it.escenario === 'FALTA_REPORTE_ASEG') {
              accion = `<button data-act="ccom-reclamo" data-k="${escapeHtml(it.key)}" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold">📋 Reclamar INS</button>`;
            }
            return `<tr class="hover:bg-slate-50">
              <td class="px-3 py-2.5">${ccCasilla(it)}</td>
              <td class="px-3 py-2.5 font-mono font-bold">${escapeHtml(it.numeroPoliza)} <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">${it.moneda}</span><div class="font-sans font-normal text-[10px] text-slate-500">${it.lineas.length} línea(s) agrupadas</div></td>
              <td class="px-3 py-2.5"><div class="font-bold">${escapeHtml(cliNom || '—')}</div><div class="text-[10px] text-slate-500">${escapeHtml(intNom)}</div></td>
              <td class="px-3 py-2.5"><span class="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold">${escapeHtml(it.indicadorTexto || '—')}</span><div class="font-mono text-[10px] text-slate-500 mt-0.5">${fmtFecha(it.fechaMovimiento)}</div></td>
              <td class="px-3 py-2.5 text-right tabular-nums font-extrabold ${it.pagoReintNeto < 0 ? 'text-rose-700' : 'text-slate-900'}">${fmtMonto(it.pagoReintNeto, it.moneda)}</td>
              <td class="px-3 py-2.5 text-right tabular-nums">${fmtMonto(it.comSistema, it.moneda)}</td>
              <td class="px-3 py-2.5 text-right tabular-nums font-bold ${Math.abs(it.diferencia) > 1 ? 'text-amber-700' : 'text-emerald-700'}">${fmtMonto(it.diferencia, it.moneda)}</td>
              <td class="px-3 py-2.5 text-[11px] text-slate-700">${escapeHtml(it.nota)}${it.escenario === 'FALTA_REPORTE_ASEG' && it.fechaMovimiento ? ` <strong class="text-amber-700">(${diffDaysISO(it.fechaMovimiento, getTodayISO())} días)</strong>` : ''}</td>
              <td class="px-3 py-2.5 text-right whitespace-nowrap">${accion}</td>
            </tr>`;
          }).join('') : '<tr><td colspan="9" class="px-4 py-8 text-center text-slate-400">Sin registros en esta bandeja.</td></tr>'}
        </tbody>
      </table>${pg.nav}
    </div>
  </div>`;
};
ACC['ccom-tab'] = el => { ui.concCom.subTab = el.dataset.t; render(); };
// Persistencia de la conciliación (conciliaciones_comisiones / _detalle). Cerrar marca como conciliados los pagos cuadrados o aprobados.
ACC['ccom-guardar'] = el => conTarea('ccom-save', async () => {
  const cc = ui.concCom; if (!cc) return;
  const estado = el.dataset.e, ins = S.cat.aseguradoras.find(a => esAseguradoraINS(a)); if (!ins) throw new Error('No se encontró la aseguradora INS.');
  const pendientes = cc.items.filter(x => x.estadoResolucion === 'PENDIENTE').length;
  if (estado === 'CERRADA' && pendientes) throw new Error(`No se puede cerrar: quedan ${pendientes} registro(s) pendientes de resolver (propuestas sin confirmar o descartar incluidas).`);
  const tot = { CRC: { b: 0, d: 0, n: 0 }, USD: { b: 0, d: 0, n: 0 } };
  cc.items.forEach(it => { if (it.escenario === 'FALTA_REPORTE_ASEG') return; const t = tot[it.moneda === 'USD' ? 'USD' : 'CRC']; t.b = roundMoney(t.b + it.totalCobros); t.d = roundMoney(t.d + it.totalDeducciones); t.n = roundMoney(t.n + it.pagoReintNeto); });
  const fechaCorte = (cc.ventana && cc.ventana.hasta) || getTodayISO();
  const previas = await q(sb.from('conciliaciones_comisiones').select('id,estado').eq('sociedad_id', S.sociedadId).eq('archivo_nombre', cc.archivo).eq('fecha_corte', fechaCorte));
  if (previas.some(x => x.estado === 'CERRADA')) throw new Error('Esta conciliación (mismo archivo y corte) ya fue cerrada.');
  const cab = { sociedad_id: S.sociedadId, aseguradora_id: ins.id, archivo_nombre: cc.archivo, periodo_corte: cc.periodo || null, fecha_corte: fechaCorte, estado: 'EN_REVISION',
    total_bruto_crc: tot.CRC.b, total_deducciones_crc: tot.CRC.d, total_neto_crc: tot.CRC.n, total_bruto_usd: tot.USD.b, total_deducciones_usd: tot.USD.d, total_neto_usd: tot.USD.n, usuario_id: S.perfil.id };
  let cid;
  if (previas.length) { cid = previas[0].id; await q(sb.from('conciliaciones_comisiones').update(cab).eq('id', cid)); await q(sb.from('conciliaciones_comisiones_detalle').delete().eq('conciliacion_id', cid)); }
  else { const r = await q(sb.from('conciliaciones_comisiones').insert([cab]).select('id')); cid = r[0].id; }
  const det = cc.items.map(it => {
    const pr = it.propuesta || null;
    return {
      conciliacion_id: cid, sociedad_id: S.sociedadId, owner_id: it.poliza ? it.poliza.owner_id : null, poliza_id: it.poliza ? it.poliza.id : null, numero_poliza: it.numeroPoliza, moneda: it.moneda === 'USD' ? 'USD' : 'CRC',
      indicador: it.indicadorTexto || null, fecha_movimiento: it.fechaMovimiento || null, pago_reint_neto: it.pagoReintNeto, comision_sistema: it.comSistema, diferencia: it.diferencia,
      escenario: it.escenario, estado_resolucion: it.estadoResolucion || 'PENDIENTE', recibo: [...(it.recibos || [])].join(',') || null,
      fecha_pagado: (it.lineas[0] && it.lineas[0].fechaPagado) || null, frecuencia_pago: (it.lineas[0] && it.lineas[0].frecPago) || null, pago_id: it.pagosPol && it.pagosPol[0] ? it.pagosPol[0].id : null,
      lineas_raw: it.lineas.map(l => ({ recibo: l.recibo, pagoReint: l.pagoReint, indicador: l.indicador, fechaPagado: l.fechaPagado, fila: l.fila })),
      pagos_ids: (it.pagosPol || []).map(pg => pg.id), ajuste_auto: !!it.ajusteAuto, pct_implicito: it.pctImplicito ?? null, pct_sistema: it.pctSistema ?? null,
      periodo_desde: pr ? pr.periodo.desde : null, periodo_hasta: pr ? pr.periodo.hasta : null, base_vencimiento: pr ? pr.baseVencimiento : null,
      pago_payload: pr ? pr.pagoPayload : null, poliza_campos: pr ? pr.polizaCampos : null, periodo_origen: it.periodoOrigen || null
    };
  });
  for (let i = 0; i < det.length; i += 200) await q(sb.from('conciliaciones_comisiones_detalle').insert(det.slice(i, i + 200)));
  cc.guardadaId = cid; cc.guardadaEstado = 'EN_REVISION';
  if (estado !== 'CERRADA') { toast('Borrador de conciliación guardado.'); return; }
  // v4.6.0: el cierre es UNA sola operación atómica en la base de datos (ajustes, pagos de propuestas, marcado, rebajos y cierre).
  const tc = (typeof tcVigente === 'function' && tcVigente().venta) || null;
  const { data, error } = await sb.rpc('cerrar_conciliacion_comisiones', { p_conciliacion_id: cid, p_tolerancia_crc: TOLERANCIA_COMISION_CRC, p_tc_venta: tc });
  if (error) throw new Error('No se cerró la conciliación (no se aplicó ningún cambio): ' + errMsg(error));
  cc.guardadaEstado = 'CERRADA'; cc.cerrada = true;
  await recargarTrasCierreConciliacion();
  const r = data || {};
  toast(`Conciliación cerrada: ${r.pagos_marcados || 0} pago(s) marcados como conciliados${r.pagos_creados ? `, ${r.pagos_creados} pago(s) por deducción registrados` : ''}${r.rebajos ? `, ${r.rebajos} rebajo(s) por ${fmtMonto(r.rebajos_bruto || 0, 'CRC')} aplicados` : ''}${r.rebajos_sin_intermediario ? ` (${r.rebajos_sin_intermediario} deducción(es) sin intermediario conocido no se rebajaron)` : ''}.`);
  render();
});
async function recargarTrasCierreConciliacion() {
  const f = x => S.sociedadId ? x.eq('sociedad_id', S.sociedadId) : x;
  try { S.saldos = await fetchAll('v_saldo_comisiones_quincena', f); } catch (_) { S.saldos = []; }
  S.polizas = S.sociedadId ? await fetchAll('polizas', f) : [];
  await recargarPagosEnMemoria();
  try {
    const refsRows = await fetchAll('pagos', f, 'poliza_id,referencia');
    S.refsAplicadas = new Set(refsRows.map(r => r.referencia)); S.refsPoliza = new Set(refsRows.map(r => `${r.poliza_id}|${r.referencia}`));
  } catch (_) {}
}
// Resumen por intermediario y moneda: comisión del corte, rebajos y neto; el saldo negativo se arrastra al corte siguiente.
// v4.6.2: llenado único de % de comisión (opción B). Del Reporte de Comisiones (INS): % implícito = PAGO_REINT / prima neta por cada cobro,
// agrupado por producto y por tipo (emisión / renovación). Solo se propone si el producto no tiene % definido y hay UN solo % claro
// (≥ 95 % de las filas coinciden con la moda, mínimo 10 filas). Los productos con dos o más % se listan para que los decida el SUPERADMIN.
function calcularLlenadoPct(items, { minFilas = 10, minCoincidencia = 0.95, tolerancia = 0.05 } = {}) {
  const acum = new Map();   // linea_id|CAMPO → { linea_id, campo, pcts: [] }
  (items || []).forEach(it => {
    const pol = it.poliza; if (!pol || !pol.linea_id) return;
    const campo = esTarifaEmision(pol) ? 'EMISION' : 'RENOVACION';
    (it.lineas || []).forEach(l => {
      if (!(l.pagoReint > 0) || !(l.prima > 0)) return;
      const k = `${pol.linea_id}|${campo}`;
      if (!acum.has(k)) acum.set(k, { linea_id: pol.linea_id, campo, pcts: [] });
      acum.get(k).pcts.push(roundMoney(l.pagoReint / l.prima * 100));
    });
  });
  const unicos = [], variados = [], pocos = [];
  acum.forEach(a => {
    const te = tarifaEfectiva(a.linea_id), actual = a.campo === 'EMISION' ? te.em : te.ren;
    if (actual !== null && actual !== undefined) return;   // ya definido: no se toca
    const n = a.pcts.length, orden = a.pcts.slice().sort((x, y) => x - y);
    let mejor = { c: 0, v: 0 };
    orden.forEach(v => { const c = orden.filter(x => Math.abs(x - v) <= tolerancia).length; if (c > mejor.c) mejor = { c, v }; });
    const pct = roundMoney(orden.filter(x => Math.abs(x - mejor.v) <= tolerancia).reduce((t, x) => t + x, 0) / mejor.c);
    const fila = { linea_id: a.linea_id, campo: a.campo, n, pct, coincidencia: mejor.c / n, minimo: orden[0], maximo: orden[n - 1] };
    if (n < minFilas) pocos.push(fila); else if (fila.coincidencia >= minCoincidencia) unicos.push(fila); else variados.push(fila);
  });
  return { unicos, variados, pocos };
}
ACC['ccom-llenar-pct'] = () => conTarea('ccom-llenar-pct', async () => {
  if (rol() !== 'SUPERADMIN') throw new Error('Solo el SUPERADMIN puede definir el % de comisión del catálogo.');
  const r = calcularLlenadoPct(ui.concCom.items); if (!r.unicos.length) throw new Error('No hay productos con un % único claro para llenar.');
  const porLinea = new Map();
  r.unicos.forEach(u => { if (!porLinea.has(u.linea_id)) porLinea.set(u.linea_id, {}); porLinea.get(u.linea_id)[u.campo] = u.pct; });
  let cambiados = 0;
  for (const [lineaId, o] of porLinea) {
    const { data, error } = await sb.rpc('definir_pct_linea', { p_linea_id: lineaId, p_pct_emision: o.EMISION ?? null, p_pct_renovacion: o.RENOVACION ?? null, p_rige_desde: '2000-01-01', p_motivo: 'Llenado único desde Reporte de Comisiones (INS)', p_solo_si_sin_definir: true, p_fuente: `Reporte de Comisiones (INS) ${ui.concCom.archivo || ''}`.trim() });
    if (error) throw new Error(errMsg(error));
    if (data && (data.emision_cambiada || data.renovacion_cambiada)) cambiados++;
  }
  S.cat.lineas = await fetchAll('lineas'); rebuildIndexes();
  await recalcularPorDefinir(null, { silencioso: true });
  toast(`% definido en ${cambiados} producto(s). Los pagos «por definir» se recalcularon. Vuelve a cargar el reporte para ver la conciliación con los % nuevos.`);
  render();
});
function tarjetaLlenadoPct(cc) {
  if (rol() !== 'SUPERADMIN') return '';
  const r = calcularLlenadoPct(cc.items); const total = r.unicos.length + r.variados.length + r.pocos.length; if (!total) return '';
  const nom = id => { const l = S.idx.lin.get(id); return l ? l.nombre : id; };
  const f = x => `<li><strong>${escapeHtml(nom(x.linea_id))}</strong> (${x.campo === 'EMISION' ? 'emisión' : 'renovación'}): ${x.pct}% — ${x.n} filas${x.coincidencia < 1 ? `, ${(x.coincidencia * 100).toFixed(0)}% coinciden (rango ${x.minimo}%–${x.maximo}%)` : ''}</li>`;
  return `<div class="bg-violet-50 border border-violet-300 rounded-2xl p-3 text-xs text-violet-950 space-y-2"><div class="flex flex-wrap items-center justify-between gap-2"><strong>🎯 % de comisión sin definir que este reporte permite llenar</strong>${r.unicos.length ? `<button data-act="ccom-llenar-pct" class="px-3 py-1.5 rounded-xl bg-violet-800 text-white text-[11px] font-extrabold">Llenar ${r.unicos.length} % único(s)</button>` : ''}</div>
    ${r.unicos.length ? `<div><div class="font-bold">Un solo % claro (se llenan, rigen desde siempre; luego puedes corregirlos):</div><ul class="list-disc pl-5">${r.unicos.map(f).join('')}</ul></div>` : ''}
    ${r.variados.length ? `<div><div class="font-bold text-amber-800">Con dos o más % (los decides tú, no se llenan solos):</div><ul class="list-disc pl-5">${r.variados.map(f).join('')}</ul></div>` : ''}
    ${r.pocos.length ? `<div><div class="font-bold text-slate-700">Con pocas filas (menos de 10; no alcanza para decidir):</div><ul class="list-disc pl-5">${r.pocos.map(f).join('')}</ul></div>` : ''}</div>`;
}
function resumenIntermediariosCC(cc) {
  const filas = new Map();
  const get = (owner, mon) => { const k = `${owner || '—'}|${mon}`; if (!filas.has(k)) filas.set(k, { owner, mon, cobros: 0, rebajos: 0 }); return filas.get(k); };
  cc.items.forEach(it => {
    if (!it.poliza || it.moneda === undefined) return;
    const mon = it.moneda === 'USD' ? 'USD' : 'CRC';
    if (it.escenario === 'DEDUCCION_CANCELACION' && it.pagoReintNeto < 0 && ['APROBADO', 'CANCELACION_REVISADA', 'RECLAMO_INS', 'PENDIENTE'].includes(it.estadoResolucion)) get(it.poliza.owner_id, mon).rebajos = roundMoney(get(it.poliza.owner_id, mon).rebajos + Math.abs(it.pagoReintNeto));
    else if (it.escenario === 'DEDUCCION_PROPUESTA' && it.estadoResolucion !== 'DESCARTADO') get(it.poliza.owner_id, mon).cobros = roundMoney(get(it.poliza.owner_id, mon).cobros + it.pagoReintNeto);
    else if (it.estadoResolucion === 'APROBADO' || it.escenario === 'CUADRADO') get(it.poliza.owner_id, mon).cobros = roundMoney(get(it.poliza.owner_id, mon).cobros + it.pagoReintNeto);
  });
  const prev = new Map(); // último saldo acumulado por intermediario/moneda de cortes anteriores
  (cc.saldoPrevio || []).slice().sort((a, b) => String(a.fecha_corte).localeCompare(String(b.fecha_corte))).forEach(r => { if (!cc.ventana || r.fecha_corte < cc.ventana.hasta) prev.set(`${r.owner_id}|${r.moneda}`, Number(r.saldo_acumulado || 0)); });
  const lista = [...filas.values()].filter(f => f.rebajos > 0 || (prev.get(`${f.owner}|${f.mon}`) || 0) < 0);
  prev.forEach((saldo, k) => { if (saldo < 0 && !filas.has(k)) { const [owner, mon] = k.split('|'); lista.push({ owner, mon, cobros: 0, rebajos: 0 }); } });
  if (!lista.length) return '';
  return `<div class="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm text-xs space-y-2"><div class="font-extrabold uppercase text-rose-900">🔻 Rebajos del corte por intermediario (se restan de la comisión bruta antes del % de administración)</div>
    <table class="w-full text-left"><thead><tr class="text-[10px] uppercase text-slate-500"><th class="py-1">Intermediario</th><th>Mon.</th><th class="text-right">Comisión bruta del corte</th><th class="text-right">Rebajos</th><th class="text-right">Saldo arrastrado previo</th><th class="text-right">Neto estimado (después de % admin.)</th></tr></thead><tbody class="divide-y divide-slate-100">
    ${lista.map(f => { const perf = S.idx.perf.get(f.owner) || {}; const adm = perf.vinculo === 'DIRECTO' ? 0 : (perf.pct_admin_cartera === null || perf.pct_admin_cartera === undefined ? 20 : Number(perf.pct_admin_cartera)); const previo = prev.get(`${f.owner}|${f.mon}`) || 0; const neto = roundMoney((f.cobros - f.rebajos) * (1 - adm / 100) + previo); return `<tr><td class="py-1 font-bold">${escapeHtml(ownerNombre(f.owner))}</td><td>${f.mon}</td><td class="text-right tabular-nums">${fmtMonto(f.cobros, f.mon)}</td><td class="text-right tabular-nums text-rose-700">−${fmtMonto(f.rebajos, f.mon)}</td><td class="text-right tabular-nums ${previo < 0 ? 'text-rose-700 font-bold' : ''}">${fmtMonto(previo, f.mon)}</td><td class="text-right tabular-nums font-extrabold ${neto < 0 ? 'text-rose-700' : 'text-emerald-800'}">${fmtMonto(neto, f.mon)}${neto < 0 ? '<div class="text-[10px] font-bold">saldo negativo: se arrastra al próximo corte</div>' : ''}</td></tr>`; }).join('')}
    </tbody></table><p class="text-[10px] text-slate-500">Cálculo informativo: (comisión bruta − rebajos) × (1 − % admin.) + saldo arrastrado. El detalle exacto queda en «rebajos_comision» al cerrar.</p></div>`;
}
ACC['ccom-confirmar'] = el => { const it = ui.concCom.items.find(x => x.key === el.dataset.k); if (it) it.estadoResolucion = 'CONFIRMADO'; render(); };
ACC['ccom-descartar'] = el => { const it = ui.concCom.items.find(x => x.key === el.dataset.k); if (it) it.estadoResolucion = 'DESCARTADO'; render(); };
ACC['ccom-omitir'] = el => { const it = ui.concCom.items.find(x => x.key === el.dataset.k); if (it) it.estadoResolucion = 'OMITIDO'; render(); toast('Marcado como revisado.', 'info'); };
ACC['ccom-deshacer'] = el => { const it = ui.concCom.items.find(x => x.key === el.dataset.k); if (it) it.estadoResolucion = 'PENDIENTE'; render(); };
ACC['ccom-confirmar-todas'] = () => { const l = ui.concCom.items.filter(x => x.escenario === 'DEDUCCION_PROPUESTA' && x.estadoResolucion === 'PENDIENTE'); l.forEach(x => { x.estadoResolucion = 'CONFIRMADO'; }); render(); toast(`${l.length} propuesta(s) confirmadas. Se registrarán al cerrar la conciliación.`, 'info'); };
ACC['ccom-descartar-todas'] = () => { const l = ui.concCom.items.filter(x => x.escenario === 'DEDUCCION_PROPUESTA' && x.estadoResolucion === 'PENDIENTE'); l.forEach(x => { x.estadoResolucion = 'DESCARTADO'; }); render(); toast(`${l.length} propuesta(s) descartadas.`, 'info'); };
ACC['ccom-crear-fuera'] = el => {
  if (!esAdmin()) return toast('Solo el administrador de la sociedad puede crear pólizas desde este listado.', 'error');
  const it = ui.concCom.items.find(x => x.key === el.dataset.k); if (!it) return;
  const l0 = it.lineas[0] || {}, ins = S.cat.aseguradoras.find(a => esAseguradoraINS(a));
  const primas = it.lineas.reduce((a, l) => a + (l.pagoReint > 0 ? Number(l.prima || 0) : 0), 0);
  modalPoliza(null, {
    aseguradora_id: ins ? ins.id : '', numero_poliza: it.numeroPoliza, moneda: it.moneda, cedula: l0.cedula || '', cli_nombre: it.aseguradoReportado || l0.asegurado || '',
    forma_pago: l0.formaPago || 'Mensual', tipo_movimiento: it.numeroPoliza.length === 16 && it.numeroPoliza.slice(-2) !== '00' ? 'Renovación' : 'Emisión',
    prima_total: primas > 0 ? roundMoney(primas * 1.13) : '', vigencia_contrato_desde: l0.vigDesde || '', vigencia_contrato_hasta: l0.vigHasta || '', fecha_emision: l0.fechaEmision || ''
  });
};
ACC['ccom-aprobar-dif'] = el => conTarea('ccom-dif', async () => {
  const it = ui.concCom.items.find(x => x.key === el.dataset.k);
  if (!it || !it.pagosPol.length) return;
  await aprobarComisionConciliada(it.pagosPol[0].id, it.pagoReintNeto);
  it.comSistema = it.pagoReintNeto;
  it.diferencia = 0;
  it.estadoResolucion = 'APROBADO';
  toast(`Comisión bruta actualizada a ${fmtMonto(it.pagoReintNeto, it.moneda)} bajo aprobación.`);
});
ACC['ccom-marcar-rev'] = el => {
  const it = ui.concCom.items.find(x => x.key === el.dataset.k);
  if (it) it.estadoResolucion = 'CANCELACION_REVISADA';
  render(); toast('Deducción/cancelación marcada como revisada.', 'info');
};
ACC['ccom-reclamo'] = el => {
  const it = ui.concCom.items.find(x => x.key === el.dataset.k);
  if (it) it.estadoResolucion = 'RECLAMO_INS';
  render(); toast('Marcado en bandeja de seguimiento/reclamo ante INS.', 'info');
};

