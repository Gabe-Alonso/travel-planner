-- =====================================================================
-- Migration 005: let everyone edit places and housing (Group Leader setting)
-- Run once in Supabase → SQL Editor (safe to re-run).
-- Fresh installs get this from schema.sql already.
-- =====================================================================

-- Off by default: only the person who added a listing, or a Group Leader, can edit it
alter table public.trips add column if not exists members_can_edit boolean not null default false;

create or replace function public.can_edit_listings(p_trip uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from trip_members m
    join trips t on t.id = m.trip_id
    where m.trip_id = p_trip and m.user_id = auth.uid() and (m.role = 'leader' or t.members_can_edit)
  );
$$;

-- Deleting is unchanged: still only the adder or a Group Leader
drop policy if exists "places: adder or leader edit" on public.places;
drop policy if exists "places: adder or allowed edit" on public.places;
create policy "places: adder or allowed edit" on public.places
  for update to authenticated
  using (added_by = auth.uid() or public.can_edit_listings(trip_id))
  with check (public.is_trip_member(trip_id));

drop policy if exists "housing: adder or leader edit" on public.housing;
drop policy if exists "housing: adder or allowed edit" on public.housing;
create policy "housing: adder or allowed edit" on public.housing
  for update to authenticated
  using (added_by = auth.uid() or public.can_edit_listings(trip_id))
  with check (public.is_trip_member(trip_id));

-- Editing covers a listing's contents only. Nobody can change who added it (which would
-- let them delete it) or move it to another trip. New editable columns must be added here.
revoke update on public.places  from anon, authenticated;
revoke update on public.housing from anon, authenticated;
grant update (name, url, image_url, site_name, category, notes) on public.places to authenticated;
grant update (name, url, image_url, site_name, price, notes, price_amount, price_basis, currency, nights)
  on public.housing to authenticated;

-- Let the API see the new column right away
notify pgrst, 'reload schema';
