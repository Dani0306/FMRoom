-- C6: membership notices. Joined, added, removed, left and removed from FMRoom each leave a message of
-- kind `member`, written by the database; nothing for a direct message, the creator at creation, a
-- channel being deleted or a profile's cascade; quiet; nobody edits, deletes, answers, reacts to or
-- writes one. People: the creator (CR, at all, with a device), a newcomer (NW), another (OT), a member
-- later removed from FMRoom (MB), a non-member (NO).
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

insert into auth.users (id, aud, role, email) values
  ('ea100000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'mn-cr@test.test'),
  ('ea100000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'mn-nw@test.test'),
  ('ea100000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'mn-ot@test.test'),
  ('ea100000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'mn-mb@test.test'),
  ('ea100000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'mn-no@test.test');
update public.profiles set status = 'active', username = 'mn_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'mn-%';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('ea100000-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/mn-cr', repeat('B', 87), repeat('a', 22));

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.actions() returns text language sql as $$
  select coalesce(string_agg(member_event ->> 'action', ',' order by created_at, id), '')
  from public.messages where kind = 'member' and channel_id = 'eb100000-0000-4000-8000-000000000001'
$$;
create function pg_temp.last_notice() returns public.messages language sql as $$
  select * from public.messages where kind = 'member' and channel_id = 'eb100000-0000-4000-8000-000000000001' order by created_at desc, id desc limit 1
$$;

-- ---------------------------------------------------------------- Each change leaves one
set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
insert into public.channels (id, kind, name) values ('eb100000-0000-4000-8000-000000000001', 'public', 'mn canal');
reset role;
select is(pg_temp.actions(), '', 'creating a channel leaves no notice for its creator');
update public.channel_members set notify = 'all', last_read_at = now() - interval '1 day' where user_id = 'ea100000-0000-4000-8000-000000000001';

set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000002');
insert into public.channel_members (channel_id, user_id) values ('eb100000-0000-4000-8000-000000000001', 'ea100000-0000-4000-8000-000000000002');
reset role;
select is(pg_temp.actions(), 'joined', 'joining leaves one');
select is(((pg_temp.last_notice()).member_event - 'user_id'), '{"action": "joined", "actor_id": null}'::jsonb, 'with no actor beside the person');
select is((pg_temp.last_notice()).author_id, 'ea100000-0000-4000-8000-000000000002'::uuid, 'by the person who joined');

set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values
  ('eb100000-0000-4000-8000-000000000001', 'ea100000-0000-4000-8000-000000000003'),
  ('eb100000-0000-4000-8000-000000000001', 'ea100000-0000-4000-8000-000000000004');
reset role;
select is(pg_temp.actions(), 'joined,added,added', 'adding someone leaves one each');
select is(((pg_temp.last_notice()).member_event ->> 'actor_id'), 'ea100000-0000-4000-8000-000000000001', 'naming who added them');

set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
delete from public.channel_members where channel_id = 'eb100000-0000-4000-8000-000000000001' and user_id = 'ea100000-0000-4000-8000-000000000003';
reset role;
select is(pg_temp.actions(), 'joined,added,added,removed', 'removing someone leaves one');
select is(((pg_temp.last_notice()).member_event ->> 'user_id'), 'ea100000-0000-4000-8000-000000000003', 'naming who was removed');

set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000002');
delete from public.channel_members where channel_id = 'eb100000-0000-4000-8000-000000000001' and user_id = 'ea100000-0000-4000-8000-000000000002';
reset role;
select is(pg_temp.actions(), 'joined,added,added,removed,left', 'leaving leaves one');

-- The secret key carries no person.
select set_config('request.jwt.claims', '', true);
set local role service_role;
select public.remove_person('ea100000-0000-4000-8000-000000000004');
reset role;
select is(pg_temp.actions(), 'joined,added,added,removed,left,removed', 'removal from FMRoom leaves one');
select is(((pg_temp.last_notice()).member_event -> 'actor_id'), 'null'::jsonb, 'with no actor');

-- ---------------------------------------------------------------- Nothing where nothing should be
set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
select public.open_dm('ea100000-0000-4000-8000-000000000002');
reset role;
select is((select count(*)::int from public.messages m join public.channels c on c.id = m.channel_id where m.kind = 'member' and c.kind = 'dm'), 0, 'a direct message has none');
insert into public.channels (id, kind, name, created_by) values ('eb100000-0000-4000-8000-000000000002', 'public', 'mn borrado', 'ea100000-0000-4000-8000-000000000001');
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
select lives_ok($$delete from public.channels where id = 'eb100000-0000-4000-8000-000000000002'$$, 'deleting a channel with members still works');
select set_config('request.jwt.claims', '', true);
select lives_ok($$delete from auth.users where id = 'ea100000-0000-4000-8000-000000000005'$$, 'a profile''s cascade still works');

-- ---------------------------------------------------------------- Quiet
set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
select is((select unread_count from public.my_channels() where id = 'eb100000-0000-4000-8000-000000000001'), 0, 'notices are not unread');
select is((select last_message_preview from public.my_channels() where id = 'eb100000-0000-4000-8000-000000000001'), null, 'nor the preview');
reset role;
select is((select last_message_at from public.channels where id = 'eb100000-0000-4000-8000-000000000001'), null, 'nor the last activity');
select is((select count(*)::int from private.push_audience((pg_temp.last_notice()).id, false)), 0, 'nor anyone''s push');

-- ---------------------------------------------------------------- Read, never changed
set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000001');
select is(
  (select count(*)::int from public.channel_messages('eb100000-0000-4000-8000-000000000001') m where m ->> 'kind' = 'member' and m -> 'member_event' ? 'action'),
  6, 'the conversation''s pages carry them, with their snapshot'
);
select id as notice from public.messages where kind = 'member' and channel_id = 'eb100000-0000-4000-8000-000000000001' limit 1 \gset
select throws_ok(format($$update public.messages set deleted_at = now() where id = %L$$, :'notice'), '42501', 'a notice cannot change', 'the channel''s admin cannot delete one');
select throws_ok(format($$select public.send_message(gen_random_uuid(), 'eb100000-0000-4000-8000-000000000001', 'Hola', %L)$$, :'notice'), '22023', 'a notice cannot be answered', 'nor answer one');
select throws_ok(format($$insert into public.reactions (message_id, emoji) values (%L, 'heart')$$, :'notice'), '23514', 'that message takes no reactions', 'nor react to one');
select throws_ok($$insert into public.messages (id, channel_id, author_id, body, kind) values (gen_random_uuid(), 'eb100000-0000-4000-8000-000000000001', 'ea100000-0000-4000-8000-000000000001', '', 'member')$$, '42501', null, 'nobody writes the kind');
select throws_ok($$insert into public.messages (id, channel_id, author_id, body, member_event) values (gen_random_uuid(), 'eb100000-0000-4000-8000-000000000001', 'ea100000-0000-4000-8000-000000000001', 'x', '{"action": "left"}')$$, '42501', null, 'nor the snapshot');
reset role;
set local role authenticated;
select pg_temp.as_person('ea100000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.messages where kind = 'member'), 0, 'someone no longer in the channel reads none');
reset role;
select throws_ok(
  $$insert into public.messages (id, channel_id, author_id, body, kind, member_event) values (gen_random_uuid(), 'eb100000-0000-4000-8000-000000000001', null, 'texto', 'member', '{"action": "left", "user_id": "x"}')$$,
  '23514', null, 'even the database keeps a notice''s body empty'
);

select * from finish();
rollback;
