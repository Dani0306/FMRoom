-- O3: notification level and muting.
--
-- Changing the level needs nothing new: C1 granted `update (notify)` on channel_members, its
-- update policy opens my own row, and private.guard_member_change() refuses anyone changing
-- another person's level, a channel admin or a company admin included.
--
-- What is new: my other devices learn the change live. `notify_changed` goes to `user:<me>`
-- only, the topic only I may receive; nobody else (the channel included) hears about it.
-- Sent as the owner, because realtime.send() turns any failure into a warning (O1, read_changed).

create function private.announce_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(
    jsonb_build_object('channel_id', new.channel_id, 'notify', new.notify),
    'notify_changed', 'user:' || new.user_id::text, true
  );
  return null;
end;
$$;

revoke execute on function private.announce_notify() from public, anon, authenticated;

create trigger channel_members_announce_notify
  after update of notify on public.channel_members
  for each row
  when (old.notify is distinct from new.notify)
  execute function private.announce_notify();
