# 037 — Original quality, and videos that play in the chat

## Goal

A person can send a picture or a video exactly as it is, byte for byte (WhatsApp's "Document"), and a video plays inside the conversation instead of arriving as a card to download.

## Feature

New, asked for by the owner on 2026-12-11: **M8 — Original quality and videos**, added to `CLAUDE.md` after M7, data model first.

**Done when:** from the paperclip, "Archivo · calidad original" sends a JPEG photo whose stored bytes equal the picked file's (apart from its location, removed in place) and the other browser shows it inline with its small copy and downloads the original; a video sent either way plays in the other browser inside the conversation, its poster and length shown before anything of the video downloads, with nothing in the list moving when it loads (budget 7); a 30 MB video is refused before upload; pgTAP covers the new kind.

## Docs read

To read before building (they settle the open points below):

- MDN: `HTMLVideoElement` (`videoWidth`, `videoHeight`, `duration`, `preload`, `playsInline`, `poster`), `HTMLMediaElement` events, drawing a video frame with `drawImage`.
- WebKit: what Safari's file picker does with a video from the photo library (it may convert it to a more compatible, smaller copy), and with "Choose File".
- Supabase: Storage limits per plan (Free: 1 GB in total, 50 MB per file at most) and the bucket's `file_size_limit`.
- Postgres 17: `ALTER TYPE … ADD VALUE` inside a transaction (the new value cannot be used until it commits).

## Code inspected

- `features/messages/attachments/prepare.ts`: pictures drawn again (2,560 px and 640 px, WebP or JPEG, metadata dropped); everything else, videos included, goes as a file, untouched.
- `attachments/limits.ts`: 10 files, 25 MB each; the bucket and `attachments_size_limit` say the same.
- `attachments` table: `kind` (`image`, `file`, `voice`), `width`/`height` required for an image, `duration_ms` 0–300,000 for every kind (the voice note's 5 minutes).
- `send_message()`: checks each file's paths, reads its size from storage, writes the rows.
- `MessageFiles.tsx`: pictures in a box reserved from their stored size (320 × 320 at most), files as a card; `useFileUrls()` signs the whole conversation's addresses in one request.
- `VoiceNote.tsx`: one note plays at a time.
- `search()` (O5): the Files tab finds `kind in ('image', 'file')`.
- `send-push/text.ts` and `claim_push()`: "Envió una foto / un archivo / una nota de voz" from counts per kind.

## Decisions and assumptions

**Two ways to attach.** The paperclip opens a small menu:

- **"Foto o video"**: as today for pictures (redrawn, smaller, no metadata). A video is never re-encoded (a browser cannot do that cheaply), so it goes as it is in both modes.
- **"Archivo · calidad original"**: every file byte for byte. A picture still gets a 640 px small copy made on the device, so it shows in the chat; pressing it opens the original, with "Descargar" for the file as sent.

Drop and paste keep today's behaviour ("Foto o video"). On a phone, the first opens the photo picker and the second the file picker.

**Location in originals.**

- **JPEG:** a JPEG's location (its EXIF GPS block) is overwritten with zeros in place. The picture's bytes and its rotation stay as they were, and nothing is re-encoded.
- **HEIC and others:** these formats keep it. The menu's line says so: "Puede incluir dónde se tomó la foto."
- This is the owner's call: the privacy rule says location never leaves the device today.

**A new kind, `video`.**

- Its rules:
  - It has `width`, `height` and `duration_ms` (read on the device from the file before upload), and a `thumb_path` holding a poster frame drawn on the device (WebP or JPEG, 640 px).
  - The poster is optional: when the browser can read the length but not draw a frame, the box shows a neutral play tile instead.
  - A video's length may go up to 1 hour. `duration_ms`'s single 5-minute range becomes "voice up to 5 minutes, video up to 1 hour".
- A video this browser cannot read at all (for example HEVC in Firefox) goes as a `file`, as today.
- The migration is two files: `ALTER TYPE attachment_kind ADD VALUE 'video'` alone, then the constraints and `send_message()` that use it, because a new enum value cannot be used in the transaction that adds it.

**The player.**

- **Size:** the browser's own `<video controls playsInline preload="none" poster>` (no library), in a box reserved from the stored size (320 × 320 at most, like pictures), so nothing moves (budget 7).
- **Nothing downloads until play:** with `preload="none"`, nothing of the video is downloaded until play is pressed; its address is signed in the conversation's one batch (budget 8 unchanged).
- **One at a time:** starting a video pauses any other video or voice note (the voice notes' rule, shared).
- **What the native controls give:** full screen, the keyboard and the screen reader come from the browser's own controls.
- **When it cannot play:** a format this browser cannot play shows "Este video no se puede reproducir aquí" with "Descargar".

**Limits stay at 25 MB per file** on the free plan (1 GB of files in total). That covers original photos and short clips (about 1 minute of 1080p from a phone). Raising it for videos (for example 200 MB on Supabase Pro) is the owner's decision, because it costs money. When made, it is a one-line change in four places: the bucket, `attachments_size_limit`, `limits.ts` and the plan's own upload limit.

**Words and labels:**

- A push for a message with only a video says "Envió un video" / "Envió {count} videos" (`claim_push()` counts videos; `send-push/text.ts`).
- The Files search tab includes videos.
- Every new word goes in both dictionaries.

**iPhone (to confirm on the phone, as M7 was):**

- Picking a video from the photo library through Safari may hand over a converted, smaller copy. "Choose File" (Files) gives the original.
- The menu cannot change what iOS does. The manual steps check what each path gives, and the result is written in `AGENTS.md`.

## What this task teaches

Media in the browser (gap list 7):

- **Metadata without a library:** reading a video's size, length and a frame through a hidden `<video>` element and a canvas, instead of FFmpeg in WebAssembly, which is several megabytes.
- **Removing location losslessly:** editing a JPEG's EXIF bytes in place, instead of re-encoding it (which is what loses quality).
- **Postgres (gap list 1):** why a new enum value needs its own migration.

## Files to touch

- `CLAUDE.md`: M8; the data model (the `video` kind, `duration_ms` by kind, the Files search, the push words); the labels table if needed.
- `supabase/migrations/<a>_video_kind.sql`, `<b>_video_attachments.sql`: the enum value; the constraints, `send_message()`, `search()`, `claim_push()`.
- `supabase/tests/database/attachments.test.sql`: the video rows.
- `supabase/functions/send-push/text.ts` (and its test): the video words.
- `web/src/lib/database.types.ts`: regenerated.
- `web/src/lib/exif.ts` (+ test): GPS zeroed in a JPEG, everything else byte-equal.
- `web/src/features/messages/attachments/prepare.ts`, `video.ts` (+ tests): the original mode, a video's size, length and poster.
- `web/src/features/messages/components/Composer.tsx`, the attach menu, `MessageFiles.tsx` (the video box), the voice-note one-at-a-time rule shared with videos.
- `web/src/lib/i18n/es.ts`, `en.ts`.
- `web/e2e/files.spec.ts`, `messages.build.spec.ts` (a video among the 504 for budgets 7 and 9).

## Data model changes

`attachment_kind` gains `video`. A video row has `width`, `height` and `duration_ms` (up to 1 hour) and may have a `thumb_path` (its poster). `search()`'s Files finds videos. `claim_push()` counts videos. Written in `CLAUDE.md` first.

## Requirements

1. The paperclip offers "Foto o video" and "Archivo · calidad original"; Enter, arrows and a press reach both.
2. Original mode stores the picked bytes; a JPEG loses only its GPS block (checked byte for byte in a unit test and in e2e).
3. A video shows its poster and length in a reserved box and plays in place; nothing is fetched before play.
4. One video or voice note plays at a time.
5. An unplayable video says so and offers the download; an unreadable one goes as a file.
6. 25 MB stays the limit for every file, refused before upload.
7. Push, search and every label know videos, in both languages.

## Safety notes

- Location in HEIC originals is kept and said so on screen (the owner decides). No video or picture is ever logged.
- Test media is generated (a canvas-recorded WebM, `pngBuffer()`), never a real file.
- The migrations run locally only; pushing them to the cloud is the owner's.

## Speed budgets affected

- 1: the attach menu and the video box are first-screen code (about 1 kB expected); the preparation code is lazy.
- 7: the video box is reserved from the stored size.
- 8: no new request on opening a conversation.
- 9: video rows are memoized like pictures.

Measured with `npm run size` and the budgets project, with videos among the 504 messages.

## Acceptance criteria

The Done when above, plus the shared checks (360 and 1280, both themes, both dictionaries).

## Checks to run

`supabase db reset`, `supabase test db`, `supabase db advisors`, `npm run types`, `deno check` and `deno test` for `send-push`, typecheck, lint, `npm test`, `npm run size`, `npm run e2e` twice, screenshots at 360 and 1280 in both themes.

## Manual test steps

1. `supabase start`, `cd web && npm run dev`. Ana in one browser, Beto in another, both in `general`.
2. Ana: paperclip → "Archivo · calidad original" → a photo. Beto sees it; pressing it opens it, and "Descargar" gives a file the same size as Ana's.
3. Ana: paperclip → a short video (under 25 MB). Beto sees its first frame and its length, presses play, and it plays in place; starting a voice note pauses it.
4. A 30 MB video is refused with the limit named.
5. On the phones, against the deployed app (after you push the migrations): send a video from the iPhone's photo library and once from Files, and note whether the two differ in size; play each on the Android phone, and an Android video on the iPhone.
