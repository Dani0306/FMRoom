-- O7 (038): task notices. Every change a person makes to a task leaves a quiet line in its
-- conversation: a message of kind `task`, written by the database (never by the browser), with an
-- empty body and a snapshot of the change in `task_event`. Quiet: never unread, never pushed, never
-- the sidebar's preview, never the conversation's last activity. Nobody edits, deletes or answers one.
-- Tests: supabase/tests/database/task_notices.test.sql.

create type public.message_kind as enum ('text', 'task');

alter table public.messages
  add column kind public.message_kind not null default 'text',
  add column task_event jsonb,
  -- A notice has its snapshot, an empty body and answers nothing; a message people write has none.
  add constraint messages_task_event_by_kind check (
    (kind = 'task') = (task_event is not null)
    and (
      kind = 'text'
      or (
        body = ''
        and reply_to_id is null
        and jsonb_typeof(task_event) = 'object'
        and task_event ->> 'action' in ('created', 'status', 'owner', 'due', 'deleted')
      )
    )
  );

-- Readable as any column (channel_messages() passes whole rows, which needs select on every
-- column). No insert or update grant: the browser can never write either.
grant select (kind, task_event) on table public.messages to authenticated;

-- --------------------------------------------------------------------------
-- Writing the notices
-- --------------------------------------------------------------------------
-- One notice: by the person who acted, at the database's clock. clock_timestamp(), not now(), so
-- several notices from one edit read in the order they were written.
create function private.insert_task_notice(p_task public.tasks, p_action text, p_actor uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.messages (id, channel_id, author_id, body, kind, task_event, created_at)
  values (
    gen_random_uuid(), p_task.channel_id, p_actor, '', 'task',
    jsonb_build_object(
      'task_id', p_task.id,
      'action', p_action,
      'title', p_task.title,
      'status', p_task.status,
      'owner_id', p_task.owner_id,
      'due_date', p_task.due_date
    ),
    clock_timestamp()
  );
$$;

-- After each change to a task, as the database: created; owner, due date and status changed (in
-- that order, one notice each); deleted. Only a person's change leaves one (no auth.uid(): a cascade
-- from deleting a profile, or the owner's SQL). A task deleted because its channel is being deleted
-- leaves none: the channel is already gone, and a notice there would fail the whole delete.
create function private.write_task_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    return null;
  end if;
  if tg_op = 'INSERT' then
    perform private.insert_task_notice(new, 'created', v_actor);
  elsif tg_op = 'UPDATE' then
    if new.owner_id is distinct from old.owner_id then
      perform private.insert_task_notice(new, 'owner', v_actor);
    end if;
    if new.due_date is distinct from old.due_date then
      perform private.insert_task_notice(new, 'due', v_actor);
    end if;
    if new.status is distinct from old.status then
      perform private.insert_task_notice(new, 'status', v_actor);
    end if;
  elsif exists (select 1 from public.channels where id = old.channel_id) then
    perform private.insert_task_notice(old, 'deleted', v_actor);
  end if;
  return null;
end;
$$;

create trigger tasks_write_notice
  after insert or update or delete on public.tasks
  for each row execute function private.write_task_notice();

revoke execute on function private.insert_task_notice(public.tasks, text, uuid), private.write_task_notice() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- Nobody changes or answers a notice
-- --------------------------------------------------------------------------
create or replace function private.guard_message_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A task notice (O7) is the database's record: through the API nobody edits or deletes one,
  -- its author and the channel's admins included.
  if old.kind = 'task' and current_user in ('authenticated', 'anon') then
    raise exception 'a task notice cannot change' using errcode = '42501', hint = 'task_notice';
  end if;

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

-- A reply answers a message people wrote, never a notice: checked on every insert, whether through
-- send_message() or the table. Run as the caller: a target it cannot read is refused elsewhere.
create function private.check_reply_target()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reply_to_id is not null and exists (
    select 1 from public.messages where id = new.reply_to_id and kind = 'task'
  ) then
    raise exception 'a task notice cannot be answered' using errcode = '22023', hint = 'reply_to_notice';
  end if;
  return new;
end;
$$;

create trigger messages_check_reply_target
  before insert on public.messages
  for each row execute function private.check_reply_target();

revoke execute on function private.check_reply_target() from public, anon;

-- --------------------------------------------------------------------------
-- Quiet: no last activity, no unread, no preview, no push
-- --------------------------------------------------------------------------
create or replace function private.touch_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'task' then
    return null;
  end if;
  update public.channels
    set last_message_at = greatest(coalesce(last_message_at, new.created_at), new.created_at)
    where id = new.channel_id;
  return null;
end;
$$;

-- The message as the app holds it: now with its kind and a notice's snapshot.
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
    'task_event', p_message.task_event
  );
$$;

-- The sidebar: unread counts and the preview are of messages people wrote.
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
          and u.kind = 'text'
          and u.author_id is distinct from m.user_id
        limit 100
      ) unread
    ),
    -- Those that mention me: one range of my mentions in this conversation, from my read marker.
    (
      select count(*)::integer from (
        select 1 from public.mentions mm
        where mm.user_id = m.user_id
          and mm.channel_id = c.id
          and mm.created_at > m.last_read_at
        limit 100
      ) mentioned
    )
  from public.channel_members m
  join public.channels c on c.id = m.channel_id
  -- The newest message that is not deleted: one step down the page index per channel.
  left join lateral (
    select msg.body, msg.author_id
    from public.messages msg
    where msg.channel_id = c.id and msg.deleted_at is null and msg.kind = 'text'
    order by msg.created_at desc, msg.id desc
    limit 1
  ) last on true
  where m.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, m.joined_at) desc, c.id;
$$;

-- Who is told: never about a notice.
create or replace function private.push_audience(p_message uuid, p_focus boolean)
returns table (subscription_id uuid, endpoint text, p256dh text, auth text, locale public.profile_locale)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.endpoint, s.p256dh, s.auth, p.locale
  from public.messages msg
  join public.channel_members m on m.channel_id = msg.channel_id and m.user_id <> msg.author_id
  join public.profiles p on p.id = m.user_id and p.status = 'active'
  join public.push_subscriptions s on s.user_id = m.user_id
  where msg.id = p_message
    and msg.deleted_at is null
    and msg.kind = 'text'
    and (
      m.notify = 'all'
      or (m.notify = 'mentions' and exists (
        select 1 from public.mentions mm where mm.message_id = msg.id and mm.user_id = m.user_id
      ))
    )
    and (not p_focus or not exists (
      select 1 from public.channel_focus f
      where f.user_id = m.user_id and f.channel_id = msg.channel_id and f.until > now()
    ));
$$;
