// =========================================================================
// VISTA: DASHBOARD EJECUTIVO / AVANCE DE COBRANZA
// =========================================================================
function pie(pct, color) {
  const v = Math.max(0, Math.min(100, Number(pct) || 0)), r = 21, c = 2 * Math.PI * r;
  return `<div class="relative w-14 h-14 shrink-0 flex items-center justify-center"><svg viewBox="0 0 54 54" class="w-14 h-14 -rotate-90"><circle cx="27" cy="27" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="9"/><circle cx="27" cy="27" r="${r}" fill="none" stroke="${color}" stroke-width="9" stroke-dasharray="${(v / 100 * c).toFixed(2)} ${c.toFixed(2)}"/></svg><span class="absolute text-[10px] font-black text-slate-900 tabular-nums">${v.toFixed(0)}%</span></div>`;
}
const mesAnio = () => { const [y, m] = getTodayISO().split('-'); return { mes: F('mes', m), anio: F('anio', y), y, m }; };

VISTAS.dashboard = () => {
  const { mes, anio, y } = mesAnio(), pref = `${anio}-${mes}`, tcv = tcVigente().venta;
  const pagos = pagVisibles().filter(p => String(p.fecha_pago).startsWith(pref));
  let cCRC = 0, cUSD = 0, kCRC = 0, kUSD = 0;
  let emCRC = 0, emUSD = 0, emComCRC = 0, emComUSD = 0, emCnt = 0;
  let renCRC = 0, renUSD = 0, renComCRC = 0, renComUSD = 0, renCnt = 0;
  const pagadas = new Set();

  pagos.forEach(p => {
    pagadas.add(p.poliza_id);
    const mto = Number(p.monto || 0), com = Number(p.comision_final || 0);
    const esEm = p.tipo_movimiento === 'Emisión';
    if (p.moneda === 'USD') {
      cUSD = roundMoney(cUSD + mto); kUSD = roundMoney(kUSD + com);
      if (esEm) { emUSD = roundMoney(emUSD + mto); emComUSD = roundMoney(emComUSD + com); emCnt++; }
      else { renUSD = roundMoney(renUSD + mto); renComUSD = roundMoney(renComUSD + com); renCnt++; }
    } else {
      cCRC = roundMoney(cCRC + mto); kCRC = roundMoney(kCRC + com);
      if (esEm) { emCRC = roundMoney(emCRC + mto); emComCRC = roundMoney(emComCRC + com); emCnt++; }
      else { renCRC = roundMoney(renCRC + mto); renComCRC = roundMoney(renComCRC + com); renCnt++; }
    }
  });

  const pend = polVisibles().filter(p => calcularCicloVida(p).estado === 'Vigente' && String(p.fecha_vencimiento || '').startsWith(pref));
  let pCRC = 0, pUSD = 0; pend.forEach(p => { if (p.moneda === 'USD') pUSD = roundMoney(pUSD + Number(p.prima_total)); else pCRC = roundMoney(pCRC + Number(p.prima_total)); });
  const tCRC = roundMoney(cCRC + pCRC), tUSD = roundMoney(cUSD + pUSD), nPag = pagadas.size, nPen = pend.length;
  const cumple = cliVisibles().filter(c => c.fecha_nacimiento && isPersonaFisica(c.cedula, c.nombre) && c.fecha_nacimiento.slice(5, 7) === mes);

  return `<div class="space-y-4">
  ${cabecera(esAsist() ? 'Avance de Cobranza — Cartera de ' + ownerNombre(S.perfil.agente_id) : 'Dashboard Ejecutivo de Cobranza y Comisiones', `Período: <strong>${mes}/${anio}</strong> • Monedas CRC y USD gestionadas estrictamente por separado.`,
    `${selAgente()}<select data-in="mes" class="${SEL}">${MESES.map(([v, n]) => `<option value="${v}" ${mes === v ? 'selected' : ''}>${n}</option>`).join('')}</select><select data-in="anio" class="${SEL}">${[+y - 1, +y, +y + 1].map(a => `<option ${String(anio) === String(a) ? 'selected' : ''}>${a}</option>`).join('')}</select><button data-act="mes-actual" class="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold">Mes actual</button>`)}

  <div class="grid grid-cols-1 ${esAsist() ? 'md:grid-cols-2' : 'md:grid-cols-3'} gap-4">
    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between"><span class="text-xs font-extrabold uppercase text-slate-500">Pólizas en Vencimiento</span><span class="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-100 text-emerald-900 tabular-nums">${nPag + nPen} pólizas</span></div>
        <div class="mt-3 space-y-2">
          <div><div class="text-[11px] text-slate-500">Cobranza esperada Colones (CRC):</div><div class="text-xl font-black text-slate-900 tabular-nums">${fmtMonto(tCRC, 'CRC')}</div></div>
          <div><div class="text-[11px] text-slate-500">Cobranza esperada Dólares (USD):</div><div class="text-lg font-black text-teal-800 tabular-nums">${fmtMonto(tUSD, 'USD')}</div><span class="inline-block mt-1 px-2 py-0.5 rounded-full bg-cyan-50 border border-cyan-200 text-xs font-extrabold text-cyan-950 tabular-nums">${fmtMonto(tUSD * tcv, 'CRC')}</span></div>
        </div>
      </div>
      <div class="mt-3 pt-2 border-t border-slate-100 flex justify-between text-xs text-slate-600"><span>Pagadas: <strong class="text-emerald-700">${nPag}</strong></span><span>Pendientes: <strong class="text-amber-700">${nPen}</strong></span></div>
    </div>

    <div class="bg-white rounded-2xl border border-emerald-300 p-4 shadow-sm space-y-2.5">
      <div class="text-xs font-extrabold uppercase text-emerald-900">Avance de Cobranza (${mes}/${anio})</div>
      <div class="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 flex items-center justify-between gap-2">
        <div><div class="text-[10px] font-extrabold uppercase text-emerald-800">Colones (CRC)</div><div class="text-base font-black text-emerald-950 tabular-nums">${fmtMonto(cCRC, 'CRC')}</div><div class="text-[11px] text-slate-600 tabular-nums">Pendiente: ${fmtMonto(pCRC, 'CRC')}</div></div>
        ${pie(tCRC > 0 ? cCRC / tCRC * 100 : 0, '#059669')}
      </div>
      <div class="p-3 rounded-xl bg-teal-50/80 border border-teal-200 space-y-1">
        <div class="flex items-center justify-between gap-2">
          <div><div class="text-[10px] font-extrabold uppercase text-teal-800">Dólares (USD)</div><div class="text-base font-black text-teal-950 tabular-nums">${fmtMonto(cUSD, 'USD')}</div><div class="text-[11px] text-slate-600 tabular-nums">Pendiente: ${fmtMonto(pUSD, 'USD')}</div></div>
          ${pie(tUSD > 0 ? cUSD / tUSD * 100 : 0, '#0d9488')}
        </div>
        <span class="inline-block px-2 py-0.5 rounded-full bg-white border border-teal-200 text-xs font-black text-teal-950 tabular-nums">${fmtMonto(cUSD * tcv, 'CRC')}</span>
      </div>
    </div>

    ${!esAsist() ? `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
      <div>
        <div class="flex items-center justify-between"><span class="text-xs font-extrabold uppercase text-slate-500">Comisión Neta Intermediario</span><span class="px-2.5 py-0.5 rounded-full text-xs font-black bg-teal-100 text-teal-900 tabular-nums">${nPag} pagadas</span></div>
        <div class="mt-3 space-y-2">
          <div><div class="text-[11px] text-slate-500">Comisión neta (CRC):</div><div class="text-xl font-black text-emerald-700 tabular-nums">${fmtMonto(kCRC, 'CRC')}</div>
            <div class="text-[11px] text-slate-600 tabular-nums">Renovaciones ${fmtMonto(renComCRC, 'CRC')} • Emisiones ${fmtMonto(emComCRC, 'CRC')}</div></div>
          <div><div class="text-[11px] text-slate-500">Comisión neta (USD):</div><div class="text-lg font-black text-teal-700 tabular-nums">${fmtMonto(kUSD, 'USD')}</div>
            <div class="text-[11px] text-slate-600 tabular-nums">Renovaciones ${fmtMonto(renComUSD, 'USD')} • Emisiones ${fmtMonto(emComUSD, 'USD')}</div></div>
        </div>
      </div>
      <div class="mt-3 pt-2 border-t border-slate-100 text-[11px] text-slate-500">Imputado por fecha efectiva de pago • Descontado % Admin. Cartera.</div>
    </div>` : ''}
  </div>

  <div class="grid grid-cols-1 gap-4">
    <div class="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
      <div class="flex items-center justify-between mb-2"><span class="text-xs font-extrabold uppercase text-indigo-900">🆕 Emisiones Cobradas (${mes}/${anio})</span><span class="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-900 text-xs font-black">${emCnt} recibos</span></div>
      <div class="grid grid-cols-2 gap-3 text-xs">
        <div class="p-2.5 rounded-xl bg-indigo-50/70"><div>Primas CRC: <strong>${fmtMonto(emCRC, 'CRC')}</strong></div></div>
        <div class="p-2.5 rounded-xl bg-indigo-50/70"><div>Primas USD: <strong>${fmtMonto(emUSD, 'USD')}</strong></div></div>
      </div>
    </div>
  </div>

  <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
    <h2 class="text-xs font-extrabold uppercase text-slate-700 mb-2.5">🎂 Cumpleaños del mes (${mes}/${anio}) — personas físicas (${cumple.length})</h2>
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      ${cumple.length ? cumple.map(c => `<div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
        <div class="font-bold text-slate-900"><button data-act="cli-ficha" data-id="${c.id}" class="hover:text-emerald-800 hover:underline text-left">${escapeHtml(c.nombre_contacto || c.nombre)}</button></div>
        ${c.nombre_contacto ? `<div class="text-[11px] text-slate-600">Asegurado: ${escapeHtml(c.nombre)}</div>` : ''}
        <div class="font-mono text-[11px] text-slate-600">Nac: ${fmtFecha(c.fecha_nacimiento)} • Tel: ${escapeHtml(c.telefono || '—')}</div>
      </div>`).join('') : '<div class="text-xs text-slate-400">No hay personas físicas con cumpleaños en este mes.</div>'}
    </div>
  </div></div>`;
};
ACC['mes-actual'] = () => { delete ui.f.mes; delete ui.f.anio; render(); };

