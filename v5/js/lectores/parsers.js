function extractInsPolizaTokensFromText(rawPolText, excludeRecibo = '') {
  const cleaned = String(rawPolText || '').replace(/[-]+/g, '').toUpperCase();
  const rawPieces = cleaned.split(/[,;\s\n\r]+/).map(s => s.trim()).filter(Boolean);
  const tokens = [], seen = new Set();
  rawPieces.forEach(piece => {
    if (!piece || piece === excludeRecibo) return;
    const m = piece.match(/^(\d{4}[A-Z]{3}\d{7,9}|\d{6,9})$/);
    if (m && !seen.has(m[1])) { seen.add(m[1]); tokens.push(m[1]); }
  });
  if (!tokens.length) {
    (cleaned.match(/(\d{4}[A-Z]{3}\d{7,9}|\d{6,9})/g) || []).forEach(tk => {
      if (tk !== excludeRecibo && !seen.has(tk)) { seen.add(tk); tokens.push(tk); }
    });
  }
  return tokens;
}

async function extractPdfTextLines(arrayBuffer) {
  if (typeof pdfjsLib === 'undefined') throw new Error('La librería PDF.js no cargó. Verifica tu conexión a Internet.');
  const pdfjsVersion = pdfjsLib.version || '3.11.174';
  const standardFontDataUrl = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsVersion}/standard_fonts/`;
  pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsVersion}/pdf.worker.min.js`;
  let pdf = null;
  try { pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0), standardFontDataUrl }).promise; }
  catch (_) { pdf = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0), disableWorker: true, standardFontDataUrl }).promise; }
  const pages = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    pages.push(content.items.map(it => ({ x: Number(it.transform?.[4] || 0), y: Number(it.transform?.[5] || 0), str: String(it.str || '').trim() })).filter(it => it.str.length > 0));
  }
  return pages;
}

function deducirFormaPagoPeriodo(desdeISO, hastaISO) {
  if (!desdeISO || !hastaISO) return 'Mensual';
  const dias = diffDaysISO(desdeISO, hastaISO);
  if (dias >= 350) return 'Anual';
  if (dias >= 170) return 'Semestral';
  if (dias >= 80) return 'Trimestral';
  return 'Mensual';
}

function parseExcelDateFlexible(raw) {
  if (!raw) return '';
  if (raw instanceof Date && !isNaN(raw)) {
    const d = new Date(raw.getTime());
    if (d.getHours() === 23 && d.getMinutes() >= 55) d.setTime(d.getTime() + 10 * 60 * 1000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  if (typeof raw === 'number' && raw > 20000 && raw < 90000) return new Date(Math.floor(raw - 25569) * 86400000).toISOString().slice(0, 10);
  const s = String(raw).trim();
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  return '';
}

function parseNumericAmount(raw) {
  if (typeof raw === 'number') return roundMoney(raw);
  let s = String(raw || '').replace(/[^\d.,-]/g, '').trim();
  if (!s) return 0;
  if (s.includes(',') && s.includes('.')) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    const parts = s.split(',');
    if (parts[parts.length - 1].length === 2) s = s.replace(',', '.');
    else s = s.replace(/,/g, '');
  }
  return roundMoney(parseFloat(s) || 0);
}

function parseComprobantePagoIndividualPdf(pages) {
  const flat = (pages || []).flat().sort((a, b) => (Math.abs(a.y - b.y) > 4 ? b.y - a.y : a.x - b.x));
  const fullText = flat.map(i => i.str).join(' ');
  const mRec = fullText.match(/\b(R20\d{12,18})\b/i);
  const mPol = fullText.match(/\b(\d{4}[A-Z]{3}\d{7,9}|\d{7})\b/);
  const mDates = fullText.match(/\b(\d{2}\/\d{2}\/\d{4})\b/g) || [];
  const mAmounts = fullText.match(/[\$₡]?\s*([\d,]+\.\d{2})/g) || [];
  const mCed = fullText.match(/\b([1-9]\d{8,11})\b/g) || [];

  let asegurado = '';
  const idxAseg = flat.findIndex(i => /Nombre del asegurado/i.test(i.str));
  if (idxAseg >= 0) {
    const cand = flat.slice(idxAseg + 1, idxAseg + 6).find(i => /^[A-ZÁÉÍÓÚÑ\s]{5,}$/.test(i.str) && !/Tipo identificaci|C[eé]dula|Pagado|Colones|D[oó]lares/i.test(i.str));
    if (cand) asegurado = cand.str.trim();
  }
  const cedula = (mCed.find(c => c !== '400000190222' && !c.startsWith('202')) || '');
  const moneda = /D[oó]lares|USD/i.test(fullText) ? 'USD' : 'CRC';
  const monto = mAmounts.length ? parseNumericAmount(mAmounts[0]) : 0;
  const fechasIso = mDates.map(d => parseInsDateDDMMAAAA(d)).filter(Boolean);

  const fechaPago = fechasIso[0] || getTodayISO();
  const periodoPagoDesde = fechasIso[2] || fechaPago;
  const periodoPagoHasta = fechasIso[3] || addMonthsISO(periodoPagoDesde, 1);
  const formaPago = deducirFormaPagoPeriodo(periodoPagoDesde, periodoPagoHasta);
  const vigenciaDesde = periodoPagoDesde;
  const vigenciaHasta = addMonthsISO(vigenciaDesde, 12);
  const proximoVencimiento = periodoPagoHasta;
  const fechaLimite = fechasIso[4] || addBusinessDaysISO(proximoVencimiento, 10);
  const numPol = mPol ? mPol[1].toUpperCase() : '';

  return {
    recibo: mRec ? mRec[1].toUpperCase() : '', numeroPoliza: numPol, modPoliza: numPol.length === 16 ? numPol.slice(-2) : '00',
    cedula, asegurado, moneda, monto, fechaPago, periodoPagoDesde, periodoPagoHasta, formaPago,
    fechaEmision: vigenciaDesde, fechaDesde: vigenciaDesde, fechaHasta: vigenciaHasta,
    proximoVencimiento, fechaLimite, tipoMovimiento: 'Emisión'
  };
}

function splitMergedCajeroCells(items) {
  const out = [], CHAR_W = 4.6;
  (items || []).forEach(it => {
    const str = String(it.str || '');
    let m = str.match(/^(\d{1,3})\s+(\d{6,13})$/);
    if (!m) m = str.match(/^(\d{2}\/\d{2}\/\d{4})\s+(\$?\s*[\d,]+\.\d{2})$/);
    if (m) { out.push({ ...it, str: m[1] }); out.push({ ...it, x: it.x + (m[1].length + 1) * CHAR_W, str: m[2] }); }
    else out.push(it);
  });
  return out;
}

function cleanCajeroClientName(rawParts) {
  return (rawParts || []).join(' ').replace(/\b([1-9]\d{8,11}|PB[A-Z0-9]{4,12})\b/gi, '').replace(/\b\d{2}\/\d{2}\/\d{4}\b/g, '').replace(/\s+/g, ' ').trim();
}

function parseCajeroVirtualPdfLines(pages) {
  const entries = [];
  const rowRegex = /^(R20\d{12,18})\s+(\d+)\s+([A-Z0-9-]{6,20})\s+(.+?)\s+(\d{2}\/\d{2}\/\d{4})\s+(\$?\s*[\d,]+\.\d{2})\s+(.+?)\s+(Pagado|Anulado|Pendiente|Reversado|Rechazado)\b/i;
  let lastColBounds = null;

  (pages || []).forEach(pageItemsRaw => {
    if (!Array.isArray(pageItemsRaw) || !pageItemsRaw.length) return;
    const pageItems = splitMergedCajeroCells(pageItemsRaw);
    const headerReciboItem = pageItems.find(it => /^Recibo$/i.test(it.str));
    const maxTableY = headerReciboItem ? headerReciboItem.y - 4 : Infinity;

    if (headerReciboItem) {
      const hy = headerReciboItem.y;
      const headerBand = pageItems.filter(it => Math.abs(it.y - hy) <= 12);
      const findHdrX = (rx) => headerBand.find(it => rx.test(it.str))?.x;
      const xRecibo = headerReciboItem.x, xDeudas = findHdrX(/^Deudas$/i), xIdCli = findHdrX(/^ID(\s*Cliente)?$/i);
      const xCliente = findHdrX(/^Cliente$/i), xFecha = findHdrX(/^Fecha(\s*creaci[oó]n)?$/i), xMonto = findHdrX(/^Monto$/i);
      const xPolizas = findHdrX(/^P[oó]lizas$/i), xEstado = findHdrX(/^Estado$/i);
      if (xDeudas && xIdCli && xCliente && xFecha && xMonto && xPolizas && xEstado) {
        lastColBounds = {
          deudasMin: (xRecibo + xDeudas) / 2, idCliMin: (xDeudas + xIdCli) / 2, clienteMin: (xIdCli + xCliente) / 2,
          fechaMin: (xCliente + xFecha) / 2, montoMin: (xFecha + xMonto) / 2, polizasMin: (xMonto + xPolizas) / 2, estadoMin: (xPolizas + xEstado) / 2
        };
      }
    }

    const tableItems = pageItems.filter(it => it.y < maxTableY && !/^Pag\.\s*\d+\s*de\s*\d+/i.test(it.str) && !/^S[oó]lo\s+los\s+seguros\s+del\s+INS/i.test(it.str));
    if (!tableItems.length) return;
    const receiptAnchors = tableItems.filter(it => /^R20\d{12,18}$/.test(it.str)).sort((a, b) => b.y - a.y);

    if (receiptAnchors.length > 0) {
      receiptAnchors.forEach((anchor, idx) => {
        // v4.5.1: el nombre largo se parte en hasta 3 líneas que quedan DEBAJO de la línea del recibo. Cada celda pertenece al recibo
        // más cercano por encima (no al punto medio entre dos recibos: la 3.ª línea de un nombre caía en la fila siguiente).
        const topY = anchor.y + 4;
        const bottomY = idx === receiptAnchors.length - 1 ? -Infinity : receiptAnchors[idx + 1].y + 4;
        const rowCells = tableItems.filter(it => it.y <= topY && it.y > bottomY).sort((a, b) => (Math.abs(a.y - b.y) > 5 ? b.y - a.y : a.x - b.x));
        const recibo = anchor.str;
        let deudas = 1, idCliente = '', rawDateStr = '', rawAmountStr = '', estadoRecibo = '';
        const nameParts = [], polParts = [];

        if (lastColBounds) {
          rowCells.forEach(c => {
            if (c === anchor || c.x < lastColBounds.deudasMin) return;
            const tok = c.str.trim();
            if (c.x < lastColBounds.idCliMin) { if (/^\d{1,2}$/.test(tok)) deudas = Math.max(1, Number(tok)); }
            else if (c.x < lastColBounds.clienteMin) {
              const mSplit = tok.match(/^(\d{1,2})\s+([1-9]\d{6,11}|PB[A-Z0-9]{4,12})$/i);
              if (mSplit) { deudas = Math.max(1, Number(mSplit[1])); idCliente = mSplit[2]; }
              else if (/^([1-9]\d{6,11}|PB[A-Z0-9]{4,12})$/i.test(tok)) idCliente = tok;
              else if (!idCliente) idCliente = tok;
            } else if (c.x < lastColBounds.fechaMin) nameParts.push(tok);
            else if (c.x < lastColBounds.montoMin) { if (!rawDateStr && /\d{2}\/\d{2}\/\d{4}/.test(tok)) rawDateStr = tok.match(/\d{2}\/\d{2}\/\d{4}/)[0]; }
            else if (c.x < lastColBounds.polizasMin) { if (!rawAmountStr && /[\d,]+\.\d{2}/.test(tok)) rawAmountStr = tok; }
            else if (c.x < lastColBounds.estadoMin) polParts.push(tok);
            else if (/^(Pagado|Anulado|Pendiente|Reversado|Rechazado)$/i.test(tok)) estadoRecibo = tok;
          });
        }
        if (!rawDateStr) { const d = rowCells.find(c => /^\d{2}\/\d{2}\/\d{4}$/.test(c.str)); if (d) rawDateStr = d.str; }
        if (!rawAmountStr) { const a = rowCells.find(c => /^\$?\s*[\d,]+\.\d{2}$/.test(c.str)); if (a) rawAmountStr = a.str; }
        if (!estadoRecibo) { const st = rowCells.find(c => /^(Pagado|Anulado|Pendiente|Reversado|Rechazado)$/i.test(c.str)); estadoRecibo = st ? st.str.trim() : 'Desconocido'; }
        if (!rawAmountStr) return;

        const fechaPago = rawDateStr ? parseExcelDateFlexible(rawDateStr) : '';
        const isUsd = rawAmountStr.includes('$');
        const montoRecibo = parseNumericAmount(rawAmountStr);
        const polizaTokens = extractInsPolizaTokensFromText(polParts.join(' '), recibo);
        const finalDeudas = Math.max(1, Number(deudas || 1), polizaTokens.length);
        const cedClean = sanitizeCedula(idCliente);
        // v4.5.1: si la identificación ya está en la cartera, manda el nombre de la base de datos (verificado o no).
        const cliMatch = cedClean && window.S ? (S.clientes.find(c => c.cedula === cedClean && c.identidad_verificada) || S.clientes.find(c => c.cedula === cedClean && c.nombre)) : null;

        if (montoRecibo > 0) {
          entries.push({
            recibo, deudas: finalDeudas, idCliente: cedClean,
            clienteNombre: cliMatch ? cliMatch.nombre : cleanCajeroClientName(nameParts),
            fechaPago, fechaInvalida: !fechaPago, moneda: isUsd || polizaTokens.some(t => t.startsWith('02')) ? 'USD' : 'CRC',
            montoRecibo, polizaTokens, estadoRecibo
          });
        }
      });
    } else {
      const byY = new Map();
      tableItems.forEach(it => { const yKey = Math.round(it.y / 4) * 4; if (!byY.has(yKey)) byY.set(yKey, []); byY.get(yKey).push(it); });
      Array.from(byY.keys()).sort((a, b) => b - a).forEach(yKey => {
        const line = byY.get(yKey).sort((a, b) => a.x - b.x).map(i => i.str).join(' ');
        const m = line.match(rowRegex);
        if (!m) return;
        const polizaTokens = extractInsPolizaTokensFromText(m[7], m[1]);
        entries.push({
          recibo: m[1], deudas: Math.max(1, Number(m[2] || 1), polizaTokens.length), idCliente: sanitizeCedula(m[3]),
          clienteNombre: cleanCajeroClientName([m[4]]),
          fechaPago: parseExcelDateFlexible(m[5]) || getTodayISO(), moneda: m[6].includes('$') || polizaTokens.some(t => t.startsWith('02')) ? 'USD' : 'CRC',
          montoRecibo: parseNumericAmount(m[6]), polizaTokens, estadoRecibo: m[8].trim()
        });
      });
    }
  });
  return entries;
}

const SYMB_RAMO_LINEA = {
  AUT: ['Automóvil', 'Vehículos terrestres motorizados'], CAM: ['Automóvil', 'Vehículos terrestres motorizados'],
  RCG: ['Responsabilidad civil', 'Responsabilidad civil'], RGN: ['Responsabilidad civil', 'Responsabilidad civil'],
  INC: ['Incendio y líneas aliadas', 'Incendio y líneas aliadas'], IMR: ['Incendio y líneas aliadas', 'Incendio y líneas aliadas'],
  HOG: ['Incendio y líneas aliadas', 'Incendio y líneas aliadas'],
  VTR: ['Vida', ''], VIA: ['Accidentes y salud', ''], ACI: ['Accidentes', ''], FID: ['Caución', ''],
  RT: ['Riesgos del trabajo', 'Riesgos del trabajo']
};
// v4.0.3 — Asignación de línea por símbolo INS (reemplaza la coincidencia por igualdad con lineas.symb).
// Un símbolo puede pertenecer a varias líneas (lineas.symb compuesto 'INC|IMR' y tabla linea_simbolos).
const LINEA_DEFECTO_POR_SIMBOLO = {
  AUT: 'SEGURO VOLUNTARIO DE AUTOMOVILES', AUC: 'SEGURO VOLUNTARIO DE AUTOMOVILES', AUL: 'SEGURO VOLUNTARIO DE AUTOMOVILES',
  CAM: 'SEGURO DE TRANSPORTE INTERIOR', CAR: 'SEGURO DE TRANSPORTE INTERIOR',
  IMR: 'SEGURO INCENDIO MULTIRRIESGOS'
};
function simbolosDeLinea(l) {
  const set = new Set(String(l.symb || '').toUpperCase().split(/[|,;\s]+/).filter(Boolean));
  (S.cat.lineaSimbolos || []).forEach(r => { if (r.linea_id === l.id) set.add(String(r.simbolo || '').toUpperCase()); });
  return set;
}
// v4.6.2: producto exacto por el código interno del INS (SUBLINE del Reporte de Vencimientos Daños) → registro SUGESE → línea.
// Un código con UN registro vale para colones y dólares; con varios se elige por la moneda de la línea. Si no se puede decidir, devuelve null (cae al símbolo).
function resolverLineaPorCodigo(f, asegId) {
  const cod = String(f.subline || '').trim().toUpperCase();
  if (!cod) return { linea: null, provisional: false };
  const ids = [...new Set((S.cat.puente || []).filter(p => String(p.codigo_interno).toUpperCase() === cod && p.linea_id).map(p => p.linea_id))];
  let cands = ids.map(id => S.cat.lineas.find(l => l.id === id)).filter(l => l && l.aseguradora_id === asegId);
  if (cands.length === 1) return { linea: cands[0], provisional: false, porCodigo: true };
  if (cands.length > 1) {
    const mon = f.moneda === 'USD' ? 'USD' : 'CRC';
    const porMon = cands.filter(l => String(l.monedas || '').split(',').includes(mon));
    if (porMon.length === 1) return { linea: porMon[0], provisional: false, porCodigo: true };
  }
  return { linea: null, provisional: false };
}
// Devuelve { linea, provisional }. provisional=true si la elección no fue única por símbolo (hay que depurar/verificar).
function resolverLineaINS(f, asegId) {
  const tok = String(f.symb || '').toUpperCase();
  if (!tok) return { linea: null, provisional: false };
  let cands = S.cat.lineas.filter(l => l.aseguradora_id === asegId && simbolosDeLinea(l).has(tok));
  if (!cands.length) return { linea: null, provisional: false };
  if (cands.length === 1) return { linea: cands[0], provisional: false };
  const esUsd = n => /dolar/.test(normalizeTextKey(n));
  const porMoneda = cands.filter(l => f.moneda === 'USD' ? esUsd(l.nombre) : !esUsd(l.nombre));
  if (porMoneda.length === 1) return { linea: porMoneda[0], provisional: true };
  if (porMoneda.length > 1) cands = porMoneda;
  const defecto = LINEA_DEFECTO_POR_SIMBOLO[tok];
  if (defecto) {
    const d = cands.find(l => normalizeTextKey(l.nombre) === normalizeTextKey(defecto));
    if (d) return { linea: d, provisional: true };
  }
  return { linea: null, provisional: false };
}
const contactoOk = c => !!(c && c.contacto_verificado);
const identidadOk = c => !!(c && c.identidad_verificada);
function tokensSimbolo(txt) { return [...new Set(String(txt || '').toUpperCase().split(/[|,;\s]+/).map(x => x.trim()).filter(Boolean))]; }
// Líneas candidatas para una póliza: SOLO las que comparten el símbolo de la póliza (prioridad de mantenimiento: completar símbolos en productos).
function lineasPorSimboloPoliza(asegId, numeroPoliza) {
  const todas = S.cat.lineas.filter(l => l.aseguradora_id === asegId);
  const pi = esAseguradoraINS(asegId) ? parsePolizaINS(String(numeroPoliza || '').trim().toUpperCase(), {}) : null;
  const symb = pi && pi.symb ? String(pi.symb).toUpperCase() : '';
  if (!symb) return { symb: '', lineas: todas, filtrado: false, sinProductos: false };
  const c = todas.filter(l => simbolosDeLinea(l).has(symb));
  return c.length ? { symb, lineas: c, filtrado: true, sinProductos: false } : { symb, lineas: todas, filtrado: false, sinProductos: true };
}
async function guardarSimbolosLinea(lineaId, txt) {
  const nuevos = tokensSimbolo(txt);
  const actuales = (S.cat.lineaSimbolos || []).filter(r => r.linea_id === lineaId).map(r => r.simbolo);
  const quitar = actuales.filter(x => !nuevos.includes(x)), agregar = nuevos.filter(x => !actuales.includes(x));
  for (const sm of quitar) await q(sb.from('linea_simbolos').delete().eq('linea_id', lineaId).eq('simbolo', sm));
  if (agregar.length) await q(sb.from('linea_simbolos').insert(agregar.map(simbolo => ({ linea_id: lineaId, simbolo }))));
  await q(sb.from('lineas').update({ symb: nuevos.join('|') }).eq('id', lineaId));
  S.cat.lineaSimbolos = (S.cat.lineaSimbolos || []).filter(r => !(r.linea_id === lineaId && quitar.includes(r.simbolo))).concat(agregar.map(simbolo => ({ linea_id: lineaId, simbolo })));
  const l = S.cat.lineas.find(x => x.id === lineaId); if (l) l.symb = nuevos.join('|');
}
function ramoLineaDeSymb(symb) { const r = SYMB_RAMO_LINEA[String(symb || '').toUpperCase()]; return r ? { ramo: r[0], linea: r[1] } : { ramo: '', linea: '' }; }
function normHeader(h) { return String(h || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function indexRow(row) { const o = {}; Object.keys(row).forEach(k => { o[normHeader(k)] = row[k]; }); return o; }
function pick(o, ...names) { for (const n of names) { const v = o[normHeader(n)]; if (v !== undefined && v !== null && String(v).trim() !== '') return v; } return ''; }

function detectarTipoReporteVencimientos(rows) {
  const k = new Set(Object.keys(rows[0] || {}).map(normHeader));
  if (k.has('NOPOLIZA') && k.has('SYMB')) return 'DANOS';
  if (k.has('NUMPOL') && k.has('MASEGURADO')) return 'RT';
  return '';
}

function parseVencimientosDanos(rows) {
  const out = [], avisos = [];
  rows.forEach((raw, i) => {
    const r = indexRow(raw);
    const loc = String(pick(r, 'LOC')).padStart(2, '0'), mas = String(pick(r, 'MASTECO')).padStart(2, '0');
    const symb = String(pick(r, 'SYMB')).trim().toUpperCase(), nop = String(pick(r, 'NOPOLIZA')).replace(/\D/g, '').padStart(7, '0');
    const mod = String(pick(r, 'MOD') || '0').replace(/\D/g, '').padStart(2, '0');
    if (!symb || !nop || nop === '0000000') { avisos.push(`Fila ${i + 2}: sin símbolo o número de póliza`); return; }
    const numeroPoliza = `${loc}${mas}${symb}${nop}${mod}`;
    const venc = parseInsDateDDMMAAAA(pick(r, 'FEVEC'));
    if (!venc) { avisos.push(`Fila ${i + 2}: fecha de vencimiento inválida (${numeroPoliza})`); return; }
    const rl = ramoLineaDeSymb(symb);
    const cedula = sanitizeCedula(pick(r, 'PINTOMADOR'));
    const fDesde = parseInsDateDDMMAAAA(pick(r, 'FDESDE'));
    const fHasta = parseInsDateDDMMAAAA(pick(r, 'FHASTA'));
    out.push({
      numeroPoliza, modPoliza: mod, aseguradora: 'INS', symb, ramo: rl.ramo, linea: rl.linea, lineaDescripcion: String(pick(r, 'SUBLINDESC')), subline: String(pick(r, 'SUBLINE') || '').trim().toUpperCase(),
      moneda: loc === '02' ? 'USD' : 'CRC', formaPago: mapFpagoCode(pick(r, 'FPAGOC')) || 'Mensual',
      tipoMovimiento: mod === '00' ? 'Emisión' : 'Renovación',
      prima: roundMoney(Number(String(pick(r, 'TPRIMA')).replace(/[^\d.-]/g, '')) || 0),
      fechaEmision: fDesde || venc, fechaDesde: fDesde, fechaHasta: fHasta,
      fechaVencimiento: venc, fechaLimitePago: parseInsDateAAAAMMDD(pick(r, 'FECHALIMPAGO', 'FECHALIMITEPAGO')) || '',
      numeroCuota: Math.min(60, Math.max(1, parseInt(pick(r, 'CUOTA'), 10) || 1)),
      licencia: String(pick(r, 'LICENCIA', 'LICENCIA_AGENTE', 'LICENCIA_SUGESE', 'LIC_SUGESE', 'LICENCIA SUGESE') || '').trim(),
      cliente: { cedula, nombre: String(pick(r, 'NOMASE')).trim(), telefono: telefonoCliente(pick(r, 'TELEFO')), direccion: String(pick(r, 'DIRECCION')).trim() },
      referencia: decodificarPlaca(pick(r, 'PLACA')), placaRevisar: placaDesconocida(pick(r, 'PLACA')),
      datosExtra: { montoAsegurado: Number(pick(r, 'MONTOASEGURADO')) || 0 }
    });
  });
  return { filas: out, avisos };
}

function componerNombreRT(cedula, nombre, ap1, ap2) {
  const juridica = /^3\d{9}$/.test(sanitizeCedula(cedula));
  const trozos = juridica ? [ap1, ap2, nombre] : [nombre, ap1, ap2];
  let s = '', prevLen = 0;
  trozos.map(t => String(t || '').replace(/\s+$/, '')).forEach(t => {
    if (!t) return;
    // Jurídicas: el INS parte la razón social en trozos de 15 caracteres (un trozo lleno continúa la palabra).
    // Físicas: nombre y apellidos son campos distintos y siempre van separados (v4.1.1).
    s += (s && (!juridica || prevLen < 15) ? ' ' : '') + t.trimStart(); prevLen = t.length;
  });
  return s.replace(/\s+/g, ' ').trim();
}

function parseVencimientosRT(rows, nombreHoja = '') {
  const out = [], avisos = [];
  rows.forEach((raw, i) => {
    const r = indexRow(raw);
    const num = String(pick(r, 'NUMPOL', 'POLIZA')).replace(/\D/g, '');
    if (!num) { avisos.push(`Fila ${i + 2}: sin número de póliza`); return; }
    const desde = parseInsDateAAAAMMDD(pick(r, 'FDESDE')), hasta = parseInsDateAAAAMMDD(pick(r, 'FHASTA'));
    if (!desde) { avisos.push(`Fila ${i + 2}: vigencia inválida (póliza ${num})`); return; }
    const cedula = sanitizeCedula(pick(r, 'CEDULA'));
    // v4.1.1 (reglas confirmadas): TIPO = meses del ciclo (12 anual, 6 semestral, 3 trimestral);
    // v4.5: FDESDE–FHASTA son datos del RECIBO a cobrar, no del contrato. RENOV_ABON se ignora (significado no confirmado).
    // Contrato: anual = el recibo; semestral/trimestral = lo indica el usuario. Emisión: la indica el usuario.
    const meses = Number(String(pick(r, 'TIPO')).replace(/\D/g, '')) || 12;
    const renovAbon = '';
    const esAbono = false;
    const cuota = null;
    const vigDesde = null;
    const vigHasta = null;
    const modalidad = String(pick(r, 'DESCRIPCIO', 'DESCRIPCION')).replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    out.push({
      // Movimiento: Renovación, salvo que la póliza ya exista registrada como Emisión (recibo individual previo).
      // MOD '01' y «Renovación» son provisionales hasta que el usuario indique la emisión: se usa el % de renovación («por definir»).
      numeroPoliza: num, modPoliza: '01', conservarMovimiento: true, aseguradora: 'INS', symb: 'RT', ...ramoLineaDeSymb('RT'), moneda: 'CRC',
      formaPago: formaDesdeMeses(meses) || 'Anual', tipoMovimiento: 'Renovación',
      prima: roundMoney(Number(pick(r, 'PRIMA')) || 0),
      fechaEmision: null, fechaDesde: null, fechaHasta: null, fechaVencimiento: desde, esAbonoRT: esAbono, mesesCicloRT: meses,
      fechaLimitePago: parseInsDateAAAAMMDD(pick(r, 'FECHALIMITEPAGO', 'FECHALIMPAGO')) || '', numeroCuota: cuota,
      licencia: String(pick(r, 'LICENCIA', 'LICENCIA_AGENTE', 'LICENCIA_SUGESE', 'LIC_SUGESE', 'LICENCIA SUGESE') || '').trim(),
      cliente: { cedula, nombre: componerNombreRT(cedula, pick(r, 'NOMBRE'), pick(r, 'APELLIDO1'), pick(r, 'APELLIDO2')), telefono: telefonoCliente(pick(r, 'TELEFONO')), direccion: String(pick(r, 'DIRECCION')).trim() },
      referencia: referenciaRT(Number(pick(r, 'MASEGURADO')) || 0, Number(pick(r, 'TARIFA')) || 0),
      datosExtra: { rt: { tarifa: Number(pick(r, 'TARIFA')) || 0, montoAsegurado: Number(pick(r, 'MASEGURADO')) || 0, modalidad, periodo_corto: rtModalidadCorta(modalidad), renovAbon, tipo_renov_abon: '', cuota, mesesCiclo: meses, periodoDesde: desde, periodoHasta: hasta, recibo: String(pick(r, 'RECIBO')), fechaRecibo: parseInsDateAAAAMMDD(pick(r, 'FRECIBO')), hoja: nombreHoja } }
    });
  });
  return { filas: out, avisos };
}

function parseCatalogoSugese(tipo, rows) {
  return rows.map(raw => {
    const r = indexRow(raw);
    if (tipo === 'aseguradoras') return { codigo: String(r.LICENCIA || ''), cedula_juridica: String(r.IDENTIFICACION || ''), nombre: String(r.ENTIDAD || '').trim(), telefono: sanitizePhone8(r.TELEFONO), correo: String(r.CORREOELECTRONICO || '').trim().toLowerCase() };
    if (tipo === 'corredurias') return { licencia: String(r.LICENCIA || ''), tipo: 'SC', cedula_juridica: String(r.IDENTIFICACION || ''), nombre: String(r.ENTIDAD || '').trim() };
    if (tipo === 'agencias') return { licencia: String(r.LICENCIA || ''), tipo: 'SA', cedula_juridica: String(r.IDENTIFICACION || ''), nombre: String(r.ENTIDAD || '').trim(), aseguradora: String(r.ASEGURADORAACREDITA || '').trim(), exclusivo: /^exclusivo$/i.test(String(r.CONDICIONDEINTERMEDIARIO || '').trim()) };
    if (tipo === 'corredores') return { licencia: String(r.NUMEROLICENCIA || ''), tipo: 'CS', nombre: String(r.NOMBRE || '').trim(), cedula: sanitizeCedula(r.IDENTIFICACION), entidad: String(r.ENTIDADACREDITADORA || '').trim() };
    if (tipo === 'agentes') return { licencia: String(r.NUMEROLICENCIA || ''), tipo: 'AS', nombre: String(r.NOMBRE || '').trim(), cedula: sanitizeCedula(r.IDENTIFICACION), aseguradora: String(r.ENTIDADACREDITADORA || '').trim(), agencia: /^vinculado$/i.test(String(r.VINCULACION || '').trim()) ? String(r.VINCULADOENTIDAD || '').trim() : '', exclusivo: /^exclusivo$/i.test(String(r.EXCLUSIVIDAD || '').trim()) };
    if (tipo === 'productos') {
      const aseguradora = String(pick(r, 'ASEGURADORA', 'ENTIDAD', 'COMPANIA', 'ASEGURADORAACREDITA') || 'Instituto Nacional de Seguros').trim();
      const ramo = String(pick(r, 'RAMO', 'SUBRAMO', 'CATEGORIA', 'TIPO') || 'General').trim();
      const linea = String(pick(r, 'LINEA', 'NOMBRE', 'PRODUCTO', 'DESCRIPCION', 'SUBLINEA', 'SUBLINDESC') || '').trim();
      const symb = String(pick(r, 'SYMB', 'SIMBOLO', 'CODIGO') || '').trim().toUpperCase();
      return { codigo: String(r.CODIGO || ''), nombre: linea, aseguradora, ramo, linea, symb, moneda: String(r.MONEDA || '').trim() };
    }
    return r;
  }).filter(x => (x.nombre || x.codigo));
}

// =========================================================================
// FASE 5: PARSER Y CONCILIADOR DE REPORTE DE COMISIONES DE LA ASEGURADORA (INS)
// =========================================================================
// Código de moneda INS (01 = colones, 02 = dólares) a partir de lo que traiga el reporte (1/2, 01/02, CRC/USD).
function codigoMonedaINS(raw) {
  const s = String(raw ?? '').trim().toUpperCase();
  if (['1', '01', 'CRC', 'COLONES', '₡'].includes(s)) return '01';
  if (['2', '02', 'USD', 'DOLARES', 'DÓLARES', '$'].includes(s)) return '02';
  return '';
}
// Descompone un número de póliza INS. Admite números pegados o con separadores.
//  DANOS : moneda(2) sede(2) símbolo(3 letras) número(7) módulo(2)  → 16 caracteres (14 si no trae módulo)
//  RT    : 7 u 8 dígitos
//  VIDA  : 2 letras + sede(2) + año(4) + número(7) → 15 caracteres (el módulo viene en su propia columna)
function parsePolizaINS(raw, ctx = {}) {
  const t = String(raw ?? '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  const avisos = [];
  const modDig = String(ctx.modulo ?? '').replace(/\D/g, '');
  const modCol = modDig ? modDig.padStart(2, '0').slice(-2) : '';
  const locCtx = codigoMonedaINS(ctx.moneda);
  const sedeDig = String(ctx.sede ?? '').replace(/\D/g, '');
  const sedeCtx = sedeDig ? sedeDig.padStart(2, '0').slice(-2) : '';
  const monedaDe = loc => (loc || locCtx) === '02' ? 'USD' : 'CRC';
  const danos = (loc, sede, simb, num, mod) => {
    if (locCtx && locCtx !== loc) avisos.push(`La moneda del encabezado (${locCtx}) difiere de la del número de póliza (${loc}); se usa la de la póliza.`);
    if (sedeCtx && sedeCtx !== sede) avisos.push(`La sede del encabezado (${sedeCtx}) difiere de la del número de póliza (${sede}).`);
    if (modCol && modCol !== mod) avisos.push(`El módulo del encabezado (${modCol}) difiere del número de póliza (${mod}).`);
    return { tipo: 'DANOS', ok: true, numeroPoliza: `${loc}${sede}${simb}${num}${mod}`, loc, sede, symb: simb, numero: num, mod, base: `${loc}${sede}${simb}${num}`, moneda: monedaDe(loc), avisos };
  };
  let m;
  if ((m = t.match(/^(\d{2})(\d{2})([A-Z]{3})(\d{7})(\d{2})$/))) return danos(m[1], m[2], m[3], m[4], m[5]);
  if ((m = t.match(/^(\d{2})(\d{2})([A-Z]{3})(\d{7})$/))) {
    if (!modCol) avisos.push('El número no trae módulo y el reporte tampoco; se asumió 00.');
    return danos(m[1], m[2], m[3], m[4], modCol || '00');
  }
  if ((m = t.match(/^([A-Z]{3})(\d{7})(\d{2})?$/)) && locCtx && sedeCtx) return danos(locCtx, sedeCtx, m[1], m[2], m[3] || modCol || '00');
  if (/^\d{13}$/.test(t) && /^[A-Z]{3}$/.test(String(ctx.clase || '')))
    return danos(t.slice(0, 2), t.slice(2, 4), String(ctx.clase), t.slice(4, 11), t.slice(11, 13));
  // v4.4: el reporte de comisiones trae RT de 5 a 8 dígitos; CLASE = RT1 confirma que es Riesgos del Trabajo.
  if (/^\d{7,8}$/.test(t) || (/^\d{5,8}$/.test(t) && /^RT/.test(String(ctx.clase || '').toUpperCase()))) return { tipo: 'RT', ok: true, numeroPoliza: t, loc: locCtx || '01', sede: '', symb: 'RT', numero: t, mod: modCol, base: t, moneda: monedaDe(''), avisos };
  if ((m = t.match(/^([A-Z]{2})(\d{2})(\d{4})(\d{7})$/)))
    return { tipo: 'VIDA', ok: true, numeroPoliza: t, loc: locCtx, sede: m[2], symb: String(ctx.clase || '').toUpperCase(), numero: m[4], anio: m[3], prefijo: m[1], mod: modCol, base: t, moneda: monedaDe(''), avisos };
  if (t) avisos.push(`Formato de póliza no reconocido: ${t}`);
  return { tipo: 'DESCONOCIDO', ok: false, numeroPoliza: t, loc: locCtx, sede: sedeCtx, symb: '', numero: '', mod: modCol, base: t, moneda: monedaDe(''), avisos };
}
// Ventana de pagos del sistema que debe cubrir el reporte: quincena(s) a las que pertenecen las fechas FEC_PAGADO.
function ventanaQuincenaINS(lineas) {
  const fechas = lineas.map(l => l.fechaPagado).filter(Boolean).sort();
  if (!fechas.length) { const h = getTodayISO(); return { desde: h.slice(0, 8) + '01', hasta: h }; }
  const ini = fechas[0], fin = fechas[fechas.length - 1];
  const desde = ini.slice(0, 8) + (Number(ini.slice(8, 10)) <= 15 ? '01' : '16');
  let hasta;
  if (Number(fin.slice(8, 10)) <= 15) hasta = fin.slice(0, 8) + '15';
  else { const [y, mo] = fin.slice(0, 7).split('-').map(Number); hasta = fin.slice(0, 8) + String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0'); }
  return { desde, hasta };
}
function parseReporteComisionesINS(rows) {
  const lineas = [];
  rows.forEach((raw, i) => {
    const r = indexRow(raw);
    const pagoReint = parseNumericAmount(pick(r, 'PAGOREINT', 'COMISION', 'MONTOCOMISION'));
    const clase = String(pick(r, 'CLASE', 'SYMB', 'SIMBOLO')).trim().toUpperCase();
    const pp = parsePolizaINS(pick(r, 'POLIZA', 'NOPOLIZA', 'NUMPOL'), { moneda: pick(r, 'MONEDA', 'LOC'), sede: pick(r, 'SEDE', 'MASTECO'), clase, modulo: pick(r, 'MODULO', 'MOD') });
    if (!pp.numeroPoliza && pagoReint === 0) return;
    const indRaw = String(pick(r, 'INDICADOR', 'IND', 'TIPO', 'MOVIMIENTO')).trim().toUpperCase();
    const indicador = /^(D|DED|ANU|CANC|DEV)/.test(indRaw) ? 'DEDUCCION' : /^(C|COB|PAGO)/.test(indRaw) ? 'COBRO' : (pagoReint < 0 ? 'DEDUCCION' : 'COBRO');
    const avisos = pp.avisos.slice();
    if (indicador === 'DEDUCCION' && pagoReint > 0) avisos.push('Indicador de deducción con monto positivo.');
    if (indicador === 'COBRO' && pagoReint < 0) avisos.push('Indicador de cobro con monto negativo.');
    const reciboRaw = pick(r, 'RECIBO', 'DOCUMENTO', 'NRODOC');
    const fechaPagado = parseInsDateAAAAMMDD(pick(r, 'FECPAGADO', 'FECHAMOV', 'FECHAPAGO', 'FECHA', 'FECMOV', 'FECHACORTE')) || '';
    lineas.push({
      numeroPoliza: pp.numeroPoliza, tipoPoliza: pp.tipo, moneda: pp.moneda, pagoReint, indicador,
      fechaMov: fechaPagado, fechaPagado, fechaEmision: parseInsDateAAAAMMDD(pick(r, 'FECEMISIO', 'FECEMISION')) || '',
      vigDesde: parseInsDateAAAAMMDD(pick(r, 'VIGDESDE')) || '', vigHasta: parseInsDateAAAAMMDD(pick(r, 'VIGHASTA')) || '',
      asegurado: String(pick(r, 'NOMBRE', 'NOMASE', 'ASEGURADO', 'CLIENTE')).trim(), cedula: sanitizeCedula(pick(r, 'CEDULA')),
      recibo: String(reciboRaw).trim().replace(/\.0+$/, ''), prima: parseNumericAmount(pick(r, 'PRIMA')),
      frecPago: String(pick(r, 'FRECPAGO')).trim().toUpperCase(), formaPago: mapFpagoCode(pick(r, 'FRECPAGO')),
      centroCos: String(pick(r, 'CENTROCOS')).trim(), agenteIns: String(pick(r, 'AGENTE')).trim(),
      sede: pp.sede, clase, modulo: pp.mod, fila: i + 2, avisos, raw: r
    });
  });
  return lineas;
}

function conciliarReporteComisionesINS(lineasRaw, polizas, pagosMes, pagosTodos = pagosMes) {
  const idx = construirIndicePolizas(polizas);
  const grupos = new Map();

  lineasRaw.forEach(l => {
    const key = `${l.numeroPoliza}|${l.moneda}`;
    if (!grupos.has(key)) {
      grupos.set(key, {
        key, numeroPoliza: l.numeroPoliza, moneda: l.moneda,
        pagoReintNeto: 0, totalCobros: 0, totalDeducciones: 0,
        indicadores: new Set(), fechaMovimiento: l.fechaMov || '', recibos: new Set(), tipoPoliza: l.tipoPoliza || '',
        aseguradoReportado: l.asegurado || '', lineas: []
      });
    }
    const g = grupos.get(key);
    g.pagoReintNeto = roundMoney(g.pagoReintNeto + l.pagoReint);
    if (l.pagoReint >= 0) g.totalCobros = roundMoney(g.totalCobros + l.pagoReint);
    else g.totalDeducciones = roundMoney(g.totalDeducciones + Math.abs(l.pagoReint));
    if (l.indicador) g.indicadores.add(l.indicador);
    if (l.recibo) g.recibos.add(String(l.recibo));
    if (l.fechaMov && (!g.fechaMovimiento || l.fechaMov > g.fechaMovimiento)) g.fechaMovimiento = l.fechaMov;
    if (l.asegurado && !g.aseguradoReportado) g.aseguradoReportado = l.asegurado;
    g.lineas.push(l);
  });

  const polIdsEnReporte = new Set();
  const resultados = [];

  grupos.forEach(g => {
    const enc = buscarPolizaPorToken(idx, g.numeroPoliza);
    const pol = enc ? enc.poliza : null;
    if (pol) polIdsEnReporte.add(pol.id);

    // El recibo del reporte es la referencia del pago en el sistema: se cruza primero por recibo y luego por la ventana de fechas.
    const porVentana = pol ? pagosMes.filter(pg => pg.poliza_id === pol.id && pg.moneda === g.moneda) : [];
    const porRecibo = pol ? pagosTodos.filter(pg => pg.poliza_id === pol.id && pg.moneda === g.moneda && pg.referencia && [...g.recibos].some(rc => pg.referencia === rc || String(pg.referencia).startsWith(rc + '-'))) : [];
    const pagosPol = [...new Map([...porVentana, ...porRecibo].map(pg => [pg.id, pg])).values()];
    const comSistema = roundMoney(pagosPol.reduce((acc, pg) => acc + Number(pg.comision_bruta || 0), 0));
    const diferencia = roundMoney(g.pagoReintNeto - comSistema);
    const indTexto = [...g.indicadores].join(', ');
    const tieneDeduccion = g.pagoReintNeto < 0 || g.totalDeducciones > 0 || /DED|ANU|CANC|DEV|REVERS/i.test(indTexto);

    // v4.6.0: % implícito = lo que el INS pagó sobre la prima neta cobrada; se compara con el % del sistema.
    const primaNetaSis = roundMoney(pagosPol.reduce((acc, pg) => acc + Number(pg.prima_neta || 0), 0));
    const pctImplicito = primaNetaSis > 0 ? roundMoney(g.pagoReintNeto / primaNetaSis * 100) : null;
    const pctSistema = primaNetaSis > 0 ? roundMoney(comSistema / primaNetaSis * 100) : null;
    const pctDifiere = pctImplicito !== null && pctSistema !== null && Math.abs(pctImplicito - pctSistema) > 0.5;
    let escenario = 'CUADRADO', ajusteAuto = false;
    let nota = 'Comisión bruta cuadrada con el reporte de la aseguradora.';
    if (tieneDeduccion && g.pagoReintNeto < 0) {
      escenario = 'DEDUCCION_CANCELACION';
      nota = `Deducción/ajuste neto (${fmtMonto(g.pagoReintNeto, g.moneda)}) • Indicador: ${indTexto || 'DEDUCCIÓN'}`;
    } else if (!pol) {
      // v4.4: el reporte es de toda la sociedad; lo que no está en la cartera cargada es informativo.
      escenario = 'FUERA_CARTERA';
      nota = 'No está en la cartera cargada (otro intermediario o póliza no cargada)';
    } else if (pagosPol.length === 0) {
      escenario = 'FALTA_PAGO_SISTEMA';
      nota = 'Póliza existe, pero el pago no está registrado en este período';
    } else if (Math.abs(diferencia) > 1.00 && Math.abs(diferencia) <= toleranciaComision(g.moneda) && pctDifiere) {
      // v4.6.0: aunque la diferencia esté dentro de la tolerancia, si el % implícito se aleja más de 0,5 puntos del del sistema NO se ajusta sola.
      escenario = 'DIFERENCIA_MONTO';
      nota = `Revisar: el INS implica ${pctImplicito}% y el sistema usa ${pctSistema}% (diferencia > 0,5 puntos). INS: ${fmtMonto(g.pagoReintNeto, g.moneda)} vs. Sistema: ${fmtMonto(comSistema, g.moneda)}`;
    } else if (Math.abs(diferencia) > 1.00 && Math.abs(diferencia) <= toleranciaComision(g.moneda)) {
      // v4.4: diferencias de redondeo del INS hasta la tolerancia se dan por cuadradas y se ajustan al monto del INS al cerrar.
      ajusteAuto = true;
      nota = `Cuadrada con ajuste: al cerrar, la comisión del sistema se iguala al INS (diferencia ${fmtMonto(diferencia, g.moneda)}).`;
    } else if (Math.abs(diferencia) > 1.00) {
      escenario = 'DIFERENCIA_MONTO';
      nota = `Diferencia de ${fmtMonto(diferencia, g.moneda)} (INS: ${fmtMonto(g.pagoReintNeto, g.moneda)} vs. Sistema: ${fmtMonto(comSistema, g.moneda)})${pctImplicito !== null ? ` • % implícito ${pctImplicito}% vs. ${pctSistema}%` : ''}`;
    }

    resultados.push({
      ...g,
      indicadorTexto: indTexto,
      poliza: pol,
      pagosPol,
      comSistema,
      diferencia,
      escenario, pctImplicito, pctSistema,
      nota, ajusteAuto,
      estadoResolucion: escenario === 'CUADRADO' ? 'APROBADO' : escenario === 'FUERA_CARTERA' ? 'INFORMATIVO' : 'PENDIENTE'
    });
  });

  // Escenario 4: Pagos registrados en el sistema en el período cuya póliza NO vino en el reporte INS
  pagosMes.forEach(pg => {
    if (polIdsEnReporte.has(pg.poliza_id)) return;
    const pol = polizas.find(p => p.id === pg.poliza_id);
    if (!pol) return;
    resultados.push({
      key: `SYS|${pg.id}`,
      numeroPoliza: pol.numero_poliza,
      moneda: pg.moneda,
      pagoReintNeto: 0,
      totalCobros: 0,
      totalDeducciones: 0,
      indicadorTexto: 'NO REPORTADO',
      fechaMovimiento: pg.fecha_pago,
      aseguradoReportado: (clienteDe(pol) || {}).nombre || '',
      lineas: [],
      poliza: pol,
      pagosPol: [pg],
      comSistema: roundMoney(pg.comision_bruta || 0),
      diferencia: roundMoney(-Number(pg.comision_bruta || 0)),
      escenario: 'FALTA_REPORTE_ASEG',
      nota: `Pagado en sistema (Recibo ${pg.referencia} el ${fmtFecha(pg.fecha_pago)}) pero no liquidado aún por la aseguradora`,
      estadoResolucion: 'PENDIENTE'
    });
  });

  return resultados;
}

// v4.4: tolerancia de cuadre de comisiones: ₡1 000, o su equivalente en dólares al tipo de cambio de venta.
const TOLERANCIA_COMISION_CRC = 1000;
function toleranciaComision(moneda) {
  if (moneda !== 'USD') return TOLERANCIA_COMISION_CRC;
  const tc = (typeof tcVigente === 'function' && tcVigente().venta) || 500;
  return roundMoney(TOLERANCIA_COMISION_CRC / tc);
}
function construirIndicePolizas(polizas) {
  const porNumero = new Map(), porBase = new Map(), porCorto = new Map();
  polizas.forEach(p => {
    const n = String(p.numero_poliza || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    porNumero.set(n, p);
    if (n.length === 16) {
      const base = n.slice(0, 14); (porBase.get(base) || porBase.set(base, []).get(base)).push(p);
      const corto = n.slice(7, 14); (porCorto.get(corto) || porCorto.set(corto, []).get(corto)).push(p);
    } else if (/^\d{6,8}$/.test(n)) { porCorto.set(n.padStart(7, '0') + '#RT', [p]); }
  });
  return { porNumero, porBase, porCorto };
}
function buscarPolizaPorToken(idx, token) {
  const t = String(token || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (t.length === 16) {
    if (idx.porNumero.has(t)) return { poliza: idx.porNumero.get(t), via: 'exacta' };
    const base = idx.porBase.get(t.slice(0, 14));
    if (base && base.length === 1) return { poliza: base[0], via: 'modulo' };
    return null;
  }
  if (t.length === 15 && idx.porNumero.has(t)) return { poliza: idx.porNumero.get(t), via: 'exacta' };
  if (/^\d{6,8}$/.test(t)) {
    const rt = idx.porCorto.get(t.padStart(7, '0') + '#RT'); if (rt) return { poliza: rt[0], via: 'rt' };
    const c = idx.porCorto.get(t.padStart(7, '0')); if (c && c.length === 1) return { poliza: c[0], via: 'numero' };
  }
  return null;
}
function reciboYaAplicado(referencias, recibo, polizaId = null) {
  const base = String(recibo || '');
  if (polizaId && window.S && S.refsPoliza && S.refsPoliza.has(`${polizaId}|${base}`)) return true;
  for (const r of referencias) if (r === base || r.startsWith(base + '-')) return true;
  return false;
}
function conciliarCajero(entradas, polizas, referenciasAplicadas = new Set()) {
  const idx = construirIndicePolizas(polizas);
  return entradas.map(e => {
    const it = { ...e, polizasEncontradas: [], estado: '', nota: '' };
    if (e.estadoRecibo && !/pagad/i.test(e.estadoRecibo)) { it.estado = 'INCOMPLETO'; it.nota = `Recibo en estado "${e.estadoRecibo}"`; return it; }
    const vistos = new Set();
    (e.polizaTokens || []).forEach(tk => {
      const f = buscarPolizaPorToken(idx, tk);
      if (f && !vistos.has(f.poliza.id)) { vistos.add(f.poliza.id); it.polizasEncontradas.push({ token: tk, via: f.via, poliza: f.poliza }); }
    });
    const polUnicaId = it.polizasEncontradas.length === 1 ? it.polizasEncontradas[0].poliza.id : null;
    if (reciboYaAplicado(referenciasAplicadas, e.recibo, polUnicaId)) { it.estado = 'DUPLICADO'; it.nota = 'Recibo ya aplicado (Lista Maestra)'; return it; }
    const nTok = (e.polizaTokens || []).length, nEnc = it.polizasEncontradas.length;
    if (!nEnc) { it.estado = 'NO_ENCONTRADA'; it.nota = 'Póliza no está en la cartera'; return it; }
    if (nTok > 1 || Number(e.deudas) > 1 || nEnc > 1) { it.estado = 'MULTIPOLIZA'; it.nota = 'Recibo con varias pólizas: indique el monto de cada una'; return it; }
    const pol = it.polizasEncontradas[0].poliza;
    if (pol.moneda && e.moneda && pol.moneda !== e.moneda) { it.estado = 'INCOMPLETO'; it.nota = `Moneda del recibo (${e.moneda}) distinta a la de la póliza (${pol.moneda})`; return it; }
    const prima = Number(pol.prima_total || 0);
    it.estado = 'LISTO';
    it.diferenciaPct = prima > 0 ? roundMoney((e.montoRecibo - prima) / prima * 100) : 0;
    if (Math.abs(e.montoRecibo - prima) > 0.009) it.nota = `Prevalece el monto del recibo (${fmtMonto(e.montoRecibo, e.moneda)}) sobre la prima registrada (${fmtMonto(prima, pol.moneda)})`;
    return it;
  });
}
