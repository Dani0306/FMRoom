-- M4: edit and delete. M1 already decides who edits and deletes (this policy, the column grants
-- and the guard trigger); an archived channel is read-only (C5), so nobody edits or deletes in
-- one either. The policy is replaced with the same rule plus "not archived".

drop policy "Authors and channel admins change messages" on public.messages;

create policy "Authors edit; authors and channel admins delete; never when archived"
  on public.messages for update
  to authenticated
  using (
    (select private.is_active())
    and private.is_member(channel_id)
    and not private.is_archived(channel_id)
    and (author_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  )
  with check (
    (select private.is_active())
    and private.is_member(channel_id)
    and not private.is_archived(channel_id)
    and (author_id = (select auth.uid()) or private.is_channel_admin(channel_id))
  );
