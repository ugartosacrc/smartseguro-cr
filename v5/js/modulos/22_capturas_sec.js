// =====================================================================
// SmartSeguro CR v5 — a26: Bloque 4 (Sesión 20)
// Especificación: claude/especificacion_bloque4_v3_36.md (§6, §7, §10.4). Base: SQL v3.36 (ya aplicada).
//  1) «Capturas SEC del INS»: cola de condiciones particulares. La app NO habla con el portal del INS ni con el
//     buzón: eso lo hace el bot externo + la Edge Function `sec-cola` (segundo plano). Aquí solo se pide
//     (crear_lote_sec), se ve el avance y se aplica lo recibido (aplicar_condiciones_sec[_lote]).
//  2) Ficha de póliza → pestaña «Condiciones» (versiones del contrato) y «+ Recibo extraordinario».
//  3) Alerta de traslapes (cajero y vencimientos) con las 4 acciones de resolver_traslape.
//  4) Aviso «posible endoso sin registrar» y sugerencia de pedir el SEC tras un listado de vencimientos
//     (solo avisa: no crea lotes ni toca recibos por sí solo).
//  5) Estado EXTRA_PENDIENTE y columnas del tablero (n_/m_extra_pendiente).
// La base decide permisos y reglas; esta pantalla solo prepara y muestra.
// =====================================================================
ui.sec = ui.sec || { filas: [], lotes: [], trasl: [], cargado: false, cargando: false, sociedad: null, error: '', tab: 'COLA', nuevo: null, sel: new Set(), resultado: null, verTrasl: false, sug: null };
ui.secVers = ui.secVers || new Map(); // poliza_id → { vers:[…], sec:{…}|null } | 'cargando' | { error }

const SEC_ESTADO = {
  PENDIENTE: ['En cola', 'bg-slate-100 text-slate-800'], PEDIDO: ['Pedido al INS', 'bg-sky-100 text-sky-900'], RECIBIDO: ['Recibido: por aplicar', 'bg-indigo-100 text-indigo-900'],
  APLICADO: ['Aplicado', 'bg-emerald-100 text-emerald-900'], SIN_CAMBIOS: ['Sin cambios', 'bg-teal-100 text-teal-900'], POR_REVISAR: ['Por revisar', 'bg-amber-100 text-amber-950'],
  NO_AUTORIZADO: ['No pertenece a esta cartera', 'bg-slate-200 text-slate-700'], ERROR: ['Error', 'bg-rose-100 text-rose-900'], CANCELADO: ['Cancelado', 'bg-slate-200 text-slate-500']
};
const SEC_MOTIVO = {
  SOCIEDAD_NO_CALZA: 'El código de intermediario del PDF no es el de la sociedad activa (o la sociedad no tiene código del INS). Corrija el código en Parámetros y vuelva a aplicar.',
  NUMERO_NO_CALZA: 'El número de póliza del PDF no coincide con el de la solicitud.',
  POLIZA_NUEVA_SIN_DUENO: 'Póliza nueva: la cédula del usuario SEC no identifica a un solo intermediario. Elija el dueño.',
  PAGO_CONTRADICE: 'El pago que reporta el INS contradice un pago real ya registrado: revise los recibos antes de continuar.',
  LECTURA_INCOMPLETA: 'El PDF no se pudo leer completo. Reenvíe la solicitud o cárguelo a mano desde «Cargar un PDF a mano».',
  SIN_SOLICITUD: 'Llegó un correo del INS sin solicitud previa: se registró para revisión.'
};
const SEC_RECHAZO = { NUMERO_NO_VALIDO: 'Número no válido', FALTA_MODULO: 'Falta el módulo (16 caracteres)', MODULO_ANTERIOR: 'Módulo anterior al de la cartera', OTRA_CARTERA: 'Es de otra cartera', YA_EN_COLA: 'Ya estaba en cola' };
const SEC_AYUDA = 'Pide al INS las condiciones particulares de cada póliza. Es lento y corre en segundo plano (puede cerrar esta pantalla): un bot externo hace el pedido en el portal SEC y lee el correo; aquí ve la cola y aplica lo recibido. Las credenciales del INS nunca entran a SmartSeguro.';

// ---------- Carga desde la base ----------
async function cargarSec(silencioso) {
  const X = ui.sec, sid = S.sociedadId; if (!sid) return; X.cargando = true; X.error = '';
  try {
    const cols = 'id,lote_id,poliza_id,owner_id,poliza14,modulo,es_rt,modo,cedula_sec,estado,motivo,intentos,error,version_id,recibo_extra_id,pedido_en,recibido_en,aplicado_en,created_at,updated_at,em_tipo:resultado->emision->emision->>tipo,clase:resultado->emision->poliza->datos_auto->>clase_tarifaria';
    const [filas, lotes, trasl] = await Promise.all([
      fetchAll('sec_solicitudes', x => x.eq('sociedad_id', sid).order('created_at', { ascending: false }).order('id'), cols),
      fetchAll('sec_lotes', x => x.eq('sociedad_id', sid).order('created_at', { ascending: false }).order('id')),
      fetchAll('traslapes', x => x.eq('sociedad_id', sid).order('created_at', { ascending: false }).order('id'))
    ]);
    if (sid !== S.sociedadId) return;
    X.filas = filas; X.lotes = lotes; X.trasl = trasl; X.sociedad = sid; X.cargado = true;
  } catch (e) { X.error = errMsg(e); X.filas = []; X.lotes = []; X.trasl = []; X.sociedad = sid; X.cargado = true; }
  finally { X.cargando = false; if (!silencioso || S.vista === 'sec') render(); }
}
function invalidarSec() { ui.sec.cargado = false; ui.sec.sociedad = null; }
function dispararSec() { const X = ui.sec; if (S.sociedadId && (!X.cargado || X.sociedad !== S.sociedadId) && !X.cargando) { X.cargando = true; setTimeout(cargarSec, 0); } }
const secPorEstado = e => ui.sec.filas.filter(f => f.estado === e);
const secPorAplicar = () => secPorEstado('RECIBIDO');
const secTraslPend = () => (ui.sec.trasl || []).filter(t => t.estado === 'PENDIENTE');
const secActivas = () => ui.sec.filas.some(f => f.estado === 'PENDIENTE' || f.estado === 'PEDIDO');
// Mientras haya solicitudes en cola y la pantalla esté abierta, se refresca sola (cada 30 s).
setInterval(() => { if (S.perfil && S.vista === 'sec' && !ui.modal && !ui.tarea && !ui.sec.cargando && secActivas()) cargarSec(true); }, 30000);

// ---------- Menú: submenú dentro de Capturas ----------
(function () {
  const nv = navItems;
  navItems = function () {
    const l = nv(); dispararSec();
    const n = secPorAplicar().length + secPorEstado('POR_REVISAR').length + secTraslPend().length, i = l.findIndex(x => x[0] === 'capturas');
    l.splice(i + 1, 0, ['sec', '↳ Capturas SEC del INS', '🛰️', n ? `<span title="Condiciones por aplicar o revisar y traslapes por resolver" class="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-black cursor-help bg-indigo-600 text-white">${n}</span>` : '']);
    return l;
  };
})();

// ---------- Cédula del usuario SEC ----------
function secCedulaPropia() {
  if (rol() === 'AGENTE') return String(S.perfil.cedula || '').replace(/\D/g, '');
  if (esAsist()) { const o = getOwners().find(x => x.id === S.perfil.agente_id); return String((o && o.cedula) || '').replace(/\D/g, ''); }
  return '';
}
const secEsINS = p => { try { return esAseguradoraINS(p.aseguradora_id); } catch (_) { return false; } };

// ---------- Números de póliza de un Excel ----------
const SEC_RE_NUM = /^(\d{4}[A-Z]{3}\d{9}|\d{4}[A-Z]{3}\d{7})$/;
function secNumerosDeLibro(wb) {
  const set = new Set(); const sinMod = [];
  wb.SheetNames.forEach(nom => {
    const m = XLSX.utils.sheet_to_json(wb.Sheets[nom], { header: 1, defval: '', raw: false });
    if (!m.length) return;
    let col = -1, h = 0;
    for (; h < Math.min(6, m.length) && col < 0; h++) col = (m[h] || []).findIndex(x => /^(n[úu]mero de )?p[óo]liza\b|^poliza$|^numeropoliza$/i.test(String(x).trim()));
    const desde = col >= 0 ? h : 0;
    m.slice(desde).forEach(fila => {
      const celdas = col >= 0 ? [fila[col]] : fila;
      celdas.forEach(c => {
        const n = String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
        if (SEC_RE_NUM.test(n) || (col >= 0 && /^\d{7,8}$/.test(n))) set.add(n);
      });
    });
  });
  return [...set];
}
ARCHIVOS['sec-excel'] = async files => {
  const f = files[0]; if (!f) return;
  const wb = await leerLibro(f); const nums = secNumerosDeLibro(wb);
  if (!nums.length) throw new Error('No se encontraron números de póliza del INS en el archivo (16 caracteres, o RT de 7-8 dígitos bajo un encabezado «Póliza»).');
  secNuevo({ numeros: nums, origen: 'EXCEL', nombre: f.name }); render();
};
function secNuevo(p) {
  const X = ui.sec, prev = X.nuevo || {};
  X.nuevo = { numeros: [], origen: 'EXCEL', nombre: '', modo: prev.modo || 'VIGENTE', cedula: prev.cedula || secCedulaPropia(), ...p };
  if (rol() === 'AGENTE' || esAsist()) X.nuevo.cedula = secCedulaPropia();
}
ACC['sec-cartera'] = el => {
  const tipo = el.dataset.t, hechas = new Set(ui.sec.filas.filter(f => f.estado === 'APLICADO' || f.estado === 'SIN_CAMBIOS').map(f => f.poliza14));
  let l = polVisibles().filter(p => secEsINS(p) && calcularCicloVida(p).estado === 'Vigente');
  if (tipo === 'SIN') l = l.filter(p => !hechas.has(String(p.numero_poliza).slice(0, 14)) && !hechas.has(String(p.numero_poliza)));
  if (!l.length) throw new Error('No hay pólizas del INS que cumplan ese criterio en la cartera visible.');
  secNuevo({ numeros: l.map(p => p.numero_poliza), origen: 'CARTERA', nombre: tipo === 'SIN' ? 'Pólizas INS vigentes sin condiciones aplicadas' : 'Pólizas INS vigentes' }); render();
};
ACC['sec-nuevo-quitar'] = () => { ui.sec.nuevo = null; render(); };
CAMBIOS['sec-nuevo'] = el => { const N = ui.sec.nuevo; if (!N) return; if (el.name === 'sec_modo') N.modo = el.value; if (el.name === 'sec_ced') N.cedula = el.value; render(); };

ACC['sec-encolar'] = async () => {
  const N = ui.sec.nuevo; if (!N || !N.numeros.length) throw new Error('Elija primero las pólizas.');
  const ced = String(N.cedula || '').replace(/\D/g, '');
  if (!/^\d{9,12}$/.test(ced)) throw new Error('Escriba la cédula del usuario SEC (9 a 12 dígitos).');
  const rt = N.numeros.filter(n => /^\d{7,8}$/.test(n)).length;
  const ok = await confirmarAccion({
    titulo: 'Confirmar el pedido al INS',
    filas: [['Sociedad activa', sociedadTxt()], ['Usuario SEC (cédula)', `<span class="font-mono">${escapeHtml(ced)}</span>`], ['Pólizas', `${N.numeros.length}${rt ? ` (${rt} de Riesgos del Trabajo: solo su última versión)` : ''}`], ['Modo', N.modo === 'HISTORICO' ? 'HISTÓRICO: del módulo vigente hacia atrás hasta 00' : 'VIGENTE: solo el módulo actual'], ['Origen', escapeHtml(N.nombre || N.origen)]],
    avisos: N.modo === 'HISTORICO' ? ['El histórico pide un módulo por póliza hacia atrás: tarda mucho más (≈1 minuto por póliza). Los módulos anteriores crean recibos históricos sin pagos ni comisiones.'] : [],
    check: 'Confirmo la sociedad activa y el usuario SEC con el que se pedirán las condiciones.', boton: 'Poner en cola'
  });
  if (!ok) return;
  await conTarea('sec', async () => {
    const r = await q(sb.rpc('crear_lote_sec', { p: { sociedad_id: S.sociedadId, cedula_sec: ced, modo: N.modo, origen: N.origen === 'VENCIMIENTOS' ? 'VENCIMIENTOS' : (N.origen || 'EXCEL'), polizas: N.numeros } }));
    ui.sec.resultado = r; ui.sec.nuevo = null; ui.sec.tab = 'COLA'; invalidarSec();
    toast(`${r.en_cola} póliza(s) en cola${(r.rechazadas || []).length ? ` · ${r.rechazadas.length} rechazada(s)` : ''}.`, (r.rechazadas || []).length ? 'warning' : 'success');
  });
};
TAREA_ETQ.sec = 'Procesando condiciones del INS';
ACC['sec-resultado-cerrar'] = () => { ui.sec.resultado = null; render(); };
ACC['sec-tab'] = el => { ui.sec.tab = el.dataset.t; ui.sec.verTrasl = false; render(); };
ACC['sec-recargar'] = () => { invalidarSec(); dispararSec(); render(); };

// ---------- Aplicar ----------
ACC['sec-aplicar-todo'] = async () => {
  const ids = secPorAplicar().filter(f => !secFaltaClase(f)).map(f => f.id); if (!ids.length) throw new Error('No hay condiciones recibidas por aplicar (las de Autos sin clase tarifaria se cargan a mano).');
  const ok = await confirmarAccion({ titulo: 'Aplicar las condiciones recibidas', filas: [['Sociedad activa', sociedadTxt()], ['Solicitudes', String(ids.length)]],
    avisos: ['Cada póliza se actualiza solo si cambió algo; el dueño y el contacto de una póliza existente no cambian.'], check: 'Entendido: aplicar todo lo recibido.', boton: 'Aplicar' });
  if (!ok) return;
  await conTarea('sec', async () => {
    const r = await q(sb.rpc('aplicar_condiciones_sec_lote', { p_ids: ids }));
    await cargarDatos(); invalidarVerificacion(); invalidarSec(); ui.secVers.clear();
    const c = (r && (r.contadores || r.resumen)) || r || {};
    toast('Condiciones aplicadas. ' + Object.entries(c).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k}: ${v}`).join(' · '));
  });
};
ACC['sec-aplicar-uno'] = el => conTarea('sec', async () => {
  if (secFaltaClase(ui.sec.filas.find(f => f.id === el.dataset.id))) throw new Error('Falta la clase tarifaria: cargue el PDF con «Cargar un PDF a mano» y complétela.');
  const sel = document.querySelector(`[data-sec-owner="${el.dataset.id}"]`);
  const r = await q(sb.rpc('aplicar_condiciones_sec', { p_solicitud: el.dataset.id, p_owner: sel && sel.value ? sel.value : null, p_recibo_extra: null }));
  await cargarDatos(); invalidarVerificacion(); invalidarSec(); ui.secVers.clear();
  toast(`Resultado: ${(SEC_ESTADO[r.estado] || [r.estado])[0]}${r.motivo ? ' · ' + r.motivo : ''}`, r.estado === 'POR_REVISAR' ? 'warning' : 'success');
});

// ---------- Vista ----------
const secPol = f => (f.poliza14 || '') + (f.modulo || '');
// Autos sin clase tarifaria no se aplica desde la cola: se carga el PDF a mano y ahí se completa.
const secFaltaClase = f => !!f && f.em_tipo === 'AUT' && !f.clase;
const secFilaPol = f => S.polizas.find(p => p.id === f.poliza_id);
function secTabla(lista, modo) {
  if (!lista.length) return '<div class="p-8 text-center text-sm text-slate-400">No hay registros en esta pestaña.</div>';
  const owners = getOwners();
  const fila = f => {
    const e = SEC_ESTADO[f.estado] || [f.estado, 'bg-slate-100'], p = secFilaPol(f);
    let accion = '';
    if (modo === 'REVISAR') {
      const sinDueno = f.motivo === 'POLIZA_NUEVA_SIN_DUENO';
      accion = `${sinDueno && esAdmin() ? `<select data-sec-owner="${f.id}" class="${SEL}"><option value="">— Dueño —</option>${owners.map(o => `<option value="${o.id}">${mayusHtml(o.nombre)}</option>`).join('')}</select> ` : ''}<button data-act="sec-aplicar-uno" data-id="${f.id}" class="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[10px] font-extrabold">${sinDueno ? 'Aplicar con este dueño' : 'Reaplicar'}</button>`;
    } else if (f.estado === 'RECIBIDO') accion = `<button data-act="sec-aplicar-uno" data-id="${f.id}" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[10px] font-extrabold">Aplicar</button>`;
    return `<tr><td class="px-2 py-1.5 font-mono">${p ? `<button data-act="pol-ficha" data-id="${p.id}" class="font-bold hover:underline">${escapeHtml(secPol(f))}</button>` : escapeHtml(secPol(f))}${f.es_rt ? ' <span class="px-1 rounded bg-orange-100 text-orange-900 text-[9px] font-bold">RT</span>' : ''}${!f.poliza_id ? ' <span class="px-1 rounded bg-emerald-100 text-emerald-900 text-[9px] font-bold">nueva</span>' : ''}</td>
      <td class="px-2 py-1.5">${p ? mayusHtml(clienteDe(p).nombre || '') : '<span class="text-slate-400">—</span>'}</td>
      <td class="px-2 py-1.5 text-[10px]">${f.modo === 'HISTORICO' ? 'Histórico' : 'Vigente'}</td>
      <td class="px-2 py-1.5"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${e[1]}">${escapeHtml(e[0])}</span>${f.motivo ? `<div class="text-[10px] text-amber-900 max-w-xs mt-0.5">${escapeHtml(SEC_MOTIVO[f.motivo] || f.motivo)}</div>` : ''}${f.error && f.estado !== 'NO_AUTORIZADO' ? `<div class="text-[10px] text-rose-800 max-w-xs">${escapeHtml(f.error)}</div>` : ''}</td>
      <td class="px-2 py-1.5 font-mono text-[10px]">${fmtFecha(String(f.created_at).slice(0, 10))}${f.aplicado_en ? `<div>aplicado ${fmtFecha(String(f.aplicado_en).slice(0, 10))}</div>` : ''}${f.intentos ? `<div>intentos: ${f.intentos}</div>` : ''}</td>
      <td class="px-2 py-1.5 text-right whitespace-nowrap">${accion}</td></tr>`;
  };
  return `<table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2 py-1.5">Póliza y módulo</th><th class="px-2 py-1.5">Asegurado</th><th class="px-2 py-1.5">Modo</th><th class="px-2 py-1.5">Estado</th><th class="px-2 py-1.5">Fechas</th><th class="px-2 py-1.5"></th></tr></thead>
    <tbody class="divide-y divide-slate-100">${lista.slice(0, 400).map(fila).join('')}</tbody></table>${lista.length > 400 ? `<div class="p-2 text-[11px] text-slate-500">Se muestran 400 de ${lista.length}.</div>` : ''}`;
}
function secPanelNuevo() {
  const N = ui.sec.nuevo, propia = rol() === 'AGENTE' || esAsist();
  const cartera = `<div class="flex flex-wrap gap-2">
    <button data-act="sec-cartera" data-t="SIN" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold hover:bg-slate-50">Pólizas INS vigentes sin condiciones aplicadas</button>
    <button data-act="sec-cartera" data-t="TODAS" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold hover:bg-slate-50">Todas las pólizas INS vigentes</button>
    <label class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer"><input type="file" data-file="sec-excel" accept=".xlsx,.xls,.csv" class="hidden">📂 Subir Excel con las pólizas</label></div>`;
  if (!N) return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2"><div class="text-sm font-extrabold text-slate-900">Nuevo pedido de condiciones</div>
    <p class="text-[11px] text-slate-500">Elija las pólizas: las de su cartera, o un Excel (columna «Póliza» o números de 16 caracteres). El INS decide qué entrega según el usuario SEC.</p>${cartera}</div>`;
  const mod = N.modo, nRt = N.numeros.filter(n => /^\d{7,8}$/.test(n)).length;
  return `<div class="bg-white rounded-2xl border border-indigo-300 p-4 shadow-sm space-y-3"><div class="flex items-start justify-between gap-2"><div><div class="text-sm font-extrabold text-slate-900">Nuevo pedido: ${N.numeros.length} póliza(s)</div><div class="text-[11px] text-slate-500">${escapeHtml(N.nombre || N.origen)}${nRt ? ` • ${nRt} RT (solo última versión)` : ''}</div></div><button data-act="sec-nuevo-quitar" class="px-2.5 py-1 rounded-lg border border-slate-300 text-[11px] font-bold">Quitar</button></div>
    <div class="grid sm:grid-cols-2 gap-3">
      <div><label class="block text-xs font-bold text-slate-700 mb-1">Modo</label><select name="sec_modo" data-act-change="sec-nuevo" class="${INPUT}"><option value="VIGENTE" ${mod === 'VIGENTE' ? 'selected' : ''}>Vigente: solo el módulo actual</option><option value="HISTORICO" ${mod === 'HISTORICO' ? 'selected' : ''}>Histórico: del actual hacia atrás hasta 00 (carga inicial)</option></select></div>
      <div><label class="block text-xs font-bold text-slate-700 mb-1">Cédula del usuario SEC *</label><input name="sec_ced" data-act-change="sec-nuevo" value="${escapeHtml(N.cedula || '')}" ${propia ? 'readonly' : ''} placeholder="Cédula con la que se entra al portal SEC" class="${INPUT} font-mono">${propia ? '<div class="text-[10px] text-slate-500 mt-0.5">Solo puede usar el usuario SEC de su intermediario.</div>' : '<div class="text-[10px] text-slate-500 mt-0.5">Usuario maestro de la sociedad: se descargan todas; usuario de un corredor/agente: solo su cartera.</div>'}</div></div>
    <div class="flex justify-end gap-2"><button data-act="sec-encolar" ${ocupado('sec') ? 'disabled' : ''} class="px-4 py-2.5 rounded-xl bg-indigo-700 text-white text-xs font-extrabold disabled:opacity-40">Poner en cola…</button></div></div>`;
}
function secPanelSugerencias() {
  const G = ui.sec.sug; if (!G || (!G.modulo.length && !G.endoso.length)) return '';
  return `<div class="p-3 rounded-xl bg-sky-50 border border-sky-300 text-xs text-sky-950 space-y-2"><div class="flex items-start justify-between gap-2"><div class="font-extrabold">💡 Del último listado de vencimientos cargado (${fmtFecha(G.fecha)})</div><button data-act="sec-sug-cerrar" class="px-2 py-0.5 rounded-lg border border-sky-300 text-[10px] font-bold">Descartar</button></div>
    ${G.modulo.length ? `<div>${G.modulo.length} póliza(s) cambiaron de módulo: conviene pedir su SEC. <button data-act="sec-sug-pedir" class="ml-1 px-2.5 py-1 rounded-lg bg-sky-800 text-white text-[10px] font-extrabold">Pedir SEC (vigente) de estas ${G.modulo.length}</button></div>` : ''}
    ${G.endoso.length ? `<details><summary class="cursor-pointer font-bold">⚠️ ${G.endoso.length} póliza(s) con posible endoso sin registrar (cambió cuota, monto, forma de pago o referencia sin cambio de módulo)</summary><ul class="mt-1 list-disc pl-5 text-[11px]">${G.endoso.slice(0, 60).map(x => `<li><span class="font-mono">${escapeHtml(x.numero)}</span>: ${escapeHtml(x.cambios.join(', '))}</li>`).join('')}${G.endoso.length > 60 ? `<li>… y ${G.endoso.length - 60} más</li>` : ''}</ul><div class="text-[10px] mt-1">Solo es un aviso: no se pidió nada ni se tocó ningún recibo. Si corresponde a un endoso, regístrelo desde la ficha («+ Recibo extraordinario») o pida su SEC.</div></details>` : ''}</div>`;
}
ACC['sec-sug-cerrar'] = () => { ui.sec.sug = null; secGuardarSug(); render(); };
ACC['sec-sug-pedir'] = () => { const G = ui.sec.sug; if (!G || !G.modulo.length) return; secNuevo({ numeros: G.modulo, origen: 'VENCIMIENTOS', nombre: `Pólizas con módulo nuevo en el listado del ${fmtFecha(G.fecha)}`, modo: 'VIGENTE' }); render(); };

VISTAS.sec = () => {
  const X = ui.sec; dispararSec(); const listo = X.cargado && X.sociedad === S.sociedadId;
  const nE = e => X.filas.filter(f => f.estado === e).length;
  const tile = (n, t, cls) => `<div class="p-2.5 rounded-xl border text-center ${cls}"><div class="text-lg font-black">${n}</div><div class="text-[10px] font-bold uppercase">${t}</div></div>`;
  const TABS = [['COLA', 'Solicitudes'], ['REVISAR', `Por revisar (${nE('POR_REVISAR')})`], ['APLICADOS', 'Aplicados'], ['HISTORIAL', 'Historial']];
  let cuerpo;
  if (!listo) cuerpo = '<div class="p-10 text-center text-sm text-slate-500">Leyendo la cola de condiciones…</div>';
  else if (X.error) cuerpo = `<div class="p-6 text-center text-sm text-rose-800">No se pudo leer la cola: ${escapeHtml(X.error)}</div>`;
  else if (X.tab === 'REVISAR') cuerpo = secTabla(X.filas.filter(f => f.estado === 'POR_REVISAR'), 'REVISAR');
  else if (X.tab === 'APLICADOS') cuerpo = secTabla(X.filas.filter(f => f.estado === 'APLICADO' || f.estado === 'SIN_CAMBIOS'), 'APLICADOS');
  else if (X.tab === 'HISTORIAL') cuerpo = secHistorial();
  else cuerpo = secTabla(X.filas.filter(f => ['PENDIENTE', 'PEDIDO', 'RECIBIDO', 'ERROR', 'NO_AUTORIZADO'].includes(f.estado)), 'COLA');
  const res = X.resultado ? `<div class="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-xs text-emerald-950 space-y-1"><div class="flex justify-between gap-2"><div class="font-extrabold">Pedido registrado: ${X.resultado.en_cola} póliza(s) en cola.</div><button data-act="sec-resultado-cerrar" class="px-2 py-0.5 rounded-lg border border-emerald-300 text-[10px] font-bold">Cerrar</button></div>
    ${(X.resultado.rechazadas || []).length ? `<details open><summary class="cursor-pointer font-bold">${X.resultado.rechazadas.length} rechazada(s)</summary><ul class="list-disc pl-5 text-[11px]">${X.resultado.rechazadas.slice(0, 50).map(r => `<li><span class="font-mono">${escapeHtml(r.poliza)}</span>: ${escapeHtml(SEC_RECHAZO[r.motivo] || r.motivo)}</li>`).join('')}${X.resultado.rechazadas.length > 50 ? `<li>… y ${X.resultado.rechazadas.length - 50} más</li>` : ''}</ul></details>` : ''}</div>` : '';
  const porAplicar = secPorAplicar().length;
  return `<div class="space-y-4">${cabecera('Capturas SEC del INS — condiciones particulares', 'Cola de condiciones particulares de las pólizas del INS. Trabaja en segundo plano: puede cerrar esta pantalla.',
      `${btnAyuda('sec')}<button data-act="emi-abrir" class="px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-extrabold">📄 Cargar un PDF a mano</button><button data-act="sec-recargar" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white">🔄 Actualizar</button>`)}
    ${secAvisoTraslapes()}${secPanelSugerencias()}${res}${secPanelNuevo()}
    <div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">${tile(nE('PENDIENTE'), 'En cola', 'bg-slate-50 border-slate-200')}${tile(nE('PEDIDO'), 'Pedidas', 'bg-sky-50 border-sky-200')}${tile(nE('RECIBIDO'), 'Por aplicar', 'bg-indigo-50 border-indigo-200')}${tile(nE('POR_REVISAR'), 'Por revisar', 'bg-amber-50 border-amber-200')}${tile(nE('APLICADO'), 'Aplicadas', 'bg-emerald-50 border-emerald-200')}${tile(nE('SIN_CAMBIOS'), 'Sin cambios', 'bg-teal-50 border-teal-200')}${tile(nE('NO_AUTORIZADO'), 'No pertenece', 'bg-slate-50 border-slate-200')}${tile(nE('ERROR'), 'Con error', 'bg-rose-50 border-rose-200')}</div>
    <div class="flex flex-wrap items-center justify-between gap-2"><div class="flex flex-wrap gap-1" role="tablist">${TABS.map(([k, l]) => `<button data-act="sec-tab" data-t="${k}" class="px-3 py-1.5 rounded-xl text-[11px] font-extrabold border ${X.tab === k ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-600 border-slate-200'}">${l}</button>`).join('')}</div>
      ${porAplicar ? `<button data-act="sec-aplicar-todo" ${ocupado('sec') ? 'disabled' : ''} class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold disabled:opacity-40">✔ Aplicar todo lo recibido (${porAplicar})</button>` : ''}</div>
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">${cuerpo}</div></div>`;
};
function secHistorial() {
  const L = ui.sec.lotes; if (!L.length) return '<div class="p-8 text-center text-sm text-slate-400">Aún no hay pedidos.</div>';
  const por = new Map(); ui.sec.filas.forEach(f => { const o = por.get(f.lote_id) || {}; o[f.estado] = (o[f.estado] || 0) + 1; por.set(f.lote_id, o); });
  return `<table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white sticky top-0"><tr><th class="px-2 py-1.5">Fecha</th><th class="px-2 py-1.5">Modo</th><th class="px-2 py-1.5">Origen</th><th class="px-2 py-1.5">Usuario SEC</th><th class="px-2 py-1.5 text-right">Pólizas</th><th class="px-2 py-1.5">Estado actual</th><th class="px-2 py-1.5">Rechazadas</th></tr></thead>
    <tbody class="divide-y divide-slate-100">${L.map(l => { const o = por.get(l.id) || {}; return `<tr><td class="px-2 py-1.5 font-mono">${fmtFecha(String(l.created_at).slice(0, 10))}</td><td class="px-2 py-1.5">${l.modo === 'HISTORICO' ? 'Histórico' : 'Vigente'}</td><td class="px-2 py-1.5">${escapeHtml(l.origen || '')}</td><td class="px-2 py-1.5 font-mono">${escapeHtml(l.cedula_sec || '')}</td><td class="px-2 py-1.5 text-right">${l.total}</td><td class="px-2 py-1.5">${Object.entries(o).map(([e, n]) => `${(SEC_ESTADO[e] || [e])[0]}: ${n}`).join(' · ')}</td><td class="px-2 py-1.5">${(l.rechazadas || []).length}</td></tr>`; }).join('')}</tbody></table>`;
}

// ---------- Sugerencias y aviso «posible endoso sin registrar» (tras un listado de vencimientos) ----------
const SEC_PREF_SUG = 'secSugerencias';
function secGuardarSug() { try { savePrefs({ [SEC_PREF_SUG]: { ...(loadPrefs()[SEC_PREF_SUG] || {}), [S.sociedadId]: ui.sec.sug } }); } catch (_) {} }
function secLeerSug() { try { const g = (loadPrefs()[SEC_PREF_SUG] || {})[S.sociedadId]; return g && g.modulo ? g : null; } catch (_) { return null; } }
// Compara cada fila que se actualiza con la póliza existente (antes de aplicar). El módulo distinto sugiere el SEC;
// otros cambios con el mismo módulo se avisan como posible endoso sin registrar. No toca nada.
function secDetectarCambios(plan) {
  const modulo = [], endoso = []; const porId = new Map((S.polizas || []).map(p => [p.id, p]));
  (plan.actualizadas || []).forEach(f => {
    const ex = porId.get(f._exId); if (!ex || !secEsINS(ex)) return;
    const nuevo = String(f.numeroPoliza || ''), viejo = String(ex.numero_poliza || '');
    if (nuevo.length === 16 && viejo.length === 16 && nuevo.slice(0, 14) === viejo.slice(0, 14) && nuevo.slice(-2) !== viejo.slice(-2)) { modulo.push(nuevo); return; }
    const cambios = [];
    const dif = (a, b, tol) => a != null && b != null && Math.abs(Number(a) - Number(b)) > tol;
    if (f.prima != null && dif(f.prima, ex.prima_total, ex.moneda === 'USD' ? 1 : 500)) cambios.push(`cuota ${fmtMonto(ex.prima_total, ex.moneda)} → ${fmtMonto(f.prima, f.moneda || ex.moneda)}`);
    if (f.formaPago && ex.forma_pago && f.formaPago !== ex.forma_pago) cambios.push(`forma de pago ${ex.forma_pago} → ${f.formaPago}`);
    if (f.referencia && ex.referencia && String(f.referencia).toUpperCase() !== String(ex.referencia).toUpperCase()) cambios.push(`referencia ${ex.referencia} → ${f.referencia}`);
    if (f.subline && ex.subline !== undefined && ex.subline && String(f.subline) !== String(ex.subline)) cambios.push('SUBLINE');
    if (cambios.length) endoso.push({ numero: nuevo, cambios });
  });
  return { modulo: [...new Set(modulo)], endoso };
}
// El plan se captura justo antes de «Cargar pólizas» (con los datos de antes de aplicar); las sugerencias se guardan solo si la carga terminó
// (la pantalla cierra ui.cap). Solo avisa: no crea lotes ni toca recibos.
envolver('cap-aplicar', async () => {
  try { const c = ui.cap; if (!c || !c.filas) return {}; return { det: secDetectarCambios(planificarImportacion(filasCaptura(), ownerCaptura(), !!c.reasignar)) }; } catch (_) { return {}; }
}, async ctx => {
  if (!ctx || !ctx.det || ui.cap) return; // ui.cap sigue abierta: la carga no se hizo (canceló o falló)
  if (!ctx.det.modulo.length && !ctx.det.endoso.length) return;
  ui.sec.sug = { fecha: getTodayISO(), modulo: ctx.det.modulo, endoso: ctx.det.endoso }; secGuardarSug(); render();
});

// ---------- Traslapes (cajero y vencimientos) ----------
const TRASL_MOTIVO = { CALZA_AMBOS: 'El monto calza con la cuota y con un extraordinario pendiente', VARIOS_CANDIDATOS: 'Hay varios extraordinarios pendientes que calzan', NO_CALZA_CUOTA: 'Hay un extraordinario pendiente y la línea no calza con la cuota' };
const TRASL_ESTADO = { PENDIENTE: 'Pendiente', LIGADO_CUOTA: 'Ligado a la cuota', LIGADO_EXTRA: 'Ligado al extraordinario', CREADO_EXTRA: 'Extraordinario creado', DESESTIMADO: 'Desestimado' };
function secAvisoTraslapes() {
  const n = secTraslPend().length; if (!n) return '';
  return `<div class="px-3 py-2 rounded-xl bg-orange-50 border border-orange-300 text-xs font-bold text-orange-950 flex flex-wrap items-center justify-between gap-2"><span>🔀 ${n} traslape(s) por resolver: una línea del cajero o del listado de vencimientos puede ser una cuota o un recibo extraordinario. Nunca se elige sola.</span><button data-act="sec-trasl-ver" class="px-3 py-1.5 rounded-lg bg-orange-700 text-white text-[11px] font-extrabold">Ver traslapes</button></div>`;
}
ACC['sec-trasl-ver'] = () => { ui.sec.verTrasl = true; if (S.vista === 'sec') ui.sec.tab = 'COLA'; S.vista = 'conciliacion'; render(); };
ACC['sec-trasl-salir'] = () => { ui.sec.verTrasl = false; render(); };
function secVistaTraslapes() {
  const lista = ui.sec.trasl, pend = lista.filter(t => t.estado === 'PENDIENTE'), hechos = lista.filter(t => t.estado !== 'PENDIENTE').slice(0, 30);
  const fila = t => {
    const p = S.polizas.find(x => x.id === t.poliza_id), pend = t.estado === 'PENDIENTE';
    return `<tr><td class="px-2 py-1.5">${t.fuente === 'CAJERO' ? '🧾 Cajero' : '📥 Vencimientos'}</td><td class="px-2 py-1.5 font-mono">${p ? `<button data-act="pol-ficha" data-id="${p.id}" class="font-bold hover:underline">${escapeHtml(p.numero_poliza)}</button>` : '—'}</td>
      <td class="px-2 py-1.5 font-mono">${fmtFecha(t.fecha)}</td><td class="px-2 py-1.5 text-right tabular-nums">${fmtMonto(t.monto, t.moneda)}</td><td class="px-2 py-1.5">${escapeHtml(TRASL_MOTIVO[t.motivo] || t.motivo || '')}</td>
      <td class="px-2 py-1.5 text-right whitespace-nowrap">${pend ? ['CUOTA', 'EXTRA', 'CREAR_EXTRA', 'DESESTIMAR'].map(a => `<button data-act="sec-trasl-res" data-id="${t.id}" data-a="${a}" class="px-2 py-1 rounded-lg ${a === 'DESESTIMAR' ? 'border border-slate-300' : 'bg-slate-900 text-white'} text-[10px] font-extrabold">${{ CUOTA: 'Ligar a la cuota', EXTRA: 'Ligar al extraordinario', CREAR_EXTRA: 'Crear extraordinario', DESESTIMAR: 'Desestimar' }[a]}</button>`).join(' ') : `<span class="text-slate-500">${escapeHtml(TRASL_ESTADO[t.estado] || t.estado)}</span>`}</td></tr>`;
  };
  const tabla = l => `<table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white"><tr><th class="px-2 py-1.5">Fuente</th><th class="px-2 py-1.5">Póliza</th><th class="px-2 py-1.5">Fecha</th><th class="px-2 py-1.5 text-right">Monto</th><th class="px-2 py-1.5">Por qué es un traslape</th><th class="px-2 py-1.5"></th></tr></thead><tbody class="divide-y divide-slate-100">${l.map(fila).join('')}</tbody></table>`;
  return `<div class="space-y-4">${cabecera('Traslapes por resolver', 'Líneas del cajero o de vencimientos que podrían ser una cuota o un recibo extraordinario. Usted decide; la base registra la decisión.', '<button data-act="sec-trasl-salir" class="px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white">← Volver</button>')}
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">${pend.length ? tabla(pend) : '<div class="p-8 text-center text-sm text-slate-400">No hay traslapes pendientes.</div>'}</div>
    ${hechos.length ? `<details><summary class="cursor-pointer text-xs font-bold text-slate-700">Resueltos recientemente (${hechos.length})</summary><div class="mt-2 bg-white rounded-2xl border border-slate-200 overflow-x-auto">${tabla(hechos)}</div></details>` : ''}</div>`;
}
// El aviso y la lista se montan sobre las vistas de las cargas (Conciliación del cajero y Capturas).
['conciliacion', 'capturas'].forEach(k => {
  const o = VISTAS[k]; if (!o) return;
  VISTAS[k] = () => { dispararSec(); if (ui.sec.verTrasl && k === 'conciliacion') return secVistaTraslapes(); return secAvisoTraslapes() + o(); };
});
ACC['sec-trasl-res'] = el => {
  const t = ui.sec.trasl.find(x => x.id === el.dataset.id), a = el.dataset.a; if (!t) return;
  const p = S.polizas.find(x => x.id === t.poliza_id);
  const cand = (t.extras_candidatos || []).map(id => ui.verif.idx.get(id)).filter(Boolean);
  const cab = `<div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Póliza <strong class="font-mono">${escapeHtml(p ? p.numero_poliza : '')}</strong> • ${fmtFecha(t.fecha)} • <strong>${fmtMonto(t.monto, t.moneda)}</strong> (${t.fuente === 'CAJERO' ? 'cajero' : 'vencimientos'})</div>`;
  let cuerpo = '';
  if (a === 'CUOTA') cuerpo = `<p>La línea se liga a la cuota ordinaria de la póliza (${t.recibo_ordinario_id ? 'la que calzó' : 'elegida por la base'}).</p>`;
  else if (a === 'EXTRA') cuerpo = cand.length ? selectCampo('recibo', 'Recibo extraordinario', cand.map(v => [v.id, `${secTipoExtra(v.tipo_extra)} • ${fmtFecha(v.vigencia_desde)} • ${fmtMonto(v.monto_confirmado ?? v.monto_esperado ?? 0, v.moneda)}`]), cand[0].id, true) : '<div class="p-2 rounded-lg bg-amber-50 border border-amber-300">No hay extraordinarios candidatos cargados. Recargue la pantalla.</div>';
  else if (a === 'CREAR_EXTRA') cuerpo = `${selectCampo('tipo', 'Tipo de recibo extraordinario', secTiposExtra(p), 'ENDOSO', true)}${campo('nota', 'Nota (mínimo 5 caracteres)', { req: true })}${campo('referencia_ins', 'Referencia del INS (opcional)')}<p class="text-[11px] text-slate-600">El monto y la fecha son los de la línea.</p>`;
  else cuerpo = `${campo('nota', 'Motivo (mínimo 5 caracteres)', { req: true })}<p class="text-[11px] text-slate-600">La línea del cajero queda desestimada.</p>`;
  abrirModal({ CUOTA: 'Ligar a la cuota', EXTRA: 'Ligar al extraordinario', CREAR_EXTRA: 'Crear recibo extraordinario', DESESTIMAR: 'Desestimar la línea' }[a], `<form data-form="sec-trasl" class="space-y-3 text-xs"><input type="hidden" name="id" value="${t.id}"><input type="hidden" name="a" value="${a}">${cab}${cuerpo}${modalBtns('Resolver')}</form>`);
};
FORMS['sec-trasl'] = fd => conTarea('sec', async () => {
  const a = fd.get('a'), extra = a === 'CREAR_EXTRA' ? { tipo: fd.get('tipo'), nota: String(fd.get('nota') || '').trim(), referencia_ins: String(fd.get('referencia_ins') || '').trim() || null } : null;
  const t = ui.sec.trasl.find(x => x.id === fd.get('id'));
  const r = await q(sb.rpc('resolver_traslape', { p_id: fd.get('id'), p_accion: a, p_recibo: a === 'EXTRA' ? fd.get('recibo') : (a === 'CUOTA' ? (t && t.recibo_ordinario_id) || null : null), p_extra: extra, p_nota: String(fd.get('nota') || '').trim() || null }));
  cerrarModal(); await cargarDatos(); invalidarVerificacion(); dispararVerif(); invalidarSec(); try { invalidarCajero && invalidarCajero(); } catch (_) {}
  toast(`Traslape resuelto: ${TRASL_ESTADO[r.estado] || r.estado}.`);
});

// ---------- Recibos extraordinarios ----------
const EXTRA_TIPO = { ENDOSO: 'Endoso', REHABILITACION: 'Rehabilitación', LIQUIDACION_RT: 'Liquidación RT', CAMBIO_CARACTERISTICAS_RT: 'Cambio de características RT', OTRO: 'Otro' };
const secTipoExtra = t => EXTRA_TIPO[t] || t || 'Extraordinario';
const secEsRT = p => !!p && (/^\d{7,8}$/.test(String(p.numero_poliza || '')) || !!p.datos_rt);
function secTiposExtra(p) { return Object.entries(EXTRA_TIPO).filter(([k]) => secEsRT(p) || !/_RT$/.test(k)); }
function secExtrasDe(p) { return (ui.verif.porPol.get(p.id) || []).filter(v => v.clase === 'EXTRAORDINARIO' && v.estado_efectivo !== 'ANULADO'); }
function secSinDocumento(v) { const r = (S.recibos || []).find(x => x.id === v.id); return !!r && !(r.extra_datos && r.extra_datos.documento); }
ACC['extra-nuevo'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  if (esAsist() && p.owner_id !== S.perfil.agente_id) throw new Error('Solo puede registrar sobre pólizas de su agente.');
  const hoy = getTodayISO();
  abrirModal(`+ Recibo extraordinario — ${p.numero_poliza}`, `<form data-form="extra-nuevo" class="space-y-3 text-xs"><input type="hidden" name="poliza_id" value="${p.id}">
    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">Póliza <strong class="font-mono">${escapeHtml(p.numero_poliza)}</strong> • Moneda de la póliza: <strong>${escapeHtml(p.moneda)}</strong> (el recibo se registra en esa moneda)</div>
    <div class="grid sm:grid-cols-2 gap-3">
      ${selectCampo('tipo', 'Tipo', secTiposExtra(p), 'ENDOSO', true, 'data-act-change="extra-tipo"')}
      ${campo('monto', 'Monto', { req: true, tipo: 'number', extra: 'step="0.01" min="0.01"' })}
      ${campo('fecha', 'Fecha del recibo', { req: true, tipo: 'date', val: hoy })}
      ${campo('vigencia_hasta', 'Vigencia hasta (opcional: por defecto el fin del contrato)', { tipo: 'date' })}
    </div>
    <div id="extra-rehab" class="hidden p-3 rounded-xl bg-violet-50 border border-violet-300 space-y-2">${campo('fecha_rehabilitacion', 'Rehabilita desde (no puede ser futura)', { tipo: 'date', val: hoy })}
      <p class="text-[11px] text-violet-950">Se anulan las cuotas impagas anteriores a esa fecha (sin pago ni marca manual) y, si la póliza estaba cancelada por falta de pago, se reactiva. El lapso sin cobertura queda registrado. Otra causa de cancelación se rechaza.</p></div>
    ${campo('nota', 'Nota (mínimo 5 caracteres)', { req: true })}
    ${campo('referencia_ins', 'Referencia del INS (opcional)')}
    <p class="text-[11px] text-slate-500">Si el INS aún no emitió el documento, queda «sin documento» y puede completarse después con las condiciones (SEC). Sin gracia ni mora: se ve como «Extraordinario pendiente».</p>
    ${modalBtns('Registrar recibo')}</form>`, 'max-w-xl');
};
CAMBIOS['extra-tipo'] = el => { const b = document.getElementById('extra-rehab'); if (b) b.classList.toggle('hidden', el.value !== 'REHABILITACION'); };
FORMS['extra-nuevo'] = fd => conTarea('sec', async () => {
  const tipo = fd.get('tipo'), nota = String(fd.get('nota') || '').trim();
  if (nota.length < 5) throw new Error('La nota es obligatoria (mínimo 5 caracteres).');
  const p = {
    poliza_id: fd.get('poliza_id'), tipo, monto: Number(fd.get('monto')), fecha: fd.get('fecha') || null, vigencia_hasta: fd.get('vigencia_hasta') || null, nota,
    referencia_ins: String(fd.get('referencia_ins') || '').trim() || null
  };
  if (tipo === 'REHABILITACION') p.fecha_rehabilitacion = fd.get('fecha_rehabilitacion') || null;
  const ok = await confirmarAccion({ titulo: 'Confirmar el recibo extraordinario', boton: 'Registrar', filas: [['Póliza', (S.polizas.find(x => x.id === p.poliza_id) || {}).numero_poliza || ''], ['Tipo', secTipoExtra(tipo)], ['Monto', String(p.monto)], ['Fecha', fmtFecha(p.fecha || p.fecha_rehabilitacion)]],
    avisos: tipo === 'REHABILITACION' ? ['Se anularán las cuotas impagas anteriores a la fecha de rehabilitación y, si corresponde, se reactiva la póliza.'] : [], check: 'Confirmo que los datos del recibo son correctos.' });
  if (!ok) return;
  const r = await q(sb.rpc('registrar_recibo_extraordinario', { p }));
  cerrarModal(); await cargarDatos(); invalidarVerificacion(); dispararVerif(); ui.secVers.delete(p.poliza_id); invalidarSec();
  toast(`Recibo extraordinario registrado${r && r.cuotas_inactivadas ? ` · ${r.cuotas_inactivadas} cuota(s) anuladas` : ''}${r && r.poliza_reactivada ? ' · póliza reactivada' : ''}.`);
});
ACC['extra-anular'] = el => {
  abrirModal('Anular recibo extraordinario', `<form data-form="extra-anular" class="space-y-3 text-xs"><input type="hidden" name="id" value="${el.dataset.id}"><input type="hidden" name="pol" value="${el.dataset.pol}">
    <p>Solo se puede anular si no tiene pago. Anular una rehabilitación <strong>no</strong> revive las cuotas que se anularon.</p>${campo('motivo', 'Motivo (mínimo 5 caracteres)', { req: true })}${modalBtns('Anular recibo')}</form>`);
};
FORMS['extra-anular'] = fd => conTarea('sec', async () => {
  const motivo = String(fd.get('motivo') || '').trim(); if (motivo.length < 5) throw new Error('Indique el motivo (mínimo 5 caracteres).');
  await q(sb.rpc('anular_recibo_extraordinario', { p_recibo: fd.get('id'), p_motivo: motivo }));
  cerrarModal(); await cargarDatos(); invalidarVerificacion(); dispararVerif(); ui.secVers.delete(fd.get('pol')); toast('Recibo extraordinario anulado.');
});

// Bloque de extraordinarios (se agrega a «Recibos y pagos» y a «Condiciones» de la ficha)
function bloqueExtraordinarios(p) {
  const l = secExtrasDe(p);
  const btn = (!esAsist() || p.owner_id === S.perfil.agente_id) ? `<button data-act="extra-nuevo" data-id="${p.id}" class="px-3 py-1.5 rounded-lg bg-violet-700 text-white text-[11px] font-extrabold">+ Recibo extraordinario</button>` : '';
  const filas = l.map(v => `<tr><td class="px-2 py-1.5">${escapeHtml(secTipoExtra(v.tipo_extra))}${secSinDocumento(v) ? ' <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-950 text-[9px] font-bold" title="El INS aún no emitió el documento o no se ha leído">sin documento</span>' : ''}</td>
    <td class="px-2 py-1.5 font-mono">${fmtFecha(v.vigencia_desde)} → ${fmtFecha(v.vigencia_hasta)}</td><td class="px-2 py-1.5 text-right tabular-nums">${fmtMonto(v.monto_confirmado ?? v.monto_esperado ?? 0, v.moneda)}</td>
    <td class="px-2 py-1.5">${etiquetaEstadoRecibo(v)}${v.estado_efectivo === 'EXTRA_PENDIENTE' && !recHistImpago(v) && v.dias_pendiente_extra != null ? ` <span class="text-[10px] text-slate-500">${v.dias_pendiente_extra} día(s)</span>` : ''}</td>
    <td class="px-2 py-1.5 text-right">${!/^PAGADO/.test(v.estado_efectivo || '') && !v.pago_id && !esAsist() ? `<button data-act="extra-anular" data-id="${v.id}" data-pol="${p.id}" class="px-2 py-1 rounded-lg border border-slate-300 text-[10px] font-bold">Anular</button>` : ''}</td></tr>`).join('');
  return `<div><div class="flex items-center justify-between gap-2 mb-1.5"><div class="font-extrabold text-slate-800">🧩 Recibos extraordinarios (${l.length})</div>${btn}</div>
    ${l.length ? `<div class="border border-slate-200 rounded-xl overflow-hidden"><table class="w-full text-left text-[11px]"><thead class="bg-slate-800 text-white"><tr><th class="px-2 py-1.5">Tipo</th><th class="px-2 py-1.5">Vigencia</th><th class="px-2 py-1.5 text-right">Monto</th><th class="px-2 py-1.5">Estado</th><th class="px-2 py-1.5"></th></tr></thead><tbody class="divide-y divide-slate-100">${filas}</tbody></table></div>` : '<div class="text-[11px] text-slate-500">Esta póliza no tiene recibos extraordinarios (endosos con cobro, rehabilitaciones, liquidaciones de RT).</div>'}</div>`;
}
(function () { const o = bloqueRecibosVerif; bloqueRecibosVerif = function (p) { return o(p) + bloqueExtraordinarios(p); }; })();

// ---------- Ficha de póliza → pestaña «Condiciones» ----------
const SEC_CAMPO_ETQ = { forma_pago: 'Forma de pago', moneda: 'Moneda', prima_total: 'Prima total', cuota: 'Cuota', vigencia_desde: 'Vigencia desde', vigencia_hasta: 'Vigencia hasta', fecha_efectiva: 'Fecha efectiva', producto: 'Producto', monto_asegurado: 'Monto asegurado', coberturas: 'Coberturas', bienes: 'Bienes asegurados', tarifa: 'Tarifa', actividad: 'Actividad' };
const SEC_ORIGEN_ETQ = { CARGA_INICIAL: 'Carga inicial', SEC: 'Condiciones SEC', ENDOSO: 'Endoso', EMISION_PDF: 'PDF de emisión', MANUAL: 'Manual' };
function secValorCampo(v, mon) {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'number') return fmtMonto(v, mon || 'CRC');
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(v))) return fmtFecha(v);
  return escapeHtml(String(v));
}
function secDiffLista(antes, ahora, clave) {
  const a = new Map((antes || []).map(x => [clave(x), x])), b = new Map((ahora || []).map(x => [clave(x), x]));
  const agregadas = [...b.keys()].filter(k => !a.has(k)), quitadas = [...a.keys()].filter(k => !b.has(k));
  const mod = [...b.keys()].filter(k => a.has(k) && JSON.stringify(a.get(k)) !== JSON.stringify(b.get(k)));
  return [agregadas.length ? `+${agregadas.length} nueva(s)` : '', quitadas.length ? `−${quitadas.length} quitada(s)` : '', mod.length ? `${mod.length} modificada(s)` : ''].filter(Boolean).join(', ') || 'sin cambios de contenido';
}
function secCambiosHtml(c, mon) {
  const ks = Object.keys(c || {}); if (!ks.length) return '<span class="text-slate-400">Primera versión guardada.</span>';
  return `<ul class="list-disc pl-4 space-y-0.5">${ks.map(k => {
    const d = c[k] || {}, et = SEC_CAMPO_ETQ[k] || k;
    if (k === 'coberturas') return `<li><strong>${et}:</strong> ${escapeHtml(secDiffLista(d.antes, d.ahora, x => (x.codigo || '') + '|' + (x.nombre || '')))}</li>`;
    if (k === 'bienes') return `<li><strong>${et}:</strong> ${escapeHtml(secDiffLista(d.antes, d.ahora, x => (x.tipo || '') + '|' + (x.referencia || '') + '|' + (x.descripcion || '')))}</li>`;
    return `<li><strong>${et}:</strong> ${secValorCampo(d.antes, mon)} → <strong>${secValorCampo(d.ahora, mon)}</strong></li>`;
  }).join('')}</ul>`;
}
async function secCargarVersiones(polizaId) {
  ui.secVers.set(polizaId, 'cargando');
  try {
    const [vers, sec] = await Promise.all([
      q(sb.from('poliza_versiones').select('id,version_n,modulo,fecha_efectiva,origen,cambios,recibo_extra_id,created_at').eq('poliza_id', polizaId).order('fecha_efectiva', { ascending: true }).order('version_n', { ascending: true })),
      q(sb.from('polizas_sec').select('modulo_actual_leido,modulo_minimo_leido,corte_motivo,corte_modulo,actualizado_en').eq('poliza_id', polizaId))
    ]);
    ui.secVers.set(polizaId, { vers: vers || [], sec: (sec || [])[0] || null });
  } catch (e) { ui.secVers.set(polizaId, { error: errMsg(e) }); }
  if (ui.modal && ui.fichaPolId === polizaId && ui.fichaTab === 'condiciones') { const p = S.polizas.find(x => x.id === polizaId); if (p) modalFichaPoliza(p); }
}
const SEC_CORTE_ETQ = { MODULO_00: 'Historia completa (llegó al módulo 00)', NO_AUTORIZADO: 'Historia cortada: el INS no autorizó módulos anteriores', RT_SOLO_ULTIMA: 'RT: solo la última versión', PENDIENTE: 'Historia pendiente de completar' };
function bloqueCondicionesFicha(p) {
  const c = ui.secVers.get(p.id);
  if (c === undefined) { setTimeout(() => secCargarVersiones(p.id), 0); return '<div class="text-slate-500">Leyendo las versiones del contrato…</div>'; }
  if (c === 'cargando') return '<div class="text-slate-500">Leyendo las versiones del contrato…</div>';
  if (c.error) return `<div class="text-rose-700">No se pudieron leer las versiones: ${escapeHtml(c.error)}</div>`;
  dispararSec();
  const enCola = (ui.sec.filas || []).filter(f => f.poliza_id === p.id && ['PENDIENTE', 'PEDIDO', 'RECIBIDO', 'POR_REVISAR'].includes(f.estado));
  const puede = !esAsist() || p.owner_id === S.perfil.agente_id;
  const pedir = secEsINS(p) && puede ? `<button data-act="sec-pedir-poliza" data-id="${p.id}" class="px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-[11px] font-extrabold">🛰️ Pedir condiciones al INS</button>` : '';
  const vers = c.vers.slice().reverse();
  return `<div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2"><div class="font-extrabold text-slate-800">📜 Versiones del contrato (${c.vers.length})</div>${pedir}</div>
    ${c.sec ? `<div class="text-[11px] text-slate-600">Módulo leído: <strong class="font-mono">${escapeHtml(c.sec.modulo_actual_leido || '—')}</strong> • Más antiguo leído: <strong class="font-mono">${escapeHtml(c.sec.modulo_minimo_leido || '—')}</strong> • ${escapeHtml(SEC_CORTE_ETQ[c.sec.corte_motivo] || c.sec.corte_motivo || '')}${c.sec.corte_modulo ? ` (módulo ${escapeHtml(c.sec.corte_modulo)})` : ''}</div>` : ''}
    ${enCola.length ? `<div class="p-2.5 rounded-xl bg-sky-50 border border-sky-300 text-[11px] text-sky-950">En la cola SEC: ${enCola.map(f => `<span class="font-mono">${escapeHtml(secPol(f))}</span> (${escapeHtml((SEC_ESTADO[f.estado] || [f.estado])[0])})`).join(' • ')}</div>` : ''}
    ${vers.length ? `<ol class="space-y-2 border-l-2 border-slate-200 pl-3">${vers.map(v => `<li class="relative"><span class="absolute -left-[19px] top-1 w-2.5 h-2.5 rounded-full bg-indigo-600"></span>
      <div class="font-bold text-slate-900">${fmtFecha(v.fecha_efectiva)} • ${escapeHtml(SEC_ORIGEN_ETQ[v.origen] || v.origen)}${v.modulo ? ` • módulo <span class="font-mono">${escapeHtml(v.modulo)}</span>` : ''} <span class="text-slate-400 font-normal">v${v.version_n}</span>${v.recibo_extra_id ? ' <span class="px-1.5 py-0.5 rounded bg-violet-100 text-violet-900 text-[9px] font-bold">endoso con recibo</span>' : ''}</div>
      <div class="text-[11px] text-slate-700">${secCambiosHtml(v.cambios, p.moneda)}</div></li>`).join('')}</ol>` : '<div class="text-slate-500">Aún no hay versiones guardadas. Se crean al aplicar condiciones del INS (SEC) o al registrar un endoso con documento.</div>'}
    ${bloqueExtraordinarios(p)}</div>`;
}
ACC['sec-pedir-poliza'] = el => {
  const p = S.polizas.find(x => x.id === el.dataset.id); if (!p) return;
  secNuevo({ numeros: [p.numero_poliza], origen: 'FICHA', nombre: `Póliza ${p.numero_poliza}` });
  S.vista = 'sec'; ui.sec.tab = 'COLA'; cerrarModal(); render();
};

// ---------- Estado EXTRA_PENDIENTE y columnas del tablero ----------
EST_REC_CLS.EXTRA_PENDIENTE = 'bg-violet-100 text-violet-900';
(function () {
  const o = textoEstadoRecibo;
  textoEstadoRecibo = function (v) { return v && v.estado_efectivo === 'EXTRA_PENDIENTE' && !recHistImpago(v) ? `Extraordinario pendiente${v.tipo_extra ? ' (' + secTipoExtra(v.tipo_extra).toLowerCase() + ')' : ''}` : o(v); };
  TAB_CAMPOS.push('n_extra_pendiente', 'm_extra_pendiente');
  const d = VISTAS.dashboard;
  VISTAS.dashboard = () => {
    const h = d(); let aviso = '';
    try {
      const { mes, anio } = mesAnio(), pref = `${anio}-${mes}`;
      if (ui.verif.cargado && ui.verif.sociedad === S.sociedadId) {
        const T = tableroMes(pref), n = ['CRC', 'USD'].reduce((s, m) => s + (T[m].n_extra_pendiente || 0), 0);
        if (n > 0) aviso = `<div class="px-3 py-2 rounded-xl bg-violet-50 border border-violet-300 text-xs font-bold text-violet-950">🧩 ${n} recibo(s) extraordinario(s) pendiente(s) este mes${['CRC', 'USD'].filter(m => T[m].n_extra_pendiente > 0).map(m => ` • ${fmtMonto(T[m].m_extra_pendiente, m)}`).join('')} (sin gracia ni mora).</div>`;
      }
    } catch (_) {}
    return aviso + h;
  };
})();
// Las sugerencias del último listado se recuerdan por sociedad (localStorage, solo conveniencia).
(function () { const o = cargarSec; cargarSec = async function (s) { await o(s); if (!ui.sec.sug) ui.sec.sug = secLeerSug(); }; })();
