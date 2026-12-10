-- O6: tasks. A conversation's to-do list: a title, an owner (a member), an optional due date and a
-- status. Any member creates, edits and moves a task; its creator, the conversation's admins and
-- a company admin who is a member delete it; nothing changes in an archived conversation. Every
-- change is announced on the conversation's topic (task_changed); giving someone a task tells
-- them as a mention would (O4's push path, with a task request).

create type public.task_status as enum ('todo', 'doing', 'done');

create table public.tasks (
  -- Made by the browser, as a message's: a create can be repeated, and nothing needs RETURNING.
  id uuid primary key,
  channel_id uuid not null references public.channels (id) on delete cascade,
  title text not null constraint tasks_title_length check (char_length(title) between 1 and 200 and title = btrim(title)),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  due_date date,
  status public.task_status not null default 'todo',
  source_message_id uuid references public.messages (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
create index tasks_channel_status_due_idx on public.tasks (channel_id, status, due_date);
create index tasks_owner_status_due_idx on public.tasks (owner_id, status, due_date);
create index tasks_source_message_id_idx on public.tasks (source_message_id);
create index tasks_created_by_idx on public.tasks (created_by);
alter table public.tasks enable row level security;

-- What the database decides about a task, whoever writes it: who made it, its times, when it was
-- done, and that its owner is an active member and its message is of the same conversation.
-- Run as the caller (not security definer): inside a definer function current_user is the owner,
-- so it could never tell a request from the API; and the checks read only what a member may read.
create function private.stamp_task()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if current_user in ('authenticated', 'anon') then
      new.created_by := (select auth.uid());
    end if;
    new.created_at := now();
  else
    new.id := old.id;
    new.channel_id := old.channel_id;
    new.created_by := old.created_by;
    new.created_at := old.created_at;
    new.source_message_id := old.source_message_id;
  end if;
  new.updated_at := now();

  if new.status = 'done' then
    new.completed_at := case when tg_op = 'UPDATE' and old.status = 'done' then old.completed_at else now() end;
  else
    new.completed_at := null;
  end if;

  if (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) and not exists (
    select 1
    from public.channel_members m
    join public.profiles p on p.id = m.user_id and p.status = 'active'
    where m.channel_id = new.channel_id and m.user_id = new.owner_id
  ) then
    raise exception 'the owner must be an active member of the conversation' using errcode = '23514', hint = 'owner_not_member';
  end if;

  if tg_op = 'INSERT' and new.source_message_id is not null and not exists (
    select 1 from public.messages where id = new.source_message_id and channel_id = new.channel_id
  ) then
    raise exception 'the source must be a message of the same conversation' using errcode = '23514', hint = 'source_elsewhere';
  end if;
  return new;
end;
$$;

create trigger tasks_stamp
  before insert or update on public.tasks
  for each row execute function private.stamp_task();

create policy "Members see their conversations' tasks"
  on public.tasks for select
  to authenticated
  using ((select private.is_active()) and private.is_member(channel_id));

create policy "Members create tasks where they may write"
  on public.tasks for insert
  to authenticated
  with check ((select private.is_active()) and private.can_write(channel_id) and created_by = (select auth.uid()));

create policy "Members edit tasks where they may write"
  on public.tasks for update
  to authenticated
  using ((select private.is_active()) and private.can_write(channel_id))
  with check ((select private.is_active()) and private.can_write(channel_id));

-- The creator, the conversation's admins, and a company admin who is a member (is_channel_admin
-- covers company admins; can_write requires membership). Never in an archived conversation.
create policy "Creators and admins delete tasks"
  on public.tasks for delete
  to authenticated
  using (
    (select private.is_active()) and private.can_write(channel_id)
    and (created_by = (select auth.uid()) or private.is_channel_admin(channel_id))
  );

grant select, delete on table public.tasks to authenticated;
grant insert (id, channel_id, title, owner_id, due_date, status, source_message_id) on table public.tasks to authenticated;
grant update (title, owner_id, due_date, status) on table public.tasks to authenticated;

-- --------------------------------------------------------------------------
-- task_changed on the conversation's topic
-- --------------------------------------------------------------------------
create function private.task_json(p_task public.tasks)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_task.id,
    'channel_id', p_task.channel_id,
    'title', p_task.title,
    'owner_id', p_task.owner_id,
    'due_date', p_task.due_date,
    'status', p_task.status,
    'source_message_id', p_task.source_message_id,
    'created_by', p_task.created_by,
    'created_at', p_task.created_at,
    'updated_at', p_task.updated_at,
    'completed_at', p_task.completed_at
  );
$$;

create function private.announce_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform realtime.send(jsonb_build_object('id', old.id, 'channel_id', old.channel_id, 'deleted', true), 'task_changed', 'channel:' || old.channel_id::text, true);
  else
    perform realtime.send(private.task_json(new), 'task_changed', 'channel:' || new.channel_id::text, true);
  end if;
  return null;
end;
$$;

create trigger tasks_announce
  after insert or update or delete on public.tasks
  for each row execute function private.announce_task();

-- --------------------------------------------------------------------------
-- Giving someone a task tells them as a mention would (O4's path)
-- --------------------------------------------------------------------------
alter table private.push_requests alter column message_id drop not null;
alter table private.push_requests add column task_id uuid, add column actor_id uuid;
alter table private.push_requests add constraint push_requests_one_subject check (num_nonnulls(message_id, task_id) = 1);

-- The owner, unless they gave it themselves: active, a member, not muted there (`all` and
-- `mentions` both hear a task, as a mention), and with `p_focus` not looking at the conversation.
create function private.task_audience(p_task uuid, p_actor uuid, p_focus boolean)
returns table (subscription_id uuid, endpoint text, p256dh text, auth text, locale public.profile_locale)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.endpoint, s.p256dh, s.auth, p.locale
  from public.tasks t
  join public.channel_members m on m.channel_id = t.channel_id and m.user_id = t.owner_id
  join public.profiles p on p.id = t.owner_id and p.status = 'active'
  join public.push_subscriptions s on s.user_id = t.owner_id
  where t.id = p_task
    and t.owner_id is distinct from p_actor
    and m.notify <> 'none'
    and (not p_focus or not exists (
      select 1 from public.channel_focus f
      where f.user_id = t.owner_id and f.channel_id = t.channel_id and f.until > now()
    ));
$$;

create function private.request_task_push(p_task uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request uuid;
  v_url text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  if v_url is null then
    return;
  end if;
  insert into private.push_requests (task_id, actor_id) values (p_task, p_actor) returning id into v_request;
  perform net.http_post(
    url := v_url || '/functions/v1/send-push',
    body := jsonb_build_object('request', v_request),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
end;
$$;

-- When a task is created for someone, or given to someone else: the person acting is the caller
-- (the creator when the database itself writes it).
create function private.queue_task_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := coalesce((select auth.uid()), new.created_by);
begin
  if (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and exists (select 1 from private.task_audience(new.id, v_actor, false)) then
    perform private.request_task_push(new.id, v_actor);
  end if;
  return null;
end;
$$;

create trigger tasks_queue_push
  after insert or update of owner_id on public.tasks
  for each row execute function private.queue_task_push();

-- claim_push() now claims either kind of request.
create or replace function public.claim_push(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message_id uuid;
  v_task_id uuid;
  v_actor uuid;
  v_subject jsonb;
  v_recipients jsonb;
begin
  delete from private.push_requests
  where id = p_request and created_at > now() - interval '10 minutes'
  returning message_id, task_id, actor_id into v_message_id, v_task_id, v_actor;
  if v_message_id is null and v_task_id is null then
    return jsonb_build_object('found', false);
  end if;

  if v_task_id is not null then
    select jsonb_build_object(
      'channel_id', c.id,
      'kind', c.kind,
      'channel_name', c.name,
      'actor_name', coalesce(nullif(a.display_name, ''), a.username, ''),
      'title', t.title
    )
    into v_subject
    from public.tasks t
    join public.channels c on c.id = t.channel_id
    left join public.profiles a on a.id = v_actor
    where t.id = v_task_id;
    if v_subject is null then
      return jsonb_build_object('found', false);
    end if;
    select coalesce(jsonb_agg(jsonb_build_object(
      'subscription_id', r.subscription_id, 'endpoint', r.endpoint, 'p256dh', r.p256dh, 'auth', r.auth, 'locale', r.locale
    )), '[]'::jsonb)
    into v_recipients
    from private.task_audience(v_task_id, v_actor, true) r;
    return jsonb_build_object('found', true, 'task', v_subject, 'recipients', v_recipients);
  end if;

  select jsonb_build_object(
    'channel_id', c.id,
    'kind', c.kind,
    'channel_name', c.name,
    'author_name', coalesce(nullif(a.display_name, ''), a.username, ''),
    'first_line', (
      select case when char_length(l) > 120 then left(l, 119) || '…' else l end
      from (
        select btrim(line) as l
        from regexp_split_to_table(msg.body, E'\n') with ordinality as t (line, n)
        where btrim(line) <> ''
        order by n
        limit 1
      ) first
    ),
    'images', (select count(*) from public.attachments f where f.message_id = msg.id and f.kind = 'image'),
    'files', (select count(*) from public.attachments f where f.message_id = msg.id and f.kind = 'file'),
    'voice', (select count(*) from public.attachments f where f.message_id = msg.id and f.kind = 'voice')
  )
  into v_subject
  from public.messages msg
  join public.channels c on c.id = msg.channel_id
  join public.profiles a on a.id = msg.author_id
  where msg.id = v_message_id;
  if v_subject is null then
    return jsonb_build_object('found', false);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'subscription_id', r.subscription_id, 'endpoint', r.endpoint, 'p256dh', r.p256dh, 'auth', r.auth, 'locale', r.locale
  )), '[]'::jsonb)
  into v_recipients
  from private.push_audience(v_message_id, true) r;
  return jsonb_build_object('found', true, 'message', v_subject, 'recipients', v_recipients);
end;
$$;

revoke execute on function private.stamp_task(), private.task_json(public.tasks), private.announce_task(),
  private.task_audience(uuid, uuid, boolean), private.request_task_push(uuid, uuid), private.queue_task_push()
  from public, anon, authenticated;
