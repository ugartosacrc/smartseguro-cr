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
  POLIZA_INACTIVA: 'Póliza inactiva en la cartera: el INS la lista y no se creó ningún recibo (revisar)',
  CORTO_PLAZO_REVISAR: 'Póliza de corto plazo sin recibo para esa fecha: no se renovó ni se creó recibo (revisar)',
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
// Registra cada archivo y aplica sus líneas sobre los recibos. archivos: [{ nombre, hash, tipo, periodo, reenvio_de? }]
// v5.0.0-a16 (Etapa 4): un archivo con `reenvio_de` va por aplicar_reenvio_vencimientos (compara línea por línea;
// lo no protegido se aplica solo y lo demás queda en la bandeja «Reenvíos»). Cada archivo se procesa por separado
// y deja su propia fila en el cuadro de resultado; un error en uno no detiene a los demás.
const REENVIO_ETQ = { IGUAL: 'Sin cambios', CAMBIO_AUTO: 'Cambios aplicados solos', CAMBIO_REVISAR: 'Cambios que esperan su revisión (bandeja Reenvíos)', NUEVA: 'Líneas nuevas', DESAPARECIDA: 'No están en el reenvío — revisar' };
async function confirmarRecibosVencimientos(archivos, filas) {
  const polPorNum = new Map(S.polizas.filter(p => p.sociedad_id === S.sociedadId).map(p => [p.numero_poliza, p]));
  const total = { conteo: {}, revisar: [], archivos: [], porArchivo: [] };
  const sumar = (r) => {
    Object.entries(r.conteo || {}).forEach(([k, n]) => { total.conteo[k] = (total.conteo[k] || 0) + n; });
    (r.revisar || []).forEach(x => { const p = S.polizas.find(y => y.id === x.poliza_id); total.revisar.push({ ...x, numero_poliza: p ? p.numero_poliza : '—', archivo: a_actual }); });
  };
  let a_actual = '';
  for (const [i, a] of archivos.entries()) {
    progreso(`Confirmando recibos: ${a.nombre}`, i, archivos.length);
    a_actual = a.nombre;
    const item = { nombre: a.nombre, tipo: a.tipo, periodo: a.periodo, reenvio: !!a.reenvio_de, lineas: 0 };
    try {
      const reenv = !!a.reenvio_de;
      const lineas = filas.filter(f => f._hash === a.hash && polPorNum.has(f.numeroPoliza) && f.fechaVencimiento).map(f => ({
        poliza_id: polPorNum.get(f.numeroPoliza).id, fecha: f.fechaVencimiento, monto: f.prima || null,
        fecha_limite: f.fechaLimitePago || null, cuota: f.numeroCuota || null, referencia: `${f.numeroPoliza}|${f.fechaVencimiento}`, numero_poliza: f.numeroPoliza,
        ...(reenv ? { forma_pago: f.formaPago || null, poliza_referencia: f.referencia || null } : {})
      }));
      item.lineas = lineas.length;
      const fuera = filas.filter(f => f._hash === a.hash && !polPorNum.has(f.numeroPoliza)).length;
      const reg = { sociedad_id: S.sociedadId, tipo: a.tipo, nombre_archivo: a.nombre, hash_contenido: a.hash, periodo: a.periodo || null, filas: filas.filter(f => f._hash === a.hash).length, usuario_id: S.perfil.id };
      if (reenv) reg.reenvio_de = a.reenvio_de;
      { const ctlA = (typeof ui !== 'undefined' && ui.cap && ui.cap.control) ? ui.cap.control.archivos.find(x => x.nombre === a.nombre) : null; if (ctlA && ctlA.completo) reg.listado_completo = true; } // v3.32: solo se envía si se marcó (la columna es nueva)
      const [carga] = await q(sb.from('cargas_archivo').insert([reg]).select());
      let r = { conteo: {}, revisar: [] };
      if (lineas.length) {
        if (reenv) {
          const rr = await q(sb.rpc('aplicar_reenvio_vencimientos', { p_carga_id: carga.id, p_fuente: a.tipo, p_lineas: lineas }));
          item.reenvio_conteo = rr.conteo || {};
          r = rr.nuevas || { conteo: {}, revisar: [] };
        } else r = await q(sb.rpc('aplicar_vencimientos_recibos', { p_carga_id: carga.id, p_fuente: a.tipo, p_lineas: lineas }));
      }
      sumar(r);
      if (fuera) total.conteo.SIN_POLIZA = (total.conteo.SIN_POLIZA || 0) + fuera;
      item.conteo = r.conteo || {};
      total.archivos.push(a.nombre);
    } catch (e) { item.error = errMsg(e); }
    total.porArchivo.push(item);
  }
  progreso(null);
  // refrescar recibos en memoria (y la verificación, que depende de ellos)
  try { S.recibos = await fetchAll('recibos', x => x.eq('sociedad_id', S.sociedadId).neq('estado_cobro', 'ANULADO')); rebuildIndexes(); } catch (_) {}
  if (typeof invalidarVerificacion === 'function') invalidarVerificacion();
  if (typeof invalidarReenvios === 'function') invalidarReenvios();
  return total;
}
function modalResultadoCarga(t) {
  const orden = ['CONFIRMADO', 'FECHA_AJUSTADA', 'MONTO_ACTUALIZADO', 'RENOVADA', 'DIFERENCIA_MONTO', 'CREADO', 'YA_PAGADO', 'FECHA_DISTINTA', 'POLIZA_INACTIVA', 'CORTO_PLAZO_REVISAR', 'YA_CARGADA', 'SIN_POLIZA'];
  const filasConteo = orden.filter(k => t.conteo[k]).map(k => `<tr><td class="py-1">${RESULTADO_CARGA_ETQ[k]}</td><td class="text-right font-bold tabular-nums">${t.conteo[k]}</td></tr>`).join('');
  const rev = t.revisar.filter(x => x.resultado !== 'SIN_POLIZA');
  abrirModal('Resultado de la carga', `<div class="space-y-3 text-xs">
    <p>${t.archivos.map(escapeHtml).join(' + ')}</p>
    ${(t.porArchivo || []).length > 1 || (t.porArchivo || []).some(x => x.reenvio || x.error) ? `<div class="border border-slate-200 rounded-xl overflow-hidden"><table class="w-full text-[11px]"><thead class="bg-slate-800 text-white"><tr><th class="px-2 py-1.5 text-left">Archivo</th><th class="px-2 py-1.5 text-left">Mes</th><th class="px-2 py-1.5 text-left">Resultado</th></tr></thead><tbody class="divide-y divide-slate-100">${t.porArchivo.map(x => `<tr class="${x.error ? 'bg-rose-50' : ''}"><td class="px-2 py-1.5 font-bold">${escapeHtml(x.nombre)}<div class="font-normal text-slate-500">${x.tipo === 'VENC_RT' ? 'Vencimientos RT' : 'Vencimientos Daños'}${x.reenvio ? ' • <strong class="text-amber-800">REENVÍO</strong>' : ''}</div></td><td class="px-2 py-1.5 font-mono">${x.periodo ? fmtFecha(x.periodo).slice(3) : '—'}</td>
      <td class="px-2 py-1.5">${x.error ? `<span class="text-rose-800 font-bold">No se cargó: ${escapeHtml(x.error)}</span>` : (x.reenvio ? Object.entries(x.reenvio_conteo || {}).map(([k, n]) => `<div>${n} × ${escapeHtml(REENVIO_ETQ[k] || k)}</div>`).join('') || '<div>Sin líneas.</div>' : `${x.lineas} línea(s) aplicadas`)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <table class="w-full">${filasConteo || '<tr><td>Sin líneas para aplicar.</td></tr>'}</table>
    ${rev.length ? `<div class="font-bold text-amber-900">Para revisar (${rev.length})</div><div class="max-h-64 overflow-auto border border-slate-200 rounded-xl"><table class="w-full text-[11px]"><thead class="bg-slate-100 sticky top-0"><tr><th class="px-2 py-1 text-left">Póliza</th><th class="text-left">Fecha</th><th class="text-left">Resultado</th><th class="text-right px-2">Archivo / esperado</th></tr></thead><tbody>${rev.map(x => `<tr class="border-t border-slate-100"><td class="px-2 py-1 font-mono">${escapeHtml(x.numero_poliza)}</td><td>${fmtFecha(x.fecha)}</td><td>${RESULTADO_CARGA_ETQ[x.resultado] || x.resultado}${x.recibo_que_cubre ? `<div class="text-slate-500">Recibo existente: ${escapeHtml(x.recibo_que_cubre)}</div>` : ''}</td><td class="text-right px-2 tabular-nums">${x.monto_archivo ?? '—'}${x.monto_esperado != null ? ` / ${x.monto_esperado}` : ''}</td></tr>`).join('')}</tbody></table></div>` : ''}
    <div class="flex justify-end"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Entendido</button></div></div>`);
}
