-- O4: push notifications.
--
-- A device that accepted notifications is a row in push_subscriptions; a conversation open and in
-- focus is a row in channel_focus, kept current by the app. When a message is stored, a deferred
-- trigger asks send-push (through pg_net, after commit) to deliver it, with a one-time request
-- and no key: the function claims the request through claim_push(), which only the secret key
-- may run, and which decides here, in SQL, who is told. As cleanup-attachments does (M6).

-- --------------------------------------------------------------------------
-- The push services a subscription may point at
-- --------------------------------------------------------------------------
-- The endpoint comes from the browser: anything else would let a person make our function send
-- requests to an address of their choosing. Patterns, so a local seed can add the test service.
create table private.push_services (
  pattern text primary key,
  note text not null
);
alter table private.push_services enable row level security;
revoke all on table private.push_services from public, anon, authenticated;

insert into private.push_services (pattern, note) values
  ('^https://fcm\.googleapis\.com/', 'Chrome, and Edge and most browsers on Android'),
  ('^https://updates\.push\.services\.mozilla\.com/', 'Firefox'),
  ('^https://([a-z0-9-]+\.)*push\.apple\.com/', 'Safari, and web apps on iPhone'),
  ('^https://([a-z0-9-]+\.)*notify\.windows\.com/', 'Edge on Windows');

-- --------------------------------------------------------------------------
-- push_subscriptions: one row per device that accepted notifications
-- --------------------------------------------------------------------------
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null constraint push_subscriptions_endpoint_length check (char_length(endpoint) <= 2048),
  -- base64url, no padding: a P-256 public key (65 bytes) and the auth secret (16 bytes).
  p256dh text not null constraint push_subscriptions_p256dh check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null constraint push_subscriptions_auth check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  user_agent text constraint push_subscriptions_user_agent_length check (char_length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  constraint push_subscriptions_endpoint_unique unique (endpoint)
);
create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

create function private.check_push_endpoint()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from private.push_services where new.endpoint ~ pattern) then
    raise exception 'not a push service' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger push_subscriptions_check_endpoint
  before insert or update of endpoint on public.push_subscriptions
  for each row execute function private.check_push_endpoint();

create policy "People see their own devices"
  on public.push_subscriptions for select
  to authenticated
  using ((select private.is_active()) and user_id = (select auth.uid()));

create policy "People add their own devices"
  on public.push_subscriptions for insert
  to authenticated
  with check ((select private.is_active()) and user_id = (select auth.uid()));

create policy "People remove their own devices"
  on public.push_subscriptions for delete
  to authenticated
  using ((select private.is_active()) and user_id = (select auth.uid()));

grant select, delete on table public.push_subscriptions to authenticated;
grant insert (user_id, endpoint, p256dh, auth, user_agent) on table public.push_subscriptions to authenticated;

-- --------------------------------------------------------------------------
-- channel_focus: the conversation a person has open and in focus, for 45 seconds
-- --------------------------------------------------------------------------
-- The app writes it while a conversation is open, the tab visible and the window focused, again
-- every 30 s, and deletes it on blur, hide or leaving; a device that vanished lapses on its own.
-- Only the person reads it: it is nobody's presence.
create table public.channel_focus (
  user_id uuid not null references public.profiles (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  until timestamptz not null default now() + interval '45 seconds',
  primary key (user_id, channel_id)
);
create index channel_focus_channel_id_idx on public.channel_focus (channel_id);
alter table public.channel_focus enable row level security;

-- The database's clock, whatever the browser sends. The owner (tests) may set any time.
create function private.stamp_focus_until()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.until := now() + interval '45 seconds';
  end if;
  return new;
end;
$$;

create trigger channel_focus_stamp_until
  before insert or update on public.channel_focus
  for each row execute function private.stamp_focus_until();

create policy "People see their own focus"
  on public.channel_focus for select
  to authenticated
  using ((select private.is_active()) and user_id = (select auth.uid()));

create policy "People note their own focus where they are members"
  on public.channel_focus for insert
  to authenticated
  with check ((select private.is_active()) and user_id = (select auth.uid()) and private.is_member(channel_id));

create policy "People renew their own focus"
  on public.channel_focus for update
  to authenticated
  using ((select private.is_active()) and user_id = (select auth.uid()))
  with check ((select private.is_active()) and user_id = (select auth.uid()) and private.is_member(channel_id));

create policy "People clear their own focus"
  on public.channel_focus for delete
  to authenticated
  using ((select private.is_active()) and user_id = (select auth.uid()));

grant select, delete on table public.channel_focus to authenticated;
-- An upsert (ON CONFLICT DO UPDATE) sets the conflicting columns again: hence update on both.
grant insert (user_id, channel_id), update (user_id, channel_id) on table public.channel_focus to authenticated;

-- --------------------------------------------------------------------------
-- Who is told about a message
-- --------------------------------------------------------------------------
-- The conversation's active members but the author: at `all`, or at `mentions` when mentioned;
-- never at `none`; with `p_focus`, never while they have the conversation in focus. One row per
-- device. A deleted message tells nobody.
create function private.push_audience(p_message uuid, p_focus boolean)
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

-- --------------------------------------------------------------------------
-- The queue: a one-time request per message that might notify someone
-- --------------------------------------------------------------------------
create table private.push_requests (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null,
  created_at timestamptz not null default now()
);
alter table private.push_requests enable row level security;
revoke all on table private.push_requests from public, anon, authenticated;

-- Asks pg_net to call send-push with the request after commit (its queue is a table: a rolled-back
-- send asks nothing). Without the project's address (Vault `project_url`), it asks nothing.
create function private.request_push(p_message uuid)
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
  insert into private.push_requests (message_id) values (p_message) returning id into v_request;
  perform net.http_post(
    url := v_url || '/functions/v1/send-push',
    body := jsonb_build_object('request', v_request),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
end;
$$;

-- At commit, with the message's mentions written: asks only when someone might be told (the
-- focus is checked when the function claims it, a moment later).
create function private.queue_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from private.push_audience(new.id, false)) then
    perform private.request_push(new.id);
  end if;
  return null;
end;
$$;

create constraint trigger messages_queue_push
  after insert on public.messages
  deferrable initially deferred
  for each row execute function private.queue_push();

-- Claimed once, by send-push (secret key only), within 10 minutes: the text's parts and who is
-- told. The text itself is made by the function, in each receiver's language.
create function public.claim_push(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_message_id uuid;
  v_message jsonb;
  v_recipients jsonb;
begin
  delete from private.push_requests
  where id = p_request and created_at > now() - interval '10 minutes'
  returning message_id into v_message_id;
  if v_message_id is null then
    return jsonb_build_object('found', false);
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
  into v_message
  from public.messages msg
  join public.channels c on c.id = msg.channel_id
  join public.profiles a on a.id = msg.author_id
  where msg.id = v_message_id;

  if v_message is null then
    return jsonb_build_object('found', false);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'subscription_id', r.subscription_id,
    'endpoint', r.endpoint,
    'p256dh', r.p256dh,
    'auth', r.auth,
    'locale', r.locale
  )), '[]'::jsonb)
  into v_recipients
  from private.push_audience(v_message_id, true) r;

  return jsonb_build_object('found', true, 'message', v_message, 'recipients', v_recipients);
end;
$$;

revoke execute on function private.check_push_endpoint(), private.stamp_focus_until(), private.push_audience(uuid, boolean),
  private.request_push(uuid), private.queue_push() from public, anon, authenticated;
revoke execute on function public.claim_push(uuid) from public, anon, authenticated;
grant execute on function public.claim_push(uuid) to service_role;

-- Daily, 04:15 UTC: requests never claimed (the function was down, or the address unset).
select cron.schedule('push-requests-sweep', '15 4 * * *', $$delete from private.push_requests where created_at < now() - interval '1 day'$$);

-- --------------------------------------------------------------------------
-- Removing a person also removes their devices and their focus (data model: remove_person)
-- --------------------------------------------------------------------------
create or replace function public.remove_person(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_channel uuid;
begin
  update public.profiles set status = 'removed' where id = p_user_id;
  if not found then
    raise exception 'no such person' using errcode = 'P0002', hint = 'not_found';
  end if;

  -- Where they are a channel's only admin, the member who joined first takes over.
  for v_channel in
    select m.channel_id
    from public.channel_members m
    join public.channels c on c.id = m.channel_id
    where m.user_id = p_user_id and m.role = 'admin' and c.kind <> 'dm'
      and not exists (
        select 1 from public.channel_members o
        where o.channel_id = m.channel_id and o.role = 'admin' and o.user_id <> p_user_id
      )
  loop
    update public.channel_members set role = 'admin'
    where channel_id = v_channel
      and user_id = (
        select user_id from public.channel_members
        where channel_id = v_channel and user_id <> p_user_id
        order by joined_at, user_id
        limit 1
      );
  end loop;

  -- Out of every channel; their direct messages keep them, so those stay readable for the other.
  perform set_config('fmroom.removing_person', 'on', true);
  delete from public.channel_members m
    using public.channels c
    where m.user_id = p_user_id and c.id = m.channel_id and c.kind <> 'dm';
  perform set_config('fmroom.removing_person', 'off', true);

  -- No device of theirs is told anything again (O4).
  delete from public.push_subscriptions where user_id = p_user_id;
  delete from public.channel_focus where user_id = p_user_id;

  delete from auth.sessions where user_id = p_user_id;
  perform realtime.send('{}'::jsonb, 'access_revoked', 'user:' || p_user_id::text, true);
end;
$$;
