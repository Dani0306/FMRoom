# 042 — Membership notices in the conversation

## Goal

A quiet line in a channel whenever its membership changes:
- "Beto se unió al canal" (they joined).
- "Ana agregó a Caro al canal" (someone added them).
- "Ana sacó a Caro del canal" (someone removed them).
- "Caro salió del canal" (they left).
- "Caro ya no está en el canal" (removed from FMRoom).

Like O7's task notices, the line is written by the database, never unread, never pushed, and nobody edits or deletes it.

## Feature

New feature **C6 — Membership notices** (owner's request, 2026-12-11).

**Done when:**
- In two browsers, a join from Browse, an add from the panel, a removal from the panel and a leave each leave their line in the other browser's open conversation within a second, naming who.
- The count does not move, and no push is sent.
- A reload shows the lines in place.
- Nobody can write, edit or delete one by request.

## Owner's answer (2026-12-11)

- **Quiet, like task notices:** never unread, never pushed, never moving the channel up the sidebar.

## Docs read

- **037's lesson:** a new enum value needs its own migration before it can be used.
- **O7's pattern:** a message kind plus a snapshot column, written by a trigger.

## Code inspected

- **O7's migration:**
  - The `message_kind` set, `messages_task_event_by_kind`, and `write_task_notice()` (the channel-gone check, and `auth.uid()` null).
  - `touch_channel()`, `guard_message_change()`, `check_reply_target()`, and 039's `stamp_reaction()`, which each name `kind = 'task'`.
- **`channel_members` triggers:** `announce_membership()`, `remove_person()`'s `fmroom.removing_person` setting, `add_channel_creator()` (the creator's own row at creation), and `open_dm()` (a direct message's two rows).
- **Web:** `isNotice()`, `group.ts`, `TaskNotice.tsx`, `MessageList.tsx`, and `noteMessage()`'s quiet guard.

## Decisions and assumptions

1. **A new message kind `member`** (in its own migration), with a new column `messages.member_event`. It is a jsonb snapshot `{ action, user_id, actor_id }`, with the action one of `joined`, `added`, `removed` or `left`.
   - The check constraint becomes: each kind has exactly its own snapshot, and neither notice kind has a body or a reply.
   - `member_event` gets a select grant, which `channel_messages()` needs for whole rows; there is no write grant.
2. **Written by a trigger on `channel_members`,** `private.write_member_notice()`, `security definer`, after insert or delete.
   - **Insert:** `joined` when the caller is the member, else `added` by the caller.
   - **Delete:** `left` when the caller is the member, else `removed` by the caller.
   - **Removed from FMRoom** (`fmroom.removing_person` set, no caller): `removed` with no actor.
   - **Nothing is written** for a direct message; for the creator's own row when the channel is made (the channel and the row share the transaction's `now()`); when the channel is gone (a cascade); or with no caller and no removal under way (a profile's cascade, the owner's SQL).
   - The author is the actor, or the member when they acted themselves. Times come from `clock_timestamp()`, as in O7.
3. **Quiet in every place O7 listed.** Each place that said `kind = 'task'` now says `kind <> 'text'`, so any notice kind is covered: `touch_channel()`, `guard_message_change()`, `check_reply_target()`, `stamp_reaction()` and, in the browser, `noteMessage()`. `my_channels()` and `push_audience()` already count only `text`.
4. **The removed person no longer receives the channel's topic.** They see nothing of the line, and their conversation closes with C5's own message, as now.
5. **In the browser:**
   - `isNotice()` covers both kinds.
   - The notice row becomes a general `Notice` (the text and an icon): a list icon for tasks, and person-plus, person-minus, a door in and a door out for the four membership actions.
   - The text comes from the dictionaries, with names from the directory; a removed person reads "Antiguo miembro" as everywhere.
6. **Cache version v7.**
7. **Assumed (not asked):** no line for creating a channel, renaming it, its topic, switching public and private, or archiving. Those could follow the same path later.

## What this task teaches

- **Postgres, growing a kind safely.** The enum value is added alone, then the constraint is replaced in one statement within the next migration. Rows already stored are checked again by `add constraint`, so an old row that broke the new rule would fail the migration instead of slipping through. Every place that excluded `'task'` is changed to "not `'text'`", so the next kind is quiet by default instead of noisy by default.
- **Triggers, telling who acted.** `auth.uid()` against the row's `user_id` tells joined from added and left from removed. A transaction-local setting tells removal from FMRoom from a profile's cascade. The browser is never trusted to say which it was.

## Files to touch

- `CLAUDE.md`, changed first: the `messages` row (`member_event`), `message_kind`, C6.
- `supabase/migrations/<new>_member_kind.sql`: the enum value, alone.
- `supabase/migrations/<new>_membership_notices.sql`:
  - The column, the constraint and the grant.
  - The trigger.
  - The four functions changed to `kind <> 'text'`, and `message_json()` with `member_event`.
- `supabase/tests/database/membership_notices.test.sql`: new.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/messages/`: `api.ts` (`MemberEvent`, `isNotice`), `group.ts`, `components/Notice.tsx` (renamed from `TaskNotice.tsx`), `components/MessageList.tsx`, `queries.ts`.
- `web/src/features/channels/queries.ts`: `noteMessage()`.
- `web/src/lib/format.ts`: `memberNoticeKey()`.
- `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/src/lib/query.ts`: v7.
- The design system's showcase.
- `web/e2e/membership-notices.spec.ts`: new.
- `AGENTS.md`: lessons.

## Data model changes

- **`message_kind`** gains `member`.
- **`messages.member_event`:** jsonb, filled exactly when the kind is `member`.
- **Trigger** `channel_members_write_notice`.
- **Changed:** `touch_channel()`, `guard_message_change()`, `check_reply_target()`, `stamp_reaction()`, and `message_json()`.

## Requirements

1. Update `CLAUDE.md`.
2. Write the two migrations.
3. Add pgTAP tests:
   - joined, added, removed and left, each with its actor and author.
   - `remove_person()` writes `removed` with no actor.
   - No line for the creator at creation, for a direct message, for a channel delete, or for a profile's cascade.
   - Quiet: not unread, not the preview, no last activity, no push.
   - Refused: an edit, a delete, a reply and a reaction, plus an insert naming `kind` or `member_event`.
   - A non-member reads none.
   - O7's and M9's tests still pass.
4. Run `supabase db reset`, `supabase test db`, `supabase db advisors` and `npm run types`.
5. The web changes listed above.
6. Write `e2e/membership-notices.spec.ts`:
   - The Done when in two browsers, timed.
   - Requests refused.
   - A notice at 360 and 1280 px.
7. Run the shared checks, `npm run e2e` (twice, on a clean database) and the budgets.
8. Tick C6, write the log line and the lessons.

## Safety notes

- Local only. The migrations join 036–041 for the owner's `supabase db push --remote`.

## Speed budgets affected

- **Budget 1:** five phrases and four icons, about +0.4 kB.
- **Budgets 7 and 9:** a notice's height is its text alone, measured with notices among the messages.

## Acceptance criteria

- C6's Done when, plus the shared checks.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e`.

## Manual test steps

1. Run `supabase db reset`, then `npm run dev`. Sign in as `ana`, and as `caro` in a private window.
2. Caro joins `produccion` from Explorar: Ana's `produccion` shows "Caro se unió al canal".
3. Ana adds Beto from the panel: "Ana agregó a Beto al canal".
4. Ana removes Beto: "Ana sacó a Beto del canal". Caro leaves: "Caro salió del canal".
5. Ana's sidebar count for `produccion` never moved.
