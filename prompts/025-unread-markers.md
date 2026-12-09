# 025 — Unread markers

## Goal

What I have not read is visible and follows me across devices:

- **The sidebar:** a channel or direct message with unread messages is bold with a count.
- **The app icon** shows the total where the device allows it.
- **Opening a conversation** shows a "Nuevos" line above the first message I had not read. The conversation is marked read once its newest message has been on screen.
- **My other sessions** learn it at once, and a reload keeps the counts.

## Feature

**O1 — Unread markers** (`mark_read()`). Done when:

- a message from the second browser raises the count in the first within a second;
- opening the channel clears it in both of that person's sessions;
- a reload keeps the counts.

## Docs read

- **MDN, the Badging API:**
  - `navigator.setAppBadge(count)` and `navigator.clearAppBadge()`;
  - available to an installed app in Chrome and Edge on desktop, and on an iPhone to a Home Screen app (iOS 16.4+, with notification permission, O4);
  - absent elsewhere, so it is feature-detected and never assumed.
- **What exists already:**
  - `channel_members.last_read_at` (set to the join time, so history is never "unread");
  - `my_channels()` returns `unread_count` (0 until now) and `last_read_at`, so a new body needs no new columns (AGENTS.md: a function's columns change only by dropping it);
  - D1's `NavItem` shows unread in bold with a neutral count (99 and over read "99+"), and the words `nav.unread.one` / `nav.unread.other` exist;
  - the page index `(channel_id, created_at desc, id desc)`.

## Code inspected

- **`private.guard_member_change()`:** only an admin changes roles, only the person changes their notifications. Nothing yet says who changes `last_read_at`, and it has no update grant.
- **`noteMessage()`:** updates the sidebar row's preview on `message_created`, without knowing who I am.
- **`MessageList`** knows whether its view is at the bottom (`atBottom`), and when a new message arrives.
- **The shell** joins `user:<me>` for `membership_changed` and `access_revoked`.

## Decisions and assumptions

### The database

**What is unread:** messages of the channel after my `last_read_at` that I did not write and that are not deleted.
- Counted in `my_channels()` with one range of the page index per channel, stopping at 100: the sidebar says "99+" beyond.
- The mention count stays 0 until O2.

**`mark_read(channel_id, through)`** replaces the data model's `mark_read(channel_id)`, run as the caller.
- It moves my `last_read_at` to the time of the newest message I have seen (`through`, the server's own time on it), never backwards and never past the database's clock.
- Rejected: the spec's "set it to now". A message stored a moment before the call, but not yet on my screen, would count as read and never show as new.
- Its row in the data model changes first.

**Who changes `last_read_at`:** only the person, through `mark_read()`. There is an update grant for it, and the guard trigger refuses it on someone else's row, as it does for notifications.

**Across devices:** a trigger sends `read_changed` (`{ channel_id, last_read_at }`) on `user:<id>` when `last_read_at` moves. The topics table gains the event. Only that person's sessions receive it, through the existing topic policy.

### The app

**Live counts:**
- `message_created` raises the row's count when the message is someone else's and newer than my `last_read_at`, with no request.
- `read_changed` from another session writes its `last_read_at` into the row, and clears the count when it covers the newest message (otherwise it asks `my_channels()` once).
- A reconnect asks `my_channels()` again, as already.

**Reading:**
- `MessageList` tells the page when the newest message is on screen (the view at the bottom) and the tab is visible.
- If that message is newer than my `last_read_at`, the page writes the read state into the cache at once (count 0) and calls `mark_read()` with that message's time.
- Once per newest message: a burst of arrivals marks once.

**"Nuevos":**
- A line with that word above the first message newer than my `last_read_at` as it was when I opened the conversation.
- It stays while I am there, so what was new stays findable, and is gone the next time.
- Never above my own messages.
- The conversation still opens at its newest message.

**The app icon:** the total of the unread counts (channels I muted do not count; muting is O3), set and cleared as it changes, where `setAppBadge` exists.

**Budget 8:** opening a conversation still reads with one request. Marking it read is one write, made only when something was unread.

## What this task teaches

- **Postgres (1): counting without counting everything.**
  - The unread count is a range of the page index from my `last_read_at`, stopped at 100 with a `limit`.
  - A `count(*)` over the whole history would grow with every message ever written.
  - In MongoDB terms, a `countDocuments` with a `limit`, on an index that starts with the channel.
- **Realtime (3): one person, many devices.** The `user:<id>` topic is how a write on one device reaches the others without polling. The refetch on reconnect is what makes it correct when an event is missed.
- **A read marker in the browser's own time is a trap:** a phone's clock can be minutes off (AGENTS.md). `through` is the server's time of the message seen, clamped to the server's clock.

## Files to touch

- **`CLAUDE.md`:**
  - the functions table (`mark_read(channel_id, through)`; `my_channels()`'s unread count);
  - the topics table (`read_changed`);
  - the box and the log.
- `supabase/migrations/<new>_unread.sql`: `my_channels()`'s body, `mark_read()`, the guard, the grant, the trigger.
- `supabase/tests/database/unread.test.sql` (new).
- `web/src/lib/database.types.ts`.
- `web/src/features/channels/`:
  - `queries.ts`: `noteMessage` with my id; `read_changed`;
  - `api-writes.ts` or `api.ts`: `markRead`;
  - `sidebar.ts`: the badge total;
  - tests.
- `web/src/features/messages/`:
  - `queries.ts`: the topics pass my id;
  - `group.ts`: the "Nuevos" item;
  - `components/MessageList.tsx`: the line, and "newest on screen".
- `web/src/routes/_app.tsx` (the badge, `read_changed`) and `routes/_app.c.$channelId.tsx` (marking read).
- `web/src/lib/badge.ts` (new).
- `web/src/lib/i18n/es.ts`, `en.ts`: "Nuevos".
- `web/e2e/unread.spec.ts` (new).
- `AGENTS.md` §11.

## Data model changes

- **`mark_read(channel_id, through)`:** moves my `last_read_at` to `through`, clamped to the database's clock, never backwards. It replaces `mark_read(channel_id)`.
- **`my_channels()`:** `unread_count` filled (others' messages after my `last_read_at`, not deleted, at most 100). Same columns.
- **The topic `user:<user_id>`** gains `read_changed` (`{ channel_id, last_read_at }`).
- **Permissions:** an update grant on `channel_members.last_read_at`; the guard lets only the person change it.

## Requirements

1. **The migration,** as above.
2. **pgTAP:**
   - the count is others' messages after `last_read_at`, not mine, not deleted, and stops at 100;
   - `mark_read`:
     - moves forward only;
     - is clamped to now;
     - changes only my row;
     - is refused for a non-member, an invited or a removed person;
   - a direct `update` of someone else's `last_read_at` is refused;
   - `read_changed` goes to `user:<me>` only;
   - `anon` cannot run `mark_read`.
   - Plan as an ordinary person: `my_channels()` with 5,000 messages and unread counts.
3. **The app,** as above, with unit tests:
   - the count rules in `noteMessage` and `read_changed`;
   - the "Nuevos" item in `group.ts`;
   - the badge total;
   - `MessageList` reporting the newest on screen.
4. **Playwright** (fresh people and channels):
   - **The Done when:**
     - Ana in two sessions, looking at another channel; Beto writes twice;
     - Ana's row goes bold with 1, then 2, within a second, in both sessions;
     - a reload keeps 2;
     - opening it in one session clears it in both within a second;
     - a reload keeps 0.
   - "Nuevos" sits above the first of the two, and not above Ana's own messages.
   - The app icon's badge (`setAppBadge`, observed) follows the total.
   - My own messages never count.
   - Budget 8 unchanged: opening reads with one request.
5. **"Nuevos"** in both dictionaries.

## Safety notes

None beyond the usual. The read state is the person's own: no one else's sessions receive it.

## Speed budgets affected

- **1:** small (the line, the reporting, the badge). Measured.
- **7:** the "Nuevos" line is part of the list from the first paint of a conversation; it never appears later above content being read. Checked with budget 7's test.
- **8:** reads unchanged; one write when something was unread.
- **`my_channels()` stays one request,** and is checked in a plan.

## Acceptance criteria

- O1's Done when.
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`; a plan for `my_channels()`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`, twice, with the disk watched.
- One pass by hand, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana in Chrome, and in a Chrome guest window as a second session. Beto in Safari.
2. Ana (both windows): open `direccion`. Beto: write twice in `general`. Ana's `general` goes bold with 2 in both windows.
3. Reload one of Ana's windows: still 2.
4. Ana (first window): open `general`. "Nuevos" sits above Beto's first new message, and the count clears in both of Ana's windows.
