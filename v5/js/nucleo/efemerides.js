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

  { id: 'mujer', md: '03-08', tono: 'cultural', fuente: 'OSCAR',
    badge: '♀️ 8 de marzo • Día Internacional de la Mujer',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #6d28d9 50%, #be185d 100%)',
    dibujo: `<circle cx="470" cy="46" r="24" stroke="#f9a8d4" stroke-width="6"/><path d="M470 70 V108 M452 90 H488" stroke="#f9a8d4" stroke-width="6"/><g stroke="#fbcfe8" stroke-width="2"><circle cx="384" cy="84" r="9" fill="#f9a8d4" fill-opacity=".6"/><circle cx="402" cy="72" r="8" fill="#fda4af" fill-opacity=".6"/><circle cx="398" cy="94" r="8" fill="#f0abfc" fill-opacity=".6"/></g><path d="M384 93 V112 M402 80 V112 M398 102 V112" stroke="#86efac" stroke-width="3"/><path d="M552 70 C528 46 518 78 552 80 C586 82 576 46 552 70 Z M552 78 L536 110 M552 78 L568 110" stroke="#c4b5fd" stroke-width="4" fill="#c4b5fd" fill-opacity=".25"/>` },

  { id: 'agua', md: '03-22', tono: 'cultural', fuente: 'OSCAR',
    badge: '💧 22 de marzo • Día Mundial del Agua',
    bg: 'linear-gradient(110deg, #082f49 0%, #0369a1 50%, #0d9488 100%)',
    dibujo: `<path d="M470 8 C470 8 436 50 436 74 A34 34 0 0 0 504 74 C504 50 470 8 470 8 Z" fill="#67e8f9" fill-opacity=".4" stroke="#a5f3fc" stroke-width="4"/><path d="M452 78 Q456 92 470 94" stroke="#ecfeff" stroke-width="3"/><path d="M330 106 Q360 94 390 106 T450 106 T510 106 T570 106 T630 106" stroke="#a5f3fc" stroke-width="4"/><path d="M340 92 Q366 82 392 92 T444 92" stroke="#67e8f9" stroke-width="3"/><path d="M560 26 C560 26 550 38 550 44 A10 10 0 0 0 570 44 C570 38 560 26 560 26 Z" fill="#67e8f9" fill-opacity=".5" stroke="#a5f3fc" stroke-width="2"/><path d="M392 36 C392 36 386 44 386 48 A6 6 0 0 0 398 48 C398 44 392 36 392 36 Z" fill="#67e8f9" fill-opacity=".5" stroke="#a5f3fc" stroke-width="2"/>` },

  // Semana Santa (fechas que se mueven; feriados de ley)
  { id: 'jueves-santo', calc: y => _efDesdePascua(y, -3), tono: 'sobrio', fuente: 'OSCAR', feriado: true,
    nombre: 'Jueves Santo', badge: '🍷 Jueves Santo • Reflexión y recogimiento',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #2e1065 55%, #4c1d95 100%)',
    dibujo: `<path d="M450 34 H490 Q490 64 470 68 Q450 64 450 34 Z M470 68 V94 M452 98 H488" stroke="#e9d5ff" stroke-width="5"/><circle cx="470" cy="20" r="12" stroke="#fde68a" stroke-width="3" fill="#fde68a" fill-opacity=".25"/><path d="M470 14 V26 M464 20 H476" stroke="#fde68a" stroke-width="2"/><path d="M380 112 V86 M380 80 Q374 72 380 66 Q386 72 380 80 M540 112 V86 M540 80 Q534 72 540 66 Q546 72 540 80" stroke="#c4b5fd" stroke-width="3"/>` },

  { id: 'viernes-santo', calc: y => _efDesdePascua(y, -2), tono: 'sobrio', fuente: 'OSCAR', feriado: true,
    nombre: 'Viernes Santo', badge: '✝️ Viernes Santo • Día de recogimiento',
    bg: EF_BG.sobrio,
    dibujo: `<path d="M416 112 Q470 78 524 112" stroke="#9ca3af" stroke-width="3"/><path d="M470 22 V92 M448 44 H492" stroke="#e5e7eb" stroke-width="7"/><path d="M372 112 L394 94 L416 112 M524 112 L546 96 L568 112" stroke="#6b7280" stroke-width="3"/>` },

  { id: 'reyes', md: '01-06', tono: 'festivo', fuente: 'OSCAR',
    badge: '⭐ 6 de enero • Día de los Reyes Magos',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #4338ca 50%, #b45309 100%)',
    dibujo: `<path d="M470 10 L478 38 L508 38 L484 55 L493 84 L470 67 L447 84 L456 55 L432 38 L462 38 Z" stroke="#fde68a" stroke-width="3" fill="#fde047" fill-opacity=".4"/><path d="M470 84 V112" stroke="#fde68a" stroke-width="3" stroke-dasharray="3 5"/><path d="M346 104 L350 80 L362 92 L372 76 L382 92 L394 80 L398 104 Z" stroke="#fde68a" stroke-width="3" fill="#fde047" fill-opacity=".3"/><rect x="522" y="78" width="26" height="24" rx="2" stroke="#fbcfe8" stroke-width="3"/><path d="M535 78 V102 M522 90 H548" stroke="#fbcfe8" stroke-width="2"/><path d="M566 102 V86 Q566 76 580 76 Q594 76 594 86 V102 Z M566 90 H594" stroke="#a7f3d0" stroke-width="3"/><circle cx="410" cy="30" r="3" fill="#fde047"/><circle cx="556" cy="34" r="3" fill="#fde047"/>` },

  { id: 'justicia-social', md: '02-20', tono: 'cultural', fuente: 'OSCAR',
    badge: '⚖️ 20 de febrero • Día Mundial de la Justicia Social',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1e3a8a 50%, #0f766e 100%)',
    dibujo: `<path d="M470 20 V100 M446 106 H494 M418 36 H522" stroke="#e0f2fe" stroke-width="4"/><path d="M418 36 L400 72 M418 36 L436 72 M522 36 L504 72 M522 36 L540 72" stroke="#bae6fd" stroke-width="2.5"/><path d="M394 72 H442 Q418 92 394 72 Z M498 72 H546 Q522 92 498 72 Z" stroke="#7dd3fc" stroke-width="3" fill="#7dd3fc" fill-opacity=".3"/><circle cx="470" cy="18" r="5" fill="#fde047"/><path d="M350 100 H378 M356 108 H384" stroke="#5eead4" stroke-width="3"/>` },

  { id: 'guerra-1948', md: '03-12', tono: 'sobrio', fuente: 'OSCAR',
    badge: '🕯️ 12 de marzo • Inicio de la Guerra Civil de 1948',
    bg: EF_BG.sobrio,
    dibujo: `<path d="M440 12 V110" stroke="#d1d5db" stroke-width="4"/><path d="M440 44 H504 V76 H440 Z M440 54 H504 M440 66 H504" stroke="#9ca3af" stroke-width="3"/><path d="M528 70 H552 V108 H528 Z" stroke="#e5e7eb" stroke-width="3"/><path d="M540 50 Q530 60 540 68 Q550 60 540 50 Z" stroke="#fde68a" stroke-width="2.5" fill="#fde68a" fill-opacity=".4"/><path d="M342 104 Q372 76 414 62" stroke="#9ca3af" stroke-width="3"/><path d="M356 92 q2 -14 14 -14 q-2 14 -14 14 Z M372 80 q2 -14 14 -14 q-2 14 -14 14 Z M390 70 q2 -13 13 -13 q-2 13 -13 13 Z M364 90 q10 6 16 -4 q-8 -8 -16 4 Z M382 78 q10 6 16 -4 q-8 -8 -16 4 Z" stroke="#9ca3af" stroke-width="2.5"/>` },

  { id: 'san-jose-biblioteca', md: '03-19', tono: 'cultural', fuente: 'OSCAR',
    badge: '📚 19 de marzo • Día de San José y del Bibliotecólogo',
    bg: 'linear-gradient(110deg, #0b2545 0%, #7c2d12 50%, #a16207 100%)',
    dibujo: `<path d="M440 108 V58" stroke="#86efac" stroke-width="3"/><path d="M440 58 Q422 36 440 14 Q458 36 440 58 Z M440 58 Q412 54 406 34 Q430 36 440 58 Z M440 58 Q468 54 474 34 Q450 36 440 58 Z" stroke="#fef3c7" stroke-width="2.5" fill="#fef3c7" fill-opacity=".35"/><rect x="498" y="88" width="88" height="14" rx="2" stroke="#fde68a" stroke-width="3"/><rect x="508" y="72" width="70" height="14" rx="2" stroke="#fdba74" stroke-width="3"/><rect x="502" y="56" width="80" height="14" rx="2" stroke="#fde68a" stroke-width="3"/><path d="M350 106 L382 66" stroke="#fdba74" stroke-width="5"/><path d="M368 56 L398 70 L391 82 L361 68 Z" stroke="#fdba74" stroke-width="3" fill="#fdba74" fill-opacity=".3"/>` },

  { id: 'santa-rosa', md: '03-20', tono: 'sobrio', fuente: 'OSCAR',
    badge: '🏛️ 20 de marzo • Batalla de Santa Rosa (Campaña Nacional de 1856)',
    bg: 'linear-gradient(110deg, #1c1917 0%, #292524 55%, #44403c 100%)',
    dibujo: `<path d="M398 54 L470 24 L542 54" stroke="#d6d3d1" stroke-width="4"/><path d="M410 54 V100 H530 V54" stroke="#a8a29e" stroke-width="3"/><path d="M424 62 V100 M446 62 V100 M494 62 V100 M516 62 V100 M404 62 H536" stroke="#78716c" stroke-width="3"/><path d="M462 100 V74 H478 V100" stroke="#a8a29e" stroke-width="3"/><path d="M360 108 V82 M360 90 L346 76 M360 86 L376 72" stroke="#a8a29e" stroke-width="4"/><ellipse cx="360" cy="64" rx="34" ry="15" stroke="#a8a29e" stroke-width="3" fill="#78716c" fill-opacity=".3"/><path d="M330 108 H590" stroke="#57534e" stroke-width="3"/>` },

  { id: 'poesia-racial', md: '03-21', tono: 'cultural', fuente: 'OSCAR',
    badge: '🪶 21 de marzo • Contra la Discriminación Racial y Día Mundial de la Poesía',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #0e7490 50%, #4d7c0f 100%)',
    dibujo: `<g stroke-width="3"><circle cx="418" cy="62" r="24" stroke="#fda4af" fill="#fda4af" fill-opacity=".25"/><circle cx="450" cy="62" r="24" stroke="#fcd34d" fill="#fcd34d" fill-opacity=".25"/><circle cx="482" cy="62" r="24" stroke="#86efac" fill="#86efac" fill-opacity=".25"/><circle cx="514" cy="62" r="24" stroke="#93c5fd" fill="#93c5fd" fill-opacity=".25"/></g><path d="M562 14 Q600 36 574 90 Q560 58 562 14 Z" stroke="#fef3c7" stroke-width="3" fill="#fef3c7" fill-opacity=".3"/><path d="M574 90 L558 114 M568 40 L576 66" stroke="#fef3c7" stroke-width="2.5"/>` },

  { id: 'deporte', md: '03-30', tono: 'festivo', fuente: 'OSCAR',
    badge: '⚽ 30 de marzo • Día Nacional del Deporte',
    bg: 'linear-gradient(110deg, #0b2545 0%, #166534 52%, #ca8a04 100%)',
    dibujo: `<circle cx="450" cy="62" r="30" stroke="#f0fdf4" stroke-width="4"/><path d="M450 48 L463 58 L458 74 L442 74 L437 58 Z M450 48 V32 M463 58 L477 54 M458 74 L468 86 M442 74 L432 86 M437 58 L423 54" stroke="#f0fdf4" stroke-width="3"/><path d="M536 16 L552 50 M584 16 L568 50" stroke="#fde047" stroke-width="4"/><circle cx="560" cy="68" r="17" stroke="#fde047" stroke-width="4" fill="#fde047" fill-opacity=".3"/><path d="M560 58 L563 66 L571 66 L565 71 L567 79 L560 74 L553 79 L555 71 L549 66 L557 66 Z" fill="#fde047"/><path d="M340 100 H410 M346 109 H418" stroke="#86efac" stroke-width="3"/>` },

  // ---------------------------- SEGUNDO TRIMESTRE (abril–junio) ----------------------------
  { id: 'libro-infantil', md: '04-02', tono: 'cultural', fuente: 'OSCAR',
    badge: '📖 2 de abril • Día Internacional del Libro Infantil',
    bg: 'linear-gradient(110deg, #0b2545 0%, #7e22ce 50%, #f59e0b 100%)',
    dibujo: `<path d="M416 92 Q466 76 466 98 Q466 76 516 92 V48 Q466 32 466 54 Q466 32 416 48 Z" stroke="#fef3c7" stroke-width="3" fill="#fef3c7" fill-opacity=".22"/><path d="M466 54 V98" stroke="#fef3c7" stroke-width="3"/><path d="M430 56 Q446 52 456 58 M430 68 Q446 64 456 70" stroke="#fde68a" stroke-width="2"/><path d="M538 30 L588 18 L562 52 Z M538 30 L562 40 L562 52" stroke="#a5f3fc" stroke-width="3"/><path d="M366 40 L371 52 L384 52 L374 60 L378 72 L366 65 L354 72 L358 60 L348 52 L361 52 Z" stroke="#fde047" stroke-width="2.5" fill="#fde047" fill-opacity=".4"/><circle cx="400" cy="24" r="3" fill="#f9a8d4"/><circle cx="530" cy="96" r="3" fill="#a5f3fc"/>` },

  { id: 'salud-mundial', md: '04-07', tono: 'cultural', fuente: 'OSCAR',
    badge: '💙 7 de abril • Día Mundial de la Salud',
    bg: 'linear-gradient(110deg, #082f49 0%, #0e7490 50%, #0d9488 100%)',
    dibujo: `<path d="M470 98 C426 70 430 34 456 32 C466 32 470 42 470 42 C470 42 476 32 486 32 C512 34 514 70 470 98 Z" stroke="#a5f3fc" stroke-width="4" fill="#67e8f9" fill-opacity=".25"/><path d="M380 64 H436 L446 44 L460 84 L474 52 L482 64 H548" stroke="#ecfeff" stroke-width="3"/><path d="M566 20 V44 M554 32 H578" stroke="#a7f3d0" stroke-width="4"/><circle cx="366" cy="40" r="3" fill="#a5f3fc"/><circle cx="574" cy="92" r="3" fill="#a7f3d0"/>` },

  { id: 'sardinal', md: '04-10', tono: 'sobrio', fuente: 'OSCAR',
    badge: '🕯️ 10 de abril • Batalla de Sardinal',
    bg: EF_BG.sobrio,
    dibujo: `<path d="M406 12 V110" stroke="#d1d5db" stroke-width="4"/><path d="M406 20 H462 V54 H406 Z M406 28 H462 M406 46 H462 M406 36 H462" stroke="#9ca3af" stroke-width="3"/><circle cx="520" cy="64" r="32" stroke="#9ca3af" stroke-width="7" stroke-dasharray="9 6"/><path d="M520 54 V78 M508 66 H532" stroke="#e5e7eb" stroke-width="3"/><path d="M350 108 H590" stroke="#4b5563" stroke-width="3"/>` },

  { id: 'juan-santamaria', md: '04-11', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🔥 11 de abril • Día de Juan Santamaría y Batalla de Rivas',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1e3a8a 45%, #b91c1c 100%)',
    dibujo: `<path d="M470 112 V68" stroke="#fdba74" stroke-width="6"/><path d="M454 68 H486 L480 80 H460 Z" stroke="#fdba74" stroke-width="3" fill="#fdba74" fill-opacity=".3"/><path d="M470 10 Q448 34 458 54 Q464 46 470 52 Q476 46 482 54 Q494 32 470 10 Z" stroke="#fde047" stroke-width="3" fill="#f97316" fill-opacity=".55"/><g stroke-width="8"><path d="M522 24 Q556 16 592 24" stroke="#60a5fa"/><path d="M522 38 Q556 30 592 38" stroke="#f8fafc"/><path d="M522 52 Q556 44 592 52" stroke="#f87171"/><path d="M522 66 Q556 58 592 66" stroke="#f8fafc"/><path d="M522 80 Q556 72 592 80" stroke="#60a5fa"/></g><path d="M354 96 Q380 70 410 80" stroke="#fdba74" stroke-width="3"/>` },

  { id: 'aborigen', md: '04-19', tono: 'cultural', fuente: 'OSCAR',
    badge: '🗿 19 de abril • Día del Aborigen Costarricense',
    bg: 'linear-gradient(110deg, #14532d 0%, #78350f 52%, #b45309 100%)',
    dibujo: `<circle cx="396" cy="84" r="22" stroke="#d6d3d1" stroke-width="4" fill="#a8a29e" fill-opacity=".3"/><circle cx="450" cy="92" r="14" stroke="#d6d3d1" stroke-width="4" fill="#a8a29e" fill-opacity=".3"/><circle cx="504" cy="82" r="26" stroke="#d6d3d1" stroke-width="4" fill="#a8a29e" fill-opacity=".3"/><path d="M386 74 Q396 68 406 74 M494 70 Q504 62 516 70" stroke="#f5f5f4" stroke-width="2.5"/><path d="M566 110 Q566 70 546 48 M566 110 Q576 64 596 50 M566 110 Q564 60 570 34" stroke="#86efac" stroke-width="3"/><path d="M340 110 H540" stroke="#d6d3d1" stroke-width="3"/>` },

  { id: 'tierra', md: '04-22', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌎 22 de abril • Día de la Tierra',
    bg: 'linear-gradient(110deg, #052e16 0%, #0e7490 50%, #1d4ed8 100%)',
    dibujo: `<circle cx="470" cy="62" r="38" stroke="#bae6fd" stroke-width="4" fill="#38bdf8" fill-opacity=".3"/><path d="M470 24 V100 M432 62 H508" stroke="#bae6fd" stroke-width="1.5" stroke-opacity=".6"/><ellipse cx="470" cy="62" rx="16" ry="38" stroke="#bae6fd" stroke-width="1.5" stroke-opacity=".6"/><path d="M440 46 Q452 34 470 42 Q474 56 458 62 Q444 62 440 46 Z M478 66 Q498 58 504 72 Q496 94 482 90 Q474 80 478 66 Z" stroke="#86efac" stroke-width="3" fill="#4ade80" fill-opacity=".55"/><path d="M400 100 Q470 130 546 70" stroke="#e0f2fe" stroke-width="2.5" stroke-dasharray="4 6"/><circle cx="548" cy="66" r="5" fill="#fde68a"/>` },

  { id: 'libro-autor', md: '04-23', tono: 'cultural', fuente: 'OSCAR',
    badge: '✍️ 23 de abril • Día Internacional del Libro y del Derecho de Autor',
    bg: 'linear-gradient(110deg, #1c1917 0%, #7f1d1d 55%, #b45309 100%)',
    dibujo: `<rect x="408" y="88" width="124" height="16" rx="2" stroke="#fde68a" stroke-width="3"/><rect x="420" y="70" width="100" height="16" rx="2" stroke="#fdba74" stroke-width="3"/><rect x="412" y="52" width="114" height="16" rx="2" stroke="#fde68a" stroke-width="3"/><path d="M552 14 Q594 36 568 88 Q554 56 552 14 Z" stroke="#fef3c7" stroke-width="3" fill="#fef3c7" fill-opacity=".3"/><path d="M568 88 L552 112" stroke="#fef3c7" stroke-width="2.5"/><circle cx="356" cy="64" r="18" stroke="#fde68a" stroke-width="3"/><path d="M362 57 A9 9 0 1 0 362 71" stroke="#fde68a" stroke-width="3"/>` },

  { id: 'trabajadores', md: '05-01', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🛠️ 1 de mayo • Día Internacional de los Trabajadores',
    bg: 'linear-gradient(110deg, #0b2545 0%, #7c2d12 52%, #b91c1c 100%)',
    dibujo: `<circle cx="490" cy="62" r="26" stroke="#fde68a" stroke-width="10" stroke-dasharray="8 7.1"/><circle cx="490" cy="62" r="18" stroke="#fde68a" stroke-width="3"/><circle cx="490" cy="62" r="7" stroke="#fef3c7" stroke-width="3"/><path d="M552 106 L586 54" stroke="#fdba74" stroke-width="6"/><path d="M566 44 L598 64 L590 74 L558 54 Z" stroke="#fdba74" stroke-width="3" fill="#fdba74" fill-opacity=".3"/><path d="M342 94 Q342 58 380 58 Q418 58 418 94 Z M334 94 H426 M380 58 V70" stroke="#fde047" stroke-width="3.5" fill="#fde047" fill-opacity=".2"/>` },

  { id: 'agricultor-familia', md: '05-15', tono: 'festivo', fuente: 'OSCAR',
    badge: '🌽 15 de mayo • Día del Agricultor y Día Internacional de la Familia',
    bg: 'linear-gradient(110deg, #14532d 0%, #4d7c0f 50%, #ca8a04 100%)',
    dibujo: `<path d="M418 58 L470 24 L522 58" stroke="#fef3c7" stroke-width="4"/><path d="M432 52 V100 H508 V52" stroke="#fde68a" stroke-width="3"/><path d="M470 88 C450 76 452 62 463 62 C467 62 470 66 470 66 C470 66 473 62 477 62 C488 62 490 76 470 88 Z" stroke="#fda4af" stroke-width="3" fill="#fda4af" fill-opacity=".4"/><path d="M558 108 V60 M558 84 Q536 80 534 62 Q554 62 558 84 M558 74 Q580 70 584 50 Q562 50 558 74" stroke="#bef264" stroke-width="3"/><path d="M340 108 H600" stroke="#a3e635" stroke-width="3"/>` },

  { id: 'diversidad', md: '05-17', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌈 17 de mayo • Día contra la Homo-Lesbo-Trans-Fobia',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #4338ca 50%, #0e7490 100%)',
    dibujo: `<g stroke-width="5"><path d="M394 108 A76 76 0 0 1 546 108" stroke="#f87171"/><path d="M402 108 A68 68 0 0 1 538 108" stroke="#fb923c"/><path d="M410 108 A60 60 0 0 1 530 108" stroke="#fde047"/><path d="M418 108 A52 52 0 0 1 522 108" stroke="#4ade80"/><path d="M426 108 A44 44 0 0 1 514 108" stroke="#60a5fa"/><path d="M434 108 A36 36 0 0 1 506 108" stroke="#a78bfa"/></g><circle cx="388" cy="104" r="10" stroke="#e0e7ff" stroke-width="3" fill="#e0e7ff" fill-opacity=".3"/><circle cx="552" cy="104" r="10" stroke="#e0e7ff" stroke-width="3" fill="#e0e7ff" fill-opacity=".3"/>` },

  { id: 'discapacidad-nac', md: '05-29', tono: 'cultural', fuente: 'OSCAR',
    badge: '♿ 29 de mayo • Día Nacional de las Personas con Discapacidad',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1d4ed8 50%, #0f766e 100%)',
    dibujo: `<circle cx="450" cy="62" r="40" stroke="#bfdbfe" stroke-width="4"/><circle cx="446" cy="38" r="5.5" fill="#e0f2fe"/><path d="M446 47 V68 H466 L474 88 M446 56 H464" stroke="#e0f2fe" stroke-width="4"/><path d="M434 62 A17 17 0 1 0 462 82" stroke="#e0f2fe" stroke-width="4"/><g fill="#bfdbfe"><circle cx="540" cy="36" r="6"/><circle cx="564" cy="36" r="6"/><circle cx="564" cy="62" r="6"/><circle cx="540" cy="88" r="6"/></g><g stroke="#93c5fd" stroke-width="2.5"><circle cx="540" cy="62" r="6"/><circle cx="564" cy="88" r="6"/></g>` },

  { id: 'salud-masculina', md: '06-01', tono: 'cultural', fuente: 'OSCAR',
    badge: '🎗️ 1 de junio • Día Nacional de la Salud Masculina',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1e40af 50%, #0369a1 100%)',
    dibujo: `<path d="M450 18 C420 18 420 52 450 70 C480 52 480 18 450 18 Z M450 70 L428 108 M450 70 L472 108" stroke="#93c5fd" stroke-width="4" fill="#60a5fa" fill-opacity=".3"/><circle cx="540" cy="72" r="20" stroke="#e0f2fe" stroke-width="4"/><path d="M554 58 L582 30 M568 30 H582 V44" stroke="#e0f2fe" stroke-width="4"/><circle cx="380" cy="40" r="3" fill="#93c5fd"/><circle cx="574" cy="100" r="3" fill="#93c5fd"/>` },

  { id: 'medio-ambiente', md: '06-05', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌱 5 de junio • Día Mundial del Medio Ambiente',
    bg: 'linear-gradient(110deg, #052e16 0%, #15803d 50%, #0e7490 100%)',
    dibujo: `<path d="M470 112 V62 M470 62 L470 20 M470 62 L436 80 M470 62 L504 80" stroke="#f0fdf4" stroke-width="4"/><circle cx="470" cy="62" r="5" fill="#f0fdf4"/><path d="M544 112 V82 M544 82 L544 54 M544 82 L524 94 M544 82 L564 94" stroke="#bbf7d0" stroke-width="3"/><circle cx="388" cy="30" r="11" stroke="#fde68a" stroke-width="3"/><path d="M388 10 V14 M388 46 V50 M368 30 H372 M404 30 H408" stroke="#fde68a" stroke-width="3"/><path d="M330 112 Q420 88 520 112" stroke="#86efac" stroke-width="3"/>` },

  { id: 'trabajo-infantil', md: '06-12', tono: 'cultural', fuente: 'OSCAR',
    badge: '✏️ 12 de junio • Día Mundial contra el Trabajo Infantil',
    bg: 'linear-gradient(110deg, #1c1917 0%, #1e3a8a 52%, #0f766e 100%)',
    dibujo: `<rect x="372" y="54" width="42" height="22" rx="11" stroke="#fde68a" stroke-width="4"/><rect x="400" y="54" width="22" height="22" rx="11" stroke="#fde68a" stroke-width="4" stroke-dasharray="14 8"/><path d="M432 50 L440 40 M436 66 H448 M432 80 L440 90" stroke="#fda4af" stroke-width="3"/><rect x="456" y="54" width="42" height="22" rx="11" stroke="#fde68a" stroke-width="4"/><path d="M536 100 L574 40 L584 46 L546 106 Z M536 100 L534 112 L546 106" stroke="#bae6fd" stroke-width="3" fill="#bae6fd" fill-opacity=".2"/><circle cx="360" cy="30" r="3" fill="#fde047"/>` },

  { id: 'arbol', md: '06-15', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌳 15 de junio • Día Mundial del Árbol',
    bg: 'linear-gradient(110deg, #052e16 0%, #166534 52%, #65a30d 100%)',
    dibujo: `<path d="M470 112 V68 M470 88 L450 70 M470 80 L492 62" stroke="#d6a56a" stroke-width="5"/><circle cx="446" cy="52" r="24" stroke="#86efac" stroke-width="3" fill="#4ade80" fill-opacity=".3"/><circle cx="472" cy="36" r="28" stroke="#86efac" stroke-width="3" fill="#4ade80" fill-opacity=".3"/><circle cx="498" cy="54" r="24" stroke="#86efac" stroke-width="3" fill="#4ade80" fill-opacity=".3"/><path d="M470 112 Q452 116 436 112 M470 112 Q488 116 506 112" stroke="#d6a56a" stroke-width="3"/><path d="M360 36 q6 -7 12 0 q6 -7 12 0 M384 56 q5 -6 10 0 q5 -6 10 0" stroke="#e0f2fe" stroke-width="2.5"/>` },

  { id: 'musica-marimba', md: '06-21', tono: 'festivo', fuente: 'OSCAR',
    badge: '🎶 21 de junio • Día de la Música',
    bg: 'linear-gradient(110deg, #0b2545 0%, #7e22ce 50%, #db2777 100%)',
    dibujo: `<g stroke="#fde68a" stroke-width="3" fill="#fde68a" fill-opacity=".25"><rect x="412" y="40" width="14" height="62" rx="3"/><rect x="430" y="44" width="14" height="56" rx="3"/><rect x="448" y="48" width="14" height="50" rx="3"/><rect x="466" y="52" width="14" height="44" rx="3"/><rect x="484" y="56" width="14" height="38" rx="3"/><rect x="502" y="60" width="14" height="32" rx="3"/></g><path d="M408 108 H520" stroke="#fdba74" stroke-width="3"/><path d="M546 104 L586 44" stroke="#fdba74" stroke-width="3.5"/><circle cx="588" cy="40" r="6" fill="#fdba74"/><path d="M360 86 V56 L378 52 V82" stroke="#f9a8d4" stroke-width="3"/><circle cx="354" cy="88" r="6" fill="#f9a8d4"/><circle cx="372" cy="84" r="6" fill="#f9a8d4"/>` },

  { id: 'san-pedro-pablo', md: '06-29', tono: 'cultural', fuente: 'OSCAR',
    badge: '🗝️ 29 de junio • Día de San Pedro y San Pablo',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #78350f 55%, #a16207 100%)',
    dibujo: `<circle cx="438" cy="34" r="10" stroke="#fde68a" stroke-width="3.5"/><path d="M446 42 L500 98 M488 86 L498 76 M494 92 L504 82" stroke="#fde68a" stroke-width="4"/><circle cx="502" cy="34" r="10" stroke="#e5e7eb" stroke-width="3.5"/><path d="M494 42 L440 98 M452 86 L442 76 M446 92 L436 82" stroke="#e5e7eb" stroke-width="4"/><rect x="546" y="38" width="44" height="54" rx="4" stroke="#fef3c7" stroke-width="3"/><path d="M556 54 H580 M556 66 H580 M556 78 H574" stroke="#fef3c7" stroke-width="2.5"/>` },

  { id: 'dia-padre', calc: y => _efNesimoDomingo(y, 6, 3), tono: 'festivo', fuente: 'OSCAR',
    badge: '👔 Tercer domingo de junio • Día del Padre',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0369a1 50%, #b45309 100%)',
    dibujo: `<path d="M436 22 L470 42 L504 22" stroke="#e0f2fe" stroke-width="4"/><path d="M458 26 H482 L478 40 H462 Z" stroke="#fde68a" stroke-width="3" fill="#fde68a" fill-opacity=".3"/><path d="M462 40 L450 98 L470 110 L490 98 L478 40" stroke="#fde68a" stroke-width="3.5" fill="#fde68a" fill-opacity=".2"/><path d="M470 84 C458 76 460 66 466 66 C468 66 470 68 470 68 C470 68 472 66 474 66 C480 66 482 76 470 84 Z" stroke="#fda4af" stroke-width="2.5" fill="#fda4af" fill-opacity=".5"/><path d="M544 52 H582 V88 Q582 102 563 102 Q544 102 544 88 Z M582 60 Q598 60 598 72 Q598 84 582 84" stroke="#fdba74" stroke-width="3.5"/><path d="M556 40 Q550 32 556 26 M570 40 Q564 32 570 26" stroke="#e0f2fe" stroke-width="2.5"/>` },

  // ---------------------------- TERCER TRIMESTRE (julio–septiembre) ----------------------------
  { id: 'anexion-nicoya', md: '07-25', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🌳 25 de julio • Anexión del Partido de Nicoya a Costa Rica',
    bg: 'linear-gradient(110deg, #0b2545 0%, #b45309 52%, #4d7c0f 100%)',
    dibujo: `<path d="M360 108 V74 M360 84 L338 66 M360 80 L384 62" stroke="#fde68a" stroke-width="5"/><path d="M322 56 Q360 30 400 56 Q360 70 322 56 Z" stroke="#bef264" stroke-width="3" fill="#a3e635" fill-opacity=".35"/><path d="M440 108 V66 L470 40 L500 66 V108 Z" stroke="#fef3c7" stroke-width="3" fill="#fef3c7" fill-opacity=".15"/><path d="M458 108 V84 Q470 72 482 84 V108 M464 52 H476 M470 46 V58" stroke="#fef3c7" stroke-width="3"/><path d="M540 20 V108" stroke="#e5e7eb" stroke-width="3.5"/><path d="M540 26 Q562 20 584 28 M540 38 Q562 32 584 40 M540 50 Q562 44 584 52" stroke="#60a5fa" stroke-width="6"/><path d="M330 108 H600" stroke="#fde68a" stroke-width="3"/>` },

  { id: 'trata-personas', md: '07-30', tono: 'sobrio', fuente: 'OSCAR',
    badge: '🕊️ 30 de julio • Día Mundial contra la Trata de Personas',
    bg: 'linear-gradient(110deg, #111827 0%, #1e293b 55%, #334155 100%)',
    dibujo: `<path d="M420 112 V34 H500 V112" stroke="#cbd5e1" stroke-width="4"/><path d="M420 34 L452 46 V112 L420 112" stroke="#94a3b8" stroke-width="3" fill="#94a3b8" fill-opacity=".15"/><path d="M468 112 L452 46 M474 112 L500 112" stroke="#64748b" stroke-width="2"/><path d="M500 50 L592 20 M500 66 L596 54 M500 82 L592 92" stroke="#fde68a" stroke-width="2.5" stroke-dasharray="3 6"/><path d="M366 40 Q380 26 396 40 Q380 38 366 40 Z M366 40 Q352 26 340 36 Q352 38 366 40 Z" stroke="#e2e8f0" stroke-width="3" fill="#e2e8f0" fill-opacity=".3"/>` },

  { id: 'virgen-angeles', md: '08-02', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🙏 2 de agosto • Día de la Virgen de los Ángeles',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #1d4ed8 50%, #7dd3fc 100%)',
    dibujo: `<path d="M430 108 V66 H416 V108 M510 108 V66 H524 V108 M430 76 Q470 24 510 76" stroke="#f8fafc" stroke-width="3.5" fill="#f8fafc" fill-opacity=".12"/><path d="M470 28 V14 M463 20 H477" stroke="#fde68a" stroke-width="3"/><path d="M416 66 L423 52 L430 66 M510 66 L517 52 L524 66" stroke="#f8fafc" stroke-width="3"/><path d="M452 108 V86 Q470 70 488 86 V108" stroke="#f8fafc" stroke-width="3"/><path d="M340 108 H600" stroke="#bfdbfe" stroke-width="3"/><path d="M360 36 L363 44 L371 44 L365 49 L367 57 L360 52 L353 57 L355 49 L349 44 L357 44 Z M570 30 L572 36 L578 36 L573 40 L575 46 L570 42 L565 46 L567 40 L562 36 L568 36 Z" stroke="#fde68a" stroke-width="2" fill="#fde68a" fill-opacity=".5"/><path d="M564 108 V90 M564 86 Q560 80 564 76 Q568 80 564 86 M584 108 V94 M584 90 Q580 84 584 80 Q588 84 584 90" stroke="#fde68a" stroke-width="3"/>` },

  { id: 'pueblos-indigenas', md: '08-09', tono: 'cultural', fuente: 'OSCAR',
    badge: '🎭 9 de agosto • Día Internacional de los Pueblos Indígenas',
    bg: 'linear-gradient(110deg, #3f1d0b 0%, #9a3412 52%, #15803d 100%)',
    dibujo: `<path d="M470 20 Q432 24 428 62 Q428 98 470 106 Q512 98 512 62 Q508 24 470 20 Z" stroke="#fdba74" stroke-width="4" fill="#fdba74" fill-opacity=".2"/><path d="M440 30 L428 10 M500 30 L512 10 M436 40 L418 28 M504 40 L522 28" stroke="#fdba74" stroke-width="4"/><circle cx="452" cy="56" r="7" stroke="#fef3c7" stroke-width="3"/><circle cx="488" cy="56" r="7" stroke="#fef3c7" stroke-width="3"/><path d="M470 62 V76 M452 88 H488 M456 88 V96 M466 88 V98 M474 88 V98 M484 88 V96" stroke="#fef3c7" stroke-width="3"/><path d="M340 104 l10 -12 l10 12 l10 -12 l10 12 l10 -12 l10 12 M540 104 l10 -12 l10 12 l10 -12 l10 12 l10 -12" stroke="#86efac" stroke-width="3"/>` },

  { id: 'juventud', md: '08-12', tono: 'festivo', fuente: 'OSCAR',
    badge: '🚀 12 de agosto • Día Internacional de la Juventud',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0891b2 50%, #7c3aed 100%)',
    dibujo: `<path d="M380 108 H416 V90 H452 V72 H488 V54 H524" stroke="#a5f3fc" stroke-width="4"/><path d="M440 52 L484 24 M484 24 H462 M484 24 V46" stroke="#fde047" stroke-width="4"/><path d="M552 92 L570 84 L588 92 L570 100 Z M560 96 V108 M580 96 V108 M570 84 V72" stroke="#f9a8d4" stroke-width="3" fill="#f9a8d4" fill-opacity=".3"/><circle cx="360" cy="40" r="3" fill="#fde047"/><circle cx="540" cy="30" r="3" fill="#a5f3fc"/><circle cx="582" cy="52" r="3" fill="#f9a8d4"/>` },

  { id: 'dia-madre', md: '08-15', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🌺 15 de agosto • Día de la Madre',
    bg: 'linear-gradient(110deg, #4a044e 0%, #be185d 52%, #f59e0b 100%)',
    dibujo: `<path d="M470 100 C430 74 432 38 456 36 C466 36 470 46 470 46 C470 46 476 36 486 36 C510 38 512 74 470 100 Z" stroke="#fbcfe8" stroke-width="4" fill="#f9a8d4" fill-opacity=".3"/><g stroke="#fde68a" stroke-width="2.5" fill="#fda4af" fill-opacity=".5"><circle cx="388" cy="72" r="8"/><circle cx="388" cy="56" r="8"/><circle cx="403" cy="64" r="8"/><circle cx="373" cy="64" r="8"/><circle cx="388" cy="88" r="8" opacity="0"/></g><circle cx="388" cy="64" r="5" fill="#fde047"/><path d="M388 76 V108 M388 94 Q374 90 372 80" stroke="#86efac" stroke-width="3"/><g stroke="#fde68a" stroke-width="2.5" fill="#f0abfc" fill-opacity=".5"><circle cx="552" cy="52" r="8"/><circle cx="552" cy="36" r="8"/><circle cx="567" cy="44" r="8"/><circle cx="537" cy="44" r="8"/></g><circle cx="552" cy="44" r="5" fill="#fde047"/><path d="M552 60 V108" stroke="#86efac" stroke-width="3"/>` },

  { id: 'artista-nacional', md: '08-20', tono: 'cultural', fuente: 'OSCAR',
    badge: '🎨 20 de agosto • Día del Artista Nacional',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #9d174d 50%, #d97706 100%)',
    dibujo: `<path d="M470 28 Q420 24 410 62 Q404 100 450 100 Q462 100 460 90 Q458 80 472 80 Q516 82 528 56 Q526 28 470 28 Z" stroke="#fef3c7" stroke-width="3.5" fill="#fef3c7" fill-opacity=".15"/><circle cx="440" cy="52" r="7" fill="#f87171"/><circle cx="466" cy="44" r="7" fill="#fde047"/><circle cx="494" cy="52" r="7" fill="#4ade80"/><circle cx="446" cy="76" r="7" fill="#60a5fa"/><path d="M548 108 L584 40 M584 40 Q596 30 598 42 Q594 52 584 40" stroke="#fde68a" stroke-width="4"/><path d="M350 28 V108 M386 28 V108 M350 28 Q368 44 386 28" stroke="#f9a8d4" stroke-width="3"/>` },

  { id: 'parques-nacionales', md: '08-24', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌋 24 de agosto • Día de los Parques Nacionales de Costa Rica',
    bg: 'linear-gradient(110deg, #052e16 0%, #166534 50%, #0e7490 100%)',
    dibujo: `<path d="M400 108 L462 36 H494 L552 108" stroke="#d1fae5" stroke-width="4" fill="#d1fae5" fill-opacity=".12"/><path d="M462 36 L470 24 M494 36 L488 22" stroke="#d1fae5" stroke-width="3"/><path d="M474 18 Q480 8 490 12 Q500 8 502 20 Q490 24 474 18 Z" stroke="#e5e7eb" stroke-width="2.5" fill="#e5e7eb" fill-opacity=".3"/><path d="M346 108 V84 M346 92 L334 82 M346 88 L360 76" stroke="#86efac" stroke-width="3.5"/><circle cx="346" cy="70" r="14" stroke="#86efac" stroke-width="3" fill="#4ade80" fill-opacity=".3"/><path d="M570 108 V80 M570 90 L558 80 M570 86 L584 74" stroke="#86efac" stroke-width="3.5"/><circle cx="570" cy="66" r="14" stroke="#86efac" stroke-width="3" fill="#4ade80" fill-opacity=".3"/><path d="M470 108 Q480 96 466 90 Q452 84 464 74" stroke="#fde68a" stroke-width="2.5" stroke-dasharray="4 5"/>` },

  { id: 'afrocostarricense', md: '08-31', tono: 'cultural', fuente: 'OSCAR', feriado: true,
    badge: '🥁 31 de agosto • Día de la Persona Negra y la Cultura Afrocostarricense',
    bg: 'linear-gradient(110deg, #052e16 0%, #ca8a04 50%, #b91c1c 100%)',
    dibujo: `<path d="M430 52 Q470 40 510 52 L502 100 Q470 110 438 100 Z" stroke="#fef3c7" stroke-width="4" fill="#fef3c7" fill-opacity=".15"/><ellipse cx="470" cy="52" rx="40" ry="9" stroke="#fef3c7" stroke-width="4"/><path d="M444 60 L452 98 M470 62 V104 M496 60 L488 98" stroke="#fde68a" stroke-width="2.5"/><path d="M540 108 Q540 76 548 50 M548 50 Q532 40 520 46 M548 50 Q562 36 578 40 M548 50 Q548 32 556 24 M548 50 Q570 52 582 64" stroke="#86efac" stroke-width="3.5"/><path d="M340 100 Q360 88 380 100 T420 100" stroke="#7dd3fc" stroke-width="3.5"/><path d="M344 110 Q364 98 384 110 T424 110" stroke="#7dd3fc" stroke-width="3"/>` },

  { id: 'dia-nino', md: '09-09', tono: 'festivo', fuente: 'OSCAR',
    badge: '🪁 9 de septiembre • Día del Niño',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0ea5e9 45%, #f59e0b 100%)',
    dibujo: `<path d="M470 14 L500 44 L470 80 L440 44 Z M470 14 V80 M440 44 H500" stroke="#fde047" stroke-width="3.5" fill="#fde047" fill-opacity=".22"/><path d="M470 80 Q456 92 470 100 Q484 108 470 116" stroke="#e0f2fe" stroke-width="2.5"/><path d="M370 50 Q380 22 396 20 Q412 22 410 48 Q400 62 380 60 Z M396 60 Q392 76 398 90" stroke="#f9a8d4" stroke-width="3" fill="#f9a8d4" fill-opacity=".35"/><path d="M548 100 H586 V70 H548 Z M548 85 H586 M567 70 V100" stroke="#86efac" stroke-width="3.5"/><rect x="556" y="52" width="22" height="18" stroke="#fdba74" stroke-width="3.5"/>` },

  { id: 'heroe-nacional', md: '09-10', tono: 'sobrio', fuente: 'OSCAR',
    badge: '🎖️ 10 de septiembre • Día del Héroe Nacional, Coronel Nicolás Aguilar Murillo',
    bg: 'linear-gradient(110deg, #1c1917 0%, #292524 55%, #44403c 100%)',
    dibujo: `<path d="M470 12 L474 26 L488 26 L477 34 L481 48 L470 40 L459 48 L463 34 L452 26 L466 26 Z" stroke="#e7e5e4" stroke-width="2.5" fill="#e7e5e4" fill-opacity=".3"/><path d="M460 54 H480 L484 100 H456 Z" stroke="#a8a29e" stroke-width="3.5" fill="#a8a29e" fill-opacity=".15"/><path d="M444 100 H496 V108 H444 Z M432 108 H508" stroke="#78716c" stroke-width="3.5"/><path d="M406 104 Q420 70 440 54 M534 104 Q520 70 500 54" stroke="#a8a29e" stroke-width="3"/><path d="M414 88 q-8 -6 -6 -16 q10 4 6 16 Z M426 72 q-8 -6 -6 -16 q10 4 6 16 Z M526 88 q8 -6 6 -16 q-10 4 -6 16 Z M514 72 q8 -6 6 -16 q-10 4 -6 16 Z" stroke="#a8a29e" stroke-width="2.5"/>` },

  { id: 'faroles', md: '09-14', tono: 'festivo', fuente: 'OSCAR',
    badge: '🏮 14 de septiembre • Desfile de Faroles',
    bg: 'linear-gradient(110deg, #0b1a3a 0%, #7c2d12 50%, #f59e0b 100%)',
    dibujo: `<path d="M340 22 Q420 34 470 22 Q530 10 600 26" stroke="#fde68a" stroke-width="2"/><g stroke="#fde68a" stroke-width="3"><path d="M390 36 V44 M386 44 H410 L414 90 H382 Z" fill="#fde047" fill-opacity=".28"/><path d="M470 26 V34 M456 34 H484 L490 100 H450 Z" fill="#fb923c" fill-opacity=".3"/><path d="M552 30 V38 M540 38 H564 L568 88 H536 Z" fill="#fde047" fill-opacity=".28"/></g><circle cx="470" cy="68" r="8" fill="#fde047"/><circle cx="398" cy="66" r="5" fill="#fde047"/><circle cx="552" cy="64" r="5" fill="#fde047"/><path d="M458 52 L482 52 M455 82 L485 82 M398 56 V76 M552 52 V74" stroke="#fef3c7" stroke-width="2" stroke-dasharray="3 3"/>` },

  { id: 'independencia', md: '09-15', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🔔 15 de septiembre • Día de la Independencia de Costa Rica',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1d4ed8 40%, #b91c1c 100%)',
    dibujo: `<path d="M470 22 Q440 26 440 66 L424 86 H516 L500 66 Q500 26 470 22 Z" stroke="#fde68a" stroke-width="4" fill="#fde047" fill-opacity=".25"/><circle cx="470" cy="94" r="7" stroke="#fde68a" stroke-width="3"/><path d="M470 14 V22" stroke="#fde68a" stroke-width="4"/><path d="M552 14 V108" stroke="#e5e7eb" stroke-width="3.5"/><path d="M552 20 Q574 14 598 22 M552 52 Q574 46 598 54" stroke="#60a5fa" stroke-width="7"/><path d="M552 30 Q574 24 598 32 M552 44 Q574 38 598 46" stroke="#f8fafc" stroke-width="7"/><path d="M552 37 Q574 31 598 39" stroke="#f87171" stroke-width="7"/><g stroke="#fde68a" stroke-width="3"><path d="M386 54 V44 M386 70 V80 M374 62 H364 M398 62 H408 M378 54 L371 47 M394 70 L401 77 M394 54 L401 47 M378 70 L371 77"/></g>` },

  { id: 'mora-canas', md: '09-30', tono: 'sobrio', fuente: 'OSCAR',
    badge: '⚓ 30 de septiembre • Aniversario de Juan Rafael Mora Porras y José María Cañas',
    bg: 'linear-gradient(110deg, #0f172a 0%, #1e293b 55%, #334155 100%)',
    dibujo: `<path d="M416 84 H524 L508 104 H432 Z" stroke="#cbd5e1" stroke-width="3.5" fill="#cbd5e1" fill-opacity=".12"/><path d="M470 84 V28 M470 32 L506 70 H470 M470 40 L440 72 H470" stroke="#cbd5e1" stroke-width="3" fill="#cbd5e1" fill-opacity=".1"/><path d="M340 108 Q364 98 388 108 T436 108 T484 108 T532 108 T580 108" stroke="#64748b" stroke-width="3"/><path d="M416 22 L419 30 L427 30 L421 35 L423 43 L416 38 L409 43 L411 35 L405 30 L413 30 Z M526 22 L529 30 L537 30 L531 35 L533 43 L526 38 L519 43 L521 35 L515 30 L523 30 Z" stroke="#e2e8f0" stroke-width="2" fill="#e2e8f0" fill-opacity=".4"/>` },

  // ---------------------------- CUARTO TRIMESTRE (octubre–diciembre) ----------------------------
  { id: 'cafe-musica-mayores', md: '10-01', tono: 'cultural', fuente: 'OSCAR',
    badge: '☕ 1 de octubre • Día Internacional del Café, de la Música y de las Personas Mayores',
    bg: 'linear-gradient(110deg, #1c0f05 0%, #78350f 52%, #b45309 100%)',
    dibujo: `<path d="M420 56 H490 V84 Q490 104 455 104 Q420 104 420 84 Z M490 64 Q512 64 512 78 Q512 92 490 92" stroke="#fde68a" stroke-width="4" fill="#fde68a" fill-opacity=".18"/><path d="M440 44 Q432 32 442 24 M462 44 Q454 32 464 24" stroke="#fef3c7" stroke-width="2.5"/><path d="M548 78 V46 L568 42 V74" stroke="#fdba74" stroke-width="3.5"/><circle cx="542" cy="80" r="6" fill="#fdba74"/><circle cx="562" cy="76" r="6" fill="#fdba74"/><ellipse cx="372" cy="86" rx="9" ry="13" stroke="#d6a56a" stroke-width="3"/><path d="M372 74 Q378 86 372 98" stroke="#d6a56a" stroke-width="2.5"/><ellipse cx="394" cy="94" rx="9" ry="13" transform="rotate(30 394 94)" stroke="#d6a56a" stroke-width="3"/><path d="M588 40 Q600 40 600 52 V108" stroke="#fef3c7" stroke-width="3" opacity="0"/>` },

  { id: 'salud-mental', md: '10-10', tono: 'cultural', fuente: 'OSCAR',
    badge: '🧠 10 de octubre • Día Mundial de la Salud Mental',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0f766e 50%, #65a30d 100%)',
    dibujo: `<path d="M436 108 V86 Q422 76 424 56 Q428 24 466 22 Q500 22 506 52 L514 64 L504 68 V86 Q500 96 486 96 V108" stroke="#ccfbf1" stroke-width="4" fill="#ccfbf1" fill-opacity=".12"/><path d="M468 78 V56 M468 56 Q452 54 450 40 Q464 40 468 56 M468 62 Q486 60 488 44 Q472 44 468 62" stroke="#bef264" stroke-width="3.5"/><circle cx="560" cy="40" r="12" stroke="#fde68a" stroke-width="3"/><path d="M560 18 V22 M560 58 V62 M538 40 H542 M578 40 H582" stroke="#fde68a" stroke-width="3"/><path d="M352 100 Q372 86 392 100" stroke="#5eead4" stroke-width="3.5"/>` },

  { id: 'culturas', md: '10-12', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌍 12 de octubre • Día de las Culturas',
    bg: 'linear-gradient(110deg, #4a044e 0%, #b45309 50%, #0f766e 100%)',
    dibujo: `<g stroke-width="3.5" fill-opacity=".25"><path d="M400 62 L426 36 L452 62 L426 88 Z" stroke="#fde047" fill="#fde047"/><path d="M426 62 L452 36 L478 62 L452 88 Z" stroke="#f9a8d4" fill="#f9a8d4"/><path d="M452 62 L478 36 L504 62 L478 88 Z" stroke="#86efac" fill="#86efac"/><path d="M478 62 L504 36 L530 62 L504 88 Z" stroke="#93c5fd" fill="#93c5fd"/></g><path d="M400 100 H530 M400 108 H530" stroke="#fef3c7" stroke-width="2.5" stroke-dasharray="8 5"/><circle cx="568" cy="48" r="16" stroke="#fde68a" stroke-width="3.5"/><path d="M568 24 V28 M568 68 V72 M544 48 H548 M588 48 H592" stroke="#fde68a" stroke-width="3"/>` },

  { id: 'persona-ciega', md: '10-15', tono: 'cultural', fuente: 'OSCAR',
    badge: '🦯 15 de octubre • Día Nacional de la Persona Ciega',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1e40af 50%, #0e7490 100%)',
    dibujo: `<path d="M520 10 L460 112" stroke="#f8fafc" stroke-width="5"/><path d="M506 34 L498 48 M488 62 L480 76 M470 90 L464 100" stroke="#f87171" stroke-width="5"/><path d="M520 10 Q536 4 540 20" stroke="#f8fafc" stroke-width="4"/><path d="M360 96 Q364 76 384 76 H404 Q416 76 420 90 V104 M360 96 H350 M392 76 L396 62 L406 68 M400 104 V112 M380 104 V112" stroke="#bae6fd" stroke-width="3.5"/><circle cx="378" cy="84" r="2" fill="#bae6fd"/><path d="M570 100 C550 86 552 64 564 64 C568 64 570 68 570 68 C570 68 572 64 576 64 C588 64 590 86 570 100 Z" stroke="#fda4af" stroke-width="3" fill="#fda4af" fill-opacity=".4"/>` },

  { id: 'alimentacion', md: '10-16', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌾 16 de octubre • Día Mundial de la Alimentación',
    bg: 'linear-gradient(110deg, #14532d 0%, #854d0e 52%, #b91c1c 100%)',
    dibujo: `<path d="M416 66 H524 Q520 100 470 104 Q420 100 416 66 Z" stroke="#fef3c7" stroke-width="4" fill="#fef3c7" fill-opacity=".15"/><circle cx="446" cy="58" r="14" stroke="#f87171" stroke-width="3.5" fill="#f87171" fill-opacity=".3"/><path d="M446 44 Q450 36 458 38" stroke="#86efac" stroke-width="3"/><circle cx="478" cy="52" r="12" stroke="#fde047" stroke-width="3.5" fill="#fde047" fill-opacity=".3"/><path d="M498 64 Q508 44 520 40 Q518 56 506 66" stroke="#fb923c" stroke-width="3.5" fill="#fb923c" fill-opacity=".3"/><path d="M566 112 V36 M566 52 Q548 46 548 30 Q564 32 566 52 M566 52 Q584 46 584 30 Q568 32 566 52 M566 74 Q548 68 548 52 Q564 54 566 74 M566 74 Q584 68 584 52 Q568 54 566 74" stroke="#fde68a" stroke-width="3"/>` },

  { id: 'cancer-mama', md: '10-19', tono: 'cultural', fuente: 'OSCAR',
    badge: '🎀 19 de octubre • Día de la Lucha contra el Cáncer de Mama',
    bg: 'linear-gradient(110deg, #500724 0%, #be185d 52%, #f472b6 100%)',
    dibujo: `<path d="M470 14 C434 14 434 56 470 78 C506 56 506 14 470 14 Z M470 78 L444 112 M470 78 L496 112 M470 40 C462 30 452 36 458 46 C464 54 470 58 470 58 C470 58 478 54 482 46 C488 36 478 30 470 40 Z" stroke="#fbcfe8" stroke-width="4" fill="#f9a8d4" fill-opacity=".3"/><g stroke="#fbcfe8" stroke-width="2.5" fill="#f9a8d4" fill-opacity=".4"><circle cx="384" cy="74" r="8"/><circle cx="384" cy="58" r="8"/><circle cx="400" cy="66" r="8"/><circle cx="368" cy="66" r="8"/></g><circle cx="384" cy="66" r="4.5" fill="#fde047"/><path d="M384 82 V108" stroke="#86efac" stroke-width="3"/><path d="M548 104 Q524 70 556 50 Q584 66 556 104 Z" stroke="#fbcfe8" stroke-width="3" fill="#fbcfe8" fill-opacity=".2"/>` },

  { id: 'firma-independencia', md: '10-29', tono: 'sobrio', fuente: 'OSCAR',
    badge: '📜 29 de octubre • Firma y Juramentación de la Independencia Patria',
    bg: 'linear-gradient(110deg, #1c1917 0%, #3f2a14 55%, #57402a 100%)',
    dibujo: `<path d="M420 20 H520 V88 Q520 100 508 100 H432 Q420 100 420 88 Z" stroke="#e7d5b3" stroke-width="3.5" fill="#e7d5b3" fill-opacity=".12"/><path d="M436 38 H504 M436 50 H504 M436 62 H492" stroke="#c9b38a" stroke-width="2.5"/><path d="M434 76 Q448 66 456 80 Q466 90 480 74" stroke="#e7d5b3" stroke-width="2.5"/><circle cx="500" cy="82" r="9" stroke="#b91c1c" stroke-width="3" fill="#b91c1c" fill-opacity=".4"/><path d="M560 108 L586 36 Q598 32 596 46 Q590 62 568 108 Z" stroke="#e7d5b3" stroke-width="3" fill="#e7d5b3" fill-opacity=".2"/><path d="M360 108 V90 H386 V108 M366 90 V82 H380 V90" stroke="#c9b38a" stroke-width="3"/>` },

  { id: 'mascarada', md: '10-31', tono: 'festivo', fuente: 'OSCAR',
    badge: '🎭 31 de octubre • Día de la Mascarada Tradicional Costarricense',
    bg: 'linear-gradient(110deg, #3b0764 0%, #b91c1c 50%, #f59e0b 100%)',
    dibujo: `<path d="M440 32 Q470 14 500 32 L492 24 L470 4 L448 24 Z" stroke="#fde047" stroke-width="3.5" fill="#fde047" fill-opacity=".3"/><path d="M436 34 Q432 80 470 104 Q508 80 504 34 Q470 24 436 34 Z" stroke="#fef3c7" stroke-width="4" fill="#fb923c" fill-opacity=".3"/><circle cx="452" cy="54" r="7" stroke="#fef3c7" stroke-width="3"/><circle cx="488" cy="54" r="7" stroke="#fef3c7" stroke-width="3"/><path d="M470 56 L462 72 H476 M448 84 Q470 100 492 84" stroke="#fef3c7" stroke-width="3.5"/><circle cx="444" cy="72" r="5" fill="#f87171"/><circle cx="496" cy="72" r="5" fill="#f87171"/><path d="M362 34 L368 46 M392 22 L388 36 M548 36 L556 48 M580 28 L574 42 M560 84 L572 80 M372 86 L382 92" stroke="#fde047" stroke-width="3"/><circle cx="410" cy="60" r="4" fill="#4ade80"/><circle cx="536" cy="70" r="4" fill="#60a5fa"/>` },

  { id: 'democracia', md: '11-07', tono: 'cultural', fuente: 'OSCAR',
    badge: '🗳️ 7 de noviembre • Día de la Democracia Costarricense',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1d4ed8 45%, #b91c1c 100%)',
    dibujo: `<path d="M420 58 H520 V104 H420 Z M436 58 V48 H504 V58" stroke="#e0f2fe" stroke-width="4" fill="#e0f2fe" fill-opacity=".12"/><path d="M452 50 H488" stroke="#0b2545" stroke-width="3"/><path d="M450 12 H490 V46 H450 Z M458 24 H482 M458 34 H474" stroke="#f8fafc" stroke-width="3" fill="#f8fafc" fill-opacity=".2"/><path d="M470 66 V92 M456 80 H484" stroke="#e0f2fe" stroke-width="3" opacity="0"/><circle cx="560" cy="62" r="18" stroke="#93c5fd" stroke-width="3.5"/><ellipse cx="560" cy="62" rx="9" ry="12" stroke="#93c5fd" stroke-width="2.5"/><path d="M356 100 H400 M356 108 H388" stroke="#93c5fd" stroke-width="3"/>` },

  { id: 'escuela', md: '11-10', tono: 'festivo', fuente: 'OSCAR',
    badge: '🏫 10 de noviembre • Día de la Escuela Costarricense',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0369a1 50%, #f59e0b 100%)',
    dibujo: `<path d="M400 108 V62 L450 36 L500 62 V108 Z" stroke="#f8fafc" stroke-width="3.5" fill="#f8fafc" fill-opacity=".12"/><path d="M436 108 V82 H464 V108 M446 56 H454 M450 48 V64" stroke="#f8fafc" stroke-width="3"/><path d="M412 70 H426 V84 H412 Z M474 70 H488 V84 H474 Z" stroke="#bae6fd" stroke-width="3"/><path d="M540 104 L580 38 L590 44 L550 110 Z M540 104 L536 114 L550 110" stroke="#fde047" stroke-width="3.5" fill="#fde047" fill-opacity=".25"/><circle cx="524" cy="82" r="11" stroke="#f87171" stroke-width="3.5" fill="#f87171" fill-opacity=".3"/><path d="M524 70 Q528 62 534 64" stroke="#86efac" stroke-width="3"/>` },

  { id: 'pabellon', md: '11-12', tono: 'festivo', fuente: 'OSCAR',
    badge: '🇨🇷 12 de noviembre • Día del Pabellón Nacional',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1e3a8a 45%, #b91c1c 100%)',
    dibujo: `<path d="M396 10 V112" stroke="#e5e7eb" stroke-width="4"/><path d="M396 18 Q440 8 486 18 T576 18 V32 Q531 42 486 32 T396 32 Z" stroke="#93c5fd" stroke-width="3" fill="#60a5fa" fill-opacity=".5"/><path d="M396 32 Q440 22 486 32 T576 32 V44 Q531 54 486 44 T396 44 Z" stroke="#f8fafc" stroke-width="3" fill="#f8fafc" fill-opacity=".45"/><path d="M396 44 Q440 34 486 44 T576 44 V68 Q531 78 486 68 T396 68 Z" stroke="#fca5a5" stroke-width="3" fill="#f87171" fill-opacity=".55"/><path d="M396 68 Q440 58 486 68 T576 68 V80 Q531 90 486 80 T396 80 Z" stroke="#f8fafc" stroke-width="3" fill="#f8fafc" fill-opacity=".45"/><path d="M396 80 Q440 70 486 80 T576 80 V94 Q531 104 486 94 T396 94 Z" stroke="#93c5fd" stroke-width="3" fill="#60a5fa" fill-opacity=".5"/><circle cx="446" cy="56" r="9" stroke="#f8fafc" stroke-width="3"/>` },

  { id: 'maestro-musico', md: '11-22', tono: 'cultural', fuente: 'OSCAR',
    badge: '🍎 22 de noviembre • Día del Maestro Costarricense y del Músico',
    bg: 'linear-gradient(110deg, #052e16 0%, #166534 50%, #7e22ce 100%)',
    dibujo: `<rect x="404" y="22" width="130" height="74" rx="4" stroke="#fef3c7" stroke-width="4" fill="#052e16" fill-opacity=".35"/><path d="M416 42 H522 M416 54 H522 M416 66 H522 M416 78 H522" stroke="#bbf7d0" stroke-width="1.8"/><path d="M448 74 V46 L470 42 V70" stroke="#fde68a" stroke-width="3.5"/><circle cx="441" cy="76" r="6" fill="#fde68a"/><circle cx="463" cy="72" r="6" fill="#fde68a"/><path d="M404 102 H534 M440 102 V108 M498 102 V108" stroke="#d6a56a" stroke-width="3.5"/><circle cx="566" cy="82" r="14" stroke="#f87171" stroke-width="3.5" fill="#f87171" fill-opacity=".3"/><path d="M566 68 Q570 58 578 60" stroke="#86efac" stroke-width="3"/><path d="M358 108 L388 68 M388 68 H400" stroke="#fef3c7" stroke-width="3.5"/>` },

  { id: 'violencia-mujeres', md: '11-25', tono: 'sobrio', fuente: 'OSCAR',
    badge: '🧡 25 de noviembre • Día Internacional para la Eliminación de la Violencia contra las Mujeres',
    bg: 'linear-gradient(110deg, #111827 0%, #292524 55%, #3f3f46 100%)',
    dibujo: `<circle cx="470" cy="62" r="40" stroke="#fb923c" stroke-width="4"/><path d="M452 92 V58 Q452 54 456 54 Q460 54 460 58 V46 Q460 42 464 42 Q468 42 468 46 V44 Q468 40 472 40 Q476 40 476 44 V46 Q476 42 480 42 Q484 42 484 46 V70 Q494 62 496 66 Q496 72 484 88 L478 92 Z" stroke="#fdba74" stroke-width="3" fill="#fdba74" fill-opacity=".18"/><path d="M548 100 C528 86 530 64 542 64 C546 64 548 68 548 68 C548 68 550 64 554 64 C566 64 568 86 548 100 Z" stroke="#fb923c" stroke-width="3" fill="#fb923c" fill-opacity=".3"/><path d="M356 96 H398 M356 106 H384" stroke="#fb923c" stroke-width="3" opacity=".7"/>` },

  { id: 'abolicion-ejercito', md: '12-01', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🕊️ 1 de diciembre • Día de la Abolición del Ejército',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0369a1 50%, #7dd3fc 100%)',
    dibujo: `<path d="M420 62 Q440 38 480 48 Q512 54 530 36 Q528 62 508 74 Q484 90 452 82 Q440 78 420 62 Z" stroke="#f8fafc" stroke-width="4" fill="#f8fafc" fill-opacity=".25"/><path d="M450 54 Q470 20 500 22 Q496 46 470 60" stroke="#f8fafc" stroke-width="3.5" fill="#f8fafc" fill-opacity=".2"/><path d="M528 38 L548 34 M540 30 Q556 30 560 22 M540 38 Q556 40 564 34" stroke="#86efac" stroke-width="3"/><path d="M420 62 L396 74 L408 82 Z" stroke="#f8fafc" stroke-width="3"/><path d="M366 100 Q380 70 400 56 M392 108 H420" stroke="#bae6fd" stroke-width="3" opacity="0"/><path d="M572 108 V84 H600 V108 Z M572 96 H600 M586 84 V108" stroke="#fde68a" stroke-width="3"/><path d="M346 96 Q362 86 378 96 T410 96" stroke="#bae6fd" stroke-width="3"/>` },

  { id: 'discapacidad-int', md: '12-03', tono: 'cultural', fuente: 'OSCAR',
    badge: '🤝 3 de diciembre • Día Internacional de las Personas con Discapacidad',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #4338ca 50%, #0891b2 100%)',
    dibujo: `<g stroke-width="3.5"><circle cx="398" cy="40" r="8" stroke="#fde68a"/><path d="M398 50 V80 M398 58 L376 72 M398 58 L420 72 M398 80 L388 106 M398 80 L408 106" stroke="#fde68a"/><circle cx="446" cy="46" r="8" stroke="#f9a8d4"/><path d="M446 56 V84 M446 62 L424 72 M446 62 L468 72 M446 84 L436 108 M446 84 L456 108" stroke="#f9a8d4"/><circle cx="494" cy="40" r="8" stroke="#86efac"/><path d="M494 50 V80 M494 58 L472 72 M494 58 L516 72 M494 80 L484 106 M494 80 L504 106" stroke="#86efac"/><circle cx="542" cy="46" r="8" stroke="#93c5fd"/><path d="M542 56 V84 M542 62 L520 72 M542 62 L564 72 M542 84 L532 108 M542 84 L552 108" stroke="#93c5fd"/></g>` },

  { id: 'derechos-humanos', md: '12-10', tono: 'cultural', fuente: 'OSCAR',
    badge: '⭐ 10 de diciembre • Declaración Universal de los Derechos Humanos',
    bg: 'linear-gradient(110deg, #0b2545 0%, #1d4ed8 50%, #0e7490 100%)',
    dibujo: `<path d="M470 40 L476 56 L494 56 L480 66 L485 82 L470 72 L455 82 L460 66 L446 56 L464 56 Z" stroke="#fde68a" stroke-width="3" fill="#fde047" fill-opacity=".4"/><g stroke="#e0f2fe" stroke-width="3" fill="#e0f2fe" fill-opacity=".2"><circle cx="470" cy="14" r="6"/><path d="M458 30 Q470 20 482 30"/><circle cx="518" cy="38" r="6"/><path d="M506 54 Q518 44 530 54"/><circle cx="518" cy="86" r="6"/><path d="M506 102 Q518 92 530 102"/><circle cx="470" cy="106" r="0"/><circle cx="422" cy="86" r="6"/><path d="M410 102 Q422 92 434 102"/><circle cx="422" cy="38" r="6"/><path d="M410 54 Q422 44 434 54"/></g>` },

  { id: 'guadalupe', md: '12-12', tono: 'cultural', fuente: 'OSCAR',
    badge: '🌹 12 de diciembre • Día de la Virgen de Guadalupe',
    bg: 'linear-gradient(110deg, #1e1b4b 0%, #0f766e 50%, #b45309 100%)',
    dibujo: `<path d="M470 8 Q514 40 514 70 Q514 100 470 114 Q426 100 426 70 Q426 40 470 8 Z" stroke="#fde68a" stroke-width="3.5" fill="#fde047" fill-opacity=".14"/><path d="M470 0 V10 M430 14 L438 22 M510 14 L502 22 M414 44 L426 48 M526 44 L514 48" stroke="#fde68a" stroke-width="3"/><path d="M450 98 Q470 78 490 98" stroke="#e0f2fe" stroke-width="3.5"/><path d="M456 54 Q470 40 484 54" stroke="#e0f2fe" stroke-width="3" opacity="0"/><path d="M470 62 m-12 8 a12 12 0 1 0 24 0 a14 14 0 0 1 -24 0" stroke="#e0f2fe" stroke-width="3" fill="#e0f2fe" fill-opacity=".3"/><g stroke="#fecaca" stroke-width="2.5" fill="#f87171" fill-opacity=".45"><circle cx="372" cy="90" r="8"/><circle cx="392" cy="96" r="8"/><circle cx="550" cy="94" r="8"/><circle cx="570" cy="86" r="8"/></g><path d="M366 106 Q380 96 392 108 M556 108 Q568 98 578 106" stroke="#86efac" stroke-width="3"/>` },

  { id: 'migrante', md: '12-18', tono: 'cultural', fuente: 'OSCAR',
    badge: '🧳 18 de diciembre • Día Internacional de la Persona Migrante',
    bg: 'linear-gradient(110deg, #0b2545 0%, #0e7490 50%, #b45309 100%)',
    dibujo: `<rect x="424" y="62" width="64" height="42" rx="5" stroke="#fde68a" stroke-width="4" fill="#fde68a" fill-opacity=".14"/><path d="M444 62 V52 H468 V62 M424 78 H488 M456 74 V82" stroke="#fde68a" stroke-width="3.5"/><path d="M510 112 Q540 92 600 82" stroke="#bae6fd" stroke-width="3" stroke-dasharray="5 6"/><path d="M360 36 q8 -8 16 0 q8 -8 16 0 M396 22 q7 -7 14 0 q7 -7 14 0 M404 46 q6 -6 12 0 q6 -6 12 0 M530 34 q8 -8 16 0 q8 -8 16 0" stroke="#e0f2fe" stroke-width="3"/><circle cx="560" cy="62" r="10" stroke="#fdba74" stroke-width="3"/><path d="M560 54 V70 M552 62 H568" stroke="#fdba74" stroke-width="2" opacity="0"/>` },

  { id: 'solidaridad', md: '12-20', tono: 'cultural', fuente: 'OSCAR',
    badge: '🤲 20 de diciembre • Día Internacional de la Solidaridad Humana',
    bg: 'linear-gradient(110deg, #4a044e 0%, #be185d 50%, #f59e0b 100%)',
    dibujo: `<path d="M416 84 Q428 98 458 100 H500 Q516 100 524 90 L548 66 Q552 60 546 58 Q538 58 528 68 L512 74 H478 Q484 68 478 62 H456 Q440 66 426 62 Z" stroke="#fde68a" stroke-width="3.5" fill="#fde68a" fill-opacity=".15"/><path d="M470 52 C440 32 444 8 462 8 C468 8 470 14 470 14 C470 14 474 8 480 8 C498 8 500 32 470 52 Z" stroke="#fbcfe8" stroke-width="3.5" fill="#f9a8d4" fill-opacity=".4"/><circle cx="374" cy="56" r="7" stroke="#fde68a" stroke-width="3"/><circle cx="574" cy="40" r="5" fill="#fde68a"/><circle cx="360" cy="86" r="4" fill="#f9a8d4"/>` },

  { id: 'navidad', md: '12-25', tono: 'festivo', fuente: 'OSCAR', feriado: true,
    badge: '🎄 25 de diciembre • ¡Feliz Navidad!',
    bg: 'linear-gradient(110deg, #052e16 0%, #166534 45%, #b91c1c 100%)',
    dibujo: `<path d="M470 12 L478 30 L496 30 L482 40 L488 56 L470 46 L452 56 L458 40 L444 30 L462 30 Z" stroke="#fde047" stroke-width="3" fill="#fde047" fill-opacity=".5"/><path d="M470 52 L440 84 H500 Z M470 70 L428 104 H512 Z" stroke="#bbf7d0" stroke-width="3.5" fill="#4ade80" fill-opacity=".25"/><path d="M470 104 V112" stroke="#d6a56a" stroke-width="5"/><circle cx="458" cy="82" r="4" fill="#f87171"/><circle cx="484" cy="92" r="4" fill="#fde047"/><circle cx="454" cy="98" r="4" fill="#93c5fd"/><rect x="530" y="84" width="30" height="24" rx="2" stroke="#fca5a5" stroke-width="3.5"/><path d="M545 84 V108 M530 96 H560 M545 84 Q534 74 540 70 Q548 72 545 84 M545 84 Q556 74 550 70 Q542 72 545 84" stroke="#fca5a5" stroke-width="3"/><rect x="368" y="90" width="26" height="18" rx="2" stroke="#fde68a" stroke-width="3.5"/><path d="M381 90 V108 M368 99 H394" stroke="#fde68a" stroke-width="3"/><circle cx="410" cy="34" r="3" fill="#f8fafc"/><circle cx="556" cy="40" r="3" fill="#f8fafc"/><circle cx="590" cy="64" r="3" fill="#f8fafc"/>` },

  { id: 'fin-de-ano', md: '12-31', tono: 'festivo', fuente: 'OSCAR',
    badge: '🥂 31 de diciembre • Fin de Año',
    bg: 'linear-gradient(110deg, #0b1a3a 0%, #4c1d95 50%, #c2410c 100%)',
    dibujo: `<path d="M440 36 H474 L468 70 Q458 78 448 70 Z M458 76 V100 M446 102 H470" stroke="#fde68a" stroke-width="4" fill="#fde68a" fill-opacity=".18"/><path d="M476 36 H510 L504 70 Q494 78 484 70 Z M494 76 V100 M482 102 H506" stroke="#f9a8d4" stroke-width="4" fill="#f9a8d4" fill-opacity=".18" transform="rotate(8 494 70)"/><path d="M474 18 L476 26 M468 22 L462 16 M480 22 L488 14" stroke="#fde047" stroke-width="3"/><path d="M376 54 H416 V94 H376 Z M376 66 H416 M390 54 V48 M402 54 V48" stroke="#fdba74" stroke-width="3.5"/><path d="M388 80 H404" stroke="#fdba74" stroke-width="3"/><circle cx="548" cy="30" r="3" fill="#a3e635"/><circle cx="576" cy="52" r="3" fill="#22d3ee"/><circle cx="552" cy="80" r="3" fill="#f472b6"/><circle cx="586" cy="96" r="3" fill="#fde047"/><path d="M540 56 L548 62 M572 28 L566 38" stroke="#f472b6" stroke-width="3"/>` }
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
  if (!e) return null;
  // Recordatorio del encabezado: fecha exacta (también en las que se mueven), icono y nombre.
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const fecha = `${Number(md.slice(3))} de ${MES[Number(md.slice(0, 2)) - 1]}`;
  const nombre = e.nombre || e.badge.split(' • ').slice(1).join(' • '), icono = e.badge.split(' ')[0];
  return { id: e.id, tono: e.tono, badge: e.badge, fecha, nombre, icono, bg: e.bg || EF_BG[e.tono], svg: EF_ESC(e.dibujo, e.tono === 'sobrio' ? '0.5' : '0.46') };
}
