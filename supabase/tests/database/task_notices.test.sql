-- O7: task notices. Every change a person makes to a task leaves a message of kind `task` in its
-- conversation, written by the database: created; owner, due date and status changed (in that
-- order); deleted. Quiet (no unread, no preview, no last activity, no push); nobody edits, deletes,
-- answers or writes one. People: the channel's admin (CA), a member (MB), another member (OT, at
-- `all`, with a device), a non-member (NO).
begin;
create extension if not exists pgtap with schema extensions;
select plan(35);

insert into auth.users (id, aud, role, email) values
  ('ea000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'tn-ca@test.test'),
  ('ea000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'tn-mb@test.test'),
  ('ea000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'tn-ot@test.test'),
  ('ea000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'tn-no@test.test'),
  ('ea000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'tn-gone@test.test');
update public.profiles set status = 'active', username = 'tn_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'tn-%';

insert into public.channels (id, kind, name, created_by) values
  ('eb000000-0000-4000-8000-000000000001', 'public', 'tn canal', 'ea000000-0000-4000-8000-000000000001'),
  ('eb000000-0000-4000-8000-000000000002', 'public', 'tn borrado', 'ea000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id)
  select c, u from unnest(array['eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000002']::uuid[]) c,
    unnest(array['ea000000-0000-4000-8000-000000000002', 'ea000000-0000-4000-8000-000000000003', 'ea000000-0000-4000-8000-000000000005']::uuid[]) u;
update public.channel_members set notify = 'all', last_read_at = now() - interval '1 day'
  where user_id = 'ea000000-0000-4000-8000-000000000003';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('ea000000-0000-4000-8000-000000000003', 'https://fcm.googleapis.com/fcm/send/tn-ot', repeat('B', 87), repeat('a', 22));
-- One message people wrote, for the unread count and the preview.
insert into public.messages (id, channel_id, author_id, body) values
  ('ec000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000002', 'Mezcla lista');

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;
-- The notices of a task, oldest first (read as the owner).
create function pg_temp.notices(p_task text) returns setof public.messages language sql as $$
  select * from public.messages where kind = 'task' and task_event ->> 'task_id' = p_task order by created_at, id
$$;
create function pg_temp.notice_actions(p_task text) returns text language sql as $$
  select string_agg(task_event ->> 'action', ',' order by created_at, id) from public.messages where kind = 'task' and task_event ->> 'task_id' = p_task
$$;

select is((select kind::text from public.messages where id = 'ec000000-0000-4000-8000-000000000001'), 'text', 'a message people write is of kind text');

-- ---------------------------------------------------------------- Each change leaves one
set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000002');
insert into public.tasks (id, channel_id, title, owner_id) values
  ('ed000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000001', 'Master final', 'ea000000-0000-4000-8000-000000000003');
reset role;
select is(pg_temp.notice_actions('ed000000-0000-4000-8000-000000000001'), 'created', 'creating a task leaves one notice');
select is((select author_id from pg_temp.notices('ed000000-0000-4000-8000-000000000001')), 'ea000000-0000-4000-8000-000000000002'::uuid, 'by the person who acted');
select is((select body from pg_temp.notices('ed000000-0000-4000-8000-000000000001')), '', 'with an empty body');
select is(
  (select task_event - 'task_id' from pg_temp.notices('ed000000-0000-4000-8000-000000000001')),
  '{"action": "created", "title": "Master final", "status": "todo", "owner_id": "ea000000-0000-4000-8000-000000000003", "due_date": null}'::jsonb,
  'and a snapshot of the task'
);

set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000003');
update public.tasks set status = 'doing' where id = 'ed000000-0000-4000-8000-000000000001';
reset role;
select is(pg_temp.notice_actions('ed000000-0000-4000-8000-000000000001'), 'created,status', 'a status change leaves one');
select is((select task_event ->> 'status' from pg_temp.notices('ed000000-0000-4000-8000-000000000001') offset 1 limit 1), 'doing', 'naming the new status');
select is((select author_id from pg_temp.notices('ed000000-0000-4000-8000-000000000001') offset 1 limit 1), 'ea000000-0000-4000-8000-000000000003'::uuid, 'by whoever moved it');

set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000002');
update public.tasks set title = 'Master final v2' where id = 'ed000000-0000-4000-8000-000000000001';
reset role;
select is(pg_temp.notice_actions('ed000000-0000-4000-8000-000000000001'), 'created,status', 'a title edit leaves none');

set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000002');
update public.tasks set status = 'done', owner_id = 'ea000000-0000-4000-8000-000000000002', due_date = '2026-12-20' where id = 'ed000000-0000-4000-8000-000000000001';
reset role;
select is(pg_temp.notice_actions('ed000000-0000-4000-8000-000000000001'), 'created,status,owner,due,status', 'one edit of three things leaves three, owner, then due date, then status');
select is((select task_event ->> 'due_date' from pg_temp.notices('ed000000-0000-4000-8000-000000000001') offset 3 limit 1), '2026-12-20', 'the due date notice has the new date');

set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000002');
update public.tasks set due_date = null where id = 'ed000000-0000-4000-8000-000000000001';
delete from public.tasks where id = 'ed000000-0000-4000-8000-000000000001';
reset role;
select is(pg_temp.notice_actions('ed000000-0000-4000-8000-000000000001'), 'created,status,owner,due,status,due,deleted', 'removing the date and deleting the task each leave one');
select ok((select (task_event -> 'due_date') = 'null'::jsonb from pg_temp.notices('ed000000-0000-4000-8000-000000000001') offset 5 limit 1), 'a removed date reads as none');
select is((select task_event ->> 'title' from pg_temp.notices('ed000000-0000-4000-8000-000000000001') offset 6 limit 1), 'Master final v2', 'a deleted task''s notice still names it');

-- ---------------------------------------------------------------- Quiet
set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000003');
select is((select unread_count from public.my_channels() where id = 'eb000000-0000-4000-8000-000000000001'), 1, 'notices are not unread (only the message people wrote is)');
select is((select last_message_preview from public.my_channels() where id = 'eb000000-0000-4000-8000-000000000001'), 'Mezcla lista', 'nor the sidebar''s preview');
reset role;
select is(
  (select last_message_at from public.channels where id = 'eb000000-0000-4000-8000-000000000001'),
  (select created_at from public.messages where id = 'ec000000-0000-4000-8000-000000000001'),
  'nor the conversation''s last activity'
);
select is(
  (select count(*)::int from pg_temp.notices('ed000000-0000-4000-8000-000000000001') n, private.push_audience(n.id, false)),
  0,
  'nor anyone''s push, even at all with a device'
);
select is(
  (select count(*)::int from public.mentions where message_id in (select id from pg_temp.notices('ed000000-0000-4000-8000-000000000001'))),
  0,
  'nor a mention'
);

-- ---------------------------------------------------------------- Read like a message
set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.messages where kind = 'task'), 7, 'a member reads the notices');
select is(
  (select count(*)::int from public.channel_messages('eb000000-0000-4000-8000-000000000001') m where m ->> 'kind' = 'task'),
  7,
  'and gets them in the conversation''s pages, in place'
);
select ok(
  (select bool_and(m -> 'task_event' ? 'action') and bool_and(m -> 'task_event' is not null) from public.channel_messages('eb000000-0000-4000-8000-000000000001') m where m ->> 'kind' = 'task'),
  'each with its snapshot'
);
select ok(
  (select bool_and(m ->> 'kind' = 'text' and m -> 'task_event' = 'null'::jsonb) from public.channel_messages('eb000000-0000-4000-8000-000000000001') m where m ->> 'id' = 'ec000000-0000-4000-8000-000000000001'),
  'a message people wrote says text, with no snapshot'
);
reset role;
set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000004');
select is((select count(*)::int from public.messages where kind = 'task'), 0, 'a non-member reads none');
reset role;
set constraints all immediate;
select ok(
  (select count(*) from realtime.messages where topic = 'channel:eb000000-0000-4000-8000-000000000001' and event = 'message_created' and payload ->> 'kind' = 'task' and payload -> 'task_event' ->> 'action' = 'deleted') = 1,
  'message_created carries the notice'
);

-- ---------------------------------------------------------------- Nobody changes or answers one
select id as notice from pg_temp.notices('ed000000-0000-4000-8000-000000000001') limit 1 \gset
set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000002');
select throws_ok(format($$update public.messages set body = 'otra cosa' where id = %L$$, :'notice'), '42501', 'a task notice cannot change', 'its author cannot edit it');
select throws_ok(format($$update public.messages set deleted_at = now() where id = %L$$, :'notice'), '42501', 'a task notice cannot change', 'nor delete it');
select throws_ok(format($$select public.send_message(gen_random_uuid(), 'eb000000-0000-4000-8000-000000000001', 'Respuesta', %L)$$, :'notice'), '22023', 'a task notice cannot be answered', 'nor answer it');
select throws_ok($$insert into public.messages (id, channel_id, author_id, body, kind) values (gen_random_uuid(), 'eb000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000002', '', 'task')$$, '42501', null, 'nobody writes a kind');
select throws_ok($$insert into public.messages (id, channel_id, author_id, body, task_event) values (gen_random_uuid(), 'eb000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000002', 'x', '{"action": "deleted"}')$$, '42501', null, 'nor a snapshot');
reset role;
set local role authenticated;
select pg_temp.as_person('ea000000-0000-4000-8000-000000000001');
select throws_ok(format($$update public.messages set deleted_at = now() where id = %L$$, :'notice'), '42501', 'a task notice cannot change', 'the channel''s admin cannot delete it either');
reset role;
select throws_ok(
  $$insert into public.messages (id, channel_id, author_id, body, kind, task_event) values (gen_random_uuid(), 'eb000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000002', 'texto', 'task', '{"action": "created"}')$$,
  '23514', null, 'even the database keeps a notice''s body empty'
);

-- ---------------------------------------------------------------- Cascades still work
insert into public.tasks (id, channel_id, title, owner_id, created_by) values
  ('ed000000-0000-4000-8000-000000000002', 'eb000000-0000-4000-8000-000000000002', 'En un canal que se borra', 'ea000000-0000-4000-8000-000000000002', 'ea000000-0000-4000-8000-000000000002'),
  ('ed000000-0000-4000-8000-000000000003', 'eb000000-0000-4000-8000-000000000001', 'De alguien que se va', 'ea000000-0000-4000-8000-000000000005', 'ea000000-0000-4000-8000-000000000002');
-- A person's claims still set: the channel is gone before its tasks, so no notice is tried there.
select pg_temp.as_person('ea000000-0000-4000-8000-000000000002');
select lives_ok($$delete from public.channels where id = 'eb000000-0000-4000-8000-000000000002'$$, 'deleting a channel with tasks still works');
select set_config('request.jwt.claims', '', true);
select lives_ok($$delete from auth.users where id = 'ea000000-0000-4000-8000-000000000005'$$, 'deleting a person who owns a task still works');
select is(pg_temp.notice_actions('ed000000-0000-4000-8000-000000000003'), 'created', 'and leaves no notice: no person did it');

select * from finish();
rollback;
