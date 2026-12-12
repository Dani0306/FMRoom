-- M9 (039): reactions. Eight emojis; one of each per person per message. The browser names the
-- message and the emoji; the database sets the channel (from the message), the person and the time.
-- Members read; the person adds and takes back their own where they may write; never on a deleted
-- message or a task notice; deleted with the message. Live through reaction_changed, which carries
-- the message's whole list. Never unread, never pushed.
-- Tests: supabase/tests/database/reactions.test.sql.

create type public.reaction_emoji as enum ('thumbs_up', 'heart', 'laugh', 'wow', 'sad', 'pray', 'fire', 'check');

create table public.reactions (
  message_id uuid not null references public.messages (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  emoji public.reaction_emoji not null,
  created_at timestamptz not null default now(),
  -- Once per person per emoji per message: the database's guarantee, with no read before the write.
  primary key (message_id, user_id, emoji)
);
create index reactions_channel_id_idx on public.reactions (channel_id);
create index reactions_user_id_idx on public.reactions (user_id);
alter table public.reactions enable row level security;

revoke all on table public.reactions from anon, authenticated;
grant select, delete on table public.reactions to authenticated;
-- Only the message and the emoji: the rest is the database's.
grant insert (message_id, emoji) on table public.reactions to authenticated;

-- What the database decides about a reaction. Run as the caller: it reads only a message the person
-- may read (one they may not leaves the channel empty, and the insert is refused).
create function private.stamp_reaction()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_channel uuid;
  v_kind public.message_kind;
  v_deleted timestamptz;
begin
  select channel_id, kind, deleted_at into v_channel, v_kind, v_deleted
  from public.messages where id = new.message_id;
  if v_channel is null then
    raise exception 'that message cannot be read' using errcode = '42501';
  end if;
  if v_deleted is not null or v_kind = 'task' then
    raise exception 'that message takes no reactions' using errcode = '23514', hint = 'no_reactions';
  end if;
  new.channel_id := v_channel;
  if current_user in ('authenticated', 'anon') then
    new.user_id := (select auth.uid());
  end if;
  new.created_at := now();
  return new;
end;
$$;

create trigger reactions_stamp
  before insert on public.reactions
  for each row execute function private.stamp_reaction();

create policy "Members see their conversations' reactions"
  on public.reactions for select
  to authenticated
  using ((select private.is_active()) and private.is_member(channel_id));

create policy "Members react where they may write"
  on public.reactions for insert
  to authenticated
  with check ((select private.is_active()) and user_id = (select auth.uid()) and private.can_write(channel_id));

create policy "People take back their own reactions where they may write"
  on public.reactions for delete
  to authenticated
  using ((select private.is_active()) and user_id = (select auth.uid()) and private.can_write(channel_id));

-- --------------------------------------------------------------------------
-- A message's reactions, as the app holds them
-- --------------------------------------------------------------------------
-- One indexed range by message id (the key's prefix). Run as the caller from message_json() (its
-- policies apply), and as the owner from the announcement.
create function private.message_reactions(p_message uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('emoji', r.emoji, 'users', r.users) order by r.emoji), '[]'::jsonb)
  from (
    select emoji, jsonb_agg(user_id order by created_at, user_id) as users
    from public.reactions
    where message_id = p_message
    group by emoji
  ) r;
$$;

revoke execute on function private.stamp_reaction(), private.message_reactions(uuid) from public, anon;
grant execute on function private.message_reactions(uuid) to authenticated;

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
    'attachments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'kind', a.kind,
        'storage_path', a.storage_path,
        'thumb_path', a.thumb_path,
        'file_name', a.file_name,
        'mime_type', a.mime_type,
        'size_bytes', a.size_bytes,
        'width', a.width,
        'height', a.height,
        'duration_ms', a.duration_ms,
        'waveform', a.waveform
      ) order by a.position)
      from public.attachments a
      where a.message_id = p_message.id
    ), '[]'::jsonb),
    -- Who it mentions (O2): written by the database from the body.
    'mentions', coalesce((select jsonb_agg(mm.user_id order by mm.user_id) from public.mentions mm where mm.message_id = p_message.id), '[]'::jsonb),
    -- A task notice (O7): its kind and its snapshot; `text` and null for every message people write.
    'kind', p_message.kind,
    'task_event', p_message.task_event,
    -- Its reactions (M9): one entry per emoji in use, in the fixed set's order.
    'reactions', private.message_reactions(p_message.id)
  );
$$;

-- --------------------------------------------------------------------------
-- reaction_changed: the message's whole list after each change
-- --------------------------------------------------------------------------
-- A list, not "Ana added 👍": applied twice it changes nothing, and a missed one is corrected by the
-- refetch after a reconnect. Nothing for a deleted message (its message_updated says enough).
create function private.announce_reactions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message uuid := coalesce(new.message_id, old.message_id);
  v_channel uuid := coalesce(new.channel_id, old.channel_id);
begin
  if exists (select 1 from public.messages where id = v_message and deleted_at is null) then
    perform realtime.send(
      jsonb_build_object('message_id', v_message, 'channel_id', v_channel, 'reactions', private.message_reactions(v_message)),
      'reaction_changed', 'channel:' || v_channel::text, true
    );
  end if;
  return null;
end;
$$;

create trigger reactions_announce
  after insert or delete on public.reactions
  for each row execute function private.announce_reactions();

-- A deleted message loses its reactions.
create function private.clear_reactions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.reactions where message_id = new.id;
  return null;
end;
$$;

create trigger messages_clear_reactions
  after update of deleted_at on public.messages
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function private.clear_reactions();

revoke execute on function private.announce_reactions(), private.clear_reactions() from public, anon, authenticated;
