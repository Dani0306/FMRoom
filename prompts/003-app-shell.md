# 003 — App shell and the speed baseline

## Goal

The app gets its skeleton: typed routes that each load on demand, a data cache that survives closing the tab, two languages, and a service worker that lets the app open with no network. Then the real size of that skeleton is measured, so you can confirm or change budget 1.

## Feature

**S3 — App shell and the speed baseline.** Done when: the production build opens a second time with the network off; the language switch changes a label and is remembered; `npm run size` passes and its numbers are in the project log; I have confirmed budget 1.

## Docs read

From the projects' own `docs/` folders on GitHub, cloned today (Router and Query 2026-12-08/09, Vite PWA 2026-02-11):

- **TanStack Router** `installation/with-vite.md`: `tanstackRouter({ target: 'react', autoCodeSplitting: true })` goes **before** `react()` in `vite.config.ts`; routes live in `src/routes/`, the tree is generated into `src/routeTree.gen.ts`, and files starting with `-` are ignored. `guide/automatic-code-splitting.md`: each route's `component` becomes its own chunk, as long as the route file does not export it. `guide/preloading.md`: `defaultPreload: 'intent'` loads a route's chunk on hover or touch of its link. `routing/file-naming-conventions.md`: `__root.tsx`, `index.tsx`, and `c.$channelId.tsx` for `/c/$channelId`. `api/router/redirectFunction.md`: `throw redirect({ to })` from `beforeLoad`.
- **TanStack Query** `plugins/persistQueryClient.md`: `PersistQueryClientProvider` holds queries until the stored cache is restored; `gcTime` must be at least `maxAge` (default 24 h); a different `buster` string throws the stored cache away; `persister.removeClient()` deletes it; writes are throttled to one per second. `plugins/createAsyncStoragePersister.md`: any storage with `getItem`, `setItem` and `removeItem` works, so `idb-keyval`'s `get`, `set` and `del` fit.
- **Vite PWA** `guide/inject-manifest.md`: `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'`; the worker calls `precacheAndRoute(self.__WB_MANIFEST)`; for "prompt for update" the worker must call `skipWaiting()` when the page sends `{ type: 'SKIP_WAITING' }`; a TypeScript worker needs the `WebWorker` library. `guide/development.md`: `registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))` serves the app for every address offline. `frameworks/react.md`: `useRegisterSW()` from `virtual:pwa-register/react` gives `needRefresh` and `updateServiceWorker(true)`. `guide/pwa-minimal-requirements.md`: the manifest needs a name, a description, `theme_color` matching the page's meta tag, and 192 px and 512 px icons; the page needs an `apple-touch-icon`.
- npm today: `@tanstack/react-router` 1.171.0, `@tanstack/router-plugin` 1.170.1, `@tanstack/react-query` and both persist packages 5.108.7, `idb-keyval` 6.3.0, `vite-plugin-pwa` 2.0.0 (accepts Vite 8; needs `workbox-build` and `workbox-window` 7.4), `workbox-precaching` and `workbox-routing` 7.4.1.
- To read at build time from the installed packages: the persister's exact storage types, `size-limit`'s support for a `.js` config, and where `__WB_MANIFEST` is typed.

## Code inspected

- S2 is on `feat/s2-local-supabase`, which sits on S1; neither is merged. `main.tsx` renders `App.tsx` (one heading). `lib/supabase.ts` exists but nothing imports it. `.size-limit.json` measures `dist/assets/index-*.js`. The Playwright config starts `npm run dev` only. `index.html` has an empty inline icon left by S1.
- The stack is running; 12 GB free on the disk.

## Decisions and assumptions

**Routes**
- One file per screen in `src/routes/`, each an empty page with its heading from the dictionaries: `login`, `accept-invite`, `forgot-password`, `reset-password`, `c.$channelId`, `browse`, `tasks`, `search`, `settings`, `admin`. `__root.tsx` holds the update notice. `App.tsx` and its test go away.
- **`/` goes to the last channel opened, or to `/browse` when there is none** (always true until C2). The last channel is saved when `/c/$channelId` is shown, not in `beforeLoad`, because a hover preload runs `beforeLoad` too and would save a channel never opened.
- No guard: A2 adds it. Until then every page opens for anyone, and every page is empty.
- `routeTree.gen.ts` is committed, because `npm run typecheck` runs without Vite and needs it, and oxlint ignores it.

**Cache**
- `lib/query.ts`: one `QueryClient` with `gcTime` 7 days, persisted to IndexedDB through `idb-keyval`, `maxAge` 7 days, and a `buster` holding a cache version (`v1`), raised by hand whenever a cached shape changes. **7 days, not the default 24 hours,** so a phone opened after a weekend still paints from the device; the cost is a week of messages kept on the device, which sign-out erases.
- `clearLocalData()` empties the cache in memory and on disk and forgets the last channel.
- The cache records whose it is (the person's id, in `localStorage`). `watchCacheOwner()` listens to Supabase Auth: on sign-out it calls `clearLocalData()`; on a sign-in or a restored session whose id differs from the recorded owner, it clears and records the new one. This makes `lib/supabase.ts` part of the entry bundle from now on, which is honest: A2's guard needs it there anyway, and the measurement should include it.
- No data is fetched yet, so the cache is empty; its tests use fake queries.

**Languages**
- `lib/i18n/es.ts` is the source: a flat object of keys and Spanish text, `as const`. `en.ts` is typed `Record<Key, string>`, so a missing or extra key is a type error. A test also checks the keys match at run time.
- `lib/i18n/index.ts`: a small store read through React's `useSyncExternalStore` (no library), `useT()` returning `t(key, values?)` with `{name}` placeholders, and `setLocale()`. Spanish is in the entry bundle; **English is a separate chunk loaded only when chosen.** The choice is kept in `localStorage` and sets `<html lang>`. If the saved choice is English, it is loaded before the first render, so there is no flash of Spanish. A5 later stores the language on the profile as well.
- The switch lives on `/settings`: two buttons, Español and English, each language named in itself.
- **The manifest and `index.html` are in Spanish only** (name, description). They are read before any code runs, so they cannot come from the dictionaries. This is the one exception to "every word comes from the dictionaries", and `AGENTS.md` will say so.

**Service worker and install**
- `vite-plugin-pwa` with `injectManifest`, `registerType: 'prompt'`, and the worker in `src/sw.ts`: precache the built files, delete outdated caches, answer every navigation with `index.html`, and skip waiting only when the page asks. It caches no Supabase response. Off in `npm run dev`.
- `src/sw.ts` gets its own `tsconfig.sw.json` with the `WebWorker` library, and is left out of the app's config, because the DOM and WebWorker type libraries conflict.
- **The update notice:** when a new version is waiting, a slim bar reads "Hay una nueva versión" / "A new version is ready" with a Reload button. Nothing reloads until it is pressed, so a deploy never interrupts typing. It is unstyled beyond Tailwind basics; D1 restyles it.
- **Placeholder icons until D1 brings FMR's logo.** An SVG (the letters FM on a plain square) is drawn to PNG at 192, 512, 512 maskable and 180 px by a small script on the installed Chrome (Playwright), so no image tool is added. `theme_color` is white for now; D1 sets both. The empty inline icon from S1 is replaced by the real `favicon.svg`.

**Measuring**
- `.size-limit.json` becomes `.size-limit.js`, which reads `dist/index.html` after the build and measures exactly the JavaScript the page loads before anything is pressed: the entry script and the chunks it preloads. Budget 1 applies to that. A second line reports all JavaScript (every lazy chunk included), and CSS stays at budget 2.
- The numbers go in the project log, with the largest packages named, and I ask you to confirm budget 1 with them in hand.

**Tests**
- Vitest: the dictionaries have the same keys; `t()` fills placeholders and falls back to the key; `setLocale()` loads English, remembers it and sets `<html lang>`; the last-channel rule for `/`; the owner rule (same person keeps the cache, another person or a sign-out empties it).
- Playwright gets a second web server for the production build (`npm run build && npm run preview` on port 4173). New tests: **offline** (open the built app, wait for the worker to take control, cut the network, reload `/` and open `/c/anything`: both still show), **language** (switch to English on `/settings`, the heading changes, a reload keeps English and `<html lang="en">`), and **`/` goes to `/browse`**. The S1 tests move from "heading FMRoom" to the page `/` leads to.
- **The update notice is checked by hand once,** not in a test: build, open, build again with one changed word, reload, see the notice, press Reload, see the new word. Rebuilding inside a test would be slow and flaky.

**Git:** branch `feat/s3-app-shell` from `feat/s2-local-supabase`.

## What this task teaches

- **TanStack Router against the Next.js App Router.** Both map files in a folder to addresses, but here the "server" is a generated `routeTree.gen.ts` and every route is a lazy chunk the browser fetches itself. `beforeLoad` plays the part of Next's `redirect()` in a server component, except it runs in the browser, so it can read `localStorage` but must never be trusted for security: the database is. The rejected alternative, one bundle with every page, would make every future screen slow the first open.
- **A cache that outlives the tab.** TanStack Query normally forgets everything on reload. Persisting it to IndexedDB is what lets the chat paint before the network answers (budget 3). The rejected alternative, `localStorage`, is synchronous, about 5 MB, and string-only, so a large cache would block the page while it is read. The price of persisting is privacy on a shared device, which is why the cache knows whose it is and empties itself on sign-out.
- **The service worker's update cycle.** A new worker installs in the background and then waits, because the open page still runs the old code. `registerType: 'prompt'` keeps it waiting until the person presses Reload. The rejected alternative, `autoUpdate`, swaps the code under someone in the middle of a sentence.
- **Measuring what actually loads first.** The size check reads the built `index.html`, so it measures exactly what the browser downloads before the first screen, not a guess about which files matter.

## Files to touch

- `web/package.json`, `package-lock.json` — the packages above, exact versions
- `web/vite.config.ts` — the router plugin (first), the PWA plugin, the manifest
- `web/tsconfig.app.json` (exclude `src/sw.ts`), `web/tsconfig.sw.json` (new), `web/tsconfig.json` (reference)
- `web/.oxlintrc.json` — ignore `src/routeTree.gen.ts`
- `web/index.html` — description, `theme-color`, icons
- `web/public/` — `favicon.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `maskable-512x512.png`, `apple-touch-icon-180x180.png`; `web/scripts/icons.svg` and `web/scripts/render-icons.ts`
- `web/src/main.tsx`; `web/src/routes/*.tsx`; `web/src/routeTree.gen.ts` (generated)
- `web/src/sw.ts`; `web/src/components/UpdatePrompt.tsx`
- `web/src/lib/query.ts`, `web/src/lib/last-channel.ts`, `web/src/lib/i18n/{es,en,index}.ts`, with tests beside them
- removed: `web/src/App.tsx`, `web/src/App.test.tsx`, `web/.size-limit.json`; added `web/.size-limit.js`
- `web/playwright.config.ts`; `web/e2e/app.spec.ts` (updated), `web/e2e/shell.spec.ts` (new)
- `CLAUDE.md` — box, log; `AGENTS.md` section 3 — the manifest exception; section 11 — anything learned

## Data model changes

None.

## Requirements

1. `git switch -c feat/s3-app-shell`.
2. Install the packages; check that npm holds back no new install script, or read it before approving.
3. Router: plugin, the eleven route files, `defaultPreload: 'intent'`, the type registration, `/` redirect, last channel saved by the channel page.
4. Cache: `lib/query.ts` as above, `PersistQueryClientProvider` in `main.tsx`, `watchCacheOwner()` started once.
5. Languages: the three files, the store, `useT()`, `setLocale()`, English loaded before the first render when saved; the switch on `/settings`; every heading through `t()`.
6. Worker: `src/sw.ts`, its tsconfig, the PWA plugin, the manifest, the icons and the script that draws them, the update notice in the root route.
7. Size: `.size-limit.js` as above.
8. Tests as above, written alongside.
9. Checks (below), the manual update check, the measurements.
10. Docs; then the budget question to you.
11. Small conventional commits; nothing pushed.

## Safety notes

- The cache will hold people's messages from C2 on. It is emptied on sign-out and on a change of person, and it never holds signed file addresses (that rule applies from M6).
- The service worker caches only the app's own built files, never a Supabase response.
- Nothing leaves the Mac; nothing is installed outside `web/node_modules`.

## Speed budgets affected

- **Budget 1** gets its real baseline: React, the router, the query client and its persister, supabase-js, Spanish and the worker's registration.
- **Budget 2** stays near its current size.
- **Budget 3** gets its foundation: the persisted cache and the precached shell. It is measured for real from C2, when there is a channel to show.
- **Budget 4** is measured here once (Lighthouse mobile on the built `/login`, throttled) and logged as a first reading; it becomes a pass/fail check in P3.

## Acceptance criteria

- The production build, opened once, opens again with the network off, at `/` and at `/c/anything` (Playwright).
- The switch on `/settings` turns a label to English, and a reload keeps it (Playwright).
- `npm run size` passes; the numbers and the largest packages are in the project log.
- You confirm budget 1, or give a new number.
- Shared checks: 360 px and 1280 px with no sideways scroll; every new string in both dictionaries; `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build` and `npm run e2e` pass. No database change.

## Checks to run

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run size`, `npm run e2e`. Lighthouse mobile on the built `/login`, throttled. The manual update check.

## Manual test steps

1. `cd web && npm run build && npm run preview`, then open `http://localhost:4173`: it goes to `/browse` and shows its heading.
2. DevTools → Application → Service workers: one worker, activated. Then Network → Offline, and reload: the page still shows. Open `http://localhost:4173/c/anything`: it shows too.
3. Back online, open `/settings`, press English: the heading turns to "Settings". Reload: still English.
4. Stop the preview, change any word in `src/lib/i18n/es.ts`, `npm run build && npm run preview` again, then reload the open tab: "Hay una nueva versión" appears; press Reload: the new word shows.
5. `npm run size`: the entry JavaScript under 180 kB and the numbers printed.

## Changes made during the build

- **The cache-owner rule** empties the cache only on `SIGNED_OUT` or a different person's id, never on a merely missing session: supabase-js emits `INITIAL_SESSION` with no session when it starts offline with an expired token (read in `GoTrueClient.js`, `_emitInitialSession`).
- **Budget 1, confirmed by the owner at 220 kB,** now counts the channel page's chunk too. `.size-limit.js` reads Vite's build manifest (`build.manifest: true`) instead of `index.html`, and adds up the entry and `src/routes/c.$channelId.tsx?tsr-split=component` with their static imports. The manifest is not precached by the worker.
- **Lint:** `only-export-components` is off for `src/routes/` (TanStack keeps route components private on purpose), and `jsx-a11y/prefer-tag-over-role` is off (`role="status"` is the reliable pattern for the update notice; `<output>` is not announced reliably).
- **Budget 4's first reading** was taken with Chrome's own throttling through Playwright (Fast 4G, 4× CPU, cold, 5 runs), not Lighthouse, which is not installed.
- **The offline test was seen failing on purpose:** the same steps against the dev server, with no worker, fail with `ERR_INTERNET_DISCONNECTED`.
- The deletion of `.size-limit.json` landed in the prompt's commit, because it was staged first.
