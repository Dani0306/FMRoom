-- C1: channels in the database.
-- Channels and direct messages, their members, the helpers every channel policy uses, the
-- policies for each channel row of "Who can do what", the rules that span rows (a channel keeps
-- an admin, a direct message has two people), the live events, and removal from FMRoom extended
-- to channels. Tests: supabase/tests/database/channels.test.sql.

-- --------------------------------------------------------------------------
-- Fixed sets
-- --------------------------------------------------------------------------
create type public.channel_kind as enum ('public', 'private', 'dm');
create type public.channel_role as enum ('admin', 'member');
create type public.notify_level as enum ('all', 'mentions', 'none');

-- --------------------------------------------------------------------------
-- Tables
-- --------------------------------------------------------------------------
create table public.channels (
  -- Made by the browser (as a message's id is), so creating a channel needs no RETURNING,
  -- which would be checked against the select policy before the creator is a member.
  id uuid primary key default gen_random_uuid(),
  kind public.channel_kind not null,
  name text
    constraint channels_name_shape check (name is null or (char_length(name) between 1 and 50 and name = btrim(name))),
  topic text
    constraint channels_topic_length check (topic is null or char_length(topic) <= 250),
  dm_key text unique,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  archived_at timestamptz,
  last_message_at timestamptz,
  constraint channels_name_by_kind check ((kind = 'dm') = (name is null)),
  constraint channels_dm_key_by_kind check ((kind = 'dm') = (dm_key is not null)),
  constraint channels_dm_no_topic check (kind <> 'dm' or topic is null)
);

comment on table public.channels is
  'Channels and direct messages. Who sees and changes what is decided by the policies below.';

-- Unique without regard to case among channels (archived ones keep their name).
create unique index channels_name_unique on public.channels (lower(name)) where kind <> 'dm';

create table public.channel_members (
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.channel_role not null default 'member',
  notify public.notify_level not null default 'mentions',
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);

comment on table public.channel_members is
  'Who is in which channel. A channel keeps an admin; a direct message keeps its two people.';

-- "My channels": the primary key serves lookups by channel, this one lookups by person.
create index channel_members_user_id_idx on public.channel_members (user_id);

alter table public.channels enable row level security;
alter table public.channel_members enable row level security;

-- Grants: which columns a role can reach at all. The policies below decide which rows.
revoke all on table public.channels, public.channel_members from anon, authenticated, service_role;
grant select on table public.channels to authenticated;
grant insert (id, kind, name, topic) on table public.channels to authenticated;
grant update (name, topic, kind, archived_at) on table public.channels to authenticated;
grant select, delete on table public.channel_members to authenticated;
-- `role` is never sent on joining or adding: it is `member`, or `admin` by the rules below.
grant insert (channel_id, user_id) on table public.channel_members to authenticated;
grant update (role, notify) on table public.channel_members to authenticated;
grant select, insert, update, delete on table public.channels, public.channel_members to service_role;

-- --------------------------------------------------------------------------
-- Helpers the policies use (schema `private`, run as their owner)
-- A policy on channel_members that asked channel_members about membership would run itself
-- again; these read the tables once, as their owner.
-- --------------------------------------------------------------------------
create function private.is_member(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.channel_members
    where channel_id = p_channel and user_id = (select auth.uid())
  );
$$;

create function private.channel_kind(p_channel uuid)
returns public.channel_kind
language sql
stable
security definer
set search_path = ''
as $$
  select kind from public.channels where id = p_channel;
$$;

create function private.is_archived(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select archived_at is not null from public.channels where id = p_channel), false);
$$;

-- A channel admin, or a company admin for a public or private channel. Never in a direct message.
create function private.is_channel_admin(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select c.kind <> 'dm' and (
      (select private.is_admin())
      or exists (
        select 1 from public.channel_members m
        where m.channel_id = c.id and m.user_id = (select auth.uid()) and m.role = 'admin'
      )
    )
    from public.channels c
    where c.id = p_channel
  ), false);
$$;

-- Public, or I am in it, or I am a company admin and it is private.
create function private.can_see_channel(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select c.kind = 'public'
      or (select private.is_member(c.id))
      or (c.kind = 'private' and (select private.is_admin()))
    from public.channels c
    where c.id = p_channel
  ), false);
$$;

create function private.is_active_person(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = p_user and status = 'active');
$$;

-- The channel id in a `channel:<id>` topic, read safely: anything malformed opens nothing.
create function private.is_member_of_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic is null
     or p_topic !~ '^channel:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return exists (
    select 1 from public.channel_members
    where channel_id = substr(p_topic, 9)::uuid and user_id = (select auth.uid())
  );
end;
$$;

revoke execute on function
  private.is_member(uuid), private.channel_kind(uuid), private.is_archived(uuid),
  private.is_channel_admin(uuid), private.can_see_channel(uuid), private.is_active_person(uuid),
  private.is_member_of_topic(text)
  from public, anon;
grant execute on function
  private.is_member(uuid), private.channel_kind(uuid), private.is_archived(uuid),
  private.is_channel_admin(uuid), private.can_see_channel(uuid), private.is_active_person(uuid),
  private.is_member_of_topic(text)
  to authenticated;

-- --------------------------------------------------------------------------
-- Policies: channels
-- --------------------------------------------------------------------------
-- "See a public channel" / "See that a private channel exists". A direct message: its two people.
create policy "Active people see the channels they may see"
  on public.channels for select
  to authenticated
  using (
    (select private.is_active())
    and (
      kind = 'public'
      or private.is_member(id)
      or (kind = 'private' and (select private.is_admin()))
    )
  );

-- "Create a channel": anyone active; a trigger below makes the creator its admin.
-- A direct message is made only by open_dm() (M3).
create policy "Active people create channels"
  on public.channels for insert
  to authenticated
  with check (
    (select private.is_active())
    and kind in ('public', 'private')
    and created_by = (select auth.uid())
    and archived_at is null
  );

-- "Rename, change the topic, switch public and private, archive": its admins and company admins.
create policy "Channel admins change their channel"
  on public.channels for update
  to authenticated
  using (
    (select private.is_active()) and kind <> 'dm' and private.is_channel_admin(id)
  )
  with check (
    (select private.is_active()) and kind <> 'dm' and private.is_channel_admin(id)
  );

-- --------------------------------------------------------------------------
-- Policies: channel_members
-- --------------------------------------------------------------------------
-- Whoever may see the channel sees its members (a public channel's: anyone active, for Browse).
create policy "Active people see the members of channels they may see"
  on public.channel_members for select
  to authenticated
  using (
    (select private.is_active()) and private.can_see_channel(channel_id)
  );

-- "Join", "Add a person to a public channel", "Add a person to a private channel".
create policy "Active people join and add as the channel allows"
  on public.channel_members for insert
  to authenticated
  with check (
    (select private.is_active())
    and private.channel_kind(channel_id) in ('public', 'private')
    and not private.is_archived(channel_id)
    and private.is_active_person(user_id)
    and (
      (user_id = (select auth.uid()) and private.channel_kind(channel_id) = 'public')
      or (private.channel_kind(channel_id) = 'public' and private.is_member(channel_id))
      or private.is_channel_admin(channel_id)
    )
  );

-- My own row (notifications, O3); an admin's for roles. The guard trigger says which column.
create policy "People change their row; admins change roles"
  on public.channel_members for update
  to authenticated
  using (
    (select private.is_active())
    and (user_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  )
  with check (
    (select private.is_active())
    and (user_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  );

-- "Leave a channel" (myself) and "Remove a person from a channel" (admins). Never in a direct message.
create policy "People leave; admins remove"
  on public.channel_members for delete
  to authenticated
  using (
    (select private.is_active())
    and private.channel_kind(channel_id) <> 'dm'
    and (user_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  );

-- --------------------------------------------------------------------------
-- Rules that span rows, and the clock
-- --------------------------------------------------------------------------
-- The creator becomes the channel's admin.
create function private.add_channel_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind <> 'dm' and new.created_by is not null then
    insert into public.channel_members (channel_id, user_id, role) values (new.id, new.created_by, 'admin');
  end if;
  return null;
end;
$$;

create trigger channels_add_creator
  after insert on public.channels
  for each row execute function private.add_channel_creator();

-- Archived at the database's clock, whatever the browser sends; archiving again keeps the first time.
create function private.stamp_archived_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archived_at is not null then
    new.archived_at := coalesce(old.archived_at, now());
  end if;
  return new;
end;
$$;

create trigger channels_stamp_archived_at
  before update of archived_at on public.channels
  for each row execute function private.stamp_archived_at();

-- Someone joining a channel with no admin (its last admin was removed from FMRoom and nobody
-- else was in it) becomes its admin.
create function private.first_member_becomes_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select kind from public.channels where id = new.channel_id) <> 'dm'
     and not exists (
       select 1 from public.channel_members where channel_id = new.channel_id and role = 'admin'
     ) then
    new.role := 'admin';
  end if;
  return new;
end;
$$;

create trigger channel_members_first_becomes_admin
  before insert on public.channel_members
  for each row execute function private.first_member_becomes_admin();

-- Through the API, only an admin of the channel changes roles (never in a direct message), and
-- only the person changes their notifications. The owner, the secret key and the database's own
-- functions (remove_person) are not the API and pass.
create function private.guard_member_change()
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
  if new.notify is distinct from old.notify and new.user_id is distinct from (select auth.uid()) then
    raise exception 'only the person changes their notifications' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger channel_members_guard_change
  before update on public.channel_members
  for each row execute function private.guard_member_change();

-- A channel always keeps an admin. Checked after the change, under a per-channel lock, so two
-- admins leaving at the same moment cannot both succeed. Skipped when the channel itself is going
-- (cascade) and while remove_person() works (it hands the role over itself).
create function private.keep_a_channel_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind public.channel_kind;
begin
  if tg_op = 'UPDATE' and not (old.role = 'admin' and new.role <> 'admin') then
    return null;
  end if;
  if tg_op = 'DELETE' and old.role <> 'admin' then
    return null;
  end if;
  if coalesce(current_setting('fmroom.removing_person', true), '') = 'on' then
    return null;
  end if;
  select kind into v_kind from public.channels where id = old.channel_id;
  if v_kind is null or v_kind = 'dm' then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtext('fmroom:channel-admins:' || old.channel_id::text));
  if not exists (
    select 1 from public.channel_members where channel_id = old.channel_id and role = 'admin'
  ) then
    raise exception 'a channel needs at least one admin'
      using errcode = 'P0001', hint = 'last_channel_admin';
  end if;
  return null;
end;
$$;

create trigger channel_members_keep_an_admin
  after update of role or delete on public.channel_members
  for each row execute function private.keep_a_channel_admin();

-- A direct message has exactly its two people, and its key names them. Checked at commit:
-- open_dm() (M3) writes the channel and both people in one transaction.
create function private.check_dm_members()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel uuid;
  v_key text;
  v_members uuid[];
begin
  if tg_table_name = 'channels' then
    v_channel := new.id;
  elsif tg_op = 'DELETE' then
    v_channel := old.channel_id;
  else
    v_channel := new.channel_id;
  end if;
  select dm_key into v_key from public.channels where id = v_channel and kind = 'dm';
  if v_key is null then
    return null;
  end if;
  select array_agg(user_id order by user_id) into v_members
    from public.channel_members where channel_id = v_channel;
  if coalesce(array_length(v_members, 1), 0) <> 2
     or v_key <> v_members[1]::text || ':' || v_members[2]::text then
    raise exception 'a direct message has exactly its two people'
      using errcode = 'P0001', hint = 'dm_two_members';
  end if;
  return null;
end;
$$;

create constraint trigger channels_dm_two_members
  after insert on public.channels
  deferrable initially deferred
  for each row execute function private.check_dm_members();

create constraint trigger channel_members_dm_two_members
  after insert or delete on public.channel_members
  deferrable initially deferred
  for each row execute function private.check_dm_members();

-- --------------------------------------------------------------------------
-- Live events (sent as the owner: realtime.send() turns any failure into a warning)
-- --------------------------------------------------------------------------
-- The person learns they were added, removed or given another role; the channel's members learn
-- its members changed. Notification levels and read times are nobody else's business.
create function private.announce_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel uuid;
  v_user uuid;
begin
  if tg_op = 'DELETE' then
    v_channel := old.channel_id;
    v_user := old.user_id;
  else
    v_channel := new.channel_id;
    v_user := new.user_id;
  end if;
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then
    return null;
  end if;
  perform realtime.send(jsonb_build_object('channel_id', v_channel), 'membership_changed', 'user:' || v_user::text, true);
  perform realtime.send(jsonb_build_object('channel_id', v_channel), 'channel_changed', 'channel:' || v_channel::text, true);
  return null;
end;
$$;

create trigger channel_members_announce
  after insert or delete or update of role on public.channel_members
  for each row execute function private.announce_membership();

create function private.announce_channel_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('channel_id', new.id), 'channel_changed', 'channel:' || new.id::text, true);
  return null;
end;
$$;

create trigger channels_announce_change
  after update of name, topic, kind, archived_at on public.channels
  for each row
  when (
    (old.name, old.topic, old.kind, old.archived_at)
    is distinct from (new.name, new.topic, new.kind, new.archived_at)
  )
  execute function private.announce_channel_change();

revoke execute on function
  private.add_channel_creator(), private.stamp_archived_at(), private.first_member_becomes_admin(),
  private.guard_member_change(), private.keep_a_channel_admin(), private.check_dm_members(),
  private.announce_membership(), private.announce_channel_change()
  from public, anon, authenticated;

-- Who receives `channel:<id>`: its active members (a company admin only as a member, as for
-- messages). Brought forward from M1, which adds the message events to the same topic.
create policy "Active members receive their channel's topic"
  on realtime.messages for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select private.is_active())
    and (select private.is_member_of_topic(realtime.topic()))
  );

-- --------------------------------------------------------------------------
-- Removal from FMRoom, extended to channels (A6's function, same signature and grants)
-- --------------------------------------------------------------------------
create or replace function public.remove_person(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel uuid;
begin
  update public.profiles set status = 'removed' where id = p_user_id;
  if not found then
    raise exception 'no such person' using errcode = 'P0002', hint = 'not_found';
  end if;

  -- Where they are a channel's only admin, the member who joined first takes over.
  for v_channel in
    select m.channel_id
    from public.channel_members m
    join public.channels c on c.id = m.channel_id
    where m.user_id = p_user_id and m.role = 'admin' and c.kind <> 'dm'
      and not exists (
        select 1 from public.channel_members o
        where o.channel_id = m.channel_id and o.role = 'admin' and o.user_id <> p_user_id
      )
  loop
    update public.channel_members set role = 'admin'
    where channel_id = v_channel
      and user_id = (
        select user_id from public.channel_members
        where channel_id = v_channel and user_id <> p_user_id
        order by joined_at, user_id
        limit 1
      );
  end loop;

  -- Out of every channel; their direct messages keep them, so those stay readable for the other.
  perform set_config('fmroom.removing_person', 'on', true);
  delete from public.channel_members m
    using public.channels c
    where m.user_id = p_user_id and c.id = m.channel_id and c.kind <> 'dm';
  perform set_config('fmroom.removing_person', 'off', true);

  delete from auth.sessions where user_id = p_user_id;
  perform realtime.send('{}'::jsonb, 'access_revoked', 'user:' || p_user_id::text, true);
end;
$$;
