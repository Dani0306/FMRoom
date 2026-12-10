-- O5: search. Words are found by their start, without regard to accents or capitals, and with
-- no stemming (two languages in one place); file names on any part. search() runs as the caller,
-- so the read policies decide what it can return.
--
-- The body's words are an expression index, not a column: public.messages grants `select` column
-- by column (M1), and channel_messages(), run as the caller, passes the whole row, which Postgres
-- checks as reading every column. A new column would have needed a grant (and been readable
-- through the API); an index needs none.

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Lower case, accents removed. `unaccent` with its dictionary named is what may be declared
-- immutable (the one-argument form reads a setting), and an index needs an immutable function.
create function private.fold(p_text text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(p_text, '')));
$$;

-- Indexes and queries using it run as the caller.
revoke execute on function private.fold(text) from public, anon;
grant execute on function private.fold(text) to authenticated;

create index messages_words_idx on public.messages
  using gin (to_tsvector('simple'::regconfig, private.fold(body)));

create index attachments_file_name_trgm_idx on public.attachments
  using gin (private.fold(file_name) extensions.gin_trgm_ops);

create type public.search_kind as enum ('messages', 'files');

-- The words typed, folded the same way, split on anything that is not a letter or a digit:
-- nothing typed reaches to_tsquery as its syntax, so no input can make it fail.
create function private.search_words(p_query text)
returns text[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_agg(w order by n), '{}')
  from regexp_split_to_table(private.fold(p_query), '[^[:alnum:]]+') with ordinality as t (w, n)
  where w <> '';
$$;

revoke execute on function private.search_words(text) from public, anon;
grant execute on function private.search_words(text) to authenticated;

-- Under row-level security, Postgres will not use an index for an operator that is not
-- "leakproof" (it could tell something about rows the policy hides before the policy runs), and
-- `@@` and LIKE are not: as an ordinary member, a search read every message (290 ms at 50,000).
-- So the index is used here, as the owner, with the read policy's own rule written out (active,
-- and a member of the conversation), and only ids come out; search(), run as the caller, then
-- reads those rows through the policies like any read.
create function private.matching_messages(p_query tsquery, p_channel_id uuid, p_before_created_at timestamptz, p_before_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.id
  from public.messages m
  where to_tsvector('simple'::regconfig, private.fold(m.body)) @@ p_query
    and m.deleted_at is null
    and (select private.is_active())
    and m.channel_id in (select cm.channel_id from public.channel_members cm where cm.user_id = (select auth.uid()))
    and (p_channel_id is null or m.channel_id = p_channel_id)
    and (p_before_created_at is null or (m.created_at, m.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, m.id desc
  limit 50;
$$;

create function private.matching_files(p_patterns text[], p_channel_id uuid, p_before_created_at timestamptz, p_before_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id
  from public.attachments a
  join public.messages m on m.id = a.message_id
  where private.fold(a.file_name) like p_patterns[1]
    and private.fold(a.file_name) like all (p_patterns)
    and a.kind in ('image', 'file')
    and m.deleted_at is null
    and (select private.is_active())
    and a.channel_id in (select cm.channel_id from public.channel_members cm where cm.user_id = (select auth.uid()))
    and (p_channel_id is null or a.channel_id = p_channel_id)
    and (p_before_created_at is null or (m.created_at, a.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, a.id desc
  limit 50;
$$;

revoke execute on function private.matching_messages(tsquery, uuid, timestamptz, uuid), private.matching_files(text[], uuid, timestamptz, uuid) from public, anon;
grant execute on function private.matching_messages(tsquery, uuid, timestamptz, uuid), private.matching_files(text[], uuid, timestamptz, uuid) to authenticated;

create function public.search(
  p_query text,
  p_channel_id uuid default null,
  p_kind public.search_kind default 'messages',
  p_before_created_at timestamptz default null,
  p_before_id uuid default null
)
returns table (
  message_id uuid,
  channel_id uuid,
  author_id uuid,
  created_at timestamptz,
  body text,
  file_id uuid,
  file_name text,
  file_kind public.attachment_kind,
  mime_type text,
  size_bytes bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_words text[] := private.search_words(p_query);
  v_query tsquery;
  v_patterns text[];
begin
  -- Fewer than 2 letters in all would match nearly everything.
  if char_length(array_to_string(v_words, '')) < 2 then
    return;
  end if;

  if p_kind = 'messages' then
    -- Each word by its start ('canc':*), every word required.
    v_query := to_tsquery('simple', (select string_agg('''' || w || ''':*', ' & ') from unnest(v_words) w));
    return query
      select m.id, m.channel_id, m.author_id, m.created_at, m.body,
             null::uuid, null::text, null::public.attachment_kind, null::text, null::bigint
      from public.messages m
      where m.id in (select private.matching_messages(v_query, p_channel_id, p_before_created_at, p_before_id))
      order by m.created_at desc, m.id desc
      limit 50;
  else
    -- Each word on any part of the name (the words hold only letters and digits: no LIKE wildcard).
    select array_agg('%' || w || '%') into v_patterns from unnest(v_words) w;
    return query
      select m.id, m.channel_id, m.author_id, m.created_at, null::text,
             a.id, a.file_name, a.kind, a.mime_type, a.size_bytes
      from public.attachments a
      join public.messages m on m.id = a.message_id
      where a.id in (select private.matching_files(v_patterns, p_channel_id, p_before_created_at, p_before_id))
      order by m.created_at desc, a.id desc
      limit 50;
  end if;
end;
$$;

revoke execute on function public.search(text, uuid, public.search_kind, timestamptz, uuid) from public, anon;
grant execute on function public.search(text, uuid, public.search_kind, timestamptz, uuid) to authenticated;
