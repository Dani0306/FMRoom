-- M5: replies. A message as the app holds it carries a short quote of the message it answers,
-- built here, so pages, sends and live events all draw it with no second request. And
-- channel_messages_through() brings, in one request, everything between the oldest message
-- loaded and a quoted original, however far back. Tests: supabase/tests/database/replies.test.sql.

-- The quote: the original's id, author, first 140 characters (empty once deleted), time, and
-- whether it was deleted. A reply and its original are always in the same channel (send_message
-- refuses otherwise), so whoever reads the reply may read the quote. Run with the caller's rights
-- (a page) or the owner's (an event sent by a trigger): either way one primary-key lookup.
create or replace function private.message_json(p_message public.messages)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_message.id,
    'channel_id', p_message.channel_id,
    'author_id', p_message.author_id,
    'body', p_message.body,
    'reply_to_id', p_message.reply_to_id,
    'reply_to', (
      select jsonb_build_object(
        'id', o.id,
        'author_id', o.author_id,
        'body', left(o.body, 140),
        'created_at', o.created_at,
        'deleted', o.deleted_at is not null
      )
      from public.messages o
      where o.id = p_message.reply_to_id
    ),
    'created_at', p_message.created_at,
    'edited_at', p_message.edited_at,
    'deleted_at', p_message.deleted_at,
    'attachments', '[]'::jsonb,
    'mentions', '[]'::jsonb
  );
$$;

-- Everything older than the cursor down to and including a message of the channel, newest first,
-- rounded up to whole pages of 50 (so "load older" goes on from there), at most 1,000. Nothing
-- when that message is not one I can read in this channel, or is not older than the cursor.
-- Run as the caller: the message policies decide. The count and the rows are both one range of
-- the page index, (channel_id, created_at desc, id desc).
create function public.channel_messages_through(
  p_channel_id uuid,
  p_before_created_at timestamptz,
  p_before_id uuid,
  p_through_id uuid
)
returns setof jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_through_at timestamptz;
  v_count integer;
begin
  select m.created_at into v_through_at
  from public.messages m
  where m.id = p_through_id and m.channel_id = p_channel_id;
  if v_through_at is null then
    return;
  end if;

  select count(*) into v_count
  from public.messages m
  where m.channel_id = p_channel_id
    and (
      p_before_created_at is null
      or (m.created_at, m.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
    )
    and (m.created_at, m.id) >= (v_through_at, p_through_id);
  if v_count = 0 then
    return;
  end if;

  return query
    select private.message_json(m)
    from public.messages m
    where m.channel_id = p_channel_id
      and (
        p_before_created_at is null
        or (m.created_at, m.id) < (p_before_created_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
      )
    order by m.created_at desc, m.id desc
    limit least(ceil(v_count / 50.0)::integer * 50, 1000);
end;
$$;

revoke execute on function public.channel_messages_through(uuid, timestamptz, uuid, uuid) from public, anon;
grant execute on function public.channel_messages_through(uuid, timestamptz, uuid, uuid) to authenticated;
