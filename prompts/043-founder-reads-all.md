# 043 — The first admin reads every channel

## Goal

The first company admin (A8's founder) reads every public and private channel they are not a member of, read-only:
- Messages, files, voice notes, tasks and the member list, live while open, and found by search.
- Nothing is writable there: no sending, reacting, editing tasks, unread counts or pushes.

Direct messages stay visible to their two people only.

## Feature

New feature **A9 — The founder reads every channel** (owner's request, 2026-12-12).

**Done when:**
- In two browsers, a private channel the founder is not in shows under "Otros canales" in the founder's sidebar. Opening it shows its messages, files and tasks, with "Solo lectura" instead of the composer, and a new message arrives live.
- The founder has no Responder, no reactions and no task changes there, and a direct request to send, react or create a task is refused.
- A direct message between two other people is still invisible to the founder, by the app and by request.
- Search finds a message from that channel.
- Anyone else's access is unchanged.

## Owner's answers (2026-12-12)

- **Channels only, never direct messages.**
- **A sidebar section, "Otros canales",** each row marked read-only.
- **No note** to the channel's members.
- **Everything readable, nothing writable:** messages, files, voice notes, tasks, members and search; no sending, reacting, task edits or notifications.

## What changes in the spec

"Who can do what" says a company admin "read[s] messages only where they are a member". This becomes: except the first company admin, who reads every public and private channel without being a member, read-only, but never a direct message.

## Code inspected

- **Every read rule:**
  - The select policies on `messages`, `attachments`, `mentions`, `tasks` and `reactions`.
  - `private.can_read_attachment()`, used by the storage read policy.
  - `private.is_member_of_topic()`, used by the Realtime receive policy.
  - Search's `private.matching_messages()` and `private.matching_files()`, which write the read rule out.
- **Write rules,** which stay as they are: they go through `private.can_write()` or the person's own row, and those require membership. That covers sending, reacting, tasks, `mark_read`, the focus note, and pushes, which `push_audience` limits to members.
- **Web:**
  - The sidebar (`my_channels()`), and the channel page's lookup ("Este canal no existe o no estás en él").
  - The read-only paths: archived channels, and C5's `channelRights`.
  - `useReportFocus`, `seenNewest`/`mark_read`, and the topic joins.

## Decisions and assumptions

1. **One helper, `private.can_read(channel)`:** a member, or the active founder for a public or private channel.
   - It replaces `is_member` in the six read rules above, plus the topic receive rule and search's two helpers.
   - `private.is_founder()` reads `profiles.founder` (A8).
   - `is_member` itself is unchanged, because writes depend on it.
2. **The other channels come from one new function, `other_channels()`,** run as the caller. For the founder it returns every public and private channel they are not in (archived ones included, as in `my_channels()`), with kind, name, topic, archive time, last activity and member count. For anyone else it returns nothing.
   - The sidebar asks for it only for the founder, so for the founder the sidebar is two requests.
   - Budget 8 gains that one stated exception. Everyone else is unchanged.
3. **The channel page** finds the channel in `my_channels()` first, then in `other_channels()`. A channel found only in the second is read-only:
   - The composer is replaced by a "Solo lectura" line.
   - The actions menu offers only "Copiar texto". Reaction chips show but don't toggle.
   - The task panel is read-only (O6's archived mode).
   - `mark_read` and the focus note are skipped, since both are member-only.
   - Its topic is joined while it is open (the receive rule allows the founder), so new messages arrive live.
4. **The member panel stays as it is for the founder:** as a company admin they can already manage a private channel's members, and add themselves (C1).
5. **Search** covers those channels through the policies; results name the channel from either list.
6. **Assumed:** the "Otros canales" rows show no unread counts. Read state belongs to members, and nothing is written.

## What this task teaches

- **Row-level security, widening reads without widening writes.** Each table has one policy per action. Changing only the `select` policies, through one helper, leaves every `insert`, `update` and `delete` exactly as it was. That is why "read-only" is a database guarantee and not a hidden button. The rejected path, making the founder a silent member of every channel, would have given them write access too, and every member list would show them.
- **Realtime authorization is also a read rule.** The receive policy on `realtime.messages` decides who may join `channel:<id>`. Letting the founder read a channel without letting them join its topic would leave them a page that never updates.

## Files to touch

- `CLAUDE.md`, changed first: who can do what, `other_channels()`, budget 8's note, A9.
- `supabase/migrations/<new>_founder_reads_all.sql`:
  - The helpers.
  - The six policies replaced, with `can_read_attachment()`, `is_member_of_topic()` and the two search helpers.
  - `other_channels()`.
- `supabase/tests/database/founder_reads.test.sql`: new.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/channels/`:
  - `api.ts` and `queries.ts`: `otherChannelsQuery`, only for the founder.
  - `components/Sidebar.tsx`: the section.
  - The channel lookup.
- `web/src/routes/_app.c.$channelId.tsx`: the read-only mode, the topic join, and skipping `mark_read` and the focus note.
- `web/src/routes/_app.tsx`: the founder's other channels.
- `web/src/lib/i18n/es.ts`, `en.ts`: "Otros canales", "Solo lectura".
- `web/e2e/founder-reads.spec.ts`: new.
- `AGENTS.md`: lessons.

## Data model changes

- **New helpers:** `private.is_founder()` and `private.can_read(uuid)`.
- **New function:** `public.other_channels()`.
- **Replaced read policies** on `messages`, `attachments`, `mentions`, `tasks` and `reactions`.
- **Replaced functions:** `private.can_read_attachment()`, `private.is_member_of_topic()`, `private.matching_messages()` and `private.matching_files()`.
- **No table changes.**

## Requirements

1. Update `CLAUDE.md`.
2. Write the migration.
3. Add pgTAP tests, acting as the founder:
   - In a private channel they are not in: they read messages, attachments, mentions, tasks and reactions, sign a file, receive the topic, and search finds them.
   - In that channel they are refused sending, reacting, creating or moving a task, `mark_read`, and the focus note.
   - They read nothing of a direct message between two others, and receive no DM topic.
   - `other_channels()` lists the channel and no direct message, and returns nothing for another company admin.
   - Members and non-members are unchanged.
4. Run `supabase db reset`, `supabase test db`, `supabase db advisors` and `npm run types`.
5. Make the web changes, in both languages.
6. Write `e2e/founder-reads.spec.ts` covering the Done when in two browsers, and the layout at 360 and 1280 px.
7. Run the shared checks, a full `npm run e2e` twice on a clean database, and the budgets.
8. Tick A9, write the log line and the lessons.

## Safety notes

- **Privacy:** this lets one person read private channels without their members being told (the owner's choice). Direct messages stay excluded.
- **Local only:** the owner pushes the migration and deploys.

## Speed budgets affected

- **Budget 8:** the founder's sidebar is two requests (the stated exception). Everyone else is unchanged.
- **Budget 1:** the section, the read-only line and two words, about +0.5 kB.

## Acceptance criteria

- A9's Done when, plus the shared checks.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e`.

## Manual test steps

1. Run `supabase db reset`, then `npm run dev`. Caro makes a private channel without Ana and writes in it.
2. Ana (the founder) sees it under "Otros canales" and opens it: messages are shown with "Solo lectura" below, and Caro's next message arrives live.
3. Ana has no reactions and no Responder there. Beto and Caro's direct message never appears to Ana.
