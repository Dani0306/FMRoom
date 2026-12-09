-- C3: channel names are unique among public channels only.
-- An index over every channel answered "that name is taken" for private channels too, so anyone
-- could learn that a private channel with some name exists. Public names stay unique (archived
-- ones keep theirs); private names may repeat. Tests: supabase/tests/database/channels.test.sql.
drop index public.channels_name_unique;
create unique index channels_public_name_unique on public.channels (lower(name)) where kind = 'public';

-- Whether a name may be used for a new public channel: the right form, and free. Runs as the
-- caller: public channels are readable by everyone active, so it reveals nothing they cannot see.
create function public.channel_name_available(p_name text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select char_length(btrim(p_name)) between 1 and 50
    and (select private.is_active())
    and not exists (
      select 1 from public.channels
      where kind = 'public' and lower(name) = lower(btrim(p_name))
    );
$$;

revoke execute on function public.channel_name_available(text) from public, anon;
grant execute on function public.channel_name_available(text) to authenticated;
