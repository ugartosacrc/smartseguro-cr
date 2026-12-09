# Documento Maestro Unificado — SmartSeguro CR (`v3.2` / App `v4.1`)

> **Versión unificada vigente:** **`v3.3` (BD) / `v4.1.0` (App) · Documento Maestro `v3.2`** *(Consolida Fases 1, 2, 3, 4, 5, Contexto Operativo Sociedad/Intermediario y Motor de Conciliación de Reportes de Comisiones INS)*
>
> **Artefacto de Base de Datos:** `smartseguro_supabase_completo_v3_3.sql`
>
> **Artefacto de Aplicación:** `smartseguro_cr_v4_1_0.html` *(arquitectura limpia en 5 bloques `<script>`)*
>
> **Eslogan oficial:** **`Una administración inteligente y eficiente de la cartera de seguros para el Intermediario`**

---

## 1. Arquitectura General, Contexto Operativo e Identidad Visual

### 1.1 Terminología Oficial y Roles del Sistema
* **Denominación estándar:** Toda figura regulada ante SUGESE con licencia **`CS-`** (Corredor) o **`AS-`** (Agente) se denomina **`Intermediario`**.
* **Jerarquía única de 4 roles + Doble Función (`es_agente`):**
  1. **`SUPERADMIN`:** Gestión global de catálogos SUGESE, sociedades (`SC-`/`SA-`), padrón de intermediarios, identidad de aseguradoras y administración de BD.
  2. **`ADMIN` (Administrador de Sociedad):** Fijo en su sociedad (`sociedad_id`). Puede operar solo administración (`es_agente = false`) o **doble función (`es_agente = true`)** con cartera propia. Solo crea `AGENTE` (`Intermediario`) y `ASISTENTE` dentro de su sociedad.
  3. **`AGENTE` (`Intermediario`):** Opera exclusivamente su propia cartera (`owner_id = auth.uid()`).
  4. **`ASISTENTE`:** Opera ligado a un intermediario (`agente_id`) de su misma sociedad. **Nunca ve porcentajes ni montos de comisión** (ocultos en PostgreSQL mediante `RLS` y vistas `perfiles_operativos` / `pagos_operativos` con `security_invoker = on`).

### 1.2 Regla de Contexto Operativo (Sociedad + Intermediario Activo en Movimientos)
* **Separación entre Consulta y Escritura (`owner_id`):**
  * **En Consulta / Reportes:** `ADMIN` y `SUPERADMIN` (en la sociedad seleccionada) pueden visualizar toda la sociedad (`TODOS`) o filtrar por un intermediario específico.
  * **Indicador Persistente de Intermediario Activo para Movimientos (`🎯 Movimientos BD`):** En la barra superior y en pantallas de captura/alta (`Capturas`, `Asegurados`, `Pólizas`, `Cobros`) se muestra de forma explícita cuál es el **Intermediario destino/activo** para registros nuevos.
  * **Al cambiar de Sociedad (`SUPERADMIN`):** Reinicia automáticamente el intermediario activo a uno válido de la nueva sociedad seleccionada (o vacío si aún no tiene intermediarios), evitando asignar un `owner_id` de otra sociedad.
  * **Operación Transversal del `ADMIN` en Pagos y Cargas de Vencimientos:**
    * **Pagos:** El `ADMIN` puede aplicar pagos de pólizas correspondientes a **cualquier intermediario de su sociedad**; cada pago hereda automáticamente el `owner_id` de la póliza cobrada.
    * **Cargas de Vencimiento (Daños / RT):** Las pólizas que **ya existen en la sociedad** se actualizan y **se reparten automáticamente a la cartera (`owner_id`) del intermediario al que ya pertenecen**. El selector de intermediario destino en la compuerta aplica a las **pólizas y asegurados nuevos** (o cuando el `ADMIN` marque explícitamente reasignar).

### 1.3 Identidad Visual y Encabezamiento Cultural 12 Meses (Costa Rica)
* **Isotipo y Marca:** Escudo facetado azul marino (`#0b2545`), cian (`#0ea5e9`) y esmeralda (`#10b981`) con vector ascendente y el eslogan oficial **`Una administración inteligente y eficiente de la cartera de seguros para el Intermediario`**.
* **Encabezamiento Dinámico 12 Meses CR:** Adapta colores e ilustraciones SVG según el mes de Costa Rica (`America/Costa_Rica`), calculando astronómicamente cada año si **Semana Santa** cae en **Marzo** o **Abril** (morado litúrgico con Viacrucis) frente al mes de **Cierre de Verano y Playas**.
* **Aseguradoras:** Nombre corto complementario (`INS`, `ASSA`, `MAPFRE`, `QUÁLITAS`, `LAFISE`, `MNK`), logo configurable y tinte pastel suave + borde de acento de 4 px (`border-left`) en listados y fichas.

---

## 2. Reglas de Negocio del Sector Seguros (Costa Rica)

### 2.1 Vigencias, Día Ancla y Ciclo de Vida de Pólizas
* **Dos Vigencias + Día Ancla (`fecha_emision`):**
  1. **Vigencia del Contrato (Anual):** `fecha_emision` (día ancla de cobro, ej. día `31`), `vigencia_contrato_desde` y `vigencia_contrato_hasta` (`+12 meses`).
  2. **Vigencia de Pago:** `fecha_pago_desde` y `fecha_vencimiento` (calculada respetando el día ancla).
* **Estados del Ciclo de Vida (`America/Costa_Rica`):**
  1. **`Pagada` / `Vigente al Día` (`hoy <= fecha_vencimiento`):** Vigente dentro de su período pagado. Si `0 <= días para vencer <= 30`, entra automáticamente en **`Próximos Vencimientos`** (`Al Cobro Preventivo`); si no venía en el reporte importado de la aseguradora, muestra **`⚠️ No está en la lista de vencimientos — Revisar`**.
  2. **`En Período de Gracia` (`fecha_vencimiento < hoy <= fecha_limite_pago`):** Período de gracia definido por la fecha **`Último día para pagar` (`fecha_limite_pago`)** del reporte o, en su defecto, **10 días hábiles** estimados editables.
  3. **`Vencida Rehabilitable` (`hoy > fecha_limite_pago` hasta cumplir 30 días post-vencimiento):** Una vez superado el Último día de pago (`hoy > fecha_limite_pago`), pasa a Vencida Rehabilitable (hasta cumplir 30 días post-vencimiento) y luego a Cancelada. Al pagarse en esta etapa se registra como **`Rehabilitación`**.
  4. **`Cancelada` (`hoy > fecha_vencimiento + 30 días` o `cancelada_manual = true`):** Queda inactiva en históricos (**nunca se borra**).
  5. **Excepción Pólizas de `Deducción`:** Si `forma_pago = 'Deducción'`, **nunca se cancela automáticamente** por superar los 30 días; solo pasa a `Cancelada` bajo criterio explícito del usuario.
  6. **Estado `En Traspaso` (Fase 4):** Póliza vinculada a un traspaso de cartera entre sociedades; mantiene cobertura operativa pero **suspende temporalmente la liquidación de comisión** hasta registrar el oficio de confirmación de la aseguradora.

### 2.2 Reglas Específicas por Aseguradora (`INS` y Base Extensible)
* **INS (Instituto Nacional de Seguros):**
  * **Daños / Generales:** 16 caracteres (`LOC` 2 + `MASTECO` 2 + `SYMB` 3 + `NOPOLIZA` 7 + `MOD` 2). `LOC = 02` $\rightarrow$ `USD`; otro $\rightarrow$ `CRC`.
  * **Riesgos del Trabajo (`RT`):** 7 dígitos (`CRC`).
  * **Regla `MOD`:** `MOD = '00'` = primer año contractual (**todas las cuotas** cobran `% Emisión`); `MOD >= '01'` = renovaciones sucesivas (**todas las cuotas** cobran `% Renovación`).

### 2.3 Monedas, Tipo de Cambio BCCR y Fórmula Contable
* `CRC` y `USD` siempre separados; `USD` muestra referencia en colones al **TC Venta BCCR**.
* Histórico BCCR guarda máximo 1 fila diaria, agregando otra solo si cambia Compra o Venta.
* **Comisión (calculada en servidor):** `Prima Bruta` $\rightarrow$ `Prima Neta` (`÷ 1.13` si lleva 13% IVA) $\rightarrow$ `Comisión Bruta` (`% Emisión` o `% Renovación`) $\rightarrow$ `Neto Intermediario` (`− % Admin. Cartera`). Cortes quincenales INS: **Corte 1 (`1–15`)** y **Corte 2 (`16–fin de mes`)**.

---

## 3. Apartado Especial: Motor de Conciliación de Reportes de Comisiones de la Aseguradora (`INS` y Evolución Continua)

> **Nota de Evolución Continua:** Este módulo queda diseñado como un motor extensible por aseguradora para mejorar continuamente en futuras versiones (adaptadores multi-aseguradora, reglas de retenciones fiscales y aprendizaje de ajustes).

### 3.1 Estructura y Reglas Validadas para Reportes Quincenales INS (`COMISIONES I Q` / `II Q`)
1. **Identificación de Póliza (16 caracteres INS):**
   * `LOC` (`01` = Colones `CRC`, `02` = Dólares `USD`) + `MASTECO` (2) + `SYMB` (3) + `NOPOLIZA` (7) + `MOD` (2), con búsqueda de respaldo por los primeros 14 caracteres (`LOC + MASTECO + SYMB + NOPOLIZA`) ante cambios de módulo en renovación.
2. **Fechas en Formato `AAAAMMDD`:**
   * Todas las fechas del reporte de comisiones del INS se interpretan mediante `parseInsDateAAAAMMDD` (`YYYYMMDD` $\rightarrow$ `YYYY-MM-DD`).
3. **Dos Comisiones Siempre Separadas (`CRC` y `USD`):**
   * Se mantienen y liquidan **dos comisiones independientes**: una en **Colones (`CRC`, `LOC = 01`)** y otra en **Dólares (`USD`, `LOC = 02`)**.
4. **Campo `INDICADOR` (Cobros Positivos vs. Deducciones por Ajuste o Cancelación):**
   * El campo **`INDICADOR`** determina la naturaleza de cada línea:
     * **Cobro positivo (`PAGO_REINT > 0`):** Comisión pagada por el INS sobre un recibo cobrado.
     * **Deducción (`PAGO_REINT < 0`):** Rebajo de comisión por ajuste de disminución de prima o por devolución al cliente ante una **cancelación anticipada** de póliza.
5. **Agrupación Obligatoria por Número de Póliza y Moneda (`SUM(PAGO_REINT)`):**
   * Todas las líneas de un mismo corte quincenal se agrupan por **`(NumeroPoliza, Moneda)`**, conservando el detalle de cada movimiento (`INDICADOR`, fecha `AAAAMMDD`, documento y `PAGO_REINT`) y calculando el saldo neto consolidado:
     $$\text{Comisión Neta Reportada}(\text{Póliza}, \text{Moneda}) = \sum_{i=1}^{n} \text{PAGO\_REINT}_i$$

### 3.2 Matriz de Conciliación Bidireccional de Comisiones (`CRC` y `USD`)
1. **En Sistema (pagado en plazo con recibo de control) y NO en Reporte INS:** Bandeja de seguimiento/reclamo ante la aseguradora con recibo de control y monto esperado.
2. **En Reporte INS (`INDICADOR` = Cobro) y NO pagado en Sistema:** Actualización manual guiada bajo revisión del usuario para registrar el pago y mantener vigente la póliza.
3. **Diferencia entre `SUM(PAGO_REINT)` y Comisión Bruta del Sistema:** Comparación lado a lado; bajo aprobación del usuario actualiza la comisión bruta/porcentaje real de esa línea sin alterar el histórico pasado.
4. **Deducción (`INDICADOR` = Deducción / `PAGO_REINT < 0`):** Se descuenta de la comisión bruta total recibida de la aseguradora en la moneda correspondiente (`CRC` o `USD`) antes de aplicar el `% Admin. Cartera`, y alerta si la póliza sigue vigente en el sistema para confirmar su cancelación.

---

## 4. Plan de Fases Unificado (Fases 1 a 5)

* **Fase 1 (Base SQL + RLS + Reglas INS):** Esquema PostgreSQL completo, vistas `security_invoker = on`, triggers de cálculo de comisión y bitácora.
* **Fase 2 (Transacciones ACID + Roles):** RPCs `registrar_pago_atomico`, `revertir_pago_atomico`, `limpiar_datos_sociedad`, deduplicación de lotes `UPSERT` y bloqueo de login sin perfil activo.
* **Fase 3 (Identidad Visual, 12 Meses CR, Notificaciones Verificadas y Reportería):** Tema cultural 12 meses, emblemas/colores por aseguradora, edición completa de usuarios/pólizas/asegurados, Modo de Prueba por sesión (sin alterar contactos reales en BD), notificaciones exclusivas a contactos `🛡️ Verificado`, alerta matutina `7:00 a.m.` al Intermediario y 5 reportes gerenciales (`Excel`/`PDF`).
* **Fase 4 (Traspasos de Cartera entre Sociedades — `historial_afiliacion`):**
  * Traslado de un intermediario (`CS-` / `AS-`) a otra sociedad con copia de asegurados y pólizas vigentes en estado **`En Traspaso`**.
  * **Suspensión temporal de comisión** (`comision_suspendida = true`) mientras la póliza esté `En Traspaso`, liberándose al registrar el **oficio de confirmación de la aseguradora** (o registrando rechazo en bitácora).
* **Fase 5 (Motor de Conciliación de Reportes de Comisiones de la Aseguradora — Evolución Continua):**
  * **5.º Canal de Captura:** Importación de reportes quincenales de comisiones (`INS` y extensible a otras aseguradoras), agrupación por `(NumeroPoliza, Moneda)` sobre `PAGO_REINT`, lectura de `INDICADOR` (cobros vs. deducciones/cancelaciones) y almacenamiento auditado de cortes conciliados (`conciliaciones_comisiones` + `conciliaciones_comisiones_detalle`).

---

## 5. Arquitectura Técnica y Guía para Programadores

1. **Bloque 1 — Escudo Diagnóstico Temprano:** Captura `window.onerror` y `unhandledrejection` para mostrar diagnóstico claro en `#app-root`.
2. **Bloque 2 — Utilidades CR, Identidad Visual y Motor de Reglas:** Manejo de fechas `America/Costa_Rica`/`UTC`, día ancla (`addMonthsISO`), cálculo astronómico de Semana Santa (`easterSundayMonth`), identidad de aseguradoras (`asegVisual`), ciclo de vida (`calcularCicloVida` con excepción `Deducción` y `En Traspaso`) y cálculo de comisiones (`calcularComision`).
3. **Bloque 3 — Parsers Excel/PDF y Conciliación:** Lectura de Vencimientos Daños/RT, Cajero Virtual PDF (`pdf.js`), Comprobante Individual PDF, **Parser de Reporte de Comisiones INS (`parseReporteComisionesINS`)** y conciliación bidireccional anti-duplicados (`S.refsPoliza`).
4. **Bloque 4 — Capa de Datos Supabase (`ACID` + `RLS`):** `fetchAll` paginado, `deduplicarLoteConflict` antes de `upsertChunks`, reparto automático de pólizas existentes por `owner_id` al importar vencimientos, y llamadas `RPC` atómicas.
5. **Bloque 5 — Vistas Operativas, Contexto Sociedad/Intermediario, Traspasos (F4) y Conciliación Comisiones (F5):** Delegación centralizada de eventos (`ACC`, `FORMS`, `CAMBIOS`, `ARCHIVOS`) y base estructurada para el Manual de Usuario.

---

## 6. Novedades v3.2 (BD v3.3 / App v4.1.0)

### 6.1 Verificación de datos (pólizas y asegurados)
* **Póliza verificada** protege su **producto (línea)**: queda bloqueado en pantalla y por trigger en BD. Desbloquea `SUPERADMIN`, `ADMIN` de la misma sociedad o el `AGENTE` dueño (queda en bitácora). La verificación registra quién y cuándo (`verificado_por`, `verificado_en`).
* **Producto provisional** (`linea_provisional`): el importador asigna línea por **símbolo**; si el símbolo coincide con varios productos o con ninguno, queda provisional hasta verificarse. Pólizas de vida (`UC…`) no tienen formato fuente: el producto se asigna al verificar.
* **Mantenimiento de símbolos (prioridad):** los símbolos faltantes se completan en el mantenimiento de productos (`linea_simbolos`, edita `SUPERADMIN`). Al asignar producto a una póliza solo se ofrecen productos con **el mismo símbolo**.
* **Asegurado con dos indicadores:** `identidad_verificada` y `contacto_verificado`; `verificado` = ambos. **Las notificaciones solo salen a contactos verificados** (`contacto_verificado`).
* **Cesión de póliza:** cliente existente → solo se asigna; cliente nuevo → se crea ya verificado en ese momento.

### 6.2 Usuarios
* Nunca se eliminan; solo se editan o inactivan. El `SUPERADMIN` jamás se inactiva ni se elimina (y siempre debe quedar al menos uno activo, trigger `fn_guardia_superadmin`).
* **Doble candado:** inactivar un perfil también bloquea el inicio de sesión en Supabase Auth.
* **Cambio de correo de acceso:** `SUPERADMIN` a cualquiera; `ADMIN` solo a `AGENTE`/`ASISTENTE` de su sociedad (RPC `admin_cambiar_correo_usuario`). Contraseña vía correo de restablecimiento.

### 6.3 Notificaciones y WhatsApp (§4.3 aplicado)
* Web: pestaña externa dedicada (`target="_blank" rel="noopener noreferrer"`; lotes con `window.open(url,'SmartSeguroWA')`). Escritorio: sin `window.location.href` en `setInterval` (apertura por protocolo mediante iframe oculto). Límites de URL: Web 6000 y Escritorio 1800 caracteres; si se excede se abre el chat sin texto y se ofrece **Copiar mensaje**. Un popup bloqueado detiene el lote con aviso.
* **Bitácora de envíos** (`notificaciones_log`, inmutable, RLS select/insert): usuario, canal, destino real (respeta Modo de Prueba), estado y `modo_prueba`. Nueva pestaña «4. Bitácora de envíos».

### 6.4 Conciliación de comisiones persistente
* Botones **Guardar borrador** (`EN_REVISION`) y **Cerrar conciliación** (`CERRADA`) sobre `conciliaciones_comisiones` / `_detalle`. Se reutiliza el borrador del mismo archivo y fecha de corte; una `CERRADA` no se reescribe; cerrar exige 0 registros `PENDIENTE`.
* Al cerrar, los pagos conciliados se marcan con la RPC **`marcar_pagos_conciliados`** (la app no tiene UPDATE directo sobre `pagos`).
* Tarjetas de «esperadas no pagadas» por moneda con antigüedad. `CRC` y `USD` siguen separados.
* Reglas confirmadas: quincena 1–15 / 16–fin; en `I Q` la deducción usa `FEC_PAGADO` = fecha de corte; `CENTRO_COS` se omite; código INS `550410` = `SA-08-118`; Incendio Multirriesgos 21 %.

### 6.5 Filtros y ordenamiento
Todas las tablas operativas tienen buscador, filtros por estado y encabezados ordenables: Asegurados (`DEPURAR`, sin identidad, sin contacto, verificados), Pólizas (sin línea, provisional, no verificada, verificada), Cobros, Traspasos, Notificaciones, Bitácora de envíos, Conciliación de comisiones, Conciliación de cajero y Usuarios.

### 6.6 Seguridad (BD)
* RPC sensibles con `security definer`, `search_path` fijo, validación explícita de NULL e `IS DISTINCT FROM`; ejecución revocada a `public`/`anon`.
* `authenticated` no escribe directamente en `pagos`: solo por RPC.

### 6.7 Pendientes conocidos
1. Activar *leaked password protection* en Supabase Auth (acción de Oscar).
2. Edge Function para crear usuarios de forma atómica (hoy un usuario sin perfil no tiene rol ni acceso).
3. Prueba real de WhatsApp Escritorio (iframe) y de bloqueo de popups en navegador.
4. 56 filas «Por confirmar» del catálogo; símbolos faltantes; validación de exención de IVA.
5. Vincular `sugese_intermediarios.sociedad_id` (equivalencias DAVIBANK, MONGE, NEXO, WTW sin confirmar).
6. Estimación de comisión en UI vs trigger (DIRECTO/tope) por alinear; decisión de comisión por moneda.
7. Limpieza de rendimiento (índices duplicados, `auth.uid()` envuelto, políticas solapadas, índices de FK, esquema `respaldo_20261208`).
8. **Script de limpieza para producción** (respaldo previo; borra pólizas, asegurados, pagos, notificaciones, bitácora, conciliaciones, historial_afiliacion; conserva catálogos, 4 usuarios, tipo_cambio_historial, parametros_sociedad): preparado en diseño, **no ejecutado**.
