-- A1: people in the database.
-- One profile per Auth user, created by the database; access closed by default; two helpers
-- every later policy uses. Every rule here has a test in supabase/tests/database/profiles.test.sql.

-- --------------------------------------------------------------------------
-- Closed by default from here on.
-- Supabase grants every privilege on new tables, sequences and functions in `public` to
-- `anon` and `authenticated`. From now on they get nothing unless a migration grants it.
-- (`service_role`, the secret key used only by Edge Functions, keeps its defaults.)
-- --------------------------------------------------------------------------
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
-- Functions are also executable by PUBLIC through a global default that a per-schema rule
-- cannot remove, so every function below revokes it itself.

-- --------------------------------------------------------------------------
-- Fixed sets
-- --------------------------------------------------------------------------
create type public.company_role as enum ('admin', 'member');
create type public.profile_status as enum ('invited', 'active', 'removed');
create type public.profile_locale as enum ('es', 'en');

-- --------------------------------------------------------------------------
-- Profiles
-- --------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  -- Lowercase only, so "unique" is already unique without regard to case.
  username text unique
    constraint profiles_username_format check (username ~ '^[a-z0-9._]{3,20}$'),
  display_name text
    constraint profiles_display_name_length check (char_length(display_name) between 1 and 60),
  avatar_path text,
  role public.company_role not null default 'member',
  status public.profile_status not null default 'invited',
  locale public.profile_locale not null default 'es',
  created_at timestamptz not null default now(),
  -- People are shown and mentioned by username, so an active person always has one.
  constraint profiles_active_has_username check (status <> 'active' or username is not null)
);

comment on table public.profiles is
  'One row per person. Created by the database when the Auth user is created; role and status change only through the secret key or functions written for that job.';

alter table public.profiles enable row level security;

-- Grants: which columns a role can reach at all. Policies below decide which rows.
revoke all on table public.profiles from anon, authenticated, service_role;
grant select on table public.profiles to authenticated;
grant update (username, display_name, avatar_path, locale) on table public.profiles to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;

-- --------------------------------------------------------------------------
-- Helpers every policy uses (schema `private`: not exposed by the API)
-- They run as their owner so that a policy on `profiles` can ask about `profiles` without
-- running the same policy again (an endless loop otherwise).
-- --------------------------------------------------------------------------
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

create function private.is_active()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'active'
  );
$$;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and status = 'active' and role = 'admin'
  );
$$;

-- A policy calls these as the person making the request, so `authenticated` needs execute.
revoke execute on function private.is_active() from public, anon;
revoke execute on function private.is_admin() from public, anon;
grant execute on function private.is_active() to authenticated, service_role;
grant execute on function private.is_admin() to authenticated, service_role;

-- --------------------------------------------------------------------------
-- Policies
-- No insert or delete policy: the trigger inserts, and deleting the Auth user deletes the row.
-- --------------------------------------------------------------------------

-- An active person reads the whole directory, invited and removed people included (old
-- messages still show a removed person's name). Invited and removed people read nothing.
create policy "Active people read the directory"
  on public.profiles for select
  to authenticated
  using ((select private.is_active()));

-- An active person updates their own row; the column grant above limits it to username,
-- display name, picture and language.
create policy "Active people update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()) and (select private.is_active()))
  with check (id = (select auth.uid()));

-- --------------------------------------------------------------------------
-- Triggers on Auth's users
-- --------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);
  return new;
end;
$$;

create function private.sync_profile_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;
revoke execute on function private.sync_profile_email() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function private.sync_profile_email();
