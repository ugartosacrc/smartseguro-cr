-- =====================================================================================================
-- SmartSeguro CR — v3.10-A DATOS — corrección de fechas de pólizas (para aplicar JUNTO con la app v4.5.0)
-- IMPORTANTE: aplicar después de migracion_v3_10a.sql y cuando la app v4.5.0 ya esté publicada. La v4.4.0 vuelve a
-- rellenar el contrato al registrar un pago, y por eso esta corrección espera a la v4.5.0.
-- Reglas (acordadas con Oscar el 10 dic 2026):
--   Daños (INS, número de 16 caracteres): el contrato vigente que mantiene el registro de pagos se conserva (origen CALCULADA).
--     Emisión (origen CALCULADA; el usuario puede corregirla en la ficha):
--     - Autos (AUT, CAM): el INS pasó los contratos semestrales a anuales en su primer vencimiento desde abril de 2024 y antes
--       cada semestre sumaba 1 al MOD. Se busca el primer contrato anual (inicio entre 01/04/2024 y 31/10/2024):
--       emisión = ese inicio − (MOD − años anuales) × 6 meses. Si la póliza nació después, emisión = contrato − MOD años.
--       Si no encaja en la regla, la emisión queda en blanco para revisar.
--     - Demás líneas: contratos anuales, emisión = inicio del contrato vigente − MOD años.
--   RT (número de 5 a 8 dígitos): FDESDE es dato del recibo, no del contrato.
--     Anual: el contrato es el recibo (se conserva, origen ARCHIVO); la emisión la indica el usuario (queda en blanco).
--     Trimestral/semestral: contrato y emisión los indica el usuario (quedan en blanco).
-- Esperado: Daños 152 con contrato (sin cambios); emisión: 151 calculadas, 1 en blanco por revisar (0114AUT025458802); RT 5 anuales conservan el contrato; RT 18 no anuales en blanco.
-- =====================================================================================================
begin;

-- Daños: emisión calculada con el MOD (regla de autos de 2024 para AUT y CAM) y origen de ambas fechas
with a as (
  select id, numero_poliza n, mod_poliza::int m, vigencia_contrato_desde c,
         (vigencia_contrato_desde - make_interval(years => mod_poliza::int))::date anual
    from public.polizas
   where numero_poliza !~ '^\d{5,8}$' and mod_poliza ~ '^\d+$' and vigencia_contrato_desde is not null
), b as (
  select a.*, (select min(j) from generate_series(0, m) j
                where (c - make_interval(years => j))::date >= date '2024-04-01'
                  and (c - make_interval(years => j))::date <  date '2024-11-01') k
    from a
), e as (
  select id, case
           when substr(n, 5, 3) not in ('AUT', 'CAM') or anual >= date '2024-04-01' then anual
           when k is not null then ((c - make_interval(years => k))::date - make_interval(months => 6 * (m - k)))::date
         end emision
    from b
)
update public.polizas p
   set fecha_emision = e.emision,
       fecha_emision_origen = case when e.emision is null then null else 'CALCULADA' end,
       vigencia_contrato_origen = 'CALCULADA'
  from e
 where e.id = p.id;

-- RT anual: conserva el contrato (es el recibo), emisión en blanco
update public.polizas
   set fecha_emision = null, fecha_emision_origen = null, vigencia_contrato_origen = 'ARCHIVO'
 where numero_poliza ~ '^\d{5,8}$' and forma_pago = 'Anual';

-- RT trimestral/semestral: contrato y emisión en blanco para que los indique el usuario
update public.polizas
   set fecha_emision = null, fecha_emision_origen = null,
       vigencia_contrato_desde = null, vigencia_contrato_hasta = null, vigencia_contrato_origen = null,
       fecha_desde = null, fecha_hasta = null
 where numero_poliza ~ '^\d{5,8}$' and forma_pago <> 'Anual';

-- RT anual: la vigencia heredada fecha_desde/fecha_hasta también se limpia (el contrato queda en vigencia_contrato_*)
update public.polizas set fecha_desde = null, fecha_hasta = null
 where numero_poliza ~ '^\d{5,8}$' and forma_pago = 'Anual';

commit;

-- Verificación posterior (solo lectura):
--   select (numero_poliza ~ '^\d{5,8}$') es_rt, forma_pago, count(*), count(vigencia_contrato_desde) con_contrato, count(fecha_emision) con_emision
--     from public.polizas group by 1, 2 order by 1, 2;
