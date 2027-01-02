// =========================================================================
// VISTA: PRÓXIMOS VENCIMIENTOS
// =========================================================================
VISTAS.vencimientos = () => {
  const q = normalizeTextKey(F('venc')), est = F('estatus', 'TODOS');
  const modoFecha = F('vencModoFecha', 'TODOS');
  const mesFiltro = F('vencMes', getTodayISO().slice(0, 7));
  const fDesde = F('vencDesde', ''), fHasta = F('vencHasta', '');
  const ultimoRep = loadPrefs().ultimoReporteVencimientos || null;

  let lista = polVisibles().map(p => ({ p, life: calcularCicloVida(p) })).filter(({ p, life }) => {
    if (life.estado !== 'Vigente') return false;
    const dentro30 = life.enVentana30Preventiva || life.code === 'GRACIA' || life.code === 'VENCIDA';
    if (est === 'TODOS') {
      if (modoFecha === 'TODOS' && !dentro30) return false;
    } else if (life.estatus !== est) return false;
    if (modoFecha === 'MES' && mesFiltro && !String(cobroDe(p).venc || '').startsWith(mesFiltro)) return false;
    if (modoFecha === 'LAPSO') {
      if (fDesde && String(cobroDe(p).venc || '') < fDesde) return false;
      if (fHasta && String(cobroDe(p).venc || '') > fHasta) return false;
    }
    const c = clienteDe(p);
    return !q || normalizeTextKey(p.numero_poliza + ' ' + c.nombre + ' ' + (c.nombre_contacto || '') + ' ' + c.cedula).includes(q);
  });

  lista = aplicarOrden('venc', lista, {
    poliza: x => x.p.numero_poliza,
    cliente: x => clienteDe(x.p).nombre || '',
    venc: x => cobroDe(x.p).venc || '',
    estatus: x => x.life.estatus,
    monto: x => { const c = cobroDe(x.p); return c.cubierto ? 0 : c.monto; }
  });
  if (!ui.sort.venc) lista.sort((a, b) => String(cobroDe(a.p).venc).localeCompare(String(cobroDe(b.p).venc)));

  const pg = paginar('venc', lista), tcv = tcVigente().venta;
  return `<div class="space-y-4">
    ${cabecera('Próximos Vencimientos y Gestión de Cobro (Regla 30 Días)',
      ultimoRep
        ? `Incluye pólizas dentro de los próximos 30 días aunque no vengan en el reporte (${escapeHtml(ultimoRep.archivo)} • ${fmtFecha(ultimoRep.fecha)}).`
        : 'Incluye pólizas dentro de los próximos 30 días para no perder ningún cobro si no vienen en el reporte.',
      `${btnAyuda('vencimientos')}${selAgente()}${buscador('venc', 'Buscar póliza, cédula o asegurado...')}
      <select data-in="estatus" class="${SEL}">${[['TODOS', 'Ventana 30 días (Por defecto)'], ['Pagada', 'Pagada (>30 días)'], ['Al Cobro Preventivo', 'Al Cobro Preventivo (≤30d)'], ['En Período de Gracia', 'En Período de Gracia'], ['Vencida Rehabilitable', 'Vencida Rehabilitable (≤30d)']].map(([v, l]) => `<option value="${v}" ${est === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select data-in="vencModoFecha" class="${SEL}"><option value="TODOS" ${modoFecha === 'TODOS' ? 'selected' : ''}>Ventana 30 días</option><option value="MES" ${modoFecha === 'MES' ? 'selected' : ''}>Mes específico</option><option value="LAPSO" ${modoFecha === 'LAPSO' ? 'selected' : ''}>Lapso de fechas</option></select>
      ${modoFecha === 'MES' ? `<input type="month" data-in="vencMes" value="${escapeHtml(mesFiltro)}" class="${SEL}">` : ''}
      ${modoFecha === 'LAPSO' ? `<input type="date" data-in="vencDesde" value="${escapeHtml(fDesde)}" class="${SEL}"><input type="date" data-in="vencHasta" value="${escapeHtml(fHasta)}" class="${SEL}">` : ''}`)}

    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">
      <table class="w-full text-left text-xs">
        ${thSort('venc', [{ k: 'poliza', l: 'Aseguradora / Póliza' }, { k: 'cliente', l: 'Asegurado / Cédula' }, { k: 'venc', l: 'Vencimiento / Último Día Pago' }, { k: 'estatus', l: 'Estatus / Revisión Reporte' }, { k: 'monto', l: 'Monto', right: true }, '>Recibo / verificación', '>Acciones'])}
        <tbody class="divide-y divide-slate-100">
          ${pg.filas.length ? pg.filas.map(({ p, life }) => {
            const c = clienteDe(p), av = asegVisual(p.aseguradora_id), co = cobroDe(p);
            const fueraDeReporte = ultimoRep && !p.en_reporte_vencimientos && (life.enVentana30Preventiva || life.code === 'GRACIA' || life.code === 'VENCIDA');
            return `<tr style="${av.rowStyle}" class="hover:brightness-95 transition">
              <td class="px-4 py-3">${asegLogoBadge(p.aseguradora_id)} <button data-act="pol-ficha" data-id="${p.id}" class="font-mono font-bold text-slate-900 hover:underline ml-1">${escapeHtml(p.numero_poliza)}</button><div class="text-[11px] text-slate-500 mt-0.5">${p.forma_pago}${esAdmin() ? ' • ' + escapeHtml(ownerNombre(p.owner_id)) : ''}</div></td>
              <td class="px-4 py-3"><button data-act="cli-ficha" data-id="${c.id || ''}" class="font-bold text-slate-900 hover:text-emerald-800 hover:underline text-left">${escapeHtml(c.nombre || '—')}</button><div class="font-mono text-[11px] text-slate-500">${escapeHtml(c.cedula || '')}${c.nombre_contacto ? ' • Contacto: ' + mayusHtml(c.nombre_contacto) : ''}</div></td>
              <td class="px-4 py-3 font-mono"><div>Vence: <strong>${fmtFecha(co.venc)}</strong></div><div class="text-[11px] text-slate-500">Último día pago: ${fmtFecha(co.limite)}</div></td>
              <td class="px-4 py-3"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${BADGE[life.code]}">${life.estatus}</span>${fueraDeReporte ? `<div class="mt-1"><span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-100 text-rose-900 border border-rose-300">⚠️ No está en la lista de vencimientos — Revisar</span></div>` : ''}</td>
              <td class="px-4 py-3 text-right tabular-nums">${htmlCobro(p, co)}${p.moneda === 'USD' ? `<span class="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-cyan-50 border border-cyan-200 text-[10px] font-bold text-cyan-900">${fmtMonto((co.cubierto ? 0 : co.monto) * tcv, 'CRC')}</span>` : ''}</td>
              <td class="px-4 py-3 text-right text-[11px]">${celdaReciboCobro(p, co)}</td>
              <td class="px-4 py-3 text-right whitespace-nowrap"><button data-act="cobro" data-id="${p.id}" class="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold">💳 Registrar pago</button></td>
            </tr>`;
          }).join('') : '<tr><td colspan="7" class="px-4 py-8 text-center text-slate-400">No hay pólizas en este filtro.</td></tr>'}
        </tbody>
      </table>${pg.nav}
    </div>
  </div>`;
};

// ---------- a33: póliza cancelada → pagar una deuda (sigue cancelada) o reactivar, como opciones separadas ----------
const deudasDe = p => (ui.verif.porPol.get(p.id) || []).filter(v => (v.clase || 'ORDINARIO') === 'ORDINARIO' && v.moneda === p.moneda && !['PAGADO', 'ANULADO'].includes(v.estado_cobro) && !v.pago_id && !recCubierto(v))
  .sort((a, b) => String(a.vigencia_desde).localeCompare(String(b.vigencia_desde)));
function modalCobroCancelada(p) {
  const deudas = deudasDe(p), d0 = deudas[0];
  const extras = (ui.verif.porPol.get(p.id) || []).filter(v => v.clase === 'EXTRAORDINARIO' && !['PAGADO', 'ANULADO'].includes(v.estado_cobro));
  abrirModal(`Registrar pago — ${p.numero_poliza} (Cartera: ${ownerNombre(p.owner_id)})`, `<form data-form="cobro" class="space-y-4 text-xs"><input type="hidden" name="id" value="${p.id}">
    <div class="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-extrabold">⚠️ Esta póliza está CANCELADA${p.cancelacion_fecha ? ' desde el ' + fmtFecha(p.cancelacion_fecha) : ''}.</div>
    ${d0 ? `<div class="p-3 rounded-xl border border-slate-300 space-y-2"><label class="flex items-center gap-2 font-bold"><input type="radio" name="modo" value="DEUDA" checked data-act-change="cobro-modo"> Pago del asegurado (prima) de una deuda — la póliza sigue cancelada</label>
      <select name="recibo_id" data-act-change="cobro-deuda" class="${INPUT}">${deudas.map(v => `<option value="${v.id}">Cuota ${escapeHtml(v.numero_cuota ?? '')} • ${fmtFecha(v.vigencia_desde)} → ${fmtFecha(v.vigencia_hasta)} • ${fmtMonto(recNeto(v) ?? 0, v.moneda)}${v.historico ? ' • vigencia anterior' : ''}</option>`).join('')}</select></div>`
    : '<div class="text-slate-500">No hay recibos ordinarios pendientes como deuda.</div>'}
    ${extras.length ? `<div class="text-slate-600">Hay ${extras.length} recibo(s) extraordinario(s) pendiente(s): regístrelos con «Marcar pago» en la ficha.</div>` : ''}
    <div class="p-3 rounded-xl border border-amber-300 bg-amber-50 space-y-2"><label class="flex items-center gap-2 font-bold"><input type="radio" name="modo" value="REACTIVAR" data-act-change="cobro-modo"> Reactivar la póliza y registrar el pago</label>
      <div>Vuelven los recibos que anuló la cancelación: ${cuantos(recibosQueVuelven(p))}.</div>
      <label class="flex items-center gap-2"><input type="checkbox" name="reactivar_cancelada"> Confirmo que la aseguradora autorizó rehabilitar / reactivar esta póliza.</label></div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      ${campo('monto', `Monto pagado (${p.moneda})`, { tipo: 'number', req: true, val: d0 ? recNeto(d0) : p.prima_total, extra: 'step="0.01"' })}
      ${campo('fecha', 'Fecha efectiva de pago', { tipo: 'date', req: true, val: getTodayISO() })}
      ${campo('ref', 'Canal / Referencia', { req: true, val: 'PAGO-EXTERNO-' + String(Date.now()).slice(-5) })}
    </div>
    ${modalBtns('Confirmar cobro')}</form>`);
}
function montoCobroCancelada(form) {
  const el = form.elements, p = S.polizas.find(x => x.id === el.id.value); if (!p) return;
  const modo = (form.querySelector('[name="modo"]:checked') || {}).value;
  const r = modo === 'DEUDA' && deudasDe(p).find(v => v.id === el.recibo_id.value);
  el.monto.value = r ? recNeto(r) : p.prima_total;
}
CAMBIOS['cobro-modo'] = el => montoCobroCancelada(el.form);
CAMBIOS['cobro-deuda'] = el => montoCobroCancelada(el.form);
// El pago ya quedó guardado: si falla la relectura se dice, para que no se registre dos veces.
async function releerTrasPago(polizaId) {
  try { await refrescarTrasEstado(polizaId); if (!ui.verif.error) return true; } catch (_) {}
  toast('El pago se guardó, pero no se pudo actualizar la pantalla: recargue la página antes de registrar otro.', 'error'); return false;
}
async function cobrarCancelada(p, fd, monto) {
  const modo = fd.get('modo'), fecha = fd.get('fecha'), comun = { monto, fecha, referencia: String(fd.get('ref')).trim(), origen: 'EXTERNO' };
  if (modo === 'DEUDA') {
    exigirCobroListo();
    const r = deudasDe(p).find(v => v.id === fd.get('recibo_id'));
    if (!r) throw new Error('Ese recibo ya no está pendiente. Cierre la ventana y vuelva a abrirla.');
    const destino = reciboQueRecibe(ui.verif.porPol.get(p.id) || [], r.vigencia_desde);
    if (!destino || destino.id !== r.id) throw new Error('El pago se ligaría a otro recibo porque los períodos se traslapan. Use «Marcar pago» en la ficha.');
    const ap = await registrarPago(p, { ...comun, deudaRecibo: r });
    cerrarModal(); if (!await releerTrasPago(p.id)) return;
    const v = ui.verif.idx.get(r.id);
    if (!v || v.pago_id !== ap.pagoId) { toast('El pago se guardó, pero no quedó ligado al recibo elegido. Revise la ficha antes de registrar otro.', 'error'); return; }
    toast(`Pago registrado en el recibo del ${fmtFecha(r.vigencia_desde)}. La póliza sigue cancelada.`);
    return;
  }
  if (modo !== 'REACTIVAR') throw new Error('Elija qué desea registrar.');
  if (fd.get('reactivar_cancelada') !== 'on') throw new Error('Confirme que la aseguradora autorizó la reactivación.');
  const ap = await registrarPago(p, { ...comun, reactivarCancelada: true });
  cerrarModal(); if (!await releerTrasPago(p.id)) return;
  toast(`Póliza reactivada y pago registrado (${ap.tipoMovimiento}). Nuevo vencimiento: ${fmtFecha(ap.poliza.fecha_vencimiento)}.`);
}

ACC.cobro = async el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  if (polCanceladaBD(p)) { await refrescarVerif(); exigirCobroListo(); modalCobroCancelada(p); return; }
  const life = calcularCicloVida(p);
  const esCancelada = life.code === 'CANCELADA';
  const co = cobroDe(p), des = desgloseCredito(co, p.moneda);
  const avisoCred = !cobroListo() ? 'No se ha podido leer el crédito de los recibos: confirme el monto antes de guardar.'
    : [co.ajustado ? `La cuota anterior ya está pagada o cubierta: este pago se aplica a la del ${fmtFecha(co.venc)}.` : '', co.cubierto ? (co.pagado ? 'La cuota de este vencimiento ya está pagada: registrar otro pago podría duplicarlo.' : 'La cuota está cubierta por crédito: no hay nada que cobrar.') : des, co.otro ? `Hay crédito en el recibo del ${fmtFecha(co.otro.vigencia_desde)}.` : ''].filter(Boolean).join(' • ');
  abrirModal(`Registrar pago — ${p.numero_poliza} (Cartera: ${ownerNombre(p.owner_id)})`, `<form data-form="cobro" class="space-y-4"><input type="hidden" name="id" value="${p.id}">
    ${esCancelada ? `<div class="p-3 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-2"><div class="font-extrabold">⚠️ Atención: Esta póliza figura como CANCELADA.</div><label class="flex items-center gap-2 font-bold"><input type="checkbox" name="reactivar_cancelada" required> Confirmo que la aseguradora autorizó rehabilitar / reactivar esta póliza.</label></div>` : ''}
    ${avisoCred ? `<div class="p-2.5 rounded-xl bg-orange-50 border border-orange-300 text-xs font-bold text-orange-950">${escapeHtml(avisoCred)}</div>` : ''}
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      ${campo('monto', `Monto pagado (${p.moneda})`, { tipo: 'number', req: true, val: co.cubierto ? '' : co.monto, extra: 'step="0.01"' })}
      ${campo('fecha', 'Fecha efectiva de pago', { tipo: 'date', req: true, val: getTodayISO() })}
      ${campo('ref', 'Canal / Referencia', { req: true, val: 'PAGO-EXTERNO-' + String(Date.now()).slice(-5) })}
    </div>
    <label class="flex items-center gap-2 text-xs font-bold text-slate-700"><input type="checkbox" name="solo_ajuste"> Es un endoso / ajuste de prima (registrar pago sin avanzar vencimiento)</label>
    ${modalBtns('Confirmar cobro')}</form>`);
};
FORMS.cobro = fd => conTarea('cobro', async () => {
  const p = S.polizas.find(x => x.id === fd.get('id')); const monto = roundMoney(fd.get('monto')); if (!(monto > 0)) throw new Error('Monto inválido.');
  if (polCanceladaBD(p)) return cobrarCancelada(p, fd, monto);
  // Con la cuota anterior pagada o cubierta, el pago se aplica a la siguiente (así la base lo liga al recibo correcto).
  const co = cobroDe(p), pv = co.ajustado && fd.get('solo_ajuste') !== 'on' ? { ...p, fecha_vencimiento: co.venc, fecha_limite_pago: co.limite } : p;
  const ap = await registrarPago(pv, {
    monto, fecha: fd.get('fecha'), referencia: String(fd.get('ref')).trim(), origen: 'EXTERNO',
    reactivarCancelada: fd.get('reactivar_cancelada') === 'on',
    soloAjuste: fd.get('solo_ajuste') === 'on'
  });
  cerrarModal();
  toast(`Pago registrado (${ap.tipoMovimiento}) en cartera de ${ownerNombre(p.owner_id)}. Nuevo vencimiento: ${fmtFecha(ap.poliza.fecha_vencimiento)}.`);
});

