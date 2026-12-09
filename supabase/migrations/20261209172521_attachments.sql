-- M6: pictures and files. The `attachments` table and the private `attachments` bucket with their
-- rules; send_message() and message_json() with files; and their removal through the Storage API
-- (a SQL delete would orphan the bytes): a deleted message's files at once, uploads never sent
-- daily. The database starts that work without holding any key: it writes a one-time request and
-- asks pg_net to call cleanup-attachments with it, and the function confirms it with
-- claim_cleanup() (secret key only) before removing anything.
-- Tests: supabase/tests/database/attachments.test.sql.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- --------------------------------------------------------------------------
-- The table
-- --------------------------------------------------------------------------
create type public.attachment_kind as enum ('image', 'file', 'voice');

create table public.attachments (
  -- Made by the browser: it names the uploaded file, so the row and the file share it.
  id uuid primary key,
  message_id uuid not null references public.messages (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  position smallint not null constraint attachments_position_range check (position between 0 and 9),
  kind public.attachment_kind not null,
  storage_path text not null unique,
  thumb_path text unique,
  file_name text not null constraint attachments_file_name_length check (char_length(file_name) between 1 and 255),
  mime_type text not null constraint attachments_mime_type_length check (char_length(mime_type) between 1 and 255),
  size_bytes bigint not null constraint attachments_size_limit check (size_bytes between 0 and 26214400),
  width integer constraint attachments_width_range check (width between 1 and 20000),
  height integer constraint attachments_height_range check (height between 1 and 20000),
  duration_ms integer constraint attachments_duration_range check (duration_ms between 0 and 300000),
  waveform jsonb constraint attachments_waveform_array check (waveform is null or jsonb_typeof(waveform) = 'array'),
  created_at timestamptz not null default now(),
  -- A picture keeps its size, so the list reserves its space before it loads (budget 7).
  constraint attachments_image_has_size check (kind <> 'image' or (width is not null and height is not null)),
  constraint attachments_one_position unique (message_id, position)
);

comment on table public.attachments is
  'Files, pictures and voice notes of a message, written with it by send_message(), gone with its deletion.';

create index attachments_channel_id_idx on public.attachments (channel_id);

alter table public.attachments enable row level security;

revoke all on table public.attachments from anon, authenticated;
grant select on table public.attachments to authenticated;
grant insert (id, message_id, channel_id, position, kind, storage_path, thumb_path, file_name, mime_type, size_bytes, width, height, duration_ms, waveform)
  on table public.attachments to authenticated;
-- No update, no delete through the API: files change only with their message.

-- --------------------------------------------------------------------------
-- Helpers
-- --------------------------------------------------------------------------
-- The channel and message of an attachment path, `<channel>/<message>/<id>[-thumb].<ext>`;
-- null for anything else.
create function private.attachment_channel(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-thumb)?\.[a-z0-9]{1,10}$'
    then split_part(p_name, '/', 1)::uuid
  end;
$$;

create function private.attachment_message(p_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case when private.attachment_channel(p_name) is not null then split_part(p_name, '/', 2)::uuid end;
$$;

-- Whether a message with that id exists, whoever wrote it (read as the owner: the read rule would
-- hide another channel's). Once it does, nothing more is uploaded into its folder.
create function private.message_exists(p_message uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.messages where id = p_message);
$$;

-- The size of a file I uploaded to the attachments bucket; null if there is none.
create function private.my_upload_size(p_name text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((o.metadata ->> 'size')::bigint, 0)
  from storage.objects o
  where o.bucket_id = 'attachments' and o.name = p_name and o.owner_id = (select auth.uid())::text;
$$;

-- Whether I may read a stored file: a member of its channel, and a non-deleted message carries it.
create function private.can_read_attachment(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.attachments a
    join public.messages m on m.id = a.message_id
    where (a.storage_path = p_name or a.thumb_path = p_name)
      and m.deleted_at is null
      and private.is_member(a.channel_id)
  );
$$;

revoke execute on function
  private.attachment_channel(text), private.attachment_message(text), private.message_exists(uuid),
  private.my_upload_size(text), private.can_read_attachment(text)
  from public, anon;
grant execute on function
  private.attachment_channel(text), private.attachment_message(text), private.message_exists(uuid),
  private.my_upload_size(text), private.can_read_attachment(text)
  to authenticated;

-- --------------------------------------------------------------------------
-- Policies: attachments
-- --------------------------------------------------------------------------
-- Read with the message: its channel's active members.
create policy "Members read their channel's files"
  on public.attachments for select
  to authenticated
  using ((select private.is_active()) and private.is_member(channel_id));

-- Written by send_message() (run as the caller): onto my own message, not deleted, in its channel,
-- naming files I uploaded into its folder.
create policy "Authors attach their own uploads to their message"
  on public.attachments for insert
  to authenticated
  with check (
    (select private.is_active())
    and exists (
      select 1 from public.messages m
      where m.id = message_id and m.channel_id = attachments.channel_id
        and m.author_id = (select auth.uid()) and m.deleted_at is null
    )
    and private.attachment_channel(storage_path) = channel_id
    and private.attachment_message(storage_path) = message_id
    and private.my_upload_size(storage_path) is not null
    and (
      thumb_path is null
      or (
        private.attachment_message(thumb_path) = message_id
        and private.attachment_channel(thumb_path) = channel_id
        and private.my_upload_size(thumb_path) is not null
      )
    )
  );

-- --------------------------------------------------------------------------
-- The bucket and its policies
-- --------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('attachments', 'attachments', false, 26214400);

-- Upload: into the folder of a message not sent yet, in a channel where I may write.
create policy "Writers upload files for a message not sent yet"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'attachments'
    and (select private.is_active())
    and private.attachment_channel(name) is not null
    and private.can_write(private.attachment_channel(name))
    and not private.message_exists(private.attachment_message(name))
  );

-- Read, and so sign an address: my own upload while its message is unsent; a member's, for a
-- file a non-deleted message of the channel carries.
create policy "Uploaders and members read files"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'attachments'
    and (select private.is_active())
    and (
      (owner_id = (select auth.uid())::text and not private.message_exists(private.attachment_message(name)))
      or private.can_read_attachment(name)
    )
  );

-- Remove: my own upload while its message is unsent (a cancelled upload).
create policy "Uploaders remove files not sent"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'attachments'
    and (select private.is_active())
    and owner_id = (select auth.uid())::text
    and not private.message_exists(private.attachment_message(name))
  );

-- --------------------------------------------------------------------------
-- The message as the app holds it, with its files
-- --------------------------------------------------------------------------
create or replace function private.message_json(p_message public.messages)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_message.id,
    'channel_id', p_message.channel_id,
    'author_id', p_message.author_id,
    'body', p_message.body,
    'reply_to_id', p_message.reply_to_id,
    'reply_to', (
      select jsonb_build_object(
        'id', o.id,
        'author_id', o.author_id,
        'body', left(o.body, 140),
        'created_at', o.created_at,
        'deleted', o.deleted_at is not null
      )
      from public.messages o
      where o.id = p_message.reply_to_id
    ),
    'created_at', p_message.created_at,
    'edited_at', p_message.edited_at,
    'deleted_at', p_message.deleted_at,
    'attachments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id,
        'kind', a.kind,
        'storage_path', a.storage_path,
        'thumb_path', a.thumb_path,
        'file_name', a.file_name,
        'mime_type', a.mime_type,
        'size_bytes', a.size_bytes,
        'width', a.width,
        'height', a.height,
        'duration_ms', a.duration_ms,
        'waveform', a.waveform
      ) order by a.position)
      from public.attachments a
      where a.message_id = p_message.id
    ), '[]'::jsonb),
    'mentions', '[]'::jsonb
  );
$$;

-- --------------------------------------------------------------------------
-- send_message(), with files
-- --------------------------------------------------------------------------
create or replace function public.send_message(
  p_id uuid,
  p_channel_id uuid,
  p_body text,
  p_reply_to_id uuid default null,
  p_attachments jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_message public.messages;
  v_files jsonb := coalesce(p_attachments, '[]'::jsonb);
  v_count integer;
  v_inserted integer;
  v_file jsonb;
begin
  if jsonb_typeof(v_files) <> 'array' then
    raise exception 'files come as a list' using errcode = '22023', hint = 'files';
  end if;
  v_count := jsonb_array_length(v_files);
  if v_count > 10 then
    raise exception 'at most 10 files' using errcode = '22023', hint = 'too_many_files';
  end if;
  if btrim(coalesce(p_body, '')) = '' and v_count = 0 then
    raise exception 'a message cannot be empty' using errcode = '22023', hint = 'empty';
  end if;
  if p_reply_to_id is not null and not exists (
    select 1 from public.messages where id = p_reply_to_id and channel_id = p_channel_id
  ) then
    raise exception 'a reply answers a message of the same channel' using errcode = '22023', hint = 'reply_elsewhere';
  end if;
  -- Each file: in this message's folder, uploaded by me, there. Checked before anything is written.
  for v_file in select value from jsonb_array_elements(v_files) loop
    if private.attachment_channel(v_file ->> 'storage_path') is distinct from p_channel_id
       or private.attachment_message(v_file ->> 'storage_path') is distinct from p_id
       or (v_file ->> 'thumb_path' is not null and (
         private.attachment_channel(v_file ->> 'thumb_path') is distinct from p_channel_id
         or private.attachment_message(v_file ->> 'thumb_path') is distinct from p_id)) then
      raise exception 'a file belongs in its message''s folder' using errcode = '22023', hint = 'file_elsewhere';
    end if;
  end loop;

  -- Sending the same id again (a retry after a lost answer) stores nothing new.
  insert into public.messages (id, channel_id, author_id, body, reply_to_id)
  values (p_id, p_channel_id, (select auth.uid()), coalesce(p_body, ''), p_reply_to_id)
  on conflict (id) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_message from public.messages where id = p_id;
  if v_message.id is null
     or v_message.author_id is distinct from (select auth.uid())
     or v_message.channel_id <> p_channel_id then
    raise exception 'that message id is taken' using errcode = '23505', hint = 'id_taken';
  end if;

  if v_inserted = 1 and v_count > 0 then
    for v_file in select value from jsonb_array_elements(v_files) loop
      if private.my_upload_size(v_file ->> 'storage_path') is null
         or (v_file ->> 'thumb_path' is not null and private.my_upload_size(v_file ->> 'thumb_path') is null) then
        raise exception 'a file was not uploaded' using errcode = '22023', hint = 'file_missing';
      end if;
    end loop;
    insert into public.attachments (
      id, message_id, channel_id, position, kind, storage_path, thumb_path, file_name, mime_type,
      size_bytes, width, height, duration_ms, waveform
    )
    select
      (f ->> 'id')::uuid, p_id, p_channel_id, (n - 1)::smallint, (f ->> 'kind')::public.attachment_kind,
      f ->> 'storage_path', f ->> 'thumb_path', f ->> 'file_name', coalesce(nullif(f ->> 'mime_type', ''), 'application/octet-stream'),
      -- The size is the stored file's, never the browser's word for it.
      private.my_upload_size(f ->> 'storage_path'),
      (f ->> 'width')::integer, (f ->> 'height')::integer, (f ->> 'duration_ms')::integer, f -> 'waveform'
    from jsonb_array_elements(v_files) with ordinality as e(f, n);
  end if;

  return private.message_json(v_message);
end;
$$;

-- --------------------------------------------------------------------------
-- Removing files, through the Storage API, without a key in the database
-- --------------------------------------------------------------------------
-- One-time requests for cleanup-attachments: what to remove, decided here.
create table private.cleanup_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null constraint cleanup_requests_kind check (kind in ('message', 'sweep')),
  -- For a message: its folder, `<channel>/<message>/`.
  prefix text,
  created_at timestamptz not null default now()
);
alter table private.cleanup_requests enable row level security;
revoke all on table private.cleanup_requests from public, anon, authenticated;

-- Writes a request and asks pg_net to call the function with it after commit (pg_net's queue is a
-- table: a rolled-back transaction asks nothing). Without the project's address (Vault
-- `project_url`), it asks nothing; the daily sweep covers it once the address is set.
create function private.request_cleanup(p_kind text, p_prefix text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request uuid;
  v_url text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  if v_url is null then
    return;
  end if;
  insert into private.cleanup_requests (kind, prefix) values (p_kind, p_prefix) returning id into v_request;
  perform net.http_post(
    url := v_url || '/functions/v1/cleanup-attachments',
    body := jsonb_build_object('request', v_request),
    headers := jsonb_build_object('Content-Type', 'application/json')
  );
end;
$$;

-- A deleted message's files go: their rows now (so the message as the app holds it has none, in
-- the message_updated event too), the stored files through the function after commit. Runs after
-- the guard (`messages_guard_change`), which has decided the delete is allowed.
create function private.drop_deleted_files()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null
     and exists (select 1 from public.attachments where message_id = old.id) then
    delete from public.attachments where message_id = old.id;
    perform private.request_cleanup('message', old.channel_id::text || '/' || old.id::text || '/');
  end if;
  return new;
end;
$$;

create trigger messages_guard_files
  before update of deleted_at on public.messages
  for each row execute function private.drop_deleted_files();

-- Claimed once, by the function (secret key only): what it may remove. A message's folder only if
-- that message is deleted or gone; a sweep: uploads over 24 hours old no non-deleted message
-- carries (never sent, or left behind). An unknown or used request finds nothing.
create function public.claim_cleanup(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_prefix text;
  v_names jsonb;
begin
  delete from private.cleanup_requests
  where id = p_request and created_at > now() - interval '1 day'
  returning kind, prefix into v_kind, v_prefix;
  if v_kind is null then
    return jsonb_build_object('found', false, 'names', '[]'::jsonb);
  end if;

  if v_kind = 'message' then
    select coalesce(jsonb_agg(o.name), '[]'::jsonb) into v_names
    from storage.objects o
    where o.bucket_id = 'attachments'
      and o.name like v_prefix || '%'
      and not exists (
        select 1 from public.messages m
        where m.id = split_part(v_prefix, '/', 2)::uuid and m.deleted_at is null
      );
  else
    select coalesce(jsonb_agg(o.name), '[]'::jsonb) into v_names
    from (
      select o.name
      from storage.objects o
      where o.bucket_id = 'attachments'
        and o.created_at < now() - interval '24 hours'
        and not exists (
          select 1 from public.attachments a
          join public.messages m on m.id = a.message_id
          where (a.storage_path = o.name or a.thumb_path = o.name) and m.deleted_at is null
        )
      limit 10000
    ) o;
  end if;
  return jsonb_build_object('found', true, 'names', v_names);
end;
$$;

revoke execute on function private.request_cleanup(text, text), private.drop_deleted_files() from public, anon, authenticated;
revoke execute on function public.claim_cleanup(uuid) from public, anon, authenticated;
grant execute on function public.claim_cleanup(uuid) to service_role;

-- Daily, 04:00 UTC (11 p.m. in Medellín): uploads never sent, and anything left behind.
select cron.schedule('cleanup-attachments', '0 4 * * *', $$select private.request_cleanup('sweep', null)$$);
