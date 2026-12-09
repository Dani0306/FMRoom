# 024 — Voice notes

## Goal

Record and send a voice note, and play the ones others send:

- **Recording:** press the microphone (nothing to hold), see the time and the level while recording, then Send or Discard. Five minutes at most.
- **A note** shows its peaks and length before anything is downloaded.
- **Playing:** play and pause, seek, 1× / 1.5× / 2×; starting one note stops any other.
- **A refused microphone** shows how to allow it, never a dead button.

## Feature

**M7 — Voice notes.** Done when:

- a note recorded in Chrome plays in Safari, and one recorded in Safari plays in Chrome;
- each shows its peaks and length before it is played.

## Docs read

- **The installed Chrome (158), asked directly:**
  - `MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2')` is true: MP4 with AAC, the format AGENTS.md says every target plays;
  - it also records `audio/webm;codecs=opus`.
  - Safari records `audio/mp4` (AAC) natively. So both record the same format, and each plays the other's.
- **MDN, `MediaRecorder` and `AnalyserNode`:**
  - `start(timeslice)` hands chunks as they come;
  - the file's own length is often missing (AGENTS.md), so it is measured while recording;
  - an `AnalyserNode` on the microphone's stream gives the live level without decoding anything.
- **What M6 provides:**
  - an `attachments` row with `kind = 'voice'`, `duration_ms` (at most 5 minutes) and `waveform` (an array);
  - the upload path, one request up to 6 MB (a 5-minute note at 64 kbit/s is about 2.4 MB);
  - `send_message()` with files;
  - signed addresses on demand (`signFile`).

## Code inspected

- **The composer** (paperclip, field, send).
- **`MessageFiles`,** which draws a voice attachment as a plain file card today.
- **The rows' memoization** (budget 9), with addresses passed only to rows with files.
- **`work.attach()`,** for uploading.
- **`messages.build.spec.ts`,** for budget 7.

## Decisions and assumptions

### Recording

**Recording** (`voice/recorder.ts`, lazy, loaded on the first press of the microphone):
- `getUserMedia({ audio })`, then `MediaRecorder` with the first format the browser makes:
  1. `audio/mp4;codecs=mp4a.40.2`;
  2. `audio/mp4`;
  3. `audio/webm;codecs=opus` (a fallback for browsers outside our targets);
- 64 kbit/s, in one-second chunks.
- An `AnalyserNode` on the same stream is read every 50 ms: it drives the level meter and collects the levels the peaks are made from.
- The length is measured with the clock while recording.
- At 5:00 recording stops by itself, says "Llegaste a 5 minutos." and keeps the note for Send or Discard.

**The peaks:** the levels collected while recording, grouped into 48 bars (the loudest of each group), scaled 0–100 against the loudest bar, with a small floor so silence still shows. They are stored in `waveform` with the length in `duration_ms`. Nothing is decoded.

**The recording panel** (lazy) takes the composer's place while recording:
- Descartar (a bin);
- a red dot with "Grabando" and the time;
- the level, a bar scaled with `transform`;
- Enviar.
- **Sending:** it uploads as `nota-de-voz.m4a`, with a bar, then sends the note as its own message, empty text, answering what the composer was answering. Whatever text was typed stays as the draft.
- **A failed upload** shows "No se pudo enviar la nota de voz.", with Reintentar and Descartar.

**The microphone refused** (`NotAllowedError`, or an unsafe origin): the panel says how to allow it and offers "Intentar de nuevo". There is a line for each browser:
- Chrome: the icon beside the address;
- Safari: Safari > Ajustes para este sitio web;
- iPhone: Ajustes > Safari > Micrófono.
- No microphone at all: "No se encontró un micrófono."
- A browser that cannot record: "Este navegador no puede grabar audio."

### Playing

**The player** (`VoiceNote`, in rows, first-screen):
- A play/pause button, the 48 bars, the time, and a speed button (1× → 1.5× → 2× → 1×).
- The bars are drawn from the stored peaks, and the length from `duration_ms`. Nothing is asked for until play is pressed; then the address is signed, and the `<audio>` element (`preload="none"`) plays it.
- **The bars are a slider:**
  - `role="slider"`, with the position read as "0:12 de 0:23";
  - a press or a drag seeks;
  - the arrows move 5 s, and Home or End go to either end.
- The played part of the bars is in the action colour, the rest muted. It is never colour alone: the time label says where it is.
- **Starting a note pauses whichever other one was playing** (one module-level "now playing").
- **The row's height is fixed** (budget 7).

### The database, and the Safari half

**The database gains one rule (a new migration):** a voice note must have a length and peaks, and at most 200 peaks. Everything else was M6's.

**The Done when's Safari half needs you.**
- What I automate in Chrome (with Chrome's fake microphone):
  - recording;
  - the format being MP4 with AAC;
  - the peaks and length showing before play;
  - playing, seeking, speeds, one-at-a-time;
  - the refused microphone;
  - the 5-minute limit (with a fake clock).
- What only you can do, in about three minutes: in Safari on this Mac, play a note recorded in Chrome, and record one that Chrome then plays.
  - Safari has no fake microphone, and its permission prompt cannot be automated.
  - Downloading Playwright's WebKit would install a browser on your Mac (and it is not Safari).
- I tick M7 once you confirm.

## What this task teaches

- **Media in the browser (7): one format for every target, checked rather than assumed.**
  - `isTypeSupported()` in the browser itself picked MP4 with AAC, which Safari also records.
  - Rejected: WebM/Opus first, which is Chrome's habit, and leaves playback on an iPhone to chance.
- **The length and the peaks are made while recording, from the same stream.**
  - A `MediaRecorder` file often has no length in its header, and decoding it again to draw it would download and decode every note in the list.
  - Measuring while recording gives both, for free, before the file exists.

## Files to touch

- `CLAUDE.md`: the `attachments` line (a voice note has a length and at most 200 peaks); the box and the log.
- `supabase/migrations/<new>_voice_notes.sql`; `supabase/tests/database/attachments.test.sql` (the new rule).
- `web/src/features/messages/voice/`:
  - `recorder.ts` (lazy);
  - `peaks.ts` (grouping);
  - `formats.ts`;
  - `VoiceRecorder.tsx` (lazy panel);
  - `VoiceNote.tsx` (the player, first-screen).
- `web/src/features/messages/attachments/work.ts`: a voice note's row.
- `components/MessageFiles.tsx`: voice notes; `MessageRow.tsx` and `MessageList.tsx`: signing on demand passed down.
- `components/Composer.tsx`: the microphone.
- `web/src/routes/_app.c.$channelId.tsx`: sending a note.
- `web/src/lib/format.ts`: `formatDuration`; `lib/i18n/es.ts`, `en.ts`.
- **Tests:**
  - Vitest for peaks, format choice, durations, the player (keyboard seeking, speeds, one at a time) and the panel's refused state;
  - `web/e2e/voice.spec.ts`, which launches Chrome with its fake microphone.
- `AGENTS.md` §11 (the format answer, measured).

## Data model changes

- A check on `attachments`: `kind <> 'voice'` or (`duration_ms` and `waveform` present, at most 200 peaks). Written into the table's line in `CLAUDE.md`.
- No new table, function, topic or permission.

## Requirements

1. **Migration and pgTAP** for the voice rule: a note without length or peaks, or with too many peaks, is refused; a proper one is stored.
2. **The recorder, the panel, the player and the composer's microphone,** as above.
3. **Every new word in both dictionaries.**
4. **Playwright** (Chrome with `--use-fake-device-for-media-stream`, permission granted; fresh people and channels):
   - **The Done when's Chrome half:**
     - Ana records 3 s, seeing the time move and the level change, and sends;
     - the stored file is `audio/mp4`;
     - Beto sees the note with 48 bars and "0:03" before any audio is requested;
     - he plays it, the time moves, and it ends.
   - **Speed:** 1.5× and 2× set the element's `playbackRate`.
   - **Seeking:** ArrowRight moves it 5 s; a press on the bars seeks.
   - **One at a time:** starting a second note pauses the first.
   - **Discard** sends nothing.
   - **The microphone refused:** the panel explains and offers "Intentar de nuevo".
   - **The 5-minute limit:** with Playwright's clock run on, recording stops at 5:00 with its message, and Send still works.
   - **Fit:** the panel and a note at 360 and 1280 in both themes.
   - **Budgets 7 and 9** re-run with voice notes among the messages.
5. **By hand, Safari (you):** the steps in Manual test steps, 3 and 4.

## Safety notes

- The microphone is asked for only after a press, never on load.
- Tests use Chrome's synthetic microphone (a tone); no real voice is ever recorded or stored by a test.
- Nothing logs audio.

## Speed budgets affected

- **1:** the player and the microphone button are first-screen; the recorder and its panel are lazy. Measured.
- **7:** a note's row has a fixed height, and its bars come from stored peaks. Measured with notes in the list.
- **8:** a note asks for its address only when it is played.
- **9:** rows with notes in the 500-message test.

## Acceptance criteria

- M7's Done when: Chrome by Playwright, Safari by you.
- It works at 360 and 1280; every new string is in both dictionaries.
- `npm run typecheck`, `npm run lint`, `npm test` and `npm run size` pass.
- `supabase db reset` rebuilds from zero, and `supabase test db` passes.

## Checks to run

- `supabase db reset`, `supabase test db`, `supabase db advisors`.
- From `web/`: `npm run typecheck`, `npm run lint`, `npm test`, `npm run size`, `npm run e2e`, twice, with the disk watched.
- One pass by hand in Chrome, then `supabase db reset`.

## Manual test steps

1. `supabase db reset`, `cd web && npm run dev`. Ana in Chrome, Beto in Safari, both in `general`, at `http://localhost:5173`.
2. Ana (Chrome): press the microphone and allow it. Talk for a few seconds; the time and the level move. Press Enviar.
3. Beto (Safari): the note shows its bars and length before anything plays. Play it: you hear Ana. Try 1.5×, and press on the bars to seek.
4. Beto (Safari): press the microphone and allow it in Safari's prompt. Record a few seconds, then Enviar. Ana (Chrome) plays it.
5. Either one: block the microphone for the site, then press it. The panel explains how to allow it, and "Intentar de nuevo" asks again.
