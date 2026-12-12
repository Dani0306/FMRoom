-- O8 (040): tasks for everyone. A task with no owner is everyone's in its conversation: it shows in
-- every member's /tasks, any member moves it (O6's policies already allow that), and giving it tells
-- every member but the giver. The owner check applies only to a named owner.
-- Tests: supabase/tests/database/tasks_everyone.test.sql.

alter table public.tasks alter column owner_id drop not null;
comment on column public.tasks.owner_id is 'The person it is given to; null means everyone in the conversation (O8).';

create or replace function private.stamp_task()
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

  -- A named owner must be an active member; no owner means everyone in the conversation (O8).
  if new.owner_id is not null and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id) and not exists (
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

create or replace function private.task_audience(p_task uuid, p_actor uuid, p_focus boolean)
returns table (subscription_id uuid, endpoint text, p256dh text, auth text, locale public.profile_locale)
language sql
stable
security definer
set search_path = ''
as $$
  -- The owner, or with no owner everyone in the conversation (O8); never the person who gave it.
  select s.id, s.endpoint, s.p256dh, s.auth, p.locale
  from public.tasks t
  join public.channel_members m on m.channel_id = t.channel_id and (t.owner_id is null or m.user_id = t.owner_id)
  join public.profiles p on p.id = m.user_id and p.status = 'active'
  join public.push_subscriptions s on s.user_id = m.user_id
  where t.id = p_task
    and m.user_id is distinct from p_actor
    and m.notify <> 'none'
    and (not p_focus or not exists (
      select 1 from public.channel_focus f
      where f.user_id = m.user_id and f.channel_id = t.channel_id and f.until > now()
    ));
$$;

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
      'title', t.title,
      -- Given to everyone (O8): the text says so.
      'everyone', t.owner_id is null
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
    'voice', (select count(*) from public.attachments f where f.message_id = msg.id and f.kind = 'voice'),
    'videos', (select count(*) from public.attachments f where f.message_id = msg.id and f.kind = 'video')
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
