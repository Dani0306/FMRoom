-- 037: videos. A video carries its size and length, read on the device before upload, and may
-- carry a poster (a frame drawn on the device, in thumb_path). It plays in the conversation.

-- The 5-minute range was the voice note's; a video may last up to an hour (it is still 25 MB
-- at most, like any file).
alter table public.attachments drop constraint attachments_duration_range;
alter table public.attachments
  add constraint attachments_duration_range check (
    duration_ms is null
    or (kind = 'video' and duration_ms between 0 and 3600000)
    or (kind <> 'video' and duration_ms between 0 and 300000)
  );

alter table public.attachments
  add constraint attachments_video_has_shape check (
    kind <> 'video' or (width is not null and height is not null and duration_ms is not null)
  );

-- Search's Files tab (O5) finds videos too, by any part of their name (never voice notes, whose
-- names are the app's).
create or replace function private.matching_files(p_patterns text[], p_channel_id uuid, p_before_created_at timestamptz, p_before_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
  from public.attachments a
  join public.messages m on m.id = a.message_id
  where private.fold(a.file_name) like p_patterns[1]
    and private.fold(a.file_name) like all (p_patterns)
    and a.kind in ('image', 'file', 'video')
    and m.deleted_at is null
    and (select private.is_active())
    and a.channel_id in (select cm.channel_id from public.channel_members cm where cm.user_id = (select auth.uid()))
    and (p_channel_id is null or a.channel_id = p_channel_id)
    and (p_before_created_at is null or (m.created_at, a.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, a.id desc
  limit 50;
$$;

-- A push for a message with only videos says so ("Envió un video"): claim_push() counts them.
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
