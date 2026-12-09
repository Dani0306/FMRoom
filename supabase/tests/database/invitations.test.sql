-- A3: username_available() and accept_invitation(), allowed and refused.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

-- People (invented): an invited person with a password, one without, an active member,
-- a removed person with a password.
insert into auth.users (id, aud, role, email, encrypted_password) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'invited@test.test', extensions.crypt('a-password', extensions.gen_salt('bf'))),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'nopass@test.test', ''),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'member@test.test', extensions.crypt('a-password', extensions.gen_salt('bf'))),
  ('bbbbbbbb-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'removed@test.test', extensions.crypt('a-password', extensions.gen_salt('bf')));
update public.profiles set status = 'active', username = 't_member', display_name = 'Member'
  where id = 'bbbbbbbb-0000-4000-8000-000000000003';
update public.profiles set status = 'removed', username = 't_removed', display_name = 'Removed'
  where id = 'bbbbbbbb-0000-4000-8000-000000000004';

-- --------------------------------------------------------------------------
-- Who may call them
-- --------------------------------------------------------------------------
select function_privs_are('public', 'username_available', array['text'], 'anon', array[]::text[],
  'anon cannot call username_available');
select function_privs_are('public', 'accept_invitation', array['text', 'text'], 'anon', array[]::text[],
  'anon cannot call accept_invitation');
select function_privs_are('public', 'accept_invitation', array['text', 'text'], 'authenticated', array['EXECUTE'],
  'a signed-in person can call accept_invitation');

set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$select public.username_available('free_name')$$, '42501', null,
  'anon is refused username_available');
reset role;

-- --------------------------------------------------------------------------
-- The invited person, with a password
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);

select ok(public.username_available('free_name'), 'a free, well-formed username is available');
select ok(not public.username_available('t_member'), 'a taken username is not available');
select ok(not public.username_available('Bad Name'), 'a malformed username is not available');
select ok(not public.username_available('ab'), 'a too-short username is not available');

select throws_ok($$select public.accept_invitation('t_member', 'Invited')$$, '23505', null,
  'accepting with a taken username is refused');
select throws_ok($$select public.accept_invitation('Bad Name', 'Invited')$$, '23514', null,
  'accepting with a malformed username is refused');
select throws_ok($$select public.accept_invitation('t_invited', '')$$, '23514', null,
  'accepting with an empty display name is refused');

select lives_ok($$select public.accept_invitation('t_invited', 'Invited Person')$$,
  'an invited person with a password accepts once');
select throws_ok($$select public.accept_invitation('t_invited_again', 'Again')$$, 'P0001', 'no pending invitation',
  'accepting a second time is refused');

-- Now active, they read the directory (A1's rule) and see themselves.
select is((select status::text from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000001'),
  'active', 'accepting makes the person active');
select is((select username from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000001'),
  't_invited', 'with the chosen username');
select ok(not public.username_available('t_invited'), 'their username is now taken');

-- --------------------------------------------------------------------------
-- Refused: no password yet, already active, removed
-- --------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.accept_invitation('t_nopass', 'No pass')$$, 'P0001', 'set a password first',
  'accepting before setting a password is refused');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$select public.accept_invitation('t_member2', 'Member')$$, 'P0001', 'no pending invitation',
  'an active member cannot accept');

select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.accept_invitation('t_back', 'Back')$$, 'P0001', 'no pending invitation',
  'a removed person cannot make themselves active again');
select ok(public.username_available('free_name'), 'a removed person can still ask about a username (harmless)');

-- --------------------------------------------------------------------------
-- Back as the owner: nothing else changed
-- --------------------------------------------------------------------------
reset role;
select is((select status::text from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000002'),
  'invited', 'the person without a password is still invited');
select is((select status::text from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000004'),
  'removed', 'the removed person is still removed');
select is((select display_name from public.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000003'),
  'Member', 'the active member''s profile was not touched');

select * from finish();
rollback;
