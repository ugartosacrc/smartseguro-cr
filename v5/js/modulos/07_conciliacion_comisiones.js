// =========================================================================
// VISTA: CONCILIACIÓN DE PAGOS DE LA ASEGURADORA (comisión) — REPORTES I Q / II Q DEL INS
// v5.0.0-a15 — ETAPA 2: conciliación persistente sobre recibos (migración v3.24).
// · Cada quincena se guarda línea por línea (comisiones_lineas) y se liga a un recibo (comisiones_recibo).
// · Esperada (catálogo × prima sin IVA) vs pagada por el INS: cuadradas con pago o deducción se aprueban solas.
// · Diferencias, «por definir» y pagos inferidos esperan casilla; al aprobar manda el monto del INS (bitácora).
// · Líneas fuera de cartera o sin recibo se guardan y se reintentan solas. Rebajos (D) van al recibo o a la póliza.
// · Una quincena cargada no se vuelve a cargar; el archivo corregido va por el reenvío (Etapa 4).
// · CRC y USD nunca se suman. Pago de la aseguradora = comisión.
// =========================================================================
ui.comis = ui.comis || { conc: [], band: [], pend: [], liq: [], esp: [], cargado: false, cargando: false, error: '', sociedad: null, tab: 'DIFERENCIA', sel: new Set(), pendArchivos: null };

const COM_TABS = {
  DIFERENCIA: ['Diferencias por revisar', 'bg-amber-100 text-amber-950'],
  POR_DEFINIR: ['% por definir', 'bg-violet-100 text-violet-900'],
  INFERIDO: ['Pagos inferidos', 'bg-cyan-100 text-cyan-900'],
  APROBADO: ['Aprobadas', 'bg-emerald-100 text-emerald-900'],
  RECLAMO: ['Reclamo al INS', 'bg-rose-100 text-rose-900'],
  DESCARTADO: ['Descartadas', 'bg-slate-200 text-slate-800'],
  FUERA: ['Fuera de cartera / sin recibo', 'bg-fuchsia-100 text-fuchsia-900'],
  REBAJOS: ['Rebajos de póliza', 'bg-orange-100 text-orange-900'],
  DEVOLUCIONES: ['Devoluciones y créditos', 'bg-orange-100 text-orange-900'],
  ESPERADAS: ['Esperadas no pagadas', 'bg-sky-100 text-sky-900'],
  LIQUIDACION: ['Liquidación', 'bg-teal-100 text-teal-900']
};
const COM_COBRO_ETQ = { PAGO_REGISTRADO: 'Pago del asegurado registrado', DEDUCCION_AUTOMATICA: 'Deducción (se da por pagado)', PAGO_INFERIDO: 'Pago inferido por la comisión' };
const COM_LINEA_ETQ = { FUERA_CARTERA: 'La póliza no está en la cartera', SIN_RECIBO: 'La póliza no tiene recibo que cubra esa fecha', REBAJO_POLIZA: 'Rebajo (D) sin línea de cobro: se rebaja de la póliza' };
const comTabDe = g => g.estado_resolucion === 'APROBADO' ? 'APROBADO' : g.estado_resolucion === 'RECLAMO_INS' ? 'RECLAMO' : g.estado_resolucion === 'DESCARTADO' ? 'DESCARTADO'
  : g.bandeja === 'DIFERENCIA' ? 'DIFERENCIA' : g.bandeja === 'POR_DEFINIR' ? 'POR_DEFINIR' : 'INFERIDO';
const comQuincenaTxt = c => c ? `${c.quincena === 1 ? 'I' : 'II'} Q ${String(c.periodo || '').slice(5, 7)}/${String(c.periodo || '').slice(0, 4)}` : '—';
// Quincena activa: la elegida en el filtro; si no hay (o ya no existe), la más reciente.
function comConId() { const v = F('comCon', ''), l = ui.comis.conc || []; return v === 'TODAS' ? 'TODAS' : (v && l.some(x => x.id === v)) ? v : (l.length ? l[0].id : 'TODAS'); }
const comPendientes = () => (ui.comis.band || []).filter(g => g.estado_resolucion === 'PENDIENTE').length;

async function cargarComisiones() {
  const c = ui.comis; c.cargando = true; c.error = '';
  try {
    const f = x => x.eq('sociedad_id', S.sociedadId);
    c.conc = (await fetchAll('conciliaciones_comisiones', x => f(x).not('periodo', 'is', null).order('periodo', { ascending: false }).order('quincena', { ascending: false }))) || [];
    c.band = await fetchAll('v_comisiones_bandejas', x => f(x).order('fec_pagado').order('numero_poliza'));
    c.pend = await fetchAll('v_comisiones_pendientes', x => f(x).order('fec_pagado').order('numero_poliza'));
    try { c.liq = await fetchAll('v_liquidacion_comisiones', x => f(x)); } catch (_) { c.liq = []; }
    try { c.esp = await fetchAll('v_comisiones_esperadas_no_pagadas', x => f(x).order('fecha_pago')); } catch (_) { c.esp = []; }
    try { c.dev = await fetchAll('v_devoluciones', x => f(x).order('fecha', { ascending: false }).order('id')); c.devError = ''; } catch (e) { c.dev = []; c.devError = errMsg(e); }
    c.sociedad = S.sociedadId;
  } catch (e) { c.error = errMsg(e); c.conc = []; c.band = []; c.pend = []; c.liq = []; c.esp = []; c.dev = []; c.sociedad = S.sociedadId; }
  finally { c.cargado = true; c.cargando = false; c.sel.clear(); render(); }
}
async function refrescarTrasComisiones() {
  await cargarComisiones();
  try { S.recibos = await fetchAll('recibos', x => x.eq('sociedad_id', S.sociedadId).neq('estado_cobro', 'ANULADO')); await recargarPagosEnMemoria(); rebuildIndexes(); } catch (_) {}
}

// ---------- Lectura del Excel del INS y carga por quincena ----------
const COM_COLS = ['AGENTE', 'MONEDA', 'CLASE', 'POLIZA', 'MODULO', 'NOMBRE', 'CEDULA', 'VIG_DESDE', 'VIG_HASTA', 'FEC_PAGADO', 'FEC_EMISIO', 'PRIMA', 'PAGO_REINT', 'INDICADOR', 'RECIBO', 'FREC_PAGO'];
// Convierte una fila del Excel (con cualquier variante de encabezado) a las columnas que espera agregar_lineas_comisiones.
function comNormalizarFila(raw) {
  const r = indexRow(raw);
  const txt = (...n) => String(pick(r, ...n)).trim();
  const num = (...n) => { const v = pick(r, ...n); return v === '' ? '' : String(parseNumericAmount(v)); };
  const fecha = (...n) => parseInsDateAAAAMMDD(pick(r, ...n)) || '';
  const poliza = txt('POLIZA', 'NOPOLIZA', 'NUMPOL').replace(/\s/g, '');
  const pagoTxt = num('PAGOREINT', 'COMISION', 'MONTOCOMISION');
  if (!poliza || pagoTxt === '') return null;
  const pago = Number(pagoTxt);
  const indRaw = txt('INDICADOR', 'IND', 'TIPO', 'MOVIMIENTO').toUpperCase();
  const ind = /^(D|DED|ANU|CANC|DEV)/.test(indRaw) ? 'D' : /^(C|COB|PAGO)/.test(indRaw) ? 'C' : (pago < 0 ? 'D' : 'C');
  const monRaw = txt('MONEDA', 'LOC').toUpperCase();
  const moneda = /^(1|01|CRC|COL)/.test(monRaw) ? '1' : /^(2|02|USD|DOL)/.test(monRaw) ? '2' : monRaw;
  return {
    AGENTE: txt('AGENTE'), MONEDA: moneda, CLASE: txt('CLASE', 'SYMB', 'SIMBOLO'), POLIZA: poliza, MODULO: txt('MODULO', 'MOD'), NOMBRE: txt('NOMBRE', 'NOMASE', 'ASEGURADO', 'CLIENTE'),
    CEDULA: txt('CEDULA'), VIG_DESDE: fecha('VIGDESDE'), VIG_HASTA: fecha('VIGHASTA'), FEC_PAGADO: fecha('FECPAGADO', 'FECHAMOV', 'FECHAPAGO', 'FECHA', 'FECMOV'),
    FEC_EMISIO: fecha('FECEMISIO', 'FECEMISION'), PRIMA: num('PRIMA'), PAGO_REINT: String(pago), INDICADOR: ind,
    RECIBO: txt('RECIBO', 'DOCUMENTO', 'NRODOC').replace(/\.0+$/, ''), FREC_PAGO: txt('FRECPAGO')
  };
}
// Mes y quincena sugeridos: por el nombre del archivo («I Q» / «II Q», mes en letras) y, si no, por las fechas del reporte.
const COM_MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SETIEMBRE', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
function comSugerencia(nombre, filas) {
  const n = normalizeTextKey(nombre).toUpperCase();
  const quincena = /\bII\s*Q/.test(n) ? 2 : /\bI\s*Q/.test(n) ? 1 : 0;
  let mes = 0; COM_MESES.forEach((m, i) => { if (!mes && n.includes(m)) mes = i === 8 ? 9 : (i > 8 ? i : i + 1); });
  const anio = (n.match(/(20\d\d)/) || [])[1] || '';
  const fechas = filas.map(f => f.FEC_PAGADO).filter(Boolean).sort();
  const ult = fechas[fechas.length - 1] || '';
  const per = (mes && anio) ? `${anio}-${String(mes).padStart(2, '0')}` : (ult ? ult.slice(0, 7) : '');
  return { periodo: per, quincena: quincena || (ult && Number(ult.slice(8, 10)) <= 15 ? 1 : ult ? 2 : 1) };
}
ARCHIVOS['comisiones-ins'] = async files => {
  if (!S.sociedadId) throw new Error('No hay sociedad activa.');
  if (!esAdmin()) throw new Error('Solo el administrador de la sociedad carga el reporte de comisiones.');
  const archivos = [];
  for (const f of files) {
    const wb = await leerLibro(f); let filas = [];
    for (const sh of wb.SheetNames) { const { filas: fs } = leerHojaFilas(wb, sh); if (fs.length) filas = filas.concat(fs.map(comNormalizarFila).filter(Boolean)); }
    if (!filas.length) throw new Error(`«${f.name}»: no se encontraron líneas con POLIZA y PAGO_REINT.`);
    archivos.push({ nombre: f.name, hash: await huellaArchivo(f), filas, sug: comSugerencia(f.name, filas) });
  }
  ui.comis.pendArchivos = archivos;
  abrirModalPeriodoComisiones();
};
function abrirModalPeriodoComisiones() {
  const arch = ui.comis.pendArchivos || [];
  abrirModal('Reporte de comisiones del INS — mes y quincena', `<form data-form="com-periodo" class="space-y-3 text-xs">
    <p class="text-slate-600">Confirme a qué mes y quincena corresponde cada archivo. Una quincena ya cargada no se puede cargar otra vez.</p>
    ${arch.map((a, i) => `<div class="p-3 rounded-xl border border-slate-200 space-y-2"><div class="font-extrabold text-slate-900">${escapeHtml(a.nombre)} <span class="font-normal text-slate-500">• ${a.filas.length} líneas</span></div>
      <div class="grid grid-cols-2 gap-2"><div><label class="block font-bold text-slate-700 mb-1">Mes *</label><input type="month" name="per${i}" required value="${escapeHtml(a.sug.periodo)}" class="${INPUT}"></div>
      <div><label class="block font-bold text-slate-700 mb-1">Quincena *</label><select name="qui${i}" class="${INPUT}"><option value="1" ${a.sug.quincena === 1 ? 'selected' : ''}>I Q (1 al 15)</option><option value="2" ${a.sug.quincena === 2 ? 'selected' : ''}>II Q (16 a fin de mes)</option></select></div></div></div>`).join('')}
    ${modalBtns('Continuar')}</form>`, 'max-w-lg');
}
FORMS['com-periodo'] = async fd => {
  const arch = ui.comis.pendArchivos || []; if (!arch.length) return;
  arch.forEach((a, i) => { a.periodo = String(fd.get('per' + i) || '') + '-01'; a.quincena = Number(fd.get('qui' + i) || 1); });
  const vistos = new Set();
  for (const a of arch) { const k = a.periodo + '|' + a.quincena; if (vistos.has(k)) throw new Error('Dos archivos corresponden a la misma quincena.'); vistos.add(k); }
  cerrarModal();
  const ok = await confirmarCarga({ tipo: 'Reporte de comisiones del INS (pago de la aseguradora)', archivo: arch.map(a => a.nombre).join(' + '),
    resumen: arch.flatMap(a => [[`${comQuincenaTxt({ periodo: a.periodo, quincena: a.quincena })} — líneas`, a.filas.length]]) });
  if (!ok) { ui.comis.pendArchivos = null; return; }
  S.vista = 'conciliacion_comisiones';
  await conTarea('com-carga', async () => {
    const previas = await cargasPrevias(arch.map(a => a.hash));
    // v5.0.0-a20: un registro de archivo sin conciliación (quincena rechazada antes) no cuenta como «ya cargado»: se reutiliza.
    // (cargas_archivo no admite borrado desde la app desde v3.31.)
    const huerfanas = new Set();
    if (previas.size) {
      try {
        const ids = [...previas.values()].map(r => r.id);
        const conc = await q(sb.from('conciliaciones_comisiones').select('carga_id').in('carga_id', ids));
        const usadas = new Set((conc || []).map(r => r.carga_id));
        previas.forEach((r, h) => { if (r.tipo === 'COMISIONES' && !usadas.has(r.id)) huerfanas.add(h); });
      } catch (_) {}
    }
    const resultados = [];
    for (const [i, a] of arch.entries()) {
      progreso(`Guardando ${a.nombre}`, i, arch.length);
      if (previas.has(a.hash) && !huerfanas.has(a.hash)) { resultados.push({ a, error: 'Este archivo ya se había cargado (mismo contenido).' }); continue; }
      let cargaId = null, conId = null;
      try {
        if (huerfanas.has(a.hash)) cargaId = previas.get(a.hash).id;
        else {
          const [carga] = await q(sb.from('cargas_archivo').insert([{ sociedad_id: S.sociedadId, tipo: 'COMISIONES', nombre_archivo: a.nombre, hash_contenido: a.hash, periodo: a.periodo, filas: a.filas.length, usuario_id: S.perfil.id }]).select());
          cargaId = carga.id;
        }
        conId = await q(sb.rpc('iniciar_conciliacion_comisiones', { p_carga_id: cargaId, p_periodo: a.periodo, p_quincena: a.quincena }));
        for (let k = 0; k < a.filas.length; k += 300) await q(sb.rpc('agregar_lineas_comisiones', { p_conciliacion: conId, p_lineas: a.filas.slice(k, k + 300) }));
        let res = null;
        for (let vuelta = 0; vuelta < 60; vuelta++) {
          progreso(`Ligando recibos: ${a.nombre}`, vuelta, 60);
          res = await q(sb.rpc('procesar_conciliacion_comisiones', { p_conciliacion: conId }));
          if (!res || !Number(res.faltan)) break;
        }
        resultados.push({ a, res, conId });
      } catch (e) {
        // Quincena rechazada (p. ej. ya cargada): el registro del archivo queda sin conciliación y se reutiliza si se vuelve a subir.
        resultados.push({ a, error: errMsg(e) });
      }
    }
    progreso(null);
    ui.comis.pendArchivos = null;
    const ult = resultados.filter(r => r.conId).pop();
    if (ult) ui.f.comCon = ult.conId;
    await refrescarTrasComisiones();
    modalResultadoComisiones(resultados);
  });
};
function modalResultadoComisiones(resultados) {
  const bloque = r => {
    const tit = `${escapeHtml(r.a.nombre)} <span class="font-normal text-slate-500">(${comQuincenaTxt({ periodo: r.a.periodo, quincena: r.a.quincena })})</span>`;
    if (r.error) return `<div class="p-3 rounded-xl bg-rose-50 border border-rose-300"><div class="font-extrabold text-rose-900">${tit}</div><div class="text-rose-900">No se cargó: ${escapeHtml(r.error)}</div></div>`;
    const l = (r.res && r.res.lineas) || {}, b = (r.res && r.res.bandejas) || {};
    const sumB = f => Object.entries(b).filter(([k]) => f(k.split('/'))).reduce((n, [, v]) => n + Number(v), 0);
    return `<div class="p-3 rounded-xl border border-slate-200 space-y-1"><div class="font-extrabold text-slate-900">${tit}</div>
      <div class="grid grid-cols-2 gap-x-4">
      <span>Recibos aprobados solos (cuadran)</span><strong class="text-right">${sumB(k => k[2] === 'APROBADO')}</strong>
      <span>Diferencias por revisar</span><strong class="text-right">${sumB(k => k[0] === 'DIFERENCIA' && k[2] === 'PENDIENTE')}</strong>
      <span>% por definir</span><strong class="text-right">${sumB(k => k[0] === 'POR_DEFINIR' && k[2] === 'PENDIENTE')}</strong>
      <span>Pagos inferidos por revisar</span><strong class="text-right">${sumB(k => k[0] === 'CUADRADA' && k[1] === 'PAGO_INFERIDO' && k[2] === 'PENDIENTE')}</strong>
      <span>Fuera de cartera</span><strong class="text-right">${l.FUERA_CARTERA || 0}</strong>
      <span>Sin recibo</span><strong class="text-right">${l.SIN_RECIBO || 0}</strong>
      <span>Rebajos de póliza (D sin cobro)</span><strong class="text-right">${l.REBAJO_POLIZA || 0}</strong></div>
      ${r.res && Number(r.res.faltan) ? `<div class="text-amber-900 font-bold">Faltan ${r.res.faltan} grupo(s) por ligar: use «Reintentar pendientes».</div>` : ''}</div>`;
  };
  abrirModal('Resultado de la carga de comisiones', `<div class="space-y-3 text-xs">${resultados.map(bloque).join('')}
    <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">Las líneas fuera de cartera o sin recibo quedan guardadas y se ligan solas cuando se cargue la póliza o el vencimiento.</div>
    <div class="flex justify-end"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Entendido</button></div></div>`, 'max-w-lg');
}
TAREA_ETQ['com-carga'] = 'Guardando el reporte de comisiones'; TAREA_ETQ['com-accion'] = 'Procesando comisiones';

// ---------- Filtros ----------
const comSumas = (l, f) => { const s = { CRC: 0, USD: 0 }; l.forEach(x => { const k = x.moneda === 'USD' ? 'USD' : 'CRC'; s[k] = roundMoney(s[k] + Number(f(x) || 0)); }); return s; };
const comMontoTxt = s => `${fmtMonto(s.CRC, 'CRC')}${s.USD ? ' • ' + fmtMonto(s.USD, 'USD') : ''}`;
function comFiltrar(lista, campoBusq) {
  const mon = F('comMon', 'TODAS'), a = F('agente', 'TODOS'), qt = normalizeTextKey(F('comQ')), con = comConId();
  return lista.filter(x => (con === 'TODAS' || !x.conciliacion_id || x.conciliacion_id === con) && (mon === 'TODAS' || x.moneda === mon)
    && (a === 'TODOS' || (a === 'SIN' ? !x.owner_id : x.owner_id === a))
    && (!qt || normalizeTextKey(campoBusq(x)).includes(qt)));
}

// v5.0.0-a16 — pendientes B y C de la Etapa 2
const COM_AYUDA = {
  DIFERENCIA: 'Recibos donde la comisión pagada por el INS no coincide con la esperada. Al aprobar, manda el monto del INS y el recibo queda con la comisión pagada (cuenta en la liquidación y en la insignia de verificación); al reclamar pasa a «Reclamo al INS»; al descartar no cuenta en la liquidación.',
  POR_DEFINIR: 'La línea del producto no tiene % de comisión definido, así que no hay monto esperado. Al aprobar, manda el monto del INS; defina el % en Parámetros para que lo calcule solo la próxima vez.',
  INFERIDO: 'El INS pagó la comisión de un recibo que no tiene el pago del asegurado registrado. Al aprobar, el recibo se marca como pagado (inferido) y queda verificado por la comisión; al descartar no cambia nada.',
  APROBADO: 'Ya resueltas: cuentan en la liquidación del intermediario y en la insignia de verificación del recibo.',
  RECLAMO: 'Recibos marcados para reclamar la diferencia al INS. Siguen pendientes hasta aprobarse o descartarse y no suman en la liquidación.',
  DESCARTADO: 'Excluidas de la conciliación: no cuentan en la liquidación ni en la verificación del recibo.',
  FUERA: 'Líneas del INS cuya póliza o recibo no está en la cartera. Quedan guardadas y se ligan solas cuando se cargue la póliza o el vencimiento.',
  REBAJOS: 'Rebajos (D) sin línea de cobro: se descuentan de la póliza en la liquidación de la quincena.',
  ESPERADAS: 'Recibos pagados por el asegurado cuya comisión aún no aparece en un reporte del INS cargado.',
  DEVOLUCIONES: 'Rebajos sin cobro de los reportes (se clasifican aquí) y créditos a favor del asegurado. Se muestran todas las quincenas. La comisión ya se rebaja en la liquidación: clasificar no la resta otra vez.',
  LIQUIDACION: 'Solo cuenta lo aprobado: comisión bruta − rebajos, menos el % de administración del intermediario.'
};
// Quincena abierta: «Aprobado a hoy» (neto aprobado: pagado − rebajos); el total oficial del INS llega al cerrar.
function comAprobadoHoy(conc, mon) {
  const l = (ui.comis.band || []).filter(g => g.conciliacion_id === conc.id && g.estado_resolucion === 'APROBADO' && g.moneda === mon);
  return { bruto: roundMoney(l.reduce((a, g) => a + Number(g.pagado_acumulado || 0), 0)), rebajos: roundMoney(l.reduce((a, g) => a + Number(g.rebajos || 0), 0)), n: l.length };
}
function comTarjetaPagado(conc, mon) {
  const k = mon.toLowerCase();
  if (conc.estado === 'CERRADA') return `<div class="text-[10px] font-bold uppercase text-slate-500">Pagado por el INS (${mon})</div><div class="font-black tabular-nums">${fmtMonto(conc['total_neto_' + k] || 0, mon)}</div><div class="text-slate-500">bruto ${fmtMonto(conc['total_bruto_' + k], mon)} − deducciones ${fmtMonto(conc['total_deducciones_' + k], mon)}</div>`;
  const a = comAprobadoHoy(conc, mon);
  return `<div class="text-[10px] font-bold uppercase text-slate-500">Aprobado a hoy (${mon})</div><div class="font-black tabular-nums">${fmtMonto(roundMoney(a.bruto + a.rebajos), mon)}</div><div class="text-slate-500">${a.n} recibo(s) • el total oficial del INS llega al cerrar la quincena</div>`;
}

VISTAS.conciliacion_comisiones = () => {
  const c = ui.comis;
  if ((!c.cargado || c.sociedad !== S.sociedadId) && !c.cargando && S.sociedadId) { c.cargando = true; setTimeout(cargarComisiones, 0); }
  const cargaOk = c.cargado && c.sociedad === S.sociedadId;
  const conId = comConId(), conc = (c.conc || []).find(x => x.id === conId) || null;
  const busq = x => [x.numero_poliza, x.recibo_ins, x.nombre, x.cedula, x.intermediario].join(' ');
  const band = comFiltrar(c.band || [], busq), pend = comFiltrar(c.pend || [], busq), liq = comFiltrar(c.liq || [], x => x.intermediario || ''), esp = comFiltrar((c.esp || []).map(x => ({ ...x, conciliacion_id: null })), busq);
  const porTab = {}; Object.keys(COM_TABS).forEach(k => { porTab[k] = []; });
  band.forEach(g => { porTab[comTabDe(g)].push(g); });
  porTab.FUERA = pend.filter(x => x.estado !== 'REBAJO_POLIZA'); porTab.REBAJOS = pend.filter(x => x.estado === 'REBAJO_POLIZA'); porTab.ESPERADAS = esp; porTab.LIQUIDACION = liq; porTab.DEVOLUCIONES = devLista();
  const tab = COM_TABS[c.tab] ? c.tab : 'DIFERENCIA';
  const filtros = `${btnAyuda('conciliacion')}
    <select data-in="comCon" class="${SEL}">${(c.conc || []).length ? '' : '<option value="">Sin quincenas cargadas</option>'}<option value="TODAS" ${conId === 'TODAS' ? 'selected' : ''}>Todas las quincenas</option>${(c.conc || []).map(x => `<option value="${x.id}" ${conId === x.id ? 'selected' : ''}>${comQuincenaTxt(x)} — ${x.estado === 'CERRADA' ? 'cerrada' : 'en revisión'}</option>`).join('')}</select>
    ${selAgente()}${buscador('comQ', 'Buscar póliza, recibo o asegurado...')}
    <select data-in="comMon" class="${SEL}">${[['TODAS', 'CRC y USD'], ['CRC', 'Colones'], ['USD', 'Dólares']].map(([v, l]) => `<option value="${v}" ${F('comMon', 'TODAS') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const acciones = esAdmin() ? `<input type="file" multiple data-file="comisiones-ins" accept=".xlsx,.xls" class="text-xs">
    <button data-act="com-reintentar" ${ocupado('com-accion') ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold disabled:opacity-50" title="Vuelve a ligar las líneas fuera de cartera o sin recibo de quincenas abiertas">🔄 Reintentar pendientes</button>
    ${conc && conc.estado === 'EN_REVISION' ? `<button data-act="com-cerrar" ${ocupado('com-accion') ? 'disabled' : ''} class="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-50">🔒 Cerrar ${comQuincenaTxt(conc)}</button>` : ''}` : '';

  let cuerpo;
  if (!cargaOk) cuerpo = '<div class="p-10 text-center text-sm text-slate-500">Leyendo las conciliaciones de comisiones desde la base…</div>';
  else if (c.error) cuerpo = `<div class="p-6 text-center text-sm text-rose-800">No se pudo leer: ${escapeHtml(c.error)}<div class="mt-3"><button data-act="com-recargar" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">Reintentar lectura</button></div></div>`;
  else if (!(c.conc || []).length && tab !== 'ESPERADAS' && tab !== 'DEVOLUCIONES') cuerpo = '<div class="p-10 text-center text-sm text-slate-500">Todavía no hay quincenas cargadas. Cargue el reporte «COMISIONES I Q» o «II Q» del INS (.xlsx) con el botón de arriba.</div>';
  else if (tab === 'FUERA' || tab === 'REBAJOS') cuerpo = comTablaPendientes(porTab[tab], tab);
  else if (tab === 'ESPERADAS') cuerpo = comTablaEsperadas(porTab.ESPERADAS);
  else if (tab === 'DEVOLUCIONES') cuerpo = comTablaDevoluciones(porTab.DEVOLUCIONES);
  else if (tab === 'LIQUIDACION') cuerpo = comTablaLiquidacion(porTab.LIQUIDACION);
  else cuerpo = comTablaGrupos(porTab[tab], tab);

  const resumen = conc ? `<div class="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
    <div class="p-3 rounded-xl bg-white border border-slate-200"><div class="text-[10px] font-bold uppercase text-slate-500">Quincena</div><div class="font-black">${comQuincenaTxt(conc)} • ${conc.estado === 'CERRADA' ? '🔒 cerrada' : 'en revisión'}</div><div class="text-slate-500">${conc.lineas || 0} líneas • ${escapeHtml(conc.archivo_nombre || '')}</div></div>
    <div class="p-3 rounded-xl bg-white border border-slate-200">${comTarjetaPagado(conc, 'CRC')}</div>
    <div class="p-3 rounded-xl bg-white border border-slate-200">${comTarjetaPagado(conc, 'USD')}</div>
    <div class="p-3 rounded-xl bg-white border border-slate-200"><div class="text-[10px] font-bold uppercase text-slate-500">Pendientes de resolver</div><div class="font-black tabular-nums" title="Diferencias + % por definir + Pagos inferidos, con los filtros de esta pantalla">${porTab.DIFERENCIA.length + porTab.POR_DEFINIR.length + porTab.INFERIDO.length}</div><div class="text-slate-500">${conc.estado === 'EN_REVISION' ? 'para poder cerrar la quincena' : 'quincena cerrada'}</div></div></div>` : '';

  return `<div class="space-y-4">
    ${cabecera('Conciliación de Pagos de la Aseguradora (comisión) — INS', 'Cada quincena queda guardada, se liga a los recibos y se compara la comisión esperada contra la pagada por el INS.', `${filtros}${acciones}`)}
    ${avisoFiltroAgente()}${resumen}
    <div class="grid grid-cols-2 lg:grid-cols-5 gap-2.5">${Object.entries(COM_TABS).map(([k, [l]]) => `<button data-act="com-tab" data-t="${k}" class="p-3 rounded-xl border text-left transition ${tab === k ? 'border-emerald-600 bg-emerald-50 shadow-sm' : 'border-slate-200 bg-white hover:bg-slate-50'}"><div class="text-xl font-black tabular-nums">${cargaOk ? porTab[k].length : '…'}</div><div class="text-[11px] font-bold text-slate-700">${l}</div></button>`).join('')}</div>
    <div class="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700">ℹ️ <strong>${escapeHtml(COM_TABS[tab][0])}:</strong> ${escapeHtml(COM_AYUDA[tab] || '')}</div>
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">${cuerpo}</div></div>`;
};

function comTablaGrupos(lista, tab) {
  const c = ui.comis, pg = paginar('com-' + tab, aplicarOrden('com', lista, {
    poliza: g => g.numero_poliza, interm: g => g.intermediario || '', fecha: g => g.fec_pagado || '', pagada: g => Number(g.pagado_acumulado || 0), esperada: g => Number(g.esperada ?? 0), dif: g => Math.abs(Number(g.diferencia || 0))
  }), 50);
  const abierta = lista.some(g => g.estado_quincena === 'EN_REVISION');
  const puedeSel = esAdmin() && abierta && ['DIFERENCIA', 'POR_DEFINIR', 'INFERIDO', 'RECLAMO'].includes(tab);
  const ids = lista.filter(g => g.estado_quincena === 'EN_REVISION').map(g => g.id);
  const todos = ids.length > 0 && ids.every(i => c.sel.has(i)), nSel = ids.filter(i => c.sel.has(i)).length;
  const selFilas = lista.filter(g => c.sel.has(g.id));
  const barra = puedeSel && ids.length ? `<div class="px-4 py-2 bg-slate-900 text-white flex flex-wrap items-center gap-3 text-xs"><span class="font-extrabold">☑ ${nSel} seleccionada(s) de ${ids.length} • diferencia ${comMontoTxt(comSumas(selFilas, g => g.diferencia))}</span>
    <button data-act="com-aprobar" ${nSel ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl bg-emerald-600 font-extrabold disabled:opacity-40">✓ Aprobar seleccionadas (manda el monto del INS)</button>
    ${tab !== 'RECLAMO' ? `<button data-act="com-reclamo" ${nSel ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl bg-white text-slate-900 font-extrabold disabled:opacity-40">📋 Reclamar al INS</button>` : ''}
    <button data-act="com-descartar" ${nSel ? '' : 'disabled'} class="px-3 py-1.5 rounded-xl border border-slate-400 font-extrabold disabled:opacity-40">Descartar</button>
    <button data-act="com-sel-limpiar" class="px-3 py-1.5 rounded-xl border border-slate-500 font-bold">Limpiar</button></div>` : '';
  return `${barra}<table class="w-full text-left text-xs">${thSort('com', [puedeSel ? `<input type="checkbox" data-act="com-sel-todos" ${todos ? 'checked' : ''}>` : '', { k: 'poliza', l: 'Póliza / recibo' }, { k: 'interm', l: 'Intermediario' }, { k: 'fecha', l: 'Fecha pagado INS' }, { k: 'pagada', l: 'Pagada INS', right: true }, { k: 'esperada', l: 'Esperada', right: true }, { k: 'dif', l: 'Diferencia', right: true }, 'Detalle'])}
    <tbody class="divide-y divide-slate-100">${pg.filas.length ? pg.filas.map(g => {
      const difCls = g.diferencia === null || g.diferencia === undefined ? 'text-slate-400' : Math.abs(g.diferencia) > (g.moneda === 'USD' ? 0.01 : 1) * Math.max(g.lineas_c, 1) ? 'text-amber-700' : 'text-emerald-700';
      return `<tr class="hover:bg-slate-50">
        <td class="px-3 py-2">${puedeSel && g.estado_quincena === 'EN_REVISION' ? `<input type="checkbox" data-act="com-sel" data-id="${g.id}" ${c.sel.has(g.id) ? 'checked' : ''}>` : ''}</td>
        <td class="px-3 py-2 font-mono text-[11px]"><span class="font-bold">${escapeHtml(g.numero_poliza)}</span> <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">${g.moneda}</span><div class="font-sans text-[10px] text-slate-500">Recibo del INS ${escapeHtml(g.recibo_ins || '—')} • período ${fmtFecha(g.recibo_desde)} – ${fmtFecha(g.recibo_hasta)}</div></td>
        <td class="px-3 py-2">${mayusHtml(g.intermediario || '—')}<div class="text-[10px] text-slate-500">${escapeHtml(g.forma_pago || '')}</div></td>
        <td class="px-3 py-2 font-mono">${fmtFecha(g.fec_pagado)}<div class="font-sans text-[10px] text-slate-500">${comQuincenaTxt({ periodo: g.periodo, quincena: g.quincena })}</div></td>
        <td class="px-3 py-2 text-right tabular-nums font-bold">${fmtMonto(g.pagado_acumulado, g.moneda)}${Number(g.rebajos) ? `<div class="text-[10px] font-normal text-rose-700">rebajo ${fmtMonto(g.rebajos, g.moneda)}</div>` : ''}</td>
        <td class="px-3 py-2 text-right tabular-nums">${g.esperada === null || g.esperada === undefined ? '<span class="text-violet-700 font-bold">por definir</span>' : fmtMonto(g.esperada, g.moneda)}${g.pct_sistema !== null && g.pct_sistema !== undefined ? `<div class="text-[10px] text-slate-500">${g.pct_sistema} % sistema${g.pct_implicito ? ` • ${g.pct_implicito} % del INS` : ''}</div>` : (g.pct_implicito ? `<div class="text-[10px] text-slate-500">${g.pct_implicito} % del INS</div>` : '')}</td>
        <td class="px-3 py-2 text-right tabular-nums font-bold ${difCls}">${g.diferencia === null || g.diferencia === undefined ? '—' : fmtMonto(g.diferencia, g.moneda)}</td>
        <td class="px-3 py-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">${escapeHtml(COM_COBRO_ETQ[g.cobro] || g.cobro)}</span>${g.aprobado_auto ? '<div class="text-[10px] text-emerald-700">Aprobada sola (cuadra)</div>' : ''}${g.nota ? `<div class="text-[10px] text-slate-500">${escapeHtml(g.nota)}</div>` : ''}</td></tr>`;
    }).join('') : '<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">No hay registros en esta pestaña con los filtros actuales.</td></tr>'}</tbody></table>${pg.nav}`;
}
function comTablaPendientes(lista, tab) {
  const pg = paginar('com-' + tab, aplicarOrden('comp', lista, { poliza: x => x.numero_poliza, nombre: x => x.nombre || '', fecha: x => x.fec_pagado || '', monto: x => Number(x.pago_reint || 0), estado: x => x.estado }), 50);
  return `<div class="px-4 py-2 bg-fuchsia-50 border-b border-fuchsia-200 text-xs font-bold text-fuchsia-950">${lista.length} línea(s) • ${comMontoTxt(comSumas(lista, x => x.pago_reint))} <span class="font-normal">${tab === 'FUERA' ? '(se guardan sin crear pólizas; se ligan solas cuando la póliza o el vencimiento llegue a la cartera)' : '(la liquidación las rebaja de la póliza en la quincena)'}</span></div>
    <table class="w-full text-left text-xs">${thSort('comp', [{ k: 'poliza', l: 'Póliza' }, { k: 'nombre', l: 'Asegurado' }, { k: 'fecha', l: 'Fecha pagado INS' }, '>Indicador', { k: 'monto', l: 'Pago INS', right: true }, { k: 'estado', l: 'Diagnóstico' }])}
    <tbody class="divide-y divide-slate-100">${pg.filas.length ? pg.filas.map(x => `<tr class="hover:bg-slate-50"><td class="px-4 py-2 font-mono font-bold">${escapeHtml(x.numero_poliza)} <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">${x.moneda}</span><div class="font-sans font-normal text-[10px] text-slate-500">Recibo del INS ${escapeHtml(x.recibo_ins || '—')} • ${escapeHtml(x.clase || '')} • ${comQuincenaTxt({ periodo: x.periodo, quincena: x.quincena })}</div></td>
      <td class="px-4 py-2">${mayusHtml(x.nombre || '—')}<div class="text-[10px] text-slate-500">${escapeHtml(x.cedula || '')}</div></td><td class="px-4 py-2 font-mono">${fmtFecha(x.fec_pagado)}</td>
      <td class="px-4 py-2 text-right">${x.indicador === 'D' ? '<span class="text-rose-700 font-bold">D rebajo</span>' : 'C cobro'}</td><td class="px-4 py-2 text-right tabular-nums font-bold ${Number(x.pago_reint) < 0 ? 'text-rose-700' : ''}">${fmtMonto(x.pago_reint, x.moneda)}</td>
      <td class="px-4 py-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">${escapeHtml(COM_LINEA_ETQ[x.estado] || x.estado)}</span></td></tr>`).join('') : '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">No hay líneas con los filtros actuales.</td></tr>'}</tbody></table>${pg.nav}`;
}
function comTablaEsperadas(lista) {
  const pg = paginar('com-esp', aplicarOrden('come', lista, { poliza: x => x.numero_poliza, interm: x => x.intermediario || '', pago: x => x.fecha_pago || '', dias: x => Number(x.dias_desde_pago || 0), esperada: x => Number(x.esperada || 0) }), 50);
  return `<div class="px-4 py-2 bg-sky-50 border-b border-sky-200 text-xs font-bold text-sky-950">${lista.length} recibo(s) pagados por el asegurado sin comisión del INS • esperada ${comMontoTxt(comSumas(lista, x => x.esperada))} <span class="font-normal">(es un hallazgo para reclamar, no una cancelación; el último corte cargado manda la fecha de referencia)</span></div>
    <table class="w-full text-left text-xs">${thSort('come', [{ k: 'poliza', l: 'Póliza' }, { k: 'interm', l: 'Intermediario' }, { k: 'pago', l: 'Pago del asegurado' }, { k: 'dias', l: 'Días desde el pago', right: true }, { k: 'esperada', l: 'Comisión esperada', right: true }, '>Último corte cargado'])}
    <tbody class="divide-y divide-slate-100">${pg.filas.length ? pg.filas.map(x => `<tr class="hover:bg-slate-50"><td class="px-4 py-2 font-mono font-bold">${escapeHtml(x.numero_poliza)} <span class="px-1.5 py-0.5 rounded bg-slate-100 text-[10px]">${x.moneda}</span><div class="font-sans font-normal text-[10px] text-slate-500">${escapeHtml(x.forma_pago || '')} • recibo desde ${fmtFecha(x.vigencia_desde)}</div></td>
      <td class="px-4 py-2">${mayusHtml(x.intermediario || '—')}</td><td class="px-4 py-2 font-mono">${fmtFecha(x.fecha_pago)}</td><td class="px-4 py-2 text-right tabular-nums">${x.dias_desde_pago ?? '—'}</td>
      <td class="px-4 py-2 text-right tabular-nums font-bold">${x.esperada === null || x.esperada === undefined ? '<span class="text-violet-700">por definir</span>' : fmtMonto(x.esperada, x.moneda)}</td><td class="px-4 py-2 text-right font-mono">${fmtFecha(x.ultimo_corte_cargado)}</td></tr>`).join('') : '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">No hay comisiones esperadas sin pagar.</td></tr>'}</tbody></table>${pg.nav}`;
}
function comTablaLiquidacion(lista) {
  const c = ui.comis, tot = { CRC: { b: 0, r: 0, s: 0, f: 0 }, USD: { b: 0, r: 0, s: 0, f: 0 } };
  lista.forEach(x => { const t = tot[x.moneda === 'USD' ? 'USD' : 'CRC']; t.b += Number(x.bruto || 0); t.r += Number(x.rebajos || 0); t.s += Number(x.suspendido_traspaso || 0); t.f += Number(x.comision_final || 0); });
  const pg = paginar('com-liq', aplicarOrden('comliq', lista, { interm: x => x.intermediario || '', q: x => `${x.periodo}-${x.quincena}`, bruto: x => Number(x.bruto || 0), final: x => Number(x.comision_final || 0) }), 50);
  const cab = m => `<div class="p-3 rounded-xl border ${m === 'CRC' ? 'border-emerald-200' : 'border-teal-200'} bg-white text-xs"><div class="font-extrabold uppercase ${m === 'CRC' ? 'text-emerald-900' : 'text-teal-900'}">${m === 'CRC' ? '🇨🇷 Colones (CRC)' : '🇺🇸 Dólares (USD)'}</div>
    <div class="flex justify-between"><span>Comisión bruta aprobada</span><strong class="tabular-nums">${fmtMonto(tot[m].b, m)}</strong></div><div class="flex justify-between text-rose-700"><span>Rebajos</span><strong class="tabular-nums">−${fmtMonto(tot[m].r, m)}</strong></div>
    ${tot[m].s ? `<div class="flex justify-between text-amber-800"><span>Suspendido por traspaso</span><strong class="tabular-nums">${fmtMonto(tot[m].s, m)}</strong></div>` : ''}<div class="flex justify-between border-t pt-1 font-black"><span>Comisión final a liquidar</span><span class="tabular-nums">${fmtMonto(tot[m].f, m)}</span></div></div>`;
  return `<div class="p-3 grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50 border-b border-slate-200">${cab('CRC')}${cab('USD')}</div>
    <div class="px-4 py-2 text-[11px] text-slate-600 bg-white border-b border-slate-100">Solo cuenta lo aprobado. Comisión final = (bruto − rebajos) × (1 − % de administración del intermediario). CRC y USD no se suman. ${comConId() === 'TODAS' ? 'Se muestran todas las quincenas.' : ''}</div>
    <table class="w-full text-left text-xs">${thSort('comliq', [{ k: 'interm', l: 'Intermediario' }, { k: 'q', l: 'Quincena' }, '>Moneda', { k: 'bruto', l: 'Bruto', right: true }, '>Rebajos', '>% admin.', { k: 'final', l: 'Comisión final', right: true }])}
    <tbody class="divide-y divide-slate-100">${pg.filas.length ? pg.filas.map(x => `<tr class="hover:bg-slate-50"><td class="px-4 py-2 font-bold">${mayusHtml(x.intermediario || 'SIN ASIGNAR')}</td><td class="px-4 py-2">${comQuincenaTxt(x)} ${x.estado === 'CERRADA' ? '🔒' : ''}</td><td class="px-4 py-2 text-right">${x.moneda}</td>
      <td class="px-4 py-2 text-right tabular-nums">${fmtMonto(x.bruto || 0, x.moneda)}</td><td class="px-4 py-2 text-right tabular-nums text-rose-700">−${fmtMonto(x.rebajos || 0, x.moneda)}</td><td class="px-4 py-2 text-right tabular-nums">${x.pct_admin} %</td>
      <td class="px-4 py-2 text-right tabular-nums font-black">${fmtMonto(x.comision_final || 0, x.moneda)}${Number(x.suspendido_traspaso) ? `<div class="text-[10px] font-normal text-amber-800">+ ${fmtMonto(x.suspendido_traspaso, x.moneda)} suspendido</div>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="px-4 py-8 text-center text-slate-400">Sin movimientos aprobados con los filtros actuales.</td></tr>'}</tbody></table>${pg.nav}`;
}

// ---------- Acciones ----------
ACC['com-tab'] = el => { ui.comis.tab = el.dataset.t; ui.comis.sel.clear(); ui.pagina = {}; render(); };
ACC['com-recargar'] = () => { ui.comis.cargado = false; render(); };
ACC['com-sel'] = el => { const s = ui.comis.sel; if (el.checked) s.add(el.dataset.id); else s.delete(el.dataset.id); render(); };
ACC['com-sel-todos'] = el => { const c = ui.comis; comFiltrar(c.band || [], x => x.numero_poliza).filter(g => comTabDe(g) === c.tab && g.estado_quincena === 'EN_REVISION').forEach(g => { if (el.checked) c.sel.add(g.id); else c.sel.delete(g.id); }); render(); };
ACC['com-sel-limpiar'] = () => { ui.comis.sel.clear(); render(); };
ACC['com-reintentar'] = () => conTarea('com-accion', async () => {
  const n = await q(sb.rpc('reintentar_comisiones_pendientes', { p_sociedad: S.sociedadId }));
  await refrescarTrasComisiones();
  toast(`${n} grupo(s) reintentados.`, 'info');
});
async function comResolver(accion, titulo, boton, color, check, avisos) {
  // Solo lo que está a la vista (pestaña, quincena y filtros actuales) y en una quincena abierta: nada oculto se aprueba.
  const c = ui.comis, vis = new Set(comFiltrar(c.band || [], x => x.numero_poliza).filter(g => comTabDe(g) === c.tab && g.estado_quincena === 'EN_REVISION').map(g => g.id));
  const ids = [...c.sel].filter(i => vis.has(i)); if (!ids.length) return;
  const filas = (c.band || []).filter(g => ids.includes(g.id)), m = comSumas(filas, g => g.diferencia);
  const inferidos = filas.filter(g => g.cobro === 'PAGO_INFERIDO').length;
  const av = [...avisos];
  if (accion === 'APROBAR' && inferidos) av.push(`${inferidos} recibo(s) se marcan como pagados porque el INS pagó la comisión (pago inferido, con casilla).`);
  const nota = accion === 'APROBAR' ? '' : undefined;
  const ok = await confirmarAccion({ titulo, boton, color, check, avisos: av,
    filas: [['Sociedad activa', sociedadTxt()], ['Recibos seleccionados', filas.length], ['Diferencia (pagada − esperada)', comMontoTxt(m)]] });
  if (!ok) return;
  await conTarea('com-accion', async () => {
    let n = 0;
    for (let i = 0; i < ids.length; i += 100) n += Number(await q(sb.rpc('resolver_comisiones_recibo', { p_ids: ids.slice(i, i + 100), p_accion: accion, p_nota: nota ?? null })));
    await refrescarTrasComisiones();
    toast(`${n} recibo(s): ${accion === 'APROBAR' ? 'aprobados' : accion === 'RECLAMO_INS' ? 'enviados a reclamo' : 'descartados'}.`, accion === 'APROBAR' ? 'success' : 'info');
  });
}
ACC['com-aprobar'] = () => comResolver('APROBAR', 'Aprobar comisiones seleccionadas', 'Aprobar', 'bg-emerald-700', 'Revisé la selección: quiero que mande el monto pagado por el INS.',
  ['Al aprobar una diferencia o un «por definir», la comisión del pago pasa al monto del INS y queda en la bitácora de comisiones.']);
ACC['com-reclamo'] = () => comResolver('RECLAMO_INS', 'Reclamar al INS', 'Marcar para reclamo', 'bg-amber-600', 'Quiero marcar estos recibos para reclamar la diferencia al INS.', []);
ACC['com-descartar'] = () => comResolver('DESCARTAR', 'Descartar seleccionadas', 'Descartar', 'bg-slate-700', 'Quiero descartar estos recibos de la conciliación (no cuentan en la liquidación).',
  ['Lo descartado no suma en la liquidación del intermediario.']);
ACC['com-cerrar'] = async () => {
  const c = ui.comis, conId = comConId(), conc = (c.conc || []).find(x => x.id === conId); if (!conc || conc.estado !== 'EN_REVISION') return;
  const pend = (c.band || []).filter(g => g.conciliacion_id === conc.id && g.estado_resolucion === 'PENDIENTE').length;
  const sinInterm = (c.dev || []).filter(d => d.conciliacion_id === conc.id && d.estado !== 'ANULADA' && !d.owner_id).length;
  const avisos = [];
  if (pend) avisos.push(`Quedan ${pend} recibo(s) por resolver: la base no permitirá cerrar.`);
  if (sinInterm) avisos.push(`Quedan ${sinInterm} devolución(es) sin intermediario: elíjalo en «Devoluciones y créditos» antes de cerrar.`);
  const ok = await confirmarAccion({ titulo: `Cerrar ${comQuincenaTxt(conc)}`, boton: 'Cerrar quincena', color: 'bg-emerald-700',
    filas: [['Sociedad activa', sociedadTxt()], ['Quincena', comQuincenaTxt(conc)], ['Recibos pendientes de resolver', pend]], avisos,
    check: 'Confirmo que la quincena está revisada. Una quincena cerrada no admite más cambios.' });
  if (!ok) return;
  await conTarea('com-accion', async () => {
    const r = await q(sb.rpc('cerrar_quincena_comisiones', { p_conciliacion: conc.id }));
    await refrescarTrasComisiones();
    toast(`Quincena cerrada. CRC: ${fmtMonto((r.crc_bruto || 0) - (r.crc_deducciones || 0), 'CRC')} • USD: ${fmtMonto((r.usd_bruto || 0) - (r.usd_deducciones || 0), 'USD')}.`);
    try { await auditarYMostrar(); } catch (_) {}
  });
};
