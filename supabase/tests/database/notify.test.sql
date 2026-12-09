-- O3: notification level and muting. Only the person sets their level, whoever else asks; a
-- channel starts on mentions and a direct message on all; notify_changed goes to the person's
-- own topic only, and only when the level changed. A member (ME), the channel's admin (CA), a
-- company admin who is a member (CO), another member (OT), an invited (IN) and a removed (RM) person.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, aud, role, email) values
  ('f3000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'nt-me@test.test'),
  ('f3000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'nt-ca@test.test'),
  ('f3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'nt-co@test.test'),
  ('f3000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'nt-ot@test.test'),
  ('f3000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'nt-in@test.test'),
  ('f3000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'nt-rm@test.test');
update public.profiles set status = 'active', username = 'nt_me', display_name = 'ME' where id = 'f3000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'nt_ca', display_name = 'CA' where id = 'f3000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'nt_co', display_name = 'CO', role = 'admin' where id = 'f3000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'nt_ot', display_name = 'OT' where id = 'f3000000-0000-4000-8000-000000000004';
update public.profiles set status = 'active', username = 'nt_rm', display_name = 'RM' where id = 'f3000000-0000-4000-8000-000000000006';
-- CA creates the channel and becomes its admin; the others join as members.
insert into public.channels (id, kind, name, created_by) values
  ('f4000000-0000-4000-8000-000000000001', 'public', 'nt canal', 'f3000000-0000-4000-8000-000000000002');
insert into public.channel_members (channel_id, user_id) values
  ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000001'),
  ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000003'),
  ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000004'),
  ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000005'),
  ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000006');
update public.profiles set status = 'removed' where id = 'f3000000-0000-4000-8000-000000000006';

-- ---------------------------------------------------------------- Where it starts
select is((select notify::text from public.channel_members where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'), 'mentions', 'a channel starts on mentions only');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.dm', public.open_dm('f3000000-0000-4000-8000-000000000004')::text, true);
select is((select notify::text from public.my_channels() where kind = 'dm'), 'all', 'a direct message starts on all messages');

-- ---------------------------------------------------------------- I set my own level
select lives_ok($$update public.channel_members set notify = 'none' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, 'a member mutes a channel');
select is((select notify::text from public.my_channels() where id = 'f4000000-0000-4000-8000-000000000001'), 'none', 'my_channels() gives the new level');
select lives_ok($$update public.channel_members set notify = 'all' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, 'and chooses all messages');
select lives_ok($$update public.channel_members set notify = 'mentions' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, 'and mentions only');
select lives_ok($$update public.channel_members set notify = 'mentions' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, 'and the same level again');
select lives_ok($$update public.channel_members set notify = 'none' where channel_id = current_setting('test.dm')::uuid and user_id = 'f3000000-0000-4000-8000-000000000001'$$, 'a direct message can be muted too');
reset role;

-- ---------------------------------------------------------------- The event
select is(
  -- One transaction shares one clock, so the events are compared as a set.
  (select array_agg(payload ->> 'notify' order by payload ->> 'notify') from realtime.messages
    where topic = 'user:f3000000-0000-4000-8000-000000000001' and event = 'notify_changed'
      and payload ->> 'channel_id' = 'f4000000-0000-4000-8000-000000000001'),
  array['all', 'mentions', 'none'],
  'my devices hear notify_changed with each new level, and nothing for the same level again'
);
select is((select count(*)::int from realtime.messages where event = 'notify_changed' and topic <> 'user:f3000000-0000-4000-8000-000000000001'), 0, 'nobody else hears it, the channel''s topic included');
select is((select count(*)::int from realtime.messages where topic = 'user:f3000000-0000-4000-8000-000000000001' and event = 'notify_changed' and payload ->> 'channel_id' = current_setting('test.dm')), 1, 'a direct message''s change is heard too');
update public.channel_members set role = 'admin' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000004';
select is((select count(*)::int from realtime.messages where event = 'notify_changed' and topic = 'user:f3000000-0000-4000-8000-000000000004'), 0, 'a role change is not a notification change');
update public.channel_members set role = 'member' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000004';

-- ---------------------------------------------------------------- Nobody else sets mine
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$update public.channel_members set notify = 'none' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, '42501', 'only the person changes their notifications', 'the channel''s admin cannot change my level');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$update public.channel_members set notify = 'none' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, '42501', 'only the person changes their notifications', 'a company admin cannot either');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
update public.channel_members set notify = 'none' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001';
reset role;
select is((select notify::text from public.channel_members where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'), 'mentions', 'another member changes nothing of mine (the policy opens only their own row)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
update public.channel_members set notify = 'all' where channel_id = current_setting('test.dm')::uuid and user_id = 'f3000000-0000-4000-8000-000000000001';
reset role;
select is((select notify::text from public.channel_members where channel_id = current_setting('test.dm')::uuid and user_id = 'f3000000-0000-4000-8000-000000000001'), 'none', 'the other person in my direct message changes nothing of mine');

-- ---------------------------------------------------------------- Not active, not signed in
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
update public.channel_members set notify = 'all' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000005';
reset role;
select is((select notify::text from public.channel_members where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000005'), 'mentions', 'an invited person changes nothing');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
update public.channel_members set notify = 'all' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000006';
reset role;
select is((select notify::text from public.channel_members where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000006'), 'mentions', 'a removed person changes nothing');
set local role anon;
select throws_ok($$update public.channel_members set notify = 'all' where user_id = 'f3000000-0000-4000-8000-000000000001'$$, '42501', null, 'anon is refused');
reset role;

-- ---------------------------------------------------------------- Only the level is mine to change
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$update public.channel_members set joined_at = now() where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, '42501', null, 'my join time is not mine to change');
select throws_ok($$update public.channel_members set notify = 'loud' where channel_id = 'f4000000-0000-4000-8000-000000000001' and user_id = 'f3000000-0000-4000-8000-000000000001'$$, '22P02', null, 'a level outside the fixed set is refused');
reset role;

-- The trigger's function is the database's own.
select function_privs_are('private', 'announce_notify', array[]::text[], 'authenticated', array[]::text[], 'nobody signed in calls announce_notify()');

select * from finish();
rollback;
