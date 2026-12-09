# 017 — Messages in the database

## Goal

Messages exist in Postgres:

- who reads, sends, edits and deletes is decided by row-level security and one guard trigger;
- `send_message()` stores a given id once;
- each new message is announced on its channel's topic as one event, after it is committed.

All of it is proved in pgTAP and with two real clients, before any message screen is built.

## Feature

**M1 — Messages in the database.** Done when: "pgTAP proves who can read, send, edit and delete; the same `id` sent twice is stored once; and a script with two signed-in clients shows the second one receiving `message_created`, while a non-member is refused the topic."

## Docs read and checked

Nothing new from outside. Settled in this project before:

- **`realtime.send()`** runs with the caller's rights and turns any failure into a warning, so it is called by functions that run as their owner (A5).
- **The topic policy for `channel:<id>`** exists (C1): an active member receives it.
- **Deferred constraint triggers** run at commit and never inside a rolled-back pgTAP test unless forced with `set constraints all immediate` (C1).
- **`INSERT … RETURNING`** is checked against the read rule at once (C1). `send_message()` reads the row after inserting it instead.
- **`explain analyze` as an ordinary person** goes through `docker exec … psql` (C1).

## Code inspected

- **Helpers:**
  - `private.is_active()`, `is_member()`, `is_channel_admin()` (a channel admin, or a company admin outside direct messages), `is_archived()`, `channel_kind()`;
  - the `channel:` topic policy;
  - `my_channels()`, whose preview and author columns wait for M1.
- **The data model's permission rows for messages:**
  - read and send: members only, company admins only as members;
  - edit: own messages;
  - delete: own messages; a channel admin any message; a company admin any message where they are a member.
- **A direct message with a removed person:** "stays readable and can no longer be written to" (A6, checked in M3, enforced here).

## Decisions and assumptions

**`messages`.**

- **Columns:** `id` (made by the browser), `channel_id`, `author_id` (the sender; becomes empty if their profile is ever deleted), `body` (up to 4,000 characters), `reply_to_id` (a message in the same channel), `created_at`, `edited_at`, `deleted_at`.
- **Index:** `(channel_id, created_at desc, id desc)` for pages of 50 by key (M2).
- **`search`** is added by O5, with the search itself (accents removed, no stemming). Adding it now would mean choosing its rules twice.

**Reading.** An active member of the channel reads its messages, deleted ones included (their body is empty, and the app shows "Mensaje eliminado"). A company admin reads only where they are a member. Nobody else reads anything.

**Sending: `send_message(id, channel_id, body, reply_to_id default null, attachments default '[]')`**, run as the caller, so the policies apply.

- **It refuses:**
  - an empty or whitespace-only body (`22023`, hint `empty`);
  - attachments (`0A000`: they arrive in M6, which replaces this function's body with the same signature);
  - a reply to a message in another channel (hint `reply_elsewhere`).
- **It inserts with `on conflict (id) do nothing`, then reads the row back:**
  - the same id again from the same person in the same channel returns the stored message;
  - an id already used by someone else, or in another channel, is refused (`23505`, hint `id_taken`).
- **It returns the message as the app holds it:** the row, plus `attachments: []` and `mentions: []` until M6 and O2.

**The insert rule** (also what `send_message()` passes through). An active person, writing as themselves, in a channel they are a member of, that is not archived. In a direct message, the other person must be active: a direct message with a removed person can no longer be written to.

- The browser may also insert directly. The policies are the same, and the announcement does not depend on the path (below).

**Editing and deleting.** Column grants are `body` and `deleted_at` only, and a guard trigger decides who changes which, through the API:

- **Editing:** changing `body`, by its author only; `edited_at` takes the database's clock. Up to 4,000 characters, not empty.
- **Deleting:** setting `deleted_at`, by its author, a channel admin, or a company admin who is a member. The database sets `deleted_at` to its clock and empties `body`. M6 also removes the files. A deleted message cannot be edited or undeleted.
- **The update policy:** an active member, on their own messages or as an admin of the channel. Nobody hard-deletes a message (no `delete` grant).

**Announcing.**

- **`message_created`** on `channel:<id>` is sent by a deferred constraint trigger, so it fires at commit. In M6 the message's files are then already written, and the event carries the message with its files. A direct insert is announced the same way.
- **`message_updated`** (an edit or a delete) is sent right after the update. Both carry the full message.
- Both run as their owner in `private`.

**`channels.last_message_at`** is set by a trigger, as the owner, from the new message's `created_at`. It does not send `channel_changed`: the message event is the news.

**`my_channels()`** fills `last_message_preview` (the first 140 characters of the newest non-deleted message) and `last_message_author_id`. Same columns, so `create or replace`.

**Seed.** A few invented messages in `general` and `produccion`, so M2 has something to show.

## What this task teaches

- **Keyset pagination needs its index in the same order.**
  - `(channel_id, created_at desc, id desc)` lets "the 50 before this one" be a single index range scan, however deep you are. `offset 5000` would read and throw away 5,000 rows.
  - In MongoDB it is the same idea as a compound index used with a `$lt` on `(createdAt, _id)`.
  - The plan is read as an ordinary member with `explain analyze`, so the policy's cost shows too.
- **An event at commit, not at insert.**
  - A plain `AFTER INSERT` trigger would announce the message before its files exist (M6), and the other side would draw it without them.
  - A deferred constraint trigger runs once the whole transaction is ready, so the event carries everything, and a rolled-back send announces nothing.
- **A repeatable send.** The browser makes the id, and `on conflict (id) do nothing` turns a retry after a lost answer into "here is what you already sent" instead of a duplicate. It is the database half of M2's "goes out on Retry exactly once".
- **Column grants plus a guard trigger, again.** Row-level security decides which rows; the grant decides which columns at all; the trigger decides "only the author edits, admins only delete" and stamps the times.

## Files to touch

- **`CLAUDE.md`:** the `messages` row (`search` added in O5), `send_message()`'s rules, the events at commit, `my_channels()`'s preview; M1's box and log.
- **Database:**
  - `supabase/migrations/<new>_messages.sql`;
  - `supabase/tests/database/messages.test.sql`, and `my_channels.test.sql` (the preview);
  - `supabase/seed.sql` (a few messages);
  - `web/src/lib/database.types.ts`.
- **Tests:** `web/e2e/messages-db.spec.ts` (two clients, a non-member).
- **`AGENTS.md`:** lessons.

## Data model changes

- **`messages`:** as above. `search` arrives in O5.
- **`send_message()`:** its rules and return value as above; attachments refused until M6.
- **Events:** `message_created` sent at commit, `message_updated` right after an edit or a delete, both with the full message.
- **`my_channels()`:** preview and author filled.

## Requirements

1. Branch `feat/m1-messages-db` from C5; `CLAUDE.md`.
2. Migration (`supabase migration new messages < /dev/null`), seed, `supabase db reset`.
3. pgTAP, `messages.test.sql`, as each kind of person (company admin who is a member, company admin who is not, channel admin, author, another member, non-member, invited, removed, `anon`):
   - **Read:** members read; nobody else, a company admin outside the channel included.
   - **Send:**
     - a member sends, in a public, a private and a direct channel;
     - refused: a non-member, a company admin outside, invited and removed people, `anon`, an archived channel, a direct message with a removed person, an empty body, 4,001 characters, a reply from another channel, attachments.
   - **The same id:** stored once, returns the stored message; taken by someone else, refused.
   - **Edit:** the author edits and `edited_at` is set; others, admins included, cannot; a deleted message cannot be edited.
   - **Delete:**
     - the author deletes their own;
     - a channel admin deletes another's;
     - a company admin who is a member deletes another's;
     - a plain member cannot delete another's;
     - a company admin outside sees nothing to delete;
     - the body is emptied and the time stamped.
   - **No hard delete:** nobody, not even the author.
   - **`last_message_at`** follows the newest message.
   - **Events:** `message_created` at commit (forced with `set constraints all immediate`) with the body, `message_updated` on edit and on delete, and nothing for a rolled-back send.
   - **`my_channels()`:** the preview and its author, skipping a deleted newest message.
4. Advisors, types, and `explain analyze` of a 50-message page as an ordinary member, recorded.
5. Playwright (API, no screen): two signed-in clients. The second, a member, joins `channel:<id>` and receives `message_created` with the body within a second of the first's `send_message()`. A non-member's join is refused. Sending the same id twice returns the same message.
6. All checks (the app changes only in its generated types); docs, box, log, commits.

## Safety notes

- `send_message()` runs as the caller.
- The announcing and `last_message_at` triggers run as their owner, each doing one thing.
- No hard deletes.
- Seeded messages are invented.
- Local stack only.

## Speed budgets affected

None on screen yet. The index and the plan are what M2's budgets 5, 8 and 9 will stand on; the plan is recorded.

## Acceptance criteria

The Done when above, by pgTAP and the two-client test. The shared checks pass.

## Manual test steps

1. `supabase db reset`; `supabase test db`.
2. Studio → `messages`: the seeded messages in `general` and `produccion`.
3. In Studio's SQL editor, as the owner: `select public.send_message(...)` is refused without a signed-in person (no `auth.uid()`), which is the point: it acts only as the caller.
