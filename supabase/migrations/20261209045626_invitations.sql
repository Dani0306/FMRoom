-- A3: accepting an invitation.
-- Two narrow functions an invited person needs, because the A1 rules (rightly) let an invited
-- person read nothing and nobody change their own status through the API. Each runs as its
-- owner, so each checks the caller and the state itself. Tests: supabase/tests/database/invitations.test.sql.

-- Whether a username has the right form and nobody has it. For any signed-in person,
-- an invited one included (the accept page checks as they type).
create function public.username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_username ~ '^[a-z0-9._]{3,20}$'
    and not exists (select 1 from public.profiles where username = p_username);
$$;

-- Makes the CALLER active with the username and display name they chose, once:
-- only while their profile is invited and only after they set a password.
-- A taken username raises unique_violation (23505); a malformed one or a bad display name
-- raises check_violation (23514), from the A1 constraints.
create function public.accept_invitation(p_username text, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (select auth.uid());
begin
  if v_id is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  if not exists (
    select 1 from auth.users
    where id = v_id and coalesce(encrypted_password, '') <> ''
  ) then
    raise exception 'set a password first' using errcode = 'P0001', hint = 'password_missing';
  end if;

  update public.profiles
    set username = p_username,
        display_name = p_display_name,
        status = 'active'
    where id = v_id and status = 'invited';

  if not found then
    raise exception 'no pending invitation' using errcode = 'P0001', hint = 'not_invited';
  end if;
end;
$$;

revoke execute on function public.username_available(text) from public, anon;
revoke execute on function public.accept_invitation(text, text) from public, anon;
grant execute on function public.username_available(text) to authenticated;
grant execute on function public.accept_invitation(text, text) to authenticated;
