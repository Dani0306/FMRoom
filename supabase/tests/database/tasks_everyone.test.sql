-- O8: tasks for everyone. A task with no owner is every member's: all read it, any moves it (one
-- status), giving it tells every member with a device but the giver and the muted, and its notice
-- has no owner. A named owner is still checked. People: the giver (GI), members at all (AL), at
-- mentions (ME) and muted (MU), a non-member (NO); every one of them has a device.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, aud, role, email) values
  ('e5000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'te-gi@test.test'),
  ('e5000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'te-al@test.test'),
  ('e5000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'te-me@test.test'),
  ('e5000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'te-mu@test.test'),
  ('e5000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'te-no@test.test');
update public.profiles set status = 'active', username = 'te_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'te-%';
insert into public.channels (id, kind, name, created_by) values
  ('e6000000-0000-4000-8000-000000000001', 'public', 'te canal', 'e5000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id, notify) values
  ('e6000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000002', 'all'),
  ('e6000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000003', 'mentions'),
  ('e6000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000004', 'none');
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  select id, 'https://fcm.googleapis.com/fcm/send/' || username, repeat('B', 87), repeat('a', 22) from public.profiles where email like 'te-%';

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;

-- ---------------------------------------------------------------- Everyone's
set local role authenticated;
select pg_temp.as_person('e5000000-0000-4000-8000-000000000001');
select lives_ok($$insert into public.tasks (id, channel_id, title, owner_id) values ('e7000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000001', 'Revisar portada', null)$$, 'a member gives a task to everyone');
reset role;
set local role authenticated;
select pg_temp.as_person('e5000000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.tasks where owner_id is null), 1, 'every member reads it (a muted one too)');
reset role;
set local role authenticated;
select pg_temp.as_person('e5000000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.tasks), 0, 'a non-member reads none');
reset role;
set local role authenticated;
select pg_temp.as_person('e5000000-0000-4000-8000-000000000002');
select lives_ok($$update public.tasks set status = 'done' where id = 'e7000000-0000-4000-8000-000000000001'$$, 'any member moves it');
reset role;
select is((select status::text from public.tasks where id = 'e7000000-0000-4000-8000-000000000001'), 'done', 'one status for everyone');
select ok(
  (select bool_and(task_event -> 'owner_id' = 'null'::jsonb) from public.messages where kind = 'task' and task_event ->> 'task_id' = 'e7000000-0000-4000-8000-000000000001'),
  'its notices have no owner'
);

-- ---------------------------------------------------------------- Who is told
select is(
  (select array_agg(endpoint order by endpoint) from private.task_audience('e7000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001', false)),
  array['https://fcm.googleapis.com/fcm/send/te_al', 'https://fcm.googleapis.com/fcm/send/te_me'],
  'every member with a device, at all or mentions: never the giver, the muted or a non-member'
);
select is((select count(*)::int from private.push_requests where task_id = 'e7000000-0000-4000-8000-000000000001'), 1, 'giving it to everyone asks for a push');
select id as request from private.push_requests where task_id = 'e7000000-0000-4000-8000-000000000001' \gset
set local role service_role;
select is((public.claim_push(:'request') -> 'task' ->> 'everyone'), 'true', 'the claim says it was given to everyone');
reset role;

-- An owned task, then given to everyone.
set local role authenticated;
select pg_temp.as_person('e5000000-0000-4000-8000-000000000001');
insert into public.tasks (id, channel_id, title, owner_id) values ('e7000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000001', 'Mezcla', 'e5000000-0000-4000-8000-000000000002');
update public.tasks set owner_id = null where id = 'e7000000-0000-4000-8000-000000000002';
reset role;
select is((select count(*)::int from private.push_requests where task_id = 'e7000000-0000-4000-8000-000000000002'), 2, 'given to one, then to everyone: a push each time');
select is(
  (select string_agg(task_event ->> 'action', ',' order by created_at) from public.messages where kind = 'task' and task_event ->> 'task_id' = 'e7000000-0000-4000-8000-000000000002'),
  'created,owner',
  'and a notice each time'
);
select ok(
  (select task_event -> 'owner_id' = 'null'::jsonb from public.messages where kind = 'task' and task_event ->> 'task_id' = 'e7000000-0000-4000-8000-000000000002' and task_event ->> 'action' = 'owner'),
  'the second with no owner'
);

-- ---------------------------------------------------------------- A named owner is still checked
set local role authenticated;
select pg_temp.as_person('e5000000-0000-4000-8000-000000000001');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'e6000000-0000-4000-8000-000000000001', 'x', 'e5000000-0000-4000-8000-000000000005')$$, '23514', 'the owner must be an active member of the conversation', 'a named owner must still be a member');
reset role;
select is(
  (select count(*)::int from private.task_audience('e7000000-0000-4000-8000-000000000002', 'e5000000-0000-4000-8000-000000000003', false) a where a.endpoint like '%te_me'),
  0,
  'and whoever gave it is never told, whoever they are'
);

select * from finish();
rollback;
