-- M1: messages in the database.
-- The table and its page index; who reads, sends, edits and deletes (policies plus one guard
-- trigger); send_message(), which stores a given id once; the announcements (message_created at
-- commit, message_updated after a change); channels.last_message_at; my_channels()' preview.
-- Tests: supabase/tests/database/messages.test.sql.

-- --------------------------------------------------------------------------
-- The table
-- --------------------------------------------------------------------------
create table public.messages (
  -- Made by the browser: a send can be repeated safely, and the message on screen while
  -- sending is the stored one.
  id uuid primary key,
  channel_id uuid not null references public.channels (id) on delete cascade,
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  body text not null
    constraint messages_body_length check (char_length(body) <= 4000),
  reply_to_id uuid references public.messages (id),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  -- A deleted message keeps its row with an empty body.
  constraint messages_deleted_is_empty check (deleted_at is null or body = '')
);

comment on table public.messages is
  'Every message. Pages are read by (created_at, id), newest first, 50 at a time.';

-- Keyset pages: "the 50 before this one" is one range scan of this index, however deep.
create index messages_channel_page_idx on public.messages (channel_id, created_at desc, id desc);
-- Replies point back; the original's index is the primary key. This serves "who replied to it".
create index messages_reply_to_idx on public.messages (reply_to_id) where reply_to_id is not null;

alter table public.messages enable row level security;

revoke all on table public.messages from anon, authenticated, service_role;
grant select (id, channel_id, author_id, body, reply_to_id, created_at, edited_at, deleted_at)
  on table public.messages to authenticated;
grant insert (id, channel_id, author_id, body, reply_to_id) on table public.messages to authenticated;
-- Editing changes `body`; deleting sets `deleted_at`. The guard trigger says who may do which.
grant update (body, deleted_at) on table public.messages to authenticated;
-- No delete grant: a message is never removed, only marked deleted.
grant select, insert, update, delete on table public.messages to service_role;

-- --------------------------------------------------------------------------
-- Helpers
-- --------------------------------------------------------------------------
-- Whether I may write in a channel: a member, not archived, and in a direct message the other
-- person still active (a direct message with a removed person stays readable, not writable).
create function private.can_write(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select c.archived_at is null
      and (select private.is_member(c.id))
      and (
        c.kind <> 'dm'
        or not exists (
          select 1 from public.channel_members o
          join public.profiles p on p.id = o.user_id
          where o.channel_id = c.id and o.user_id <> (select auth.uid()) and p.status <> 'active'
        )
      )
    from public.channels c
    where c.id = p_channel
  ), false);
$$;

-- The message as the app holds it. Attachments arrive in M6, mentions in O2.
create function private.message_json(p_message public.messages)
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
    'created_at', p_message.created_at,
    'edited_at', p_message.edited_at,
    'deleted_at', p_message.deleted_at,
    'attachments', '[]'::jsonb,
    'mentions', '[]'::jsonb
  );
$$;

revoke execute on function private.can_write(uuid), private.message_json(public.messages) from public, anon;
grant execute on function private.can_write(uuid), private.message_json(public.messages) to authenticated;

-- --------------------------------------------------------------------------
-- Policies
-- --------------------------------------------------------------------------
-- "Read messages": members only; a company admin only where they are a member.
create policy "Members read their channel's messages"
  on public.messages for select
  to authenticated
  using (
    (select private.is_active()) and private.is_member(channel_id)
  );

-- "Send messages": as myself, where I may write.
create policy "Members send to channels they may write in"
  on public.messages for insert
  to authenticated
  with check (
    (select private.is_active())
    and author_id = (select auth.uid())
    and private.can_write(channel_id)
  );

-- "Edit" (own) and "Delete" (own; a channel admin or a company admin, as a member, any).
-- The guard trigger below says which of the two each may do.
create policy "Authors and channel admins change messages"
  on public.messages for update
  to authenticated
  using (
    (select private.is_active())
    and private.is_member(channel_id)
    and (author_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  )
  with check (
    (select private.is_active())
    and private.is_member(channel_id)
    and (author_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  );

-- --------------------------------------------------------------------------
-- Editing and deleting, decided and stamped
-- --------------------------------------------------------------------------
create function private.guard_message_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.deleted_at is not null then
    raise exception 'a deleted message cannot change' using errcode = '42501', hint = 'deleted';
  end if;

  if new.deleted_at is not null then
    -- Deleting: the author, or an admin of the channel (the policy has checked who). The time
    -- is the database's; the body is emptied (its files go in M6).
    new.deleted_at := now();
    new.body := '';
    new.edited_at := old.edited_at;
    return new;
  end if;

  if new.body is distinct from old.body then
    -- Editing: through the API, the author only, admins included.
    if current_user in ('authenticated', 'anon') and old.author_id is distinct from (select auth.uid()) then
      raise exception 'only its author edits a message' using errcode = '42501';
    end if;
    if btrim(new.body) = '' then
      raise exception 'a message cannot be empty' using errcode = '22023', hint = 'empty';
    end if;
    new.edited_at := now();
  end if;
  return new;
end;
$$;

create trigger messages_guard_change
  before update on public.messages
  for each row execute function private.guard_message_change();

-- --------------------------------------------------------------------------
-- The channel's last activity
-- --------------------------------------------------------------------------
create function private.touch_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.channels
    set last_message_at = greatest(coalesce(last_message_at, new.created_at), new.created_at)
    where id = new.channel_id;
  return null;
end;
$$;

create trigger messages_touch_channel
  after insert on public.messages
  for each row execute function private.touch_channel();

-- --------------------------------------------------------------------------
-- Announcements (as the owner: realtime.send() turns any failure into a warning)
-- --------------------------------------------------------------------------
-- message_created at commit: by then the message's files are written too (M6), so the event
-- carries the whole message; a send that is rolled back announces nothing.
create function private.announce_message_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  select * into v_message from public.messages where id = new.id;
  if v_message.id is null then
    return null;
  end if;
  perform realtime.send(private.message_json(v_message), 'message_created', 'channel:' || v_message.channel_id::text, true);
  return null;
end;
$$;

create constraint trigger messages_announce_created
  after insert on public.messages
  deferrable initially deferred
  for each row execute function private.announce_message_created();

-- message_updated right after an edit or a delete.
create function private.announce_message_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(private.message_json(new), 'message_updated', 'channel:' || new.channel_id::text, true);
  return null;
end;
$$;

create trigger messages_announce_updated
  after update of body, deleted_at on public.messages
  for each row execute function private.announce_message_updated();

revoke execute on function
  private.guard_message_change(), private.touch_channel(),
  private.announce_message_created(), private.announce_message_updated()
  from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- send_message(): the one way the app sends
-- --------------------------------------------------------------------------
create function public.send_message(
  p_id uuid,
  p_channel_id uuid,
  p_body text,
  p_reply_to_id uuid default null,
  p_attachments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_message public.messages;
begin
  if jsonb_array_length(coalesce(p_attachments, '[]'::jsonb)) > 0 then
    raise exception 'attachments arrive in M6' using errcode = '0A000';
  end if;
  if btrim(coalesce(p_body, '')) = '' then
    raise exception 'a message cannot be empty' using errcode = '22023', hint = 'empty';
  end if;
  if p_reply_to_id is not null and not exists (
    select 1 from public.messages where id = p_reply_to_id and channel_id = p_channel_id
  ) then
    raise exception 'a reply answers a message of the same channel' using errcode = '22023', hint = 'reply_elsewhere';
  end if;

  -- Sending the same id again (a retry after a lost answer) stores nothing new.
  insert into public.messages (id, channel_id, author_id, body, reply_to_id)
  values (p_id, p_channel_id, (select auth.uid()), p_body, p_reply_to_id)
  on conflict (id) do nothing;

  select * into v_message from public.messages where id = p_id;
  if v_message.id is null
     or v_message.author_id is distinct from (select auth.uid())
     or v_message.channel_id <> p_channel_id then
    raise exception 'that message id is taken' using errcode = '23505', hint = 'id_taken';
  end if;
  return private.message_json(v_message);
end;
$$;

revoke execute on function public.send_message(uuid, uuid, text, uuid, jsonb) from public, anon;
grant execute on function public.send_message(uuid, uuid, text, uuid, jsonb) to authenticated;

-- --------------------------------------------------------------------------
-- my_channels(): the last message's preview and author (same columns)
-- --------------------------------------------------------------------------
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
    0,             -- unread_count (O1)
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
