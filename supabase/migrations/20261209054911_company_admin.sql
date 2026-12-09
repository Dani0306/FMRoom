-- A6: company admin.
-- Always one active company admin (a trigger); changing a company role (set_company_role);
-- removing a person in one transaction (remove_person, secret key only); and who receives
-- their own `user:<id>` topic. Tests: supabase/tests/database/company_admin.test.sql.

-- --------------------------------------------------------------------------
-- FMRoom always has an active company admin
-- --------------------------------------------------------------------------
-- A rule in the table, not in one code path: it holds for set_company_role, remove_person,
-- the secret key and anything written later. Changes to admins wait for each other (the lock),
-- so two admins demoting each other at the same moment cannot both succeed.
create function private.keep_an_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'admin' and old.status = 'active'
     and (new.role <> 'admin' or new.status <> 'active') then
    perform pg_advisory_xact_lock(hashtext('fmroom:company-admins'));
    if not exists (
      select 1 from public.profiles
      where role = 'admin' and status = 'active' and id <> old.id
    ) then
      raise exception 'FMRoom needs at least one active company admin'
        using errcode = 'P0001', hint = 'last_admin';
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function private.keep_an_admin() from public, anon, authenticated;

create trigger profiles_keep_an_admin
  before update of role, status on public.profiles
  for each row
  execute function private.keep_an_admin();

-- --------------------------------------------------------------------------
-- set_company_role: for an active company admin, nobody else
-- --------------------------------------------------------------------------
-- Runs as its owner because nobody may write `role` through the API (A1's column grants);
-- its first line is the permission check. An invited person's role applies when they accept;
-- a removed person's role no longer matters and does not change.
create function public.set_company_role(p_user_id uuid, p_role public.company_role)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    raise exception 'only an active company admin changes roles' using errcode = '42501';
  end if;
  update public.profiles
    set role = p_role
    where id = p_user_id and status in ('active', 'invited');
  if not found then
    raise exception 'no such person' using errcode = 'P0002', hint = 'not_found';
  end if;
end;
$$;

revoke execute on function public.set_company_role(uuid, public.company_role) from public, anon;
grant execute on function public.set_company_role(uuid, public.company_role) to authenticated;

-- --------------------------------------------------------------------------
-- remove_person: the database half of removing someone (remove-member calls it)
-- --------------------------------------------------------------------------
-- One transaction: the status that every policy reads, the sessions (their refresh tokens go
-- with them, `on delete cascade`), and the event that sends their open tabs to sign-in.
-- auth.sessions is reachable by no API, hence the owner's rights; and so no browser may call it:
-- execute only for service_role, the secret key the Edge Function holds. Safe to repeat.
-- C1 adds their channel memberships here, O4 their push subscriptions.
create function public.remove_person(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set status = 'removed' where id = p_user_id;
  if not found then
    raise exception 'no such person' using errcode = 'P0002', hint = 'not_found';
  end if;
  delete from auth.sessions where user_id = p_user_id;
  perform realtime.send('{}'::jsonb, 'access_revoked', 'user:' || p_user_id::text, true);
end;
$$;

revoke execute on function public.remove_person(uuid) from public, anon, authenticated;
grant execute on function public.remove_person(uuid) to service_role;

-- --------------------------------------------------------------------------
-- user:<id>: only that person, while active, receives it; only the database sends
-- --------------------------------------------------------------------------
create policy "Active people receive their own user topic"
  on realtime.messages for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'user:' || (select auth.uid())::text
    and (select private.is_active())
  );
