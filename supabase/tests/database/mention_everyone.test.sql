-- O9: @all and @todos mention every active member of the conversation but the author; never a
-- removed member or a non-member; the muted get the rows (a quiet dot) and no push; an edit adds or
-- takes them away; the words are reserved as usernames. People: the author (AU), members at
-- mentions (ME, with a device) and muted (MU, with a device), Allison (AL, whose name starts with
-- "all"), a removed member (RM), a non-member (NO).
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, aud, role, email) values
  ('ef200000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'me-au@test.test'),
  ('ef200000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'me-me@test.test'),
  ('ef200000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'me-mu@test.test'),
  ('ef200000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'me-al@test.test'),
  ('ef200000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'me-rm@test.test'),
  ('ef200000-0000-4000-8000-000000000006', 'authenticated', 'authenticated', 'me-no@test.test');
update public.profiles set status = 'active', username = 'me_' || split_part(right(email, -3), '@', 1), display_name = upper(split_part(right(email, -3), '@', 1))
  where email like 'me-%';
update public.profiles set username = 'allison' where email = 'me-al@test.test';
insert into public.channels (id, kind, name, created_by) values
  ('ef300000-0000-4000-8000-000000000001', 'public', 'me canal', 'ef200000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id, notify) values
  ('ef300000-0000-4000-8000-000000000001', 'ef200000-0000-4000-8000-000000000002', 'mentions'),
  ('ef300000-0000-4000-8000-000000000001', 'ef200000-0000-4000-8000-000000000003', 'none'),
  ('ef300000-0000-4000-8000-000000000001', 'ef200000-0000-4000-8000-000000000004', 'mentions'),
  ('ef300000-0000-4000-8000-000000000001', 'ef200000-0000-4000-8000-000000000005', 'mentions');
update public.profiles set status = 'removed' where email = 'me-rm@test.test';
-- One transaction shares now(): read markers before the messages, so they count as unread.
update public.channel_members set last_read_at = now() - interval '1 day' where channel_id = 'ef300000-0000-4000-8000-000000000001';
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('ef200000-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/me-me', repeat('B', 87), repeat('a', 22)),
  ('ef200000-0000-4000-8000-000000000003', 'https://fcm.googleapis.com/fcm/send/me-mu', repeat('B', 87), repeat('a', 22));

create function pg_temp.as_person(p_id text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.mentioned(p_message uuid) returns text language sql as $$
  select coalesce(string_agg(p.username, ',' order by p.username), '') from public.mentions m join public.profiles p on p.id = m.user_id where m.message_id = p_message
$$;
create function pg_temp.say(p_id text, p_body text) returns void language sql as $$
  select public.send_message(p_id::uuid, 'ef300000-0000-4000-8000-000000000001', p_body) $$;

set local role authenticated;
select pg_temp.as_person('ef200000-0000-4000-8000-000000000001');
select pg_temp.say('ef400000-0000-4000-8000-000000000001', '@todos reunión a las 3');
select pg_temp.say('ef400000-0000-4000-8000-000000000002', 'Listo para mañana @all.');
select pg_temp.say('ef400000-0000-4000-8000-000000000003', 'Escríbele a @allison');
select pg_temp.say('ef400000-0000-4000-8000-000000000004', 'Mi correo es x@all.com y nada más');
select pg_temp.say('ef400000-0000-4000-8000-000000000005', 'Un mensaje normal');
reset role;

select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000001'), 'allison,me_me,me_mu', '@todos mentions every active member but the author: never a removed member or a non-member');
select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000002'), 'allison,me_me,me_mu', '@all too, with a trailing period read as punctuation');
select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000003'), 'allison', 'a username that starts with "all" mentions only that person');
select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000004'), '', 'an address with @all in it mentions nobody');
select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000005'), '', 'a plain message mentions nobody');

-- Who is told: a member at mentions with a device, never the muted (they keep the quiet dot).
select is(
  (select array_agg(endpoint) from private.push_audience('ef400000-0000-4000-8000-000000000001', false)),
  array['https://fcm.googleapis.com/fcm/send/me-me'],
  'the push reaches the member at Solo menciones, not the muted one'
);
set local role authenticated;
select pg_temp.as_person('ef200000-0000-4000-8000-000000000003');
select is((select mention_count from public.my_channels() where id = 'ef300000-0000-4000-8000-000000000001'), 2, 'the muted member''s mention count still rises (the quiet dot)');
reset role;
set local role authenticated;
select pg_temp.as_person('ef200000-0000-4000-8000-000000000002');
select is((select mention_count from public.my_channels() where id = 'ef300000-0000-4000-8000-000000000001'), 2, 'and the member''s');
reset role;

-- Edits: adding the word adds them, taking it out takes them away.
set local role authenticated;
select pg_temp.as_person('ef200000-0000-4000-8000-000000000001');
update public.messages set body = 'Un mensaje normal, @todos' where id = 'ef400000-0000-4000-8000-000000000005';
reset role;
select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000005'), 'allison,me_me,me_mu', 'an edit adding @todos mentions everyone');
set local role authenticated;
select pg_temp.as_person('ef200000-0000-4000-8000-000000000001');
update public.messages set body = 'Reunión a las 3' where id = 'ef400000-0000-4000-8000-000000000001';
reset role;
select is(pg_temp.mentioned('ef400000-0000-4000-8000-000000000001'), '', 'an edit taking it out takes the mentions away');

-- Reserved usernames.
select throws_ok($$update public.profiles set username = 'todos' where email = 'me-no@test.test'$$, '23514', null, '"todos" can never be a username');
select throws_ok($$update public.profiles set username = 'all' where email = 'me-no@test.test'$$, '23514', null, 'nor "all"');
set local role authenticated;
select pg_temp.as_person('ef200000-0000-4000-8000-000000000001');
select ok(not public.username_available('todos'), 'username_available() says "todos" is not available');
select ok(not public.username_available('all'), 'nor "all"');
select ok(public.username_available('todosbien'), 'a name that only starts with it is fine');
reset role;

select * from finish();
rollback;
