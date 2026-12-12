-- A8: protected founders. The first company admin is never made member or removed, whoever writes
-- (a reset stays allowed); a channel's creator is never made member or removed there through the API
-- by anyone else, a company admin included, and may leave. People: the founder (FO, Ana from the
-- seed), a second company admin (AD), a channel's creator (CR), its other admin (CA), a member (MB).
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

insert into auth.users (id, aud, role, email) values
  ('e8000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'fo-ad@test.test'),
  ('e8000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'fo-cr@test.test'),
  ('e8000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'fo-ca@test.test'),
  ('e8000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'fo-mb@test.test');
update public.profiles set status = 'active', username = 'fo_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'fo-%';
update public.profiles set role = 'admin' where email = 'fo-ad@test.test';
select id as founder from public.profiles where founder \gset

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;

-- ---------------------------------------------------------------- The founder
select is((select count(*)::int from public.profiles where founder), 1, 'there is one founder');
select throws_ok(
  $$update public.profiles set founder = true where id = 'e8000000-0000-4000-8000-000000000002'$$,
  '23505', null, 'and never two'
);
set local role authenticated;
select pg_temp.as_person('e8000000-0000-4000-8000-000000000002');
select throws_ok(format($$select public.set_company_role(%L, 'member')$$, :'founder'), '42501', 'the first admin is never made member or removed', 'another admin cannot make the founder a member');
select throws_ok(format($$update public.profiles set founder = false where id = %L$$, :'founder'), '42501', null, 'nor unmark them through the API');
reset role;
select throws_ok(format($$update public.profiles set role = 'member' where id = %L$$, :'founder'), '42501', 'the first admin is never made member or removed', 'not even the owner''s SQL makes the founder a member');
set local role service_role;
select throws_ok(format($$select public.remove_person(%L)$$, :'founder'), '42501', 'the first admin is never made member or removed', 'remove_person() (the secret key) cannot remove the founder');
reset role;
select lives_ok(format($$update public.profiles set status = 'invited' where id = %L$$, :'founder'), 'a reset (back to invited) is allowed');
update public.profiles set status = 'active' where founder;
set local role authenticated;
select pg_temp.as_person(:'founder');
select lives_ok($$select public.set_company_role('e8000000-0000-4000-8000-000000000002', 'member')$$, 'any other admin can still be made a member');
reset role;

-- ---------------------------------------------------------------- A channel's creator
set local role authenticated;
select pg_temp.as_person('e8000000-0000-4000-8000-000000000003');
insert into public.channels (id, kind, name) values ('e9000000-0000-4000-8000-000000000001', 'public', 'fo canal');
insert into public.channel_members (channel_id, user_id) values
  ('e9000000-0000-4000-8000-000000000001', 'e8000000-0000-4000-8000-000000000004'),
  ('e9000000-0000-4000-8000-000000000001', 'e8000000-0000-4000-8000-000000000005'),
  ('e9000000-0000-4000-8000-000000000001', :'founder');
update public.channel_members set role = 'admin' where channel_id = 'e9000000-0000-4000-8000-000000000001' and user_id = 'e8000000-0000-4000-8000-000000000004';
reset role;

set local role authenticated;
select pg_temp.as_person('e8000000-0000-4000-8000-000000000004');
select throws_ok($$update public.channel_members set role = 'member' where channel_id = 'e9000000-0000-4000-8000-000000000001' and user_id = 'e8000000-0000-4000-8000-000000000003'$$,
  '42501', 'a channel''s creator stays its admin', 'the channel''s other admin cannot make the creator a member');
select throws_ok($$delete from public.channel_members where channel_id = 'e9000000-0000-4000-8000-000000000001' and user_id = 'e8000000-0000-4000-8000-000000000003'$$,
  '42501', 'a channel''s creator is never removed from it', 'nor remove them');
select lives_ok($$update public.channel_members set role = 'member' where channel_id = 'e9000000-0000-4000-8000-000000000001' and user_id = 'e8000000-0000-4000-8000-000000000005'$$,
  'a member who is not the creator is managed as before');
reset role;
set local role authenticated;
select pg_temp.as_person(:'founder');
select throws_ok($$delete from public.channel_members where channel_id = 'e9000000-0000-4000-8000-000000000001' and user_id = 'e8000000-0000-4000-8000-000000000003'$$,
  '42501', 'a channel''s creator is never removed from it', 'a company admin who is a member cannot remove the creator either');
reset role;
set local role authenticated;
select pg_temp.as_person('e8000000-0000-4000-8000-000000000003');
select lives_ok($$delete from public.channel_members where channel_id = 'e9000000-0000-4000-8000-000000000001' and user_id = 'e8000000-0000-4000-8000-000000000003'$$,
  'the creator may leave (another admin remains)');
reset role;

-- Removed from FMRoom, a creator (not the founder) leaves their channels as before.
set local role authenticated;
select pg_temp.as_person('e8000000-0000-4000-8000-000000000004');
insert into public.channels (id, kind, name) values ('e9000000-0000-4000-8000-000000000002', 'public', 'fo otro');
insert into public.channel_members (channel_id, user_id) values ('e9000000-0000-4000-8000-000000000002', 'e8000000-0000-4000-8000-000000000005');
reset role;
set local role service_role;
select lives_ok($$select public.remove_person('e8000000-0000-4000-8000-000000000004')$$, 'remove_person() takes a creator out of FMRoom');
reset role;
select is((select count(*)::int from public.channel_members where user_id = 'e8000000-0000-4000-8000-000000000004'), 0, 'and out of their channels');

-- A direct message has no roles and no creator to protect.
select is((select private.channel_creator(id) from public.channels where kind = 'dm' limit 1), null, 'a direct message has no protected creator');

select * from finish();
rollback;
