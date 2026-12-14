// =========================================================================
// v5.0.0-a18 — ETAPA 6: PÓLIZAS SIN ASIGNAR (reparto línea por línea)
// Especificación: claude/decision_reparto_sin_asignar_2026-12-13.md
//  · Solo ADMIN de la sociedad y SUPERADMIN ven la bandeja y asignan (por ROL, nunca por es_agente).
//  · Cada línea muestra las pistas (PDF de emisión, reporte de comisiones, otra póliza del asegurado) y siempre la lista completa
//    de intermediarios. Solo se preselecciona cuando hay UNA pista clara; nunca se asigna a ciegas por producto.
//  · Asignar un asegurado NO asigna sus pólizas futuras (sin arrastre).
//  · Reasignar y deshacer (solo mientras la póliza no tenga comisión liquidada). Todo queda en la bitácora.
// La base (BD v3.30) decide los permisos; esta pantalla solo los refleja.
// =========================================================================
ui.sa = ui.sa || { sel: new Set(), hSel: new Set(), elegido: new Map(), sug: new Map(), hist: [], cargado: false, cargando: false, histCargado: false, error: '', sociedad: null };

const SA_FUENTE_ETQ = { EMISION: '📄 PDF de emisión', COMISION: '💰 Reporte de comisiones', ASEGURADO: '👤 Otra póliza del asegurado' };
const SA_AYUDA = 'Cada línea sugiere un intermediario según lo que se sabe de la póliza; usted decide. Asignar una póliza no asigna las futuras del mismo asegurado: cada carga se revisa de nuevo. Las asignaciones se pueden deshacer mientras la póliza no tenga comisión liquidada.';

const saPolizas = () => (S.polizas || []).filter(p => !p.owner_id && p.sociedad_id === S.sociedadId);
const saPuede = () => esAdmin();   // rol ADMIN o SUPERADMIN; nunca es_agente
function saInvalidar() { ui.sa.cargado = false; ui.sa.histCargado = false; ui.sa.sociedad = null; }

async function saCargar() {
  const A = ui.sa, sid = S.sociedadId; A.cargando = true; A.error = '';
  try {
    const ids = new Set(saPolizas().map(p => p.id));
    const filas = ids.size ? await q(sb.rpc('sugerencias_asignacion', { p_polizas: null })) : [];
    const m = new Map();
    (filas || []).forEach(x => { if (!ids.has(x.poliza_id)) return; if (!m.has(x.poliza_id)) m.set(x.poliza_id, []); m.get(x.poliza_id).push({ owner_id: x.owner_id, fuente: x.fuente }); });
    if (sid !== S.sociedadId) return;
    A.sug = m; A.sociedad = sid;
  } catch (e) { A.error = errMsg(e); A.sug = new Map(); A.sociedad = sid; }
  finally { A.cargado = true; A.cargando = false; render(); }
}
async function saCargarHist() {
  const A = ui.sa, sid = S.sociedadId; A.cargando = true; A.error = '';
  try {
    const f = await q(sb.from('poliza_asignaciones').select('*').eq('sociedad_id', sid).order('created_at', { ascending: false }).limit(500));
    if (sid !== S.sociedadId) return;
    A.hist = f || [];
  } catch (e) { A.error = errMsg(e); A.hist = []; }
  finally { A.histCargado = true; A.cargando = false; render(); }
}
function saDisparar() {
  const A = ui.sa;
  if (!S.sociedadId || A.cargando) return;
  if (A.sociedad && A.sociedad !== S.sociedadId) { A.cargado = false; A.histCargado = false; A.sel.clear(); A.hSel.clear(); A.elegido.clear(); }
  if (!A.cargado) { A.cargando = true; setTimeout(saCargar, 0); }
  else if (F('saTab', 'PEND') === 'HIST' && !A.histCargado) { A.cargando = true; setTimeout(saCargarHist, 0); }
}

// Intermediario único sugerido: primero lo que sale del PDF o de comisiones (deben coincidir); si no hay, lo del asegurado.
function saPistaUnica(polId) {
  const s = ui.sa.sug.get(polId) || [];
  const fuertes = [...new Set(s.filter(x => x.fuente !== 'ASEGURADO').map(x => x.owner_id))];
  if (fuertes.length === 1) return fuertes[0];
  if (fuertes.length > 1) return null;
  const aseg = [...new Set(s.filter(x => x.fuente === 'ASEGURADO').map(x => x.owner_id))];
  return aseg.length === 1 ? aseg[0] : null;
}
const saElegido = id => (ui.sa.elegido.has(id) ? ui.sa.elegido.get(id) : (saPistaUnica(id) || ''));
const saOpcionesOwner = (sel, excluir = '') => `<option value="">— Elegir intermediario —</option>${getOwners().filter(o => o.id !== excluir).map(o =>
  `<option value="${o.id}" ${sel === o.id ? 'selected' : ''}>${mayusHtml(o.nombre)}${o.sin_acceso ? ' (sin acceso)' : ''}</option>`).join('')}`;

// ---------- Menú ----------
(function () {
  const nv = navItems;
  navItems = function () {
    const l = nv();
    if (!saPuede()) return l;
    saDisparar();
    const n = saPolizas().length, i = l.findIndex(x => x[0] === 'polizas');
    l.splice(i + 1, 0, ['sinasignar', 'Pólizas sin asignar', '🧭', n ? `<span title="Pólizas sin intermediario: reparta cada una a su cartera" class="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-black cursor-help bg-rose-600 text-white">${n}</span>` : '']);
    return l;
  };
})();

// ---------- Vista ----------
VISTAS.sinasignar = () => {
  if (!saPuede()) return '<div class="bg-white rounded-2xl border p-8 text-center text-sm text-slate-600">Esta bandeja es solo para el administrador de la sociedad.</div>';
  saDisparar();
  const A = ui.sa, tab = F('saTab', 'PEND');
  const tabs = `<div class="flex gap-2">${[['PEND', `Pendientes (${saPolizas().length})`], ['HIST', 'Asignaciones recientes']].map(([k, e]) =>
    `<button data-act="sa-tab" data-t="${k}" class="px-3 py-1.5 rounded-lg text-xs font-extrabold ${tab === k ? 'bg-slate-900 text-white' : 'bg-white border border-slate-300 text-slate-700'}">${e}</button>`).join('')}</div>`;
  let cuerpo;
  const cargando = tab === 'PEND' ? !A.cargado : !A.histCargado;
  if (cargando) cuerpo = '<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">Leyendo desde la base…</div>';
  else cuerpo = (A.error ? `<div class="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">No se pudieron leer las sugerencias: ${escapeHtml(A.error)} <button data-act="sa-recargar" class="ml-2 underline font-bold">Reintentar</button></div>` : '')
    + (tab === 'PEND' ? saTablaPendientes() : saTablaHist());
  return `<div class="space-y-4">${cabecera('Pólizas sin asignar', 'Reparto de las pólizas que llegaron sin intermediario (listados de toda la agencia).', tabs)}
    <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700">ℹ️ ${escapeHtml(SA_AYUDA)}</div>${cuerpo}</div>`;
};

function saFiltradas() {
  const qt = normalizeTextKey(F('saQ')), pis = F('saPista', 'TODAS');
  return saPolizas().filter(p => {
    const c = clienteDe(p), s = ui.sa.sug.get(p.id) || [], uno = saPistaUnica(p.id);
    if (qt && !normalizeTextKey([p.numero_poliza, c.nombre, c.cedula].join(' ')).includes(qt)) return false;
    if (pis === 'CON') return !!uno;
    if (pis === 'VARIAS') return !uno && s.length > 0;
    if (pis === 'SIN') return s.length === 0;
    return true;
  });
}
function saTablaPendientes() {
  const A = ui.sa;
  const filtros = `${buscador('saQ', 'Buscar póliza o asegurado...')}${filtroSelect('saPista', 'Pistas', [['TODAS', 'Todas'], ['CON', 'Con sugerencia clara'], ['VARIAS', 'Pistas distintas'], ['SIN', 'Sin pistas']], 'TODAS')}`;
  const lista = saFiltradas();
  const tabla = listaEstandar({
    clave: 'sinasig', filas: lista, idDe: p => p.id, sel: A.sel, vacio: 'No hay pólizas sin asignar con estos filtros.',
    acciones: nSel => `<select data-in="saMasivo" class="${SEL}">${saOpcionesOwner(F('saMasivo', ''))}</select>
      <button data-act="sa-poner" class="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold" ${nSel ? '' : 'disabled'}>Poner a las marcadas</button>
      <button data-act="sa-aprobar" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-extrabold" ${nSel ? '' : 'disabled'}>✅ Aprobar asignación de las marcadas</button>`,
    cols: [
      { k: 'pol', l: 'Póliza', orden: p => p.numero_poliza || '', celda: p => `<div class="font-mono font-bold">${escapeHtml(p.numero_poliza || '—')}</div><div class="text-[10px] text-slate-500">${mayusHtml(lineaNombre(p.linea_id) || p.ramo || '')} • ${escapeHtml(p.moneda || '')} ${escapeHtml(fmtMonto(p.prima_total, p.moneda))}</div>` },
      { k: 'aseg', l: 'Asegurado', orden: p => clienteDe(p).nombre || '', celda: p => { const c = clienteDe(p); return `<div class="font-bold">${mayusHtml(c.nombre || '—')}</div><div class="text-[10px] text-slate-500 font-mono">${escapeHtml(c.cedula || '')}</div>`; } },
      { k: 'venc', l: 'Vence', orden: p => p.fecha_vencimiento || '', celda: p => `<span class="font-mono">${fmtFecha(p.fecha_vencimiento)}</span>` },
      { k: 'pistas', l: 'Pistas', celda: p => {
        const s = ui.sa.sug.get(p.id) || [];
        if (!s.length) return '<span class="text-slate-400">Sin pistas</span>';
        return s.map(x => `<div class="text-[10px]"><span class="text-slate-500">${SA_FUENTE_ETQ[x.fuente] || x.fuente}:</span> <strong>${mayusHtml(ownerNombre(x.owner_id))}</strong></div>`).join('');
      } },
      { k: 'dest', l: 'Asignar a', celda: p => `<select data-act-change="sa-elegir" data-id="${p.id}" class="${SEL} max-w-[220px]">${saOpcionesOwner(saElegido(p.id))}</select>` }
    ]
  });
  return `<div class="space-y-3"><div class="flex flex-wrap items-center gap-2">${filtros}</div>${tabla}</div>`;
}
CAMBIOS['sa-elegir'] = el => { ui.sa.elegido.set(el.dataset.id, el.value); render(); };
ACC['sa-tab'] = el => { ui.f.saTab = el.dataset.t; render(); };
ACC['sa-recargar'] = () => { saInvalidar(); ui.sa.error = ''; render(); };
ACC['sa-poner'] = () => {
  const v = F('saMasivo', ''); if (!v) throw new Error('Elija primero el intermediario en la lista de la barra.');
  const A = ui.sa, ids = [...A.sel].filter(id => saPolizas().some(p => p.id === id));
  if (!ids.length) throw new Error('No hay pólizas marcadas.');
  ids.forEach(id => A.elegido.set(id, v));
  toast(`${ids.length} póliza(s) marcadas para ${ownerNombre(v)}. Revise y pulse «Aprobar asignación».`, 'info');
  render();
};

// ---------- Aprobar (confirmación con sociedad y destinos) ----------
ACC['sa-aprobar'] = () => {
  const A = ui.sa, pols = saPolizas().filter(p => A.sel.has(p.id));
  if (!pols.length) throw new Error('No hay pólizas marcadas.');
  const grupos = new Map(); let sin = 0;
  pols.forEach(p => { const o = saElegido(p.id); if (!o) { sin++; return; } if (!grupos.has(o)) grupos.set(o, []); grupos.get(o).push(p.id); });
  if (!grupos.size) throw new Error('Ninguna póliza marcada tiene intermediario elegido.');
  const total = [...grupos.values()].reduce((n, a) => n + a.length, 0);
  abrirModal('Aprobar asignación de pólizas', `<form data-form="sa-aprobar" class="space-y-3 text-xs">
    <input type="hidden" name="grupos" value="${escapeHtml(JSON.stringify([...grupos.entries()]))}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1"><div>Sociedad: <strong>${sociedadTxt()}</strong></div>
      <div>Se asignarán <strong>${total}</strong> póliza(s):</div>
      <ul class="pl-4 list-disc">${[...grupos.entries()].map(([o, a]) => `<li><strong>${mayusHtml(ownerNombre(o))}</strong>: ${a.length}</li>`).join('')}</ul>
      ${sin ? `<div class="text-amber-900 font-bold">${sin} póliza(s) marcada(s) sin intermediario elegido: se dejan sin asignar.</div>` : ''}</div>
    <label class="flex items-start gap-2 font-bold text-slate-800"><input type="checkbox" name="ok" required class="mt-0.5"> Confirmo la sociedad y el intermediario de cada grupo.</label>
    ${modalBtns('Asignar')}</form>`);
};
FORMS['sa-aprobar'] = fd => conTarea('sa-asignar', async () => {
  const grupos = JSON.parse(String(fd.get('grupos') || '[]')); let asig = 0; const omit = [];
  for (const [owner, ids] of grupos) {
    for (let i = 0; i < ids.length; i += 400) {
      const r = await q(sb.rpc('asignar_polizas', { p_polizas: ids.slice(i, i + 400), p_owner: owner, p_motivo: null }));
      asig += Number((r || {}).asignadas || 0) + Number((r || {}).reasignadas || 0); ((r || {}).omitidas || []).forEach(o => omit.push(o));
    }
  }
  cerrarModal(); ui.sa.sel.clear(); grupos.forEach(([, ids]) => ids.forEach(id => ui.sa.elegido.delete(id)));
  await cargarDatos(); saInvalidar(); if (typeof invalidarVerificacion === 'function') invalidarVerificacion();
  toast(`${asig} póliza(s) asignada(s).${omit.length ? ' Omitidas ' + omit.length + ': ' + omit.slice(0, 2).map(o => o.numero + ' (' + o.motivo + ')').join('; ') : ''}`, omit.length ? 'warning' : 'success');
});

// ---------- Historial, reasignar y deshacer ----------
function saTablaHist() {
  const A = ui.sa;
  const vigente = h => !h.deshecha_en;
  const pol = h => S.polizas.find(p => p.id === h.poliza_id);
  const sonActivas = h => vigente(h) && pol(h) && pol(h).owner_id === h.owner_nuevo;
  const tabla = listaEstandar({
    clave: 'sinasighist', filas: A.hist, idDe: h => h.id, sel: A.hSel, vacio: 'Todavía no hay asignaciones registradas.',
    acciones: nSel => `<button data-act="sa-deshacer" class="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-extrabold" ${nSel ? '' : 'disabled'}>↩ Deshacer las marcadas</button>`,
    cols: [
      { k: 'fecha', l: 'Fecha', orden: h => h.created_at || '', celda: h => `<span class="font-mono">${fmtFecha(String(h.created_at || '').slice(0, 10))}</span>` },
      { k: 'pol', l: 'Póliza', orden: h => h.numero_poliza, celda: h => `<span class="font-mono font-bold">${escapeHtml(h.numero_poliza)}</span>` },
      { k: 'de', l: 'De → A', celda: h => `${h.owner_anterior ? mayusHtml(ownerNombre(h.owner_anterior)) : '<em class="text-slate-500">SIN ASIGNAR</em>'} → <strong>${mayusHtml(ownerNombre(h.owner_nuevo))}</strong>${h.motivo ? `<div class="text-[10px] text-slate-500">${escapeHtml(h.motivo)}</div>` : ''}` },
      { k: 'tipo', l: 'Tipo', orden: h => h.tipo, celda: h => `<span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${h.tipo === 'ASIGNAR' ? 'bg-emerald-100 text-emerald-900' : 'bg-sky-100 text-sky-900'}">${h.tipo === 'ASIGNAR' ? 'Asignación' : 'Reasignación'}</span>` },
      { k: 'quien', l: 'Hecha por', celda: h => mayusHtml(ownerNombre(h.hecha_por)) },
      { k: 'estado', l: 'Estado', celda: h => h.deshecha_en ? `<span class="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">Deshecha ${fmtFecha(String(h.deshecha_en).slice(0, 10))}</span><div class="text-[10px] text-slate-500">${escapeHtml(h.deshecha_motivo || '')}</div>` : (sonActivas(h) ? '<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-bold">Vigente</span>' : '<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">Reemplazada después</span>') },
      { l: 'Acciones', right: true, cls: 'whitespace-nowrap space-x-1', celda: h => sonActivas(h) ? `<button data-act="pol-reasignar" data-id="${h.poliza_id}" class="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-bold">Reasignar</button><button data-act="sa-deshacer" data-id="${h.id}" class="px-2 py-1 rounded-lg bg-amber-100 text-amber-950 text-[11px] font-bold">↩ Deshacer</button>` : '' }
    ]
  });
  return tabla;
}
ACC['sa-deshacer'] = el => {
  const A = ui.sa, ids = el.dataset.id ? [el.dataset.id] : [...A.hSel];
  const filas = A.hist.filter(h => ids.includes(h.id) && !h.deshecha_en);
  if (!filas.length) throw new Error('No hay asignaciones vigentes en la selección.');
  abrirModal('Deshacer asignaciones', `<form data-form="sa-deshacer" class="space-y-3 text-xs"><input type="hidden" name="ids" value="${filas.map(h => h.id).join(',')}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200"><strong>${filas.length}</strong> asignación(es) • Sociedad: ${sociedadTxt()}
      <div class="text-slate-600 mt-1">La póliza vuelve al intermediario anterior (o a «sin asignar»). No se puede deshacer si la póliza ya tiene comisión liquidada: use Reasignar.</div></div>
    <div><label class="block font-bold text-slate-700 mb-1">Motivo * (mínimo 5 caracteres)</label><textarea name="motivo" required minlength="5" rows="2" class="${INPUT}"></textarea></div>
    ${modalBtns('Deshacer')}</form>`, 'max-w-md');
};
FORMS['sa-deshacer'] = fd => conTarea('sa-asignar', async () => {
  const ids = String(fd.get('ids') || '').split(',').filter(Boolean), motivo = String(fd.get('motivo') || '').trim();
  if (motivo.length < 5) throw new Error('Indique un motivo (mínimo 5 caracteres).');
  const r = await q(sb.rpc('deshacer_asignaciones', { p_ids: ids, p_motivo: motivo }));
  const om = (r || {}).omitidas || [];
  cerrarModal(); ui.sa.hSel.clear(); await cargarDatos(); saInvalidar();
  toast(`${(r || {}).deshechas || 0} asignación(es) deshecha(s).${om.length ? ' No se pudieron deshacer ' + om.length + ': ' + om.slice(0, 2).map(o => o.numero + ' (' + o.motivo + ')').join('; ') : ''}`, om.length ? 'warning' : 'success');
});

// Reasignar / asignar una póliza (desde el historial o desde la ficha)
ACC['pol-reasignar'] = el => {
  if (!saPuede()) throw new Error('Solo el administrador de la sociedad asigna pólizas.');
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) throw new Error('Póliza no encontrada.');
  const nueva = !p.owner_id;
  abrirModal(`${nueva ? 'Asignar' : 'Reasignar'} póliza ${p.numero_poliza}`, `<form data-form="pol-reasignar" class="space-y-3 text-xs"><input type="hidden" name="id" value="${p.id}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Sociedad: <strong>${sociedadTxt()}</strong><br>Intermediario actual: <strong>${p.owner_id ? mayusHtml(ownerNombre(p.owner_id)) : 'SIN ASIGNAR'}</strong></div>
    <div><label class="block font-bold text-slate-700 mb-1">Nuevo intermediario *</label><select name="owner" required class="${INPUT}">${saOpcionesOwner('', p.owner_id || '')}</select></div>
    <div><label class="block font-bold text-slate-700 mb-1">Motivo ${nueva ? '(opcional)' : '* (mínimo 5 caracteres)'}</label><textarea name="motivo" ${nueva ? '' : 'required minlength="5"'} rows="2" class="${INPUT}"></textarea></div>
    ${modalBtns(nueva ? 'Asignar' : 'Reasignar')}</form>`, 'max-w-md');
};
FORMS['pol-reasignar'] = fd => conTarea('sa-asignar', async () => {
  const id = String(fd.get('id')), owner = String(fd.get('owner') || ''), motivo = String(fd.get('motivo') || '').trim();
  if (!owner) throw new Error('Elija el intermediario.');
  const p = S.polizas.find(x => x.id === id);
  if (p && p.owner_id && motivo.length < 5) throw new Error('Indique un motivo (mínimo 5 caracteres).');
  const r = await q(sb.rpc('asignar_polizas', { p_polizas: [id], p_owner: owner, p_motivo: motivo || null }));
  const om = (r || {}).omitidas || [];
  cerrarModal(); await cargarDatos(); saInvalidar(); if (typeof invalidarVerificacion === 'function') invalidarVerificacion();
  if (om.length) toast(om[0].motivo, 'warning'); else toast('Póliza asignada a ' + ownerNombre(owner) + '.');
});
