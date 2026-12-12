# 038 — Task notices in the conversation

## Goal

Every change to a task leaves a quiet line in its conversation, so there is a record of who did what: "Beto marcó «Master final» como Hecha". The line is written by the database. It is never counted as unread, never pushed, and nobody can edit or delete it.

## Feature

New feature **O7 — Task notices** (owner's request, 2026-12-11). It is added to `CLAUDE.md` after O6 and taken off "system messages" in Later (joins stay there).

**Done when:**
- A task created, moved to In progress, moved to Done, given to someone else, given a new date, and deleted in one browser leaves six notices in the second browser's open conversation within a second. Each notice names who did it and what changed, in the reader's language.
- The second browser's sidebar count does not move, and no push is sent.
- A reload shows the notices in place, between the messages.
- A person's own request to edit, delete, reply to or insert a notice is refused.

## Owner's answers (2026-12-11)

- **Which changes leave a notice:** created, status changed (Por hacer, En curso, Hecha), owner changed, due date changed, deleted. A title edit leaves none.
- **Unread and push:** notices stay quiet. They are shown in the conversation, never counted as unread, never sent as a push, and they do not move the conversation up the sidebar. Being given a task still pushes to its owner, as in O6.

## Docs read

- Postgres: `clock_timestamp()` against `now()`; trigger order and `AFTER DELETE` during an `ON DELETE CASCADE`. In a cascade the parent row is already gone from the trigger's view.
- No Supabase API changes: everything is in Postgres, plus the existing `message_created` broadcast.

## Code inspected

- **`20261209143648_messages.sql`:** the column grants (select, insert and update by column), `guard_message_change()`, `touch_channel()` (last activity), and the deferred `message_created` announcement.
- **`20261209190811_mentions.sql`:** the latest `message_json()` and `my_channels()`, including the unread and preview subqueries.
- **`20261209213745_push.sql`:** `push_audience()`, which every message's push goes through.
- **`20261209174235_attachments_json_nulls.sql`:** the latest `send_message()` (its reply check).
- **`20261210042226_tasks.sql`:** `stamp_task()`, `announce_task()`, and the task push path, which stays as is.
- **Web:**
  - `features/messages/api.ts` (the `Message` type), `group.ts` (`toListItems`: runs, "Nuevos"), `MessageRow.tsx` and `MessageList.tsx`.
  - The long press and the "…" menu, which find rows by `data-message-id`.
  - `features/channels/queries.ts` `noteMessage()` (live preview and unread count).
  - `lib/format.ts` (`taskStatusLabel`, due date formatting), and `CACHE_VERSION` v4 in `lib/query.ts`.

## Decisions and assumptions

1. **A notice is a message of a new kind, not a separate table.** It needs to sit at its place in the conversation's time order, load in the same page request (budget 8), arrive through the same `message_created` event, and page with the same `(created_at, id)` keyset.
2. **New fixed set `message_kind` with the values `text` and `task`.** It becomes `messages.kind`, default `text`, so every existing message is `text`.
3. **New column `messages.task_event`, a jsonb object that is filled exactly when the kind is `task`** (checked by a constraint). It holds:
   - `{ task_id, action, title, status, owner_id, due_date }`, a snapshot taken when the change happened.
   - `action` is one of `created`, `status`, `owner`, `due` or `deleted`. Because it is a snapshot, a deleted task's notice still names it.
   - A check constraint lists the five actions.
4. **Written by an `AFTER INSERT OR UPDATE OR DELETE` trigger on `tasks`,** `private.write_task_notice()`, `security definer`, doing that one insert:
   - The author is `auth.uid()` (the person who acted). The body is `''`.
   - It writes nothing when `auth.uid()` is null (a cascade from deleting a profile, or the owner's SQL), or when the channel no longer exists (a cascade from deleting a channel).
   - An edit that changes several things writes one notice each, in the order owner, due date, status. Each gets `created_at = clock_timestamp()`, so they read in that order.
5. **The browser can never write a notice:**
   - There is no insert or update grant on `kind` or `task_event`.
   - `guard_message_change()` refuses any API update of a notice (edit or delete, the author and admins included).
   - `send_message()` refuses a reply to a notice.
6. **Quiet:**
   - `touch_channel()` skips notices, so they never move the conversation up the sidebar.
   - `my_channels()` leaves them out of the unread count and the preview.
   - `push_audience()` leaves them out.
   - Search needs no change, because a notice's body is empty and has no words.
7. **Readable as any message.** `kind` and `task_event` get a select grant, which `channel_messages()` needs anyway: it passes whole rows, and a whole-row reference checks select on every column. `message_json()` carries both fields.
8. **The client draws a notice in the reader's language,** with the actor's and owner's names from the directory and the date formatted by `lib/format.ts`. It is a single centred line with a small icon and the time.
   - A notice is never part of a run.
   - It never gets the "…" menu or a long press: no `data-message-id` actions.
   - It never takes "Nuevos", and it never touches the sidebar in `noteMessage()`.
9. **Cache version v5,** because the cached message shape gains `kind`.
10. **Assumed:** a task created in an already archived conversation is impossible (O6), so notices never appear in one.
11. **Assumed:** the notice line is plain text. Pressing it does nothing in this task (opening the task from it could come later).

## What this task teaches

- **Postgres, one table for two kinds of row.** A `kind` column plus a check constraint ("`task_event` is filled exactly when the kind is `task`") keeps one ordered stream, with one index and one keyset page. A second `task_events` table would have to be merged in the browser, and paging two streams by time correctly is hard. In MongoDB this would be a polymorphic document in one collection, but here the constraint enforces each kind's shape.
- **Row-level security, rows nobody may write.** The rule is enforced by column grants, which nobody holds for `kind` and `task_event`. The trigger that writes notices is `security definer` in `private`, because it writes as the database, not as the person. That is the same pattern as the `realtime.send()` triggers. Loosening the insert policy instead would let any member forge a notice.
- **Triggers and cascades.** An `AFTER DELETE` trigger also runs when a channel's deletion cascades to its tasks. Inserting a notice into the vanishing channel would then fail the whole delete, so the trigger checks the channel still exists.

## Files to touch

- `CLAUDE.md`, changed first:
  - The data model: the `messages` row, the new fixed set `message_kind`, and `kind` and `task_event` in the message JSON.
  - A line under "Who can do what".
  - Feature O7, and the Later list.
- `supabase/migrations/<new>_task_notices.sql`: the type, the columns, the constraints, the grants, and the trigger on `tasks`. It also replaces `guard_message_change()`, `touch_channel()`, `send_message()`, `message_json()`, `my_channels()` and `push_audience()`, each with only the notice change.
- `supabase/tests/database/task_notices.test.sql`: new.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/messages/api.ts`: `Message` gains `kind` and `task_event`; `TaskEvent` type.
- `web/src/features/messages/group.ts`: a notice is its own item kind, outside runs and "Nuevos"; `group.test.ts`.
- `web/src/features/messages/components/TaskNotice.tsx`: new, presentational.
- `web/src/features/messages/components/MessageList.tsx`: draws it.
- `web/src/features/messages/queries.ts`: the live handler skips `noteMessage()` for notices.
- `web/src/features/channels/queries.ts`: `noteMessage()` ignores a notice, as a guard.
- `web/src/lib/format.ts`: `taskNoticeText()` and its test.
- `web/src/lib/i18n/es.ts`, `en.ts`: the notice phrases.
- `web/src/lib/query.ts`: `CACHE_VERSION` v5.
- `web/src/routes/design-system.tsx` and `Showcase.tsx`: a notice row.
- `web/e2e/task-notices.spec.ts`: new.
- `AGENTS.md` §11: the lessons.

## Data model changes

**`messages`** gains two columns:
- `kind`, of type `message_kind` (`text`, `task`), not null, default `text`.
- `task_event` (jsonb). The check constraint `messages_task_event_by_kind` requires it to be filled exactly when the kind is `task`, with one of the five actions. A further check requires a notice's body to be `''`.

**Grants:** select on `kind` and `task_event` for `authenticated`. No insert or update.

**Functions** (bodies replaced, same signatures and grants):
- `message_json()`: adds `kind` and `task_event`.
- `my_channels()`: unread count and preview for `kind = 'text'` only.
- `push_audience()`: `kind = 'text'` only.
- `send_message()`: the reply target must be `kind = 'text'`.
- `guard_message_change()`: no API change to a notice.
- `touch_channel()`: skips notices.
- New: `private.write_task_notice()` and its trigger `tasks_write_notice`.

**`CLAUDE.md` lines changed:**
- The `messages` row of the tables.
- `message_kind` added to Fixed sets.
- The message JSON example gains `"kind": "text", "task_event": null`.
- A sentence under "Who can do what": "Task notices are written by the database; nobody edits, deletes or answers one".

## Requirements

1. Update `CLAUDE.md` (data model, O7, Later) before the migration.
2. Create the migration with `supabase migration new task_notices < /dev/null`.
3. Add the type, the columns, the two constraints and the select grant. Existing rows get `text`.
4. Write `private.write_task_notice()` as described in decision 4:
   - On `INSERT`, a `created` notice.
   - On `UPDATE`, one notice for each of owner, due date and status that changed, in that order.
   - On `DELETE`, a `deleted` notice when the channel still exists.
   - Never when `auth.uid()` is null.
   - Revoke `execute` from `public` and `anon`.
5. Replace the six functions, changing only what decision 6 and the data model say.
6. Write pgTAP tests in `task_notices.test.sql`, each case acting as a seeded person:
   - Each action writes exactly one notice, with the right actor, action and snapshot.
   - An edit of owner and status writes two, owner first.
   - A title edit writes none.
   - A delete keeps the title.
   - A channel delete and a profile delete still succeed and write nothing.
   - A notice is not in `unread_count`, not the preview, does not change `last_message_at`, and has no push audience.
   - A member, the author and a channel admin are each refused an edit and a delete. A reply is refused, and an insert with `kind` is refused (`42501`).
   - A non-member reads no notice. `message_created` carries `kind` and `task_event`.
7. Run `supabase db reset`, `supabase test db` and `supabase db advisors`, then `npm run types`.
8. On the web side:
   - Add the types.
   - Add `taskNoticeText(event, actorName, ownerName, locale)` in `lib/format.ts`, built from the dictionaries:
     - `created`: "{actor} creó la tarea «{title}» para {owner}".
     - `status`: "{actor} marcó «{title}» como {status}".
     - `owner`: "{actor} le asignó «{title}» a {owner}".
     - `due`: "{actor} cambió la fecha de «{title}» a {date}", or "{actor} quitó la fecha de «{title}»" when the date was removed.
     - `deleted`: "{actor} eliminó la tarea «{title}»".
     - Each phrase also in English. A removed person's name is shown as in messages.
   - Add the `TaskNotice` row: an icon (`ListChecks`), the text in `text-muted`, the time, centred. Its height comes from its text alone, so nothing shifts.
   - `toListItems`: a notice is `{ kind: 'notice' }`. It ends the run before it, so the next message starts a run, and it is never "Nuevos".
   - The live handler and `noteMessage()` skip notices.
   - Bump `CACHE_VERSION` to v5.
9. Add a notice row to the design system page.
10. Write `e2e/task-notices.spec.ts` with fresh people and a fresh channel, in two browsers:
    - **The Done when:** six notices, each text checked in Spanish. The second browser's unread count stays 0, and a reload keeps them in order.
    - One edit with two changes shows two notices.
    - Through the API as the actor: a PATCH of the notice's body and of its `deleted_at` changes nothing or answers 403, a reply to it is refused, and a POST with `kind` answers 403.
    - In English, one notice's text.
    - At 360 and 1280 px in both themes, a 200-character title wraps inside the row.
11. Run the budgets project: budget 7 at 0, budget 9 with no long task, with notices among the messages (add a few to the seed of `messages.build.spec.ts`).
12. Add the lessons to `AGENTS.md` §11, tick O7 and write the log line.

## Safety notes

- Local stack only. The migration must be pushed to the cloud by the owner (`supabase db push --remote`) before this is deployed, together with 036 and 037, which are also not yet in the cloud.
- A notice holds a task title, which is what people write: the same rule as message bodies applies, so it is never logged.

## Speed budgets affected

- **Budget 1:** the notice row and about ten Spanish phrases, roughly +0.5 kB. Measured with `npm run size`.
- **Budget 7:** a notice's height is its text, so nothing shifts. Measured by `messages.build.spec.ts`.
- **Budget 8:** unchanged. Notices come in the same page request.
- **Budget 9:** a lighter row than a message. Measured by `messages.build.spec.ts`.
- **`my_channels()`:** the unread subquery gains `kind = 'text'` on the same index range. Checked with `explain analyze` as Beto with 5,000 messages.

## Acceptance criteria

- O7's Done when.
- The shared checks: it works at 360 and 1280 px; every word is in both dictionaries; typecheck, lint, `npm test` and `npm run size` pass; and `supabase db reset` and `supabase test db` pass.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e`.
- `explain analyze` of `my_channels()` as Beto.

## Manual test steps

1. Run `supabase db reset`, then `cd web && npm run dev`. Open http://localhost:5173 as `ana` in one browser and `beto` in a private window (password `fmroom-local`).
2. Both open `general`. Ana opens the channel's Tareas, creates "Prueba" for Beto with today's date: both conversations show "Ana creó la tarea «Prueba» para Beto".
3. Beto moves it to En curso, then to Hecha: two lines in Ana's conversation. Her sidebar count for general does not change.
4. Ana edits it, giving it to Caro with tomorrow's date: two lines, the owner first.
5. Ana deletes it: "Ana eliminó la tarea «Prueba»". Reload both: the lines are still there, between the messages.
6. Hover or long-press a notice: no actions menu.
