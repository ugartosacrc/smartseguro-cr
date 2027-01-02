const APP_VERSION = 'v5.0.0-a31b';
// a27: placa/referencia sin formato (igual que privado.fn_ref_norm de la base): PB-3419 = PB-003419.
const refNorm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^PAR0*/, '').replace(/^([A-Z]*)0+(?=[0-9])/, '$1');
function cambioReferencia(numero, antes, ahora) {
  if (!antes || !ahora || refNorm(antes) === refNorm(ahora)) return null;
  return `${String(numero).slice(4, 7) === 'AUT' ? 'Cambio de placa' : 'Cambio de referencia'}: ${antes} → ${ahora}`;
}
const ESLOGAN_OFICIAL = 'Una administración inteligente y eficiente de la cartera de seguros para el Intermediario';
const TZ_CR = 'America/Costa_Rica';
const DEMO_PHONE8 = '88484955';
const DEMO_STORAGE_KEY = 'smartseguro_demo_global_v4';
const SESSION_TEST_KEY = 'smartseguro_session_test_v4';
const PREFS_KEY = 'smartseguro_prefs_v4';
const WA_CHANNEL_STORAGE_KEY = 'smartseguro_wa_channel_v4';
const WA_DELAY_STORAGE_KEY = 'smartseguro_wa_delay_v4';
const BCCR_HOUR_STORAGE_KEY = 'smartseguro_bccr_hour_v4';

let _fmtDate = null, _fmtTime = null, _todayCache = { t: 0, v: '' };

function getTodayISO() {
  const now = Date.now();
  if (_todayCache.v && now - _todayCache.t < 1000) return _todayCache.v;
  if (!_fmtDate) _fmtDate = new Intl.DateTimeFormat('en-CA', { timeZone: TZ_CR, year: 'numeric', month: '2-digit', day: '2-digit' });
  const m = {};
  _fmtDate.formatToParts(new Date(now)).forEach(p => { m[p.type] = p.value; });
  _todayCache = { t: now, v: `${m.year}-${m.month}-${m.day}` };
  return _todayCache.v;
}
function getCostaRicaTime24() {
  if (!_fmtTime) _fmtTime = new Intl.DateTimeFormat('es-CR', { timeZone: TZ_CR, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  return _fmtTime.format(new Date());
}
function buildValidISODate(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d);
  if (!(y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return '';
  return dt.toISOString().slice(0, 10);
}
function monthsBetweenISO(a, b) {
  if (!a || !b) return 0;
  const [y1, m1, d1] = a.slice(0, 10).split('-').map(Number), [y2, m2, d2] = b.slice(0, 10).split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}
function addDaysISO(iso, days) {
  if (!iso) return getTodayISO();
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + Number(days || 0))).toISOString().slice(0, 10);
}
function addBusinessDaysISO(iso, bizDays) {
  if (!iso) return getTodayISO();
  let cur = iso.slice(0, 10);
  let remaining = Math.max(0, Number(bizDays || 0));
  while (remaining > 0) {
    cur = addDaysISO(cur, 1);
    const [y, m, d] = cur.split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (dow !== 0 && dow !== 6) remaining--;
  }
  return cur;
}
function addMonthsISO(iso, months, anchorDay = null) {
  if (!iso) return getTodayISO();
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const diaObjetivo = anchorDay ? Number(anchorDay) : d;
  const total = y * 12 + (m - 1) + Number(months || 0);
  const ty = Math.floor(total / 12), tm = ((total % 12) + 12) % 12;
  const maxD = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ty, tm, Math.min(diaObjetivo, maxD))).toISOString().slice(0, 10);
}
function diffDaysISO(fromISO, toISO) {
  if (!fromISO || !toISO) return 0;
  const [y1, m1, d1] = fromISO.slice(0, 10).split('-').map(Number);
  const [y2, m2, d2] = toISO.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}
function fmtFecha(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '';
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}
function viernesPrevio(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 6 ? addDaysISO(iso, -1) : dow === 0 ? addDaysISO(iso, -2) : iso;
}
function parseInsDateDDMMAAAA(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !isNaN(raw)) return buildValidISODate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  const s = String(raw).trim(); const dg = s.replace(/\D/g, '');
  if (/^\d{7,8}$/.test(dg)) { const p = dg.padStart(8, '0'); const r = buildValidISODate(p.slice(4, 8), p.slice(2, 4), p.slice(0, 2)); if (r) return r; }
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if (dmy) return buildValidISODate(dmy[3], dmy[2], dmy[1]);
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if (iso) return buildValidISODate(iso[1], iso[2], iso[3]);
  return '';
}
function parseInsDateAAAAMMDD(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (raw instanceof Date && !isNaN(raw)) return buildValidISODate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  const s = String(raw).trim(); const dg = s.replace(/\D/g, '');
  if (/^\d{8}$/.test(dg)) { const r = buildValidISODate(dg.slice(0, 4), dg.slice(4, 6), dg.slice(6, 8)); if (r) return r; }
  const iso = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if (iso) return buildValidISODate(iso[1], iso[2], iso[3]);
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if (dmy) return buildValidISODate(dmy[3], dmy[2], dmy[1]);
  return '';
}
function roundMoney(v) { const n = Number(v || 0); return Number.isFinite(n) ? Math.round((n + Number.EPSILON) * 100) / 100 : 0; }
function fmtMonto(v, moneda) {
  const n = roundMoney(v);
  const s = n.toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (moneda === 'USD' ? '$' : '₡') + s;
}
function normalizeTextKey(v) { return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); }
function escapeHtml(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function mayus(v) { return String(v ?? '').toLocaleUpperCase('es-CR'); }
function mayusHtml(v) { return escapeHtml(String(v ?? '').toLocaleUpperCase('es-CR')); } // a9: los datos se guardan como vienen y se MUESTRAN en mayúscula
function uid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
}
function sanitizePhone8(raw) {
  const limpiar = t => { let d = String(t || '').replace(/\D/g, ''); if (d.length === 11 && d.startsWith('506')) d = d.slice(3); return d.length === 8 && !/^(\d)\1{7}$/.test(d) ? d : ''; };
  const completo = limpiar(raw);
  if (completo) return completo;
  // v4.1.1: el INS a veces trae "88172861 8" (un segundo número cortado). Se toma el primer número completo.
  for (const t of String(raw || '').split(/[\s,;\/|]+/)) { const d = limpiar(t); if (d) return d; }
  return '';
}
// Números genéricos (central del INS, etc.) que nunca son el teléfono del asegurado.
const TELEFONOS_GENERICOS = new Set(['22876000']);
function telefonoCliente(raw) { const d = sanitizePhone8(raw); return d && !TELEFONOS_GENERICOS.has(d) ? d : ''; }
function sanitizeCedula(raw) { return String(raw || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase(); }
function isPersonaFisica(cedula, nombre) {
  const c = sanitizeCedula(cedula);
  if (/^3\d{9}$/.test(c) || /^(4000|3\d{2}101)/.test(c)) return false;
  const n = ' ' + normalizeTextKey(nombre) + ' ';
  return !/ (s\.?a\.?|s\.?r\.?l\.?|sociedad|asociacion|cooperativa|fundacion|municipalidad|ltda|limitada|inc\.?|corp) /.test(n);
}

// Preferencias, Modo Prueba por Sesión y WhatsApp
function loadPrefs() { try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch (_) { return {}; } }
function savePrefs(patch) { const cur = { ...loadPrefs(), ...patch }; try { localStorage.setItem(PREFS_KEY, JSON.stringify(cur)); } catch (_) {} return cur; }
function getSessionTest() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SESSION_TEST_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch (_) {}
  return {
    activo: false,
    telefono: sanitizePhone8((window.S && S.perfil && S.perfil.telefono) || '') || DEMO_PHONE8,
    correo: String((window.S && S.perfil && S.perfil.correo) || '').trim(),
    alerta7am: true
  };
}
function setSessionTest(patch) {
  const next = { ...getSessionTest(), ...patch };
  try { sessionStorage.setItem(SESSION_TEST_KEY, JSON.stringify(next)); } catch (_) {}
  return next;
}
function isDemoGlobal() { try { return localStorage.getItem(DEMO_STORAGE_KEY) === '1'; } catch (_) { return false; } }
function setDemoGlobal(on) { try { localStorage.setItem(DEMO_STORAGE_KEY, on ? '1' : '0'); } catch (_) {} }
function isDemoUser() { return Boolean(window.S && S.perfil && S.perfil.modo_prueba); }
// v4.3: un solo interruptor por sesión. Las marcas global (localStorage) y por usuario (perfiles.modo_prueba) ya no se usan.
function isDemoActive() { return getSessionTest().activo; }
function resolveDispatchPhone8(raw) {
  const st = getSessionTest();
  if (st.activo) return sanitizePhone8(st.telefono) || DEMO_PHONE8;
  return sanitizePhone8(raw);
}
function resolveDispatchEmail(raw) {
  const st = getSessionTest();
  if (st.activo && st.correo) return String(st.correo).trim();
  return String(raw || '').trim();
}
function getWaChannel() { try { return localStorage.getItem(WA_CHANNEL_STORAGE_KEY) || 'APP'; } catch (_) { return 'APP'; } }
function setWaChannel(v) { try { localStorage.setItem(WA_CHANNEL_STORAGE_KEY, v); } catch (_) {} }
function getWaDelayMs() { try { return Math.max(3000, Number(localStorage.getItem(WA_DELAY_STORAGE_KEY) || 5500)); } catch (_) { return 5500; } }
function setWaDelayMs(ms) { try { localStorage.setItem(WA_DELAY_STORAGE_KEY, String(ms)); } catch (_) {} }
function getBccrHour() { try { return localStorage.getItem(BCCR_HOUR_STORAGE_KEY) || '10:00'; } catch (_) { return '10:00'; } }
function setBccrHour(h) { try { localStorage.setItem(BCCR_HOUR_STORAGE_KEY, h || '10:00'); } catch (_) {} }

// =========================================================================
// IDENTIDAD VISUAL: LOGOTIPO OFICIAL + ENCABEZADO DINÁMICO 12 MESES CR
// =========================================================================
function easterSundayMonth(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return Math.floor((h + l - 7 * m + 114) / 31);
}

function getHeaderThemeCR() {
  // a23: el modo lo fija el SUPERADMIN para todos (S.temaModo: MENSUAL | EFEMERIDES | SIN). La vista previa (mes o fecha) solo la ve el SUPERADMIN.
  const modo = (window.S && S.temaModo) || 'MENSUAL';
  const prefs = (typeof esSuper === 'function' && esSuper()) ? loadPrefs() : {};
  const hoy = prefs.headerFecha || getTodayISO();
  const y = Number(hoy.slice(0, 4)), m = hoy.slice(5, 7);
  const sel = prefs.headerMes && prefs.headerMes !== 'AUTO' ? prefs.headerMes : m;
  const easterM = easterSundayMonth(y);
  if (modo === 'SIN' && !prefs.headerFecha && !(prefs.headerMes && prefs.headerMes !== 'AUTO')) return { sel: 'SIN', badge: '', bg: 'linear-gradient(110deg, #0b2545 0%, #1e3a8a 100%)', svg: '' };
  if ((modo === 'EFEMERIDES' || prefs.headerFecha) && typeof efemerideDelDia === 'function') {
    const ef = efemerideDelDia(hoy);
    if (ef) return { sel: 'EF:' + ef.id, ...ef };
  }

  // v4.2: ilustraciones más grandes y visibles; ocupan el fondo del lado derecho sin tapar los controles.
  const esc = (cuerpo, op = '0.42') => `<svg class="absolute right-0 top-0 h-full w-[46%] min-w-[420px] pointer-events-none" style="opacity:${op}" viewBox="0 0 600 120" preserveAspectRatio="xMaxYMid slice" fill="none" stroke-linecap="round" stroke-linejoin="round">${cuerpo}</svg>`;
  const semanaSanta = { badge: '✝️ Semana Santa CR • Reflexión y Viacrucis', bg: 'linear-gradient(110deg, #1e1b4b 0%, #2e1065 45%, #6b21a8 100%)', svg: esc(`<circle cx="470" cy="38" r="26" fill="#fde68a" opacity=".35"/><path d="M470 14 V104 M448 40 H492" stroke="#f5d0fe" stroke-width="7"/><path d="M380 110 Q470 70 560 110" stroke="#e9d5ff" stroke-width="3"/><path d="M300 110 L330 80 L360 110 M520 110 L545 86 L570 110" stroke="#c4b5fd" stroke-width="3"/>`) };
  const veranoPlaya = { badge: '☀️ Cierre de Verano • Playas de Costa Rica', bg: 'linear-gradient(110deg, #0b2545 0%, #0369a1 45%, #0d9488 100%)', svg: esc(`<circle cx="520" cy="34" r="22" fill="#fde047" opacity=".85"/><path d="M520 4 V0 M548 12 L556 6 M492 12 L484 6" stroke="#fde047" stroke-width="3"/><path d="M250 92 Q300 82 350 92 T450 92 T550 92 T650 92" stroke="#a5f3fc" stroke-width="4"/><path d="M250 106 Q300 96 350 106 T450 106 T550 106 T650 106" stroke="#67e8f9" stroke-width="3"/><path d="M400 92 Q405 52 385 30 M385 30 Q360 34 352 48 M385 30 Q410 22 424 38 M385 30 Q384 14 372 8" stroke="#bbf7d0" stroke-width="4"/>`) };
  const themes = {
    '01': { badge: '🐎 Fiestas Típicas CR • Tradición y Topes', bg: 'linear-gradient(110deg, #0b2545 0%, #1e3a8a 45%, #9a3412 100%)', svg: esc(`<circle cx="470" cy="60" r="44" stroke="#fbbf24" stroke-width="5"/><circle cx="470" cy="60" r="8" fill="#fbbf24"/><path d="M470 16 V104 M426 60 H514 M439 29 L501 91 M501 29 L439 91" stroke="#fcd34d" stroke-width="3"/><path d="M330 104 L352 72 L392 70 L410 54 L420 62 L408 76 L404 104 M352 104 V88 M380 104 V86" stroke="#fde68a" stroke-width="4"/><path d="M540 108 Q560 80 590 90" stroke="#fb923c" stroke-width="4"/>`) },
    '02': { badge: '🌴 Verano en el Puerto & Amor y Amistad', bg: 'linear-gradient(110deg, #0c4a6e 0%, #0284c7 45%, #0d9488 100%)', svg: esc(`<path d="M430 110 Q438 60 410 30 M410 30 Q380 34 368 54 M410 30 Q440 18 462 40 M410 30 Q412 10 396 2 M410 30 Q432 4 448 10" stroke="#bbf7d0" stroke-width="5"/><path d="M250 100 Q320 88 390 100 T530 100 T670 100" stroke="#a5f3fc" stroke-width="4"/><path d="M520 40 C520 28 538 26 540 38 C542 26 560 28 560 40 C560 54 540 64 540 70 C540 64 520 54 520 40 Z" fill="#fda4af" stroke="#fecdd3" stroke-width="2"/>`) },
    '03': easterM === 3 ? semanaSanta : veranoPlaya,
    '04': easterM === 4 ? semanaSanta : veranoPlaya,
    '05': { badge: '🌧️ Mayo • Reverdecer de Costa Rica', bg: 'linear-gradient(110deg, #064e3b 0%, #047857 45%, #0e7490 100%)', svg: esc(`<path d="M430 42 Q430 16 460 16 Q470 0 495 8 Q520 0 530 22 Q556 22 556 42 Z" fill="#e0f2fe" opacity=".55"/><path d="M450 56 L442 76 M478 56 L470 76 M506 56 L498 76 M534 56 L526 76 M464 84 L456 104 M492 84 L484 104 M520 84 L512 104" stroke="#67e8f9" stroke-width="4"/><path d="M300 110 Q330 70 360 110 M330 110 V86" stroke="#86efac" stroke-width="4"/>`) },
    '06': { badge: '🌿 Junio • Bosque Nuboso y Naturaleza', bg: 'linear-gradient(110deg, #065f46 0%, #0f766e 45%, #155e75 100%)', svg: esc(`<path d="M250 112 L330 40 L390 92 L440 50 L500 100 L550 64 L620 112" stroke="#99f6e4" stroke-width="5"/><path d="M300 70 Q340 58 380 66 Q420 56 460 64" stroke="#ecfeff" stroke-width="6" opacity=".6"/><path d="M520 112 V80 M520 84 L506 96 M520 90 L536 100 M560 112 V70 M560 76 L544 90 M560 82 L578 94" stroke="#bbf7d0" stroke-width="4"/><circle cx="600" cy="30" r="10" stroke="#fde047" stroke-width="3"/>`) },
    '07': { badge: '🪁 Vacaciones Medio Año & Veranillo San Juan', bg: 'linear-gradient(110deg, #0b2545 0%, #0284c7 45%, #b45309 100%)', svg: esc(`<polygon points="470,10 500,44 470,84 440,44" fill="#fde047" opacity=".75" stroke="#fef08a" stroke-width="3"/><path d="M440 44 H500 M470 10 V84" stroke="#b45309" stroke-width="2"/><path d="M470 84 Q450 100 470 112 Q490 120 476 128" stroke="#fef3c7" stroke-width="3"/><path d="M470 84 L360 112" stroke="#fde68a" stroke-width="2"/><circle cx="560" cy="30" r="16" fill="#fde047" opacity=".7"/>`) },
    '08': { badge: '💐 Agosto • Feliz Mes de las Madres', bg: 'linear-gradient(110deg, #1e1b4b 0%, #4338ca 45%, #9d174d 100%)', svg: esc(`<g stroke="#fbcfe8" stroke-width="3"><circle cx="460" cy="40" r="14" fill="#f9a8d4" opacity=".7"/><circle cx="492" cy="30" r="12" fill="#fda4af" opacity=".7"/><circle cx="520" cy="46" r="13" fill="#f0abfc" opacity=".7"/><circle cx="488" cy="58" r="11" fill="#fbcfe8" opacity=".7"/></g><path d="M470 54 L490 104 M492 42 L490 104 M516 58 L490 104 M488 68 L490 104" stroke="#86efac" stroke-width="3"/><path d="M470 96 H510 L500 112 H480 Z" fill="#fde68a" opacity=".6"/>`) },
    '09': { badge: '🇨🇷 Septiembre • Mes de la Patria', bg: 'linear-gradient(110deg, #002b7f 0%, #1d4ed8 40%, #991b1b 100%)', svg: esc(`<rect x="400" y="24" width="180" height="72" rx="4" fill="#ffffff" opacity=".18"/><rect x="400" y="24" width="180" height="12" fill="#1d4ed8" opacity=".8"/><rect x="400" y="84" width="180" height="12" fill="#1d4ed8" opacity=".8"/><rect x="400" y="48" width="180" height="24" fill="#dc2626" opacity=".85"/><path d="M330 110 L340 70 H352 L362 110 Z M346 70 Q330 56 346 44 Q362 56 346 70" stroke="#fde68a" stroke-width="3"/>`, '0.5') },
    '10': { badge: '🎭 Octubre • Tradición y Mascaradas CR', bg: 'linear-gradient(110deg, #1e1b4b 0%, #6d28d9 45%, #c2410c 100%)', svg: esc(`<ellipse cx="480" cy="56" rx="46" ry="50" fill="#fed7aa" opacity=".35" stroke="#fdba74" stroke-width="4"/><circle cx="462" cy="46" r="7" fill="#7c2d12"/><circle cx="498" cy="46" r="7" fill="#7c2d12"/><path d="M458 76 Q480 92 502 76" stroke="#7c2d12" stroke-width="4"/><path d="M440 16 L452 30 M520 16 L508 30 M480 2 V14" stroke="#fde047" stroke-width="4"/><path d="M360 110 Q380 60 400 110" stroke="#c4b5fd" stroke-width="4"/>`) },
    '11': { badge: '🎉 Noviembre • Mes de Fiesta y Celebración', bg: 'linear-gradient(110deg, #0b2545 0%, #1d4ed8 45%, #047857 100%)', svg: esc(`<path d="M420 104 L446 24 L486 84 Z" fill="#fde047" opacity=".55" stroke="#fef08a" stroke-width="3"/><g stroke-width="4"><path d="M520 20 L524 34" stroke="#f472b6"/><path d="M548 44 L560 40" stroke="#22d3ee"/><path d="M500 60 L506 72" stroke="#a3e635"/><path d="M572 80 L580 90" stroke="#fb923c"/><path d="M530 96 L540 100" stroke="#e879f9"/></g><circle cx="560" cy="18" r="5" fill="#fde047"/><circle cx="510" cy="40" r="4" fill="#22d3ee"/><circle cx="590" cy="56" r="4" fill="#f472b6"/>`) },
    '12': { badge: '🎄 Diciembre • Feliz Navidad y Próspero Año', bg: 'linear-gradient(110deg, #091e3a 0%, #065f46 50%, #991b1b 100%)', svg: esc(`<path d="M470 8 L512 56 H494 L530 94 H410 L446 56 H428 Z" fill="#16a34a" opacity=".75" stroke="#bbf7d0" stroke-width="3"/><rect x="462" y="94" width="16" height="16" fill="#92400e"/><path d="M470 0 L474 10 L484 10 L476 16 L480 26 L470 20 L460 26 L464 16 L456 10 L466 10 Z" fill="#fde047"/><circle cx="452" cy="74" r="5" fill="#f87171"/><circle cx="490" cy="66" r="5" fill="#fde047"/><circle cx="504" cy="84" r="5" fill="#60a5fa"/><circle cx="470" cy="46" r="4" fill="#f87171"/><g fill="#ffffff" opacity=".8"><circle cx="560" cy="20" r="3"/><circle cx="590" cy="44" r="2.5"/><circle cx="380" cy="30" r="2.5"/><circle cx="360" cy="70" r="3"/><circle cx="580" cy="90" r="2"/></g><rect x="540" y="86" width="26" height="22" fill="#dc2626" opacity=".8"/><path d="M553 86 V108 M540 97 H566" stroke="#fde047" stroke-width="3"/>`) }
  };
  return { sel, ...(themes[sel] || themes['11']) };
}

function logo(darkBg = true, grande = false) {
  const titleCls = darkBg ? 'text-white' : 'text-[#0b2545]';
  const subCls = darkBg ? 'text-cyan-100/90' : 'text-slate-600';
  return `<div class="flex items-center gap-2.5 select-none">
    <svg class="${grande ? 'w-16 h-16' : 'w-10 h-10'} shrink-0 drop-shadow" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="ssShieldL" x1="8" y1="8" x2="32" y2="58" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0b2545"/><stop offset="100%" stop-color="#0284c7"/></linearGradient>
        <linearGradient id="ssShieldR" x1="32" y1="8" x2="56" y2="58" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#0ea5e9"/><stop offset="100%" stop-color="#10b981"/></linearGradient>
        <linearGradient id="ssArrow" x1="12" y1="44" x2="54" y2="14" gradientUnits="userSpaceOnUse"><stop offset="0%" stop-color="#38bdf8"/><stop offset="100%" stop-color="#34d399"/></linearGradient>
      </defs>
      <path d="M32 6L10 15V31C10 45.2 19.4 56.8 32 60V6Z" fill="url(#ssShieldL)"/>
      <path d="M32 6L54 15V31C54 45.2 44.6 56.8 32 60V6Z" fill="url(#ssShieldR)"/>
      <path d="M32 6L10 15V31C10 45.2 19.4 56.8 32 60C44.6 56.8 54 45.2 54 31V15L32 6Z" stroke="#bae6fd" stroke-width="1.5" stroke-opacity="0.55"/>
      <path d="M18 28V21L24 17" stroke="#7dd3fc" stroke-width="1.8" stroke-linecap="round"/><circle cx="24" cy="17" r="2.2" fill="#38bdf8"/>
      <path d="M45 36V44L38 48" stroke="#a7f3d0" stroke-width="1.8" stroke-linecap="round"/><circle cx="45" cy="36" r="2.2" fill="#34d399"/>
      <path d="M12 42L25 30L33 37L49 19" stroke="#0b2545" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M12 42L25 30L33 37L49 19" stroke="url(#ssArrow)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M42 18H51V27" stroke="url(#ssArrow)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
    <div class="leading-tight ${grande ? 'max-w-sm' : 'max-w-xs'}">
      <div class="font-black ${grande ? 'text-2xl' : 'text-base'} tracking-tight ${titleCls}">SmartSeguro <span class="text-cyan-400">CR</span></div>
      <div class="${grande ? 'text-[11px] mt-1' : 'text-[9px]'} font-bold uppercase tracking-wide ${subCls}">${ESLOGAN_OFICIAL}</div>
    </div>
  </div>`;
}

// =========================================================================
// IDENTIDAD VISUAL DE ASEGURADORAS
// =========================================================================
function defaultAsegMeta(nombre) {
  const n = String(nombre || '').toLowerCase();
  if (n.includes('instituto nacional') || /\bins\b/.test(n)) return { corto: 'INS', p: '#059669', s: '#0284c7' };
  if (n.includes('mapfre')) return { corto: 'MAPFRE', p: '#dc2626', s: '#f87171' };
  if (n.includes('quálitas') || n.includes('qualitas')) return { corto: 'QUÁLITAS', p: '#7c3aed', s: '#a78bfa' };
  if (/\bassa\b/.test(n)) return { corto: 'ASSA', p: '#1d4ed8', s: '#3b82f6' };
  if (n.includes('lafise')) return { corto: 'LAFISE', p: '#15803d', s: '#22c55e' };
  if (/\bmnk\b/.test(n)) return { corto: 'MNK', p: '#0284c7', s: '#38bdf8' };
  const words = String(nombre || 'ASEG').trim().split(/\s+/);
  return { corto: (words[0] || 'ASEG').slice(0, 10).toUpperCase(), p: '#334155', s: '#64748b' };
}
function hexToRgba(hex, alpha = 0.08) {
  const h = String(hex || '').replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return `rgba(14,165,233,${alpha})`;
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${alpha})`;
}
function asegVisual(asegOrId) {
  const obj = typeof asegOrId === 'object' && asegOrId
    ? asegOrId
    : ((window.S && (S.idx.aseg.get(asegOrId) || S.cat.aseguradoras.find(a => a.id === asegOrId))) || { nombre: 'Aseguradora' });
  const def = defaultAsegMeta(obj.nombre);
  const corto = String(obj.nombre_corto || '').trim() || def.corto;
  const primario = /^#[0-9a-fA-F]{6}$/.test(String(obj.color_primario || '')) ? obj.color_primario : def.p;
  const secundario = /^#[0-9a-fA-F]{6}$/.test(String(obj.color_secundario || '')) ? obj.color_secundario : def.s;
  return {
    id: obj.id || '',
    nombreLegal: obj.nombre || 'Aseguradora',
    corto,
    logoUrl: String(obj.logo_url || '').trim(),
    primario,
    secundario,
    rowStyle: `border-left: 4px solid ${primario}; background: linear-gradient(90deg, ${hexToRgba(primario, 0.09)} 0%, ${hexToRgba(secundario, 0.03)} 100%);`
  };
}
function asegLogoBadge(asegOrId, showLegal = false) {
  const av = asegVisual(asegOrId);
  const icon = av.logoUrl
    ? `<img src="${escapeHtml(av.logoUrl)}" alt="${escapeHtml(av.corto)}" onerror="this.style.display='none'" class="w-5 h-5 rounded object-contain bg-white border border-slate-200 p-0.5">`
    : `<span class="inline-flex items-center justify-center w-5 h-5 rounded-md text-[9px] font-black text-white" style="background:linear-gradient(135deg,${av.primario},${av.secundario})">${escapeHtml(av.corto.slice(0, 3))}</span>`;
  return `<span class="inline-flex items-center gap-1.5" title="${escapeHtml(av.nombreLegal)}">
    ${icon}
    <span class="px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border" style="color:${av.primario};border-color:${hexToRgba(av.primario, 0.35)};background:${hexToRgba(av.primario, 0.1)}">${escapeHtml(av.corto)}</span>
    ${showLegal ? `<span class="text-xs font-bold text-slate-700">${escapeHtml(av.nombreLegal)}</span>` : ''}
  </span>`;
}

// =========================================================================
// REGLAS DE NEGOCIO DEL SECTOR SEGUROS (CR) + DEDUCCIÓN + INS MOD '00'
// =========================================================================
const FORMAS_PAGO = ['Mensual', 'Trimestral', 'Semestral', 'Anual', 'Deducción'];
const MOVIMIENTOS = ['Emisión', 'Renovación', 'Reexpedición', 'Rehabilitación'];
const ORIGENES_PAGO = ['CAJERO', 'COMPROBANTE', 'EXTERNO', 'MANUAL']; // = pagos_origen_check en la BD
// v4.2: modalidades de Riesgos del Trabajo (catálogo INS). CORTO = período corto (un solo pago, no renueva).
const RT_MODALIDADES = [
  ['RT-Construcción', 'CORTO'], ['RT-Cosechas', 'CORTO'], ['RT-General', 'AMBAS'], ['RT-Especial Formación Técnica Dual', 'AMBAS'],
  ['RT-Adolescente', 'PERMANENTE'], ['RT-Agrícola', 'PERMANENTE'], ['RT-Hogar', 'PERMANENTE'], ['RT-Ocasional', 'PERMANENTE'], ['RT-Sector Público', 'PERMANENTE']
];
const rtModalidadCorta = m => (RT_MODALIDADES.find(x => normalizeTextKey(x[0]) === normalizeTextKey(m)) || [])[1] === 'CORTO';
const CANCELACION_TIPOS = [['SOLICITUD_CLIENTE', 'Cancelada a solicitud del cliente'], ['ASEGURADORA', 'Cancelada por la aseguradora'], ['TRASLADO', 'Trasladada a otro intermediario']];
const TIPOS_ID = [['FISICA', 'Física'], ['JURIDICA', 'Persona jurídica'], ['PASAPORTE', 'Pasaporte'], ['DIMEX', 'DIMEX'], ['OTRO', 'Otro']];
function deducirTipoId(ced) {
  const c = sanitizeCedula(ced);
  if (/^3\d{9}$/.test(c)) return 'JURIDICA';
  if (/^\d{9}$/.test(c)) return 'FISICA';
  if (/^\d{11,12}$/.test(c)) return 'DIMEX';
  return null;
}
// Teléfono principal = celular para notificaciones. Un fijo (empieza con 2) pasa a secundario.
function repartirTelefonos(principal, secundario) {
  let p = sanitizePhone8(principal) || null, s2 = sanitizePhone8(secundario) || null;
  if (p && p.startsWith('2')) { if (!s2) s2 = p; p = null; }
  return { telefono: p, telefono_secundario: s2 };
}
// Placas INS: CLASE_00_NUMERO (el 00 del medio se descarta).
function decodificarPlaca(raw) {
  const t = String(raw || '').trim().toUpperCase();
  if (!t) return '';
  // v4.3: la clase puede venir en blanco («   _00_123456» llega recortado como «_00_123456»).
  const m = t.match(/^([A-Z0-9 ]{0,3})_\d{2}_([A-Z0-9]+)$/);
  if (!m) return t.replace(/\s+/g, '');
  const clase = m[1].trim(), num = m[2];
  if (!clase || clase === 'PAR' || clase === '000' || /^0+$/.test(clase)) return num;
  return `${clase}-${num}`;
}
const PLACA_CLASES = new Set(['PAR', '000', 'CL', 'C', 'EE', 'SIN', 'MOT']);
function placaDesconocida(raw) { const m = String(raw || '').trim().toUpperCase().match(/^([A-Z0-9 ]{1,3})_/); return m ? !PLACA_CLASES.has(m[1].trim()) : false; }
function referenciaRT(montoAsegurado, tarifa) {
  if (!montoAsegurado && !tarifa) return '';
  return `M.A. ${fmtMonto(montoAsegurado || 0, 'CRC').replace(/,00$/, '')} · Tarifa ${String(tarifa || 0).replace('.', ',')} %`;
}
const FPAGO_CODE = { M: 'Mensual', T: 'Trimestral', S: 'Semestral', A: 'Anual', D: 'Deducción' };
const DIAS_VENTANA = 30;

function mesesCiclo(forma) { return { Mensual: 1, 'Deducción': 1, Trimestral: 3, Semestral: 6, Anual: 12 }[forma] || 12; }
function formaDesdeMeses(m) { return { 1: 'Mensual', 3: 'Trimestral', 6: 'Semestral', 12: 'Anual' }[Number(m)] || ''; }
function mapFpagoCode(c) { return FPAGO_CODE[String(c || '').trim().toUpperCase()] || ''; }

// <reglas-fechas>
// v4.5: fechas de la póliza — vigencia del recibo, vigencia del contrato y fecha de emisión — y su origen.
// Origen de cada fecha: ARCHIVO (la trae el archivo), CALCULADA (la deduce la aplicación) o USUARIO (la digita o corrige el usuario).
// Una fecha con origen USUARIO no la pisa ninguna carga: solo se alerta si el cálculo difiere.
// Esta función se aplica a FILAS DEL ARCHIVO (la cuota viene dentro del año). Una póliza ya cargada conserva el contrato que
// mantiene el registro de pagos; solo su emisión se deduce con emisionDesdeContrato().
const ORIGENES_FECHA = ['CALCULADA', 'ARCHIVO', 'USUARIO'];
// Emisión = inicio del contrato vigente − MOD años (MOD = número de años de la póliza; 00 = primer año).
function emisionDesdeContrato(contratoDesdeISO, modPoliza, diaAncla = null) {
  const mod = String(modPoliza == null ? '' : modPoliza).trim();
  if (!contratoDesdeISO || !/^\d+$/.test(mod)) return null;
  return addMonthsISO(contratoDesdeISO, -12 * Number(mod), diaAncla);
}
// Migración INS de automóviles (abril 2024): los contratos semestrales pasaron a anuales en su primer vencimiento semestral desde
// abril de 2024 (de forma progresiva; en la cartera los aniversarios de pólizas antiguas caen del 2 may al 25 oct). Antes de eso
// cada renovación semestral sumaba 1 al MOD. Las demás líneas se tratan como contratos anuales (MOD = años).
// El cambio de vehículo, de monto o de forma de pago no cambia número, MOD ni contrato.
const MIGRACION_AUTOS_2024 = { simbolos: ['AUT', 'CAM'], desde: '2024-04-01', hasta: '2024-11-01' };
// Devuelve { fecha, regla, alerta }. regla: ANUAL (MOD = años) o MIGRO (años anuales desde la migración + semestres antes).
function emisionDeducida(contratoDesdeISO, modPoliza, diaAncla = null, numeroPoliza = null) {
  const mod = String(modPoliza == null ? '' : modPoliza).trim();
  if (!/^\d+$/.test(mod)) return { fecha: null, regla: null, alerta: 'MOD_NO_NUMERICO' };
  if (!contratoDesdeISO) return { fecha: null, regla: null, alerta: 'EMISION_POR_DEFINIR' };
  const n = Number(mod), anual = addMonthsISO(contratoDesdeISO, -12 * n, diaAncla);
  const M = MIGRACION_AUTOS_2024, sym = String(numeroPoliza || '').trim().toUpperCase().slice(4, 7);
  if (!M.simbolos.includes(sym) || anual >= M.desde) return { fecha: anual, regla: 'ANUAL', alerta: null };
  for (let k = 0; k <= n; k++) {
    const a = addMonthsISO(contratoDesdeISO, -12 * k, diaAncla);
    if (a < M.desde) break;
    if (a < M.hasta) return { fecha: addMonthsISO(a, -6 * (n - k), diaAncla), regla: 'MIGRO', alerta: null };
  }
  return { fecha: null, regla: null, alerta: 'REVISAR_EMISION' };
}
// p: { esRT, numeroPoliza, formaPago, modPoliza, numeroCuota, fechaVencimiento, fdesdeArchivo?, contratoDesdeVigente?, diaAncla? }
function calcularFechasPoliza(p) {
  const ciclo = mesesCiclo(p.formaPago), cuotasAnio = Math.max(1, Math.round(12 / ciclo)), alertas = [];
  const out = { ciclo, cuotasAnio, reciboVigente: null, reciboCobro: null, contrato: null, emision: null, alertas };
  const venc = p.fechaVencimiento;
  if (!venc) { alertas.push('SIN_VENCIMIENTO'); return out; }
  const anc = p.diaAncla || null;
  // Recibo: hasta que se pague rige el período anterior [vencimiento − ciclo, vencimiento]; el recibo al cobro es [vencimiento, vencimiento + ciclo].
  out.reciboVigente = { desde: addMonthsISO(venc, -ciclo, anc), hasta: venc };
  out.reciboCobro = { desde: venc, hasta: addMonthsISO(venc, ciclo, anc) };
  if (p.esRT) {
    // RT: FDESDE es dato del recibo, no del contrato. Anual: el contrato es el recibo. Otras formas: lo indica el usuario. Emisión: la indica el usuario.
    if (ciclo === 12) out.contrato = { desde: out.reciboCobro.desde, hasta: out.reciboCobro.hasta, origen: 'ARCHIVO' };
    else alertas.push('CONTRATO_POR_DEFINIR');
    alertas.push('EMISION_POR_DEFINIR');
    return out;
  }
  const cuota = Number(p.numeroCuota);
  if (!(cuota >= 1)) alertas.push('CUOTA_NO_DEFINIDA');
  else if (cuota > cuotasAnio) alertas.push('CUOTA_FUERA_DE_RANGO');
  else {
    const desde = addMonthsISO(venc, -(cuota - 1) * ciclo, anc);
    out.contrato = { desde, hasta: addMonthsISO(desde, 12, anc), origen: 'CALCULADA' };
    if (p.fdesdeArchivo && p.fdesdeArchivo !== desde) alertas.push('REVISAR_VIGENCIA');
  }
  const base = out.contrato ? out.contrato.desde : (p.contratoDesdeVigente || null);
  const em = emisionDeducida(base, p.modPoliza, anc, p.numeroPoliza);
  if (em.fecha) out.emision = { fecha: em.fecha, origen: 'CALCULADA', regla: em.regla };
  else alertas.push(em.alerta);
  return out;
}
// Aplica el cálculo a una póliza existente respetando el origen: devuelve los campos a escribir y las alertas.
function resolverFechasConOrigen(pol, calc) {
  const cambios = {}, alertas = [...calc.alertas];
  const delUsuarioC = pol.vigencia_contrato_origen === 'USUARIO' && pol.vigencia_contrato_desde;
  if (calc.contrato) {
    if (delUsuarioC) { if (pol.vigencia_contrato_desde !== calc.contrato.desde) alertas.push('REVISAR_VIGENCIA'); }
    else Object.assign(cambios, { vigencia_contrato_desde: calc.contrato.desde, vigencia_contrato_hasta: calc.contrato.hasta, vigencia_contrato_origen: calc.contrato.origen });
  }
  const delUsuarioE = pol.fecha_emision_origen === 'USUARIO' && pol.fecha_emision;
  if (calc.emision) {
    if (delUsuarioE) { if (pol.fecha_emision !== calc.emision.fecha) alertas.push('REVISAR_EMISION'); }
    else Object.assign(cambios, { fecha_emision: calc.emision.fecha, fecha_emision_origen: calc.emision.origen });
  }
  return { cambios, alertas };
}
// Fechas al cargar un archivo de vencimientos. Póliza nueva: lo que deduce calcularFechasPoliza (con su origen).
// Póliza existente: conserva su contrato (lo mantiene el registro de pagos) y su emisión; solo rellena lo que falte.
// Si el contrato guardado difiere del que sale del archivo, lo deja y avisa «REVISAR_VIGENCIA».
function fechasParaCarga(ex, calc) {
  const alertas = calc.alertas.slice(), c = {};
  if (ex && ex.vigencia_contrato_desde) {
    c.vigencia_contrato_desde = ex.vigencia_contrato_desde;
    c.vigencia_contrato_hasta = ex.vigencia_contrato_hasta || addMonthsISO(ex.vigencia_contrato_desde, 12);
    c.vigencia_contrato_origen = ex.vigencia_contrato_origen || null;
    // El archivo puede mostrar ya el contrato siguiente (la póliza pagó la última cuota del año): eso no es una diferencia.
    if (calc.contrato && calc.contrato.desde !== ex.vigencia_contrato_desde && calc.contrato.desde !== c.vigencia_contrato_hasta) alertas.push('REVISAR_VIGENCIA');
  } else if (calc.contrato) {
    c.vigencia_contrato_desde = calc.contrato.desde; c.vigencia_contrato_hasta = calc.contrato.hasta; c.vigencia_contrato_origen = calc.contrato.origen;
  } else { c.vigencia_contrato_desde = null; c.vigencia_contrato_hasta = null; c.vigencia_contrato_origen = null; }
  if (ex && ex.fecha_emision) { c.fecha_emision = ex.fecha_emision; c.fecha_emision_origen = ex.fecha_emision_origen || null; }
  else if (calc.emision) { c.fecha_emision = calc.emision.fecha; c.fecha_emision_origen = calc.emision.origen; }
  else { c.fecha_emision = null; c.fecha_emision_origen = null; }
  const quitar = new Set();
  if (c.vigencia_contrato_desde) quitar.add('CONTRATO_POR_DEFINIR');
  if (c.fecha_emision) { quitar.add('EMISION_POR_DEFINIR'); quitar.add('MOD_NO_NUMERICO'); quitar.add('REVISAR_EMISION'); }
  return { campos: c, alertas: alertas.filter(a => !quitar.has(a)) };
}
// Recibo vigente: el período del pago que llevó la póliza al vencimiento actual; si no hay, el período anterior calculado.
// Recibo al cobro: el que sigue al vencimiento actual.
function recibosDePoliza(p, pagosPoliza = []) {
  const venc = p.fecha_vencimiento;
  if (!venc) return { vigente: null, cobro: null };
  const ciclo = mesesCiclo(p.forma_pago);
  const anc = Number(String(p.fecha_emision || p.vigencia_contrato_desde || venc).slice(8, 10)) || null;
  const pago = pagosPoliza.filter(x => x.periodo_hasta === venc && x.periodo_desde).sort((a, b) => String(b.fecha_pago).localeCompare(String(a.fecha_pago)))[0];
  const vigente = pago ? { desde: pago.periodo_desde, hasta: pago.periodo_hasta, origen: 'PAGO' } : { desde: addMonthsISO(venc, -ciclo, anc), hasta: venc, origen: 'CALCULADO' };
  return { vigente, cobro: { desde: venc, hasta: addMonthsISO(venc, ciclo, anc) } };
}
const alertasFechasPoliza = p => [!p.vigencia_contrato_desde && 'CONTRATO_POR_DEFINIR', !p.fecha_emision && 'EMISION_POR_DEFINIR'].filter(Boolean);
const ETIQUETA_ORIGEN = { ARCHIVO: 'Archivo', CALCULADA: 'Calculada', USUARIO: 'Usuario' };
// </reglas-fechas>

function esPolizaDeduccion(pol) {
  const fp = normalizeTextKey(pol && pol.forma_pago);
  return fp === 'deduccion';
}

function esAseguradoraINS(asegOrId) {
  const obj = typeof asegOrId === 'object' && asegOrId
    ? asegOrId
    : ((window.S && (S.idx.aseg.get(asegOrId) || S.cat.aseguradoras.find(a => a.id === asegOrId))) || {});
  return /instituto nacional de seguros|\bins\b/i.test(String(obj.nombre || ''));
}

function esTarifaEmision(pol, fechaRef = getTodayISO()) {
  if (esAseguradoraINS(pol.aseguradora_id)) {
    const mod = String(pol.mod_poliza || (String(pol.numero_poliza || '').length === 16 ? String(pol.numero_poliza).slice(-2) : '00')).padStart(2, '0');
    return mod === '00';
  }
  // Misma regla que el servidor: Emisión = primer año del contrato (todas las cuotas); Renovación desde el segundo año.
  const fEm = pol.fecha_emision || pol.vigencia_contrato_desde;
  if (fEm) return fechaRef < addMonthsISO(fEm, 12);
  return pol.tipo_movimiento === 'Emisión';
}

function polizaNoRenueva(pol) {
  const rt = pol.datos_rt || {};
  if (rt.periodo_corto) return true;
  const l = (typeof S !== 'undefined' && S.idx && S.idx.lin) ? S.idx.lin.get(pol.linea_id) : null;
  return !!(l && l.renovable === false);
}
// v4.3: en productos que no renuevan, la vigencia del contrato es el mismo período del recibo.
function lineaNoRenueva(lineaId) { const l = lineaId && ((typeof S !== 'undefined' && S.idx && S.idx.lin && S.idx.lin.get(lineaId)) || (S.cat.lineas || []).find(x => x.id === lineaId)); return !!(l && l.renovable === false); }
function polizaTienePago(pol) {
  if (typeof S === 'undefined' || !S.refsPoliza) return false;
  if (!S._polPag || S._polPagN !== S.refsPoliza.size) { S._polPag = new Set([...S.refsPoliza].map(k => k.split('|')[0])); S._polPagN = S.refsPoliza.size; }
  return S._polPag.has(pol.id);
}
function calcularCicloVida(pol, hoy = getTodayISO()) {
  if (pol.cancelada_manual) {
    const lbl = (CANCELACION_TIPOS.find(x => x[0] === pol.estatus_cancelacion) || [])[1] || 'Cancelada (sin motivo registrado)';
    return { estado: 'Cancelada', estatus: lbl, code: 'CANCELADA', diasRestantes30: 0, diasParaVencer: 999, enVentana30Preventiva: false };
  }
  // v4.2: productos que no renuevan (o RT de período corto) terminan al cubrir su período pagado.
  if (polizaNoRenueva(pol) && pol.fecha_vencimiento && polizaTienePago(pol)) {
    const vHasta = pol.vigencia_contrato_hasta || pol.fecha_hasta;
    if ((pol.datos_rt || {}).periodo_corto || !vHasta || pol.fecha_vencimiento >= vHasta) {
      return hoy >= pol.fecha_vencimiento
        ? { estado: 'Concluida', estatus: 'Concluida (no renueva)', code: 'CONCLUIDA', diasRestantes30: 0, diasParaVencer: 999, enVentana30Preventiva: false }
        : { estado: 'Vigente', estatus: 'Pagada (no renueva)', code: 'PAGADA', diasRestantes30: 30, diasParaVencer: 999, enVentana30Preventiva: false };
    }
  }
  const venc = pol.fecha_vencimiento;
  if (!venc) {
    return { estado: 'Vigente', estatus: pol.en_traspaso ? 'En Traspaso' : 'Pagada', code: pol.en_traspaso ? 'TRASPASO' : 'PAGADA', diasRestantes30: 30, diasParaVencer: 999, enVentana30Preventiva: false };
  }
  const limite = pol.fecha_limite_pago || addBusinessDaysISO(venc, 10);
  const diasParaVencer = diffDaysISO(hoy, venc);
  const dVenc = diffDaysISO(venc, hoy);
  const enVentana30Preventiva = diasParaVencer >= 0 && diasParaVencer <= DIAS_VENTANA;
  const esDed = esPolizaDeduccion(pol);
  const diasRestantes30 = esDed ? 999 : Math.max(0, DIAS_VENTANA - Math.max(0, dVenc));

  // Regla confirmada: Pólizas de Deducción NUNCA se cancelan automáticamente por >30 días
  if (dVenc > DIAS_VENTANA && !esDed) {
    return { estado: 'Cancelada', estatus: 'Cancelada por falta de pago', code: 'CANCELADA', diasRestantes30: 0, diasParaVencer, enVentana30Preventiva: false };
  }
  if (pol.en_traspaso) {
    return { estado: 'Vigente', estatus: 'En Traspaso (Com. Suspendida)', code: 'TRASPASO', diasRestantes30, diasParaVencer, enVentana30Preventiva };
  }
  if (hoy <= venc) {
    return {
      estado: 'Vigente',
      estatus: enVentana30Preventiva ? 'Al Cobro Preventivo' : 'Pagada',
      code: enVentana30Preventiva ? 'PREVENTIVO' : 'PAGADA',
      diasRestantes30,
      diasParaVencer,
      enVentana30Preventiva
    };
  }
  if (hoy <= limite) {
    return { estado: 'Vigente', estatus: 'En Período de Gracia', code: 'GRACIA', diasRestantes30, diasParaVencer, enVentana30Preventiva: false };
  }
  return {
    estado: 'Vigente',
    estatus: esDed ? 'Deducción en Trámite (>Límite)' : 'Vencida Rehabilitable',
    code: 'VENCIDA',
    diasRestantes30,
    diasParaVencer,
    enVentana30Preventiva: false
  };
}

function calcularComision({ monto, pagaIva = true, pctEmision = null, pctRenovacion = null, esEmision = false, pctAdmin = 0 }) {
  const primaNeta = pagaIva ? roundMoney(monto / 1.13) : roundMoney(monto);
  const pctRaw = esEmision ? pctEmision : pctRenovacion;
  // v4.6.0: % en blanco (null) = «sin definir»: la comisión queda en 0 marcada «por definir» (0 es un 0 % real).
  if (pctRaw === null || pctRaw === undefined || pctRaw === '' || Number.isNaN(Number(pctRaw))) {
    return { primaNeta, pctComision: null, comisionBruta: 0, pctAdmin: Number(pctAdmin || 0), comisionFinal: 0, porDefinir: true };
  }
  const pct = Number(pctRaw);
  const comisionBruta = roundMoney(primaNeta * pct / 100);
  const comisionFinal = roundMoney(comisionBruta - comisionBruta * Number(pctAdmin || 0) / 100);
  return { primaNeta, pctComision: pct, comisionBruta, pctAdmin: Number(pctAdmin || 0), comisionFinal, porDefinir: false };
}

function aplicarCobroAPoliza(pol, fechaPago, opts = {}) {
  const { reactivarCancelada = false, soloAjuste = false } = opts;
  const vidaActual = calcularCicloVida(pol, fechaPago);
  const esHistorico = !reactivarCancelada && !soloAjuste && pol.fecha_vencimiento && fechaPago < addDaysISO(pol.fecha_vencimiento, -DIAS_VENTANA);
  if (vidaActual.code === 'CANCELADA' && !reactivarCancelada && !soloAjuste && !esHistorico) {
    throw new Error(`La póliza ${pol.numero_poliza} está Cancelada. Autoriza su reactivación para aplicar el pago.`);
  }
  const snapshot = {
    fecha_vencimiento: pol.fecha_vencimiento,
    fecha_limite_pago: pol.fecha_limite_pago,
    vigencia_contrato_desde: pol.vigencia_contrato_desde || null,
    vigencia_contrato_hasta: pol.vigencia_contrato_hasta || null,
    mod_poliza: pol.mod_poliza || '00',
    numero_cuota: pol.numero_cuota,
    tipo_movimiento: pol.tipo_movimiento,
    cancelada_manual: !!pol.cancelada_manual
  };
  if (soloAjuste) return { poliza: { ...pol }, snapshot, tipoMovimiento: pol.tipo_movimiento || 'Renovación' };
  // v4.3: pago histórico = corresponde a un período ya cubierto (anterior al pendiente). Registra la comisión
  // pero no mueve el vencimiento. Se considera histórico si la fecha de pago es anterior al inicio de la
  // ventana preventiva (30 días antes del vencimiento pendiente).
  if (esHistorico) {
    return { poliza: { ...pol }, snapshot, tipoMovimiento: esTarifaEmision(pol, fechaPago) ? 'Emisión' : 'Renovación', historico: true };
  }
  const limite = pol.fecha_vencimiento ? (pol.fecha_limite_pago || addBusinessDaysISO(pol.fecha_vencimiento, 10)) : fechaPago;
  const diasVenc = pol.fecha_vencimiento ? diffDaysISO(pol.fecha_vencimiento, fechaPago) : 0;
  const rehab = (pol.fecha_vencimiento && fechaPago > limite && diasVenc <= DIAS_VENTANA) || (vidaActual.code === 'CANCELADA' && reactivarCancelada);
  const esPrimerAnio = esTarifaEmision(pol, fechaPago);
  const tipoPago = rehab ? 'Rehabilitación' : (esPrimerAnio ? 'Emisión' : 'Renovación');
  const gracia = Math.max(0, diffDaysISO(pol.fecha_vencimiento || fechaPago, limite)) || 10;
  const baseFecha = (vidaActual.code === 'CANCELADA' && reactivarCancelada && diasVenc > DIAS_VENTANA) ? fechaPago : (pol.fecha_vencimiento || fechaPago);

  const fEm = pol.fecha_emision || pol.vigencia_contrato_desde || baseFecha;
  const diaAncla = Number(String(fEm).slice(8, 10)) || null;
  const nuevoVenc = addMonthsISO(baseFecha, mesesCiclo(pol.forma_pago), diaAncla);

  // v4.5: si no se conoce el contrato (RT trimestral/semestral o archivo sin fecha), el pago no lo inventa: queda en blanco,
  // el año de contrato y el módulo no cambian, y lo indica el usuario en la ficha.
  let vigDesde = pol.vigencia_contrato_desde || null;
  let vigHasta = vigDesde ? (pol.vigencia_contrato_hasta || addMonthsISO(vigDesde, 12, diaAncla)) : null;
  let modAct = String(pol.mod_poliza || '00').padStart(2, '0');
  // v4.3: un producto que no renueva no abre un nuevo año de contrato al pagarse; queda Concluido al vencer.
  // v4.3: el año de contrato cambia cuando el período pagado pasa del fin del contrato, no cuando lo alcanza
  // (pagar la última cuota del año dejaba la póliza en el año siguiente y subía el módulo antes de tiempo).
  if (vigDesde && vigHasta && nuevoVenc > vigHasta && !polizaNoRenueva(pol)) {
    vigDesde = vigHasta;
    vigHasta = addMonthsISO(vigDesde, 12, diaAncla);
    if (/^\d+$/.test(modAct)) modAct = String(Number(modAct) + 1).padStart(2, '0');
  }

  const nueva = {
    ...pol,
    fecha_vencimiento: nuevoVenc,
    fecha_limite_pago: addBusinessDaysISO(nuevoVenc, gracia),
    vigencia_contrato_desde: vigDesde,
    vigencia_contrato_hasta: vigHasta,
    mod_poliza: modAct,
    numero_cuota: Number(pol.numero_cuota || 1) + 1,
    tipo_movimiento: modAct === '00' && esPrimerAnio ? 'Emisión' : 'Renovación',
    cancelada_manual: false
  };
  return { poliza: nueva, snapshot, tipoMovimiento: tipoPago, periodo: { desde: baseFecha, hasta: nuevoVenc } };
}
