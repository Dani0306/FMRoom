-- M1: messages, row by row of "Who can do what": company admin who is a member (CA), company
-- admin who is not (CX), channel admin (AD), author (AU), another member (OT), non-member (NO),
-- invited (IN), removed (RM), anon. Each block acts as one person, then returns to the owner.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

insert into auth.users (id, aud, role, email) values
  ('a1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'msg-ca@test.test'),
  ('a1000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'msg-cx@test.test'),
  ('a1000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'msg-ad@test.test'),
  ('a1000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'msg-au@test.test'),
  ('a1000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'msg-ot@test.test'),
  ('a1000000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'msg-no@test.test'),
  ('a1000000-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'msg-in@test.test'),
  ('a1000000-0000-4000-8000-000000000008', 'authenticated', 'authenticated', 'msg-rm@test.test');
update public.profiles set status = 'active', username = 'msg_ca', display_name = 'CA', role = 'admin' where id = 'a1000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'msg_cx', display_name = 'CX', role = 'admin' where id = 'a1000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'msg_ad', display_name = 'AD' where id = 'a1000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'msg_au', display_name = 'AU' where id = 'a1000000-0000-4000-8000-000000000004';
update public.profiles set status = 'active', username = 'msg_ot', display_name = 'OT' where id = 'a1000000-0000-4000-8000-000000000005';
update public.profiles set status = 'active', username = 'msg_no', display_name = 'NO' where id = 'a1000000-0000-4000-8000-000000000006';
update public.profiles set status = 'active', username = 'msg_rm', display_name = 'RM' where id = 'a1000000-0000-4000-8000-000000000008';
insert into public.channels (id, kind, name, created_by) values
  ('b1000000-0000-4000-8000-000000000001', 'public', 'msg público', 'a1000000-0000-4000-8000-000000000003'),
  ('b1000000-0000-4000-8000-000000000002', 'private', 'msg privado', 'a1000000-0000-4000-8000-000000000003'),
  ('b1000000-0000-4000-8000-000000000003', 'public', 'msg archivado', 'a1000000-0000-4000-8000-000000000003');
insert into public.channel_members (channel_id, user_id) values
  ('b1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000004'), ('b1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000005'), ('b1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001'),
  ('b1000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000004'), ('b1000000-0000-4000-8000-000000000003', 'a1000000-0000-4000-8000-000000000004');
update public.channels set archived_at = now() where id = 'b1000000-0000-4000-8000-000000000003';
with dm as (insert into public.channels (id, kind, dm_key) values ('b1000000-0000-4000-8000-000000000004', 'dm', 'a1000000-0000-4000-8000-000000000004:a1000000-0000-4000-8000-000000000005') returning id)
insert into public.channel_members (channel_id, user_id) select dm.id, x from dm, unnest(array['a1000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000005']::uuid[]) x;
with dm as (insert into public.channels (id, kind, dm_key) values ('b1000000-0000-4000-8000-000000000005', 'dm', 'a1000000-0000-4000-8000-000000000004:a1000000-0000-4000-8000-000000000008') returning id)
insert into public.channel_members (channel_id, user_id) select dm.id, x from dm, unnest(array['a1000000-0000-4000-8000-000000000004', 'a1000000-0000-4000-8000-000000000008']::uuid[]) x;
insert into public.messages (id, channel_id, author_id, body) values ('c1000000-0000-4000-8000-000000000099', 'b1000000-0000-4000-8000-000000000005', 'a1000000-0000-4000-8000-000000000008', 'Antes de irme');
update public.profiles set status = 'removed' where id = 'a1000000-0000-4000-8000-000000000008';

-- ---------------------------------------------------------------- Who may call send_message
select function_privs_are('public', 'send_message', array['uuid', 'uuid', 'text', 'uuid', 'jsonb'], 'anon', array[]::text[], 'anon cannot call send_message');
select is((select prosecdef from pg_proc where oid = 'public.send_message(uuid, uuid, text, uuid, jsonb)'::regprocedure), false, 'send_message runs with the caller''s rights');

-- ---------------------------------------------------------------- Send
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((public.send_message('c1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Hola')) ->> 'author_id', 'a1000000-0000-4000-8000-000000000004', 'a member sends to a public channel, as themselves');
select is((public.send_message('c1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Otra cosa')) ->> 'body', 'Hola', 'the same id again returns the stored message, not a new one');
select lives_ok($$select public.send_message('c1000000-0000-4000-8000-000000000006', 'b1000000-0000-4000-8000-000000000002', 'Hola')$$, 'a member sends to a private channel');
select lives_ok($$select public.send_message('c1000000-0000-4000-8000-000000000009', 'b1000000-0000-4000-8000-000000000004', 'Hola')$$, 'a person sends a direct message');
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000011', 'b1000000-0000-4000-8000-000000000005', 'Hola')$$, '42501', null, 'a direct message with a removed person cannot be written to');
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000003', 'Hola')$$, '42501', null, 'nobody writes in an archived channel');
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', '   ')$$, '22023', 'a message cannot be empty', 'an empty message is refused');
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', repeat('a', 4001))$$, '23514', null, 'a message over 4,000 characters is refused');
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000007', 'b1000000-0000-4000-8000-000000000001', 'Respuesta', 'c1000000-0000-4000-8000-000000000006')$$, '22023', 'a reply answers a message of the same channel', 'a reply to a message of another channel is refused');
select lives_ok($$select public.send_message('c1000000-0000-4000-8000-000000000007', 'b1000000-0000-4000-8000-000000000001', 'Respuesta', 'c1000000-0000-4000-8000-000000000001')$$, 'a reply to a message of the same channel is sent');
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', 'Con archivo', null, '[{}]')$$, '22023', 'a file belongs in its message''s folder', 'a file with no path is refused (M6: attachments.test.sql has the rest)');
select throws_ok($$insert into public.messages (id, channel_id, author_id, body) values ('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000005', 'En nombre de otro')$$, '42501', null, 'nobody writes in someone else''s name');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 'Hola')$$, '23505', 'that message id is taken', 'an id another person used is refused');
reset role;
select is((select count(*)::int from public.messages where id = 'c1000000-0000-4000-8000-000000000001'), 1, 'sent twice, stored once');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'a non-member cannot send');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'a company admin who is not a member cannot send');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000007","role":"authenticated"}', true);
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'an invited person cannot send');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
select throws_ok($$select public.send_message('c1000000-0000-4000-8000-000000000008', 'b1000000-0000-4000-8000-000000000001', 'Hola')$$, '42501', null, 'a removed person cannot send');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.send_message('c1000000-0000-4000-8000-000000000010', 'b1000000-0000-4000-8000-000000000001', 'Hola')$$, 'a company admin who is a member sends');
reset role;

-- ---------------------------------------------------------------- Read
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select ok((select count(*) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000001') > 0, 'a member reads their channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select ok((select count(*) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000001') = 0, 'a non-member reads nothing, even of a public channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select ok((select count(*) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000001') = 0, 'a company admin reads only where they are a member');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select ok((select count(*) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000002') = 0, 'a member of one channel reads nothing of another private one');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
select ok((select count(*) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000005') = 0, 'a removed person reads nothing, not even their direct messages');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select ok((select count(*) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000005') > 0, 'the other person still reads a direct message with someone removed');
reset role;

-- ---------------------------------------------------------------- Edit
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$update public.messages set body = 'Hola, editado' where id = 'c1000000-0000-4000-8000-000000000001'$$, 'the author edits their message');
select ok((select edited_at is not null from public.messages where id = 'c1000000-0000-4000-8000-000000000001'), 'an edit is stamped by the database');
select throws_ok($$update public.messages set body = '  ' where id = 'c1000000-0000-4000-8000-000000000001'$$, '22023', 'a message cannot be empty', 'an edit cannot empty a message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is_empty($$update public.messages set body = 'Ajeno' where id = 'c1000000-0000-4000-8000-000000000001' returning 1$$, 'another member cannot edit it');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$update public.messages set body = 'Del admin' where id = 'c1000000-0000-4000-8000-000000000001'$$, '42501', 'only its author edits a message', 'a channel admin cannot edit someone else''s message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$update public.messages set body = 'De la empresa' where id = 'c1000000-0000-4000-8000-000000000001'$$, '42501', 'only its author edits a message', 'a company admin cannot edit someone else''s message');
reset role;

-- ---------------------------------------------------------------- Delete
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select public.send_message('c1000000-0000-4000-8000-000000000002', 'b1000000-0000-4000-8000-000000000001', 'Para borrar');
select public.send_message('c1000000-0000-4000-8000-000000000004', 'b1000000-0000-4000-8000-000000000001', 'Lo borra la empresa');
select public.send_message('c1000000-0000-4000-8000-000000000005', 'b1000000-0000-4000-8000-000000000001', 'Fuera de alcance');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select public.send_message('c1000000-0000-4000-8000-000000000003', 'b1000000-0000-4000-8000-000000000001', 'Lo borra el admin');
select is_empty($$update public.messages set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000002' returning 1$$, 'a member cannot delete someone else''s message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$update public.messages set deleted_at = '2001-01-01' where id = 'c1000000-0000-4000-8000-000000000002'$$, 'the author deletes their message');
reset role;
select is((select (deleted_at, body) from public.messages where id = 'c1000000-0000-4000-8000-000000000002'), (now(), ''::text), 'deleted at the database''s clock, the body emptied');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$update public.messages set body = 'Revivido' where id = 'c1000000-0000-4000-8000-000000000002'$$, '42501', 'a deleted message cannot change', 'a deleted message cannot be edited');
select throws_ok($$delete from public.messages where id = 'c1000000-0000-4000-8000-000000000001'$$, '42501', null, 'nobody removes a message, not even its author');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok($$update public.messages set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000003'$$, 'a channel admin deletes another person''s message');
select throws_ok($$update public.messages set deleted_at = null where id = 'c1000000-0000-4000-8000-000000000003'$$, '42501', 'a deleted message cannot change', 'nobody undeletes a message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$update public.messages set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000004'$$, 'a company admin who is a member deletes another person''s message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is_empty($$update public.messages set deleted_at = now() where id = 'c1000000-0000-4000-8000-000000000005' returning 1$$, 'a company admin who is not a member cannot delete there');
reset role;

-- ---------------------------------------------------------------- The channel's last activity
select is((select last_message_at from public.channels where id = 'b1000000-0000-4000-8000-000000000001'), (select max(created_at) from public.messages where channel_id = 'b1000000-0000-4000-8000-000000000001'), 'last_message_at follows the newest message');

-- ---------------------------------------------------------------- Announcements
set constraints all immediate;
select ok((select count(*) from realtime.messages where topic = 'channel:b1000000-0000-4000-8000-000000000001' and event = 'message_created' and payload ->> 'id' = 'c1000000-0000-4000-8000-000000000001') = 1, 'message_created is sent once, at commit, even for a message sent twice');
select is((select payload ->> 'body' from realtime.messages where topic = 'channel:b1000000-0000-4000-8000-000000000001' and event = 'message_created' and payload ->> 'id' = 'c1000000-0000-4000-8000-000000000001'), 'Hola, editado', 'with the message as it stands at commit');
select ok((select count(*) from realtime.messages where topic = 'channel:b1000000-0000-4000-8000-000000000001' and event = 'message_updated' and payload ->> 'id' = 'c1000000-0000-4000-8000-000000000001') >= 1, 'message_updated is sent on an edit');
select ok((select bool_and(payload ->> 'body' = '' and payload ->> 'deleted_at' is not null) from realtime.messages where event = 'message_updated' and payload ->> 'id' = 'c1000000-0000-4000-8000-000000000002'), 'and on a delete, with the body gone');
create function pg_temp.send_then_fail() returns void language plpgsql as $f$
begin
  perform public.send_message('c1000000-0000-4000-8000-000000000012', 'b1000000-0000-4000-8000-000000000001', 'Nunca llega');
  set constraints all immediate;
  raise exception 'rolled back';
end $f$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select pg_temp.send_then_fail()$$, 'P0001', 'rolled back', 'setup: a send that is rolled back');
reset role;
select is((select count(*)::int from realtime.messages where payload ->> 'id' = 'c1000000-0000-4000-8000-000000000012'), 0, 'a send that is rolled back announces nothing');

-- ---------------------------------------------------------------- my_channels: the preview
alter table public.messages disable trigger messages_guard_change;
update public.messages set created_at = now() + interval '1 minute' where id = 'c1000000-0000-4000-8000-000000000005';
update public.messages set created_at = now() + interval '2 minutes' where id = 'c1000000-0000-4000-8000-000000000004';
alter table public.messages enable trigger messages_guard_change;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select last_message_preview from public.my_channels() where id = 'b1000000-0000-4000-8000-000000000001'), 'Fuera de alcance', 'the preview is the newest message that is not deleted');
select is((select last_message_author_id from public.my_channels() where id = 'b1000000-0000-4000-8000-000000000001'), 'a1000000-0000-4000-8000-000000000004'::uuid, 'with its author');
reset role;

select * from finish();
rollback;
