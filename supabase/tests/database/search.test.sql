-- O5: search. Words by their start, without regard to accents or capitals, every word required;
-- file names (pictures and files) on any part; never a deleted message's; newest first, 50 a
-- page by the cursor; only what the caller may read. A member of everything (ME), a member of
-- the public channel only (PU), a company admin in nothing (CO), an invited (IN) and a removed
-- (RM) person; a direct message between ME and PU.
begin;
create extension if not exists pgtap with schema extensions;
select plan(33);

insert into auth.users (id, aud, role, email) values
  ('f9000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'se-me@test.test'),
  ('f9000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'se-pu@test.test'),
  ('f9000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'se-co@test.test'),
  ('f9000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'se-in@test.test'),
  ('f9000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'se-rm@test.test');
update public.profiles set status = 'active', username = 'se_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'se-%' and email <> 'se-in@test.test';
update public.profiles set role = 'admin' where email = 'se-co@test.test';

insert into public.channels (id, kind, name, created_by) values
  ('fa000000-0000-4000-8000-000000000001', 'public', 'se público', 'f9000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-000000000002', 'private', 'se privado', 'f9000000-0000-4000-8000-000000000001'),
  ('fa000000-0000-4000-8000-000000000003', 'public', 'se otro', 'f9000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values
  ('fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000002'),
  ('fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000004'),
  ('fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000005');

-- Messages at known times (newest last).
insert into public.messages (id, channel_id, author_id, body, created_at) values
  ('fb000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000002', 'La CANCIÓN nueva está lista', '2026-12-01 10:00'),
  ('fb000000-0000-4000-8000-000000000002', 'fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000001', 'Otra cancion para el disco', '2026-12-01 11:00'),
  ('fb000000-0000-4000-8000-000000000003', 'fa000000-0000-4000-8000-000000000002', 'f9000000-0000-4000-8000-000000000001', 'Canción secreta del presupuesto', '2026-12-01 12:00'),
  ('fb000000-0000-4000-8000-000000000004', 'fa000000-0000-4000-8000-000000000003', 'f9000000-0000-4000-8000-000000000001', 'La canción en otro canal', '2026-12-01 13:00'),
  ('fb000000-0000-4000-8000-000000000005', 'fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000001', 'Mira https://example.com/cancionero', '2026-12-01 14:00');
insert into public.messages (id, channel_id, author_id, body, created_at, deleted_at) values
  ('fb000000-0000-4000-8000-000000000006', 'fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000001', '', '2026-12-01 15:00', '2026-12-01 15:01');
-- 60 more for the pages, older than the rest.
insert into public.messages (id, channel_id, author_id, body, created_at)
select gen_random_uuid(), 'fa000000-0000-4000-8000-000000000001', 'f9000000-0000-4000-8000-000000000002', 'Mezcla número ' || i, '2026-11-01'::timestamptz + make_interval(mins => i)
from generate_series(1, 60) i;
insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes, width, height, duration_ms, waveform) values
  ('fc000000-0000-4000-8000-000000000001', 'fb000000-0000-4000-8000-000000000001', 'fa000000-0000-4000-8000-000000000001', 0, 'file', 'se/1.pdf', 'Contrato-Final_2026.pdf', 'application/pdf', 2048, null, null, null, null),
  ('fc000000-0000-4000-8000-000000000002', 'fb000000-0000-4000-8000-000000000002', 'fa000000-0000-4000-8000-000000000001', 0, 'image', 'se/2.webp', 'portada-canción.webp', 'image/webp', 100, 10, 10, null, null),
  ('fc000000-0000-4000-8000-000000000003', 'fb000000-0000-4000-8000-000000000002', 'fa000000-0000-4000-8000-000000000001', 1, 'voice', 'se/3.m4a', 'nota-de-voz.m4a', 'audio/mp4', 100, null, null, 1000, '[1]'),
  ('fc000000-0000-4000-8000-000000000004', 'fb000000-0000-4000-8000-000000000003', 'fa000000-0000-4000-8000-000000000002', 0, 'file', 'se/4.pdf', 'Contrato secreto.pdf', 'application/pdf', 100, null, null, null, null);
-- A deleted message's file (its row would be gone in the app; here it proves the rule).
insert into public.attachments (id, message_id, channel_id, position, kind, storage_path, file_name, mime_type, size_bytes) values
  ('fc000000-0000-4000-8000-000000000005', 'fb000000-0000-4000-8000-000000000006', 'fa000000-0000-4000-8000-000000000001', 0, 'file', 'se/5.pdf', 'Contrato borrado.pdf', 'application/pdf', 100);
update public.profiles set status = 'removed' where email = 'se-rm@test.test';

create function pg_temp.found(p_query text, p_kind public.search_kind default 'messages', p_channel uuid default null) returns text[] language sql as $$
  select coalesce(array_agg(coalesce(file_name, body) order by created_at desc, coalesce(file_id, message_id) desc), '{}') from public.search(p_query, p_channel, p_kind)
$$;
create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;

set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000001');
-- ---------------------------------------------------------------- Words
select is(pg_temp.found('cancion'), array['La canción en otro canal', 'Canción secreta del presupuesto', 'Otra cancion para el disco', 'La CANCIÓN nueva está lista'], 'an unaccented word finds accented ones, any capitals, newest first');
select is(pg_temp.found('CANCIÓN'), pg_temp.found('cancion'), 'and the other way round');
select is(pg_temp.found('canc'), array['La canción en otro canal', 'Canción secreta del presupuesto', 'Otra cancion para el disco', 'La CANCIÓN nueva está lista'], 'by the start of a word');
select is(pg_temp.found('ancion'), '{}'::text[], 'not by its middle');
select is(pg_temp.found('cancion nueva'), array['La CANCIÓN nueva está lista'], 'every word is required');
select is(pg_temp.found('nueva   CANCIÓN'), array['La CANCIÓN nueva está lista'], 'in any order and spacing');
select is(pg_temp.found('example'), array['Mira https://example.com/cancionero'], 'an address''s host by its start');
select is(pg_temp.found('cancion', 'messages', 'fa000000-0000-4000-8000-000000000001'), array['Otra cancion para el disco', 'La CANCIÓN nueva está lista'], 'one conversation only');
select is(pg_temp.found('c'), '{}'::text[], 'fewer than 2 letters find nothing');
select is(pg_temp.found('   '), '{}'::text[], 'nor do spaces');
select lives_ok($$select * from public.search($q$'$q$)$$, 'a lone quote raises nothing');
select lives_ok($$select * from public.search('it''s & !x :* (año) | <-> "c''mon"')$$, 'nor does tsquery syntax typed as words');
select is(pg_temp.found('ano'), '{}'::text[], 'año folds to ano, matching nothing here');

-- ---------------------------------------------------------------- Pages
select is((select count(*)::int from public.search('mezcla')), 50, '50 a page');
select is((select count(*)::int from public.search('mezcla', null, 'messages',
  (select min(created_at) from public.search('mezcla')),
  (select message_id from public.search('mezcla') order by created_at limit 1))), 10, 'the next page by the cursor: the 10 older ones');
select is((select max(created_at) from public.search('mezcla', null, 'messages', '2026-11-01 00:30', '00000000-0000-4000-8000-000000000000')), '2026-11-01 00:29'::timestamptz, 'strictly before the cursor');

-- ---------------------------------------------------------------- Files
select is(pg_temp.found('trato', 'files'), array['Contrato secreto.pdf', 'Contrato-Final_2026.pdf'], 'a file by any part of its name, newest first');
select is(pg_temp.found('final 2026', 'files'), array['Contrato-Final_2026.pdf'], 'every word on any part');
select is(pg_temp.found('CANCION', 'files'), array['portada-canción.webp'], 'a picture''s name, without accents or capitals');
select is(pg_temp.found('nota', 'files'), '{}'::text[], 'never a voice note');
select is(pg_temp.found('borrado', 'files'), '{}'::text[], 'never a deleted message''s file');
select is((select row(file_kind, mime_type, size_bytes)::text from public.search('final', null, 'files')), '(file,application/pdf,2048)', 'with its kind, type and size');
select is((select body from public.search('final', null, 'files')), null, 'and no body');

-- ---------------------------------------------------------------- Only what I can read
reset role;
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000002');
select is(pg_temp.found('cancion'), array['Otra cancion para el disco', 'La CANCIÓN nueva está lista'], 'a member of the public channel only finds nothing from a private channel, or one they are not in');
select is(pg_temp.found('secreto', 'files'), '{}'::text[], 'nor its files');
select is(pg_temp.found('cancion', 'messages', 'fa000000-0000-4000-8000-000000000002'), '{}'::text[], 'not even when asked for it by id');
reset role;
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000003');
select is(pg_temp.found('cancion'), '{}'::text[], 'a company admin reads only where they are a member');
reset role;
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000004');
select is(pg_temp.found('cancion'), '{}'::text[], 'an invited person finds nothing');
reset role;
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000005');
select is(pg_temp.found('cancion'), '{}'::text[], 'a removed person finds nothing');
reset role;

-- A direct message: its two people only.
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000001');
select set_config('test.dm', public.open_dm('f9000000-0000-4000-8000-000000000002')::text, true);
reset role;
insert into public.messages (id, channel_id, author_id, body) values (gen_random_uuid(), current_setting('test.dm')::uuid, 'f9000000-0000-4000-8000-000000000001', 'Presupuesto entre nosotros');
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000002');
select is(pg_temp.found('presupuesto'), array['Presupuesto entre nosotros'], 'the other person in a direct message finds it');
reset role;
set local role authenticated;
select pg_temp.as_person('f9000000-0000-4000-8000-000000000003');
select is(pg_temp.found('presupuesto'), '{}'::text[], 'no one else');
reset role;

set local role anon;
select throws_ok($$select * from public.search('cancion')$$, '42501', null, 'anon is refused');
reset role;
select function_privs_are('private', 'matching_messages', array['tsquery', 'uuid', 'timestamptz', 'uuid'], 'anon', array[]::text[], 'anon cannot call the id helper');

select * from finish();
rollback;
