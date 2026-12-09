-- M2: channel_messages() pages a conversation by (created_at, id), newest first, 50 at a time.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into auth.users (id, aud, role, email) values
  ('a2000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pg-member@test.test'),
  ('a2000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pg-outsider@test.test'),
  ('a2000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pg-removed@test.test');
update public.profiles set status = 'active', username = 'pg_member', display_name = 'M' where id = 'a2000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'pg_outsider', display_name = 'O' where id = 'a2000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'pg_removed', display_name = 'R' where id = 'a2000000-0000-4000-8000-000000000003';
insert into public.channels (id, kind, name, created_by) values
  ('b2000000-0000-4000-8000-000000000001', 'public', 'pg páginas', 'a2000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values
  ('b2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000003');

-- 120 messages a minute apart, and 3 more that share one time (ties are broken by id).
insert into public.messages (id, channel_id, author_id, body, created_at)
select ('c2000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'b2000000-0000-4000-8000-000000000001',
       'a2000000-0000-4000-8000-000000000001', 'm' || g, now() - ((200 - g) || ' minutes')::interval
from generate_series(1, 120) g;
insert into public.messages (id, channel_id, author_id, body, created_at)
select ('c2000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'b2000000-0000-4000-8000-000000000001',
       'a2000000-0000-4000-8000-000000000001', 'tie' || g, now() - interval '200 minutes'
from generate_series(121, 123) g;
update public.profiles set status = 'removed' where id = 'a2000000-0000-4000-8000-000000000003';

select function_privs_are('public', 'channel_messages', array['uuid', 'timestamp with time zone', 'uuid'], 'anon', array[]::text[],
  'anon cannot call channel_messages');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

create temporary table page1 as select x, row_number() over () as n from public.channel_messages('b2000000-0000-4000-8000-000000000001') x;
select is((select count(*)::int from page1), 50, 'a page has 50 messages');
select is((select x ->> 'body' from page1 where n = 1), 'm120', 'newest first');
select ok((select x ? 'attachments' and x ? 'mentions' from page1 where n = 1), 'as the app holds them');

create temporary table page2 as
  select x, row_number() over () as n
  from public.channel_messages('b2000000-0000-4000-8000-000000000001',
    (select (x ->> 'created_at')::timestamptz from page1 where n = 50), (select (x ->> 'id')::uuid from page1 where n = 50)) x;
select is((select x ->> 'body' from page2 where n = 1), 'm70', 'the next page starts right after the last one');

create temporary table page3 as
  select x, row_number() over () as n
  from public.channel_messages('b2000000-0000-4000-8000-000000000001',
    (select (x ->> 'created_at')::timestamptz from page2 where n = 50), (select (x ->> 'id')::uuid from page2 where n = 50)) x;
select is((select array_agg(x ->> 'body' order by n) from page3 where n >= 20), array['m1', 'tie123', 'tie122', 'tie121'],
  'ties on created_at are broken by id, none lost, none repeated');
select is((select count(*)::int from (select x ->> 'id' from page1 union all select x ->> 'id' from page2 union all select x ->> 'id' from page3) ids),
  123, 'three pages hold every message once');

select set_config('request.jwt.claims', '{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.channel_messages('b2000000-0000-4000-8000-000000000001')), 0, 'a non-member gets nothing');
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.channel_messages('b2000000-0000-4000-8000-000000000001')), 0, 'a removed member gets nothing');
reset role;

select * from finish();
rollback;
