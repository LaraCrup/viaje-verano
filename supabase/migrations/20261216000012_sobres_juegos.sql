-- =====================================================================
-- V5: sobres del día, ruleta, juegos, qué comer y wishlist
-- =====================================================================

-- ---------------------------------------------------------------------
-- ¿Ya es la última noche? Se mira la fecha en la ciudad del último día.
-- Es lo que destraba los sobres de las demás: hasta ahí, la base no los entrega.
-- ---------------------------------------------------------------------
create or replace function private.trip_revealed(p_trip_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select (now() at time zone coalesce(
      (select p.tz from public.days d join public.places p on p.id = d.place_id
       where d.trip_id = t.id and d.date = t.end_date and d.deleted_at is null limit 1),
      t.home_tz))::date >= t.end_date
    from public.trips t where t.id = p_trip_id
  ), false);
$$;
revoke all on function private.trip_revealed(uuid) from public;
grant execute on function private.trip_revealed(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Sobres: uno por persona por día (algún día de fecha fija trae más de uno).
-- La consigna se guarda en la fila: si después se corrige el mazo, lo contestado no cambia.
-- ---------------------------------------------------------------------
create table public.envelopes (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  member_id uuid not null references public.members (id),
  date date not null,
  card_id int not null,
  kind text not null check (kind in ('dia', 'reto', 'foto', 'grupo', 'puntaje', 'profunda', 'tonta', 'fija')),
  prompt text not null check (length(prompt) between 1 and 300),
  answer text check (answer is null or length(answer) <= 2000),
  score int check (score is null or score between 1 and 10),
  photo_paths jsonb not null default '[]'::jsonb check (jsonb_typeof(photo_paths) = 'array'),
  opened_at timestamptz,
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1,
  unique (trip_id, date, member_id, card_id)
);

-- Las fotos de los sobres también entran al rollo, sin gastar una de las del día.
alter table public.camera_shots add column if not exists envelope_id uuid;

-- ---------------------------------------------------------------------
-- Ruleta
-- ---------------------------------------------------------------------
create table public.roulette_spins (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  mode text not null check (mode in ('una', 'dos', 'grupos2', 'grupos3')),
  purpose text not null check (length(purpose) between 1 and 80),
  pool jsonb not null check (jsonb_typeof(pool) = 'array'),
  -- Siempre una lista de grupos: [["a"]], [["a","b"]], [["a","b"],["c","d"]]
  result jsonb not null check (jsonb_typeof(result) = 'array'),
  spun_by uuid references public.members (id),
  -- Momento en que todas las pantallas muestran el resultado a la vez.
  reveal_at timestamptz not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1
);

-- ---------------------------------------------------------------------
-- Juegos: el resultado de cada partida queda guardado para la última noche
-- ---------------------------------------------------------------------
create table public.game_results (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  game text not null check (game in ('impostor', 'mimica', 'headsup', 'meme')),
  date date not null,
  players jsonb not null default '[]'::jsonb check (jsonb_typeof(players) = 'array'),
  -- Puntos de cada una en esta partida: { "<member_id>": 3 }
  scores jsonb not null default '{}'::jsonb check (jsonb_typeof(scores) = 'object'),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1
);

create table public.meme_games (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  host_id uuid not null references public.members (id),
  players jsonb not null check (jsonb_typeof(players) = 'array'),
  rounds int not null default 3 check (rounds between 1 and 10),
  -- Mazo mezclado que usan todas (sale de imgflip al crear la partida).
  templates jsonb not null check (jsonb_typeof(templates) = 'array'),
  round int not null default 1,
  -- "Seguir sin las que faltan": { "round": 2, "phase": "vote" }
  force jsonb,
  status text not null default 'playing' check (status in ('playing', 'done', 'cancelled')),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1
);

create table public.meme_entries (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  game_id uuid not null references public.meme_games (id) on delete cascade,
  round int not null,
  member_id uuid not null references public.members (id),
  template jsonb not null check (jsonb_typeof(template) = 'object'),
  -- [{ "text": "...", "x": 0.5, "y": 0.1 }] con x e y entre 0 y 1
  boxes jsonb not null default '[]'::jsonb check (jsonb_typeof(boxes) = 'array'),
  passes int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1,
  unique (game_id, round, member_id)
);

-- Un voto por persona y ronda, con todos los memes adentro: { "<entry_id>": 2 | 1 | 0 }
create table public.meme_votes (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  game_id uuid not null references public.meme_games (id) on delete cascade,
  round int not null,
  member_id uuid not null references public.members (id),
  votes jsonb not null default '{}'::jsonb check (jsonb_typeof(votes) = 'object'),
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1,
  unique (game_id, round, member_id)
);

-- ---------------------------------------------------------------------
-- Qué comer en cada ciudad
-- ---------------------------------------------------------------------
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  chapter_id uuid references public.chapters (id),
  name text not null check (length(name) between 1 and 120),
  what text check (what is null or length(what) <= 600),
  -- Vacío = suelta ("en algún lado"); si no, el lugar puntual.
  place_name text check (place_name is null or length(place_name) <= 160),
  maps_url text check (maps_url is null or length(maps_url) <= 600),
  photo_path text,
  tried boolean not null default false,
  added_by uuid references public.members (id),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1
);

-- ---------------------------------------------------------------------
-- Wishlist: privada. Solo la dueña la lee, y no deja rastro en el historial.
-- ---------------------------------------------------------------------
create table public.wishlist_items (
  id uuid primary key,
  trip_id uuid not null references public.trips (id) on delete cascade,
  member_id uuid not null references public.members (id),
  text text not null check (length(text) between 1 and 200),
  note text check (note is null or length(note) <= 600),
  price text check (price is null or length(price) <= 60),
  url text check (url is null or length(url) <= 600),
  chapter_id uuid references public.chapters (id),
  bought boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client_updated_at timestamptz,
  deleted_at timestamptz,
  version int not null default 1
);

-- ---------------------------------------------------------------------
-- Índices, triggers, RLS y Realtime
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['envelopes', 'roulette_spins', 'game_results', 'meme_games', 'meme_entries',
                           'meme_votes', 'foods', 'wishlist_items'] loop
    execute format('create index on public.%I (trip_id, updated_at)', t);
    execute format('create trigger a_sync_meta before insert or update on public.%I
                    for each row execute function private.tg_sync_meta()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;

  -- Lo del grupo: lo lee, crea y edita cualquiera del viaje.
  foreach t in array array['roulette_spins', 'game_results', 'meme_games', 'foods'] loop
    execute format('create policy "integrantes leen" on public.%I for select to authenticated
                    using (private.is_trip_member(trip_id))', t);
    execute format('create policy "integrantes crean" on public.%I for insert to authenticated
                    with check (private.is_trip_member(trip_id))', t);
    execute format('create policy "integrantes editan" on public.%I for update to authenticated
                    using (private.is_trip_member(trip_id)) with check (private.is_trip_member(trip_id))', t);
  end loop;

  -- Memes y votos: los ven todas, pero cada una escribe solo lo suyo.
  foreach t in array array['meme_entries', 'meme_votes'] loop
    execute format('create policy "integrantes leen" on public.%I for select to authenticated
                    using (private.is_trip_member(trip_id))', t);
  end loop;

  foreach t in array array['meme_entries', 'meme_votes', 'envelopes', 'wishlist_items'] loop
    execute format('create policy "lo propio: crear" on public.%I for insert to authenticated
                    with check (private.is_trip_member(trip_id) and member_id = private.current_member_id(trip_id))', t);
    execute format('create policy "lo propio: editar" on public.%I for update to authenticated
                    using (member_id = private.current_member_id(trip_id))
                    with check (member_id = private.current_member_id(trip_id))', t);
  end loop;
end;
$$;

-- Los sobres propios siempre; los de las demás, recién la última noche.
create policy "sobres: los propios, y todos al final" on public.envelopes for select to authenticated
  using (
    member_id = private.current_member_id(trip_id)
    or (private.is_trip_member(trip_id) and private.trip_revealed(trip_id))
  );
create policy "wishlist: solo la dueña" on public.wishlist_items for select to authenticated
  using (member_id = private.current_member_id(trip_id));

-- OJO: envelopes y wishlist_items NO llevan historial (activity_log lo leen todas).
create trigger z_activity_log after insert or update on public.foods
  for each row execute function private.tg_activity_log();
