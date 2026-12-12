# 039 — Reactions

## Goal

People react to a message with one of eight emojis: 👍 ❤️ 😂 😮 😢 🙏 🔥 ✅. Each reaction shows under the message with its count, mine marked; pressing a chip adds or takes back mine. Reactions reach everyone in the conversation live, and come with the message, so no screen asks for them separately.

## Feature

New feature **M9 — Reactions** (owner's request, 2026-12-11), added after M8 and taken off Later.

**Done when:**
- A reaction added from a message's actions in one browser shows under the message in the second browser within a second, with its count. Pressing the same chip in the second browser makes it 2 in both; pressing it again takes it back to 1 in both.
- A reload shows the reactions with the page, and no request beyond the page.
- A deleted message loses its reactions.
- A non-member, or anyone in an archived conversation, cannot add one by request. Nobody can add or remove someone else's.

## Owner's answers (2026-12-11)

- **A fixed set of eight:** 👍 ❤️ 😂 😮 😢 🙏 🔥 ✅, in the message's actions. No emoji library, no picker.
- **Assumed** (not asked; it matches the quiet rule of 038): a reaction is never counted as unread, never sent as a push, and never moves the conversation up the sidebar.

## Docs read

- Postgres: enum labels are any text up to 63 bytes. Names are used here, not the emoji characters, so the code and the labels stay readable. A composite primary key works as the "only once" rule.
- Base UI Menu: items in a horizontal group are still reached with the arrow keys, one by one.
- No Supabase API changes: a table, policies, and one more event on the existing `channel:<id>` topic.

## Code inspected

- **`message_json()` (latest in 038):** where a message's `reactions` join it.
- **`can_write()`, `is_member()` and the messages policies:** reused by the reactions policies.
- **`private.announce_*` functions:** the pattern for a `security definer` broadcast trigger.
- **The `mentions` table (O2):** a table filled per message, read by members, with `channel_id` copied in for the policy.
- **Web:**
  - `features/messages/actions.ts` and `message-actions.tsx` (the one lazy menu), `components/ui/Menu.tsx` (items, choices, hints).
  - `MessageRow.tsx` (the row's bottom).
  - `features/messages/queries.ts` (the topic listeners, `applyMessage`), and `mutations.ts` (the optimistic `useChanges()` pattern that rolls back on a refusal).

## Decisions and assumptions

1. **New fixed set `reaction_emoji`,** with the values `thumbs_up`, `heart`, `laugh`, `wow`, `sad`, `pray`, `fire` and `check`. The emoji characters and their spoken names ("Me gusta", "Me encanta"…) live in the dictionaries and in one map in `lib/format.ts`.
2. **New table `reactions`** with the columns `message_id`, `channel_id`, `user_id`, `emoji` and `created_at`.
   - The primary key is `(message_id, user_id, emoji)`: one of each emoji per person per message, and several different emojis are allowed.
   - An index on `(channel_id)` serves the policy and the cascades.
   - It is deleted with its message's channel (`on delete cascade`), and with the person's profile.
3. **The browser sends only `message_id` and `emoji`:** insert is granted on those two columns. A before-insert trigger sets `channel_id` from the message, and `user_id` and `created_at` itself. It refuses a deleted message and a task notice (O7).
4. **Policies:**
   - Select: active, and a member of the conversation.
   - Insert: active, the row is mine, and `can_write(channel_id)`, so never in an archived conversation or a direct message with a removed person.
   - Delete: mine only, and where I may write.
   - No update.
5. **A deleted message's reactions are deleted with it:** a trigger on `messages` when `deleted_at` is set.
6. **`message_json()` carries `reactions`:** a list of `{ emoji, users }`, in the fixed set's order, `users` oldest first. Pages, sends and live events then draw reactions with no request (budget 8).
7. **Live: a new event `reaction_changed` on `channel:<id>`,** whose payload is `{ message_id, channel_id, reactions }`, the whole list for that message after the change. Applying it twice is harmless, and a missed one is corrected by the refetch on reconnect. It is sent by a `security definer` trigger function in `private`.
8. **In the browser:**
   - **The actions menu** gains a row of eight emoji buttons at its top, where I may write. It is a new `reactions` option of the design system's `Menu`, shown on `/design-system`. My own reactions are pressed (`aria-checked`), and pressing one adds it, or takes it back if it is mine.
   - **Under the message,** one chip per emoji in use: the emoji, the count, pressed when mine, and an accessible name such as "👍 Me gusta: Ana, Beto". Pressing a chip toggles mine. On a phone the chip is a 44 px target, as everywhere.
   - **Optimistic:** written into the conversation's cache at once, rolled back with a toast on a refusal. Reactions are not in the outbox, because a stale toggle replayed after a reload could undo a newer one (the same reason as edits, M4).
9. **Cache version v6.**
10. **Assumed:** seeing who reacted is through the chip's accessible name and a tooltip on hover or focus. A phone shows the count. A list of who reacted can come later.

## What this task teaches

- **Postgres, a composite primary key as a rule.** `(message_id, user_id, emoji)` makes "once per person per emoji" the database's guarantee, with no check before the insert, which is the race-free way to do it. In MongoDB this would be an array inside the message document with `$addToSet`. Here each row stands alone and row-level security can judge it.
- **Row-level security, letting the database fill what it can.** The browser names the message, and a trigger copies its channel, so the policy reads `channel_id` on the row itself instead of joining `messages` for every reaction. Sending `channel_id` from the browser would mean trusting it, so the policy would still have to check it against the message.
- **Realtime, sending state rather than a change.** `reaction_changed` carries the message's whole list. "Ana added 👍" would leave a missed or repeated event as a wrong count, while a whole list simply replaces what is there.

## Files to touch

- `CLAUDE.md`, changed first:
  - The data model: a `reactions` table, the new fixed set `reaction_emoji`, the message JSON's `reactions`, and the topic's `reaction_changed`.
  - Rows under "Who can do what".
  - Feature M9, and the Later list.
- `supabase/migrations/<new>_reactions.sql`: the type, the table, its triggers, policies, grants and the event. It also replaces `message_json()`, adding `reactions`.
- `supabase/tests/database/reactions.test.sql`: new.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/messages/api.ts`: the `Reaction` type, and `react()`/`unreact()`.
- `web/src/features/messages/reactions.ts`: new, the toggle as a pure function over a message's list; with `reactions.test.ts`.
- `web/src/features/messages/queries.ts`: the `reaction_changed` listener.
- `web/src/features/messages/mutations.ts`: `useReact()`, optimistic with rollback.
- `web/src/features/messages/components/Reactions.tsx`: new, presentational, the chips.
- `web/src/features/messages/components/MessageRow.tsx`: draws the chips.
- `web/src/features/messages/message-actions.tsx`: the emoji row.
- `web/src/routes/_app.c.$channelId.tsx`: wiring.
- `web/src/components/ui/Menu.tsx`: the `reactions` row.
- `web/src/features/design-system/Showcase.tsx`: the menu row and the chips.
- `web/src/lib/format.ts`: the emoji map.
- `web/src/lib/i18n/es.ts`, `en.ts`: the eight names and the labels.
- `web/src/lib/query.ts`: `CACHE_VERSION` v6.
- `web/e2e/reactions.spec.ts`: new.
- `AGENTS.md`: lessons.

## Data model changes

**`reactions`** (new):
- Columns: `message_id` (references `messages`), `channel_id` (references `channels`, `on delete cascade`), `user_id` (references `profiles`, `on delete cascade`), `emoji` (`reaction_emoji`), and `created_at` (the database's clock).
- Primary key `(message_id, user_id, emoji)`; index on `(channel_id)`.
- Row-level security on.
- Grants to `authenticated`: select; insert on `(message_id, emoji)`; delete.

**Fixed set `reaction_emoji`:** `thumbs_up`, `heart`, `laugh`, `wow`, `sad`, `pray`, `fire`, `check`.

**Functions and events:**
- `message_json()` gains `reactions: [{ emoji, users }]`.
- New event `reaction_changed` on `channel:<id>`, with payload `{ message_id, channel_id, reactions }`.

**"Who can do what"** gains a row: "React to a message, and take back my own reaction". It is open to members where they may write (a company admin only as a member) and closed to anyone not in the channel. Nobody takes back another person's reaction.

## Requirements

1. Update `CLAUDE.md` first: the data model, the topic table, who can do what, M9 and Later.
2. Create the migration with `supabase migration new reactions < /dev/null`.
3. Add the type, the table, the primary key and the index, then turn row-level security on.
4. Add the before-insert trigger `private.stamp_reaction()`, run as the caller:
   - It sets `channel_id` from the message, and `user_id = auth.uid()` when the request comes through the API.
   - It sets `created_at = now()`.
   - It refuses a deleted message or a task notice (`23514`).
   - When the message cannot be read, the policy refuses.
5. Add the three policies and the grants. Revoke `execute` on new functions from `public` and `anon`.
6. Add `private.clear_reactions()` (after a message's `deleted_at` is set, `security definer`), and `private.announce_reactions()` (after an insert or delete, `security definer`, sends `reaction_changed` with the whole list).
7. Replace `message_json()` so it carries `reactions`, built from one indexed lookup by `message_id`, which is the primary key's prefix.
8. Write pgTAP tests in `reactions.test.sql`, each acting as a seeded person (a company admin in and out of the conversation, a member, a non-member, invited, removed and anon):
   - React, react twice (refused by the key), and several emojis.
   - Take back mine, and fail to take back another's.
   - Refused: a non-member, archived, a direct message with a removed person, a deleted message, a notice, `user_id` or `channel_id` sent by the browser (`42501`).
   - A deleted message's reactions are gone, and `message_json()` lists them in order.
   - The event carries the whole list, and a non-member reads none.
9. Run `supabase db reset`, `supabase test db`, `supabase db advisors` and `npm run types`, then `explain analyze` of `channel_messages()` as Beto, with reactions on every message of a 5,000-message channel.
10. Web: the types, the map, the pure toggle (with tests: add, take back, a new emoji, the last one empties its chip), the listener, `useReact()`, the chips, the menu row and the wiring. Bump `CACHE_VERSION` to v6.
11. Write `e2e/reactions.spec.ts`, two browsers with fresh people:
    - The Done when, timed.
    - A reload's requests (budget 8).
    - A deleted message without its reactions.
    - A direct request by a non-member, and one taking back someone else's reaction.
    - An archived conversation offering no emoji row.
    - The keyboard: the menu's row with the arrows, Enter, then a chip with Enter.
    - At 360 and 1280 px in both themes: a message with all eight reactions wraps inside its row.
12. Run the budgets: 7 and 9 with reactions on some of the measured messages, and 5.
13. Write the lessons in `AGENTS.md`, tick M9 and add a log line.

## Safety notes

- Local stack only. The migration joins 036, 037 and 038 for the owner's `supabase db push --remote` before the next deploy.
- A reaction is someone's response to a message: it is never logged.

## Speed budgets affected

- **Budget 1:** the chips and the menu row are in the conversation's chunk, and the eight names are in the Spanish dictionary, roughly +1 kB. Measured with `npm run size`.
- **Budget 7:** reactions arrive with the page, so nothing shifts on load. Measured by `messages.build.spec.ts`.
- **Budget 8:** no new request, since reactions come in the page and the live event.
- **Budget 9:** chips are small and stable, rows stay memoized, and a reaction re-renders one row. Measured by `messages.build.spec.ts`.
- **`channel_messages()`:** one more indexed lookup per message. Read in the plan.

## Acceptance criteria

- M9's Done when.
- The shared checks: it works at 360 and 1280 px; every word is in both dictionaries; typecheck, lint, `npm test` and `npm run size` pass; and `supabase db reset` and `supabase test db` pass.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- `explain analyze` of `channel_messages()` as Beto.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e`.

## Manual test steps

1. Run `supabase db reset`, then `cd web && npm run dev`. Open http://localhost:5173 as `ana` and, in a private window, as `beto` (password `fmroom-local`). Both open `general`.
2. Ana hovers a message, opens "…", and presses 👍: a chip "👍 1" appears under it in both windows.
3. Beto presses the chip: "👍 2" in both, and Beto's chip looks pressed. He presses it again: back to 1.
4. On a phone width (360 px), long-press a message: the emoji row is at the top of the actions.
5. Ana deletes the message: its chips go away in both windows.
