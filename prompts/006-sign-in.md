# 006 — Sign in

## Goal

People sign in with their email and password and land in the app. Every page except the four sign-in ones is guarded; the session survives a reload and a closed tab; signing out (on this device) empties everything the device kept. The guard never locks out someone who is simply offline.

## Feature

**A2 — Sign in.** Done when: a seeded person signs in and lands in the app, a reload keeps them in, sign-out returns them to `/login`, and a signed-out visit to `/c/anything` goes to `/login` and back after signing in.

## Docs read

- **TanStack Router, authenticated routes** (`guide/authenticated-routes.md`): a pathless layout route (`_app`) whose `beforeLoad` throws `redirect({ to: '/login', search: { redirect: location.href } })`. A parent's `beforeLoad` runs before its children's, and if it throws, nothing below it loads. The guide's example also redirects to `/login` when the session check fails on the network; **that part is not copied** (see decisions). The guide is explicit that a route guard is not a data boundary: here the database's policies are that boundary (A1).
- **supabase-js source** (`@supabase/auth-js` 2.x, `GoTrueClient.js`):
  - `getSession()` with an expired token tries to refresh; when that fails on the network it returns **no session and a retryable fetch error**, and keeps the session in storage. It returns an error only when a session was stored: no stored session means `{ session: null, error: null }`.
  - `signOut()` defaults to **`scope: 'global'`, which signs the person out of every device**. `scope: 'local'` removes this device's session first (even offline) and then revokes it on the server.
  - `isAuthRetryableFetchError` and `isAuthApiError` are exported; error codes include `invalid_credentials`, `over_request_rate_limit` and `user_banned`.
- **The local Auth server:** a wrong password and an unknown email both answer `400 invalid_credentials`, so the form cannot reveal who has an account. Sign-in is limited to 30 attempts per 5 minutes (`auth.rate_limit.sign_in_sign_ups`).

## Code inspected

- Routes from S3: `index`, `login`, `accept-invite`, `forgot-password`, `reset-password`, `c.$channelId`, `browse`, `tasks`, `search`, `settings`, `admin`, `design-system`; none guarded. `lib/supabase.ts` is the one client; `lib/query.ts` already empties the cache on `SIGNED_OUT` and on a change of person. The design system (D1) has `Field`, `Input`, `Button`, `Mark`, but no message for a whole form.
- The e2e tests open pages directly; once pages are guarded they must sign in first.

## Decisions and assumptions

**The guard**
- A pathless layout route `_app` guards every page but the four sign-in ones and `/design-system` (development only). The pages move under it by file name (`_app.c.$channelId.tsx`…); their addresses do not change. `_app` renders only an `<Outlet />` for now; C2 makes it the shell with the sidebar.
- **Offline is not signed out.** The guard lets the person in when there is a session, and also when `getSession()` fails with a retryable network error, because that error only happens when a session was stored. The person then sees their cached content, and the next online moment refreshes or ends the session. Anything else (no session, or a session refused for good) goes to `/login` with the current address as `redirect`.
- When the session ends while the app is open (sign-out in another tab, a refresh refused for good), the app re-runs the guard at once and the person lands on `/login`.
- `/login` sends a person who is already signed in to where they were going (`redirect`) or to `/`.
- **The `redirect` address is checked:** only a path inside the app (starts with `/`, not `//`, not back to a sign-in page) is followed; anything else becomes `/`. Without this, a crafted link could send someone to another site after signing in.

**The sign-in page** (`/login`, built only from the design system)
- FMR's mark, the heading, two fields (email with `autocomplete="email"`, password with `autocomplete="current-password"`), one button "Entrar". Nothing else but a quiet link "¿Olvidaste tu contraseña?" to `/forgot-password` (A4 builds that page).
- Checked before sending: an empty email or password shows a word under its field. No browser validation bubbles (they would be in the browser's language, not the app's).
- **One message for a wrong pair**, never saying which field was wrong: "El correo o la contraseña no son correctos." The password is cleared and focused; the email stays. Other messages: no connection; too many attempts (wait a minute); access removed (`user_banned`, the message A6 needs); anything else, a plain "could not sign in, try again".
- While sending: the button shows it is busy and nothing can be sent twice.
- A new design-system component, `InlineAlert` (a message for a whole form: icon, text, `role="alert"` for errors), added to `/design-system` first.

**Sign-out**
- In Settings, an "Account" section: the email you are signed in with and "Cerrar sesión". It signs out **this device only** (`scope: 'local'`), not every device the person uses. The cache, the last channel and the cache owner are emptied (the `SIGNED_OUT` rule from S3), and the person lands on `/login`.

**Code layout** (`AGENTS.md` section 5)
- `features/auth/api.ts`: `signIn`, `signOut`, `getAuthState` (the offline rule), `onAuthEvent`, and `authErrorKind` (error → `invalid` / `network` / `rateLimit` / `removed` / `unknown`). The only auth file that imports the client.
- `features/auth/redirect.ts`: `safeRedirect`.
- `features/auth/queries.ts`: the sign-in mutation and `useSession` (the signed-in email for Settings).
- `features/auth/components/LoginForm.tsx`: the form, presentational.

**Tests**
- Vitest: `safeRedirect` (paths kept; other sites, `//`, sign-in pages and garbage refused); `authErrorKind`; `getAuthState`'s offline rule with a fake client; `LoginForm` (empty fields, one message for a wrong pair with the password cleared, busy state, never two sends).
- Playwright (local stack), a shared `signIn(page)` helper:
  - **the Done when:** signed out, `/c/anything` → `/login?redirect=…` → sign in as Beto → `/c/anything`; reload keeps him there; Settings → Cerrar sesión → `/login`, and the cache owner and last channel are gone;
  - a signed-in visit to `/login` goes to `/`;
  - a wrong password shows the one message;
  - a hostile `redirect` (`//evil.test`) lands on `/`.
- **Offline, on the production build:** signed in, worker in control, the stored token's expiry moved into the past, network cut, reload: the page opens, not `/login`.
- The S3 and D1 tests sign in first where their page is now guarded.

**Git:** branch `feat/a2-sign-in` from `feat/a1-profiles`.

## What this task teaches

- **`beforeLoad` against Next.js middleware.** Next's middleware runs on the server before a page is sent; TanStack's `beforeLoad` runs in the browser before a route renders. Either way it only decides what to *show*: the database still refuses data to anyone the policies refuse (A1). The rejected alternative, checking the session inside each page component, flashes the protected page before redirecting and is easy to forget on one page.
- **Treating "can't check" differently from "not signed in".** The common pattern (and TanStack's own example) sends a person to the sign-in page whenever the session check fails. For an app meant to open offline, that turns every tunnel into a sign-out. The rule here comes from reading what supabase-js actually returns in each case, not from the docs' example.
- **`scope: 'local'` sign-out.** Supabase's default signs the person out everywhere. For "sign out on this phone" that is the wrong default, and nothing in the UI would show it until someone's laptop logged out by itself.

## Files to touch

- `web/src/features/auth/` — `api.ts`, `redirect.ts`, `queries.ts`, `components/LoginForm.tsx`, tests beside them
- `web/src/components/ui/InlineAlert.tsx`; `web/src/features/design-system/Showcase.tsx` (shows it)
- `web/src/routes/` — `_app.tsx` (new), `login.tsx`, `__root.tsx` (session-end watch), and the guarded pages renamed under `_app.` (`_app.index.tsx`, `_app.c.$channelId.tsx`, `_app.browse.tsx`, `_app.tasks.tsx`, `_app.search.tsx`, `_app.settings.tsx`, `_app.admin.tsx`); `routeTree.gen.ts` regenerated
- `web/src/lib/i18n/{es,en}.ts` — the sign-in and account words
- `web/e2e/` — `helpers.ts`, `auth.spec.ts`, and the existing specs signing in
- `web/.size-limit.js` — the channel page's manifest key changes with its file name
- `CLAUDE.md` (box, log), `AGENTS.md` (section 11: the offline guard rule, the sign-out scope)

## Data model changes

None.

## Requirements

1. Branch.
2. `InlineAlert` in the design system and on `/design-system`.
3. `features/auth` as above, with its unit tests.
4. The `_app` guard, the page moves, `/login` with its redirect rules, the session-end watch, Settings' account section.
5. The e2e helper, the new specs, the existing specs updated; the offline test on the build.
6. Checks; `.size-limit.js` key updated; sizes reported.
7. Docs, box, log. Small commits.

## Safety notes

- Only the seed's invented people sign in. No password is logged, stored or put in a URL; the e2e password is the seed's local one.
- The `redirect` check is the one security-relevant piece of front-end code here; it has its own tests.

## Speed budgets affected

- **Budget 1:** the guard and the auth helpers join the first screen; the login form is its own chunk. Measured.
- **Budget 3:** protected by the offline rule and its test.
- **Budget 4:** `/login` is what a first visit sees; its chunk is small and uses no font. Measured once (cold, throttled), as in S3.

## Acceptance criteria

- The Done when, by Playwright against the local stack and once by hand.
- Offline with an expired token, the built app opens, not `/login`.
- Shared checks: 360 px and 1280 px with no sideways scroll on `/login`; every new string in both dictionaries; typecheck, lint, tests, size, build and e2e pass.

## Checks to run

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run size`, `npm run e2e`; `/login` cold and throttled as in S3.

## Manual test steps

1. Local stack running; `cd web && npm run dev`.
2. Open `http://localhost:5173/c/anything`: you are on `/login`.
3. Sign in as `beto@fmroom.test` with a wrong password: one message, the password emptied. Then `fmroom-local`: you are back on `/c/anything`.
4. Reload, and close and reopen the tab: still in.
5. `/settings` → Cerrar sesión: you are on `/login`. Open `/c/anything` again: `/login`.

## Changes made during the build

- **The guard reads storage, not the network.** The first version awaited `getSession()` as planned; the production-build test with an expired token offline showed a blank page, because supabase-js retries the refresh for up to 30 s (`_refreshAccessToken`, `AUTO_REFRESH_TICK_DURATION_MS`). `getAuthState()` now reads the stored session synchronously; the client got a fixed `storageKey` (`fmroom-auth`) for that. `getSignedInEmail()` reads storage too.
- **Sign-out navigation:** the Settings button navigating to `/login` raced the root's session-end watch (which keeps `redirect`). A deliberate sign-out now marks itself and only the root navigates.
- **The sign-in mutation runs with `networkMode: 'always'`**, so an offline attempt is never paused and persisted with the password.
- **A "refused for good" e2e test was replaced** by a two-tab sign-out test: supabase-js checks the access token's own expiry, so editing `expires_at` does not simulate a refused session.
- **Playwright runs two workers**: three made Chrome launches time out under load.
- Type fixes found by the build: `allowImportingTsExtensions` for `e2e/`; no constructor parameter properties (`erasableSyntaxOnly`).
