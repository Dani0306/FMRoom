-- C4: Browse, and a member count in the sidebar's function.
-- Tests: supabase/tests/database/browse.test.sql and my_channels.test.sql.

-- browse_channels(): the public, non-archived channels I am not in, with their member count, in
-- one request. "Not in" is an anti-join (not exists), which PostgREST's filters cannot express.
-- Runs as the caller: the channel policies decide what it returns.
create function public.browse_channels()
returns table (
  id uuid,
  name text,
  topic text,
  member_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    c.name,
    c.topic,
    (select count(*)::integer from public.channel_members m where m.channel_id = c.id)
  from public.channels c
  where c.kind = 'public'
    and c.archived_at is null
    and not exists (
      select 1 from public.channel_members mine
      where mine.channel_id = c.id and mine.user_id = (select auth.uid())
    )
  order by lower(c.name), c.id;
$$;

revoke execute on function public.browse_channels() from public, anon;
grant execute on function public.browse_channels() to authenticated;

-- my_channels() gains member_count (the channel header shows it, kept current by the refetch on
-- channel_changed). A function's columns cannot change in place: drop it and create it again.
drop function public.my_channels();

create function public.my_channels()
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
    -- A direct message: the other person. Their name and picture come from the cached directory.
    case when c.kind = 'dm' then (
      select o.user_id from public.channel_members o
      where o.channel_id = c.id and o.user_id <> m.user_id
    ) end,
    (select count(*)::integer from public.channel_members a where a.channel_id = c.id),
    null::text,    -- last_message_preview (M1)
    null::uuid,    -- last_message_author_id (M1)
    0,             -- unread_count (O1)
    0              -- mention_count (O2)
  from public.channel_members m
  join public.channels c on c.id = m.channel_id
  where m.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, m.joined_at) desc, c.id;
$$;

revoke execute on function public.my_channels() from public, anon;
grant execute on function public.my_channels() to authenticated;
