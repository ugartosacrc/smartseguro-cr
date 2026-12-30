// =========================================================================
// VISTA: DASHBOARD EJECUTIVO / AVANCE DE COBRANZA
// =========================================================================
function pie(pct, color) {
  const v = Math.max(0, Math.min(100, Number(pct) || 0)), r = 21, c = 2 * Math.PI * r;
  return `<div class="relative w-14 h-14 shrink-0 flex items-center justify-center"><svg viewBox="0 0 54 54" class="w-14 h-14 -rotate-90"><circle cx="27" cy="27" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="9"/><circle cx="27" cy="27" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-dasharray="${(v / 100 * c).toFixed(2)} ${c.toFixed(2)}"/></svg><span class="absolute text-[10px] font-black text-slate-900 tabular-nums">${v.toFixed(0)}%</span></div>`;
}
const mesAnio = () => { const [y, m] = getTodayISO().split('-'); return { mes: F('mes', m), anio: F('anio', y), y, m }; };

// v5.0.0-a16 — ETAPA 3: el tablero se lee de v_tablero_recibos (recibos); la app no calcula estados.
// Cobranza del mes, estado de cobro, verificación y comisión pagada por el INS. CRC y USD siempre por separado.
VISTAS.dashboard = () => {
  const { mes, anio, y } = mesAnio(), pref = `${anio}-${mes}`;
  dispararVerif();
  const V = ui.verif, listo = V.cargado && V.sociedad === S.sociedadId, T = listo ? tableroMes(pref) : null;
  const cumple = cliVisibles().filter(c => c.fecha_nacimiento && isPersonaFisica(c.cedula, c.nombre) && c.fecha_nacimiento.slice(5, 7) === mes);

  // Emisiones cobradas (se conserva: viene de los pagos registrados en el mes)
  const pagos = pagVisibles().filter(p => String(p.fecha_pago).startsWith(pref) && p.tipo_movimiento === 'Emisión');
  let emCRC = 0, emUSD = 0; pagos.forEach(p => { if (p.moneda === 'USD') emUSD = roundMoney(emUSD + Number(p.monto || 0)); else emCRC = roundMoney(emCRC + Number(p.monto || 0)); });

  const encabezado = cabecera(esAsist() ? 'Avance de Cobranza — Cartera de ' + ownerNombre(S.perfil.agente_id) : 'Dashboard Ejecutivo de Cobranza y Comisiones', `Período: <strong>${mes}/${anio}</strong> • Recibos que empiezan en el mes • Monedas CRC y USD gestionadas estrictamente por separado.`,
    `${selAgente()}<select data-in="mes" class="${SEL}">${MESES.map(([v, n]) => `<option value="${v}" ${mes === v ? 'selected' : ''}>${n}</option>`).join('')}</select><select data-in="anio" class="${SEL}">${[+y - 1, +y, +y + 1].map(a => `<option ${String(anio) === String(a) ? 'selected' : ''}>${a}</option>`).join('')}</select><button data-act="mes-actual" class="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold">Mes actual</button>`);

  const cumpleBloque = `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
    <h2 class="text-xs font-extrabold uppercase text-slate-700 mb-2.5">🎂 Cumpleaños del mes (${mes}/${anio}) — personas físicas (${cumple.length})</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      ${cumple.length ? cumple.map(c => `<div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
        <div class="font-bold text-slate-900"><button data-act="cli-ficha" data-id="${c.id}" class="hover:text-emerald-800 hover:underline text-left">${mayusHtml(c.nombre_contacto || c.nombre)}</button></div>
        ${c.nombre_contacto ? `<div class="text-[11px] text-slate-600">Asegurado: ${mayusHtml(c.nombre)}</div>` : ''}
        <div class="font-mono text-[11px] text-slate-600">Nac: ${fmtFecha(c.fecha_nacimiento)} • Tel: ${escapeHtml(c.telefono || '—')}</div>
      </div>`).join('') : '<div class="text-xs text-slate-400">No hay personas físicas con cumpleaños en este mes.</div>'}
    </div></div>`;
  const emisBloque = `<div class="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
    <div class="flex items-center justify-between mb-2"><span class="text-xs font-extrabold uppercase text-indigo-900">🆕 Emisiones Cobradas (${mes}/${anio})</span><span class="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 text-xs font-black">${pagos.length} recibos</span></div>
    <div class="grid grid-cols-2 gap-3 text-xs"><div class="p-2.5 rounded-xl bg-indigo-50/70">Primas CRC: <strong>${fmtMonto(emCRC, 'CRC')}</strong></div><div class="p-2.5 rounded-xl bg-indigo-50/70">Primas USD: <strong>${fmtMonto(emUSD, 'USD')}</strong></div></div></div>`;

  if (!listo || V.error) {
    return `<div class="space-y-4">${encabezado}${avisoFiltroAgente()}
      <div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm ${V.error ? 'text-rose-800' : 'text-slate-500'}">${V.error ? `No se pudo leer el tablero: ${escapeHtml(V.error)}<div class="mt-3"><button data-act="verif-recargar" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">Reintentar lectura</button></div>` : 'Leyendo el tablero de recibos desde la base…'}</div>
      ${emisBloque}${cumpleBloque}</div>`;
  }

  // 1. Cobranza del mes
  const bloqueCob = m => {
    const t = T[m], cobrado = roundMoney(t.m_pagado_cajero + t.m_pagado_manual + t.m_pagado_inferido), pend = roundMoney(t.m_en_gracia + t.m_en_mora + t.m_deduccion_pendiente);
    const col = m === 'CRC' ? ['emerald', '#059669'] : ['teal', '#0d9488'];
    return `<div class="p-3 rounded-xl bg-${col[0]}-50/80 border border-${col[0]}-200 flex items-center justify-between gap-2">
      <div class="min-w-0"><div class="text-[10px] font-extrabold uppercase text-${col[0]}-800">${m === 'CRC' ? 'Colones (CRC)' : 'Dólares (USD)'} • ${t.recibos} recibos</div>
        <div class="text-[11px] text-slate-600">Total del mes: <strong class="tabular-nums text-slate-900">${fmtMonto(t.monto_total, m)}</strong></div>
        <div class="text-base font-black text-${col[0]}-950 tabular-nums">Cobrado ${fmtMonto(cobrado, m)}</div>
        <div class="text-[10px] text-slate-600 tabular-nums">Cajero ${fmtMonto(t.m_pagado_cajero, m)} • Manual ${fmtMonto(t.m_pagado_manual, m)} • Inferido ${fmtMonto(t.m_pagado_inferido, m)}</div>
        <div class="text-[11px] text-slate-600 tabular-nums">Pendiente: ${fmtMonto(pend, m)}</div></div>
      ${pie(t.monto_total > 0 ? cobrado / t.monto_total * 100 : 0, col[1])}</div>`;
  };
  // 2. Estado de cobro
  const filaEst = (txt, nK, mK, cls = '') => `<tr class="border-b border-slate-100 ${cls}"><td class="py-1.5 pr-2 font-bold">${txt}</td>
    <td class="py-1.5 text-right tabular-nums">${T.CRC[nK]} • ${fmtMonto(T.CRC[mK], 'CRC')}</td><td class="py-1.5 pl-3 text-right tabular-nums">${T.USD[nK]} • ${fmtMonto(T.USD[mK], 'USD')}</td></tr>`;
  // 3. Verificación
  const comp = T.CRC.n_verif_completa + T.USD.n_verif_completa, inc = T.CRC.n_verif_incompleta + T.USD.n_verif_incompleta, pctV = comp + inc ? comp / (comp + inc) * 100 : 0;
  // 4. Comisión pagada por el INS (oculta para ASISTENTE)
  const liq = liqDelMes(pref);
  const bloqueCom = !esAsist() ? `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2">
      <div class="text-xs font-extrabold uppercase text-slate-500">Comisión pagada por el INS</div>
      <div class="grid grid-cols-2 gap-2 text-xs">${['CRC', 'USD'].map(m => `<div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200"><div class="text-[10px] font-bold text-slate-500">${m}</div><div class="font-black tabular-nums text-emerald-800">${fmtMonto(T[m].comision_pagada_ins, m)}</div><div class="text-[10px] text-slate-500">${T[m].n_comision_pagada} recibo(s)</div></div>`).join('')}</div>
      <div class="text-[11px] font-bold text-slate-700 pt-1">Liquidado por quincena (bruto − rebajos = final)</div>
      ${liq.length ? `<table class="w-full text-[11px]">${liq.map(x => `<tr class="border-b border-slate-100"><td class="py-1">${comQuincenaTxt(x)} ${x.estado === 'CERRADA' ? '🔒' : ''} <span class="text-slate-500">${x.moneda}</span></td><td class="py-1 text-right tabular-nums text-slate-600">${fmtMonto(x.bruto, x.moneda)} − ${fmtMonto(x.rebajos, x.moneda)}</td><td class="py-1 pl-2 text-right tabular-nums font-black">${fmtMonto(x.final, x.moneda)}</td></tr>`).join('')}</table>` : '<div class="text-[11px] text-slate-400">Sin quincenas liquidadas en este mes.</div>'}
      <div class="text-[10px] text-slate-500 pt-1 border-t border-slate-100">Comisión por mes del recibo; la liquidación va por quincena de pago del INS.</div></div>` : '';

  return `<div class="space-y-4">${encabezado}${avisoFiltroAgente()}${avisoMoraInflada()}
  <div class="grid grid-cols-1 ${esAsist() ? 'md:grid-cols-3' : 'md:grid-cols-2 xl:grid-cols-4'} gap-4">
    <div class="bg-white rounded-2xl border border-emerald-300 p-4 shadow-sm space-y-2.5"><div class="text-xs font-extrabold uppercase text-emerald-900">Cobranza del mes (${mes}/${anio})</div>${bloqueCob('CRC')}${bloqueCob('USD')}<div class="text-[10px] text-slate-500">No incluye recibos anulados ni históricos.</div></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm"><div class="text-xs font-extrabold uppercase text-slate-500 mb-2">Estado de cobro</div>
      <table class="w-full text-[11px]"><thead class="text-[10px] uppercase text-slate-400"><tr><th></th><th class="text-right">CRC</th><th class="text-right pl-3">USD</th></tr></thead><tbody>
        ${filaEst('Por vencer', 'n_por_vencer', 'm_por_vencer')}${filaEst('En período de gracia', 'n_en_gracia', 'm_en_gracia')}${filaEst('En mora', 'n_en_mora', 'm_en_mora', 'text-rose-700')}${filaEst('Deducción sin confirmar', 'n_deduccion_pendiente', 'm_deduccion_pendiente')}${filaEst('Cubierto por crédito', 'n_cubierto_credito', 'm_cubierto_credito', 'text-orange-800')}</tbody></table></div>
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2"><div class="text-xs font-extrabold uppercase text-slate-500">Verificación de recibos</div>
      <div class="flex items-center justify-between gap-2"><div class="space-y-0.5 text-xs"><div><span class="inline-block w-2.5 h-2.5 rounded-full bg-emerald-600"></span> Completas: <strong class="tabular-nums">${comp}</strong></div><div><span class="inline-block w-2.5 h-2.5 rounded-full bg-amber-500"></span> Incompletas: <strong class="tabular-nums">${inc}</strong></div>${T.CRC.n_historico + T.USD.n_historico ? `<div class="text-[10px] text-slate-500">${T.CRC.n_historico + T.USD.n_historico} histórico(s) aparte</div>` : ''}</div>${pie(pctV, '#059669')}</div>
      <button data-act="verif-incompletas" ${inc ? '' : 'disabled'} class="w-full px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-extrabold disabled:opacity-40">Ver los ${inc} incompletos del mes</button></div>
    ${bloqueCom}
  </div>
  ${emisBloque}${cumpleBloque}</div>`;
};
ACC['verif-recargar'] = () => { invalidarVerificacion(); ui.verif.error = ''; render(); };
ACC['mes-actual'] = () => { delete ui.f.mes; delete ui.f.anio; render(); };

