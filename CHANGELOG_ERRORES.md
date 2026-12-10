# CHANGELOG_ERRORES — SmartSeguro CR

## App v4.3.0 / BD v3.8 (2026-12-09) — hallazgos de las pruebas en vivo
Alcance: ciclo de la comisión (En espera → Pagada) y reporte de reclamo, importación por identidad de 14 caracteres, multipóliza, vía 2 con tarjeta del asegurado, compuerta en dos pasos, RT renovación/abono, pagos históricos, pantalla y parámetros.

### Errores encontrados y corregidos
1. **No se podía guardar ningún % de comisión ni «Habilitada».** El disparador `fn_auditar_comisiones` usaba `NEW.id` en `sociedad_lineas`, que no tiene `id` (PK sociedad + línea): «record "new" has no field "id"». `sociedad_lineas` estaba vacía. *Regla:* revisar los disparadores de auditoría al cambiar la clave de una tabla.
2. **Pagos de períodos ya cubiertos adelantaban el vencimiento** (pólizas con vencimiento en 2027 y 2028 tras cargar el Cajero Virtual de meses anteriores). *Regla:* un pago anterior a la ventana preventiva es histórico: registra comisión y no mueve el vencimiento.
3. **Varios archivos de vencimientos: ganaba el último cargado** aunque tuviera un vencimiento más viejo. *Regla:* se conserva el vencimiento más reciente y nunca se retrocede el registrado.
4. **Póliza duplicada al cambiar de módulo.** *Regla:* identidad de Daños = 14 primeros caracteres.
5. **Placa sin clase guardada como `_00_XXXXXX`.** El valor se recortaba antes de leer la clase vacía.
6. **RENOV_ABON leído como número de cuota.** Es 1 = renovación, 2 = abono.
7. **Multipóliza no permitía seleccionar** y no sumaba los montos.
8. **Aviso de modo de prueba con la casilla apagada.** Había tres marcas (global, por usuario y por sesión); queda solo la de sesión.
9. **Productos que no renuevan abrían un nuevo año de contrato al pagarse.** Ahora la vigencia = período del recibo y no sube el módulo.
10. **La edición del asegurado ponía «Física» cuando el tipo no se podía deducir.** Ahora queda «Tipo por definir» y el usuario lo elige.
11. **«Precargar desde Padrón» al crear usuario no hacía nada.** Comparaba el id numérico del padrón con texto (mismo error que «Vincular» en v4.2). *Regla:* comparar ids del padrón con `String()`.
12. **Identificaciones `615582E12` y `61591E12`.** El archivo traía la cédula como texto en notación científica (`6.15582E+12`); los dígitos ya venían perdidos y se creaban asegurados con cédula inválida. *Regla:* una identificación `dígitos E dígitos` nunca se guarda: se reconoce por el valor guardado (`identificacion_archivo`) o por la póliza existente; si no, alerta urgente y el usuario la corrige una sola vez.

### Verificación realizada
`node --check` de los 5 bloques OK. Prueba en Chrome sin interfaz (Supabase simulado) como SUPERADMIN y AGENTE: todas las vistas sin errores de consola; pruebas puntuales de comisión en espera → pagada y reporte de reclamo, tarjeta del asegurado en vía 2, compuerta en dos pasos, alerta urgente de identificación dañada, productos que no renuevan en el listado, placas, prefijo de 14 caracteres, depuración entre archivos, pago histórico, RT abono, creación de usuario inactivo desde el padrón. Migraciones v3.8a, v3.8, v3.8b y v3.8c aplicadas en producción; la corrección de auditoría se probó con inserción y actualización revertidas. Pendiente: prueba con datos reales tras «limpia la base».

## App v4.2.0 / BD v3.7 (2026-12-09) — Fases 2 a 5 del plan v4.2
Alcance: comisiones con base del catálogo, migración v3.7 (asegurados, catálogo geográfico, cancelaciones, padrón, rendimiento), pantallas de asegurados, pólizas, conciliación y padrón, y encabezado en tres zonas.

### Errores encontrados y corregidos
1. **Comisiones en 0.** Marcar una línea como activa creaba la fila de `sociedad_lineas` con 0 % y anulaba la base del catálogo; además la pantalla nunca usaba la base. *Regla:* `NULL` en `sociedad_lineas` = usar la base; `tarifaEfectiva` aplica la misma regla que `fn_calcular_comision_pago` (agente directo 0 % admin., 20 % si no está definido, tope anual).
2. **«Vincular» del padrón no abría.** El id de `sugese_intermediarios` es numérico y se comparaba con el texto del botón. *Regla:* comparar ids con `String()`.
3. **El nombre de la sociedad se cortaba.** El selector tenía ancho fijo; ahora el nombre va en dos líneas y el letrero del mes no ocupa la zona derecha (en la primera versión la empujaba y dejaba el centro en 230 px; detectado en la prueba de navegador).
4. **Casillas de selección.** Faltaban en Pólizas y en «En Pagos (NO en Vencimientos)».
5. **Barra de progreso del pie de página.** Restituida (`progreso()`; se actualiza sin redibujar la página).

### Verificación realizada
`node --check` de los 5 bloques OK. Migración v3.7 aplicada en producción y comprobada: 7 provincias, 84 cantones, 490 distritos, 119 de 121 asegurados con tipo de identificación deducido, 0 políticas con `auth.uid()` sin envolver. Prueba de navegador (Chrome sin interfaz, Supabase simulado con datos ficticios) como SUPERADMIN y como AGENTE: dashboard, asegurados (ficha y edición con listas dependientes), pólizas (ficha RT, edición RT, cancelación con motivo, selección), conciliación, capturas, reportería, comisiones, padrón, ubicaciones y traspasos, sin errores de consola. Pendiente: prueba con datos reales.

## App v4.1.1 / BD v3.3 sin cambios (2026-12-09) — Fase 1 del plan v4.2
Alcance: que un recibo del Cajero Virtual se aplique de punta a punta, y lectura correcta de vencimientos Daños/RT.

### Errores encontrados y corregidos
1. **`pagos_origen_check` al crear por Vía 2 / Recibo individual.** La app enviaba `origen = 'RECIBO_INDIVIDUAL'`; la BD solo acepta `CAJERO`, `COMPROBANTE`, `EXTERNO`, `MANUAL`. *Regla:* constante `ORIGENES_PAGO` igual al CHECK de la BD; Vía 2 usa `CAJERO`, Recibo individual usa `COMPROBANTE`.
2. **Vía 2 creaba "Emisión" con período de 1 mes.** Ahora crea **Renovación**, módulo `01` si el número no lo trae, y al cambiar la forma de pago recalcula el período pagado (`recibo-forma`). La póliza queda pendiente de verificación y el recibo pasa a Aplicados en la conciliación.
3. **Teléfonos de Daños vacíos.** El INS trae `88172861 8` (segundo número cortado). `sanitizePhone8` toma el primer número completo de 8 dígitos. `telefonoCliente` descarta números genéricos (`22876000`).
4. **RT: nunca reconocía emisión y la cuota quedaba en 1.** `RENOV_ABON` es el número de cuota; `TIPO` = meses (12/6/3); FDESDE–FHASTA = período a pagar. Contrato = FDESDE − (cuota − 1) × meses, +12 meses. Movimiento Renovación, salvo que la póliza ya exista como Emisión (`conservarMovimiento`). Se guarda `modalidad` (DESCRIPCIO sin paréntesis), cuota y período en `datos_rt`.
5. **RT: nombres de personas físicas pegados** ("GEORGINA MERCEDLEON"). La unión por trozos de 15 caracteres aplica solo a jurídicas.
6. **Cédulas DIMEX en notación científica.** SheetJS con `raw:false` devolvía `1.156E+11`. `leerHojaFilas` usa el valor real en enteros de 10+ dígitos.

### Verificación realizada
`node --check` de los 5 bloques OK; pruebas de `sanitizePhone8`, `telefonoCliente`, `addMonthsISO` negativo y `parseVencimientosRT` con 10 filas reales del usuario; prueba de SheetJS 0.18.5 confirmando el error de DIMEX y su corrección. Pendiente: prueba real en navegador (cajero → listos → Vía 2 → historial de pagos).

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
