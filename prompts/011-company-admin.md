# 011 — Company admin

## Goal

A company admin sees everyone on `/admin`, invites, sends an invitation again, makes someone admin or member, and removes a person. Removal cuts that person off at once: their rows close, their sessions end, they cannot sign in again, and their open tabs land on the sign-in page with a message.

## Feature

**A6 — Company admin.** Done when:

- with the removed person's tab open in a second browser, that tab is on `/login` within 2 seconds;
- a request made with their saved token returns no rows;
- they cannot sign in again;
- a test with a raw socket and the old token shows live events stop within the bound written in `AGENTS.md` section 11.

## Docs read and checked

- **Auth admin API (supabase-js 2.120 installed).**
  - `auth.admin.updateUserById(id, { ban_duration: '876000h' })` bans for 100 years.
  - `auth.admin.signOut` takes the person's own token, not their id. There is no "sign this person out" by id.
  - The sessions page: "When a user signs out, the sessions affected by the sign-out are removed from the database entirely." So ending someone's sessions is deleting their rows in `auth.sessions`.
  - Whether a ban stops a refresh is not stated: checked locally during the build.
- **Sessions and tokens.**
  - Every access token carries `session_id`.
  - An access token stays valid until it expires, even after its session is gone.
  - Recommended lifetime "between 5 minutes and 1 hour"; "We do not recommend going below 5 minutes." Our local setting is 3600 s.
- **Realtime authorization.**
  - Policies are evaluated on join and when the socket sends a new token: "they'll keep receiving messages until their JWT expires or a new one is sent", and "the client will be disconnected when the JWT expires".
  - No server-side way to disconnect one person's sockets is documented.

## Code inspected

- **`/admin`** (A3) has the admin guard and the invite form.
- **`invite-member`** refuses a removed email (409 `removed`), with the decision left to A6.
- **Sign-in** already says "Tu acceso a FMRoom fue retirado." for `user_banned`.
- **`lib/realtime.ts`** and the `directory` topic exist (A5). `user:<id>` has no policy yet.
- **Sign-out** is `scope: 'local'` and marks itself deliberate, so the root route sends the tab to a plain `/login`.

## Decisions and assumptions

**The token lifetime becomes 5 minutes** (`auth.jwt_expiry` 300, locally now, in the cloud at P1).

- This is the bound for a socket a removed person keeps open on purpose. An honest app is out in under 2 seconds through `access_revoked`; a tampered one stops receiving when its token expires, at most 5 minutes later, because a banned person cannot refresh.
- With 1 hour, a removed person could keep reading new messages for up to an hour.
- The cost is one small refresh request about every 4 minutes while the app is open. 5 minutes is the floor Supabase recommends.
- The bound is written into `AGENTS.md` section 11 with the measured number.

**Removal, in `remove-member`** (an Edge Function, called by an active company admin):

1. Check the caller from `profiles` (active admin). Refuse removing yourself (400 `self`), and an unknown id (404).
2. Call `remove_person(user_id)`, a new database function that only the secret key can run. In one transaction it:
   - sets `status = 'removed'` (the last-admin rule below can refuse it: 409 `last_admin`);
   - deletes the person's rows in `auth.sessions`, so no refresh token works;
   - sends `access_revoked` on `user:<id>`.

   C1 and O4 add "delete their channel memberships" and "delete their push subscriptions" to this same function, when those tables exist.
3. Ban the person through the Auth admin API (`ban_duration: '876000h'`), so they cannot sign in again.
4. Called again for someone already removed, it redoes steps 2 and 3 and answers 200. A failed ban is fixed by pressing Remove again.

The database step comes first because it is what cuts access. The ban only stops new sign-ins, and in the moment between the two, a new session would read nothing anyway.

**Roles: `set_company_role(user_id, role)`**, a database function written for that one job.

- Only an active company admin may call it.
- The target must be active or invited (an invited person's role applies when they accept).
- A removed person's role does not change.

**The last admin.** A trigger on `profiles` refuses any change that would leave no active company admin, whoever makes it, the secret key included (`P0001`, hint `last_admin`). It covers demoting, removing, and an admin demoting themselves.

**The `user:<id>` topic.** A policy lets an active person receive broadcasts on their own `user:` topic and no one else's. Nobody sends on it but the database.

**In the app.**

- The shell joins `user:<my id>`. On `access_revoked` the tab signs itself out (cache emptied) and goes to `/login?reason=removed`, which shows "Tu acceso a FMRoom fue retirado."
- **Backups**, for a tab that missed the event:
  - when my profile, refetched after a reconnect or on return to the tab, comes back unreadable after having been active, the tab does the same;
  - a refused refresh (banned, no session) already signs the tab out through supabase-js.

**`/admin` at 360 px.**

- "Invitar a alguien" (as today), then "Personas" with a count.
- Each row: picture or initials, the name (the email for someone invited, who has no name yet), the email under it, and badges for Administrador, Invitado or Eliminado.
- Ordered: active people by name, then invited, then removed.
- A menu per row ("Acciones para {name}"):
  - "Hacer administrador" or "Hacer miembro";
  - "Enviar invitación de nuevo" (invited only);
  - "Eliminar de FMRoom" (danger; never on your own row).
- Removed people have no menu.

**Removal asks once, by name.** *Assumption:* the dialog names the person, rather than asking you to type their name.

- Title: "¿Eliminar a {name} de FMRoom?"
- Body: "Perderá el acceso al instante en todos sus dispositivos. Sus mensajes se quedan, con su nombre."
- Buttons: "Cancelar" and "Eliminar a {name}".
- After it, a toast "{name} ya no tiene acceso a FMRoom." The focus goes to the Personas heading, since the row's menu is gone.

**The people list for admins.**

- `peopleQuery`: profiles with email, which only active people can read, already true since A1.
- It is loaded only on `/admin`.
- The `directory` events patch it, and an invitation sent from this page refetches it.

**A demoted admin on `/admin`** is sent to `/` as soon as their own role changes, which the `directory` event updates live.

**Re-inviting a removed person stays refused** in version 1 (*assumption*). They stay a former member, their messages under their name. Bringing someone back would be a "Restore" action later.

**Left for later features**, with their checks moved there:

- "their messages stay, shown under their name as a former member" (M2);
- "a direct message with them stays readable and can no longer be written to" (M3).

There are no messages yet.

## What this task teaches

- **Revoking access when tokens can't be taken back.**
  - An access token is a signed note, valid until it expires; the server keeps no list to cross it off.
  - So removal works in layers:
    - the database reads `profiles.status` on every request, so the note opens nothing;
    - the sessions are deleted, so it can't be renewed;
    - the ban stops a new one;
    - the short lifetime bounds the one thing the database can't reach, a socket already let in.
  - In Express with server sessions you'd delete the session and be done. Here the session is in the person's pocket.
- **Why a trigger enforces "at least one admin".**
  - A check in the Edge Function alone would be skipped by the next code path that changes a role: a database function, the dashboard, a future script.
  - A `before update` trigger is the one place every change passes. It is the same idea as a MongoDB schema validator, but it can ask the rest of the table.
- **A database function only the secret key can run.**
  - `remove_person` touches `auth.sessions`, which no API exposes. It lives in `public` so the Edge Function can call it through the REST API, with `execute` revoked from everyone but `service_role`.
  - `set_company_role` is the opposite case: callable by any signed-in person, so its first line checks `private.is_admin()`.

## Files to touch

- **`CLAUDE.md`:**
  - the functions table (`set_company_role`; `remove_person`, secret key only);
  - `remove-member`'s description;
  - the `user:` topic's receive rule;
  - "the token lifetime is 5 minutes";
  - the checks moved to M2 and M3;
  - P1: the cloud token lifetime.
- `supabase/config.jsonc`: `jwt_expiry` 300.
- `supabase/migrations/<new>_company_admin.sql`: the last-admin trigger, `set_company_role`, `remove_person`, the `user:` topic policy.
- `supabase/tests/database/company_admin.test.sql`.
- `supabase/functions/remove-member/index.ts`.
- `web/src/features/auth/api.ts`: an access-revoked sign-out with its reason.
- `web/src/features/auth/queries.ts`: register `access_revoked`.
- `web/src/routes/__root.tsx` and `web/src/routes/login.tsx`: `?reason=removed`.
- `web/src/routes/_app.tsx`: join `user:<id>`, the backups.
- `web/src/features/members/`:
  - `api.ts`: `getPeople`;
  - `api-writes.ts`: `setCompanyRole`, `removeMember`;
  - `queries.ts`: `peopleQuery`, patch from events;
  - `mutations.ts`;
  - `components/PeopleList.tsx` and `components/RemoveDialog.tsx`, with tests.
- `web/src/routes/_app.admin.tsx`.
- `web/src/lib/i18n/{es,en}.ts`.
- `web/e2e/admin.spec.ts`; `web/e2e/removal-socket.slow.spec.ts` (tagged slow; run by `npm run e2e:slow`, because it waits out a token).
- `AGENTS.md`: the measured bound, and lessons.

## Data model changes

Made in `CLAUDE.md` first:

- **Functions:**
  - `set_company_role(user_id, role)`: for company admins; the target must be active or invited.
  - `remove_person(user_id)`: secret key only, called by `remove-member`. It marks the person removed, ends their sessions and sends `access_revoked`; C1 and O4 extend it.
- **Rule:** there is always at least one active company admin (a trigger).
- **Topic `user:<id>`:** only its own person, while active, receives it; only the database sends.
- **Auth:** access tokens last 5 minutes.

## Requirements

1. Branch `feat/a6-company-admin` from A5; update `CLAUDE.md`.
2. Config (`jwt_expiry` 300) and migration; restart the stack; `supabase db reset`.
3. pgTAP, allowed and refused for each kind of person:
   - **`set_company_role`:** an admin promotes and demotes; a member, an invited person, a removed person and `anon` are refused; a removed target is refused.
   - **The last admin:** cannot be demoted or removed, even by the owner role.
   - **`remove_person`:** only `service_role` executes it; it sets `removed`, deletes the sessions, sends `access_revoked` to `user:<id>`, and runs twice safely.
   - **The `user:` topic:** a person receives their own topic and no other; a removed person receives nothing.
4. Advisors; `npm run types`.
5. `remove-member`, checked with `deno check` and over HTTP: 401, 403, 400 `self`, 404, 409 `last_admin`, 200, and 200 again.
6. The app: the admin page, the dialog, the revoked sign-out with its backups, `/login?reason=removed`.
7. Vitest:
   - the list's order and menus (no Remove on my own row; none for removed people; "Enviar de nuevo" only for invited);
   - the dialog naming the person;
   - the error messages;
   - the cache patch.
8. Playwright, on fresh people:
   - **The Done when:**
     - Ana removes a person whose tab is open in a second browser: that tab is on `/login` with the message within 2 seconds;
     - their saved token reads no rows;
     - their saved refresh token is refused;
     - signing in again shows the removed message.
   - Make admin: that person's open app gets `/admin` without a reload. Make member: they are sent away.
   - The last admin can't be demoted (message).
   - "Enviar invitación de nuevo" sends a second email.
   - No sideways scroll at 360 and 1280; screenshots in both themes.
9. **The slow test:** a raw socket joins `directory` with the person's token; they are removed; profile changes are sent every 10 s; events stop within 300 s plus 10 s. Run once, with the number recorded.
10. All checks; one pass by hand in two browsers; docs, box, log, commits.

## Safety notes

- Local stack only; invented people; seeded people are never removed by a test.
- The secret key stays in the Edge Function.
- `remove_person` cannot be called by any browser, and the pgTAP tests prove it.
- No email, name or token is logged.

## Speed budgets affected

- **Budget 1:** the shell gains the `user:` listener and the revoked sign-out (well under 1 kB, measured).
- **`/admin`** is a lazy page.

## Acceptance criteria

The Done when above (the socket bound by the slow test), the shared checks, and the moved checks recorded in M2 and M3.

## Manual test steps

1. Stack running; `cd web && npm run dev`.
2. Ana in one browser at `/admin`. In Studio's Auth, or by inviting `test1@fmroom.test` and completing the invitation from Mailpit, make a fourth person, and sign them in in another browser.
3. On Ana's page, the person's menu → "Hacer administrador": their app shows `/admin` without a reload. → "Hacer miembro": they are sent away.
4. "Eliminar de FMRoom" → the dialog names them → "Eliminar a …": their tab is on the sign-in page with "Tu acceso a FMRoom fue retirado."
5. They try to sign in: the same message.
6. On Ana's own row there is no Remove. With Ana the only admin, "Hacer miembro" on her row says FMRoom needs an admin.
7. `supabase db reset` restores everything.
