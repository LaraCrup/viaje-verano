-- Cámara descartable: una foto por cada día de viaje, sacada a ciegas y revelada al final.
--
-- La fila se crea en el momento del disparo (aunque no haya señal) con el lugar exacto
-- del GPS; el nombre del punto (place_label) se completa después, cuando hay wifi.
-- revealed_at se llena recién en la ceremonia de la última noche: hasta entonces la app
-- no muestra ninguna foto, ni la propia ni la de las demás.
create table public.camera_shots (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  member_id uuid not null references public.members (id),
  -- Día del viaje que consume del rollo (fecha local del lugar donde se disparó).
  date date not null,
  shot_at timestamptz not null,
  -- Zona horaria del lugar en el momento del disparo, para mostrar la hora de verdad.
  tz text not null default 'UTC',
  storage_path text not null,
  lat double precision,
  lon double precision,
  -- Nombre del punto resuelto con wifi ("Annette", "Piazza del Colosseo").
  place_label text check (place_label is null or length(place_label) <= 160),
  -- Ciudad de respaldo si no hay punto.
  place_id uuid references public.places (id),
  chapter_id uuid references public.chapters (id),
  revealed_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1
);

create index on public.camera_shots (trip_id, updated_at);
create index on public.camera_shots (trip_id, member_id, date);

create trigger a_sync_meta before insert or update on public.camera_shots
  for each row execute function private.tg_sync_meta();
create trigger z_activity_log after insert or update on public.camera_shots
  for each row execute function private.tg_activity_log();

alter table public.camera_shots enable row level security;
create policy "integrantes leen" on public.camera_shots for select to authenticated
  using (private.is_trip_member(trip_id));
-- Cada una solo puede sacar fotos a su nombre (si no, un bug se las anotaría a otra).
create policy "cada una saca las suyas" on public.camera_shots for insert to authenticated
  with check (private.is_trip_member(trip_id) and member_id = private.current_member_id(trip_id));
-- Editar sí es de todas: la ceremonia del final la puede ir pasando cualquiera.
create policy "integrantes editan" on public.camera_shots for update to authenticated
  using (private.is_trip_member(trip_id)) with check (private.is_trip_member(trip_id));

alter publication supabase_realtime add table public.camera_shots;
