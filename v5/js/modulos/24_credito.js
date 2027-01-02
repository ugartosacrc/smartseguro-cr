// =====================================================================
// SmartSeguro CR v5 — a29: crédito del asegurado en los cobros (base v3.39)
// La app NO calcula el crédito: lee monto_neto, credito_aplicado, monto_bruto
// y credito_situacion de v_recibos_verificacion. Sin recibo: prima_total.
// =====================================================================
const cobroListo = () => !!(ui.verif.cargado && !ui.verif.error && ui.verif.sociedad === S.sociedadId);
const CRED_SIT = { ESTIMADO: 'estimado, sujeto a confirmación del INS', CONFIRMADO_INS: 'confirmado por el INS', CUBIERTO: 'cubierto por crédito', REVISAR: 'crédito por revisar: el monto del INS no calza', APLICADO: 'crédito aplicado' };
const recPendiente = v => !['PAGADO', 'ANULADO'].includes(v.estado_cobro) && !v.historico;
const recCubierto = v => v.estado_efectivo === 'CUBIERTO_CREDITO';
const recNeto = v => v.monto_neto ?? v.monto_confirmado ?? v.monto_esperado;

// Cuota que hay que cobrar de una póliza. Si la del vencimiento ya está pagada o cubierta, pasa a la siguiente.
// a30: las cargas iniciales traen cuotas pagadas cuya póliza no avanzó de fecha (cubierto = no hay nada que cobrar).
function cobroDe(p) {
  const venc0 = p.fecha_vencimiento;
  const c = { venc: venc0, limite: p.fecha_limite_pago || (venc0 ? addBusinessDaysISO(venc0, 10) : null), monto: Number(p.prima_total || 0), bruto: Number(p.prima_total || 0),
    credito: 0, situacion: null, cubierto: false, pagado: false, ajustado: false, recibo: null, otro: null, base: null, atrasadas: 0 };
  if (!venc0 || !cobroListo()) return c;
  const L = (ui.verif.porPol.get(p.id) || []).filter(v => (v.clase || 'ORDINARIO') === 'ORDINARIO' && v.moneda === p.moneda);
  const at = L.find(v => v.vigencia_desde === venc0);
  c.base = at || null;
  let r = at && recPendiente(at) ? at : null;
  if (at && (recCubierto(at) || at.estado_cobro === 'PAGADO')) {
    const sig = L.find(v => recPendiente(v) && !recCubierto(v) && v.vigencia_desde > venc0);
    if (sig) { r = sig; c.ajustado = true; c.venc = sig.vigencia_desde; c.limite = sig.limite_efectivo || sig.fecha_limite_pago || addBusinessDaysISO(sig.vigencia_desde, 10); }
    else { c.cubierto = true; c.pagado = !recCubierto(at); }
  }
  if (r) {
    c.recibo = r;
    c.monto = Number(recNeto(r) ?? p.prima_total ?? 0);
    c.bruto = Number(r.monto_bruto ?? r.monto_confirmado ?? r.monto_esperado ?? c.monto);
    c.credito = Number(r.credito_aplicado || 0);
    c.situacion = r.credito_situacion || null;
  }
  // a31: cuotas anteriores a la que se cobra que siguen impagas. No se suman al monto; solo se advierten.
  c.atrasadas = L.filter(v => (recPendiente(v) || recHistImpago(v)) && !recCubierto(v) && v.vigencia_desde < c.venc).length;
  // Crédito aplicado por la base a OTRO recibo pendiente (normalmente uno más antiguo): se advierte, no se resta aquí.
  c.otro = L.find(v => v !== c.recibo && recPendiente(v) && !recCubierto(v) && Number(v.credito_aplicado || 0) > 0) || null;
  return c;
}
function desgloseCredito(c, moneda) {
  if (c.cubierto) return c.pagado ? 'Cuota ya pagada' : 'Cubierto por crédito';
  if (c.situacion === 'REVISAR') return CRED_SIT.REVISAR;
  if (!(c.credito > 0)) return '';
  return `recibo ${fmtMonto(c.bruto, moneda)} − crédito ${fmtMonto(c.credito, moneda)}${c.situacion === 'ESTIMADO' ? ' • ' + CRED_SIT.ESTIMADO : ''}`;
}
function htmlCobro(p, c = cobroDe(p)) {
  const d = desgloseCredito(c, p.moneda), neto = c.cubierto ? 0 : c.monto;
  return `<div class="font-extrabold text-slate-900">${fmtMonto(neto, p.moneda)}</div>${d ? `<div class="text-[10px] font-bold text-orange-800">${escapeHtml(d)}</div>` : ''}`
    + (c.otro ? `<div class="text-[10px] font-bold text-rose-700">Hay crédito en el recibo del ${fmtFecha(c.otro.vigencia_desde)}: revisar la ficha</div>` : '');
}
function exigirCobroListo() {
  if (!cobroListo()) { dispararVerif(); throw new Error(ui.verif.error ? 'No se pudo leer el crédito de los recibos: recargue antes de avisar.' : 'Todavía se está leyendo el crédito de los recibos. Intente en unos segundos.'); }
}
async function refrescarVerif() { if (S.sociedadId && !ui.verif.cargando) await cargarVerificacion(); else invalidarVerificacion(); }

// Una cuota cubierta no pasa a gracia, mora ni cancelación.
const cicloVidaBase = calcularCicloVida;
let cicloCrudo = false; // al aplicar un cobro se usa la regla original, sin crédito
calcularCicloVida = function (pol, hoy = getTodayISO()) {
  if (cicloCrudo || pol.cancelada_manual) return cicloVidaBase(pol, hoy);
  const c = cobroDe(pol);
  if (c.cubierto && cicloVidaBase(pol, hoy).code !== 'CONCLUIDA') return { estado: 'Vigente', estatus: c.pagado ? 'Pagada' : 'Cubierto por crédito', code: 'PAGADA', diasRestantes30: 30, diasParaVencer: 999, enVentana30Preventiva: false };
  return cicloVidaBase(c.ajustado ? { ...pol, fecha_vencimiento: c.venc, fecha_limite_pago: c.limite } : pol, hoy);
};

const aplicarCobroBase = aplicarCobroAPoliza;
aplicarCobroAPoliza = function (pol, fecha, opts) { cicloCrudo = true; try { return aplicarCobroBase(pol, fecha, opts); } finally { cicloCrudo = false; } };

// El crédito se lee apenas hay datos y se vuelve a leer tras mover un pago.
const cargarDatosBase = cargarDatos;
cargarDatos = async function () { await cargarDatosBase(); invalidarVerificacion(); dispararVerif(); };
const renderBase = render;
render = function () { if (S.perfil && S.sociedadId && !S.cargando) dispararVerif(); return renderBase(); };
const registrarPagoBase = registrarPago;
registrarPago = async function (pol, datos) { const r = await registrarPagoBase(pol, datos); if (!ui.tarea || ui.tarea === 'cobro') await refrescarVerif(); else invalidarVerificacion(); return r; };
const revertirPagoBase = revertirPago;
revertirPago = async function (pago) { await revertirPagoBase(pago); await refrescarVerif(); };
