-- 032: accounts without email.
-- A company admin creates each account (create-member) with a username, a name, a role and the
-- shared default password; the person is `invited`, so every policy gives them nothing, until
-- they choose their own password and finish_setup() makes them active. A forgotten password is
-- reset by an admin (update-member), which puts the account back to that state.
-- The database never learns the default password: it remembers the hash Auth stored when the
-- admin set it, and a password the person chose is a different hash.
-- Tests: supabase/tests/database/accounts.test.sql.

-- --------------------------------------------------------------------------
-- The hash of the password an admin set, per account still waiting for its own
-- --------------------------------------------------------------------------
create table private.temporary_passwords (
  user_id uuid primary key references auth.users (id) on delete cascade,
  password_hash text not null,
  set_at timestamptz not null default now()
);

alter table private.temporary_passwords enable row level security;
revoke all on table private.temporary_passwords from public, anon, authenticated;

-- Records the account's current hash as the one it must move away from.
create function private.remember_temporary_password(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.temporary_passwords (user_id, password_hash)
  select id, encrypted_password from auth.users where id = p_user_id
  on conflict (user_id) do update set password_hash = excluded.password_hash, set_at = now();
$$;

revoke execute on function private.remember_temporary_password(uuid) from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- Reading: an invited person sees their own row (the set-password page needs their name and
-- status), nothing else. A removed person still reads nothing (A6).
-- One select policy, so the advisors' multiple_permissive_policies stays quiet.
-- --------------------------------------------------------------------------
drop policy "Active people read the directory" on public.profiles;

create policy "Active people read the directory; invited people their own row"
  on public.profiles for select
  to authenticated
  using (
    (select private.is_active())
    or (id = (select auth.uid()) and status = 'invited')
  );

-- --------------------------------------------------------------------------
-- The username is set by an admin and fixed: the person no longer changes it.
-- --------------------------------------------------------------------------
revoke update (username) on table public.profiles from authenticated;

-- --------------------------------------------------------------------------
-- prepare_person: secret key only (create-member, right after Auth made the account with the
-- default password). Sets the profile an admin filled in and remembers that password's hash.
-- A taken username raises unique_violation (23505); a malformed one check_violation (23514).
-- --------------------------------------------------------------------------
create function public.prepare_person(
  p_user_id uuid,
  p_username text,
  p_display_name text,
  p_role public.company_role
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
    set username = p_username, display_name = p_display_name, role = p_role
    where id = p_user_id and status = 'invited';
  if not found then
    raise exception 'no invited person with that id' using errcode = 'P0002', hint = 'not_found';
  end if;
  perform private.remember_temporary_password(p_user_id);
end;
$$;

-- --------------------------------------------------------------------------
-- reset_person: secret key only (update-member, right after it set the default password again).
-- Back to invited: reads nothing until a new password is chosen. Their channels and direct
-- messages stay; their sessions and devices go. Refused for a removed person, and by A6's
-- trigger for the last active company admin.
-- --------------------------------------------------------------------------
create function public.reset_person(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.profile_status;
begin
  select status into v_status from public.profiles where id = p_user_id;
  if v_status is null then
    raise exception 'no such person' using errcode = 'P0002', hint = 'not_found';
  elsif v_status = 'removed' then
    raise exception 'a removed person cannot be reset' using errcode = 'P0001', hint = 'removed';
  end if;

  update public.profiles set status = 'invited' where id = p_user_id;
  perform private.remember_temporary_password(p_user_id);

  delete from public.push_subscriptions where user_id = p_user_id;
  delete from public.channel_focus where user_id = p_user_id;
  delete from auth.sessions where user_id = p_user_id;
  -- Open tabs leave at once and say why (the same event as a removal, with its reason).
  perform realtime.send('{"reason": "reset"}'::jsonb, 'access_revoked', 'user:' || p_user_id::text, true);
end;
$$;

revoke execute on function public.prepare_person(uuid, text, text, public.company_role) from public, anon, authenticated;
revoke execute on function public.reset_person(uuid) from public, anon, authenticated;
grant execute on function public.prepare_person(uuid, text, text, public.company_role) to service_role;
grant execute on function public.reset_person(uuid) to service_role;

-- --------------------------------------------------------------------------
-- finish_setup: the caller, while invited, once their password is no longer the one an admin
-- set. Replaces A3's accept_invitation (the admin now sets the username and name).
-- --------------------------------------------------------------------------
create function public.finish_setup()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (select auth.uid());
  v_temporary text;
begin
  if v_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if not exists (select 1 from public.profiles where id = v_id and status = 'invited') then
    raise exception 'nothing to finish' using errcode = 'P0001', hint = 'not_invited';
  end if;

  select password_hash into v_temporary from private.temporary_passwords where user_id = v_id;
  if v_temporary is null
     or exists (select 1 from auth.users where id = v_id and encrypted_password = v_temporary) then
    raise exception 'choose your own password first' using errcode = 'P0001', hint = 'password_unchanged';
  end if;

  update public.profiles set status = 'active' where id = v_id;
  delete from private.temporary_passwords where user_id = v_id;
end;
$$;

revoke execute on function public.finish_setup() from public, anon;
grant execute on function public.finish_setup() to authenticated;

drop function public.accept_invitation(text, text);
