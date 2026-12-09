# 009 — Password recovery

## Goal

Someone who forgot their password asks for a link from the sign-in page, gets a bilingual email, opens it, sets a new password, and is in, with every other device signed out. The page answers the same whether or not the email has an account.

## Feature

**A4 — Password recovery.** Done when: a seeded person resets their password through the local mail catcher and signs in with the new one, and the old one fails.

## Docs read and checked

- **The local Auth server:** `POST /auth/v1/recover` answers `200 {}` for a known **and** an unknown email, so nothing reveals who has an account. Today it sends Auth's default English email ("Reset your password"), whose link signs in the moment it is opened.
- **supabase-js types:** `signOut({ scope: 'others' })` signs out every session but the current one and fires no sign-out event here. `verifyOtp({ token_hash, type: 'recovery' })` is supported. The error codes include `same_password` and `weak_password`.
- **Email templates** (read for A3): `auth.email.template.recovery` takes a `subject` and a `content_path`. Email scanners open links, so the link is verified on a button press.
- Links last 24 hours (A3, owner's answer); passwords are at least 8 characters (A3).

## Code inspected

From A3, `features/auth/api.ts` has `verifyInvite`, `AcceptFailed` and the error mapping; the sign-in page links to `/forgot-password`; `/forgot-password` and `/reset-password` are empty public pages; `AcceptInviteStart` is the press-to-verify step; the design system has everything needed.

## Decisions

**`/forgot-password`**
- FMR's record and wordmark, "Recuperar contraseña", one email field, "Enviar enlace", and "Volver a iniciar sesión".
- After sending, the same neutral message whatever the email: "Si ese correo tiene cuenta en FMRoom, te enviamos un enlace. Vale 24 horas." The only other messages are no connection and too many requests (which say nothing about the account either).

**The email** (`supabase/templates/recovery.html`): Spanish then English, like the invitation. The link is `{{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}&type=recovery`. It says that whoever did not ask can ignore it, and that their password stays the same.

**`/reset-password`**
- **Step 1:** the record and wordmark, "Restablecer contraseña", and "Continuar", which verifies the link (signing the person in). An expired or used link says so, with a link to ask again.
- **Step 2:** a new password (at least 8 characters, `autocomplete="new-password"`) and "Guardar contraseña". It sets the password, then **signs out every other device** (`scope: 'others'`), then goes to `/`.
- Messages: the same password as before ("Elige una contraseña distinta a la anterior"), too weak, no connection.
- Without a link: a pointer to `/forgot-password`.
- **"Other devices are signed out" means their refresh tokens are revoked:** they cannot renew their session. Their current access token keeps working until it expires (at most an hour, the token lifetime A6 will look at), but the database already refuses nothing more than before, and the next renewal ends the session there.

**Shared pieces:** A3's press-to-verify step becomes one component, `EmailLinkStart` (title, intro, button, invalid-link message), used by both the invitation and the reset. The password field with its rule becomes `NewPasswordField`, used by both forms. The A3 tests keep passing.

**Config:** the recovery template in `config.jsonc`; the stack restarts once so Auth reads it.

**Tests**
- Vitest: the forgot form (sends the trimmed email; the same message after any success; busy; network), the new-password form (too short; same password; weak), the error mapping for `same_password`.
- Playwright against the local stack. A fresh person is created for each run through the real invitation flow over the API (Ana's token, the email in Mailpit, the link verified, a password set, `accept_invitation`), so the seeded people's passwords never change:
  - **the Done when:** they ask from `/login` → the bilingual email arrives in Mailpit → its link → Continuar → a new password → in the app; sign out; the old password fails with the usual message; the new one works;
  - **other devices are signed out:** a second session made before the reset can no longer renew afterwards (its refresh token is refused);
  - an unknown email gets exactly the same message as a known one;
  - a made-up link says it no longer works;
  - the same password as before is refused;
  - no sideways scroll at 360 and 1280.

**Git:** branch `feat/a4-password-recovery` from `feat/a3-invitations`.

## What this task teaches

Nothing new from the gap list beyond A3's (email links verified on a press). One point worth naming: **"sign out other devices" revokes refresh tokens, not access tokens.** An access token is a signed note that stays valid until it expires; the server cannot take it back. That is why removal (A6) is enforced by the database reading `profiles.status`, not by sessions.

## Files to touch

- `supabase/templates/recovery.html`, `supabase/config.jsonc`
- `web/src/features/auth/api.ts` (request a link, verify a recovery link, set the new password and sign out others), `web/src/features/auth/components/` (`EmailLinkStart`, `NewPasswordField`, `ForgotPasswordForm`, `ResetPasswordForm`; `AcceptInviteStart` folded into `EmailLinkStart`)
- `web/src/routes/forgot-password.tsx`, `web/src/routes/reset-password.tsx`
- `web/src/lib/i18n/{es,en}.ts`
- `web/e2e/local-stack.ts` (create a fresh active person), `web/e2e/recovery.spec.ts`
- `CLAUDE.md` (box, log), `AGENTS.md` (anything learned)

## Data model changes

None.

## Requirements

1. Branch. Template and config; restart the stack.
2. The API functions, the shared components, the two pages.
3. Unit tests and e2e as above; all checks; screenshots of both pages at 360 and 1280.
4. Docs, box, log, commits.

## Safety notes

Only invented `.test` addresses; all mail stays in Mailpit. No password or token is logged. Seeded passwords are never changed by the tests.

## Speed budgets affected

None expected (two lazy pages). Measured.

## Acceptance criteria

The Done when by Playwright and once by hand; the same answer for an unknown email; other sessions cannot renew; shared checks pass.

## Manual test steps

1. Stack running; `cd web && npm run dev`; open `http://localhost:5173/login`, "¿Olvidaste tu contraseña?".
2. Type `caro@fmroom.test`, "Enviar enlace": the neutral message. Type `nobody@fmroom.test`: the same message.
3. Mailpit at `http://127.0.0.1:54324`: Caro's email, Spanish then English. Open its link.
4. "Continuar", a new password, "Guardar contraseña": you are in.
5. Sign out; sign in with `fmroom-local`: refused. With the new password: in. (To give Caro back `fmroom-local`, run `supabase db reset`.)
