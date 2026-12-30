// =========================================================================
// REPORTERÍA EJECUTIVA Y OPERATIVA
// =========================================================================
function calcularDatosReporte() {
  const repTipo = F('repTipo', 'produccion');
  const { mes, anio } = mesAnio();
  const repCorte = F('repCorte', 'TODO'), repAseg = F('repAseg', 'TODAS'), repMon = F('repMon', 'TODAS');
  const repAg = esAdmin() ? F('repAgente', 'TODOS') : S.perfil.id;
  const hoy = getTodayISO();

  const matchAg = oid => repAg === 'TODOS' || oid === repAg;
  const matchAseg = aid => repAseg === 'TODAS' || aid === repAseg;
  const matchMon = mon => repMon === 'TODAS' || mon === repMon;
  const matchFecha = f => {
    const s = String(f || '');
    if (!s.startsWith(`${anio}-${mes}`)) return false;
    if (repCorte === '1') return +s.slice(8, 10) <= 15;
    if (repCorte === '2') return +s.slice(8, 10) >= 16;
    return true;
  };
  const polMap = new Map(S.polizas.map(p => [p.id, p]));

  if (repTipo === 'produccion') {
    const rows = pagVisibles().filter(p => {
      const pol = polMap.get(p.poliza_id) || {};
      return matchFecha(p.fecha_pago) && matchAg(p.owner_id || pol.owner_id) && matchAseg(pol.aseguradora_id) && matchMon(p.moneda);
    }).sort((a, b) => String(b.fecha_pago).localeCompare(String(a.fecha_pago))).map(p => {
      const pol = polMap.get(p.poliza_id) || {}, cli = clienteDe(pol), av = asegVisual(pol.aseguradora_id);
      const est = comisionEstim(Number(p.monto || 0), { ...pol, tipo_movimiento: p.tipo_movimiento || pol.tipo_movimiento || 'Renovación', owner_id: p.owner_id || pol.owner_id });
      const base = {
        Fecha: fmtFecha(p.fecha_pago), Recibo: p.referencia || '', Poliza: pol.numero_poliza || '',
        Aseguradora: av.corto, Asegurado: cli.nombre || '', Intermediario: ownerNombre(p.owner_id || pol.owner_id),
        Ramo: pol.linea_id ? lineaNombre(pol.linea_id) : (pol.ramo || '—'),
        Movimiento: p.tipo_movimiento || pol.tipo_movimiento || 'Renovación', Moneda: p.moneda, Prima_Bruta: roundMoney(p.monto || 0)
      };
      if (esAsist()) return base;
      return {
        ...base,
        Prima_Neta: roundMoney(p.prima_neta ?? est.primaNeta),
        Pct_Com: p.pct_comision ?? est.pctComision,
        Com_Bruta: roundMoney(p.comision_bruta ?? est.comisionBruta),
        Pct_Admin: p.pct_admin ?? est.pctAdmin,
        Neto_Intermediario: roundMoney(p.comision_final ?? est.comisionFinal)
      };
    });
    return { titulo: `Producción y Cobranza (${anio}-${mes}${repCorte !== 'TODO' ? ' Corte ' + repCorte : ''})`, rows };
  }

  if (repTipo === 'morosidad') {
    const rows = polVisibles().filter(p => matchAg(p.owner_id) && matchAseg(p.aseguradora_id) && matchMon(p.moneda))
      .map(p => ({ p, life: calcularCicloVida(p, hoy) }))
      .filter(x => x.life.code === 'GRACIA' || x.life.code === 'VENCIDA')
      .sort((a, b) => a.life.diasRestantes30 - b.life.diasRestantes30)
      .map(({ p, life }) => {
        const cli = clienteDe(p), av = asegVisual(p.aseguradora_id);
        return {
          Dias_Para_Cancelacion: life.diasRestantes30 >= 999 ? 'Deducción' : life.diasRestantes30, Estatus: life.estatus, Poliza: p.numero_poliza,
          Aseguradora: av.corto, Asegurado: cli.nombre || '—', Contacto: cli.nombre_contacto || '—',
          Telefono: cli.telefono || 'Sin teléfono', Intermediario: ownerNombre(p.owner_id),
          Vencimiento: fmtFecha(cobroDe(p).venc), Limite_Pago: fmtFecha(cobroDe(p).limite),
          Moneda: p.moneda, Prima_Bruta: roundMoney(p.prima_total || 0), Credito_Aplicado: roundMoney(cobroDe(p).credito), Monto_A_Cobrar: roundMoney(cobroDe(p).monto)
        };
      });
    return { titulo: 'Morosidad y Riesgo de Cancelación (Ventana Legal 30 Días)', rows };
  }

  if (repTipo === 'concentracion') {
    const map = new Map();
    polVisibles().filter(p => matchAg(p.owner_id) && matchAseg(p.aseguradora_id) && matchMon(p.moneda)).forEach(p => {
      if (calcularCicloVida(p, hoy).estado !== 'Vigente') return;
      const av = asegVisual(p.aseguradora_id), ramo = p.linea_id ? lineaNombre(p.linea_id) : (p.ramo || 'General');
      const k = `${av.corto}|${ramo}|${p.moneda}`;
      if (!map.has(k)) map.set(k, { Aseguradora: av.corto, Aseguradora_Legal: av.nombreLegal, Ramo_Linea: ramo, Moneda: p.moneda, Polizas_Vigentes: 0, Prima_Anualizada_Est: 0, ...(esAsist() ? {} : { Comision_Neta_Ciclo: 0 }) });
      const it = map.get(k);
      it.Polizas_Vigentes += 1;
      it.Prima_Anualizada_Est = roundMoney(it.Prima_Anualizada_Est + Number(p.prima_total || 0) * (12 / mesesCiclo(p.forma_pago)));
      if (!esAsist()) it.Comision_Neta_Ciclo = roundMoney(it.Comision_Neta_Ciclo + comisionEstim(Number(p.prima_total || 0), p).comisionFinal);
    });
    return { titulo: 'Concentración y Rentabilidad por Aseguradora y Ramo', rows: [...map.values()].sort((a, b) => b.Polizas_Vigentes - a.Polizas_Vigentes) };
  }

  if (repTipo === 'retencion') {
    const rows = polVisibles().filter(p => matchAg(p.owner_id) && matchAseg(p.aseguradora_id) && matchMon(p.moneda))
      .filter(p => calcularCicloVida(p, hoy).estado === 'Cancelada')
      .map(p => {
        const cli = clienteDe(p), av = asegVisual(p.aseguradora_id);
        return {
          Poliza: p.numero_poliza, Aseguradora: av.corto, Asegurado: cli.nombre || '—',
          Telefono: cli.telefono || '—', Intermediario: ownerNombre(p.owner_id),
          Motivo: p.cancelada_manual ? 'Cancelación Manual' : 'Falta de Pago (> 30 días)',
          Ultimo_Vencimiento: fmtFecha(p.fecha_vencimiento), Moneda: p.moneda,
          Prima_Ciclo: roundMoney(p.prima_total || 0),
          Prima_Anual_Perdida: roundMoney(Number(p.prima_total || 0) * (12 / mesesCiclo(p.forma_pago)))
        };
      });
    return { titulo: 'Retención y Pólizas Canceladas (Histórico Inactivo)', rows };
  }

  const rows = cliVisibles().filter(c => matchAg(c.owner_id)).map(c => {
    const pols = S.polizas.filter(p => p.cliente_id === c.id);
    const sinTel = !sanitizePhone8(c.telefono);
    const sinMail = !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.correo || '').trim());
    return {
      Asegurado: c.nombre || '—', Cedula: c.cedula || '—', Contacto: c.nombre_contacto || '—',
      Intermediario: ownerNombre(c.owner_id), Telefono: c.telefono || 'FALTA', Correo: c.correo || 'FALTA',
      Identidad: c.identidad_verificada ? 'SÍ' : 'PENDIENTE', Contacto: c.contacto_verificado ? 'SÍ' : 'PENDIENTE', Polizas_Vinculadas: pols.length,
      Observacion: !c.contacto_verificado ? 'Pendiente verificar contacto' : (sinTel && sinMail ? 'Sin teléfono ni correo' : 'OK')
    };
  }).filter(r => r.Verificado === 'PENDIENTE' || r.Telefono === 'FALTA' || r.Correo === 'FALTA');
  return { titulo: 'Auditoría de Contactabilidad y Verificación (🛡️)', rows };
}

function superReporteria() {
  const repTipo = F('repTipo', 'produccion');
  const { mes, anio, y } = mesAnio();
  const repCorte = F('repCorte', 'TODO'), repAseg = F('repAseg', 'TODAS'), repMon = F('repMon', 'TODAS');
  const { titulo, rows } = calcularDatosReporte();
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const asegs = S.cat.aseguradoras.slice().sort((a, b) => a.nombre.localeCompare(b.nombre));

  return `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div><h2 class="text-sm font-extrabold text-slate-900">📊 Centro de Reportería Ejecutiva y Operativa</h2><p class="text-xs text-slate-500">5 reportes gerenciales con filtros dinámicos y exportación directa a Excel (.xlsx) e Impresión / PDF.</p></div>
      <div class="flex flex-wrap gap-2">
        <button data-act="rep-excel" class="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold">📥 Exportar Excel (.xlsx)</button>
        <button data-act="rep-print" class="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-extrabold">🖨️ Imprimir / PDF</button>
      </div>
    </div>

    <div class="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
      <div class="lg:col-span-2">
        <label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Tipo de Reporte</label>
        <select data-in="repTipo" class="${INPUT}">
          <option value="produccion" ${repTipo === 'produccion' ? 'selected' : ''}>1. Producción y Comisiones (Cortes INS)</option>
          <option value="morosidad" ${repTipo === 'morosidad' ? 'selected' : ''}>2. Morosidad y Riesgo Cancelación (30 días)</option>
          <option value="concentracion" ${repTipo === 'concentracion' ? 'selected' : ''}>3. Concentración y Rentabilidad por Aseguradora</option>
          <option value="retencion" ${repTipo === 'retencion' ? 'selected' : ''}>4. Retención y Pólizas Canceladas</option>
          <option value="auditoria" ${repTipo === 'auditoria' ? 'selected' : ''}>5. Auditoría de Contactabilidad y Verificación</option>
        </select>
      </div>
      ${repTipo === 'produccion' ? `
      <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Mes / Año</label><div class="flex gap-1"><select data-in="mes" class="${INPUT}">${MESES.map(([v, n]) => `<option value="${v}" ${mes === v ? 'selected' : ''}>${n.slice(0, 3)}</option>`).join('')}</select><select data-in="anio" class="${INPUT}">${[+y - 1, +y].map(a => `<option ${String(anio) === String(a) ? 'selected' : ''}>${a}</option>`).join('')}</select></div></div>
      <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Corte Quincenal</label><select data-in="repCorte" class="${INPUT}"><option value="TODO">Todo el mes</option><option value="1" ${repCorte === '1' ? 'selected' : ''}>Corte 1 (1 al 15)</option><option value="2" ${repCorte === '2' ? 'selected' : ''}>Corte 2 (16 a fin)</option></select></div>` : ''}
      <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Aseguradora</label><select data-in="repAseg" class="${INPUT}"><option value="TODAS">Todas las aseguradoras</option>${asegs.map(a => `<option value="${a.id}" ${repAseg === a.id ? 'selected' : ''}>${escapeHtml(asegVisual(a).corto)} — ${mayusHtml(a.nombre)}</option>`).join('')}</select></div>
      <div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Moneda</label><select data-in="repMon" class="${INPUT}"><option value="TODAS">CRC y USD</option><option value="CRC" ${repMon === 'CRC' ? 'selected' : ''}>Solo Colones (CRC)</option><option value="USD" ${repMon === 'USD' ? 'selected' : ''}>Solo Dólares (USD)</option></select></div>
      ${esAdmin() ? `<div><label class="block text-[10px] font-extrabold uppercase text-slate-500 mb-1">Intermediario</label><select data-in="repAgente" class="${INPUT}"><option value="TODOS">Todos</option>${getOwners().map(o => `<option value="${o.id}" ${F('repAgente', 'TODOS') === o.id ? 'selected' : ''}>${mayusHtml(o.nombre)}</option>`).join('')}</select></div>` : ''}
    </div>

    <div id="reporte-printable" class="border border-slate-200 rounded-xl overflow-x-auto">
      <div class="px-4 py-2.5 bg-slate-900 text-white flex items-center justify-between text-xs">
        <span class="font-extrabold">${escapeHtml(titulo)}</span>
        <span class="font-mono text-[11px] text-cyan-300">${rows.length} registro(s)</span>
      </div>
      ${rows.length ? `<table class="w-full text-left text-xs">
        <thead class="bg-slate-100 text-slate-700 font-extrabold text-[11px] uppercase border-b border-slate-200">
          <tr>${cols.map(c => `<th class="px-3 py-2 whitespace-nowrap ${/Prima|Com|Neto|Monto|Polizas_Vigentes|Polizas_Vinculadas/.test(c) ? 'text-right' : ''}">${escapeHtml(c.replace(/_/g, ' '))}</th>`).join('')}</tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          ${rows.slice(0, 250).map(r => `<tr class="hover:bg-slate-50">${cols.map(c => {
            const val = r[c], isNum = typeof val === 'number';
            const formatted = isNum && /Prima|Com|Neto|Monto/.test(c) ? fmtMonto(val, r.Moneda || 'CRC') : (isNum && /Pct/.test(c) ? `${val}%` : escapeHtml(String(val ?? '')));
            return `<td class="px-3 py-2 whitespace-nowrap ${isNum ? 'text-right tabular-nums font-semibold' : ''}">${formatted}</td>`;
          }).join('')}</tr>`).join('')}
        </tbody>
      </table>` : '<div class="p-8 text-center text-xs text-slate-400">No hay registros que coincidan con los filtros seleccionados.</div>'}
    </div>
  </div>`;
}
ACC['rep-excel'] = () => {
  const { titulo, rows } = calcularDatosReporte();
  if (!rows.length) { toast('No hay datos para exportar en este reporte.', 'warning'); return; }
  const ws = XLSX.utils.json_to_sheet(rows), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Reporte');
  const fname = `SmartSeguroCR_${titulo.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40)}_${getTodayISO()}.xlsx`;
  XLSX.writeFile(wb, fname); toast(`Excel exportado: ${fname}`);
  logActividad('EXPORTACION', `Exportó el reporte ${fname} (${rows.length} filas)`);
};
ACC['rep-print'] = () => {
  const box = document.getElementById('reporte-printable'); if (!box) return;
  const w = window.open('', '_blank', 'width=1100,height=800');
  if (!w) { toast('Habilita ventanas emergentes para imprimir.', 'warning'); return; }
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Reporte SmartSeguro CR</title><style>body{font-family:Arial,sans-serif;font-size:11px;color:#0f172a;padding:20px}table{width:100%;border-collapse:collapse;margin-top:10px}th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left}th{background:#f1f5f9;font-weight:bold}</style></head><body><h2>SmartSeguro CR — ${ESLOGAN_OFICIAL}</h2><p>Generado: ${fmtFecha(getTodayISO())} • Sociedad: ${escapeHtml((S.sociedad || {}).nombre || '')}</p>${box.innerHTML}</body></html>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 250);
};

