-- =====================================================================
-- Cuentas con mail y contraseña
--
-- Cada persona tiene una cuenta de Supabase Auth (la crea quien administra, desde
-- Authentication → Users → Add user) y en cada viaje donde participa hay una fila
-- de members con su user_id. Qué viajes ve cada una = en cuáles tiene esa fila.
--
-- Los celulares que ya habían entrado con nombre + PIN (sesión anónima en
-- trip_sessions) siguen andando: el acceso acepta las dos cosas.
-- =====================================================================

alter table public.members add column user_id uuid references auth.users (id) on delete set null;
alter table public.members add constraint members_trip_user_key unique (trip_id, user_id);
create index members_user_id_idx on public.members (user_id);

create or replace function private.is_trip_member(p_trip_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.members m
    where m.user_id = (select auth.uid()) and m.trip_id = p_trip_id and m.deleted_at is null
  ) or exists (
    select 1 from public.trip_sessions s
    where s.auth_uid = (select auth.uid()) and s.trip_id = p_trip_id
  );
$$;

create or replace function private.current_member_id(p_trip_id uuid)
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select m.id from public.members m
     where m.user_id = (select auth.uid()) and m.trip_id = p_trip_id and m.deleted_at is null),
    (select s.member_id from public.trip_sessions s
     where s.auth_uid = (select auth.uid()) and s.trip_id = p_trip_id)
  );
$$;

-- Desde la app nadie puede cambiar a qué cuenta está vinculada una integrante
-- (si no, una podría quedarse con la fila de otra). Desde el SQL Editor sí.
create or replace function private.tg_keep_member_user()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    new.user_id := old.user_id;
  end if;
  return new;
end;
$$;

create trigger a_keep_user before update on public.members
  for each row execute function private.tg_keep_member_user();

-- Los viajes de quien está usando la app, con quién es en cada uno.
create or replace function public.my_trips()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'trip_id', t.id, 'member_id', x.member_id, 'slug', t.slug, 'name', t.name,
    'start_date', t.start_date, 'end_date', t.end_date
  ) order by t.start_date), '[]'::jsonb)
  from (
    select m.trip_id, m.id as member_id from public.members m
    where m.user_id = (select auth.uid()) and m.deleted_at is null
    union
    select s.trip_id, s.member_id from public.trip_sessions s
    where s.auth_uid = (select auth.uid())
      and not exists (select 1 from public.members m
                      where m.user_id = (select auth.uid()) and m.trip_id = s.trip_id and m.deleted_at is null)
  ) x
  join public.trips t on t.id = x.trip_id;
$$;

revoke all on function public.my_trips() from public, anon;
grant execute on function public.my_trips() to authenticated;

-- Sumar una cuenta a un viaje. SOLO desde el SQL Editor:
--   select add_to_trip('juli@viaje.app', 'viaje-2026', 'Juli');
-- Si en ese viaje ya hay una integrante con ese nombre, se le vincula la cuenta;
-- si no, se crea (con el color que se pase).
create or replace function public.add_to_trip(p_email text, p_slug text, p_name text, p_color text default '#c62e65', p_emoji text default null)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_trip uuid;
begin
  select id into v_user from auth.users where lower(email) = lower(p_email);
  if v_user is null then
    raise exception 'No hay una cuenta con el mail %. Creala en Authentication → Users.', p_email;
  end if;
  select id into v_trip from public.trips where slug = p_slug;
  if v_trip is null then
    raise exception 'No existe el viaje %', p_slug;
  end if;

  update public.members set user_id = null where trip_id = v_trip and user_id = v_user and name <> p_name;
  update public.members set user_id = v_user where trip_id = v_trip and name = p_name;
  if not found then
    insert into public.members (trip_id, name, color, emoji, user_id, sort)
    values (v_trip, p_name, p_color, p_emoji, v_user,
            coalesce((select max(sort) + 1 from public.members where trip_id = v_trip), 0));
  end if;
  return format('%s quedó en %s', p_name, p_slug);
end;
$$;

-- Sacar una cuenta de un viaje (la integrante y sus datos quedan; solo pierde el acceso).
create or replace function public.remove_from_trip(p_email text, p_slug text)
returns text
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.members m set user_id = null
  from public.trips t, auth.users u
  where t.slug = p_slug and m.trip_id = t.id and u.id = m.user_id and lower(u.email) = lower(p_email);
  return 'Listo';
end;
$$;

revoke all on function public.add_to_trip(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.remove_from_trip(text, text) from public, anon, authenticated;
