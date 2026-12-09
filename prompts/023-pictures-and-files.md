# 023 — Pictures and files

## Goal

Messages carry pictures and files:

- **Attach:** from a button, by dropping on the conversation, or by pasting a picture. Up to 10, 25 MB each; anything over is refused before any upload.
- **Upload:** each file shows its own progress and can be cancelled. Files over 6 MB upload resumably. The message goes when every upload is done.
- **Pictures** show their small copy in a space reserved from their stored size, and open full size on a press.
- **Other files** show their name, type and size, and download on a press.
- **Deleting a message** removes its files from storage.
- **Uploads whose message was never sent** are removed by a daily job.

## Feature

**M6 — Pictures and files.** Done when:

- a picture and a PDF sent in one message appear in the second browser;
- the list does not move when the picture loads (budget 7);
- a 30 MB file is refused with a message;
- a non-member's signed-in client cannot read the file's address;
- a deleted message's files are gone from storage (from M4).

## Docs read

- **Changelog (2026):** no breaking change touches Storage, Edge Functions, Cron, `pg_net` or Vault.
- **Uploads:**
  - standard upload: `POST /storage/v1/object/{bucket}/{path}`, for files up to 6 MB;
  - resumable (TUS) beyond that: `/storage/v1/upload/resumable`, chunks of exactly 6 MB, upload addresses valid 24 h, metadata keys `bucketName`, `objectName`, `contentType`, `cacheControl`.
- **Access control:**
  - `storage.objects` policies decide uploading (`insert`), reading and signing addresses (`select`) and removing (`delete`);
  - the helpers are `storage.foldername()`, `storage.filename()` and `storage.extension()`;
  - the secret key skips them.
- **Deleting objects:** "should always be done via the Storage API and NOT via a SQL query", or the file is orphaned in the bucket. At most 1,000 objects per `remove()`.
- **Signed addresses (the installed storage-js):**
  - `createSignedUrls(paths, expiresIn)` returns `{ path, signedUrl, error }[]`;
  - `createSignedUrl(path, expiresIn, { download })` names the downloaded file.
- **Cron:** `cron.schedule(name, schedule, command)`. The docs' way to call a function from a job is `net.http_post` with the project URL from Vault.
  - The docs also put the **secret key** in Vault and send it, and warn it sits readable in `net.http_request_queue` until sent. That breaks our hard rule (the secret key lives in Edge Function secrets only), so it is not used.
- **Edge Functions without a user:** `verify_jwt: false` in `config.jsonc`, and `withSupabase({ auth: 'none' })`, after which the function checks the caller itself.
- **Locally (checked):**
  - `pg_cron` and `pg_net` are available, not installed;
  - from the database container `http://kong:8000` reaches the gateway (a `net.http_get` got the functions router's 404).

## Code inspected

- **`send_message()`** refuses attachments (`0A000`) until this task, and an empty body. The deferred `message_created` reads `message_json()` at commit, so the files arrive with the message as one event, as the data model requires.
- **`message_json()`** has `attachments: []`.
- **The avatars bucket and its policies (A5):** the pattern for a bucket made by a migration.
- **`features/members/avatar-image.ts`:** draws a picture on a canvas and encodes WebP, falling back to JPEG where Safari hands back a PNG. It becomes shared (`lib/image.ts`).
- **The composer, the outbox, the rows (budget 9), the persister** (it writes what is cached; signed addresses must never be written), and `messages.build.spec.ts` for budget 7.

## Decisions and assumptions

### The database

**`attachments`** has the data model's fields plus `position` (their order in the message).
- The kind is an enum, `attachment_kind` (`image`, `file`, `voice`; voice is M7's).
- Checks: `size_bytes` at most 25 MB; a file name of 1 to 255 characters; positive sizes; at most 5 minutes of voice.
- Row-level security: its message's readers read it. Nobody writes it through the API but `send_message()`, run as the caller, through an insert policy.
- No update; rows go with their message.

**The `attachments` bucket:** private, 25 MiB per object, any type. Paths are `<channel>/<message>/<attachment>.<ext>`, and `-thumb.<ext>` for a picture's small copy.
- **Upload (`insert`):** an active person, into a channel where they may write, into the folder of a message that does not exist yet (once sent, nothing can be added to it), with a path of that shape.
- **Read and sign (`select`):**
  - my own uploads whose message is not sent yet (to cancel them, and to show them while sending);
  - or, as a member of the channel, a file a non-deleted message of it carries.
  - A non-member's client cannot sign the address: the Done when's check.
- **Remove (`delete`):** my own uploads whose message is not sent (a cancel).

**`send_message()` accepts files:**
- at most 10, each with a path in this message's folder that I uploaded;
- its size is read from the stored object, not trusted from the browser;
- the body may be empty when there are files.
- The same `id` twice still stores everything once.
- `message_json()` carries the files in order.

**Removing files without the secret key in the database:**
- **A message deleted** with files: a trigger deletes its file rows, writes a one-time request (a random id in `private.cleanup_requests`), and asks `pg_net` to call the new function `cleanup-attachments` with that id after commit.
- **Daily at 04:00 UTC** (11 p.m. in Medellín), a `pg_cron` job writes a sweep request the same way.
- **The function** has `verify_jwt` off and `auth: 'none'`. It claims the id through `claim_cleanup()`, which only the secret key may run and which works once per id. It gets back the paths to remove:
  - a deleted message's folder;
  - or, for a sweep, every object over 24 hours old that no non-deleted message carries.
- It removes them through the Storage API, in batches of 1,000.
- A caller without a pending id gets 404 and removes nothing.
- The database holds only the project's address (Vault secret `project_url`; locally `http://kong:8000`, set by the seed; P1 sets the cloud one). If it is missing, nothing is sent and the next sweep covers it.
- **This makes four Edge Functions,** not three. The data model's line changes first.

### The browser

**Pictures are drawn again before upload:** JPEG, PNG, WebP, and HEIC where the browser reads it (iPhones already send JPEG).
- **The full copy:** at most 2,560 px on its longest side. This answers AGENTS.md's question from M6: the original's location and every other metadata never leave the device.
- **The small copy:** at most 640 px.
- Both WebP, JPEG where the browser cannot make WebP; the rotation flag is applied; width and height are stored.
- A GIF and anything else is sent as a file, untouched.
- "Full size" on a press is that 2,560 px copy.

**Uploads start as soon as a file is chosen,** into the folder of the message being written (its id is made when the first file is attached).
- Each shows a progress bar and a ✕.
- Up to 6 MB, one request (XHR, for its progress events).
- Beyond, resumable: our own small TUS client of about 100 lines, with 6 MB chunks. After a dropped connection it asks the server's offset (`HEAD`) and goes on from there.
- Rejected: `tus-js-client`, a dependency for what a hundred lines of XHR do.
- ✕ aborts the upload and removes what was stored.

**Limits checked before anything is uploaded:**
- an eleventh file: "Puedes adjuntar hasta 10 archivos.";
- one over 25 MB: "{name} pesa más de 25 MB." (the file is named).

**Sending:**
- Pressed while files are still uploading, the composer says "Se enviará cuando terminen las subidas." and sends when they finish.
- The outbox entry carries the files' rows (paths and sizes, never an address), so a retry sends them again.

**In a message:**
- **Pictures:** each in a box sized from its stored width and height (at most 320 × 320; several in a two-column grid), so nothing moves when it loads (budget 7). The small copy is drawn in it, and a press opens a lazy viewer with the full copy.
- **Files:** a card with an icon, the name, the type ("PDF", or the extension) and the size from `lib/format.ts`. A press downloads it under its own name.

**Addresses:**
- signed in one batch per page of messages: one `createSignedUrls` for its small copies;
- held in memory for 50 minutes of their 60 and never written to the device (the persister leaves them out);
- the full copy and a download are signed on the press.
- So opening a channel is one request plus one for file addresses (budget 8).
- Offline, the boxes keep their space with no picture.

**Dropping:** a drop zone over the conversation, shown while a file is dragged over it. **Pasting:** a picture into the composer.

**Lazy:** the upload code, the picture drawing, the tray and the viewer load on the first attach or the first press. The first screen gains only the paperclip, the rows' picture and file drawing, and the signing hook.

## What this task teaches

- **Storage access is row-level security on a table, `storage.objects`.**
  - The path is the key to the rules: the channel folder says who may read, and the message folder says when a file is still mine to change.
  - Signing an address is a read, so the policy decides who can get one.
  - Rejected: a public bucket with secret names, where anyone holding an address reads it forever.
- **The database can start work without holding a key.**
  - A trigger or a cron job writes a one-time request and asks `pg_net` to call the function after commit.
  - The function, holding the key, trusts the request id only after the database confirms it once.
  - Rejected: the docs' secret key in Vault, which then sits readable in a queue table.
  - In Express terms, the database is the job queue, and the function is a worker that pulls by id instead of trusting the caller.
- **Resumable uploads (gap item 7):** TUS is three requests (create, `PATCH` chunks, `HEAD` for the offset). A phone that loses its connection goes on from the last chunk stored instead of starting again.

## Files to touch

- **`CLAUDE.md`:**
  - the `attachments` table (`position`);
  - the `attachment_kind` fixed set;
  - `send_message()` (files, size from storage, empty body with files);
  - the Edge Functions table (`cleanup-attachments`, four);
  - the Storage table's rules;
  - the box and the log.
- **`supabase/migrations/<new>_attachments.sql`:**
  - the table, enum and policies;
  - the bucket and its policies;
  - `send_message()` and `message_json()`;
  - the cleanup requests, `claim_cleanup()`, the trigger;
  - `pg_cron`, `pg_net`, the daily job.
- `supabase/config.jsonc`: `cleanup-attachments` without `verify_jwt`.
- `supabase/functions/cleanup-attachments/index.ts` (new).
- `supabase/seed.sql`: the local `project_url`.
- `supabase/tests/database/attachments.test.sql` (new).
- `web/src/lib/image.ts` (from `avatar-image.ts`, shared); `lib/format.ts` (sizes, file types); `lib/query.ts` (signed addresses never persisted); `database.types.ts`.
- **`web/src/features/messages/`:**
  - `attachments/` (limits, prepare, upload, tus, tray);
  - `api.ts` (types, signing);
  - `queries.ts` (signing per page);
  - `mutations.ts` (send with files);
  - `components/` (`Attachments` in rows, composer paperclip, drop zone);
  - `image-viewer.tsx` (lazy).
- `web/src/routes/_app.c.$channelId.tsx`.
- `web/src/lib/i18n/es.ts`, `en.ts`.
- **Tests:** Vitest for the limits, the picture sizes, the TUS client (mocked XHR), the tray and the rows; `web/e2e/attachments.spec.ts`; and a picture in `messages.build.spec.ts` for budget 7.
- `AGENTS.md` §11.

## Data model changes

- **`attachments`:** gains `position`. **The fixed set `attachment_kind`** is written as an enum.
- **`send_message()`:** files accepted as above; the body may be empty with files.
- **`message_json()`:** files included.
- **The `attachments` bucket's rules,** as above.
- **A fourth Edge Function,** `cleanup-attachments`, called only by the database with a one-time request.
- **Two Supabase Postgres extensions,** `pg_cron` and `pg_net`, at no cost.

## Requirements

1. **The migration,** as above, with `execute` and `grant`s exact and `public` revoked everywhere.
2. **pgTAP:**
   - a member uploads into a new message's folder in a channel they may write in;
   - a non-member, an invited or a removed person, an archived channel, an existing message's folder and a malformed path are each refused;
   - sending with files writes the rows, takes the size from storage, and refuses an 11th, another's upload, a path outside the message's folder and a missing object;
   - a member signs (reads) a sent file and a non-member cannot;
   - my unsent upload is mine to read and remove, and no one else's;
   - deleting a message deletes its rows and writes a cleanup request with the call queued;
   - `claim_cleanup()` is for the secret key only and works once;
   - the sweep lists only old, unattached objects;
   - the daily job is scheduled.
3. **The Edge Function,** type-checked with `deno check`. Over HTTP:
   - 404 with no or an unknown request;
   - a real request removes the files, and the same request again does nothing.
4. **The browser pieces above,** with tests alongside.
5. **Every new word in both dictionaries.**
6. **Playwright** (fresh people and channels):
   - **The Done when:**
     - Ana sends a picture and a PDF in one message; Beto sees both;
     - his view does not shift when the picture loads (Layout Instability, as budget 7);
     - a 30 MB file is refused before any request;
     - Caro, not a member, is refused the address;
     - Ana deletes the message, and its objects are gone from `storage.objects` within seconds.
   - **Progress and cancel:** a held upload shows progress; ✕ removes it.
   - **Resumable:** a 13 MB file goes through `/upload/resumable` in three chunks, and survives one aborted chunk.
   - **Waiting to send:** pressing Send while uploading sends when done.
   - **Drop and paste:** a dropped file and a pasted picture both attach.
   - **Download** names the file; **the viewer** shows the full copy.
   - **The daily sweep:** an upload never sent and made older than 24 h is removed when the job runs.
   - **Fit:** the tray, a picture grid and a file card fit at 360 and 1280 in both themes.
   - **Budget 8:** opening a channel with pictures is the page plus one signing request.

## Safety notes

- No secret key in the database, the browser or the repo. The function's key is the runtime's own.
- A cleanup request is single-use and only names what the database already decided to remove.
- Location metadata never leaves the device for pictures. Files are sent as they are; that is the person's choice.
- Test pictures and PDFs are generated by the tests, never real ones.
- Local only. P1 will need the cloud's `project_url` in Vault and the function deployed; noted for P1.

## Speed budgets affected

- **1:** the paperclip, picture and file drawing in rows, and the signing hook are in the first screen. Upload, picture drawing, the tray and the viewer are lazy. Measured.
- **7:** pictures reserve their space from stored sizes. Measured with a picture loading.
- **8:** one page plus one signing request. Checked in Playwright.
- **9:** rows with pictures. Budget 9's test includes some.

## Acceptance criteria

- M6's Done when, including M4's files check.
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`, `deno check`.
- `supabase stop` then `supabase start`: the runtime picks up the new function.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`, twice, with the disk watched.
- One pass by hand in two browsers, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana and Beto in `general`.
2. Ana: the paperclip, choose a photo and a PDF. Each shows progress, then is ready. Send. Beto sees the picture in its box and the PDF card.
3. Beto: press the picture; it opens large. Press the PDF; it downloads with its name.
4. Ana: attach a file over 25 MB. "… pesa más de 25 MB." appears, and nothing uploads.
5. Ana: drag a picture onto the conversation, or paste a screenshot into the field. It attaches.
6. Ana deletes the message. In Studio (Storage, `attachments`), its folder is gone within seconds.
