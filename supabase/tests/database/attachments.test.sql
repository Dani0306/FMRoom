-- M6: files. Uploading for each kind of person; send_message() with files; who reads them after;
-- deleting a message removes its rows and queues the removal of its files; claim_cleanup() for the
-- secret key only, once; the daily sweep. The author (AU), another member (ME), a non-member (NO),
-- an invited (IN) and a removed (RM) person.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

insert into auth.users (id, aud, role, email) values
  ('ec000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'at-au@test.test'),
  ('ec000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'at-me@test.test'),
  ('ec000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'at-no@test.test'),
  ('ec000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'at-in@test.test'),
  ('ec000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'at-rm@test.test');
update public.profiles set status = 'active', username = 'at_au', display_name = 'AU' where id = 'ec000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'at_me', display_name = 'ME' where id = 'ec000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'at_no', display_name = 'NO' where id = 'ec000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'at_rm', display_name = 'RM' where id = 'ec000000-0000-4000-8000-000000000005';
insert into public.channels (id, kind, name, created_by) values
  ('ed000000-0000-4000-8000-000000000001', 'public', 'at canal', 'ec000000-0000-4000-8000-000000000001'),
  ('ed000000-0000-4000-8000-000000000002', 'public', 'at archivado', 'ec000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values ('ed000000-0000-4000-8000-000000000001', 'ec000000-0000-4000-8000-000000000002'), ('ed000000-0000-4000-8000-000000000001', 'ec000000-0000-4000-8000-000000000005'), ('ed000000-0000-4000-8000-000000000001', 'ec000000-0000-4000-8000-000000000004');
insert into public.messages (id, channel_id, author_id, body) values ('ee000000-0000-4000-8000-000000000001', 'ed000000-0000-4000-8000-000000000001', 'ec000000-0000-4000-8000-000000000001', 'Ya enviado');
update public.channels set archived_at = now() where id = 'ed000000-0000-4000-8000-000000000002';
update public.profiles set status = 'removed' where id = 'ec000000-0000-4000-8000-000000000005';

-- ---------------------------------------------------------------- Uploading

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf', 'ec000000-0000-4000-8000-000000000001', '{"size": 1234, "mimetype": "application/pdf"}')$$, 'a member uploads a file into a new message''s folder');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002.webp', 'ec000000-0000-4000-8000-000000000001', '{"size": 50000, "mimetype": "image/webp"}'); insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002-thumb.webp', 'ec000000-0000-4000-8000-000000000001', '{"size": 8000, "mimetype": "image/webp"}')$$, 'and a picture with its small copy');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000002/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000003.pdf', 'ec000000-0000-4000-8000-000000000001', '{"size": 1234, "mimetype": "application/pdf"}')$$, '42501', null, 'not into an archived channel');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000001/ef000000-0000-4000-8000-000000000003.pdf', 'ec000000-0000-4000-8000-000000000001', '{"size": 1234, "mimetype": "application/pdf"}')$$, '42501', null, 'not into a message already sent');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/no-es-un-id.pdf', 'ec000000-0000-4000-8000-000000000001', '{"size": 1234, "mimetype": "application/pdf"}')$$, '42501', null, 'not under a malformed name');
select is((select count(*)::int from storage.objects where name like 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/%'), 3, 'the uploader reads their uploads while unsent');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000003.pdf', 'ec000000-0000-4000-8000-000000000003', '{"size": 1234, "mimetype": "application/pdf"}')$$, '42501', null, 'a non-member uploads nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000003.pdf', 'ec000000-0000-4000-8000-000000000004', '{"size": 1234, "mimetype": "application/pdf"}')$$, '42501', null, 'an invited person uploads nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000003.pdf', 'ec000000-0000-4000-8000-000000000005', '{"size": 1234, "mimetype": "application/pdf"}')$$, '42501', null, 'a removed person uploads nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where name like 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/%'), 0, 'another member does not read an unsent upload');
select set_config('storage.allow_delete_query', 'true', true);
select is_empty($$delete from storage.objects where name = 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf' returning 1$$, 'nor removes it');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000004.pdf', 'ec000000-0000-4000-8000-000000000002', '{"size": 1234, "mimetype": "application/pdf"}')$$, 'that member uploads for a message of their own');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('storage.allow_delete_query', 'true', true);
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000005.pdf', 'ec000000-0000-4000-8000-000000000001', '{"size": 1234, "mimetype": "application/pdf"}')$$, 'an upload that will be cancelled');
select results_eq($$delete from storage.objects where name = 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000005.pdf' returning 1$$, $$values (1)$$, 'the uploader removes it while unsent');

-- ---------------------------------------------------------------- Sending with files
select lives_ok($$select public.send_message('ee000000-0000-4000-8000-000000000002', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-000000000001","kind":"file","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf","thumb_path":null,"file_name":"contrato.pdf","mime_type":"application/pdf","size_bytes":999999,"waveform":null},{"id":"ef000000-0000-4000-8000-000000000002","kind":"image","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002.webp","thumb_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002-thumb.webp","file_name":"foto.webp","mime_type":"image/webp","size_bytes":1,"width":1600,"height":1200}]')$$, 'a message with files and no text is sent');
select results_eq($$select position::int, kind::text, size_bytes from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000002' order by position$$, $$values (0, 'file', 1234::bigint), (1, 'image', 50000::bigint)$$, 'its files are stored in order, sized from storage, not from the browser');
select is((select jsonb_array_length(public.send_message('ee000000-0000-4000-8000-000000000002', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-000000000001","kind":"file","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf","thumb_path":null,"file_name":"contrato.pdf","mime_type":"application/pdf","size_bytes":999999,"waveform":null},{"id":"ef000000-0000-4000-8000-000000000002","kind":"image","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002.webp","thumb_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002-thumb.webp","file_name":"foto.webp","mime_type":"image/webp","size_bytes":1,"width":1600,"height":1200}]') -> 'attachments')), 2, 'sending it again returns it with its files, stored once');
select is((select count(*)::int from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000002'), 2, 'still two');
select throws_ok($$select public.send_message(gen_random_uuid(), 'ed000000-0000-4000-8000-000000000001', 'x', null, (select jsonb_agg('{}'::jsonb) from generate_series(1, 11)))$$, '22023', 'at most 10 files', 'an eleventh file is refused');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000003', 'ed000000-0000-4000-8000-000000000001', 'x', null, '[{"id":"ef000000-0000-4000-8000-000000000006","kind":"file","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000001/ef000000-0000-4000-8000-000000000006.pdf","file_name":"a.pdf"}]')$$, '22023', 'a file belongs in its message''s folder', 'a file from another message''s folder is refused');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000003', 'ed000000-0000-4000-8000-000000000001', 'x', null, '[{"id":"ef000000-0000-4000-8000-000000000007","kind":"file","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000003/ef000000-0000-4000-8000-000000000007.pdf","file_name":"a.pdf"}]')$$, '22023', 'a file was not uploaded', 'a file that was never uploaded is refused');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000004', 'ed000000-0000-4000-8000-000000000001', 'x', null, '[{"id":"ef000000-0000-4000-8000-000000000004","kind":"file","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000004.pdf","file_name":"a.pdf"}]')$$, '22023', 'a file was not uploaded', 'another person''s upload is refused');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes) values (gen_random_uuid(), 'ee000000-0000-4000-8000-000000000002', 'ed000000-0000-4000-8000-000000000001', 5, 'file', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000004.pdf', 'b.pdf', 'application/pdf', 1)$$, '42501', null, 'nobody attaches files to another person''s message');

-- ---------------------------------------------------------------- Reading after sending
select is((select count(*)::int from storage.objects where name in ('ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002.webp', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002-thumb.webp')), 3, 'a member reads (and may sign) the sent files');
select is((select count(*)::int from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000002'), 2, 'and their rows');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where name in ('ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002.webp', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000002-thumb.webp')), 0, 'a non-member reads no file, so gets no address');
select is((select count(*)::int from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000002'), 0, 'and no row');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where name = 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf'), 0, 'a removed member reads no file');
reset role;

-- ---------------------------------------------------------------- Deleting a message
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$update public.messages set deleted_at = now() where id = 'ee000000-0000-4000-8000-000000000002'$$, 'the author deletes the message');
select is((select count(*)::int from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000002'), 0, 'its file rows go with it');
select is((select jsonb_array_length(p -> 'attachments') from public.channel_messages('ed000000-0000-4000-8000-000000000001') p where p ->> 'id' = 'ee000000-0000-4000-8000-000000000002'), 0, 'the message as the app holds it has no files');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where name = 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/ef000000-0000-4000-8000-000000000001.pdf'), 0, 'a member can no longer read them');
reset role;
select is((select prefix from private.cleanup_requests where kind = 'message' order by created_at desc limit 1), 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/', 'a one-time request names its folder');
select ok((select count(*) from net.http_request_queue where url like '%/functions/v1/cleanup-attachments' and convert_from(body, 'utf8')::jsonb ->> 'request' = (select id::text from private.cleanup_requests where prefix = 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/')) = 1, 'and the function is asked, with it alone, after commit');

-- ---------------------------------------------------------------- claim_cleanup()
select function_privs_are('public', 'claim_cleanup', array['uuid'], 'authenticated', array[]::text[], 'no signed-in person can claim a cleanup');
select function_privs_are('public', 'claim_cleanup', array['uuid'], 'anon', array[]::text[], 'nor anon');
select set_config('test.request', (select id::text from private.cleanup_requests where prefix = 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000002/'), true);
set local role service_role;
select is((select jsonb_array_length(public.claim_cleanup(current_setting('test.request')::uuid) -> 'names')), 3, 'claimed with the secret key: the deleted message''s three files');
select is((public.claim_cleanup(current_setting('test.request')::uuid) ->> 'found'), 'false', 'once only');
select is((public.claim_cleanup(gen_random_uuid()) ->> 'found'), 'false', 'an unknown request finds nothing');
reset role;

-- ---------------------------------------------------------------- The daily sweep
insert into storage.objects (bucket_id, name, owner_id, created_at) values
  ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000009/ef000000-0000-4000-8000-000000000008.pdf', 'ec000000-0000-4000-8000-000000000001', now() - interval '25 hours'),
  ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000009/ef000000-0000-4000-8000-000000000009.pdf', 'ec000000-0000-4000-8000-000000000001', now() - interval '1 hour');
select private.request_cleanup('sweep', null);
select set_config('test.sweep', (select id::text from private.cleanup_requests where kind = 'sweep' order by created_at desc limit 1), true);
set local role service_role;
select set_config('test.names', (public.claim_cleanup(current_setting('test.sweep')::uuid) -> 'names')::text, true);
reset role;
select ok(current_setting('test.names')::jsonb ? 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000009/ef000000-0000-4000-8000-000000000008.pdf', 'the sweep takes an upload never sent, over 24 hours old');
select ok(not (current_setting('test.names')::jsonb ? 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000009/ef000000-0000-4000-8000-000000000009.pdf'), 'not one an hour old (it may still be sent)');
select ok(not (current_setting('test.names')::jsonb ? 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000004/ef000000-0000-4000-8000-000000000004.pdf'), 'nor a recent one of another person');
select is((select count(*)::int from cron.job where jobname = 'cleanup-attachments' and schedule = '0 4 * * *'), 1, 'the sweep runs daily at 04:00 UTC');

-- ---------------------------------------------------------------- Voice notes (M7)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into storage.objects (bucket_id, name, owner_id, metadata) values ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000005/ef000000-0000-4000-8000-0000000000a1.m4a', 'ec000000-0000-4000-8000-000000000001', '{"size": 24000, "mimetype": "audio/mp4"}');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000005', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000a1","kind":"voice","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000005/ef000000-0000-4000-8000-0000000000a1.m4a","file_name":"nota-de-voz.m4a","mime_type":"audio/mp4","duration_ms":3000,"waveform":null}]')$$, '23514', null, 'a voice note without its peaks is refused');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000005', 'ed000000-0000-4000-8000-000000000001', '', null, ('[{"id":"ef000000-0000-4000-8000-0000000000a1","kind":"voice","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000005/ef000000-0000-4000-8000-0000000000a1.m4a","file_name":"nota-de-voz.m4a","mime_type":"audio/mp4","duration_ms":3000,"waveform":' || (select jsonb_agg(1) from generate_series(1, 201))::text || '}]')::jsonb)$$, '23514', null, 'nor with more than 200');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000005', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000a1","kind":"voice","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000005/ef000000-0000-4000-8000-0000000000a1.m4a","file_name":"nota-de-voz.m4a","mime_type":"audio/mp4","waveform":[1,2,3]}]')$$, '23514', null, 'nor without its length');
select lives_ok($$select public.send_message('ee000000-0000-4000-8000-000000000005', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000a1","kind":"voice","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000005/ef000000-0000-4000-8000-0000000000a1.m4a","file_name":"nota-de-voz.m4a","mime_type":"audio/mp4","duration_ms":3000,"waveform":[10,60,100,40]}]')$$, 'a voice note with its length and peaks is sent');
select results_eq($$select kind::text, duration_ms, jsonb_array_length(waveform) from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000005'$$, $$values ('voice', 3000, 4)$$, 'stored with them');
reset role;

-- ---------------------------------------------------------------- Videos (037)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ec000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1.mp4', 'ec000000-0000-4000-8000-000000000001', '{"size": 2400000, "mimetype": "video/mp4"}'),
  ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1-thumb.webp', 'ec000000-0000-4000-8000-000000000001', '{"size": 24000, "mimetype": "image/webp"}'),
  ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000007/ef000000-0000-4000-8000-0000000000b2.mov', 'ec000000-0000-4000-8000-000000000001', '{"size": 900000, "mimetype": "video/quicktime"}'),
  ('attachments', 'ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000007/ef000000-0000-4000-8000-0000000000b3.m4a', 'ec000000-0000-4000-8000-000000000001', '{"size": 9000, "mimetype": "audio/mp4"}');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000006', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000b1","kind":"video","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1.mp4","thumb_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1-thumb.webp","file_name":"clip-ensayo.mp4","mime_type":"video/mp4","width":1920,"height":1080}]')$$, '23514', null, 'a video without its length is refused');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000006', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000b1","kind":"video","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1.mp4","thumb_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1-thumb.webp","file_name":"clip-ensayo.mp4","mime_type":"video/mp4","duration_ms":61000}]')$$, '23514', null, 'nor without its size');
select throws_ok($$select public.send_message('ee000000-0000-4000-8000-000000000006', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000b1","kind":"video","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1.mp4","thumb_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1-thumb.webp","file_name":"clip-ensayo.mp4","mime_type":"video/mp4","width":1920,"height":1080,"duration_ms":3600001}]')$$, '23514', null, 'nor over an hour');
select lives_ok($$select public.send_message('ee000000-0000-4000-8000-000000000006', 'ed000000-0000-4000-8000-000000000001', 'Ensayo', null, '[{"id":"ef000000-0000-4000-8000-0000000000b1","kind":"video","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1.mp4","thumb_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000006/ef000000-0000-4000-8000-0000000000b1-thumb.webp","file_name":"clip-ensayo.mp4","mime_type":"video/mp4","width":1920,"height":1080,"duration_ms":3540000}]')$$, 'a video of 59 minutes with its size, length and poster is sent');
select results_eq($$select kind::text, width, height, duration_ms, thumb_path is not null, size_bytes from public.attachments where message_id = 'ee000000-0000-4000-8000-000000000006'$$,
  $$values ('video', 1920, 1080, 3540000, true, 2400000::bigint)$$, 'stored with them, its size read from storage');
select lives_ok($$select public.send_message('ee000000-0000-4000-8000-000000000007', 'ed000000-0000-4000-8000-000000000001', '', null, '[{"id":"ef000000-0000-4000-8000-0000000000b2","kind":"video","storage_path":"ed000000-0000-4000-8000-000000000001/ee000000-0000-4000-8000-000000000007/ef000000-0000-4000-8000-0000000000b2.mov","file_name":"toma.mov","mime_type":"video/quicktime","width":1080,"height":1920,"duration_ms":4000}]')$$, 'a video without a poster is sent too');
select is((select count(*)::int from public.search('clip ensayo', null, 'files')), 1, 'search finds a video by its name');
select is((select file_kind::text from public.search('ensayo', null, 'files') limit 1), 'video', 'as a video');
reset role;
-- The voice note's 5 minutes, on the table itself.
select throws_ok($$insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes, duration_ms, waveform)
  values (gen_random_uuid(), 'ee000000-0000-4000-8000-000000000007', 'ed000000-0000-4000-8000-000000000001', 5, 'voice', 'x/y.m4a', 'y.m4a', 'audio/mp4', 1, 300001, '[1]')$$, '23514', null, 'a voice note over 5 minutes is refused by the table');

select * from finish();
rollback;
