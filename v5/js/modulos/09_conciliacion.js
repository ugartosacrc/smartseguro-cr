// =========================================================================
// VISTA: CONCILIACIÓN BIDIRECCIONAL AL 100 %
// =========================================================================
ARCHIVOS.cajero = async files => {
  const todasEntradas = [], nombres = [];
  for (const f of files) {
    const buf = await f.arrayBuffer();
    const pages = await extractPdfTextLines(buf);
    const entradas = parseCajeroVirtualPdfLines(pages);
    nombres.push(f.name);
    todasEntradas.push(...entradas);
  }
  if (!todasEntradas.length) throw new Error('No se encontraron recibos en los PDF seleccionados.');
  const items = conciliarCajero(todasEntradas, polVisibles(), S.refsAplicadas);
  ui.concil = { archivo: nombres.join(' + '), items, montos: {}, excl: new Set(), soloAjuste: new Set(), subTab: 'LISTO' };
  S.vista = 'conciliacion';
  toast(`${items.length} recibos leídos de ${files.length} archivo(s).`, 'info');
};
const ESTADO_CONC = {
  SIN_PAGO: ['bg-rose-100 text-rose-900', '1. En Vencimientos (NO en Pagos)'],
  NO_ENCONTRADA: ['bg-amber-100 text-amber-950', '2. En Pagos (NO en Vencimientos)'],
  MULTIPOLIZA: ['bg-violet-100 text-violet-900', '3. Multipóliza'],
  APLICADOS: ['bg-teal-100 text-teal-900', '4. Pólizas / Recibos Aplicados'],
  LISTO: ['bg-emerald-100 text-emerald-900', '5. Recibos listos para aplicar']
};
VISTAS.conciliacion = () => {
  const c = ui.concil;
  if (!c) {
    return `<div class="space-y-4">
      ${cabecera('Conciliación de Vencimientos vs Pagos', 'ADMIN aplica pagos de todos los intermediarios imputándolos automáticamente a la cartera de cada póliza.', btnAyuda('conciliacion'))}
      <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
        <p class="text-sm text-slate-600">Selecciona uno o varios reportes del Cajero Virtual del INS (.pdf) para iniciar el cruce.</p>
        <input type="file" multiple data-file="cajero" accept=".pdf,application/pdf" class="text-xs">
      </div></div>`;
  }
  const sub = c.subTab || 'LISTO', hoy = getTodayISO();
  const idsConRecibo = new Set();
  c.items.forEach(i => (i.polizasEncontradas || []).forEach(x => idsConRecibo.add(x.poliza.id)));
  const vencSinPago = polVisibles().filter(p => calcularCicloVida(p, hoy).estado === 'Vigente' && !idsConRecibo.has(p.id));
  const noEncontradas = c.items.filter(i => i.estado === 'NO_ENCONTRADA');
  const multipolizas = c.items.filter(i => i.estado === 'MULTIPOLIZA');
  const aplicadosItems = c.items.filter(i => i.estado === 'DUPLICADO' || i.estado === 'INCOMPLETO' || i.estado === 'DESESTIMADO');
  const listosItems = c.items.filter(i => i.estado === 'LISTO');
  const listosMarcados = listosItems.filter(i => !c.excl.has(i.recibo));
  // v4.3 multipóliza: montos precargados con la prima de vencimientos; casilla por póliza y por recibo; se marca solo si cuadra.
  c.multiSel = c.multiSel || new Set(); c.multiPolOff = c.multiPolOff || new Set(); c.multiIni = c.multiIni || new Set();
  multipolizas.forEach(i => {
    if (c.multiIni.has(i.recibo)) return; c.multiIni.add(i.recibo);
    i.polizasEncontradas.forEach(x => { const k = i.recibo + '|' + x.poliza.id; if (c.montos[k] === undefined || c.montos[k] === '') c.montos[k] = String(roundMoney(Number(x.poliza.prima_total || 0))); });
    if (multiCuadra(i, c)) c.multiSel.add(i.recibo);
  });
  const multiOk = multipolizas.filter(i => c.multiSel.has(i.recibo) && multiSuma(i, c) > 0);

  const counts = { SIN_PAGO: vencSinPago.length, NO_ENCONTRADA: noEncontradas.length, MULTIPOLIZA: multipolizas.length, APLICADOS: aplicadosItems.length, LISTO: listosItems.length };
  let tablaHtml = '';
  if (sub === 'SIN_PAGO') {
    const pg = paginar('conc-sp', aplicarOrden('conc-sp', vencSinPago, { poliza: p => p.numero_poliza, cliente: p => clienteDe(p).nombre || '', venc: p => p.fecha_vencimiento || '', estatus: p => calcularCicloVida(p, hoy).estatus || '', prima: p => Number(p.prima_total || 0) }), 50);
    tablaHtml = `<table class="w-full text-left text-xs">${thSort('conc-sp', [{ k: 'poliza', l: 'Aseguradora / Póliza' }, { k: 'cliente', l: 'Asegurado / Cédula' }, { k: 'venc', l: 'Vencimiento / Límite' }, { k: 'estatus', l: 'Estatus' }, { k: 'prima', l: 'Prima', right: true }, '>Acción rápida'])}<tbody class="divide-y divide-slate-100">
      ${pg.filas.length ? pg.filas.map(p => { const cli = clienteDe(p), life = calcularCicloVida(p, hoy); return `<tr class="hover:bg-slate-50"><td class="px-4 py-2.5">${asegLogoBadge(p.aseguradora_id)} <span class="font-mono font-bold ml-1">${escapeHtml(p.numero_poliza)}</span></td>
        <td class="px-4 py-2.5"><div class="font-bold">${escapeHtml(cli.nombre || '—')}</div><div class="font-mono text-[11px] text-slate-500">${escapeHtml(cli.cedula || '')}</div></td>
        <td class="px-4 py-2.5 font-mono text-[11px]">Vence: ${fmtFecha(p.fecha_vencimiento)}<div>Límite: ${fmtFecha(p.fecha_limite_pago)}</div></td>
        <td class="px-4 py-2.5"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE[life.code]}">${life.estatus}</span></td>
        <td class="px-4 py-2.5 text-right tabular-nums font-bold">${fmtMonto(p.prima_total, p.moneda)}</td>
        <td class="px-4 py-2.5 text-right"><button data-act="cobro" data-id="${p.id}" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold">💳 Cobro externo</button></td></tr>`; }).join('') : '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">Todas las pólizas vigentes tienen recibo asociado.</td></tr>'}
    </tbody></table>${pg.nav}`;
  } else {
    const listaAct = sub === 'NO_ENCONTRADA' ? noEncontradas : sub === 'MULTIPOLIZA' ? multipolizas : sub === 'APLICADOS' ? aplicadosItems : listosItems;
    const pg = paginar('conc-' + sub, aplicarOrden('conc-l', listaAct, { recibo: i => i.recibo || '', cliente: i => i.clienteNombre || '', fecha: i => i.fechaPago || '', monto: i => Number(i.montoRecibo || 0), motivo: i => i.nota || i.estado || '' }), 50);
    const allListoChecked = listosItems.length > 0 && listosItems.every(i => !c.excl.has(i.recibo));
    const selNE = sub === 'NO_ENCONTRADA';
    const allNEChecked = selNE && noEncontradas.length > 0 && noEncontradas.every(i => ui.concSel.has(i.recibo));
    tablaHtml = `${selNE && ui.concSel.size ? `<div class="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between text-xs"><span><strong>${ui.concSel.size}</strong> recibo(s) seleccionados</span><button data-act="conc-desestimar-lote" class="px-3 py-1.5 rounded-lg bg-slate-700 text-white font-extrabold">🚫 Desestimar seleccionados (ajenos a cartera)</button></div>` : ''}<table class="w-full text-left text-xs">${thSort('conc-l', [sub === 'LISTO' ? `<input type="checkbox" data-act="conc-todos" ${allListoChecked ? 'checked' : ''}>` : sub === 'MULTIPOLIZA' ? `<input type="checkbox" data-act="conc-multi-todos" ${multipolizas.length && multipolizas.every(i => c.multiSel.has(i.recibo)) ? 'checked' : ''}>` : (selNE ? `<input type="checkbox" data-act="conc-ne-todos" ${allNEChecked ? 'checked' : ''}>` : 'Sel.'), { k: 'recibo', l: 'Recibo / ID' }, { k: 'cliente', l: 'Asegurado' }, { k: 'fecha', l: 'Fecha pago' }, { k: 'monto', l: 'Monto recibo', right: true }, { k: 'motivo', l: 'Motivo / Diagnóstico' }, '>Subsanación / Detalle'])}<tbody class="divide-y divide-slate-100">
      ${pg.filas.length ? pg.filas.map(i => {
        let det = '';
        if (i.estado === 'LISTO') {
          const p = i.polizasEncontradas[0].poliza;
          det = `<div class="font-mono font-bold text-emerald-900">${escapeHtml(p.numero_poliza)} <span class="font-sans text-[10px] text-slate-500">(${escapeHtml(ownerNombre(p.owner_id))})</span></div>
            <div class="text-[11px] text-slate-500">${escapeHtml(clienteDe(p).nombre || '')} • prima ${fmtMonto(p.prima_total, p.moneda)}${Math.abs(i.diferenciaPct || 0) > 0 ? ` • <span class="text-amber-700 font-bold">dif. ${i.diferenciaPct > 0 ? '+' : ''}${i.diferenciaPct}%</span>` : ''}</div>
            <label class="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-slate-600"><input type="checkbox" data-act="conc-ajuste" data-k="${escapeHtml(i.recibo)}" ${c.soloAjuste.has(i.recibo) ? 'checked' : ''}> Endoso / Ajuste (no avanzar venc.)</label>`;
        } else if (i.estado === 'MULTIPOLIZA') {
          const suma = multiSuma(i, c), dif = roundMoney(suma - Number(i.montoRecibo || 0));
          det = i.polizasEncontradas.map(x => { const k = i.recibo + '|' + x.poliza.id; return `<div class="flex items-center justify-end gap-2 mb-1"><input type="checkbox" data-act="conc-multi-pol" data-k="${escapeHtml(k)}" ${c.multiPolOff.has(k) ? '' : 'checked'}><span class="font-mono text-[11px]">${escapeHtml(x.poliza.numero_poliza)}</span><span class="text-[10px] text-slate-500 max-w-[140px] truncate" title="${escapeHtml(x.poliza.referencia || '')}">${escapeHtml(x.poliza.referencia || clienteDe(x.poliza).nombre || '')}</span><input type="number" step="0.01" data-act-change="conc-monto" data-k="${escapeHtml(k)}" value="${escapeHtml(c.montos[k] ?? '')}" placeholder="Monto" class="w-28 px-2 py-1 rounded-lg border border-slate-300 text-xs text-right"></div>`; }).join('')
            + `<div class="text-[11px] font-bold ${Math.abs(dif) <= 1 ? 'text-emerald-700' : 'text-amber-700'}">Suma ${fmtMonto(suma, i.moneda)} • ${Math.abs(dif) <= 1 ? '✓ Cuadra con el recibo' : `Diferencia ${fmtMonto(dif, i.moneda)}`}</div>`
            + (i.polizasEncontradas.length ? '' : '<div class="text-[11px] text-rose-700">Ninguna póliza del recibo está en la cartera.</div>');
        } else if (i.estado === 'NO_ENCONTRADA') {
          det = `<div class="font-mono text-[10px] text-slate-600 mb-1">Póliza: ${escapeHtml((i.polizaTokens || []).join(', ') || 'Sin número')}</div><button data-act="conc-subsanar" data-recibo="${escapeHtml(i.recibo)}" class="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold">🔧 Subsanar (3 vías)</button>`;
        } else {
          det = `<div class="text-[11px] text-slate-600">${escapeHtml(i.nota || '')}</div>`;
        }
        return `<tr class="hover:bg-slate-50">
          <td class="px-3 py-2.5">${i.estado === 'LISTO' ? `<input type="checkbox" data-act="conc-excl" data-k="${escapeHtml(i.recibo)}" ${c.excl.has(i.recibo) ? '' : 'checked'}>` : i.estado === 'MULTIPOLIZA' ? `<input type="checkbox" data-act="conc-multi" data-k="${escapeHtml(i.recibo)}" ${c.multiSel.has(i.recibo) ? 'checked' : ''}>` : (i.estado === 'NO_ENCONTRADA' ? `<input type="checkbox" data-act="conc-ne-sel" data-k="${escapeHtml(i.recibo)}" ${ui.concSel.has(i.recibo) ? 'checked' : ''}>` : '—')}</td>
          <td class="px-3 py-2.5 font-mono text-[11px] font-bold">${escapeHtml(i.recibo)}<div class="font-normal text-slate-500">${escapeHtml(i.idCliente || '')}</div></td>
          <td class="px-3 py-2.5">${escapeHtml(i.clienteNombre || '—')}</td>
          <td class="px-3 py-2.5 font-mono">${fmtFecha(i.fechaPago)}</td>
          <td class="px-3 py-2.5 text-right tabular-nums font-bold">${fmtMonto(i.montoRecibo, i.moneda)}</td>
          <td class="px-3 py-2.5"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">${escapeHtml(i.nota || (i.estado === 'LISTO' ? 'Cuadrado listo para aplicar' : i.estado))}</span></td>
          <td class="px-3 py-2.5 text-right">${det}</td>
        </tr>`;
      }).join('') : '<tr><td colspan="7" class="px-4 py-8 text-center text-slate-400">No hay registros en esta viñeta.</td></tr>'}
    </tbody></table>${pg.nav}`;
  }

  return `<div class="space-y-4">
    ${cabecera('Conciliación de Vencimientos vs Pagos', `${escapeHtml(c.archivo)} — Resolución obligatoria al 100 % para liquidación exacta de comisiones.`,
      `${btnAyuda('conciliacion')}<input type="file" multiple data-file="cajero" accept=".pdf,application/pdf" class="text-xs"><button data-act="conc-aplicar" ${ocupado('conc') || (!listosMarcados.length && !multiOk.length) ? 'disabled' : ''} class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50">${ocupado('conc') ? 'Aplicando…' : `✓ Aplicar ${listosMarcados.length + multiOk.length} pago(s)`}</button>`)}
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-2.5">${Object.keys(ESTADO_CONC).map(k => `<button data-act="conc-subtab" data-t="${k}" class="p-3 rounded-xl border text-left transition ${sub === k ? 'border-emerald-600 bg-emerald-50 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'}"><div class="text-xl font-black tabular-nums">${counts[k]}</div><div class="text-[11px] font-bold text-slate-700">${ESTADO_CONC[k][1]}</div></button>`).join('')}</div>
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">${tablaHtml}</div></div>`;
};
ACC['conc-subtab'] = el => { ui.concil.subTab = el.dataset.t; render(); };
ACC['conc-ne-sel'] = el => { if (el.checked) ui.concSel.add(el.dataset.k); else ui.concSel.delete(el.dataset.k); render(); };
ACC['conc-ne-todos'] = el => { ui.concil.items.filter(i => i.estado === 'NO_ENCONTRADA').forEach(i => { if (el.checked) ui.concSel.add(i.recibo); else ui.concSel.delete(i.recibo); }); render(); };
ACC['conc-desestimar-lote'] = () => {
  let n = 0;
  ui.concil.items.forEach(i => { if (i.estado === 'NO_ENCONTRADA' && ui.concSel.has(i.recibo)) { i.estado = 'DESESTIMADO'; i.nota = 'Desestimado manualmente (pago ajeno a cartera)'; n++; } });
  ui.concSel.clear(); render(); toast(`${n} recibo(s) desestimados.`, 'info');
};
ACC['conc-excl'] = el => { const s = ui.concil.excl, k = el.dataset.k; if (el.checked) s.delete(k); else s.add(k); render(); };
ACC['conc-ajuste'] = el => { const s = ui.concil.soloAjuste, k = el.dataset.k; if (el.checked) s.add(k); else s.delete(k); render(); };
ACC['conc-todos'] = el => { const c = ui.concil; c.items.filter(i => i.estado === 'LISTO').forEach(i => { if (el.checked) c.excl.delete(i.recibo); else c.excl.add(i.recibo); }); render(); };
CAMBIOS['conc-monto'] = el => { ui.concil.montos[el.dataset.k] = el.value; render(); };
function multiSuma(i, c) { return roundMoney(i.polizasEncontradas.reduce((a, x) => { const k = i.recibo + '|' + x.poliza.id; return a + (c.multiPolOff && c.multiPolOff.has(k) ? 0 : Number(c.montos[k] || 0)); }, 0)); }
function multiCuadra(i, c) { return i.polizasEncontradas.length > 0 && Math.abs(multiSuma(i, c) - Number(i.montoRecibo || 0)) <= 1; }
ACC['conc-multi'] = el => { const s = ui.concil.multiSel; if (el.checked) s.add(el.dataset.k); else s.delete(el.dataset.k); render(); };
ACC['conc-multi-pol'] = el => { const s = ui.concil.multiPolOff; if (el.checked) s.delete(el.dataset.k); else s.add(el.dataset.k); render(); };
ACC['conc-multi-todos'] = el => { const c = ui.concil; c.items.filter(i => i.estado === 'MULTIPOLIZA').forEach(i => { if (el.checked) c.multiSel.add(i.recibo); else c.multiSel.delete(i.recibo); }); render(); };

ACC['conc-subsanar'] = el => {
  const item = ui.concil.items.find(x => x.recibo === el.dataset.recibo); if (!item) return;
  const sugeridas = (item.polizaTokens || []).join(' ');
  abrirModal(`Subsanar Recibo ${item.recibo} (${fmtMonto(item.montoRecibo, item.moneda)})`, `
    <div class="space-y-4 text-xs">
      <div class="p-3 rounded-xl bg-amber-50 border border-amber-200">
        <div><strong>Asegurado en recibo:</strong> ${escapeHtml(item.clienteNombre || '—')} (${escapeHtml(item.idCliente || 'Sin ID')})</div>
        <div><strong>Póliza(s) reportada(s):</strong> <span class="font-mono">${escapeHtml((item.polizaTokens || []).join(', ') || 'No indicada')}</span> • <strong>Fecha pago:</strong> ${fmtFecha(item.fechaPago)}</div>
      </div>
      <form data-form="conc-asignar" class="space-y-2.5">
        <input type="hidden" name="recibo" value="${escapeHtml(item.recibo)}">
        <div><label class="block text-xs font-bold text-slate-700 mb-1">Vía 1: Vincular contra una póliza existente (digite el número)</label>
          <input name="poliza_num" list="dl-conc-polizas" required value="${escapeHtml(sugeridas.split(' ')[0] || '')}" placeholder="Número de póliza…" class="${INPUT} font-mono uppercase">
          <datalist id="dl-conc-polizas">${polVisibles().map(p => `<option value="${escapeHtml(p.numero_poliza)}">${escapeHtml(clienteDe(p).nombre || '')} — ${fmtMonto(p.prima_total, p.moneda)}</option>`).join('')}</datalist>
          <p class="text-[11px] text-slate-500 mt-1">Acepta el número completo o sus últimos dígitos (si solo una póliza coincide).</p></div>
        ${modalBtns('Vincular y pasar a Listo')}
      </form>
      <div class="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <button data-act="conc-crear-pol" data-recibo="${escapeHtml(item.recibo)}" class="px-3.5 py-2 rounded-xl bg-cyan-800 text-white font-extrabold">+ Vía 2: Crear Asegurado y Póliza Nuevos</button>
        <button data-act="conc-desestimar" data-recibo="${escapeHtml(item.recibo)}" class="px-3.5 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold">🚫 Vía 3: Desestimar (ajeno a cartera)</button>
      </div>
    </div>
  `, 'max-w-xl');
};
FORMS['conc-asignar'] = fd => {
  const txt = String(fd.get('poliza_num') || '').replace(/[\s-]/g, '').toUpperCase();
  if (!txt) throw new Error('Digite el número de póliza.');
  const visibles = polVisibles();
  let cand = visibles.filter(p => String(p.numero_poliza).toUpperCase() === txt);
  if (!cand.length) cand = visibles.filter(p => String(p.numero_poliza).toUpperCase().endsWith(txt) || String(p.numero_poliza).toUpperCase().includes(txt));
  if (!cand.length) throw new Error(`No hay ninguna póliza en la cartera visible que coincida con "${txt}".`);
  if (cand.length > 1) throw new Error(`"${txt}" coincide con ${cand.length} pólizas (${cand.slice(0, 4).map(p => p.numero_poliza).join(', ')}…). Digite el número completo.`);
  const pol = cand[0];
  const item = ui.concil.items.find(x => x.recibo === fd.get('recibo'));
  item.polizasEncontradas = [{ token: pol.numero_poliza, via: 'manual', poliza: pol }];
  item.estado = 'LISTO';
  item.nota = 'Subsanado manualmente (prevalece monto del recibo)';
  cerrarModal(); render(); toast(`Recibo ${item.recibo} vinculado a ${pol.numero_poliza}.`);
};
ACC['conc-crear-pol'] = el => {
  const item = ui.concil.items.find(x => x.recibo === el.dataset.recibo);
  cerrarModal();
  modalReciboIndividual({
    recibo: item.recibo, numeroPoliza: (item.polizaTokens || [])[0] || '',
    cedula: sanitizeCedula(item.idCliente || ''), asegurado: item.clienteNombre || '',
    monto: item.montoRecibo, moneda: item.moneda, fechaPago: item.fechaPago, periodoPagoDesde: item.fechaPago,
    tipoMovimiento: 'Renovación', origen: 'CAJERO'
  });
};
ACC['conc-desestimar'] = el => {
  const item = ui.concil.items.find(x => x.recibo === el.dataset.recibo);
  if (item) { item.estado = 'DESESTIMADO'; item.nota = 'Desestimado manualmente (pago ajeno a cartera)'; }
  cerrarModal(); render(); toast('Recibo desestimado.', 'info');
};
ACC['conc-aplicar'] = () => conTarea('conc', async () => {
  const c = ui.concil; let n = 0, fallos = 0;
  for (const i of c.items) {
    const trabajos = [];
    if (i.estado === 'LISTO' && !c.excl.has(i.recibo)) trabajos.push([i.polizasEncontradas[0].poliza, i.montoRecibo, i.recibo]);
    if (i.estado === 'MULTIPOLIZA' && c.multiSel && c.multiSel.has(i.recibo)) i.polizasEncontradas.forEach((x, idx) => { const k = i.recibo + '|' + x.poliza.id; if (c.multiPolOff && c.multiPolOff.has(k)) return; const m = roundMoney(c.montos[k]); if (m > 0) trabajos.push([x.poliza, m, `${i.recibo}-${idx + 1}`]); });
    for (const [pol, monto, ref] of trabajos) {
      try {
        const polActual = S.polizas.find(p => p.id === pol.id) || pol;
        const life = calcularCicloVida(polActual, i.fechaPago);
        const soloAjuste = c.soloAjuste.has(i.recibo);
        await registrarPago(polActual, {
          monto, fecha: i.fechaPago, referencia: ref, origen: 'CAJERO',
          reactivarCancelada: life.code === 'CANCELADA',
          soloAjuste,
          nuevaPrima: monto
        });
        n++; i.estado = 'DUPLICADO'; i.nota = 'Aplicado correctamente (Lista Maestra)';
      } catch (e) { fallos++; i.estado = 'INCOMPLETO'; i.nota = errMsg(e); }
    }
  }
  toast(`${n} cobro(s) aplicados y reflejados en Pagos y Comisiones${fallos ? `, ${fallos} con error` : ''}.`, fallos ? 'warning' : 'success');
});

