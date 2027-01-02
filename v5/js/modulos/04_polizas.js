// =========================================================================
// VISTA: MAESTRO DE PÓLIZAS (DEDUCCIÓN NO SE CANCELA AUTO + INACTIVAS EN HISTÓRICOS)
// =========================================================================
VISTAS.polizas = () => {
  const q = normalizeTextKey(F('pol')), estPol = F('polEst', 'VIGENTES'), hoy = getTodayISO(), verF = F('polVer', 'TODAS'), fpF = F('polFp', 'TODAS'), durF = F('polDur', 'TODAS');
  const cobF = F('polCobro', 'TODAS'), cfF = F('polConf', 'TODAS');
  const X = p => ({ c: clienteDe(p), life: calcularCicloVida(p, hoy), av: asegVisual(p.aseguradora_id), vDesde: p.vigencia_contrato_desde, vHasta: p.vigencia_contrato_hasta });
  let lista = polVisibles().filter(p => {
    if (fpF !== 'TODAS' && (p.forma_pago || '') !== fpF) return false;
    if (durF !== 'TODAS' && (p.duracion || 'PERMANENTE') !== durF) return false;
    const life = calcularCicloVida(p, hoy);
    if (cobF !== 'TODAS') { const r = reciboActual(p); if (cobF === 'SIN_RECIBOS') { if (r) return false; } else if (!r || r.estado_cobro !== cobF) return false; }
    if (cfF !== 'TODAS' && confianzaPoliza(p) !== cfF) return false;
    if (verF === 'VERIFICADAS' && !p.verificado) return false;
    if (verF === 'NO_VERIF' && p.verificado) return false;
    if (verF === 'PROVISIONAL' && !(p.linea_id && p.linea_provisional && !p.verificado)) return false;
    if (verF === 'SIN_LINEA' && p.linea_id) return false;
    if (verF === 'DEPURAR' && p.verificado) return false;
    if (verF === 'FECHAS' && !alertasFechasPoliza(p).length) return false;
    if (estPol === 'VIGENTES' && life.estado !== 'Vigente') return false;
    if (estPol === 'CANCELADAS' && life.estado !== 'Cancelada') return false;
    if (estPol === 'CONCLUIDAS' && life.estado !== 'Concluida') return false;
    const c = clienteDe(p);
    return !q || normalizeTextKey(p.numero_poliza + ' ' + c.nombre + ' ' + (c.nombre_contacto || '') + ' ' + c.cedula + ' ' + (p.referencia || '')).includes(q);
  });
  const nFechasPol = polVisibles().filter(p => alertasFechasPoliza(p).length).length;
  const nDepurarPol = polVisibles().filter(p => !p.verificado).length, nSinLinea = polVisibles().filter(p => !p.linea_id).length;

  const avisoDed = fpF === 'Deducción' ? `<div class="bg-cyan-50 border border-cyan-300 rounded-2xl p-3 text-xs text-cyan-900"><strong>Revisión de pólizas por deducción:</strong> no se cancelan solas por faltar en el listado de vencimientos. Si el reporte de comisiones del INS trae un cobro y el período anterior sigue pendiente, hay un hueco: verifícalo con la aseguradora y registra el pago manual del período que corresponde.</div>` : '';
  return `<div class="space-y-4">
    ${cabecera('Maestro de Pólizas', 'Las pólizas de Deducción solo se cancelan bajo criterio del usuario • Las canceladas permanecen inactivas en históricos.',
      `${btnAyuda('clientes')}${selAgente()}<select data-in="polEst" class="${SEL}"><option value="VIGENTES" ${estPol === 'VIGENTES' ? 'selected' : ''}>Vigentes / Activas</option><option value="CANCELADAS" ${estPol === 'CANCELADAS' ? 'selected' : ''}>Canceladas (Histórico Inactivo)</option><option value="CONCLUIDAS" ${estPol === 'CONCLUIDAS' ? 'selected' : ''}>Concluidas (no renuevan)</option><option value="TODAS" ${estPol === 'TODAS' ? 'selected' : ''}>Todas (Vigentes + Históricas)</option></select>${buscador('pol', 'Buscar póliza, asegurado, cédula o placa...')}<select data-in="polFp" class="${SEL}"><option value="TODAS">Forma de pago: todas</option>${FORMAS_PAGO.map(x => `<option value="${x}" ${fpF === x ? 'selected' : ''}>${x}</option>`).join('')}</select><select data-in="polDur" class="${SEL}"><option value="TODAS">Duración: todas</option><option value="PERMANENTE" ${durF === 'PERMANENTE' ? 'selected' : ''}>Permanentes</option><option value="CORTO_PLAZO" ${durF === 'CORTO_PLAZO' ? 'selected' : ''}>Corto plazo (pago único)</option></select><select data-in="polVer" class="${SEL}"><option value="TODAS" ${verF === 'TODAS' ? 'selected' : ''}>Verificación: todas</option><option value="DEPURAR" ${verF === 'DEPURAR' ? 'selected' : ''}>Por depurar (${nDepurarPol})</option><option value="SIN_LINEA" ${verF === 'SIN_LINEA' ? 'selected' : ''}>Sin producto (${nSinLinea})</option><option value="PROVISIONAL" ${verF === 'PROVISIONAL' ? 'selected' : ''}>Producto provisional</option><option value="NO_VERIF" ${verF === 'NO_VERIF' ? 'selected' : ''}>No verificadas</option><option value="VERIFICADAS" ${verF === 'VERIFICADAS' ? 'selected' : ''}>Verificadas 🛡️</option><option value="FECHAS" ${verF === 'FECHAS' ? 'selected' : ''}>Fechas por definir (${nFechasPol})</option></select>${filtroSelect('polCobro', 'Estado del recibo actual', [['TODAS', 'Recibo: todos'], ['AL_COBRO', 'Al cobro'], ['VENCIDO', 'Vencido'], ['PAGADO', 'Pagado'], ['PROGRAMADO', 'Programado'], ['SIN_RECIBOS', 'Sin recibos']])}${filtroSelect('polConf', 'Confianza de la póliza', [['TODAS', 'Confianza: todas'], ['PROVISIONAL', 'Provisional'], ['CONSOLIDADA', 'Consolidada']])}${ui.polSel.size ? `<button data-act="pol-exportar-sel" class="px-3 py-2 rounded-xl bg-slate-700 text-white text-xs font-extrabold">📥 Exportar (${ui.polSel.size})</button>` : ''}<button data-act="emi-abrir" class="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold">📄 Emisión desde PDF</button><button data-act="pol-nueva" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">+ Nueva póliza</button>`)}

    ${avisoDed}
    ${listaEstandar({
      clave: 'pol', filas: lista, idDe: p => p.id, sel: ui.polSel,
      vacio: 'Sin pólizas en este filtro.',
      ordenDefecto: (a, b) => String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)),
      fila: p => ({ estilo: asegVisual(p.aseguradora_id).rowStyle, cls: calcularCicloVida(p, hoy).estado !== 'Vigente' ? 'opacity-75' : '' }),
      cols: [
        { k: 'poliza', l: 'Aseguradora / N° Póliza', orden: p => p.numero_poliza, celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `${asegLogoBadge(p.aseguradora_id)} <button data-act="pol-ficha" data-id="${p.id}" class="font-mono font-bold text-slate-900 hover:underline ml-1">${escapeHtml(p.numero_poliza)}</button><div class="text-[11px] text-slate-500 mt-0.5">${p.linea_id ? escapeHtml(lineaNombre(p.linea_id)) : escapeHtml(p.ramo || '—')}${p.referencia ? ` • <span class="font-mono font-bold text-slate-700">${mayusHtml(p.referencia)}</span>` : ''}</div>`; } },
        { k: 'cliente', l: 'Asegurado', orden: p => clienteDe(p).nombre || '', celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `<button data-act="cli-ficha" data-id="${c.id || ''}" class="font-bold text-slate-900 hover:text-emerald-800 hover:underline text-left">${escapeHtml(c.nombre || '—')}</button><div class="font-mono text-[11px] text-slate-500">${escapeHtml(c.cedula || '')}</div>`; } },
        { k: 'agente', l: 'Intermediario', orden: p => ownerNombre(p.owner_id), celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `${escapeHtml(ownerNombre(p.owner_id))}`; } },
        { k: 'venc', l: 'Vigencia Contrato / Próx. Pago', orden: p => p.fecha_vencimiento || '', cls: 'font-mono text-[11px]', celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `Contrato: ${vDesde ? `${fmtFecha(vDesde)} → ${fmtFecha(vHasta)}` : '<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-sans font-bold text-[10px]">por definir</span>'}<div>Próx. pago: <strong>${fmtFecha(p.fecha_vencimiento)}</strong> • ${p.forma_pago}</div>`; } },
        { k: 'estado', l: 'Estado', orden: p => calcularCicloVida(p, hoy).estatus || '', celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE[life.code]}">${life.estatus}</span><div class="text-[10px] text-slate-500">${escapeHtml(p.tipo_movimiento || '')}</div>`; } },
        { k: 'recibo', l: 'Recibo actual', orden: p => { const r = reciboActual(p); const v = r && ui.verif.idx.get(r.id); return r ? (v ? v.estado_efectivo : r.estado_cobro) : 'zzz'; }, celda: p => celdaReciboActual(p) },
        { k: 'ver', l: 'Verificación', orden: p => p.verificado ? 2 : (p.linea_provisional ? 1 : 0), celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `${p.verificado ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold" title="Producto protegido">🛡️ Verificada 🔒</span>' : (p.linea_id ? (p.linea_provisional ? '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">Producto provisional</span>' : '<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">Sin verificar</span>') : '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10px] font-bold">Sin producto</span>')}`; } },
        { k: 'prima', l: 'Prima', right: true, cls: 'font-bold', orden: p => Number(p.prima_total || 0), celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `${fmtMonto(p.prima_total, p.moneda)}`; } },
        { l: 'Acciones', right: true, cls: 'whitespace-nowrap space-x-1', celda: p => { const { c, life, av, vDesde, vHasta } = X(p); return `<button data-act="pol-editar" data-id="${p.id}" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold">✏️ Editar</button><button data-act="pol-cancelar" data-id="${p.id}" class="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 border border-amber-200 text-[11px] font-bold">${p.cancelada_manual ? 'Reactivar' : 'Cancelar'}</button>`; } }
      ]
    })}
  </div>`;
};

ACC['pol-sel'] = el => { if (el.checked) ui.polSel.add(el.dataset.id); else ui.polSel.delete(el.dataset.id); render(); };
ACC['pol-sel-todos'] = el => { const ids = [...document.querySelectorAll('[data-act="pol-sel"]')].map(x => x.dataset.id); ids.forEach(id => { if (el.checked) ui.polSel.add(id); else ui.polSel.delete(id); }); render(); };
ACC['pol-sel-limpiar'] = () => { ui.polSel.clear(); render(); };
ACC['pol-exportar-sel'] = () => {
  const filas = S.polizas.filter(p => ui.polSel.has(p.id)).map(p => { const c = clienteDe(p), lf = calcularCicloVida(p); return { Aseguradora: asegVisual(p.aseguradora_id).corto, Poliza: p.numero_poliza, Referencia: p.referencia || '', Producto: p.linea_id ? lineaNombre(p.linea_id) : (p.ramo || ''), Asegurado: c.nombre || '', Identificacion: c.cedula || '', Intermediario: ownerNombre(p.owner_id), Forma_Pago: p.forma_pago, Moneda: p.moneda, Prima: roundMoney(p.prima_total || 0), Proximo_Pago: fmtFecha(p.fecha_vencimiento), Estatus: lf.estatus }; });
  exportarFilasXlsx(filas, 'Polizas', `Polizas_seleccion_${getTodayISO()}.xlsx`);
};
function modalFichaPoliza(p) {
  if (!p) return;
  const c = clienteDe(p), life = calcularCicloVida(p), av = asegVisual(p.aseguradora_id);
  const recibosPol = S.pagos.filter(x => x.poliza_id === p.id).sort((a, b) => String(b.fecha_pago).localeCompare(String(a.fecha_pago)));
  const vDesde = p.vigencia_contrato_desde, vHasta = p.vigencia_contrato_hasta;
  const rec = recibosDePoliza(p, recibosPol);
  const pillOrigen = o => o ? ` <span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-bold font-sans">${ETIQUETA_ORIGEN[o] || escapeHtml(o)}</span>` : '';
  const porDefinir = '<span class="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold">Por definir</span>';
  const bloqueFechas = `<div class="p-3 rounded-xl border border-sky-200 bg-sky-50 space-y-2">
        <div class="flex items-center justify-between"><span class="font-extrabold text-sky-950">📅 Fechas de la póliza</span><button data-act="pol-editar" data-id="${p.id}" class="px-2.5 py-1 rounded-lg bg-white border border-sky-300 text-[11px] font-bold">✏️ Actualizar fechas</button></div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div class="p-2 rounded-lg bg-white border border-slate-200"><div class="text-slate-500">Emisión</div><strong class="font-mono">${p.fecha_emision ? fmtFecha(p.fecha_emision) : porDefinir}</strong>${p.fecha_emision ? pillOrigen(p.fecha_emision_origen) : ''}</div>
          <div class="p-2 rounded-lg bg-white border border-slate-200"><div class="text-slate-500">Vigencia del contrato (anual)</div><strong class="font-mono">${vDesde ? `${fmtFecha(vDesde)} → ${fmtFecha(vHasta)}` : porDefinir}</strong>${vDesde ? pillOrigen(p.vigencia_contrato_origen) : ''}</div>
          <div class="p-2 rounded-lg bg-white border border-slate-200"><div class="text-slate-500">Recibo vigente${rec.vigente && rec.vigente.origen === 'PAGO' ? ' (pagado)' : ''}</div><strong class="font-mono">${rec.vigente ? `${fmtFecha(rec.vigente.desde)} → ${fmtFecha(rec.vigente.hasta)}` : '—'}</strong></div>
        </div>
        <div class="text-slate-600">Recibo al cobro: <strong class="font-mono">${rec.cobro ? `${fmtFecha(rec.cobro.desde)} → ${fmtFecha(rec.cobro.hasta)}` : '—'}</strong>${(!vDesde || !p.fecha_emision) ? '<div class="mt-1 text-amber-900 font-semibold">Completa las fechas que faltan para que los cálculos usen datos confirmados.</div>' : ''}</div>
      </div>`;
  // a17 (Etapa 5): ficha con pestañas. ui.fichaTab se conserva al reabrir la misma póliza.
  if (ui.fichaPolId !== p.id) { ui.fichaPolId = p.id; ui.fichaTab = 'resumen'; ui.devPol.delete(p.id); }
  const tab = ui.fichaTab || 'resumen';
  const cabeza = `<div class="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between" style="${av.rowStyle}">
        <div>${asegLogoBadge(p.aseguradora_id, true)}</div>
        <span class="px-2.5 py-1 rounded-full text-[11px] font-extrabold ${BADGE[life.code]}">${life.estatus}</span>
      </div>`;
  const datos = `<div class="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div><span class="text-slate-500">N° Póliza:</span> <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong></div>
        <div><span class="text-slate-500">Asegurado:</span> <strong>${escapeHtml(c.nombre || '—')}</strong> (<span class="font-mono">${escapeHtml(c.cedula || '')}</span>)</div>
        <div><span class="text-slate-500">Intermediario:</span> <strong>${escapeHtml(ownerNombre(p.owner_id))}</strong></div>
        <div><span class="text-slate-500">Producto (línea):</span> <strong>${p.linea_id ? escapeHtml(lineaNombre(p.linea_id)) : escapeHtml(p.ramo || '—')}</strong>${p.verificado ? ' <span title="Producto protegido mientras la póliza esté verificada">🔒</span>' : (p.linea_provisional ? ' <em class="text-amber-700">(provisional)</em>' : '')}</div>
        <div><span class="text-slate-500">Verificación:</span> <strong>${p.verificado ? '🛡️ Verificada' + (p.verificado_en ? ' el ' + fmtFecha(String(p.verificado_en).slice(0, 10)) : '') : '⏳ Pendiente'}</strong></div>
        <div><span class="text-slate-500">Movimiento / Forma de pago:</span> <strong>${escapeHtml(p.tipo_movimiento || '')} • ${escapeHtml(p.forma_pago || '')}</strong>${p.duracion === 'CORTO_PLAZO' ? ' <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold" title="Póliza de corto plazo: pago único, no se renueva ni genera cuotas automáticas">Corto plazo</span>' : ''}</div>
        <div class="sm:col-span-2"><span class="text-slate-500">Referencia (placa, plano o bien asegurado):</span> <strong class="font-mono">${escapeHtml(p.referencia || '—')}</strong></div>
        <div><span class="text-slate-500">Próximo Pago / Último Día Pago:</span> <strong class="font-mono">${fmtFecha(p.fecha_vencimiento)} / ${fmtFecha(p.fecha_limite_pago || addBusinessDaysISO(p.fecha_vencimiento, 10))}</strong></div>
        <div><span class="text-slate-500">Prima por recibo:</span> <strong class="font-extrabold">${fmtMonto(p.prima_total, p.moneda)}</strong>${p.confianza === 'CONSOLIDADA' ? ' <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px] font-bold" title="Datos confirmados con un documento del INS">Consolidada</span>' : ''}</div>
        ${bloqueProximoPago(p)}
      </div>`;
  const bloqueRt = p.datos_rt ? `<div class="p-3 rounded-xl bg-orange-50 border border-orange-200 grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div class="sm:col-span-2 font-extrabold text-orange-950">👷 Riesgos del Trabajo</div>
        <div><span class="text-slate-500">Modalidad:</span> <strong>${escapeHtml(p.datos_rt.modalidad || '—')}</strong>${p.datos_rt.periodo_corto ? ' <span class="px-1.5 py-0.5 rounded bg-orange-200 text-orange-950 text-[10px] font-bold">Período corto: un solo pago</span>' : ''}</div>
        <div><span class="text-slate-500">Código de actividad:</span> <strong class="font-mono">${escapeHtml(p.datos_rt.codigo_actividad || '—')}</strong>${p.datos_rt.actividad ? ` <span class="text-slate-600">${mayusHtml(p.datos_rt.actividad)}</span>` : ''}</div>
        <div><span class="text-slate-500">Monto asegurado:</span> <strong>${fmtMonto(p.datos_rt.montoAsegurado || 0, 'CRC')}</strong></div>
        <div><span class="text-slate-500">Tarifa:</span> <strong>${String(p.datos_rt.tarifa || 0).replace('.', ',')} %</strong></div>
        <div><span class="text-slate-500">Prima anual estimada:</span> <strong>${p.datos_rt.prima_anual_estimada ? fmtMonto(p.datos_rt.prima_anual_estimada, 'CRC') : '—'}</strong></div>
        <div><span class="text-slate-500">Último movimiento:</span> <strong>${escapeHtml(p.datos_rt.tipo_renov_abon || p.tipo_movimiento || '—')}</strong> • Cuota <strong>${escapeHtml(String(p.numero_cuota || p.datos_rt.cuota || ''))}</strong>${(!p.vigencia_contrato_desde && p.datos_rt.contrato_por_verificar !== false) ? ' <span class="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-bold">Contrato por definir</span>' : ''}</div>
        ${p.datos_rt.ultimo_recibo_pagado ? `<div class="sm:col-span-2 text-slate-600">Según el PDF del INS, último recibo pagado: <strong class="font-mono">${fmtFecha(p.datos_rt.ultimo_recibo_pagado.desde)} → ${fmtFecha(p.datos_rt.ultimo_recibo_pagado.hasta)}</strong></div>` : ''}
      </div>` : '';
  const bloqueCancel = p.cancelada_manual ? `<div class="p-2.5 rounded-xl bg-slate-100 border border-slate-300 text-[11px]"><strong>${escapeHtml(life.estatus)}</strong>${p.cancelacion_fecha ? ' el ' + fmtFecha(p.cancelacion_fecha) : ''}${p.cancelacion_por ? ' por ' + escapeHtml(ownerNombre(p.cancelacion_por)) : ''}${notaCancelacion(p) ? ` — ${escapeHtml(notaCancelacion(p))}` : ''}</div>` : '';
  const bloqueDed = esPolizaDeduccion(p) ? `<div class="p-2.5 rounded-xl bg-cyan-50 border border-cyan-200 text-[11px] text-cyan-950 font-semibold">ℹ️ Póliza bajo modalidad <strong>Deducción</strong>: nunca se cancela automáticamente por atrasos; solo pasa a Cancelada (inactiva en históricos) bajo decisión explícita del usuario.</div>` : '';
  const pagosHtml = `<div>
        <div class="font-extrabold text-slate-800 mb-1.5">💳 Pagos registrados del asegurado (${recibosPol.length})</div>
        ${recibosPol.length ? `<div class="border border-slate-200 rounded-xl overflow-hidden max-h-44 overflow-y-auto"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white"><tr><th class="px-3 py-1.5">N° Recibo</th><th class="px-3 py-1.5">Fecha Pago</th><th class="px-3 py-1.5">Movimiento</th><th class="px-3 py-1.5 text-right">Monto Pagado</th></tr></thead><tbody class="divide-y">${recibosPol.map(r => `<tr><td class="px-3 py-1.5 font-mono font-bold">${mayusHtml(r.referencia)}</td><td class="px-3 py-1.5 font-mono">${fmtFecha(r.fecha_pago)}</td><td class="px-3 py-1.5">${escapeHtml(r.tipo_movimiento || '')} (${escapeHtml(r.origen || '')})</td><td class="px-3 py-1.5 text-right font-bold tabular-nums">${fmtMonto(r.monto, r.moneda)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="text-slate-400">Aún no hay pagos registrados para esta póliza.</div>'}
      </div>`;
  const tels = [c.telefono, c.telefono_secundario].filter(Boolean).join(' / ');
  const aseguradoHtml = c.id ? `<div class="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div><span class="text-slate-500">Nombre:</span> <strong>${mayusHtml(c.nombre || '—')}</strong></div>
        <div><span class="text-slate-500">Identificación:</span> <strong class="font-mono">${escapeHtml(c.cedula || '—')}</strong></div>
        <div><span class="text-slate-500">Teléfono:</span> <strong>${escapeHtml(tels || '—')}</strong></div>
        <div><span class="text-slate-500">Correo:</span> <strong>${escapeHtml(c.correo || '—')}</strong></div>
        <div class="sm:col-span-2"><span class="text-slate-500">Dirección:</span> <strong>${mayusHtml(c.direccion_detalle || '—')}</strong></div>
        <div><span class="text-slate-500">Datos verificados:</span> <strong>${c.verificado ? 'Sí' : 'No'}</strong></div>
        <div class="sm:col-span-2 flex justify-end"><button data-act="cli-ficha" data-id="${c.id}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-extrabold">Abrir ficha del asegurado</button></div>
      </div>` : '<div class="text-slate-400">La póliza no tiene asegurado vinculado.</div>';
  const historialHtml = `${bloqueCancel}
      ${(p.historial_estado || []).length ? `<div><div class="font-extrabold text-slate-800 mb-1">Historial de estado (${p.historial_estado.length})</div><ul class="space-y-0.5 pl-4 list-disc text-[11px]">${p.historial_estado.slice().reverse().sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || ''))).map(h => `<li>${fmtFecha(h.fecha)} • ${escapeHtml(h.accion)}${h.motivo ? ': ' + escapeHtml(h.motivo) : ''} • ${escapeHtml(h.usuario || '')}${bloqueDatosAnteriores(h.antes)}</li>`).join('')}</ul></div>` : '<div class="text-slate-400">Sin cambios de estado registrados.</div>'}
      <div class="text-[11px] text-slate-500">El detalle de cada cambio está en Parámetros → Bitácora de actividad.</div>`;
  const botones = `<div class="flex flex-wrap justify-end gap-2">
        ${!p.verificado ? `<button data-act="pol-verificar" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-extrabold">✓ Verificar</button>` : (puedeDesbloquearPoliza(p) ? `<button data-act="pol-desbloquear" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold">🔓 Desbloquear</button>` : '')}
        ${esAdmin() ? `<button data-act="pol-reasignar" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white font-extrabold">🧭 ${p.owner_id ? 'Reasignar' : 'Asignar'} intermediario</button>` : ''}
        <button data-act="pol-ceder" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold">↔ Ceder a otro asegurado</button>
        <button data-act="cobro" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-cyan-800 hover:bg-cyan-900 text-white font-extrabold">💳 Registrar pago</button>
        <button data-act="pol-editar" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold">✏️ Editar</button>
        <button data-act="pol-cancelar" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-amber-100 text-amber-950 font-bold">${p.cancelada_manual ? '↩ Reactivar póliza' : '⛔ Cancelar póliza…'}</button>
        ${esAdmin() ? `<button data-act="pol-borrar" data-id="${p.id}" class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold">🗑️ Borrar sin pagos</button>` : ''}
      </div>`;
  const TABS = [['resumen', 'Resumen'], ['recibos', 'Recibos y pagos'], ['emision', 'Emisión y coberturas'], ['condiciones', 'Condiciones'], ['asegurado', 'Asegurado'], ['historial', 'Historial']];
  const cuerpo = tab === 'recibos' ? `${bloqueRecibosVerif(p)}${pagosHtml}`
    : tab === 'emision' ? bloqueEmisionFicha(p)
    : tab === 'condiciones' ? bloqueCondicionesFicha(p)
    : tab === 'asegurado' ? aseguradoHtml
    : tab === 'historial' ? historialHtml
    : `${datos}${bloqueBienAsegurado(p)}${bloqueFechas}${bloqueRt}${bloqueDed}${bloqueCancel}`;
  abrirModal(`Ficha de Póliza — ${p.numero_poliza}`, `
    <div class="space-y-4 text-xs">
      ${cabeza}
      <div class="flex flex-wrap gap-1 border-b border-slate-200" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" data-act="ficha-tab" data-t="${k}" data-id="${p.id}" class="px-3 py-1.5 -mb-px rounded-t-lg text-[11px] font-extrabold border ${k === tab ? 'bg-white border-slate-200 border-b-white text-slate-900' : 'bg-slate-50 border-transparent text-slate-500 hover:text-slate-800'}">${l}</button>`).join('')}</div>
      <div class="space-y-4" data-ficha-tab="${tab}">${cuerpo}</div>
      ${botones}
    </div>
  `, 'max-w-3xl');
}
ACC['pol-ficha'] = el => { ui.fichaTab = 'resumen'; ui.fichaPolId = null; modalFichaPoliza(S.polizas.find(p => p.id === el.dataset.id)); };
ACC['ficha-tab'] = el => { ui.fichaTab = el.dataset.t; modalFichaPoliza(S.polizas.find(p => p.id === el.dataset.id)); };
ACC['pol-verificar'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  const c = clienteDe(p);
  if (!p.linea_id) throw new Error('Asigna primero el producto (línea) de la póliza para poder verificarla.');
  abrirModal('Verificar póliza', `<div class="space-y-3 text-xs"><p>Al verificar, el <strong>producto queda protegido</strong> y ninguna carga ni edición lo cambia hasta que un administrador o el intermediario titular la desbloquee.</p>
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1"><div>Póliza: <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong></div><div>Producto: <strong>${escapeHtml(lineaNombre(p.linea_id))}</strong></div><div>Asegurado: <strong>${escapeHtml(c.nombre || '—')}</strong> (<span class="font-mono">${escapeHtml(c.cedula || '')}</span>)</div><div>Prima: <strong>${fmtMonto(p.prima_total, p.moneda)}</strong></div></div>
    <div class="flex justify-end gap-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button data-act="pol-verificar-ok" data-id="${p.id}" class="px-4 py-2 rounded-xl bg-teal-700 text-white font-extrabold">🛡️ Confirmar verificación</button></div></div>`, 'max-w-md');
};
ACC['pol-verificar-ok'] = el => conTarea('pol-ver', async () => { await actualizarPoliza(el.dataset.id, { verificado: true }); cerrarModal(); toast('Póliza verificada: producto protegido.'); });
ACC['pol-desbloquear'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  abrirModal('Desbloquear póliza verificada', `<div class="space-y-3 text-xs"><p>La póliza <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong> volverá a "sin verificar" y su producto podrá cambiarse. El desbloqueo queda registrado en la bitácora.</p>
    <div class="flex justify-end gap-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button data-act="pol-desbloquear-ok" data-id="${p.id}" class="px-4 py-2 rounded-xl bg-amber-500 text-white font-extrabold">🔓 Sí, desbloquear</button></div></div>`, 'max-w-md');
};
ACC['pol-desbloquear-ok'] = el => conTarea('pol-unl', async () => { await actualizarPoliza(el.dataset.id, { verificado: false }); cerrarModal(); toast('Póliza desbloqueada.', 'info'); });
// Cesión de póliza a otro asegurado (misma cartera): existente → se asigna; inexistente → se crea y se verifica su identidad en el momento.
ACC['pol-ceder'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  abrirModal(`Ceder póliza ${p.numero_poliza}`, `<form data-form="pol-ceder" class="space-y-3"><input type="hidden" name="id" value="${p.id}">
    <p class="text-xs text-slate-600">Asegurado actual: <strong>${escapeHtml(clienteDe(p).nombre || '—')}</strong>. Si la cédula ya existe en la cartera de ${escapeHtml(ownerNombre(p.owner_id))}, solo se asigna; si no existe, se crea y su identidad queda verificada en este momento.</p>
    ${campo('cedula', 'Cédula / ID del nuevo asegurado', { req: true })}
    ${campo('nombre', 'Nombre (solo si el asegurado no existe)')}${modalBtns('Ceder póliza')}</form>`, 'max-w-md');
};
FORMS['pol-ceder'] = fd => conTarea('pol-ceder', async () => {
  const p = S.polizas.find(x => x.id === fd.get('id')); if (!p) throw new Error('Póliza no encontrada.');
  const ced = sanitizeCedula(fd.get('cedula')); if (!ced) throw new Error('Indica la cédula del nuevo asegurado.');
  if (ced === (clienteDe(p).cedula || '')) throw new Error('La póliza ya pertenece a ese asegurado.');
  let cli = S.clientes.find(c => c.owner_id === p.owner_id && c.cedula === ced), creado = false;
  if (!cli) {
    const nombre = String(fd.get('nombre') || '').trim(); if (!nombre) throw new Error('El asegurado no existe en la cartera: escribe su nombre para crearlo.');
    cli = await guardarCliente({ sociedad_id: p.sociedad_id, owner_id: p.owner_id, cedula: ced, nombre, identidad_verificada: true, contacto_verificado: false }); creado = true;
  } else if (!cli.identidad_verificada) await actualizarCliente(cli.id, { identidad_verificada: true });
  await actualizarPoliza(p.id, { cliente_id: cli.id });
  cerrarModal(); toast(creado ? 'Asegurado creado y verificado; póliza cedida.' : 'Póliza cedida al asegurado existente.');
});
ACC['pol-en'] = el => actualizarPoliza(el.dataset.id, { idioma_en: el.checked }).then(() => toast('Idioma de notificación actualizado a ' + (el.checked ? 'Inglés (EN)' : 'Español (ES)') + '.', 'info'));
// ---------- a33: qué pasa con los recibos al cancelar o reactivar (misma regla que la base v3.42) ----------
const recOrd = v => (v.clase || 'ORDINARIO') === 'ORDINARIO';
function montosPorMoneda(L) {
  const t = {};
  L.forEach(v => { t[v.moneda] = roundMoney((t[v.moneda] || 0) + Number(recNeto(v) || 0)); });
  return Object.keys(t).map(m => fmtMonto(t[m], m)).join(' y ');
}
const cuantos = L => `<strong>${L.length}</strong> recibo${L.length === 1 ? '' : 's'}${L.length ? ` por <strong>${montosPorMoneda(L)}</strong>` : ''}`;
function resumenCancelacion(p, fecha) {
  const L = ui.verif.porPol.get(p.id) || [];
  const anulable = v => ['PROGRAMADO', 'AL_COBRO', 'VENCIDO'].includes(v.estado_cobro) && !v.pago_id && v.estado_comision === 'NO_APLICA' && v.vigencia_desde > fecha && v.tipo_extra !== 'LIQUIDACION_RT';
  const duplicado = v => recOrd(v) && L.some(x => x.estado_cobro === 'ANULADO' && x.anulado_motivo === 'CANCELACION' && recOrd(x) && x.vigencia_desde === v.vigencia_desde && x.vigencia_hasta === v.vigencia_hasta);
  const quedan = L.filter(v => !['PAGADO', 'ANULADO'].includes(v.estado_cobro) && !v.historico && !anulable(v));
  return {
    anulados: L.filter(v => anulable(v) && !duplicado(v)),
    deuda: quedan.filter(v => !recCubierto(v)),
    cubiertos: quedan.filter(recCubierto),
    pagadosDespues: L.filter(v => v.estado_cobro === 'PAGADO' && v.vigencia_desde > fecha)
  };
}
function htmlResumenCancelacion(p, fecha) {
  if (!fecha) return '<div class="text-slate-500">Indique la fecha efectiva para ver qué pasa con los recibos.</div>';
  const r = resumenCancelacion(p, fecha);
  return `<div class="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1">
    <div>Se anulan (inician después del ${fmtFecha(fecha)}): ${cuantos(r.anulados)}.</div>
    <div>Quedan como deuda del asegurado: ${cuantos(r.deuda)}.</div>
    ${r.cubiertos.length ? `<div>${r.cubiertos.length} recibo(s) sin pagar cubierto(s) por crédito: no se cobran.</div>` : ''}
    ${r.pagadosDespues.length ? `<div class="font-bold text-rose-800">Revisar: ${cuantos(r.pagadosDespues)} ya pagado(s) con inicio posterior a la fecha. No se anulan.</div>` : ''}</div>`;
}
function recibosQueVuelven(p) {
  const L = ui.verif.porPol.get(p.id) || [], ocupados = L.filter(v => v.estado_cobro !== 'ANULADO' && recOrd(v));
  return L.filter(v => v.estado_cobro === 'ANULADO' && v.anulado_motivo === 'CANCELACION')
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')) || String(a.vigencia_desde).localeCompare(String(b.vigencia_desde)))
    .filter(v => {
      if (!recOrd(v)) return true;
      if (ocupados.some(x => x.vigencia_desde < v.vigencia_hasta && x.vigencia_hasta > v.vigencia_desde)) return false;
      ocupados.push(v); return true;
    });
}
CAMBIOS['canc-fecha'] = el => {
  const p = S.polizas.find(x => x.id === el.form.elements.id.value), caja = document.getElementById('canc-resumen');
  if (p && caja) caja.innerHTML = htmlResumenCancelacion(p, el.value);
};
// Vuelve a leer la póliza, los recibos y el tablero sin recargar la página.
async function refrescarTrasEstado(polizaId) {
  const p = S.polizas.find(x => x.id === polizaId);
  const filas = await q(sb.from('polizas').select('*').eq('id', polizaId));
  if (p && filas && filas[0]) Object.assign(p, filas[0]);
  await refrescarRecibosMemoria();
  if (ui.devPol) ui.devPol.delete(polizaId);
  for (let i = 0; i < 100 && ui.verif.cargando; i++) await new Promise(r => setTimeout(r, 100));
  await cargarVerificacion();
}
ACC['pol-cancelar'] = async el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  const ficha = ui.modal && /^Ficha de Póliza/.test(ui.modal.titulo || '') ? '<input type="hidden" name="ficha" value="1">' : '';
  await refrescarVerif(); exigirCobroListo();
  if (p.cancelada_manual) {
    abrirModal('Reactivar póliza', `<form data-form="pol-estado" class="space-y-3 text-xs"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="accion" value="REACTIVAR">${ficha}
      <p>La póliza <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong> vuelve a su ciclo normal de cobro.</p>
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-950">Vuelven los recibos que anuló la cancelación: ${cuantos(recibosQueVuelven(p))}.</div>
      ${campo('motivo', 'Motivo de la reactivación', { req: true })}${modalBtns('Reactivar')}</form>`, 'max-w-md');
    return;
  }
  abrirModal('Cancelar póliza', `<form data-form="pol-estado" class="space-y-3 text-xs"><input type="hidden" name="id" value="${p.id}"><input type="hidden" name="accion" value="CANCELAR">${ficha}
    <p>La póliza <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong> queda inactiva en los históricos (nunca se borra). La cancelación por falta de pago es automática y no se registra aquí.</p>
    ${selectCampo('estatus', 'Motivo de la cancelación', CANCELACION_TIPOS, 'SOLICITUD_CLIENTE')}
    ${campo('fecha', 'Fecha efectiva', { tipo: 'date', req: true, val: getTodayISO(), extra: 'data-act-change="canc-fecha"' })}
    <div id="canc-resumen">${htmlResumenCancelacion(p, getTodayISO())}</div>
    ${campo('motivo', 'Observación', { req: true })}${modalBtns('Cancelar póliza')}</form>`, 'max-w-md');
};
// v3.41: cancelacion_motivo guarda solo el código; la observación del usuario va en cancelacion_nota.
const CANCELACION_CODIGO = { SOLICITUD_CLIENTE: 'SOLICITUD_ASEGURADO', ASEGURADORA: 'SOLICITUD_ASEGURADORA' };
function notaCancelacion(p) { return p.cancelacion_nota || (['FALTA_PAGO', 'SOLICITUD_ASEGURADO', 'SOLICITUD_ASEGURADORA'].includes(p.cancelacion_motivo) ? '' : p.cancelacion_motivo || ''); }
FORMS['pol-estado'] = fd => conTarea('pol-estado', async () => {
  const p = S.polizas.find(x => x.id === fd.get('id')); if (!p) return;
  const cancelar = fd.get('accion') === 'CANCELAR';
  const lbl = cancelar ? (CANCELACION_TIPOS.find(x => x[0] === fd.get('estatus')) || [])[1] : 'Reactivada';
  const hist = (p.historial_estado || []).concat([{ fecha: cancelar ? fd.get('fecha') : getTodayISO(), accion: lbl, motivo: String(fd.get('motivo') || '').trim(), usuario: S.perfil.nombre, usuario_id: S.perfil.id }]);
  await actualizarPoliza(p.id, cancelar
    ? { cancelada_manual: true, estatus_cancelacion: fd.get('estatus'), cancelacion_fecha: fd.get('fecha'), cancelacion_motivo: CANCELACION_CODIGO[fd.get('estatus')] || null, cancelacion_nota: String(fd.get('motivo')).trim(), cancelacion_por: S.perfil.id, historial_estado: hist }
    : { cancelada_manual: false, estatus_cancelacion: null, cancelacion_fecha: null, cancelacion_motivo: null, cancelacion_nota: null, cancelacion_por: null, historial_estado: hist });
  cerrarModal();
  try { await refrescarTrasEstado(p.id); if (ui.verif.error) throw new Error(ui.verif.error); }
  catch (_) { toast('El cambio se guardó, pero no se pudo actualizar la pantalla: recargue la página.', 'error'); return; }
  if (fd.get('ficha')) modalFichaPoliza(p);
  toast(cancelar ? `Póliza: ${lbl}.` : 'Póliza reactivada.', 'info');
});
ACC['pol-borrar'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  if (!esAdmin()) { toast('Solo el administrador borra pólizas. Use «Cancelar póliza» para dejarla inactiva.', 'error'); return; }
  abrirModal('Confirmar eliminación de póliza', `<form data-form="pol-borrar" class="space-y-4 text-xs"><input type="hidden" name="id" value="${p.id}"><p>¿Eliminar de Supabase la póliza <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong>? Solo se permite si nunca tuvo pagos ni aparece en el cajero o en comisiones; si los tuvo, márquela como cancelada. Queda copia completa en la bitácora.</p><div><label class="block text-xs font-bold text-slate-700 mb-1">Motivo del borrado *</label><textarea name="motivo" required minlength="5" rows="2" class="${INPUT}"></textarea></div><div class="flex justify-end gap-2"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button><button type="submit" class="px-4 py-2 rounded-xl bg-rose-600 text-white font-extrabold">🗑️ Sí, eliminar</button></div></form>`, 'max-w-md');
};
FORMS['pol-borrar'] = fd => conTarea('pol-del', async () => { await borrarPolizaBD(fd.get('id'), fd.get('motivo')); cerrarModal(); toast('Póliza eliminada (copia en bitácora).', 'info'); render(); });

function modalPoliza(p, v = {}) {
  const ins = S.cat.aseguradoras.find(a => esAseguradoraINS(a));
  const asegId = v.aseguradora_id || (p && p.aseguradora_id) || (ins && ins.id) || (S.cat.aseguradoras[0] || {}).id;
  const val = k => v[k] !== undefined ? v[k] : (p ? p[k] : '');
  const candLin = lineasPorSimboloPoliza(asegId, val('numero_poliza'));
  const lineaActual = val('linea_id');
  const lineas = candLin.lineas.filter(l => lineaHabilitada(l) || l.id === val('linea_id')).sort((a, b) => (a.ramo + a.nombre).localeCompare(b.ramo + b.nombre));
  if (lineaActual && !lineas.some(l => l.id === lineaActual)) { const la = S.cat.lineas.find(l => l.id === lineaActual); if (la) lineas.unshift(la); }
  const avisoLin = candLin.filtrado ? `<p class="text-[11px] text-slate-500 -mt-2">Símbolo <strong class="font-mono">${escapeHtml(candLin.symb)}</strong>: se muestran solo los productos con ese símbolo (${lineas.length}).</p>`
    : candLin.sinProductos ? `<p class="text-[11px] text-amber-700 -mt-2">⚠️ El símbolo <strong class="font-mono">${escapeHtml(candLin.symb)}</strong> aún no está registrado en ningún producto. Se muestran todos; agrégalo en Mantenimiento de Productos.</p>` : '';
  const cli = p ? clienteDe(p) : {};
  const isIns = esAseguradoraINS(asegId);
  const owners = getOwners();
  const ownerOpts = owners.length ? owners.map(o => [o.id, mayus(o.nombre)]) : [[S.perfil.id, mayus(S.perfil.nombre)]];
  abrirModal(p ? 'Editar póliza' : 'Nueva póliza', `<form data-form="poliza" class="space-y-3"><input type="hidden" name="id" value="${p ? p.id : ''}">${v.cli_nombre ? `<input type="hidden" name="cli_nombre" value="${mayusHtml(v.cli_nombre)}"><div class="p-2.5 rounded-xl bg-cyan-50 border border-cyan-200 text-[11px] text-cyan-900">Alta desde el Reporte de Comisiones (INS): asegurado <strong>${mayusHtml(v.cli_nombre)}</strong>. Elige el <strong>intermediario</strong> de la sociedad al que pertenece; si el asegurado no existe en su cartera se crea con ese nombre.</div>` : ''}
   <div class="grid grid-cols-1 sm:grid-cols-3 gap-3"><div><label class="block text-xs font-bold text-slate-700 mb-1">Compañía aseguradora *</label><select name="aseguradora_id" data-act-change="poliza-aseg" class="${INPUT}">${S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(a => `<option value="${a.id}" ${a.id === asegId ? 'selected' : ''}>${mayusHtml(a.nombre)}</option>`).join('')}</select></div>
    ${campo('numero_poliza', isIns ? 'N° Póliza INS (16 car. / RT 7 díg.)' : 'Número de póliza', { req: true, val: val('numero_poliza'), extra: (p ? 'readonly' : '') + ' data-act-change="poliza-num"' })}
    ${campo('referencia', 'Referencia (placa, plano o bien asegurado)', { val: val('referencia') || '' })}</div>
   <div class="grid grid-cols-2 gap-3">${campo('cedula', 'Cédula del asegurado', { req: true, val: v.cedula !== undefined ? v.cedula : cli.cedula || '' })}${p ? `<div><label class="block text-xs font-bold text-slate-700 mb-1">Intermediario propietario 🔒</label><input readonly value="${escapeHtml(p.owner_id ? ownerNombre(p.owner_id) : 'SIN ASIGNAR')}" class="${INPUT} bg-slate-100"><p class="text-[11px] text-slate-500 mt-1">Se cambia con «Asignar / Reasignar intermediario» en la ficha (queda en bitácora y se puede deshacer).</p></div>` : esAdmin() ? selectCampo('owner_id', 'Intermediario propietario', ownerPorDefecto() || val('owner_id') ? ownerOpts : [['', '— Elija el intermediario —'], ...ownerOpts], val('owner_id') || ownerPorDefecto()) : `<input type="hidden" name="owner_id" value="${ownerPorDefecto()}">`}</div>
   ${p && p.verificado
     ? `<div><label class="block text-xs font-bold text-slate-700 mb-1">Producto 🔒 (póliza verificada)</label><input readonly value="${escapeHtml(lineaNombre(p.linea_id))}" class="${INPUT} bg-slate-100"><input type="hidden" name="linea_id" value="${p.linea_id || ''}"><p class="text-[11px] text-slate-500 mt-1">Para cambiar el producto, desbloquea primero la póliza desde su ficha.</p></div>`
     : selectCampo('linea_id', 'Producto / Línea SUGESE (tarifa de comisión)', [['', '— Sin producto —']].concat(lineas.map(l => [l.id, `${l.ramo} — ${l.nombre}${l.symb ? ' [' + l.symb + ']' : ''}`])), val('linea_id') || '', false)}${p && p.verificado ? '' : avisoLin}
   <div class="grid grid-cols-3 gap-3">${selectCampo('forma_pago', 'Forma de pago', FORMAS_PAGO.map(x => [x, x]), val('forma_pago') || 'Mensual')}${selectCampo('tipo_movimiento', 'Tipo de movimiento', MOVIMIENTOS.map(x => [x, x]), val('tipo_movimiento') || 'Emisión')}${selectCampo('moneda', 'Moneda', [['CRC', 'CRC ₡'], ['USD', 'USD $']], val('moneda') || 'CRC')}</div>
   <div class="grid grid-cols-3 gap-3">${selectCampo('duracion', 'Duración de la póliza', [['PERMANENTE', 'Permanente (renueva)'], ['CORTO_PLAZO', 'Corto plazo (pago único)']], val('duracion') || 'PERMANENTE')}</div>
   <div class="grid grid-cols-2 gap-3">${campo('prima_total', 'Prima bruta', { tipo: 'number', req: true, val: val('prima_total'), extra: 'step="0.01" min="0"' })}${campo('fecha_emision', 'Fecha de emisión (si no la sabes, déjala en blanco)', { tipo: 'date', val: val('fecha_emision') })}</div>
   <div class="grid grid-cols-2 gap-3">${campo('vigencia_contrato_desde', 'Vigencia Contrato Desde', { tipo: 'date', val: val('vigencia_contrato_desde') })}${campo('vigencia_contrato_hasta', 'Vigencia Contrato Hasta (Anual)', { tipo: 'date', val: val('vigencia_contrato_hasta') })}</div>
   <p class="text-[11px] text-slate-500 -mt-2">Lo que cambies aquí queda marcado como dato del usuario y ninguna carga de archivos lo vuelve a modificar.</p>
   <div class="grid grid-cols-2 gap-3">${campo('fecha_vencimiento', 'Vigencia Pago / Próximo Vencimiento', { tipo: 'date', req: true, val: val('fecha_vencimiento') })}${campo('fecha_limite_pago', 'Último día para pagar (Gracia)', { tipo: 'date', val: val('fecha_limite_pago') })}</div>
   ${esPolizaRT(val('numero_poliza'), val('linea_id')) ? (() => { const rt = (p && p.datos_rt) || {}; const rv = k => v['rt_' + k] !== undefined ? v['rt_' + k] : (rt[k] ?? ''); const corto = v.rt_periodo_corto !== undefined ? v.rt_periodo_corto === 'on' : !!rt.periodo_corto; return `<div class="p-3 rounded-xl bg-orange-50 border border-orange-200 space-y-2.5">
     <div class="text-xs font-extrabold text-orange-950">👷 Riesgos del Trabajo</div>
     <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">${selectCampo('rt_modalidad', 'Modalidad', [['', '—']].concat(RT_MODALIDADES.map(m => [m[0], m[0]])), rv('modalidad'), false, 'data-act-change="poliza-rt-mod"')}${campo('rt_codigo_actividad', 'Código de actividad (opcional)', { val: rv('codigo_actividad') })}${campo('rt_prima_anual_estimada', 'Prima anual estimada (opcional)', { tipo: 'number', val: rv('prima_anual_estimada'), extra: 'step="0.01" min="0"' })}</div>
     <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">${campo('rt_montoAsegurado', 'Monto asegurado', { tipo: 'number', val: rv('montoAsegurado'), extra: 'step="0.01" min="0"' })}${campo('rt_tarifa', 'Tarifa (%)', { tipo: 'number', val: rv('tarifa'), extra: 'step="0.01" min="0"' })}<label class="flex items-end gap-2 text-xs font-bold text-orange-950 pb-2"><input type="checkbox" name="rt_periodo_corto" ${corto ? 'checked' : ''}> Período corto (un solo pago, no renueva)</label></div>
   </div>`; })() : ''}
   ${modalBtns('Guardar póliza')}</form>`, 'max-w-2xl');
}
function esPolizaRT(num, lineaId) {
  const l = lineaId ? (S.idx.lin.get(lineaId) || S.cat.lineas.find(x => x.id === lineaId)) : null;
  return /^\d{7,8}$/.test(String(num || '').trim()) || !!(l && (/riesgos del trabajo/i.test(l.nombre + ' ' + (l.categoria || '')) || String(l.symb || '').toUpperCase() === 'RT'));
}
CAMBIOS['poliza-rt-mod'] = el => { const fd = Object.fromEntries(new FormData(el.form)); const p = fd.id ? S.polizas.find(x => x.id === fd.id) : null; const m = RT_MODALIDADES.find(x => x[0] === fd.rt_modalidad); if (m && m[1] === 'CORTO') fd.rt_periodo_corto = 'on'; else if (m && m[1] === 'PERMANENTE') delete fd.rt_periodo_corto; if (!fd.rt_periodo_corto) fd.rt_periodo_corto = ''; modalPoliza(p, fd); };
ACC['pol-nueva'] = () => modalPoliza(null);
ACC['pol-editar'] = el => modalPoliza(S.polizas.find(p => p.id === el.dataset.id));
CAMBIOS['poliza-num'] = el => { const fd = Object.fromEntries(new FormData(el.form)); const p = fd.id ? S.polizas.find(x => x.id === fd.id) : null; modalPoliza(p, { ...fd, numero_poliza: String(fd.numero_poliza || '').trim().toUpperCase() }); };
CAMBIOS['poliza-aseg'] = el => { const fd = Object.fromEntries(new FormData(el.form)); const p = fd.id ? S.polizas.find(x => x.id === fd.id) : null; modalPoliza(p, { ...fd, linea_id: '' }); };
FORMS.poliza = fd => conTarea('poliza', async () => {
  // a19 (v3.31): el dueño de una póliza existente no se cambia desde este formulario; se usa Asignar / Reasignar.
  const polPrevia = fd.get('id') ? S.polizas.find(x => x.id === fd.get('id')) : null;
  const owner = polPrevia ? (polPrevia.owner_id || null) : fd.get('owner_id'); const dueno = owner ? S.cat.perfiles.find(x => x.id === owner) : null;
  if (!polPrevia && !dueno) throw new Error('Elige el intermediario propietario.');
  const socPol = polPrevia ? polPrevia.sociedad_id : dueno.sociedad_id, nomDueno = dueno ? dueno.nombre : 'SIN ASIGNAR';
  const ced = sanitizeCedula(fd.get('cedula')); let cli = S.clientes.find(c => (c.owner_id || null) === owner && c.cedula === ced);
  // v4.6.2: desde «Fuera de cartera» el asegurado se crea con el nombre del reporte (solo administradores).
  const nomRep = String(fd.get('cli_nombre') || '').trim();
  if (!cli && nomRep && esAdmin()) cli = await guardarCliente({ sociedad_id: socPol, owner_id: owner, cedula: ced, nombre: nomRep, verificado: false });
  if (!cli) throw new Error('No existe un asegurado con esa cédula en la cartera de ' + nomDueno + '. Créalo primero en Asegurados.');
  const aseg = S.cat.aseguradoras.find(a => a.id === fd.get('aseguradora_id')), lin = S.cat.lineas.find(l => l.id === fd.get('linea_id')), num = String(fd.get('numero_poliza')).trim().toUpperCase();
  if (aseg && esAseguradoraINS(aseg)) { const rt = lin && lin.symb === 'RT'; if (rt ? !/^\d{7}$/.test(num) : num.length !== 16) throw new Error(rt ? 'La póliza RT del INS debe tener 7 dígitos.' : 'La póliza INS de Daños debe tener 16 caracteres.'); }
  const venc = fd.get('fecha_vencimiento');
  const prev = fd.get('id') ? S.polizas.find(x => x.id === fd.get('id')) : null;
  // v4.5: las fechas en blanco quedan «por definir» (no se inventan). Una fecha que el usuario cambia o digita pasa a origen USUARIO.
  const fEm = fd.get('fecha_emision') || null;
  const vDesde = fd.get('vigencia_contrato_desde') || null;
  const vHasta = vDesde ? (fd.get('vigencia_contrato_hasta') || addMonthsISO(vDesde, 12)) : null;
  const origenFecha = (nuevo, previo, origenPrevio) => !nuevo ? null : (prev && previo === nuevo ? (origenPrevio || null) : 'USUARIO');
  const modPol = num.length === 16 ? num.slice(-2) : String((prev && prev.mod_poliza) || (fd.get('tipo_movimiento') === 'Emisión' ? '00' : '01')).padStart(2, '0');
  let datosRt = prev ? prev.datos_rt || null : null;
  if (fd.has('rt_modalidad')) {
    const nv = x => { const t = String(fd.get(x) || '').trim(); return t === '' ? null : Number(t); };
    datosRt = { ...(datosRt || {}), modalidad: fd.get('rt_modalidad') || null, codigo_actividad: String(fd.get('rt_codigo_actividad') || '').trim() || null, prima_anual_estimada: nv('rt_prima_anual_estimada'), montoAsegurado: nv('rt_montoAsegurado') || 0, tarifa: nv('rt_tarifa') || 0, periodo_corto: fd.get('rt_periodo_corto') === 'on', periodo_corto_manual: true };
  }
  await guardarPolizaManual({
    id: fd.get('id') || undefined, sociedad_id: socPol, owner_id: owner, cliente_id: cli.id,
    aseguradora_id: aseg.id, linea_id: lin ? lin.id : null, ramo: lin ? lin.ramo : null,
    linea_provisional: (lin && fd.get('id') && (S.polizas.find(x => x.id === fd.get('id')) || {}).linea_id === lin.id) ? !!(S.polizas.find(x => x.id === fd.get('id')) || {}).linea_provisional : false,
    numero_poliza: num, mod_poliza: modPol, forma_pago: fd.get('forma_pago'), duracion: fd.get('duracion') === 'CORTO_PLAZO' ? 'CORTO_PLAZO' : (fd.has('duracion') ? 'PERMANENTE' : ((prev && prev.duracion) || 'PERMANENTE')), tipo_movimiento: fd.get('tipo_movimiento'),
    moneda: fd.get('moneda'), prima_total: roundMoney(fd.get('prima_total')),
    fecha_emision: fEm, vigencia_contrato_desde: vDesde, vigencia_contrato_hasta: vHasta,
    fecha_emision_origen: origenFecha(fEm, prev && prev.fecha_emision, prev && prev.fecha_emision_origen),
    vigencia_contrato_origen: !vDesde ? null : (prev && prev.vigencia_contrato_desde === vDesde && prev.vigencia_contrato_hasta === vHasta ? (prev.vigencia_contrato_origen || null) : 'USUARIO'),
    fecha_desde: vDesde, fecha_hasta: vHasta, fecha_vencimiento: venc,
    fecha_limite_pago: fd.get('fecha_limite_pago') || addBusinessDaysISO(venc, 10), numero_cuota: prev ? prev.numero_cuota || 1 : 1,
    referencia: String(fd.get('referencia') || '').trim() || null, datos_rt: datosRt
  });
  cerrarModal(); toast('Póliza guardada.');
  if (fd.get('id')) { try { await recalcularPorDefinir([fd.get('id')], { silencioso: true }); render(); } catch (_) {} }
});

