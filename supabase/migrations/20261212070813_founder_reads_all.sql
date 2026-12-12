-- A9 (043): the first company admin reads every public and private channel, read-only. Only the read
-- rules change (select policies, file addresses, the topic, search); every write still requires
-- membership through can_write() or the person's own row, so "read-only" is the database's word.
-- Never a direct message. Tests: supabase/tests/database/founder_reads.test.sql.

-- The caller is the active first admin.
create function private.is_founder()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and founder and status = 'active');
$$;

-- May read a conversation: a member, or the first admin for a public or private channel.
create function private.can_read(p_channel uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_member(p_channel)
    or ((select private.is_founder()) and private.channel_kind(p_channel) in ('public', 'private'));
$$;

revoke execute on function private.is_founder(), private.can_read(uuid) from public, anon;
grant execute on function private.is_founder(), private.can_read(uuid) to authenticated;

-- --------------------------------------------------------------------------
-- The read policies
-- --------------------------------------------------------------------------
drop policy "Members read their channel's messages" on public.messages;
create policy "Members, and the first admin, read a channel's messages"
  on public.messages for select
  to authenticated
  using ((select private.is_active()) and private.can_read(channel_id));

drop policy "Members read their channel's files" on public.attachments;
create policy "Members, and the first admin, read a channel's files"
  on public.attachments for select
  to authenticated
  using ((select private.is_active()) and private.can_read(channel_id));

drop policy "Members read their conversation's mentions" on public.mentions;
create policy "Members, and the first admin, read a conversation's mentions"
  on public.mentions for select
  to authenticated
  using ((select private.is_active()) and private.can_read(channel_id));

drop policy "Members see their conversations' tasks" on public.tasks;
create policy "Members, and the first admin, see a conversation's tasks"
  on public.tasks for select
  to authenticated
  using ((select private.is_active()) and private.can_read(channel_id));

drop policy "Members see their conversations' reactions" on public.reactions;
create policy "Members, and the first admin, see a conversation's reactions"
  on public.reactions for select
  to authenticated
  using ((select private.is_active()) and private.can_read(channel_id));

-- A file's address: for whoever may read the message that carries it.
create or replace function private.can_read_attachment(p_name text)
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
      and private.can_read(a.channel_id)
  );
$$;

-- The channel's live topic: its members, and the first admin for a public or private channel.
create or replace function private.is_member_of_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_topic is null
     or p_topic !~ '^channel:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.can_read(substr(p_topic, 9)::uuid);
end;
$$;

-- --------------------------------------------------------------------------
-- Search: the helpers write the read rule out (O5), so they say it again
-- --------------------------------------------------------------------------
create or replace function private.matching_messages(p_query tsquery, p_channel_id uuid, p_before_created_at timestamptz, p_before_id uuid)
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
    and (
      m.channel_id in (select cm.channel_id from public.channel_members cm where cm.user_id = (select auth.uid()))
      or ((select private.is_founder()) and m.channel_id in (select c.id from public.channels c where c.kind <> 'dm'))
    )
    and (p_channel_id is null or m.channel_id = p_channel_id)
    and (p_before_created_at is null or (m.created_at, m.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, m.id desc
  limit 50;
$$;

create or replace function private.matching_files(p_patterns text[], p_channel_id uuid, p_before_created_at timestamptz, p_before_id uuid)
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
    and a.kind in ('image', 'file', 'video')
    and m.deleted_at is null
    and (select private.is_active())
    and (
      a.channel_id in (select cm.channel_id from public.channel_members cm where cm.user_id = (select auth.uid()))
      or ((select private.is_founder()) and a.channel_id in (select c.id from public.channels c where c.kind <> 'dm'))
    )
    and (p_channel_id is null or a.channel_id = p_channel_id)
    and (p_before_created_at is null or (m.created_at, a.id) < (p_before_created_at, p_before_id))
  order by m.created_at desc, a.id desc
  limit 50;
$$;

-- --------------------------------------------------------------------------
-- The first admin's "Otros canales"
-- --------------------------------------------------------------------------
create function public.other_channels()
returns table (
  id uuid,
  kind public.channel_kind,
  name text,
  topic text,
  archived_at timestamptz,
  last_message_at timestamptz,
  member_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.kind, c.name, c.topic, c.archived_at, c.last_message_at,
    (select count(*)::integer from public.channel_members a where a.channel_id = c.id)
  from public.channels c
  where (select private.is_founder())
    and c.kind in ('public', 'private')
    and not exists (select 1 from public.channel_members m where m.channel_id = c.id and m.user_id = (select auth.uid()))
  order by coalesce(c.last_message_at, c.created_at) desc, c.id;
$$;

revoke execute on function public.other_channels() from public, anon;
grant execute on function public.other_channels() to authenticated;
