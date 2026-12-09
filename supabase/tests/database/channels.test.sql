-- C1: channels and channel_members, row by row of "Who can do what", as each kind of person:
-- company admin (CA, not a member), channel admin (AD), member (ME), active non-member (NO),
-- invited (IN), removed (RM), another active person (X), and anon. Each block acts as one
-- person, then returns to the owner role.
begin;
create extension if not exists pgtap with schema extensions;
select plan(99);

insert into auth.users (id, aud, role, email) values
  ('ffffffff-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'ch-ca@test.test'),
  ('ffffffff-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'ch-ad@test.test'),
  ('ffffffff-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'ch-me@test.test'),
  ('ffffffff-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'ch-no@test.test'),
  ('ffffffff-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'ch-in@test.test'),
  ('ffffffff-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'ch-rm@test.test'),
  ('ffffffff-0000-4000-8000-000000000007', 'authenticated', 'authenticated', 'ch-x@test.test');
update public.profiles set status = 'active', username = 'ch_ca', display_name = 'CA', role = 'admin' where id = 'ffffffff-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'ch_ad', display_name = 'AD' where id = 'ffffffff-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'ch_me', display_name = 'ME' where id = 'ffffffff-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'ch_no', display_name = 'NO' where id = 'ffffffff-0000-4000-8000-000000000004';
update public.profiles set status = 'active', username = 'ch_x', display_name = 'X' where id = 'ffffffff-0000-4000-8000-000000000007';
update public.profiles set status = 'removed', username = 'ch_rm', display_name = 'RM' where id = 'ffffffff-0000-4000-8000-000000000006';

-- ---------------------------------------------------------------- Create a channel
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$insert into public.channels (id, kind, name) values ('ccccdddd-0000-4000-8000-000000000001', 'public', 'Prueba Pública')$$, 'anyone active creates a public channel');
select lives_ok($$insert into public.channels (id, kind, name, topic) values ('ccccdddd-0000-4000-8000-000000000002', 'private', 'Prueba Privada', 'Solo algunos')$$, 'anyone active creates a private channel');
select is((select role::text from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000002'), 'admin', 'the creator becomes its admin');
select is((select created_by from public.channels where id = 'ccccdddd-0000-4000-8000-000000000002'), 'ffffffff-0000-4000-8000-000000000002'::uuid, 'created_by is the creator, set by the database');
select throws_ok($$insert into public.channels (id, kind, dm_key) values (gen_random_uuid(), 'dm', 'a:b')$$, '42501', null, 'a direct message whose key names nobody cannot be created');
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'public', 'prueba PÚBLICA')$$, '23505', null, 'a name taken in another case is refused');
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'public', repeat('a', 51))$$, '23514', null, 'a name over 50 characters is refused');
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'public', ' espacios ')$$, '23514', null, 'a name with spaces at either end is refused');
select throws_ok($$insert into public.channels (id, kind, name, topic) values (gen_random_uuid(), 'public', 'Tema largo', repeat('a', 251))$$, '23514', null, 'a topic over 250 characters is refused');
select throws_ok($$insert into public.channels (id, kind, name, created_by) values (gen_random_uuid(), 'public', 'De otro', 'ffffffff-0000-4000-8000-000000000003')$$, '42501', null, 'nobody creates a channel in someone else''s name');
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'private', 'Con returning') returning id$$, '42501', null, 'INSERT … RETURNING of a private channel fails: the creator is not a member yet (why the browser makes the id)');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'public', 'De IN')$$, '42501', null, 'an invited person cannot create a channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000006","role":"authenticated"}', true);
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'public', 'De RM')$$, '42501', null, 'a removed person cannot create a channel');
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true);
select throws_ok($$insert into public.channels (id, kind, name) values (gen_random_uuid(), 'public', 'Anónimo')$$, '42501', null, 'anon cannot create a channel');
select throws_ok($$select count(*) from public.channels$$, '42501', null, 'anon cannot read channels');
select throws_ok($$select count(*) from public.channel_members$$, '42501', null, 'anon cannot read members');
reset role;

-- ---------------------------------------------------------------- Add a person (channel admin)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000003')$$, 'a channel admin adds a person to a public channel');
select lives_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000003')$$, 'a channel admin adds a person to a private channel');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000005')$$, '42501', null, 'an invited person cannot be added');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000006')$$, '42501', null, 'a removed person cannot be added');
reset role;

-- ---------------------------------------------------------------- See
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000001'), 1, 'an active non-member sees a public channel');
select is((select count(*)::int from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001'), 2, 'an active non-member sees a public channel''s members (the member count)');
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000002'), 0, 'an active non-member cannot see that a private channel exists');
select is((select count(*)::int from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000002'), 0, 'an active non-member sees none of a private channel''s members');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000002'), 1, 'a company admin who is not a member sees a private channel');
select is((select count(*)::int from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000002'), 2, 'a company admin sees a private channel''s members');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000002'), 1, 'a member sees their private channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.channels), 0, 'an invited person sees no channel');
select is((select count(*)::int from public.channel_members), 0, 'an invited person sees no member');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000006","role":"authenticated"}', true);
select is((select count(*)::int from public.channels), 0, 'a removed person sees no channel');
select is((select count(*)::int from public.channel_members), 0, 'a removed person sees no member');
reset role;

-- ---------------------------------------------------------------- Join and leave
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000004')$$, 'an active person joins a public channel');
select is((select role::text from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000004'), 'member', 'joining makes a member');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000004')$$, '42501', null, 'nobody joins a private channel by themselves');
select throws_ok($$insert into public.channel_members (channel_id, user_id, role) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000007', 'admin')$$, '42501', null, 'the role cannot be sent when joining or adding');
select results_eq($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000004' returning 1$$, $$values (1)$$, 'a member leaves a channel');
reset role;

-- ---------------------------------------------------------------- Add a person (member, company admin)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000007')$$, 'a member adds a person to a public channel');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000004')$$, '42501', null, 'a member cannot add a person to a private channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000001', 'ffffffff-0000-4000-8000-000000000001')$$, '42501', null, 'a non-member cannot add a person to a public channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000004')$$, 'a company admin who is not a member adds a person to a private channel');
reset role;

-- ---------------------------------------------------------------- Remove a person, change a channel role
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is_empty($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000007' returning 1$$, 'a member cannot remove a person');
select is_empty($$update public.channel_members set role = 'admin' where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000007' returning 1$$, 'a member cannot change another''s role');
select throws_ok($$update public.channel_members set role = 'admin' where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, '42501', null, 'a member cannot make themselves admin');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000002' and user_id = 'ffffffff-0000-4000-8000-000000000004' returning 1$$, $$values (1)$$, 'a company admin who is not a member removes a person from a private channel');
select lives_ok($$update public.channel_members set role = 'admin' where channel_id = 'ccccdddd-0000-4000-8000-000000000002' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, 'a company admin changes a role in a private channel');
select lives_ok($$update public.channel_members set role = 'member' where channel_id = 'ccccdddd-0000-4000-8000-000000000002' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, 'and back');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$update public.channel_members set role = 'admin' where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, 'a channel admin makes a member admin');
select results_eq($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000007' returning 1$$, $$values (1)$$, 'a channel admin removes a person');
reset role;

-- ---------------------------------------------------------------- Rename, topic, public or private, archive
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is_empty($$update public.channels set name = 'Robada' where id = 'ccccdddd-0000-4000-8000-000000000002' returning 1$$, 'a member cannot rename a channel');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is_empty($$update public.channels set topic = 'Ajeno' where id = 'ccccdddd-0000-4000-8000-000000000001' returning 1$$, 'a non-member cannot change a public channel''s topic');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$update public.channels set name = 'Privada Nueva' where id = 'ccccdddd-0000-4000-8000-000000000002'$$, 'a channel admin renames');
select lives_ok($$update public.channels set kind = 'private' where id = 'ccccdddd-0000-4000-8000-000000000001'$$, 'a channel admin switches public to private');
select lives_ok($$update public.channels set kind = 'public' where id = 'ccccdddd-0000-4000-8000-000000000001'$$, 'and back to public');
select throws_ok($$update public.channels set kind = 'dm' where id = 'ccccdddd-0000-4000-8000-000000000001'$$, null, null, 'nobody turns a channel into a direct message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$update public.channels set topic = 'Tema nuevo' where id = 'ccccdddd-0000-4000-8000-000000000002'$$, 'a company admin who is not a member changes a private channel''s topic');
reset role;

-- ---------------------------------------------------------------- Leave: never the last admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000002' and user_id = 'ffffffff-0000-4000-8000-000000000002'$$, 'P0001', 'a channel needs at least one admin', 'the last admin cannot leave');
select lives_ok($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000002'$$, 'an admin with another admin beside them can leave');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$update public.channel_members set role = 'member' where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, 'P0001', 'a channel needs at least one admin', 'the last admin cannot step down');
reset role;

-- ---------------------------------------------------------------- Archive
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$update public.channels set archived_at = '2001-01-01' where id = 'ccccdddd-0000-4000-8000-000000000002'$$, 'a channel admin archives');
reset role;
select is((select archived_at from public.channels where id = 'ccccdddd-0000-4000-8000-000000000002'), now(), 'archived at the database''s clock, not the browser''s');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000007')$$, '42501', null, 'nobody is added to an archived channel');
reset role;

-- ---------------------------------------------------------------- Notifications are the person's own
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok($$update public.channel_members set notify = 'all' where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, 'a person changes their own notifications');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$update public.channel_members set notify = 'none' where channel_id = 'ccccdddd-0000-4000-8000-000000000002' and user_id = 'ffffffff-0000-4000-8000-000000000003'$$, '42501', null, 'an admin cannot change another person''s notifications');
reset role;

-- ---------------------------------------------------------------- Direct messages
with dm as (
  insert into public.channels (id, kind, dm_key) values ('ccccdddd-0000-4000-8000-000000000003', 'dm', 'ffffffff-0000-4000-8000-000000000002:ffffffff-0000-4000-8000-000000000003') returning id
)
insert into public.channel_members (channel_id, user_id, notify) select dm.id, person, 'all' from dm, unnest(array['ffffffff-0000-4000-8000-000000000002', 'ffffffff-0000-4000-8000-000000000003']::uuid[]) person;
select lives_ok($$set constraints all immediate$$, 'a direct message with its two people is valid');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000003'), 1, 'each of its two people sees the direct message');
select is_empty($$update public.channels set topic = 'x' where id = 'ccccdddd-0000-4000-8000-000000000003' returning 1$$, 'a direct message cannot be changed');
select is_empty($$delete from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000003' and user_id = 'ffffffff-0000-4000-8000-000000000002' returning 1$$, 'nobody leaves a direct message');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000003', 'ffffffff-0000-4000-8000-000000000004')$$, '42501', null, 'nobody is added to a direct message');
select throws_ok($$update public.channel_members set role = 'admin' where channel_id = 'ccccdddd-0000-4000-8000-000000000003' and user_id = 'ffffffff-0000-4000-8000-000000000002'$$, '42501', null, 'nobody is admin of a direct message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000003'), 0, 'a third person cannot see a direct message');
select throws_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000003', 'ffffffff-0000-4000-8000-000000000004')$$, '42501', null, 'nobody joins a direct message');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.channels where id = 'ccccdddd-0000-4000-8000-000000000003'), 0, 'a company admin cannot see a direct message between others');
reset role;
create function pg_temp.dm_with_one_person() returns void language plpgsql as $f$
begin
  insert into public.channels (id, kind, dm_key) values ('ccccdddd-0000-4000-8000-000000000007', 'dm', 'ffffffff-0000-4000-8000-000000000002:ffffffff-0000-4000-8000-000000000004');
  insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000007', 'ffffffff-0000-4000-8000-000000000002');
  set constraints all immediate;
end $f$;
create function pg_temp.dm_with_wrong_key() returns void language plpgsql as $f$
begin
  insert into public.channels (id, kind, dm_key) values ('ccccdddd-0000-4000-8000-000000000007', 'dm', 'not:them');
  insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000007', 'ffffffff-0000-4000-8000-000000000002'), ('ccccdddd-0000-4000-8000-000000000007', 'ffffffff-0000-4000-8000-000000000004');
  set constraints all immediate;
end $f$;
select throws_ok($$select pg_temp.dm_with_one_person()$$, 'P0001', 'a direct message has exactly its two people', 'a direct message with one person is refused at commit');
select throws_ok($$select pg_temp.dm_with_wrong_key()$$, 'P0001', 'a direct message has exactly its two people', 'a direct message whose key does not name its people is refused');

-- ---------------------------------------------------------------- A channel without an admin
insert into public.channels (id, kind, name, created_by) values ('ccccdddd-0000-4000-8000-000000000004', 'public', 'Sin admin', null);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$insert into public.channel_members (channel_id, user_id) values ('ccccdddd-0000-4000-8000-000000000004', 'ffffffff-0000-4000-8000-000000000004')$$, 'anyone active joins a public channel with nobody in it');
select is((select role::text from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000004' and user_id = 'ffffffff-0000-4000-8000-000000000004'), 'admin', 'whoever joins a channel with no admin becomes its admin');
reset role;

-- ---------------------------------------------------------------- Events
select ok((select count(*) from realtime.messages where topic = 'user:ffffffff-0000-4000-8000-000000000004' and event = 'membership_changed') >= 2, 'a person hears when they join or are added');
select ok((select count(*) from realtime.messages where topic = 'channel:ccccdddd-0000-4000-8000-000000000002' and event = 'channel_changed') >= 3, 'a channel''s members hear about renames, topics, archiving and member changes');
create temporary table before_notify as select count(*) as n from realtime.messages where topic = 'user:ffffffff-0000-4000-8000-000000000003' and event <> 'notify_changed';
grant select on before_notify to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
update public.channel_members set notify = 'none' where channel_id = 'ccccdddd-0000-4000-8000-000000000001' and user_id = 'ffffffff-0000-4000-8000-000000000003';
reset role;
select is((select count(*) from realtime.messages where topic = 'user:ffffffff-0000-4000-8000-000000000003' and event <> 'notify_changed'), (select n from before_notify), 'a notification level change is nobody else''s business: only notify_changed to the person (O3, notify.test.sql)');

-- ---------------------------------------------------------------- Who receives channel:<id>
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('realtime.topic', 'channel:ccccdddd-0000-4000-8000-000000000001', true);
select ok((select count(*) from realtime.messages) > 0, 'a member receives their channel''s topic');
select set_config('realtime.topic', 'channel:not-a-uuid', true);
select is((select count(*)::int from realtime.messages), 0, 'a malformed channel topic opens nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000004","role":"authenticated"}', true);
select set_config('realtime.topic', 'channel:ccccdddd-0000-4000-8000-000000000002', true);
select is((select count(*)::int from realtime.messages), 0, 'a non-member receives nothing on a channel''s topic');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from realtime.messages), 0, 'a company admin who is not a member receives nothing on its topic (only as a member)');
reset role;

-- ---------------------------------------------------------------- Removal from FMRoom
insert into public.channels (id, kind, name, created_by) values ('ccccdddd-0000-4000-8000-000000000005', 'public', 'De X', 'ffffffff-0000-4000-8000-000000000007');
insert into public.channel_members (channel_id, user_id, joined_at) values ('ccccdddd-0000-4000-8000-000000000005', 'ffffffff-0000-4000-8000-000000000004', now() + interval '2 minutes'), ('ccccdddd-0000-4000-8000-000000000005', 'ffffffff-0000-4000-8000-000000000003', now() + interval '1 minute');
with dm as (
  insert into public.channels (id, kind, dm_key) values ('ccccdddd-0000-4000-8000-000000000006', 'dm', 'ffffffff-0000-4000-8000-000000000004:ffffffff-0000-4000-8000-000000000007') returning id
)
insert into public.channel_members (channel_id, user_id) select dm.id, person from dm, unnest(array['ffffffff-0000-4000-8000-000000000007', 'ffffffff-0000-4000-8000-000000000004']::uuid[]) person;
set local role service_role;
select lives_ok($$select public.remove_person('ffffffff-0000-4000-8000-000000000007')$$, 'removing the only admin of a channel works');
reset role;
select is((select role::text from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000005' and user_id = 'ffffffff-0000-4000-8000-000000000003'), 'admin', 'the member who joined first becomes admin');
select is((select role::text from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000005' and user_id = 'ffffffff-0000-4000-8000-000000000004'), 'member', 'the others stay members');
select is((select count(*)::int from public.channel_members m join public.channels c on c.id = m.channel_id where m.user_id = 'ffffffff-0000-4000-8000-000000000007' and c.kind <> 'dm'), 0, 'they are out of every channel');
select is((select count(*)::int from public.channel_members where channel_id = 'ccccdddd-0000-4000-8000-000000000006'), 2, 'their direct message keeps its two people');
select lives_ok($$set constraints all immediate$$, 'and stays valid');

-- ---------------------------------------------------------------- Names: unique among public channels only (C3)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000003","role":"authenticated"}', true);
select lives_ok($$insert into public.channels (id, kind, name) values ('eeee0000-0000-4000-8000-000000000001', 'private', 'Mismo nombre')$$, 'a private channel takes a name');
select lives_ok($$insert into public.channels (id, kind, name) values ('eeee0000-0000-4000-8000-000000000002', 'private', 'mismo NOMBRE')$$, 'a second private channel may repeat it (nothing reveals a private name)');
select lives_ok($$insert into public.channels (id, kind, name) values ('eeee0000-0000-4000-8000-000000000003', 'public', 'Mismo Nombre')$$, 'a public channel may share a private channel''s name');
select throws_ok($$update public.channels set kind = 'public' where id = 'eeee0000-0000-4000-8000-000000000001'$$, '23505', null, 'a private channel cannot become public under a taken public name');
select ok(public.channel_name_available('  Nombre libre  '), 'a free name is available (trimmed)');
select ok(not public.channel_name_available('MISMO nombre'), 'a public name is taken in any case');
select ok(not public.channel_name_available('   '), 'an empty name is not available');
select ok(not public.channel_name_available(repeat('a', 51)), 'a name over 50 characters is not available');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ffffffff-0000-4000-8000-000000000005","role":"authenticated"}', true);
select ok(not public.channel_name_available('Nombre libre'), 'an invited person gets no for every name');
reset role;
select function_privs_are('public', 'channel_name_available', array['text'], 'anon', array[]::text[], 'anon cannot call channel_name_available');

select * from finish();
rollback;
