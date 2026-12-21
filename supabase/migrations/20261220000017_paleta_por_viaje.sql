-- =====================================================================
-- Paleta por viaje
--
-- Cada viaje elige su paleta. "rosa" es la de siempre (Taglit); "celeste" es
-- la del viaje a Italia y España. Los colores viven en app/assets/css/main.css.
-- =====================================================================

alter table public.trips add column theme text not null default 'rosa' check (theme in ('rosa', 'celeste'));
