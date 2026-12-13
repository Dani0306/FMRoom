-- O9 (044): @all and @todos mention every active member of the conversation but the author. The one
-- rule for who a body mentions is mentioned_users() (O2), used on send and on edit, so the rows,
-- the counts and the pushes follow without another change. The two words can never be usernames.
-- Tests: supabase/tests/database/mention_everyone.test.sql.

-- Who a body mentions: each `@username` of an active member (O2), and with `@all` or `@todos` (the
-- same boundaries: not after a letter, digit, `.`, `_` or `@`; a trailing `.` is punctuation, but
-- `@all.com` or `@allison` are not the word) every active member but the author.
create or replace function private.mentioned_users(p_body text, p_channel uuid, p_author uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
  from regexp_matches(lower(coalesce(p_body, '')), '(?:^|[^a-z0-9._@])@([a-z0-9._]{3,30})', 'g') as found(parts)
  join public.profiles p on p.username in (found.parts[1], rtrim(found.parts[1], '.'))
  join public.channel_members cm on cm.channel_id = p_channel and cm.user_id = p.id
  where p.status = 'active' and p.id is distinct from p_author
  union
  select cm.user_id
  from public.channel_members cm
  join public.profiles p on p.id = cm.user_id and p.status = 'active'
  where cm.channel_id = p_channel
    and cm.user_id is distinct from p_author
    and lower(coalesce(p_body, '')) ~ '(^|[^a-z0-9._@])@(all|todos)\.*([^a-z0-9._]|$)';
$$;

-- Reserved: they mention everyone. Re-checks every existing row, so a clash would stop the migration.
alter table public.profiles add constraint profiles_username_not_reserved check (username not in ('all', 'todos'));

create or replace function public.username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_username ~ '^[a-z0-9._]{3,20}$'
    and p_username not in ('all', 'todos')
    and not exists (select 1 from public.profiles where username = p_username);
$$;
