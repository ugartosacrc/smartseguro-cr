// =====================================================================
// SmartSeguro CR v5 — Lector de PDF de emisión del INS (Etapa 5, a17)
// Lee las «Condiciones Particulares» (Autos, Hogar/IMR, RT) y la
// «Oferta-Constancia» de Viajero. Devuelve los datos tal como vienen;
// la pantalla decide qué se aplica. Nunca inventa un dato que falte.
// =====================================================================

const EMI_TEL_INS = new Set(['22876000', '22876100', '8008353467']); // teléfonos del INS que aparecen en los PDF

// --- Extracción del texto (pdf.js, misma versión que el resto de la app) ---
async function emiItemsPdf(arrayBuffer) {
  if (typeof pdfjsLib === 'undefined') throw new Error('La librería PDF.js no cargó. Verifica tu conexión a Internet.');
  const v = pdfjsLib.version || '3.11.174';
  if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${v}/pdf.worker.min.js`;
  let pdf;
  try { pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)) }).promise; }
  catch (_) { pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer.slice(0)), disableWorker: true }).promise; }
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const c = await (await pdf.getPage(p)).getTextContent();
    pages.push(c.items.map(it => ({ x: +it.transform[4], y: +it.transform[5], w: +it.width || 0, str: String(it.str || '') })).filter(it => it.str.trim()));
  }
  return pages;
}

// Agrupa los fragmentos en líneas; un hueco grande entre fragmentos se marca con dos espacios.
function emiLineas(pages) {
  const out = [];
  pages.forEach((items, pi) => {
    const filas = [];
    items.slice().sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => {
      let f = filas.find(r => Math.abs(r.y - it.y) <= 2.5);
      if (!f) { f = { y: it.y, items: [] }; filas.push(f); }
      f.items.push(it);
    });
    filas.sort((a, b) => b.y - a.y).forEach(f => {
      let txt = '', fin = null;
      f.items.sort((a, b) => a.x - b.x).forEach(it => {
        const s = String(it.str).replace(/[\u00AD\u2010-\u2015]/g, '-').replace(/\s+/g, ' ').trim(); if (!s) return;
        txt = fin === null ? s : txt + (it.x - fin > 6 ? '  ' : ' ') + s;
        fin = it.x + (it.w || s.length * 4);
      });
      if (txt) out.push(txt);
    });
  });
  return out;
}

// --- Utilidades de lectura ---
function emiFecha(s) { const m = String(s || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; }
// Montos del INS: «¢ 56,484.00», «¢678 079», «$ 108,63», «$ 110.80», «4,26%».
function emiMonto(s) {
  let t = String(s || '').replace(/[¢$₡%]|US\$|CRC|USD/g, '').replace(/\s+/g, '').trim();
  if (!t || !/\d/.test(t)) return null;
  const neg = /^-/.test(t); t = t.replace(/^-/, '');
  const c = t.lastIndexOf(','), d = t.lastIndexOf('.');
  if (c >= 0 && d >= 0) t = c > d ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (c >= 0) t = /,\d{1,2}$/.test(t) && (t.match(/,/g) || []).length === 1 ? t.replace(',', '.') : t.replace(/,/g, '');
  else if (d >= 0 && !/\.\d{1,2}$/.test(t)) t = t.replace(/\./g, '');
  const n = Number(t); return Number.isFinite(n) ? (neg ? -n : n) : null;
}
function emiCedula(s) {
  const c = String(s || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  return /^0\d{9}$/.test(c) ? c.slice(1) : c; // cédula física con cero inicial (10 dígitos) → 9 dígitos
}
function emiNorm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
function emiBuscar(lineas, re, desde = 0, hasta = lineas.length) {
  for (let i = desde; i < hasta; i++) { const m = lineas[i].match(re); if (m) return m; }
  return null;
}
function emiIndice(lineas, re, desde = 0) { for (let i = desde; i < lineas.length; i++) if (re.test(emiNorm(lineas[i]))) return i; return -1; }
// «Etiqueta: valor  Otra: valor» → [[Etiqueta, valor], …]
function emiPares(linea) {
  const out = [];
  String(linea).split(/\s{2,}/).forEach(seg => {
    const m = seg.match(/^([^:]{2,60}?)\s*:\s*(.*)$/);
    if (m) out.push([m[1].trim(), m[2].trim()]);
    else if (out.length && seg.trim()) out[out.length - 1][1] = (out[out.length - 1][1] + ' ' + seg.trim()).trim();
  });
  return out;
}
function emiSeccion(lineas, ini, fin) {
  const a = emiIndice(lineas, ini); if (a < 0) return [];
  let b = fin ? emiIndice(lineas, fin, a + 1) : -1; if (b < 0) b = Math.min(lineas.length, a + 25);
  return lineas.slice(a + 1, b);
}
function emiFormaPago(txt) {
  const t = emiNorm(txt);
  if (!t) return null;
  if (/DEDUCC/.test(t)) return 'Deducción';
  if (/MENSUAL/.test(t)) return 'Mensual';
  if (/TRIMESTRAL/.test(t)) return 'Trimestral';
  if (/SEMESTRAL/.test(t)) return 'Semestral';
  if (/ANUAL|CONTADO|UN PAGO/.test(t)) return 'Anual';
  return null; // bimestral, cuatrimestral u otra: la app no la maneja; se avisa.
}

// --- Lector principal ---
function parsearEmisionINS(lineas) {
  const L = lineas.map(String), N = L.map(emiNorm), todo = N.join('\n');
  const avisos = [];
  const r = { tipo: 'OTRO', producto: '', numero_poliza: '', consecutivo: '', fecha_emision: null, vigencia_desde: null, vigencia_hasta: null,
    forma_pago: null, forma_pago_texto: '', moneda: null, prima_anual: null, cuotas: [], intermediario_codigo: '', agente: null,
    asegurado: { nombre: '', cedula: '', telefonos: [], correo: '', direccion: '' }, tomador: null,
    referencia: '', bien: [], coberturas: [], rt: null, viajero: null, observaciones: [], avisos };

  // Producto (título)
  const tit = L.slice(0, 6).find(x => /SEGURO/i.test(x) && !/INSTITUTO NACIONAL/i.test(x));
  r.producto = tit ? tit.trim() : '';

  // Número de póliza
  const mNum = emiBuscar(L, /N[°º] (?:de )?P[óo]liza:\s*([0-9]{4}[A-Z]{3}[0-9]{9}|[0-9]{7})\b/i)
    || emiBuscar(L, /N[úu]mero de p[óo]liza(?: particular)?:\s*([0-9]{4}[A-Z]{3}[0-9]{9}|[0-9]{7})\b/i)
    || emiBuscar(L, /p[óo]liza n[úu]mero\s+([0-9]{7})\b/i);
  r.numero_poliza = mNum ? mNum[1].toUpperCase() : '';
  if (/^[0-9]{4}[A-Z]{3}[0-9]{9}$/.test(r.numero_poliza)) r.tipo = r.numero_poliza.slice(4, 7);
  else if (/^[0-9]{7}$/.test(r.numero_poliza) && /RIESGOS DEL TRABAJO/.test(todo)) r.tipo = 'RT';

  const mCon = emiBuscar(L, /CONSECUTIVO\s+([0-9][0-9\- ]+)/i); r.consecutivo = mCon ? mCon[1].replace(/\s/g, '') : '';

  // Fechas
  const mEm = emiBuscar(L, /fecha de emisi[óo]n:.*?(\d{2}\/\d{2}\/\d{4})/i) || emiBuscar(L, /Fecha emisi[óo]n:\s*(\d{2}\/\d{2}\/\d{4})/i) || emiBuscar(L, /N[°º] P[óo]liza:.*Fecha:\s*(\d{2}\/\d{2}\/\d{4})/i);
  r.fecha_emision = mEm ? emiFecha(mEm[1]) : null;
  const mVig = emiBuscar(L, /Vigencia(?: de p[óo]liza)?\s*:\s*Desde:\s*(\d{2}\/\d{2}\/\d{4})\s*Hasta\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
  if (mVig) { r.vigencia_desde = emiFecha(mVig[1]); r.vigencia_hasta = emiFecha(mVig[2]); }

  // Forma de pago y moneda
  const mFp = emiBuscar(L, /Forma de [Pp]ago:\s*(.+?)(?:\s{2}|$)/);
  r.forma_pago_texto = mFp ? mFp[1].trim() : '';
  r.forma_pago = emiFormaPago(r.forma_pago_texto);
  const mMon = emiBuscar(L, /Moneda:\s*(Colones|D[óo]lares)/i);
  if (mMon) r.moneda = /^col/i.test(mMon[1]) ? 'CRC' : 'USD';

  // Intermediario y agente
  const mInt = emiBuscar(L, /Intermediario\s*:\s*(\d{5,8})/i) || emiBuscar(L, /C[óo]digo de (?:agente|intermediario):\s*(\d{5,8})/i);
  r.intermediario_codigo = mInt ? mInt[1] : '';
  const mAg = emiBuscar(L, /Agente:\s*(\d{9,10})\s+([A-ZÁÉÍÓÚÑÜ ]{5,})/);
  if (mAg) r.agente = { cedula: emiCedula(mAg[1]), nombre: mAg[2].trim() };

  // Asegurado (sección del asegurado o del riesgo; contactos de la sección o, si faltan, del tomador)
  const reIdent = /(?:Nombre(?: o Raz[óo]n Social| del asegurado)?|Asegurado):\s*(.+?)\s{2,}(?:N[°º] (?:de )?Identificaci[óo]n|C[ée]dula):\s*([0-9A-Z\-]+)/i;
  const iAseg = (() => { for (const re of [/DATOS DEL ASEGURADO/, /IDENTIFICACION DEL ASEGURADO/, /DATOS DEL RIESGO ASEGURADO/, /DATOS DEL RIESGO/]) { const i = emiIndice(L, re); if (i >= 0) return i; } return -1; })();
  const mA = (iAseg >= 0 ? emiBuscar(L, reIdent, iAseg, Math.min(L.length, iAseg + 6)) : null) || emiBuscar(L, reIdent);
  if (mA) { r.asegurado.nombre = mA[1].trim(); r.asegurado.cedula = emiCedula(mA[2]); }
  const mT = emiBuscar(L, reIdent);
  if (mT) r.tomador = { nombre: mT[1].trim(), cedula: emiCedula(mT[2]) };
  const contacto = (desde, hasta) => {
    const tel = emiBuscar(L, /(?:Tel[ée]fonos?|N[°º] Tel[ée]fono):\s*([\d ]{8,})/i, desde, hasta);
    const cor = emiBuscar(L, /(?:Correo electr[óo]nico|Email):\s*([^\s@]+@[^\s]+)/i, desde, hasta);
    const dir = emiBuscar(L, /Direcci[óo]n(?: del domicilio(?: o lugar de trabajo)?)?\s*:\s*(.+?)(?:\s{2,}|$)/i, desde, hasta);
    return { tel, cor, dir };
  };
  const cA = iAseg >= 0 ? contacto(iAseg, Math.min(L.length, iAseg + 6)) : {};
  const cT = contacto(0, L.length);
  const telTxt = (cA.tel || cT.tel || [])[1] || '';
  r.asegurado.telefonos = [...new Set(telTxt.split(/\s+/).filter(t => /^\d{8}$/.test(t) && !EMI_TEL_INS.has(t)))];
  r.asegurado.correo = ((cA.cor || cT.cor || [])[1] || '').replace(/[,;]$/, '').toLowerCase();
  const dirTxt = ((cA.dir || cT.dir || [])[1] || '').trim();
  r.asegurado.direccion = /^(todo el pa[ií]s|medio para ser notificado:?)$/i.test(dirTxt) ? '' : dirTxt;

  // Desglose de primas (cuotas con fecha y monto del INS)
  const iDes = emiIndice(L, /DESGLOSE DE PRIMAS/);
  if (iDes >= 0) {
    for (let i = iDes + 1; i < L.length && i < iDes + 40; i++) {
      if (/^Totales/i.test(L[i])) { const m = L[i].match(/[¢$]\s?([\d .,]+?)(?:\s{2,}|$)/); if (m && r.prima_anual == null) r.prima_anual = emiMonto(m[1]); break; }
      const m = L[i].match(/^(\d{2}\/\d{2}\/\d{4})\s+([¢$])\s?([\d.,]+)\s+[¢$]\s?([\d.,]+)/);
      if (m) { r.cuotas.push({ fecha: emiFecha(m[1]), monto: emiMonto(m[3]), recaudado: emiMonto(m[4]) }); if (!r.moneda) r.moneda = m[2] === '$' ? 'USD' : 'CRC'; }
    }
  }
  const mTot = emiBuscar(L, /Total prima por cobertura\s+[¢$]\s?([\d .,]+)/i);
  if (mTot) r.prima_anual = emiMonto(mTot[1]);

  // Bien asegurado / riesgo: pares «Etiqueta: valor» de la sección
  const pares = secc => secc.flatMap(emiPares).filter(([k, v]) => v && !/^Medio para ser notificado/i.test(k));
  if (r.tipo === 'AUT' || /DESCRIPCION DEL BIEN ASEGURADO/.test(todo)) {
    r.bien = pares(emiSeccion(L, /DESCRIPCION DEL BIEN ASEGURADO/, /DETALLE DE COBERTURAS/));
    const placa = r.bien.find(([k]) => /^Placa$/i.test(k)); if (placa) r.referencia = placa[1].split(/\s/)[0].toUpperCase();
  }
  if (/IDENTIFICACION DEL OBJETO/.test(todo)) {
    r.bien = pares(emiSeccion(L, /IDENTIFICACION DEL OBJETO/, /^RUBROS ASEGURADOS|COBERTURAS Y SUMAS/));
    emiSeccion(L, /^RUBROS ASEGURADOS/, /COBERTURAS Y SUMAS/).forEach(x => { const m = x.match(/^(.+?)\s{2,}([¢$]\s?[\d .,]+)$/); if (m && !/^Rubro\s/i.test(x)) r.bien.push(['Rubro: ' + m[1].trim(), m[2].trim()]); });
    const folio = r.bien.find(([k]) => /Folio Real/i.test(k)); if (folio) r.referencia = folio[1].toUpperCase();
  }

  // Coberturas
  const iCob = emiIndice(L, /DETALLE DE COBERTURAS|COBERTURAS Y SUMAS ASEGURADAS|OPCION DE ASEGURAMIENTO/);
  if (iCob >= 0) {
    const fin = (() => { const i = emiIndice(L, /TOTAL PRIMA POR COBERTURA|DEDUCIBLES POR COBERTURA|^SUBLIMITES|^OBSERVACIONES|^PARA LA COBERTURA/, iCob + 1); return i < 0 ? Math.min(L.length, iCob + 40) : i; })();
    let cur = null;
    const esMonto = s => /^-?\s?[¢$]\s?-?[\d .,]*\d$|^-?[\d .,]*\d%?$/.test(s.trim());
    for (let i = iCob + 1; i < fin; i++) {
      const x = L[i];
      if (/^P[áa]gina \d/i.test(x) || /^(Cobertura|L[íi]mite por|persona|Rango)\b/i.test(x)) continue;
      const segs = x.split(/\s{2,}/).map(s => s.trim()).filter(Boolean);
      const mCod = segs[0].match(/^([0-9]{2,3}[A-Z]?|[A-Z]{1,3})\s?[-.:]\s?(.*)$/);
      const nombreSeg = [], vals = [];
      segs.forEach((s, k) => { if (k === 0 && mCod) { if (mCod[2]) nombreSeg.push(mCod[2]); } else if (!vals.length && !esMonto(s) && !/^OPCI[ÓO]N|^De \d|^Monto Fijo|^Porc\.|^Sin Deducible|^Exento|^- \$$/i.test(s)) nombreSeg.push(s); else vals.push(s); });
      if (mCod && (mCod[2] || segs.length > 1)) { cur = { codigo: mCod[1], nombre: nombreSeg.join(' '), valores: vals }; r.coberturas.push(cur); }
      else if (cur && vals.length && !cur.valores.length) { cur.valores = vals; if (nombreSeg.length) cur.nombre += ' ' + nombreSeg.join(' '); }
      else if (cur && !vals.length && x.length < 40) cur.nombre += ' ' + x.trim();
      else if (cur && vals.length) cur.valores.push(...nombreSeg, ...vals);
    }
    r.coberturas.forEach(c => {
      c.nombre = c.nombre.replace(/\s+/g, ' ').trim();
      const montos = c.valores.filter(v => /[¢$]/.test(v));
      c.prima = montos.length && r.tipo !== 'IMR' ? emiMonto(montos[montos.length - 1]) : null;
      c.suma = r.tipo === 'IMR' ? emiMonto(montos[0]) : (r.tipo === 'VIA' ? emiMonto(montos[0]) : (montos.length >= 2 ? emiMonto(montos[1]) : null));
    });
  }

  // Riesgos del Trabajo
  if (r.tipo === 'RT') {
    const val = re => { const m = emiBuscar(L, re); return m ? m[1].trim() : ''; };
    const tipoPol = val(/Tipo de p[óo]liza:\s*(.+?)(?:\s{2,}|$)/i);
    const mod = (typeof RT_MODALIDADES !== 'undefined' ? RT_MODALIDADES : []).find(m => emiNorm(m[0]).replace(/[^A-Z]/g, '') === emiNorm(tipoPol).replace(/[^A-Z]/g, ''));
    const mUlt = emiBuscar(L, /[ÚU]ltimo Recibo Pagado:\s*Desde:\s*(\d{2}\/\d{2}\/\d{4})\s*Hasta\s*:\s*(\d{2}\/\d{2}\/\d{4})/i);
    r.rt = {
      modalidad: mod ? mod[0] : (tipoPol || null), actividad: val(/Actividad Econ[óo]mica:\s*(.+?)(?:\s{2,}|$)/i) || null,
      codigo_actividad: val(/C[óo]digo Actividad Econ[óo]mica:\s*(\S+)/i) || null,
      montoAsegurado: emiMonto(val(/^TOTAL MONTO ASEGURADO\s+(.+)$/i)), tarifa: emiMonto(val(/^TARIFA\s+(.+)$/i)),
      prima_provisional: emiMonto(val(/^PRIMA PROVISIONAL:?\s+(.+)$/i)),
      ultimo_recibo_pagado: mUlt ? { desde: emiFecha(mUlt[1]), hasta: emiFecha(mUlt[2]) } : null
    };
    r.prima_anual = r.rt.prima_provisional;
    r.bien = pares(emiSeccion(L, /DATOS DEL RIESGO ASEGURADO/, /^RESUMEN DE MONTO/)).filter(([k]) => !/Nombre del asegurado|C[ée]dula/i.test(k));
    if (r.rt.actividad) r.referencia = '';
    const secc = emiSeccion(L, /^COBERTURAS$/, /^OBSERVACIONES/);
    r.coberturas = secc.filter(x => !/^M[ée]dicas\s{2,}En dinero$/i.test(x)).flatMap(x => x.split(/\s{2,}/)).map(s => s.replace(/^-\s*/, '').trim()).filter(Boolean).map(n => ({ codigo: '', nombre: n, valores: [], prima: null, suma: null }));
  }

  // Viajero
  if (r.tipo === 'VIA') {
    const val = re => { const m = emiBuscar(L, re); return m ? m[1].trim() : ''; };
    r.viajero = { plan: val(/Plan:\s*(.+?)(?:\s{2,}|$)/i) || null, destino: val(/Destino \(s\) del Viaje:\s*(.+?)(?:\s{2,}|$)/i) || null, monto_asegurado: emiMonto(val(/Monto Asegurado:\s*(\$?\s?[\d .,]+)/i)) };
    r.prima_anual = emiMonto(val(/Prima:\s*(\$?\s?[\d .,]+)$/i));
    if (!r.moneda && /\$/.test(val(/Prima:\s*(.+)$/i))) r.moneda = 'USD';
    r.bien = pares(emiSeccion(L, /^DATOS DEL RIESGO$/, /^OPCION DE ASEGURAMIENTO/)).filter(([k]) => !/^Nombre$|Identificaci/i.test(k));
    if (!r.forma_pago) { r.forma_pago = 'Anual'; r.forma_pago_texto = 'UN SOLO PAGO'; }
  }
  if (!r.moneda && r.coberturas.some(c => c.valores.some(v => /\$/.test(v)))) r.moneda = 'USD';

  // Observaciones (líneas con fecha dd/mm/aaaa al inicio en «Observaciones» o «Temas adicionales»)
  L.forEach(x => { if (/^\d{2}\/\d{2}\/\d{4}\s*\d{0,2}\s*:/.test(x)) r.observaciones.push(x.replace(/\s+-\s*-?\s*$/, '').trim()); });

  // Avisos
  if (!r.numero_poliza) avisos.push({ grave: true, texto: 'No se encontró el número de póliza.' });
  if (!r.asegurado.cedula) avisos.push({ grave: true, texto: 'No se encontró la identificación del asegurado.' });
  if (!r.vigencia_desde || !r.vigencia_hasta) avisos.push({ grave: true, texto: 'No se encontró la vigencia del contrato.' });
  if (!r.moneda) avisos.push({ grave: true, texto: 'No se pudo determinar la moneda.' });
  if (!r.forma_pago) avisos.push({ grave: true, texto: `Forma de pago no reconocida: «${r.forma_pago_texto || 'no viene en el PDF'}».` });
  else if (/CONTADO|UN PAGO/i.test(r.forma_pago_texto)) avisos.push({ grave: false, texto: `Forma de pago «${r.forma_pago_texto}»: se registra como Anual (un solo recibo por la vigencia).` });
  if (r.prima_anual == null && !r.cuotas.length) avisos.push({ grave: true, texto: 'No se encontró la prima.' });
  if (r.cuotas.length && r.prima_anual != null) {
    const suma = Math.round(r.cuotas.reduce((s, c) => s + (c.monto || 0), 0) * 100) / 100;
    if (Math.abs(suma - r.prima_anual) > 1) avisos.push({ grave: false, texto: `La suma del desglose (${suma}) no coincide con la prima total (${r.prima_anual}).` });
  }
  if (r.cuotas.some(c => c.recaudado > 0)) avisos.push({ grave: false, texto: 'El desglose trae cuotas con prima recaudada: el pago se confirma con el cajero, no con este PDF.' });
  if (r.tipo === 'OTRO') avisos.push({ grave: false, texto: 'Tipo de documento no reconocido: revise los datos con cuidado.' });
  return r;
}

async function emiHuella(arrayBuffer) {
  const h = await crypto.subtle.digest('SHA-256', arrayBuffer);
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function leerEmisionPdf(file) {
  if (!/\.pdf$/i.test(file.name || '')) throw new Error('El archivo debe ser un PDF.');
  const buf = await file.arrayBuffer();
  const lineas = emiLineas(await emiItemsPdf(buf));
  if (lineas.length < 10) throw new Error('El PDF no trae texto legible (¿es una imagen escaneada?). Use el PDF que envía el INS.');
  const r = parsearEmisionINS(lineas);
  r.archivo_nombre = file.name; r.archivo_hash = await emiHuella(buf);
  return r;
}
