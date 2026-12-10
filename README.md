# FMRoom

A private chat for the FMR team (Forest Media Récords): channels, direct messages, voice notes, pictures and files, @mentions, tasks and search, in one fast web app that installs on a phone. Only people FMR invites can open it.

- **The app** (`web/`): Vite, React and TypeScript, a single-page app that installs like an app (a PWA), served as static files from Cloudflare Pages.
- **The backend** (`supabase/`): Supabase (Postgres with row-level security, Auth, Realtime, Storage, Edge Functions). The browser talks to it directly; every access rule lives in the database.

`CLAUDE.md` is the specification (features, data model, budgets, the project log), and `AGENTS.md` is the operating manual.

---

## What the Mac needs

| Program | Install | Check |
| --- | --- | --- |
| Node.js 24 | `nvm install --lts` | `node --version` |
| Supabase CLI 3 | `brew install supabase/tap/supabase` | `supabase --version` |
| Docker Desktop (or OrbStack) | `brew install --cask docker` | `docker info` |
| Deno 2 (to type-check and test the Edge Functions) | `brew install deno` | `deno --version` |

The local Supabase stack takes about 8 GB inside Docker. Keep well over that free on the disk.

---

## Run it locally

```sh
# 1. The backend: Postgres, Auth, Realtime, Storage, Edge Functions and a mail catcher.
supabase start
supabase db reset          # builds the database from the migrations and the local seed

# 2. Keys for the app and the push function (once).
cp web/.env.example web/.env.local
#    Fill VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from `supabase status`, then:
cd web && npm ci && node scripts/vapid-keys.ts && cd ..
supabase stop && supabase start   # the functions read their new keys at start

# 3. The app at http://localhost:5173
cd web && npm run dev
```

The seed has three people: `ana@fmroom.test` (company admin), `beto@fmroom.test` and `caro@fmroom.test`, all with the password `fmroom-local`, in the channels `general`, `produccion` and the private `direccion`. Local emails (invitations, password recovery) land in the mail catcher at http://127.0.0.1:54324.

### Checks

From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run build`, `npm run e2e` (Playwright, against the local stack; `npm run e2e:slow` for the tests that wait out a real token lifetime).

From the project folder: `supabase test db` (pgTAP: every access rule), `supabase db advisors`, `deno check supabase/functions/*/index.ts`, `deno test supabase/functions/_shared/web-push.test.ts`.

Tests never touch the cloud project.

---

## Where secrets live

Nothing secret is ever committed. These files are git-ignored:

| File | Holds | Used by |
| --- | --- | --- |
| `web/.env.local` | The local stack's address and publishable key, the local VAPID public key | `npm run dev`, local builds and tests |
| `web/.env.cloud.local` | The cloud project's address and publishable key, the cloud VAPID public key | `npm run build:cloud`, `npm run deploy` |
| `supabase/functions/.env` | The local VAPID pair | the local functions |
| `supabase/functions/.env.cloud.local` | The cloud VAPID pair, only until it is sent with `supabase secrets set`; then deleted | step 7 below |
| `.env` (project root) | `RESEND_API_KEY` and `FMROOM_CLOUD_URL`, read by the Supabase CLI for the `remotes.production` block of `supabase/config.jsonc` | `supabase config push`, `supabase db push --remote` |

The publishable key, the project address and the VAPID public key are public by design: they ship to every browser. The secret key, the database password, the Resend key and the VAPID private key never go in `web/`, a commit, a log or a chat.

Never put cloud values in `web/.env.local` or `web/.env.production.local`: local test builds read those, and tests must never reach the cloud.

---

## Deploy

The order below is the one P1 was built for. Every command that changes the cloud asks before writing (the Supabase CLI's default answer is no); read what it shows before saying yes.

### 1. The region

```sh
cd web && node scripts/measure-regions.ts && cd ..
```

It times a TLS handshake from this Mac to each Americas AWS region. Measured on 2026-12-10 from Medellín: **us-east-1 (East US, North Virginia), 177 ms** median, then us-east-2 206 ms, ca-central-1 214 ms, us-west-1 269 ms, sa-east-1 287 ms, us-west-2 306 ms. A project's region cannot be changed later.

### 2. The Supabase project

In the dashboard: **New project**, name `FMRoom`, region **East US (North Virginia)**, plan **Free**. Save the database password in a password manager.

Copy the project's ref (Settings → General) into `supabase/config.jsonc`, replacing `replacewithyourrefxx` in `remotes.production.project_id`, and commit that change (a ref is not a secret).

### 3. The email sender (Resend)

1. Create a Resend account and add the domain **forestmediarecords.com**.
2. Add the DNS records Resend shows (SPF, DKIM, and the return path) in the domain's DNS, which is at **Vercel** (`ns1.vercel-dns.com`). Wait until Resend shows the domain verified.
3. Create an API key with sending access.
4. Create the git-ignored `.env` at the project root:

   ```sh
   RESEND_API_KEY=re_…
   FMROOM_CLOUD_URL=https://<your-ref>.supabase.co
   ```

### 4. Link the project

```sh
supabase login
supabase link --project-ref <your-ref>
```

### 5. The database

```sh
supabase db push --remote --dry-run   # lists the migrations it would apply
supabase db push --remote             # applies them; also sets the Vault secret project_url
```

Never pass `--include-seed`: the seed holds test people, the tests' push service and the local `kong:8000` address. The Vault secret `project_url` comes from `remotes.production.db.vault` (your project's own `https://` address), and the functions are called at that address.

### 6. The Auth settings

```sh
supabase config diff    # shows every setting the push would change
supabase config push
```

It sets, from `supabase/config.jsonc` and its `remotes.production` block:

- the site address `https://room.forestmediarecords.com` and its four redirect pages;
- sign-up off; passwords of at least 8 characters;
- access tokens of 5 minutes; email links valid 24 hours;
- the two bilingual email templates (invitation and recovery);
- Resend as the SMTP server, from `FMRoom <no-reply@forestmediarecords.com>`, at most 30 emails an hour.

Check them afterwards in the dashboard (Authentication → Sign In / Providers, Emails, SMTP).

### 7. The push keys and the functions

```sh
cd web && node scripts/vapid-keys.ts --cloud && cd ..
supabase secrets set --env-file supabase/functions/.env.cloud.local
rm supabase/functions/.env.cloud.local
supabase functions deploy
```

`functions deploy` reads `verify_jwt` from the config: off for `send-push` and `cleanup-attachments`, which the database calls with a one-time request instead of a user's token. The first command makes the cloud's own VAPID pair: the public half goes into `web/.env.cloud.local` for the build, the pair into a file that is sent and then deleted. The four functions are `invite-member`, `remove-member`, `send-push` and `cleanup-attachments`.

### 8. Realtime: private topics only

Dashboard → **Realtime → Settings**: turn **Allow public access** off. Every topic the app uses is private and authorized by policies on `realtime.messages`.

### 9. The app on Cloudflare Pages

Fill `web/.env.cloud.local` (the VAPID line is already there from step 7):

```sh
VITE_SUPABASE_URL=https://<your-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…    # Settings → API Keys
```

Then, from `web/`:

```sh
npx wrangler login
npx wrangler pages project create fmroom --production-branch main
npm run deploy
```

`npm run deploy` builds with the cloud values (`npm run build:cloud` refuses a build that does not point at an `https://` Supabase address) and uploads `dist/`. The build writes `dist/_headers`: a content security policy that lets the page run only our own code and talk only to our Supabase project, plus caching (`/sw.js` and `/index.html` asked again on every load, hashed assets kept a year).

### 10. The address

1. In Cloudflare: **Workers & Pages → fmroom → Custom domains → Set up a domain**, `room.forestmediarecords.com`.
2. In Vercel's DNS for forestmediarecords.com, add the record Cloudflare asks for: a `CNAME` from `room` to `fmroom.pages.dev`.
3. Wait until Cloudflare shows the domain active with its certificate.

### 11. The first company admin

Sign-up is off, so the first admin is made by hand:

1. Dashboard → **Authentication → Users → Add user → Create new user**: your email and a password, "Auto confirm" on.
2. Dashboard → **SQL Editor**, with your email, username (3–20 of `a-z 0-9 . _`) and name:

   ```sql
   update public.profiles
   set status = 'active', role = 'admin', username = 'daniel', display_name = 'Daniel Colorado'
   where email = 'you@example.com';
   ```

### 12. The advisors

```sh
supabase db advisors --remote
```

Nothing should be reported.

### 13. Check it works

1. Open https://room.forestmediarecords.com on the Mac and a phone: the sign-in page, in Spanish.
2. Sign in as the first admin.
3. `/admin` → invite a second real address. The email arrives in Spanish and English from FMRoom; its link opens `/accept-invite`.
4. The second person chooses a password, a username and a name, and is in the app.

---

## Later deploys

- **The app:** `cd web && npm run deploy`. Open apps show "Hay una nueva versión" and update on Recargar.
- **A new migration:** `supabase db push --remote --dry-run`, then `supabase db push --remote`. Once FMR's people use the app, make sure a backup exists first (the Free plan keeps daily backups).
- **A function:** `supabase functions deploy <name>`.
- **An Auth setting:** change `supabase/config.jsonc`, then `supabase config diff` and `supabase config push`.
