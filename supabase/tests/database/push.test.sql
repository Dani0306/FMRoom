-- O4: push notifications. Devices (push_subscriptions) and focus (channel_focus) are each
-- person's own; who is told about a message (private.push_audience, through claim_push) follows
-- the levels, never the author, a removed person, a non-member or someone with the conversation
-- in focus; the queue asks only when someone might be told; claim_push is the secret key's, once.
-- The author (AU), members at all (AL), mentions (MN), none (NO), all with focus (FO), all in
-- English with two devices (EN), a removed member (RM), an active non-member (OT), invited (IN).
begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

insert into auth.users (id, aud, role, email) values
  ('f5000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pt-au@test.test'),
  ('f5000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pt-al@test.test'),
  ('f5000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pt-mn@test.test'),
  ('f5000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pt-no@test.test'),
  ('f5000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'pt-fo@test.test'),
  ('f5000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'pt-en@test.test'),
  ('f5000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'pt-rm@test.test'),
  ('f5000000-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'pt-ot@test.test'),
  ('f5000000-0000-4000-8000-000000000009', 'authenticated', 'authenticated', 'pt-in@test.test');
-- Usernames pt_au, pt_al, …; display names AU, AL, … (from the email's local part).
update public.profiles set status = 'active', username = 'pt_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where id in ('f5000000-0000-4000-8000-000000000001', 'f5000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000003',
               'f5000000-0000-4000-8000-000000000004', 'f5000000-0000-4000-8000-000000000005', 'f5000000-0000-4000-8000-000000000006',
               'f5000000-0000-4000-8000-000000000007', 'f5000000-0000-4000-8000-000000000008');
update public.profiles set locale = 'en' where id = 'f5000000-0000-4000-8000-000000000006';

insert into public.channels (id, kind, name, created_by) values
  ('f6000000-0000-4000-8000-000000000001', 'public', 'pt canal', 'f5000000-0000-4000-8000-000000000001'),
  ('f6000000-0000-4000-8000-000000000002', 'public', 'pt vacío', 'f5000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id)
  select 'f6000000-0000-4000-8000-000000000001', id from public.profiles
  where id in ('f5000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000003', 'f5000000-0000-4000-8000-000000000004',
               'f5000000-0000-4000-8000-000000000005', 'f5000000-0000-4000-8000-000000000006', 'f5000000-0000-4000-8000-000000000007',
               'f5000000-0000-4000-8000-000000000009');
update public.channel_members set notify = 'all' where channel_id = 'f6000000-0000-4000-8000-000000000001'
  and user_id in ('f5000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000005', 'f5000000-0000-4000-8000-000000000006',
                  'f5000000-0000-4000-8000-000000000007', 'f5000000-0000-4000-8000-000000000009');
update public.channel_members set notify = 'none' where channel_id = 'f6000000-0000-4000-8000-000000000001' and user_id = 'f5000000-0000-4000-8000-000000000004';

-- Devices, as the owner (a key and a secret of the right shape).
create temporary table device (who uuid, endpoint text);
insert into device values
  ('f5000000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/au'),
  ('f5000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/al'),
  ('f5000000-0000-4000-8000-000000000003', 'https://updates.push.services.mozilla.com/wpush/v2/mn'),
  ('f5000000-0000-4000-8000-000000000004', 'https://web.push.apple.com/no'),
  ('f5000000-0000-4000-8000-000000000005', 'https://fcm.googleapis.com/fcm/send/fo'),
  ('f5000000-0000-4000-8000-000000000006', 'https://fcm.googleapis.com/fcm/send/en-1'),
  ('f5000000-0000-4000-8000-000000000006', 'https://wns2-par02p.notify.windows.com/w/?token=en-2'),
  ('f5000000-0000-4000-8000-000000000007', 'https://fcm.googleapis.com/fcm/send/rm'),
  ('f5000000-0000-4000-8000-000000000008', 'https://fcm.googleapis.com/fcm/send/ot');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  select who, endpoint, repeat('B', 87), repeat('a', 22) from device;
update public.profiles set status = 'removed' where id = 'f5000000-0000-4000-8000-000000000007';

-- Who a message reaches: the people behind its devices, in order.
create function pg_temp.told(p_message uuid, p_focus boolean) returns uuid[] language sql as $$
  select coalesce(array_agg(s.user_id order by s.user_id), '{}')
  from private.push_audience(p_message, p_focus) r join public.push_subscriptions s on s.id = r.subscription_id
$$;

-- ---------------------------------------------------------------- Devices are each person's own
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values ('f5000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/al-2', repeat('C', 87), repeat('b', 22), 'Chrome')$$, 'a person adds their own device');
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('f5000000-0000-4000-8000-000000000003', 'https://fcm.googleapis.com/fcm/send/x', repeat('C', 87), repeat('b', 22))$$, '42501', null, 'but not someone else''s');
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('f5000000-0000-4000-8000-000000000002', 'https://evil.example.com/push', repeat('C', 87), repeat('b', 22))$$, '23514', 'not a push service', 'an address that is not a push service is refused');
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('f5000000-0000-4000-8000-000000000002', 'https://push.apple.com.evil.example/push', repeat('C', 87), repeat('b', 22))$$, '23514', 'not a push service', 'a look-alike host too');
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('f5000000-0000-4000-8000-000000000002', 'http://kong:8000/rest/v1/', repeat('C', 87), repeat('b', 22))$$, '23514', 'not a push service', 'and an address inside the stack');
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('f5000000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/y', 'short', repeat('b', 22))$$, '23514', null, 'a key of the wrong shape is refused');
select is((select count(*)::int from public.push_subscriptions), 2, 'a person sees only their own devices');
delete from public.push_subscriptions where user_id = 'f5000000-0000-4000-8000-000000000003';
select throws_ok($$update public.push_subscriptions set endpoint = 'https://fcm.googleapis.com/fcm/send/z' where user_id = 'f5000000-0000-4000-8000-000000000002'$$, '42501', null, 'a device is never changed, only added or removed');
select lives_ok($$delete from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/al-2'$$, 'a person removes their own device');
reset role;
select is((select count(*)::int from public.push_subscriptions where user_id = 'f5000000-0000-4000-8000-000000000003'), 1, 'but not someone else''s');
select is((select count(*)::int from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/al-2'), 0, 'their own is gone');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('f5000000-0000-4000-8000-000000000009', 'https://fcm.googleapis.com/fcm/send/in', repeat('C', 87), repeat('b', 22))$$, '42501', null, 'an invited person adds no device');
reset role;
set local role anon;
select throws_ok($$select * from public.push_subscriptions$$, '42501', null, 'anon reads no device');
reset role;

-- ---------------------------------------------------------------- Focus is each person's own
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select lives_ok($$insert into public.channel_focus (user_id, channel_id) values ('f5000000-0000-4000-8000-000000000005', 'f6000000-0000-4000-8000-000000000001')$$, 'a member notes the conversation they have in focus');
select is((select until from public.channel_focus), now() + interval '45 seconds', 'for 45 seconds by the database''s clock');
select lives_ok($$insert into public.channel_focus (user_id, channel_id) values ('f5000000-0000-4000-8000-000000000005', 'f6000000-0000-4000-8000-000000000001') on conflict (user_id, channel_id) do update set user_id = excluded.user_id, channel_id = excluded.channel_id$$, 'and renews it');
select throws_ok($$insert into public.channel_focus (user_id, channel_id, until) values ('f5000000-0000-4000-8000-000000000005', 'f6000000-0000-4000-8000-000000000001', now() + interval '1 year')$$, '42501', null, 'the browser never sets the time');
select throws_ok($$insert into public.channel_focus (user_id, channel_id) values ('f5000000-0000-4000-8000-000000000005', 'f6000000-0000-4000-8000-000000000002')$$, '42501', null, 'nor notes a conversation they are not in');
select throws_ok($$insert into public.channel_focus (user_id, channel_id) values ('f5000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000001')$$, '42501', null, 'nor someone else''s focus');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.channel_focus), 0, 'nobody sees another person''s focus: it is no one''s presence');
reset role;

-- ---------------------------------------------------------------- Who is told
insert into public.messages (id, channel_id, author_id, body) values
  ('f7000000-0000-4000-8000-000000000001', 'f6000000-0000-4000-8000-000000000001', 'f5000000-0000-4000-8000-000000000001', 'Hola a todos'),
  ('f7000000-0000-4000-8000-000000000002', 'f6000000-0000-4000-8000-000000000001', 'f5000000-0000-4000-8000-000000000001', '@pt_mn y @pt_no, miren esto');
insert into public.messages (id, channel_id, author_id, body, deleted_at) values
  ('f7000000-0000-4000-8000-000000000003', 'f6000000-0000-4000-8000-000000000001', 'f5000000-0000-4000-8000-000000000001', '', now());

select is(pg_temp.told('f7000000-0000-4000-8000-000000000001', true),
  array['f5000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000006', 'f5000000-0000-4000-8000-000000000006']::uuid[],
  'a plain message: those at all, each device; not the author, mentions only, muted, in focus, removed, invited without a device, or a non-member');
select is(pg_temp.told('f7000000-0000-4000-8000-000000000001', false),
  array['f5000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000005', 'f5000000-0000-4000-8000-000000000006', 'f5000000-0000-4000-8000-000000000006']::uuid[],
  'the one in focus would be told without it');
select is(pg_temp.told('f7000000-0000-4000-8000-000000000002', true),
  array['f5000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000003', 'f5000000-0000-4000-8000-000000000006', 'f5000000-0000-4000-8000-000000000006']::uuid[],
  'a mention reaches mentions only; muted is never told, mentioned or not');
select is(pg_temp.told('f7000000-0000-4000-8000-000000000003', false), '{}'::uuid[], 'a deleted message tells nobody');
update public.channel_focus set until = now() - interval '1 second' where user_id = 'f5000000-0000-4000-8000-000000000005';
select ok('f5000000-0000-4000-8000-000000000005' = any(pg_temp.told('f7000000-0000-4000-8000-000000000001', true)), 'a focus that lapsed no longer keeps them out');
update public.channel_focus set until = now() + interval '45 seconds' where user_id = 'f5000000-0000-4000-8000-000000000005';
select is((select array_agg(distinct locale::text) from private.push_audience('f7000000-0000-4000-8000-000000000001', true) r join public.push_subscriptions s on s.id = r.subscription_id where s.user_id = 'f5000000-0000-4000-8000-000000000006'), array['en'], 'each device carries its owner''s language');

-- A direct message starts on all messages.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f5000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.dm', public.open_dm('f5000000-0000-4000-8000-000000000003')::text, true);
reset role;
insert into public.messages (id, channel_id, author_id, body) values
  ('f7000000-0000-4000-8000-000000000004', current_setting('test.dm')::uuid, 'f5000000-0000-4000-8000-000000000001', 'Solo para ti');
select is(pg_temp.told('f7000000-0000-4000-8000-000000000004', true), array['f5000000-0000-4000-8000-000000000003']::uuid[], 'a direct message tells the other person, with no mention');

-- ---------------------------------------------------------------- The queue
select is((select count(*)::int from private.push_requests), 0, 'nothing is queued before commit');
insert into public.messages (id, channel_id, author_id, body) values
  ('f7000000-0000-4000-8000-000000000005', 'f6000000-0000-4000-8000-000000000002', 'f5000000-0000-4000-8000-000000000001', 'Nadie me oye');
set constraints all immediate;
select is((select count(*)::int from private.push_requests where message_id = 'f7000000-0000-4000-8000-000000000005'), 0, 'a message nobody would be told about asks nothing');
select is((select count(*)::int from private.push_requests where message_id = 'f7000000-0000-4000-8000-000000000001'), 1, 'a message someone might be told about asks once, at commit');
select ok(exists (select 1 from net.http_request_queue where url like '%/functions/v1/send-push' and convert_from(body, 'utf8') like '%' || (select id::text from private.push_requests where message_id = 'f7000000-0000-4000-8000-000000000001') || '%'), 'calling send-push with its one-time request, and no key');
set constraints all deferred;

-- ---------------------------------------------------------------- The claim
select function_privs_are('public', 'claim_push', array['uuid'], 'authenticated', array[]::text[], 'nobody signed in claims a push');
select function_privs_are('public', 'claim_push', array['uuid'], 'anon', array[]::text[], 'nor anon');
select set_config('test.request', (select id::text from private.push_requests where message_id = 'f7000000-0000-4000-8000-000000000001'), true);
create temporary table claimed as select public.claim_push(current_setting('test.request')::uuid) as c;
select is((select (c -> 'message') - 'channel_id' from claimed),
  '{"kind": "public", "channel_name": "pt canal", "author_name": "AU", "first_line": "Hola a todos", "images": 0, "files": 0, "voice": 0, "videos": 0}'::jsonb,
  'the claim gives the text''s parts');
select is((select jsonb_array_length(c -> 'recipients') from claimed), 3, 'and every device to tell');
select is((select r ->> 'endpoint' from claimed, jsonb_array_elements(c -> 'recipients') r where r ->> 'locale' = 'en' order by 1 limit 1), 'https://fcm.googleapis.com/fcm/send/en-1', 'with each device''s address and language');
select is(public.claim_push(current_setting('test.request')::uuid) -> 'found', 'false'::jsonb, 'a request is claimed once');
select is(public.claim_push('00000000-0000-4000-8000-000000000000') -> 'found', 'false'::jsonb, 'an unknown request finds nothing');

-- The first line, and a message with only files.
insert into public.messages (id, channel_id, author_id, body) values
  ('f7000000-0000-4000-8000-000000000006', 'f6000000-0000-4000-8000-000000000001', 'f5000000-0000-4000-8000-000000000001', E'\n  \n  ' || repeat('x', 130) || E'  \nSegunda'),
  ('f7000000-0000-4000-8000-000000000007', 'f6000000-0000-4000-8000-000000000001', 'f5000000-0000-4000-8000-000000000001', '');
insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes, width, height, duration_ms, waveform) values
  (gen_random_uuid(), 'f7000000-0000-4000-8000-000000000007', 'f6000000-0000-4000-8000-000000000001', 0, 'image', 'pt/a.webp', 'a.webp', 'image/webp', 10, 10, 10, null, null),
  (gen_random_uuid(), 'f7000000-0000-4000-8000-000000000007', 'f6000000-0000-4000-8000-000000000001', 1, 'image', 'pt/b.webp', 'b.webp', 'image/webp', 10, 10, 10, null, null),
  (gen_random_uuid(), 'f7000000-0000-4000-8000-000000000007', 'f6000000-0000-4000-8000-000000000001', 2, 'voice', 'pt/c.m4a', 'c.m4a', 'audio/mp4', 10, null, null, 1000, '[1]'),
  (gen_random_uuid(), 'f7000000-0000-4000-8000-000000000007', 'f6000000-0000-4000-8000-000000000001', 3, 'video', 'pt/d.mp4', 'd.mp4', 'video/mp4', 10, 1920, 1080, 61000, null);
insert into private.push_requests (id, message_id) values
  ('f8000000-0000-4000-8000-000000000006', 'f7000000-0000-4000-8000-000000000006'),
  ('f8000000-0000-4000-8000-000000000007', 'f7000000-0000-4000-8000-000000000007');
insert into private.push_requests (id, message_id, created_at) values
  ('f8000000-0000-4000-8000-000000000008', 'f7000000-0000-4000-8000-000000000001', now() - interval '11 minutes');
select is(public.claim_push('f8000000-0000-4000-8000-000000000006') -> 'message' ->> 'first_line', repeat('x', 119) || '…', 'the first line with text, trimmed, cut to 120 characters');
select is((public.claim_push('f8000000-0000-4000-8000-000000000007') -> 'message') - 'channel_id' - 'kind' - 'channel_name' - 'author_name',
  '{"first_line": null, "images": 2, "files": 0, "voice": 1, "videos": 1}'::jsonb, 'a message with only files: what it carries, counted');
select is(public.claim_push('f8000000-0000-4000-8000-000000000008') -> 'found', 'false'::jsonb, 'a request older than 10 minutes is not honoured');

-- ---------------------------------------------------------------- Removal
select public.remove_person('f5000000-0000-4000-8000-000000000006');
select is((select count(*)::int from public.push_subscriptions where user_id = 'f5000000-0000-4000-8000-000000000006'), 0, 'removing a person removes their devices');
select public.remove_person('f5000000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.channel_focus where user_id = 'f5000000-0000-4000-8000-000000000005'), 0, 'and their focus');

select * from finish();
rollback;
