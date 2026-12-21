-- =====================================================================
-- Varios viajes en el mismo celular
--
-- El aviso de las 20hs era uno por celular: al abrir otro viaje, la suscripción
-- se mudaba. Ahora es una por celular y por viaje, así le llega el de cada viaje
-- donde le falte algo. Desactivarlo en el celular lo apaga en todos.
-- =====================================================================

alter table private.push_subscriptions drop constraint push_subscriptions_pkey;
alter table private.push_subscriptions add primary key (endpoint, trip_id);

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
  on conflict (endpoint, trip_id) do update
    set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth;
end;
$$;
