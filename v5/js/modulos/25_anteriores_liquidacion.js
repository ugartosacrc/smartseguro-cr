// =====================================================================
// SmartSeguro CR v5 — a29: pantallas de la v3.38
// Pólizas que el intermediario tuvo antes (hasta el día de la entrega) y su
// liquidación propia. Todo lo filtra y calcula la base; aquí solo se muestra.
// =====================================================================
const antTabla = (cab, filas, vacio = 'Sin registros.') => `<div class="border border-slate-200 rounded-xl overflow-auto max-h-64"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr>${cab.map(c => `<th class="px-2 py-1.5">${c}</th>`).join('')}</tr></thead>
  <tbody class="divide-y divide-slate-100">${filas.length ? filas.map(f => `<tr>${f.map(x => `<td class="px-2 py-1.5">${x}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cab.length}" class="px-3 py-3 text-center text-slate-400">${vacio}</td></tr>`}</tbody></table></div>`;
const antM = (n, m) => n == null ? '—' : fmtMonto(n, m);
const antCerrar = extra => `<div class="flex justify-end gap-2">${extra || ''}<button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">Cerrar</button></div>`;
const antTit = t => `<div class="font-extrabold text-slate-800">${t}</div>`;

ACC['ant-lista'] = () => conTarea('ant', async () => {
  const l = await q(sb.rpc('fn_polizas_anteriores')) || [];
  abrirModal(`Pólizas que tuve antes (${l.length})`, `<div class="space-y-3 text-xs"><p class="text-slate-500">Solo consulta, con la información hasta el día en que dejaron de ser suyas.</p>
    ${antTabla(['Póliza', 'Asegurado', 'Ramo', 'Forma de pago', 'Suya hasta'], l.map(x => [`<button data-act="ant-ver" data-id="${x.poliza_id}" class="font-mono font-bold hover:underline">${escapeHtml(x.numero)}</button>`, `${mayusHtml(x.asegurado || '—')}<div class="font-mono text-[10px] text-slate-500">${escapeHtml(x.cedula || '')}</div>`, escapeHtml(x.ramo || ''), escapeHtml(x.forma_pago || ''), fmtFecha(x.hasta)]), 'No ha entregado pólizas.')}
    ${antCerrar()}</div>`, 'max-w-3xl');
});
ACC['ant-ver'] = el => conTarea('ant', async () => {
  const h = await q(sb.rpc('fn_historial_poliza_anterior', { p_poliza: el.dataset.id }));
  const p = h.poliza || {}, a = h.asegurado || {}, com = !esAsist();
  abrirModal(`Póliza ${p.numero || ''} — hasta el ${fmtFecha(h.hasta)}`, `<div class="space-y-3 text-xs">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-2 gap-1"><div>Asegurado: <strong>${mayusHtml(a.nombre || '—')}</strong> ${escapeHtml(a.cedula || '')}</div><div>Referencia: <strong class="font-mono">${escapeHtml(p.referencia || '—')}</strong></div><div>Forma de pago: <strong>${escapeHtml(p.forma_pago || '—')}</strong></div><div>Prima: <strong>${antM(p.prima, p.moneda)}</strong></div><div>Contrato: <strong class="font-mono">${fmtFecha(p.contrato_desde)} → ${fmtFecha(p.contrato_hasta)}</strong></div><div>Módulo: <strong>${escapeHtml(p.modulo ?? '—')}</strong></div></div>
    ${antTit('Recibos')}${antTabla(['Cuota', 'Vigencia', 'Monto', 'Estado', 'Pagado'], (h.recibos || []).map(r => [escapeHtml(r.cuota ?? ''), `${fmtFecha(r.desde)} → ${fmtFecha(r.hasta)}`, antM(r.monto, r.moneda), escapeHtml(COBRO_ETQ[r.estado] || r.estado || ''), r.fecha_pago ? fmtFecha(r.fecha_pago) : '—']))}
    ${antTit('Pagos del asegurado (prima)')}${antTabla(['Fecha', 'Monto', 'Referencia', ...(com ? ['Comisión', 'Comisión pagada'] : [])], (h.pagos || []).map(x => [fmtFecha(x.fecha), antM(x.monto, x.moneda), escapeHtml(x.referencia || ''), ...(com ? [antM(x.comision, x.moneda), x.comision_pagada ? fmtFecha(x.comision_pagada) : '—'] : [])]))}
    ${(h.devoluciones || []).length ? antTit('Devoluciones') + antTabla(['Fecha', 'Tipo', 'Monto', ...(com ? ['Comisión rebajada'] : [])], h.devoluciones.map(x => [fmtFecha(x.fecha), escapeHtml(DEV_TIPO[x.tipo] || 'Por clasificar'), antM(x.monto, x.moneda), ...(com ? [antM(x.comision, x.moneda)] : [])])) : ''}
    ${(h.versiones || []).length ? antTit('Versiones de la póliza') + antTabla(['Versión', 'Módulo', 'Fecha', 'Origen'], h.versiones.map(x => [escapeHtml(x.version), escapeHtml(x.modulo ?? ''), fmtFecha(x.fecha), escapeHtml(x.origen || '')])) : ''}
    ${(h.rebajos_posteriores || []).length ? antTit('Rebajos de comisión posteriores a la entrega') + antTabla(['Quincena', 'Comisión rebajada'], h.rebajos_posteriores.map(x => [comQuincenaTxt(x), antM(x.comision, x.moneda)])) : ''}
    ${antCerrar('<button data-act="ant-lista" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Volver a la lista</button>')}</div>`, 'max-w-3xl');
});

ui.miLiq = ui.miLiq || [];
ACC['liq-mia'] = () => conTarea('ant', async () => {
  ui.miLiq = await q(sb.rpc('fn_mi_liquidacion')) || [];
  abrirModal('Mi liquidación de comisiones', `<div class="space-y-3 text-xs"><p class="text-slate-500">Colones y dólares van por separado. «Provisional» = la quincena aún no está cerrada.</p>
    ${antTabla(['Quincena', 'Mon.', 'Bruto', 'Rebajos', 'Suspendido', '% admin.', 'Comisión final', ''], ui.miLiq.map(x => [`${comQuincenaTxt(x)}${x.provisional ? ' <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[10px] font-bold">Provisional</span>' : ' 🔒'}`, x.moneda, antM(x.bruto, x.moneda), antM(x.rebajos, x.moneda), antM(x.suspendido_traspaso, x.moneda), `${Number(x.pct_admin)}%`, `<strong>${antM(x.comision_final, x.moneda)}</strong>`, `<button data-act="liq-det" data-id="${x.conciliacion_id}" data-mon="${x.moneda}" class="px-2 py-1 rounded-lg border border-slate-300 text-[10px] font-bold">Detalle</button>`]), 'Todavía no tiene comisiones liquidadas.')}
    ${antCerrar()}</div>`, 'max-w-4xl');
});
ACC['liq-det'] = el => conTarea('ant', async () => {
  const mon = el.dataset.mon, l = (await q(sb.rpc('fn_mi_liquidacion_detalle', { p_conciliacion: el.dataset.id })) || []).filter(x => x.moneda === mon);
  const enc = ui.miLiq.find(x => x.conciliacion_id === el.dataset.id && x.moneda === mon) || {};
  abrirModal(`Detalle — ${enc.periodo ? comQuincenaTxt(enc) : ''} ${mon}`, `<div class="space-y-3 text-xs">
    ${antTabla(['Póliza', 'Tipo', 'Fecha', 'Prima', 'Bruto', 'Rebajo'], l.map(x => [`<span class="font-mono font-bold">${escapeHtml(x.numero)}</span>${x.suspendido ? '<div class="text-[10px] text-purple-700 font-bold">Suspendida por traspaso</div>' : ''}${x.posterior_a_entrega ? '<div class="text-[10px] text-slate-500">Posterior a la entrega</div>' : ''}`, x.tipo === 'REBAJO' ? 'Rebajo' : 'Comisión', x.fecha ? fmtFecha(x.fecha) : '—', antM(x.prima, mon), antM(x.bruto, mon), antM(x.rebajo, mon)]))}
    ${antCerrar('<button data-act="liq-mia" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Volver</button>')}</div>`, 'max-w-3xl');
});
TAREA_ETQ.ant = 'Consultando';

const antBoton = (act, txt) => `<div class="flex justify-end"><button data-act="${act}" class="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-extrabold">${txt}</button></div>`;
const vistaPolizasBase = VISTAS.polizas;
VISTAS.polizas = () => (!esAdmin() || S.perfil.es_agente ? antBoton('ant-lista', '🕘 Pólizas que tuve antes') : '') + vistaPolizasBase();
const vistaPagosBase = VISTAS.pagos;
VISTAS.pagos = () => (!esAsist() && (rol() === 'AGENTE' || S.perfil.es_agente) ? antBoton('liq-mia', '💼 Mi liquidación') : '') + vistaPagosBase();
