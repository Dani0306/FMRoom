-- M6, a fix: a file sent with `"waveform": null` (every picture and file; only voice notes have
-- one, M7) was refused, because `f -> 'waveform'` keeps a JSON null as a JSON value, not as SQL
-- NULL, and the column's check wants an array or nothing. send_message() reads it as nothing.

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
      (f ->> 'width')::integer, (f ->> 'height')::integer, (f ->> 'duration_ms')::integer,
      -- A JSON null is no waveform (`->` keeps it as the JSON value null, which is not an array).
      nullif(f -> 'waveform', 'null'::jsonb)
    from jsonb_array_elements(v_files) with ordinality as e(f, n);
  end if;

  return private.message_json(v_message);
end;
$$;
