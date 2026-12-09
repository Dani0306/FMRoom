-- O2: @mentions. Written by the database from the body, for active members other than the author,
-- never inside an email address; rewritten on an edit, gone on a delete; counted in my_channels();
-- carried by message_json() and message_created; never written by anyone signed in. The author
-- (AU), a member (BE), a non-member (CA), a removed member (RM).
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, aud, role, email) values
  ('f3000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'mn-au@test.test'),
  ('f3000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'mn-be@test.test'),
  ('f3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'mn-ca@test.test'),
  ('f3000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'mn-rm@test.test'),
  ('f3000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'mn-re@test.test');
update public.profiles set status = 'active', username = 'men_au', display_name = 'AU' where id = 'f3000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'men_be', display_name = 'BE' where id = 'f3000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'men_ca', display_name = 'CA' where id = 'f3000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'men_rm', display_name = 'RM' where id = 'f3000000-0000-4000-8000-000000000004';
update public.profiles set status = 'active', username = 'men_re', display_name = 'RE' where id = 'f3000000-0000-4000-8000-000000000005';
insert into public.channels (id, kind, name, created_by) values ('f4000000-0000-4000-8000-000000000001', 'public', 'mn canal', 'f3000000-0000-4000-8000-000000000001'), ('f4000000-0000-4000-8000-000000000002', 'public', 'mn muchas', 'f3000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002'), ('f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000004'), ('f4000000-0000-4000-8000-000000000002', 'f3000000-0000-4000-8000-000000000002');
update public.profiles set status = 'removed' where id = 'f3000000-0000-4000-8000-000000000004';
update public.channel_members set last_read_at = '2026-12-01 10:00' where user_id = 'f3000000-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.send_message('f5000000-0000-4000-8000-000000000001', 'f4000000-0000-4000-8000-000000000001', 'Hola @men_be y @MEN_BE, @men_ca no está; escribe a men_be@fmroom.test o a mí, @men_au; @men_rm se fue; @nadie')$$, 'a message with mentions is sent');
select results_eq($$select user_id from public.mentions where message_id = 'f5000000-0000-4000-8000-000000000001'$$, $$values ('f3000000-0000-4000-8000-000000000002'::uuid)$$, 'only the active member: not a non-member, not the author, not a removed person, not an email, once');
select is((select public.send_message('f5000000-0000-4000-8000-000000000002', 'f4000000-0000-4000-8000-000000000001', 'Listo, @men_be.') -> 'mentions'), '["f3000000-0000-4000-8000-000000000002"]'::jsonb, 'a trailing period is punctuation; the message as the app holds it carries the mention');
set constraints all immediate;
select is((select payload -> 'mentions' from realtime.messages where event = 'message_created' and payload ->> 'id' = 'f5000000-0000-4000-8000-000000000001'), '["f3000000-0000-4000-8000-000000000002"]'::jsonb, 'message_created carries them');
select lives_ok($$update public.messages set body = 'Ya no menciono a nadie' where id = 'f5000000-0000-4000-8000-000000000001'$$, 'the author edits the mention out');
select is((select count(*)::int from public.mentions where message_id = 'f5000000-0000-4000-8000-000000000001'), 0, 'its mentions are rewritten: none');
select is((select payload -> 'mentions' from realtime.messages where event = 'message_updated' and payload ->> 'id' = 'f5000000-0000-4000-8000-000000000001' order by inserted_at desc, id desc limit 1), '[]'::jsonb, 'and message_updated says so');
select lives_ok($$update public.messages set body = 'Otra vez @men_be' where id = 'f5000000-0000-4000-8000-000000000001'$$, 'and edits it back in');
select is((select count(*)::int from public.mentions where message_id = 'f5000000-0000-4000-8000-000000000001'), 1, 'one mention again');
select lives_ok($$update public.messages set deleted_at = now() where id = 'f5000000-0000-4000-8000-000000000002'$$, 'the author deletes a message with a mention');
select is((select count(*)::int from public.mentions where message_id = 'f5000000-0000-4000-8000-000000000002'), 0, 'a deleted message mentions nobody');
reset role;
-- 120 messages mentioning BE in the second conversation, after his read marker.
insert into public.messages (id, channel_id, author_id, body, created_at)
select gen_random_uuid(), 'f4000000-0000-4000-8000-000000000002', 'f3000000-0000-4000-8000-000000000001', '@men_be número ' || i, '2026-12-02 10:00'::timestamptz + make_interval(secs => i) from generate_series(1, 120) i;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select mention_count from public.my_channels() where id = 'f4000000-0000-4000-8000-000000000001'), 1, 'my mention count: messages after my read marker that mention me');
select is((select mention_count from public.my_channels() where id = 'f4000000-0000-4000-8000-000000000002'), 100, 'counted up to 100');
select ok((select count(*) from public.mentions where channel_id = 'f4000000-0000-4000-8000-000000000001') > 0, 'a member reads the conversation''s mentions');
select throws_ok($$insert into public.mentions (message_id, channel_id, user_id, created_at) values ('f5000000-0000-4000-8000-000000000003', 'f4000000-0000-4000-8000-000000000001', 'f3000000-0000-4000-8000-000000000002', now())$$, '42501', null, 'nobody signed in inserts a mention');
select throws_ok($$update public.mentions set user_id = 'f3000000-0000-4000-8000-000000000002' where message_id = 'f5000000-0000-4000-8000-000000000001'$$, '42501', null, 'nor changes one');
select throws_ok($$delete from public.mentions where message_id = 'f5000000-0000-4000-8000-000000000001'$$, '42501', null, 'nor deletes one');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f3000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.mentions where channel_id = 'f4000000-0000-4000-8000-000000000001'), 0, 'a non-member reads none');
reset role;

select * from finish();
rollback;
