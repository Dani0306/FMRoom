# FMRoom — project context

A private chat for the FMR team: channels, direct messages, voice notes, files and tasks, in one fast app that installs on a phone.

A single-page web app that installs like an app (a PWA), built with Vite and React on a Supabase backend. Only people FMR invites can open it.

**This file is the whole spec.** The feature list below is the plan: there are no separate plan documents. `AGENTS.md` is the operating manual (how to work, how the app is structured, what will trip you up).

**The order of priorities, when two of them pull apart:** 1. it is correct and private, 2. it is fast, 3. it is simple to use, 4. everything else.

---

## Who I am

Daniel Colorado — full stack developer in Medellín, Colombia (UTC−5). Software Engineering student at IUE (2022–2027). Working full time as a Back Office Agent at Third Way Health. Native Spanish, C1 English. Portfolio: danielcolorado.dev · GitHub: github.com/Dani0306

I am building FMRoom for FMR (Forest Media Récords), a team of about 50 people at most.

**Already fluent, don't explain these to me:** TypeScript, React, Next.js, Tailwind, Node, Express, MongoDB, Supabase, Vercel, Git, GitHub Actions, Vitest, Playwright, agentic development with Claude Code.

**What this project is teaching me (go slow and explain these):**

_Drafted from the stack below and the fluent list above. I know Supabase from smaller projects; the items here are the parts a chat leans on that those did not. Edit this list if it is wrong._

1. Postgres as the whole backend: schema design, constraints, indexes, keyset pagination, reading a query plan. Explain by comparison with MongoDB where it helps
2. Row-level security in depth: policies per action, helper functions, why a policy can loop on its own table, and testing it with pgTAP
3. Supabase Realtime: Broadcast against Postgres Changes, private topics and their authorization, and what to do after a reconnect
4. A cache that outlives the tab: TanStack Query persisted to IndexedDB, optimistic writes, sends that can be repeated safely
5. TanStack Router, coming from the Next.js App Router: file routes, lazy routes, preloading
6. Service workers and installable apps: precaching, the update cycle, Web Push with VAPID keys, and what an iPhone allows
7. Media in the browser: `MediaRecorder` and audio formats, resizing a picture before upload, resumable uploads
8. Postgres full-text search: `tsvector`, GIN indexes, accents, two languages in one column
9. Edge Functions on Deno, and how they differ from an Express route
10. Measuring speed instead of guessing: bundle budgets, Lighthouse, the Performance panel, throttled profiles

---

## Hard constraints

- **Private, invite-only.** There is no public sign-up and no page a stranger can use beyond the sign-in form. Every table has row-level security turned on and starts closed; a policy opens exactly what a role needs. The `anon` role is granted nothing.
- **Speed is a requirement, not a polish step.** The budgets in the next section are checks. A feature that breaks one is not done.
- **Nothing skippable on screen.** No landing page, no welcome tour, no marketing copy, no decorative illustrations, no footer. After sign-in the person lands in the last channel they had open.
- **Stack:** TypeScript, Vite, React, Tailwind and Supabase, as listed under Stack. Do not introduce another language, framework, service or dependency without telling me why it is needed.
- **One backend: Supabase.** No Node server of our own, no second database, no queue service.
- **Paid services:** Supabase (free plan while building; I approve the move to Pro) and one email sender for invitations and password recovery. Ask before anything else that can cost money.
- **Keys.** Only the publishable key goes in `web/`. The secret key lives in Edge Function secrets and nowhere else. Anything named `VITE_` is shipped to every browser.
- **What people write is private.** Never log a message body, a file name or a push payload, in the browser console, in an Edge Function or in a test snapshot from real data. No analytics and no third-party script, ever.
- **Production is not a test bench.** Tests run against the local Supabase stack. Once the first real FMR member is invited, no migration, script or manual SQL runs against the cloud project without my go-ahead.
- **Schema changes go through migration files** in `supabase/migrations/`. Nothing is changed by hand in the dashboard.
- **Two languages.** Every word the person reads exists in Spanish and English and comes from the dictionaries. Spanish is the default. Code, comments, commits and docs are in English.
- **Phones first.** Every screen is designed at 360 px wide before it is widened.
- **OS for development:** macOS (Apple Silicon), zsh, Homebrew. A path can contain spaces, so quote it in a shell command.
- No secrets in the repo. `.env.local` only, `.env.example` committed.

---

## Speed budgets

Measured on a production build (`npm run build` served with `npm run preview`), never on the dev server. "Throttled" means Chrome's Fast 4G with 4× CPU slowdown.

| # | What | Budget | How it is checked |
| --- | --- | --- | --- |
| 1 | JavaScript needed before the chat is usable: the entry and the channel page's chunk, with everything they import (gzip) | 220 kB | `npm run size` (size-limit, reading Vite's build manifest); fails the check when exceeded |
| 2 | CSS, gzip | 20 kB | `npm run size` |
| 3 | Repeat open, network off | last channel's messages on screen in under 0.5 s on the Mac, under 1 s throttled | Performance panel |
| 4 | First open, empty cache, throttled | sign-in page usable in under 2.5 s; Lighthouse mobile performance 90 or more on `/login` | Lighthouse |
| 5 | Switching to a channel seen before | its cached messages painted in under 100 ms; no spinner ever covers cached content | Performance panel |
| 6 | Sending a message | on screen in the next frame; confirmed by the server in about 300 ms on a normal connection | Performance panel, network tab |
| 7 | Layout shift in the message list | none when pictures, voice notes or older messages load | Layout Shift regions |
| 8 | Requests | the sidebar is one request; opening a channel is one request plus one for file addresses (the reads that bring it to the screen; writes made after it is shown, such as `mark_read()` and the focus note of O4, are not counted: decided 2026-12-09) | network tab |
| 9 | Scrolling back 500 messages | no task longer than 50 ms | Performance panel |

Budget 1 was confirmed at 220 kB on 2026-12-08, after S3 measured the shell at 162 kB (React 67, supabase-js 56, the router 29, the query cache 10). It only changes with my approval.

---

## Stack

Versions were looked up on npm on 2026-12-08. Install the current stable of each major named here, pin exact versions, commit the lockfile, and write the versions into the project log.

| Layer | Choice | Why |
| --- | --- | --- |
| App | Vite 8, React 19, TypeScript strict; a single-page app | Everything sits behind sign-in, so server rendering has nothing to offer and adds a server hop to each navigation. A static shell kept by the service worker opens from the device |
| Routing | TanStack Router (`@tanstack/react-router`), file routes | Typed routes, one lazy chunk per route, preload on hover and touch |
| Server data | TanStack Query 5, its cache persisted to IndexedDB (`@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister`, `idb-keyval`) | The last channels and messages paint from the device before the network answers; live events patch the cache |
| Backend | Supabase: Postgres, Auth, Realtime, Storage, Edge Functions (`@supabase/supabase-js` 2) | The browser reaches the database in one hop; permissions are row-level security |
| Live updates | Realtime Broadcast on private topics, sent from database triggers | The path Supabase recommends for chat. Postgres Changes checks every row against every listener |
| Styling | Tailwind 4 (`@tailwindcss/vite`), tokens only, our own components in `components/ui/` | A restyle is the tokens plus `ui/` |
| Accessible primitives | Base UI (`@base-ui/react`), unstyled | Dialog, menu, popover and tooltip, styled only with our tokens. The one UI dependency |
| Icons | `lucide-react`, each icon imported by name | Only the icons used are shipped |
| Install and offline shell | `vite-plugin-pwa` with our own service worker (`injectManifest`) | One worker precaches the shell and receives pushes |
| Push | Web Push with VAPID keys, sent by an Edge Function | No push vendor |
| Languages | Two typed dictionaries, `es` and `en`, a `t()` function, the browser's `Intl` for dates, numbers and plurals | No i18n library; the second language loads only when chosen |
| Validation | Zod 4 | Forms and Edge Function bodies |
| Tests | Vitest 5 with React Testing Library; Playwright; pgTAP through `supabase test db` | The access rules live in the database, so they are tested there |
| Lint | oxlint, with the `react`, `typescript`, `oxc` and `jsx-a11y` plugins; warnings fail | The linter Vite's React template ships; runs in milliseconds |
| Size guard | `size-limit` | The budget fails a check instead of waiting for a review |
| Hosting | Static files on Cloudflare; the Supabase project in the region with the lowest latency measured from Medellín | Free and allowed for company use |
| Package manager | npm | Comes with Node |

**Do not use:** Next.js, Remix or any server rendering; a Node server of our own; Redux, Zustand or another state library; a styled component kit (MUI, Chakra, shadcn's styled layer); an i18n library; Firebase or a push vendor; analytics, error-tracking or any third-party script; a sync engine (Zero, PowerSync, Electric) in version 1; a virtual-list library until budget 9 fails without one.

---

## Features

This is the plan. Build the features in the order listed: setup (S1–S3), the design system (D1), accounts (A1–A6), channels (C1–C5), messaging (M1–M7), staying organized (O1–O6), platform (P1–P3). One feature per task. Each ends with a **Done when** check; tick its box only when that check passes, and do not start the next feature before it does.

**Every feature's Done when also includes, without being repeated below:** it works at 360 px wide and at 1280 px; every new string is in both dictionaries; `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass; and when the database changed, `supabase db reset` rebuilds it from zero and `supabase test db` passes.

### My 23 features and where they are built

| # | Feature | Built in |
| --- | --- | --- |
| 1 | Login with personal credentials | A2 |
| 2 | Custom username | A3, A5 |
| 3 | Invite-only sign-up | A3 |
| 4 | Password recovery | A4 |
| 5 | Company admin role | A1, A6 |
| 6 | Remove people and cut their access at once | A6 |
| 7 | Create channels | C3 |
| 8 | Public or private channels | C1, C3 |
| 9 | Join available company channels | C4 |
| 10 | Invite or add FMR members to a channel | C5 |
| 11 | Roles per channel (admin, member) | C1, C5 |
| 12 | Admin control over who can access and view each channel | C1, C5 |
| 13 | Channel messages | M1, M2 |
| 14 | Direct messages | M3 |
| 15 | Voice notes | M7 |
| 16 | Pictures and files | M6 |
| 17 | Replies or threads | M5 (replies; threads are in Later) |
| 18 | Edit and delete messages | M4 |
| 19 | Tasks with owner, due date and status | O6 |
| 20 | Search for messages and files | O5 |
| 21 | Push notifications, @mentions and muting | O2, O3, O4 |
| 22 | Unread markers | O1 |
| 23 | Works well on phones | every feature at 360 px; P2 on real phones |

### Programs the Mac needs

| Program | What it does | Install (macOS) | Check |
| --- | --- | --- | --- |
| Node.js 24 | Runs Vite, the tests and npm | `nvm install --lts` | `node --version` |
| Supabase CLI | Runs the local backend, migrations, tests and type generation | `brew install supabase/tap/supabase` | `supabase --version` |
| A Docker runtime (Docker Desktop or OrbStack) | The local Supabase stack runs in containers | `brew install --cask docker` or `brew install orbstack` | `docker info` |

Checked 2026-12-08: Node 24.22.0, Supabase CLI 3.5.0 and Docker Desktop 29.10.1 are installed. The local stack's images take about 8 GB inside Docker; keep well over that free on the disk. Give me the command and let me run it; do not install programs yourself.

### Data model and access rules

The database schema is the meeting point of the app. Change this section first, then the migration, then regenerate `web/src/lib/database.types.ts`, in one task. The TypeScript types are generated from the database and never written by hand.

**Tables.** All in the `public` schema, all with row-level security on. Times are `timestamptz` set by the database, never by the browser.

| Table | Holds | Fields |
| --- | --- | --- |
| `profiles` | One row per person; `id` is the Auth user's id. Created by the database when the Auth user is created; deleted with it | `id`, `email` (copied from Auth and kept in step), `username` (unique without regard to case; empty until the invitation is accepted; required once `active`), `display_name`, `avatar_path` (empty, or a file in the person's own folder of `avatars`), `role`, `status`, `locale` (the person's language on every device; push text uses it), `created_at` |
| `channels` | Channels and direct messages | `id` (made by the browser, as a message's is), `kind`, `name` (unique without regard to case among public channels, archived ones included; private names may repeat, so no name reveals a private channel; empty for `dm`), `topic`, `dm_key` (for `dm`: the two ids in order joined by `:`, unique), `created_by` (the creator, who becomes its admin), `created_at`, `archived_at` (the database's clock), `last_message_at` |
| `channel_members` | Who is in which channel | `channel_id`, `user_id`, `role` (never sent by the browser on joining), `notify` (`mentions` at the start; `all` for a direct message), `last_read_at`, `joined_at` |
| `messages` | Every message | `id` (made by the browser), `channel_id`, `author_id`, `body` (up to 4,000 characters; emptied on delete), `reply_to_id` (a message of the same channel), `created_at`, `edited_at` and `deleted_at` (the database's clock). Searched (O5) through an index on the body's words with accents and capitals removed, no stemming: an expression index, not a column, so nothing new is readable and the functions that pass a whole row need no new grant |
| `attachments` | Files, pictures and voice notes of a message, written only with it by `send_message()`; deleted with it when the message is deleted (M6) | `id`, `message_id`, `channel_id`, `position` (its order in the message), `kind`, `storage_path`, `thumb_path`, `file_name`, `mime_type`, `size_bytes` (read from the stored file, never trusted from the browser), `width`, `height`, `duration_ms`, `waveform` (a voice note has both, measured while recording: its length, and at most 200 peaks, M7) |
| `mentions` | Who a message mentions; written by the database from the body, never by the browser, and rewritten on an edit (none once deleted). A mention is `@username` (not inside an email address; a trailing `.` read as punctuation) of an active member of the conversation who is not the author; anything else stays plain text. Read by the conversation's active members; nobody signed in may insert, change or delete one (O2) | `message_id`, `channel_id`, `user_id`, `created_at` (the message's time, so my unread mentions are one index range) |
| `tasks` | Tasks of a channel (O6). The browser makes the `id`; the database sets `created_by`, `created_at`, `updated_at` and `completed_at` (set when the status becomes `done`, cleared when it leaves it). The owner is an active member of the conversation when the task is given; `source_message_id` is a message of the same conversation. Deleting removes the row. Read-only in an archived conversation | `id`, `channel_id`, `title` (1 to 200 characters, no spaces at either end), `owner_id`, `due_date` (a date with no time), `status`, `source_message_id`, `created_by`, `created_at`, `updated_at`, `completed_at` |
| `push_subscriptions` | One row per device that accepted notifications. Read, added and deleted only by the person while active, never changed; `endpoint` must be a known push service's (Chrome's, Firefox's, Apple's, Windows'); deleted by `remove_person()` and by `send-push` when the push service answers that it is gone (O4) | `id`, `user_id`, `endpoint` (unique), `p256dh`, `auth`, `user_agent`, `created_at` |
| `channel_focus` | The conversation a person has open and in focus, for 45 seconds after the app last said so; `send-push` skips them there. Only the person reads and writes theirs, as an active member of that conversation (O4) | `user_id`, `channel_id`, `until` (the database's clock plus 45 s, whatever the browser sends) |

**Fixed sets.** Postgres enums in the database, unions generated into TypeScript. Never plain strings.

| Set | Values |
| --- | --- |
| Company role (`profiles.role`, type `company_role`) | `admin`, `member` |
| Profile status (`profiles.status`, type `profile_status`) | `invited`, `active`, `removed` |
| Language (`profiles.locale`, type `profile_locale`) | `es`, `en` |
| Channel kind (`channels.kind`, type `channel_kind`) | `public`, `private`, `dm` |
| Channel role (`channel_members.role`, type `channel_role`) | `admin`, `member` |
| Notify level (`channel_members.notify`, type `notify_level`) | `all`, `mentions`, `none` |
| Attachment kind (`attachments.kind`, type `attachment_kind`) | `image`, `file`, `voice` |
| Task status (`tasks.status`, type `task_status`) | `todo`, `doing`, `done` |
| Search kind (`search()`'s `kind`, type `search_kind`) | `messages`, `files` |

**Limits.** Message body up to 4,000 characters. Up to 10 attachments per message, 25 MB each. Voice notes up to 5 minutes. Username 3 to 20 characters: lowercase letters, digits, `.` and `_`. Display name 1 to 60 characters. Channel name 1 to 50 characters, no spaces at either end. Channel topic up to 250 characters. Task title up to 200.

**A message as the app holds it.** Messages carry ids, not people: the member directory (`profiles`: id, username, display name, picture, role, status) is loaded once, cached, and kept current by the `directory` topic, so no message waits on a join.

```json
{
  "id": "0d6f6a1e-7a0c-4f43-9a55-3c1f5a3f9b10",
  "channel_id": "6b1c0f4e-2f7e-4a0b-8a39-51c2f1d7e001",
  "author_id": "a3c1d2e4-1111-4222-8333-444455556666",
  "body": "Master listo, @sara revisa el minuto 2",
  "reply_to_id": null,
  "reply_to": null,
  "created_at": "2026-12-08T19:30:00.000Z",
  "edited_at": null,
  "deleted_at": null,
  "attachments": [
    {
      "id": "c0ffee00-0000-4000-8000-000000000001",
      "kind": "voice",
      "storage_path": "6b1c0f4e-…/0d6f6a1e-…/c0ffee00-….m4a",
      "thumb_path": null,
      "file_name": "voice-note.m4a",
      "mime_type": "audio/mp4",
      "size_bytes": 184320,
      "width": null,
      "height": null,
      "duration_ms": 23400,
      "waveform": [3, 9, 14, 22, 18, 7]
    }
  ],
  "mentions": ["b7e2a9c0-2222-4333-8444-555566667777"]
}
```

- A reply carries a short quote of what it answers, built by the database (M5): `"reply_to": { "id", "author_id", "body" (its first 140 characters, empty once deleted), "created_at", "deleted" }`, `null` for a message that answers nothing. A reply and its original are always in the same channel.
- In the browser only, a message also has a send state: `sending`, `sent` or `failed`. It is never stored in the database.
- A deleted message keeps its row with `deleted_at` set; its body is emptied and its files are removed from storage. The app shows "Message deleted" in its place.
- Order is `created_at`, then `id`. Pages are fetched by that pair (keyset), 50 at a time, never by offset.

**Who can do what.** A person with status `invited` or `removed` can do nothing in any row below. A company admin has the "Channel admin" column in every public and private channel, with one limit: they read messages only where they are a member (they can add themselves, and the members see it). Nobody but its two people can see a direct message.

| Action | Company admin | Channel admin | Channel member | Active, not in the channel |
| --- | --- | --- | --- | --- |
| See the member directory | Yes | Yes | Yes | Yes |
| Invite a person to FMRoom, change a company role, remove a person | Yes | No | No | No |
| Create a channel (the creator becomes its admin) | Yes | Yes | Yes | Yes |
| See a public channel in Browse (name, topic, member count) and join it | Yes | — | — | Yes |
| See that a private channel exists | Yes | Yes | Yes | No |
| Read and send messages, see files and tasks | Only as a member | Yes | Yes | No |
| Add a person to a public channel | Yes | Yes | Yes | No |
| Add a person to a private channel | Yes | Yes | No | No |
| Remove a person from a channel, change a channel role | Yes | Yes | No | No |
| Rename, change the topic, switch public and private, archive | Yes | Yes | No | No |
| Leave a channel | — | Yes, unless they are its last admin | Yes | — |
| Edit a message | — | Own messages | Own messages | No |
| Delete a message | Any message where they are a member | Any message | Own messages | No |
| Create a task, edit it, change its status | Only as a member | Yes | Yes | No |
| Delete a task | Only as a member | Yes | The ones they created | No |
| Start a direct message with any active person | Yes | Yes | Yes | Yes |

An archived channel is read-only: nobody sends, edits or deletes a message in it (M4). A channel always has at least one admin. If its last admin is removed from FMRoom, the member who joined first becomes admin; a channel left with nobody gives the admin role to whoever joins it next. A direct message has exactly two people and cannot be renamed, joined or left; it keeps a removed person, so it stays readable for the other. FMRoom always has at least one active company admin: a database trigger refuses any change that would leave none, whoever makes it.

Nobody changes a profile's `role`, `status`, `email` or `id` through the API, a company admin included: those change only in an Edge Function with the secret key, or in a database function written for that one job. A person changes their own `username`, `display_name`, `avatar_path` and `locale` (column grants), and only while `active`.

**Helpers every policy uses** live in the `private` schema, which the API does not expose: `private.is_active()` (the caller is an active person) and `private.is_admin()` (an active company admin). From A1 on, new tables, sequences and functions in `public` grant nothing to `anon` or `authenticated` by default; each migration grants exactly what its policies cover.

**Database functions the app calls.** Everything else is plain table access through the policies. Email links (invitation, recovery) last 24 hours; passwords are at least 8 characters; access tokens last 5 minutes (A6: that bounds how long a removed person's held socket can listen).

| Function | Does |
| --- | --- |
| `my_channels()` | The whole sidebar in one request, run with my own rights (the last message's preview, its first 140 characters, and author since M1): each channel and direct message I am in (archived ones too; the app leaves them out of the sidebar), with its kind, name, topic, archive time and last activity; my role, notify level, last read and join times; for a direct message the other person's id; the member count (C4); the last message's preview and author, my unread count and my unread mentions (empty and 0 until M1, O1 and O2 fill them, with the same columns). Ordered by last activity (C2). The unread count (O1): others' messages after my `last_read_at`, not deleted, counted up to 100; the mention count (O2): those of them that mention me, up to 100 |
| `send_message(id, channel_id, body, reply_to_id, attachments)` | Run as the caller: writes the message and its attachment rows together; `message_created` is sent at commit by a deferred trigger, so it carries both as one event. Sending the same `id` twice stores it once and returns the stored message; an id used by someone else is refused. Refuses an empty body, a reply from another channel, an archived channel and a direct message with a removed person. Returns the message as the app holds it. Files (M6): at most 10, each uploaded by the caller into this message's folder before the message existed; their size is read from storage; the body may be empty when there are files (M1, M6) |
| `channel_messages(channel_id, before_created_at, before_id)` | Run as the caller, one request per page: up to 50 messages before the given `(created_at, id)` (the newest without one), newest first, as the app holds them (M2) |
| `channel_messages_through(channel_id, before_created_at, before_id, through_id)` | Run as the caller, one request: every message before the given `(created_at, id)` down to and including a quoted original, rounded up to whole pages of 50, at most 1,000; nothing for a message I cannot read in that channel (M5: pressing a quote) |
| `mark_read(channel_id, through)` | Run as the caller: moves my `last_read_at` to `through`, the time of the newest message I have seen (the server's time on it), never backwards and never past the database's clock, so a message stored a moment before the call is never taken as read. Only the person changes their `last_read_at`; their other sessions hear `read_changed` (O1) |
| `open_dm(user_id)` | Run as the caller: returns the direct message with that person, creating it with both members if there is none (two insert policies allow its rows; C1's commit check allows nothing but its two people). Refused for myself, and, when there is none yet, for a person who is not active; an existing one with a removed person is returned. Two people opening it at once get the same one (M3) |
| `claim_push(request)` | Secret key only (called by `send-push`, never by a browser): claims a one-time request written at a message's commit (honoured for 10 minutes) and returns who is told and the text's parts: the conversation's active members but the author, at `all`, or at `mentions` when mentioned, never `none`, never with the conversation in focus; one entry per subscription, with its owner's language (O4). A task request (O6) returns the task's text parts and its owner, told at `all` or `mentions`, not muted, not in focus, never when they gave it themselves |
| `search(query, channel_id, kind, before_created_at, before_id)` | Run as the caller, one request per page (O5): messages (`kind` `messages`) whose words start with every word typed, without regard to accents or capitals, or files (`files`: pictures and files, not voice notes) whose name holds every word on any part; never a deleted message's; newest first, 50 a page by `(created_at, id)`; `channel_id` narrows it to one conversation. Only what my read policies let me see; fewer than 2 letters finds nothing |
| `browse_channels()` | Run as the caller, one request: the public, non-archived channels I am not in, with name, topic and member count, by name (C4) |
| `channel_name_available(name)` | Run as the caller: whether a name has the right form and is free among public channels (C3) |
| `username_available(username)` | Whether a username has the right form and is free; for any signed-in person, an invited one included (A3) |
| `accept_invitation(username, display_name)` | For the caller only, while invited and after setting a password: sets the username and display name and makes them `active` (A3) |
| `set_company_role(user_id, role)` | For an active company admin: sets an active or invited person's company role; refused for a removed person and when it would leave no active admin (A6) |
| `remove_person(user_id)` | Secret key only (called by `remove-member`, never by a browser): marks the person removed, deletes their sessions, deletes their channel memberships (not their direct messages; where they were a channel's last admin, the member who joined first becomes admin) deletes their push subscriptions (O4) and sends `access_revoked`, in one transaction; safe to repeat (A6, C1) |

**Live topics.** One WebSocket per tab. Every topic is private and is authorized by policies on `realtime.messages`. The app joins `directory`, `user:<my id>` and the topic of every channel it is in. Events are sent by database triggers through functions in `private`; no browser sends on any topic.

| Topic | Events | Payload |
| --- | --- | --- |
| `channel:<channel_id>` | `message_created`, `message_updated` (an edit or a delete), `task_changed`, `channel_changed` (renamed, topic, public or private, archived, or its members changed) | The full message or task (`{ id, channel_id, deleted: true }` for a deleted task, O6); the channel id for `channel_changed`. Only the channel's active members receive it (a company admin only as a member) |
| `directory` | `profile_changed` (a name, username, picture, role or status changed; an accepted invitation; a removal) | The profile's `id`, `username`, `display_name`, `avatar_path`, `role`, `status`; never the email or the language. Every active person receives it |
| `user:<user_id>` | `membership_changed` (added to or removed from a channel, a role change, a new direct message), `access_revoked`, `read_changed` (I read a conversation on one of my devices, O1), `notify_changed` (I changed a conversation's notification level on one of my devices, O3) | The channel id; nothing for `access_revoked`; the channel id and the new `last_read_at` for `read_changed`; the channel id and the new level for `notify_changed`. Only that person, while active, receives it |

A connection may join at most 100 topics (Realtime's limit on every plan up to Team): the app joins `directory`, `user:<my id>` and the topics of its 90 most recently active channels and direct messages; any beyond those are refreshed on reconnect and return to the tab, not live (C2).

Live events are a speed-up, never the source of truth. After every reconnect and every return to the tab, the app asks for `my_channels()` and the directory again and refetches the newest page of the open channel.

**Storage.**

| Bucket | Public | Path | Who |
| --- | --- | --- | --- |
| `attachments` | No | `<channel_id>/<message_id>/<attachment_id>.<ext>`, and the same with `-thumb` for a picture's small copy | Upload: an active person who may write in the channel of the first folder, into the folder of a message that does not exist yet. Read (and sign an address): the uploader while the message is unsent; members of the channel for a file a non-deleted message carries. Remove: the uploader while unsent. 25 MB per file. Read through signed addresses asked for in one batch, never persisted. A deleted message's files and uploads never sent (after 24 hours) are removed through the Storage API by `cleanup-attachments` (M6) |
| `avatars` | Yes | `<user_id>/<uuid>.webp`, or `.jpg` where the browser cannot make WebP (Safari) | Anyone can read (so the CDN caches it); only the owner, while active, adds and removes files in their folder, and nothing is overwritten (each picture gets a new name). 100 kB, WebP or JPEG only: it holds a face and nothing else |

Pictures get their small copy in the browser before upload, and their width and height are stored, so the list reserves the space.

**Edge Functions.** Four, because each needs the secret key. Each checks its caller: the three a person calls check the caller's token, then read the caller's role from `profiles`, never from the token's user metadata; `cleanup-attachments` (M6) and `send-push` (O4) are called only by the database, with a one-time request each confirms with the database before doing anything.

| Function | Called by | Does |
| --- | --- | --- |
| `invite-member` | An active company admin | Creates the invited person with the chosen role and sends the bilingual invitation email (its link opens `/accept-invite`, which verifies it only on a button press). Called again for someone still invited, it sends the email again. An active email gets "already a member"; a removed one is refused (A6 decides) |
| `remove-member` | A company admin | Refuses removing yourself. Calls `remove_person()` (status `removed`, sessions deleted, channel memberships and push subscriptions deleted once they exist, `access_revoked` sent), then bans the person in Auth so they cannot sign in again. Called again for someone removed, it does both again. A removed email cannot be invited again in version 1 |
| `send-push` | The database (`pg_net`), at the commit of a message that might notify someone, and when a task is given to someone other than the person giving it (O6: the owner is told as a mention would) | Claims its one-time request through `claim_push()`, which decides who is told; sends each of their devices a Web Push (VAPID, encrypted to the device, no vendor) in its owner's language: who, where, the first line; deletes a subscription the push service answers is gone (404, 410). Logs no person, address or text (O4) |
| `cleanup-attachments` | The database (`pg_net`): when a message with files is deleted, and daily at 04:00 UTC (`pg_cron`) | Claims its one-time request through `claim_cleanup()` (secret key only), then removes the files it names through the Storage API: a deleted message's folder, or uploads over 24 hours old that no message carries. No secret key is ever stored in the database (M6) |

### Setup

- [x] **S1 — Repo and tooling** (`web/`, `prompts/`, `docs/references/`, `.gitignore`)
  - `git init`. `web/` from `npm create vite@latest` with the React and TypeScript template; keep the versions it picks. Tailwind 4 through its Vite plugin, oxlint (the template's linter) with warnings failing the check, Vitest with React Testing Library and jsdom, Playwright on the installed Google Chrome, size-limit set to budgets 1 and 2.
  - Scripts in `web/package.json`: `dev`, `build`, `preview`, `typecheck`, `lint`, `test`, `size`, `e2e`.
  - `src/` laid out as in `AGENTS.md` section 5. The starter page replaced by one heading.
  - `web/.env.example` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; `.env.local` git-ignored.
  - `prompts/_template.md` with the headings from `AGENTS.md` section 2.
  - **Done when:** `npm run dev` shows the heading at `http://localhost:5173` with a clean console, and `npm run build`, `npm run typecheck`, `npm run lint` and `npm test` pass.

- [x] **S2 — Local Supabase** (`supabase/`, `web/src/lib/supabase.ts`)
  - `supabase init`, then `supabase start`. In `config.jsonc` (CLI 3.5 writes JSONC, not TOML): sign-up off, the site address and the allowed redirect addresses for `http://localhost:5173`.
  - `web/src/lib/supabase.ts` creates the one client from the two `VITE_` variables. An npm script regenerates `database.types.ts`.
  - `supabase/seed.sql` creates three local people (Ana, Beto, Caro; Ana becomes the company admin in A1, when `profiles` exists) so every later feature can be checked with two browsers.
  - **Done when:** `supabase status` shows the stack, and the page signs in as a seeded person and logs that person's id.

- [x] **S3 — App shell and the speed baseline** (`src/main.tsx`, `src/routes/`, `src/lib/query.ts`, `src/lib/i18n/`, `src/sw.ts`, `vite.config.ts`)
  - TanStack Router with file routes and a lazy chunk per route. An empty route for each screen: `/login`, `/accept-invite`, `/forgot-password`, `/reset-password`, `/c/$channelId`, `/browse`, `/tasks`, `/search`, `/settings`, `/admin`. `/` sends the person to their last channel.
  - TanStack Query with its cache persisted to IndexedDB. The cache is emptied on sign-out and when a different person signs in.
  - `lib/i18n/`: `es.ts` is the source of the key type and `en.ts` must satisfy it, so a missing translation is a type error. `t()` and a language switch.
  - `vite-plugin-pwa`: the manifest (name FMRoom, icons, standalone) and a service worker that precaches the shell. A new version is offered with "Update available", never applied in the middle of typing.
  - `size-limit` (set up in S1) measures the entry and the channel page's chunk, with their static imports, from Vite's build manifest.
  - **Done when:** the production build opens a second time with the network off; the language switch changes a label and is remembered; `npm run size` passes and its numbers are in the project log; I have confirmed budget 1.

### Design system

- [x] **D1 — Design system** (`src/styles/globals.css`, `src/components/ui/`, `src/routes/design-system.tsx`)
  - Starts with an interview: ask me for FMR's colors, a logo and any reference image (saved in `docs/references/`). With none, propose a neutral palette and one accent for my approval.
  - Direction: quiet surfaces, one accent color, one typeface, no gradients, no illustrations. Light and dark from the same semantic tokens, following the device, with a switch in Settings.
  - Tokens in three layers (primitive, semantic, component) in `globals.css`, connected to Tailwind's theme. Tailwind's default colors, radii, shadows and text sizes are removed, so a value outside the system produces no CSS.
  - Type: the device's own font stack unless I approve a typeface; then one self-hosted variable `woff2`, preloaded. No font request to another site.
  - Base components: `Button`, `IconButton`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `RadioGroup`, `Badge`, `Avatar`, `Dialog`, `Sheet`, `Menu`, `Popover`, `Tooltip`, `Tabs`, `Toast`, `Skeleton`, `EmptyState`, `Icon`. Each takes props, calls nothing and uses only token classes. The overlay ones wrap Base UI.
  - Motion: only `transform` and `opacity`, 200 ms at most, off under reduced motion. Content from the cache never animates in. The one exception (approved 2026-12-08): a loading indicator may loop while something is still happening (the skeleton's pulse, a loading button's spinner).
  - Text is at least 4.5:1 against what is behind it; control borders and focus rings at least 3:1. Touch targets are at least 44 px.
  - A route at `/design-system` that shows every token and component in both themes. It is left out of the production build.
  - **Done when:** I have approved `/design-system` at 1280 px and at 360 px in both themes.

### Accounts

- [x] **A1 — People in the database** (migration, `supabase/tests/profiles.test.sql`)
  - The `profiles` table and its enums. A trigger creates the profile when an Auth user is created.
  - A `private` schema, not exposed to the API, with the helper functions every policy uses: is the caller active, is the caller a company admin.
  - Policies: active people read the directory; a person updates their own `username`, `display_name`, `avatar_path` and `locale` and nothing else; nobody changes `role` or `status` through the API.
  - **Done when:** pgTAP proves each rule, including that an `invited` and a `removed` person read nothing and that a person cannot make themselves admin.

- [x] **A2 — Sign in** (`features/auth/`, `routes/login.tsx`)
  - Email and password. One form, two fields, one button. A wrong pair shows one message that does not say which field was wrong.
  - A guard on every route but the four sign-in ones. A signed-in person never sees `/login`. The session survives a reload and a closed tab.
  - Sign out in Settings empties the cache.
  - **Done when:** a seeded person signs in and lands in the app, a reload keeps them in, sign-out returns them to `/login`, and a signed-out visit to `/c/anything` goes to `/login` and back after signing in.

- [x] **A3 — Invitations** (`supabase/functions/invite-member/`, `routes/accept-invite.tsx`, the invite form on `/admin`)
  - A company admin enters an email and a role; `invite-member` creates the person as `invited` and sends the email. The email is in both languages.
  - The link opens `/accept-invite`: choose a password, a username and a display name. The username is checked as it is typed. On success the status becomes `active` and the person is in the app.
  - Sign-up stays off in Auth, so the invitation is the only way in.
  - **Done when:** an invitation sent locally arrives in the local mail catcher, its link creates a working account with the chosen username, a taken username is refused with a message, and a direct call to Auth's sign-up is rejected.

- [x] **A4 — Password recovery** (`routes/forgot-password.tsx`, `routes/reset-password.tsx`)
  - "Forgot your password?" on the sign-in form. The answer is the same whether or not the email exists.
  - The emailed link opens `/reset-password` to set a new one. Other devices are signed out.
  - **Done when:** a seeded person resets their password through the local mail catcher and signs in with the new one, and the old one fails.

- [x] **A5 — My profile and settings** (`features/members/`, `routes/settings.tsx`)
  - Change username, display name, picture and language. The picture is cut to a square and shrunk in the browser to a WebP (a JPEG on Safari, which cannot make WebP) under 100 kB before upload. The language is kept in the profile, so it follows the person to every device.
  - Theme (device, light, dark), kept on the device. Sign out.
  - The `directory` topic and `lib/realtime.ts` (the one socket, refetch after a reconnect) start here, so profile changes reach every open app.
  - **Done when:** each change shows at once in my own app; a second signed-in client receives it live within a second, and the second browser's cached directory holds it without a reload; a person who is not active is refused the topic. (Changed 2026-12-09 with my approval: seeing it on messages is checked in M2, in the member panel in C5.)

- [x] **A6 — Company admin** (`routes/admin.tsx`, `supabase/functions/remove-member/`)
  - `/admin`, shown only to company admins: every person with status and role, the invite form, "Send again" for invited people, make admin, make member, remove.
  - Remove asks for confirmation by name. The last company admin cannot be removed or demoted, and nobody removes themselves.
  - Removing cuts access at once: every policy reads the person's `status`, so their token stops opening anything; their sessions are ended; their open tabs receive `access_revoked` and go to `/login` with a clear message.
  - Their messages stay, shown under their name as a former member. A direct message with them stays readable and can no longer be written to. (Checked in M2 and M3, when messages exist.)
  - **Done when:** with the removed person's tab open in a second browser, that tab is on `/login` within 2 seconds; a request made with their saved token returns no rows; they cannot sign in again; and a test with a raw socket and the old token shows live events stop within the bound written in `AGENTS.md` section 11.

### Channels

- [x] **C1 — Channels in the database** (migration, `supabase/tests/channels.test.sql`)
  - `channels` and `channel_members` with their enums, the membership helper in the `private` schema, and the policies for every row of "Who can do what" that concerns channels.
  - Database rules, not app rules: a channel keeps at least one admin; a `dm` has exactly two members and cannot be renamed, joined or left.
  - **Done when:** pgTAP proves the table row by row, including that a non-member cannot see a private channel exists and that a company admin can manage a private channel's members.

- [x] **C2 — The layout and the sidebar** (`features/channels/`, `routes/c.$channelId.tsx`, `my_channels()`)
  - Under 768 px one pane at a time: the list, then the conversation with a back control. From 768 px two panes: sidebar and conversation.
  - Sidebar: my channels, then my direct messages, each ordered by last activity; a search field; buttons for Browse, Tasks and my Settings. Private channels carry a lock icon.
  - Painted from the cache at once, then refreshed by `my_channels()`. A skeleton only on the very first load.
  - **Done when:** the seeded channels show; a reload with the network off still shows them; the network tab shows one request for the sidebar.

- [x] **C3 — Create a channel**
  - A dialog: name, optional topic, public or private (public chosen at the start). The creator becomes its admin and is taken into it.
  - A name that is taken is refused before sending.
  - **Done when:** a new public channel and a new private one each appear in the creator's sidebar, the private one is absent from a second person's app, and the public one is in their Browse.

- [x] **C4 — Browse and join** (`routes/browse.tsx`)
  - Every public channel I am not in: name, topic, member count, a Join button. A filter field.
  - Joining takes me into the channel with its history.
  - **Done when:** a second person joins a public channel from Browse and it appears in their sidebar at once and in the first person's member list without a reload. (The member list is C5's panel: here the first person's channel header shows the member count, which rises live; C5 makes it the button that opens the list.)

- [x] **C5 — Members and channel settings**
  - A panel opened from the channel header: the members with their role; add people from the directory; remove a person; make admin or member; leave.
  - Channel settings for its admins: rename, topic, switch public and private, archive. An archived channel is read-only and leaves Browse.
  - A person added to a channel sees it in their sidebar at once (`membership_changed`); a person removed is taken out of it at once.
  - **Done when:** each row of "Who can do what" about members is shown working with two browsers: a member of a private channel has no Add control, the last admin cannot leave, and a removed person's open conversation closes with a message; a name or picture changed in a second browser shows in the member panel without a reload.

### Messaging

- [x] **M1 — Messages in the database** (migration, `send_message()`, `supabase/tests/messages.test.sql`)
  - `messages` with the index on `(channel_id, created_at desc, id desc)`, its policies, and the trigger that keeps `channels.last_message_at`.
  - `send_message()` and the broadcast to `channel:<id>`. The policies on `realtime.messages` for both topic kinds.
  - **Done when:** pgTAP proves who can read, send, edit and delete; the same `id` sent twice is stored once; and a script with two signed-in clients shows the second one receiving `message_created`, while a non-member is refused the topic.

- [x] **M2 — Channel messages** (`features/messages/`, `src/lib/realtime.ts`)
  - The list: newest at the bottom, grouped by author and by day, 50 per page, older pages loaded on scroll with no jump. It stays at the bottom when a message arrives only if it was already there; otherwise a "New messages" control appears.
  - The composer: grows to six lines; Enter sends and Shift+Enter breaks the line on a keyboard; on a phone Enter breaks the line and the button sends. The text typed in each channel is kept until sent.
  - Sending is optimistic: the message is on screen in the next frame as `sending`, then `sent`. A failure shows "Not sent" with Retry and Discard, and survives a reload.
  - `lib/realtime.ts` owns the one socket and writes events into the query cache; after a reconnect it refetches as the data model section says.
  - Links in a message are clickable; nothing else in the body is treated as markup.
  - **Done when:** two browsers exchange messages that appear in the other within a second; a message sent with the network off shows "Not sent" and goes out on Retry; a reload with the network off shows the conversation; a name or picture changed in the second browser shows on that person's messages without a reload; a removed person's messages stay, under their name marked as a former member (from A6); budgets 5, 6, 7 and 9 pass.

- [x] **M3 — Direct messages** (`open_dm()`)
  - Start one from the directory or from a person's name. It opens the same conversation screen; the header shows the other person.
  - It appears in the other person's sidebar with their first received message, without a reload.
  - **Done when:** two people exchange direct messages live, a third person's app shows no trace of it, starting it twice opens the same conversation, and a direct message with a removed person stays readable and refuses a new message (from A6).

- [x] **M4 — Edit and delete**
  - On my own message: Edit (the composer takes the text; Escape cancels) and Delete (asks once). An edited message carries "edited". Channel admins can delete any message.
  - A long press on a phone and a hover menu on a desktop open the same actions.
  - Both show in the other browser at once.
  - **Done when:** an edit and a delete made in one browser appear in the second within a second, and another member has no Edit on a message that is not theirs. (Changed 2026-12-09 with my approval: that the deleted message's files are gone from storage is checked in M6, when messages first have files.)

- [x] **M5 — Replies**
  - Reply from the message's actions: the composer shows what is being answered, and the sent message carries a short quote of it. Pressing the quote scrolls to the original and marks it for a moment.
  - A reply to a deleted message shows "Original message deleted".
  - **Done when:** a reply shows its quote in both browsers, and pressing the quote reaches an original that is three pages back.

- [x] **M6 — Pictures and files**
  - Attach from the button, by dropping on the conversation, or by pasting a picture. Up to 10, 25 MB each; a file over the limit is refused before any upload.
  - Each shows its own progress and can be cancelled. Large files upload resumably. The message is sent when every upload is done.
  - Pictures show their small copy in the space reserved for them and open full size on press. Other files show name, type and size, and download on press.
  - An upload whose message was never sent is removed by a daily cleanup job in the database.
  - **Done when:** a picture and a PDF sent in one message appear in the second browser; the list does not move when the picture loads (budget 7); a 30 MB file is refused with a message; a non-member's signed-in client cannot read the file's address; a deleted message's files are gone from storage (from M4).

- [x] **M7 — Voice notes**
  - Press the microphone to start (nothing has to be held), see the time and the level, then Send or Discard. Up to 5 minutes.
  - Recorded in a format every target browser plays (see `AGENTS.md` section 11). A row of peaks is computed in the browser and stored, so the note draws without downloading the audio.
  - Playback: play and pause, seek, 1×, 1.5× and 2×. Starting one stops the other.
  - A refused microphone shows how to allow it, not a dead button.
  - **Done when:** a note recorded in Chrome plays in Safari and one recorded in Safari plays in Chrome, each showing its peaks and length before it is played.

### Staying organized

- [x] **O1 — Unread markers** (`mark_read()`)
  - A channel with unread messages is bold with a count; a count of mentions is shown apart. The app's icon badge shows the total where the device allows it.
  - Opening a channel shows a "New" line above the first unread message and marks the channel read once the newest message has been on screen.
  - Read state follows the person across devices.
  - **Done when:** a message from the second browser raises the count in the first within a second, opening the channel clears it in both of that person's sessions, and a reload keeps the counts.

- [x] **O2 — @mentions**
  - Typing `@` opens a list of the channel's members, filtered as I type, chosen with the keyboard or a press. A mention is drawn as a chip; my own is highlighted.
  - The `mentions` rows are written by the database from the body and are redone on an edit. A name that is not a member of the channel is plain text.
  - **Done when:** a mention made in one browser shows the mention count in the other, and a hand-crafted request cannot create a mention row.

- [x] **O3 — Notification level and muting**
  - Per channel, from its header: All messages, Mentions only (set at the start for channels), Muted. Direct messages start on All messages.
  - A muted channel shows no count and never notifies; its mentions still show a quiet dot.
  - **Done when:** each level changes what the sidebar shows as described, and the choice is the same on a second device.

- [x] **O4 — Push notifications** (`features/notifications/`, `src/sw.ts`, `supabase/functions/send-push/`)
  - Settings has "Notifications on this device". Permission is asked only after that press, never on load. On an iPhone outside the installed app, it shows how to add FMRoom to the Home Screen instead.
  - `send-push` decides on the server who is notified: the levels of O3, never the author, never a person who has that channel open and in focus, never a removed person. Text in the receiver's language: who, where, and the first line.
  - Pressing a notification opens that channel, in the open app if there is one. A dead subscription is deleted the first time the push service rejects it.
  - **Done when:** on desktop Chrome at `localhost`, a mention from the second browser raises a notification with the app in the background and none with that channel in focus, and pressing it opens the channel. Phones are checked in P2.

- [x] **O5 — Search** (`routes/search.tsx`, `search()`)
  - One field. Results in two tabs, Messages and Files, newest first, each with its channel, author and date and the match marked. A filter for "this channel only".
  - It finds words without regard to accents or capitals ("cancion" finds "canción") and by the start of a word. File names match on any part.
  - Pressing a result opens the channel at that message.
  - Only what I can read is ever returned; the function runs with my own rights.
  - **Done when:** a search finds a seeded message by an unaccented word and a file by part of its name in under 300 ms locally with 50,000 seeded messages, and returns nothing from a private channel I am not in.

- [ ] **O6 — Tasks** (`features/tasks/`, `routes/tasks.tsx`)
  - A task has a title, an owner (a member of the channel), an optional due date and a status: To do, In progress, Done.
  - Create one from the channel's task panel or from a message's actions (the message's text becomes the title and the task links back to it).
  - The channel's panel lists its tasks; `/tasks` lists mine across channels. Both group by status, order by due date, and mark an overdue one with a word and an icon, not only a color.
  - Changes show live to everyone in the channel. Being given a task notifies its owner as a mention would.
  - **Done when:** a task made from a message in one browser appears in the other's panel and in its owner's `/tasks`; moving it to Done shows in both; a due date of today reads as today in Medellín.

### Platform

- [ ] **P1 — Deploy**
  - With my approval at each step: the cloud Supabase project in the measured-fastest region; the migrations pushed; the email sender connected and the two email templates in both languages; the static build on Cloudflare with the app's address in Auth's redirect list; the first company admin created by hand.
  - Realtime's "Allow public access" turned off in the cloud project, so only private topics exist (every topic the app uses is private).
  - Auth's access token lifetime set to 300 seconds in the cloud project, as locally (A6).
  - The Vault secret `project_url` set to the project's address and `cleanup-attachments` deployed, so a deleted message's files and uploads never sent are removed (M6).
  - The cloud's own VAPID key pair: `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY` and `VAPID_SUBJECT` (the app's `https://` address) as function secrets, `VITE_VAPID_PUBLIC_KEY` in the build, and `send-push` deployed (O4).
  - Security and performance advisors run clean against the cloud project.
  - `README.md`: what it is, the installs, how to run it locally, how to deploy, how to create the first admin.
  - **Done when:** I sign in at the public address as the first admin, invite a second real address, and that person gets the email and completes the invitation.

- [ ] **P2 — Phones**
  - On a real iPhone and a real Android phone, against the deployed app: install to the home screen; sign in; the composer stays above the keyboard; nothing sits under the notch or the home bar; no zoom when a field is pressed; long press opens message actions; back gestures behave.
  - Push on both phones, voice notes recorded on each and played on the other, a picture taken with the camera and sent.
  - **Done when:** every item above is confirmed on both phones, and the Platform checks in Definition of done pass.

- [ ] **P3 — Speed pass and launch**
  - Every budget measured on the deployed build and written into the project log with its number. Whatever fails is fixed here.
  - A worst-case pass: 200-character names, one-letter names, a 4,000-character message with no spaces, a channel with 5,000 messages, 60 channels in the sidebar.
  - **Done when:** every budget passes and every check in Definition of done passes.

### What the labels say

Proposed wording. The dictionaries in `src/lib/i18n/` are the only place a label is written.

| Value | Spanish | English |
| --- | --- | --- |
| Company role `admin`, `member` | Administrador, Miembro | Admin, Member |
| Profile status `invited`, `removed` | Invitado, Eliminado | Invited, Removed |
| Channel kind `public`, `private` | Público, Privado | Public, Private |
| Notify `all`, `mentions`, `none` | Todos los mensajes, Solo menciones, Silenciado | All messages, Mentions only, Muted |
| Task `todo`, `doing`, `done` | Por hacer, En curso, Hecha | To do, In progress, Done |
| Send state `sending`, `failed` | Enviando…, No enviado | Sending…, Not sent |

### What happens when

| Backend situation | Expected behavior |
| --- | --- |
| A request from a person who is `invited` or `removed` | No rows, whatever their token says |
| The same message `id` is sent twice | Stored once; the second call returns the stored message |
| A message is sent to a channel the person was just removed from | Refused; the app shows it as "Not sent" and closes the conversation |
| The last admin of a channel is removed from FMRoom | The member who joined first becomes its admin |
| An invitation is sent to an email that is already active | Refused with "Already a member" |
| A file is uploaded but its message is never sent | Removed by a scheduled cleanup after 24 hours |
| The push service rejects a subscription as gone | The subscription row is deleted; nothing is retried |
| A live event is missed while a device is offline | Found by the refetch on reconnect |
| A removed person's device still holds a session | It opens nothing, and the session is ended |

| What happens in the app | What I see |
| --- | --- |
| First load of a list | A skeleton shaped like the content, never an empty-list message |
| A list seen before | Its cached content at once, refreshed quietly |
| Nothing in a list | One line and at most one action: "No messages yet. Say something." / "No channels to join." / "No tasks." / "Nothing found." |
| The network is off | A slim line "No connection" under the header; cached content stays readable; sends wait as "Not sent" |
| The connection returns | The line goes away; what was missed appears; waiting messages are sent |
| A send fails | "Not sent" on the message with Retry and Discard; the text is never lost |
| A file is too large or the eleventh | A message naming the limit; nothing is uploaded |
| The microphone or notifications are refused | How to allow them in this browser, with no dead button |
| My access was removed | The sign-in page with "Your access to FMRoom was removed" |
| I was removed from the open channel | The conversation closes with "You are no longer in this channel" |
| A channel address I cannot open | "This channel does not exist or you are not in it", with a way back |
| A new version of the app is ready | A quiet "Update available" with a Reload button |
| The session expired | The sign-in page; after signing in, the page I was on |

### Later (only after every box above is ticked)

Opening a search result or a quote more than 1,000 messages back (O5 reaches as far as M5's quotes) · Slack-style threads · reactions · typing indicators and online dots · system messages ("Ana joined") · `@channel` · pinned and saved messages · link previews · read receipts · task reminders on the due date · group direct messages · message drafts synced across devices · scheduled messages · a desktop wrapper · native apps. Each one changes the data model, so update that section first.

### Explicitly out of scope

Voice and video calls · people from outside FMR (guests, shared channels) · bots, integrations and webhooks · public sign-up · more than one company · end-to-end encryption · payments · an AI assistant.

---

## Definition of done

Not done until every feature box above is ticked and all of these pass. "Two browsers" means two different seeded or real people signed in side by side.

**Accounts**

1. A direct call to Auth's sign-up is rejected; an invitation is the only way to get an account.
2. An invited person sets a password and a username and lands in the app; a taken username is refused.
3. Sign-in survives a reload; sign-out empties the cache; a second person signing in on the same device sees nothing of the first.
4. Password recovery by email works, and the old password stops working.
5. A company admin makes another person admin, and that person sees `/admin`; a member who types `/admin` is sent away.
6. A removed person's open tab is on the sign-in page within 2 seconds, their saved token returns no rows, and they cannot sign in.

**Channels**

7. A public channel appears in another person's Browse; a private one appears nowhere for a non-member, by the app or by a direct request.
8. Joining a public channel shows its history; a person added to a private channel sees it at once without a reload.
9. A channel member cannot remove people or rename the channel, by the app or by a direct request; a channel admin can.
10. The last admin of a channel cannot leave it.

**Messaging**

11. A message sent in one browser appears in the other within a second, in a channel and in a direct message.
12. A third person sees no trace of a direct message between two others.
13. A message sent with the network off shows "Not sent", survives a reload, and goes out on Retry exactly once.
14. An edit and a delete appear in the other browser within a second; only the author has Edit.
15. A reply shows its quote, and pressing it reaches the original.
16. A picture, a PDF and a voice note each arrive and open in the other browser; a 30 MB file is refused.
17. A voice note recorded in Chrome plays in Safari, and one recorded in Safari plays in Chrome.
18. After five minutes offline, a device shows every message it missed, in order, with no duplicates.

**Staying organized**

19. Unread counts rise live, clear on opening, and agree across two devices of the same person.
20. A mention raises the mention count and, at the Mentions only level, a notification; a muted channel raises neither.
21. A notification pressed on a phone opens the right channel.
22. Search finds a message by an unaccented word and a file by part of its name, and never returns anything from a channel I am not in.
23. A task made from a message has its owner, due date and status, shows live to the other member, and appears in its owner's `/tasks`.

**Platform**

24. Installed on an iPhone and on an Android phone, the app opens without browser bars and receives a push with the app closed.
25. The whole flow (sign in, open a channel, send text, a picture and a voice note, make a task, search) works on a phone at 360 px and with the keyboard alone on a desktop.
26. Every label changes when the language is switched, and the notification arrives in the receiver's language.
27. Every speed budget passes on the deployed build.
28. `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e` and `supabase test db` pass, and the advisors report nothing open.

---

## How I want you to work

- **Teach while building.** When you use something from my gap list, explain the decision and the alternative you rejected. Two or three sentences, not a lecture. Compare with Next.js, Express or MongoDB where that shortens the explanation.
- **Verify against the docs, don't guess.** Supabase, TanStack and the browser's push and media APIs change. Read the real page, or the installed package, before writing code against it.
- **The data model section is the meeting point.** A change to a table, a fixed set, a function, a topic or a permission is made there first, then in a migration, then in the generated types, in the same task.
- **Keep the feature list honest.** Tick a box only when its Done-when check has really passed. If a feature needs to change, edit it here and tell me.
- **Measure before and after.** A task that touches the entry bundle, the message list or a query reports the numbers, not an impression.
- Small commits, conventional commit messages, on a branch per task. Ask before pushing.
- Write the test alongside the code, not after. pgTAP for every access rule, Vitest for logic and components, Playwright for the flows two people share.
- If something in this file is wrong, say so in one or two sentences and then keep building under a stated assumption. Don't stop and wait unless the answer changes what gets built.
- Don't add dependencies, services or abstraction layers I didn't ask for. If the browser or Postgres already does it, use that.
- Ask me before: creating anything in the cloud, running anything against the cloud project, sending an email to a real address, deleting data, installing a program on my Mac, spending money, or publishing anything public.
- Spanish is fine in conversation; code, comments, commits and docs in English.

---

## Technical decisions already made

- **One repo, two folders:** `web/` (the app) and `supabase/` (migrations, functions, database tests).
- **A single-page app, no server rendering.** Static files from a CDN; the service worker keeps the shell on the device.
- **The browser talks to Supabase directly.** Table access through row-level security, five database functions, four Edge Functions. Nothing sits in between.
- **Security lives in the database.** Hiding a button is a courtesy; the policy is the rule. Every rule has a pgTAP test.
- **Removal is enforced by the row, not the token.** Every policy checks `profiles.status`, so a person is cut off while their token is still valid.
- **Live updates are Broadcast on private topics, sent by triggers.** They patch the cache; a refetch after each reconnect is what guarantees nothing is missed.
- **Local first for reading.** The query cache is persisted; a screen seen before paints from the device.
- **Messages carry ids.** The member directory is loaded once, cached, and kept current by the `directory` topic.
- **The browser makes the message id,** so a send can be repeated safely and the optimistic message and the stored one are the same row.
- **A direct message is a channel** of kind `dm` with two members, so there is one messaging path.
- **Replies are a quote,** one level deep. Threads are in Later.
- **Sign-in is email and password.** The username is the handle shown and mentioned, not what a person signs in with.
- **Thumbnails are made in the browser,** so nothing depends on a paid image service.
- **Search is Postgres full-text search** with accents removed and no language stemming, because the team writes in Spanish and English.
- **Push is plain Web Push,** decided and sent on the server.
- **Two languages from typed dictionaries;** no i18n library.
- **Styling:** tokens in `src/styles/globals.css`; no color codes inside components.
- **One cloud project.** Development and tests use the local stack.

### Open questions to resolve as we go

- **Is my gap list right?** See the note above it.
- **Can a company admin read a private channel they are not in?** Written as no: they can manage it and add themselves, which its members see. Change the permission table if FMR wants otherwise.
- **Hosting.** Written as Cloudflare. Vercel is what I know, but its free plan is for personal use; say so if I prefer to pay for it.
- **The email sender and the domain.** Invitations need a sender on a domain FMR controls. Which domain, and who can add its DNS records? Needed by P1.
- **The limits** (25 MB files, 5-minute voice notes, 4,000 characters) are my starting numbers.
- **How does a company admin reach a private channel they are not in?** The database lets them manage it and add themselves (C1), but it is in neither their sidebar nor Browse. A list of every channel on `/admin` would be the way in; not in the spec, so not built (C5).

---

## Reference docs

- Supabase — https://supabase.com/docs (any page as markdown by adding `.md`) · changelog https://supabase.com/changelog.md
- Supabase row-level security — https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase Realtime: Broadcast and authorization — https://supabase.com/docs/guides/realtime
- Supabase Auth — https://supabase.com/docs/guides/auth
- Supabase Storage — https://supabase.com/docs/guides/storage
- Supabase Edge Functions — https://supabase.com/docs/guides/functions
- Supabase local development and testing — https://supabase.com/docs/guides/local-development
- TanStack Router — https://tanstack.com/router/latest
- TanStack Query — https://tanstack.com/query/latest
- Vite — https://vite.dev
- Vite PWA — https://vite-pwa-org.netlify.app
- Tailwind CSS — https://tailwindcss.com/docs
- Base UI — https://base-ui.com
- Push API — https://developer.mozilla.org/en-US/docs/Web/API/Push_API
- Service Worker API — https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API
- MediaRecorder — https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
- Web apps on iPhone (push, Home Screen) — https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- pgTAP — https://pgtap.org

Operating manual:
@AGENTS.md

---

## Commands

The Supabase CLI changes between versions; confirm a command with `supabase <group> --help` before relying on it.

```
# backend — run from the project folder, with the Docker runtime running
supabase start                    # local Postgres, Auth, Realtime, Storage and the mail catcher
supabase status                   # local addresses and keys
supabase migration new <name>     # a new migration file
supabase db reset                 # rebuild the local database from the migrations and seed.sql
supabase test db                  # pgTAP
supabase db advisors              # security and performance findings
supabase functions serve          # Edge Functions locally
supabase stop

# app — run from web/
npm run dev          # http://localhost:5173
npm run typecheck
npm run lint
npm test             # Vitest
npm run build
npm run preview      # the production build, for every speed measurement
npm run size         # the budgets
npm run e2e          # Playwright, against the local stack
npm run types        # regenerate src/lib/database.types.ts
```

---

## Project log

Keep this current. Append one line per working session: date, what shipped, what was checked, what is next.

- **2026-12-08** — Project context, stack and feature list written. Nothing built yet: the folder holds only `CLAUDE.md` and `AGENTS.md`, and it is not a git repository. Decided with me: an installable web app, Supabase, Spanish and English, the name FMRoom. Package names and majors were looked up on npm (Vite 8, React 19, TypeScript 7, Tailwind 4, TanStack Router 1, TanStack Query 5, supabase-js 2, vite-plugin-pwa 2, `@base-ui/react` 1, Zod 4, Vitest 5). On this Mac: Node 24.22.0; no Supabase CLI and no Docker runtime yet. Not verified against the docs yet: anything about Supabase's current behavior; each feature checks its own. Next: I install the two programs, then S1 (repo and tooling).
- **2026-12-08** — S1 shipped: git repository (first commit on `main` with the two documents; the work on `feat/s1-repo-setup`), `web/` from `create-vite` 9.4.0, and the folders from `AGENTS.md` section 5. Versions, all pinned exactly (`web/.npmrc` has `save-exact=true`): React 19.3.1, Vite 8.4.2, TypeScript 7.0.2, `@vitejs/plugin-react` 6.3.1, Tailwind 4.3.5, oxlint 1.97.0, Vitest 5.1.2, jsdom 31.0.1, Testing Library (React 16.3.3, DOM 10.4.2, jest-dom 8.0.0, user-event 14.6.14), size-limit 14.3.0, Playwright 1.65.2. Two changes from the spec, made because the template changed: the linter is oxlint, not ESLint (the spec now says so), and `strict` is set by hand, because the template no longer sets it; `noUncheckedIndexedAccess` is on too. Lint fails on warnings, and `jsx-a11y` and `react/exhaustive-deps` are on. The size check moved here from S3. Checked: `npm run typecheck`, `npm run lint`, `npm test` (1 test), `npm run build` and `npm run size` pass; `npm run e2e` (3 tests, on the installed Chrome, no browser downloaded) shows the heading at `http://localhost:5173` with no console error, no failed request and no sideways scroll at 360 px or 1280 px. Each check was also seen failing on purpose (a bad file for lint, a 50 kB limit for size). The starter's numbers: entry JavaScript 67.66 kB gzip of 180 kB, CSS 1.64 kB of 20 kB. Found during the check: Chrome asks for `/favicon.ico` by itself, and the 404 failed the clean-console test; an empty inline icon stands in until S3 adds the real ones. `fsevents` is the one package whose install script npm 11 holds back; it is left unapproved. Not pushed: there is no remote. Next: S2 (local Supabase), which needs the Supabase CLI and a Docker runtime installed.
- **2026-12-08** — S2 shipped: the local Supabase stack. Supabase CLI 3.5.0 and Docker Desktop 29.10.1 installed by me; Postgres 17. `supabase/config.jsonc` (CLI 3.5 writes JSONC, not TOML): project id `fmroom`, site address `http://localhost:5173` and its four sign-in pages as redirects, sign-up off; the token lifetime stays at 3600 s until A6. `supabase/seed.sql` writes Ana, Beto and Caro (`@fmroom.test`, fixed ids, password `fmroom-local`) straight into `auth.users` and `auth.identities`, after reading their columns locally; the four token columns are `''`, not NULL, or sign-in fails. `web/src/lib/supabase.ts` is the one client (`@supabase/supabase-js` 2.120.0, publishable key only), typed by `src/lib/database.types.ts`, which `npm run types` generates (empty `public` until A1). Checked: `supabase status` lists 12 services, all healthy; `supabase db reset` rebuilds from zero and seeds the three; a sign-in through Auth's API returns Beto's id; a sign-up returns 422 `signup_disabled` and creates nobody; `npm run typecheck`, `npm run lint`, `npm test`, `npm run size` (unchanged: 67.66 kB and 1.64 kB, since nothing imports the client yet) and `npm run e2e` (5 tests, 2 new: the app's client signs in as Beto and logs his id, and a wrong password is refused) pass; the same sign-in by hand in a browser console logged his id and `null` with no error or warning. Found on the way: the disk had 12 GB free and the first `supabase start` filled it; Docker Desktop stopped, and the Storage image was left with empty files (0-byte `server.js`), so it restarted forever with no log. After I freed space, that one image was deleted and downloaded again, and the stack came up; the other images show no fault. Not done: Ana is not admin yet (no `profiles` until A1); `supabase test db` has nothing to run until A1. Next: S3 (app shell and the speed baseline).
- **2026-12-08** — S3 shipped: the app shell. TanStack Router 1.171.0 (file routes, `autoCodeSplitting`, `defaultPreload: 'intent'`) with eleven routes, each page its own chunk of about 0.2 kB; `/` opens the last channel, or `/browse` while there is none (the last channel is saved when the page is shown, not in `beforeLoad`, which hover preloads also run). TanStack Query 5.108.7 persisted to IndexedDB through `idb-keyval` 6.3.0: `gcTime` and `maxAge` 7 days, `buster` `v1`. The cache records whose it is and empties on `SIGNED_OUT` or when a different person's id appears, but not when the session is merely missing: supabase-js reports `INITIAL_SESSION` with no session when it starts offline with an expired token (read in its source), and clearing then would erase the cache exactly when it is needed. Spanish and English dictionaries (`es.ts` defines the keys, `en.ts` must match them, English is its own chunk loaded only when chosen, the choice kept on the device and loaded before the first render); the switch is on `/settings`. `vite-plugin-pwa` 2.0.0 with our worker (`src/sw.ts`, workbox 7.4.1): it precaches the built files, answers every navigation with `index.html`, and waits for the person to press Reload before updating. Placeholder icons (FM on a square) drawn by `scripts/render-icons.ts` on the installed Chrome. Checked: `npm run typecheck`, `npm run lint`, `npm test` (18 tests), `npm run build`, `npm run size` and `npm run e2e` (9 tests) pass. Offline: the built app, opened once, reopens at `/` and at `/c/anything` with the network cut; the same steps against the dev server, with no worker, fail with `ERR_INTERNET_DISCONNECTED`. The language switch turns the heading to English and a reload keeps it, with `<html lang="en">`. Update cycle, by hand in a browser: after a rebuild with one changed word, the open page kept the old word and showed "Hay una nueva versión"; pressing Recargar loaded the new word; no console error or warning. Sizes: first screen 162.08 kB of 220 kB (the entry alone 161.66 kB), CSS 1.86 kB of 20 kB, all JavaScript 166.41 kB; measured alone, React and React DOM 67.4 kB, supabase-js 56.2 kB, the router 28.9 kB, the query cache with persistence 9.7 kB. I confirmed budget 1 at 220 kB, counting the channel page's chunk. First reading of budget 4: the built `/login`, cold, at 360 px with Fast 4G and 4× CPU, shows its heading in a median of 0.8 s over 5 runs (170 kB transferred), on a local server; Lighthouse itself was not run (not installed). Found on the way: `npm audit` reports 4 moderate issues in `glob` and `minimatch` under `workbox-build`, a build-time tool that never ships; left as they are. Next: D1 (design system), which starts with FMR's colors and logo.
- **2026-12-08** — D1 shipped and approved by me at 1280 px and 360 px in both themes. My palette: white `#FFFFFF` and soft `#F7F6F3`, purple `#6A2FD6` for actions, and FMR's forge black `#0B0B0D`, iron `#ECE6DA`, ember `#FF5A11` and cherry `#C21E0E`; the device's own typeface; light and dark following the device; the app icon is FMR's chrome monogram, cut from the vinyl logo by brightness, on forge black. Every color was checked for contrast in OKLCH; variants were derived only where a given one failed (dark purple `#9878FF`, dark cherry `#F85843`, light secondary text `#656970`, light ember text `#BC3E01`), and `src/styles/contrast.test.ts` enforces 98 text, border and focus pairs (4.5:1 and 3:1) in both themes; on its first run it caught 8 hover and selected tints that failed. The signature: the sidebar is a forge-black `data-theme="dark"` island in both themes, so the dark page sits one step above it (`#131316`, soft `#17171B`, raised `#1B1C20`); purple marks where you are, an ember fill marks what asks for you (mention counts, my own @mention), unread counts are neutral. Tailwind's default colors, radii, shadows, text sizes, fonts and easings are removed (checked in the built CSS). 24 components in `components/ui/` (the 20 of the spec plus `Field`, `Mark`, `NavItem` and `Mention`), the overlays on Base UI 1.9.0, icons from `lucide-react` 1.89.0. `/design-system` shows every token and component in both themes and is "not found" in production, with no showcase code in any chunk. `PRODUCT.md` and `DESIGN.md` written for the design skill (`impeccable`); its finish reviewer asked for two rounds of fixes (one color per meaning, 44 px sidebar rows as a component, the dark shell standing apart, two mention chips, no shadow on the switch thumb, a small-size mark, dark soft panels never forge black), all resolved. I accepted that no direction was rolled because my palette pinned it, and allowed loading indicators to loop as the one exception to the 200 ms motion limit. Toasts load after the first paint (`showToast()` is 0.3 kB; the 11 kB toaster is a lazy chunk); install icons are not precached. Checked: `npm run typecheck`, `npm run lint`, `npm test` (148 tests), `npm run build`, `npm run size` (first screen 165.44 kB of 220 kB, CSS 6.68 kB of 20 kB) and `npm run e2e` (14 tests: themes applied before first paint and remembered, overlays take and return focus, no sideways scroll at 360 px or 1280 px, the page absent in production). The design skill's detector found nothing. Next: A1 (people in the database).
- **2026-12-08** — A1 shipped: the first migration (`supabase/migrations/20261209041630_profiles.sql`). `profiles` with the enums `company_role`, `profile_status` and `profile_locale`; created by a trigger on `auth.users` as an invited member, its email kept in step with Auth, deleted with the Auth user; usernames 3–20 of `a-z 0-9 . _` (lowercase only, so unique without regard to case) and required once active; display names 1–60 characters (a limit I had not set, now in the data model). Row-level security on: an active person reads the whole directory and updates only their own username, display name, picture and language (column grants); `role`, `status`, `email` and `id` cannot be changed through the API by anyone, an admin included; invited and removed people read nothing; `anon` reaches nothing. Helpers `private.is_active()` and `private.is_admin()` in a `private` schema the API does not expose (`security definer`, `search_path = ''`, `PUBLIC` revoked). The migration also changes the default privileges for `postgres` in `public`, so later tables, sequences and functions grant nothing to `anon` or `authenticated` unless a migration says so; by default the local stack granted them everything. The seed makes Ana (admin), Beto and Caro active. Checked: `supabase db reset` rebuilds from zero; `supabase test db` passes 46 pgTAP tests (the trigger, the email sync, reads and refusals as an admin, a member, an invited person, a removed person, a removed admin and `anon`, column refusals including nobody making themselves admin, the username, display-name and active-needs-username checks, the cascade); `supabase db advisors` finds nothing at any level; through the local API with Beto's real token the directory comes back, his display name changes, his `role` is refused (403) and with no token the table is refused (401). `npm run types` regenerated the types; typecheck, lint, `npm test` (148), `npm run size` (unchanged) and `npm run e2e` (14) pass. Next: A2 (sign in).
- **2026-12-08** — A2 shipped: sign-in, the guard and this-device sign-out. `/login` (FMR's mark, the heading, email and password, "Entrar", a link to `/forgot-password`) built only from the design system, plus a new `InlineAlert` shown on `/design-system`; one message for a wrong pair, the same for an unknown email (Auth answers both `invalid_credentials`), the password cleared and focused; messages for no connection, too many attempts and removed access. A pathless `_app` layout guards every page but the four sign-in ones; the pages moved under it with their addresses unchanged. The guard decides from the stored session (`localStorage['fmroom-auth']`, the client's new fixed key), not the network: the first version awaited `getSession()`, and the build test showed why that fails, as supabase-js retries a refresh for up to 30 s offline behind a blank screen (read in its source). Sign-out uses `scope: 'local'` (the default signs out every device); a deliberate sign-out goes to a plain `/login`, any other session end keeps the page as `redirect`; the redirect is limited to paths inside the app. The sign-in mutation runs with `networkMode: 'always'`, so an offline attempt fails at once instead of being persisted with the password. Checked: typecheck, lint, `npm test` (176), `npm run build`, `npm run size` (first screen 166.7 kB of 220, CSS 6.75 kB of 20), `npm run e2e` (23, twice): the Done when (signed out `/c/anything` → `/login` → back after signing in, reload keeps you in, sign-out to `/login` with the cache owner, last channel and session gone), a session ended in another tab, `/login` while signed in, the wrong-password and unknown-email message, a hostile redirect, no sideways scroll at 360 and 1280, and on the production build offline with an expired token the app opens. Also once by hand in a browser, no console warning. First reading of budget 4 for the real sign-in page: 0.83 s cold, throttled (202 kB transferred). Playwright now runs two workers: with three, Chrome launches timed out under the local stack's load. Next: A3 (invitations).
- **2026-12-09** — Sign-in redesign, asked for with a reference image: one centered column, FMR's official vinyl logo (96 px) with "FMRoom" under it, labelled fields with leading icons, one full-width button, the link centered under it. My answers: the vinyl logo, spinning while loading; the button stays purple; the heading is for screen readers only; the forgot-password link stays; the app icon and the 24 px sidebar mark keep the monogram, because the record vanishes at that size on black (rendered to check). The logos I added were byte-for-byte the ones the monogram was cut from; they moved to `web/scripts/brand/` as sources, and only a 7.7 kB `vinyl-192.webp` is served (the 1.2 MB original would have been precached by every phone). Added to the design system and `/design-system`: `Vinyl` (turns at 33⅓ rpm while loading, stops under reduced motion, announced as "Cargando…"), a leading `icon` on `Input`, and themed autofill (the selected tint instead of the browser's blue). Checked: typecheck, lint, `npm test` (179), `npm run size` (first screen unchanged at 166.7 kB; CSS 6.99 kB), `npm run e2e` (24, including a held sign-in request proving the record turns at 1.8 s a turn and the person lands in the app; A2's Done when unchanged); screenshots at 360 and 1280 in both themes looked at, nothing to fix; built `/login` cold and throttled: ready at 0.83 s, the record painted at 1.0 s. Next: A3 (invitations).
- **2026-12-09** — The FMRoom name on the sign-in page is now a wordmark in Saira Stencil, FMR's display face (my pick of four rendered candidates). It is an SVG of the lettering, about 2 kB inline, not a web font: no download, the same on every device, the text colour in both themes, read as "FMRoom". Chrome set the word with the font's own kerning and fontTools drew the outlines at weight 800 and width 80, as on forestmr.com; the generator and the font's license (SIL OFL) are in `web/scripts/wordmark/`. Added to the design system and `/design-system`. Checked: typecheck, lint, `npm test` (180), `npm run e2e` (24), `npm run size` (first screen unchanged at 166.7 kB); the page looked at in both themes.
- **2026-12-09** — A3 shipped: invitations. The first Edge Function, `invite-member` (`withSupabase` with `auth: 'user'`, `@supabase/server` 1.10.0, Zod 4.6.7, type-checked with `deno check`): only an active admin (read from `profiles`) invites; 409 for an active or removed email; called again for someone still invited, Auth's own invite sends the email again (checked against the running server). The bilingual email (`supabase/templates/invite.html`, Spanish then English) links to `/accept-invite?token_hash=…&type=invite`, which verifies only when "Aceptar invitación" is pressed, so an email scanner cannot use it up. Then the person chooses a name, a username (checked as typed: the rule at once, availability after a pause) and a password (now at least 8 characters); the password is set first, then `accept_invitation()` makes them active. Two narrow `security definer` functions (`username_available`, `accept_invitation`) act only for the caller and are refused to `anon`. `/admin` is for active admins (the first `features/members` query) and has the invite form; the rest of the page is A6's. Links last 24 hours (my answer). Checked: `supabase db reset`; `supabase test db` 69 (23 new); advisors clean at every level; `deno check`; the function over HTTP (401, 403, 400, 409, 200 and again 200 with a second email); typecheck, lint, `npm test` (196), `npm run size` (first screen 168.7 kB of 220, +2 kB for the `/admin` guard in the route tree; CSS 7.03 kB), `npm run e2e` (31): the Done when (Ana invites a fresh `.test` address, the bilingual email arrives in Mailpit, its link → accept → `beto` refused as taken → a free username → in the app → signs out and back in with the new password), a member sent away from `/admin`, a made-up link, direct sign-up refused (`signup_disabled`), no sideways scroll at 360 and 1280. Also once by hand in a browser, no console warning. The stack was restarted once so the runtime serves the function. Next: A4 (password recovery).
- **2026-12-09** — A4 shipped: password recovery. "¿Olvidaste tu contraseña?" opens `/forgot-password` (the record, the wordmark, one email field, "Enviar enlace"); after any answer from Auth it shows the same message ("Si ese correo tiene cuenta en FMRoom, te enviamos un enlace. Vale 24 horas."), and only no connection or too many requests say anything else. The bilingual email (`supabase/templates/recovery.html`, set in `config.jsonc`) links to `/reset-password?token_hash=…&type=recovery`, which verifies only when "Continuar" is pressed; then a new password (at least 8; the same one as before is refused with its own message), saved with `updateUser` and followed by `signOut({ scope: 'others' })`, which revokes the other devices' refresh tokens (their current access token lives until it expires). A reload between the two steps keeps the form (a flag in session storage). A3's press-to-verify step became the shared `EmailLinkStart`, and the password field `NewPasswordField`. Checked: `/auth/v1/recover` answers `200 {}` for a known and an unknown email; typecheck, lint, `npm test` (216), `npm run build`, `npm run size` (first screen 169.3 kB of 220, +0.6 kB for the two pages' search rules in the route tree; CSS 7.03 kB), `npm run e2e` (37, 6 new): the Done when on a fresh person made through the real invitation path (ask from `/login` → the email in Mailpit → its link → Continuar → the same password refused → a new one → in the app → signed out, the old password refused with the usual message, the new one works), a session made before the reset can no longer renew, an unknown email gets the same message and no email, a made-up link offers a new one, no link points to asking for one, no sideways scroll at 360 and 1280; `supabase test db` 69 (no schema change). Also once by hand in a browser, reload included, with no console warning. Seeded passwords never change in tests. Next: A5 (my profile and settings).
- **2026-12-09** — A5 shipped: my profile and settings, and the first live topic. Settings has Perfil (picture, name, username checked as typed, "Guardar cambios"), Idioma, Tema and Cuenta. A picture is cut to its middle square in the browser, drawn at 384 px and encoded as WebP, or JPEG where the browser cannot make WebP (Safari returns a PNG instead, silently), stepped down in quality under 100 kB; only pixels leave the device, never the photo's metadata. It goes to a new public `avatars` bucket (100 kB, WebP or JPEG; an active person adds and removes files only in their own folder; no overwrites, each picture gets a new name), and a database rule keeps `avatar_path` inside the person's own folder. The language is saved in the profile and wins when the app opens, so it follows the person. The new `directory` topic: a trigger sends `profile_changed` (id, username, name, picture, role, status; never the email or the language) when one of those changes, through a `security definer` function in `private`, because `realtime.send()` turns any failure into a warning; active people may receive it, nobody may send. `lib/realtime.ts` is the one socket (topics joined private, events handed to features, a resync after every rejoin); the app shell starts it and loads the cached directory. The Done when was changed with my approval: the on-screen check moves to M2 (messages) and C5 (member panel). Checked: `supabase db reset`; `supabase test db` 105 (36 new: the bucket, uploads and removals for each kind of person, the path rule, the trigger's payload, who receives the topic); advisors clean; typecheck, lint, `npm test` (245), `npm run build`, `npm run size` (first screen 172.1 kB of 220, now counting the app shell's chunk; +2.9 kB, mostly `useQuery` entering the shell, which the sidebar needs anyway; the writes were moved to `api-writes.ts` and `mutations.ts` to keep 1.2 kB of upload and invitation code out of it; CSS 7.05 kB), `npm run e2e` (43, 6 new): a second client receives a change in under a second without the email; an invited person is refused the topic; in two browsers a new name, username and picture show at once and reach the other browser's cached directory with no reload; the picture is stored as WebP under 100 kB in Chrome, a second one removes the first, "Quitar foto" removes the file; English holds after a reload and on a second device; a text file is refused with a message; no sideways scroll at 360 and 1280 in both themes. Once by hand with Caro in a browser and Beto as a second client: each visible change arrived within a second, language changes sent nothing, no console warning. The A2 language test now uses a fresh person, because the language is saved in the profile. Next: A6 (company admin).
- **2026-12-09** — A6 shipped: the company admin page and removal. `/admin` lists everyone (active by name, then invited, then removed) with role and status badges and a menu per person: make admin or member, send the invitation again, remove (never on your own row, none for a removed person); removal asks once, naming the person. The database keeps at least one active company admin with a trigger, whoever makes the change; `set_company_role()` is for admins; `remove_person()`, callable only with the secret key, marks the person removed, deletes their `auth.sessions` rows (their refresh tokens go with them; there is no Auth API to sign someone out by id) and sends `access_revoked` on `user:<id>`, in one transaction; the new `remove-member` function calls it, then bans the person in Auth. Each person may receive their own `user:` topic while active. Open tabs leave through `access_revoked`, with two backups (a profile that comes back unreadable, or marked removed by the directory event). Access tokens now last 5 minutes (my approval): Realtime re-checks a socket only on join or a new token, so that is how long a tampered client could keep listening. Re-inviting a removed person stays refused in version 1. The "former member" and read-only direct message checks moved to M2 and M3, since there are no messages yet. Also fixed: a toast shown before the lazy toaster loaded was lost; `showToast()` now keeps it until the toaster is ready. Avatars got a `decorative` option for rows that print the name beside them. Checked: `supabase db reset`; `supabase test db` 132 (27 new: the last-admin rule against the owner role too, roles for each kind of caller, `remove_person` only for the secret key, sessions gone, the event sent, safe to repeat, the user topic); advisors clean; `deno check`; `remove-member` over HTTP (401, 403, 400, 400 for yourself, 404, 200, 200 again; afterwards the old token reads `[]`, the refresh token is refused, sign-in answers `user_banned`, tokens last 300 s); typecheck, lint, `npm test` (270), `npm run build`, `npm run size` (first screen 173.3 kB of 220, +1.2 kB; CSS 7.16 kB; the admin page's menu and dialog are a lazy chunk), `npm run e2e` (49, 6 new): the Done when (the removed person's open tab on `/login` with "Tu acceso a FMRoom fue retirado." within 2 s and its cache emptied, their saved token reads no rows, their refresh token is refused, signing in again shows the same message), making someone admin opens `/admin` to them without a reload and making them member sends them away, the last admin cannot step down, sending an invitation again sends a second email, no sideways scroll at 360 and 1280 in both themes. `npm run e2e:slow` (new, 5.8 min): a removed person's raw socket, token never renewed, received 34 events for 291 s after removal and none after its token expired at 300 s; that bound is now in `AGENTS.md` section 11. Once by hand in two browsers: promote, demote and remove, the removed tab on the sign-in page 288 ms after the confirm, no console warning on the admin's side. Next: C1 (channels in the database).
- **2026-12-09** — C1 shipped: channels in the database. `channels` and `channel_members` with the types `channel_kind`, `channel_role` and `notify_level`; names 1–50 characters, unique without regard to case among channels (archived included); topics up to 250 (my default, no limit was set); the channel id made by the browser, because an `INSERT … RETURNING` of a private channel is checked against the read rule before the trigger makes its creator a member (proved in the tests). Helpers in `private` (`is_member`, `is_channel_admin`, `can_see_channel`, `channel_kind`, `is_archived`, `is_active_person`, `is_member_of_topic`) so no policy reads its own table. Policies for every channel row of "Who can do what"; column grants plus a guard trigger say who changes which column (roles: the channel's admins; notifications: the person). Rules that span rows: a channel always keeps an admin (checked after each change under a per-channel lock); whoever joins a channel with no admin becomes its admin; a direct message has exactly its two people, and its key names them (a constraint trigger at commit); the creator becomes admin; archived at the database's clock. Live events: `membership_changed` on `user:<id>` and `channel_changed` on `channel:<id>`, whose receive policy (its active members) is brought forward from M1. `remove_person()` now hands a channel's admin role to the member who joined first and takes the person out of every channel but their direct messages. The seed has `general`, `produccion`, the private `direccion` and a direct message between Ana and Beto. Checked: `supabase db reset`; `supabase test db` 221 (89 new, for the company admin, a channel admin, a member, an active non-member, an invited and a removed person and anon: create, see, join, add, remove, roles, rename, switch, archive, leave, the last admin, direct messages, notifications, events, the topic policy, removal from FMRoom); advisors clean; types regenerated; direct requests with seeded tokens (a member's update of `general` changes nothing, Ana's works, Beto sees nothing of `direccion` or its members, Caro sees it); plans as Beto: `is_active` and `is_admin` run once per query, members found through the new `user_id` index (0.9 and 0.3 ms); typecheck, lint, `npm test` (270), `npm run size` (unchanged, 173.3 kB), `npm run e2e` (49). Next: C2 (the layout and the sidebar).
- **2026-12-09** — C2 shipped: the layout and the sidebar. `my_channels()`, run with my own rights, returns every channel and direct message I am in with my role, notify level, times and, for a direct message, the other person (the preview, author and counts are empty and 0 until M1, O1 and O2 replace its body with the same columns). The `_app` layout is now the shell: from 768 px the sidebar (18 rem, forge black) beside the page; on a phone one pane at a time, the list at the new `/channels`, every other page with a way back to it, `/` still opening the last channel. The sidebar: FMR's mark, a field that filters it without accents or capitals and offers "Buscar «…» en los mensajes" (`/search?q=`), Explorar canales and Tareas, Canales (private ones with a lock read as "Privado") then Mensajes directos (the person's picture), each by last activity, and me at the bottom (Settings); archived channels are left out (my choice); a skeleton only with nothing cached; one line and one action with no channel. The channel page has its header (the way back on a phone, lock or picture, name, topic) and says "Este canal no existe o no estás en él." for an address that is not mine. Live: `membership_changed` and a reconnect refresh the list; each channel's topic is joined for `channel_changed`, at most 90 (Realtime allows 100 per connection; written in `AGENTS.md`), by difference. Added to the design system: `NavItem` led by a picture, `IconLink`. Fixed on the way: A6's removal backup took a sign-out in another tab for a removal; the shell's three queries asked twice on an open (a 30 s `staleTime` now). Checked: `supabase db reset`; `supabase test db` 233 (12 new); advisors clean; `my_channels()` as Beto: 3.0 ms; typecheck, lint, `npm test` (286), `npm run size` (first screen 180.7 kB of 220, +7.4 kB: the sidebar is first-screen code, mostly the shell's own 2.9 kB chunk and small components now loaded on every page; CSS 7.28 kB), `npm run e2e` (57, twice): the Done when (the seeded channels and the direct message in order, exactly one `my_channels` request on a reload, the list painted from the device with the network off 44–46 ms after navigation start on the production build), both panes from 768 px, one pane and the way back at 360, a private channel's lock for Caro and its absence and not-found message for Beto, Beto added to `direccion` elsewhere sees it appear and go without a reload, the accent-free filter and message-search row, no sideways scroll at 360 and 1280 in both themes. Once by hand: no console warning. Next: C3 (create a channel).
- **2026-12-09** — C3 shipped: create a channel. A "+" beside Canales opens a dialog (loaded only when pressed): name, optional topic, Público or Privado (Público at the start, a line saying what each means). The creator becomes its admin, the channel is written into the sidebar's cache and opened, and the focus lands on its heading. My answer: names are unique among public channels only (a partial unique index), because an index over all channels told anyone whether a private channel with some name existed; `channel_name_available()` (run as the caller) checks a public name as it is typed, and "Ese nombre ya existe." blocks the send before anything goes out. "Checked as typed" is now one hook (`lib/use-availability.ts`) shared with usernames; `Dialog` takes where focus starts and returns. Browse is C4, so "the public one is in their Browse" was checked with the query Browse will run. Found and fixed on the way, both from C2's 30-second freshness: a sign-out followed by another sign-in in the same tab loaded nothing (a profile asked for with no session was cached as "nobody"; that is now an error), and a reopen within 30 s trusted the device's older copy (everything restored from the device is now asked for again once); each has a test proved to fail without its fix. Checked: `supabase db reset`; `supabase test db` 243 (10 new); advisors clean; typecheck, lint, `npm test` (295), `npm run size` (first screen 182.2 kB of 220, +1.5 kB: the "+" and the new words; the dialog is a lazy chunk; CSS 7.28 kB), `npm run e2e` (64, twice): the Done when (a fresh person creates a public and a private channel, each opens with its heading focused and sits in the sidebar, after a reload too; Beto's sidebar has neither and his own query for public channels finds the public one only), a taken public name sends nothing and a private one may repeat it, Cancelar returns the focus to "+", the dialog fits at 360 and 1280 in both themes, sign-out then sign-in as someone else in one tab, a channel joined while the app was closed shows on a reopen within 30 s; the sidebar offline 45–56 ms. Once by hand: no console warning. Next: C4 (browse and join).
- **2026-12-09** — C4 shipped: Browse and join. `browse_channels()`, run with my own rights, returns in one request the public, non-archived channels I am not in, with name, topic and member count, by name; `my_channels()` gained `member_count` (dropped and created again: a function's columns cannot change in place). `/browse`: a filter over name and topic without accents or capitals, one row per channel (name wrapping, topic on up to two lines, "N miembros", "Unirse" kept on the row at 360 px), a skeleton on the first load, "No hay canales para unirte." and "Nada coincide.". Joining writes the channel into the sidebar's cache, takes it out of Browse, opens it and focuses its heading; a refusal shows a toast and refreshes the list. The channel header shows "N miembros" from `my_channels()`, so opening a channel still asks nothing (budget 8); the member list itself is C5's panel, so the Done when's "first person's member list" was checked as that count rising live (agreed in the prompt). Checked: `supabase db reset`; `supabase test db` 255 (12 new); advisors clean; typecheck, lint, `npm test` (303), `npm run size` (first screen 183.0 kB of 220, +0.9 kB: the header's count and the new words; Browse is a lazy page; CSS 7.34 kB), `npm run e2e` (69): the Done when (a fresh person joins a fresh public channel from Browse after filtering it in capitals; it opens with its heading focused and is in their sidebar; the first person's header goes from "1 miembro" to "2 miembros" without a reload; it leaves the joiner's Browse), Caro's Browse has produccion with its topic and count and neither general nor direccion, opening a channel makes no request, a 50-character name and a 250-character topic fit at 360 and 1280 in both themes. Once by hand: Caro joined produccion and Ana's header went from 2 to 3 live, no console warning. Next: C5 (members and channel settings).
- **2026-12-09** — C5 shipped: members and channel settings. The header's member count is now a button (only the number on a phone, the whole "N miembros" read aloud) that opens a side panel; for the channel's admins and company admins a gear opens it on Ajustes. Miembros: one request when it opens, names and pictures from the cached directory (a change elsewhere shows at once), admins first, "Tú" on my row; "Agregar personas" (any member of a public channel; admins and company admins of a private one; never archived) with a picker that adds several; a menu on others' rows for admins (make admin or member, remove, no confirmation since it can be undone); "Salir del canal", disabled with the reason for the only admin. Ajustes: rename (a public name checked as typed, its own name kept), topic, Público or Privado, Save shown busy while a name is checked (also in Create, after a press during the check did nothing), and "Archivar canal" asking once; an archived channel keeps a quiet "Este canal está archivado." line and leaves the sidebar and Browse. A channel taken from me while I look at it says "Ya no estás en este canal." (an address that never was mine keeps its own line); leaving goes to the next channel. The panel loads on the first press; `channel_changed` refreshes an open member list. Design system: `Sheet` takes where focus starts and returns. No database change: every action is C1's policies. Open question added: how a company admin reaches a private channel they are not in. Checked: typecheck, lint, `npm test` (323), `npm run size` (first screen 184.8 kB of 220, +1.7 kB: the header buttons and about 20 words in the Spanish dictionary, which is first-screen code; the panel is lazy; CSS 7.36 kB), `npm run e2e` (77; the offline sidebar 102 ms under the full suite's load, 45–56 ms before), `supabase test db` (255): with two browsers and fresh people, a member adds someone who sees it in their sidebar live, an admin makes them admin and back and removes them, whose open conversation says "Ya no estás en este canal."; a member of a private channel has no Add, no row menu and no gear, and its admin adds people, which the member's open panel shows live; the only admin cannot leave and is told why, then with a second admin leaves and the app moves on; rename, topic and private and back reach the other browser's header and sidebar live, a taken public name is refused, archive leaves the sidebar and Browse; a company admin who is a plain member of a private channel adds people; a name changed elsewhere shows in the open panel; the panel fits at 360 and 1280 in both themes. Once by hand with Ana, Beto and Caro: no console warning. Next: M1 (messages in the database).
- **2026-12-09** — M1 shipped: messages in the database. `messages` (body up to 4,000 characters, a reply only within its channel, `search` left for O5) with the page index `(channel_id, created_at desc, id desc)`. Members read (a company admin only as a member); members send where they may write (not archived; in a direct message the other person still active), as themselves; the author edits; the author, a channel admin, or a company admin who is a member deletes, which the database stamps and empties; nobody hard-deletes (column grants plus a guard trigger). `send_message()`, run as the caller, stores a given id once with `on conflict (id) do nothing` and returns the stored message, refuses an empty body, a reply from another channel and an id someone else used, and refuses attachments until M6 replaces its body. `message_created` is sent at commit by a deferred constraint trigger (with the files, from M6; nothing for a rolled-back send), `message_updated` after an edit or a delete; a trigger keeps `channels.last_message_at`; `my_channels()` now gives the newest non-deleted message's preview and author. The seed has five invented messages, so the sidebars now order by real activity. Checked: `supabase db reset`; `supabase test db` 306 (51 new, for a company admin in and out of the channel, its admin, the author, another member, a non-member, invited and removed people and anon); advisors clean; plans as Beto with 5,000 messages in general: the newest page and a page 3,000 deep are both one index scan on the page index (0.52 and 0.23 ms), `my_channels()` 1.2 ms; two signed-in clients: the member receives `message_created` within a second with the message, the non-member is refused the topic and reads nothing, the same id sent twice is one message; typecheck, lint, `npm test` (323), `npm run size` (unchanged, 184.8 kB), `npm run e2e` (78; the sidebar order test updated to the seed's real activity). Next: M2 (channel messages).
- **2026-12-09** — M2 shipped: the conversation. `channel_messages()` returns a page of 50 before a given `(created_at, id)` in one request (ties broken by id; one index range). The list: newest at the bottom, day separators (Hoy, Ayer, or the date in the person's language), runs by author within 5 minutes, "Antiguo miembro" on a removed person's messages, "Mensaje eliminado", links (`http(s)` only, `noopener noreferrer`) and nothing else as markup, older pages on scroll with the position kept before paint, "Mensajes nuevos" when someone writes while I read further up, rows memoized with stable props. The composer grows to six lines; Enter sends and Shift+Enter breaks the line with a keyboard, Enter breaks it on a phone; a draft per channel kept on the device until sent. Sending: into a persisted outbox in the same frame, out through `send_message()`; "No enviado" with Reintentar and Descartar survives a reload, and failed messages go out again when the connection returns; offline, no request is even tried. Live: `message_created` and `message_updated` patch the conversation by id and the sidebar's row; a reconnect refetches the open conversation. "Sin conexión" under the header while offline. Only each conversation's newest page is written to the device; cache version raised to v2. Found and fixed on the way: the loading line pushed the list down (layout shift 4.07), and a row losing its header when the page before it loaded (0.25); both now 0. Checked: `supabase db reset`; `supabase test db` 315 (9 new); advisors clean; typecheck, lint, `npm test` (346), `npm run size` (first screen 191.1 kB of 220, +6.4 kB: the list and composer; CSS 7.49 kB), `npm run e2e` (87, twice). Budgets, on fresh people and channels: 6, my message on screen 23–32 ms after Enter, confirmed by the server 17–23 ms after Enter, in the other browser after 28–38 ms (both ways, within a second); on the production build at 4× CPU, 5, a channel seen before painted in 19 ms; 7, layout shift 0.0000 while 9 older pages loaded; 9, no task and no animation frame over 50 ms through 500 messages (the observer proven first); 8, opening a channel is one request (its newest page). Also: a send the server refuses shows "No enviado" and Reintentar sends it once, Descartar drops it; offline, a send survives a reload with the conversation and goes out exactly once when the network returns; a name changed elsewhere shows on that person's messages live; a removed person's messages show "Antiguo miembro"; a 4,000-character word fits at 360 and 1280 in both themes. Once by hand with Ana and Beto: 25 ms across, an offline reply that went out on reconnecting. Next: M3 (direct messages).
- **2026-12-09** — M3 shipped: direct messages. `open_dm()` runs as the caller: two insert rules let a person write a direct message's channel row (a key naming them and one other active person) and its two members (only the two the key names), and C1's commit check refuses anything but exactly those two, so only a function writing all three rows in one transaction can make one; it refuses myself and, when none exists yet, a person who is not active, and returns an existing one with a removed person. The unique key referees two presses at once: checked with two real database sessions, the second waited for the first to commit and got the same id, one channel, two members. Found on the way: `ON CONFLICT (dm_key)` counts as reading the column, so Postgres checked the new row against the read rule (refused before I am a member); a bare `on conflict do nothing` is the same here. The advisors flagged two insert rules per table; they are now one per table. In the app: a "+" beside Mensajes directos (always shown) opens "Nuevo mensaje directo" (find by name or username); another person's name on a message opens their card with "Enviar mensaje"; every other member's row in the panel has "Enviar mensaje"; a known conversation opens from the cache with no request; the header shows the person's @username and "Antiguo miembro"; the field reads "Escribe a {name}". A direct message with no message is listed only while it is open, so the other person sees it arrive with its first message (the seed's Ana–Beto one got an invented message). Checked: `supabase db reset`; `supabase test db` 356 (41 new); advisors clean; typecheck, lint, `npm test` (363), `npm run size` (first screen 191.8 kB of 220, +0.7 kB; the dialog and the card are lazy chunks of about 1 kB; CSS 7.54 kB), `npm run e2e` (91, twice with the final code; 4 new: the Done when, with the conversation in the other sidebar 35–46 ms after Enter and the reply back in 18–39 ms, and for a third person nothing in the app, by direct request or on the socket; the same conversation from "+", a name, the panel and either side, the second opening asking nothing; a removed person's conversation readable, refusing a new message, and a card offering nothing for a removed person with none; an empty one leaving the sidebar, the dialog and card fitting at 360 and 1280 in both themes); the sidebar rule's test proved to fail without it. Docker Desktop stopped once during a test run: the Mac was 9.1 of 10 GB into swap and the disk fell to about 3 GB free. Once by hand with Ana, Caro and Beto: Ana in Caro's sidebar 292 ms after Enter, the reply in 30 ms, no console warning. Found, not fixed: a tab opened with a session whose refresh is refused for good stays in an empty app instead of going to `/login` (the sign-out comes before the root listens). Next: M4 (edit and delete).
- **2026-12-09** — Fixed (020, found in M3's pass by hand): a tab opened with a stored session the server refuses for good (its refresh token revoked, say by a password reset elsewhere) stayed in an empty app retrying 401s instead of going to `/login`. supabase-js removes such a session and emits `SIGNED_OUT` while the client starts, before the root route listens; the root route now also re-runs the guards when its first event, `INITIAL_SESSION`, finds no session stored. Offline with an expired token nothing changes (the session stays stored). Checked: `npm test` (366, 3 new), typecheck, lint, `npm run size` (191.85 kB), Playwright: the new case (sign in, sign out everywhere over the API, an expired token, reload: on `/login?redirect=%2Fbrowse` and back after signing in) fails without the fix and passes with it; the sign-in, build (offline with an expired token) and admin specs pass (21). Next: M4.
- **2026-12-09** — M4 shipped: edit and delete. A message's actions (Copiar texto; Editar on my own; Eliminar on my own, or any as the channel's admin or a company admin who is a member, never in a direct message) open from a "…" shown on hover or focus (hidden on touch screens) and from a long press of 500 ms on a phone, in one lazy menu for the whole conversation (the design system's `Menu` gained a form opened from code, shown on `/design-system`). Editar puts the message in the composer under "Editando mensaje": Enter or Guardar saves, Escape or Cancelar brings the draft back, an unchanged save sends nothing. Eliminar asks once. Both are optimistic and roll back on a refusal (an edit's text goes back into the composer). An edited or deleted message refreshes the sidebar, so a deleted last message is no longer anyone's preview. The database: M1's rules, plus nobody edits or deletes in an archived channel (the update policy replaced; a line under "Who can do what"). With my approval the "files gone from storage" check moved to M6. Found and fixed on the way: a message waiting to be sent was lost when the device's cache came back slowly after a reload (an empty outbox written at start beat the saved one; a test that restores slowly proves it); and the end-to-end tests left every second-person window open until the end of a run, which filled memory and swap until the disk ran out (Docker stopped in M3). Checked: `supabase db reset`; `supabase test db` 364 (8 new); advisors clean; typecheck, lint, `npm test` (384), `npm run size` (first screen 194.4 kB of 220, +2.6 kB: the channel page +1.4 for the editing mode, the long press, the "…" and the wiring, the edit and delete writes +0.3, the words +0.2, the toast helper now imported by the page; the menu and the dialog are a 1 kB lazy chunk; CSS 7.63 kB), `npm run e2e` (96, twice in a row, free disk never under 4.3 GB; 4 new: the Done when with the edit in the other browser 26–46 ms after Enter and the delete under 300 ms, a member offered only Copiar texto, the channel's admin deleting but not editing, a member's own request to edit another's message changing nothing; Escape and the draft, no request for an unchanged save, a refused edit rolled back with its text kept; a long press on a 360 px touch screen; the sidebar preview after a delete and an archived channel offering only Copiar texto); budget 7 0.0000 and budget 9 no task over 50 ms with a "…" on every row. Once by hand with Ana, Beto and Caro: the edit across in 35 ms, the delete in about 300 ms, the focus on the heading after deleting and back on the "…" after Escape, no console warning. Next: M5 (replies).
- **2026-12-09** — M5 shipped: replies. Responder (first in a message's actions, where I may write) shows "Respondiendo a {name}" and the original's text above the composer, Escape or ✕ gives up and the draft stays; the reply goes through the outbox with its quote on screen at once. The quote is built by the database: `message_json()` now carries `reply_to` (id, author, first 140 characters, time, deleted), so pages, sends and live events all draw it, and an edit or a delete of the original updates every cached quote live ("Mensaje original eliminado"). Pressing a quote goes to the original: `channel_messages_through()` brings everything between the oldest loaded message and it in one request, rounded to whole pages of 50, at most 1,000, appended to the conversation's pages; the original comes to the middle, takes the focus and is marked for 1.5 s (opacity only). Cache version v3. Found and fixed on the way: a long press opened the actions while the finger was down and the release closed them at once (now they open on release, the row marked while held), and once rows became focusable the delete dialog handed the focus back to the deleted row. Checked: `supabase db reset`; `supabase test db` 382 (18 new: the quote, 140 characters, deleted; three pages back in 150 rows from the cursor, newest first; nothing already loaded, from another channel, for a non-member or a removed person; the 1,000 cap); advisors clean; as Beto with 5,500 messages a page with replies is one index range in 1.2 ms and 1,000 back is one request in 35 ms; typecheck, lint, `npm test` (396), `npm run size` (first screen 196.0 kB of 220, +1.6 kB: the quote in rows, the reply line and the going-to logic; CSS 7.75 kB), `npm run e2e` (101, twice in a row, free disk never under 5.5 GB; 5 new: the Done when with the quote in the other browser 45–52 ms after Enter and an original three pages back reached with exactly one request, `channel_messages_through`, focused and marked; quotes following an edit and a delete live; Escape keeping the draft and no Responder when archived; the reply line and a 4,000-character original's two-line quote at 360 and 1280 in both themes); budgets 5 (20 ms), 6, 7 (0.0000) and 9 (no task over 50 ms) with every fifth of the 500 messages a reply. Once by hand with Ana and Beto: the quote across in 45 ms, the original focused and marked then unmarked, the deleted quote in both, no console warning. Next: M6 (pictures and files).
- **2026-12-09** — M6 shipped: pictures and files. Attach from the paperclip, by dropping on the conversation or pasting a picture; up to 10, 25 MB each, refused by name before any upload. Pictures are drawn again on the device (a 2,560 px copy and a 640 px small copy, WebP or JPEG, rotation applied, location and other metadata never leaving the device); everything else goes as it is. Each upload shows its progress in the tray above the field and can be cancelled; up to 6 MB in one request, beyond it resumably in 6 MB chunks with our own small TUS client (no dependency), going on after a dropped chunk. Send pressed while uploading sends when they finish. In a message, pictures sit in a box reserved from their stored size (320 × 320 at most; several as tiles) and open full size in a new design-system `Lightbox`; files are a card (name, type, size) that downloads under its name. Addresses are signed in one request for the whole conversation and never written to the device. The database: `attachments` (with `position`, `attachment_kind`), the private `attachments` bucket (upload into a message's folder before it exists, read for members of a non-deleted message, remove your own unsent upload), `send_message()` with files (sizes read from storage, an empty body allowed with files), `message_json()` with them. A deleted message's files and uploads never sent (after 24 hours, daily at 04:00 UTC with `pg_cron`) are removed through the Storage API by a fourth Edge Function, `cleanup-attachments`, which the database calls through `pg_net` with a one-time request it confirms through `claim_cleanup()` (secret key only): no key is ever stored in the database (my approval). P1 gains the cloud's `project_url` and the function's deploy. Found and fixed on the way: a file with `"waveform": null` was refused (JSON null is not SQL NULL); a finished resumable upload was ended (`DELETE`) when its message was sent; and, from M2, the list moved (0.0162) whenever a conversation's oldest page was short, because the loading area above it went away in the same frame (hidden by a budget test with exactly 500 messages; now 504). Checked: `supabase db reset`; `supabase test db` 425 (43 new: uploading for each kind of person, sending with files, reading after, deleting, one-time claims, the sweep, the daily job); advisors clean; `deno check`; the function over HTTP (404 with no or an unknown request; a real request from `pg_net` removed the file, `{"removed":1}`); typecheck, lint, `npm test` (412), `npm run size` (first screen 199.6 kB of 220, +3.6 kB: the paperclip, the waiting line, pictures and file cards in rows, the drop zone, the viewer's wiring; the upload work, the tray and the viewer are lazy chunks of 1.7, 0.9 and 0.7 kB; CSS 7.91 kB), `npm run e2e` (109, twice in a row, free disk never under 5.7 GB; 8 new: the Done when (a picture and a PDF in one message in the other browser with no layout shift while the picture loads, a 30 MB file refused with no request, a non-member refused the address, a delete removing the files from storage); progress and cancel; send while uploading; a 13 MB file in three chunks surviving a dropped one; drop and paste; the viewer and a named download; the daily sweep; opening a channel with pictures is its page plus one signing request (budget 8); the tray, pictures and a card at 360 and 1280 in both themes); budget 7 0.0000 and budget 9 no task over 50 ms with pictures among the 504 messages, budget 5 21 ms, budget 6 12–14 ms on screen. Once by hand with Ana and Beto: across in 38 ms, the picture in its 320 × 200 box, the full copy 1600 × 1000, the download named, a delete leaving the bucket empty (`{"removed":3}`), no console warning. Next: M7 (voice notes).
- **2026-12-09** — M7 built; its box waits for the Safari half of its Done when, which is mine to do by hand. Voice notes: the microphone (asked only after a press) opens a recorder (a lazy 2.5 kB chunk) showing the time and the level, then Enviar or Descartar; at 5:00 it stops by itself and keeps the note. Recorded as MP4 with AAC, which the installed Chrome 158 and Safari both record (asked with `isTypeSupported`), WebM/Opus only as a fallback; 64 kbit/s. Its length is measured with the clock and its 48 peaks come from an `AnalyserNode` on the same stream, so a note draws before anything is downloaded. It goes as its own message, answering what the composer answered; the typed draft stays. The player plays and pauses, seeks on its bars (a slider: arrows 5 s, Home, End), goes 1×, 1,5×, 2×, and one note plays at a time; nothing is signed until play is pressed. A refused microphone says how to allow it in Chrome, Safari and on an iPhone, with "Intentar de nuevo". The database gains one rule: a voice note has a length and 1–200 peaks. Found on the way: the recording timer rounded (3.5 s read 0:04): running clocks now count whole seconds; the budget test, run beside a Chrome recording audio, measured a 54 ms task, so the budgets now run after every other test; and two tests raced their page (a channel link clicked while the list loaded, a reload before the language was saved). Checked: `supabase db reset`; `supabase test db` 430 (5 new); advisors clean; typecheck, lint, `npm test` (424), `npm run size` (first screen 201.5 kB of 220, +1.9 kB: the player and the microphone; CSS 8.01 kB), `npm run e2e` (115, twice in a row, free disk never under 5.5 GB; 6 new, in Chrome with its fake microphone: a note recorded with the time and level moving, stored as `audio/mp4` with its length and 48 peaks, shown with its bars and length before any audio request, played, 1,5× and 2×, seeking 5 s, played to the end; one at a time; Discard sends nothing; a refused microphone; the 5-minute limit with Playwright's clock (300000 ms stored); the panel and a note at 360 and 1280 in both themes); budgets 5 (22 ms), 6, 7 (0.0000) and 9 (no task over 50 ms) with voice notes and pictures among the messages. Chrome's steps by hand with its fake microphone (no real voice): 0:05 and 48 bars before playing, playing at 1.5, the blocked microphone explained, no console warning. Waiting: in Safari, play a note recorded in Chrome, and record one that Chrome plays. Next: tick M7 once that is confirmed, then O1 (unread markers).
- **2026-12-09** — M7 ticked: I checked the Safari half by hand. A note recorded in Chrome played in Safari and one recorded in Safari played in Chrome, each showing its bars and length before it was played. Messaging (M1–M7) is complete. Next: O1 (unread markers).
- **2026-12-09** — O1 shipped: unread markers. `my_channels()` counts others' messages after my read marker, not deleted, up to 100 ("99+"); a live message from someone else raises the row's count at once (bold, with the count, D1's `NavItem`); the app's icon shows the total where the device allows it (`setAppBadge`; muted and archived conversations left out). Opening a conversation shows "Nuevos" above the first message that was unread when it opened, never above my own nor above what arrives while I look. Once the newest message has been on screen with the tab visible, the conversation is read: the count clears at once and `mark_read(channel_id, through)` moves my marker to that message's own server time, never backwards and never past the database's clock (with my approval this replaced `mark_read(channel_id)`, which would have taken a message stored a moment earlier as read); only the person changes their marker (guard and grant); my other sessions hear `read_changed` on `user:<me>`. Found on the way: "Nuevos" first showed above a message arriving while I was looking at it. Checked: `supabase db reset`; `supabase test db` 445 (15 new: the count, the cap, mark_read forward only and clamped, only my row, refusals for non-members, invited and removed people, read_changed to me only); advisors clean; as Beto with 5,000 unread messages `my_channels()` in 2.5 ms; typecheck, lint, `npm test` (435), `npm run size` (first screen 202.3 kB of 220, +0.9 kB; CSS 8.02 kB), `npm run e2e` (117, twice in a row, free disk never under 5.6 GB; 2 new: the Done when in two sessions of one person, the count in both after 84–145 ms, a reload keeping 2, opening clearing both within 89 ms of the click, a reload keeping it read, "Nuevos" above the first new message, the icon badge following the total; my own messages never counting and a message arriving in the open conversation read at once); budgets 5 (23 ms), 6, 7 (0.0000) and 9 unchanged. Once by hand with Ana in two windows and Beto: 2 in both windows, kept after a reload, "Nuevos" above Beto's first, both cleared on opening, no console warning. Next: O2 (@mentions).
- **2026-12-09** — O2 shipped: @mentions. The database writes `mentions` from the body: on a send (after insert) and again on an edit (before update, after the guard by name; none once deleted). A mention is `@username` in the lowercased body, not inside an email address, a trailing `.` read as punctuation, of an active member of the conversation who is not the author; anything else stays plain text. `mentions` is readable by the conversation's active members, and nobody signed in may insert, change or delete a row (select is the only grant). Each message as the app holds it carries `mentions` (ids), so pages, sends and live events draw chips with no request. `my_channels()` counts my unread mentions up to 100. The first version joined `messages` and took 42 ms with 5,000 messages, so `mentions.created_at` now copies the message's time, and the count is one index range (2.9 ms; the data model says so). In the app: typing `@` opens a list of the channel's members, filtered without accents or capitals on username and name words, at most 8, as a combobox the field keeps driving (↑ ↓, Enter or Tab, Escape, or a press); a lazy 0.8 kB chunk, and the members are asked for only once `@` is typed. A mention in a message is a chip, mine in ember. A live message that mentions me raises the row's ember count at once, and reading clears it with the unread count. Checked: `supabase db reset`; `supabase test db` 463 (18 new: members only, never the author, a non-member, a removed person or an email; a trailing period; the event; an edit and a delete rewriting; counts and the cap; no insert, update or delete for anyone signed in; a non-member reads none); advisors clean; typecheck, lint, `npm test` (446), `npm run size` (first screen 203.6 kB of 220, +1.3 kB: chips in rows, the composer's list wiring and the words; CSS 8.04 kB), `npm run e2e` (121, twice in a row, free disk never under 4.7 GB; 4 new: the Done when (chosen from the list with Enter, the mention count in the other browser after 40–49 ms, an ember chip on opening, both counts cleared, a hand-made `POST /rest/v1/mentions` refused); a member's name typed whole becomes a chip while a non-member's stays text; an edit taking the name out removes the chip live; the list at 360 and 1280 in both themes); budgets 5 (21–23 ms), 7 (0.0000) and 9 (no task over 50 ms) with a mention in every tenth of the 500 messages. Once by hand with Ana and Beto: `@be` offered Beto and became `@beto `, Beto's `general` showed an ember 1 and the chip in ember, `@caro` in produccion opened no list and stayed text, Ana's edit took the chip away in Beto's view 41 ms later, no console warning. Next: O3 (notification level and muting).
- **2026-12-09** — O3 shipped: notification level and muting. A bell in every conversation's header (not in an archived channel) names my level ("Notificaciones: Solo menciones") with its icon (a bell, an @, a muted bell) and opens a lazy 0.5 kB menu, "Notificarme de": Todos los mensajes, Solo menciones, Silenciado, the current one checked; choosing closes it and gives the focus back to the bell. Channels start on Solo menciones and direct messages on Todos los mensajes (since C1 and M3). The choice is written into the sidebar's cache at once and stored in `channel_members.notify` (C1's grant, policy and guard already allowed only the person); a refusal puts the old level back with "No se pudieron cambiar las notificaciones.", and nothing is kept to replay offline. New: `notify_changed` on `user:<me>` (`{channel_id, notify}`, only when the level changed, sent by a trigger), which patches that row on my other devices with no request; the data model's topic table says so. With my answer, Solo menciones looks the same as Todos los mensajes in the sidebar (bold with the counts); Silenciado drops the bold and the counts, shows the muted bell and keeps a quiet dot for mentions (D1's `NavItem`), and stays out of the icon badge (O1); the counts are kept, so unmuting shows the true numbers. The design system's `Menu` gained a choice group (Base UI's radio items), shown on `/design-system`. Checked: `supabase db reset`; `supabase test db` 485 (22 new: each level set on my own row, a channel admin, a company admin, another member, the other person in a direct message, invited, removed and anon changing nothing or refused, the starting levels, the event with each new level and none for the same level, a role change or anyone else; C1's "no event" test narrowed to "nothing for anyone else"); advisors clean; with seeded tokens, Beto's request for Ana's row in general matched nothing and Ana's own changed it; typecheck, lint, `npm test` (459), `npm run size` (first screen 204.5 kB of 220, +1.0 kB: the bell's two icons, the six words, the button and the live handler; the menu and its write are lazy; CSS 8.04 kB), `npm run e2e` (128, twice in a row, free disk never under 5.0 GB; 7 new: the Done when in two sessions of one person (muted in the other session 226–236 ms after the choice, proved to fail without the `notify_changed` listener; messages counted but shown nowhere and left out of the badge; a mention only a dot; the level kept after a reload; back to all from another device with 2 unread and 1 mention shown at once and the badge at 3; mentions only drawn the same), a direct message starting on all and a channel admin's request for my row refused, the keyboard, a refused write rolled back with the toast and the current level sending nothing, no bell when archived, the header and menu at 360 and 1280 in both themes); budgets 5 (22–23 ms), 7 (0.0000) and 9 (no task over 50 ms) unchanged. Once by hand with Ana in two windows and Beto: general muted in the other window 68 ms after the choice, the focus back on the bell, Beto's message counted nowhere and his mention a dot in both, Todos los mensajes kept after a reload, the direct message on Todos los mensajes, no console warning. Next: O4 (push notifications).
- **2026-12-09** — O4 built; its box waits for the Done when, which is mine to do by hand in my own Chrome (a Chrome started by automation gets a push address Google's push service refuses at once, 410, so no automated run can reach it). Settings has "Notificaciones en este dispositivo": the permission is asked only inside the press; a switch with one line; blocked says how to allow it in Chrome and Safari; an iPhone or iPad outside the installed app gets the two steps (Compartir, «Agregar a inicio»); a browser without push gets one line. On, the browser subscribes with our VAPID key and the device is stored in `push_subscriptions` (an address another person left on this browser is ended and a new one made); off and sign-out delete it and end the subscription, and any sign-out or a different person ends it on the device. When a message is stored, a deferred trigger asks `send-push` (`pg_net`, a one-time request, no key in the database, as M6) only if someone might be told; the function claims it through `claim_push()` (secret key only), where SQL decides who: the conversation's active members but the author, at Todos los mensajes, or at Solo menciones when mentioned, never muted, never with the conversation open and in focus. "In focus" is the new `channel_focus`: the open conversation notes itself while the tab is visible and the window focused, renewed every 30 s, cleared on blur, hide or leaving, and lapsing 45 s after the last note by the database's clock (a closed tab leaves it that long). The text is in the receiver's language (who, where, the first line; "Envió una foto" and the like for a message with only files), encrypted to each device with our own Web Push code on WebCrypto (RFC 8291 and 8292, no dependency, checked against the RFC's own worked example byte for byte), sent with TTL 1 hour; a device the push service says is gone (404, 410) is deleted. Endpoints must be a known push service's (Chrome's, Firefox's, Apple's, Windows'), so no one can make the function call an address of their choosing; the local seed adds the tests' own push service. The worker shows every push (one per conversation, a newer one replacing it; an unreadable one still shows "FMRoom") and a press focuses the open app, which opens the conversation through the router, or opens a window there. With my answer, budget 8 counts the reads that bring a conversation to the screen; writes after it is shown (`mark_read()`, the focus note) are not counted. Local VAPID keys made by `web/scripts/vapid-keys.ts` into the git-ignored `supabase/functions/.env` and `web/.env.local`; P1 now lists the cloud's own pair and the deploy. Checked: `supabase db reset`; `supabase test db` 528 (43 new: devices and focus for each kind of person, a foreign, look-alike and internal address refused, `until` by the database's clock and never sent by the browser, the rule for every level, the author, a removed member, a non-member, current and lapsed focus, each device, the language, a deleted message, a direct message, the queue only when someone might be told, the call carrying no key, the claim once and within 10 minutes, the text's parts, `remove_person()` deleting devices and focus); advisors clean; the queue's check 0.2 ms; `deno check` and `deno test` (4: a round trip, a new key each push, the VAPID token, the RFC's example); typecheck, lint, `npm test` (483), `npm run size` (first screen 205.5 kB of 220, +0.9 kB: the focus note, the worker's open message and the sign-out step; turning on and off is in Settings' chunk and loaded after idle for a device already on; CSS 8.04 kB), `npm run e2e` (135, twice in a row on the final code, free disk never under 5.9 GB; 7 new: through the tests' own push service, decrypted and its VAPID token verified, a mention reached it 83–330 ms after the send, in Spanish and in English, a plain message only at Todos los mensajes, muted told nothing, a direct message under the author's name, the author never, a 410 deleting the device; nothing while the conversation is in focus and the next mention once he left it, proved to fail without the focus note; Settings asking permission only on the press, on, a real mention arriving, off and sign-out forgetting the device; blocked and iPhone; the section at 360 and 1280 in both themes; the built worker showing a delivered push, replacing it, showing an unreadable one, and the app opening the conversation the worker names); budgets 5 (23–25 ms), 7 (0.0000) and 9 (no task over 50 ms) unchanged. Waiting: in my Chrome at `http://localhost:4173` (the build), Beto turns notifications on; Ana's mention raises a notification with Chrome in the background and none with `general` in focus; pressing it opens the channel. Next: tick O4 once that is confirmed, then O5 (search).
- **2026-12-09** — O4 ticked: I checked the Done when by hand in my own Chrome at `http://localhost:4173` with Google's push service. The first try showed nothing although `send-push` answered `{"sent":1}` three times (the push service took each one): macOS was not allowing Chrome's notifications. Once allowed in System Settings, the notification arrived with the app in the background. Next: O5 (search).
- **2026-12-09** — O5 shipped: search. `/search` has one field (the address follows it after 250 ms), two tabs, Mensajes and Archivos (newest first, 50 at a time with "Ver más resultados"), each result with its conversation, author and day and time and the match marked (`Highlight`, a new design-system piece: a tint and a heavier weight), and "Solo en #canal" when opened from a conversation (the sidebar's message search now carries it). Words match by their start without regard to accents or capitals ("cancion" and "CANC" find "canción"); file names (pictures and files, not voice notes, whose names are the app's) on any part. Pressing a result opens its conversation at the message, focused and marked, as a quote does; with my answer, up to 1,000 messages back, and jumping anywhere is in Later. `search(query, channel_id, kind, before_created_at, before_id)` runs as the caller, with a new fixed set `search_kind`. Two things found while building, both in the data model and AGENTS.md: the body's words are an expression index, not a column, because `channel_messages()` passes whole rows and a whole-row reference needs `select` on every column; and under row-level security Postgres will not use an index for `@@` or `LIKE` (not leakproof), so an ordinary member's search read every message (290 ms at 50,000): two `security definer` helpers in `private` use the indexes with the read policy's own rule and return only ids, which `search()` reads through the policies. Also fixed: two loads of older messages at once (a double press on a quote, or an effect run twice) appended the same rows, drawing a message twice. Checked: `supabase db reset`; `supabase test db` 561 (33 new: accents and capitals both ways, the start of a word and not its middle, every word, an address's host, one conversation, fewer than 2 letters, quotes and tsquery syntax never raising, pages by the cursor, files on any part, never a voice note or a deleted message's file, and only what each kind of person may read: a non-member of a private channel, a company admin who is not a member, invited, removed, the two people of a direct message, anon refused); advisors clean; as Ana with 50,000 messages, a rare word 3 ms, a common one 3–9 ms, a file part 2 ms, a common file word 22 ms; typecheck, lint, `npm test` (495), `npm run size` (first screen 206.8 kB of 220, +1.4 kB: ten words in the Spanish dictionary and the search rules in the route tree (+0.8), the conversation's `at` (+0.5); the page is lazy; CSS 8.06 kB), `npm run e2e` (139, twice in a row; free disk fell to 3.1 GB, see below; 4 new: the Done when through the API with 50,000 messages, the message in 12–31 ms and the file in 9–32 ms over 5 searches each, a word in 5,000 of them in 13–24 ms, nothing from Beto's private channel; from the sidebar to the message with marks, "Solo en #canal", Files and "Nada encontrado.", the result opening three pages back, focused and marked; the page at 360 and 1280 in both themes); budgets 5 (24–28 ms), 6 (on screen 7–27 ms, confirmed 23–78 ms), 7 (0.0000) and 9 (no task over 50 ms). Once by hand with Ana, Beto and Caro: "cancion" found Caro's seeded message with "canción" marked, "CANC" the same, "xyz" nothing, "Solo en #general" kept only general's, a press opened general at the message, Beto found nothing of Caro's message in direccion and Caro found it, no console warning. Free disk is down to 3 GB (Docker's disk image keeps what the 50,000-message runs wrote). Next: O6 (tasks).
