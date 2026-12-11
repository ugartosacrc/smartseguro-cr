// =========================================================================
// v5.0.0-a2 — LISTA ESTÁNDAR (una sola forma de hacer listas en toda la app)
// Casilla de selección (sobre TODO el filtro, no solo la página), encabezado fijo,
// orden por columnas, paginación, contador y barra de acciones.
// Los filtros viven en la barra de cada vista; se arman con filtroSelect().
// =========================================================================
const LISTAS = {}; // por clave: { sel: Set|null, ids: [ids de todo el filtro] }

function filtroSelect(clave, titulo, opciones, defecto = 'TODAS') {
  const v = String(F(clave, defecto));
  return `<select data-in="${clave}" title="${escapeHtml(titulo)}" class="${SEL}">${opciones.map(([val, et]) => `<option value="${escapeHtml(val)}" ${v === String(val) ? 'selected' : ''}>${escapeHtml(et)}</option>`).join('')}</select>`;
}

/**
 * cfg:
 *  clave      identificador de la lista (orden, página, selección)
 *  cols       [{ k, l, right?, cls?, orden?: fila=>valor, celda: fila=>html }]
 *  filas      filas YA filtradas
 *  idDe       fila => id (texto)
 *  sel        Set de ids seleccionados (opcional; si falta no hay casillas)
 *  acciones   nSel => html de botones extra para la barra (opcional)
 *  ordenDefecto  (a,b)=>número, solo si el usuario no eligió columna (opcional)
 *  fila       fila => { cls?, estilo? } (opcional)
 *  pp         filas por página (40)
 *  vacio      texto cuando no hay filas
 */
function listaEstandar(cfg) {
  const { clave, cols, filas, idDe, sel = null, pp = 40, vacio = 'Sin registros en este filtro.' } = cfg;
  const extractores = {}; cols.forEach(c => { if (c.orden) extractores[c.k] = c.orden; });
  const eligio = ui.sort[clave] && ui.sort[clave].col;
  let datos = aplicarOrden(clave, filas, extractores);
  if (!eligio && cfg.ordenDefecto) datos = datos.slice().sort(cfg.ordenDefecto);
  const ids = datos.map(idDe);
  LISTAS[clave] = { sel, ids };
  const pg = paginar(clave, datos, pp);
  const nSel = sel ? ids.reduce((n, i) => n + (sel.has(i) ? 1 : 0), 0) : 0;
  const todos = !!sel && ids.length > 0 && nSel === ids.length;

  const enc = [];
  if (sel) enc.push(`<input type="checkbox" data-act="lst-sel-todos" data-l="${clave}" title="Seleccionar o quitar los ${ids.length} registros del filtro" ${todos ? 'checked' : ''}>`);
  cols.forEach(c => enc.push(c.orden ? { k: c.k, l: c.l, right: c.right } : (c.right ? '>' : '') + c.l));

  const barra = `<div class="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-[11px] text-slate-600 bg-slate-50 border-b border-slate-200">
    <span><strong class="text-slate-900">${ids.length}</strong> registro(s)${sel && nSel ? ` • <strong class="text-emerald-800">${nSel} seleccionado(s)</strong>` : ''}</span>
    <span class="flex flex-wrap items-center gap-2">${sel && nSel ? `<button data-act="lst-sel-limpiar" data-l="${clave}" class="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold">Quitar selección</button>` : ''}${cfg.acciones ? cfg.acciones(nSel) : ''}</span></div>`;

  const nCols = cols.length + (sel ? 1 : 0);
  const cuerpo = pg.filas.length ? pg.filas.map(r => {
    const id = idDe(r), ex = cfg.fila ? (cfg.fila(r) || {}) : {};
    return `<tr class="hover:brightness-95 transition ${ex.cls || ''}" style="${ex.estilo || ''}">${sel ? `<td class="px-3 py-2.5"><input type="checkbox" data-act="lst-sel" data-l="${clave}" data-id="${escapeHtml(id)}" ${sel.has(id) ? 'checked' : ''}></td>` : ''}${cols.map(c => `<td class="px-4 py-2.5 ${c.right ? 'text-right tabular-nums' : ''} ${c.cls || ''}">${c.celda(r)}</td>`).join('')}</tr>`;
  }).join('') : `<tr><td colspan="${nCols}" class="px-4 py-8 text-center text-slate-400">${escapeHtml(vacio)}</td></tr>`;

  return `<div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">${barra}
    <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">${thSort(clave, enc)}<tbody class="divide-y divide-slate-100">${cuerpo}</tbody></table></div>${pg.nav}</div>`;
}

ACC['lst-sel'] = el => { const L = LISTAS[el.dataset.l]; if (!L || !L.sel) return; if (el.checked) L.sel.add(el.dataset.id); else L.sel.delete(el.dataset.id); render(); };
ACC['lst-sel-todos'] = el => { const L = LISTAS[el.dataset.l]; if (!L || !L.sel) return; L.ids.forEach(id => { if (el.checked) L.sel.add(id); else L.sel.delete(id); }); render(); };
ACC['lst-sel-limpiar'] = el => { const L = LISTAS[el.dataset.l]; if (L && L.sel) L.sel.clear(); render(); };
