// =========================================================================
// v5.0.0-a3 — FASE 4: REGISTRO DE CARGAS Y CONFIRMACIÓN DE RECIBOS
// · Cada archivo deja una huella (SHA-256). Un archivo idéntico no se vuelve a cargar.
// · Cada línea de vencimientos confirma su recibo «al cobro» (función aplicar_vencimientos_recibos).
// · Una línea ya cargada se omite; solo entran las nuevas.
// =========================================================================
const RESULTADO_CARGA_ETQ = {
  CONFIRMADO: 'Recibo confirmado al cobro', DIFERENCIA_MONTO: 'Confirmado, monto distinto (revisar)',
  YA_PAGADO: 'El recibo ya estaba pagado', YA_CARGADA: 'Línea ya cargada antes (omitida)',
  CREADO: 'Recibo nuevo creado (provisional)', FECHA_AJUSTADA: 'Confirmado con la fecha del INS (la del sistema se ajustó)', MONTO_ACTUALIZADO: 'Confirmado con el monto del INS (distinto del esperado)', RENOVADA: 'Póliza renovada: contrato extendido 12 meses y recibo confirmado', FECHA_DISTINTA: 'La fecha no coincide con ningún recibo (revisar)',
  SIN_POLIZA: 'Póliza no registrada en la cartera'
};
async function huellaArchivo(file) {
  const buf = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
// Devuelve las cargas previas con esas huellas: Map(hash → fila de cargas_archivo)
async function cargasPrevias(hashes) {
  if (!hashes.length || !S.sociedadId) return new Map();
  try {
    const filas = await q(sb.from('cargas_archivo').select('id,tipo,nombre_archivo,hash_contenido,created_at,filas,nuevas,ya_cargadas').eq('sociedad_id', S.sociedadId).in('hash_contenido', hashes));
    return new Map(filas.map(r => [r.hash_contenido, r]));
  } catch (_) { return new Map(); } // si la tabla aún no es accesible, no se bloquea la carga
}
// Registra cada archivo y aplica sus líneas sobre los recibos. archivos: [{ nombre, hash, tipo, periodo }]
async function confirmarRecibosVencimientos(archivos, filas) {
  const polPorNum = new Map(S.polizas.filter(p => p.sociedad_id === S.sociedadId).map(p => [p.numero_poliza, p]));
  const total = { conteo: {}, revisar: [], archivos: [] };
  for (const [i, a] of archivos.entries()) {
    progreso(`Confirmando recibos: ${a.nombre}`, i, archivos.length);
    const lineas = filas.filter(f => f._hash === a.hash && polPorNum.has(f.numeroPoliza) && f.fechaVencimiento).map(f => ({
      poliza_id: polPorNum.get(f.numeroPoliza).id, fecha: f.fechaVencimiento, monto: f.prima || null,
      fecha_limite: f.fechaLimitePago || null, cuota: f.numeroCuota || null, referencia: `${f.numeroPoliza}|${f.fechaVencimiento}`, numero_poliza: f.numeroPoliza
    }));
    const fuera = filas.filter(f => f._hash === a.hash && !polPorNum.has(f.numeroPoliza)).length;
    const [carga] = await q(sb.from('cargas_archivo').insert([{ sociedad_id: S.sociedadId, tipo: a.tipo, nombre_archivo: a.nombre, hash_contenido: a.hash, periodo: a.periodo || null, filas: filas.filter(f => f._hash === a.hash).length, usuario_id: S.perfil.id }]).select());
    const r = lineas.length ? await q(sb.rpc('aplicar_vencimientos_recibos', { p_carga_id: carga.id, p_fuente: a.tipo, p_lineas: lineas })) : { conteo: {}, revisar: [] };
    Object.entries(r.conteo || {}).forEach(([k, n]) => { total.conteo[k] = (total.conteo[k] || 0) + n; });
    if (fuera) total.conteo.SIN_POLIZA = (total.conteo.SIN_POLIZA || 0) + fuera;
    (r.revisar || []).forEach(x => { const p = S.polizas.find(y => y.id === x.poliza_id); total.revisar.push({ ...x, numero_poliza: p ? p.numero_poliza : '—', archivo: a.nombre }); });
    total.archivos.push(a.nombre);
  }
  progreso(null);
  // refrescar recibos en memoria
  try { S.recibos = await fetchAll('recibos', x => x.eq('sociedad_id', S.sociedadId).neq('estado_cobro', 'ANULADO')); rebuildIndexes(); } catch (_) {}
  return total;
}
function modalResultadoCarga(t) {
  const orden = ['CONFIRMADO', 'FECHA_AJUSTADA', 'MONTO_ACTUALIZADO', 'RENOVADA', 'DIFERENCIA_MONTO', 'CREADO', 'YA_PAGADO', 'FECHA_DISTINTA', 'YA_CARGADA', 'SIN_POLIZA'];
  const filasConteo = orden.filter(k => t.conteo[k]).map(k => `<tr><td class="py-1">${RESULTADO_CARGA_ETQ[k]}</td><td class="text-right font-bold tabular-nums">${t.conteo[k]}</td></tr>`).join('');
  const rev = t.revisar.filter(x => x.resultado !== 'SIN_POLIZA');
  abrirModal('Resultado de la carga', `<div class="space-y-3 text-xs">
    <p>${t.archivos.map(escapeHtml).join(' + ')}</p>
    <table class="w-full">${filasConteo || '<tr><td>Sin líneas para aplicar.</td></tr>'}</table>
    ${rev.length ? `<div class="font-bold text-amber-900">Para revisar (${rev.length})</div><div class="max-h-64 overflow-auto border border-slate-200 rounded-xl"><table class="w-full text-[11px]"><thead class="bg-slate-100 sticky top-0"><tr><th class="px-2 py-1 text-left">Póliza</th><th class="text-left">Fecha</th><th class="text-left">Resultado</th><th class="text-right px-2">Archivo / esperado</th></tr></thead><tbody>${rev.map(x => `<tr class="border-t border-slate-100"><td class="px-2 py-1 font-mono">${escapeHtml(x.numero_poliza)}</td><td>${fmtFecha(x.fecha)}</td><td>${RESULTADO_CARGA_ETQ[x.resultado] || x.resultado}${x.recibo_que_cubre ? `<div class="text-slate-500">Recibo existente: ${escapeHtml(x.recibo_que_cubre)}</div>` : ''}</td><td class="text-right px-2 tabular-nums">${x.monto_archivo ?? '—'}${x.monto_esperado != null ? ` / ${x.monto_esperado}` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="flex justify-end"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Entendido</button></div></div>`);
}
