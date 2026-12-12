-- Local seed: three invented people for checking features with two browsers.
-- Runs on `supabase start` and `supabase db reset`, on the local stack only.
-- Never push it to the cloud project: `supabase db push` skips it unless told otherwise.
--
-- Sign-up is off, so people are written straight into Auth's own tables. The
-- columns were read from the local `auth.users` and `auth.identities` (CLI 3.5,
-- 2026-12-08). Auth reads its token columns as strings, so they are '' rather
-- than NULL; a NULL there makes sign-in fail.
--
--   Ana   ana    11111111-1111-4111-8111-111111111111  (the company admin)
--   Beto  beto   22222222-2222-4222-8222-222222222222
--   Caro  caro   33333333-3333-4333-8333-333333333333
--
-- People sign in with their username (032); Auth's address is the hidden
-- <username>@users.fmroom.invalid, which no mail can ever reach (.invalid is reserved).
-- Password for all three: fmroom-local.

with people (id, email) as (
  values
    ('11111111-1111-4111-8111-111111111111'::uuid, 'ana@users.fmroom.invalid'),
    ('22222222-2222-4222-8222-222222222222'::uuid, 'beto@users.fmroom.invalid'),
    ('33333333-3333-4333-8333-333333333333'::uuid, 'caro@users.fmroom.invalid')
)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
  extensions.crypt('fmroom-local', extensions.gen_salt('bf')), now(),
  '', '', '', '',
  '{"provider": "email", "providers": ["email"]}'::jsonb, '{}'::jsonb, now(), now()
from people;

insert into auth.identities (
  user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at
)
select
  id, id::text, 'email',
  jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true),
  now(), now(), now()
from auth.users
where email like '%@users.fmroom.invalid';

-- The trigger has created their profiles as invited members (A1). Make them active people
-- with usernames; Ana is the company admin, and the first one (A8: `founder`).
update public.profiles set status = 'active', username = 'ana', display_name = 'Ana', role = 'admin', founder = true
  where id = '11111111-1111-4111-8111-111111111111';
update public.profiles set status = 'active', username = 'beto', display_name = 'Beto'
  where id = '22222222-2222-4222-8222-222222222222';
update public.profiles set status = 'active', username = 'caro', display_name = 'Caro'
  where id = '33333333-3333-4333-8333-333333333333';

-- Channels (C1), invented. The creator becomes each channel's admin (a trigger).
--   general     public   Ana (admin), Beto, Caro
--   produccion  public   Beto (admin), Ana
--   direccion   private  Ana (admin), Caro
--   a direct message between Ana and Beto
insert into public.channels (id, kind, name, topic, created_by) values
  ('c0000000-0000-4000-8000-000000000001', 'public', 'general', null, '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000002', 'public', 'produccion', 'Mezclas y masters', '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000003', 'private', 'direccion', null, '11111111-1111-4111-8111-111111111111');

insert into public.channel_members (channel_id, user_id) values
  ('c0000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222'),
  ('c0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333'),
  ('c0000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111'),
  ('c0000000-0000-4000-8000-000000000003', '33333333-3333-4333-8333-333333333333');

-- A direct message is checked at commit for exactly its two people: one statement writes both.
with dm as (
  insert into public.channels (id, kind, dm_key, created_by) values (
    'c0000000-0000-4000-8000-000000000004', 'dm',
    '11111111-1111-4111-8111-111111111111:22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111111'
  )
  returning id
)
insert into public.channel_members (channel_id, user_id, notify)
select dm.id, person, 'all'
from dm, unnest(array[
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222'
]::uuid[]) as person;

-- Messages (M1), invented, spaced in time. A trigger keeps each channel's last activity.
insert into public.messages (id, channel_id, author_id, body, created_at) values
  ('d0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111',
   'Bienvenidos a FMRoom. Este es el canal de todo el equipo.', now() - interval '2 days'),
  ('d0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222',
   'Gracias, Ana. ¿Dónde subimos los masters?', now() - interval '47 hours'),
  ('d0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', '33333333-3333-4333-8333-333333333333',
   'En produccion, con el nombre de la canción y la fecha.', now() - interval '46 hours'),
  ('d0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222',
   'Master de «Noche» listo para revisar.', now() - interval '3 hours'),
  ('d0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111',
   'Lo escucho esta tarde.', now() - interval '2 hours'),
  -- The Ana–Beto direct message (M3): one with no message is listed only while it is open.
  ('d0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222',
   'Ana, ¿tienes un minuto para hablar del lanzamiento?', now() - interval '5 hours');

-- The project's address as the database reaches it (M6): pg_net calls cleanup-attachments through
-- the local gateway's address on the containers' network. Not a secret; P1 sets the cloud's.
select vault.create_secret('http://kong:8000', 'project_url');

-- The end-to-end tests' own push service (O4), on this Mac, reached from the containers: local
-- data only, never in a migration, so no deployed project accepts it as a subscription's endpoint.
insert into private.push_services (pattern, note)
values ('^http://host\.docker\.internal:[0-9]+/', 'The end-to-end tests'' push service (local seed only)');
