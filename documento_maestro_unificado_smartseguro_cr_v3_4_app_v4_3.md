# Documento Maestro Unificado — SmartSeguro CR (`v3.4` / App `v4.3`)

> **Versión unificada vigente:** **`v3.8` (BD) / `v4.3.0` (App) · Documento Maestro `v3.4`** *(Consolida Fases 1 a 5, Contexto Operativo Sociedad/Intermediario, Motor de Conciliación de Comisiones INS, el plan v4.2 y los hallazgos de las pruebas en vivo del 8 y 9 dic 2026)*
>
> **Artefactos de Base de Datos:** `smartseguro_supabase_completo_v3_8.sql` (consolidado para base nueva = v3.3 + v3.7 + v3.8a + v3.8 con 3.8b y 3.8c). Pendiente de aprobación: `migracion_v3_8d_rls.sql`
>
> **Artefacto de Aplicación:** `smartseguro_cr_v4_3_0.html` (publicado como `index.html`) *(arquitectura limpia en 5 bloques `<script>`)*
>
> **Eslogan oficial:** **`Una administración inteligente y eficiente de la cartera de seguros para el Intermediario`**

---

## 1. Arquitectura General, Contexto Operativo e Identidad Visual

### 1.1 Terminología Oficial y Roles del Sistema
* **Denominación estándar:** Toda figura regulada ante SUGESE con licencia **`CS-`** (Corredor) o **`AS-`** (Agente) se denomina **`Intermediario`**.
* **Jerarquía única de 4 roles + Doble Función (`es_agente`):**
  1. **`SUPERADMIN`:** Gestión global de catálogos SUGESE, sociedades (`SC-`/`SA-`/`AD`), padrón de intermediarios (activar, desactivar y trasladar entre sociedades), catálogo geográfico, identidad de aseguradoras y administración de BD. Todos los catálogos cargados desde SUGESE son una base inicial que el `SUPERADMIN` puede modificar.
  2. **`ADMIN` (Administrador de Sociedad):** Fijo en su sociedad (`sociedad_id`). Puede operar solo administración (`es_agente = false`) o **doble función (`es_agente = true`)** con cartera propia. Solo crea `AGENTE` (`Intermediario`) y `ASISTENTE` dentro de su sociedad. Vincula a su sociedad intermediarios **activos, sin sociedad y del tipo que le corresponde** (corredores `CS` para una correduría, agentes `AS` para una agencia) mediante la RPC `vincular_intermediario`.
  3. **`AGENTE` (`Intermediario`):** Opera exclusivamente su propia cartera (`owner_id = auth.uid()`).
  4. **`ASISTENTE`:** Opera ligado a un intermediario (`agente_id`) de su misma sociedad. **Nunca ve porcentajes ni montos de comisión** (ocultos en PostgreSQL mediante `RLS` y las vistas `perfiles_operativos` / `pagos_operativos`).

### 1.2 Regla de Contexto Operativo (Sociedad + Intermediario Activo en Movimientos)
* **Separación entre Consulta y Escritura (`owner_id`):**
  * **En Consulta / Reportes:** `ADMIN` y `SUPERADMIN` (en la sociedad seleccionada) pueden visualizar toda la sociedad (`TODOS`) o filtrar por un intermediario específico.
  * **Indicador `🎯 Intermediario activo` (encabezado), según el rol:**
    * `AGENTE`: muestra su propia cartera, sin opción de cambiarla.
    * `ASISTENTE`: muestra el intermediario al que apoya.
    * `ADMIN` / `SUPERADMIN`: selector con todos los intermediarios de la sociedad, con opción de elegir uno.
  * **Al cambiar de Sociedad (`SUPERADMIN`):** Reinicia automáticamente el intermediario activo a uno válido de la nueva sociedad seleccionada (o vacío si aún no tiene intermediarios), evitando asignar un `owner_id` de otra sociedad.
  * **Operación Transversal del `ADMIN` en Pagos y Cargas de Vencimientos:**
    * **Pagos:** El `ADMIN` puede aplicar pagos de pólizas correspondientes a **cualquier intermediario de su sociedad**; cada pago hereda automáticamente el `owner_id` de la póliza cobrada.
    * **Cargas de Vencimiento (Daños / RT):** Las pólizas que **ya existen en la sociedad** se actualizan y **se reparten automáticamente a la cartera (`owner_id`) del intermediario al que ya pertenecen**. El selector de intermediario destino en la compuerta aplica a las **pólizas y asegurados nuevos** (o cuando el `ADMIN` marque explícitamente reasignar).

### 1.3 Identidad Visual y Encabezamiento Cultural 12 Meses (Costa Rica)
* **Isotipo y Marca:** Escudo facetado azul marino (`#0b2545`), cian (`#0ea5e9`) y esmeralda (`#10b981`) con vector ascendente y el eslogan oficial.
* **Encabezado en tres zonas (v4.2):** izquierda logo y eslogan; centro tipo y código de la sociedad, **nombre completo en dos líneas** e intermediario activo; derecha tipo de cambio BCCR, usuario, rol y Salir. El cambio de sociedad (`SUPERADMIN`) es un selector compacto «⇄ Cambiar sociedad».
* **Encabezamiento Dinámico 12 Meses CR:** Colores e ilustraciones SVG según el mes de Costa Rica (`America/Costa_Rica`); en v4.2 las ilustraciones son más grandes y visibles y ocupan el fondo del lado derecho sin tapar los controles. Se calcula cada año si **Semana Santa** cae en **Marzo** o **Abril** frente al mes de **Cierre de Verano y Playas**.
* **Aseguradoras:** Nombre corto complementario (`INS`, `ASSA`, `MAPFRE`, `QUÁLITAS`, `LAFISE`, `MNK`), logo configurable y tinte pastel suave + borde de acento de 4 px en listados y fichas.
* **Listas (v4.2):** todas las tablas tienen encabezado fijo y desplazan solo las filas; el pie de página muestra una **barra de progreso** de los procesos en curso.

---

## 2. Reglas de Negocio del Sector Seguros (Costa Rica)

### 2.1 Vigencias, Fecha de Emisión y Ciclo de Vida de Pólizas
* **Dos Vigencias + Fecha de emisión (`fecha_emision`, día de cobro):**
  1. **Vigencia del Contrato (Anual):** `fecha_emision`, `vigencia_contrato_desde` y `vigencia_contrato_hasta` (`+12 meses`).
  2. **Vigencia de Pago:** período pagado y `fecha_vencimiento` (calculada respetando el día de la fecha de emisión). Al pagar, el próximo vencimiento se corre según la forma de pago y el «Último día para pagar» se recalcula para el nuevo período (lo trae la próxima carga o se estiman 10 días hábiles).
* **Estado y estatus (`America/Costa_Rica`):** el **estado** es la condición general (`Vigente`, `Cancelada`, `Concluida`) y el **estatus** el detalle.
  1. **`Pagada` (`hoy <= fecha_vencimiento`):** Si `0 <= días para vencer <= 30`, entra en **`Al Cobro Preventivo`**; si no venía en el reporte importado, muestra **`⚠️ No está en la lista de vencimientos — Revisar`**.
  2. **`En Período de Gracia` (`fecha_vencimiento < hoy <= fecha_limite_pago`):** «Último día para pagar» del reporte o, en su defecto, **10 días hábiles**.
  3. **`Vencida Rehabilitable`:** pasado el último día de pago y hasta 30 días después del vencimiento. Al pagarse se registra como **`Rehabilitación`**.
  4. **`Cancelada` — estatus separados para trazabilidad (no se unifican):**
     * **Cancelada por falta de pago:** automática a más de 30 días del vencimiento.
     * **Cancelada a solicitud del cliente** (`SOLICITUD_CLIENTE`), **Cancelada por la aseguradora** (`ASEGURADORA`) y **Trasladada a otro intermediario** (`TRASLADO`): manuales; piden fecha, motivo y observación, y guardan el usuario (`estatus_cancelacion`, `cancelacion_fecha`, `cancelacion_motivo`, `cancelacion_por`). Cancelar y reactivar quedan en `historial_estado`. Nunca se borra.
  5. **`Concluida` (no renueva):** productos con «Renueva» = No (`lineas.renovable = false`) y pólizas RT de **período corto**: al cubrir su período pagado se dan por concluidas; no generan avisos de cobro.
  6. **Excepción Pólizas de `Deducción`:** nunca se cancelan automáticamente por superar los 30 días; solo bajo criterio explícito del usuario.
  7. **Estado `En Traspaso` (Fase 4):** mantiene cobertura operativa pero **suspende la liquidación de comisión** hasta registrar el oficio de confirmación de la aseguradora.

### 2.2 Reglas Específicas por Aseguradora (`INS` y Base Extensible)
* **INS — Daños / Generales:** 16 caracteres (`LOC` 2 + `MASTECO` 2 + `SYMB` 3 + `NOPOLIZA` 7 + `MOD` 2). `LOC = 02` → `USD`; otro → `CRC`. El módulo no se muestra aparte en pantalla porque ya va en el número.
* **Regla `MOD`:** `MOD = '00'` = primer año contractual (todas las cuotas cobran `% Emisión`); `MOD >= '01'` = renovaciones (todas las cuotas cobran `% Renovación`).
* **Vencimientos de Daños (v4.2):**
  * **Teléfono:** se toman los 8 dígitos del inicio; lo que sigue al espacio es un segundo número cortado y se descarta.
  * **Placa → Referencia:** formato `CLASE_00_NÚMERO`; el `00` se descarta. `PAR` y `000` (relleno) = particular, se muestra solo el número (`BVX293`); `CL` carga liviana, `C` carga, `EE` equipo especial, `SIN` sin placa definida (hasta 6 dígitos), `MOT` motocicleta, se muestran como `CLASE-NÚMERO`. Una clase desconocida se muestra igual, con aviso de revisión.
* **INS — Riesgos del Trabajo (`RT`, 7 u 8 dígitos, `CRC`; lo venden INS y MNK):**
  * `TIPO` = meses del ciclo: 12 anual (1 cuota), 6 semestral (2 cuotas), 3 trimestral (4 cuotas).
  * `RENOV_ABON` = número de cuota. `FDESDE`–`FHASTA` = período a pagar, que termina el último día del mes anterior al siguiente vencimiento (próximo vencimiento = `FHASTA + 1`).
  * Contrato: inicio = `FDESDE − (cuota − 1) × meses del TIPO`; fin = inicio + 12 meses.
  * Movimiento: **Renovación**, salvo que la póliza ya exista registrada como Emisión por un recibo individual previo.
  * `TARIFA` es porcentaje (`MASEGURADO × TARIFA % = PRIMA`). Referencia: `M.A. ₡7 200 000 · Tarifa 0,95 %`.
  * Modalidad desde `DESCRIPCIO`, sin lo que va entre paréntesis (`RT-Hogar (1 Trab)` → `RT-Hogar`). Catálogo: período corto (Construcción, Cosechas, General, Especial Formación Técnica Dual) y permanentes (Adolescente, Agrícola, Especial Formación Técnica Dual, General, Hogar, Ocasional, Sector Público). Casilla **«Período corto (un solo pago, no renueva)»**: automática en Construcción y Cosechas, manual en General y Dual.
  * Ficha RT: modalidad, monto asegurado, tarifa, **código de actividad** (opcional, editable) y **prima anual estimada** (opcional, digitada desde la consignación).
  * El teléfono `22876000` (genérico) se descarta; la columna `FAX` no se usa.
* **Cédulas:** el importador lee el valor real de la celda (las DIMEX de 12 dígitos no se pierden por la notación científica de Excel).

### 2.3 Monedas, Tipo de Cambio BCCR y Fórmula Contable
* `CRC` y `USD` siempre separados; `USD` muestra referencia en colones al **TC Venta BCCR**.
* Histórico BCCR guarda máximo 1 fila diaria, agregando otra solo si cambia Compra o Venta.
* **Comisión (calculada en servidor, `fn_calcular_comision_pago`):** `Prima Bruta` → `Prima Neta` (`÷ 1.13` si lleva 13 % IVA) → `Comisión Bruta` (`% Emisión` o `% Renovación`) → `Neto Intermediario` (`− % Admin. Cartera`; 0 % para agente directo; 20 % si no está definido). Tope anual por póliza cuando aplica. Cortes quincenales INS: **Corte 1 (`1–15`)** y **Corte 2 (`16–fin de mes`)**.
* **Porcentajes (v3.7):** la base es el catálogo (`lineas.pct_emision_base` / `pct_renovacion_base`, fuente `PORCENTAJE_DE_COMISIONES.xlsx`; lo no identificado queda en 0; RT 5 % INS y MNK). Una sociedad solo guarda un % propio cuando lo cambia (`sociedad_lineas`, `NULL` = usar la base). La pantalla calcula con la misma regla que el servidor.
* **Productos por sociedad:** `sociedad_lineas.activa` = producto habilitado en las listas de la sociedad; no afecta el cálculo de comisión. **«Renueva»** por producto (`lineas.renovable`, por defecto Sí; se respeta lo que trae SUGESE).

### 2.4 Asegurados (v4.2)
* **Número de identificación** + **tipo**: Física, Persona jurídica, Pasaporte, DIMEX u Otro. Se deduce al importar (9 dígitos física; 10 que empiezan con 3 jurídica; 11–12 DIMEX) y se corrige en la ficha.
* **Teléfono principal = celular para notificaciones** y teléfono secundario. Un fijo (empieza con 2) pasa a secundario y la ficha avisa «falta celular».
* **Una sola verificación** del asegurado (marca identidad y contacto a la vez).
* **Dirección opcional:** país; en Costa Rica, listas dependientes provincia → cantón → distrito (se guarda `distrito_codigo`); otro país, detalle en texto libre.
* **Pólizas vinculadas** en la ficha: aseguradora y número, referencia, forma de pago, próximo pago y monto.

### 2.5 Catálogo geográfico
* Tablas `provincias`, `cantones`, `distritos` (7 / 84 / 490), cargadas una sola vez desde el repositorio `jeison-araya/provincias-cantones-distritos-costa-rica`, con el cantón 613 Puerto Jiménez agregado (y su distrito 61301, quitado de Golfito). No hay opción para volver a importarlas.
* Solo el `SUPERADMIN` agrega, quita o renombra cantones y distritos (Parámetros → Provincias, Cantones y Distritos). Puede quitar uno asignado a asegurados: antes de confirmar ve cuántos se afectan (`asegurados_en_ubicacion`) y esos quedan sin distrito y marcados `direccion_revisar`.

---

## 3. Apartado Especial: Motor de Conciliación de Reportes de Comisiones de la Aseguradora (`INS` y Evolución Continua)

> **Nota de Evolución Continua:** Motor extensible por aseguradora para mejorar en futuras versiones (adaptadores multi-aseguradora, retenciones fiscales y aprendizaje de ajustes).

### 3.1 Estructura y Reglas Validadas para Reportes Quincenales INS (`COMISIONES I Q` / `II Q`)
1. **Identificación de Póliza (16 caracteres INS):** `LOC` + `MASTECO` + `SYMB` + `NOPOLIZA` + `MOD`, con búsqueda de respaldo por los primeros 14 caracteres ante cambios de módulo en renovación.
2. **Fechas en Formato `AAAAMMDD`:** se interpretan mediante `parseInsDateAAAAMMDD`.
3. **Dos Comisiones Siempre Separadas (`CRC` y `USD`).**
4. **Campo `INDICADOR`:** cobro positivo (`PAGO_REINT > 0`) o deducción (`PAGO_REINT < 0`) por ajuste de prima o cancelación anticipada.
5. **Agrupación por `(NumeroPoliza, Moneda)`:** `Comisión Neta Reportada = Σ PAGO_REINT`, conservando el detalle de cada movimiento.

### 3.2 Matriz de Conciliación Bidireccional de Comisiones (`CRC` y `USD`)
1. **En Sistema y NO en Reporte INS:** bandeja de seguimiento/reclamo con recibo de control y monto esperado.
2. **En Reporte INS y NO pagado en Sistema:** actualización manual guiada para registrar el pago.
3. **Diferencia entre `SUM(PAGO_REINT)` y la comisión bruta del sistema:** comparación lado a lado; con aprobación actualiza la línea sin alterar el histórico.
4. **Deducción:** se descuenta de la comisión bruta en su moneda antes del `% Admin. Cartera` y alerta si la póliza sigue vigente.

---

## 4. Plan de Fases Unificado (Fases 1 a 5)

* **Fase 1 (Base SQL + RLS + Reglas INS):** esquema PostgreSQL, vistas, triggers de comisión y bitácora.
* **Fase 2 (Transacciones ACID + Roles):** RPCs `registrar_pago_atomico`, `revertir_pago_atomico`, `limpiar_datos_sociedad`, deduplicación de lotes `UPSERT` y bloqueo de login sin perfil activo.
* **Fase 3 (Identidad Visual, 12 Meses CR, Notificaciones Verificadas y Reportería).**
* **Fase 4 (Traspasos de Cartera entre Sociedades — `historial_afiliacion`):** copia en estado `En Traspaso` con comisión suspendida hasta el oficio de confirmación. En v4.2 se gestiona desde **Parámetros → Traspasos de Cartera** y queda abierto para ajustes.
* **Fase 5 (Motor de Conciliación de Comisiones de la Aseguradora).**

---

## 5. Arquitectura Técnica y Guía para Programadores

1. **Bloque 1 — Escudo Diagnóstico Temprano.**
2. **Bloque 2 — Utilidades CR, Identidad Visual y Motor de Reglas:** fechas, `addMonthsISO`, `easterSundayMonth`, `asegVisual`, `calcularCicloVida` (Deducción, En Traspaso, cancelaciones con estatus, Concluida), `calcularComision`, `decodificarPlaca`, `deducirTipoId`, `repartirTelefonos`, `RT_MODALIDADES`.
3. **Bloque 3 — Parsers Excel/PDF y Conciliación:** Vencimientos Daños/RT, Cajero Virtual PDF, Comprobante Individual PDF, `parseReporteComisionesINS`, conciliación anti-duplicados (`S.refsPoliza`).
4. **Bloque 4 — Capa de Datos Supabase:** `fetchAll`, `upsertChunks` (con progreso), reparto por `owner_id`, RPC atómicas, `tarifaEfectiva` / `comisionEstim` (misma regla que el servidor).
5. **Bloque 5 — Vistas Operativas:** delegación de eventos (`ACC`, `FORMS`, `CAMBIOS`, `ARCHIVOS`).

**Menú (v4.2):** Dashboard · Capturas · Conciliación de Vencimientos vs Pagos · Próximos Vencimientos · Centro de Notificaciones · Asegurados · Pólizas · Pagos y Comisiones · Conciliación Comisiones INS · **Reportería** (sale de Parámetros) · **Parámetros** (incluye Traspasos de Cartera, Padrón y Provincias/Cantones/Distritos).

---

## 6. Novedades v3.2 (BD v3.3 / App v4.1.0)

### 6.1 Verificación de datos (pólizas y asegurados)
* **Póliza verificada** protege su **producto (línea)**; desbloquea `SUPERADMIN`, `ADMIN` de la misma sociedad o el `AGENTE` dueño. Registra `verificado_por` y `verificado_en`.
* **Producto provisional** (`linea_provisional`) cuando el símbolo coincide con varios productos o ninguno. Vida (`UC…`): producto al verificar.
* **Mantenimiento de símbolos (prioridad):** `linea_simbolos`, edita `SUPERADMIN`; al asignar producto solo se ofrecen los del mismo símbolo.
* **Asegurado:** indicadores `identidad_verificada` y `contacto_verificado` (en v4.2 se marcan juntos con una sola verificación). Las notificaciones solo salen a contactos verificados.
* **Cesión de póliza:** cliente existente → se asigna; cliente nuevo → se crea ya verificado.

### 6.2 Usuarios
* Nunca se eliminan; solo se editan o inactivan (doble candado con Supabase Auth). El `SUPERADMIN` jamás se inactiva.
* **Cambio de correo de acceso:** `SUPERADMIN` a cualquiera; `ADMIN` solo a `AGENTE`/`ASISTENTE` de su sociedad.

### 6.3 Notificaciones y WhatsApp
* Web en pestaña externa dedicada; Escritorio por protocolo con iframe oculto; límites de URL con «Copiar mensaje». **Bitácora de envíos** (`notificaciones_log`).

### 6.4 Conciliación de comisiones persistente
* Borrador (`EN_REVISION`) y cierre (`CERRADA`); al cerrar, `marcar_pagos_conciliados`. Reglas: quincena 1–15 / 16–fin; `CENTRO_COS` se omite; código INS `550410` = `SA-08-118`; Incendio Multirriesgos 21 %.

### 6.5 Filtros y ordenamiento
Todas las tablas operativas tienen buscador, filtros por estado y encabezados ordenables.

### 6.6 Seguridad (BD)
* RPC sensibles con `security definer`, `search_path` fijo, validación explícita de NULL; ejecución revocada a `public`/`anon`. `authenticated` no escribe directamente en `pagos`.

---

## 7. Novedades v3.3 (BD v3.7 / App v4.2.0) — plan de la sesión de pruebas del 9 dic 2026

### 7.1 Cobro de punta a punta (Fase 1, app v4.1.1)
* `pagos.origen` solo acepta `CAJERO`, `COMPROBANTE`, `EXTERNO`, `MANUAL` (constante `ORIGENES_PAGO`).
* **Vía 2** (crear desde recibo del Cajero Virtual): Renovación, módulo `01` si el número no lo trae, período pagado según la forma de pago, póliza pendiente de verificación; el recibo pasa a Aplicados. Las emisiones se registran antes con un recibo individual (que sí trae forma de pago y vigencias).
* **Vía 1:** buscador por número de póliza (completo o últimos dígitos) en lugar de lista.
* Selección múltiple en «En Pagos (NO en Vencimientos)» con **Desestimar seleccionados**.

### 7.2 Comisiones (Fase 2)
* La sociedad hereda el % base del catálogo; editar un % lo guarda solo para la sociedad y dejarlo vacío vuelve a la base. Antes, marcar una línea guardaba 0 % y anulaba la comisión.
* **Agregar línea / producto** (`SUPERADMIN`): aseguradora, categoría, ramo, nombre, símbolo, moneda(s), % base, IVA y Renueva.

### 7.3 Base de datos (Fase 3, migración v3.7)
* Asegurados: `tipo_identificacion`, `telefono_secundario`, `pais`, `distrito_codigo`, `direccion_detalle`, `direccion_revisar`.
* Catálogo geográfico con RLS (lectura autenticada; escritura `SUPERADMIN`), trigger `trg_distrito_borrado` y RPC `asegurados_en_ubicacion`.
* Pólizas: `referencia`, `estatus_cancelacion`, `cancelacion_fecha`, `cancelacion_motivo`, `cancelacion_por`, `historial_estado`.
* `lineas.renovable` por defecto `true`; `sociedad_lineas.pct_*` admiten `NULL`; `fn_calcular_comision_pago` usa la base cuando la sociedad no tiene %.
* RPC `vincular_intermediario`.
* Rendimiento: 2 índices duplicados y 1 llave foránea duplicada eliminados, 17 índices de llaves foráneas, y reglas RLS con `(select auth.uid())` / `(select auth.role())`.

### 7.4 Pantallas (Fase 4)
* Encabezados fijos y selección en las listas; exportar la selección de Pólizas y Asegurados a Excel.
* Ficha y edición de asegurado y de póliza según §2.2 y §2.4; cancelación con motivo y reactivación con historial.
* Dashboard: la tarjeta de comisión neta separa renovaciones y emisiones por moneda; se quitó la tarjeta «Renovaciones y cartera cobrada» (repetía el avance de cobranza).
* Padrón por rol, ordenable y con encabezado fijo; «Vincular» corregido (el id del padrón es numérico).
* Capturas: subtítulo «Canales de captura»; los pagos de otras aseguradoras se registran a mano (fecha, recibo y monto) con 💳 Registrar pago.

### 7.5 Encabezado (Fase 5)
* Tres zonas, nombre de la sociedad completo en dos líneas, intermediario según rol e ilustraciones mensuales más visibles (§1.3).

### 7.6 Decisiones registradas
* DAVIBANK, MONGE, NEXO y WTW no corresponden a ninguna sociedad: quedan sin ligar.
* Comisión por moneda: una sola comisión en productos bimoneda, por ahora.
* Script de limpieza para producción: descartado (los datos cargados son reales).
* Vistas `pagos_operativos` y `perfiles_operativos`: se mantienen con permisos del creador porque filtran por rol internamente y el `ASISTENTE` las necesita para leer sin ver comisiones. Excepción documentada a la regla de `security_invoker`.

### 7.7 Pendientes
1. Activar *leaked password protection* en Supabase Auth (acción de Oscar).
2. Edge Function para crear usuarios de forma atómica.
3. Prueba real de WhatsApp Escritorio y de ventanas emergentes.
4. 56 productos «Por confirmar», símbolos faltantes y exención de IVA.
5. Borrar el esquema `respaldo_20261208` (destructivo; cuando Oscar lo indique).
6. Políticas RLS que se solapan (`*_select` + `*_write`): unificarlas.
7. Plantillas de carga de otras aseguradoras; detalle de la cesión a otro asegurado; demás clases de placa.
8. Prueba en navegador de la v4.2.0 con datos reales.

---

## 8. Novedades v3.4 (BD v3.8 / App v4.3.0) — pruebas en vivo del 8 y 9 dic 2026

### 8.1 Ciclo de la comisión de cada pago
* Estados: **En espera** (al registrar el pago) → **Pagada** (`pagos.conciliado_aseguradora = true`, con `comision_pagada_fecha`, `comision_pagada_ref`, `comision_pagada_origen` y `comision_pagada_por`).
* Se marca **Pagada** de dos formas: automáticamente al cerrar la conciliación del reporte quincenal INS (origen `REPORTE_INS`, fecha = fecha de corte) y manualmente por selección en **Pagos y Comisiones** (origen `MANUAL`, con fecha y referencia de la liquidación). RPC `marcar_comision_pagada`; corrección con `desmarcar_comision_pagada` (solo ADMIN/SUPERADMIN).
* **Para reclamo:** comisión en espera cuando ya pasó el fin de la quincena siguiente a la del pago (pago del 1 al 15 → último día del mes; del 16 en adelante → día 15 del mes siguiente). Pagos sin comisión o con comisión suspendida (En Traspaso) no entran.
* **Reporte de reclamo** (Excel): una hoja por aseguradora y moneda (CRC y USD nunca se suman) más una hoja Resumen; incluye póliza, asegurado, recibo, prima, % y comisión bruta reclamada.
* Pendiente: importar liquidaciones de otras aseguradoras (origen `LIQUIDACION`) cuando se tengan sus plantillas.

### 8.2 Importación de vencimientos
* Identidad de póliza de Daños = primeros **14 caracteres** (LOC + MASTECO + SYMB + NOPOLIZA); el MOD cambia cada año. Si llega con otro módulo, se actualiza el número y el historial anota «Cambio de módulo».
* Misma póliza en varios archivos: se conserva la fila con el **vencimiento más reciente**. Una fila con vencimiento anterior al ya registrado se omite (se lista el motivo).
* Cambio de placa: la referencia toma la placa nueva y el historial anota «Cambio de vehículo: X → Y».
* Placa sin clase (`   _00_123456`) se guarda como `123456`.
* **Identificación dañada en el archivo** (texto en notación científica, `6.15582E+12` → `615582E12`; los dígitos se perdieron en el origen): al leer el archivo se intenta reconocer al asegurado 1) por el valor guardado de cargas anteriores (`clientes.identificacion_archivo`) y 2) por la póliza ya registrada. Si no se reconoce, la compuerta muestra una **alerta urgente** con el asegurado, el valor del archivo y sus pólizas; el usuario digita la identificación completa y no puede continuar hasta corregirlas. El valor dañado queda guardado en el asegurado y en las próximas cargas se reconoce solo.
* Compuerta en **dos confirmaciones**: 1) asegurados nuevos (desmarcar uno excluye sus pólizas); 2) pólizas nuevas y lista de **pólizas que se actualizan** (vencimiento anterior → nuevo) y filas omitidas.
* Duplicados ya existentes: **Parámetros → Administración de BD → Pólizas duplicadas por cambio de módulo** muestra la lista y fusiona (RPC `fusionar_polizas_duplicadas`): se conserva la de módulo mayor y sus pagos, conciliaciones y avisos pasan a ella.
* El módulo del número manda sobre el formulario: en pólizas INS de 16 caracteres, módulo 00 = Emisión; otro = Renovación.

### 8.3 RT
* `RENOV_ABON`: **1 = renovación** (el contrato inicia en FDESDE, cuota 1); **2 = abono** (el contrato inició en la última renovación registrada; sin ella queda «Inicio del contrato por verificar»).
* RT está **exento de IVA**: la comisión se calcula sobre la prima completa (`lineas.paga_iva = false` en las dos líneas de RT; verificado en 129 pagos RT con prima neta = monto).

### 8.3b Productos que no renuevan
* En productos con «Renueva» = No (`lineas.renovable = false`), la **vigencia es el mismo período del recibo**: al registrar el recibo individual o la vía 2, Vigencia Desde/Hasta = período pagado Desde/Hasta. Al pagarse no se abre un nuevo año de contrato ni sube el módulo; la póliza queda **Concluida** al vencer.
* Por lo general son emisiones. Si una póliza de un producto que no renueva viene en el **listado de vencimientos**, se carga igual, la compuerta la muestra en «Productos que no renuevan… revisar» y su historial queda marcado para revisión del usuario.

### 8.3c Tipo de identificación
* Solo se deduce: 9 dígitos física, 10 que empiezan con 3 jurídica, 11–12 DIMEX. Cualquier otro (por ejemplo 13 dígitos que empiezan con 6) queda **«Tipo por definir»** y el usuario lo elige al editar el asegurado (el campo es obligatorio).

### 8.4 Pagos
* **Pago histórico:** si la fecha de pago es anterior al inicio de la ventana preventiva (30 días antes del vencimiento pendiente), corresponde a un período ya cubierto: se registra con su comisión pero no mueve el vencimiento. Un pago anticipado de más de 30 días también se trata así.
* **Multipóliza:** montos precargados con la prima de vencimientos, casilla por póliza y por recibo, suma contra el recibo («✓ Cuadra» o diferencia); el recibo se marca solo si cuadra; se aplica con sufijo -1, -2.
* **Vía 2:** al digitar la cédula se muestra si el asegurado existe (se bloquean sus datos y se crea solo la póliza), es nuevo, o está en otra cartera (ofrece crear la póliza en esa cartera).

### 8.5 Pantalla y parámetros
* Ingreso sin la línea «Plataforma Multi-Sociedad…»; logo grande; eslogan en mayúsculas (también en el encabezado). Título del navegador sin número de versión.
* Modo de prueba: **solo por sesión**; se eliminó la marca por usuario (`perfiles.modo_prueba` queda en `false`).
* Encabezado: usuario encima del tipo de cambio; esquina derecha libre para la ilustración del mes; fijo solo en pantallas anchas. Selector «👥 Toda la sociedad»: los registros nuevos piden elegir intermediario.
* Pie fijo; tablas con el alto disponible y filas compactas; bloque de título de una línea (la descripción queda en ⓘ). La barra de progreso muestra siempre el avance o «en curso».
* Pestañas renombradas: **Productos y Líneas**, **Usuarios**, **Migración de Agente y Cartera**.
* Padrón: solo **Editar** (licencia, tipo, nombre, cédula, aseguradora). La sociedad o agencia cambia solo al confirmar el oficio en Migración de Agente y Cartera, que actualiza el padrón.
* Al **activar** en el padrón un intermediario ligado a una sociedad activa que aún no tiene usuario, se abre «Crear Nuevo Usuario» con nombre, cédula y licencia precargados y la casilla **«Crear inactivo»** marcada. Supabase exige correo y contraseña para crear la cuenta, así que se digitan ahí; el usuario no puede ingresar hasta activarlo en Parámetros → Usuarios.

### 8.6 Base de datos (v3.8)
* `v3_8a`: `fn_auditar_comisiones` usaba `NEW.id` en `sociedad_lineas` (PK compuesta) y bloqueaba todo cambio de % o «Habilitada». Ahora registra `linea_id` y el usuario.
* `v3_8`: columnas de comisión pagada en `pagos`, RPC `marcar_comision_pagada` / `desmarcar_comision_pagada`, índices, `modo_prueba` apagado.
* `v3_8b`: RPC `fusionar_polizas_duplicadas`.
* `v3_8c`: `clientes.identificacion_archivo` (valores dañados vistos en archivos) con índice GIN.
* `v3_8d` (**pendiente de aprobación**): elimina las políticas RLS solapadas (`*_write` FOR ALL junto a `*_select`) en 8 tablas, separándolas en INSERT/UPDATE/DELETE con la misma condición. Mismo acceso; mejora el rendimiento señalado por el asesor de Supabase.
* Asesor de seguridad tras v3.8: sin hallazgos nuevos. Quedan los conocidos: vistas `*_operativos` con permisos del creador (excepción documentada en §7.6), RPC `security definer` ejecutables por `authenticated` (intencional; cada una valida rol y sociedad), esquema `respaldo_20261208` y protección de contraseñas filtradas.

### 8.7 Pendientes
1. Aprobar y aplicar `migracion_v3_8d_rls.sql` (políticas RLS por acción).
2. Activar *leaked password protection* en Supabase Auth (acción de Oscar).
3. Borrar el esquema `respaldo_20261208` (destructivo; cuando Oscar lo indique).
4. «Limpia la base» y prueba de cuadre de comisiones con 3 a 5 pólizas (§8.1).
5. RIVERA GARCIA MARIA LISBETH y JARAMILLO AGUIRRE FELIX ANTONI: digitar su identificación en la alerta urgente al volver a cargar su archivo.
6. Prueba real de WhatsApp Escritorio y de ventanas emergentes.
7. 56 productos «Por confirmar», símbolos faltantes (FID, RCG) y exención de IVA por producto.
8. Plantillas de liquidación y de carga de otras aseguradoras; detalle de la cesión a otro asegurado; demás clases de placa.
9. Crear cuentas sin pedir correo y contraseña requeriría una Edge Function con la llave de servicio (hoy se piden al activar, §8.5).
