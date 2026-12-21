-- =====================================================================
-- La wishlist es de la persona, no del viaje
--
-- Cada ítem queda con la cuenta de su dueña (user_id) y se ve desde cualquiera de
-- sus viajes. trip_id y member_id quedan como dónde se cargó. Los celulares que
-- siguen con la sesión vieja (PIN) ven lo suyo como antes, por member_id.
-- =====================================================================

alter table public.wishlist_items add column user_id uuid references auth.users (id) on delete cascade default auth.uid();
create index wishlist_items_user_id_idx on public.wishlist_items (user_id);

update public.wishlist_items w set user_id = m.user_id
from public.members m
where m.id = w.member_id and m.user_id is not null and w.user_id is null;

-- Nadie puede pasarle un ítem a otra cuenta.
create or replace function private.tg_keep_wishlist_user()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.user_id := (select auth.uid());
  else
    new.user_id := old.user_id;
  end if;
  return new;
end;
$$;

create trigger a_keep_user before insert or update on public.wishlist_items
  for each row execute function private.tg_keep_wishlist_user();

drop policy "wishlist: solo la dueña" on public.wishlist_items;
create policy "wishlist: solo la dueña" on public.wishlist_items for select to authenticated
  using (user_id = (select auth.uid()) or member_id = private.current_member_id(trip_id));

drop policy "lo propio: editar" on public.wishlist_items;
create policy "lo propio: editar" on public.wishlist_items for update to authenticated
  using (user_id = (select auth.uid()) or member_id = private.current_member_id(trip_id))
  with check (user_id = (select auth.uid()) or member_id = private.current_member_id(trip_id));
