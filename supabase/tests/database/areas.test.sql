-- 036: areas. Every active person reads the list and who is in which; only an active company
-- admin writes either. One transaction, rolled back.
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);

insert into auth.users (id, aud, role, email) values
  ('ae000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'ar-admin@test.test'),
  ('ae000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'ar-member@test.test'),
  ('ae000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'ar-invited@test.test'),
  ('ae000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'ar-removed@test.test'),
  ('ae000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'ar-radmin@test.test');

update public.profiles set status = 'active', role = 'admin', username = 'ar_admin', display_name = 'Admin'
  where id = 'ae000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'ar_member', display_name = 'Member'
  where id = 'ae000000-0000-4000-8000-000000000002';
update public.profiles set username = 'ar_invited', display_name = 'Invited'
  where id = 'ae000000-0000-4000-8000-000000000003';
update public.profiles set status = 'removed', username = 'ar_removed', display_name = 'Removed'
  where id = 'ae000000-0000-4000-8000-000000000004';
update public.profiles set status = 'removed', role = 'admin', username = 'ar_radmin', display_name = 'Removed admin'
  where id = 'ae000000-0000-4000-8000-000000000005';

-- Two areas of the test's own, and the member in one, set up as the owner.
insert into public.areas (id, name) values
  ('ae0000aa-0000-4000-8000-000000000001', 'Prueba uno'),
  ('ae0000aa-0000-4000-8000-000000000002', 'Prueba dos');
insert into public.profile_areas (profile_id, area_id) values
  ('ae000000-0000-4000-8000-000000000002', 'ae0000aa-0000-4000-8000-000000000001');

create temp table owner_counts as
  select (select count(*) from public.areas)::int as areas, (select count(*) from public.profile_areas)::int as rows;
grant select on owner_counts to authenticated, anon;

-- --------------------------------------------------------------------------
-- Structure
-- --------------------------------------------------------------------------
select has_table('public', 'areas', 'areas exists');
select has_table('public', 'profile_areas', 'profile_areas exists');
select ok((select relrowsecurity from pg_class where oid = 'public.areas'::regclass), 'row-level security is on for areas');
select ok((select relrowsecurity from pg_class where oid = 'public.profile_areas'::regclass), 'row-level security is on for profile_areas');
select policies_are('public', 'areas',
  array['Active people read the areas', 'Company admins create areas', 'Company admins rename areas', 'Company admins delete areas'],
  'areas: read for active people, writes for company admins');
select policies_are('public', 'profile_areas',
  array['Active people read who is in which area', 'Company admins put people in areas', 'Company admins take people out of areas'],
  'profile_areas: read for active people, add and remove for company admins; no update');
select table_privs_are('public', 'areas', 'anon', array[]::text[], 'anon holds nothing on areas');
select table_privs_are('public', 'profile_areas', 'anon', array[]::text[], 'anon holds nothing on profile_areas');
select table_privs_are('public', 'profile_areas', 'authenticated', array['SELECT', 'INSERT', 'DELETE'],
  'profile_areas has no update: a row is added or removed');
select ok(
  (select count(*) from public.areas where name in ('Marketing', 'Artistas', 'Producción', 'Dirección', 'Desarrollo',
    'Manejo', 'Administración', 'Gerencia', 'Colaborador', 'Modelo', 'Diseño')) = 11,
  'the owner''s eleven areas are there from the start');

-- --------------------------------------------------------------------------
-- An active member: reads everything, writes nothing
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ae000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is((select count(*)::int from public.areas), (select areas from owner_counts), 'a member reads every area');
select is((select count(*)::int from public.profile_areas), (select rows from owner_counts), 'a member reads who is in which');
select throws_ok($$insert into public.areas (name) values ('De un miembro')$$, '42501', null, 'a member cannot create an area');
update public.areas set name = 'Cambiado' where id = 'ae0000aa-0000-4000-8000-000000000001';
delete from public.areas where id = 'ae0000aa-0000-4000-8000-000000000002';
select throws_ok(
  $$insert into public.profile_areas (profile_id, area_id) values ('ae000000-0000-4000-8000-000000000002', 'ae0000aa-0000-4000-8000-000000000002')$$,
  '42501', null, 'a member cannot put themselves in an area');
delete from public.profile_areas where profile_id = 'ae000000-0000-4000-8000-000000000002';
select throws_ok($$update public.profile_areas set area_id = area_id$$, '42501', null, 'nobody updates a row of profile_areas');

-- --------------------------------------------------------------------------
-- Invited and removed people read nothing; a removed admin writes nothing
-- --------------------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"ae000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.areas), 0, 'an invited person reads no area');
select is((select count(*)::int from public.profile_areas), 0, 'an invited person reads nobody''s areas');

select set_config('request.jwt.claims', '{"sub":"ae000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.areas), 0, 'a removed person reads no area');
select is((select count(*)::int from public.profile_areas), 0, 'a removed person reads nobody''s areas');

select set_config('request.jwt.claims', '{"sub":"ae000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$insert into public.areas (name) values ('De un exadmin')$$, '42501', null, 'a removed admin cannot create an area');
select throws_ok(
  $$insert into public.profile_areas (profile_id, area_id) values ('ae000000-0000-4000-8000-000000000002', 'ae0000aa-0000-4000-8000-000000000002')$$,
  '42501', null, 'a removed admin cannot put anyone in an area');

reset role;
select is((select name from public.areas where id = 'ae0000aa-0000-4000-8000-000000000001'), 'Prueba uno', 'the member''s rename changed nothing');
select ok(exists (select 1 from public.areas where id = 'ae0000aa-0000-4000-8000-000000000002'), 'the member''s delete removed nothing');
select is((select count(*)::int from public.profile_areas where profile_id = 'ae000000-0000-4000-8000-000000000002'), 1,
  'the member''s delete of their own area row removed nothing');

set local role anon;
select throws_ok($$select * from public.areas$$, '42501', null, 'anon cannot read areas');
select throws_ok($$select * from public.profile_areas$$, '42501', null, 'anon cannot read profile_areas');
reset role;

-- --------------------------------------------------------------------------
-- An active company admin
-- --------------------------------------------------------------------------
delete from realtime.messages where topic = 'directory';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ae000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- The id is the database's: only the name is granted for an insert.
select throws_ok($$insert into public.areas (id, name) values (gen_random_uuid(), 'Con id')$$, '42501', null, 'the browser never chooses an area''s id');
select lives_ok($$insert into public.areas (name) values ('Eventos')$$, 'an admin creates an area');
select lives_ok($$update public.areas set name = 'Eventos y shows' where name = 'Eventos'$$, 'an admin renames an area');
select ok(exists (select 1 from public.areas where name = 'Eventos y shows'), 'the new name is kept');
select throws_ok($$insert into public.areas (name) values ('MARKETING')$$, '23505', null, 'a name is unique without regard to case');
select throws_ok($$insert into public.areas (name) values (' Espacios')$$, '23514', null, 'a name has no space at either end');
select throws_ok($$insert into public.areas (name) values ('')$$, '23514', null, 'a name is not empty');
select throws_ok($$insert into public.areas (name) values (repeat('a', 41))$$, '23514', null, 'a name is at most 40 characters');
select lives_ok(
  $$insert into public.profile_areas (profile_id, area_id) values
      ('ae000000-0000-4000-8000-000000000002', 'ae0000aa-0000-4000-8000-000000000002'),
      ('ae000000-0000-4000-8000-000000000002', (select id from public.areas where name = 'Eventos y shows'))$$,
  'an admin puts a person in two more areas');
select is((select count(*)::int from public.profile_areas where profile_id = 'ae000000-0000-4000-8000-000000000002'), 3,
  'a person may be in several areas');
select lives_ok(
  $$delete from public.profile_areas where profile_id = 'ae000000-0000-4000-8000-000000000002' and area_id = 'ae0000aa-0000-4000-8000-000000000001'$$,
  'an admin takes a person out of an area');
create temp table eventos as select id from public.areas where name = 'Eventos y shows';
select lives_ok($$delete from public.areas where name = 'Eventos y shows'$$, 'an admin deletes an area');
select is((select count(*)::int from public.profile_areas where area_id = (select id from eventos)), 0,
  'deleting an area takes everyone out of it');

reset role;
select ok((select count(*) from realtime.messages where topic = 'directory' and event = 'areas_changed') >= 5,
  'each change sends areas_changed on directory');
select is(
  (select count(*)::int from realtime.messages where topic = 'directory' and event = 'areas_changed'
     and payload - 'id' <> '{}'::jsonb), 0,
  'areas_changed carries nothing');

-- A person's areas go with their profile.
delete from auth.users where id = 'ae000000-0000-4000-8000-000000000002';
select is((select count(*)::int from public.profile_areas where profile_id = 'ae000000-0000-4000-8000-000000000002'), 0,
  'a deleted person''s areas go with them');

select * from finish();
rollback;
