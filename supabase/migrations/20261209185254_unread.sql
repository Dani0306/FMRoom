-- O1: unread markers. my_channels() counts what I have not read; mark_read() moves my read marker to
-- the newest message I have seen (the server's time on it), never backwards and never past the
-- clock; only I change it; my other sessions hear read_changed on user:<me>.
-- Tests: supabase/tests/database/unread.test.sql.

create or replace function public.my_channels()
returns table (
  id uuid,
  kind public.channel_kind,
  name text,
  topic text,
  archived_at timestamptz,
  last_message_at timestamptz,
  role public.channel_role,
  notify public.notify_level,
  last_read_at timestamptz,
  joined_at timestamptz,
  dm_user_id uuid,
  member_count integer,
  last_message_preview text,
  last_message_author_id uuid,
  unread_count integer,
  mention_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    c.kind,
    c.name,
    c.topic,
    c.archived_at,
    c.last_message_at,
    m.role,
    m.notify,
    m.last_read_at,
    m.joined_at,
    case when c.kind = 'dm' then (
      select o.user_id from public.channel_members o
      where o.channel_id = c.id and o.user_id <> m.user_id
    ) end,
    (select count(*)::integer from public.channel_members a where a.channel_id = c.id),
    left(last.body, 140),
    last.author_id,
    -- Others' messages after my last read, not deleted: a range of the page index from my
    -- last_read_at, stopped at 100 (the sidebar reads "99+").
    (
      select count(*)::integer from (
        select 1 from public.messages u
        where u.channel_id = c.id
          and u.created_at > m.last_read_at
          and u.deleted_at is null
          and u.author_id is distinct from m.user_id
        limit 100
      ) unread
    ),
    0              -- mention_count (O2)
  from public.channel_members m
  join public.channels c on c.id = m.channel_id
  -- The newest message that is not deleted: one step down the page index per channel.
  left join lateral (
    select msg.body, msg.author_id
    from public.messages msg
    where msg.channel_id = c.id and msg.deleted_at is null
    order by msg.created_at desc, msg.id desc
    limit 1
  ) last on true
  where m.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, m.joined_at) desc, c.id;
$$;

-- Only the person changes their read marker (as for their notifications); roles stay the admins'.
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
  if new.notify is distinct from old.notify and new.user_id is distinct from (select auth.uid()) then
    raise exception 'only the person changes their notifications' using errcode = '42501';
  end if;
  if new.last_read_at is distinct from old.last_read_at and new.user_id is distinct from (select auth.uid()) then
    raise exception 'only the person changes what they have read' using errcode = '42501';
  end if;
  return new;
end;
$$;

grant update (last_read_at) on table public.channel_members to authenticated;

-- Moves my read marker in a conversation I am in to `through`: never backwards, never past now.
-- Run as the caller: the update policy (my own row) and the guard decide.
create function public.mark_read(p_channel_id uuid, p_through timestamptz default now())
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_read timestamptz;
begin
  if not (select private.is_active()) then
    raise exception 'only active people read' using errcode = '42501';
  end if;
  update public.channel_members
  set last_read_at = greatest(last_read_at, least(coalesce(p_through, now()), now()))
  where channel_id = p_channel_id and user_id = (select auth.uid())
  returning last_read_at into v_read;
  if v_read is null then
    raise exception 'not a member of that conversation' using errcode = '42501';
  end if;
  return v_read;
end;
$$;

revoke execute on function public.mark_read(uuid, timestamptz) from public, anon;
grant execute on function public.mark_read(uuid, timestamptz) to authenticated;

-- My other sessions learn what I read (sent as the owner: realtime.send() turns failures into
-- warnings). Only when the marker moved; nobody else is told.
create function private.announce_read()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('channel_id', new.channel_id, 'last_read_at', new.last_read_at),
    'read_changed', 'user:' || new.user_id::text, true
  );
  return null;
end;
$$;

create trigger channel_members_announce_read
  after update of last_read_at on public.channel_members
  for each row
  when (old.last_read_at is distinct from new.last_read_at)
  execute function private.announce_read();

revoke execute on function private.announce_read() from public, anon, authenticated;
