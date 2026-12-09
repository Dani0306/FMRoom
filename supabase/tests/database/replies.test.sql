-- M5: replies. The quote in message_json(), and channel_messages_through(): an original three
-- pages back in one request, the 1,000 cap, and nothing for those who may not read it. The author
-- (AU), the one who replies (RE), a non-member (NO), a removed member (RM).
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, aud, role, email) values
  ('e9000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 're-au@test.test'),
  ('e9000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 're-re@test.test'),
  ('e9000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 're-no@test.test'),
  ('e9000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 're-rm@test.test');
update public.profiles set status = 'active', username = 're_au', display_name = 'AU' where id = 'e9000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 're_re', display_name = 'RE' where id = 'e9000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 're_no', display_name = 'NO' where id = 'e9000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 're_rm', display_name = 'RM' where id = 'e9000000-0000-4000-8000-000000000004';
insert into public.channels (id, kind, name, created_by) values
  ('ea000000-0000-4000-8000-000000000001', 'public', 're canal', 'e9000000-0000-4000-8000-000000000001'),
  ('ea000000-0000-4000-8000-000000000002', 'public', 're otro', 'e9000000-0000-4000-8000-000000000001'),
  ('ea000000-0000-4000-8000-000000000003', 'public', 're lejos', 'e9000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values
  ('ea000000-0000-4000-8000-000000000001', 'e9000000-0000-4000-8000-000000000002'), ('ea000000-0000-4000-8000-000000000001', 'e9000000-0000-4000-8000-000000000004'), ('ea000000-0000-4000-8000-000000000002', 'e9000000-0000-4000-8000-000000000002'), ('ea000000-0000-4000-8000-000000000003', 'e9000000-0000-4000-8000-000000000002');

-- In the channel: 40 older messages, the original (200 characters), 160 later ones, and a reply
-- as the newest. Times set by hand, one second apart, so the order is the times'.
insert into public.messages (id, channel_id, author_id, body, created_at)
select gen_random_uuid(), 'ea000000-0000-4000-8000-000000000001', 'e9000000-0000-4000-8000-000000000001', 'Antes ' || i, '2026-12-01 10:00'::timestamptz - make_interval(secs => i)
from generate_series(1, 40) i;
insert into public.messages (id, channel_id, author_id, body, created_at)
values ('eb000000-0000-4000-8000-000000000001', 'ea000000-0000-4000-8000-000000000001', 'e9000000-0000-4000-8000-000000000001', 'Original ' || repeat('x', 191), '2026-12-01 10:00');
insert into public.messages (id, channel_id, author_id, body, created_at)
select gen_random_uuid(), 'ea000000-0000-4000-8000-000000000001', 'e9000000-0000-4000-8000-000000000001', 'Después ' || i, '2026-12-01 10:00'::timestamptz + make_interval(secs => i)
from generate_series(1, 160) i;
insert into public.messages (id, channel_id, author_id, body, reply_to_id, created_at)
values ('eb000000-0000-4000-8000-000000000002', 'ea000000-0000-4000-8000-000000000001', 'e9000000-0000-4000-8000-000000000002', 'Respuesta', 'eb000000-0000-4000-8000-000000000001', '2026-12-01 10:10');
insert into public.messages (id, channel_id, author_id, body, created_at) values ('eb000000-0000-4000-8000-000000000003', 'ea000000-0000-4000-8000-000000000002', 'e9000000-0000-4000-8000-000000000001', 'En otro canal', '2026-12-01 09:00');
-- Far: an original, then 1,100 later messages.
insert into public.messages (id, channel_id, author_id, body, created_at) values ('eb000000-0000-4000-8000-000000000004', 'ea000000-0000-4000-8000-000000000003', 'e9000000-0000-4000-8000-000000000001', 'Muy atrás', '2026-12-01 08:00');
insert into public.messages (id, channel_id, author_id, body, created_at)
select gen_random_uuid(), 'ea000000-0000-4000-8000-000000000003', 'e9000000-0000-4000-8000-000000000001', 'Lejos ' || i, '2026-12-01 08:00'::timestamptz + make_interval(secs => i)
from generate_series(1, 1100) i;
update public.profiles set status = 'removed' where id = 'e9000000-0000-4000-8000-000000000004';

select function_privs_are('public', 'channel_messages_through', array['uuid', 'timestamptz', 'uuid', 'uuid'], 'anon', array[]::text[], 'anon cannot call channel_messages_through');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select (private.message_json(m) -> 'reply_to' ->> 'author_id') from public.messages m where m.id = 'eb000000-0000-4000-8000-000000000002'), 'e9000000-0000-4000-8000-000000000001', 'a reply carries the original''s author');
select is((select char_length(private.message_json(m) -> 'reply_to' ->> 'body') from public.messages m where m.id = 'eb000000-0000-4000-8000-000000000002'), 140, 'and its first 140 characters');
select is((select private.message_json(m) -> 'reply_to' -> 'deleted' from public.messages m where m.id = 'eb000000-0000-4000-8000-000000000002'), 'false'::jsonb, 'and that it is not deleted');
select is((select private.message_json(m) -> 'reply_to' from public.messages m where m.id = 'eb000000-0000-4000-8000-000000000001'), 'null'::jsonb, 'a message that answers nothing has no quote');
select is((select p -> 'reply_to' ->> 'id' from public.channel_messages('ea000000-0000-4000-8000-000000000001') p limit 1), 'eb000000-0000-4000-8000-000000000001', 'a page carries the quote too');
select is((select count(*)::int from (select created_at, id from public.messages where channel_id = 'ea000000-0000-4000-8000-000000000001' order by created_at desc, id desc offset 49 limit 1) c, public.channel_messages_through('ea000000-0000-4000-8000-000000000001', c.created_at, c.id, 'eb000000-0000-4000-8000-000000000001')), 150, 'three pages back: everything to the original, rounded up to whole pages');
select ok((select bool_or(p ->> 'id' = 'eb000000-0000-4000-8000-000000000001') from (select created_at, id from public.messages where channel_id = 'ea000000-0000-4000-8000-000000000001' order by created_at desc, id desc offset 49 limit 1) c, public.channel_messages_through('ea000000-0000-4000-8000-000000000001', c.created_at, c.id, 'eb000000-0000-4000-8000-000000000001') p), 'the original is in them');
select is((select count(*)::int from (select created_at, id from public.messages where channel_id = 'ea000000-0000-4000-8000-000000000001' order by created_at desc, id desc offset 49 limit 1) c, public.channel_messages_through('ea000000-0000-4000-8000-000000000001', c.created_at, c.id, 'eb000000-0000-4000-8000-000000000001') p where (p ->> 'created_at')::timestamptz >= c.created_at), 0, 'all of them older than the cursor');
select is((select p ->> 'body' from (select created_at, id from public.messages where channel_id = 'ea000000-0000-4000-8000-000000000001' order by created_at desc, id desc offset 49 limit 1) c, public.channel_messages_through('ea000000-0000-4000-8000-000000000001', c.created_at, c.id, 'eb000000-0000-4000-8000-000000000001') p limit 1), 'Después 111', 'newest first, right after the cursor');
select is_empty($$select * from public.channel_messages_through('ea000000-0000-4000-8000-000000000001', '2026-12-01 10:00', 'eb000000-0000-4000-8000-000000000001', 'eb000000-0000-4000-8000-000000000001')$$, 'nothing when the original is already loaded');
select is_empty($$select * from public.channel_messages_through('ea000000-0000-4000-8000-000000000001', null, null, 'eb000000-0000-4000-8000-000000000003')$$, 'nothing for a message of another channel');
select is((select count(*)::int from public.channel_messages_through('ea000000-0000-4000-8000-000000000003', null, null, 'eb000000-0000-4000-8000-000000000004')), 1000, 'at most 1,000');
select is((select count(*)::int from public.channel_messages_through('ea000000-0000-4000-8000-000000000003', null, null, 'eb000000-0000-4000-8000-000000000004') p where p ->> 'id' = 'eb000000-0000-4000-8000-000000000004'), 0, 'so an original further back is not reached');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is_empty($$select * from public.channel_messages_through('ea000000-0000-4000-8000-000000000001', null, null, 'eb000000-0000-4000-8000-000000000001')$$, 'a non-member gets nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is_empty($$select * from public.channel_messages_through('ea000000-0000-4000-8000-000000000001', null, null, 'eb000000-0000-4000-8000-000000000001')$$, 'a removed person gets nothing');
reset role;
update public.messages set deleted_at = now() where id = 'eb000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e9000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select private.message_json(m) -> 'reply_to' -> 'deleted' from public.messages m where m.id = 'eb000000-0000-4000-8000-000000000002'), 'true'::jsonb, 'once the original is deleted, the quote says so');
select is((select private.message_json(m) -> 'reply_to' ->> 'body' from public.messages m where m.id = 'eb000000-0000-4000-8000-000000000002'), '', 'with no text left in it');
reset role;

select * from finish();
rollback;
