-- A5: the avatars bucket and its policies, and the rule on profiles.avatar_path.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

-- People (invented): two active, one invited, one removed.
insert into auth.users (id, aud, role, email) values
  ('cccccccc-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pic-a@test.test'),
  ('cccccccc-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pic-b@test.test'),
  ('cccccccc-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pic-invited@test.test'),
  ('cccccccc-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'pic-removed@test.test');
update public.profiles set status = 'active', username = 'pic_a', display_name = 'A' where id = 'cccccccc-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'pic_b', display_name = 'B' where id = 'cccccccc-0000-4000-8000-000000000002';
update public.profiles set status = 'removed', username = 'pic_removed', display_name = 'R' where id = 'cccccccc-0000-4000-8000-000000000004';

-- B already has a picture (written as the owner, as the Storage API would).
insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000002/0d6f6a1e-7a0c-4f43-9a55-3c1f5a3f9b10.webp', 'cccccccc-0000-4000-8000-000000000002');

-- --------------------------------------------------------------------------
-- The bucket
-- --------------------------------------------------------------------------
select is((select public from storage.buckets where id = 'avatars'), true, 'avatars is a public bucket');
select is((select file_size_limit from storage.buckets where id = 'avatars'), 102400::bigint, 'a picture is at most 100 kB');
select is((select allowed_mime_types from storage.buckets where id = 'avatars'), array['image/webp', 'image/jpeg'],
  'only WebP and JPEG are accepted');

-- --------------------------------------------------------------------------
-- Uploading (insert)
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000001/11111111-2222-4333-8444-555566667777.webp', 'cccccccc-0000-4000-8000-000000000001')$$,
  'an active person uploads a WebP into their own folder');
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000001/11111111-2222-4333-8444-555566668888.jpg', 'cccccccc-0000-4000-8000-000000000001')$$,
  'an active person uploads a JPEG into their own folder');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000002/11111111-2222-4333-8444-555566669999.webp', 'cccccccc-0000-4000-8000-000000000001')$$,
  '42501', null, 'nobody uploads into another person''s folder');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000001/holiday.png', 'cccccccc-0000-4000-8000-000000000001')$$,
  '42501', null, 'a file not named as the app names it is refused');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000001/sub/11111111-2222-4333-8444-555566667777.webp', 'cccccccc-0000-4000-8000-000000000001')$$,
  '42501', null, 'a file in a subfolder is refused');

-- Seeing (select): only their own folder through the API (the public address needs no policy).
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 2,
  'an active person sees only their own two files, not another person''s');

-- No update policy: nothing is overwritten.
select is_empty($$update storage.objects set name = name where bucket_id = 'avatars' returning 1$$,
  'nobody can overwrite or rename a picture');

-- Removing (delete): their own, never another's. The Storage API sets this flag to delete rows.
select set_config('storage.allow_delete_query', 'true', true);
select is_empty($$delete from storage.objects where name like 'cccccccc-0000-4000-8000-000000000002/%' returning 1$$,
  'nobody removes another person''s picture');
select results_eq($$delete from storage.objects where name = 'cccccccc-0000-4000-8000-000000000001/11111111-2222-4333-8444-555566668888.jpg' returning 1$$,
  $$values (1)$$, 'an active person removes their own picture');

-- --------------------------------------------------------------------------
-- profiles.avatar_path holds only a file in the person's own folder
-- --------------------------------------------------------------------------
select lives_ok($$update public.profiles set avatar_path = 'cccccccc-0000-4000-8000-000000000001/11111111-2222-4333-8444-555566667777.webp'
  where id = 'cccccccc-0000-4000-8000-000000000001'$$, 'a person points their profile at their own picture');
select throws_ok($$update public.profiles set avatar_path = 'cccccccc-0000-4000-8000-000000000002/0d6f6a1e-7a0c-4f43-9a55-3c1f5a3f9b10.webp'
  where id = 'cccccccc-0000-4000-8000-000000000001'$$, '23514', null, 'a person cannot use another person''s picture');
select throws_ok($$update public.profiles set avatar_path = 'https://example.test/face.jpg'
  where id = 'cccccccc-0000-4000-8000-000000000001'$$, '23514', null, 'a profile cannot point at an outside address');
select lives_ok($$update public.profiles set avatar_path = null where id = 'cccccccc-0000-4000-8000-000000000001'$$,
  'a person removes their picture from their profile');

-- --------------------------------------------------------------------------
-- Invited, removed and signed-out people write nothing
-- --------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000003/11111111-2222-4333-8444-555566667777.webp', 'cccccccc-0000-4000-8000-000000000003')$$,
  '42501', null, 'an invited person cannot upload');

select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000004/11111111-2222-4333-8444-555566667777.webp', 'cccccccc-0000-4000-8000-000000000004')$$,
  '42501', null, 'a removed person cannot upload');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 0, 'a removed person sees no files');

reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$insert into storage.objects (bucket_id, name) values
  ('avatars', 'cccccccc-0000-4000-8000-000000000001/11111111-2222-4333-8444-555566660000.webp')$$,
  '42501', null, 'a signed-out request cannot upload');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 0, 'a signed-out request lists no files');
reset role;

select is((select count(*)::int from storage.objects where name like 'cccccccc-0000-4000-8000-000000000002/%'), 1,
  'the other person''s picture is still there');

select * from finish();
rollback;
