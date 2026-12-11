# 032 — Accounts without email

## Goal

FMRoom sends no email at all. A company admin creates each account by hand with a username, a name and a role; everyone starts with the same default password and must choose their own at the first sign-in, before they can read anything. People sign in with their username. A forgotten password is reset by an admin. Resend, SMTP and the two email templates go away.

## Feature

Changes A3 (invitations), A4 (password recovery), A5 (the username is no longer the person's to change), A6 ("Send again" becomes "Reset password") and P1 (no email sender). Decided by the owner on 2026-12-10, after P1's preparation: the team is known in advance, so accounts are made by hand and nobody needs an email.

Done when (this task's own):

- An admin creates a person on `/admin` (username, name, role); no email is sent (Mailpit stays empty for the whole run).
- That person signs in at `/login` with their username and the default password, lands on `/set-password`, and reaches nothing else; with that session a direct request for `profiles` or `messages` returns no rows.
- Calling `finish_setup()` without changing the password is refused by the database.
- After choosing a new password they are in the app; the default password no longer signs them in.
- An admin's "Reset password" puts them back on the default, ends their sessions and sends them to `/set-password` at the next sign-in.
- A person cannot change their own username, in the app or by a direct request; an admin can rename them, and they then sign in with the new name.
- `/forgot-password` says to ask an admin; nothing is sent.

## Docs read

- Supabase Auth admin API (`auth.admin.createUser`, `updateUserById`): `email_confirm: true` creates a confirmed user with no email sent; `updateUserById({ email })` from the admin API changes the address with no confirmation email. To be re-read in the installed `@supabase/supabase-js` and `@supabase/server` before building.
- Checked against the local stack on 2026-12-10: Auth accepts `<username>@users.fmroom.invalid` for every username shape our rule allows (`.ana`, `ana.`, `a..b`, `___`, `1.2`), and signs in with it. `.invalid` is reserved by RFC 2606 and can never be a real mailbox. The cloud is checked in P1, on the first account made.
- GoTrue refuses `updateUser({ password })` with the same password (`same_password`), seen in A4.

## Code inspected

- `supabase/functions/invite-member/index.ts` (A3): `inviteUserByEmail`, the admin check from `profiles`.
- `supabase/migrations/…_invitations.sql`: `username_available()`, `accept_invitation()` (requires a password, then makes the caller active).
- A1's trigger that copies the Auth email into `profiles.email` and keeps it in step; A1's column grants (`username`, `display_name`, `avatar_path`, `locale` for the person).
- A6: `remove_person()`, the last-active-admin trigger, `remove-member`.
- Web: `routes/login.tsx`, `accept-invite.tsx`, `forgot-password.tsx`, `reset-password.tsx`; `features/auth/api.ts` and its components (`LoginForm`, `AcceptInviteForm`, `EmailLinkStart`, `ForgotPasswordForm`, `ResetPasswordForm`, `NewPasswordField`); `features/members` (`InviteForm`, `PeopleList`'s "Send again", `ProfileForm`'s username field).
- Tests: `invitations.test.sql`, `profiles.test.sql`; `e2e/invitations.spec.ts`, `recovery.spec.ts`, `admin.spec.ts`, `profile.spec.ts`, `auth.spec.ts`; `e2e/local-stack.ts` (`createActivePerson()` goes through an emailed invitation today, used by many specs).
- `supabase/seed.sql` (Ana, Beto, Caro at `@fmroom.test`), `supabase/config.jsonc` (templates, `remotes.production` SMTP), `README.md` (Deploy step 3).

## Decisions and assumptions

- **Sign-in is username and password.** Supabase Auth signs in by email, so each account's Auth address is `<username>@users.fmroom.invalid`: never shown, never mailed. The login form takes the username (trimmed, lowercased, a leading `@` dropped) and builds the address in the browser; a name that cannot be a username gets the usual "wrong username or password" without a request.
- **The username is set by an admin and fixed** (the owner's answer). The person's column grant on `username` is revoked. An admin renames someone through `update-member`, which changes the Auth address first and the profile second; the sign-in name changes with it.
- **One default password for everyone, kept out of the repo** (the owner's answer). It is the Edge Function secret `DEFAULT_PASSWORD`, set in the cloud with `supabase secrets set`; locally an invented value in the git-ignored `supabase/functions/.env`. No file, test or log holds the real one.
- **A new or reset person is `invited` until they choose their own password,** so every A1 policy already gives them nothing. The admin's form sets their username, name and role at once.
- **The database decides the password was changed, not the screen.** When an admin sets the default (create or reset), a service-only function copies that account's password hash into `private.temporary_passwords`. `finish_setup()` makes the caller active only when their current hash differs from it (a new password always has a new hash), then deletes the row. Calling it without changing the password is refused (`P0001`, hint `password_unchanged`).
- **The risk the owner accepted, written down:** anyone who knows the default password and someone's username can sign in as them before they do, and choose their password first. Kept small by: an untouched account reads nothing; `/admin` shows "Waiting for first sign-in" on each such person; an admin creates each account when the person is about to sign in, and a reset takes the account back.
- **Reset password** (admin, `update-member`): the default password again, status `invited`, a new temporary-password row, every session deleted (as `remove_person()` does). Refused for oneself (Settings has "Change password") and, by A6's trigger, for the last active admin. An open tab of that person stops reading at once (invited) and is on `/login` at its next refresh, within the 5-minute token lifetime.
- **Settings gains "Change password"**: the current password (checked by signing in again with it), then the new one. With no email, this is the only way to change a known password.
- **`/forgot-password` stays as one line,** "Ask an FMRoom admin to reset your password", with the way back; the sign-in page keeps its link. `/reset-password` and `/accept-invite` are deleted; `/set-password` replaces the latter.
- **Removed:** `supabase/templates/invite.html` and `recovery.html` and their config, the `remotes.production` SMTP block and email rate limit, `EmailLinkStart`, `ForgotPasswordForm`, `ResetPasswordForm`, `verifyInvite`, `verifyRecovery`, `requestPasswordReset`, `inviteMember`. Kept: `NewPasswordField`, `username_available()` (the admin's form checks as typed).
- **Edge Functions:** `invite-member` becomes `create-member`; a new `update-member` does `reset_password` and `rename`. Five functions in all. Each checks an active admin from `profiles`, as A3 did, and logs nothing about the person.
- **A removed person's username is never reused** (it stays on their profile), as a removed email was never invited again.
- **The seed's people sign in as `ana`, `beto`, `caro`** (`@users.fmroom.invalid`), password `fmroom-local` as before.
- Assumption: no real data exists in the cloud project yet (it is empty; P1 has not pushed anything), so nothing needs migrating there.

## What this task teaches

- **A state machine in a row, enforced by policies** (gap 2). "Must change the password first" could be a flag the app checks; then anyone with the default password could skip the page and call the API directly. Instead the account stays `invited`, which every policy already reads as "nothing", and only `finish_setup()` moves it, under a condition the database checks. The rejected alternative, a route guard, is a courtesy, not a rule.
- **Comparing hashes without knowing the password** (gap 1). The database never learns the default password. It remembers the bcrypt hash Auth stored when the admin set it; a changed password is a different hash. The rejected alternative, storing the default in the database to compare, would put a shared credential in a table.
- **Auth's identifier is not the person's handle** (gap 9). Supabase signs in by email or phone; a username is our own column. Building a hidden address from it keeps sign-in one request and reveals nothing to strangers; the rejected alternative, a public "which address belongs to this username" function, would let anyone list who has an account.

## Files to touch

- `supabase/migrations/<new>_accounts_without_email.sql`: `private.temporary_passwords`; `prepare_person()`, `reset_person()` (service role only); `finish_setup()` (the caller); drop `accept_invitation()`; revoke `update (username)` from `authenticated`.
- `supabase/functions/create-member/index.ts` (from `invite-member`, which is deleted), `supabase/functions/update-member/index.ts`; `config.jsonc` `[functions]` entries.
- `supabase/functions/.env` (local, git-ignored): `DEFAULT_PASSWORD` with an invented value; `web/scripts/vapid-keys.ts` keeps other lines as it does.
- `supabase/config.jsonc`: templates and SMTP removed; the `/accept-invite` and `/reset-password` redirects replaced by `/set-password`, locally and in `remotes.production`.
- `supabase/templates/`: deleted.
- `supabase/seed.sql`: the three people at `@users.fmroom.invalid`.
- `supabase/tests/database/invitations.test.sql` → `accounts.test.sql`; `profiles.test.sql` (username column).
- Web: `features/auth/api.ts`, `components/LoginForm.tsx` (username field), `components/SetPasswordForm.tsx` (from `AcceptInviteForm`), `routes/set-password.tsx`, `routes/forgot-password.tsx`, deleted routes and components; the guard sends an invited person to `/set-password`; `features/members` (`CreatePersonForm` from `InviteForm`, `PeopleList`: username, "Waiting for first sign-in", "Reset password", "Rename"; `ProfileForm`: username read-only; Settings: "Change password"); `api-writes.ts`, `mutations.ts`.
- `web/src/lib/i18n/es.ts`, `en.ts`: new words, removed words.
- `web/e2e/`: `local-stack.ts` (`createActivePerson()` through `create-member`, the default password read from `supabase/functions/.env`), `helpers.ts` (sign in by username), `invitations.spec.ts` → `accounts.spec.ts`, `recovery.spec.ts` (deleted; the forgot-password line moves to `accounts.spec.ts`), `admin.spec.ts`, `profile.spec.ts`, `auth.spec.ts`, and every spec that types an email at `/login`.
- `CLAUDE.md`: Hard constraints (paid services: no email sender), feature table (#1, #2, #3, #4), Data model (`profiles.email`, `username`, functions, Edge Functions), A3, A4, A5, A6, P1, What happens when, Definition of done 1, 2, 4, Open questions, Stack's hosting line untouched, the log. `AGENTS.md` §11: the email-scanner, Mailpit, templates and Resend lines replaced by this task's lessons. `README.md`: Deploy step 3 removed, a `DEFAULT_PASSWORD` secret in step 7, step 11 (the first admin by username), step 13 (the check).

## Data model changes

Changed in `CLAUDE.md` first:

- `profiles.email`: "the hidden sign-in address `<username>@users.fmroom.invalid`, copied from Auth; never shown, never mailed". `username`: "set by a company admin when the account is made; only an admin renames it (A5 no longer)".
- New private table `private.temporary_passwords (user_id, password_hash, set_at)`, not exposed.
- Functions: `accept_invitation(username, display_name)` → `finish_setup()`; new `prepare_person(user_id, username, display_name, role)` and `reset_person(user_id)`, secret key only.
- Edge Functions: `invite-member` → `create-member`; new `update-member`.
- Column grant: `authenticated` loses `update (username)` on `profiles`.
- "Who can do what": "Invite a person to FMRoom" → "Create a person, reset their password, rename them".

## Requirements

1. Migration: `private.temporary_passwords`; `prepare_person()` sets username, display name and role of an `invited` profile and records its current hash; `reset_person()` sets status `invited`, records the hash, deletes `auth.sessions` rows (refused for a removed person and, by A6's trigger, for the last active admin); `finish_setup()` for the caller only, while invited, when the hash differs from the recorded one, then active and the row deleted. Each revokes `PUBLIC` and `anon`; the first two are granted to `service_role` only, the last to `authenticated`.
2. `create-member`: an active admin; body `{ username, display_name, role }` (Zod: A1's username and name rules); 409 `taken` for a used username (any status); `auth.admin.createUser({ email: <hidden>, password: DEFAULT_PASSWORD, email_confirm: true })`, then `prepare_person`; if that fails, the Auth user is deleted. 500 `not_configured` before anything when `DEFAULT_PASSWORD` is missing.
3. `update-member`: an active admin; `{ action: 'reset_password', user_id }` (not oneself) sets the default with `updateUserById`, then `reset_person`; `{ action: 'rename', user_id, username }` checks it is free, changes the Auth address, then the profile's username (A1's trigger copies the address).
4. Sign-in by username; the same message for a wrong pair as before; `/login`'s field is "Usuario" with the `@` icon, `autocomplete="username"`.
5. The guard: an `invited` person with a session reaches only `/set-password`; an active person never sees it. `/set-password`: the person's name, a new password (at least 8, not the same: `same_password` gets its own message), `finish_setup()`, then the last channel or `/browse`.
6. `/admin`: "Crear persona" (username checked as typed, name, role), the list with usernames, "Esperando primer ingreso" for invited people, a row menu with Reset password (asks once, naming the person) and Rename (a dialog with the check as typed), A6's actions unchanged.
7. Settings: the username shown, not editable; "Cambiar contraseña" (current, new).
8. `/forgot-password`: one line and a link back.
9. Every removed file, word, template and config line gone; `npm run lint` finds nothing unused.
10. Tests alongside: pgTAP for every function and refusal (anon, a member, an invited person, a removed one, the service role; unchanged password refused; the username grant); Vitest for the username-to-address rule, the forms' states, the guard; Playwright for the Done when, at 360 and 1280 in both themes.

## Safety notes

- The real default password is the owner's, set by them as a cloud secret; it never appears in the repo, a test, a prompt file or a log. Locally an invented one.
- Nothing runs against the cloud project in this task. P1's README is updated; the owner runs it.
- A hidden address under `.invalid` can never receive mail, so a stray Auth email (a recovery request typed by a stranger) goes nowhere.
- The accepted risk of a shared default password is written in Decisions and in `CLAUDE.md`.

## Speed budgets affected

Budget 1 (the sign-in pages leave the route tree, the admin's words change): measured with `npm run size`. Budget 4 (`/login`): unchanged in shape; the build test runs as before.

## Acceptance criteria

This task's Done when above, plus: works at 360 px and 1280 px; every new string in both dictionaries; `npm run typecheck`, `npm run lint`, `npm test`, `npm run size` pass; `supabase db reset` rebuilds from zero and `supabase test db` passes; advisors clean.

## Checks to run

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e` twice under the disk watchdog. From the project folder: `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`, `deno check` on the functions, `deno test` on `_shared`. The functions over HTTP (401, 403, 400, 409, 200). A direct request with an untouched account's token (no rows), and with a member's token updating their own username (refused).

## Manual test steps

1. `supabase db reset`, then `npm run dev` from `web/`.
2. Sign in at `http://localhost:5173/login` as `ana` / `fmroom-local`. Open `/admin` → Crear persona: username `dana`, name "Dana Prueba", Miembro. The row shows "Esperando primer ingreso". Mailpit (`http://127.0.0.1:54324`) is empty.
3. In a private window, sign in as `dana` with the local default password (in `supabase/functions/.env`). You land on `/set-password`; typing `/c/anything` brings you back there.
4. Choose a new password. You are in the app. Sign out; the default password is refused; the new one works.
5. As Ana, Reset password on Dana. In Dana's window, within 5 minutes, the sign-in page; the default works again and leads to `/set-password`.
6. As Ana, Rename Dana to `dana.p`; Dana signs in as `dana.p`, not `dana`.
7. As Dana, Settings shows the username without an edit field; Cambiar contraseña works with the current password and refuses a wrong one.
8. `/forgot-password` says to ask an admin.
9. `supabase db reset` afterwards.
