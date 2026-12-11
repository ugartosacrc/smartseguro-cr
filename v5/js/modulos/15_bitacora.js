// =========================================================================
// BITÁCORA DE ACTIVIDAD (v5.0.0-a7) — informativa e inmutable; lo que cada rol ve lo decide la base de datos
// =========================================================================
const BIT_TIPOS = [['TODOS', 'Todas las actividades'], ['ACCESO', 'Accesos'], ['CARGA', 'Cargas de archivos'], ['AVISOS', 'Envío de avisos'], ['EXPORTACION', 'Exportaciones'],
  ['ASEGURADO', 'Asegurados'], ['POLIZA', 'Pólizas'], ['PAGO', 'Pagos'], ['ASIGNACION', 'Asignaciones de cartera'], ['USUARIO', 'Usuarios'], ['SOCIEDAD', 'Sociedades']];
const BIT_BADGE = { ACCESO: 'bg-slate-100 text-slate-800', CARGA: 'bg-indigo-100 text-indigo-900', AVISOS: 'bg-sky-100 text-sky-900', EXPORTACION: 'bg-violet-100 text-violet-900',
  ASEGURADO: 'bg-emerald-100 text-emerald-900', POLIZA: 'bg-teal-100 text-teal-900', PAGO: 'bg-amber-100 text-amber-900', ASIGNACION: 'bg-orange-100 text-orange-900',
  USUARIO: 'bg-rose-100 text-rose-900', SOCIEDAD: 'bg-fuchsia-100 text-fuchsia-900' };

// Registra un evento que solo conoce la app (accesos, exportaciones, avisos). Nunca interrumpe el trabajo del usuario.
function logActividad(tipo, descripcion, owner) {
  try { Promise.resolve(sb.rpc('registrar_actividad', { p_tipo: tipo, p_descripcion: String(descripcion || '').slice(0, 300), p_owner: owner || null })).catch(() => {}); } catch (_) {}
}
const bitMesAtras = () => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 10); };
const bitVeHistorial = () => esAdmin();          // SUPERADMIN y ADMIN consultan meses anteriores y exportan
const bitEstado = () => (ui.bit = ui.bit || { filas: null, cargando: false, error: '' });

async function cargarBitacora() {
  const b = bitEstado(); b.cargando = true; b.error = ''; render();
  try {
    let qy = sb.from('bitacora_actividad').select('*').order('created_at', { ascending: false }).limit(1000);
    const desde = bitVeHistorial() ? F('bitDesde', bitMesAtras()) : bitMesAtras(), hasta = bitVeHistorial() ? F('bitHasta', '') : '';
    if (desde) qy = qy.gte('created_at', desde + 'T00:00:00-06:00');
    if (hasta) qy = qy.lte('created_at', hasta + 'T23:59:59-06:00');
    const u = F('bitUsr', ''), o = F('bitOwner', ''), t = F('bitTipo', 'TODOS'), s = F('bitSoc', '');
    if (u) qy = qy.eq('usuario_id', u);
    if (o === '__SIN__') qy = qy.is('owner_id', null); else if (o) qy = qy.eq('owner_id', o);
    if (t !== 'TODOS') qy = qy.eq('tipo', t);
    if (s && esSuper()) qy = qy.eq('sociedad_id', s);
    const { data, error } = await qy; if (error) throw new Error(errMsg(error));
    b.filas = data || [];
  } catch (e) { b.error = errMsg(e); b.filas = []; }
  b.cargando = false; render();
}
const bitDetalle = f => {
  const a = f.valor_anterior, n = f.valor_nuevo; if (!a && !n) return '';
  const nombreOwner = v => (v ? ownerNombre(v) : 'sin asignar');
  return Object.keys(Object.assign({}, a || {}, n || {})).map(k => {
    const x = a ? a[k] : null, y = n ? n[k] : null;
    const fx = k === 'owner_id' ? nombreOwner(x) : (x === null || x === undefined || x === '' ? '—' : String(x));
    const fy = k === 'owner_id' ? nombreOwner(y) : (y === null || y === undefined || y === '' ? '—' : String(y));
    return `${escapeHtml(k)}: <span class="text-slate-500">${escapeHtml(fx)}</span> → <strong>${escapeHtml(fy)}</strong>`;
  }).join('<br>');
};
const bitHora = iso => { try { return new Date(iso).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); } catch (_) { return iso; } };

function paramBitacora() {
  const b = bitEstado();
  const ve = bitVeHistorial();
  const rol0 = rol();
  const usuarios = S.cat.perfiles.filter(p => esSuper() ? (!S.sociedadId || p.sociedad_id === S.sociedadId || p.rol === 'SUPERADMIN') : true)
    .filter(p => rol0 === 'AGENTE' ? (p.id === S.perfil.id || p.agente_id === S.perfil.id) : true).sort((a, c) => a.nombre.localeCompare(c.nombre));
  const mostrarUsr = rol0 !== 'ASISTENTE';                 // el asistente solo se ve a sí mismo: no necesita filtro
  const mostrarOwner = esAdmin();                          // varias carteras: filtro por intermediario
  const sels = `
    ${esSuper() ? `<select data-in="bitSoc" class="${SEL}"><option value="">Todas las sociedades</option>${S.cat.sociedades.filter(s => s.activa).map(s => `<option value="${s.id}" ${F('bitSoc') === s.id ? 'selected' : ''}>${escapeHtml(s.nombre)}</option>`).join('')}</select>` : ''}
    ${mostrarOwner ? `<select data-in="bitOwner" class="${SEL}"><option value="">Todos los intermediarios</option><option value="__SIN__" ${F('bitOwner') === '__SIN__' ? 'selected' : ''}>Sin asignar</option>${getOwners().map(o => `<option value="${o.id}" ${F('bitOwner') === o.id ? 'selected' : ''}>${escapeHtml(o.nombre)}</option>`).join('')}</select>` : ''}
    ${mostrarUsr ? `<select data-in="bitUsr" class="${SEL}"><option value="">Todos los usuarios</option>${usuarios.map(u => `<option value="${u.id}" ${F('bitUsr') === u.id ? 'selected' : ''}>${escapeHtml(u.nombre)}</option>`).join('')}</select>` : ''}
    <select data-in="bitTipo" class="${SEL}">${BIT_TIPOS.map(([v, l]) => `<option value="${v}" ${F('bitTipo', 'TODOS') === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
    ${ve ? `<label class="text-[11px] font-bold text-slate-600">Desde <input type="date" data-in="bitDesde" value="${escapeHtml(F('bitDesde', bitMesAtras()))}" class="${SEL}"></label><label class="text-[11px] font-bold text-slate-600">Hasta <input type="date" data-in="bitHasta" value="${escapeHtml(F('bitHasta', ''))}" class="${SEL}"></label>` : ''}
    <button data-act="bit-cargar" class="px-3.5 py-2 rounded-xl bg-[#0b2545] text-white text-xs font-extrabold">🔎 Consultar</button>
    ${ve && b.filas && b.filas.length ? `<button data-act="bit-exportar" class="px-3.5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">⬇️ Exportar</button>` : ''}`;
  const filas = b.filas;
  const pg = filas ? paginar('bit', filas, 50) : null;
  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
    <div><h2 class="text-sm font-extrabold">🧾 Bitácora de actividad</h2>
    <p class="text-xs text-slate-500">Registro informativo que nadie puede modificar ni borrar. ${ve ? 'Por defecto se muestra el último mes; elige otro lapso con Desde / Hasta y exporta si lo necesitas.' : 'Muestra el último mes.'} ${rol0 === 'ASISTENTE' ? 'Ves solo tu propia actividad.' : rol0 === 'AGENTE' ? 'Ves tu actividad, la de tus asistentes y lo que otros hicieron en tu cartera.' : ''}</p></div>
    <div class="flex flex-wrap items-center gap-2">${sels}</div>
    ${b.error ? `<div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">${escapeHtml(b.error)}</div>` : ''}
    ${b.cargando ? '<div class="text-xs text-slate-500 py-6 text-center">Consultando la bitácora…</div>' : !filas ? '<div class="text-xs text-slate-500 py-6 text-center">Pulsa «Consultar».</div>' : `
    <div class="text-[11px] text-slate-500">${filas.length}${filas.length >= 1000 ? '+ (se muestran las 1000 más recientes; afina los filtros)' : ''} registro(s)</div>
    <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">${th('Fecha y hora', 'Usuario', 'Actividad', 'Descripción', 'Detalle')}<tbody class="divide-y divide-slate-100">
      ${pg.filas.length ? pg.filas.map(f => `<tr><td class="px-4 py-2 whitespace-nowrap font-mono">${escapeHtml(bitHora(f.created_at))}</td><td class="px-4 py-2 font-bold">${escapeHtml(f.usuario_nombre || '—')}</td><td class="px-4 py-2"><span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${BIT_BADGE[f.tipo] || 'bg-slate-100'}">${escapeHtml(f.tipo)}</span></td><td class="px-4 py-2">${escapeHtml(f.descripcion)}</td><td class="px-4 py-2 text-[11px]">${bitDetalle(f)}</td></tr>`).join('') : '<tr><td colspan="5" class="px-4 py-8 text-center text-slate-400">Sin actividad en este filtro.</td></tr>'}
    </tbody></table></div>${pg.nav}`}
  </div>`;
}
ACC['bit-cargar'] = () => cargarBitacora();
ACC['bit-exportar'] = () => {
  const b = bitEstado(); if (!b.filas || !b.filas.length) throw new Error('Primero consulta la bitácora.');
  const filas = b.filas.map(f => ({ 'Fecha y hora': bitHora(f.created_at), Usuario: f.usuario_nombre || '', Actividad: f.tipo, Descripción: f.descripcion, 'Valor anterior': f.valor_anterior ? JSON.stringify(f.valor_anterior) : '', 'Valor nuevo': f.valor_nuevo ? JSON.stringify(f.valor_nuevo) : '' }));
  exportarFilasXlsx(filas, 'Bitacora', `Bitacora_actividad_${getTodayISO()}.xlsx`);
  logActividad('EXPORTACION', `Exportó la bitácora de actividad (${filas.length} registros)`);
};
