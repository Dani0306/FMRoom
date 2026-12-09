-- M4: an archived channel is read-only: nobody edits or deletes in it. Its admin (AD), the author
-- (AU) and another member (ME). Edits and deletes elsewhere are M1's tests (messages.test.sql).
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into auth.users (id, aud, role, email) values
  ('e6000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'ed-ad@test.test'),
  ('e6000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'ed-au@test.test'),
  ('e6000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'ed-me@test.test');
update public.profiles set status = 'active', username = 'ed_ad', display_name = 'AD' where id = 'e6000000-0000-4000-8000-000000000001';
update public.profiles set status = 'active', username = 'ed_au', display_name = 'AU' where id = 'e6000000-0000-4000-8000-000000000002';
update public.profiles set status = 'active', username = 'ed_me', display_name = 'ME' where id = 'e6000000-0000-4000-8000-000000000003';
insert into public.channels (id, kind, name, created_by) values
  ('e7000000-0000-4000-8000-000000000001', 'public', 'ed archivado', 'e6000000-0000-4000-8000-000000000001'),
  ('e7000000-0000-4000-8000-000000000002', 'public', 'ed abierto', 'e6000000-0000-4000-8000-000000000001');
insert into public.channel_members (channel_id, user_id) values ('e7000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000002'), ('e7000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000003'), ('e7000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000002'), ('e7000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000003');
insert into public.messages (id, channel_id, author_id, body) values
  ('e8000000-0000-4000-8000-000000000001', 'e7000000-0000-4000-8000-000000000001', 'e6000000-0000-4000-8000-000000000002', 'Antes de archivar'),
  ('e8000000-0000-4000-8000-000000000002', 'e7000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000002', 'En un canal abierto'),
  ('e8000000-0000-4000-8000-000000000003', 'e7000000-0000-4000-8000-000000000002', 'e6000000-0000-4000-8000-000000000002', 'Otro');
update public.channels set archived_at = now() where id = 'e7000000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is_empty($$update public.messages set body = 'Editado' where id = 'e8000000-0000-4000-8000-000000000001' returning 1$$, 'the author cannot edit in an archived channel');
select is_empty($$update public.messages set deleted_at = now() where id = 'e8000000-0000-4000-8000-000000000001' returning 1$$, 'nor delete');
select results_eq($$update public.messages set body = 'Editado' where id = 'e8000000-0000-4000-8000-000000000002' returning body, edited_at is not null$$, $$values ('Editado', true)$$, 'but edits in an open channel, stamped');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is_empty($$update public.messages set deleted_at = now() where id = 'e8000000-0000-4000-8000-000000000001' returning 1$$, 'its admin cannot delete in an archived channel');
select results_eq($$update public.messages set deleted_at = now() where id = 'e8000000-0000-4000-8000-000000000003' returning body$$, $$values (''::text)$$, 'but deletes another''s in an open channel, emptied');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is_empty($$update public.messages set body = 'Mío no' where id = 'e8000000-0000-4000-8000-000000000002' returning 1$$, 'a member cannot edit another''s message');
select is_empty($$update public.messages set deleted_at = now() where id = 'e8000000-0000-4000-8000-000000000002' returning 1$$, 'nor delete it');
reset role;
select is((select body from public.messages where id = 'e8000000-0000-4000-8000-000000000001'), 'Antes de archivar', 'the archived message is unchanged');

select * from finish();
rollback;
