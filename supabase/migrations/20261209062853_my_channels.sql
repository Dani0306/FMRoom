-- C2: my_channels(), the whole sidebar in one request.
-- Runs with the caller's rights (security invoker): the channel policies decide what it returns.
-- M1 (last message), O1 (unread) and O2 (mentions) replace its body with the same columns, so the
-- app does not change when they arrive. Tests: supabase/tests/database/my_channels.test.sql.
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
