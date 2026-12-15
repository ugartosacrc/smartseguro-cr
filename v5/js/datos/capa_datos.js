const PAGE = 1000;
let sb = null, crearClienteAux = null;
window.S = {
  perfil: null, sociedad: null, sociedadId: null, activoOwnerId: null, tc: [],
  cat: { aseguradoras: [], lineas: [], sociedades: [], sociedadLineas: [], perfiles: [], intermediarios: [] },
  clientes: [], polizas: [], pagos: [], recibos: [], traspasos: [], refsAplicadas: new Set(), refsPoliza: new Set(),
  idx: { cli: new Map(), aseg: new Map(), lin: new Map(), perf: new Map(), recPol: new Map() },
  vista: 'dashboard', filtros: {}, cargando: false
};
function rebuildIndexes() {
  S.idx.cli = new Map((S.clientes || []).map(c => [c.id, c]));
  S.idx.aseg = new Map((S.cat.aseguradoras || []).map(a => [a.id, a]));
  S.idx.lin = new Map((S.cat.lineas || []).map(l => [l.id, l]));
  S.idx.perf = new Map((S.cat.perfiles || []).map(p => [p.id, p]));
  if (typeof indexarRecibos === 'function') indexarRecibos();
}
function errMsg(e) { return (e && (e.message || e.error_description)) || String(e || 'Error desconocido'); }
async function q(promise) { const { data, error } = await promise; if (error) throw new Error(errMsg(error)); return data; }
async function fetchAll(tabla, filtros = (x) => x, columnas = '*') {
  let out = [], from = 0;
  for (;;) {
    const rows = await q(filtros(sb.from(tabla).select(columnas)).range(from, from + PAGE - 1));
    out = out.concat(rows); if (rows.length < PAGE) break; from += PAGE;
  }
  return out;
}

function deduplicarLoteConflict(filas, onConflict) {
  if (!onConflict || !Array.isArray(filas) || filas.length <= 1) return filas || [];
  const cols = String(onConflict).split(',').map(c => c.trim()).filter(Boolean);
  if (!cols.length) return filas;
  const mapa = new Map();
  filas.forEach((f, idx) => {
    const key = cols.map(c => String(f && f[c] !== undefined && f[c] !== null ? f[c] : '')).join('||');
    mapa.set(key || `__idx_${idx}`, f);
  });
  return [...mapa.values()];
}

async function upsertChunks(tabla, filas, onConflict, size = 500) {
  const limpias = deduplicarLoteConflict(filas, onConflict);
  for (let i = 0; i < limpias.length; i += size) {
    const lote = deduplicarLoteConflict(limpias.slice(i, i + size), onConflict);
    const opts = onConflict ? { onConflict } : {};
    if (limpias.length > size) progreso(`Guardando ${tabla}`, i, limpias.length);
    await q(sb.from(tabla).upsert(lote, opts));
  }
}
// v4.2: barra de progreso del pie de página (se actualiza sin redibujar la página)
function progreso(texto, hecho = null, total = null) {
  ui.progreso = texto ? { texto, hecho, total } : null;
  const box = document.getElementById('ss-progreso'); if (!box) return;
  if (!ui.progreso) { box.innerHTML = ''; return; }
  const pct = total ? Math.round(Math.min(1, hecho / total) * 100) : null;
  box.innerHTML = `<span class="whitespace-nowrap">${escapeHtml(texto)}${pct !== null ? ` • ${hecho}/${total} — ${pct} %` : ' • en curso (sin total medible)…'}</span><div class="ss-barra w-40 ${pct === null ? 'indet' : ''}"><div style="width:${pct === null ? 35 : pct}%"></div></div>`;
}
async function insertChunks(tabla, filas, size = 500) {
  for (let i = 0; i < filas.length; i += size) await q(sb.from(tabla).insert(filas.slice(i, i + size)));
}

async function iniciarSesion(correo, clave) {
  const { data, error } = await sb.auth.signInWithPassword({ email: String(correo).trim(), password: clave });
  if (error) throw new Error(/invalid login credentials/i.test(error.message) ? 'Correo o contraseña incorrectos.' : 'No se pudo ingresar: ' + error.message);
  const perfil = await cargarPerfil(data.user.id);
  logActividad('ACCESO', 'Inició sesión');
  return perfil;
}
async function cargarPerfil(userId) {
  const rows = await q(sb.from('perfiles').select('*').eq('id', userId));
  if (!rows.length) {
    await cerrarSesion();
    throw new Error('Tu usuario no tiene un perfil asignado en la plataforma. Se cerró la sesión; solicita al administrador activar tu perfil.');
  }
  if (!rows[0].activo) {
    await cerrarSesion();
    throw new Error('Acceso bloqueado por el administrador.');
  }
  if (rows[0].rol !== 'SUPERADMIN') {
    // Sociedad inactiva: solo el SUPERADMIN conserva el acceso (los datos no se tocan; al reactivarla todo vuelve).
    let soc = [];
    try { soc = await q(sb.from('sociedades').select('activa').eq('id', rows[0].sociedad_id)); } catch (_) {}
    if (!soc.length || !soc[0].activa) {
      await cerrarSesion();
      throw new Error('Acceso bloqueado por el administrador.');
    }
  }
  S.perfil = rows[0];
  setSessionTest({
    telefono: sanitizePhone8(S.perfil.telefono) || getSessionTest().telefono,
    correo: String(S.perfil.correo || '').trim() || getSessionTest().correo
  });
  return S.perfil;
}
async function cerrarSesion() {
  try { await sb.auth.signOut(); } catch (_) {}
  S.perfil = null; S.sociedad = null; S.sociedadId = null; S.activoOwnerId = null; S.clientes = []; S.polizas = []; S.pagos = []; S.recibos = []; S.traspasos = [];
}
function sociedadesDisponiblesUsuario() {
  const activas = (S.cat.sociedades || []).filter(s => s.activa);
  if (!S.perfil) return [];
  if (S.perfil.rol === 'SUPERADMIN') return activas;
  return activas.filter(s => s.id === S.perfil.sociedad_id);
}

const OWNER_TODOS = '*';
const ownerOptsElegir = () => [['', '— Elija el intermediario —'], ...getOwners().map(o => [o.id, mayus(o.nombre)])];
function sincronizarIntermediarioActivo() {
  if (!S.perfil) { S.activoOwnerId = null; return; }
  if (S.perfil.rol === 'AGENTE') { S.activoOwnerId = S.perfil.id; return; }
  if (S.perfil.rol === 'ASISTENTE') { S.activoOwnerId = S.perfil.agente_id || null; return; }
  const owners = getOwners();
  if (S.activoOwnerId === OWNER_TODOS) return; // v4.3: «Toda la sociedad»
  if (S.activoOwnerId && owners.some(o => o.id === S.activoOwnerId)) return;
  if (S.perfil.es_agente && owners.some(o => o.id === S.perfil.id)) {
    S.activoOwnerId = S.perfil.id;
  } else {
    S.activoOwnerId = owners.length ? owners[0].id : null;
  }
}

async function cargarDatos() {
  S.cargando = true;
  try {
    progreso('Cargando datos: catálogos', 0, 6);
    const [aseg, lin, soc, lsim, puente] = await Promise.all([fetchAll('aseguradoras'), fetchAll('lineas'), fetchAll('sociedades'), fetchAll('linea_simbolos').catch(() => []), fetchAll('producto_codigos_ins').catch(() => [])]);
    S.cat.aseguradoras = aseg; S.cat.lineas = lin; S.cat.sociedades = soc; S.cat.lineaSimbolos = lsim; S.cat.puente = puente;
    try { S.temaModo = await q(sb.rpc('tema_encabezado_estado')) || 'MENSUAL'; } catch (_) { S.temaModo = 'MENSUAL'; } // a23: base sin v3.33 → tema mensual
    const disponibles = sociedadesDisponiblesUsuario();
    if (S.perfil.rol !== 'SUPERADMIN') S.sociedadId = disponibles.length ? disponibles[0].id : null;
    else if (!S.sociedadId || !disponibles.some(x => x.id === S.sociedadId)) S.sociedadId = disponibles.length ? disponibles[0].id : null;
    S.sociedad = disponibles.find(x => x.id === S.sociedadId) || null;

    const esAsistente = S.perfil.rol === 'ASISTENTE';
    try { S.cat.perfiles = await fetchAll('perfiles_operativos'); }
    catch (_) {
      const rawPerfs = await fetchAll('perfiles');
      S.cat.perfiles = esAsistente ? rawPerfs.map(p => ({ ...p, pct_admin_cartera: null })) : rawPerfs;
    }

    const f = x => S.sociedadId ? x.eq('sociedad_id', S.sociedadId) : x;
    S.cat.sociedadLineas = (S.sociedadId && !esAsistente) ? await fetchAll('sociedad_lineas', f) : [];
    try { S.cat.intermediarios = await fetchAll('sugese_intermediarios'); } catch (_) { S.cat.intermediarios = []; }
    if (!S.cat.provincias || !S.cat.provincias.length) {
      try { [S.cat.provincias, S.cat.cantones, S.cat.distritos] = await Promise.all([fetchAll('provincias'), fetchAll('cantones'), fetchAll('distritos')]); }
      catch (_) { S.cat.provincias = []; S.cat.cantones = []; S.cat.distritos = []; }
    }
    try { S.traspasos = await fetchAll('historial_afiliacion'); } catch (_) { S.traspasos = []; }
    progreso('Cargando datos: asegurados', 1, 6);
    S.clientes = S.sociedadId ? await fetchAll('clientes', f) : [];
    progreso('Cargando datos: pólizas', 2, 6);
    S.polizas = S.sociedadId ? await fetchAll('polizas', f) : [];
    progreso('Cargando datos: recibos', 3, 6);
    // v5.0.0-a2: recibos vigentes (sin anulados). Si la tabla no es accesible, la app sigue sin ellos.
    try { S.recibos = S.sociedadId ? await fetchAll('recibos', x => f(x).neq('estado_cobro', 'ANULADO')) : []; } catch (_) { S.recibos = []; }

    progreso('Cargando datos: pagos', 4, 6);
    if (S.sociedadId) {
      if (esAsistente) {
        try { S.pagos = await fetchAll('pagos_operativos', x => f(x).gte('fecha_pago', addMonthsISO(getTodayISO(), -14))); }
        catch (_) { S.pagos = []; }
      } else {
        S.pagos = await fetchAll('pagos', x => f(x).gte('fecha_pago', addMonthsISO(getTodayISO(), -14)));
      }
      if (!esAsistente) { try { S.saldos = await fetchAll('v_saldo_comisiones_quincena', f); } catch (_) { S.saldos = []; } } else S.saldos = [];
      try {
        const refsRows = await fetchAll(esAsistente ? 'pagos_operativos' : 'pagos', f, 'poliza_id,referencia');
        S.refsAplicadas = new Set(refsRows.map(r => r.referencia));
        S.refsPoliza = new Set(refsRows.map(r => `${r.poliza_id}|${r.referencia}`));
      } catch (_) {
        S.refsAplicadas = new Set(S.pagos.map(p => p.referencia));
        S.refsPoliza = new Set(S.pagos.map(p => `${p.poliza_id}|${p.referencia}`));
      }
    } else {
      S.pagos = []; S.refsAplicadas = new Set(); S.refsPoliza = new Set();
    }

    progreso('Cargando datos: tipo de cambio', 5, 6);
    S.tc = (await q(sb.from('tipo_cambio_historial').select('*').range(0, 999))).sort((a, b) => (b.fecha + b.hora).localeCompare(a.fecha + a.hora));
    rebuildIndexes();
    sincronizarIntermediarioActivo();
  } finally { S.cargando = false; progreso(null); }
}

async function importarCatalogosSugese(cats) {
  const resumen = {};
  if (cats.aseguradoras?.length) {
    const filas = cats.aseguradoras.map(a => ({ nombre: a.nombre, cedula_juridica: a.cedula_juridica, telefono: a.telefono || null, correo: a.correo || null }));
    await upsertChunks('aseguradoras', filas, 'nombre'); resumen.aseguradoras = filas.length;
  }
  const aseg = await fetchAll('aseguradoras'); const porNombre = new Map(aseg.map(a => [normalizeTextKey(a.nombre), a]));
  const idAseg = n => (porNombre.get(normalizeTextKey(n)) || {}).id || null;
  if (cats.productos?.length) {
    const mapa = new Map();
    cats.productos.forEach(p => {
      const a = idAseg(p.aseguradora) || (aseg.find(x => esAseguradoraINS(x)) || {}).id || null;
      const nomLinea = String(p.linea || p.nombre || '').trim();
      const ramo = String(p.ramo || 'General').trim();
      const symb = String(p.symb || '').trim().toUpperCase();
      if (!a || !nomLinea) return;
      const key = `${a}|${normalizeTextKey(ramo)}|${normalizeTextKey(nomLinea)}`;
      if (!mapa.has(key)) mapa.set(key, { aseguradora_id: a, ramo, nombre: nomLinea, symb });
    });
    const filas = [...mapa.values()];
    await upsertChunks('lineas', filas, 'aseguradora_id,ramo,nombre');
    resumen.lineas = filas.length;
  }
  const soc = new Map();
  (cats.corredurias || []).forEach(c => soc.set(c.licencia, { tipo: 'SC', codigo_sugese: c.licencia, nombre: c.nombre, cedula_juridica: c.cedula_juridica }));
  (cats.agencias || []).forEach(c => { if (!soc.has(c.licencia)) soc.set(c.licencia, { tipo: 'SA', codigo_sugese: c.licencia, nombre: c.nombre, cedula_juridica: c.cedula_juridica, aseguradora_exclusiva_id: c.exclusivo ? idAseg(c.aseguradora) : null }); });
  if (soc.size) { await upsertChunks('sociedades', [...soc.values()], 'codigo_sugese'); resumen.sociedades = soc.size; }
  // v4.4: SUGESE corta el nombre de la entidad a 35 caracteres; se reemplaza por el nombre completo de la sociedad
  // cuando el inicio corresponde a una sola correduría o agencia.
  const nombresSoc = [...soc.values(), ...(S.cat.sociedades || [])].map(z => ({ tipo: z.tipo, nombre: z.nombre, k: normalizeTextKey(z.nombre) }));
  const nombreCompleto = (v, tipo) => {
    const k = normalizeTextKey(v); if (!k) return v || null;
    const cand = nombresSoc.filter(z => z.tipo === tipo && (z.k === k || (String(v).trim().length >= 34 && z.k.startsWith(k))));
    const unicos = [...new Set(cand.map(z => z.nombre))];
    return unicos.length === 1 ? unicos[0] : v;
  };
  const inter = [];
  (cats.corredores || []).forEach(c => inter.push({ licencia: c.licencia, tipo: 'CS', nombre: c.nombre, cedula: c.cedula, sociedad_nombre: nombreCompleto(c.entidad, 'SC'), entidad_clave: normalizeTextKey(c.entidad) }));
  (cats.agentes || []).forEach(a => inter.push({ licencia: a.licencia, tipo: 'AS', nombre: a.nombre, cedula: a.cedula, aseguradora_id: idAseg(a.aseguradora), agencia_vinculada: a.agencia ? nombreCompleto(a.agencia, 'SA') : null, entidad_clave: normalizeTextKey(a.aseguradora) }));
  if (inter.length) { await upsertChunks('sugese_intermediarios', inter, 'tipo,licencia,entidad_clave'); resumen.intermediarios = inter.length; }
  return resumen;
}

// v5.0.0-a3: destino especial para pólizas nuevas sin dueño identificado (bandeja «sin asignar»)
const SIN_ASIGNAR = '__SIN_ASIGNAR__';
const normLic = v => String(v || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
function planificarImportacion(filas, ownerIdDestino, reasignarForzado = false) {
  const sinAsig = ownerIdDestino === SIN_ASIGNAR;
  if (sinAsig) ownerIdDestino = null;
  const dueno = S.cat.perfiles.find(x => x.id === ownerIdDestino);
  const sociedadId = dueno ? dueno.sociedad_id : S.sociedadId;
  const polSocPorNum = new Map(S.polizas.filter(p => p.sociedad_id === sociedadId).map(p => [p.numero_poliza, p]));
  const polSocPorPref = indicePrefijoPoliza(S.polizas.filter(p => p.sociedad_id === sociedadId));
  const clientesPorOwnerCed = new Set(S.clientes.filter(c => c.sociedad_id === sociedadId).map(c => `${c.owner_id}|${c.cedula}`));

  const plan = { nuevas: [], actualizadas: [], repartidasOtrasCarteras: 0, clientesNuevos: new Map(), omitidas: [], revisarNoRenueva: [], porLicencia: 0, sinAsignar: 0, licenciaDesconocida: 0 };
  // v5.0.0-a3: licencia del agente/corredor (columna opcional del archivo) → su perfil en esta sociedad
  const perfPorLic = new Map(S.cat.perfiles.filter(p => p.sociedad_id === sociedadId && p.licencia_sugese && p.activo !== false).map(p => [normLic(p.licencia_sugese), p.id]));
  const asegInsPlan = S.cat.aseguradoras.find(a => esAseguradoraINS(a));
  filas.forEach(f => {
    if (!f.cliente.cedula) { plan.omitidas.push({ fila: f, motivo: 'Sin cédula del asegurado' }); return; }
    // v4.3: el archivo trae la identificación como texto en notación científica (6.15582E+12): los dígitos ya se
    // perdieron en el origen y no se pueden recuperar. No se crea el asegurado; el usuario la revisa.
    if (/^\d+E\d+$/i.test(f.cliente.cedula)) { plan.omitidas.push({ fila: f, motivo: `Identificación en notación científica en el archivo (${f.cliente.cedula}): faltan dígitos. Corrija el archivo o registre al asegurado a mano (${f.cliente.nombre || 'sin nombre'})` }); return; }
    // v4.3: una póliza de Daños se reconoce por sus primeros 14 caracteres aunque cambie el módulo.
    const exSoc = polSocPorNum.get(f.numeroPoliza) || (prefijoPoliza(f.numeroPoliza) ? polSocPorPref.get(prefijoPoliza(f.numeroPoliza)) : null);
    if (exSoc && exSoc.fecha_vencimiento && f.fechaVencimiento && f.fechaVencimiento < exSoc.fecha_vencimiento) {
      plan.omitidas.push({ fila: f, motivo: `Vencimiento del archivo (${fmtFecha(f.fechaVencimiento)}) anterior al registrado (${fmtFecha(exSoc.fecha_vencimiento)})` }); return;
    }
    let ownerFinal;
    if (exSoc && !reasignarForzado) ownerFinal = exSoc.owner_id || null;
    else {
      const idLic = f.licencia ? perfPorLic.get(normLic(f.licencia)) : null;
      if (idLic) { ownerFinal = idLic; if (!exSoc) plan.porLicencia += 1; }
      else { if (f.licencia) plan.licenciaDesconocida += 1; ownerFinal = ownerIdDestino || null; }
    }
    if (!ownerFinal && !sinAsig && !(exSoc && !exSoc.owner_id)) { plan.omitidas.push({ fila: f, motivo: 'Sin intermediario destino válido' }); return; }
    if (!ownerFinal && !exSoc) plan.sinAsignar += 1;

    if (exSoc && exSoc.owner_id !== ownerIdDestino && !reasignarForzado) {
      plan.repartidasOtrasCarteras += 1;
    }
    const cliKey = `${ownerFinal}|${f.cliente.cedula}`;
    if (!clientesPorOwnerCed.has(cliKey) && !plan.clientesNuevos.has(cliKey)) {
      plan.clientesNuevos.set(cliKey, { ...f.cliente, owner_id: ownerFinal });
    }
    // v4.3: un producto que no renueva (por lo general emisiones) no debería venir en el listado de vencimientos: revisar.
    const linPlan = exSoc && exSoc.linea_id ? exSoc.linea_id : (asegInsPlan ? (r => r && r.linea && !r.provisional ? r.linea.id : null)(resolverLineaINS(f, asegInsPlan.id)) : null);
    const revisar = !!(linPlan && lineaNoRenueva(linPlan));
    if (revisar) plan.revisarNoRenueva.push({ ...f, _lineaId: linPlan });
    (exSoc ? plan.actualizadas : plan.nuevas).push({ ...f, _ownerFinal: ownerFinal, _exId: exSoc ? exSoc.id : null, _revisarNoRenueva: revisar });
  });
  return plan;
}
// v4.3: identificación dañada en el archivo (texto en notación científica, p. ej. 6.15582E+12 → 615582E12).
// Los dígitos se perdieron en el origen. Se reconoce al asegurado por el valor guardado de cargas anteriores
// (clientes.identificacion_archivo) o por la póliza ya registrada; si no, es alerta urgente para el usuario.
const idDanada = ced => /^\d+E\d+$/i.test(String(ced || ''));
const claveIdDanada = f => `${f.cliente.idArchivo || f.cliente.cedula}|${normalizeTextKey(f.cliente.nombre || '')}`;
function resolverIdentificacionesDanadas(filas) {
  const pend = new Map();
  filas.forEach(f => {
    const raw = f.cliente.idArchivo || f.cliente.cedula; if (!idDanada(raw)) return;
    f.cliente.idArchivo = raw;
    const nom = normalizeTextKey(f.cliente.nombre || '');
    const conAlias = S.clientes.filter(c => c.sociedad_id === S.sociedadId && (c.identificacion_archivo || []).includes(raw));
    let cli = conAlias.find(c => normalizeTextKey(c.nombre) === nom) || (conAlias.length === 1 ? conAlias[0] : null);
    if (!cli) {
      const pref = prefijoPoliza(f.numeroPoliza);
      const pol = S.polizas.find(p => p.sociedad_id === S.sociedadId && (p.numero_poliza === f.numeroPoliza || (pref && prefijoPoliza(p.numero_poliza) === pref)));
      const c = pol ? clienteDe(pol) : null; if (c && c.id && !idDanada(c.cedula)) cli = c;
    }
    if (cli) { f.cliente.cedula = cli.cedula; f.cliente.autoCorregida = true; return; }
    const k = claveIdDanada(f);
    if (!pend.has(k)) pend.set(k, { clave: k, raw, nombre: f.cliente.nombre || '', polizas: [] });
    pend.get(k).polizas.push(f.numeroPoliza);
  });
  return [...pend.values()];
}
// v4.3: identidad de póliza de Daños = LOC2+MASTECO2+SYMB3+NOPOLIZA7 (14 caracteres); el MOD (2) cambia cada año.
function prefijoPoliza(num) { const n = String(num || ''); return /^\d{2}\d{2}[A-Z0-9]{3}\d{7}\d{2}$/i.test(n) ? n.slice(0, 14).toUpperCase() : ''; }
function indicePrefijoPoliza(lista) {
  const m = new Map();
  lista.forEach(p => { const k = prefijoPoliza(p.numero_poliza); if (!k) return; const a = m.get(k); if (!a || String(p.numero_poliza) > String(a.numero_poliza)) m.set(k, p); });
  return m;
}
// v4.3: misma póliza en varios archivos → se conserva la fila con el vencimiento más reciente.
function depurarFilasVencimientos(filas) {
  const m = new Map(), avisos = [];
  filas.forEach(f => {
    const k = prefijoPoliza(f.numeroPoliza) || f.numeroPoliza;
    const a = m.get(k);
    if (!a) { m.set(k, f); return; }
    const gana = String(f.fechaVencimiento || '') > String(a.fechaVencimiento || '') ? f : a;
    m.set(k, gana);
  });
  const dup = filas.length - m.size;
  if (dup) avisos.push(`${dup} fila(s) repetidas entre archivos: se conservó la de vencimiento más reciente de cada póliza.`);
  return { filas: [...m.values()], avisos };
}

async function aplicarImportacion(plan, ownerIdDestino) {
  const dueno = S.cat.perfiles.find(x => x.id === ownerIdDestino);
  const sociedadId = (dueno && dueno.sociedad_id) || S.sociedadId;
  if (!sociedadId) throw new Error('Selecciona una sociedad e intermediario destino válidos.');

  const nuevosClientes = [...plan.clientesNuevos.values()].map(c => ({
    id: uid(), sociedad_id: sociedadId, owner_id: c.owner_id !== undefined ? c.owner_id : (ownerIdDestino === SIN_ASIGNAR ? null : ownerIdDestino),
    cedula: c.cedula, nombre: c.nombre || c.cedula, tipo_identificacion: deducirTipoId(c.cedula),
    ...repartirTelefonos(c.telefono, null), fecha_nacimiento: null, verificado: false, identidad_verificada: false, contacto_verificado: false,
    identificacion_archivo: c.idArchivo ? [c.idArchivo] : [],
    // v4.6.0: la dirección del archivo se guarda como texto; provincia, cantón y distrito los completa el usuario (opcionales).
    // v5.0.0-a12: las dos columnas van siempre (en una carga por bloques, una fila sin dirección dejaba direccion_revisar en null).
    direccion_detalle: String(c.direccion || '').trim() || null, direccion_revisar: !!String(c.direccion || '').trim()
  }));
  if (nuevosClientes.length) await upsertChunks('clientes', nuevosClientes, 'owner_id,cedula');
  nuevosClientes.forEach(c => { if (!S.clientes.some(x => x.owner_id === c.owner_id && x.cedula === c.cedula)) S.clientes.push(c); });

  const cliPorOwnerCed = new Map(S.clientes.filter(c => c.sociedad_id === sociedadId).map(c => [`${c.owner_id}|${c.cedula}`, c]));
  // v4.3: recordar el valor dañado del archivo en el asegurado existente para reconocerlo en próximas cargas.
  for (const f of [...plan.nuevas, ...plan.actualizadas]) {
    if (!f.cliente.idArchivo) continue;
    const cli = cliPorOwnerCed.get(`${f._ownerFinal}|${f.cliente.cedula}`);
    if (cli && !(cli.identificacion_archivo || []).includes(f.cliente.idArchivo)) {
      const arr = [...(cli.identificacion_archivo || []), f.cliente.idArchivo];
      await q(sb.from('clientes').update({ identificacion_archivo: arr }).eq('id', cli.id)); cli.identificacion_archivo = arr;
    }
  }
  // v4.6.0: clientes existentes con la dirección en blanco la reciben del archivo; nunca se pisa lo que el usuario ya escribió.
  const dirYa = new Set();
  for (const f of [...plan.nuevas, ...plan.actualizadas]) {
    const dir = String((f.cliente && f.cliente.direccion) || '').trim();
    if (!dir) continue;
    const cli = cliPorOwnerCed.get(`${f._ownerFinal}|${f.cliente.cedula}`);
    if (!cli || dirYa.has(cli.id) || String(cli.direccion_detalle || '').trim()) continue;
    dirYa.add(cli.id);
    await q(sb.from('clientes').update({ direccion_detalle: dir, direccion_revisar: true }).eq('id', cli.id));
    cli.direccion_detalle = dir; cli.direccion_revisar = true;
  }
  let asegIns = S.cat.aseguradoras.find(a => esAseguradoraINS(a));
  if (!asegIns) {
    const nuevaIns = { id: uid(), nombre: 'Instituto Nacional de Seguros', nombre_corto: 'INS', cedula_juridica: '4-000001902-22', telefono: '22876000', correo: 'contactenos@grupoins.com', color_primario: '#059669', color_secundario: '#0284c7' };
    await q(sb.from('aseguradoras').upsert([nuevaIns], { onConflict: 'nombre' }));
    const rec = await fetchAll('aseguradoras');
    S.cat.aseguradoras = rec;
    asegIns = rec.find(a => esAseguradoraINS(a)) || rec[0];
  }

  const existentesSoc = new Map(S.polizas.filter(p => p.sociedad_id === sociedadId).map(p => [p.numero_poliza, p]));
  const porId = new Map(S.polizas.map(p => [p.id, p]));
  const mapaFilas = new Map(), renombres = [], resumenFechas = { revisar: 0, sinContrato: 0, sinEmision: 0 };
  [...plan.nuevas, ...plan.actualizadas].forEach(f => {
    const ex = (f._exId && porId.get(f._exId)) || existentesSoc.get(f.numeroPoliza);
    // v4.3: historial de cambios detectados en la carga (módulo y vehículo).
    const hist = ex ? [...(ex.historial_estado || [])] : [];
    const evento = accion => hist.push({ fecha: getTodayISO(), accion, motivo: 'Carga de vencimientos', usuario: S.perfil.nombre, usuario_id: S.perfil.id });
    if (ex && ex.numero_poliza !== f.numeroPoliza) { renombres.push({ id: ex.id, nuevo: f.numeroPoliza }); evento(`Cambio de módulo: ${ex.numero_poliza} → ${f.numeroPoliza}`); }
    const esRT = !!(f.datosExtra && f.datosExtra.rt);
    let referencia = (ex && ex.referencia) || f.referencia || null;
    if (ex && !esRT && f.referencia && ex.referencia && f.referencia !== ex.referencia) { evento(`Cambio de vehículo: ${ex.referencia} → ${f.referencia}`); referencia = f.referencia; }
    if (esRT) referencia = f.referencia || referencia;
    if (f._revisarNoRenueva) evento('Revisar: producto marcado «no renueva» aparece en el listado de vencimientos');
    const ownerFinal = f._ownerFinal !== undefined ? f._ownerFinal : (ex ? ex.owner_id : (ownerIdDestino === SIN_ASIGNAR ? null : ownerIdDestino));
    const cliObj = cliPorOwnerCed.get(`${ownerFinal}|${f.cliente.cedula}`);
    if (!cliObj) return;
    // Si la póliza ya tiene línea se respeta (puede estar verificada/protegida); si no, se resuelve por símbolo.
    let resol = { linea: null, provisional: false };
    if (!(ex && ex.linea_id) && asegIns) {
      resol = resolverLineaPorCodigo(f, asegIns.id);
      if (!resol.linea) resol = resolverLineaINS(f, asegIns.id);
      if (!resol.linea) {
        const porNombre = S.cat.lineas.find(l => l.aseguradora_id === asegIns.id && f.ramo && f.linea && normalizeTextKey(l.ramo) === normalizeTextKey(f.ramo) && normalizeTextKey(l.nombre) === normalizeTextKey(f.linea));
        if (porNombre) resol = { linea: porNombre, provisional: false };
      }
    }
    const lin = resol.linea || (ex && ex.linea_id ? S.cat.lineas.find(l => l.id === ex.linea_id) : null);
    const conservar = !!(f.conservarMovimiento && ex);
    const modPol = conservar ? (ex.mod_poliza || f.modPoliza) : (f.modPoliza || (ex ? ex.mod_poliza : (f.numeroPoliza.length === 16 ? f.numeroPoliza.slice(-2) : '00')));
    // v4.5: tres fechas con origen. Póliza nueva: se deducen del archivo (ver calcularFechasPoliza). Póliza existente: conserva contrato y
    // emisión; no se inventa ninguna fecha. Lo que no se pueda deducir queda en blanco para que el usuario lo complete en la ficha.
    const calcF = calcularFechasPoliza({ esRT, numeroPoliza: f.numeroPoliza, formaPago: f.formaPago, modPoliza: modPol, numeroCuota: f.numeroCuota,
      fechaVencimiento: f.fechaVencimiento, fdesdeArchivo: esRT ? null : f.fechaDesde, contratoDesdeVigente: ex ? ex.vigencia_contrato_desde : null });
    const fechasF = fechasParaCarga(ex, calcF);
    if (fechasF.alertas.includes('REVISAR_VIGENCIA')) { evento('Revisar vigencia: el archivo indica un contrato distinto al guardado'); resumenFechas.revisar++; }
    if (fechasF.campos.vigencia_contrato_desde === null) resumenFechas.sinContrato++;
    if (fechasF.campos.fecha_emision === null) resumenFechas.sinEmision++;
    const contratoF = fechasF.campos.vigencia_contrato_desde;
    const rtPorVerificar = !!(esRT && !contratoF);
    const cuotaRT = esRT && contratoF ? Math.max(1, Math.round(monthsBetweenISO(contratoF, f.fechaVencimiento) / (f.mesesCicloRT || 12)) + 1) : null;
    mapaFilas.set(f.numeroPoliza, {
      id: ex ? ex.id : uid(), sociedad_id: sociedadId, owner_id: ownerFinal, cliente_id: cliObj.id,
      aseguradora_id: asegIns ? asegIns.id : null, linea_id: lin ? lin.id : null, linea_provisional: ex && ex.linea_id ? !!ex.linea_provisional : (lin ? (resol.provisional || !!f.lineaProvisional) : true), ramo: f.ramo || (lin ? lin.ramo : null) || null,
      numero_poliza: f.numeroPoliza, mod_poliza: modPol, forma_pago: f.formaPago, tipo_movimiento: conservar ? (ex.tipo_movimiento || f.tipoMovimiento) : f.tipoMovimiento, moneda: f.moneda, prima_total: f.prima,
      ...fechasF.campos,
      fecha_desde: f.fechaDesde || null, fecha_hasta: f.fechaHasta || null, fecha_vencimiento: f.fechaVencimiento,
      fecha_limite_pago: f.fechaLimitePago || addBusinessDaysISO(f.fechaVencimiento, 10), numero_cuota: f.numeroCuota || cuotaRT || (ex ? ex.numero_cuota : 1) || 1,
      cancelada_manual: ex ? ex.cancelada_manual : false, verificado: ex ? ex.verificado : false,
      referencia, historial_estado: hist.length ? hist : (ex ? ex.historial_estado || [] : []),
      datos_rt: f.datosExtra && f.datosExtra.rt ? { ...(ex && ex.datos_rt ? ex.datos_rt : {}), ...f.datosExtra.rt, ...(ex && ex.datos_rt ? { codigo_actividad: ex.datos_rt.codigo_actividad, prima_anual_estimada: ex.datos_rt.prima_anual_estimada, ...(ex.datos_rt.periodo_corto_manual ? { periodo_corto: ex.datos_rt.periodo_corto, periodo_corto_manual: true } : {}) } : {}), contrato_por_verificar: rtPorVerificar, emision_por_definir: !fechasF.campos.fecha_emision } : (ex ? ex.datos_rt : null), notificaciones: ex ? ex.notificaciones : []
    });
  });
  const filas = [...mapaFilas.values()];
  for (const rn of renombres) await q(sb.from('polizas').update({ numero_poliza: rn.nuevo, mod_poliza: rn.nuevo.slice(-2) }).eq('id', rn.id));
  await upsertChunks('polizas', filas, 'sociedad_id,numero_poliza');
  const idx = new Map(S.polizas.map((p, i) => [p.id, i]));
  filas.forEach(f => { if (idx.has(f.id)) S.polizas[idx.get(f.id)] = f; else S.polizas.push(f); });
  rebuildIndexes();
  return { clientes: nuevosClientes.length, nuevas: plan.nuevas.length, actualizadas: plan.actualizadas.length, repartidas: plan.repartidasOtrasCarteras, fechas: resumenFechas };
}

async function activarSociedad(id, activa) { await q(sb.from('sociedades').update({ activa }).eq('id', id)); const s = S.cat.sociedades.find(x => x.id === id); if (s) s.activa = activa; }
async function crearUsuario(d) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.correo)) throw new Error('Correo no válido.');
  if (String(d.clave || '').length < 8) throw new Error('La contraseña debe tener mínimo 8 caracteres.');
  if (!String(d.nombre || '').trim()) throw new Error('Falta el nombre.');
  if (!d.sociedad_id) throw new Error('Falta la sociedad.');
  if (d.rol === 'ASISTENTE' && !d.agente_id) throw new Error('El asistente necesita un intermediario asignado.');
  if (S.perfil.rol === 'ADMIN' && !['AGENTE', 'ASISTENTE'].includes(d.rol)) throw new Error('El administrador de sociedad solo puede crear Intermediarios o Asistentes.');
  const aux = crearClienteAux();
  const { data, error } = await aux.auth.signUp({ email: d.correo.trim(), password: d.clave });
  if (error) throw new Error(errMsg(error));
  if (!data.user || (data.user.identities && !data.user.identities.length)) throw new Error('Ese correo ya está registrado.');
  const esAg = d.rol === 'AGENTE' || !!d.es_agente;
  const perfil = {
    id: data.user.id, sociedad_id: d.sociedad_id, rol: d.rol, es_agente: esAg, nombre: d.nombre.trim(), correo: d.correo.trim(),
    cedula: d.cedula || null, telefono: sanitizePhone8(d.telefono) || null,
    agente_id: d.rol === 'ASISTENTE' ? d.agente_id : null, licencia_sugese: d.licencia || null,
    fecha_nacimiento: d.fecha_nacimiento || null,
    pct_admin_cartera: d.pct_admin_cartera === undefined || d.pct_admin_cartera === '' ? 20 : Number(d.pct_admin_cartera),
    modo_prueba: false, activo: d.activo !== false
  };
  await q(sb.from('perfiles').insert([perfil]));
  S.cat.perfiles = await fetchAll('perfiles_operativos');
  rebuildIndexes();
  sincronizarIntermediarioActivo();
  return perfil;
}

function tcVigente() { const t = S.tc[0]; return t ? { compra: Number(t.compra), venta: Number(t.venta), fecha: t.fecha, hora: t.hora, fuente: t.fuente } : { compra: 0, venta: 0, fecha: '', hora: '', fuente: 'Sin datos' }; }
async function sincronizarTC(auto) {
  const res = await fetch('https://apis.gometa.org/tdc/tdc.json'); if (!res.ok) throw new Error('El servicio del BCCR no respondió.');
  const d = await res.json(); const compra = roundMoney(d.compra), venta = roundMoney(d.venta);
  if (!(compra > 0 && venta > 0)) throw new Error('Respuesta de tipo de cambio inválida.');
  const hoy = getTodayISO();
  const ultimoHoy = S.tc.find(x => x.fecha === hoy);
  if (ultimoHoy && roundMoney(ultimoHoy.compra) === compra && roundMoney(ultimoHoy.venta) === venta) return ultimoHoy;
  const fila = { fecha: hoy, hora: getCostaRicaTime24(), compra, venta, fuente: auto ? 'BCCR Auto' : 'BCCR Consulta Manual' };
  await q(sb.from('tipo_cambio_historial').insert([fila])); S.tc.unshift(fila); return fila;
}

async function registrarPago(pol, { monto, fecha, referencia, origen, reactivarCancelada = false, soloAjuste = false, nuevaPrima = null }) {
  const ap = aplicarCobroAPoliza(pol, fecha, { reactivarCancelada, soloAjuste });
  const esAsist = S.perfil.rol === 'ASISTENTE';
  const idPago = uid();
  const est = esAsist ? { primaNeta: null, pctComision: null, comisionBruta: null, pctAdmin: null, comisionFinal: null } : comisionEstim(monto, pol);
  const payloadPago = {
    id: idPago, fecha_pago: fecha, monto, moneda: pol.moneda, referencia, origen,
    tipo_movimiento: ap.tipoMovimiento, numero_cuota: pol.numero_cuota, snapshot_previo: ap.snapshot,
    periodo_desde: ap.periodo ? ap.periodo.desde : null, periodo_hasta: ap.periodo ? ap.periodo.hasta : null
  };
  const campos = {
    fecha_vencimiento: ap.poliza.fecha_vencimiento,
    fecha_limite_pago: ap.poliza.fecha_limite_pago,
    vigencia_contrato_desde: ap.poliza.vigencia_contrato_desde,
    vigencia_contrato_hasta: ap.poliza.vigencia_contrato_hasta,
    mod_poliza: ap.poliza.mod_poliza,
    numero_cuota: ap.poliza.numero_cuota,
    tipo_movimiento: ap.poliza.tipo_movimiento,
    cancelada_manual: false
  };
  const { data, error } = await sb.rpc('registrar_pago_atomico', {
    p_pago: payloadPago, p_poliza_id: pol.id, p_poliza_campos: campos
  });
  if (error) throw new Error(errMsg(error));
  const pagoIdReal = data || idPago;
  if (nuevaPrima !== null && Math.abs(Number(pol.prima_total || 0) - Number(nuevaPrima)) > 0.009) {
    await actualizarPoliza(pol.id, { prima_total: nuevaPrima });
  }
  const i = S.polizas.findIndex(x => x.id === pol.id);
  if (i >= 0) S.polizas[i] = { ...S.polizas[i], ...campos };
  S.refsAplicadas.add(referencia);
  S.refsPoliza.add(`${pol.id}|${referencia}`);
  if (ui.progreso && ui.progreso.total) progreso(ui.progreso.texto, Math.min(ui.progreso.hecho + 1, ui.progreso.total), ui.progreso.total);
  S.pagos.unshift({
    ...payloadPago, id: pagoIdReal, sociedad_id: pol.sociedad_id, owner_id: pol.owner_id, poliza_id: pol.id,
    prima_neta: est.primaNeta, pct_comision: est.pctComision, comision_bruta: est.comisionBruta,
    pct_admin: est.pctAdmin, comision_final: pol.en_traspaso ? 0 : est.comisionFinal, comision_suspendida: !!pol.en_traspaso,
    comision_por_definir: !!est.porDefinir
  });
  return ap;
}

async function revertirPago(pago) {
  const pol = S.polizas.find(x => x.id === pago.poliza_id);
  if (!pago.snapshot_previo || !pol) throw new Error('Este pago no se puede revertir.');
  const { error } = await sb.rpc('revertir_pago_atomico', { p_pago_id: pago.id });
  if (error) throw new Error(errMsg(error));
  Object.assign(pol, pago.snapshot_previo);
  S.pagos = S.pagos.filter(x => x.id !== pago.id);
  S.refsAplicadas.delete(pago.referencia);
  S.refsPoliza.delete(`${pago.poliza_id}|${pago.referencia}`);
}

// Fase 4: Traspasos de Cartera entre Sociedades
async function iniciarTraspasoCartera(origenId, destinoId, fechaEfectiva, motivo) {
  const { data, error } = await sb.rpc('iniciar_traspaso_cartera', {
    p_intermediario_origen_id: origenId,
    p_intermediario_destino_id: destinoId,
    p_fecha_efectiva: fechaEfectiva,
    p_motivo: motivo
  });
  if (error) throw new Error(errMsg(error));
  await cargarDatos();
  return data;
}

async function resolverTraspasoCartera(traspasoId, accion, numeroOficio, fechaOficio, observacion) {
  const { error } = await sb.rpc('resolver_traspaso_cartera', {
    p_traspaso_id: traspasoId,
    p_accion: accion,
    p_numero_oficio: numeroOficio || null,
    p_fecha_oficio: fechaOficio || null,
    p_observacion: observacion || null
  });
  if (error) throw new Error(errMsg(error));
  // v4.3: al confirmarse el oficio, el padrón SUGESE refleja la nueva sociedad o agencia del intermediario.
  const tr = (S.traspasos || []).find(t => t.id === traspasoId);
  if (tr && String(accion) === 'CONFIRMADO') {
    try {
      const perf = S.cat.perfiles.find(p => p.id === tr.intermediario_id) || S.cat.perfiles.find(p => p.id === tr.perfil_anterior_id) || {};
      const soc = S.cat.sociedades.find(z => z.id === tr.sociedad_id);
      const it = (S.cat.intermediarios || []).find(i => (perf.licencia_sugese && String(i.licencia) === String(perf.licencia_sugese)) || (perf.cedula && sanitizeCedula(i.cedula) === sanitizeCedula(perf.cedula)));
      if (it && soc) {
        const upd = soc.tipo === 'SA' ? { agencia_vinculada: soc.nombre, sociedad_nombre: null } : { sociedad_nombre: soc.nombre, agencia_vinculada: null };
        await q(sb.from('sugese_intermediarios').update(upd).eq('id', it.id)); Object.assign(it, upd);
      } else toast('Traspaso aprobado. No se encontró al intermediario en el padrón para actualizar su sociedad.', 'warning');
    } catch (e) { toast(`Traspaso aprobado, pero el padrón no se pudo actualizar: ${errMsg(e)}`, 'warning'); }
  }
  await cargarDatos();
}

// Fase 5: Aplicar ajuste de comisión conciliada bajo aprobación del usuario
async function aprobarComisionConciliada(pagoId, comisionBrutaReal) {
  const { error } = await sb.rpc('aplicar_ajuste_comision_conciliada', {
    p_pago_id: pagoId,
    p_comision_bruta_real: roundMoney(comisionBrutaReal)
  });
  if (error) throw new Error(errMsg(error));
  const pg = S.pagos.find(x => x.id === pagoId);
  if (pg) {
    pg.comision_bruta = roundMoney(comisionBrutaReal);
    pg.comision_bruta_aseguradora = roundMoney(comisionBrutaReal);
    pg.comision_final = pg.comision_suspendida ? 0 : roundMoney(pg.comision_bruta * (1 - Number(pg.pct_admin || 0) / 100));
    pg.conciliado_aseguradora = true;
  }
}

async function guardarCliente(c) {
  const fila = {
    id: c.id || uid(), sociedad_id: c.sociedad_id, owner_id: c.owner_id,
    cedula: sanitizeCedula(c.cedula), nombre: String(c.nombre || '').trim(),
    tipo_identificacion: c.tipo_identificacion || deducirTipoId(c.cedula),
    nombre_contacto: String(c.nombre_contacto || '').trim() || null,
    ...repartirTelefonos(c.telefono, c.telefono_secundario), correo: c.correo || null,
    ...(c.pais !== undefined ? { pais: c.pais || 'Costa Rica', distrito_codigo: c.distrito_codigo ? Number(c.distrito_codigo) : null, direccion_detalle: String(c.direccion_detalle || '').trim() || null, direccion_revisar: false } : {}),
    fecha_nacimiento: c.fecha_nacimiento || null,
    identidad_verificada: c.identidad_verificada !== undefined ? !!c.identidad_verificada : !!c.verificado,
    contacto_verificado: c.contacto_verificado !== undefined ? !!c.contacto_verificado : !!c.verificado
  };
  if (!fila.cedula || !fila.nombre) throw new Error('Cédula y Asegurado son obligatorios.');
  const filasBD = await q(sb.from('clientes').upsert([fila], { onConflict: 'owner_id,cedula' }).select());
  Object.assign(fila, (filasBD && filasBD[0]) ? filasBD[0] : { verificado: fila.identidad_verificada && fila.contacto_verificado });
  const i = S.clientes.findIndex(x => x.owner_id === fila.owner_id && x.cedula === fila.cedula);
  if (i >= 0) S.clientes[i] = { ...S.clientes[i], ...fila, id: S.clientes[i].id };
  else S.clientes.push(fila);
  rebuildIndexes();
  return S.clientes.find(x => x.owner_id === fila.owner_id && x.cedula === fila.cedula) || fila;
}
async function actualizarCliente(id, campos) {
  const rows = await q(sb.from('clientes').update(campos).eq('id', id).select());
  const c = S.clientes.find(x => x.id === id);
  if (c) Object.assign(c, campos, (rows && rows[0]) ? rows[0] : {});
  rebuildIndexes();
}
async function borrarClienteBD(id, motivo) {
  const polsVinculadas = S.polizas.filter(p => p.cliente_id === id);
  if (polsVinculadas.length > 0) throw new Error(`No se puede borrar el asegurado porque tiene ${polsVinculadas.length} póliza(s) vinculada(s).`);
  // a19 (v3.31): solo ADMIN/SUPERADMIN, con motivo y copia en bitácora; la base valida todo.
  const { error } = await sb.rpc('borrar_asegurado', { p_cliente: id, p_motivo: String(motivo || '').trim() });
  if (error) throw new Error(errMsg(error));
  S.clientes = S.clientes.filter(x => x.id !== id);
  rebuildIndexes();
}
async function guardarPolizaManual(p) {
  const fila = { id: p.id || uid(), ...p };
  await q(sb.from('polizas').upsert([fila], { onConflict: 'sociedad_id,numero_poliza' }));
  const i = S.polizas.findIndex(x => x.id === fila.id);
  if (i >= 0) S.polizas[i] = { ...S.polizas[i], ...fila };
  else S.polizas.push({ notificaciones: [], ...fila });
}
async function actualizarPoliza(id, campos) {
  const rows = await q(sb.from('polizas').update(campos).eq('id', id).select('id,verificado,verificado_por,verificado_en,linea_id,linea_provisional,cliente_id'));
  const p = S.polizas.find(x => x.id === id);
  if (p) Object.assign(p, campos, (rows && rows[0]) ? rows[0] : {});
}
const puedeDesbloquearPoliza = p => !!p && (esSuper() || (rol() === 'ADMIN' && S.perfil.sociedad_id === p.sociedad_id) || (rol() === 'AGENTE' && p.owner_id === S.perfil.id));
async function borrarPolizaBD(id, motivo) {
  const tienePagos = S.pagos.some(p => p.poliza_id === id) || [...S.refsPoliza].some(k => k.startsWith(id + '|'));
  if (tienePagos) throw new Error('Las pólizas con historial de pagos no se borran; márcala como Cancelada (queda inactiva en históricos).');
  // a19 (v3.31): solo ADMIN/SUPERADMIN, con motivo, sin pagos ni cajero/comisiones; copia en bitácora.
  const { error } = await sb.rpc('borrar_poliza', { p_poliza: id, p_motivo: String(motivo || '').trim() });
  if (error) throw new Error(errMsg(error));
  S.polizas = S.polizas.filter(x => x.id !== id);
  if (ui.notifSel) ui.notifSel.delete(id);
}
async function limpiarDatosProduccionSociedad(socId) {
  if (!socId) throw new Error('Selecciona primero una sociedad activa.');
  // a19 (v3.31): con datos reales, el borrado total de una sociedad ya no se ofrece desde la app (solo SQL Editor, con respaldo).
  throw new Error('Por seguridad, «Limpiar datos de la sociedad» ya no se hace desde la app. Si de verdad hace falta, se ejecuta en el SQL Editor de Supabase con respaldo previo.');
  const { error } = await sb.rpc('limpiar_datos_sociedad', { p_sociedad_id: socId });
  if (error) throw new Error(errMsg(error));
  if (socId === S.sociedadId) {
    S.pagos = []; S.polizas = []; S.clientes = []; S.refsAplicadas.clear(); S.refsPoliza.clear();
    if (ui.notifSel) ui.notifSel.clear();
    rebuildIndexes();
  }
}
async function guardarTarifa(lineaId, campos) {
  const ex = S.cat.sociedadLineas.find(x => x.linea_id === lineaId);
  // v4.2: NULL = usar el % base del catálogo (antes se guardaba 0 y anulaba la comisión).
  const fila = { sociedad_id: S.sociedadId, linea_id: lineaId, pct_emision: ex ? ex.pct_emision ?? null : null, pct_renovacion: ex ? ex.pct_renovacion ?? null : null, paga_iva: ex ? ex.paga_iva : null, activa: ex ? ex.activa !== false : true, ...campos };
  await q(sb.from('sociedad_lineas').upsert([fila], { onConflict: 'sociedad_id,linea_id' }));
  if (ex) Object.assign(ex, fila); else S.cat.sociedadLineas.push(fila);
}
// v4.6.0: pagos cuya comisión quedó «por definir» (línea sin % o sin línea). Se recalculan al completar el %.
function pagosPorDefinir() { return (S.pagos || []).filter(p => p.comision_por_definir && !p.conciliado_aseguradora && !p.comision_pagada_fecha); }
async function recargarPagosEnMemoria() {
  const esAsistente = S.perfil && S.perfil.rol === 'ASISTENTE';
  const f = x => S.sociedadId ? x.eq('sociedad_id', S.sociedadId) : x;
  if (esAsistente) { try { S.pagos = await fetchAll('pagos_operativos', x => f(x).gte('fecha_pago', addMonthsISO(getTodayISO(), -14))); } catch (_) { S.pagos = []; } }
  else S.pagos = await fetchAll('pagos', x => f(x).gte('fecha_pago', addMonthsISO(getTodayISO(), -14)));
}
async function recalcularPorDefinir(polizaIds = null, { silencioso = false } = {}) {
  if (!pagosPorDefinir().length) return 0;
  const { data, error } = await sb.rpc('recalcular_comisiones_por_definir', { p_poliza_ids: polizaIds && polizaIds.length ? polizaIds : null });
  if (error) { if (!silencioso) throw new Error(errMsg(error)); return 0; }
  const n = Number(data || 0);
  if (n) { await recargarPagosEnMemoria(); if (!silencioso) toast(`${n} pago(s) recalculados con el % ya definido.`); else toast(`${n} comisión(es) «por definir» recalculadas.`, 'info'); }
  return n;
}
// v4.6.0: rebajos (deducciones/anulaciones del INS) y saldo arrastrado por corte, por intermediario y moneda.
function tarjetaRebajos() {
  const f = (S.saldos || []).filter(r => Number(r.rebajos_bruto || 0) > 0 || Number(r.saldo_acumulado || 0) < 0 || Number(r.neto_quincena || 0) < 0)
    .sort((a, b) => String(b.fecha_corte).localeCompare(String(a.fecha_corte))).slice(0, 12);
  if (!f.length) return '';
  return `<div class="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm text-xs space-y-2"><div class="font-extrabold uppercase text-rose-900">🔻 Rebajos de comisión y saldo por corte</div>
    <div class="overflow-x-auto"><table class="w-full text-left"><thead><tr class="text-[10px] uppercase text-slate-500"><th class="py-1">Corte</th><th>Intermediario</th><th>Mon.</th><th class="text-right">Comisión bruta</th><th class="text-right">Rebajos (bruto)</th><th class="text-right">Neto del corte</th><th class="text-right">Saldo acumulado</th></tr></thead><tbody class="divide-y divide-slate-100">
    ${f.map(r => `<tr><td class="py-1 font-mono">${fmtFecha(r.fecha_corte)}</td><td class="font-bold">${escapeHtml(ownerNombre(r.owner_id))}</td><td>${r.moneda}</td><td class="text-right tabular-nums">${fmtMonto(Number(r.bruto || 0), r.moneda)}</td><td class="text-right tabular-nums text-rose-700">−${fmtMonto(Number(r.rebajos_bruto || 0), r.moneda)}</td><td class="text-right tabular-nums font-bold ${Number(r.neto_quincena) < 0 ? 'text-rose-700' : ''}">${fmtMonto(Number(r.neto_quincena || 0), r.moneda)}</td><td class="text-right tabular-nums font-extrabold ${Number(r.saldo_acumulado) < 0 ? 'text-rose-700' : 'text-emerald-800'}">${fmtMonto(Number(r.saldo_acumulado || 0), r.moneda)}${Number(r.saldo_acumulado) < 0 ? '<div class="text-[10px] font-bold">se arrastra al próximo corte</div>' : ''}</td></tr>`).join('')}
    </tbody></table></div><p class="text-[10px] text-slate-500">Neto = comisión final de los pagos del corte − rebajos (después del % de administración). Si queda negativo, el saldo pasa al corte siguiente del mismo intermediario y moneda.</p></div>`;
}
function avisoComisionesPorDefinir() {
  const l = pagosPorDefinir(), pols = new Set(l.map(p => p.poliza_id)), sinLinea = [...pols].filter(id => { const po = S.polizas.find(x => x.id === id); return po && !po.linea_id; }).length;
  return `<div class="bg-amber-50 border border-amber-300 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
    <div><strong>⚠️ ${l.length} pago(s) con comisión «por definir»</strong> (${pols.size} póliza(s)${sinLinea ? `, ${sinLinea} sin línea asignada` : ''}). Quedaron en ₡0 porque la línea no tiene % definido. Completa el % en <em>Comisiones</em> (o asigna la línea a la póliza) y se recalculan.</div>
    <button data-act="recalc-por-definir" class="px-3 py-2 rounded-xl bg-amber-600 text-white font-extrabold">Recalcular ahora</button></div>`;
}
// v5.0.0-a1: antes se registraba aquí, pero ACC se crea después (vistas) y lanzaba ReferenceError; ahora se registra en modulos/00_base.js
function accRecalcularPorDefinir() {
  return conTarea('recalc-pd', async () => {
    const n = await recalcularPorDefinir(null);
    if (!n) toast('Siguen sin % definido: completa el % de la línea y vuelve a intentar.', 'warning');
    render();
  });
}
async function guardarMediosPago(asegId, medios) { await q(sb.from('aseguradoras').update({ medios_pago: medios }).eq('id', asegId)); const a = S.cat.aseguradoras.find(x => x.id === asegId); if (a) a.medios_pago = medios; }
async function crearAseguradora(d) {
  const def = defaultAsegMeta(d.nombre);
  const fila = { id: uid(), nombre: d.nombre.trim(), nombre_corto: (d.nombre_corto || def.corto).trim(), cedula_juridica: d.cedula || null, color_primario: def.p, color_secundario: def.s, medios_pago: { sinpe: d.sinpe || '', nota: d.nota || '', cuentasCRC: [], cuentasUSD: [] } };
  await q(sb.from('aseguradoras').insert([fila])); S.cat.aseguradoras.push(fila); rebuildIndexes();
}
async function actualizarPerfil(id, campos) { await q(sb.from('perfiles').update(campos).eq('id', id)); const p = S.cat.perfiles.find(x => x.id === id); if (p) Object.assign(p, campos); rebuildIndexes(); sincronizarIntermediarioActivo(); }
