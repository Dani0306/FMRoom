-- A5: the live `directory` topic. The trigger that sends profile_changed, and who may receive it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into auth.users (id, aud, role, email) values
  ('dddddddd-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'dir-a@test.test'),
  ('dddddddd-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'dir-invited@test.test'),
  ('dddddddd-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'dir-removed@test.test');
update public.profiles set status = 'active', username = 'dir_a', display_name = 'A' where id = 'dddddddd-0000-4000-8000-000000000001';
update public.profiles set status = 'removed', username = 'dir_removed', display_name = 'R' where id = 'dddddddd-0000-4000-8000-000000000003';

-- Events about A sent so far in this transaction.
create temporary view a_events as
  select payload from realtime.messages
  where topic = 'directory' and event = 'profile_changed' and payload ->> 'id' = 'dddddddd-0000-4000-8000-000000000001';
grant select on a_events to authenticated;

-- --------------------------------------------------------------------------
-- What the trigger sends
-- --------------------------------------------------------------------------
select is((select count(*)::int from a_events), 1, 'becoming active is announced on directory');

update public.profiles set display_name = 'A renamed' where id = 'dddddddd-0000-4000-8000-000000000001';
select is((select count(*)::int from a_events), 2, 'a name change is announced');
select is((select payload ->> 'display_name' from a_events order by payload ->> 'display_name' desc limit 1), 'A renamed',
  'the event carries the new name');
select ok((select bool_and(not (payload ? 'email') and not (payload ? 'locale')) from a_events),
  'the event never carries the email or the language');
select is((select array_agg(k order by k) from (select jsonb_object_keys(payload) k from a_events limit 6) keys),
  array['avatar_path', 'display_name', 'id', 'role', 'status', 'username'], 'the event carries exactly what others see');

update public.profiles set locale = 'en' where id = 'dddddddd-0000-4000-8000-000000000001';
select is((select count(*)::int from a_events), 2, 'a language change is not announced');

update public.profiles set display_name = 'A renamed' where id = 'dddddddd-0000-4000-8000-000000000001';
select is((select count(*)::int from a_events), 2, 'an update that changes nothing is not announced');

update public.profiles set role = 'admin' where id = 'dddddddd-0000-4000-8000-000000000001';
select is((select count(*)::int from a_events), 3, 'a role change (made with the secret key) is announced');

-- --------------------------------------------------------------------------
-- Who receives it (Realtime asks this as the person, with the topic set)
-- --------------------------------------------------------------------------
set local role authenticated;
select set_config('realtime.topic', 'directory', true);

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000001","role":"authenticated"}', true);
select ok((select count(*) from realtime.messages where topic = 'directory') > 0, 'an active person receives directory');
select throws_ok($$insert into realtime.messages (payload, event, topic, private, extension)
  values ('{}', 'profile_changed', 'directory', true, 'broadcast')$$, '42501', null,
  'an active person cannot send on directory');

-- Policies answer "may this person join the topic being joined" (realtime.topic()), as Realtime
-- asks it; another person's user topic is a topic A may not join.
select set_config('realtime.topic', 'user:dddddddd-0000-4000-8000-000000000002', true);
select is((select count(*)::int from realtime.messages), 0,
  'the directory policy opens no other topic');
select set_config('realtime.topic', 'directory', true);

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from realtime.messages), 0, 'an invited person receives nothing');

select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from realtime.messages), 0, 'a removed person receives nothing');
reset role;

set local role anon;
select set_config('request.jwt.claims', '', true);
-- anon keeps Supabase's own grant on realtime.messages (that schema is Supabase's and locked);
-- with no policy for it, it receives nothing.
select is((select count(*)::int from realtime.messages), 0, 'a signed-out request receives nothing');
reset role;

select * from finish();
rollback;
