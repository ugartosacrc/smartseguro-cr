const ui = { pagSel: new Set(), f: {}, modal: null, toasts: [], tarea: '', cap: null, concCom: null, pagina: {}, paramTab: 'prueba', sort: {}, cliSel: new Set(), polSel: new Set(), concSel: new Set(), notifSel: new Set(), despachoCola: null, progreso: null };
const MESES = [['01', 'Enero'], ['02', 'Febrero'], ['03', 'Marzo'], ['04', 'Abril'], ['05', 'Mayo'], ['06', 'Junio'], ['07', 'Julio'], ['08', 'Agosto'], ['09', 'Septiembre'], ['10', 'Octubre'], ['11', 'Noviembre'], ['12', 'Diciembre']];
const BADGE = { PAGADA: 'bg-emerald-100 text-emerald-900', PREVENTIVO: 'bg-amber-100 text-amber-900', GRACIA: 'bg-orange-100 text-orange-900', VENCIDA: 'bg-rose-100 text-rose-900', CANCELADA: 'bg-slate-200 text-slate-700', TRASPASO: 'bg-purple-100 text-purple-900', CONCLUIDA: 'bg-sky-100 text-sky-900' };
const INPUT = 'w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white';
const SEL = 'px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold bg-white';

const rol = () => S.perfil.rol;
const esSuper = () => rol() === 'SUPERADMIN';
const esAdmin = () => rol() === 'ADMIN' || rol() === 'SUPERADMIN';
const esAsist = () => rol() === 'ASISTENTE';
const F = (k, d = '') => (ui.f[k] === undefined ? d : ui.f[k]);
const getOwners = () => {
  const list = S.cat.perfiles.filter(p => (p.activo || p.sin_acceso) && p.sociedad_id === S.sociedadId && (p.rol === 'AGENTE' || p.es_agente));
  return list.sort((a, b) => a.nombre.localeCompare(b.nombre));
};
const ownerNombre = id => (S.idx.perf.get(id) || S.cat.perfiles.find(p => p.id === id) || {}).nombre || '—';
const clienteDe = p => S.idx.cli.get(p.cliente_id) || S.clientes.find(c => c.id === p.cliente_id) || {};
const asegNombre = id => (S.idx.aseg.get(id) || S.cat.aseguradoras.find(a => a.id === id) || {}).nombre || '—';
const lineaNombre = id => { const l = S.idx.lin.get(id) || S.cat.lineas.find(x => x.id === id); return l ? l.nombre : ''; };

function ownerPorDefecto() {
  if (rol() === 'AGENTE') return S.perfil.id;
  if (esAsist()) return S.perfil.agente_id;
  sincronizarIntermediarioActivo();
  if (S.activoOwnerId === OWNER_TODOS) return '';
  if (S.activoOwnerId) return S.activoOwnerId;
  if (F('agente', 'TODOS') !== 'TODOS') return F('agente');
  if (S.perfil && getOwners().some(o => o.id === S.perfil.id)) return S.perfil.id;
  return (getOwners()[0] || {}).id || '';
}

function polVisibles() {
  if (esAsist()) return S.polizas.filter(p => p.owner_id === S.perfil.agente_id);
  if (!esAdmin()) return S.polizas.filter(p => p.owner_id === S.perfil.id);
  const a = F('agente', 'TODOS');
  if (a === 'SIN') return S.polizas.filter(p => !p.owner_id);
  return a !== 'TODOS' ? S.polizas.filter(p => p.owner_id === a) : S.polizas;
}
function cliVisibles() {
  if (esAsist()) return S.clientes.filter(c => c.owner_id === S.perfil.agente_id);
  if (!esAdmin()) return S.clientes.filter(c => c.owner_id === S.perfil.id);
  const a = F('agente', 'TODOS');
  if (a === 'SIN') return S.clientes.filter(c => !c.owner_id);
  return a !== 'TODOS' ? S.clientes.filter(c => c.owner_id === a) : S.clientes;
}
function pagVisibles() {
  if (esAsist()) return S.pagos.filter(p => p.owner_id === S.perfil.agente_id);
  if (!esAdmin()) return S.pagos.filter(p => p.owner_id === S.perfil.id);
  const a = F('agente', 'TODOS');
  if (a === 'SIN') return S.pagos.filter(p => !p.owner_id);
  return a !== 'TODOS' ? S.pagos.filter(p => p.owner_id === a) : S.pagos;
}
// v5.0.0-a20 (decisión de Oscar, 14 dic): el filtro de la pantalla y el intermediario activo de arriba siguen separados;
// si no coinciden, se avisa a nombre de quién quedará lo nuevo.
function avisoFiltroVsActivo() {
  if (!esAdmin()) return '';
  const act = S.activoOwnerId, fil = F('agente', 'TODOS');
  if (!act || act === OWNER_TODOS || fil === act) return '';
  const visto = fil === 'TODOS' ? 'toda la sociedad' : fil === 'SIN' ? 'las pólizas sin asignar' : ownerNombre(fil);
  return `<span class="px-2 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-bold" title="El intermediario activo se cambia en el selector de arriba">⚠ Viendo ${escapeHtml(mayus(visto))}; lo nuevo quedará a nombre de ${escapeHtml(mayus(ownerNombre(act)))}</span>`;
}
function selAgente() {
  if (!esAdmin()) return '';
  const owners = getOwners();
  return avisoFiltroVsActivo() + `<select data-in="agente" class="${SEL}">
    <option value="TODOS">Toda la sociedad (${owners.length} intermediario(s))</option>
    <option value="SIN" ${F('agente') === 'SIN' ? 'selected' : ''}>Sin asignar (${S.polizas.filter(p => !p.owner_id).length} pólizas)</option>
    ${S.perfil && owners.some(o => o.id === S.perfil.id) ? `<option value="${S.perfil.id}" ${F('agente') === S.perfil.id ? 'selected' : ''}>⭐ Mi cartera propia (${mayusHtml(S.perfil.nombre)})</option>` : ''}
    ${owners.filter(a => a.id !== S.perfil.id).map(a => `<option value="${a.id}" ${F('agente') === a.id ? 'selected' : ''}>${mayusHtml(a.nombre)}</option>`).join('')}
  </select>`;
}
function tarifaDe(pol) { return S.cat.sociedadLineas.find(x => x.linea_id === pol.linea_id) || null; }
// v4.2: % efectivo = el de la sociedad si lo tiene; si no, el base del catálogo (misma regla que fn_calcular_comision_pago).
function tarifaEfectiva(lineaId) {
  const t = S.cat.sociedadLineas.find(x => x.linea_id === lineaId) || {}, l = S.idx.lin.get(lineaId) || S.cat.lineas.find(x => x.id === lineaId) || {};
  const val = (a, b) => (a !== null && a !== undefined && a !== '') ? Number(a) : ((b !== null && b !== undefined && b !== '') ? Number(b) : null);   // v4.6.0: null = sin definir
  return {
    em: val(t.pct_emision, l.pct_emision_base), ren: val(t.pct_renovacion, l.pct_renovacion_base),
    emPropio: t.pct_emision !== null && t.pct_emision !== undefined, renPropio: t.pct_renovacion !== null && t.pct_renovacion !== undefined,
    iva: t.paga_iva !== null && t.paga_iva !== undefined ? t.paga_iva : (l.paga_iva !== null && l.paga_iva !== undefined ? l.paga_iva : true),
    tope: t.comision_maxima_anual !== null && t.comision_maxima_anual !== undefined ? Number(t.comision_maxima_anual) : (l.comision_maxima_anual !== null && l.comision_maxima_anual !== undefined ? Number(l.comision_maxima_anual) : null),
    habilitada: t.activa !== false
  };
}
const lineaHabilitada = l => !!l && tarifaEfectiva(l.id).habilitada;
function comisionEstim(monto, pol) {
  const te = tarifaEfectiva(pol.linea_id), own = S.idx.perf.get(pol.owner_id) || {};
  const pctAdmin = own.vinculo === 'DIRECTO' ? 0 : (own.pct_admin_cartera === null || own.pct_admin_cartera === undefined ? 20 : Number(own.pct_admin_cartera));
  const r = calcularComision({ monto, pagaIva: te.iva, pctEmision: te.em, pctRenovacion: te.ren, esEmision: esTarifaEmision(pol), pctAdmin });
  if (te.tope !== null && pol.id && !r.porDefinir) {
    const vD = pol.vigencia_contrato_desde || pol.fecha_emision, vH = pol.vigencia_contrato_hasta;
    const acum = S.pagos.filter(x => x.poliza_id === pol.id && (!vD || x.fecha_pago >= vD) && (!vH || x.fecha_pago <= vH)).reduce((a, x) => a + Number(x.comision_bruta || 0), 0);
    if (acum + r.comisionBruta > te.tope) { r.comisionBruta = roundMoney(Math.max(te.tope - acum, 0)); r.comisionFinal = roundMoney(r.comisionBruta * (1 - pctAdmin / 100)); r.topada = true; }
  }
  return r;
}

function toast(texto, tipo = 'success') {
  const t = { id: uid(), texto, tipo }; ui.toasts.push(t); renderToasts();
  setTimeout(() => { ui.toasts = ui.toasts.filter(x => x.id !== t.id); renderToasts(); }, tipo === 'error' ? 9000 : 5000);
}
function renderToasts() {
  const el = document.getElementById('toast-root'); if (!el) return;
  const col = { success: 'bg-emerald-700', error: 'bg-rose-700', warning: 'bg-amber-600', info: 'bg-slate-800' };
  el.innerHTML = ui.toasts.map(t => `<div class="pointer-events-auto ${col[t.tipo] || col.info} text-white text-xs font-bold px-4 py-3 rounded-xl shadow-lg">${escapeHtml(t.texto)}</div>`).join('');
}
function abrirModal(titulo, html, ancho = 'max-w-xl') { ui.modal = { titulo, html, ancho }; renderModal(); }
function cerrarModal() { ui.modal = null; renderModal(); }
function renderModal() {
  const el = document.getElementById('modal-root'); if (!el) return;
  el.innerHTML = ui.modal ? `<div class="fixed inset-0 z-40 bg-slate-950/60 flex items-start justify-center p-4 overflow-y-auto"><div class="bg-white rounded-2xl shadow-2xl w-full ${ui.modal.ancho} my-8 border border-slate-200">
    <div class="px-5 py-3 border-b border-slate-200 flex items-center justify-between"><h3 class="font-extrabold text-sm text-slate-900">${escapeHtml(ui.modal.titulo)}</h3><button data-act="cerrar-modal" class="text-slate-400 hover:text-slate-700 text-lg font-bold">✕</button></div>
    <div class="p-5">${ui.modal.html}</div></div></div>` : '';
  if (ui.modal && typeof tarjetaClienteRecibo === 'function' && document.getElementById('ri-cli-card')) setTimeout(tarjetaClienteRecibo, 0);
}
const modalBtns = (ok = 'Guardar') => `<div class="flex justify-end gap-2 pt-3"><button type="button" data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold">Salir sin cambios</button><button class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">${ok}</button></div>`;
const campo = (n, t, o = {}) => `<div><label class="block text-xs font-bold text-slate-700 mb-1">${t}${o.req ? ' *' : ''}</label><input name="${n}" type="${o.tipo || 'text'}" ${o.req ? 'required' : ''} value="${escapeHtml(o.val ?? '')}" ${o.extra || ''} class="${INPUT}"></div>`;
const selectCampo = (n, t, ops, val, req = true, extra = '') => `<div><label class="block text-xs font-bold text-slate-700 mb-1">${t}${req ? ' *' : ''}</label><select name="${n}" ${req ? 'required' : ''} ${extra} class="${INPUT}">${ops.map(([v, l]) => `<option value="${escapeHtml(v)}" ${String(v) === String(val) ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>`;
const TAREA_ETQ = { login: 'Iniciando sesión y cargando datos', cap: 'Aplicando la carga', tc: 'Consultando tipo de cambio', 'recalc-pd': 'Recalculando comisiones', dup: 'Fusionando duplicados', concCom: 'Conciliando comisiones' };
async function conTarea(nombre, fn) { ui.tarea = nombre; ui.progreso = { texto: TAREA_ETQ[nombre] || 'Procesando', hecho: null, total: null }; render(); try { await fn(); } catch (e) { toast(errMsg(e), 'error'); } finally { ui.tarea = ''; ui.progreso = null; render(); } }
const ocupado = n => ui.tarea === n;

function paginar(clave, lista, pp = 40) {
  const total = lista.length, max = Math.max(0, Math.ceil(total / pp) - 1); const pg = Math.min(ui.pagina[clave] || 0, max); ui.pagina[clave] = pg;
  const nav = total > pp ? `<div class="flex items-center justify-between px-4 py-2 text-xs text-slate-600 border-t border-slate-100"><span>${total} registros • página ${pg + 1} de ${max + 1}</span><span class="flex gap-2"><button data-act="pag" data-k="${clave}" data-d="-1" ${pg === 0 ? 'disabled' : ''} class="px-3 py-1 rounded-lg bg-slate-200 font-bold disabled:opacity-40">Anterior</button><button data-act="pag" data-k="${clave}" data-d="1" ${pg >= max ? 'disabled' : ''} class="px-3 py-1 rounded-lg bg-slate-200 font-bold disabled:opacity-40">Siguiente</button></span></div>` : `<div class="px-4 py-2 text-xs text-slate-500 border-t border-slate-100">${total} registros</div>`;
  return { filas: lista.slice(pg * pp, pg * pp + pp), nav };
}
function aplicarOrden(clave, lista, extractores) {
  const st = ui.sort[clave];
  if (!st || !st.col || !extractores[st.col]) return lista;
  const fn = extractores[st.col], dir = st.dir === 'desc' ? -1 : 1;
  return lista.slice().sort((a, b) => {
    const va = fn(a), vb = fn(b);
    if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
    return String(va ?? '').localeCompare(String(vb ?? ''), 'es', { numeric: true }) * dir;
  });
}
function thSort(clave, cols) {
  const st = ui.sort[clave] || {};
  return `<thead class="bg-slate-900 text-white uppercase text-[10px]"><tr>${cols.map(c => {
    if (typeof c === 'string') return `<th class="px-4 py-3 ${c.startsWith('>') ? 'text-right' : ''}">${c.replace(/^>/, '')}</th>`;
    const active = st.col === c.k;
    const arrow = active ? (st.dir === 'desc' ? ' ▼' : ' ▲') : ' ⇅';
    return `<th class="px-4 py-3 ${c.right ? 'text-right' : ''}"><button type="button" data-act="sort" data-t="${clave}" data-c="${c.k}" class="hover:text-cyan-300 font-extrabold uppercase tracking-wider">${escapeHtml(c.l)}<span class="opacity-80">${arrow}</span></button></th>`;
  }).join('')}</tr></thead>`;
}
const th = (...c) => `<thead class="bg-slate-900 text-white uppercase text-[10px]"><tr>${c.map(x => `<th class="px-4 py-3 ${x.startsWith('>') ? 'text-right' : ''}">${x.replace(/^>/, '')}</th>`).join('')}</tr></thead>`;
// v4.3: bloque de título compacto (una línea); la descripción queda como texto de ayuda al pasar el cursor.
const cabecera = (titulo, sub, extra = '') => `<div class="bg-white rounded-xl border border-slate-200 px-3 py-2 shadow-sm flex flex-wrap items-center justify-between gap-2"><h1 class="text-sm font-extrabold text-slate-900 cursor-help" title="${escapeHtml(String(sub || '').replace(/<[^>]+>/g, ''))}">${titulo} <span class="text-slate-400 font-bold">ⓘ</span></h1><div class="flex flex-wrap items-center gap-2">${extra}</div></div>`;
const buscador = (k, ph) => `<input data-in="${k}" data-txt="1" value="${escapeHtml(F(k))}" placeholder="${ph}" class="px-3 py-2 rounded-xl border border-slate-300 text-xs w-60 bg-white">`;
const btnAyuda = k => `<button type="button" data-act="ayuda" data-k="${k}" class="px-2.5 py-1.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 border border-cyan-300 text-cyan-900 text-xs font-extrabold">❓ Ayuda</button>`;

const ACC = {};
ACC['recalc-por-definir'] = () => accRecalcularPorDefinir();
const FORMS = {};
const CAMBIOS = {};
const ARCHIVOS = {};

ACC['ayuda'] = () => {
  abrirModal('❓ Ayuda Contextual — SmartSeguro CR v4.1', `<div class="space-y-2.5 text-xs text-slate-700 leading-relaxed">
    <p><strong>SmartSeguro CR (${APP_VERSION}):</strong> ${ESLOGAN_OFICIAL}.</p>
    <ul class="list-disc pl-5 space-y-1">
      <li><strong>Contexto de Movimientos:</strong> Para <code>ADMIN</code> y <code>SUPERADMIN</code>, el selector superior indica qué <strong>Intermediario</strong> recibe los nuevos registros (mientras que los pagos y pólizas existentes se reparten automáticamente en su cartera actual).</li>
      <li><strong>Fase 4 — Traspasos:</strong> Traslada carteras entre sociedades dejando las pólizas en estado <code>En Traspaso</code> (comisión suspendida) hasta registrar el oficio de confirmación.</li>
      <li><strong>Conciliación de Comisiones INS:</strong> Agrupa por <code>(Póliza, Moneda)</code> sobre <code>PAGO_REINT</code>, lee fechas <code>AAAAMMDD</code>, separa cobros vs. deducciones/cancelaciones mediante <code>INDICADOR</code> y liquida <code>CRC</code> y <code>USD</code> por separado.</li>
      <li><strong>Deducción:</strong> Las pólizas con forma de pago <code>Deducción</code> nunca se cancelan automáticamente; solo por criterio del usuario y permanecen inactivas en históricos.</li>
    </ul>
    <div class="text-right pt-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Entendido</button></div>
  </div>`, 'max-w-lg');
};

function vistaLogin() {
  if (ui.recMod && typeof vistaRecuperacion === 'function') return vistaRecuperacion();
  const err = F('loginErr'), okMsg = F('loginOk');
  return `<div class="min-h-screen bg-gradient-to-br from-slate-950 via-[#0b2545] to-cyan-950 flex items-center justify-center p-4"><div class="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200">
  <div class="p-6 border-b border-slate-200 bg-slate-50">${logo(false, true)}</div>
  ${ui.restaurando ? '<div class="p-10 text-center text-sm font-bold text-slate-600">Verificando tu sesión…</div>' : `<form data-form="login" class="p-6 space-y-4">${okMsg ? `<div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">${escapeHtml(okMsg)}</div>` : ''}${err ? `<div class="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">${escapeHtml(err)}</div>` : ''}
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Correo electrónico</label><input name="correo" type="email" required autocomplete="username" class="${INPUT}"></div>
    <div><label class="block text-xs font-bold text-slate-700 mb-1">Contraseña</label><input name="clave" type="password" required autocomplete="current-password" class="${INPUT}"></div>
    <button class="w-full py-3 rounded-xl bg-[#0b2545] hover:bg-slate-800 text-white font-extrabold text-sm shadow-md">${ocupado('login') ? 'Ingresando…' : 'Iniciar Sesión'}</button>
    <button type="button" data-act="rec-abrir" class="w-full text-xs font-bold text-cyan-800 hover:text-cyan-950 underline">¿Olvidaste tu contraseña?</button>
    <p class="text-[11px] text-slate-500 text-center">Datos protegidos en la nube (Supabase) • Versión ${APP_VERSION}</p></form>`}</div></div>`;
}

function calcularBurbujasNav() {
  const hoy = getTodayISO();
  const pols = polVisibles(), clis = cliVisibles();
  let polVig = 0, polCan = 0, venc30 = 0;
  const cliConVig = new Set();
  pols.forEach(p => {
    const l = calcularCicloVida(p, hoy);
    if (l.estado === 'Vigente') {
      polVig++;
      if (l.enVentana30Preventiva || l.code === 'GRACIA' || l.code === 'VENCIDA') venc30++;
      if (p.cliente_id) cliConVig.add(p.cliente_id);
    } else polCan++;
  });
  let cliAct = 0, cliIna = 0;
  clis.forEach(c => { if (cliConVig.has(c.id)) cliAct++; else cliIna++; });
  const concPend = (typeof cajPendientes === 'function' && ui.cajero) ? cajPendientes() : 0;
  const traspPend = (S.traspasos || []).filter(t => t.estado_traspaso === 'EN_TRASPASO').length;
  return { polVig, polCan, venc30, cliAct, cliIna, concPend, traspPend };
}

function navItems() {
  const b = calcularBurbujasNav();
  // v4.3: cada burbuja explica qué cuenta al pasar el cursor.
  const doble = (g, r, tg, tr) => `<span class="ml-auto flex items-center gap-1"><span title="${escapeHtml(tg)}" class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white cursor-help">${g}</span><span title="${escapeHtml(tr)}" class="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-500 text-white cursor-help">${r}</span></span>`;
  const solo = (n, cls = 'bg-slate-200 text-slate-800', t = '') => n > 0 ? `<span title="${escapeHtml(t)}" class="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-black cursor-help ${cls}">${n}</span>` : '';
  const list = [
    ['dashboard', esAsist() ? 'Avance de Cobranza' : 'Dashboard Ejecutivo', '📊', ''],
    ['capturas', 'Capturas y Pre-Verificación', '📥', ''],
    ['conciliacion', 'Conciliación Vencimientos vs Pagos', '⚖️', solo(b.concPend, 'bg-amber-500 text-white', 'Pagos del Cajero Virtual por revisar o sin póliza en la cartera')],
    ['vencimientos', 'Próximos Vencimientos', '⏰', solo(b.venc30, 'bg-cyan-100 text-cyan-950', 'Pólizas vigentes por cobrar: vencen en los próximos 30 días, en período de gracia o vencidas rehabilitables')],
    ['notificaciones', 'Centro de Notificaciones', '📲', ''],
    ['clientes', 'Asegurados / Clientes', '👥', doble(b.cliAct, b.cliIna, 'Asegurados activos: tienen al menos una póliza vigente', 'Asegurados inactivos: ninguna póliza vigente (todas canceladas o concluidas)')],
    ['polizas', 'Pólizas', '📄', doble(b.polVig, b.polCan, 'Pólizas vigentes: pagadas, al cobro preventivo, en gracia o vencidas rehabilitables', 'Pólizas no vigentes: canceladas (falta de pago, solicitud, aseguradora o traslado) y concluidas')],
    ['pagos', esAsist() ? 'Recibos Operativos' : 'Pagos y Comisiones', '💰', '']
  ];
  if (!esAsist()) {
    list.push(['conciliacion_comisiones', 'Conciliación Comisiones INS', '💼', '']);
  }
  list.push(['reporteria', 'Reportería', '📈', '']);
  list.push(['parametros', 'Parámetros', '⚙️', esAdmin() ? solo(b.traspPend, 'bg-purple-600 text-white', 'Migraciones de cartera en traspaso, esperando el oficio de la aseguradora') : '']);
  return list;
}

const VISTAS = {};
VISTAS.reporteria = () => `<div class="space-y-4">${cabecera('Reportería', 'Reportes gerenciales y operativos con exportación a Excel e impresión.')}${superReporteria()}</div>`;
function render() {
  const root = document.getElementById('app-root'); if (!root) return;
  if (!S.perfil) { root.innerHTML = vistaLogin(); renderModal(); return; }
  const items = navItems(); if (!items.some(i => i[0] === S.vista)) S.vista = items[0][0];
  const soc = S.sociedad, tc = tcVigente(), activas = sociedadesDisponiblesUsuario();
  const thCR = getHeaderThemeCR();
  const stTest = getSessionTest();
  const ownersSoc = getOwners();
  sincronizarIntermediarioActivo();

  const demoBanner = isDemoActive() ? `<div class="bg-amber-400 text-slate-950 text-[11px] font-black px-4 py-1 text-center">🧪 MODO DE PRUEBA ACTIVO (${mayusHtml(S.perfil.nombre)}) • Teléfono prueba: ${escapeHtml(stTest.telefono || DEMO_PHONE8)} • Correo prueba: ${escapeHtml(stTest.correo || S.perfil.correo || '')} (Contactos reales en BD intactos)</div>` : '';

  let cuerpo = '';
  if (S.cargando) cuerpo = '<div class="p-10 text-center text-slate-500 text-sm">Cargando datos…</div>';
  else if (!S.sociedadId && S.vista !== 'parametros') cuerpo = `<div class="bg-white rounded-2xl border p-8 text-center text-sm text-slate-600">${esSuper() ? 'Aún no hay sociedades activas. Ve a <strong>Parámetros → Sociedades SUGESE</strong> y activa una sociedad.' : 'Tu sociedad aún no está activa o no tienes sociedad asignada.'}</div>`;
  else cuerpo = (VISTAS[S.vista] || (() => ''))();

  root.innerHTML = `${demoBanner}
  <header id="ss-header" class="text-white border-b border-white/15 z-30 shadow-md relative overflow-hidden" style="background:${thCR.bg}">
    ${thCR.svg}
    <div class="max-w-[1440px] mx-auto px-4 py-2.5 grid grid-cols-1 lg:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 relative z-10">
      <div class="flex items-center">${logo(true)}</div>
      <div class="min-w-0 flex flex-col gap-1.5 lg:pl-5 lg:border-l border-white/20">
        <div class="flex items-center gap-1.5 flex-wrap">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/15 text-cyan-100 border border-white/25">${soc ? (soc.tipo === 'SA' ? 'Sociedad Agencia (SA-)' : soc.tipo === 'AD' ? 'Agente Directo (AD)' : 'Sociedad Correduría (SC-)') : 'Sin sociedad'}</span>
          <span class="font-mono text-[10px] text-cyan-200 font-bold">${escapeHtml(soc ? soc.codigo_sugese || '' : '')}</span>
          ${activas.length > 1 ? `<select data-act-change="cambiar-sociedad" class="bg-slate-950/70 text-white text-[11px] font-bold rounded-lg px-2 py-0.5 border border-white/25 max-w-[180px]" title="Cambiar de sociedad"><option value="${S.sociedadId || ''}">⇄ Cambiar sociedad</option>${activas.filter(x => x.id !== S.sociedadId).map(x => `<option value="${x.id}">${mayusHtml(x.nombre)}</option>`).join('')}</select>` : ''}
        </div>
        <div class="w-full text-sm font-extrabold leading-snug text-white max-w-[640px]" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden" title="${escapeHtml(soc ? soc.nombre : '')}">${escapeHtml(soc ? soc.nombre : '— sin sociedades activas —')}</div>
        ${S.sociedadId ? `<div class="flex items-center gap-1.5 w-fit bg-slate-950/55 px-2 py-0.5 rounded-lg border border-cyan-400/40" title="Intermediario que recibe los movimientos nuevos">
          <span class="text-[10px] font-extrabold text-cyan-300 whitespace-nowrap">🎯 Intermediario activo:</span>
          ${esAdmin()
            ? (ownersSoc.length ? `<select data-act-change="cambiar-owner-activo" class="bg-transparent text-white text-[11px] font-extrabold focus:outline-none max-w-[260px]"><option value="${OWNER_TODOS}" class="text-slate-900" ${S.activoOwnerId === OWNER_TODOS ? 'selected' : ''}>👥 Toda la sociedad</option>${ownersSoc.map(o => `<option value="${o.id}" class="text-slate-900" ${o.id === S.activoOwnerId ? 'selected' : ''}>${o.id === S.perfil.id ? '⭐ ' : ''}${mayusHtml(o.nombre)}</option>`).join('')}</select>` : `<span class="text-[10px] text-amber-300 font-bold">Sin intermediarios en la sociedad</span>`)
            : `<span class="text-[11px] font-extrabold text-white">${escapeHtml(rol() === 'AGENTE' ? S.perfil.nombre + ' (mi cartera)' : ownerNombre(S.perfil.agente_id))}</span>`}
        </div>` : ''}
      </div>
      <div class="flex flex-wrap items-center lg:items-end lg:flex-col justify-between gap-1.5${thCR.nombre ? '' : ' xl:mr-40'}">
        <div class="flex items-start order-2 lg:order-1 ml-auto">
        <button data-act="mi-seguridad" class="px-3 py-1.5 mr-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/25" title="Verificación en dos pasos (2FA)">🔐</button>
        <button data-act="salir" class="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow" title="Cerrar sesión de ${mayusHtml(S.perfil.nombre)}">Salir</button>
        </div>
        ${thCR.nombre ? `<div id="ss-efemeride" class="order-1 lg:order-2 flex items-center gap-2 max-w-[300px] px-2.5 py-1 rounded-xl bg-slate-950/60 border border-white/25 shadow" title="${escapeHtml(thCR.badge)}"><span class="text-xl leading-none" aria-hidden="true">${thCR.icono}</span><span class="leading-tight"><span class="block text-[10px] font-bold text-amber-200">${escapeHtml(thCR.fecha)}</span><span class="block text-xs font-extrabold text-white">${escapeHtml(thCR.nombre)}</span></span></div>` : ''}
      </div>
    </div>
    ${thCR.nombre ? '' : `<div class="hidden xl:block absolute right-4 bottom-1 z-10 text-[10px] font-bold text-amber-100/90 drop-shadow pointer-events-none">${escapeHtml(thCR.badge)}</div>`}
  </header>
  <div class="flex-1 max-w-[1600px] w-full mx-auto px-3 py-3 flex flex-col lg:flex-row gap-3 items-start">
    <aside id="left-sidebar-column" class="w-full lg:w-auto shrink-0">
      <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-2">
        <div class="px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Navegación</div>
        <nav class="flex flex-row lg:flex-col gap-1 overflow-x-auto">
          ${items.map(([id, l, ic, badge]) => `<button data-act="ir" data-v="${id}" class="flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap lg:whitespace-normal text-left ${S.vista === id ? 'bg-[#0b2545] text-white shadow-sm' : 'text-slate-700 hover:bg-slate-100'}"><span>${ic}</span><span>${l}</span>${badge}</button>`).join('')}
        </nav>
      </div>
    </aside>
    <main class="flex-1 min-w-0 w-full">${cuerpo}</main>
  </div>
  <footer class="sticky bottom-0 z-30 bg-slate-950 text-slate-400 border-t border-slate-800 px-4 py-1.5 text-[11px]">
    <div class="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <span>Usuario: <strong class="text-white">${mayusHtml(S.perfil.nombre)}</strong> • Rol: <strong class="text-cyan-300">${rol() === 'AGENTE' ? 'INTERMEDIARIO' : rol()}</strong> • <span id="cr-live-clock" class="tabular-nums text-slate-300">${fmtFecha(getTodayISO())} ${getCostaRicaTime24()}</span></span>
      <span class="flex items-center gap-2"><span class="text-cyan-200 font-bold">BCCR ${tc.fecha ? fmtFecha(tc.fecha) : 'sin datos'}</span><span class="tabular-nums text-white">Compra ₡${tc.compra.toFixed(2)} | <span class="text-cyan-300">Venta ₡${tc.venta.toFixed(2)}</span></span>${esAdmin() ? `<button data-act="sync-tc" class="px-1.5 py-0.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold" title="Sincronizar BCCR ahora">${ocupado('tc') ? '…' : '🔄'}</button>` : ''}</span>
      <span id="ss-progreso" class="flex items-center gap-2 text-cyan-200 font-bold"></span>
      <span>SmartSeguro CR • Versión <strong class="text-emerald-400">${APP_VERSION}</strong></span>
    </div>
  </footer>`;
  renderModal(); renderToasts();
  if (ui.progreso) progreso(ui.progreso.texto, ui.progreso.hecho, ui.progreso.total);
}

async function onClick(e) { const el = e.target.closest('[data-act]'); if (!el || el.disabled) return; const f = ACC[el.dataset.act]; if (f) { try { await f(el, e); } catch (err) { toast(errMsg(err), 'error'); } } }
async function onSubmit(e) { const nombre = e.target.dataset.form; if (!nombre) return; e.preventDefault(); const f = FORMS[nombre]; if (f) { try { await f(new FormData(e.target), e.target); } catch (err) { toast(errMsg(err), 'error'); } } }
let _inputDebounce = null;
function onInput(e) {
  const k = e.target.dataset.in; if (!k) return; const txt = e.target.dataset.txt;
  if (e.type === 'input' && !txt) return; if (e.type === 'change' && txt) return;
  ui.f[k] = e.target.value; ui.pagina = {};
  if (txt) {
    clearTimeout(_inputDebounce);
    _inputDebounce = setTimeout(() => {
      const pos = e.target.selectionStart;
      render();
      const n = document.querySelector(`[data-in="${k}"]`);
      if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} }
    }, 150);
    return;
  }
  render();
}
async function onChange(e) {
  onInput(e);
  const c = e.target.dataset.actChange; if (c && CAMBIOS[c]) { try { await CAMBIOS[c](e.target); } catch (err) { toast(errMsg(err), 'error'); } return; }
  const k = e.target.dataset.file; if (k && ARCHIVOS[k] && e.target.files.length) { try { await ARCHIVOS[k]([...e.target.files]); } catch (err) { toast(errMsg(err), 'error'); } render(); }
}

Object.assign(ACC, {
  ir: el => { S.vista = el.dataset.v; render(); },
  salir: async () => { await cerrarSesion(); ui.f = {}; render(); },
  'cerrar-modal': () => cerrarModal(),
  pag: el => { ui.pagina[el.dataset.k] = (ui.pagina[el.dataset.k] || 0) + Number(el.dataset.d); render(); },
  sort: el => {
    const t = el.dataset.t, c = el.dataset.c, prev = ui.sort[t] || {};
    ui.sort[t] = { col: c, dir: prev.col === c && prev.dir === 'asc' ? 'desc' : 'asc' };
    render();
  },
  'sync-tc': () => conTarea('tc', async () => { const t = await sincronizarTC(false); toast(`Tipo de cambio BCCR: Compra ₡${t.compra.toFixed(2)} | Venta ₡${t.venta.toFixed(2)}`); })
});
Object.assign(FORMS, {
  login: fd => {
    ui.f.loginErr = ''; ui.f.loginOk = '';
    return conTarea('login', async () => {
      try {
        await iniciarSesion(fd.get('correo'), fd.get('clave'));
        await cargarDatos();
        if (esAdmin()) { try { await sincronizarTC(true); } catch (_) {} }
        S.vista = esSuper() && !S.sociedadId ? 'parametros' : 'dashboard';
        toast('Bienvenido, ' + S.perfil.nombre);
      } catch (e) { ui.f.loginErr = errMsg(e); S.perfil = null; throw new Error(errMsg(e)); }
    });
  }
});
Object.assign(CAMBIOS, {
  'cambiar-sociedad': async el => {
    if (!el.value || el.value === S.sociedadId) return;
    S.sociedadId = el.value;
    S.activoOwnerId = null;
    ui.capOwner = null;
    ui.f.agente = 'TODOS';
    await conTarea('soc', cargarDatos);
  },
  'cambiar-owner-activo': el => {
    S.activoOwnerId = el.value || null;
    const todos = S.activoOwnerId === OWNER_TODOS;
    ui.capOwner = todos ? '' : S.activoOwnerId;
    ui.f.agente = todos ? 'TODOS' : S.activoOwnerId; ui.pagina = {};
    toast(todos ? 'Viendo toda la sociedad: los registros nuevos pedirán el intermediario.' : `Intermediario activo para movimientos: ${ownerNombre(S.activoOwnerId)}`, 'info');
    render();
  }
});

