// =========================================================================
// ARRANQUE SEGURO DE LA APLICACIÓN
// =========================================================================
(function bootstrapSmartSeguro() {
  const CFG = {
    supabaseUrl: 'https://uihsheavdujqdleypgeu.supabase.co',
    supabaseKey: 'sb_publishable_jUAH1nu5Ed5fEMrCblFqLA_8YGULC4n'
  };
  const arrancar = async () => {
    if (!window.supabase) {
      __ssShowFatal('No se pudo cargar la librería de Supabase (@supabase/supabase-js). Revisa tu conexión a internet.');
      return;
    }
    const rec = recDetectarURL();   // a24: se lee antes de crear el cliente (que limpia el hash)
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
    recRegistrarEventos();
    crearClienteAux = () => window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    setInterval(() => {
      const el = document.getElementById('cr-live-clock');
      if (el) el.textContent = `${fmtFecha(getTodayISO())} ${getCostaRicaTime24()}`;
    }, 1000);
    ui.restaurando = true;
    render();
    try {
      const enRec = await recArrancar(rec);   // a24: un enlace de recuperación no entra a la app hasta cambiar la contraseña
      const { data } = enRec ? { data: null } : await sb.auth.getSession();
      if (!enRec && !ui.recMod && data && data.session && data.session.user) {
        await cargarPerfil(data.session.user.id);
        await cargarDatos();
        S.vista = esSuper() && !S.sociedadId ? 'parametros' : 'dashboard';
      }
    } catch (e) {
      S.perfil = null;
      ui.f.loginErr = errMsg(e);
    }
    ui.restaurando = false;
    render();
  };
  if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', arrancar);
  else arrancar();
})();