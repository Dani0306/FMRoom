# FMRoom

A private chat for the FMR team (Forest Media Récords): channels, direct messages, voice notes, pictures and files, @mentions, tasks and search, in one fast web app that installs on a phone. Only people an FMR admin creates an account for can open it. It sends no email.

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

The seed has three people who sign in with their usernames: `ana` (company admin), `beto` and `caro`, all with the password `fmroom-local`, in the channels `general`, `produccion` and the private `direccion`. A person Ana creates on `/admin` starts on the local default password, the invented `DEFAULT_PASSWORD` in `supabase/functions/.env`.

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
| `supabase/functions/.env` | The local VAPID pair and the local default password (`DEFAULT_PASSWORD`, invented) | the local functions, the tests |
| `supabase/functions/.env.cloud.local` | The cloud VAPID pair and the real default password, only until they are sent with `supabase secrets set`; then deleted | step 7 below |
| `.env` (project root) | `FMROOM_CLOUD_URL`, read by the Supabase CLI for the `remotes.production` block of `supabase/config.jsonc` | `supabase config push`, `supabase db push --remote` |

The publishable key, the project address and the VAPID public key are public by design: they ship to every browser. The secret key, the database password, the default password and the VAPID private key never go in `web/`, a commit, a log or a chat.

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

### 3. The project's address for the CLI

FMRoom sends no email (accounts are made by an admin), so there is no email sender to set up. Create the git-ignored `.env` at the project root with the project's address and nothing after it:

```sh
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

- the site address `https://room.forestmediarecords.com` and its pages a sign-in returns to;
- sign-up off; passwords of at least 8 characters;
- access tokens of 5 minutes.

Check them afterwards in the dashboard (Authentication → Sign In / Providers).

### 7. The push keys and the functions

```sh
cd web && node scripts/vapid-keys.ts --cloud && cd ..
```

Then open `supabase/functions/.env.cloud.local` in the editor and add one line, the starting password every new or reset person signs in with (at least 8 characters; it never goes in any other file):

```sh
DEFAULT_PASSWORD=…
```

```sh
supabase secrets set --env-file supabase/functions/.env.cloud.local
rm supabase/functions/.env.cloud.local
supabase functions deploy
```

`functions deploy` reads `verify_jwt` from the config: off for `send-push` and `cleanup-attachments`, which the database calls with a one-time request instead of a user's token. The first command makes the cloud's own VAPID pair: the public half goes into `web/.env.cloud.local` for the build, the pair into a file that is sent and then deleted. The five functions are `create-member`, `update-member`, `remove-member`, `send-push` and `cleanup-attachments`. To change the default password later, use the same file again: write the one line `DEFAULT_PASSWORD=…` (no spaces, no quotes), `supabase secrets set --env-file` it, delete it. Typed on the command line instead, the password would be kept in the shell's history (zsh ignores a leading space only with `HIST_IGNORE_SPACE`, off on macOS). If "Crear persona" answers `not_configured` (DevTools → Network → create-member → Response), the secret is missing.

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

1. Choose your username (3–20 of `a-z 0-9 . _`, for example `daniel`). People sign in with it; Auth's address for it is the hidden `<username>@users.fmroom.invalid`, which no mail can reach.
2. Dashboard → **Authentication → Users → Add user → Create new user**: the address `daniel@users.fmroom.invalid` and a password of your own, "Auto confirm" on.
3. Dashboard → **SQL Editor**:

   ```sql
   update public.profiles
   set status = 'active', role = 'admin', founder = true, username = 'daniel', display_name = 'Daniel Colorado'
   where email = 'daniel@users.fmroom.invalid';
   ```

   `founder` marks the first admin, whom nobody can make a member or remove (A8). On a project that already has its first admin, the A8 migration marks the earliest active admin by itself; check it before pushing: `select username from public.profiles where founder;`.

### 12. The advisors

```sh
supabase db advisors --remote
```

Nothing should be reported.

### 13. Check it works

1. Open https://room.forestmediarecords.com on the Mac and a phone: the sign-in page, in Spanish.
2. Sign in as the first admin, with your username.
3. `/admin` → **Crear persona**: a username, a name, Miembro. Tell that person their username and the default password.
4. They sign in with both, land on "Elige tu contraseña", choose their own, and are in the app. `/admin` no longer shows them as "Esperando primer ingreso".

---

## Later deploys

- **The app:** `cd web && npm run deploy`. Open apps show "Hay una nueva versión" and update on Recargar.
- **A new migration:** `supabase db push --remote --dry-run`, then `supabase db push --remote`. Once FMR's people use the app, make sure a backup exists first (the Free plan keeps daily backups).
- **A function:** `supabase functions deploy <name>`.
- **An Auth setting:** change `supabase/config.jsonc`, then `supabase config diff` and `supabase config push`.

## Measuring the speed budgets after a deploy

The nine budgets are in `CLAUDE.md` → Speed budgets. From `web/`:

- **Budgets 1 and 2** (JavaScript and CSS of the first screen): `npm run build:cloud && npx size-limit`.
- **Budget 4, Lighthouse:** `npm run lighthouse` scores the live sign-in page on this Mac's Chrome (mobile, simulated slow 4G, 4× CPU; three runs, the median). It reads only the public page.
- **Budgets 3, 4, 5, 6 and 8 on the live app:** `npm run measure:live`. It signs in as a test account, works only in two private channels of its own (`medidas-a`, `medidas-b`, a few invented messages) and archives them at the end (`--keep` keeps them). Create that account once on `/admin`, choose its password by signing in by hand, then copy `web/.env.measure.example` to `web/.env.measure.local` (git-ignored) and fill in its username and password.
- **Budgets 7 and 9, and the worst case** (5,000 messages, 60 channels, the longest names): `npm run e2e` runs them on the same production build against the local stack, last and alone (the `budgets` project). They never touch the live database.

