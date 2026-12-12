-- A9: the first company admin reads every public and private channel, read-only, and never a direct
-- message. People: the founder (FO, Ana from the seed), a channel's creator (CR), a member (MB), two
-- people in a direct message (D1, D2), another company admin who is not the founder (AD).
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

insert into auth.users (id, aud, role, email) values
  ('ec100000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'fr-cr@test.test'),
  ('ec100000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'fr-mb@test.test'),
  ('ec100000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'fr-d1@test.test'),
  ('ec100000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'fr-d2@test.test'),
  ('ec100000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'fr-ad@test.test');
update public.profiles set status = 'active', username = 'fr_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'fr-%';
update public.profiles set role = 'admin' where email = 'fr-ad@test.test';
select id as founder from public.profiles where founder \gset

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;

-- A private channel the founder is not in, with a message, a file, a mention, a task and a reaction.
set local role authenticated;
select pg_temp.as_person('ec100000-0000-4000-8000-000000000001');
insert into public.channels (id, kind, name) values ('ed100000-0000-4000-8000-000000000001', 'private', 'fr privado');
insert into public.channel_members (channel_id, user_id) values ('ed100000-0000-4000-8000-000000000001', 'ec100000-0000-4000-8000-000000000002');
select public.send_message('ee100000-0000-4000-8000-000000000001', 'ed100000-0000-4000-8000-000000000001', 'Presupuesto del videoclip @fr_mb');
insert into public.tasks (id, channel_id, title, owner_id) values ('ef100000-0000-4000-8000-000000000001', 'ed100000-0000-4000-8000-000000000001', 'Cerrar presupuesto', 'ec100000-0000-4000-8000-000000000002');
insert into public.reactions (message_id, emoji) values ('ee100000-0000-4000-8000-000000000001', 'fire');
reset role;
insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes)
  values ('ea200000-0000-4000-8000-000000000001', 'ee100000-0000-4000-8000-000000000001', 'ed100000-0000-4000-8000-000000000001', 0, 'file',
          'ed100000-0000-4000-8000-000000000001/ee100000-0000-4000-8000-000000000001/presupuesto.pdf', 'presupuesto-video.pdf', 'application/pdf', 10);
-- A direct message between two others.
set local role authenticated;
select pg_temp.as_person('ec100000-0000-4000-8000-000000000003');
select public.open_dm('ec100000-0000-4000-8000-000000000004') as dm \gset
select public.send_message(gen_random_uuid(), :'dm', 'Presupuesto, solo entre nosotros');
reset role;

-- ---------------------------------------------------------------- The founder reads
set local role authenticated;
select pg_temp.as_person(:'founder');
select is((select count(*)::int from public.messages where channel_id = 'ed100000-0000-4000-8000-000000000001' and kind = 'text'), 1, 'the founder reads a private channel''s messages without being in it');
select is((select count(*)::int from public.channel_messages('ed100000-0000-4000-8000-000000000001') m where m ->> 'kind' = 'text'), 1, 'its pages too');
select is((select count(*)::int from public.attachments where channel_id = 'ed100000-0000-4000-8000-000000000001'), 1, 'its files');
select ok(private.can_read_attachment('ed100000-0000-4000-8000-000000000001/ee100000-0000-4000-8000-000000000001/presupuesto.pdf'), 'and may sign a file''s address');
select is((select count(*)::int from public.mentions where channel_id = 'ed100000-0000-4000-8000-000000000001'), 1, 'its mentions');
select is((select count(*)::int from public.tasks where channel_id = 'ed100000-0000-4000-8000-000000000001'), 1, 'its tasks');
select is((select count(*)::int from public.reactions where channel_id = 'ed100000-0000-4000-8000-000000000001'), 1, 'its reactions');
select ok(private.is_member_of_topic('channel:ed100000-0000-4000-8000-000000000001'), 'and may receive its live topic');
select is((select count(*)::int from public.search('presupuesto', null, 'messages') r where r.channel_id = 'ed100000-0000-4000-8000-000000000001'), 1, 'search finds its message');
select is((select count(*)::int from public.search('presupuesto', null, 'files')), 1, 'and its file');
select is((select array_agg(name) from public.other_channels() where name like 'fr %'), array['fr privado'], 'other_channels() lists it');

-- ---------------------------------------------------------------- And writes nothing
select throws_ok($$select public.send_message(gen_random_uuid(), 'ed100000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'the founder cannot send there');
select throws_ok($$insert into public.reactions (message_id, emoji) values ('ee100000-0000-4000-8000-000000000001', 'heart')$$, '42501', null, 'nor react');
select throws_ok($$insert into public.tasks (id, channel_id, title, owner_id) values (gen_random_uuid(), 'ed100000-0000-4000-8000-000000000001', 'x', null)$$, '42501', null, 'nor create a task');
update public.tasks set status = 'done' where id = 'ef100000-0000-4000-8000-000000000001';
select throws_ok($$select public.mark_read('ed100000-0000-4000-8000-000000000001')$$, '42501', null, 'nor mark it read');
select throws_ok($$insert into public.channel_focus (user_id, channel_id) values ((select auth.uid()), 'ed100000-0000-4000-8000-000000000001')$$, '42501', null, 'nor note it in focus');

-- ---------------------------------------------------------------- Never a direct message
select is((select count(*)::int from public.messages where channel_id = :'dm'), 0, 'the founder reads nothing of a direct message between two others');
select ok(not private.is_member_of_topic('channel:' || :'dm'), 'nor receives its topic');
select is((select count(*)::int from public.search('presupuesto', null, 'messages') r where r.channel_id = :'dm'::uuid), 0, 'nor finds it by search');
select is((select count(*)::int from public.other_channels() where id = :'dm'), 0, 'nor sees it among other channels');
reset role;
select is((select status::text from public.tasks where id = 'ef100000-0000-4000-8000-000000000001'), 'todo', 'the task the founder tried to move did not move');

-- ---------------------------------------------------------------- Nobody else changes
set local role authenticated;
select pg_temp.as_person('ec100000-0000-4000-8000-000000000005');
select is((select count(*)::int from public.messages where channel_id = 'ed100000-0000-4000-8000-000000000001') + (select count(*)::int from public.other_channels()), 0,
  'another company admin, not in it, still reads none of it and has no other channels');
reset role;

select * from finish();
rollback;
