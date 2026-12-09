# 026 — @mentions

## Goal

Mention someone and they know it:

- **The `@` list:** typing `@` in the composer opens a list of the conversation's members, filtered as I type, chosen with the keyboard or a press.
- **In a message,** a mention is a chip, and my own is highlighted.
- **Mentions are written by the database from the text,** redone on an edit. A name that is not a member of the conversation stays plain text.
- **The sidebar** shows my unread mentions apart from the unread count.

## Feature

**O2 — @mentions.** Done when:

- a mention made in one browser shows the mention count in the other;
- a hand-crafted request cannot create a mention row.

## Docs read

- **The data model:** `mentions` (`message_id`, `channel_id`, `user_id`) is written by the database from the body, never by the browser. The app holds a message's mentions as user ids.
- **Usernames (A1):** 3–20 characters of `a-z 0-9 . _`, lowercase, unique.
- **What exists:**
  - D1's `Mention` chip (anyone's in a quiet purple tint, mine in ember);
  - the sidebar's mention count (`NavItem`, ember) and its words (`nav.mentions.one` / `.other`);
  - `my_channels().mention_count`, which is 0 until now;
  - `message_json()`'s `mentions`, empty until now.
- **WAI-ARIA, the combobox pattern:** a field with `aria-autocomplete="list"`, `aria-controls` and `aria-activedescendant`, and a `listbox` of `option`s. The focus stays in the field while the arrows move through the list.

## Code inspected

- **The triggers on `messages`:**
  - `messages_guard_change` (before update) stamps edits and deletes;
  - `messages_announce_created` is deferred to commit;
  - `messages_announce_updated` runs after an update.
  - So mentions must be written before the message is announced: at insert (before commit), and before an edit's announcement.
- **`noteMessage()`** raises a row's unread count from the live event (O1).
- **The composer,** whose field's height is measured; `channelMembersQuery` (C5) gives a conversation's members in one request.
- **The rows** are memoized and take stable props (budget 9). Links are drawn from parts (`linkify`).

## Decisions and assumptions

### The database

**What a mention is:**
- `@` then a username, not preceded by a letter, digit or `.`, `_` or `@`, so an email address is never a mention;
- a trailing `.` is read as punctuation when the username without it matches;
- the person must be a member of the conversation and active;
- the author is never written as mentioning themselves.
- Anything else stays plain text.

**Written by the database, never the browser:**
- A trigger after a message is inserted writes its mention rows, before commit, so `message_created` carries them.
- A trigger before an edit or a delete (after the guard has stamped it) rewrites them from the new body; a deleted message has none.
- `mentions` grants `select` only, to its channel's active members. No insert, update or delete is granted to anyone signed in, so a hand-crafted request is refused (the Done when).

**`message_json()`** carries `mentions` (the user ids).

**`my_channels().mention_count`:** messages after my read marker, not deleted, mentioning me, up to 100.
- An index on `mentions (user_id, channel_id)` serves it.
- Same columns: the function body only.

### The app

**Live:** `message_created` raises the mention count when its mentions include me and it is newer than my read marker. Reading clears both counts, as O1's read does.

**The `@` list** (the composer):
- It opens when the text just before the caret is `@` and up to 20 username characters, at the start or after a space or punctuation.
- It shows the conversation's members, not me, matched on username or name from the start of a word, ignoring accents and capitals: at most 8, each with picture, name and `@username`.
- The members are one request the first time `@` is typed in a conversation (C5's query), cached after.
- The keys: ↑ ↓ move, Enter or Tab choose, Escape closes. A press chooses.
- Choosing puts `@username ` in place of what was typed.
- The list sits above the field, at its width, and is a lazy chunk loaded on the first `@`.
- In a direct message it lists the other person.

**Chips:**
- A row draws `@username` as a chip only when the message's mentions include that person (looked up through the cached directory).
- Mine is ember (`self`). Anything else stays the text it was.
- Links are untouched.

**The sidebar** already shows the mention count apart (ember); now it has numbers.

## What this task teaches

- **Row-level security (2) and triggers: data the browser can never write.**
  - Mentions drive notifications (O4), so they must not be forgeable.
  - The table grants no insert at all, and a `security definer` trigger in `private` writes the rows from the stored body.
  - Rejected: the browser sending a list of mentioned ids, which anyone could fill with every member.
  - In Express terms, it is a server-side derived field, never accepted from the request body.
- **Trigger order is part of correctness.**
  - Inserted mentions are written after the row and before commit, when `message_created` is sent.
  - An edit's are rewritten before `message_updated` is sent.
  - Postgres runs triggers of the same timing by name: the edit's mention trigger is a `before` trigger, so its order with the guard is explicit and needs no naming trick.

## Files to touch

- `CLAUDE.md`:
  - the `mentions` line (what a mention is);
  - `my_channels()` (the mention count);
  - "A message as the app holds it" (`mentions` are user ids);
  - the box and the log.
- `supabase/migrations/<new>_mentions.sql`: the table, its index, policy and grant; the two triggers; `message_json()`; `my_channels()`.
- `supabase/tests/database/mentions.test.sql` (new).
- `web/src/lib/database.types.ts`.
- `web/src/features/channels/queries.ts`: the live mention count.
- `web/src/features/messages/`:
  - `mentions.ts` (finding the `@` before the caret; splitting a body into text and mentions);
  - `components/MentionPicker.tsx` (lazy);
  - `components/Composer.tsx`;
  - `components/MessageRow.tsx`;
  - `components/MessageList.tsx`.
- `web/src/routes/_app.c.$channelId.tsx`: members for the list; username to id for chips.
- `web/src/lib/i18n/es.ts`, `en.ts`: the list's name and an empty line.
- Tests: Vitest for `mentions.ts`, the picker, the composer's keys and the chips; `web/e2e/mentions.spec.ts`.
- `AGENTS.md` §11.

## Data model changes

- **`mentions`:** a mention is `@username` of an active member of the conversation, not the author, not inside an email address; written and rewritten only by the database.
- **`my_channels()`:** `mention_count` filled (same columns).
- **`message_json()`:** `mentions` filled with user ids.
- **Permissions:** select for the channel's active members; nothing else.

## Requirements

1. **The migration,** as above. `public` is revoked on the new functions, and the trigger functions live in `private`, `security definer`, with `search_path = ''`.
2. **pgTAP:**
   - a mention of a member is written;
   - none for:
     - a non-member;
     - a removed person;
     - the author;
     - `ana@fmroom.test`;
     - an unknown name;
   - `@beto.` matches `beto`;
   - two mentions of one person are one row;
   - an edit rewrites them and a delete removes them;
   - `message_json()` carries them, and the deferred `message_created` event carries them;
   - `mention_count` counts mine after my read marker, up to 100;
   - an insert, update or delete of a mention by anyone signed in is refused;
   - a non-member reads none.
   - A plan: `my_channels()` with 5,000 messages and mentions.
3. **The app,** as above, with unit tests:
   - finding the `@` (start, after a space, not in an email, the query's characters);
   - splitting bodies (with links);
   - the picker (filter, keys, press);
   - chips (mine ember; a non-member stays text).
4. **Playwright** (fresh people and channels):
   - **The Done when:**
     - Ana types `@` and part of Beto's name, picks him with the keyboard and sends;
     - Beto, looking elsewhere, sees the conversation's mention count within a second;
     - opening it shows his name as an ember chip, and both counts clear;
     - a POST to `mentions` with Ana's token is refused.
   - A member's name typed whole, without the list, is a mention too; a non-member's stays text.
   - An edit taking the mention out removes the chip and the count, live.
   - Escape closes the list; a press chooses.
   - The list at 360 and 1280 in both themes.
   - Budget 9 re-run with mentions among the messages.
5. **Every new word in both dictionaries.**

## Safety notes

Mentions cannot be forged: nothing signed in may write them. The list shows only the conversation's members, which its members can already see.

## Speed budgets affected

- **1:** chips in rows, and finding the `@` in the composer, are first-screen; the list is lazy. Measured.
- **8:** the members' request happens only on the first `@` in a conversation, never on opening.
- **9:** rows with chips.

## Acceptance criteria

- O2's Done when.
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`; a plan for `my_channels()`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`, twice, with the disk watched.
- One direct request outside the app: inserting a mention with an ordinary person's token is refused.
- One pass by hand, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana and Beto in two browsers; Beto in `produccion`.
2. Ana in `general`: type `@be`, then ↓ and Enter (or press Beto). The field shows `@beto `. Add text and send.
3. Beto: `general` shows a mention count beside its unread count. Open it: his name is an ember chip.
4. Ana: type `@caro` in `produccion`, where Caro is not a member, and send. It stays plain text.
5. Ana edits her `general` message, taking `@beto` out. The chip goes in Beto's view.
