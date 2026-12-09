-- =====================================================================
-- Migration 003: structured housing prices (per night / total / per person)
-- Run once in Supabase → SQL Editor (safe to re-run).
-- Fresh installs get this from schema.sql already.
-- =====================================================================

-- The old free-text "price" column stays: listings added earlier still use it
-- until someone edits them.
alter table public.housing add column if not exists price_amount numeric(12, 2);
alter table public.housing add column if not exists price_basis  text not null default 'night';
alter table public.housing add column if not exists currency     text not null default 'USD';
-- Null means "use the trip's dates"
alter table public.housing add column if not exists nights       int;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'housing_price_valid') then
    alter table public.housing add constraint housing_price_valid check (
      (price_amount is null or price_amount >= 0)
      and price_basis in ('night', 'total')
      and currency ~ '^[A-Z]{3}$'
      and (nights is null or nights between 1 and 365)
    );
  end if;
end $$;

-- Let the API see the new columns right away
notify pgrst, 'reload schema';
