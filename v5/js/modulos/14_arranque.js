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
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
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
      const { data } = await sb.auth.getSession();
      if (data && data.session && data.session.user) {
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