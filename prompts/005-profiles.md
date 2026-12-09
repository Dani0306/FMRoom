# 005 — People in the database

## Goal

The database knows who is in FMRoom: a `profiles` row for every Auth user, created by the database itself, with a company role and a status. Access is closed by default, and two helper functions decide whether a request comes from an active person or a company admin. Every rule is proven by a pgTAP test, including the refusals. Ana becomes the local admin.

## Feature

**A1 — People in the database.** Done when: pgTAP proves each rule, including that an `invited` and a `removed` person read nothing and that a person cannot make themselves admin.

## Docs read

- `https://supabase.com/changelog.md`, scanned again today: nothing new touches A1 (CLI v3, read for S2, still the one breaking change that matters).
- **Supabase, row-level security** (`database/postgres/row-level-security.md`) and the Postgres skill's `security-rls-basics` and `security-rls-performance`: policies per action, `to authenticated`, `(select auth.uid())` so the call runs once, and helpers in a private schema as `security definer` with `search_path = ''`.
- **Column-level security** (`database/postgres/column-level-security.md`): row-level security picks rows, not columns. To let a person edit only some of their own columns, revoke table-wide `update` and grant `update (col, …)`.
- **Managing user data** (`auth/managing-user-data.md`): a trigger on `auth.users` creates the profile, as `security definer` with `search_path = ''` and every name schema-qualified. The table gets no insert policy, so a client cannot insert one.
- **Securing your API** (`api/securing-your-api.md`): on existing projects, new tables in `public` are granted everything to `anon`, `authenticated` and `service_role`, and new functions are executable by every role through `PUBLIC`.
- **Testing** (`database/testing.md`, `local-development/testing/pgtap-extended.md`): tests are `supabase/tests/database/*.sql` in pgTAP, run by `supabase test db`. The helper package it suggests installs from an online registry at test time, so it is not used.
- **The local database itself:** `auth.uid()` reads the `sub` of `request.jwt.claims`. The default privileges for objects `postgres` creates in `public` are indeed everything for `anon` and `authenticated`. pgTAP 1.3.3 is available, not installed. Postgres 17.12.

## Code inspected

- `supabase/` has `config.jsonc` and `seed.sql` (Ana, Beto and Caro in `auth.users`), and no migrations yet. `web/src/lib/database.types.ts` is generated with an empty `public`. Nothing in the app reads the database yet.

## Decisions and assumptions

**The table** (`public.profiles`), one row per Auth user:
- `id uuid primary key references auth.users on delete cascade`; `email text not null`; `username text`, empty until the invitation is accepted, at most one per person (unique), 3 to 20 of `a-z 0-9 . _`. A lowercase-only rule is what makes it "unique without regard to case". `display_name text`, 1 to 60 characters (a limit the spec does not set; **assumption, added to the limits**). `avatar_path text`; `role`, `status`, `locale` as enums; `created_at timestamptz default now()`.
- Enums: `company_role` (`admin`, `member`), `profile_status` (`invited`, `active`, `removed`), `profile_locale` (`es`, `en`). A new person starts as `member`, `invited`, `es`.
- An `active` person always has a username (a check constraint), because people are shown and mentioned by it.
- The email is copied from `auth.users` and kept in step by a second trigger when Auth changes it.

**Who can do what** (row-level security on, closed by default):
- **Read:** an active person reads every profile, the whole directory including invited and removed people, because old messages still show a removed person's name. An invited or removed person reads nothing, and `anon` cannot even reach the table.
- **Update:** an active person updates only their own row, and only `username`, `display_name`, `avatar_path` and `locale`, through a column grant. `role`, `status`, `email`, `id` and `created_at` cannot be changed through the API by anyone, a company admin included: A3 and A6 change them in Edge Functions with the secret key, or in functions written for that job.
- **Insert and delete:** nobody through the API. The trigger inserts; deleting the Auth user deletes the profile.
- **The secret key** (`service_role`) gets select, insert, update and delete, for the Edge Functions of A3 and A6.

**Helpers** in a new `private` schema, which the API does not expose:
- `private.is_active()` and `private.is_admin()` (active and admin): `security definer`, `stable`, `search_path = ''`. They read `profiles` as their owner, so a policy on `profiles` can call them without the policy looping on its own table.
- `execute` is revoked from `PUBLIC` and `anon` and granted to `authenticated` only. A policy calls them as the person making the request, so that person needs `execute` and `usage` on `private`. Being outside the exposed schemas, they are still not callable over the API.

**Closed by default from now on:** the migration changes the default privileges for objects `postgres` creates in `public`. New tables, sequences and functions grant nothing to `anon` or `authenticated`; every later migration grants exactly what its policies cover. Functions also lose the global `PUBLIC` execute in each migration that creates one, since a default per schema cannot remove it.

**The seed** makes Ana (`ana`, admin), Beto (`beto`) and Caro (`caro`) active, with display names. The trigger has already created their profiles as `invited`. The seed only updates them, which also proves the trigger runs on `supabase db reset`.

**The tests** (`supabase/tests/database/profiles.test.sql`) create their own people inside the test's transaction (an admin, a member, an invited person, a removed person, a removed admin) and act as each by switching to the `authenticated` role and setting `request.jwt.claims`. Everything rolls back. They prove:
- the trigger makes an invited member profile with the email copied, and an email change follows;
- an active member and the admin read the directory; an invited and a removed person read nothing; `anon` is refused the table;
- a member changes their own username, display name and locale; changing someone else's row changes nothing; changing their own `role`, `status`, `email` or `id` is refused (an admin's own `role` too);
- an invited person cannot change their own row; insert and delete are refused;
- a bad username (too short, capitals, a space) and a taken one are refused, and an active profile without a username is refused;
- `private.is_active()` and `private.is_admin()` answer right for each person, a removed admin is not admin, and `anon` cannot call them;
- `anon` holds no privilege on `profiles`, and row-level security is on.

**Also:** `npm run types` regenerates `database.types.ts` (the `profiles` row and the three enums); `supabase db advisors` must report nothing open. CLAUDE.md's data model gets the enum names, the display-name limit and the email sync, first, as the meeting-point rule says.

**Git:** branch `feat/a1-profiles` from `feat/d1-design-system`.

## What this task teaches

- **Row-level security against an Express middleware.** In Express a route checks "is this user allowed?" before the query; forget it on one route and the data leaks. Here the check is attached to the table, so every query, from any client, passes through it. The rejected alternative, checking in the app or in an Edge Function, is the Express way and is exactly what a publishable key makes unsafe.
- **Why the helper is `security definer` in a private schema.** A policy on `profiles` that asks "is the caller active?" by reading `profiles` would run the same policy again, forever. A function that runs as its owner reads the table without the policy, once. Putting it in `private` keeps it off the API, and revoking `PUBLIC` keeps random roles from calling it. The rejected alternative, reading the role from the token's metadata, is faster but can be edited by the person themselves (`user_metadata`), or goes stale until the token is refreshed (`app_metadata`). Removal must bite at once.
- **Rows versus columns.** A policy answers "which rows", and a grant answers "which columns". "Update your own row" is a policy; "but not your role" is a column grant. In MongoDB both would be a field filter in app code.
- **pgTAP:** tests in SQL, inside a transaction that rolls back, acting as each kind of person. Each rule has a test that it allows what it should and refuses what it should not.

## Files to touch

- `supabase/migrations/<timestamp>_profiles.sql` (from `supabase migration new profiles`)
- `supabase/tests/database/profiles.test.sql`
- `supabase/seed.sql` (Ana, Beto, Caro made active; Ana admin)
- `web/src/lib/database.types.ts` (generated)
- `CLAUDE.md` (data model first; box; log), `AGENTS.md` (section 11: anything learned)

## Data model changes

`profiles` and its three enums, as listed in `CLAUDE.md`, plus: enum names `company_role`, `profile_status`, `profile_locale`; display name 1 to 60 characters; the email kept in step with Auth; the `private` schema and its two helpers. Written into `CLAUDE.md` first.

## Requirements

1. Branch. Edit `CLAUDE.md`'s data model.
2. `supabase migration new profiles`; write the migration; `supabase db reset` runs it and the seed from zero.
3. The pgTAP file; `supabase test db` passes.
4. `supabase db advisors`: nothing open (fix, never silence).
5. A direct request with Beto's token through the API: his profile and the directory come back; changing his `role` is refused. The same request with no token is refused.
6. `npm run types`, `npm run typecheck`; the rest of the web checks still pass.
7. Docs, box, log. Small commits.

## Safety notes

- Local stack only; nothing is linked to a cloud project, and CLI v3 refuses hosted changes without `--remote`.
- `supabase db reset` wipes the local database (it holds only the seed).
- No policy is loosened to make a test pass: a failing refusal is a wrong rule.

## Speed budgets affected

None in the app. `explain analyze` is not needed yet: `profiles` has 50 rows at most and its lookups use the primary key.

## Acceptance criteria

- `supabase test db` passes, covering every rule above, refusals included: invited and removed read nothing, nobody can make themselves admin.
- `supabase db reset` rebuilds from zero; the advisors report nothing open.
- Shared checks: typecheck, lint, tests and size pass; no new user-facing text.

## Checks to run

From the project folder: `supabase db reset`, `supabase test db`, `supabase db advisors`, two `curl` requests against the local API. From `web/`: `npm run types`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`.

## Manual test steps

1. From the project folder: `supabase db reset`, then `supabase test db`: every test passes.
2. Open Studio at `http://127.0.0.1:54323` → Table editor → `profiles`: Ana (admin), Beto and Caro, all active.
3. Sign in as Beto and read the directory through the API (from the project folder):
   `eval "$(supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY)=')"; T=$(curl -s "$API_URL/auth/v1/token?grant_type=password" -H "apikey: $PUBLISHABLE_KEY" -H 'Content-Type: application/json' -d '{"email":"beto@fmroom.test","password":"fmroom-local"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).access_token'); curl -s "$API_URL/rest/v1/profiles?select=username,role,status" -H "apikey: $PUBLISHABLE_KEY" -H "Authorization: Bearer $T"`
   Three active people come back.
4. With the same token, try to make Beto an admin:
   `curl -s -X PATCH "$API_URL/rest/v1/profiles?username=eq.beto" -H "apikey: $PUBLISHABLE_KEY" -H "Authorization: Bearer $T" -H 'Content-Type: application/json' -d '{"role":"admin"}'`
   It is refused with "permission denied".

## Changes made during the build

- `supabase migration new` and `supabase test db` wait on their input when it is not a terminal; run with `< /dev/null`. A half-created migration file from the first try was removed.
- The pgTAP plan was 43; the file has 46 assertions (the three extra: the empty display name, the admin removing someone, the member still a member). All 46 pass.
- `supabase test db` pulls its own `pg_prove` image on first use, and creates the `pgtap` extension itself; the test's own `create extension if not exists` is a harmless no-op.
- The advisors were also run at the info level: nothing.
- Found through the real API: a refused write's error hint suggests granting the privilege back. Recorded in `AGENTS.md` as a hint never to follow.
