# 002 — Local Supabase

## Goal

A local Supabase stack (Postgres, Auth, Realtime, Storage, the mail catcher) runs on the Mac from `supabase/` in the repo, holds three invented people, and the app has its one Supabase client, typed from the database, that signs one of them in.

## Feature

**S2 — Local Supabase.** Done when: `supabase status` shows the stack, and the page signs in as a seeded person and logs that person's id.

## Docs read

- `https://supabase.com/changelog.md`, scanned for breaking changes. One applies: **CLI v3 (2026-11-04)**. Database commands (`gen types`, `db push`, `migration list`…) now run against the local stack unless `--remote` is passed; every command that changes a hosted project asks first and defaults to No; the mail catcher's config section is `[local_smtp]` (the old `[inbucket]` makes `supabase start` fail). `brew install supabase/tap/supabase` installs v3; npm shows 3.5.0 today.
- `docs/guides/local-development/cli/getting-started.md`: install with Homebrew; the stack runs in containers. On macOS Supabase recommends OrbStack over Docker Desktop (more reliable volumes and networking, lighter); Rancher Desktop, Podman and Colima also work. `supabase start` prints the API address (`http://127.0.0.1:54321`), Studio (`:54323`), Mailpit (`:54324`), a publishable key (`sb_publishable_…`) and a secret key (`sb_secret_…`).
- `docs/guides/local-development/docker-and-native-runtimes.md`: a native runtime runs the stack without containers on Apple Silicon, but it is experimental, needs an opt-in setting, and plain `supabase start` always uses Docker. Not used.
- `docs/guides/local-development/cli/config.md`: `project_id`; `auth.site_url` (default `http://localhost:3000`); `auth.additional_redirect_urls` (exact addresses); `auth.enable_signup` and `auth.email.enable_signup` (both default `true`); `auth.enable_anonymous_sign_ins` (default `false`); `auth.jwt_expiry` (default 3600 s); `db.seed.sql_paths` (default `supabase/seed.sql`); `[local_smtp]`.
- `docs/guides/local-development/seeding-your-database.md`: `supabase/seed.sql` runs on `supabase start` and `supabase db reset`. It does not say how to seed Auth users.
- `docs/guides/api/api-keys.md`: use the publishable key in the browser and the secret key only on servers. `anon` and `service_role` are deprecated in early 2027. The publishable key acts as the `anon` role until a person signs in, then as `authenticated`. A secret key returns 401 from a browser.
- `docs/guides/api/rest/generating-types.md`: `supabase gen types typescript > database.types.ts`, and `createClient<Database>(…)`.
- To read at build time from the installed CLI: `supabase init --help` and `supabase gen types --help` for the exact flags, and the local `auth.users` and `auth.identities` columns (`\d`) before writing the seed.

## Code inspected

- S1 is on `feat/s1-repo-setup`, not merged into `main`. `web/.env.example` already names `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. `web/src/lib/` is empty. The Playwright config starts `npm run dev` on `http://localhost:5173` and uses the installed Chrome.
- On the Mac: no Supabase CLI and no container runtime (checked today).

## Decisions and assumptions

- **Branch:** `feat/s2-local-supabase`, from `feat/s1-repo-setup`, since S1 is not merged yet. If you merge S1 into `main` first, I branch from `main` instead.
- **Container runtime: Docker Desktop**, chosen by you: free for a company of FMR's size, and the default the CLI expects. You install and start it; I do not.
- **`config.toml`:** `project_id = "fmroom"`; `site_url = "http://localhost:5173"`; `additional_redirect_urls` = `http://localhost:5173` plus the four sign-in pages S3 creates (`/accept-invite`, `/reset-password`, `/login`, `/`); `enable_signup = false` and `email.enable_signup = false`; anonymous sign-in stays off. `jwt_expiry` stays at 3600 s for now: A6 decides the lifetime when it measures how long a removed person's socket keeps receiving. Everything else stays as `supabase init` writes it.
- **The API address is `http://127.0.0.1:54321`**, as `supabase status` prints it. The app itself stays at `http://localhost:5173`; the two being different sites is fine for calls to the API. Only the app's own address has to match Auth's redirect list.
- **The seed writes three Auth users straight into `auth.users` and `auth.identities` with SQL,** with fixed ids, passwords hashed by `crypt()`, and email already confirmed. They are invented and use the reserved `.test` domain, so no mail can reach anyone: Ana (`ana@fmroom.test`), Beto (`beto@fmroom.test`), Caro (`caro@fmroom.test`), all with the password `fmroom-local`. **"One admin" waits for A1:** S2 has no `profiles` table, so the role cannot be stored yet. The seed marks Ana in a comment, and A1 makes her the admin. `CLAUDE.md` S2 is changed to say so.
- **The seed only ever runs locally.** `supabase db push` does not run it unless asked, and P1 checks that.
- **`web/src/lib/supabase.ts`** creates the one client, `createClient<Database>(url, publishableKey)`, and stops with a clear error naming the missing variable. Session options stay at their defaults (kept in `localStorage`, refreshed automatically). S3 and A2 revisit them.
- **`npm run types`** in `web/` regenerates `src/lib/database.types.ts` from the local stack. It is committed. Today it holds only empty `public` types.
- **`web/.env.local`** gets the local address and the local publishable key from `supabase status`. It is git-ignored. The secret key goes nowhere.
- **The Done when is checked twice.** A Playwright test opens the page, loads `src/lib/supabase.ts` through the dev server, signs in as Beto, and checks that the logged id is Beto's fixed id and that the wrong password is refused. Then I do the same by hand in Chrome's console. Nothing is added to the app's own code to sign anyone in.
- **The size check will move.** `@supabase/supabase-js` is the first real runtime dependency, but nothing imports it at runtime until A2, so the entry bundle should not change in S2. I report the numbers either way.
- **`@supabase/supabase-js` is pinned exactly** (2.120.0 today).

## What this task teaches

- **Seeding people with SQL instead of the Auth admin API.** The seed inserts `auth.users` rows directly. It runs inside `supabase db reset`, needs no running app and no secret key, and gives every person the same id on every machine, so tests can name them. The rejected alternative, a Node script calling `auth.admin.createUser()` with the secret key (the Express way), needs the stack up, a secret key in a script, and gives new ids each run. The cost is that the SQL follows Auth's internal columns, which can change, so it is checked against the local schema, not written from memory.
- **The publishable key is not the protection.** Every browser holds it, and it maps to the `anon` role, then to `authenticated` once a person signs in. What a request can see is decided only by the row-level security policies on those roles, starting in A1. In Next.js terms, there is no API route standing between the browser and the database: the policies are the API route.

## Files to touch

- `supabase/config.toml`, `supabase/.gitignore` (from `supabase init`), `supabase/seed.sql`
- `web/src/lib/supabase.ts`, `web/src/lib/database.types.ts` (generated)
- `web/e2e/supabase.spec.ts`
- `web/package.json` — `@supabase/supabase-js` and the `types` script
- `web/.env.local` (not committed)
- `CLAUDE.md` — S2's "one admin" line, the box, the log; `AGENTS.md` section 11 — the mail catcher is Mailpit at `:54324`, and the API address is `127.0.0.1`

## Data model changes

None. No table is created. The seed adds three rows to Auth's own `auth.users` and `auth.identities`.

## Requirements

1. You install the runtime and the CLI and start the runtime; `supabase --version` and `docker info` answer.
2. `git switch -c feat/s2-local-supabase`.
3. `supabase init` in the project folder, with no editor settings generated. Then edit `config.toml` as above.
4. Read `\d auth.users` and `\d auth.identities` on the local database, then write `seed.sql`: three users with fixed ids, `crypt()` passwords, confirmed emails, and the matching `email` identity each. Token columns get empty strings, not nulls, if the schema needs it.
5. `supabase start`; then `supabase db reset` runs the seed cleanly from zero.
6. `npm install @supabase/supabase-js` in `web/` (exact version). Add `"types": "supabase gen types typescript --local --workdir .. > src/lib/database.types.ts"`, with the flags confirmed against `--help`. Run it and commit the output.
7. `web/src/lib/supabase.ts`: read the two `VITE_` variables, throw a clear error if either is missing, export `supabase = createClient<Database>(…)`.
8. `web/.env.local` from `supabase status`.
9. `web/e2e/supabase.spec.ts`: as above. Its credentials are the seed's invented ones.
10. Confirm that sign-up is refused: a direct `POST /auth/v1/signup` with the publishable key is rejected.
11. Update `CLAUDE.md` and `AGENTS.md`; tick the box; write the log line.
12. Small conventional commits on the branch. Nothing pushed.

## Safety notes

- **Programs:** the CLI and the container runtime are installed by you, not me.
- **The first `supabase start` downloads the stack's images** (a few GB, from Docker Hub and GitHub's registry) into the runtime's own storage. That is the only thing written outside the repo.
- **Local only.** There is no cloud project, nothing is linked, and CLI v3 refuses hosted changes without `--remote`. I run no `supabase login` and no `link`.
- **Keys:** only the local publishable key goes in `.env.local`. The local secret key is printed by `status` and written nowhere. Local keys are not secrets of a real project, but they are handled as if they were.
- **People:** invented names on `.test` addresses. Mail goes to the local Mailpit.

## Speed budgets affected

Budget 1 could move when supabase-js is imported at runtime. That happens in A2, not here. `npm run size` is run and its numbers reported.

## Acceptance criteria

- `supabase status` lists the running stack.
- The page, through `src/lib/supabase.ts`, signs in as a seeded person and logs that person's id (the Playwright test and a manual check in Chrome).
- `supabase db reset` rebuilds from zero with the seed and no error.
- A sign-up attempt is refused.
- Shared checks: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size` and `npm run e2e` pass; nothing on screen changed, so 360 px and 1280 px stay as in S1; no new user-facing text. `supabase test db` has no tests yet: A1 writes the first.

## Checks to run

From the project folder: `supabase status`, `supabase db reset`. From `web/`: `npm run types`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`. A sign-up request with `curl`.

## Manual test steps

1. Start the container runtime, then from the project folder run `supabase start`. The first time takes several minutes.
2. `supabase status`: the API at `http://127.0.0.1:54321`, Studio at `:54323`, Mailpit at `:54324`.
3. Open Studio at `http://127.0.0.1:54323` → Authentication → Users: Ana, Beto and Caro are there.
4. `cd web && npm run dev`, open `http://localhost:5173`, open DevTools → Console, and paste:
   `const { supabase } = await import('/src/lib/supabase.ts'); const { data, error } = await supabase.auth.signInWithPassword({ email: 'beto@fmroom.test', password: 'fmroom-local' }); console.log(data.user?.id, error)`
   It logs Beto's id and `null`.
5. `npm run e2e`: all tests pass, with the stack running.

## Changes made during the build

- **`supabase init` in CLI 3.5 writes `supabase/config.jsonc`**, not `config.toml`. The same four settings were made there. The email provider stays enabled; `auth.enable_signup = false` alone blocks sign-up, as the file's own comment says.
- **`gen types` has no `--local` flag** in CLI v3: local is the default. The script is `supabase gen types --lang typescript --schema public --workdir .. > src/lib/database.types.ts`.
- **The disk filled during the first `supabase start`** (12 GB free before). Docker Desktop stopped and the Storage image was left damaged (empty `dist/start/server.js`), restarting with exit code 0 and no log. After the owner freed space: `supabase stop`, `docker rmi` of that one image, `supabase start`. All 12 services healthy.
- **`src/vite-env.d.ts`** declares the two `VITE_` variables, so `import.meta.env` is typed.
- The manual console check was run through a browser driven by Claude, with the exact snippet of step 4. Its log folder (`.playwright-mcp/`) was removed afterwards.
