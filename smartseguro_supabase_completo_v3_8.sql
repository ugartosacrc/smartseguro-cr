-- SmartSeguro CR · esquema consolidado v3.8 (= v3.3 consolidado + migraciones v3.7, v3.8a, v3.8 [b, c incluidas])
-- *** SOLO PARA UNA BASE NUEVA Y VACÍA (recrear el sistema desde cero). ***
-- *** NO EJECUTAR en la base de producción actual: ya tiene todo aplicado. ***
-- Pendiente de aprobación (no incluido): migracion_v3_8d_rls.sql (una política RLS por acción).
-- Generado el 2026-12-09.

-- SmartSeguro CR · esquema consolidado v3.3 (= v3.2 + migraciones v3.3 a v3.6c, probado contra la BD real)
-- *** SOLO PARA UNA BASE NUEVA Y VACÍA (recrear el sistema desde cero). ***
-- *** NO EJECUTAR en la base de producción actual: ya tiene todo aplicado y la sección v3.3 recarga el catálogo. ***
do $guard$ begin
  if to_regclass('public.polizas') is not null then
    raise exception 'Este archivo es solo para una base vacía. La base actual ya tiene el esquema v3.3 aplicado.';
  end if;
end $guard$;


-- =========================================================================================
-- SMARTSEGURO CR (v3.2) — ESQUEMA SQL CONSOLIDADO (FASES 1 A 5) — VERSIÓN AUDITADA Y CORREGIDA
-- Ejecutar en Supabase -> SQL Editor -> New query -> Run  (sirve para base nueva y para base existente)
-- Correcciones sobre v3.1: S1 actualización de bases existentes, S2 pagos sin línea, S3 asistente sin acceso a comisiones,
-- S4 perfil propio protegido, S5 pagos solo por RPC, S6 traspasos con permisos, S8 TC validado, S9 ajuste solo del dueño,
-- S10 conciliaciones por dueño, S11 restricciones en bases existentes.
-- Incluye:
--   * Fases 1-3: Tablas base, RLS estricto, vistas security_invoker, triggers de comisión INS
--     (MOD='00' = Emisión), RPCs ACID y soporte transversal ADMIN en pagos/vencimientos.
--   * Fase 4: Traspasos de cartera entre sociedades (historial_afiliacion + en_traspaso +
--     oficio_confirmacion + suspensión temporal de comisión).
--   * Fase 5: Motor de Conciliación de Reportes de Comisiones de Aseguradora (INS PAGO_REINT,
--     INDICADOR, fechas AAAAMMDD y liquidación separada CRC / USD) y trazabilidad histórica.
-- =========================================================================================

create extension if not exists "pgcrypto";

-- =========================================================================================
-- PARTE 1: TABLAS BASE E ÍNDICES
-- =========================================================================================

-- 1. SOCIEDADES (SC- CORREDURÍAS Y SA- AGENCIAS)
create table if not exists public.sociedades (
  id uuid primary key default gen_random_uuid(),
  tipo text not null default 'SC' check (tipo in ('SC', 'SA')),
  codigo_sugese text not null unique,
  nombre text not null,
  cedula_juridica text,
  aseguradora_exclusiva_id uuid,
  telefono text,
  correo text,
  activa boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. ASEGURADORAS, MEDIOS DE PAGO E IDENTIDAD VISUAL
create table if not exists public.aseguradoras (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  nombre_corto text,
  cedula_juridica text,
  telefono text,
  correo text,
  logo_url text,
  color_primario text,
  color_secundario text,
  medios_pago jsonb not null default '{"sinpe":"","nota":"","cuentasCRC":[],"cuentasUSD":[]}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.aseguradoras add column if not exists nombre_corto text;
alter table public.aseguradoras add column if not exists logo_url text;
alter table public.aseguradoras add column if not exists color_primario text;
alter table public.aseguradoras add column if not exists color_secundario text;

do $$ begin
  if not exists (
    select 1 from information_schema.table_constraints
    where constraint_name = 'sociedades_aseg_exclusiva_fk' and table_name = 'sociedades'
  ) then
    alter table public.sociedades
      add constraint sociedades_aseg_exclusiva_fk
      foreign key (aseguradora_exclusiva_id) references public.aseguradoras(id) on delete set null;
  end if;
end $$;

-- 3. LÍNEAS / PRODUCTOS ACTIVOS POR ASEGURADORA (CATÁLOGO SUGESE)
create table if not exists public.lineas (
  id uuid primary key default gen_random_uuid(),
  aseguradora_id uuid not null references public.aseguradoras(id) on delete restrict,
  ramo text not null default '',
  nombre text not null,
  symb text default '',
  paga_iva boolean not null default true,
  created_at timestamptz not null default now(),
  unique (aseguradora_id, ramo, nombre)
);
alter table public.lineas add column if not exists symb text default '';
alter table public.lineas add column if not exists paga_iva boolean not null default true;

-- 4. PERFILES DE USUARIO (VINCULADA A auth.users DE SUPABASE)
create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete restrict,
  sociedad_id uuid references public.sociedades(id) on delete restrict,
  rol text not null check (rol in ('SUPERADMIN', 'ADMIN', 'AGENTE', 'ASISTENTE')),
  es_agente boolean not null default false,
  nombre text not null,
  correo text not null,
  cedula text,
  telefono text,
  agente_id uuid references public.perfiles(id) on delete restrict,
  licencia_sugese text,
  fecha_nacimiento date,
  pct_admin_cartera numeric(5,2) not null default 20.00,
  modo_prueba boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.perfiles add column if not exists es_agente boolean not null default false;
alter table public.perfiles add column if not exists agente_id uuid references public.perfiles(id) on delete restrict;
alter table public.perfiles add column if not exists pct_admin_cartera numeric(5,2) not null default 20.00;
alter table public.perfiles add column if not exists modo_prueba boolean not null default false;
alter table public.perfiles add column if not exists activo boolean not null default true;

update public.perfiles set es_agente = true where rol::text = 'AGENTE' and es_agente = false;

-- 5. TARIFARIO DE COMISIONES POR SOCIEDAD Y LÍNEA
create table if not exists public.sociedad_lineas (
  id uuid primary key default gen_random_uuid(),
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  linea_id uuid not null references public.lineas(id) on delete restrict,
  pct_emision numeric(6,2) not null default 0,
  pct_renovacion numeric(6,2) not null default 0,
  paga_iva boolean,
  activa boolean not null default true,
  updated_at timestamptz not null default now(),
  unique (sociedad_id, linea_id)
);
alter table public.sociedad_lineas add column if not exists activa boolean not null default true;

-- 6. PADRÓN OFICIAL DE INTERMEDIARIOS SUGESE (CS- Y AS-)
create table if not exists public.sugese_intermediarios (
  id uuid primary key default gen_random_uuid(),
  licencia text not null,
  tipo text not null check (tipo in ('CS', 'AS')),
  nombre text not null,
  cedula text,
  sociedad_nombre text,
  aseguradora_id uuid references public.aseguradoras(id) on delete set null,
  agencia_vinculada text,
  entidad_clave text not null default '',
  created_at timestamptz not null default now(),
  unique (tipo, licencia, entidad_clave)
);

-- 7. HISTORIAL DE AFILIACIÓN Y TRASPASOS DE CARTERA (FASE 4)
create table if not exists public.historial_afiliacion (
  id uuid primary key default gen_random_uuid(),
  intermediario_id uuid not null references public.perfiles(id) on delete restrict,
  sociedad_origen_id uuid references public.sociedades(id) on delete restrict,
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  perfil_anterior_id uuid references public.perfiles(id) on delete restrict,
  estado_traspaso text not null default 'EN_TRASPASO' check (estado_traspaso in ('EN_TRASPASO', 'CONFIRMADO', 'RECHAZADO')),
  numero_oficio text,
  fecha_oficio date,
  polizas_copiadas integer not null default 0,
  desde date not null default current_date,
  hasta date,
  motivo text,
  observacion_resolucion text,
  created_at timestamptz not null default now()
);
alter table public.historial_afiliacion add column if not exists sociedad_origen_id uuid references public.sociedades(id) on delete restrict;
alter table public.historial_afiliacion add column if not exists estado_traspaso text not null default 'EN_TRASPASO';
alter table public.historial_afiliacion add column if not exists numero_oficio text;
alter table public.historial_afiliacion add column if not exists fecha_oficio date;
alter table public.historial_afiliacion add column if not exists polizas_copiadas integer not null default 0;
alter table public.historial_afiliacion add column if not exists observacion_resolucion text;

-- 8. BITÁCORA DE CAMBIOS DE COMISIONES Y % ADMINISTRACIÓN
create table if not exists public.bitacora_comisiones (
  id uuid primary key default gen_random_uuid(),
  tabla_origen text not null,
  registro_id uuid not null,
  sociedad_id uuid,
  usuario_id uuid default auth.uid(),
  detalle_anterior jsonb,
  detalle_nuevo jsonb,
  created_at timestamptz not null default now()
);

-- 9. CLIENTES / ASEGURADOS (COPIA PROPIA POR INTERMEDIARIO OWNER_ID)
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  owner_id uuid not null references public.perfiles(id) on delete restrict,
  cedula text not null,
  nombre text not null,
  nombre_contacto text,
  telefono text,
  correo text,
  fecha_nacimiento date,
  verificado boolean not null default false,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, cedula)
);
alter table public.clientes add column if not exists nombre_contacto text;
alter table public.clientes add column if not exists verificado boolean not null default false;
alter table public.clientes add column if not exists activo boolean not null default true;

-- 10. PÓLIZAS (DOS VIGENCIAS + FECHA EMISIÓN ANCLA + MOD_POLIZA + ESTADO EN TRASPASO FASE 4)
create table if not exists public.polizas (
  id uuid primary key default gen_random_uuid(),
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  owner_id uuid not null references public.perfiles(id) on delete restrict,
  cliente_id uuid not null references public.clientes(id) on delete restrict,
  aseguradora_id uuid not null references public.aseguradoras(id) on delete restrict,
  linea_id uuid references public.lineas(id) on delete set null,
  ramo text,
  numero_poliza text not null,
  mod_poliza text not null default '00',
  forma_pago text not null default 'Mensual',
  tipo_movimiento text not null default 'Emisión',
  moneda text not null default 'CRC' check (moneda in ('CRC', 'USD')),
  prima_total numeric(14,2) not null default 0,
  fecha_emision date,
  vigencia_contrato_desde date,
  vigencia_contrato_hasta date,
  fecha_desde date,
  fecha_hasta date,
  fecha_vencimiento date not null,
  fecha_limite_pago date,
  numero_cuota integer not null default 1,
  cancelada_manual boolean not null default false,
  en_traspaso boolean not null default false,
  traspaso_id uuid references public.historial_afiliacion(id) on delete set null,
  idioma_en boolean not null default false,
  verificado boolean not null default false,
  datos_rt jsonb,
  notificaciones jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (sociedad_id, numero_poliza)
);
alter table public.polizas add column if not exists mod_poliza text not null default '00';
alter table public.polizas add column if not exists fecha_emision date;
alter table public.polizas add column if not exists vigencia_contrato_desde date;
alter table public.polizas add column if not exists vigencia_contrato_hasta date;
alter table public.polizas add column if not exists en_traspaso boolean not null default false;
alter table public.polizas add column if not exists traspaso_id uuid references public.historial_afiliacion(id) on delete set null;
alter table public.polizas add column if not exists idioma_en boolean not null default false;
alter table public.polizas add column if not exists verificado boolean not null default false;
alter table public.polizas add column if not exists cancelada_manual boolean not null default false;
alter table public.polizas add column if not exists datos_rt jsonb;
alter table public.polizas add column if not exists notificaciones jsonb not null default '[]'::jsonb;

update public.polizas
   set fecha_emision = coalesce(fecha_emision, fecha_desde, fecha_vencimiento),
       vigencia_contrato_desde = coalesce(vigencia_contrato_desde, fecha_emision, fecha_desde, fecha_vencimiento),
       vigencia_contrato_hasta = coalesce(vigencia_contrato_hasta, (coalesce(fecha_emision, fecha_desde, fecha_vencimiento) + interval '1 year')::date),
       mod_poliza = coalesce(nullif(mod_poliza, ''), case when length(numero_poliza) = 16 then right(numero_poliza, 2) else '00' end)
 where fecha_emision is null or vigencia_contrato_hasta is null;

create index if not exists idx_polizas_sociedad_venc on public.polizas(sociedad_id, fecha_vencimiento);
create index if not exists idx_polizas_owner on public.polizas(owner_id);
create index if not exists idx_clientes_owner on public.clientes(owner_id);

-- 11. PAGOS Y LIQUIDACIÓN DE COMISIONES (INCLUYE SUSPENSIÓN POR TRASPASO Y CONCILIACIÓN ASEGURADORA)
create table if not exists public.pagos (
  id uuid primary key default gen_random_uuid(),
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  owner_id uuid not null references public.perfiles(id) on delete restrict,
  poliza_id uuid not null references public.polizas(id) on delete restrict,
  fecha_pago date not null,
  monto numeric(14,2) not null check (monto > 0),
  moneda text not null check (moneda in ('CRC', 'USD')),
  referencia text not null,
  origen text not null default 'CAJERO',
  tipo_movimiento text,
  numero_cuota integer default 1,
  snapshot_previo jsonb,
  prima_neta numeric(14,2),
  pct_comision numeric(6,2),
  comision_bruta numeric(14,2),
  pct_admin numeric(5,2),
  comision_final numeric(14,2),
  comision_suspendida boolean not null default false,
  conciliado_aseguradora boolean not null default false,
  comision_bruta_aseguradora numeric(14,2),
  created_at timestamptz not null default now()
);
alter table public.pagos add column if not exists comision_suspendida boolean not null default false;
alter table public.pagos add column if not exists conciliado_aseguradora boolean not null default false;
alter table public.pagos add column if not exists comision_bruta_aseguradora numeric(14,2);

create index if not exists idx_pagos_sociedad_fecha on public.pagos(sociedad_id, fecha_pago desc);
create index if not exists idx_pagos_poliza on public.pagos(poliza_id);
-- S1: si ya hay recibos repetidos en una misma póliza, se conservan todos los pagos y solo se renombra la referencia repetida (-DUP2, -DUP3...)
do $$
declare n int;
begin
  with d as (
    select id, referencia, row_number() over (partition by poliza_id, referencia order by created_at, id) rn
    from public.pagos
  )
  update public.pagos p set referencia = d.referencia || '-DUP' || d.rn
    from d where p.id = d.id and d.rn > 1;
  get diagnostics n = row_count;
  if n > 0 then raise notice 'Se renombraron % referencias repetidas con sufijo -DUPn (revisa tus pagos).', n; end if;
end $$;
create unique index if not exists uq_pagos_poliza_referencia on public.pagos(poliza_id, referencia);
alter table public.pagos drop constraint if exists pagos_monto_pos;
alter table public.pagos add constraint pagos_monto_pos check (monto > 0) not valid;

-- 12. FASE 5: MOTOR DE CONCILIACIÓN DE REPORTES DE COMISIONES DE LA ASEGURADORA (EVOLUCIÓN CONTINUA)
create table if not exists public.conciliaciones_comisiones (
  id uuid primary key default gen_random_uuid(),
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  aseguradora_id uuid not null references public.aseguradoras(id) on delete restrict,
  archivo_nombre text not null,
  periodo_corte text,
  fecha_corte date not null default current_date,
  total_bruto_crc numeric(14,2) not null default 0,
  total_deducciones_crc numeric(14,2) not null default 0,
  total_neto_crc numeric(14,2) not null default 0,
  total_bruto_usd numeric(14,2) not null default 0,
  total_deducciones_usd numeric(14,2) not null default 0,
  total_neto_usd numeric(14,2) not null default 0,
  estado text not null default 'EN_REVISION' check (estado in ('EN_REVISION', 'CERRADA')),
  usuario_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.conciliaciones_comisiones_detalle (
  id uuid primary key default gen_random_uuid(),
  conciliacion_id uuid not null references public.conciliaciones_comisiones(id) on delete cascade,
  sociedad_id uuid not null references public.sociedades(id) on delete restrict,
  owner_id uuid references public.perfiles(id) on delete set null,
  poliza_id uuid references public.polizas(id) on delete set null,
  numero_poliza text not null,
  moneda text not null check (moneda in ('CRC', 'USD')),
  indicador text,
  fecha_movimiento date,
  pago_reint_neto numeric(14,2) not null default 0,
  comision_sistema numeric(14,2) not null default 0,
  diferencia numeric(14,2) not null default 0,
  escenario text not null check (escenario in ('CUADRADO', 'DIFERENCIA_MONTO', 'FALTA_PAGO_SISTEMA', 'FALTA_REPORTE_ASEG', 'DEDUCCION_CANCELACION')),
  estado_resolucion text not null default 'PENDIENTE' check (estado_resolucion in ('PENDIENTE', 'APROBADO', 'PAGO_REGISTRADO', 'RECLAMO_INS', 'CANCELACION_REVISADA', 'OMITIDO')),
  lineas_raw jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_conc_com_soc on public.conciliaciones_comisiones(sociedad_id, fecha_corte desc);
create index if not exists idx_conc_com_det_conc on public.conciliaciones_comisiones_detalle(conciliacion_id);

-- 13. HISTÓRICO DIARIO DE TIPO DE CAMBIO BCCR
create table if not exists public.tipo_cambio_historial (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  hora text not null,
  compra numeric(10,4) not null,
  venta numeric(10,4) not null,
  fuente text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_tc_fecha on public.tipo_cambio_historial(fecha desc);

-- =========================================================================================
-- PARTE 2: PROTECCIÓN DE INTEGRIDAD (ON DELETE RESTRICT)
-- =========================================================================================
do $$
declare r record;
begin
  for r in (
    select c.conrelid::regclass::text as tbl, c.conname, pg_get_constraintdef(c.oid) as def
    from pg_constraint c
    where c.contype = 'f' and c.confdeltype = 'c'
      and c.conrelid in ('public.perfiles'::regclass, 'public.clientes'::regclass, 'public.polizas'::regclass, 'public.pagos'::regclass)
  ) loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I %s', r.tbl, r.conname, replace(r.def, 'ON DELETE CASCADE', 'ON DELETE RESTRICT'));
  end loop;
end $$;

-- =========================================================================================
-- PARTE 3: FUNCIONES DE SEGURIDAD, TRIGGERS DE COMISIÓN/TRASPASO Y VISTAS SEGURAS
-- =========================================================================================

create or replace function public.get_my_role()
returns text language sql security definer stable set search_path = public as $$
  select rol::text from public.perfiles where id = auth.uid() and activo = true limit 1;
$$;

create or replace function public.get_my_sociedad()
returns uuid language sql security definer stable set search_path = public as $$
  select sociedad_id from public.perfiles where id = auth.uid() and activo = true limit 1;
$$;

create or replace function public.get_my_agente()
returns uuid language sql security definer stable set search_path = public as $$
  select agente_id from public.perfiles where id = auth.uid() and activo = true limit 1;
$$;

-- Trigger 3.1: Cálculo de Comisiones en Servidor + Suspensión Temporal si la póliza está En Traspaso
create or replace function public.fn_calcular_comision_pago()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pol record;
  v_aseg_nombre text;
  v_linea_iva boolean := true;
  v_tar_iva boolean;
  v_pct_em numeric(6,2) := 0;
  v_pct_ren numeric(6,2) := 0;
  v_pct_com numeric(6,2) := 0;
  v_pct_admin numeric(5,2) := 20.00;
  v_es_primer_anio boolean := false;
begin
  select * into v_pol from public.polizas where id = new.poliza_id;
  if not found then
    raise exception 'Póliza no encontrada para cálculo de comisión.';
  end if;

  select nombre into v_aseg_nombre from public.aseguradoras where id = v_pol.aseguradora_id;
  if v_pol.linea_id is not null then
    select coalesce(paga_iva, true) into v_linea_iva from public.lineas where id = v_pol.linea_id;
    select paga_iva, coalesce(pct_emision, 0), coalesce(pct_renovacion, 0)
      into v_tar_iva, v_pct_em, v_pct_ren
      from public.sociedad_lineas
     where sociedad_id = v_pol.sociedad_id and linea_id = v_pol.linea_id;
    if v_tar_iva is not null then
      v_linea_iva := v_tar_iva;
    end if;
  end if;
  v_linea_iva := coalesce(v_linea_iva, true);

  -- Regla de negocio: Emisión = primer año del contrato (todas las cuotas); Renovación desde el segundo año.
  if coalesce(v_aseg_nombre, '') ~* 'instituto nacional de seguros|\bins\b' then
    v_es_primer_anio := (coalesce(nullif(v_pol.mod_poliza, ''), '00') = '00');
  elsif v_pol.fecha_emision is not null then
    v_es_primer_anio := new.fecha_pago < (v_pol.fecha_emision + interval '1 year')::date;
  else
    v_es_primer_anio := coalesce(v_pol.tipo_movimiento, '') ~* 'emisi';
  end if;

  v_pct_com := case when v_es_primer_anio then v_pct_em else v_pct_ren end;

  select coalesce(pct_admin_cartera, 20.00) into v_pct_admin from public.perfiles where id = v_pol.owner_id;

  new.sociedad_id := v_pol.sociedad_id;
  new.owner_id := v_pol.owner_id;
  new.prima_neta := case when v_linea_iva then round(new.monto / 1.13, 2) else round(new.monto, 2) end;
  new.pct_comision := v_pct_com;
  new.comision_bruta := round(new.prima_neta * (v_pct_com / 100.0), 2);
  new.pct_admin := v_pct_admin;
  new.comision_suspendida := coalesce(v_pol.en_traspaso, false);
  new.comision_final := case
    when coalesce(v_pol.en_traspaso, false) then 0.00
    else round(new.comision_bruta * (1.0 - (v_pct_admin / 100.0)), 2)
  end;

  return new;
end;
$$;

drop trigger if exists trg_calcular_comision_pago on public.pagos;
create trigger trg_calcular_comision_pago
before insert or update of monto, poliza_id, fecha_pago, tipo_movimiento
on public.pagos
for each row execute function public.fn_calcular_comision_pago();

-- Trigger 3.2: Bitácora de cambios en tarifas y % administración
create or replace function public.fn_auditar_comisiones()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'sociedad_lineas' then
    insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
    values ('sociedad_lineas', coalesce(new.id, old.id), coalesce(new.sociedad_id, old.sociedad_id), to_jsonb(old), to_jsonb(new));
  elsif tg_table_name = 'perfiles' then
    if old.pct_admin_cartera is distinct from new.pct_admin_cartera then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
      values ('perfiles', new.id, new.sociedad_id,
              jsonb_build_object('pct_admin_cartera', old.pct_admin_cartera),
              jsonb_build_object('pct_admin_cartera', new.pct_admin_cartera));
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_bitacora_sociedad_lineas on public.sociedad_lineas;
create trigger trg_bitacora_sociedad_lineas
after insert or update or delete on public.sociedad_lineas
for each row execute function public.fn_auditar_comisiones();

drop trigger if exists trg_bitacora_perfiles_admin on public.perfiles;
create trigger trg_bitacora_perfiles_admin
after update on public.perfiles
for each row execute function public.fn_auditar_comisiones();

-- Vistas seguras (S3): son del dueño de la base y filtran por rol, sociedad y cartera dentro de la propia vista;
-- así el ASISTENTE puede leer pagos y perfiles SIN acceso a las tablas con comisiones.
drop view if exists public.perfiles_operativos cascade;
create view public.perfiles_operativos with (security_invoker = off) as
select
  id, sociedad_id, rol, es_agente, nombre, correo, cedula, telefono,
  agente_id, licencia_sugese, fecha_nacimiento,
  case when public.get_my_role() = 'ASISTENTE' then null else pct_admin_cartera end as pct_admin_cartera,
  modo_prueba, activo
from public.perfiles
where public.get_my_role() is not null
  and (
    public.get_my_role() = 'SUPERADMIN'
    or id = auth.uid()
    or sociedad_id = public.get_my_sociedad()
  );

drop view if exists public.pagos_operativos cascade;
create view public.pagos_operativos with (security_invoker = off) as
select
  id, sociedad_id, owner_id, poliza_id, fecha_pago, monto, moneda,
  referencia, origen, tipo_movimiento, numero_cuota, created_at
from public.pagos
where public.get_my_role() is not null
  and (
    public.get_my_role() = 'SUPERADMIN'
    or (
      sociedad_id = public.get_my_sociedad()
      and (
        public.get_my_role() = 'ADMIN'
        or owner_id = auth.uid()
        or (public.get_my_role() = 'ASISTENTE' and owner_id = public.get_my_agente())
      )
    )
  );

-- S4: el perfil propio y las asignaciones no se pueden manipular desde la aplicación
create or replace function public.fn_proteger_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_ag record;
begin
  if auth.uid() is null then
    return new;  -- SQL Editor / servicio interno
  end if;
  select rol::text into v_rol from public.perfiles where id = auth.uid() and activo = true;
  if v_rol = 'SUPERADMIN' then
    return new;
  end if;
  if new.id = auth.uid() then
    if new.rol::text is distinct from old.rol::text
       or new.sociedad_id is distinct from old.sociedad_id
       or new.es_agente is distinct from old.es_agente
       or new.agente_id is distinct from old.agente_id
       or new.pct_admin_cartera is distinct from old.pct_admin_cartera
       or new.activo is distinct from old.activo
       or new.licencia_sugese is distinct from old.licencia_sugese
       or new.correo is distinct from old.correo
       or new.cedula is distinct from old.cedula then
      raise exception 'No puedes modificar tu rol, sociedad, porcentajes, intermediario asignado ni datos de licencia. Solicítalo a tu administrador.';
    end if;
  end if;
  if new.agente_id is not null then
    select id, sociedad_id, rol::text as rol, es_agente into v_ag from public.perfiles where id = new.agente_id;
    if not found or v_ag.sociedad_id is distinct from new.sociedad_id or not (v_ag.rol = 'AGENTE' or v_ag.es_agente) then
      raise exception 'El intermediario asignado debe ser un agente de la misma sociedad.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_proteger_perfil on public.perfiles;
create trigger trg_proteger_perfil
before update on public.perfiles
for each row execute function public.fn_proteger_perfil();

-- S8: el tipo de cambio debe ser razonable respecto al último registro
create or replace function public.fn_validar_tc()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_ult record;
begin
  if new.compra <= 0 or new.venta <= 0 or new.venta < new.compra * 0.9 or new.venta > new.compra * 1.2 then
    raise exception 'Tipo de cambio fuera de rango.';
  end if;
  select compra, venta into v_ult from public.tipo_cambio_historial order by fecha desc, hora desc limit 1;
  if found and (new.venta > v_ult.venta * 1.15 or new.venta < v_ult.venta * 0.85) then
    raise exception 'El tipo de cambio difiere más de 15 %% del último registro; lo debe registrar el Superadministrador.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validar_tc on public.tipo_cambio_historial;
create trigger trg_validar_tc
before insert on public.tipo_cambio_historial
for each row execute function public.fn_validar_tc();

-- =========================================================================================
-- PARTE 4: ROW LEVEL SECURITY (RLS)
-- =========================================================================================

alter table public.perfiles enable row level security;
alter table public.aseguradoras enable row level security;
alter table public.lineas enable row level security;
alter table public.sociedades enable row level security;
alter table public.sociedad_lineas enable row level security;
alter table public.sugese_intermediarios enable row level security;
alter table public.historial_afiliacion enable row level security;
alter table public.bitacora_comisiones enable row level security;
alter table public.clientes enable row level security;
alter table public.polizas enable row level security;
alter table public.pagos enable row level security;
alter table public.conciliaciones_comisiones enable row level security;
alter table public.conciliaciones_comisiones_detalle enable row level security;
alter table public.tipo_cambio_historial enable row level security;

do $$
declare r record;
begin
  for r in (
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('perfiles','aseguradoras','lineas','sociedades','sociedad_lineas','sugese_intermediarios','historial_afiliacion','bitacora_comisiones','clientes','polizas','pagos','conciliaciones_comisiones','conciliaciones_comisiones_detalle','tipo_cambio_historial')
  ) loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- S3: el ASISTENTE solo lee su propio perfil de la tabla; el resto lo ve por la vista perfiles_operativos
create policy "perfiles_select" on public.perfiles for select
  using (
    id = auth.uid()
    or public.get_my_role() = 'SUPERADMIN'
    or (public.get_my_role() <> 'ASISTENTE' and sociedad_id = public.get_my_sociedad())
  );

create policy "perfiles_insert" on public.perfiles for insert
  with check (
    public.get_my_role() = 'SUPERADMIN'
    or (public.get_my_role() = 'ADMIN' and sociedad_id = public.get_my_sociedad() and rol::text in ('AGENTE', 'ASISTENTE'))
  );

create policy "perfiles_update" on public.perfiles for update
  using (
    id = auth.uid()
    or public.get_my_role() = 'SUPERADMIN'
    or (public.get_my_role() = 'ADMIN' and sociedad_id = public.get_my_sociedad() and rol::text in ('AGENTE', 'ASISTENTE'))
  )
  with check (
    public.get_my_role() = 'SUPERADMIN'
    or (id = auth.uid() and sociedad_id = public.get_my_sociedad() and rol::text = public.get_my_role())
    or (public.get_my_role() = 'ADMIN' and sociedad_id = public.get_my_sociedad() and rol::text in ('AGENTE', 'ASISTENTE'))
  );

create policy "aseguradoras_select" on public.aseguradoras for select using (auth.role() = 'authenticated');
create policy "aseguradoras_write" on public.aseguradoras for all using (public.get_my_role() = 'SUPERADMIN') with check (public.get_my_role() = 'SUPERADMIN');

create policy "lineas_select" on public.lineas for select using (auth.role() = 'authenticated');
create policy "lineas_write" on public.lineas for all using (public.get_my_role() = 'SUPERADMIN') with check (public.get_my_role() = 'SUPERADMIN');

create policy "sociedades_select" on public.sociedades for select using (auth.role() = 'authenticated');
create policy "sociedades_write" on public.sociedades for all using (public.get_my_role() = 'SUPERADMIN') with check (public.get_my_role() = 'SUPERADMIN');

create policy "sugese_inter_select" on public.sugese_intermediarios for select using (auth.role() = 'authenticated');
create policy "sugese_inter_write" on public.sugese_intermediarios for all using (public.get_my_role() = 'SUPERADMIN') with check (public.get_my_role() = 'SUPERADMIN');

create policy "hist_afiliacion_select" on public.historial_afiliacion for select
  using (public.get_my_role() = 'SUPERADMIN' or sociedad_id = public.get_my_sociedad() or sociedad_origen_id = public.get_my_sociedad());
create policy "hist_afiliacion_write" on public.historial_afiliacion for all
  using (public.get_my_role() = 'SUPERADMIN')
  with check (public.get_my_role() = 'SUPERADMIN');

create policy "bitacora_comisiones_select" on public.bitacora_comisiones for select
  using (public.get_my_role() = 'SUPERADMIN' or (public.get_my_role() = 'ADMIN' and sociedad_id = public.get_my_sociedad()));

create policy "sociedad_lineas_no_asistente" on public.sociedad_lineas for select
  using (public.get_my_role() <> 'ASISTENTE' and (public.get_my_role() = 'SUPERADMIN' or sociedad_id = public.get_my_sociedad()));
create policy "sociedad_lineas_write" on public.sociedad_lineas for all
  using (public.get_my_role() = 'SUPERADMIN' or (public.get_my_role() = 'ADMIN' and sociedad_id = public.get_my_sociedad()))
  with check (public.get_my_role() = 'SUPERADMIN' or (public.get_my_role() = 'ADMIN' and sociedad_id = public.get_my_sociedad()));

create policy "clientes_rls" on public.clientes for all
  using (
    public.get_my_role() = 'SUPERADMIN'
    or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid() or (public.get_my_role() = 'ASISTENTE' and owner_id = public.get_my_agente())))
  )
  with check (
    public.get_my_role() = 'SUPERADMIN'
    or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid() or (public.get_my_role() = 'ASISTENTE' and owner_id = public.get_my_agente())))
  );

create policy "polizas_rls" on public.polizas for all
  using (
    public.get_my_role() = 'SUPERADMIN'
    or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid() or (public.get_my_role() = 'ASISTENTE' and owner_id = public.get_my_agente())))
  )
  with check (
    public.get_my_role() = 'SUPERADMIN'
    or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid() or (public.get_my_role() = 'ASISTENTE' and owner_id = public.get_my_agente())))
  );

-- S3 + S5: el ASISTENTE no lee la tabla pagos (usa pagos_operativos) y nadie escribe pagos directo: solo por RPC
create policy "pagos_select_operativo" on public.pagos for select
  using (
    public.get_my_role() in ('SUPERADMIN', 'ADMIN', 'AGENTE')
    and (
      public.get_my_role() = 'SUPERADMIN'
      or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid()))
    )
  );

create policy "conc_com_rls" on public.conciliaciones_comisiones for all
  using (public.get_my_role() <> 'ASISTENTE' and (public.get_my_role() = 'SUPERADMIN' or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or usuario_id = auth.uid()))))
  with check (public.get_my_role() in ('SUPERADMIN', 'ADMIN', 'AGENTE') and (public.get_my_role() = 'SUPERADMIN' or sociedad_id = public.get_my_sociedad()));

create policy "conc_com_det_rls" on public.conciliaciones_comisiones_detalle for all
  using (public.get_my_role() <> 'ASISTENTE' and (public.get_my_role() = 'SUPERADMIN' or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid()))))
  with check (public.get_my_role() in ('SUPERADMIN', 'ADMIN', 'AGENTE') and (public.get_my_role() = 'SUPERADMIN' or (sociedad_id = public.get_my_sociedad() and (public.get_my_role() = 'ADMIN' or owner_id = auth.uid()))));

create policy "tc_select" on public.tipo_cambio_historial for select using (auth.role() = 'authenticated');
create policy "tc_insert" on public.tipo_cambio_historial for insert with check (public.get_my_role() in ('SUPERADMIN', 'ADMIN'));

-- =========================================================================================
-- PARTE 5: FUNCIONES TRANSACCIONALES RPC (ACID) — FASES 2, 4 Y 5
-- =========================================================================================

-- 5.1 REGISTRO ATÓMICO DE PAGO + ACTUALIZACIÓN DE PÓLIZA (SOPORTA ADMIN TRANSVERSAL)
create or replace function public.registrar_pago_atomico(
  p_pago jsonb,
  p_poliza_id uuid,
  p_poliza_campos jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_soc uuid;
  v_agente uuid;
  v_pol record;
  v_pago_id uuid;
  v_monto numeric;
  v_moneda text;
begin
  select rol::text, sociedad_id, agente_id
    into v_rol, v_soc, v_agente
    from public.perfiles
   where id = auth.uid() and activo = true;

  if v_rol is null then
    raise exception 'Usuario no autenticado o inactivo.';
  end if;

  v_monto := coalesce(nullif(p_pago->>'monto', '')::numeric, 0);
  if v_monto <= 0 then
    raise exception 'El monto del pago debe ser mayor a cero.';
  end if;

  select * into v_pol from public.polizas where id = p_poliza_id for update;
  if not found then
    raise exception 'La póliza no existe.';
  end if;

  v_moneda := coalesce(nullif(p_pago->>'moneda', ''), v_pol.moneda);
  if v_moneda not in ('CRC', 'USD') then
    raise exception 'Moneda inválida (%). Solo se admite CRC o USD.', v_moneda;
  end if;

  if v_rol <> 'SUPERADMIN' then
    if v_pol.sociedad_id <> v_soc then
      raise exception 'No tienes permisos sobre esta sociedad.';
    end if;
    if v_rol = 'AGENTE' and v_pol.owner_id <> auth.uid() then
      raise exception 'Esta póliza pertenece a otra cartera.';
    end if;
    if v_rol = 'ASISTENTE' and v_pol.owner_id <> v_agente then
      raise exception 'Esta póliza no pertenece al intermediario asignado.';
    end if;
  end if;

  v_pago_id := coalesce(nullif(p_pago->>'id', '')::uuid, gen_random_uuid());

  insert into public.pagos (
    id, sociedad_id, owner_id, poliza_id, fecha_pago, monto, moneda,
    referencia, origen, tipo_movimiento, numero_cuota, snapshot_previo
  ) values (
    v_pago_id,
    v_pol.sociedad_id,
    v_pol.owner_id,
    v_pol.id,
    (p_pago->>'fecha_pago')::date,
    v_monto,
    v_moneda,
    trim(p_pago->>'referencia'),
    coalesce(nullif(p_pago->>'origen', ''), 'CAJERO'),
    nullif(p_pago->>'tipo_movimiento', ''),
    coalesce(nullif(p_pago->>'numero_cuota', '')::integer, v_pol.numero_cuota),
    p_pago->'snapshot_previo'
  );

  update public.polizas
     set fecha_vencimiento       = coalesce(nullif(p_poliza_campos->>'fecha_vencimiento', '')::date, fecha_vencimiento),
         fecha_limite_pago       = coalesce(nullif(p_poliza_campos->>'fecha_limite_pago', '')::date, fecha_limite_pago),
         vigencia_contrato_desde = coalesce(nullif(p_poliza_campos->>'vigencia_contrato_desde', '')::date, vigencia_contrato_desde),
         vigencia_contrato_hasta = coalesce(nullif(p_poliza_campos->>'vigencia_contrato_hasta', '')::date, vigencia_contrato_hasta),
         mod_poliza              = coalesce(nullif(p_poliza_campos->>'mod_poliza', ''), mod_poliza),
         numero_cuota            = coalesce(nullif(p_poliza_campos->>'numero_cuota', '')::integer, numero_cuota),
         tipo_movimiento         = coalesce(nullif(p_poliza_campos->>'tipo_movimiento', ''), tipo_movimiento),
         cancelada_manual        = case when p_poliza_campos ? 'cancelada_manual'
                                        then (p_poliza_campos->>'cancelada_manual')::boolean
                                        else cancelada_manual end
   where id = v_pol.id;

  return v_pago_id;
end;
$$;

-- 5.2 REVERSIÓN ATÓMICA DE PAGO
create or replace function public.revertir_pago_atomico(
  p_pago_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_soc uuid;
  v_pago record;
  v_snap jsonb;
begin
  select rol::text, sociedad_id into v_rol, v_soc
    from public.perfiles
   where id = auth.uid() and activo = true;

  if v_rol not in ('SUPERADMIN', 'ADMIN') then
    raise exception 'Solo ADMIN o SUPERADMIN pueden revertir pagos.';
  end if;

  select * into v_pago from public.pagos where id = p_pago_id for update;
  if not found then
    raise exception 'El pago no existe.';
  end if;

  if v_rol <> 'SUPERADMIN' and v_pago.sociedad_id <> v_soc then
    raise exception 'No tienes permisos sobre esta sociedad.';
  end if;

  v_snap := v_pago.snapshot_previo;
  if v_snap is null then
    raise exception 'Este pago no tiene instantánea previa para revertir.';
  end if;

  update public.polizas
     set fecha_vencimiento       = coalesce(nullif(v_snap->>'fecha_vencimiento', '')::date, fecha_vencimiento),
         fecha_limite_pago       = coalesce(nullif(v_snap->>'fecha_limite_pago', '')::date, fecha_limite_pago),
         vigencia_contrato_desde = coalesce(nullif(v_snap->>'vigencia_contrato_desde', '')::date, vigencia_contrato_desde),
         vigencia_contrato_hasta = coalesce(nullif(v_snap->>'vigencia_contrato_hasta', '')::date, vigencia_contrato_hasta),
         mod_poliza              = coalesce(nullif(v_snap->>'mod_poliza', ''), mod_poliza),
         numero_cuota            = coalesce(nullif(v_snap->>'numero_cuota', '')::integer, numero_cuota),
         tipo_movimiento         = coalesce(nullif(v_snap->>'tipo_movimiento', ''), tipo_movimiento),
         cancelada_manual        = case when v_snap ? 'cancelada_manual'
                                        then (v_snap->>'cancelada_manual')::boolean
                                        else cancelada_manual end
   where id = v_pago.poliza_id;

  delete from public.pagos where id = p_pago_id;
  return true;
end;
$$;

-- 5.3 FASE 4: INICIAR TRASPASO DE CARTERA ENTRE SOCIEDADES (COPIA EN ESTADO EN_TRASPASO)
create or replace function public.iniciar_traspaso_cartera(
  p_intermediario_origen_id uuid,
  p_intermediario_destino_id uuid,
  p_fecha_efectiva date,
  p_motivo text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_orig record;
  v_dest record;
  v_traspaso_id uuid := gen_random_uuid();
  v_cli record;
  v_pol record;
  v_cli_dest_id uuid;
  v_cnt int := 0;
begin
  select rol::text into v_rol from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is distinct from 'SUPERADMIN' then
    raise exception 'Solo el Superadministrador puede iniciar traspasos de cartera.';
  end if;

  select * into v_orig from public.perfiles where id = p_intermediario_origen_id;
  select * into v_dest from public.perfiles where id = p_intermediario_destino_id;
  if v_orig.id is null or v_dest.id is null then
    raise exception 'Debe indicar perfiles válidos de origen y destino.';
  end if;
  if v_orig.id = v_dest.id or v_orig.sociedad_id is not distinct from v_dest.sociedad_id then
    raise exception 'El origen y el destino deben ser intermediarios de sociedades distintas.';
  end if;
  if not (v_dest.rol::text = 'AGENTE' or v_dest.es_agente) or not v_dest.activo then
    raise exception 'El destino debe ser un intermediario activo.';
  end if;

  insert into public.historial_afiliacion (
    id, intermediario_id, sociedad_origen_id, sociedad_id, perfil_anterior_id,
    estado_traspaso, desde, motivo
  ) values (
    v_traspaso_id, v_dest.id, v_orig.sociedad_id, v_dest.sociedad_id, v_orig.id,
    'EN_TRASPASO', coalesce(p_fecha_efectiva, current_date), p_motivo
  );

  for v_pol in
    select * from public.polizas
     where owner_id = v_orig.id
       and cancelada_manual = false
  loop
    select * into v_cli from public.clientes where id = v_pol.cliente_id;
    select id into v_cli_dest_id from public.clientes where owner_id = v_dest.id and cedula = v_cli.cedula limit 1;
    if v_cli_dest_id is null then
      v_cli_dest_id := gen_random_uuid();
      insert into public.clientes (
        id, sociedad_id, owner_id, cedula, nombre, nombre_contacto,
        telefono, correo, fecha_nacimiento, verificado, activo
      ) values (
        v_cli_dest_id, v_dest.sociedad_id, v_dest.id, v_cli.cedula, v_cli.nombre, v_cli.nombre_contacto,
        v_cli.telefono, v_cli.correo, v_cli.fecha_nacimiento, v_cli.verificado, true
      );
    end if;

    insert into public.polizas (
      sociedad_id, owner_id, cliente_id, aseguradora_id, linea_id, ramo,
      numero_poliza, mod_poliza, forma_pago, tipo_movimiento, moneda, prima_total,
      fecha_emision, vigencia_contrato_desde, vigencia_contrato_hasta,
      fecha_desde, fecha_hasta, fecha_vencimiento, fecha_limite_pago, numero_cuota,
      cancelada_manual, en_traspaso, traspaso_id, idioma_en, verificado, datos_rt
    ) values (
      v_dest.sociedad_id, v_dest.id, v_cli_dest_id, v_pol.aseguradora_id, v_pol.linea_id, v_pol.ramo,
      v_pol.numero_poliza, v_pol.mod_poliza, v_pol.forma_pago, v_pol.tipo_movimiento, v_pol.moneda, v_pol.prima_total,
      v_pol.fecha_emision, v_pol.vigencia_contrato_desde, v_pol.vigencia_contrato_hasta,
      v_pol.fecha_desde, v_pol.fecha_hasta, v_pol.fecha_vencimiento, v_pol.fecha_limite_pago, v_pol.numero_cuota,
      false, true, v_traspaso_id, v_pol.idioma_en, v_pol.verificado, v_pol.datos_rt
    )
    on conflict (sociedad_id, numero_poliza) do update
      set owner_id = excluded.owner_id,
          en_traspaso = true,
          traspaso_id = v_traspaso_id;

    v_cnt := v_cnt + 1;
  end loop;

  -- Todos los clientes del origen se copian, aunque no tengan pólizas no canceladas (quedan con 0 pólizas ligadas)
  insert into public.clientes (sociedad_id, owner_id, cedula, nombre, nombre_contacto, telefono, correo, fecha_nacimiento, verificado, activo)
  select v_dest.sociedad_id, v_dest.id, c.cedula, c.nombre, c.nombre_contacto, c.telefono, c.correo, c.fecha_nacimiento, c.verificado, true
    from public.clientes c
   where c.owner_id = v_orig.id
  on conflict (owner_id, cedula) do nothing;

  update public.historial_afiliacion set polizas_copiadas = v_cnt where id = v_traspaso_id;
  return v_traspaso_id;
end;
$$;

-- 5.4 FASE 4: RESOLVER TRASPASO (CONFIRMAR CON OFICIO O RECHAZAR)
create or replace function public.resolver_traspaso_cartera(
  p_traspaso_id uuid,
  p_accion text,
  p_numero_oficio text,
  p_fecha_oficio date,
  p_observacion text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_soc uuid;
  v_tr record;
begin
  select rol::text, sociedad_id into v_rol, v_soc from public.perfiles where id = auth.uid() and activo = true;
  if v_rol not in ('SUPERADMIN', 'ADMIN') then
    raise exception 'Solo SUPERADMIN o ADMIN pueden resolver traspasos.';
  end if;

  select * into v_tr from public.historial_afiliacion where id = p_traspaso_id for update;
  if not found then
    raise exception 'Traspaso no encontrado.';
  end if;
  if v_rol = 'ADMIN' and v_tr.sociedad_id is distinct from v_soc then
    raise exception 'Solo el administrador de la sociedad destino puede resolver este traspaso.';
  end if;
  if v_tr.estado_traspaso <> 'EN_TRASPASO' then
    raise exception 'Este traspaso ya fue resuelto (%).', v_tr.estado_traspaso;
  end if;

  if upper(p_accion) = 'CONFIRMADO' then
    update public.historial_afiliacion
       set estado_traspaso = 'CONFIRMADO',
           numero_oficio = p_numero_oficio,
           fecha_oficio = coalesce(p_fecha_oficio, current_date),
           observacion_resolucion = p_observacion
     where id = p_traspaso_id;

    update public.polizas
       set en_traspaso = false
     where traspaso_id = p_traspaso_id;

    update public.pagos pg
       set comision_suspendida = false,
           comision_final = round(pg.comision_bruta * (1.0 - (coalesce(pg.pct_admin, 20.0) / 100.0)), 2)
      from public.polizas pol
     where pg.poliza_id = pol.id
       and pol.traspaso_id = p_traspaso_id
       and pg.comision_suspendida = true;
  else
    update public.historial_afiliacion
       set estado_traspaso = 'RECHAZADO',
           hasta = current_date,
           observacion_resolucion = p_observacion
     where id = p_traspaso_id;

    update public.polizas
       set en_traspaso = false,
           cancelada_manual = true
     where traspaso_id = p_traspaso_id;
  end if;

  return true;
end;
$$;

-- 5.5 FASE 5: APLICAR AJUSTE DE COMISIÓN BRUTA CONCILIADA BAJO APROBACIÓN DEL USUARIO
create or replace function public.aplicar_ajuste_comision_conciliada(
  p_pago_id uuid,
  p_comision_bruta_real numeric
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_soc uuid;
  v_pago record;
begin
  select rol::text, sociedad_id into v_rol, v_soc from public.perfiles where id = auth.uid() and activo = true;
  if v_rol not in ('SUPERADMIN', 'ADMIN', 'AGENTE') then
    raise exception 'No tienes permisos para aprobar conciliaciones de comisión.';
  end if;

  select * into v_pago from public.pagos where id = p_pago_id for update;
  if not found then
    raise exception 'El pago no existe.';
  end if;

  if v_rol <> 'SUPERADMIN' and v_pago.sociedad_id <> v_soc then
    raise exception 'No tienes permisos sobre esta sociedad.';
  end if;
  if v_rol = 'AGENTE' and v_pago.owner_id <> auth.uid() then
    raise exception 'Solo puedes ajustar pagos de tu propia cartera.';
  end if;

  insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
  values (
    'pagos_conciliacion', v_pago.id, v_pago.sociedad_id,
    jsonb_build_object('comision_bruta', v_pago.comision_bruta, 'comision_final', v_pago.comision_final),
    jsonb_build_object('comision_bruta_real', p_comision_bruta_real)
  );

  update public.pagos
     set comision_bruta = round(p_comision_bruta_real, 2),
         comision_bruta_aseguradora = round(p_comision_bruta_real, 2),
         comision_final = case
           when comision_suspendida then 0.00
           else round(round(p_comision_bruta_real, 2) * (1.0 - (coalesce(pct_admin, 20.0) / 100.0)), 2)
         end,
         conciliado_aseguradora = true
   where id = p_pago_id;

  return true;
end;
$$;

-- 5.6 LIMPIEZA ATÓMICA DE DATOS OPERATIVOS POR SOCIEDAD
create or replace function public.limpiar_datos_sociedad(
  p_sociedad_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rol text;
  v_pagos int;
  v_polizas int;
  v_clientes int;
begin
  select rol::text into v_rol from public.perfiles where id = auth.uid() and activo = true;
  if v_rol <> 'SUPERADMIN' then
    raise exception 'Operación exclusiva del Superadministrador.';
  end if;

  if p_sociedad_id is null then
    raise exception 'Debe indicar una sociedad válida.';
  end if;

  delete from public.conciliaciones_comisiones_detalle where sociedad_id = p_sociedad_id;
  delete from public.conciliaciones_comisiones where sociedad_id = p_sociedad_id;

  delete from public.pagos where sociedad_id = p_sociedad_id;
  get diagnostics v_pagos = row_count;

  delete from public.polizas where sociedad_id = p_sociedad_id;
  get diagnostics v_polizas = row_count;

  delete from public.clientes where sociedad_id = p_sociedad_id;
  get diagnostics v_clientes = row_count;

  return jsonb_build_object(
    'pagos', v_pagos,
    'polizas', v_polizas,
    'clientes', v_clientes
  );
end;
$$;

-- =========================================================================================
-- PARTE 6: GRANTS EXPLÍCITOS
-- =========================================================================================
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
revoke insert, update, delete on public.pagos from authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon;
  end if;
end $$;
grant select on public.perfiles_operativos to authenticated;
grant select on public.pagos_operativos to authenticated;
grant execute on function public.get_my_role() to authenticated;
grant execute on function public.get_my_sociedad() to authenticated;
grant execute on function public.get_my_agente() to authenticated;
grant execute on function public.registrar_pago_atomico(jsonb, uuid, jsonb) to authenticated;
grant execute on function public.revertir_pago_atomico(uuid) to authenticated;
grant execute on function public.iniciar_traspaso_cartera(uuid, uuid, date, text) to authenticated;
grant execute on function public.resolver_traspaso_cartera(uuid, text, text, date, text) to authenticated;
grant execute on function public.aplicar_ajuste_comision_conciliada(uuid, numeric) to authenticated;
grant execute on function public.limpiar_datos_sociedad(uuid) to authenticated;

-- =========================================================================================
-- PARTE 7: DATOS BASE E IDENTIDAD VISUAL DE ASEGURADORAS (COSTA RICA)
-- =========================================================================================
insert into public.aseguradoras (nombre, nombre_corto, cedula_juridica, telefono, correo, color_primario, color_secundario)
values ('Instituto Nacional de Seguros', 'INS', '4-000001902-22', '22876000', 'contactenos@grupoins.com', '#059669', '#0284c7')
on conflict (nombre) do nothing;

update public.aseguradoras
   set nombre_corto = coalesce(nullif(nombre_corto, ''), 'INS'),
       color_primario = coalesce(nullif(color_primario, ''), '#059669'),
       color_secundario = coalesce(nullif(color_secundario, ''), '#0284c7')
 where nombre ~* 'instituto nacional de seguros|\bins\b';

update public.aseguradoras
   set nombre_corto = coalesce(nullif(nombre_corto, ''), 'MAPFRE'),
       color_primario = coalesce(nullif(color_primario, ''), '#dc2626'),
       color_secundario = coalesce(nullif(color_secundario, ''), '#f87171')
 where nombre ~* 'mapfre';

update public.aseguradoras
   set nombre_corto = coalesce(nullif(nombre_corto, ''), 'QUÁLITAS'),
       color_primario = coalesce(nullif(color_primario, ''), '#7c3aed'),
       color_secundario = coalesce(nullif(color_secundario, ''), '#a78bfa')
 where nombre ~* 'qu[aá]litas';

update public.aseguradoras
   set nombre_corto = coalesce(nullif(nombre_corto, ''), 'ASSA'),
       color_primario = coalesce(nullif(color_primario, ''), '#1d4ed8'),
       color_secundario = coalesce(nullif(color_secundario, ''), '#3b82f6')
 where nombre ~* '\bassa\b';

update public.aseguradoras
   set nombre_corto = coalesce(nullif(nombre_corto, ''), 'LAFISE'),
       color_primario = coalesce(nullif(color_primario, ''), '#15803d'),
       color_secundario = coalesce(nullif(color_secundario, ''), '#22c55e')
 where nombre ~* 'lafise';

update public.aseguradoras
   set nombre_corto = coalesce(nullif(nombre_corto, ''), 'MNK'),
       color_primario = coalesce(nullif(color_primario, ''), '#0284c7'),
       color_secundario = coalesce(nullif(color_secundario, ''), '#38bdf8')
 where nombre ~* '\bmnk\b';

-- #####################################################################
-- v3.3 · Catálogo de productos, líneas, símbolos, comisiones
-- #####################################################################
-- =========================================================================================
-- SMARTSEGURO CR — MIGRACIÓN v3.3 (CATÁLOGO DE 803 PRODUCTOS) — VALIDADA EN BASE LOCAL
-- Ejecutar completa en Supabase -> SQL Editor -> Run. Es atómica: si una verificación falla, no se cambia nada.
-- Crea un respaldo en el esquema respaldo_20261208 (se elimina después con: drop schema respaldo_20261208 cascade;)
-- =========================================================================================
begin;

-- 0. Respaldo de seguridad (esquema aparte, invisible para la app). Se elimina después con:  drop schema respaldo_20261208 cascade;
create schema respaldo_20261208;
create table respaldo_20261208.aseguradoras as select * from public.aseguradoras;
create table respaldo_20261208.lineas as select * from public.lineas;
create table respaldo_20261208.sociedad_lineas as select * from public.sociedad_lineas;
create table respaldo_20261208.polizas_linea as select id, linea_id from public.polizas;
create table respaldo_20261208.sociedades_aseg as select id, aseguradora_exclusiva_id from public.sociedades;
create table respaldo_20261208.sugese_inter_aseg as select id, aseguradora_id from public.sugese_intermediarios;

-- 1. Código SUGESE en aseguradoras y fusión del INS duplicado
alter table public.aseguradoras add column if not exists codigo_sugese text;
create unique index if not exists uq_aseguradoras_codigo_sugese on public.aseguradoras(codigo_sugese) where codigo_sugese is not null;

update public.aseguradoras set codigo_sugese = 'A01' where nombre = 'INSTITUTO NACIONAL DE SEGUROS';
update public.aseguradoras set codigo_sugese = 'A02' where upper(nombre) = upper('SEGUROS DEL MAGISTERIO S.A.');
update public.aseguradoras set codigo_sugese = 'A03' where upper(nombre) = upper('MAPFRE | SEGUROS COSTA RICA S.A.');
update public.aseguradoras set codigo_sugese = 'A05' where upper(nombre) = upper('ASSA COMPAÑÍA DE SEGUROS, S.A.');
update public.aseguradoras set codigo_sugese = 'A06' where upper(nombre) = upper('PAN AMERICAN LIFE INSURANCE DE COSTA RICA, S.A.');
update public.aseguradoras set codigo_sugese = 'A07' where upper(nombre) = upper('COMPAÑÍA INTERNACIONAL DE SEGUROS FILIAL IS-CR S.A.');
update public.aseguradoras set codigo_sugese = 'A08' where upper(nombre) = upper('DAVIVIENDA SEGUROS COSTA RICA, S.A.');
update public.aseguradoras set codigo_sugese = 'A09' where upper(nombre) = upper('QUALITAS COMPAÑÍA DE SEGUROS (COSTA RICA), S.A.');
update public.aseguradoras set codigo_sugese = 'A10' where upper(nombre) = upper('BEST MERIDIAN INSURANCE COMPANY');
update public.aseguradoras set codigo_sugese = 'A12' where upper(nombre) = upper('ASEGURADORA SAGICOR COSTA RICA SOCIEDAD ANÓNIMA');
update public.aseguradoras set codigo_sugese = 'A13' where upper(nombre) = upper('MNK Seguros Compañía Aseguradora, S.A.');
update public.aseguradoras set codigo_sugese = 'A14' where upper(nombre) = upper('SEGUROS LAFISE COSTA RICA S.A.');

-- Fusión: se conserva 'INSTITUTO NACIONAL DE SEGUROS' (tiene las pólizas); se elimina el duplicado sin pólizas
update public.sociedades set aseguradora_exclusiva_id = (select id from public.aseguradoras where nombre = 'INSTITUTO NACIONAL DE SEGUROS')
 where aseguradora_exclusiva_id = (select id from public.aseguradoras where nombre = 'Instituto Nacional de Seguros');
update public.sugese_intermediarios set aseguradora_id = (select id from public.aseguradoras where nombre = 'INSTITUTO NACIONAL DE SEGUROS')
 where aseguradora_id = (select id from public.aseguradoras where nombre = 'Instituto Nacional de Seguros');
update public.polizas set aseguradora_id = (select id from public.aseguradoras where nombre = 'INSTITUTO NACIONAL DE SEGUROS')
 where aseguradora_id = (select id from public.aseguradoras where nombre = 'Instituto Nacional de Seguros');
update public.conciliaciones_comisiones set aseguradora_id = (select id from public.aseguradoras where nombre = 'INSTITUTO NACIONAL DE SEGUROS')
 where aseguradora_id = (select id from public.aseguradoras where nombre = 'Instituto Nacional de Seguros');

-- Trigger heredado duplicado (trg_calcular_comision / calcular_comision): lo reemplaza fn_calcular_comision_pago
drop trigger if exists trg_calcular_comision on public.pagos;
do $dr$ begin
  drop function if exists public.calcular_comision();
exception when dependent_objects_still_exist then null;
end $dr$;
-- (las líneas del duplicado se eliminan en la sección 3)

-- 1b. Corrección de fn_auditar_comisiones (v3.2): en DELETE no existe NEW (Postgres 17 falla con 'record new has no field id')
create or replace function public.fn_auditar_comisiones()
returns trigger language plpgsql security definer set search_path = public as $au$
begin
  if tg_table_name = 'sociedad_lineas' then
    if tg_op = 'DELETE' then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
      values ('sociedad_lineas', old.id, old.sociedad_id, to_jsonb(old), null);
    elsif tg_op = 'INSERT' then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
      values ('sociedad_lineas', new.id, new.sociedad_id, null, to_jsonb(new));
    else
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
      values ('sociedad_lineas', new.id, new.sociedad_id, to_jsonb(old), to_jsonb(new));
    end if;
  elsif tg_table_name = 'perfiles' and tg_op = 'UPDATE' then
    if old.pct_admin_cartera is distinct from new.pct_admin_cartera then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
      values ('perfiles', new.id, new.sociedad_id,
              jsonb_build_object('pct_admin_cartera', old.pct_admin_cartera),
              jsonb_build_object('pct_admin_cartera', new.pct_admin_cartera));
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $au$;

-- 2. Estructura nueva de líneas / productos
alter table public.lineas add column if not exists codigo_sugese text;
alter table public.lineas add column if not exists categoria text;
alter table public.lineas add column if not exists linea_sugese text;
alter table public.lineas add column if not exists modalidad text;
alter table public.lineas add column if not exists monedas text not null default 'CRC';
alter table public.lineas add column if not exists vigencia text;
alter table public.lineas add column if not exists renovable boolean;
alter table public.lineas add column if not exists autoexpedible boolean;
alter table public.lineas add column if not exists origen text not null default 'SUGESE' check (origen in ('SUGESE','INTERNO'));
alter table public.lineas add column if not exists comision_maxima_anual numeric(14,2);  -- NULL = no aplica
alter table public.sociedad_lineas add column if not exists comision_maxima_anual numeric(14,2);  -- NULL = usa la de la línea
alter table public.sociedades add column if not exists codigo_interno_ins text;
alter table public.perfiles add column if not exists vinculo text not null default 'CORREDURIA';  -- CORREDURIA | AGENCIA | DIRECTO (agente acreditado directamente por la aseguradora: sin administración de cartera)
alter table public.perfiles drop constraint if exists perfiles_vinculo_chk;
alter table public.perfiles add constraint perfiles_vinculo_chk check (vinculo in ('CORREDURIA','AGENCIA','DIRECTO'));
update public.perfiles p set vinculo = 'AGENCIA' from public.sociedades s where s.id = p.sociedad_id and s.tipo = 'SA';
-- Tipo de sociedad nuevo 'AD' = agente directo (una sociedad por agente acreditado directamente por la aseguradora)
alter table public.sociedades drop constraint if exists sociedades_tipo_check;
alter table public.sociedades add constraint sociedades_tipo_check check (tipo in ('SC','SA','AD'));
update public.perfiles p set vinculo = 'DIRECTO' from public.sociedades s where s.id = p.sociedad_id and s.tipo = 'AD';
alter table public.pagos add column if not exists comision_calculada numeric(14,2);
alter table public.pagos add column if not exists comision_topada boolean not null default false;
alter table public.conciliaciones_comisiones_detalle add column if not exists recibo text;
alter table public.conciliaciones_comisiones_detalle add column if not exists fecha_pagado date;
alter table public.conciliaciones_comisiones_detalle add column if not exists frecuencia_pago text;
alter table public.conciliaciones_comisiones_detalle add column if not exists pago_id uuid references public.pagos(id) on delete set null;
alter table public.lineas add column if not exists pct_emision_base numeric(6,2) not null default 0;
alter table public.lineas add column if not exists pct_renovacion_base numeric(6,2) not null default 0;
alter table public.lineas add column if not exists escala_renovacion text;
alter table public.lineas add column if not exists fuente_comision text;
alter table public.lineas add column if not exists nota_comision text;

create table if not exists public.linea_simbolos (
  linea_id uuid not null references public.lineas(id) on delete cascade,
  simbolo text not null,
  primary key (linea_id, simbolo)
);
create index if not exists idx_linea_simbolos_simbolo on public.linea_simbolos(upper(simbolo));
alter table public.linea_simbolos enable row level security;
drop policy if exists "linea_simbolos_select" on public.linea_simbolos;
drop policy if exists "linea_simbolos_write" on public.linea_simbolos;
create policy "linea_simbolos_select" on public.linea_simbolos for select using (auth.role() = 'authenticated');
create policy "linea_simbolos_write" on public.linea_simbolos for all using (public.get_my_role() = 'SUPERADMIN') with check (public.get_my_role() = 'SUPERADMIN');
grant select on public.linea_simbolos to authenticated;

-- 3. CARGA DESDE CERO (alcance confirmado: se conservan pólizas, clientes y pagos): borra tarifas y líneas actuales; polizas.linea_id quedará en NULL
--    y se re-vincula en la sección 5 solo donde el símbolo apunte a un único producto.
-- En producción polizas.linea_id no tiene ON DELETE SET NULL: se desvincula primero (el vínculo anterior queda en el respaldo)
update public.polizas set linea_id = null where linea_id is not null;
-- la carga masiva no llena la bitácora con tarifas del catálogo anterior (quedan en el respaldo)
alter table public.sociedad_lineas disable trigger trg_bitacora_sociedad_lineas;
delete from public.sociedad_lineas;
alter table public.sociedad_lineas enable trigger trg_bitacora_sociedad_lineas;
delete from public.lineas;
alter table public.lineas drop constraint if exists lineas_aseguradora_id_ramo_nombre_key;
delete from public.aseguradoras where nombre = 'Instituto Nacional de Seguros';
create unique index if not exists uq_lineas_codigo on public.lineas(aseguradora_id, codigo_sugese);

-- 4. Productos (803 = 801 SUGESE + 2 internos Riesgos del Trabajo)
insert into public.lineas (aseguradora_id, codigo_sugese, categoria, ramo, linea_sugese, nombre, modalidad, monedas, vigencia, renovable, autoexpedible, origen, paga_iva, activa, symb, pct_emision_base, pct_renovacion_base, escala_renovacion, fuente_comision, nota_comision)
select a.id, v.codigo, v.categoria, coalesce(v.ramo,''), v.linea, v.nombre, v.modalidad, coalesce(v.monedas,''), v.vigencia, v.renovable, v.autoexpedible, v.origen, v.iva, (coalesce(v.monedas,'') <> ''), coalesce(v.symb,''), v.pe, v.pr, v.escala, v.fuente, v.nota
from (values
  ('A01', 'G01-01-A01-012', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO VOLUNTARIO DE AUTOMÓVILES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'AUT|AUC|AUL', 15.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'G01-01-A01-1003', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO INS KM', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Menor a un año', true, false, 'SUGESE', true, 'AUT|AUC|AUL', 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A01', 'G01-01-A01-1048', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO ASISTENCIA EN CARRETERA DEL INS AUTOEXPEDIBLE', 'Individual', 'CRC', 'Anual, Menor a un año', false, true, 'SUGESE', true, null, 10.0, 0.0, null, 'Tabla de comisiones (nombre casi exacto; base individual); renovación N/A en tabla', null),
  ('A01', 'G01-01-A01-335', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'INS CREDIAUTO COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A03', 'G01-01-A03-1087', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVIL MAPFRE 303', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G01-01-A03-332', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO NUEVA PÓLIZA LÍDER', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A03', 'G01-01-A03-702', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMOVIL MAPFRE MAS SEGURO', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A05', 'G01-01-A05-207', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G01-01-A05-208', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G01-01-A05-407', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO COLECTIVO DE AUTOMÓVILES (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G01-01-A05-408', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO COLECTIVO DE AUTOMÓVILES (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G01-01-A07-826', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO COLECTIVO DE AUTOMÓVILES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G01-01-A07-841', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G01-01-A08-1079', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO COLECTIVO DE AUTOMÓVILES (COLONES - DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A09', 'G01-01-A09-1002', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOEXPEDIBLE ROBO PARCIAL Y DAÑO DE AUTOPARTES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A09', 'G01-01-A09-1147', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO RESCATA TU CRÉDITO AUTOMOTRIZ', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A09', 'G01-01-A09-241', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 13.0, 13.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A09', 'G01-01-A09-904', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOEXPEDIBLE AUTOS Y ASISTENCIA', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A09', 'G01-01-A09-907', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOEXPEDIBLE PAGO POR ACCIDENTE AUTOMOTOR', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A09', 'G01-01-A09-995', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOEXPEDIBLE PAGO POR DAÑOS EN ACCESORIOS Y LLANTAS', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G01-01-A13-1160', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO MNK AUTO PROTECCIÓN FLEXIBLE COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G01-01-A13-1161', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO MNK AUTO PROTECCIÓN FLEXIBLE', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G01-01-A13-506', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES “PROTECCIÓN TOTAL VIAL”', 'Individual', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 17.0, 17.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A13', 'G01-01-A13-699', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES PROTECCIÓN TOTAL VIAL, MODALIDAD COLECTIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G01-01-A13-703', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO EXTENSION DE GARANTIAS PARA VEHICULOS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-1028', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOEXPEDIBLE DE GARANTIA EXTENDIDA AUTOMOVILES', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-1056', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOMOVIL AUTOEXPEDIBLE MULTIMONEDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-1109', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO AUTOEXPEDIBLE DE LICENCIA DE CONDUCIR MULTIMONEDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-563', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'AUTOMÓVILES COLECTIVO COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-569', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'AUTOMÓVILES INDIVIDUAL COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-572', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'AUTOMÓVILES INDIVIDUAL DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-573', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'AUTOMÓVILES COLECTIVO DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-715', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO DE AUTOMÓVILES LAFISE PLUS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G01-01-A14-930', 'Generales', 'Automóvil', 'Vehículos terrestres motorizados', 'SEGURO COLECTIVO DE AUTOMÓVILES LAFISE PLUS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G02-03-A01-125', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'SEGURO DE EMBARCACIONES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'EMB', 11.0, 7.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A03', 'G02-03-A03-1137', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'SEGURO DE CASCO Y NAVEGACIÓN', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G02-03-A05-167', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'SEGURO DE YATES (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G02-03-A05-168', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'SEGURO DE YATES (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A07', 'G02-03-A07-948', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'SEGURO DE CASCO MARITIMO', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G02-03-A12-685', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'SEGURO YATE PROTEGIDO', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G02-03-A13-742', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'MNK EMBARCACIONES', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G02-03-A14-579', 'Generales', 'Vehículos marítimos', 'Vehículos marítimos', 'EMBARCACIONES DE RECREO DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Tabla: sin porcentaje fijo (A NEGOCIACION CON REASEGURO FACULTATIVO)', null),
  ('A01', 'G03-47-A01-057', 'Generales', 'Aviación', 'Aviación', 'SEGURO DE AVIACIÓN', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'AVI', 8.0, 8.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A05', 'G03-47-A05-1073', 'Generales', 'Aviación', 'Aviación', 'SEGURO DE AVIACION-CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G03-47-A07-862', 'Generales', 'Aviación', 'Aviación', 'SEGURO DE AVIACIÓN (CONTRATO TIPO)', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G03-47-A13-700', 'Generales', 'Aviación', 'Aviación', 'SEGURO AVIACION COMERCIAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G03-47-A14-575', 'Generales', 'Aviación', 'Aviación', 'AVIACIÓN, DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Tabla: sin porcentaje fijo (A NEGOCIACION CON REASEGURO FACULTATIVO)', null),
  ('A01', 'G05-48-A01-069', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA IMPORTACIÓN Y EXPORTACIÓN', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Por duración', true, false, 'SUGESE', true, 'CAR|CAM', 21.0, 14.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G05-48-A01-071', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE TRANSPORTE INTERIOR COMBUSTIBLE COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 14.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G05-48-A01-078', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE TRANSPORTE INTERIOR', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'CAM|CAR', 21.0, 14.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G05-48-A01-084', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE TRANSPORTE INTERIOR CONTENEDORES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'CCO', 21.0, 14.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G05-48-A01-085', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE TRANSPORTE INTERIOR CONTENEDORES DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'CCO', 21.0, 14.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A03', 'G05-48-A03-340', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO CARGA DE MERCANCÍAS DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G05-48-A03-388', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO TRANSPORTE LOCAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G05-48-A03-424', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO TRANSPORTE INTERNACIONAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G05-48-A05-163', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA TERRESTRE COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G05-48-A05-164', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA TERRESTRE DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G05-48-A05-182', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G05-48-A05-183', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G05-48-A05-510', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO COLECTIVO DE CARGA –CONTRATO TIPO COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G05-48-A05-511', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO COLECTIVO DE CARGA –CONTRATO TIPO DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G05-48-A07-798', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE TRANSPORTE TERRESTRE DE BIENES', 'Individual', 'CRC,USD', 'Anual, Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G05-48-A07-835', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA IMPORTACIÓN Y EXPORTACIÓN (CONTRATO TIPO)', 'Individual', 'CRC,USD', 'Anual, Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G05-48-A08-1000', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO TRANSPORTE DE MERCADERÍAS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G05-48-A13-478', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA INTERNACIONAL COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G05-48-A13-479', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA INTERNACIONAL DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G05-48-A13-576', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA INTERIOR COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G05-48-A13-577', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE CARGA INTERIOR DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G05-48-A13-797', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO STOCK THROUGHPUT', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G05-48-A14-1092', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'SEGURO DE TRANSPORTE INTERNACIONAL DE CARGA MULTIMONEDA COLONES/DOLARES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G05-48-A14-556', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'TRANSPORTE INTERNACIONAL DE CARGA (DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G05-48-A14-621', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'TRANSPORTE NACIONAL DE CARGA COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G05-48-A14-679', 'Generales', 'Mercancías transportadas', 'Mercancías transportadas', 'TRANSPORTE NACIONAL DE CARGA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G06-44-A01-028', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'HOGAR SEGURO 2000', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'INC|IMR', 25.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'Coberturas C y D: Emisión 15%, Renovación 13%'),
  ('A01', 'G06-44-A01-030', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO SISTEMA FINANCIERO NACIONAL PARA LA VIVIENDA EN COLONES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'INC|IMR', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G06-44-A01-048', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE INCENDIO COMERCIAL E INDUSTRIAL', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'INC|IMR', 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'A) COMISIONES EN CONTRATOS FACULTATIVOS: 20% SOBRE LA COMSION PAGADA AL INS POR EL REASEGURADOR. B) COBERTURA D: EMISION 15%, RENOVACION 12%'),
  ('A01', 'G06-44-A01-140', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE OBRA CIVIL TERMINADA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'OCT', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'A) COMISIONES EN CONTRATOS FACULTATIVOS: 20% SOBRE LA COMSION PAGADA AL INS POR EL REASEGURADOR.'),
  ('A01', 'G06-44-A01-142', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE HOGAR COMPRENSIVO', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'INC|IMR', 25.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'Coberturas C y D: Emisión 15%, Renovación 13%'),
  ('A01', 'G06-44-A01-263', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE INCENDIO PARA RIESGOS ALTAMENTE PROTEGIDOS DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, 'INC', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G06-44-A03-278', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO HOGAR TOTAL', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A03', 'G06-44-A03-304', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO MULTIRRIESGO EMPRESA', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A03', 'G06-44-A03-353', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO INDIVIDUAL INCENDIO COMERCIAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G06-44-A03-382', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO TODO RIESGO DE PÉRDIDA MATERIAL', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 18.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A03', 'G06-44-A03-402', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO PÓLIZA SUPERIOR DE TODO RIESGO DE PÉRDIDA FÍSICA O DAÑO MATERIAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G06-44-A03-546', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO DE PÉRDIDA FÍSICA O DAÑO MATERIAL Y ELEMENTO DE TIEMPO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-44-A05-165', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE INCENDIO (COLONES)', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-44-A05-166', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE INCENDIO (DÓLARES)', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-44-A05-186', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A05', 'G06-44-A05-187', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A05', 'G06-44-A05-188', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO E INTERRUPCIÓN DE NEGOCIO (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G06-44-A05-189', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO E INTERRUPCIÓN DE NEGOCIO (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G06-44-A05-250', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'TODO RIESGO PARA CONTRATISTAS (COLONES)', 'Individual', 'CRC', 'Anual, Mayor a un año, Menor a un año', false, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G06-44-A05-251', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'TODO RIESGO PARA CONTRATISTAS (DÓLARES)', 'Individual', 'USD', 'Anual, Mayor a un año, Menor a un año', false, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G06-44-A05-427', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO COLECTIVO DE INCENDIO RESIDENCIAL (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-44-A05-428', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO COLECTIVO DE INCENDIO RESIDENCIAL (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G06-44-A08-369', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'PROTECCIÓN HOGAR (COLONES - DÓLARES)', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G06-44-A13-443', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO PROTECCIÓN INTEGRAL AL HOGAR COLONES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 25.0, 23.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G06-44-A13-444', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO PROTECCIÓN INTEGRAL AL HOGAR DÓLARES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 25.0, 23.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G06-44-A13-453', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO INDUSTRIAL Y COMERCIAL COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G06-44-A13-454', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO INDUSTRIAL Y COMERCIAL DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G06-44-A13-455', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'PROTECCIÓN INTEGRAL COMERCIO E INDUSTRIA COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G06-44-A13-456', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'PROTECCIÓN INTEGRAL COMERCIO E INDUSTRIA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G06-44-A13-466', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO DE MONTAJE COLONES', 'Individual', 'CRC', 'Por duración', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-44-A13-467', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO DE TODO RIESGO DE MONTAJE DÓLARES', 'Individual', 'USD', 'Por duración', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-44-A13-539', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO RIESGOS VARIOS COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-44-A13-540', 'Generales', 'Incendio y líneas aliadas', 'Incendio y líneas aliadas', 'SEGURO RIESGOS VARIOS DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-68-A13-1100', 'Generales', 'Incendio y líneas aliadas', 'Incendio industrial', 'SEGURO RIESGOS VARIOS MODALIDAD COLECTIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G06-69-A01-795', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO INCENDIO MULTIRRIESGOS', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'IMR', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-69-A05-774', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO DE INCENDIO COMERCIAL ASSA PACK', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G06-69-A07-838', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO DE INCENDIO DE TODO RIESGO E INTERRUPCIÓN DE NEGOCIOS – CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G06-69-A08-823', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO DE TODO RIESGO COMERCIAL (COLONES - DÓLARES)', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G06-69-A08-902', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO DE INCENDIO COMERCIAL “TRANQUILIDAD PYME”', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G06-69-A12-568', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO TODO RIESGO DE MARINAS DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G06-69-A12-680', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO PROTECCION SOBRE TODO RIESGO', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G06-69-A12-917', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'PROTECCIÓN SOBRE TODO RIESGO', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G06-69-A13-544', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO TOTAL HOTELES COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-69-A13-545', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO TOTAL HOTELES DÓLARES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-69-A13-565', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO TOTAL RESTAURANTES COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G06-69-A13-566', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'SEGURO TOTAL RESTAURANTES DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A14', 'G06-69-A14-559', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'INCENDIO COMERCIAL E INDUSTRIAL DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-69-A14-560', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'INCENDIO TODO RIESGO DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-69-A14-603', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'INCENDIO COMERCIAL E INDUSTRIAL COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-69-A14-634', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'INCENDIO TODO RIESGO COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-69-A14-790', 'Generales', 'Incendio y líneas aliadas', 'Incendio comercial', 'INCENDIO COMERCIAL LAFISE PLUS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-70-A05-522', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'ASSA HOGAR PROTEGIDO (COLONES)', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G06-70-A05-523', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'ASSA HOGAR PROTEGIDO (DÓLARES)', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G06-70-A07-793', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO COLECTIVO DE INCENDIO PARA CARTERAS HIPOTECARIAS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G06-70-A08-518', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO DE HOGAR COLECTIVO DEUDORES TRANQUILIDAD PLENA HOGAR COLONES', 'Colectivo contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G06-70-A08-519', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO DE HOGAR COLECTIVO DEUDORES TRANQUILIDAD PLENA HOGAR', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G06-70-A12-740', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO COLECTIVO INCENDIO RESIDENCIAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G06-70-A13-1106', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN AL HOGAR Y MENAJE', 'Individual', 'CRC,USD', 'Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G06-70-A13-833', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'ZONA SEGURA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G06-70-A13-836', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'PROTECCIÓN INTEGRAL FAMILIAR', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A14', 'G06-70-A14-1055', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'AUTOEXPEDIBLE CONTENIDO SEGURO', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-1070', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO AUTOEXPEDIBLE INCENDIO HOGAR', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-547', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR INDIVIDUAL TODO RIESGO COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-548', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR INDIVIDUAL TODO RIESGO DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-549', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR COLECTIVO TODO RIESGO COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-550', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR COLECTIVO TODO RIESGO DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-554', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR COLECTIVO RIESGOS NOMBRADOS, COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-555', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR COLECTIVO RIESGOS NOMBRADOS, DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-591', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR INDIVIDUAL RIESGOS NOMBRADOS COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-622', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'INCENDIO HOGAR INDIVIDUAL RIESGOS NOMBRADOS DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G06-70-A14-874', 'Generales', 'Incendio y líneas aliadas', 'Incendio hogar', 'SEGURO DE CONDOMINIOS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-29-A01-022', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO DE CONSTRUCCIÓN', 'Individual', 'CRC,USD', 'Por duración', false, false, 'SUGESE', true, 'TRC', 21.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A01', 'G07-29-A01-499', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO DE CONSTRUCCIÓN DÓLARES –CONTRATO TIPO', 'Individual', 'USD', 'Anual, Por duración', true, false, 'SUGESE', true, 'TRC', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G07-29-A03-410', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO TODO RIESGO CONSTRUCCIÓN', 'Individual', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, null, 16.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A07', 'G07-29-A07-828', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO CONSTRUCCIÓN', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G07-29-A12-845', 'Generales', 'Otros daños a los bienes', 'Construcción', 'TODO RIESGO CONSTRUCCIÓN', 'Individual', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-29-A13-472', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO DE CONSTRUCCIÓN COLONES', 'Individual', 'CRC', 'Por duración', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G07-29-A13-473', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO DE CONSTRUCCIÓN DÓLARES', 'Individual', 'USD', 'Por duración', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A14', 'G07-29-A14-561', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO DE CONSTRUCCIÓN (COLONES)', 'Individual', 'CRC', 'Por duración', false, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A14', 'G07-29-A14-562', 'Generales', 'Otros daños a los bienes', 'Construcción', 'SEGURO DE TODO RIESGO DE CONSTRUCCIÓN (DÓLARES)', 'Individual', 'USD', 'Por duración', false, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'G07-42-A01-020', 'Generales', 'Otros daños a los bienes', 'Valores', 'SEGURO DE VALORES EN TRÁNSITO', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'VTR', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A03', 'G07-42-A03-844', 'Generales', 'Otros daños a los bienes', 'Valores', 'POLIZA DE SEGURO SOBRE DINERO Y VALORES PARA NEGOCIACIONES INDUSTRIALES Y COMERCIALES', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-42-A07-869', 'Generales', 'Otros daños a los bienes', 'Valores', 'SEGURO DE DINERO Y VALORES', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-42-A13-476', 'Generales', 'Otros daños a los bienes', 'Valores', 'SEGURO DE DINERO Y VALORES COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G07-42-A13-477', 'Generales', 'Otros daños a los bienes', 'Valores', 'SEGURO DE DINERO Y VALORES DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A01', 'G07-43-A01-026', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO LOCAL COMERCIAL E INDUSTRIAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, 'ROB', 19.0, 16.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'G07-43-A01-031', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO UNIDAD HABITACIONAL', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'ROB', 19.0, 16.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'G07-43-A01-1143', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN DE DOCUMENTOS', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G07-43-A03-687', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE TERMINALES MOVILES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-1053', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO BOLSO PROTEGIDO PLUS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-492', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE CONTENIDOS RESIDENCIAL (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-493', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE CONTENIDOS RESIDENCIAL (DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-502', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE CONTENIDOS COMERCIAL E INDUSTRIAL CONTRATO TIPO (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-503', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE CONTENIDOS COMERCIAL E INDUSTRIAL (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-504', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE CONTENIDOS COMERCIAL E INDUSTRIAL CONTRATO TIPO (DÓLARES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-505', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE ROBO DE CONTENIDOS COMERCIAL E INDUSTRIAL (DÓLARES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-527', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE TARJETA DE CRÉDITO / DÉBITO – BIENESTAR BOLSO Y COMPRAS (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-693', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO COLECTIVO DE ROBO Y DAÑO ACCIDENTAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-737', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO DE REPOSICION DE DOCUMENTOS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-926', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE MIS DOCUMENTOS PROTEGIDOS', 'Individual', 'CRC', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-43-A05-934', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE MIS PERTENENCIAS  PROTEGIDAS', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-43-A07-1129', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE BOLSO SEGURO TOTAL', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-43-A07-1134', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN INSTANTÁNEA', 'Individual', 'CRC,USD', 'Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-43-A07-1153', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE DE COMPRA PROTEGIDA', 'Individual', 'CRC,USD', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-43-A07-809', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO MI COMPRA PROTEGIDA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-43-A07-954', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO AUTOEXPEDIBLE MIS COMPRAS SEGURAS', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G07-43-A12-1041', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO CONTRA FRAUDES DIGITALES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G07-43-A12-528', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO COLECTIVO DE PERTENENCIAS PERSONALES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-43-A14-613', 'Generales', 'Otros daños a los bienes', 'Robo', 'ROBO EN RESIDENCIAS, COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-43-A14-614', 'Generales', 'Otros daños a los bienes', 'Robo', 'ROBO EN LOCALES COMERCIALES E INDUSTRIALES, COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-43-A14-810', 'Generales', 'Otros daños a los bienes', 'Robo', 'SEGURO COLECTIVO PROTECCIÓN A CUENTAS DE TARJETAS DE CRÉDITO Y DÉBITO "PLUSCARD"', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-45-A01-051', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE TODO RIESGO DE MONTAJE', 'Individual', 'CRC,USD', 'Por duración', false, false, 'SUGESE', true, 'TRM', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-052', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE TODO RIESGO DE MONTAJE DÓLARES', 'Individual', 'USD', 'Anual, Por duración', true, false, 'SUGESE', true, 'TRM', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-067', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE CALDERAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'CAL', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'G07-45-A01-086', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO ELECTRÓNICO', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'EQE', 21.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-101', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE RIESGO NOMBRADO COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RGN', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-102', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE RIESGO NOMBRADO DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RGN', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-107', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE ROTURA DE MAQUINARIA COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RTM', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-108', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE ROTURA DE MAQUINARIA', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RTM', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-45-A01-1114', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO PARA BICIS', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-45-A01-117', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO EQUIPO DE CONTRATISTAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'EQC|EQG', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A03', 'G07-45-A03-317', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO RIESGO NOMBRADO MAPFRE EQUIPO ELECTRONICO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 16.0, 16.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A03', 'G07-45-A03-328', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO TODO RIESGO MAPFRE EQUIPO ELECTRÓNICO MULTIMONEDA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G07-45-A03-364', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO MAQUINARIA Y EQUIPO CONTRATISTA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 16.0, 16.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A03', 'G07-45-A03-400', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO ROTURA DE MAQUINARIA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 16.0, 16.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G07-45-A05-169', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO PESADO (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre casi exacto; base individual)', null),
  ('A05', 'G07-45-A05-170', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO PESADO (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre casi exacto; base individual)', null),
  ('A05', 'G07-45-A05-175', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE ROTURA DE MAQUINARIA COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G07-45-A05-176', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE ROTURA DE MAQUINARIA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G07-45-A05-180', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO ELECTRÓNICO COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G07-45-A05-181', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO ELECTRÓNICO DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A07', 'G07-45-A07-786', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO ELECTRÓNICO RIESGO NOMBRADO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-45-A07-832', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE MAQUINARIA CONTRATISTA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-45-A07-834', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE ROTURA DE MAQUINARIA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-45-A13-470', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO DE CONTRATISTAS COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G07-45-A13-471', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE EQUIPO DE CONTRATISTAS DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G07-45-A13-474', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE TODO RIESGO PARA ROTURA DE MAQUINARIA COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G07-45-A13-475', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO DE TODO RIESGO PARA ROTURA DE MAQUINARIA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G07-45-A13-516', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO TODO RIESGO PARA EQUIPO ELECTRÓNICO COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G07-45-A13-517', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO TODO RIESGO PARA EQUIPO ELECTRÓNICO DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A14', 'G07-45-A14-1059', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'SEGURO AUTOEXPEDIBLE DE GARANTÍA EXTENDIDA ELECTRODOMESTICOS', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-553', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'EQUIPO ELECTRÓNICO RIESGOS NOMBRADOS DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-564', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'EQUIPO DE CONTRATISTA (DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-582', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'EQUIPO ELECTRÓNICO TODO RIESGO DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-586', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'CALDERAS COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-587', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'CALDERAS DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-602', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'ROTURA DE MAQUINARIA DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-612', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'EQUIPO ELECTRÓNICO TODO RIESGO COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-619', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'EQUIPO DE CONTRATISTA (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-620', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'EQUIPO ELECTRÓNICO RIESGOS NOMBRADOS (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-45-A14-636', 'Generales', 'Otros daños a los bienes', 'Maquinaria o equipo', 'ROTURA DE MAQUINARIA COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-46-A01-109', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA SEGURA CRÉDITO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, 'TRS', 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A01', 'G07-46-A01-119', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA SEGURA DÉBITO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, 'TRS', 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A01', 'G07-46-A01-121', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO TARJETA SEGURA CRÉDITO VIP COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-46-A01-889', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA SEGURA DÉBITO AUTOEXPEDIBLE COLONES', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-46-A01-891', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA SEGURA CRÉDITO AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-46-A01-895', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO AUTOEXPEDIBLE INS TARJETA PROTEGIDA', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G07-46-A03-221', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO PROTECCIÓN DE TARJETA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-1081', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO AUTOEXPEDIBLE COLECTIVO PERDIDA , ROBO Y FRAUDE "SEGURIDAD PLUS"', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-433', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA DE CRÉDITO / DÉBITO PROTECCIÓN COMPRAS Y EFECTIVO (COLONES)', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-434', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA DE CRÉDITO / DÉBITO PROTECCIÓN COMPRAS Y EFECTIVO (DÓLARES)', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-625', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA DE CREDITO-FRAUDE Y MEJOR PRECIO', 'Colectivo contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-663', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE CANASTA PROTEGIDA – MODALIDAD COLECTIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-664', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE CANASTA PROTEGIDA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-724', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO TARJETA PROTEGIDA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-741', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO TARJETA DE DEBITO-FRAUDE Y MEJOR PRECIO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-772', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA DE CRÉDITO / DÉBITO', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-840', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA CRÉDITO / DÉBITO – CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-881', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA CRÉDITO / DÉBITO BÁSICO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-885', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO DE TARJETA CRÉDITO / DÉBITO UNIFICADO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-46-A05-952', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO AUTOEXPEDIBLE COMPRA PLENA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-1043', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO DE FRAUDE, ROBO E IDENTIDAD PROTEGIDA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-1046', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO DE FRAUDE Y ROBO "PROTECCIÓN TOTAL PLUS"', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-1060', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO CONTRA FRAUDE PROTECCIÓN FINANCIERA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-1078', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO DE FRAUDE Y ROBO “PROTECCIÓN BLINDADA”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-1133', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO RESPALDO 360', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-1168', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO AUTOEXPEDIBLE IDENTIDAD PROTEGIDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-46-A07-839', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO DE FRAUDE, ROBO Y EXTRAVÍO PARA TARJETAS Y DOCUMENTOS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G07-46-A08-723', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO COLECTIVO DE PROTECCIÓN POR ROBO Y FRAUDE DE TARJETAS (COLONES - DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G07-46-A12-1132', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'PROTECCIÓN AL TARJETAHABIENTE AUTOEXPEDIBLE', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G07-46-A12-458', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'PROTECCIÓN AL TARJETAHABIENTE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-46-A13-1107', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO PROTECCIÓN TARJETA MODALIDAD COLECTIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-46-A13-1126', 'Generales', 'Otros daños a los bienes', 'Tarjetas', 'SEGURO TARJETA SEGURA 360', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-49-A01-1115', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO CYBER PRO COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-49-A01-1116', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO CYBER PRO', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G07-49-A01-115', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE OBRAS DE ARTE COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G07-49-A01-116', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE OBRAS DE ARTE DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A05', 'G07-49-A05-1104', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO COLECTIVO PROTECCIÓN ELECTRÓNICA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-1108', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN INTEGRAL DE DOCUMENTOS Y VIAJES', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-1163', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO COLECTIVO AUTOEXPEDIBLE PROTECCIÓN ELECTRÓNICA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-1164', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO AUTOEXPEDIBLE DE DISPOSITIVOS ELECTRÓNICOS', 'Individual', 'CRC,USD', 'Mayor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-1167', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN ELECTRÓNICA', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-156', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE RIESGOS DIVERSOS (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G07-49-A05-157', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE RIESGOS DIVERSOS (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G07-49-A05-171', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE FIDELIDAD COMPRESIVA 3D COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', 'TIPO DE SEGURO CREADO PARA CLIENTES DE ASSA YA EXISTENTES, SE CONTRATAN CON VISTO BUENO DE LA ASEGURADORA'),
  ('A05', 'G07-49-A05-172', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE FIDELIDAD COMPRESIVA 3D DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', 'TIPO DE SEGURO CREADO PARA CLIENTES DE ASSA YA EXISTENTES, SE CONTRATAN CON VISTO BUENO DE LA ASEGURADORA'),
  ('A05', 'G07-49-A05-173', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE FIDELIDAD COMPRESIVA COMERCIAL COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-174', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE FIDELIDAD COMPRESIVA COMERCIAL DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-253', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE FIDELIDAD BANCARIA COLONES', 'Individual', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-254', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE FIDELIDAD BANCARIA DÓLARES', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G07-49-A05-975', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO AUTOEXPEDIBLE MIS GADGETS SEGUROS', 'Individual', 'CRC,USD', 'Anual, Mayor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-49-A07-1095', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO BANCA EN LINEA EMPRESARIAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-49-A07-824', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO BANCA EN LÍNEA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G07-49-A07-880', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO DE TODO RIESGO DE MONTAJE (CONTRATO TIPO)', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-49-A13-1127', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO INTEGRAL BANCARIO Y RIESGO CIBERNÉTICO', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-49-A13-1128', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO CYBER PROTECCIÓN EMPRESARIAL', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-49-A13-990', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO CYBER PROTECCIÓN (COLECTIVO)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G07-49-A13-999', 'Generales', 'Otros daños a los bienes', 'Diversos', 'SEGURO CYBER PROTECCIÓN', 'Individual', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G07-49-A14-551', 'Generales', 'Otros daños a los bienes', 'Diversos', 'TODO RIESGO DE MONTAJE COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A14', 'G07-49-A14-552', 'Generales', 'Otros daños a los bienes', 'Diversos', 'TODO RIESGO DE MONTAJE DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A14', 'G07-49-A14-780', 'Generales', 'Otros daños a los bienes', 'Diversos', 'DISTURBIOS CIVILES, TERRORISMO Y GUERRA', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-06-A05-778', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO PROTECCIÓN DE DATOS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-06-A05-914', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'ASSA CYBER CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-06-A05-916', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE PROTECCIÓN DE DATOS Y SEGURIDAD INFORMÁTICA', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G08-06-A07-822', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL GENERAL – CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G08-06-A07-830', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL LEGAL DE INCENDIO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G08-06-A07-861', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL DE DIRECTORES, ADMINISTRADORES Y DE LA ENTIDAD-CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G08-06-A07-867', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL PROFESIONAL-CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G08-06-A12-628', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G08-06-A12-966', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO PARA NOTARIOS', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-06-A13-659', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO RESPONSABILIDAD CIVIL MÉDICA', 'Individual', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-06-A13-706', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL AMBIENTAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-06-A13-763', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL DE MARINAS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-06-A13-773', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL DE DIRECTORES Y OFICIALES', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-06-A13-784', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL PROFESIONAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-06-A13-785', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD CIVIL PROFESIONAL (COLECTIVO)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-06-A14-668', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'RESPONSABILIDAD CIVIL EXTRACONTRACTUAL UMBRELLA DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-06-A14-855', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RIESGO CIBÉRNETICO', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-06-A14-878', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'RESPONSABILIDAD CIVIL EXTRACONTRACTUAL MULTIMONEDA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-06-A14-938', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil general', 'SEGURO DE RESPONSABILIDAD DE DIRECTORES Y OFICIALES (D Y O)', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-07-A01-013', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO RESPONSABILIDAD CIVIL VIGILANCIA', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RCG', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G08-07-A01-105', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL PROFESIONAL', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RCG', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G08-07-A01-111', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL INVESTIGACIÓN BIOMÉDICA', 'Individual', 'CRC,USD', 'Por duración', false, false, 'SUGESE', true, 'RCG', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-07-A01-133', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL', 'Individual', 'CRC,USD', 'Anual, Mayor a un año, Menor a un año, Por duración', true, false, 'SUGESE', true, 'RCG', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G08-07-A01-135', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL VIGILANCIA DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, 'RCG', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G08-07-A01-160', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL DIRECTORES Y OFICIALES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RCD', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-07-A01-161', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL UMBRELLA', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'RCU', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'El porcentaje de comisión a reconocer podrá ser negociado por la Dirección de Suscripción con el intermediario de seguros. Ese porcentaje se aplicará a la prima total del negocio (incluyendo tanto la parte automática como la porción facultativa).'),
  ('A01', 'G08-07-A01-514', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL COLONES -CONTRATO TIPO', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, 'RCG', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-07-A01-515', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL DÓLARES-CONTRATO TIPO', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, 'RCG', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-07-A01-910', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO AUTOEXPEDIBLE RESPONSABILIDAD CIVIL EXTRACONTRACTUAL POR DAÑOS A LA PROPIEDAD DE TERCEROS', 'Individual', 'CRC', 'Anual, Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-07-A01-978', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO PERMISO DE LICENCIA INS AUTOEXPEDIBLE', 'Individual', 'CRC', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G08-07-A03-419', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL GENERAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 18.0, 18.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A03', 'G08-07-A03-655', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE AVIACIÓN', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-177', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G08-07-A05-178', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 21.0, 21.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'G08-07-A05-217', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD  DE DIRECTORES, ADMINISTRADORES Y DE LA COMPAÑÍA  (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-218', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD  DE DIRECTORES, ADMINISTRADORES Y DE LA COMPAÑÍA  (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-384', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL UMBRELLA COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-385', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL UMBRELLA DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-386', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL UMBRELLA -  CONTRATO TIPO (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-387', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL UMBRELLA -  CONTRATO TIPO(DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-397', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL PROFESIONAL CONTRATO TIPO COLONES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-398', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL PROFESIONAL CONTRATO TIPO DÓLARES', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-404', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL PROFESIONAL (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-405', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL PROFESIONAL (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-413', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL ERRORES Y OMISIONES CONTRATO TIPO (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-414', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL ERRORES Y OMISIONES CONTRATO TIPO (DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-415', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL ERRORES Y OMISIONES (COLONES)', 'Individual', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-07-A05-416', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL ERRORES Y OMISIONES (DÓLARES)', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G08-07-A07-819', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL PREDIOS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-07-A13-464', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL GENERAL COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-07-A13-465', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL GENERAL DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-07-A13-533', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL UMBRELLA, COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G08-07-A13-534', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO DE RESPONSABILIDAD CIVIL UMBRELLA, DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base individual)', 'LOS SEGUROS CON REASEGURO POSEEN UN PORCENTAJE DE COMISION DE ACUERDO AL MONTO DE REASEGURO'),
  ('A13', 'G08-07-A13-882', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO PROTECCIÓN LICENCIAS - MODALIDAD COLECTIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-07-A13-883', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO PROTECCIÓN LICENCIAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-07-A13-925', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'AUTOEXPEDIBLE MANEJO SEGURO', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-07-A13-932', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'AUTOEXPEDIBLE PROTECCIÓN LICENCIAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-07-A14-599', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL EXTRACONTRACTUAL DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-07-A14-617', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL EXTRACONTRACTUAL COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-07-A14-632', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'RESPONSABILIDAD CIVIL EXTRACONTRACTUAL UMBRELLA (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G08-07-A14-767', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil (transportista y otros)', 'SEGURO COLECTIVO DE RESPONSABILIDAD CIVIL PERMISO TEMPORAL DE CONDUCCIÓN', 'Colectivo contributivo', 'CRC,USD', 'Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G08-80-A01-1123', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'SEGURO CYBER CORPORATIVO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G08-80-A05-1076', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'SEGURO DE PROTECCIÓN DE REDES Y DATOS', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G08-80-A07-1141', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'SEGURO DE RIESGOS CIBERNÉTICOS Y PROTECCIÓN DE DATOS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G08-80-A12-1042', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'RESPONSABILIDAD CIVIL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-80-A13-1077', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'SEGURO DE RESPONSABILIDAD CIVIL NOTARIOS (COLECTIVO)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-80-A13-1080', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'SEGURO DE RESPONSABILIDAD CIVIL NOTARIOS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-80-A13-1148', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'AUTOEXPEDIBLE COLISIONES SIMPLES (COLECTIVO)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-80-A13-1149', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'AUTOEXPEDIBLE COLISIONES SIMPLES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-80-A13-1150', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'TRANSPORTE PÚBLICO SEGURO COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G08-80-A13-1151', 'Generales', 'Responsabilidad civil', 'Responsabilidad civil', 'TRANSPORTE PÚBLICO SEGURO', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G09-08-A03-728', 'Generales', 'Crédito', 'Insolvencia general', 'SEGURO DE CREDITO COMERCIAL INTERNO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G09-08-A13-980', 'Generales', 'Crédito', 'Insolvencia general', 'SEGURO DE INSOLVENCIA Y PÉRDIDAS PECUNIARIAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G09-09-A03-719', 'Generales', 'Crédito', 'Crédito a la exportación', 'SEGURO DE CRÉDITO A LA EXPORTACIÓN', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G09-09-A13-714', 'Generales', 'Crédito', 'Crédito a la exportación', 'SEGURO CREDITO EXPORTACION', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G09-11-A05-274', 'Generales', 'Crédito', 'Crédito hipotecario', 'SEGURO DE CRÉDITO HIPOTECARIO (COLONES)', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G09-11-A05-275', 'Generales', 'Crédito', 'Crédito hipotecario', 'SEGURO DE CRÉDITO HIPOTECARIO (DÓLARES)', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G10-13-A01-010', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE FIDELIDAD', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'FID', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G10-13-A01-038', 'Generales', 'Caución', 'Caución directa', 'FIDELIDAD DE POSICIONES COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'FID', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G10-13-A01-039', 'Generales', 'Caución', 'Caución directa', 'FIDELIDAD DE POSICIONES EN DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'FID', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G10-13-A01-099', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE FIDELIDAD COMPRENSIVA EN COLONES', 'Individual', 'CRC', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'FCP', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G10-13-A01-100', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE FIDELIDAD COMPRENSIVA EN DÓLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, 'FCP', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G10-13-A01-147', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN', 'Individual', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, 'CAU', 5.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A03', 'G10-13-A03-358', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN MAPFRE', 'Individual', 'CRC,USD', 'Anual, Mayor a un año, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G10-13-A05-583', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN ASSA (VE)', 'Individual', 'CRC,USD', 'Anual, Mayor a un año, Menor a un año, Multianual, Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G10-13-A05-584', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN ASSA (VP)', 'Individual', 'CRC,USD', 'Anual, Mayor a un año, Menor a un año, Multianual, Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G10-13-A07-811', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCION', 'Individual', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G10-13-A07-842', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CRIMEN Y FIDELIDAD', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G10-13-A13-468', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN COLONES', 'Individual', 'CRC', 'Por duración', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G10-13-A13-469', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN DÓLARES', 'Individual', 'USD', 'Por duración', true, false, 'SUGESE', true, null, 22.0, 22.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A13', 'G10-13-A13-642', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN EUROS', 'Individual', null, 'Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-580', 'Generales', 'Caución', 'Caución directa', 'SEGURO BANCARIO - COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-581', 'Generales', 'Caución', 'Caución directa', 'SEGURO BANCARIO - DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-596', 'Generales', 'Caución', 'Caución directa', 'FIDELIDAD INDIVIDUAL COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-597', 'Generales', 'Caución', 'Caución directa', 'FIDELIDAD INDIVIDUAL DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-618', 'Generales', 'Caución', 'Caución directa', 'FIDELIDAD DE POSICIONES COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-633', 'Generales', 'Caución', 'Caución directa', 'FIDELIDAD DE POSICIONES DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G10-13-A14-779', 'Generales', 'Caución', 'Caución directa', 'SEGURO DE CAUCIÓN', 'Individual', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G11-15-A01-1146', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO RESPALDO POR DESEMPLEO INS AUTOEXPEDIBLE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G11-15-A01-123', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO DE PROTECCIÓN CREDITICIA POR DESEMPLEO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, 'PCR', 20.0, 13.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A03', 'G11-15-A03-268', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE DESEMPLEO COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G11-15-A03-269', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE DESEMPLEO DÓLARES', 'Individual, Colectivo contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G11-15-A03-769', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO PROTECCIÓN DE SUELDO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G11-15-A05-435', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE DESEMPLEO (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G11-15-A05-436', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE DESEMPLEO (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G11-15-A05-650', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO DE RENTA POR DESEMPLEO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G11-15-A05-691', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO DE DESEMPLEO', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G11-15-A05-943', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO AUTOEXPEDIBLE POR DESEMPLEO "MIS INGRESOS PROTEGIDOS"', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G11-15-A08-570', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE PROTECCIÓN CREDITICIA PARA TRABAJADORES DEPENDIENTES Y PARA TRABAJADORES INDEPENDIENTES', 'Colectivo contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G11-15-A08-571', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE PROTECCIÓN CREDITICIA PARA TRABAJADORES DEPENDIENTES Y PARA TRABAJADORES INDEPENDIENTES (DÓLARES)', 'Colectivo contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-15-A12-1071', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO INGRESOS PROTEGIDOS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-15-A12-1098', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO INCLUSIVO INGRESOS PROTEGIDOS', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-15-A12-1139', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'CONVIVE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-15-A12-497', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO PROTECCIÓN CONTRA DESEMPLEO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-15-A12-594', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SEGURO COLECTIVO DE DESEMPLEO - GASTOS FIJOS COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-15-A12-956', 'Generales', 'Pérdidas pecuniarias', 'Riesgos de pérdida de empleo', 'SALUD Y DESEMPLEO', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G11-22-A01-1031', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO DEDUCIBLE DE AUTOMÓVILES INS AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, 'AUE', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G11-22-A01-141', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO DE FIDELIDAD BANCARIA DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, 'FID', 21.0, 15.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'G11-22-A01-997', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO COLECTIVO DE DEDUCIBLES DE AUTOMÓVILES INS AUTOEXPEDIBLES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, 'AUE', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'G11-22-A05-967', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO AUTOEXPEDIBLE PROTECCION DE BOLETOS', 'Individual', 'CRC,USD', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G11-22-A07-859', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO DE FIDELIDAD BANCARIA CONTRATO TIPO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'G11-22-A08-672', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO COLECTIVO DE PROTECCION POR ROBO Y FRAUDE DE TARJETAS DE CREDITO  (DOLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G11-22-A12-590', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO DE FIDELIDAD BANCARIA DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'G11-22-A14-1155', 'Generales', 'Pérdidas pecuniarias', 'Otras pérdidas pecuniarias', 'SEGURO DE PROTECCIÓN PARA RIESGOS CIBERNETICOS PERSONALES MULTIMONEDA INDIVIDUAL AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G12-39-A01-004', 'Generales', 'Agrícolas y pecuarios', 'Cosechas', 'SEGURO AGRÍCOLA', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Por duración', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'G12-39-A01-1035', 'Generales', 'Agrícolas y pecuarios', 'Cosechas', 'SEGURO PARAMÉTRICO DE CAFÉ', 'Individual', 'CRC,USD', 'Por duración', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'G21-65-A03-431', 'Generales', 'Seguros de asistencias de ramos generales', 'Asistencias - Generales', 'SEGURO ASISTENCIA | MAPFRE', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'G21-65-A07-1118', 'Generales', 'Seguros de asistencias de ramos generales', 'Asistencias - Generales', 'SEGURO AUTOEXPEDIBLE FLEXI ASISTENCIAS', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'G21-65-A12-1102', 'Generales', 'Seguros de asistencias de ramos generales', 'Asistencias - Generales', 'MASCOTA PROTEGIDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G21-65-A13-1122', 'Generales', 'Seguros de asistencias de ramos generales', 'Asistencias - Generales', 'SEGURO AUTOEXPEDIBLE VIAJERO PROTEGIDO', 'Individual', 'CRC,USD', 'Menor a un año, Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A13', 'G21-65-A13-969', 'Generales', 'Seguros de asistencias de ramos generales', 'Asistencias - Generales', 'AUTOEXPEDIBLE MASCOTAS SEGURAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-23-A02-152', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO ESTUDIO SEGURO', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-23-A02-648', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO SM-INTEGRAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-23-A02-758', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO SM - SALUD Y VIDA', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-23-A05-264', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO DE VIDA  “SEGURO BIENESTAR ASSA”', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-23-A05-360', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO DE VIDA  "SEGURO BIENESTAR SALUD"', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-23-A05-760', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO DE VIDA CON ASISTENCIAS', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-23-A07-298', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO  VIDA PLATINUM COLONES', 'Individual', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-23-A08-630', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO DE VIDA INDIVIDUAL "DAVIDA INTEGRAL"', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-23-A08-755', 'Personales', 'Vida', 'Vida autoexpedible', 'SEGURO DE VIDA INDIVIDUAL “MOMENTOS DE VIDA” (COLONES -DÓLARES)', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-24-A02-018', 'Personales', 'Vida', 'Vida entera', 'SEGURO DE PROTECCIÓN FAMILIAR', 'Individual', 'CRC', 'Vitalicio', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-24-A02-090', 'Personales', 'Vida', 'Vida entera', 'SEGURO ADULTO MAYOR', 'Individual', 'CRC', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-24-A02-151', 'Personales', 'Vida', 'Vida entera', 'SEGURO DE PROTECCIÓN FAMILIAR PLUS', 'Individual', 'CRC', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-24-A05-1023', 'Personales', 'Vida', 'Vida entera', 'SEGURO DE VIDA ORDINARIO EMISION GARANTIZADA EN COLONES', 'Individual', 'CRC', 'Vitalicio', false, false, 'SUGESE', true, null, 70.0, 10.0, '10% AÑO 2 AL AÑO 10 / 7% DEL AÑO 11 EN ADELANTE', 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A05', 'P14-24-A05-1030', 'Personales', 'Vida', 'Vida entera', 'SEGURO DE VIDA ORDINARIO EMISION GARANTIZADA EN DOLARES', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 70.0, 10.0, '10% AÑO 2 AL AÑO 10 / 7% DEL AÑO 11 EN ADELANTE', 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A10', 'P14-24-A10-373', 'Personales', 'Vida', 'Vida entera', 'UNITERM II', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-24-A10-403', 'Personales', 'Vida', 'Vida entera', 'NOVA II', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P14-25-A01-103', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA TEMPORAL PLUS', 'Individual', 'CRC,USD', 'Mayor a un año', false, false, 'SUGESE', true, 'VT|TC|TD', 35.0, 18.0, '2do año: 18% 3er Año: 10%', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P14-25-A01-104', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA TEMPORAL PLUS DÓLARES', 'Individual', 'USD', 'Mayor a un año', true, false, 'SUGESE', true, 'VT|TC|TD', 35.0, 18.0, '2do año: 18% 3er Año: 10%', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P14-25-A01-128', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA GLOBAL', 'Individual', 'CRC,USD', 'Mayor a un año', false, false, 'SUGESE', true, 'GD|VD|VG|UC|UD', 50.0, 20.0, '2do y 3er año: 20% 4to a 7mo Año: 15%', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P14-25-A01-129', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA GLOBAL DÓLARES', 'Individual', 'USD', 'Mayor a un año', false, false, 'SUGESE', true, 'GD|VD|VG|UC|UD', 50.0, 20.0, '2do y 3er año: 20% 4to a 7mo Año: 15%', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P14-25-A01-231', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA UNIVERSAL PLUS EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, 'GD|VU|UC|UD', 70.0, 5.0, '2do a 10mo año: 5% 11vo año en adelante: 2%', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P14-25-A01-232', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA UNIVERSAL PLUS EN DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, 'GD|VU|UC|UD', 70.0, 5.0, '2do a 10mo año: 5% 11vo año en adelante: 2%', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'P14-25-A05-1011', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA TEMPORAL NIVELADO EN DOLARES', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 70.0, 7.0, '7% AÑO 2 AL AÑO 10 2% DEL AÑO 11 EN ADELANTE', 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A05', 'P14-25-A05-1052', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO DE VIDA ASSA TERM', 'Individual', 'USD', 'Mayor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-25-A05-1086', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'SEGURO COLECTIVO DE VIDA AHORRO PLUS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-25-A10-1170', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'VIDA ON', 'Individual', 'USD', 'Mayor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-25-A10-432', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'TERMPLUS 100', 'Individual', 'USD', 'Mayor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'P14-25-A14-1117', 'Personales', 'Vida', 'Vida temporal mayor a 1 año', 'VIDA SEGURA GOLD', 'Individual', 'CRC,USD', 'Mayor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P14-26-A01-837', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE PROTECCIÓN CREDITICIA CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P14-26-A01-843', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA UNIVERSAL PLUS CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P14-26-A01-884', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA COLECTIVA CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, 'VTC', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P14-26-A01-893', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO VIDA PLUS AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 37.0, 37.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P14-26-A01-909', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO VIDA PROTEGIDA AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, 'ARA', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-26-A02-006', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO VIDA GRUPOS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-26-A02-017', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO PARA DEUDAS - MONTO ORIGINAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-26-A02-1091', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE VIDA COMPLEMENTARIA', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-26-A02-936', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE ESTUDIO SEGURO', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-26-A02-937', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SM-SALUD Y VIDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-26-A02-942', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SM-INTEGRAL', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P14-26-A03-1136', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE FUNERARIO', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P14-26-A03-310', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO VIDA MAPFRE COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P14-26-A03-429', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO VIDA PREMIUM COLONES', 'Colectivo contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P14-26-A03-430', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO VIDA PREMIUM DÓLARES', 'Colectivo contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P14-26-A03-710', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO VIDA ORO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-1014', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA FLEXIBLE ANUAL RENOVABLE EN DOLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-1015', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA FLEXIBLE ANUAL RENOVABLE EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-1032', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA DE TERMINO RENOVABLE ANUALMENTE EN DOLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-1033', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA DE TERMINO RENOVABLE ANUALMENTE EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-1057', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO PREVISIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-200', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A05', 'P14-26-A05-201', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A05', 'P14-26-A05-376', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA - MONTO ORIGINAL (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-377', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA - MONTO ORIGINAL (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-961', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE MÁS VIDA CON ASISTENCIAS', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-987', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA AUTOEXPEDIBLE "SEGURO TU BIENESTAR ASSA"', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-26-A05-993', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA AUTOEXPEDIBLE "SEGURO BIENESTAR TU SALUD"', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-26-A06-1120', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'PAN AMERICAN GROUP LIFE PLAN', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-26-A06-1130', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO AUTOEXPEDIBLE RESPALDO AL VIAJERO', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año, Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-26-A06-155', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-26-A06-215', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'PÓLIZA COLECTIVA DE VIDA - COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-26-A06-216', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'PÓLIZA COLECTIVA DE VIDA - DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-244', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA PLATINUM EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A07', 'P14-26-A07-245', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA PLATINUM EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A07', 'P14-26-A07-255', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA DEUDORES PARA MONTO ORIGINAL COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-256', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA DEUDORES PARA MONTO ORIGINAL DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-392', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA PLATINUM CON PARTICIPACIÓN DE UTILIDADES EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-393', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA PLATINUM CON PARTICIPACIÓN DE UTILIDADES EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-647', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA PROTEGIDA EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-654', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA PROTEGIDA EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-669', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO  DE VIDA PROTEGIDA EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-756', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA MUJER PREVISIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-875', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA “ESTAR BIEN”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-974', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SEGURO DE VIDA “EMERALD”', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-26-A07-998', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE PROTEGE TU VIDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-26-A08-246', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA COLECTIVO “PROTECCIÓN FAMILIA”', 'Colectivo contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-26-A08-249', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA “PROTECCIÓN VIDA”', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-26-A08-447', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'PROTECCIÓN FAMILIA PLUS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-26-A08-721', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA "MOMENTOS DE VIDA"', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-26-A08-970', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA AUTOEXPEDIBLE “MOMENTOS DE VIDA” (COLONES -DÓLARES)', 'Colectivo contributivo', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-26-A08-971', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA AUTOEXPEDIBLE “DAVIDA INTEGRAL” (COLONES -DÓLARES)', 'Colectivo contributivo', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-26-A10-500', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA COLECTIVO EN DÓLARES - CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-26-A10-585', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO DE VIDA COLECTIVO EN COLONES - CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-26-A10-734', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'PROTECCIÓN TARJETA DE DÉBITO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-26-A10-929', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'PÓLIZA DE SEGURO COLECTIVO DE BECA ESTUDIANTIL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-1140', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'FUTURUM', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-441', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A12', 'P14-26-A12-525', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO STUDENT-LIFE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A12', 'P14-26-A12-671', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', '+ SALUD', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-777', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO PROTECCIÓN FINANCIERA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-787', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'KINERGY', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-820', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO TIEMPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-955', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'VIDA AHORRO', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-958', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'VIDA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-977', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'MORADO POR SIEMPRE', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-26-A12-982', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'TIEMPO', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'P14-26-A14-1047', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO COLECTIVO DE VIDA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'P14-26-A14-1049', 'Personales', 'Vida', 'Vida temporal menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE DE VIDA Y GASTOS FUNERARIOS', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-40-A02-005', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO SALDO DEUDOR', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P14-40-A02-1067', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO SM RESPALDO CREDITICIO', 'Individual', 'CRC,USD', 'Mayor a un año, Por duración', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P14-40-A03-711', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO FINANCIERO VIDA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-40-A05-198', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA - SALDO DEUDOR (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A05', 'P14-40-A05-199', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA - SALDO DEUDOR (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A05', 'P14-40-A05-657', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE DEUDORES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-40-A05-658', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE SALDOS DEUDORES – MONTO FIJO ANUAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-40-A05-708', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE SALDOS DEUDORES – MONTO DECRECIENTE.', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-40-A05-764', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE SALDOS DEUDORES – MONTO DECRECIENTE CREDITICIO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P14-40-A05-765', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE SALDOS DEUDORES PLUS – MONTO DECRECIENTE.', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-40-A06-1142', 'Personales', 'Vida', 'Saldo deudor', 'PAN AMERICAN GROUP CREDIT LIFE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-40-A06-281', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE SALDOS DEUDORES (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-40-A06-282', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE SALDOS DEUDORES (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-1061', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO AUTOEXPEDIBLE COLECTIVO DE PROTECCIÓN DE CRÉDITO (CPI)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-1064', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA  MONTO ORIGINAL MEGA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-1111', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO AUTOEXPEDIBLE “SALDO FÁCIL”', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-257', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A07', 'P14-40-A07-314', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA DEUDORES PARA MONTO ORIGINAL PLUS EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-315', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA DEUDORES PARA MONTO ORIGINAL PLUS EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-334', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR PLUS EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-355', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO  DE SALDO DEUDOR TC PLUS EN COLONES', 'Individual', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-370', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO DE SALDO DEUDOR TC PLUS EN DÓLARES', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-394', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR PLUS EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-543', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR TC PLUS EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-652', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR DE CREDITO POR LIBRANZA EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-653', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR DE CRÉDITO POR LIBRANZA EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-656', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR TC PLUS EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-695', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR MEGA EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-697', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PARA SALDO DEUDOR MEGA EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P14-40-A07-988', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO AUTOEXPEDIBLE SALDO PROTEGIDO', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-40-A08-449', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO DE VIDA COLECTIVO SALDO DEUDORES“TRANQUILIDAD PLENA / VIDA”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-40-A08-450', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO DE VIDA COLECTIVO SALDO DEUDORES EN DOLARES "TRANQUILIDAD PLENA / VIDA EN DÓLARES"', 'Colectivo contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P14-40-A08-747', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA SALDO DEUDOR PARA TARJETAS DE CREDITO (COLONES - DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-40-A10-727', 'Personales', 'Vida', 'Saldo deudor', 'PROTECCIÓN TARJETA DE CRÉDITO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-40-A10-733', 'Personales', 'Vida', 'Saldo deudor', 'PROTECCIÓN SALDO DEUDOR', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P14-40-A12-412', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE PROTECCIÓN CREDITICIA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'P14-40-A14-1044', 'Personales', 'Vida', 'Saldo deudor', 'SEGURO COLECTIVO DE VIDA PROTECCION CREDITICIA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P14-50-A06-440', 'Personales', 'Vida', 'Vida universal', 'PAN-AMERICAN LIFEACCESS SEGURO DE VIDA UNIVERSAL', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 20.0, 4.0, '4% AÑO 2 AL AÑO 10 2% DEL AÑO 11 EN ADELANTE', 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A06', 'P14-50-A06-992', 'Personales', 'Vida', 'Vida universal', 'PAN-AMERICAN LIFEPROTECTOR SEGURO DE VIDA UNIVERSAL', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-50-A10-1085', 'Personales', 'Vida', 'Vida universal', 'SEGURO DE VIDA BMI AHORRO', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P14-50-A10-761', 'Personales', 'Vida', 'Vida universal', 'BEST INDEXED', 'Individual', 'USD', 'Vitalicio', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P16-33-A01-059', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO BÁSICA DE ACCIDENTES', 'Individual', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, 'ACC|ACI', 24.0, 18.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A02', 'P16-33-A02-003', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE ACCIDENTES FAMILIAR', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P16-33-A02-202', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE ACCIDENTE FAMILIAR GRUPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P16-33-A03-326', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO ACCIDENTES PERSONALES  MAPFRE COLECTIVO COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P16-33-A03-327', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO ACCIDENTES PERSONALES  MAPFRE COLECTIVO DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P16-33-A06-219', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES - MODALIDAD COLECTIVA (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P16-33-A06-220', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES - MODALIDAD INDIVIDUAL (COLONES)', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P16-33-A06-293', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES – MODALIDAD COLECTIVA (DÓLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P16-33-A06-294', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES – MODALIDAD INDIVIDUAL (DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P16-33-A07-272', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO  DE RENTA ALIMENTICIA POR MUERTE ACCIDENTAL EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P16-33-A07-283', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', 'MODIFICABLE DE ACUERDO AL VOLUMEN, SE PUEDE LLEGAR A UN 20% EN COMISION DE EMISION Y RENOVACION'),
  ('A07', 'P16-33-A07-284', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', 'MODIFICABLE DE ACUERDO AL VOLUMEN, SE PUEDE LLEGAR A UN 20% EN COMISION DE EMISION Y RENOVACION'),
  ('A07', 'P16-33-A07-296', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO DE AÑOS DORADOS EN COLONES', 'Individual', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P16-33-A07-307', 'Personales', 'Accidentes y salud', 'Muerte por accidente', 'SEGURO  DE RENTA ALIMENTICIA POR MUERTE ACCIDENTAL EN DÓLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P16-35-A01-015', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'SEGURO INS VIAJERO CON ASISTENCIA PARA ESTUDIANTES', 'Individual', 'USD', 'Menor a un año', false, false, 'SUGESE', true, 'VIA|ACI|ACV|ACC', 17.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A01', 'P16-35-A01-113', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'SEGURO INS MEDICAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, 'MED|GFL', 24.0, 16.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A06', 'P16-35-A06-204', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PÓLIZA COLECTIVA DE SALUD (COLONES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Tabla: sin porcentaje fijo (PRIMAS PRIMER AÑO Y RENOVACION: 10% EN SALUD 20% VIDA / MYDA E INCAPAC)', null),
  ('A06', 'P16-35-A06-212', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PÓLIZA COLECTIVA DE SALUD (DOLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Tabla: sin porcentaje fijo (PRIMAS PRIMER AÑO Y RENOVACION: 10% EN SALUD 20% VIDA / MYDA E INCAPAC)', null),
  ('A06', 'P16-35-A06-289', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'SEGURO DE SALUD INDIVIDUAL PANAMEDIC COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 20.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A06', 'P16-35-A06-291', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PAN-AMERICAN ACCESO MUNDIAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P16-35-A06-292', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PAN-AMERICAN ACCESO PREFERENCIAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P16-35-A10-265', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PLAN AZURE DEDUCIBLES ALTOS', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 25.0, 25.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A10', 'P16-35-A10-273', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PLAN AZURE DEDUCIBLES BAJOS', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 25.0, 25.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A10', 'P16-35-A10-290', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'SERIES 3000 DEDUCIBLES ALTOS', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 30.0, 20.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A10', 'P16-35-A10-297', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'SERIES 3000 DEDUCIBLES BAJOS', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 30.0, 20.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A10', 'P16-35-A10-302', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PLAN MERIDIAN II – DEDUCIBLES ALTOS', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 30.0, 25.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A10', 'P16-35-A10-308', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'PLAN MERIDIAN II – DEDUCIBLES BAJOS', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 30.0, 25.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A10', 'P16-35-A10-323', 'Personales', 'Accidentes y salud', 'Gastos médicos', 'FLEXI PLAN III AMÉRICA LATINA', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P16-37-A02-007', 'Personales', 'Accidentes y salud', 'Gastos funerales', 'SEGURO DE ASISTENCIA FUNERARIA', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P16-37-A02-016', 'Personales', 'Accidentes y salud', 'Gastos funerales', 'SEGURO BIENESTAR FAMILIAR', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P16-37-A02-240', 'Personales', 'Accidentes y salud', 'Gastos funerales', 'SEGURO GASTOS FUNERARIOS', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-1082', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE INS RENTAS POR MUERTE ACCIDENTAL', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-520', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Por duración', false, false, 'SUGESE', true, 'ACC', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-689', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO INS VIAJERO CON ASISTENCIA EN DÓLARES COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, 'VIA|ACI|ACV|ACC', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-901', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE INS S.O.S. PYME', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-903', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO ESTUDIANTIL INS AUTOEXPEDIBLE', 'Individual', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-912', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO ESTUDIANTIL COLECTIVO INS AUTOEXPEDIBLE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-913', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COMPRENSIVO DE ACCIDENTES AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 30.0, 30.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P19-57-A01-915', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO SU VIDA AUTOEXPEDIBLE', 'Individual', 'CRC', 'Anual, Menor a un año', false, true, 'SUGESE', true, null, 20.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A01', 'P19-57-A01-919', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO SALUD AHORA FAMILIAR INS AUTOEXPEDIBLE', 'Individual', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-920', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO PROTECCIÓN MÚLTIPLE AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 44.0, 44.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P19-57-A01-922', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO SALUD AHORA INS AUTOEXPEDIBLE', 'Individual', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A01', 'P19-57-A01-924', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO ACCIDENTES DE TRÁNSITO AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 40.0, 40.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A01', 'P19-57-A01-939', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO PARA VIAJEROS AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-951', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO ACCIDENTES FAMILIAR AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-968', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE INS ACCIDENTE PERSONAL Y ASISTENCIAS PARA MASCOTAS', 'Individual', 'CRC,USD', 'Anual, Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-57-A01-972', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO INS VIAJERO CON ASISTENCIA AUTOEXPEDIBLE', 'Individual', 'USD', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P19-57-A03-1066', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE ESTUDIANTIL', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1004', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE VIAJES “TRAVEL ES TU SEGURO”', 'Individual', 'USD', 'Anual, Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1024', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE ACCIDENTES POR MUERTE, DESMEMBRAMIENTO, HOSPITALIZACION Y CONVALENCENCIA EN EL HOGAR EN DOLARES', 'Individual', 'USD', 'Anual, Menor a un año', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1025', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE AMBULATORIO BIENESTAR TOTAL', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1063', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO ACCIDENTES PERSONALES BIENESTAR FUTURO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1072', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO RESPALDO SEGURO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1074', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE VIAJES TRAVEL PLUS LATINOAMERICA Y WORLDWIDE', 'Individual', 'USD', 'Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1075', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE VIAJES CRUISE PROTECTION', 'Individual', 'USD', 'Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1084', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO MUVIT TRAVEL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1088', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO ESTUDIANTIL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1101', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE PYME TRANQUILIDAD TOTAL', 'Individual', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1113', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE TRAVESÍA RESGUARDADA', 'Individual', 'CRC,USD', 'Menor a un año, Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1157', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO ASSA TRAVEL', 'Individual', 'USD', 'Menor a un año, Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-1159', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE "RESPALDO VITAL"', 'Individual', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-643', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES PARA VIAJEROS - MODALIDAD COLECTIVA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Por duración', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-661', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-692', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-707', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE VIAJES "CORPORATE TRAVEL PROTECTION"', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Por duración', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-718', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO VIAJERO AMEX II (MODALIDAD COLECTIVA)', 'Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-729', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE VIAJES TRAVEL ES TU SEGURO', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-730', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE VIAJES " CRUISE PROTECTION"', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-731', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE VIAJES TRAVEL PLUS LATINOAMERICA Y WORLDWIDE', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Menor a un año, Por duración', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-746', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES CON GASTOS FUNERARIOS PARA OCUPANTES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-748', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO ACCIDENTES PERSONALES COLECTIVO “RESPALDA MÁS”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-792', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AP PROTECCIÓN FAMILIAR', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-853', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO TARJETAHABIENTE PROTEGIDO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-897', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “SEGURO EN CARRETERA”.', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-944', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE VIAJERO', 'Individual', 'USD', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-57-A05-960', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE AP PROTECCIÓN FAMILIAR', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P19-57-A06-1105', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO AUTOEXPEDIBLE DE PROTECCIÓN PARA VIAJEROS', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P19-57-A06-1124', 'Personales', 'Accidentes', 'Muerte por accidente', 'PAN AMERICAN GROUP PERSONAL ACCIDENTS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1001', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE GASTOS ODONTOLÓGICOS EN COLONES', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1054', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO “SEGURO PRO SALUD”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1090', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE VIAJES MUVIT', 'Individual', 'CRC,USD', 'Anual, Por duración', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1094', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE RENTAS ALIMENTICIAS “PIENSO EN MI FAMILIA”', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1103', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “MUVIT SEGURO DE VIAJES”', 'Individual', 'CRC,USD', 'Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1135', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN DE INGRESOS', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1152', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE ACCIDENTES PERSONALES “SIEMPRE CONTIGO”', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1154', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE ESTUDIANTIL TIQUITOS', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1158', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “RESPALDA TU SALDO”', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-1169', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “EN MOVIMIENTO SEGURO DEPORTISTA”', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-452', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES VIAJE SEGURO EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-459', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES EN VIAJE EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-480', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES ESTUDIANDO SEGURO EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 17.5, 17.5, null, 'Tabla de comisiones (nombre exacto; base colectivo)', 'MODIFICABLE DE ACUERDO AL VOLUMEN, SE PUEDE LLEGAR A UN 20% EN COMISION DE EMISION Y RENOVACION'),
  ('A07', 'P19-57-A07-486', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO  DE ACCIDENTES ESTUDIANDO SEGURO EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-624', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE RENTA ALIMENTICIA POR MUERTE ACCIDENTAL EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-629', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE RENTA ALIMENTICIA POR MUERTE ACCIDENTAL  EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-644', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES - UMBRELLA BAJO LA MODALIDAD TIPO EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-646', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES - UMBRELLA BAJO LA MODALIDAD TIPO EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-673', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE RENTA ALIMENTICIA POR MUERTE ACCIDENTAL FLEX EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-736', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES SALDO MULTIPLICADO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-745', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES SIEMPRE ESTUDIANDO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-759', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES - EMPRESARIO CLAVE', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-775', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO  DEPORTE SEGURO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-818', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES EN RENTAS ”TRANQUILIDAD FUTURA”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-827', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES “TRANQUILIDAD FUTURA PLUS”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-876', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO  “TÚ ÁNGEL GUARDIAN”', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-879', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE MUERTE ACCIDENTAL CON ASISTENCIAS', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-931', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DE RENTA ALIMENTICIA POR MUERTE ACCIDENTAL “MI FAMILIA PROTEGIDA”', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-946', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE DEPORTISTA SEGURO', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-947', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE ÁNGEL GUARDIÁN', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-962', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “VIAJERO SEGURO”', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-57-A07-964', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “VIAJANDO SEGURO”', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P19-57-A08-1065', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE “VIAJE TRANQUILO DE DAVIVIENDA SEGUROS”', 'Individual', 'USD', 'Menor a un año', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P19-57-A08-704', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO PROTECCION FAMILIA POR ACCIDENTES (COLONES_DOLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P19-57-A10-1112', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO AUTOEXPEDIBLE BIENESTAR', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P19-57-A10-846', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO INDIVIDUAL DE ACCIDENTES PERSONALES', 'Individual', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P19-57-A10-850', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Menor a un año', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P19-57-A12-600', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO ACCIDENTES PERSONALES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 20.0, 20.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A12', 'P19-57-A12-963', 'Personales', 'Accidentes', 'Muerte por accidente', 'ACCIDENTES PERSONALES Y GASTOS MÉDICOS', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P19-57-A12-976', 'Personales', 'Accidentes', 'Muerte por accidente', 'MUERTE ACCIDENTAL', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'P19-57-A14-1050', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO DE ACCIDENTES PERSONALES FAMILIAR', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A14', 'P19-57-A14-1166', 'Personales', 'Accidentes', 'Muerte por accidente', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES FAMILIAR', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-60-A01-911', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO FUNERARIO PLUS AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 40.0, 40.0, null, 'Tabla de comisiones (nombre exacto; base individual)', null),
  ('A02', 'P19-60-A02-935', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO AUTOEXPEDIBLE DE GASTOS FUNERARIOS', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-60-A05-712', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO COLECTIVO DE GASTOS FUNERARIOS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-60-A05-749', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO COLECTIVO DE GASTOS FUNERARIOS SOLIDARISTA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P19-60-A05-807', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO COLECTIVO DE GASTOS FUNERARIOS- LOCAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-60-A07-567', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO DE GASTOS FUNERARIOS MEMORIES EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-60-A07-640', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO COLECTIVO DE GASTOS FUNERARIOS C-MEMORIES EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-60-A07-757', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO PARA GASTOS FUNERARIOS MEMORIES FAMILIAR', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P19-60-A07-996', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO AUTOEXPEDIBLE PARA GASTOS FUNERARIOS FAMILIAR', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P19-60-A10-829', 'Personales', 'Accidentes', 'Gastos funerales', 'SERVICIOS FUNERARIOS', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P19-60-A10-872', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO DE SERVICIO FUNERARIOS COLECTIVO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P19-60-A12-1119', 'Personales', 'Accidentes', 'Gastos funerales', 'SEGURO FUNERARIO TRASCENDER', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P19-61-A01-896', 'Personales', 'Accidentes', 'Cobertura de ocupantes de vehículos', 'SEGURO MÁS PROTECCIÓN AUTOEXPEDIBLE', 'Individual', 'CRC', 'Anual, Menor a un año', false, true, 'SUGESE', true, null, 20.0, 0.0, null, 'Tabla de comisiones (nombre exacto; base individual); renovación N/A en tabla', null),
  ('A07', 'P19-61-A07-722', 'Personales', 'Accidentes', 'Cobertura de ocupantes de vehículos', 'SEGURO COLECTIVO DE ACCIDENTES PERSONALES TELEPEAJE SEGURO EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-62-A01-918', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO ONCOLÓGICO PLUS AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 30.0, 30.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A01', 'P20-62-A01-923', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO ENFERMEDADES GRAVES PLUS AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 30.0, 30.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A03', 'P20-62-A03-362', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO ENFERMEDADES GRAVES', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P20-62-A03-645', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO DE ENFERMEDADES GRAVES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P20-62-A03-735', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO DE ENFERMEDADES GRAVES PREMIUM', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-1017', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE INDEMNIZACION POR PRIMER DIAGNOSTICO DE CANCER-DOLARES', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 70.0, 20.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A05', 'P20-62-A05-1018', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE INDEMNIZACIÓN POR PRIMER DIAGNOSTICO DE CANCER AUTOEXPEDIBLE EN DOLARES', 'Individual', 'USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-1019', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE INDEMNIZACION POR CANCER Y ENFERMEDADES PERNICIOSAS,BENEFICIOS LIMITADOS, PRORROGA GARANTIZADA-DOLARE', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-1020', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO AUTOEXPEDIBLE DE ENFERMEDADES GRAVES INTEGRAL', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-1022', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE INDEMNIZACION POR CANCER Y ENFERMEDADES PERNICIOSAS BENEFICIOS LIMITADOS- PRORROGA GARANTIZADA - COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-1026', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE INDEMNIZACION POR PRIMER DIAGNOSTICO DE CANCER-COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 70.0, 20.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A05', 'P20-62-A05-1058', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO ONCOLÓGICO PLUS CON ASISTENCIAS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-698', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO ONCOLOGICO', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-701', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE ENFERMEDADES GRAVES', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-766', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO ONCOLÓGICO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-62-A05-984', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO AUTOEXPEDIBLE ONCOLÓGICO INTEGRAL', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P20-62-A06-616', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO ONCOLOGICO (DOLARES)', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-62-A07-390', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE CÁNCER DE MAMA EN COLONES', 'Individual', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-62-A07-391', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO DE CÁNCER DE MAMA EN DÓLARES', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-62-A07-991', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO AUTOEXPEDIBLE DE CÁNCER DE MAMA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P20-62-A08-1005', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO DAVIDA  PROTECCIÓN CANCER', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-62-A12-490', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO DE ENFERMEDADES GRAVES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A12', 'P20-62-A12-535', 'Personales', 'Salud', 'Enfermedades graves', 'SEGURO COLECTIVO CÁNCER DE MAMA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A12', 'P20-62-A12-871', 'Personales', 'Salud', 'Enfermedades graves', 'PROPELA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-62-A12-950', 'Personales', 'Salud', 'Enfermedades graves', 'ENFERMEDADES GRAVES', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-62-A12-985', 'Personales', 'Salud', 'Enfermedades graves', 'CÁNCER DE MAMA Y CARCINOMA', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-64-A01-694', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO MÉDICO COLECTIVO DEL INS - TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, 'INS', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P20-64-A02-395', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO SM-ESTUDIANTIL', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P20-64-A02-406', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO SM-ESTUDIANTIL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P20-64-A02-738', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO SM-EDUCACIÓN TÉCNICA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P20-64-A03-366', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO PARA GASTOS POR SERVICIOS DE ATENCIÓN MÉDICA - HOSPITALARIA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-64-A05-508', 'Personales', 'Salud', 'Gastos médicos', 'ASSA SALUD EMPRESARIAL (COLONES) –ANUAL RENOVABLE-', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-64-A05-509', 'Personales', 'Salud', 'Gastos médicos', 'ASSA SALUD EMPRESARIAL (DÓLARES) –ANUAL RENOVABLE-', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-64-A05-649', 'Personales', 'Salud', 'Gastos médicos', 'ASSA SALUD EMPRESARIAL - SUMA ASEGURADA VITALICIA', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-64-A05-754', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO DE GASTOS ODONTOLOGICOS', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P20-64-A06-627', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO DE SALUD INDIVIDUAL PANAMEDIC (DOLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 20.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; variante de la elegida; base individual)', null),
  ('A06', 'P20-64-A06-796', 'Personales', 'Salud', 'Gastos médicos', 'PAN-AMERICAN HEALTH ACCESS (DÓLARES)', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-64-A07-399', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO PARA GASTOS MÉDICOS EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A07', 'P20-64-A07-439', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO DE GASTOS MÉDICOS EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A07', 'P20-64-A07-487', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO DE GASTOS ODONTOLÓGICOS ACCI-DENTAL EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-64-A07-637', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO DE GASTOS ODONTOLÓGICOS ACCI-DENTAL EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-64-A07-670', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO DE GASTOS ODONTOLOGICOS EMER-DENTAL EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-64-A07-677', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO DE GASTOS ODONTOLÓGICOS EMER-DENTAL EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-64-A07-752', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO PARA GASTOS MEDICOS CON PARTICIPACIÓN DE UTILIDADES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-64-A07-783', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO "LESIÓN EN HUESOS"', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-64-A10-606', 'Personales', 'Salud', 'Gastos médicos', 'PLAN IDEAL - DEDUCIBLES BAJOS', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-64-A10-607', 'Personales', 'Salud', 'Gastos médicos', 'PLAN IDEAL - DEDUCIBLES ALTOS', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-64-A10-660', 'Personales', 'Salud', 'Gastos médicos', 'SEGURO COLECTIVO DE SALUD - CONTRATO TIPO', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-64-A10-716', 'Personales', 'Salud', 'Gastos médicos', 'PLAN VIVE', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-64-A12-592', 'Personales', 'Salud', 'Gastos médicos', 'COLECTIVO DENTAL-VISION', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 10.0, 10.0, null, 'Tabla de comisiones (nombre exacto; base colectivo)', null),
  ('A12', 'P20-64-A12-686', 'Personales', 'Salud', 'Gastos médicos', 'SAGICOR INTERNACIONAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-67-A01-888', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN AL INSTANTE', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-67-A05-631', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO RENTA DIARIA CON HOSPITALIZACION', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-67-A05-791', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO DE RENTA DIARIA POR HOSPITALIZACIÓN PROTECCIÓN PLUS', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-67-A05-847', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO DE RENTA DIARIA POR HOSPITALIZACION + SALUD VITAL', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-67-A05-927', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE DE RENTA DIARIA POR HOSPITALIZACIÓN MI SALUD ES VITAL', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-67-A05-965', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE DE HOSPITALIZACIÓN POR RENTAS DIARIAS', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-1156', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE “HOSPITAL PLUS”', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-1165', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE PROTECCIÓN HOSPITALARIA', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-481', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO DE RENTA DIARIA POR HOSPITALIZACIÓN AE EN COLONES', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-626', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO COLECTIVO DE RENTA DIARIA POR HOSPITALIZACIÓN AE EN DÓLARES', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-635', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO COLECTIVO DE RENTA DIARIA POR HOSPITALIZACION AE EN COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-776', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO COLECTIVO DE RENTA DIARIA POR HOSPITALIZACION "TRANQUILIDAD HOSPITALARIA"', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-794', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO COLECTIVO DE RENTA DIARIA POR HOSPITALIZACIÓN “TRANQUILIDAD HOSPITALARIA MÁS”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-858', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO DE RENTA DIARIA POR HOSPITALIZACIÓN "PREVENCIÓN FAMILIAR"', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-921', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE DE RENTA DIARIA POR HOSPITALIZACIÓN "SU PREVENCIÓN FAMILIAR"', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-933', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO AUTOEXPEDIBLE DE RENTA DIARIA POR HOSPITALIZACIÓN “HOSPITALIZACIÓN TRANQUILA”', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-67-A07-949', 'Personales', 'Salud', 'Renta por hospitalización', 'SEGURO COLECTIVO DE RENTA DIARIA POR HOSPITALIZACIÓN “TRANQUILIDAD HOSPITALARIA PLENA”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-76-A01-1062', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO PLENISALUD AUTOEXPEDIBLE', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, 'AGI', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-76-A01-1097', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO VITAL 360°', 'Individual', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, 'GFL', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-76-A01-900', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE INS TE CUIDA', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', 'P20-76-A01-959', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'PURA VIDA NOMAD INSURANCE', 'Individual', 'USD', 'Por duración', false, true, 'SUGESE', true, 'GMI', 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P20-76-A02-957', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SM ESTUDIANTIL', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A03', 'P20-76-A03-1068', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SEGURVIAJE', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual, Por duración', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1006', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO REGIUS DE GASTOS MÉDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1007', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO NOVUS DE GASTOS MEDICOS', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 15.0, 15.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', null),
  ('A05', 'P20-76-A05-1008', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO DOMINUS DE GASTOS MÉDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1009', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'DOMINUS PLUS GASTOS MEDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 26.0, 20.0, null, 'Tabla de comisiones (confirmado en revisión; base individual)', 'MODIFICABLE DE ACUERDO AL VOLUMEN DE NEGOCIO'),
  ('A05', 'P20-76-A05-1010', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO SANITAS DE GASTOS MÉDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1012', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO COLECTIVO DE GASTOS MEDICOS OPTIMUS', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1013', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO COLECTIVO DE GASTOS MEDICOS OPTIMUS COLONES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1016', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO COLECTIVO DE PROTECCIÓN PARA ESTUDIANTES', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1021', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SALUD BUCAL', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1029', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO DOMINUS BLUE DE GASTOS MEDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1034', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO HUMANUS DE GASTOS MÉDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1036', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE DE PROTECCION PARA ESTUDIANTES', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1037', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO HUMANUS BLUE DE GASTOS MEDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1038', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO REGIUS BLUE DE GASTOS MEDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1039', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO COLECTIVO DE GASTOS MÉDICOS INTERNACIONAL – PLAN GRUPO JOVEN', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1040', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO SANITAS BLUE DE GASTOS MEDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1045', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO NOVUS BLUE DE GASTOS MEDICOS', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-1051', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'DOMINUS BLUE PLUS DE GASTOS MEDICOS INTERNACIONAL', 'Individual', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-866', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO PLENITUD', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P20-76-A05-928', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE “VIVIENDO EN PLENITUD”.', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P20-76-A06-1083', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'PAN AMERICAN EMPLOYEE BENEFITS PLAN', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A06', 'P20-76-A06-1089', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'PAN-AMERICAN SMALL GROUP', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-76-A07-1125', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO COLECTIVO DE GASTOS MÉDICOS  “SALUD YO ELIJO”', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-76-A07-1162', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO AUTOEXPEDIBLE SENIOR', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P20-76-A07-831', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO COLECTIVO DE GASTOS ODONTOLÓGICOS ODON-TOTAL', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A08', 'P20-76-A08-1096', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO DE GASTOS MÉDICOS', 'Individual, Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-76-A10-1069', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'PLAN VIVE II', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-76-A10-806', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'PÓLIZA COLECTIVA DENTAL', 'Colectivo contributivo, Colectivo no contributivo', 'USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A10', 'P20-76-A10-849', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'PLAN ESENCIAL', 'Individual', 'USD', 'Anual', false, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-76-A12-1131', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'MEDITOTAL', 'Individual', 'CRC,USD', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-76-A12-801', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'ACTIVA-T', 'Colectivo contributivo, Colectivo no contributivo', 'CRC,USD', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-76-A12-983', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'INSPIRA', 'Individual', 'USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P20-76-A12-989', 'Personales', 'Salud', 'Gastos médicos menor o igual a 1 año', 'SEGURO VIAJERO', 'Individual', 'USD', 'Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P22-66-A02-979', 'Personales', 'Seguros de asistencias de ramos personales', 'Asistencias - Personales', 'SEGURO AUTOEXPEDIBLE COLECTIVO SM AUXILIO FUNERARIO FAMILIAR', 'Colectivo contributivo, Colectivo no contributivo', 'CRC', 'Anual', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A02', 'P22-66-A02-981', 'Personales', 'Seguros de asistencias de ramos personales', 'Asistencias - Personales', 'SEGURO AUTOEXPEDIBLE SM AUXILIO FUNERARIO FAMILIAR', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P22-66-A05-865', 'Personales', 'Seguros de asistencias de ramos personales', 'Asistencias - Personales', 'SEGURO FUNERARIO ETERNITY', 'Individual', 'CRC', 'Anual', true, false, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A05', 'P22-66-A05-941', 'Personales', 'Seguros de asistencias de ramos personales', 'Asistencias - Personales', 'SEGURO AUTOEXPEDIBLE ETERNITY "AUXILIO FUNERARIO"', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P22-66-A07-1093', 'Personales', 'Seguros de asistencias de ramos personales', 'Asistencias - Personales', 'SEGURO AUTOEXPEDIBLE TE ASISTIMOS', 'Individual', 'CRC,USD', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A07', 'P22-66-A07-1121', 'Personales', 'Seguros de asistencias de ramos personales', 'Asistencias - Personales', 'SEGURO AUTOEXPEDIBLE DENTAL SALUD TOTAL', 'Individual', 'CRC', 'Anual', true, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A12', 'P25-78-A12-986', 'Personales', 'Seguros misceláneos personales', 'Seguros misceláneos personales', 'SEGURO PARA TURISTAS', 'Individual', 'USD', 'Por duración', false, true, 'SUGESE', true, null, 0.0, 0.0, null, 'Sin dato: 0 por defecto', null),
  ('A01', null, 'Riesgos del Trabajo', 'Seguros obligatorios', 'Riesgos del Trabajo', 'Riesgos del Trabajo', null, 'CRC', null, true, null, 'INTERNO', false, 'RT', 5.0, 5.0, null, 'Definido por el usuario (RT 5% en todos los casos)', null),
  ('A13', null, 'Riesgos del Trabajo', 'Seguros obligatorios', 'Riesgos del Trabajo', 'Riesgos del Trabajo', null, 'CRC', null, true, null, 'INTERNO', false, null, 5.0, 5.0, null, 'Definido por el usuario (RT 5% en todos los casos)', null)
) as v(a,codigo,categoria,ramo,linea,nombre,modalidad,monedas,vigencia,renovable,autoexpedible,origen,iva,symb,pe,pr,escala,fuente,nota)
join public.aseguradoras a on a.codigo_sugese = v.a;

-- Solo colones y dólares (no se manejan euros)
alter table public.lineas drop constraint if exists lineas_monedas_chk;
alter table public.lineas add constraint lineas_monedas_chk check (monedas in ('', 'CRC', 'USD', 'CRC,USD'));

-- Un renglón por símbolo (los valores 'AUT|AUC|AUL' se separan)
insert into public.linea_simbolos (linea_id, simbolo)
select l.id, upper(trim(s)) from public.lineas l, unnest(string_to_array(l.symb, '|')) s
 where coalesce(l.symb,'') <> '' and trim(s) <> ''
on conflict do nothing;

-- 5. Re-vinculación de pólizas INS: solo si el símbolo (posiciones 5-7 del número de 16 caracteres) apunta a UN producto
update public.polizas p set linea_id = x.linea_id
  from (select upper(s.simbolo) simbolo, min(s.linea_id::text)::uuid linea_id from public.linea_simbolos s group by upper(s.simbolo) having count(distinct s.linea_id) = 1) x
 where p.linea_id is null and length(p.numero_poliza) = 16 and upper(substr(p.numero_poliza, 5, 3)) = x.simbolo;
update public.polizas p set linea_id = (select l.id from public.lineas l where l.origen = 'INTERNO' and l.aseguradora_id = (select id from public.aseguradoras where codigo_sugese = 'A01'))
 where p.linea_id is null and p.numero_poliza ~ '^[0-9]{7,8}$' and p.aseguradora_id = (select id from public.aseguradoras where codigo_sugese = 'A01');

-- 6. La comisión usa la tarifa de la sociedad; si no existe, la base del catálogo
create or replace function public.fn_calcular_comision_pago()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare
  v_pol record; v_aseg_nombre text; v_linea_iva boolean := true; v_tar_iva boolean;
  v_pct_em numeric(6,2) := 0; v_pct_ren numeric(6,2) := 0; v_pct_com numeric(6,2) := 0;
  v_pct_admin numeric(5,2) := 20.00; v_es_primer_anio boolean := false; v_tar record; v_lin record; v_tope numeric(14,2); v_acum numeric(14,2) := 0; v_bruta numeric(14,2); v_vinculo text := 'CORREDURIA';
begin
  select * into v_pol from public.polizas where id = new.poliza_id;
  if not found then raise exception 'Póliza no encontrada para cálculo de comisión.'; end if;
  select nombre into v_aseg_nombre from public.aseguradoras where id = v_pol.aseguradora_id;
  if v_pol.linea_id is not null then
    select paga_iva, pct_emision_base, pct_renovacion_base, comision_maxima_anual into v_lin from public.lineas where id = v_pol.linea_id;
    v_linea_iva := coalesce(v_lin.paga_iva, true);
    v_pct_em := coalesce(v_lin.pct_emision_base, 0); v_pct_ren := coalesce(v_lin.pct_renovacion_base, 0);
    v_tope := v_lin.comision_maxima_anual;
    select paga_iva, pct_emision, pct_renovacion, comision_maxima_anual into v_tar from public.sociedad_lineas
     where sociedad_id = v_pol.sociedad_id and linea_id = v_pol.linea_id and activa;
    if found then
      v_pct_em := coalesce(v_tar.pct_emision, 0); v_pct_ren := coalesce(v_tar.pct_renovacion, 0);
      if v_tar.paga_iva is not null then v_linea_iva := v_tar.paga_iva; end if;
      if v_tar.comision_maxima_anual is not null then v_tope := v_tar.comision_maxima_anual; end if;
    end if;
  end if;
  if coalesce(v_aseg_nombre, '') ~* 'instituto nacional de seguros|\bins\b' then
    v_es_primer_anio := (coalesce(nullif(v_pol.mod_poliza, ''), '00') = '00');
  elsif v_pol.fecha_emision is not null then
    v_es_primer_anio := new.fecha_pago < (v_pol.fecha_emision + interval '1 year')::date;
  else
    v_es_primer_anio := coalesce(v_pol.tipo_movimiento, '') ~* 'emisi';
  end if;
  v_pct_com := case when v_es_primer_anio then v_pct_em else v_pct_ren end;
  select coalesce(pct_admin_cartera, 20.00), vinculo into v_pct_admin, v_vinculo from public.perfiles where id = v_pol.owner_id;
  if v_vinculo = 'DIRECTO' then v_pct_admin := 0; end if;
  new.sociedad_id := v_pol.sociedad_id; new.owner_id := v_pol.owner_id;
  new.prima_neta := case when v_linea_iva then round(new.monto / 1.13, 2) else round(new.monto, 2) end;
  new.pct_comision := v_pct_com;
  v_bruta := round(new.prima_neta * (v_pct_com / 100.0), 2);
  new.comision_calculada := v_bruta; new.comision_topada := false;
  -- Tope anual por póliza (NULL = no aplica): suma de comisión bruta dentro del año de contrato
  if v_tope is not null then
    select coalesce(sum(comision_bruta), 0) into v_acum from public.pagos
     where poliza_id = v_pol.id and id <> new.id
       and fecha_pago between coalesce(v_pol.vigencia_contrato_desde, v_pol.fecha_emision, new.fecha_pago) and coalesce(v_pol.vigencia_contrato_hasta, new.fecha_pago + 366);
    if v_acum + v_bruta > v_tope then v_bruta := greatest(v_tope - v_acum, 0); new.comision_topada := true; end if;
  end if;
  new.comision_bruta := v_bruta;
  new.pct_admin := v_pct_admin;
  new.comision_suspendida := coalesce(v_pol.en_traspaso, false);
  new.comision_final := case when coalesce(v_pol.en_traspaso, false) then 0.00 else round(new.comision_bruta * (1.0 - (v_pct_admin / 100.0)), 2) end;
  return new;
end; $fn$;

-- 7. fn_proteger_perfil (v3.2) + el vínculo no lo cambia el propio usuario
create or replace function public.fn_proteger_perfil()
returns trigger language plpgsql security definer set search_path = public as $pp$
declare v_rol text; v_ag record;
begin
  if auth.uid() is null then return new; end if;
  select rol::text into v_rol from public.perfiles where id = auth.uid() and activo = true;
  if v_rol = 'SUPERADMIN' then return new; end if;
  if new.id = auth.uid() then
    if new.rol::text is distinct from old.rol::text or new.sociedad_id is distinct from old.sociedad_id
       or new.es_agente is distinct from old.es_agente or new.agente_id is distinct from old.agente_id
       or new.pct_admin_cartera is distinct from old.pct_admin_cartera or new.vinculo is distinct from old.vinculo
       or new.activo is distinct from old.activo or new.licencia_sugese is distinct from old.licencia_sugese
       or new.correo is distinct from old.correo or new.cedula is distinct from old.cedula then
      raise exception 'No puedes modificar tu rol, sociedad, porcentajes, vínculo, intermediario asignado ni datos de licencia. Solicítalo a tu administrador.';
    end if;
  end if;
  if new.agente_id is not null then
    select id, sociedad_id, rol::text as rol, es_agente into v_ag from public.perfiles where id = new.agente_id;
    if not found or v_ag.sociedad_id is distinct from new.sociedad_id or not (v_ag.rol = 'AGENTE' or v_ag.es_agente) then
      raise exception 'El intermediario asignado debe ser un agente de la misma sociedad.';
    end if;
  end if;
  return new;
end; $pp$;

-- 8. Verificaciones: si algo no cuadra, se cancela TODA la migración
do $chk$
declare n_lin int; n_asg int; n_ins int; n_rt int; n_sim int;
begin
  select count(*) into n_lin from public.lineas;
  select count(*) into n_asg from public.aseguradoras where codigo_sugese is not null;
  select count(*) into n_ins from public.aseguradoras where upper(nombre) like 'INSTITUTO NACIONAL DE SEGUROS%';
  select count(*) into n_rt from public.lineas where origen = 'INTERNO' and nombre = 'Riesgos del Trabajo';
  select count(*) into n_sim from public.linea_simbolos;
  if n_lin <> 803 then raise exception 'Verificación: se esperaban 803 líneas y hay %', n_lin; end if;
  if n_asg <> 12 then raise exception 'Verificación: se esperaban 12 aseguradoras con código SUGESE y hay %', n_asg; end if;
  if n_ins <> 1 then raise exception 'Verificación: el INS debe quedar una sola vez y hay %', n_ins; end if;
  if n_rt <> 2 then raise exception 'Verificación: se esperaban 2 líneas de Riesgos del Trabajo y hay %', n_rt; end if;
  raise notice 'OK: % líneas, % símbolos, % aseguradoras con código', n_lin, n_sim, n_asg;
end $chk$;

commit;


-- #####################################################################
-- v3.4 · Verificación de pólizas/clientes y protección de usuarios
-- #####################################################################
-- SmartSeguro CR · migración v3.4 · verificación de pólizas/clientes + protección de usuarios
-- 1) Clientes: dos indicadores (identidad, contacto); `verificado` pasa a ser la combinación de ambos.
alter table public.clientes
  add column if not exists identidad_verificada boolean not null default false,
  add column if not exists contacto_verificado  boolean not null default false;
update public.clientes set identidad_verificada = true, contacto_verificado = true where verificado is true;

create or replace function public.fn_verificacion_cliente() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  -- Compatibilidad: si solo se toca `verificado` (botón antiguo), aplica a ambos indicadores.
  if tg_op = 'INSERT' then
    if new.verificado and not (new.identidad_verificada or new.contacto_verificado) then
      new.identidad_verificada := true; new.contacto_verificado := true;
    end if;
  else
    if new.identidad_verificada is not distinct from old.identidad_verificada
       and new.contacto_verificado is not distinct from old.contacto_verificado
       and new.verificado is distinct from old.verificado then
      new.identidad_verificada := new.verificado; new.contacto_verificado := new.verificado;
    end if;
  end if;
  if new.identidad_verificada and coalesce(btrim(new.cedula),'') = '' then
    raise exception 'No se puede verificar la identidad: el asegurado no tiene número de identificación.';
  end if;
  if new.contacto_verificado and coalesce(btrim(new.telefono),'') = '' and coalesce(btrim(new.correo),'') = '' then
    raise exception 'No se puede verificar el contacto: el asegurado no tiene teléfono ni correo.';
  end if;
  new.verificado := new.identidad_verificada and new.contacto_verificado;
  return new;
end $$;
drop trigger if exists trg_verificacion_cliente on public.clientes;
create trigger trg_verificacion_cliente before insert or update on public.clientes
  for each row execute function public.fn_verificacion_cliente();

-- 2) Pólizas: quién/cuándo verificó; producto protegido; desbloqueo con bitácora.
alter table public.polizas
  add column if not exists verificado_por uuid references public.perfiles(id) on delete set null,
  add column if not exists verificado_en  timestamptz;

create or replace function public._validar_poliza_verificable(p public.polizas) returns void
language plpgsql set search_path to 'public' as $$
declare v_ced text;
begin
  if p.linea_id is null then raise exception 'No se puede verificar: la póliza no tiene producto (línea) asignado.'; end if;
  select cedula into v_ced from public.clientes where id = p.cliente_id;
  if coalesce(btrim(v_ced),'') = '' then raise exception 'No se puede verificar: el cliente no tiene número de identificación.'; end if;
  if coalesce(p.prima_total,0) <= 0 then raise exception 'No se puede verificar: la prima debe ser mayor que cero.'; end if;
end $$;

create or replace function public.fn_verificacion_poliza() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid := auth.uid(); v_rol text; v_soc uuid;
begin
  if tg_op = 'INSERT' then
    if new.verificado then
      perform public._validar_poliza_verificable(new);
      new.linea_provisional := false; new.verificado_por := v_uid; new.verificado_en := now();
    end if;
    return new;
  end if;
  if old.verificado and new.verificado then
    -- Producto protegido: ninguna carga ni edición lo cambia mientras la póliza esté verificada.
    new.linea_id := old.linea_id; new.linea_provisional := old.linea_provisional;
    new.verificado_por := old.verificado_por; new.verificado_en := old.verificado_en;
  elsif old.verificado and not new.verificado then
    if v_uid is not null then
      v_rol := public.get_my_role(); v_soc := public.get_my_sociedad();
      if not (v_rol = 'SUPERADMIN' or (v_rol = 'ADMIN' and v_soc = old.sociedad_id) or (v_rol = 'AGENTE' and old.owner_id = v_uid)) then
        raise exception 'Solo un administrador o el intermediario titular puede desbloquear una póliza verificada.';
      end if;
    end if;
    new.verificado_por := null; new.verificado_en := null;
    insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
    values ('polizas_verificacion', old.id, old.sociedad_id,
            jsonb_build_object('verificado', true, 'linea_id', old.linea_id, 'verificado_por', old.verificado_por, 'verificado_en', old.verificado_en),
            jsonb_build_object('verificado', false, 'desbloqueado_por', v_uid));
  elsif new.verificado and not old.verificado then
    perform public._validar_poliza_verificable(new);
    new.linea_provisional := false; new.verificado_por := v_uid; new.verificado_en := now();
  end if;
  return new;
end $$;
drop trigger if exists trg_verificacion_poliza on public.polizas;
create trigger trg_verificacion_poliza before insert or update on public.polizas
  for each row execute function public.fn_verificacion_poliza();

-- 3) Al cambiar el producto de una póliza, recalcular comisión de pagos aún no conciliados.
create or replace function public.fn_recalcular_pagos_por_linea() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update public.pagos set monto = monto
   where poliza_id = new.id and conciliado_aseguradora is not true;
  return new;
end $$;
drop trigger if exists trg_recalcular_pagos_por_linea on public.polizas;
create trigger trg_recalcular_pagos_por_linea after update of linea_id on public.polizas
  for each row when (old.linea_id is distinct from new.linea_id)
  execute function public.fn_recalcular_pagos_por_linea();

-- 4) Siempre debe quedar al menos un SUPERADMIN activo.
create or replace function public.fn_guardia_superadmin() returns trigger
language plpgsql security definer set search_path to 'public' as $$
declare v_otros int;
begin
  if old.rol::text = 'SUPERADMIN' and old.activo then
    if tg_op = 'DELETE' or new.activo is not true or new.rol::text <> 'SUPERADMIN' then
      select count(*) into v_otros from public.perfiles where rol::text = 'SUPERADMIN' and activo and id <> old.id;
      if v_otros = 0 then
        raise exception 'Debe existir al menos un SUPERADMIN activo: esta operación dejaría el sistema sin superadministrador.';
      end if;
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists trg_guardia_superadmin on public.perfiles;
create trigger trg_guardia_superadmin before update or delete on public.perfiles
  for each row execute function public.fn_guardia_superadmin();

-- 5) Doble candado: inactivar un perfil también bloquea el inicio de sesión en Supabase Auth.
create or replace function public.fn_sync_bloqueo_usuario() returns trigger
language plpgsql security definer set search_path to 'public','auth' as $$
begin
  if tg_op = 'INSERT' and new.activo then return new; end if;
  if tg_op = 'INSERT' or new.activo is distinct from old.activo then
    update auth.users set banned_until = case when new.activo then null else now() + interval '100 years' end
     where id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists trg_sync_bloqueo_usuario on public.perfiles;
create trigger trg_sync_bloqueo_usuario after insert or update of activo on public.perfiles
  for each row execute function public.fn_sync_bloqueo_usuario();
update auth.users u set banned_until = now() + interval '100 years'
  from public.perfiles p where p.id = u.id and not p.activo;


-- #####################################################################
-- v3.5
-- #####################################################################
-- =====================================================================
-- MIGRACIÓN v3.5 · Seguridad de RPC (corrección de comparaciones con NULL) y permisos
-- Lección: `v_rol <> 'X'` con v_rol NULL evalúa a NULL (no a verdadero) y dejaba pasar a usuarios sin perfil.
-- Todas las funciones usan IS DISTINCT FROM / validación explícita de NULL.
-- =====================================================================
alter table public.polizas add column if not exists linea_provisional boolean not null default false;

create or replace function public.registrar_pago_atomico(p_pago jsonb, p_poliza_id uuid, p_poliza_campos jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare
  v_rol text; v_soc uuid; v_agente uuid; v_pol record; v_pago_id uuid; v_monto numeric; v_moneda text;
begin
  select rol::text, sociedad_id, agente_id into v_rol, v_soc, v_agente
    from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is null then raise exception 'Usuario no autenticado o inactivo.'; end if;
  v_monto := coalesce(nullif(p_pago->>'monto', '')::numeric, 0);
  if v_monto <= 0 then raise exception 'El monto del pago debe ser mayor a cero.'; end if;
  select * into v_pol from public.polizas where id = p_poliza_id for update;
  if not found then raise exception 'La póliza no existe.'; end if;
  v_moneda := coalesce(nullif(p_pago->>'moneda', ''), v_pol.moneda);
  if v_moneda not in ('CRC', 'USD') then raise exception 'Moneda inválida (%). Solo se admite CRC o USD.', v_moneda; end if;
  if v_rol <> 'SUPERADMIN' then
    if v_pol.sociedad_id <> v_soc then raise exception 'No tienes permisos sobre esta sociedad.'; end if;
    if v_rol = 'AGENTE' and v_pol.owner_id <> auth.uid() then raise exception 'Esta póliza pertenece a otra cartera.'; end if;
    if v_rol = 'ASISTENTE' and v_pol.owner_id <> v_agente then raise exception 'Esta póliza no pertenece al intermediario asignado.'; end if;
  end if;
  v_pago_id := coalesce(nullif(p_pago->>'id', '')::uuid, gen_random_uuid());
  insert into public.pagos (id, sociedad_id, owner_id, poliza_id, fecha_pago, monto, moneda, referencia, origen, tipo_movimiento, numero_cuota, snapshot_previo)
  values (v_pago_id, v_pol.sociedad_id, v_pol.owner_id, v_pol.id, (p_pago->>'fecha_pago')::date, v_monto, v_moneda,
          trim(p_pago->>'referencia'), coalesce(nullif(p_pago->>'origen', ''), 'CAJERO'), nullif(p_pago->>'tipo_movimiento', ''),
          coalesce(nullif(p_pago->>'numero_cuota', '')::integer, v_pol.numero_cuota), p_pago->'snapshot_previo');
  update public.polizas
     set fecha_vencimiento       = coalesce(nullif(p_poliza_campos->>'fecha_vencimiento', '')::date, fecha_vencimiento),
         fecha_limite_pago       = coalesce(nullif(p_poliza_campos->>'fecha_limite_pago', '')::date, fecha_limite_pago),
         vigencia_contrato_desde = coalesce(nullif(p_poliza_campos->>'vigencia_contrato_desde', '')::date, vigencia_contrato_desde),
         vigencia_contrato_hasta = coalesce(nullif(p_poliza_campos->>'vigencia_contrato_hasta', '')::date, vigencia_contrato_hasta),
         mod_poliza              = coalesce(nullif(p_poliza_campos->>'mod_poliza', ''), mod_poliza),
         numero_cuota            = coalesce(nullif(p_poliza_campos->>'numero_cuota', '')::integer, numero_cuota),
         tipo_movimiento         = coalesce(nullif(p_poliza_campos->>'tipo_movimiento', ''), tipo_movimiento),
         cancelada_manual        = case when p_poliza_campos ? 'cancelada_manual' then (p_poliza_campos->>'cancelada_manual')::boolean else cancelada_manual end
   where id = v_pol.id;
  return v_pago_id;
end; $function$;

create or replace function public.revertir_pago_atomico(p_pago_id uuid)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare v_rol text; v_soc uuid; v_pago record; v_snap jsonb;
begin
  select rol::text, sociedad_id into v_rol, v_soc from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is null or v_rol not in ('SUPERADMIN', 'ADMIN') then raise exception 'Solo ADMIN o SUPERADMIN pueden revertir pagos.'; end if;
  select * into v_pago from public.pagos where id = p_pago_id for update;
  if not found then raise exception 'El pago no existe.'; end if;
  if v_rol <> 'SUPERADMIN' and v_pago.sociedad_id <> v_soc then raise exception 'No tienes permisos sobre esta sociedad.'; end if;
  v_snap := v_pago.snapshot_previo;
  if v_snap is null then raise exception 'Este pago no tiene instantánea previa para revertir.'; end if;
  update public.polizas
     set fecha_vencimiento       = coalesce(nullif(v_snap->>'fecha_vencimiento', '')::date, fecha_vencimiento),
         fecha_limite_pago       = coalesce(nullif(v_snap->>'fecha_limite_pago', '')::date, fecha_limite_pago),
         vigencia_contrato_desde = coalesce(nullif(v_snap->>'vigencia_contrato_desde', '')::date, vigencia_contrato_desde),
         vigencia_contrato_hasta = coalesce(nullif(v_snap->>'vigencia_contrato_hasta', '')::date, vigencia_contrato_hasta),
         mod_poliza              = coalesce(nullif(v_snap->>'mod_poliza', ''), mod_poliza),
         numero_cuota            = coalesce(nullif(v_snap->>'numero_cuota', '')::integer, numero_cuota),
         tipo_movimiento         = coalesce(nullif(v_snap->>'tipo_movimiento', ''), tipo_movimiento),
         cancelada_manual        = case when v_snap ? 'cancelada_manual' then (v_snap->>'cancelada_manual')::boolean else cancelada_manual end
   where id = v_pago.poliza_id;
  delete from public.pagos where id = p_pago_id;
  return true;
end; $function$;

create or replace function public.resolver_traspaso_cartera(p_traspaso_id uuid, p_accion text, p_numero_oficio text, p_fecha_oficio date, p_observacion text)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare v_rol text; v_soc uuid; v_tr record;
begin
  select rol::text, sociedad_id into v_rol, v_soc from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is null or v_rol not in ('SUPERADMIN', 'ADMIN') then raise exception 'Solo SUPERADMIN o ADMIN pueden resolver traspasos.'; end if;
  select * into v_tr from public.historial_afiliacion where id = p_traspaso_id for update;
  if not found then raise exception 'Traspaso no encontrado.'; end if;
  if v_rol = 'ADMIN' and v_tr.sociedad_id is distinct from v_soc then raise exception 'Solo el administrador de la sociedad destino puede resolver este traspaso.'; end if;
  if v_tr.estado_traspaso <> 'EN_TRASPASO' then raise exception 'Este traspaso ya fue resuelto (%).', v_tr.estado_traspaso; end if;
  if upper(p_accion) = 'CONFIRMADO' then
    update public.historial_afiliacion set estado_traspaso = 'CONFIRMADO', numero_oficio = p_numero_oficio,
           fecha_oficio = coalesce(p_fecha_oficio, current_date), observacion_resolucion = p_observacion where id = p_traspaso_id;
    update public.polizas set en_traspaso = false where traspaso_id = p_traspaso_id;
    update public.pagos pg set comision_suspendida = false,
           comision_final = round(pg.comision_bruta * (1.0 - (coalesce(pg.pct_admin, 20.0) / 100.0)), 2)
      from public.polizas pol where pg.poliza_id = pol.id and pol.traspaso_id = p_traspaso_id and pg.comision_suspendida = true;
  else
    update public.historial_afiliacion set estado_traspaso = 'RECHAZADO', hasta = current_date, observacion_resolucion = p_observacion where id = p_traspaso_id;
    update public.polizas set en_traspaso = false, cancelada_manual = true where traspaso_id = p_traspaso_id;
  end if;
  return true;
end; $function$;

create or replace function public.aplicar_ajuste_comision_conciliada(p_pago_id uuid, p_comision_bruta_real numeric)
returns boolean language plpgsql security definer set search_path to 'public' as $function$
declare v_rol text; v_soc uuid; v_pago record;
begin
  select rol::text, sociedad_id into v_rol, v_soc from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is null or v_rol not in ('SUPERADMIN', 'ADMIN', 'AGENTE') then raise exception 'No tienes permisos para aprobar conciliaciones de comisión.'; end if;
  select * into v_pago from public.pagos where id = p_pago_id for update;
  if not found then raise exception 'El pago no existe.'; end if;
  if v_rol <> 'SUPERADMIN' and v_pago.sociedad_id <> v_soc then raise exception 'No tienes permisos sobre esta sociedad.'; end if;
  if v_rol = 'AGENTE' and v_pago.owner_id <> auth.uid() then raise exception 'Solo puedes ajustar pagos de tu propia cartera.'; end if;
  insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, detalle_anterior, detalle_nuevo)
  values ('pagos_conciliacion', v_pago.id, v_pago.sociedad_id,
          jsonb_build_object('comision_bruta', v_pago.comision_bruta, 'comision_final', v_pago.comision_final),
          jsonb_build_object('comision_bruta_real', p_comision_bruta_real));
  update public.pagos
     set comision_bruta = round(p_comision_bruta_real, 2), comision_bruta_aseguradora = round(p_comision_bruta_real, 2),
         comision_final = case when comision_suspendida then 0.00
           else round(round(p_comision_bruta_real, 2) * (1.0 - (coalesce(pct_admin, 20.0) / 100.0)), 2) end,
         conciliado_aseguradora = true
   where id = p_pago_id;
  return true;
end; $function$;

-- iniciar_traspaso_cartera y limpiar_datos_sociedad: ver definición vigente (guardia con IS DISTINCT FROM 'SUPERADMIN').
-- Permisos: las funciones sensibles NO se ejecutan por anon/public.
do $$ declare f text; begin
  foreach f in array array[
    'registrar_pago_atomico(jsonb,uuid,jsonb)','revertir_pago_atomico(uuid)',
    'iniciar_traspaso_cartera(uuid,uuid,date,text)','resolver_traspaso_cartera(uuid,text,text,date,text)',
    'aplicar_ajuste_comision_conciliada(uuid,numeric)','limpiar_datos_sociedad(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop; end $$;


-- #####################################################################
-- v3.6 · Bitácora de notificaciones y cambio de correo
-- #####################################################################
-- SmartSeguro CR · migración v3.6
-- 1) Bitácora de notificaciones inmutable (usuario emisor, canal, destino, estado, modo prueba).
-- 2) Cambio de correo de acceso de un usuario (SUPERADMIN a cualquiera; ADMIN solo AGENTE/ASISTENTE de su sociedad).

create table if not exists public.notificaciones_log (
  id          uuid primary key default gen_random_uuid(),
  sociedad_id uuid not null references public.sociedades(id) on delete cascade,
  poliza_id   uuid references public.polizas(id) on delete set null,
  cliente_id  uuid references public.clientes(id) on delete set null,
  owner_id    uuid references public.perfiles(id) on delete set null,
  usuario_id  uuid default auth.uid() references public.perfiles(id) on delete set null,
  tipo        text not null,
  canal       text not null check (canal in ('WhatsApp','Correo')),
  destino     text,
  estado      text not null default 'ABIERTO' check (estado in ('ABIERTO','OMITIDO')),
  modo_prueba boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists idx_notif_log_soc_fecha on public.notificaciones_log (sociedad_id, created_at desc);
create index if not exists idx_notif_log_poliza on public.notificaciones_log (poliza_id);
create index if not exists idx_notif_log_owner on public.notificaciones_log (owner_id);
create index if not exists idx_notif_log_usuario on public.notificaciones_log (usuario_id);
create index if not exists idx_notif_log_cliente on public.notificaciones_log (cliente_id);
alter table public.notificaciones_log enable row level security;

drop policy if exists notif_log_select on public.notificaciones_log;
create policy notif_log_select on public.notificaciones_log for select to authenticated using (
  (select public.get_my_role()) = 'SUPERADMIN'
  or (sociedad_id = (select public.get_my_sociedad())
      and ((select public.get_my_role()) = 'ADMIN'
           or owner_id = (select auth.uid())
           or ((select public.get_my_role()) = 'ASISTENTE' and owner_id = (select public.get_my_agente()))))
);
drop policy if exists notif_log_insert on public.notificaciones_log;
create policy notif_log_insert on public.notificaciones_log for insert to authenticated with check (
  usuario_id = (select auth.uid())
  and (select public.get_my_role()) is not null
  and ((select public.get_my_role()) = 'SUPERADMIN' or sociedad_id = (select public.get_my_sociedad()))
);
-- Sin políticas de UPDATE/DELETE: la bitácora es inmutable desde la aplicación.

create or replace function public.admin_cambiar_correo_usuario(p_usuario uuid, p_correo text) returns void
language plpgsql security definer set search_path to 'public','auth' as $$
declare
  v_uid uuid := auth.uid(); v_rol text := public.get_my_role(); v_soc uuid := public.get_my_sociedad();
  v_correo text := lower(btrim(coalesce(p_correo,''))); t record; v_anterior text;
begin
  if v_uid is null or v_rol is null then raise exception 'Operación no permitida.'; end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Correo no válido.'; end if;
  select id, rol::text as rol, sociedad_id, correo into t from public.perfiles where id = p_usuario;
  if not found then raise exception 'Usuario no encontrado.'; end if;
  if not (v_rol = 'SUPERADMIN'
          or (v_rol = 'ADMIN' and t.sociedad_id is not distinct from v_soc and t.rol in ('AGENTE','ASISTENTE'))) then
    raise exception 'No tienes permiso para cambiar el correo de este usuario.';
  end if;
  if exists (select 1 from auth.users where lower(email) = v_correo and id <> p_usuario) then
    raise exception 'Ese correo ya está registrado en otro usuario.';
  end if;
  v_anterior := t.correo;
  update auth.users set email = v_correo, email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = p_usuario;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', v_correo), updated_at = now()
   where user_id = p_usuario and provider = 'email';
  update public.perfiles set correo = v_correo where id = p_usuario;
  insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, usuario_id, detalle_anterior, detalle_nuevo)
  values ('usuarios_correo', p_usuario, t.sociedad_id, v_uid, jsonb_build_object('correo', v_anterior), jsonb_build_object('correo', v_correo));
end $$;
revoke all on function public.admin_cambiar_correo_usuario(uuid, text) from public, anon;
grant execute on function public.admin_cambiar_correo_usuario(uuid, text) to authenticated;

-- =====================================================================
-- MIGRACIÓN v3.6b · permisos de notificaciones_log
-- =====================================================================
revoke all on table public.notificaciones_log from public, anon;
grant select, insert on table public.notificaciones_log to authenticated;

-- =====================================================================
-- MIGRACIÓN v3.6c · edición de símbolos y conciliación de pagos
-- Hallazgo de pruebas: authenticated no podía INSERT/DELETE en linea_simbolos ni UPDATE en pagos.
-- =====================================================================
grant insert, delete on table public.linea_simbolos to authenticated;

create or replace function public.marcar_pagos_conciliados(p_pago_ids uuid[])
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_uid uuid := auth.uid(); v_rol text := public.get_my_role(); v_soc uuid := public.get_my_sociedad(); n integer;
begin
  if v_uid is null or v_rol is null or v_rol = 'ASISTENTE' then raise exception 'Operación no permitida.'; end if;
  update public.pagos set conciliado_aseguradora = true
   where id = any(p_pago_ids) and conciliado_aseguradora is not true
     and (v_rol = 'SUPERADMIN' or (sociedad_id = v_soc and (v_rol = 'ADMIN' or owner_id = v_uid)));
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.marcar_pagos_conciliados(uuid[]) from public, anon;
grant execute on function public.marcar_pagos_conciliados(uuid[]) to authenticated;


-- ===================== MIGRACIÓN v3.7 =====================
-- =========================================================================================
-- SmartSeguro CR · Migración v3.7 (plan v4.2: Fases 2 a 5) — 2026-12-09
-- Solo cambios aditivos o de corrección. No borra datos.
-- =========================================================================================

-- ---------- 1. Catálogo geográfico CR (carga única; mantenimiento solo SUPERADMIN) ----------
create table if not exists public.provincias (
  codigo integer primary key, nombre text not null
);
create table if not exists public.cantones (
  codigo integer primary key,
  provincia_codigo integer not null references public.provincias(codigo) on delete cascade,
  nombre text not null
);
create table if not exists public.distritos (
  codigo integer primary key,
  canton_codigo integer not null references public.cantones(codigo) on delete cascade,
  nombre text not null
);
create index if not exists idx_cantones_prov on public.cantones(provincia_codigo);
create index if not exists idx_distritos_canton on public.distritos(canton_codigo);
alter table public.provincias enable row level security;
alter table public.cantones enable row level security;
alter table public.distritos enable row level security;
do $$ declare t text; begin
  foreach t in array array['provincias','cantones','distritos'] loop
    execute format('drop policy if exists %1$s_select on public.%1$s', t);
    execute format('drop policy if exists %1$s_ins on public.%1$s', t);
    execute format('drop policy if exists %1$s_upd on public.%1$s', t);
    execute format('drop policy if exists %1$s_del on public.%1$s', t);
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using (true)', t);
    execute format('create policy %1$s_ins on public.%1$s for insert to authenticated with check ((select public.get_my_role()) = ''SUPERADMIN'')', t);
    execute format('create policy %1$s_upd on public.%1$s for update to authenticated using ((select public.get_my_role()) = ''SUPERADMIN'') with check ((select public.get_my_role()) = ''SUPERADMIN'')', t);
    execute format('create policy %1$s_del on public.%1$s for delete to authenticated using ((select public.get_my_role()) = ''SUPERADMIN'')', t);
    execute format('grant select, insert, update, delete on public.%1$s to authenticated', t);
  end loop;
end $$;
insert into public.provincias(codigo,nombre) values
(1,'San José'),
(2,'Alajuela'),
(3,'Cartago'),
(4,'Heredia'),
(5,'Guanacaste'),
(6,'Puntarenas'),
(7,'Limón')
on conflict (codigo) do nothing;

insert into public.cantones(codigo,provincia_codigo,nombre) values
(101,1,'San José'),
(102,1,'Escazú'),
(103,1,'Desamparados'),
(104,1,'Puriscal'),
(105,1,'Tarrazú'),
(106,1,'Aserrí'),
(107,1,'Mora'),
(108,1,'Goicoechea'),
(109,1,'Santa Ana'),
(110,1,'Alajuelita'),
(111,1,'Vázquez de Coronado'),
(112,1,'Acosta'),
(113,1,'Tibás'),
(114,1,'Moravia'),
(115,1,'Montes de Oca'),
(116,1,'Turrubares'),
(117,1,'Dota'),
(118,1,'Curridabat'),
(119,1,'Pérez Zeledón'),
(120,1,'León Cortés Castro'),
(201,2,'Alajuela'),
(202,2,'San Ramón'),
(203,2,'Grecia'),
(204,2,'San Mateo'),
(205,2,'Atenas'),
(206,2,'Naranjo'),
(207,2,'Palmares'),
(208,2,'Poás'),
(209,2,'Orotina'),
(210,2,'San Carlos'),
(211,2,'Zarcero'),
(212,2,'Sarchí'),
(213,2,'Upala'),
(214,2,'Los Chiles'),
(215,2,'Guatuso'),
(216,2,'Río Cuarto'),
(301,3,'Cartago'),
(302,3,'Paraíso'),
(303,3,'La Unión'),
(304,3,'Jiménez'),
(305,3,'Turrialba'),
(306,3,'Alvarado'),
(307,3,'Oreamuno'),
(308,3,'El Guarco'),
(401,4,'Heredia'),
(402,4,'Barva'),
(403,4,'Santo Domingo'),
(404,4,'Santa Bárbara'),
(405,4,'San Rafael'),
(406,4,'San Isidro'),
(407,4,'Belén'),
(408,4,'Flores'),
(409,4,'San Pablo'),
(410,4,'Sarapiquí'),
(501,5,'Liberia'),
(502,5,'Nicoya'),
(503,5,'Santa Cruz'),
(504,5,'Bagaces'),
(505,5,'Carrillo'),
(506,5,'Cañas'),
(507,5,'Abangares'),
(508,5,'Tilarán'),
(509,5,'Nandayure'),
(510,5,'La Cruz'),
(511,5,'Hojancha'),
(601,6,'Puntarenas'),
(602,6,'Esparza'),
(603,6,'Buenos Aires'),
(604,6,'Montes de Oro'),
(605,6,'Osa'),
(606,6,'Quepos'),
(607,6,'Golfito'),
(608,6,'Coto Brus'),
(609,6,'Parrita'),
(610,6,'Corredores'),
(611,6,'Garabito'),
(612,6,'Monteverde'),
(701,7,'Limón'),
(702,7,'Pococí'),
(703,7,'Siquirres'),
(704,7,'Talamanca'),
(705,7,'Matina'),
(706,7,'Guácimo'),
(613,6,'Puerto Jiménez')
on conflict (codigo) do nothing;

insert into public.distritos(codigo,canton_codigo,nombre) values
(10101,101,'Carmen'),
(10102,101,'Merced'),
(10103,101,'Hospital'),
(10104,101,'Catedral'),
(10105,101,'Zapote'),
(10106,101,'San Francisco de Dos Ríos'),
(10107,101,'Uruca'),
(10108,101,'Mata Redonda'),
(10109,101,'Pavas'),
(10110,101,'Hatillo'),
(10111,101,'San Sebastián'),
(10201,102,'Escazú'),
(10202,102,'San Antonio'),
(10203,102,'San Rafael'),
(10301,103,'Desamparados'),
(10302,103,'San Miguel'),
(10303,103,'San Juan de Dios'),
(10304,103,'San Rafael Arriba'),
(10305,103,'San Antonio'),
(10306,103,'Frailes'),
(10307,103,'Patarra'),
(10308,103,'San Cristobal'),
(10309,103,'Rosario'),
(10310,103,'Damas'),
(10311,103,'San Rafael Abajo'),
(10312,103,'Gravilias'),
(10313,103,'Los Guido'),
(10401,104,'Santiago'),
(10402,104,'Mercedes Sur'),
(10403,104,'Barbacoas'),
(10404,104,'Grifo Alto'),
(10405,104,'San Rafael'),
(10406,104,'Candelarita'),
(10407,104,'Desamparaditos'),
(10408,104,'San Antonio'),
(10409,104,'Chires'),
(10501,105,'San Marcos'),
(10502,105,'San Lorenzo'),
(10503,105,'San Carlos'),
(10601,106,'Aserrí'),
(10602,106,'Tarbaca'),
(10603,106,'Vuelta de Jorco'),
(10604,106,'San Gabriel'),
(10605,106,'Legua'),
(10606,106,'Monterrey'),
(10607,106,'Salitrillos'),
(10701,107,'Colón'),
(10702,107,'Guayabo'),
(10703,107,'Tabarcia'),
(10704,107,'Piedras Negras'),
(10705,107,'Picagres'),
(10706,107,'Jaris'),
(10707,107,'Quitirrisí'),
(10801,108,'Guadalupe'),
(10802,108,'San Francisco'),
(10803,108,'Calle Blancos'),
(10804,108,'Mata de Plátano'),
(10805,108,'Ipis'),
(10806,108,'Rancho Redondo'),
(10807,108,'Purral'),
(10901,109,'Santa Ana'),
(10902,109,'Salitral'),
(10903,109,'Pozos'),
(10904,109,'Uruca'),
(10905,109,'Piedades'),
(10906,109,'Brasil'),
(11001,110,'Alajuelita'),
(11002,110,'San Josecito'),
(11003,110,'San Antonio'),
(11004,110,'Concepción'),
(11005,110,'San Felipe'),
(11101,111,'San Isidro'),
(11102,111,'San Rafael'),
(11103,111,'Dulce Nombre de Jesús'),
(11104,111,'Patalillo'),
(11105,111,'Cascajal'),
(11201,112,'San Ignacio'),
(11202,112,'Guaitil'),
(11203,112,'Palmichal'),
(11204,112,'Cangrejal'),
(11205,112,'Sabanillas'),
(11301,113,'San Juan'),
(11302,113,'Cinco Esquinas'),
(11303,113,'Anselmo Llorente'),
(11304,113,'León XIII'),
(11305,113,'Colima'),
(11401,114,'San Vicente'),
(11402,114,'San Jerónimo'),
(11403,114,'La Trinidad'),
(11501,115,'San Pedro'),
(11502,115,'Sabanilla'),
(11503,115,'Mercedes'),
(11504,115,'San Rafael'),
(11601,116,'San Pablo'),
(11602,116,'San Pedro'),
(11603,116,'San Juan de Mata'),
(11604,116,'San Luis'),
(11605,116,'Carara'),
(11701,117,'Santa María'),
(11702,117,'Jardín'),
(11703,117,'Copey'),
(11801,118,'Curridabat'),
(11802,118,'Granadilla'),
(11803,118,'Sánchez'),
(11804,118,'Tirrases'),
(11901,119,'San Isidro de El General'),
(11902,119,'El General'),
(11903,119,'Daniel Flores'),
(11904,119,'Rivas'),
(11905,119,'San Pedro'),
(11906,119,'Platanares'),
(11907,119,'Pejibaye'),
(11908,119,'Cajón'),
(11909,119,'Barú'),
(11910,119,'Río Nuevo'),
(11911,119,'Paramo'),
(11912,119,'La Amistad'),
(12001,120,'San Pablo'),
(12002,120,'San Andrés'),
(12003,120,'Llano Bonito'),
(12004,120,'San Isidro'),
(12005,120,'Santa Cruz'),
(12006,120,'San Antonio'),
(20101,201,'Alajuela'),
(20102,201,'San José'),
(20103,201,'Carrizal'),
(20104,201,'San Antonio'),
(20105,201,'Guácima'),
(20106,201,'San Isidro'),
(20107,201,'Sabanilla'),
(20108,201,'San Rafael'),
(20109,201,'Río Segundo'),
(20110,201,'Desamparados'),
(20111,201,'Turrucares'),
(20112,201,'Tambor'),
(20113,201,'Garita'),
(20114,201,'Sarapiquí'),
(20201,202,'San Ramón'),
(20202,202,'Santiago'),
(20203,202,'San Juan'),
(20204,202,'Piedades Norte'),
(20205,202,'Piedades Sur'),
(20206,202,'San Rafael'),
(20207,202,'San Isidro'),
(20208,202,'Ángeles'),
(20209,202,'Alfaro'),
(20210,202,'Volio'),
(20211,202,'Concepción'),
(20212,202,'Zapotal'),
(20213,202,'Peñas Blancas'),
(20214,202,'San Lorenzo'),
(20301,203,'Grecia'),
(20302,203,'San Isidro'),
(20303,203,'San José'),
(20304,203,'San Roque'),
(20305,203,'Tacares'),
(20307,203,'Puente de Piedra'),
(20308,203,'Bolivar'),
(20401,204,'San Mateo'),
(20402,204,'Desmonte'),
(20403,204,'Jesús María'),
(20404,204,'Labrador'),
(20501,205,'Atenas'),
(20502,205,'Jesús'),
(20503,205,'Mercedes'),
(20504,205,'San Isidro'),
(20505,205,'Concepción'),
(20506,205,'San José'),
(20507,205,'Santa Eulalia'),
(20508,205,'Escobal'),
(20601,206,'Naranjo'),
(20602,206,'San Miguel'),
(20603,206,'San José'),
(20604,206,'Cirrí Sur'),
(20605,206,'San Jerónimo'),
(20606,206,'San Juan'),
(20607,206,'El Rosario'),
(20608,206,'Palmitos'),
(20701,207,'Palmares'),
(20702,207,'Zaragoza'),
(20703,207,'Buenos Aires'),
(20704,207,'Santiago'),
(20705,207,'Candelaria'),
(20706,207,'Esquipulas'),
(20707,207,'La Granja'),
(20801,208,'San Pedro'),
(20802,208,'San Juan'),
(20803,208,'San Rafael'),
(20804,208,'Carrillos'),
(20805,208,'Sabana Redonda'),
(20901,209,'Orotina'),
(20902,209,'El Mastate'),
(20903,209,'Hacienda Vieja'),
(20904,209,'Coyolar'),
(20905,209,'La Ceiba'),
(21001,210,'Quesada'),
(21002,210,'Florencia'),
(21003,210,'Buenavista'),
(21004,210,'Aguas Zarcas'),
(21005,210,'Venecia'),
(21006,210,'Pital'),
(21007,210,'La Fortuna'),
(21008,210,'La Tigra'),
(21009,210,'La Palmera'),
(21010,210,'Venado'),
(21011,210,'Cutris'),
(21012,210,'Monterrey'),
(21013,210,'Pocosol'),
(21101,211,'Zarcero'),
(21102,211,'Laguna'),
(21103,211,'Tapesco'),
(21104,211,'Guadalupe'),
(21105,211,'Palmira'),
(21106,211,'Zapote'),
(21107,211,'Brisas'),
(21201,212,'Sarchí Norte'),
(21202,212,'Sarchí Sur'),
(21203,212,'Toro Amarillo'),
(21204,212,'San Pedro'),
(21205,212,'Rodríguez'),
(21301,213,'Upala'),
(21302,213,'Aguas Claras'),
(21303,213,'San José O Pizote'),
(21304,213,'Bijagua'),
(21305,213,'Delicias'),
(21306,213,'Dos Ríos'),
(21307,213,'Yolillal'),
(21308,213,'Canalete'),
(21401,214,'Los Chiles'),
(21402,214,'Caño Negro'),
(21403,214,'El Amparo'),
(21404,214,'San Jorge'),
(21501,215,'San Rafael'),
(21502,215,'Buenavista'),
(21503,215,'Cote'),
(21504,215,'Katira'),
(21601,216,'Río Cuarto'),
(21602,216,'Santa Rita'),
(21603,216,'Santa Isabel'),
(30101,301,'Oriental'),
(30102,301,'Occidental'),
(30103,301,'Carmen'),
(30104,301,'San Nicolás'),
(30105,301,'Aguacaliente o San Francisco'),
(30106,301,'Guadalupe o Arenilla'),
(30107,301,'Corralillo'),
(30108,301,'Tierra Blanca'),
(30109,301,'Dulce Nombre'),
(30110,301,'Llano Grande'),
(30111,301,'Quebradilla'),
(30201,302,'Paraíso'),
(30202,302,'Santiago'),
(30203,302,'Orosi'),
(30204,302,'Cachí'),
(30205,302,'Llanos de Santa Lucía'),
(30206,302,'Birrisito'),
(30301,303,'Tres Ríos'),
(30302,303,'San Diego'),
(30303,303,'San Juan'),
(30304,303,'San Rafael'),
(30305,303,'Concepción'),
(30306,303,'Dulce Nombre'),
(30307,303,'San Ramón'),
(30308,303,'Río Azul'),
(30401,304,'Juan Viñas'),
(30402,304,'Tucurrique'),
(30403,304,'Pejibaye'),
(30501,305,'Turrialba'),
(30502,305,'La Suiza'),
(30503,305,'Peralta'),
(30504,305,'Santa Cruz'),
(30505,305,'Santa Teresita'),
(30506,305,'Pavones'),
(30507,305,'Tuis'),
(30508,305,'Tayutic'),
(30509,305,'Santa Rosa'),
(30510,305,'Tres Equis'),
(30511,305,'La Isabel'),
(30512,305,'Chirripó'),
(30601,306,'Pacayas'),
(30602,306,'Cervantes'),
(30603,306,'Capellades'),
(30701,307,'San Rafael'),
(30702,307,'Cot'),
(30703,307,'Potrero Cerrado'),
(30704,307,'Cipreses'),
(30705,307,'Santa Rosa'),
(30801,308,'El Tejar'),
(30802,308,'San Isidro'),
(30803,308,'Tobosi'),
(30804,308,'Patio de Agua'),
(40101,401,'Heredia'),
(40102,401,'Mercedes'),
(40103,401,'San Francisco'),
(40104,401,'Ulloa'),
(40105,401,'Varablanca'),
(40201,402,'Barva'),
(40202,402,'San Pedro'),
(40203,402,'San Pablo'),
(40204,402,'San Roque'),
(40205,402,'Santa Lucía'),
(40206,402,'San José de la Montaña'),
(40301,403,'Santo Domingo'),
(40302,403,'San Vicente'),
(40303,403,'San Miguel'),
(40304,403,'Paracito'),
(40305,403,'Santo Tomás'),
(40306,403,'Santa Rosa'),
(40307,403,'Tures'),
(40308,403,'Pará'),
(40401,404,'Santa Bárbara'),
(40402,404,'San Pedro'),
(40403,404,'San Juan'),
(40404,404,'Jesús'),
(40405,404,'Santo Domingo'),
(40406,404,'Purabá'),
(40501,405,'San Rafael'),
(40502,405,'San Josecito'),
(40503,405,'Santiago'),
(40504,405,'Ángeles'),
(40505,405,'Concepción'),
(40601,406,'San Isidro'),
(40602,406,'San José'),
(40603,406,'Concepción'),
(40604,406,'San Francisco'),
(40701,407,'San Antonio'),
(40702,407,'La Ribera'),
(40703,407,'La Asunción'),
(40801,408,'San Joaquín'),
(40802,408,'Barrantes'),
(40803,408,'Llorente'),
(40901,409,'San Pablo'),
(40902,409,'Rincón de Sabanilla'),
(41001,410,'Puerto Viejo'),
(41002,410,'La Virgen'),
(41003,410,'Las Horquetas'),
(41004,410,'Llanuras del Gaspar'),
(41005,410,'Cureña'),
(50101,501,'Liberia'),
(50102,501,'Cañas Dulces'),
(50103,501,'Mayorga'),
(50104,501,'Nacascolo'),
(50105,501,'Curubandé'),
(50201,502,'Nicoya'),
(50202,502,'Mansión'),
(50203,502,'San Antonio'),
(50204,502,'Quebrada Honda'),
(50205,502,'Sámara'),
(50206,502,'Nosara'),
(50207,502,'Belén de Nosarita'),
(50301,503,'Santa Cruz'),
(50302,503,'Bolsón'),
(50303,503,'Veintisiete de Abril'),
(50304,503,'Tempate'),
(50305,503,'Cartagena'),
(50306,503,'Cuajiniquil'),
(50307,503,'Diriá'),
(50308,503,'Cabo Velas'),
(50309,503,'Tamarindo'),
(50401,504,'Bagaces'),
(50402,504,'La Fortuna'),
(50403,504,'Mogote'),
(50404,504,'Río Naranjo'),
(50501,505,'Filadelfia'),
(50502,505,'Palmira'),
(50503,505,'Sardinal'),
(50504,505,'Belén'),
(50601,506,'Cañas'),
(50602,506,'Palmira'),
(50603,506,'San Miguel'),
(50604,506,'Bebedero'),
(50605,506,'Porozal'),
(50701,507,'Las Juntas'),
(50702,507,'Sierra'),
(50703,507,'San Juan'),
(50704,507,'Colorado'),
(50801,508,'Tilarán'),
(50802,508,'Quebrada Grande'),
(50803,508,'Tronadora'),
(50804,508,'Santa Rosa'),
(50805,508,'Líbano'),
(50806,508,'Tierras Morenas'),
(50807,508,'Arenal'),
(50808,508,'Cabeceras'),
(50901,509,'Carmona'),
(50902,509,'Santa Rita'),
(50903,509,'Zapotal'),
(50904,509,'San Pablo'),
(50905,509,'Porvenir'),
(50906,509,'Bejuco'),
(51001,510,'La Cruz'),
(51002,510,'Santa Cecilia'),
(51003,510,'La Garita'),
(51004,510,'Santa Elena'),
(51101,511,'Hojancha'),
(51102,511,'Monte Romo'),
(51103,511,'Puerto Carrillo'),
(51104,511,'Huacas'),
(51105,511,'Matambú'),
(60101,601,'Puntarenas'),
(60102,601,'Pitahaya'),
(60103,601,'Chomes'),
(60104,601,'Lepanto'),
(60105,601,'Paquera'),
(60106,601,'Manzanillo'),
(60107,601,'Guacimal'),
(60108,601,'Barranca'),
(60110,601,'Isla del Coco'),
(60111,601,'Cóbano'),
(60112,601,'Chacarita'),
(60113,601,'Chira'),
(60114,601,'Acapulco'),
(60115,601,'El Roble'),
(60116,601,'Arancibia'),
(60201,602,'Espíritu Santo'),
(60202,602,'San Juan Grande'),
(60203,602,'Macacona'),
(60204,602,'San Rafael'),
(60205,602,'San Jerónimo'),
(60206,602,'Caldera'),
(60301,603,'Buenos Aires'),
(60302,603,'Volcán'),
(60303,603,'Potrero Grande'),
(60304,603,'Boruca'),
(60305,603,'Pilas'),
(60306,603,'Colinas'),
(60307,603,'Chánguena'),
(60308,603,'Biolley'),
(60309,603,'Brunka'),
(60401,604,'Miramar'),
(60402,604,'La Unión'),
(60403,604,'San Isidro'),
(60501,605,'Puerto Cortés'),
(60502,605,'Palmar'),
(60503,605,'Sierpe'),
(60504,605,'Bahía Ballena'),
(60505,605,'Piedras Blancas'),
(60506,605,'Bahía Drake'),
(60601,606,'Quepos'),
(60602,606,'Savegre'),
(60603,606,'Naranjito'),
(60701,607,'Golfito'),
(60703,607,'Guaycará'),
(60704,607,'Pavón'),
(60801,608,'San Vito'),
(60802,608,'Sabalito'),
(60803,608,'Aguabuena'),
(60804,608,'Limoncito'),
(60805,608,'Pittier'),
(60806,608,'Gutiérrez Braun'),
(60901,609,'Parrita'),
(61001,610,'Corredor'),
(61002,610,'La Cuesta'),
(61003,610,'Canoas'),
(61004,610,'Laurel'),
(61101,611,'Jacó'),
(61102,611,'Tárcoles'),
(61103,611,'Lagunillas'),
(61201,612,'Monteverde'),
(70101,701,'Limón'),
(70102,701,'Valle La Estrella'),
(70103,701,'Río Blanco'),
(70104,701,'Matama'),
(70201,702,'Guápiles'),
(70202,702,'Jiménez'),
(70203,702,'Rita'),
(70204,702,'Roxana'),
(70205,702,'Cariari'),
(70206,702,'Colorado'),
(70207,702,'La Colonia'),
(70301,703,'Siquirres'),
(70302,703,'Pacuarito'),
(70303,703,'Florida'),
(70304,703,'Germania'),
(70305,703,'El Cairo'),
(70306,703,'Alegría'),
(70307,703,'Reventazón'),
(70401,704,'Bratsi'),
(70402,704,'Sixaola'),
(70403,704,'Cahuita'),
(70404,704,'Telire'),
(70501,705,'Matina'),
(70502,705,'Batán'),
(70503,705,'Carrandí'),
(70601,706,'Guácimo'),
(70602,706,'Mercedes'),
(70603,706,'Pocora'),
(70604,706,'Río Jiménez'),
(70605,706,'Duacarí'),
(61301,613,'Puerto Jiménez')
on conflict (codigo) do nothing;

-- ---------- 2. Asegurados: tipo de identificación, teléfono secundario y dirección ----------
alter table public.clientes add column if not exists tipo_identificacion text;
alter table public.clientes drop constraint if exists clientes_tipo_identificacion_chk;
alter table public.clientes add constraint clientes_tipo_identificacion_chk
  check (tipo_identificacion is null or tipo_identificacion in ('FISICA','JURIDICA','PASAPORTE','DIMEX','OTRO'));
alter table public.clientes add column if not exists telefono_secundario text;
alter table public.clientes add column if not exists pais text not null default 'Costa Rica';
alter table public.clientes add column if not exists distrito_codigo integer references public.distritos(codigo) on delete set null;
alter table public.clientes add column if not exists direccion_detalle text;
alter table public.clientes add column if not exists direccion_revisar boolean not null default false;
create index if not exists idx_clientes_distrito on public.clientes(distrito_codigo);
-- Tipo deducido para los asegurados existentes (se puede corregir en la ficha)
update public.clientes set tipo_identificacion = case
    when cedula ~ '^3[0-9]{9}$' then 'JURIDICA'
    when cedula ~ '^[0-9]{9}$' then 'FISICA'
    when cedula ~ '^[0-9]{11,12}$' then 'DIMEX'
    else null end
 where tipo_identificacion is null;

-- Al quitar un distrito, los asegurados afectados quedan marcados para corregir la dirección
create or replace function public.fn_distrito_borrado() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  update public.clientes set direccion_revisar = true where distrito_codigo = old.codigo;
  return old;
end; $$;
drop trigger if exists trg_distrito_borrado on public.distritos;
create trigger trg_distrito_borrado before delete on public.distritos for each row execute function public.fn_distrito_borrado();
revoke execute on function public.fn_distrito_borrado() from public, anon, authenticated;

-- Cuántos asegurados se afectan al quitar un cantón o distrito (aviso previo del SUPERADMIN)
create or replace function public.asegurados_en_ubicacion(p_tipo text, p_codigo integer) returns integer
language plpgsql security definer set search_path to 'public' as $$
declare v_rol text; v_n integer;
begin
  select rol::text into v_rol from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is distinct from 'SUPERADMIN' then raise exception 'Operación exclusiva del Superadministrador.'; end if;
  if p_tipo = 'DISTRITO' then select count(*) into v_n from public.clientes where distrito_codigo = p_codigo;
  elsif p_tipo = 'CANTON' then select count(*) into v_n from public.clientes c join public.distritos d on d.codigo = c.distrito_codigo where d.canton_codigo = p_codigo;
  else raise exception 'Tipo inválido.'; end if;
  return v_n;
end; $$;
revoke execute on function public.asegurados_en_ubicacion(text, integer) from public, anon;
grant execute on function public.asegurados_en_ubicacion(text, integer) to authenticated;

-- ---------- 3. Pólizas: referencia y estatus de cancelación con trazabilidad ----------
alter table public.polizas add column if not exists referencia text;
alter table public.polizas add column if not exists estatus_cancelacion text;
alter table public.polizas drop constraint if exists polizas_estatus_cancelacion_chk;
alter table public.polizas add constraint polizas_estatus_cancelacion_chk
  check (estatus_cancelacion is null or estatus_cancelacion in ('SOLICITUD_CLIENTE','ASEGURADORA','TRASLADO'));
alter table public.polizas add column if not exists cancelacion_fecha date;
alter table public.polizas add column if not exists cancelacion_motivo text;
alter table public.polizas add column if not exists cancelacion_por uuid references public.perfiles(id) on delete set null;
alter table public.polizas add column if not exists historial_estado jsonb not null default '[]'::jsonb;
create index if not exists idx_polizas_cancelacion_por on public.polizas(cancelacion_por);

-- ---------- 4. Productos: "Renueva" (por defecto Sí; se respeta lo que trae SUGESE) ----------
update public.lineas set renovable = true where renovable is null;
alter table public.lineas alter column renovable set default true;

-- ---------- 5. Comisiones: la tarifa de la sociedad hereda la base del catálogo ----------
-- pct NULL en sociedad_lineas = usar la base del catálogo. "activa" = producto habilitado en la sociedad.
alter table public.sociedad_lineas alter column pct_emision drop not null;
alter table public.sociedad_lineas alter column pct_renovacion drop not null;
alter table public.sociedad_lineas alter column pct_emision drop default;
alter table public.sociedad_lineas alter column pct_renovacion drop default;

create or replace function public.fn_calcular_comision_pago()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  v_pol record; v_aseg_nombre text; v_linea_iva boolean := true;
  v_pct_em numeric(6,2) := 0; v_pct_ren numeric(6,2) := 0; v_pct_com numeric(6,2) := 0;
  v_pct_admin numeric(5,2) := 20.00; v_es_primer_anio boolean := false; v_tar record; v_lin record; v_tope numeric(14,2); v_acum numeric(14,2) := 0; v_bruta numeric(14,2); v_vinculo text := 'CORREDURIA';
begin
  select * into v_pol from public.polizas where id = new.poliza_id;
  if not found then raise exception 'Póliza no encontrada para cálculo de comisión.'; end if;
  select nombre into v_aseg_nombre from public.aseguradoras where id = v_pol.aseguradora_id;
  if v_pol.linea_id is not null then
    select paga_iva, pct_emision_base, pct_renovacion_base, comision_maxima_anual into v_lin from public.lineas where id = v_pol.linea_id;
    v_linea_iva := coalesce(v_lin.paga_iva, true);
    v_pct_em := coalesce(v_lin.pct_emision_base, 0); v_pct_ren := coalesce(v_lin.pct_renovacion_base, 0);
    v_tope := v_lin.comision_maxima_anual;
    -- v3.7: la fila de la sociedad solo reemplaza lo que trae (NULL = base del catálogo), esté o no habilitada.
    select paga_iva, pct_emision, pct_renovacion, comision_maxima_anual into v_tar from public.sociedad_lineas
     where sociedad_id = v_pol.sociedad_id and linea_id = v_pol.linea_id;
    if found then
      v_pct_em := coalesce(v_tar.pct_emision, v_pct_em); v_pct_ren := coalesce(v_tar.pct_renovacion, v_pct_ren);
      if v_tar.paga_iva is not null then v_linea_iva := v_tar.paga_iva; end if;
      if v_tar.comision_maxima_anual is not null then v_tope := v_tar.comision_maxima_anual; end if;
    end if;
  end if;
  if coalesce(v_aseg_nombre, '') ~* 'instituto nacional de seguros|\mins\M' then
    v_es_primer_anio := (coalesce(nullif(v_pol.mod_poliza, ''), '00') = '00');
  elsif v_pol.fecha_emision is not null then
    v_es_primer_anio := new.fecha_pago < (v_pol.fecha_emision + interval '1 year')::date;
  else
    v_es_primer_anio := coalesce(v_pol.tipo_movimiento, '') ~* 'emisi';
  end if;
  v_pct_com := case when v_es_primer_anio then v_pct_em else v_pct_ren end;
  select coalesce(pct_admin_cartera, 20.00), vinculo into v_pct_admin, v_vinculo from public.perfiles where id = v_pol.owner_id;
  if v_vinculo = 'DIRECTO' then v_pct_admin := 0; end if;
  new.sociedad_id := v_pol.sociedad_id; new.owner_id := v_pol.owner_id;
  new.prima_neta := case when v_linea_iva then round(new.monto / 1.13, 2) else round(new.monto, 2) end;
  new.pct_comision := v_pct_com;
  v_bruta := round(new.prima_neta * (v_pct_com / 100.0), 2);
  new.comision_calculada := v_bruta; new.comision_topada := false;
  if v_tope is not null then
    select coalesce(sum(comision_bruta), 0) into v_acum from public.pagos
     where poliza_id = v_pol.id and id <> new.id
       and fecha_pago between coalesce(v_pol.vigencia_contrato_desde, v_pol.fecha_emision, new.fecha_pago) and coalesce(v_pol.vigencia_contrato_hasta, new.fecha_pago + 366);
    if v_acum + v_bruta > v_tope then v_bruta := greatest(v_tope - v_acum, 0); new.comision_topada := true; end if;
  end if;
  new.comision_bruta := v_bruta;
  new.pct_admin := v_pct_admin;
  new.comision_suspendida := coalesce(v_pol.en_traspaso, false);
  new.comision_final := case when coalesce(v_pol.en_traspaso, false) then 0.00 else round(new.comision_bruta * (1.0 - (v_pct_admin / 100.0)), 2) end;
  return new;
end; $function$;

-- ---------- 6. Padrón: el ADMIN vincula intermediarios activos y libres a su sociedad ----------
create or replace function public.vincular_intermediario(p_id bigint) returns boolean
language plpgsql security definer set search_path to 'public' as $$
declare v_rol text; v_soc uuid; v_s record; v_i record;
begin
  select rol::text, sociedad_id into v_rol, v_soc from public.perfiles where id = auth.uid() and activo = true;
  if v_rol is null or v_rol not in ('SUPERADMIN','ADMIN') then raise exception 'Solo SUPERADMIN o ADMIN pueden vincular intermediarios.'; end if;
  if v_soc is null then raise exception 'Tu usuario no tiene sociedad asignada.'; end if;
  select * into v_s from public.sociedades where id = v_soc;
  select * into v_i from public.sugese_intermediarios where id = p_id for update;
  if not found then raise exception 'Intermediario no encontrado.'; end if;
  if not coalesce(v_i.activo, false) then raise exception 'El intermediario no está activo. Debe activarlo el Superadministrador.'; end if;
  if v_s.tipo = 'SC' and v_i.tipo <> 'CS' then raise exception 'Una correduría solo vincula corredores (CS).'; end if;
  if v_s.tipo = 'SA' and v_i.tipo <> 'AS' then raise exception 'Una agencia solo vincula agentes (AS).'; end if;
  if v_i.tipo = 'CS' then
    if coalesce(trim(v_i.sociedad_nombre), '') <> '' then raise exception 'El corredor ya está en otra sociedad; solo el Superadministrador puede trasladarlo.'; end if;
    update public.sugese_intermediarios set sociedad_nombre = v_s.nombre where id = p_id;
  else
    if coalesce(trim(v_i.agencia_vinculada), '') <> '' then raise exception 'El agente ya está en otra agencia; solo el Superadministrador puede trasladarlo.'; end if;
    update public.sugese_intermediarios set agencia_vinculada = v_s.nombre where id = p_id;
  end if;
  return true;
end; $$;
revoke execute on function public.vincular_intermediario(bigint) from public, anon;
grant execute on function public.vincular_intermediario(bigint) to authenticated;

-- ---------- 7. Rendimiento ----------
drop index if exists public.polizas_owner_idx;          -- duplicado de idx_polizas_owner
drop index if exists public.polizas_venc_idx;           -- duplicado de idx_polizas_sociedad_venc
alter table public.sociedades drop constraint if exists sociedades_aseg_exclusiva_fk;  -- FK duplicada
create index if not exists idx_conc_com_aseg on public.conciliaciones_comisiones(aseguradora_id);
create index if not exists idx_conc_det_owner on public.conciliaciones_comisiones_detalle(owner_id);
create index if not exists idx_conc_det_pago on public.conciliaciones_comisiones_detalle(pago_id);
create index if not exists idx_conc_det_poliza on public.conciliaciones_comisiones_detalle(poliza_id);
create index if not exists idx_conc_det_soc on public.conciliaciones_comisiones_detalle(sociedad_id);
create index if not exists idx_hist_af_inter on public.historial_afiliacion(intermediario_id);
create index if not exists idx_hist_af_ant on public.historial_afiliacion(perfil_anterior_id);
create index if not exists idx_hist_af_soc on public.historial_afiliacion(sociedad_id);
create index if not exists idx_hist_af_soc_ori on public.historial_afiliacion(sociedad_origen_id);
create index if not exists idx_perfiles_agente on public.perfiles(agente_id);
create index if not exists idx_polizas_aseg on public.polizas(aseguradora_id);
create index if not exists idx_polizas_linea on public.polizas(linea_id);
create index if not exists idx_polizas_traspaso on public.polizas(traspaso_id);
create index if not exists idx_polizas_verif_por on public.polizas(verificado_por);
create index if not exists idx_soc_lineas_linea on public.sociedad_lineas(linea_id);
create index if not exists idx_sociedades_aseg_excl on public.sociedades(aseguradora_exclusiva_id);
create index if not exists idx_sugese_inter_aseg on public.sugese_intermediarios(aseguradora_id);

-- RLS: auth.uid()/auth.role() evaluados una vez por consulta, no por fila
do $$ declare r record; v_q text; v_w text; v_sql text; begin
  for r in select tablename, policyname, qual, with_check from pg_policies where schemaname = 'public' loop
    v_q := r.qual; v_w := r.with_check;
    if v_q is not null then v_q := regexp_replace(regexp_replace(v_q, '(?<!SELECT )auth\.uid\(\)', '(select auth.uid())', 'g'), '(?<!SELECT )auth\.role\(\)', '(select auth.role())', 'g'); end if;
    if v_w is not null then v_w := regexp_replace(regexp_replace(v_w, '(?<!SELECT )auth\.uid\(\)', '(select auth.uid())', 'g'), '(?<!SELECT )auth\.role\(\)', '(select auth.role())', 'g'); end if;
    if v_q is distinct from r.qual or v_w is distinct from r.with_check then
      v_sql := format('alter policy %I on public.%I', r.policyname, r.tablename);
      if v_q is not null then v_sql := v_sql || ' using (' || v_q || ')'; end if;
      if v_w is not null then v_sql := v_sql || ' with check (' || v_w || ')'; end if;
      execute v_sql;
    end if;
  end loop;
end $$;


-- ===================== MIGRACIÓN v3.8a =====================
-- v3.8a: fn_auditar_comisiones usaba NEW.id/OLD.id, pero sociedad_lineas tiene PK (sociedad_id, linea_id).
-- Se registra linea_id como registro_id y el usuario que hace el cambio.
CREATE OR REPLACE FUNCTION public.fn_auditar_comisiones()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if tg_table_name = 'sociedad_lineas' then
    if tg_op = 'DELETE' then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, usuario_id, detalle_anterior, detalle_nuevo)
      values ('sociedad_lineas', old.linea_id, old.sociedad_id, auth.uid(), to_jsonb(old), null);
    elsif tg_op = 'INSERT' then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, usuario_id, detalle_anterior, detalle_nuevo)
      values ('sociedad_lineas', new.linea_id, new.sociedad_id, auth.uid(), null, to_jsonb(new));
    else
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, usuario_id, detalle_anterior, detalle_nuevo)
      values ('sociedad_lineas', new.linea_id, new.sociedad_id, auth.uid(), to_jsonb(old), to_jsonb(new));
    end if;
  elsif tg_table_name = 'perfiles' and tg_op = 'UPDATE' then
    if old.pct_admin_cartera is distinct from new.pct_admin_cartera then
      insert into public.bitacora_comisiones (tabla_origen, registro_id, sociedad_id, usuario_id, detalle_anterior, detalle_nuevo)
      values ('perfiles', new.id, new.sociedad_id, auth.uid(),
              jsonb_build_object('pct_admin_cartera', old.pct_admin_cartera),
              jsonb_build_object('pct_admin_cartera', new.pct_admin_cartera));
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end; $function$;


-- ===================== MIGRACIÓN v3.8 (incluye 3.8b y 3.8c) =====================
-- SmartSeguro CR — migración v3.8 (app v4.3.0)
-- 1) Ciclo de la comisión de cada pago: «En espera» → «Pagada» (pagos.conciliado_aseguradora = true)
alter table public.pagos
  add column if not exists comision_pagada_fecha date,
  add column if not exists comision_pagada_ref text,
  add column if not exists comision_pagada_origen text,
  add column if not exists comision_pagada_por uuid references public.perfiles(id) on delete set null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'pagos_comision_pagada_origen_check') then
    alter table public.pagos add constraint pagos_comision_pagada_origen_check
      check (comision_pagada_origen is null or comision_pagada_origen in ('REPORTE_INS', 'MANUAL', 'LIQUIDACION'));
  end if;
end $$;
create index if not exists idx_pagos_soc_com_pagada on public.pagos (sociedad_id, conciliado_aseguradora);
create index if not exists idx_pagos_comision_pagada_por on public.pagos (comision_pagada_por);

-- Marca comisiones como pagadas (reporte INS, liquidación o manual). Mismos permisos que marcar_pagos_conciliados.
create or replace function public.marcar_comision_pagada(p_pago_ids uuid[], p_fecha date, p_referencia text, p_origen text)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_uid uuid := auth.uid(); v_rol text := public.get_my_role(); v_soc uuid := public.get_my_sociedad(); n integer;
begin
  if v_uid is null or v_rol is null or v_rol = 'ASISTENTE' then raise exception 'Operación no permitida.'; end if;
  if p_origen not in ('REPORTE_INS', 'MANUAL', 'LIQUIDACION') then raise exception 'Origen no válido.'; end if;
  if p_fecha is null then raise exception 'Falta la fecha de pago de la comisión.'; end if;
  update public.pagos set conciliado_aseguradora = true, comision_pagada_fecha = p_fecha,
         comision_pagada_ref = nullif(trim(p_referencia), ''), comision_pagada_origen = p_origen, comision_pagada_por = v_uid
   where id = any(p_pago_ids) and conciliado_aseguradora is not true
     and (v_rol = 'SUPERADMIN' or (sociedad_id = v_soc and (v_rol = 'ADMIN' or owner_id = v_uid)));
  get diagnostics n = row_count;
  return n;
end $function$;

-- Devuelve a «En espera» (corrección de una marca equivocada). Solo ADMIN o SUPERADMIN.
create or replace function public.desmarcar_comision_pagada(p_pago_ids uuid[])
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_uid uuid := auth.uid(); v_rol text := public.get_my_role(); v_soc uuid := public.get_my_sociedad(); n integer;
begin
  if v_uid is null or v_rol not in ('ADMIN', 'SUPERADMIN') then raise exception 'Operación no permitida.'; end if;
  update public.pagos set conciliado_aseguradora = false, comision_pagada_fecha = null, comision_pagada_ref = null,
         comision_pagada_origen = null, comision_pagada_por = null
   where id = any(p_pago_ids) and (v_rol = 'SUPERADMIN' or sociedad_id = v_soc);
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.marcar_comision_pagada(uuid[], date, text, text) from public, anon;
revoke all on function public.desmarcar_comision_pagada(uuid[]) from public, anon;
grant execute on function public.marcar_comision_pagada(uuid[], date, text, text) to authenticated;
grant execute on function public.desmarcar_comision_pagada(uuid[]) to authenticated;

-- 2) Modo de prueba: queda solo por sesión; se apagan las marcas por usuario.
update public.perfiles set modo_prueba = false where modo_prueba is true;

-- 3) Fusión de pólizas duplicadas por cambio de módulo (mismos 14 primeros caracteres). La app muestra la lista
--    y el usuario confirma cada fusión. Se conserva la de módulo mayor; pagos, conciliaciones y bitácora pasan a ella.
create or replace function public.fusionar_polizas_duplicadas(p_conservar uuid, p_eliminar uuid[])
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare v_uid uuid := auth.uid(); v_rol text := public.get_my_role(); v_soc uuid := public.get_my_sociedad();
        k record; n integer; v_hist jsonb;
begin
  if v_uid is null or v_rol not in ('ADMIN', 'SUPERADMIN') then raise exception 'Operación no permitida.'; end if;
  select * into k from public.polizas where id = p_conservar;
  if not found then raise exception 'La póliza a conservar no existe.'; end if;
  if v_rol <> 'SUPERADMIN' and k.sociedad_id <> v_soc then raise exception 'Operación no permitida.'; end if;
  if exists (select 1 from public.polizas where id = any(p_eliminar)
             and (sociedad_id <> k.sociedad_id or left(numero_poliza, 14) <> left(k.numero_poliza, 14) or id = p_conservar)) then
    raise exception 'Solo se fusionan pólizas de la misma sociedad con los mismos 14 primeros caracteres.';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('fecha', current_date, 'accion', 'Fusión de duplicado: ' || numero_poliza || ' → ' || k.numero_poliza,
           'motivo', 'Cambio de módulo', 'usuario_id', v_uid)), '[]'::jsonb)
    into v_hist from public.polizas where id = any(p_eliminar);
  update public.pagos set poliza_id = p_conservar where poliza_id = any(p_eliminar);
  update public.conciliaciones_comisiones_detalle set poliza_id = p_conservar where poliza_id = any(p_eliminar);
  update public.notificaciones_log set poliza_id = p_conservar where poliza_id = any(p_eliminar);
  update public.polizas set historial_estado = coalesce(historial_estado, '[]'::jsonb) || v_hist where id = p_conservar;
  delete from public.polizas where id = any(p_eliminar);
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.fusionar_polizas_duplicadas(uuid, uuid[]) from public, anon;
grant execute on function public.fusionar_polizas_duplicadas(uuid, uuid[]) to authenticated;

-- 4) v3.8c: identificaciones dañadas en archivos (texto en notación científica, p. ej. 6.15582E+12).
--    Guarda el valor tal como llega en el archivo para reconocer al asegurado en cargas futuras.
alter table public.clientes add column if not exists identificacion_archivo text[] not null default '{}';
create index if not exists idx_clientes_identificacion_archivo on public.clientes using gin (identificacion_archivo);
