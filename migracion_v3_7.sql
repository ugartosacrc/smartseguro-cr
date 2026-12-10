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
