// =====================================================================
// SmartSeguro CR v5 — Capturas SEC del INS (Bloque 4, a26)
// Convierte lo que lee el lector de emisión (emision_pdf.js) en el
// «resultado» que guarda sec_solicitudes.resultado y que aplica la base
// (privado.sec_aplicar). Función pura: sin pantalla, sin red. La usa la
// Edge Function `sec-cola` (copiada junto con emision_pdf.js) y las pruebas.
//
// Salida: { numero, intermediario_codigo, fecha_documento,
//           pago_reportado{desde,hasta}|null, ficha, emision }
//   · `emision` = payload de registrar_emision_pdf (sin sociedad_id,
//     owner_id ni aseguradora_id: los pone la base o la Edge Function).
//   · `ficha` = ficha normalizada (§5 de la especificación): claves de
//     primer nivel, listas ordenadas, sin contactos (R-13/R-15).
// Nunca inventa un dato que el PDF no trae: lo que falta queda en null.
// =====================================================================

const SEC_MESES = { Mensual: 1, Trimestral: 3, Semestral: 6, Anual: 12, 'Deducción': 1 };
function secSumarMeses(iso, m) {
  const [y, mo, d] = iso.split('-').map(Number); const t = (mo - 1) + m, ny = y + Math.floor(t / 12), nm = ((t % 12) + 12) % 12;
  const ult = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, ult)).padStart(2, '0')}`;
}
function secNumRecibos(vd, vh, forma) {
  const m = SEC_MESES[forma]; if (!m || !vd || !vh || vh <= vd) return 0;
  let n = 0, d = vd; while (d < vh && n < 60) { n++; d = secSumarMeses(d, m); } return n;
}

function secCmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

// Fecha del documento: la del nombre del PDF (…_AAAAMMDD_HHMMSS.pdf); si no, la de emisión.
function secFechaDocumento(nombrePdf, r) {
  const m = String(nombrePdf || '').match(/(?:^|[_-])(20\d{2})(\d{2})(\d{2})[_-]\d{6}(?:\.pdf)?$/i);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return r.fecha_emision || null;
}

function secFichaDesdeEmision(r) {
  const montoDe = pares => {
    const p = (pares || []).find(([k]) => /^(valor asegurado|monto asegurado|suma asegurada|valor del veh[ií]culo)/i.test(k));
    return p ? emiMonto(p[1]) : null;
  };
  const coberturas = (r.coberturas || []).map(c => {
    const det = (c.valores || []).filter(v => !/[¢$]/.test(v) && String(v).trim()).join(' · ');
    return { codigo: c.codigo || '', nombre: c.nombre || '', monto: c.suma == null ? null : c.suma, deducible: det || null, prima: c.prima == null ? null : c.prima };
  }).sort((a, b) => secCmp(a.codigo + '|' + a.nombre, b.codigo + '|' + b.nombre));

  const bienes = [];
  const rubros = (r.bien || []).filter(([k]) => /^Rubro:/i.test(k));
  const resto = (r.bien || []).filter(([k]) => !/^Rubro:/i.test(k));
  if (resto.length || r.referencia) bienes.push({ tipo: r.tipo, referencia: r.referencia || '', descripcion: resto.map(([k, v]) => `${k}: ${v}`).join('; '), monto: null });
  rubros.forEach(([k, v]) => bienes.push({ tipo: 'RUBRO', referencia: '', descripcion: k.replace(/^Rubro:\s*/i, ''), monto: emiMonto(v) }));
  bienes.sort((a, b) => secCmp(a.tipo + '|' + a.referencia + '|' + a.descripcion, b.tipo + '|' + b.referencia + '|' + b.descripcion));

  const ficha = {
    forma_pago: r.forma_pago || null,
    moneda: r.moneda || null,
    prima_total: r.prima_anual == null ? null : r.prima_anual,
    cuota: r.cuotas && r.cuotas.length ? r.cuotas[0].monto : null,
    vigencia_desde: r.vigencia_desde || null,
    vigencia_hasta: r.vigencia_hasta || null,
    // Fecha efectiva del módulo = su emisión (marca la línea de tiempo); si falta, el inicio de la vigencia.
    fecha_efectiva: r.fecha_emision || r.vigencia_desde || null,
    producto: r.producto || null,
    monto_asegurado: r.tipo === 'RT' && r.rt ? (r.rt.montoAsegurado == null ? null : r.rt.montoAsegurado) : (montoDe(r.bien) ?? (r.viajero ? r.viajero.monto_asegurado : null) ?? null),
    coberturas, bienes
  };
  if (r.datos_auto) ficha.datos_auto = r.datos_auto;
  if (r.tipo === 'RT' && r.rt) { ficha.tarifa = r.rt.tarifa == null ? null : r.rt.tarifa; ficha.actividad = r.rt.actividad || null; }
  return ficha;
}

// `r` = salida de parsearEmisionINS; `opts.nombrePdf` y `opts.archivoHash` los pone quien lee el PDF.
function secResultadoDesdeEmision(r, opts = {}) {
  const ficha = secFichaDesdeEmision(r);
  const datosRt = r.tipo === 'RT' && r.rt ? { modalidad: r.rt.modalidad, codigo_actividad: r.rt.codigo_actividad, actividad: r.rt.actividad, montoAsegurado: r.rt.montoAsegurado, tarifa: r.rt.tarifa, prima_anual_estimada: r.rt.prima_provisional, ultimo_recibo_pagado: r.rt.ultimo_recibo_pagado } : null;
  // Prima por recibo (igual que la pantalla de emisión): la cuota del desglose; sin desglose, la prima total entre los recibos del contrato.
  const primaRecibo = r.cuotas && r.cuotas.length ? r.cuotas[0].monto
    : (r.prima_anual != null && secNumRecibos(r.vigencia_desde, r.vigencia_hasta, r.forma_pago) ? Math.round(r.prima_anual / secNumRecibos(r.vigencia_desde, r.vigencia_hasta, r.forma_pago) * 100) / 100 : null);
  const { archivo_nombre, archivo_hash, ...datos } = r;
  const ult = r.rt && r.rt.ultimo_recibo_pagado;
  return {
    numero: r.numero_poliza || '',
    intermediario_codigo: r.intermediario_codigo || '',
    fecha_documento: secFechaDocumento(opts.nombrePdf || r.archivo_nombre, r),
    pago_reportado: ult && ult.desde && ult.hasta ? { desde: ult.desde, hasta: ult.hasta } : null,
    avisos_lector: (r.avisos || []).map(a => ({ grave: !!a.grave, texto: a.texto })),
    ficha,
    emision: {
      linea_id: null, reemplazar_usuario: false,
      cliente: { cedula: r.asegurado.cedula, nombre: r.asegurado.nombre, correo: r.asegurado.correo || null, telefono: r.asegurado.telefonos[0] || null, telefono2: r.asegurado.telefonos[1] || null, direccion: r.asegurado.direccion || null },
      poliza: { numero_poliza: r.numero_poliza, forma_pago: r.forma_pago, moneda: r.moneda, prima_total: primaRecibo, fecha_emision: r.fecha_emision, vigencia_desde: r.vigencia_desde, vigencia_hasta: r.vigencia_hasta, referencia: r.referencia || null, datos_rt: datosRt, ...(r.datos_auto ? { datos_auto: r.datos_auto } : {}) },
      cuotas: (r.cuotas || []).map(c => ({ fecha: c.fecha, monto: c.monto })),
      desglose: r.desglose || [],
      emision: { tipo: r.tipo, consecutivo: r.consecutivo || null, archivo_nombre: opts.nombrePdf || archivo_nombre || null, archivo_hash: opts.archivoHash || archivo_hash || null, datos }
    }
  };
}

// Lee un PDF (ArrayBuffer) de principio a fin: texto → lector → resultado.
// Lanza Error si el PDF no sirve; el llamador decide el estado de la solicitud.
async function secLeerPdf(arrayBuffer, nombrePdf) {
  const paginas = await emiItemsPdf(arrayBuffer), lineas = emiLineas(paginas);
  if (lineas.length < 10) throw new Error('El PDF no trae texto legible.');
  const r = parsearEmisionINS(lineas, paginas);
  const hash = await emiHuella(arrayBuffer);
  return secResultadoDesdeEmision(r, { nombrePdf, archivoHash: hash });
}

// Del asunto del correo del INS: «INS - Documentación contractual de Póliza <16 caracteres | 7-8 dígitos RT>».
function secNumeroDeAsunto(asunto) {
  const m = String(asunto || '').match(/P[óo]liza\s+([0-9]{4}[A-Z]{3}[0-9]{9}|[0-9]{7,8})\b/i);
  return m ? m[1].toUpperCase() : '';
}
// El único PDF útil del zip: «<póliza>_..._Condiciones_Particulares_...pdf» (se descartan Tarjeta y condiciones operativas).
function secEsPdfCondiciones(nombre) {
  const n = String(nombre || '');
  return /\.pdf$/i.test(n) && /Condiciones_Particulares/i.test(n) && !/Tarjeta|Pacto_Amistoso|Accidente_Menor/i.test(n);
}
