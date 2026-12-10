# 030 — Tasks

## Goal

A conversation keeps its own to-do list:

- **A task** has a title, an owner (a member of the conversation), an optional due date and a status: Por hacer, En curso, Hecha.
- **Created from the conversation's task panel**, or from a message's actions ("Crear tarea": the message's text becomes the title and the task links back to the message).
- **The panel** lists the conversation's tasks; `/tasks` lists mine across conversations.
  - Both group by status and order by due date.
  - An overdue task says "Vencida" with an icon, never by color alone.
- **Live:** every change reaches everyone in the conversation (`task_changed`).
- **Being given a task notifies its owner as a mention would:** a push, at the owner's levels, never when muted, never while they have that conversation in focus, never for a task I give myself.

## Feature

**O6 — Tasks.** Done when:

- a task made from a message in one browser appears in the other's panel and in its owner's `/tasks`;
- moving it to Done shows in both;
- a due date of today reads as today in Medellín.

## Docs read

- **The data model:**
  - `tasks` (`id`, `channel_id`, `title`, `owner_id`, `due_date` a date with no time, `status`, `source_message_id`, `created_by`, `created_at`, `updated_at`, `completed_at`);
  - task status `todo`, `doing`, `done`;
  - `task_changed` on `channel:<id>` with the full task;
  - `send-push` "when a task is given to someone".
- **"Who can do what":**
  - create a task, edit it and change its status: any member (a company admin only as a member);
  - delete a task: its creator, the conversation's admins, a company admin who is a member;
  - nobody outside the conversation.
- **AGENTS.md §11:** "A plain date is not a moment": `new Date('2026-12-08')` is midnight in London, still 7 December in Medellín. A due date is formatted from its parts, against today's date read from the device's own clock and zone.
- **PostgreSQL:** a `date` column; `current_date` is in the server's zone (UTC on Supabase), so "overdue" is decided in the browser, in the person's zone, never in SQL.
- **Supabase:** nothing new. Realtime Broadcast from a trigger, as O1–O4.

## Code inspected

- **The channel panel** (`channel-panel.tsx`): a `Sheet` with `Tabs` (`members`, `settings`), opened from the header's member count and gear; lazy.
- **The message actions** (`actions.ts`, `message-actions.tsx`): one menu for the conversation, lazy. A new action fits beside Responder.
- **`useMessageTopics`** joins each conversation's topic once (at most 90) with `listen()`; `lib/realtime.ts` shares one join per topic, so tasks add a listener to the same topics.
- **O4's push:**
  - `private.push_requests` (a message id);
  - `claim_push()` returns `{ message, recipients }`;
  - `send-push` writes the text (`send-push/text.ts`).
  - A task joins the same path with its own text.
- **The design system:** `Sheet`, `Tabs`, `Select`, `Input` (`type="date"`), `Menu` choices (O3), `Badge`, `Avatar`, `EmptyState`, `Skeleton`.
- **`lib/format.ts`:** `dayLabel()` is for moments. Due dates need their own function.
- **The 50,000-message search test (O5)** writes and deletes 50,000 rows on every full run. Free disk is at 3 GB.

## Decisions and assumptions

- **The browser makes a task's id** (as messages and channels): a create can be repeated safely, and no `RETURNING` is needed.
- **The database sets the rest:**
  - `created_by` (the caller), `created_at`, `updated_at`;
  - `completed_at`: set when the status becomes `done`, cleared when it leaves `done`.
- **The owner** must be an active member of the conversation when the task is given (a trigger, `23514`). A task whose owner later leaves or is removed keeps them, drawn as a former member, and can be given to someone else.
- **`source_message_id`:**
  - a message of the same conversation (a check, as replies);
  - a task made from a message deleted later keeps the task and loses the link (the deleted message shows "Mensaje eliminado").
- **An archived conversation's tasks are read-only,** as its messages (M4); I am assuming the same rule.
- **Direct messages have tasks too:** a direct message is a channel (decided in M3), and either person may be the owner.
- **Editing:**
  - any member changes the title, owner, due date and status (column grants);
  - deleting is the creator's, the conversation's admins' or a company admin's who is a member, and it really deletes the row (a task has no "deleted" state to keep).
- **Live:** `task_changed` on `channel:<id>` carries the task, or `{ id, channel_id, deleted: true }` for a delete. A trigger sends it through a `security definer` function in `private`, as every broadcast.
- **The push ("as a mention would"):**
  - when a task is created with an owner other than its creator, or its owner is changed to someone other than the person changing it;
  - the owner is told at `all` or `mentions` (never at `none`), not while the conversation is in focus (O4's `channel_focus`), only as an active member;
  - `private.push_requests` gains `task_id` and `actor_id` (a request is a message or a task);
  - `claim_push()` returns `{ found, task: { channel_id, kind, channel_name, actor_name, title }, recipients }` for one;
  - `send-push` writes "Ana te asignó una tarea en #general" / "Ana gave you a task in #general" (a direct message: "Ana te asignó una tarea"), with the task's title as the body;
  - the worker opens the conversation, as for a message.
- **The panel:**
  - a third tab, **Tareas**, between Miembros and Ajustes, opened from a new header button (a list icon, "Tareas"; 44 px; on a phone between the member count and the bell);
  - the tab: a "Nueva tarea" form at the top (title, owner chosen from the members, due date, the status starting at Por hacer), then three groups;
  - each row: the title, the owner's picture and name, the due date ("Hoy", "Mañana", "Vencida · 3 dic", or the date) and the status (a menu of three choices, O3's `Menu` choices);
  - a row's menu: Editar (the form, filled in), Ver mensaje (when it came from one: the conversation at that message, as a search result), Eliminar (when allowed, asking once).
- **From a message:**
  - "Crear tarea" in the message's actions (where I may write) opens the panel on Tareas with the form filled: the title from the message's text (its first 200 characters, one line), the owner me, the source the message;
  - for a message with only files, the title starts empty.
- **`/tasks` ("Mis tareas"):**
  - my tasks in every conversation I am in, the same three groups, each row also naming its conversation;
  - the row opens the conversation, and its status menu moves it;
  - one request (a select of my tasks), refreshed live through the conversations' topics.
- **Order:**
  - by due date (no date last), then by creation time;
  - the Hechas group by `completed_at`, newest first, showing the 20 most recent (with "Ver todas", lest done tasks bury the page).
- **Due dates in the person's own day:**
  - `dueLabel(due, now, locale)` in `lib/format.ts` builds the date from its parts and compares it with today's date from the device's clock and zone;
  - overdue means before today, and not done;
  - the date input is the browser's own (`type="date"`), so a phone shows its native picker.
- **Caches:** the conversation's tasks are `['tasks', channelId]` and mine `['tasks', 'mine']`, both persisted (small, painted from the device). A live event patches both by id; a reconnect asks again.
- **Disk:** the 50,000-message search test (O5) becomes `@slow` (run by `npm run e2e:slow` with the other slow test), so a normal full run no longer writes 100,000 rows twice per feature. It stays the O5 check, run again in P3.

## What this task teaches

- **Row-level security, per action:** a task can be read, created and edited by any member, but deleted only by its creator or an admin. That is four policies with different rules, plus column grants (nobody sets `created_by` or `completed_at`), plus a trigger for what spans rows (the owner must be a member). In MongoDB this would be route code; here a direct request with a member's token is refused by the database itself.
- **A date that is not a moment.** `due_date` is a `date`: the browser never turns it into a `Date` at midnight UTC (which in Medellín is the evening before). It compares year, month and day with today's, read in the device's own zone. Rejected: a `timestamptz` at midnight, which would read as the wrong day for anyone not at UTC.
- **One push path, two kinds of request.** The same one-time request, claim and function now serve a task as well as a message. Who is told is still decided in SQL, tested in pgTAP.

## Files to touch

- `supabase/migrations/<new>_tasks.sql`: the `task_status` type, `tasks`, its triggers, policies and grants, `task_changed`, the push for tasks (`push_requests` columns, `claim_push()` replaced).
- `supabase/tests/database/tasks.test.sql` (new); `push.test.sql` (task requests).
- `supabase/functions/send-push/index.ts`, `text.ts`: the task text.
- `web/src/features/tasks/`: `api.ts`, `api-writes.ts`, `queries.ts` (+ live), `mutations.ts`, `task-panel.tsx` (the tab, lazy), `components/TaskForm.tsx`, `components/TaskList.tsx` (+ tests).
- `web/src/lib/format.ts` (`dueLabel`, `taskStatusLabel`) + tests.
- `web/src/features/channels/channel-panel.tsx` (the tab), `components/ChannelHeader.tsx` (the button).
- `web/src/features/messages/actions.ts`, `message-actions.tsx` (Crear tarea).
- `web/src/routes/_app.c.$channelId.tsx`, `_app.tasks.tsx`, `_app.tsx` (task topics).
- `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/e2e/tasks.spec.ts` (new); `web/e2e/search.spec.ts` (`@slow`).
- `CLAUDE.md` (data model), `AGENTS.md` §8, §11.

## Data model changes

Written in `CLAUDE.md` first:

- **`tasks`:**
  - `id` made by the browser; `created_by`, `created_at`, `updated_at` and `completed_at` by the database;
  - the owner an active member when given;
  - `source_message_id` a message of the same conversation;
  - deleting removes the row;
  - read-only in an archived conversation.
- **New fixed set `task_status`** (the table's "Task status" row, written as a Postgres type).
- **`task_changed`:** the full task, or `{ id, channel_id, deleted: true }`.
- **`send-push`:** also when a task is given to someone other than the person giving it, at the owner's levels like a mention.
- **`claim_push()`:** a task request returns the task's text parts.

## Requirements

1. **Migration:**
   - `task_status`; `tasks` (title 1–200 characters with no spaces at either end, `due_date date`);
   - indexes `(channel_id, status, due_date)` and `(owner_id, status, due_date)`;
   - triggers: stamps (`created_by`, times, `completed_at`), the owner check, the source check;
   - policies: select (member, active); insert (member, not archived, `created_by` me); update (member, not archived) with column grants `title, owner_id, due_date, status`; delete (member, not archived, and creator, channel admin or company admin);
   - `task_changed` after insert, update and delete;
   - push: `push_requests.task_id`, `actor_id`; `private.task_audience()`; `claim_push()` for both kinds.
2. **pgTAP (`tasks.test.sql`):** each row of "Who can do what" about tasks, for the company admin (in and out of the conversation), the channel admin, the creator, another member, a non-member, invited, removed and anon:
   - create, read, edit each column, change status, delete;
   - nobody sets `created_by` or `completed_at`; `completed_at` set and cleared;
   - an owner who is not an active member refused; a source from another conversation refused;
   - archived read-only;
   - the events, and the push requests (given to someone else yes; to myself no; owner muted no; in focus no at claim).
3. **`send-push`:** the task's text in the owner's language; `deno check`; the Deno tests still pass.
4. **`features/tasks`:**
   - reads (a conversation's tasks, mine) and writes (create with the browser's id, update, delete), each one request;
   - mutations optimistic, rolled back with a toast on refusal; creates repeatable by id;
   - live patches by id into `['tasks', channelId]` and `['tasks', 'mine']` (mine: added when I become the owner, removed when I stop being it).
5. **`dueLabel()` and `taskStatusLabel()`** in `lib/format.ts`; unit tests at 23:30 and 00:30 in America/Bogota, including a date of today that is already tomorrow in UTC.
6. **The UI** as decided:
   - the form validates the title (1–200) before sending;
   - the owner list holds the conversation's active members;
   - the "Vencida" badge carries an icon;
   - every control 44 px; 360 px first; both themes.
7. **Words in both dictionaries** for the panel, the form, the groups, the labels, the empty lines ("No hay tareas." / "No tasks."), the menus, the toasts, and `/tasks`.
8. **End-to-end (`tasks.spec.ts`), with the browsers in America/Bogota:**
   - **the Done when:** Ana makes a task from Beto's message (Crear tarea, owner Beto, due today); it appears in Beto's open panel and in his `/tasks` reading "Hoy", live, timed; Beto moves it to Hecha; Ana's panel shows it under Hechas, live;
   - **"Hoy" late in the evening:** with the clock at 23:30 in Medellín (already tomorrow in UTC), a task due that day reads "Hoy", and one due the day before reads "Vencida";
   - **refusals:** a member who did not create a task has no Eliminar and a direct delete request removes nothing; the creator deletes it; an archived conversation offers no Nueva tarea;
   - **the push:** through the tests' own push service (O4), Ana giving Beto a task tells his device in Spanish; Ana giving herself one tells nobody;
   - **fit:** the panel and `/tasks` at 360 and 1280 in both themes.

## Safety notes

None beyond the usual. Test data is invented; no task text is logged by `send-push`.

## Speed budgets affected

- **1:** the header's button, the `task_changed` listener and the words enter the first screen (about +1 kB); the tab, the form and `/tasks` are lazy. `npm run size` reports it.
- **8:** opening a conversation asks nothing new. Its tasks are asked when the tab opens.
- **5, 6, 7, 9:** not touched; the full run measures them.

## Acceptance criteria

- O6's Done when, run end to end and by hand.
- The shared checks: 360 and 1280 px; both dictionaries; typecheck, lint, test, size; `supabase db reset` and `supabase test db`.

## Checks to run

- `supabase db reset`; `supabase test db`; `supabase db advisors`; `npm run types`; `deno check` and `deno test` on the functions.
- A direct request with a member's token to delete another's task (refused).
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e` (twice, with the disk watched).
- A pass by hand.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana in one browser, Beto in another, both in `general`.
2. Beto opens the conversation's Tareas (the header's list button).
3. Ana: on Caro's seeded message in `general`, open its actions → Crear tarea. The title is the message; choose Beto as owner and today as the due date; Crear.
4. Beto's panel shows the task under Por hacer, with "Hoy", without a reload. In Beto's sidebar → Tareas, the same task is there.
5. Beto moves it to Hecha from `/tasks`. Ana's panel shows it under Hechas.
6. Ana: Ver mensaje on the task opens Caro's message. Eliminar asks once and removes it from both.
