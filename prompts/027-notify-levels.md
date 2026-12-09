# 027 — Notification level and muting

## Goal

Each person chooses, per conversation, how much it asks of them:

- **From the conversation's header,** a bell opens three choices: Todos los mensajes, Solo menciones, Silenciado. Channels start on Solo menciones and direct messages on Todos los mensajes (already so in the database since C1 and M3).
- **A muted conversation** shows no count, its row goes quiet and carries a muted bell, and its mentions leave only a quiet dot (D1's `NavItem` already draws this). It is already left out of the icon badge (O1).
- **The choice follows the person:** stored in `channel_members.notify`, it reaches their other open devices live, and any device on its next open.
- **"Never notifies"** is enforced by O4's `send-push`, which reads this level. O3 stores it and shows it.

## Feature

**O3 — Notification level and muting.** Done when:

- each level changes what the sidebar shows as described;
- the choice is the same on a second device.

## Docs read

- **Base UI 1.9 menu (installed `node_modules/@base-ui/react/menu`):** `Menu.RadioGroup` (`value`, `onValueChange`) and `Menu.RadioItem` (`value`, `closeOnClick`) with `Menu.RadioItemIndicator`. The items are `menuitemradio`s with `aria-checked`, moved through with the arrows, chosen with Enter or Space. Before writing it, I will read the `.d.ts` for `closeOnClick`'s default and for how `onValueChange` is called.
- **The data model:** `channel_members.notify` (`all`, `mentions`, `none`; `mentions` at the start, `all` for a direct message).
- **The labels table** (`Todos los mensajes`, `Solo menciones`, `Silenciado` / `All messages`, `Mentions only`, `Muted`), which belong in `lib/format.ts` as `notifyLabel()`, as AGENTS.md §3 asks.
- **Supabase Realtime Broadcast:** as in O1's `read_changed`, a `security definer` function in `private` calls `realtime.send()` to the person's private `user:<id>` topic.

## Code inspected

- **Nothing new is needed in the database to change the level:**
  - the update grant on `channel_members (role, notify)` and the update policy (my own row) exist since C1;
  - `private.guard_member_change()` refuses anyone changing another person's `notify`, a channel admin or a company admin included (tested in `channels.test.sql`);
  - `my_channels()` returns `notify`.
- **What is announced today:** `channel_members_announce` speaks only on insert, delete and role changes. `channels.test.sql` (line 243) asserts that a level change sends no event at all. That assertion changes here: still nothing to the channel or to anyone else, now one event to the person.
- **The sidebar is already drawn for muting:**
  - `features/channels/sidebar.ts` sets `muted: notify === 'none'`;
  - `NavItem` draws a muted row without bold or a count, with `BellOff` ("Silenciado") and a quiet dot for mentions ("Tienes menciones");
  - `unreadTotal()` leaves muted conversations out of the icon badge.
- **`ChannelHeader`** is first-screen code (budget 1). The design system's `Menu` would bring Base UI's menu into the first screen, so the choices are a lazy chunk opened from code against the bell, as M4's message actions are (`Menu` with `open` and `anchor`).
- **`startChannelsLive()`** already listens on `user:<me>` for `membership_changed` and `read_changed`; `applyRead()` shows how an event patches the sidebar's cache.
- **`useChannelActions()`** (C5) shows how the channel writes report errors (`ChannelActionFailed`, kinds).

## Decisions and assumptions

- **The sidebar per level (asked in the panel, my recommendation first):**
  - Todos los mensajes and Solo menciones look the same in the sidebar: bold with the unread count, and the ember count when there are mentions (O1 and O2 as they are);
  - Silenciado drops the bold and the count, shows the muted bell, and leaves a quiet dot for mentions;
  - the difference between All and Mentions only is which messages send a push (O4).
  - The alternative, Slack's, gives a Mentions-only channel bold with no number, so a number would mean "for you". It would change what O1's Done when checked for every channel, since channels start on Mentions only.
- **A new event, `notify_changed`, on `user:<me>`,** payload `{ channel_id, notify }`, sent only when the level really changed. It patches the row in the other devices' caches with no request, as `read_changed` does. Rejected: sending `membership_changed`, which makes every device refetch the whole sidebar for one column.
- **The control:**
  - a bell `IconButton` in the header for channels and direct messages, never in an archived channel, which receives nothing;
  - its icon says the level: `Bell` for all, `AtSign` for mentions only, `BellOff` for muted;
  - its name reads it whole: "Notificaciones: Solo menciones".
- **The menu:**
  - a heading line ("Notificarme de"), then the three choices as radio items, the current one checked;
  - choosing closes the menu and returns the focus to the bell.
- **The write:**
  - an optimistic update of the row in the `my_channels` cache, then `update channel_members set notify … where channel_id = … and user_id = me`;
  - on a refusal or no connection: rolled back, with a toast ("No se pudieron cambiar las notificaciones.");
  - `networkMode: 'always'`, so it is not kept paused offline and replayed later over a newer choice (the reason M4 gave for edits).
- **The design system:**
  - `Menu` gains a choice group (`choices: { label, value, options, onChange }`), drawn with Base UI's radio items, its checked mark an icon plus `aria-checked`, never colour alone;
  - it is shown on `/design-system`.
- **Archived:** no bell. The sidebar already leaves archived channels out.
- **Assumption:** a muted conversation still counts its unread messages in the cache (the count is hidden, not lost), so unmuting shows the true count at once.

## What this task teaches

- **Realtime, an event for one person's devices.** Broadcasting `notify_changed` on `user:<me>` lets a second device learn a private preference in milliseconds, and nobody else hears it, because the topic's policy admits only that person. In Express you would hold a socket room per user and emit to it. The difference here is that the database is the one emitting, in the same transaction as the write. Rejected: relying only on the refetch on reconnect and focus, which is correct but leaves a second open screen wrong until it is touched.
- **Row-level security: a column only its owner may change.** "Only the person changes their notifications, an admin included" is not something a policy can say: a policy sees rows, not columns. C1 solved it with the column grant plus a guard trigger keyed on `auth.uid()`. This task adds refusal tests for each kind of caller over the API, and a direct request with Beto's token against Ana's row.
- **TanStack Query: optimistic and not replayed.** The level is written into the cache first and rolled back on failure. Unlike a message, it is not queued while offline, because a stale choice replayed later could overwrite a newer one made on another device.

## Files to touch

- `supabase/migrations/<new>_notify_levels.sql`: `private.announce_notify()` and the trigger `channel_members_announce_notify` (after update of `notify`, only when it changed).
- `supabase/tests/database/notify.test.sql` (new); `supabase/tests/database/channels.test.sql`: the "no event" assertion becomes "nothing on the channel's topic".
- `web/src/features/channels/api-writes.ts`: `setNotify(channelId, myId, level)`.
- `web/src/features/channels/mutations.ts`: `useSetNotify(channelId)`.
- `web/src/features/channels/queries.ts`: `applyNotify()`; listen for `notify_changed`.
- `web/src/features/channels/notify-menu.tsx` (new, lazy): the menu opened from the bell.
- `web/src/features/channels/components/ChannelHeader.tsx`: the bell.
- `web/src/routes/_app.c.$channelId.tsx`: wiring (open state, anchor, the lazy menu).
- `web/src/components/ui/Menu.tsx`, `web/src/routes/design-system.tsx`: the choice group.
- `web/src/lib/format.ts`: `notifyLabel()`.
- `web/src/lib/i18n/es.ts`, `en.ts`: the words.
- Tests: `queries` (`applyNotify`), `ChannelHeader`, `Menu` choices, `notifyLabel`, the mutation's rollback; `web/e2e/notify.spec.ts` (new).
- `CLAUDE.md` (data model: the `user:` topic's events), `AGENTS.md` §8 and §11.

## Data model changes

- **`CLAUDE.md` → Live topics, `user:<user_id>`:**
  - add `notify_changed` (I changed a conversation's notification level on one of my devices, O3);
  - its payload is the channel id and the new level.
- **No table or permission change:** `notify` and its rules exist since C1.

## Requirements

1. **Migration:** `private.announce_notify()` is `security definer`, `search_path = ''`, sends `{channel_id, notify}` as `notify_changed` to `user:<user_id>`, and has execute revoked from `public`, `anon` and `authenticated`. Its trigger runs after an update of `notify`, `when (old.notify is distinct from new.notify)`.
2. **pgTAP (`notify.test.sql`), each kind of person:**
   - a member sets each of the three levels on their own row;
   - a channel admin, a company admin and another member cannot change mine (`42501`);
   - an invited person and a removed person change nothing;
   - `anon` is refused;
   - a channel starts on `mentions` and a direct message on `all`;
   - `my_channels()` returns the new level;
   - the event: one `notify_changed` on `user:<me>` with the channel id and the level; none when it is set to the same level; none on the channel's topic or anyone else's; none for a role change.
3. **`setNotify()`** updates my own row only (`eq('channel_id')`, `eq('user_id', myId)`). It throws `ChannelActionFailed` with `network` or `refused`; an update that matches no row is `refused`.
4. **`useSetNotify(channelId)`:**
   - writes the level into the row of `['channels', 'mine']` at once and keeps the previous level;
   - rolls back and shows the toast on failure;
   - `networkMode: 'always'`;
   - pressing the current level sends nothing.
5. **Live:** `startChannelsLive()` handles `notify_changed` with `applyNotify(client, channelId, level)`, which patches that row only and ignores an unknown level or channel. The app's icon badge follows, since it is computed from the same cache.
6. **The header:** a bell `IconButton` (44 px, `focus-visible` ring) after the member count, before the gear:
   - for channels and direct messages, with the level's icon and the name "Notificaciones: {level}";
   - not in an archived channel;
   - at 360 px the header still fits: back, icon, name truncated, members, bell, gear.
7. **The menu** (lazy chunk, loaded on the first press):
   - opened against the bell;
   - the heading "Notificarme de", then three radio items with the current one checked;
   - arrows and Enter/Space work;
   - choosing closes it, the focus returns to the bell, and the bell's icon and name change at once.
8. **Design system:** `Menu`'s choice group, with the check an icon plus `aria-checked`, tokens only; shown on `/design-system` in both themes.
9. **Words in both dictionaries:**
   - `notify.all`, `notify.mentions`, `notify.none` (the labels table);
   - `notify.button` ("Notificaciones: {level}");
   - `notify.heading` ("Notificarme de" / "Notify me about");
   - `notify.failed` ("No se pudieron cambiar las notificaciones." / "Could not change the notifications.").
   - `notifyLabel()` in `lib/format.ts` is the one way to read a level's label.
10. **End-to-end (`e2e/notify.spec.ts`), fresh people and a fresh channel:**
    - **The Done when, with one person in two sessions:**
      - session A sets Silenciado, and session B's row goes quiet (no count, the muted bell) live, measured;
      - a message from someone else then raises no count in either session, and the app badge leaves it out;
      - a message mentioning them leaves only the quiet dot;
      - back to Todos los mensajes, the count shows (the true number);
      - Solo menciones shows the same as All;
      - a reload keeps the level.
    - A direct message starts on Todos los mensajes, and a channel on Solo menciones (the bell's name).
    - A direct request with another person's token to change my level changes nothing.
    - The keyboard: Enter opens the menu, the arrows move, Enter chooses, the focus is back on the bell.
    - A refused write rolls back with the toast (the request intercepted to fail).
    - The header and the menu fit at 360 and 1280 in both themes (screenshots).

## Safety notes

- No key, cloud, cost or data outside the local stack.
- The event carries only a channel id and a level, to its owner alone. Nothing about what people write is logged.

## Speed budgets affected

- **1:** the bell, its words and the `notify_changed` handler enter the first screen; the menu is a lazy chunk. Expected about +0.5 kB; `npm run size` reports it.
- **8:** opening a channel stays one request (the level comes from `my_channels()`); changing it is one request.
- **5, 6, 7 and 9:** not touched (the list is unchanged); the build budget tests run in the full e2e.

## Acceptance criteria

- O3's Done when: each level changes what the sidebar shows as described (all and mentions only: bold with counts; muted: no bold, no count, the muted bell, a quiet dot for mentions), and the choice is the same on a second device (live, and after a reload).
- The shared checks: 360 and 1280 px; every new string in both dictionaries; `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass; `supabase db reset` rebuilds from zero and `supabase test db` passes.

## Checks to run

- `supabase db reset`; `supabase test db`; `supabase db advisors`; `npm run types` then `npm run typecheck`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e` (twice, with the disk watched).
- A direct request with Beto's token to change Ana's level (refused), and with Ana's own token (changed).
- A pass by hand in two windows of one person and a second person.

## Manual test steps

1. `supabase db reset`, then `cd web && npm run dev`. Ana in two windows (A and B), Beto in a third.
2. A: open `general`. The bell reads "Notificaciones: Solo menciones". Press it and choose Silenciado. In B, `general`'s row goes quiet with a muted bell, without a reload.
3. Beto writes in `general`: no count for Ana in either window. Beto writes `@ana`: a quiet dot only.
4. A: choose Todos los mensajes. Both windows show `general` bold with its count.
5. Reload B: the level holds. Open the direct message with Beto: its bell reads "Todos los mensajes".
