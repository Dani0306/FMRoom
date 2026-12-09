-- A5: my profile and settings.
-- Pictures in a public `avatars` bucket, written only by their owner; a rule on
-- `profiles.avatar_path`; and the live `directory` topic, sent by a trigger whenever a
-- profile changes in a way other people see. Tests: supabase/tests/database/avatars.test.sql
-- and directory_topic.test.sql.

-- --------------------------------------------------------------------------
-- A profile points only at a picture in its own folder
-- --------------------------------------------------------------------------
-- The column grant (A1) lets a person write avatar_path; this says what it may hold:
-- nothing, or `<own id>/<uuid>.webp|.jpg`. Never another person's file or an outside address.
alter table public.profiles
  add constraint profiles_avatar_path_own_folder check (
    avatar_path is null
    or avatar_path ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$')
  );

-- --------------------------------------------------------------------------
-- The avatars bucket
-- --------------------------------------------------------------------------
-- Public: a picture is read through its public address with no policy, so the CDN can keep it.
-- 100 kB and two picture types: it holds a face and nothing else.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 102400, array['image/webp', 'image/jpeg']);

-- Only an active person, only inside their own folder, only a file named as the app names it.
-- Upload is `insert`; removing their old picture is `select` + `delete`. There is no `update`
-- policy: every picture gets a new name, so nothing is ever overwritten.
create policy "Active people add pictures to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|jpg)$'
    and (select private.is_active())
  );

create policy "Active people see their own pictures"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active())
  );

create policy "Active people remove their own pictures"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.is_active())
  );

-- --------------------------------------------------------------------------
-- The live `directory` topic
-- --------------------------------------------------------------------------
-- realtime.send() runs with the caller's rights and turns any failure into a WARNING. Run as
-- the person, its insert into realtime.messages would be refused and every event lost without
-- an error, so this one function runs as its owner: in `private`, with a fixed search_path,
-- doing one write. The payload carries what other people see, never the email or the language.
create function private.broadcast_profile_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object(
      'id', new.id,
      'username', new.username,
      'display_name', new.display_name,
      'avatar_path', new.avatar_path,
      'role', new.role,
      'status', new.status
    ),
    'profile_changed',
    'directory',
    true
  );
  return null;
end;
$$;

-- A trigger fires whatever the caller's rights on its function; nobody calls it directly.
revoke execute on function private.broadcast_profile_change() from public, anon, authenticated;

create trigger profiles_broadcast_change
  after update on public.profiles
  for each row
  when (
    (old.username, old.display_name, old.avatar_path, old.role, old.status)
    is distinct from
    (new.username, new.display_name, new.avatar_path, new.role, new.status)
  )
  execute function private.broadcast_profile_change();

-- Who may listen: an active person, on `directory`, broadcasts only. Realtime checks this when
-- a socket joins the topic (and again when the socket gets a new token), not per message.
-- No insert policy: no browser sends on this topic.
create policy "Active people receive the directory"
  on realtime.messages for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'directory'
    and (select private.is_active())
  );
