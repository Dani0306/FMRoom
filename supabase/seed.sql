-- Local seed: three invented people for checking features with two browsers.
-- Runs on `supabase start` and `supabase db reset`, on the local stack only.
-- Never push it to the cloud project: `supabase db push` skips it unless told otherwise.
--
-- Sign-up is off, so people are written straight into Auth's own tables. The
-- columns were read from the local `auth.users` and `auth.identities` (CLI 3.5,
-- 2026-12-08). Auth reads its token columns as strings, so they are '' rather
-- than NULL; a NULL there makes sign-in fail.
--
--   Ana   ana@fmroom.test    11111111-1111-4111-8111-111111111111  (the company admin)
--   Beto  beto@fmroom.test   22222222-2222-4222-8222-222222222222
--   Caro  caro@fmroom.test   33333333-3333-4333-8333-333333333333
--
-- Password for all three: fmroom-local. The .test domain is reserved, so no mail can reach anyone.

with people (id, email) as (
  values
    ('11111111-1111-4111-8111-111111111111'::uuid, 'ana@fmroom.test'),
    ('22222222-2222-4222-8222-222222222222'::uuid, 'beto@fmroom.test'),
    ('33333333-3333-4333-8333-333333333333'::uuid, 'caro@fmroom.test')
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
where email like '%@fmroom.test';

-- The trigger has created their profiles as invited members (A1). Make them active people
-- with usernames; Ana is the company admin.
update public.profiles set status = 'active', username = 'ana', display_name = 'Ana', role = 'admin'
  where id = '11111111-1111-4111-8111-111111111111';
update public.profiles set status = 'active', username = 'beto', display_name = 'Beto'
  where id = '22222222-2222-4222-8222-222222222222';
update public.profiles set status = 'active', username = 'caro', display_name = 'Caro'
  where id = '33333333-3333-4333-8333-333333333333';
