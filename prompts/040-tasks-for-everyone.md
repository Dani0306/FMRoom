# 040 — Tasks for everyone in a conversation

## Goal

A task can be given to everyone in a conversation instead of one person. It shows in every member's "Mis tareas", any of them can move it to En curso or Hecha (one shared status), and the task notices of O7 record who did it.

## Feature

New feature **O8 — Tasks for everyone** (owner's request, 2026-12-11), added after O7.

**Done when:**
- A task given to "Todos" in one browser appears in the second browser's panel and in that person's `/tasks`, reading "Todos".
- The second person moves it to Hecha, which shows in both, and the notice says who did it.
- Every other member who may be told gets a push, never the person who gave it.
- A task for one person still works exactly as before.

## Owner's answer (2026-12-11)

- **One shared status:** any member moves it, and it is done for everyone. The notice says who did it. It shows in every member's "Mis tareas".

## Docs read

- No new Supabase surface. A nullable foreign key; PostgREST's `or=(owner_id.eq.…,owner_id.is.null)` filter for "mine or everyone's", used by "Mis tareas".

## Code inspected

- **`20261210042226_tasks.sql`:**
  - `stamp_task()`: the owner must be an active member.
  - `task_audience()`: the owner only, never the actor, not muted, not in focus.
  - `queue_task_push()`.
- **The latest `claim_push()`** (in 037's migration): the task subject.
- **`send-push/text.ts`:** "{name} te asignó una tarea".
- **O7's migration and the notice text:** `taskNoticeKey()`, the `owner` placeholder.
- **Web:**
  - `features/tasks/api.ts`: `getMyTasks` reads `owner_id = me`.
  - `features/tasks/queries.ts`: the live `/tasks` patch keeps a task only when it is mine.
  - `components/TaskForm.tsx` (the owner select), `TaskList.tsx` (the owner shown), `task-panel.tsx`, `routes/_app.tasks.tsx`.

## Decisions and assumptions

1. **"Everyone" is `owner_id = null`, not a new column.** One meaning, no second flag to keep in step. The owner check applies only to a named owner.
2. **The status stays one per task,** as the owner chose. Moving it is already open to every member (O6's policies), so nothing in the policies changes.
3. **Push:** giving a task to everyone tells every active member but the person giving it, at `all` or `mentions`, never muted, never with the conversation in focus. The text is "{name} asignó una tarea a todos en #{channel}" ("{name} gave everyone a task in #{channel}").
4. **Notices:**
   - Created for everyone: "{actor} creó la tarea «{title}» para todos".
   - Given to everyone: "{actor} le asignó «{title}» a todos".
   - The snapshot's `owner_id` is null.
5. **"Mis tareas"** lists mine and everyone's, in every conversation I am in. Row-level security already limits it to those conversations.
6. **The form** offers "Todos" first in the owner select; a new task still starts on me.
7. **Assumed:** in a direct message "Todos" means the two people, and the same word is used there.
8. **Assumed:** the list does not say who completed a task. The notice line in the conversation is that record (O7).

## What this task teaches

- **Postgres, a nullable foreign key as "nobody in particular".** `owner_id is null` means everyone, and a foreign key accepts null by definition, so no special row is needed. The alternative, an `assigned_to_all boolean` beside the owner, needs a check constraint to forbid "both" and "neither", and two facts that can disagree. In MongoDB this would be an optional field.
- **Row-level security, rules that already cover the case.** "Any member moves any task" was O6's update policy all along. Everyone-tasks need no policy change, only the owner check that the trigger makes.

## Files to touch

- `CLAUDE.md` first: the `tasks` row (owner may be empty, meaning everyone), `claim_push`, O8, and the project log.
- `supabase/migrations/<new>_tasks_for_everyone.sql`:
  - `owner_id` drops `not null`.
  - `stamp_task()`, `task_audience()` and `claim_push()` are replaced.
- `supabase/tests/database/tasks.test.sql`: new cases (or a new `tasks_everyone.test.sql`).
- `supabase/functions/send-push/text.ts` and `text.test.ts`: the everyone wording.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/features/tasks/api.ts`, `queries.ts`, `api-writes.ts`, `task-panel.tsx`, `components/TaskForm.tsx`, `components/TaskList.tsx`; `routes/_app.tasks.tsx`.
- `web/src/features/messages/api.ts`: `TaskEvent.owner_id` may be null.
- `web/src/lib/format.ts`: `taskNoticeKey()` gets the everyone forms.
- `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/e2e/tasks-everyone.spec.ts`: new.
- `AGENTS.md`: lessons.

## Data model changes

- **`tasks.owner_id`:** nullable. Empty means everyone in the conversation.
- **`claim_push()`:** the task subject gains `everyone`.
- **Who can do what:** unchanged. The row "Create a task, edit it, change its status" already covers it.
- **Cloud:** `send-push` must be deployed again (new wording) along with the migrations.

## Requirements

1. Update `CLAUDE.md`.
2. Write the migration.
   - Drop `not null` on `owner_id`.
   - `stamp_task()` checks the owner only when one is named.
   - `task_audience()` covers every active member when no owner is named, minus the actor, the muted and those in focus.
   - `claim_push()` adds `everyone` to the task subject.
   - Revoke and grant as before.
3. Add pgTAP cases:
   - A task for everyone is created and read by every member.
   - Any member moves it.
   - The audience is every member with a device but the actor, never the muted.
   - Giving an owned task to everyone queues a push.
   - The notice's snapshot has a null owner.
   - A named owner is still checked.
4. Run `supabase db reset`, `supabase test db`, `supabase db advisors`, `deno check`, `deno test`, and `npm run types`.
5. On the web side:
   - The everyone option in the form, and "Todos" in rows and in `/tasks`.
   - `getMyTasks` reads mine or everyone's.
   - The live patch keeps everyone's tasks.
   - The notice text.
6. Write `e2e/tasks-everyone.spec.ts`, two browsers with fresh people:
   - The Done when, timed.
   - The push reaches the other person's device through the tests' push service, and never the giver.
   - At 360 and 1280 px in both themes, the form and a row.
7. Run the shared checks, a full `npm run e2e`, and the budgets.
8. Tick O8, write the log line and the lessons.

## Safety notes

- Local only. The owner pushes the migrations (036–040) and deploys `send-push` again before the next app deploy.

## Speed budgets affected

- **Budget 1:** a few words and an option, about +0.2 kB. Measured with `npm run size`.

## Acceptance criteria

- O8's Done when, plus the shared checks.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`.
- `deno check supabase/functions/send-push/index.ts` and `deno test supabase/functions/_shared/web-push.test.ts supabase/functions/send-push/text.test.ts`.
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run e2e`.

## Manual test steps

1. Run `supabase db reset`, then `cd web && npm run dev`. Sign in as `ana` and, in a private window, as `beto`. Both open `general`, with Tareas open.
2. Ana creates "Revisar portada" for **Todos**: it shows in both panels with "Todos", and in Beto's "Mis tareas".
3. Beto moves it to Hecha: both panels show it under Hechas, and the chat says "Beto marcó «Revisar portada» como hecha".
