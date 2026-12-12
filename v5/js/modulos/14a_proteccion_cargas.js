// =========================================================================
// v5.0.0-a13 — ETAPA 0: PROTECCIÓN DE CARGAS (solo pantalla; no toca la base)
// · Confirmación obligatoria de sociedad activa e intermediario destino antes de cada carga.
// · Destino recordado por sociedad tras refrescar (se vuelve a confirmar igual).
// · Cuadro de resultado al cargar asegurados.
// · Casillas y aprobación masiva en las bandejas de la conciliación de comisiones.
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
envolver('conc-aplicar', async () => {
  const c = ui.concil; if (!c) return false;
  const n = c.items.filter(i => (i.estado === 'LISTO' && !c.excl.has(i.recibo)) || (i.estado === 'MULTIPOLIZA' && c.multiSel && c.multiSel.has(i.recibo))).length;
  return (await confirmarCarga({ tipo: 'Pagos del Cajero Virtual', archivo: c.archivo, resumen: [['Recibos a aplicar', n]] })) ? {} : false;
}, async () => { await auditarYMostrar(); });
envolver('ccom-guardar', async el => {
  const cc = ui.concCom; if (!cc) return false;
  const cierra = el.dataset.e === 'CERRADA';
  return (await confirmarCarga({ tipo: cierra ? 'Cierre de conciliación de comisiones' : 'Borrador de conciliación de comisiones', archivo: cc.archivo, resumen: [['Período', cc.periodo || '—'], ['Registros', cc.items.length]] })) ? {} : false;
}, async (_, el) => { if (el.dataset.e === 'CERRADA') await auditarYMostrar(); });

// ---------- Aprobación masiva en la conciliación de comisiones ----------
ui.ccSel = ui.ccSel || new Set();
const CC_MASIVA = { DEDUCCION_PROPUESTA: 'CONFIRMADO', POSIBLE_COBRO_DOBLE: 'OMITIDO', COBRO_SIN_PERIODO: 'OMITIDO', DEDUCCION_CANCELACION: 'CANCELACION_REVISADA' };
const ccSeleccionable = it => it.estadoResolucion === 'PENDIENTE' && (!!CC_MASIVA[it.escenario] || (it.escenario === 'DIFERENCIA_MONTO' && it.pagosPol && it.pagosPol.length > 0));
function ccFiltrados() {
  const cc = ui.concCom, sub = cc.subTab || 'TODOS', mon = F('ccMon', 'TODAS'), qt = normalizeTextKey(F('ccQ'));
  return (sub === 'TODOS' ? cc.items : sub === 'REVISAR_DED' ? cc.items.filter(x => ['POSIBLE_COBRO_DOBLE', 'COBRO_SIN_PERIODO'].includes(x.escenario)) : cc.items.filter(x => x.escenario === sub))
    .filter(x => (mon === 'TODAS' || x.moneda === mon) && (!qt || normalizeTextKey(x.numeroPoliza + ' ' + (x.aseguradoReportado || '')).includes(qt)));
}
function ccSeleccion() { const cc = ui.concCom; return cc ? cc.items.filter(x => ui.ccSel.has(x.key) && ccSeleccionable(x)) : []; }
function ccCasilla(it) { return ccSeleccionable(it) ? `<input type="checkbox" data-act="ccom-sel" data-k="${escapeHtml(it.key)}" ${ui.ccSel.has(it.key) ? 'checked' : ''}>` : ''; }
function ccCasillaTodos(filtrados) { const s = filtrados.filter(ccSeleccionable); return s.length ? `<input type="checkbox" data-act="ccom-sel-todos" ${s.every(x => ui.ccSel.has(x.key)) ? 'checked' : ''} title="Marcar todas las pendientes de esta bandeja">` : ''; }
function ccBarraMasiva(filtrados) {
  const total = filtrados.filter(ccSeleccionable).length; if (!total) return '';
  const sel = ccSeleccion(), nProp = sel.filter(x => x.escenario === 'DEDUCCION_PROPUESTA').length;
  return `<div class="bg-slate-900 text-white rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs"><span class="font-extrabold">☑ ${sel.length} seleccionada(s) de ${total} pendientes en esta bandeja</span>
    <button data-act="ccom-aprobar-sel" ${sel.length && !ocupado('ccom-masiva') ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl bg-emerald-600 font-extrabold disabled:opacity-40">✓ Aprobar / confirmar seleccionadas</button>
    ${nProp ? `<button data-act="ccom-descartar-sel" class="px-3 py-1.5 rounded-xl bg-white text-slate-800 font-extrabold">Descartar propuestas seleccionadas (${nProp})</button>` : ''}
    <button data-act="ccom-sel-limpiar" class="px-3 py-1.5 rounded-xl border border-slate-500 font-bold">Limpiar</button></div>`;
}
ACC['ccom-sel'] = el => { if (el.checked) ui.ccSel.add(el.dataset.k); else ui.ccSel.delete(el.dataset.k); render(); };
ACC['ccom-sel-todos'] = el => { ccFiltrados().filter(ccSeleccionable).forEach(x => { if (el.checked) ui.ccSel.add(x.key); else ui.ccSel.delete(x.key); }); render(); };
ACC['ccom-sel-limpiar'] = () => { ui.ccSel.clear(); render(); };
(function () { const t = ACC['ccom-tab']; ACC['ccom-tab'] = el => { ui.ccSel.clear(); t(el); }; })();
function sumaPorMoneda(l, f) { const s = { CRC: 0, USD: 0 }; l.forEach(x => { s[x.moneda === 'USD' ? 'USD' : 'CRC'] = roundMoney(s[x.moneda === 'USD' ? 'USD' : 'CRC'] + Number(f(x) || 0)); }); return s; }
ACC['ccom-aprobar-sel'] = async () => {
  const sel = ccSeleccion(); if (!sel.length) return;
  const dif = sel.filter(x => x.escenario === 'DIFERENCIA_MONTO'), resto = sel.filter(x => x.escenario !== 'DIFERENCIA_MONTO');
  const m = sumaPorMoneda(dif, x => x.pagoReintNeto);
  const ok = await confirmarAccion({
    titulo: 'Aprobar seleccionadas', boton: `Aprobar ${sel.length}`,
    filas: [['Sociedad activa', sociedadTxt()], ['Propuestas de deducción a confirmar', sel.filter(x => x.escenario === 'DEDUCCION_PROPUESTA').length], ['Cobros / deducciones marcados como revisados', resto.filter(x => x.escenario !== 'DEDUCCION_PROPUESTA').length],
      ['Diferencias de monto: la comisión pasa al monto del INS', dif.length ? `${dif.length} (${fmtMonto(m.CRC, 'CRC')}${m.USD ? ' • ' + fmtMonto(m.USD, 'USD') : ''})` : '0']],
    avisos: dif.length ? ['Las diferencias de monto modifican la comisión de los pagos en la base y no se deshacen desde aquí.'] : [], check: 'Revisé la selección y quiero aprobarla.'
  });
  if (!ok) return;
  await conTarea('ccom-masiva', async () => {
    let bien = 0, mal = 0;
    for (const it of sel) {
      try {
        if (it.escenario === 'DIFERENCIA_MONTO') { await aprobarComisionConciliada(it.pagosPol[0].id, it.pagoReintNeto); it.comSistema = it.pagoReintNeto; it.diferencia = 0; it.estadoResolucion = 'APROBADO'; }
        else it.estadoResolucion = CC_MASIVA[it.escenario];
        ui.ccSel.delete(it.key); bien++;
      } catch (e) { mal++; }
    }
    toast(`${bien} registro(s) aprobados${mal ? `, ${mal} con error (siguen seleccionados)` : ''}.`, mal ? 'warning' : 'success');
  });
};
ACC['ccom-descartar-sel'] = () => {
  const l = ccSeleccion().filter(x => x.escenario === 'DEDUCCION_PROPUESTA'); l.forEach(x => { x.estadoResolucion = 'DESCARTADO'; ui.ccSel.delete(x.key); });
  render(); toast(`${l.length} propuesta(s) descartadas.`, 'info');
};
TAREA_ETQ['ccom-masiva'] = 'Aprobando seleccionadas';
