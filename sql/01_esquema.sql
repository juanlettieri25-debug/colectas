-- =====================================================================
--  SISTEMA DE GESTIÓN DE COLECTAS — Esquema de base de datos (Supabase)
--  Ejecutar completo en: Supabase > SQL Editor > New query > Run
--  Es seguro volver a ejecutarlo (usa IF NOT EXISTS / OR REPLACE).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
--  Utilidades
-- ---------------------------------------------------------------------

-- Normaliza texto para búsquedas y detección de duplicados:
-- minúsculas, sin acentos, sin espacios ni signos.
create or replace function public.norm_txt(t text)
returns text language sql immutable parallel safe as $$
  select regexp_replace(
           lower(translate(coalesce(t, ''),
             'áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
             'aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC')),
           '[^a-z0-9]', '', 'g')
$$;

-- Fecha de hoy en Argentina
create or replace function public.hoy_ar()
returns date language sql stable as $$
  select (now() at time zone 'America/Argentina/Buenos_Aires')::date
$$;

-- ---------------------------------------------------------------------
--  Tablas
-- ---------------------------------------------------------------------

create table if not exists public.perfiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  usuario      text not null unique,
  nombre       text not null,
  rol          text not null check (rol in ('admin', 'operaciones')),
  activo       boolean not null default true,
  creado_en    timestamptz not null default now(),
  creado_por   uuid,
  actualizado_en timestamptz not null default now()
);

create table if not exists public.zonas (
  nombre text primary key,
  orden  int not null default 100
);
insert into public.zonas (nombre, orden) values
  ('CABA', 1), ('Norte', 2), ('Sur', 3), ('Oeste', 4), ('Interior', 5)
on conflict (nombre) do nothing;

create table if not exists public.choferes (
  id            bigint generated always as identity primary key,
  id_externo    bigint unique,            -- ID del chofer en Entregar
  usuario       text,
  nombre        text not null,
  nombre_norm   text generated always as (public.norm_txt(nombre)) stored,
  cuil          text,
  telefono      text,
  modalidad     text,
  prestador     text,
  vehiculo      text,
  activo        boolean not null default true,
  creado_en     timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid
);
create index if not exists choferes_nombre_norm_idx on public.choferes (nombre_norm);

create table if not exists public.clientes (
  id             bigint generated always as identity primary key,
  nombre         text not null,                 -- nombre comercial
  nombre_norm    text generated always as (public.norm_txt(nombre)) stored,
  razon_social   text,
  cuit           text,
  telefono       text,
  email          text,
  domicilio      text,
  referencia     text,
  localidad      text,
  provincia      text,
  codigo_postal  text,
  zona           text references public.zonas(nombre) on update cascade,
  chofer         text,                          -- chofer/es asignado/s (texto, ej. "pereira/bargados")
  horario        text,                          -- horario de retiro (texto libre, ej. "11/13")
  dias_colecta   text,
  horario_corte  text,
  observaciones  text,
  activo         boolean not null default true,
  creado_en      timestamptz not null default now(),
  creado_por     uuid,
  actualizado_en timestamptz not null default now(),
  actualizado_por uuid
);
create unique index if not exists clientes_nombre_norm_uq on public.clientes (nombre_norm);
create index if not exists clientes_zona_idx on public.clientes (zona);

create table if not exists public.colectas (
  id              uuid primary key default gen_random_uuid(),
  numero          bigint generated always as identity unique,
  fecha           date not null,
  estado          text not null default 'programada'
                  check (estado in ('programada', 'en_proceso', 'realizada', 'cancelada')),
  observaciones   text,
  creado_en       timestamptz not null default now(),
  creado_por      uuid references public.perfiles(id),
  creado_por_nombre text,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid references public.perfiles(id),
  actualizado_por_nombre text
);
create index if not exists colectas_fecha_idx on public.colectas (fecha desc);
create index if not exists colectas_estado_idx on public.colectas (estado);

-- Copia (snapshot) de los datos de cada cliente al confirmar la colecta.
-- Si después se modifica el cliente, la colecta histórica NO cambia.
create table if not exists public.colecta_items (
  id            bigint generated always as identity primary key,
  colecta_id    uuid not null references public.colectas(id) on delete cascade,
  orden         int not null default 0,
  cliente_id    bigint references public.clientes(id) on delete set null,
  cliente       text not null,
  chofer        text,
  domicilio     text,
  zona          text,
  horario       text,
  observaciones text
);
create index if not exists colecta_items_colecta_idx on public.colecta_items (colecta_id);
create index if not exists colecta_items_cliente_idx on public.colecta_items (cliente_id);

-- Historial de la colecta: creación, cambios de estado y ediciones.
create table if not exists public.colecta_eventos (
  id              bigint generated always as identity primary key,
  colecta_id      uuid not null references public.colectas(id) on delete cascade,
  tipo            text not null check (tipo in ('creada', 'estado', 'editada')),
  estado_anterior text,
  estado_nuevo    text,
  detalle         text,
  usuario_id      uuid,
  usuario_nombre  text,
  fecha           timestamptz not null default now()
);
create index if not exists colecta_eventos_colecta_idx on public.colecta_eventos (colecta_id, fecha);

-- Registro de actividad general (quién hizo qué y cuándo).
create table if not exists public.auditoria (
  id             bigint generated always as identity primary key,
  fecha          timestamptz not null default now(),
  usuario_id     uuid,
  usuario_nombre text,
  entidad        text not null,
  entidad_id     text,
  accion         text not null,
  detalle        jsonb
);
create index if not exists auditoria_fecha_idx on public.auditoria (fecha desc);

-- Seguridad: ninguna tabla se accede directo desde la web.
-- Todo pasa por las funciones de abajo, que validan usuario y permisos.
alter table public.perfiles        enable row level security;
alter table public.zonas           enable row level security;
alter table public.choferes        enable row level security;
alter table public.clientes        enable row level security;
alter table public.colectas        enable row level security;
alter table public.colecta_items   enable row level security;
alter table public.colecta_eventos enable row level security;
alter table public.auditoria       enable row level security;

-- ---------------------------------------------------------------------
--  Funciones internas
-- ---------------------------------------------------------------------

create or replace function public._t(p jsonb, k text)
returns text language sql immutable as $$
  select nullif(btrim(p ->> k), '')
$$;

create or replace function public._codigo(n bigint)
returns text language sql immutable as $$
  select 'COL-' || lpad(n::text, 6, '0')
$$;

create or replace function public._yo()
returns public.perfiles language plpgsql stable security definer
set search_path = public as $$
declare p public.perfiles;
begin
  select * into p from public.perfiles where id = auth.uid();
  if p.id is null then
    raise exception 'Sesión no válida. Volvé a iniciar sesión.' using errcode = '28000';
  end if;
  if not p.activo then
    raise exception 'Tu usuario está desactivado. Consultá con un administrador.' using errcode = '28000';
  end if;
  return p;
end $$;

create or replace function public._admin()
returns public.perfiles language plpgsql stable security definer
set search_path = public as $$
declare p public.perfiles;
begin
  p := public._yo();
  if p.rol <> 'admin' then
    raise exception 'No tenés permisos para realizar esta acción.' using errcode = '42501';
  end if;
  return p;
end $$;

create or replace function public._log(p_entidad text, p_id text, p_accion text, p_detalle jsonb default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_nombre text;
begin
  select nombre into v_nombre from public.perfiles where id = auth.uid();
  insert into public.auditoria (usuario_id, usuario_nombre, entidad, entidad_id, accion, detalle)
  values (auth.uid(), coalesce(v_nombre, 'sistema'), p_entidad, p_id, p_accion, p_detalle);
end $$;

-- Diferencias entre dos versiones de un registro (para auditoría)
create or replace function public._diff(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(k, jsonb_build_object('antes', a -> k, 'despues', b -> k)), '{}'::jsonb)
  from jsonb_object_keys(b) k
  where k not in ('actualizado_en', 'actualizado_por', 'nombre_norm', 'creado_en', 'creado_por')
    and (a -> k) is distinct from (b -> k)
$$;

create or replace function public._zona_valida(z text)
returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  if z is null or btrim(z) = '' then return null; end if;
  select nombre into v from public.zonas where public.norm_txt(nombre) = public.norm_txt(z);
  if v is null then
    raise exception 'La zona "%" no existe. Zonas válidas: %', z,
      (select string_agg(nombre, ', ' order by orden) from public.zonas);
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------------
--  Sesión
-- ---------------------------------------------------------------------

create or replace function public.mi_perfil()
returns jsonb language plpgsql security definer set search_path = public as $$
declare p public.perfiles;
begin
  p := public._yo();
  return jsonb_build_object('id', p.id, 'usuario', p.usuario, 'nombre', p.nombre, 'rol', p.rol);
end $$;

create or replace function public.cambiar_mi_password(p_actual text, p_nueva text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare p public.perfiles; v_hash text;
begin
  p := public._yo();
  select encrypted_password into v_hash from auth.users where id = p.id;
  if v_hash is null or extensions.crypt(coalesce(p_actual, ''), v_hash) <> v_hash then
    raise exception 'La contraseña actual no es correcta.';
  end if;
  if length(coalesce(p_nueva, '')) < 8 then
    raise exception 'La nueva contraseña debe tener al menos 8 caracteres.';
  end if;
  update auth.users set encrypted_password = extensions.crypt(p_nueva, extensions.gen_salt('bf')),
         updated_at = now() where id = p.id;
  perform public._log('usuario', p.id::text, 'cambió su contraseña');
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
--  Panel principal
-- ---------------------------------------------------------------------

create or replace function public.dashboard()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_hoy date := public.hoy_ar(); r jsonb;
begin
  perform public._yo();
  select jsonb_build_object(
    'hoy', v_hoy,
    'clientes_activos', (select count(*) from clientes where activo),
    'clientes_sin_chofer', (select count(*) from clientes where activo and coalesce(btrim(chofer), '') = ''),
    'choferes_padron', (select count(*) from choferes where activo),
    'colectas_hoy', (select count(*) from colectas where fecha = v_hoy and estado <> 'cancelada'),
    'clientes_hoy', (select count(*) from colecta_items i join colectas c on c.id = i.colecta_id
                      where c.fecha = v_hoy and c.estado <> 'cancelada'),
    'choferes_hoy', (select count(distinct lower(btrim(i.chofer))) from colecta_items i
                      join colectas c on c.id = i.colecta_id
                      where c.fecha = v_hoy and c.estado <> 'cancelada' and coalesce(btrim(i.chofer), '') <> ''),
    'realizadas', (select count(*) from colectas where estado = 'realizada'),
    'pendientes', (select count(*) from colectas where estado in ('programada', 'en_proceso')),
    'en_proceso', (select count(*) from colectas where estado = 'en_proceso'),
    'canceladas', (select count(*) from colectas where estado = 'cancelada'),
    'por_estado_hoy', (select coalesce(jsonb_object_agg(estado, n), '{}'::jsonb)
                       from (select estado, count(*) n from colectas where fecha = v_hoy group by estado) s),
    'ultimas', (select coalesce(jsonb_agg(x order by x.creado_en desc), '[]'::jsonb) from (
                  select c.id, c.numero, public._codigo(c.numero) codigo, c.fecha, c.estado, c.creado_en,
                         c.creado_por_nombre,
                         (select count(*) from colecta_items i where i.colecta_id = c.id) cant_clientes
                  from colectas c order by c.creado_en desc limit 8) x)
  ) into r;
  return r;
end $$;

-- ---------------------------------------------------------------------
--  Zonas
-- ---------------------------------------------------------------------

create or replace function public.listar_zonas()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._yo();
  return (select coalesce(jsonb_agg(nombre order by orden, nombre), '[]'::jsonb) from zonas);
end $$;

create or replace function public.agregar_zona(p_nombre text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v text := btrim(coalesce(p_nombre, ''));
begin
  perform public._admin();
  if v = '' then raise exception 'Escribí el nombre de la zona.'; end if;
  if exists (select 1 from zonas where norm_txt(nombre) = norm_txt(v)) then
    raise exception 'La zona "%" ya existe.', v;
  end if;
  insert into zonas (nombre, orden) values (v, (select coalesce(max(orden), 0) + 1 from zonas));
  perform public._log('zona', v, 'creó zona');
  return public.listar_zonas();
end $$;

-- ---------------------------------------------------------------------
--  Clientes
-- ---------------------------------------------------------------------

create or replace function public.listar_clientes(
  p_buscar text default null, p_zona text default null, p_chofer text default null,
  p_estado text default 'activos', p_limite int default 50, p_offset int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_b text := norm_txt(p_buscar); v_ch text := norm_txt(p_chofer); r jsonb;
begin
  perform public._yo();
  with f as (
    select c.* from clientes c
    where (coalesce(p_estado, 'activos') = 'todos'
           or (coalesce(p_estado, 'activos') = 'activos' and c.activo)
           or (p_estado = 'inactivos' and not c.activo))
      and (v_b = '' or c.nombre_norm like '%' || v_b || '%'
           or norm_txt(c.razon_social) like '%' || v_b || '%'
           or norm_txt(c.domicilio) like '%' || v_b || '%')
      and (coalesce(p_zona, '') = ''
           or (p_zona = '__sin' and c.zona is null)
           or c.zona = p_zona)
      and (coalesce(p_chofer, '') = ''
           or (p_chofer = '__sin' and coalesce(btrim(c.chofer), '') = '')
           or (p_chofer <> '__sin' and norm_txt(c.chofer) like '%' || v_ch || '%'))
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'filas', coalesce((select jsonb_agg(to_jsonb(x) - 'nombre_norm' order by x.nombre_norm)
                       from (select * from f order by nombre_norm
                             limit least(greatest(coalesce(p_limite, 50), 1), 5000)
                             offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.guardar_cliente(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  u public.perfiles; v_id bigint := (p ->> 'id')::bigint;
  v_nombre text := public._t(p, 'nombre'); v_zona text; v_old jsonb; v_new jsonb; v_dup text;
begin
  u := public._yo();  -- administrador y Operaciones
  if v_nombre is null then raise exception 'El nombre del cliente es obligatorio.'; end if;
  if length(v_nombre) > 150 then raise exception 'El nombre del cliente es demasiado largo.'; end if;
  if public._t(p, 'domicilio') is null then raise exception 'El domicilio es obligatorio.'; end if;
  -- se aceptan varios emails separados por coma o punto y coma
  if exists (select 1 from regexp_split_to_table(coalesce(public._t(p, 'email'), ''), '[,;[:space:]]+') x
              where x <> '' and x !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    raise exception 'El email "%" no es válido.', public._t(p, 'email');
  end if;
  v_zona := public._zona_valida(public._t(p, 'zona'));
  select nombre into v_dup from clientes
   where nombre_norm = norm_txt(v_nombre) and (v_id is null or id <> v_id);
  if v_dup is not null then
    raise exception 'Ya existe un cliente con el nombre "%".', v_dup;
  end if;

  if v_id is null then
    insert into clientes (nombre, razon_social, cuit, telefono, email, domicilio, referencia, localidad,
                          provincia, codigo_postal, zona, chofer, horario, dias_colecta, horario_corte,
                          observaciones, creado_por, actualizado_por)
    values (v_nombre, _t(p, 'razon_social'), _t(p, 'cuit'), _t(p, 'telefono'), _t(p, 'email'),
            _t(p, 'domicilio'), _t(p, 'referencia'), _t(p, 'localidad'), _t(p, 'provincia'),
            _t(p, 'codigo_postal'), v_zona, _t(p, 'chofer'), _t(p, 'horario'), _t(p, 'dias_colecta'),
            _t(p, 'horario_corte'), _t(p, 'observaciones'), u.id, u.id)
    returning id into v_id;
    perform public._log('cliente', v_id::text, 'creó cliente', jsonb_build_object('nombre', v_nombre));
  else
    select to_jsonb(c) into v_old from clientes c where id = v_id;
    if v_old is null then raise exception 'El cliente no existe.'; end if;
    update clientes set
      nombre = v_nombre, razon_social = _t(p, 'razon_social'), cuit = _t(p, 'cuit'),
      telefono = _t(p, 'telefono'), email = _t(p, 'email'), domicilio = _t(p, 'domicilio'),
      referencia = _t(p, 'referencia'), localidad = _t(p, 'localidad'), provincia = _t(p, 'provincia'),
      codigo_postal = _t(p, 'codigo_postal'), zona = v_zona, chofer = _t(p, 'chofer'),
      horario = _t(p, 'horario'), dias_colecta = _t(p, 'dias_colecta'),
      horario_corte = _t(p, 'horario_corte'), observaciones = _t(p, 'observaciones'),
      actualizado_en = now(), actualizado_por = u.id
    where id = v_id;
    select to_jsonb(c) into v_new from clientes c where id = v_id;
    perform public._log('cliente', v_id::text, 'editó cliente',
      jsonb_build_object('nombre', v_nombre, 'cambios', public._diff(v_old, v_new)));
  end if;
  return (select to_jsonb(c) - 'nombre_norm' from clientes c where id = v_id);
end $$;

create or replace function public.cambiar_activo_cliente(p_id bigint, p_activo boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; v_nombre text;
begin
  u := public._admin();
  update clientes set activo = p_activo, actualizado_en = now(), actualizado_por = u.id
   where id = p_id returning nombre into v_nombre;
  if v_nombre is null then raise exception 'El cliente no existe.'; end if;
  perform public._log('cliente', p_id::text, case when p_activo then 'reactivó cliente' else 'desactivó cliente' end,
                      jsonb_build_object('nombre', v_nombre));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.eliminar_cliente(p_id bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_nombre text;
begin
  perform public._admin();
  select nombre into v_nombre from clientes where id = p_id;
  if v_nombre is null then raise exception 'El cliente no existe.'; end if;
  if exists (select 1 from colecta_items where cliente_id = p_id) then
    raise exception '"%" ya figura en colectas. Para no perder historial, desactivalo en lugar de eliminarlo.', v_nombre;
  end if;
  delete from clientes where id = p_id;
  perform public._log('cliente', p_id::text, 'eliminó cliente', jsonb_build_object('nombre', v_nombre));
  return jsonb_build_object('ok', true);
end $$;

-- Importación masiva. p_filas: [{fila, accion: crear|actualizar|completar, id?, datos:{...}}]
--  crear      -> alta de cliente nuevo
--  actualizar -> sobrescribe los campos que vienen con dato (confirmado por el usuario)
--  completar  -> sólo completa campos que hoy están vacíos
create or replace function public.importar_clientes(p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  u public.perfiles; x jsonb; d jsonb; v_acc text; v_id bigint; v_fila text;
  n_c int := 0; n_a int := 0; v_old jsonb; v_new jsonb; v_zona text; k text;
  campos text[] := array['razon_social','cuit','telefono','email','domicilio','referencia','localidad',
                         'provincia','codigo_postal','zona','chofer','horario','dias_colecta',
                         'horario_corte','observaciones'];
begin
  u := public._admin();
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay filas para importar.';
  end if;
  if jsonb_array_length(p_filas) > 5000 then
    raise exception 'Máximo 5000 filas por importación.';
  end if;
  for x in select * from jsonb_array_elements(p_filas) loop
    v_acc := x ->> 'accion'; d := coalesce(x -> 'datos', '{}'::jsonb); v_fila := coalesce(x ->> 'fila', '?');
    begin
      v_zona := public._zona_valida(public._t(d, 'zona'));
    exception when others then
      raise exception 'Fila %: %', v_fila, sqlerrm;
    end;
    if v_acc = 'crear' then
      if public._t(d, 'nombre') is null then raise exception 'Fila %: falta el nombre del cliente.', v_fila; end if;
      if public._t(d, 'domicilio') is null then raise exception 'Fila %: falta el domicilio.', v_fila; end if;
      if exists (select 1 from clientes where nombre_norm = norm_txt(d ->> 'nombre')) then
        raise exception 'Fila %: el cliente "%" ya existe.', v_fila, d ->> 'nombre';
      end if;
      insert into clientes (nombre, razon_social, cuit, telefono, email, domicilio, referencia, localidad,
                            provincia, codigo_postal, zona, chofer, horario, dias_colecta, horario_corte,
                            observaciones, creado_por, actualizado_por)
      values (_t(d, 'nombre'), _t(d, 'razon_social'), _t(d, 'cuit'), _t(d, 'telefono'), _t(d, 'email'),
              _t(d, 'domicilio'), _t(d, 'referencia'), _t(d, 'localidad'), _t(d, 'provincia'),
              _t(d, 'codigo_postal'), v_zona, _t(d, 'chofer'), _t(d, 'horario'), _t(d, 'dias_colecta'),
              _t(d, 'horario_corte'), _t(d, 'observaciones'), u.id, u.id);
      n_c := n_c + 1;
    elsif v_acc in ('actualizar', 'completar') then
      v_id := (x ->> 'id')::bigint;
      select to_jsonb(c) into v_old from clientes c where id = v_id;
      if v_old is null then raise exception 'Fila %: el cliente a actualizar no existe.', v_fila; end if;
      if v_zona is not null then d := jsonb_set(d, '{zona}', to_jsonb(v_zona)); end if;
      foreach k in array campos loop
        if public._t(d, k) is not null and (v_acc = 'actualizar' or public._t(v_old, k) is null) then
          execute format('update public.clientes set %I = $1 where id = $2', k) using public._t(d, k), v_id;
        end if;
      end loop;
      select to_jsonb(c) into v_new from clientes c where id = v_id;
      if public._diff(v_old, v_new) <> '{}'::jsonb then
        update clientes set actualizado_en = now(), actualizado_por = u.id where id = v_id;
        n_a := n_a + 1;
      end if;
    elsif v_acc = 'omitir' then
      null;
    else
      raise exception 'Fila %: acción "%" no válida.', v_fila, v_acc;
    end if;
  end loop;
  perform public._log('cliente', null, 'importó clientes desde Excel',
                      jsonb_build_object('creados', n_c, 'actualizados', n_a));
  return jsonb_build_object('creados', n_c, 'actualizados', n_a);
end $$;

-- ---------------------------------------------------------------------
--  Choferes (padrón)
-- ---------------------------------------------------------------------

create or replace function public.listar_choferes(
  p_buscar text default null, p_estado text default 'activos', p_limite int default 50, p_offset int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_b text := norm_txt(p_buscar); r jsonb;
begin
  perform public._yo();
  with f as (
    select ch.* from choferes ch
    where (coalesce(p_estado, 'activos') = 'todos'
           or (coalesce(p_estado, 'activos') = 'activos' and ch.activo)
           or (p_estado = 'inactivos' and not ch.activo))
      and (v_b = '' or ch.nombre_norm like '%' || v_b || '%'
           or norm_txt(ch.usuario) like '%' || v_b || '%'
           or norm_txt(ch.prestador) like '%' || v_b || '%'
           or norm_txt(ch.vehiculo) like '%' || v_b || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'filas', coalesce((select jsonb_agg(to_jsonb(x) - 'nombre_norm' order by x.nombre_norm)
                       from (select * from f order by nombre_norm
                             limit least(greatest(coalesce(p_limite, 50), 1), 5000)
                             offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

-- Nombres sugeridos para el campo "Chofer": padrón + lo que ya se usa en clientes
create or replace function public.sugerencias_choferes()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._yo();
  return (select coalesce(jsonb_agg(n order by n), '[]'::jsonb) from (
            select distinct btrim(chofer) n from clientes where coalesce(btrim(chofer), '') <> ''
            union
            select distinct nombre from choferes where activo) s);
end $$;

-- Choferes que hoy tienen clientes asignados, con la cantidad (para filtrar)
create or replace function public.choferes_asignados()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._yo();
  return (select coalesce(jsonb_agg(jsonb_build_object('chofer', n, 'clientes', c) order by lower(n)), '[]'::jsonb) from (
            select min(btrim(chofer)) n, count(*) c from clientes
             where activo and coalesce(btrim(chofer), '') <> '' group by lower(btrim(chofer))) s);
end $$;

create or replace function public.guardar_chofer(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; v_id bigint := (p ->> 'id')::bigint; v_nombre text := public._t(p, 'nombre');
begin
  u := public._yo();  -- administrador y Operaciones
  if v_nombre is null then raise exception 'El nombre del chofer es obligatorio.'; end if;
  if v_id is null then
    insert into choferes (usuario, nombre, cuil, telefono, modalidad, prestador, vehiculo, actualizado_por)
    values (_t(p, 'usuario'), v_nombre, _t(p, 'cuil'), _t(p, 'telefono'), _t(p, 'modalidad'),
            _t(p, 'prestador'), _t(p, 'vehiculo'), u.id)
    returning id into v_id;
    perform public._log('chofer', v_id::text, 'creó chofer', jsonb_build_object('nombre', v_nombre));
  else
    update choferes set usuario = _t(p, 'usuario'), nombre = v_nombre, cuil = _t(p, 'cuil'),
           telefono = _t(p, 'telefono'), modalidad = _t(p, 'modalidad'), prestador = _t(p, 'prestador'),
           vehiculo = _t(p, 'vehiculo'), actualizado_en = now(), actualizado_por = u.id
     where id = v_id;
    if not found then raise exception 'El chofer no existe.'; end if;
    perform public._log('chofer', v_id::text, 'editó chofer', jsonb_build_object('nombre', v_nombre));
  end if;
  return (select to_jsonb(c) - 'nombre_norm' from choferes c where id = v_id);
end $$;

create or replace function public.cambiar_activo_chofer(p_id bigint, p_activo boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; v_nombre text;
begin
  u := public._admin();
  update choferes set activo = p_activo, actualizado_en = now(), actualizado_por = u.id
   where id = p_id returning nombre into v_nombre;
  if v_nombre is null then raise exception 'El chofer no existe.'; end if;
  perform public._log('chofer', p_id::text, case when p_activo then 'reactivó chofer' else 'desactivó chofer' end,
                      jsonb_build_object('nombre', v_nombre));
  return jsonb_build_object('ok', true);
end $$;

-- Importa el Excel de choferes de Entregar. Actualiza por ID de Entregar (id_externo).
create or replace function public.importar_choferes(p_filas jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; x jsonb; n_c int := 0; n_a int := 0; v_ext bigint;
begin
  u := public._admin();
  if jsonb_typeof(p_filas) <> 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'No hay filas para importar.';
  end if;
  for x in select * from jsonb_array_elements(p_filas) loop
    if public._t(x, 'nombre') is null then continue; end if;
    v_ext := nullif(regexp_replace(coalesce(x ->> 'id_externo', ''), '\D', '', 'g'), '')::bigint;
    if v_ext is not null and exists (select 1 from choferes where id_externo = v_ext) then
      update choferes set usuario = coalesce(_t(x, 'usuario'), usuario), nombre = _t(x, 'nombre'),
             cuil = coalesce(_t(x, 'cuil'), cuil), telefono = coalesce(_t(x, 'telefono'), telefono),
             modalidad = coalesce(_t(x, 'modalidad'), modalidad), prestador = coalesce(_t(x, 'prestador'), prestador),
             vehiculo = coalesce(_t(x, 'vehiculo'), vehiculo), actualizado_en = now(), actualizado_por = u.id
       where id_externo = v_ext;
      n_a := n_a + 1;
    elsif v_ext is null and exists (select 1 from choferes where nombre_norm = norm_txt(x ->> 'nombre')) then
      n_a := n_a;  -- ya existe con el mismo nombre y sin ID: no se duplica
    else
      insert into choferes (id_externo, usuario, nombre, cuil, telefono, modalidad, prestador, vehiculo, actualizado_por)
      values (v_ext, _t(x, 'usuario'), _t(x, 'nombre'), _t(x, 'cuil'), _t(x, 'telefono'),
              _t(x, 'modalidad'), _t(x, 'prestador'), _t(x, 'vehiculo'), u.id);
      n_c := n_c + 1;
    end if;
  end loop;
  perform public._log('chofer', null, 'importó choferes desde Excel',
                      jsonb_build_object('creados', n_c, 'actualizados', n_a));
  return jsonb_build_object('creados', n_c, 'actualizados', n_a);
end $$;

-- ---------------------------------------------------------------------
--  Colectas
-- ---------------------------------------------------------------------

-- p_items: [{cliente_id, chofer, horario, observaciones}] en el orden deseado
create or replace function public.crear_colecta(p_fecha date, p_observaciones text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; v_id uuid; v_num bigint; v_n int; v_ins int; v_dup text;
begin
  u := public._yo();
  if p_fecha is null then raise exception 'Elegí la fecha de la colecta.'; end if;
  if p_fecha < public.hoy_ar() - 365 or p_fecha > public.hoy_ar() + 365 then
    raise exception 'La fecha % no es válida.', to_char(p_fecha, 'DD/MM/YYYY');
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agregá al menos un cliente a la colecta.';
  end if;
  v_n := jsonb_array_length(p_items);
  select c.nombre into v_dup
    from jsonb_array_elements(p_items) e join clientes c on c.id = (e ->> 'cliente_id')::bigint
   group by c.id, c.nombre having count(*) > 1 limit 1;
  if v_dup is not null then raise exception 'El cliente "%" está repetido en la colecta.', v_dup; end if;

  insert into colectas (fecha, observaciones, creado_por, creado_por_nombre, actualizado_por, actualizado_por_nombre)
  values (p_fecha, nullif(btrim(coalesce(p_observaciones, '')), ''), u.id, u.nombre, u.id, u.nombre)
  returning id, numero into v_id, v_num;

  insert into colecta_items (colecta_id, orden, cliente_id, cliente, chofer, domicilio, zona, horario, observaciones)
  select v_id, e.n, c.id, c.nombre,
         case when e.x ? 'chofer' then public._t(e.x, 'chofer') else c.chofer end,
         c.domicilio, c.zona,
         case when e.x ? 'horario' then public._t(e.x, 'horario') else c.horario end,
         case when e.x ? 'observaciones' then public._t(e.x, 'observaciones') else c.observaciones end
    from jsonb_array_elements(p_items) with ordinality e(x, n)
    join clientes c on c.id = (e.x ->> 'cliente_id')::bigint and c.activo;
  get diagnostics v_ins = row_count;
  if v_ins <> v_n then
    raise exception 'Uno o más clientes seleccionados ya no existen o fueron desactivados. Revisá la lista.';
  end if;

  insert into colecta_eventos (colecta_id, tipo, estado_nuevo, detalle, usuario_id, usuario_nombre)
  values (v_id, 'creada', 'programada', v_n || ' cliente(s)', u.id, u.nombre);
  perform public._log('colecta', v_id::text, 'creó colecta',
                      jsonb_build_object('codigo', public._codigo(v_num), 'fecha', p_fecha, 'clientes', v_n));
  return jsonb_build_object('id', v_id, 'numero', v_num, 'codigo', public._codigo(v_num));
end $$;

-- Edición (sólo administrador). Ítems existentes conservan su copia histórica de
-- domicilio/zona; sólo cambian chofer, horario y observaciones. Ítems nuevos se copian ahora.
create or replace function public.editar_colecta(p_id uuid, p_fecha date, p_observaciones text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; c public.colectas; v_ids bigint[]; n_del int; n_new int := 0; e record; v_cli public.clientes;
begin
  u := public._admin();
  select * into c from colectas where id = p_id for update;
  if c.id is null then raise exception 'La colecta no existe.'; end if;
  if p_fecha is null then raise exception 'Elegí la fecha de la colecta.'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La colecta debe tener al menos un cliente.';
  end if;
  if exists (select (x ->> 'cliente_id') from jsonb_array_elements(p_items) x
              where x ->> 'cliente_id' is not null group by 1 having count(*) > 1) then
    raise exception 'Hay clientes repetidos en la colecta.';
  end if;

  select coalesce(array_agg((x ->> 'item_id')::bigint), '{}') into v_ids
    from jsonb_array_elements(p_items) x where x ->> 'item_id' is not null;
  delete from colecta_items where colecta_id = p_id and not (id = any (v_ids));
  get diagnostics n_del = row_count;

  for e in select x, n from jsonb_array_elements(p_items) with ordinality t(x, n) loop
    if e.x ->> 'item_id' is not null then
      update colecta_items set orden = e.n, chofer = public._t(e.x, 'chofer'),
             horario = public._t(e.x, 'horario'), observaciones = public._t(e.x, 'observaciones')
       where id = (e.x ->> 'item_id')::bigint and colecta_id = p_id;
      if not found then raise exception 'Un ítem de la colecta no es válido. Recargá la página.'; end if;
    else
      select * into v_cli from clientes where id = (e.x ->> 'cliente_id')::bigint and activo;
      if v_cli.id is null then raise exception 'Un cliente agregado no existe o está desactivado.'; end if;
      if exists (select 1 from colecta_items where colecta_id = p_id and cliente_id = v_cli.id) then
        raise exception 'El cliente "%" ya está en la colecta.', v_cli.nombre;
      end if;
      insert into colecta_items (colecta_id, orden, cliente_id, cliente, chofer, domicilio, zona, horario, observaciones)
      values (p_id, e.n, v_cli.id, v_cli.nombre,
              case when e.x ? 'chofer' then public._t(e.x, 'chofer') else v_cli.chofer end,
              v_cli.domicilio, v_cli.zona,
              case when e.x ? 'horario' then public._t(e.x, 'horario') else v_cli.horario end,
              case when e.x ? 'observaciones' then public._t(e.x, 'observaciones') else v_cli.observaciones end);
      n_new := n_new + 1;
    end if;
  end loop;

  update colectas set fecha = p_fecha, observaciones = nullif(btrim(coalesce(p_observaciones, '')), ''),
         actualizado_en = now(), actualizado_por = u.id, actualizado_por_nombre = u.nombre
   where id = p_id;
  insert into colecta_eventos (colecta_id, tipo, detalle, usuario_id, usuario_nombre)
  values (p_id, 'editada',
          concat_ws(' · ',
            case when p_fecha <> c.fecha then 'fecha ' || to_char(c.fecha, 'DD/MM') || ' → ' || to_char(p_fecha, 'DD/MM') end,
            case when n_new > 0 then n_new || ' cliente(s) agregado(s)' end,
            case when n_del > 0 then n_del || ' cliente(s) quitado(s)' end,
            'datos de la planilla actualizados'),
          u.id, u.nombre);
  perform public._log('colecta', p_id::text, 'editó colecta',
                      jsonb_build_object('codigo', public._codigo(c.numero), 'agregados', n_new, 'quitados', n_del));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.cambiar_estado_colecta(p_id uuid, p_estado text, p_nota text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; c public.colectas;
begin
  u := public._yo();
  if p_estado not in ('programada', 'en_proceso', 'realizada', 'cancelada') then
    raise exception 'Estado no válido.';
  end if;
  select * into c from colectas where id = p_id for update;
  if c.id is null then raise exception 'La colecta no existe.'; end if;
  if c.estado = p_estado then raise exception 'La colecta ya está en ese estado.'; end if;
  update colectas set estado = p_estado, actualizado_en = now(), actualizado_por = u.id,
         actualizado_por_nombre = u.nombre where id = p_id;
  insert into colecta_eventos (colecta_id, tipo, estado_anterior, estado_nuevo, detalle, usuario_id, usuario_nombre)
  values (p_id, 'estado', c.estado, p_estado, nullif(btrim(coalesce(p_nota, '')), ''), u.id, u.nombre);
  perform public._log('colecta', p_id::text, 'cambió estado',
                      jsonb_build_object('codigo', public._codigo(c.numero), 'de', c.estado, 'a', p_estado));
  return jsonb_build_object('ok', true, 'estado', p_estado);
end $$;

-- Filtro común para historial y reportes
create or replace function public._colectas_filtradas(
  p_desde date, p_hasta date, p_cliente text, p_chofer text, p_zona text,
  p_estado text, p_creador uuid, p_numero text)
returns setof public.colectas language sql stable security definer set search_path = public as $$
  select c.* from colectas c
  where (p_desde is null or c.fecha >= p_desde)
    and (p_hasta is null or c.fecha <= p_hasta)
    and (coalesce(p_estado, '') = '' or c.estado = p_estado
         or (p_estado = 'pendientes' and c.estado in ('programada', 'en_proceso')))
    and (p_creador is null or c.creado_por = p_creador)
    and (coalesce(norm_txt(p_numero), '') = ''
         or c.numero::text = ltrim(regexp_replace(p_numero, '\D', '', 'g'), '0'))
    and (coalesce(norm_txt(p_cliente), '') = '' or exists (
          select 1 from colecta_items i where i.colecta_id = c.id
             and norm_txt(i.cliente) like '%' || norm_txt(p_cliente) || '%'))
    and (coalesce(norm_txt(p_chofer), '') = '' or exists (
          select 1 from colecta_items i where i.colecta_id = c.id
             and norm_txt(i.chofer) like '%' || norm_txt(p_chofer) || '%'))
    and (coalesce(p_zona, '') = '' or exists (
          select 1 from colecta_items i where i.colecta_id = c.id and i.zona = p_zona))
$$;

create or replace function public.listar_colectas(
  p_desde date default null, p_hasta date default null, p_cliente text default null,
  p_chofer text default null, p_zona text default null, p_estado text default null,
  p_creador uuid default null, p_numero text default null,
  p_limite int default 50, p_offset int default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._yo();
  with f as (select * from public._colectas_filtradas(p_desde, p_hasta, p_cliente, p_chofer, p_zona,
                                                      p_estado, p_creador, p_numero))
  select jsonb_build_object(
    'total', (select count(*) from f),
    'filas', coalesce((select jsonb_agg(x order by x.fecha desc, x.numero desc) from (
        select f.id, f.numero, public._codigo(f.numero) codigo, f.fecha, f.estado, f.observaciones,
               f.creado_en, f.creado_por_nombre, f.actualizado_en, f.actualizado_por_nombre,
               (select count(*) from colecta_items i where i.colecta_id = f.id) cant_clientes,
               (select string_agg(distinct i.chofer, ', ') from colecta_items i
                 where i.colecta_id = f.id and coalesce(i.chofer, '') <> '') choferes,
               (select string_agg(distinct i.zona, ', ') from colecta_items i
                 where i.colecta_id = f.id and i.zona is not null) zonas,
               (select string_agg(i.cliente, ', ' order by i.orden) from
                  (select * from colecta_items i2 where i2.colecta_id = f.id order by orden limit 4) i) clientes_muestra
        from f order by f.fecha desc, f.numero desc
        limit least(greatest(coalesce(p_limite, 50), 1), 500)
        offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public._colecta_json(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object(
           'codigo', public._codigo(c.numero),
           'items', coalesce((select jsonb_agg(to_jsonb(i) order by i.orden, i.id)
                              from colecta_items i where i.colecta_id = c.id), '[]'::jsonb))
  from colectas c where c.id = p_id
$$;

create or replace function public.obtener_colecta(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._yo();
  r := public._colecta_json(p_id);
  if r is null then raise exception 'La colecta no existe.'; end if;
  return r || jsonb_build_object('eventos',
    coalesce((select jsonb_agg(to_jsonb(e) order by e.fecha, e.id) from colecta_eventos e
              where e.colecta_id = p_id), '[]'::jsonb));
end $$;

create or replace function public.colectas_reporte(
  p_desde date default null, p_hasta date default null, p_cliente text default null,
  p_chofer text default null, p_zona text default null, p_estado text default null,
  p_creador uuid default null, p_numero text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform public._yo();
  select count(*) into n from public._colectas_filtradas(p_desde, p_hasta, p_cliente, p_chofer, p_zona,
                                                        p_estado, p_creador, p_numero);
  if n > 500 then
    raise exception 'El reporte tiene % colectas. Acotá los filtros (máximo 500).', n;
  end if;
  return coalesce((select jsonb_agg(public._colecta_json(f.id) order by f.fecha, f.numero)
                   from public._colectas_filtradas(p_desde, p_hasta, p_cliente, p_chofer, p_zona,
                                                   p_estado, p_creador, p_numero) f), '[]'::jsonb);
end $$;

-- Personas que crearon colectas (para filtrar el historial)
create or replace function public.listar_creadores()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._yo();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre)
                   from perfiles p where exists (select 1 from colectas c where c.creado_por = p.id)), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
--  Usuarios (sólo administrador)
-- ---------------------------------------------------------------------

create or replace function public._email_de(p_usuario text)
returns text language sql immutable as $$
  select lower(btrim(p_usuario)) || '@colectas.local'
$$;

create or replace function public._crear_auth_usuario(p_usuario text, p_password text, p_nombre text)
returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid := gen_random_uuid(); v_email text := public._email_de(p_usuario);
begin
  if p_usuario !~ '^[a-z0-9._-]{3,30}$' then
    raise exception 'El usuario debe tener entre 3 y 30 caracteres: letras minúsculas, números, punto, guion o guion bajo (sin espacios).';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'La contraseña debe tener al menos 8 caracteres.';
  end if;
  if exists (select 1 from auth.users where email = v_email) or exists (select 1 from perfiles where usuario = p_usuario) then
    raise exception 'El usuario "%" ya existe.', p_usuario;
  end if;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('nombre', p_nombre, 'usuario', p_usuario), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', now(), now(), now());
  return v_id;
end $$;

create or replace function public.listar_usuarios()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._admin();
  return coalesce((select jsonb_agg(jsonb_build_object(
            'id', p.id, 'usuario', p.usuario, 'nombre', p.nombre, 'rol', p.rol, 'activo', p.activo,
            'creado_en', p.creado_en, 'ultimo_ingreso', u.last_sign_in_at) order by p.activo desc, p.nombre)
          from perfiles p left join auth.users u on u.id = p.id), '[]'::jsonb);
end $$;

create or replace function public.crear_usuario(p_usuario text, p_nombre text, p_password text, p_rol text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; v_id uuid; v_usr text := lower(btrim(coalesce(p_usuario, '')));
begin
  u := public._admin();
  if btrim(coalesce(p_nombre, '')) = '' then raise exception 'Escribí el nombre de la persona.'; end if;
  if p_rol not in ('admin', 'operaciones') then raise exception 'Perfil no válido.'; end if;
  v_id := public._crear_auth_usuario(v_usr, p_password, btrim(p_nombre));
  insert into perfiles (id, usuario, nombre, rol, creado_por) values (v_id, v_usr, btrim(p_nombre), p_rol, u.id);
  perform public._log('usuario', v_id::text, 'creó usuario', jsonb_build_object('usuario', v_usr, 'rol', p_rol));
  return jsonb_build_object('id', v_id, 'usuario', v_usr);
end $$;

create or replace function public.actualizar_usuario(p_id uuid, p_nombre text, p_rol text, p_activo boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u public.perfiles; v_old public.perfiles;
begin
  u := public._admin();
  select * into v_old from perfiles where id = p_id;
  if v_old.id is null then raise exception 'El usuario no existe.'; end if;
  if btrim(coalesce(p_nombre, '')) = '' then raise exception 'Escribí el nombre de la persona.'; end if;
  if p_rol not in ('admin', 'operaciones') then raise exception 'Perfil no válido.'; end if;
  if p_id = u.id and (p_rol <> 'admin' or not p_activo) then
    raise exception 'No podés quitarte el perfil de administrador ni desactivar tu propio usuario.';
  end if;
  update perfiles set nombre = btrim(p_nombre), rol = p_rol, activo = p_activo, actualizado_en = now() where id = p_id;
  update auth.users set banned_until = case when p_activo then null else '2999-12-31'::timestamptz end,
         updated_at = now() where id = p_id;
  perform public._log('usuario', p_id::text, 'editó usuario',
    jsonb_build_object('usuario', v_old.usuario, 'rol', p_rol, 'activo', p_activo));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.cambiar_password_usuario(p_id uuid, p_password text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_usr text;
begin
  perform public._admin();
  select usuario into v_usr from perfiles where id = p_id;
  if v_usr is null then raise exception 'El usuario no existe.'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'La contraseña debe tener al menos 8 caracteres.'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         updated_at = now() where id = p_id;
  perform public._log('usuario', p_id::text, 'restableció contraseña', jsonb_build_object('usuario', v_usr));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
--  Actividad y respaldo (sólo administrador)
-- ---------------------------------------------------------------------

create or replace function public.listar_auditoria(p_limite int default 100, p_offset int default 0, p_entidad text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._admin();
  return jsonb_build_object(
    'total', (select count(*) from auditoria where coalesce(p_entidad, '') = '' or entidad = p_entidad),
    'filas', coalesce((select jsonb_agg(to_jsonb(a) order by a.fecha desc, a.id desc) from (
       select * from auditoria where coalesce(p_entidad, '') = '' or entidad = p_entidad
       order by fecha desc, id desc limit least(greatest(coalesce(p_limite, 100), 1), 1000)
       offset greatest(coalesce(p_offset, 0), 0)) a), '[]'::jsonb));
end $$;

create or replace function public.respaldo_completo()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._admin();
  perform public._log('sistema', null, 'descargó respaldo completo');
  return jsonb_build_object(
    'generado', now(),
    'zonas',           (select coalesce(jsonb_agg(to_jsonb(z) order by z.orden), '[]') from zonas z),
    'clientes',        (select coalesce(jsonb_agg(to_jsonb(c) - 'nombre_norm' order by c.id), '[]') from clientes c),
    'choferes',        (select coalesce(jsonb_agg(to_jsonb(c) - 'nombre_norm' order by c.id), '[]') from choferes c),
    'colectas',        (select coalesce(jsonb_agg(to_jsonb(c) order by c.numero), '[]') from colectas c),
    'colecta_items',   (select coalesce(jsonb_agg(to_jsonb(i) order by i.id), '[]') from colecta_items i),
    'colecta_eventos', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]') from colecta_eventos e),
    'usuarios',        (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'usuario', p.usuario,
                          'nombre', p.nombre, 'rol', p.rol, 'activo', p.activo) order by p.nombre), '[]') from perfiles p),
    'auditoria',       (select coalesce(jsonb_agg(to_jsonb(a) order by a.id), '[]') from auditoria a)
  );
end $$;

-- ---------------------------------------------------------------------
--  Primer administrador (se ejecuta UNA vez desde el SQL Editor)
-- ---------------------------------------------------------------------

create or replace function public.crear_primer_admin(p_usuario text, p_nombre text, p_password text)
returns text language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_usr text := lower(btrim(p_usuario));
begin
  if exists (select 1 from perfiles where rol = 'admin') then
    raise exception 'Ya existe un administrador. Creá los demás usuarios desde el sistema.';
  end if;
  v_id := public._crear_auth_usuario(v_usr, p_password, p_nombre);
  insert into perfiles (id, usuario, nombre, rol) values (v_id, v_usr, btrim(p_nombre), 'admin');
  return 'Administrador "' || v_usr || '" creado. Ya podés ingresar al sistema.';
end $$;

-- Configuración inicial desde la web: sólo funciona mientras no exista ningún administrador.
create or replace function public.hay_administrador()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfiles where rol = 'admin')
$$;

create or replace function public.configurar_primer_admin(p_usuario text, p_nombre text, p_password text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(724001);
  if exists (select 1 from perfiles where rol = 'admin') then
    raise exception 'El sistema ya tiene un administrador. Ingresá con tu usuario.';
  end if;
  if btrim(coalesce(p_nombre, '')) = '' then raise exception 'Escribí tu nombre.'; end if;
  perform public.crear_primer_admin(p_usuario, p_nombre, p_password);
  return jsonb_build_object('ok', true, 'usuario', lower(btrim(p_usuario)));
end $$;

-- Alternativa: vincular un usuario creado a mano en Authentication > Users
-- (email usuario@colectas.local, con "Auto Confirm User"). Se ejecuta desde el SQL Editor.
create or replace function public.vincular_usuario(p_usuario text, p_nombre text, p_rol text)
returns text language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_usr text := lower(btrim(p_usuario));
begin
  if p_rol not in ('admin', 'operaciones') then raise exception 'Perfil no válido (admin u operaciones).'; end if;
  select id into v_id from auth.users where email = public._email_de(v_usr);
  if v_id is null then raise exception 'No existe el usuario %@colectas.local en Authentication.', v_usr; end if;
  insert into perfiles (id, usuario, nombre, rol) values (v_id, v_usr, btrim(p_nombre), p_rol)
  on conflict (id) do update set nombre = excluded.nombre, rol = excluded.rol, activo = true;
  return 'Usuario "' || v_usr || '" vinculado con perfil ' || p_rol || '.';
end $$;

-- ---------------------------------------------------------------------
--  Permisos: la web (rol authenticated) sólo puede llamar a estas funciones
-- ---------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.mi_perfil(), public.cambiar_mi_password(text, text), public.dashboard(),
  public.listar_zonas(), public.agregar_zona(text),
  public.listar_clientes(text, text, text, text, int, int), public.guardar_cliente(jsonb),
  public.cambiar_activo_cliente(bigint, boolean), public.eliminar_cliente(bigint),
  public.importar_clientes(jsonb),
  public.listar_choferes(text, text, int, int), public.sugerencias_choferes(), public.choferes_asignados(),
  public.guardar_chofer(jsonb), public.cambiar_activo_chofer(bigint, boolean), public.importar_choferes(jsonb),
  public.crear_colecta(date, text, jsonb), public.editar_colecta(uuid, date, text, jsonb),
  public.cambiar_estado_colecta(uuid, text, text),
  public.listar_colectas(date, date, text, text, text, text, uuid, text, int, int),
  public.obtener_colecta(uuid), public.listar_creadores(),
  public.colectas_reporte(date, date, text, text, text, text, uuid, text),
  public.listar_usuarios(), public.crear_usuario(text, text, text, text),
  public.actualizar_usuario(uuid, text, text, boolean), public.cambiar_password_usuario(uuid, text),
  public.listar_auditoria(int, int, text), public.respaldo_completo()
to authenticated;

grant execute on function public.hay_administrador(), public.configurar_primer_admin(text, text, text) to anon, authenticated;

-- Funciones que se crean a futuro tampoco quedan expuestas por defecto
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

notify pgrst, 'reload schema';
