// =========================================================================
// v5.0.0-a13 — ETAPA 0: PROTECCIÓN DE CARGAS (solo pantalla; no toca la base)
// · Confirmación obligatoria de sociedad activa e intermediario destino antes de cada carga.
// · Destino recordado por sociedad tras refrescar (se vuelve a confirmar igual).
// · Cuadro de resultado al cargar asegurados.
// · (a15) Las casillas y la aprobación masiva de comisiones pasaron a 07_conciliacion_comisiones.js.
// · Auditoría posterior a cada carga (dueño, sociedad, duplicados, solapes, huérfanos).
// Se carga DESPUÉS de los demás módulos: envuelve las acciones existentes sin reescribirlas.
// =========================================================================
const PREF_DESTINO = 'destinoCarga';
const PREF_ULTIMA = 'ultimaCargaConfirmada';
function destinoGuardado() { const d = loadPrefs()[PREF_DESTINO] || {}; return S.sociedadId ? d[S.sociedadId] : undefined; }
function recordarDestino(ownerId) { if (!S.sociedadId) return; savePrefs({ [PREF_DESTINO]: { ...(loadPrefs()[PREF_DESTINO] || {}), [S.sociedadId]: ownerId } }); }
function destinoGuardadoValido() {
  const d = destinoGuardado();
  if (d === SIN_ASIGNAR) return d;
  return d && getOwners().some(o => o.id === d) ? d : undefined;
}

// ---------- Confirmación genérica (devuelve Promise<boolean>) ----------
let _confirmRes = null;
function _resolverConfirmacion(v) { if (_confirmRes) { const r = _confirmRes; _confirmRes = null; r(v); } }
function confirmarAccion({ titulo, filas = [], avisos = [], check = 'Confirmo que los datos de arriba son correctos.', boton = 'Continuar', color = 'bg-emerald-700' }) {
  return new Promise(res => {
    _resolverConfirmacion(false); _confirmRes = res;
    abrirModal(titulo, `<div class="space-y-3 text-xs">
      <table class="w-full">${filas.map(([k, v]) => `<tr class="border-b border-slate-100"><td class="py-1.5 pr-3 text-slate-500 font-bold align-top whitespace-nowrap">${escapeHtml(k)}</td><td class="py-1.5 font-extrabold text-slate-900">${v}</td></tr>`).join('')}</table>
      ${avisos.map(a => `<div class="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 font-bold">⚠️ ${escapeHtml(a)}</div>`).join('')}
      <label class="flex items-start gap-2 font-bold text-slate-800"><input type="checkbox" data-act="dest-chk" class="mt-0.5"> <span>${escapeHtml(check)}</span></label>
      <div class="flex justify-end gap-2 pt-1"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Cancelar</button><button id="dest-ok-btn" data-act="dest-ok" disabled class="px-4 py-2 rounded-xl ${color} text-white text-xs font-extrabold disabled:opacity-40">${escapeHtml(boton)}</button></div></div>`, 'max-w-lg');
  });
}
ACC['dest-chk'] = el => { const b = document.getElementById('dest-ok-btn'); if (b) b.disabled = !el.checked; };
ACC['dest-ok'] = () => { _resolverConfirmacion(true); cerrarModal(); };
(function () { const cm = ACC['cerrar-modal']; ACC['cerrar-modal'] = () => { _resolverConfirmacion(false); cm(); }; })();

const sociedadTxt = () => { const s = S.sociedad || {}; return `${escapeHtml(s.nombre || '—')}${s.codigo_sugese ? ` <span class="font-mono text-[11px] text-slate-500">(${escapeHtml(s.codigo_sugese)})</span>` : ''}`; };
const destinoTxt = id => id === SIN_ASIGNAR ? 'SIN ASIGNAR (bandeja para asignar después)' : (id ? mayus(ownerNombre(id)) : '—');

// Confirmación de carga: sociedad activa + intermediario destino. Bloquea si el destino es de otra sociedad.
async function confirmarCarga({ tipo, archivo, ownerId, resumen = [] }) {
  const dueno = ownerId && ownerId !== SIN_ASIGNAR ? S.cat.perfiles.find(x => x.id === ownerId) : null;
  if (dueno && dueno.sociedad_id !== S.sociedadId) throw new Error(`El intermediario destino (${mayus(dueno.nombre)}) no pertenece a la sociedad activa. Cambie de sociedad o de intermediario antes de cargar.`);
  const ult = loadPrefs()[PREF_ULTIMA] || null, avisos = [];
  if (ult && ult.sociedadId && ult.sociedadId !== S.sociedadId) avisos.push(`La carga anterior fue a otra sociedad (${ult.sociedadNombre || '—'}). Verifique que esta sea la correcta.`);
  else if (ult && ult.sociedadId === S.sociedadId && ult.ownerId && ownerId && ult.ownerId !== ownerId) avisos.push(`La carga anterior fue al intermediario ${destinoTxt(ult.ownerId)}; esta va a ${destinoTxt(ownerId)}.`);
  if (ownerId === SIN_ASIGNAR) avisos.push('Lo nuevo quedará SIN ASIGNAR hasta que lo reparta.');
  const ok = await confirmarAccion({
    titulo: `Confirmar destino — ${tipo}`,
    filas: [['Sociedad activa', sociedadTxt()], ...(ownerId !== undefined ? [['Intermediario destino', escapeHtml(destinoTxt(ownerId))]] : []), ...(archivo ? [['Archivo', escapeHtml(archivo)]] : []), ...resumen.map(([k, v]) => [k, escapeHtml(String(v))])],
    avisos, check: 'Confirmo que la sociedad y el intermediario son los correctos.', boton: 'Cargar'
  });
  if (ok) savePrefs({ [PREF_ULTIMA]: { sociedadId: S.sociedadId, sociedadNombre: (S.sociedad || {}).nombre || '', ownerId: ownerId || null, fecha: getTodayISO() } });
  return ok;
}

// ---------- Auditoría posterior a la carga (consulta fija, solo lectura) ----------
async function auditarSociedad() {
  const sid = S.sociedadId; if (!sid) throw new Error('No hay sociedad activa.');
  const por = x => x.eq('sociedad_id', sid);
  const [pol, cli, rec, pag] = await Promise.all([
    fetchAll('polizas', por, 'id,numero_poliza,owner_id,cliente_id,sociedad_id'),
    fetchAll('clientes', por, 'id,owner_id,cedula,nombre,sociedad_id'),
    fetchAll('recibos', x => por(x).neq('estado_cobro', 'ANULADO'), 'id,poliza_id,vigencia_desde,vigencia_hasta,sociedad_id'),
    fetchAll('pagos', por, 'id,poliza_id,sociedad_id')
  ]);
  const perf = new Map(S.cat.perfiles.map(p => [p.id, p]));
  const res = [];
  const add = (grupo, titulo, lista, nivel = 'alerta') => res.push({ grupo, titulo, n: lista.length, nivel: lista.length ? nivel : 'ok', ejemplos: lista.slice(0, 5) });
  const polId = new Map(pol.map(p => [p.id, p])), cliId = new Map(cli.map(c => [c.id, c]));
  const ownerMalo = o => o.owner_id && (!perf.get(o.owner_id) || perf.get(o.owner_id).sociedad_id !== sid);
  // Dueño
  add('Dueño', 'Pólizas con intermediario de otra sociedad', pol.filter(ownerMalo).map(p => p.numero_poliza));
  add('Dueño', 'Asegurados con intermediario de otra sociedad', cli.filter(ownerMalo).map(c => `${c.cedula} ${c.nombre || ''}`));
  add('Dueño', 'Pólizas sin asignar (informativo)', pol.filter(p => !p.owner_id).map(p => p.numero_poliza), 'info');
  // Sociedad
  add('Sociedad', 'Pólizas cuyo asegurado es de otra sociedad', pol.filter(p => cliId.get(p.cliente_id) && cliId.get(p.cliente_id).sociedad_id !== p.sociedad_id).map(p => p.numero_poliza));
  add('Sociedad', 'Recibos o pagos de una póliza de otra sociedad', [...rec, ...pag].filter(x => polId.get(x.poliza_id) && polId.get(x.poliza_id).sociedad_id !== x.sociedad_id).map(x => x.id));
  // Duplicados
  const cuenta = (lista, kf) => { const m = new Map(); lista.forEach(x => { const k = kf(x); if (!k) return; m.set(k, (m.get(k) || 0) + 1); }); return [...m].filter(([, n]) => n > 1).map(([k, n]) => `${k} ×${n}`); };
  add('Duplicados', 'Número de póliza repetido', cuenta(pol, p => p.numero_poliza));
  add('Duplicados', 'Misma póliza (14 primeros caracteres) con más de un registro', cuenta(pol, p => prefijoPoliza(p.numero_poliza)));
  const cedOwners = new Map(); cli.forEach(c => { if (!c.cedula) return; if (!cedOwners.has(c.cedula)) cedOwners.set(c.cedula, new Set()); cedOwners.get(c.cedula).add(c.owner_id || '—'); });
  add('Duplicados', 'Asegurado en más de una cartera (informativo)', [...cedOwners].filter(([, s]) => s.size > 1).map(([k, s]) => `${k} en ${s.size} carteras`), 'info');
  // Solapes de recibos de una misma póliza
  const porPol = new Map(); rec.forEach(r => { if (!porPol.has(r.poliza_id)) porPol.set(r.poliza_id, []); porPol.get(r.poliza_id).push(r); });
  const solapes = [];
  porPol.forEach((l, pid) => { l.sort((a, b) => String(a.vigencia_desde).localeCompare(String(b.vigencia_desde))); for (let i = 1; i < l.length; i++) if (l[i].vigencia_desde < l[i - 1].vigencia_hasta) { solapes.push(`${(polId.get(pid) || {}).numero_poliza || pid}: ${fmtFecha(l[i].vigencia_desde)} solapa con ${fmtFecha(l[i - 1].vigencia_desde)}–${fmtFecha(l[i - 1].vigencia_hasta)}`); break; } });
  add('Solapes', 'Pólizas con recibos de vigencia solapada', solapes);
  // Huérfanos
  add('Huérfanos', 'Pólizas sin asegurado', pol.filter(p => !cliId.has(p.cliente_id)).map(p => p.numero_poliza));
  add('Huérfanos', 'Recibos sin póliza', rec.filter(r => !polId.has(r.poliza_id)).map(r => r.id));
  add('Huérfanos', 'Pagos sin póliza', pag.filter(x => x.poliza_id && !polId.has(x.poliza_id)).map(x => x.id));
  const conPol = new Set(pol.map(p => p.cliente_id));
  add('Huérfanos', 'Asegurados sin pólizas (informativo; normal si aún no carga las pólizas)', cli.filter(c => !conPol.has(c.id)).map(c => `${c.cedula} ${c.nombre || ''}`), 'info');
  return { fecha: new Date(), totales: { polizas: pol.length, asegurados: cli.length, recibos: rec.length, pagos: pag.length }, res };
}
const hayAlertas = a => a.res.some(r => r.nivel === 'alerta');
function auditoriaHtml(a) {
  const col = { ok: 'bg-emerald-50 text-emerald-900', alerta: 'bg-rose-50 text-rose-900', info: 'bg-slate-50 text-slate-700' }, ico = { ok: '✅', alerta: '🚨', info: 'ℹ️' };
  return `<div class="space-y-2 text-xs"><div class="font-extrabold ${hayAlertas(a) ? 'text-rose-800' : 'text-emerald-800'}">${hayAlertas(a) ? '🚨 La auditoría encontró hallazgos' : '✅ Auditoría sin hallazgos'} — ${a.totales.polizas} pólizas, ${a.totales.asegurados} asegurados, ${a.totales.recibos} recibos, ${a.totales.pagos} pagos</div>
    <div class="max-h-72 overflow-auto border border-slate-200 rounded-xl divide-y divide-slate-100">${a.res.map(r => `<div class="px-3 py-1.5 ${col[r.nivel]}"><div class="flex justify-between gap-3"><span>${ico[r.nivel]} <strong>${r.grupo}</strong> — ${escapeHtml(r.titulo)}</span><strong class="tabular-nums">${r.n}</strong></div>${r.n && r.nivel !== 'ok' ? `<div class="font-mono text-[10px] opacity-80">${r.ejemplos.map(escapeHtml).join(' • ')}${r.n > r.ejemplos.length ? ' …' : ''}</div>` : ''}</div>`).join('')}</div></div>`;
}
async function auditarYMostrar({ siempreModal = false } = {}) {
  try {
    const a = await auditarSociedad();
    if (siempreModal || hayAlertas(a)) abrirModal('Auditoría posterior a la carga', `${auditoriaHtml(a)}<div class="flex justify-end pt-3"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold">Entendido</button></div>`, 'max-w-2xl');
    else toast('Auditoría posterior a la carga: sin hallazgos.', 'success');
    return a;
  } catch (e) { toast('No se pudo correr la auditoría: ' + errMsg(e), 'error'); return null; }
}
ACC['auditar-carga'] = () => conTarea('auditoria', () => auditarYMostrar({ siempreModal: true }));
TAREA_ETQ.auditoria = 'Auditando la base';

// ---------- Envoltura de las acciones de carga ----------
function envolver(nombre, antes, despues) {
  const orig = ACC[nombre]; if (!orig) return;
  ACC[nombre] = async (el, e) => {
    const ctx = await antes(el); if (ctx === false) return;
    const r = await orig(el, e);
    if (despues) await despues(ctx, el);
    return r;
  };
}
// Destino recordado tras refrescar + guardar al cambiarlo
(function () {
  const ownerOrig = ownerCaptura;
  ownerCaptura = function () {
    if (esAdmin() && (ui.capOwner === undefined || ui.capOwner === null)) { const g = destinoGuardadoValido(); if (g) ui.capOwner = g; }
    return ownerOrig();
  };
  const ch = CAMBIOS['cap-owner']; CAMBIOS['cap-owner'] = el => { ch(el); recordarDestino(el.value); };
})();

function motivosOmitidas(plan) { const m = new Map(); plan.omitidas.forEach(o => { const k = String(o.motivo).replace(/\(.*$/, '').trim(); m.set(k, (m.get(k) || 0) + 1); }); return [...m]; }
function modalCuadroAsegurados(c, auditoria) {
  const fila = (k, v, col = '') => `<tr class="border-b border-slate-100"><td class="py-1.5">${k}</td><td class="py-1.5 text-right font-black tabular-nums ${col}">${v}</td></tr>`;
  abrirModal('Resultado de la carga de asegurados', `<div class="space-y-3 text-xs">
    <p class="text-slate-600">${escapeHtml(c.archivo)} → <strong>${sociedadTxt()}</strong> • ${escapeHtml(destinoTxt(c.owner))}</p>
    <table class="w-full">${fila('Asegurados nuevos esperados', c.esperados)}${fila('Asegurados nuevos creados (verificados en pantalla)', c.creados, c.creados === c.esperados ? 'text-emerald-700' : 'text-rose-700')}${fila('Asegurados reutilizados (ya existían en el destino)', c.reutilizados)}${fila('Excluidos por usted (casilla desmarcada)', c.excluidos)}${fila('Filas omitidas', c.omitidas.reduce((a, [, n]) => a + n, 0), c.omitidas.length ? 'text-amber-700' : '')}</table>
    ${c.omitidas.length ? `<div><div class="font-bold text-amber-900">Motivos de omisión</div><ul class="list-disc pl-5 text-[11px]">${c.omitidas.map(([m, n]) => `<li>${n} × ${escapeHtml(m)}</li>`).join('')}</ul></div>` : ''}
    ${c.creados !== c.esperados ? '<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 font-bold">🚨 Los creados no coinciden con lo esperado: no siga cargando y avise antes de continuar.</div>' : ''}
    ${auditoria ? auditoriaHtml(auditoria) : ''}
    <div class="flex justify-end"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Entendido</button></div></div>`, 'max-w-2xl');
}
envolver('cap-aplicar-cli', async () => {
  const c = ui.cap; if (!c) return false;
  const owner = ownerCaptura(), plan = planificarImportacion(filasCaptura(), owner, !!c.reasignar);
  const claves = new Set([...plan.nuevas, ...plan.actualizadas].map(f => `${f._ownerFinal}|${f.cliente.cedula}`));
  const esp = [...plan.clientesNuevos.keys()];
  const ok = await confirmarCarga({ tipo: 'Asegurados', archivo: c.archivo, ownerId: owner, resumen: [['Asegurados nuevos a crear', esp.length], ['Asegurados que ya existen', Math.max(0, claves.size - esp.length)], ['Filas omitidas', plan.omitidas.length]] });
  if (!ok) return false;
  return { owner, esp, archivo: c.archivo, reutilizados: Math.max(0, claves.size - esp.length), excluidos: c.exCli.size, omitidas: motivosOmitidas(plan) };
}, async ctx => {
  const creados = ctx.esp.filter(k => { const [o, ced] = k.split('|'); return S.clientes.some(x => String(x.owner_id) === o && x.cedula === ced); }).length;
  const aud = await auditarSociedad().catch(() => null);
  modalCuadroAsegurados({ archivo: ctx.archivo, owner: ctx.owner, esperados: ctx.esp.length, creados, reutilizados: ctx.reutilizados, excluidos: ctx.excluidos, omitidas: ctx.omitidas }, aud);
});
envolver('cap-aplicar', async () => {
  const c = ui.cap; if (!c) return false;
  const owner = ownerCaptura(), plan = planificarImportacion(filasCaptura(), owner, !!c.reasignar);
  const ok = await confirmarCarga({ tipo: 'Pólizas', archivo: c.archivo, ownerId: owner, resumen: [['Pólizas nuevas', plan.nuevas.length], ['Pólizas que se actualizan', plan.actualizadas.length], ['Asegurados nuevos', plan.clientesNuevos.size]] });
  return ok ? { owner } : false;
}, async () => { await auditarYMostrar(); });
// (a15) La conciliación de comisiones ahora vive en la base: su confirmación, casillas y aprobación masiva están en 07_conciliacion_comisiones.js.
