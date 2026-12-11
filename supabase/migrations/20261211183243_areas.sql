-- 036: FMR's areas. A company admin keeps the list and puts each person in one or more areas;
-- every active person sees them, beside a name on each message, on a card and in Settings.

-- --------------------------------------------------------------------------
-- The list
-- --------------------------------------------------------------------------
create table public.areas (
  id uuid primary key default gen_random_uuid(),
  -- Data written by an admin, shown as written in both languages (like a channel's name).
  name text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  created_at timestamptz not null default now()
);

-- Unique without regard to case: "marketing" is "Marketing".
create unique index areas_name_unique on public.areas (lower(name));

alter table public.areas enable row level security;

-- --------------------------------------------------------------------------
-- Who is in which
-- --------------------------------------------------------------------------
-- A join table, not an array on profiles: the foreign keys keep it honest when an area or a
-- person goes, and a person's areas change without touching their profile row (whose columns
-- are granted one by one).
create table public.profile_areas (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  area_id uuid not null references public.areas (id) on delete cascade,
  primary key (profile_id, area_id)
);

-- The primary key serves "this person's areas"; deleting an area looks its rows up by area.
create index profile_areas_area_id on public.profile_areas (area_id);

alter table public.profile_areas enable row level security;

-- --------------------------------------------------------------------------
-- Access: every active person reads; only an active company admin writes
-- --------------------------------------------------------------------------
grant select on public.areas to authenticated;
grant insert (name), update (name), delete on public.areas to authenticated;
grant select, insert, delete on public.profile_areas to authenticated;

create policy "Active people read the areas"
  on public.areas for select
  to authenticated
  using ((select private.is_active()));

create policy "Company admins create areas"
  on public.areas for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "Company admins rename areas"
  on public.areas for update
  to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

create policy "Company admins delete areas"
  on public.areas for delete
  to authenticated
  using ((select private.is_admin()));

create policy "Active people read who is in which area"
  on public.profile_areas for select
  to authenticated
  using ((select private.is_active()));

create policy "Company admins put people in areas"
  on public.profile_areas for insert
  to authenticated
  with check ((select private.is_admin()));

create policy "Company admins take people out of areas"
  on public.profile_areas for delete
  to authenticated
  using ((select private.is_admin()));

-- --------------------------------------------------------------------------
-- Live: `areas_changed` on `directory`
-- --------------------------------------------------------------------------
-- No payload: the app reads the directory and the areas again. Once per statement, so ticking
-- five areas for someone sends one event. As every broadcast here, it runs as its owner in
-- `private` (realtime.send() run as the caller loses the event without an error).
create function private.broadcast_areas_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'areas_changed', 'directory', true);
  return null;
end;
$$;

revoke execute on function private.broadcast_areas_change() from public, anon, authenticated;

create trigger areas_broadcast_change
  after insert or update or delete on public.areas
  for each statement
  execute function private.broadcast_areas_change();

create trigger profile_areas_broadcast_change
  after insert or delete on public.profile_areas
  for each statement
  execute function private.broadcast_areas_change();

-- --------------------------------------------------------------------------
-- The starting list (the owner's, 2026-12-11)
-- --------------------------------------------------------------------------
insert into public.areas (name) values
  ('Marketing'),
  ('Artistas'),
  ('Producción'),
  ('Dirección'),
  ('Desarrollo'),
  ('Manejo'),
  ('Administración'),
  ('Gerencia'),
  ('Colaborador'),
  ('Modelo'),
  ('Diseño');
