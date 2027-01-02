// =========================================================================
// v5.0.0-a16 — ETAPA 3: VERIFICACIÓN DEL RECIBO, MARCAS MANUALES Y TABLERO
// · La app NO calcula estados ni verificación: los lee de las vistas v_recibos_verificacion y v_tablero_recibos (BD v3.26).
// · Insignia única del recibo (insigniaRecibo) + etiqueta del estado efectivo (etiquetaEstadoRecibo).
// · «Marcar pago» (pagado por deducción / pago por otro medio) y «Quitar marca» desde la ficha de la póliza.
// · Aviso visible de filtro de intermediario activo con «Quitar» (pendiente D de la Etapa 2).
// CRC y USD nunca se suman. Pago del asegurado = prima; pago de la aseguradora = comisión.
// =========================================================================
ui.verif = ui.verif || { filas: [], idx: new Map(), porPol: new Map(), porPago: new Map(), tab: [], liq: [], mesesCajero: new Set(), cargado: false, cargando: false, error: '', sociedad: null };

// ---------- Carga desde la base ----------
function indexarVerificacion() {
  const V = ui.verif;
  V.idx = new Map(V.filas.map(v => [v.id, v]));
  V.porPago = new Map(V.filas.filter(v => v.pago_id).map(v => [v.pago_id, v]));
  const m = new Map();
  V.filas.forEach(v => { if (!m.has(v.poliza_id)) m.set(v.poliza_id, []); m.get(v.poliza_id).push(v); });
  m.forEach(a => a.sort((x, y) => String(x.vigencia_desde).localeCompare(String(y.vigencia_desde))));
  V.porPol = m;
}
async function cargarVerificacion() {
  const V = ui.verif, sid = S.sociedadId; V.cargando = true; V.error = '';
  try {
    const f = x => x.eq('sociedad_id', sid);
    const [filas, tab] = await Promise.all([
      fetchAll('v_recibos_verificacion', x => f(x).order('vigencia_desde').order('id')),
      fetchAll('v_tablero_recibos', x => f(x).order('mes').order('moneda'))
    ]);
    let liq = [], caj = [];
    try { liq = await fetchAll('v_liquidacion_comisiones', f); } catch (_) { liq = []; }
    try { caj = await fetchAll('v_cajero_lineas', x => f(x).order('id'), 'id,mes'); } catch (_) { caj = []; }
    if (sid !== S.sociedadId) return; // cambió de sociedad mientras leía
    V.filas = filas; V.tab = tab; V.liq = liq;
    V.mesesCajero = new Set(caj.map(x => String(x.mes || '').slice(0, 7)).filter(Boolean));
    indexarVerificacion(); V.sociedad = sid; V.cargado = true;
  } catch (e) { V.error = errMsg(e); V.filas = []; V.tab = []; V.liq = []; V.sociedad = sid; V.cargado = true; indexarVerificacion(); }
  finally {
    V.cargando = false; render();
    if (V.fichaId && ui.modal && /^Ficha de Póliza/.test(ui.modal.titulo || '')) { const p = S.polizas.find(x => x.id === V.fichaId); V.fichaId = null; if (p) modalFichaPoliza(p); }
  }
}
function dispararVerif() {
  const V = ui.verif;
  if (S.sociedadId && (!V.cargado || V.sociedad !== S.sociedadId) && !V.cargando) { V.cargando = true; setTimeout(cargarVerificacion, 0); }
}
function invalidarVerificacion() { ui.verif.cargado = false; ui.verif.sociedad = null; }
async function recargarVerifRecibo(id) {
  const V = ui.verif, r = await q(sb.from('v_recibos_verificacion').select('*').eq('id', id));
  if (!r.length) return;
  const i = V.filas.findIndex(x => x.id === id);
  if (i >= 0) V.filas[i] = r[0]; else V.filas.push(r[0]);
  indexarVerificacion();
}
async function refrescarRecibosMemoria() {
  try { S.recibos = await fetchAll('recibos', x => x.eq('sociedad_id', S.sociedadId).neq('estado_cobro', 'ANULADO')); rebuildIndexes(); } catch (_) {}
}

// ---------- Insignia y estado efectivo ----------
const verifVe = v => (v && ui.verif.idx.get(v.id)) || v;
function insigniaRecibo(v) {
  if (!v || recHistImpago(v)) return '';
  const asist = esAsist();
  if (v.insignia === 'COMPLETA') {
    const t = asist ? 'Vencimientos INS ✔ · Pago ✔ (cajero/manual/deducción)' : 'Vencimientos INS ✔ · Pago ✔ (cajero/manual/deducción) · Comisión INS ✔';
    return `<span title="${escapeHtml(t)}" class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-600 text-white cursor-help">✔ Verificado</span>`;
  }
  if (v.insignia === 'INCOMPLETA') {
    const falta = (v.faltan || []).filter(x => !(asist && /comisi/i.test(x)));
    return `<span title="${escapeHtml('Falta: ' + falta.join(' · '))}" class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-500 text-black cursor-help">⚠ Incompleto</span>`;
  }
  if (v.insignia === 'HISTORICO') return `<span title="Anterior al inicio de datos; pagado por inferencia" class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-400 text-slate-900 cursor-help">Histórico</span>`;
  return '';
}
const EST_REC_CLS = {
  PROGRAMADO: 'bg-slate-100 text-slate-700', AL_COBRO: 'bg-amber-100 text-amber-900', EN_GRACIA: 'bg-orange-100 text-orange-900', EN_MORA: 'bg-rose-100 text-rose-800',
  DEDUCCION_PENDIENTE: 'bg-cyan-100 text-cyan-900', PAGADO: 'bg-emerald-100 text-emerald-900', PAGADO_MANUAL: 'bg-teal-100 text-teal-900', PAGADO_INFERIDO: 'bg-sky-100 text-sky-900',
  HISTORICO: 'bg-slate-200 text-slate-700', CUBIERTO_CREDITO: 'bg-orange-100 text-orange-900', ANULADO: 'bg-slate-200 text-slate-500'
};
// v3.41: cuota de una vigencia anterior que el INS muestra con saldo. Visible en la ficha, sin avisos.
const recHistImpago = v => !!(v && v.historico && !['PAGADO', 'ANULADO'].includes(v.estado_cobro));
const TXT_HIST_IMPAGO = 'Sin pagar (vigencia anterior)';
const MOTIVO_ANULADO = { CANCELACION: 'Anulado por cancelación de la póliza', CANCELACION_DUPLICADO: 'Anulado: otro recibo ya cubre este período' };
function textoEstadoRecibo(v) {
  if (recHistImpago(v)) return TXT_HIST_IMPAGO;
  switch (v.estado_efectivo) {
    case 'PROGRAMADO': return 'Programado';
    case 'AL_COBRO': return 'Al cobro';
    case 'EN_GRACIA': return `En período de gracia (hasta ${fmtFecha(v.limite_efectivo)})`;
    case 'EN_MORA': return 'En mora';
    case 'DEDUCCION_PENDIENTE': return 'Deducción sin confirmar';
    case 'PAGADO': return 'Pagado (cajero)';
    case 'PAGADO_MANUAL': return v.manual_tipo === 'DEDUCCION' ? 'Pagado por deducción' : 'Pago por otro medio';
    case 'PAGADO_INFERIDO': return 'Pagado (inferido por comisión)';
    case 'HISTORICO': return 'Histórico';
    case 'CUBIERTO_CREDITO': return 'Cubierto por crédito';
    case 'ANULADO': return MOTIVO_ANULADO[v.anulado_motivo] || 'Anulado';
    default: return String(v.estado_efectivo || '—');
  }
}
function etiquetaEstadoRecibo(v) {
  if (!v) return '';
  return `<span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${recHistImpago(v) ? 'bg-slate-200 text-rose-800' : EST_REC_CLS[v.estado_efectivo] || 'bg-slate-100 text-slate-700'}">${escapeHtml(textoEstadoRecibo(v))}</span>`;
}
// Celda del «recibo actual» de una póliza: insignia + estado efectivo (si la vista aún no cargó, la versión básica).
function celdaReciboActual(p) {
  const r = reciboActual(p); if (!r) return '<span class="text-slate-400">Sin recibos</span>';
  return celdaRecibo(p, r);
}
// a31: en Vencimientos se muestra el mismo recibo del que sale el monto (cobroDe), no el «actual».
function celdaReciboCobro(p, c = cobroDe(p)) {
  if (!cobroListo()) return '<span class="text-slate-400">Leyendo recibos…</span>';
  const r = c.recibo || c.base;
  const cuerpo = r ? celdaRecibo(p, r) : '<span class="text-slate-400">Sin recibo en esta fecha: monto de la póliza</span>';
  const n = c.atrasadas;
  return cuerpo + (n ? `<div class="text-[10px] font-bold text-rose-700">${n === 1 ? '1 cuota anterior sin pagar' : n + ' cuotas anteriores sin pagar'}</div>` : '');
}
function celdaRecibo(p, r) {
  const v = ui.verif.idx.get(r.id);
  const lugar = `<div class="text-[10px] text-slate-500 mt-0.5">Cuota ${r.numero_cuota} • ${fmtFecha(r.vigencia_desde)} → ${fmtFecha(r.vigencia_hasta)}</div>`;
  if (!v) {
    return `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${COBRO_BADGE[r.estado_cobro] || ''}">${COBRO_ETQ[r.estado_cobro] || r.estado_cobro}${r.pago_inferido ? ' (inferido)' : ''}</span>${lugar}`;
  }
  return `<div class="flex flex-wrap items-center gap-1">${etiquetaEstadoRecibo(v)}${insigniaRecibo(v)}</div>${lugar}<div class="text-[10px] text-slate-500">${CONFIANZA_ETQ[confianzaPoliza(p)]}</div>`;
}
const insigniaDePago = pago => { const v = ui.verif.porPago.get(pago.id); return v ? `<div class="mt-0.5 flex flex-wrap items-center gap-1">${etiquetaEstadoRecibo(v)}${insigniaRecibo(v)}</div>` : ''; };

// ---------- Permisos y marcas manuales ----------
const puedeMarcarRecibo = v => !!v && v.estado_cobro !== 'ANULADO' && v.estado_efectivo !== 'CUBIERTO_CREDITO' && !v.pago_id && !v.v_manual && !esAsist() && (esAdmin() || (rol() === 'AGENTE' && v.owner_id === S.perfil.id));
const puedeQuitarMarca = v => !!v && v.v_manual && !esAsist() && (esAdmin() || (rol() === 'AGENTE' && v.owner_id === S.perfil.id));

// Bloque «Recibos y verificación» de la ficha de la póliza
function bloqueRecibosVerif(p) {
  const V = ui.verif, lista = V.porPol.get(p.id) || [];
  if (!V.cargado) return '<div class="text-[11px] text-slate-500">Leyendo la verificación de los recibos…</div>';
  if (V.error) return `<div class="text-[11px] text-rose-700">No se pudo leer la verificación de recibos: ${escapeHtml(V.error)}</div>`;
  const devs = devDePoliza(p.id);
  const filasRec = lista.map(v => {
    const monto = recNeto(v), cred = Number(v.credito_aplicado || 0);
    const detCred = v.credito_situacion === 'REVISAR' ? CRED_SIT.REVISAR : cred > 0 ? `recibo ${fmtMonto(v.monto_bruto, v.moneda)} − crédito ${fmtMonto(cred, v.moneda)}${v.credito_situacion === 'ESTIMADO' ? ' (estimado)' : ''}` : '';
    const acc = puedeMarcarRecibo(v) ? `<button data-act="rec-marcar" data-id="${v.id}" class="px-2 py-1 rounded-lg bg-emerald-700 text-white text-[10px] font-extrabold">Marcar pago</button>`
      : puedeQuitarMarca(v) ? `<button data-act="rec-quitar" data-id="${v.id}" class="px-2 py-1 rounded-lg border border-slate-300 text-[10px] font-bold">Quitar marca</button>` : '';
    return `<tr class="${v.estado_efectivo === 'ANULADO' ? 'opacity-60' : ''}"><td class="px-2 py-1.5 text-center">${escapeHtml(v.numero_cuota ?? '')}</td>
      <td class="px-2 py-1.5 font-mono">${fmtFecha(v.vigencia_desde)} → ${fmtFecha(v.vigencia_hasta)}</td>
      <td class="px-2 py-1.5 text-right tabular-nums">${monto == null ? '—' : fmtMonto(monto, v.moneda)}${detCred ? `<div class="text-[10px] text-orange-800">${escapeHtml(detCred)}</div>` : ''}</td>
      <td class="px-2 py-1.5">${etiquetaEstadoRecibo(v)}</td><td class="px-2 py-1.5">${insigniaRecibo(v)}</td><td class="px-2 py-1.5 text-right whitespace-nowrap">${acc}</td></tr>`;
  });
  // a27: cada devolución entra como línea negativa en el lugar que le toca por fecha.
  const filas = devIntercalar(lista, filasRec, devs).join('');
  return `${bloqueProximoPago(p)}<div><div class="flex items-center justify-between mb-1.5"><div class="font-extrabold text-slate-800">🧾 Recibos y verificación (${lista.length})</div><button data-act="dev-nueva" data-id="${p.id}" class="px-2.5 py-1 rounded-lg border border-orange-300 text-orange-900 text-[10px] font-extrabold">+ Devolución</button></div>
    <div class="border border-slate-200 rounded-xl overflow-hidden max-h-56 overflow-y-auto"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2 py-1.5">Cuota</th><th class="px-2 py-1.5">Vigencia</th><th class="px-2 py-1.5 text-right">Monto</th><th class="px-2 py-1.5">Estado</th><th class="px-2 py-1.5">Verificación</th><th></th></tr></thead>
    <tbody class="divide-y divide-slate-100">${filas || '<tr><td colspan="6" class="px-3 py-3 text-center text-slate-400">Esta póliza no tiene recibos.</td></tr>'}</tbody></table></div></div>`;
}

ACC['rec-marcar'] = el => {
  const v = ui.verif.idx.get(el.dataset.id); if (!puedeMarcarRecibo(v)) throw new Error('No puede marcar este recibo.');
  const ded = v.forma_pago === 'Deducción';
  abrirModal(`Marcar pago — póliza ${v.numero_poliza}`, `<form data-form="rec-marcar" class="space-y-3 text-xs"><input type="hidden" name="id" value="${v.id}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Recibo del <strong class="font-mono">${fmtFecha(v.vigencia_desde)} → ${fmtFecha(v.vigencia_hasta)}</strong> • ${fmtMonto(recNeto(v) ?? 0, v.moneda)}</div>
    <div class="space-y-1.5"><div class="font-bold text-slate-700">Tipo de marca *</div>
      ${ded ? '<label class="flex items-center gap-2"><input type="radio" name="tipo" value="DEDUCCION" checked> Pagado por deducción</label>' : ''}
      <label class="flex items-center gap-2"><input type="radio" name="tipo" value="OTRO_MEDIO" ${ded ? '' : 'checked'}> Pago por otro medio</label></div>
    ${campo('fecha', 'Fecha del pago (no futura)', { tipo: 'date', req: true, val: getTodayISO(), extra: `max="${getTodayISO()}"` })}
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Nota * (mínimo 5 caracteres)</label><textarea name="nota" required minlength="5" rows="2" class="${INPUT}"></textarea></div>
    <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold">El recibo quedará PAGADO. Queda en bitácora.</div>
    ${modalBtns('Marcar como pagado')}</form>`);
};
FORMS['rec-marcar'] = fd => conTarea('rec-accion', async () => {
  const id = fd.get('id'), v = ui.verif.idx.get(id), tipo = fd.get('tipo'), fecha = String(fd.get('fecha') || ''), nota = String(fd.get('nota') || '').trim();
  if (!fecha || fecha > getTodayISO()) throw new Error('La fecha del pago es obligatoria y no puede ser futura.');
  if (nota.length < 5) throw new Error('La nota es obligatoria (mínimo 5 caracteres).');
  await q(sb.rpc('marcar_recibo_manual', { p_recibo: id, p_tipo: tipo, p_fecha: fecha, p_nota: nota }));
  await tras_marca(id, v && v.poliza_id);
  toast('Recibo marcado como pagado.');
});
ACC['rec-quitar'] = el => {
  const v = ui.verif.idx.get(el.dataset.id); if (!puedeQuitarMarca(v)) throw new Error('No puede quitar la marca de este recibo.');
  abrirModal(`Quitar marca — póliza ${v.numero_poliza}`, `<form data-form="rec-quitar" class="space-y-3 text-xs"><input type="hidden" name="id" value="${v.id}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Recibo del <strong class="font-mono">${fmtFecha(v.vigencia_desde)} → ${fmtFecha(v.vigencia_hasta)}</strong> • ${escapeHtml(textoEstadoRecibo(v))}</div>
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Motivo * (mínimo 5 caracteres)</label><textarea name="motivo" required minlength="5" rows="2" class="${INPUT}"></textarea></div>
    <div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold">El recibo vuelve al estado que tenía antes de la marca. Queda en bitácora.</div>
    ${modalBtns('Quitar marca')}</form>`);
};
FORMS['rec-quitar'] = fd => conTarea('rec-accion', async () => {
  const id = fd.get('id'), v = ui.verif.idx.get(id), motivo = String(fd.get('motivo') || '').trim();
  if (motivo.length < 5) throw new Error('El motivo es obligatorio (mínimo 5 caracteres).');
  await q(sb.rpc('quitar_marca_manual', { p_recibo: id, p_motivo: motivo }));
  await tras_marca(id, v && v.poliza_id);
  toast('Marca quitada.', 'info');
});
async function tras_marca(reciboId, polizaId) {
  await recargarVerifRecibo(reciboId);
  await refrescarRecibosMemoria();
  try { ui.verif.tab = await fetchAll('v_tablero_recibos', x => x.eq('sociedad_id', S.sociedadId).order('mes').order('moneda')); } catch (_) {}
  cerrarModal();
  const p = polizaId && S.polizas.find(x => x.id === polizaId);
  if (p && typeof modalFichaPoliza === 'function') modalFichaPoliza(p);
}
TAREA_ETQ['rec-accion'] = 'Guardando la marca del recibo';

// ---------- Aviso de filtro de intermediario activo ----------
function filtroAgenteTxt() {
  const a = F('agente', 'TODOS');
  if (a === 'TODOS' || !esAdmin()) return '';
  return a === 'SIN' ? 'SIN ASIGNAR' : (a === S.perfil.id ? 'MI CARTERA PROPIA (' + mayus(S.perfil.nombre) + ')' : mayus(ownerNombre(a)));
}
function avisoFiltroAgente() {
  const t = filtroAgenteTxt(); if (!t) return '';
  return `<div class="flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl bg-cyan-50 border border-cyan-300 text-xs text-cyan-950 font-bold">🎯 Filtro: ${escapeHtml(t)} <button data-act="quitar-filtro-agente" class="px-2.5 py-1 rounded-lg bg-white border border-cyan-400 font-extrabold">Quitar</button><span class="font-normal text-cyan-800">Lo que ve en esta pantalla es solo de ese intermediario.</span></div>`;
}
ACC['quitar-filtro-agente'] = () => { ui.f.agente = 'TODOS'; ui.pagina = {}; render(); };
// La pantalla de comisiones abre en «Toda la sociedad» (pendiente D)
(function () {
  const ir = ACC.ir;
  ACC.ir = el => { if (el.dataset.v === 'conciliacion_comisiones' && esAdmin()) ui.f.agente = 'TODOS'; return ir(el); };
})();

// ---------- Tablero (se lee de v_tablero_recibos) ----------
const NUM = v => Number(v || 0);
const TAB_CAMPOS = ['recibos', 'monto_total', 'n_pagado_cajero', 'm_pagado_cajero', 'n_pagado_manual', 'm_pagado_manual', 'n_pagado_inferido', 'm_pagado_inferido', 'n_por_vencer', 'm_por_vencer',
  'n_en_gracia', 'm_en_gracia', 'n_en_mora', 'm_en_mora', 'n_cubierto_credito', 'm_cubierto_credito', 'n_deduccion_pendiente', 'm_deduccion_pendiente', 'n_verif_completa', 'n_verif_incompleta', 'n_historico', 'n_comision_pagada', 'comision_pagada_ins'];
function ownerCoincide(ownerId) {
  const a = F('agente', 'TODOS');
  if (!esAdmin() || a === 'TODOS') return true;      // los demás roles ya vienen filtrados por la base
  return a === 'SIN' ? !ownerId : ownerId === a;
}
// Suma del mes por moneda. Nunca mezcla CRC con USD.
function tableroMes(pref) {
  const out = { CRC: {}, USD: {} };
  ['CRC', 'USD'].forEach(m => TAB_CAMPOS.forEach(k => { out[m][k] = 0; }));
  const comVisible = !esAsist();
  (ui.verif.tab || []).forEach(r => {
    if (!String(r.mes || '').startsWith(pref) || !ownerCoincide(r.owner_id)) return;
    const o = out[r.moneda === 'USD' ? 'USD' : 'CRC'];
    TAB_CAMPOS.forEach(k => { o[k] = roundMoney(o[k] + NUM(r[k])); });
  });
  out.comVisible = comVisible;
  return out;
}
// Meses con mora que no tienen reporte del cajero cargado
function mesesMoraSinCajero() {
  const V = ui.verif, falt = new Set();
  (V.tab || []).forEach(r => { if (NUM(r.n_en_mora) > 0 && ownerCoincide(r.owner_id)) { const m = String(r.mes || '').slice(0, 7); if (m && !V.mesesCajero.has(m)) falt.add(m); } });
  return [...falt].sort();
}
const mesTxt = m => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
function avisoMoraInflada() {
  const f = mesesMoraSinCajero(); if (!f.length) return '';
  const txt = f.length === 1 ? mesTxt(f[0]) : `${mesTxt(f[0])}–${mesTxt(f[f.length - 1])}`;
  return `<div class="px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-xs font-bold text-amber-950">⚠️ La mora puede estar inflada: faltan reportes del cajero de ${txt}${f.length > 2 ? ` (${f.length} meses con mora sin cajero)` : ''}.</div>`;
}
function liqDelMes(pref) {
  const filas = (ui.verif.liq || []).filter(x => String(x.periodo || '').startsWith(pref) && ownerCoincide(x.owner_id));
  const m = new Map();
  filas.forEach(x => {
    const k = `${x.periodo}|${x.quincena}|${x.moneda}`;
    const o = m.get(k) || { periodo: x.periodo, quincena: x.quincena, moneda: x.moneda, estado: x.estado, bruto: 0, rebajos: 0, final: 0 };
    o.bruto = roundMoney(o.bruto + NUM(x.bruto)); o.rebajos = roundMoney(o.rebajos + NUM(x.rebajos)); o.final = roundMoney(o.final + NUM(x.comision_final));
    m.set(k, o);
  });
  return [...m.values()].sort((a, b) => `${a.periodo}${a.quincena}${a.moneda}`.localeCompare(`${b.periodo}${b.quincena}${b.moneda}`));
}
// Lista filtrada de recibos incompletos del mes
ACC['verif-incompletas'] = () => {
  const { mes, anio } = mesAnio(), pref = `${anio}-${mes}`, V = ui.verif;
  const lista = V.filas.filter(v => v.insignia === 'INCOMPLETA' && String(v.vigencia_desde).startsWith(pref) && ownerCoincide(v.owner_id));
  const polId = new Map(S.polizas.map(p => [p.id, p]));
  abrirModal(`Recibos incompletos — ${mes}/${anio} (${lista.length})`, `<div class="space-y-2 text-xs">
    <div class="max-h-[60vh] overflow-auto border border-slate-200 rounded-xl"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2 py-1.5">Póliza</th><th class="px-2 py-1.5">Recibo</th><th class="px-2 py-1.5 text-right">Monto</th><th class="px-2 py-1.5">Estado</th><th class="px-2 py-1.5">Falta</th></tr></thead>
    <tbody class="divide-y divide-slate-100">${lista.slice(0, 300).map(v => `<tr><td class="px-2 py-1.5 font-mono"><button data-act="pol-ficha" data-id="${v.poliza_id}" class="font-bold hover:underline">${escapeHtml(v.numero_poliza)}</button>${polId.get(v.poliza_id) ? `<div class="font-sans text-[10px] text-slate-500">${mayusHtml(clienteDe(polId.get(v.poliza_id)).nombre || '')}</div>` : ''}</td>
      <td class="px-2 py-1.5 font-mono">${fmtFecha(v.vigencia_desde)}</td><td class="px-2 py-1.5 text-right tabular-nums">${fmtMonto(recNeto(v) ?? 0, v.moneda)}</td><td class="px-2 py-1.5">${etiquetaEstadoRecibo(v)}</td>
      <td class="px-2 py-1.5">${escapeHtml((v.faltan || []).filter(x => !(esAsist() && /comisi/i.test(x))).join(' · '))}</td></tr>`).join('') || '<tr><td colspan="5" class="px-3 py-4 text-center text-slate-400">No hay recibos incompletos.</td></tr>'}</tbody></table></div>
    ${lista.length > 300 ? `<div class="text-slate-500">Se muestran 300 de ${lista.length}.</div>` : ''}
    <div class="flex justify-end"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-slate-900 text-white font-extrabold">Cerrar</button></div></div>`, 'max-w-3xl');
};

// ---------- Vistas existentes: cargar la verificación al abrirlas ----------
['polizas', 'vencimientos', 'pagos'].forEach(k => { const o = VISTAS[k]; if (o) VISTAS[k] = () => { dispararVerif(); return o(); }; });
(function () {
  const ficha = ACC['pol-ficha'];
  if (ficha) ACC['pol-ficha'] = async (el, e) => {
    if (!ui.verif.cargado || ui.verif.sociedad !== S.sociedadId) { ui.verif.fichaId = el.dataset.id; dispararVerif(); }
    return ficha(el, e);
  };
})();
