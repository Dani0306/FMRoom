-- M9: reactions. Members react where they may write (a company admin only as a member), once per
-- emoji; the database sets the channel, the person and the time; nobody takes back another's;
-- never on a deleted message or a task notice; deleted with the message; reaction_changed carries
-- the whole list. People: a company admin in the channel (CO) and one not in it (CX), the author
-- (MB), another member (OT), a non-member (NO), invited (IN) and removed (RM).
begin;
create extension if not exists pgtap with schema extensions;
select plan(29);

insert into auth.users (id, aud, role, email) values
  ('e1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'rx-co@test.test'),
  ('e1000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'rx-cx@test.test'),
  ('e1000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'rx-mb@test.test'),
  ('e1000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'rx-ot@test.test'),
  ('e1000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'rx-no@test.test'),
  ('e1000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'rx-in@test.test'),
  ('e1000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'rx-rm@test.test');
update public.profiles set status = 'active', username = 'rx_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'rx-%' and email <> 'rx-in@test.test';
update public.profiles set role = 'admin' where email in ('rx-co@test.test', 'rx-cx@test.test');

insert into public.channels (id, kind, name, created_by) values
  ('e2000000-0000-4000-8000-000000000001', 'public', 'rx canal', 'e1000000-0000-4000-8000-000000000003'),
  ('e2000000-0000-4000-8000-000000000002', 'public', 'rx archivado', 'e1000000-0000-4000-8000-000000000003');
insert into public.channels (id, kind, dm_key, created_by) values
  ('e2000000-0000-4000-8000-000000000003', 'dm', 'e1000000-0000-4000-8000-000000000004:e1000000-0000-4000-8000-000000000007', 'e1000000-0000-4000-8000-000000000004');
insert into public.channel_members (channel_id, user_id)
  select c, u from unnest(array['e2000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000002']::uuid[]) c,
    unnest(array['e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000006', 'e1000000-0000-4000-8000-000000000007']::uuid[]) u;
insert into public.channel_members (channel_id, user_id) values
  ('e2000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000004'),
  ('e2000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000007');
insert into public.messages (id, channel_id, author_id, body) values
  ('e3000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000003', 'Master listo'),
  ('e3000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000003', 'Lo borro'),
  ('e3000000-0000-4000-8000-000000000003', 'e2000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000003', 'Archivado'),
  ('e3000000-0000-4000-8000-000000000004', 'e2000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000004', 'Hola');
update public.channels set archived_at = now() where id = 'e2000000-0000-4000-8000-000000000002';
update public.profiles set status = 'removed' where email = 'rx-rm@test.test';

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.count_on(p_message uuid) returns int language sql as $$ select count(*)::int from public.reactions where message_id = p_message $$;

-- ---------------------------------------------------------------- Reacting
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000004');
select lives_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'thumbs_up')$$, 'a member reacts to a message');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'thumbs_up')$$, '23505', null, 'once per emoji');
select lives_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'heart')$$, 'several emojis are allowed');
select throws_ok($$insert into public.reactions (message_id, emoji, user_id) values ('e3000000-0000-4000-8000-000000000001', 'fire', 'e1000000-0000-4000-8000-000000000003')$$, '42501', null, 'nobody says who reacted');
select throws_ok($$insert into public.reactions (message_id, emoji, channel_id) values ('e3000000-0000-4000-8000-000000000001', 'fire', 'e2000000-0000-4000-8000-000000000002')$$, '42501', null, 'nor in which channel');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000003', 'fire')$$, '42501', null, 'not in an archived conversation');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000004', 'fire')$$, '42501', null, 'nor in a direct message with a removed person');
reset role;
select is(
  (select row(channel_id, user_id)::text from public.reactions where message_id = 'e3000000-0000-4000-8000-000000000001' and emoji = 'thumbs_up'),
  row('e2000000-0000-4000-8000-000000000001'::uuid, 'e1000000-0000-4000-8000-000000000004'::uuid)::text,
  'the database sets its channel and its person'
);

set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000001');
select lives_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'thumbs_up')$$, 'a company admin reacts as a member');
reset role;
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000002');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'fire')$$, '42501', null, 'a company admin not in the conversation cannot');
select is((select count(*)::int from public.reactions), 0, 'nor sees any');
reset role;
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000005');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'fire')$$, '42501', null, 'a non-member cannot react');
select is((select count(*)::int from public.reactions), 0, 'nor sees any');
reset role;
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000006');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'fire')$$, '42501', null, 'an invited member cannot react');
reset role;
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000007');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000001', 'fire')$$, '42501', null, 'a removed member cannot react');
select is((select count(*)::int from public.reactions), 0, 'nor sees any');
reset role;
set local role anon;
select throws_ok($$select * from public.reactions$$, '42501', null, 'anon is refused');
reset role;

-- ---------------------------------------------------------------- As the app holds it
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000003');
select is(
  (select jsonb_agg(r ->> 'emoji') from public.channel_messages('e2000000-0000-4000-8000-000000000001') m, jsonb_array_elements(m -> 'reactions') r where m ->> 'id' = 'e3000000-0000-4000-8000-000000000001'),
  '["thumbs_up", "heart"]'::jsonb,
  'the page carries them, in the fixed set''s order'
);
select is(
  (select jsonb_array_length(r -> 'users') from public.channel_messages('e2000000-0000-4000-8000-000000000001') m, jsonb_array_elements(m -> 'reactions') r where m ->> 'id' = 'e3000000-0000-4000-8000-000000000001' and r ->> 'emoji' = 'thumbs_up'),
  2,
  'with who reacted'
);
select is(
  (select m -> 'reactions' from public.channel_messages('e2000000-0000-4000-8000-000000000001') m where m ->> 'id' = 'e3000000-0000-4000-8000-000000000002'),
  '[]'::jsonb,
  'none reads as an empty list'
);
reset role;
select ok(
  (select count(*) = 3 from realtime.messages where topic = 'channel:e2000000-0000-4000-8000-000000000001' and event = 'reaction_changed' and payload ->> 'message_id' = 'e3000000-0000-4000-8000-000000000001'),
  'each reaction sends reaction_changed'
);
select is(
  (select jsonb_array_length(payload -> 'reactions') from realtime.messages where topic = 'channel:e2000000-0000-4000-8000-000000000001' and event = 'reaction_changed' order by inserted_at desc, id desc limit 1),
  2,
  'with the message''s whole list'
);

-- ---------------------------------------------------------------- Taking back
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000003');
delete from public.reactions where message_id = 'e3000000-0000-4000-8000-000000000001';
reset role;
select is(pg_temp.count_on('e3000000-0000-4000-8000-000000000001'), 3, 'nobody takes back someone else''s');
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000004');
delete from public.reactions where message_id = 'e3000000-0000-4000-8000-000000000001' and emoji = 'heart';
reset role;
select is(pg_temp.count_on('e3000000-0000-4000-8000-000000000001'), 2, 'a person takes back their own');

-- ---------------------------------------------------------------- Deleted messages and notices
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000004');
insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000002', 'laugh');
reset role;
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000003');
update public.messages set deleted_at = now() where id = 'e3000000-0000-4000-8000-000000000002';
reset role;
select is(pg_temp.count_on('e3000000-0000-4000-8000-000000000002'), 0, 'a deleted message loses its reactions');
set local role authenticated;
select pg_temp.as_person('e1000000-0000-4000-8000-000000000004');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('e3000000-0000-4000-8000-000000000002', 'laugh')$$, '23514', 'that message takes no reactions', 'and takes no new one');
insert into public.tasks (id, channel_id, title, owner_id) values ('e4000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'Mezcla', 'e1000000-0000-4000-8000-000000000004');
select throws_ok(
  format($$insert into public.reactions (message_id, emoji) values (%L, 'check')$$, (select id from public.messages where kind = 'task' and channel_id = 'e2000000-0000-4000-8000-000000000001' limit 1)),
  '23514', 'that message takes no reactions', 'a task notice takes none'
);
reset role;

-- ---------------------------------------------------------------- Cascades
select lives_ok($$delete from public.channels where id = 'e2000000-0000-4000-8000-000000000001'$$, 'deleting a channel with reactions still works');
select is(pg_temp.count_on('e3000000-0000-4000-8000-000000000001'), 0, 'and takes them with it');

select * from finish();
rollback;
