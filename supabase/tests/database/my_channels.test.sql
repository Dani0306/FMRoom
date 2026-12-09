-- C2: my_channels() returns exactly my channels and direct messages, with what the sidebar needs.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into auth.users (id, aud, role, email) values
  ('99999999-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'mc-a@test.test'),
  ('99999999-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'mc-b@test.test'),
  ('99999999-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'mc-c@test.test'),
  ('99999999-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'mc-invited@test.test');
update public.profiles set status = 'active', username = 'mc_a', display_name = 'A' where id = '99999999-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'mc_b', display_name = 'B' where id = '99999999-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'mc_c', display_name = 'C' where id = '99999999-0000-4000-8000-000000000003';

-- A's: a public channel (admin), a private one (member, joined later), an archived one, a direct
-- message with B. C's own channel, which A is not in.
insert into public.channels (id, kind, name, created_by) values
  ('99999999-1111-4000-8000-000000000001', 'public', 'mc público', '99999999-0000-4000-8000-000000000001'),
  ('99999999-1111-4000-8000-000000000002', 'private', 'mc privado', '99999999-0000-4000-8000-000000000003'),
  ('99999999-1111-4000-8000-000000000003', 'public', 'mc archivado', '99999999-0000-4000-8000-000000000001'),
  ('99999999-1111-4000-8000-000000000005', 'public', 'mc de C', '99999999-0000-4000-8000-000000000003');
insert into public.channel_members (channel_id, user_id, joined_at) values
  ('99999999-1111-4000-8000-000000000002', '99999999-0000-4000-8000-000000000001', now() + interval '1 hour');
update public.channels set archived_at = now() where id = '99999999-1111-4000-8000-000000000003';
with dm as (
  insert into public.channels (id, kind, dm_key) values (
    '99999999-1111-4000-8000-000000000004', 'dm',
    '99999999-0000-4000-8000-000000000001:99999999-0000-4000-8000-000000000002'
  ) returning id
)
insert into public.channel_members (channel_id, user_id, notify)
select dm.id, person, 'all' from dm, unnest(array['99999999-0000-4000-8000-000000000001', '99999999-0000-4000-8000-000000000002']::uuid[]) person;

select function_privs_are('public', 'my_channels', array[]::text[], 'anon', array[]::text[], 'anon cannot call my_channels');
select is((select prosecdef from pg_proc where oid = 'public.my_channels'::regproc), false, 'my_channels runs with the caller''s rights');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"99999999-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((select count(*)::int from public.my_channels()), 4, 'my channels, archived and direct ones included');
select is((select count(*)::int from public.my_channels() where id = '99999999-1111-4000-8000-000000000005'), 0,
  'a public channel I am not in is not mine');
select is((select role::text from public.my_channels() where id = '99999999-1111-4000-8000-000000000001'), 'admin', 'with my role');
select is((select dm_user_id from public.my_channels() where kind = 'dm'), '99999999-0000-4000-8000-000000000002'::uuid,
  'a direct message names the other person');
select is((select notify::text from public.my_channels() where kind = 'dm'), 'all', 'with my notify level');
select is((select dm_user_id from public.my_channels() where kind = 'public' limit 1), null::uuid, 'a channel names nobody');
select is((select id from public.my_channels() limit 1), '99999999-1111-4000-8000-000000000002'::uuid,
  'ordered by last activity (here, the latest join)');
select is((select sum(unread_count + mention_count)::int from public.my_channels()), 0, 'no counts before there are messages');
select is((select member_count from public.my_channels() where kind = 'dm'), 2, 'a direct message counts its two people');

select set_config('request.jwt.claims', '{"sub":"99999999-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.my_channels()), 0, 'an invited person has no channels');
reset role;

update public.profiles set status = 'removed' where id = '99999999-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"99999999-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.my_channels()), 0, 'a removed person gets nothing, not even their direct messages');
reset role;

select * from finish();
rollback;
