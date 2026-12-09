-- O1: unread markers. The count in my_channels(); mark_read() forward only, clamped to now, my own
-- row only; read_changed to my own topic only. The reader (ME), another member (OT), a non-member
-- (NO), an invited (IN) and a removed (RM) person.
begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into auth.users (id, aud, role, email) values
  ('f1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'un-me@test.test'),
  ('f1000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'un-ot@test.test'),
  ('f1000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'un-no@test.test'),
  ('f1000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'un-in@test.test'),
  ('f1000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated', 'un-rm@test.test');
update public.profiles set status = 'active', username = 'un_me', display_name = 'ME' where id = 'f1000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'un_ot', display_name = 'OT' where id = 'f1000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'un_no', display_name = 'NO' where id = 'f1000000-0000-4000-8000-000000000003';
update public.profiles set status = 'active', username = 'un_rm', display_name = 'RM' where id = 'f1000000-0000-4000-8000-000000000005';
insert into public.channels (id, kind, name, created_by) values
  ('f2000000-0000-4000-8000-000000000001', 'public', 'un canal', 'f1000000-0000-4000-8000-000000000002'),
  ('f2000000-0000-4000-8000-000000000002', 'public', 'un muchos', 'f1000000-0000-4000-8000-000000000002'),
  ('f2000000-0000-4000-8000-000000000003', 'public', 'un mío', 'f1000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001'), ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000004'), ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000005'), ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001'), ('f2000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-000000000002');
update public.channel_members set last_read_at = '2026-12-01 10:00' where user_id = 'f1000000-0000-4000-8000-000000000001';
update public.profiles set status = 'removed' where id = 'f1000000-0000-4000-8000-000000000005';
-- In the channel: one before my last read, three after by OT, one after by me, one after deleted.
insert into public.messages (id, channel_id, author_id, body, created_at, deleted_at) values
  (gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'Antes', '2026-12-01 09:59', null),
  (gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'Uno', '2026-12-01 10:01', null),
  (gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'Dos', '2026-12-01 10:02', null),
  (gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'Tres', '2026-12-01 10:03', null),
  (gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001', 'Mío', '2026-12-01 10:04', null);
-- Deleted (inserted as it is stored once deleted: no body).
insert into public.messages (id, channel_id, author_id, body, created_at, deleted_at)
  values (gen_random_uuid(), 'f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', '', '2026-12-01 10:05', '2026-12-01 10:06');
-- Many: 150 after my last read.
insert into public.messages (id, channel_id, author_id, body, created_at)
select gen_random_uuid(), 'f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000002', 'Muchos ' || i, '2026-12-01 10:00'::timestamptz + make_interval(secs => i) from generate_series(1, 150) i;

select function_privs_are('public', 'mark_read', array['uuid', 'timestamptz'], 'anon', array[]::text[], 'anon cannot call mark_read');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select unread_count from public.my_channels() where id = 'f2000000-0000-4000-8000-000000000001'), 3, 'others'' messages after my last read, not mine, not deleted');
select is((select unread_count from public.my_channels() where id = 'f2000000-0000-4000-8000-000000000002'), 100, 'counted up to 100');
select is(public.mark_read('f2000000-0000-4000-8000-000000000001', '2026-12-01 10:02'), '2026-12-01 10:02'::timestamptz, 'mark_read moves my marker to the newest I saw');
select is((select unread_count from public.my_channels() where id = 'f2000000-0000-4000-8000-000000000001'), 1, 'so one is left');
select is(public.mark_read('f2000000-0000-4000-8000-000000000001', '2026-12-01 10:00'), '2026-12-01 10:02'::timestamptz, 'it never moves backwards');
select is(public.mark_read('f2000000-0000-4000-8000-000000000001', now() + interval '1 day'), now(), 'nor past the database''s clock');
select is((select unread_count from public.my_channels() where id = 'f2000000-0000-4000-8000-000000000001'), 0, 'all read');
select is(public.mark_read('f2000000-0000-4000-8000-000000000002'), now(), 'with no time, up to now');
select throws_ok($$update public.channel_members set last_read_at = '2026-12-02 10:00' where channel_id = 'f2000000-0000-4000-8000-000000000003' and user_id = 'f1000000-0000-4000-8000-000000000002'$$, '42501', 'only the person changes what they have read', 'a channel admin cannot change another person''s read marker');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$select public.mark_read('f2000000-0000-4000-8000-000000000001'::uuid, now())$$, '42501', null, 'a non-member marks nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$select public.mark_read('f2000000-0000-4000-8000-000000000001'::uuid, now())$$, '42501', null, 'an invited person marks nothing');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select throws_ok($$select public.mark_read('f2000000-0000-4000-8000-000000000001'::uuid, now())$$, '42501', null, 'a removed person marks nothing');
reset role;
select ok((select count(*) from realtime.messages where topic = 'user:f1000000-0000-4000-8000-000000000001' and event = 'read_changed' and payload ->> 'channel_id' = 'f2000000-0000-4000-8000-000000000001') >= 1, 'my sessions hear read_changed');
select is((select count(*)::int from realtime.messages where event = 'read_changed' and topic <> 'user:f1000000-0000-4000-8000-000000000001' and payload ->> 'channel_id' in ('f2000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000002')), 0, 'nobody else does');

select * from finish();
rollback;
