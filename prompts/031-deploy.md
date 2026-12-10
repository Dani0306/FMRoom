# 031 — Deploy

## Goal

FMRoom runs in the cloud for FMR, and nothing about it is weaker there than locally:

- **The backend:** a Supabase project (Free plan) in the region measured fastest from Medellín, built from the same migrations. It has the same Auth rules (no sign-up, 5-minute tokens, 8-character passwords, 24-hour links, bilingual templates), its own VAPID pair, the four functions, the Vault address, and Realtime limited to private topics.
- **The email sender:** connected through custom SMTP, with the sending domain's records in its DNS.
- **The app:** the static build on Cloudflare Pages at `room.forestmediarecords.com`, served with security headers that allow nothing but our own code and our own Supabase project.

**Decided in the panel:** Resend sends the email; the app lives on a subdomain of FMR's domain; you run the cloud steps yourself from the README. **Found after it:** `forestmr.com` does not exist in DNS (NXDOMAIN); FMR's domain is `forestmediarecords.com`, whose DNS is on Vercel (`ns1.vercel-dns.com`). A Workers custom domain needs the domain's DNS on Cloudflare, so the app goes on **Cloudflare Pages** (direct upload), which takes a subdomain through one CNAME record kept at Vercel. Email comes from `no-reply@forestmediarecords.com`, with Resend's records added in the same DNS.
- **The first company admin:** created by hand.
- **`README.md`:** how to run, deploy and start.

Every step that touches a cloud account waits for your yes, one at a time.

## Feature

**P1 — Deploy.** Done when:

- I sign in at the public address as the first admin;
- I invite a second real address, and that person gets the email and completes the invitation.

## Docs read

- **Supabase, regions (`guides/platform/regions.md`):**
  - the Americas: us-east-1, us-east-2, us-west-1, us-west-2, ca-central-1, sa-east-1;
  - "Once you select a region for your project, you cannot change it."
- **Supabase CLI 3.5 (installed `--help`):**
  - `config push` sends the properties the local config declares, shows the diff and asks once (default no); `config diff` previews it;
  - `db push` applies the migrations (`--dry-run`, `--skip-vault`);
  - every hosted command asks first, and none of them may be given `--yes` by me without your go-ahead.
  - The 2026-11-04 changelog entry: CLI v3 is local by default and confirms hosted changes.
- **Supabase, managing config:**
  - `env()` substitution from a root `.env`;
  - per-project blocks (`remotes`) appear in `supabase pull`'s reference. Their exact syntax is checked with `config diff` before anything is pushed.
- **Supabase, functions:**
  - `supabase functions deploy` reads `verify_jwt` from the config (`send-push` and `cleanup-attachments` have it off);
  - `supabase secrets set --env-file <file>`; no secret named `SUPABASE_…`.
- **Supabase, custom SMTP:**
  - set in the dashboard (or the Management API);
  - the built-in sender allows 2 emails an hour; with custom SMTP set in the dashboard, 30 an hour, adjustable;
  - providers named: Resend, Amazon SES, Postmark, SendGrid, ZeptoMail, Brevo;
  - 2026-06-03: on the Free plan, auth templates can be customised only with custom SMTP, so our bilingual templates need it.
- **Supabase, Realtime authorization:** "To enforce private channels you need to disable the 'Allow public access' setting in Realtime Settings" (dashboard).
- **Cloudflare:**
  - "For new static sites… start with Cloudflare Workers"; Pages still works, but direct upload to Pages cannot switch to Git later;
  - Workers static assets with `assets.directory = "./dist"` and `not_found_handling = "single-page-application"` (every unknown path gets `index.html`, status 200);
  - `npx wrangler deploy`, with wrangler installed in the project;
  - the `_headers` file sets headers per path (CSP and Cache-Control included; 100 rules); the Workers docs list its limits, so it applies to static assets too (checked locally with `wrangler dev` before deploying);
  - Free plan: 100,000 requests a day, 20,000 files, 25 MiB per file. Plenty for 50 people.

## Code inspected

- **`supabase/config.jsonc`:**
  - site address and redirects for `localhost:5173`, sign-up off, `jwt_expiry` 300, the two email templates, `verify_jwt` off for two functions;
  - pushed as it is, it would set the cloud's site address to `localhost`.
- **`supabase/seed.sql`** (local only) sets the Vault `project_url` to `http://kong:8000` and adds the tests' push service. Neither may reach the cloud: `db push` without `--include-seed` leaves the seed out.
- **Migrations:**
  - `pg_net`, `pg_cron`, `unaccent` and `pg_trgm` are created by the migrations, and the daily jobs are scheduled by them;
  - the `realtime` schema is Supabase's (no migration touches its RLS switch).
- **`web/index.html`:** one inline script (the theme before the first paint), written to be allowed by its hash.
- **The app's other origins:**
  - the Supabase project: REST, Auth, Storage and Edge Functions over `https`, Realtime over `wss`, signed file addresses and public avatars;
  - `blob:` for picture previews and voice notes;
  - nothing else, no third-party script ever.
- **`.env` files:**
  - `web/.env.local` holds the local address, publishable key and VAPID public key;
  - the production build needs the cloud's three values (`web/.env.production.local`, git-ignored as `.env*.local`).

## Decisions and assumptions

- **Region (measured, not guessed):**
  - `web/scripts/measure-regions.ts` times TLS connections from this Mac to each Americas AWS region's public endpoint, 15 times each, and prints the median and spread;
  - the fastest is proposed to you, with the numbers.
- **The project is created by you** in the dashboard (an account action, and the database password is yours to keep). You give me its ref.
- **Cloud commands are run by you from the README** (your answer). I prepare everything local, and review each step with you.
- **The cloud's own values in config:**
  - a `remotes` block for the production project (its ref, `site_url`, redirect list);
  - `config diff` shows exactly what would change before any `config push`. If the block does not work as expected, those few Auth values are set in the dashboard instead, and the README says so.
- **Vault `project_url`:** the project's `https://<ref>.supabase.co`, set by one SQL statement on the cloud database (approved separately).
- **VAPID:**
  - a new pair for the cloud, made by `vapid-keys.ts` into a git-ignored file (never printed);
  - the private half goes up with `supabase secrets set --env-file`, the public half into the production build;
  - `VAPID_SUBJECT` is the app's `https://` address.
- **Email:**
  - the provider chosen in the panel; you create its account and add its DNS records (SPF, DKIM) on the sending domain;
  - the SMTP settings go in the dashboard, with the sender `FMRoom <no-reply@…>` and a rate limit of 30 an hour.
- **Cloudflare Pages, direct upload:**
  - `npx wrangler pages deploy dist --project-name fmroom`, with `wrangler` pinned as a dev dependency (the docs' way; it never ships to a browser);
  - no `404.html`, so every unknown path gets `index.html`;
  - the custom domain `room.forestmediarecords.com` is added in Pages and pointed at with a CNAME to `fmroom.pages.dev` in the Vercel DNS.
- **Security headers, written at build time into `dist/_headers`** by a small Vite plugin (the Supabase address is known only then):
  - `Content-Security-Policy`:
    - `default-src 'self'`; `script-src 'self' 'sha256-…'` (the theme script's hash, computed from `index.html` at build);
    - `style-src 'self' 'unsafe-inline'` (React's `style` attributes: sizes reserved for pictures);
    - `img-src 'self' blob: data: <supabase>`; `media-src 'self' blob: <supabase>`; `connect-src 'self' <supabase> <supabase wss>`;
    - `worker-src 'self'`; `manifest-src 'self'`; `font-src 'self'`;
    - `object-src 'none'`; `base-uri 'none'`; `form-action 'self'`; `frame-ancestors 'none'`;
  - `X-Content-Type-Options: nosniff`; `Referrer-Policy: no-referrer`;
  - `Permissions-Policy: microphone=(self), camera=(), geolocation=()`;
  - `Strict-Transport-Security` (Cloudflare serves HTTPS);
  - caching: `/sw.js` and `/index.html` `no-cache` (a deploy reaches people at their next load, through "Update available"), `/assets/*` immutable for a year (their names carry their hash).
  - This is the privacy rule "no third-party script, ever", enforced by the browser.
- **The first admin:**
  - you add yourself as a user in the dashboard (Auth → Add user, with a password);
  - one SQL statement makes that profile `active` and `admin`, with your username and name (approved separately).
- **Advisors** run against the cloud project at the end (a read, approved with it).
- **Not done here:** Supabase Pro (stays Free until you approve), backups (Free has daily ones), a staging project (one cloud project, as decided).

## What this task teaches

- **Speed you measure before you commit.** The region cannot change later. A TLS handshake from Medellín to each region's endpoint is the floor of every request the app will make; picking it by the numbers is the same discipline as the budgets.
- **A content security policy as the last line of the privacy rule.** "No third-party script" holds in our code today. A CSP makes the browser refuse anything else, even code an attacker manages to inject: it can talk only to our own origin and our Supabase project. The theme script is allowed by its hash, not by `'unsafe-inline'`.
- **Configuration as code, per environment.** One config file describes the local and the cloud project, and `config diff` shows a change before it happens: the Supabase version of reviewing a migration before running it. Rejected: clicking settings in the dashboard, which leaves no record (only SMTP and Realtime's switch must be clicked, and the README lists them).

## Files to touch

- `web/scripts/measure-regions.ts` (new).
- `web/vite-plugins/headers.ts` (new) and `web/vite.config.ts`: `dist/_headers`.
- `web/package.json` (`wrangler` pinned, a `deploy` script); `web/.env.example` (production values).
- `supabase/config.jsonc` (the production block).
- `README.md` (new).
- `web/e2e/csp.build.spec.ts` (new): the built app under the generated headers.
- `CLAUDE.md` (log; the open questions on hosting and email answered), `AGENTS.md` §11.

## Data model changes

None. No migration: the cloud is built from the existing ones.

## Requirements

1. **Region script:** TLS connect time to `dynamodb.<region>.amazonaws.com:443` for the six Americas regions, 15 rounds, median and p90, printed as a table. It sends nothing but the handshake.
2. **Headers plugin:**
   - writes `dist/_headers` from `VITE_SUPABASE_URL` and the hash of `index.html`'s inline script;
   - fails the build when the URL is missing or the inline script is not exactly one;
   - unit-tested on its output.
3. **`csp.build.spec.ts`:**
   - serves the built app with the generated headers (each response from the preview given them);
   - goes through sign-in, a conversation, a picture, a voice note's playback, Settings and search;
   - asserts no `securitypolicyviolation` event and no console error;
   - a script injected from another origin is refused.
4. **`npm run deploy`** (`npm run build && wrangler pages deploy dist --project-name fmroom`). Checked locally first with `npx wrangler pages dev dist` (no account needed): every unknown path gets `index.html`, and the headers are present.
5. **The production `remotes` block:** no change to local behaviour (`supabase db reset`, `supabase test db` and e2e unchanged).
6. **README.md:** what FMRoom is; the three programs; running it locally (stack, seed, keys, dev, tests); deploying, step by step as done here, with the two dashboard-only settings; creating the first admin; where secrets live (never the repo).
7. **The cloud steps, written in the README for you to run**, in this order:
   1. measure the regions; you create the project;
   2. link;
   3. `db push --dry-run`, then `db push`;
   4. the Vault address;
   5. the VAPID secrets and `functions deploy`;
   6. `config diff`, then `config push`;
   7. Realtime's switch and SMTP (dashboard, you);
   8. the production build and `wrangler deploy`;
   9. the app's address in Auth's redirects (part of 6 if known by then);
   10. the first admin;
   11. the advisors.
8. **The Done when, by you:** sign in at the public address; invite a second real address (a real email, so done with your yes); the invitation completed.

## Safety notes

- **Nothing reaches any cloud account without your yes for that step.** I never pass `--yes` to a hosted Supabase command; the CLI's own confirmation stays on.
- **The database password, the secret key and the VAPID private key** never appear in the repo, a commit, a log, a prompt or this conversation's output. Files that hold them are git-ignored, and the VAPID file is deleted after `secrets set`.
- **The seed never reaches the cloud** (no `--include-seed`): no test people, no tests' push service, no `kong:8000` address.
- **The production build ships only the publishable key, the project address and the VAPID public key.**
- **Costs:** Supabase Free and Cloudflare Workers Free. The email provider's free tier covers 50 people's invitations; anything paid is asked first.
- **Real emails:** only the invitation in the Done when, to an address you choose.

## Speed budgets affected

- **None changes in code.** The region choice sets the floor for budgets 6 and 8 in the cloud; P3 measures every budget on the deployed build.
- `npm run size` is unchanged (the headers file is not JavaScript).

## Acceptance criteria

- P1's Done when, by you.
- The CSP test passes on the build, the advisors report nothing open on the cloud project, and the shared checks pass (typecheck, lint, test, size; `supabase db reset` and `supabase test db` locally).

## Checks to run

- Locally: typecheck, lint, `npm test`, `npm run size`, `npm run build`, `npm run e2e` (twice); `supabase db reset`, `supabase test db`; `npx wrangler pages dev dist` with the headers and the fallback.
- On the cloud, each with your yes: `db push --dry-run`, `config diff`, `supabase db advisors` (linked), and a sign-in.

## Manual test steps

1. Open the public address on a phone and on the Mac: the sign-in page, in Spanish.
2. Sign in as the first admin: the app opens (no channel yet: Explorar canales).
3. `/admin` → invite a second real address as member. The email arrives in both languages from FMRoom's sender; its link opens `/accept-invite` at the public address.
4. The second person chooses a password, a username and a name, and lands in the app.
5. Create a channel, add them, exchange a message: it crosses at once.
