// =========================================================================
// VISTA: CENTRO DE NOTIFICACIONES (VERIFICADOS 🛡️ + AI + ALERTA 7:00 A.M.)
// =========================================================================
const NOTIF_TIPOS = [['PREVENTIVO', '1. Aviso preventivo'], ['GRACIA', '2. En período de gracia'], ['VENCIDA', '3. Vencida rehabilitable'], ['CANCELADA', '4. Cancelada']];
const CUMPLE_DEF = 'Estimado(a) {CONTACTO}, de parte de {SOCIEDAD} le deseamos un muy feliz cumpleaños. ¡Que lo disfrute junto a sus seres queridos!';

const MEDIOS_PAGO_DEFECTO = [
  { nombre: /instituto nacional de seguros|\bins\b/i, sinpe: '8992-8228 a nombre de INS', nota: '', cuentasCRC: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-01-000-007722-2', cuentaCliente: '', iban: 'CR12015100010010077221' }, { entidad: 'Banco de Costa Rica', cuenta: '001-0000296-8', cuentaCliente: '', iban: 'CR55015201001000029681' }], cuentasUSD: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-02-000-060455-3', cuentaCliente: '', iban: 'CR27015100010020604555' }, { entidad: 'Banco de Costa Rica', cuenta: '001-0202691-0', cuentaCliente: '', iban: 'CR02015201001020269103' }] },
  { nombre: /\bassa\b/i, sinpe: '8634-9301 a nombre de Assa', nota: '', cuentasCRC: [], cuentasUSD: [] },
  { nombre: /\blafise\b/i, sinpe: '6215-8771 a nombre de Lafise', nota: '', cuentasCRC: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-01-202-000200-5', cuentaCliente: '', iban: 'CR55015120210010002008' }, { entidad: 'Banco de Costa Rica', cuenta: '001-0466981-9', cuentaCliente: '', iban: 'CR03015201001046698190' }, { entidad: 'Banco Lafise', cuenta: '735535119', cuentaCliente: '', iban: 'CR16011400007355351197' }], cuentasUSD: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-02-202-000152-7', cuentaCliente: '', iban: 'CR13015120210020001524' }, { entidad: 'Banco de Costa Rica', cuenta: '001-0466985-1', cuentaCliente: '', iban: 'CR66015201001046698511' }, { entidad: 'Banco Lafise', cuenta: '745534834', cuentaCliente: '', iban: 'CR30011400007455348342' }] },
  { nombre: /qu[aá]litas/i, sinpe: '7017-8812 (BCR a nombre de Quálitas)', nota: '', cuentasCRC: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-01-087-001657-6', cuentaCliente: '15108710010016578', iban: 'CR5015108710010016578' }, { entidad: 'Banco de Costa Rica', cuenta: '001-0297217-4', cuentaCliente: '15201001029721740', iban: 'CR62015201001029721740' }, { entidad: 'BAC Credomatic', cuenta: '937173763', cuentaCliente: '10200009371737639', iban: 'CR67010200009371737639' }], cuentasUSD: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-02-087-601206-3', cuentaCliente: '15108710026012068', iban: 'CR516015108710026012068' }, { entidad: 'Banco de Costa Rica', cuenta: '001-0297218-2', cuentaCliente: '15201001029721823', iban: 'CR52015201001029721823' }, { entidad: 'BAC Credomatic', cuenta: '937173755', cuentaCliente: '10200009371737556', iban: 'CR77010200009371737556' }] },
  { nombre: /\bmnk\b/i, sinpe: '6474-9961 a nombre de MNK Seguros', nota: '', cuentasCRC: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-01-002-015150-4', cuentaCliente: '', iban: 'CR61015100210010151504' }, { entidad: 'Banco Davivienda', cuenta: '01422001721', cuentaCliente: '', iban: 'CR08010400142200172113' }, { entidad: 'BAC San José', cuenta: '918979550', cuentaCliente: '', iban: 'CR19010200009189795506' }], cuentasUSD: [{ entidad: 'Banco Nacional de Costa Rica', cuenta: '100-02-002-601761-9', cuentaCliente: '', iban: 'CR60015100210026017618' }, { entidad: 'Banco Davivienda', cuenta: '01422001714', cuentaCliente: '', iban: 'CR68010400142200171421' }, { entidad: 'BAC San José', cuenta: '918979568', cuentaCliente: '', iban: 'CR20010200009189795682' }] },
  { nombre: /mapfre/i, sinpe: '', nota: 'Recordá indicar tu número de póliza como referencia del depósito.', cuentasCRC: [{ entidad: 'BAC Credomatic', cuenta: '909019309', cuentaCliente: '', iban: 'CR08010200009090193097' }, { entidad: 'Banco Davivienda', cuenta: '91-4-22-08828-1', cuentaCliente: '', iban: 'CR63010409142208828117' }, { entidad: 'Scotiabank', cuenta: '013000251600', cuentaCliente: '', iban: 'CR60012300130002516006' }, { entidad: 'Banco de Costa Rica (BCR)', cuenta: '010-01-001-0285557-7', cuentaCliente: '', iban: 'CR69015201001028555771' }, { entidad: 'Banco Nacional de Costa Rica', cuenta: '100-01-000-220116-2', cuentaCliente: '', iban: 'CR37015100010012201168' }, { entidad: 'Banco Promérica', cuenta: '3-000-000-1064413', cuentaCliente: '', iban: 'CR22011610300010644134' }], cuentasUSD: [{ entidad: 'BAC Credomatic', cuenta: '909019275', cuentaCliente: '', iban: 'CR27010200009090192755' }, { entidad: 'Banco Davivienda', cuenta: '91-4-22-08829-7', cuentaCliente: '', iban: 'CR44010409142208829720' }, { entidad: 'Scotiabank', cuenta: '013000251601', cuentaCliente: '', iban: 'CR92012300130002516012' }, { entidad: 'Banco de Costa Rica (BCR)', cuenta: '010-02-001-0285558-5', cuentaCliente: '', iban: 'CR59015201001028555854' }, { entidad: 'Banco Nacional de Costa Rica', cuenta: '100-02-000-621677-1', cuentaCliente: '', iban: 'CR06015100010026216771' }, { entidad: 'Banco Promérica', cuenta: '4-000-000-1064421', cuentaCliente: '', iban: 'CR12011610400010644212' }] }
];
function mediosDe(a) {
  const m = a.medios_pago || {};
  if (m.sinpe || m.nota || (m.cuentasCRC && m.cuentasCRC.length) || (m.cuentasUSD && m.cuentasUSD.length)) return { sinpe: m.sinpe || '', nota: m.nota || '', cuentasCRC: m.cuentasCRC || [], cuentasUSD: m.cuentasUSD || [] };
  const def = MEDIOS_PAGO_DEFECTO.find(d => d.nombre.test(a.nombre || ''));
  return def ? { sinpe: def.sinpe, nota: def.nota, cuentasCRC: JSON.parse(JSON.stringify(def.cuentasCRC)), cuentasUSD: JSON.parse(JSON.stringify(def.cuentasUSD)) } : { sinpe: '', nota: '', cuentasCRC: [], cuentasUSD: [] };
}
function bloqueMediosPago(aseg, dueno, en) {
  const a = S.idx.aseg.get(aseg) || S.cat.aseguradoras.find(x => x.id === aseg) || {}, m = mediosDe(a);
  const correo = (dueno && dueno.correo) || S.perfil.correo || '', tel = (dueno && dueno.telefono) || S.perfil.telefono || '';
  const nota = en ? `IMPORTANT NOTE: In case of transfer, please send the receipt to email or WhatsApp: ${correo} / ${tel}` : `NOTA IMPORTANTE: En caso de transferencia por favor enviar comprobante al siguiente correo o WhatsApp: ${correo} / ${tel}`;
  if (!m.sinpe && !m.cuentasCRC.length && !m.cuentasUSD.length) return '\n' + nota;
  const L = [en ? `\n--- PAYMENT METHODS (${a.nombre}) ---` : `\n--- MEDIOS DE PAGO (${a.nombre}) ---`]; let n = 1;
  if (m.sinpe) L.push(`${n++}. SINPE Móvil: ${m.sinpe}`);
  L.push(en ? `${n}. Bank transfer in Colones or Dollars to ${a.nombre} (Legal ID: ${a.cedula_juridica || '—'}):` : `${n}. Pago por transferencia en colones o dólares a nombre de ${a.nombre}, cédula jurídica ${a.cedula_juridica || '—'}:`);
  const fm = c => `• ${c.entidad} | Cuenta: ${c.cuenta}${c.cuentaCliente ? ` | CC: ${c.cuentaCliente}` : ''} | IBAN: ${c.iban}`;
  if (m.cuentasCRC.length) { L.push('Cuentas en Colones (CRC):'); m.cuentasCRC.forEach(c => L.push(fm(c))); }
  if (m.cuentasUSD.length) { L.push('Cuentas en Dólares (USD):'); m.cuentasUSD.forEach(c => L.push(fm(c))); }
  if (m.nota) L.push(m.nota); L.push(nota); return L.join('\n');
}
function mensajeConsolidado(cli, pols, tipo) {
  const soc = S.sociedad ? S.sociedad.nombre : 'SmartSeguro CR', tcv = tcVigente().venta, en = pols.some(p => p.idioma_en), dueno = S.idx.perf.get(pols[0].owner_id);
  const remInter = (dueno && dueno.nombre) || S.perfil.nombre || 'su Intermediario';
  const firma = en ? `Sent by ${remInter} (${soc}).` : `Mensaje de parte de ${remInter} (${soc}).`;
  const destinatario = cli.nombre_contacto || cli.nombre;
  const refAseg = cli.nombre_contacto ? ` (${cli.nombre})` : '';
  const H = {
    PREVENTIVO: en ? `Hello ${destinatario}, greetings from ${soc}. ${firma} We kindly remind you of the upcoming payment for your policy(ies)${refAseg}:` : `Estimado(a) ${destinatario}, le saludamos de ${soc}. ${firma} Le recordamos el próximo vencimiento de su(s) póliza(s)${refAseg}:`,
    GRACIA: en ? `Hello ${destinatario}, from ${soc} we inform you that your policy(ies)${refAseg} are in their GRACE PERIOD. ${firma} Please pay before the final deadline:` : `Estimado(a) ${destinatario}, de parte de ${soc} le informamos que su(s) póliza(s)${refAseg} se encuentran en PERÍODO DE GRACIA. ${firma} Recuerde realizar su pago antes de la fecha límite:`,
    VENCIDA: en ? `Hello ${destinatario}, from ${soc} we notify you that the final payment date has passed for your policy(ies)${refAseg}. ${firma} They can still be reinstated if paid within 30 days of the due date:` : `Estimado(a) ${destinatario}, de parte de ${soc} le notificamos que se superó la fecha límite de pago de su(s) póliza(s)${refAseg}. ${firma} Aún pueden rehabilitarse si se paga dentro de los 30 días posteriores al vencimiento:`,
    CANCELADA: en ? `Hello ${destinatario}, from ${soc} we notify you that the legal grace period has expired and the following policy(ies)${refAseg} are now CANCELLED due to non-payment. ${firma} Please contact us to issue a new policy:` : `Estimado(a) ${destinatario}, de parte de ${soc} le notificamos que venció el plazo legal y la(s) siguiente(s) póliza(s)${refAseg} se encuentra(n) CANCELADA(S) por falta de pago. ${firma} Contáctenos para emitir una póliza nueva:`
  };
  const linea = (p, i) => { const c = cobroDe(p), usd = p.moneda === 'USD' ? ` (${fmtMonto(c.monto * tcv, 'CRC')})` : '';
    const cred = c.credito > 0 ? (en ? ` (receipt ${fmtMonto(c.bruto, p.moneda)} − credit ${fmtMonto(c.credito, p.moneda)}${c.situacion === 'ESTIMADO' ? '; estimated, subject to INS confirmation' : ''})`
      : ` (recibo ${fmtMonto(c.bruto, p.moneda)} − crédito ${fmtMonto(c.credito, p.moneda)}${c.situacion === 'ESTIMADO' ? '; estimado, sujeto a confirmación del INS' : ''})`) : ''; return en ? `${i + 1}) Policy: ${p.numero_poliza} (${asegNombre(p.aseguradora_id)}) | Amount: ${fmtMonto(c.monto, p.moneda)}${usd}${cred} | Due: ${fmtFecha(c.venc)} | Final payment date: ${fmtFecha(c.limite)}` : `${i + 1}) Póliza: ${p.numero_poliza} (${asegNombre(p.aseguradora_id)}) | Monto: ${fmtMonto(c.monto, p.moneda)}${usd}${cred} | Vencimiento: ${fmtFecha(c.venc)} | Último día para pagar: ${fmtFecha(c.limite)}`; };
  // a31: una póliza por Deducción no se cancela sola: su aviso de vencida no habla de rehabilitar en 30 días.
  const ded = tipo === 'VENCIDA' ? pols.filter(esPolizaDeduccion) : [];
  const resto = pols.filter(p => !ded.includes(p));
  const txtDed = en ? `our records do not yet show the payroll deduction payment for the following policy(ies)${refAseg}. Please check your pay slip to confirm the deduction was applied; if it was not, contact us to bring your payments up to date:`
    : `aún no registramos el pago por deducción de la(s) siguiente(s) póliza(s)${refAseg}. Le agradecemos revisar en su comprobante de salario que el rebajo se haya aplicado; si no se aplicó, contáctenos para ponerse al día:`;
  const L = resto.map(linea).join('\n'), LD = ded.map((p, i) => linea(p, resto.length + i)).join('\n');
  const cuerpo = !ded.length ? `${H[tipo]}\n\n${L}`
    : resto.length ? `${H[tipo]}\n\n${L}\n\n${en ? 'Also, ' : 'Además, '}${txtDed}\n\n${LD}`
    : `${en ? `Hello ${destinatario}, greetings from ${soc}. ${firma} We inform you that ` : `Estimado(a) ${destinatario}, le saludamos de ${soc}. ${firma} Le informamos que `}${txtDed}\n\n${LD}`;
  const bancos = tipo === 'CANCELADA' ? '' : [...new Set(pols.map(p => p.aseguradora_id))].map(a => bloqueMediosPago(a, dueno, en)).join('\n');
  return `${cuerpo}\n${bancos}`;
}
function polizasEtapa(tipo) {
  const hoy = getTodayISO(); const q = normalizeTextKey(F('notq'));
  return polVisibles().filter(p => {
    const l = calcularCicloVida(p, hoy);
    if (l.code !== tipo) return false;
    if (tipo === 'CANCELADA' && (p.cancelada_manual || diffDaysISO(cobroDe(p).venc, hoy) > 60)) return false;
    const c = clienteDe(p), nv = F('notVer', 'TODOS');
    if (nv === 'SI' && !contactoOk(c)) return false;
    if (nv === 'NO' && contactoOk(c)) return false;
    return !q || normalizeTextKey(p.numero_poliza + ' ' + c.nombre + ' ' + (c.nombre_contacto || '')).includes(q);
  }).sort((a, b) => String(cobroDe(a).venc).localeCompare(String(cobroDe(b).venc)));
}

// §4.3: WhatsApp Web siempre en pestaña externa dedicada; Escritorio sin redirecciones asíncronas y respetando el largo de URL.
const WA_MAX_URL = { WEB: 6000, APP: 1800 };
function buildWaHref(phoneRaw, msg) {
  const tel = resolveDispatchPhone8(phoneRaw);
  if (!tel) return '';
  const ch = getWaChannel() === 'WEB' ? 'WEB' : 'APP';
  const base = ch === 'WEB' ? `https://web.whatsapp.com/send?phone=506${tel}` : `whatsapp://send?phone=506${tel}`;
  const full = `${base}&text=${encodeURIComponent(msg)}`;
  return full.length <= WA_MAX_URL[ch] ? full : base; // si excede el límite, abre el chat sin texto: el mensaje se copia con el botón "Copiar"
}
const waAnchorAttrs = () => getWaChannel() === 'WEB' ? 'target="_blank" rel="noopener noreferrer"' : '';
const waSinTexto = href => !!href && !href.includes('&text=');
function abrirEnlaceWA(href) {
  if (getWaChannel() === 'WEB') { const w = window.open(href, 'SmartSeguroWA'); return !!w; }
  try { let f = document.getElementById('wa-proto-frame'); if (!f) { f = document.createElement('iframe'); f.id = 'wa-proto-frame'; f.style.display = 'none'; document.body.appendChild(f); } f.src = href; return true; } catch (_) { return false; }
}
const enlaceMsg = (cli, canal, msg, asunto) => {
  if (!contactoOk(cli)) return '';
  if (canal === 'WhatsApp') return buildWaHref(cli.telefono, msg);
  const mailDest = resolveDispatchEmail(cli.correo);
  return mailDest ? `mailto:${encodeURIComponent(mailDest)}?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(msg)}` : '';
};

// v5.0.0-a20: asistentes reescritos. Antes: AppActivate('WhatsApp') traía WhatsApp al frente cada 5 s y pulsaba Enter
// sin parar (robaba el foco, podía enviar dos veces o escribir Enter en otra ventana). Ahora: no activa ninguna ventana;
// pulsa Enter UNA sola vez cuando WhatsApp Escritorio pasa al frente y espera a que el usuario vuelva al navegador.
const WA_PS_SCRIPT = [
  "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class SSW { [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); }'",
  "$ws = New-Object -ComObject WScript.Shell",
  "$ErrorActionPreference = 'SilentlyContinue'",
  "function Frente { $h = [SSW]::GetForegroundWindow(); $id = [uint32]0; [void][SSW]::GetWindowThreadProcessId($h, [ref]$id); $p = Get-Process -Id $id; return @{ h = $h; wa = ($p -and $p.ProcessName -like 'WhatsApp*') } }",
  "$listo = $true; $n = 0",
  "Write-Host 'Asistente activo. Deje esta ventana abierta y use el boton Enviar siguiente en SmartSeguro.' -ForegroundColor Green",
  "while ($true) {",
  "  $f = Frente",
  "  if ($f.wa -and $listo) {",
  "    Start-Sleep -Milliseconds __ESPERA__",
  "    $g = Frente",
  "    if ($g.wa -and $g.h -eq $f.h) { $ws.SendKeys('{ENTER}'); $n++; Write-Host ('Enter ' + $n + ' - ' + (Get-Date -Format 'HH:mm:ss')); $listo = $false }",
  "  } elseif (-not $f.wa) { $listo = $true }",
  "  Start-Sleep -Milliseconds 300",
  "}"
].join('\n');
function waPsCodificado(ms) {
  const txt = WA_PS_SCRIPT.replace('__ESPERA__', String(ms));
  let bin = ''; for (let i = 0; i < txt.length; i++) { const c = txt.charCodeAt(i); bin += String.fromCharCode(c & 255, c >> 8); } // UTF-16LE
  return btoa(bin);
}
function descargarAsistenteWin() {
  const espera = Math.max(1500, Math.min(6000, getWaDelayMs() - 2000));
  const bat = ['@echo off', 'title SmartSeguro CR - Enter automatico para WhatsApp Escritorio',
    'echo ======================================================================',
    'echo  SMARTSEGURO CR - ASISTENTE PARA WHATSAPP ESCRITORIO (WINDOWS)',
    'echo  1. Deje esta ventana abierta.',
    'echo  2. En SmartSeguro pulse "Enviar siguiente": se abre el chat con el mensaje.',
    `echo  3. Este asistente pulsa Enter una sola vez (espera ${(espera / 1000).toFixed(1)} s a que cargue el chat).`,
    'echo  4. Vuelva al navegador y pulse "Enviar siguiente" otra vez.',
    'echo  Cierre esta ventana al terminar.',
    'echo ======================================================================',
    `powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${waPsCodificado(espera)}`,
    'echo.', 'echo El asistente se detuvo. Si vio un error en rojo, tome una captura y enviela.', 'pause', ''].join('\r\n');
  descargarArchivoTexto('SmartSeguro_AutoEnviar_WA.bat', bat, 'application/octet-stream');
}
function descargarAsistenteMac() {
  const espera = (Math.max(1500, Math.min(6000, getWaDelayMs() - 2000)) / 1000).toFixed(1);
  const sh = `#!/bin/bash\necho "======================================================================"\necho " SMARTSEGURO CR - ASISTENTE PARA WHATSAPP ESCRITORIO (macOS)"\necho " Permiso requerido la 1ra vez: Ajustes > Privacidad > Accesibilidad"\necho " Pulsa Enter una sola vez cada vez que WhatsApp pasa al frente."\necho " Presione Ctrl+C o cierre esta ventana al finalizar."\necho "======================================================================"\nLISTO=1\nwhile true; do\n  FRONT=$(osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true' 2>/dev/null)\n  if [ "$FRONT" = "WhatsApp" ]; then\n    if [ "$LISTO" = "1" ]; then\n      sleep ${espera}\n      FRONT2=$(osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true' 2>/dev/null)\n      if [ "$FRONT2" = "WhatsApp" ]; then osascript -e 'tell application "System Events" to key code 36' 2>/dev/null; echo "Enter $(date +%H:%M:%S)"; LISTO=0; fi\n    fi\n  else\n    LISTO=1\n  fi\n  sleep 0.3\ndone\n`;
  descargarArchivoTexto('SmartSeguro_AutoEnviar_WA_Mac.command', sh, 'text/plain');
}
function exportarFilasXlsx(filas, hoja, nombre) {
  if (!filas.length) throw new Error('No hay filas seleccionadas para exportar.');
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), hoja.slice(0, 31));
  XLSX.writeFile(wb, nombre); toast(`Excel exportado: ${nombre}`);
  logActividad('EXPORTACION', `Exportó ${filas.length} fila(s) de ${hoja}`);
}
function descargarArchivoTexto(nombre, contenido, mime) {
  const blob = new Blob([contenido], { type: mime + ';charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
ACC['wa-dl-win'] = () => { descargarAsistenteWin(); toast('Asistente Windows descargado.', 'info'); };
ACC['wa-dl-mac'] = () => { descargarAsistenteMac(); toast('Asistente macOS descargado.', 'info'); };

let _waBatchTimer = null;
VISTAS.notificaciones = () => {
  const rama = F('rama', 'venc'), tipo = F('notTipo', 'PREVENTIVO'), hoy = getTodayISO();
  const vig = polVisibles().filter(p => calcularCicloVida(p, hoy).estado === 'Vigente' && !cobroDe(p).cubierto);
  const vHoy = vig.filter(p => viernesPrevio(cobroDe(p).venc) === hoy).length;
  const gHoy = vig.filter(p => viernesPrevio(cobroDe(p).limite) === hoy).length;
  const cHoy = polVisibles().filter(p => !p.cancelada_manual && !esPolizaDeduccion(p) && !cobroDe(p).cubierto && diffDaysISO(cobroDe(p).venc, hoy) === 31).length;
  const stTest = getSessionTest();

  const tabs = [['venc', '1. Pólizas en vencimiento'], ['com', '2. Comunicados generales (✨ IA)'], ['cumple', '3. Cumpleaños (✨ IA)'], ['log', '4. Bitácora de envíos']].map(([id, n]) => `<button data-act="rama" data-t="${id}" class="px-3.5 py-2 rounded-xl text-xs font-extrabold ${rama === id ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700 border border-slate-300'}">${n}</button>`).join('');
  let cuerpo = '';
  if (rama === 'venc') {
    const lista = aplicarOrden('notif', polizasEtapa(tipo), {
      poliza: p => p.numero_poliza, cliente: p => clienteDe(p).nombre || '', tel: p => clienteDe(p).telefono || '', mail: p => clienteDe(p).correo || '',
      ver: p => contactoOk(clienteDe(p)) ? 1 : 0, venc: p => cobroDe(p).venc || ''
    });
    const pg = paginar('notif', lista, 50), sel = ui.notifSel.size;
    const verificadasLista = lista.filter(p => contactoOk(clienteDe(p)));
    const allChecked = verificadasLista.length > 0 && verificadasLista.every(p => ui.notifSel.has(p.id));
    const samplePol = lista.find(p => ui.notifSel.has(p.id)) || lista[0];
    const sampleCli = samplePol ? clienteDe(samplePol) : { nombre: 'Asegurado Ejemplo' };
    const sampleMsg = samplePol && cobroListo() ? mensajeConsolidado(sampleCli, [samplePol], tipo) : '';

    cuerpo = `<div class="bg-white rounded-2xl border border-slate-200 shadow-sm">
      <div class="p-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100">
        <div class="flex flex-wrap gap-1.5">${NOTIF_TIPOS.map(([id, n]) => `<button data-act="not-tipo" data-t="${id}" class="px-3 py-1.5 rounded-lg text-[11px] font-bold ${tipo === id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'}">${n}</button>`).join('')}</div>
        <div class="flex flex-wrap gap-2">
          ${buscador('notq', 'Buscar póliza o asegurado...')}
          <select data-in="notVer" class="${SEL}"><option value="TODOS">Contacto: todos</option><option value="SI" ${F('notVer') === 'SI' ? 'selected' : ''}>Solo verificados</option><option value="NO" ${F('notVer') === 'NO' ? 'selected' : ''}>Sin verificar</option></select>
          <button data-act="not-enviar" data-c="WhatsApp" class="px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">📲 WhatsApp (${sel})</button>
          <button data-act="not-enviar" data-c="Correo" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">✉️ Correo (${sel})</button>
        </div>
      </div>
      ${sampleMsg ? `<div class="p-3 bg-slate-50 border-b border-slate-200 text-xs space-y-1"><div class="font-extrabold text-slate-700">👁️ Vista previa del mensaje — De parte del Intermediario (${escapeHtml(ownerNombre(samplePol.owner_id))}) • ${tipo === 'CANCELADA' ? 'Sin medios de pago por cancelación' : 'Incluye medios de pago completos'}:</div><pre class="p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] whitespace-pre-wrap font-sans max-h-32 overflow-y-auto">${escapeHtml(sampleMsg)}</pre></div>` : ''}
      <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">${thSort('notif', [`<input type="checkbox" data-act="not-todos" ${allChecked ? 'checked' : ''} title="Seleccionar verificados">`, { k: 'poliza', l: 'Aseguradora / Póliza' }, { k: 'cliente', l: 'Asegurado / Contacto / Remitente' }, { k: 'tel', l: 'Teléfono (8 díg.)' }, { k: 'mail', l: 'Correo Electrónico' }, { k: 'ver', l: '🛡️ Contacto' }, { k: 'venc', l: 'Vencimiento / EN' }])}
      <tbody class="divide-y divide-slate-100">
      ${pg.filas.map(p => {
        const c = clienteDe(p), av = asegVisual(p.aseguradora_id);
        return `<tr style="${av.rowStyle}">
          <td class="px-3 py-2.5"><input type="checkbox" data-act="not-sel" data-id="${p.id}" ${!contactoOk(c) ? 'disabled title="Verifica el contacto del asegurado para habilitar"' : (ui.notifSel.has(p.id) ? 'checked' : '')}></td>
          <td class="px-3 py-2.5">${asegLogoBadge(p.aseguradora_id)} <div class="font-mono font-bold mt-0.5">${escapeHtml(p.numero_poliza)}</div></td>
          <td class="px-3 py-2.5"><div class="font-bold">${escapeHtml(c.nombre || '')}</div>${c.nombre_contacto ? `<div class="text-[11px] text-slate-600">Contacto: ${escapeHtml(c.nombre_contacto)}</div>` : ''}<div class="text-[10px] font-semibold text-cyan-900">De parte de Intermediario: ${escapeHtml(ownerNombre(p.owner_id))}</div></td>
          <td class="px-3 py-2.5"><input data-act-change="not-cli-tel" data-cid="${c.id || ''}" value="${escapeHtml(c.telefono || '')}" placeholder="88888888" class="w-28 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs font-mono"></td>
          <td class="px-3 py-2.5"><input data-act-change="not-cli-mail" data-cid="${c.id || ''}" value="${escapeHtml(c.correo || '')}" placeholder="correo@dominio.cr" class="w-44 px-2 py-1 rounded-lg border border-slate-300 bg-white text-xs"></td>
          <td class="px-3 py-2.5 text-center"><input type="checkbox" data-act="not-cli-verif" data-cid="${c.id || ''}" ${contactoOk(c) ? 'checked' : ''} class="w-4 h-4 accent-emerald-600"></td>
          <td class="px-3 py-2.5 font-mono text-[11px]">${fmtFecha(cobroDe(p).venc)}<div class="mt-0.5"><label class="inline-flex items-center gap-1 font-sans text-[10px] font-bold"><input type="checkbox" data-act="pol-en" data-id="${p.id}" ${p.idioma_en ? 'checked' : ''}> EN</label></div></td>
        </tr>`;
      }).join('') || '<tr><td colspan="7" class="px-4 py-8 text-center text-slate-400">No hay pólizas en esta etapa.</td></tr>'}</tbody></table></div>${pg.nav}</div>`;
  } else if (rama === 'com') {
    const verifCount = cliVisibles().filter(contactoOk).length;
    cuerpo = `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 class="text-sm font-extrabold">📢 Comunicados generales — De parte de Intermediario: ${escapeHtml(S.perfil.nombre)} (solo 🛡️ Verificados: ${verifCount})</h2>
        </div>
        <button data-act="ai-redactar-com" class="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold">✨ Asistente IA — Redactar Comunicado</button>
      </div>
      <div class="grid md:grid-cols-2 gap-3">
        <div><label class="block text-xs font-bold mb-1">Asunto del comunicado</label><textarea data-in="comAsunto" data-txt="1" rows="2" placeholder="Escribe el asunto del comunicado con detalle..." class="${INPUT}">${escapeHtml(F('comAsunto'))}</textarea></div>
        <div><label class="block text-xs font-bold mb-1">Segmento</label><select data-in="comSeg" class="${INPUT}"><option value="TODA">Toda la cartera verificada</option>${[...new Set(S.polizas.map(p => p.ramo).filter(Boolean))].sort().map(r => `<option value="${escapeHtml(r)}" ${F('comSeg') === r ? 'selected' : ''}>Ramo: ${escapeHtml(r)}</option>`).join('')}</select></div>
      </div>
      <div><label class="block text-xs font-bold mb-1">Mensaje (usa {CONTACTO}, {CLIENTE}, {INTERMEDIARIO} y {SOCIEDAD})</label><textarea data-in="comCuerpo" data-txt="1" rows="4" class="${INPUT}">${escapeHtml(F('comCuerpo'))}</textarea></div>
      <div class="flex gap-2"><button data-act="com-enviar" data-c="WhatsApp" class="px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold">📲 Preparar WhatsApp (Verificados)</button><button data-act="com-enviar" data-c="Correo" class="px-4 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">✉️ Preparar correo (Verificados)</button></div></div>`;
  } else if (rama === 'log') {
    const nlQ = normalizeTextKey(F('nlQ')), nlCanal = F('nlCanal', 'TODOS');
    const polNum = id => (S.polizas.find(x => x.id === id) || {}).numero_poliza || '';
    const cliNom = id => (S.clientes.find(x => x.id === id) || {}).nombre || '';
    const fh = v => { try { return new Date(v).toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', hour12: false }); } catch (_) { return String(v || ''); } };
    let filas = (ui.notifLog || []).filter(r => (nlCanal === 'TODOS' || r.canal === nlCanal) && (!nlQ || normalizeTextKey(polNum(r.poliza_id) + ' ' + cliNom(r.cliente_id) + ' ' + (r.tipo || '') + ' ' + (r.destino || '')).includes(nlQ)));
    filas = aplicarOrden('nlog', filas, { fecha: r => r.created_at || '', usuario: r => ownerNombre(r.usuario_id), poliza: r => polNum(r.poliza_id), cliente: r => cliNom(r.cliente_id), tipo: r => r.tipo || '', canal: r => r.canal || '', destino: r => r.destino || '' });
    const pgl = paginar('nlog', filas, 50);
    cuerpo = `<div class="bg-white rounded-2xl border border-slate-200 shadow-sm">
      <div class="p-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100"><div class="text-xs text-slate-600">Cada apertura de WhatsApp/Correo queda registrada con usuario emisor, destino y modo de prueba. <strong>"Abierto"</strong> significa que se abrió el enlace; la entrega final la confirma el canal, no el sistema.</div>
        <div class="flex gap-2">${buscador('nlQ', 'Buscar póliza, asegurado, tipo o destino...')}<select data-in="nlCanal" class="${SEL}"><option value="TODOS">Todos los canales</option><option value="WhatsApp" ${nlCanal === 'WhatsApp' ? 'selected' : ''}>WhatsApp</option><option value="Correo" ${nlCanal === 'Correo' ? 'selected' : ''}>Correo</option></select><button data-act="notlog-recargar" class="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-extrabold">🔄 Recargar</button></div></div>
      <div class="overflow-x-auto tabla-scroll"><table class="w-full text-left text-xs">${thSort('nlog', [{ k: 'fecha', l: 'Fecha y hora' }, { k: 'usuario', l: 'Emitido por' }, { k: 'poliza', l: 'Póliza' }, { k: 'cliente', l: 'Asegurado' }, { k: 'tipo', l: 'Tipo' }, { k: 'canal', l: 'Canal' }, { k: 'destino', l: 'Destino' }, 'Estado'])}<tbody class="divide-y divide-slate-100">
      ${pgl.filas.map(r => `<tr class="hover:bg-slate-50"><td class="px-3 py-2 font-mono text-[11px]">${escapeHtml(fh(r.created_at))}</td><td class="px-3 py-2">${escapeHtml(ownerNombre(r.usuario_id))}</td><td class="px-3 py-2 font-mono">${escapeHtml(polNum(r.poliza_id) || '—')}</td><td class="px-3 py-2">${escapeHtml(cliNom(r.cliente_id) || '—')}</td><td class="px-3 py-2">${escapeHtml(r.tipo)}</td><td class="px-3 py-2">${escapeHtml(r.canal)}</td><td class="px-3 py-2 font-mono text-[11px]">${escapeHtml(r.destino || '—')}</td><td class="px-3 py-2"><span class="px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold">${escapeHtml(r.estado)}</span>${r.modo_prueba ? ' <span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">PRUEBA</span>' : ''}</td></tr>`).join('') || `<tr><td colspan="8" class="px-4 py-8 text-center text-slate-400">${ui.notifLog ? 'Sin envíos registrados con este filtro.' : 'Abriendo bitácora…'}</td></tr>`}
      </tbody></table></div>${pgl.nav}</div>`;
  } else {
    const { mes } = mesAnio();
    const lista = cliVisibles().filter(c => contactoOk(c) && c.fecha_nacimiento && isPersonaFisica(c.cedula, c.nombre) && c.fecha_nacimiento.slice(5, 7) === mes);
    cuerpo = `<div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="text-sm font-extrabold">🎂 Felicitaciones de cumpleaños — De parte de Intermediario: ${escapeHtml(S.perfil.nombre)} (contactos 🛡️ Verificados)</h2>
        <div class="flex gap-2">
          <button data-act="ai-redactar-cumple" class="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold">✨ Asistente IA — Redactar Saludo</button>
          <select data-in="mes" class="${SEL}">${MESES.map(([v, n]) => `<option value="${v}" ${mes === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
        </div>
      </div>
      <div><label class="block text-xs font-bold mb-1">Mensaje</label><textarea data-in="cumpleTxt" data-txt="1" rows="3" class="${INPUT}">${escapeHtml(F('cumpleTxt', CUMPLE_DEF))}</textarea></div>
      <div class="grid md:grid-cols-2 gap-2">${lista.map(c => {
        const dest = c.nombre_contacto || c.nombre;
        const txt = F('cumpleTxt', CUMPLE_DEF).replace(/\{CONTACTO\}/g, dest).replace(/\{CLIENTE\}/g, c.nombre).replace(/\{INTERMEDIARIO\}/g, S.perfil.nombre).replace(/\{SOCIEDAD\}/g, S.sociedad ? S.sociedad.nombre : '');
        const href = buildWaHref(c.telefono, txt);
        return `<div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between text-xs"><div><div class="font-bold">${escapeHtml(dest)}</div><div class="font-mono text-[11px] text-slate-600">${fmtFecha(c.fecha_nacimiento)} • ${escapeHtml(c.telefono || 'sin teléfono')}</div></div>${href ? `<a ${waAnchorAttrs()} href="${escapeHtml(href)}" data-act="not-registrar" data-cid="${c.id}" data-ids="" data-tipo="CUMPLEAÑOS" data-canal="WhatsApp" class="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold">📲 Felicitar</a>` : ''}</div>`;
      }).join('') || '<div class="text-xs text-slate-400">Sin contactos verificados con cumpleaños este mes.</div>'}</div></div>`;
  }

  return `<div class="space-y-4">
    ${cabecera('Centro de Notificaciones Verificadas (🛡️) y Asistente IA', `Remitente: <strong>Intermediario ${escapeHtml(S.perfil.nombre)}</strong> • Envío exclusivo a contactos verificados + alerta matutina 7:00 a.m.`, `${btnAyuda('whatsapp')}${selAgente()}`)}
    <div class="p-3.5 rounded-2xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3 text-xs">
      <div class="space-y-1">
        <div class="font-black text-cyan-300">🕖 Alerta Consolidada Matutina (7:00 a.m.) — Exclusiva al Correo del Intermediario (${escapeHtml(S.perfil.correo || '')})</div>
        <div>Hoy: <strong>${vHoy}</strong> por vencer (viernes previo), <strong>${gHoy}</strong> en último día de pago y <strong>${cHoy}</strong> en cancelación total (&gt;30 días).</div>
        <label class="inline-flex items-center gap-2 font-bold text-cyan-100 cursor-pointer pt-0.5"><input type="checkbox" data-act="toggle-7am" ${stTest.alerta7am ? 'checked' : ''}> Activar aviso automático 7:00 a.m. al correo del Intermediario</label>
      </div>
      <div class="flex flex-wrap gap-2">
        <button data-act="not-resumen" class="px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-black">📧 Enviar Resumen 7:00 a.m.</button>
        <button data-act="wa-dl-win" class="px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold">🪟 .bat</button>
        <button data-act="wa-dl-mac" class="px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold">🍎 .command</button>
      </div>
    </div>
    <div class="flex flex-wrap gap-2">${tabs}</div>${cuerpo}</div>`;
};

ACC.rama = async el => { ui.f.rama = el.dataset.t; render(); if (el.dataset.t === 'log') { try { await cargarNotifLog(); } catch (e) { toast(errMsg(e), 'error'); } render(); } };
async function cargarNotifLog() { ui.notifLog = await q(sb.from('notificaciones_log').select('*').order('created_at', { ascending: false }).limit(500)); }
ACC['notlog-recargar'] = () => conTarea('notlog', cargarNotifLog);
ACC['not-tipo'] = el => { ui.f.notTipo = el.dataset.t; ui.notifSel = new Set(); ui.pagina = {}; render(); };
ACC['not-sel'] = el => { if (el.checked) ui.notifSel.add(el.dataset.id); else ui.notifSel.delete(el.dataset.id); render(); };
ACC['not-todos'] = el => { const l = polizasEtapa(F('notTipo', 'PREVENTIVO')).filter(p => contactoOk(clienteDe(p))); ui.notifSel = el.checked ? new Set(l.map(p => p.id)) : new Set(); render(); };
ACC['toggle-7am'] = el => { setSessionTest({ alerta7am: el.checked }); toast(el.checked ? 'Alerta 7:00 a.m. activada.' : 'Alerta 7:00 a.m. pausada.', 'info'); };
ACC['ai-redactar-com'] = () => {
  const soc = S.sociedad ? S.sociedad.nombre : 'SmartSeguro CR';
  ui.f.comAsunto = ui.f.comAsunto || `Información importante de sus pólizas — De parte del Intermediario ${S.perfil.nombre} (${soc})`;
  ui.f.comCuerpo = `Estimado(a) {CONTACTO}, le saludamos cordialmente de parte del Intermediario ${S.perfil.nombre} y de ${soc}. Queremos informarle que estamos a su entera disposición para revisar sus coberturas vigentes de {CLIENTE} y atender cualquier consulta de forma ágil y personalizada. ¡Gracias por su confianza!`;
  render(); toast('✨ Comunicado redactado por el Asistente IA.');
};
ACC['ai-redactar-cumple'] = () => {
  const soc = S.sociedad ? S.sociedad.nombre : 'SmartSeguro CR';
  ui.f.cumpleTxt = `Estimado(a) {CONTACTO}, de parte del Intermediario ${S.perfil.nombre} en ${soc} le enviamos un caluroso saludo en el día de su cumpleaños, deseándole salud, alegría y prosperidad junto a sus seres queridos. ¡Muchas felicidades!`;
  render(); toast('✨ Saludo de cumpleaños redactado por el Asistente IA.');
};
CAMBIOS['not-cli-tel'] = async el => {
  const cid = el.dataset.cid; if (!cid) return;
  const tel = sanitizePhone8(el.value);
  if (el.value.trim() && !tel) throw new Error('El teléfono debe tener exactamente 8 dígitos válidos de Costa Rica.');
  await actualizarCliente(cid, { telefono: tel || null });
  toast('Teléfono real guardado en Supabase.', 'info');
};
CAMBIOS['not-cli-mail'] = async el => {
  const cid = el.dataset.cid; if (!cid) return;
  const mail = el.value.trim();
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new Error('Formato de correo inválido.');
  await actualizarCliente(cid, { correo: mail || null });
  toast('Correo real guardado en Supabase.', 'info');
};
ACC['not-cli-verif'] = async el => {
  const cid = el.dataset.cid; if (!cid) return;
  await actualizarCliente(cid, { contacto_verificado: el.checked });
  if (!el.checked) S.polizas.filter(p => p.cliente_id === cid).forEach(p => ui.notifSel.delete(p.id));
  render();
  toast(el.checked ? 'Contacto marcado como 🛡️ Verificado.' : 'Marca de verificación retirada.', 'info');
};

// v5.0.0-a20: el envío en bloque recuerda por dónde iba (en este navegador) y sigue desde ahí.
// WhatsApp Escritorio: Chrome no deja abrir enlaces whatsapp:// sin un clic del usuario (el envío con temporizador abría
// solo el primero y registraba los demás como enviados). Por eso en Escritorio se avanza con «Enviar siguiente».
const waHash = txt => { let h = 5381; for (let i = 0; i < txt.length; i++) h = ((h * 33) ^ txt.charCodeAt(i)) >>> 0; return h.toString(36); };
function waColaClave(c) { return 'ss_wa_cola_' + waHash([S.perfil && S.perfil.id, c.canal, c.tipo, ...c.tarjetas.map(t => (t.cli.id || '') + ':' + t.ids.join('.'))].join('|')); }
function waColaCargar(c) { try { const r = JSON.parse(localStorage.getItem(waColaClave(c)) || 'null'); if (r && Date.now() - r.t < 7 * 864e5) return new Set(r.enviados || []); } catch (_) {} return new Set(); }
function waColaGuardar(c) { try { localStorage.setItem(waColaClave(c), JSON.stringify({ t: Date.now(), enviados: [...c.enviados] })); } catch (_) {} }
const waClaveTarjeta = t => (t.cli.id || '') + ':' + t.ids.join('.');
function waPendientes(c) { return c.tarjetas.filter(t => t.href && !c.enviados.has(waClaveTarjeta(t))); }
function htmlDespacho() {
  const c = ui.despachoCola; if (!c) return '';
  const { tarjetas, canal, tipo } = c, validas = tarjetas.filter(t => t.href), pend = waPendientes(c), hechos = validas.length - pend.length;
  const web = getWaChannel() === 'WEB', pct = validas.length ? Math.round(hechos / validas.length * 100) : 0;
  const sig = pend[0];
  return `<div class="space-y-3 text-xs">
    ${canal === 'WhatsApp' && validas.length > 0 ? `<div class="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 space-y-2">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="font-extrabold text-emerald-950">⚡ Envío en bloque: ${hechos} de ${validas.length} enviados${hechos && pend.length ? ' — continúa donde se detuvo' : ''}</div>
          <div class="text-[11px] text-emerald-800">${web
            ? `WhatsApp Web en una pestaña aparte (permita ventanas emergentes). Automático cada ${(getWaDelayMs() / 1000).toFixed(1)} s, o uno por uno con «Enviar siguiente».`
            : 'WhatsApp Escritorio: pulse «Enviar siguiente» una vez por mensaje. Con el asistente .bat abierto, el Enter se pulsa solo; luego vuelva aquí y pulse de nuevo.'}</div>
        </div>
        <div class="flex flex-wrap gap-2">
          ${sig ? `<button type="button" data-act="wa-siguiente" class="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-extrabold">📲 Enviar siguiente (${hechos + 1} de ${validas.length})</button>` : '<span class="px-3 py-2 rounded-xl bg-emerald-100 text-emerald-900 font-extrabold">✅ Bloque terminado</span>'}
          ${web && sig ? `<button type="button" data-act="wa-batch-start" class="px-3.5 py-2 rounded-xl bg-emerald-600 text-white font-bold">⚡ Automático</button><button type="button" data-act="wa-batch-stop" class="px-3.5 py-2 rounded-xl bg-rose-100 text-rose-800 font-bold">⏹ Detener</button>` : ''}
          ${hechos ? '<button type="button" data-act="wa-reiniciar" class="px-3 py-2 rounded-xl bg-slate-100 border border-slate-300 font-bold">↺ Empezar de nuevo</button>' : ''}
        </div>
      </div>
      <div class="w-full bg-emerald-200 rounded-full h-2 overflow-hidden"><div id="wa-batch-bar" class="bg-emerald-700 h-2 transition-all" style="width:${pct}%"></div></div>
      <div id="wa-batch-status" class="text-[11px] font-bold text-emerald-900">${sig ? `Siguiente: ${escapeHtml(sig.cli.nombre_contacto || sig.cli.nombre)}` : 'Todos los mensajes del bloque se abrieron. Revise en WhatsApp que salieron.'}</div>
    </div>` : ''}
    ${tarjetas.map((t, i) => { const env = c.enviados.has(waClaveTarjeta(t)); return `<div class="p-3.5 rounded-xl border ${env ? 'border-emerald-300 bg-emerald-50/40' : t.dup ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200'} space-y-2"><div class="flex flex-wrap items-center justify-between gap-2"><div><span class="font-extrabold">${escapeHtml(t.cli.nombre_contacto || t.cli.nombre)}</span> <span class="ml-2 px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold text-[10px]">${t.ids.length} póliza(s)</span>${env ? ' <span class="ml-1 px-2 py-0.5 rounded bg-emerald-600 text-white font-bold text-[10px]">✔ Abierto</span>' : ''}</div>
    <span class="flex flex-wrap items-center gap-1.5">${t.href ? `${canal === 'WhatsApp' && waSinTexto(t.href) ? '<span class="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">Mensaje largo: se abre el chat sin texto, usa Copiar</span>' : ''}<button type="button" data-act="msg-copiar" data-i="${i}" class="px-2.5 py-1.5 rounded-lg bg-slate-100 border border-slate-300 font-bold">📋 Copiar mensaje</button><a ${canal === 'Correo' || getWaChannel() === 'WEB' ? 'target="_blank" rel="noopener noreferrer"' : ''} href="${escapeHtml(t.href)}" data-act="not-registrar" data-i="${i}" data-cid="${t.cli.id || ''}" data-ids="${t.ids.join(',')}" data-tipo="${tipo}" data-canal="${canal}" class="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-extrabold">Abrir ${canal} y registrar</a>` : `<span class="text-rose-600 font-bold">Sin ${canal === 'WhatsApp' ? 'teléfono' : 'correo'}</span>`}</span></div><pre class="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] whitespace-pre-wrap font-sans">${escapeHtml(t.msg)}</pre></div>`; }).join('')}
  </div>`;
}
function pintarDespacho() { if (ui.modal && ui.despachoCola) { ui.modal.html = htmlDespacho(); renderModal(); } }
function modalDespacho(tarjetas, canal, tipo) {
  clearInterval(_waBatchTimer);
  ui.despachoCola = { tarjetas, canal, tipo, activo: false };
  ui.despachoCola.enviados = waColaCargar(ui.despachoCola);
  const hechos = tarjetas.filter(t => t.href && ui.despachoCola.enviados.has(waClaveTarjeta(t))).length;
  abrirModal(`Despacho Directo (${canal} • Remitente: Intermediario ${S.perfil.nombre} • ${tarjetas.length} cliente(s))`, htmlDespacho(), 'max-w-3xl');
  if (hechos) toast(`Este bloque ya tenía ${hechos} mensaje(s) abiertos en este navegador: sigue con el siguiente.`, 'info');
}
async function registrarBitacoraIds(ids, tipo, canal, cli) {
  const sello = `${fmtFecha(getTodayISO())} ${getCostaRicaTime24()}`, st = getSessionTest();
  const filas = [];
  for (const id of ids) {
    if (!id) continue;
    const p = S.polizas.find(x => x.id === id);
    if (p) {
      await actualizarPoliza(id, { notificaciones: [{ fecha: sello, tipo, canal, usuario: S.perfil.nombre }].concat(p.notificaciones || []).slice(0, 30) });
      filas.push({ sociedad_id: p.sociedad_id, poliza_id: p.id, cliente_id: p.cliente_id, owner_id: p.owner_id });
    }
  }
  if (!filas.length && cli) filas.push({ sociedad_id: cli.sociedad_id, poliza_id: null, cliente_id: cli.id, owner_id: cli.owner_id });
  if (!filas.length) return;
  const destino = cli ? (canal === 'WhatsApp' ? resolveDispatchPhone8(cli.telefono) : resolveDispatchEmail(cli.correo)) : null;
  try {
    await q(sb.from('notificaciones_log').insert(filas.map(f => ({ ...f, usuario_id: S.perfil.id, tipo, canal, destino: destino || null, estado: 'ABIERTO', modo_prueba: !!st.activo }))));
  } catch (e) { toast('El aviso se abrió, pero no se pudo guardar en la bitácora: ' + errMsg(e), 'error'); }
  logActividad('AVISOS', `Envió ${filas.length} aviso(s) por ${canal} (${tipo})`);
}
ACC['msg-copiar'] = async el => {
  const t = ui.despachoCola && ui.despachoCola.tarjetas[Number(el.dataset.i)]; if (!t) return;
  try { await navigator.clipboard.writeText(t.msg); toast('Mensaje copiado al portapapeles.', 'info'); } catch (_) { throw new Error('No se pudo copiar automáticamente: selecciona el texto de la vista previa.'); }
};

// Abre el siguiente pendiente (cada clic = un mensaje), lo registra en la bitácora y lo marca como abierto.
async function waEnviarSiguiente() {
  const c = ui.despachoCola; if (!c) return false;
  const t = waPendientes(c)[0]; if (!t) { pintarDespacho(); return false; }
  if (!abrirEnlaceWA(t.href)) {
    clearInterval(_waBatchTimer); c.activo = false;
    toast('El navegador bloqueó la apertura de WhatsApp: permita ventanas emergentes para este sitio.', 'error'); pintarDespacho(); return false;
  }
  c.enviados.add(waClaveTarjeta(t)); waColaGuardar(c);
  pintarDespacho();
  await registrarBitacoraIds(t.ids, c.tipo, c.canal, t.cli);
  return true;
}
ACC['wa-siguiente'] = () => waEnviarSiguiente();
// Automático solo para WhatsApp Web (pestaña con nombre fijo). Sigue desde el primer pendiente.
ACC['wa-batch-start'] = async () => {
  const c = ui.despachoCola; if (!c) return;
  if (getWaChannel() !== 'WEB') throw new Error('En WhatsApp Escritorio el navegador exige un clic por mensaje: use «Enviar siguiente».');
  clearInterval(_waBatchTimer); c.activo = true;
  const paso = async () => {
    if (!c.activo || !waPendientes(c).length) { clearInterval(_waBatchTimer); c.activo = false; pintarDespacho(); if (!waPendientes(c).length) toast('Envío en bloque terminado.'); return; }
    if (!(await waEnviarSiguiente())) { clearInterval(_waBatchTimer); c.activo = false; }
  };
  await paso();
  if (c.activo) _waBatchTimer = setInterval(paso, getWaDelayMs());
};
ACC['wa-batch-stop'] = () => { clearInterval(_waBatchTimer); if (ui.despachoCola) { ui.despachoCola.activo = false; toast('Detenido. Al volver a abrir este bloque sigue desde el siguiente pendiente.', 'info'); } };
ACC['wa-reiniciar'] = () => { const c = ui.despachoCola; if (!c) return; clearInterval(_waBatchTimer); c.activo = false; c.enviados = new Set(); waColaGuardar(c); pintarDespacho(); };

ACC['not-enviar'] = el => {
  exigirCobroListo();
  const tipo = F('notTipo', 'PREVENTIVO'), canal = el.dataset.c; if (!ui.notifSel.size) throw new Error('Selecciona al menos una póliza con contacto verificado (🛡️).');
  const porCli = new Map();
  [...ui.notifSel].forEach(id => {
    const p = S.polizas.find(x => x.id === id);
    if (p && contactoOk(clienteDe(p)) && !cobroDe(p).cubierto) { if (!porCli.has(p.cliente_id)) porCli.set(p.cliente_id, []); porCli.get(p.cliente_id).push(p); }
  });
  if (!porCli.size) throw new Error('Solo se envían mensajes a asegurados con contacto 🛡️ verificado.');
  const tarjetas = [...porCli.entries()].map(([cid, pols]) => {
    const cli = S.clientes.find(c => c.id === cid), msg = mensajeConsolidado(cli, pols, tipo);
    return { cli, ids: pols.map(p => p.id), msg, dup: pols.some(p => (p.notificaciones || []).some(h => h.tipo === tipo)), href: enlaceMsg(cli, canal, msg, `Aviso de póliza(s) — De parte de Intermediario ${S.perfil.nombre} (${S.sociedad ? S.sociedad.nombre : ''})`) };
  });
  modalDespacho(tarjetas, canal, tipo);
};
ACC['not-registrar'] = async el => {
  const c = ui.despachoCola, t = c && el.dataset.i !== undefined ? c.tarjetas[Number(el.dataset.i)] : null;
  if (t && c.enviados) { c.enviados.add(waClaveTarjeta(t)); waColaGuardar(c); setTimeout(pintarDespacho, 400); } // se repinta después: el enlace debe abrirse antes
  await registrarBitacoraIds((el.dataset.ids || '').split(','), el.dataset.tipo, el.dataset.canal, S.clientes.find(c => c.id === el.dataset.cid)); toast('Aviso registrado en bitácora.', 'info'); };
ACC['com-enviar'] = el => {
  const canal = el.dataset.c, cuerpo = F('comCuerpo'), asunto = F('comAsunto') || `Comunicado — Intermediario ${S.perfil.nombre}`, seg = F('comSeg', 'TODA'); if (!cuerpo.trim()) throw new Error('Escribe el mensaje.');
  const ids = new Set(polVisibles().filter(p => calcularCicloVida(p).estado === 'Vigente' && (seg === 'TODA' || p.ramo === seg)).map(p => p.cliente_id));
  const tarjetas = [...ids].map(cid => S.clientes.find(c => c.id === cid && contactoOk(c))).filter(Boolean).map(cli => {
    const dest = cli.nombre_contacto || cli.nombre;
    const msg = cuerpo.replace(/\{CONTACTO\}/g, dest).replace(/\{CLIENTE\}/g, cli.nombre).replace(/\{INTERMEDIARIO\}/g, S.perfil.nombre).replace(/\{SOCIEDAD\}/g, S.sociedad ? S.sociedad.nombre : '');
    return { cli, ids: [], msg, dup: false, href: enlaceMsg(cli, canal, msg, asunto) };
  });
  if (!tarjetas.length) throw new Error('No hay asegurados verificados (🛡️) en ese segmento.');
  modalDespacho(tarjetas.slice(0, 100), canal, 'COMUNICADO');
};
ACC['not-resumen'] = () => {
  exigirCobroListo();
  const hoy = getTodayISO(), vig = polVisibles().filter(p => calcularCicloVida(p).estado === 'Vigente' && !cobroDe(p).cubierto);
  const v = vig.filter(p => viernesPrevio(cobroDe(p).venc) === hoy);
  const g = vig.filter(p => viernesPrevio(cobroDe(p).limite) === hoy);
  const canc = polVisibles().filter(p => !p.cancelada_manual && !esPolizaDeduccion(p) && !cobroDe(p).cubierto && diffDaysISO(cobroDe(p).venc, hoy) === 31);
  const cuerpo = [
    `Resumen consolidado matutino (7:00 a.m.) — ${fmtFecha(hoy)}`,
    `Intermediario: ${S.perfil.nombre}`,
    `\n1. PÓLIZAS CON VENCIMIENTO HOY (incluye regla viernes previo): ${v.length}`,
    ...v.map(p => `• ${asegVisual(p.aseguradora_id).corto} ${p.numero_poliza} | ${clienteDe(p).nombre || ''} | Vence: ${fmtFecha(cobroDe(p).venc)} | ${fmtMonto(cobroDe(p).monto, p.moneda)}`),
    `\n2. PÓLIZAS EN ÚLTIMO DÍA DE FECHA LÍMITE HOY: ${g.length}`,
    ...g.map(p => `• ${asegVisual(p.aseguradora_id).corto} ${p.numero_poliza} | ${clienteDe(p).nombre || ''} | Límite: ${fmtFecha(cobroDe(p).limite)} | ${fmtMonto(cobroDe(p).monto, p.moneda)}`),
    `\n3. PÓLIZAS QUE PASAN A CANCELACIÓN TOTAL (>30 DÍAS SIN PAGO): ${canc.length}`,
    ...canc.map(p => `• ${asegVisual(p.aseguradora_id).corto} ${p.numero_poliza} | ${clienteDe(p).nombre || ''} | Venció: ${fmtFecha(cobroDe(p).venc)}`)
  ].join('\n');
  const correoInter = String(S.perfil.correo || '').trim();
  abrirModal('Alerta Consolidada 7:00 a.m. — Exclusiva Correo Intermediario', `<div class="space-y-3 text-xs"><pre class="p-3 rounded-xl bg-slate-50 border border-slate-200 whitespace-pre-wrap font-sans">${escapeHtml(cuerpo)}</pre><div class="flex justify-end gap-2"><button data-act="cerrar-modal" class="px-4 py-2 rounded-xl border border-slate-300 font-semibold">Cerrar</button><a href="mailto:${encodeURIComponent(correoInter)}?subject=${encodeURIComponent('Resumen 7:00 a.m. SmartSeguro CR (' + fmtFecha(hoy) + ')')}&body=${encodeURIComponent(cuerpo)}" class="px-4 py-2 rounded-xl bg-emerald-700 text-white font-extrabold">Enviar al Correo del Intermediario (${escapeHtml(correoInter)})</a></div></div>`, 'max-w-2xl');
};

