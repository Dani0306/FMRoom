-- M3: direct messages. open_dm() runs as the caller: starting a direct message is allowed by two
-- policies (the channel row, and its two people), and C1's constraint trigger refuses at commit
-- anything but exactly the two people its key names. Through the API each request is its own
-- transaction, so a direct message can only be made by a function that writes all three rows.

-- --------------------------------------------------------------------------
-- Helpers
-- --------------------------------------------------------------------------
-- The key of the direct message between two people: their ids in order, joined by ':'.
create function private.dm_key(p_a uuid, p_b uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select least(p_a, p_b)::text || ':' || greatest(p_a, p_b)::text;
$$;

-- The other person of a key that names me and someone else, in order; null for anything else
-- (malformed, out of order, naming me twice or not naming me). Reads no table.
create function private.dm_partner(p_key text)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_uuid constant text := '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  v_me uuid := (select auth.uid());
  v_a uuid;
  v_b uuid;
begin
  if v_me is null or p_key is null or p_key !~ ('^' || v_uuid || ':' || v_uuid || '$') then
    return null;
  end if;
  v_a := split_part(p_key, ':', 1)::uuid;
  v_b := split_part(p_key, ':', 2)::uuid;
  if v_a >= v_b then
    return null;
  end if;
  if v_a = v_me then
    return v_b;
  elsif v_b = v_me then
    return v_a;
  end if;
  return null;
end;
$$;

-- The other person of a direct message whose key names me. Reads the channel as its owner:
-- before I am a member, the read rule hides it from me.
create function private.dm_partner_in(p_channel uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select private.dm_partner(c.dm_key) from public.channels c where c.id = p_channel and c.kind = 'dm';
$$;

revoke execute on function private.dm_key(uuid, uuid), private.dm_partner(text), private.dm_partner_in(uuid)
  from public, anon;
grant execute on function private.dm_key(uuid, uuid), private.dm_partner(text), private.dm_partner_in(uuid)
  to authenticated;

-- --------------------------------------------------------------------------
-- Policies and grants
-- --------------------------------------------------------------------------
-- One insert policy per table (two permissive ones would both run on every insert): C1's rules
-- for channels, unchanged, or a direct message.
drop policy "Active people create channels" on public.channels;
drop policy "Active people join and add as the channel allows" on public.channel_members;

-- "Create a channel", or "Start a direct message with any active person": a `dm` I create, whose
-- key names me and another active person.
create policy "Active people create channels and start direct messages"
  on public.channels for insert
  to authenticated
  with check (
    (select private.is_active())
    and created_by = (select auth.uid())
    and archived_at is null
    and (
      kind in ('public', 'private')
      or (kind = 'dm' and private.is_active_person(private.dm_partner(dm_key)))
    )
  );

-- "Join", "Add a person to a public channel", "Add a person to a private channel" (C1); or the
-- two people of a direct message whose key names me: only me or the other person named. A third
-- person, or anyone a second time, is refused (the key, the primary key).
create policy "Active people join, add, and start direct messages"
  on public.channel_members for insert
  to authenticated
  with check (
    (select private.is_active())
    and private.is_active_person(user_id)
    and (
      (
        private.channel_kind(channel_id) in ('public', 'private')
        and not private.is_archived(channel_id)
        and (
          (user_id = (select auth.uid()) and private.channel_kind(channel_id) = 'public')
          or (private.channel_kind(channel_id) = 'public' and private.is_member(channel_id))
          or private.is_channel_admin(channel_id)
        )
      )
      or (
        private.channel_kind(channel_id) = 'dm'
        and private.dm_partner_in(channel_id) is not null
        and (user_id = (select auth.uid()) or user_id = private.dm_partner_in(channel_id))
      )
    )
  );

grant insert (dm_key) on table public.channels to authenticated;

-- A direct message notifies of every message ("all"); a channel starts on "mentions".
create function private.dm_member_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select kind from public.channels where id = new.channel_id) = 'dm' then
    new.notify := 'all';
    new.role := 'member';
  end if;
  return new;
end;
$$;

create trigger channel_members_dm_defaults
  before insert on public.channel_members
  for each row execute function private.dm_member_defaults();

revoke execute on function private.dm_member_defaults() from public, anon, authenticated;

-- --------------------------------------------------------------------------
-- open_dm()
-- --------------------------------------------------------------------------
-- The direct message with a person, created with both of us if there is none. Run as the caller.
-- Two people opening it at the same moment get the same one: the unique key decides.
create function public.open_dm(p_user_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_key text;
  v_id uuid;
  v_inserted integer;
begin
  if v_me is null or not (select private.is_active()) then
    raise exception 'only active people start direct messages' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = v_me then
    raise exception 'a direct message is with someone else' using errcode = '22023', hint = 'self';
  end if;

  v_key := private.dm_key(v_me, p_user_id);
  -- Mine already (read through the policies: I am in it). A removed person's stays reachable.
  select id into v_id from public.channels where dm_key = v_key;
  if v_id is not null then
    return v_id;
  end if;

  if not private.is_active_person(p_user_id) then
    raise exception 'that person cannot receive messages' using errcode = '22023', hint = 'not_active';
  end if;

  -- No RETURNING, and no conflict target: either makes Postgres check the new row against the
  -- read rule (naming `(dm_key)` counts as reading it), before I am a member (C1). The id is new,
  -- so the only conflict there can be is the key.
  v_id := gen_random_uuid();
  insert into public.channels (id, kind, dm_key) values (v_id, 'dm', v_key)
    on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    -- The other person opened it at the same moment; their transaction has committed.
    select id into v_id from public.channels where dm_key = v_key;
    return v_id;
  end if;

  insert into public.channel_members (channel_id, user_id) values (v_id, v_me), (v_id, p_user_id);
  return v_id;
end;
$$;

revoke execute on function public.open_dm(uuid) from public, anon;
grant execute on function public.open_dm(uuid) to authenticated;
