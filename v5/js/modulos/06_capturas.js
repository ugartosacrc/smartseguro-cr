// =========================================================================
// VISTA: CAPTURAS (5 CANALES: DAÑOS, RT, CAJERO, RECIBO IND., COMISIONES INS)
// =========================================================================
function leerHojaFilas(wb, preferida) {
  const nombre = (preferida && wb.SheetNames.includes(preferida)) ? preferida : wb.SheetNames[0];
  // v4.1.1: Excel muestra enteros de 12+ dígitos (DIMEX, pólizas) como 1.156E+11; se usa el valor real de la celda.
  const hoja = wb.Sheets[nombre];
  Object.keys(hoja).forEach(k => {
    const c = hoja[k];
    if (k[0] !== '!' && c && c.t === 'n' && Number.isInteger(c.v) && Math.abs(c.v) >= 1e10 && Math.abs(c.v) <= Number.MAX_SAFE_INTEGER) c.w = String(c.v);
  });
  const m = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: '', raw: false, dateNF: 'dd/mm/yyyy' });
  let h = 0; while (h < Math.min(6, m.length) && m[h].filter(x => String(x).trim() !== '').length < 4) h++;
  const enc = (m[h] || []).map(x => String(x).trim());
  return { nombre, filas: m.slice(h + 1).filter(r => r.some(x => String(x).trim() !== '')).map(r => Object.fromEntries(enc.map((k, i) => [k, r[i] === undefined ? '' : r[i]]))) };
}
async function leerLibro(file) { return XLSX.read(await file.arrayBuffer(), { type: 'array' }); }

function ownerCaptura() {
  if (!esAdmin()) return ownerPorDefecto();
  const l = getOwners();
  if (ui.capOwner === SIN_ASIGNAR) return SIN_ASIGNAR;
  if (ui.capOwner && l.some(x => x.id === ui.capOwner)) return ui.capOwner;
  // v5.0.0-a3: los archivos del INS traen toda la agencia; por defecto lo nuevo queda sin asignar
  if (ui.capOwner === undefined || ui.capOwner === null) { ui.capOwner = SIN_ASIGNAR; return SIN_ASIGNAR; }
  ui.capOwner = ownerPorDefecto();
  return ui.capOwner;
}
function filasCaptura() { const c = ui.cap; return c.filas.filter(f => !c.exCli.has(f.cliente.cedula) && !c.exPol.has(f.numeroPoliza)); }

ARCHIVOS.vencimientos = async files => {
  if (!getOwners().length) throw new Error('Primero crea un Intermediario en la sociedad (Parámetros → Usuarios).');
  const todasFilas = [], todosAvisos = [], nombres = [], archivos = [];
  // v5.0.0-a3: huella de cada archivo; un archivo idéntico ya cargado no se repite.
  const huellas = []; for (const file of files) { progreso('Leyendo archivos', huellas.length, files.length); huellas.push(await huellaArchivo(file)); }
  const previas = await cargasPrevias(huellas);
  for (const [fi, file] of files.entries()) {
    const hash = huellas[fi], prev = previas.get(hash);
    if (prev) { todosAvisos.unshift(`${file.name}: YA CARGADO el ${fmtFecha(String(prev.created_at).slice(0, 10))} (como «${prev.nombre_archivo}»). Se omitió para no repetirlo.`); continue; }
    const wb = await leerLibro(file); let tipoArch = null;
    for (const sh of wb.SheetNames) {
      const { nombre, filas } = leerHojaFilas(wb, sh);
      if (!filas.length) continue;
      const tipo = detectarTipoReporteVencimientos(filas);
      if (!tipo) { todosAvisos.push(`${file.name} [${nombre}]: formato no reconocido (debe ser Daños o RT).`); continue; }
      const r = tipo === 'RT' ? parseVencimientosRT(filas, nombre) : parseVencimientosDanos(filas);
      nombres.push(`${file.name} (${tipo})`);
      r.filas.forEach(f => { f._hash = hash; });
      if (!tipoArch) tipoArch = tipo === 'RT' ? 'VENC_RT' : 'VENC_DANOS';
      todasFilas.push(...r.filas);
      r.avisos.forEach(a => todosAvisos.push(`${file.name} → ${a}`));
    }
    if (tipoArch) {
      const meses = {}; todasFilas.filter(f => f._hash === hash && f.fechaVencimiento).forEach(f => { const m = f.fechaVencimiento.slice(0, 7); meses[m] = (meses[m] || 0) + 1; });
      const mes = Object.keys(meses).sort((a, b) => meses[b] - meses[a])[0];
      archivos.push({ nombre: file.name, hash, tipo: tipoArch, periodo: mes ? mes + '-01' : null });
    }
  }
  progreso(null);
  if (!todasFilas.length && previas.size) throw new Error(todosAvisos.filter(a => /YA CARGADO/.test(a)).join('\n') || 'Archivo ya cargado.');
  if (!todasFilas.length) throw new Error('No se encontraron filas válidas en los archivos seleccionados.');
  const dep = depurarFilasVencimientos(todasFilas); dep.avisos.forEach(a => todosAvisos.unshift(a));
  const idPend = resolverIdentificacionesDanadas(dep.filas);
  const idAuto = dep.filas.filter(f => f.cliente.autoCorregida).length;
  if (idAuto) todosAvisos.unshift(`${idAuto} fila(s) con identificación dañada en el archivo se reconocieron automáticamente (corrección guardada o póliza ya registrada).`);
  ui.cap = { archivo: [...new Set(nombres)].join(' + '), archivos, todasLineas: todasFilas, filas: dep.filas, avisos: todosAvisos, exCli: new Set(), exPol: new Set(), reasignar: false, paso: 1, idPend, idCorr: {} };
  if (idPend.length) setTimeout(() => toast(`URGENTE: ${idPend.length} asegurado(s) con la identificación dañada en el archivo. Corríjalos en la compuerta antes de continuar.`, 'error'), 50);
  toast(`${todasFilas.length} filas leídas de ${files.length} archivo(s).`, 'info');
};
CAMBIOS['cap-owner'] = el => { ui.capOwner = el.value; if (el.value !== SIN_ASIGNAR) S.activoOwnerId = el.value; render(); };
ACC['cap-reasignar'] = () => { ui.cap.reasignar = false; render(); };  // a19: el traslado forzado en la carga se retiró (v3.31)
ACC['cap-cli'] = el => { const s = ui.cap.exCli, k = el.dataset.k; if (el.checked) s.delete(k); else s.add(k); render(); };
ACC['cap-pol'] = el => { const s = ui.cap.exPol, k = el.dataset.k; if (el.checked) s.delete(k); else s.add(k); render(); };
ACC['cap-cli-todos'] = el => {
  const c = ui.cap, owner = ownerCaptura();
  const ceds = c.filas.filter(f => f.cliente.cedula && !S.clientes.some(x => x.owner_id === owner && x.cedula === f.cliente.cedula)).map(f => f.cliente.cedula);
  if (el.checked) ceds.forEach(k => c.exCli.delete(k)); else ceds.forEach(k => c.exCli.add(k));
  render();
};
ACC['cap-pol-todos'] = el => {
  const c = ui.cap;
  const nums = planificarImportacion(c.filas, ownerCaptura(), !!c.reasignar).nuevas.map(f => f.numeroPoliza);
  if (el.checked) nums.forEach(k => c.exPol.delete(k)); else nums.forEach(k => c.exPol.add(k));
  render();
};
ACC['cap-cancelar'] = () => { ui.cap = null; render(); };
ACC['cap-paso'] = el => { if (Number(el.dataset.p) === 2 && (ui.cap.idPend || []).length) throw new Error('Corrija primero las identificaciones dañadas (alerta urgente).'); ui.cap.paso = Number(el.dataset.p) || 1; render(); };
CAMBIOS['cap-idcorr'] = el => { ui.cap.idCorr[el.dataset.k] = el.value; };
ACC['cap-idcorr-ok'] = () => {
  const c = ui.cap; const listas = [], malas = [];
  c.idPend.forEach(x => {
    const v = sanitizeCedula(c.idCorr[x.clave] || '');
    if (!v) return;
    if (idDanada(v) || v.length < 9) { malas.push(x.nombre); return; }
    c.filas.forEach(f => { if (f.cliente.idArchivo && claveIdDanada(f) === x.clave) f.cliente.cedula = v; });
    listas.push(x.clave);
  });
  c.idPend = c.idPend.filter(x => !listas.includes(x.clave));
  render();
  if (malas.length) toast(`Identificación no válida para: ${malas.join(', ')} (mínimo 9 caracteres, sin notación científica).`, 'error');
  else if (listas.length) toast(`${listas.length} identificación(es) corregidas. Quedarán reconocidas en las próximas cargas.`);
};
// v4.3: carga separada de asegurados (columna izquierda); las pólizas se cargan con su propio botón.
ACC['cap-aplicar-cli'] = () => conTarea('cap', async () => {
  if ((ui.cap.idPend || []).length) throw new Error('Corrija primero las identificaciones dañadas (alerta urgente).');
  const owner = ownerCaptura();
  const plan = planificarImportacion(filasCaptura(), owner, !!ui.cap.reasignar);
  if (plan.omitidas.some(o => o.motivo === 'Sin intermediario destino válido')) throw new Error('Elija el intermediario destino para los asegurados nuevos.');
  const r = await aplicarImportacion({ ...plan, nuevas: [], actualizadas: [], repartidasOtrasCarteras: 0 }, owner);
  toast(`${r.clientes} asegurado(s) nuevos cargados. Ahora puede cargar las pólizas.`);
});
ACC['cap-aplicar'] = () => conTarea('cap', async () => {
  if ((ui.cap.idPend || []).length) throw new Error('Corrija primero las identificaciones dañadas (alerta urgente).');
  const owner = ownerCaptura();
  const plan = planificarImportacion(filasCaptura(), owner, !!ui.cap.reasignar);
  if (plan.omitidas.some(o => o.motivo === 'Sin intermediario destino válido')) throw new Error('Elija el intermediario destino para las pólizas y asegurados nuevos.');
  progreso('Guardando pólizas y asegurados', null, null);
  const r = await aplicarImportacion(plan, owner);
  // v5.0.0-a3: cada línea (de todos los meses cargados) confirma su recibo
  let resRecibos = null;
  try {
    const excl = new Set([...ui.cap.exPol]), exclCli = new Set([...ui.cap.exCli]);
    const lineas = (ui.cap.todasLineas || []).filter(f => !excl.has(f.numeroPoliza) && !exclCli.has(f.cliente.cedula));
    resRecibos = await confirmarRecibosVencimientos(ui.cap.archivos || [], lineas);
  } catch (e) { toast('Las pólizas se guardaron, pero no se pudieron confirmar los recibos: ' + errMsg(e), 'error'); }
  const numsEnReporte = new Set([...plan.nuevas, ...plan.actualizadas].map(f => f.numeroPoliza));
  S.polizas.forEach(p => {
    if (p.sociedad_id === S.sociedadId) p.en_reporte_vencimientos = numsEnReporte.has(p.numero_poliza);
  });
  savePrefs({ ultimoReporteVencimientos: { archivo: ui.cap.archivo, fecha: getTodayISO(), ownerId: owner } });
  ui.cap = null;
  if (resRecibos) modalResultadoCarga(resRecibos);
  toast(`Importación lista: ${r.nuevas} pólizas nuevas, ${r.actualizadas} actualizadas (${r.repartidas} repartidas a su cartera actual), ${r.clientes} asegurados nuevos.` + (r.fechas && (r.fechas.revisar || r.fechas.sinContrato || r.fechas.sinEmision) ? ` Fechas: ${r.fechas.sinContrato} sin contrato y ${r.fechas.sinEmision} sin emisión (por definir en la ficha)${r.fechas.revisar ? `, ${r.fechas.revisar} con vigencia por revisar` : ''}.` : ''), r.fechas && r.fechas.revisar ? 'info' : 'success');
});

function modalReciboIndividual(pref = {}) {
  const ins = S.cat.aseguradoras.find(a => esAseguradoraINS(a));
  const asegId = pref.aseguradora_id || (ins && ins.id) || (S.cat.aseguradoras[0] || {}).id;
  const lineas = S.cat.lineas.filter(l => l.aseguradora_id === asegId && lineaHabilitada(l)).sort((a, b) => (a.ramo + a.nombre).localeCompare(b.ramo + b.nombre));
  const pDesde = pref.periodoPagoDesde || pref.fechaDesde || getTodayISO();
  const pHasta = pref.periodoPagoHasta || addMonthsISO(pDesde, 1);
  const formaDed = pref.formaPago || deducirFormaPagoPeriodo(pDesde, pHasta);
  const noRenueva = lineaNoRenueva(pref.linea_id);
  // v4.5: el contrato solo se propone si se conoce: no renueva = período del recibo; anual = el recibo; lo leído del comprobante;
  // si no, queda en blanco («por definir») para que el usuario lo complete en la ficha.
  const vigDesde = noRenueva ? pDesde : (pref.fechaDesde || (formaDed === 'Anual' ? pDesde : ''));
  const vigHasta = noRenueva ? pHasta : (vigDesde ? (pref.fechaHasta || addMonthsISO(vigDesde, 12)) : '');
  const proxVenc = pref.proximoVencimiento || pHasta;
  const origenPago = ORIGENES_PAGO.includes(pref.origen) ? pref.origen : 'COMPROBANTE';
  const titulo = origenPago === 'CAJERO'
    ? `Vía 2: Crear Asegurado y Póliza desde Recibo ${escapeHtml(pref.recibo || '')} del Cajero Virtual`
    : '4. Alta de Póliza Nueva (Emisión) desde Comprobante / Recibo de Pago';

  abrirModal(titulo, `
    <div class="space-y-3 text-xs">
      <div class="p-3 rounded-xl bg-cyan-50 border border-cyan-200 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="font-extrabold text-cyan-950">📄 Extraer datos automáticamente desde Comprobante de Pago (.pdf)</div>
          <div class="text-[11px] text-cyan-800">El período pagado del recibo define la <strong>Forma de Pago</strong> y el <strong>Próximo Vencimiento</strong>; la vigencia anual se fija a <strong>1 año</strong>.</div>
        </div>
        <input type="file" data-file="recibo-pdf" accept=".pdf,application/pdf" class="text-xs">
      </div>
      ${origenPago === 'CAJERO' ? `<div class="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950">El Cajero Virtual no trae forma de pago ni vigencias: se crea como <strong>Renovación</strong> con los datos disponibles y la póliza queda <strong>pendiente de verificación</strong>. Al cambiar la forma de pago se recalcula el período pagado.</div>` : ''}
      <form data-form="recibo-ind" class="space-y-3">
        <input type="hidden" name="origen" value="${origenPago}">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${campo('recibo', 'N° Recibo / Comprobante', { req: true, val: pref.recibo || '' })}
          ${campo('numero_poliza', 'N° Póliza', { req: true, val: pref.numeroPoliza || '' })}
          ${campo('fecha_pago', 'Fecha de Pago del Recibo', { tipo: 'date', req: true, val: pref.fechaPago || getTodayISO() })}
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${campo('cedula', 'Cédula / ID Asegurado', { req: true, val: pref.cedula || '', extra: 'data-act-change="ri-cedula"' })}
          ${campo('asegurado', 'Nombre del Asegurado', { req: true, val: pref.asegurado || '' })}
          ${campo('telefono', 'Teléfono (8 dígitos)', { val: pref.telefono || '' })}
        </div>
        <div id="ri-cli-card" class="text-[11px]">
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          ${selectCampo('aseguradora_id', 'Aseguradora', S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre)).map(a => [a.id, a.nombre]), asegId)}
          ${selectCampo('linea_id', 'Línea / Ramo', [['', '— Seleccionar línea —']].concat(lineas.map(l => [l.id, `${l.ramo} — ${l.nombre}${l.renovable === false ? ' (no renueva)' : ''}`])), pref.linea_id || '', false, 'data-act-change="recibo-fechas"')}
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          ${selectCampo('moneda', 'Moneda', [['CRC', 'CRC ₡'], ['USD', 'USD $']], pref.moneda || 'CRC')}
          ${campo('monto', 'Monto Pagado en Recibo', { tipo: 'number', req: true, val: pref.monto || '', extra: 'step="0.01" min="0.01"' })}
          ${selectCampo('forma_pago', 'Forma de Pago', FORMAS_PAGO.map(x => [x, x]), formaDed, true, 'data-act-change="recibo-forma"')}
          ${selectCampo('tipo_movimiento', 'Movimiento', MOVIMIENTOS.map(x => [x, x]), pref.tipoMovimiento || 'Emisión')}
        </div>
        <div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
          <div class="font-extrabold text-emerald-950">📅 Período Cubierto por el Recibo vs. Vigencia Anual del Contrato:</div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            ${campo('periodo_pago_desde', 'Recibo Pagado Desde (Fecha Emisión Ancla)', { tipo: 'date', req: true, val: pDesde, extra: 'data-act-change="recibo-fechas"' })}
            ${campo('periodo_pago_hasta', 'Recibo Pagado Hasta (= Próximo Vencimiento)', { tipo: 'date', req: true, val: pHasta, extra: 'data-act-change="recibo-fechas"' })}
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            ${campo('fecha_desde', 'Vigencia Contrato Desde (opcional)', { tipo: 'date', val: vigDesde })}
            ${campo('fecha_hasta', noRenueva ? 'Vigencia Hasta (= período del recibo, no renueva)' : 'Vigencia Contrato Hasta (1 Año)', { tipo: 'date', val: vigHasta })}
            ${campo('fecha_limite', 'Último día para pagar (Gracia)', { tipo: 'date', val: pref.fechaLimite || addBusinessDaysISO(proxVenc, 10) })}
          </div>
        </div>
        ${esAdmin() ? selectCampo('owner_id', 'Cartera Intermediario destino', ownerPorDefecto() ? getOwners().map(o => [o.id, mayus(o.nombre)]) : ownerOptsElegir(), ownerPorDefecto()) : `<input type="hidden" name="owner_id" value="${ownerPorDefecto()}">`}
        ${modalBtns('Crear Póliza y Aplicar Recibo')}
      </form>
    </div>
  `, 'max-w-3xl');
}
ACC['recibo-ind-abrir'] = () => modalReciboIndividual();
function prefDesdeFormRecibo(fd, pDesde, pHasta, forma) {
  return {
    recibo: fd.recibo, numeroPoliza: fd.numero_poliza, fechaPago: fd.fecha_pago,
    cedula: fd.cedula, asegurado: fd.asegurado, telefono: fd.telefono,
    aseguradora_id: fd.aseguradora_id, linea_id: fd.linea_id,
    moneda: fd.moneda, monto: fd.monto, formaPago: forma, tipoMovimiento: fd.tipo_movimiento, origen: fd.origen,
    periodoPagoDesde: pDesde, periodoPagoHasta: pHasta,
    fechaDesde: pDesde, fechaHasta: lineaNoRenueva(fd.linea_id) ? pHasta : addMonthsISO(pDesde, 12),
    proximoVencimiento: pHasta, fechaLimite: addBusinessDaysISO(pHasta, 10)
  };
}
CAMBIOS['recibo-fechas'] = el => {
  const fd = Object.fromEntries(new FormData(el.form));
  const pDesde = fd.periodo_pago_desde || getTodayISO();
  const pHasta = fd.periodo_pago_hasta || addMonthsISO(pDesde, 1);
  modalReciboIndividual(prefDesdeFormRecibo(fd, pDesde, pHasta, deducirFormaPagoPeriodo(pDesde, pHasta)));
};
// v4.1.1: al elegir la forma de pago se recalcula el período pagado (trimestral = 3 meses, etc.).
CAMBIOS['recibo-forma'] = el => {
  const fd = Object.fromEntries(new FormData(el.form));
  const pDesde = fd.periodo_pago_desde || getTodayISO();
  modalReciboIndividual(prefDesdeFormRecibo(fd, pDesde, addMonthsISO(pDesde, mesesCiclo(fd.forma_pago)), fd.forma_pago));
};
ARCHIVOS['recibo-pdf'] = async files => {
  const buf = await files[0].arrayBuffer();
  const pages = await extractPdfTextLines(buf);
  const datos = parseComprobantePagoIndividualPdf(pages);
  modalReciboIndividual(datos);
  toast(`Comprobante leído: Forma de pago "${datos.formaPago}", vigencia anual ${fmtFecha(datos.fechaDesde)} → ${fmtFecha(datos.fechaHasta)}.`, 'info');
};
// v4.3: al digitar la cédula se muestra si el asegurado ya existe (crear solo la póliza), es nuevo o está en otra cartera.
function tarjetaClienteRecibo() {
  const form = document.querySelector('form[data-form="recibo-ind"]'); const box = document.getElementById('ri-cli-card');
  if (!form || !box) return;
  const ced = sanitizeCedula(form.cedula.value), nom = form.asegurado, tel = form.telefono, sel = form.owner_id;
  const enSoc = ced ? S.clientes.filter(c => c.sociedad_id === S.sociedadId && c.cedula === ced) : [];
  // Sin intermediario elegido («Toda la sociedad»): se toma la cartera donde ya está el asegurado.
  if (sel && !sel.value && enSoc[0]) sel.value = enSoc[0].owner_id;
  const owner = sel ? sel.value : '';
  const propio = enSoc.find(c => c.owner_id === owner);
  const otro = !propio && enSoc[0];
  [nom, tel].forEach(x => { if (x) { x.readOnly = false; x.classList.remove('bg-slate-100'); } });
  if (!ced) { box.innerHTML = ''; return; }
  const pols = c => S.polizas.filter(p => p.cliente_id === c.id).map(p => p.numero_poliza).slice(0, 6).join(', ');
  if (propio) {
    nom.value = propio.nombre || nom.value; if (tel) tel.value = propio.telefono || '';
    [nom, tel].forEach(x => { if (x) { x.readOnly = true; x.classList.add('bg-slate-100'); } });
    box.innerHTML = `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300"><strong>✅ Asegurado existente</strong> — ${mayusHtml(propio.nombre)} • Tel. ${escapeHtml(propio.telefono || '—')} • Cartera ${escapeHtml(ownerNombre(propio.owner_id))}<div class="text-slate-600">Pólizas: ${escapeHtml(pols(propio) || 'ninguna')}. Se usan sus datos y solo se crea la póliza.</div></div>`;
  } else if (otro) {
    box.innerHTML = `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300"><strong>⚠️ El asegurado está en otra cartera</strong> — ${mayusHtml(otro.nombre)} (${escapeHtml(ownerNombre(otro.owner_id))}). Pólizas: ${escapeHtml(pols(otro) || 'ninguna')}.
      ${sel ? `<button type="button" data-act="ri-usar-cartera" data-owner="${otro.owner_id}" class="ml-2 px-2 py-1 rounded-lg bg-amber-600 text-white font-bold">Crear la póliza en esa cartera</button>` : ''}<div class="text-slate-600">Si sigue en la cartera elegida, el asegurado queda duplicado en dos carteras.</div></div>`;
  } else {
    box.innerHTML = `<div class="p-2.5 rounded-xl bg-sky-50 border border-sky-300"><strong>🆕 Asegurado nuevo</strong> — se crearán el asegurado y la póliza.</div>`;
  }
}
CAMBIOS['ri-cedula'] = () => tarjetaClienteRecibo();
ACC['ri-usar-cartera'] = el => { const f = document.querySelector('form[data-form="recibo-ind"]'); if (f && f.owner_id) { f.owner_id.value = el.dataset.owner; tarjetaClienteRecibo(); } };
document.addEventListener('change', e => { if (e.target && e.target.name === 'owner_id' && e.target.form && e.target.form.dataset.form === 'recibo-ind') tarjetaClienteRecibo(); });
FORMS['recibo-ind'] = fd => conTarea('recibo-ind', async () => {
  const owner = fd.get('owner_id'); const dueno = S.cat.perfiles.find(x => x.id === owner);
  if (!dueno) throw new Error('Selecciona una cartera válida.');
  const ced = sanitizeCedula(fd.get('cedula'));
  const numPol = String(fd.get('numero_poliza')).trim().toUpperCase();
  const recibo = String(fd.get('recibo')).trim().toUpperCase();
  const monto = roundMoney(fd.get('monto'));
  if (!(monto > 0)) throw new Error('El monto pagado debe ser mayor a cero.');

  const pDesde = fd.get('periodo_pago_desde') || fd.get('fecha_desde');
  const pHasta = fd.get('periodo_pago_hasta') || addMonthsISO(pDesde, mesesCiclo(fd.get('forma_pago')));
  const noRenueva = lineaNoRenueva(fd.get('linea_id'));
  const vigDesdeUsuario = !noRenueva && fd.get('fecha_desde');
  const vigDesde = noRenueva ? pDesde : (fd.get('fecha_desde') || (fd.get('forma_pago') === 'Anual' ? pDesde : null));
  const vigHasta = noRenueva ? pHasta : (vigDesde ? (fd.get('fecha_hasta') || addMonthsISO(vigDesde, 12)) : null);
  const origenVig = !vigDesde ? null : (vigDesdeUsuario ? 'USUARIO' : 'CALCULADA');
  // v4.3: en pólizas INS de 16 caracteres el módulo del número manda sobre el formulario (00 = Emisión).
  const tipoMov = numPol.length === 16 && /^\d{2}$/.test(numPol.slice(-2)) ? (numPol.slice(-2) === '00' ? 'Emisión' : 'Renovación') : (fd.get('tipo_movimiento') || 'Emisión');
  const modPol = numPol.length === 16 ? numPol.slice(-2) : (tipoMov === 'Emisión' ? '00' : '01');
  const origenPago = ORIGENES_PAGO.includes(fd.get('origen')) ? fd.get('origen') : 'COMPROBANTE';

  let cli = S.clientes.find(c => c.owner_id === owner && c.cedula === ced);
  if (!cli) {
    cli = await guardarCliente({
      sociedad_id: dueno.sociedad_id, owner_id: owner, cedula: ced,
      nombre: String(fd.get('asegurado')).trim(), telefono: telefonoCliente(fd.get('telefono')) || null, verificado: false, identidad_verificada: false, contacto_verificado: false
    });
  }
  const lin = S.cat.lineas.find(l => l.id === fd.get('linea_id'));
  let pol = S.polizas.find(p => p.sociedad_id === dueno.sociedad_id && p.numero_poliza === numPol);
  if (!pol) {
    const nuevaPol = {
      id: uid(), sociedad_id: dueno.sociedad_id, owner_id: owner, cliente_id: cli.id,
      aseguradora_id: fd.get('aseguradora_id'), linea_id: lin ? lin.id : null, ramo: lin ? lin.ramo : null,
      numero_poliza: numPol, mod_poliza: modPol, forma_pago: fd.get('forma_pago'), tipo_movimiento: tipoMov,
      moneda: fd.get('moneda'), prima_total: monto,
      fecha_emision: null, fecha_emision_origen: null,
      vigencia_contrato_desde: vigDesde, vigencia_contrato_hasta: vigHasta, vigencia_contrato_origen: origenVig,
      fecha_desde: vigDesde, fecha_hasta: vigHasta,
      fecha_vencimiento: pDesde,
      fecha_limite_pago: fd.get('fecha_limite') || addBusinessDaysISO(pHasta, 10),
      numero_cuota: 1, cancelada_manual: false, verificado: false, notificaciones: []
    };
    await guardarPolizaManual(nuevaPol);
    pol = S.polizas.find(p => p.id === nuevaPol.id) || nuevaPol;
  }
  // v4.1.1: 'RECIBO_INDIVIDUAL' violaba pagos_origen_check (solo CAJERO, COMPROBANTE, EXTERNO, MANUAL).
  const ap = await registrarPago(pol, { monto, fecha: fd.get('fecha_pago'), referencia: recibo, origen: origenPago });
  if (pHasta && ap.poliza.fecha_vencimiento !== pHasta) {
    const limExacta = fd.get('fecha_limite') || addBusinessDaysISO(pHasta, 10);
    await actualizarPoliza(pol.id, { fecha_vencimiento: pHasta, fecha_limite_pago: limExacta });
    ap.poliza.fecha_vencimiento = pHasta;
  }
  if (origenPago === 'CAJERO' && ui.concil) {
    const it = ui.concil.items.find(x => String(x.recibo).toUpperCase() === recibo);
    if (it) { it.estado = 'DUPLICADO'; it.nota = 'Aplicado por Vía 2 (póliza nueva pendiente de verificación)'; }
  }
  cerrarModal();
  toast(`Póliza ${numPol} creada (${tipoMov}, pendiente de verificación) y recibo ${recibo} aplicado.`);
});

VISTAS.capturas = () => {
  const c = ui.cap; let gate = '';
  if (c) {
    const owner = ownerCaptura(), filas = filasCaptura(), plan = planificarImportacion(filas, owner, !!c.reasignar);
    const todosCli = new Map(); c.filas.forEach(f => { const ya = S.clientes.some(x => x.owner_id === owner && x.cedula === f.cliente.cedula); if (f.cliente.cedula && !ya) todosCli.set(f.cliente.cedula, f.cliente); });
    const planTodo = planificarImportacion(c.filas, owner, !!c.reasignar);
    const polNuevas = planTodo.nuevas;
    const porIdPol = new Map(S.polizas.map(p => [p.id, p]));
    const allCliOk = todosCli.size > 0 && [...todosCli.keys()].every(k => !c.exCli.has(k));
    const allPolOk = polNuevas.length > 0 && polNuevas.every(f => !c.exPol.has(f.numeroPoliza));
    const tile = (n, t, col) => `<div class="p-3 rounded-xl ${col} text-center"><div class="text-2xl font-black tabular-nums">${n}</div><div class="text-[11px] font-bold">${t}</div></div>`;
    gate = `<div class="bg-white rounded-2xl border-2 border-amber-300 p-4 shadow-sm space-y-4"><div><h2 class="text-sm font-extrabold text-slate-900">🛡️ Compuerta de pre-verificación antes de incorporar a la BD</h2><p class="text-xs text-slate-500">${escapeHtml(c.archivo)}</p></div>
     <div class="grid grid-cols-2 md:grid-cols-4 gap-3">${tile(plan.nuevas.length, 'Pólizas nuevas', 'bg-emerald-50')}${tile(plan.actualizadas.length, 'Se actualizan', 'bg-blue-50')}${tile(plan.clientesNuevos.size, 'Asegurados nuevos', 'bg-violet-50')}${tile(plan.omitidas.length + c.avisos.length, 'Avisos / omitidas', 'bg-amber-50')}</div>
     <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">Asignación de lo nuevo: <strong>${plan.porLicencia}</strong> por licencia del archivo • <strong>${plan.sinAsignar}</strong> sin asignar${plan.licenciaDesconocida ? ` • <span class="text-amber-800 font-bold">${plan.licenciaDesconocida} con licencia que no existe en la app</span>` : ''}. Las pólizas que ya existen siguen con su intermediario actual.</div>
     ${plan.repartidasOtrasCarteras > 0 && owner !== SIN_ASIGNAR ? `<div class="p-3 rounded-xl bg-cyan-50 border border-cyan-300 text-xs text-cyan-950 space-y-1.5"><div class="font-extrabold">🔀 Reparto Automático Multi-Cartera: ${plan.repartidasOtrasCarteras} póliza(s) ya existen en otros intermediarios de esta sociedad y se actualizarán automáticamente en su cartera actual.</div><div class="text-[11px]">Conservan su intermediario. Para trasladarlas use «🧭 Pólizas sin asignar» o «Asignar / Reasignar intermediario» en la ficha (queda en bitácora y se puede deshacer).</div></div>` : ''}
     ${esAdmin() ? `<div><label class="block text-xs font-bold text-slate-700 mb-1">Pólizas y asegurados NUEVOS sin licencia reconocida</label><select data-act-change="cap-owner" class="${INPUT} md:w-96"><option value="${SIN_ASIGNAR}" ${owner === SIN_ASIGNAR ? 'selected' : ''}>Dejar sin asignar (bandeja para asignar después)</option>${getOwners().map(o => `<option value="${o.id}" ${o.id === owner ? 'selected' : ''}>${mayusHtml(o.nombre)}</option>`).join('')}</select></div>` : `<p class="text-xs text-slate-600">Cartera destino: <strong>${escapeHtml(ownerNombre(owner))}</strong></p>`}
     ${c.avisos.length ? `<ul class="text-[11px] text-amber-800 list-disc pl-5">${c.avisos.slice(0, 6).map(a => `<li>${escapeHtml(a)}</li>`).join('')}${c.avisos.length > 6 ? `<li>… y ${c.avisos.length - 6} avisos más</li>` : ''}</ul>` : ''}
     ${(c.idPend || []).length ? `<div class="p-3 rounded-xl bg-rose-50 border-2 border-rose-500 space-y-2"><div class="text-sm font-black text-rose-900">🚨 URGENTE: ${c.idPend.length} asegurado(s) con la identificación dañada en el archivo</div>
       <p class="text-[11px] text-rose-900">El archivo trae la cédula como texto en notación científica y perdió dígitos. Digite la identificación completa; queda guardada y en las próximas cargas se reconoce sola. No se puede continuar hasta corregirlas.</p>
       <table class="w-full text-xs bg-white rounded-lg"><thead class="text-[10px] uppercase text-slate-500"><tr><th class="px-2 py-1 text-left">Asegurado</th><th class="px-2 py-1 text-left">Valor en el archivo</th><th class="px-2 py-1 text-left">Pólizas</th><th class="px-2 py-1 text-left">Identificación correcta</th></tr></thead><tbody class="divide-y">${c.idPend.map(x => `<tr><td class="px-2 py-1.5 font-bold">${mayusHtml(x.nombre)}</td><td class="px-2 py-1.5 font-mono text-rose-700">${escapeHtml(x.raw)}</td><td class="px-2 py-1.5 font-mono text-[11px]">${escapeHtml(x.polizas.join(', '))}</td><td class="px-2 py-1.5"><input data-act-change="cap-idcorr" data-k="${escapeHtml(x.clave)}" value="${escapeHtml(c.idCorr[x.clave] || '')}" placeholder="Ej. 155812345678" class="w-44 px-2 py-1 rounded-lg border border-rose-300 font-mono"></td></tr>`).join('')}</tbody></table>
       <button data-act="cap-idcorr-ok" class="px-3 py-1.5 rounded-xl bg-rose-700 text-white text-xs font-extrabold">✔ Aplicar correcciones</button></div>` : ''}
     ${(() => { const bloqueo = (c.idPend || []).length; const btn = (act, txt, color, dis) => `<button data-act="${act}" ${dis || bloqueo || ocupado('cap') ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl ${color} text-white text-xs font-extrabold disabled:opacity-40">${ocupado('cap') ? 'Guardando…' : txt}</button>`; const nCli = [...todosCli.keys()].filter(k => !c.exCli.has(k)).length; return `<div class="grid lg:grid-cols-2 gap-4 items-start">
      <div class="border border-violet-200 rounded-xl flex flex-col"><div class="px-3 py-2 bg-violet-50 text-[11px] font-extrabold uppercase flex items-center gap-2 rounded-t-xl"><input type="checkbox" data-act="cap-cli-todos" ${allCliOk ? 'checked' : ''}><span>Asegurados nuevos (${todosCli.size})</span></div><div class="overflow-auto max-h-96"><table class="w-full text-xs"><tbody class="divide-y">${[...todosCli.values()].slice(0, 200).map(k => `<tr><td class="px-2 py-1.5"><input type="checkbox" data-act="cap-cli" data-k="${escapeHtml(k.cedula)}" ${c.exCli.has(k.cedula) ? '' : 'checked'}></td><td class="px-2 py-1.5 font-mono">${escapeHtml(k.cedula)}</td><td class="px-2 py-1.5">${mayusHtml(k.nombre || '')}</td><td class="px-2 py-1.5 font-mono">${escapeHtml(k.telefono || '—')}</td></tr>`).join('') || '<tr><td class="p-3 text-slate-400">Ninguno</td></tr>'}</tbody></table></div>
       <div class="p-3 border-t border-violet-100 flex flex-wrap items-center gap-2">${btn('cap-aplicar-cli', `✔ Cargar asegurados seleccionados (${nCli})`, 'bg-violet-700', !nCli)}<span class="text-[11px] text-slate-500">Desmarcar un asegurado excluye también sus pólizas.</span></div></div>
      <div class="border border-emerald-200 rounded-xl flex flex-col"><div class="px-3 py-2 bg-emerald-50 text-[11px] font-extrabold uppercase flex items-center gap-2 rounded-t-xl"><input type="checkbox" data-act="cap-pol-todos" ${allPolOk ? 'checked' : ''}><span>Pólizas nuevas (${polNuevas.length})</span></div><div class="overflow-auto max-h-72"><table class="w-full text-xs"><tbody class="divide-y">${polNuevas.slice(0, 200).map(f => `<tr><td class="px-2 py-1.5"><input type="checkbox" data-act="cap-pol" data-k="${escapeHtml(f.numeroPoliza)}" ${c.exPol.has(f.numeroPoliza) ? '' : 'checked'}></td><td class="px-2 py-1.5 font-mono">${escapeHtml(f.numeroPoliza)}</td><td class="px-2 py-1.5">${escapeHtml(f.ramo || '')}<div class="text-[10px] text-slate-500">${f.tipoMovimiento}</div></td><td class="px-2 py-1.5 font-mono text-[11px]">${fmtFecha(f.fechaVencimiento)}</td><td class="px-2 py-1.5 text-right tabular-nums">${fmtMonto(f.prima, f.moneda)}</td></tr>`).join('') || '<tr><td class="p-3 text-slate-400">Ninguna</td></tr>'}</tbody></table></div>
       <div class="border-t border-emerald-100 overflow-auto max-h-60"><div class="px-3 py-2 bg-blue-50 text-[11px] font-extrabold uppercase sticky top-0">Pólizas que se actualizan (${plan.actualizadas.length})</div><table class="w-full text-xs"><thead class="text-[10px] text-slate-500"><tr><th class="px-2 py-1 text-left">Póliza</th><th class="px-2 py-1 text-left">Asegurado</th><th class="px-2 py-1 text-left">Vence antes → ahora</th></tr></thead><tbody class="divide-y">${plan.actualizadas.slice(0, 300).map(f => { const ex = porIdPol.get(f._exId) || {}; const cambioNum = ex.numero_poliza && ex.numero_poliza !== f.numeroPoliza; return `<tr><td class="px-2 py-1.5 font-mono">${escapeHtml(f.numeroPoliza)}${cambioNum ? `<div class="text-[10px] text-amber-700">antes ${escapeHtml(ex.numero_poliza)}</div>` : ''}</td><td class="px-2 py-1.5">${mayusHtml(f.cliente.nombre || '')}</td><td class="px-2 py-1.5 font-mono text-[11px]">${fmtFecha(ex.fecha_vencimiento)} → <strong>${fmtFecha(f.fechaVencimiento)}</strong></td></tr>`; }).join('') || '<tr><td class="p-3 text-slate-400">Ninguna</td></tr>'}</tbody></table></div>
       <div class="p-3 border-t border-emerald-100 flex flex-wrap items-center gap-2">${btn('cap-aplicar', `✔ Cargar pólizas seleccionadas (${plan.nuevas.length} nuevas, ${plan.actualizadas.length} se actualizan)`, 'bg-emerald-700', !filas.length)}<span class="text-[11px] text-slate-500">Crea también los asegurados marcados que falten.</span></div></div>
     </div>
     ${plan.omitidas.length ? `<details ${plan.omitidas.some(o => /notación científica/.test(o.motivo)) ? 'open' : ''} class="text-[11px] text-amber-900"><summary class="cursor-pointer font-bold">${plan.omitidas.length} fila(s) omitidas</summary><ul class="list-disc pl-5 mt-1">${plan.omitidas.slice(0, 100).map(o => `<li><span class="font-mono">${escapeHtml(o.fila.numeroPoliza)}</span>: ${escapeHtml(o.motivo)}</li>`).join('')}</ul></details>` : ''}
     <div class="flex gap-2"><button data-act="cap-cancelar" class="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold">Cerrar compuerta</button></div></div>`; })()}`;
  }
  const card = (t, sub, inp) => `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between min-w-0 break-words"><div><div class="text-sm font-extrabold text-slate-900">${t}</div><p class="text-[11px] text-slate-500 mb-3">${sub}</p></div><div>${inp}</div></div>`;
  // v4.3: botón propio en lugar del control nativo («Elegir archivos / Ningún archivo…» se salía de la tarjeta).
  const file = (k, ac, multi) => `<label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer max-w-full"><input type="file" data-file="${k}" accept="${ac}" ${multi ? 'multiple' : ''} class="hidden">📂 ${multi ? 'Elegir archivo(s)' : 'Elegir archivo'}</label>`;
  return `<div class="space-y-4">
    ${cabecera('Capturas Externas y Pre-Verificación', 'Canales de captura. Los pagos de otras aseguradoras se registran a mano (fecha, número de recibo y monto) desde la póliza: 💳 Registrar pago.', `${btnAyuda('capturas')}<button data-act="auditar-carga" ${ocupado('auditoria') ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold disabled:opacity-50">🔎 Auditar la base</button>`)}
    <div class="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
      ${card('1. 📥 Vencimientos Daños (.xlsx)', 'Reparto automático en pólizas existentes • Nuevas al intermediario destino.', file('vencimientos', '.xlsx,.xls', true))}
      ${card('2. 👷 Vencimientos RT (.xlsx)', 'Permite varios archivos • Riesgos del Trabajo 7 dígitos.', file('vencimientos', '.xlsx,.xls', true))}
      ${card('3. 🧾 Cajero Virtual (.pdf)', 'Permite varios PDFs • Se abre en Conciliación de Vencimientos vs Pagos.', file('cajero', '.pdf,application/pdf', true))}
      ${card('4. 🧾 Recibo Individual (.pdf)', 'Crea Asegurado + Póliza nueva (1 año) desde comprobante PDF.', `<button data-act="recibo-ind-abrir" class="px-3 py-2 rounded-xl bg-cyan-800 hover:bg-cyan-900 text-white text-xs font-extrabold">📄 Registrar Recibo</button>`)}
      ${!esAsist() ? card('5. 💼 Reporte Comisiones INS (.xlsx)', 'Se guarda por quincena (I Q / II Q), se liga a los recibos y se compara con la comisión esperada. CRC y USD separados.', file('comisiones-ins', '.xlsx,.xls', true)) : ''}
    </div>${gate}</div>`;
};

