// =========================================================================
// v5.0.0-a16 — ETAPA 4: CARGAS AVANZADAS (BD v3.27 y v3.28)
// 1) Reparto del pago del asegurado (prima) del cajero entre varias pólizas o cuotas.
// 2) Corregir módulo de una póliza (solo SUPERADMIN).
// 3) Control de cargas de vencimientos: archivo idéntico bloqueado, mes ya cargado = reenvío, aviso de meses
//    faltantes, aviso de mes anterior al inicio de datos y orden por mes cuando hay varios archivos.
// 4) Bandeja «Reenvíos»: diferencias entre un archivo corregido del INS y lo ya cargado.
// Se carga DESPUÉS de 14a_proteccion_cargas.js: envuelve acciones existentes sin reescribirlas.
// CRC y USD nunca se suman. Pago del asegurado = prima; pago de la aseguradora = comisión.
// =========================================================================
ui.rep = null;
ui.reenvio = ui.reenvio || { filas: [], cargado: false, cargando: false, error: '', sociedad: null, sel: new Set() };
const tolMoneda = m => (m === 'USD' ? 0.01 : 1);

// =========================================================================
// 1) REPARTO DEL CAJERO
// =========================================================================
const REP_MOTIVO_ETQ = { ADELANTADO: 'Pago adelantado', ATRASO: 'Pago atrasado', SIN_POLIZA: 'La póliza no está en la cartera', SIN_RECIBO: 'No tiene recibo sin pagar', MONEDA_DISTINTA: 'La moneda no coincide' };
Object.assign(CAJ_MOTIVO_ETQ, { REPARTIDA: 'Repartido entre varios recibos (a mano)', REPARTIDA_AUTO: 'Repartido entre varios recibos (automático)' });

function cajAccionReparto(l) {
  const mot = String(l.motivo || '').split(' · ')[0];
  if (l.estado === 'VARIAS_POLIZAS' || (l.estado === 'REVISAR' && mot === 'VARIAS_DEUDAS')) {
    return `<button data-act="caj-repartir" data-id="${l.id}" class="px-2.5 py-1 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-[11px] font-extrabold">✂️ Repartir</button>`;
  }
  if (l.estado === 'APLICADA' && l.reparto && Array.isArray(l.reparto.partes) && l.reparto.partes.length) {
    return `<button data-act="caj-ver-reparto" data-id="${l.id}" class="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-bold">Ver reparto</button>`;
  }
  return '';
}
const reciboMem = id => (S.recibos || []).find(r => r.id === id) || null;
const montoRecibo = r => (r ? (r.monto_confirmado ?? r.monto_esperado ?? null) : null);
const recLabel = r => `${fmtFecha(r.vigencia_desde)} → ${fmtFecha(r.vigencia_hasta)}${montoRecibo(r) != null ? ' • ' + fmtMonto(montoRecibo(r), r.moneda) : ''}`;

function repEstado() {
  const R = ui.rep, tol = tolMoneda(R.moneda);
  const suma = roundMoney(R.partes.reduce((a, p) => a + (Number(p.monto) || 0), 0));
  const vistos = new Set(); let dup = false;
  R.partes.forEach(p => { if (p.recibo_id) { if (vistos.has(p.recibo_id)) dup = true; vistos.add(p.recibo_id); } });
  const completas = R.partes.length > 0 && R.partes.every(p => p.poliza_id && p.recibo_id && Number(p.monto) > 0);
  const cuadra = Math.abs(suma - R.montoCajero) <= tol + 1e-9;
  return { suma, dif: roundMoney(suma - R.montoCajero), cuadra, dup, completas, ok: cuadra && completas && !dup };
}
function repTotalesHtml() {
  const R = ui.rep, e = repEstado();
  return `<span class="${e.cuadra ? 'text-emerald-700' : 'text-rose-700'} font-black tabular-nums">${fmtMonto(e.suma, R.moneda)}</span> de <span class="font-black tabular-nums">${fmtMonto(R.montoCajero, R.moneda)}</span>
    ${e.cuadra ? '— cuadra ✔' : `— diferencia ${fmtMonto(e.dif, R.moneda)}`}${e.dup ? '<div class="text-rose-700 font-bold">Un mismo recibo aparece dos veces.</div>' : ''}${!e.completas ? '<div class="text-amber-800">Cada parte necesita póliza, recibo y un monto mayor que cero.</div>' : ''}`;
}
function repActualizarVivo() {
  const t = document.getElementById('rep-total'), b = document.getElementById('rep-aplicar');
  if (t) t.innerHTML = repTotalesHtml();
  if (b) b.disabled = !repEstado().ok;
}
function renderRep() {
  const R = ui.rep, l = R.linea;
  const filas = R.partes.map((p, i) => {
    const lig = p.poliza_id ? recibosLigables(p.poliza_id) : [];
    if (p.recibo_id && !lig.some(r => r.id === p.recibo_id) && reciboMem(p.recibo_id)) lig.push(reciboMem(p.recibo_id));
    const sel = p.poliza_id ? `<select data-rep-recibo="${i}" class="${SEL} w-full"><option value="">— elija el recibo —</option>${lig.map(r => `<option value="${r.id}" ${r.id === p.recibo_id ? 'selected' : ''}>${escapeHtml(recLabel(r))}</option>`).join('')}</select>` : '<span class="text-slate-400">No se puede repartir a esta póliza</span>';
    return `<tr class="align-top"><td class="px-2 py-2 font-mono font-bold">${escapeHtml(p.numero || '—')}${p.motivo ? `<div class="font-sans font-normal text-[10px] text-amber-800">${escapeHtml(REP_MOTIVO_ETQ[p.motivo] || p.motivo)}</div>` : ''}</td>
      <td class="px-2 py-2">${sel}</td>
      <td class="px-2 py-2"><input type="number" step="0.01" min="0" data-rep-monto="${i}" value="${escapeHtml(p.monto)}" class="${INPUT} text-right tabular-nums w-32"></td>
      <td class="px-2 py-2 text-right"><button data-act="rep-quitar" data-k="${i}" title="Quitar esta parte" class="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-bold">✕</button></td></tr>`;
  }).join('');
  const puedeAgregar = R.partes.some(p => p.poliza_id);
  abrirModal(`Repartir — recibo del cajero ${l.recibo_cajero} (${fmtMonto(l.monto, l.moneda)})`, `<div class="space-y-3 text-xs">
    <div class="p-3 rounded-xl bg-indigo-50 border border-indigo-200"><div><strong>Asegurado:</strong> ${mayusHtml(l.nombre || '—')} (${escapeHtml(l.identificacion || 'sin ID')}) • <strong>Fecha de pago:</strong> ${fmtFecha(l.fecha_pago)}</div>
      <div><strong>Póliza(s) del cajero:</strong> <span class="font-mono">${escapeHtml(l.polizas_texto || '—')}</span> • ${R.modo === 'DEUDAS' ? 'El recibo cubre varias cuotas de la misma póliza.' : 'El recibo cubre varias pólizas.'}</div>
      <div class="text-slate-600">Pago del asegurado (prima) en ${l.moneda === 'USD' ? 'dólares' : 'colones'}. El reparto se aplica solo si la suma es exacta (±${l.moneda === 'USD' ? '$0,01' : '₡1'}).</div></div>
    <div class="border border-slate-200 rounded-xl overflow-auto max-h-[50vh]"><table class="w-full text-left"><thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="px-2 py-1.5">Póliza</th><th class="px-2 py-1.5">Recibo</th><th class="px-2 py-1.5 text-right">Monto</th><th></th></tr></thead>
      <tbody class="divide-y divide-slate-100">${filas || '<tr><td colspan="4" class="px-3 py-4 text-center text-slate-400">No quedan partes.</td></tr>'}</tbody></table></div>
    <div class="flex flex-wrap items-center justify-between gap-2"><div id="rep-total">${repTotalesHtml()}</div>${puedeAgregar ? '<button data-act="rep-agregar" class="px-3 py-1.5 rounded-xl border border-slate-300 font-bold">＋ Agregar recibo</button>' : ''}</div>
    <div class="flex justify-end gap-2 pt-1"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Salir sin cambios</button>
      <button id="rep-aplicar" data-act="rep-aplicar" ${repEstado().ok ? '' : 'disabled'} class="px-4 py-2 rounded-xl bg-indigo-700 text-white font-extrabold disabled:opacity-40">Aplicar reparto</button></div></div>`, 'max-w-3xl');
}
ACC['caj-repartir'] = async el => {
  const l = (ui.cajero.lineas || []).find(x => x.id === el.dataset.id); if (!l) return;
  const prop = await q(sb.rpc('proponer_reparto_cajero', { p_linea: l.id }));
  ui.rep = { linea: l, moneda: l.moneda, montoCajero: Number(l.monto), modo: prop.modo,
    partes: (prop.partes || []).map(p => ({ numero: p.numero, poliza_id: p.poliza_id || null, recibo_id: p.recibo_id || null, monto: p.monto != null ? String(p.monto) : '', motivo: p.motivo || null })) };
  renderRep();
};
ACC['rep-quitar'] = el => { ui.rep.partes.splice(Number(el.dataset.k), 1); renderRep(); };
ACC['rep-agregar'] = () => {
  const R = ui.rep, base = R.partes.find(p => p.poliza_id); if (!base) return;
  const usados = new Set(R.partes.map(p => p.recibo_id).filter(Boolean));
  const r = recibosLigables(base.poliza_id).find(x => !usados.has(x.id));
  if (!r) { toast('No hay más recibos sin pago en esa póliza.', 'info'); return; }
  R.partes.push({ numero: base.numero, poliza_id: base.poliza_id, recibo_id: r.id, monto: montoRecibo(r) != null ? String(montoRecibo(r)) : '', motivo: null });
  renderRep();
};
ACC['rep-aplicar'] = () => conTarea('caj-accion', async () => {
  const R = ui.rep; if (!R || !repEstado().ok) throw new Error('El reparto no cuadra con el pago del asegurado (prima).');
  const partes = R.partes.map(p => ({ poliza_id: p.poliza_id, recibo_id: p.recibo_id, monto: Number(p.monto) }));
  await q(sb.rpc('resolver_cajero_reparto', { p_linea: R.linea.id, p_partes: partes }));
  const n = partes.length; ui.rep = null; cerrarModal(); await refrescarTrasCajero();
  toast(`Pago del asegurado repartido en ${n} recibo(s).`);
});
// Edición en vivo: el total se recalcula sin redibujar (no se pierde el foco)
document.addEventListener('input', e => {
  const t = e.target; if (!ui.rep || !t || t.dataset.repMonto === undefined) return;
  const p = ui.rep.partes[Number(t.dataset.repMonto)]; if (p) { p.monto = t.value; repActualizarVivo(); }
});
document.addEventListener('change', e => {
  const t = e.target; if (!ui.rep || !t || t.dataset.repRecibo === undefined) return;
  const p = ui.rep.partes[Number(t.dataset.repRecibo)]; if (!p) return;
  const antes = reciboMem(p.recibo_id), nuevo = reciboMem(t.value);
  const ma = montoRecibo(antes);
  p.recibo_id = t.value || null;
  if (nuevo && (p.monto === '' || (ma != null && Number(p.monto) === Number(ma)))) p.monto = montoRecibo(nuevo) != null ? String(montoRecibo(nuevo)) : p.monto;
  renderRep();
});
// Ver y deshacer un reparto aplicado
ACC['caj-ver-reparto'] = el => {
  const l = (ui.cajero.lineas || []).find(x => x.id === el.dataset.id); if (!l || !l.reparto) return;
  const partes = l.reparto.partes || [];
  const filas = partes.map(p => { const pol = S.polizas.find(x => x.id === p.poliza_id), r = reciboMem(p.recibo_id);
    return `<tr><td class="px-2 py-1.5 font-mono font-bold">${escapeHtml(pol ? pol.numero_poliza : '—')}</td><td class="px-2 py-1.5 font-mono">${r ? `${fmtFecha(r.vigencia_desde)} → ${fmtFecha(r.vigencia_hasta)}` : '—'}</td><td class="px-2 py-1.5 text-right tabular-nums font-bold">${fmtMonto(p.monto, l.moneda)}</td></tr>`; }).join('');
  abrirModal(`Reparto — recibo del cajero ${l.recibo_cajero}`, `<div class="space-y-3 text-xs">
    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">${l.reparto.automatico ? 'Repartido automáticamente (cuadró exacto y cada póliza tenía un recibo claro).' : 'Repartido a mano.'} Pago del asegurado (prima): <strong>${fmtMonto(l.monto, l.moneda)}</strong></div>
    <div class="border border-slate-200 rounded-xl overflow-hidden"><table class="w-full text-left"><thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="px-2 py-1.5">Póliza</th><th class="px-2 py-1.5">Recibo</th><th class="px-2 py-1.5 text-right">Monto</th></tr></thead><tbody class="divide-y divide-slate-100">${filas}</tbody></table></div>
    <div class="flex justify-end gap-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Cerrar</button>
      ${esAdmin() ? `<button data-act="caj-deshacer" data-id="${l.id}" class="px-4 py-2 rounded-xl bg-rose-700 text-white font-extrabold">Deshacer reparto…</button>` : ''}</div></div>`, 'max-w-xl');
};
ACC['caj-deshacer'] = el => {
  if (!esAdmin()) throw new Error('Solo el administrador puede deshacer un reparto.');
  abrirModal('Deshacer reparto', `<form data-form="caj-deshacer" class="space-y-3 text-xs"><input type="hidden" name="id" value="${escapeHtml(el.dataset.id)}">
    <p class="text-slate-600">Se borran los pagos creados por el reparto y sus recibos vuelven a quedar sin pago. Un reparto deshecho nunca se vuelve a aplicar solo. Si la comisión de alguno ya está marcada como pagada, la base no lo permite.</p>
    <div><label class="block font-bold text-slate-700 mb-1">Motivo * (mínimo 5 caracteres)</label><textarea name="motivo" required minlength="5" rows="2" class="${INPUT}"></textarea></div>${modalBtns('Deshacer reparto')}</form>`);
};
FORMS['caj-deshacer'] = fd => conTarea('caj-accion', async () => {
  const motivo = String(fd.get('motivo') || '').trim(); if (motivo.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('deshacer_reparto_cajero', { p_linea: fd.get('id'), p_motivo: motivo }));
  cerrarModal(); await refrescarTrasCajero(); toast('Reparto deshecho: los recibos quedaron sin pago.', 'info');
});

// =========================================================================
// 2) CORREGIR MÓDULO (solo SUPERADMIN)
// =========================================================================
ACC['pol-corregir-modulo'] = el => {
  if (!esSuper()) throw new Error('Solo el SUPERADMIN corrige el módulo.');
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  abrirModal(`Corregir módulo — ${p.numero_poliza}`, `<form data-form="pol-corregir-modulo" class="space-y-3 text-xs"><input type="hidden" name="id" value="${p.id}">
    <p class="text-slate-600">El módulo (2 últimos dígitos) nunca retrocede solo. Esta corrección deliberada queda en la bitácora.</p>
    ${campo('modulo', 'Módulo nuevo (2 dígitos)', { req: true, val: String(p.numero_poliza).slice(-2), extra: 'pattern="\\d{2}" maxlength="2"' })}
    <div><label class="block font-bold text-slate-700 mb-1">Nota * (mínimo 5 caracteres)</label><textarea name="nota" required minlength="5" rows="2" class="${INPUT}"></textarea></div>${modalBtns('Corregir módulo')}</form>`);
};
FORMS['pol-corregir-modulo'] = fd => conTarea('caj-accion', async () => {
  const id = fd.get('id'), mod = String(fd.get('modulo') || '').trim(), nota = String(fd.get('nota') || '').trim();
  if (!/^\d{2}$/.test(mod)) throw new Error('El módulo son 2 dígitos.');
  if (nota.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  const nuevo = await q(sb.rpc('corregir_modulo_poliza', { p_poliza: id, p_modulo: mod, p_nota: nota }));
  const p = S.polizas.find(x => x.id === id); if (p && nuevo) { p.numero_poliza = nuevo; p.mod_poliza = mod; }
  rebuildIndexes(); cerrarModal(); toast(`Módulo corregido: ${nuevo}.`); if (p) modalFichaPoliza(p);
});

// =========================================================================
// 3) CONTROL DE CARGAS DE VENCIMIENTOS (varios archivos, reenvío, meses faltantes, corte del histórico)
// =========================================================================
const mesDe = per => (per ? `${String(per).slice(5, 7)}/${String(per).slice(0, 4)}` : '—');
const tipoVencTxt = t => (t === 'VENC_RT' ? 'vencimientos RT' : 'vencimientos Daños');
async function consultarCargaPrevia(tipo, periodo, hash) {
  // v5.0.0-a20: sin esta respuesta no se sabe si es un reenvío; se detiene en vez de cargar como nuevo (sobrescribiría pólizas).
  try { return await q(sb.rpc('fn_carga_previa', { p_soc: S.sociedadId, p_tipo: tipo, p_periodo: periodo || null, p_hash: hash })); }
  catch (e) { throw new Error('No se pudo comprobar si este mes ya estaba cargado (' + errMsg(e) + '). No se cargó nada: refresque la página e intente de nuevo.'); }
}
ARCHIVOS.vencimientos = async files => {
  if (!getOwners().length) throw new Error('Primero crea un Intermediario en la sociedad (Parámetros → Usuarios).');
  const todasFilas = [], todosAvisos = [], nombres = [], archivos = [], control = { archivos: [], faltantes: [] };
  const huellas = []; for (const file of files) { progreso('Leyendo archivos', huellas.length, files.length); huellas.push(await huellaArchivo(file)); }
  const repetidos = new Set(); // el mismo archivo elegido dos veces
  for (const [fi, file] of files.entries()) {
    const hash = huellas[fi];
    if (repetidos.has(hash)) { todosAvisos.unshift(`${file.name}: es idéntico a otro archivo elegido. Se omitió para no repetirlo.`); continue; }
    repetidos.add(hash);
    const wb = await leerLibro(file); let tipoArch = null; const filasArchivo = [];
    // v5.0.0-a18: un libro con varias hojas del mismo tipo (p. ej. el original y una hoja filtrada a mano) duplicaba filas.
    // Por tipo (Daños / RT) se lee solo la hoja con más filas y se avisa de las omitidas.
    const hojas = [];
    for (const sh of wb.SheetNames) {
      const { nombre, filas } = leerHojaFilas(wb, sh);
      if (!filas.length) continue;
      const tipo = detectarTipoReporteVencimientos(filas);
      if (!tipo) { todosAvisos.push(`${file.name} [${nombre}]: formato no reconocido (debe ser Daños o RT).`); continue; }
      hojas.push({ nombre, filas, tipo });
    }
    const elegidas = [];
    for (const t of [...new Set(hojas.map(h => h.tipo))]) {
      const delTipo = hojas.filter(h => h.tipo === t).sort((a, b) => b.filas.length - a.filas.length);
      elegidas.push(delTipo[0]);
      delTipo.slice(1).forEach(h => todosAvisos.unshift(`${file.name}: la hoja «${h.nombre}» (${h.filas.length} filas) NO se leyó: ya se leyó «${delTipo[0].nombre}» (${delTipo[0].filas.length} filas) del mismo tipo. Así no se duplican las líneas.`));
    }
    for (const { nombre, filas, tipo } of elegidas) {
      const r = tipo === 'RT' ? parseVencimientosRT(filas, nombre) : parseVencimientosDanos(filas);
      nombres.push(`${file.name} (${tipo})`);
      r.filas.forEach(f => { f._hash = hash; });
      if (!tipoArch) tipoArch = tipo === 'RT' ? 'VENC_RT' : 'VENC_DANOS';
      filasArchivo.push(...r.filas);
      r.avisos.forEach(a => todosAvisos.push(`${file.name} → ${a}`));
    }
    if (!tipoArch) continue;
    const meses = {}; filasArchivo.filter(f => f.fechaVencimiento).forEach(f => { const m = f.fechaVencimiento.slice(0, 7); meses[m] = (meses[m] || 0) + 1; });
    const mes = Object.keys(meses).sort((a, b) => meses[b] - meses[a])[0], periodo = mes ? mes + '-01' : null;
    const prev = await consultarCargaPrevia(tipoArch, periodo, hash);
    if (prev.identica) { todosAvisos.unshift(`${file.name}: este archivo ya fue cargado (mismo contenido). Se omitió.`); continue; }
    const reenv = !!(prev.es_reenvio && prev.carga_original_id);
    const ult = prev.ultima_carga_mes || null;
    const entrada = { nombre: file.name, hash, tipo: tipoArch, periodo };
    if (reenv) { entrada.reenvio_de = prev.carga_original_id; filasArchivo.forEach(f => { f._reenvio = true; }); }
    archivos.push(entrada); todasFilas.push(...filasArchivo);
    control.archivos.push({ nombre: file.name, tipo: tipoArch, periodo, reenvio: reenv, ultima: ult, anteriorCorte: !!prev.anterior_al_corte, corte: prev.corte_historico || null });
  }
  progreso(null);
  if (!todasFilas.length) throw new Error(todosAvisos.filter(a => /ya fue cargado|idéntico/.test(a)).join('\n') || 'No se encontraron filas válidas en los archivos seleccionados.');
  // Varios archivos: se procesan por tipo (Daños, RT) y, dentro de cada tipo, por mes ascendente.
  const ordTipo = t => (t === 'VENC_DANOS' ? 0 : 1);
  const cmp = (a, b) => ordTipo(a.tipo) - ordTipo(b.tipo) || String(a.periodo || '9999').localeCompare(String(b.periodo || '9999')) || a.nombre.localeCompare(b.nombre);
  archivos.sort(cmp); control.archivos.sort(cmp);
  for (const tipo of ['VENC_DANOS', 'VENC_RT']) {
    const periodos = archivos.filter(a => a.tipo === tipo && a.periodo).map(a => a.periodo); if (!periodos.length) continue;
    try { const r = await q(sb.rpc('fn_meses_faltantes', { p_soc: S.sociedadId, p_tipo: tipo, p_periodos: periodos })); if ((r.faltantes || []).length) control.faltantes.push({ tipo, meses: r.faltantes }); }
    catch (e) { todosAvisos.unshift(`No se pudo revisar si faltan meses de ${tipoVencTxt(tipo)} (${errMsg(e)}). Revise el orden de cargas antes de continuar.`); }
  }
  const dep = depurarFilasVencimientos(todasFilas); dep.avisos.forEach(a => todosAvisos.unshift(a));
  const idPend = resolverIdentificacionesDanadas(dep.filas);
  const idAuto = dep.filas.filter(f => f.cliente.autoCorregida).length;
  if (idAuto) todosAvisos.unshift(`${idAuto} fila(s) con identificación dañada en el archivo se reconocieron automáticamente (corrección guardada o póliza ya registrada).`);
  ui.cap = { archivo: [...new Set(nombres)].join(' + '), archivos, todasLineas: todasFilas, filas: dep.filas, avisos: todosAvisos, exCli: new Set(), exPol: new Set(), reasignar: false, paso: 1, idPend, idCorr: {}, control };
  if (idPend.length) setTimeout(() => toast(`URGENTE: ${idPend.length} asegurado(s) con la identificación dañada en el archivo. Corríjalos en la compuerta antes de continuar.`, 'error'), 50);
  toast(`${todasFilas.length} filas leídas de ${archivos.length} archivo(s).`, 'info');
};

// En un reenvío, las pólizas que ya existen NO se actualizan desde el archivo: sus recibos se comparan en la base
// (aplicar_reenvio_vencimientos) y lo protegido queda en la bandeja «Reenvíos». Solo las pólizas nuevas se crean.
(function () {
  const o = aplicarImportacion;
  aplicarImportacion = async function (plan, owner) {
    const c = ui.cap;
    if (c && (c.archivos || []).some(a => a.reenvio_de)) plan = { ...plan, actualizadas: plan.actualizadas.filter(f => !f._reenvio) };
    return o(plan, owner);
  };
})();

// Panel de control dentro de la compuerta
(function () {
  const o = VISTAS.capturas;
  VISTAS.capturas = () => {
    let html = o(); const c = ui.cap;
    if (!c || !c.control || !c.control.archivos.length) return html;
    const panel = panelControlCarga(c.control);
    const marca = '<div class="bg-white rounded-2xl border-2 border-amber-300';
    const i = html.indexOf(marca);
    return i < 0 ? html : html.slice(0, i) + panel + html.slice(i);
  };
})();
function panelControlCarga(ctl) {
  const fila = (a, i) => `<tr class="align-top"><td class="px-2 py-1.5 text-center font-black">${i + 1}</td><td class="px-2 py-1.5 font-bold">${escapeHtml(a.nombre)}<div class="font-normal text-slate-500">${tipoVencTxt(a.tipo)} • ${mesDe(a.periodo)}</div></td>
    <td class="px-2 py-1.5">${a.reenvio ? `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-950 font-extrabold text-[10px]">REENVÍO</span><div class="text-[10px] text-slate-600">Mes ya cargado${a.ultima ? ` (${escapeHtml(a.ultima.archivo || '')}, ${fmtFecha(String(a.ultima.fecha || '').slice(0, 10))})` : ''}</div>` : '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-extrabold text-[10px]">Mes nuevo</span>'}
      <label class="mt-1.5 flex items-start gap-1.5 text-[10px] font-bold text-slate-800 cursor-pointer"><input type="checkbox" data-act="cap-completo" data-i="${i}" ${a.completo ? 'checked' : ''}> <span>Este es el listado completo que envió el INS (todas las pólizas de la sociedad, no un filtro a mano)</span></label>
      ${a.anteriorCorte ? `<div class="mt-1 text-[10px] text-rose-800 font-bold">Este mes es anterior al inicio de datos (${fmtFecha(a.corte)}). Sus recibos quedarán como históricos.${esAdmin() ? ` <button data-act="cap-bajar-corte" data-i="${i}" class="ml-1 px-2 py-0.5 rounded-lg bg-white border border-rose-400 font-extrabold">Bajar el inicio de datos a este mes</button>` : ''}</div>` : ''}</td></tr>`;
  const falt = ctl.faltantes.flatMap(f => f.meses.map(m => `Falta el mes ${mesDe(m)} de ${tipoVencTxt(f.tipo)}.`));
  const hayReenvio = ctl.archivos.some(a => a.reenvio);
  return `<div class="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-2.5"><div class="text-sm font-extrabold text-slate-900">🗂️ Control de la carga (orden de proceso)</div>
    <div class="border border-slate-200 rounded-xl overflow-hidden"><table class="w-full text-[11px]"><thead class="bg-slate-800 text-white text-[10px] uppercase"><tr><th class="px-2 py-1.5">#</th><th class="px-2 py-1.5 text-left">Archivo</th><th class="px-2 py-1.5 text-left">Situación</th></tr></thead><tbody class="divide-y divide-slate-100">${ctl.archivos.map(fila).join('')}</tbody></table></div>
    ${falt.length ? `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950 font-bold">${falt.map(escapeHtml).join('<br>')}<div class="font-normal">Al cargar se le pedirá confirmar que quiere cargar de todas formas.</div></div>` : ''}
    ${hayReenvio ? '<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-950">Un <strong>reenvío</strong> se compara línea por línea con lo ya cargado: lo no protegido se aplica solo; lo pagado, editado a mano o verificado queda en la bandeja <strong>🔁 Reenvíos</strong> con casilla. Las pólizas que ya existen no se actualizan desde este archivo.</div>' : ''}</div>`;
}
ACC['cap-bajar-corte'] = el => {
  const a = ui.cap && ui.cap.control && ui.cap.control.archivos[Number(el.dataset.i)]; if (!a) return;
  abrirModal('Bajar el inicio de datos', `<form data-form="cap-bajar-corte" class="space-y-3 text-xs"><input type="hidden" name="i" value="${el.dataset.i}">
    <p>El inicio de datos pasa a <strong>${fmtFecha(String(a.periodo).slice(0, 7) + '-01')}</strong>. Los recibos históricos desde ese mes que no tengan pago ni comisión se reabren. Solo se puede bajar, nunca subir.</p>
    <div><label class="block font-bold text-slate-700 mb-1">Motivo * (mínimo 5 caracteres)</label><textarea name="nota" required minlength="5" rows="2" class="${INPUT}"></textarea></div>${modalBtns('Bajar el inicio de datos')}</form>`);
};
FORMS['cap-bajar-corte'] = fd => conTarea('caj-accion', async () => {
  const a = ui.cap && ui.cap.control && ui.cap.control.archivos[Number(fd.get('i'))]; if (!a) return;
  const nota = String(fd.get('nota') || '').trim(); if (nota.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  const r = await q(sb.rpc('ajustar_corte_historico', { p_soc: S.sociedadId, p_fecha: String(a.periodo).slice(0, 7) + '-01', p_nota: nota }));
  a.anteriorCorte = false; cerrarModal(); await refrescarRecibosMemoria(); invalidarVerificacion();
  toast(`Inicio de datos bajado a ${fmtFecha(r.corte_nuevo)}: ${r.recibos_reabiertos} recibo(s) reabiertos.`);
});
// Confirmación previa al «Cargar pólizas» cuando hay reenvío, meses faltantes o meses anteriores al corte
envolver('cap-aplicar', async () => {
  const c = ui.cap; if (!c || !c.control) return true;
  const ctl = c.control, avisos = [];
  ctl.archivos.filter(a => a.reenvio).forEach(a => avisos.push(`${a.nombre} es un REENVÍO del mes ${mesDe(a.periodo)} de ${tipoVencTxt(a.tipo)}: se compara línea por línea; lo protegido queda en la bandeja Reenvíos.`));
  ctl.faltantes.forEach(f => f.meses.forEach(m => avisos.push(`Falta el mes ${mesDe(m)} de ${tipoVencTxt(f.tipo)}. ¿Cargar de todas formas?`)));
  ctl.archivos.filter(a => a.anteriorCorte).forEach(a => avisos.push(`${a.nombre}: el mes ${mesDe(a.periodo)} es anterior al inicio de datos (${fmtFecha(a.corte)}); sus recibos quedarán como históricos.`));
  if (!avisos.length) return true;
  return await confirmarAccion({ titulo: 'Revisar antes de cargar', boton: 'Cargar de todas formas',
    filas: [['Sociedad activa', sociedadTxt()], ['Orden de proceso', ctl.archivos.map((a, i) => `${i + 1}. ${escapeHtml(a.nombre)} (${mesDe(a.periodo)})`).join('<br>')]],
    avisos, check: ctl.faltantes.length ? 'Entiendo que faltan meses y quiero cargar de todas formas.' : 'Entendido: quiero continuar con la carga.' });
});

// =========================================================================
// 4) BANDEJA «REENVÍOS»
// =========================================================================
const REENV_PROT_ETQ = { RECIBO_PAGADO: 'recibo ya pagado', RECIBO_ANULADO: 'recibo anulado', MARCA_MANUAL: 'marcado a mano', MONTO_EDITADO: 'editado a mano', LIMITE_EDITADO: 'editado a mano', HISTORICO: 'histórico',
  POLIZA_VERIFICADA: 'póliza verificada', CAMBIA_CALENDARIO: 'cambia la forma de pago: se recalculan los recibos', FECHA_CHOCA: 'la fecha choca con otro recibo' };
const REENV_CAMPO_ETQ = { monto: 'Monto', fecha: 'Fecha de cobro', fecha_limite: 'Último día para pagar', forma_pago: 'Forma de pago', poliza_referencia: 'Referencia (placa o bien)' };
const REENV_ESTADO_ETQ = { PENDIENTE: ['Pendiente', 'bg-amber-100 text-amber-950'], AUTO: ['Aplicado solo', 'bg-emerald-100 text-emerald-900'], APLICADA: ['Aplicada', 'bg-emerald-100 text-emerald-900'], DESCARTADA: ['Descartada', 'bg-slate-200 text-slate-800'], REVISADA: ['Revisada', 'bg-sky-100 text-sky-900'] };
const REENV_AYUDA = 'Diferencias entre un archivo corregido del INS y lo ya cargado. Lo no protegido se aplicó solo; aquí queda lo que necesita su revisión.';

async function cargarReenvios() {
  const R = ui.reenvio, sid = S.sociedadId; R.cargando = true; R.error = '';
  try {
    const filas = await fetchAll('v_reenvio_diferencias', x => x.eq('sociedad_id', sid).order('created_at', { ascending: false }).order('id'));
    if (sid !== S.sociedadId) return;
    R.filas = filas; R.sociedad = sid;
  } catch (e) { R.error = errMsg(e); R.filas = []; R.sociedad = sid; }
  finally { R.cargado = true; R.cargando = false; R.sel.clear(); render(); }
}
function invalidarReenvios() { ui.reenvio.cargado = false; ui.reenvio.sociedad = null; }
const reenvPend = () => (ui.reenvio.filas || []).filter(x => x.estado === 'PENDIENTE').length;
function dispararReenvios() { const R = ui.reenvio; if (S.sociedadId && (!R.cargado || R.sociedad !== S.sociedadId) && !R.cargando) { R.cargando = true; setTimeout(cargarReenvios, 0); } }
// Entrada en el menú (no para el asistente: no resuelve diferencias)
(function () {
  const nv = navItems;
  navItems = function () {
    const l = nv();
    if (esAsist()) return l;
    dispararReenvios();
    const n = reenvPend(), i = l.findIndex(x => x[0] === 'capturas');
    l.splice(i + 1, 0, ['reenvios', 'Reenvíos de archivos INS', '🔁', n ? `<span title="Diferencias de archivos corregidos del INS por revisar" class="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-black cursor-help bg-amber-500 text-white">${n}</span>` : '']);
    return l;
  };
})();
function valCampoReenv(k, v, mon) {
  if (v === null || v === undefined || v === '') return '—';
  if (k === 'monto') return escapeHtml(fmtMonto(v, mon));
  if (k === 'fecha' || k === 'fecha_limite') return escapeHtml(fmtFecha(String(v).slice(0, 10)));
  return mayusHtml(v);
}
function reenvFiltradas() {
  const R = ui.reenvio, mes = F('reMes', 'TODOS'), tipo = F('reTipo', 'TODOS'), est = F('reEstado', 'PENDIENTE'), dif = F('reDif', 'TODOS'), a = F('agente', 'TODOS'), qt = normalizeTextKey(F('reQ'));
  return (R.filas || []).filter(x => (mes === 'TODOS' || String(x.periodo || '').slice(0, 7) === mes) && (tipo === 'TODOS' || x.fuente === tipo) && (est === 'TODAS' || x.estado === est) && (dif === 'TODOS' || x.tipo === dif)
    && (a === 'TODOS' || (a === 'SIN' ? !x.owner_id : x.owner_id === a)) && (!qt || normalizeTextKey([x.numero_poliza, x.nombre_archivo, x.intermediario].join(' ')).includes(qt)));
}
const puedeResolverReenv = r => esAdmin() || (rol() === 'AGENTE' && r.owner_id === S.perfil.id);
VISTAS.reenvios = () => {
  const R = ui.reenvio; dispararReenvios();
  const meses = [...new Set((R.filas || []).map(x => String(x.periodo || '').slice(0, 7)).filter(Boolean))].sort().reverse();
  const lista = reenvFiltradas();
  const filtros = `${selAgente()}${buscador('reQ', 'Buscar póliza o archivo...')}
    <select data-in="reMes" class="${SEL}"><option value="TODOS">Todos los meses</option>${meses.map(m => `<option value="${m}" ${F('reMes', 'TODOS') === m ? 'selected' : ''}>${m.slice(5)}/${m.slice(0, 4)}</option>`).join('')}</select>
    ${filtroSelect('reTipo', 'Tipo de archivo', [['TODOS', 'Daños y RT'], ['VENC_DANOS', 'Vencimientos Daños'], ['VENC_RT', 'Vencimientos RT']], 'TODOS')}
    ${filtroSelect('reDif', 'Tipo de diferencia', [['TODOS', 'Todas las diferencias'], ['CAMBIO', 'Cambios'], ['DESAPARECIDA', 'No están en el reenvío'], ['NUEVA', 'Líneas nuevas']], 'TODOS')}
    ${filtroSelect('reEstado', 'Estado', [['PENDIENTE', 'Pendientes'], ['TODAS', 'Todas'], ['AUTO', 'Aplicadas solas'], ['APLICADA', 'Aplicadas'], ['REVISADA', 'Revisadas'], ['DESCARTADA', 'Descartadas']], 'PENDIENTE')}`;
  let cuerpo;
  if (!R.cargado || R.sociedad !== S.sociedadId) cuerpo = '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Leyendo las diferencias desde la base…</div>';
  else if (R.error) cuerpo = `<div class="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-rose-800">No se pudo leer: ${escapeHtml(R.error)}<div class="mt-3"><button data-act="rea-recargar" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">Reintentar lectura</button></div></div>`;
  else cuerpo = listaEstandar({
    clave: 'reenv', filas: lista, idDe: r => r.id, sel: ui.reenvio.sel, vacio: 'No hay diferencias con los filtros actuales.',
    acciones: nSel => nSel ? `<button data-act="rea-accion" data-a="APLICAR" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-extrabold">✓ Aplicar</button><button data-act="rea-accion" data-a="REVISADA" class="px-2.5 py-1 rounded-lg bg-sky-700 text-white font-extrabold">Revisada</button><button data-act="rea-accion" data-a="DESCARTAR" class="px-2.5 py-1 rounded-lg bg-slate-700 text-white font-extrabold">Descartar</button>` : '',
    cols: [
      { k: 'poliza', l: 'Póliza', orden: r => r.numero_poliza || '', celda: r => `<div class="font-mono font-bold">${escapeHtml(r.numero_poliza || '—')}</div><div class="text-[10px] text-slate-500">${escapeHtml(r.forma_pago || '')}${r.intermediario ? ' • ' + mayusHtml(r.intermediario) : ''}</div>${r.recibo_desde ? `<div class="text-[10px] text-slate-500 font-mono">Recibo ${fmtFecha(r.recibo_desde)} → ${fmtFecha(r.recibo_hasta)}</div>` : ''}` },
      { k: 'mes', l: 'Archivo', orden: r => r.periodo || '', celda: r => `<div class="font-mono">${mesDe(r.periodo)}</div><div class="text-[10px] text-slate-500">${r.fuente === 'VENC_RT' ? 'Vencimientos RT' : 'Vencimientos Daños'} • ${escapeHtml(r.nombre_archivo || '')}</div>` },
      { k: 'tipo', l: 'Diferencia', orden: r => r.tipo, celda: r => {
        if (r.tipo === 'DESAPARECIDA') return '<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-900 text-[10px] font-extrabold">⚠️ No está en el reenvío — Revisar</span>';
        if (r.tipo === 'NUEVA') return '<span class="px-2 py-0.5 rounded-full bg-sky-100 text-sky-900 text-[10px] font-bold">Línea nueva (cargada normal)</span>';
        const campos = r.campos || {};
        return `<table class="text-[11px]">${Object.keys(campos).map(k => `<tr><td class="pr-2 text-slate-500">${escapeHtml(REENV_CAMPO_ETQ[k] || k)}</td><td class="pr-1 line-through text-slate-400">${valCampoReenv(k, campos[k].antes, r.moneda)}</td><td class="pr-1">→</td><td class="font-bold">${valCampoReenv(k, campos[k].ahora, r.moneda)}</td></tr>`).join('')}</table>`
          + (r.protegido ? `<div class="mt-1 flex flex-wrap gap-1">${(r.motivo_proteccion || []).map(m => `<span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold">${escapeHtml(REENV_PROT_ETQ[m] || m)}</span>`).join('')}</div>` : ''); } },
      { k: 'estado', l: 'Estado', orden: r => r.estado, celda: r => { const e = REENV_ESTADO_ETQ[r.estado] || [r.estado, 'bg-slate-100 text-slate-700']; return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${e[1]}">${e[0]}</span>${r.nota ? `<div class="text-[10px] text-slate-500 mt-0.5">${escapeHtml(r.nota)}</div>` : ''}`; } },
      { l: 'Acciones', right: true, cls: 'whitespace-nowrap space-x-1', celda: r => {
        if (r.estado !== 'PENDIENTE' || !puedeResolverReenv(r)) return '';
        return r.tipo === 'CAMBIO'
          ? `<button data-act="rea-accion" data-a="APLICAR" data-id="${r.id}" class="px-2 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-extrabold">Aplicar</button><button data-act="rea-accion" data-a="DESCARTAR" data-id="${r.id}" class="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-bold">Descartar</button>`
          : `<button data-act="rea-accion" data-a="REVISADA" data-id="${r.id}" class="px-2 py-1 rounded-lg bg-sky-700 text-white text-[11px] font-extrabold">Revisada</button><button data-act="rea-accion" data-a="DESCARTAR" data-id="${r.id}" class="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-bold">Descartar</button>`; } }
    ]
  });
  return `<div class="space-y-4">${cabecera('Reenvíos de archivos corregidos del INS', 'Compara cada archivo corregido con lo ya cargado. Nada se borra.', filtros)}
    <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700">ℹ️ ${escapeHtml(REENV_AYUDA)}</div>${avisoFiltroAgente()}${cuerpo}</div>`;
};
ACC['rea-recargar'] = () => { invalidarReenvios(); ui.reenvio.error = ''; render(); };
// Aplicar / Revisada / Descartar (una fila o las seleccionadas)
ACC['rea-accion'] = el => {
  const accion = el.dataset.a, R = ui.reenvio;
  const ids = el.dataset.id ? [el.dataset.id] : [...R.sel];
  const filas = (R.filas || []).filter(x => ids.includes(x.id) && x.estado === 'PENDIENTE' && (accion === 'APLICAR' ? x.tipo === 'CAMBIO' : accion === 'REVISADA' ? x.tipo === 'DESAPARECIDA' : true));
  if (!filas.length) throw new Error(accion === 'APLICAR' ? 'Solo los cambios pendientes se pueden aplicar.' : accion === 'REVISADA' ? 'Solo las líneas «No está en el reenvío» se marcan como revisadas.' : 'No hay diferencias pendientes en la selección.');
  const prot = filas.filter(x => x.protegido).length, requiere = accion === 'DESCARTAR' || (accion === 'APLICAR' && prot > 0);
  const titulo = { APLICAR: 'Aplicar cambios del reenvío', REVISADA: 'Marcar como revisadas', DESCARTAR: 'Descartar diferencias' }[accion];
  abrirModal(titulo, `<form data-form="rea-accion" class="space-y-3 text-xs"><input type="hidden" name="a" value="${accion}"><input type="hidden" name="ids" value="${filas.map(x => x.id).join(',')}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><strong>${filas.length}</strong> diferencia(s) • Sociedad: ${sociedadTxt()}${accion === 'APLICAR' && prot ? `<div class="text-amber-900 font-bold mt-1">${prot} de ellas están protegidas (pagadas, editadas a mano o verificadas): se aplican por su decisión y queda en bitácora.</div>` : ''}
      ${accion === 'APLICAR' ? '<div class="text-slate-600 mt-1">Se actualizan el monto, la fecha, la forma de pago y la referencia de los recibos y pólizas según el archivo corregido.</div>' : ''}</div>
    <div><label class="block font-bold text-slate-700 mb-1">Nota ${requiere ? '* (mínimo 5 caracteres)' : '(opcional)'}</label><textarea name="nota" ${requiere ? 'required minlength="5"' : ''} rows="2" class="${INPUT}"></textarea></div>
    ${modalBtns(accion === 'APLICAR' ? 'Aplicar' : accion === 'REVISADA' ? 'Marcar revisadas' : 'Descartar')}</form>`);
};
FORMS['rea-accion'] = fd => conTarea('caj-accion', async () => {
  const accion = fd.get('a'), ids = String(fd.get('ids') || '').split(',').filter(Boolean), nota = String(fd.get('nota') || '').trim();
  const filas = (ui.reenvio.filas || []).filter(x => ids.includes(x.id)), prot = filas.some(x => x.protegido);
  if ((accion === 'DESCARTAR' || (accion === 'APLICAR' && prot)) && nota.length < 5) throw new Error('Indique una nota (mínimo 5 caracteres).');
  let n = 0;
  for (let i = 0; i < ids.length; i += 100) { const r = await q(sb.rpc('resolver_reenvio_diferencias', { p_ids: ids.slice(i, i + 100), p_accion: accion, p_nota: nota || null })); n += Number((r || {}).resueltas || 0); }
  cerrarModal(); ui.reenvio.sel.clear(); await cargarReenvios(); await refrescarRecibosMemoria(); invalidarVerificacion();
  toast(`${n} diferencia(s): ${accion === 'APLICAR' ? 'aplicadas' : accion === 'REVISADA' ? 'marcadas como revisadas' : 'descartadas'}.`, accion === 'APLICAR' ? 'success' : 'info');
});
