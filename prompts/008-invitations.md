# 008 — Invitations

## Goal

A company admin invites someone by email from `/admin`. The person gets a bilingual email, opens the link, chooses a display name, a username (checked as they type) and a password, and lands in the app as an active member. Nobody can get an account any other way.

## Feature

**A3 — Invitations.** Done when: an invitation sent locally arrives in the local mail catcher, its link creates a working account with the chosen username, a taken username is refused with a message, and a direct call to Auth's sign-up is rejected.

## Docs read

- **Changelog** (today): nothing new touching Auth, Edge Functions or the CLI.
- **Edge Functions, auth** (`functions/auth.md`): the `withSupabase` wrapper from `npm:@supabase/server@1`. With `auth: 'user'` it accepts only a valid user token and gives the handler `ctx.userClaims` (the caller), `ctx.supabase` (scoped to the caller's policies) and `ctx.supabaseAdmin` (the secret key, bypasses them). Keep the platform's `verify_jwt` on for a user-facing function. The docs warn that an admin query not filtered by the caller's id returns everyone's rows.
- **CORS** (`functions/cors.md`): `withSupabase` answers the browser's preflight itself.
- **Secrets** (`functions/secrets.md`): functions get `SUPABASE_URL`, `SUPABASE_SECRET_KEYS`, `SUPABASE_PUBLISHABLE_KEYS` and `SUPABASE_JWKS` from the platform. Nothing goes in the repo.
- **Local development** (`functions/local-development.md`): `supabase start` serves every function in `supabase/functions`, but reads the list only at start. A new function returns 404 until the stack restarts (or `supabase functions serve` runs).
- **Email templates** (`local-development/customizing-email-templates.md`, `auth/auth-email-templates.md`): `auth.email.template.invite` takes a `subject` and a `content_path`. Variables include `{{ .SiteURL }}` and `{{ .TokenHash }}`. **Email prefetching:** some providers' scanners open every link in an email, which would use up a link that signs in on open. The docs' fix is a button on our own page.
- **supabase-js types:** `verifyOtp({ token_hash, type: 'invite' })` is supported.
- **Local config:** `minimum_password_length` is 6; email links (`otp_expiry`) last 1 hour; the email rate limit applies only with real SMTP, not the local mail catcher.
- **Installed:** Deno 2.9.8, so the function is type-checked with `deno check`.
- To check at build time against the running stack: what `inviteUserByEmail()` does for an email already invited (it should send again) and already active, and Mailpit's API for reading the email in tests.

## Code inspected

`profiles` (A1) creates an invited member for every Auth user, and A1's tests prove an invited person reads nothing. `/admin` is an empty guarded page. The sign-in page and the design system (`Field`, `Input` with icon, `RadioGroup`, `InlineAlert`, `Vinyl`, `Wordmark`) are ready. `config.jsonc` already allows `http://localhost:5173/accept-invite` as a redirect, and sign-up is off.

## Decisions and assumptions

**The Edge Function `invite-member`** (`supabase/functions/invite-member/index.ts`, Deno)
- `withSupabase({ auth: 'user' })`. The caller's role is read from `profiles` by their id, never from the token's metadata: only an **active admin** passes (403 otherwise).
- Body `{ email, role }`, checked with Zod (a real email, lowercased; `admin` or `member`). A bad body gets 400.
- An email whose profile is **active** gets 409 "already a member" (the situations table). A **removed** person gets 409 "removed": inviting them back is A6's decision, not this one.
- Otherwise `auth.admin.inviteUserByEmail()` creates the person (the A1 trigger makes their profile, invited) and sends the email. The role is then set on the profile with the secret key. **Calling it again for someone still invited sends the email again** (the spec's "Send again"); if Auth refuses a second invite, the function sends a fresh invite link another way. Checked against the running stack before choosing.
- It logs nothing about the person: no email, no id in the output.

**The email** (`supabase/templates/invite.html`)
- Spanish first, then English, in one email (a template has one language). The subject is "Te invitaron a FMRoom · You're invited to FMRoom". FMR's purple button, plain text otherwise, no images (an image from a local address would be broken in any real inbox).
- The link is `{{ .SiteURL }}/accept-invite?token_hash={{ .TokenHash }}&type=invite`. Opening it signs nobody in, so a scanner that opens links cannot use it up.

**The accept page** (`/accept-invite`, built from the design system)
- **Step 1:** FMR's record and wordmark, "Te invitaron a FMRoom", and one button, "Aceptar invitación", which verifies the link (`verifyOtp`) and signs the person in. An expired or used link says so, and that an admin can send it again.
- **Step 2:** display name, username and password (at least 8 characters, `autocomplete="new-password"`), and "Entrar a FMRoom". The username is checked as it is typed, after a short pause, for both its form (3–20 of `a-z 0-9 . _`, the A1 rule) and whether it is free, with a word under the field ("Disponible", "Ya está en uso", or the rule).
- **Submit** sets the password first, then calls `accept_invitation()`. If the username was taken in the meantime, the person picks another and nothing else is lost.
- A person who left half-way and comes back to `/accept-invite` while signed in and still invited continues at step 2.

**Two database functions** (a new migration; the data model in `CLAUDE.md` changes first)
- `public.username_available(username)`: true when the username has the right form and nobody has it. For any signed-in person, including an invited one, since step 2 needs it. It runs as its owner, because an invited person cannot read `profiles` (A1).
- `public.accept_invitation(username, display_name)`: for the caller only (`auth.uid()`), and only while their profile is `invited` **and** their Auth user has a password. Sets the username and display name and makes them `active`. A taken username raises the unique error and a malformed one the check error, both mapped to words on the page. It runs as its owner, because `status` cannot be changed through the API (A1). `PUBLIC` and `anon` are revoked, and only `authenticated` may call either.
- pgTAP proves: anon calls neither; availability for a free, a taken and a malformed name; accept works once and makes the person active; refused without a password, for an active or removed person, a second time, with a taken or malformed username; and it never touches another person's row.

**The invite form on `/admin`**
- `/admin` is for company admins: its `beforeLoad` reads the signed-in person's profile (the first query in `features/members/`) and sends anyone else to `/`. A6 fills the rest of the page.
- Fields: email, and "Rol" with Miembro (chosen) or Administrador; button "Enviar invitación". Results as an `InlineAlert`: sent ("Invitación enviada a …"), already a member, removed, no connection, not allowed.

**Config** (`supabase/config.jsonc`, local; P1 copies it to the cloud project)
- `minimum_password_length`: 8.
- `otp_expiry`: 86,400 s (24 h, the maximum) instead of 1 h, so an invitation opened the next day still works. **This setting also governs password-recovery links (A4)**, which would last 24 h too. Confirmed by the owner (2026-12-09: "24 hours").
- The invite template.
- The stack restarts once (`supabase stop` then `supabase start`, data kept) so the runtime serves the new function.

**Tests**
- pgTAP as above.
- Vitest: the username rule and the availability states, the accept form (busy state, taken name, password too short), the invite form (results for each error), the error mapping.
- Playwright against the local stack:
  - **the Done when:** Ana invites a fresh `.test` address; the email arrives in Mailpit and is bilingual; its link → step 1 → step 2; a taken username (`beto`) is refused with the message; a free one is accepted; the person is in the app; they sign out and sign in with the new password;
  - Beto (a member) is sent away from `/admin`;
  - the function over HTTP: 401 without a token, 403 for a member, 400 for a bad email, 409 for an active member, 200 again for someone still invited (the email arrives twice);
  - a direct sign-up call is rejected;
  - an expired or garbage token gets the message.

**Git:** branch `feat/a3-invitations` from `feat/sign-in-redesign`.

## What this task teaches

- **Edge Functions against an Express route.** Same shape (a request in, a response out), but they run on Deno, import packages by URL (`npm:`), and hold the one thing the browser must never have: the secret key. Only work that needs it lives there; everything else stays in the database behind policies. The rejected alternative, giving admins an `insert` policy on `auth.users`, is impossible (Auth owns that table) and would be wrong anyway.
- **`security definer` as a narrow door.** `accept_invitation()` lets an invited person do exactly one thing (activate *themselves*, with a username) that the A1 rules forbid in general. It checks the caller and the state itself, because it runs past the policies. The rejected alternative, a policy letting invited people update their own `status`, would let them set it to anything.
- **Links that survive email scanners.** Verification on a button press instead of on page load, because a scanner opening the link would otherwise use it up.

## Files to touch

- `supabase/functions/invite-member/index.ts`, `supabase/functions/deno.json` (if needed for `deno check`)
- `supabase/templates/invite.html`; `supabase/config.jsonc`
- `supabase/migrations/<timestamp>_invitations.sql`; `supabase/tests/database/invitations.test.sql`
- `web/src/features/auth/` (accept API, `AcceptInvite` components, username check), `web/src/features/members/` (`api.ts`, `queries.ts`: my profile, invite), `web/src/routes/accept-invite.tsx`, `web/src/routes/_app.admin.tsx`
- `web/src/lib/i18n/{es,en}.ts`; `web/src/lib/database.types.ts` (regenerated)
- `web/e2e/invitations.spec.ts` (and a Mailpit helper)
- `CLAUDE.md` (data model first; box; log), `AGENTS.md` (section 11)

## Data model changes

Two functions added to "Database functions the app calls" (`username_available`, `accept_invitation`); the `invite-member` row made precise (active admin only; 409 for active or removed; again for invited). Written into `CLAUDE.md` first.

## Requirements

1. Branch; `CLAUDE.md`'s data model.
2. Migration and pgTAP; `supabase db reset`; `supabase test db`; advisors.
3. Config, template, function; `deno check`; restart the stack; check the function's behaviour for invited and active emails against the real Auth server; read Mailpit's API.
4. Web: members API and queries, `/admin` guard and form, `/accept-invite`.
5. Tests as above; all checks; screenshots of `/accept-invite` (both steps) and `/admin` at 360 and 1280.
6. Docs, box, log, commits.

## Safety notes

- The secret key stays in the function's environment, provided by the platform; it never reaches `web/`.
- Invitations go only to invented `.test` addresses, and locally all mail lands in Mailpit; nothing reaches a real inbox.
- No email, token or password is logged, in the function or in tests.
- The two definer functions act only on the caller's own row and are refused to `anon`; tests prove both.

## Speed budgets affected

Budget 1: none (`/admin` and `/accept-invite` are their own chunks; the profile query lives in `features/members`). Measured.

## Acceptance criteria

The Done when by Playwright and once by hand; pgTAP and advisors clean; shared checks pass.

## Manual test steps

1. Stack running; `cd web && npm run dev`. Sign in as `ana@fmroom.test` / `fmroom-local`, open `/admin`.
2. Invite `diego@fmroom.test` as Miembro: "Invitación enviada".
3. Open Mailpit at `http://127.0.0.1:54324`: the email, in Spanish then English. Copy its link into a private window.
4. "Aceptar invitación"; type `beto` as username: "Ya está en uso". Type `diego`: "Disponible". A display name, a password of 8+ characters, "Entrar a FMRoom": you are in.
5. Settings → Cerrar sesión, then sign in as `diego@fmroom.test` with that password.

## Changes made during the build

- **No workaround was needed for "send again":** against the running Auth server, `inviteUserByEmail()` for someone still invited sends a new email (and a new link); for an active email the function answers 409 before asking Auth.
- **The invitation functions live in `features/auth/api.ts`**, not a separate file, to keep "only `api.ts` imports the client". The form's rules are in `features/auth/rules.ts`.
- **The username's rule and empty states are derived during render;** only the availability check is an effect, and its answer is stored with the username it is about (lint caught the first version setting state inside the effect).
- **The first screen grew 2 kB** (168.7 kB): `/admin`'s guard and the members API are part of the route tree, which loads first.
- **The manual check** was done in a browser driven by Claude, as with A2.
