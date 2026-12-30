// =========================================================================
// VISTA: CONCILIACIÓN DE PAGOS DEL ASEGURADO (prima) — CAJERO VIRTUAL DEL INS
// v5.0.0-a14 — ETAPA 1: libro acumulativo en la base (tabla cajero_lineas, migración v3.23).
// · Cada reporte del cajero (PDF) se guarda línea por línea; la base liga cada pago a su recibo.
// · Estados por línea: aplicada, por revisar, sin póliza, sin recibo, previa a lo cargado, desestimada.
// · Lo que no se liga hoy se reintenta solo cuando llega el vencimiento o la póliza (disparadores).
// · Pago adelantado: hasta 30 días antes del inicio del recibo (decisión del 11 dic 2026).
// · La pantalla se lee de la base (v_cajero_lineas, v_recibos_sin_pago) y se filtra aquí.
// =========================================================================
ui.cajero = ui.cajero || { lineas: [], sinPago: [], cargado: false, cargando: false, error: '', sociedad: null, tab: 'REVISAR', sel: new Set() };

const CAJ_TABS = {
  REVISAR: ['Por revisar', 'bg-amber-100 text-amber-950'],
  SIN_POLIZA: ['Sin póliza en la cartera', 'bg-rose-100 text-rose-900'],
  SIN_RECIBO: ['Sin recibo / previos a lo cargado', 'bg-violet-100 text-violet-900'],
  APLICADA: ['Aplicadas', 'bg-emerald-100 text-emerald-900'],
  DESESTIMADA: ['Desestimadas', 'bg-slate-200 text-slate-800'],
  SIN_PAGO: ['Vencimientos sin pago', 'bg-cyan-100 text-cyan-900']
};
const CAJ_ESTADO_ETQ = {
  APLICADA: 'Aplicada al recibo', PREVIO_A_CARGA: 'Pago previo a lo cargado (ligado a la póliza)', SIN_POLIZA: 'Póliza no está en la cartera',
  SIN_RECIBO: 'La póliza no tiene recibo que cubra esa fecha', VARIAS_POLIZAS: 'Recibo con varias pólizas', REVISAR: 'Por revisar',
  DESESTIMADA: 'Desestimada', PENDIENTE: 'En proceso'
};
const CAJ_MOTIVO_ETQ = {
  ADELANTADO: 'Pago adelantado (hasta 30 días antes del recibo)', ATRASO: 'Pago atrasado: hay un recibo anterior sin pagar',
  POSIBLE_DOBLE: 'Posible cobro doble: el recibo de ese período ya tiene pago', MONEDA_DISTINTA: 'La moneda del recibo no coincide con la de la póliza',
  VARIAS_DEUDAS: 'El recibo del cajero cubre varias deudas', NO_SE_LIGO: 'No se pudo ligar al recibo'
};
const cajTabDe = l => l.estado === 'REVISAR' || l.estado === 'VARIAS_POLIZAS' ? 'REVISAR' : l.estado === 'SIN_POLIZA' ? 'SIN_POLIZA'
  : (l.estado === 'SIN_RECIBO' || l.estado === 'PREVIO_A_CARGA' || l.estado === 'PENDIENTE') ? 'SIN_RECIBO' : l.estado;
const cajEtq = l => { const m = String(l.motivo || '').split(' · ')[0]; return (CAJ_MOTIVO_ETQ[m] || '') || CAJ_ESTADO_ETQ[l.estado] || l.estado; };
const cajPendientes = () => (ui.cajero.lineas || []).filter(l => ['REVISAR', 'VARIAS_POLIZAS', 'SIN_POLIZA'].includes(l.estado)).length;

async function cargarCajero() {
  const c = ui.cajero; c.cargando = true; c.error = '';
  try {
    const f = x => x.eq('sociedad_id', S.sociedadId);
    c.lineas = await fetchAll('v_cajero_lineas', x => f(x).order('fecha_pago', { ascending: false }).order('id'));
    try { c.sinPago = await fetchAll('v_recibos_sin_pago', x => f(x).order('vigencia_desde').order('recibo_id')); } catch (_) { c.sinPago = []; }
    c.sociedad = S.sociedadId;
  } catch (e) { c.error = errMsg(e); c.lineas = []; c.sinPago = []; c.sociedad = S.sociedadId; }
  finally { c.cargado = true; c.cargando = false; c.sel.clear(); render(); }
}
async function refrescarTrasCajero() {
  await cargarCajero();
  try { S.recibos = await fetchAll('recibos', x => x.eq('sociedad_id', S.sociedadId).neq('estado_cobro', 'ANULADO')); await recargarPagosEnMemoria(); rebuildIndexes(); } catch (_) {}
}
// ---------- Lectura del PDF y registro en el libro ----------
ARCHIVOS.cajero = async files => {
  if (!S.sociedadId) throw new Error('No hay sociedad activa.');
  const leidos = [];
  for (const f of files) {
    const pages = await extractPdfTextLines(await f.arrayBuffer());
    leidos.push({ nombre: f.name, hash: await huellaArchivo(f), entradas: parseCajeroVirtualPdfLines(pages) });
  }
  const todas = leidos.flatMap(a => a.entradas.map(e => ({ ...e, _hash: a.hash })));
  if (!todas.length) throw new Error('No se encontraron recibos en los PDF seleccionados.');
  const buenas = todas.filter(e => /pagad/i.test(e.estadoRecibo || '') && e.fechaPago && e.montoRecibo > 0);
  const omitidas = todas.length - buenas.length;
  const ok = await confirmarCarga({ tipo: 'Pagos del Cajero Virtual', archivo: leidos.map(a => a.nombre).join(' + '),
    resumen: [['Recibos leídos', todas.length], ['Recibos pagados a registrar', buenas.length], ['Omitidos (no pagados o sin fecha)', omitidas]] });
  if (!ok) return;
  S.vista = 'conciliacion';
  await conTarea('cajero', async () => {
    const previas = await cargasPrevias(leidos.map(a => a.hash));
    const total = { conteo: {}, revisar: [], nuevas: 0, ya: 0, archivos: leidos.map(a => a.nombre), omitidas, reproceso: 0 };
    for (const [i, a] of leidos.entries()) {
      progreso(`Registrando en el libro del cajero: ${a.nombre}`, i, leidos.length);
      let cargaId;
      if (previas.has(a.hash)) { cargaId = previas.get(a.hash).id; total.reproceso++; }
      else {
        const [carga] = await q(sb.from('cargas_archivo').insert([{ sociedad_id: S.sociedadId, tipo: 'CAJERO', nombre_archivo: a.nombre, hash_contenido: a.hash, filas: a.entradas.length, usuario_id: S.perfil.id }]).select());
        cargaId = carga.id;
      }
      const lineas = buenas.filter(e => e._hash === a.hash).map(e => ({
        recibo: e.recibo, deudas: e.deudas || 1, identificacion: e.idCliente || '', nombre: e.clienteNombre || '', fecha: e.fechaPago,
        monto: e.montoRecibo, moneda: e.moneda, polizas: (e.polizaTokens || []).join(' ')
      }));
      for (let k = 0; k < lineas.length; k += 60) {
        const r = await q(sb.rpc('registrar_cajero_lineas', { p_carga_id: cargaId, p_lineas: lineas.slice(k, k + 60) }));
        total.nuevas += r.nuevas || 0; total.ya += r.ya_cargadas || 0;
        Object.entries(r.conteo || {}).forEach(([e, n]) => { total.conteo[e] = (total.conteo[e] || 0) + n; });
        (r.revisar || []).forEach(x => total.revisar.push(x));
      }
    }
    progreso(null);
    await refrescarTrasCajero();
    modalResultadoCajero(total);
  });
};
function modalResultadoCajero(t) {
  const orden = ['APLICADA', 'PREVIO_A_CARGA', 'REVISAR', 'VARIAS_POLIZAS', 'SIN_RECIBO', 'SIN_POLIZA', 'DESESTIMADA'];
  const filas = orden.filter(k => t.conteo[k]).map(k => `<tr class="border-b border-slate-100"><td class="py-1">${escapeHtml(CAJ_ESTADO_ETQ[k] || k)}</td><td class="text-right font-black tabular-nums">${t.conteo[k]}</td></tr>`).join('');
  abrirModal('Resultado de la carga del Cajero Virtual', `<div class="space-y-3 text-xs">
    <p>${t.archivos.map(escapeHtml).join(' + ')}</p>
    <div class="grid grid-cols-2 gap-2"><div class="p-2.5 rounded-xl bg-emerald-50 text-center"><div class="text-xl font-black">${t.nuevas}</div><div class="font-bold">Líneas nuevas en el libro</div></div><div class="p-2.5 rounded-xl bg-slate-50 text-center"><div class="text-xl font-black">${t.ya}</div><div class="font-bold">Ya estaban (se reprocesaron)</div></div></div>
    <table class="w-full">${filas || '<tr><td>Sin líneas.</td></tr>'}</table>
    ${t.omitidas ? `<div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">${t.omitidas} recibo(s) omitidos: no estaban pagados o no traían fecha válida.</div>` : ''}
    ${t.reproceso ? `<div class="p-2.5 rounded-xl bg-cyan-50 border border-cyan-200">${t.reproceso} archivo(s) ya se habían cargado: se reprocesaron sus líneas sin duplicar nada.</div>` : ''}
    ${t.revisar.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 font-bold text-amber-950">${t.revisar.length} línea(s) quedaron pendientes: revíselas en las pestañas de la pantalla. Se reintentan solas cuando llegue el vencimiento o la póliza.</div>` : ''}
    <div class="flex justify-end"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Entendido</button></div></div>`, 'max-w-lg');
}
TAREA_ETQ.cajero = 'Registrando pagos del Cajero Virtual'; TAREA_ETQ['caj-accion'] = 'Procesando';

// ---------- Filtros ----------
function cajFiltradas(lista, esLinea) {
  const mon = F('cajMon', 'TODAS'), mes = F('cajMes', 'TODOS'), a = F('agente', 'TODOS'), qt = normalizeTextKey(F('cajQ'));
  return lista.filter(x => (mon === 'TODAS' || x.moneda === mon) && (mes === 'TODOS' || String(x.mes || '').slice(0, 7) === mes)
    && (a === 'TODOS' || (a === 'SIN' ? !x.owner_id : x.owner_id === a))
    && (!qt || normalizeTextKey([x.numero_poliza, x.polizas_texto, x.recibo_cajero, x.nombre, x.identificacion, x.intermediario].join(' ')).includes(qt)));
}
const cajSumas = (l, f) => { const s = { CRC: 0, USD: 0 }; l.forEach(x => { s[x.moneda === 'USD' ? 'USD' : 'CRC'] += Number(f(x) || 0); }); return s; };
const cajMontoTxt = s => `${fmtMonto(s.CRC, 'CRC')}${s.USD ? ' • ' + fmtMonto(s.USD, 'USD') : ''}`;

VISTAS.conciliacion = () => {
  const c = ui.cajero;
  if ((!c.cargado || c.sociedad !== S.sociedadId) && !c.cargando && S.sociedadId) { c.cargando = true; setTimeout(cargarCajero, 0); }
  const cargaOk = c.cargado && c.sociedad === S.sociedadId;
  const lineasF = cajFiltradas(c.lineas || []);
  const porTab = {}; Object.keys(CAJ_TABS).forEach(k => { porTab[k] = []; });
  lineasF.forEach(l => { const t = cajTabDe(l); if (porTab[t]) porTab[t].push(l); });
  const sinPagoF = cajFiltradas(c.sinPago || []);
  const conteo = Object.fromEntries(Object.keys(CAJ_TABS).map(k => [k, k === 'SIN_PAGO' ? sinPagoF.length : porTab[k].length]));
  const tab = CAJ_TABS[c.tab] ? c.tab : 'REVISAR';
  const meses = [...new Set([...(c.lineas || []), ...(c.sinPago || [])].map(x => String(x.mes || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const mesSel = F('cajMes', 'TODOS');
  const filtros = `${btnAyuda('conciliacion')}${selAgente()}${buscador('cajQ', 'Buscar póliza, recibo o asegurado...')}
    <select data-in="cajMes" class="${SEL}"><option value="TODOS">Todos los meses</option>${meses.map(m => `<option value="${m}" ${mesSel === m ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <select data-in="cajMon" class="${SEL}">${[['TODAS', 'CRC y USD'], ['CRC', 'Colones'], ['USD', 'Dólares']].map(([v, l]) => `<option value="${v}" ${F('cajMon', 'TODAS') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const acciones = `${!esAsist() ? '<input type="file" multiple data-file="cajero" accept=".pdf,application/pdf" class="text-xs">' : ''}
    <button data-act="caj-reintentar" ${ocupado('caj-accion') ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold disabled:opacity-50" title="Vuelve a intentar ligar las líneas sin póliza o sin recibo">🔄 Reintentar pendientes</button>`;

  let cuerpo;
  if (!cargaOk) cuerpo = '<div class="p-10 text-center text-sm text-slate-500">Leyendo el libro del Cajero Virtual desde la base…</div>';
  else if (c.error) cuerpo = `<div class="p-6 text-center text-sm text-rose-800">No se pudo leer el libro: ${escapeHtml(c.error)}<div class="mt-3"><button data-act="caj-recargar" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">Reintentar lectura</button></div></div>`;
  else if (tab === 'SIN_PAGO') cuerpo = cajTablaSinPago(sinPagoF);
  else cuerpo = cajTablaLineas(porTab[tab], tab);

  return `<div class="space-y-4">
    ${cabecera('Conciliación de Pagos del Asegurado (prima) — Cajero Virtual', 'Libro acumulativo: cada pago del cajero queda guardado, se liga a su recibo y se reintenta solo hasta resolverse.', `${filtros}${acciones}`)}
    ${avisoFiltroAgente()}
    <div class="grid grid-cols-2 lg:grid-cols-6 gap-2.5">${Object.entries(CAJ_TABS).map(([k, [l]]) => `<button data-act="caj-tab" data-t="${k}" class="p-3 rounded-xl border text-left transition ${tab === k ? 'border-emerald-600 bg-emerald-50 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'}"><div class="text-xl font-black tabular-nums">${cargaOk ? conteo[k] : '…'}</div><div class="text-[11px] font-bold text-slate-700">${l}</div></button>`).join('')}</div>
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">${cuerpo}</div></div>`;
};

function cajTablaLineas(lista, tab) {
  const c = ui.cajero;
  const pg = paginar('caj-' + tab, aplicarOrden('caj', lista, { recibo: l => l.recibo_cajero, fecha: l => l.fecha_pago || '', poliza: l => l.numero_poliza || l.polizas_texto || '', cliente: l => l.nombre || '', monto: l => Number(l.monto || 0), estado: l => cajEtq(l) }), 50);
  const accionable = tab === 'REVISAR' || tab === 'SIN_POLIZA' || tab === 'SIN_RECIBO';
  const puedeSel = accionable || tab === 'DESESTIMADA';
  const todos = lista.length > 0 && lista.every(l => c.sel.has(l.id));
  const nSel = lista.filter(l => c.sel.has(l.id)).length;
  const barra = puedeSel && lista.length ? `<div class="px-4 py-2 bg-slate-900 text-white flex flex-wrap items-center gap-3 text-xs"><span class="font-extrabold">☑ ${nSel} seleccionada(s) de ${lista.length} • ${cajMontoTxt(cajSumas(lista, l => l.monto))}</span>
    ${tab === 'DESESTIMADA' ? `<button data-act="caj-restablecer" ${nSel ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl bg-emerald-600 font-extrabold disabled:opacity-40">↩ Restablecer seleccionadas</button>`
      : `<button data-act="caj-desestimar" ${nSel ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl bg-white text-slate-900 font-extrabold disabled:opacity-40">🚫 Desestimar seleccionadas (ajenas a la cartera)</button>`}
    <button data-act="caj-sel-limpiar" class="px-3 py-1.5 rounded-xl border border-slate-500 font-bold">Limpiar</button></div>` : '';
  return `${barra}<table class="w-full text-left text-xs">${thSort('caj', [puedeSel ? `<input type="checkbox" data-act="caj-sel-todos" ${todos ? 'checked' : ''}>` : '', { k: 'recibo', l: 'Recibo del cajero' }, { k: 'fecha', l: 'Fecha pago' }, { k: 'poliza', l: 'Póliza' }, { k: 'cliente', l: 'Asegurado' }, { k: 'monto', l: 'Monto', right: true }, { k: 'estado', l: 'Diagnóstico' }, '>Acción'])}
    <tbody class="divide-y divide-slate-100">${pg.filas.length ? pg.filas.map(l => {
      const rec = l.recibo_desde ? `<div class="text-[10px] text-slate-500">Recibo: ${fmtFecha(l.recibo_desde)} – ${fmtFecha(l.recibo_hasta)}</div>` : '';
      const puede = (l.estado === 'REVISAR' || l.estado === 'VARIAS_POLIZAS' || l.estado === 'SIN_POLIZA' || l.estado === 'SIN_RECIBO');
      const acc = cajAccionReparto(l) || (puede ? `<button data-act="caj-ligar" data-id="${l.id}" class="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold">🔧 Ligar a mano</button>` : '');
      return `<tr class="hover:bg-slate-50">
        <td class="px-3 py-2">${puedeSel ? `<input type="checkbox" data-act="caj-sel" data-id="${l.id}" ${c.sel.has(l.id) ? 'checked' : ''}>` : ''}</td>
        <td class="px-3 py-2 font-mono text-[11px] font-bold">${escapeHtml(l.recibo_cajero)}<div class="font-normal text-slate-500">${escapeHtml(l.identificacion || '')}</div></td>
        <td class="px-3 py-2 font-mono">${fmtFecha(l.fecha_pago)}</td>
        <td class="px-3 py-2 font-mono text-[11px]"><span class="font-bold">${escapeHtml(l.numero_poliza || l.polizas_texto || '—')}</span>${l.intermediario ? `<div class="font-sans text-[10px] text-slate-500">${mayusHtml(l.intermediario)}</div>` : ''}</td>
        <td class="px-3 py-2">${mayusHtml(l.nombre || '—')}</td>
        <td class="px-3 py-2 text-right tabular-nums font-bold">${fmtMonto(l.monto, l.moneda)}</td>
        <td class="px-3 py-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">${escapeHtml(cajEtq(l))}</span>${rec}${l.intentos > 1 ? `<div class="text-[10px] text-slate-400">${l.intentos} intentos</div>` : ''}</td>
        <td class="px-3 py-2 text-right">${acc}</td></tr>`;
    }).join('') : '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">No hay registros en esta pestaña con los filtros actuales.</td></tr>'}</tbody></table>${pg.nav}`;
}
function cajTablaSinPago(lista) {
  const pg = paginar('caj-sp', aplicarOrden('caj-sp', lista, { poliza: x => x.numero_poliza, interm: x => x.intermediario || '', venc: x => x.vigencia_desde || '', monto: x => Number(x.monto_neto ?? x.monto ?? 0), estado: x => x.estado_cobro }), 50);
  return `<div class="px-4 py-2 bg-cyan-50 border-b border-cyan-200 text-xs font-bold text-cyan-950">${lista.length} recibo(s) al cobro o vencidos sin pago • ${cajMontoTxt(cajSumas(lista.map(x => ({ ...x, monto: x.monto_neto ?? x.monto })), x => x.monto))} <span class="font-normal text-cyan-800">(las deducciones no pasan por el cajero)</span></div>
    <table class="w-full text-left text-xs">${thSort('caj-sp', [{ k: 'poliza', l: 'Póliza' }, { k: 'interm', l: 'Intermediario' }, { k: 'venc', l: 'Vigencia del recibo' }, '>Último día para pagar', { k: 'estado', l: 'Estado' }, { k: 'monto', l: 'Monto', right: true }])}
    <tbody class="divide-y divide-slate-100">${pg.filas.length ? pg.filas.map(x => `<tr class="hover:bg-slate-50"><td class="px-4 py-2 font-mono font-bold">${escapeHtml(x.numero_poliza)}<div class="font-sans font-normal text-[10px] text-slate-500">${escapeHtml(x.forma_pago || '')}${x.es_deduccion ? ' • no pasa por el cajero' : ''}</div></td>
      <td class="px-4 py-2">${mayusHtml(x.intermediario || '—')}</td><td class="px-4 py-2 font-mono">${fmtFecha(x.vigencia_desde)} – ${fmtFecha(x.vigencia_hasta)}</td>
      <td class="px-4 py-2 font-mono text-right">${fmtFecha(x.fecha_limite_pago)}</td><td class="px-4 py-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${x.estado_cobro === 'VENCIDO' ? 'bg-rose-100 text-rose-900' : 'bg-amber-100 text-amber-950'}">${x.estado_cobro === 'VENCIDO' ? 'Vencido' : 'Al cobro'}</span></td>
      <td class="px-4 py-2 text-right tabular-nums font-bold">${fmtMonto(x.monto_neto ?? x.monto, x.moneda)}${Number(x.credito_aplicado) > 0 ? `<div class="text-[10px] font-normal text-orange-800">crédito ${fmtMonto(x.credito_aplicado, x.moneda)}</div>` : ''}</td></tr>`).join('') : '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">No hay recibos sin pago con los filtros actuales.</td></tr>'}</tbody></table>${pg.nav}`;
}

// ---------- Acciones ----------
ACC['caj-tab'] = el => { ui.cajero.tab = el.dataset.t; ui.cajero.sel.clear(); ui.pagina = {}; render(); };
ACC['caj-recargar'] = () => { ui.cajero.cargado = false; render(); };
ACC['caj-sel'] = el => { const s = ui.cajero.sel; if (el.checked) s.add(el.dataset.id); else s.delete(el.dataset.id); render(); };
ACC['caj-sel-todos'] = el => { const c = ui.cajero; cajFiltradas(c.lineas || []).filter(l => cajTabDe(l) === c.tab).forEach(l => { if (el.checked) c.sel.add(l.id); else c.sel.delete(l.id); }); render(); };
ACC['caj-sel-limpiar'] = () => { ui.cajero.sel.clear(); render(); };
ACC['caj-reintentar'] = () => conTarea('caj-accion', async () => {
  const r = await q(sb.rpc('reintentar_cajero_pendientes', { p_sociedad: S.sociedadId }));
  await refrescarTrasCajero();
  const n = Object.values(r || {}).reduce((a, b) => a + Number(b), 0), ap = Number((r || {}).APLICADA || 0);
  toast(`${n} línea(s) reintentadas: ${ap} se aplicaron.`, ap ? 'success' : 'info');
});
ACC['caj-desestimar'] = () => {
  const ids = [...ui.cajero.sel]; if (!ids.length) return;
  abrirModal(`Desestimar ${ids.length} pago(s) del cajero`, `<form data-form="caj-desestimar" class="space-y-3 text-xs">
    <p class="text-slate-600">Se marcan como ajenas a la cartera y salen de las pestañas de trabajo. Puede restablecerlas después desde «Desestimadas».</p>
    <div><label class="block font-bold text-slate-700 mb-1">Motivo *</label><input name="motivo" required value="Pago ajeno a la cartera" class="${INPUT}"></div>
    ${modalBtns('Desestimar')}</form>`);
};
FORMS['caj-desestimar'] = fd => conTarea('caj-accion', async () => {
  const ids = [...ui.cajero.sel];
  const n = await q(sb.rpc('desestimar_cajero_lineas', { p_ids: ids, p_motivo: String(fd.get('motivo') || '').trim() }));
  cerrarModal(); await refrescarTrasCajero(); toast(`${n} pago(s) desestimados.`, 'info');
});
ACC['caj-restablecer'] = () => conTarea('caj-accion', async () => {
  const ids = [...ui.cajero.sel]; if (!ids.length) return;
  const r = await q(sb.rpc('restablecer_cajero_lineas', { p_ids: ids }));
  await refrescarTrasCajero();
  toast(`Restablecidas: ${Object.entries(r || {}).map(([k, n]) => `${n} ${(CAJ_ESTADO_ETQ[k] || k).toLowerCase()}`).join(', ') || '0'}.`, 'info');
});

// Ligar a mano: póliza + recibo sin pago elegido por el usuario (RPC resolver_cajero_linea)
const recibosLigables = polizaId => (S.recibos || []).filter(r => r.poliza_id === polizaId && !r.pago_id && r.estado_cobro !== 'ANULADO' && (r.estado_cobro !== 'PAGADO' || r.pago_inferido))
  .sort((a, b) => String(a.vigencia_desde).localeCompare(String(b.vigencia_desde)));
function polizaPorNumeroCaj(txt) {
  const t = String(txt || '').replace(/[\s-]/g, '').toUpperCase(); if (!t) return null;
  const vis = polVisibles(); let c = vis.filter(p => String(p.numero_poliza).toUpperCase() === t);
  if (!c.length && t.length >= 14) c = vis.filter(p => String(p.numero_poliza).toUpperCase().slice(0, 14) === t.slice(0, 14));
  if (!c.length) c = vis.filter(p => String(p.numero_poliza).toUpperCase().endsWith(t));
  return c.length === 1 ? c[0] : (c.length ? 'VARIAS' : null);
}
function modalLigar(l, numero) {
  const pol = numero ? polizaPorNumeroCaj(numero) : null;
  const rec = pol && pol !== 'VARIAS' ? recibosLigables(pol.id) : [];
  const cand = l.recibo_candidato_id ? (S.recibos || []).find(r => r.id === l.recibo_candidato_id) : null;
  abrirModal(`Ligar a mano — recibo del cajero ${l.recibo_cajero} (${fmtMonto(l.monto, l.moneda)})`, `<div class="space-y-3 text-xs">
    <div class="p-3 rounded-xl bg-amber-50 border border-amber-200"><div><strong>Asegurado:</strong> ${mayusHtml(l.nombre || '—')} (${escapeHtml(l.identificacion || 'sin ID')})</div>
      <div><strong>Póliza(s) del cajero:</strong> <span class="font-mono">${escapeHtml(l.polizas_texto || '—')}</span> • <strong>Fecha pago:</strong> ${fmtFecha(l.fecha_pago)}</div>
      <div><strong>Diagnóstico:</strong> ${escapeHtml(cajEtq(l))}</div>
      ${cand && l.motivo === 'POSIBLE_DOBLE' ? `<div class="text-rose-800 font-bold">El recibo ${fmtFecha(cand.vigencia_desde)} – ${fmtFecha(cand.vigencia_hasta)} ya tiene un pago. Ligue este solo si es de otro período.</div>` : ''}</div>
    <form data-form="caj-ligar-buscar" class="flex gap-2 items-end"><input type="hidden" name="id" value="${l.id}">
      <div class="flex-1"><label class="block font-bold text-slate-700 mb-1">Póliza (número completo o últimos dígitos)</label><input name="num" list="dl-caj-pol" value="${escapeHtml(numero || '')}" class="${INPUT} font-mono uppercase"></div>
      <datalist id="dl-caj-pol">${polVisibles().map(p => `<option value="${escapeHtml(p.numero_poliza)}">${mayusHtml(clienteDe(p).nombre || '')}</option>`).join('')}</datalist>
      <button class="px-3 py-2 rounded-xl bg-slate-800 text-white font-extrabold">Buscar recibos</button></form>
    ${pol === 'VARIAS' ? '<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-bold">Ese texto coincide con varias pólizas: digite el número completo.</div>' : ''}
    ${numero && !pol ? '<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-bold">No hay ninguna póliza de la cartera visible con ese número.</div>' : ''}
    ${pol && pol !== 'VARIAS' ? `<form data-form="caj-ligar" class="space-y-2"><input type="hidden" name="id" value="${l.id}"><input type="hidden" name="poliza" value="${pol.id}">
      <div class="font-bold text-slate-800">Recibos sin pagar de ${escapeHtml(pol.numero_poliza)} (${mayusHtml(ownerNombre(pol.owner_id))})</div>
      ${rec.length ? rec.map((r, i) => `<label class="flex items-center gap-2 p-2 rounded-lg border border-slate-200 hover:bg-slate-50"><input type="radio" name="recibo" value="${r.id}" ${i === 0 ? 'checked' : ''}> <span class="font-mono">${fmtFecha(r.vigencia_desde)} – ${fmtFecha(r.vigencia_hasta)}</span> <span class="text-slate-500">cuota ${escapeHtml(String(r.numero_cuota || '—'))}</span> <span class="ml-auto font-bold tabular-nums">${fmtMonto((ui.verif.idx.get(r.id) || {}).monto_neto ?? r.monto_confirmado ?? r.monto_esperado, r.moneda)}</span></label>`).join('')
        : '<div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600">Esa póliza no tiene recibos sin pagar. Cuando cargue el vencimiento, la línea se reintenta sola.</div>'}
      ${rec.length ? modalBtns('Ligar pago a este recibo') : ''}</form>` : ''}
  </div>`, 'max-w-xl');
}
ACC['caj-ligar'] = el => { const l = (ui.cajero.lineas || []).find(x => x.id === el.dataset.id); if (l) modalLigar(l, l.numero_poliza || (l.polizas_texto || '').split(/[\s,;/]+/)[0] || ''); };
FORMS['caj-ligar-buscar'] = fd => { const l = (ui.cajero.lineas || []).find(x => x.id === fd.get('id')); if (l) modalLigar(l, String(fd.get('num') || '')); };
FORMS['caj-ligar'] = fd => conTarea('caj-accion', async () => {
  const recibo = fd.get('recibo'); if (!recibo) throw new Error('Elija el recibo al que se liga el pago.');
  await q(sb.rpc('resolver_cajero_linea', { p_linea: fd.get('id'), p_poliza: fd.get('poliza'), p_recibo: recibo }));
  cerrarModal(); await refrescarTrasCajero(); toast('Pago ligado al recibo.');
});
