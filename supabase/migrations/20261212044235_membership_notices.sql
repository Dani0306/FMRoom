-- C6 (042): membership notices. A quiet line in a channel when someone joins, is added, is removed or
-- leaves: a message of kind `member`, written by the database, with its snapshot in `member_event`.
-- Quiet like O7's: never unread, never pushed, never the preview or the last activity. Every place
-- that excluded `task` now excludes anything but `text`, so a future notice kind is quiet by default.
-- Tests: supabase/tests/database/membership_notices.test.sql.

alter table public.messages add column member_event jsonb;
grant select (member_event) on table public.messages to authenticated;

-- Each kind has exactly its own snapshot; neither notice has a body or answers anything.
alter table public.messages drop constraint messages_task_event_by_kind;
alter table public.messages add constraint messages_notice_by_kind check (
  (kind = 'task') = (task_event is not null)
  and (kind = 'member') = (member_event is not null)
  and (kind = 'text' or (body = '' and reply_to_id is null))
  and (kind <> 'task' or (jsonb_typeof(task_event) = 'object' and task_event ->> 'action' in ('created', 'status', 'owner', 'due', 'deleted')))
  and (kind <> 'member' or (jsonb_typeof(member_event) = 'object' and member_event ->> 'action' in ('joined', 'added', 'removed', 'left') and member_event ? 'user_id'))
);

-- --------------------------------------------------------------------------
-- Writing the notices
-- --------------------------------------------------------------------------
-- After a membership row is added or deleted, as the database. Who acted tells the action: the member
-- themselves (joined, left) or someone else (added, removed); removal from FMRoom (remove_person()'s
-- setting, no caller) is `removed` with no actor. Nothing for a direct message, for a channel's creator
-- as it is made (the channel and the row share now()), for a channel being deleted, or with no caller
-- and no removal under way (a profile's cascade, the owner's SQL).
create function private.write_member_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_removing boolean := coalesce(current_setting('fmroom.removing_person', true), '') = 'on';
  v_channel uuid;
  v_user uuid;
  v_kind public.channel_kind;
  v_created timestamptz;
  v_creator uuid;
  v_action text;
begin
  if tg_op = 'INSERT' then
    v_channel := new.channel_id;
    v_user := new.user_id;
  else
    v_channel := old.channel_id;
    v_user := old.user_id;
  end if;
  select kind, created_at, created_by into v_kind, v_created, v_creator from public.channels where id = v_channel;
  if v_kind is null or v_kind = 'dm' then
    return null;
  end if;
  if v_actor is null and not v_removing then
    return null;
  end if;
  if tg_op = 'INSERT' then
    if v_user = v_creator and v_created = now() then
      return null;
    end if;
    v_action := case when v_actor = v_user then 'joined' else 'added' end;
  else
    v_action := case when v_actor = v_user then 'left' else 'removed' end;
  end if;
  insert into public.messages (id, channel_id, author_id, body, kind, member_event, created_at)
  values (
    gen_random_uuid(), v_channel, coalesce(v_actor, v_user), '', 'member',
    jsonb_build_object('action', v_action, 'user_id', v_user, 'actor_id', case when v_actor is distinct from v_user then v_actor end),
    clock_timestamp()
  );
  return null;
end;
$$;

create trigger channel_members_write_notice
  after insert or delete on public.channel_members
  for each row execute function private.write_member_notice();

revoke execute on function private.write_member_notice() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- Quiet, unchangeable and unanswerable: anything that is not `text`
-- --------------------------------------------------------------------------
create or replace function private.guard_message_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A notice (O7's tasks, C6's members) is the database's record: through the API nobody edits or
  -- deletes one, its author and the channel's admins included.
  if old.kind <> 'text' and current_user in ('authenticated', 'anon') then
    raise exception 'a notice cannot change' using errcode = '42501', hint = 'notice';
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

create or replace function private.check_reply_target()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reply_to_id is not null and exists (
    select 1 from public.messages where id = new.reply_to_id and kind <> 'text'
  ) then
    raise exception 'a notice cannot be answered' using errcode = '22023', hint = 'reply_to_notice';
  end if;
  return new;
end;
$$;

create or replace function private.touch_channel()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind <> 'text' then
    return null;
  end if;
  update public.channels
    set last_message_at = greatest(coalesce(last_message_at, new.created_at), new.created_at)
    where id = new.channel_id;
  return null;
end;
$$;

create or replace function private.stamp_reaction()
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
  if v_deleted is not null or v_kind <> 'text' then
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

-- The message as the app holds it: now with a membership notice's snapshot.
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
    -- A membership notice (C6): who, and who did it.
    'member_event', p_message.member_event,
    -- Its reactions (M9): one entry per emoji in use, in the fixed set's order.
    'reactions', private.message_reactions(p_message.id)
  );
$$;
