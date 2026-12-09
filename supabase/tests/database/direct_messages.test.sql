-- M3: direct messages. open_dm() and the two insert policies, as A and B (its two people), C (a
-- third person), D (another active person), an invited (IN) and two removed people (RM, with no
-- direct message; RD, with one), a removed caller (RX), and anon.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into auth.users (id, aud, role, email) values
  ('e3000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'dm-a@test.test'),
  ('e3000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'dm-b@test.test'),
  ('e3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'dm-c@test.test'),
  ('e3000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'dm-d@test.test'),
  ('e3000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'dm-in@test.test'),
  ('e3000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'dm-rm@test.test'),
  ('e3000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'dm-rd@test.test'),
  ('e3000000-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'dm-rx@test.test');
update public.profiles set status = 'active', username = 'dm_a', display_name = 'A' where id = 'e3000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'dm_b', display_name = 'B' where id = 'e3000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'dm_c', display_name = 'C' where id = 'e3000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'dm_d', display_name = 'D' where id = 'e3000000-0000-4000-8000-000000000004';
update public.profiles set status = 'active', username = 'dm_rm', display_name = 'RM' where id = 'e3000000-0000-4000-8000-000000000006';
update public.profiles set status = 'active', username = 'dm_rd', display_name = 'RD' where id = 'e3000000-0000-4000-8000-000000000007';
update public.profiles set status = 'active', username = 'dm_rx', display_name = 'RX' where id = 'e3000000-0000-4000-8000-000000000008';
-- A and RD wrote to each other before RD was removed.
with dm as (insert into public.channels (id, kind, dm_key) values ('e4000000-0000-4000-8000-000000000001', 'dm', 'e3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000007') returning id)
insert into public.channel_members (channel_id, user_id) select dm.id, x from dm, unnest(array['e3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000007']::uuid[]) x;
insert into public.messages (id, channel_id, author_id, body) values ('e5000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000007', 'Antes de irme');
update public.profiles set status = 'removed' where id in ('e3000000-0000-4000-8000-000000000006', 'e3000000-0000-4000-8000-000000000007', 'e3000000-0000-4000-8000-000000000008');

-- ---------------------------------------------------------------- Who may call it

select function_privs_are('public', 'open_dm', array['uuid'], 'anon', array[]::text[], 'anon cannot call open_dm');

-- ---------------------------------------------------------------- Starting, and opening again
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select set_config('test.ab', public.open_dm('e3000000-0000-4000-8000-000000000002')::text, true)$$, 'an active person starts a direct message with another');
select is((select kind::text from public.channels where id = current_setting('test.ab')::uuid), 'dm', 'it is a direct message, which its starter sees');
select results_eq($$select user_id, role::text, notify::text from public.channel_members where channel_id = current_setting('test.ab')::uuid order by user_id$$, $$values ('e3000000-0000-4000-8000-000000000001'::uuid, 'member', 'all'), ('e3000000-0000-4000-8000-000000000002'::uuid, 'member', 'all')$$, 'with both people, as members, notified of every message');
select is(public.open_dm('e3000000-0000-4000-8000-000000000002'), current_setting('test.ab')::uuid, 'opening it again returns the same one');
select is((select count(*)::int from public.channels where kind = 'dm' and dm_key = 'e3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000002'), 1, 'and makes no second one');
select isnt(public.open_dm('e3000000-0000-4000-8000-000000000004'), current_setting('test.ab')::uuid, 'another person gets another direct message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.open_dm('e3000000-0000-4000-8000-000000000001'), current_setting('test.ab')::uuid, 'from the other side it is the same one');
select is((select dm_user_id from public.my_channels() where id = current_setting('test.ab')::uuid), 'e3000000-0000-4000-8000-000000000001'::uuid, 'and it is in the other person''s my_channels(), naming the starter');
reset role;

-- ---------------------------------------------------------------- Refused
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.open_dm('e3000000-0000-4000-8000-000000000001')$$, '22023', null, 'not with myself');
select throws_ok($$select public.open_dm('e3000000-0000-4000-8000-000000000005')$$, '22023', null, 'not with a person still invited');
select throws_ok($$select public.open_dm('e3000000-0000-4000-8000-000000000006')$$, '22023', null, 'not with a removed person, when there is none yet');
select throws_ok($$select public.open_dm('e3000000-0000-4000-8000-0000000000ff')$$, '22023', null, 'not with nobody');
select is(public.open_dm('e3000000-0000-4000-8000-000000000007'), 'e4000000-0000-4000-8000-000000000001'::uuid, 'an existing one with a removed person is still returned');
select is((select count(*)::int from public.messages where channel_id = 'e4000000-0000-4000-8000-000000000001'), 1, 'and stays readable');
select throws_ok($$select public.send_message('e5000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'but refuses a new message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$select public.open_dm('e3000000-0000-4000-8000-000000000001')$$, '42501', null, 'an invited person starts nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
select throws_ok($$select public.open_dm('e3000000-0000-4000-8000-000000000001')$$, '42501', null, 'a removed person starts nothing');
reset role;

-- ---------------------------------------------------------------- Direct writes, around open_dm()
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$insert into public.channels (id, kind, dm_key) values (gen_random_uuid(), 'dm', 'e3000000-0000-4000-8000-000000000002:e3000000-0000-4000-8000-000000000003')$$, '42501', null, 'no direct message whose key does not name me');
select throws_ok($$insert into public.channels (id, kind, dm_key) values (gen_random_uuid(), 'dm', 'e3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000001')$$, '42501', null, 'no direct message whose key names me twice');
select throws_ok($$insert into public.channels (id, kind, dm_key) values (gen_random_uuid(), 'dm', 'not:them')$$, '42501', null, 'no direct message whose key is malformed');
select throws_ok($$insert into public.channels (id, kind, dm_key) values (gen_random_uuid(), 'dm', 'e3000000-0000-4000-8000-000000000002:e3000000-0000-4000-8000-000000000001')$$, '42501', null, 'no direct message whose key is out of order');
select throws_ok($$insert into public.channels (id, kind, dm_key) values (gen_random_uuid(), 'dm', 'e3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000005')$$, '42501', null, 'no direct message with a person who is not active');
select throws_ok($$insert into public.channels (id, kind, name, dm_key) values (gen_random_uuid(), 'public', 'con clave', 'e3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000002')$$, '23514', null, 'a channel cannot carry a direct message''s key');
reset role;
create function pg_temp.dm_alone() returns void language plpgsql as $f$
begin
  insert into public.channels (id, kind, dm_key) values ('e4000000-0000-4000-8000-000000000002', 'dm', 'e3000000-0000-4000-8000-000000000001:e3000000-0000-4000-8000-000000000003');
  insert into public.channel_members (channel_id, user_id) values ('e4000000-0000-4000-8000-000000000002', 'e3000000-0000-4000-8000-000000000001');
  set constraints all immediate;
end $f$;
grant execute on function pg_temp.dm_alone() to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$select pg_temp.dm_alone()$$, 'P0001', 'a direct message has exactly its two people', 'one written by hand with me alone is refused at commit');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values (current_setting('test.ab')::uuid, 'e3000000-0000-4000-8000-000000000003')$$, '42501', null, 'nobody adds a third person');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values (current_setting('test.ab')::uuid, 'e3000000-0000-4000-8000-000000000002')$$, '23505', null, 'nor the other person a second time');
select is_empty($$delete from public.channel_members where channel_id = current_setting('test.ab')::uuid returning 1$$, 'and nobody leaves it');
select lives_ok($$select public.send_message('e5000000-0000-4000-8000-000000000003', current_setting('test.ab')::uuid, 'Solo para ti')$$, 'its people write in it');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$insert into public.channel_members (channel_id, user_id) values (current_setting('test.ab')::uuid, 'e3000000-0000-4000-8000-000000000003')$$, '42501', null, 'a third person cannot add themselves');

-- ---------------------------------------------------------------- A third person sees no trace
select is((select count(*)::int from public.channels where id = current_setting('test.ab')::uuid), 0, 'not the channel');
select is((select count(*)::int from public.channel_members where channel_id = current_setting('test.ab')::uuid), 0, 'not its members');
select is((select count(*)::int from public.messages where channel_id = current_setting('test.ab')::uuid), 0, 'not its messages');
select is_empty($$select * from public.channel_messages(current_setting('test.ab')::uuid)$$, 'not through channel_messages()');
select is((select count(*)::int from public.my_channels() where id = current_setting('test.ab')::uuid), 0, 'not in my_channels()');
select set_config('realtime.topic', 'channel:' || current_setting('test.ab')::uuid::text, true);
select is((select count(*)::int from realtime.messages), 0, 'and is refused its topic');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.messages where channel_id = current_setting('test.ab')::uuid), 1, 'the other person reads the message');
select set_config('realtime.topic', 'channel:' || current_setting('test.ab')::uuid::text, true);
select ok((select count(*) from realtime.messages) > 0, 'and receives the topic');
reset role;

-- ---------------------------------------------------------------- Events
select ok((select count(*) from realtime.messages where topic = 'user:e3000000-0000-4000-8000-000000000001' and event = 'membership_changed' and payload ->> 'channel_id' = current_setting('test.ab')) = 1, 'the starter is told');
select ok((select count(*) from realtime.messages where topic = 'user:e3000000-0000-4000-8000-000000000002' and event = 'membership_changed' and payload ->> 'channel_id' = current_setting('test.ab')) = 1, 'the other person is told');
select is((select count(*)::int from realtime.messages where payload ->> 'channel_id' = current_setting('test.ab') and topic like 'user:%' and topic not in ('user:e3000000-0000-4000-8000-000000000001', 'user:e3000000-0000-4000-8000-000000000002')), 0, 'nobody else is');

select * from finish();
rollback;
