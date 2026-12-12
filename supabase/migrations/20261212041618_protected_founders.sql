-- A8 (041): protected founders. The first company admin (`profiles.founder`) is never made member or
-- removed, whoever writes (a trigger, as A6's last-admin rule). A channel's creator is never made
-- member or removed there by anyone else through the API; they may leave on their own.
-- Tests: supabase/tests/database/founders.test.sql.

alter table public.profiles add column founder boolean not null default false;
comment on column public.profiles.founder is 'The first company admin: never made member, never removed (A8). At most one.';
-- At most one founder: any number of false rows, one true.
create unique index profiles_one_founder on public.profiles (founder) where founder;

-- The earliest active admin is the founder (in the cloud, the account made by hand in P1). Locally
-- the profiles do not exist yet; seed.sql marks Ana.
update public.profiles set founder = true
where id = (select id from public.profiles where role = 'admin' and status = 'active' order by created_at, id limit 1);

-- Whoever writes (the API, a definer function, the secret key, the owner): the founder stays an
-- active admin. A reset (invited) is allowed, as is a rename.
create function private.keep_founder()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.founder and (new.role <> 'admin' or new.status = 'removed' or not new.founder) then
    raise exception 'the first admin is never made member or removed' using errcode = '42501', hint = 'founder';
  end if;
  return new;
end;
$$;

create trigger profiles_keep_founder
  before update of role, status, founder on public.profiles
  for each row execute function private.keep_founder();

revoke execute on function private.keep_founder() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- A channel's creator
-- --------------------------------------------------------------------------
-- Through the API, nobody takes the admin role from a channel's creator (a direct message has no
-- roles). The rest is C1's guard, unchanged.
create or replace function private.guard_member_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.role is distinct from old.role
     and (private.channel_kind(new.channel_id) = 'dm' or not private.is_channel_admin(new.channel_id)) then
    raise exception 'only an admin of the channel changes roles' using errcode = '42501';
  end if;
  if new.role is distinct from old.role and new.role <> 'admin'
     and old.user_id = private.channel_creator(old.channel_id) then
    raise exception 'a channel''s creator stays its admin' using errcode = '42501', hint = 'creator';
  end if;
  if new.notify is distinct from old.notify and new.user_id is distinct from (select auth.uid()) then
    raise exception 'only the person changes their notifications' using errcode = '42501';
  end if;
  if new.last_read_at is distinct from old.last_read_at and new.user_id is distinct from (select auth.uid()) then
    raise exception 'only the person changes what they have read' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Who created a public or private channel (null for a direct message, or once their profile is gone).
create function private.channel_creator(p_channel uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select created_by from public.channels where id = p_channel and kind <> 'dm';
$$;

-- Through the API, nobody but the creator takes the creator out of their channel. The database's own
-- work (removal from FMRoom, a cascade) is not an API request and passes.
create function private.keep_channel_creator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon')
     and old.user_id is distinct from (select auth.uid())
     and old.user_id = private.channel_creator(old.channel_id) then
    raise exception 'a channel''s creator is never removed from it' using errcode = '42501', hint = 'creator';
  end if;
  return old;
end;
$$;

create trigger channel_members_keep_creator
  before delete on public.channel_members
  for each row execute function private.keep_channel_creator();

revoke execute on function private.channel_creator(uuid), private.keep_channel_creator() from public, anon;
grant execute on function private.channel_creator(uuid) to authenticated;
