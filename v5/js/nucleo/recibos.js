// =========================================================================
// v5.0.0-a2 — RECIBOS (lectura): el recibo es la entidad central.
// Ciclo de cobro: PROGRAMADO → AL_COBRO → PAGADO (+ VENCIDO / ANULADO).
// Ciclo de comisión (solo con recibo PAGADO): NO_APLICA / ESPERADA / PAGADA / PENDIENTE / DIFERENCIA.
// =========================================================================
const COBRO_ETQ = { PROGRAMADO: 'Programado', AL_COBRO: 'Al cobro', PAGADO: 'Pagado', VENCIDO: 'Vencido', ANULADO: 'Anulado' };
const COBRO_BADGE = { PROGRAMADO: 'bg-slate-100 text-slate-700', AL_COBRO: 'bg-amber-100 text-amber-900', PAGADO: 'bg-emerald-100 text-emerald-900', VENCIDO: 'bg-rose-100 text-rose-800', ANULADO: 'bg-slate-200 text-slate-500' };
const COMISION_ETQ = { NO_APLICA: 'Sin comisión aún', ESPERADA: 'Comisión esperada', PAGADA: 'Comisión pagada', PENDIENTE: 'Comisión pendiente', DIFERENCIA: 'Comisión con diferencia' };
const CONFIANZA_ETQ = { PROVISIONAL: 'Provisional', CONSOLIDADA: 'Consolidada' };

function recibosDe(polizaId) { return (S.idx.recPol && S.idx.recPol.get(polizaId)) || []; }
// Recibo "actual": el primero sin pagar (vencido o al cobro); si no hay, el último pagado; si no, el primero programado.
function reciboActual(p) {
  const r = recibosDe(p.id); if (!r.length) return null;
  return r.find(x => x.estado_cobro === 'VENCIDO') || r.find(x => x.estado_cobro === 'AL_COBRO')
    || [...r].reverse().find(x => x.estado_cobro === 'PAGADO') || r[0];
}
function indexarRecibos() {
  const m = new Map();
  (S.recibos || []).forEach(r => { if (!m.has(r.poliza_id)) m.set(r.poliza_id, []); m.get(r.poliza_id).push(r); });
  m.forEach(a => a.sort((x, y) => String(x.vigencia_desde).localeCompare(String(y.vigencia_desde))));
  S.idx.recPol = m;
}
// Confianza de la póliza: PROVISIONAL | CONSOLIDADA (columna polizas.confianza; si falta, PROVISIONAL)
const confianzaPoliza = p => p.confianza || 'PROVISIONAL';
