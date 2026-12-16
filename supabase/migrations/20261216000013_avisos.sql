-- =====================================================================
-- Aviso de las 20hs: "te falta la foto y el sobre de hoy"
--
-- pg_cron llama cada 10 minutos a la edge function "avisos", que pregunta acá a quién
-- le toca. La hora es la del lugar donde está cada una ese día (según su etapa).
-- La dirección de la función y la clave viven en Vault (avisos_url y avisos_secret);
-- mientras no estén cargadas, el cron no hace nada.
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table private.push_subscriptions (
  endpoint text primary key check (endpoint like 'https://%' and length(endpoint) <= 1000),
  trip_id uuid not null references public.trips (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  created_at timestamptz not null default now()
);
alter table private.push_subscriptions enable row level security;

-- Un aviso por persona por día, aunque el cron pase varias veces.
create table private.push_log (
  member_id uuid not null references public.members (id) on delete cascade,
  date date not null,
  sent_at timestamptz not null default now(),
  primary key (member_id, date)
);
alter table private.push_log enable row level security;

create or replace function public.save_push_subscription(p_trip_id uuid, p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member uuid := private.current_member_id(p_trip_id);
begin
  if v_member is null then
    raise exception 'No sos parte de este viaje' using errcode = '42501';
  end if;
  insert into private.push_subscriptions (endpoint, trip_id, member_id, p256dh, auth)
  values (p_endpoint, p_trip_id, v_member, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set trip_id = excluded.trip_id, member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;

-- Quien tiene el endpoint es ese celular: alcanza para darse de baja.
create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql security definer
set search_path = ''
as $$
  delete from private.push_subscriptions where endpoint = p_endpoint;
$$;

-- A quién avisarle ahora. Marca a cada una como avisada, así no se repite.
create or replace function public.claim_push_reminders(p_now timestamptz default now())
returns table (endpoint text, p256dh text, auth text, missing_photo boolean, missing_envelope boolean)
language plpgsql security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    select m.id as member_id, d.date,
      not exists (select 1 from public.camera_shots c
                  where c.member_id = m.id and c.date = d.date and c.deleted_at is null and c.envelope_id is null) as no_photo,
      not exists (select 1 from public.envelopes e
                  where e.member_id = m.id and e.date = d.date and e.deleted_at is null and e.answered_at is not null) as no_envelope
    from public.days d
    join public.chapters ch on ch.id = d.chapter_id and ch.deleted_at is null
    join public.places p on p.id = coalesce(d.place_id, ch.place_id)
    join public.members m on m.trip_id = d.trip_id and m.deleted_at is null
      and (ch.member_ids is null or cardinality(ch.member_ids) = 0 or m.id = any (ch.member_ids))
    where d.deleted_at is null
      and (p_now at time zone p.tz)::date = d.date
      and extract(hour from p_now at time zone p.tz) = 20
      and exists (select 1 from private.push_subscriptions s where s.member_id = m.id)
  ), claimed as (
    insert into private.push_log (member_id, date)
    select due.member_id, due.date from due where due.no_photo or due.no_envelope
    on conflict do nothing
    returning push_log.member_id
  )
  select s.endpoint, s.p256dh, s.auth, due.no_photo, due.no_envelope
  from claimed
  join due on due.member_id = claimed.member_id
  join private.push_subscriptions s on s.member_id = claimed.member_id;
end;
$$;

revoke all on function public.save_push_subscription(uuid, text, text, text) from public, anon;
revoke all on function public.delete_push_subscription(text) from public, anon;
revoke all on function public.claim_push_reminders(timestamptz) from public, anon, authenticated;
grant execute on function public.save_push_subscription(uuid, text, text, text) to authenticated;
grant execute on function public.delete_push_subscription(text) to authenticated, service_role;
grant execute on function public.claim_push_reminders(timestamptz) to service_role;

create or replace function private.call_avisos()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'avisos_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'avisos_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-avisos-secret', v_secret),
    body := '{}'::jsonb
  );
end;
$$;
revoke all on function private.call_avisos() from public;

select cron.schedule('avisos-20hs', '*/10 * * * *', 'select private.call_avisos()');
