-- C4: browse_channels() returns the public, non-archived channels I am not in, with their counts.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, aud, role, email) values
  ('88888888-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'br-a@test.test'),
  ('88888888-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'br-b@test.test'),
  ('88888888-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'br-invited@test.test'),
  ('88888888-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'br-removed@test.test');
update public.profiles set status = 'active', username = 'br_a', display_name = 'A' where id = '88888888-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'br_b', display_name = 'B' where id = '88888888-0000-4000-8000-000000000002';
update public.profiles set status = 'removed', username = 'br_removed', display_name = 'R' where id = '88888888-0000-4000-8000-000000000004';

-- B's channels: two public (one with A in it too), one private, one archived public.
insert into public.channels (id, kind, name, topic, created_by) values
  ('88888888-1111-4000-8000-000000000001', 'public', 'zeta br', 'Último por nombre', '88888888-0000-4000-8000-000000000002'),
  ('88888888-1111-4000-8000-000000000002', 'public', 'Alfa br', null, '88888888-0000-4000-8000-000000000002'),
  ('88888888-1111-4000-8000-000000000003', 'private', 'secreto br', null, '88888888-0000-4000-8000-000000000002'),
  ('88888888-1111-4000-8000-000000000004', 'public', 'archivado br', null, '88888888-0000-4000-8000-000000000002');
insert into public.channel_members (channel_id, user_id) values ('88888888-1111-4000-8000-000000000001', '88888888-0000-4000-8000-000000000001');
update public.channels set archived_at = now() where id = '88888888-1111-4000-8000-000000000004';
-- A also has a public channel of their own.
insert into public.channels (id, kind, name, created_by) values
  ('88888888-1111-4000-8000-000000000005', 'public', 'de A br', '88888888-0000-4000-8000-000000000001');

select function_privs_are('public', 'browse_channels', array[]::text[], 'anon', array[]::text[], 'anon cannot call browse_channels');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"88888888-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select array_agg(name order by name) from public.browse_channels() where name like '%br'), array['Alfa br'],
  'only public, non-archived channels I am not in');
select is((select count(*)::int from public.browse_channels() where name = 'secreto br'), 0, 'a private channel is never in Browse');
select is((select count(*)::int from public.browse_channels() where name = 'archivado br'), 0, 'an archived channel leaves Browse');
select is((select count(*)::int from public.browse_channels() where name in ('zeta br', 'de A br')), 0, 'channels I am in are not offered');
select is((select member_count from public.my_channels() where kind = 'public' and name = 'zeta br'), 2, 'and my own channel counts its two members');
select is((select member_count from public.browse_channels() where name = 'Alfa br'), 1, 'with its member count');

select set_config('request.jwt.claims', '{"sub":"88888888-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select array_agg(name) from public.browse_channels() where name like '%br'), array['de A br'], 'B sees A''s channel to join, ordered by name');
select is((select member_count from public.my_channels() where name = 'zeta br'), 2, 'my_channels counts the members');

select set_config('request.jwt.claims', '{"sub":"88888888-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.browse_channels()), 0, 'an invited person browses nothing');
select set_config('request.jwt.claims', '{"sub":"88888888-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.browse_channels()), 0, 'a removed person browses nothing');
reset role;

select * from finish();
rollback;
