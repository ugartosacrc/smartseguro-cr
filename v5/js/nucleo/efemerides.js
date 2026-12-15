// =========================================================================
// EFEMÉRIDES DE COSTA RICA PARA EL ENCABEZADO (a23)
// Un dibujo propio por fecha, mismo estilo de las ilustraciones mensuales (viewBox 600x120, lado derecho).
// Tonos: 'festivo' (colores vivos), 'cultural' (concientización) y 'sobrio' (conmemoración: fondo oscuro, sin colores vivos).
// fuente: 'OSCAR' = fecha de su calendario; 'PROPUESTA' = sugerida por Claude, pendiente de que Oscar la confirme o la quite.
// Las fechas que se mueven cada año llevan `calc(año)` y devuelven 'MM-DD'.
// =========================================================================
function easterSundayDate(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31), dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, mes - 1, dia));
}
function _efMD(dt) { return String(dt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(dt.getUTCDate()).padStart(2, '0'); }
function _efDesdePascua(year, dias) { const d = easterSundayDate(year); d.setUTCDate(d.getUTCDate() + dias); return _efMD(d); }
// n-ésimo domingo de un mes (CR: Día del Padre = tercer domingo de junio)
function _efNesimoDomingo(year, mes, n) {
  const d = new Date(Date.UTC(year, mes - 1, 1)); const desp = (7 - d.getUTCDay()) % 7;
  return _efMD(new Date(Date.UTC(year, mes - 1, 1 + desp + (n - 1) * 7)));
}

const EF_ESC = (cuerpo, op = '0.46') => `<svg class="absolute right-0 top-0 h-full w-[46%] min-w-[420px] pointer-events-none" style="opacity:${op}" viewBox="0 0 600 120" preserveAspectRatio="xMaxYMid slice" fill="none" stroke-linecap="round" stroke-linejoin="round">${cuerpo}</svg>`;
const EF_BG = {
  festivo: 'linear-gradient(110deg, #0b2545 0%, #7c2d12 52%, #b45309 100%)',
  cultural: 'linear-gradient(110deg, #0b2545 0%, #312e81 48%, #0f766e 100%)',
  sobrio: 'linear-gradient(110deg, #111827 0%, #1f2937 55%, #374151 100%)'
};

const EFEMERIDES_CR = [
  // ---------------------------- PRIMER TRIMESTRE (enero–marzo) ----------------------------
  { id: 'ano-nuevo', md: '01-01', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🎆 1 de enero • ¡Feliz Año Nuevo!',
    bg: 'linear-gradient(110deg, #0b2545 0%, #4c1d95 50%, #be185d 100%)',
    dibujo: `<circle cx="470" cy="60" r="34" stroke="#fde68a" stroke-width="4"/><path d="M470 29 v5 M470 87 v5 M432 60 h5 M503 60 h5" stroke="#fde68a" stroke-width="3"/><path d="M470 60 V38 M470 60 L486 70" stroke="#fef3c7" stroke-width="4"/><circle cx="470" cy="60" r="3.5" fill="#fde047"/><g stroke-width="3"><path d="M548 20 V6 M548 34 V48 M534 20 H520 M562 20 H576 M538 10 L530 2 M558 30 L566 38 M558 10 L566 2 M538 30 L530 38" stroke="#f472b6"/><path d="M386 92 V80 M386 104 V116 M374 92 H362 M398 92 H410 M378 84 L370 76 M394 100 L402 108 M394 84 L402 76 M378 100 L370 108" stroke="#22d3ee"/></g><circle cx="584" cy="90" r="4" fill="#fde047"/><circle cx="330" cy="40" r="3" fill="#a3e635"/><circle cx="352" cy="64" r="2.5" fill="#fde047"/><circle cx="560" cy="62" r="3" fill="#f472b6"/>` },

  { id: 'carmen-lyra', md: '01-15', tono: 'cultural', fuente: 'OSCAR',
    badge: '📖 15 de enero • Carmen Lyra y los cuentos de Costa Rica',
    bg: 'linear-gradient(110deg, #0b2545 0%, #7c2d12 55%, #ca8a04 100%)',
    dibujo: `<path d="M420 92 Q470 78 470 98 Q470 78 520 92 V50 Q470 36 470 56 Q470 36 420 50 Z" stroke="#fde68a" stroke-width="3" fill="#fef3c7" fill-opacity=".22"/><path d="M470 56 V98" stroke="#fde68a" stroke-width="3"/><path d="M432 58 Q448 54 458 60 M432 69 Q448 65 458 71 M482 60 Q494 54 508 58 M482 71 Q494 65 508 69" stroke="#fef3c7" stroke-width="2"/><ellipse cx="350" cy="86" rx="22" ry="16" stroke="#fdba74" stroke-width="3"/><circle cx="376" cy="68" r="9" stroke="#fdba74" stroke-width="3"/><path d="M383 66 L392 70 L383 72 M372 59 Q376 51 381 59 M338 80 Q329 70 340 65 M342 102 V111 M358 102 V111" stroke="#fdba74" stroke-width="3"/><path d="M556 100 Q572 60 590 28 Q584 62 566 96 Z" fill="#fef3c7" fill-opacity=".5" stroke="#fde68a" stroke-width="2"/><path d="M556 100 L551 113" stroke="#fde68a" stroke-width="2"/><circle cx="410" cy="26" r="3" fill="#fde047"/><circle cx="540" cy="30" r="2.5" fill="#fde047"/>` },

  { id: 'mujer', md: '03-08', tono: 'cultural', fuente: 'PROPUESTA',
    badge: '♀️ 8 de marzo • Día Internacional de la Mujer',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #6d28d9 50%, #be185d 100%)',
    dibujo: `<circle cx="470" cy="46" r="24" stroke="#f9a8d4" stroke-width="6"/><path d="M470 70 V108 M452 90 H488" stroke="#f9a8d4" stroke-width="6"/><g stroke="#fbcfe8" stroke-width="2"><circle cx="384" cy="84" r="9" fill="#f9a8d4" fill-opacity=".6"/><circle cx="402" cy="72" r="8" fill="#fda4af" fill-opacity=".6"/><circle cx="398" cy="94" r="8" fill="#f0abfc" fill-opacity=".6"/></g><path d="M384 93 V112 M402 80 V112 M398 102 V112" stroke="#86efac" stroke-width="3"/><path d="M552 70 C528 46 518 78 552 80 C586 82 576 46 552 70 Z M552 78 L536 110 M552 78 L568 110" stroke="#c4b5fd" stroke-width="4" fill="#c4b5fd" fill-opacity=".25"/>` },

  { id: 'agua', md: '03-22', tono: 'cultural', fuente: 'PROPUESTA',
    badge: '💧 22 de marzo • Día Mundial del Agua',
    bg: 'linear-gradient(110deg, #082f49 0%, #0369a1 50%, #0d9488 100%)',
    dibujo: `<path d="M470 8 C470 8 436 50 436 74 A34 34 0 0 0 504 74 C504 50 470 8 470 8 Z" fill="#67e8f9" fill-opacity=".4" stroke="#a5f3fc" stroke-width="4"/><path d="M452 78 Q456 92 470 94" stroke="#ecfeff" stroke-width="3"/><path d="M330 106 Q360 94 390 106 T450 106 T510 106 T570 106 T630 106" stroke="#a5f3fc" stroke-width="4"/><path d="M340 92 Q366 82 392 92 T444 92" stroke="#67e8f9" stroke-width="3"/><path d="M560 26 C560 26 550 38 550 44 A10 10 0 0 0 570 44 C570 38 560 26 560 26 Z" fill="#67e8f9" fill-opacity=".5" stroke="#a5f3fc" stroke-width="2"/><path d="M392 36 C392 36 386 44 386 48 A6 6 0 0 0 398 48 C398 44 392 36 392 36 Z" fill="#67e8f9" fill-opacity=".5" stroke="#a5f3fc" stroke-width="2"/>` },

  // Semana Santa (fechas que se mueven; feriados de ley)
  { id: 'jueves-santo', calc: y => _efDesdePascua(y, -3), tono: 'sobrio', fuente: 'OSCAR', feriado: true,
    badge: '🍷 Jueves Santo • Reflexión y recogimiento',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #2e1065 55%, #4c1d95 100%)',
    dibujo: `<path d="M450 34 H490 Q490 64 470 68 Q450 64 450 34 Z M470 68 V94 M452 98 H488" stroke="#e9d5ff" stroke-width="5"/><circle cx="470" cy="20" r="12" stroke="#fde68a" stroke-width="3" fill="#fde68a" fill-opacity=".25"/><path d="M470 14 V26 M464 20 H476" stroke="#fde68a" stroke-width="2"/><path d="M380 112 V86 M380 80 Q374 72 380 66 Q386 72 380 80 M540 112 V86 M540 80 Q534 72 540 66 Q546 72 540 80" stroke="#c4b5fd" stroke-width="3"/>` },

  { id: 'viernes-santo', calc: y => _efDesdePascua(y, -2), tono: 'sobrio', fuente: 'OSCAR', feriado: true,
    badge: '✝️ Viernes Santo • Día de recogimiento',
    bg: EF_BG.sobrio,
    dibujo: `<path d="M416 112 Q470 78 524 112" stroke="#9ca3af" stroke-width="3"/><path d="M470 22 V92 M448 44 H492" stroke="#e5e7eb" stroke-width="7"/><path d="M372 112 L394 94 L416 112 M524 112 L546 96 L568 112" stroke="#6b7280" stroke-width="3"/>` }
];

// Entradas con la fecha ya resuelta para un año (ordenadas).
function efemeridesDelAnio(year) {
  return EFEMERIDES_CR.map(e => ({ ...e, md: e.calc ? e.calc(year) : e.md }))
    .sort((a, b) => a.md.localeCompare(b.md));
}
// Efeméride de una fecha ISO (AAAA-MM-DD) o null. Solo el día exacto (decisión de Oscar).
function efemerideDelDia(iso) {
  const y = Number(String(iso).slice(0, 4)), md = String(iso).slice(5, 10);
  const e = efemeridesDelAnio(y).find(x => x.md === md);
  return e ? { id: e.id, tono: e.tono, badge: e.badge, bg: e.bg || EF_BG[e.tono], svg: EF_ESC(e.dibujo, e.tono === 'sobrio' ? '0.5' : '0.46') } : null;
}
