-- A1: who can see and change profiles. Everything runs in one transaction and rolls back.
-- A test acts as a person by switching to the `authenticated` role and setting the `sub`
-- claim, which is what auth.uid() reads. No helper package: nothing is installed from the
-- internet at test time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

-- --------------------------------------------------------------------------
-- People for this test (invented). The trigger creates each profile as an invited member.
-- --------------------------------------------------------------------------
insert into auth.users (id, aud, role, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'admin@test.test'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'member@test.test'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'other@test.test'),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'invited@test.test'),
  ('aaaaaaaa-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'removed@test.test'),
  ('aaaaaaaa-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'removed-admin@test.test');

-- The trigger's work, checked before anything changes it.
select is(
  (select status::text from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  'invited', 'a new Auth user gets a profile, invited');
select is(
  (select role::text from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  'member', 'a new profile is a member');
select is(
  (select email from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  'invited@test.test', 'the profile copies the email');

update auth.users set email = 'invited-new@test.test' where id = 'aaaaaaaa-0000-4000-8000-000000000004';
select is(
  (select email from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  'invited-new@test.test', 'an email change in Auth reaches the profile');

-- Set the others up as the database owner would (the API cannot do this, as tested below).
update public.profiles set status = 'active', role = 'admin', username = 't_admin', display_name = 'Admin'
  where id = 'aaaaaaaa-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 't_member', display_name = 'Member'
  where id = 'aaaaaaaa-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 't_other', display_name = 'Other'
  where id = 'aaaaaaaa-0000-4000-8000-000000000003';
update public.profiles set status = 'removed', username = 't_removed', display_name = 'Removed'
  where id = 'aaaaaaaa-0000-4000-8000-000000000005';
update public.profiles set status = 'removed', role = 'admin', username = 't_radmin', display_name = 'Removed admin'
  where id = 'aaaaaaaa-0000-4000-8000-000000000006';

-- The whole directory, counted as the owner, for comparing with what people see.
create temp table directory as select count(*)::int as n from public.profiles;
grant select on directory to authenticated, anon;

-- --------------------------------------------------------------------------
-- Structure and grants
-- --------------------------------------------------------------------------
select has_table('public', 'profiles', 'profiles exists');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.profiles'::regclass),
  'row-level security is on for profiles');
select policies_are('public', 'profiles',
  array['Active people read the directory; invited people their own row', 'Active people update their own profile'],
  'profiles has exactly the read and own-update policies: no insert, no delete');
select table_privs_are('public', 'profiles', 'anon', array[]::text[],
  'anon holds no privilege on profiles');
select table_privs_are('public', 'profiles', 'authenticated', array['SELECT'],
  'authenticated may read profiles; updates only through column grants');

-- --------------------------------------------------------------------------
-- An active member
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is((select count(*)::int from public.profiles), (select n from directory),
  'an active member reads the whole directory');
select ok((select private.is_active()), 'is_active() is true for an active member');
select ok(not (select private.is_admin()), 'is_admin() is false for a member');

select lives_ok(
  $$update public.profiles set display_name = 'Nuevo nombre', locale = 'en'
    where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  'a member changes their own display name and language');
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  'Nuevo nombre', 'the display name changed');
-- 032: the username is set by an admin and fixed.
select throws_ok(
  $$update public.profiles set username = 't_member.new' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'a member cannot change their own username');
select is((select locale::text from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  'en', 'the language changed');

select lives_ok(
  $$update public.profiles set display_name = 'Hacked' where id = 'aaaaaaaa-0000-4000-8000-000000000003'$$,
  'updating someone else''s profile runs, but matches no row (checked below)');

select throws_ok(
  $$update public.profiles set role = 'admin' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'a member cannot make themselves admin');
select throws_ok(
  $$update public.profiles set status = 'active' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'a member cannot change their own status');
select throws_ok(
  $$update public.profiles set email = 'x@test.test' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'a member cannot change their own email');
select throws_ok(
  $$update public.profiles set id = gen_random_uuid() where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'a member cannot change their own id');
select throws_ok(
  $$insert into public.profiles (id, email) values (gen_random_uuid(), 'new@test.test')$$,
  '42501', null, 'nobody inserts a profile through the API');
select throws_ok(
  $$delete from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'nobody deletes a profile through the API');

select throws_ok(
  $$update public.profiles set display_name = '' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '23514', null, 'an empty display name is refused');

-- --------------------------------------------------------------------------
-- The company admin: reads everything, still cannot change roles through the API
-- --------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((select count(*)::int from public.profiles), (select n from directory),
  'the admin reads the whole directory');
select ok((select private.is_admin()), 'is_admin() is true for an active admin');
select throws_ok(
  $$update public.profiles set role = 'member' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'even an admin cannot change a role through the API');
select throws_ok(
  $$update public.profiles set status = 'removed' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '42501', null, 'even an admin cannot remove someone through the API');

-- --------------------------------------------------------------------------
-- Invited people read only themselves; removed people read nothing
-- --------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
-- 032: an invited person reads their own row (the set-password page), and nobody else's.
select is((select array_agg(id)::text from public.profiles), '{aaaaaaaa-0000-4000-8000-000000000004}',
  'an invited person reads only their own row');
select ok(not (select private.is_active()), 'is_active() is false for an invited person');
select lives_ok(
  $$update public.profiles set display_name = 'Me' where id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  'an invited person''s update of their own row runs, but matches no row (checked below)');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.profiles), 0, 'a removed person reads nothing');
select ok(not (select private.is_active()), 'is_active() is false for a removed person');

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000006","role":"authenticated"}', true);
select is((select count(*)::int from public.profiles), 0, 'a removed admin reads nothing');
select ok(not (select private.is_admin()), 'a removed admin is not an admin');

-- --------------------------------------------------------------------------
-- No session at all (the publishable key alone)
-- --------------------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$select count(*) from public.profiles$$, '42501', null,
  'anon is refused the profiles table');
select throws_ok($$select private.is_active()$$, '42501', null,
  'anon cannot call the helpers');

-- --------------------------------------------------------------------------
-- Back as the owner: what the refused updates left behind
-- --------------------------------------------------------------------------
reset role;
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000003'),
  'Other', 'someone else''s profile was not changed by a member');
select is((select display_name from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  null, 'an invited person''s profile was not changed by them');
select is((select role::text from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000002'),
  'member', 'the member is still a member');

select throws_ok(
  $$update public.profiles set status = 'active' where id = 'aaaaaaaa-0000-4000-8000-000000000004'$$,
  '23514', null, 'an active profile must have a username');

-- The username's form, whoever writes it (an admin, through prepare_person, since 032).
select throws_ok(
  $$update public.profiles set username = 'ab' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '23514', null, 'a username under 3 characters is refused');
select throws_ok(
  $$update public.profiles set username = 'Beto2' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '23514', null, 'a username with capitals is refused');
select throws_ok(
  $$update public.profiles set username = 'be to' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '23514', null, 'a username with a space is refused');
select throws_ok(
  $$update public.profiles set username = 't_other' where id = 'aaaaaaaa-0000-4000-8000-000000000002'$$,
  '23505', null, 'a username already taken is refused');

delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000004';
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'),
  0, 'deleting the Auth user deletes the profile');

select * from finish();
rollback;
