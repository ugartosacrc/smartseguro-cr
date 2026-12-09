# CHANGELOG_ERRORES — SmartSeguro CR

## App v4.1.0 / BD v3.3 (2026-12-09)
Alcance: verificación UI, usuarios, WhatsApp §4.3, bitácora de envíos, conciliación persistente, filtros/ordenamiento.

### Errores encontrados y corregidos
1. **NULL en validaciones de RPC.** `if v_rol <> 'X'` con `v_rol` NULL da NULL (no verdadero) y dejaba pasar a usuarios sin perfil. *Regla:* validar `is null` explícito y usar `IS DISTINCT FROM`. Corregido en 6 RPC (migración v3.5) y verificado con pruebas de JWT simulado.
2. **Deriva entre archivo SQL y producción.** La BD real tenía objetos que el .sql no reflejaba. *Regla:* todo cambio se guarda como migración numerada y se consolida en el esquema (v3.3).
3. **Triggers redundantes** de verificación: se unificaron en `trg_verificacion_cliente` / `trg_verificacion_poliza`.
4. **Permisos faltantes detectados por pruebas, no por revisión:**
   * `notificaciones_log` sin grants a `authenticated` (v3.6b).
   * `linea_simbolos` sin INSERT/DELETE: el editor de símbolos habría fallado (v3.6c).
   * `pagos` sin UPDATE directo: cerrar conciliación fallaba. App ahora usa RPC `marcar_pagos_conciliados` (v3.6c).
5. `sociedades.codigo` no existe (es `codigo_sugese`); ambigüedad `polname||':'||polcmd` ("char") resuelta con `::text`.
6. `esUsd` con `/DOLAR/` sobre texto normalizado en minúsculas → `/dolar/`.
7. Prueba de humo: teléfono de prueba rechazado por el sanitizador (dato de prueba, no bug).

### Decisiones de negocio registradas
Código INS 550410 = SA-08-118; Incendio Multirriesgos 21 %; quincena 1–15/16–fin; `CENTRO_COS` omitido; vida (`UC…`) se asigna al verificar; símbolos faltantes se completan en mantenimiento de productos y la selección se limita a productos con el mismo símbolo.

### Verificación realizada
`node --check` OK; prueba de humo (Playwright, supabase-js simulado) de 11 vistas OK; pruebas SQL con JWT simulado: SUPERADMIN edita símbolos, ADMIN bloqueado por RLS, `marcar_pagos_conciliados` rechaza sin perfil y `anon`.
