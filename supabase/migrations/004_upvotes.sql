-- =====================================================================
-- Migration 004: upvotes on places and housing
-- Run once in Supabase → SQL Editor (safe to re-run).
-- Fresh installs get this from schema.sql already.
-- =====================================================================

-- Lets the upvote tables guarantee that a listing belongs to the same trip
create unique index if not exists places_id_trip_key  on public.places (id, trip_id);
create unique index if not exists housing_id_trip_key on public.housing (id, trip_id);

-- The primary key is what limits each person to one upvote per listing
create table if not exists public.place_upvotes (
  trip_id    uuid not null,
  item_id    uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, item_id, user_id),
  foreign key (item_id, trip_id) references public.places (id, trip_id) on delete cascade
);

create table if not exists public.housing_upvotes (
  trip_id    uuid not null,
  item_id    uuid not null,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (trip_id, item_id, user_id),
  foreign key (item_id, trip_id) references public.housing (id, trip_id) on delete cascade
);

-- Members see every upvote on their trips, but can only add or remove their own
do $$
declare
  tbl text;
begin
  foreach tbl in array array['place_upvotes', 'housing_upvotes'] loop
    execute format('alter table public.%I enable row level security', tbl);

    execute format('drop policy if exists "upvotes: members read" on public.%I', tbl);
    execute format('create policy "upvotes: members read" on public.%I
      for select to authenticated using (public.is_trip_member(trip_id))', tbl);

    execute format('drop policy if exists "upvotes: add own" on public.%I', tbl);
    execute format('create policy "upvotes: add own" on public.%I
      for insert to authenticated with check (user_id = auth.uid() and public.is_trip_member(trip_id))', tbl);

    execute format('drop policy if exists "upvotes: remove own" on public.%I', tbl);
    execute format('create policy "upvotes: remove own" on public.%I
      for delete to authenticated using (user_id = auth.uid())', tbl);

    execute format('grant select, insert, delete on public.%I to authenticated', tbl);

    -- Live updates
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;

-- Let the API see the new tables right away
notify pgrst, 'reload schema';
