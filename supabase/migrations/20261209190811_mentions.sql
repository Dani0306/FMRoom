-- O2: @mentions. Written by the database from a message's body, never by the browser: a trigger
-- after a message is stored (before commit, so message_created carries them) and one before an
-- edit or a delete (after the guard has stamped it, before message_updated is sent). Nobody signed
-- in may insert, change or delete a mention. my_channels() counts mine; message_json() carries them.
-- Tests: supabase/tests/database/mentions.test.sql.

create table public.mentions (
  message_id uuid not null references public.messages (id) on delete cascade,
  channel_id uuid not null references public.channels (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- The message's time, copied: "mine after my read marker" is then one range of one index, with
  -- no join (a deleted message's mentions are already gone).
  created_at timestamptz not null,
  primary key (message_id, user_id)
);

comment on table public.mentions is
  'Who a message mentions: written by the database from its body, never by the browser.';

-- "My mentions in this conversation after my read marker" (my_channels()).
create index mentions_user_channel_time_idx on public.mentions (user_id, channel_id, created_at);
create index mentions_channel_id_idx on public.mentions (channel_id);

alter table public.mentions enable row level security;
revoke all on table public.mentions from anon, authenticated;
grant select on table public.mentions to authenticated;
-- No insert, update or delete for anyone signed in: a hand-crafted request cannot create one.

create policy "Members read their conversation's mentions"
  on public.mentions for select
  to authenticated
  using ((select private.is_active()) and private.is_member(channel_id));

-- Who a body mentions in a conversation: `@username`, not preceded by a letter, digit, `.`, `_` or
-- `@` (so never inside an email address), case aside; a trailing `.` read as punctuation; an
-- active member of the conversation; never the author. Read as the owner: who is a member, and
-- each username, whatever the caller may read.
create function private.mentioned_users(p_body text, p_channel uuid, p_author uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select distinct p.id
  from regexp_matches(lower(coalesce(p_body, '')), '(?:^|[^a-z0-9._@])@([a-z0-9._]{3,30})', 'g') as found(parts)
  join public.profiles p on p.username in (found.parts[1], rtrim(found.parts[1], '.'))
  join public.channel_members cm on cm.channel_id = p_channel and cm.user_id = p.id
  where p.status = 'active' and p.id is distinct from p_author;
$$;

-- A stored message: its mentions, before commit.
create function private.write_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.mentions (message_id, channel_id, user_id, created_at)
  select new.id, new.channel_id, mentioned, new.created_at from private.mentioned_users(new.body, new.channel_id, new.author_id) mentioned;
  return null;
end;
$$;

create trigger messages_write_mentions
  after insert on public.messages
  for each row execute function private.write_mentions();

-- An edit or a delete: rewritten from the new body (a deleted one has none). A `before` trigger,
-- so it runs after the guard (`messages_guard_change`, by name) and before message_updated is sent.
create function private.rewrite_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    delete from public.mentions where message_id = old.id;
    insert into public.mentions (message_id, channel_id, user_id, created_at)
    select old.id, old.channel_id, mentioned, old.created_at from private.mentioned_users(new.body, old.channel_id, old.author_id) mentioned;
  end if;
  return new;
end;
$$;

create trigger messages_rewrite_mentions
  before update on public.messages
  for each row execute function private.rewrite_mentions();

revoke execute on function private.mentioned_users(text, uuid, uuid), private.write_mentions(), private.rewrite_mentions()
  from public, anon, authenticated;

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
    -- Who it mentions (O2): written by the database from the body.
    'mentions', coalesce((select jsonb_agg(mm.user_id order by mm.user_id) from public.mentions mm where mm.message_id = p_message.id), '[]'::jsonb)
  );
$$;

create or replace function public.my_channels()
returns table (
  id uuid,
  kind public.channel_kind,
  name text,
  topic text,
  archived_at timestamptz,
  last_message_at timestamptz,
  role public.channel_role,
  notify public.notify_level,
  last_read_at timestamptz,
  joined_at timestamptz,
  dm_user_id uuid,
  member_count integer,
  last_message_preview text,
  last_message_author_id uuid,
  unread_count integer,
  mention_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    c.id,
    c.kind,
    c.name,
    c.topic,
    c.archived_at,
    c.last_message_at,
    m.role,
    m.notify,
    m.last_read_at,
    m.joined_at,
    case when c.kind = 'dm' then (
      select o.user_id from public.channel_members o
      where o.channel_id = c.id and o.user_id <> m.user_id
    ) end,
    (select count(*)::integer from public.channel_members a where a.channel_id = c.id),
    left(last.body, 140),
    last.author_id,
    -- Others' messages after my last read, not deleted: a range of the page index from my
    -- last_read_at, stopped at 100 (the sidebar reads "99+").
    (
      select count(*)::integer from (
        select 1 from public.messages u
        where u.channel_id = c.id
          and u.created_at > m.last_read_at
          and u.deleted_at is null
          and u.author_id is distinct from m.user_id
        limit 100
      ) unread
    ),
    -- Those that mention me: one range of my mentions in this conversation, from my read marker.
    (
      select count(*)::integer from (
        select 1 from public.mentions mm
        where mm.user_id = m.user_id
          and mm.channel_id = c.id
          and mm.created_at > m.last_read_at
        limit 100
      ) mentioned
    )
  from public.channel_members m
  join public.channels c on c.id = m.channel_id
  -- The newest message that is not deleted: one step down the page index per channel.
  left join lateral (
    select msg.body, msg.author_id
    from public.messages msg
    where msg.channel_id = c.id and msg.deleted_at is null
    order by msg.created_at desc, msg.id desc
    limit 1
  ) last on true
  where m.user_id = (select auth.uid())
  order by coalesce(c.last_message_at, m.joined_at) desc, c.id;
$$;
