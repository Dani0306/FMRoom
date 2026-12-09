-- M2: channel_messages(), one page of a conversation in one request.
-- Up to 50 messages before a given (created_at, id), newest first, as the app holds them. The row
-- comparison is what the page index serves as one range, however deep the page. Runs as the
-- caller: the message policies decide. Tests: supabase/tests/database/messages.test.sql.
create function public.channel_messages(
  p_channel_id uuid,
  p_before_created_at timestamptz default null,
  p_before_id uuid default null
)
returns setof jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.message_json(m)
  from public.messages m
  where m.channel_id = p_channel_id
    and (
      p_before_created_at is null
      or (m.created_at, m.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
    )
  order by m.created_at desc, m.id desc
  limit 50;
$$;

revoke execute on function public.channel_messages(uuid, timestamptz, uuid) from public, anon;
grant execute on function public.channel_messages(uuid, timestamptz, uuid) to authenticated;
