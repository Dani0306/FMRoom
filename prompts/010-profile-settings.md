# 010 — My profile and settings

## Goal

A person changes their name, username, picture and language from Settings, and sees the change at once. Every other open app learns about it live through a new `directory` topic, which also starts `lib/realtime.ts`, the app's one socket.

## Feature

**A5 — My profile and settings.** Done when, as written: "each change shows at once in my own app and, in a second browser, on my messages and in the directory without a reload."

The owner chose (2026-12-09) to build the live part now. Messages arrive in M2 and no screen lists people until C5 or M3, so the on-screen half of that check moves to those features. A5's Done when becomes:

- each change shows at once in my own app;
- a second signed-in client receives it live within a second, and the second browser's cached directory holds it without a reload;
- a person who is not active is refused the topic.

## Docs read and checked

- **Supabase changelog.** One breaking change applies. On 2026-07-14 the `realtime` schema was locked against changes: objects there can't be created, altered or dropped, but policies on `realtime.messages` still work. There is nothing breaking for Storage.
- **Realtime Broadcast and Authorization.**
  - Receiving on a private topic is a `select` policy on `realtime.messages`, using `realtime.topic()` and `extension`.
  - Authorization is checked when a channel is joined, and again when a new token reaches the socket. It is not checked again for each message.
  - A trigger sends an event with `realtime.send(payload, event, topic, private)`.
- **The local database.** `realtime.send` runs with the caller's rights and turns any failure into a `WARNING`. So a trigger calling it as the signed-in person would lose events without an error: the trigger's function must run as its owner. `realtime.messages` has row-level security on and no policies, so today nobody can receive anything.
- **The installed supabase-js and realtime-js (2.120).** The client gives the socket its token itself, on start and on every sign-in or token refresh. `supabase.channel(topic, { config: { private: true } })` joins with authorization.
- **Storage.**
  - A public bucket's files are read through the public address with no policy.
  - An upload needs `insert` on `storage.objects`; removing needs `select` and `delete`.
  - `storage.foldername(name)[1]` is the first folder of a path.
  - `storage.buckets` has `public`, `file_size_limit` and `allowed_mime_types` columns.
- **The browser: WebP.** Safari, on the Mac and on the iPhone, cannot encode WebP from a canvas. It quietly returns a PNG instead (caniuse, through Safari 27.3; MDN: "if the given format is not supported, then the data will be exported as image/png"). Chrome and Firefox encode WebP.
- **The browser: rotation.** `createImageBitmap` applies the photo's rotation flag by default (`imageOrientation: 'from-image'`). Whether Safari does is not stated: it is checked on a real iPhone in P2.

## Code inspected

- **Settings** (`_app.settings.tsx`) has the language, the theme and sign-out. The language is kept only on the device.
- **`features/members`** has `getMyProfile` (no picture yet) and the invite flow.
- **The username check as typed** lives inside `AcceptInviteForm`, and the rules are in `features/auth/rules.ts`. A5 needs both in `members`, and one feature may not import another's components.
- **The database.** The column grants already let a person update their own `username`, `display_name`, `avatar_path` and `locale` while active (A1). `username_available()` exists (A3). There are no buckets, no realtime policies and no `lib/realtime.ts`.
- **`Avatar`** takes `src` and has fixed sizes, so a picture loading moves nothing.

## Decisions and assumptions

**Settings, at 360 px first.** Four sections, one primary action ("Guardar cambios"):

1. **Perfil.** The picture with "Cambiar foto", plus "Quitar foto" when there is one. Under it: name, username (checked as typed, exactly as in the invitation; your current username counts as yours) and "Guardar cambios".
   - The button is disabled while nothing has changed.
   - Name and username are saved together.
2. **Idioma.** Saved on a press, with no button.
3. **Tema.** Saved on a press. It stays on the device, because the theme is a choice about the screen in your hand.
4. **Cuenta.** The email and "Cerrar sesión", as today.

**The picture.**

- It is uploaded as soon as it is chosen, with no extra Save step.
- It shows at once from the processed copy, then from its stored address.
- In the browser, the middle square is cut out and resized to 384 × 384 px.
  - *Assumption:* a center cut, with no cropping tool; the spec says "cut to a square". 384 px is sharp at 3× for the largest avatar.
- Encoding: WebP at quality 0.85 where the browser makes WebP; otherwise JPEG. The quality steps down until the file is under 100 kB.
  - The file name says which (`<user_id>/<random>.webp` or `.jpg`). That is a data model change.
- The original file is never uploaded. Only the pixels are drawn, so a photo's location and other metadata never leave the device.
- A file that is not a picture, or that can't be read, gets "No se pudo leer esa imagen".
- After the new picture is saved, the old file is removed. "Quitar foto" empties `avatar_path` and removes the file.
- The processing code is loaded only when a picture is chosen.

**The language follows the person.**

- Choosing a language saves it on the device and in `profiles.locale`.
- When the profile loads and its language differs from the device's, the device switches to it.
- Before sign-in, the device's choice is used, as today.
- O4's notifications will read `profiles.locale`.

**The directory.**

- `directoryQuery` (`['members', 'directory']`) holds every profile the person can read: `id`, `username`, `display_name`, `avatar_path`, `role`, `status`.
- It is fetched once when the app opens, then cached and persisted.
- Live events and the refetch after a reconnect keep it current.
- *No email in it:* nothing on screen needs other people's emails.

**The live topic `directory`.**

- A trigger on `profiles` runs after an update that changes any of those six columns. It sends `profile_changed` with those six fields to the private topic `directory`.
- It never sends the email or the language. Events sit in `realtime.messages` for three days.
- The function is `private.broadcast_profile_change()`: it runs as its owner, with a fixed `search_path`, in the schema the API does not expose.
- An accepted invitation and a removal (A6) are updates too, so a new member appears live and a removed one disappears.

**Who receives `directory`.**

- One `select` policy on `realtime.messages`: an active person may receive broadcasts on `directory`.
- There is no `insert` policy, so no browser can send on it.
- An invited or removed person is refused when they join.

**`lib/realtime.ts`, the one socket.**

- Features register handlers: `listen(topic, event, handler)` and `onResync(handler)`.
- `startRealtime()` joins every registered topic as private. It is called by the `_app` layout when signed in.
- `stopRealtime()` leaves them all; it is called on sign-out.
- Resync runs:
  - on every join after the first (a reconnect);
  - when the tab becomes visible again;
  - when the browser comes back online.

  It refetches what each feature registered. For A5 that is the directory and my profile.
- It draws nothing. M2 adds the channel topics to this same socket.

**Storage.**

- An `avatars` bucket, created in the migration: public, a 100 kB limit, `image/webp` and `image/jpeg` only.
- Policies on `storage.objects` for an active person, inside their own folder only:
  - `insert` (upload);
  - `select` and `delete` (remove their old picture).
- No `update`: every picture gets a new random name, so nothing is overwritten, and a long cache lifetime is safe.

**A database rule for `avatar_path`.** A check constraint: empty, or `<own id>/<uuid>.webp|.jpg`. A person can't point their profile at someone else's file or at an outside address.

**Shared pieces.**

- The rules move to `lib/profile-rules.ts`.
- The as-you-type username check becomes a hook, `lib/use-username-check.ts`, used by the invitation and by Settings.
- `NewPasswordField` stays in auth.

**Errors.**

- A username taken in the meantime is marked on its field.
- No connection, as usual.
- A failed upload: "No se pudo subir la foto"; the old picture stays.

## What this task teaches

- **Realtime: Broadcast from a trigger, against Postgres Changes.**
  - Postgres Changes would make Realtime check every changed row against every listener's policies.
  - Broadcast lets the database decide once what to send and to which topic. Who may listen is one policy on `realtime.messages`, checked when the socket joins.
  - It works like a Socket.IO room behind an Express route, except the "route" is a trigger, and the room's guest list is a row-level security policy.
- **Why the trigger runs as its owner.**
  - `realtime.send` catches its own errors and only warns. Run as the person, the insert into `realtime.messages` would be refused, and every event lost without an error.
  - This is the narrow, legitimate use of `security definer`: in `private`, with a fixed `search_path`, doing one write.
- **Authorization is checked on join, not per message.**
  - A removed person's socket keeps hearing until it rejoins or its token is replaced. That is A6's bound to measure.
  - The other half of the defence is the refetch after every reconnect. The socket is a speed-up; the query is the record.
- **Storage policies come in parts.**
  - An upload is an `insert`; removing is a `select` plus a `delete`; overwriting would also need `update`.
  - We avoid `update` entirely by giving every picture a new name. That is also what lets the CDN cache it for a year.
- **Resizing in the browser, against Supabase's image transformations.**
  - Transformations are a paid feature and resize on every request.
  - A 384 px copy made once on the device costs nothing, uploads fast on a phone, and drops the photo's location data.
  - Safari's missing WebP encoder is why JPEG is the fallback, rather than shipping a WebAssembly encoder (around 100 kB).

## Files to touch

- `CLAUDE.md`:
  - the data model: the avatar path, the `directory` topic and `profile_changed`, the directory "kept current by the `directory` topic";
  - A5's Done when, and the moved halves in M2 and C5.
- `supabase/migrations/<new>_profile_settings.sql`: the bucket, the storage policies, the `avatar_path` check, the trigger and its function, and the `realtime.messages` policy.
- `supabase/tests/database/avatars.test.sql` and `supabase/tests/database/directory_topic.test.sql`.
- `web/src/lib/realtime.ts` and its test.
- `web/src/lib/profile-rules.ts` (moved) and `web/src/lib/use-username-check.ts`; `AcceptInviteForm` uses them.
- `web/src/features/members/api.ts`:
  - `getDirectory`;
  - `updateProfile`, `setLocaleOnProfile`;
  - `uploadAvatar`, `removeAvatar`;
  - `avatarUrl`.
- `web/src/features/members/queries.ts`:
  - `directoryQuery`;
  - the mutations;
  - `applyProfileChange`;
  - the live registration.
- `web/src/features/members/avatar-image.ts`: crop, resize and encode, loaded lazily; plus its test.
- `web/src/features/members/components/ProfileForm.tsx` and `AvatarPicker.tsx`, with tests.
- `web/src/routes/_app.settings.tsx`, `web/src/routes/_app.tsx` (start the socket, load the directory, apply the profile's language) and `web/src/routes/__root.tsx` (stop the socket on sign-out).
- `web/src/lib/i18n/{es,en}.ts`.
- `web/e2e/profile.spec.ts`.
- `AGENTS.md` (lessons).

## Data model changes

Made in `CLAUDE.md` first:

- **Storage, `avatars`.** Path `<user_id>/<random>.webp` or `.jpg`. 100 kB limit; WebP or JPEG.
- **`profiles.avatar_path`.** Empty, or a file in the person's own folder (a database rule).
- **Live topics.** A new topic, `directory`, with the event `profile_changed`. Its payload is the profile's `id`, `username`, `display_name`, `avatar_path`, `role` and `status`. Every active person may receive it; nobody sends on it but the database. The app joins it along with the others.
- **The directory.** It is loaded once and cached, and kept current by the `directory` topic.

## Requirements

1. Branch `feat/a5-profile-settings` from A4 (done). Update `CLAUDE.md`'s data model and feature text.
2. Migration (`supabase migration new profile_settings < /dev/null`); `supabase db reset`; pgTAP:
   - **Uploads:** an active person uploads into their own folder and is refused another's; invited and removed people are refused; a person deletes only their own files.
   - **Pictures:** a wrong `avatar_path` is refused.
   - **The topic:** an active person reads `directory` events; invited and removed people read none; nobody can insert one.
   - **The trigger:** a name change writes a `profile_changed` row without the email; a language-only change writes none.
3. `supabase db advisors` clean; `npm run types`.
4. `lib/realtime.ts`, the members API and queries, the image processing, the components, the Settings page, the layout wiring.
5. Vitest:
   - the crop and quality steps, with a fake encoder, including Safari's PNG fallback leading to JPEG;
   - `applyProfileChange` on the directory and on my profile;
   - realtime's resync triggers;
   - the profile form (unchanged means disabled, a taken username, saving);
   - the picture picker (not an image, upload failure).
6. Playwright, on fresh people (`createActivePerson`), so the seeds never change:
   - **Two clients over the API:** the second receives `profile_changed` within a second; an invited person is refused the topic.
   - **Two browsers:** person A changes their name, username, picture and language in Settings, and each shows at once in A's page. B's open app has the change in its persisted directory without a reload. After a reload, A's language is still the chosen one, and a second device of A's opens in it.
   - **The picture:** a large PNG becomes a stored file under 100 kB, `image/webp` in Chrome; changing it again removes the old file; "Quitar foto" removes it.
   - No sideways scroll at 360 and 1280; screenshots in both themes.
7. All checks; one pass by hand in two browsers; `CLAUDE.md` box and log; `AGENTS.md` lessons; commits.

## Safety notes

- Test data is invented, and the test pictures are generated in the test.
- No file name, picture or name is logged.
- The secret key is not used.
- The `avatars` bucket holds only faces, through the type and size limits.
- The `directory` payload carries no email.
- Local stack only.

## Speed budgets affected

- **Budget 1:** `lib/realtime.ts` and the directory query join the app shell. The socket code is already inside supabase-js, so the expected growth is under 2 kB; measured.
- **Budget 8:** the directory is one request when the app opens, as the data model already says. It is not the sidebar's request.
- The picture code is lazy.

## Acceptance criteria

The revised Done when above, by Playwright and once by hand in two browsers. The shared checks pass.

## Manual test steps

1. Stack running; `cd web && npm run dev`.
2. Sign in as Caro in one browser and Beto in another.
3. Caro, in Settings: change the name and press "Guardar cambios". The new name shows at once.
4. Try the username `beto`: "Ya está en uso". Choose a free one and save.
5. "Cambiar foto" with any photo: it shows at once. In Studio (`http://127.0.0.1:54323`), Storage → avatars, the file is under 100 kB.
6. Switch to English: the page changes. Reload: it stays in English.
7. In Beto's browser console, `indexedDB` → `keyval-store`: the cached directory has Caro's new name, with no reload.
8. `supabase db reset` restores the seeds.
