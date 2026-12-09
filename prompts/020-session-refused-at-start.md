# 020 — A session refused at start goes to sign-in

## Goal

A tab opened with a stored session that the server refuses for good goes to `/login`, keeping its page as `redirect`. Today it stays in an empty app, retrying requests that answer 401. Examples of such a session: one whose refresh token was revoked by a password reset on another device, or by "sign out everywhere".

## Feature

A fix to A2 (sign in), found during M3's pass by hand. A2's Done when still holds: "a signed-out visit to `/c/anything` goes to `/login` and back after signing in". This adds the case where the device believed it was signed in.

## Docs read

The installed `@supabase/auth-js` (`GoTrueClient.js`) settles two things:
- **At start, `_recoverAndRefresh()` refreshes an expired session.** If the refresh is refused and the access token itself has expired, `_callRefreshToken` removes the session and emits `SIGNED_OUT`. A still-valid token is kept.
- **A listener added later** is sent `INITIAL_SESSION` once startup is over, with whatever session is left, here `null`.

## Code inspected

- `main.tsx` calls `watchCacheOwner()` at start. It hears that `SIGNED_OUT`, so the cache is emptied: nothing leaks.
- `routes/__root.tsx` subscribes in an effect, after the first render. It acts only on `SIGNED_OUT`, which has already happened by then, so the guards never run again.
- `getAuthState()` reads the stored session. Started offline with an expired token, the session is still stored, so the app opens from the cache (AGENTS.md §11). That case must not change.

## Decisions and assumptions

- **`__root.tsx` also re-runs the guards (`router.invalidate()`) on `INITIAL_SESSION` when no session is stored anymore.**
  - The guards then send the tab to `/login?redirect=…`, as for a sign-out in another tab.
  - Offline with an expired token, the session stays stored, so nothing changes there.
- **The decision becomes a pure function** (`afterAuthEvent`, `features/auth/redirect.ts`), tested on its own.
- Rejected: subscribing in `main.tsx` before startup. The router does not exist yet there, and it would be a second place that decides navigation.

## What this task teaches

- **A persisted session (Postgres' and Supabase's side of item 4):** an event emitted before you listen is gone.
  - supabase-js replays only the current state (`INITIAL_SESSION`), not the events that led to it.
  - So a listener added after startup must read the state it is given, not wait for an event.
  - It is the same race as subscribing to a Node `EventEmitter` after the `emit`.

## Files to touch

- `web/src/features/auth/redirect.ts` and `redirect.test.ts`: `afterAuthEvent()`.
- `web/src/routes/__root.tsx`: use it.
- `web/e2e/auth.spec.ts`: the case, proved to fail without the fix.
- `AGENTS.md` §11; the `CLAUDE.md` project log.

## Data model changes

None.

## Requirements

1. **`afterAuthEvent(event, stored, reason)`** returns one of:
   - `'removed'`, `'plain'` or `'recheck'` for `SIGNED_OUT`, as today;
   - `'recheck'` for `INITIAL_SESSION` when `stored` is `'signed-out'`;
   - `null` otherwise.
2. **`__root.tsx`** navigates or invalidates by that answer.
3. **Playwright**, with a fresh person:
   - sign in on a channel page;
   - revoke every refresh token ("sign out everywhere" over the API, with the page's own token);
   - make the stored access token expired, by its `exp` and `expires_at` (supabase-js decodes it without checking the signature; the server refuses it either way);
   - reload.
   - Expected: `/login` within 3 s with `redirect` set to the page, and no request retried in a loop.
   - Proved to fail without the fix.

## Safety notes

Local only, and the test person is fresh. The forged token is never accepted by the server: it is how a device holding an expired token looks.

## Speed budgets affected

None. The route guard still decides from the device at once.

## Acceptance criteria

The Playwright test above, and the A2 tests unchanged. `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.

## Checks to run

- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`.
- `npx playwright test e2e/auth.spec.ts e2e/build.spec.ts`: the offline expired-token case stays green.

## Manual test steps

1. `cd web && npm run dev`. Sign in as Beto and open `general`.
2. In DevTools, Application, Local Storage: copy `fmroom-auth`. In another tab, sign out of Beto (this revokes this device's refresh token). Then paste the copied value back into the first tab's storage, change `expires_at` to `1`, and reload. Within 5 minutes of signing in, the token itself is still valid and the session stays, which is correct; the forged-expiry test covers the immediate case.
3. Simpler, by waiting: after 5 minutes (the token lifetime), reload the first tab. It is on `/login`, and signing in returns to `general`.
