-- SmartSeguro CR — migración v3.9 (app v4.4.0)
-- Conciliación de comisiones: el reporte INS es de toda la sociedad. Lo que no está en la cartera cargada se guarda
-- como escenario FUERA_CARTERA con estado INFORMATIVO (no bloquea el cierre).
alter table public.conciliaciones_comisiones_detalle drop constraint if exists conciliaciones_comisiones_detalle_escenario_check;
alter table public.conciliaciones_comisiones_detalle add constraint conciliaciones_comisiones_detalle_escenario_check
  check (escenario = any (array['CUADRADO','DIFERENCIA_MONTO','FALTA_PAGO_SISTEMA','FALTA_REPORTE_ASEG','DEDUCCION_CANCELACION','FUERA_CARTERA']));
alter table public.conciliaciones_comisiones_detalle drop constraint if exists conciliaciones_comisiones_detalle_estado_resolucion_check;
alter table public.conciliaciones_comisiones_detalle add constraint conciliaciones_comisiones_detalle_estado_resolucion_check
  check (estado_resolucion = any (array['PENDIENTE','APROBADO','PAGO_REGISTRADO','RECLAMO_INS','CANCELACION_REVISADA','OMITIDO','INFORMATIVO']));
