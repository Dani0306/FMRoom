-- O6: tasks. Any member creates, edits and moves a task; its creator, the conversation's admins
-- and a company admin who is a member delete it; nothing in an archived conversation; the owner
-- an active member; the source a message of the same conversation; the database sets who made it
-- and when it was done; task_changed on the topic; a push when a task is given to someone else.
-- People: a company admin in the channel (CO) and one not in it (CX), the channel's admin (CA),
-- a creator (CR), another member (OT), a non-member (NO), invited (IN) and removed (RM) members.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

insert into auth.users (id, aud, role, email) values
  ('fd000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'tk-co@test.test'),
  ('fd000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'tk-cx@test.test'),
  ('fd000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'tk-ca@test.test'),
  ('fd000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'tk-cr@test.test'),
  ('fd000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'tk-ot@test.test'),
  ('fd000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'tk-no@test.test'),
  ('fd000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'tk-in@test.test'),
  ('fd000000-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'tk-rm@test.test');
update public.profiles set status = 'active', username = 'tk_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'tk-%' and email <> 'tk-in@test.test';
update public.profiles set role = 'admin' where email in ('tk-co@test.test', 'tk-cx@test.test');

insert into public.channels (id, kind, name, created_by) values
  ('fe000000-0000-4000-8000-000000000001', 'public', 'tk canal', 'fd000000-0000-4000-8000-000000000003'),
  ('fe000000-0000-4000-8000-000000000002', 'public', 'tk archivado', 'fd000000-0000-4000-8000-000000000003'),
  ('fe000000-0000-4000-8000-000000000003', 'public', 'tk otro', 'fd000000-0000-4000-8000-000000000003');
insert into public.channel_members (channel_id, user_id)
  select c, u from unnest(array['fe000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-000000000002']::uuid[]) c,
    unnest(array['fd000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-000000000004', 'fd000000-0000-4000-8000-000000000005',
                 'fd000000-0000-4000-8000-000000000007', 'fd000000-0000-4000-8000-000000000008']::uuid[]) u;
update public.profiles set status = 'removed' where email = 'tk-rm@test.test';
insert into public.messages (id, channel_id, author_id, body) values
  ('ff000000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-000000000001', 'fd000000-0000-4000-8000-000000000005', 'Revisar la mezcla'),
  ('ff000000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-000000000003', 'fd000000-0000-4000-8000-000000000003', 'En otro canal');
-- OT's device, for the push requests.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('fd000000-0000-4000-8000-000000000005', 'https://fcm.googleapis.com/fcm/send/tk-ot', repeat('B', 87), repeat('a', 22)),
  ('fd000000-0000-4000-8000-000000000004', 'https://fcm.googleapis.com/fcm/send/tk-cr', repeat('B', 87), repeat('a', 22));

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.task_count(p_id uuid) returns int language sql as $$ select count(*)::int from public.tasks where id = p_id $$;

-- ---------------------------------------------------------------- Creating
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000004');
select lives_ok($$insert into public.tasks (id, channel_id, title, owner_id, due_date, source_message_id) values ('f1100000-0000-4000-8000-000000000001', 'fe000000-0000-4000-8000-000000000001', 'Revisar la mezcla', 'fd000000-0000-4000-8000-000000000005', '2026-12-09', 'ff000000-0000-4000-8000-000000000001')$$, 'a member creates a task from a message, for another member');
select is((select created_by from public.tasks where id = 'f1100000-0000-4000-8000-000000000001'), 'fd000000-0000-4000-8000-000000000004'::uuid, 'the database records who made it');
select is((select status::text from public.tasks where id = 'f1100000-0000-4000-8000-000000000001'), 'todo', 'it starts on to do');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id, created_by) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', 'x', 'fd000000-0000-4000-8000-000000000004', 'fd000000-0000-4000-8000-000000000005')$$, '42501', null, 'nobody says who made it');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id, completed_at) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', 'x', 'fd000000-0000-4000-8000-000000000004', now())$$, '42501', null, 'nor when it was done');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', 'x', 'fd000000-0000-4000-8000-000000000006')$$, '23514', 'the owner must be an active member of the conversation', 'the owner must be a member');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', 'x', 'fd000000-0000-4000-8000-000000000008')$$, '23514', 'the owner must be an active member of the conversation', 'and active (not removed)');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id, source_message_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', 'x', 'fd000000-0000-4000-8000-000000000004', 'ff000000-0000-4000-8000-000000000002')$$, '23514', 'the source must be a message of the same conversation', 'the source must be of the same conversation');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', '  ', 'fd000000-0000-4000-8000-000000000004')$$, '23514', null, 'a title of spaces is refused');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', repeat('x', 201), 'fd000000-0000-4000-8000-000000000004')$$, '23514', null, 'and one over 200 characters');
select lives_ok($$insert into public.tasks (id, channel_id, title, owner_id) values ('f1100000-0000-4000-8000-000000000002', 'fe000000-0000-4000-8000-000000000001', 'Mi propia', 'fd000000-0000-4000-8000-000000000004')$$, 'a member gives a task to themselves');
reset role;

-- ---------------------------------------------------------------- Who sees them
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000006');
select is((select count(*)::int from public.tasks), 0, 'a non-member sees none');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000001', 'x', 'fd000000-0000-4000-8000-000000000004')$$, '42501', null, 'nor creates one');
reset role;
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000002');
select is((select count(*)::int from public.tasks), 0, 'a company admin not in the conversation sees none');
delete from public.tasks;
reset role;
select is((select count(*)::int from public.tasks where channel_id = 'fe000000-0000-4000-8000-000000000001'), 2, 'nor deletes any');
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000007');
select is((select count(*)::int from public.tasks), 0, 'an invited member sees none');
reset role;
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000008');
select is((select count(*)::int from public.tasks), 0, 'a removed member sees none');
reset role;
set local role anon;
select throws_ok($$select * from public.tasks$$, '42501', null, 'anon is refused');
reset role;

-- ---------------------------------------------------------------- Editing and moving
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000005');
select lives_ok($$update public.tasks set status = 'done', title = 'Revisar la mezcla final' where id = 'f1100000-0000-4000-8000-000000000001'$$, 'another member edits a task and moves it');
select ok((select completed_at is not null from public.tasks where id = 'f1100000-0000-4000-8000-000000000001'), 'done records when');
update public.tasks set status = 'doing' where id = 'f1100000-0000-4000-8000-000000000001';
select is((select completed_at from public.tasks where id = 'f1100000-0000-4000-8000-000000000001'), null, 'leaving done clears it');
select throws_ok($$update public.tasks set created_by = 'fd000000-0000-4000-8000-000000000005' where id = 'f1100000-0000-4000-8000-000000000001'$$, '42501', null, 'nobody changes who made it');
select throws_ok($$update public.tasks set owner_id = 'fd000000-0000-4000-8000-000000000006' where id = 'f1100000-0000-4000-8000-000000000001'$$, '23514', 'the owner must be an active member of the conversation', 'nor gives it to a non-member');

-- ---------------------------------------------------------------- Deleting
delete from public.tasks where id = 'f1100000-0000-4000-8000-000000000002';
reset role;
select is(pg_temp.task_count('f1100000-0000-4000-8000-000000000002'), 1, 'another member does not delete a task they did not create');
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000004');
delete from public.tasks where id = 'f1100000-0000-4000-8000-000000000002';
reset role;
select is(pg_temp.task_count('f1100000-0000-4000-8000-000000000002'), 0, 'its creator does');
insert into public.tasks (id, channel_id, title, owner_id, created_by) values
  ('f1100000-0000-4000-8000-000000000003', 'fe000000-0000-4000-8000-000000000001', 'Del admin', 'fd000000-0000-4000-8000-000000000005', 'fd000000-0000-4000-8000-000000000005'),
  ('f1100000-0000-4000-8000-000000000004', 'fe000000-0000-4000-8000-000000000001', 'Del admin de FMR', 'fd000000-0000-4000-8000-000000000005', 'fd000000-0000-4000-8000-000000000005');
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000003');
delete from public.tasks where id = 'f1100000-0000-4000-8000-000000000003';
reset role;
select is(pg_temp.task_count('f1100000-0000-4000-8000-000000000003'), 0, 'the conversation''s admin deletes anyone''s');
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000001');
delete from public.tasks where id = 'f1100000-0000-4000-8000-000000000004';
reset role;
select is(pg_temp.task_count('f1100000-0000-4000-8000-000000000004'), 0, 'a company admin who is a member deletes anyone''s');

-- ---------------------------------------------------------------- Archived: read-only
insert into public.tasks (id, channel_id, title, owner_id, created_by) values
  ('f1100000-0000-4000-8000-000000000005', 'fe000000-0000-4000-8000-000000000002', 'Antes de archivar', 'fd000000-0000-4000-8000-000000000004', 'fd000000-0000-4000-8000-000000000004');
update public.channels set archived_at = now() where id = 'fe000000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.tasks where channel_id = 'fe000000-0000-4000-8000-000000000002'), 1, 'an archived conversation''s tasks are still read');
update public.tasks set status = 'done' where id = 'f1100000-0000-4000-8000-000000000005';
delete from public.tasks where id = 'f1100000-0000-4000-8000-000000000005';
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'fe000000-0000-4000-8000-000000000002', 'x', 'fd000000-0000-4000-8000-000000000004')$$, '42501', null, 'but none is created');
reset role;
select is((select status::text from public.tasks where id = 'f1100000-0000-4000-8000-000000000005'), 'todo', 'none is moved or deleted');

-- ---------------------------------------------------------------- A direct message
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000004');
select set_config('test.dm', public.open_dm('fd000000-0000-4000-8000-000000000005')::text, true);
select lives_ok($$insert into public.tasks (id, channel_id, title, owner_id) values ('f1100000-0000-4000-8000-000000000006', current_setting('test.dm')::uuid, 'Entre los dos', 'fd000000-0000-4000-8000-000000000005')$$, 'a direct message has tasks too');
reset role;
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000005');
delete from public.tasks where id = 'f1100000-0000-4000-8000-000000000006';
reset role;
select is(pg_temp.task_count('f1100000-0000-4000-8000-000000000006'), 1, 'there, only its creator deletes it (no admins in a direct message)');

-- ---------------------------------------------------------------- task_changed
select ok(exists (select 1 from realtime.messages where topic = 'channel:fe000000-0000-4000-8000-000000000001' and event = 'task_changed' and payload ->> 'id' = 'f1100000-0000-4000-8000-000000000001' and payload ->> 'status' = 'doing'), 'a change reaches the conversation''s topic with the task');
select ok(exists (select 1 from realtime.messages where topic = 'channel:fe000000-0000-4000-8000-000000000001' and event = 'task_changed' and payload ->> 'id' = 'f1100000-0000-4000-8000-000000000002' and (payload ->> 'deleted')::boolean), 'a delete reaches it as deleted');

-- ---------------------------------------------------------------- The push
select is((select count(*)::int from private.push_requests where task_id = 'f1100000-0000-4000-8000-000000000001' and actor_id = 'fd000000-0000-4000-8000-000000000004'), 1, 'giving someone a task asks to tell them, once');
select is((select count(*)::int from private.push_requests where task_id = 'f1100000-0000-4000-8000-000000000002'), 0, 'a task I give myself tells nobody');
select is(
  (public.claim_push((select id from private.push_requests where task_id = 'f1100000-0000-4000-8000-000000000001')) -> 'task') - 'channel_id',
  '{"kind": "public", "channel_name": "tk canal", "actor_name": "CR", "title": "Revisar la mezcla final", "everyone": false}'::jsonb,
  'the claim gives the task''s text parts and who gave it');
update public.channel_members set notify = 'none' where channel_id = 'fe000000-0000-4000-8000-000000000001' and user_id = 'fd000000-0000-4000-8000-000000000005';
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000004');
insert into public.tasks (id, channel_id, title, owner_id) values ('f1100000-0000-4000-8000-000000000007', 'fe000000-0000-4000-8000-000000000001', 'Para alguien silenciado', 'fd000000-0000-4000-8000-000000000005');
reset role;
select is((select count(*)::int from private.push_requests where task_id = 'f1100000-0000-4000-8000-000000000007'), 0, 'a muted owner is not told');
update public.channel_members set notify = 'mentions' where channel_id = 'fe000000-0000-4000-8000-000000000001' and user_id = 'fd000000-0000-4000-8000-000000000005';
insert into public.channel_focus (user_id, channel_id) values ('fd000000-0000-4000-8000-000000000005', 'fe000000-0000-4000-8000-000000000001');
set local role authenticated;
select pg_temp.as_person('fd000000-0000-4000-8000-000000000004');
update public.tasks set owner_id = 'fd000000-0000-4000-8000-000000000005' where id = 'f1100000-0000-4000-8000-000000000005';
insert into public.tasks (id, channel_id, title, owner_id) values ('f1100000-0000-4000-8000-000000000008', 'fe000000-0000-4000-8000-000000000001', 'Mira esto', 'fd000000-0000-4000-8000-000000000005');
reset role;
select is(jsonb_array_length(public.claim_push((select id from private.push_requests where task_id = 'f1100000-0000-4000-8000-000000000008')) -> 'recipients'), 0, 'nor one who has the conversation in focus (at the claim)');

select * from finish();
rollback;
