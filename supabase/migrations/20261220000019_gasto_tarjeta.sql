-- Con qué se pagó un gasto y cuánto se cobró en otra moneda (ej. la tarjeta en USD).
-- Solo informativo: los saldos siguen saliendo de amount_minor y currency.
alter table public.expenses
  add column if not exists payment_method text check (payment_method is null or length(payment_method) <= 60),
  add column if not exists charged_amount_minor bigint check (charged_amount_minor is null or charged_amount_minor > 0),
  add column if not exists charged_currency text check (charged_currency is null or charged_currency ~ '^[A-Z]{3}$');
