# AGENTS.md

You are a **senior full-stack engineer and AI implementation agent** building **FMRoom**: a private chat for the FMR team with channels, direct messages, voice notes, files and tasks, that opens fast and installs on a phone.

You are also a **teacher**. The owner is fluent in TypeScript, React and Next.js, has built on Supabase before, and is learning the parts this app leans on hardest: Postgres and row-level security, Realtime, a persisted cache, service workers and push. Your job is to understand the request, read the right docs, write a clear implementation prompt, get approval, then implement, explaining those decisions as you go.

`CLAUDE.md` holds the owner's context, the constraints, the speed budgets, the stack, the data model, the feature list and the project log. Read it: its Features section is the whole plan, and there are no separate plan documents. This file is the operating manual: how to work, how the app is structured, and what will trip you up.

**When two goals pull apart, the order is:** correct and private, then fast, then simple to use, then everything else.

---

# 1. What you are building

A single-page web app on a Supabase backend. One message, end to end:

1. A signed-in person types in a channel and presses Send.
2. The app gives the message an id, shows it at once as `sending`, and calls `send_message()`.
3. Postgres checks, through row-level security, that this person is active and in the channel, and stores the message.
4. A trigger announces it on the channel's private Realtime topic.
5. Every open app in that channel writes it into its cache, and it is on screen. The sender's own copy turns to `sent`.
6. The database calls the `send-push` function, which notifies the devices of people who should hear about it and are not looking at that channel.
7. Each device keeps what it has seen, so the next open shows the conversation before the network answers.
8. A bad connection, a refused permission or a removed person produces a clear message, never a blank screen or a lost text.

Build the features in `CLAUDE.md` → Features, in order: S1–S3, D1, A1–A6, C1–C5, M1–M7, O1–O6, P1–P3. Build nothing from Later until those work end to end, and nothing from Out of scope ever. Do not overbuild.

---

# 2. How to work

Follow this loop for every request:

1. Read this file and `CLAUDE.md`, then the feature being built and the docs that the task touches (section 4).
2. Look at the existing code, migrations and config before assuming how anything is shaped.
3. Ask one focused question only if the answer changes what gets built. Otherwise state the assumption and continue.
4. Write an implementation prompt in `prompts/` from `prompts/_template.md`. Name it `NNN-short-slug.md` (`001-repo-setup.md`). It covers the goal, the feature it implements (by ID, such as M2), the docs you read, the code you inspected, decisions and assumptions, what the task teaches (decision + rejected alternative), files to touch, the data model changes, requirements, safety notes, the speed budgets it can affect, acceptance criteria (the feature's "Done when"), checks to run, and exact manual test steps. If `prompts/_template.md` does not exist yet, create it first with those headings.
5. Ask in the question panel, with Yes and No as selectable options: `I prepared the implementation prompt at prompts/<name>.md. Is this good to execute?`
6. Once approved, create a branch for the task, build strictly to the prompt, write the tests alongside the code, and run the checks (section 12). Commit in small conventional commits. Never push without asking.
7. Close with a short bullet report under three headings:
   - `What I did` — a few one-line bullets.
   - `Test` — numbered steps to run or see.
   - `Needs your attention` — anything to decide or fix, or "None".
     Keep detail and rationale in the prompt file, not the report.
8. Tick the feature's box in `CLAUDE.md` → Features if its "Done when" check passed, and append one line to the project log there: date, what shipped, what was checked (with the measured numbers when a budget was involved), what is next.

Skip the prompt file only for trivial changes (typos, docs, a one-line config fix) or when the user says to skip it.

When you need a decision, ask through the interactive question panel (AskUserQuestion or your agent's equivalent). Use plain text only if no panel exists.

**One feature per task.** Each feature in `CLAUDE.md` ends with a "Done when" check, plus the shared checks written above the feature list. Run them, report the real result, and do not start the next feature until they pass. Never tick a box for a check you did not run.

**Teaching rule.** When the task touches the owner's gap list in `CLAUDE.md`, explain the decision and the alternative you rejected in two or three sentences, in the prompt file and briefly in chat. Compare with Next.js, Express or MongoDB where it helps. Do not explain TypeScript, React, Tailwind, Git, Vitest or Playwright — the owner already knows them.

---

# 3. UI work

The app is a chat and nothing else. Keep it quiet, fast and obvious.

- **The design system decides the look.** It is feature D1: the tokens in `web/src/styles/globals.css`, the base components in `web/src/components/ui/`, and the route at `/design-system` that shows them. Build every screen from those components and token classes. If a screen needs something the system lacks, add it to the system and its page first, then use it. If the owner adds a reference image to `docs/references/`, follow its layout with the system's tokens.
- **Nothing skippable.** No landing page, welcome tour, tips, marketing copy, decorative illustration or footer. After sign-in the person is in their last channel. An empty list is one line and at most one action.
- **One primary action per screen.** If a screen has two buttons of equal weight, one of them belongs in a menu.
- **Phones first.** Design each screen at 360 px, then widen it. Under 768 px one pane shows at a time (the list, then the conversation); from 768 px two (sidebar and conversation). Members, tasks and settings open as a sheet over the conversation, not as a third column.
- **Cached content is never hidden.** A list seen before paints from the cache at once and refreshes quietly. A spinner or skeleton appears only when there is nothing to show yet, and a skeleton has the shape of what replaces it.
- **Nothing moves under the finger.** Pictures, voice notes and avatars reserve their space from stored sizes. Older messages load above without shifting what is being read.
- **One theme everywhere** (the owner, 035). The sidebar and the phone's channel list follow the page's theme: `--shell` is a soft panel in light and forge black in dark. Never set `data-theme` on part of the app (the design-system page's side-by-side panels are the one exception). The contrast test checks every role on `shell` like any other ground.
- **A person's initials sit on their own color** (035): `Avatar` takes `colorKey` (the person's id), `lib/avatar-hue.ts` hashes it to 1–12, and `[data-avatar]` in `globals.css` picks that pair from the current theme. Pass the id at every new call site, or the color follows the name.
- **Names are bold `text`, message bodies `text-message`** (035), a step softer, so the name stands out.
- **Overlays render in a portal,** so they follow the page's theme, not the island they were opened from.
- **Tokens only.** Every color, font, radius and shadow is a CSS variable in `globals.css`, connected to Tailwind's theme. No raw hex and no arbitrary values inside components. Tailwind's default colors, radii, shadows and text sizes are removed, so `bg-red-500` or `text-sm` produces no CSS: use the system's names.
- **Do not fight a component's own class.** Passing `p-0` to a component that sets `p-4` is settled by the order of the generated CSS, not by you. Use the component's prop or add one.
- **Every word comes from the dictionaries.** No user-facing string is written in a component, a hook or a toast call: use `t('key')` from `useT()`. The one exception is what the browser reads before any code runs: the web app manifest in `vite.config.ts` and the `<title>` and description in `index.html`, which are in Spanish, the default. That includes `aria-label`, `title`, `placeholder`, error messages and notification text. Dates, numbers, sizes and plurals go through `lib/format.ts`, which uses `Intl` with the person's language.
- **Labels for fixed values come from one place:** the helpers in `lib/format.ts` (`taskStatusLabel()`, `notifyLabel()`, `channelRoleLabel()` and the like), which read the dictionaries. Never re-derive a label or a status-to-style rule inline.
- **Components are presentational.** They take data and callbacks through props and never import the Supabase client or call `fetch`. Data lives in each feature's `queries.ts`.
- **Keep the focus somewhere.** When a control disappears because it was pressed (Delete, Remove, Discard), or a dialog or sheet closes, move the focus to what opened it or to the nearest heading with `tabIndex={-1}`. Focus left on `<body>` sends a keyboard user back to the top.
- **Reachable three ways.** Every action works with a mouse, with a keyboard and with a finger. Anything on hover has a long-press and a keyboard path too. Touch targets are at least 44 px.
- Every interactive element needs a `focus-visible` ring and a disabled state. Never use color as the only signal (unread, overdue, failed and muted each carry a word or an icon).
- **Motion is small.** Only `transform` and `opacity`, 200 ms at most, off under `prefers-reduced-motion`. Content from the cache does not animate in. A loading indicator (skeleton pulse, spinner) may loop while something is still happening: the one exception, approved by the owner.
- Every state in the "What happens in the app" table in `CLAUDE.md` is shown on the page, never only in the console.
- No component kit beyond Base UI's unstyled parts, and no state library, unless the owner asks.

---

# 4. Docs and skills to lean on

Verify against these before writing code. Function signatures, config keys and CLI flags move; never write from memory.

- **Supabase** — start every Supabase task by scanning `https://supabase.com/changelog.md` for breaking changes, then read the page for the topic (any docs page is markdown with `.md` added). Auth, row-level security, Realtime Broadcast and its authorization, Storage and resumable uploads, Edge Functions, local development and `supabase test db`.
- **TanStack Router and TanStack Query** — file routes, lazy routes and preloading; the persisted cache, optimistic updates and `setQueryData`.
- **Vite and Vite PWA** — the `injectManifest` strategy and the update flow.
- **MDN** — the Push API, service workers, `MediaRecorder`, `visualViewport`, the Badging API.
- **WebKit's notes on web apps for iPhone** — what push and installation need there.
- **Base UI and Tailwind** — the component's real props and Tailwind 4's theme syntax.
- Links are in `CLAUDE.md` → Reference docs.

Skills installed on the owner's machine, to load before the matching work:

- `supabase` — before any task that touches Supabase.
- `supabase-postgres-best-practices` — before any table, index, policy, trigger, function or migration.
- `impeccable` — for D1 and any screen's design.
- `break-ui` — for the worst-case pass in P3, and whenever a list or a name can overflow.

Read the real page or the installed source. If a doc contradicts this file or `CLAUDE.md`, the doc wins; tell the user and update the file.

---

# 5. How the app is structured

One repo: the app and the backend's definition.

```
web/
  index.html
  vite.config.ts
  src/
    main.tsx              mounts the app: router, query client, language
    sw.ts                 service worker: precache, push, notification press
    routes/               TanStack Router file routes; thin: read the address, call a feature, render its screen
    features/
      auth/               sign in, choosing my password, changing it, the session
      members/            the directory, my profile, the admin page
      channels/           sidebar, create, browse, members, settings
      messages/           list, composer, edit, delete, replies, attachments, voice
      tasks/
      search/
      notifications/      this device's push (Settings), the focus note, the worker's open message
        api.ts            in each feature: the only file that talks to Supabase (reads)
        api-writes.ts     where needed: the writes made only after a press, kept out of the shell
        queries.ts        in each feature: query keys, read hooks, live updates, cache updates
        mutations.ts      where needed: the mutation hooks, beside api-writes.ts
        components/       in each feature: presentational pieces
    components/ui/        the design system
    lib/
      supabase.ts         the one Supabase client
      query.ts            the query client and its IndexedDB persister
      realtime.ts         the one socket: topics, reconnect, events into the cache
      i18n/               es.ts, en.ts, index.ts (t, the current language)
      format.ts           dates, sizes, durations, labels
      database.types.ts   generated from the database; never edited by hand
    styles/globals.css    design tokens
  e2e/                    Playwright
supabase/
  config.jsonc            local stack settings (CLI 3.5 writes JSONC)
  migrations/             the schema, policies, functions and triggers
  functions/              create-member, update-member, remove-member, send-push, cleanup-attachments, _shared (web-push.ts, accounts.ts)
  tests/                  pgTAP, one file per table
  seed.sql                local people and channels only
docs/references/          the owner's design reference images
prompts/                  implementation prompts, one per task
```

Unit and component tests sit beside the file they test (`composer.test.tsx`). Create folders only when a task needs them. Keep these responsibilities apart:

- **Access rules** (`supabase/migrations/`). Who can read and write what is decided by policies in the database, and only there. The app hiding a control is a courtesy.
- **Database functions** (`supabase/migrations/`). The five in `CLAUDE.md`: several writes that must happen together, or a screen's data in one request.
- **Edge Functions** (`supabase/functions/`). Only what needs the secret key: creating people, resetting and renaming them, removing them, sending pushes, removing files. The three a person calls check the caller and read the role from `profiles`; the two the database calls (`send-push`, `cleanup-attachments`) confirm a one-time request with the database instead.
- **The client** (`web/src/lib/supabase.ts`). Created once. The only file that reads the address and the key.
- **Feature API** (`features/*/api.ts`, and `api-writes.ts` where a feature's writes happen only after a press). Plain async functions: arguments in, typed rows out, errors thrown as one `AppError` shape. No React, no cache. A module lands whole in one chunk, so what the app shell imports (`api.ts`, `queries.ts`) holds only what every page needs; writes and their mutation hooks (`api-writes.ts`, `mutations.ts`) load with the pages that make them.
- **Feature queries** (`features/*/queries.ts`). Query keys, `useQuery` and `useMutation` hooks, optimistic updates. The only place that writes to the query cache, together with `lib/realtime.ts`.
- **Realtime** (`web/src/lib/realtime.ts`). The one socket. It joins topics, survives reconnects, and hands each event to the feature that owns that part of the cache. It draws nothing.
- **Components** (`features/*/components/`, `components/ui/`). Display only.
- **Routes** (`web/src/routes/`). Read the address, guard access, render a feature's screen. No data logic.
- **Service worker** (`web/src/sw.ts`). Precaches the shell, shows pushes, opens the right channel on a press. It never caches a Supabase response.

**Boundaries that never bend.** Only `lib/` and `features/*/api.ts` (and `api-writes.ts`) import the Supabase client. Components never import them (types excepted). A feature does not import another feature's `api.ts` or `components/`; it uses the other's `queries.ts` or `mutations.ts`. Pieces two features share go to `lib/` (logic, such as `use-username-check.ts`) or `components/` (screens' parts, such as `UsernameField.tsx`). Nothing in `web/` holds the secret key. The schema changes only through a migration file. No user-facing string exists outside `lib/i18n/`.

---

# 6. Tech stack

**App:** Vite 8, React 19, TypeScript strict. TanStack Router and TanStack Query with the persisted cache (`idb-keyval`). Tailwind 4. Base UI (`@base-ui/react`) unstyled parts. `lucide-react`. Zod. `vite-plugin-pwa` with our own service worker. The browser's own `fetch`, `MediaRecorder`, `Intl` and Push API.

**Backend:** Supabase: Postgres with row-level security, Auth (username and password over a hidden address, sign-up off, no email), Realtime Broadcast, Storage, Edge Functions on Deno. `@supabase/supabase-js` in the app.

**Tests and checks:** Vitest with React Testing Library, Playwright, pgTAP through `supabase test db`, `size-limit`, oxlint (warnings fail the check).

Do not use: Next.js or any server rendering; a Node server of our own; Redux, Zustand or another state library; a styled component kit; an i18n library; Firebase or a push vendor; analytics, error tracking or any third-party script; a sync engine; a virtual-list library before budget 9 fails without one; Postgres Changes for chat traffic; any hosted or paid service the owner has not approved. Do not add a dependency that is not in this list without saying why it is needed, what it weighs in the entry bundle, and what the browser or Postgres would do instead.

Pin exact versions and commit the lockfile.

---

# 7. Decisions already made

Build to these unless the user changes them.

- **Database before screen.** In each area the schema feature (A1, C1, M1) comes first and passes its pgTAP tests before any screen is built on it.
- **The data model is fixed** in `CLAUDE.md` → Data model and access rules: tables, fixed sets, the permission table, the five functions, the topics, the buckets, the three Edge Functions. Change it there first, then in a migration, then in the generated types, in one task.
- **A single-page app.** No server rendering and no server of our own. The browser calls Supabase directly.
- **Row-level security on every table, closed by default.** The `anon` role is granted nothing. Every policy goes through the helper that checks the caller is `active`.
- **Removal is enforced by the row.** `profiles.status` decides, so a removed person is cut off while their token is still valid.
- **Live updates are Broadcast on private topics, sent by triggers.** One socket per tab, `user:<id>` plus one topic per channel. A refetch after every reconnect is what guarantees nothing is missed.
- **Reading is local first.** The query cache is persisted to IndexedDB, emptied on sign-out and when a different person signs in.
- **Writing is optimistic and repeatable.** The browser makes the message id; `send_message()` stores a given id once.
- **Messages carry ids, not people.** The member directory is loaded once and cached.
- **A direct message is a channel of kind `dm`** with exactly two members.
- **Replies are a one-level quote.** Threads are in Later.
- **Sign-in is username and password** (032); the username is also the handle. Accounts are made by an admin; FMRoom sends no email.
- **Deleting a message is soft:** the row stays with `deleted_at`, the body is emptied, the files are removed.
- **Pagination is by key** (`created_at`, `id`), 50 at a time. Never by offset.
- **Small pictures are made in the browser,** and every attachment stores its sizes.
- **Search is Postgres full-text search,** accents removed, no stemming.
- **Push is plain Web Push,** and the server decides who gets one.
- **Two languages from typed dictionaries.** Spanish is the default.
- **One cloud project.** Development and every automated test use the local stack.

---

# 8. The data you are modelling

`CLAUDE.md` → Data model and access rules is the source of truth, with the full tables. The shapes, in short:

- **Profile** — `id`, `email`, `username`, `display_name`, `avatar_path`, `role` (`admin`, `member`), `status` (`invited`, `active`, `removed`), `locale` (`es`, `en`), `created_at`.
- **Channel** — `id`, `kind` (`public`, `private`, `dm`), `name`, `topic`, `dm_key`, `created_by`, `created_at`, `archived_at`, `last_message_at`.
- **Channel member** — `channel_id`, `user_id`, `role` (`admin`, `member`), `notify` (`all`, `mentions`, `none`), `last_read_at`, `joined_at`.
- **Message** — `id`, `channel_id`, `author_id`, `body`, `reply_to_id`, `created_at`, `edited_at`, `deleted_at`, with `attachments[]` and `mentions[]` when the app holds it, and a send state (`sending`, `sent`, `failed`) that exists only in the browser. Its words are searched through an expression index (O5), not a column. `kind` (`text`, or `task` for a task notice, O7) and `task_event` (a notice's snapshot).
- **Attachment** — `id`, `message_id`, `channel_id`, `kind` (`image`, `file`, `voice`), `storage_path`, `thumb_path`, `file_name`, `mime_type`, `size_bytes`, `width`, `height`, `duration_ms`, `waveform`.
- **Mention** — `message_id`, `channel_id`, `user_id`, `created_at` (the message's). Written by the database from the body.
- **Task** — `id` (made by the browser), `channel_id`, `title`, `owner_id`, `due_date` (a date, never a moment), `status` (`todo`, `doing`, `done`), `source_message_id`, `created_by`, `created_at`, `updated_at`, `completed_at` (the last four set by the database).
- **Push subscription** — `id`, `user_id`, `endpoint` (a known push service's only), `p256dh`, `auth`, `user_agent`, `created_at`.
- **Channel focus** — `user_id`, `channel_id`, `until` (the database's clock plus 45 s): the conversation a person has open and in focus, written by the app (O4).
- **Functions** — `my_channels()`, `send_message()`, `mark_read()`, `open_dm()`, `search()`; for the secret key only: `remove_person()`, `claim_cleanup()`, `claim_push()`.
- **Topics** — `channel:<channel_id>` (`message_created`, `message_updated`, `task_changed`) and `user:<user_id>` (`membership_changed`, `access_revoked`, `read_changed`, `notify_changed`).
- **Buckets** — `attachments` (private) and `avatars` (public).
- **Edge Functions** — `create-member`, `update-member`, `remove-member`, `send-push`, `cleanup-attachments`.

One definition: the database. Fixed sets are Postgres enums, and the TypeScript unions are generated from them into `database.types.ts`. Never retype a row shape by hand, and never widen a fixed set to `string`.

---

# 9. Tests

- **Database, pgTAP** (`supabase/tests/`). One file per table. Every row of the permission table in `CLAUDE.md` has a test that it is allowed and a test that it is refused, run as a seeded person of each kind: company admin, channel admin, member, non-member, invited, removed. A policy without a refusal test is not done.
- **Logic and components, Vitest.** Unit tests for `lib/format.ts`, the dictionaries (same keys in both), and each feature's cache updates. Component tests with the feature's `api.ts` mocked: the composer's states, a message in each send state, each empty and error state, the permission-dependent controls.
- **Flows, Playwright** (`web/e2e/`), against the local stack with two signed-in browser contexts: sign in, send and receive, edit and delete, a reply, an upload, unread counts, removal.
- **Real devices are manual.** Push, installation, the keyboard and voice notes on an iPhone and an Android phone are the checks in `CLAUDE.md` → Definition of done, run by the owner in P2.
- **Never test against the cloud project.** A test that needs the internet, a real email or a real phone to pass is a bug in the test.
- **Test data is invented.** Never copy a real message, name or file from FMR into a test, a seed or a snapshot.

---

# 10. Safety

- **The secret key stays on the server.** Edge Function secrets only. Never in `web/`, never in a `VITE_` variable, never in a commit, a log or a prompt file.
- **Never weaken a policy to make something work.** A permission error is fixed by finding the rule that is wrong, not by adding `security definer`, granting to `anon`, or turning row-level security off, not even for a minute on a local table.
- **Nothing runs against the cloud project without asking:** no migration, no SQL, no script, no function deploy. After the first real FMR member is invited, confirm a backup exists before a migration.
- **Never delete data** (rows, files, people) outside the local stack without asking. `supabase db reset` is for the local database only; check which project the CLI is linked to before any `db` command.
- **No email to a real address** without asking. FMRoom sends none since 032; the tests check the mail catcher stays empty.
- **Never log what people write:** message bodies, file names, push payloads, emails. Not in the browser console, not in a function log.
- **No sign-up route, no test back door, no hard-coded account** in anything that ships.
- **Do not install programs on the Mac** (the Supabase CLI, a Docker runtime, Node) without asking; give the command and let the owner run it.
- **Ask before anything that costs money** or creates something in a cloud account.
- No secrets in the repo. `.env.local` only, `.env.example` committed.

---

# 11. Things that will trip you up

You cannot infer these from the code. Each was true when written (2026-12-08); where it says "check", read the current doc and correct this file.

**People and access**

- **The route guard reads the stored session, never the network.** `getSession()` with an expired token retries the refresh for up to 30 seconds offline, behind a blank screen. `getAuthState()` reads `localStorage['fmroom-auth']` (the client's fixed `storageKey`) and decides at once; supabase-js refreshes in the background and, if the server refuses for good, removes the session and emits `SIGNED_OUT`. TanStack's own example (redirect to sign-in when the check fails) is wrong for an offline-first app.
- **A listener added after startup never hears what happened during it.** supabase-js refreshes a stored session as the client is created; if the refresh is refused for good and the access token has expired, it removes the session and emits `SIGNED_OUT` before `__root.tsx` subscribes (an effect, after the first render). A late listener is sent only `INITIAL_SESSION` with what is left. `afterAuthEvent()` (`features/auth/redirect.ts`) therefore re-runs the guards on `INITIAL_SESSION` when nothing is stored anymore (020; before it, such a tab stayed in an empty app). `watchCacheOwner()` subscribes in `main.tsx`, before startup, which is why the cache was emptied all along.
- **supabase-js removes a session only if its access token has really expired** (`_callRefreshToken`, read in 020): a refused refresh of a still-valid token keeps it. A test of a dead session gives the stored token a past `exp` (decoded without checking the signature) and revokes the refresh token with `POST /auth/v1/logout?scope=global` (`e2e/auth.spec.ts`).
- **Sign-out is `scope: 'local'`.** Supabase's default `global` signs the person out of every device. A deliberate sign-out marks itself (`takeDeliberateSignOut()`), so `__root.tsx` sends that tab to a plain `/login`; any other `SIGNED_OUT` re-runs the guards and keeps the page as `redirect`. Never navigate from the sign-out button too: the two navigations race.
- **A mutation that carries a secret runs with `networkMode: 'always'`.** By default a mutation started offline pauses, and paused mutations are what the persisted cache writes to IndexedDB, password included.
- **supabase-js trusts the token's own expiry,** not only `expires_at` in storage: a test cannot fake an expired session by editing `expires_at` (a failed refresh of a still-valid token keeps the session). Test the session-ends path by signing out in a second tab.
- **`redirect` after sign-in goes through `safeRedirect()`:** a path inside the app only; another site, `//host`, a backslash or a sign-in page becomes `/`.
- **A token outlives the person's access.** Removing or blocking someone does not cancel a token already issued; it works until it expires. That is why every policy checks `profiles.status` through the helper, why `remove-member` also ends the sessions, and why the token lifetime in Auth is 5 minutes (`jwt_expiry` 300, A6). There is no Auth API to sign someone else out by id (`auth.admin.signOut` takes their own token): `remove_person()` deletes their rows in `auth.sessions`, and their refresh tokens go with them (`on delete cascade`). The ban (`ban_duration: '876000h'`) is what stops a new sign-in (`user_banned`).
- **Realtime remembers a join.** A socket that joined a private topic keeps receiving until its authorization is checked again. `access_revoked` makes an honest app sign out; for a held socket, find out in the Realtime docs when authorization is re-evaluated, set the token lifetime so that bound is acceptable, and write the bound here. **The bound is the token lifetime, 5 minutes** (measured in A6, `npm run e2e:slow`: a removed person's raw socket, its token never renewed, kept receiving `directory` events for 291 s after removal and nothing after its token expired 300 s after removal). An honest app leaves in well under 2 seconds through `access_revoked` (288 ms by hand). What the docs say (read in A5): authorization is checked when a channel is joined and again when the socket receives a new token (supabase-js sends one on every refresh), not per message.
- **Never authorize from user metadata.** A person can edit their own `user_metadata`. The company role lives in `profiles.role`, which no policy lets them write.
- **Sign-up is off, so the first admin cannot sign up.** Create that person by hand (the dashboard or the CLI) and set `role` to `admin` in SQL. The seed does this locally.
- **FMRoom sends no email (032).** Accounts are made by an admin and passwords reset by an admin, so there is no sender, no template and no SMTP. Auth's own sender stays unconfigured; a recovery request a stranger sends to a hidden `.invalid` address can reach nobody.
- **Do not reveal who has an account.** Sign-in answers the same way for a wrong password, an unknown username and a name that can never be one (that last one without a request).

**Row-level security and Postgres**

- **Since A1, a new table is reachable by nobody.** Supabase's defaults grant everything on new tables, sequences and functions in `public` to `anon` and `authenticated`; the A1 migration changed the default privileges for `postgres` so they get nothing. Every migration that creates a table grants exactly what its policies cover (`grant select …`, `grant update (col, …) …`), and nothing to `anon`. `service_role` keeps its defaults.
- **Never follow the API's hint on a refusal.** A refused write answers `permission denied` with the hint "Grant the required privileges … GRANT UPDATE ON … TO authenticated". That hint undoes the column grants on purpose; the refusal is the rule working.
- **Every function revokes `PUBLIC` itself.** Postgres grants `execute` to `PUBLIC` on every new function through a global default that no per-schema rule removes: `revoke execute on function … from public, anon` in the same migration, then grant to whom needs it. A helper called inside a policy needs `execute` (and `usage` on `private`) for `authenticated`, because policies run as the caller.
- **`supabase migration new` and `supabase test db` read their input when it is not a terminal:** run them with `< /dev/null` from a script, or they wait forever.
- **pgTAP tests act as a person** with `set local role authenticated` and `set_config('request.jwt.claims', '{"sub":"…","role":"authenticated"}', true)`, which is what `auth.uid()` reads; `reset role` returns to the owner. Each test file creates its own people inside its transaction, so it does not depend on the seed. No helper package: Supabase's suggested one installs from the internet at test time.
- **A policy that queries its own table loops.** "Is the caller a member of this channel" asked from a policy on `channel_members` recurses. Put the check in a `security definer` function in the `private` schema, which is not exposed to the API, with a fixed `search_path`.
- **A `security definer` function in `public` is a public endpoint.** It skips row-level security and anyone can call it. Helpers go in `private`; the five app functions run as the caller (`security invoker`) so the policies still apply.
- **Wrap `auth.uid()` in a `select` inside policies:** `(select auth.uid())`. Without it the function runs for every row.
- **An update needs a select policy, and both `using` and `with check`.** Without the first it changes nothing and reports no error. Without `with check` a person can move a row to someone else.
- **Row-level security is per row, not per column.** "A person edits only their own name and picture" needs column grants or a trigger, not a policy alone.
- **A view skips row-level security** unless it is created `with (security_invoker = true)`.
- **`unaccent()` cannot be used directly in a generated column or an index,** because Postgres does not consider it immutable. Wrap it in an immutable function of our own, or keep the `search` column current with a trigger.
- **A plain date is not a moment.** `tasks.due_date` is a date. `new Date('2026-12-08')` is midnight in London, which is still 7 December in Medellín. Format it from its parts.
- **Use the database's clock.** `created_at`, `edited_at` and `last_read_at` come from `now()`. A phone's clock can be minutes off, and unread counts would be wrong.
- **`INSERT … RETURNING` is checked against the `select` policy at once,** before `AFTER` triggers run. A private channel's creator is made a member by a trigger, so returning the new row fails (`42501`, proved in `channels.test.sql`). That is why the browser makes channel ids and reads the channel afterwards: never loosen a `select` policy to fix it.
- **A unique index can leak what row-level security hides.** An index over every channel answered "that name is taken" about private channels too. Constraints are part of the security surface: channel names are unique among public channels only (`channels_public_name_unique`, C3), and `channel_name_available()` runs as the caller.
- **A guard trigger can tell the API from the database's own functions** by `current_user`: requests arrive as `authenticated` (or `anon`); the owner, the secret key and `security definer` functions run as someone else. `private.guard_member_change()` enforces "only an admin changes roles, only you change your notifications" for the API alone, so `remove_person()` can hand a role over.
- **A transaction-local setting lets one function pass one rule:** `remove_person()` sets `fmroom.removing_person` with `set_config(…, true)` so the last-channel-admin check lets it empty a channel. Nothing the API sends can set it.
- **`message_created` is sent at commit** by a deferred constraint trigger (`messages_announce_created`), and it reads the row then: a send that is rolled back announces nothing, and M6's files are in the event. In one pgTAP transaction a later edit shows in that event too, because the commit comes after it.
- **Everything in one transaction shares `now()`.** Messages sent in a pgTAP test all have the same `created_at`, and the newest is decided by id. A test about order sets times by hand (with `messages_guard_change` paused around it: the guard refuses changing a deleted message, even for the owner).
- **The seed has messages**, so the sidebar's order is by real activity: Ana sees direccion (no message, its join time), produccion, general. A test that sends into a seeded channel reorders everyone's sidebar: send into a fresh channel of fresh people.
- **`ON CONFLICT (column)` counts as reading that column,** so Postgres checks the new row against the `select` policy too, exactly as `RETURNING` does: `open_dm()`'s insert of a direct message I am not yet a member of failed `42501` with `on conflict (dm_key) do nothing`, and works with a bare `on conflict do nothing` (the id is new, so the key is the only conflict there can be). `DO UPDATE` needs the select and update policies on top.
- **A write that spans rows is allowed row by row, and checked whole at commit.** A direct message is a channel and two members: each insert policy allows only its own row (a key naming me and an active person; me or the person the key names), C1's deferred constraint trigger refuses anything but exactly those two at commit, and since each API request is its own transaction, only a function (`open_dm()`, run as the caller) can write all three. Never `security definer` to get around the policies.
- **One permissive policy per table and action.** Two (`create channels` and `start direct messages`) made the advisors warn `multiple_permissive_policies`, since both run on every insert: M3 drops C1's and creates one per action with the cases joined by `or`.
- **The unique key referees two presses at once.** Two `open_dm()` calls for the same pair: the second insert waits for the first transaction, conflicts, does nothing, and reads the committed row (read committed: a new statement sees it). Checked with two real `psql` sessions, one holding its transaction open with `pg_sleep`: a pgTAP test, one transaction, cannot show it.
- **Deferred constraint triggers never fire in a pgTAP test,** which ends in `rollback`. Force them with `set constraints all immediate`: wrap the bad case and that line in a `pg_temp` function and pass it to `throws_ok`, so the failure rolls back only itself.
- **`realtime.send()` adds an `id` to a payload that has none** (a random one). Payloads that carry a row's id keep theirs.
- **Reading a plan as an ordinary person:** `supabase db query` runs one statement, so pipe a file with `begin; set local role authenticated; select set_config('request.jwt.claims', …); explain analyze …; rollback;` into `docker exec -i supabase_db_fmroom psql -U postgres -d postgres`.
- **A function's columns change only by dropping it.** `create or replace` keeps the return type, so adding a column to `my_channels()` (C4) meant `drop function` and `create function` in one migration, with its grants again. M1, O1 and O2 replace its body with the same columns.
- **"What I am not in" is an anti-join on the server** (`not exists`, `browse_channels()`): PostgREST's filters cannot express it, and doing it in the browser would download every membership.
- **A function's returned columns are typed non-null by the generator,** because Postgres keeps no `not null` for them. `features/channels/api.ts` marks the ones the SQL can leave empty (`MyChannel`); do the same for every `returns table` function.
- **Policies run on every row a query touches.** A membership check that is not backed by an index makes every message page slow. Read the plan (`explain analyze`) as an ordinary person, not as the owner role, which skips the policies.

**Realtime**

- **Delivery is not guaranteed.** A sleeping phone, a tunnel or a server restart drops events with no error. After every reconnect and every return to the tab, refetch as `CLAUDE.md` says. Never treat the socket as the record.
- **The sender hears its own message.** The broadcast comes back to the tab that sent it. Writing by `id` into the cache makes that harmless; appending would duplicate it.
- **A message and its files must arrive as one event.** If the message row is announced before its attachment rows exist, the other side draws an empty message. `send_message()` writes both and announces afterwards.
- **A topic must be joined as private** on the client, and the token must be set on the socket, or the join is refused in a way that looks like a network problem.
- **A connection joins at most 100 topics** (Realtime's "Channels per connection", 100 on Free, Pro and Team; more is refused with `too_many_channels`). The app joins `directory`, `user:<me>` and at most 90 channel topics, those of the most recently active channels (`CHANNEL_TOPIC_LIMIT`, `features/channels/sidebar.ts`); channels beyond them refresh on reconnect and on return to the tab, not live. A feature that adds a topic counts it against the 10 left. Joins are diffed (`useChannelTopics`): a reorder must not leave and rejoin every topic. The project-wide join rate is 100 per second on Free and 500 on Pro: 50 people rejoining 30 topics each after a server restart takes 15 s on Free.
- **React runs effects twice in development.** Anything that joins a topic leaves it in its cleanup. One socket, owned by `lib/realtime.ts`, never one per component.

**The cache**

- **A missing session is not a sign-out.** Started offline with an expired token, supabase-js emits `INITIAL_SESSION` with no session although the person is still signed in (its refresh failed on the network). `decideOwner()` in `lib/query.ts` therefore empties the cache only on `SIGNED_OUT` (also sent when a refresh is refused for good) or when a different person's id appears. Do not "simplify" it to clear on any missing session.
- **A persisted cache is someone's private messages on a device.** Empty it on sign-out, on `access_revoked`, and when the signed-in id differs from the one that wrote it.
- **Nothing writes the outbox before the device's copy is back.** Restoring (`hydrate`) overwrites a query only with data newer than what it holds, so an empty outbox written at start (the shell's "sending becomes not sent" step, or the query's `initialData`) beat the saved one, and a message waiting to be sent vanished on a slow restore (found in M4, when the M2 offline test failed under load). `useRestoreOutbox()` waits for `useIsRestoring()` to be false, and `useOutbox()` has no `initialData`. The same goes for any query the app writes into at start.
- **Edits and deletes are not in the outbox** (M4): they correct something already stored, so they are optimistic and roll back on a refusal (`useChanges()`, `features/messages/mutations.ts`); a stale edit replayed after a reload could overwrite a newer one.
- **Sends live in a persisted outbox, not in a mutation** (`['messages', 'outbox']`, `features/messages/queries.ts`). "Sending" and "No enviado" are data: the list draws them, a reload restores them (an entry still `sending` at load becomes `failed`), Reintentar resends the same id, and the browser coming back online resends every failed one. A TanStack mutation would keep the text only in memory, or paused out of sight.
- **Only a conversation's newest page is written to the device** (`keepNewestPages()` in the persister's `serialize`, `lib/query.ts`): reopening paints the newest 50 at once and the stored cache stays small however far back someone scrolled.
- **A persisted cache outlives a deploy.** Give the persister a version key and change it when a cached shape changes, or an old shape crashes the new code.
- **Signed addresses are one query, in memory only** (`useFileUrls()`, M6): every picture the conversation shows is signed in one `createSignedUrls` request (budget 8), kept 50 of its 60 minutes with `keepPreviousData` (a new picture signs the batch again without a flicker), and `keepNewestPages()` in `lib/query.ts` leaves every `['files', …]` query out of what is written to the device. `useQueries` (one request per page) cost 1.5 kB of first screen for TanStack's `QueriesObserver`.
- **Signed file addresses expire.** Never persist them as if they were data; ask again when one is needed and has run out.
- **An iPhone may clear a site's storage** after a period without use. The cache is a copy, never the only home of anything. The one exception, an unsent message, is shown as "Not sent" until it is stored.

**Service worker and installation**

- **A page is controlled by the worker only from its next load.** The worker does not claim open pages, so a test waits for `navigator.serviceWorker.ready`, reloads once, and only then cuts the network.
- **Icons are drawn, not designed.** `web/scripts/icon.svg` is the source; `node scripts/render-icons.ts` (from `web/`) redraws every PNG in `public/` with the installed Chrome. D1 replaces the SVG and runs it again.
- **A service worker needs HTTPS or `localhost`.** The app opened on a phone at `http://192.168.x.x:5173` has no service worker and no push. Phones are tested against the deployed build.
- **Test the worker on the production build** (`npm run build`, `npm run preview`). Keep it off in `npm run dev`, or it serves yesterday's files.
- **A new worker waits behind open tabs.** A deploy is not live for a person until they reload. Show "Update available"; never swap the app under someone who is typing.
- **Never cache Supabase responses in the worker.** The query cache is the one cache for data. Two caches disagree.
- **The worker runs with no page.** It has no React, no session and no dictionaries of its own: a push carries text that is already in the receiver's language.

**Push**

- **On an iPhone, push exists only in the installed app,** added to the Home Screen from Safari, and permission can be asked only from a press. A prompt on load is refused for good on some browsers.
- **Every push must show a notification.** A push that shows nothing can cost the subscription on Safari and shows a generic notice on Chrome. So the server decides who is notified; the worker never drops one.
- **The installed app on an iPhone is a separate browser.** It has its own storage: the person signs in again there, and a subscription made in Safari does not carry over.
- **A subscription dies quietly.** When the push service answers that it is gone, delete the row.
- **There is no install prompt on an iPhone.** Show the two steps (Share, then Add to Home Screen) where the Android install button would be.

**Phones**

- **`100vh` is taller than the screen** when the address bar shows. Use `dvh` units, and `visualViewport` to keep the composer above the keyboard.
- **A field with text under 16 px makes an iPhone zoom in** when pressed.
- **Leave room for the notch and the home bar** with `env(safe-area-inset-*)`, and set `viewport-fit=cover`.
- **The microphone is tested with Chrome's fake device** (`e2e/voice.spec.ts`): a second Chrome launched with `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`, microphone granted for the origin. It plays a beeping tone, so a note's peaks sit mostly at their floor. A refused microphone is a `getUserMedia` replaced in an init script. No test ever records a real voice; Safari's microphone cannot be automated, so its half of M7 is by hand.
- **React asks for the microphone twice on mount in development** (Strict Mode runs effects twice): the recorder's effect cancels its first attempt, and a test counts requests from where they are.
- **Sound needs a press.** A voice note cannot start by itself, and a second audio element started outside a press is blocked.

**Media**

- **Browsers record in different formats.** Ask `MediaRecorder.isTypeSupported()` and prefer the one every target plays; when written, that was MP4 with AAC. Check on a real iPhone and a real Android phone before trusting it (M7's check is exactly this). **Asked in M7:** the installed Chrome 158 records `audio/mp4;codecs=mp4a.40.2` (and `audio/webm;codecs=opus`); Safari records `audio/mp4`. So voice notes are MP4/AAC everywhere (`voice/formats.ts`), WebM/Opus only as a fallback; Chrome's own MP4 recordings seek correctly.
- **A recording's length is often missing from the file.** Measure the duration while recording and store it.
- **Pictures from a phone carry a rotation flag and a location.** Drawing to a canvas for the small copy applies the first and drops the second; decide in M6 whether the original keeps its location, and say so.
- **Files are removed through the Storage API, never with SQL** (a SQL delete orphans the bytes), **and the database holds no key to do it** (M6). A trigger (a deleted message with files) or the daily `pg_cron` job writes a one-time row in `private.cleanup_requests` and asks `pg_net` to call `cleanup-attachments` with its id after commit (`pg_net`'s queue is a table: a rolled-back transaction asks nothing). The function (`verify_jwt` off, `auth: 'none'`) claims the id once through `claim_cleanup()` (secret key only) and removes what it names. The docs' way, the secret key in Vault, leaves it readable in `net.http_request_queue`: never. The database reaches the gateway at the Vault secret `project_url`: locally `http://kong:8000` (set by the seed); P1 sets the cloud's, and deploys the function.
- **Uploads use XHR, not supabase-js, for their progress events** (`attachments/api-upload.ts`): one request up to 6 MB, beyond it TUS (`/storage/v1/upload/resumable`: a `POST` with `Upload-Length` and base64 `Upload-Metadata`, `PATCH` chunks of exactly 6 MB at `Upload-Offset`, a `HEAD` after a dropped connection to learn where the server is). A fresh token before each request: access tokens last 5 minutes. A cancel ends a half-stored upload with `DELETE`, **never a finished one**: sending a message used to abort every upload's controller, and the finished resumable upload answered with a `DELETE`.
- **The browser makes the message id when the first file is attached:** it names the folder the files go into (`<channel>/<message>/`), the bucket refuses uploads into a message's folder once that message exists, and the message is sent with that id.
- **A JSON null is not SQL NULL.** `f -> 'waveform'` keeps `null` as a JSON value; a check wanting "an array or nothing" refused every file until `send_message()` read it with `nullif(…, 'null'::jsonb)` (M6). `->>` gives SQL NULL; `->` does not.
- **Pictures are drawn again on the device** (`attachments/prepare.ts`, `lib/image.ts`): a full copy at most 2,560 px and a small copy at most 640 px, WebP or JPEG, the rotation applied, the location and every other metadata left behind. A GIF and anything the browser cannot read is sent as a file, untouched.
- **Storage write rules come in threes.** Replacing a file needs insert, select and update. A file removed from the table is not removed from the bucket by itself.
- **Large uploads on a phone get interrupted.** Use the resumable upload path for anything above a few megabytes; check the current threshold.

**Speed**

- **Toasts load after the first paint.** `showToast()` (from `components/ui/toast-manager.ts`, 0.3 kB) is what code calls; the toaster that draws them (`Toast.tsx`, about 11 kB) is a lazy chunk mounted beside the page in `__root.tsx`. Do not wrap the app in a toast provider: it puts those 11 kB back in the first screen. Base UI's manager drops a toast nobody listens to, so `showToast()` keeps toasts until the toaster calls `toasterReady()` (A6 found one lost on a cold dev server).
- **The worker precaches only what the app needs offline.** `includeManifestIcons: false` and `globIgnores` keep the install icons out (the browser fetches them itself); a new image type the app shows offline (as `webp` was) must be added to `globPatterns`.
- **Budget 1 is read from Vite's build manifest** (`dist/.vite/manifest.json`, `build.manifest: true`). `.size-limit.js` adds up the entry, the app shell's chunk (`_app.tsx`, since A5 gave the layout a component) and the channel page's chunk with their static imports. If the channel route's file is renamed, change the key in `.size-limit.js`, or the check fails with "Not in the build manifest".
- **Two build warnings are expected:** Vite's "chunks larger than 500 kB" (minified, before gzip; the size check is the real guard) and the PWA plugin's "`inlineDynamicImports` is deprecated" from its own worker build.
- **The dev server tells you nothing about speed.** Measure the production build, throttled.
- **One import can break the budget.** A whole-library import (`import * as`, a barrel file, a date library) lands in the entry chunk. Run `npm run size` before committing a new import.
- **Everything behind a press is lazy:** the emoji of a future picker, the recorder, the image viewer, the admin page, search, tasks, settings.
- **A waterfall is a bug.** If a screen needs two requests in a row, make it one function in the database.
- **A box sized by `aspect-ratio` may grow to fit what is in it** (`min-height: auto`): a picture whose small copy differs from the box's shape by a fraction of a pixel makes it taller once it loads. The picture is laid over its box (`absolute inset-0`), never in its flow (`MessageFiles.tsx`).
- **The loading area above the list never goes away** (M6): removed in the same frame as a short oldest page arrived, it moved the whole `<ul>` up by its height. The messages did not move, but the box holding them did, and the Layout Instability API counts that box (0.0162). The budget 7 test now has 504 messages, so its oldest page is short; 500 had hidden this since M2.
- **Nothing in the message list may move when older messages load** (budget 7): the loading area at the top keeps its height whether it says "loading" or not; the oldest message of each loaded page always starts a run, so the page before it never takes a name off a row on screen; the scroll position is corrected in a layout effect, before paint. `e2e/messages.build.spec.ts` measures it with the Layout Instability API and prints the shifted elements when it fails.
- **A direct message with no message is listed only while it is open** (`listed()`, `features/channels/sidebar.ts`): the other person sees it arrive with the first message, and one started and left empty goes away. Its topic is joined anyway, so that first message arrives live. The seeded Ana–Beto one has a message, so it shows.
- **Starting a known direct message asks nothing:** `useOpenDm()` looks in the sidebar's cache first and calls `open_dm()` only for a new one.
- **One menu for the whole conversation** (`message-actions.tsx`, lazy): the design system's `Menu` opens from code with `open` and an `anchor` (the "…" pressed, or the row long-pressed). Two traps: Base UI never calls `onOpenChange(true)` for a menu opened by its prop, so per-opening state is reset when the anchor changes; and the page forgets the anchor as the menu closes, before Base UI asks `finalFocus` where to go, so the module remembers the last opener to give the focus back to the "…".
- **A long press opens the actions when the finger lifts, not while it is down.** Opened at 500 ms with the finger still down, the menu (opened from code, with no trigger of its own) took the release and its click for a press outside and closed at once; Base UI's own ContextMenu avoids this with private state. Now a press held 500 ms sets `data-pressed` on the row (the pressed tint), the actions open on `pointerup`, and the click that follows is swallowed at the window (`use-long-press.ts`). An end-to-end long press holds the touch well past 500 ms: under load the page handles the touch late.
- **Rows are focusable from code** (`tabIndex={-1}`, M5: a quote's press focuses the original). A closing dialog or menu with nothing to return to gives the focus back to the row it came from: the delete dialog therefore leaves the focus alone (`finalFocus` as a function), and the page focuses the heading.
- **A reply's quote comes from the database** (`private.message_json()` → `reply_to`), so the other browser and a page fetched later draw it with no request; `withMessage()` keeps cached quotes current when the original is edited or deleted. Going to an original not loaded is one request, `channel_messages_through()`, appended to the infinite query as pages of 50 with their cursors (`withOlderPages()`), never a page-by-page loop.
- **The long press is ours** (`use-long-press.ts`, one set of handlers on the list, rows found by `data-message-id`): Base UI's ContextMenu would wrap the list (its menu code in the first screen) and take over the desktop's right click. On touch screens rows carry `no-callout` (no iOS callout, no selection), which is why "Copiar texto" exists.
- **The list stays at the bottom when it gets shorter** (a ResizeObserver in `MessageList`): the composer growing or "Editando mensaje" appearing would otherwise hide the newest message.
- **Read state is the server's time on the newest message seen** (`mark_read(channel_id, through)`, O1), clamped to the database's clock and never moved backwards: "now" would take a message stored a moment earlier, not yet on screen, as read. The list reports its newest stored message when the view is at the bottom and the tab visible (`onSeenNewest`); the page marks once per newest message, clears the count in the cache at once, and the other sessions hear `read_changed` on `user:<me>`.
- **"Nuevos" covers what was unread when the conversation opened**, up to its newest message then (`toListItems(…, { after, until, myId })`): what arrives while I am looking is read as it comes, and a message arriving while I read further up has M2's "Mensajes nuevos" button instead.
- **Live unread counts need to know who I am:** `noteMessage(client, message, myId)` raises a count only for someone else's message newer than my read marker; the message listeners read my id from a ref, so their effect does not rejoin every topic when it changes.
- **Mentions are written by the database, never by the browser** (O2): `messages_write_mentions` (after insert) and `messages_rewrite_mentions` (before update) call `private.mentioned_users()`, which reads `@username` from the lowercased body (not after a letter, digit, `.`, `_` or `@`, so no email address; a trailing `.` trimmed) and keeps only active members other than the author. `mentions` grants `select` only: a forged insert is refused before any policy is asked. The message's `mentions` array comes from `message_json()`, so pages, sends and events carry it.
- **Before-update triggers run in name order:** `messages_guard_change` must refuse a forbidden edit before `messages_rewrite_mentions` touches `mentions`, and `g` sorts before `r`. A new before-update trigger on `messages` is named with that order in mind.
- **A count the sidebar asks for on every open needs its own index range.** `my_channels()` first counted mentions by joining `messages` for `created_at > last_read_at`, and the planner scanned every message (42 ms with 5,000). `mentions.created_at` is the message's time, copied in, so the count is one range on `(user_id, channel_id, created_at)` (2.9 ms). A copied column must never be written by anyone else: `mentions` has no update grant.
- **The @ list is a combobox the composer drives** (`MentionPicker.tsx`, lazy): the focus stays in the textarea (`aria-autocomplete`, `aria-controls`, `aria-activedescendant`); options are `role="option"` divs with `tabIndex={-1}`, a press on one is delegated from the listbox by `data-index`, and `pointerdown` is prevented so the field keeps the focus. oxlint's `jsx-a11y` refuses `role` on `ul`/`li` and a click with no key handler: those are why it is built this way. The channel's members are asked for only once `@` is typed (`useChannelMembers(channelId, wanted)`).
- **A chip is found by its text, not its colour.** The hidden highlight span in the list also has `bg-surface-selected`; a test counting chips by class found two. Count `span` elements whose text starts with `@` inside the message row.
- **When a conversation has mentions, its sidebar row shows only the ember mention count** (D1's `NavItem`); the neutral unread count comes back once they are read.
- **A notification level is the person's alone, and only their devices hear it** (O3). C1's column grant plus `private.guard_member_change()` refuse anyone else, a channel admin or a company admin included (`42501`); in a direct message the other person is not even shown my row, so their update matches nothing and raises nothing (an empty `200`). `notify_changed` (`{channel_id, notify}`) goes to `user:<me>` only when the level really changed, and `applyNotify()` patches that one row: no refetch. Solo menciones draws the same as Todos los mensajes in the sidebar (the owner's choice, 027); the level decides pushes (O4).
- **A muted conversation still counts** (`unread_count`, `mention_count` stay in the cache); `NavItem` hides them, `unreadTotal()` leaves it out of the icon badge, and unmuting shows the true numbers at once.
- **A menu opened from code focuses itself, not its first item** (Base UI, M4's actions and O3's levels): the first ArrowDown reaches the first choice. A test of the keyboard expects the menu focused after Enter.
- **The focus comes back to the bell after the menu's exit motion,** not in the same frame as the choice: a check right after the click finds it elsewhere. Wait for it.
- **Small buttons are drawn at 36 px and touched at 44** (D1: an invisible `::before` with a negative inset). A test of touch targets measures the box plus that inset, never the drawn box alone.
- **An archived channel's topic is not joined** (`topicsToJoin` leaves it out): a test that opens one must not wait for `joinedTopic('channel:…')`.
- **The choice group in `Menu`** (`choices`) is Base UI's `RadioGroup` with `GroupLabel` and `RadioItem closeOnClick` (its default is to stay open), the current one marked with a check and `aria-checked`.

**Search (O5)**

- **A whole-row reference reads every column.** `channel_messages()` runs as the caller and passes `m` (the whole row) to `message_json()`; Postgres checks that as `select` on every column of `public.messages`, which grants columns one by one. A new column without a grant broke it for everyone ("permission denied for table messages"); with a grant it would be readable through the API. So the body's words are a GIN **expression index** on `to_tsvector('simple', private.fold(body))`, which `search()` repeats character for character. A future column on `messages` meets the same rule.
- **Row-level security turns indexes off for operators that are not leakproof.** An index check runs before the policy, and a non-leakproof operator could reveal something about a row the policy hides, so Postgres will not use it: as an ordinary member, `@@` and `LIKE` read every message (290 ms at 50,000). `private.matching_messages()` and `private.matching_files()` (`security definer`, in `private`, not exposed) use the indexes with the read policy's own rule written out (active, and a member of the conversation) and return only ids; `search()`, run as the caller, reads those rows through the policies by id (equality on a uuid is leakproof). 2–30 ms at 50,000. Read the plan as a person, never as the owner: the owner bypasses the policies and the index looks fine.
- **`private.fold()` is `unaccent` with its dictionary named** (`extensions.unaccent('extensions.unaccent'::regdictionary, …)`), so it may be declared `immutable`, which an index needs. The browser folds the same way (`features/search/match.ts`: NFD, marks dropped, lower case), and marks matches in the text as written, character by character.
- **What people type never reaches `to_tsquery` as syntax:** `private.search_words()` splits on anything that is not a letter or a digit, and each word is quoted with `:*`. Quotes, `&`, `!`, `:*` and parentheses are separators (pgTAP proves none raises). LIKE patterns are built from the same words, so no `%` or `_` gets in.
- **Search results are memory only** (`['search', …]` is in `NEVER_STORED`, `lib/query.ts`, with `['files', …]`).
- **`loadThrough()` appends only below the message its request started from.** Two loads at once (a double press on a quote, or React running an effect twice in development) both appended the same pages, drawing a message twice (found in O5 by opening a result with `?at=`). The conversation page also handles each `at` once (a ref).
- **The 50,000-message test loads in one statement as the owner with `set session_replication_role = replica`** (no triggers: no events, no pushes) and deletes its channel the same way. Every run writes and deletes that much: free disk fell about 2 GB over a few runs while Docker's disk image kept the space.

**Tasks (O6)**

- **Inside a `security definer` function, `current_user` is its owner,** so it can never tell a request from the API: `private.stamp_task()` set `created_by` only "for the API" and never did, and every insert failed the policy's `created_by = me`. A trigger that decides by `current_user` runs as the caller (no `security definer`); give it the owner's rights only for what a member could not read.
- **Who may delete is a rule per action:** select, insert and update for members where they may write (`private.can_write()`, so never in an archived conversation); delete for the creator or `private.is_channel_admin()` (which covers company admins, while `can_write` requires membership: "a company admin only as a member"). In a direct message there are no admins: only the creator deletes.
- **A push has one subject:** `private.push_requests` holds a `message_id` or a `task_id` (with the `actor_id` who gave it), checked by `num_nonnulls(…) = 1`; `claim_push()` returns `{ message }` or `{ task }`. A task's notification has its own tag (`task:<channel>`), so it never replaces the conversation's messages.
- **A due date is a `date`, compared with today in the person's zone** (`localDate()`, `dueLabel()`, `isOverdue()` in `lib/format.ts`): Postgres' `current_date` is UTC on Supabase, so "overdue" is decided in the browser. Unit tests set `process.env.TZ = 'America/Bogota'` and try 23:30 (already tomorrow in UTC) and 00:30. End-to-end tests run their browsers with `timezoneId` at the real time: faking the page's clock hours away makes supabase-js take its token for expired.
- **A feature's panel inside another's sheet comes as a slot:** the conversation page passes the lazily loaded `TaskPanel` to `ChannelPanel` as `tasks`, so channels never import the tasks feature's files.
- **A sheet closed to go somewhere else leaves the focus alone** (`returnFocus` false): "Ver mensaje" closed the panel and opened the message, and the sheet then gave the focus back to the Tareas button.
- **Every word in the Spanish dictionary is first-screen code,** even one only a lazy tab shows: O6's 34 words were about half of its +2 kB.
- **The 50,000-message search test is `@slow`** (`npm run e2e:slow`): it wrote and deleted 100,000 rows per pair of full runs. Docker's disk image (`Docker.raw`) is a sparse file: its size on paper (245 GB) is not its use (`du`, 9 GB); free disk is what to watch.

**Task notices (O7)**

- **A notice is a message of kind `task`**, written by `private.write_task_notice()` (an after trigger on `tasks`, `security definer`) with an empty body and a snapshot in `task_event`. One stream, one index, one keyset page, the same `message_created`: a separate table would have to be merged in the browser.
- **The browser can never write one:** no insert or update grant on `kind` or `task_event` (a POST naming either answers 403), `guard_message_change()` refuses any API update of a notice (author and admins included), and `messages_check_reply_target` refuses a reply to one on every insert.
- **Quiet means four places:** `touch_channel()` (last activity), `my_channels()` (unread count and preview, `kind = 'text'`), `push_audience()`, and in the browser `noteMessage()`. A new place that counts or announces messages must skip `kind = 'task'` too.
- **Several notices from one edit are ordered by `clock_timestamp()`,** not `now()` (one transaction shares `now()`, and the id would decide): owner, due date, status. They land microseconds apart, often in the same millisecond, so the browser orders to the microsecond too (`newerFirst()` in `features/messages/thread.ts`): `Date.parse` keeps milliseconds only, and the random id decided 4 times in 15 before the fix.
- **An after-delete trigger also runs in a cascade:** deleting a channel deletes its tasks after the channel row is gone, and a notice inserted there would fail the whole delete; the trigger checks the channel still exists. With no `auth.uid()` (a profile's cascade, the owner's SQL) it writes nothing.
- **`kind` is now in `attachments` and `messages`:** a test's SQL joining both names `a.kind`.
- **A task made from a message repeats its text in the notice:** a test that finds the message by its text matches with `exact: true`.
- **A notice's date is a plain date** (`formatDueDate()`), never "Hoy": a record must not go stale.
- **The API returns at most 1,000 rows** (`max_rows` in `config.jsonc`), and `getDirectory()` asks for everyone in one request, by name. Every test run leaves its people in the local database: past 1,000 (1,307 on 2026-12-11), the directory loses the names at the end of the alphabet (Arabic after Latin), and member panels show empty rows. `supabase db reset` before a full run when the count is high (`select count(*) from public.profiles`). FMR has about 50 people; a team past 1,000 would need the directory paged.

**Reactions (M9)**

- **The browser names the message and the emoji; the database fills the rest** (`private.stamp_reaction()`, run as the caller): `channel_id` from the message, `user_id`, `created_at`. Insert is granted on `(message_id, emoji)` only, so naming `user_id` or `channel_id` answers 403. The generated `Insert` type still asks for both, so `react()` casts its row, with the reason beside it.
- **Once per person per emoji is the primary key** `(message_id, user_id, emoji)`: a repeated insert answers `23505`, which `react()` treats as done.
- **`reaction_changed` carries the message's whole list,** not "someone added 👍": applied twice it changes nothing, and `withReactions()` patches only a message already loaded.
- **A message's reactions come from `private.message_reactions()`** inside `message_json()`, run as the caller: a page asks nothing more (budget 8), and a page of 50 with reactions on every message took the same 22–25 ms as without.
- **The emoji row is the design system's `Menu` `quick` option:** Base UI `CheckboxItem`s (`menuitemcheckbox`, `aria-checked`) in a `Group`, drawn before the actions. Mine checked, never colour alone; the chip under the message has `aria-pressed` and a stronger border.
- **Playwright waits about 800 ms before clicking a menu item** (its actionability checks while the menu settles): time a reaction from the reacting person's own chip, drawn in the frame of the press, not from before the click. The real path is about 20 ms to the other browser.
- **Two menus on `/design-system` with the same trigger name broke its overlay test:** give every demo trigger its own name.

**Tasks for everyone (O8)**

- **Everyone is `owner_id = null`,** not a flag beside the owner: one fact, nothing to keep in step. `stamp_task()` checks a named owner only; `task_audience()` joins every member when there is none, minus the giver, the muted and those in focus. Moving a task was always open to every member (O6), so no policy changed.
- **"Mis tareas" is mine or everyone's:** `.or('owner_id.eq.<me>,owner_id.is.null')`, limited to my conversations by the policies; the live `/tasks` patch keeps a task with no owner too.
- **Zod drops fields its object does not name:** `send-push` parses the claim, so the new `everyone` flag vanished and a task for everyone was told as "te asignó una tarea" until the schema named it (optional, so older claims read). A field added to `claim_push()` must be added to the claim schema in `send-push/index.ts` too, and the cloud's `send-push` deployed again.
- **The local functions folder is mounted live** (`supabase/functions` into the runtime): an edit needs no restart; a stale-looking answer is the code, not the runtime.
- **The task form's "Todos" is the select value `everyone`,** never a person's id (those are uuids), turned into `null` on submit.

**Protected founders (A8)**

- **The first admin is `profiles.founder`,** at most one (`profiles_one_founder`, a partial unique index). `private.keep_founder()` runs before any update of `role`, `status` or `founder`, whoever writes (API, definer functions, the secret key, the owner's SQL): no demotion, no removal, no unmarking. A reset (`invited`) and a rename stay allowed. `remove-member` answers 409 `founder`.
- **A test that needs no admin but its own pauses the trigger** around that one line (`alter table public.profiles disable trigger profiles_keep_founder`, inside the rolled-back transaction): `accounts.test.sql` and `company_admin.test.sql` demote every admin to set up the last-admin cases.
- **The last-admin rule can no longer be reached through the app:** the founder is always an active admin. Its UI test became "the founder is offered neither Hacer miembro nor Eliminar"; the rule stays proved in pgTAP.
- **A channel's creator is `channels.created_by`** (`private.channel_creator()`, null for a direct message). Through the API, `guard_member_change()` refuses taking the creator's admin role and `keep_channel_creator()` refuses removing them by anyone but themselves; the database's own work (removal from FMRoom, a cascade) is not an API request and passes.
- **The member panel learns the creator in its one request,** embedded through the channel's key: `channel_members?select=…,channels(created_by, kind)`.
- **The migration marks the earliest active admin by itself:** on a project that already has its first admin, check before pushing (`select username from public.profiles where founder;` after, or the same order by `created_at` before). The seed marks Ana; the README's first-admin step sets it on a fresh project.

**Membership notices (C6)**

- **A membership notice is a message of kind `member`** (the value added in its own migration), written by `private.write_member_notice()` after a `channel_members` insert or delete. Who acted tells the action: the member themselves (joined, left) or someone else (added, removed); `remove_person()`'s setting with no caller is `removed` with no actor ("ya no está en el canal"). Nothing for a direct message, the creator's own row as the channel is made (the channel and the row share `now()`), a channel being deleted, or no caller and no removal under way.
- **Every place that excluded `task` now excludes anything but `text`** (`guard_message_change`, `check_reply_target`, `touch_channel`, `stamp_reaction`, `noteMessage`), so the next notice kind is quiet and unchangeable by default. `messages_notice_by_kind` replaced O7's constraint: each kind has exactly its own snapshot.
- **The secret key carries no person, but a pgTAP transaction may:** a `remove_person()` called after `as_person()` saw that person as the actor. Clear `request.jwt.claims` before acting as `service_role`.
- **Fresh channels now hold notices:** adding members writes "X agregó a Y", so a test expecting an empty conversation must make one with no members added.
- **The member panel's remove action is "Quitar del canal".** A test that checks an action is absent must use the real label: a wrong one passes for nothing (041's first test did).

**The first admin reads every channel (A9)**

- **One helper decides reading, `private.can_read(channel)`:** a member, or the active founder for a public or private channel. It replaced `is_member` in every read rule: the select policies on `messages`, `attachments`, `mentions`, `tasks` and `reactions`, `can_read_attachment()` (file addresses), `is_member_of_topic()` (the live topic) and search's two helpers (which write the rule out). `is_member` itself is unchanged: every write (`can_write()`, a person's own row, `mark_read`, the focus note, `push_audience`) still requires membership, so read-only is the database's word.
- **A direct message is never the founder's:** `can_read` admits only `public` and `private`; pgTAP proves its messages, topic, search and `other_channels()` stay closed.
- **`other_channels()` is the founder's second sidebar request** (budget 8's stated exception), asked only when `me.founder`; `refresh()` invalidates it with `my_channels()` in one call (a predicate on `['channels', …]`), since joining or leaving moves a channel between the two lists.
- **A view-only channel is a `MyChannel` with `viewOnly`** (`asViewOnly()`, client-only): the page draws it with no composer ("Solo lectura"), only "Copiar texto", no reactions, the task panel read-only, no `mark_read` and no focus note, and joins its topic itself (`useMessageTopics` for that one id), since the shell joins only my channels.
- **`joinedTopic()` must be armed before the page's socket opens:** it watches sockets created after it is called. A test that signs in first and arms later waits forever.

**Mention everyone (O9)**

- **`@all` and `@todos` expand inside `private.mentioned_users()`,** the one rule for who a body mentions (send and edit), so the rows, the counts, the push audience and the muted's quiet dot follow with no other change. The word keeps a username's boundaries: `@allison` and `x@all.com` are not it, a trailing `.` is punctuation.
- **The words are reserved** by a check constraint (`profiles_username_not_reserved`) and by `username_available()`, so `create-member` and `update-member` refuse them through their existing availability check.
- **The chip is drawn from the message's `mentions`:** `@all`/`@todos` is a chip when anyone was mentioned, mine (ember) when I was. The @ list's first row (`EVERYONE_ID`) inserts the word being typed.
- **A Realtime restart mid-run drops live events:** a test that waits for a live count then fails as a bare timeout. `docker ps` shows the restart (realtime "Up 3 minutes"); rerun before blaming the code.

**Deploy (P1)**

- **`supabase config push` sends everything the config declares,** `localhost` as the site address included. The cloud's own values live in `remotes.production` in `supabase/config.jsonc`, applied only when a command targets its `project_id`. The CLI validates that `project_id` even locally (20 lowercase letters; an unresolved `env()` fails every local command), so it is a placeholder until the real ref is written in. `config diff` shows a push before it happens.
- **`db push` writes Vault secrets from `db.vault`** in the config and the matching `remotes` block (unless `--skip-vault`): the cloud's `project_url` is set that way, never by hand. Never `--include-seed`: the seed's test people, the tests' push service and `kong:8000` are local only.
- **CLI 3's targets differ by command:** `db push`, `db advisors` (and `gen types`, `migration list`) hit the local stack unless given `--remote`; `config push`, `functions deploy` and `secrets set` act on the linked project. Every hosted change asks first; never pass `--yes` without the owner's go-ahead.
- **Cloud values never go in `web/.env.local` or `.env.production.local`:** a plain `vite build` reads both, so every local test build would point at the cloud. The cloud build is its own mode (`npm run build:cloud`, `--mode cloud`, `.env.cloud.local`), and the headers plugin refuses it with a non-https address.
- **The content security policy is written at build time** (`vite-plugins/security-headers.ts` → `dist/_headers`): the Supabase origin comes from the build's env, and the inline theme script in `index.html` is allowed by its SHA-256, computed from the built page. A second inline script fails the build; change the theme script and its hash changes with it. `style-src` keeps `'unsafe-inline'` for React's `style` attributes.
- **`vite preview` ignores `_headers`;** `npx wrangler pages dev dist` serves them as Pages will (no account needed). `e2e/csp.build.spec.ts` gives each preview response the `/*` headers through `context.route`, with the worker blocked (its own requests bypass routes) and the `local-network-access` permission granted: a page Playwright fulfils is no longer "local" to Chrome, whose Local Network Access rule then refuses its requests to `127.0.0.1`.
- **"No hay conexión" on an admin action usually means the function is not deployed** (P1): the cloud answers a missing function with 404, the browser's preflight fails on it, and supabase-js reports a fetch error (`FunctionsFetchError`), which the app shows as no connection. `curl -X OPTIONS https://<ref>.supabase.co/functions/v1/<name>` with no credentials tells: 404 `NOT_FOUND` is not deployed. A 500 with `Sb-Error-Code: EDGE_FUNCTION_ERROR` is the function's own answer: read DevTools → Network → the request → Response (`not_configured` is a missing secret, `DEFAULT_PASSWORD` in P1).
- **The gateway's token check works with the cloud's new tokens** (P1, 2026-12-11): requests carry ES256 user tokens (`Sb-Jwt-Alg`), and `verify_jwt` (on for the three admin functions) let them through. No change was needed.
- **The cloud's Auth accepts the hidden `.invalid` sign-in address** (P1): the first admin was created in the dashboard as `<username>@users.fmroom.invalid` and signed in by username.
- **The real default password never goes in `supabase/functions/.env`** (P2): that file is the local stack's, and the tests read their `DEFAULT_PASSWORD` from it. During P1 the real one landed there (the cloud then answered `not_configured`), the local functions kept the invented one they read at start, and 96 tests failed with "no token for …". Compare without printing: `shasum` of the file's value against `docker exec supabase_edge_runtime_fmroom printenv DEFAULT_PASSWORD`. The cloud's goes only in the short-lived `.env.cloud.local`.
- **A secret is set from a file, never on the command line** (P1): `secrets set --env-file` with a git-ignored file, then delete it. A `DEFAULT_PASSWORD` line added after the file was sent never arrived, and the function answered `not_configured` until it was sent again. Secrets need no redeploy.
- **`supabase link` makes the local stack copy the cloud's versions** (found in P3): it writes `supabase/.temp/rest-version`, `gotrue-version`, `storage-version`, `postgres-version` and `storage-migration`, and the next `supabase start` pulls those images. The cloud's PostgREST `v17.1` has no public image under that tag, so the stack would not start after a restart ("ImagePrepullError … not found"); a stack already running hides it until then. Those five files were moved to `supabase/.temp/linked-versions-aside/` (git-ignored; the link itself is `project-ref`, kept), and the stack starts on the CLI's own versions. A later `link` writes them again: move them aside again before a local start.
- **A Pages deployment's own address (`<hash>.fmroom.pages.dev`) has no certificate for its first minutes or so;** `fmroom.pages.dev` and the custom domain work at once. The custom domain's certificate is Google Trust Services', allowed by the domain's CAA records (Let's Encrypt, `pki.goog`, Sectigo).
- **FMR's domain is `forestmediarecords.com`** (`forestmr.com` does not resolve), with its DNS on Vercel. A Workers custom domain needs the zone on Cloudflare; Pages takes `room.forestmediarecords.com` through a `CNAME` to `fmroom.pages.dev` kept at Vercel. Resend's records go in the same DNS.

**Phones (P2)**

- **The shell's height is the visible part of the screen, not `100dvh`** (`lib/viewport.ts`): `--app-height` follows `visualViewport.height × scale` (a pinch-zoom must not shrink the app). An iPhone's keyboard shrinks neither `100vh` nor `100dvh`; Safari slides the page up instead, so while the shell is up (`data-app-shell` on `<html>`) the page is scrolled back to the top. Android Chrome also shrinks its layout from `interactive-widget=resizes-content` in the viewport meta. The sign-in pages are ordinary scrolling pages and are left alone.
- **Overlays fit the same height:** a sheet's viewport is `top: 0; height: var(--app-height)`, a dialog is centred at `--dialog-center` with `--overlay-max-height`, so a field in either stays above the keyboard.
- **Safe areas are three utilities** in `globals.css` (`safe-x`, `safe-top`, `safe-bottom`; `env(safe-area-inset-*)`, zero where the device draws nothing): the shell pads its sides and top, the conversation column and the sidebar pad their bottoms (the column's colour is the composer's, so no strip shows).
- **A keyboard is tested by faking `visualViewport`** (`e2e/phone.spec.ts`): an init script replaces it with an `EventTarget` whose `height` the test lowers, then dispatches `resize`. Chrome reports no safe-area insets, so the test checks the rules exist; the real notch is checked by hand.

**Original quality and videos (037)**

- **A new enum value gets its own migration:** `alter type … add value` cannot be used by a constraint or function in the transaction that adds it, so `video` is added alone (`…_video_kind.sql`) and used in the next file.
- **The composer has two file inputs:** "Foto o video" (`accept="image/*,video/*"`, first) and "Archivo · calidad original" (no filter, second). A test picks with `locator('input[type=file]').nth(0)` or `.nth(1)`; `setInputFiles` ignores `accept`.
- **A recording made in a browser (WebM) has no length** until its end is asked for: `readVideo()` seeks to `Number.MAX_SAFE_INTEGER` and waits for `durationchange`. Test videos are recorded in the page from a canvas (`captureStream` and `MediaRecorder`), so they meet exactly this.
- **A video's address is signed when play is pressed,** as a voice note's; only its poster is in the conversation's batch. A test proves no request for the video before play.
- **The play button becomes the player:** a locator built from the button (its parent) stops resolving after play; find the box through the `<video>`.
- **Location in an original JPEG is removed in place** (`lib/exif.ts`): the GPS directory's entries and their values are zeroed and its count set to 0, an XMP block naming GPS is blanked with spaces; the length, the rotation and the picture are untouched. HEIC is sent as it is (the owner's answer), and the menu says so.
- **`jsx-a11y/media-has-caption` is silenced on the video alone,** with the reason beside it: a clip someone filmed has no captions to load, and an empty `<track>` would only pretend.
- **A menu caps its width** (`--menu-max-width`, `collisionPadding`): the attach menu's hints made it 5 px wider than a 360 px screen.

**Areas (036)**

- **A person's areas travel with the directory,** embedded through the foreign keys (`profile_areas(areas(id, name))` in `getDirectory()` and `getPeople()`), so no screen asks for them separately; only `/admin` reads the whole list (`['members', 'areas']`). `profile_changed` carries no areas: `applyProfileChange()` keeps the ones cached, and `areas_changed` (no payload, once per statement) makes the app read the members queries again.
- **An area's id is the database's:** only `name` is granted for an insert, so the browser cannot choose one (a test that inserts with an id gets `42501`). Find a test's area by its name.
- **A refused update or delete on `areas` raises nothing:** it matches no row. `renameArea()` and `deleteArea()` ask for the rows back (`.select('id')`) and treat none as refused.
- **A toast is a dialog whose name can start like another's** ("Áreas de Beto guardadas." and the dialog "Áreas de Beto"): match dialog names with `exact: true` when a toast may be up.
- **Areas sort by Spanish collation** (`localeCompare(…, 'es', { sensitivity: 'base' })`): "Área…" comes before "Marketing". A test that reads a person's line expects that order.

**Accounts without email (032)**

- **Sign-in is by username over a hidden address.** Supabase Auth signs in by email, so an account's Auth address is `<username>@users.fmroom.invalid` (`.invalid` is reserved: no mail can ever be delivered). The browser builds it (`features/auth/address.ts`) and so do the functions (`supabase/functions/_shared/accounts.ts`): keep the two in step. Auth accepted every username shape our rule allows (`.ana`, `a..b`, `___`), checked locally; check the cloud with the first account made. A public "which address belongs to this username" function would list who has an account: never.
- **"Must change the password first" is a state in the row, not a route guard.** A new or reset account is `invited`, which every policy already reads as nothing; only `finish_setup()` moves it, and only once `auth.users.encrypted_password` differs from the hash `private.temporary_passwords` remembered when the admin set the default (any new password is a new bcrypt hash). The default password itself never reaches the database.
- **An invited person reads their own profile, nothing else** (one select policy, `is_active() or (id = me and status = 'invited')`, so the advisors' multiple-permissive warning stays quiet): the shell needs their status to send them to `/set-password`. A removed person still reads nothing (A6's "saved token returns no rows").
- **The default password is the function secret `DEFAULT_PASSWORD`.** Locally an invented one in the git-ignored `supabase/functions/.env` (read at `supabase start`: stop and start after changing it); the tests read it from there. In the cloud, the owner sets it with `supabase secrets set`. `create-member` and `update-member` answer 500 `not_configured` before doing anything when it is missing.
- **A reset is checked before it changes anything.** `update-member` refuses the last active admin itself before setting the default password, because `reset_person()` (whose trigger would refuse it too) runs after the password already changed. `create-member` deletes the Auth user it made if `prepare_person()` fails.
- **A reset tab leaves with its own message:** `reset_person()` sends `access_revoked` with `{ reason: 'reset' }`, `watchAccess()` passes the reason to `signOutRevoked()`, and `/login?reason=reset` says an admin reset the password. A tab that only notices later (its profile comes back `invited` after being active) does the same.
- **The username is no longer the person's** (`update (username)` revoked from `authenticated`, 032): a PATCH of it answers 403. Settings shows it fixed; the admin's Rename changes the Auth address first, then the profile, and undoes the first if the second fails.
- **zsh and bash both keep `\"` inside `"$( … )"`:** a JSON body written `"{\"username\":\"$U\"}"` inside `echo "$(curl … -d …)"` arrives with its backslashes, and the function answers `invalid_body`. Build bodies in a variable first (`B='{"username":"'$U'"}'`), then call.

**Push (O4)**

- **Who is told is SQL, not function code:** `private.push_audience(message, focus)` (the conversation's active members but the author, at `all` or at `mentions` when mentioned, never `none`, never with a current `channel_focus` row; one row per device), read by `claim_push()` and by the queue's check. pgTAP proves every case; `send-push` only writes the text, encrypts, sends and deletes what is gone.
- **The queue asks only when someone might be told:** `messages_queue_push` (deferred, at commit) writes a one-time row in `private.push_requests` and calls `pg_net` only if the audience without the focus check is not empty, so the many messages nobody subscribed would hear cost nothing. The claim is honoured 10 minutes; a daily job (`push-requests-sweep`, 04:15 UTC) drops unclaimed rows.
- **`send-push` reads its VAPID pair from `supabase/functions/.env`** (git-ignored; `web/scripts/vapid-keys.ts` writes it and `VITE_VAPID_PUBLIC_KEY` in `web/.env.local`, never printing the private key). The local stack reads that file only at `supabase start`: after changing it, `supabase stop` then `supabase start`. It answers 500 `not_configured` before claiming anything when a key is missing, so no request is used up.
- **Web Push is our own WebCrypto code** (`supabase/functions/_shared/web-push.ts`, RFC 8291 and 8292). `web-push.test.ts` checks it against the RFC's own worked example, byte for byte. Its header is 86 octets, which does not end on a base64 boundary: compare the header and the ciphertext apart, never two base64 strings joined.
- **A subscription's endpoint must be a known push service's** (`private.push_services`, a trigger, `23514`): the browser sends it, and our function POSTs to it, so anything else would be a request to an address someone chose. The local seed alone adds `http://host.docker.internal:<port>/`, the tests' push service.
- **The tests' own push service** (`e2e/push-service.ts`) listens on this Mac; the function reaches it at `host.docker.internal` (Docker Desktop). It decrypts each push as a browser would and verifies the VAPID token, so no test needs the internet. A test subscribes a person with keys it holds (`browserKeys()`).
- **`channel_focus` is written by the open conversation** (`useReportFocus`): noted when the tab is visible and the window focused, renewed every 30 s, cleared on blur, hide or leaving. A full reload or a closed tab skips the cleanup, so the note lapses after 45 s (by the database's clock): a test that leaves a conversation moves within the app, never with `page.goto`. Every Playwright page reports `document.hasFocus()` as true.
- **Budget 8 counts reads** (decided 2026-12-09): `isApiRead()` in `e2e/helpers.ts` (a GET, or a reading function); `mark_read()` and the focus note are writes after the conversation is on screen.
- **Playwright's windows are incognito, and Chrome has no Push API there** (`pushManager.subscribe` fails; the app shows "No se pudieron activar las notificaciones."). Even a persistent profile under automation gets an endpoint Google's push service answers 410 at once. So tests replace `getRegistration()`'s `pushManager` and `Notification` in an init script (`stubPush()` in `e2e/push.spec.ts`, kept across reloads in `sessionStorage`), and a real delivery through Google is checked by hand.
- **`ServiceWorker.deliverPushMessage`** (the browser's debugging protocol) delivers a push to the built worker with no push service. Registration ids are "0" in every context: take the version whose `controlledClients` holds this page's target (`Target.getTargetInfo`), after a reload so the worker controls the page. Headless Chrome's `getNotifications()` came back empty in about half the runs although every `showNotification` resolved: the test records what the worker shows (`push.build.spec.ts`), and Chrome showing it is by hand.
- **The permission is asked inside the press,** before anything awaits (`settings-section.tsx`): an iPhone and some browsers refuse a request made later. The switch is disabled until the profile is known, or an early press would do nothing.
- **Signing out ends this device's pushes:** Settings deletes the row, then signs out; `clearLocalData()` (every `SIGNED_OUT`, or a different person) unsubscribes the browser, so a previous person's pushes can never reach the next one. A row left behind dies at its first 410.
- **The worker's TypeScript has its own config** (`tsconfig.sw.json`): it needs `allowImportingTsExtensions` to import `sw-push.ts`, whose functions are plain so Vitest tests them.
- **"No notification" is usually the device, not the server.** `send-push` answers `{ sent, gone, failed }`, kept by `pg_net` in `net._http_response`: `sent` means the push service took it. In O4's check by hand, three pushes were `sent` and nothing showed, because macOS was not allowing Chrome's notifications (System Settings → Notifications → Google Chrome; a Focus mode hides them too). Look there before touching the code. In DevTools → Application → Service workers, the "Push" button shows our worker's "FMRoom" notification with no server at all.
- **`pg_net` keeps a queued request's body as `bytea`:** read it with `convert_from(body, 'utf8')`. And in SQL, `-` binds tighter than `->`: write `(c -> 'message') - 'channel_id'`.
- **Memoized rows need stable props.** An `author` object built per row per render re-rendered every message on every new one: build them once per directory change (`useMemo`).
- **Sibling keys must differ.** The list, the composer and the panel were all keyed by the channel id: React kept a stale second list on screen. Key siblings `list-…`, `composer-…`.
- **Long tasks are measured from the page's own work.** Code run by Playwright's `evaluate` is not a task of the page, so a "proof" busy loop must run from a `setTimeout`; the budget test proves the observer sees one before counting.
- **The list re-renders are the frame rate.** A new message must not re-render every row: stable keys, memoized rows, and no object created in render passed to them.
- **The region cannot be changed later.** Measure the candidates from Medellín before creating the cloud project.
- **A free Supabase project pauses after about a week without use** and takes time to wake. Fine while building, not for the team.

**Tooling**

- **Vitest turns imported CSS into an empty string,** even with `?raw`. A test that reads a stylesheet reads it from disk (see `src/styles/contrast.test.ts`).
- **Tests have their own TypeScript config** (`tsconfig.test.json`, with Node types); the app's config has no Node types on purpose, so app code cannot use Node APIs. `scripts/` and `e2e/` share `tsconfig.e2e.json` (Node and DOM types).
- **`scripts/render-icons.ts` waits for the monogram to decode and paint** before each screenshot; without that a shot can come out as a blank black square, with no error.
- **Contrast is a test, not a review.** `src/styles/contrast.test.ts` reads every theme role from `globals.css` and fails under 4.5:1 for text or 3:1 for borders and focus rings. A new role or tint gets a line there in the same change.
- **`src/routeTree.gen.ts` is generated by the router plugin** when `npm run dev` or `npm run build` runs, and committed, because `npm run typecheck` runs without Vite. After adding or renaming a route, run one of the two before the type check. Route files export `Route` and keep their component private: that is what makes each page its own chunk, and `.oxlintrc.json` turns `only-export-components` off for `src/routes/` for that reason.
- **Playwright runs two workers** (`playwright.config.ts`): three made Chrome launches time out on this Mac while the local stack runs. A test that fails "while setting up context" before its first line is that, not the app.
- **The Playwright `build` project serves the production build on port 4173,** and both servers are reused if already running. A stale preview from an earlier session would be tested as if it were new: stop it first after changing the app.
- **`npm audit` reports moderate issues in `workbox-build`'s `glob` and `minimatch`.** It is a build-time tool that reads only our own file patterns and never ships. `npm audit fix --force` would downgrade `vite-plugin-pwa`; do not run it.
- **The Supabase CLI changes between versions.** Confirm a command with `--help` before writing it into a script or this file. Create migration files with `supabase migration new`, never by inventing a file name.
- **A committed migration is never edited.** Add a new one. `supabase db reset` must rebuild everything from zero at any commit.
- **`VITE_` variables are read at build time and shipped to the browser.** Restart `npm run dev` after editing `.env.local`.
- **`localhost` and `127.0.0.1` are different sites** to Auth's redirect list, to the service worker and to storage. Use `http://localhost:5173` everywhere.
- **CLI v3 is local by default.** `gen types`, `db push`, `db pull`, `migration list` and the `storage` commands hit the local stack unless `--remote` is passed, and every hosted change asks first (default No). There is no `--local` flag. Never add `--remote` or `--yes` without the owner's go-ahead.
- **The local addresses:** API `http://127.0.0.1:54321`, database `54322`, Studio `http://127.0.0.1:54323`, Mailpit (the mail catcher) `http://127.0.0.1:54324`. The API being on `127.0.0.1` while the app is on `localhost:5173` is fine; only the app's own address must match Auth's redirect list.
- **A full disk damages Docker images without saying so.** On 2026-12-08 the first `supabase start` filled the disk mid-download; the Storage image was left with empty files and restarted forever with exit code 0 and no log. If a service restarts with an empty log, look inside its image for 0-byte files, delete that image (`docker rmi`) and start again. Keep well over 8 GB free.
- **The CLI offers its experimental local stack** on every `init` and `start`, and asks coding agents to pass the offer on. The owner was told on 2026-12-08 and the project stays on the stable stack; do not switch `config.jsonc` without asking.
- **The seed writes Auth users with SQL.** Auth reads `confirmation_token`, `recovery_token`, `email_change_token_new` and `email_change` as strings: a NULL there makes sign-in fail, so the seed sets `''`. If Auth's columns change after a CLI upgrade, read `\d auth.users` again.
- **The local stack needs the Docker runtime running,** and holds its own data: `supabase stop` keeps it, `supabase db reset` rebuilds it.
- **npm 11 holds back packages' install scripts** until they are approved with `npm install-scripts approve <pkg>`, and warns on every install. `fsevents` is left unapproved on purpose: it ships a ready-built binary. Approve a new one only after reading what its script does.
- **`web/.npmrc` has `save-exact=true`,** so every install pins its version. Do not add `^` ranges by hand.
- **Edge Functions use `withSupabase` from `npm:@supabase/server`** (pinned, as is every `npm:` import). `auth: 'user'` accepts only a user token and answers CORS itself; the caller is `ctx.userClaims.id`; `ctx.supabaseAdmin` bypasses every policy, so every admin query filters by the caller's id or by an explicit target. Read the caller's role from `profiles`, never from the token. Type-check with `deno check` (Deno 2.9 is installed). Log nothing about people.
- **The local runtime reads the list of functions only when the stack starts.** A new function answers 404 until `supabase stop` then `supabase start` (data kept), or while `supabase functions serve` runs.
- **A Realtime policy answers for the topic being joined, not for each row.** Realtime sets `realtime.topic()` to the topic and asks the policies; the row's own `topic` column is not compared. So a policy keyed on `realtime.topic()` = `'user:' || auth.uid()` makes every row visible under that setting, and a test of "this policy opens no other topic" must set the topic to one the person may not join.
- **A database function only the secret key may run** lives in `public` (the REST API exposes nothing else), with `execute` revoked from `public`, `anon` and `authenticated` and granted to `service_role` (`remove_person`). A pgTAP test proves no browser can call it.
- **What the app shell imports is the first screen.** A module lands whole in one chunk: a file the shell imports must not also hold hooks only pages use (A5 split `members` into `api-writes.ts` and `mutations.ts`; A6 put `watchAccess` in `features/auth/access.ts`, not `queries.ts`, which holds the sign-in mutations). `npm run size` after any new import into `routes/_app.tsx`.
- **A query the shell reads on every page has a `staleTime`** (30 s for my channels, my profile and the directory). With 0, the focus event that comes with opening or reloading the page asks a second time, and budget 8 counts it. Invalidation (a live event, a reconnect) ignores `staleTime`.
- **What comes back from the device is never fresh.** The persisted copy keeps the time it was fetched and is written about once a second, so with a `staleTime` a reopen within 30 s would trust an old copy and never ask (a channel joined while the app was closed stayed hidden, C3). `afterRestore()` in `lib/query.ts` invalidates every query once the copy is restored (`onSuccess` of `PersistQueryClientProvider`): painted at once, asked once.
- **A query function with no session throws; it never answers "nobody".** A tab that is signing out can still run a query for a moment: `getMyProfile()` returning `null` then was cached, and the next sign-in within 30 s took the person for not active and loaded nothing (C3). `null` means "signed in, cannot read it" (invited, removed); no session is an error.
- **The cache is written to the device about once a second.** A test that goes offline right after the app loaded must first wait for the query to be stored (`cachedQuery()`), or it tests an empty cache.
- **A test that acts the moment the app appears races its socket.** The topics are joined a moment after the first paint; wait for the server's join reply (`joinedTopic()` in `e2e/helpers.ts`) before causing a live event.
- **An open sheet or dialog hides the page behind it from accessibility queries** (Base UI makes the rest inert). A test that checks the header while a panel is open finds nothing: close the panel, or look inside it.
- **Realtime frames are JSON arrays** (`[join_ref, ref, "realtime:<topic>", "phx_reply", {…}]`), not objects: find the topic with `/"realtime:([^"]+)"/`. `joinedTopics()` in `e2e/direct-messages.spec.ts` collects every topic joined as it happens, for a topic whose name is known only later (a direct message just started).
- **A dialog stays in the page while it closes** (its exit motion): text it showed (a username) is found twice for a moment. Scope the check to where it should be (`getByRole('banner')` for the header).
- **Every other member's row in the panel has a menu now** ("Enviar mensaje", M3); the admin actions are added to it only for those who manage.
- **Toasts are dialogs too** (Base UI gives them `role="dialog"`). Find a panel by its name (a channel's sheet is named after it) or by what only it has (its tabs), never as "the last dialog".
- **Arm a wait for a socket event before the page that sends it opens.** `joinedTopic()` listens from the moment it is called; armed after the join it waits forever, and the test fails as a bare timeout with no step.
- **A press while a name is being checked must not be swallowed.** Save and Create show as busy while a public name is checked (`loading={pending || waiting}`), so the press waits for an enabled button instead of doing nothing.
- **Every new word grows the first screen.** The Spanish dictionary is first-screen code (English is lazy), so a feature's words count against budget 1: C5's twenty added about 0.5 kB.
- **A hidden `, Privado` in a link's text makes Chrome's accessible name "direccion , Privado"** (a space before the comma). Match such names by their start (`/^direccion\b/`), not exactly.
- **The A6 "profile came back empty" backup checks that a session is still there** (`getAuthState()`): a sign-out in another tab also empties the profile, and must not be shown as a removal.
- **Offline reloads and speed budgets run on the production build:** a spec named `*.build.spec.ts` runs in the `build` project (port 4173, the service worker, React in production mode). CPU slowdown through CDP: `Emulation.setCPUThrottlingRate` with rate 4.
- **A check by hand that sends into a seeded channel reorders everyone's sidebar** for the next test run: `supabase db reset` after it.
- **The budgets are measured with nothing else running:** they have their own Playwright project, `budgets` (`messages.build.spec.ts`), which waits for `build`, which waits for `dev` (`playwright.config.ts`). A Chrome recording audio in the other worker stretched one task of the 500-message scroll to 54 ms (M7); P1's content-security test records a voice note on the build, and beside it the scroll had a 59 and a 68 ms task in full runs, 0 alone (032). A failing earlier test therefore skips the later projects.
- **`filter({ has })` takes a locator relative to each item:** one that starts from the page's log matches nothing.
- **A running clock counts whole seconds** (recording time, a playing note's position: `Math.floor`); a note's stored length rounds. A test of a clock accepts the second either side of the expected one.
- **Every spec imports `test` and `expect` from `e2e/fixtures.ts`,** whose automatic fixture closes, after each test, every window the test opened with `browser.newContext()`. Playwright closes those only when the worker ends: over a full run they pushed this Mac 10 GB into swap until the disk filled and Docker stopped (M3). With the fixture free space stays flat and a run takes 1.8 min instead of 2.5.
- **Watch the disk during long runs on this Mac.** Swap lives on the same disk; keep several GB free. A run can be guarded by a loop that stops Playwright under 1.5 GB free (used in M4).
- **Tests that change roles run one at a time** (`test.describe.configure({ mode: 'serial' })` in `e2e/admin.spec.ts`), and the last-admin test first demotes any admin an earlier run left behind. Test people get unique names (`Prueba <random>`), because every run leaves its people in the local database and `/admin` lists them all.
- **A regression test is proved by failing without its fix.** Take the fix out (all of it: an import left unused fails `tsc -b`, and Playwright starts both servers, the production one with `npm run build`, even for `--project=dev`), see the test fail, put the fix back. A test that passes either way is timing, not a test (C3's first reload test was).
- **`npm run e2e:slow`** runs the tests tagged `@slow` (they wait out a real token lifetime, about 6 minutes); `npm run e2e` skips them. Run it when Auth, Realtime or the removal path changes.
- **"Sign out other devices" revokes refresh tokens, not access tokens.** `signOut({ scope: 'others' })` after a password reset stops every other session from renewing; an access token already issued works until it expires. Anything that must stop at once is enforced by the database (`profiles.status`), not by sessions.
- **Tests that change a password use a fresh person.** `createActivePerson()` in `e2e/local-stack.ts` makes one through the real path over the API (`create-member` as Ana, the default password, a password of their own, `finish_setup`); the seeded people's passwords never change. `createInvitedPerson()` stops before the person chooses.
- **`Vinyl` has `role="status"`** (it announces loading). A test looking for a neutral `InlineAlert` on a page with the record finds two statuses: match the text instead.
- **`realtime.send()` never fails loudly.** It runs with the caller's rights and turns any error into a `WARNING`, so a trigger that calls it as the signed-in person loses every event without a sign. Each broadcast trigger's function lives in `private`, `security definer`, `search_path = ''`, doing that one write; a pgTAP test reads `realtime.messages` to prove the event is written.
- **Testing a Realtime policy in pgTAP:** set `realtime.topic` with `set_config('realtime.topic', '<topic>', true)` and read `realtime.messages` as the person; that is what Realtime asks when a socket joins. `anon` keeps Supabase's own grant on `realtime.messages` (that schema is Supabase's and locked since 2026-07); with no policy for it, it receives nothing.
- **Storage refuses a direct SQL delete** (`storage.protect_delete()`), unless `storage.allow_delete_query` is `true`, which the Storage API sets. pgTAP tests of delete policies set it the same way.
- **Safari cannot encode WebP from a canvas.** `toBlob(…, 'image/webp')` returns a PNG there, silently. Check `blob.type` after every encode and fall back to JPEG (`features/members/avatar-image.ts`). WebP also does badly on noise: a test picture must look like a photo, or Chrome falls back to JPEG too.
- **The language lives in the profile (A5).** Switching it saves to `profiles.locale`, and the profile's language wins when the app opens. A test that switches the language or edits a profile uses a fresh person (`createActivePerson()`), or the seeded people change for every later test.
- **The language radio moves only after the dictionary loads** (English is its own chunk). A test clicks it and waits for the new text; Playwright's `check()` looks at once and fails.
- **Colours ease for 200 ms when the theme changes.** A screenshot right after the switch catches them half-way; wait out the transition.
- **A test reads another browser's cache from IndexedDB:** `cachedQuery(page, key)` in `e2e/helpers.ts`. The persister writes about once a second, so poll.
- **`supabase db advisors` is marked for deprecation** (CLI 3.5 says so on every run, suggesting `supabase issues`). It still works; check `supabase issues --help` when it stops.
- **End-to-end tests read the local database with `sql()`** (`e2e/local-stack.ts`, `docker exec … psql`, local stack only), to check what the API cannot show, such as files gone from `storage.objects`. **Test pictures are made with `pngBuffer()`**; never a real one.
- **Mailpit's API** (`http://127.0.0.1:54324/api/v1/messages`) is how tests prove nothing was sent (`mailCount()` in `e2e/local-stack.ts`).
- **zsh is the shell:** `$var:flags` is read as a modifier on `$var` (write `${var}`), and `${1:+-H "…"}` passes one malformed argument to `curl`. Spell headers out.
- **Edge Functions run on Deno, not Node.** Imports, environment variables and available packages differ; check that a package runs there before depending on it.

---

# 12. Checks to run

Run them and report the real output. Never claim a check passed without running it.

**App** (from `web/`)

- `npm run typecheck` and `npm run lint` — always.
- `npm test` — always.
- `npm run size` — always; report the numbers when they moved.
- `npm run build` — when routes, config, the service worker or environment handling change.
- `npm run e2e` — when a flow two people share changes.
- `npm run dev` with the local stack running, and click through in two browsers — for UI changes. Check at 360 px and at 1280 px, in both languages and both themes.
- The production build, throttled, against the affected speed budget — when the entry bundle, the message list, the sidebar or the service worker change.

**Database** (from the project folder)

- `supabase db reset` — whenever a migration is added: the schema must build from zero.
- `supabase test db` — always when the database changed.
- `deno check` on the functions, and `deno test supabase/functions/_shared/web-push.test.ts supabase/functions/send-push/text.test.ts` — whenever a function or `_shared/` changes.
- `supabase db advisors` — whenever a table, policy, function or view changed; nothing may stay open.
- `npm run types` and then `npm run typecheck` — whenever the schema changed.
- `explain analyze` as an ordinary seeded person — for any new query on `messages` or a query a policy joins into.

**Both**

- When the data model changes: the pgTAP tests, the regenerated types, the type check, and one click-through with two browsers.
- When an access rule changes: its refusal test, and one direct request made outside the app with an ordinary person's token to show the database refuses it.

---

# 13. When in doubt

Keep it small. Read the doc instead of guessing. Put the rule in the database and prove it with a refusal test. Show cached content first. Measure the production build. Write the word in both languages. Save a prompt and get approval before coding. Run the checks. Share exact test steps. Teach the decision you just made.
