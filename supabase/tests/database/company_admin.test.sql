-- A6: the last-admin rule, set_company_role, remove_person and the user:<id> topic.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- This file runs against the seed too (Ana is an admin there). To test "the last admin", the
-- seeded admins are made members first, inside this transaction only.
alter table public.profiles disable trigger profiles_keep_an_admin;
-- The seed's founder (A8) is protected from this; these cases need no admin but their own.
alter table public.profiles disable trigger profiles_keep_founder;
update public.profiles set role = 'member' where role = 'admin';
alter table public.profiles enable trigger profiles_keep_founder;
alter table public.profiles enable trigger profiles_keep_an_admin;

insert into auth.users (id, aud, role, email) values
  ('eeeeeeee-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'adm-a@test.test'),
  ('eeeeeeee-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'adm-member@test.test'),
  ('eeeeeeee-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'adm-invited@test.test'),
  ('eeeeeeee-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'adm-removed@test.test');
update public.profiles set status = 'active', username = 'adm_a', display_name = 'A', role = 'admin' where id = 'eeeeeeee-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'adm_member', display_name = 'M' where id = 'eeeeeeee-0000-4000-8000-000000000002';
update public.profiles set status = 'removed', username = 'adm_removed', display_name = 'R' where id = 'eeeeeeee-0000-4000-8000-000000000004';
-- A session for the member, to see it end.
insert into auth.sessions (id, user_id) values ('eeeeeeee-1111-4000-8000-000000000002', 'eeeeeeee-0000-4000-8000-000000000002');

-- --------------------------------------------------------------------------
-- Who may call what
-- --------------------------------------------------------------------------
select function_privs_are('public', 'set_company_role', array['uuid', 'company_role'], 'anon', array[]::text[],
  'anon cannot call set_company_role');
select function_privs_are('public', 'remove_person', array['uuid'], 'authenticated', array[]::text[],
  'no signed-in person can call remove_person');
select function_privs_are('public', 'remove_person', array['uuid'], 'anon', array[]::text[],
  'anon cannot call remove_person');
select function_privs_are('public', 'remove_person', array['uuid'], 'service_role', array['EXECUTE'],
  'the secret key can call remove_person');

-- --------------------------------------------------------------------------
-- The last admin (A is now the only active admin)
-- --------------------------------------------------------------------------
select throws_ok($$update public.profiles set role = 'member' where id = 'eeeeeeee-0000-4000-8000-000000000001'$$,
  'P0001', 'FMRoom needs at least one active company admin', 'the last admin cannot be demoted, even by the owner role');
select throws_ok($$update public.profiles set status = 'removed' where id = 'eeeeeeee-0000-4000-8000-000000000001'$$,
  'P0001', 'FMRoom needs at least one active company admin', 'the last admin cannot be removed');
select throws_ok($$select public.remove_person('eeeeeeee-0000-4000-8000-000000000001')$$,
  'P0001', 'FMRoom needs at least one active company admin', 'remove_person refuses the last admin');

-- --------------------------------------------------------------------------
-- set_company_role, as the admin
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000001', 'member')$$,
  'P0001', 'FMRoom needs at least one active company admin', 'the only admin cannot demote themselves');
select lives_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000002', 'admin')$$,
  'an admin makes an active member admin');
select is((select role::text from public.profiles where id = 'eeeeeeee-0000-4000-8000-000000000002'), 'admin', 'the role changed');
select lives_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000001', 'member')$$,
  'with another admin, an admin may step down');
reset role;
-- Back to A as the one admin, for what follows.
update public.profiles set role = 'admin' where id = 'eeeeeeee-0000-4000-8000-000000000001';
update public.profiles set role = 'member' where id = 'eeeeeeee-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000003', 'admin')$$,
  'an admin sets an invited person''s role');
select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000004', 'admin')$$,
  'P0002', 'no such person', 'a removed person''s role does not change');
select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-0000000000ff', 'admin')$$,
  'P0002', 'no such person', 'an unknown person is refused');

-- As a member, an invited person, a removed person.
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000002', 'admin')$$,
  '42501', null, 'a member cannot make themselves admin');
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000002', 'admin')$$,
  '42501', null, 'an invited person, even one invited as admin, cannot change roles');
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000002', 'admin')$$,
  '42501', null, 'a removed person cannot change roles');
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.set_company_role('eeeeeeee-0000-4000-8000-000000000002', 'admin')$$,
  '42501', null, 'anon cannot change roles');
reset role;

-- --------------------------------------------------------------------------
-- remove_person (as the secret key)
-- --------------------------------------------------------------------------
set local role service_role;
select lives_ok($$select public.remove_person('eeeeeeee-0000-4000-8000-000000000002')$$, 'the secret key removes a member');
reset role;
select is((select status::text from public.profiles where id = 'eeeeeeee-0000-4000-8000-000000000002'), 'removed', 'they are removed');
select is((select count(*)::int from auth.sessions where user_id = 'eeeeeeee-0000-4000-8000-000000000002'), 0, 'their sessions are gone');
select is((select count(*)::int from realtime.messages
  where topic = 'user:eeeeeeee-0000-4000-8000-000000000002' and event = 'access_revoked'), 1,
  'access_revoked is sent on their user topic');
set local role service_role;
select lives_ok($$select public.remove_person('eeeeeeee-0000-4000-8000-000000000002')$$, 'removing again is safe');
reset role;

-- --------------------------------------------------------------------------
-- user:<id>: each active person receives their own topic only
-- --------------------------------------------------------------------------
select realtime.send('{}'::jsonb, 'membership_changed', 'user:eeeeeeee-0000-4000-8000-000000000001', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('realtime.topic', 'user:eeeeeeee-0000-4000-8000-000000000001', true);
select ok((select count(*) from realtime.messages where topic = 'user:eeeeeeee-0000-4000-8000-000000000001') > 0,
  'an active person receives their own user topic');
select set_config('realtime.topic', 'user:eeeeeeee-0000-4000-8000-000000000002', true);
select is((select count(*)::int from realtime.messages where topic = 'user:eeeeeeee-0000-4000-8000-000000000002'), 0,
  'nobody receives another person''s user topic');
select throws_ok($$insert into realtime.messages (payload, event, topic, private, extension)
  values ('{}', 'access_revoked', 'user:eeeeeeee-0000-4000-8000-000000000001', true, 'broadcast')$$, '42501', null,
  'nobody sends on a user topic');
select set_config('request.jwt.claims', '{"sub":"eeeeeeee-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from realtime.messages where topic = 'user:eeeeeeee-0000-4000-8000-000000000002'), 0,
  'a removed person receives nothing on their own topic');
reset role;

select * from finish();
rollback;
