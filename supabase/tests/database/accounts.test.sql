-- 032: accounts without email. prepare_person() and reset_person() (secret key only),
-- finish_setup() (the caller), username_available(), and what an invited person may read.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

-- The seed's admins become members inside this transaction, so "the last admin" can be tested.
alter table public.profiles disable trigger profiles_keep_an_admin;
-- The seed's founder (A8) is protected from this; these cases need no admin but their own.
alter table public.profiles disable trigger profiles_keep_founder;
update public.profiles set role = 'member' where role = 'admin';
alter table public.profiles enable trigger profiles_keep_founder;
alter table public.profiles enable trigger profiles_keep_an_admin;

-- People (invented). New: an account Auth just made with the shared default password (as
-- create-member does). Admin: the only active admin. Member: active, with a session and a device.
-- Removed: removed.
insert into auth.users (id, aud, role, email, encrypted_password) values
  ('cccccccc-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'acc_new@users.fmroom.invalid', extensions.crypt('the-default', extensions.gen_salt('bf'))),
  ('cccccccc-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'acc_admin@users.fmroom.invalid', extensions.crypt('admin-own', extensions.gen_salt('bf'))),
  ('cccccccc-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'acc_member@users.fmroom.invalid', extensions.crypt('member-own', extensions.gen_salt('bf'))),
  ('cccccccc-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'acc_removed@users.fmroom.invalid', extensions.crypt('removed-own', extensions.gen_salt('bf')));
update public.profiles set status = 'active', role = 'admin', username = 'acc_admin', display_name = 'Admin' where id = 'cccccccc-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'acc_member', display_name = 'Member' where id = 'cccccccc-0000-4000-8000-000000000003';
update public.profiles set status = 'removed', username = 'acc_removed', display_name = 'Removed' where id = 'cccccccc-0000-4000-8000-000000000004';
insert into auth.sessions (id, user_id) values ('cccccccc-1111-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000003');

-- --------------------------------------------------------------------------
-- Who may call what
-- --------------------------------------------------------------------------
select hasnt_function('public', 'accept_invitation', array['text', 'text'], 'A3''s accept_invitation is gone');
select function_privs_are('public', 'prepare_person', array['uuid', 'text', 'text', 'company_role'], 'authenticated', array[]::text[],
  'no signed-in person can call prepare_person');
select function_privs_are('public', 'prepare_person', array['uuid', 'text', 'text', 'company_role'], 'anon', array[]::text[],
  'anon cannot call prepare_person');
select function_privs_are('public', 'reset_person', array['uuid'], 'authenticated', array[]::text[],
  'no signed-in person can call reset_person');
select function_privs_are('public', 'reset_person', array['uuid'], 'anon', array[]::text[],
  'anon cannot call reset_person');
select function_privs_are('public', 'finish_setup', array[]::text[], 'anon', array[]::text[],
  'anon cannot call finish_setup');
select function_privs_are('public', 'finish_setup', array[]::text[], 'authenticated', array['EXECUTE'],
  'a signed-in person can call finish_setup');
select table_privs_are('private', 'temporary_passwords', 'authenticated', array[]::text[],
  'no signed-in person reaches the remembered hashes');

set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.username_available('free_name')$$, '42501', null, 'anon is refused username_available');
reset role;

-- A company admin is still refused prepare_person and reset_person: only create-member and
-- update-member, with the secret key, call them.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.prepare_person('cccccccc-0000-4000-8000-000000000001', 'acc_x', 'X', 'member')$$, '42501', null,
  'an admin cannot call prepare_person through the API');
select throws_ok($$select public.reset_person('cccccccc-0000-4000-8000-000000000003')$$, '42501', null,
  'an admin cannot call reset_person through the API');
select ok(public.username_available('acc_new'), 'a free, well-formed username is available');
select ok(not public.username_available('acc_member'), 'a taken username is not available');
select ok(not public.username_available('acc_removed'), 'a removed person''s username is never free again');
select ok(not public.username_available('Bad Name'), 'a malformed username is not available');
reset role;

-- --------------------------------------------------------------------------
-- prepare_person (the secret key)
-- --------------------------------------------------------------------------
set local role service_role;
select throws_ok($$select public.prepare_person('cccccccc-0000-4000-8000-000000000001', 'acc_member', 'New', 'member')$$, '23505', null,
  'a taken username is refused');
select throws_ok($$select public.prepare_person('cccccccc-0000-4000-8000-000000000001', 'Bad Name', 'New', 'member')$$, '23514', null,
  'a malformed username is refused');
select throws_ok($$select public.prepare_person('cccccccc-0000-4000-8000-000000000003', 'acc_other', 'Other', 'member')$$, 'P0002', null,
  'an active person cannot be prepared again');
select lives_ok($$select public.prepare_person('cccccccc-0000-4000-8000-000000000001', 'acc_new', 'Nueva Persona', 'member')$$,
  'the secret key prepares a new account');
reset role;
select is((select username || '|' || display_name || '|' || role || '|' || status from public.profiles where id = 'cccccccc-0000-4000-8000-000000000001'),
  'acc_new|Nueva Persona|member|invited', 'with its username, name and role, still invited');
select is((select password_hash from private.temporary_passwords where user_id = 'cccccccc-0000-4000-8000-000000000001'),
  (select encrypted_password::text from auth.users where id = 'cccccccc-0000-4000-8000-000000000001'),
  'the default password''s hash is remembered');

-- --------------------------------------------------------------------------
-- The new person, still on the default password
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select array_agg(id)::text from public.profiles), '{cccccccc-0000-4000-8000-000000000001}',
  'they read their own profile and nobody else''s');
select is((select count(*)::int from public.channels), 0, 'they read no channel');
select throws_ok($$select public.finish_setup()$$, 'P0001', 'choose your own password first',
  'finishing without changing the default password is refused');
select throws_ok($$update public.profiles set username = 'acc_mine' where id = 'cccccccc-0000-4000-8000-000000000001'$$, '42501', null,
  'they cannot change their username');
reset role;

-- They choose their own password (Auth's updateUser writes a new hash).
update auth.users set encrypted_password = extensions.crypt('my-own-one', extensions.gen_salt('bf'))
  where id = 'cccccccc-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$select public.finish_setup()$$, 'with their own password, they finish');
select throws_ok($$select public.finish_setup()$$, 'P0001', 'nothing to finish', 'finishing twice is refused');
select ok((select count(*) from public.profiles) > 1, 'now active, they read the directory');
reset role;
select is((select status::text from public.profiles where id = 'cccccccc-0000-4000-8000-000000000001'), 'active', 'they are active');
select is((select count(*)::int from private.temporary_passwords where user_id = 'cccccccc-0000-4000-8000-000000000001'), 0,
  'the remembered hash is gone');

-- Nobody else finishes anything.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.finish_setup()$$, 'P0001', 'nothing to finish', 'a removed person cannot make themselves active');
reset role;

-- --------------------------------------------------------------------------
-- reset_person (the secret key, after update-member set the default password again)
-- --------------------------------------------------------------------------
update auth.users set encrypted_password = extensions.crypt('the-default', extensions.gen_salt('bf'))
  where id = 'cccccccc-0000-4000-8000-000000000003';
set local role service_role;
select lives_ok($$select public.reset_person('cccccccc-0000-4000-8000-000000000003')$$, 'the secret key resets a member');
select throws_ok($$select public.reset_person('cccccccc-0000-4000-8000-000000000004')$$, 'P0001', 'a removed person cannot be reset',
  'a removed person cannot be reset');
select throws_ok($$select public.reset_person('cccccccc-0000-4000-8000-0000000000ff')$$, 'P0002', 'no such person',
  'an unknown id is refused');
select throws_ok($$select public.reset_person('cccccccc-0000-4000-8000-000000000002')$$, 'P0001', 'FMRoom needs at least one active company admin',
  'the last active admin cannot be reset');
reset role;
select is((select status::text from public.profiles where id = 'cccccccc-0000-4000-8000-000000000003'), 'invited', 'the member is invited again');
select is((select count(*)::int from auth.sessions where user_id = 'cccccccc-0000-4000-8000-000000000003'), 0, 'their sessions are gone');
select is((select password_hash from private.temporary_passwords where user_id = 'cccccccc-0000-4000-8000-000000000003'),
  (select encrypted_password::text from auth.users where id = 'cccccccc-0000-4000-8000-000000000003'), 'the new default''s hash is remembered');
select is((select payload ->> 'reason' from realtime.messages
  where topic = 'user:cccccccc-0000-4000-8000-000000000003' and event = 'access_revoked'), 'reset',
  'their open tabs are told, with the reason');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.profiles), 1, 'reset, they read only their own row');
select throws_ok($$select public.finish_setup()$$, 'P0001', 'choose your own password first',
  'and must choose a password before anything else');
reset role;

select * from finish();
rollback;
