# 028 — Push notifications

## Goal

A person who turns on notifications on a device is told about what asks for them, on that device, with the app closed:

- **Turning them on:** Settings gets "Notificaciones en este dispositivo". The browser's permission is asked only after that press, never on load. On an iPhone outside the installed app, it shows the two steps to add FMRoom to the Home Screen instead.
- **The server decides who is told** when a message is stored:
  - the conversation's levels (O3): all messages, or a mention at Solo menciones, never when muted;
  - never the author, never a removed person;
  - never someone who has that conversation open and in focus.
- **The text is in the receiver's language:** who, where, and the first line.
- **Pressing a notification** opens that conversation, in the open app if there is one.
- **A dead subscription** is deleted the first time the push service rejects it.
- **No push vendor:** plain Web Push (VAPID), sent by a fourth function of ours, `send-push`.

## Feature

**O4 — Push notifications.** Done when:

- on desktop Chrome at `localhost`, a mention from the second browser raises a notification with the app in the background, and none with that channel in focus;
- pressing the notification opens the channel.
- Phones are checked in P2.

## Docs read

- **Supabase, function secrets (`guides/functions/secrets.md`):**
  - locally, Edge Functions read secrets from `supabase/functions/.env`, which `supabase start` loads;
  - the page says to git-ignore it (ours ignores only `.env*.local`, so it is added);
  - in the cloud: `supabase secrets set` (P1); names may not start with `SUPABASE_`.
- **Supabase changelog:** no 2026 breaking change for Edge Functions, `pg_net`, `pg_cron` or Vault. Realtime's schema has been locked since 2026-07, which is already in AGENTS.md.
- **WebKit, Web Push for web apps on iPhone and Meet Web Push:**
  - push exists only in the installed app (Home Screen), and permission comes only from a press;
  - endpoints are on subdomains of `push.apple.com`.
- **Web Push standards:**
  - RFC 8030: a push service answers 404 or 410 when the subscription is gone;
  - RFC 8291, payload encryption (`aes128gcm`): an ECDH P-256 key pair per message, HKDF with the subscription's `auth` secret, AES-128-GCM, one record with the `0x02` delimiter;
  - RFC 8292, VAPID: an ES256 JWT with `aud` (the endpoint's origin), `exp` (at most 24 h) and `sub` (`mailto:` or `https:`), sent as `Authorization: vapid t=…, k=…`.
  - All of this is in WebCrypto, which Deno has: ECDH, HKDF, AES-GCM, ECDSA.
- **MDN:**
  - Push API: `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`, `getSubscription()`, `unsubscribe()`;
  - Notifications: `showNotification` with `tag` and `renotify`;
  - `notificationclick` with `clients.matchAll` and `openWindow`;
  - `Client.focus()`, `postMessage`.
- **Chrome DevTools Protocol (installed `playwright-core` types):**
  - `ServiceWorker.deliverPushMessage({ origin, registrationId, data })` delivers a push to the worker with no push service;
  - `ServiceWorker.enable` sends `workerRegistrationUpdated` with the registration id.

## Code inspected

- **M6's cleanup pattern:**
  - `private.request_cleanup()` writes a one-time row and asks `pg_net` after commit, to the address in Vault (`project_url`);
  - the function claims the row through `claim_cleanup()` (secret key only), so the database holds no key;
  - `verify_jwt` is off for it in `config.jsonc`.
  - `send-push` works the same way.
- **`messages_announce_created`:** the deferred constraint trigger that announces a message at commit, with its mentions written.
- **`my_channels().notify`** and the guard on `notify` (O3). The mentions table and its index (O2).
- **`remove_person()`** (C1's last version), which the data model already says O4 extends with push subscriptions.
- **`src/sw.ts`:** precache, navigations, `SKIP_WAITING`. The worker never caches Supabase.
- **Sign-out:**
  - `features/auth/api.ts` `signOut()` (local) and `signOutRevoked()`;
  - `watchCacheOwner()` in `main.tsx` notices a different person.
- **Settings (`_app.settings.tsx`):** sections Perfil, Idioma, Tema, Cuenta. The design system has `Switch` and `InlineAlert`.
- **The budget 8 test (`browse.spec.ts`)** counts every `/rest/v1/` request in the second after opening a channel.

## Decisions and assumptions

- **Who is told is decided in SQL, inside `claim_push()`,** so every rule has a pgTAP test. The function only encrypts, sends and deletes dead subscriptions.
- **The recipients of a message:**
  - its conversation's members whose profile is `active` and who are not its author;
  - whose level is `all`, or `mentions` with a row in `mentions` for them;
  - who have no `channel_focus` row for that conversation that is still current;
  - each of their `push_subscriptions` is one push.
  - A deleted message sends nothing.
- **"Open and in focus" is told to the server by the app:** a new table, `channel_focus (user_id, channel_id, until)`.
  - While a conversation is open, the tab visible and the window focused, the app writes its row, then again every 30 s. It deletes the row on blur, hide, leaving or sign-out.
  - `until` is the database's clock plus 45 s, set by a trigger whatever the browser sends. A closed laptop's row therefore lapses on its own, within 45 s.
  - Only the person reads and writes their rows, so it reveals nobody's presence (online dots are in Later). `claim_push()` reads it with the owner's rights.
  - **Rejected:**
    - Realtime Presence, which no function can read without joining the topic for each push;
    - letting the worker drop the push when the conversation is on screen. Safari revokes a subscription that shows nothing, and AGENTS.md §11 says the worker never drops one.
- **Endpoints are checked against the real push services,** so no one can make our function send requests to an address of their choosing (a server-side request forgery).
  - A trigger on `push_subscriptions` accepts only `https://fcm.googleapis.com/` (Chrome, Edge on Android, most Android browsers), `https://updates.push.services.mozilla.com/` (Firefox), `https://*.push.apple.com/` (Safari) and `https://*.notify.windows.com/` (Edge on Windows).
  - The patterns are rows in `private.push_services`. The local seed adds `http://host.docker.internal:<port>/`, the test push service, which never ships because the seed is local data.
- **Web Push is our own code, about 150 lines of WebCrypto, no dependency** (`supabase/functions/_shared/web-push.ts`).
  - Rejected: `npm:web-push`, which depends on Node's `crypto` and `https`.
  - The end-to-end test decrypts what the function sends with the RFC's steps in Node, and checks the VAPID signature. The real check is a delivery through Chrome's push service, by hand.
- **VAPID keys:**
  - `web/scripts/vapid-keys.ts` (Node's WebCrypto) prints a P-256 pair;
  - the public key is `VITE_VAPID_PUBLIC_KEY` in `web/.env.local` (public by design, it is the `applicationServerKey`);
  - the private key and the subject are in the git-ignored `supabase/functions/.env` (`VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`), with an `.env.example` committed;
  - I generate the local pair and write both git-ignored files myself; P1 makes the cloud's own pair as secrets.
  - The local subject is `mailto:push@fmroom.test`; P1 sets the app's `https://` address. No personal address anywhere.
- **The text** (who, where, the first line), in a small two-language dictionary of the function's own, `send-push/text.ts`, typed so both languages have the same keys (as the email templates carry both languages):
  - **title:** "Ana en #general" / "Ana in #general"; a direct message: "Ana";
  - **body:** the first line, up to 120 characters with "…";
  - **a message with no text:** "Envió una foto" or "Envió 3 fotos", "Envió un archivo" or "Envió 2 archivos", "Envió una nota de voz" (and the English);
  - **mentions** stay as typed (`@beto`);
  - `tag` is the conversation's id with `renotify`, so a busy conversation stacks as one notification.
- **The payload** is `{ title, body, channel_id, tag }`, encrypted end to end (the push service cannot read it), TTL 1 hour, `Urgency: high`. Nothing about people is logged, only counts.
- **The queue:**
  - a deferred constraint trigger at commit (`messages_queue_push`) writes a one-time row in `private.push_requests` and asks `pg_net` to call `send-push`;
  - it does so only if someone might be told (an eligible member with a subscription), so a message nobody would hear asks nothing;
  - a claim is honoured within 10 minutes, and a daily job deletes unclaimed rows older than a day.
- **The worker (`src/sw.ts`):**
  - `push` shows the notification: icon, `tag`, `renotify`, `data.url = /c/<id>`;
  - `notificationclick` focuses an open app window and asks it to open the conversation (`postMessage`, so the router moves without a reload), or opens a new window at `/c/<id>`;
  - the logic is in `sw-push.ts`, pure functions tested with Vitest.
- **The app:**
  - `features/notifications/` holds the device's state (unsupported, iPhone not installed, blocked, off, on), turning on (permission from the press, subscribe, save the row) and off (unsubscribe, delete the row);
  - the open app also listens for the worker's message to open a conversation.
- **Saving a subscription:**
  - an insert with no `RETURNING`, as the app does elsewhere;
  - if the endpoint is already stored (`23505`): when it is mine, nothing to do; when it is not (a previous person on this browser), the app unsubscribes, subscribes again for a new endpoint and saves that;
  - no `security definer`.
- **Sign-out and a different person:**
  - signing out deletes this device's row and unsubscribes first; a removal ends it on the server (`remove_person()`);
  - when a different person signs in (`watchCacheOwner()`), the app unsubscribes, so a previous person's pushes can never reach the next one.
  - A dead endpoint left behind is deleted at its first 410.
- **The app on return:** when permission is granted and a subscription exists, it makes sure the row exists (a browser may replace a subscription), with one insert after the first paint, never on the first screen's path.
- **The badge** stays as O1 left it: set by the open app. The worker does not set it.
- **Assumption:** in the end-to-end tests, the Docker stack reaches the test's push service at `host.docker.internal`, as Docker Desktop provides.

## What this task teaches

- **Service workers and Web Push.**
  - A push wakes the worker with no page open. It must show a notification, and it has no session and no dictionaries, so the server sends finished text in the receiver's language.
  - VAPID proves to the push service that the sender is us, without an account.
  - The payload is encrypted to the browser's key, so Google or Apple carry text they cannot read.
  - Rejected: a push vendor (OneSignal, Firebase Messaging), which would see every message.
- **Edge Functions on Deno.**
  - `send-push` uses WebCrypto (ECDH, HKDF, AES-GCM, ECDSA), the same API the browser has. That is where Deno differs from an Express route, which would reach for Node's `crypto` and a package.
  - It is called by the database with a one-time ticket and holds the secret key itself: the database never holds one.
- **Postgres as the rule.** The "who is told" rule is one SQL query tested with pgTAP like the access rules. In a MongoDB app it would be application code walking memberships.
- **An index range for the hot path.** The queue's check and the claim are anti-joins and index lookups on `channel_members`, `mentions` and `channel_focus`, read as a plan.

## Files to touch

- **`supabase/migrations/<new>_push.sql`:**
  - the tables `push_subscriptions` and `channel_focus`, and `private.push_services`, `private.push_requests`;
  - policies, grants and triggers (the endpoint check, `until`);
  - `private.request_push()`, `messages_queue_push`, `public.claim_push()` (secret key only), the daily sweep;
  - `remove_person()` with the push subscriptions.
- `supabase/tests/database/push.test.sql` (new).
- **`supabase/functions/send-push/`:** `index.ts`, `text.ts`.
- `supabase/functions/_shared/web-push.ts` (new).
- `supabase/config.jsonc`: `send-push` with `verify_jwt: false`.
- `supabase/functions/.env.example`; `.gitignore` (`supabase/functions/.env`); `supabase/seed.sql` (the local test push service).
- `web/scripts/vapid-keys.ts`; `web/.env.example` (`VITE_VAPID_PUBLIC_KEY`); `web/src/vite-env.d.ts`.
- `web/src/sw.ts`, `web/src/sw-push.ts` (+ test).
- **`web/src/features/notifications/`:**
  - `device.ts` (state, iPhone detection) + test;
  - `api.ts`, `api-writes.ts` (subscriptions, focus);
  - `queries.ts` / `mutations.ts`;
  - `focus.ts` (`useReportFocus`);
  - `open-from-worker.ts`;
  - `components/DeviceNotifications.tsx` + test.
- `web/src/routes/_app.settings.tsx` (the section), `_app.c.$channelId.tsx` (focus), `_app.tsx` or `main.tsx` (the worker's open message).
- `web/src/features/auth/api.ts` (sign-out unsubscribes); `web/src/lib/query.ts` or `main.tsx` (a different person: unsubscribe).
- `web/src/lib/i18n/es.ts`, `en.ts`; `web/e2e/push.spec.ts`, `web/e2e/push.build.spec.ts`; `web/e2e/browse.spec.ts` and `attachments.spec.ts` (budget 8, per the answer below).
- `CLAUDE.md` (data model, P1), `AGENTS.md` §5, §8, §11.

## Data model changes

Written in `CLAUDE.md` first:

- **`push_subscriptions`, the fields as written:**
  - read, inserted and deleted only by the person while active; never updated;
  - `endpoint` must be a known push service's;
  - deleted by `remove_person()` and by `send-push` on a 404 or 410.
- **New table `channel_focus`:** the conversation a person has open and in focus, for 45 seconds after the app last said so (O4).
  - Fields: `user_id`, `channel_id`, `until` (the database's clock plus 45 s).
  - Only the person reads and writes theirs, as a member of that conversation. `send-push` skips them.
- **New function `claim_push(request)`:** secret key only, called by `send-push`. It claims a one-time request and returns who is told and the text's parts.
- **`send-push`:** called by the database (`pg_net`) at commit when a message might notify someone (and, from O6, when a task is given to someone), with a one-time request it confirms through `claim_push()`.
- **`remove_person()`:** also deletes their push subscriptions.
- **P1:**
  - the cloud's own VAPID pair: the private key and the subject as function secrets, the public key in the build;
  - `send-push` deployed.

## Requirements

1. **Migration (the shapes above):**
   - RLS on, grants exactly as the policies: subscriptions `select`, `insert (user_id, endpoint, p256dh, auth, user_agent)`, `delete`; focus `select`, `insert (user_id, channel_id)`, `update (channel_id)`, `delete`; nothing for `anon`.
   - The endpoint trigger refuses anything outside `private.push_services` (`23514`).
   - `p256dh` and `auth` are base64url of 65 and 16 bytes.
   - The `until` trigger sets `now() + 45 s` on every insert and update.
   - The focus insert requires the person to be an active member of the conversation.
2. **`claim_push(p_request)`:**
   - deletes the request (within 10 minutes);
   - returns `{ found, message: { channel_id, kind, channel_name, author_name, first_line, images, files, voice }, recipients: [{ subscription_id, endpoint, p256dh, auth, locale }] }` by the rule above;
   - `execute` for `service_role` only.
3. **`messages_queue_push`:** deferred, at commit, after insert. It calls `private.request_push(message_id)` only when the rule (without the focus check) finds someone, and only with `project_url` set.
4. **pgTAP (`push.test.sql`):**
   - **subscriptions and focus for each kind of person:** my own allowed; another's refused or invisible; invited, removed and anon refused; a foreign endpoint refused; `until` is the database's clock;
   - **the rule:**
     - not the author;
     - `all` yes; `mentions` only when mentioned; `none` never, a mention included;
     - a removed member no; a non-member no;
     - current focus no, lapsed focus yes;
     - a direct message on `all`; each subscription of a person;
     - the locale; a deleted message nothing;
     - the text's parts (first line, 120 characters, files counted);
   - **the queue:** a request only when someone might be told;
   - **the claim:** once only; `claim_push` refused to `authenticated` and `anon`;
   - **`remove_person()`** deletes the subscriptions.
5. **`send-push`:**
   - `withSupabase({ auth: 'none' })`; the body is `{ request: uuid }` (Zod);
   - claims, builds each receiver's text, encrypts (RFC 8291), signs VAPID (RFC 8292, one JWT per push service origin, valid 12 h), and POSTs with `TTL: 3600`, `Urgency: high`, `Content-Encoding: aes128gcm`, all in parallel;
   - a 404 or 410 deletes that subscription;
   - it answers `{ sent, gone }` and logs no person, endpoint or text;
   - `deno check` passes.
6. **The worker:**
   - `push` → `showNotification(title, { body, tag, renotify: true, icon, badge, data: { url } })`, never nothing (a malformed payload still shows "FMRoom" with a neutral line from the payload's language default, Spanish);
   - `notificationclick` → close, then focus a window client and post `{ type: 'OPEN_CHANNEL', channelId }`, or `openWindow(url)`.
7. **The app:**
   - The settings section "Notificaciones en este dispositivo" shows exactly one of:
     - **iPhone or iPad, not installed:** the two steps (Compartir, then «Agregar a inicio»);
     - **unsupported:** one line;
     - **blocked:** how to allow it in this browser, re-checked when the window regains focus;
     - **off / on:** a `Switch` with one line under it.
   - The permission is asked inside the press; a failure shows a toast.
   - Focus reporting runs only with the conversation open, the tab visible and the window focused. Its writes never block the screen, and failures are ignored (the 45 s bound covers them).
   - `OPEN_CHANNEL` from the worker navigates with the router.
8. **Words, in both dictionaries:**
   - the section's title and line, on/off, the iPhone steps, unsupported, blocked (Chrome and Safari), and the failure;
   - the push text lives in the function's own dictionary (Spanish and English).
9. **Tests:**
   - **Vitest:** `device.ts` (each state, iPhone and iPad detection), `sw-push.ts` (the notification from a payload, a malformed one, choosing or opening a window), the settings section's states and the press-only permission, the focus hook (writes on open and focus, every 30 s, deletes on blur, hide and leave), the subscription save (`23505` mine, or someone else's → subscribe again).
   - **End-to-end (`push.spec.ts`, dev):**
     - a test push service on the host, reached by the function at `host.docker.internal`, with Beto's subscription made from a key pair the test holds;
     - Ana's mention reaches it, and the test decrypts it: Spanish title "{Ana} en #{canal}" and the first line; an English receiver gets English;
     - the VAPID JWT verifies with the `k` key and names the push service's origin;
     - with Beto's conversation in focus (his real browser, focused on it), nothing arrives within 3 s; after he leaves it, a new mention arrives;
     - a plain message at Solo menciones sends nothing, at Todos los mensajes it sends; muted, a mention sends nothing;
     - a 410 deletes the subscription;
     - the settings section: permission asked only on the press (count), with the browser's push replaced by a stand-in whose endpoint is the test service; on saves the row, off deletes it; blocked shows how to allow it; an iPhone's Safari outside the app shows the steps; sign-out deletes the row.
   - **End-to-end (`push.build.spec.ts`, the built worker):** `ServiceWorker.deliverPushMessage` shows the notification with its title, body, tag and address (`getNotifications()`).
10. **By hand (the Done when):**
    - the installed Chrome at `localhost` with the real push service;
    - I try it with a headed Chrome first. If Chrome refuses to subscribe under automation, the steps are yours.

## Safety notes

- **The VAPID private key** stays in `supabase/functions/.env` (git-ignored) and, in P1, in function secrets: never in `web/`, a commit or a log. The public key is public by design.
- **No secret key in the database:** the one-time request pattern of M6.
- **The endpoint allowlist** keeps the function from sending to an address someone chose.
- **What people write:** the payload is encrypted to the device; the function logs counts only; test messages are invented.
- **The real Chrome check** goes through Google's push service (it is how Chrome receives pushes; free, no account). Nothing is created in any cloud account, and no email is sent.

## Speed budgets affected

- **1:** the focus hook and the worker's open message enter the first screen (about +1 kB); Settings' section is lazy. `npm run size` reports it.
- **8:** see the question in the panel. The focus row is one small write after a conversation opens, like `mark_read()`. It is not on the path that brings the conversation to the screen.
- **6:** the queue's check runs at commit inside `send_message()`'s transaction; measured with `explain analyze` as a person (expected well under 1 ms), and budget 6 is re-measured in the full run.
- The worker's size is not in budget 1.

## Acceptance criteria

- O4's Done when, by hand, with the real push service.
- The rule proven in pgTAP, the pipeline and encryption in the end-to-end tests.
- The shared checks: 360 and 1280 px; both dictionaries; typecheck, lint, test, size; `supabase db reset` and `supabase test db`.

## Checks to run

- `supabase db reset`; `supabase test db`; `supabase db advisors`; `npm run types`; `deno check` on the functions.
- `explain analyze` as Beto of the queue's check and the claim's query.
- `supabase stop` then `supabase start` (a new function and new secrets are read only at start).
- From `web/`: typecheck, lint, `npm test`, `npm run size`, `npm run build`, `npm run e2e` (twice, with the disk watched).
- The hand check in Chrome.

## Manual test steps

1. `supabase stop && supabase start` (the new function and its secrets), `supabase db reset`, then `cd web && npm run build && npm run preview` (the worker needs the build) at `http://localhost:4173`.
2. In Chrome, sign in as Beto. Settings → Notificaciones en este dispositivo → on; allow. In a second browser (or a private window), sign in as Ana.
3. Beto: open `produccion`, then switch to another app so Chrome is in the background. Ana writes in `general` "@beto mira esto". A notification "Ana en #general" with "@beto mira esto" appears.
4. Beto: open `general` and keep it in focus. Ana writes "@beto otra vez": no notification.
5. Beto: open `produccion`, put Chrome in the background, and Ana mentions him again. Press the notification: Chrome comes forward with `general` open.
6. Settings → off: Ana's next mention raises nothing.
