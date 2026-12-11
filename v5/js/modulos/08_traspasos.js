// =========================================================================
// VISTA FASE 4: TRASPASOS DE CARTERA ENTRE SOCIEDADES (historial_afiliacion)
// =========================================================================
VISTAS.traspasos = () => {
  const socsActivas = S.cat.sociedades.filter(s => s.activa);
  const perfsActivos = S.cat.perfiles.filter(p => (p.activo || p.sin_acceso) && (p.rol === 'AGENTE' || p.es_agente));
  const socNom = id => (S.cat.sociedades.find(s => s.id === id) || {}).nombre || '—';
  const trEst = F('trEst', 'TODOS');
  let lista = (S.traspasos || []).filter(t => trEst === 'TODOS' || t.estado_traspaso === trEst).slice().sort((a, b) => String(b.created_at || b.desde || '').localeCompare(String(a.created_at || a.desde || '')));
  lista = aplicarOrden('tras', lista, {
    fecha: t => t.desde || '', inter: t => ownerNombre(t.perfil_anterior_id) + ownerNombre(t.intermediario_id), soc: t => socNom(t.sociedad_origen_id) + socNom(t.sociedad_id),
    pol: t => Number(t.polizas_copiadas || 0), estado: t => t.estado_traspaso || ''
  });

  return `<div class="space-y-4">
    ${cabecera('Traspasos de Cartera entre Sociedades (Fase 4 — SUGESE)', 'Copia cartera vigente en estado En Traspaso con suspensión temporal de comisión hasta oficio de confirmación.',
      `<select data-in="trEst" class="${SEL}"><option value="TODOS">Todos los estados</option><option value="EN_TRASPASO" ${trEst === 'EN_TRASPASO' ? 'selected' : ''}>En traspaso</option><option value="CONFIRMADO" ${trEst === 'CONFIRMADO' ? 'selected' : ''}>Confirmados</option><option value="RECHAZADO" ${trEst === 'RECHAZADO' ? 'selected' : ''}>Rechazados</option></select><button data-act="traspaso-nuevo" class="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-extrabold">+ Iniciar Traspaso de Cartera</button>`)}

    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto tabla-scroll">
      <table class="w-full text-left text-xs">
        ${thSort('tras', [{ k: 'fecha', l: 'Fecha Solicitud' }, { k: 'inter', l: 'Intermediario Origen → Destino' }, { k: 'soc', l: 'Sociedad Origen → Destino' }, { k: 'pol', l: 'Pólizas' }, { k: 'estado', l: 'Estado / Oficio' }, '>Acciones'])}
        <tbody class="divide-y divide-slate-100">
          ${lista.length ? lista.map(t => `<tr class="hover:bg-slate-50">
            <td class="px-4 py-2.5 font-mono">${fmtFecha(t.desde)}</td>
            <td class="px-4 py-2.5"><div class="font-bold">${escapeHtml(ownerNombre(t.perfil_anterior_id))} → ${escapeHtml(ownerNombre(t.intermediario_id))}</div><div class="text-[11px] text-slate-500">${escapeHtml(t.motivo || '')}</div></td>
            <td class="px-4 py-2.5">${escapeHtml(socNom(t.sociedad_origen_id))} → <strong>${escapeHtml(socNom(t.sociedad_id))}</strong></td>
            <td class="px-4 py-2.5 font-extrabold">${Number(t.polizas_copiadas || 0)} póliza(s)</td>
            <td class="px-4 py-2.5">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${t.estado_traspaso === 'CONFIRMADO' ? 'bg-emerald-100 text-emerald-900' : (t.estado_traspaso === 'RECHAZADO' ? 'bg-rose-100 text-rose-900' : 'bg-purple-100 text-purple-900')}">${escapeHtml(t.estado_traspaso)}</span>
              ${t.numero_oficio ? `<div class="font-mono text-[10px] text-slate-600 mt-0.5">Oficio: ${escapeHtml(t.numero_oficio)} (${fmtFecha(t.fecha_oficio)})</div>` : ''}
            </td>
            <td class="px-4 py-2.5 text-right whitespace-nowrap">
              ${t.estado_traspaso === 'EN_TRASPASO' ? `<button data-act="traspaso-resolver" data-id="${t.id}" class="px-3 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold">📜 Registrar Oficio / Resolver</button>` : '<span class="text-slate-400">Resuelto</span>'}
            </td>
          </tr>`).join('') : '<tr><td colspan="6" class="px-4 py-8 text-center text-slate-400">No hay traspasos de cartera registrados.</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>`;
};

ACC['traspaso-nuevo'] = () => {
  const perfs = S.cat.perfiles.filter(p => (p.activo || p.sin_acceso) && (p.rol === 'AGENTE' || p.es_agente));
  const socNom = id => (S.cat.sociedades.find(s => s.id === id) || {}).nombre || 'Sin sociedad';
  const opts = perfs.map(p => [p.id, `${mayus(p.nombre)} — [${mayus(socNom(p.sociedad_id))}]`]);
  abrirModal('Iniciar Traspaso de Cartera entre Sociedades', `<form data-form="traspaso-nuevo" class="space-y-3">
    <p class="text-xs text-slate-600">Se copiarán los asegurados y pólizas vigentes hacia el perfil destino en estado <strong>En Traspaso</strong>, suspendiendo temporalmente la comisión hasta el oficio de confirmación.</p>
    ${selectCampo('origen_id', 'Perfil Intermediario Origen (Sociedad anterior)', opts, opts[0]?.[0] || '')}
    ${selectCampo('destino_id', 'Perfil Intermediario Destino (Nueva sociedad)', opts, opts[1]?.[0] || opts[0]?.[0] || '')}
    ${campo('fecha_efectiva', 'Fecha efectiva de solicitud', { tipo: 'date', req: true, val: getTodayISO() })}
    ${campo('motivo', 'Motivo / Referencia del traslado', { req: true, val: 'Traslado de acreditación SUGESE' })}
    ${modalBtns('Iniciar Traspaso (Estado En Traspaso)')}
  </form>`, 'max-w-lg');
};
FORMS['traspaso-nuevo'] = fd => conTarea('trasp-new', async () => {
  await iniciarTraspasoCartera(fd.get('origen_id'), fd.get('destino_id'), fd.get('fecha_efectiva'), fd.get('motivo'));
  cerrarModal();
  toast('Traspaso iniciado en estado En Traspaso (comisiones suspendidas hasta oficio).');
});

ACC['traspaso-resolver'] = el => {
  const id = el.dataset.id;
  abrirModal('Resolver Traspaso de Cartera con Oficio de Aseguradora', `<form data-form="traspaso-resolver" class="space-y-3">
    <input type="hidden" name="id" value="${id}">
    ${selectCampo('accion', 'Resolución', [['CONFIRMADO', '✅ Confirmar con Oficio de Aseguradora (Liberar comisiones)'], ['RECHAZADO', '❌ Rechazar Traspaso (Inactivar pólizas copiadas)']], 'CONFIRMADO')}
    <div class="grid grid-cols-2 gap-3">
      ${campo('numero_oficio', 'N° Oficio de Confirmación', { val: '' })}
      ${campo('fecha_oficio', 'Fecha del Oficio', { tipo: 'date', val: getTodayISO() })}
    </div>
    ${campo('observacion', 'Observación / Bitácora', { val: '' })}
    ${modalBtns('Aplicar Resolución')}
  </form>`, 'max-w-lg');
};
FORMS['traspaso-resolver'] = fd => conTarea('trasp-res', async () => {
  await resolverTraspasoCartera(fd.get('id'), fd.get('accion'), fd.get('numero_oficio'), fd.get('fecha_oficio'), fd.get('observacion'));
  cerrarModal();
  toast('Resolución de traspaso aplicada.');
});

