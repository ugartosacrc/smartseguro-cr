// =====================================================================
// SmartSeguro CR v5 — Etapa 5 (a17): emisión desde PDF del INS
// Flujo: elegir PDF → revisar lo leído y el destino → registrar (RPC
// registrar_emision_pdf, una sola transacción en la base) → resultado.
// La base decide; la pantalla solo prepara y muestra.
// =====================================================================

ui.emi = null;          // { r, polizaEsperada, owner, linea, reemplazar, confirmado }
ui.emiCache = new Map(); // poliza_id → filas de poliza_emisiones | 'cargando' | { error }

const EMI_TIPO = { AUT: 'Automóviles', IMR: 'Hogar / Incendio', VIA: 'Viajero', RT: 'Riesgos del Trabajo', OTRO: 'Otro' };

function emiAsegINS() { return S.cat.aseguradoras.find(a => esAseguradoraINS(a)) || null; }

// Póliza de la sociedad activa con el mismo número, o el mismo contrato (14 caracteres) con otro módulo.
function emiPolizaExistente(num) {
  const deSoc = S.polizas.filter(p => p.sociedad_id === S.sociedadId);
  const exacta = deSoc.find(p => p.numero_poliza === num);
  if (exacta) return { p: exacta, caso: 'MISMA' };
  if (num.length === 16) {
    const otra = deSoc.filter(p => String(p.numero_poliza).length === 16 && p.numero_poliza.slice(0, 14) === num.slice(0, 14)).sort((a, b) => b.numero_poliza.localeCompare(a.numero_poliza))[0];
    if (otra) return { p: otra, caso: otra.numero_poliza.slice(-2) > num.slice(-2) ? 'MODULO_MAYOR' : 'RENOMBRA' };
  }
  return null;
}
function emiMeses(forma) { return { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12, 'Deducción': 1 }[forma] || null; }
function emiNumRecibos(vd, vh, forma) {
  const m = emiMeses(forma); if (!m || !vd || !vh || vh <= vd) return 0;
  let n = 0, d = vd; while (d < vh && n < 60) { n++; d = addMonthsISO(d, m); } return n;
}
// Prima por recibo: la cuota del desglose del INS; si no hay desglose, la prima total entre los recibos del contrato.
function emiPrimaRecibo(r) {
  if (r.cuotas.length) return { monto: r.cuotas[0].monto, estimada: false };
  const n = emiNumRecibos(r.vigencia_desde, r.vigencia_hasta, r.forma_pago);
  if (r.prima_anual == null || !n) return { monto: null, estimada: true };
  return { monto: roundMoney(r.prima_anual / n), estimada: n > 1, n };
}
function emiOwnerSugerido(r) {
  if (!r.agente) return null;
  const p = getOwners().find(o => emiCedula(o.cedula) === r.agente.cedula);
  return p ? p.id : null;
}
// v3.41: la fecha impresa vale como emisión solo en el módulo 00 impreso a 30 días o menos del inicio de vigencia.
function emiFechaEmisionValida(r) {
  const n = String(r.numero_poliza || '');
  return n.length === 16 && n.slice(-2) === '00' && r.fecha_emision && r.vigencia_desde && Math.abs(diffDaysISO(r.vigencia_desde, r.fecha_emision)) <= 30 ? r.fecha_emision : null;
}
// Bloqueos y advertencias que dependen de la base local (además de los avisos del lector).
function emiRevision(E) {
  const r = E.r, claseOk = !!(r.datos_auto && r.datos_auto.clase_tarifaria);
  const bloqueos = r.avisos.filter(a => a.grave && !(claseOk && /clase tarifaria/i.test(a.texto))).map(a => a.texto), advert = r.avisos.filter(a => !a.grave).map(a => a.texto);
  const ex = r.numero_poliza ? emiPolizaExistente(r.numero_poliza) : null;
  if (!S.sociedadId) bloqueos.push('Elija primero la sociedad activa.');
  if (E.polizaEsperada) {
    const pe = S.polizas.find(p => p.id === E.polizaEsperada);
    if (pe && (!ex || ex.p.id !== pe.id)) bloqueos.push(`Este PDF es de la póliza ${r.numero_poliza || '—'}; la ficha abierta es la ${pe.numero_poliza}.`);
  }
  const anterior = !!(ex && ex.caso === 'MODULO_MAYOR'); // a32: se registra como vigencia anterior, sin tocar la póliza vigente
  if (anterior) {
    if (!(r.desglose || []).some(x => x.monto > 0)) bloqueos.push('El documento no trae desglose de primas: no se pueden registrar sus recibos y pagos.');
    if (r.moneda !== ex.p.moneda) bloqueos.push(`La moneda del documento (${r.moneda || '—'}) no es la de la póliza (${ex.p.moneda}).`);
    advert.push(`La póliza está en el módulo ${ex.p.numero_poliza.slice(-2)}: este PDF se registra como vigencia anterior (recibos y pagos del módulo ${r.numero_poliza.slice(-2)}). No cambian la póliza vigente, el intermediario ni los contactos.`);
  }
  const codSoc = String((S.sociedad || {}).codigo_interno_ins || '').trim();
  if (r.intermediario_codigo && codSoc && codSoc !== r.intermediario_codigo) bloqueos.push(`El PDF es del intermediario ${r.intermediario_codigo}; la sociedad activa tiene el código ${codSoc}.`);
  else if (r.intermediario_codigo && !codSoc) advert.push(`El PDF es del intermediario ${r.intermediario_codigo}; la sociedad activa no tiene código del INS registrado para compararlo.`);
  if (/^\d{4}[A-Z]{3}/.test(r.numero_poliza) && r.moneda) { const mn = r.numero_poliza.slice(0, 2) === '02' ? 'USD' : 'CRC'; if (mn !== r.moneda) advert.push(`La moneda del documento (${r.moneda}) no coincide con la del número de póliza (${mn}).`); }
  const pr = emiPrimaRecibo(r);
  if (pr.monto == null) bloqueos.push('No se pudo calcular la prima por recibo.');
  else if (pr.estimada) advert.push(`El PDF no trae desglose de cuotas: el monto por recibo (${fmtMonto(pr.monto, r.moneda)}) se estima como la prima entre ${pr.n} recibos; el listado de vencimientos del INS lo confirmará.`);
  if (r.tipo === 'RT' && r.rt && r.rt.ultimo_recibo_pagado) advert.push(`El INS indica último recibo pagado del ${fmtFecha(r.rt.ultimo_recibo_pagado.desde)} al ${fmtFecha(r.rt.ultimo_recibo_pagado.hasta)}. El pago no se marca desde el PDF: se confirma con el cajero o con «Marcar pago».`);
  if (!ex && !E.owner) bloqueos.push('Elija el intermediario destino.');
  if (!E.confirmado) bloqueos.push('Confirme la sociedad activa y el intermediario destino.');
  const cli = ex ? clienteDe(ex.p) : (E.owner ? S.clientes.find(c => c.owner_id === E.owner && c.cedula === r.asegurado.cedula) : null);
  if (ex && cli && cli.cedula && cli.cedula !== r.asegurado.cedula) advert.push(`El PDF trae el asegurado ${r.asegurado.cedula}; la póliza conserva a ${cli.cedula} (${cli.nombre}). Use «Ceder a otro asegurado» si corresponde.`);
  if (!anterior && ex && ex.p.referencia && r.referencia && refNorm(ex.p.referencia) !== refNorm(r.referencia)) advert.push(`La póliza tiene la referencia ${ex.p.referencia} y el PDF trae ${r.referencia}; ${r.tipo === 'AUT' ? 'si el documento es el más nuevo, se usa la del PDF y el cambio queda en el historial' : 'se conserva la de la póliza'}.`);
  if (!anterior && ex && ex.p.forma_pago && r.forma_pago && ex.p.forma_pago !== r.forma_pago) advert.push(`Cambia la forma de pago de ${ex.p.forma_pago} a ${r.forma_pago}: los recibos pendientes se rehacen desde hoy; los pagados no se tocan.`);
  const conflictos = [];
  if (ex && !anterior) {
    const p = ex.p;
    if (p.vigencia_contrato_origen === 'USUARIO' && (p.vigencia_contrato_desde !== r.vigencia_desde || p.vigencia_contrato_hasta !== r.vigencia_hasta))
      conflictos.push(`Vigencia del contrato digitada: ${fmtFecha(p.vigencia_contrato_desde)} → ${fmtFecha(p.vigencia_contrato_hasta)}; PDF: ${fmtFecha(r.vigencia_desde)} → ${fmtFecha(r.vigencia_hasta)}.`);
    const femi = emiFechaEmisionValida(r);
    if (p.fecha_emision_origen === 'USUARIO' && femi && p.fecha_emision !== femi)
      conflictos.push(`Fecha de emisión digitada: ${fmtFecha(p.fecha_emision)}; PDF: ${fmtFecha(femi)}.`);
  }
  return { bloqueos, advert, ex, cli, pr, conflictos, anterior };
}

ACC['emi-abrir'] = el => {
  if (!S.sociedadId) throw new Error('Elija primero la sociedad activa.');
  ui.emi = { r: null, polizaEsperada: (el && el.dataset.poliza) || null, owner: '', linea: '', reemplazar: false, confirmado: false };
  const pe = ui.emi.polizaEsperada && S.polizas.find(p => p.id === ui.emi.polizaEsperada);
  abrirModal('📄 Emisión desde PDF del INS', `<div class="space-y-3 text-xs">
    <p class="text-slate-700">Suba las <strong>Condiciones Particulares</strong> (Autos, Hogar, Riesgos del Trabajo) o la <strong>Constancia de Viajero</strong> que envía el INS. Se leen la póliza, el asegurado, la vigencia, la forma de pago, el desglose de cuotas, el bien asegurado y las coberturas.</p>
    ${pe ? `<div class="p-2.5 rounded-xl bg-sky-50 border border-sky-200">Ficha abierta: póliza <strong class="font-mono">${escapeHtml(pe.numero_poliza)}</strong>. El PDF debe ser de esta póliza.</div>` : ''}
    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">Sociedad activa: <strong>${mayusHtml((S.sociedad || {}).nombre || '—')}</strong></div>
    <label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer"><input type="file" data-file="emision-pdf" accept=".pdf,application/pdf" class="hidden">📂 Elegir PDF</label>
    <p class="text-[11px] text-slate-500">Nada se guarda hasta que revise los datos y pulse «Registrar emisión».</p>
    <div class="flex justify-end"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Salir sin cambios</button></div></div>`, 'max-w-xl');
};

ARCHIVOS['emision-pdf'] = async files => {
  if (!ui.emi) ui.emi = { r: null, polizaEsperada: null, owner: '', linea: '', reemplazar: false, confirmado: false };
  const r = await leerEmisionPdf(files[0]);
  const E = ui.emi; E.r = r; E.reemplazar = false; E.confirmado = false;
  const ex = r.numero_poliza ? emiPolizaExistente(r.numero_poliza) : null;
  E.owner = ex ? (ex.p.owner_id || '') : (rol() === 'AGENTE' ? S.perfil.id : esAsist() ? S.perfil.agente_id : (emiOwnerSugerido(r) || ownerPorDefecto() || ''));
  const asegIns = emiAsegINS();
  const cand = asegIns ? lineasPorSimboloPoliza(asegIns.id, r.numero_poliza) : { lineas: [], filtrado: false };
  E.linea = ex && ex.p.linea_id ? ex.p.linea_id : (cand.filtrado && cand.lineas.filter(lineaHabilitada).length === 1 ? cand.lineas.filter(lineaHabilitada)[0].id : '');
  modalEmision();
};

function emiTablaPares(pares) {
  if (!pares || !pares.length) return '<div class="text-slate-400">—</div>';
  return `<div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">${pares.map(([k, v]) => `<div><span class="text-slate-500">${escapeHtml(k)}:</span> <strong>${mayusHtml(v)}</strong></div>`).join('')}</div>`;
}
function emiTablaCoberturas(cobs, moneda) {
  if (!cobs || !cobs.length) return '<div class="text-slate-400">Sin coberturas en el documento.</div>';
  return `<div class="border border-slate-200 rounded-xl overflow-hidden max-h-64 overflow-y-auto"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2 py-1.5">Cobertura</th><th class="px-2 py-1.5">Detalle</th><th class="px-2 py-1.5 text-right">Suma / límite</th><th class="px-2 py-1.5 text-right">Prima</th></tr></thead><tbody class="divide-y divide-slate-100">${cobs.map(c => `<tr><td class="px-2 py-1"><span class="font-mono font-bold">${escapeHtml(c.codigo || '')}</span> ${escapeHtml(c.nombre)}</td><td class="px-2 py-1 text-slate-600">${escapeHtml((c.valores || []).filter(v => !/^[¢$]?\s?0([.,]00)?$/.test(v)).join(' · '))}</td><td class="px-2 py-1 text-right tabular-nums">${c.suma == null ? '' : fmtMonto(c.suma, moneda)}</td><td class="px-2 py-1 text-right tabular-nums">${c.prima == null ? '' : fmtMonto(c.prima, moneda)}</td></tr>`).join('')}</tbody></table></div>`;
}
function emiTablaCuotas(cuotas, moneda) {
  if (!cuotas || !cuotas.length) return '<div class="text-slate-400">El documento no trae desglose de cuotas.</div>';
  return `<div class="border border-slate-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2 py-1.5">#</th><th class="px-2 py-1.5">Fecha de vencimiento</th><th class="px-2 py-1.5 text-right">Prima</th><th class="px-2 py-1.5 text-right">Recaudado</th></tr></thead><tbody class="divide-y divide-slate-100">${cuotas.map((c, i) => `<tr><td class="px-2 py-1">${i + 1}</td><td class="px-2 py-1 font-mono">${fmtFecha(c.fecha)}</td><td class="px-2 py-1 text-right tabular-nums">${fmtMonto(c.monto, moneda)}</td><td class="px-2 py-1 text-right tabular-nums">${fmtMonto(c.recaudado || 0, moneda)}</td></tr>`).join('')}</tbody></table></div>`;
}

function modalEmision() {
  const E = ui.emi, r = E.r; if (!r) return;
  const R = emiRevision(E), ex = R.ex;
  const asegIns = emiAsegINS();
  const cand = asegIns ? lineasPorSimboloPoliza(asegIns.id, r.numero_poliza) : { lineas: [] };
  const lineas = cand.lineas.filter(l => lineaHabilitada(l) || l.id === E.linea).sort((a, b) => (a.ramo + a.nombre).localeCompare(b.ramo + b.nombre));
  const owners = getOwners();
  const verificada = ex && ex.p.verificado;
  const estado = !ex ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-extrabold">Póliza nueva</span>'
    : ex.caso === 'MISMA' ? `<span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 font-extrabold">Póliza existente: se actualiza</span>`
    : ex.caso === 'RENOMBRA' ? `<span class="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 font-extrabold">Existe como ${escapeHtml(ex.p.numero_poliza)}: pasa al módulo ${escapeHtml(r.numero_poliza.slice(-2))}</span>`
    : `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 font-extrabold">Vigencia anterior: módulo ${escapeHtml(r.numero_poliza.slice(-2))}</span>`;
  const cliNuevo = !R.cli;
  const a = r.asegurado;
  const fila = (k, v) => `<div><span class="text-slate-500">${k}:</span> <strong>${v}</strong></div>`;
  const ownerHtml = ex
    ? `<div class="p-2 rounded-lg bg-white border border-slate-200">Intermediario: <strong>${mayusHtml(ownerNombre(ex.p.owner_id))}</strong> <span class="text-slate-500">(la póliza existente conserva su dueño)</span></div>`
    : selectCampo('emi_owner', 'Intermediario destino', [['', '— Elija el intermediario —'], ...owners.map(o => [o.id, mayus(o.nombre)])], E.owner, true, 'data-act-change="emi-campo"' + ((rol() === 'AGENTE' || esAsist()) ? ' disabled' : ''));
  const sug = r.agente ? (emiOwnerSugerido(r) ? `Sugerido por el agente del PDF (${escapeHtml(r.agente.nombre)}).` : `El agente del PDF (${escapeHtml(r.agente.nombre)}, ${escapeHtml(r.agente.cedula)}) no es un intermediario de esta sociedad.`) : 'El PDF no indica el agente persona.';
  abrirModal(`📄 Emisión desde PDF — ${r.numero_poliza || 'sin número'}`, `<form data-form="emision" class="space-y-3 text-xs">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
      <div><div class="font-extrabold text-slate-900">${escapeHtml(EMI_TIPO[r.tipo] || r.tipo)} • <span class="font-mono">${escapeHtml(r.numero_poliza || '—')}</span></div><div class="text-[11px] text-slate-500">${escapeHtml(r.producto)} • ${escapeHtml(r.archivo_nombre || '')}${r.consecutivo ? ' • Consecutivo ' + escapeHtml(r.consecutivo) : ''}</div></div>${estado}</div>
    ${R.bloqueos.length ? `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 space-y-0.5">${R.bloqueos.map(t => `<div>⛔ ${escapeHtml(t)}</div>`).join('')}</div>` : ''}
    ${R.advert.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-0.5">${R.advert.map(t => `<div>⚠️ ${escapeHtml(t)}</div>`).join('')}</div>` : ''}
    <div class="p-3 rounded-xl border border-emerald-200 bg-emerald-50 space-y-2">
      <div class="font-extrabold text-emerald-950">Destino</div>
      <div>Sociedad activa: <strong>${mayusHtml((S.sociedad || {}).nombre || '—')}</strong></div>
      ${ownerHtml}${!ex ? `<p class="text-[11px] text-slate-600 -mt-1">${sug}</p>` : ''}
      ${R.anterior ? '' : verificada
        ? `<div class="p-2 rounded-lg bg-white border border-slate-200">Producto 🔒 <strong>${escapeHtml(lineaNombre(ex.p.linea_id))}</strong> (póliza verificada: no cambia)</div>`
        : selectCampo('emi_linea', 'Producto / línea SUGESE', [['', '— Sin producto (queda provisional) —'], ...lineas.map(l => [l.id, `${l.ramo} — ${l.nombre}${l.symb ? ' [' + l.symb + ']' : ''}`])], E.linea, false, 'data-act-change="emi-campo"')}
      <label class="flex items-start gap-2 font-bold text-emerald-950"><input type="checkbox" name="emi_conf" data-act-change="emi-campo" ${E.confirmado ? 'checked' : ''}> Confirmo la sociedad activa y el intermediario destino.</label>
    </div>
    <div class="p-3 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
      <div class="sm:col-span-2 font-extrabold text-slate-800">Lo que se registra ${R.anterior ? '<span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">Vigencia anterior: el asegurado no se modifica</span>' : cliNuevo ? '<span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[10px]">Asegurado nuevo</span>' : '<span class="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px]">Asegurado existente: solo se completan datos vacíos</span>'}</div>
      ${fila('Asegurado', `${mayusHtml(a.nombre)} (<span class="font-mono">${escapeHtml(a.cedula)}</span>)`)}
      ${fila('Teléfonos', escapeHtml(a.telefonos.join(', ') || '—'))}
      ${fila('Correo', escapeHtml(a.correo || '—'))}
      ${fila('Dirección', mayusHtml(a.direccion || '—'))}
      ${fila('Fecha impresa', fmtFecha(r.fecha_emision) || '—')}
      ${fila('Vigencia del contrato', `<span class="font-mono">${fmtFecha(r.vigencia_desde)} → ${fmtFecha(r.vigencia_hasta)}</span>`)}
      ${fila('Forma de pago', `${escapeHtml(r.forma_pago || '—')}${r.forma_pago_texto && emiNorm(r.forma_pago_texto) !== emiNorm(r.forma_pago || '') ? ` <span class="text-slate-500">(INS: ${escapeHtml(r.forma_pago_texto)})</span>` : ''}`)}
      ${fila('Moneda', escapeHtml(r.moneda || '—'))}
      ${fila('Prima por recibo', R.pr.monto == null ? '—' : fmtMonto(R.pr.monto, r.moneda) + (R.pr.estimada ? ' <span class="text-amber-700">(estimada)</span>' : ''))}
      ${fila('Prima total', r.prima_anual == null ? '—' : fmtMonto(r.prima_anual, r.moneda))}
      ${fila('Referencia', r.referencia ? `<span class="font-mono">${mayusHtml(r.referencia)}</span>` : '—')}
      ${fila('Cuotas del INS', r.cuotas.length ? `${r.cuotas.length} (fecha y monto del INS mandan)` : '—')}
    </div>
    ${r.tipo === 'AUT' && r.avisos.some(a => /clase tarifaria/i.test(a.texto)) ? `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-300"><label class="block font-bold mb-1">Clase tarifaria (cópiela del documento) *</label><input name="emi_clase" data-act-change="emi-campo" value="${escapeHtml((r.datos_auto || {}).clase_tarifaria || '')}" class="${INPUT}"></div>` : ''}
    ${R.conflictos.length ? `<div class="p-2.5 rounded-xl bg-violet-50 border border-violet-300 text-violet-950 space-y-1"><div class="font-extrabold">Datos digitados por un usuario que el PDF contradice</div>${R.conflictos.map(t => `<div>• ${escapeHtml(t)}</div>`).join('')}<label class="flex items-center gap-2 font-bold"><input type="checkbox" name="emi_reempl" data-act-change="emi-campo" ${E.reemplazar ? 'checked' : ''}> Reemplazar con lo del PDF (si no, se conserva lo digitado)</label></div>` : ''}
    <details><summary class="cursor-pointer font-bold text-slate-700">Bien asegurado y coberturas (${r.coberturas.length})</summary><div class="mt-2 space-y-2">${emiTablaPares(r.bien)}${emiTablaCoberturas(r.coberturas, r.moneda)}</div></details>
    <details><summary class="cursor-pointer font-bold text-slate-700">Desglose de cuotas (${(r.desglose || r.cuotas).length})</summary><div class="mt-2">${emiTablaCuotas(r.desglose || r.cuotas, r.moneda)}</div></details>
    <div class="flex justify-end gap-2 pt-2"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Salir sin cambios</button><button type="button" data-act="emi-abrir" ${E.polizaEsperada ? `data-poliza="${E.polizaEsperada}"` : ''} class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Elegir otro PDF</button><button ${R.bloqueos.length || ocupado('emision') ? 'disabled' : ''} class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-40">${R.anterior ? 'Registrar como vigencia anterior' : 'Registrar emisión'}</button></div>
  </form>`, 'max-w-3xl');
}
CAMBIOS['emi-campo'] = el => {
  const E = ui.emi; if (!E) return; const f = el.form ? el.form.elements : {};
  if (f.emi_clase) E.r.datos_auto = { ...(E.r.datos_auto || { coberturas: [] }), clase_tarifaria: f.emi_clase.value.trim() || null };
  if (f.emi_owner) E.owner = f.emi_owner.value;
  if (f.emi_linea) E.linea = f.emi_linea.value;
  E.confirmado = !!(f.emi_conf && f.emi_conf.checked);
  E.reemplazar = !!(f.emi_reempl && f.emi_reempl.checked);
  modalEmision();
};

function emiPayload(E) {
  const r = E.r, R = emiRevision(E), ex = R.ex, asegIns = emiAsegINS();
  const datosRt = r.tipo === 'RT' && r.rt ? { modalidad: r.rt.modalidad, codigo_actividad: r.rt.codigo_actividad, actividad: r.rt.actividad, montoAsegurado: r.rt.montoAsegurado, tarifa: r.rt.tarifa, prima_anual_estimada: r.rt.prima_provisional, ultimo_recibo_pagado: r.rt.ultimo_recibo_pagado } : null;
  const { archivo_nombre, archivo_hash, ...datos } = r;
  return {
    sociedad_id: S.sociedadId, owner_id: ex ? ex.p.owner_id : (E.owner || null), aseguradora_id: asegIns ? asegIns.id : null,
    linea_id: (ex && ex.p.verificado) ? null : (E.linea || null), reemplazar_usuario: !!E.reemplazar,
    cliente: { cedula: r.asegurado.cedula, nombre: r.asegurado.nombre, correo: r.asegurado.correo || null, telefono: r.asegurado.telefonos[0] || null, telefono2: r.asegurado.telefonos[1] || null, direccion: r.asegurado.direccion || null },
    poliza: { numero_poliza: r.numero_poliza, forma_pago: r.forma_pago, moneda: r.moneda, prima_total: R.pr.monto, fecha_emision: r.fecha_emision, vigencia_desde: r.vigencia_desde, vigencia_hasta: r.vigencia_hasta, referencia: r.referencia || null, datos_rt: datosRt, ...(r.datos_auto ? { datos_auto: r.datos_auto } : {}) },
    cuotas: r.cuotas.map(c => ({ fecha: c.fecha, monto: c.monto })),
    desglose: r.desglose || [],
    emision: { tipo: r.tipo, consecutivo: r.consecutivo || null, archivo_nombre, archivo_hash, datos }
  };
}

FORMS['emision'] = () => conTarea('emision', async () => {
  const E = ui.emi; if (!E || !E.r) throw new Error('Elija primero el PDF.');
  const R = emiRevision(E); if (R.bloqueos.length) throw new Error(R.bloqueos[0]);
  const res = await q(sb.rpc(R.anterior ? 'registrar_vigencia_anterior' : 'registrar_emision_pdf', { p: emiPayload(E) }));
  await cargarDatos();
  try { invalidarVerificacion(); await cargarVerificacion(); } catch (_) {}
  ui.emiCache.delete(res.poliza_id);
  if (ui.secVers) ui.secVers.delete(res.poliza_id);
  ui.emi = null;
  modalResultadoEmision(res);
});
TAREA_ETQ.emision = 'Registrando la emisión';

// v3.41: el próximo pago queda en la primera cuota sin pagar del contrato; si no calza con el INS, no se mueve.
function emiProximoPago(x) {
  if (!x) return '';
  if (x.caso === 'SIN_CALCE') return `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-bold">⚠️ Próximo pago sin cambio (${fmtFecha(x.actual)}): la cuota del ${fmtFecha(x.recibo)} no calza con los saldos del INS. Revise las cuotas en la ficha.</div>`;
  if (x.caso === 'MOVIDA') return `<div>Próximo pago: <strong>${fmtFecha(x.antes) || '—'} → ${fmtFecha(x.ahora)}</strong></div>`;
  if (x.caso === 'IGUAL') return `<div>Próximo pago: <strong>${fmtFecha(x.ahora)}</strong> (sin cambio)</div>`;
  return `<div>Próximo pago sin cambio (${fmtFecha(x.actual) || '—'}): no hay recibos de esta vigencia.</div>`;
}
function modalResultadoAnterior(res) {
  const p = S.polizas.find(x => x.id === res.poliza_id), sin = res.cuotas_sin_recibo || [], av = res.avisos || [];
  const n = (etq, v) => `<div>${etq}: <strong>${Number(v || 0)}</strong></div>`;
  abrirModal('Vigencia anterior registrada', `<div class="space-y-3 text-xs">
    <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 space-y-1">
      <div class="font-extrabold">Póliza <span class="font-mono">${escapeHtml(p ? p.numero_poliza : '')}</span>: módulo ${escapeHtml(res.modulo || '')} registrado (el vigente sigue siendo ${escapeHtml(res.modulo_vigente || '')}).</div>
      ${n('Recibos creados', res.recibos_creados)}${n('Pagos marcados', res.pagos_marcados)}${n('Endosos', res.endosos)}${n('Ya registrados', res.ya_registrados)}${n('Sin pagar', res.sin_pagar)}
    </div>
    ${sin.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950"><div class="font-bold">Cuotas que se traslapan con otro recibo y no se registraron (${sin.length}):</div>${sin.map(c => `<div class="font-mono">${fmtFecha(c.fecha)} • ${fmtMonto(c.monto, p ? p.moneda : 'CRC')}</div>`).join('')}</div>` : ''}
    ${av.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950">${av.map(a => `<div>⚠️ ${escapeHtml(a.texto)}</div>`).join('')}</div>` : ''}
    <div class="flex justify-end gap-2"><button data-act="emi-abrir" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Otro PDF</button>${p ? `<button data-act="pol-ficha" data-id="${p.id}" class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">Abrir ficha</button>` : ''}<button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Cerrar</button></div>
  </div>`, 'max-w-xl');
}
function modalResultadoEmision(res) {
  if (res.vigencia_anterior) return modalResultadoAnterior(res);
  const p = S.polizas.find(x => x.id === res.poliza_id);
  const sin = res.cuotas_sin_recibo || [], cons = res.conservados_usuario || [], av = res.avisos || [];
  abrirModal('Emisión registrada', `<div class="space-y-3 text-xs">
    <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-950 space-y-1">
      <div class="font-extrabold">Póliza <span class="font-mono">${escapeHtml(p ? p.numero_poliza : '')}</span> ${res.poliza_creada ? 'creada' : 'actualizada'}${res.renombrada_desde ? ` (antes ${escapeHtml(res.renombrada_desde)})` : ''}.</div>
      <div>Asegurado ${res.cliente_creado ? 'creado' : 'existente'}.</div>
      <div>Recibos ajustados con el desglose del INS: <strong>${Number(res.recibos_ajustados || 0)}</strong>${res.cuotas_ya_pagadas ? ` • cuotas ya pagadas (no se tocan): <strong>${res.cuotas_ya_pagadas}</strong>` : ''}</div>
    </div>
    ${emiProximoPago(res.proximo_pago)}
    ${sin.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950"><div class="font-bold">Cuotas del INS sin recibo con esa fecha (${sin.length}):</div>${sin.map(c => `<div class="font-mono">${fmtFecha(c.fecha)} • ${fmtMonto(c.monto, p ? p.moneda : 'CRC')}</div>`).join('')}<div class="mt-1">Revise la vigencia del contrato en la ficha.</div></div>` : ''}
    ${cons.length ? `<div class="p-2.5 rounded-xl bg-violet-50 border border-violet-300 text-violet-950"><div class="font-bold">Se conservó lo digitado por el usuario:</div>${cons.map(c => `<div>• ${escapeHtml(c.campo)}: ${escapeHtml(String(c.usuario))} (PDF: ${escapeHtml(String(c.pdf))})</div>`).join('')}</div>` : ''}
    ${av.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950">${av.map(a => `<div>⚠️ ${escapeHtml(a.texto)}</div>`).join('')}</div>` : ''}
    <div class="flex justify-end gap-2"><button data-act="emi-abrir" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Otro PDF</button>${p ? `<button data-act="pol-ficha" data-id="${p.id}" class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">Abrir ficha</button>` : ''}<button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Cerrar</button></div>
  </div>`, 'max-w-xl');
}

// ---------- Ficha: pestaña «Emisión y coberturas» ----------
async function emiCargarDePoliza(polizaId) {
  ui.emiCache.set(polizaId, 'cargando');
  try {
    const filas = await q(sb.from('poliza_emisiones').select('id,numero_poliza,tipo,consecutivo,fecha_emision,archivo_nombre,datos,resultado,created_at').eq('poliza_id', polizaId).order('created_at', { ascending: false }));
    ui.emiCache.set(polizaId, filas || []);
  } catch (e) { ui.emiCache.set(polizaId, { error: errMsg(e) }); }
  if (ui.modal && ui.fichaPolId === polizaId && ui.fichaTab === 'emision') { const p = S.polizas.find(x => x.id === polizaId); if (p) modalFichaPoliza(p); }
}
function bloqueEmisionFicha(p) {
  const c = ui.emiCache.get(p.id);
  if (c === undefined) { setTimeout(() => emiCargarDePoliza(p.id), 0); return '<div class="text-slate-500">Leyendo las emisiones…</div>'; }
  const btn = `<button data-act="emi-abrir" data-poliza="${p.id}" class="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-[11px] font-extrabold">📄 Cargar PDF de emisión</button>`;
  if (c === 'cargando') return '<div class="text-slate-500">Leyendo las emisiones…</div>';
  if (c.error) return `<div class="text-rose-700">No se pudieron leer las emisiones: ${escapeHtml(c.error)}</div>`;
  if (!c.length) return `<div class="space-y-2"><div class="text-slate-500">Esta póliza aún no tiene PDF de emisión registrado.</div>${btn}</div>`;
  // a32: el vigente es el documento del número (módulo) de la póliza, no el último cargado.
  const u = c.find(x => x.numero_poliza === p.numero_poliza);
  const otros = c.filter(x => x !== u).sort((a, b) => String(b.numero_poliza).localeCompare(String(a.numero_poliza)) || String(b.created_at).localeCompare(String(a.created_at)));
  const otrosHtml = titulo => otros.length ? `<details ${u ? '' : 'open'}><summary class="cursor-pointer font-bold text-slate-700">${titulo} (${otros.length})</summary><ul class="mt-1 list-disc pl-4">${otros.map(x => `<li>Módulo ${escapeHtml(String(x.numero_poliza).length === 16 ? x.numero_poliza.slice(-2) : '—')} • ${escapeHtml(x.numero_poliza)} • cargado el ${fmtFecha(String(x.created_at).slice(0, 10))} • ${escapeHtml(x.archivo_nombre || '')}</li>`).join('')}</ul></details>` : '';
  if (!u) return `<div class="space-y-2"><div class="text-slate-500">Aún no hay PDF del módulo vigente (${escapeHtml(String(p.numero_poliza).slice(-2))}).</div>${btn}${otrosHtml('Documentos de otros módulos')}</div>`;
  const d = u.datos || {};
  return `<div class="space-y-3">
    <div class="flex flex-wrap items-center justify-between gap-2"><div><span class="font-extrabold">${escapeHtml(EMI_TIPO[u.tipo] || u.tipo)}</span> • ${escapeHtml(d.producto || '')}<div class="text-[11px] text-slate-500">Registrada el ${fmtFecha(String(u.created_at).slice(0, 10))} • ${escapeHtml(u.archivo_nombre || '')}${u.consecutivo ? ' • Consecutivo ' + escapeHtml(u.consecutivo) : ''}</div></div>${btn}</div>
    ${d.viajero ? `<div class="p-2 rounded-lg bg-slate-50 border border-slate-200">Plan <strong>${escapeHtml(d.viajero.plan || '—')}</strong> • Destino <strong>${mayusHtml(d.viajero.destino || '—')}</strong></div>` : ''}
    <div><div class="font-extrabold text-slate-800 mb-1">Bien asegurado / riesgo</div>${emiTablaPares(d.bien)}</div>
    <div><div class="font-extrabold text-slate-800 mb-1">Coberturas</div>${emiTablaCoberturas(d.coberturas, d.moneda || p.moneda)}</div>
    <div><div class="font-extrabold text-slate-800 mb-1">Desglose de cuotas del INS</div>${emiTablaCuotas(d.desglose || d.cuotas, d.moneda || p.moneda)}</div>
    ${(d.observaciones || []).length ? `<div><div class="font-extrabold text-slate-800 mb-1">Observaciones</div>${d.observaciones.map(o => `<div>${mayusHtml(o)}</div>`).join('')}</div>` : ''}
    ${otrosHtml('Otros documentos')}
  </div>`;
}
